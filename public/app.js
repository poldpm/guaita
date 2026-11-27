/* Guaita · el panell del mòbil.
   Sense biblioteques: HTML, CSS i JS natius perquè vagi fluid en un mòbil vell. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem('guaita.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('guaita.' + k, JSON.stringify(v)); } catch (e) {} },
    treu: function (k) { try { localStorage.removeItem('guaita.' + k); } catch (e) {} },
  };

  var DIES = ['diumenge', 'dilluns', 'dimarts', 'dimecres', 'dijous', 'divendres', 'dissabte'];
  var MESOS = ['de gener', 'de febrer', 'de març', 'd’abril', 'de maig', 'de juny', 'de juliol', 'd’agost', 'de setembre', 'd’octubre', 'de novembre', 'de desembre'];
  var GB = 1073741824;
  var HIST = 90;
  var FINESTRA = 60;
  var MARC = { w: 844, h: 390 };
  var reduit = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  var E = {
    mode: 'inici', clau: null, nom: '', versio: '', offset: 0, connectat: false, darrerBatec: 0,
    fitxa: {}, ara: {}, hist: { cpu: [], ram: [], gpu: [], baixada: [], pujada: [] },
    musica: null, temps: null,
    claude: { remot: true, enllacat: true, sessions: [], pendents: [], registre: [] },
    dreceres: [], tasques: [], focus: {}, pagina: 0, marc: false,
    decidits: {}, vistPermis: {}, avisosNoVistos: 0,
  };

  var ajustos = Object.assign({
    vibra: true, so: false, nitAuto: true, nitInici: '23:00', nitFi: '07:00',
    fTreball: 25, fDescans: 5, fLlarg: 15,
  }, LS.get('ajustos', {}));
  function desaAjustos() { LS.set('ajustos', ajustos); }

  // ───────────────────────── Utilitats ─────────────────────────
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function coma(n, d) { return n.toFixed(d == null ? 1 : d).replace('.', ','); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmtGB(b) { if (b == null) return '—'; var g = b / GB; return g >= 100 ? String(Math.round(g)) : coma(g, 1); }
  function fmtVel(bps) {
    if (bps == null) return ['—', 'kB/s'];
    var k = bps / 1000;
    if (k < 1000) return [k < 10 ? coma(k, 1) : String(Math.round(k)), 'kB/s'];
    var m = k / 1000;
    return [m < 100 ? coma(m, 1) : String(Math.round(m)), 'MB/s'];
  }
  function fmtMinSeg(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + pad(s % 60); }
  function fmtActiu(s) {
    var d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    if (d) return d + (d === 1 ? ' dia ' : ' dies ') + h + ' h';
    if (h) return h + ' h ' + m + ' min';
    return m + ' min';
  }
  function ara() { return Date.now() + E.offset; }
  function fmtFa(t) {
    var s = Math.round((ara() - t) / 1000);
    if (s < 10) return 'ara';
    if (s < 60) return 'fa ' + s + ' s';
    var m = Math.round(s / 60);
    if (m < 60) return 'fa ' + m + ' min';
    return 'fa ' + Math.round(m / 60) + ' h';
  }
  function fmtHora(t) { var d = new Date(t - E.offset); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function avui() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function icona(nom, ple) { return '<svg class="ic' + (ple ? ' ple' : '') + '"><use href="#i-' + nom + '"/></svg>'; }
  function posaText(id, t) { var el = $(id); if (el && el.textContent !== t) el.textContent = t; }

  // ───────────────────────── Mida ─────────────────────────
  // Tot el panell s'escala amb --u: 1 % de l'alçada útil (o l'amplada, si és més estreta).
  function mida() {
    var w = innerWidth, h = innerHeight;
    if (E.marc) {
      var escala = Math.max(.5, Math.min((w - 48) / MARC.w, (h - 190) / MARC.h, 1.55));
      var m = $('marc');
      m.style.setProperty('--mw', MARC.w + 'px');
      m.style.setProperty('--mh', MARC.h + 'px');
      m.style.setProperty('--escala', escala.toFixed(4));
      w = MARC.w; h = MARC.h;
    }
    var u = h > w * 0.9 ? Math.min(w / 100, h / 190) : Math.min(h / 100, w / 196);
    document.documentElement.style.setProperty('--u', u.toFixed(3) + 'px');
    var p = $('pagines');
    p.scrollLeft = E.pagina * p.clientWidth;
    pintaLectures();
    if (E.pagina === 1) pintaSistema();
  }

  // ───────────────────────── Pàgines ─────────────────────────
  var pestanyes = [].slice.call(document.querySelectorAll('.pestanya'));
  function vesA(i, suau) {
    var p = $('pagines');
    p.scrollTo({ left: i * p.clientWidth, behavior: suau && !reduit ? 'smooth' : 'auto' });
    marcaPagina(i);
  }
  function marcaPagina(i) {
    if (i === E.pagina) return;
    E.pagina = i;
    pestanyes.forEach(function (b, j) { b.setAttribute('aria-selected', String(j === i)); });
    if (i === 1) { pintaSistema(); demanaProcessos(); }
    if (i === 4) { E.avisosNoVistos = 0; pintaAvisador(); }
    LS.set('pagina', i);
  }
  $('pagines').addEventListener('scroll', function () {
    var p = this;
    if (p._raf) return;
    p._raf = requestAnimationFrame(function () {
      p._raf = null;
      marcaPagina(Math.round(p.scrollLeft / Math.max(1, p.clientWidth)));
    });
  }, { passive: true });
  pestanyes.forEach(function (b) { b.addEventListener('click', function () { vesA(Number(b.dataset.p), true); }); });
  [].forEach.call(document.querySelectorAll('[data-ves]'), function (b) { b.addEventListener('click', function () { vesA(Number(b.dataset.ves), true); }); });

  // ───────────────────────── Rellotge ─────────────────────────
  function rellotge() {
    var d = new Date();
    var hh = pad(d.getHours()), mm = pad(d.getMinutes());
    posaText('hh', hh); posaText('mm', mm); posaText('ss', pad(d.getSeconds()));
    posaText('data', DIES[d.getDay()] + ', ' + d.getDate() + ' ' + MESOS[d.getMonth()]);
    posaText('nit-hora', hh + ':' + mm);
    progresMusica();
    tickFocus();
    tickPermis();
    if (d.getSeconds() % 10 === 0) { pintaClaude(); comprovaNit(); }
    if (E.mode === 'viu' && E.connectat && Date.now() - E.darrerBatec > 7000) posaConnectat(false);
    setTimeout(rellotge, 1000 - (Date.now() % 1000) + 8);
  }

  // ───────────────────────── Gràfiques ─────────────────────────
  // Línia de 2 px, àrea suau, punt final amb anella. Els forats (sense dada) es respecten.
  function traça(dades, w, h, max, marge) {
    var n = FINESTRA, d = dades.slice(-n), despl = n - d.length;
    var pas = w / (n - 1), linia = '', area = '', tram = [], darrer = null;
    function y(v) { return h - marge - (Math.min(Math.max(v, 0), max) / max) * (h - marge * 2); }
    function tanca() {
      if (!tram.length) return;
      linia += 'M' + tram.map(function (p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join('L');
      area += 'M' + tram[0][0].toFixed(1) + ' ' + h + 'L' + tram.map(function (p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join('L') + 'L' + tram[tram.length - 1][0].toFixed(1) + ' ' + h + 'Z';
      tram = [];
    }
    for (var i = 0; i < d.length; i++) {
      if (d[i] == null) { tanca(); continue; }
      var p = [(i + despl) * pas, y(d[i])];
      tram.push(p);
      darrer = p;
    }
    tanca();
    return { linia: linia, area: area, darrer: d.length && d[d.length - 1] != null ? darrer : null };
  }

  function sparkline(svg, dades, max) {
    var w = svg.clientWidth, h = svg.clientHeight;
    if (!w || !h) return;
    var t = traça(dades, w, h, max, 4);
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.innerHTML = '<path class="area" d="' + t.area + '"/><path class="linia" d="' + t.linia + '"/>' +
      (t.darrer ? '<circle class="punt-final" cx="' + t.darrer[0].toFixed(1) + '" cy="' + t.darrer[1].toFixed(1) + '" r="4"/>' : '');
  }

  function maxXarxa(d) {
    var m = 0;
    d.slice(-FINESTRA).forEach(function (v) { if (v > m) m = v; });
    return Math.max(m * 1.15, 60000);
  }

  var cursorCpu = null;
  function graficCpu() {
    var svg = $('g-cpu'), w = svg.clientWidth, h = svg.clientHeight;
    if (!w || !h) return;
    // Les etiquetes de l'eix viuen en un marge a l'esquerra: el punt final, a la dreta, no les trepitja mai.
    var baix = 16, dalt = 6, hu = h - baix, esq = 30, wg = w - esq - 5;
    var t = traça(E.hist.cpu, wg, hu, 100, dalt);
    var reixa = [0, 50, 100].map(function (v) {
      var y = hu - dalt - (v / 100) * (hu - dalt * 2);
      return '<line class="reixa" x1="' + esq + '" x2="' + w + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"/>' +
        '<text class="eix" x="' + (esq - 6) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end">' + v + '</text>';
    }).join('');
    var eixX = '<text class="eix" x="' + esq + '" y="' + (h - 2) + '">fa 60 s</text><text class="eix" x="' + (w - 5) + '" y="' + (h - 2) + '" text-anchor="end">ara</text>';
    var cur = '';
    if (cursorCpu != null) {
      var x = Math.max(esq, Math.min(w - 5, cursorCpu));
      cur = '<line class="cursor" x1="' + x + '" x2="' + x + '" y1="0" y2="' + hu + '"/>';
    }
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.innerHTML = reixa + '<g transform="translate(' + esq + ' 0)"><path class="area" d="' + t.area + '"/><path class="linia" d="' + t.linia + '"/>' +
      (t.darrer ? '<circle class="punt-final" cx="' + t.darrer[0].toFixed(1) + '" cy="' + t.darrer[1].toFixed(1) + '" r="4"/>' : '') + '</g>' + cur + eixX;
  }
  (function () {
    // Tocar i arrossegar sobre la gràfica mostra el valor d'aquell moment.
    var caixa = $('g-cpu-caixa'), etiqueta = document.createElement('div');
    etiqueta.className = 'grafic-lectura';
    etiqueta.hidden = true;
    caixa.appendChild(etiqueta);
    function mou(ev) {
      var r = caixa.getBoundingClientRect(), escala = r.width / caixa.clientWidth;
      var x = (ev.clientX - r.left) / escala, w = caixa.clientWidth, esq = 30;
      var i = Math.max(0, Math.min(FINESTRA - 1, Math.round(((x - esq) / (w - esq - 5)) * (FINESTRA - 1))));
      var d = E.hist.cpu.slice(-FINESTRA), idx = i - (FINESTRA - d.length);
      var v = d[idx];
      cursorCpu = x;
      etiqueta.hidden = false;
      etiqueta.style.left = Math.max(40, Math.min(w - 40, x)) + 'px';
      etiqueta.textContent = (FINESTRA - 1 - i === 0 ? 'ara' : 'fa ' + (FINESTRA - 1 - i) + ' s') + ' · ' + (v == null ? '—' : Math.round(v) + ' %');
      graficCpu();
    }
    function surt() { cursorCpu = null; etiqueta.hidden = true; graficCpu(); }
    caixa.addEventListener('pointerdown', function (e) { caixa.setPointerCapture(e.pointerId); mou(e); });
    caixa.addEventListener('pointermove', function (e) { if (cursorCpu != null) mou(e); });
    caixa.addEventListener('pointerup', surt);
    caixa.addEventListener('pointercancel', surt);
  })();

  // ───────────────────────── Lectures ─────────────────────────
  function alerta(id, si) {
    var el = $(id);
    el.classList.toggle('alerta', !!si);
    var x = el.querySelector('.xip');
    if (x) x.hidden = !si;
  }

  function pintaLectures() {
    var a = E.ara;
    posaText('v-cpu', a.cpu == null ? '—' : String(Math.round(a.cpu)));
    alerta('l-cpu', a.cpu >= 90);
    if (a.ram) {
      posaText('v-ram', fmtGB(a.ram.usat));
      posaText('v-ram-u', 'de ' + fmtGB(a.ram.total) + ' GB');
      alerta('l-ram', a.ram.percent >= 90);
    }
    posaText('v-gpu', a.gpu == null ? '—' : String(Math.round(a.gpu)));
    $('v-gpu').nextElementSibling.hidden = a.gpu == null;
    var b = fmtVel(a.xarxa && a.xarxa.baixada), p = fmtVel(a.xarxa && a.xarxa.pujada);
    posaText('v-baixada', b[0]); posaText('v-baixada-u', b[1]);
    posaText('v-pujada', a.xarxa ? '↑ ' + p[0] + ' ' + p[1] : '');
    sparkline($('s-cpu'), E.hist.cpu, 100);
    sparkline($('s-ram'), E.hist.ram, 100);
    sparkline($('s-gpu'), E.hist.gpu, 100);
    sparkline($('s-baixada'), E.hist.baixada, maxXarxa(E.hist.baixada));
  }

  var nuclisFets = 0;
  function pintaSistema() {
    var a = E.ara, f = E.fitxa;
    posaText('sv-cpu', a.cpu == null ? '—' : String(Math.round(a.cpu)));
    $('sis-cpu').classList.toggle('alerta', a.cpu >= 90);
    posaText('f-cpu', [f.processador, f.nuclis ? f.nuclis + ' fils' : ''].filter(Boolean).join(' · '));
    graficCpu();
    var n = (a.nuclis || []).length, cont = $('nuclis');
    if (n !== nuclisFets) {
      cont.innerHTML = new Array(n + 1).join('<i><b></b></i>');
      nuclisFets = n;
      posaText('nuclis-text', n + ' fils, un per barra');
    }
    var bs = cont.querySelectorAll('b');
    (a.nuclis || []).forEach(function (v, i) { if (bs[i]) bs[i].style.height = Math.max(2, v) + '%'; });
    if (a.ram) {
      posaText('sv-ram', fmtGB(a.ram.usat));
      posaText('sv-ram-de', 'de ' + fmtGB(a.ram.total) + ' GB');
      $('sm-ram').style.width = a.ram.percent + '%';
      $('sf-ram').classList.toggle('alerta', a.ram.percent >= 90);
    }
    if (a.disc) {
      posaText('sv-disc', fmtGB(a.disc.usat));
      posaText('sv-disc-de', 'de ' + fmtGB(a.disc.total) + ' GB');
      $('sm-disc').style.width = a.disc.percent + '%';
      $('sf-disc').classList.toggle('alerta', a.disc.percent >= 90);
    }
    var peu = [];
    if (a.actiu) peu.push('Encès fa ' + fmtActiu(a.actiu));
    if (a.bateria) peu.push('Bateria ' + Math.round(a.bateria.percent) + ' %' + (a.bateria.carregant ? ', carregant' : ''));
    if (a.temperatura) peu.push('Processador a ' + a.temperatura + ' °C');
    if (f.so) peu.push(f.so);
    $('sis-peu').innerHTML = peu.map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('');
  }

  // ───────────────────────── Processos ─────────────────────────
  var procTimer = null;
  function demanaProcessos() {
    clearTimeout(procTimer);
    if (E.pagina !== 1 || document.hidden) return;
    api('api/processos').then(function (r) { pintaProcessos((r && r.processos) || []); })
      .catch(function () {})
      .then(function () { procTimer = setTimeout(demanaProcessos, 3000); });
  }
  var segurs = {};
  function pintaProcessos(llista) {
    var ol = $('processos');
    if (!llista.length) { ol.innerHTML = '<li class="processos-buit">No he pogut llegir els programes oberts.</li>'; return; }
    ol.innerHTML = llista.map(function (p) {
      var seg = segurs[p.nom] && segurs[p.nom] > Date.now();
      return '<li class="proces"><span class="nom">' + esc(p.nom) + (p.pids.length > 1 ? '<small>×' + p.pids.length + '</small>' : '') + '</span>' +
        '<span class="n cpu">' + coma(p.cpu, p.cpu < 10 ? 1 : 0) + ' %</span>' +
        '<span class="n">' + fmtGB(p.memoria) + ' GB</span>' +
        '<button class="tanca' + (seg ? ' segur' : '') + '" data-nom="' + esc(p.nom) + '" data-pids="' + p.pids.join(',') + '"' +
        (p.protegit ? ' disabled title="És del sistema"' : '') + '>' + (seg ? 'Segur?' : 'Tanca') + '</button></li>';
    }).join('');
  }
  $('processos').addEventListener('click', function (ev) {
    var b = ev.target.closest('.tanca');
    if (!b || b.disabled) return;
    var nom = b.dataset.nom;
    if (!(segurs[nom] > Date.now())) {
      // Primer toc: demana confirmació durant 3 segons.
      segurs[nom] = Date.now() + 3000;
      b.classList.add('segur'); b.textContent = 'Segur?';
      setTimeout(function () { if (b.isConnected && !(segurs[nom] > Date.now())) { b.classList.remove('segur'); b.textContent = 'Tanca'; } }, 3100);
      return;
    }
    delete segurs[nom];
    b.disabled = true; b.textContent = 'Tancant';
    api('api/processos/tanca', { nom: nom, pids: b.dataset.pids.split(',').map(Number) }).then(function (r) {
      mostraAvis({ tipus: r && r.tancats ? 'acabat' : 'espera', titol: r && r.tancats ? nom + ' s’ha tancat' : 'No s’ha pogut tancar ' + nom, text: r && r.error ? r.error : '' });
      demanaProcessos();
    });
  });

  // ───────────────────────── Música ─────────────────────────
  function posicioMusica(m) {
    if (m.posicio == null) return null;
    var p = m.estat === 'sona' ? m.posicio + (ara() - m.actualitzat) / 1000 : m.posicio;
    return m.durada ? Math.min(p, m.durada) : p;
  }
  function pintaMusica() {
    var m = E.musica, cont = $('musica');
    cont.classList.toggle('buida', !m);
    if (!m) {
      posaText('m-etiqueta', 'Música');
      posaText('m-titol', 'No sona res');
      posaText('m-artista', 'Posa música a l’ordinador i sortirà aquí.');
      $('m-progres').hidden = true;
      $('m-icona-play').innerHTML = '<use href="#i-play"/>';
      return;
    }
    posaText('m-etiqueta', (m.estat === 'sona' ? 'Ara sona' : 'En pausa') + (m.app ? ' · ' + m.app : ''));
    posaText('m-titol', m.titol || 'Sense títol');
    posaText('m-artista', m.artista || '');
    $('m-progres').hidden = !m.durada;
    $('m-icona-play').innerHTML = '<use href="#i-' + (m.estat === 'sona' ? 'pausa' : 'play') + '"/>';
    progresMusica();
  }
  function progresMusica() {
    var m = E.musica;
    if (!m || !m.durada) return;
    var p = posicioMusica(m) || 0;
    $('m-barra').style.width = (Math.min(1, p / m.durada) * 100).toFixed(2) + '%';
    posaText('m-pos', fmtMinSeg(p));
    posaText('m-dur', fmtMinSeg(m.durada));
  }
  [].forEach.call(document.querySelectorAll('[data-musica]'), function (b) {
    b.addEventListener('click', function () {
      var ordre = b.dataset.musica;
      if (ordre === 'play' && E.musica) {
        // Resposta immediata a la pantalla; l'ordinador confirma després.
        E.musica.posicio = posicioMusica(E.musica);
        E.musica.actualitzat = ara();
        E.musica.estat = E.musica.estat === 'sona' ? 'pausa' : 'sona';
        pintaMusica();
      }
      api('api/musica', { ordre: ordre });
    });
  });

  // ───────────────────────── Temps ─────────────────────────
  var ICONES_TEMPS = { sol: 'sol', lluna: 'temps-lluna', clarianes: 'clarianes', nuvol: 'nuvol', boira: 'boira', pluja: 'pluja', neu: 'neu', tempesta: 'tempesta' };
  function pintaTemps() {
    var t = E.temps, el = $('temps');
    if (!t || t.temperatura == null || isNaN(t.temperatura)) { el.hidden = true; return; }
    el.hidden = false;
    el.querySelector('use').setAttribute('href', '#i-' + (ICONES_TEMPS[t.icona] || 'nuvol'));
    // Signe menys tipogràfic: a Campdevànol, a l'hivern, en farà falta.
    function graus(n) { return (n < 0 ? '−' : '') + Math.abs(n) + '°'; }
    $('t-text').innerHTML = esc(t.lloc) + ' <b>' + graus(t.temperatura) + '</b> ' + esc(t.text) +
      (isNaN(t.minima) ? '' : ' · ' + graus(t.minima) + ' / ' + graus(t.maxima));
  }

  // ───────────────────────── Dreceres ─────────────────────────
  var ACCIONS = { silenci: 1, 'volum-avall': 1, 'volum-amunt': 1, pantalla: 1, cadenat: 1 };
  function pintaDreceres() {
    var g = $('dreceres');
    if (!E.dreceres.length) {
      g.innerHTML = '<p class="buit">No hi ha cap drecera. Les pots afegir a <b>config.json</b>, a la carpeta de Guaita de l’ordinador.</p>';
      return;
    }
    g.innerHTML = E.dreceres.map(function (d) {
      var ic = document.getElementById('i-' + d.icona) ? d.icona : 'web';
      return '<button class="drecera' + (ACCIONS[d.icona] ? ' accio' : '') + '" data-id="' + esc(d.id) + '">' + icona(ic) +
        '<span class="nom">' + esc(d.nom) + '</span><span class="confirma">' + icona('comprova') + '</span></button>';
    }).join('');
  }
  $('dreceres').addEventListener('click', function (ev) {
    var b = ev.target.closest('.drecera');
    if (!b) return;
    b.classList.remove('fet', 'error');
    api('api/drecera', { id: b.dataset.id }).then(function (r) {
      b.classList.add(r && r.ok ? 'fet' : 'error');
      setTimeout(function () { b.classList.remove('fet', 'error'); }, 1400);
    });
  });

  // ───────────────────────── Focus ─────────────────────────
  var F = Object.assign({ mode: 'treball', tanda: 1, corrent: false, final: 0, restant: null }, LS.get('focus', {}));
  function desaF() { LS.set('focus', F); }
  function duradaMode(m) { return (m === 'treball' ? ajustos.fTreball : m === 'descans' ? ajustos.fDescans : ajustos.fLlarg) * 60; }
  function restantF() { return F.corrent ? Math.max(0, (F.final - Date.now()) / 1000) : (F.restant == null ? duradaMode(F.mode) : F.restant); }
  var NOMS_MODE = { treball: 'Concentració', descans: 'Descans', llarg: 'Descans llarg' };

  function pintaFocus() {
    var r = restantF(), tot = duradaMode(F.mode);
    posaText('f-temps', fmtMinSeg(Math.ceil(r)));
    posaText('f-mode', NOMS_MODE[F.mode]);
    posaText('f-tanda', F.mode === 'treball' ? 'Tanda ' + F.tanda + ' de 4' : (F.corrent ? 'Aixeca’t i estira les cames' : 'Toca per començar'));
    $('f-progres').setAttribute('stroke-dashoffset', String(Math.round(1000 * (1 - r / tot))));
    $('anella').classList.toggle('descans', F.mode !== 'treball');
    $('f-play-icona').innerHTML = '<use href="#i-' + (F.corrent ? 'pausa' : 'play') + '"/>';
    $('f-play').setAttribute('aria-label', F.corrent ? 'Pausa' : 'Comença');
  }
  function tickFocus() {
    if (F.corrent && restantF() <= 0) return fiFocus();
    if (E.pagina === 3 || F.corrent) pintaFocus();
  }
  function seguentMode(completat) {
    if (F.mode === 'treball') {
      if (completat) registraTanda();
      F.mode = F.tanda >= 4 ? 'llarg' : 'descans';
    } else {
      F.tanda = F.mode === 'llarg' ? 1 : F.tanda + 1;
      F.mode = 'treball';
    }
    F.corrent = false; F.restant = null;
    desaF(); pintaFocus();
  }
  function fiFocus() {
    var eraTreball = F.mode === 'treball';
    seguentMode(true);
    vibra([400, 150, 400, 150, 400]);
    so('focus');
    despertaNit();
    mostraAvis({
      tipus: 'acabat',
      titol: eraTreball ? 'Temps! Ara toca descansar' : 'S’ha acabat el descans',
      text: eraTreball ? NOMS_MODE[F.mode] + ' de ' + duradaMode(F.mode) / 60 + ' minuts. Toca el botó quan comencis.' : 'Quan vulguis, comença la tanda ' + F.tanda + '.',
      pagina: 3,
    });
  }
  function registraTanda() {
    var dia = avui();
    E.focus[dia] = (E.focus[dia] || 0) + 1;
    pintaPalets();
    api('api/focus', { dia: dia });
  }
  function pintaPalets() {
    var n = E.focus[avui()] || 0, el = $('palets');
    if (!n) { el.innerHTML = 'Cap tanda encara'; return; }
    // Palets de comptar, com a la llibreta de guaita: quatre ratlles i una de travessera.
    var linies = '', x = 0;
    for (var i = 0; i < n; i++) {
      if (i % 5 === 4) {
        linies += '<line x1="' + (x - 22) + '" y1="16" x2="' + (x - 2) + '" y2="4"/>';
        x += 8;
      } else {
        linies += '<line x1="' + x + '" y1="2" x2="' + x + '" y2="18"/>';
        x += 6;
      }
    }
    el.innerHTML = '<svg viewBox="-2 0 ' + (x + 2) + ' 20" style="width:calc(var(--u) * ' + ((x + 4) / 4).toFixed(1) + ')">' + linies + '</svg>' + n + (n === 1 ? ' tanda' : ' tandes');
  }
  $('f-play').addEventListener('click', function () {
    if (F.corrent) { F.restant = restantF(); F.corrent = false; }
    else { F.final = Date.now() + restantF() * 1000; F.corrent = true; F.restant = null; }
    desaF(); pintaFocus();
  });
  $('f-reinicia').addEventListener('click', function () { F.corrent = false; F.restant = null; desaF(); pintaFocus(); });
  $('f-salta').addEventListener('click', function () { seguentMode(false); });

  // ───────────────────────── Tasques ─────────────────────────
  function pintaTasques() {
    var ul = $('tasques');
    if (!E.tasques.length) {
      ul.innerHTML = '<li class="buit">Escriu què vols tenir fet avui. Ho veuràs aquí tot el dia, a tocar del monitor.</li>';
      return;
    }
    var pendents = E.tasques.filter(function (t) { return !t.feta; }), fetes = E.tasques.filter(function (t) { return t.feta; });
    ul.innerHTML = pendents.concat(fetes).map(function (t) {
      return '<li class="tasca' + (t.feta ? ' feta' : '') + '" data-id="' + esc(t.id) + '">' +
        '<button class="marca" aria-label="' + (t.feta ? 'Marca com a pendent' : 'Marca com a feta') + '"><i>' + (t.feta ? icona('comprova') : '') + '</i></button>' +
        '<span class="text">' + esc(t.text) + '</span>' +
        '<button class="esborra" aria-label="Esborra">' + icona('creu') + '</button></li>';
    }).join('');
  }
  $('nova-tasca').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var inp = $('nova-tasca-text'), text = inp.value.trim();
    if (!text) return;
    inp.value = '';
    E.tasques.push({ id: 'tmp' + Date.now(), text: text, feta: false });
    pintaTasques();
    api('api/tasques', { accio: 'afegeix', text: text }).then(rebTasques);
  });
  $('tasques').addEventListener('click', function (ev) {
    var li = ev.target.closest('.tasca');
    if (!li) return;
    var id = li.dataset.id;
    if (ev.target.closest('.marca')) {
      E.tasques.forEach(function (t) { if (t.id === id) t.feta = !t.feta; });
      pintaTasques();
      api('api/tasques', { accio: 'marca', id: id }).then(rebTasques);
    } else if (ev.target.closest('.esborra')) {
      E.tasques = E.tasques.filter(function (t) { return t.id !== id; });
      pintaTasques();
      api('api/tasques', { accio: 'esborra', id: id }).then(rebTasques);
    }
  });
  function rebTasques(r) { if (r && Array.isArray(r.tasques)) { E.tasques = r.tasques; pintaTasques(); } }

  // ───────────────────────── Claude ─────────────────────────
  var NOMS_ESTAT = { treballant: 'Treballant', espera: 'T’espera', acabada: 'Ha acabat', preparada: 'Oberta' };
  function pintaClaude() {
    var c = E.claude, ul = $('sessions');
    posaText('c-compte', c.sessions.length ? c.sessions.length + (c.sessions.length === 1 ? ' oberta' : ' obertes') : '');
    if (!c.sessions.length) {
      ul.innerHTML = '<li class="buit"><b>Cap sessió oberta ara mateix.</b><br>Quan treballis amb Claude Code a l’ordinador, aquí veuràs què fa cada sessió i el mòbil vibrarà quan acabi o et necessiti.</li>';
    } else {
      ul.innerHTML = c.sessions.map(function (s) {
        return '<li class="sessio"><span class="estat ' + s.estat + '">' + (NOMS_ESTAT[s.estat] || s.estat) + '</span>' +
          '<span class="projecte">' + esc(s.projecte) + '</span><span class="quan">' + fmtFa(s.darrer) + '</span>' +
          (s.fent ? '<span class="fent">' + esc(s.fent) + '</span>' : '') +
          (s.encarrec ? '<span class="encarrec">«' + esc(s.encarrec) + '»</span>' : '') + '</li>';
      }).join('');
    }
    $('c-remot').setAttribute('aria-checked', String(!!c.remot));
    $('c-enllacar').hidden = !!c.enllacat;
    posaText('c-ordre', E.fitxa.so === 'Windows' ? 'npm.cmd run hooks' : 'npm run hooks');
    var reg = $('registre');
    reg.innerHTML = c.registre.length ? c.registre.slice(0, 20).map(function (r) {
      return '<li><time>' + fmtHora(r.t) + '</time><span><span class="projecte-r">' + esc(r.projecte) + ' · </span>' + esc(r.text) + '</span></li>';
    }).join('') : '<li class="buit">Encara no hi ha cap avís.</li>';

    // Línia petita a la pàgina d'inici: la sessió que més importa ara.
    var ordre = { espera: 0, treballant: 1, acabada: 2, preparada: 3 };
    var s = c.sessions.slice().sort(function (a, b) { return (ordre[a.estat] - ordre[b.estat]) || (b.darrer - a.darrer); })[0];
    var mini = $('claude-mini');
    if (s && (s.estat !== 'acabada' || ara() - s.darrer < 15 * 60e3) && s.estat !== 'preparada') {
      mini.hidden = false;
      $('cm-estat').className = 'estat ' + s.estat;
      posaText('cm-estat', 'Claude');
      posaText('cm-text', s.projecte + ' · ' + (s.estat === 'acabada' ? 'ha acabat ' + fmtFa(s.darrer) : (s.fent || NOMS_ESTAT[s.estat])));
    } else {
      mini.hidden = true;
    }
    posaText('nit-sota', s && s.estat === 'treballant' ? 'Claude treballant · ' + s.projecte : s && s.estat === 'espera' ? 'Claude t’espera · ' + s.projecte : '');
    $('nit-sota').classList.toggle('viu', !!(s && s.estat === 'espera'));
    pintaAvisador();
    pintaPermis();
  }
  function pintaAvisador() {
    $('avisador-claude').hidden = !(E.avisosNoVistos > 0 || pendentsVius().length);
  }
  $('c-remot').addEventListener('click', function () {
    E.claude.remot = !E.claude.remot;
    pintaClaude();
    api('api/claude/remot', { remot: E.claude.remot });
  });

  // ── Permisos ──
  function pendentsVius() { return E.claude.pendents.filter(function (p) { return !E.decidits[p.id]; }); }
  var permisActual = null, recordatori = null;
  function pintaPermis() {
    var p = pendentsVius()[0], capa = $('permis');
    if (!p) {
      capa.hidden = true; permisActual = null; clearInterval(recordatori);
      return;
    }
    if (!permisActual || permisActual.id !== p.id) {
      permisActual = p;
      if (!E.vistPermis[p.id]) {
        E.vistPermis[p.id] = true;
        vibra([250, 120, 250, 120, 250]);
        so('espera');
        despertaNit();
        clearInterval(recordatori);
        recordatori = setInterval(function () { vibra([200, 100, 200]); }, 30000);
      }
    }
    capa.hidden = false;
    posaText('pm-projecte', p.projecte);
    posaText('pm-titol', p.accio);
    posaText('pm-detall', p.detall || p.eina);
    $('pm-detall').hidden = !(p.detall || p.eina);
    var mes = pendentsVius().length - 1;
    $('pm-mes').hidden = !mes;
    posaText('pm-mes', mes ? 'I ' + mes + (mes === 1 ? ' permís més' : ' permisos més') + ' a la cua.' : '');
    tickPermis();
  }
  function tickPermis() {
    if (!permisActual || $('permis').hidden) return;
    var p = permisActual, queda = Math.max(0, (p.caduca - ara()) / 1000), total = (p.caduca - p.creat) / 1000;
    posaText('pm-compte', 'Torna al terminal en ' + fmtMinSeg(queda));
    $('permis').style.setProperty('--queda', String(Math.max(0, Math.min(1, queda / total))));
  }
  function decideix(decisio) {
    var p = permisActual;
    if (!p) return;
    E.decidits[p.id] = decisio;
    pintaPermis();
    api('api/claude/decisio', { id: p.id, decisio: decisio });
  }
  $('pm-permet').addEventListener('click', function () { decideix('permet'); });
  $('pm-denega').addEventListener('click', function () { decideix('denega'); });

  // ───────────────────────── Avisos ─────────────────────────
  var avisTimer = null, avisPagina = 4;
  function mostraAvis(a) {
    var el = $('avis');
    el.classList.toggle('espera', a.tipus === 'espera');
    $('avis-icona').innerHTML = '<use href="#i-' + (a.tipus === 'espera' ? 'avis' : 'comprova') + '"/>';
    posaText('avis-titol', a.titol || '');
    posaText('avis-text', a.text || '');
    $('avis-text').hidden = !a.text;
    avisPagina = a.pagina == null ? 4 : a.pagina;
    el.hidden = true; void el.offsetWidth; el.hidden = false;
    clearTimeout(avisTimer);
    avisTimer = setTimeout(function () { el.hidden = true; }, a.tipus === 'espera' ? 20000 : 10000);
  }
  $('avis').addEventListener('click', function () { $('avis').hidden = true; if (avisPagina >= 0) vesA(avisPagina, true); });

  function rebAvis(a) {
    if (a.tipus === 'permis') return; // es mostra amb la capa de permís
    if (E.pagina !== 4) { E.avisosNoVistos++; pintaAvisador(); }
    despertaNit();
    if (a.tipus === 'acabat') {
      vibra([70, 90, 70]);
      so('acabat');
      mostraAvis({ tipus: 'acabat', titol: 'Claude ha acabat · ' + a.projecte, text: a.text });
    } else if (a.tipus === 'espera') {
      vibra([200, 120, 200]);
      so('espera');
      mostraAvis({ tipus: 'espera', titol: 'Claude t’espera · ' + a.projecte, text: 'Mira l’ordinador: necessita la teva resposta.' });
    }
  }

  function vibra(patro) {
    if (!ajustos.vibra || !navigator.vibrate) return;
    try { navigator.vibrate(patro); } catch (e) {}
  }
  var audio = null;
  function so(tipus) {
    if (!ajustos.so) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      var notes = tipus === 'espera' ? [659.25, 523.25] : tipus === 'focus' ? [523.25, 659.25, 783.99] : [587.33, 880];
      notes.forEach(function (f, i) {
        var o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.17;
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.16, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
        o.connect(g); g.connect(audio.destination);
        o.start(t); o.stop(t + 1.2);
      });
    } catch (e) {}
  }

  // ───────────────────────── Mode nit ─────────────────────────
  var darrerToc = Date.now();
  function esNit() {
    var d = new Date(), m = d.getHours() * 60 + d.getMinutes();
    function min(s) { var p = String(s).split(':'); return Number(p[0]) * 60 + Number(p[1] || 0); }
    var a = min(ajustos.nitInici), b = min(ajustos.nitFi);
    return a <= b ? m >= a && m < b : m >= a || m < b;
  }
  function posaNit(si) {
    $('nit').hidden = !si;
    if (si) mouNit();
  }
  function mouNit() {
    // Es desplaça una mica cada minut perquè no quedi marcat a la pantalla.
    var u = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--u')) || 4;
    $('nit').style.setProperty('--nx', ((Math.random() * 2 - 1) * u * 6).toFixed(1) + 'px');
    $('nit').style.setProperty('--ny', ((Math.random() * 2 - 1) * u * 6).toFixed(1) + 'px');
  }
  function comprovaNit() {
    if (!$('nit').hidden) { mouNit(); return; }
    var lliure = $('permis').hidden && $('ajustos').hidden && $('clau').hidden;
    if (ajustos.nitAuto && esNit() && lliure && Date.now() - darrerToc > 90e3 && E.mode !== 'demo') posaNit(true);
  }
  function despertaNit() { if (!$('nit').hidden) { posaNit(false); darrerToc = Date.now(); } }
  $('b-nit').addEventListener('click', function () { posaNit(true); });
  $('nit').addEventListener('click', function () { posaNit(false); darrerToc = Date.now(); });

  // Si no es toca res en 3 minuts, torna a la pàgina d'inici.
  // Petit desplaçament de tot el panell cada 2 minuts, contra les marques a la pantalla.
  setInterval(function () {
    var lliure = $('permis').hidden && $('ajustos').hidden;
    if (E.pagina !== 0 && lliure && Date.now() - darrerToc > 180e3 && !(E.pagina === 3 && F.corrent)) vesA(0, true);
    if (!E.marc) {
      $('app').style.setProperty('--dx', (Math.round(Math.random() * 4) - 2) + 'px');
      $('app').style.setProperty('--dy', (Math.round(Math.random() * 4) - 2) + 'px');
    }
  }, 120e3);

  // ───────────────────────── Pantalla encesa i completa ─────────────────────────
  var bloqueig = null;
  function mantenEncesa() {
    if (!('wakeLock' in navigator) || bloqueig || document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').then(function (b) {
      bloqueig = b;
      b.addEventListener('release', function () { bloqueig = null; });
    }).catch(function () {});
  }
  function pantallaCompleta() {
    var el = document.documentElement;
    if (document.fullscreenElement || !el.requestFullscreen) return;
    el.requestFullscreen({ navigationUI: 'hide' }).then(function () {
      if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(function () {});
    }).catch(function () {});
  }
  var primerToc = true;
  document.addEventListener('pointerdown', function () {
    darrerToc = Date.now();
    mantenEncesa();
    if (primerToc) {
      primerToc = false;
      if (!E.marc && E.mode === 'viu' && matchMedia('(pointer: coarse)').matches) pantallaCompleta();
      // Els navegadors només deixen sonar àudio després d'un toc: es prepara aquí.
      if (ajustos.so) { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch (e) {} }
    }
  }, { passive: true, capture: true });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') { mantenEncesa(); demanaProcessos(); }
  });

  // ───────────────────────── Ajustos ─────────────────────────
  function obreAjustos() {
    var c = $('a-connexio');
    if (E.mode === 'demo') {
      c.innerHTML = 'Mode demostració: tot són <b>dades d’exemple</b>. Per veure el teu ordinador, engega Guaita i escaneja el codi QR que surt a la finestra.';
      $('a-oblida').hidden = true;
    } else {
      c.innerHTML = (E.connectat ? 'Connectat a <b>' : 'Sense connexió amb <b>') + esc(E.nom) + '</b> · ' + esc(location.host);
      $('a-oblida').hidden = false;
    }
    $('a-pantalla').innerHTML = bloqueig
      ? 'La pantalla es manté encesa mentre Guaita és obert.'
      : 'Aquest navegador no pot mantenir la pantalla encesa per si sol. A les opcions de desenvolupador d’Android, activa la que manté la pantalla encesa mentre carrega (en anglès, <b>Stay awake</b>), o connecta’l per cable USB com explica el README.';
    $('a-vibra').setAttribute('aria-checked', String(ajustos.vibra));
    $('a-so').setAttribute('aria-checked', String(ajustos.so));
    $('a-nit-auto').setAttribute('aria-checked', String(ajustos.nitAuto));
    $('a-nit-inici').value = ajustos.nitInici;
    $('a-nit-fi').value = ajustos.nitFi;
    $('a-f-treball').value = ajustos.fTreball;
    $('a-f-descans').value = ajustos.fDescans;
    $('a-f-llarg').value = ajustos.fLlarg;
    $('a-quant').innerHTML = 'Versió ' + esc(E.versio || '1.0.0') + '. Vigila <b>' + esc(E.nom || 'l’ordinador') + '</b>' + (E.fitxa.so ? ' (' + esc(E.fitxa.so) + ')' : '') + '. Les dades no surten mai de la xarxa de casa.';
    $('ajustos').hidden = false;
  }
  $('b-ajustos').addEventListener('click', obreAjustos);
  $('ajustos-tanca').addEventListener('click', function () { $('ajustos').hidden = true; });
  function commutador(id, clau) {
    $(id).addEventListener('click', function () {
      ajustos[clau] = !ajustos[clau];
      this.setAttribute('aria-checked', String(ajustos[clau]));
      desaAjustos();
      if (clau === 'so' && ajustos.so) so('acabat');
      if (clau === 'vibra' && ajustos.vibra) vibra(60);
    });
  }
  commutador('a-vibra', 'vibra');
  commutador('a-so', 'so');
  commutador('a-nit-auto', 'nitAuto');
  [['a-nit-inici', 'nitInici'], ['a-nit-fi', 'nitFi']].forEach(function (x) {
    $(x[0]).addEventListener('change', function () { if (this.value) { ajustos[x[1]] = this.value; desaAjustos(); } });
  });
  [['a-f-treball', 'fTreball', 25], ['a-f-descans', 'fDescans', 5], ['a-f-llarg', 'fLlarg', 15]].forEach(function (x) {
    $(x[0]).addEventListener('change', function () {
      var v = Math.max(1, Math.min(120, Math.round(Number(this.value) || x[2])));
      this.value = v; ajustos[x[1]] = v; desaAjustos();
      if (!F.corrent) { F.restant = null; desaF(); pintaFocus(); }
    });
  });
  $('a-completa').addEventListener('click', pantallaCompleta);
  $('a-prova').addEventListener('click', function () {
    $('ajustos').hidden = true;
    rebAvis({ tipus: 'acabat', projecte: 'prova', text: 'Així t’avisarà quan Claude acabi una tasca.' });
  });
  $('a-oblida').addEventListener('click', function () {
    LS.treu('clau');
    $('ajustos').hidden = true;
    mostraClau('');
  });

  // ───────────────────────── Connexió ─────────────────────────
  function api(ruta, cos) {
    if (E.mode === 'demo') return Promise.resolve(demoApi(ruta, cos));
    return fetch(ruta, {
      method: cos ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', 'X-Guaita-Clau': E.clau || '' },
      body: cos ? JSON.stringify(cos) : undefined,
    }).then(function (r) { return r.json().catch(function () { return null; }); }).catch(function () { return null; });
  }

  function carrega(d) {
    E.versio = d.versio || E.versio;
    E.nom = d.nom || E.nom;
    if (d.sistema) {
      E.fitxa = d.sistema.fitxa || E.fitxa;
      if (d.sistema.historia) E.hist = d.sistema.historia;
      ['cpu', 'nuclis', 'ram', 'gpu', 'xarxa', 'disc', 'bateria', 'temperatura', 'actiu'].forEach(function (k) { E.ara[k] = d.sistema[k]; });
      if (d.sistema.t) E.offset = d.sistema.t - Date.now();
    }
    E.musica = d.musica || null;
    E.temps = d.temps || null;
    if (d.claude) E.claude = d.claude;
    E.dreceres = d.dreceres || [];
    E.tasques = d.tasques || [];
    E.focus = d.focus || {};
    posaText('peu-nom', E.nom);
    pintaTot();
  }
  function pintaTot() {
    pintaLectures(); pintaSistema(); pintaMusica(); pintaTemps(); pintaDreceres();
    pintaFocus(); pintaPalets(); pintaTasques(); pintaClaude();
  }
  function rebSistema(d) {
    E.darrerBatec = Date.now();
    if (!E.connectat) posaConnectat(true);
    E.offset = d.t - Date.now();
    for (var k in d) E.ara[k] = d[k];
    var h = E.hist;
    function afegeix(k, v) { h[k].push(v == null ? null : v); if (h[k].length > HIST) h[k].shift(); }
    afegeix('cpu', d.cpu); afegeix('ram', d.ram && d.ram.percent); afegeix('gpu', d.gpu);
    afegeix('baixada', d.xarxa && d.xarxa.baixada); afegeix('pujada', d.xarxa && d.xarxa.pujada);
    if (E.pagina === 0) pintaLectures();
    if (E.pagina === 1) pintaSistema();
  }
  function posaConnectat(si) {
    E.connectat = si;
    $('punt').className = 'punt ' + (si ? 'viu' : 'caigut');
    $('desconnectat').hidden = si || E.mode !== 'viu';
  }

  var flux = null;
  function obreFlux() {
    if (flux) flux.close();
    flux = new EventSource('api/flux?clau=' + encodeURIComponent(E.clau));
    flux.addEventListener('hola', function (ev) { carrega(JSON.parse(ev.data)); E.darrerBatec = Date.now(); posaConnectat(true); });
    flux.addEventListener('sistema', function (ev) { rebSistema(JSON.parse(ev.data)); });
    flux.addEventListener('musica', function (ev) { E.musica = JSON.parse(ev.data); pintaMusica(); });
    flux.addEventListener('temps', function (ev) { E.temps = JSON.parse(ev.data); pintaTemps(); });
    flux.addEventListener('claude', function (ev) { E.claude = JSON.parse(ev.data); pintaClaude(); });
    flux.addEventListener('avis', function (ev) { rebAvis(JSON.parse(ev.data)); });
    flux.addEventListener('tasques', function (ev) { E.tasques = JSON.parse(ev.data); pintaTasques(); });
    flux.addEventListener('focus', function (ev) { E.focus = JSON.parse(ev.data); pintaPalets(); });
    flux.onerror = function () {
      posaConnectat(false);
      if (flux.readyState === 2) {
        // El servidor ha tancat la porta: o s'ha reiniciat, o la clau ja no val.
        flux.close();
        setTimeout(comprovaClau, 2500);
      }
    };
  }
  function comprovaClau() {
    fetch('api/estat', { headers: { 'X-Guaita-Clau': E.clau || '' } }).then(function (r) {
      if (r.status === 401) mostraClau('Aquesta clau ja no serveix. Escriu la que surt ara a l’ordinador.');
      else obreFlux();
    }).catch(function () { setTimeout(comprovaClau, 3000); });
  }

  function mostraClau(error) {
    E.mode = 'clau';
    $('clau').hidden = false;
    $('clau-error').textContent = error || '';
    setTimeout(function () { $('clau-input').focus(); }, 50);
  }
  $('clau-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var c = $('clau-input').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (c.length < 8) { $('clau-error').textContent = 'La clau té 8 lletres i números, com ara K7QM-4XHP.'; return; }
    c = c.slice(0, 4) + '-' + c.slice(4, 8);
    fetch('api/estat', { headers: { 'X-Guaita-Clau': c } }).then(function (r) {
      if (r.status === 429) { $('clau-error').textContent = 'Massa intents seguits. Espera deu minuts i torna-hi.'; return; }
      if (r.status === 401) { $('clau-error').textContent = 'No és aquesta. Mira-la bé a la finestra de Guaita de l’ordinador.'; return; }
      return r.json().then(function (d) {
        LS.set('clau', c);
        E.clau = c; E.mode = 'viu';
        $('clau').hidden = true;
        carrega(d);
        obreFlux();
      });
    }).catch(function () { $('clau-error').textContent = 'No trobo l’ordinador. Comprova que Guaita està engegat i que el mòbil és a la mateixa wifi.'; });
  });

  function arrenca() {
    var params = new URLSearchParams(location.search);
    var clau = params.get('clau');
    if (clau) {
      LS.set('clau', clau);
      try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) {}
    }
    clau = clau || LS.get('clau', null);
    E.pagina = -1;
    marcaPagina(0);
    rellotge();
    if (params.has('demo') || location.protocol === 'file:') return iniciaDemo();
    if (!clau) {
      // Sense clau: primer es mira si darrere hi ha un servidor de Guaita.
      fetch('api/hola').then(function (r) { return r.json(); }).then(function (d) {
        if (d && d.guaita) mostraClau(''); else iniciaDemo();
      }).catch(iniciaDemo);
      return;
    }
    fetch('api/estat', { headers: { 'X-Guaita-Clau': clau } }).then(function (r) {
      var tipus = r.headers.get('content-type') || '';
      if (tipus.indexOf('application/json') < 0) return iniciaDemo(); // no és un servidor de Guaita
      if (r.status === 401 || r.status === 429) return mostraClau(clau ? 'Aquesta clau ja no serveix. Escriu la que surt ara a l’ordinador.' : '');
      if (!r.ok) return iniciaDemo();
      return r.json().then(function (d) {
        E.clau = clau; E.mode = 'viu';
        carrega(d);
        obreFlux();
      });
    }).catch(iniciaDemo);
  }

  // ───────────────────────── Demostració ─────────────────────────
  // Quan no hi ha cap ordinador al darrere (per exemple, en obrir la pàgina com a
  // vista prèvia), el panell s'omple amb dades d'exemple que es mouen soles.
  var D = null;
  function iniciaDemo() {
    E.mode = 'demo';
    var ample = innerWidth >= 980 && innerHeight >= 560 && !matchMedia('(pointer: coarse)').matches;
    if (ample) {
      E.marc = true;
      document.body.classList.add('amb-marc');
      $('marc').appendChild($('app'));
    }
    var xip = document.createElement('button');
    xip.className = 'demo-xip';
    xip.textContent = 'Demo';
    xip.setAttribute('aria-label', 'Prova un avís de demostració');
    $('peu-nom').parentNode.appendChild(xip);
    var seq = ['acabat', 'permis', 'focus', 'nit'], si = 0;
    xip.addEventListener('click', function () { simula(seq[si++ % seq.length]); });
    [].forEach.call(document.querySelectorAll('[data-demo]'), function (b) {
      b.addEventListener('click', function () { simula(b.dataset.demo); });
    });

    var t = Date.now();
    function camina(n, v, min, max, salt) { var a = []; for (var i = 0; i < n; i++) { v = Math.max(min, Math.min(max, v + (Math.random() - .5) * salt)); a.push(Math.round(v * 10) / 10); } return a; }
    D = { cpu: 22, ram: 41, gpu: 9, baixada: 380000, pujada: 42000 };
    var hist = {
      cpu: camina(HIST, 20, 6, 48, 9), ram: camina(HIST, 40, 38, 44, 1), gpu: camina(HIST, 8, 2, 30, 6),
      baixada: camina(HIST, 300000, 20000, 2400000, 500000), pujada: camina(HIST, 40000, 5000, 200000, 30000),
    };
    var nuclis = [];
    for (var ni = 0; ni < 20; ni++) nuclis.push(Math.round(5 + Math.random() * 45));
    carrega({
      versio: '1.0.0', nom: 'Torre',
      sistema: {
        t: t, fitxa: { ordinador: 'TORRE', so: 'Windows', processador: 'Intel Core i7-12700', nuclis: 20, memoria: 32 * GB },
        historia: hist, cpu: hist.cpu[HIST - 1], nuclis: nuclis,
        ram: { usat: 13.1 * GB, total: 32 * GB, percent: 41 }, gpu: 9,
        xarxa: { baixada: 412000, pujada: 38000 }, disc: { usat: 611 * GB, total: 931 * GB, percent: 66 },
        bateria: null, temperatura: 51, actiu: 3 * 3600 + 12 * 60,
      },
      musica: { app: 'Spotify', titol: 'Boira baixa a la plana', artista: 'Els Guaites del Montseny', estat: 'sona', posicio: 72, durada: 214, actualitzat: t },
      temps: { lloc: 'Campdevànol', temperatura: 3, text: 'Serè', icona: 'sol', maxima: 11, minima: -2 },
      claude: {
        remot: true, enllacat: true, pendents: [],
        sessions: [
          { id: 'a', projecte: 'jefe', estat: 'treballant', fent: 'Editant finances.html', encarrec: 'Afegeix la gràfica mensual al mòdul de Finances', darrer: t - 8000 },
          { id: 'b', projecte: 'guaita', estat: 'acabada', fent: '', encarrec: 'Fes que el mòbil vibri quan acabis', darrer: t - 4 * 60e3 },
        ],
        registre: [
          { t: t - 4 * 60e3, tipus: 'acabat', projecte: 'guaita', text: 'Fet: el mòbil vibra quan acabo una tasca o necessito permís.' },
          { t: t - 11 * 60e3, tipus: 'decisio', projecte: 'jefe', text: 'Permès des del mòbil' },
          { t: t - 11 * 60e3 - 20e3, tipus: 'permis', projecte: 'jefe', text: 'Executar una ordre: npm.cmd run comprova' },
          { t: t - 38 * 60e3, tipus: 'inici', projecte: 'jefe', text: 'Sessió nova' },
        ],
      },
      dreceres: [
        { id: 'terminal', nom: 'Terminal', icona: 'terminal' }, { id: 'explorador', nom: 'Explorador', icona: 'carpeta' },
        { id: 'vscode', nom: 'VS Code', icona: 'codi' }, { id: 'spotify', nom: 'Spotify', icona: 'musica' },
        { id: 'gmail', nom: 'Gmail', icona: 'correu' }, { id: 'classroom', nom: 'Classroom', icona: 'aula' },
        { id: 'drive', nom: 'Drive', icona: 'carpeta-nuvol' }, { id: 'bloquejar', nom: 'Bloqueja', icona: 'cadenat' },
        { id: 'silenci', nom: 'Silenci', icona: 'silenci' }, { id: 'volum-avall', nom: 'Volum −', icona: 'volum-avall' },
        { id: 'volum-amunt', nom: 'Volum +', icona: 'volum-amunt' }, { id: 'apagar-pantalla', nom: 'Apaga la pantalla', icona: 'pantalla' },
      ],
      tasques: [
        { id: 't1', text: 'Corregir els dictats de 2n', feta: false },
        { id: 't2', text: 'Preparar la sortida al Puigsacalm', feta: false },
        { id: 't3', text: 'Revisar el mòdul de Finances de JEFE', feta: true },
      ],
      focus: (function () { var f = {}; f[avui()] = 3; return f; })(),
    });
    E.connectat = true;
    $('punt').className = 'punt viu';
    mida();

    setInterval(function () {
      D.cpu = Math.max(4, Math.min(96, D.cpu + (Math.random() - .5) * 10));
      D.gpu = Math.max(1, Math.min(60, D.gpu + (Math.random() - .5) * 6));
      D.baixada = Math.max(15000, Math.min(3200000, D.baixada + (Math.random() - .5) * 600000));
      D.pujada = Math.max(4000, Math.min(250000, D.pujada + (Math.random() - .5) * 40000));
      D.ram = Math.max(38, Math.min(46, D.ram + (Math.random() - .5) * .8));
      rebSistema({
        t: Date.now(), cpu: Math.round(D.cpu * 10) / 10,
        nuclis: E.ara.nuclis.map(function (v) { return Math.max(0, Math.min(100, Math.round(v + (Math.random() - .5) * 30))); }),
        ram: { usat: D.ram / 100 * 32 * GB, total: 32 * GB, percent: Math.round(D.ram * 10) / 10 },
        gpu: Math.round(D.gpu), xarxa: { baixada: D.baixada, pujada: D.pujada },
        disc: E.ara.disc, temperatura: 50 + Math.round(D.cpu / 12), actiu: E.ara.actiu + 1, bateria: null,
      });
    }, 1000);
  }

  var DEMO_PROCESSOS = [
    { nom: 'chrome', cpu: 14.2, memoria: 2.9 * GB, pids: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24] },
    { nom: 'Code', cpu: 6.8, memoria: 1.4 * GB, pids: [30, 31, 32, 33, 34, 35, 36, 37, 38] },
    { nom: 'claude', cpu: 4.1, memoria: .41 * GB, pids: [40] },
    { nom: 'Spotify', cpu: 2.3, memoria: .52 * GB, pids: [50, 51, 52, 53, 54] },
    { nom: 'node', cpu: 1.2, memoria: .18 * GB, pids: [60, 61] },
    { nom: 'BambuStudio', cpu: .8, memoria: .73 * GB, pids: [70] },
    { nom: 'explorer', cpu: .4, memoria: .22 * GB, pids: [80], protegit: true },
    { nom: 'Teams', cpu: .2, memoria: .61 * GB, pids: [90, 91, 92, 93] },
  ];
  function demoApi(ruta, cos) {
    if (ruta === 'api/processos') {
      return { processos: DEMO_PROCESSOS.map(function (p) { return Object.assign({}, p, { cpu: Math.max(0, p.cpu + (Math.random() - .5) * p.cpu * .6) }); }) };
    }
    if (ruta === 'api/processos/tanca') {
      DEMO_PROCESSOS = DEMO_PROCESSOS.filter(function (p) { return p.nom !== cos.nom; });
      return { tancats: cos.pids.length };
    }
    if (ruta === 'api/musica' && E.musica) {
      if (cos.ordre !== 'play') {
        E.musica = { app: 'Spotify', titol: cos.ordre === 'seguent' ? 'Matinada al Matagalls' : 'Boira baixa a la plana', artista: 'Els Guaites del Montseny', estat: 'sona', posicio: 0, durada: 198, actualitzat: ara() };
        pintaMusica();
      }
      return { ok: true };
    }
    if (ruta === 'api/drecera') return { ok: true };
    if (ruta === 'api/claude/remot') return { remot: cos.remot };
    if (ruta === 'api/claude/decisio') {
      E.claude.pendents = E.claude.pendents.filter(function (p) { return p.id !== cos.id; });
      E.claude.registre.unshift({ t: ara(), tipus: 'decisio', projecte: 'jefe', text: cos.decisio === 'permet' ? 'Permès des del mòbil' : 'Denegat des del mòbil' });
      E.claude.sessions[0].estat = cos.decisio === 'permet' ? 'treballant' : 'acabada';
      E.claude.sessions[0].fent = cos.decisio === 'permet' ? 'Executant npm test' : '';
      pintaClaude();
      return { ok: true };
    }
    if (ruta === 'api/tasques') {
      if (cos.accio === 'afegeix') E.tasques = E.tasques.filter(function (t) { return t.id.indexOf('tmp') !== 0; }).concat([{ id: 'd' + Date.now(), text: cos.text, feta: false }]);
      return { tasques: E.tasques };
    }
    return { ok: true };
  }
  function simula(que) {
    var t = ara();
    if (que === 'acabat') {
      var s = E.claude.sessions[1];
      s.estat = 'acabada'; s.darrer = t;
      E.claude.registre.unshift({ t: t, tipus: 'acabat', projecte: s.projecte, text: 'He afegit el mode nit i ara el rellotge es mou sol perquè no quedi marcat.' });
      pintaClaude();
      rebAvis({ tipus: 'acabat', projecte: s.projecte, text: 'He afegit el mode nit i ara el rellotge es mou sol perquè no quedi marcat.' });
    } else if (que === 'permis') {
      var id = 'p' + t;
      E.claude.sessions[0].estat = 'espera';
      E.claude.sessions[0].fent = 'Esperant el teu permís';
      E.claude.pendents = [{ id: id, sessio: 'a', projecte: 'jefe', eina: 'Bash', accio: 'Executar una ordre', detall: 'npm.cmd test -- --grep "finances"', creat: t, caduca: t + 300e3 }];
      E.claude.registre.unshift({ t: t, tipus: 'permis', projecte: 'jefe', text: 'Executar una ordre: npm.cmd test' });
      pintaClaude();
    } else if (que === 'focus') {
      F.mode = 'treball'; F.corrent = true; F.final = Date.now() + 3200; F.restant = null;
      vesA(3, true);
      pintaFocus();
    } else if (que === 'nit') {
      posaNit($('nit').hidden);
    }
  }

  // ───────────────────────── Engega ─────────────────────────
  addEventListener('resize', function () { clearTimeout(mida._t); mida._t = setTimeout(mida, 80); });
  mida();
  pintaFocus();
  arrenca();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(mida);
})();
