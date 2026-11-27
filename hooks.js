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

// Barres normals també a Windows: funcionen igual a cmd, PowerShell i Git Bash.
const barres = (p) => p.replace(/\\/g, '/');
const ORDRE = `"${barres(process.execPath)}" "${barres(path.join(ARREL, 'hook.js'))}"`;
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

const cfg = llegeix();
treuNostres(cfg);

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
