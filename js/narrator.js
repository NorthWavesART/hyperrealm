/* Hyperrealm — narrator.js  (modul-id 'narrator')
   "Berättarläget": berättarrösten från trailern och de två spelvideorna (samma röst), som en spelare.
   Ljudfiler: audio/narr/<id>.mp3 (mono 64 kbit/s). Repliker: data/narr.json =
     [{ id, part:'Trailer'|'Del 1'|'Del 2', chapter, text, file, dur }]  (laddas med fetch först när den behövs)

   API   HR.narrator = { open(), close(), toggle(), isOpen(), play(id|index?), pause(), next(), prev(), playing(),
                         follow(on?) -> bool, background() -> bool, speed(v?) -> 0.9..1.3, current() -> post|null,
                         ready() -> Promise<lista>, _stats() }
   Ark:  egen DOM (.narr-sheet), sätter HR.state.modal medan det är öppet (som travel.js). Delar Trailer / Del 1 / Del 2,
         kapitellista, avskrift där aktuell replik lyser (tryck på en replik = spela den), spela/paus, föregående/nästa,
         fortsätt automatiskt, hastighet 0,9–1,3, "Spela i bakgrunden" (stänger arket, en liten minispelare fortsätter).
   Medan rösten hörs duckas rymd-/skeppsbädden (HR.audio.duck, nyckel 'narrator') och jazzen sänks (HR.jazz.volume,
   återställs efteråt). Följer HR.audio.muted() och inställningen volMaster.
   "Berättaren följer med" (av som standard): spelar EN passande replik första gången något händer (svart hål, maskhål,
   pulsar, hyperrealmen, kontakt, landning per himlakropp, rymdpromenad, Port Asfalt, Knutpunkten, tidsresa, låst signal).
   Replikerna väljs med nyckelord i texten. Nedkylning 40 s, aldrig över dialoger, modaler, paus eller Ronnys scen.
   Åtkomst: pausmenyn "Berättarläget", tangent O, startskärmen (modes.js anropar open()), VR: öppnar ett HR.xrui-kort.
   Händelser: 'narrator:open' 'narrator:close' 'narrator:play' {id} 'narrator:pause' 'narrator:follow' {on}          */
(function () {
  'use strict';
  var HR = window.HR; if (!HR || !HR.bus) return;

  var SPEEDS = [0.9, 1, 1.1, 1.2, 1.3];
  var PARTS = ['Trailer', 'Del 1', 'Del 2'];
  var PART_SUB = { 'Trailer': 'Trailern', 'Del 1': 'Spelvideo, del 1', 'Del 2': 'Spelvideo, del 2' };
  var FOLLOW_COOLDOWN = 40000;

  function save(k, v) { try { HR.save.set('narr.' + k, v); } catch (e) { /* ignorera */ } }
  function load(k, d) { try { var v = HR.save.get('narr.' + k, d); return v == null ? d : v; } catch (e) { return d; } }
  function fail(where, err) { try { (HR.errors || []).push({ where: 'narrator:' + where, message: String(err && err.message || err) }); } catch (e) { /* ignorera */ } }
  function emit(n, p) { try { HR.bus.emit(n, p || {}); } catch (e) { fail('emit', e); } }
  function toast(t, tone) { try { if (HR.ui && HR.ui.toast) HR.ui.toast(t, tone); } catch (e) { /* ignorera */ } }

  var N = {
    list: null, loading: null, byId: {}, cur: -1, part: 'Del 1', open: false, bg: false,
    speed: +load('speed', 1) || 1, auto: load('auto', true) !== false, follow: !!load('follow', false),
    playing: false, wantPlay: false, followLine: false, lastFollow: 0, used: load('used', {}) || {},
    hiddenPaused: false, advanceT: 0, releaseT: 0, ducked: false, jazzSet: null, jazzWas: null, primed: false
  };
  if (SPEEDS.indexOf(N.speed) < 0) N.speed = 1;

  // ------------------------------------------------------------------ data
  function ready() {
    if (N.list) return Promise.resolve(N.list);
    if (N.loading) return N.loading;
    N.loading = fetch('data/narr.json', { cache: 'force-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (arr) {
      if (!Array.isArray(arr)) throw new Error('fel format');
      N.list = arr.filter(function (x) { return x && x.id && x.file && PARTS.indexOf(x.part) >= 0; });
      N.list.forEach(function (x, i) { x.i = i; N.byId[x.id] = x; });
      var last = N.byId[load('pos', '')];
      if (last) { N.cur = last.i; N.part = last.part; }
      return N.list;
    }).catch(function (e) { N.loading = null; throw e; });
    return N.loading;
  }
  function partLines(p) { return (N.list || []).filter(function (x) { return x.part === p; }); }
  function chapters(p) {
    var out = [], m = {};
    partLines(p).forEach(function (x) {
      var c = m[x.chapter];
      if (!c) { c = m[x.chapter] = { name: x.chapter, first: x.i, n: 0, dur: 0 }; out.push(c); }
      c.n++; c.dur += x.dur || 0;
    });
    return out;
  }
  function fmtDur(s) { s = Math.max(0, Math.round(s || 0)); var m = Math.floor(s / 60), r = s % 60; return m + ':' + (r < 10 ? '0' : '') + r; }

  // ------------------------------------------------------------------ ljud
  var au = null, pre = null;
  var SILENT = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQQAAAAAAAAA';
  function audioEl() {
    if (au) return au;
    au = new Audio(); au.preload = 'auto';
    try { au.preservesPitch = true; au.mozPreservesPitch = true; au.webkitPreservesPitch = true; } catch (e) { /* ignorera */ }
    au.addEventListener('playing', function () { if (au._prime) return; N.playing = true; duck(true); paint(); });
    au.addEventListener('pause', function () { if (au._prime) return; N.playing = false; paint(); if (!N.advanceT) duckSoon(); });
    au.addEventListener('ended', onEnded);
    au.addEventListener('timeupdate', paintTime);
    au.addEventListener('loadedmetadata', paintTime);
    au.addEventListener('error', function () {
      if (au._prime || !au.getAttribute('src')) return;
      N.playing = false; paint(); duckSoon();
      setMsg('Kunde inte spela upp repliken.');
    });
    return au;
  }
  function vol() {
    var v = 1;
    try { var m = HR.settings && HR.settings.get && HR.settings.get('volMaster'); if (typeof m === 'number') v = m; } catch (e) { /* ignorera */ }
    return Math.max(0, Math.min(1, v));
  }
  function isMuted() { try { return !!(HR.audio && HR.audio.muted && HR.audio.muted()); } catch (e) { return false; } }
  function syncLevel() { if (!au) return; au.muted = isMuted(); au.volume = vol(); au.playbackRate = N.speed; }
  // iOS: elementet måste ha spelats inifrån en användargest en gång innan händelser får starta det
  function prime() {
    if (N.primed) return; var a = audioEl(); N.primed = true;
    if (a.getAttribute('src')) return;
    a._prime = true; a.muted = true; a.src = SILENT;
    var p = a.play();
    // om en riktig replik hann starta under tiden (playIndex nollar _prime) rör vi ingenting
    var done = function () { if (!a._prime) return; a.pause(); a._prime = false; a.removeAttribute('src'); try { a.load(); } catch (e) { /* ignorera */ } syncLevel(); };
    if (p && p.then) p.then(done, function () { if (a._prime) { a._prime = false; N.primed = false; } }); else done();
  }

  function playIndex(i, opts) {
    opts = opts || {};
    if (!N.list || !N.list[i]) return false;
    var x = N.list[i], a = audioEl();
    clearTimeout(N.advanceT); N.advanceT = 0; clearTimeout(N.releaseT);
    a._prime = false;
    N.cur = i; N.followLine = !!opts.follow; N.wantPlay = true;
    if (!opts.follow) { save('pos', x.id); if (N.part !== x.part) { N.part = x.part; if (N.open) renderPart(); } }
    a.src = x.file; syncLevel();
    var p = a.play();
    if (p && p.catch) p.catch(function (e) {
      if (e && e.name === 'AbortError') return;
      N.playing = false; paint(); duckSoon();
      if (!opts.follow) setMsg('Tryck på spela för att höra rösten.');
    });
    duck(true); preload(i + 1); paint(); markLine(true);
    if (isMuted() && !opts.follow) setMsg('Ljudet är avstängt i spelet. Slå på det för att höra berättaren.');
    emit('narrator:play', { id: x.id, follow: !!opts.follow });
    return true;
  }
  function preload(i) {
    var x = N.list && N.list[i]; if (!x) return;
    try { if (!pre) { pre = new Audio(); pre.preload = 'auto'; pre.muted = true; } if (pre._f !== x.file) { pre._f = x.file; pre.src = x.file; } } catch (e) { /* ignorera */ }
  }
  function onEnded() {
    if (au && au._prime) return;
    N.playing = false; N.wantPlay = false;
    var x = N.list && N.list[N.cur];
    if (N.followLine) { N.followLine = false; duckSoon(); paint(); hideMiniSoon(); return; }
    var nx = N.list && N.list[N.cur + 1];
    if (N.auto && x && nx && nx.part === x.part) {
      N.advanceT = setTimeout(function () { N.advanceT = 0; playIndex(N.cur + 1); }, 420);
      paint(); return;
    }
    duckSoon(); paint();
  }
  function pause() {
    clearTimeout(N.advanceT); N.advanceT = 0; N.wantPlay = false;
    if (au) au.pause();
    duckSoon(); paint(); emit('narrator:pause', {});
  }
  function resume() {
    if (!N.list) return false;
    if (N.cur < 0) { var first = partLines(N.part)[0]; return first ? playIndex(first.i) : false; }
    var a = audioEl();
    if (!a.getAttribute('src') || a.ended || N.followLine) return playIndex(N.cur);
    N.wantPlay = true; syncLevel();
    var p = a.play(); if (p && p.catch) p.catch(function () { N.playing = false; paint(); });
    duck(true); paint(); return true;
  }
  function togglePlay() { if (N.playing || N.advanceT) pause(); else resume(); }
  function step(d) {
    if (!N.list) return false;
    var i = N.cur < 0 ? partLines(N.part)[0].i : N.cur + d;
    if (d < 0 && au && au.currentTime > 2.5 && N.playing) i = N.cur;      // som en vanlig spelare: först till början
    if (i < 0 || i >= N.list.length) return false;
    return playIndex(i);
  }

  // ducka bäddarna och jazzen medan rösten hörs
  function duck(on) {
    clearTimeout(N.releaseT);
    if (on) {
      if (N.ducked) return; N.ducked = true;
      try { if (HR.audio && HR.audio.duck) HR.audio.duck(0.7, 0.5, 'narrator'); } catch (e) { fail('duck', e); }
      try {
        if (HR.jazz && HR.jazz.volume) {
          var v = HR.jazz.volume(); N.jazzWas = v; N.jazzSet = Math.round(v * 0.45 * 1000) / 1000;
          save('jazzRestore', v); HR.jazz.volume(N.jazzSet);
        }
      } catch (e) { fail('jazz', e); }
    } else {
      if (!N.ducked) return; N.ducked = false;
      try { if (HR.audio && HR.audio.duck) HR.audio.duck(0, 0.9, 'narrator'); } catch (e) { fail('unduck', e); }
      restoreJazz();
    }
  }
  function restoreJazz() {
    try {
      if (N.jazzWas != null && HR.jazz && HR.jazz.volume) {
        // bara om spelaren inte själv har ändrat volymen under tiden
        if (Math.abs(HR.jazz.volume() - N.jazzSet) < 0.002) HR.jazz.volume(N.jazzWas);
      }
    } catch (e) { fail('jazzRestore', e); }
    N.jazzWas = null; N.jazzSet = null; save('jazzRestore', null);
  }
  function duckSoon() { clearTimeout(N.releaseT); N.releaseT = setTimeout(function () { if (!N.playing && !N.advanceT) duck(false); }, 900); }

  // ------------------------------------------------------------------ "Berättaren följer med"
  var FOLLOW = [
    { key: 'blackhole', kw: /svart(a)? hål/i },
    { key: 'wormhole', kw: /maskhål/i },
    { key: 'pulsar', kw: /pulsar/i },
    { key: 'hyper', kw: /hyperrealmen/i },
    { key: 'contact', kw: /kontakt|anrop|svarar|civilisation/i },
    { key: 'land:moon', kw: /månen|sjättedel/i },
    { key: 'land:mars', kw: /\bmars\b/i },
    { key: 'land:titan', kw: /titan/i },
    { key: 'land:europa', kw: /europa/i },
    { key: 'land', kw: /landa|landning/i },
    { key: 'hull', kw: /linan|skrov|luftsluss|rymdpromenad/i },
    { key: 'port', kw: /port asfalt/i },
    { key: 'knut', kw: /knutpunkten/i },
    { key: 'time', kw: /bakåt i tiden|tidsres|första stjärnorna|i tiden/i },
    { key: 'lock', kw: /^låst/i },
    { key: 'ship', kw: /lyssnaren/i }
  ];
  var FMAP = {}; FOLLOW.forEach(function (f) { FMAP[f.key] = f; });
  // förstaval där en replik passar särskilt bra; annars avgör nyckelorden (tidigt i texten, kort, inte en sammanfattning)
  var PREFER = { 'land:moon': ['s07_08', 's07_02'], 'land:titan': ['d08_04'], 'land:europa': ['d02_06'], time: ['s03_03'], contact: ['s05a_04'], hull: ['d07_01'] };
  var NOISE = /klipp|trycker|flyg dit|res dit|tack för|nästa stopp|nu ska vi/i;
  function pickLine(key) {
    var f = FMAP[key]; if (!f || !N.list) return null;
    var pref = PREFER[key] || [];
    for (var j = 0; j < pref.length; j++) { var px = N.byId[pref[j]]; if (px && !N.used['line:' + px.id]) return px; }
    var best = null, bestScore = -1e9;
    N.list.forEach(function (x) {
      var m = f.kw.exec(x.text); if (!m) return;
      var d = x.dur || 6, s = 0, cats = 0;
      FOLLOW.forEach(function (g) { if (g.kw.test(x.text)) cats++; });
      if (x.part === 'Trailer') s -= 6;
      if (d < 2.2) s -= 4; else if (d > 14) s -= (d - 14) * 0.6; else s += 3;
      if (m.index < 25) s += 2;
      if (cats >= 3) s -= 5;
      if (NOISE.test(x.text)) s -= 3;
      if (N.used['line:' + x.id]) s -= 20;
      s -= x.i * 0.001;                                  // tidigt i berättelsen först
      if (s > bestScore) { bestScore = s; best = x; }
    });
    return best;
  }
  function busy() {
    try {
      if (!HR.state.started || HR.state.paused || HR.state.modal || N.open) return true;
      if (HR.dialog && HR.dialog.isOpen && HR.dialog.isOpen()) return true;
      if (HR.ronnyeva && HR.ronnyeva.state && HR.ronnyeva.state().scene) return true;
      if (HR.xr && HR.xr.active && HR.xr.active() && !HR.xrui) return true;
      if (document.hidden) return true;
    } catch (e) { return true; }
    return false;
  }
  var pend = null;
  function trigger(key) {
    if (!N.follow || N.used[key]) return;
    if (pend && pend.key === key) return;
    pend = { key: key, until: Date.now() + 25000 };
    ready().then(tryPending, function () { pend = null; });
  }
  function tryPending() {
    if (!pend || !N.list) return;
    if (Date.now() > pend.until) { pend = null; return; }
    if (!N.follow || N.used[pend.key]) { pend = null; return; }
    if (busy() || N.playing || N.advanceT || isMuted() || Date.now() - N.lastFollow < FOLLOW_COOLDOWN) return;   // försök igen i tick()
    var key = pend.key; pend = null;
    var x = pickLine(key); N.used[key] = 1;
    if (x) { N.used['line:' + x.id] = 1; N.lastFollow = Date.now(); playIndex(x.i, { follow: true }); showMini(true); }
    save('used', N.used);
  }
  function hookFollow() {
    var on = function (n, fn) { HR.bus.on(n, function (p) { try { fn(p || {}); } catch (e) { fail('follow:' + n, e); } }); };
    on('discover', function (p) {
      var inf = p.info || {}, s = (p.id || '') + ' ' + (inf.kind || '') + ' ' + (inf.title || '');
      if (inf.kind === 'blackhole') trigger('blackhole');
      else if (inf.kind === 'wormhole') trigger('wormhole');
      else if (/pulsar/i.test(s)) trigger('pulsar');
    });
    on('blackhole:near', function () { trigger('blackhole'); });
    on('wormhole:enter', function () { trigger('wormhole'); });
    on('hyper', function (p) { if (p.on) trigger('hyper'); });
    on('contact', function () { trigger('contact'); });
    on('landing:land', function (p) {
      var b = p.body || {}, s = ((b.id || '') + ' ' + (b.name || '') + ' ' + ((p.site && p.site.id) || '')).toLowerCase();
      var k = /moon|mån/.test(s) ? 'land:moon' : /mars|asfalt/.test(s) ? 'land:mars' : /titan/.test(s) ? 'land:titan' : /europa/.test(s) ? 'land:europa' : 'land';
      trigger(k);
    });
    on('place:enter', function (p) {
      var id = p.place && (p.place.id || p.place);
      if (id === 'hull') trigger('hull');
      else if (id === 'port-asfalt') trigger('port');
      else if (id === 'knutpunkten') trigger('knut');
    });
    on('time', function (p) { if (p.jump) trigger('time'); });
    on('signal:lock', function () { trigger('lock'); });
  }
  function setFollow(on) {
    if (on == null) return N.follow;
    N.follow = !!on; save('follow', N.follow);
    if (N.follow) { prime(); ready().catch(function () {}); }
    else if (N.followLine && N.playing) pause();
    paint(); emit('narrator:follow', { on: N.follow });
    return N.follow;
  }

  // ------------------------------------------------------------------ DOM
  var CSS = [
    '.narr-sheet{position:fixed;inset:0;z-index:32;display:flex;align-items:center;justify-content:center;background:rgba(2,4,9,.78);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);padding:calc(14px + var(--sat,0px)) 14px calc(14px + var(--sab,0px));font:400 15px/1.45 var(--f-body,system-ui)}',
    '.narr-card{width:min(980px,100%);height:min(720px,100%);display:flex;flex-direction:column;background:linear-gradient(180deg,rgba(14,19,32,.97),rgba(7,10,18,.97));border:1px solid var(--line,rgba(160,190,230,.18));border-radius:16px;box-shadow:0 24px 80px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.04);overflow:hidden;color:var(--text,#e9e6dc)}',
    '.narr-head{display:flex;align-items:center;gap:12px;padding:16px 18px 10px}',
    '.narr-ttl{flex:1;min-width:0}.narr-eye{font:600 10.5px/1 var(--f-mono,monospace);letter-spacing:.22em;text-transform:uppercase;color:var(--cold,#7fd6ff);margin-bottom:5px}',
    '.narr-ttl h2{margin:0;font:700 24px/1.05 var(--f-display,system-ui);letter-spacing:.03em}',
    '.narr-x{flex:none;width:40px;height:40px;border-radius:12px;border:1px solid var(--line,rgba(160,190,230,.18));background:rgba(255,255,255,.03);color:var(--text,#eee);font-size:18px;cursor:pointer}',
    '.narr-x:hover{border-color:rgba(255,179,71,.5)}',
    '.narr-tabs{display:flex;gap:6px;padding:0 18px 12px}',
    '.narr-tab{flex:1;min-width:0;padding:9px 10px 8px;border-radius:11px;border:1px solid var(--line,rgba(160,190,230,.18));background:rgba(255,255,255,.025);color:var(--dim,#8f97a8);cursor:pointer;text-align:left}',
    '.narr-tab b{display:block;font:600 14px/1.1 var(--f-display,system-ui);color:var(--text,#eee);letter-spacing:.03em}.narr-tab span{font:500 11px/1.3 var(--f-mono,monospace)}',
    '.narr-tab.on{border-color:rgba(255,179,71,.65);background:rgba(255,179,71,.09)}.narr-tab.on b{color:var(--signal,#ffb347)}',
    '.narr-body{flex:1;min-height:0;display:flex;border-top:1px solid var(--line,rgba(160,190,230,.18));border-bottom:1px solid var(--line,rgba(160,190,230,.18))}',
    '.narr-chaps{width:250px;flex:none;overflow:auto;padding:8px;border-right:1px solid var(--line,rgba(160,190,230,.18));background:rgba(0,0,0,.14)}',
    '.narr-chap{display:flex;width:100%;gap:9px;align-items:baseline;padding:8px 9px;border:0;border-radius:9px;background:none;color:var(--text,#eee);text-align:left;cursor:pointer;font:500 13.5px/1.25 var(--f-body,system-ui)}',
    '.narr-chap .n{font:600 10.5px/1 var(--f-mono,monospace);color:var(--dim,#8f97a8);width:18px;flex:none}.narr-chap .c{flex:1;min-width:0}.narr-chap .d{font:500 11px/1 var(--f-mono,monospace);color:var(--dim,#8f97a8)}',
    '.narr-chap:hover{background:rgba(255,255,255,.04)}.narr-chap.on{background:rgba(255,179,71,.1);color:var(--signal,#ffb347)}.narr-chap.on .n{color:var(--signal,#ffb347)}',
    '.narr-lines{flex:1;min-width:0;overflow:auto;padding:10px 12px 40px;scroll-behavior:smooth}',
    '.narr-ch{margin:14px 6px 6px;font:600 10.5px/1 var(--f-mono,monospace);letter-spacing:.2em;text-transform:uppercase;color:var(--cold,#7fd6ff)}.narr-ch:first-child{margin-top:4px}',
    '.narr-line{display:flex;gap:10px;width:100%;padding:9px 10px;border:1px solid transparent;border-radius:10px;background:none;color:#c9cdd6;text-align:left;cursor:pointer;font:400 15px/1.5 var(--f-body,system-ui);-webkit-user-select:text;user-select:text}',
    '.narr-line:hover{background:rgba(255,255,255,.035);color:var(--text,#eee)}',
    '.narr-line .k{flex:none;width:30px;padding-top:3px;font:500 11px/1.2 var(--f-mono,monospace);color:rgba(143,151,168,.7)}',
    '.narr-line.on{background:rgba(255,179,71,.09);border-color:rgba(255,179,71,.4);color:#fff3df}.narr-line.on .k{color:var(--signal,#ffb347)}',
    '.narr-eq{display:none;gap:2px;align-items:flex-end;height:12px;margin-top:2px}.narr-line.on.live .narr-eq{display:flex}.narr-line.on.live .k i{display:none}',
    '.narr-eq b{width:3px;background:var(--signal,#ffb347);border-radius:1px;animation:narrEq .9s ease-in-out infinite}.narr-eq b:nth-child(2){animation-delay:-.3s}.narr-eq b:nth-child(3){animation-delay:-.6s}',
    '@keyframes narrEq{0%,100%{height:3px}50%{height:12px}}',
    '.narr-msg{padding:7px 18px;font-size:13px;color:var(--signal,#ffb347);background:rgba(255,179,71,.06);display:flex;gap:10px;align-items:center;flex-wrap:wrap}',
    '.narr-msg button{padding:5px 10px;border-radius:8px;border:1px solid rgba(255,179,71,.5);background:rgba(255,179,71,.12);color:var(--signal,#ffb347);cursor:pointer;font:600 12.5px/1 var(--f-body,system-ui)}',
    '.narr-foot{padding:10px 18px 14px;display:flex;flex-direction:column;gap:8px}',
    '.narr-now{display:flex;gap:10px;align-items:baseline;min-width:0;font:500 12px/1.2 var(--f-mono,monospace);color:var(--dim,#8f97a8)}.narr-now .ch{color:var(--signal,#ffb347);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.narr-now .tm{margin-left:auto;white-space:nowrap}',
    '.narr-seek{width:100%;height:18px;margin:0;accent-color:var(--signal,#ffb347);cursor:pointer;background:none}',
    '.narr-ctl{display:flex;align-items:center;gap:10px;flex-wrap:wrap}',
    '.narr-tp{display:flex;align-items:center;gap:8px}',
    '.narr-ib{width:44px;height:44px;border-radius:50%;border:1px solid var(--line,rgba(160,190,230,.18));background:rgba(255,255,255,.03);color:var(--text,#eee);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0}',
    '.narr-ib svg{width:20px;height:20px}.narr-ib:hover{border-color:rgba(255,179,71,.5)}',
    '.narr-ib.big{width:56px;height:56px;background:var(--signal,#ffb347);border-color:var(--signal,#ffb347);color:#1a1205;box-shadow:0 0 24px rgba(255,179,71,.35)}.narr-ib.big svg{width:24px;height:24px}',
    '.narr-opts{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-left:auto}',
    '.narr-pill{padding:8px 11px;border-radius:999px;border:1px solid var(--line,rgba(160,190,230,.18));background:rgba(255,255,255,.03);color:var(--dim,#8f97a8);cursor:pointer;font:600 12.5px/1 var(--f-body,system-ui);white-space:nowrap}',
    '.narr-pill.on{color:var(--ok,#8fe3a2);border-color:rgba(143,227,162,.5);background:rgba(143,227,162,.08)}',
    '.narr-pill.spd{color:var(--text,#eee);font-family:var(--f-mono,monospace)}',
    '.narr-pill.bgb{color:#1a1205;background:var(--cold,#7fd6ff);border-color:var(--cold,#7fd6ff)}',
    '.narr-err{padding:40px 20px;text-align:center;color:var(--dim,#8f97a8)}',
    /* minispelare */
    '.narr-mini{position:fixed;z-index:8;right:calc(12px + var(--sar,0px));bottom:calc(124px + var(--sab,0px));display:flex;align-items:center;gap:8px;width:min(400px,calc(100% - 24px));padding:6px 6px 6px 6px;border-radius:999px;background:rgba(10,14,24,.9);border:1px solid rgba(255,179,71,.35);box-shadow:0 8px 30px rgba(0,0,0,.45);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);color:var(--text,#eee);font:500 13px/1.25 var(--f-body,system-ui);pointer-events:auto}',
    '.narr-mini .narr-ib{width:34px;height:34px}.narr-mini .narr-ib svg{width:16px;height:16px}.narr-mini .narr-ib.big{width:36px;height:36px;box-shadow:none}',
    '.narr-mini .tx{flex:1;min-width:0;display:flex;flex-direction:column;padding:0 4px;cursor:pointer}.narr-mini .tx small{font:600 9.5px/1.1 var(--f-mono,monospace);letter-spacing:.16em;text-transform:uppercase;color:var(--signal,#ffb347)}',
    '.narr-mini .tx span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '@media (max-width:720px){',
    ' .narr-sheet{padding:0}.narr-card{width:100%;height:100%;border-radius:0;border:0;padding-top:var(--sat,0px);padding-bottom:var(--sab,0px)}',
    ' .narr-tab{padding:7px 9px 6px}.narr-tab .sub{display:none}.narr-tab span{font-size:10.5px}',
    ' .narr-head{padding:12px 14px 8px}.narr-ttl h2{font-size:21px}.narr-tabs{padding:0 14px 10px}',
    ' .narr-body{flex-direction:column}',
    ' .narr-chaps{width:auto;display:flex;gap:6px;overflow-x:auto;overflow-y:hidden;padding:8px 12px;border-right:0;border-bottom:1px solid var(--line,rgba(160,190,230,.18));flex:none;scrollbar-width:none}',
    ' .narr-chap{width:auto;flex:none;white-space:nowrap;border:1px solid var(--line,rgba(160,190,230,.18));border-radius:999px;padding:7px 11px}.narr-chap .d{display:none}',
    ' .narr-lines{padding:8px 8px 30px}.narr-line{font-size:15.5px}',
    ' .narr-foot{padding:8px 14px 12px}.narr-ctl{justify-content:center}.narr-opts{margin-left:0;justify-content:center;width:100%}',
    ' .narr-mini{top:calc(156px + var(--sat,0px));bottom:auto;width:auto}.narr-mini .tx{display:none}',
    '}'
  ].join('');
  var IC = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6.5" y="5.5" width="4" height="13" rx="1"/><rect x="13.5" y="5.5" width="4" height="13" rx="1"/></svg>',
    prev: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="6" width="2.4" height="12" rx="1"/><path d="M19 6v12L8.5 12z"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="16.6" y="6" width="2.4" height="12" rx="1"/><path d="M5 6v12l10.5-6z"/></svg>',
    open: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 8h14M5 12h14M5 16h9"/></svg>',
    stop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>'
  };
  function el(tag, attrs, kids) {
    var e = document.createElement(tag), k;
    for (k in attrs || {}) {
      if (k === 'text') e.textContent = attrs[k]; else if (k === 'html') e.innerHTML = attrs[k]; else e.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c) e.appendChild(c); });
    return e;
  }
  function ib(icon, label, cls) { var b = el('button', { type: 'button', class: 'narr-ib' + (cls ? ' ' + cls : ''), 'aria-label': label, title: label, html: IC[icon] }); return b; }

  var U = {};
  function build() {
    if (U.sheet) return;
    U.sheet = el('div', { class: 'narr-sheet hide', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Berättarläget' });
    U.x = el('button', { type: 'button', class: 'narr-x', 'aria-label': 'Stäng', text: '✕' });
    var head = el('div', { class: 'narr-head' }, [el('div', { class: 'narr-ttl' }, [el('div', { class: 'narr-eye', text: 'Berättarläget' }), el('h2', { text: 'Lyssna på berättaren' })]), U.x]);
    U.tabs = {}; var tabs = el('div', { class: 'narr-tabs', role: 'tablist' });
    PARTS.forEach(function (p) {
      var t = el('button', { type: 'button', class: 'narr-tab', role: 'tab' }, [el('b', { text: p }), el('span', { class: 'sub', text: PART_SUB[p] + ' · ' }), el('span', { class: 'meta' })]);
      t.addEventListener('click', function () { N.part = p; renderPart(); });
      U.tabs[p] = t; tabs.appendChild(t);
    });
    U.chaps = el('nav', { class: 'narr-chaps', 'aria-label': 'Kapitel' });
    U.lines = el('div', { class: 'narr-lines' });
    var body = el('div', { class: 'narr-body' }, [U.chaps, U.lines]);
    U.msg = el('div', { class: 'narr-msg hide', role: 'status' });
    U.nowCh = el('span', { class: 'ch' }); U.nowTm = el('span', { class: 'tm' });
    var now = el('div', { class: 'narr-now' }, [U.nowCh, U.nowTm]);
    U.seek = el('input', { type: 'range', class: 'narr-seek', min: '0', max: '1000', value: '0', 'aria-label': 'Position i repliken' });
    U.prev = ib('prev', 'Föregående replik'); U.play = ib('play', 'Spela', 'big'); U.next = ib('next', 'Nästa replik');
    U.spd = el('button', { type: 'button', class: 'narr-pill spd', title: 'Uppläsningshastighet' });
    U.auto = el('button', { type: 'button', class: 'narr-pill', title: 'Gå vidare till nästa replik automatiskt' });
    U.fol = el('button', { type: 'button', class: 'narr-pill', title: 'Berättaren säger en passande replik första gången du hittar ett svart hål, ett maskhål, landar och så vidare' });
    U.bg = el('button', { type: 'button', class: 'narr-pill bgb', text: 'Spela i bakgrunden', title: 'Stäng arket och fortsätt lyssna medan du flyger' });
    var ctl = el('div', { class: 'narr-ctl' }, [el('div', { class: 'narr-tp' }, [U.prev, U.play, U.next]), el('div', { class: 'narr-opts' }, [U.spd, U.auto, U.fol, U.bg])]);
    var foot = el('div', { class: 'narr-foot' }, [now, U.seek, ctl]);
    U.card = el('div', { class: 'narr-card' }, [head, tabs, body, U.msg, foot]);
    U.sheet.appendChild(U.card); document.body.appendChild(U.sheet);

    U.x.addEventListener('click', function () { close(); });
    U.sheet.addEventListener('click', function (e) { if (e.target === U.sheet) close(); });
    U.play.addEventListener('click', function () { prime(); togglePlay(); });
    U.prev.addEventListener('click', function () { step(-1); });
    U.next.addEventListener('click', function () { step(1); });
    U.spd.addEventListener('click', function () { setSpeed(SPEEDS[(SPEEDS.indexOf(N.speed) + 1) % SPEEDS.length]); });
    U.auto.addEventListener('click', function () { N.auto = !N.auto; save('auto', N.auto); paint(); });
    U.fol.addEventListener('click', function () { setFollow(!N.follow); });
    U.bg.addEventListener('click', function () { playBackground(); });
    U.seek.addEventListener('input', function () { if (au && isFinite(au.duration) && au.duration > 0) au.currentTime = au.duration * (+U.seek.value / 1000); });
    U.lines.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.narr-line') : null; if (!b) return;
      var sel = window.getSelection && String(window.getSelection()); if (sel && sel.length > 2) return;
      prime(); var i = +b.getAttribute('data-i');
      if (i === N.cur && !N.followLine && (N.playing || N.advanceT)) pause(); else playIndex(i);
    });
    U.chaps.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.narr-chap') : null; if (!b) return;
      prime(); playIndex(+b.getAttribute('data-i'));
    });
  }
  function setMsg(text, btn) {
    if (!U.msg) return;
    if (!text) { U.msg.classList.add('hide'); U.msg.innerHTML = ''; return; }
    U.msg.innerHTML = ''; U.msg.appendChild(el('span', { text: text }));
    if (btn) { var b = el('button', { type: 'button', text: btn.label }); b.addEventListener('click', btn.onClick); U.msg.appendChild(b); }
    U.msg.classList.remove('hide');
  }
  function paintMuteMsg() {
    if (!U.msg || !N.open) return;
    if (isMuted()) setMsg('Ljudet är avstängt i spelet.', { label: 'Slå på ljudet', onClick: function () { try { HR.audio.setMuted(false); } catch (e) { /* ignorera */ } syncLevel(); paintMuteMsg(); } });
    else if (U.msg.textContent.indexOf('avstängt') >= 0) setMsg('');
  }
  function renderPart() {
    if (!U.sheet || !N.list) return;
    PARTS.forEach(function (p) {
      U.tabs[p].classList.toggle('on', p === N.part);
      U.tabs[p].setAttribute('aria-selected', p === N.part ? 'true' : 'false');
      var ls = partLines(p), d = ls.reduce(function (a, x) { return a + (x.dur || 0); }, 0);
      U.tabs[p].lastChild.textContent = ls.length + ' repliker · ' + fmtDur(d);
    });
    U.chaps.innerHTML = ''; U.lines.innerHTML = '';
    var chs = chapters(N.part), lastCh = null, k = 0;
    chs.forEach(function (c, j) {
      U.chaps.appendChild(el('button', { type: 'button', class: 'narr-chap', 'data-i': String(c.first), 'data-ch': c.name },
        [el('span', { class: 'n', text: (j < 9 ? '0' : '') + (j + 1) }), el('span', { class: 'c', text: c.name }), el('span', { class: 'd', text: fmtDur(c.dur) })]));
    });
    var frag = document.createDocumentFragment();
    partLines(N.part).forEach(function (x) {
      if (x.chapter !== lastCh) { lastCh = x.chapter; frag.appendChild(el('div', { class: 'narr-ch', text: x.chapter })); }
      k++;
      var kk = el('span', { class: 'k' }, [el('i', { text: (k < 10 ? '0' : '') + k }), el('span', { class: 'narr-eq', html: '<b></b><b></b><b></b>' })]);
      kk.firstChild.style.fontStyle = 'normal';
      frag.appendChild(el('button', { type: 'button', class: 'narr-line', 'data-i': String(x.i), 'data-id': x.id }, [kk, el('span', { text: x.text })]));
    });
    U.lines.appendChild(frag);
    markLine(false); paint();
    var on = U.lines.querySelector('.narr-line.on');
    if (on) U.lines.scrollTop = Math.max(0, on.offsetTop - U.lines.clientHeight * 0.35); else U.lines.scrollTop = 0;
  }
  function markLine(scroll) {
    if (!U.lines) return;
    var x = N.list && N.list[N.cur], showOn = x && !N.followLine;
    var olds = U.lines.querySelectorAll('.narr-line.on'); for (var i = 0; i < olds.length; i++) olds[i].classList.remove('on', 'live');
    var oc = U.chaps.querySelectorAll('.narr-chap.on'); for (i = 0; i < oc.length; i++) oc[i].classList.remove('on');
    if (!showOn || x.part !== N.part) return;
    var b = U.lines.querySelector('.narr-line[data-i="' + x.i + '"]');
    if (b) { b.classList.add('on'); b.classList.toggle('live', N.playing); if (scroll && N.open) { var top = b.offsetTop - U.lines.clientHeight * 0.35; U.lines.scrollTo ? U.lines.scrollTo({ top: Math.max(0, top), behavior: 'smooth' }) : (U.lines.scrollTop = top); } }
    var chs = U.chaps.querySelectorAll('.narr-chap');
    for (i = 0; i < chs.length; i++) if (chs[i].getAttribute('data-ch') === x.chapter) { chs[i].classList.add('on'); if (scroll && N.open && chs[i].scrollIntoView && getComputedStyle(U.chaps).overflowX === 'auto') try { chs[i].scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) { /* ignorera */ } }
  }
  function paint() {
    var x = N.list && N.list[N.cur], live = N.playing || !!N.advanceT;
    if (U.sheet) {
      U.play.innerHTML = live ? IC.pause : IC.play; U.play.setAttribute('aria-label', live ? 'Paus' : 'Spela'); U.play.title = live ? 'Paus' : 'Spela';
      U.spd.textContent = (N.speed === 1 ? '1,0' : String(N.speed).replace('.', ',')) + '×';
      U.auto.textContent = 'Fortsätt automatiskt'; U.auto.classList.toggle('on', N.auto); U.auto.setAttribute('aria-pressed', N.auto ? 'true' : 'false');
      U.fol.textContent = 'Berättaren följer med'; U.fol.classList.toggle('on', N.follow); U.fol.setAttribute('aria-pressed', N.follow ? 'true' : 'false');
      if (x && !N.followLine) {
        var ls = partLines(x.part), pos = ls.indexOf(x) + 1;
        U.nowCh.textContent = x.part + ' · ' + x.chapter + ' · ' + pos + '/' + ls.length;
      } else U.nowCh.textContent = 'Välj en replik eller tryck på spela';
      var on = U.lines && U.lines.querySelector('.narr-line.on'); if (on) on.classList.toggle('live', N.playing);
    }
    paintMini(); paintTime();
  }
  function paintTime() {
    if (!U.sheet || !au) return;
    var d = au.duration, t = au.currentTime || 0;
    if (!isFinite(d) || d <= 0) { var x = N.list && N.list[N.cur]; d = x ? x.dur : 0; }
    if (N.followLine) { U.nowTm.textContent = ''; U.seek.value = '0'; return; }
    U.nowTm.textContent = fmtDur(t) + ' / ' + fmtDur(d);
    if (document.activeElement !== U.seek) U.seek.value = String(d > 0 ? Math.round(1000 * t / d) : 0);
  }
  function setSpeed(v) {
    if (v == null) return N.speed;
    v = Math.max(0.9, Math.min(1.3, +v || 1)); v = Math.round(v * 10) / 10;
    N.speed = v; save('speed', v); syncLevel(); paint(); return v;
  }

  // minispelare
  var mini = null;
  function buildMini() {
    if (mini) return;
    mini = { el: el('div', { class: 'narr-mini hide', role: 'region', 'aria-label': 'Berättaren' }) };
    mini.play = ib('pause', 'Paus', 'big');
    mini.small = el('small', { text: 'Berättaren' }); mini.text = el('span');
    mini.tx = el('div', { class: 'tx', title: 'Öppna Berättarläget' }, [mini.small, mini.text]);
    mini.open = ib('open', 'Öppna Berättarläget'); mini.stop = ib('stop', 'Stoppa berättaren');
    [mini.play, mini.tx, mini.open, mini.stop].forEach(function (c) { mini.el.appendChild(c); });
    document.body.appendChild(mini.el);
    mini.play.addEventListener('click', function () { togglePlay(); });
    mini.tx.addEventListener('click', function () { open(); });
    mini.open.addEventListener('click', function () { open(); });
    mini.stop.addEventListener('click', function () { pause(); N.bg = false; showMini(false); });
  }
  var miniT = 0;
  function showMini(on) {
    buildMini(); clearTimeout(miniT);
    mini.el.classList.toggle('hide', !on || N.open);
    if (on) paintMini();
  }
  function hideMiniSoon() { if (N.bg) return; clearTimeout(miniT); miniT = setTimeout(function () { if (!N.playing && !N.bg) showMini(false); }, 2500); }
  function paintMini() {
    if (!mini) return;
    var x = N.list && N.list[N.cur], live = N.playing || !!N.advanceT;
    mini.play.innerHTML = live ? IC.pause : IC.play; mini.play.setAttribute('aria-label', live ? 'Paus' : 'Spela');
    mini.small.textContent = x ? (N.followLine ? 'Berättaren' : x.part + ' · ' + x.chapter) : 'Berättaren';
    mini.text.textContent = x ? x.text : '';
    mini.el.classList.toggle('hide', N.open || !(N.bg || N.followLine || live) || !x);
  }
  function playBackground() {
    prime();
    if (!N.playing && !N.advanceT) resume();
    N.bg = true; close(); showMini(true);
    toast('Berättaren fortsätter medan du flyger.', 'info');
  }

  // ------------------------------------------------------------------ öppna/stäng
  function open() {
    if (inXR()) { xrCard(); return; }
    build();
    if (N.open) return;
    N.open = true; U.sheet.classList.remove('hide'); HR.state.modal = true;
    if (mini) mini.el.classList.add('hide');
    try { if (HR.menu && HR.menu.isOpen && HR.menu.isOpen()) HR.menu.close(); } catch (e) { /* ignorera */ }
    if (!N.list) {
      U.lines.innerHTML = ''; U.lines.appendChild(el('div', { class: 'narr-err', text: 'Laddar berättaren …' }));
      ready().then(function () { if (N.open) { renderPart(); paintMuteMsg(); } }, function (e) {
        fail('load', e);
        U.lines.innerHTML = ''; U.lines.appendChild(el('div', { class: 'narr-err', text: 'Berättarläget kunde inte laddas här. Ljudfilerna behöver spelet öppnat från sin egen adress.' }));
      });
    } else renderPart();
    paintMuteMsg();
    emit('narrator:open', {});
    setTimeout(function () { try { U.play.focus({ preventScroll: true }); } catch (e) { /* ignorera */ } }, 30);
  }
  function close() {
    if (!N.open) return;
    N.open = false; U.sheet.classList.add('hide');
    var m = document.getElementById('modal');
    var travelOpen = false; try { travelOpen = !!(HR.travel && HR.travel.isOpen && HR.travel.isOpen()); } catch (e) { /* ignorera */ }
    if ((!m || m.classList.contains('hide')) && !travelOpen) HR.state.modal = false;
    if (N.playing || N.advanceT) { N.bg = true; showMini(true); }
    else paintMini();
    emit('narrator:close', {});
  }

  // VR: inget DOM-ark syns i headsetet, så ett HR.xrui-kort styr uppspelningen
  function inXR() { try { return !!(HR.xr && HR.xr.active && HR.xr.active()); } catch (e) { return false; } }
  var xrH = null;
  function xrSpec() {
    var x = N.list[N.cur] || partLines(N.part)[0];
    return {
      title: 'Berättarläget', text: x ? (x.part + ' · ' + x.chapter + '\n' + x.text) : '',
      buttons: [
        { label: (N.playing || N.advanceT) ? 'Paus' : 'Spela', onClick: function () { prime(); togglePlay(); setTimeout(xrUpdate, 60); return false; } },
        { label: 'Nästa', onClick: function () { step(1); setTimeout(xrUpdate, 60); return false; } },
        { label: 'Föregående', onClick: function () { step(-1); setTimeout(xrUpdate, 60); return false; } },
        { label: 'Stäng', onClick: function () { xrH = null; } }
      ]
    };
  }
  function xrUpdate() { try { if (xrH && xrH.isOpen && xrH.isOpen() && xrH.update) xrH.update(xrSpec()); } catch (e) { fail('xr', e); } }
  function xrCard() {
    ready().then(function () {
      try {
        if (HR.xrui && HR.xrui.card) xrH = HR.xrui.card(xrSpec());
        else if (!N.playing) resume();
      } catch (e) { fail('xr', e); }
    }, function (e) { fail('load', e); });
  }
  ['narrator:play', 'narrator:pause', 'narrator:end', 'narrator:line'].forEach(function (ev) { HR.bus.on(ev, function () { if (xrH) setTimeout(xrUpdate, 0); }); });

  function onKey(e) {
    var tg = e.target; if (tg && /INPUT|TEXTAREA|SELECT/.test(tg.tagName) && tg !== U.seek) return;
    if (e.code === 'KeyO' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (N.open) { close(); e.stopImmediatePropagation(); return; }
      if (HR.state.modal || (HR.dialog && HR.dialog.isOpen && HR.dialog.isOpen())) return;
      open(); return;
    }
    if (!N.open) return;
    if (e.code === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); close(); }
    else if (e.code === 'Space' && tg !== U.seek && !(tg && tg.classList && tg.classList.contains('narr-line'))) { e.preventDefault(); e.stopImmediatePropagation(); prime(); togglePlay(); }
    else if (e.code === 'ArrowRight' || e.code === 'ArrowDown') { if (tg !== U.seek) { e.preventDefault(); e.stopImmediatePropagation(); step(1); } }
    else if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') { if (tg !== U.seek) { e.preventDefault(); e.stopImmediatePropagation(); step(-1); } }
    else e.stopImmediatePropagation();     // spelets egna tangenter ska inte reagera bakom arket
  }

  // ------------------------------------------------------------------ API
  HR.narrator = {
    open: open, close: close,
    toggle: function () { if (N.open) close(); else open(); },
    isOpen: function () { return N.open; },
    play: function (id) {
      prime();
      return ready().then(function () {
        if (id == null) return resume();
        var x = typeof id === 'number' ? N.list[id] : N.byId[id];
        return x ? playIndex(x.i) : false;
      });
    },
    pause: pause,
    next: function () { return step(1); },
    prev: function () { return step(-1); },
    playing: function () { return N.playing; },
    follow: setFollow,
    background: function () { return N.bg; },
    speed: setSpeed,
    current: function () { var x = N.list && N.list[N.cur]; return x ? { id: x.id, part: x.part, chapter: x.chapter, text: x.text, file: x.file, dur: x.dur, follow: N.followLine } : null; },
    ready: ready,
    _trigger: function (k) { trigger(k); },
    _pick: function (k) { var x = pickLine(k); return x ? x.id : null; },
    _stats: function () {
      return { loaded: !!N.list, n: N.list ? N.list.length : 0, cur: N.cur, part: N.part, open: N.open, bg: N.bg, playing: N.playing,
        t: au ? +au.currentTime.toFixed(2) : 0, dur: au && isFinite(au.duration) ? +au.duration.toFixed(2) : 0, rate: au ? au.playbackRate : N.speed,
        muted: au ? au.muted : null, ducked: N.ducked, auto: N.auto, follow: N.follow, followLine: N.followLine, used: Object.keys(N.used).length, usedKeys: Object.keys(N.used).join(','), pending: pend && pend.key };
    }
  };

  HR.register({
    id: 'narrator',
    init: function () {
      var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
      window.addEventListener('keydown', onKey, true);
      // återställ jazzvolym om sidan stängdes mitt i en duckning
      var jr = load('jazzRestore', null);
      if (typeof jr === 'number') { try { if (HR.jazz && HR.jazz.volume) HR.jazz.volume(jr); } catch (e) { /* ignorera */ } save('jazzRestore', null); }
      window.addEventListener('pagehide', function () { if (N.ducked) restoreJazz(); });
      document.addEventListener('visibilitychange', function () {
        if (document.hidden && N.playing) { N.hiddenPaused = true; if (au) au.pause(); }
        else if (!document.hidden && N.hiddenPaused) { N.hiddenPaused = false; if (N.wantPlay && au) { var p = au.play(); if (p && p.catch) p.catch(function () {}); } }
      });
      ['pointerdown', 'keydown', 'touchend'].forEach(function (n) { window.addEventListener(n, function () { if (N.follow && !N.primed) prime(); }, true); });
      HR.bus.on('settings', function (p) { if (p && p.key === 'volMaster') syncLevel(); });
      hookFollow();
      if (N.follow) ready().catch(function () {});
      try {
        if (HR.menu && HR.menu.add) HR.menu.add({ id: 'narrator', label: 'Berättarläget', icon: '❝', help: 'Lyssna på berättarrösten från trailern och spelvideorna, med avskrift och kapitel. Tangent O.', onClick: function () { open(); } });
      } catch (e) { fail('menu', e); }
    },
    update: function () {
      if (au && (N.playing || N.followLine)) syncLevel();
      if (pend) tryPending();
      if (N.open && U.msg && (isMuted() !== !!N._mutedShown)) { N._mutedShown = isMuted(); paintMuteMsg(); }
    }
  });
})();
