// Configuració de Guaita: es crea sola el primer cop i en Pol la pot editar
// a mà (config.json). Mai es puja a GitHub: hi ha la clau.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ARREL = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const FITXER_CONFIG = path.join(ARREL, 'config.json');
export const FITXER_DADES = path.join(ARREL, 'dades.json');

// Sense 0/O, 1/I/L: la clau s'ha de poder llegir i teclejar sense dubtes.
const ALFABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function novaClau() {
  let s = '';
  while (s.length < 8) {
    const b = crypto.randomBytes(1)[0];
    if (b < 248) s += ALFABET[b % ALFABET.length]; // 248 = 31·8: sense biaix
  }
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

export const normalitzaClau = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function dreceresPerDefecte() {
  const accions = [
    { id: 'silenci', nom: 'Silenci', icona: 'silenci', accio: 'silenci' },
    { id: 'volum-avall', nom: 'Volum −', icona: 'volum-avall', accio: 'volum-avall' },
    { id: 'volum-amunt', nom: 'Volum +', icona: 'volum-amunt', accio: 'volum-amunt' },
    { id: 'apagar-pantalla', nom: 'Apaga la pantalla', icona: 'pantalla', accio: 'apagar-pantalla' },
  ];
  const web = [
    { id: 'gmail', nom: 'Gmail', icona: 'correu', url: 'https://mail.google.com' },
    { id: 'classroom', nom: 'Classroom', icona: 'aula', url: 'https://classroom.google.com' },
    { id: 'drive', nom: 'Drive', icona: 'carpeta-nuvol', url: 'https://drive.google.com' },
  ];
  if (process.platform === 'win32') {
    return [
      { id: 'terminal', nom: 'Terminal', icona: 'terminal', obre: 'wt' },
      { id: 'explorador', nom: 'Explorador', icona: 'carpeta', obre: 'explorer' },
      { id: 'vscode', nom: 'VS Code', icona: 'codi', obre: 'code' },
      { id: 'spotify', nom: 'Spotify', icona: 'musica', obre: 'spotify:' },
      ...web,
      { id: 'bloquejar', nom: 'Bloqueja', icona: 'cadenat', accio: 'bloquejar' },
      ...accions,
    ].slice(0, 12);
  }
  if (process.platform === 'darwin') {
    return [
      { id: 'terminal', nom: 'Terminal', icona: 'terminal', obre: 'Terminal' },
      { id: 'finder', nom: 'Finder', icona: 'carpeta', obre: 'Finder' },
      { id: 'vscode', nom: 'VS Code', icona: 'codi', obre: 'Visual Studio Code' },
      { id: 'spotify', nom: 'Spotify', icona: 'musica', obre: 'Spotify' },
      ...web,
      { id: 'bloquejar', nom: 'Bloqueja', icona: 'cadenat', accio: 'bloquejar' },
      ...accions,
    ].slice(0, 12);
  }
  return [
    { id: 'terminal', nom: 'Terminal', icona: 'terminal', obre: 'x-terminal-emulator' },
    { id: 'fitxers', nom: 'Fitxers', icona: 'carpeta', url: os.homedir() },
    { id: 'vscode', nom: 'VS Code', icona: 'codi', obre: 'code' },
    { id: 'spotify', nom: 'Spotify', icona: 'musica', obre: 'spotify' },
    ...web,
    { id: 'bloquejar', nom: 'Bloqueja', icona: 'cadenat', accio: 'bloquejar' },
    ...accions,
  ].slice(0, 12);
}

function nomOrdinador() {
  const h = os.hostname().replace(/\.local$/i, '').replace(/-PC$/i, '');
  return h.length > 18 ? h.slice(0, 18) : h;
}

export function perDefecte() {
  return {
    port: 7777,
    clau: novaClau(),
    nom: nomOrdinador(),
    // El primer lloc és «casa»: surt a la pàgina d'inici. La resta, a la pàgina Dia.
    temps: {
      llocs: [
        { nom: 'Campdevànol', lat: 42.22, lon: 2.17 },
        { nom: 'Vic', lat: 41.93, lon: 2.25 },
      ],
    },
    // Enganxa-hi l'adreça secreta en format iCal de cada calendari (vegeu el README).
    agenda: {
      calendaris: [
        { nom: 'Personal', ics: '' },
        { nom: 'Escola', ics: '' },
      ],
    },
    // El dictat escriu a l'ordinador el que dius al mòbil.
    dictat: { actiu: true },
    // Els projectes es troben sols a GitHub, en aquests comptes. El token només cal
    // per veure-hi també els repositoris privats (vegeu el README).
    // Les converses de claude.ai s'obren amb aquest perfil de Chrome («Default» és el primer que vas crear).
    projectes: { github: ['poldpm', 'poldpm-apps'], token: '', perfilChrome: 'Default' },
    // Repositori privat on Claude desa com van les converses (estat.json). Buit: no es fa servir.
    // «ordinador»: Guaita hi afegeix el títol i l'estat de les converses d'aquest ordinador.
    // «xats»: també els títols dels xats de Claude oberts al Chrome personal (llegeix l'historial).
    seguiment: { repositori: 'https://github.com/poldpm/guaita-estat.git', ordinador: true, xats: false },
    claude: {
      // Segons que el mòbil espera una resposta a un permís abans de
      // tornar la pregunta al terminal.
      esperaMaxima: 300,
    },
    dreceres: dreceresPerDefecte(),
  };
}

export function carregaConfig() {
  const base = perDefecte();
  let cfg = {};
  let nova = false;
  try {
    cfg = JSON.parse(fs.readFileSync(FITXER_CONFIG, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') {
      console.error(`\n  config.json té un error i no es pot llegir: ${e.message}`);
      console.error('  Arregla-ho o esborra el fitxer perquè Guaita en creï un de nou.\n');
      process.exit(1);
    }
    nova = true;
  }
  // Les configuracions d'abans tenien un sol lloc (lloc, lat, lon): es passa al format nou.
  const tempsVell = cfg.temps && !Array.isArray(cfg.temps.llocs) && Number.isFinite(+cfg.temps.lat);
  const final = {
    ...base,
    ...cfg,
    temps: tempsVell
      ? { llocs: [{ nom: cfg.temps.lloc || 'Casa', lat: +cfg.temps.lat, lon: +cfg.temps.lon }] }
      : { ...base.temps, ...(cfg.temps || {}) },
    agenda: { ...base.agenda, ...(cfg.agenda || {}) },
    dictat: { ...base.dictat, ...(cfg.dictat || {}) },
    projectes: { ...base.projectes, ...(cfg.projectes || {}) },
    seguiment: { ...base.seguiment, ...(cfg.seguiment || {}) },
    claude: { ...base.claude, ...(cfg.claude || {}) },
  };
  if (!Array.isArray(final.dreceres)) final.dreceres = base.dreceres;
  if (nova || JSON.stringify(cfg) !== JSON.stringify(final)) {
    fs.writeFileSync(FITXER_CONFIG, JSON.stringify(final, null, 2) + '\n');
  }
  return { cfg: final, nova };
}

export function desaConfig(cfg) {
  const tmp = FITXER_CONFIG + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2) + '\n');
  fs.renameSync(tmp, FITXER_CONFIG);
}

export function carregaDades() {
  try {
    const d = JSON.parse(fs.readFileSync(FITXER_DADES, 'utf8'));
    return { tasques: Array.isArray(d.tasques) ? d.tasques : [], focus: d.focus || {}, projectes: d.projectes || null };
  } catch {
    return { tasques: [], focus: {}, projectes: null };
  }
}

let escrivint = null;
export function desaDades(dades) {
  // Escriptura atòmica i agrupada: si arriben tres canvis seguits, se'n desa un.
  clearTimeout(escrivint);
  escrivint = setTimeout(() => {
    const tmp = FITXER_DADES + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(dades, null, 2));
    fs.renameSync(tmp, FITXER_DADES);
  }, 200);
}
