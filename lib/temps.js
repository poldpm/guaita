// El temps del lloc configurat (Campdevànol per defecte), d'Open-Meteo: gratuït,
// sense compte ni clau. Es consulta cada 15 minuts des de l'ordinador.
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

export class Temps extends EventEmitter {
  constructor(cfg) {
    super();
    this.cfg = cfg.temps;
    this.dades = null;
  }

  iniciar() {
    const volta = () => this.#consulta().catch(() => {});
    volta();
    setInterval(volta, 15 * 60e3).unref();
  }

  async #consulta() {
    const { lat, lon, lloc } = this.cfg;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      '&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&timezone=auto&forecast_days=1';
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return;
    const j = await r.json();
    const codi = j.current?.weather_code;
    const [text, icona] = CODIS[codi] || ['', 'nuvol'];
    this.dades = {
      lloc,
      temperatura: Math.round(j.current?.temperature_2m),
      text,
      icona: icona === 'sol' && j.current?.is_day === 0 ? 'lluna' : icona,
      maxima: Math.round(j.daily?.temperature_2m_max?.[0]),
      minima: Math.round(j.daily?.temperature_2m_min?.[0]),
      pluja: j.daily?.precipitation_probability_max?.[0] ?? null,
      actualitzat: Date.now(),
    };
    this.emit('temps', this.dades);
  }
}
