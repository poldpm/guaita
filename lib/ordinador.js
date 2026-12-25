// Les converses de Claude que hi ha en aquest ordinador, a punt per afegir-les a la llista de
// seguiment. Només en surten el títol, l'estat i l'hora: ni el que hi dius ni el que contesta.
// Els projectes d'estat.json que escriu Guaita, amb el nom que hi surt.
export const PROPIS = { ordinador: 'Ordinador', xats: 'Xats' };
const DIA = 24 * 3600e3;
export const MES = 30 * DIA;
// Un «treballant» sense cap senyal durant tant de temps vol dir que la sessió s'ha tancat de cop.
const SENSE_SENYAL = 2 * 3600e3;
const iso = (t) => new Date(t).toISOString().replace(/\.\d+Z$/, 'Z');

// converses: el que desa l'app de Claude. sessions: el que han dit els hooks des que Guaita és oberta.
export function llistaLocal(converses, sessions, ara = Date.now()) {
  const vives = new Map(sessions.map((s) => [s.id, s]));
  const fils = [];
  for (const c of converses) {
    if (c.arxivada || c.ajudant || c.programada || !c.titol) continue;
    const s = vives.get(c.cli);
    const darrer = Math.max(c.activitat || 0, s?.darrer || 0);
    if (!darrer) continue;
    const treballa = s?.estat === 'treballant' && ara - darrer < SENSE_SENYAL;
    // Mana el que han dit els hooks; després, com diu l'app que va quedar.
    const espera = s?.estat === 'espera' || (!treballa && c.quedat === 'blocked');
    const pendent = !treballa && !espera && c.quedat === 'review_ready';
    if (ara - darrer >= (espera || pendent ? MES : DIA)) continue;
    fils.push({
      titol: c.titol,
      estat: espera ? 'espera' : treballa ? 'treballant' : pendent ? 'pendent' : 'acabat',
      que: 'És a l’ordinador.',
      ...(espera && { falta: 'Contesta-li a l’ordinador.' }),
      enllac: 'claude://claude.ai/epitaxy/' + c.id,
      t: iso(darrer),
    });
  }
  return fils.sort((a, b) => a.enllac.localeCompare(b.enllac));
}

// Mentre treballa o espera, l'hora canvia a cada pas: això sol no és motiu per tornar-ho a pujar.
export const empremta = (fils) => JSON.stringify(fils.map((f) => (f.estat === 'treballant' || f.estat === 'espera' ? { ...f, t: '' } : f)));

// Posa llistes de Guaita ({ ordinador: fils, xats: fils }) dins d'estat.json sense tocar cap altre projecte.
export function posaLlista(text, llistes, ara = Date.now()) {
  const d = JSON.parse(text);
  if (!Array.isArray(d.projectes)) throw new Error('estat.json no té el format esperat.');
  const meus = Object.entries(llistes).map(([id, fils]) => ({ id, nom: PROPIS[id], actualitzat: iso(ara), fils }));
  d.projectes = [...d.projectes.filter((p) => !(p?.id in llistes)), ...meus].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return JSON.stringify(d, null, 1) + '\n';
}
