/* Hyperrealm — core.js
   Motorn som håller ihop spelet. Skapar window.HR. Varje annan fil i js/ är en modul som
   anropar HR.register({ id, init(), update(dt, t) }) och bara pratar med resten via HR.

   ====================== KONTRAKT FÖR MODULER (läs detta) ======================
   three.js r128, global THREE (ingen examples/-kod, ingen EffectComposer). Inga externa bilder:
   allt ritas procedurellt (shaders, canvas-texturer).

   HR.data            = window.HR_DATA (spectrum, seti, sources, timeline, blackholes, wormholes,
                        civs, messages, waves, targets)
   HR.scene, HR.camera, HR.renderer, HR.canvas
   HR.isTouch, HR.lowPower (bool: håll nere partiklar/upplösning när true)
   HR.OVERLAY_LAYER   = 1. Objekt på lager 1 ritas EFTER efterbehandlingen (ingen lins/bloom, ingen
                        djuptest mot lager 0, inga ljus -> använd oljusade material). obj.layers.set(1).

   HR.state  { started, logT, epoch, freq, hyperOn, locked, target, score, clockRate, control,
               modal, discoveries{} }
       logT       kosmisk tid = log10(år sedan Big Bang). Nu = HR.data.timeline.nowLogT.
       epoch      aktuell post ur HR.data.timeline.epochs
       freq       mottagarens frekvens i Hz
       clockRate  1 = normal; svarta hål sätter den lägre (egentid per fjärrtid)
       control    false = spelaren kan inte styra (t.ex. i maskhålstunnel)
   HR.env    utjämnad kopia av epoch.visual: { bg:[r,g,b], glow, starDensity, galaxyDensity,
             nebulaDensity, starTint:[r,g,b], cmb, chaos }  (läs varje bildruta)

   HR.player { position, velocity, accel, quaternion, forward, speed, boosting }
       Lägg krafter med HR.player.accel.add(v) i update(); core integrerar och nollställer.
       HR.teleport(vec3), HR.flyTo(entity|null) (autopilot), HR.select(entity|null)

   HR.world.add(entity) -> entity      HR.world.get(id)  HR.world.remove(id)  HR.world.list
     entity = { id, kind, name, position:Vector3, radius,
                object3D?,            // läggs i scenen av core; core sätter .visible = entity.active
                existsLogT?:[a,b],    // finns bara när a <= logT <= b
                hyperOnly?:bool,      // syns bara i hyperrealm-läget
                freq?, bandwidthHz?, power?(0..1), range?(världsenheter, std 4000),
                signal?:{kind:'pulse'|'burst'|'hiss'|'hum'|'chirp'|'crackle'|'primes'|..., rateHz},
                real?:true|false|'theory', desc?, data?(källposten), marker?:false (göm HUD-markör),
                onSelect?(entity) }
     core sätter entity.active (finns nu, i den här tiden och det här läget) och entity.dist varje bildruta.
   HR.world.place(seed, minR, maxR, minSep?) -> Vector3   deterministisk plats, håller avstånd till andra
     Skala: spelaren startar vid origo (hemma, solsystemet). Stjärnor 300–2500, pulsarer/källor
     1500–5000, svarta hål 2500–6500, världens kant ~9000. Marschfart 150 enh/s, boost 600.

   HR.signals         lista per bildruta, starkast först: { entity, strength, freqMatch, presence }
       presence = antennvinst (riktning) x avstånd x power, oberoende av frekvens (rita spektrum med den)
       strength = presence x freqMatch (0..1). HR.signalOf(entity) ger samma post.
   HR.lock(entity|null)  sätter state.locked, sänder 'signal:lock' / 'signal:lost'

   HR.setTime(logT, {instant?})  HR.setFreq(hz)  HR.setHyper(bool)
   HR.discover(id, { title, text, kind, real, points? }) -> true första gången (sparas, ger poäng)
   HR.say(text, { who?, tone?:'info'|'warn'|'alien'|'science'|'ok', key?, ms?, priority? })
       skeppsdatorn ADA:s pratbubbla. key = säg bara en gång per session (eller per cooldown).
   HR.bus.on(evt, fn) / off / emit(evt, payload). Händelser:
       'start' 'ready' 'time'{logT,epoch,prevEpoch,jump} 'epoch'{epoch,prev} 'freq'{freq}
       'hyper'{on} 'signal:lock'{entity} 'signal:lost'{entity} 'select'{entity} 'discover'{id,info}
       'score'{score} 'say'{text,who,tone} 'tap'{x,y,entity} 'resize'{w,h} 'panel'{id,open}
       'contact'{entity}  'wormhole:enter'{entity} 'wormhole:exit'{entity} 'blackhole:near'{entity,r,rs}
       'death'{cause}  (moduler får sända egna, prefixade med sitt id)
   HR.ui.addPanel({ id, label, icon, help, build(body), onOpen?, onClose? }) -> { open, close, toggle, body, button }
       en knapp i dockan + en panel som fälls ner under den (en panel öppen åt gången)
   HR.ui.addButton({ id, label, icon, help, onClick, }) -> button (har .classList on/alert att använda)
   HR.ui.modal({ title, wide?, build(body), onClose? }) -> { close }     HR.ui.toast(text, tone?)
   HR.ui.help(el, text)   märker ett element med en förklaring (HUD:ens hjälpläge läser data-help)
   HR.ui.el(tag, attrs, children) liten DOM-hjälpare. Regioner: HR.ui.status (#status, uppe t.v.),
       HR.ui.side (#side, fria kort), HR.ui.markers (#markers), HR.ui.fx (#fx, helskärmseffekter utan klick)
   HR.post.addLens({ position:Vector3, radius, shadow?:true, strength?:1 }) -> lens ({enabled, ...})
       skärmrymds gravitationslins runt en punkt; radius = skuggans skenbara radie i världsenheter.
   HR.post.params { warp, hyper, chroma, vignette, grain, flash, flashColor:[r,g,b], exposure, bloom, tint:[r,g,b], shake }
       sätt varje bildruta eller tona själv. warp 0..1 = tunnel/tidsresa, hyper 0..1 = hyperrealm-look.
   HR.util { clamp, lerp, damp, hash, rng(seed), fmtFreq(hz), fmtTime(logT), fmtNum(n), dir(seed) }
   HR.save.get(key, def) / set(key, val)   (localStorage med try/catch)
   HR.project(vec3) -> { x, y, behind, dist }  skärmkoordinater i CSS-pixlar

   GÅ-LÄGE (se BRIEF2.md): HR.state.mode 'flight'|'walk'. HR.places.register(place), HR.enterPlace(id,{spawn}),
   HR.leavePlace(), HR.walk { active, place, pos, yaw, pitch, vel, grounded, eye, speed, runMul, radius,
   teleport(pos,yaw), localToWorld(v,out), forward(out) }, HR.actions.add({id,label,test,run,priority}) / remove(id).
   Händelser: 'mode'{mode} 'place:enter'{place,from} 'place:exit'{place} 'interact'{place,item} 'walk:fell'{place}.

   SPELLÄGE (runda 6): HR.gameMode 'kampanj'|'fritt' läses ur localStorage['hyperrealm:mode'] vid laddning.
   I 'fritt' använder HR.save ett EGET prefix (HR.save.prefix = 'hyperrealm.fritt.v1.'), kampanjen behåller
   'hyperrealm.v1.' orört. HR.setGameMode(m) sparar läget och laddar om sidan. 'mode:game'{mode} sänds en gång
   efter init. HR.startGame() gör samma sak som Starta-knappen.
   VR (runda 6, se js/xr.js): HR.xr. Core har små krokar för den: HR._xin (styrvärden från handkontrollerna, nollor
   utanför VR), HR._hooks {pre(dt), post(dt), render(t)->bool}, HR._loop.xr(on) (renderer.setAnimationLoop i VR),
   HR.usePrompt(i) (samma som E/G/V), HR.prompts() -> [{id,label}], HR.pickAlong(pos, quat) (HR.pickAt längs en
   stråle: kameran ställs tillfälligt på strålen och 'tap' sänds mitt i bild), HR.walk.aim {origin,dir} (platslokalt;
   när satt väljer kontextknappen det strålen pekar på), HR.walk.groundAt(x,z,y), HR.ensurePlace(id) -> group.
   ============================================================================== */
(function () {
  'use strict';
  var THREE = window.THREE;
  var HR = window.HR = { THREE: THREE, data: window.HR_DATA || {}, systems: [], errors: [] };
  HR.OVERLAY_LAYER = 1;
  HR.isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
  HR.isQuest = /OculusBrowser|Quest|Pacific/i.test(navigator.userAgent || '');
  HR.lowPower = HR.isTouch || HR.isQuest;
  if (HR.isTouch) document.body.classList.add('touch');

  // ---------- util ----------
  var U = HR.util = {
    clamp: function (v, a, b) { return v < a ? a : v > b ? b : v; },
    lerp: function (a, b, t) { return a + (b - a) * t; },
    damp: function (a, b, lambda, dt) { return a + (b - a) * (1 - Math.exp(-lambda * dt)); },
    hash: function (str) { var h = 2166136261 >>> 0; str = String(str); for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; },
    rng: function (seed) { var s = (typeof seed === 'number' ? seed : U.hash(seed)) >>> 0 || 1; return function () { s += 0x6D2B79F5; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; },
    dir: function (seed) { var r = U.rng(seed), z = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - z * z); return new THREE.Vector3(s * Math.cos(a), z * 0.55, s * Math.sin(a)).normalize(); },
    fmtNum: function (n, d) { return Number(n).toLocaleString('sv-SE', { maximumFractionDigits: d == null ? 2 : d }); },
    fmtFreq: function (hz) {
      if (!isFinite(hz) || hz <= 0) return '–';
      var u = [['THz', 1e12], ['GHz', 1e9], ['MHz', 1e6], ['kHz', 1e3], ['Hz', 1]];
      for (var i = 0; i < u.length; i++) if (hz >= u[i][1] * 10 || i === u.length - 1) {   // 1420,406 MHz, inte 1,42 GHz
        var v = hz / u[i][1], d = v >= 100 ? 3 : 4;
        return v.toLocaleString('sv-SE', { minimumFractionDigits: d, maximumFractionDigits: d }) + ' ' + u[i][0];
      }
    },
    fmtTime: function (logT) {
      var tl = HR.data.timeline;
      try { if (tl && tl.fn && tl.fn.logTToLabel) return tl.fn.logTToLabel(logT); } catch (e) {}
      return '10^' + logT.toFixed(1) + ' år';
    }
  };

  // ---------- bus ----------
  var handlers = {};
  HR.bus = {
    on: function (e, fn) { (handlers[e] = handlers[e] || []).push(fn); return fn; },
    off: function (e, fn) { var a = handlers[e]; if (a) { var i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } },
    emit: function (e, p) { var a = handlers[e]; if (!a) return; a = a.slice(); for (var i = 0; i < a.length; i++) { try { a[i](p || {}); } catch (err) { fail('bus:' + e, err); } } }
  };
  function fail(where, err) {
    HR.errors.push({ where: where, message: String(err && err.message || err), stack: err && err.stack });
    if (window.console) console.error('[HR] ' + where, err);
  }
  HR.fail = fail;

  // ---------- save ----------
  // spelläge: kampanjen sparar under 'hyperrealm.v1.' (som alltid), fritt spel under ett eget prefix
  var GAME_MODE = 'kampanj';
  try { if (localStorage.getItem('hyperrealm:mode') === 'fritt') GAME_MODE = 'fritt'; } catch (e) {}
  HR.gameMode = GAME_MODE;
  var SAVE_KEY = GAME_MODE === 'fritt' ? 'hyperrealm.fritt.v1.' : 'hyperrealm.v1.';
  HR.save = {
    prefix: SAVE_KEY,
    get: function (k, def) { try { var v = localStorage.getItem(SAVE_KEY + k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
    set: function (k, v) { try { localStorage.setItem(SAVE_KEY + k, JSON.stringify(v)); } catch (e) {} },
    keys: function () { var out = []; try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.lastIndexOf(SAVE_KEY, 0) === 0) out.push(k.slice(SAVE_KEY.length)); } } catch (e) {} return out; }
  };
  HR.setGameMode = function (m) {
    m = m === 'fritt' ? 'fritt' : 'kampanj';
    try { localStorage.setItem('hyperrealm:mode', m); } catch (e) {}
    try { window.location.reload(); } catch (e) {}
    return m;
  };

  // ---------- state ----------
  var TL = HR.data.timeline || { nowLogT: 10.1395, minLogT: -51, maxLogT: 106, epochs: [] };
  var DEFAULT_VIS = { bg: [0.01, 0.012, 0.03], glow: 0.05, starDensity: 1, galaxyDensity: 1, nebulaDensity: 0.6, starTint: [1, 1, 1], cmb: 0, chaos: 0 };
  HR.state = {
    started: false, logT: TL.nowLogT, epoch: null, freq: 6.0e8, hyperOn: false, locked: null, target: null,
    score: HR.save.get('score', 0), clockRate: 1, control: true, modal: false, mode: 'flight', discoveries: HR.save.get('disc', {})
  };
  HR.env = JSON.parse(JSON.stringify(DEFAULT_VIS));
  function epochAt(logT) {
    var eps = TL.epochs || [];
    for (var i = 0; i < eps.length; i++) if (logT >= eps[i].logTStart && logT < eps[i].logTEnd) return eps[i];
    return eps.length ? (logT < eps[0].logTStart ? eps[0] : eps[eps.length - 1]) : null;
  }
  HR.epochAt = epochAt;
  HR.state.epoch = epochAt(HR.state.logT);

  HR.setTime = function (logT, opts) {
    var S = HR.state, prev = S.epoch;
    logT = U.clamp(logT, TL.minLogT, TL.maxLogT);
    var jump = Math.abs(logT - S.logT);
    S.logT = logT; S.epoch = epochAt(logT);
    if (opts && opts.instant && S.epoch) copyVis(S.epoch.visual, 1);
    refreshActive();
    HR.bus.emit('time', { logT: logT, epoch: S.epoch, prevEpoch: prev, jump: jump });
    if (S.epoch !== prev) HR.bus.emit('epoch', { epoch: S.epoch, prev: prev });
  };
  HR.setFreq = function (hz) {
    hz = U.clamp(hz, 1, 1e12); if (hz === HR.state.freq) return;
    HR.state.freq = hz; HR.bus.emit('freq', { freq: hz });
  };
  HR.setHyper = function (on) {
    on = !!on; if (on === HR.state.hyperOn) return;
    HR.state.hyperOn = on; refreshActive(); HR.bus.emit('hyper', { on: on });
  };
  HR.lock = function (entity) {
    var S = HR.state, old = S.locked; if (old === entity) return;
    S.locked = entity || null;
    if (old) HR.bus.emit('signal:lost', { entity: old });
    if (entity) HR.bus.emit('signal:lock', { entity: entity });
  };
  HR.addScore = function (n) { HR.state.score += n; HR.save.set('score', HR.state.score); HR.bus.emit('score', { score: HR.state.score }); };
  HR.discover = function (id, info) {
    var D = HR.state.discoveries; if (D[id]) return false;
    info = info || {};
    D[id] = { title: info.title || id, text: info.text || '', kind: info.kind || 'misc', real: info.real === undefined ? true : info.real, logT: HR.state.logT, at: Date.now() };
    HR.save.set('disc', D);
    HR.addScore(info.points == null ? 100 : info.points);
    HR.bus.emit('discover', { id: id, info: D[id] });
    return true;
  };
  function copyVis(v, k) {
    if (!v) v = DEFAULT_VIS; var E = HR.env;
    ['glow', 'starDensity', 'galaxyDensity', 'nebulaDensity', 'cmb', 'chaos'].forEach(function (key) {
      var t = v[key] == null ? DEFAULT_VIS[key] : v[key]; E[key] += (t - E[key]) * k;
    });
    ['bg', 'starTint'].forEach(function (key) {
      var t = v[key] || DEFAULT_VIS[key]; for (var i = 0; i < 3; i++) E[key][i] += (t[i] - E[key][i]) * k;
    });
  }
  if (HR.state.epoch) copyVis(HR.state.epoch.visual, 1);

  // ---------- world ----------
  var byId = {};
  HR.world = {
    list: [],
    add: function (e) {
      if (!e || !e.id) { fail('world.add', new Error('entity saknar id')); return e; }
      if (byId[e.id]) HR.world.remove(e.id);
      if (!e.position) e.position = new THREE.Vector3();
      if (e.radius == null) e.radius = 10;
      e.active = false; e.dist = Infinity;
      byId[e.id] = e; HR.world.list.push(e);
      if (e.object3D) {
        if (!e.object3D.parent && HR.scene) HR.scene.add(e.object3D);
        if (e.object3D.position.lengthSq() === 0) e.object3D.position.copy(e.position);
      }
      setActive(e);
      return e;
    },
    remove: function (id) {
      var e = byId[id]; if (!e) return;
      delete byId[id]; HR.world.list.splice(HR.world.list.indexOf(e), 1);
      if (e.object3D && e.object3D.parent) e.object3D.parent.remove(e.object3D);
      if (HR.state.locked === e) HR.lock(null);
      if (HR.state.target === e) HR.select(null);
    },
    get: function (id) { return byId[id] || null; },
    place: function (seed, minR, maxR, minSep) {
      var r = U.rng('place:' + seed), p = new THREE.Vector3(); minSep = minSep == null ? 260 : minSep;
      for (var tries = 0; tries < 40; tries++) {
        var z = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - z * z), R = minR + (maxR - minR) * Math.pow(r(), 0.7);
        p.set(s * Math.cos(a) * R, z * 0.5 * R, s * Math.sin(a) * R);
        var ok = true;
        for (var i = 0; i < HR.world.list.length; i++) { var o = HR.world.list[i]; if (o.position.distanceTo(p) < minSep + (o.radius || 0)) { ok = false; break; } }
        if (ok) break;
      }
      return p;
    },
    nearest: function (filter, pos) {
      pos = pos || HR.player.position; var best = null, bd = Infinity;
      for (var i = 0; i < HR.world.list.length; i++) { var e = HR.world.list[i]; if (!e.active || (filter && !filter(e))) continue; var d = e.position.distanceTo(pos); if (d < bd) { bd = d; best = e; } }
      return best;
    }
  };
  function existsNow(e) {
    var S = HR.state;
    if (e.existsLogT && (S.logT < e.existsLogT[0] || S.logT > e.existsLogT[1])) return false;
    if (e.hyperOnly && !S.hyperOn) return false;
    if (e.hidden) return false;
    return true;
  }
  function setActive(e) {
    var a = existsNow(e);
    if (a !== e.active) {
      e.active = a;
      if (!a) { if (HR.state.locked === e) HR.lock(null); if (HR.state.target === e) HR.select(null); }
    }
    if (e.object3D) e.object3D.visible = a;
  }
  function refreshActive() { for (var i = 0; i < HR.world.list.length; i++) setActive(HR.world.list[i]); }
  HR.world.refresh = refreshActive;

  // ---------- player ----------
  var P = HR.player = {
    position: new THREE.Vector3(0, 0, 0), velocity: new THREE.Vector3(), accel: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(), forward: new THREE.Vector3(0, 0, -1), speed: 0, boosting: false,
    cruise: 150, boostMul: 4, speedMul: 1
  };
  HR.teleport = function (v) { P.position.copy(v); P.velocity.set(0, 0, 0); };
  HR.select = function (e) {
    if (HR.state.target === e) return; HR.state.target = e || null;
    HR.bus.emit('select', { entity: e || null });
    if (e && e.onSelect) { try { e.onSelect(e); } catch (err) { fail('onSelect', err); } }
  };
  var autopilot = null;
  HR.flyTo = function (e) { autopilot = e || null; HR.bus.emit('autopilot', { entity: autopilot }); };
  Object.defineProperty(HR, 'autopilot', { get: function () { return autopilot; } });

  // ---------- registry ----------
  HR.register = function (sys) { if (!sys || !sys.id) return; sys._errs = 0; HR.systems.push(sys); };

  // ---------- UI ----------
  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k]; if (v == null || v === false) continue;
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k === 'html') n.innerHTML = v;
      else if (k === 'style' && typeof v === 'object') for (var s in v) n.style[s] = v[s];
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else if (k === 'help') n.dataset.help = v;
      else n.setAttribute(k, v);
    }
    if (children != null) (Array.isArray(children) ? children : [children]).forEach(function (c) { if (c == null) return; n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  var $ = function (id) { return document.getElementById(id); };
  var panels = {}, openPanel = null;
  HR.ui = {
    el: el, status: $('status'), side: $('side'), markers: $('markers'), fx: $('fx'), touch: $('touch'), dock: $('dock'),
    help: function (node, text) { if (node) node.dataset.help = text; return node; },
    addButton: function (o) {
      var b = el('button', { class: 'dockbtn', type: 'button', id: 'dock-' + o.id, 'aria-label': o.label, help: o.help || null },
        [el('span', { class: 'ico', html: o.icon || '•' }), el('span', { class: 'lbl', text: o.label })]);
      if (o.onClick) b.addEventListener('click', function (ev) { if (document.body.classList.contains('helpmode')) return; try { o.onClick(ev, b); } catch (err) { fail('button:' + o.id, err); } });
      $('dock').appendChild(b); return b;
    },
    addPanel: function (o) {
      var body = el('div', { class: 'pbody' });
      var close = el('button', { class: 'xbtn', type: 'button', 'aria-label': 'Stäng', text: '×' });
      var pane = el('section', { class: 'panel hide', id: 'panel-' + o.id }, [el('div', { class: 'phead' }, [el('h2', { text: o.title || o.label }), close]), body]);
      $('panels').appendChild(pane);
      var api = {
        id: o.id, body: body, el: pane, isOpen: false,
        open: function () {
          if (api.isOpen) return; if (openPanel && openPanel !== api) openPanel.close();
          document.body.classList.add('panel-open'); pane.classList.remove('hide'); api.button.classList.add('on'); api.button.classList.remove('alert'); api.isOpen = true; openPanel = api;
          if (o.onOpen) { try { o.onOpen(); } catch (err) { fail('panel:' + o.id, err); } }
          HR.bus.emit('panel', { id: o.id, open: true });
        },
        close: function () {
          if (!api.isOpen) return; document.body.classList.remove('panel-open'); pane.classList.add('hide'); api.button.classList.remove('on'); api.isOpen = false; if (openPanel === api) openPanel = null;
          if (o.onClose) { try { o.onClose(); } catch (err) { fail('panel:' + o.id, err); } }
          HR.bus.emit('panel', { id: o.id, open: false });
        },
        toggle: function () { api.isOpen ? api.close() : api.open(); }
      };
      api.button = HR.ui.addButton({ id: o.id, label: o.label, icon: o.icon, help: o.help, onClick: api.toggle });
      close.addEventListener('click', api.close);
      try { if (o.build) o.build(body, api); } catch (err) { fail('panel.build:' + o.id, err); }
      panels[o.id] = api; return api;
    },
    panel: function (id) { return panels[id] || null; },
    closePanels: function () { if (openPanel) openPanel.close(); },
    modal: function (o) {
      var host = $('modal'); host.innerHTML = '';
      var body = el('div', { class: 'mbody' });
      var x = el('button', { class: 'xbtn', type: 'button', 'aria-label': 'Stäng', text: '×' });
      var card = el('div', { class: 'mcard' + (o.wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true' }, [el('div', { class: 'phead' }, [el('h2', { text: o.title || '' }), x]), body]);
      host.appendChild(card); host.classList.remove('hide'); HR.state.modal = true;
      var closed = false;
      var api = { body: body, close: function () { if (closed) return; closed = true; if (host.firstChild === card) { host.classList.add('hide'); host.innerHTML = ''; HR.state.modal = false; } if (o.onClose) { try { o.onClose(); } catch (err) { fail('modal.onClose', err); } } } };
      if (o.closable === false) x.classList.add('hide'); else { x.addEventListener('click', api.close); host.onclick = function (ev) { if (ev.target === host) api.close(); }; }
      if (o.closable !== false) HR.ui._modalClose = api.close;
      try { if (o.build) o.build(body, api); } catch (err) { fail('modal.build', err); }
      return api;
    },
    toast: function (text, tone) {
      var t = el('div', { class: 'toast' + (tone ? ' ' + tone : ''), text: text }); var host = $('toasts');
      host.appendChild(t); while (host.children.length > 3) host.removeChild(host.firstChild);
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 4200);
    }
  };

  // ---------- pratbubbla (ADA) ----------
  var sayQueue = [], sayCur = null, sayKeys = {}, bubble = $('bubble'), bTxt = $('bubbleTxt'), bWho = $('bubbleWho'), bMore = $('bubbleMore');
  HR.say = function (text, o) {
    o = o || {}; if (!text) return;
    if (o.key) { var last = sayKeys[o.key]; var now = Date.now(); if (last && (!o.cooldown || now - last < o.cooldown * 1000)) return; sayKeys[o.key] = now; }
    var item = { text: String(text), who: o.who || 'ADA', tone: o.tone || 'info', ms: o.ms, shown: 0, t: 0 };
    HR.bus.emit('say', { text: item.text, who: item.who, tone: item.tone });
    if (o.priority) { sayQueue.length = 0; sayCur = null; }
    if (sayQueue.length > 2) sayQueue.splice(0, sayQueue.length - 2);   // håll ADA kortfattad; allt finns kvar i loggen
    sayQueue.push(item);
  };
  function sayNext() {
    sayCur = sayQueue.shift() || null;
    if (!sayCur) { bubble.classList.add('hide'); return; }
    bubble.className = 'tone-' + sayCur.tone; bWho.textContent = sayCur.who; bTxt.textContent = ''; sayCur.shown = 0; sayCur.t = 0;
    sayCur.hold = (sayCur.ms || (2600 + sayCur.text.length * 55)) / 1000;
  }
  bubble.addEventListener('click', function () {
    if (!sayCur) return;
    if (sayCur.shown < sayCur.text.length) { sayCur.shown = sayCur.text.length; bTxt.textContent = sayCur.text; } else sayNext();
  });
  function updateSay(dt) {
    if (!HR.state.started) return;
    if (!sayCur) { if (sayQueue.length) sayNext(); return; }
    if (sayCur.shown < sayCur.text.length) {
      sayCur.shown = Math.min(sayCur.text.length, sayCur.shown + dt * 55);
      bTxt.textContent = sayCur.text.slice(0, Math.floor(sayCur.shown));
    } else { sayCur.t += dt; if (sayCur.t > sayCur.hold || (sayQueue.length && sayCur.t > 1.6 + sayCur.text.length * 0.03)) sayNext(); }
    bMore.textContent = sayQueue.length ? '+' + sayQueue.length + ' till · tryck' : '';
  }

  // ---------- renderer ----------
  var canvas = HR.canvas = $('gl'), renderer, scene, camera;
  var rtScene, rtA, rtB, postScene, postCam, quad, matBright, matBlur, matFinal, renderScale = 1, W = 1, H = 1;
  var MAX_LENS = 3, lenses = [];
  HR.post = {
    params: { warp: 0, hyper: 0, chroma: 0, vignette: 0.35, grain: 0.035, flash: 0, flashColor: [1, 1, 1], exposure: 1.15, bloom: 0.85, tint: [1, 1, 1], shake: 0 },
    lenses: lenses,
    addLens: function (l) { l.enabled = l.enabled !== false; if (l.shadow === undefined) l.shadow = true; if (l.strength == null) l.strength = 1; lenses.push(l); return l; },
    removeLens: function (l) { var i = lenses.indexOf(l); if (i >= 0) lenses.splice(i, 1); }
  };
  var VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  var FS_BRIGHT = 'precision mediump float; varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uTexel;' +
    'void main(){ vec3 c = texture2D(tMap, vUv + uTexel*vec2(-1.,-1.)).rgb + texture2D(tMap, vUv + uTexel*vec2(1.,-1.)).rgb + texture2D(tMap, vUv + uTexel*vec2(-1.,1.)).rgb + texture2D(tMap, vUv + uTexel*vec2(1.,1.)).rgb; c *= 0.25;' +
    ' float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(0.45, 0.95, l), 1.0); }';
  var FS_BLUR = 'precision mediump float; varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uDir;' +
    'void main(){ vec3 c = texture2D(tMap, vUv).rgb * 0.227; c += (texture2D(tMap, vUv + uDir*1.385).rgb + texture2D(tMap, vUv - uDir*1.385).rgb) * 0.316;' +
    ' c += (texture2D(tMap, vUv + uDir*3.231).rgb + texture2D(tMap, vUv - uDir*3.231).rgb) * 0.0703; gl_FragColor = vec4(c, 1.0); }';
  var FS_FINAL = [
    'precision highp float; varying vec2 vUv;',
    'uniform sampler2D tScene; uniform sampler2D tBloom; uniform float uAspect, uTime;',
    'uniform vec3 uLens[3]; uniform vec2 uLensOpt[3];',   // xy = mitt (uv), z = skuggradie (andel av höjden); opt.x = skugga, opt.y = styrka
    'uniform float uWarp, uHyper, uChroma, uVignette, uGrain, uFlash, uExposure, uBloom; uniform vec3 uFlashColor, uTint; uniform vec2 uCenter;',
    'float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
    'void main(){',
    '  vec2 uv = vUv; float shadow = 0.0; vec3 ring = vec3(0.0);',
    '  for (int i = 0; i < 3; i++) {',
    '    float R = uLens[i].z; if (R <= 0.0) continue;',
    '    vec2 d = uv - uLens[i].xy; d.x *= uAspect; float r = max(length(d), 1e-4);',
    '    float rE = R * 1.5 * uLensOpt[i].y;',
    '    float bend = rE * rE / r * smoothstep(R * 16.0, R * 4.0, r);',  // svagfältsavböjning ~ 2rs/b, avtonad långt ut
    '    vec2 off = d / r * bend; off.x /= uAspect; uv -= off;',
    '    if (uLensOpt[i].x > 0.5) {',
    '      shadow = max(shadow, 1.0 - smoothstep(R * 0.97, R * 1.03, r));',
    '      float pr = (r - R * 1.045) / (R * 0.035); ring += vec3(1.0, 0.82, 0.55) * exp(-pr * pr) * 0.55;',   // fotonring
    '    }',
    '  }',
    '  uv = 1.0 - abs(1.0 - abs(uv));',   // spegla i kanten i stället för att smeta ut
    '  if (uHyper > 0.001) {',
    '    vec2 q = uv - 0.5; float a = sin(q.y * 34.0 + uTime * 1.7) * sin(q.x * 21.0 - uTime * 1.1);',
    '    uv += vec2(a, sin(q.x * 40.0 + uTime * 2.3) * cos(q.y * 17.0)) * 0.0035 * uHyper;',
    '  }',
    '  vec2 c = uv - uCenter; vec3 col = vec3(0.0);',
    '  if (uWarp > 0.001) {',
    '    float tot = 0.0;',
    '    for (int k = 0; k < 8; k++) { float f = float(k) / 7.0; float s = 1.0 - uWarp * 0.42 * f; float w = 1.0 - f * 0.7;',
    '      vec2 p = uCenter + c * s; col += texture2D(tScene, clamp(p, 0.001, 0.999)).rgb * w; tot += w; }',
    '    col /= tot; col += vec3(0.35, 0.55, 1.0) * uWarp * uWarp * smoothstep(0.75, 0.0, length(c)) * 0.25;',
    '  } else if (uChroma > 0.001) {',
    '    vec2 o = c * uChroma * 0.02;',
    '    col.r = texture2D(tScene, clamp(uv + o, 0.001, 0.999)).r; col.g = texture2D(tScene, clamp(uv, 0.001, 0.999)).g; col.b = texture2D(tScene, clamp(uv - o, 0.001, 0.999)).b;',
    '  } else col = texture2D(tScene, clamp(uv, 0.001, 0.999)).rgb;',
    '  col += texture2D(tBloom, clamp(uv, 0.001, 0.999)).rgb * uBloom;',
    '  col *= (1.0 - shadow); col += ring;',
    '  if (uHyper > 0.001) {',
    '    float l = dot(col, vec3(0.299, 0.587, 0.114));',
    '    vec2 px = vec2(0.0018, 0.0018 * uAspect);',
    '    float e = abs(dot(texture2D(tScene, clamp(uv + vec2(px.x, 0.0), 0.001, 0.999)).rgb - texture2D(tScene, clamp(uv - vec2(px.x, 0.0), 0.001, 0.999)).rgb, vec3(0.333)))',
    '            + abs(dot(texture2D(tScene, clamp(uv + vec2(0.0, px.y), 0.001, 0.999)).rgb - texture2D(tScene, clamp(uv - vec2(0.0, px.y), 0.001, 0.999)).rgb, vec3(0.333)));',
    '    vec3 hy = vec3(l * 0.55 + col.b * 0.5, l * 0.25 + col.r * 0.25, l * 0.9 + col.g * 0.5);',
    '    hy += vec3(0.75, 0.45, 1.0) * e * 2.2;',
    '    hy += vec3(0.10, 0.03, 0.16) * (0.5 + 0.5 * sin(uv.y * 900.0 + uTime * 6.0)) * 0.25;',
    '    col = mix(col, hy, uHyper);',
    '  }',
    '  col *= uTint;',
    '  col = 1.0 - exp(-col * uExposure);',
    '  float v = length((vUv - 0.5) * vec2(uAspect > 1.0 ? 1.0 : uAspect, uAspect > 1.0 ? 1.0 / uAspect : 1.0) * 1.6);',
    '  col *= 1.0 - uVignette * smoothstep(0.55, 1.35, v);',
    '  col += (hash(vUv * vec2(1920.0, 1080.0) + fract(uTime) * 61.0) - 0.5) * uGrain;',
    '  col = mix(col, uFlashColor, clamp(uFlash, 0.0, 1.0));',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  function initRenderer() {
    renderer = HR.renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(1); renderer.autoClear = true;
    scene = HR.scene = new THREE.Scene();
    camera = HR.camera = new THREE.PerspectiveCamera(65, 1, 0.5, 150000);
    camera.rotation.order = 'YXZ'; scene.add(camera);
    var hemi = HR.hemiLight = new THREE.HemisphereLight(0x9fb4ff, 0x20140c, 0.55); scene.add(hemi);
    var sun = new THREE.PointLight(0xfff1dc, 1.4, 0, 0); sun.position.set(0, 0, 0); scene.add(sun); HR.sunLight = sun;
    var rtOpts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, depthBuffer: true, stencilBuffer: false };
    rtScene = new THREE.WebGLRenderTarget(4, 4, rtOpts);
    var o2 = Object.assign({}, rtOpts, { depthBuffer: false });
    rtA = new THREE.WebGLRenderTarget(4, 4, o2); rtB = new THREE.WebGLRenderTarget(4, 4, o2);
    postScene = new THREE.Scene(); postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    function mk(fs, u) { return new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false }); }
    matBright = mk(FS_BRIGHT, { tMap: { value: null }, uTexel: { value: new THREE.Vector2() } });
    matBlur = mk(FS_BLUR, { tMap: { value: null }, uDir: { value: new THREE.Vector2() } });
    matFinal = mk(FS_FINAL, {
      tScene: { value: null }, tBloom: { value: null }, uAspect: { value: 1 }, uTime: { value: 0 },
      uLens: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] },
      uLensOpt: { value: [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()] },
      uWarp: { value: 0 }, uHyper: { value: 0 }, uChroma: { value: 0 }, uVignette: { value: 0.35 }, uGrain: { value: 0.03 }, uFlash: { value: 0 },
      uExposure: { value: 1.15 }, uBloom: { value: 0.85 }, uFlashColor: { value: new THREE.Vector3(1, 1, 1) }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uCenter: { value: new THREE.Vector2(0.5, 0.5) }
    });
    quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), matFinal); quad.frustumCulled = false; postScene.add(quad);
    for (var i = 0; i < HR.world.list.length; i++) { var e = HR.world.list[i]; if (e.object3D && !e.object3D.parent) scene.add(e.object3D); }
    resize();
    window.addEventListener('resize', resize);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
  }
  function resize() {
    if (renderer.xr && renderer.xr.isPresenting) { HR._resizeAfterXR = true; return; }   // storleken ägs av VR-sessionen
    var cw = canvas.clientWidth || window.innerWidth || 1, ch = canvas.clientHeight || window.innerHeight || 1;
    var dpr = Math.min(window.devicePixelRatio || 1, HR.lowPower ? 1.5 : 2) * renderScale;
    W = Math.max(2, Math.round(cw * dpr)); H = Math.max(2, Math.round(ch * dpr));
    renderer.setSize(W, H, false);
    rtScene.setSize(W, H); var bw = Math.max(2, W >> 2), bh = Math.max(2, H >> 2); rtA.setSize(bw, bh); rtB.setSize(bw, bh);
    camera.aspect = cw / ch; camera.fov = cw < ch ? 82 : 65; camera.updateProjectionMatrix();
    HR.view = { w: cw, h: ch };
    HR.bus.emit('resize', { w: cw, h: ch });
  }
  var tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpQ = new THREE.Quaternion();
  HR.project = function (v) {
    tmpV.copy(v).applyMatrix4(camera.matrixWorldInverse); var behind = tmpV.z > -0.01, dist = tmpV.length();
    tmpV.applyMatrix4(camera.projectionMatrix);
    return { x: (tmpV.x * 0.5 + 0.5) * HR.view.w, y: (-tmpV.y * 0.5 + 0.5) * HR.view.h, behind: behind, dist: dist };
  };
  function render(t) {
    if (hooks.render && renderer.xr && renderer.xr.isPresenting) { try { if (hooks.render(t)) return; } catch (err) { fail('xr.render', err); } }
    var p = HR.post.params, u = matFinal.uniforms, i;
    // linser: de tre närmaste framför kameran
    var tanH = Math.tan(camera.fov * Math.PI / 360), act = [];
    for (i = 0; i < lenses.length; i++) {
      var L = lenses[i]; if (!L.enabled || !L.position || HR.spaceFx === false) continue;
      tmpV.copy(L.position).applyMatrix4(camera.matrixWorldInverse); if (tmpV.z > -1) continue;
      var d = -tmpV.z, ang = (L.radius / d) / (2 * tanH); if (ang < 0.0015) continue;
      tmpV2.copy(tmpV).applyMatrix4(camera.projectionMatrix);
      if (Math.abs(tmpV2.x) > 1 + ang * 40 || Math.abs(tmpV2.y) > 1 + ang * 40) continue;
      act.push({ x: tmpV2.x * 0.5 + 0.5, y: tmpV2.y * 0.5 + 0.5, r: Math.min(ang, 0.6), s: L.shadow ? 1 : 0, k: L.strength, d: d });
    }
    act.sort(function (a, b) { return a.d - b.d; });
    for (i = 0; i < MAX_LENS; i++) {
      var a = act[i];
      if (a) { u.uLens.value[i].set(a.x, a.y, a.r); u.uLensOpt.value[i].set(a.s, a.k); } else u.uLens.value[i].set(0, 0, 0);
    }
    renderer.setClearColor(new THREE.Color(HR.env.bg[0], HR.env.bg[1], HR.env.bg[2]), 1);
    camera.layers.set(0);
    renderer.setRenderTarget(rtScene); renderer.clear(); renderer.render(scene, camera);
    // bloom
    quad.material = matBright; matBright.uniforms.tMap.value = rtScene.texture; matBright.uniforms.uTexel.value.set(1 / W, 1 / H);
    renderer.setRenderTarget(rtA); renderer.render(postScene, postCam);
    quad.material = matBlur;
    for (i = 0; i < 2; i++) {
      matBlur.uniforms.tMap.value = rtA.texture; matBlur.uniforms.uDir.value.set((1 + i) / rtA.width, 0); renderer.setRenderTarget(rtB); renderer.render(postScene, postCam);
      matBlur.uniforms.tMap.value = rtB.texture; matBlur.uniforms.uDir.value.set(0, (1 + i) / rtA.height); renderer.setRenderTarget(rtA); renderer.render(postScene, postCam);
    }
    quad.material = matFinal;
    u.tScene.value = rtScene.texture; u.tBloom.value = rtA.texture; u.uAspect.value = W / H; u.uTime.value = t % 1000;
    u.uWarp.value = p.warp; u.uHyper.value = p.hyper; u.uChroma.value = p.chroma; u.uVignette.value = p.vignette; u.uGrain.value = p.grain;
    u.uFlash.value = p.flash; u.uExposure.value = p.exposure; u.uBloom.value = p.bloom;
    u.uFlashColor.value.set(p.flashColor[0], p.flashColor[1], p.flashColor[2]); u.uTint.value.set(p.tint[0], p.tint[1], p.tint[2]);
    renderer.setRenderTarget(null); renderer.render(postScene, postCam);
    // överlägg (lager 1) ovanpå, utan efterbehandling
    renderer.autoClear = false; renderer.clearDepth(); camera.layers.set(HR.OVERLAY_LAYER); if (HR.spaceFx !== false) renderer.render(scene, camera);
    camera.layers.set(0); renderer.autoClear = true;
  }

  // ---------- signaler ----------
  HR.signals = []; var sigById = {};
  HR.signalOf = function (e) { return e ? sigById[e.id] || null : null; };
  var COS_IN = Math.cos(7 * Math.PI / 180), COS_OUT = Math.cos(42 * Math.PI / 180);
  function updateSignals() {
    var list = HR.world.list, out = [], f = HR.state.freq; sigById = {};
    for (var i = 0; i < list.length; i++) {
      var e = list[i]; e.dist = e.position.distanceTo(P.position);
      if (!e.active || !e.freq) continue;
      tmpV.copy(e.position).sub(P.position); var d = tmpV.length() || 1; var c = tmpV.dot(P.forward) / d;
      var g = 0.1 + 0.9 * U.clamp((c - COS_OUT) / (COS_IN - COS_OUT), 0, 1); g = g * g * (3 - 2 * g) * 0.9 + 0.1 * g;
      var range = e.range || 4000, dg = 1 / (1 + (d / range) * (d / range));
      var presence = g * dg * (e.power == null ? 1 : e.power);
      var tol = Math.max(0.0025, e.bandwidthHz ? Math.log10(1 + e.bandwidthHz / e.freq) * 0.5 : 0);
      if (e.tol) tol = e.tol;
      var dl = Math.log10(f / e.freq) / tol, fm = Math.exp(-dl * dl);
      var s = { entity: e, presence: presence, freqMatch: fm, strength: presence * fm, tol: tol };
      out.push(s); sigById[e.id] = s;
    }
    out.sort(function (a, b) { return b.strength - a.strength; });
    HR.signals = out;
  }

  // ---------- styrning ----------
  var keys = {}, look = { x: 0, y: 0 }, joy = { id: null, x: 0, y: 0, ox: 0, oy: 0, el: null }, lookPtr = null, btn = { boost: false, brake: false };
  var tapStart = null, mouseDown = false, idleT = 0;
  // VR-styrning (js/xr.js skriver hit varje bildruta; allt är noll utanför VR). yaw/pitch = radianer denna bildruta.
  var xin = HR._xin = { fwd: 0, strafe: 0, lift: 0, yaw: 0, pitch: 0, boost: false, brake: false, mx: 0, mz: 0, up: 0, run: false, jump: false };
  var hooks = HR._hooks = { pre: null, post: null, render: null };
  var mouseAimT = 0;   // när musen senast vred blicken (mouselook.js): autopiloten drar då inte tillbaka den
  HR.addLook = function (x, y) { look.x += x; look.y += y; mouseAimT = performance.now(); };
  function initControls() {
    var T = HR.ui.touch;
    T.appendChild(el('div', { class: 'joyhint', html: 'FLYG' }));
    var bBoost = el('div', { class: 'tbtn', id: 'tBoost', text: 'BOOST', help: 'Håll in för fyrdubbel fart.' });
    var bBrake = el('div', { class: 'tbtn', id: 'tBrake', text: 'BROMS', help: 'Stannar skeppet.' });
    T.appendChild(bBoost); T.appendChild(bBrake);
    HR.ui.fx.appendChild(el('div', { class: 'reticle', id: 'reticle' }));
    function hold(b, key) {
      b.addEventListener('pointerdown', function (e) { e.preventDefault(); btn[key] = true; b.classList.add('on'); try { b.setPointerCapture(e.pointerId); } catch (x) {} });
      var up = function () { btn[key] = false; b.classList.remove('on'); };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    }
    hold(bBoost, 'boost'); hold(bBrake, 'brake');
    window.addEventListener('keydown', function (e) {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      keys[e.code] = true; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(e.code) >= 0) e.preventDefault();
      if (e.code === 'Escape') { if (HR.state.modal && HR.ui._modalClose && !$('modal').classList.contains('hide')) { var mc = HR.ui._modalClose; HR.ui._modalClose = null; mc(); } else { HR.ui.closePanels(); HR.flyTo(null); } }
      if ((e.code === 'KeyE' || e.code === 'Enter') && !e.repeat && !HR.state.modal) promptUse(0);
      if (e.code === 'KeyG' && !e.repeat && !HR.state.modal) promptUse(1);
      if (e.code === 'KeyV' && !e.repeat && !HR.state.modal) promptUse(2);
      HR.bus.emit('key', { code: e.code });
    });
    window.addEventListener('keyup', function (e) { keys[e.code] = false; });
    window.addEventListener('blur', function () { keys = {}; });
    canvas.addEventListener('pointerdown', function (e) {
      if (!HR.state.started) return;
      try { canvas.setPointerCapture(e.pointerId); } catch (x) {}
      tapStart = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, moved: false };
      if (e.pointerType === 'touch' && e.clientX < HR.view.w * 0.42 && e.clientY > HR.view.h * 0.4 && joy.id === null) {
        joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY; joy.x = joy.y = 0;
        if (!joy.el) { joy.el = el('div', { class: 'joy' }, [el('i')]); T.appendChild(joy.el); }
        joy.el.style.left = joy.ox + 'px'; joy.el.style.top = joy.oy + 'px'; joy.el.classList.remove('hide'); joy.el.firstChild.style.transform = '';
      } else if (lookPtr === null) { lookPtr = { id: e.pointerId, x: e.clientX, y: e.clientY }; mouseDown = true; }
    });
    canvas.addEventListener('pointermove', function (e) {
      if (tapStart && tapStart.id === e.pointerId && Math.abs(e.clientX - tapStart.x) + Math.abs(e.clientY - tapStart.y) > 10) tapStart.moved = true;
      if (joy.id === e.pointerId) {
        var dx = e.clientX - joy.ox, dy = e.clientY - joy.oy, m = Math.hypot(dx, dy), R = 52; if (m > R) { dx *= R / m; dy *= R / m; }
        joy.x = dx / R; joy.y = dy / R; joy.el.firstChild.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      } else if (lookPtr && lookPtr.id === e.pointerId) {
        var k = (e.pointerType === 'touch' ? 0.0052 : 0.0034) * (camera.fov / 65);
        look.x += (e.clientX - lookPtr.x) * k; look.y += (e.clientY - lookPtr.y) * k; lookPtr.x = e.clientX; lookPtr.y = e.clientY;
      }
    });
    function up(e) {
      if (joy.id === e.pointerId) { joy.id = null; joy.x = joy.y = 0; if (joy.el) joy.el.classList.add('hide'); }
      if (lookPtr && lookPtr.id === e.pointerId) { lookPtr = null; mouseDown = false; }
      if (tapStart && tapStart.id === e.pointerId) {
        if (!tapStart.moved && performance.now() - tapStart.t < 450 && e.type === 'pointerup') { var lk = document.pointerLockElement === canvas; tap(lk ? HR.view.w / 2 : e.clientX, lk ? HR.view.h / 2 : e.clientY); }
        tapStart = null;
      }
    }
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    canvas.addEventListener('wheel', function (e) { e.preventDefault(); HR.bus.emit('wheel', { dy: e.deltaY }); }, { passive: false });
  }
  function tap(x, y) {
    if (HR.state.mode === 'walk' && !(HR.walk.place && HR.walk.place.attached)) { HR.bus.emit('tap', { x: x, y: y, entity: null }); return; }
    var best = null, bd = 1e9, list = HR.world.list;
    for (var i = 0; i < list.length; i++) {
      var e = list[i]; if (!e.active || e.pickable === false) continue;
      var p = HR.project(e.position); if (p.behind) continue;
      var pr = Math.max(30, (e.radius / Math.max(p.dist, 1)) * HR.view.h / (2 * Math.tan(camera.fov * Math.PI / 360)));
      var d = Math.hypot(p.x - x, p.y - y);
      if (d < pr && d - pr * 0.5 < bd) { bd = d - pr * 0.5; best = e; }
    }
    HR.bus.emit('tap', { x: x, y: y, entity: best });
    if (best) HR.select(best);
  }
  HR.pickAt = tap;
  // HR.pickAt längs en stråle (VR-handkontroll): kameran ställs på strålen en kort stund och 'tap' sänds mitt i bild,
  // så att moduler som räknar med HR.camera + skärmkoordinater träffar det strålen pekar på.
  var pkP = new THREE.Vector3(), pkQ = new THREE.Quaternion();
  HR.pickAlong = function (pos, quat) {
    pkP.copy(camera.position); pkQ.copy(camera.quaternion);
    camera.position.copy(pos); camera.quaternion.copy(quat); camera.updateMatrixWorld(true);
    var before = HR.state.target;
    try { tap(HR.view.w / 2, HR.view.h / 2); } catch (err) { fail('pickAlong', err); }
    camera.position.copy(pkP); camera.quaternion.copy(pkQ); camera.updateMatrixWorld(true);
    return HR.state.target !== before ? HR.state.target : null;
  };
  var qYaw = new THREE.Quaternion(), qPitch = new THREE.Quaternion(), qRoll = new THREE.Quaternion(), AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
  var want = new THREE.Vector3(), mtx = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
  function updatePlayer(dt, t) {
    if (HR.state.mode === 'walk') { updateWalk(dt, t); return; }
    var S = HR.state, can = S.started && S.control && !S.modal;
    var fwd = 0, strafe = 0, lift = 0, roll = 0, yaw = 0, pitch = 0;
    if (can) {
      fwd = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) - joy.y; strafe = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + joy.x * 0.8;
      lift = (keys.KeyR ? 1 : 0) - (keys.KeyF ? 1 : 0); roll = (keys.KeyQ ? 1 : 0) - (keys.KeyZ ? 1 : 0);
      yaw = -look.x - ((keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0)) * 1.4 * dt;
      pitch = -look.y - ((keys.ArrowDown ? 1 : 0) - (keys.ArrowUp ? 1 : 0)) * 1.2 * dt;
      fwd += xin.fwd; strafe += xin.strafe; lift += xin.lift; yaw += xin.yaw; pitch += xin.pitch;
    }
    look.x = look.y = 0;
    var manual = Math.abs(fwd) + Math.abs(strafe) + Math.abs(lift) > 0.05;
    if (manual && autopilot) HR.flyTo(null);
    if (yaw || pitch || roll) {
      qYaw.setFromAxisAngle(AY, yaw); qPitch.setFromAxisAngle(AX, pitch); qRoll.setFromAxisAngle(AZ, roll * 1.2 * dt);
      P.quaternion.multiply(qYaw).multiply(qPitch).multiply(qRoll).normalize();
    }
    P.boosting = can && (keys.ShiftLeft || keys.ShiftRight || btn.boost || xin.boost);
    var brake = can && (keys.Space || btn.brake || xin.brake);
    var top = P.cruise * P.speedMul * (P.boosting ? P.boostMul : 1);
    want.set(0, 0, 0);
    if (autopilot && S.control) {
      if (!autopilot.active) HR.flyTo(null);
      else {
        tmpV.copy(autopilot.position).sub(P.position); var d = tmpV.length(), stop = (autopilot.radius || 10) * 3.2 + 30;
        if (d < stop) { HR.bus.emit('arrive', { entity: autopilot }); HR.flyTo(null); }
        else {
          mtx.lookAt(P.position, autopilot.position, UP); tmpQ.setFromRotationMatrix(mtx);
          if (!mouseDown && !lookPtr && performance.now() - mouseAimT > 900) P.quaternion.slerp(tmpQ, 1 - Math.exp(-2.4 * dt));
          var sp = Math.min(P.cruise * P.speedMul * P.boostMul * 1.6, Math.max(40, (d - stop) * 0.9));
          want.copy(tmpV).multiplyScalar(sp / d); P.boosting = sp > P.cruise * 1.2;
        }
      }
    }
    if (!autopilot) {
      want.set(strafe * 0.7, lift * 0.7, -fwd).applyQuaternion(P.quaternion).multiplyScalar(top);
      if (!HR.state.started) want.set(0, 0, 0);
    }
    var resp = brake ? 4.5 : (manual || autopilot ? 1.9 : 0.55);
    if (brake) want.set(0, 0, 0);
    P.velocity.x = U.damp(P.velocity.x, want.x, resp, dt); P.velocity.y = U.damp(P.velocity.y, want.y, resp, dt); P.velocity.z = U.damp(P.velocity.z, want.z, resp, dt);
    P.velocity.addScaledVector(P.accel, dt); P.accel.set(0, 0, 0);
    P.position.addScaledVector(P.velocity, dt);
    var R = P.position.length(); if (R > 9000) P.velocity.addScaledVector(P.position, -dt * (R - 9000) * 0.0006);
    if (!S.started) { qYaw.setFromAxisAngle(AY, dt * 0.03); P.quaternion.multiply(qYaw); }
    P.speed = P.velocity.length(); P.forward.set(0, 0, -1).applyQuaternion(P.quaternion);
    camera.position.copy(P.position); camera.quaternion.copy(P.quaternion);
    var sh = HR.post.params.shake;
    if (sh > 0.001) { camera.position.x += (Math.random() - 0.5) * sh; camera.position.y += (Math.random() - 0.5) * sh; camera.rotateZ((Math.random() - 0.5) * sh * 0.01); }
    camera.updateMatrixWorld(true);
    HR.post.params.shake = sh * Math.exp(-6 * dt);   // moduler sätter shake = Math.max(shake, x); core tonar ut
    idleT += dt; if (idleT > 12) { idleT = 0; HR.save.set('pos', { p: P.position.toArray(), q: P.quaternion.toArray() }); }
  }

  // ---------- platser och gå-läge (första person till fots) ----------
  // Se BRIEF2.md för kontraktet. Lokala koordinater: 1 enhet = 1 meter, +Y upp.
  var placeReg = {}, POCKET = new THREE.Vector3(0, -40000, 0);
  var WK = HR.walk = {
    active: false, place: null, pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, grounded: false,
    eye: 1.65, speed: 4.2, runMul: 1.9, radius: 0.35, speedMul: 1, bob: 0,
    teleport: function (v, yaw) { WK.pos.copy(v); WK.vel.set(0, 0, 0); if (yaw != null) WK.yaw = yaw; },
    localToWorld: function (v, out) { out = out || new THREE.Vector3(); var g = WK.place && WK.place.group; out.copy(v); if (g) out.applyQuaternion(g.quaternion).add(g.position); return out; },
    forward: function (out) { out = out || new THREE.Vector3(); var cp = Math.cos(WK.pitch); return out.set(-Math.sin(WK.yaw) * cp, Math.sin(WK.pitch), -Math.cos(WK.yaw) * cp); },
    aim: null,   // { origin, dir } platslokalt (VR-stråle); null = titta med blicken som vanligt
    gaze: null,  // { origin, dir } platslokalt (VR-huvudet), används när strålen inte pekar på något
    groundAt: function (x, z, y) { return WK.place ? groundUnder(WK.place, x, z, y) : null; }
  };
  HR.places = {
    list: placeReg,
    register: function (p) { if (!p || !p.id) return null; placeReg[p.id] = p; if (!p.interact) p.interact = []; if (!p.colliders) p.colliders = []; return p; },
    get: function (id) { return placeReg[id] || null; }
  };
  function spawnOf(p, sp) {
    if (typeof sp === 'string') sp = p.spawns && p.spawns[sp];
    sp = sp || p.spawn || { pos: [0, 0, 0], yaw: 0 };
    var a = sp.pos || [0, 0, 0];
    return { x: a.x != null ? a.x : a[0], y: a.y != null ? a.y : a[1], z: a.z != null ? a.z : a[2], yaw: sp.yaw || 0 };
  }
  function exitPlace(silent) {
    var p = WK.place; if (!p) return;
    try { if (p.onExit) p.onExit(); } catch (err) { fail('place.onExit:' + p.id, err); }
    if (p.group && p.group.parent) p.group.parent.remove(p.group);
    WK.place = null; WK.active = false;
    HR.bus.emit('place:exit', { place: p });
    if (!silent) setMode('flight');
  }
  function setMode(m) {
    var S = HR.state; S.mode = m;
    var b = document.body.classList; b.toggle('walk', m === 'walk'); b.toggle('pocket', m === 'walk' && !!WK.place && !WK.place.attached && WK.place.hideMarkers !== false);
    if (WK.place && WK.place.attached && WK.place.hideMarkers) b.add('pocket');
    camera.near = m === 'walk' ? 0.08 : 0.5; camera.updateProjectionMatrix();
    // ljus och rymdeffekter: platser lyser upp sig själva. place.ambient / place.sun (tal) styr motorns ljus,
    // place.space (bool) om linser och överlagret (lager 1) ska synas. Förval: attached -> space på, annars av.
    var pl = m === 'walk' ? WK.place : null;
    HR.hemiLight.intensity = pl ? (pl.ambient != null ? pl.ambient : 0.16) : 0.55;
    HR.sunLight.intensity = pl ? (pl.sun != null ? pl.sun : 0) : 1.4;
    HR.spaceFx = pl ? (pl.space != null ? !!pl.space : !!pl.attached) : true;
    var tb = $('tBoost'), tk = $('tBrake'); if (tb) tb.textContent = m === 'walk' ? 'SPRING' : 'BOOST'; if (tk) tk.textContent = m === 'walk' ? 'HOPPA' : 'BROMS';
    promptItems.length = 0; renderPrompt();
    HR.bus.emit('mode', { mode: m });
  }
  HR.enterPlace = function (id, opts) {
    var p = placeReg[id]; opts = opts || {};
    if (!p) { fail('enterPlace', new Error('okänd plats: ' + id)); return false; }
    var from = WK.place; if (from) exitPlace(true);
    try {
      if (!p.group) { p.group = new THREE.Group(); p.group.name = 'place:' + id; if (p.build) p.build(p.group); }
    } catch (err) { fail('place.build:' + id, err); }
    if (p.attached) { p.group.position.copy(P.position); p.group.quaternion.copy(P.quaternion); }
    else { p.group.position.copy(POCKET); p.group.quaternion.set(0, 0, 0, 1); }
    scene.add(p.group); p.group.updateMatrixWorld(true);
    var sp = spawnOf(p, opts.spawn);
    WK.pos.set(sp.x, sp.y, sp.z); WK.vel.set(0, 0, 0); WK.yaw = sp.yaw; WK.pitch = 0; WK.grounded = false;
    WK.place = p; WK.active = true; HR.flyTo(null); P.velocity.set(0, 0, 0);
    setMode('walk');
    try { if (p.onEnter) p.onEnter(opts); } catch (err) { fail('place.onEnter:' + id, err); }
    HR.bus.emit('place:enter', { place: p, from: from || null });
    return true;
  };
  HR.leavePlace = function () { if (!WK.place) return; exitPlace(false); };
  // bygger en plats grupp utan att gå in i den (VR visar cockpiten runt pilotstolen i flygläge)
  // Slår ihop en stel grupps meshar per material (samma utseende, färre ritanrop). Bara för grupper vars delar
  // aldrig rör sig var för sig. Returnerar antalet meshar efter sammanslagningen.
  HR.mergeStatic = function (group) {
    try {
      group.updateMatrixWorld(true);
      var inv = new THREE.Matrix4().copy(group.matrixWorld).invert(), buckets = [], list = [];
      group.traverse(function (o) { if (o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && !Array.isArray(o.material) && o.geometry && o.geometry.attributes.position) list.push(o); });
      if (list.length < 3) return list.length;
      list.forEach(function (o) {
        var b = null; for (var i = 0; i < buckets.length; i++) if (buckets[i].m === o.material) { b = buckets[i]; break; }
        if (!b) { b = { m: o.material, parts: [], uv: true, ro: o.renderOrder }; buckets.push(b); }
        b.parts.push(o); if (!o.geometry.attributes.uv) b.uv = false;
      });
      var m4 = new THREE.Matrix4(), n3 = new THREE.Matrix3(), v = new THREE.Vector3();
      buckets.forEach(function (b) {
        if (b.parts.length < 2) return;
        var pos = [], nor = [], uv = [];
        b.parts.forEach(function (o) {
          var g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, P = g.attributes.position, N = g.attributes.normal, U2 = g.attributes.uv;
          m4.multiplyMatrices(inv, o.matrixWorld); n3.getNormalMatrix(m4);
          for (var k = 0; k < P.count; k++) {
            v.fromBufferAttribute(P, k).applyMatrix4(m4); pos.push(v.x, v.y, v.z);
            if (N) { v.fromBufferAttribute(N, k).applyMatrix3(n3).normalize(); nor.push(v.x, v.y, v.z); } else nor.push(0, 1, 0);
            if (b.uv) uv.push(U2.getX(k), U2.getY(k));
          }
          if (g !== o.geometry) g.dispose();
        });
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        if (b.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        var mm = new THREE.Mesh(geo, b.m); mm.renderOrder = b.ro; mm.name = (group.name || 'merged') + ':m' + buckets.indexOf(b);
        b.parts.forEach(function (o) { if (o.parent) o.parent.remove(o); });
        group.add(mm);
      });
      var n = 0; group.traverse(function (o) { if (o.isMesh) n++; }); return n;
    } catch (err) { fail('mergeStatic', err); return -1; }
  };
  HR.ensurePlace = function (id) {
    var p = placeReg[id]; if (!p) return null;
    try { if (!p.group) { p.group = new THREE.Group(); p.group.name = 'place:' + id; if (p.build) p.build(p.group); } } catch (err) { fail('place.build:' + id, err); }
    return p.group || null;
  };

  // kontextknappar: i flygläge från HR.actions, till fots från platsens interact-lista
  var actions = [], promptItems = [], promptEl = null, promptT = 0;
  HR.actions = {
    add: function (a) { if (!a || !a.id) return; HR.actions.remove(a.id); actions.push(a); },
    remove: function (id) { for (var i = actions.length - 1; i >= 0; i--) if (actions[i].id === id) actions.splice(i, 1); }
  };
  HR.usePrompt = function (i) { promptUse(i || 0); return !!promptItems[i || 0]; };
  HR.prompts = function () { return promptItems.map(function (x) { return { id: x.id, label: x.label, via: x.via || 'gaze' }; }); };
  function promptUse(i) {
    var it = promptItems[i]; if (!it || !HR.state.started || !HR.state.control) return;
    if (HR.state.mode !== 'walk') HR.bus.emit('interact', { id: it.id, flight: true });
    try { it.run(); } catch (err) { fail('prompt:' + it.id, err); }
    promptT = 1;
  }
  function renderPrompt() {
    if (!promptEl) { promptEl = el('div', { id: 'prompt' }); document.body.appendChild(promptEl); }
    var key = promptItems.map(function (x) { return x.id + '|' + x.label; }).join('#');
    if (promptEl._key === key) return; promptEl._key = key; promptEl.innerHTML = '';
    promptItems.forEach(function (it, i) {
      var b = el('button', { class: 'pbtn', type: 'button', help: 'Gör det som står på knappen. På tangentbord: ' + 'EGV'[i] + '.' },
        [el('kbd', { text: 'EGV'[i] }), el('span', { text: it.label })]);
      b.addEventListener('click', function () { promptUse(i); });
      promptEl.appendChild(b);
    });
  }
  var fwdTmp = new THREE.Vector3(), eyeTmp = new THREE.Vector3();
  function updatePrompt(dt) {
    promptT -= dt; if (promptT > 0) return; promptT = 0.15;
    var S = HR.state; promptItems.length = 0;
    if (S.started && S.control && !S.modal) {
      if (S.mode === 'walk' && WK.place) {
        var list = WK.place.interact || [], best = null, bs = -1e9; WK.forward(fwdTmp); eyeTmp.copy(WK.pos); eyeTmp.y += WK.eye;
        // VR: först det handkontrollens stråle pekar på (smal kon), annars huvudets blick (WK.gaze) med vanliga regler
        var passes = WK.aim && WK.aim.origin && WK.aim.dir ? 2 : 1, via = passes === 2 ? 'aim' : 'gaze';
        for (var pass = 0; pass < passes && !best; pass++) {
          if (pass === 1) via = 'gaze';
          var strict = passes === 2 && pass === 0;
          if (strict) { eyeTmp.copy(WK.aim.origin); fwdTmp.copy(WK.aim.dir); }
          else if (passes === 2) { if (WK.gaze && WK.gaze.origin) { eyeTmp.copy(WK.gaze.origin); fwdTmp.copy(WK.gaze.dir); } else { WK.forward(fwdTmp); eyeTmp.copy(WK.pos); eyeTmp.y += WK.eye; } }
          for (var i = 0; i < list.length; i++) {
            var it = list[i]; if (!it || !it.position || (it.enabled && !it.enabled())) continue;
            tmpV.copy(it.position).sub(eyeTmp); var d = tmpV.length(), r = (it.radius || 2.5) + (strict ? 0.6 : 0); if (d > r) continue;
            var dot = d > 0.01 ? tmpV.dot(fwdTmp) / d : 1;
            if (strict ? (dot < 0.94 && d > 0.45) : (dot < 0.25 && d > 1.1)) continue;
            // strålen: det som ligger närmast strålens linje vinner (avstånd vinkelrätt mot strålen)
            var sc = strict ? -(d * Math.sqrt(Math.max(0, 1 - dot * dot))) - d * 0.04 : dot * 2 - d / r; if (sc > bs) { bs = sc; best = it; }
          }
        }
        if (best) promptItems.push({ id: best.id, label: best.label || 'Använd', via: via, run: (function (b) { return function () { HR.bus.emit('interact', { place: WK.place, item: b }); if (b.onUse) b.onUse(b); }; })(best) });
      } else if (S.mode === 'flight') {
        var ok = [];
        for (var j = 0; j < actions.length; j++) { var a = actions[j]; try { if (!a.test || a.test()) ok.push(a); } catch (err) { fail('action.test:' + a.id, err); } }
        ok.sort(function (x, y) { return (y.priority || 0) - (x.priority || 0); });
        for (var k = 0; k < ok.length && k < 3; k++) promptItems.push({ id: ok[k].id, label: typeof ok[k].label === 'function' ? ok[k].label() : ok[k].label, run: ok[k].run });
      }
    }
    renderPrompt();
  }
  function groundUnder(p, x, z, y) {
    var gy = null, g;
    try { if (p.groundAt) { g = p.groundAt(x, z, y); if (g != null && isFinite(g)) gy = g; } } catch (err) { fail('groundAt:' + p.id, err); }
    var c = p.colliders, r = WK.radius * 0.6;
    for (var i = 0; i < c.length; i++) { var b = c[i]; if (x > b[0] - r && x < b[3] + r && z > b[2] - r && z < b[5] + r && b[4] <= y + 0.55 && (gy == null || b[4] > gy)) gy = b[4]; }
    return gy;
  }
  function collideXZ(p) {
    var c = p.colliders, r = WK.radius, pos = WK.pos, zeroG = p.gravity === 0;
    for (var i = 0; i < c.length; i++) {
      var b = c[i];
      if (zeroG ? (b[4] < pos.y || b[1] > pos.y + 1.8) : (b[4] <= pos.y + 0.55 || b[1] >= pos.y + 1.75)) continue;
      var cx = U.clamp(pos.x, b[0], b[3]), cz = U.clamp(pos.z, b[2], b[5]), dx = pos.x - cx, dz = pos.z - cz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) { var d = Math.sqrt(d2), k = (r - d) / d; pos.x += dx * k; pos.z += dz * k; }
      else {   // mitt i lådan: ut genom närmaste sida
        var l = pos.x - b[0], rr = b[3] - pos.x, n = pos.z - b[2], f = b[5] - pos.z, m = Math.min(l, rr, n, f);
        if (m === l) pos.x = b[0] - r; else if (m === rr) pos.x = b[3] + r; else if (m === n) pos.z = b[2] - r; else pos.z = b[5] + r;
      }
    }
  }
  var qW = new THREE.Quaternion(), eW = new THREE.Euler(0, 0, 0, 'YXZ');
  function updateWalk(dt, t) {
    var S = HR.state, p = WK.place; if (!p) { setMode('flight'); return; }
    var can = S.started && S.control && !S.modal, mx = 0, mz = 0, up = 0;
    if (can) {
      mz = ((keys.KeyW || keys.ArrowUp) ? 1 : 0) - ((keys.KeyS || keys.ArrowDown) ? 1 : 0) - joy.y; mx = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + joy.x;
      up = (keys.KeyR ? 1 : 0) - (keys.KeyF ? 1 : 0);
      mz += xin.mz; mx += xin.mx; up += xin.up;
      WK.yaw -= look.x + ((keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0)) * 1.9 * dt; WK.pitch = U.clamp(WK.pitch - look.y, -1.45, 1.45);
    }
    look.x = look.y = 0;
    var m = Math.hypot(mx, mz); if (m > 1) { mx /= m; mz /= m; }
    var run = can && (keys.ShiftLeft || keys.ShiftRight || btn.boost || xin.run), jump = can && (keys.Space || btn.brake || xin.jump);
    var sp = WK.speed * (run ? WK.runMul : 1) * (WK.speedMul || 1), sy = Math.sin(WK.yaw), cy = Math.cos(WK.yaw), g = p.gravity == null ? 9.8 : p.gravity, v = WK.vel, pos = WK.pos;
    if (g === 0) {
      var cp = Math.cos(WK.pitch), spt = Math.sin(WK.pitch), k0 = sp * 0.75;
      v.x = U.damp(v.x, (-sy * cp * mz + cy * mx) * k0, 2.2, dt); v.y = U.damp(v.y, (spt * mz + up + (jump ? 0.6 : 0)) * k0, 2.2, dt); v.z = U.damp(v.z, (-cy * cp * mz - sy * mx) * k0, 2.2, dt);
    } else {
      var resp = WK.grounded ? 14 : 2.5;
      v.x = U.damp(v.x, (-sy * mz + cy * mx) * sp, resp, dt); v.z = U.damp(v.z, (-cy * mz - sy * mx) * sp, resp, dt);
      v.y -= g * dt; if (jump && WK.grounded) { v.y = 4.4; WK.grounded = false; }
      if (v.y < -40) v.y = -40;
    }
    var steps = Math.max(1, Math.ceil(v.length() * dt / 0.25)), h = dt / steps;
    for (var i = 0; i < steps; i++) {
      pos.x += v.x * h; pos.z += v.z * h; collideXZ(p); pos.y += v.y * h;
      if (g !== 0) {
        var gy = groundUnder(p, pos.x, pos.z, pos.y);
        if (gy != null && pos.y <= gy) { pos.y = gy; if (v.y < 0) v.y = 0; WK.grounded = true; }
        else if (gy != null && WK.grounded && v.y <= 0 && pos.y - gy < 0.45) { pos.y = gy; v.y = 0; }
        else WK.grounded = false;
      }
    }
    var bd = p.bounds; if (bd) { pos.x = U.clamp(pos.x, bd.minX, bd.maxX); pos.z = U.clamp(pos.z, bd.minZ, bd.maxZ); if (bd.minY != null) pos.y = Math.max(bd.minY, pos.y); if (bd.maxY != null) pos.y = Math.min(bd.maxY, pos.y); }
    if (pos.y < (p.killY == null ? -50 : p.killY)) { var s0 = spawnOf(p, null); WK.teleport(tmpV.set(s0.x, s0.y, s0.z), s0.yaw); HR.bus.emit('walk:fell', { place: p }); }
    var hs = Math.hypot(v.x, v.z); if (WK.grounded && hs > 0.5) WK.bob += dt * hs * 1.9;
    var bobY = g !== 0 && WK.grounded ? Math.sin(WK.bob * 2) * 0.035 * Math.min(1, hs / 4) : 0;
    try { if (p.update) p.update(dt, t); } catch (err) { fail('place.update:' + p.id, err); p._errs = (p._errs || 0) + 1; if (p._errs > 5) p.update = null; }
    var grp = p.group; tmpV.set(pos.x, pos.y + WK.eye + bobY, pos.z).applyQuaternion(grp.quaternion).add(grp.position);
    eW.set(WK.pitch, WK.yaw, 0); qW.setFromEuler(eW);
    camera.position.copy(tmpV); camera.quaternion.copy(grp.quaternion).multiply(qW);
    var sh = HR.post.params.shake; if (sh > 0.001) { camera.position.x += (Math.random() - 0.5) * sh * 0.05; camera.position.y += (Math.random() - 0.5) * sh * 0.05; }
    HR.post.params.shake = sh * Math.exp(-6 * dt);
    camera.updateMatrixWorld(true);
    P.velocity.set(0, 0, 0); P.accel.set(0, 0, 0); P.speed = 0; P.boosting = false;
  }

  // ---------- loop ----------
  var last = 0, elapsed = 0, slowT = 0, running = false, xrLoop = false, frameNo = 0;
  // Var n:e bildruta i VR för moduler utan synligt 3D-arbete (HUD-DOM syns inte i headsetet; xrui läser den ~7 ggr/s)
  HR._xrThrottle = { hud: 3, story: 2, codex: 3, jobs: 3, loop: 3, modes: 3, inventory: 3, timeline: 3 };
  // I VR driver sessionen bildrutorna (renderer.setAnimationLoop); fönstrets requestAnimationFrame vilar.
  HR._loop = {
    xr: function (on) {
      on = !!on; if (on === xrLoop) return; xrLoop = on;
      if (on) renderer.setAnimationLoop(function (now, xrFrame) { HR._xrFrame = xrFrame || null; frame(now, true); });
      else {
        renderer.setAnimationLoop(null); HR._xrFrame = null; last = performance.now();
        if (running) requestAnimationFrame(frame);
        if (HR._resizeAfterXR) { HR._resizeAfterXR = false; try { resize(); } catch (err) { fail('resize', err); } }
      }
    },
    get xrOn() { return xrLoop; }
  };
  function frame(now, fromXR) {
    if (!running) return;
    if (xrLoop !== !!fromXR) return;   // en kvarglömd fönsterbildruta när VR just startat (eller tvärtom)
    if (!xrLoop) requestAnimationFrame(frame);
    var dt = (now - last) / 1000;
    if (!(dt > 0) || dt > 1) dt = 0.016;   // VR-sessionens tidsstämplar kan ha en annan nollpunkt än fönstrets
    dt = Math.min(0.05, dt); last = now; elapsed += dt;
    if (xrLoop) slowT = 0;
    else if (dt > 0.03) { slowT += dt; if (slowT > 3 && renderScale > 0.6) { renderScale -= 0.15; slowT = 0; resize(); } } else slowT = Math.max(0, slowT - dt * 0.5);
    try {
      copyVis(HR.state.epoch && HR.state.epoch.visual, 1 - Math.exp(-2.2 * dt));
      if (hooks.pre) { try { hooks.pre(dt); } catch (err) { fail('xr.pre', err); } }
      updatePlayer(dt, elapsed);
      if (hooks.post) { try { hooks.post(dt); } catch (err) { fail('xr.post', err); } }
      updateSignals();
    } catch (err) { fail('core.update', err); }
    var thr = xrLoop ? HR._xrThrottle : null; frameNo++;
    for (var i = 0; i < HR.systems.length; i++) {
      var s = HR.systems[i]; if (!s.update || s._dead) continue;
      // VR (Quest 2): moduler som bara sköter DOM/text körs var n:e bildruta med summerad dt
      var sdt = dt, n = thr && thr[s.id];
      if (n > 1) { s._xacc = (s._xacc || 0) + dt; if ((frameNo + i) % n) continue; sdt = s._xacc; s._xacc = 0; }
      else if (s._xacc) { sdt += s._xacc; s._xacc = 0; }
      try { s.update(sdt, elapsed); } catch (err) { fail('update:' + s.id, err); if (++s._errs > 5) { s._dead = true; if (window.console) console.error('[HR] modul avstängd: ' + s.id); } }
    }
    try { updatePrompt(dt); updateSay(dt); render(elapsed); } catch (err) { fail('core.render', err); }
  }
  HR.boot = function () {
    try { initRenderer(); } catch (err) {
      fail('renderer', err);
      var c = document.querySelector('.startcard .lead'); if (c) c.textContent = 'Din webbläsare kunde inte starta 3D-grafiken (WebGL). Prova en annan webbläsare eller enhet.';
      var sb = $('startBtn'); if (sb) sb.disabled = true; return;
    }
    initControls();
    var pos = HR.save.get('pos', null);
    if (pos && pos.p && pos.q) { try { P.position.fromArray(pos.p); P.quaternion.fromArray(pos.q).normalize(); } catch (e) {} }
    HR.systems.forEach(function (s) { try { if (s.init) s.init(HR); } catch (err) { fail('init:' + s.id, err); } });
    refreshActive();
    var how = $('howto');
    var rows = HR.isTouch
      ? [['Vänster tumme', 'flyg framåt, bakåt och i sidled'], ['Dra i rymden', 'vrid skeppet'], ['Tryck på ett objekt', 'markera det och flyg dit'], ['Knapparna uppe', 'mottagare, tidsresa, hyperrealm, loggbok']]
      : [['W A S D', 'flyg · R/F upp och ner · Q/Z rolla · E/G/V knapparna'], ['Rör musen', 'titta och sikta (klicka först, Esc släpper musen)'], ['Shift · Mellanslag', 'boost · broms'], ['Klicka på ett objekt', 'markera det och flyg dit'], ['Knapparna uppe', 'mottagare, tidsresa, hyperrealm, loggbok']];
    rows.forEach(function (r) { how.appendChild(el('b', { text: r[0] })); how.appendChild(el('span', { text: r[1] })); });
    HR.startGame = function () {
      if (HR.state.started) return false; HR.state.started = true; $('start').classList.add('hide');
      HR.bus.emit('start', {}); return true;
    };
    $('startBtn').addEventListener('click', function () { HR.startGame(); });
    HR.bus.emit('mode:game', { mode: HR.gameMode });
    HR.bus.emit('ready', {});
    running = true; last = performance.now(); requestAnimationFrame(frame);
  };
})();
