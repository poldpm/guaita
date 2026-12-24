import test from 'node:test';
import assert from 'node:assert/strict';
import { llegeixEstat, nomNet } from '../lib/seguiment.js';

test('la llista de seguiment surt plana, amb el projecte de cada conversa', () => {
  const r = llegeixEstat(JSON.stringify({ projectes: [
    { nom: 'Personal', actualitzat: '2026-12-24T07:09:17Z', fils: [
      { titol: 'Finances', estat: 'espera', que: 'Fet.', falta: 'Mira  el\nnovembre.', enllac: 'https://claude.ai/code/session_abc' },
      { titol: 'Estat estrany', estat: 'qui-sap' }, null,
    ] },
    { nom: 'Trencat' },
  ] }));
  assert.equal(r.fils.length, 1);
  assert.equal(r.fils[0].projecte, 'Personal');
  assert.equal(r.fils[0].falta, 'Mira el novembre.');
  assert.equal(r.fils[0].enllac, 'https://claude.ai/code/session_abc');
  assert.equal(r.fonts[0].actualitzat, Date.parse('2026-12-24T07:09:17Z'));
});

test('només accepta enllaços a converses de Claude', () => {
  for (const enllac of ['https://exemple.cat/', 'file:///C:/x.exe', 'https://claude.ai.exemple.cat/code/x', 'https://claude.ai/code/x" & calc', 'claude://x', 7]) {
    assert.equal(llegeixEstat({ projectes: [{ nom: 'P', fils: [{ titol: 'T', estat: 'espera', enllac }] }] }).fils[0].enllac, '', String(enllac));
  }
  assert.ok(llegeixEstat({ projectes: [{ nom: 'P', fils: [{ titol: 'T', estat: 'espera', enllac: 'https://claude.ai/code/project/chan_1?thread=cmsg_2' }] }] }).fils[0].enllac);
});

test('un fitxer que no és el que toca dona error, i els noms es comparen sense accents', () => {
  assert.throws(() => llegeixEstat('{}'));
  assert.throws(() => llegeixEstat('res'));
  assert.equal(nomNet(' Nutrició'), nomNet('nutricio'));
});

test('una conversa conserva l’identificador encara que la llista canviï d’ordre', () => {
  const a = { titol: 'A', estat: 'espera', enllac: 'https://claude.ai/code/session_a' }, b = { titol: 'B', estat: 'espera' };
  const ids = (fils) => Object.fromEntries(llegeixEstat({ projectes: [{ nom: 'P', fils }] }).fils.map((f) => [f.titol, f.id]));
  assert.deepEqual(ids([a, b]), ids([b, a]));
  assert.notEqual(ids([a, b]).A, ids([a, b]).B);
});
