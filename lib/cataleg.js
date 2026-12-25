// El que hi ha a l'ordinador per posar als botons: els perfils de Chrome i els
// programes instal·lats. Així, en crear un botó, es tria d'una llista i no cal
// saber cap ruta ni cap ordre.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PLAT = process.platform;
const DIR = path.dirname(fileURLToPath(import.meta.url));

export function dirChrome() {
  if (PLAT === 'win32') return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Google', 'Chrome', 'User Data');
  if (PLAT === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'Google', 'Chrome');
  return path.join(os.homedir(), '.config', 'google-chrome');
}

export function programaChrome() {
  if (PLAT === 'darwin') return 'Google Chrome';
  if (PLAT !== 'win32') return 'google-chrome';
  const arrels = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
  for (const a of arrels) {
    const f = path.join(a, 'Google', 'Chrome', 'Application', 'chrome.exe');
    if (fs.existsSync(f)) return f;
  }
  return null;
}

// Chrome guarda els perfils al fitxer «Local State»: carpeta, nom que hi has posat i compte.
export function llegeixPerfils(text) {
  let cau;
  try { cau = JSON.parse(text).profile.info_cache; } catch { return []; }
  return Object.entries(cau || {})
    .map(([id, p]) => {
      const correu = String(p.user_name || '');
      return { id, nom: String(p.name || p.gaia_name || id), correu, personal: !correu || /@(gmail|googlemail)\.com$/i.test(correu) };
    })
    .sort((a, b) => a.id.localeCompare(b.id, 'ca', { numeric: true }));
}

export function perfilsChrome() {
  try { return llegeixPerfils(fs.readFileSync(path.join(dirChrome(), 'Local State'), 'utf8')); } catch { return []; }
}

// Fora desinstal·ladors, manuals i pàgines web que els programes deixen al menú d'Inici.
const SOBRES = /uninstall|desinstal|read ?me|release notes|\b(help|manual|website|documentation|faq)s?\b/i;
export function netejaProgrames(llista) {
  const vistos = new Set();
  return (Array.isArray(llista) ? llista : [])
    .map((p) => ({ id: String(p?.AppID || ''), nom: String(p?.Name || '').trim() }))
    .filter((p) => p.id && p.nom && !SOBRES.test(p.nom) && !/^https?:/i.test(p.id) && !vistos.has(p.id) && vistos.add(p.id))
    .sort((a, b) => a.nom.localeCompare(b.nom, 'ca'));
}

let cau = { t: 0, programes: [] };
let enCurs = null;
export function programes({ refresca = false } = {}) {
  if (!refresca && cau.programes.length && Date.now() - cau.t < 5 * 60e3) return Promise.resolve(cau.programes);
  enCurs ||= llegeixProgrames().then((p) => {
    if (p.length) cau = { t: Date.now(), programes: p };
    enCurs = null;
    return cau.programes;
  });
  return enCurs;
}

function llegeixProgrames() {
  if (PLAT === 'win32') {
    return new Promise((resol) => {
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(DIR, 'windows', 'cataleg.ps1')],
        { timeout: 30000, windowsHide: true, maxBuffer: 8 << 20, encoding: 'utf8' }, (err, stdout) => {
          try { resol(netejaProgrames(JSON.parse(String(stdout).replace(/^\uFEFF/, '')))); } catch { resol([]); }
        });
    });
  }
  if (PLAT === 'darwin') {
    try {
      return Promise.resolve(netejaProgrames(fs.readdirSync('/Applications').filter((f) => f.endsWith('.app'))
        .map((f) => ({ Name: f.slice(0, -4), AppID: f.slice(0, -4) }))));
    } catch {}
  }
  return Promise.resolve([]);
}
