// L'agenda: llegeix calendaris en format iCal (l'«adreça secreta» de Google
// Calendar, o la d'Outlook o iCloud) i en treu els esdeveniments d'avui i dels
// propers dies, amb les repeticions (classes setmanals, etc.) ja desplegades.
// No cal iniciar sessió enlloc: l'adreça secreta fa de clau.
import { EventEmitter } from 'node:events';

const DIA = 86400e3;
const CODIS_DIA = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

// ───────────── Lectura del format iCal ─────────────

const desplega = (text) => String(text).replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '');
const desescapa = (s) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

function llegeixLinia(l) {
  let i = 0;
  let cometes = false;
  for (; i < l.length; i++) {
    if (l[i] === '"') cometes = !cometes;
    else if (l[i] === ':' && !cometes) break;
  }
  const parts = l.slice(0, i).split(';');
  const params = {};
  for (const p of parts.slice(1)) {
    const j = p.indexOf('=');
    if (j > 0) params[p.slice(0, j).toUpperCase()] = p.slice(j + 1).replace(/^"|"$/g, '');
  }
  return { nom: parts[0].toUpperCase(), params, valor: l.slice(i + 1) };
}

// Una data del calendari «tal com es llegeix al rellotge» (hora de paret) i la zona on és vàlida.
function llegeixData(valor, params = {}) {
  const v = String(valor).trim();
  const nomesDia = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (nomesDia || params.VALUE === 'DATE') {
    const m = nomesDia || /^(\d{4})(\d{2})(\d{2})/.exec(v);
    return { y: +m[1], m: +m[2], d: +m[3], h: 0, mi: 0, s: 0, zona: null, diaSencer: true };
  }
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(v);
  if (!m) return null;
  return { y: +m[1], m: +m[2], d: +m[3], h: +m[4], mi: +m[5], s: +m[6], zona: m[7] ? 'UTC' : params.TZID || null, diaSencer: false };
}

function llegeixDurada(v) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(v).trim());
  if (!m) return null;
  const ms = ((+m[2] || 0) * 7 * DIA) + ((+m[3] || 0) * DIA) + ((+m[4] || 0) * 3600e3) + ((+m[5] || 0) * 60e3) + ((+m[6] || 0) * 1e3);
  return m[1] === '-' ? -ms : ms;
}

const formats = new Map();
function desfasament(t, zona) {
  let f = formats.get(zona);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: zona, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    formats.set(zona, f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(t / 1000) * 1000;
}

// Hora de paret → instant (ms). Les hores sense zona i els dies sencers són hora local de l'ordinador.
export function aInstant(w) {
  if (w.zona === 'UTC') return Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s);
  if (w.zona && !w.diaSencer) {
    try {
      const utc = Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s);
      const o1 = desfasament(utc, w.zona);
      const o2 = desfasament(utc - o1, w.zona);
      return utc - (o1 === o2 ? o1 : o2);
    } catch {
      // Zona desconeguda (per exemple, noms de Windows d'Outlook): s'agafa l'hora local.
    }
  }
  return new Date(w.y, w.m - 1, w.d, w.h, w.mi, w.s).getTime();
}

export function llegeixICS(text) {
  const esdeveniments = [];
  let ev = null;
  for (const l of desplega(text).split('\n')) {
    if (l === 'BEGIN:VEVENT') { ev = { exdates: [] }; continue; }
    if (l === 'END:VEVENT') { if (ev?.inici) esdeveniments.push(ev); ev = null; continue; }
    if (!ev || !l) continue;
    const { nom, params, valor } = llegeixLinia(l);
    switch (nom) {
      case 'UID': ev.uid = valor; break;
      case 'SUMMARY': ev.titol = desescapa(valor).trim(); break;
      case 'LOCATION': ev.lloc = desescapa(valor).trim(); break;
      case 'DTSTART': ev.inici = llegeixData(valor, params); break;
      case 'DTEND': ev.fi = llegeixData(valor, params); break;
      case 'DURATION': ev.durada = llegeixDurada(valor); break;
      case 'RRULE': ev.regla = Object.fromEntries(valor.split(';').map((p) => p.split('=')).filter((p) => p.length === 2).map(([k, v]) => [k.toUpperCase(), v])); break;
      case 'EXDATE': for (const v of valor.split(',')) { const d = llegeixData(v, params); if (d) ev.exdates.push(d); } break;
      case 'RECURRENCE-ID': ev.recurrencia = llegeixData(valor, params); break;
      case 'STATUS': ev.estat = valor.trim().toUpperCase(); break;
      default: break;
    }
  }
  return esdeveniments;
}

// ───────────── Repeticions (RRULE) ─────────────

const diaSetmana = (diaUTC) => new Date(diaUTC).getUTCDay();
const dillunsDe = (diaUTC) => diaUTC - ((diaSetmana(diaUTC) + 6) % 7) * DIA;
const diesDelMes = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

// Dies d'un mes que compleixen BYDAY («MO», «2TU», «-1FR») o BYMONTHDAY.
function diesDelMesSegons(y, m, regla, diaInicial) {
  const total = diesDelMes(y, m);
  if (regla.BYMONTHDAY) {
    return regla.BYMONTHDAY.split(',').map(Number).map((n) => (n < 0 ? total + n + 1 : n)).filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  }
  if (regla.BYDAY) {
    const dies = [];
    for (const codi of regla.BYDAY.split(',')) {
      const mm = /^([+-]?\d+)?([A-Z]{2})$/.exec(codi.trim());
      if (!mm) continue;
      const wd = CODIS_DIA[mm[2]];
      const coincidents = [];
      for (let d = 1; d <= total; d++) if (new Date(Date.UTC(y, m - 1, d)).getUTCDay() === wd) coincidents.push(d);
      if (!mm[1]) dies.push(...coincidents);
      else {
        const n = +mm[1];
        const d = n > 0 ? coincidents[n - 1] : coincidents[coincidents.length + n];
        if (d) dies.push(d);
      }
    }
    return [...new Set(dies)].sort((a, b) => a - b);
  }
  return diaInicial <= total ? [diaInicial] : [];
}

function expandeix(ev, desde, fins) {
  const w = ev.inici;
  const inici0 = aInstant(w);
  const r = ev.regla;
  if (!r) return [inici0];
  const freq = r.FREQ;
  const interval = Math.max(1, +r.INTERVAL || 1);
  const maxim = r.COUNT ? +r.COUNT : Infinity;
  const fiRegla = r.UNTIL ? (() => { const u = llegeixData(r.UNTIL); return u ? aInstant(u.diaSencer ? { ...u, h: 23, mi: 59, s: 59, diaSencer: false } : u) : Infinity; })() : Infinity;
  const exclosos = new Set(ev.exdates.map((d) => aInstant(d.diaSencer && !w.diaSencer ? { ...w, y: d.y, m: d.m, d: d.d } : d)));
  const filtreDies = r.BYDAY ? new Set(r.BYDAY.split(',').map((c) => CODIS_DIA[c.trim().slice(-2)])) : null;
  const filtreMesos = r.BYMONTH ? new Set(r.BYMONTH.split(',').map(Number)) : null;
  const dia0 = Date.UTC(w.y, w.m - 1, w.d);
  const sortida = [];
  let comptats = 0;

  const prova = (diaUTC) => {
    const d = new Date(diaUTC);
    const t = aInstant({ ...w, y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() });
    if (t < inici0) return true;
    if (t > fiRegla || comptats >= maxim || t > fins) return false;
    comptats++;
    if (!exclosos.has(t) && t >= desde - 2 * DIA) sortida.push(t);
    return true;
  };

  for (let periode = 0; periode < 2000; periode++) {
    let dies = [];
    if (freq === 'DAILY') {
      const dia = dia0 + periode * interval * DIA;
      const dt = new Date(dia);
      if ((!filtreDies || filtreDies.has(dt.getUTCDay())) && (!filtreMesos || filtreMesos.has(dt.getUTCMonth() + 1))) dies = [dia];
      else if (dia > fins + DIA) break;
    } else if (freq === 'WEEKLY') {
      const dilluns = dillunsDe(dia0) + periode * interval * 7 * DIA;
      const setmana = filtreDies ? [...filtreDies] : [diaSetmana(dia0)];
      dies = setmana.map((wd) => dilluns + ((wd + 6) % 7) * DIA).sort((a, b) => a - b);
    } else if (freq === 'MONTHLY') {
      const mesos = (w.m - 1) + periode * interval;
      const y = w.y + Math.floor(mesos / 12);
      const m = (mesos % 12) + 1;
      if (!filtreMesos || filtreMesos.has(m)) dies = diesDelMesSegons(y, m, r, w.d).map((d) => Date.UTC(y, m - 1, d));
      if (Date.UTC(y, m - 1, 1) > fins) break;
    } else if (freq === 'YEARLY') {
      const y = w.y + periode * interval;
      const mesos = filtreMesos ? [...filtreMesos].sort((a, b) => a - b) : [w.m];
      for (const m of mesos) dies.push(...diesDelMesSegons(y, m, r.BYDAY || r.BYMONTHDAY ? r : {}, w.d).map((d) => Date.UTC(y, m - 1, d)));
      if (Date.UTC(y, 0, 1) > fins) break;
    } else {
      return [inici0];
    }
    let segueix = true;
    for (const dia of dies) if (!(segueix = prova(dia))) break;
    if (!segueix) break;
  }
  return sortida;
}

export function esdevenimentsEntre(evs, desde, fins, calendari = '') {
  // Les excepcions (una classe canviada d'hora un dia concret) substitueixen la repetició d'aquell dia.
  const substituits = new Map();
  for (const ev of evs) {
    if (!ev.recurrencia) continue;
    const s = substituits.get(ev.uid) || new Set();
    s.add(aInstant(ev.recurrencia));
    substituits.set(ev.uid, s);
  }
  const sortida = [];
  for (const ev of evs) {
    if (ev.estat === 'CANCELLED') continue;
    const inici0 = aInstant(ev.inici);
    let durada = ev.fi ? aInstant(ev.fi) - inici0 : ev.durada != null ? ev.durada : ev.inici.diaSencer ? DIA : 0;
    if (!(durada >= 0)) durada = 0;
    const tretes = !ev.recurrencia ? substituits.get(ev.uid) : null;
    for (const t of expandeix(ev, desde, fins)) {
      if (tretes?.has(t)) continue;
      const fi = ev.inici.diaSencer && !ev.fi && !ev.durada ? t + DIA : t + durada;
      if (fi <= desde || t >= fins) continue;
      sortida.push({ titol: ev.titol || '(sense títol)', inici: t, fi, diaSencer: !!ev.inici.diaSencer, lloc: ev.lloc || '', calendari });
    }
  }
  return sortida;
}

// ───────────── El servei ─────────────

export class Agenda extends EventEmitter {
  constructor(cfg) {
    super();
    this.calendaris = (cfg.agenda?.calendaris || []).filter((c) => c && c.ics);
    this.dades = { configurada: this.calendaris.length > 0, esdeveniments: [], errors: [], actualitzat: null };
    this.llegits = new Map();
  }

  iniciar() {
    if (!this.calendaris.length) return;
    const volta = () => this.#llegeix().catch(() => {});
    volta();
    setInterval(volta, 10 * 60e3).unref();
    // A mitjanit es torna a calcular: «avui» ha canviat.
    setInterval(() => this.#calcula(), 60e3).unref();
  }

  async #llegeix() {
    const errors = [];
    await Promise.all(this.calendaris.map(async (c, i) => {
      const nom = c.nom || `Calendari ${i + 1}`;
      try {
        const url = String(c.ics).replace(/^webcal:/i, 'https:');
        const r = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'Guaita' } });
        if (!r.ok) throw new Error(`l’adreça respon ${r.status}`);
        const text = await r.text();
        if (!text.includes('BEGIN:VCALENDAR')) throw new Error('l’adreça no és un calendari iCal');
        this.llegits.set(i, { nom, evs: llegeixICS(text) });
      } catch (e) {
        errors.push(`No he pogut llegir «${nom}»: ${e.message}`);
      }
    }));
    this.dades.errors = errors;
    this.#calcula(true);
  }

  #calcula(forcat = false) {
    const avui = new Date();
    avui.setHours(0, 0, 0, 0);
    const desde = avui.getTime();
    const fins = desde + 8 * DIA;
    const llista = [];
    for (const { nom, evs } of this.llegits.values()) llista.push(...esdevenimentsEntre(evs, desde, fins, nom));
    llista.sort((a, b) => a.inici - b.inici || (b.diaSencer - a.diaSencer) || a.titol.localeCompare(b.titol));
    const clau = JSON.stringify(llista);
    if (!forcat && clau === this.#darrera) return;
    this.#darrera = clau;
    this.dades = { ...this.dades, esdeveniments: llista, actualitzat: Date.now() };
    this.emit('agenda', this.dades);
  }

  #darrera = '';
}
