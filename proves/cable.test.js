// El cable USB, amb un adb fals que apunta el que se li demana.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Cable, llegeixAparells } from '../lib/cable.js';

test('es llegeix la llista d’aparells d’adb', () => {
  assert.deepEqual(llegeixAparells('List of devices attached\r\nabc123\tdevice\r\nxyz\tunauthorized\r\n\r\n'), [{ serie: 'abc123', estat: 'device' }, { serie: 'xyz', estat: 'unauthorized' }]);
  assert.deepEqual(llegeixAparells('List of devices attached\n\n'), []);
});

async function prova(t, connectada) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cable-'));
  const log = console.log; console.log = () => {};
  t.after(() => { console.log = log; fs.rmSync(dir, { recursive: true, force: true }); });
  const adb = path.join(dir, 'adb'), registre = path.join(dir, 'ordres'), aparells = path.join(dir, 'aparells');
  fs.writeFileSync(registre, '');
  fs.writeFileSync(aparells, 'abc\tunauthorized\n');
  fs.writeFileSync(adb, `#!/bin/sh\necho "$@" >> '${registre}'\n[ "$1" = devices ] && { echo List; cat '${aparells}'; }\nexit 0\n`, { mode: 0o755 });
  const c = new Cable({ port: 7777, clau: 'ABCD-EFGH', connectada: () => connectada, espera: 10, adb: () => adb });
  const ordres = () => fs.readFileSync(registre, 'utf8');
  await c.mira();
  assert.doesNotMatch(ordres(), /reverse/, 'sense permís no es fa res');
  fs.writeFileSync(aparells, 'abc\tdevice\n');
  await c.mira();
  // El temporitzador no manté viu el procés: s'espera aquí.
  await new Promise((r) => setTimeout(r, 300));
  await c.mira();
  return ordres();
}
const saltaWindows = { skip: process.platform === 'win32' && 'l’adb fals és un script de sh' };

test('en endollar-la s’obre el camí i, un sol cop, el panell', saltaWindows, async (t) => {
  const o = await prova(t, false);
  assert.equal(o.match(/reverse tcp:7777 tcp:7777/g).length, 2);
  assert.equal(o.match(/am start .*localhost:7777\/\?clau=ABCD-EFGH/g).length, 1);
  assert.equal(o.match(/stayon usb/g).length, 1);
});

test('si el panell ja hi és connectat, no es torna a obrir', saltaWindows, async (t) => {
  assert.doesNotMatch(await prova(t, true), /am start/);
});
