/* Mini reproductor de "Aladdin y la lámpara maravillosa".
 *
 * Lee /audio/playlist.json (lo genera scripts/importar_musica.py) y se dibuja dentro de #mp-slot
 * (el pie de la página). Muestra la portada de la canción con su botón de play y el título; al tocar
 * el título se despliega hacia arriba un panel con la portada grande, los intérpretes, la sinopsis,
 * la barra de avance y, si hay más de una canción, anterior/siguiente y la lista.
 *
 * No descarga ningún audio hasta que alguien toca play. Recuerda la canción y el segundo (localStorage):
 * al pasar de una página a otra (landing <-> entradas) o recargar, la retoma donde iba y, si estaba sonando,
 * sigue sonando (hay un corte breve mientras carga la página). Si el navegador no deja arrancar solo
 * (p. ej. iPhone), queda en pausa en ese punto y un toque en play basta.
 */
(function () {
  'use strict';
  if (window.B612Player) return;

  var KEY = 'b612.aladdin.player.v1';
  var LISTA = '/audio/playlist.json';
  var CARPETA = '/audio/';
  var FRESCO_MS = 15000;   // si la página anterior se cerró hace menos de esto y sonaba, se reanuda sola

  var audio = new Audio();
  audio.preload = 'none';

  var tracks = [], cur = 0, tieneSrc = false, ui = null, arrastrando = false, ultimoGuardado = 0;
  var canal = null, idPestana = Math.random().toString(36).slice(2);

  /* ---------- estado guardado ---------- */
  function leer() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; } }
  function guardar(forzar) {
    var t = Date.now();
    if (!forzar && t - ultimoGuardado < 1000) return;
    ultimoGuardado = t;
    try {
      localStorage.setItem(KEY, JSON.stringify({
        a: tracks[cur] && tracks[cur].archivo, t: Math.floor((audio.currentTime || 0) * 10) / 10,
        playing: !audio.paused && !audio.ended, ts: t
      }));
    } catch (e) {}
  }

  /* ---------- reproducción ---------- */
  function ponerSrc(desde) {
    audio.src = CARPETA + encodeURIComponent(tracks[cur].archivo);
    audio.preload = 'metadata';
    tieneSrc = true;
    if (desde > 0) { try { audio.currentTime = desde; } catch (e) {} }
  }
  function elegir(i, tocar) {
    if (!tracks[i]) return;
    var cambia = i !== cur || !tieneSrc;
    cur = i;
    if (cambia) { ponerSrc(0); pintarPista(); mediaSession(); }
    if (tocar) audio.play().catch(pintarEstado);
  }
  function alternar() {
    if (!tracks.length) return;
    if (!tieneSrc) { elegir(cur, true); return; }
    if (audio.paused || audio.ended) audio.play().catch(pintarEstado); else audio.pause();
  }
  function siguiente() { if (cur + 1 < tracks.length) elegir(cur + 1, true); }
  function anterior() {
    if (audio.currentTime > 3 || cur === 0) { audio.currentTime = 0; return; }
    elegir(cur - 1, true);
  }

  audio.addEventListener('play', function () { if (canal) canal.postMessage({ de: idPestana }); pintarEstado(); guardar(true); });
  audio.addEventListener('pause', function () { pintarEstado(); guardar(true); });
  audio.addEventListener('ended', function () {
    if (cur + 1 < tracks.length) { elegir(cur + 1, true); return; }
    audio.currentTime = 0; pintarEstado(); guardar(true);
  });
  audio.addEventListener('timeupdate', function () { pintarTiempo(); guardar(false); });
  audio.addEventListener('loadedmetadata', pintarTiempo);
  audio.addEventListener('durationchange', pintarTiempo);
  audio.addEventListener('error', function () { if (ui) ui.aviso.textContent = 'No se pudo cargar esta canción. Inténtalo de nuevo.'; });
  window.addEventListener('pagehide', function () { guardar(true); });

  // Si suena en otra pestaña, esta se pausa.
  if ('BroadcastChannel' in window) {
    canal = new BroadcastChannel('b612-aladdin-player');
    canal.onmessage = function (e) { if (e.data && e.data.de !== idPestana && !audio.paused) audio.pause(); };
  }

  function mediaSession() {
    if (!('mediaSession' in navigator) || !tracks[cur]) return;
    var p = tracks[cur];
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: p.titulo, artist: p.interpretes || '', album: 'Aladdin y la lámpara maravillosa',
        artwork: p.portada ? [{ src: CARPETA + p.portada, sizes: '640x640', type: 'image/webp' }] : []
      });
      navigator.mediaSession.setActionHandler('play', function () { elegir(cur, true); });
      navigator.mediaSession.setActionHandler('pause', function () { audio.pause(); });
      navigator.mediaSession.setActionHandler('previoustrack', tracks.length > 1 ? anterior : null);
      navigator.mediaSession.setActionHandler('nexttrack', tracks.length > 1 ? siguiente : null);
      navigator.mediaSession.setActionHandler('seekto', function (d) { audio.currentTime = d.seekTime; });
    } catch (e) {}
  }

  /* ---------- compartir ---------- */
  function enlaceCancion(p) { return location.origin + (p.pagina || '/'); }
  function mostrarAviso(txt, ok) { if (!ui) return; ui.aviso.textContent = txt; ui.aviso.classList.toggle('ok', !!ok); if (ok) setTimeout(function () { if (ui.aviso.textContent === txt) ui.aviso.textContent = ''; }, 3500); }
  function copiar(txt) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(txt);
    return new Promise(function (ok, no) {
      var t = document.createElement('textarea'); t.value = txt; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;opacity:0;top:0';
      document.body.appendChild(t); t.select();
      try { document.execCommand('copy') ? ok() : no(); } catch (e) { no(e); } t.remove();
    });
  }
  function compartir() {
    var p = tracks[cur]; if (!p) return;
    var url = enlaceCancion(p);
    var datos = { title: p.titulo + ' — Aladdin y la lámpara maravillosa', text: 'Escucha “' + p.titulo + '”, del musical Aladdin y la lámpara maravillosa (B612 Audiovisual).', url: url };
    if (navigator.share) {
      navigator.share(datos).catch(function (e) { if (e && e.name === 'AbortError') return; copiar(url).then(function () { mostrarAviso('Enlace copiado', true); }, function () { mostrarAviso(url); }); });
    } else {
      copiar(url).then(function () { mostrarAviso('Enlace copiado: ' + url, true); }, function () { mostrarAviso('Copia este enlace: ' + url); });
    }
  }

  /* ---------- interfaz ---------- */
  var CSS =
    '.mp{position:relative;font-family:"Vazirmatn","Segoe UI",system-ui,-apple-system,sans-serif;color:#f6eefc;min-width:0}' +
    '.mp *{box-sizing:border-box}' +
    '.mp button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;-webkit-tap-highlight-color:transparent}' +
    '.mp button:focus-visible,.mp input:focus-visible{outline:2px solid #fff;outline-offset:2px}' +
    '.mp svg{display:block;fill:currentColor}' +
    /* barra del pie */
    '.mp-barra{position:relative;display:flex;align-items:center;gap:6px;min-height:54px;padding:5px 8px 5px 5px;overflow:hidden;' +
    'background:rgba(36,16,63,.92);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);' +
    'border:1px solid rgba(232,184,74,.6);border-radius:999px;box-shadow:0 6px 22px rgba(10,2,22,.55)}' +
    '.mp-prog{position:absolute;left:18px;right:18px;bottom:2px;height:2px;border-radius:2px;background:rgba(255,255,255,.14);pointer-events:none}' +
    '.mp-prog i{display:block;height:100%;width:0;border-radius:2px;background:#e8b84a}' +
    '.mp-play{position:relative;flex:none;width:44px;height:44px;border-radius:50%;overflow:hidden;border:2px solid #e8b84a !important;background:#2a1048 !important}' +
    '.mp-play img{display:block;width:100%;height:100%;object-fit:cover}' +
    '.mp-play .mp-ico{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(20,6,40,.5);color:#fff}' +
    '.mp-play .mp-ico svg{width:20px;height:20px}' +
    '.mp-play.suena{animation:mp-pulso 2s ease-in-out infinite}' +
    '@keyframes mp-pulso{0%,100%{box-shadow:0 0 0 0 rgba(232,184,74,.55)}50%{box-shadow:0 0 0 6px rgba(232,184,74,0)}}' +
    '.mp-info{flex:1 1 auto;min-width:0;display:flex;align-items:center;gap:4px;text-align:left;padding:2px 2px 2px 4px;border-radius:10px}' +
    '.mp-tt{flex:1 1 auto;min-width:0;font-size:12.5px;font-weight:700;line-height:1.2;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}' +
    '.mp-tt small{display:block;font-size:10.5px;font-weight:400;color:#cdbfe3;margin-bottom:1px;letter-spacing:.04em}' +
    '.mp-chev{flex:none;width:22px;height:22px;color:#e8b84a;transition:transform .2s}' +
    '.mp-chev svg{width:22px;height:22px}' +
    '.mp[data-abierto="1"] .mp-chev{transform:rotate(180deg)}' +
    /* panel desplegable hacia arriba */
    '.mp-panel{position:absolute;left:0;bottom:calc(100% + 10px);width:min(380px,calc(100vw - 28px));max-height:calc(100svh - 150px);overflow:auto;' +
    'padding:14px;border-radius:18px;background:#2b1352;border:1px solid rgba(232,184,74,.6);' +
    'box-shadow:0 10px 34px rgba(10,2,22,.6);transform-origin:bottom left;transition:opacity .18s,transform .18s}' +
    '.mp-panel[hidden]{display:block !important;opacity:0;transform:translateY(8px) scale(.97);pointer-events:none;visibility:hidden}' +
    '.mp-cab{display:flex;gap:12px;align-items:flex-start}' +
    '.mp-portada{flex:none;width:96px;height:96px;border-radius:12px;object-fit:cover;border:1px solid rgba(232,184,74,.5);background:#2a1048}' +
    '.mp-tit{margin:0 0 4px;font-family:"Amiri",Georgia,serif;font-size:21px;line-height:1.15;color:#e8b84a}' +
    '.mp-int{margin:0;font-size:12.5px;line-height:1.35;color:#f1e8fa}' +
    '.mp-int b{display:block;font-size:10.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#cdbfe3}' +
    '.mp-sin{margin:12px 0 0;font-size:13px;line-height:1.5;color:#e6daf3}' +
    '.mp-sin b{display:block;font-size:10.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#cdbfe3;margin-bottom:2px}' +
    '.mp-ctl{display:flex;align-items:center;gap:8px;margin-top:12px}' +
    '.mp-ctl .mp-b{flex:none;width:40px;height:40px;border-radius:50%;display:flex;align-items:center;justify-content:center}' +
    '.mp-ctl .mp-b:hover{background:rgba(232,184,74,.16)}' +
    '.mp-ctl .mp-b svg{width:20px;height:20px}' +
    '.mp-ctl .mp-b.g{background:#e8b84a;color:#2a1048;width:44px;height:44px}' +
    '.mp-ctl .mp-b.g:hover{background:#f2c85e}' +
    '.mp-seekw{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:2px}' +
    '.mp-seek{width:100%;height:18px;margin:0;background:transparent;-webkit-appearance:none;appearance:none;cursor:pointer}' +
    '.mp-seek::-webkit-slider-runnable-track{height:4px;border-radius:2px;background:linear-gradient(90deg,#e8b84a var(--p,0%),rgba(255,255,255,.2) var(--p,0%))}' +
    '.mp-seek::-moz-range-track{height:4px;border-radius:2px;background:rgba(255,255,255,.2)}' +
    '.mp-seek::-moz-range-progress{height:4px;border-radius:2px;background:#e8b84a}' +
    '.mp-seek::-webkit-slider-thumb{-webkit-appearance:none;width:13px;height:13px;border-radius:50%;background:#fff;margin-top:-4.5px}' +
    '.mp-seek::-moz-range-thumb{width:13px;height:13px;border:0;border-radius:50%;background:#fff}' +
    '.mp-time{display:flex;justify-content:space-between;font-size:11px;color:#cdbfe3;font-variant-numeric:tabular-nums}' +
    '.mp-lista{list-style:none;margin:12px 0 0;padding:10px 0 0;border-top:1px solid rgba(255,255,255,.14);display:grid;gap:2px}' +
    '.mp-lista button{width:100%;text-align:left;padding:7px 8px;border-radius:8px;font-size:13px;display:flex;gap:8px}' +
    '.mp-lista button:hover{background:rgba(232,184,74,.14)}' +
    '.mp-lista button[aria-current="true"]{background:rgba(232,184,74,.22);font-weight:700}' +
    '.mp-comp{width:100%;margin-top:12px;display:flex;align-items:center;justify-content:center;gap:8px;padding:10px 12px;border-radius:999px;' +
    'border:1px solid rgba(232,184,74,.7) !important;color:#e8b84a !important;font-size:13.5px;font-weight:700}' +
    '.mp-comp:hover{background:rgba(232,184,74,.14) !important}' +
    '.mp-comp svg{width:18px;height:18px}' +
    '.mp-aviso{margin:8px 0 0;font-size:12px;color:#ffb4b4}' +
    '.mp-aviso.ok{color:#bff0c9}' +
    '.mp-aviso:empty{display:none}' +
    '@media (prefers-reduced-motion:reduce){.mp-play.suena{animation:none}.mp-panel,.mp-chev{transition:none}}';

  var ICON = {
    play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
    prev: '<svg viewBox="0 0 24 24"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg>',
    chev: '<svg viewBox="0 0 24 24"><path d="M7.4 14.6 12 10l4.6 4.6 1.4-1.4-6-6-6 6z"/></svg>',
    share: '<svg viewBox="0 0 24 24"><path d="M18 16.1c-.8 0-1.5.3-2 .8l-7-4.1c.1-.3.1-.5.1-.8s0-.5-.1-.8l7-4.1c.5.5 1.2.8 2 .8 1.7 0 3-1.3 3-3s-1.3-3-3-3-3 1.3-3 3c0 .2 0 .5.1.7L8 9.8C7.5 9.3 6.8 9 6 9c-1.7 0-3 1.3-3 3s1.3 3 3 3c.8 0 1.5-.3 2-.8l7.1 4.2c-.1.2-.1.4-.1.6 0 1.6 1.3 2.9 2.9 2.9s2.9-1.3 2.9-2.9-1.2-3.1-2.8-3.1z"/></svg>'
  };

  function el(tag, clase, txt) { var e = document.createElement(tag); if (clase) e.className = clase; if (txt != null) e.textContent = txt; return e; }
  function btn(clase, etiqueta, icono, fn) {
    var b = el('button', clase); b.type = 'button'; b.setAttribute('aria-label', etiqueta); b.innerHTML = icono; b.addEventListener('click', fn); return b;
  }
  function mmss(s) { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function dur() { return (isFinite(audio.duration) && audio.duration > 0) ? audio.duration : ((tracks[cur] && tracks[cur].duracion) || 0); }

  function abrir(si) {
    if (!ui) return;
    var abre = si == null ? ui.panel.hidden : si;
    ui.panel.hidden = !abre;
    ui.raiz.setAttribute('data-abierto', abre ? '1' : '0');
    ui.info.setAttribute('aria-expanded', abre ? 'true' : 'false');
  }

  function construir() {
    var slot = document.getElementById('mp-slot');
    var raiz = el('div', 'mp'); raiz.setAttribute('role', 'region'); raiz.setAttribute('aria-label', 'Música de la obra');
    raiz.setAttribute('data-abierto', '0');
    if (!slot) { slot = el('div'); slot.style.cssText = 'position:fixed;left:14px;bottom:18px;z-index:10;width:min(330px,calc(100vw - 28px))'; document.body.appendChild(slot); }

    /* panel */
    var panel = el('div', 'mp-panel'); panel.id = 'mp-panel'; panel.hidden = true;
    var cab = el('div', 'mp-cab');
    var portada = el('img', 'mp-portada'); portada.alt = ''; portada.width = 96; portada.height = 96;
    var txt = el('div'); txt.style.minWidth = '0';
    var tit = el('h2', 'mp-tit'); var intp = el('p', 'mp-int');
    txt.appendChild(tit); txt.appendChild(intp); cab.appendChild(portada); cab.appendChild(txt);
    var sin = el('p', 'mp-sin');
    var seek = el('input', 'mp-seek'); seek.type = 'range'; seek.min = 0; seek.max = 1000; seek.value = 0; seek.step = 1; seek.setAttribute('aria-label', 'Posición de la canción');
    seek.addEventListener('pointerdown', function () { arrastrando = true; });
    seek.addEventListener('pointerup', function () { arrastrando = false; });
    seek.addEventListener('change', function () { arrastrando = false; });
    seek.addEventListener('input', function () {
      if (!tieneSrc) elegir(cur, false);
      var d = dur(); if (d) { try { audio.currentTime = (seek.value / 1000) * d; } catch (e) {} }
      seek.style.setProperty('--p', (seek.value / 10) + '%');
    });
    var t1 = el('span', null, '0:00'), t2 = el('span', null, '0:00');
    var tiempos = el('div', 'mp-time'); tiempos.appendChild(t1); tiempos.appendChild(t2);
    var seekw = el('div', 'mp-seekw'); seekw.appendChild(seek); seekw.appendChild(tiempos);
    var ctl = el('div', 'mp-ctl');
    var prev = btn('mp-b', 'Canción anterior', ICON.prev, anterior);
    var play2 = btn('mp-b g', 'Reproducir', ICON.play, alternar);
    var next = btn('mp-b', 'Canción siguiente', ICON.next, siguiente);
    var varias = tracks.length > 1;
    if (varias) ctl.appendChild(prev);
    ctl.appendChild(play2);
    if (varias) ctl.appendChild(next);
    ctl.appendChild(seekw);
    var aviso = el('p', 'mp-aviso'); aviso.setAttribute('role', 'status');
    var comp = el('button', 'mp-comp'); comp.type = 'button'; comp.innerHTML = ICON.share; comp.appendChild(document.createTextNode('Compartir canción'));
    comp.addEventListener('click', compartir);
    panel.appendChild(cab); panel.appendChild(sin); panel.appendChild(ctl); panel.appendChild(comp); panel.appendChild(aviso);
    var lista = null;
    if (varias) {
      lista = el('ul', 'mp-lista');
      tracks.forEach(function (p, i) {
        var li = el('li'); var b = el('button'); b.type = 'button';
        b.appendChild(el('span', null, (p.n != null ? p.n + '.' : '') )); b.appendChild(el('span', null, p.titulo));
        b.addEventListener('click', function () { elegir(i, true); });
        li.appendChild(b); lista.appendChild(li);
      });
      panel.appendChild(lista);
    }

    /* barra */
    var barra = el('div', 'mp-barra');
    var play = el('button', 'mp-play'); play.type = 'button'; play.setAttribute('aria-label', 'Reproducir');
    var img = el('img'); img.alt = ''; img.width = 44; img.height = 44;
    var ico = el('span', 'mp-ico'); ico.innerHTML = ICON.play;
    play.appendChild(img); play.appendChild(ico); play.addEventListener('click', alternar);
    var info = el('button', 'mp-info'); info.type = 'button'; info.setAttribute('aria-expanded', 'false'); info.setAttribute('aria-controls', 'mp-panel');
    info.setAttribute('aria-label', 'Ver información de la canción');
    var tt = el('span', 'mp-tt'); var chev = el('span', 'mp-chev'); chev.innerHTML = ICON.chev;
    info.appendChild(tt); info.appendChild(chev); info.addEventListener('click', function () { abrir(); });
    var prog = el('div', 'mp-prog'), progI = el('i'); prog.appendChild(progI);
    barra.appendChild(play); barra.appendChild(info); barra.appendChild(prog);

    raiz.appendChild(panel); raiz.appendChild(barra);
    var estilo = el('style'); estilo.textContent = CSS;
    document.head.appendChild(estilo); slot.appendChild(raiz);

    ui = { raiz: raiz, panel: panel, info: info, tt: tt, img: img, ico: ico, play: play, play2: play2, portada: portada, tit: tit, intp: intp, sin: sin,
           seek: seek, t1: t1, t2: t2, progI: progI, aviso: aviso, lista: lista };

    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !ui.panel.hidden) { abrir(false); ui.info.focus(); } });
    document.addEventListener('pointerdown', function (e) { if (!ui.panel.hidden && !ui.raiz.contains(e.target)) abrir(false); });
  }

  function pintarPista() {
    if (!ui || !tracks[cur]) return;
    var p = tracks[cur];
    ui.tt.textContent = '';
    ui.tt.appendChild(document.createTextNode(p.titulo));
    if (p.portada) { ui.img.src = CARPETA + p.portada; ui.portada.src = CARPETA + p.portada; ui.portada.hidden = false; }
    else { ui.img.removeAttribute('src'); ui.portada.hidden = true; }
    ui.tit.textContent = p.titulo;
    ui.intp.textContent = '';
    if (p.interpretes) { ui.intp.appendChild(el('b', null, 'Intérpretes')); ui.intp.appendChild(document.createTextNode(p.interpretes)); }
    ui.sin.textContent = '';
    if (p.sinopsis) { ui.sin.appendChild(el('b', null, 'Sinopsis')); ui.sin.appendChild(document.createTextNode(p.sinopsis)); }
    ui.sin.hidden = !p.sinopsis;
    ui.aviso.textContent = '';
    if (ui.lista) [].forEach.call(ui.lista.querySelectorAll('button'), function (b, i) { b.setAttribute('aria-current', i === cur ? 'true' : 'false'); });
    pintarEstado(); pintarTiempo();
  }
  function pintarEstado() {
    if (!ui) return;
    var suena = !audio.paused && !audio.ended;
    ui.ico.innerHTML = suena ? ICON.pause : ICON.play;
    ui.play2.innerHTML = suena ? ICON.pause : ICON.play;
    ui.play.setAttribute('aria-label', (suena ? 'Pausar ' : 'Reproducir ') + (tracks[cur] ? tracks[cur].titulo : ''));
    ui.play2.setAttribute('aria-label', suena ? 'Pausar' : 'Reproducir');
    ui.play.classList.toggle('suena', suena);
  }
  function pintarTiempo() {
    if (!ui) return;
    var d = dur(), t = audio.currentTime || 0, v = d ? Math.min(1000, (t / d) * 1000) : 0;
    ui.t1.textContent = mmss(t); ui.t2.textContent = mmss(d);
    ui.progI.style.width = (v / 10) + '%';
    if (!arrastrando) { ui.seek.value = v; ui.seek.style.setProperty('--p', (v / 10) + '%'); }
  }

  /* ---------- arranque ---------- */
  var cargado = null;
  function iniciar() {
    cargado = fetch(LISTA, { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) {
        tracks = (j && j.canciones) || [];
        if (!tracks.length) return;               // sin canciones: no se muestra nada
        var st = leer(), i = st && st.a ? tracks.findIndex(function (t) { return t.archivo === st.a; }) : -1;
        // una página de canción (/cancion/<slug>/) declara cuál es la suya: esa queda lista en el reproductor
        var propia = window.B612_CANCION ? tracks.findIndex(function (t) { return t.slug === window.B612_CANCION; }) : -1;
        if (propia >= 0 && propia !== i) { i = -1; cur = propia; } else { cur = i >= 0 ? i : 0; }
        construir(); pintarPista(); mediaSession();
        if (i >= 0 && (st.t > 3 || st.playing)) {
          // si sonaba al cambiar de página (hace pocos segundos), sigue sonando desde donde iba;
          // si el navegador no deja arrancar solo, queda en pausa en ese punto y un toque basta
          var fresco = !!(st.playing && st.ts && Date.now() - st.ts < FRESCO_MS);
          var desde = st.t + (fresco ? (Date.now() - st.ts) / 1000 : 0);
          ponerSrc(desde); pintarTiempo();
          if (fresco) audio.play().catch(pintarEstado);
        }
      })
      .catch(function () { /* sin lista no hay reproductor: la página sigue funcionando */ });
  }

  window.B612Player = {
    toggle: alternar, next: siguiente, prev: anterior, share: compartir,
    open: function () { abrir(true); }, close: function () { abrir(false); },
    // reproduce la canción con ese slug (la usa el botón "Escuchar" de la página de cada canción)
    playSlug: function (slug) {
      return (cargado || Promise.resolve()).then(function () {
        var i = tracks.findIndex(function (t) { return t.slug === slug; });
        if (i < 0) return;
        if (i === cur && tieneSrc) alternar(); else elegir(i, true);
      });
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
