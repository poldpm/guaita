import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { llegeixXats, netejaTitol } from '../lib/xats.js';

const ARA = Date.parse('2026-12-25T18:00:00Z'), H = 3600e3;
const chrome = (t) => BigInt(t + 11644473600000) * 1000n;
const id = (n) => `00000000-0000-4000-8000-00000000000${n}`;

test('de l’historial només en surten els xats de Claude de les últimes 24 hores', async (t) => {
  const sqlite = await import('node:sqlite').catch(() => null);
  if (!sqlite) return t.skip('aquest Node no porta SQLite');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guaita xats-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const f = path.join(dir, 'History');
  const db = new sqlite.DatabaseSync(f);
  db.exec('CREATE TABLE urls (id INTEGER PRIMARY KEY, url TEXT, title TEXT, last_visit_time INTEGER)');
  const posa = db.prepare('INSERT INTO urls (url, title, last_visit_time) VALUES (?, ?, ?)');
  posa.run('https://claude.ai/chat/' + id(1), 'Recepta de pa - Claude', chrome(ARA - H));
  posa.run('https://claude.ai/chat/' + id(1) + '?x=1', 'Vell - Claude', chrome(ARA - 2 * H));
  posa.run('https://claude.ai/chat/' + id(2), 'Fa dies', chrome(ARA - 30 * H));
  posa.run('https://claude.ai/settings', 'Ajustos', chrome(ARA));
  posa.run('https://exemple.cat/?u=https://claude.ai/chat/' + id(3), 'Una altra web', chrome(ARA));
  // El Chrome el té obert i blocat mentre es llegeix.
  db.exec('BEGIN EXCLUSIVE');
  assert.deepEqual(await llegeixXats(f, ARA), [{ titol: 'Recepta de pa', estat: 'acabat', que: 'Xat normal.', enllac: 'https://claude.ai/chat/' + id(1), t: '2026-12-25T17:00:00Z' }]);
  db.exec('ROLLBACK');
  db.close();
  assert.deepEqual(fs.readdirSync(dir), ['History']);
});

test('els títols delicats o buits no surten', () => {
  for (const x of ['Notes de l’alumna de 2n', 'Reunió amb la família', 'Hipoteca nova | Claude', 'Resultats del metge', 'Salut i esport']) assert.equal(netejaTitol(x), 'Xat privat', x);
  assert.equal(netejaTitol('Claude'), 'Xat sense títol');
  assert.equal(netejaTitol('Ruta al Taga | Claude'), 'Ruta al Taga');
});
