// Els projectes: com es veuen, les categories i què s'obre i s'escriu a l'ordinador.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Projectes, enllacApp, enllacNova } from '../lib/projectes.js';

function nou(davant = 'claude') {
  const fetes = [], dades = {};
  const pl = {
    obre: (u) => { fetes.push(['obre', u]); return true; },
    chrome: async (perfil, webs) => { fetes.push(['chrome', perfil, ...webs]); return true; },
    davant: async () => davant,
    enganxa: async (text, retorn) => { fetes.push(['text', text, retorn]); return { ok: true }; },
  };
  const p = new Projectes({ projectes: { perfilChrome: 'Default' } }, dades, () => {}, pl);
  p.pausa = 0;
  return { p, fetes, dades };
}
const unic = (p) => p.llista().projectes[0];

test('un projecte es desa amb nom, icona, color i categoria, i el que no val es descarta', () => {
  const { p } = nou();
  const escola = p.llista().grups[1];
  assert.equal(escola.nom, 'Escola');
  const { id } = p.desaProjecte({ nom: 'Fitxes', icona: 'doc', color: 'blau', grup: escola.id });
  assert.deepEqual([unic(p).nom, unic(p).icona, unic(p).color, unic(p).grup], ['Fitxes', 'doc', 'blau', escola.id]);
  p.desaProjecte({ id, icona: '"><script>', color: 'fúcsia', grup: 'inventat' });
  assert.deepEqual([unic(p).icona, unic(p).color, unic(p).grup], ['', '', '']);
});

test('els projectes de GitHub també es poden dir d’una altra manera', () => {
  const { p, dades } = nou();
  dades.projectes.auto['gh:a/nutri'] = { nom: 'nutri', font: 'github' };
  p.desaProjecte({ id: 'gh:a/nutri', nom: 'Nutrició' });
  assert.equal(unic(p).nom, 'Nutrició');
  p.desaProjecte({ id: 'gh:a/nutri', nom: '' });
  assert.equal(unic(p).nom, 'nutri');
});

test('esborrar una categoria no esborra els seus projectes', () => {
  const { p } = nou();
  const { id } = p.desaGrup({ nom: 'Esport' });
  p.desaProjecte({ nom: 'Rutes', grup: id });
  p.desaGrup({ id, nom: 'Muntanya' });
  assert.equal(p.llista().grups.at(-1).nom, 'Muntanya');
  assert.equal(p.desaGrup({ id, accio: 'esborra' }).ok, true);
  assert.equal(p.llista().grups.length, 2);
  assert.deepEqual([unic(p).nom, unic(p).grup], ['Rutes', '']);
  assert.equal(p.desaGrup({ nom: ' ' }).ok, false);
});

test('les converses s’obren a l’app de Claude, i una de nova porta la carpeta i el text', () => {
  assert.equal(enllacApp('https://claude.ai/code/session_01Ab?x=1'), 'claude://claude.ai/epitaxy/session_01Ab');
  assert.equal(enllacApp('local_12-ab'), 'claude://claude.ai/epitaxy/local_12-ab');
  assert.equal(enllacApp('https://claude.ai/chat/1'), 'https://claude.ai/chat/1');
  assert.equal(enllacNova('C:\\Claude\\El cos', 'Hola & adeu'), 'claude://code/new?folder=C%3A%5CClaude%5CEl%20cos&q=Hola%20%26%20adeu');
  assert.equal(enllacNova(), 'claude://code/new');
});

test('tocar un projecte només n’obre la conversa', async () => {
  const { p, fetes } = nou();
  const { id } = p.desaProjecte({ nom: 'Cos', conversa: 'https://claude.ai/code/session_1', nouEnllac: { nom: 'Full', url: 'https://docs.google.com/x' } });
  assert.deepEqual(await p.obre(id), { ok: true, nova: false });
  assert.deepEqual(fetes, [['obre', 'claude://claude.ai/epitaxy/session_1']]);
  assert.ok(unic(p).obert > 0);
  assert.equal(p.desaProjecte({ id, conversa: 'https://exemple.cat' }).ok, false);
});

test('enviar: a la conversa, a una de nova, i mai a una altra finestra', async () => {
  const a = nou();
  const { id } = a.p.desaProjecte({ nom: 'Cos', conversa: 'session_1' });
  assert.deepEqual(await a.p.envia(id, ' Hola ', true), { ok: true });
  assert.deepEqual(a.fetes.at(-1), ['text', 'Hola', true]);
  assert.deepEqual(await a.p.envia(null, 'Hola'), { ok: true, nova: true });
  assert.deepEqual(a.fetes.at(-1), ['obre', 'claude://code/new?q=Hola']);
  assert.equal((await a.p.envia(null, 'ç'.repeat(3000))).ok, false);

  const b = nou('WINWORD');
  const r = await b.p.envia(b.p.desaProjecte({ nom: 'Cos', conversa: 'session_1' }).id, 'Hola', true);
  assert.equal(r.ok, false);
  assert.ok(!b.fetes.some((f) => f[0] === 'text'));
});

test('el projecte d’una carpeta és el de la ruta més llarga, i mai un de creat sol', () => {
  const { p, dades } = nou();
  dades.projectes.meus['carpeta:c:\\claude'] = { nom: 'Claude', carpeta: 'C:\\Claude' };
  p.desaProjecte({ nom: 'Apps', carpeta: 'C:\\Claude\\apps' });
  p.desaProjecte({ nom: 'Cos', carpeta: 'C:\\Claude\\apps\\Cos', conversa: 'local_1' });
  assert.equal(p.deCarpeta('c:/claude/apps/cos/src').nom, 'Cos');
  assert.equal(p.deCarpeta('C:\\Claude\\apps2'), undefined);
  assert.equal(p.deCarpeta('C:\\Claude'), undefined);
  assert.equal(p.deConversa('local_1').nom, 'Cos');
  assert.equal(p.deConversa(undefined), undefined);
});
