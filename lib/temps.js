// El temps d'Open-Meteo (gratuït, sense compte ni clau), per a un o més llocs:
// el primer és «casa» (Campdevànol per defecte) i surt a la pàgina d'inici;
// a la pàgina Dia hi ha la previsió per hores, el vent, la llum i l'isozero.
// Es consulta cada 15 minuts des de l'ordinador.
import { EventEmitter } from 'node:events';

const CODIS = {
  0: ['Serè', 'sol'], 1: ['Gairebé serè', 'sol'], 2: ['Mig ennuvolat', 'clarianes'], 3: ['Ennuvolat', 'nuvol'],
  45: ['Boira', 'boira'], 48: ['Boira gebradora', 'boira'],
  51: ['Plugim', 'pluja'], 53: ['Plugim', 'pluja'], 55: ['Plugim dens', 'pluja'], 56: ['Plugim gelat', 'pluja'], 57: ['Plugim gelat', 'pluja'],
  61: ['Pluja feble', 'pluja'], 63: ['Pluja', 'pluja'], 65: ['Pluja forta', 'pluja'], 66: ['Pluja gelada', 'pluja'], 67: ['Pluja gelada', 'pluja'],
  71: ['Neu feble', 'neu'], 73: ['Neu', 'neu'], 75: ['Neu forta', 'neu'], 77: ['Neu granulada', 'neu'],
  80: ['Ruixats', 'pluja'], 81: ['Ruixats', 'pluja'], 82: ['Ruixats forts', 'pluja'], 85: ['Ruixats de neu', 'neu'], 86: ['Ruixats de neu', 'neu'],
  95: ['Tempesta', 'tempesta'], 96: ['Tempesta i calamarsa', 'tempesta'], 99: ['Tempesta i calamarsa', 'tempesta'],
};

const descriu = (codi, esDeDia = true) => {
  const [text, icona] = CODIS[codi] || ['', 'nuvol'];
  return { text, icona: icona === 'sol' && !esDeDia ? 'lluna' : icona };
};

// Llegeix la configuració nova (llocs) i l'antiga (lloc, lat, lon).
export function llocsDe(cfg) {
  const t = cfg.temps || {};
  if (Array.isArray(t.llocs) && t.llocs.length) return t.llocs.filter((l) => Number.isFinite(+l.lat) && Number.isFinite(+l.lon));
  if (Number.isFinite(+t.lat)) return [{ nom: t.lloc || 'Casa', lat: +t.lat, lon: +t.lon }];
  return [];
}

const HORARI = 'temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,freezing_level_height,is_day';
const DIARI = 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,sunrise,sunset,uv_index_max,wind_speed_10m_max,wind_gusts_10m_max';
const ACTUAL = 'temperature_2m,weather_code,is_day,wind_speed_10m,wind_gusts_10m,wind_direction_10m';

export class Temps extends EventEmitter {
  constructor(cfg) {
    super();
    this.llocs = llocsDe(cfg);
    this.dades = null;
  }

  iniciar() {
    if (!this.llocs.length) return;
    const volta = () => this.#consulta().catch(() => {});
    volta();
    setInterval(volta, 15 * 60e3).unref();
  }

  async #consulta() {
    const lat = this.llocs.map((l) => l.lat).join(',');
    const lon = this.llocs.map((l) => l.lon).join(',');
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=${ACTUAL}&hourly=${HORARI}&daily=${DIARI}&timezone=auto&forecast_days=3&wind_speed_unit=kmh`;
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) return;
    let j = await r.json();
    if (!Array.isArray(j)) j = [j];
    const ara = Date.now();
    const llocs = j.map((d, i) => this.#lloc(d, this.llocs[i], ara)).filter(Boolean);
    if (!llocs.length) return;
    // Per compatibilitat, el primer lloc també va «a dalt de tot».
    const p = llocs[0];
    this.dades = {
      lloc: p.nom, temperatura: p.actual.temperatura, text: p.actual.text, icona: p.actual.icona,
      maxima: p.dies[0]?.max, minima: p.dies[0]?.min, pluja: p.dies[0]?.pluja ?? null,
      llocs, actualitzat: ara,
    };
    this.emit('temps', this.dades);
  }

  #lloc(d, lloc, ara) {
    if (!d?.current || !d.hourly || !d.daily) return null;
    const desfas = (d.utc_offset_seconds || 0) * 1000;
    // Open-Meteo dona l'hora local del lloc sense zona: es passa a instant.
    const instant = (iso) => Date.parse(iso + (iso.length === 10 ? 'T00:00' : '') + 'Z') - desfas;
    const h = d.hourly;
    const hores = [];
    for (let i = 0; i < h.time.length; i++) {
      const t = instant(h.time[i]);
      if (t < ara - 3600e3) continue;
      if (hores.length >= 25) break;
      hores.push({
        t,
        temp: rodo(h.temperature_2m[i], 1),
        pluja: h.precipitation_probability?.[i] ?? null,
        mm: rodo(h.precipitation?.[i], 1),
        ...descriu(h.weather_code[i], h.is_day?.[i] !== 0),
        vent: rodo(h.wind_speed_10m?.[i]),
        rafegues: rodo(h.wind_gusts_10m?.[i]),
        direccio: h.wind_direction_10m?.[i] ?? null,
        isozero: h.freezing_level_height?.[i] != null ? Math.round(h.freezing_level_height[i] / 50) * 50 : null,
      });
    }
    const dd = d.daily;
    const dies = dd.time.map((data, i) => ({
      t: instant(data),
      ...descriu(dd.weather_code[i]),
      max: rodo(dd.temperature_2m_max[i]),
      min: rodo(dd.temperature_2m_min[i]),
      pluja: dd.precipitation_probability_max?.[i] ?? null,
      mm: rodo(dd.precipitation_sum?.[i], 1),
      sortida: dd.sunrise?.[i] ? instant(dd.sunrise[i]) : null,
      posta: dd.sunset?.[i] ? instant(dd.sunset[i]) : null,
      uv: rodo(dd.uv_index_max?.[i]),
      ventMax: rodo(dd.wind_speed_10m_max?.[i]),
      rafeguesMax: rodo(dd.wind_gusts_10m_max?.[i]),
    }));
    const c = d.current;
    return {
      nom: lloc?.nom || lloc?.lloc || '',
      altitud: Math.round(d.elevation ?? 0),
      actual: {
        temperatura: rodo(c.temperature_2m),
        ...descriu(c.weather_code, c.is_day !== 0),
        vent: rodo(c.wind_speed_10m),
        rafegues: rodo(c.wind_gusts_10m),
        direccio: c.wind_direction_10m ?? null,
      },
      hores,
      dies,
    };
  }
}

function rodo(n, decimals = 0) {
  if (n == null || !Number.isFinite(+n)) return null;
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}
