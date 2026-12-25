// Els xats normals de Claude que en Pol ha obert al seu Chrome. En Pol ho va permetre el
// 25-12-2026; s'apaga amb seguiment.xats a false, a config.json. De l'historial només se'n demanen les adreces de claude.ai/chat
// de les últimes 24 hores i d'un sol perfil: res més no es llegeix, no es copia ni s'apunta.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { dirChrome } from './cataleg.js';

const DIA = 24 * 3600e3;
const EPOCA = 11644473600000; // Chrome compta els microsegons des de l'any 1601
const DELICAT = /\b(salut|metge|metgess|hospital|malalt|diagn[oò]stic|medica|psic[oò]l|ter[aà]pia|embar[aà]s|diners|banc\b|hipoteca|pr[eé]stec|n[oò]min|sou\b|deute|factur|invers|impost|renda|alumn|fam[ií]li|mare\b|pare\b|tutor|expedient|nese\b|informe|notes de|doctor|health|medical|money|bank|salary|loan|tax|student|famil|parent|salud|m[eé]dic|dinero|n[oó]mina|deuda|padres)/i;

export function netejaTitol(cru) {
  const t = String(cru || '').replace(/\s*[-|–]\s*Claude\s*$/i, '').replace(/\s+/g, ' ').trim().slice(0, 90);
  if (!t || /^(claude|new chat|xat nou|nuevo chat)$/i.test(t) || /^https?:|claude\.ai\//i.test(t)) return 'Xat sense títol';
  return DELICAT.test(t) ? 'Xat privat' : t;
}

export function llistaXats(files, ara = Date.now()) {
  const vistos = new Map();
  for (const f of files) {
    const id = /^https:\/\/claude\.ai\/chat\/([0-9a-f-]{36})(?:[?#/]|$)/i.exec(f.url)?.[1];
    const t = Number(f.t) / 1000 - EPOCA;
    if (!id || !(ara - t < DIA) || vistos.get(id)?.quan > t) continue;
    vistos.set(id, { quan: t, fil: { titol: netejaTitol(f.title), estat: 'acabat', que: 'Xat normal.', enllac: 'https://claude.ai/chat/' + id, t: new Date(t).toISOString().replace(/\.\d+Z$/, 'Z') } });
  }
  return [...vistos.values()].map((v) => v.fil).sort((a, b) => a.enllac.localeCompare(b.enllac));
}

export const fitxerHistorial = (perfil = 'Default') => path.join(dirChrome(), path.basename(perfil), 'History');

// L'historial es llegeix al seu lloc, sense fer-ne cap còpia ni blocar el Chrome.
export async function llegeixXats(fitxer, ara = Date.now()) {
  const { DatabaseSync } = await import('node:sqlite'); // Node 22.13 o més nou
  const adreca = pathToFileURL(fitxer);
  adreca.search = '?immutable=1';
  const db = new DatabaseSync(adreca, { readOnly: true });
  try {
    const files = db.prepare("SELECT url, title, CAST(last_visit_time AS TEXT) AS t FROM urls WHERE url LIKE 'https://claude.ai/chat/%' AND last_visit_time > ?").all(BigInt(Math.round((ara - DIA + EPOCA) * 1000)));
    return llistaXats(files, ara);
  } finally { db.close(); }
}
