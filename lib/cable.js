// La tauleta pel cable USB, amb adb. És el camí més segur: no depèn del wifi, i com que el
// panell s'obre a «localhost», el navegador el deixa mantenir la pantalla encesa.
// Cada pocs segons es mira si hi ha una tauleta endollada; si hi és, s'obre el camí
// (adb reverse), se li demana que no apagui la pantalla mentre carrega i s'hi obre el panell.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { ARREL } from './config.js';

const PER_WINDOWS = process.platform === 'win32';

export function buscaAdb(env = process.env) {
  const nom = PER_WINDOWS ? 'adb.exe' : 'adb';
  // winget no sempre fa la drecera a Links: el deixa a Packages/Google.PlatformTools_…
  const paquets = env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Packages');
  let delWinget = [];
  try { delWinget = fs.readdirSync(paquets).filter((d) => d.startsWith('Google.PlatformTools')).map((d) => path.join(paquets, d, 'platform-tools')); } catch {}
  const llocs = [
    path.join(ARREL, 'platform-tools'),
    ...String(env.PATH || env.Path || '').split(path.delimiter).filter(Boolean),
    // El PATH no es refresca fins que es torna a obrir la sessió: es mira on el deixen winget i Android Studio.
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links'),
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Android', 'Sdk', 'platform-tools'),
    ...delWinget,
  ].filter(Boolean);
  return llocs.map((l) => path.join(l, nom)).find((f) => fs.existsSync(f)) || null;
}

// «adb devices» → [{ serie, estat }], on estat és device, unauthorized, offline…
export function llegeixAparells(text) {
  return String(text).split(/\r?\n/).slice(1)
    .map((l) => l.match(/^(\S+)\t(\S+)/)).filter(Boolean)
    .map((m) => ({ serie: m[1], estat: m[2] }));
}

export class Cable {
  // connectada(): si ja hi ha una tauleta amb el panell obert pel cable.
  constructor({ port, clau, connectada, espera = 8000, cada = 5000, adb = buscaAdb }) {
    Object.assign(this, { port, clau, connectada, espera, cada, adb });
    this.vistos = new Map();
  }

  iniciar() {
    const volta = async () => {
      try { await this.mira(); } catch {}
      this.rellotge = setTimeout(volta, this.cada);
      this.rellotge.unref();
    };
    volta();
  }

  #exec(args) {
    return new Promise((resol) => {
      execFile(this.exe, args, { timeout: 10000, windowsHide: true }, (err, stdout, stderr) => resol({ ok: !err, text: String(stdout || '') + String(stderr || '') }));
    });
  }

  async mira() {
    this.exe = this.adb();
    if (!this.exe) return;
    const r = await this.#exec(['devices']);
    if (!r.ok) return;
    const aparells = llegeixAparells(r.text);
    for (const serie of [...this.vistos.keys()]) {
      if (!aparells.some((a) => a.serie === serie)) {
        this.vistos.delete(serie);
        console.log('  Cable USB: la tauleta s’ha desendollat.');
      }
    }
    for (const a of aparells) {
      const abans = this.vistos.get(a.serie);
      if (a.estat !== 'device') {
        if (a.estat === 'unauthorized' && abans !== a.estat) console.log('  Cable USB: a la tauleta, accepta «Permetre la depuració USB» i marca «Permet sempre».');
        this.vistos.set(a.serie, a.estat);
        continue;
      }
      // Es repeteix a cada volta: si adb s'ha reiniciat, el camí s'ha perdut.
      const cami = await this.#exec(['-s', a.serie, 'reverse', `tcp:${this.port}`, `tcp:${this.port}`]);
      if (!cami.ok || abans === 'device') continue;
      this.vistos.set(a.serie, 'device');
      console.log('  Cable USB: tauleta connectada. Ja no depèn del wifi.');
      await this.#exec(['-s', a.serie, 'shell', 'svc', 'power', 'stayon', 'usb']);
      // Si el panell ja hi era obert pel cable, es torna a connectar sol: només s'obre si no apareix.
      setTimeout(() => { if (this.vistos.get(a.serie) === 'device' && !this.connectada()) this.obre(a.serie); }, this.espera).unref();
    }
  }

  async obre(serie) {
    const url = `'http://localhost:${this.port}/?clau=${this.clau}'`;
    // L'identificador d'aplicació fa que Chrome aprofiti la mateixa pestanya cada vegada.
    const ordre = ['-s', serie, 'shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', url, '--es', 'com.android.browser.application_id', 'guaita'];
    const r = await this.#exec([...ordre, '-p', 'com.android.chrome']);
    if (!r.ok || /Error/.test(r.text)) await this.#exec(ordre);
  }
}
