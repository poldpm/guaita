// Els projectes d'en Pol amb Claude Code.
//
// Es troben sols a GitHub: cada repositori és un projecte, i les converses de
// Claude Code al web deixen l'enllaç a cada commit que fan
// («Claude-Session: https://claude.ai/code/session_…»). Així Guaita sap quina és
// l'última conversa de cada projecte sense que ningú l'hagi d'apuntar.
// A sobre, des de la tauleta es pot dir com es veu cada projecte (nom, icona, color i
// categoria), afegir-hi enllaços, una carpeta de l'ordinador, o fer projectes a mà.
import fs from 'node:fs';
import path from 'node:path';
import { nomNet } from './seguiment.js';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';

const API = 'https://api.github.com';
const SESSIO = /Claude-Session:\s*(https:\/\/claude\.ai\/code\/session_[A-Za-z0-9_-]+)/i;
const DOCS_FORA = /^(license|licence|changelog|contributing|code_of_conduct|security)(\.|$)/i;
const MAX_REPOS = 30;
const ANY = 365 * 86400e3;

const GRUPS = ['Personal', 'Escola'];
const MAX_GRUPS = 8;
const COLORS = ['turquesa', 'blau', 'lila', 'rosa', 'vermell', 'taronja', 'groc', 'verd'];
const MAX_ENLLAC = 6000; // cmd.exe talla les ordres de més de 8.191 caràcters
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

const netejaUrl = (u) => String(u || '').trim();
const esUrl = (u) => /^(https?:\/\/|[a-z][a-z0-9+.-]*:)/i.test(u);
const esConversa = (u) => /^((session|local)_[\w-]+$|https:\/\/([\w-]+\.)*claude\.(ai|com)\/|claude:\/\/)/i.test(u);

// Les converses de Claude Code, també les del núvol, s'obren dins l'app d'escriptori, amb el cursor
// ja al quadre d'escriure. També val només l'identificador (session_… o local_…).
export function enllacApp(url) {
  const id = String(url).match(/^(?:https:\/\/claude\.ai\/code\/)?((?:session|local)_[\w-]+)/)?.[1];
  return id ? 'claude://claude.ai/epitaxy/' + id : url;
}

// Una conversa nova de Claude Code a l'app: el text hi surt escrit, però no s'envia sol.
export function enllacNova(carpeta, text) {
  const q = [carpeta && 'folder=' + encodeURIComponent(carpeta), text && 'q=' + encodeURIComponent(text)].filter(Boolean);
  return 'claude://code/new' + (q.length ? '?' + q.join('&') : '');
}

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
    this.perfil = c.perfilChrome || ''; // el perfil de Chrome que té la sessió de claude.ai
    this.pausa = 1500;
    this.dades = dades;
    this.desa = desa;
    this.plataforma = plataforma;
    dades.projectes ||= { auto: {}, meus: {}, extra: {} };
    for (const k of ['auto', 'meus', 'extra']) dades.projectes[k] ||= {};
    dades.projectes.grups ||= GRUPS.map((nom) => ({ id: crypto.randomUUID().slice(0, 6), nom }));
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
      const elements = [];
      const conversa = x.conversa || base.converses?.[0]?.url || '';
      if (conversa) elements.push({ clau: 'conversa', tipus: 'conversa', nom: 'Conversa amb Claude', url: conversa, data: base.converses?.[0]?.data || x.conversaData || null });
      if (base.web) elements.push({ clau: 'web', tipus: 'web', nom: 'Web publicada', url: base.web });
      for (const d of base.docs || []) elements.push({ clau: 'doc:' + d.nom, tipus: 'doc', nom: d.nom, url: d.url });
      for (const e of x.enllacos || []) elements.push({ clau: 'enllac:' + e.id, tipus: 'enllac', nom: e.nom || e.url, url: e.url, id: e.id });
      if (x.carpeta || base.carpeta) elements.push({ clau: 'carpeta', tipus: 'carpeta', nom: 'Carpeta a l’ordinador', url: x.carpeta || base.carpeta });
      if (base.github) elements.push({ clau: 'github', tipus: 'github', nom: 'Repositori a GitHub', url: base.github });
      sortida.push({
        id,
        nom: x.nom || base.nom,
        descripcio: x.descripcio ?? base.descripcio ?? '',
        icona: x.icona || '',
        color: x.color || '',
        grup: P.grups.some((g) => g.id === x.grup) ? x.grup : '',
        font: base.font,
        privat: !!base.privat,
        actiu: Math.max(base.actiu || 0, x.obert || 0),
        obert: x.obert || 0,
        elements,
      });
    };
    for (const [id, p] of Object.entries(P.auto)) fusiona(id, p);
    for (const [id, p] of Object.entries(P.meus)) fusiona(id, { ...p, font: 'meu' });
    // Per ordre alfabètic: cada projecte ha de ser sempre al mateix lloc.
    sortida.sort((a, b) => a.nom.localeCompare(b.nom, 'ca', { sensitivity: 'base' }));
    return { projectes: sortida, grups: P.grups, ...this.estat };
  }

  #canvi() {
    this.desa(this.dades);
    this.emit('projectes', this.llista());
  }

  // ───────────── Obrir a l'ordinador ─────────────
  #troba(id) { return this.llista().projectes.find((x) => x.id === id); }

  // El projecte que té enllaçada una conversa (local_… o session_…).
  deConversa(id) {
    return id ? this.llista().projectes.find((p) => p.elements.some((e) => e.tipus === 'conversa' && e.url.includes(id))) : undefined;
  }
  // El projecte d'una carpeta: el de la ruta més llarga. Els que Guaita ha creat sol a partir d'una carpeta no compten.
  deCarpeta(cwd) {
    const net = (r) => String(r || '').toLowerCase().replace(/[\\/]+/g, '/').replace(/\/$/, '');
    const ruta = net(cwd);
    const base = (p) => net(p.elements.find((e) => e.clau === 'carpeta')?.url);
    return this.llista().projectes
      .filter((p) => !p.id.startsWith('carpeta:') && base(p) && (ruta === base(p) || ruta.startsWith(base(p) + '/')))
      .sort((a, b) => base(b).length - base(a).length)[0];
  }

  async #obreEnllac(adreca) {
    const url = enllacApp(adreca);
    if (this.perfil && /^https:\/\/([\w-]+\.)*claude\.(ai|com)\//i.test(url) && await this.plataforma.chrome(this.perfil, [url])) return true;
    return !!(await this.plataforma.obre(url));
  }

  // Sense «clau», la conversa del projecte. Si no en té, una de nova a la seva carpeta.
  async obre(id, clau) {
    const p = this.#troba(id);
    if (!p) return { ok: false, error: 'Aquest projecte ja no existeix.' };
    const e = p.elements.find((x) => x.clau === (clau || 'conversa'));
    if (clau && !e) return { ok: false, error: 'Aquest enllaç ja no hi és.' };
    const ok = await this.#obreEnllac(e ? e.url : enllacNova(p.elements.find((x) => x.clau === 'carpeta')?.url));
    if (!ok) return { ok: false, error: 'L’ordinador no ho ha pogut obrir.' };
    (this.dades.projectes.extra[id] ||= {}).obert = Date.now();
    this.#canvi();
    return { ok: true, nova: !e };
  }

  async obreConversa(url) {
    return await this.#obreEnllac(url) ? { ok: true } : { ok: false, error: 'L’ordinador no ho ha pogut obrir.' };
  }
  async obreNom(nom) {
    const p = this.llista().projectes.find((x) => nomNet(x.nom) === nomNet(nom) && x.elements.some((e) => e.clau === 'conversa'));
    return p ? this.obre(p.id) : { ok: false, error: 'Encara no sé quina conversa és. Obre-la des de l’app de Claude.' };
  }

  // Obre la conversa i hi escriu el text. Sense conversa (o sense projecte), n'obre una de nova amb el text a punt.
  async envia(id, text, retorn) {
    const net = String(text || '').trim().slice(0, 8000);
    if (!net) return { ok: false, error: 'No hi ha text.' };
    const p = id ? this.#troba(id) : null;
    if (id && !p) return { ok: false, error: 'Aquest projecte ja no existeix.' };
    const conversa = p?.elements.find((e) => e.clau === 'conversa');
    if (!conversa) {
      const url = enllacNova(p?.elements.find((x) => x.clau === 'carpeta')?.url, net);
      if (url.length > MAX_ENLLAC) return { ok: false, error: 'El text és massa llarg per començar una conversa. Obre-la primer i envia-hi el text en dues parts.' };
      if (!(await this.#obreEnllac(url))) return { ok: false, error: 'L’ordinador no ha pogut obrir Claude.' };
      if (p) { (this.dades.projectes.extra[id] ||= {}).obert = Date.now(); this.#canvi(); }
      return { ok: true, nova: true };
    }
    const r = await this.obre(id);
    if (!r.ok) return r;
    // Només s'escriu si al davant hi ha l'app de Claude o el navegador, segons l'enllaç: mai en una altra finestra.
    const esperat = enllacApp(conversa.url).startsWith('claude:') ? /^claude$/i : /^(claude|chrome|msedge|firefox|brave)$/i;
    let davant = '';
    for (let i = 0; i < 8; i++) {
      await espera(this.pausa);
      davant = await this.plataforma.davant();
      if (davant === null || esperat.test(davant)) break;
    }
    if (davant !== null && !esperat.test(davant)) {
      return { ok: false, error: 'La conversa no ha quedat al davant i no hi he escrit res. Torna-ho a provar.' };
    }
    await espera(this.pausa * 2); // que la conversa s'acabi de carregar
    return this.plataforma.enganxa(net, retorn);
  }

  // ───────────── Edicions des del mòbil ─────────────
  desaProjecte(cos) {
    const P = this.dades.projectes;
    let id = cos.id;
    if (cos.conversa && !esConversa(netejaUrl(cos.conversa))) return { ok: false, error: 'L’enllaç de la conversa ha de ser de claude.ai.' };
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
    if (cos.nom != null) {
      const nom = String(cos.nom).trim().slice(0, 60);
      if (P.meus[id]) P.meus[id].nom = nom || P.meus[id].nom;
      else x.nom = nom === P.auto[id].nom ? '' : nom;
    }
    if (cos.icona != null) x.icona = /^[a-z-]{1,24}$/.test(cos.icona) ? cos.icona : '';
    if (cos.color != null) x.color = COLORS.includes(cos.color) ? cos.color : '';
    if (cos.grup != null) x.grup = P.grups.some((g) => g.id === cos.grup) ? cos.grup : '';
    if (cos.conversa != null) {
      const u = netejaUrl(cos.conversa);
      x.conversa = u;
      x.conversaData = u ? Date.now() : null;
    }
    if (cos.carpeta != null) x.carpeta = String(cos.carpeta).trim();
    if (cos.amagat != null) x.amagat = !!cos.amagat;
    if (cos.nouEnllac) {
      const u = netejaUrl(cos.nouEnllac.url);
      if (!esUrl(u) && !/^([a-z]:\\|\/|~)/i.test(u)) return { ok: false, error: 'Enganxa un enllaç (https://…) o la ruta d’una carpeta.' };
      (x.enllacos ||= []).push({ id: crypto.randomUUID().slice(0, 6), nom: String(cos.nouEnllac.nom || '').trim().slice(0, 50), url: u });
    }
    if (cos.treuEnllac) x.enllacos = (x.enllacos || []).filter((e) => e.id !== cos.treuEnllac);
    this.#canvi();
    return { ok: true, id };
  }

  // Les categories: crear-ne, canviar-ne el nom i esborrar-ne. Els projectes no es perden mai: queden a «Tots».
  desaGrup(cos) {
    const P = this.dades.projectes;
    const g = P.grups.find((x) => x.id === cos.id);
    if (cos.accio === 'esborra') {
      if (!g) return { ok: false, error: 'Aquesta categoria ja no hi és.' };
      P.grups = P.grups.filter((x) => x !== g);
      this.#canvi();
      return { ok: true };
    }
    const nom = String(cos.nom || '').trim().slice(0, 24);
    if (!nom) return { ok: false, error: 'Posa-li un nom.' };
    if (cos.id) {
      if (!g) return { ok: false, error: 'Aquesta categoria ja no hi és.' };
      g.nom = nom;
      this.#canvi();
      return { ok: true, id: g.id };
    }
    if (P.grups.length >= MAX_GRUPS) return { ok: false, error: `No hi caben més de ${MAX_GRUPS} categories.` };
    const nou = { id: crypto.randomUUID().slice(0, 6), nom };
    P.grups.push(nou);
    this.#canvi();
    return { ok: true, id: nou.id };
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
