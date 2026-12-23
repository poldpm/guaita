# Instruccions per a Claude Code

## Sincronització amb GitHub: automàtica, sempre

En Pol treballa des de diversos ordinadors (la torre, portàtils, el mòbil).
GitHub és l'única còpia que veuen tots. Per tant, **sense que ho demani**:

- **En començar** qualsevol conversa: `git pull` abans de tocar res. Si hi ha
  canvis locals sense desar o un conflicte, atura't i explica-li-ho.
- **En acabar cada canvi** (fet i comprovat): commit amb un missatge clar en
  català i `git push`. No cal preguntar-ho.
- Si el pull o el push fallen, digues-ho clarament: si no, el canvi es queda
  en un sol ordinador i en Pol no ho sabrà.

## Què és Guaita

La tauleta vella d'en Pol (Samsung SM-P580, Android 8.1, Chrome 68), en horitzontal
al costat del monitor, fa de Stream Deck: botons personalitzables al costat del
rellotge. També és el panell de l'ordinador i de Claude Code. Tot en català.

- `servidor.js` i `lib/`: el servidor Node que corre a l'ordinador (Windows a la
  torre; també Mac i Linux). `lib/windows/*.ps1`: el que depèn de Windows.
- `lib/botons.js` i `lib/cataleg.js`: els botons (validació, `botons.json`, què fa cada
  tipus) i les llistes de perfils de Chrome i de programes.
- `public/`: el panell del mòbil, en HTML, CSS i JS natius, sense biblioteques.
  Si no troba el servidor (per exemple, obert com a fitxer), entra en mode
  demostració amb dades d'exemple.
- `hook.js` i `hooks.js`: l'enllaç amb Claude Code (permisos des del mòbil, avisos).
- `config.json`, `botons.json` i `dades.json` són de cada ordinador i porten la clau: no es
  pugen mai (són a `.gitignore`).

## Com comprovar un canvi

- `npm test`: proves del lector de calendaris i dels botons.
- `npm start` i obrir `http://localhost:7777/?demo` al navegador, en horitzontal
  (1280 × 720 és la tauleta; `?antic` imita el seu navegador; 844 × 390, un mòbil;
  mirar també 640 × 360 i en vertical).
- Disseny: només Big Shoulders (xifres) i Atkinson Hyperlegible (text); pes
  màxim 700; l'accent és el turquesa #00AB8E (els botons
  poden tenir el color que triï en Pol); de nit, vermell tènue.
