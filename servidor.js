// Guaita · el servidor que corre a l'ordinador.
// Serveix el panell al mòbil, li envia les dades en directe (Server-Sent
// Events) i executa el que el mòbil demana. Tot queda dins la xarxa de casa,
// protegit amb una clau, tret de la llista de converses (lib/seguiment.js).
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import qrcode from 'qrcode-terminal';
import { ARREL, carregaConfig, carregaDades, desaDades, desaConfig, normalitzaClau } from './lib/config.js';
import { Plataforma } from './lib/plataforma.js';
import { Sistema } from './lib/sistema.js';
import { Claude } from './lib/claude.js';
import { Temps } from './lib/temps.js';
import { Agenda, revisaAdreca, llegeixZip, DIR_CALENDARIS } from './lib/agenda.js';
import { Projectes, enllacApp } from './lib/projectes.js';
import { Converses } from './lib/converses.js';
import { Seguiment } from './lib/seguiment.js';
import { llistaLocal, MES } from './lib/ordinador.js';
import { llegeixXats, fitxerHistorial } from './lib/xats.js';
import { Botons } from './lib/botons.js';
import { obreXatiClaut } from './lib/xaticlaut.js';
import { Cable } from './lib/cable.js';

const { cfg } = carregaConfig();
const dades = carregaDades();
const PUBLIC = path.join(ARREL, 'public');
// La versió porta el commit de GitHub: així se sap del cert quina versió corre a cada ordinador.
function commitActual() {
  try {
    const git = path.join(ARREL, '.git');
    const head = fs.readFileSync(path.join(git, 'HEAD'), 'utf8').trim();
    if (!head.startsWith('ref:')) return head.slice(0, 7);
    const ref = head.slice(4).trim();
    try { return fs.readFileSync(path.join(git, ref), 'utf8').trim().slice(0, 7); } catch {}
    const linia = fs.readFileSync(path.join(git, 'packed-refs'), 'utf8').split('\n').find((l) => l.endsWith(' ' + ref));
    return linia ? linia.slice(0, 7) : '';
  } catch {
    return '';
  }
}
const COMMIT = commitActual();
const VERSIO = JSON.parse(fs.readFileSync(path.join(ARREL, 'package.json'), 'utf8')).version + (COMMIT ? ` · ${COMMIT}` : '');

const plataforma = new Plataforma();
const sistema = new Sistema(plataforma);
const claude = new Claude(cfg);
const temps = new Temps(cfg);
const agenda = new Agenda(cfg);
const projectes = new Projectes(cfg, dades, desaDades, plataforma);
const botons = new Botons(cfg, plataforma);
const converses = new Converses();
const seguiment = new Seguiment(cfg);
if (cfg.seguiment.ordinador) {
  seguiment.propies.ordinador = async () => llistaLocal(await converses.recents(Date.now() - MES), claude.estat().sessions);
  claude.on('canvi', () => seguiment.avisa());
}
if (cfg.seguiment.xats) seguiment.propies.xats = () => llegeixXats(fitxerHistorial(cfg.projectes.perfilChrome));

// ───────────── Clients connectats (SSE) ─────────────
const clients = new Set();
claude.mobils = () => clients.size;

function envia(esdeveniment, dada) {
  const msg = `event: ${esdeveniment}\ndata: ${JSON.stringify(dada)}\n\n`;
  for (const c of clients) c.write(msg);
}

function estatComplet() {
  return {
    versio: VERSIO,
    nom: cfg.nom,
    sistema: sistema.complet(),
    musica: plataforma.musicaPublica(),
    temps: temps.dades,
    agenda: agenda.dades,
    projectes: projectes.llista(),
    dictat: !!cfg.dictat?.actiu,
    claude: claude.estat(),
    seguiment: seguiment.dades,
    tauler: botons.public(),
    tasques: dades.tasques,
    focus: dades.focus,
  };
}

sistema.on('batec', (d) => envia('sistema', d));
plataforma.on('musica', (m) => envia('musica', m));
temps.on('temps', (t) => envia('temps', t));
agenda.on('agenda', (a) => envia('agenda', a));
projectes.on('projectes', (p) => envia('projectes', p));
botons.on('tauler', (t) => envia('tauler', t));
seguiment.on('seguiment', (s) => envia('seguiment', s));
claude.on('canvi', (c) => envia('claude', c));
claude.on('avis', async (a) => {
  const c = await anomena(a.sessio, a.cwd);
  // Quan acaba un ajudant que ha obert un altre fil, no cal que en Pol se n'assabenti.
  if (c?.ajudant && a.tipus === 'acabat') return;
  envia('avis', a);
});

// Posa a la sessió el nom del seu projecte o, si no en té cap, el títol que té a l'app de Claude.
async function anomena(sessio, cwd) {
  const c = await converses.cerca(sessio).catch(() => null);
  claude.posaNom(sessio, (projectes.deConversa(c?.id) || projectes.deCarpeta(cwd))?.nom || c?.titol);
  return c;
}

// ───────────── Seguretat ─────────────
const CLAU = normalitzaClau(cfg.clau);
const fallades = new Map();

function ipDe(req) {
  return String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
}
const esLocal = (req) => ['127.0.0.1', '::1'].includes(ipDe(req));

function clauValida(req, url) {
  const donada = normalitzaClau(req.headers['x-guaita-clau'] || url.searchParams.get('clau'));
  const a = Buffer.from(donada.padEnd(CLAU.length, '\0'));
  const b = Buffer.from(CLAU);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function bloquejat(req) {
  const f = fallades.get(ipDe(req));
  return f && f.n >= 10 && Date.now() - f.des < 10 * 60e3;
}
function apuntaFallada(req) {
  const ip = ipDe(req);
  const f = fallades.get(ip);
  if (!f || Date.now() - f.des > 10 * 60e3) fallades.set(ip, { n: 1, des: Date.now() });
  else f.n++;
}

// ───────────── Què fan els mòbils (a la finestra, perquè es vegi sense eines) ─────────────
function quiEs(req) {
  const ip = ipDe(req);
  return ip === '127.0.0.1' || ip === '::1' ? 'aquest ordinador' : ip;
}
function navegadorDe(req) {
  const ua = String(req.headers['user-agent'] || '');
  const and = ua.match(/Android ([\d.]+)(?:;\s*([^;)]+))?/);
  const so = and ? `Android ${and[1]}${and[2] && !/^(K|wv)$/.test(and[2].trim()) ? ' · ' + and[2].trim() : ''}`
    : /iPad|iPhone/.test(ua) ? 'iPad/iPhone' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : 'altre sistema';
  const nav = (ua.match(/SamsungBrowser\/\d+|EdgA?\/\d+|Firefox\/\d+|OPR\/\d+|Chrome\/\d+|Version\/\d+.*Safari/) || ['navegador desconegut'])[0].replace('/', ' ');
  return `${so} · ${nav}${/; wv\)/.test(ua) ? ' · dins d’una app' : ''}`;
}
const hora = () => new Date().toLocaleTimeString('ca', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const durada = (ms) => { const s = Math.round(ms / 1000); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; };
function informa(req, text) {
  const linia = `  Mòbil (${quiEs(req)}) · ${hora()} · ${text}`;
  console.log(linia);
  fs.appendFile(path.join(ARREL, 'diagnostic.log'), `${new Date().toISOString().slice(0, 10)} ${hora()} [${quiEs(req)}] (ordinador) ${text}\n`, () => {});
}

// ───────────── Utilitats HTTP ─────────────
const TIPUS = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.webm': 'video/webm', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon',
};

function json(res, codi, dada) {
  res.writeHead(codi, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(dada));
}

function llegeixCos(req, limit = 64 * 1024) {
  return new Promise((resol, rebutja) => {
    let mida = 0;
    const trossos = [];
    req.on('data', (t) => {
      mida += t.length;
      if (mida > limit) { rebutja(new Error('massa gran')); req.destroy(); return; }
      trossos.push(t);
    });
    req.on('end', () => {
      try { resol(trossos.length ? JSON.parse(Buffer.concat(trossos).toString('utf8')) : {}); } catch (e) { rebutja(e); }
    });
    req.on('error', rebutja);
  });
}

function serveixFitxer(res, ruta) {
  const net = path.normalize(decodeURIComponent(ruta)).replace(/^([/\\])+/, '');
  const fitxer = path.join(PUBLIC, net || 'index.html');
  if (!fitxer.startsWith(PUBLIC)) return json(res, 403, { error: 'No.' });
  fs.stat(fitxer, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('No existeix.');
    }
    const ext = path.extname(fitxer).toLowerCase();
    res.writeHead(200, {
      'Content-Type': TIPUS[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.woff2' ? 'public, max-age=31536000, immutable' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    fs.createReadStream(fitxer).pipe(res);
  });
}

// ───────────── Rutes ─────────────
async function gestiona(req, res) {
  const url = new URL(req.url, 'http://guaita');
  const ruta = url.pathname;

  if (!ruta.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Mètode no permès.' });
    if (ruta === '/' || ruta === '/index.html') informa(req, `ha obert el panell · ${navegadorDe(req)}`);
    return serveixFitxer(res, ruta === '/' ? '/index.html' : ruta);
  }

  // L'única ruta sense clau: només diu «sóc Guaita», perquè el mòbil sàpiga que ha de demanar la clau.
  if (ruta === '/api/hola') return json(res, 200, { guaita: true, versio: VERSIO });

  if (bloquejat(req)) return json(res, 429, { error: 'Massa intents amb una clau equivocada. Torna-ho a provar d’aquí a 10 minuts.' });
  if (!clauValida(req, url)) {
    apuntaFallada(req);
    if (ruta !== '/api/diagnostic') informa(req, 'ha fet servir una clau que no és la d’ara');
    return json(res, 401, { error: 'La clau no és correcta.' });
  }
  fallades.delete(ipDe(req));

  // ── Flux en directe ──
  if (ruta === '/api/flux' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 2000\n\n');
    res.write(`event: hola\ndata: ${JSON.stringify(estatComplet())}\n\n`);
    res.pelCable = esLocal(req) && /Android/.test(req.headers['user-agent'] || '');
    clients.add(res);
    const des = Date.now();
    informa(req, 'rep les dades en directe');
    const batec = setInterval(() => res.write(': batec\n\n'), 15000);
    req.on('close', () => {
      clearInterval(batec); clients.delete(res);
      informa(req, `ha deixat de rebre dades en directe (al cap de ${durada(Date.now() - des)})`);
    });
    return;
  }

  if (ruta === '/api/estat' && req.method === 'GET') return json(res, 200, estatComplet());

  if (req.method !== 'POST' && ruta !== '/api/processos') return json(res, 405, { error: 'Mètode no permès.' });

  let cos = {};
  if (req.method === 'POST') {
    // Els calendaris exportats poden fer uns quants megues; la resta de peticions són petites.
    const limit = ruta === '/api/agenda/fitxer' ? 25 * 1024 * 1024 : ruta === '/api/botons/desa' ? 256 * 1024 : 64 * 1024;
    try { cos = await llegeixCos(req, limit); } catch { return json(res, 400, { error: ruta === '/api/agenda/fitxer' ? 'El fitxer és massa gran (màxim uns 18 MB).' : 'Petició mal formada.' }); }
  }

  switch (ruta) {
    case '/api/musica':
      return json(res, 200, { ok: await plataforma.musicaOrdre(cos.ordre) });

    // ── Botons ──
    case '/api/boto': {
      const r = await botons.executa(cos.id);
      // Queda apuntat: si després passa res, se sap què s'havia premut.
      informa(req, `ha premut «${botons.nomDe(cos.id)}»${r.ok ? '' : ` · ${r.error}`}`);
      return json(res, 200, r);
    }

    case '/api/botons/cataleg':
      return json(res, 200, await botons.cataleg());

    case '/api/botons/desa':
    case '/api/botons/esborra':
    case '/api/botons/mou':
    case '/api/botons/pagina':
      try {
        let id;
        if (ruta === '/api/botons/desa') await botons.desaBoto(cos);
        else if (ruta === '/api/botons/esborra') botons.esborraBoto(cos.id);
        else if (ruta === '/api/botons/mou') botons.mouBoto(cos);
        else id = botons.canviaPagina(cos);
        return json(res, 200, { ok: true, id, tauler: botons.public() });
      } catch (e) {
        return json(res, 400, { error: e.message });
      }

    case '/api/dictat': {
      if (!cfg.dictat?.actiu) return json(res, 403, { error: 'El dictat està desactivat a config.json.' });
      const r = await plataforma.enganxa(cos.text, !!cos.retorn);
      return json(res, 200, r);
    }

    case '/api/projectes/obre':
      return json(res, 200, await projectes.obre(String(cos.id || ''), cos.clau ? String(cos.clau) : null));

    // Obre la conversa del projecte (o una de nova) i hi escriu el que has dictat.
    case '/api/projectes/envia':
      if (!cfg.dictat?.actiu) return json(res, 403, { error: 'El dictat està desactivat a config.json.' });
      return json(res, 200, await projectes.envia(cos.id ? String(cos.id) : null, cos.text, !!cos.retorn));

    case '/api/projectes/grup':
      return json(res, 200, { ...projectes.desaGrup(cos), llista: projectes.llista() });

    // Les respostes porten la llista ja actualitzada: el mòbil no ha d'esperar el flux.
    case '/api/projectes/desa':
      return json(res, 200, { ...projectes.desaProjecte(cos), llista: projectes.llista() });

    case '/api/projectes/esborra':
      return json(res, 200, { ...projectes.esborra(String(cos.id || '')), llista: projectes.llista() });

    case '/api/projectes/amagats':
      projectes.mostraAmagats();
      return json(res, 200, { ok: true });

    case '/api/projectes/sincronitza':
      projectes.sincronitza();
      return json(res, 200, { ok: true });

    case '/api/diagnostic': {
      // El que explica el mòbil: a diagnostic.log, i el que importa, també a la finestra.
      const linies = Array.isArray(cos.linies) ? cos.linies.slice(0, 60) : [];
      const qui = ipDe(req) === '127.0.0.1' || ipDe(req) === '::1' ? 'aquest ordinador' : ipDe(req);
      const text = linies.map((l) => `${new Date().toISOString().slice(0, 10)} ${String(l.t || '').slice(0, 8)} [${qui}] ${String(l.text || '').slice(0, 300)}`).join('\n');
      if (text) fs.appendFile(path.join(ARREL, 'diagnostic.log'), text + '\n', () => {});
      for (const l of linies) if (l.important) console.log(`  Mòbil (${qui}) · ${String(l.t || '').slice(0, 8)} · ${String(l.text || '').slice(0, 200)}`);
      return json(res, 200, { ok: true });
    }

    case '/api/agenda/calendari': {
      // Afegir o treure calendaris des del panell, sense tocar config.json a mà.
      const llista = (cfg.agenda.calendaris || []).filter((c) => c && c.ics);
      if (cos.accio === 'afegeix') {
        const ics = String(cos.ics || '').trim();
        const avis = revisaAdreca(ics);
        if (avis) return json(res, 400, { error: avis });
        llista.push({ nom: String(cos.nom || '').trim().slice(0, 40) || `Calendari ${llista.length + 1}`, ics });
      } else if (cos.accio === 'treu') {
        const i = Number(cos.index);
        if (!(i >= 0 && i < llista.length)) return json(res, 400, { error: 'Aquest calendari ja no hi és.' });
        const [tret] = llista.splice(i, 1);
        if (/^fitxer:/.test(tret.ics)) fs.rm(path.join(DIR_CALENDARIS, path.basename(tret.ics.slice(7))), { force: true }, () => {});
      } else {
        return json(res, 400, { error: 'Acció desconeguda.' });
      }
      cfg.agenda.calendaris = llista;
      desaConfig(cfg);
      agenda.posaCalendaris(llista);
      envia('agenda', agenda.dades);
      return json(res, 200, { ok: true, agenda: agenda.dades });
    }

    case '/api/agenda/fitxer': {
      // Un calendari exportat de Google (.zip o .ics), per als comptes sense adreça secreta.
      let buf;
      try { buf = Buffer.from(String(cos.contingut || ''), 'base64'); } catch { buf = Buffer.alloc(0); }
      if (!buf.length) return json(res, 400, { error: 'No he rebut cap fitxer.' });
      let textos = [];
      try {
        textos = buf.readUInt32LE(0) === 0x04034b50
          ? llegeixZip(buf).filter((f) => /\.ics$/i.test(f.nom)).map((f) => ({ nom: f.nom, text: f.contingut.toString('utf8') }))
          : [{ nom: cos.nomFitxer || 'calendari.ics', text: buf.toString('utf8') }];
      } catch (e) {
        return json(res, 400, { error: e.message });
      }
      textos = textos.filter((t) => t.text.includes('BEGIN:VCALENDAR'));
      if (!textos.length) return json(res, 400, { error: 'Aquest fitxer no té cap calendari. Ha de ser el .zip o el .ics que baixa Google Calendar en exportar.' });
      fs.mkdirSync(DIR_CALENDARIS, { recursive: true });
      const llista = (cfg.agenda.calendaris || []).filter((c) => c && c.ics);
      const base = String(cos.nom || '').trim().slice(0, 40);
      textos.forEach((t, k) => {
        const nom = base ? (textos.length > 1 ? `${base} ${k + 1}` : base) : t.nom.replace(/\.ics$/i, '').replace(/_.*$/, '').slice(0, 40);
        const fitxer = `${(nom || 'calendari').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'calendari'}-${crypto.randomUUID().slice(0, 6)}.ics`;
        fs.writeFileSync(path.join(DIR_CALENDARIS, fitxer), t.text);
        // Si ja n'hi havia un amb el mateix nom (pujat abans), se substitueix.
        const abans = llista.findIndex((c) => c.nom === nom && /^fitxer:/.test(c.ics));
        if (abans >= 0) {
          fs.rm(path.join(DIR_CALENDARIS, path.basename(llista[abans].ics.slice(7))), { force: true }, () => {});
          llista[abans] = { nom, ics: `fitxer:${fitxer}` };
        } else {
          llista.push({ nom, ics: `fitxer:${fitxer}` });
        }
      });
      cfg.agenda.calendaris = llista;
      desaConfig(cfg);
      agenda.posaCalendaris(llista);
      envia('agenda', agenda.dades);
      return json(res, 200, { ok: true, afegits: textos.length, agenda: agenda.dades });
    }

    case '/api/accio':
      if (!['silenci', 'volum-avall', 'volum-amunt', 'apagar-pantalla', 'bloquejar'].includes(cos.accio)) return json(res, 400, { error: 'Acció desconeguda.' });
      return json(res, 200, { ok: await plataforma.accio(cos.accio) });

    case '/api/processos':
      try { return json(res, 200, { processos: await sistema.processos() }); } catch { return json(res, 200, { processos: [] }); }

    case '/api/processos/tanca': {
      if (sistema.esProtegit(cos.nom)) return json(res, 403, { error: 'Aquest procés és del sistema: millor no tancar-lo.' });
      const pids = Array.isArray(cos.pids) ? cos.pids.map(Number) : [];
      return json(res, 200, { tancats: sistema.tanca(pids) });
    }

    case '/api/tasques': {
      const t = dades.tasques;
      if (cos.accio === 'afegeix' && String(cos.text || '').trim()) {
        t.push({ id: crypto.randomUUID().slice(0, 8), text: String(cos.text).trim().slice(0, 140), feta: false, creada: Date.now() });
      } else if (cos.accio === 'marca') {
        const x = t.find((y) => y.id === cos.id); if (x) x.feta = !x.feta;
      } else if (cos.accio === 'esborra') {
        dades.tasques = t.filter((y) => y.id !== cos.id);
      } else if (cos.accio === 'neteja') {
        dades.tasques = t.filter((y) => !y.feta);
      }
      desaDades(dades);
      envia('tasques', dades.tasques);
      return json(res, 200, { tasques: dades.tasques });
    }

    case '/api/focus': {
      const dia = String(cos.dia || '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(dia)) {
        dades.focus[dia] = (dades.focus[dia] || 0) + 1;
        // Només es guarden els darrers 60 dies.
        const dies = Object.keys(dades.focus).sort();
        while (dies.length > 60) delete dades.focus[dies.shift()];
        desaDades(dades);
        envia('focus', dades.focus);
      }
      return json(res, 200, { focus: dades.focus });
    }

    // ── Claude Code ──
    case '/api/claude/esdeveniment':
      if (!esLocal(req)) return json(res, 403, { error: 'Només des de l’ordinador.' });
      claude.esdeveniment(cos);
      if (!['PreToolUse', 'PostToolUse'].includes(cos.hook_event_name)) {
        const noms = { SessionStart: 'sessió oberta', UserPromptSubmit: 'li has demanat una cosa', Stop: 'ha acabat', Notification: 'avisa que t’espera', SessionEnd: 'sessió tancada' };
        console.log(`  Claude Code · ${hora()} · ${path.basename(String(cos.cwd || '')) || '?'} · ${noms[cos.hook_event_name] || cos.hook_event_name}`);
      }
      if (cos.hook_event_name === 'SessionStart' || cos.hook_event_name === 'UserPromptSubmit') {
        try { projectes.vistLocal(cos.cwd); } catch {}
        anomena(String(cos.session_id || ''), cos.cwd);
      }
      return json(res, 200, { ok: true });

    case '/api/claude/permis': {
      if (!esLocal(req)) return json(res, 403, { error: 'Només des de l’ordinador.' });
      console.log(`  Claude Code · ${hora()} · ${path.basename(String(cos.cwd || '')) || '?'} · demana permís (${cos.tool_name || '?'})`);
      const r = await claude.demanaPermis(cos, res);
      if (!res.writableEnded && !res.destroyed) json(res, 200, r);
      return;
    }

    case '/api/claude/decisio':
      return json(res, 200, { ok: claude.decideix(cos.id, cos.decisio) });

    // El botó de l'avís: obre aquella mateixa conversa a l'app de Claude.
    case '/api/claude/obre': {
      const id = String(cos.sessio || '');
      const c = await converses.cerca(id).catch(() => null);
      if (c && !c.ajudant) return json(res, 200, { ok: !!(await plataforma.obre(enllacApp(c.id))) });
      const p = projectes.deCarpeta(claude.sessions.get(id)?.cwd);
      if (p) return json(res, 200, await projectes.obre(p.id));
      if (c) return json(res, 200, { ok: !!(await plataforma.obre(enllacApp(c.id))) });
      return json(res, 200, { ok: false, error: 'No trobo aquesta conversa a l’app de Claude. Potser és en un terminal.' });
    }

    // El botó de sota del temps, a l'inici.
    case '/api/xaticlaut':
      return json(res, 200, { ok: await obreXatiClaut(plataforma, cfg.projectes.perfilChrome) });

    // Una conversa de la llista de seguiment. Si no porta enllaç, val la del projecte que es diu igual.
    case '/api/seguiment/obre': {
      const f = seguiment.troba(String(cos.id || ''));
      if (!f) return json(res, 200, { ok: false, error: 'Aquesta conversa ja no és a la llista.' });
      return json(res, 200, f.enllac ? await projectes.obreConversa(f.enllac) : await projectes.obreNom(f.titol));
    }

    case '/api/claude/remot':
      claude.posaRemot(cos.remot);
      return json(res, 200, { remot: claude.remot });

    default:
      return json(res, 404, { error: 'Aquesta adreça no existeix.' });
  }
}

// ───────────── Arrencada ─────────────
function adrecesLocals() {
  const virtuals = /vethernet|virtualbox|vmware|docker|wsl|hyper-v|loopback|utun|bridge|br-|veth|tailscale|zerotier/i;
  const totes = [];
  for (const [nom, ifs] of Object.entries(os.networkInterfaces())) {
    for (const i of ifs || []) {
      if (i.family !== 'IPv4' || i.internal) continue;
      totes.push({ nom, ip: i.address, virtual: virtuals.test(nom) });
    }
  }
  const privada = (ip) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
  return totes.sort((a, b) => (a.virtual - b.virtual) || (privada(b.ip) - privada(a.ip)) || (b.ip.startsWith('192.168.') - a.ip.startsWith('192.168.')));
}

const servidor = http.createServer((req, res) => {
  gestiona(req, res).catch((e) => {
    console.error('  Error:', e.message);
    if (!res.headersSent) json(res, 500, { error: 'Alguna cosa ha fallat a l’ordinador.' });
  });
});
servidor.requestTimeout = 0; // els permisos de Claude poden esperar uns minuts
servidor.headersTimeout = 30000;

servidor.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`\n  El port ${cfg.port} ja està ocupat. Potser Guaita ja està obert en una altra finestra?`);
    console.error('  Si vols fer servir un altre port, canvia «port» a config.json.\n');
  } else {
    console.error('\n  No s’ha pogut engegar Guaita:', e.message, '\n');
  }
  process.exit(1);
});

servidor.listen(cfg.port, '0.0.0.0', async () => {
  plataforma.iniciar();
  await sistema.iniciar();
  temps.iniciar();
  agenda.iniciar();
  seguiment.iniciar();
  projectes.iniciar();
  if (cfg.cable?.actiu !== false) new Cable({ port: cfg.port, clau: cfg.clau, connectada: () => [...clients].some((c) => c.pelCable) }).iniciar();
  botons.iniciar().catch((e) => console.error('  Botons:', e.message));

  const g = (s) => `\x1b[1m${s}\x1b[0m`;
  const v = (s) => `\x1b[32m${s}\x1b[0m`;

  // Com connectar el mòbil: el QR amb l'adreça de la xarxa de casa.
  const mostraConnexio = (adreces) => {
    const principal = adreces[0].ip;
    const enllac = `http://${principal}:${cfg.port}/?clau=${cfg.clau}`;
    console.log('  1. Connecta el mòbil a la mateixa wifi que aquest ordinador.');
    console.log('  2. Escaneja aquest codi amb la càmera del mòbil:');
    console.log('');
    qrcode.generate(enllac, { small: true }, (q) => console.log(q.replace(/^/gm, '     ')));
    console.log(`  O escriu al navegador del mòbil: ${v(`http://${principal}:${cfg.port}`)}`);
    console.log(`  i la clau: ${g(cfg.clau)}`);
    if (adreces.length > 1) {
      console.log('');
      console.log(`  Si no connecta, prova aquestes altres adreces: ${adreces.slice(1).map((a) => `${a.ip}:${cfg.port}`).join('  ')}`);
    }
  };

  console.log('');
  console.log(`  ${g('GUAITA')} ${VERSIO} · vigilant ${g(cfg.nom)}`);
  console.log('');
  const adreces = adrecesLocals();
  if (adreces.length) {
    mostraConnexio(adreces);
  } else {
    // Just en engegar l'ordinador, la wifi pot trigar uns segons: s'espera i el QR surt quan hi és.
    console.log('  Esperant la xarxa… El codi QR sortirà aquí quan l’ordinador estigui connectat.');
    const esperaXarxa = setInterval(() => {
      const ara = adrecesLocals();
      if (!ara.length) return;
      clearInterval(esperaXarxa);
      console.log('');
      mostraConnexio(ara);
      console.log('');
    }, 3000);
    setTimeout(() => clearInterval(esperaXarxa), 10 * 60e3).unref();
  }
  console.log('');
  console.log(`  Per obrir el panell en aquest ordinador (per exemple, per fer botons amb el teclat):`);
  console.log(`  ${v(`http://localhost:${cfg.port}/?clau=${cfg.clau}`)}`);
  console.log('  Per cable USB (el més fiable): endolla la tauleta. El README explica com preparar-la el primer cop.');
  if (!agenda.calendaris.length) console.log(`  ○ L’agenda és buida. Per veure-hi el teu calendari, enganxa l’adreça iCal a config.json (README, «Agenda»).`);
  console.log(claude.enllacat
    ? `  ${v('●')} Claude Code està enllaçat.`
    : `  ○ Claude Code encara no està enllaçat. Per fer-ho: ${g(process.platform === 'win32' ? 'npm.cmd run hooks' : 'npm run hooks')}`);
  console.log('');
  console.log('  Deixa aquesta finestra oberta. Per aturar Guaita: Ctrl+C');
  console.log('');
});

const plega = () => {
  plataforma.atura();
  for (const c of clients) c.end();
  servidor.close();
  process.exit(0);
};
process.on('SIGINT', plega);
process.on('SIGTERM', plega);
