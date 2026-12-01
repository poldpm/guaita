#!/usr/bin/env node
// Enllaça (o desenllaça) Guaita amb Claude Code.
//   npm run hooks        → afegeix els hooks a ~/.claude/settings.json
//   npm run treu-hooks   → els treu
// Abans de tocar res es fa una còpia de seguretat del fitxer. Només es toquen
// les entrades de Guaita: la resta de la configuració queda intacta.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ARREL = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(os.homedir(), '.claude');
const FITXER = path.join(DIR, 'settings.json');
const accio = process.argv[2];
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';

// Barres normals també a Windows. Allà, Claude Code executa els hooks amb Git Bash o, si no el
// troba, amb PowerShell: «node "…"» funciona en tots dos (un camí entre cometes al principi, no a
// PowerShell). Al Mac i Linux, el camí sencer de node, per si el PATH de l'app no el té.
const barres = (p) => p.replace(/\\/g, '/');
const HOOK = barres(path.join(ARREL, 'hook.js'));
const ORDRE = process.platform === 'win32' ? `node "${HOOK}"` : `"${barres(process.execPath)}" "${HOOK}"`;
const esNostre = (h) => typeof h?.command === 'string' && h.command.includes('hook.js') && /guaita/i.test(h.command);

// Esdeveniments que només informen: van en segon pla i no frenen Claude.
const INFORMATIUS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Notification', 'Stop', 'SessionEnd'];
const AMB_EINA = new Set(['PreToolUse', 'PostToolUse', 'PermissionRequest']);

function llegeix() {
  try {
    return JSON.parse(fs.readFileSync(FITXER, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return {};
    console.error(`\n  No puc llegir ${FITXER}: ${e.message}`);
    console.error('  No toco res. Arregla el fitxer i torna-ho a provar.\n');
    process.exit(1);
  }
}

function treuNostres(cfg) {
  for (const [ev, grups] of Object.entries(cfg.hooks || {})) {
    if (!Array.isArray(grups)) continue;
    const nets = grups
      .map((g) => ({ ...g, hooks: (g.hooks || []).filter((h) => !esNostre(h)) }))
      .filter((g) => g.hooks.length > 0);
    if (nets.length) cfg.hooks[ev] = nets; else delete cfg.hooks[ev];
  }
  if (cfg.hooks && Object.keys(cfg.hooks).length === 0) delete cfg.hooks;
}

function desa(cfg) {
  fs.mkdirSync(DIR, { recursive: true });
  // La còpia es fa només el primer cop: així sempre queda el fitxer tal com era abans de Guaita.
  const copia = `${FITXER}.abans-de-guaita`;
  if (fs.existsSync(FITXER) && !fs.existsSync(copia)) fs.copyFileSync(FITXER, copia);
  fs.writeFileSync(FITXER, JSON.stringify(cfg, null, 2) + '\n');
}

function estaEnllacat() {
  try { return JSON.stringify(JSON.parse(fs.readFileSync(FITXER, 'utf8')).hooks || {}).includes('hook.js'); } catch { return false; }
}

const cfg = llegeix();
treuNostres(cfg);

if (accio === 'prova') {
  // Fa veure que Claude Code acaba una feina: si la tauleta vibra i ho mostra, la part de Guaita va bé.
  const { spawn } = await import('node:child_process');
  const registre = path.join(ARREL, 'hook.log');
  const abans = fs.existsSync(registre) ? fs.statSync(registre).size : 0;
  const fill = spawn(process.execPath, [path.join(ARREL, 'hook.js')], { stdio: ['pipe', 'inherit', 'inherit'] });
  fill.stdin.end(JSON.stringify({
    hook_event_name: 'Stop', session_id: 'prova-guaita', cwd: path.join(ARREL, 'prova'),
    last_assistant_message: 'Això és una prova: si ho veus a la tauleta, Guaita i Claude Code estan ben enllaçats.',
  }));
  await new Promise((r) => fill.on('exit', r));
  // Només el que ha escrit aquesta prova
  const log = fs.existsSync(registre) ? fs.readFileSync(registre, 'utf8').slice(abans).trim().split('\n').filter(Boolean) : [];
  const falla = log.some((l) => l.includes('no respon') || l.includes('no accepta'));
  console.log('');
  console.log(falla
    ? `  La prova no ha arribat a Guaita: ${log[log.length - 1].trim()}\n  Comprova que Guaita és engegat (la finestra oberta).`
    : '  Prova enviada. La tauleta hauria de vibrar i mostrar «Claude ha acabat · prova».\n  Si ho mostra, Guaita va bé: el que falta és que Claude Code executi els hooks.');
  console.log(estaEnllacat() ? `  · Els hooks hi són, a ${FITXER}.` : `  · Atenció: els hooks NO són a ${FITXER}. Fes ${NPM} run hooks.`);
  console.log('');
  process.exit(0);
}

if (accio === 'treu') {
  desa(cfg);
  console.log(`\n  Fet. Claude Code ja no avisa Guaita.\n  (La còpia de com era abans de Guaita és a ${FITXER}.abans-de-guaita)\n`);
  process.exit(0);
}

if (accio !== 'instal') {
  console.log(`\n  Ús: ${NPM} run hooks   (enllaça)   ·   ${NPM} run treu-hooks   (desenllaça)\n`);
  process.exit(1);
}

if (!fs.existsSync(path.join(ARREL, 'config.json'))) {
  console.error(`\n  Primer engega Guaita un cop (${NPM} start) perquè es creï config.json.\n`);
  process.exit(1);
}

const espera = (() => {
  try { return Number(JSON.parse(fs.readFileSync(path.join(ARREL, 'config.json'), 'utf8')).claude?.esperaMaxima) || 300; } catch { return 300; }
})();

cfg.hooks ||= {};
const afegeix = (ev, hook) => {
  const grup = { ...(AMB_EINA.has(ev) ? { matcher: '*' } : {}), hooks: [hook] };
  (cfg.hooks[ev] ||= []).push(grup);
};
for (const ev of INFORMATIUS) afegeix(ev, { type: 'command', command: ORDRE, async: true, timeout: 5 });
// El permís sí que espera: és el que deixa respondre des del mòbil.
afegeix('PermissionRequest', { type: 'command', command: ORDRE, timeout: espera + 15 });

desa(cfg);
console.log('');
console.log('  Fet! Claude Code i Guaita ja estan enllaçats.');
console.log(`  · Fitxer: ${FITXER}`);
console.log(`  · Còpia de com era abans: ${FITXER}.abans-de-guaita`);
console.log('  · Les sessions de Claude Code que ja estiguin obertes s’han de tornar a obrir.');
console.log(`  · Per desfer-ho: ${NPM} run treu-hooks`);
console.log('');
