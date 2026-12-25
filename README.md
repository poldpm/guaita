# Guaita

Una tauleta o un mòbil vell, al costat del monitor, convertit en una botonera
de l'ordinador, com una Stream Deck: **botons que fas tu** per obrir un perfil de
Chrome, l'app de Claude, una web, una carpeta o qualsevol programa, prémer una
combinació de tecles, escriure un text o controlar el volum. A més, rellotge,
música, la teva agenda, el temps de muntanya, els teus **projectes**, l'estat de
l'ordinador, temporitzador de concentració, dictat en català i **Claude Code**.

![Pàgina d'inici, amb el rellotge i els botons](captures/inici.png)

| Projectes | L'editor d'un botó |
|---|---|
| ![Projectes](captures/projectes.png) | ![Editor](captures/editor.png) |

| Parlar amb Claude | Dia: agenda i temps de muntanya |
|---|---|
| ![Claude](captures/claude.png) | ![Dia](captures/dia.png) |
| **Claude et demana permís** | **La fitxa d'un projecte** |
| ![Permís](captures/permis.png) | ![Fitxa d'un projecte](captures/projecte.png) |
| **Sistema** | **Dictat** |
| ![Sistema](captures/sistema.png) | ![Dictat](captures/dictat.png) |
| **Focus** | |
| ![Focus](captures/focus.png) | |

Tot passa dins la wifi de casa. No hi ha cap compte ni cap servei de fora,
excepte la consulta del temps a Open-Meteo, que és gratuïta i anònima.

---

## Què cal

- L'ordinador amb **Node.js 18 o més nou**. Si no el tens: <https://nodejs.org>,
  versió LTS, i instal·lar-lo amb les opcions per defecte.
- Un **mòbil Android** amb Chrome. Serveix qualsevol mòbil vell que encara obri webs.
- Tots dos a la **mateixa wifi**.

## Posada en marxa (Windows)

0. Descarrega Guaita a l'ordinador, en una carpeta on el vulguis tenir:

   ```
   git clone https://github.com/poldpm/guaita
   ```

   (o, a GitHub, *Code → Download ZIP* i descomprimeix-lo). No cal fer res més
   per tenir-lo al dia: cada cop que obres `iniciar.bat`, es posa al dia sol, i el
   panell del mòbil es recarrega sol amb la versió nova. La versió que tens surt a
   la finestra de Guaita i a *Ajustos*.
1. Obre la carpeta `guaita` i fes **doble clic a `iniciar.bat`**.
   El primer cop triga uns segons, perquè es prepara sol.
2. Si Windows pregunta si deixes que Node.js faci servir la xarxa, marca
   **Xarxes privades** i prem **Permet**. Sense això, el mòbil no hi arriba.
3. A la finestra surt un **codi QR**. Escaneja'l amb la càmera del mòbil.
   S'obre el panell i ja està connectat. El mòbil es recorda la clau.
4. Posa el mòbil en **horitzontal** i toca la pantalla un cop: es posa a
   pantalla completa.

Deixa la finestra negra oberta mentre facis servir Guaita (la pots minimitzar).
Per aturar-lo: `Ctrl+C` o tancar la finestra.

> A Mac: doble clic a `iniciar.command`. El primer cop que toquis la música,
> macOS demanarà permís perquè el Terminal controli Spotify o Música: digues que sí.
> A Linux: `./iniciar.sh`. Per a la música i el volum fan falta `playerctl` i `pactl`.

## Enllaçar Claude Code

A la carpeta `guaita`, obre un terminal i escriu:

```
npm.cmd run hooks
```

(a Mac i Linux, `npm run hooks`). Després **tanca i torna a obrir** les sessions
de Claude Code que tinguis obertes. A partir d'aquí:

- El mòbil **vibra quan Claude acaba** una tasca i et mostra el que ha fet.
- Quan Claude **et demana permís**, el mòbil vibra i hi surten **Permet** i
  **Denega**. La pregunta també surt al terminal, com sempre: respon on et vagi
  millor, i la resposta que arribi primer és la que compta. Si respons a
  l'ordinador, la targeta del mòbil desapareix sola.
- A la pàgina **Claude** veus totes les sessions obertes: quina treballa,
  quina t'espera i què està fent («Editant finances.html»).

Si no vols que el mòbil et pregunti (per exemple, quan ets davant
l'ordinador), apaga **Respon els permisos de Claude des d'aquí** als Ajustos del mòbil.

Per desenllaçar-ho: `npm.cmd run treu-hooks`. L'instal·lador només toca les
seves línies de `~/.claude/settings.json` i el primer cop en desa una còpia
(`settings.json.abans-de-guaita`).

Si Guaita no està engegat, Claude Code funciona exactament igual: els avisos
simplement no arriben.

## Projectes

Un botó per a cada projecte que fas amb Claude, amb la seva icona i el seu color.
**Toca'l i a l'ordinador s'obre la conversa**, dins l'app de Claude; la tauleta
passa a la pàgina **Claude**, a punt perquè li diguis què ha de fer. Si el projecte
encara no té cap conversa, se n'obre una de nova a la seva carpeta.

- **Categories**: les pestanyes de dalt. Amb el llapis en pots crear, canviar-ne el
  nom o esborrar-ne. Els projectes d'una categoria esborrada queden a **Tots**.
- **La fitxa**: mantén premut un projecte (o toca'l amb el llapis activat) per
  canviar-ne el nom, la icona, el color, la categoria, la conversa i la carpeta, i
  per afegir-hi enllaços: el full de càlcul, la carpeta del Drive…
- **L'enllaç de la conversa** és el de la barra d'adreces de claude.ai/code
  (`https://claude.ai/code/session_…`). És més còmode enganxar-lo des de
  l'ordinador, obrint Guaita al navegador (`http://localhost:7777`).
- Un quadradet en un projecte vol dir que Claude hi treballa, o que t'espera (ocre).

**També es troben sols.** Guaita mira els repositoris de GitHub de `poldpm` i de
`poldpm-apps`, i en treu l'última conversa dels commits
(`Claude-Session: https://claude.ai/code/session_…`). Surten a **Tots** fins que els
poses en una categoria o els amagues.

**Repositoris privats.** Sense token, Guaita només veu els públics. Per veure-hi
també els privats, crea un token a GitHub (*Settings → Developer settings →
Fine-grained tokens → Generate new token*), amb accés de només lectura a
*Contents* i *Metadata* de tots els teus repositoris, i enganxa'l a `config.json`:

```jsonc
"projectes": { "github": ["poldpm", "poldpm-apps"], "token": "github_pat_…" }
```

El token només el fa servir l'ordinador per llegir GitHub; mai arriba al mòbil, i
`config.json` no es puja mai a GitHub.

## L'agenda (Google Calendar)

La pàgina **Dia** mostra el que tens avui i els dos dies vinents, amb la classe
o la reunió d'ara marcada, i a l'inici surt què toca ara o què ve després.
Cinc minuts abans de cada cita, el mòbil vibra.

Per connectar-hi el teu calendari:

1. A l'ordinador, obre [Google Calendar](https://calendar.google.com) i prem la
   roda dentada → **Configuració**.
2. A l'esquerra, a *Configuració dels meus calendaris*, tria el calendari.
3. Baixa fins a **Integra el calendari** i copia l'**Adreça secreta en format iCal**.
   És la que té `private-` al mig i acaba en `basic.ics`. L'*adreça pública* no
   serveix si el calendari no és públic: Google respon 404.
4. Al panell, a la pàgina **Dia**, toca la icona del calendari (a dalt a la dreta),
   posa-hi un nom i enganxa l'adreça. És més còmode des de l'ordinador: obre
   l'enllaç que surt a la finestra de Guaita, «Per obrir el panell en aquest
   ordinador».

Allà mateix veus si cada calendari es llegeix bé i, si no, què cal fer. Els
calendaris es desen a `config.json` (també els pots posar a mà a «agenda»).

Pots posar-n'hi tants com vulguis. També serveixen les adreces iCal d'Outlook i
d'iCloud. Es consulten cada 10 minuts. Aquesta adreça deixa veure el calendari a
qui la tingui: per això viu a `config.json`, que no es puja mai a GitHub.

**Si no surt l'adreça secreta** (passa amb el compte de l'escola, que la té
desactivada), exporta el calendari: a Google Calendar, *Configuració* → tria el
calendari → **Exporta el calendari**. Es baixa un `.zip`: al panell, a la
finestra dels calendaris, «O puja'n un d'exportat», posa-hi un nom (Escola) i
tria el fitxer tal com és. Les classes que es repeteixen cada setmana hi surten
sempre; el que s'afegeixi després no hi surt fins que el tornis a exportar i a
pujar amb el mateix nom (se substitueix sol). Si fa més d'un mes i mig, el panell
t'ho recorda.

## El temps de muntanya

A la pàgina **Dia** hi ha Campdevànol i Vic: la previsió de les properes 24 hores
(temperatura, probabilitat de pluja i les hores de llum ombrejades), el vent i
les ràfegues, a quina hora surt i es pon el sol, l'**isozero** i com serà demà.
Toca la gràfica per veure una hora concreta. Els llocs es canvien a `config.json`
(`temps.llocs`); el primer és el que surt a l'inici.

## Parlar amb Claude

A la pàgina **Claude** tries amb qui vols parlar, dictes o escrius el missatge i toques
**Envia**: l'ordinador obre aquella conversa, hi escriu el text i l'envia. Abans
d'escriure, Guaita comprova que al davant hi hagi Claude; si no hi és, no escriu res.
Una **conversa nova** s'obre amb el text a punt, però l'has d'enviar tu a l'ordinador.

Als Ajustos pots fer que només escrigui el text, sense enviar-lo. A la dreta es veu
què fa Claude Code a l'ordinador. Les converses del núvol es poden obrir, però
Guaita no pot saber si treballen o si t'esperen.

## Dictat en català

El botó del micròfon (a baix a la dreta) obre el dictat. El que hi diguis o
escriguis s'enganxa **on tinguis el cursor a l'ordinador** (per exemple, a
Claude Code), i si vols, també prem Retorn.

- **Per wifi**, toca el quadre i parla amb el micròfon del teclat del mòbil
  (Gboard ho fa molt bé en català).
- **Per cable USB** (vegeu més avall), també surt un botó gran per parlar.
  Chrome només deixa fer servir el micròfon en connexions segures, i el cable
  ho és. La veu la transcriu Google, com fa el teclat.
- **Mac:** el primer cop, macOS demanarà permís d'*Accessibilitat* per enganxar.
- **Linux:** cal `xclip` i `xdotool` (o `wl-clipboard` i `wtype` a Wayland).

Si no el vols, posa `"dictat": { "actiu": false }` a `config.json`.

## Avisos de Claude

Quan Claude acaba o t'espera, surt una alerta al mig de la pantalla, amb el fons
enfosquit: el nom del projecte i el botó **Obre a Claude**, que obre aquella mateixa
conversa a l'ordinador. La tauleta es queda a la pàgina on era. Si n'hi ha més
d'una, surten d'una en una, i primer les que t'esperen.

## Canvi automàtic de pàgina

El panell canvia sol de pàgina quan passa alguna cosa, sempre amb 3 segons
d'avís i un botó **Queda't aquí**. Si l'estàs tocant, espera que acabis. Es
configura a *Ajustos*, un interruptor per cosa:

- 5 minuts abans d'una cita → avís, vibració i pàgina **Dia**.
- Els matins de feiner (7–9 h) → comença per **Dia** (l'agenda i el temps abans de sortir cap a Vic).
- Si el processador va al màxim més de 15 segons → pàgina **Sistema**.
- Quan comença a sonar música → **Guaita** (desactivat de sèrie).

## Deixar el mòbil a punt

- **Que no s'apagui la pantalla.** Guaita ja ho intenta sol en obrir-se (amb
  l'opció del navegador o, per wifi, amb un vídeo negre invisible en bucle). Si
  el mòbil o la tauleta s'apaga igualment, a Android: *Ajustos → Informació del
  telèfon*, toca set cops *Número de compilació*. Després, a *Opcions de
  desenvolupador*, activa l'opció que manté la pantalla encesa mentre carrega
  (en anglès, *Stay awake*). Deixa'l sempre endollat. A *Ajustos → Pantalla* de
  Guaita veuràs quin dels dos sistemes fa servir.
- **Icona a la pantalla d'inici.** Al Chrome del mòbil, menú ⋮ → *Afegeix a la
  pantalla d'inici*.
- **Com van les converses.** La pàgina *Claude* ensenya primer les que t'esperen a tu i
  què els falta; en tocar-ne una, s'obre a l'ordinador. Ho llegeix cada 10 segons d’un
  repositori privat (`seguiment.repositori` a `config.json`), on Claude desa `estat.json`.
  Sense aquest repositori, la pàgina només ensenya el que passa a l'ordinador.
  Guaita hi afegeix les converses d'aquest ordinador: només el títol, l'estat i l'hora. Per
  apagar-ho, posa `seguiment.ordinador` a `false`.
  També hi afegeix els títols dels xats de Claude oberts al Chrome personal les últimes 24
  hores, que treu de l'historial (cal Node 22.13 o més nou). Per apagar-ho, `seguiment.xats` a `false`.
- **Mode nit.** De 23:00 a 7:00, si passen 5 minuts sense tocar res, el panell
  passa a un rellotge turquesa molt tènue que no molesta (diu «toca la pantalla per
  tornar»). Les hores, o apagar-lo, a *Ajustos*.
- El panell es desplaça un parell de píxels de tant en tant perquè no quedi res
  marcat a la pantalla.

### Per cable USB (el més fiable)

Amb cable, la tauleta es carrega, no depèn de la wifi, i Chrome deixa mantenir la
pantalla encesa i fer servir el micròfon del dictat sense trucs. Només cal
preparar-ho un cop:

1. **A l'ordinador**, instal·la `adb`: obre el Terminal i escriu
   `winget install Google.PlatformTools`. (O descomprimeix les Android Platform
   Tools dins la carpeta de Guaita, en una carpeta `platform-tools`.)
2. **A la tauleta**, activa la depuració USB: *Configuració → Quant a la tauleta →
   Informació del programari*, toca set cops *Número de compilació*, torna enrere i,
   a *Opcions de desenvolupador*, activa *Depuració USB*.
3. Endolla-la a l'ordinador i accepta l'avís que surt a la tauleta, amb *Permet
   sempre* marcat.

A partir d'aquí, cada cop que l'endollis, Guaita la troba, obre el panell i li
demana que no apagui la pantalla mentre carrega. Per desactivar-ho, posa
`"cable": { "actiu": false }` a `config.json`.

## Que s'engegui sol amb l'ordinador

**Windows:** doble clic a **`arrencada-automatica.bat`**. A partir d'aquí, cada
cop que engeguis l'ordinador i entris al teu usuari, Guaita s'obre sol,
minimitzat a la barra de tasques: espera que hi hagi xarxa, es posa al dia des
de GitHub i arrenca. La tauleta es torna a connectar sola. Per treure-ho, torna
a fer doble clic al mateix fitxer.

(El que fa és posar una drecera a `iniciar.bat` a la carpeta d'Inici de Windows,
la que s'obre amb `Win + R` → `shell:startup`.)

**Mac:** *Configuració del Sistema → General → Ítems d'inici* i afegeix-hi
`iniciar.command`. **Linux:** afegeix `iniciar.sh` a les aplicacions d'inici
del teu escriptori.

## Els botons

A l'inici n'hi caben 12, al costat del rellotge.

- **Editar-los:** toca el llapis de baix a la dreta (o mantén premut un botó).
  Toca un lloc buit per fer-ne un, un botó per canviar-lo, i arrossega'l per
  moure'l. En acabar, toca la marca ✓.
- **Amb teclat és més còmode:** a la finestra de Guaita hi ha l'enllaç «Per obrir
  el panell en aquest ordinador». El que hi canviïs surt a la tauleta a l'instant.
- **Aspecte:** nom, color i icona, o una imatge teva.

| Què fa | Detalls |
|---|---|
| Perfil de Chrome | Tria el perfil d'una llista i, si vols, les webs que s'hi han d'obrir (més d'una alhora) |
| Programa | Tria'l de la llista de programes del menú d'Inici |
| Web | Amb el navegador de sempre o amb un perfil de Chrome |
| Carpeta o fitxer | La ruta sencera, com ara `C:\Claude` |
| Tecles | Ctrl, Maj, Alt, Windows i una tecla (a Windows i Linux) |
| Escriu un text | Al lloc on tinguis el cursor, amb Retorn o sense |
| Volum, música… | També captura de pantalla, mostrar l'escriptori, bloquejar… |

Es guarden a `botons.json`, a cada ordinador. Si algun botó ha d'executar una
ordre teva, escriu-la en aquest fitxer amb Guaita tancat
(`"tipus": "propi", "accio": { "ordre": "…" }`): des del panell no se'n poden
escriure, per seguretat.

A *Ajustos → Pàgines que es veuen* pots amagar les pestanyes que no facis servir.

## Personalitzar-ho

Tot és a `config.json`, que es crea sol el primer cop. Després de canviar-lo,
reinicia Guaita.

```jsonc
{
  "port": 7777,
  "clau": "K7QM-4XHP",          // la clau del mòbil; esborra-la i se'n crearà una de nova
  "nom": "TORRE",               // com surt l'ordinador al panell
  "temps": { "llocs": [ { "nom": "Campdevànol", "lat": 42.22, "lon": 2.17 }, { "nom": "Vic", "lat": 41.93, "lon": 2.25 } ] },
  "agenda": { "calendaris": [ { "nom": "Personal", "ics": "" } ] },   // vegeu «L'agenda»
  "dictat": { "actiu": true },
  "projectes": { "github": ["poldpm", "poldpm-apps"], "token": "", "perfilChrome": "Default" },   // vegeu «Projectes»
  "claude": { "esperaMaxima": 300 },   // segons que el mòbil espera un permís
}
```

(Fins a la versió 1.1 els botons eren a `dreceres`, dins de `config.json`. El
primer cop que s'obre la 2.0 es copien a `botons.json`; a partir d'aquí,
`dreceres` ja no es fa servir.)

## Seguretat

- El panell només respon a qui té la **clau** (8 caràcters, surt a la finestra).
  Després de 10 intents dolents, aquella adreça queda bloquejada 10 minuts.
- Els avisos de Claude Code només s'accepten des del mateix ordinador.
- Qui té la clau pot fer botons que obrin programes, webs, carpetes i fitxers
  d'aquest ordinador, i que hi premin tecles o hi escriguin text: no la
  comparteixis. Els programes i els perfils només es poden triar de la llista que
  dona l'ordinador.
- El **dictat** escriu a la finestra que tingui el cursor. Si és un terminal i
  marques *Prem Retorn després*, el que escriguis s'executa: compte on deixes el
  cursor. Es pot desactivar a `config.json`.
- La connexió per wifi no va xifrada: la clau protegeix el panell dins la xarxa
  de casa, però no és per fer-lo servir en una wifi pública. Per cable USB no
  surt del cable.
- `config.json`, `botons.json` i `dades.json` no es pugen mai a GitHub (són a `.gitignore`).
- A part de dues llibreries conegudes d'npm (`systeminformation` i `qrcode-terminal`),
  tot el codi és en aquesta carpeta i es pot llegir.

## Si alguna cosa no va

| Què passa | Què cal fer |
|---|---|
| El mòbil no carrega la pàgina | Mateixa wifi? Permís del tallafoc de Windows (pas 2)? Si la finestra mostra diverses adreces, prova les altres. |
| Al mòbil surt «Escriu la clau» | Copia la que surt a la finestra de Guaita (no cal el guionet). |
| «El port 7777 ja està ocupat» | Guaita ja està obert en una altra finestra. O canvia `port` a `config.json`. |
| La música surt buida | A Windows, la música ha de sonar en una app que ho comuniqui al sistema (Spotify, Chrome, Edge…). A Mac, accepta el permís de control. |
| La gràfica surt «—» | Hi ha equips que no ho diuen sense permisos d'administrador. La resta funciona igual. |
| Claude no avisa | Has fet `npm.cmd run hooks` i has tornat a obrir Claude Code? A la pàgina Claude ho indica. |
| No surt cap projecte | Toca ↻ a la pàgina Projectes. Si diu que GitHub demana una pausa, espera fins a l'hora que indica; amb un token (vegeu «Projectes») no passa. |
| Un projecte no té conversa | Els commits d'aquell repositori no porten l'enllaç de Claude (per exemple, si són d'abans o de l'app d'escriptori). Posa'l tu a la fitxa, amb el botó ···. |
| L'agenda és buida | Comprova l'adreça iCal a `config.json` i reinicia Guaita. Si no es pot llegir, ho diu la pàgina Dia. |
| No surt el botó gran de parlar | Només surt per cable USB. Per wifi, fes servir el micròfon del teclat. |
| El dictat no escriu res | Hi ha d'haver el cursor en una finestra de l'ordinador. Al Mac, dona permís d'Accessibilitat al Terminal. |
| La pantalla del mòbil s'apaga | Mira «Deixar el mòbil a punt». |

---

Lletra: Hanken Grotesk (llicència SIL OFL, a `public/fonts`). Estil: [DESIGN.md](DESIGN.md). Temps: [Open-Meteo](https://open-meteo.com).
