#!/usr/bin/env node
// Claude Code executa aquest fitxer a cada pas (hooks). Li passa un JSON per
// l'entrada estàndard i aquí es reenvia a Guaita.
//
// Regla d'or: aquest fitxer MAI no pot espatllar Claude Code. Si Guaita no
// està engegat, o qualsevol cosa falla, surt en silenci i Claude continua
// exactament com si no hi fos.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ARREL = path.dirname(fileURLToPath(import.meta.url));
const REGISTRE = path.join(ARREL, 'hook.log');

// Deixa constància de cada vegada que Claude Code executa el hook: si hook.log
// queda buit, és que Claude no l'executa (per exemple, en converses del web).
function apunta(text) {
  try {
    try { if (fs.statSync(REGISTRE).size > 300 * 1024) fs.renameSync(REGISTRE, REGISTRE + '.vell'); } catch {}
    const ara = new Date();
    const p = (n) => String(n).padStart(2, '0');
    fs.appendFileSync(REGISTRE, `${ara.getFullYear()}-${p(ara.getMonth() + 1)}-${p(ara.getDate())} ${p(ara.getHours())}:${p(ara.getMinutes())}:${p(ara.getSeconds())} ${text}\n`);
  } catch {}
}

function llegeixEntrada() {
  return new Promise((resol) => {
    let text = '';
    const rellotge = setTimeout(() => resol(text), 3000);
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (t) => { text += t; });
    process.stdin.on('end', () => { clearTimeout(rellotge); resol(text); });
    process.stdin.on('error', () => { clearTimeout(rellotge); resol(text); });
  });
}

function envia(cfg, ruta, cos, temps) {
  return new Promise((resol) => {
    const fi = (r, motiu) => { if (motiu) apunta(`  → Guaita no respon (${motiu}). Està engegat?`); resol(r); };
    const dades = Buffer.from(JSON.stringify(cos));
    const req = http.request({
      host: '127.0.0.1',
      port: cfg.port || 7777,
      path: ruta,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': dades.length, 'X-Guaita-Clau': cfg.clau },
      timeout: temps,
    }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (t) => { text += t; });
      res.on('end', () => {
        if (res.statusCode === 401) apunta('  → Guaita no accepta la clau de config.json');
        try { resol(JSON.parse(text)); } catch { resol(null); }
      });
    });
    req.on('timeout', () => { req.destroy(); fi(null, 'no contesta a temps'); });
    req.on('error', (e) => fi(null, e.code || e.message));
    req.end(dades);
  });
}

async function principal() {
  const cfg = JSON.parse(fs.readFileSync(path.join(ARREL, 'config.json'), 'utf8'));
  const entrada = JSON.parse((await llegeixEntrada()) || '{}');
  const ev = entrada.hook_event_name;
  if (ev !== 'PreToolUse' && ev !== 'PostToolUse') apunta(`${ev || '(sense nom)'} · ${path.basename(String(entrada.cwd || '')) || '?'}`);

  if (ev === 'PermissionRequest') {
    const espera = (Number(cfg.claude?.esperaMaxima) || 300) * 1000 + 5000;
    const r = await envia(cfg, '/api/claude/permis', entrada, espera);
    if (r?.decisio === 'permet') {
      process.stdout.write(JSON.stringify({
        hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'allow' } },
      }));
    } else if (r?.decisio === 'denega') {
      process.stdout.write(JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PermissionRequest',
          decision: { behavior: 'deny', message: 'En Pol ho ha denegat des del mòbil (Guaita). Pregunta-li què vol fer abans de continuar.' },
        },
      }));
    }
    return; // sense resposta: el terminal pregunta com sempre
  }

  // La resta d'esdeveniments només informen. Es retalla el que no cal enviar.
  const { transcript_path, ...lleuger } = entrada;
  if (lleuger.tool_input && JSON.stringify(lleuger.tool_input).length > 4000) {
    lleuger.tool_input = Object.fromEntries(Object.entries(lleuger.tool_input).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 600) : v]));
  }
  if (typeof lleuger.last_assistant_message === 'string') lleuger.last_assistant_message = lleuger.last_assistant_message.slice(0, 1200);
  if (typeof lleuger.prompt === 'string') lleuger.prompt = lleuger.prompt.slice(0, 600);
  delete lleuger.tool_response;
  await envia(cfg, '/api/claude/esdeveniment', lleuger, 1500);
}

principal().catch(() => {}).finally(() => process.exit(0));
