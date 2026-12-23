// Els botons de la tauleta: què fan, com es diuen, de quin color són i on van.
// Es guarden a botons.json i s'editen des del mateix panell.
//
// La primera pàgina («inici») és la que surt al costat del rellotge. Les altres ja no es veuen al panell
// (la pestanya Botons es va treure a la 2.5), però es conserven al fitxer.
// Cada pàgina té un nombre fix de llocs; un lloc buit és null.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { ARREL } from './config.js';
import { perfilsChrome, programes, programaChrome } from './cataleg.js';

export const FITXER_BOTONS = path.join(ARREL, 'botons.json');
export const LLOCS_INICI = 12;
export const LLOCS_PAGINA = 15;
const MAX_PAGINES = 12;
const MAX_IMATGE = 90 * 1024;

export const ACCIONS = {
  play: 'musica', seguent: 'musica', anterior: 'musica',
  silenci: 'accio', 'volum-avall': 'accio', 'volum-amunt': 'accio', 'apagar-pantalla': 'accio', bloquejar: 'accio',
  captura: 'win+shift+s', escriptori: 'win+d', finestres: 'win+tab', 'tanca-finestra': 'alt+f4',
};
const COLORS = ['', 'turquesa', 'blau', 'lila', 'rosa', 'vermell', 'taronja', 'groc', 'verd'];

// ───────────── Tecles ─────────────
const VK = {
  ctrl: 0x11, shift: 0x10, alt: 0x12, win: 0x5b,
  enter: 0x0d, esc: 0x1b, tab: 0x09, space: 0x20, backspace: 0x08, delete: 0x2e, insert: 0x2d,
  home: 0x24, end: 0x23, pageup: 0x21, pagedown: 0x22, left: 0x25, up: 0x26, right: 0x27, down: 0x28,
  printscreen: 0x2c, plus: 0xbb, minus: 0xbd, comma: 0xbc, period: 0xbe,
};
for (let i = 0; i < 26; i++) VK[String.fromCharCode(97 + i)] = 0x41 + i;
for (let i = 0; i < 10; i++) VK[i] = 0x30 + i;
for (let i = 1; i <= 24; i++) VK['f' + i] = 0x6f + i;
const MODIFICADORS = ['ctrl', 'shift', 'alt', 'win'];

// «Shift+Ctrl+M» → { text: 'ctrl+shift+m', codis: [17, 16, 77] }, o null si no és una combinació vàlida.
export function llegeixTecles(s) {
  const parts = String(s || '').toLowerCase().split('+').map((x) => x.trim()).filter(Boolean);
  const mods = MODIFICADORS.filter((m) => parts.includes(m));
  const tecles = parts.filter((p) => !MODIFICADORS.includes(p));
  if (tecles.length !== 1 || !Object.hasOwn(VK, tecles[0])) return null;
  const ordre = [...mods, tecles[0]];
  return { text: ordre.join('+'), codis: ordre.map((k) => VK[k]) };
}

// ───────────── Validació ─────────────
const talla = (s, n) => String(s ?? '').trim().slice(0, n);

export function llegeixWebs(v) {
  const linies = (Array.isArray(v) ? v : String(v || '').split(/\s+/)).map((x) => String(x).trim()).filter(Boolean);
  if (linies.length > 10) throw new Error('Com a màxim, deu webs per botó.');
  return linies.map((l) => {
    let u;
    try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(l) ? l : 'https://' + l); } catch { throw new Error(`«${l.slice(0, 60)}» no és una adreça web.`); }
    if (!/^https?:$/.test(u.protocol) || !u.hostname) throw new Error(`«${l.slice(0, 60)}» no és una adreça web.`);
    return u.href;
  });
}

// Comprova el que arriba del panell i en retorna només els camps que toquen. Llança un error que es pot ensenyar.
export function validaAccio(tipus, a, { perfils, apps, pagines, anterior }) {
  a = a || {};
  const perfil = talla(a.perfil, 80);
  // El perfil que el botó ja tenia es conserva, encara que ara Chrome no es pugui llegir.
  if (perfil && perfil !== anterior?.accio.perfil && !perfils.some((p) => p.id === perfil)) throw new Error('Aquest perfil de Chrome ja no hi és. Tria’n un altre.');
  switch (tipus) {
    case 'chrome':
      if (!perfil) throw new Error('Tria un perfil de Chrome.');
      return { perfil, webs: llegeixWebs(a.webs) };
    case 'web': {
      const webs = llegeixWebs(a.webs);
      if (!webs.length) throw new Error('Escriu l’adreça de la web.');
      return perfil ? { perfil, webs } : { webs };
    }
    case 'programa': {
      const app = apps.find((p) => p.id === a.app) || (anterior?.accio.app && anterior.accio.app === a.app ? { id: a.app, nom: anterior.accio.nomApp } : null);
      if (!app) throw new Error('Tria un programa de la llista.');
      return { app: app.id, nomApp: app.nom };
    }
    case 'carpeta': {
      const cami = talla(a.cami, 400).replace(/^"|"$/g, '');
      if (!/^([a-z]:[\\/]|\/(?!\/))/i.test(cami) || /["\r\n]/.test(cami)) throw new Error('Escriu la ruta sencera, com ara C:\\Claude.');
      return { cami };
    }
    case 'tecles': {
      const t = llegeixTecles(a.tecles);
      if (!t) throw new Error('Tria una tecla.');
      return { tecles: t.text };
    }
    case 'text': {
      const text = String(a.text ?? '').slice(0, 4000);
      if (!text.trim()) throw new Error('Escriu el text.');
      return { text, retorn: !!a.retorn };
    }
    case 'accio':
      if (!Object.hasOwn(ACCIONS, a.accio)) throw new Error('Tria una acció.');
      return { accio: a.accio };
    case 'pagina':
      if (!pagines.some((p) => p.id === a.desti)) throw new Error('Tria una pàgina.');
      return { desti: a.desti };
    default:
      throw new Error('Tria què ha de fer el botó.');
  }
}

const nouId = () => crypto.randomUUID().slice(0, 8);
const buits = (n) => Array(n).fill(null);

const botoPerfil = (p, nom) => ({
  id: nouId(), nom: nom.slice(0, 40), icona: 'chrome', color: p.personal ? 'blau' : 'turquesa',
  tipus: 'chrome', accio: { perfil: p.id, webs: [] },
});

export class Botons extends EventEmitter {
  constructor(cfg, plataforma, { fitxer = FITXER_BOTONS } = {}) {
    super();
    this.cfg = cfg;
    this.plataforma = plataforma;
    this.fitxer = fitxer;
    this.tauler = null;
    this.carrega();
  }

  carrega() {
    let text;
    try { text = fs.readFileSync(this.fitxer, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (text != null) {
      try {
        const t = JSON.parse(text);
        if (!Array.isArray(t.pagines) || !t.pagines.length) throw new Error('no hi ha pàgines');
        t.pagines.forEach((p, i) => {
          const n = i ? LLOCS_PAGINA : LLOCS_INICI;
          p.botons = [...(p.botons || []), ...buits(n)].slice(0, Math.max(n, (p.botons || []).length)).map((b) => b || null);
        });
        this.tauler = t;
        return;
      } catch (e) {
        // No es perd res: el fitxer es guarda a part i es torna a començar.
        const copia = this.fitxer.replace(/\.json$/, `.espatllat-${Date.now()}.json`);
        fs.renameSync(this.fitxer, copia);
        console.error(`  botons.json no es pot llegir (${e.message}). L’he guardat com a ${path.basename(copia)} i n’he fet un de nou.`);
      }
    }
    this.tauler = this.primerCop();
    this.desa();
  }

  desa() {
    const tmp = this.fitxer + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.tauler, null, 2) + '\n');
    fs.renameSync(tmp, this.fitxer);
  }

  // El primer cop: un botó per a cada perfil de Chrome, l'app de Claude (quan se sap on és)
  // i les dreceres que ja hi havia a config.json.
  primerCop() {
    const perfils = perfilsChrome();
    const escola = perfils.filter((p) => !p.personal);
    const personals = perfils.filter((p) => p.personal);
    const nom = (p) => (p.personal && personals.length === 1 ? 'Chrome personal' : !p.personal && escola.length === 1 ? 'Chrome escola' : `Chrome ${p.nom}`).slice(0, 40);
    const principals = [...personals, ...escola].slice(0, 6).map((p) => botoPerfil(p, nom(p)));
    const velles = (this.cfg.dreceres || []).map((d) => this.#deDrecera(d, escola.length === 1 ? escola[0].id : '')).filter(Boolean);
    const alInici = ['explorador', 'finder', 'fitxers', 'gmail', 'classroom', 'drive', 'spotify'];
    const primers = velles.filter((b) => alInici.includes(b.id));
    const resta = velles.filter((b) => !alInici.includes(b.id));
    const lliures = LLOCS_INICI - principals.length - 1;
    const inici = [...principals, null, ...primers.slice(0, lliures)];
    const mes = [...primers.slice(lliures), ...resta];
    const pagines = [{ id: 'inici', nom: 'Inici', botons: [...inici, ...buits(LLOCS_INICI)].slice(0, LLOCS_INICI) }];
    do {
      pagines.push({ id: nouId(), nom: pagines.length === 1 ? 'Més' : `Més ${pagines.length}`, botons: [...mes.splice(0, LLOCS_PAGINA), ...buits(LLOCS_PAGINA)].slice(0, LLOCS_PAGINA) });
    } while (mes.length);
    return { pagines, buscaClaude: principals.length, perfilsPosats: true };
  }

  #deDrecera(d, perfilEscola) {
    const b = { id: talla(d.id, 40) || nouId(), nom: talla(d.nom, 40) || 'Botó', icona: talla(d.icona, 30) || 'web', color: '' };
    if (d.accio && Object.hasOwn(ACCIONS, d.accio)) return { ...b, tipus: 'accio', accio: { accio: d.accio } };
    if (d.url) {
      try {
        const webs = llegeixWebs([d.url]);
        return { ...b, tipus: 'web', accio: perfilEscola && /classroom\.google\.com/.test(d.url) ? { perfil: perfilEscola, webs } : { webs } };
      } catch { return { ...b, tipus: 'propi', accio: { obre: String(d.url) } }; }
    }
    if (d.obre) return { ...b, tipus: 'propi', accio: { obre: String(d.obre) } };
    if (d.ordre) return { ...b, tipus: 'propi', accio: { ordre: String(d.ordre) } };
    return null;
  }

  // La llista de programes triga un parell de segons: es demana en engegar i, el primer cop,
  // s'hi busca l'app de Claude per posar-la al lloc que se li ha guardat.
  async iniciar() {
    this.posaPerfilsQueFalten(perfilsChrome());
    const apps = await programes();
    if (this.tauler.buscaClaude == null || !apps.length) return;
    const lloc = this.tauler.buscaClaude;
    delete this.tauler.buscaClaude;
    const claude = apps.find((p) => /^claude$/i.test(p.nom));
    const inici = this.tauler.pagines[0].botons;
    if (claude && !inici[lloc]) inici[lloc] = { id: nouId(), nom: 'Claude', icona: 'claude', color: 'taronja', tipus: 'programa', accio: { app: claude.id, nomApp: claude.nom } };
    this.#canvia();
  }

  // La 2.0.0 només posava quatre perfils i deixava fora els personals si n'hi havia molts de feina.
  // Es fa un sol cop: si després se'n treu un botó, no torna a sortir.
  posaPerfilsQueFalten(perfils) {
    if (this.tauler.perfilsPosats || !perfils.length) return;
    this.tauler.perfilsPosats = true;
    const posats = new Set(this.tauler.pagines.flatMap((p) => p.botons).filter((b) => b?.tipus === 'chrome').map((b) => b.accio.perfil));
    for (const p of perfils.filter((x) => !posats.has(x.id))) {
      const pagina = this.tauler.pagines.find((x) => x.botons.includes(null));
      if (!pagina) break;
      pagina.botons[pagina.botons.indexOf(null)] = botoPerfil(p, `Chrome ${p.nom}`);
    }
    this.#canvia();
  }

  nomDe(id) {
    return this.#troba(String(id))?.boto.nom || 'un botó sense nom';
  }

  #canvia() {
    this.desa();
    this.emit('tauler', this.public());
  }

  public() {
    return { pagines: this.tauler.pagines };
  }

  async cataleg() {
    return { perfils: perfilsChrome(), programes: await programes(), plataforma: process.platform };
  }

  #troba(id) {
    for (const p of this.tauler.pagines) {
      const lloc = p.botons.findIndex((b) => b && b.id === id);
      if (lloc >= 0) return { pagina: p, lloc, boto: p.botons[lloc] };
    }
    return null;
  }
  #pagina(id) {
    const p = this.tauler.pagines.find((x) => x.id === id);
    if (!p) throw new Error('Aquesta pàgina ja no existeix.');
    return p;
  }

  async desaBoto({ pagina, lloc, boto }) {
    boto = boto || {};
    const abans = boto.id ? this.#troba(String(boto.id)) : null;
    if (boto.id && !abans) throw new Error('Aquest botó ja no existeix.');
    const nom = talla(boto.nom, 40);
    const color = COLORS.includes(boto.color) ? boto.color : '';
    const imatge = String(boto.imatge || '');
    if (imatge && (imatge.length > MAX_IMATGE || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(imatge))) throw new Error('Aquesta imatge no es pot fer servir. Prova-ho amb una altra.');
    const nou = { id: abans ? abans.boto.id : nouId(), nom, icona: /^[a-z0-9-]{1,30}$/.test(boto.icona || '') ? boto.icona : 'web', color, ...(imatge ? { imatge } : {}) };
    if (boto.tipus === 'propi' && abans?.boto.tipus === 'propi') {
      // Les ordres escrites a mà a l'ordinador es poden rebatejar i moure, però des del panell no es poden escriure ni canviar.
      Object.assign(nou, { tipus: 'propi', accio: abans.boto.accio });
    } else {
      const apps = boto.tipus === 'programa' ? await programes() : [];
      nou.tipus = boto.tipus;
      nou.accio = validaAccio(boto.tipus, boto.accio, { perfils: perfilsChrome(), apps, pagines: this.tauler.pagines, anterior: abans?.boto });
    }
    // Es torna a buscar: mentre es llegien els programes, el tauler pot haver canviat.
    const actual = boto.id ? this.#troba(String(boto.id)) : null;
    if (boto.id && !actual) throw new Error('Aquest botó ja no existeix.');
    const p = this.#pagina(pagina);
    if (actual && actual.pagina === p) {
      p.botons[actual.lloc] = nou;
    } else {
      const lliure = Number.isInteger(lloc) && lloc >= 0 && lloc < p.botons.length && !p.botons[lloc] ? lloc : p.botons.indexOf(null);
      if (lliure < 0) throw new Error(`La pàgina «${p.nom}» és plena.`);
      if (actual) actual.pagina.botons[actual.lloc] = null;
      p.botons[lliure] = nou;
    }
    this.#canvia();
  }

  esborraBoto(id) {
    const t = this.#troba(String(id));
    if (t) { t.pagina.botons[t.lloc] = null; this.#canvia(); }
  }

  // Si al lloc nou ja hi ha un botó, s'intercanvien.
  mouBoto({ id, pagina, lloc }) {
    const t = this.#troba(String(id));
    if (!t) throw new Error('Aquest botó ja no existeix.');
    const p = this.#pagina(pagina);
    if (!Number.isInteger(lloc) || lloc < 0 || lloc >= p.botons.length) throw new Error('Aquest lloc no existeix.');
    const altre = p.botons[lloc];
    p.botons[lloc] = t.boto;
    if (altre !== t.boto) t.pagina.botons[t.lloc] = altre;
    this.#canvia();
  }

  canviaPagina({ accio, id, nom }) {
    const ps = this.tauler.pagines;
    let nova = null;
    if (accio === 'nova') {
      if (ps.length >= MAX_PAGINES) throw new Error('Ja tens el màxim de pàgines.');
      nova = { id: nouId(), nom: talla(nom, 24) || `Pàgina ${ps.length}`, botons: buits(LLOCS_PAGINA) };
      ps.push(nova);
    } else if (accio === 'nom') {
      const net = talla(nom, 24);
      if (!net) throw new Error('Posa-li un nom.');
      this.#pagina(id).nom = net;
    } else if (accio === 'esborra') {
      const p = this.#pagina(id);
      if (p === ps[0]) throw new Error('La pàgina d’inici no es pot esborrar.');
      if (ps.length <= 2) throw new Error('N’hi ha d’haver almenys una.');
      ps.splice(ps.indexOf(p), 1);
      // Els botons que hi portaven ja no van enlloc.
      for (const q of ps) q.botons = q.botons.map((b) => (b && b.tipus === 'pagina' && b.accio.desti === id ? null : b));
    } else {
      throw new Error('Acció desconeguda.');
    }
    this.#canvia();
    return nova?.id;
  }

  async executa(id) {
    const t = this.#troba(String(id));
    if (!t) return { ok: false, error: 'Aquest botó ja no existeix.' };
    const { tipus, accio: a } = t.boto;
    const pl = this.plataforma;
    const fet = (ok, error) => (ok ? { ok: true } : { ok: false, error });
    if ((tipus === 'chrome' || tipus === 'web') && a.perfil) {
      if (!programaChrome()) return { ok: false, error: 'No trobo Chrome en aquest ordinador.' };
      return fet(await pl.chrome(a.perfil, a.webs), 'No he pogut obrir Chrome.');
    }
    switch (tipus) {
      case 'web': return fet(a.webs.map((w) => pl.obre(w)).every(Boolean), 'No he pogut obrir la web.');
      case 'programa': return fet(await pl.programa(a.app), `No he pogut obrir ${a.nomApp}.`);
      case 'carpeta':
        if (!fs.existsSync(a.cami)) return { ok: false, error: `No trobo ${a.cami} en aquest ordinador.` };
        return fet(await pl.carpeta(a.cami), 'No he pogut obrir la carpeta.');
      case 'tecles': return fet(await pl.tecles(llegeixTecles(a.tecles)), 'No he pogut prémer les tecles.');
      case 'text': return pl.enganxa(a.text, a.retorn);
      case 'accio': {
        const com = ACCIONS[a.accio];
        const ok = com === 'musica' ? await pl.musicaOrdre(a.accio) : com === 'accio' ? await pl.accio(a.accio) : await pl.tecles(llegeixTecles(com));
        return fet(ok, 'No s’ha pogut fer.');
      }
      case 'propi': return fet(a.ordre ? pl.ordre(a.ordre) : pl.obre(a.obre), 'No s’ha pogut obrir.');
      default: return { ok: false, error: 'Aquest botó no fa res.' };
    }
  }
}
