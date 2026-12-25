// El seguiment: com van totes les converses de Claude, també les del núvol, que des de
// l'ordinador no es veuen. Claude en desa una còpia (estat.json) en un repositori PRIVAT de GitHub
// i Guaita la llegeix amb el git de l'ordinador, que ja hi té la sessió iniciada.
import { EventEmitter } from 'node:events';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ARREL } from './config.js';
import { PROPIS, empremta, posaLlista } from './ordinador.js';

const DIR = path.join(ARREL, 'seguiment');
const CADA = 10e3;
const RENOVA = 30 * 60e3;
export const ESTATS = ['espera', 'treballant', 'acabat', 'pendent'];

const text = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
// Només s'obren converses de Claude: el fitxer ve de fora i no ha de poder obrir res més.
const conversa = (u) => (/^https:\/\/claude\.ai\/code\/[\w\-/?=&.%]+$/.test(u) ? u : '');
export const nomNet = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// { projectes: [{ nom, actualitzat, fils: [{ titol, estat, que, falta, enllac }] }] } → una llista plana i revisada.
export function llegeixEstat(cru) {
  const d = typeof cru === 'string' ? JSON.parse(cru) : cru;
  if (!d || !Array.isArray(d.projectes)) throw new Error('estat.json no té el format esperat.');
  const fonts = [], fils = [];
  for (const p of d.projectes.slice(0, 50)) {
    // Les d'aquest ordinador ja surten al panell, i en directe. Els xats només van a XatiClaut.
    if (!p || p.id in PROPIS || !Array.isArray(p.fils)) continue;
    const nom = text(p.nom, 60) || 'Sense nom';
    fonts.push({ nom, actualitzat: Date.parse(p.actualitzat) || 0 });
    for (const f of p.fils.slice(0, 100)) {
      const titol = text(f?.titol, 90);
      if (!titol || !ESTATS.includes(f.estat)) continue;
      const enllac = conversa(text(f.enllac, 300));
      // L'identificador surt de la conversa, no de la posició: si la llista canvia just quan la toques, s'obre la que toca.
      const id = crypto.createHash('sha1').update(enllac || `${nom}\n${titol}`).digest('hex').slice(0, 12);
      fils.push({ id, titol, projecte: nom, estat: f.estat, que: text(f.que, 400), falta: text(f.falta, 400), enllac });
    }
  }
  return { fonts, fils };
}

function git(args, entrada) {
  return new Promise((resol, rebutja) => {
    const p = execFile('git', args, {
      cwd: DIR, timeout: 30e3, windowsHide: true, maxBuffer: 4 * 1024 * 1024,
      // Mai cap finestra demanant la contrasenya: si no hi ha sessió, falla i prou.
      env: {
        ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never',
        GIT_AUTHOR_NAME: 'Guaita', GIT_AUTHOR_EMAIL: 'guaita@localhost', GIT_COMMITTER_NAME: 'Guaita', GIT_COMMITTER_EMAIL: 'guaita@localhost',
      },
    }, (e, sortida) => (e ? rebutja(e) : resol(sortida)));
    if (entrada != null) { p.stdin.on('error', () => {}); p.stdin.end(entrada); }
  });
}

export class Seguiment extends EventEmitter {
  constructor(cfg) {
    super();
    this.repositori = cfg.seguiment?.repositori || '';
    this.dades = { actiu: false, fonts: [], fils: [], error: '' };
    this.darrer = '';
    this.propies = {}; // { ordinador, xats }: funcions que donen la llista de cada un
    this.pujat = {}; // l'última que s'ha pujat de cada un
    this.cua = Promise.resolve();
  }

  iniciar() {
    if (!this.repositori) return;
    // La volta següent comença quan acaba l'anterior: amb la xarxa lenta no se n'acumulen.
    const volta = async () => {
      await this.enCua(() => this.mira());
      await this.#pujaDeSeguida();
      setTimeout(volta, CADA).unref();
    };
    volta();
  }

  // Mirar i pujar fan servir el mateix FETCH_HEAD: mai alhora.
  enCua(feina) {
    this.cua = this.cua.then(feina, feina);
    return this.cua;
  }

  // Un canvi que no ha d'esperar la volta. S'ajunten els que arriben seguits.
  avisa() {
    clearTimeout(this.espera);
    this.espera = setTimeout(() => this.#pujaDeSeguida(), 1500);
    this.espera.unref();
  }
  #pujaDeSeguida() { return this.enCua(() => this.puja()).catch(() => {}); }

  async mira() {
    let noves;
    try {
      if (!fs.existsSync(path.join(DIR, 'HEAD'))) {
        fs.mkdirSync(DIR, { recursive: true });
        await git(['init', '--bare', '-q']);
      }
      await git(['fetch', '-q', '--depth', '1', this.repositori, 'main']);
      noves = { actiu: true, ...llegeixEstat(await git(['show', 'FETCH_HEAD:estat.json'])), error: '' };
    } catch {
      // Es queda l'última còpia bona. Si no n'hi ha hagut cap, la pàgina Claude és la de sempre.
      noves = { ...this.dades, error: 'No puc actualitzar la llista. Ho torno a provar de seguida.' };
    }
    const ara = JSON.stringify(noves);
    if (ara === this.darrer) return;
    this.darrer = ara;
    this.dades = noves;
    this.emit('seguiment', noves);
  }

  // Afegeix les converses d'aquest ordinador a la llista, només si han canviat. Ho escriu directament
  // al repositori, sense cap carpeta de treball ni executar-hi res del que hi ha.
  async puja() {
    if (!this.dades.actiu || this.dades.error) return false;
    const llistes = {}, pujades = {};
    for (const [id, dona] of Object.entries(this.propies)) {
      const fils = await dona().catch(() => null); // si no es pot llegir, es queda com estava
      if (!fils) continue;
      const e = empremta(fils), abans = this.pujat[id];
      // Si n'hi ha cap que treballa, es renova de tant en tant: així se sap que l'ordinador continua engegat.
      const toca = fils.some((f) => f.estat === 'treballant') && Date.now() - (abans?.t || 0) > RENOVA;
      if (e === abans?.empremta && !toca) continue;
      llistes[id] = fils;
      pujades[id] = { empremta: e, t: Date.now() };
    }
    if (!Object.keys(llistes).length) return false;
    for (let i = 1; ; i++) {
      try {
        const base = (await git(['rev-parse', 'FETCH_HEAD'])).trim();
        const blob = (await git(['hash-object', '-w', '--stdin'], posaLlista(await git(['show', `${base}:estat.json`]), llistes))).trim();
        const arbre = (await git(['ls-tree', base])).split('\n').map((l) => (l.endsWith('\testat.json') ? `100644 blob ${blob}\testat.json` : l)).join('\n');
        const commit = (await git(['commit-tree', (await git(['mktree'], arbre)).trim(), '-p', base, '-m', 'Converses de l’ordinador'])).trim();
        await git(['push', '-q', this.repositori, `${commit}:refs/heads/main`]);
        Object.assign(this.pujat, pujades);
        return true;
      } catch (err) {
        // Una altra conversa ha escrit alhora: es torna a partir del que hi ha ara.
        if (i >= 5) throw err;
        await new Promise((r) => setTimeout(r, 300 * i + Math.random() * 500));
        await git(['fetch', '-q', '--depth', '1', this.repositori, 'main']);
      }
    }
  }

  troba(id) { return this.dades.fils.find((f) => f.id === id); }
}
