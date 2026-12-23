// Els botons: validació, moviments, persistència i què s'executa en prémer-los.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Botons, llegeixTecles, llegeixWebs, validaAccio, ACCIONS, LLOCS_INICI } from '../lib/botons.js';
import { llegeixPerfils, netejaProgrames } from '../lib/cataleg.js';

const DRECERES = [
  { id: 'gmail', nom: 'Gmail', icona: 'correu', url: 'https://mail.google.com' },
  { id: 'silenci', nom: 'Silenci', icona: 'silenci', accio: 'silenci' },
  { id: 'meva', nom: 'Bambu', icona: 'web', ordre: '"C:/Bambu/bambu.exe"' },
];
function nou(t, fetes = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guaita-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const apunta = (nom) => (...a) => { fetes.push([nom, ...a]); return true; };
  const pl = { obre: apunta('obre'), ordre: apunta('ordre'), accio: apunta('accio'), tecles: apunta('tecles'), musicaOrdre: apunta('musica'), carpeta: apunta('carpeta'), enganxa: async (...a) => { fetes.push(['text', ...a]); return { ok: true }; } };
  const fitxer = path.join(dir, 'botons.json');
  return { b: new Botons({ dreceres: DRECERES }, pl, { fitxer }), fitxer, fetes, pl };
}
const tots = (b) => b.public().pagines.flatMap((p) => p.botons).filter(Boolean);

test('les tecles es normalitzen i les combinacions impossibles es rebutgen', () => {
  assert.deepEqual(llegeixTecles('M+Shift+Ctrl'), { text: 'ctrl+shift+m', codis: [0x11, 0x10, 0x4d] });
  assert.deepEqual(llegeixTecles('f12').codis, [0x7b]);
  for (const dolenta of ['', 'ctrl', 'a+b', 'constructor', 'ctrl+res']) assert.equal(llegeixTecles(dolenta), null, dolenta);
  for (const a of Object.values(ACCIONS)) if (a.includes('+')) assert.ok(llegeixTecles(a), a);
});

test('les webs: https per defecte, i res que no sigui una web', () => {
  assert.deepEqual(llegeixWebs(['classroom.google.com', 'http://192.168.1.4:8080/a?b=1&c=2']), ['https://classroom.google.com/', 'http://192.168.1.4:8080/a?b=1&c=2']);
  for (const dolenta of ['file:///C:/x', 'javascript://alert(1)', 'javascript:alert(1)', '--load-extension=x y"']) assert.throws(() => llegeixWebs([dolenta]), /no és una adreça/, dolenta);
});

test('els programes i els perfils han de sortir de la llista de l’ordinador', () => {
  const ctx = { perfils: [{ id: 'Profile 1' }], apps: [{ id: 'Claude!App', nom: 'Claude' }], pagines: [{ id: 'inici' }] };
  assert.deepEqual(validaAccio('programa', { app: 'Claude!App' }, ctx), { app: 'Claude!App', nomApp: 'Claude' });
  assert.throws(() => validaAccio('programa', { app: 'cmd.exe' }, ctx));
  assert.throws(() => validaAccio('chrome', { perfil: '../x' }, ctx));
  assert.throws(() => validaAccio('propi', { ordre: 'del' }, ctx));
  assert.deepEqual(validaAccio('carpeta', { cami: '"C:\\Meus documents"' }, ctx), { cami: 'C:\\Meus documents' });
  for (const cami of ['\\\\servidor\\x', '//servidor/x', 'calc']) assert.throws(() => validaAccio('carpeta', { cami }, ctx), undefined, cami);
});

test('el catàleg de Chrome i de Windows es llegeix i es neteja', () => {
  const p = llegeixPerfils(JSON.stringify({ profile: { info_cache: { 'Profile 1': { name: 'Escola', user_name: 'a@escola.cat' }, Default: { name: 'Pol', user_name: 'a@gmail.com' } } } }));
  assert.deepEqual(p.map((x) => [x.id, x.personal]), [['Default', true], ['Profile 1', false]]);
  assert.deepEqual(llegeixPerfils('res'), []);
  assert.deepEqual(netejaProgrames([{ Name: 'Word', AppID: 'w' }, { Name: 'Uninstall Word', AppID: 'u' }, { Name: 'Claude', AppID: 'c' }, { Name: 'Claude', AppID: 'c' }]).map((x) => x.nom), ['Claude', 'Word']);
});

test('el primer cop conserva les dreceres de config.json, i es guarden', (t) => {
  const { b, fitxer } = nou(t);
  assert.equal(b.public().pagines[0].botons.length, LLOCS_INICI);
  for (const nom of ['Gmail', 'Silenci', 'Bambu']) assert.ok(tots(b).some((x) => x.nom === nom), nom);
  assert.deepEqual(new Botons({ dreceres: [] }, {}, { fitxer }).public(), b.public());
});

test('crear, canviar, moure amb intercanvi i esborrar', async (t) => {
  const { b } = nou(t);
  const nova = b.canviaPagina({ accio: 'nova', nom: 'Classe' });
  const pag = () => b.public().pagines.find((p) => p.id === nova).botons;
  await b.desaBoto({ pagina: nova, lloc: 2, boto: { nom: 'A', tipus: 'text', accio: { text: 'hola' } } });
  await b.desaBoto({ pagina: nova, lloc: 5, boto: { nom: 'B', tipus: 'tecles', accio: { tecles: 'ctrl+c' } } });
  const [A, B] = [pag()[2], pag()[5]];
  b.mouBoto({ id: A.id, pagina: nova, lloc: 5 });
  assert.deepEqual([pag()[2].nom, pag()[5].nom], ['B', 'A']);
  await b.desaBoto({ pagina: nova, boto: { ...A, nom: 'A2' } });
  assert.equal(pag()[5].nom, 'A2');
  const abans = JSON.stringify(b.public());
  await assert.rejects(b.desaBoto({ pagina: nova, lloc: 0, boto: { tipus: 'web', accio: {} } }));
  assert.throws(() => b.mouBoto({ id: A.id, pagina: nova, lloc: 99 }));
  assert.equal(JSON.stringify(b.public()), abans, 'un error no canvia res');
  b.esborraBoto(B.id);
  assert.equal(pag()[2], null);
});

test('esborrar una pàgina treu els botons que hi portaven', async (t) => {
  const { b } = nou(t);
  const nova = b.canviaPagina({ accio: 'nova', nom: 'Classe' });
  await b.desaBoto({ pagina: 'inici', boto: { nom: 'Ves a classe', tipus: 'pagina', accio: { desti: nova } } });
  b.canviaPagina({ accio: 'esborra', id: nova });
  assert.ok(!tots(b).some((x) => x.tipus === 'pagina'));
  assert.throws(() => b.canviaPagina({ accio: 'esborra', id: 'inici' }));
});

test('prémer un botó fa el que toca, i una ordre pròpia no es pot canviar des del panell', async (t) => {
  const { b, fetes } = nou(t);
  const busca = (nom) => tots(b).find((x) => x.nom === nom);
  await b.executa(busca('Gmail').id);
  await b.executa(busca('Silenci').id);
  await b.desaBoto({ pagina: b.public().pagines[1].id, boto: { ...busca('Bambu'), nom: 'Bambu 3D', accio: { ordre: 'format c:' } } });
  await b.executa(busca('Bambu 3D').id);
  assert.deepEqual(fetes, [['obre', 'https://mail.google.com/'], ['accio', 'silenci'], ['ordre', '"C:/Bambu/bambu.exe"']]);
  assert.equal((await b.executa('no-hi-es')).ok, false);
});

test('un botons.json espatllat es guarda a part i no atura Guaita', (t) => {
  const { fitxer } = nou(t);
  fs.writeFileSync(fitxer, '{ trencat');
  const error = console.error; console.error = () => {};
  try { assert.ok(new Botons({ dreceres: DRECERES }, {}, { fitxer }).public().pagines.length); } finally { console.error = error; }
  assert.ok(fs.readdirSync(path.dirname(fitxer)).some((f) => f.includes('espatllat')));
});

test('els perfils de Chrome que faltaven s’afegeixen un sol cop', (t) => {
  const { b } = nou(t);
  const perfils = [{ id: 'Default', nom: 'Pol', personal: true }, { id: 'Profile 9', nom: 'Escola', personal: false }];
  delete b.tauler.perfilsPosats;
  b.posaPerfilsQueFalten(perfils);
  assert.deepEqual(tots(b).filter((x) => x.tipus === 'chrome').map((x) => x.nom), ['Chrome Pol', 'Chrome Escola']);
  b.esborraBoto(tots(b).find((x) => x.nom === 'Chrome Pol').id);
  b.posaPerfilsQueFalten(perfils);
  assert.equal(tots(b).filter((x) => x.tipus === 'chrome').length, 1);
});
