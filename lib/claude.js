// El pont amb Claude Code. Els hooks (hook.js) avisen de cada pas de cada
// sessió; aquí es converteix en un estat que el mòbil entén: qui treballa,
// qui espera, qui ha acabat, i quins permisos estan pendents de resposta.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';

const MAX_REGISTRE = 40;
const CADUCITAT = 12 * 3600e3;

const curt = (s, n) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t;
};

// Treu el format Markdown del darrer missatge perquè es llegeixi net al mòbil.
const netejaMarkdown = (s) => String(s || '')
  .replace(/```[\s\S]*?```/g, ' ')
  .replace(/`([^`]*)`/g, '$1')
  .replace(/\*\*([^*]*)\*\*/g, '$1')
  .replace(/^#+\s*/gm, '')
  .replace(/^\s*[-*]\s+/gm, '')
  .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');

// El mateix, però sencer i amb els paràgrafs i les llistes: és el que s'ensenya a la finestra d'avís.
const MAX_AVIS = 2000;
export const textAvis = (s) => {
  const t = netejaMarkdown(String(s || '').replace(/```[^\n]*\n([\s\S]*?)```/g, '$1').replace(/^[ \t]*[-*][ \t]+/gm, '• '))
    .replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return t.length > MAX_AVIS ? t.slice(0, MAX_AVIS - 1).trimEnd() + '…' : t;
};

// El que Claude pregunta amb AskUserQuestion: cada pregunta i les opcions que dona.
const preguntes = (e) => (Array.isArray(e?.questions) ? e.questions : []).map((q) => [
  curt(q?.question, 300),
  ...(Array.isArray(q?.options) ? q.options : []).map((o) => `• ${curt(o?.label ?? o, 80)}`),
].join('\n')).join('\n\n');

const nomFitxer = (p, cwd) => {
  if (!p) return '';
  try {
    const rel = cwd ? path.relative(cwd, p) : p;
    return rel && !rel.startsWith('..') && rel.length < 60 ? rel : path.basename(p);
  } catch {
    return path.basename(String(p));
  }
};

export function descriuEina(eina, entrada = {}, cwd = '') {
  const e = String(eina || '');
  switch (e) {
    case 'Bash': return { accio: 'Executant una ordre', detall: curt(entrada.command, 400), breu: `Executant ${curt(entrada.command, 50)}` };
    case 'Edit':
    case 'MultiEdit': return { accio: 'Editant un fitxer', detall: nomFitxer(entrada.file_path, cwd), breu: `Editant ${nomFitxer(entrada.file_path, cwd)}` };
    case 'Write': return { accio: 'Escrivint un fitxer', detall: nomFitxer(entrada.file_path, cwd), breu: `Escrivint ${nomFitxer(entrada.file_path, cwd)}` };
    case 'NotebookEdit': return { accio: 'Editant un quadern', detall: nomFitxer(entrada.notebook_path, cwd), breu: 'Editant un quadern' };
    case 'Read': return { accio: 'Llegint un fitxer', detall: nomFitxer(entrada.file_path, cwd), breu: `Llegint ${nomFitxer(entrada.file_path, cwd)}` };
    case 'Grep':
    case 'Glob': return { accio: 'Cercant al codi', detall: curt(entrada.pattern, 200), breu: 'Cercant al codi' };
    case 'WebFetch': return { accio: 'Obrint una web', detall: curt(entrada.url, 300), breu: 'Llegint una web' };
    case 'WebSearch': return { accio: 'Cercant a internet', detall: curt(entrada.query, 300), breu: 'Cercant a internet' };
    case 'Task':
    case 'Agent': return { accio: 'Encarregant feina a un ajudant', detall: curt(entrada.description || entrada.prompt, 300), breu: 'Delegant una part' };
    case 'AskUserQuestion': return { accio: 'Et fa una pregunta', detall: preguntes(entrada), breu: 'Et fa una pregunta' };
    case 'ExitPlanMode': return { accio: 'Et proposa un pla', detall: textAvis(entrada.plan), breu: 'Et proposa un pla' };
    case 'TodoWrite': return { accio: 'Planificant', detall: '', breu: 'Planificant els passos' };
    default:
      if (e.startsWith('mcp__')) {
        const [, servidor, ...resta] = e.split('__');
        return { accio: `Fent servir ${servidor}`, detall: `${resta.join('__')} ${curt(JSON.stringify(entrada), 260)}`.trim(), breu: `Fent servir ${servidor}` };
      }
      return { accio: `Fent servir ${e}`, detall: curt(JSON.stringify(entrada), 300), breu: `Fent servir ${e}` };
  }
}

export function hooksInstallats() {
  try {
    const s = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.claude', 'settings.json'), 'utf8'));
    return JSON.stringify(s.hooks || {}).includes('guaita') && JSON.stringify(s.hooks || {}).includes('hook.js');
  } catch {
    return false;
  }
}

export class Claude extends EventEmitter {
  constructor(cfg) {
    super();
    this.cfg = cfg;
    this.sessions = new Map();
    this.pendents = new Map();
    this.darreraEina = new Map(); // el que cada sessió està a punt de fer, per dir-ho si s'atura a esperar-te
    this.registre = [];
    this.remot = true;
    this.mobils = () => 0;
    this.enllacat = hooksInstallats();
    setInterval(() => this.#neteja(), 60e3).unref();
  }

  estat() {
    return {
      remot: this.remot,
      enllacat: this.enllacat,
      sessions: [...this.sessions.values()].sort((a, b) => b.darrer - a.darrer),
      pendents: [...this.pendents.values()].map(({ resol, rellotge, ...p }) => p),
      registre: this.registre,
    };
  }

  #canvi() { this.emit('canvi', this.estat()); }

  #apunta(tipus, sessio, text) {
    this.registre.unshift({ t: Date.now(), tipus, projecte: sessio?.projecte || '', text: curt(text, 180) });
    this.registre.length = Math.min(this.registre.length, MAX_REGISTRE);
  }

  #sessio(d) {
    const id = String(d.session_id || 'sense-id');
    let s = this.sessions.get(id);
    if (!s) {
      const cwd = String(d.cwd || '');
      s = { id, cwd, projecte: path.basename(cwd) || 'Claude', estat: 'preparada', fent: '', encarrec: '', inici: Date.now(), darrer: Date.now() };
      this.sessions.set(id, s);
    }
    s.darrer = Date.now();
    return s;
  }

  // Si el permís es respon a l'ordinador, Claude Code no avisa el hook: el que es veu és que Claude continua.
  // PostToolUse retira la targeta de la mateixa eina; Stop, UserPromptSubmit i SessionEnd, totes les de la sessió.
  // (Si es denega a l'ordinador, Claude sí que tanca el hook, i això ja retira la targeta.)
  #retiraPendents(d) {
    const sessio = String(d.session_id || '');
    const ev = d.hook_event_name;
    let desc = null;
    if (ev === 'PostToolUse') {
      desc = descriuEina(d.tool_name, d.tool_input, this.sessions.get(sessio)?.cwd || d.cwd || '');
    } else if (!['Stop', 'UserPromptSubmit', 'SessionEnd'].includes(ev)) {
      return;
    }
    for (const p of [...this.pendents.values()]) {
      if (p.sessio !== sessio) continue;
      if (desc && (p.eina !== d.tool_name || p.accio !== desc.accio || p.detall !== desc.detall)) continue;
      p.resol(null, 'ordinador');
    }
  }

  esdeveniment(d) {
    this.enllacat = true;
    this.#retiraPendents(d);
    const ev = d.hook_event_name;
    if (ev === 'SessionEnd') {
      const s = this.sessions.get(String(d.session_id));
      if (s) { this.#apunta('fi', s, 'Sessió tancada'); this.sessions.delete(s.id); this.darreraEina.delete(s.id); }
      return this.#canvi();
    }
    const s = this.#sessio(d);
    switch (ev) {
      case 'SessionStart':
        if (d.source === 'startup' || d.source === 'resume') this.#apunta('inici', s, d.source === 'resume' ? 'Sessió represa' : 'Sessió nova');
        break;
      case 'UserPromptSubmit': {
        s.estat = 'treballant';
        s.fent = 'Pensant';
        const prompt = String(d.prompt || '').replace(/<pasted_content[\s\S]*?<\/pasted_content>/g, '[text enganxat]');
        s.encarrec = curt(prompt, 140);
        s.resum = '';
        break;
      }
      case 'PreToolUse':
        s.estat = 'treballant';
        s.fent = descriuEina(d.tool_name, d.tool_input, s.cwd).breu;
        this.darreraEina.set(s.id, descriuEina(d.tool_name, d.tool_input, s.cwd));
        break;
      case 'PostToolUse':
        if (s.estat === 'espera') s.estat = 'treballant';
        this.darreraEina.delete(s.id);
        break;
      case 'Notification': {
        const tipus = d.notification_type;
        if (['permission_prompt', 'elicitation_dialog', 'agent_needs_input'].includes(tipus) || (!tipus && /permission/i.test(d.message || ''))) {
          // Si el permís ja és al mòbil, no cal avisar dos cops.
          const jaHiEs = [...this.pendents.values()].some((p) => p.sessio === s.id);
          s.estat = 'espera';
          s.fent = 'Esperant la teva resposta';
          if (!jaHiEs) {
            this.#apunta('espera', s, 'T’espera a l’ordinador');
            const eina = this.darreraEina.get(s.id);
            this.emit('avis', {
              tipus: 'espera', sessio: s.id, projecte: s.projecte, encarrec: s.encarrec,
              text: eina ? [eina.accio, eina.detall].filter(Boolean).join('\n') : '',
            });
          }
        }
        break;
      }
      case 'Stop': {
        s.estat = 'acabada';
        s.fent = '';
        const resum = curt(netejaMarkdown(d.last_assistant_message), 220);
        s.resum = resum;
        this.#apunta('acabat', s, resum || 'Ha acabat la tasca');
        this.darreraEina.delete(s.id);
        this.emit('avis', { tipus: 'acabat', sessio: s.id, projecte: s.projecte, encarrec: s.encarrec, text: textAvis(d.last_assistant_message) });
        break;
      }
      default:
        break;
    }
    this.#canvi();
  }

  // Retorna una promesa amb { decisio: 'permet' | 'denega' | null }.
  // null vol dir «que decideixi el terminal com sempre».
  demanaPermis(d, res) {
    if (!this.remot || this.mobils() === 0) return Promise.resolve({ decisio: null, motiu: this.remot ? 'cap-mobil' : 'mode-local' });
    const s = this.#sessio(d);
    const desc = descriuEina(d.tool_name, d.tool_input, s.cwd);
    const id = crypto.randomUUID();
    const espera = Math.max(15, Number(this.cfg.claude.esperaMaxima) || 300);
    const p = { id, sessio: s.id, projecte: s.projecte, eina: d.tool_name, accio: desc.accio, detall: desc.detall, creat: Date.now(), caduca: Date.now() + espera * 1000 };
    s.estat = 'espera';
    s.fent = 'Esperant el teu permís';
    this.#apunta('permis', s, `${desc.accio}${desc.detall ? ': ' + desc.detall : ''}`);
    return new Promise((resol) => {
      const acaba = (decisio, motiu) => {
        if (!this.pendents.has(id)) return;
        clearTimeout(p.rellotge);
        this.pendents.delete(id);
        if (decisio) {
          s.estat = decisio === 'permet' ? 'treballant' : 'acabada';
          s.fent = decisio === 'permet' ? 'Continuant' : '';
          this.#apunta('decisio', s, decisio === 'permet' ? 'Permès des del mòbil' : 'Denegat des del mòbil');
        } else if (motiu === 'temps') {
          this.#apunta('decisio', s, 'Sense resposta des del mòbil: es respon a l’ordinador');
        } else if (motiu === 'ordinador' || motiu === 'cancel·lat') {
          this.#apunta('decisio', s, 'Respost a l’ordinador');
        }
        resol({ decisio, motiu });
        this.#canvi();
      };
      p.resol = acaba;
      p.rellotge = setTimeout(() => acaba(null, 'temps'), espera * 1000);
      // Si Claude Code tanca el hook (s'ha respost al terminal), es retira del mòbil.
      res.on('close', () => { if (!res.writableFinished) acaba(null, 'cancel·lat'); });
      this.pendents.set(id, p);
      this.emit('avis', { tipus: 'permis', projecte: s.projecte, text: desc.accio, id });
      this.#canvi();
    });
  }

  decideix(id, decisio) {
    const p = this.pendents.get(id);
    if (!p || !['permet', 'denega'].includes(decisio)) return false;
    p.resol(decisio, 'mobil');
    return true;
  }

  posaRemot(valor) {
    this.remot = !!valor;
    if (!this.remot) for (const p of [...this.pendents.values()]) p.resol(null, 'mode-local');
    this.#canvi();
  }

  #neteja() {
    const ara = Date.now();
    let canvi = false;
    for (const [id, s] of this.sessions) {
      if (ara - s.darrer > CADUCITAT) { this.sessions.delete(id); canvi = true; }
    }
    if (canvi) this.#canvi();
  }
}
