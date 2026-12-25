import test from 'node:test';
import assert from 'node:assert/strict';
import { obreXatiClaut, XATICLAUT } from '../lib/xaticlaut.js';

const fals = (respon) => {
  const crides = [];
  const fes = (nom) => async (...a) => { crides.push([nom, ...a]); return respon[nom]; };
  return { crides, programa: fes('programa'), chrome: fes('chrome'), obre: fes('obre') };
};

test('sense l’aplicació instal·lada, obre la web al perfil de Chrome', async () => {
  const p = fals({ chrome: true });
  assert.equal(await obreXatiClaut(p, 'Default', async () => []), true);
  assert.deepEqual(p.crides, [['chrome', 'Default', [XATICLAUT]]]);
});

test('sense Chrome, prova el navegador per defecte i diu si ha fallat', async () => {
  const p = fals({ chrome: false, obre: false });
  assert.equal(await obreXatiClaut(p, 'Default', async () => { throw new Error('res'); }), false);
  assert.deepEqual(p.crides.map((c) => c[0]), ['chrome', 'obre']);
});

test('amb l’aplicació instal·lada, obre l’aplicació i en recorda l’identificador', async () => {
  let cops = 0;
  const llista = async () => { cops++; return [{ id: 'Chrome._crx_abc', nom: 'XatiClaut' }]; };
  const p = fals({ programa: true });
  await obreXatiClaut(p, 'Default', llista);
  await obreXatiClaut(p, 'Default', llista);
  assert.deepEqual(p.crides, [['programa', 'Chrome._crx_abc'], ['programa', 'Chrome._crx_abc']]);
  assert.equal(cops, 1);
});
