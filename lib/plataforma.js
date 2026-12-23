// Tot el que depèn del sistema operatiu: música, volum, pantalla, obrir
// programes i la càrrega de la gràfica. Windows, macOS i Linux.
// Regla d'or: si alguna cosa falla, es retorna null i el panell ho mostra
// com a «—». Mai no ha de fer caure el servidor.
import { execFile, spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import readline from 'node:readline';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { programaChrome } from './cataleg.js';

const PLAT = process.platform;

function exec(cmd, args, { timeout = 4000 } = {}) {
  return new Promise((resol) => {
    execFile(cmd, args, { timeout, windowsHide: true, maxBuffer: 2 << 20 }, (err, stdout) => {
      resol({ err, stdout: String(stdout || '') });
    });
  });
}

// Executa una ordre passant-li text per l'entrada (pbcopy, xclip…). Retorna true si ha anat bé.
function entrada(cmd, args, text) {
  return new Promise((resol) => {
    try {
      // pbcopy llegeix segons l'idioma del sistema: amb UTF-8, els accents arriben bé.
      const env = { ...process.env, LANG: process.env.LANG?.includes('UTF-8') ? process.env.LANG : 'en_US.UTF-8' };
      const p = spawn(cmd, args, { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true, env });
      p.on('error', () => resol(false));
      p.on('exit', (codi) => resol(codi === 0));
      p.stdin.end(text, 'utf8');
    } catch {
      resol(false);
    }
  });
}

function solta(cmd, args, opcions = {}) {
  try {
    const p = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true, ...opcions });
    p.on('error', () => {});
    p.unref();
    return true;
  } catch {
    return false;
  }
}

// Obre un programa amb finestra i espera si el sistema l'ha pogut engegar. Sense windowsHide:
// a Windows, el programa heretaria la finestra amagada.
function engega(cmd, args, opcions = {}) {
  return new Promise((resol) => {
    try {
      const p = spawn(cmd, args, { detached: true, stdio: 'ignore', ...opcions });
      p.on('error', () => resol(false));
      p.on('spawn', () => { p.unref(); resol(true); });
    } catch {
      resol(false);
    }
  });
}

const esWeb = (s) => /^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[a-z]:\\/i.test(s);

// ───────────────────────── Windows ─────────────────────────
// Dos processos de PowerShell que viuen tant com Guaita (lib/windows/*.ps1):
//  · l'«observador» escriu cada 1,5 s què sona i quanta gràfica es fa servir;
//  · l'«executor» rep ordres per l'entrada (tecles multimèdia, apagar pantalla).
// Així no s'obre un PowerShell nou a cada toc, que tarda mig segon.
const DIR_WINDOWS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'windows');

function powershellViu(fitxer, nom, enLinia) {
  let proc = null;
  let intents = 0;
  const arrenca = () => {
    try {
      proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(DIR_WINDOWS, fitxer)], {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'ignore'],
      });
    } catch {
      proc = null;
      return;
    }
    proc.on('error', () => {});
    if (enLinia) {
      readline.createInterface({ input: proc.stdout }).on('line', enLinia);
    } else {
      proc.stdout.resume();
    }
    proc.on('exit', () => {
      proc = null;
      // Si mor, es torna a engegar (fins a 5 cops seguits).
      if (++intents <= 5) setTimeout(arrenca, 3000);
    });
    setTimeout(() => { intents = 0; }, 60000).unref();
  };
  arrenca();
  return {
    envia(linia) {
      if (!proc || !proc.stdin.writable) return false;
      proc.stdin.write(linia + '\n');
      return true;
    },
    atura() { try { proc?.kill(); } catch {} },
    nom,
  };
}

// ───────────────────────── macOS ─────────────────────────

const REPRODUCTORS_MAC = [
  { proces: 'Spotify', app: 'Spotify', nom: 'Spotify', duradaEnMs: true },
  { proces: 'Music', app: 'Music', nom: 'Música', duradaEnMs: false },
];

const nombre = (s) => {
  const n = parseFloat(String(s).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

async function musicaMac() {
  for (const r of REPRODUCTORS_MAC) {
    const { stdout: pid } = await exec('pgrep', ['-x', r.proces], { timeout: 1500 });
    if (!pid.trim()) continue;
    // Només es parla amb l'app si ja està oberta: així macOS no la llança
    // ni pregunta «On és Spotify?».
    const script = `tell application "${r.app}"
  if player state is stopped then return ""
  return (player state as string) & tab & (name of current track) & tab & (artist of current track) & tab & (player position as string) & tab & ((duration of current track) as string)
end tell`;
    const { stdout } = await exec('osascript', ['-e', script], { timeout: 2500 });
    const camps = stdout.replace(/\n$/, '').split('\t');
    if (camps.length < 5) continue;
    const durada = nombre(camps[4]);
    return {
      app: r.nom,
      titol: camps[1],
      artista: camps[2],
      estat: camps[0] === 'playing' ? 'sona' : 'pausa',
      posicio: nombre(camps[3]),
      durada: durada == null ? null : r.duradaEnMs ? durada / 1000 : durada,
      actualitzat: Date.now(),
      _app: r.app,
    };
  }
  return null;
}

// ───────────────────────── Linux ─────────────────────────

async function musicaLinux() {
  const fmt = '{{status}}\t{{title}}\t{{artist}}\t{{playerName}}\t{{position}}\t{{mpris:length}}';
  const { err, stdout } = await exec('playerctl', ['metadata', '--format', fmt], { timeout: 1500 });
  if (err || !stdout.trim()) return null;
  const [estat, titol, artista, app, pos, dur] = stdout.trim().split('\t');
  if (estat === 'Stopped') return null;
  return {
    app: app ? app[0].toUpperCase() + app.slice(1) : '',
    titol, artista,
    estat: estat === 'Playing' ? 'sona' : 'pausa',
    posicio: pos ? Number(pos) / 1e6 : null,
    durada: dur ? Number(dur) / 1e6 : null,
    actualitzat: Date.now(),
  };
}

// ───────────────────────── GPU ─────────────────────────

async function gpuMac() {
  const { stdout } = await exec('ioreg', ['-r', '-d', '1', '-w', '0', '-c', 'IOAccelerator'], { timeout: 2500 });
  const m = stdout.match(/"Device Utilization %"\s*=\s*(\d+)/);
  return m ? Number(m[1]) : null;
}

let teNvidia = null;
async function gpuNvidia() {
  if (teNvidia === false) return null;
  const { err, stdout } = await exec('nvidia-smi', ['--query-gpu=utilization.gpu', '--format=csv,noheader,nounits'], { timeout: 2500 });
  if (err) { teNvidia = false; return null; }
  teNvidia = true;
  const n = parseFloat(stdout.split('\n')[0]);
  return Number.isFinite(n) ? n : null;
}

async function gpuLinux() {
  const nv = await gpuNvidia();
  if (nv != null) return nv;
  try {
    const fs = await import('node:fs/promises');
    for (const c of ['card0', 'card1']) {
      try {
        const v = await fs.readFile(`/sys/class/drm/${c}/device/gpu_busy_percent`, 'utf8');
        return Number(v.trim());
      } catch {}
    }
  } catch {}
  return null;
}

// ───────────────────────── Interfície comuna ─────────────────────────

export class Plataforma extends EventEmitter {
  constructor() {
    super();
    this.musica = null;
    this.gpu = null;
    this.win = null;
  }

  iniciar() {
    if (PLAT === 'win32') {
      const observador = powershellViu('observador.ps1', 'observador', (linia) => {
        try {
          const d = JSON.parse(linia);
          this.gpu = typeof d.gpu === 'number' ? d.gpu : null;
          this.#posaMusica(d.musica ? normalitzaWin(d.musica) : null);
        } catch {}
      });
      const executor = powershellViu('executor.ps1', 'executor', (linia) => {
        if (linia.startsWith('davant ')) this.respDavant?.(linia.slice(7).trim());
      });
      this.win = { observador, executor };
      return;
    }
    const llegeixMusica = PLAT === 'darwin' ? musicaMac : musicaLinux;
    const llegeixGpu = PLAT === 'darwin' ? gpuMac : gpuLinux;
    let ocupat = false;
    const volta = async () => {
      if (ocupat) return;
      ocupat = true;
      try {
        const [m, g] = await Promise.all([llegeixMusica().catch(() => null), llegeixGpu().catch(() => null)]);
        this.gpu = g;
        this.#posaMusica(m);
      } finally {
        ocupat = false;
      }
    };
    volta();
    setInterval(volta, 2000).unref();
  }

  atura() {
    this.win?.observador.atura();
    this.win?.executor.atura();
  }

  #posaMusica(m) {
    const clau = (x) => (x ? `${x.app}|${x.titol}|${x.artista}|${x.estat}|${Math.round(x.durada || 0)}` : '');
    const canvi = clau(m) !== clau(this.musica);
    // La posició es corregeix si s'ha desviat més de 3 s de l'estimació.
    const desviat = m && this.musica && m.posicio != null && this.musica.posicio != null &&
      Math.abs(estima(m) - estima(this.musica)) > 3;
    this.musica = m;
    if (canvi || desviat) this.emit('musica', this.musicaPublica());
  }

  musicaPublica() {
    if (!this.musica) return null;
    const { _app, ...resta } = this.musica;
    return resta;
  }

  async musicaOrdre(ordre) {
    if (!['play', 'seguent', 'anterior'].includes(ordre)) return false;
    if (PLAT === 'win32') return this.win.executor.envia(ordre);
    if (PLAT === 'darwin') {
      let app = this.musica?._app;
      if (!app) {
        for (const r of REPRODUCTORS_MAC) {
          const { stdout } = await exec('pgrep', ['-x', r.proces], { timeout: 1500 });
          if (stdout.trim()) { app = r.app; break; }
        }
      }
      if (!app) return false;
      const verb = { play: 'playpause', seguent: 'next track', anterior: 'previous track' }[ordre];
      const { err } = await exec('osascript', ['-e', `tell application "${app}" to ${verb}`]);
      setTimeout(() => this.emit('refresca'), 400);
      return !err;
    }
    const verb = { play: 'play-pause', seguent: 'next', anterior: 'previous' }[ordre];
    const { err } = await exec('playerctl', [verb]);
    return !err;
  }

  async accio(nom) {
    if (PLAT === 'win32') {
      if (nom === 'bloquejar') return solta('rundll32.exe', ['user32.dll,LockWorkStation']);
      if (['silenci', 'volum-avall', 'volum-amunt', 'apagar-pantalla'].includes(nom)) return this.win.executor.envia(nom);
      return false;
    }
    if (PLAT === 'darwin') {
      const scripts = {
        silenci: 'set volume output muted not (output muted of (get volume settings))',
        'volum-avall': 'set volume output volume ((output volume of (get volume settings)) - 8)',
        'volum-amunt': 'set volume output volume ((output volume of (get volume settings)) + 8)',
      };
      if (scripts[nom]) return !(await exec('osascript', ['-e', scripts[nom]])).err;
      // Apagar la pantalla també la bloqueja si el Mac demana contrasenya en despertar.
      if (nom === 'apagar-pantalla' || nom === 'bloquejar') return !(await exec('pmset', ['displaysleepnow'])).err;
      return false;
    }
    const ordres = {
      silenci: ['pactl', ['set-sink-mute', '@DEFAULT_SINK@', 'toggle']],
      'volum-avall': ['pactl', ['set-sink-volume', '@DEFAULT_SINK@', '-6%']],
      'volum-amunt': ['pactl', ['set-sink-volume', '@DEFAULT_SINK@', '+6%']],
      bloquejar: ['loginctl', ['lock-session']],
      'apagar-pantalla': ['xset', ['dpms', 'force', 'off']],
    };
    if (!ordres[nom]) return false;
    return !(await exec(...ordres[nom])).err;
  }

  // Escriu el text dictat on hi hagi el cursor: el posa al porta-retalls i prem Ctrl+V (Cmd+V al Mac).
  // Amb «retorn», després prem Retorn (per exemple, per enviar-ho a Claude Code).
  async enganxa(text, retorn) {
    const net = String(text || '').slice(0, 8000);
    if (!net.trim()) return { ok: false, error: 'No hi ha text.' };
    if (PLAT === 'win32') {
      const ordre = (retorn ? 'enganxa-retorn ' : 'enganxa ') + Buffer.from(net, 'utf8').toString('base64');
      return { ok: this.win.executor.envia(ordre) };
    }
    if (PLAT === 'darwin') {
      const copia = await entrada('pbcopy', [], net);
      if (!copia) return { ok: false, error: 'No he pogut copiar el text al Mac.' };
      const tecles = 'tell application "System Events" to keystroke "v" using command down' +
        (retorn ? '\ndelay 0.25\ntell application "System Events" to key code 36' : '');
      const { err } = await exec('osascript', ['-e', tecles]);
      return err
        ? { ok: false, error: 'El text és al porta-retalls, però el Mac no em deixa enganxar-lo. Dona permís d’Accessibilitat al Terminal (Configuració del Sistema → Privacitat i seguretat → Accessibilitat).' }
        : { ok: true };
    }
    const wayland = !!process.env.WAYLAND_DISPLAY;
    const copia = wayland ? await entrada('wl-copy', [], net) : await entrada('xclip', ['-selection', 'clipboard'], net);
    if (!copia) return { ok: false, error: wayland ? 'Falta wl-clipboard (wl-copy).' : 'Falta xclip.' };
    const tecles = wayland ? ['wtype', ['-M', 'ctrl', 'v', '-m', 'ctrl']] : ['xdotool', ['key', '--clearmodifiers', 'ctrl+v']];
    const { err } = await exec(...tecles);
    if (!err && retorn) await exec(...(wayland ? ['wtype', ['-k', 'Return']] : ['xdotool', ['key', 'Return']]));
    return err ? { ok: false, error: `El text és al porta-retalls, però falta ${tecles[0]} per enganxar-lo.` } : { ok: true };
  }

  // El programa que hi ha al davant («claude», «chrome»…), o null si no es pot saber.
  davant() {
    if (PLAT !== 'win32') return Promise.resolve(null);
    return new Promise((resol) => {
      const rellotge = setTimeout(() => this.respDavant?.(''), 2500);
      this.respDavant = (nom) => { clearTimeout(rellotge); this.respDavant = null; resol(nom); };
      if (!this.win.executor.envia('davant')) this.respDavant('');
    });
  }

  obre(objectiu) {
    if (!objectiu) return false;
    if (PLAT === 'win32') {
      // «start» obre programes, rutes i adreces (https:, spotify:, ms-settings:…).
      const net = String(objectiu).replace(/"/g, '');
      return solta('cmd.exe', ['/d', '/s', '/c', `start "" "${net}"`], { windowsVerbatimArguments: true });
    }
    if (PLAT === 'darwin') {
      return esWeb(objectiu) || objectiu.startsWith('/') ? solta('open', [objectiu]) : solta('open', ['-a', objectiu]);
    }
    if (esWeb(objectiu) || objectiu.startsWith('/')) return solta('xdg-open', [objectiu]);
    return solta(objectiu, []);
  }

  // Chrome amb un perfil concret i, si n'hi ha, les webs que s'hi han d'obrir.
  chrome(perfil, webs = []) {
    const exe = programaChrome();
    if (!exe) return Promise.resolve(false);
    const args = [`--profile-directory=${perfil}`, ...webs];
    return PLAT === 'darwin' ? engega('open', ['-na', exe, '--args', ...args]) : engega(exe, args);
  }

  // Un programa de la llista del menú d'Inici (lib/cataleg.js). Si ja és obert, Windows el porta al davant.
  programa(id) {
    if (PLAT === 'win32') return engega('explorer.exe', [`shell:AppsFolder\\${id}`]);
    return PLAT === 'darwin' ? engega('open', ['-a', id]) : engega(id, []);
  }

  // Una carpeta o un fitxer, amb el programa que hi té associat.
  carpeta(cami) {
    if (PLAT === 'win32') return engega('explorer.exe', [path.win32.normalize(cami).replace(/(?<!:)\\+$/, '')]);
    return engega(PLAT === 'darwin' ? 'open' : 'xdg-open', [cami]);
  }

  // Una combinació de tecles ja validada: { text: 'ctrl+shift+m', codis: [17, 16, 77] }.
  async tecles(t) {
    if (!t) return false;
    if (PLAT === 'win32') return this.win.executor.envia('tecles ' + t.codis.join(','));
    if (PLAT === 'linux') {
      const noms = { win: 'super', enter: 'Return', esc: 'Escape', tab: 'Tab', space: 'space', backspace: 'BackSpace', delete: 'Delete', insert: 'Insert', home: 'Home', end: 'End', pageup: 'Prior', pagedown: 'Next', left: 'Left', right: 'Right', up: 'Up', down: 'Down', printscreen: 'Print' };
      const combo = t.text.split('+').map((k) => noms[k] || (/^f\d+$/.test(k) ? k.toUpperCase() : k)).join('+');
      return !(await exec('xdotool', ['key', '--clearmodifiers', combo])).err;
    }
    return false;
  }

  ordre(linia) {
    // Ordres pròpies escrites a mà a l'ordinador (config.json o botons.json): s'executen tal qual.
    return solta(linia, [], { shell: true });
  }
}

function normalitzaWin(m) {
  if (!m.titol && !m.artista) return null;
  const app = String(m.app || '');
  const nomApp = /spotify/i.test(app) ? 'Spotify'
    : /chrome/i.test(app) ? 'Chrome'
    : /msedge|edge/i.test(app) ? 'Edge'
    : /firefox/i.test(app) ? 'Firefox'
    : /zune|music/i.test(app) ? 'Reproductor multimèdia'
    : app.replace(/\.exe$/i, '').split(/[!\\.]/).pop() || '';
  const durada = m.durada > 0 ? m.durada : null;
  return {
    app: nomApp,
    titol: m.titol,
    artista: m.artista,
    estat: m.estat === 'Playing' ? 'sona' : 'pausa',
    posicio: durada ? m.posicio : null,
    durada,
    actualitzat: m.actualitzat > 0 ? m.actualitzat : Date.now(),
  };
}

function estima(m) {
  if (m.posicio == null) return 0;
  return m.estat === 'sona' ? m.posicio + (Date.now() - m.actualitzat) / 1000 : m.posicio;
}
