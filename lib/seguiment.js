// El seguiment: com van totes les converses de Claude, també les del núvol, que des de
// l'ordinador no es veuen. Claude en desa una còpia (estat.json) en un repositori PRIVAT de GitHub
// i Guaita la llegeix amb el git de l'ordinador, que ja hi té la sessió iniciada.
import { EventEmitter } from 'node:events';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ARREL } from './config.js';

const DIR = path.join(ARREL, 'seguiment');
const CADA = 30e3;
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
    if (!p || !Array.isArray(p.fils)) continue;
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

function git(args) {
  return new Promise((resol, rebutja) => {
    execFile('git', args, {
      cwd: DIR, timeout: 30e3, windowsHide: true, maxBuffer: 4 * 1024 * 1024,
      // Mai cap finestra demanant la contrasenya: si no hi ha sessió, falla i prou.
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
    }, (e, sortida) => (e ? rebutja(e) : resol(sortida)));
  });
}

export class Seguiment extends EventEmitter {
  constructor(cfg) {
    super();
    this.repositori = cfg.seguiment?.repositori || '';
    this.dades = { actiu: false, fonts: [], fils: [], error: '' };
    this.darrer = '';
  }

  iniciar() {
    if (!this.repositori) return;
    // La volta següent comença quan acaba l'anterior: amb la xarxa lenta no se n'acumulen.
    const volta = async () => { await this.mira(); setTimeout(volta, CADA).unref(); };
    volta();
  }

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
      noves = { ...this.dades, error: 'No puc actualitzar la llista. Ho torno a provar cada mig minut.' };
    }
    const ara = JSON.stringify(noves);
    if (ara === this.darrer) return;
    this.darrer = ara;
    this.dades = noves;
    this.emit('seguiment', noves);
  }

  troba(id) { return this.dades.fils.find((f) => f.id === id); }
}
