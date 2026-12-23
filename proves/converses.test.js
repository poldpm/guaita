// De la sessió que avisa a la conversa de l'app de Claude.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Converses } from '../lib/converses.js';

test('es troba la conversa per la sessió, amb el títol que tingui ara', async (t) => {
  const arrel = fs.mkdtempSync(path.join(os.tmpdir(), 'guaita-'));
  t.after(() => fs.rmSync(arrel, { recursive: true, force: true }));
  const dir = path.join(arrel, 'claude_abc', 'claude-code-sessions', 'u1', 'u2');
  fs.mkdirSync(dir, { recursive: true });
  const posa = (id, d) => fs.writeFileSync(path.join(dir, id + '.json'), JSON.stringify({ sessionId: id, ...d }));
  posa('local_1', { cliSessionId: 'aaa', title: 'Nutrició' });
  posa('local_2', { cliSessionId: 'bbb', title: 'Local session (from a project)', remoteControlSpawn: { projectThreadChild: true } });
  fs.writeFileSync(path.join(dir, 'local_3.json'), '{malmès');

  const c = new Converses([arrel, path.join(arrel, 'no-hi-és')]);
  assert.deepEqual(await c.cerca('aaa'), { cli: 'aaa', id: 'local_1', titol: 'Nutrició', ajudant: false });
  posa('local_1', { cliSessionId: 'aaa', title: 'Nutrició 2' });
  assert.equal((await c.cerca('aaa')).titol, 'Nutrició 2');
  assert.deepEqual(await c.cerca('bbb'), { cli: 'bbb', id: 'local_2', titol: '', ajudant: true });
  assert.equal(await c.cerca('ccc'), null);
  assert.equal(await c.cerca(''), null);
});
