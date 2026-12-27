/* Hyperrealm — settings.js  (modul-id 'settings')
   Pausmeny, inställningar, automatisk grafikkvalitet, fotoläge och kontrollhjälp.

   ================================ API (finns direkt när filen laddats) ================================
   HR.menu.add({ id, label, icon?, help?, sub?, onClick }) -> entry   en rad i pausmenyn. icon = text/emoji eller
                                         SVG-sträng. Menyn stängs (och spelet fortsätter) INNAN onClick körs, så
                                         onClick får öppna en egen HR.ui.modal eller panel.
   HR.menu.remove(id)   HR.menu.open(page?)   HR.menu.close()   HR.menu.toggle()   HR.menu.isOpen()
                         page: 'home' | 'graphics' | 'controls' | 'sound' | 'help'
   HR.settings.get(key)  HR.settings.set(key, value)  HR.settings.all()  HR.settings.baseFov()
                         HR.settings.pause(reason) / resume(reason)  (spelet står still tills alla skäl släppts)
       nycklar: quality 'auto'|'low'|'medium'|'high' · fovAdd (grader −15..+25 på motorns synfält) · sens (0,3..2,5)
                invertY · headBob · shake · reduceMotion (bool) · textSize (0,85..1,5, ADA-bubblan) · volMaster/volMusic/volEffects (0..1)
   HR.quality  { level:'low'|'medium'|'high', auto, tier 0..2, renderScale, bloomRes, grain, charBudget, particles (0..1),
                 shadows (bool), fps }   läs när du bygger; lyssna på 'settings' {key:'quality'} för ändringar.
   HR.state.paused   true medan menyn eller fotoläget är öppet (alla modulers update() står still utom ljudet).
   HR.photo = { active, enter(), exit(), save(), lastShot }   fotoläget.

   Händelser: 'settings' {key, value}   'pause' {paused, reason}   'photo' {on}
   Tangenter: Esc / M = meny (Esc stänger först öppna paneler), P = fotoläge.

   Hur det fungerar (core.js har ingen paus eller upplösningsinställning, så vi arbetar runt den):
   - Paus: modulernas update tas tillfälligt bort ur HR.systems (läggs tillbaka orört), styrningen låses
     (state.control/modal) och spelare + kamera hålls stilla. Renderingen fortsätter.
   - Upplösning: core:s tre render targets känns igen första bildrutan (via renderer.setRenderTarget) och
     skalas om efter varje 'resize' tillsammans med rityta. Bloomens upplösning följer kvalitetsnivån.
   - Kornighet och skakningar skalas med egenskaps-accessorer på HR.post.params (grain, shake).
   - Volym: alla Web Audio-noder som kopplas till högtalarna går via en huvudvolym-nod.
   - Känslighet/invertera Y/huvudgung: justeras i efterhand på spelarens vridning varje bildruta.        */
(function () {
  'use strict';
  var HR = window.HR; if (!HR || !HR.bus) return;
  var THREE = HR.THREE, U = HR.util, el = HR.ui.el;

  // ======================================================================= inställningar
  var DEF = { quality: 'auto', fovAdd: 0, sens: 1, invertY: false, headBob: true, shake: true, reduceMotion: false, textSize: 1,
    volMaster: 1, volMusic: 1, volEffects: 1, autoTier: HR.isTouch ? 1 : 2 };
  var RANGE = { fovAdd: [-15, 25], sens: [0.3, 2.5], textSize: [0.85, 1.5], volMaster: [0, 1], volMusic: [0, 1], volEffects: [0, 1], autoTier: [0, 2] };
  var S = {};
  (function () {
    var s = HR.save.get('settings', null) || {};
    for (var k in DEF) S[k] = (s[k] === undefined || typeof s[k] !== typeof DEF[k]) ? DEF[k] : s[k];
    for (var r in RANGE) S[r] = U.clamp(S[r], RANGE[r][0], RANGE[r][1]);
    if (['auto', 'low', 'medium', 'high'].indexOf(S.quality) < 0) S.quality = 'auto';
    S.autoTier = Math.round(S.autoTier);
  })();
  function persist() { HR.save.set('settings', S); }
  function emit(key, value) { HR.bus.emit('settings', { key: key, value: value, quality: HR.quality }); }
  function setSetting(k, v) {
    if (!(k in DEF)) return false;
    if (typeof DEF[k] === 'number') { v = +v; if (!isFinite(v)) return false; if (RANGE[k]) v = U.clamp(v, RANGE[k][0], RANGE[k][1]); }
    else if (typeof DEF[k] === 'boolean') v = !!v;
    else if (k === 'quality' && ['auto', 'low', 'medium', 'high'].indexOf(v) < 0) return false;
    if (S[k] === v) return true;
    S[k] = v; persist();
    try { applySetting(k); } catch (err) { HR.fail('settings:' + k, err); }
    emit(k, k === 'quality' ? HR.quality.level : v);
    return true;
  }
  function applySetting(k) {
    if (k === 'quality') { applyQuality(); if (S.quality === 'auto') startMeasure(); }
    else if (k === 'fovAdd') applyFov();
    else if (k === 'textSize') applyText();
    else if (k.slice(0, 3) === 'vol') applyVolume();
  }
  function baseFov() { var v = HR.view || { w: 16, h: 9 }; return v.w < v.h ? 82 : 65; }

  // ======================================================================= kvalitet
  var TIERS = [
    { id: 'low', name: 'Låg', scale: 0.6, bloomDiv: 3, grain: 0.45, charBudget: 6, particles: 0.35, shadows: false },
    { id: 'medium', name: 'Medel', scale: 0.8, bloomDiv: 2, grain: 0.75, charBudget: 12, particles: 0.65, shadows: false },
    { id: 'high', name: 'Hög', scale: 1, bloomDiv: 2, grain: 1, charBudget: 24, particles: 1, shadows: true }
  ];
  var LEVEL_IX = { low: 0, medium: 1, high: 2 };
  var Q = HR.quality = { level: 'high', auto: true, tier: 2, renderScale: 1, bloomRes: 0.25, bloomDiv: 2, grain: 1, charBudget: 24, particles: 1, shadows: true, fps: 0 };
  function tierIndex() { return S.quality === 'auto' ? U.clamp(S.autoTier | 0, 0, 2) : LEVEL_IX[S.quality]; }
  function applyQuality() {
    var i = tierIndex(), t = TIERS[i];
    Q.level = t.id; Q.auto = S.quality === 'auto'; Q.tier = i; Q.renderScale = t.scale; Q.bloomDiv = t.bloomDiv; Q.bloomRes = 1 / (1 << t.bloomDiv);
    Q.grain = t.grain; Q.charBudget = t.charBudget; Q.particles = t.particles; Q.shadows = t.shadows;
    applyScale();
  }

  // ---- renderupplösning: känn igen core:s render targets och skala om dem
  var R = { rtScene: null, blur: [], found: false, coreW: 0, coreH: 0, key: '', override: 0, v2: null };
  function readCore() {
    var r = HR.renderer; if (!r) return;
    if (!R.v2) R.v2 = new THREE.Vector2();
    r.getDrawingBufferSize(R.v2); R.coreW = R.v2.x; R.coreH = R.v2.y; R.key = '';
  }
  function hookRenderer() {
    var r = HR.renderer; if (!r || r._settingsHook) return; r._settingsHook = true;
    readCore();
    var orig = r.setRenderTarget;
    r.setRenderTarget = function (t) {
      if (!R.found && t && !R.key) {
        try {
          var W = R.coreW, H = R.coreH;
          if (t.depthBuffer && t.width === W && t.height === H) R.rtScene = t;
          else if (!t.depthBuffer && t.width === Math.max(2, W >> 2) && t.height === Math.max(2, H >> 2) && R.blur.indexOf(t) < 0 && R.blur.length < 2) R.blur.push(t);
          if (R.rtScene && R.blur.length === 2) R.found = true;
        } catch (e) { /* ignorera */ }
      }
      return orig.apply(this, arguments);
    };
  }
  function applyScale() {
    if (!R.found || !HR.renderer || !R.coreW) return;
    // core sänker själv sin upplösning (renderScale, ner till 0,6) när det går trögt; räkna ut hur mycket,
    // så att vår nivå inte staplas under ~45 % totalt och så att fotot kan tas i full upplösning
    var cv = HR.canvas, cap = HR.lowPower ? 1.5 : 2, nat = Math.max(2, Math.round((cv.clientWidth || window.innerWidth || 1) * Math.min(window.devicePixelRatio || 1, cap)));
    var cs = U.clamp(R.coreW / nat, 0.3, 1); R.coreScale = cs;
    var s = R.override ? R.override / cs : Math.min(1, Math.max(Q.renderScale, 0.45 / cs)), div = R.override ? 2 : Q.bloomDiv;
    Q.effectiveScale = Math.round(s * cs * 100) / 100;
    var w = Math.max(2, Math.round(R.coreW * s)), h = Math.max(2, Math.round(R.coreH * s)), key = w + 'x' + h + '/' + div;
    if (key === R.key) return; R.key = key;
    HR.renderer.setSize(w, h, false); R.rtScene.setSize(w, h);
    var bw = Math.max(2, w >> div), bh = Math.max(2, h >> div); R.blur[0].setSize(bw, bh); R.blur[1].setSize(bw, bh);
  }

  // ---- automatisk nivå: mät verklig bildtid i början och på varje ny plats
  var MS = { on: false, t: 0, n: 0, buf: new Float32Array(480), rounds: 0, lowered: false };
  var lastNow = 0, ftAvg = 0, calibrated = false;
  function startMeasure() { MS.on = S.quality === 'auto'; MS.t = 0; MS.n = 0; MS.rounds = 0; MS.lowered = false; }
  function measure(ft) {
    if (!MS.on || S.quality !== 'auto' || paused || document.hidden || !HR.state.started) return;
    MS.t += ft / 1000;
    if (MS.t > 1.0 && ft < 1000 && MS.n < MS.buf.length) MS.buf[MS.n++] = Math.min(ft, 250);
    if (MS.t < 3.4) return;
    if (MS.n < 6) { MS.t = 0; MS.n = 0; if (++MS.rounds > 5) MS.on = false; return; }
    var a = Array.prototype.slice.call(MS.buf, 0, MS.n).sort(function (x, y) { return x - y; });
    var m = Math.max(1, Math.floor(a.length * 0.9)), sum = 0; for (var i = 0; i < m; i++) sum += a[i];
    var ms = sum / m, tier = S.autoTier, next = tier;
    if (ms > 25 && tier > 0) { next = tier - 1; MS.lowered = true; }
    else if (ms < 18 && tier < 2 && !MS.lowered) next = tier + 1;
    Q.lastMeasureMs = Math.round(ms * 10) / 10;
    if (next !== tier) {
      S.autoTier = next; persist(); applyQuality(); emit('quality', Q.level);
      if (calibrated && next < tier && !(HR.story && HR.story.busy && HR.story.busy())) HR.ui.toast('Grafik: ' + TIERS[next].name + ' (auto, ' + Math.round(1000 / ms) + ' bilder/s uppmätt)');
      MS.t = 0; MS.n = 0; if (++MS.rounds >= 4) MS.on = false;
    } else MS.on = false;
    if (!MS.on) calibrated = true;
  }

  // ---- kornighet och skakningar: accessorer på post-parametrarna (core läser dem varje bildruta)
  function wrapParam(name, mul) {
    var p = HR.post && HR.post.params; if (!p) return;
    var raw = +p[name] || 0;
    try { Object.defineProperty(p, name, { configurable: true, enumerable: true, get: function () { return raw * mul(); }, set: function (v) { raw = +v || 0; } }); } catch (e) { /* ignorera */ }
  }
  wrapParam('grain', function () { return ph.on ? ph.grain : Q.grain; });
  wrapParam('shake', function () { return S.shake && !paused ? 1 : 0; });

  // ---- synfält
  function applyFov() {
    var cam = HR.camera; if (!cam || ph.on) return;
    var f = U.clamp(baseFov() + S.fovAdd, 40, 110);
    if (cam.fov !== f) { cam.fov = f; cam.updateProjectionMatrix(); }
  }

  // ---- textstorlek (ADA-bubblan)
  var dynStyle = null;
  function applyText() {
    if (!dynStyle) { dynStyle = el('style', { id: 'settings-dyn' }); document.head.appendChild(dynStyle); }
    var k = S.textSize;
    dynStyle.textContent = k === 1 ? '' :
      '#bubble .txt{font-size:' + (14.5 * k).toFixed(1) + 'px}#bubble .who{font-size:' + (10 * Math.sqrt(k)).toFixed(1) + 'px}' +
      'body.touch.panel-open #bubble .txt{font-size:' + (13 * k).toFixed(1) + 'px}' +
      '#bubble{width:min(' + Math.round(520 * Math.min(1.25, k)) + 'px,calc(100% - 24px))}';
  }

  // ---- volym: en huvudvolym före högtalarna i varje (riktig) AudioContext
  var masters = [];
  (function () {
    var AN = window.AudioNode, ADN = window.AudioDestinationNode, OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!AN || !ADN || !AN.prototype.connect) return;
    var oc = AN.prototype.connect, od = AN.prototype.disconnect;
    function masterOf(ctx) {
      if (!ctx || (OAC && ctx instanceof OAC)) return null;
      var m = ctx._settingsMaster;
      if (!m) { m = ctx.createGain(); m._settingsMaster = true; oc.call(m, ctx.destination); m.gain.value = masterGain(); ctx._settingsMaster = m; masters.push(m); }
      return m;
    }
    AN.prototype.connect = function (dest) {
      if (dest instanceof ADN && !this._settingsMaster) {
        var m = masterOf(dest.context);
        if (m) { var a = Array.prototype.slice.call(arguments); a[0] = m; oc.apply(this, a); return dest; }
      }
      return oc.apply(this, arguments);
    };
    AN.prototype.disconnect = function (dest) {
      if (dest instanceof ADN && !this._settingsMaster && dest.context && dest.context._settingsMaster) {
        var a = Array.prototype.slice.call(arguments); a[0] = dest.context._settingsMaster; return od.apply(this, a);
      }
      return od.apply(this, arguments);
    };
  })();
  function masterGain() { return S.volMaster * S.volMaster; }
  function audioApi() {
    var a = HR.audio2 && typeof HR.audio2.setVolume === 'function' ? HR.audio2 : (HR.audio && typeof HR.audio.setVolume === 'function' ? HR.audio : null);
    return a;
  }
  function applyVolume() {
    var g = masterGain();
    masters.forEach(function (m) { try { m.gain.setTargetAtTime(g, m.context.currentTime, 0.04); } catch (e) { m.gain.value = g; } });
    var a = audioApi();
    if (a) { try { a.setVolume('music', S.volMusic); a.setVolume('effects', S.volEffects); } catch (err) { HR.fail('settings:volume', err); } }
  }

  // ======================================================================= paus
  var KEEP = { settings: 1, audio: 1, audio2: 1 };
  var reasons = {}, paused = false, saved = null;
  var frz = { camPos: new THREE.Vector3(), camQ: new THREE.Quaternion(), pos: new THREE.Vector3(), vel: new THREE.Vector3(), q: new THREE.Quaternion(),
    wpos: new THREE.Vector3(), wvel: new THREE.Vector3(), yaw: 0, pitch: 0, speed: 0 };
  function pause(reason) {
    reasons[reason || 'x'] = true; if (paused) return;
    paused = true; HR.state.paused = true;
    saved = { control: HR.state.control, modal: HR.state.modal };
    HR.systems.forEach(function (s) { if (KEEP[s.id] || !s.update) return; s._settingsUpd = s.update; s.update = null; });
    HR.state.control = false; HR.state.modal = true;
    var P = HR.player, W = HR.walk, cam = HR.camera;
    frz.pos.copy(P.position); frz.vel.copy(P.velocity); frz.q.copy(P.quaternion); frz.speed = P.speed;
    if (W) { frz.wpos.copy(W.pos); frz.wvel.copy(W.vel); frz.yaw = W.yaw; frz.pitch = W.pitch; }
    if (cam) { frz.camPos.copy(cam.position); frz.camQ.copy(cam.quaternion); }
    HR.bus.emit('pause', { paused: true, reason: reason });
  }
  function resume(reason) {
    delete reasons[reason || 'x'];
    if (!paused || Object.keys(reasons).length) return;
    paused = false; HR.state.paused = false;
    HR.systems.forEach(function (s) { if (s._settingsUpd) { if (!s.update) s.update = s._settingsUpd; s._settingsUpd = null; } });
    if (saved) { HR.state.control = saved.control; HR.state.modal = saved.modal; }
    holdPlayer();
    HR.bus.emit('pause', { paused: false, reason: reason });
  }
  function holdPlayer() {
    var P = HR.player, W = HR.walk;
    P.position.copy(frz.pos); P.velocity.copy(frz.vel); P.quaternion.copy(frz.q); P.speed = frz.speed;
    P.forward.set(0, 0, -1).applyQuaternion(P.quaternion);
    if (W && W.active) { W.pos.copy(frz.wpos); W.vel.copy(frz.wvel); W.yaw = frz.yaw; W.pitch = frz.pitch; }
  }

  // ======================================================================= styrning: känslighet, invertera, huvudgung
  var lookIds = {}, lookN = 0, joyId = null;
  function ptrDown(e) {
    if (!HR.state.started) return;
    var v = HR.view || { w: window.innerWidth, h: window.innerHeight };
    if (e.pointerType === 'touch' && joyId === null && e.clientX < v.w * 0.42 && e.clientY > v.h * 0.4) { joyId = e.pointerId; return; }
    if (!lookIds[e.pointerId]) { lookIds[e.pointerId] = 1; lookN++; }
  }
  function ptrUp(e) {
    if (joyId === e.pointerId) joyId = null;
    if (lookIds[e.pointerId]) { delete lookIds[e.pointerId]; lookN = Math.max(0, lookN - 1); }
  }
  if (HR.canvas) {
    HR.canvas.addEventListener('pointerdown', ptrDown);
    HR.canvas.addEventListener('pointerup', ptrUp); HR.canvas.addEventListener('pointercancel', ptrUp);
  }
  window.addEventListener('blur', function () { lookIds = {}; lookN = 0; joyId = null; ph.keys = {}; });

  var LC = { has: false, walk: false, yaw: 0, pitch: 0, q: new THREE.Quaternion() };
  var tq = new THREE.Quaternion(), tq2 = new THREE.Quaternion(), tv = new THREE.Vector3(), tv2 = new THREE.Vector3(), te = new THREE.Euler(0, 0, 0, 'YXZ');
  function lookAdjust() {
    var P = HR.player, W = HR.walk, cam = HR.camera, s = S.sens, inv = S.invertY ? -1 : 1, act = lookN > 0 && (s !== 1 || inv !== 1);
    if (HR.state.mode === 'walk' && W && W.place) {
      if (act && LC.has && LC.walk) {
        var dy = W.yaw - LC.yaw, dp = W.pitch - LC.pitch;
        if (Math.abs(dy) < 0.6 && Math.abs(dp) < 0.6 && (dy || dp)) {
          W.yaw = LC.yaw + dy * s; W.pitch = U.clamp(LC.pitch + dp * s * inv, -1.38, 1.38);
          var g = W.place.group;
          if (g && cam) { te.set(W.pitch, W.yaw, 0, 'YXZ'); tq.setFromEuler(te); cam.quaternion.copy(g.quaternion).multiply(tq); }
        }
      }
      LC.yaw = W.yaw; LC.pitch = W.pitch; LC.walk = true; LC.has = true;
    } else {
      if (act && LC.has && !LC.walk && !HR.autopilot) {
        tq.copy(LC.q).invert().multiply(P.quaternion);
        if (tq.w < 0) { tq.x = -tq.x; tq.y = -tq.y; tq.z = -tq.z; tq.w = -tq.w; }
        var sh = Math.sqrt(Math.max(0, 1 - tq.w * tq.w));
        if (sh > 1e-7) {
          var ang = 2 * Math.acos(U.clamp(tq.w, -1, 1)), k = ang / sh;
          tv.set(tq.x * k * s * inv, tq.y * k * s, tq.z * k);
          var a2 = tv.length();
          if (a2 > 1e-9 && a2 < 1) {
            tq2.setFromAxisAngle(tv.multiplyScalar(1 / a2), a2);
            P.quaternion.copy(LC.q).multiply(tq2).normalize(); P.forward.set(0, 0, -1).applyQuaternion(P.quaternion);
            if (cam && cam.position.distanceToSquared(P.position) < 4) cam.quaternion.copy(P.quaternion);
          }
        }
      }
      LC.q.copy(P.quaternion); LC.walk = false; LC.has = true;
    }
  }
  function unBob() {
    var W = HR.walk, p = W && W.place, cam = HR.camera;
    if (S.headBob || HR.state.mode !== 'walk' || !p || !p.group || !cam) return;
    var g = p.gravity == null ? 9.8 : p.gravity, hs = Math.hypot(W.vel.x, W.vel.z);
    if (g === 0 || !W.grounded) return;
    var bobY = Math.sin(W.bob * 2) * 0.035 * Math.min(1, hs / 4);
    if (!bobY) return;
    tv2.set(0, bobY, 0).applyQuaternion(p.group.quaternion); cam.position.sub(tv2);
  }

  // ======================================================================= fotoläge
  var FILTERS = [
    { id: 'none', name: 'Ingen' },
    { id: 'warm', name: 'Varm', tint: [1.1, 0.98, 0.84] },
    { id: 'cold', name: 'Kall', tint: [0.84, 0.97, 1.13] },
    { id: 'bw', name: 'Svartvit', sat: 0, con: 1.18 },
    { id: 'sepia', name: 'Sepia', sepia: 0.9, con: 1.05 },
    { id: 'film', name: 'Film', sat: 0.8, con: 1.12, tint: [1.04, 1, 0.94] },
    { id: 'vivid', name: 'Livfull', sat: 1.5, con: 1.06 },
    { id: 'neon', name: 'Neon', sat: 1.35, con: 1.2, tint: [1.06, 0.88, 1.16] }
  ];
  var ph = {
    on: false, pos: new THREE.Vector3(), base: new THREE.Quaternion(), yaw: 0, pitch: 0, fov: 65, exposure: 1.15, vignette: 0.35, grain: 1,
    filter: FILTERS[0], speed: 1, keys: {}, look: { x: 0, y: 0 }, joy: { id: null, x: 0, y: 0, ox: 0, oy: 0 }, ud: 0, lookPtr: null,
    snap: null, hidden: [], ui: null, ctl: {}, capture: 0, flash: 0
  };
  var PH = HR.photo = { active: false, lastShot: null, enter: function () { enterPhoto(); }, exit: function () { exitPhoto(); }, save: function () { savePhoto(); } };

  function cssFilter(f) {
    var s = '';
    if (f.sepia != null) s += 'sepia(' + f.sepia + ') ';
    if (f.sat != null) s += 'saturate(' + f.sat + ') ';
    if (f.con != null) s += 'contrast(' + f.con + ')';
    return s.trim();
  }
  function enterPhoto() {
    if (ph.on || !HR.state.started || !HR.camera) return;
    if (HR.state.modal && !M.open) return;
    if (HR.dialog && HR.dialog.isOpen && HR.dialog.isOpen()) return;
    pause('photo');
    if (M.open) closeMenu();
    HR.ui.closePanels();
    var cam = HR.camera, p = HR.post.params, W = HR.walk;
    ph.snap = { pos: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov, exposure: p.exposure, vignette: p.vignette, tint: p.tint.slice(), css: HR.canvas.style.filter || '' };
    ph.base.copy(HR.state.mode === 'walk' && W && W.place && W.place.group ? W.place.group.quaternion : HR.player.quaternion);
    tq.copy(ph.base).invert().multiply(cam.quaternion); te.setFromQuaternion(tq, 'YXZ');
    ph.pitch = U.clamp(te.x, -1.5, 1.5); ph.yaw = te.y;
    ph.pos.copy(cam.position); ph.fov = cam.fov; ph.exposure = p.exposure; ph.vignette = p.vignette; ph.grain = Q.grain;
    ph.filter = FILTERS[0]; ph.speed = 1; ph.keys = {}; ph.look.x = ph.look.y = 0; ph.ud = 0;
    ph.walkScale = HR.state.mode === 'walk';
    // dölj saker som sitter på kameran (verktyg i handen) och cockpitramen
    ph.hidden = [];
    cam.children.forEach(function (c) { ph.hidden.push([c, c.visible]); c.visible = false; });
    var fr = HR.scene && HR.scene.getObjectByName('ship:frame'); if (fr) { ph.hidden.push([fr, fr.visible]); fr.visible = false; }
    ph.on = true; PH.active = true;
    buildPhotoUi(); syncPhotoUi();
    ph.ui.classList.remove('hide', 'bare'); ph.ui.classList.toggle('mini', !!HR.isTouch && (HR.view && HR.view.h < 600));
    document.body.classList.add('settings-photo');
    HR.bus.emit('photo', { on: true });
  }
  function exitPhoto() {
    if (!ph.on) return;
    var cam = HR.camera, p = HR.post.params, sn = ph.snap;
    ph.on = false; PH.active = false; R.override = 0; applyScale();
    if (sn) {
      p.exposure = sn.exposure; p.vignette = sn.vignette; p.tint[0] = sn.tint[0]; p.tint[1] = sn.tint[1]; p.tint[2] = sn.tint[2];
      HR.canvas.style.filter = sn.css; cam.position.copy(sn.pos); cam.quaternion.copy(sn.q); cam.fov = sn.fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    }
    ph.hidden.forEach(function (h) { h[0].visible = h[1]; }); ph.hidden = [];
    document.body.classList.remove('settings-photo');
    if (ph.ui) ph.ui.classList.add('hide');
    ph.joy.id = null; ph.lookPtr = null; ph.keys = {};
    applyFov();
    resume('photo');
    HR.bus.emit('photo', { on: false });
  }
  var PHQ = new THREE.Quaternion(), FWD = new THREE.Vector3(), RIGHT = new THREE.Vector3(), UPV = new THREE.Vector3();
  function updatePhoto(dt) {
    var cam = HR.camera, p = HR.post.params, k = ph.keys;
    // titta
    var lk = 0.0034 * (ph.fov / 65) * S.sens;
    ph.yaw -= ph.look.x * lk; ph.pitch = U.clamp(ph.pitch - ph.look.y * lk * (S.invertY ? -1 : 1), -1.5, 1.5); ph.look.x = ph.look.y = 0;
    var ky = ((k.ArrowLeft ? 1 : 0) - (k.ArrowRight ? 1 : 0)) * 1.4 * dt, kp = ((k.ArrowUp ? 1 : 0) - (k.ArrowDown ? 1 : 0)) * 1.1 * dt;
    ph.yaw += ky; ph.pitch = U.clamp(ph.pitch + kp, -1.5, 1.5);
    te.set(ph.pitch, ph.yaw, 0, 'YXZ'); PHQ.setFromEuler(te); cam.quaternion.copy(ph.base).multiply(PHQ);
    // flytta
    var mz = (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0) - ph.joy.y, mx = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0) + ph.joy.x;
    var my = (k.KeyR || k.KeyE || k.Space ? 1 : 0) - (k.KeyF || k.KeyQ || k.KeyC ? 1 : 0) + ph.ud;
    if (mx || my || mz) {
      var sp = (ph.walkScale ? 2.4 : 36) * ph.speed * (k.ShiftLeft || k.ShiftRight ? 4 : 1) * dt;
      FWD.set(0, 0, -1).applyQuaternion(cam.quaternion); RIGHT.set(1, 0, 0).applyQuaternion(cam.quaternion); UPV.set(0, 1, 0).applyQuaternion(ph.base);
      ph.pos.addScaledVector(FWD, mz * sp).addScaledVector(RIGHT, mx * sp).addScaledVector(UPV, my * sp);
    }
    cam.position.copy(ph.pos);
    if (Math.abs(cam.fov - ph.fov) > 1e-3) { cam.fov = ph.fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(true);
    p.exposure = ph.exposure; p.vignette = ph.vignette;
    var t = ph.filter.tint || [1, 1, 1], st = ph.snap ? ph.snap.tint : [1, 1, 1];
    p.tint[0] = st[0] * t[0]; p.tint[1] = st[1] * t[1]; p.tint[2] = st[2] * t[2];
    // spara bild: rendera en bildruta i full upplösning och läs ritytan direkt efter att core ritat klart
    if (ph.capture === 1) {
      ph.capture = 2; R.override = HR.isTouch ? Math.max(1, Math.min(2, window.devicePixelRatio || 1) / 1.5) : 1; applyScale();
      Promise.resolve().then(grabFrame);
    } else if (ph.capture === 3) { ph.capture = 0; R.override = 0; applyScale(); }
    if (ph.flash > 0) { ph.flash = Math.max(0, ph.flash - dt * 3); if (ph.ui) ph.ui.style.setProperty('--settings-flash', ph.flash.toFixed(2)); }
  }
  function savePhoto() { if (ph.on && !ph.capture) ph.capture = 1; }
  function stamp() {
    var d = new Date(), z = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + '-' + z(d.getHours()) + z(d.getMinutes()) + z(d.getSeconds());
  }
  function filterPixels(px, f) {
    var sep = f.sepia, sat = f.sat, con = f.con, n = px.length, i, r, g, b, r2, g2, b2;
    var a = sep != null ? 1 - sep : 0;
    for (i = 0; i < n; i += 4) {
      r = px[i] / 255; g = px[i + 1] / 255; b = px[i + 2] / 255;
      if (sep != null) {
        r2 = (0.393 + 0.607 * a) * r + (0.769 - 0.769 * a) * g + (0.189 - 0.189 * a) * b;
        g2 = (0.349 - 0.349 * a) * r + (0.686 + 0.314 * a) * g + (0.168 - 0.168 * a) * b;
        b2 = (0.272 - 0.272 * a) * r + (0.534 - 0.534 * a) * g + (0.131 + 0.869 * a) * b;
        r = Math.min(1, r2); g = Math.min(1, g2); b = Math.min(1, b2);
      }
      if (sat != null) {
        r2 = (0.213 + 0.787 * sat) * r + (0.715 - 0.715 * sat) * g + (0.072 - 0.072 * sat) * b;
        g2 = (0.213 - 0.213 * sat) * r + (0.715 + 0.285 * sat) * g + (0.072 - 0.072 * sat) * b;
        b2 = (0.213 - 0.213 * sat) * r + (0.715 - 0.715 * sat) * g + (0.072 + 0.928 * sat) * b;
        r = U.clamp(r2, 0, 1); g = U.clamp(g2, 0, 1); b = U.clamp(b2, 0, 1);
      }
      if (con != null) { r = (r - 0.5) * con + 0.5; g = (g - 0.5) * con + 0.5; b = (b - 0.5) * con + 0.5; }
      px[i] = r * 255; px[i + 1] = g * 255; px[i + 2] = b * 255;   // Uint8ClampedArray klämmer själv
    }
  }
  function grabFrame() {
    ph.capture = 3;
    try {
      var src = HR.canvas, w = src.width, h = src.height, c = document.createElement('canvas'); c.width = w; c.height = h;
      var x = c.getContext('2d'); x.drawImage(src, 0, 0);
      var id = x.getImageData(0, 0, w, h), px = id.data, f = ph.filter;
      if (f.sepia != null || f.sat != null || f.con != null) { filterPixels(px, f); x.putImageData(id, 0, 0); }
      var sum = 0, sum2 = 0, n = 0, step = Math.max(4, (Math.floor(px.length / 4 / 4000)) * 4);
      for (var i = 0; i < px.length; i += step) { var l = (px[i] + px[i + 1] + px[i + 2]) / 3; sum += l; sum2 += l * l; n++; }
      var mean = sum / n, sd = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
      var name = 'hyperrealm-' + stamp() + '.png';
      PH.lastShot = { w: w, h: h, mean: Math.round(mean * 10) / 10, sd: Math.round(sd * 10) / 10, name: name, filter: f.id, bytes: 0 };
      var done = function (blob) {
        if (!blob) return;
        PH.lastShot.bytes = blob.size;
        var url = URL.createObjectURL(blob), a = el('a', { href: url, download: name, style: { display: 'none' } });
        document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(url); if (a.parentNode) a.parentNode.removeChild(a); }, 5000);
      };
      if (c.toBlob) c.toBlob(done, 'image/png');
      else { var du = c.toDataURL('image/png'), bin = atob(du.split(',')[1]), arr = new Uint8Array(bin.length); for (var j = 0; j < bin.length; j++) arr[j] = bin.charCodeAt(j); done(new Blob([arr], { type: 'image/png' })); }
      ph.flash = 1;
      HR.ui.toast('Bilden sparas: ' + name + ' (' + w + '×' + h + ')', 'ok');
      if (HR.audio && HR.audio.blip) HR.audio.blip('click');
    } catch (err) { HR.fail('settings:photo', err); HR.ui.toast('Bilden kunde inte sparas i den här webbläsaren.', 'warn'); }
  }

  // ---- fotolägets reglage
  function buildPhotoUi() {
    if (ph.ui) return;
    var pad = el('div', { class: 'settings-ph-pad', help: 'Dra för att titta runt. Vänster tumme (på pekskärm) eller WASD flyttar kameran.' });
    var joyEl = el('div', { class: 'settings-ph-joy hide' }, [el('i')]);
    var ctl = el('div', { class: 'settings-ph-ctl' });
    function sl(key, label, min, max, step, fmt, help) {
      var val = el('b', { class: 'mono' }), inp = el('input', { type: 'range', min: min, max: max, step: step, 'aria-label': label });
      var row = HR.ui.help(el('label', { class: 'settings-ph-sl' }, [el('span', null, [label, val]), inp]), help);
      function show() { val.textContent = fmt(+inp.value); }
      inp.addEventListener('input', function () { setPh(key, +inp.value); show(); });
      ph.ctl[key] = { inp: inp, show: show }; ctl.appendChild(row);
    }
    sl('fov', 'Synfält', 20, 110, 1, function (v) { return Math.round(v) + '°'; }, 'Zoomar: litet synfält = teleobjektiv, stort = vidvinkel. Mushjulet gör samma sak.');
    sl('exposure', 'Exponering', 0.3, 3, 0.05, function (v) { return v.toFixed(2).replace('.', ','); }, 'Gör bilden ljusare eller mörkare.');
    sl('vignette', 'Vinjett', 0, 1.4, 0.05, function (v) { return Math.round(v / 1.4 * 100) + ' %'; }, 'Mörkar ner hörnen så att blicken dras mot mitten.');
    sl('speed', 'Kamerafart', -2, 2, 0.1, function (v) { return '×' + Math.pow(2, v).toFixed(2).replace('.', ','); }, 'Hur fort kameran flyttar sig. Håll Shift för fyra gånger fortare.');
    var chips = el('div', { class: 'settings-ph-chips', role: 'group', 'aria-label': 'Filter' });
    FILTERS.forEach(function (f) {
      var b = el('button', { type: 'button', class: 'settings-chip', text: f.name, 'aria-pressed': 'false', help: 'Filter: ' + f.name + '. Syns direkt och följer med i den sparade bilden.' });
      b.addEventListener('click', function () { ph.filter = f; HR.canvas.style.filter = cssFilter(f) ? cssFilter(f) : (ph.snap ? ph.snap.css : ''); syncPhotoUi(); });
      b._f = f; chips.appendChild(b);
    });
    ctl.appendChild(chips);
    function btn(text, cls, help, fn) { var b = el('button', { type: 'button', class: 'btn ' + cls, text: text, help: help }); b.addEventListener('click', fn); return b; }
    var bMore = btn('Reglage', 'settings-ph-more', 'Visar eller döljer reglagen för synfält, ljus och filter.', function () { ph.ui.classList.toggle('mini'); });
    var row = el('div', { class: 'settings-ph-row' }, [
      bMore,
      btn('Dölj', '', 'Döljer alla reglage så att du ser bilden ren. Tryck på den lilla knappen i hörnet (eller H) för att få tillbaka dem.', function () { ph.ui.classList.add('bare'); }),
      btn('Spara bild', 'pri', 'Sparar det du ser som en PNG-bild, utan knappar och text.', savePhoto),
      btn('Avsluta', '', 'Lämnar fotoläget och fortsätter spelet precis där du var. (Esc eller P)', exitPhoto)
    ]);
    var bar = el('div', { class: 'settings-ph-bar' }, [ctl, row]);
    var show = el('button', { type: 'button', class: 'settings-ph-show', 'aria-label': 'Visa reglage', help: 'Tar tillbaka fotolägets reglage.', html: ICON.cam });
    show.addEventListener('click', function () { ph.ui.classList.remove('bare'); });
    var hint = el('div', { class: 'settings-ph-hint', text: HR.isTouch ? 'FOTOLÄGE · dra för att titta · vänster tumme flyttar · ▲▼ upp och ner' : 'FOTOLÄGE · dra med musen för att titta · WASD flyttar · R/F upp och ner · Shift fortare · hjulet zoomar · H döljer' });
    var up = el('button', { type: 'button', text: '▲', 'aria-label': 'Kameran uppåt', help: 'Håll in för att flytta kameran uppåt.' });
    var dn = el('button', { type: 'button', text: '▼', 'aria-label': 'Kameran nedåt', help: 'Håll in för att flytta kameran nedåt.' });
    function hold(b, v) {
      b.addEventListener('pointerdown', function (e) { e.preventDefault(); ph.ud = v; b.classList.add('on'); try { b.setPointerCapture(e.pointerId); } catch (x) { /* ignorera */ } });
      var off = function () { ph.ud = 0; b.classList.remove('on'); };
      b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
    }
    hold(up, 1); hold(dn, -1);
    var ud = el('div', { class: 'settings-ph-ud' }, [up, dn]);
    var flash = el('div', { class: 'settings-ph-flash' });
    ph.ui = el('div', { class: 'settings-ph hide', role: 'dialog', 'aria-label': 'Fotoläge' }, [pad, joyEl, flash, hint, ud, bar, show]);
    document.body.appendChild(ph.ui);
    // pekare: vänster tumme = flytta, annars titta
    pad.addEventListener('pointerdown', function (e) {
      try { pad.setPointerCapture(e.pointerId); } catch (x) { /* ignorera */ }
      var v = HR.view || { w: window.innerWidth, h: window.innerHeight };
      if (e.pointerType === 'touch' && ph.joy.id === null && e.clientX < v.w * 0.42 && e.clientY > v.h * 0.45) {
        ph.joy.id = e.pointerId; ph.joy.ox = e.clientX; ph.joy.oy = e.clientY; ph.joy.x = ph.joy.y = 0;
        joyEl.style.left = e.clientX + 'px'; joyEl.style.top = e.clientY + 'px'; joyEl.classList.remove('hide'); joyEl.firstChild.style.transform = '';
      } else if (ph.lookPtr === null) { ph.lookPtr = { id: e.pointerId, x: e.clientX, y: e.clientY }; pad.classList.add('drag'); }
    });
    pad.addEventListener('pointermove', function (e) {
      if (ph.joy.id === e.pointerId) {
        var dx = e.clientX - ph.joy.ox, dy = e.clientY - ph.joy.oy, m = Math.hypot(dx, dy), Rr = 52; if (m > Rr) { dx *= Rr / m; dy *= Rr / m; }
        ph.joy.x = dx / Rr; ph.joy.y = dy / Rr; joyEl.firstChild.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      } else if (ph.lookPtr && ph.lookPtr.id === e.pointerId) {
        var kk = e.pointerType === 'touch' ? 1.5 : 1;
        ph.look.x += (e.clientX - ph.lookPtr.x) * kk; ph.look.y += (e.clientY - ph.lookPtr.y) * kk; ph.lookPtr.x = e.clientX; ph.lookPtr.y = e.clientY;
      }
    });
    function pup(e) {
      if (ph.joy.id === e.pointerId) { ph.joy.id = null; ph.joy.x = ph.joy.y = 0; joyEl.classList.add('hide'); }
      if (ph.lookPtr && ph.lookPtr.id === e.pointerId) { ph.lookPtr = null; pad.classList.remove('drag'); }
    }
    pad.addEventListener('pointerup', pup); pad.addEventListener('pointercancel', pup);
    pad.addEventListener('wheel', function (e) { e.preventDefault(); setPh('fov', ph.fov * Math.pow(1.0012, e.deltaY)); syncPhotoUi(); }, { passive: false });
    pad.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }
  function setPh(key, v) {
    if (key === 'fov') ph.fov = U.clamp(v, 20, 110);
    else if (key === 'exposure') ph.exposure = U.clamp(v, 0.3, 3);
    else if (key === 'vignette') ph.vignette = U.clamp(v, 0, 1.4);
    else if (key === 'speed') ph.speed = Math.pow(2, U.clamp(v, -2, 2));
  }
  function syncPhotoUi() {
    if (!ph.ui) return;
    var vals = { fov: ph.fov, exposure: ph.exposure, vignette: ph.vignette, speed: Math.log(ph.speed) / Math.LN2 };
    for (var k in ph.ctl) { ph.ctl[k].inp.value = vals[k]; ph.ctl[k].show(); }
    Array.prototype.forEach.call(ph.ui.querySelectorAll('.settings-chip'), function (b) { b.setAttribute('aria-pressed', b._f === ph.filter ? 'true' : 'false'); });
  }

  // ======================================================================= meny
  var ICON = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
    cam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3.2L9 5.5h6L16.8 8H20v11H4z"/><circle cx="12" cy="13.2" r="3.6"/></svg>',
    gfx: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="11" rx="1.5"/><path d="M9 20h6M12 16v4M7 12.5l3-3 2.5 2.5 2-2 2.5 2.5"/></svg>',
    ctl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2.2"/><circle cx="10" cy="17" r="2.2"/></svg>',
    snd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18 6.5a7.8 7.8 0 0 1 0 11"/></svg>',
    help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="2.5" y="7" width="19" height="10" rx="2"/><path d="M6 10.5h1M9.5 10.5h1M13 10.5h1M16.5 10.5h1M7 14h10"/></svg>',
    burger: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h14"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 6l-6 6 6 6"/></svg>'
  };
  var M = { open: false, page: 'home', ov: null, body: null, title: null, back: null, burger: null, extra: [], live: null, liveT: 0 };
  HR.menu = {
    add: function (o) {
      if (!o || !o.id) return null;
      HR.menu.remove(o.id);
      var e = { id: String(o.id), label: String(o.label || o.id), icon: o.icon || '•', help: o.help || null, sub: o.sub || null, onClick: o.onClick };
      M.extra.push(e); if (M.open && M.page === 'home') showPage('home');
      return e;
    },
    remove: function (id) { for (var i = M.extra.length - 1; i >= 0; i--) if (M.extra[i].id === id) M.extra.splice(i, 1); if (M.open && M.page === 'home') showPage('home'); },
    open: function (page) { openMenu(page); },
    close: function () { closeMenu(); },
    toggle: function () { if (M.open) closeMenu(); else openMenu(); },
    isOpen: function () { return M.open; },
    list: function () { return M.extra.slice(); }
  };
  HR.settings = {
    get: function (k) { return k in S ? S[k] : undefined; },
    set: function (k, v) { return setSetting(k, v); },
    all: function () { return JSON.parse(JSON.stringify(S)); },
    defaults: JSON.parse(JSON.stringify(DEF)),
    baseFov: function () { return U.clamp(baseFov() + S.fovAdd, 40, 110); },
    pause: function (r) { pause(r || 'extern'); },
    resume: function (r) { resume(r || 'extern'); },
    paused: function () { return paused; },
    audioOutputs: function () { return masters.map(function (m) { return { state: m.context.state, gain: +m.gain.value.toFixed(3) }; }); }
  };
  HR.state.paused = false;

  function buildMenu() {
    if (M.ov) return;
    M.title = el('h2', { text: 'Paus' });
    M.back = el('button', { type: 'button', class: 'xbtn settings-back hide', 'aria-label': 'Tillbaka', html: ICON.back, help: 'Tillbaka till menyns första sida.' });
    M.back.addEventListener('click', function () { showPage('home'); });
    var x = el('button', { type: 'button', class: 'xbtn', 'aria-label': 'Stäng menyn', text: '×', help: 'Stänger menyn och fortsätter spelet.' });
    x.addEventListener('click', function () { closeMenu(); });
    M.body = el('div', { class: 'settings-body' });
    var card = el('div', { class: 'settings-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Meny' }, [el('div', { class: 'settings-head' }, [M.back, M.title, x]), M.body]);
    M.ov = el('div', { class: 'settings-ov hide' }, [card]);
    M.ov.addEventListener('click', function (e) { if (e.target === M.ov) closeMenu(); });
    document.body.appendChild(M.ov);
  }
  function openMenu(page) {
    if (!HR.state.started || ph.on) return;
    buildMenu();
    if (!M.open) {
      M.open = true; HR.ui.closePanels(); pause('menu');
      M.ov.classList.remove('hide'); document.body.classList.add('settings-menu');
      if (HR.audio && HR.audio.blip) { try { HR.audio.blip('open'); } catch (e) { /* ignorera */ } }
    }
    showPage(page || 'home');
  }
  function closeMenu() {
    if (!M.open) return;
    M.open = false; M.live = null;
    M.ov.classList.add('hide'); document.body.classList.remove('settings-menu');
    if (document.activeElement && M.ov.contains(document.activeElement)) document.activeElement.blur();
    resume('menu');
    if (HR.audio && HR.audio.blip) { try { HR.audio.blip('close'); } catch (e) { /* ignorera */ } }
  }
  var TITLES = { home: 'Paus', graphics: 'Grafik', controls: 'Styrning och vy', sound: 'Ljud', help: 'Hjälp: kontroller' };
  function showPage(page) {
    if (!TITLES[page]) page = 'home';
    M.page = page; M.live = null; M.body.innerHTML = ''; M.body.scrollTop = 0;
    M.title.textContent = TITLES[page]; M.back.classList.toggle('hide', page === 'home');
    try { PAGES[page](M.body); } catch (err) { HR.fail('settings:page:' + page, err); }
    var f = M.body.querySelector('button'); if (f && !HR.isTouch) f.focus({ preventScroll: true });
  }
  function item(icon, label, sub, help, fn, cls) {
    var b = el('button', { type: 'button', class: 'settings-item' + (cls ? ' ' + cls : ''), help: help },
      [el('span', { class: 'ico', html: icon }), el('span', { class: 'txt' }, [label, sub ? el('small', { text: sub }) : null])]);
    b.addEventListener('click', function () { if (document.body.classList.contains('helpmode')) return; try { fn(); } catch (err) { HR.fail('settings:item', err); } });
    return b;
  }
  function sec(text) { return el('div', { class: 'settings-sec', text: text }); }
  function slider(key, label, min, max, step, fmt, help) {
    var val = el('b', { class: 'settings-val mono' }), inp = el('input', { type: 'range', min: min, max: max, step: step, 'aria-label': label });
    inp.value = S[key];
    function show() { val.textContent = fmt(+inp.value); }
    inp.addEventListener('input', function () { setSetting(key, +inp.value); show(); });
    show();
    return HR.ui.help(el('label', { class: 'settings-row settings-slider' }, [el('span', { class: 'settings-lbl' }, [el('span', { text: label }), val]), inp]), help);
  }
  function toggle(key, label, sub, help, get, set) {
    get = get || function () { return S[key]; }; set = set || function (v) { setSetting(key, v); };
    var sw = el('button', { type: 'button', class: 'settings-sw', role: 'switch', 'aria-label': label });
    function show() { sw.setAttribute('aria-checked', get() ? 'true' : 'false'); }
    sw.addEventListener('click', function () { if (document.body.classList.contains('helpmode')) return; set(!get()); show(); });
    show();
    return HR.ui.help(el('div', { class: 'settings-row' }, [el('span', { class: 'settings-tl' }, [label, sub ? el('small', { text: sub }) : null]), sw]), help);
  }
  function pct(v) { return Math.round(v * 100) + ' %'; }

  var PAGES = {
    home: function (b) {
      var g = el('div', { class: 'settings-grid' });
      g.appendChild(item(ICON.play, 'Fortsätt', null, 'Stänger menyn och fortsätter spelet.', closeMenu, 'pri'));
      g.appendChild(item(ICON.cam, 'Fotoläge', 'Fri kamera, filter, spara bild', 'Fryser spelet, döljer all text och låter dig flyga runt med kameran och spara en bild.', function () { if (HR.xr && HR.xr.active && HR.xr.active()) { if (HR.ui && HR.ui.toast) HR.ui.toast('Fotoläget fungerar inte i VR.'); return; } enterPhoto(); }));
      M.extra.forEach(function (e) {
        var ic = /^\s*</.test(e.icon) ? e.icon : el('span', { text: e.icon }).outerHTML;
        g.appendChild(item(ic, e.label, e.sub, e.help || ('Öppnar ' + e.label.toLowerCase() + '.'), function () {
          closeMenu(); if (typeof e.onClick === 'function') { try { e.onClick(); } catch (err) { HR.fail('menu:' + e.id, err); } }
        }));
      });
      g.appendChild(item(ICON.gfx, 'Grafik', qualityLine(), 'Kvalitetsnivå: Låg, Medel, Hög eller Auto som anpassar sig efter din enhet.', function () { showPage('graphics'); }));
      g.appendChild(item(ICON.ctl, 'Styrning och vy', 'Synfält, känslighet, text', 'Synfält, hur känslig vridningen är, invertera upp/ner, gungande gång, skakningar och textstorlek.', function () { showPage('controls'); }));
      g.appendChild(item(ICON.snd, 'Ljud', 'Volym', 'Huvudvolym, musik och effekter.', function () { showPage('sound'); }));
      g.appendChild(item(ICON.help, 'Hjälp: kontroller', null, 'Alla knappar och tangenter för att flyga och gå, på dator och pekskärm.', function () { showPage('help'); }));
      b.appendChild(g);
      b.appendChild(el('p', { class: 'settings-note', text: 'Spelet står still medan menyn är öppen.' + (HR.isTouch ? '' : ' Esc eller M öppnar och stänger menyn, P öppnar fotoläget.') }));
    },
    graphics: function (b) {
      var seg = el('div', { class: 'settings-seg', role: 'group', 'aria-label': 'Kvalitet' });
      [['auto', 'Auto', 'Mäter bildfrekvensen och väljer nivå själv, i början och på varje ny plats.'], ['low', 'Låg', 'Lägre upplösning, mjukare glöd och färre partiklar. Snabbast.'],
        ['medium', 'Medel', 'Mellanläge: 80 % upplösning.'], ['high', 'Hög', 'Full upplösning, all glöd och alla partiklar.']].forEach(function (o) {
        var btn = el('button', { type: 'button', text: o[1], help: o[2], 'aria-pressed': S.quality === o[0] ? 'true' : 'false' });
        btn.addEventListener('click', function () {
          if (document.body.classList.contains('helpmode')) return;
          setSetting('quality', o[0]);
          Array.prototype.forEach.call(seg.children, function (c) { c.setAttribute('aria-pressed', c === btn ? 'true' : 'false'); });
          upd();
        });
        seg.appendChild(btn);
      });
      b.appendChild(sec('Kvalitet')); b.appendChild(seg);
      var info = el('div', { class: 'settings-info', 'aria-live': 'polite' });
      b.appendChild(info);
      b.appendChild(el('p', { class: 'settings-note', text: 'Auto mäter hur lång tid varje bild tar de första sekunderna och varje gång du kommer till en ny plats, och sänker eller höjer nivån så att spelet flyter. Moduler som bygger figurer och partiklar läser samma nivå.' }));
      function upd() {
        var c = HR.canvas, t = TIERS[Q.tier];
        info.textContent = 'Nu: ' + t.name + (Q.auto ? ' (auto)' : '') + ' · upplösning ' + pct(Q.effectiveScale || Q.renderScale) + (c ? ' (' + c.width + '×' + c.height + ' px)' : '') +
          ' · glöd ' + (Q.bloomDiv > 2 ? 'mjuk' : 'skarp') + ' · ' + (Q.fps ? Q.fps + ' bilder/s' : 'mäter …') + (Q.auto && MS.on ? ' · mäter' : '');
      }
      upd(); M.live = upd;
    },
    controls: function (b) {
      b.appendChild(sec('Vy'));
      b.appendChild(slider('fovAdd', 'Synfält', -15, 25, 1, function (v) { return Math.round(U.clamp(baseFov() + v, 40, 110)) + '° (' + (v > 0 ? '+' : '') + Math.round(v) + ')'; },
        'Hur mycket du ser åt sidorna. Större synfält känns snabbare men gör saker mindre.'));
      b.appendChild(toggle('headBob', 'Gungande gång', 'Kameran gungar lite när du går', 'Slå av om gungningen när du går gör dig åksjuk.'));
      b.appendChild(toggle('shake', 'Skakningar', 'Skärmen skakar vid smällar och boost', 'Slå av för att aldrig skaka skärmen.'));
      b.appendChild(toggle('reduceMotion', 'Minska rörelse', 'Inga zoomstötar, strimmor eller gungningar', 'Lugnar ner kamerans rörelser: inga FOV-stötar vid boost och hopp, ingen gungning. Bra om du lätt blir åksjuk.'));
      b.appendChild(sec('Styrning'));
      b.appendChild(slider('sens', 'Känslighet', 0.3, 2.5, 0.05, function (v) { return '×' + v.toFixed(2).replace('.', ','); },
        'Hur mycket skeppet eller blicken vrids när du drar med musen eller fingret.'));
      b.appendChild(toggle('invertY', 'Invertera upp och ner', 'Dra uppåt för att titta nedåt', 'Byter håll på upp och ner när du drar för att titta, som en flygsimulator.'));
      b.appendChild(sec('Text'));
      var sample = el('div', { class: 'settings-sample' }, [el('b', { text: 'ADA' }), el('span', { text: 'Så här stor blir texten i min pratbubbla.' })]);
      function sz() { sample.lastChild.style.fontSize = (14.5 * S.textSize).toFixed(1) + 'px'; }
      var ts = slider('textSize', 'Textstorlek', 0.85, 1.5, 0.05, function (v) { return pct(v); }, 'Storleken på texten i ADA:s pratbubbla.');
      ts.querySelector('input').addEventListener('input', sz);
      b.appendChild(ts); b.appendChild(sample); sz();
      var reset = el('button', { type: 'button', class: 'btn sm settings-reset', text: 'Återställ standard', help: 'Sätter tillbaka synfält, känslighet, gungning, skakningar, rörelse och textstorlek.' });
      reset.addEventListener('click', function () { ['fovAdd', 'sens', 'invertY', 'headBob', 'shake', 'reduceMotion', 'textSize'].forEach(function (k) { setSetting(k, DEF[k]); }); showPage('controls'); });
      b.appendChild(el('div', { class: 'row', style: { marginTop: '14px' } }, [reset]));
    },
    sound: function (b) {
      var api = audioApi();
      b.appendChild(sec('Volym'));
      if (HR.audio && HR.audio.setMuted) b.appendChild(toggle(null, 'Ljud på', null, 'Slår på eller av allt ljud.', function () { return !HR.audio.muted(); }, function (v) { HR.audio.setMuted(!v); }));
      b.appendChild(slider('volMaster', 'Huvudvolym', 0, 1, 0.01, pct, 'Styr allt ljud i spelet.'));
      var mu = slider('volMusic', 'Musik och miljöljud', 0, 1, 0.01, pct, 'Musiken och ljuden omkring dig på platser du går runt på (regn, sorl, maskiner).');
      var fx = slider('volEffects', 'Effekter', 0, 1, 0.01, pct, 'Fotsteg, verktyg, knappar och smällar.');
      if (!api) {
        [mu, fx].forEach(function (r) { r.classList.add('off'); r.querySelector('input').disabled = true; });
        b.appendChild(mu); b.appendChild(fx);
        b.appendChild(el('p', { class: 'settings-note', text: 'Musik och effekter går ännu inte att ställa var för sig. Huvudvolymen styr allt.' }));
      } else {
        b.appendChild(mu); b.appendChild(fx);
        b.appendChild(el('p', { class: 'settings-note', text: 'Rymdens brus, motorn och mottagaren följer huvudvolymen.' }));
      }
    },
    help: function (b) {
      var touch = !!HR.isTouch;
      var tabs = el('div', { class: 'settings-seg two', role: 'group', 'aria-label': 'Enhet' });
      var host = el('div');
      function tab(label, isTouch) {
        var t = el('button', { type: 'button', text: label, 'aria-pressed': isTouch === touch ? 'true' : 'false', help: 'Visar kontrollerna för ' + label.toLowerCase() + '.' });
        t.addEventListener('click', function () { Array.prototype.forEach.call(tabs.children, function (c) { c.setAttribute('aria-pressed', c === t ? 'true' : 'false'); }); render(isTouch); });
        tabs.appendChild(t);
      }
      tab('Pekskärm', true); tab('Dator', false);
      b.appendChild(tabs); b.appendChild(host);
      function keys(title, rows) {
        var g = el('div', { class: 'settings-keys' });
        rows.forEach(function (r) { g.appendChild(el('b', { text: r[0] })); g.appendChild(el('span', { text: r[1] })); });
        return el('div', { class: 'settings-kcol' }, [sec(title), g]);
      }
      function render(isTouch) {
        host.innerHTML = '';
        var cols = el('div', { class: 'settings-cols' });
        if (isTouch) {
          cols.appendChild(keys('Flyga', [['Vänster tumme', 'dra för att flyga framåt, bakåt och åt sidan'], ['Dra i rymden', 'vrid skeppet'], ['BOOST', 'håll in: fyrdubbel fart'], ['BROMS', 'håll in: stanna'],
            ['Tryck på objekt', 'markera det; flyg dit från kortet'], ['Knapp i mitten', 't.ex. Landa, Res dig ur stolen'], ['Knapparna uppe', 'radio, tid, hyper, bygg, logg …'], ['☰', 'meny, paus och fotoläge']]));
          cols.appendChild(keys('Gå', [['Vänster tumme', 'gå'], ['Dra med andra fingret', 'titta runt'], ['SPRING', 'håll in: spring'], ['HOPPA', 'hoppa (i tyngdlöshet: uppåt)'],
            ['Knapp i mitten', 'använd det du tittar på'], ['ANVÄND', 'använd verktyget i handen'], ['Verktygsrutorna', 'byt verktyg']]));
          cols.appendChild(keys('Fotoläge', [['Dra', 'titta'], ['Vänster tumme', 'flytta kameran'], ['▲ ▼', 'upp och ner'], ['Spara bild', 'laddar ner en PNG']]));
        } else {
          cols.appendChild(keys('Flyga', [['W A S D', 'fram, bak och i sidled'], ['R / F', 'upp och ner'], ['Q / Z', 'rolla'], ['E / G / V', 'knapparna mitt på skärmen'], ['Rör musen', 'titta och sikta (Esc/Tab släpper)'],
            ['Shift', 'boost'], ['Mellanslag', 'broms'], ['Klick på objekt', 'markera det och flyg dit'], ['E / Enter, G', 'första och andra knappen i mitten'], ['Esc', 'stäng paneler, avbryt autopilot']]));
          cols.appendChild(keys('Gå', [['W A S D', 'gå (pilarna också)'], ['Rör musen', 'titta och sikta (Esc/Tab släpper)'], ['Shift', 'spring'], ['Mellanslag', 'hoppa'], ['R / F', 'upp och ner i tyngdlöshet'],
            ['E / Enter', 'använd det du tittar på'], ['F / vänsterklick', 'använd verktyget i handen'], ['1–6', 'byt verktyg']]));
          cols.appendChild(keys('Meny och foto', [['Esc / M', 'öppna och stäng menyn (paus)'], ['P', 'fotoläge'], ['I fotoläget', 'WASD, R/F, dra, Shift, hjulet zoomar, H döljer reglagen']]));
        }
        host.appendChild(cols);
      }
      render(touch);
    }
  };
  function qualityLine() { return TIERS[Q.tier].name + (Q.auto ? ' (auto)' : ''); }

  // ---- menyknappens plats: högerkanten under dockan, förbi andra modulers rutor som ligger där
  var OBST = ['.combat-hud', '.tools-strip', '.tools-read', '.tools-duel', '.jobs-chip', '.travel-chip'];
  function visibleRect(e) {
    var r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return null;
    var cs = window.getComputedStyle(e); if (cs.visibility === 'hidden' || +cs.opacity < 0.05) return null;
    return r;
  }
  function layoutBurger() {
    var b = M.burger; if (!b || !document.body.classList.contains('settings-on') ) return;
    var me = b.getBoundingClientRect(); if (me.width < 2) return;
    var x0 = me.left - 4, x1 = me.right + 4, size = me.height || 42, top = 0, i, r;
    var d = document.getElementById('dock'), st = document.getElementById('status');
    r = d && visibleRect(d); if (r) top = Math.max(top, r.bottom);
    r = st && visibleRect(st); if (r && r.right > x0) top = Math.max(top, r.bottom);
    top += 8;
    var rects = [];
    OBST.forEach(function (q) { Array.prototype.forEach.call(document.querySelectorAll(q), function (e) { var rr = visibleRect(e); if (rr) rects.push(rr); }); });
    for (var it = 0; it < 6; it++) {
      var moved = false;
      for (i = 0; i < rects.length; i++) { r = rects[i]; if (r.right > x0 && r.left < x1 && r.bottom > top - 4 && r.top < top + size + 4) { top = r.bottom + 8; moved = true; } }
      if (!moved) break;
    }
    var H = window.innerHeight || 600; if (top > H * 0.62) top = Math.max(8, Math.min(H * 0.62, top));
    top = Math.round(top);
    if (b._top !== top) { b._top = top; b.style.top = top + 'px'; }
  }

  // ======================================================================= tangenter
  function stop(e) { e.preventDefault(); e.stopImmediatePropagation(); }
  window.addEventListener('keydown', function (e) {
    if (!HR.state.started) return;
    var code = e.code, t = e.target, typing = t && /INPUT|TEXTAREA|SELECT/.test(t.tagName) && t.type !== 'range' && t.type !== 'checkbox';
    if (ph.on) {
      if (code === 'Escape' || (code === 'KeyP' && !e.repeat)) { stop(e); exitPhoto(); return; }
      if (code === 'KeyH' && !e.repeat) { stop(e); if (ph.ui) ph.ui.classList.toggle('bare'); return; }
      if (typing) return;
      ph.keys[code] = true; stop(e); return;
    }
    if (M.open) {
      if (code === 'Escape') { stop(e); if (M.page !== 'home') showPage('home'); else closeMenu(); return; }
      if (code === 'KeyM' && !typing) { stop(e); closeMenu(); return; }
      if (code === 'KeyP' && !typing) { stop(e); enterPhoto(); return; }
      if (code !== 'Tab') e.stopImmediatePropagation();
      return;
    }
    if (typing || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    var bc = document.body.classList;
    var busy = HR.state.modal || bc.contains('panel-open') || bc.contains('helpmode') || bc.contains('talking') || (HR.dialog && HR.dialog.isOpen && HR.dialog.isOpen());
    if (code === 'Escape' && !busy && !HR.autopilot) { stop(e); openMenu(); }
    else if (code === 'KeyM' && !HR.state.modal && !(HR.dialog && HR.dialog.isOpen && HR.dialog.isOpen())) { stop(e); openMenu(); }
    else if (code === 'KeyP' && !busy && HR.state.control) { stop(e); enterPhoto(); }
  }, true);
  window.addEventListener('keyup', function (e) { if (ph.keys[e.code]) ph.keys[e.code] = false; }, true);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && HR.state.started && !M.open && !ph.on && !HR.state.modal) openMenu();
  });

  // ======================================================================= stil
  var CSS = [
    '.settings-burger{position:fixed;z-index:7;transition:top .2s;right:calc(10px + var(--sar));top:calc(62px + var(--sat));width:42px;height:42px;padding:0;border-radius:10px;border:1px solid var(--line);background:var(--glass);color:var(--signal);display:none;align-items:center;justify-content:center;cursor:pointer;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}',
    '.settings-burger svg{width:22px;height:22px}',
    '.settings-burger:hover{border-color:rgba(255,179,71,.55)}',
    'body.settings-on .settings-burger{display:flex}',
    'body.panel-open .settings-burger,body.talking .settings-burger,body.settings-photo .settings-burger,body.settings-menu .settings-burger{display:none!important}',
    '@media (max-width:560px){.settings-burger{top:calc(120px + var(--sat))}}',
    '@media (max-width:560px) and (max-height:700px){.settings-burger{top:calc(112px + var(--sat))}}',
    '.settings-ov{position:fixed;inset:0;z-index:11;background:rgba(2,4,9,.6);display:flex;align-items:center;justify-content:center;padding:calc(12px + var(--sat)) calc(12px + var(--sar)) calc(12px + var(--sab)) calc(12px + var(--sal));-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}',
    '.settings-card{width:min(620px,100%);max-height:100%;display:flex;flex-direction:column;background:var(--glass-solid);border:1px solid var(--line);border-radius:14px;box-shadow:0 24px 70px rgba(0,0,0,.7);overflow:hidden}',
    '.settings-head{display:flex;align-items:center;gap:10px;padding:10px 12px 10px 16px;border-bottom:1px solid var(--line);flex:none}',
    '.settings-head h2{flex:1;margin:0;font:700 16px/1.2 var(--f-display);letter-spacing:.12em;text-transform:uppercase;color:var(--signal)}',
    '.settings-head .xbtn{width:40px;height:40px;font-size:18px}',
    '.settings-back{display:flex;align-items:center;justify-content:center;margin-left:-6px}.settings-back svg{width:20px;height:20px}',
    '.settings-body{overflow:auto;-webkit-overflow-scrolling:touch;padding:12px 16px 16px;touch-action:pan-y;overscroll-behavior:contain}',
    '.settings-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
    '@media (max-width:480px){.settings-grid{grid-template-columns:1fr}}',
    '.settings-item{display:flex;align-items:center;gap:12px;min-height:54px;padding:8px 12px;border-radius:10px;border:1px solid var(--line);background:rgba(255,255,255,.04);color:var(--text);font:600 14.5px/1.2 var(--f-display);letter-spacing:.04em;text-align:left;cursor:pointer}',
    '.settings-item:hover{border-color:rgba(255,179,71,.55);background:rgba(255,179,71,.07)}',
    '.settings-item .ico{width:26px;height:26px;flex:none;display:flex;align-items:center;justify-content:center;color:var(--signal);font-size:19px}',
    '.settings-item .ico svg{width:23px;height:23px}',
    '.settings-item .txt{min-width:0}',
    '.settings-item small{display:block;margin-top:3px;font:400 12px/1.3 var(--f-body);letter-spacing:0;color:var(--dim)}',
    '.settings-item.pri{border-color:var(--signal);background:rgba(255,179,71,.14)}',
    '.settings-sec{font:600 11px/1 var(--f-mono);letter-spacing:.14em;text-transform:uppercase;color:var(--cold);margin:14px 0 6px}',
    '.settings-body>.settings-sec:first-child{margin-top:2px}',
    '.settings-row{display:flex;align-items:center;justify-content:space-between;gap:14px;min-height:50px;padding:5px 0;border-bottom:1px solid rgba(160,190,230,.08)}',
    '.settings-tl{font-size:14.5px}.settings-tl small{display:block;font-size:12px;color:var(--dim);margin-top:1px}',
    '.settings-slider{flex-direction:column;align-items:stretch;gap:2px}',
    '.settings-slider.off{opacity:.45}',
    '.settings-lbl{display:flex;justify-content:space-between;gap:10px;font-size:14.5px}',
    '.settings-val{color:var(--signal);font-size:13px;font-weight:500}',
    '.settings-slider input{height:30px;margin:0}',
    '.settings-sw{width:54px;height:32px;flex:none;padding:0;border-radius:16px;border:1px solid var(--line);background:rgba(255,255,255,.08);position:relative;cursor:pointer}',
    '.settings-sw::after{content:"";position:absolute;left:4px;top:4px;width:22px;height:22px;border-radius:50%;background:var(--dim);transition:transform .15s}',
    '.settings-sw[aria-checked=true]{background:rgba(255,179,71,.3);border-color:var(--signal)}',
    '.settings-sw[aria-checked=true]::after{transform:translateX(22px);background:var(--signal)}',
    '.settings-seg{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}.settings-seg.two{grid-template-columns:1fr 1fr;margin-bottom:4px}',
    '.settings-seg button{min-height:44px;border-radius:10px;border:1px solid var(--line);background:rgba(255,255,255,.05);color:var(--text);font:600 13.5px/1 var(--f-display);letter-spacing:.05em;cursor:pointer}',
    '.settings-seg button[aria-pressed=true]{background:rgba(255,179,71,.2);border-color:var(--signal);color:#fff}',
    '.settings-info{margin-top:10px;font:500 12.5px/1.5 var(--f-mono);color:var(--text);background:rgba(127,214,255,.06);border:1px solid rgba(127,214,255,.25);border-radius:8px;padding:8px 10px}',
    '.settings-note{margin:10px 0 0;font-size:12.5px;color:var(--dim);line-height:1.45}',
    '.settings-sample{margin-top:8px;padding:8px 12px;border:1px solid rgba(255,179,71,.45);border-radius:12px 12px 12px 4px;background:var(--glass)}',
    '.settings-sample b{display:block;font:700 10px/1 var(--f-display);letter-spacing:.16em;color:var(--signal);margin-bottom:4px}.settings-sample span{line-height:1.42}',
    '.settings-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:0 22px}',
    '.settings-keys{display:grid;grid-template-columns:auto 1fr;gap:5px 12px;font-size:13.5px;line-height:1.4}',
    '.settings-keys b{font:600 12px/1.5 var(--f-mono);color:var(--signal);white-space:nowrap}',
    '@media (max-height:480px){.settings-item{min-height:46px;padding:6px 10px}.settings-head{padding:6px 10px 6px 14px}.settings-body{padding:10px 14px 12px}}',
    // fotoläge
    'body.settings-photo>*:not(#gl):not(.settings-ph){visibility:hidden!important;pointer-events:none!important}',
    '.settings-ph{position:fixed;inset:0;z-index:11}',
    '.settings-ph-pad{position:absolute;inset:0;touch-action:none;cursor:grab}.settings-ph-pad.drag{cursor:grabbing}',
    '.settings-ph-flash{position:absolute;inset:0;pointer-events:none;background:#fff;opacity:calc(var(--settings-flash,0) * .55)}',
    '.settings-ph-joy{position:absolute;width:124px;height:124px;margin:-62px 0 0 -62px;border-radius:50%;border:1.5px solid rgba(233,230,220,.35);background:rgba(10,14,24,.28);pointer-events:none}',
    '.settings-ph-joy i{position:absolute;left:50%;top:50%;width:52px;height:52px;margin:-26px 0 0 -26px;border-radius:50%;background:rgba(255,179,71,.55);border:1.5px solid rgba(255,255,255,.7)}',
    '.settings-ph-hint{position:absolute;top:calc(10px + var(--sat));left:50%;transform:translateX(-50%);max-width:calc(100% - 20px);padding:6px 11px;border-radius:8px;background:rgba(4,6,12,.55);font:500 11.5px/1.3 var(--f-mono);letter-spacing:.03em;color:rgba(233,230,220,.8);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}',
    '.settings-ph-ud{position:absolute;right:calc(12px + var(--sar));top:38%;transform:translateY(-50%);display:none;flex-direction:column;gap:12px}',
    'body.touch .settings-ph-ud{display:flex}',
    '.settings-ph-ud button{width:54px;height:54px;border-radius:50%;border:1.5px solid rgba(233,230,220,.45);background:rgba(10,14,24,.5);color:var(--text);font-size:18px;touch-action:none;cursor:pointer}',
    '.settings-ph-ud button.on{background:rgba(255,179,71,.7);color:#1a1206}',
    '.settings-ph-bar{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(10px + var(--sab));width:min(780px,calc(100% - 20px));padding:10px 12px;border-radius:14px;border:1px solid var(--line);background:var(--glass);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);box-shadow:0 12px 34px rgba(0,0,0,.5)}',
    '.settings-ph-ctl{display:grid;grid-template-columns:1fr 1fr;gap:2px 18px;margin-bottom:8px}',
    '.settings-ph.mini .settings-ph-ctl{display:none}',
    '.settings-ph-sl{display:flex;flex-direction:column;font-size:13px}.settings-ph-sl span{display:flex;justify-content:space-between;gap:8px}.settings-ph-sl b{color:var(--signal);font-weight:500;font-size:12px}',
    '.settings-ph-sl input{height:28px;margin:0}',
    '.settings-ph-chips{grid-column:1/-1;display:flex;gap:6px;overflow-x:auto;padding:4px 0 2px;scrollbar-width:none;touch-action:pan-x}.settings-ph-chips::-webkit-scrollbar{display:none}',
    '.settings-chip{flex:none;min-height:36px;padding:0 12px;border-radius:18px;border:1px solid var(--line);background:rgba(255,255,255,.05);color:var(--text);font:600 12.5px/1 var(--f-display);letter-spacing:.04em;cursor:pointer}',
    '.settings-chip[aria-pressed=true]{background:rgba(255,179,71,.22);border-color:var(--signal);color:#fff}',
    '.settings-ph-row{display:flex;gap:8px}.settings-ph-row .btn{flex:1 1 0;min-width:0;min-height:44px;padding:8px 4px;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.settings-ph-show{position:absolute;right:calc(12px + var(--sar));bottom:calc(12px + var(--sab));width:44px;height:44px;padding:9px;border-radius:50%;border:1px solid var(--line);background:rgba(10,14,24,.45);color:var(--text);opacity:.6;cursor:pointer}',
    '.settings-ph:not(.bare) .settings-ph-show{display:none}',
    '.settings-ph.bare .settings-ph-bar,.settings-ph.bare .settings-ph-hint,.settings-ph.bare .settings-ph-ud{display:none}',
    '@media (max-width:560px){.settings-ph-ctl{grid-template-columns:1fr}.settings-ph-row{gap:6px}.settings-ph-row .btn{font-size:12.5px;letter-spacing:.01em}}',
    '@media (max-height:480px){.settings-ph-bar{left:calc(10px + var(--sal));transform:none;width:calc(100% - 96px - var(--sal) - var(--sar));padding:6px 10px}.settings-ph-ud{top:50%}.settings-ph-ctl{gap:0 16px;margin-bottom:4px}.settings-ph-sl input{height:24px}.settings-ph-hint{font-size:10.5px}}'
  ].join('\n');

  // ======================================================================= modul
  var uiT = 0, layT = 0;
  HR.register({
    id: 'settings',
    init: function () {
      document.head.appendChild(el('style', { id: 'settings-css', text: CSS }));
      hookRenderer(); applyQuality(); applyFov(); applyText();
      M.burger = el('button', { type: 'button', class: 'settings-burger', 'aria-label': 'Meny', html: ICON.burger,
        help: 'Öppnar menyn: paus, fotoläge, grafik, styrning, ljud och hjälp om kontrollerna.' + (HR.isTouch ? '' : ' Tangent: Esc eller M.') });
      M.burger.addEventListener('click', function () { if (document.body.classList.contains('helpmode')) return; openMenu(); });
      document.body.appendChild(M.burger);
      HR.bus.on('start', function () { document.body.classList.add('settings-on'); startMeasure(); applyVolume(); });
      HR.bus.on('place:enter', startMeasure);
      HR.bus.on('place:exit', function () { if (HR.state.mode === 'flight') startMeasure(); });
      HR.bus.on('mode', function () { if (HR.state.mode === 'flight' && !HR.walk.place) startMeasure(); LC.has = false; });
    },
    update: function (dt) {
      var now = performance.now(), ft = lastNow ? now - lastNow : 16.7; lastNow = now;
      if (ft > 0 && ft < 1000) { ftAvg = ftAvg ? ftAvg * 0.94 + ft * 0.06 : ft; Q.fps = Math.round(1000 / ftAvg); }
      if (!R.found) { if (!HR.renderer._settingsHook) hookRenderer(); }
      else if (!R.key) applyScale();
      if (paused) {
        holdPlayer();
        if (ph.on) updatePhoto(dt);
        else if (HR.camera) { HR.camera.position.copy(frz.camPos); HR.camera.quaternion.copy(frz.camQ); HR.camera.updateMatrixWorld(true); }
      } else {
        measure(ft);
        if (HR.state.started) { lookAdjust(); unBob(); if (HR.camera) HR.camera.updateMatrixWorld(true); }
      }
      layT -= dt; if (layT <= 0 && HR.state.started) { layT = 0.5; try { layoutBurger(); } catch (e) { /* ignorera */ } }
      if (M.open && M.live) { uiT += dt; if (uiT > 0.25) { uiT = 0; try { M.live(); } catch (e) { M.live = null; } } }
    }
  });
  // core ställer om ritytan och sina render targets vid varje storleksändring: lägg på vår skala och vårt synfält direkt efter
  HR.bus.on('resize', function () { if (!HR.renderer) return; readCore(); applyScale(); applyFov(); });
  applyQuality();
})();
