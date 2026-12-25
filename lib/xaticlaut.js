// XatiClaut des del botó de la pàgina d'inici. Si és instal·lada com a aplicació
// de Chrome, s'obre aquella (és la que ja té la clau); si no, la web a Chrome.
import { programes } from './cataleg.js';

export const XATICLAUT = 'https://poldpm-apps.github.io/panell-claude/';
let app = '';

export async function obreXatiClaut(plataforma, perfil, llista = programes) {
  if (!app) {
    const trobada = (await llista().catch(() => [])).find((p) => p.nom === 'XatiClaut');
    app = trobada ? trobada.id : '';
  }
  if (app && await plataforma.programa(app)) return true;
  app = '';
  if (perfil && await plataforma.chrome(perfil, [XATICLAUT])) return true;
  return !!(await plataforma.obre(XATICLAUT));
}
