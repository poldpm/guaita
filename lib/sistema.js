// Lectures de l'ordinador: processador, memòria, xarxa, disc, bateria.
// Es mostreja cada segon i es guarden els darrers 90 segons perquè les
// gràfiques del mòbil surtin plenes des del primer moment.
import os from 'node:os';
import { EventEmitter } from 'node:events';
import si from 'systeminformation';

const HISTORIA = 90;
const PROTEGITS = new Set([
  // Windows
  'system', 'idle', 'system idle process', 'registry', 'smss', 'csrss', 'wininit', 'winlogon', 'services',
  'lsass', 'svchost', 'dwm', 'explorer', 'fontdrvhost', 'memory compression', 'secure system',
  // macOS
  'kernel_task', 'launchd', 'windowserver', 'loginwindow', 'finder', 'dock', 'systemuiserver',
  // Linux
  'systemd', 'init', 'xorg', 'xwayland', 'gnome-shell', 'kwin_x11', 'kwin_wayland', 'plasmashell', 'pipewire', 'pulseaudio',
]);

export class Sistema extends EventEmitter {
  constructor(plataforma) {
    super();
    this.plataforma = plataforma;
    this.hist = { cpu: [], ram: [], gpu: [], baixada: [], pujada: [] };
    this.ara = { cpu: null, nuclis: [], ram: null, gpu: null, xarxa: null, disc: null, bateria: null, temperatura: null };
    this.fitxa = {};
  }

  async iniciar() {
    if (process.platform === 'win32') {
      // Un sol PowerShell viu per a totes les consultes: molt més lleuger.
      try { si.powerShellStart(); } catch {}
    }
    const cpus = os.cpus();
    this.fitxa = {
      ordinador: os.hostname(),
      so: { win32: 'Windows', darwin: 'macOS', linux: 'Linux' }[process.platform] || process.platform,
      processador: (cpus[0]?.model || '').replace(/\(R\)|\(TM\)|CPU|@.*$/g, '').replace(/\s+/g, ' ').trim(),
      nuclis: cpus.length,
      memoria: os.totalmem(),
    };
    si.networkStats().catch(() => {}); // la primera lectura de xarxa sempre surt buida
    this.#cicle('cpu', 1000, () => this.#llegeixCpu());
    this.#cicle('ram', 2000, () => this.#llegeixRam());
    this.#cicle('xarxa', process.platform === 'win32' ? 2000 : 1000, () => this.#llegeixXarxa());
    this.#cicle('disc', 60000, () => this.#llegeixDisc());
    this.#cicle('bateria', 30000, () => this.#llegeixBateria());
    this.#cicle('temperatura', 10000, () => this.#llegeixTemperatura());
    setInterval(() => this.#batec(), 1000).unref();
  }

  #cicle(nom, cada, fn) {
    let ocupat = false;
    const volta = async () => {
      if (ocupat) return;
      ocupat = true;
      try { await fn(); } catch {} finally { ocupat = false; }
    };
    volta();
    setInterval(volta, cada).unref();
  }

  async #llegeixCpu() {
    const c = await si.currentLoad();
    this.ara.cpu = arrodoneix(c.currentLoad);
    this.ara.nuclis = (c.cpus || []).map((n) => Math.round(n.load));
  }

  async #llegeixRam() {
    const m = await si.mem();
    // «active» és la memòria que es fa servir de debò (sense la memòria cau).
    const usat = m.active || m.used;
    this.ara.ram = { usat, total: m.total, percent: arrodoneix((usat / m.total) * 100) };
  }

  async #llegeixXarxa() {
    const xs = await si.networkStats();
    const x = (xs || []).find((i) => i.operstate === 'up' && i.rx_sec != null) || xs?.[0];
    if (!x || x.rx_sec == null) return;
    this.ara.xarxa = { baixada: Math.max(0, x.rx_sec), pujada: Math.max(0, x.tx_sec || 0), interficie: x.iface };
  }

  async #llegeixDisc() {
    const fss = await si.fsSize();
    const preferit = process.platform === 'win32' ? ['C:']
      : process.platform === 'darwin' ? ['/System/Volumes/Data', '/'] : ['/'];
    let d = null;
    for (const p of preferit) { d = fss.find((f) => f.mount === p || f.fs === p); if (d) break; }
    d = d || fss.sort((a, b) => b.size - a.size)[0];
    if (d) this.ara.disc = { usat: d.used, total: d.size, percent: arrodoneix(d.use) };
  }

  async #llegeixBateria() {
    const b = await si.battery();
    this.ara.bateria = b.hasBattery ? { percent: b.percent, carregant: !!b.isCharging } : null;
  }

  async #llegeixTemperatura() {
    const t = await si.cpuTemperature();
    this.ara.temperatura = Number.isFinite(t.main) && t.main > 0 ? Math.round(t.main) : null;
  }

  #batec() {
    this.ara.gpu = this.plataforma.gpu;
    const afegeix = (k, v) => {
      const h = this.hist[k];
      h.push(v == null ? null : v);
      if (h.length > HISTORIA) h.shift();
    };
    afegeix('cpu', this.ara.cpu);
    afegeix('ram', this.ara.ram?.percent);
    afegeix('gpu', this.ara.gpu);
    afegeix('baixada', this.ara.xarxa?.baixada);
    afegeix('pujada', this.ara.xarxa?.pujada);
    this.emit('batec', this.instantania());
  }

  instantania() {
    return { t: Date.now(), ...this.ara, actiu: os.uptime() };
  }

  complet() {
    return { fitxa: this.fitxa, historia: this.hist, ...this.instantania() };
  }

  async processos() {
    const llista = await si.processes();
    const grups = new Map();
    for (const p of llista.list || []) {
      if (!p.pid || p.pid === process.pid || p.pid === process.ppid) continue;
      const nom = String(p.name || '').replace(/\.exe$/i, '').trim();
      if (!nom) continue;
      const g = grups.get(nom) || { nom, cpu: 0, memoria: 0, pids: [] };
      g.cpu += p.cpu || 0;
      g.memoria += (p.memRss || 0) * 1024;
      g.pids.push(p.pid);
      grups.set(nom, g);
    }
    const nuclis = os.cpus().length || 1;
    return [...grups.values()]
      .map((g) => ({
        ...g,
        // A Windows el % ja és de tota la màquina; a macOS i Linux, per nucli.
        cpu: arrodoneix(process.platform === 'win32' ? g.cpu : g.cpu / nuclis),
        protegit: PROTEGITS.has(g.nom.toLowerCase()),
      }))
      .sort((a, b) => b.cpu - a.cpu || b.memoria - a.memoria)
      .slice(0, 8);
  }

  tanca(pids) {
    let tancats = 0;
    for (const pid of pids) {
      if (!Number.isInteger(pid) || pid <= 4 || pid === process.pid || pid === process.ppid) continue;
      try { process.kill(pid); tancats++; } catch {}
    }
    return tancats;
  }

  esProtegit(nom) {
    return PROTEGITS.has(String(nom || '').toLowerCase());
  }
}

function arrodoneix(n) {
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : null;
}
