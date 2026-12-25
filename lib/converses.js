// Les converses de Claude Code tal com les desa l'app d'escriptori: serveixen per saber el títol
// i l'enllaç de la que ha avisat. És un format intern de l'app i pot canviar: si no s'hi troba
// res, l'avís surt igualment. Només se'n llegeixen els identificadors i el títol.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const GENERIC = /^(local session\b|new session$|untitled)/i;

function arrels() {
  const { LOCALAPPDATA, APPDATA } = process.env;
  return [
    LOCALAPPDATA && path.join(LOCALAPPDATA, 'Claude-Data'),
    APPDATA && path.join(APPDATA, 'Claude'),
    process.platform === 'darwin' && path.join(os.homedir(), 'Library', 'Application Support', 'Claude'),
  ].filter(Boolean);
}
const carpetes = async (dir) => (await fs.readdir(dir, { withFileTypes: true }).catch(() => [])).filter((d) => d.isDirectory()).map((d) => path.join(dir, d.name));

const instant = (v) => (typeof v === 'number' ? v : Date.parse(v) || 0);

// Com ha quedat la conversa segons l'app: «completed», «blocked» o «review_ready». Només val si és de l'última resposta.
const quedat = (d) => (d.postTurnSummaryFor && d.postTurnSummaryFor === d.lastAssistantUuid ? String(d.postTurnSummary?.status_category || '') : '');

export class Converses {
  constructor(on = arrels()) {
    this.arrels = on;
    this.fitxers = new Map(); // id de la sessió als hooks → fitxer de l'app
  }

  async #llegeix(fitxer) {
    try {
      const d = JSON.parse(await fs.readFile(fitxer, 'utf8'));
      if (!d.cliSessionId || !/^local_[\w-]+$/.test(d.sessionId)) return null;
      this.fitxers.set(d.cliSessionId, fitxer);
      const titol = String(d.title || '').trim().slice(0, 60);
      return { cli: d.cliSessionId, id: d.sessionId, titol: GENERIC.test(titol) ? '' : titol, ajudant: !!d.remoteControlSpawn?.projectThreadChild };
    } catch { return null; }
  }

  async #llista(desDe = 0) {
    const tots = [];
    for (const arrel of this.arrels) {
      const bases = [arrel, ...(await carpetes(arrel)).filter((d) => /^claude_/.test(path.basename(d)))];
      for (const base of bases) {
        for (const a of await carpetes(path.join(base, 'claude-code-sessions'))) {
          for (const b of await carpetes(a)) {
            for (const f of await fs.readdir(b).catch(() => [])) {
              if (!/^local_.*\.json$/.test(f)) continue;
              const fitxer = path.join(b, f);
              const st = await fs.stat(fitxer).catch(() => null);
              if (st && st.mtimeMs >= desDe) tots.push({ fitxer, t: st.mtimeMs });
            }
          }
        }
      }
    }
    return tots.sort((x, y) => y.t - x.t).map((x) => x.fitxer);
  }

  // Les que s'han tocat fa poc. Les altres ni s'obren: n'hi pot haver centenars.
  async recents(desDe) {
    const surt = [];
    for (const fitxer of await this.#llista(desDe)) {
      try {
        const d = JSON.parse(await fs.readFile(fitxer, 'utf8'));
        const c = await this.#llegeix(fitxer);
        if (c) surt.push({ ...c, arxivada: !!d.isArchived, programada: !!d.scheduledTaskId, quedat: quedat(d), activitat: instant(d.lastActivityAt) });
      } catch {}
    }
    return surt;
  }

  // { id, titol, ajudant }, o null. «ajudant»: una sessió que ha obert un fil d'un projecte, no en Pol.
  async cerca(cli) {
    if (!cli) return null;
    // El títol pot canviar: el fitxer es torna a llegir cada cop.
    const sabut = this.fitxers.get(cli) && await this.#llegeix(this.fitxers.get(cli));
    if (sabut?.cli === cli) return sabut;
    for (const fitxer of await this.#llista()) {
      const c = await this.#llegeix(fitxer);
      if (c?.cli === cli) return c;
    }
    return null;
  }
}
