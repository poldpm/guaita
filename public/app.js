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
    tauler: { pagines: [] }, tasques: [], focus: {}, pagina: 0, marc: false,
    agenda: { configurada: false, esdeveniments: [], errors: [] }, dictat: false,
    projectes: { projectes: [], grups: [], github: [], sincronitzant: false, darrera: null, error: null },
    decidits: {}, vistPermis: {}, avisosNoVistos: 0,
  };

  var ajustos = Object.assign({
    vibra: true, so: false, nitAuto: true, nitInici: '23:00', nitFi: '07:00',
    fTreball: 25, fDescans: 5, fLlarg: 15, dictatRetorn: false, envia: true,
  }, LS.get('ajustos', {}));
  ajustos.regles = Object.assign({ agenda: true, mati: true, cpu: true, musica: false }, ajustos.regles || {});
  function desaAjustos() { LS.set('ajustos', ajustos); }
  // Des que la tauleta fa de botonera, la pàgina no ha de canviar sola mentre hi busques un botó:
  // només ho fa si Claude t'espera. La resta es pot tornar a activar als Ajustos.
  if (!ajustos.botonera) {
    ajustos.botonera = true;
    ajustos.regles.agenda = ajustos.regles.mati = ajustos.regles.cpu = false;
    desaAjustos();
  }

  // Les pàgines que es veuen, en l'ordre d'index.html: P.dia és la seva posició, o undefined si
  // s'ha amagat als Ajustos. L'inici i els botons hi són sempre.
  var P = {};
  var AMAGABLES = [['dia', 'Dia'], ['projectes', 'Projectes'], ['claude', 'Claude'], ['sistema', 'Sistema'], ['focus', 'Focus']];
  function calculaPagines() {
    var amagades = ajustos.amagades || [], n = 0;
    P = {};
    [].forEach.call(document.querySelectorAll('.pagina'), function (s) {
      var nom = s.dataset.nom, amagada = amagades.indexOf(nom) >= 0;
      s.hidden = amagada;
      document.querySelector('.pestanya[data-p="' + nom + '"]').hidden = amagada;
      if (!amagada) P[nom] = n++;
    });
  }
  calculaPagines();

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
    var h = Math.round(m / 60);
    if (h < 36) return 'fa ' + h + ' h';
    var d = Math.round(h / 24);
    return d === 1 ? 'ahir' : 'fa ' + d + ' dies';
  }
  function fmtHora(t) { var d = new Date(t - E.offset); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function avui() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function icona(nom, ple) { return '<svg class="ic' + (ple ? ' ple' : '') + '"><use href="#i-' + nom + '"/></svg>'; }
  function posaText(id, t) { var el = $(id); if (el && el.textContent !== t) el.textContent = t; }


  // ───────────────────────── Diagnòstic ─────────────────────────
  // Un registre curt del que passa en aquest mòbil o tauleta (navegador, mida, errors, si la
  // pantalla s'amaga…). Es veu a Ajustos i arriba a la finestra de Guaita de l'ordinador:
  // així es pot saber què ha passat sense eines de programador.
  var diag = [], diagEnviats = 0;
  function horaCurta() { var d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); }
  function apunta(text, important) {
    diag.push({ t: horaCurta(), text: String(text).slice(0, 300), important: !!important });
    if (diag.length > 60) { diag.shift(); diagEnviats = Math.max(0, diagEnviats - 1); }
    enviaDiag();
    if (!$('ajustos').hidden) pintaDiag();
  }
  function enviaDiag() {
    if (E.mode !== 'viu' || !E.clau) return;
    var nous = diag.slice(diagEnviats);
    if (!nous.length) return;
    diagEnviats = diag.length;
    try {
      fetch('api/diagnostic', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Guaita-Clau': E.clau }, body: JSON.stringify({ linies: nous }) }).catch(function () {});
    } catch (e) {}
  }
  function pintaDiag() {
    var el = $('a-diag');
    if (el) el.textContent = diag.slice(-18).map(function (d) { return d.t + '  ' + d.text; }).join('\n') || 'Res a dir, de moment.';
  }
  function descriuNavegador() {
    var ua = navigator.userAgent, parts = [];
    var and = ua.match(/Android ([\d.]+)(?:;\s*([^;)]+))?/), ios = ua.match(/(iPad|iPhone).*OS ([\d_]+)/);
    if (and) parts.push('Android ' + and[1] + (and[2] && !/^(K|wv)$/.test(and[2].trim()) ? ' · ' + and[2].trim() : ''));
    else if (ios) parts.push(ios[1] + ' iOS ' + ios[2].replace(/_/g, '.'));
    else parts.push(/Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Sistema desconegut');
    var nav = ua.match(/SamsungBrowser\/[\d.]+|EdgA?\/[\d.]+|Firefox\/[\d.]+|OPR\/[\d.]+|Chrome\/[\d.]+|Version\/[\d.]+.*Safari/);
    parts.push(nav ? nav[0].replace(/\.\d+\.\d+$/, '').replace('/', ' ') : 'navegador desconegut');
    if (/; wv\)/.test(ua)) parts.push('dins d’una app (WebView)');
    return parts.join(' · ');
  }
  window.addEventListener('error', function (ev) {
    apunta('Error: ' + (ev.message || 'desconegut') + (ev.filename ? ' (' + String(ev.filename).split('/').pop() + ':' + ev.lineno + ')' : ''), true);
  });
  window.addEventListener('unhandledrejection', function (ev) { apunta('Error: ' + (ev.reason && ev.reason.message || ev.reason), true); });
  document.addEventListener('visibilitychange', function () {
    apunta(document.visibilityState === 'visible' ? 'La pàgina torna a ser visible' : 'La pàgina s’ha amagat (pantalla apagada, una altra app o una altra pestanya)', true);
  });
  window.addEventListener('pagehide', function () {
    diag.push({ t: horaCurta(), text: 'El navegador tanca o deixa la pàgina', important: true });
    // En tancar, un fetch normal pot no arribar: sendBeacon sí (la clau va a l'adreça).
    if (E.mode === 'viu' && E.clau && navigator.sendBeacon) {
      try { navigator.sendBeacon('api/diagnostic?clau=' + encodeURIComponent(E.clau), new Blob([JSON.stringify({ linies: diag.slice(diagEnviats) })], { type: 'text/plain' })); diagEnviats = diag.length; } catch (e) {}
    }
  });
  document.addEventListener('fullscreenchange', function () { apunta('Pantalla completa: ' + (document.fullscreenElement ? 'sí' : 'no')); });
  // Si el rellotge es queda aturat una estona, el navegador ha congelat la pàgina (estalvi d'energia).
  (function () {
    var darrer = Date.now();
    setInterval(function () {
      var ara_ = Date.now(), pausa = ara_ - darrer - 5000;
      if (pausa > 8000 && document.visibilityState === 'visible') apunta('El navegador ha aturat el panell ' + Math.round(pausa / 1000) + ' s', true);
      darrer = ara_;
    }, 5000);
  })();
  apunta('Inici · ' + descriuNavegador() + ' · ' + innerWidth + '×' + innerHeight + ' · densitat ' + (window.devicePixelRatio || 1) + ' · connexió ' + (window.isSecureContext ? 'segura' : 'no segura'), true);


  // ───────────────────────── Navegadors antics ─────────────────────────
  // Els mòbils vells sovint porten navegadors vells (la tauleta d'en Pol tenia Chrome 68, del
  // 2018). Aquí es supleix el que els falta: l'encaix de les pàgines en lliscar i els espais
  // entre elements en files flexibles. I s'avisa perquè s'actualitzi el navegador.
  function versioNavegador() {
    var ua = navigator.userAgent, m;
    if ((m = ua.match(/SamsungBrowser\/(\d+)/))) return { nom: 'Samsung Internet', v: +m[1], antic: +m[1] < 14 };
    if ((m = ua.match(/Chrome\/(\d+)/))) return { nom: 'Chrome', v: +m[1], antic: +m[1] < 87 };
    return { nom: '', v: 0, antic: !(window.CSS && CSS.supports && CSS.supports('inset', '0')) };
  }
  function suportaGapFlex() {
    var d = document.createElement('div');
    d.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden';
    d.appendChild(document.createElement('div')); d.appendChild(document.createElement('div'));
    document.body.appendChild(d);
    var ok = d.scrollHeight === 1;
    d.parentNode.removeChild(d);
    return ok;
  }
  function divideix(v) { // «calc(a) calc(b)» → ['calc(a)', 'calc(b)'], respectant els parèntesis
    var parts = [], nivell = 0, act = '';
    for (var i = 0; i < v.length; i++) {
      var c = v[i];
      if (c === '(') nivell++; else if (c === ')') nivell--;
      if (c === ' ' && nivell === 0) { if (act) parts.push(act); act = ''; } else act += c;
    }
    if (act) parts.push(act);
    return parts;
  }
  function emulaGapFlex() {
    var full = null;
    [].forEach.call(document.styleSheets, function (s) { if (/app\.css/.test(s.href || '')) full = s; });
    if (!full) return 0;
    var noves = [];
    [].forEach.call(full.cssRules, function (r) {
      if (!r.style || !r.selectorText || !/flex/.test(r.style.display)) return;
      var gap = r.style.getPropertyValue('gap') || '';
      var fila = r.style.getPropertyValue('row-gap'), col = r.style.getPropertyValue('column-gap');
      var parts = divideix(gap.trim());
      fila = fila || parts[0]; col = col || parts[1] || parts[0];
      var columna = /column/.test(r.style.flexDirection);
      var valor = columna ? fila : col;
      if (!valor || valor === 'normal' || valor === '0px') return;
      var sels = r.selectorText.split(',').map(function (x) { return x.trim() + ' > * + *'; }).join(', ');
      noves.push(sels + ' { margin-' + (columna ? 'top' : 'left') + ': ' + valor + '; }');
    });
    noves.forEach(function (n) { try { full.insertRule(n, full.cssRules.length); } catch (e) {} });
    return noves.length;
  }
  function encaixaPagines() {
    // Sense «scroll-snap», el lliscament es pot quedar a mitges: en deixar-lo anar, s'acaba d'encaixar.
    var p = $('pagines'), tocant = false, t = null;
    function programa() {
      clearTimeout(t);
      t = setTimeout(function () {
        if (tocant) return;
        var w = p.clientWidth || 1, i = Math.round(p.scrollLeft / w);
        if (Math.abs(p.scrollLeft - i * w) > 2) p.scrollTo({ left: i * w, behavior: 'smooth' });
      }, 120);
    }
    p.addEventListener('touchstart', function () { tocant = true; clearTimeout(t); }, { passive: true });
    p.addEventListener('touchend', function () { tocant = false; programa(); }, { passive: true });
    p.addEventListener('scroll', programa, { passive: true });
  }
  (function () {
    var nav = versioNavegador(), sup = window.CSS && CSS.supports;
    var forca = /[?&]antic\b/.test(location.search); // per provar-ho en un navegador modern
    if (forca) nav = { nom: 'Chrome', v: 68, antic: true };
    var arreglat = [];
    if (forca || !suportaGapFlex()) arreglat.push('espais (' + emulaGapFlex() + ' regles)');
    if (forca || !(sup && CSS.supports('scroll-snap-type', 'x mandatory'))) { encaixaPagines(); arreglat.push('encaix de pàgines'); }
    if (arreglat.length) apunta('Navegador antic (' + nav.nom + ' ' + nav.v + '): supleixo ' + arreglat.join(' i '), true);
    if (nav.antic) {
      var avisat = 0;
      try { avisat = +localStorage.getItem('guaita.avisAntic') || 0; } catch (e) {}
      if (Date.now() - avisat > 7 * 864e5) {
        $('antic-text').innerHTML = nav.nom === 'Samsung Internet'
          ? 'Aquest navegador (<b>Samsung Internet ' + nav.v + '</b>) és massa antic i Guaita no s’hi veu bé. Obre Guaita amb <b>Chrome</b>, actualitzat des de Play Store.'
          : 'Aquest <b>' + (nav.nom || 'navegador') + ' ' + (nav.v || '') + '</b> és antic i Guaita no s’hi veu del tot bé. Actualitza’l des de <b>Play Store</b> (busca «Chrome» i prem Actualitza).';
        $('antic').hidden = false;
      }
    }
  })();
  $('antic-dacord').addEventListener('click', function () {
    $('antic').hidden = true;
    try { localStorage.setItem('guaita.avisAntic', String(Date.now())); } catch (e) {}
  });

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
    // A les tauletes (menys allargades que un mòbil) sobra alçada: el rellotge i les
    // gràfiques fan servir --uc, que creix amb l'alçada fins a un 30 % més.
    var uc = Math.min(h > w * 0.9 ? h / 146 : h / 100, u * 1.3);
    var arrel = document.documentElement.style;
    arrel.setProperty('--u', u.toFixed(3) + 'px');
    arrel.setProperty('--ue', Math.max(u, 3.5).toFixed(3) + 'px');
    arrel.setProperty('--uc', Math.max(u, uc).toFixed(3) + 'px');
    // La barra de baix no ha de créixer tant: a les tauletes es menjava el nom de l'ordinador.
    document.querySelector('.peu').style.setProperty('--u', Math.min(u, 4.4).toFixed(3) + 'px');
    var p = $('pagines');
    var midaText = innerWidth + '×' + innerHeight;
    if (mida._darrera && mida._darrera !== midaText) apunta('Nova mida de pantalla: ' + midaText);
    mida._darrera = midaText;
    p.scrollLeft = E.pagina * p.clientWidth;
    pintaCarenaDia();
    if (E.pagina === P.focus) pintaFocus();
    if (E.pagina === P.sistema) pintaSistema();
    if (E.pagina === P.dia) pintaDia();
  }

  // ───────────────────────── Pàgines ─────────────────────────
  var pestanyes = [].slice.call(document.querySelectorAll('.pestanya'));
  var desti = null;
  function vesA(i, suau) {
    if (i == null) return; // una pàgina amagada
    var p = $('pagines');
    desti = suau && !reduit ? i : null;
    p.scrollTo({ left: i * p.clientWidth, behavior: suau && !reduit ? 'smooth' : 'auto' });
    marcaPagina(i);
  }
  function marcaPagina(i) {
    if (i === E.pagina) return;
    E.pagina = i;
    pestanyes.forEach(function (b) {
      var es = P[b.dataset.p] === i;
      b.setAttribute('aria-selected', String(es));
      if (es) apunta('Pàgina: ' + b.textContent);
    });
    if (i === P.dia) pintaDia();
    if (i === P.focus) pintaFocus();
    if (i === P.projectes) pintaProjectes();
    if (i === P.sistema) { pintaSistema(); demanaProcessos(); }
    if (i === P.claude) { E.avisosNoVistos = 0; pintaAvisador(); }
    LS.set('pagina', i);
  }
  $('pagines').addEventListener('scroll', function () {
    var p = this;
    if (p._raf) return;
    p._raf = requestAnimationFrame(function () {
      p._raf = null;
      var actual = Math.round(p.scrollLeft / Math.max(1, p.clientWidth));
      if (desti != null) { if (actual !== desti) return; desti = null; }
      marcaPagina(actual);
    });
  }, { passive: true });
  pestanyes.forEach(function (b) { b.addEventListener('click', function () { vesA(P[b.dataset.p], true); }); });
  [].forEach.call(document.querySelectorAll('[data-ves]'), function (b) { b.addEventListener('click', function () { vesA(P[b.dataset.ves], true); }); });

  // ───────────────────────── Rellotge ─────────────────────────
  function rellotge() {
    var d = new Date();
    var hh = pad(d.getHours()), mm = pad(d.getMinutes());
    posaText('hh', hh); posaText('mm', mm);
    posaText('data', DIES[d.getDay()] + ', ' + d.getDate() + ' ' + MESOS[d.getMonth()]);
    posaText('nit-hora', hh + ':' + mm);
    progresMusica();
    tickFocus();
    tickPermis();
    if (d.getSeconds() % 10 === 0) { pintaClaude(); comprovaNit(); }
    if (d.getSeconds() === 0) { pintaAgenda(); reglaAgenda(); }
    if (E.mode === 'viu' && E.connectat && Date.now() - E.darrerBatec > 7000) posaConnectat(false);
    setTimeout(rellotge, 1000 - (Date.now() % 1000) + 8);
  }

  // ───────────────────────── La carena ─────────────────────────
  // La peça de Guaita: una línia plana amb un pols on som (l'hora del dia, o el temps de focus).
  // Al darrere, més clars, els ecos d'on érem abans.
  function carena(svg, pos, pas, marques, rotuls) {
    var w = svg.clientWidth, h = svg.clientHeight;
    if (!w || !h) return;
    if (h < 16) { svg.innerHTML = ''; return; } // aixafada, semblaria una ratlla
    // En un mòbil baix no hi caben les hores: s'estalvien perquè el pols es vegi.
    var just = rotuls && h < 50;
    if (just) rotuls = null;
    var baix = rotuls ? 14 : just ? 8 : 2, eco = h * (just ? .06 : .1), alt = h - baix - eco * 3 - 3, ample = w * .035, m = 4, out = '';
    for (var k = 3; k >= 0; k--) {
      var c = m + (pos - k * pas) * (w - m * 2), y0 = h - baix - k * eco, d = '';
      if (pos - k * pas < 0) continue;
      for (var i = 0; i <= 120; i++) {
        var x = m + i / 120 * (w - m * 2), z = (x - c) / ample;
        // Un cim, i dues esquenes petites a banda i banda.
        var y = Math.exp(-z * z) + .22 * Math.exp(-Math.pow(z - 2.3, 2) * 1.6) + .3 * Math.exp(-Math.pow(z + 2.2, 2) * 1.6);
        d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + (y0 - y * alt * (1 - k * .16)).toFixed(1);
      }
      out += '<path class="e' + k + '" d="' + d + '"/>';
    }
    (marques || []).forEach(function (p) {
      var x = (m + p * (w - m * 2)).toFixed(1);
      out += '<path class="cita" d="M' + x + ' ' + (h - baix) + 'v6"/>';
    });
    (rotuls || []).forEach(function (r) {
      out += '<text x="' + (m + r[0] * (w - m * 2)).toFixed(1) + '" y="' + h + '" text-anchor="middle">' + r[1] + '</text>';
    });
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.innerHTML = out;
  }
  function pintaCarenaDia() {
    var t = ara(), avui_ = iniciDelDia(t);
    var cites = ((E.agenda && E.agenda.esdeveniments) || []).filter(function (e) { return !e.diaSencer && e.inici >= avui_ && e.inici < avui_ + DIA_MS; })
      .map(function (e) { return (e.inici - avui_) / DIA_MS; });
    carena($('carena-dia'), (t - avui_) / DIA_MS, 1 / 24, cites, [[.25, '6'], [.5, '12'], [.75, '18']]);
  }

  // Les corbes es dibuixen a la mida exacta: si l'espai canvia (o la lletra acaba de carregar), es refan.
  if (window.ResizeObserver) {
    var midaCorbes = new ResizeObserver(function () { pintaCarenaDia(); graficHores(); if (E.pagina === P.focus) pintaFocus(); });
    ['carena-dia', 'g-hores', 'f-carena'].forEach(function (id) { midaCorbes.observe($(id)); });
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

  // ───────────────────────── Sistema ─────────────────────────
  function alerta(id, si) {
    var el = $(id);
    el.classList.toggle('alerta', !!si);
    var x = el.querySelector('.xip');
    if (x) x.hidden = !si;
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
    if (E.pagina !== P.sistema || document.hidden) return;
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
  [].forEach.call(document.querySelectorAll('[data-volum]'), function (b) {
    b.addEventListener('click', function () { api('api/accio', { accio: b.dataset.volum }); });
  });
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
  // Signe menys tipogràfic: a Campdevànol, a l'hivern, en farà falta.
  function graus(n) {
    if (n == null || isNaN(n)) return '—';
    var r = Math.round(n);
    return (r < 0 ? '−' : '') + Math.abs(r) + '°'; // −0,3 s'arrodoneix a «0°», no a «−0°»
  }
  function pintaTemps() {
    var t = E.temps, el = $('fe-temps');
    if (!t || t.temperatura == null || isNaN(t.temperatura)) { el.hidden = true; return; }
    el.hidden = false;
    el.querySelector('use').setAttribute('href', '#i-' + (ICONES_TEMPS[t.icona] || 'nuvol'));
    $('t-text').innerHTML = esc(t.lloc) + ' <b>' + graus(t.temperatura) + '</b> ' + esc(t.text) +
      (t.minima == null || isNaN(t.minima) ? '' : ' · ' + graus(t.minima) + ' / ' + graus(t.maxima));
    if (E.pagina === P.dia) pintaDia();
  }


  // ───────────────────────── Agenda ─────────────────────────
  var DIA_MS = 86400e3;
  function iniciDelDia(t) { var d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function fmtH(t) { var d = new Date(t); return d.getHours() + ':' + pad(d.getMinutes()); }
  function milers(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function nomDia(t) {
    var avui = iniciDelDia(ara()), d = iniciDelDia(t);
    if (d === avui) return 'Avui';
    if (d === avui + DIA_MS || Math.round((d - avui) / DIA_MS) === 1) return 'Demà';
    var dt = new Date(t);
    return DIES[dt.getDay()] + ' ' + dt.getDate();
  }

  function pintaAgenda() {
    // Fila de l'inici: el que passa ara, el següent d'avui, o el primer de demà.
    var fila = $('fe-agenda'), a = E.agenda, t = ara();
    var evs = (a && a.esdeveniments) || [];
    var avui = iniciDelDia(t), dema = avui + DIA_MS;
    var arae = evs.filter(function (e) { return !e.diaSencer && e.inici <= t && e.fi > t; })[0];
    var seguent = evs.filter(function (e) { return !e.diaSencer && e.inici > t && e.inici < dema; })[0];
    var sencer = evs.filter(function (e) { return e.diaSencer && e.inici <= t && e.fi > t; })[0];
    var demaPrimer = evs.filter(function (e) { return e.inici >= dema && e.inici < dema + DIA_MS; })[0];
    var et = '', text = '';
    if (arae) { et = 'Ara'; text = arae.titol + ' · fins a les ' + fmtH(arae.fi); }
    else if (seguent) { et = 'Després'; text = fmtH(seguent.inici) + ' ' + seguent.titol; }
    else if (sencer) { et = 'Avui'; text = sencer.titol; }
    else if (demaPrimer) { et = 'Demà'; text = (demaPrimer.diaSencer ? '' : fmtH(demaPrimer.inici) + ' ') + demaPrimer.titol; }
    fila.hidden = !et;
    posaText('fe-agenda-et', et);
    posaText('fe-agenda-text', text);
    fila.classList.toggle('ara', et === 'Ara');
    pintaCarenaDia();
    if (E.pagina === P.dia) pintaLlistaAgenda();
  }

  function pintaLlistaAgenda() {
    var a = E.agenda, ol = $('agenda'), t = ara();
    var d = new Date(t);
    posaText('ag-fitxa', DIES[d.getDay()] + ' ' + d.getDate() + ' ' + MESOS[d.getMonth()].replace(/^d(e |’)/, ''));
    if (!a || !a.configurada) {
      ol.innerHTML = '<li class="buit"><b>Encara no hi ha cap calendari.</b><br>Toca el calendari de dalt a la dreta per afegir-n’hi un: hi trobaràs com copiar l’adreça de Google Calendar.</li>';
      return;
    }
    var limit = iniciDelDia(t) + 3 * DIA_MS;
    var evs = (a.esdeveniments || []).filter(function (e) { return e.fi > iniciDelDia(t) && e.inici < limit; });
    var calendaris = {};
    evs.forEach(function (e) { calendaris[e.calendari] = 1; });
    var mostraCal = Object.keys(calendaris).length > 1;
    var html = '', diaActual = null, n = 0;
    evs.forEach(function (e) {
      if (n >= 14) return;
      var dia = nomDia(Math.max(e.inici, iniciDelDia(t)));
      if (dia !== diaActual) { html += '<li class="ag-dia">' + esc(dia) + '</li>'; diaActual = dia; }
      var ara_ = !e.diaSencer && e.inici <= t && e.fi > t, passat = e.fi <= t;
      var hora = e.diaSencer ? 'Tot el dia' : fmtH(e.inici) + '<br><span>' + fmtH(e.fi) + '</span>';
      var sub = [e.lloc, mostraCal ? e.calendari : ''].filter(Boolean).join(' · ');
      html += '<li class="ev' + (ara_ ? ' ara' : '') + (passat ? ' passat' : '') + '"><span class="ev-hora">' + hora + '</span><span class="ev-cos">' +
        '<span class="ev-titol">' + (ara_ ? '<span class="xip-ara">Ara</span>' : '') + esc(e.titol) + '</span>' +
        (sub ? '<span class="ev-sub">' + esc(sub) + '</span>' : '') +
        (ara_ ? '<span class="ev-barra"><i style="width:' + Math.round((t - e.inici) / (e.fi - e.inici) * 100) + '%"></i></span>' : '') +
        '</span></li>';
      n++;
    });
    if (!evs.length) html = '<li class="buit"><b>Res a l’agenda</b> avui ni els dos dies vinents.</li>';
    (a.errors || []).forEach(function (err) { html += '<li class="ag-error">' + esc(err) + '</li>'; });
    ol.innerHTML = html;
    var actual = ol.querySelector('.ev.ara') || ol.querySelector('.ev:not(.passat)');
    if (actual && actual.offsetTop > ol.clientHeight * .6) ol.scrollTop = actual.offsetTop - 40;
  }


  // ── Calendaris de l'agenda: posar-los i treure'ls des del panell ──
  function pintaCalendaris() {
    var llista = (E.agenda && E.agenda.calendaris) || [];
    var ul = $('cal-llista');
    if (!llista.length) {
      ul.innerHTML = '<li class="buit">Encara no hi ha cap calendari. Afegeix-ne un a sota.</li>';
      return;
    }
    ul.innerHTML = llista.map(function (c, i) {
      var estat = c.estat === 'ok' ? c.n + (c.n === 1 ? ' esdeveniment llegit' : ' esdeveniments llegits') : c.estat === 'error' ? c.error : 'Llegint…';
      var vell = c.estat === 'ok' && c.antiguitat != null && c.antiguitat > 45;
      if (c.estat === 'ok' && c.antiguitat != null) estat += c.antiguitat === 0 ? ' · exportat avui' : ' · exportat fa ' + c.antiguitat + (c.antiguitat === 1 ? ' dia' : ' dies');
      return '<li class="cal-el ' + esc(c.estat) + '"><i class="punt-estat ' + esc(c.estat) + '"></i>' +
        '<span class="cal-text"><b>' + esc(c.nom) + '</b><small>' + esc(c.adreca || '') + '</small><span class="cal-estat">' + esc(estat) + '</span>' +
        (vell ? '<span class="cal-estat cal-avis">Si l’horari ha canviat, torna’l a exportar i pujar.</span>' : '') + '</span>' +
        '<button class="boto-text" data-treu="' + i + '">Treu</button></li>';
    }).join('');
  }
  // Les notícies de l'agenda poden arribar desordenades (la resposta i el flux en directe): es queda la més nova.
  function posaAgenda(nova) {
    if (!nova) return;
    if (E.agenda && E.agenda.seq && nova.seq && nova.seq < E.agenda.seq) return;
    E.agenda = nova;
    pintaAgenda();
    if (!$('calendaris').hidden) pintaCalendaris();
  }
  function rebAgenda(r) {
    if (r && r.agenda) posaAgenda(r.agenda);
    return r;
  }
  $('ag-calendaris').addEventListener('click', function () { pintaCalendaris(); posaText('cal-error', ''); $('calendaris').hidden = false; });
  $('cal-tanca').addEventListener('click', function () { $('calendaris').hidden = true; });
  $('cal-afegeix').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var ics = $('cal-ics').value.trim();
    if (!ics) { posaText('cal-error', 'Enganxa l’adreça secreta en format iCal.'); return; }
    posaText('cal-error', '');
    api('api/agenda/calendari', { accio: 'afegeix', nom: $('cal-nom').value.trim(), ics: ics }).then(rebAgenda).then(function (r) {
      if (r && r.ok) { $('cal-nom').value = ''; $('cal-ics').value = ''; }
      else posaText('cal-error', (r && r.error) || 'No s’ha pogut afegir.');
    });
  });
  $('cal-fitxer').addEventListener('change', function () {
    var f = this.files && this.files[0], input = this;
    if (!f) return;
    posaText('cal-fitxer-error', '');
    if (f.size > 18 * 1024 * 1024) { posaText('cal-fitxer-error', 'El fitxer és massa gran (màxim uns 18 MB).'); input.value = ''; return; }
    posaText('cal-fitxer-text', 'Pujant ' + f.name + '…');
    var lector = new FileReader();
    lector.onload = function () {
      var b64 = String(lector.result).split(',')[1] || '';
      api('api/agenda/fitxer', { nom: $('cal-fitxer-nom').value.trim(), nomFitxer: f.name, contingut: b64 }).then(rebAgenda).then(function (r) {
        posaText('cal-fitxer-text', 'Tria el fitxer (.zip o .ics)');
        input.value = '';
        if (r && r.ok) $('cal-fitxer-nom').value = '';
        else posaText('cal-fitxer-error', (r && r.error) || 'No s’ha pogut pujar.');
      });
    };
    lector.onerror = function () { posaText('cal-fitxer-error', 'No he pogut llegir el fitxer.'); posaText('cal-fitxer-text', 'Tria el fitxer (.zip o .ics)'); };
    lector.readAsDataURL(f);
  });
  $('cal-llista').addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-treu]');
    if (!b) return;
    if (b.dataset.segur !== '1') {
      b.dataset.segur = '1'; b.classList.add('perill'); b.textContent = 'Segur?';
      setTimeout(function () { if (b.isConnected) { b.dataset.segur = ''; b.classList.remove('perill'); b.textContent = 'Treu'; } }, 3000);
      return;
    }
    api('api/agenda/calendari', { accio: 'treu', index: Number(b.dataset.treu) }).then(rebAgenda);
  });

  // ───────────────────────── Dia: el temps de muntanya ─────────────────────────
  function pintaDia() {
    pintaLlistaAgenda();
    var T = E.temps, llocs = (T && T.llocs) || [];
    var cont = $('llocs');
    if (!llocs.length) {
      cont.innerHTML = '<p class="buit">Esperant la previsió d’Open-Meteo…</p>';
      $('dades-dia').innerHTML = ''; $('g-hores').innerHTML = '';
      return;
    }
    cont.innerHTML = llocs.slice(0, 2).map(function (l, i) {
      var a = l.actual || {}, d0 = (l.dies || [])[0] || {};
      return '<div class="lloc' + (i ? ' segon' : '') + '"><span class="lloc-nom"><span class="etiqueta">' + esc(l.nom) + '</span>' + (l.altitud ? '<span class="altitud">' + milers(l.altitud) + ' m</span>' : '') + '</span>' +
        '<div class="lloc-ara">' + icona(ICONES_TEMPS[a.icona] || 'nuvol') + '<span class="xifra">' + graus(a.temperatura) + '</span>' +
        '<span class="lloc-text">' + esc(a.text || '') + '<small>' + graus(d0.min) + ' / ' + graus(d0.max) + '</small></span></div></div>';
    }).join('');
    graficHores();
    var L = llocs[0], dies = L.dies || [], d0 = dies[0] || {}, d1 = dies[1] || {}, t = ara(), act = L.actual || {};
    var llum, llumSub;
    if (d0.sortida && t < d0.sortida) { llum = fmtH(d0.sortida) + ' → ' + fmtH(d0.posta); llumSub = 'surt d’aquí a ' + fmtDurada((d0.sortida - t) / 1000); }
    else if (d0.posta && t < d0.posta) { llum = fmtH(d0.sortida) + ' → ' + fmtH(d0.posta); llumSub = 'queden ' + fmtDurada((d0.posta - t) / 1000) + ' de llum'; }
    else { llum = 'Ja és fosc'; llumSub = d1.sortida ? 'demà surt a les ' + fmtH(d1.sortida) : ''; }
    var isos = (L.hores || []).map(function (h) { return h.isozero; }).filter(function (v) { return v != null; });
    var iso = isos[0], isoMin = isos.length ? Math.min.apply(null, isos) : null;
    var dir = act.direccio == null ? '' : '<svg class="ic fletxa" style="transform:rotate(' + Math.round(act.direccio + 180) + 'deg)"><use href="#i-fletxa"/></svg>';
    var celes = [
      ['Llum', llum, llumSub],
      ['Vent', (act.vent == null ? '—' : act.vent + ' km/h ') + dir, [act.direccio == null ? '' : 'del ' + puntCardinal(act.direccio), d0.rafeguesMax ? 'ràfegues de ' + d0.rafeguesMax : ''].filter(Boolean).join(' · ')],
      ['Isozero', iso == null ? '—' : milers(iso) + ' m', isoMin != null && iso != null && isoMin < iso - 150 ? 'baixarà fins a ' + milers(isoMin) + ' m' : 'estable les properes 24 h'],
      ['Demà', d1.max == null ? '—' : icona(ICONES_TEMPS[d1.icona] || 'nuvol') + ' ' + graus(d1.max) + ' / ' + graus(d1.min), d1.text ? d1.text + (d1.pluja ? ' · pluja ' + d1.pluja + ' %' : '') : ''],
    ];
    $('dades-dia').innerHTML = celes.map(function (c) {
      return '<div class="dada"><span class="etiqueta">' + c[0] + '</span><span class="dada-valor">' + c[1] + '</span><span class="dada-sub">' + esc(c[2]) + '</span></div>';
    }).join('');
  }
  function fmtDurada(s) {
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h ? h + ' h ' + m + ' min' : m + ' min';
  }
  function puntCardinal(g) { return ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'][Math.round(((g % 360) + 360) % 360 / 45) % 8]; }

  var cursorHores = null;
  function graficHores() {
    var svg = $('g-hores'), w = svg.clientWidth, h = svg.clientHeight;
    var L = E.temps && E.temps.llocs && E.temps.llocs[0];
    if (!w || !h || !L || !L.hores || L.hores.length < 2) { svg.innerHTML = ''; return; }
    var hs = L.hores.slice(0, 25), n = hs.length;
    var esq = 12, dreta = 12, icones = 20, eix = 14, pluja = 22, sep = 10;
    var yT0 = icones + 16, yT1 = h - eix - pluja - sep;
    var x = function (i) { return esq + i * (w - esq - dreta) / (n - 1); };
    var t0 = hs[0].t, tN = hs[n - 1].t;
    var tx = function (t) { return x(0) + (t - t0) / (tN - t0) * (x(n - 1) - x(0)); };
    var vals = hs.map(function (o) { return o.temp; }).filter(function (v) { return v != null; });
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    if (hi - lo < 4) { var m = (hi + lo) / 2; lo = m - 2; hi = m + 2; }
    var y = function (v) { return yT1 - (v - lo) / (hi - lo) * (yT1 - yT0); };
    var out = '';
    // Les hores de llum, ombrejades: de la sortida a la posta del sol de cada dia.
    (L.dies || []).forEach(function (d) {
      if (!d.sortida || !d.posta) return;
      var a = Math.max(d.sortida, t0), b = Math.min(d.posta, tN);
      if (b > a) out += '<rect class="llum-franja" x="' + tx(a).toFixed(1) + '" y="0" width="' + (tx(b) - tx(a)).toFixed(1) + '" height="' + (h - eix) + '"/>';
    });
    // Temperatura: línia, àrea i etiquetes només a la màxima i la mínima.
    var pts = hs.map(function (o, i) { return [x(i), y(o.temp)]; });
    var linia = 'M' + pts.map(function (p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join('L');
    out += '<path class="area" d="' + linia + 'L' + x(n - 1).toFixed(1) + ' ' + yT1 + 'L' + x(0).toFixed(1) + ' ' + yT1 + 'Z"/>';
    out += '<path class="linia" d="' + linia + '"/>';
    var iMax = 0, iMin = 0;
    hs.forEach(function (o, i) { if (o.temp > hs[iMax].temp) iMax = i; if (o.temp < hs[iMin].temp) iMin = i; });
    [[iMax, -9], [iMin, 17]].forEach(function (q, j) {
      if (j === 1 && q[0] === iMax) return;
      var xi = Math.max(esq + 10, Math.min(w - dreta - 10, x(q[0])));
      out += '<circle class="punt-final" cx="' + x(q[0]).toFixed(1) + '" cy="' + y(hs[q[0]].temp).toFixed(1) + '" r="3.5"/>' +
        '<text class="eix valor-t" x="' + xi.toFixed(1) + '" y="' + (y(hs[q[0]].temp) + q[1]).toFixed(1) + '" text-anchor="middle">' + graus(hs[q[0]].temp) + '</text>';
    });
    // Icones i hores cada 3 hores.
    for (var i = 0; i < n; i += 3) {
      var xi = x(i), hora = new Date(hs[i].t).getHours();
      out += '<use class="g-icona" href="#i-' + (ICONES_TEMPS[hs[i].icona] || 'nuvol') + '" x="' + (xi - 8).toFixed(1) + '" y="0" width="16" height="16"/>';
      out += '<text class="eix" x="' + xi.toFixed(1) + '" y="' + (h - 2) + '" text-anchor="' + (i === 0 ? 'start' : 'middle') + '">' + (i === 0 ? 'ara' : hora + ' h') + '</text>';
    }
    // Pluja: barres de probabilitat en una franja pròpia (no comparteix eix amb la temperatura).
    var base = h - eix - 2, maxP = 0, iP = 0, amp = Math.max(2, Math.min(8, (w - esq - dreta) / n - 2));
    hs.forEach(function (o, i) { if ((o.pluja || 0) > maxP) { maxP = o.pluja; iP = i; } });
    out += '<line class="reixa" x1="' + esq + '" x2="' + (w - dreta) + '" y1="' + base + '" y2="' + base + '"/>';
    if (maxP < 5) {
      out += '<text class="eix" x="' + esq + '" y="' + (base - 6) + '">Sense pluja prevista</text>';
    } else {
      hs.forEach(function (o, i) {
        var hp = (o.pluja || 0) / 100 * pluja;
        if (hp < 1) return;
        out += '<rect class="barra-pluja" x="' + (x(i) - amp / 2).toFixed(1) + '" y="' + (base - hp).toFixed(1) + '" width="' + amp.toFixed(1) + '" height="' + hp.toFixed(1) + '"/>';
      });
      var xl = Math.max(esq + 30, Math.min(w - dreta - 40, x(iP)));
      out += '<text class="eix valor-p" x="' + xl.toFixed(1) + '" y="' + (base - maxP / 100 * pluja - 4).toFixed(1) + '" text-anchor="middle">pluja ' + maxP + ' %</text>';
    }
    if (cursorHores != null) {
      var ic = Math.max(0, Math.min(n - 1, Math.round((cursorHores - esq) / ((w - esq - dreta) / (n - 1)))));
      var o = hs[ic];
      out += '<line class="cursor" x1="' + x(ic).toFixed(1) + '" x2="' + x(ic).toFixed(1) + '" y1="' + icones + '" y2="' + base + '"/>';
      $('g-hores-lectura').hidden = false;
      $('g-hores-lectura').style.left = Math.max(70, Math.min(w - 70, x(ic))) + 'px';
      $('g-hores-lectura').textContent = new Date(o.t).getHours() + ' h · ' + graus(o.temp) + ' · pluja ' + (o.pluja || 0) + ' % · vent ' + (o.vent == null ? '—' : o.vent) + ' km/h';
    } else if ($('g-hores-lectura')) {
      $('g-hores-lectura').hidden = true;
    }
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.innerHTML = out;
  }
  (function () {
    var caixa = document.querySelector('.hores-caixa'), et = document.createElement('div');
    et.className = 'grafic-lectura'; et.id = 'g-hores-lectura'; et.hidden = true;
    caixa.appendChild(et);
    function mou(ev) {
      var r = caixa.getBoundingClientRect(), escala = r.width / caixa.clientWidth;
      cursorHores = (ev.clientX - r.left) / escala;
      graficHores();
    }
    function surt() { cursorHores = null; graficHores(); }
    caixa.addEventListener('pointerdown', function (e) { caixa.setPointerCapture(e.pointerId); mou(e); });
    caixa.addEventListener('pointermove', function (e) { if (cursorHores != null) mou(e); });
    caixa.addEventListener('pointerup', surt);
    caixa.addEventListener('pointercancel', surt);
  })();

  // ───────────────────────── Projectes ─────────────────────────
  // Cada projecte és una conversa amb Claude. Tocar-lo l'obre a l'ordinador i porta a la pàgina
  // Claude, a punt per dir-li què ha de fer. Amb el llapis (o mantenint-lo premut) se n'obre la fitxa.
  var ICONES_ELEMENT = { web: 'web', doc: 'doc', enllac: 'enllac', carpeta: 'carpeta', github: 'branca' };
  var ICONES_PROJECTE = [[/nutri|menjador|cuina/i, 'cor'], [/financ|diner|nomin/i, 'diners'], [/cos\b|fitfat|entrena/i, 'bici'], [/gos|ruta|itiner|cim/i, 'muntanya'], [/coordin|horari/i, 'calendari'],
    [/fam[ií]li/i, 'casa'], [/biblio|llib|pacbal/i, 'llibre'], [/tauler|pissarra|vedrun|classe/i, 'aula'], [/escola|web/i, 'escola'], [/joc|robo/i, 'joc'], [/timbre|m[uú]sica/i, 'musica'], [/pantall|panell/i, 'pantalla'],
    [/seguretat|clau\b/i, 'cadenat'], [/3d|clauer/i, 'cub']];
  var grupObert = LS.get('grup', ''), projecteObert = null, fitxa = null, obrint = null;

  function curt(url) {
    return String(url || '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').replace(/^github\.com\/[^/]+\/[^/]+\/(blob|tree)\/[^/]+\//, '');
  }
  function projecteAmbId(id) { return (E.projectes.projectes || []).filter(function (p) { return p.id === id; })[0]; }
  function grups() { return E.projectes.grups || []; }
  function elementDe(p, clau) { return p.elements.filter(function (e) { return e.clau === clau; })[0]; }
  function iconaProjecte(p) {
    if (p.icona && document.getElementById('i-' + p.icona)) return p.icona;
    for (var i = 0; i < ICONES_PROJECTE.length; i++) if (ICONES_PROJECTE[i][0].test(p.nom)) return ICONES_PROJECTE[i][1];
    return 'xat';
  }
  function colorProjecte(p) {
    if (p.color) return p.color;
    var n = 0;
    for (var i = 0; i < p.nom.length; i++) n = (n * 31 + p.nom.charCodeAt(i)) % 997;
    return COLORS_BOTO[1 + n % (COLORS_BOTO.length - 1)];
  }
  // El projecte d'una sessió que corre a l'ordinador, per la carpeta on treballa.
  function mateixaRuta(a, b) {
    a = String(a || '').toLowerCase().replace(/[\\/]+/g, '/').replace(/\/$/, ''); b = String(b || '').toLowerCase().replace(/[\\/]+/g, '/').replace(/\/$/, '');
    return !!b && (a === b || a.indexOf(b + '/') === 0);
  }
  function projecteDeSessio(s) {
    return (E.projectes.projectes || []).filter(function (p) { var c = elementDe(p, 'carpeta'); return c && p.id.indexOf('carpeta:') && mateixaRuta(s.cwd, c.url); })
      .sort(function (a, b) { return elementDe(b, 'carpeta').url.length - elementDe(a, 'carpeta').url.length; })[0];
  }
  function sessioDe(p) {
    return E.claude.sessions.filter(function (s) { var q = projecteDeSessio(s); return q && q.id === p.id && (s.estat === 'espera' || s.estat === 'treballant'); })
      .sort(function (a) { return a.estat === 'espera' ? -1 : 1; })[0];
  }

  function pintaProjectes() {
    var dades = E.projectes || {}, tots = dades.projectes || [], gs = grups();
    if (grupObert && !gs.some(function (g) { return g.id === grupObert; })) grupObert = '';
    if (!grupObert && LS.get('grup', null) === null && gs.length && tots.some(function (p) { return p.grup; })) grupObert = gs[0].id;
    $('pr-grups').innerHTML = gs.map(function (g) {
      return '<button data-id="' + esc(g.id) + '" aria-pressed="' + (g.id === grupObert) + '">' + esc(g.nom) + '</button>';
    }).join('') + '<button data-id="" aria-pressed="' + !grupObert + '">Tots</button>' + (editant ? '<button data-nova="1" aria-label="Afegeix una categoria">' + icona('mes') + '</button>' : '');
    $('pr-edita').hidden = !editant || !grupObert;
    var nom = $('pr-nom');
    if (document.activeElement !== nom || nom.dataset.id !== grupObert) nom.value = (gs.filter(function (g) { return g.id === grupObert; })[0] || {}).nom || '';
    nom.dataset.id = grupObert;
    desarma($('pr-esborra'), 'Esborra la categoria');

    var llista = grupObert ? tots.filter(function (p) { return p.grup === grupObert; }) : tots;
    $('projectes').innerHTML = llista.map(function (p) {
      var s = sessioDe(p);
      return '<button class="tecla c-' + colorProjecte(p) + (obrint === p.id ? ' obrint' : '') + '" data-id="' + esc(p.id) + '">' + icona(iconaProjecte(p)) + '<span class="nom">' + esc(p.nom) + '</span>' +
        (s ? '<i class="viu ' + s.estat + '" role="img" aria-label="' + NOMS_ESTAT[s.estat] + '"></i>' : '') + '</button>';
    }).join('') + '<button class="tecla nou" data-nou="1">' + icona('mes') + '<span class="nom">Projecte nou</span></button>';
  }

  // Obre la conversa a l'ordinador i passa a la pàgina Claude amb el projecte triat.
  function obreProjecte(id) {
    if (obrint) return;
    var p = projecteAmbId(id);
    if (!p) return;
    if (ajustos.vibra && navigator.vibrate) navigator.vibrate(15);
    obrint = id;
    pintaProjectes();
    notaParla('');
    api('api/projectes/obre', { id: id }).then(function (r) {
      obrint = null;
      pintaProjectes();
      if (!r || !r.ok) return avisaError('No he pogut obrir ' + p.nom, r);
      triaDesti(id);
      notaParla(r.nova ? 'Encara no hi ha cap conversa enllaçada: n’he obert una de nova a l’ordinador.' : 'Conversa oberta a l’ordinador.');
      if (P.claude != null && E.pagina === P.projectes) { $('claude').classList.add('parlant'); vesA(P.claude, true); }
    });
  }

  (function () {
    var g = $('projectes'), toc = null;
    function para() { if (toc) clearTimeout(toc.llarg); toc = null; }
    g.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    g.addEventListener('pointerdown', function (ev) {
      var b = ev.target.closest('[data-id]');
      if (!b) return;
      toc = { x: ev.clientX, y: ev.clientY, llarg: setTimeout(function () { toc = null; ignoraClic = Date.now() + 1500; obreFitxaProjecte(b.dataset.id); }, 650) };
    });
    g.addEventListener('pointermove', function (ev) { if (toc && Math.abs(ev.clientX - toc.x) + Math.abs(ev.clientY - toc.y) > 14) para(); });
    g.addEventListener('pointerup', para);
    g.addEventListener('pointercancel', para);
    g.addEventListener('click', function (ev) {
      if (Date.now() < ignoraClic) { ignoraClic = 0; return; }
      var b = ev.target.closest('.tecla');
      if (!b) return;
      if (b.dataset.nou) obreFitxaProjecte(null);
      else if (editant) obreFitxaProjecte(b.dataset.id);
      else obreProjecte(b.dataset.id);
    });
  })();

  // ── Categories ──
  function desaGrup(cos) {
    return api('api/projectes/grup', cos).then(function (r) {
      if (!r || !r.ok) { avisaError('No s’ha pogut desar', r); return r; }
      if (r.id) { grupObert = r.id; LS.set('grup', grupObert); }
      return rebLlista(r);
    });
  }
  $('pr-grups').addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.nova) { desaGrup({ nom: 'Categoria nova' }).then(function (r) { if (r && r.ok) { $('pr-nom').focus(); $('pr-nom').select(); } }); return; }
    grupObert = b.dataset.id;
    LS.set('grup', grupObert);
    $('projectes').scrollTop = 0;
    pintaProjectes();
  });
  $('pr-nom').addEventListener('change', function () {
    var nom = this.value.trim();
    if (nom) desaGrup({ id: this.dataset.id, nom: nom }); else pintaProjectes();
  });
  $('pr-edita').addEventListener('submit', function (ev) { ev.preventDefault(); $('pr-nom').blur(); });
  $('pr-esborra').addEventListener('click', function () { if (arma(this)) desaGrup({ accio: 'esborra', id: grupObert }); });

  // ── La fitxa d'un projecte ──
  function obreFitxaProjecte(id) {
    var p = id ? projecteAmbId(id) : null;
    if (id && !p) return;
    projecteObert = id;
    var conv = p && elementDe(p, 'conversa'), carp = p && elementDe(p, 'carpeta');
    fitxa = { icona: p ? iconaProjecte(p) : 'xat', color: p ? colorProjecte(p) : 'turquesa', grup: p ? p.grup : grupObert, conversa: conv ? conv.url : '', carpeta: carp ? carp.url : '', triada: !!p };
    posaText('pf-titol', p ? p.nom : 'Projecte nou');
    posaText('pf-error', '');
    posaText('pf-desa', p ? 'Desa el projecte' : 'Crea el projecte');
    $('pf-nom').value = p ? p.nom : '';
    $('pf-conversa').value = fitxa.conversa;
    $('pf-carpeta').value = fitxa.carpeta;
    $('pf-enllac-nom').value = ''; $('pf-enllac-url').value = '';
    $('pf-amaga').hidden = $('pf-altres').hidden = !p;
    if (p) desarma($('pf-amaga'), p.font === 'meu' ? 'Esborra' : 'Amaga');
    pintaTriaFitxa();
    pintaEnllacos();
    $('projecte').hidden = false;
    $('projecte').scrollTop = 0;
  }
  function pintaTriaFitxa() {
    $('pf-grups').innerHTML = grups().concat({ id: '', nom: 'Cap' }).map(function (g) {
      return '<button type="button" data-id="' + esc(g.id) + '" aria-pressed="' + (g.id === fitxa.grup) + '">' + esc(g.nom) + '</button>';
    }).join('');
    $('pf-colors').innerHTML = COLORS_BOTO.slice(1).map(function (c) {
      return '<button type="button" class="c-' + c + '" data-color="' + c + '" aria-label="' + c + '" aria-pressed="' + (c === fitxa.color) + '"><i></i></button>';
    }).join('');
    $('pf-icones').innerHTML = ICONES_BOTO.map(function (i) {
      return '<button type="button" data-icona="' + i + '" aria-label="' + i + '" aria-pressed="' + (i === fitxa.icona) + '">' + icona(i) + '</button>';
    }).join('');
    pintaMostraFitxa();
  }
  function pintaMostraFitxa() {
    $('pf-mostra').className = 'tecla ed-mostra c-' + fitxa.color;
    $('pf-mostra').innerHTML = dinsTecla({ icona: fitxa.icona, nom: $('pf-nom').value.trim() });
  }
  function pintaEnllacos() {
    var p = projecteObert && projecteAmbId(projecteObert);
    $('pf-elements').innerHTML = !p ? '' : p.elements.filter(function (e) { return e.tipus !== 'conversa'; }).map(function (e) {
      return '<li class="pf-el"><span class="pf-el-ic">' + icona(ICONES_ELEMENT[e.tipus] || 'enllac') + '</span>' +
        '<span class="pf-el-text"><span class="pf-el-nom">' + esc(e.nom) + '</span><span class="pf-el-url">' + esc(curt(e.url)) + '</span></span>' +
        (e.tipus === 'enllac' ? '<button type="button" class="pf-treu" data-id="' + esc(e.id) + '" aria-label="Treu l’enllaç">' + icona('creu') + '</button>' : '<span></span>') +
        '<button type="button" class="boto-text pf-obre1" data-clau="' + esc(e.clau) + '">Obre</button></li>';
    }).join('');
  }
  function tancaFitxa() { $('projecte').hidden = true; projecteObert = null; fitxa = null; }
  function rebLlista(r) {
    if (r && r.llista) {
      E.projectes = r.llista;
      pintaProjectes();
      pintaClaude();
      if (projecteObert) pintaEnllacos();
    }
    return r;
  }
  $('pf-tanca').addEventListener('click', tancaFitxa);
  $('pf-nom').addEventListener('input', function () {
    if (!fitxa.triada) {
      fitxa.icona = iconaProjecte({ nom: this.value });
      [].forEach.call($('pf-icones').children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.icona === fitxa.icona)); });
    }
    pintaMostraFitxa();
  });
  $('projecte').addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.color) { fitxa.color = b.dataset.color; pintaTriaFitxa(); }
    else if (b.dataset.icona) { fitxa.icona = b.dataset.icona; fitxa.triada = true; pintaTriaFitxa(); }
    else if (b.closest('#pf-grups')) { fitxa.grup = b.dataset.id; pintaTriaFitxa(); }
    else if (b.classList.contains('pf-treu')) api('api/projectes/desa', { id: projecteObert, treuEnllac: b.dataset.id }).then(rebLlista);
    else if (b.classList.contains('pf-obre1')) {
      b.textContent = 'Obrint…';
      api('api/projectes/obre', { id: projecteObert, clau: b.dataset.clau }).then(function (r) { b.textContent = r && r.ok ? 'Obert' : 'Error'; setTimeout(function () { b.textContent = 'Obre'; }, 1500); });
    }
  });
  $('pf-afegeix').addEventListener('click', function () {
    var url = $('pf-enllac-url').value.trim();
    if (!url) { posaText('pf-error', 'Enganxa l’enllaç o la ruta de la carpeta.'); return; }
    api('api/projectes/desa', { id: projecteObert, nouEnllac: { nom: $('pf-enllac-nom').value.trim(), url: url } }).then(rebLlista).then(function (r) {
      if (r && r.ok) { $('pf-enllac-nom').value = ''; $('pf-enllac-url').value = ''; posaText('pf-error', ''); }
      else posaText('pf-error', (r && r.error) || 'No s’ha pogut afegir.');
    });
  });
  $('pf-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    // Retorn dins els camps d'un enllaç nou: s'afegeix l'enllaç, no es desa la fitxa.
    if (/^pf-enllac/.test((document.activeElement || {}).id)) { $('pf-afegeix').click(); return; }
    var nom = $('pf-nom').value.trim(), conversa = $('pf-conversa').value.trim(), carpeta = $('pf-carpeta').value.trim();
    if (!nom) { posaText('pf-error', 'Posa-li un nom.'); return; }
    var cos = { nom: nom, icona: fitxa.icona, color: fitxa.color, grup: fitxa.grup };
    if (projecteObert) cos.id = projecteObert;
    if (conversa !== fitxa.conversa) cos.conversa = conversa;
    if (carpeta !== fitxa.carpeta) cos.carpeta = carpeta;
    api('api/projectes/desa', cos).then(function (r) {
      if (!r || !r.ok) { posaText('pf-error', (r && r.error) || 'No s’ha pogut desar: l’ordinador no respon.'); $('projecte').scrollTop = 0; return; }
      tancaFitxa();
      if (grupObert && cos.grup !== grupObert) { grupObert = cos.grup; LS.set('grup', grupObert); }
      rebLlista(r);
    });
  });
  $('pf-amaga').addEventListener('click', function () {
    if (!arma(this)) { this.textContent = 'Toca-ho un altre cop'; return; }
    var id = projecteObert;
    tancaFitxa();
    api('api/projectes/esborra', { id: id }).then(rebLlista);
  });

  // ───────────────────────── Botons ─────────────────────────
  // Surten al costat del rellotge.
  // Amb el llapis de baix (o mantenint premut un botó) s'editen: tocar per canviar, arrossegar per moure.
  var editant = false, arrossegant = false, taulerPendent = false, ignoraClic = 0;

  function paginaTauler(id) { return E.tauler.pagines.filter(function (p) { return p.id === id; })[0]; }
  function botoAmbId(id) {
    var r = null;
    E.tauler.pagines.forEach(function (p) { p.botons.forEach(function (b, i) { if (b && b.id === id) r = { boto: b, pagina: p.id, lloc: i }; }); });
    return r;
  }
  function dinsTecla(b) {
    var ic = document.getElementById('i-' + b.icona) ? b.icona : 'web';
    return (b.imatge ? '<img src="' + esc(b.imatge) + '" alt="">' : icona(ic)) +
      (b.nom ? '<span class="nom">' + esc(b.nom) + '</span>' : '') + '<span class="confirma">' + icona('comprova') + '</span>';
  }
  function pintaTauler(el, pagina) {
    if (!pagina) { el.innerHTML = ''; return; }
    el.dataset.pagina = pagina.id;
    if (!editant && !pagina.botons.some(Boolean)) {
      el.innerHTML = '<p class="buit"><b>Aquí encara no hi ha cap botó.</b><br>Toca el llapis de baix a la dreta per afegir-n’hi.</p>';
      return;
    }
    el.innerHTML = pagina.botons.map(function (b, i) {
      if (!b) return '<button class="lloc-buit" data-lloc="' + i + '" aria-label="Afegeix un botó"' + (editant ? '' : ' tabindex="-1" aria-hidden="true"') + '>' + icona('mes') + '</button>';
      return '<button class="tecla' + (b.color ? ' c-' + esc(b.color) : '') + '" data-lloc="' + i + '" data-id="' + esc(b.id) + '"' + (b.nom ? '' : ' aria-label="Botó sense nom"') + '>' + dinsTecla(b) + '</button>';
    }).join('');
  }
  function pintaTaulers() {
    if (arrossegant) { taulerPendent = true; return; }
    pintaTauler($('tauler-inici'), E.tauler.pagines[0]);
  }
  function posaTauler(t) { E.tauler = t; pintaTaulers(); }
  function rebTauler(r) {
    if (r && r.tauler) posaTauler(r.tauler);
    else avisaError('No s’ha pogut desar', r);
    return r;
  }
  function avisaError(titol, r) {
    mostraAvis({ tipus: 'espera', icona: 'avis', titol: titol, text: (r && r.error) || 'L’ordinador no respon.', pagina: E.pagina });
  }

  function posaEditant(si) {
    editant = si;
    $('app').classList.toggle('editant', si);
    $('b-edita').setAttribute('aria-pressed', String(si));
    $('b-edita').setAttribute('aria-label', si ? 'Acaba d’editar els botons' : 'Edita els botons');
    $('b-edita').innerHTML = icona(si ? 'comprova' : 'llapis');
    pintaTaulers();
    pintaProjectes();
  }
  $('b-edita').addEventListener('click', function () {
    if (!editant && E.pagina !== P.guaita && E.pagina !== P.projectes) vesA(P.guaita, true);
    posaEditant(!editant);
  });

  function premBoto(el) {
    var t = botoAmbId(el.dataset.id);
    if (!t) return;
    if (ajustos.vibra && navigator.vibrate) navigator.vibrate(15);
    api('api/boto', { id: t.boto.id }).then(function (r) {
      var ok = !!(r && r.ok);
      // El tauler es pot haver tornat a pintar: es busca el botó que hi ha ara.
      var ara_ = document.querySelector('.tauler .tecla[data-id="' + t.boto.id + '"]');
      if (ara_) {
        ara_.classList.remove('fet', 'error');
        ara_.classList.add(ok ? 'fet' : 'error');
        setTimeout(function () { ara_.classList.remove('fet', 'error'); }, 1400);
      }
      if (!ok) avisaError(t.boto.nom || 'Aquest botó no ha funcionat', r);
    });
  }

  [$('tauler-inici')].forEach(function (el) {
    var toc = null;
    function sota(ev) {
      var x = document.elementFromPoint(ev.clientX, ev.clientY);
      x = x && x.closest('[data-lloc]');
      return x && el.contains(x) ? x : null;
    }
    function neteja() { [].forEach.call(el.querySelectorAll('.damunt'), function (x) { x.classList.remove('damunt'); }); }
    el.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    el.addEventListener('pointerdown', function (ev) {
      var b = ev.target.closest('.tecla');
      if (!b || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
      toc = { el: b, id: b.dataset.id, x: ev.clientX, y: ev.clientY, mou: false };
      if (!editant) toc.llarg = setTimeout(function () { toc = null; ignoraClic = Date.now() + 1500; posaEditant(true); }, 650);
    });
    el.addEventListener('pointermove', function (ev) {
      if (!toc) return;
      var dx = ev.clientX - toc.x, dy = ev.clientY - toc.y;
      if (!toc.mou) {
        if (Math.abs(dx) + Math.abs(dy) < 12) return;
        if (!editant) { clearTimeout(toc.llarg); toc = null; return; }
        toc.mou = arrossegant = true;
        toc.el.classList.add('arrossega');
        try { el.setPointerCapture(ev.pointerId); } catch (e) {}
      }
      toc.el.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      neteja();
      var x = sota(ev);
      if (x) x.classList.add('damunt');
    });
    function acaba(ev) {
      if (!toc) return;
      var t = toc;
      toc = null;
      clearTimeout(t.llarg);
      if (!t.mou) return;
      ignoraClic = Date.now() + 400;
      var x = ev.type === 'pointerup' ? sota(ev) : null, lloc = x ? Number(x.dataset.lloc) : null;
      arrossegant = false;
      t.el.classList.remove('arrossega');
      t.el.style.transform = '';
      neteja();
      if (lloc != null && x !== t.el) api('api/botons/mou', { id: t.id, pagina: el.dataset.pagina, lloc: lloc }).then(rebTauler);
      if (taulerPendent) { taulerPendent = false; pintaTaulers(); }
    }
    el.addEventListener('pointerup', acaba);
    el.addEventListener('pointercancel', acaba);
    el.addEventListener('click', function (ev) {
      if (Date.now() < ignoraClic) { ignoraClic = 0; return; }
      var b = ev.target.closest('[data-lloc]');
      if (!b) return;
      if (editant) obreEditor(el.dataset.pagina, Number(b.dataset.lloc), b.dataset.id);
      else if (b.dataset.id) premBoto(b);
    });
  });

  // Esborrar demana un segon toc.
  function arma(b) {
    if (b.classList.contains('perill')) return true;
    b.classList.add('perill');
    b.textContent = 'Toca-ho un altre cop per esborrar';
    return false;
  }
  function desarma(b, text) { b.classList.remove('perill'); b.textContent = text; }

  // ───────────────────────── Editor d'un botó ─────────────────────────
  var TIPUS_BOTO = [
    ['chrome', 'Perfil de Chrome', 'chrome'], ['programa', 'Programa', 'finestres'], ['web', 'Web', 'web'], ['carpeta', 'Carpeta o fitxer', 'carpeta'],
    ['tecles', 'Tecles', 'teclat'], ['text', 'Escriu un text', 'text'], ['accio', 'Volum, música…', 'volum-amunt'],
  ];
  var ACCIONS_BOTO = [
    ['play', 'Reprodueix o pausa', 'play'], ['seguent', 'Cançó següent', 'seguent'], ['anterior', 'Cançó anterior', 'anterior'], ['silenci', 'Silenci', 'silenci'],
    ['volum-avall', 'Volum −', 'volum-avall'], ['volum-amunt', 'Volum +', 'volum-amunt'], ['bloquejar', 'Bloqueja', 'cadenat'], ['apagar-pantalla', 'Apaga la pantalla', 'pantalla'],
    ['captura', 'Captura de pantalla', 'captura'], ['escriptori', 'Mostra l’escriptori', 'pantalla'], ['finestres', 'Totes les finestres', 'finestres'], ['tanca-finestra', 'Tanca la finestra', 'creu'],
  ];
  var ICONES_BOTO = ['chrome', 'claude', 'web', 'escola', 'aula', 'persona', 'grup', 'casa', 'correu', 'calendari', 'xat', 'carpeta', 'carpeta-nuvol', 'doc', 'taula', 'llibre',
    'llapis', 'calculadora', 'impressora', 'imatge', 'camera', 'video', 'musica', 'micro', 'terminal', 'codi', 'branca', 'cub', 'joc', 'muntanya', 'bici', 'cor',
    'estrella', 'diners', 'cerca', 'enllac', 'teclat', 'text', 'captura', 'finestres', 'pantalla', 'graella', 'llamp', 'sol', 'lluna', 'cadenat', 'comprova', 'creu',
    'play', 'anterior', 'seguent', 'silenci', 'volum-avall', 'volum-amunt', 'ajustos', 'reinicia'];
  var COLORS_BOTO = ['', 'turquesa', 'blau', 'lila', 'rosa', 'vermell', 'taronja', 'groc', 'verd'];
  var NOMS_COLOR = { '': 'Neutre' };
  var TECLES = [['space', 'Espai'], ['enter', 'Retorn'], ['esc', 'Esc'], ['tab', 'Tabulador'], ['backspace', 'Retrocés'], ['delete', 'Supr'], ['insert', 'Inserir'],
    ['left', 'Fletxa esquerra'], ['right', 'Fletxa dreta'], ['up', 'Fletxa amunt'], ['down', 'Fletxa avall'], ['home', 'Inici'], ['end', 'Fi'], ['pageup', 'Re Pàg'], ['pagedown', 'Av Pàg'],
    ['printscreen', 'Impr Pant'], ['plus', '+'], ['minus', '−'], ['comma', ','], ['period', '.']];
  // La icona s'endevina pel nom o l'adreça; sempre es pot canviar.
  var ENDEVINA = [[/claude|anthropic/i, 'claude'], [/gmail|outlook|mail|correu/i, 'correu'], [/calend/i, 'calendari'], [/classroom|moodle|alexia/i, 'aula'], [/drive|onedrive/i, 'carpeta-nuvol'],
    [/sheet|excel|full de càlcul/i, 'taula'], [/docs\.google|word|document|pdf/i, 'doc'], [/spotify|music|música/i, 'musica'], [/youtube|video|vídeo|zoom|meet|obs/i, 'video'], [/github|git/i, 'branca'],
    [/visual studio|vs code|codi/i, 'codi'], [/terminal|powershell|símbol del sistema|command/i, 'terminal'], [/bambu|blender|fusion|cura|creality|orca|3d/i, 'cub'], [/steam|game|xbox|joc/i, 'joc'],
    [/calculador|calculator/i, 'calculadora'], [/whatsapp|telegram|teams|slack|discord/i, 'xat'], [/foto|photo|canva|paint/i, 'imatge'], [/strava|bike|bici/i, 'bici'], [/wikiloc|muntanya/i, 'muntanya'],
    [/explora|explorer|fitxers/i, 'carpeta'], [/config|settings/i, 'ajustos'], [/chrome/i, 'chrome']];

  var ed = null, cataleg = null;
  function opcions(llista, triat) {
    return llista.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[0] === triat ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('');
  }
  function nomPerfil(p) { return p.nom + (p.correu ? ' · ' + p.correu : ''); }

  function obreEditor(pagina, lloc, id) {
    var t = id && botoAmbId(id), b = t ? t.boto : null;
    ed = b
      ? { id: b.id, pagina: pagina, lloc: lloc, tipus: b.tipus, accio: Object.assign({}, b.accio), icona: b.icona, color: b.color || '', imatge: b.imatge || '', nomTeu: true, iconaTeva: true }
      : { id: null, pagina: pagina, lloc: lloc, tipus: 'chrome', accio: {}, icona: 'chrome', color: '', imatge: '', nomTeu: false, iconaTeva: false };
    posaText('ed-titol', b ? 'Canvia el botó' : 'Botó nou');
    posaText('ed-error', '');
    $('ed-nom').value = b ? b.nom : '';
    $('ed-esborra').hidden = !b;
    desarma($('ed-esborra'), 'Esborra');
    $('ed-desa').disabled = false;
    $('editor').hidden = false;
    $('editor').scrollTop = 0;
    pintaTipus(); pintaCamps(); pintaAspecte();
    // Els perfils i els programes es demanen cada vegada: si n'has afegit un, ja hi surt.
    var meu = ed;
    api('api/botons/cataleg', {}).then(function (r) {
      if (r && r.perfils) cataleg = r;
      else if (!cataleg) { cataleg = { perfils: [], programes: [] }; posaText('ed-error', 'No he pogut llegir els programes de l’ordinador.'); }
      if (ed !== meu) return;
      if (ed.tipus === 'chrome' || ed.tipus === 'web' || ed.tipus === 'programa') { llegeixCamps(); pintaCamps(); suggereix(); }
    });
  }
  function pintaTipus() {
    // Una ordre escrita a mà a l'ordinador: es pot moure i canviar d'aspecte, però no de contingut.
    $('ed-tipus').hidden = ed.tipus === 'propi';
    $('ed-tipus').innerHTML = TIPUS_BOTO.map(function (t) {
      return '<button type="button" data-tipus="' + t[0] + '" aria-pressed="' + (t[0] === ed.tipus) + '">' + icona(t[2]) + t[1] + '</button>';
    }).join('');
  }
  function campWebs(etiqueta) {
    return '<label class="camp ample"><span class="etiqueta">' + etiqueta + '</span><textarea id="ec-webs" spellcheck="false" autocapitalize="off" placeholder="classroom.google.com">' + esc((ed.accio.webs || []).join('\n')) + '</textarea></label>' +
      '<p class="ed-nota">Una adreça a cada línia. Si n’hi poses més d’una, s’obren totes de cop.</p>';
  }
  function campPerfil(etiqueta, buit) {
    if (!cataleg) return '<p class="ed-nota">Llegint els perfils de Chrome…</p>';
    var l = cataleg.perfils.map(function (p) { return [p.id, nomPerfil(p)]; });
    if (ed.accio.perfil && !l.some(function (x) { return x[0] === ed.accio.perfil; })) l.push([ed.accio.perfil, ed.accio.perfil]);
    if (!l.length) return buit ? '' : '<p class="ed-nota">No trobo cap perfil de Chrome en aquest ordinador.</p>';
    if (buit) l.unshift(['', buit]);
    return '<label class="camp ample"><span class="etiqueta">' + etiqueta + '</span><select id="ec-perfil">' + opcions(l, ed.accio.perfil || '') + '</select></label>';
  }
  function pintaCamps() {
    var a = ed.accio, h = '';
    if (ed.tipus === 'chrome') h = campPerfil('Quin perfil') + campWebs('Webs que hi vols obrir (opcional)');
    else if (ed.tipus === 'web') h = campWebs('Adreça') + campPerfil('Amb quin navegador', 'El navegador de sempre');
    else if (ed.tipus === 'programa') h = '<label class="camp ample"><span class="etiqueta">Busca un programa</span><input id="ec-cerca" type="text" placeholder="Claude, Word, Spotify…"></label><ul class="ed-llista" id="ec-programes"></ul>';
    else if (ed.tipus === 'carpeta') h = '<label class="camp ample"><span class="etiqueta">Ruta a l’ordinador</span><input id="ec-cami" type="text" spellcheck="false" autocapitalize="off" placeholder="C:\\Claude" value="' + esc(a.cami || '') + '"></label>' +
      '<p class="ed-nota">A l’Explorador de Windows, fes clic amb el botó dret a la carpeta o al fitxer i tria «Copia com a camí d’accés».</p>';
    else if (ed.tipus === 'tecles') {
      var parts = String(a.tecles || '').split('+'), lletres = [];
      for (var i = 65; i < 91; i++) lletres.push([String.fromCharCode(i + 32), String.fromCharCode(i)]);
      for (i = 0; i < 10; i++) lletres.push([String(i), String(i)]);
      for (i = 1; i <= 24; i++) lletres.push(['f' + i, 'F' + i]);
      h = '<div class="tria tria-petita" id="ec-mods">' + [['ctrl', 'Ctrl'], ['shift', 'Maj'], ['alt', 'Alt'], ['win', 'Windows']].map(function (m) {
        return '<button type="button" data-mod="' + m[0] + '" aria-pressed="' + (parts.indexOf(m[0]) >= 0) + '">' + m[1] + '</button>';
      }).join('') + '</div><label class="camp ample"><span class="etiqueta">I la tecla</span><select id="ec-tecla">' + opcions([['', 'Tria una tecla']].concat(TECLES, lletres), a.tecles ? parts[parts.length - 1] : '') + '</select></label>' +
        '<p class="ed-nota">Es premen a la finestra que tinguis davant a l’ordinador.</p>';
    } else if (ed.tipus === 'text') h = '<label class="camp ample"><span class="etiqueta">Text</span><textarea id="ec-text" lang="ca">' + esc(a.text || '') + '</textarea></label>' +
      '<button type="button" class="opcio" role="switch" id="ec-retorn" aria-checked="' + !!a.retorn + '"><span>Prem Retorn després</span><span class="commutador" aria-hidden="true"></span></button>' +
      '<p class="ed-nota">S’escriu on tinguis el cursor a l’ordinador. Va bé per a una resposta que repeteixes sovint o per a un encàrrec per a Claude.</p>';
    else if (ed.tipus === 'accio') h = '<div class="tria" id="ec-accions">' + ACCIONS_BOTO.map(function (x) {
      return '<button type="button" data-accio="' + x[0] + '" aria-pressed="' + (x[0] === a.accio) + '">' + icona(x[2], /^(play|seguent|anterior)$/.test(x[2])) + x[1] + '</button>';
    }).join('') + '</div>';
    else if (ed.tipus === 'propi') h = '<p class="ed-nota">Aquest botó fa una ordre escrita a mà a l’ordinador:</p><pre class="diag">' + esc(a.ordre || a.obre) + '</pre><p class="ed-nota">Des d’aquí en pots canviar el nom, l’aspecte i el lloc.</p>';
    $('ed-camps').innerHTML = h;
    if (ed.tipus === 'programa') pintaProgrames();
  }
  function pintaProgrames() {
    var ul = $('ec-programes'), q = $('ec-cerca').value.trim().toLowerCase();
    if (!cataleg) { ul.innerHTML = '<li class="buit">Llegint els programes de l’ordinador…</li>'; return; }
    var l = cataleg.programes.filter(function (p) { return p.nom.toLowerCase().indexOf(q) >= 0; });
    ul.innerHTML = l.map(function (p) {
      return '<li><button type="button" data-app="' + esc(p.id) + '" aria-pressed="' + (p.id === ed.accio.app) + '">' + esc(p.nom) + '</button></li>';
    }).join('') || '<li class="buit">' + (cataleg.programes.length ? 'Cap programa no es diu així.' : 'No he pogut llegir els programes d’aquest ordinador.') + '</li>';
    if (!q && ed.accio.app) { var t = ul.querySelector('[aria-pressed="true"]'); if (t) ul.scrollTop = t.offsetTop - ul.offsetTop; }
  }
  // Els camps que es veuen → ed.accio
  function llegeixCamps() {
    var a = ed.accio, v = function (id) { var x = $(id); return x ? x.value : undefined; };
    if ($('ec-webs')) a.webs = v('ec-webs').split(/\s+/).filter(Boolean);
    if ($('ec-perfil')) a.perfil = v('ec-perfil');
    if ($('ec-cami')) a.cami = v('ec-cami').trim();
    if ($('ec-text')) a.text = v('ec-text');
    if ($('ec-tecla')) {
      var mods = [].map.call(document.querySelectorAll('#ec-mods [aria-pressed="true"]'), function (b) { return b.dataset.mod; });
      a.tecles = v('ec-tecla') ? mods.concat(v('ec-tecla')).join('+') : '';
    }
  }
  // Mentre no hi escriguis tu, el nom i la icona surten del que has triat.
  function suggereix() {
    llegeixCamps();
    var a = ed.accio, nom = '', ic = (TIPUS_BOTO.filter(function (t) { return t[0] === ed.tipus; })[0] || [])[2], pista = '';
    if (ed.tipus === 'chrome' || ed.tipus === 'web') {
      var web = (a.webs || [])[0] || '';
      var host = web.replace(/^https?:\/\//, '').split('/')[0].replace(/^www\./, '');
      var perfil = cataleg && cataleg.perfils.filter(function (p) { return p.id === a.perfil; })[0];
      if (ed.tipus === 'chrome') { nom = perfil ? 'Chrome ' + perfil.nom : ''; }
      else if (host) { nom = host.split('.')[0]; nom = nom.charAt(0).toUpperCase() + nom.slice(1); pista = web; }
    } else if (ed.tipus === 'programa') {
      var app = cataleg && cataleg.programes.filter(function (p) { return p.id === a.app; })[0];
      nom = pista = app ? app.nom : '';
    } else if (ed.tipus === 'carpeta') nom = (a.cami || '').replace(/"/g, '').replace(/[\\/]+$/, '').split(/[\\/]/).pop();
    else if (ed.tipus === 'accio') {
      var ac = ACCIONS_BOTO.filter(function (x) { return x[0] === a.accio; })[0];
      if (ac) { nom = ac[1]; ic = ac[2]; }
    } else if (ed.tipus === 'tecles') {
      var noms = { ctrl: 'Ctrl', shift: 'Maj', alt: 'Alt', win: 'Win' };
      nom = (a.tecles || '').split('+').map(function (k) { return noms[k] || (TECLES.filter(function (t) { return t[0] === k; })[0] || [])[1] || k.toUpperCase(); }).join('+');
    } else if (ed.tipus === 'text') nom = (a.text || '').trim().split(/\s+/).slice(0, 3).join(' ');
    ENDEVINA.some(function (x) { if (pista && x[0].test(pista)) { ic = x[1]; return true; } });
    if (!ed.nomTeu) $('ed-nom').value = nom.slice(0, 40);
    if (!ed.iconaTeva && ic) ed.icona = ic;
    pintaAspecte();
  }
  function pintaAspecte() {
    $('ed-colors').innerHTML = COLORS_BOTO.map(function (c) {
      return '<button type="button" class="' + (c ? 'c-' + c : '') + '" data-color="' + c + '" aria-label="' + (NOMS_COLOR[c] || c) + '" aria-pressed="' + (c === ed.color) + '"><i></i></button>';
    }).join('');
    $('ed-icones').innerHTML = ICONES_BOTO.map(function (i) {
      return '<button type="button" data-icona="' + i + '" aria-label="' + i + '" aria-pressed="' + (!ed.imatge && i === ed.icona) + '">' + icona(i) + '</button>';
    }).join('');
    pintaMostra();
  }
  function pintaMostra() {
    var m = $('ed-mostra');
    m.className = 'tecla ed-mostra' + (ed.color ? ' c-' + ed.color : '');
    m.innerHTML = dinsTecla({ icona: ed.icona, imatge: ed.imatge, nom: $('ed-nom').value.trim() });
  }

  $('ed-tipus').addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (!b) return;
    llegeixCamps();
    ed.tipus = b.dataset.tipus;
    posaText('ed-error', '');
    pintaTipus(); pintaCamps(); suggereix();
  });
  $('ed-camps').addEventListener('input', function (ev) { if (ev.target.id === 'ec-cerca') pintaProgrames(); else suggereix(); });
  $('ed-camps').addEventListener('change', suggereix);
  $('ed-camps').addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.app || b.dataset.accio) {
      if (b.dataset.app) ed.accio.app = b.dataset.app; else ed.accio.accio = b.dataset.accio;
      [].forEach.call($('ed-camps').querySelectorAll('[aria-pressed]'), function (x) { x.setAttribute('aria-pressed', String(x === b)); });
    } else if (b.dataset.mod) b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
    else if (b.id === 'ec-retorn') { ed.accio.retorn = !ed.accio.retorn; b.setAttribute('aria-checked', String(ed.accio.retorn)); }
    suggereix();
  });
  $('ed-nom').addEventListener('input', function () { ed.nomTeu = !!this.value; pintaMostra(); });
  $('ed-colors').addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (b) { ed.color = b.dataset.color; pintaAspecte(); }
  });
  $('ed-icones').addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (b) { ed.icona = b.dataset.icona; ed.imatge = ''; ed.iconaTeva = true; pintaAspecte(); }
  });
  $('ed-fitxer').addEventListener('change', function () {
    var f = this.files[0], meu = ed;
    this.value = '';
    if (!f) return;
    var url = URL.createObjectURL(f), img = new Image();
    img.onload = function () {
      URL.revokeObjectURL(url);
      if (ed !== meu) return;
      // Petita: ha de viatjar per la wifi cada cop que s'obre el panell.
      var n = 160, k = Math.min(n / img.width, n / img.height, 1) || 1, c = document.createElement('canvas');
      c.width = Math.max(1, Math.round((img.width || n) * k)); c.height = Math.max(1, Math.round((img.height || n) * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      var d = c.toDataURL('image/png');
      if (d.length > 85000) d = c.toDataURL('image/jpeg', .85);
      ed.imatge = d;
      pintaAspecte();
    };
    img.onerror = function () { URL.revokeObjectURL(url); posaText('ed-error', 'No puc obrir aquesta imatge. Prova-ho amb un PNG o un JPG.'); };
    img.src = url;
  });
  function tancaEditor() { ed = null; $('editor').hidden = true; }
  $('ed-tanca').addEventListener('click', tancaEditor);
  $('ed-esborra').addEventListener('click', function () {
    if (arma(this)) api('api/botons/esborra', { id: ed.id }).then(rebTauler).then(function (r) { if (r && r.ok) tancaEditor(); });
  });
  $('ed-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    llegeixCamps();
    posaText('ed-error', '');
    $('ed-desa').disabled = true;
    var meu = ed, pagina = E.tauler.pagines[0].id;
    api('api/botons/desa', {
      pagina: pagina, lloc: pagina === ed.pagina ? ed.lloc : null,
      boto: { id: ed.id, nom: $('ed-nom').value.trim(), icona: ed.icona, color: ed.color, imatge: ed.imatge, tipus: ed.tipus, accio: ed.accio },
    }).then(function (r) {
      $('ed-desa').disabled = false;
      if (r && r.ok) { posaTauler(r.tauler); if (ed === meu) tancaEditor(); return; }
      posaText('ed-error', (r && r.error) || 'L’ordinador no respon. Torna-ho a provar.');
      $('editor').scrollTop = 0;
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
    if (E.pagina === P.focus) carena($('f-carena'), 1 - r / tot, .06);
    $('f-play-icona').innerHTML = '<use href="#i-' + (F.corrent ? 'pausa' : 'play') + '"/>';
    $('f-play').setAttribute('aria-label', F.corrent ? 'Pausa' : 'Comença');
  }
  function tickFocus() {
    if (F.corrent && restantF() <= 0) return fiFocus();
    if (E.pagina === P.focus || F.corrent) pintaFocus();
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
      pagina: P.focus,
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
  function nomSessio(s) { var p = s.nom ? null : projecteDeSessio(s); return s.nom || (p ? p.nom : s.projecte); }
  function pintaClaude() {
    var c = E.claude, pes = { espera: 0, treballant: 1, acabada: 2, preparada: 3 };
    var vives = c.sessions.slice().sort(function (a, b) { return (pes[a.estat] - pes[b.estat]) || (b.darrer - a.darrer); });
    $('sessions').innerHTML = vives.length ? vives.map(function (s) {
      var diu = s.estat === 'acabada' ? s.resum || s.encarrec : s.estat === 'preparada' ? '' : s.fent || s.encarrec;
      return '<li class="sessio"><span class="estat ' + s.estat + '">' + (NOMS_ESTAT[s.estat] || s.estat) + (s.estat === 'acabada' ? ' ' + fmtFa(s.darrer) : '') + '</span>' +
        '<span class="projecte">' + esc(nomSessio(s)) + '</span>' + (diu ? '<span class="diu">' + esc(diu) + '</span>' : '') + '</li>';
    }).join('') : c.enllacat ? '<li class="buit"><b>Ara mateix no hi ha res en marxa.</b><br>Aquí surt el que Claude fa a l’ordinador. Les converses del núvol no hi poden sortir.</li>' : '';
    $('c-remot').setAttribute('aria-checked', String(!!c.remot));
    $('c-enllacar').hidden = !!c.enllacat;
    posaText('c-ordre', E.fitxa.so === 'Windows' ? 'npm.cmd run hooks' : 'npm run hooks');
    pintaDesti();
    pintaSeguiment();

    // Línia petita a la pàgina d'inici: la sessió que més importa ara.
    var s = vives[0];
    var mini = $('fe-claude');
    if (s && (s.estat !== 'acabada' || ara() - s.darrer < 15 * 60e3) && s.estat !== 'preparada') {
      mini.hidden = false;
      $('cm-punt').className = 'punt-estat ' + s.estat;
      posaText('cm-text', nomSessio(s) + ' · ' + (s.estat === 'acabada' ? 'ha acabat ' + fmtFa(s.darrer) : (s.fent || NOMS_ESTAT[s.estat])));
    } else {
      mini.hidden = true;
    }
    posaText('nit-sota', s && s.estat === 'treballant' ? 'Claude treballant · ' + nomSessio(s) : s && s.estat === 'espera' ? 'Claude t’espera · ' + nomSessio(s) : '');
    $('nit-sota').classList.toggle('viu', !!(s && s.estat === 'espera'));
    pintaAvisador();
    pintaPermis();
    retiraMissatges();
  }
  function pintaAvisador() {
    $('avisador-claude').hidden = !(E.avisosNoVistos > 0 || pendentsVius().length);
  }
  $('c-remot').addEventListener('click', function () {
    E.claude.remot = !E.claude.remot;
    pintaClaude();
    api('api/claude/remot', { remot: E.claude.remot });
  });

  // ── Com van totes les converses, també les del núvol ──
  var GRUPS_SEGUIMENT = [['treballant', 'Treballant ara'], ['acabat', 'Acabats de fa poc'], ['pendent', 'Per més endavant']];
  function filaSeguiment(f, diu) {
    return '<li><button class="sg-fila" data-id="' + esc(f.id) + '"><span class="sg-nom">' + esc(f.titol) + '</span>' +
      (f.projecte === 'Converses soltes' ? '' : '<span class="sg-de">' + esc(f.projecte) + '</span>') + (diu ? '<span class="sg-diu">' + esc(diu) + '</span>' : '') + '</button></li>';
  }
  function pintaSeguiment() {
    var s = E.seguiment, actiu = !!(s && s.actiu);
    $('claude').classList.toggle('amb-seguiment', actiu);
    if (!actiu) return;
    var esperen = s.fils.filter(function (f) { return f.estat === 'espera'; });
    posaText('sg-titol', esperen.length ? 'T’esperen a tu · ' + esperen.length : 'No t’espera res');
    var darrer = Math.max.apply(null, s.fonts.map(function (x) { return x.actualitzat; }).concat(0));
    posaText('sg-quan', darrer ? 'Actualitzat ' + fmtFa(darrer) : '');
    $('sg-espera').innerHTML = esperen.map(function (f) { return filaSeguiment(f, f.falta || f.que); }).join('') ||
      '<li class="buit"><b>Ho tens tot contestat.</b><br>Quan una conversa necessiti alguna cosa teva, sortirà aquí.</li>';

    // El que Claude fa en aquest ordinador es veu a l'instant: va dins de «Treballant ara».
    var locals = E.claude.sessions.filter(function (x) { return x.estat === 'treballant' || x.estat === 'espera'; });
    var html = GRUPS_SEGUIMENT.map(function (g) {
      var fils = s.fils.filter(function (f) { return f.estat === g[0]; });
      var viu = g[0] === 'treballant' ? locals.map(function (x) {
        return '<li><button class="sg-fila" data-sessio="' + esc(x.id) + '"><span class="sg-nom">' + esc(nomSessio(x)) + '</span><span class="sg-de">A l’ordinador</span>' +
          '<span class="sg-diu">' + esc(x.fent || x.encarrec || NOMS_ESTAT[x.estat]) + '</span></button></li>';
      }).join('') : '';
      var n = fils.length + (viu ? locals.length : 0);
      if (!n) return g[0] === 'treballant' ? '<div class="cap"><span class="etiqueta">' + g[1] + '</span></div><p class="buit">Ara mateix, res.</p>' : '';
      return '<div class="cap"><span class="etiqueta">' + g[1] + ' · ' + n + '</span></div><ul class="sg-llista ' + g[0] + '">' + viu +
        fils.map(function (f) { return filaSeguiment(f, g[0] === 'treballant' ? f.que : ''); }).join('') + '</ul>';
    }).join('');
    var vells = s.fonts.filter(function (x) { return !(ara() - x.actualitzat < 26 * 3600e3); }).map(function (x) { return x.nom; });
    if (vells.length) html += '<p class="sg-avis">Sense notícies des de fa més d’un dia: ' + esc(vells.join(', ')) + '.</p>';
    if (s.error) html += '<p class="sg-avis">' + esc(s.error) + '</p>';
    // Només es repinta si canvia: així no salta mentre s'hi desplaça el dit.
    if (pintaSeguiment._altres !== html) { pintaSeguiment._altres = html; $('sg-altres').innerHTML = html; }
  }
  $('claude').addEventListener('click', function (ev) {
    var b = ev.target.closest('.sg-fila');
    if (!b) return;
    var nom = b.querySelector('.sg-nom').textContent;
    b.classList.add('obrint');
    api(b.dataset.sessio ? 'api/claude/obre' : 'api/seguiment/obre', b.dataset.sessio ? { sessio: b.dataset.sessio } : { id: b.dataset.id }).then(function (r) {
      b.classList.remove('obrint');
      if (!r || !r.ok) avisaError('No he pogut obrir ' + nom, r);
    });
  });
  $('b-xaticlaut').addEventListener('click', function () {
    var b = this;
    b.classList.add('obrint');
    api('api/xaticlaut', {}).then(function (r) {
      b.classList.remove('obrint');
      if (!r || !r.ok) avisaError('No he pogut obrir XatiClaut', r);
    });
  });
  $('sg-parla').addEventListener('click', function () { $('claude').classList.add('parlant'); });
  $('sg-torna').addEventListener('click', function () { aturaEscolta(); $('claude').classList.remove('parlant'); });

  // ── Parlar amb un projecte ──
  var ambQui = LS.get('ambQui', null); // l'id del projecte, o null: una conversa nova
  function triaDesti(id) { ambQui = id; LS.set('ambQui', id); pintaDesti(); }
  function pintaDesti() {
    var tots = E.projectes.projectes || [], triat = ambQui ? projecteAmbId(ambQui) : null;
    if (!triat) ambQui = null;
    // Els que has obert fa menys; el triat hi és sempre.
    var xips = tots.filter(function (p) { return p.obert; }).sort(function (a, b) { return b.obert - a.obert; }).slice(0, 3);
    if (triat && xips.indexOf(triat) < 0) xips = [triat].concat(xips.slice(0, 2));
    xips.sort(function (a, b) { return a.nom.localeCompare(b.nom, 'ca'); });
    $('cp-qui').innerHTML = '<button data-id="" aria-pressed="' + !ambQui + '">' + icona('mes') + 'Conversa nova</button>' + xips.map(function (p) {
      return '<button data-id="' + esc(p.id) + '" aria-pressed="' + (p.id === ambQui) + '">' + icona(iconaProjecte(p)) + esc(p.nom) + '</button>';
    }).join('') + '<button data-tots="1">' + icona('graella') + 'Tots…</button>';
    posaText('cp-envia-text', enviant ? 'Enviant…' : triat ? 'Envia a ' + triat.nom : 'Comença');
    $('cp-text').placeholder = potParlar ? 'Toca «Parla» i digues què vols, o escriu aquí.' : 'Toca aquí i parla amb el micròfon del teclat, o escriu.';
    $('cp-parla').hidden = !potParlar;
  }
  function notaParla(text, error) {
    $('cp-nota').hidden = !text;
    $('cp-nota').classList.toggle('error', !!error);
    posaText('cp-nota', text);
  }
  var enviant = false;
  $('cp-qui').addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (!b) return;
    notaParla('');
    if (b.dataset.tots) { grupObert = ''; LS.set('grup', ''); pintaProjectes(); if (P.projectes != null) vesA(P.projectes, true); return; }
    triaDesti(b.dataset.id || null);
  });
  $('cp-envia').addEventListener('click', function () {
    aturaEscolta();
    var text = $('cp-text').value.trim(), p = ambQui && projecteAmbId(ambQui);
    if (enviant) return;
    if (!text) { notaParla('Encara no hi ha res per enviar.', true); return; }
    enviant = true;
    $('cp-envia').disabled = true;
    notaParla('');
    pintaDesti();
    api('api/projectes/envia', { id: ambQui, text: text, retorn: ajustos.envia }).then(function (r) {
      enviant = false;
      $('cp-envia').disabled = false;
      pintaDesti();
      if (r && r.ok) {
        $('cp-text').value = '';
        notaParla(r.nova ? 'La conversa nova és oberta a l’ordinador, amb el text a punt. Prem-hi Retorn per enviar-lo.' : (ajustos.envia ? 'Enviat a ' : 'Escrit a ') + p.nom + '.');
      } else notaParla((r && r.error) || 'No ho he pogut enviar. Comprova que Guaita és engegat a l’ordinador.', true);
    });
  });
  $('cp-parla').addEventListener('click', function () { escolta(VEU_CLAUDE); });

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
  var avisTimer = null, avisPagina = P.claude;
  function mostraAvis(a) {
    var el = $('avis');
    el.classList.toggle('espera', a.tipus === 'espera');
    $('avis-icona').innerHTML = '<use href="#i-' + (a.icona || (a.tipus === 'espera' ? 'avis' : 'comprova')) + '"/>';
    posaText('avis-titol', a.titol || '');
    posaText('avis-text', a.text || '');
    $('avis-text').hidden = !a.text;
    avisPagina = a.pagina == null ? P.claude : a.pagina;
    el.hidden = true; void el.offsetWidth; el.hidden = false;
    clearTimeout(avisTimer);
    avisTimer = setTimeout(function () { el.hidden = true; }, a.tipus === 'espera' ? 20000 : 10000);
  }
  $('avis').addEventListener('click', function () { $('avis').hidden = true; if (avisPagina >= 0) vesA(avisPagina, true); });

  // Els avisos de Claude surten en una finestra al mig i s'hi queden fins que els tanques.
  // Si n'arriben més, fan cua; un de nou de la mateixa sessió substitueix el que hi havia.
  var missatges = [];
  function mostraMissatge(a) {
    var clau = a.sessio || a.projecte;
    missatges = missatges.filter(function (m) { return m.clau !== clau; });
    missatges.push({ clau: clau, sessio: a.sessio, t: ara(), tipus: a.tipus, projecte: a.projecte });
    // Qui t'espera passa davant de qui ja ha acabat.
    missatges.sort(function (x, y) { return (x.tipus === 'espera' ? 0 : 1) - (y.tipus === 'espera' ? 0 : 1) || x.t - y.t; });
    pintaMissatge();
  }
  function pintaMissatge() {
    var m = missatges[0], el = $('missatge');
    if (!m) { el.hidden = true; return; }
    var espera = m.tipus === 'espera', mes = missatges.length - 1;
    el.classList.toggle('acabat', !espera);
    posaText('ms-que', espera ? 'T’espera' : 'Ha acabat');
    posaText('ms-projecte', nomAvis(m));
    posaText('ms-mes', mes > 0 ? 'I ' + mes + (mes === 1 ? ' avís més' : ' avisos més') : '');
    el.hidden = false;
  }
  function nomAvis(m) {
    var s = E.claude.sessions.filter(function (x) { return x.id === m.sessio; })[0];
    return s ? nomSessio(s) : m.projecte;
  }
  function tancaMissatge() { missatges.shift(); pintaMissatge(); }
  // Si ja has contestat a l'ordinador i Claude torna a treballar, l'avís sobra.
  function retiraMissatges() {
    if (!missatges.length) return;
    var abans = missatges.length;
    missatges = missatges.filter(function (m) {
      return !m.sessio || !E.claude.sessions.some(function (s) { return s.id === m.sessio && s.estat === 'treballant'; });
    });
    if (missatges.length !== abans) pintaMissatge();
  }
  $('ms-tanca').addEventListener('click', tancaMissatge);
  // Obre la conversa a l'ordinador i prou: la tauleta es queda on era.
  $('ms-obre').addEventListener('click', function () {
    var m = missatges[0];
    if (!m) return;
    tancaMissatge();
    api('api/claude/obre', { sessio: m.sessio }).then(function (r) { if (!r || !r.ok) avisaError('No he pogut obrir ' + nomAvis(m), r); });
  });
  $('missatge').addEventListener('click', function (ev) { if (ev.target === this) tancaMissatge(); });

  function rebAvis(a) {
    if (a.tipus === 'permis') return; // es mostra amb la capa de permís
    if (E.pagina !== P.claude) { E.avisosNoVistos++; pintaAvisador(); }
    despertaNit();
    if (a.tipus === 'acabat') {
      vibra([70, 90, 70]);
      so('acabat');
      mostraMissatge(a);
    } else if (a.tipus === 'espera') {
      vibra([200, 120, 200]);
      so('espera');
      mostraMissatge(a);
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

  // ───────────────────────── Canvi automàtic de pàgina ─────────────────────────
  // Tranquil: avisa amb 3 segons de compte enrere, espera si l'estàs fent servir
  // i no canvia més d'un cop per minut (excepte quan Claude t'espera).
  var canvi = null, darrerCanviAuto = 0, esperaCanvi = null;
  function paginaInici() {
    var d = new Date(), h = d.getHours(), wd = d.getDay();
    if (ajustos.regles.mati && wd >= 1 && wd <= 5 && h >= 7 && h < 9 && P.dia != null) return P.dia;
    return P.guaita;
  }
  function canviaA(pagina, motiu, urgent) {
    if (pagina == null || E.pagina === pagina) return;
    if (!$('missatge').hidden || !$('permis').hidden || !$('ajustos').hidden || !$('dictat').hidden || !$('clau').hidden || !$('projecte').hidden || !$('calendaris').hidden || !$('editor').hidden || editant) return;
    if (!$('nit').hidden && !urgent) return;
    if (!urgent && Date.now() - darrerCanviAuto < 60e3) return;
    if (Date.now() - darrerToc < 15e3) {
      clearTimeout(esperaCanvi);
      esperaCanvi = setTimeout(function () { canviaA(pagina, motiu, urgent); }, 10e3);
      return;
    }
    anulaCanvi();
    var queden = 3;
    canvi = { pagina: pagina };
    var pinta = function () { posaText('canvi-text', motiu + ' · canvio de pàgina en ' + queden); };
    pinta();
    $('canvi').hidden = false;
    canvi.rellotge = setInterval(function () {
      if (--queden > 0) return pinta();
      var p = canvi.pagina;
      anulaCanvi();
      darrerCanviAuto = Date.now();
      vesA(p, true);
    }, 1000);
  }
  function anulaCanvi() {
    if (canvi) clearInterval(canvi.rellotge);
    canvi = null;
    $('canvi').hidden = true;
  }
  $('canvi-queda').addEventListener('click', function () { anulaCanvi(); darrerCanviAuto = Date.now(); });
  $('canvi-ves').addEventListener('click', function () { var p = canvi && canvi.pagina; anulaCanvi(); darrerCanviAuto = Date.now(); if (p != null) vesA(p, true); });

  var cpuAltaDes = 0, cpuAvisada = false;
  function reglaCpu(v) {
    if (!ajustos.regles.cpu || v == null) return;
    if (v >= 90) {
      if (!cpuAltaDes) cpuAltaDes = Date.now();
      if (!cpuAvisada && Date.now() - cpuAltaDes > 15e3) { cpuAvisada = true; canviaA(P.sistema, 'El processador va al màxim'); }
    } else if (v < 75) {
      cpuAltaDes = 0; cpuAvisada = false;
    }
  }

  var citesAvisades = {};
  function reglaAgenda() {
    var t = ara();
    ((E.agenda && E.agenda.esdeveniments) || []).forEach(function (e) {
      var falta = e.inici - t, clau = e.inici + '|' + e.titol;
      if (e.diaSencer || falta <= 0 || falta > 5 * 60e3 + 2000 || citesAvisades[clau]) return;
      citesAvisades[clau] = true;
      vibra([120, 80, 120]);
      so('acabat');
      despertaNit();
      mostraAvis({ tipus: 'cita', icona: 'calendari', titol: 'D’aquí a ' + Math.max(1, Math.round(falta / 60e3)) + ' min: ' + e.titol, text: [fmtH(e.inici) + '–' + fmtH(e.fi), e.lloc].filter(Boolean).join(' · '), pagina: P.dia });
      if (ajustos.regles.agenda) canviaA(P.dia, 'Tens una cita');
    });
  }

  function rebMusica(m) {
    var abans = E.musica;
    E.musica = m;
    pintaMusica();
    if (ajustos.regles.musica && m && m.estat === 'sona' && (!abans || abans.estat !== 'sona')) canviaA(P.guaita, 'Comença a sonar ' + (m.titol || 'música'));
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
    if ($('nit').hidden === si) apunta('Mode nit: ' + (si ? 'sí' : 'no'));
    $('nit').hidden = !si;
    if (si) {
      mouNit();
      // Els primers segons diu què és, perquè no sembli que s'ha penjat; després s'apaga gairebé del tot.
      var aj = $('nit-ajuda');
      aj.classList.remove('esvaida');
      clearTimeout(posaNit._t);
      posaNit._t = setTimeout(function () { aj.classList.add('esvaida'); }, 12000);
    }
  }
  function mouNit() {
    // Es desplaça una mica cada minut perquè no quedi marcat a la pantalla.
    var u = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--u')) || 4;
    $('nit').style.setProperty('--nx', ((Math.random() * 2 - 1) * u * 6).toFixed(1) + 'px');
    $('nit').style.setProperty('--ny', ((Math.random() * 2 - 1) * u * 6).toFixed(1) + 'px');
  }
  function comprovaNit() {
    if (!$('nit').hidden) { mouNit(); return; }
    var lliure = $('permis').hidden && $('ajustos').hidden && $('clau').hidden && $('projecte').hidden && $('dictat').hidden && $('calendaris').hidden && $('editor').hidden && !editant;
    if (ajustos.nitAuto && esNit() && lliure && Date.now() - darrerToc > 5 * 60e3 && E.mode !== 'demo') posaNit(true);
  }
  function despertaNit() { if (!$('nit').hidden) { posaNit(false); darrerToc = Date.now(); } }
  $('b-nit').addEventListener('click', function () { posaNit(true); });
  $('nit').addEventListener('click', function () { posaNit(false); darrerToc = Date.now(); });

  // Si no es toca res en 3 minuts, torna a la pàgina d'inici.
  // Petit desplaçament de tot el panell cada 2 minuts, contra les marques a la pantalla.
  setInterval(function () {
    var lliure = $('permis').hidden && $('ajustos').hidden && $('projecte').hidden && $('dictat').hidden && $('calendaris').hidden && $('editor').hidden && !editant;
    var inici = paginaInici();
    if (E.pagina !== inici && lliure && Date.now() - darrerToc > 180e3 && !(E.pagina === P.focus && F.corrent)) vesA(inici, true);
    if (!E.marc) {
      $('app').style.setProperty('--dx', (Math.round(Math.random() * 4) - 2) + 'px');
      $('app').style.setProperty('--dy', (Math.round(Math.random() * 4) - 2) + 'px');
    }
  }, 120e3);

  // ───────────────────────── Pantalla encesa i completa ─────────────────────────
  // Que la pantalla no s'apagui: primer, l'API del navegador (només en connexions segures:
  // cable USB, localhost o la demo); si no hi és o no deixa, un vídeo negre de 2 segons,
  // mut i invisible, en bucle, que és el truc de sempre perquè el mòbil no s'adormi.
  var bloqueig = null, videoDespert = null;
  function mantenEncesa() {
    if (document.visibilityState !== 'visible') return;
    if ('wakeLock' in navigator && window.isSecureContext) {
      if (bloqueig) return;
      navigator.wakeLock.request('screen').then(function (b) {
        if (!bloqueig) apunta('Pantalla encesa: amb l’opció del navegador');
        bloqueig = b;
        b.addEventListener('release', function () { bloqueig = null; });
        if (videoDespert) videoDespert.pause();
      }).catch(despertaAmbVideo);
      return;
    }
    despertaAmbVideo();
  }
  function despertaAmbVideo() {
    if (bloqueig) return;
    if (!videoDespert) {
      videoDespert = document.createElement('video');
      videoDespert.setAttribute('muted', ''); videoDespert.muted = true;
      videoDespert.setAttribute('playsinline', ''); videoDespert.setAttribute('loop', '');
      videoDespert.setAttribute('aria-hidden', 'true');
      videoDespert.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:.01;pointer-events:none';
      ['webm', 'mp4'].forEach(function (f) { var s = document.createElement('source'); s.src = 'despert.' + f; s.type = 'video/' + f; videoDespert.appendChild(s); });
      document.body.appendChild(videoDespert);
    }
    var pr = videoDespert.play();
    if (pr && pr.then) pr.then(function () {
      if (despertaAmbVideo.estat !== 'ok') apunta('Pantalla encesa: amb el vídeo invisible');
      despertaAmbVideo.estat = 'ok';
    }, function (e) {
      if (despertaAmbVideo.estat !== 'error') apunta('El vídeo invisible no s’ha pogut engegar (' + (e && e.name) + '). Es tornarà a provar en tocar la pantalla.', true);
      despertaAmbVideo.estat = 'error';
    }); // sense toc previ, alguns navegadors no deixen: es torna a provar en tocar
  }
  function pantallaCompleta() {
    var el = document.documentElement;
    if (document.fullscreenElement || !el.requestFullscreen) return;
    el.requestFullscreen({ navigationUI: 'hide' }).then(function () {
      if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(function () {});
    }).catch(function () {});
  }
  var primerToc = true;
  document.addEventListener('pointerdown', function (ev) {
    darrerToc = Date.now();
    if (canvi && !(ev.target.closest && ev.target.closest('#canvi'))) anulaCanvi();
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

  // ───────────────────────── Dictat ─────────────────────────
  // El que dius al mòbil s'escriu a l'ordinador, on tinguis el cursor.
  // El botó de parlar només surt en connexió segura (cable USB); sense, es fa servir
  // el micròfon del teclat del mòbil, que funciona igual de bé en català.
  var Reconeixement = window.SpeechRecognition || window.webkitSpeechRecognition;
  var potParlar = !!Reconeixement && window.isSecureContext;
  var rec = null, escoltant = null, textBase = ''; // escoltant: el quadre que rep la veu, o null
  var VEU_DICTAT = { text: 'dictat-text', boto: 'dictat-micro', estat: 'dictat-estat', inici: 'Toca per parlar', seguir: 'Toca per continuar' };
  var VEU_CLAUDE = { text: 'cp-text', boto: 'cp-parla', estat: 'cp-estat', inici: 'Parla', seguir: 'Continua' };
  function obreDictat() {
    $('dictat').hidden = false;
    $('dictat-micro').hidden = !potParlar;
    $('dictat-estat').hidden = !potParlar;
    posaText('dictat-estat', 'Toca per parlar');
    $('dictat-retorn').setAttribute('aria-checked', String(!!ajustos.dictatRetorn));
    $('dictat-nota').innerHTML = potParlar
      ? 'Posa el cursor on vulguis escriure a l’ordinador (per exemple, a Claude Code), parla i prem <b>Envia</b>. La veu la transcriu Google, com el micròfon del teclat.'
      : 'Toca el quadre i parla amb el <b>micròfon del teclat</b> del mòbil. Després prem <b>Envia</b>: s’escriurà on tinguis el cursor a l’ordinador.';
  }
  function tancaDictat() { aturaEscolta(); $('dictat').hidden = true; }
  function aturaEscolta() {
    if (rec) { try { rec.stop(); } catch (e) {} }
    if (escoltant) $(escoltant.boto).classList.remove('escolta');
    escoltant = null;
  }
  function escolta(on) {
    if (escoltant) return aturaEscolta();
    var t = $(on.text);
    try {
      rec = new Reconeixement();
      rec.lang = 'ca-ES';
      rec.interimResults = true;
      rec.continuous = false; // a Android, el mode continu repeteix frases: millor frase a frase
      textBase = t.value ? t.value.replace(/\s*$/, ' ') : '';
      rec.onresult = function (ev) {
        var tot = '';
        for (var i = 0; i < ev.results.length; i++) tot += ev.results[i][0].transcript;
        t.value = textBase + tot.trim();
        t.scrollTop = t.scrollHeight;
      };
      rec.onerror = function (ev) {
        posaText(on.estat, on === VEU_CLAUDE ? 'Torna-hi' : ev.error === 'not-allowed' ? 'El navegador no deixa fer servir el micròfon' : ev.error === 'no-speech' ? 'No t’he sentit. Torna-hi' : 'El micròfon ha fallat');
      };
      rec.onend = function () {
        if (escoltant === on) escoltant = null;
        $(on.boto).classList.remove('escolta');
        if ($(on.estat).textContent === 'T’escolto…') posaText(on.estat, t.value ? on.seguir : on.inici);
      };
      rec.start();
      escoltant = on;
      $(on.boto).classList.add('escolta');
      posaText(on.estat, 'T’escolto…');
    } catch (e) {
      posaText(on.estat, on === VEU_CLAUDE ? 'Sense micròfon' : 'El micròfon no està disponible');
    }
  }
  function enviaDictat() {
    aturaEscolta();
    var text = $('dictat-text').value.trim();
    if (!text) { $('dictat-nota').textContent = 'Encara no hi ha res per enviar.'; return; }
    var b = $('dictat-envia');
    b.disabled = true;
    api('api/dictat', { text: text, retorn: !!ajustos.dictatRetorn }).then(function (r) {
      b.disabled = false;
      if (r && r.ok) {
        $('dictat-text').value = '';
        tancaDictat();
        mostraAvis({ tipus: 'acabat', titol: 'Escrit a l’ordinador', text: text.length > 90 ? text.slice(0, 89) + '…' : text, pagina: -1 });
      } else {
        $('dictat-nota').textContent = (r && r.error) || 'No he pogut enviar-ho. Comprova que Guaita és engegat a l’ordinador.';
      }
    });
  }
  $('b-dictat').addEventListener('click', obreDictat);
  $('dictat-tanca').addEventListener('click', tancaDictat);
  $('dictat-micro').addEventListener('click', function () { escolta(VEU_DICTAT); });
  $('dictat-envia').addEventListener('click', enviaDictat);
  $('dictat-retorn').addEventListener('click', function () {
    ajustos.dictatRetorn = !ajustos.dictatRetorn;
    this.setAttribute('aria-checked', String(ajustos.dictatRetorn));
    desaAjustos();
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
    var ambVideo = videoDespert && !videoDespert.paused;
    $('a-pantalla').innerHTML = bloqueig
      ? 'La pantalla es manté encesa mentre Guaita és obert.'
      : ambVideo
      ? 'La pantalla es manté encesa amb un vídeo invisible. Si tot i així s’apaga, a les opcions de desenvolupador d’Android activa la que la manté encesa mentre carrega (en anglès, <b>Stay awake</b>).'
      : 'Aquest navegador no pot mantenir la pantalla encesa per si sol. A les opcions de desenvolupador d’Android, activa la que manté la pantalla encesa mentre carrega (en anglès, <b>Stay awake</b>), o connecta’l per cable USB com explica el README.';
    $('a-vibra').setAttribute('aria-checked', String(ajustos.vibra));
    $('a-so').setAttribute('aria-checked', String(ajustos.so));
    $('a-envia').setAttribute('aria-checked', String(ajustos.envia));
    posaText('a-amagats', 'Torna a mostrar els projectes amagats');
    $('a-nit-auto').setAttribute('aria-checked', String(ajustos.nitAuto));
    REGLES_UI.forEach(function (x) { $(x[0]).setAttribute('aria-checked', String(!!ajustos.regles[x[1]])); });
    $('a-nit-inici').value = ajustos.nitInici;
    $('a-nit-fi').value = ajustos.nitFi;
    $('a-f-treball').value = ajustos.fTreball;
    $('a-f-descans').value = ajustos.fDescans;
    $('a-f-llarg').value = ajustos.fLlarg;
    $('a-quant').innerHTML = 'Versió ' + esc(E.versio || '1.0.0') + '. Vigila <b>' + esc(E.nom || 'l’ordinador') + '</b>' + (E.fitxa.so ? ' (' + esc(E.fitxa.so) + ')' : '') + '. Les dades no surten de la xarxa de casa, tret del títol i l’estat de les converses i els xats de Claude, que van al teu repositori privat.';
    pintaDiag();
    pintaPaginesAjustos();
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
  commutador('a-envia', 'envia');
  $('a-amagats').addEventListener('click', function () {
    var b = this;
    api('api/projectes/amagats', {}).then(function (r) { b.textContent = r && r.ok ? 'Fet: tornen a ser a Projectes' : 'No s’ha pogut fer'; });
  });
  commutador('a-nit-auto', 'nitAuto');
  var REGLES_UI = [['r-agenda', 'agenda'], ['r-mati', 'mati'], ['r-cpu', 'cpu'], ['r-musica', 'musica']];
  REGLES_UI.forEach(function (x) {
    $(x[0]).addEventListener('click', function () {
      ajustos.regles[x[1]] = !ajustos.regles[x[1]];
      this.setAttribute('aria-checked', String(ajustos.regles[x[1]]));
      desaAjustos();
    });
  });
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
  function pintaPaginesAjustos() {
    $('a-pagines').innerHTML = AMAGABLES.map(function (x) {
      return '<button type="button" data-nom="' + x[0] + '" aria-pressed="' + ((ajustos.amagades || []).indexOf(x[0]) < 0) + '">' + x[1] + '</button>';
    }).join('');
  }
  $('a-pagines').addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (!b) return;
    var a = ajustos.amagades || [], nom = b.dataset.nom;
    ajustos.amagades = a.indexOf(nom) < 0 ? a.concat(nom) : a.filter(function (x) { return x !== nom; });
    desaAjustos();
    calculaPagines();
    vesA(P.guaita, false);
    pintaPaginesAjustos();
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
    if (d.seguiment) E.seguiment = d.seguiment;
    if (d.tauler) E.tauler = d.tauler;
    E.tasques = d.tasques || [];
    E.focus = d.focus || {};
    if (d.agenda) E.agenda = d.agenda;
    if (d.projectes) E.projectes = d.projectes;
    E.dictat = !!d.dictat;
    $('b-dictat').hidden = !E.dictat;
    posaText('peu-nom', E.nom);
    pintaTot();
  }
  function pintaTot() {
    pintaSistema(); pintaMusica(); pintaTemps(); pintaAgenda(); pintaTaulers();
    pintaFocus(); pintaPalets(); pintaTasques(); pintaClaude(); pintaProjectes();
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
    if (E.pagina === P.sistema) pintaSistema();
    reglaCpu(d.cpu);
  }
  function posaConnectat(si) {
    if (si !== E.connectat) apunta(si ? 'Connectat amb ' + (E.nom || 'l’ordinador') : 'Connexió perduda amb l’ordinador', !si);
    E.connectat = si;
    if (si) enviaDiag();
    $('punt').className = 'punt ' + (si ? 'viu' : 'caigut');
    $('desconnectat').hidden = si || E.mode !== 'viu';
  }

  var flux = null;
  function obreFlux() {
    if (flux) flux.close();
    flux = new EventSource('api/flux?clau=' + encodeURIComponent(E.clau));
    flux.addEventListener('hola', function (ev) {
      var d = JSON.parse(ev.data);
      // L'ordinador s'ha reiniciat amb una versió nova: el panell es recarrega sol per agafar-la.
      if (E.versio && d.versio && d.versio !== E.versio) { location.reload(); return; }
      carrega(d); E.darrerBatec = Date.now(); posaConnectat(true);
    });
    flux.addEventListener('sistema', function (ev) { rebSistema(JSON.parse(ev.data)); });
    flux.addEventListener('musica', function (ev) { rebMusica(JSON.parse(ev.data)); });
    flux.addEventListener('agenda', function (ev) { posaAgenda(JSON.parse(ev.data)); });
    flux.addEventListener('projectes', function (ev) { rebLlista({ llista: JSON.parse(ev.data) }); });
    flux.addEventListener('tauler', function (ev) { posaTauler(JSON.parse(ev.data)); });
    flux.addEventListener('temps', function (ev) { E.temps = JSON.parse(ev.data); pintaTemps(); });
    flux.addEventListener('claude', function (ev) { E.claude = JSON.parse(ev.data); pintaClaude(); });
    flux.addEventListener('seguiment', function (ev) { E.seguiment = JSON.parse(ev.data); pintaSeguiment(); });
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
    apunta('Demana la clau' + (error ? ': ' + error : ''), true);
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
        enviaDiag();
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
    var seq = ['acabat', 'permis', 'cita', 'focus', 'dictat', 'nit'], si = 0;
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
      temps: demoTemps(t),
      agenda: demoAgenda(t),
      projectes: demoProjectes(t),
      dictat: true,
      claude: {
        remot: true, enllacat: true, pendents: [],
        sessions: [
          { id: 'a', projecte: 'finances', cwd: 'C:\\Claude\\finances', estat: 'treballant', fent: 'Editant finances.html', encarrec: 'Afegeix la gràfica mensual', darrer: t - 8000 },
          { id: 'b', projecte: 'nutricio', cwd: 'C:\\Claude\\nutricio', estat: 'acabada', fent: '', encarrec: '', resum: 'Fet: la foto del sopar ja surt al balanç del dia.', darrer: t - 4 * 60e3 },
        ],
        registre: [
          { t: t - 4 * 60e3, tipus: 'acabat', projecte: 'guaita', text: 'Fet: el mòbil vibra quan acabo una tasca o necessito permís.' },
          { t: t - 11 * 60e3, tipus: 'decisio', projecte: 'jefe', text: 'Permès des del mòbil' },
          { t: t - 11 * 60e3 - 20e3, tipus: 'permis', projecte: 'jefe', text: 'Executar una ordre: npm.cmd run comprova' },
          { t: t - 38 * 60e3, tipus: 'inici', projecte: 'jefe', text: 'Sessió nova' },
        ],
      },
      seguiment: demoSeguiment(t),
      tauler: demoTauler(),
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

  // Temps d'exemple: un dia serè de tardor al Ripollès, amb ruixats a la tarda.
  function demoTemps(t) {
    var h0 = new Date(t); h0.setMinutes(0, 0, 0);
    var avui = new Date(t); avui.setHours(0, 0, 0, 0);
    function lloc(nom, altitud, base, amp, iso) {
      var hores = [];
      for (var i = 0; i < 25; i++) {
        var tt = h0.getTime() + i * 3600e3, hh = new Date(tt).getHours(), dia = hh >= 8 && hh < 17;
        var pluja = hh >= 16 && hh <= 20 ? [15, 35, 60, 45, 20][hh - 16] : (hh === 21 ? 5 : 0);
        hores.push({
          t: tt, temp: Math.round((base + amp * Math.sin((hh - 9) / 24 * 2 * Math.PI)) * 10) / 10, pluja: pluja,
          icona: pluja >= 40 ? 'pluja' : pluja ? 'clarianes' : dia ? 'sol' : 'lluna', text: '',
          vent: 9 + Math.round(6 * Math.sin(hh / 4)), rafegues: 25 + (hh % 5) * 3, direccio: 315,
          isozero: iso - (hh >= 18 || hh < 6 ? 350 : 0),
        });
      }
      var dies = [0, 1, 2].map(function (i) {
        return {
          t: avui.getTime() + i * 864e5, max: [Math.round(base + amp), 9, 12][i], min: [Math.round(base - amp), -3, 0][i],
          pluja: [60, 10, 0][i], icona: ['clarianes', 'sol', 'sol'][i], text: ['Ruixats a la tarda', 'Serè', 'Serè'][i],
          sortida: avui.getTime() + i * 864e5 + (7 * 60 + 58 + i) * 60e3, posta: avui.getTime() + i * 864e5 + (17 * 60 + 23 - i) * 60e3,
          uv: 2, ventMax: 18, rafeguesMax: 42,
        };
      });
      return { nom: nom, altitud: altitud, actual: { temperatura: hores[0].temp, text: dies[0].text === 'Serè' ? 'Serè' : 'Serè', icona: hores[0].icona, vent: hores[0].vent, rafegues: hores[0].rafegues, direccio: 315 }, hores: hores, dies: dies };
    }
    var llocs = [lloc('Campdevànol', 742, 4.5, 6.5, 1850), lloc('Vic', 494, 6.5, 6, 1900)];
    var p0 = llocs[0];
    return { lloc: p0.nom, temperatura: p0.actual.temperatura, text: p0.actual.text, icona: p0.actual.icona, maxima: p0.dies[0].max, minima: p0.dies[0].min, llocs: llocs };
  }

  // Agenda d'exemple, sempre al voltant de l'hora actual perquè es vegi «Ara».
  function demoAgenda(t) {
    var h = new Date(t); h.setMinutes(0, 0, 0);
    var ara0 = h.getTime(), dema = new Date(t); dema.setHours(0, 0, 0, 0); dema = dema.getTime() + 864e5;
    var H = 3600e3;
    return {
      configurada: true, errors: [],
      calendaris: [
        { nom: 'Escola', adreca: 'calendar.google.com/…basic.ics', estat: 'ok', n: 128 },
        { nom: 'Personal', adreca: 'calendar.google.com/…basic.ics', estat: 'ok', n: 54 },
      ],
      esdeveniments: [
        { titol: 'Guàrdia de pati', inici: ara0 - 2 * H, fi: ara0 - 1.5 * H, lloc: 'Porta nord', calendari: 'Escola' },
        { titol: 'Mates · 2n A', inici: ara0, fi: ara0 + H, lloc: 'Aula de 2n', calendari: 'Escola' },
        { titol: 'Català · 2n B', inici: ara0 + 1.5 * H, fi: ara0 + 2.5 * H, lloc: 'Aula de 2n', calendari: 'Escola' },
        { titol: 'Reunió de cicle', inici: ara0 + 4 * H, fi: ara0 + 5 * H, lloc: 'Sala de mestres', calendari: 'Escola' },
        { titol: 'Anglès · 2n A', inici: dema + 9 * H, fi: dema + 10 * H, lloc: 'Aula de 2n', calendari: 'Escola' },
        { titol: 'Entrenament: sèries a la Devesa', inici: dema + 18.5 * H, fi: dema + 19.75 * H, lloc: 'Ripoll', calendari: 'Personal' },
        { titol: 'Sortida al Puigsacalm', inici: dema + 864e5, fi: dema + 2 * 864e5, diaSencer: true, lloc: '', calendari: 'Escola' },
      ].map(function (e) { e.diaSencer = !!e.diaSencer; return e; }),
    };
  }

  // Projectes d'exemple: els noms són els d'en Pol, però les converses i les dates són inventades.
  function demoProjectes(t) {
    var n = 0;
    function proj(nom, grup, icona, color, obert, elements) {
      var id = 'demo:' + ++n;
      return { id: id, nom: nom, descripcio: '', icona: icona, color: color, grup: grup, font: 'meu', privat: false, obert: obert ? t - obert * 60e3 : 0, actiu: t,
        elements: [{ clau: 'conversa', tipus: 'conversa', nom: 'Conversa amb Claude', url: 'https://claude.ai/code/session_demo' + n }].concat(elements || []) };
    }
    function carpeta(c) { return { clau: 'carpeta', tipus: 'carpeta', nom: 'Carpeta a l’ordinador', url: c }; }
    return {
      github: [], sincronitzant: false, darrera: t, error: null, grups: [{ id: 'g1', nom: 'Personal' }, { id: 'g2', nom: 'Escola' }, { id: 'g3', nom: 'Muntanya' }],
      projectes: [
        proj('El cos', 'g1', 'bici', 'verd'), proj('Finances', 'g1', 'diners', 'groc', 90, [carpeta('C:\\Claude\\finances')]),
        proj('Guaita', 'g1', 'pantalla', 'blau', 0, [carpeta('C:\\Claude\\guaita'), { clau: 'github', tipus: 'github', nom: 'Repositori a GitHub', url: 'https://github.com/poldpm/guaita' }]),
        proj('Nutrició', 'g1', 'cor', 'vermell', 30, [carpeta('C:\\Claude\\nutricio'), { clau: 'web', tipus: 'web', nom: 'Web publicada', url: 'https://poldpm-apps.github.io/nutri/' }]),
        proj('Portaclaus 3D', 'g1', 'cub', 'lila'), proj('Biblioteca', 'g2', 'llibre', 'rosa'), proj('Coordinació', 'g2', 'calendari', 'turquesa'),
        proj('Fitxes de mates', 'g2', 'doc', 'taronja', 0, [{ clau: 'enllac:d1', tipus: 'enllac', nom: 'Carpeta del Drive', url: 'https://drive.google.com/drive/folders/exemple', id: 'd1' }]),
        proj('Joc de lectura', 'g2', 'joc', 'lila'), proj('Menjador', 'g2', 'sol', 'taronja'), proj('Taulell', 'g2', 'pantalla', 'blau'), proj('Web de l’escola', 'g2', 'aula', 'turquesa', 5),
        proj('Rutes', 'g3', 'muntanya', 'verd'), proj('Sortides amb gos', 'g3', 'cor', 'taronja'),
      ].sort(function (a, b) { return a.nom.localeCompare(b.nom, 'ca'); }),
    };
  }
  function demoDesaProjecte(cos) {
    var llista = E.projectes.projectes, p = cos.id ? projecteAmbId(cos.id) : { id: 'demo:' + Date.now(), nom: cos.nom, font: 'meu', obert: 0, elements: [] };
    if (!p) return { ok: false };
    if (cos.conversa && !/^https:\/\/claude\.ai\/|^claude:/i.test(cos.conversa)) return { ok: false, error: 'L’enllaç de la conversa ha de ser de claude.ai.' };
    if (!cos.id) llista.push(p);
    ['nom', 'icona', 'color', 'grup'].forEach(function (k) { if (cos[k] != null) p[k] = cos[k]; });
    [['conversa', 'Conversa amb Claude'], ['carpeta', 'Carpeta a l’ordinador']].forEach(function (x) {
      if (cos[x[0]] == null) return;
      p.elements = p.elements.filter(function (e) { return e.clau !== x[0]; });
      if (cos[x[0]]) p.elements.unshift({ clau: x[0], tipus: x[0], nom: x[1], url: cos[x[0]] });
    });
    if (cos.nouEnllac) {
      if (!/^(https?:\/\/|[a-z]:\\|\/)/i.test(cos.nouEnllac.url)) return { ok: false, error: 'Enganxa un enllaç (https://…) o la ruta d’una carpeta.' };
      var id = 'x' + Date.now();
      p.elements.push({ clau: 'enllac:' + id, tipus: 'enllac', nom: cos.nouEnllac.nom || cos.nouEnllac.url, url: cos.nouEnllac.url, id: id });
    }
    if (cos.treuEnllac) p.elements = p.elements.filter(function (e) { return e.id !== cos.treuEnllac; });
    llista.sort(function (a, b) { return a.nom.localeCompare(b.nom, 'ca'); });
    return { ok: true, id: p.id, llista: E.projectes };
  }
  function demoGrup(cos) {
    var gs = E.projectes.grups, g = gs.filter(function (x) { return x.id === cos.id; })[0];
    if (cos.accio === 'esborra') E.projectes.grups = gs.filter(function (x) { return x !== g; });
    else if (g) g.nom = cos.nom;
    else { g = { id: 'g' + Date.now(), nom: cos.nom }; gs.push(g); }
    return { ok: true, id: cos.accio ? null : g.id, llista: E.projectes };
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
    if (ruta.indexOf('api/botons/') === 0) return demoBotons(ruta.slice(11), cos);
    if (ruta === 'api/dictat') return { ok: true };
    if (ruta === 'api/agenda/calendari') {
      var cals = (E.agenda.calendaris = E.agenda.calendaris || []);
      if (cos.accio === 'afegeix') {
        if (!/^(https?|webcal):\/\//i.test(cos.ics)) return { error: 'Això no és una adreça d’internet: ha de començar per https://' };
        cals.push({ nom: cos.nom || 'Calendari ' + (cals.length + 1), adreca: cos.ics.replace(/^https?:\/\//, '').slice(0, 22) + '…', estat: /\/public\//.test(cos.ics) ? 'error' : 'ok', n: 42,
          error: 'Google respon 404 perquè és l’adreça pública i el calendari no és públic. Copia l’«Adreça secreta en format iCal» (la que té «private-» al mig).' });
      } else cals.splice(cos.index, 1);
      return { ok: true, agenda: E.agenda };
    }
    if (ruta === 'api/agenda/fitxer') {
      (E.agenda.calendaris = E.agenda.calendaris || []).push({ nom: cos.nom || 'Escola', adreca: 'fitxer exportat · ' + (cos.nomFitxer || 'calendari.ics'), estat: 'ok', n: 312, antiguitat: 0 });
      return { ok: true, agenda: E.agenda };
    }
    if (ruta === 'api/projectes/obre') { (projecteAmbId(cos.id) || {}).obert = Date.now(); return { ok: true }; }
    if (ruta === 'api/projectes/envia') return { ok: true, nova: !cos.id };
    if (ruta === 'api/projectes/grup') return demoGrup(cos);
    if (ruta === 'api/projectes/amagats') return { ok: true };
    if (ruta === 'api/projectes/desa') return demoDesaProjecte(cos);
    if (ruta === 'api/projectes/esborra') {
      E.projectes.projectes = E.projectes.projectes.filter(function (p) { return p.id !== cos.id; });
      return { ok: true, llista: E.projectes };
    }
    if (ruta === 'api/xaticlaut' || ruta === 'api/claude/obre' || ruta === 'api/seguiment/obre') return { ok: true };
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
  function demoSeguiment(t) {
    var n = 0;
    function f(titol, projecte, estat, que, falta) { return { id: 'd' + n++, titol: titol, projecte: projecte, estat: estat, que: que || '', falta: falta || '' }; }
    return {
      actiu: true, error: '',
      fonts: [{ nom: 'Personal', actualitzat: t - 24 * 60e3 }, { nom: 'Escola', actualitzat: t - 31 * 60e3 }],
      fils: [
        f('Finances', 'Personal', 'espera', '', 'Mira si el novembre és complet i digues si vols el recordatori.'),
        f('Nutrició', 'Personal', 'espera', '', 'Comprova que el balanç d’ahir hagi sortit sol.'),
        f('Web de l’escola', 'Escola', 'espera', '', 'Tria una de les dues portades que t’ha preparat.'),
        f('Horaris de 2n', 'Escola', 'espera', '', 'Passa-li el PDF de l’horari nou.'),
        f('Rutes de muntanya', 'Personal', 'treballant', 'Calcula el desnivell de les tres rutes que li vas passar.'),
        f('Festa de Nadal', 'Escola', 'acabat', 'El cartell ja és a punt.'),
        f('Fitxes de mates', 'Escola', 'pendent', 'Queda la fitxa de les hores.'),
        f('Suport per a la bici', 'Personal', 'pendent', 'Falten les mides.'),
      ],
    };
  }
  function demoTauler() {
    function b(id, nom, icona, color, tipus, accio) { return { id: id, nom: nom, icona: icona, color: color, tipus: tipus, accio: accio }; }
    function omple(l, n) { while (l.length < n) l.push(null); return l; }
    return { pagines: [
      { id: 'inici', nom: 'Inici', botons: omple([
        b('b1', 'Personal', 'chrome', 'blau', 'chrome', { perfil: 'Default', webs: [] }), b('b2', 'Escola', 'chrome', 'turquesa', 'chrome', { perfil: 'Profile 1', webs: [] }),
        b('b3', 'EscorIAl', 'chrome', 'lila', 'chrome', { perfil: 'Profile 2', webs: [] }), b('b4', 'Comunicació', 'chrome', 'rosa', 'chrome', { perfil: 'Profile 3', webs: [] }),
        b('b5', 'VedrunApp', 'aula', '', 'web', { webs: ['https://example.com/'] }), b('b6', 'Coordinació', 'calendari', '', 'web', { webs: ['https://example.com/'] }),
        b('b7', 'Claude', 'claude', 'taronja', 'programa', { app: 'Claude' }), b('b8', 'Explorador', 'carpeta', 'groc', 'programa', { app: 'Explorer' }),
        b('b9', 'Spotify', 'musica', 'verd', 'programa', { app: 'Spotify' }), b('b10', 'WhatsApp', 'xat', 'verd', 'programa', { app: 'WhatsApp' }),
        b('b11', 'Bloqueja', 'cadenat', 'vermell', 'accio', { accio: 'bloquejar' }), b('b12', 'Apaga la pantalla', 'pantalla', '', 'accio', { accio: 'apagar-pantalla' }),
      ], 12) },
    ] };
  }
  // Una versió curta de lib/botons.js, sense ordinador.
  function demoBotons(que, cos) {
    if (que === 'cataleg') {
      return { perfils: [{ id: 'Default', nom: 'Personal', correu: '' }, { id: 'Profile 1', nom: 'Escola', correu: '' }],
        programes: ['Bambu Studio', 'Calculadora', 'Claude', 'Code', 'Excel', 'Explorer', 'Google Chrome', 'Spotify', 'Terminal', 'Word'].map(function (n) { return { id: n, nom: n }; }) };
    }
        var t = botoAmbId(que === 'desa' ? cos.boto.id : cos.id), p = paginaTauler(cos.pagina), lloc = cos.lloc;
    if (que === 'desa') {
      if (lloc == null) lloc = p.botons.indexOf(null);
      if (lloc < 0) return { error: 'La pàgina «' + p.nom + '» és plena.' };
      if (t) paginaTauler(t.pagina).botons[t.lloc] = null;
      p.botons[lloc] = Object.assign({}, cos.boto, { id: cos.boto.id || 'b' + Date.now() });
    } else if (t) {
      var altre = que === 'mou' ? p.botons[lloc] : null;
      paginaTauler(t.pagina).botons[t.lloc] = altre;
      if (que === 'mou') p.botons[lloc] = t.boto;
    }
    return { ok: true, tauler: E.tauler };
  }
  function simula(que) {
    var t = ara();
    if (que === 'acabat') {
      var s = E.claude.sessions[1];
      s.estat = 'acabada'; s.darrer = t;
      E.claude.registre.unshift({ t: t, tipus: 'acabat', projecte: s.projecte, text: 'He afegit el mode nit i ara el rellotge es mou sol perquè no quedi marcat.' });
      pintaClaude();
      rebAvis({ tipus: 'acabat', sessio: s.id, projecte: s.projecte });
    } else if (que === 'permis') {
      var id = 'p' + t;
      E.claude.sessions[0].estat = 'espera';
      E.claude.sessions[0].fent = 'Esperant el teu permís';
      E.claude.pendents = [{ id: id, sessio: 'a', projecte: 'jefe', eina: 'Bash', accio: 'Executar una ordre', detall: 'npm.cmd test -- --grep "finances"', creat: t, caduca: t + 300e3 }];
      E.claude.registre.unshift({ t: t, tipus: 'permis', projecte: 'jefe', text: 'Executar una ordre: npm.cmd test' });
      pintaClaude();
    } else if (que === 'focus') {
      F.mode = 'treball'; F.corrent = true; F.final = Date.now() + 3200; F.restant = null;
      vesA(P.focus, true);
      pintaFocus();
    } else if (que === 'cita') {
      E.agenda.esdeveniments.push({ titol: 'Tutoria amb una família', inici: ara() + 5 * 60e3, fi: ara() + 35 * 60e3, lloc: 'Despatx de 2n', calendari: 'Escola', diaSencer: false });
      E.agenda.esdeveniments.sort(function (a, b) { return a.inici - b.inici; });
      darrerToc = 0; darrerCanviAuto = 0;
      pintaAgenda();
      reglaAgenda();
    } else if (que === 'dictat') {
      obreDictat();
      $('dictat-text').value = 'Afegeix a la pàgina de Finances una gràfica amb la despesa de cada mes';
    } else if (que === 'nit') {
      posaNit($('nit').hidden);
    }
  }

  // ───────────────────────── Engega ─────────────────────────
  addEventListener('resize', function () { clearTimeout(mida._t); mida._t = setTimeout(mida, 80); });
  mida();
  mantenEncesa(); // de bon principi, sense esperar cap toc
  pintaFocus();
  arrenca();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(mida);
})();
