// Els projectes d'en Pol amb Claude Code.
//
// Es troben sols a GitHub: cada repositori és un projecte, i les converses de
// Claude Code al web deixen l'enllaç a cada commit que fan
// («Claude-Session: https://claude.ai/code/session_…»). Així Guaita sap quina és
// l'última conversa de cada projecte sense que ningú l'hagi d'apuntar.
// A sobre, en Pol hi pot afegir enllaços (el full de càlcul, el Drive…), una
// carpeta de l'ordinador, o projectes fets a mà.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';

const API = 'https://api.github.com';
const SESSIO = /Claude-Session:\s*(https:\/\/claude\.ai\/code\/session_[A-Za-z0-9_-]+)/i;
const DOCS_FORA = /^(license|licence|changelog|contributing|code_of_conduct|security)(\.|$)/i;
const MAX_REPOS = 30;
const ANY = 365 * 86400e3;

const netejaUrl = (u) => String(u || '').trim();
const esUrl = (u) => /^(https?:\/\/|[a-z][a-z0-9+.-]*:)/i.test(u);

// Repositori de GitHub d'una carpeta, llegint .git/config (pujant fins a trobar-lo).
export function repoDeCarpeta(carpeta) {
  let dir = path.resolve(carpeta);
  for (let i = 0; i < 12; i++) {
    const git = path.join(dir, '.git');
    try {
      let cfgPath = path.join(git, 'config');
      if (fs.statSync(git).isFile()) {
        // worktree: «gitdir: …»
        const gd = fs.readFileSync(git, 'utf8').match(/gitdir:\s*(.+)/)?.[1]?.trim();
        if (gd) cfgPath = path.join(path.resolve(dir, gd), '..', '..', 'config');
      }
      const text = fs.readFileSync(cfgPath, 'utf8');
      const m = text.match(/url\s*=\s*(?:https:\/\/|git@)github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\s*$/m);
      return { arrel: dir, repo: m ? `${m[1]}/${m[2]}` : null };
    } catch {}
    const pare = path.dirname(dir);
    if (pare === dir) break;
    dir = pare;
  }
  return { arrel: path.resolve(carpeta), repo: null };
}

export class Projectes extends EventEmitter {
  constructor(cfg, dades, desa, plataforma) {
    super();
    const c = cfg.projectes || {};
    this.propietaris = (Array.isArray(c.github) ? c.github : [c.github]).filter(Boolean).map(String);
    this.token = c.token || '';
    this.dades = dades;
    this.desa = desa;
    this.plataforma = plataforma;
    dades.projectes ||= { auto: {}, meus: {}, extra: {} };
    for (const k of ['auto', 'meus', 'extra']) dades.projectes[k] ||= {};
    this.etags = new Map();
    this.commits = new Map();
    this.estat = { sincronitzant: false, darrera: null, error: null, github: this.propietaris };
  }

  iniciar() {
    if (!this.propietaris.length && !this.token) return;
    const volta = () => this.sincronitza().catch(() => {});
    setTimeout(volta, 1500);
    setInterval(volta, 15 * 60e3).unref();
  }

  // ───────────── La llista que veu el mòbil ─────────────
  llista() {
    const P = this.dades.projectes;
    const sortida = [];
    const fusiona = (id, base) => {
      const x = P.extra[id] || {};
      if (x.amagat) return;
      const obreAmb = x.obreAmb || {};
      const elements = [];
      const conversa = x.conversa || base.converses?.[0]?.url || '';
      if (conversa) elements.push({ clau: 'conversa', tipus: 'conversa', nom: 'Conversa amb Claude', url: conversa, data: base.converses?.[0]?.data || x.conversaData || null });
      if (base.web) elements.push({ clau: 'web', tipus: 'web', nom: 'Web publicada', url: base.web });
      for (const d of base.docs || []) elements.push({ clau: 'doc:' + d.nom, tipus: 'doc', nom: d.nom, url: d.url });
      for (const e of x.enllacos || []) elements.push({ clau: 'enllac:' + e.id, tipus: 'enllac', nom: e.nom || e.url, url: e.url, id: e.id });
      if (x.carpeta || base.carpeta) elements.push({ clau: 'carpeta', tipus: 'carpeta', nom: 'Carpeta a l’ordinador', url: x.carpeta || base.carpeta });
      if (base.github) elements.push({ clau: 'github', tipus: 'github', nom: 'Repositori a GitHub', url: base.github });
      // Per defecte s'obre tot menys la pàgina del repositori (els documents ja hi porten).
      for (const e of elements) e.ambProjecte = obreAmb[e.clau] ?? (e.tipus !== 'github');
      sortida.push({
        id,
        nom: x.nom || base.nom,
        descripcio: x.descripcio ?? base.descripcio ?? '',
        font: base.font,
        privat: !!base.privat,
        actiu: Math.max(base.actiu || 0, x.obert || 0),
        fixat: !!x.fixat,
        converses: base.converses || [],
        elements,
      });
    };
    for (const [id, p] of Object.entries(P.auto)) fusiona(id, p);
    for (const [id, p] of Object.entries(P.meus)) fusiona(id, { ...p, font: 'meu' });
    sortida.sort((a, b) => (b.fixat - a.fixat) || (b.actiu - a.actiu) || a.nom.localeCompare(b.nom));
    return { projectes: sortida, ...this.estat };
  }

  #canvi() {
    this.desa(this.dades);
    this.emit('projectes', this.llista());
  }

  // ───────────── Obrir a l'ordinador ─────────────
  async obre(id, clau) {
    const p = this.llista().projectes.find((x) => x.id === id);
    if (!p) return { ok: false, error: 'Aquest projecte ja no existeix.' };
    let quins;
    if (clau?.startsWith('conversa:')) {
      // Una conversa anterior de la llista: només s'obre si és d'aquest projecte.
      const url = clau.slice('conversa:'.length);
      quins = p.converses.some((c) => c.url === url) ? [{ tipus: 'conversa', url }] : [];
    } else {
      quins = clau ? p.elements.filter((e) => e.clau === clau) : p.elements.filter((e) => e.ambProjecte);
    }
    if (!quins.length) return { ok: false, error: 'No hi ha res per obrir. Afegeix-hi la conversa o algun enllaç.' };
    // La conversa, l'última: així queda al davant.
    const ordre = [...quins.filter((e) => e.tipus !== 'conversa'), ...quins.filter((e) => e.tipus === 'conversa')];
    let oberts = 0;
    for (const e of ordre) {
      if (this.plataforma.obre(e.url)) oberts++;
      await new Promise((r) => setTimeout(r, 350));
    }
    const x = (this.dades.projectes.extra[id] ||= {});
    x.obert = Date.now();
    this.#canvi();
    return { ok: oberts > 0, oberts };
  }

  // ───────────── Edicions des del mòbil ─────────────
  desaProjecte(cos) {
    const P = this.dades.projectes;
    let id = cos.id;
    if (!id) {
      // Projecte nou, fet a mà
      const nom = String(cos.nom || '').trim().slice(0, 60);
      if (!nom) return { ok: false, error: 'Posa-li un nom.' };
      id = 'meu:' + crypto.randomUUID().slice(0, 8);
      P.meus[id] = { nom, descripcio: '', actiu: Date.now() };
    }
    const existeix = P.auto[id] || P.meus[id];
    if (!existeix) return { ok: false, error: 'Aquest projecte ja no existeix.' };
    const x = (P.extra[id] ||= {});
    if (cos.nom != null && P.meus[id]) P.meus[id].nom = String(cos.nom).trim().slice(0, 60) || P.meus[id].nom;
    if (cos.conversa != null) {
      const u = netejaUrl(cos.conversa);
      if (u && !esUrl(u)) return { ok: false, error: 'L’enllaç de la conversa ha de començar per https://' };
      x.conversa = u;
      x.conversaData = u ? Date.now() : null;
    }
    if (cos.carpeta != null) x.carpeta = String(cos.carpeta).trim();
    if (cos.fixat != null) x.fixat = !!cos.fixat;
    if (cos.amagat != null) x.amagat = !!cos.amagat;
    if (cos.obreAmb && typeof cos.obreAmb === 'object') x.obreAmb = { ...(x.obreAmb || {}), ...cos.obreAmb };
    if (cos.nouEnllac) {
      const u = netejaUrl(cos.nouEnllac.url);
      if (!esUrl(u) && !/^([a-z]:\\|\/|~)/i.test(u)) return { ok: false, error: 'Enganxa un enllaç (https://…) o la ruta d’una carpeta.' };
      (x.enllacos ||= []).push({ id: crypto.randomUUID().slice(0, 6), nom: String(cos.nouEnllac.nom || '').trim().slice(0, 50), url: u });
    }
    if (cos.treuEnllac) x.enllacos = (x.enllacos || []).filter((e) => e.id !== cos.treuEnllac);
    this.#canvi();
    return { ok: true, id };
  }

  esborra(id) {
    const P = this.dades.projectes;
    if (P.meus[id]) { delete P.meus[id]; delete P.extra[id]; }
    else if (P.auto[id]) (P.extra[id] ||= {}).amagat = true; // els de GitHub tornarien a sortir: s'amaguen
    else return { ok: false };
    this.#canvi();
    return { ok: true };
  }

  mostraAmagats() {
    for (const x of Object.values(this.dades.projectes.extra)) delete x.amagat;
    this.#canvi();
  }

  // Claude Code ha treballat en aquesta carpeta (ho diuen els hooks): s'associa al seu projecte.
  vistLocal(cwd) {
    if (!cwd) return;
    const { arrel, repo } = repoDeCarpeta(cwd);
    const P = this.dades.projectes;
    if (repo) {
      const id = 'gh:' + repo.toLowerCase();
      const x = (P.extra[id] ||= {});
      if (x.carpeta === arrel) return;
      x.carpeta = arrel;
      if (!P.auto[id]) P.auto[id] = { nom: repo.split('/')[1], font: 'github', github: `https://github.com/${repo}`, actiu: Date.now(), converses: [], docs: [] };
    } else {
      const id = 'carpeta:' + arrel.toLowerCase();
      if (P.meus[id]) { P.meus[id].actiu = Date.now(); this.desa(this.dades); return; }
      P.meus[id] = { nom: path.basename(arrel), descripcio: '', carpeta: arrel, actiu: Date.now() };
    }
    this.#canvi();
  }

  // ───────────── GitHub ─────────────
  async #gh(ruta) {
    const url = API + ruta;
    const cau = this.etags.get(url);
    const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'Guaita', 'X-GitHub-Api-Version': '2022-11-28' };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (cau) headers['If-None-Match'] = cau.etag;
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
    if (r.status === 304 && cau) return cau.dades;
    if (r.status === 404 || r.status === 409) return null;
    if (r.status === 401) throw new Error('GitHub no accepta el token de config.json');
    if (r.status === 403 || r.status === 429) {
      const reinici = Number(r.headers.get('x-ratelimit-reset')) * 1000;
      throw new Error(reinici ? `GitHub demana una pausa fins a les ${new Date(reinici).toLocaleTimeString('ca', { hour: '2-digit', minute: '2-digit' })}` : `GitHub respon ${r.status}`);
    }
    if (!r.ok) throw new Error(`GitHub respon ${r.status}`);
    const dades = await r.json();
    const etag = r.headers.get('etag');
    if (etag) this.etags.set(url, { etag, dades });
    return dades;
  }

  async #missatge(full, sha) {
    if (this.commits.has(sha)) return this.commits.get(sha);
    const c = await this.#gh(`/repos/${full}/commits/${sha}`);
    const m = c?.commit?.message || '';
    const r = { sessio: m.match(SESSIO)?.[1] || null, data: Date.parse(c?.commit?.committer?.date || c?.commit?.author?.date || 0) || null };
    this.commits.set(sha, r);
    return r;
  }

  async #converses(full, branca) {
    // Les pujades recents de totes les branques (les converses del web treballen en branques pròpies).
    const trobades = new Map();
    let pujades = null;
    try { pujades = await this.#gh(`/repos/${full}/activity?per_page=40`); } catch { pujades = null; }
    const caps = [];
    if (Array.isArray(pujades)) {
      for (const p of pujades) {
        if (!p.after || /^0+$/.test(p.after) || !String(p.ref || '').startsWith('refs/heads/')) continue;
        if (!caps.some((c) => c.sha === p.after)) caps.push({ sha: p.after, branca: p.ref.slice(11), t: Date.parse(p.timestamp) });
      }
    }
    let consultats = 0;
    for (const c of caps) {
      if (trobades.size >= 5) break;
      if (!this.commits.has(c.sha) && ++consultats > 6) break;
      const m = await this.#missatge(full, c.sha);
      if (m.sessio && !trobades.has(m.sessio)) trobades.set(m.sessio, { url: m.sessio, data: c.t || m.data, branca: c.branca });
    }
    // I els darrers commits de la branca principal, on queden les converses ja fusionades
    // (una sola crida: la llista ja porta els missatges).
    if (trobades.size < 5) {
      const llista = await this.#gh(`/repos/${full}/commits?sha=${encodeURIComponent(branca)}&per_page=50`).catch(() => null);
      for (const c of llista || []) {
        const s = c.commit?.message?.match(SESSIO)?.[1];
        if (s && !trobades.has(s)) trobades.set(s, { url: s, data: Date.parse(c.commit.committer?.date || 0), branca });
        if (trobades.size >= 5) break;
      }
    }
    return [...trobades.values()].sort((a, b) => b.data - a.data);
  }

  async #docs(full) {
    const arrel = await this.#gh(`/repos/${full}/contents`).catch(() => null);
    if (!Array.isArray(arrel)) return [];
    const docs = [];
    const md = arrel.filter((f) => f.type === 'file' && /\.md$/i.test(f.name) && !DOCS_FORA.test(f.name));
    // README primer, CLAUDE.md després, i la resta per ordre alfabètic.
    const pes = (n) => (/^readme/i.test(n) ? 0 : /^claude\.md$/i.test(n) ? 1 : 2);
    md.sort((a, b) => pes(a.name) - pes(b.name) || a.name.localeCompare(b.name));
    for (const f of md.slice(0, 6)) docs.push({ nom: f.name, url: f.html_url });
    const carpeta = arrel.find((f) => f.type === 'dir' && /^docs?$/i.test(f.name));
    if (carpeta) docs.push({ nom: carpeta.name + '/', url: carpeta.html_url });
    return docs;
  }

  async sincronitza() {
    if (this.estat.sincronitzant) return;
    this.estat.sincronitzant = true;
    this.emit('projectes', this.llista());
    try {
      let repos = [];
      if (this.token) {
        repos = (await this.#gh('/user/repos?sort=pushed&per_page=60&affiliation=owner,organization_member')) || [];
        if (this.propietaris.length) {
          const p = new Set(this.propietaris.map((x) => x.toLowerCase()));
          repos = repos.filter((r) => p.has(r.owner.login.toLowerCase()));
        }
      } else {
        for (const prop of this.propietaris) repos.push(...((await this.#gh(`/users/${encodeURIComponent(prop)}/repos?sort=pushed&per_page=40`)) || []));
      }
      const ara = Date.now();
      repos = repos
        .filter((r) => !r.archived && !r.fork && ara - Date.parse(r.pushed_at) < ANY)
        .sort((a, b) => Date.parse(b.pushed_at) - Date.parse(a.pushed_at))
        .slice(0, MAX_REPOS);
      const P = this.dades.projectes;
      for (const r of repos) {
        const full = r.full_name;
        const id = 'gh:' + full.toLowerCase();
        const abans = P.auto[id] || {};
        // Només es torna a mirar un repositori si hi ha hagut pujades noves.
        const canviat = abans.pujat !== r.pushed_at || !abans.revisat;
        let converses = abans.converses || [];
        let docs = abans.docs || [];
        if (canviat) {
          converses = await this.#converses(full, r.default_branch).catch(() => converses);
          docs = await this.#docs(full).catch(() => docs);
        }
        const pagina = r.has_pages
          ? (r.name.toLowerCase() === `${r.owner.login.toLowerCase()}.github.io` ? `https://${r.owner.login.toLowerCase()}.github.io/` : `https://${r.owner.login.toLowerCase()}.github.io/${r.name}/`)
          : '';
        P.auto[id] = {
          nom: r.name,
          descripcio: r.description || '',
          font: 'github',
          privat: r.private,
          github: r.html_url,
          web: r.homepage || pagina,
          actiu: Math.max(Date.parse(r.pushed_at), converses[0]?.data || 0),
          pujat: r.pushed_at,
          revisat: true,
          converses,
          docs,
        };
      }
      this.estat.error = null;
      this.estat.darrera = Date.now();
    } catch (e) {
      // Sense xarxa o GitHub caigut: es manté el que ja se sabia i es torna a provar més tard.
      const xarxa = e.name === 'TypeError' || e.name === 'TimeoutError' || e.name === 'AbortError';
      this.estat.error = xarxa ? 'No puc connectar amb GitHub ara mateix. Ho torno a provar d’aquí a 15 minuts.' : e.message;
    } finally {
      this.estat.sincronitzant = false;
      this.#canvi();
    }
  }
}
