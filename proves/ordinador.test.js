import test from 'node:test';
import assert from 'node:assert/strict';
import { llistaLocal, empremta, posaLlista } from '../lib/ordinador.js';
import { llegeixEstat } from '../lib/seguiment.js';

const ARA = Date.parse('2026-12-25T18:00:00Z'), H = 3600e3;
const c = (cli, mes = {}) => ({ cli, id: 'local_' + cli, titol: 'T ' + cli, activitat: ARA - H, ...mes });

test('surten les vives i les acabades de fa menys de 24 hores, sense ajudants, programades ni arxivades', () => {
  const fils = llistaLocal([
    c('a'), c('b'), c('d'), c('vella', { activitat: ARA - 25 * H }), c('esperaVella', { activitat: ARA - 30 * H }),
    c('aj', { ajudant: true }), c('pr', { programada: true }), c('ar', { arxivada: true }), c('st', { titol: '' }), c('penjada', { activitat: ARA - 3 * H }),
  ], [
    { id: 'a', estat: 'treballant', darrer: ARA - 1000 }, { id: 'b', estat: 'espera', darrer: ARA - H }, { id: 'aj', estat: 'treballant', darrer: ARA },
    { id: 'esperaVella', estat: 'espera', darrer: ARA - 30 * H }, { id: 'penjada', estat: 'treballant', darrer: ARA - 3 * H, encarrec: 'secret' },
  ], ARA);
  assert.deepEqual(Object.fromEntries(fils.map((f) => [f.titol, f.estat])), { 'T a': 'treballant', 'T b': 'espera', 'T d': 'acabat', 'T esperaVella': 'espera', 'T penjada': 'acabat' });
  assert.ok(!JSON.stringify(fils).includes('secret'));
  assert.equal(fils.find((f) => f.titol === 'T d').t, '2026-12-25T17:00:00Z');
});

test('el que l’app marca com a encallat espera en Pol fins a 30 dies, si no torna a treballar', () => {
  const estats = (mes, sessions = []) => llistaLocal([c('a', mes)], sessions, ARA).map((f) => f.estat).join();
  assert.equal(estats({ quedat: 'blocked', activitat: ARA - 72 * H }), 'espera');
  assert.equal(estats({ quedat: 'blocked', activitat: ARA - 31 * 24 * H }), '');
  assert.equal(estats({ quedat: 'review_ready', activitat: ARA - 72 * H }), 'pendent');
  assert.equal(estats({ quedat: 'completed', activitat: ARA - 72 * H }), '');
  assert.equal(estats({ quedat: 'blocked' }, [{ id: 'a', estat: 'treballant', darrer: ARA }]), 'treballant');
});

test('una conversa que treballa no es torna a pujar a cada pas', () => {
  const f = (t) => llistaLocal([c('a')], [{ id: 'a', estat: 'treballant', darrer: t }], ARA);
  assert.equal(empremta(f(ARA - 5000)), empremta(f(ARA - 1000)));
});

test('la llista de l’ordinador no toca els altres projectes i el panell no la repeteix', () => {
  const abans = JSON.stringify({ projectes: [{ id: 'x', nom: 'X', actualitzat: '2026-12-25T10:00:00Z', fils: [{ titol: 'X1', estat: 'espera' }] }] });
  const un = posaLlista(abans, { ordinador: llistaLocal([c('a')], [], ARA) }, ARA), dos = JSON.parse(posaLlista(un, { ordinador: [] }, ARA));
  assert.equal(JSON.parse(un).projectes.length, 2);
  assert.deepEqual(dos.projectes.map((p) => [p.id, p.fils.length]), [['ordinador', 0], ['x', 1]]);
  assert.deepEqual(llegeixEstat(un).fils.map((f) => f.titol), ['X1']);
  assert.equal(llegeixEstat(un).fonts.length, 1);
});
