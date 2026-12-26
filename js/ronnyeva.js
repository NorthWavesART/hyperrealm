/* Hyperrealm — ronnyeva.js  (modul-id 'ronnyeva')
   RONNYS RYMDPROMENAD. När spelaren har pratat klart med saxofonisten Ronny (brig.js) två gånger vill han spela
   "under riktiga stjärnor": han går ut ur briggen mot luftslussen, ADA ber spelaren sätta sig i pilotstolen.
   I flygläge står Ronny i rymddräkt (HR.chars, suit-spacer + glashjälm med mössan synlig, saxen i rem) på nosen
   framför rutan, fäst med en säkerhetslina. Han vinkar och spelar (vi hör honom genom dräktradion: HR.jazz.radio).
   En vilsen fraktdrönare på autopilot kapar linan: gnistor, linan slår, Ronny snurrar och driver bort.
   Val: "Rädda Ronny – rymdfiske" (magnetlina: sikta, håll för att ladda, släpp för att kasta; sedan rulla in med
   spänningsmätaren i grönt) eller "Låt honom driva" (stilla avsked över radion, en sista ballad, signalen tystnar).
   Allt i skeppets lokala ram (gruppen följer HR.player), så scenen fungerar var skeppet än är.

   API   HR.ronnyeva = { start(), state(), choose(rescue), cast(dirOrTarget?), _forceHook(), reset(), replay(),
                         outcome() -> 'rescued'|'lost'|null, gone() -> bool (borta för alltid, tills replay/reset),
                         brigState() -> null|'away'|'gone' (läses av brig.js) }
   HÄNDELSER  'ronnyeva:start' {}  'ronnyeva:snap' {}  'ronnyeva:choice' {rescue}  'ronnyeva:cast' {power, hit}
              'ronnyeva:hook' {}  'ronnyeva:end' {outcome:'rescued'|'lost', chose}   (lyssnar: 'ronnyeva:bucket')
   SPARAT  HR.save 'ronnyeva' = { talks, pending, outcome, chose, everRescued, everLost }
   Ljud: egen liten Web Audio (radiobrus, knäpp, gnistor, rulle, plopp). Tyst när HR.audio.muted().          */
(function () {
  'use strict';
  var S_pauseSaid = false;
  var HR = window.HR; if (!HR || !HR.THREE) return;
  var THREE = HR.THREE, PI = Math.PI, TAU = PI * 2;
  function fail(w, e) { if (HR.fail) HR.fail('ronnyeva.' + w, e); }
  function emit(n, p) { try { HR.bus.emit(n, p || {}); } catch (e) { } }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function damp(a, b, l, dt) { return a + (b - a) * (1 - Math.exp(-l * dt)); }
  function rnd() { return Math.random(); }
  function ada(t, o) { try { HR.say(t, o || { tone: 'info' }); } catch (e) { } }
  function toast(t, tone) { try { HR.ui.toast(t, tone); } catch (e) { } }
  function jz(fn, a) { try { if (HR.jazz && typeof HR.jazz[fn] === 'function') return HR.jazz[fn](a); } catch (e) { fail('jazz.' + fn, e); } return null; }
  function brig(fn, a) { try { if (HR.brig && typeof HR.brig[fn] === 'function') return HR.brig[fn](a); } catch (e) { fail('brig.' + fn, e); } return null; }

  // ------------------------------------------------------------------ sparat
  var SV = (HR.save && HR.save.get('ronnyeva', null)) || {};
  SV.talks = SV.talks | 0;
  function persist() { try { HR.save.set('ronnyeva', SV); } catch (e) { } }

  // ------------------------------------------------------------------ tillstånd
  // idle · leaving (väntar på att spelaren sätter sig) · intro · drift · choice · aim · cast · reel · saved · lost
  var ph = 'idle', phT = 0, evI = 0, sceneOn = false, ctlLock = false, jazzWas = false, styleWas = null;
  var seatT = 0, standT = 0, reminds = 0, attempts = 0, chose = false;
  var MAXD = 30, MAXR = 34;

  // ------------------------------------------------------------------ ljud (litet och eget)
  var AU = { ctx: null, out: null, nb: null, crk: null, crkLvl: 0, gest: false };
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (n) { window.addEventListener(n, function () { AU.gest = true; }, { passive: true }); });
  function muted() { try { return !!(HR.audio && HR.audio.muted && HR.audio.muted()); } catch (e) { return false; } }
  function fxVol() { var v = 1; try { if (HR.settings && HR.settings.get) { var x = HR.settings.get('volEffects'); if (typeof x === 'number') v = x; } } catch (e) { } return v * v; }
  function au() {
    if (muted() || !AU.gest) return null;
    if (!AU.ctx) {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
      try {
        var c = AU.ctx = new AC(); AU.out = c.createGain(); AU.out.gain.value = 0.8; AU.out.connect(c.destination);
        var n = c.sampleRate * 2, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (var i = 0; i < n; i++) d[i] = rnd() * 2 - 1; AU.nb = b;
        var src = c.createBufferSource(); src.buffer = b; src.loop = true;
        var bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2100; bp.Q.value = 0.6;
        AU.crk = c.createGain(); AU.crk.gain.value = 0; src.connect(bp); bp.connect(AU.crk); AU.crk.connect(AU.out); src.start();
      } catch (e) { fail('audio', e); AU.ctx = null; return null; }
    }
    if (AU.ctx.state === 'suspended') try { AU.ctx.resume(); } catch (e) { }
    AU.out.gain.value = 0.8 * fxVol();
    return AU.ctx;
  }
  function noiseHit(c, t, dur, type, f, q, vol, f2) {
    var s = c.createBufferSource(); s.buffer = AU.nb; s.playbackRate.value = 0.8 + rnd() * 0.4;
    var fl = c.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur); fl.Q.value = q;
    var g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(AU.out); s.start(t, rnd() * 1.5); s.stop(t + dur + 0.05);
  }
  function tone(c, t, f, f2, dur, vol, type) {
    var o = c.createOscillator(); o.type = type || 'sine'; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    var g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(AU.out); o.start(t); o.stop(t + dur + 0.05);
  }
  var SFX = {
    squelch: function (c, t) { noiseHit(c, t, 0.12, 'bandpass', 2400, 0.8, 0.12); tone(c, t + 0.02, 1250, 0, 0.05, 0.03, 'square'); },
    snap: function (c, t) { noiseHit(c, t, 0.18, 'highpass', 1800, 0.7, 0.5); tone(c, t, 900, 90, 0.35, 0.22, 'triangle'); noiseHit(c, t + 0.05, 0.6, 'bandpass', 3200, 1.2, 0.18, 800); },
    sparks: function (c, t) { for (var i = 0; i < 7; i++) noiseHit(c, t + i * 0.045 + rnd() * 0.03, 0.05, 'highpass', 3000 + rnd() * 3000, 1, 0.12); },
    whoosh: function (c, t) { noiseHit(c, t, 0.45, 'bandpass', 500, 1.4, 0.22, 2600); },
    clank: function (c, t) { tone(c, t, 520, 0, 0.45, 0.16, 'triangle'); tone(c, t, 1310, 0, 0.3, 0.08); noiseHit(c, t, 0.06, 'highpass', 2500, 0.7, 0.2); },
    click: function (c, t) { tone(c, t, 1900 + rnd() * 300, 0, 0.018, 0.05, 'triangle'); },
    drone: function (c, t) { tone(c, t, 180, 240, 1.6, 0.05, 'sawtooth'); tone(c, t + 1.6, 240, 140, 1.4, 0.05, 'sawtooth'); },
    thud: function (c, t) { tone(c, t, 95, 55, 0.4, 0.3); noiseHit(c, t, 0.12, 'lowpass', 400, 0.7, 0.2); },
    miss: function (c, t) { tone(c, t, 420, 260, 0.25, 0.06, 'triangle'); },
    win: function (c, t) { [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { tone(c, t + i * 0.09, f, 0, 0.35, 0.07, 'triangle'); }); }
  };
  function sfx(k) { var c = au(); if (!c || !SFX[k]) return; try { SFX[k](c, c.currentTime + 0.01); } catch (e) { fail('sfx', e); } }
  function crackle(lvl) { AU.crkLvl = lvl; var c = AU.ctx; if (!c || !AU.crk) return; try { AU.crk.gain.setTargetAtTime(muted() ? 0 : lvl * 0.07 * fxVol(), c.currentTime, 0.2); } catch (e) { } }

  // ------------------------------------------------------------------ material och texturer
  var glowTex = null;
  function glow() {
    if (glowTex) return glowTex;
    var cv = document.createElement('canvas'); cv.width = cv.height = 64; var x = cv.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    glowTex = new THREE.CanvasTexture(cv); return glowTex;
  }
  function sprite(color, size) { var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); s.scale.set(size, size, 1); return s; }
  function deckTex() {
    var cv = document.createElement('canvas'); cv.width = 256; cv.height = 512; var x = cv.getContext('2d'), i;
    x.fillStyle = '#c9ccd0'; x.fillRect(0, 0, 256, 512);
    for (i = 0; i < 900; i++) { x.fillStyle = 'rgba(' + (rnd() < 0.5 ? '0,0,0' : '255,255,255') + ',' + (rnd() * 0.05) + ')'; x.fillRect(rnd() * 256, rnd() * 512, 2 + rnd() * 10, 1 + rnd() * 3); }
    x.strokeStyle = 'rgba(40,44,52,0.55)'; x.lineWidth = 2;
    for (i = 0; i <= 512; i += 64) { x.beginPath(); x.moveTo(0, i); x.lineTo(256, i); x.stroke(); }
    [64, 128, 192].forEach(function (u) { x.beginPath(); x.moveTo(u, 0); x.lineTo(u, 512); x.stroke(); });
    x.fillStyle = 'rgba(30,34,40,0.5)'; for (i = 0; i < 512; i += 64) for (var k = 6; k < 256; k += 20) { x.beginPath(); x.arc(k, i + 5, 1.4, 0, TAU); x.fill(); }
    for (i = 0; i < 12; i++) { x.fillStyle = i % 2 ? '#1c1d20' : '#e7b23c'; x.beginPath(); x.moveTo(i * 24, 440); x.lineTo(i * 24 + 24, 440); x.lineTo(i * 24 + 12, 464); x.lineTo(i * 24 - 12, 464); x.fill(); }
    x.save(); x.translate(128, 260); x.rotate(-PI / 2); x.fillStyle = 'rgba(40,44,52,0.6)'; x.font = 'bold 30px sans-serif'; x.textAlign = 'center'; x.fillText('LYSSNAREN', 0, 10); x.restore();
    var t = new THREE.CanvasTexture(cv); t.anisotropy = 4; return t;
  }

  // ------------------------------------------------------------------ band (en kameravänd remsa genom punkter)
  function Ribbon(n, width, mat) {
    this.n = n; this.w = width; this.pts = new Float32Array(n * 3); this.count = n;
    var g = new THREE.BufferGeometry(), pos = new Float32Array(n * 6), uv = new Float32Array(n * 4), idx = [];
    for (var i = 0; i < n; i++) { uv[i * 4] = 0; uv[i * 4 + 1] = i / (n - 1); uv[i * 4 + 2] = 1; uv[i * 4 + 3] = i / (n - 1); if (i < n - 1) { var a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    this.geo = g; this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4;
  }
  Ribbon.prototype.update = function (count) {
    var n = this.n, p = this.pts, pos = this.geo.attributes.position.array, c = count == null ? n : clamp(count | 0, 2, n), hw = this.w / 2;
    for (var i = 0; i < n; i++) {
      var j = Math.min(i, c - 1), a = Math.max(0, j - 1) * 3, b = Math.min(c - 1, j + 1) * 3, o = j * 3;
      var tx = p[b] - p[a], ty = p[b + 1] - p[a + 1], tz = p[b + 2] - p[a + 2], vx = p[o], vy = p[o + 1], vz = p[o + 2];
      var sx = ty * vz - tz * vy, sy = tz * vx - tx * vz, sz = tx * vy - ty * vx, L = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
      sx *= hw / L; sy *= hw / L; sz *= hw / L;
      pos[i * 6] = vx - sx; pos[i * 6 + 1] = vy - sy; pos[i * 6 + 2] = vz - sz; pos[i * 6 + 3] = vx + sx; pos[i * 6 + 4] = vy + sy; pos[i * 6 + 5] = vz + sz;
    }
    this.geo.attributes.position.needsUpdate = true;
  };

  // ------------------------------------------------------------------ rep (verlet, utan gravitation), kan kapas
  function Rope(n, len) { this.n = n; this.seg = len / (n - 1); this.p = new Float32Array(n * 3); this.q = new Float32Array(n * 3); this.cut = -1; this.pinA = true; this.pinB = true; }
  Rope.prototype.init = function (a, b, bulge) {
    for (var i = 0; i < this.n; i++) { var k = i / (this.n - 1), s = Math.sin(k * PI) * bulge;
      this.p[i * 3] = a.x + (b.x - a.x) * k - s * 0.5; this.p[i * 3 + 1] = a.y + (b.y - a.y) * k + s * 0.25; this.p[i * 3 + 2] = a.z + (b.z - a.z) * k + s * 0.3; }
    this.q.set(this.p); this.cut = -1;
  };
  Rope.prototype.step = function (dt, a, b, drag) {
    var n = this.n, p = this.p, q = this.q, i, k, f = Math.exp(-(drag || 0.6) * dt);
    for (i = 0; i < n * 3; i++) { var v = (p[i] - q[i]) * f; q[i] = p[i]; p[i] += v; }
    for (var it = 0; it < 8; it++) {
      if (this.pinA && a) { p[0] = a.x; p[1] = a.y; p[2] = a.z; }
      if (this.pinB && b) { k = (n - 1) * 3; p[k] = b.x; p[k + 1] = b.y; p[k + 2] = b.z; }
      for (i = 0; i < n - 1; i++) {
        if (i === this.cut) continue;
        var o = i * 3, dx = p[o + 3] - p[o], dy = p[o + 4] - p[o + 1], dz = p[o + 5] - p[o + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        if (d < this.seg) continue;                                  // bara sträckning: linan får vara slak
        var df = (d - this.seg) / d * 0.5, wa = (i === 0 && this.pinA) ? 0 : 1, wb = (i === n - 2 && this.pinB) ? 0 : 1, ws = wa + wb || 1;
        p[o] += dx * df * 2 * wa / ws; p[o + 1] += dy * df * 2 * wa / ws; p[o + 2] += dz * df * 2 * wa / ws;
        p[o + 3] -= dx * df * 2 * wb / ws; p[o + 4] -= dy * df * 2 * wb / ws; p[o + 5] -= dz * df * 2 * wb / ws;
      }
    }
  };
  Rope.prototype.kick = function (i, x, y, z) { this.q[i * 3] -= x; this.q[i * 3 + 1] -= y; this.q[i * 3 + 2] -= z; };

  // ------------------------------------------------------------------ scenen (i skeppets lokala ram: kameran i origo, nosen mot −Z)
  var V = function (x, y, z) { return new THREE.Vector3(x, y, z); };
  var ANCHOR = V(-0.75, -1.38, -3.5), LAUNCH = V(0.05, -1.22, -3.25), STAND = V(0.3, -0.42, -5.2);
  var G = null, deck = null, light = null, tether = null, tRib = null, fRib = null, head = null, headGlow = null, launcher = null;
  var drone = null, droneLamp = null, droneJets = [], sparks = null, sp = null, piv = null, ch = null, built = false;
  var R = V(0, 0, 0), RV = V(0, 0, 0), W = V(0, 0, 0), dQ = new THREE.Quaternion(), tmp = V(0, 0, 0), tmp2 = V(0, 0, 0), tmp3 = V(0, 0, 0), belt = V(0, 0, 0);
  function build() {
    if (built) return !!G; built = true;
    try {
      G = new THREE.Group(); G.name = 'ronnyeva';
      // nosen: avlång, avsmalnande platta med rundade kanter
      var NX = 10, NZ = 14, pos = [], uv = [], idx = [], z0 = -1.2, z1 = -9.6;
      for (var j = 0; j <= NZ; j++) {
        var k = j / NZ, z = z0 + (z1 - z0) * k, hw = 2.5 * (1 - k) + 0.55 * k, top = -1.45 - 0.55 * Math.pow(Math.max(0, k - 0.62) / 0.38, 2);
        for (var i = 0; i <= NX; i++) { var u = i / NX * 2 - 1, au2 = Math.abs(u), drop = au2 > 0.72 ? Math.pow((au2 - 0.72) / 0.28, 2) * 1.3 : 0;
          pos.push(u * hw * (1 - drop * 0.12), top - drop - 0.03 * u * u, z); uv.push(i / NX, k); }
      }
      for (j = 0; j < NZ; j++) for (i = 0; i < NX; i++) { var a = j * (NX + 1) + i, b = a + NX + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      var dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); dg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); dg.setIndex(idx); dg.computeVertexNormals();
      deck = new THREE.Mesh(dg, new THREE.MeshStandardMaterial({ map: deckTex(), color: 0xffffff, roughness: 0.55, metalness: 0.35, emissive: 0x15171b, side: THREE.DoubleSide }));
      G.add(deck);
      // lanternor vid nosspetsen och fästöglan
      var lr = sprite(0xff3b2e, 0.5); lr.position.set(-0.55, -1.9, -9.4); G.add(lr); var lg = sprite(0x37ff7a, 0.5); lg.position.set(0.55, -1.9, -9.4); G.add(lg);
      var ring = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.02, 6, 14), new THREE.MeshStandardMaterial({ color: 0xe7b23c, metalness: 0.7, roughness: 0.35, emissive: 0x2a1a04 }));
      ring.position.copy(ANCHOR); ring.rotation.x = PI / 2; G.add(ring);
      // fiskelinans rulle i nosen
      launcher = new THREE.Group(); launcher.position.copy(LAUNCH); launcher.position.y -= 0.16;
      var lm = new THREE.MeshStandardMaterial({ color: 0x59616c, metalness: 0.7, roughness: 0.4, emissive: 0x0a0c10 });
      launcher.add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.12, 16), lm));
      var drum = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.3, 14), new THREE.MeshStandardMaterial({ color: 0x2fd6ff, metalness: 0.3, roughness: 0.4, emissive: 0x0c4a5c }));
      drum.rotation.z = PI / 2; drum.position.y = 0.16; launcher.add(drum); launcher.userData.drum = drum; G.add(launcher);
      head = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), new THREE.MeshBasicMaterial({ color: 0xbff4ff })); headGlow = sprite(0x45d8ff, 0.7); head.add(headGlow); head.visible = false; G.add(head);
      // linor
      tRib = new Ribbon(22, 0.035, new THREE.MeshBasicMaterial({ color: 0xffb347, side: THREE.DoubleSide }));
      tether = new Rope(22, 3.6); G.add(tRib.mesh);
      fRib = new Ribbon(28, 0.03, new THREE.MeshBasicMaterial({ color: 0x6fe6ff, transparent: true, opacity: 0.95, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
      fRib.mesh.visible = false; G.add(fRib.mesh);
      // ljus: en strålkastare i cockpitens överkant som lyser ut över nosen
      light = new THREE.PointLight(0xfff0dc, 1.25, 30, 1.4); light.position.set(0.4, 1.2, -1.8); G.add(light);
      buildDrone(); buildSparks();
      piv = new THREE.Group(); G.add(piv);
      buildRonny();
    } catch (e) { fail('build', e); G = null; }
    return !!G;
  }
  function buildDrone() {
    drone = new THREE.Group(); drone.name = 'ronnyeva:drone';
    var body = new THREE.MeshStandardMaterial({ color: 0xd9822b, metalness: 0.4, roughness: 0.45, emissive: 0x2a1204 }), dark = new THREE.MeshStandardMaterial({ color: 0x2b2f36, metalness: 0.6, roughness: 0.5, emissive: 0x08090b });
    drone.add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.3, 0.62), body));
    var top = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.4), dark); top.position.y = 0.2; drone.add(top);
    var crate = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.38, 0.45), new THREE.MeshStandardMaterial({ color: 0x8a7a5a, roughness: 0.8, emissive: 0x100c06 })); crate.position.y = -0.42; drone.add(crate);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (s) {
      var arm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.06), dark); arm.position.set(s[0] * 0.55, 0.05, s[1] * 0.32); arm.rotation.y = s[0] * s[1] * 0.5; drone.add(arm);
      var rot = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.03, 6, 16), dark); rot.rotation.x = PI / 2; rot.position.set(s[0] * 0.78, 0.07, s[1] * 0.45); drone.add(rot);
      var j = sprite(0x8fe3ff, 0.55); j.position.set(s[0] * 0.78, -0.05, s[1] * 0.45); drone.add(j); droneJets.push(j);
    });
    droneLamp = sprite(0xff2a1a, 0.6); droneLamp.position.set(0, 0.32, 0); drone.add(droneLamp);
    var cut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.5), new THREE.MeshStandardMaterial({ color: 0xcfd6de, metalness: 0.9, roughness: 0.2 })); cut.position.set(0, -0.05, -0.55); drone.add(cut);
    drone.visible = false; G.add(drone);
  }
  function buildSparks() {
    var N = 56, g = new THREE.BufferGeometry(), p = new Float32Array(N * 3);
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    sparks = new THREE.Points(g, new THREE.PointsMaterial({ map: glow(), color: 0xffd27a, size: 0.16, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
    sparks.frustumCulled = false; sparks.visible = false; G.add(sparks);
    sp = { n: N, v: new Float32Array(N * 3), life: 0 };
  }
  function burst(at) {
    var p = sparks.geometry.attributes.position.array;
    for (var i = 0; i < sp.n; i++) { p[i * 3] = at.x; p[i * 3 + 1] = at.y; p[i * 3 + 2] = at.z; var a = rnd() * TAU, b = Math.acos(rnd() * 2 - 1), s = 1.5 + rnd() * 4;
      sp.v[i * 3] = Math.sin(b) * Math.cos(a) * s; sp.v[i * 3 + 1] = Math.cos(b) * s; sp.v[i * 3 + 2] = Math.sin(b) * Math.sin(a) * s; }
    sp.life = 1; sparks.visible = true; sparks.material.opacity = 1; sparks.geometry.attributes.position.needsUpdate = true;
  }

  // ------------------------------------------------------------------ Ronny i rymddräkt
  var atts = [], sax = null, saxM = new THREE.Matrix4(), P = { play: 0, wave: 0, ik: 1, flail: 0 };
  var SAXP = { handL: V(-0.045, -0.25, -0.13), handR: V(0.05, -0.50, -0.14) };
  function std(c, m, r, e) { return new THREE.MeshStandardMaterial({ color: c, metalness: m, roughness: r, emissive: e || 0 }); }
  function buildRonny() {
    if (!HR.chars || !HR.chars.make) return;
    var base = (HR.brig && HR.brig.body) || { base: 'human-colonist', plan: 'humanoid', human: true, heightM: 1.79, skin: '#b27a55', skin2: '#7d5036', hair: 'none', eyeColor: '#4a3524' };
    var body = {}; for (var k in base) body[k] = base[k];
    body.outfit = 'suit-spacer'; body.outfitColor = '#e6e2d8'; body.accent = '#ff8a1f'; body.features = [];
    ch = HR.chars.make(body, { seed: 21, name: 'Ronny', vary: false, lod: 'off', shadow: false });
    if (!ch || !ch.group || !ch.rig || !ch.inner) { ch = null; return; }
    var meta = ch.meta || {}, hH = meta.hH || 0.24, hw = 0.335 * hH, hd = 0.41 * hH, u = meta.u || 1.79;
    // mössan (syns inne i hjälmen)
    var knit = std(0x2f8f86, 0, 0.95, 0x06140f), knit2 = std(0xe7b13c, 0, 0.95, 0x1a1205), hat = new THREE.Group();
    var cap = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 9, 0, TAU, 0, PI * 0.56), knit); cap.scale.set(hw * 1.2, hH * 0.56, hd * 1.16); cap.position.set(0, hH * 0.56, hd * 0.06); hat.add(cap);
    var rim = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.02, 1, 16, 1, true), knit2); rim.scale.set(hw * 1.24, hH * 0.13, hd * 1.2); rim.position.set(0, hH * 0.6, hd * 0.06); hat.add(rim);
    var pom = new THREE.Mesh(new THREE.SphereGeometry(hH * 0.11, 8, 6), knit2); pom.position.set(0, hH * 1.1, hd * 0.12); hat.add(pom);
    attach('head', hat, null);
    // glashjälmen + krage + lampor
    var hg = new THREE.Group(), HR0 = Math.max(hH * 0.98, (meta.headR || hH * 0.5) * 1.75);
    var glass = new THREE.Mesh(new THREE.SphereGeometry(HR0, 26, 18), new THREE.MeshStandardMaterial({ color: 0xcfeaff, metalness: 0.9, roughness: 0.04, transparent: true, opacity: 0.2, emissive: 0x0b1a26, depthWrite: false }));
    glass.position.set(0, hH * 0.55, -hd * 0.05); glass.renderOrder = 6; hg.add(glass);
    var visor = new THREE.Mesh(new THREE.SphereGeometry(HR0 * 1.015, 22, 8, 0, TAU, 0, PI * 0.2), new THREE.MeshStandardMaterial({ color: 0xffc85a, metalness: 1, roughness: 0.15, transparent: true, opacity: 0.55, emissive: 0x3a2604, depthWrite: false }));
    visor.position.copy(glass.position); visor.rotation.x = -0.35; visor.renderOrder = 7; hg.add(visor);
    var collar = new THREE.Mesh(new THREE.TorusGeometry(HR0 * 0.62, 0.028, 8, 22), std(0xb9c0c9, 0.85, 0.3, 0x111418)); collar.rotation.x = PI / 2; collar.position.set(0, glass.position.y - HR0 * 0.8, -hd * 0.05); hg.add(collar);
    [-1, 1].forEach(function (s) { var l = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.05, 8), std(0x30343a, 0.6, 0.4)); l.rotation.x = PI / 2; l.position.set(s * HR0 * 0.86, glass.position.y + HR0 * 0.1, -hd * 0.05 - HR0 * 0.35); hg.add(l);
      var sg = sprite(0xfff3d0, 0.1); sg.position.set(s * HR0 * 0.86, glass.position.y + HR0 * 0.1, -hd * 0.05 - HR0 * 0.42); hg.add(sg); });
    var ant = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.28, 5), std(0x30343a, 0.6, 0.4)); ant.position.set(HR0 * 0.6, glass.position.y + HR0 * 0.8, 0.02); ant.rotation.z = -0.3; hg.add(ant);
    var antL = sprite(0xff5040, 0.12); antL.position.set(HR0 * 0.6 + 0.04, glass.position.y + HR0 * 0.8 + 0.14, 0.02); hg.add(antL); hg.userData.ant = antL;
    attach('head', hg, null); ch._evaHelmet = hg;
    // saxen (från brig.js) i rem över dräkten
    var s = brig('buildSax'); if (s && s.isObject3D) { sax = s; attach('chest', sax, saxM); }
    var proto = Object.getPrototypeOf(ch), baseTick = proto && proto._tick;
    if (typeof baseTick === 'function') ch._tick = function (dt, force) { baseTick.call(this, dt, force); try { overlay(this, clamp(+dt || 0, 0, 0.1)); } catch (e) { fail('overlay', e); } };
    ch.group.position.set(0, -1.0, 0); piv.add(ch.group);
    void u;
  }
  function attach(bone, obj, m) { obj.matrixAutoUpdate = false; ch.inner.add(obj); atts.push({ bone: ch.rig.map[bone], obj: obj, m: m }); }
  // tvåbens-IK (samma som i brig.js): målpunkten i bröstets rum
  var ikQ = new THREE.Quaternion(), A1 = V(0, 0, 0), A2 = V(0, 0, 0), A3 = V(0, 0, 0), B1 = V(0, 0, 0), B2 = V(0, 0, 0), B3 = V(0, 0, 0), MA = new THREE.Matrix4(), MB = new THREE.Matrix4(), XAX = V(1, 0, 0), v1 = V(0, 0, 0), v2 = V(0, 0, 0);
  function solveArm(c, side, target, hint, w, handRot) {
    if (w < 0.002) return;
    var n = side > 0 ? 'R' : 'L', ua = c.rig.map['uArm' + n], fa = c.rig.map['fArm' + n], hd = c.rig.map['hand' + n]; if (!ua || !fa || !hd) return;
    var LA = fa.position.length(), LF = hd.position.length();
    v1.subVectors(target, ua.position); var d = clamp(v1.length(), Math.abs(LA - LF) + 0.01, (LA + LF) * 0.985);
    var cosE = clamp((LA * LA + LF * LF - d * d) / (2 * LA * LF), -1, 1), bend = PI - Math.acos(cosE);
    A1.set(0, -LA - LF * Math.cos(bend), -LF * Math.sin(bend)).normalize(); A2.copy(XAX); A3.crossVectors(A1, A2);
    B1.copy(v1).normalize(); v2.copy(hint).addScaledVector(B1, -hint.dot(B1)); if (v2.lengthSq() < 1e-6) v2.set(side * 0.3, -1, 0.3);
    v2.normalize(); B2.crossVectors(v2, B1).normalize(); B3.crossVectors(B1, B2);
    MA.makeBasis(A1, A2, A3); MB.makeBasis(B1, B2, B3); MA.transpose(); MB.multiply(MA); ikQ.setFromRotationMatrix(MB);
    ua.quaternion.slerp(ikQ, w);
    fa.rotation.x += (bend - fa.rotation.x) * w; fa.rotation.y *= (1 - w); fa.rotation.z *= (1 - w);
    if (handRot) hd.rotation.set(hd.rotation.x + (handRot[0] - hd.rotation.x) * w, hd.rotation.y + (handRot[1] - hd.rotation.y) * w, hd.rotation.z + (handRot[2] - hd.rotation.z) * w);
  }
  var HINT_R = V(0.5, -0.6, 0.55), HINT_L = V(-0.85, -0.5, 0.3), tL = V(0, 0, 0), tR = V(0, 0, 0), mouth = V(0, 0, 0), chestInv = new THREE.Matrix4();
  var saxPos = V(0, 0, 0), saxQ = new THREE.Quaternion(), saxE = new THREE.Euler(), ONE = V(1, 1, 1), waveQ = new THREE.Quaternion(), waveE = new THREE.Euler(), flQ = new THREE.Quaternion();
  var tick = 0;
  function overlay(c, dt) {
    tick += dt;
    var map = c.rig.map, chest = map.chest, headB = map.head; if (!chest || !headB) return;
    var u = (c.meta && c.meta.u) || 1.79, hH = (c.meta && c.meta.hH) || 0.24, pw = P.play;
    // gung i takt när han spelar
    var beat = 0; try { beat = HR.jazz && HR.jazz.beat ? +HR.jazz.beat() || 0 : 0; } catch (e) { }
    if (pw > 0.01 && map.pelvis) { map.pelvis.rotation.z += Math.sin(beat * PI) * 0.05 * pw; chest.rotation.x += -0.08 * pw; }
    c.rig.root.updateMatrixWorld(true);
    // munstycket mot hjälmens framsida ("saxadaptern"), annars vilar saxen i remmen
    chestInv.copy(chest.matrixWorld).invert(); mouth.set(0, hH * 0.42, -hH * 1.02).applyMatrix4(headB.matrixWorld).applyMatrix4(chestInv);
    saxPos.set(0.03 * (1 - pw) + 0.004, mouth.y * pw + (0.17 * u * 0.5) * (1 - pw), (mouth.z - 0.01) * pw + (-0.17) * (1 - pw));
    saxE.set(0.1 * pw + 0.32 * (1 - pw), -0.25 * pw - 0.35 * (1 - pw), 0.4 * pw + 0.62 * (1 - pw));
    saxQ.setFromEuler(saxE); saxM.compose(saxPos, saxQ, ONE);
    var ikW = P.ik * (1 - P.flail);
    tR.copy(SAXP.handR).applyMatrix4(saxM); tL.copy(SAXP.handL).applyMatrix4(saxM);
    solveArm(c, 1, tR, HINT_R, ikW * Math.max(pw, 0.6) * (1 - P.wave), [0.15, 0.5, 0]);
    solveArm(c, -1, tL, HINT_L, ikW * Math.max(pw, 0.65), [0.25, -0.6, 0.2]);
    // vinka med höger arm
    if (P.wave > 0.01 && map.uArmR && map.fArmR) {
      waveE.set(0.25, 0, 2.55 + Math.sin(tick * 7) * 0.12); waveQ.setFromEuler(waveE); map.uArmR.quaternion.slerp(waveQ, P.wave);
      map.fArmR.rotation.set(map.fArmR.rotation.x * (1 - P.wave), 0, (0.35 + Math.sin(tick * 7.5) * 0.55) * P.wave);
    }
    // sprattel när linan går av (armarna ut, långsamt viftande)
    if (P.flail > 0.01) ['L', 'R'].forEach(function (n, i) { var ua = map['uArm' + n], fa = map['fArm' + n]; if (!ua || !fa) return; var s = i ? 1 : -1;
      waveE.set(0.4 + Math.sin(tick * 2.1 + i) * 0.5, 0, s * (1.4 + Math.sin(tick * 2.7 + i * 2) * 0.45)); flQ.setFromEuler(waveE); ua.quaternion.slerp(flQ, P.flail); fa.rotation.x += (0.6 + Math.sin(tick * 3 + i) * 0.4) * P.flail; });
    c.rig.root.updateMatrixWorld(true);
    var bones = c.rig.bones, U = c.uB, i, o;
    for (i = 0; i < bones.length; i++) { var m = bones[i].matrixWorld.elements; o = i * 12;
      U[o] = m[0]; U[o + 1] = m[4]; U[o + 2] = m[8]; U[o + 3] = m[12]; U[o + 4] = m[1]; U[o + 5] = m[5]; U[o + 6] = m[9]; U[o + 7] = m[13]; U[o + 8] = m[2]; U[o + 9] = m[6]; U[o + 10] = m[10]; U[o + 11] = m[14]; }
    for (i = 0; i < atts.length; i++) { var a = atts[i]; if (!a.bone) continue; a.obj.matrix.copy(a.bone.matrixWorld); if (a.m) a.obj.matrix.multiply(a.m); a.obj.matrixWorldNeedsUpdate = true; }
    if (c._evaHelmet && c._evaHelmet.userData.ant) c._evaHelmet.userData.ant.material.opacity = (Math.sin(tick * 5) > 0.3) ? 1 : 0.15;
  }

  // ------------------------------------------------------------------ gränssnitt
  var ui = null;
  function css() {
    var st = document.createElement('style');
    st.textContent = [
      '.ronnyeva-root{position:fixed;inset:0;z-index:6;pointer-events:none;font-family:var(--f-body,sans-serif)}',
      '.ronnyeva-radio{position:absolute;left:50%;transform:translateX(-50%);top:calc(64px + var(--sat,0px));width:min(560px,calc(100vw - 24px));box-sizing:border-box;padding:9px 14px 10px;border-radius:12px;border:1px solid rgba(255,179,71,.55);background:rgba(10,14,22,.82);color:var(--text,#e9e6dc);opacity:0;transition:opacity .3s ease}',
      '.ronnyeva-radio.on{opacity:1}.ronnyeva-radio b{display:block;font:600 11px/1.2 var(--f-mono,monospace);letter-spacing:.14em;color:#ffb347;margin-bottom:4px}.ronnyeva-radio b i{display:inline-block;width:8px;height:8px;border-radius:50%;background:#ff5e4e;margin-right:7px;animation:ronnyeva-bl 1s steps(2) infinite}',
      '.ronnyeva-radio span{font-size:15px;line-height:1.4}',
      '@keyframes ronnyeva-bl{50%{opacity:.2}}',
      'body.touch .ronnyeva-radio{top:calc(104px + var(--sat,0px));left:12px;transform:none;width:calc(100vw - 76px);background:rgba(10,14,22,.95);z-index:2}body.touch .ronnyeva-radio span{font-size:14px}',
      '.ronnyeva-obj{position:absolute;left:calc(10px + var(--sal,0px));top:calc(64px + var(--sat,0px));max-width:min(300px,calc(100vw - 24px));padding:10px 12px;border-radius:12px;border:1px solid rgba(111,230,255,.55);background:rgba(10,14,22,.84);color:var(--text,#e9e6dc);pointer-events:auto;display:none}',
      '.ronnyeva-obj.on{display:block}.ronnyeva-obj b{display:block;font:600 11px/1.2 var(--f-mono,monospace);letter-spacing:.12em;color:#6fe6ff;margin-bottom:4px}.ronnyeva-obj p{margin:0 0 8px;font-size:14px;line-height:1.35}',
      '.ronnyeva-obj button,.ronnyeva-choice button{min-height:44px;width:100%;border-radius:10px;border:1px solid rgba(111,230,255,.6);background:rgba(111,230,255,.12);color:var(--text,#e9e6dc);font:600 15px/1.2 var(--f-body,sans-serif);cursor:pointer;padding:8px 12px}',
      'body.touch .ronnyeva-obj{top:calc(104px + var(--sat,0px))}',
      '.ronnyeva-choice{position:absolute;left:50%;top:50%;transform:translate(-50%,-30%);width:min(460px,calc(100vw - 24px));box-sizing:border-box;padding:16px;border-radius:16px;border:1px solid rgba(255,179,71,.6);background:rgba(8,11,18,.9);color:var(--text,#e9e6dc);pointer-events:auto;display:none;text-align:center;box-shadow:0 0 40px rgba(0,0,0,.5)}',
      '.ronnyeva-choice.on{display:block;animation:ronnyeva-in .35s ease}@keyframes ronnyeva-in{from{opacity:0;transform:translate(-50%,-20%)}}',
      '.ronnyeva-choice h3{margin:0 0 6px;font:600 18px/1.25 var(--f-display,sans-serif);letter-spacing:.04em;color:#ffb347}.ronnyeva-choice p{margin:0 0 14px;font-size:14px;line-height:1.4;color:var(--dim,#a9b0bb)}',
      '.ronnyeva-choice .row{display:flex;flex-direction:column;gap:10px}.ronnyeva-choice button{min-height:56px;font-size:17px}',
      '.ronnyeva-choice button.a{border-color:#6fe6ff;background:rgba(111,230,255,.18)}.ronnyeva-choice button.b{border-color:rgba(255,255,255,.3);background:rgba(255,255,255,.05)}',
      '.ronnyeva-catch{position:absolute;inset:0;pointer-events:auto;display:none;touch-action:none;cursor:crosshair}.ronnyeva-catch.on{display:block}',
      '.ronnyeva-ret{position:absolute;width:64px;height:64px;margin:-32px 0 0 -32px;border-radius:50%;border:2px solid rgba(111,230,255,.85);box-shadow:0 0 12px rgba(111,230,255,.5);display:none}',
      '.ronnyeva-ret.on{display:block}.ronnyeva-ret::after{content:"";position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px;border-radius:50%;background:#bff4ff}',
      '.ronnyeva-ret svg{position:absolute;inset:-8px;width:80px;height:80px;transform:rotate(-90deg)}',
      '.ronnyeva-tag{position:absolute;transform:translate(-50%,-100%);padding:3px 8px;border-radius:8px;background:rgba(10,14,22,.75);border:1px solid rgba(255,179,71,.6);color:#ffcf7a;font:600 12px/1.2 var(--f-mono,monospace);white-space:nowrap;display:none}.ronnyeva-tag.on{display:block}',
      '.ronnyeva-hud{position:absolute;left:50%;transform:translateX(-50%);top:calc(140px + var(--sat,0px));width:min(560px,calc(100vw - 24px));box-sizing:border-box;padding:8px 12px;border-radius:12px;background:rgba(10,14,22,.8);border:1px solid rgba(111,230,255,.45);color:var(--text,#e9e6dc);display:none;text-align:center}',
      '.ronnyeva-hud.on{display:block}.ronnyeva-hud b{font:600 11px/1.2 var(--f-mono,monospace);letter-spacing:.12em;color:#6fe6ff}.ronnyeva-hud div{font-size:14px;line-height:1.35;margin-top:3px}',
      '.ronnyeva-hud .pw{position:relative;height:12px;border-radius:6px;background:rgba(255,255,255,.08);margin-top:7px;overflow:hidden}.ronnyeva-hud .pw i{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,#2fd6ff,#bff4ff)}.ronnyeva-hud .pw u{position:absolute;top:-2px;bottom:-2px;width:4px;margin-left:-2px;background:#ffb347;box-shadow:0 0 8px #ffb347}',
      'body.touch .ronnyeva-hud{top:auto;bottom:calc(230px + var(--sab,0px));padding:6px 10px;background:rgba(10,14,22,.9)}body.touch .ronnyeva-hud div{font-size:12px;margin-top:1px}body.touch .ronnyeva-hud .pw{margin-top:5px}',
      '.ronnyeva-ten{position:absolute;right:calc(14px + var(--sar,0px));top:30%;height:38%;width:26px;border-radius:13px;background:rgba(10,14,22,.8);border:1px solid rgba(255,255,255,.25);display:none;overflow:hidden}',
      '.ronnyeva-ten.on{display:block}.ronnyeva-ten .g{position:absolute;left:0;right:0;background:rgba(80,230,120,.35);border-top:1px solid #50e678;border-bottom:1px solid #50e678}.ronnyeva-ten .r{position:absolute;left:0;right:0;top:0;background:rgba(255,80,70,.3)}',
      '.ronnyeva-ten .m{position:absolute;left:-2px;right:-2px;height:6px;margin-top:-3px;border-radius:3px;background:#fff;box-shadow:0 0 10px #fff}',
      '.ronnyeva-ten-l{position:absolute;right:calc(46px + var(--sar,0px));top:calc(30% + 2px);font:600 11px/1.2 var(--f-mono,monospace);letter-spacing:.1em;color:#a9b0bb;writing-mode:vertical-rl;transform:rotate(180deg);display:none}.ronnyeva-ten-l.on{display:block}',
      '.ronnyeva-msg{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);font:700 clamp(22px,5vw,34px)/1.1 var(--f-display,sans-serif);letter-spacing:.08em;color:#ffcf7a;text-shadow:0 0 18px rgba(255,160,60,.6);opacity:0;transition:opacity .25s ease;text-align:center;white-space:nowrap}.ronnyeva-msg.on{opacity:1}',
      '.ronnyeva-lost{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:radial-gradient(ellipse at center,rgba(0,0,0,0),rgba(0,0,0,.55));opacity:0;transition:opacity 2.5s ease}.ronnyeva-lost.on{opacity:1}',
      '.ronnyeva-lost span{font:600 clamp(16px,3.4vw,22px)/1.2 var(--f-mono,monospace);letter-spacing:.3em;color:#ff8a7a;padding:10px 18px;border:1px solid rgba(255,138,122,.5);border-radius:8px;background:rgba(0,0,0,.5)}'
    ].join('\n');
    document.head.appendChild(st);
  }
  function E(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function help(el, t) { try { if (HR.ui && HR.ui.help) HR.ui.help(el, t); } catch (e) { } return el; }
  function buildUI() {
    if (ui) return ui;
    css();
    var root = E('div', 'ronnyeva-root');
    var radio = E('div', 'ronnyeva-radio'), rb = E('b'), rs = E('span'); rb.appendChild(E('i')); rb.appendChild(document.createTextNode('RONNY · DRÄKTRADIO')); radio.appendChild(rb); radio.appendChild(rs);
    var obj = E('div', 'ronnyeva-obj'); obj.appendChild(E('b', null, 'UPPDRAG')); var op = E('p', null, 'Ronny är på väg ut. Sätt dig i pilotstolen och titta genom rutan.'); obj.appendChild(op);
    var ob = E('button', null, 'Se Ronny genom rutan'); ob.type = 'button'; obj.appendChild(ob); help(ob, 'Sätter dig i pilotstolen så att du ser Ronny ute på nosen.');
    ob.addEventListener('click', function (e) { e.preventDefault(); seat(); });
    var choice = E('div', 'ronnyeva-choice'); choice.appendChild(E('h3', null, 'Ronny driver bort från skeppet')); choice.appendChild(E('p', null, 'Linan är kapad. Magnetlinan i nosen når ungefär 30 meter. Vad gör du?'));
    var row = E('div', 'row'), ca = E('button', 'a', 'Rädda Ronny – rymdfiske'), cb = E('button', 'b', 'Låt honom driva'); ca.type = cb.type = 'button';
    help(ca, 'Skjut ut magnetlinan och rulla in Ronny. Sikta, håll för att ladda, släpp för att kasta.'); help(cb, 'Låt Ronny driva iväg i rymden.');
    ca.addEventListener('click', function (e) { e.preventDefault(); choose(true); }); cb.addEventListener('click', function (e) { e.preventDefault(); choose(false); });
    row.appendChild(ca); row.appendChild(cb); choice.appendChild(row);
    var cat = E('div', 'ronnyeva-catch'); help(cat, 'Sikta med musen eller fingret. Håll nere för att ladda kastet och släpp för att kasta. När han sitter fast: håll för att rulla in, släpp för att slacka.');
    var ret = E('div', 'ronnyeva-ret'); ret.innerHTML = '<svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="36" fill="none" stroke="rgba(255,179,71,.95)" stroke-width="5" stroke-dasharray="226" stroke-dashoffset="226" stroke-linecap="round"/></svg>';
    var tag = E('div', 'ronnyeva-tag', 'Ronny');
    var hud = E('div', 'ronnyeva-hud'), hb = E('b', null, 'RYMDFISKE'), hs = E('div'), pw = E('div', 'pw'), pwi = E('i'), pwu = E('u'); pw.appendChild(pwi); pw.appendChild(pwu); hud.appendChild(hb); hud.appendChild(hs); hud.appendChild(pw);
    var ten = E('div', 'ronnyeva-ten'), tg = E('div', 'g'), tr = E('div', 'r'), tm = E('div', 'm'); ten.appendChild(tr); ten.appendChild(tg); ten.appendChild(tm);
    tg.style.top = ((1 - 0.82) * 100) + '%'; tg.style.bottom = (0.3 * 100) + '%'; tr.style.height = ((1 - 0.9) * 100) + '%';
    var tenL = E('div', 'ronnyeva-ten-l', 'SPÄNNING'); help(ten, 'Linans spänning. Håll den i det gröna: för hårt och linan går av, för slakt och han glider undan.');
    var msg = E('div', 'ronnyeva-msg'), lost = E('div', 'ronnyeva-lost'), ls = E('span', null, 'SIGNAL FÖRLORAD'); lost.appendChild(ls);
    [cat, lost, tag, ret, radio, obj, hud, ten, tenL, msg, choice].forEach(function (x) { root.appendChild(x); });
    document.body.appendChild(root);
    ui = { root: root, radio: radio, rs: rs, obj: obj, op: op, choice: choice, cat: cat, ret: ret, arc: ret.querySelector('circle'), tag: tag, hud: hud, hs: hs, pw: pw, pwi: pwi, pwu: pwu, ten: ten, tm: tm, tenL: tenL, msg: msg, lost: lost, ls: ls, radioT: 0, msgT: 0, hudTxt: '' };
    // inmatning: sikta, håll, släpp
    cat.addEventListener('pointerdown', function (e) { e.preventDefault(); try { cat.setPointerCapture(e.pointerId); } catch (x) { } IN.x = e.clientX; IN.y = e.clientY; IN.moved = true; press(true); });
    cat.addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse' || IN.down) { IN.x = e.clientX; IN.y = e.clientY; IN.moved = true; } });
    var up = function () { press(false); }; cat.addEventListener('pointerup', up); cat.addEventListener('pointercancel', up); cat.addEventListener('lostpointercapture', up);
    window.addEventListener('keydown', function (e) {
      if (!sceneOn) return;
      if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) press(true); }
      if (ph === 'choice' && !e.repeat) { if (e.code === 'Digit1' || e.code === 'Numpad1') choose(true); else if (e.code === 'Digit2' || e.code === 'Numpad2') choose(false); }
      if (e.code === 'ArrowLeft') IN.kx = -1; if (e.code === 'ArrowRight') IN.kx = 1; if (e.code === 'ArrowUp') IN.ky = -1; if (e.code === 'ArrowDown') IN.ky = 1;
    });
    window.addEventListener('keyup', function (e) {
      if (e.code === 'Space') press(false);
      if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') IN.kx = 0; if (e.code === 'ArrowUp' || e.code === 'ArrowDown') IN.ky = 0;
    });
    return ui;
  }
  function radioLine(t, secs) {
    var u = buildUI(); u.rs.textContent = t; u.radio.classList.add('on'); u.radioT = secs || (2.4 + t.length * 0.06);
    sfx('squelch'); brig('radio', t); try { if (ch) ch.say(Math.min(6, t.length / 14)); } catch (e) { }
  }
  function flash(t, secs) { var u = buildUI(); u.msg.textContent = t; u.msg.classList.add('on'); u.msgT = secs || 1.4; }
  function show(el, on) { if (el) el.classList.toggle('on', !!on); }

  // ------------------------------------------------------------------ inmatning för fisket
  var IN = { x: 0, y: 0, down: false, moved: false, kx: 0, ky: 0, charge: 0, chT: 0 };
  function press(on) {
    if (on === IN.down) return; IN.down = on;
    if (ph === 'aim') { if (on) { IN.chT = 0; IN.charge = 0; } else if (IN.chT > 0.05) doCast(IN.charge, null); }
  }

  // ------------------------------------------------------------------ fasernas manus
  var SCRIPT = {
    intro: [
      [0.4, function () { radioLine('Test, test. Hör ni mig? Ronny här, live från skrovet!'); }],
      [3.2, function () { P.waveW = 1; }],
      [4.2, function () { radioLine('Vinkar till publiken! Hej kapten! Hej hela besättningen!'); }],
      [6.4, function () { P.waveW = 0; }],
      [7.0, function () { radioLine('Det här är för er därinne. Och för alla stjärnor som aldrig fått höra en riktig ballad.'); P.playW = 1; }],
      [9.5, function () { ada('Ljud kan inte färdas genom vakuum, det behöver luft. Det du hör är hans dräktradio: mikrofonen sitter i hjälmen. Saxen har han fått tät med en egen adapter. Fråga inte.', { tone: 'science', key: 'ronnyeva:vac' }); }],
      [18.0, function () { droneGo(); }],
      [18.6, function () { ada('Varning: en obemannad fraktdrönare kommer rakt mot nosen. Den flyger på autopilot och ser oss inte.', { tone: 'warn', priority: true }); }],
      [19.8, function () { P.playW = 0; radioLine('Är det där… en drönare? Hallå! Det här är en privat konsert!', 2.4); }]
    ],
    drift: [
      [0.8, function () { radioLine('Eh. Kapten? Linan… linan sitter inte fast längre.'); }],
      [4.0, function () { radioLine('Jag snurrar! Jag snurrar, och det är inte ens i takt!'); }],
      [7.2, function () { ada('Ronny driver bort från skeppet. Magnetlinan i nosen, fiskelinan, når honom om vi är snabba. Du bestämmer, kapten.', { tone: 'warn', priority: true }); }],
      [8.2, function () { setPhase('choice'); }]
    ],
    saved: [
      [0.3, function () { sfx('win'); radioLine('Jag lever! Jag LEVER! Kapten, du fiskar som en gud. Jag är en torsk i rymddräkt, men en lycklig torsk.', 4.6); }],
      [5.2, function () { ada('Han har tagit tag i handtaget vid slussen. Nit möter honom med en filt och en kopp kaffe.', { tone: 'ok', priority: true }); }],
      [8.2, function () { radioLine('Det räcker med riktiga stjärnor för i dag. Tillbaka till studion. Tack, kapten. På riktigt.', 4); }],
      [12.5, function () { finish('rescued'); }]
    ],
    lost: [
      [0.4, function () { ada(chose ? 'Uppfattat. Jag håller radiokanalen öppen.' : 'Han är utom räckhåll för linan. Du försökte, kapten. Jag håller radiokanalen öppen.', { tone: 'info', priority: true }); }],
      [3.0, function () { P.flailW = 0; radioLine('Kapten? Det är okej. Jag har alltid undrat hur långt en ton räcker här ute.', 4.5); }],
      [8.0, function () { radioLine('Mössan får ligga kvar på kojen. Den trivs där. Och säg till Nit att hon håller takten bättre än hon tror.', 5.2); }],
      [14.0, function () { radioLine('En sista. För er. Under riktiga stjärnor.', 3); }],
      [16.0, function () { P.playW = 1; ballad(); }],
      [31.0, function () { crackle(0.7); flash('SIGNALEN SVAGNAR', 2.2); }],
      [35.0, function () { jz('stop'); show(ui && ui.lost, true); crackle(0.35); }],
      [37.5, function () { crackle(0); }],
      [39.0, function () { ada('Signalen är borta, kapten.', { tone: 'info', priority: true }); }],
      [44.0, function () { finish('lost'); }]
    ]
  };
  function setPhase(p) { ph = p; phT = 0; evI = 0; }
  function runScript(dt) {
    phT += dt; var s = SCRIPT[ph]; if (!s) return;
    while (evI < s.length && phT >= s[evI][0]) { var f = s[evI++][1]; try { f(); } catch (e) { fail('script.' + ph, e); } if (!SCRIPT[ph] || s !== SCRIPT[ph]) break; }
  }

  // ------------------------------------------------------------------ början: efter andra samtalet
  var watchItem = null, seatLabel = null;
  function shipPlace() { return HR.places && HR.places.get ? HR.places.get('ship') : null; }
  function beginLeaving(quiet) {
    if (sceneOn || SV.outcome === 'lost' && !quiet) return;
    SV.pending = 1; persist(); setPhase('leaving'); seatT = 0; standT = 0; reminds = 0;
    var inShip = HR.walk && HR.walk.active && HR.walk.place && HR.walk.place.id === 'ship';
    if (!quiet && inShip && HR.brig && !brig('away')) {
      brig('say', 'Vet du vad, kapten? Jag har alltid velat spela under riktiga stjärnor. Inte genom en ruta. På riktigt.');
      setTimeout(function () { if (ph === 'leaving' && !brig('away')) brig('say', 'Jag lånar en dräkt i slussen. Tillbaka efter en låt!'); }, 4800);
      setTimeout(function () { brig('leave', function () { askSeat(); }); }, 2600);
    } else { brig('away', true); askSeat(); }
  }
  function askSeat() {
    if (ph !== 'leaving') return;
    var flight = HR.state.mode === 'flight' && !(HR.walk && HR.walk.active);
    if (!flight) ada('Kapten, Ronny har lånat en rymddräkt och går ut genom luftslussen. Sätt dig i pilotstolen, så ser du honom genom rutan.', { tone: 'info', priority: true });
    var u = buildUI(); u.op.textContent = 'Ronny går ut på skrovet för att spela under stjärnorna. Sätt dig i pilotstolen och titta genom rutan.'; show(u.obj, !flight);
    var p = shipPlace(); if (p && p.interact) for (var i = 0; i < p.interact.length; i++) { var it = p.interact[i]; if (it && it.id === 'seat') { if (seatLabel == null) seatLabel = it.label; it.label = 'Se Ronny genom rutan'; watchItem = it; } }
  }
  function clearAsk() {
    if (ui) show(ui.obj, false);
    if (watchItem && seatLabel != null) watchItem.label = seatLabel; watchItem = null; seatLabel = null;
  }
  function seat() {
    if (HR.state.mode === 'flight' && !(HR.walk && HR.walk.active)) return true;
    if (HR.walk && HR.walk.place && HR.walk.place.id === 'ship' && HR.ship && HR.ship.sit) { try { HR.ship.sit(); return true; } catch (e) { fail('sit', e); } }
    toast('Gå tillbaka till skeppet och sätt dig i pilotstolen.', 'warn'); return false;
  }
  function leavingTick(dt) {
    var S = HR.state, flight = S.started && S.mode === 'flight' && !(HR.walk && HR.walk.active) && !S.modal && !(HR.landing && HR.landing.current);
    if (flight) { seatT += dt; if (ui) show(ui.obj, false); if (seatT > 1.2) startScene(); return; }
    seatT = 0;
    if (ui && !ui.obj.classList.contains('on') && HR.walk && HR.walk.place && HR.walk.place.id === 'ship') show(ui.obj, true);
    if (HR.walk && HR.walk.active && HR.walk.place && HR.walk.place.id === 'ship') {
      standT += dt;
      if (standT > 60 && reminds < 4) { standT = 0; reminds++; ada(['Ronny väntar ute på nosen, kapten. Pilotstolen är längst fram i cockpit.', 'Han står fortfarande därute och värmer upp. Sätt dig i stolen så ser du honom.', 'Kapten? Konserten börjar när du sitter i pilotstolen.', 'Ronny frågar över radion om publiken har kommit än. Pilotstolen, kapten.'][reminds - 1], { tone: 'info' }); }
    }
  }

  // ------------------------------------------------------------------ själva scenen
  function lockCtl(on) {
    if (on) { if (!ctlLock) { ctlLock = true; } HR.state.control = false; try { HR.flyTo(null); } catch (e) { } }
    else if (ctlLock) { ctlLock = false; if (!HR.state.modal) HR.state.control = true; }
  }
  function startScene() {
    if (sceneOn) return;
    if (!build()) { fail('scene', new Error('kunde inte bygga scenen')); finish('rescued', true); return; }
    clearAsk();
    sceneOn = true; attempts = 0; chose = false;
    if (!SV.pending) { SV.pending = 1; persist(); }
    brig('away', true);
    HR.scene.add(G); placeG();
    // Ronny "kliver upp" på nosen från sidan av skrovet
    R.set(-2.2, -1.6, -5.0); RV.set(0, 0, 0); W.set(0, 0, 0); piv.quaternion.setFromEuler(new THREE.Euler(0.3, PI + 0.6, -0.4)); piv.position.copy(R);
    P.play = 0; P.wave = 0; P.flail = 0; P.playW = 0; P.waveW = 0; P.flailW = 0;
    if (ch) { ch.group.visible = true; try { ch.setState('float'); ch.setMood('happy'); } catch (e) { } }
    tether.pinA = tether.pinB = true; beltPos(belt); tether.init(ANCHOR, belt, 0.6); tRib.mesh.visible = true;
    fRib.mesh.visible = false; head.visible = false; drone.visible = false; sparks.visible = false;
    jazzWas = !!jz('playing'); styleWas = jz('style');
    jz('radio', true); if (!jazzWas) jz('start');
    lockCtl(true);
    setPhase('intro'); P.climb = 0;
    emit('ronnyeva:start', {});
  }
  function placeG() { if (!G) return; G.position.copy(HR.player.position); G.quaternion.copy(HR.player.quaternion); G.updateMatrixWorld(true); }
  function beltPos(out) { return out.copy(R); }

  // drönaren: kurva genom linans mitt
  var DR = { on: false, t: 0, dur: 4.2, hitAt: 0.55, curve: null, hit: false };
  function droneGo() {
    var mid = V(0, 0, 0), k = 10; mid.set(tether.p[k * 3], tether.p[k * 3 + 1], tether.p[k * 3 + 2]);
    DR.curve = new THREE.CatmullRomCurve3([V(9, 3.5, -18), V(4.5, 1.2, -9.5), mid.clone().add(V(1.2, 0.15, -0.4)), mid, V(-2.2, -0.5, -3.2), V(-9, 0.6, -5.5), V(-18, 2.5, -9)]);
    DR.on = true; DR.t = 0; DR.hit = false; drone.visible = true; sfx('drone');
    var best = 1e9; for (var i = 0; i <= 80; i++) { DR.curve.getPointAt(i / 80, tmp); var dd = tmp.distanceToSquared(mid); if (dd < best) { best = dd; DR.hitAt = i / 80; } }
  }
  function droneTick(dt) {
    if (!DR.on) return;
    DR.t += dt / DR.dur; var k = clamp(DR.t, 0, 1);
    DR.curve.getPointAt(k, drone.position); DR.curve.getTangentAt(Math.min(0.999, k + 0.001), tmp);
    tmp2.copy(drone.position).add(tmp); drone.lookAt(G.localToWorld(tmp3.copy(tmp2))); drone.rotateY(PI);
    droneLamp.material.opacity = Math.sin(DR.t * 40) > 0 ? 1 : 0.15;
    for (var i = 0; i < droneJets.length; i++) droneJets[i].material.opacity = 0.6 + rnd() * 0.4;
    if (!DR.hit && k >= DR.hitAt) { DR.hit = true; snap(); }
    if (DR.t >= 1) { DR.on = false; drone.visible = false; }
  }
  function snap() {
    var k = 10; tmp.set(tether.p[k * 3], tether.p[k * 3 + 1], tether.p[k * 3 + 2]);
    tether.cut = k; tether.pinB = true; tether.kick(k, -0.12, 0.08, 0.05); tether.kick(k + 1, -0.15, 0.1, -0.05); tether.kick(k - 2, 0.05, 0.12, 0); tether.kick(k + 3, -0.1, -0.08, 0.06);
    burst(tmp); sfx('snap'); sfx('sparks');
    try { HR.post.params.shake = Math.max(HR.post.params.shake || 0, 0.15); } catch (e) { }
    try { if (navigator.vibrate) navigator.vibrate([60, 40, 90]); } catch (e) { }
    // Ronny knuffas loss: långsamt snurrande, bort från skeppet
    RV.set(-0.06, 0.05, -0.34); W.set(0.5, 0.75, 0.3);
    P.playW = 0; P.waveW = 0; P.flailW = 1; if (ch) try { ch.setState('float'); ch.setMood('worried'); } catch (e) { }
    jz('stop'); crackle(0.25);
    emit('ronnyeva:snap', {});
    setPhase('drift');
  }
  function choose(rescue) {
    if (ph !== 'choice' && ph !== 'drift') return false;
    show(ui && ui.choice, false);
    emit('ronnyeva:choice', { rescue: !!rescue });
    if (rescue) { setPhase('aim'); IN.charge = 0; IN.down = false; IN.chT = 0; IN.x = HR.view ? HR.view.w / 2 : innerWidth / 2; IN.y = HR.view ? HR.view.h * 0.45 : innerHeight * 0.45; IN.moved = false;
      ada(HR.isTouch ? 'Fiskelinan är redo. Sikta på Ronny, håll fingret nere för att ladda och släpp när mätaren når den gula markeringen.' : 'Fiskelinan är redo. Sikta på Ronny med musen, håll nere (eller Mellanslag) och släpp när mätaren når den gula markeringen.', { tone: 'ok', priority: true });
      radioLine('Fiske?! Okej. Jag spelar död fisk. Nej vänta, fel uttryck.', 3.2);
    } else { chose = true; startLost(); }
    return true;
  }
  function startLost() { setPhase('lost'); hideFish(); crackle(0.18); RV.multiplyScalar(1.2); W.multiplyScalar(0.5); }

  // ------------------------------------------------------------------ rymdfisket
  var F = { from: V(0, 0, 0), to: V(0, 0, 0), ctrl: V(0, 0, 0), t: 0, dur: 1, hit: false, power: 0, tension: 0.4, red: 0, spikeT: 2, reel: 0, clickAcc: 0, why: '' };
  var proj = V(0, 0, 0);
  function ronnyScreen(out) { if (!piv) return null; tmp.copy(R); G.localToWorld(tmp); var p = HR.project ? HR.project(tmp) : null; if (!p) return null; out.x = p.x; out.y = p.y; out.behind = p.behind; return out; }
  var RS = { x: 0, y: 0, behind: false };
  function dist() { return R.distanceTo(LAUNCH); }
  function needPower() { return clamp(dist() / MAXR, 0.05, 1); }
  function aimTol() { var h = HR.view ? HR.view.h : innerHeight; return Math.max(64, h * 0.1) + (HR.isTouch ? 20 : 0); }
  function doCast(power, target) {
    if (ph !== 'aim') return;
    var d = dist(), np = needPower(), err = power - np, rs = ronnyScreen(RS), off = rs ? Math.hypot(rs.x - IN.x, rs.y - IN.y) : 999, okA = !rs.behind && off < aimTol(), okP = Math.abs(err) < (HR.isTouch ? 0.15 : 0.12);
    if (target === 'hit') { okA = okP = true; }
    F.hit = okA && okP; F.power = power; F.why = F.hit ? '' : !okA ? 'Bredvid!' : err < 0 ? 'För kort!' : 'För långt!';
    F.from.copy(LAUNCH);
    if (F.hit) F.to.copy(R).addScaledVector(RV, 0.6 + d * 0.02);
    else {                                                     // mot siktet, på avståndet kraften ger
      var cam = HR.camera, v = tmp.set((IN.x / (HR.view ? HR.view.w : innerWidth)) * 2 - 1, -(IN.y / (HR.view ? HR.view.h : innerHeight)) * 2 + 1, 0.5).unproject(cam);
      v.sub(cam.position).normalize(); tmp2.copy(cam.position).addScaledVector(v, Math.max(3, power * MAXR)); F.to.copy(G.worldToLocal(tmp2));
    }
    F.ctrl.copy(F.from).lerp(F.to, 0.5); F.ctrl.y += 0.6 + F.from.distanceTo(F.to) * 0.08;
    F.t = 0; F.dur = 0.45 + F.from.distanceTo(F.to) * 0.028; head.visible = true; fRib.mesh.visible = true;
    sfx('whoosh'); attempts++;
    emit('ronnyeva:cast', { power: +power.toFixed(3), hit: F.hit });
    setPhase('cast');
  }
  function bez(t, out) { var a = 1 - t; out.set(a * a * F.from.x + 2 * a * t * F.ctrl.x + t * t * F.to.x, a * a * F.from.y + 2 * a * t * F.ctrl.y + t * t * F.to.y, a * a * F.from.z + 2 * a * t * F.ctrl.z + t * t * F.to.z); return out; }
  function lineTo(endV, sag) {
    var n = fRib.n, p = fRib.pts;
    tmp3.copy(F.from).lerp(endV, 0.5); tmp3.y -= sag; tmp3.x += sag * 0.3;
    for (var i = 0; i < n; i++) { var t = i / (n - 1), a = 1 - t;
      p[i * 3] = a * a * F.from.x + 2 * a * t * tmp3.x + t * t * endV.x; p[i * 3 + 1] = a * a * F.from.y + 2 * a * t * tmp3.y + t * t * endV.y; p[i * 3 + 2] = a * a * F.from.z + 2 * a * t * tmp3.z + t * t * endV.z; }
    fRib.update();
  }
  function hook() {
    setPhase('reel'); F.tension = 0.45; F.red = 0; F.spikeT = 1.6 + rnd(); F.clickAcc = 0; head.visible = true;
    sfx('clank'); flash('KROKAD!', 1.3);
    radioLine(attempts > 1 ? 'Där satt den! Magneten sitter på ryggsäcken. Dra, kapten, men varsamt!' : 'Den satt! Den satt på första kastet! Dra, kapten, men varsamt!', 3.2);
    W.multiplyScalar(0.6);
    emit('ronnyeva:hook', {});
  }
  function lineSnap() {
    sfx('snap'); flash('LINAN GICK AV!', 1.6); burst(head.position);
    tmp.copy(R).sub(LAUNCH).normalize(); R.addScaledVector(tmp, 2.2); RV.addScaledVector(tmp, 0.05); W.set(0.6 + rnd() * 0.4, 0.9, 0.4);
    head.visible = false; fRib.mesh.visible = false;
    radioLine(['Aj! Den gick av! Okej, igen. Jag står still. Eller, jag snurrar still.', 'Linan! Kapten, lite mjukare! Som en ballad, inte som bebop!', 'Ny chans! Jag tror på dig. Jag har inget val, men jag tror på dig.'][Math.min(2, attempts - 1)], 3.2);
    setPhase('aim'); IN.down = false; IN.chT = 0; IN.charge = 0;
  }
  function hideFish() { if (head) head.visible = false; if (fRib) fRib.mesh.visible = false; if (!ui) return; show(ui.cat, false); show(ui.ret, false); show(ui.hud, false); show(ui.ten, false); show(ui.tenL, false); show(ui.tag, false); }
  var hudT = 0;
  function fishTick(dt) {
    var u = buildUI(), fishing = ph === 'aim' || ph === 'cast' || ph === 'reel' || ph === 'retract';
    show(u.cat, fishing); show(u.hud, fishing); show(u.ret, ph === 'aim'); show(u.ten, ph === 'reel'); show(u.tenL, ph === 'reel');
    var rs = ronnyScreen(RS), d = dist();
    if (rs && !rs.behind && (fishing || ph === 'choice')) { u.tag.style.left = rs.x + 'px'; u.tag.style.top = (rs.y - 34) + 'px'; show(u.tag, true); } else show(u.tag, false);
    if (!fishing) return;
    // för långt bort: förlorad
    if (d > MAXD + (ph === 'reel' ? 2 : 0)) { hideFish(); chose = false; startLost(); return; }
    if (ph === 'aim') {
      if (IN.kx || IN.ky) { IN.x = clamp(IN.x + IN.kx * 420 * dt, 0, HR.view.w); IN.y = clamp(IN.y + IN.ky * 420 * dt, 0, HR.view.h); IN.moved = true; }
      if (!IN.moved && rs && !rs.behind) { IN.x = damp(IN.x, rs.x, 1.5, dt); IN.y = damp(IN.y, rs.y, 1.5, dt); }   // tangentbord utan mus: siktet söker sig mot honom
      if (IN.down) { IN.chT += dt; IN.charge = 0.5 - 0.5 * Math.cos(IN.chT * 2.4); }
      u.ret.style.left = IN.x + 'px'; u.ret.style.top = IN.y + 'px';
      if (u.arc) u.arc.setAttribute('stroke-dashoffset', String(226 * (1 - IN.charge)));
      u.pwi.style.width = (IN.charge * 100).toFixed(1) + '%'; u.pwu.style.left = (needPower() * 100).toFixed(1) + '%';
      launcherAim(rs);
    } else if (ph === 'cast') {
      F.t += dt / F.dur; var k = clamp(F.t, 0, 1); bez(k, head.position); lineTo(head.position, 0.15 * (1 - k));
      if (F.hit) { F.to.copy(R); }                               // magneten söker sig mot ryggsäcken
      if (k >= 1) { if (F.hit) hook(); else { sfx('miss'); flash(F.why || 'Miss!', 1.2); F.t = 0; setPhase('retract'); } }
    } else if (ph === 'reel') {
      var hold = IN.down;
      F.tension += (hold ? 0.36 + Math.min(0.2, W.length() * 0.08) : -0.55) * dt;
      F.spikeT -= dt; if (F.spikeT <= 0) { F.spikeT = 1.2 + rnd() * 1.6; F.tension += 0.1 + rnd() * 0.17; W.x += (rnd() - 0.5) * 0.6; }
      F.tension = clamp(F.tension, 0, 1);
      var inG = F.tension >= 0.3 && F.tension <= 0.82, red = F.tension > 0.9;
      tmp.copy(LAUNCH).sub(R); var dd = tmp.length(); tmp.multiplyScalar(1 / (dd || 1));
      var sp = 0;
      if (hold && F.tension >= 0.3 && !red) sp = F.tension > 0.82 ? 2.3 : 1.7;
      if (sp > 0) { R.addScaledVector(tmp, sp * dt); F.clickAcc += sp * dt; if (F.clickAcc > 0.3) { F.clickAcc = 0; sfx('click'); } if (launcher) launcher.userData.drum.rotation.x += sp * dt * 6; }
      else if (F.tension < 0.3) R.addScaledVector(tmp, -0.22 * dt);           // slak lina: han glider undan
      W.multiplyScalar(Math.exp(-0.25 * dt));
      if (red) { F.red += dt; if (F.red > 1.15) { lineSnap(); return; } } else F.red = Math.max(0, F.red - dt * 2);
      head.position.copy(R); lineTo(R, (1 - F.tension) * Math.min(1.2, dd * 0.12));
      fRib.mesh.material.color.setHex(red ? 0xff6a5a : inG ? 0x7dffb0 : 0x6fe6ff);
      u.tm.style.top = ((1 - F.tension) * 100).toFixed(1) + '%'; u.tm.style.background = red ? '#ff6a5a' : inG ? '#7dffb0' : '#fff';
      if (dd < 1.6) { hideFish(); head.visible = false; fRib.mesh.visible = false; setPhase('saved'); RV.set(0, 0, 0); W.set(0, 0, 0); P.flailW = 0; if (ch) try { ch.setMood('happy'); } catch (e) { } return; }
      launcherAim(rs);
    }
    if (ph === 'retract') return;
    hudT -= dt; if (hudT <= 0) { hudT = 0.2;
      var txt = ph === 'reel' ? (F.tension > 0.9 ? 'Släpp! Linan håller inte!' : F.tension < 0.3 ? (HR.isTouch ? 'Håll fingret nere för att rulla in.' : 'Håll nere musknappen eller Mellanslag för att rulla in.') : 'Bra! Håll spänningen i det gröna.') + ' · ' + d.toFixed(1).replace('.', ',') + ' m'
        : (HR.isTouch ? 'Sikta på Ronny, håll och släpp vid den gula markeringen.' : 'Sikta med musen (eller piltangenterna), håll nere och släpp vid den gula markeringen.') + ' · ' + d.toFixed(0) + ' m · kast ' + (attempts + 1);
      if (txt !== u.hudTxt) { u.hudTxt = txt; u.hs.textContent = txt; }
      u.pw.style.display = ph === 'reel' ? 'none' : '';
    }
  }
  function retractTick(dt) {
    F.t += dt / 0.8; var k = clamp(F.t, 0, 1); head.position.lerpVectors(F.to, F.from, k * k); lineTo(head.position, 0.05);
    if (k >= 1) { head.visible = false; fRib.mesh.visible = false; setPhase('aim'); IN.chT = 0; IN.charge = 0; }
  }
  function launcherAim(rs) { if (!launcher) return; tmp.copy(R); launcher.lookAt(G.localToWorld(tmp)); void rs; }

  // ------------------------------------------------------------------ slut
  function ballad() {
    var st = jz('styles') || [], has = false; for (var i = 0; i < st.length; i++) if (st[i] && st[i].id === 'ballad') has = true;
    if (has) jz('style', 'ballad'); jz('radio', true); jz('start'); crackle(0.22);
  }
  function finish(outcome, quiet) {
    var lost = outcome === 'lost';
    SV.outcome = lost ? 'lost' : 'rescued'; SV.pending = 0; SV.chose = lost && chose ? 1 : 0;
    if (lost) SV.everLost = 1; else SV.everRescued = 1;
    persist();
    teardown();
    if (lost) {
      jz('stop');
      brig('away', true); brig('mementos', true);
      try { if (HR.flags) HR.flags.set('ronny-lost', true); if (chose && HR.flags) HR.flags.set('ronny-let-drift', true); } catch (e) { }
      try { if (chose && HR.rep && HR.rep.add) HR.rep.add('crew', -8, 'Lät Ronny driva bort'); } catch (e) { }
      try { if (HR.codex && HR.codex.unlock) HR.codex.unlock('tystnaden'); } catch (e) { }
      if (!quiet) setTimeout(function () { ada(chose ? 'Tove vill inte prata med dig just nu. Briggen är tom.' : 'Briggen är tom. Hans saxlåda står kvar.', { tone: 'info' }); }, 3500);
    } else {
      brig('away', false); brig('mementos', false);
      if (jazzWas) { if (!jz('playing')) jz('start'); } else jz('stop');
      try { if (HR.flags) { HR.flags.set('ronny-rescued', true); HR.flags.set('ronny-lost', false); } } catch (e) { }
      if (!quiet) {
        try { if (HR.inv && HR.inv.add) HR.inv.add('credits', 150, { silent: true }); } catch (e) { }
        try { if (HR.addScore) HR.addScore(250); } catch (e) { }
        try { if (HR.rep && HR.rep.add) HR.rep.add('crew', 6, 'Fiskade upp Ronny'); } catch (e) { }
        try { if (HR.codex && HR.codex.unlock) HR.codex.unlock('rymdfiskare'); } catch (e) { }
        toast('Ronny är räddad · +150 kr · +250 poäng', 'ok');
        setTimeout(function () { ada('Tove på internradion: "Snyggt fiskat, kapten. Rullen ska få extra olja."', { tone: 'ok' }); }, 3000);
      }
    }
    jz('radio', false);
    addMenu();
    emit('ronnyeva:end', { outcome: lost ? 'lost' : 'rescued', chose: lost && chose });
  }
  function teardown() {
    sceneOn = false; DR.on = false; setPhase(SV.outcome ? 'done' : 'idle');
    hideFish(); clearAsk();
    if (ui) { show(ui.choice, false); show(ui.radio, false); show(ui.lost, false); show(ui.msg, false); }
    if (G && G.parent) G.parent.remove(G);
    crackle(0); lockCtl(false); brig('hush');
  }

  // ------------------------------------------------------------------ bildruta: Ronny, linan, drönaren
  var lookV = V(0, 0, 0), qx = new THREE.Quaternion(), EU = new THREE.Euler();
  function sceneTick(dt) {
    placeG();
    lockCtl(true);
    try { HR.player.velocity.multiplyScalar(Math.exp(-3 * dt)); } catch (e) { }
    P.play = damp(P.play, P.playW || 0, 2.5, dt); P.wave = damp(P.wave, P.waveW || 0, 4, dt); P.flail = damp(P.flail, P.flailW || 0, 2, dt);
    // Ronnys rörelse
    if (ph === 'intro') {
      P.climb = Math.min(1, (P.climb || 0) + dt / 2.6); var c = P.climb, e = c * c * (3 - 2 * c);
      R.set(-2.2 + (STAND.x + 2.2) * e, -1.6 + (STAND.y + 1.6) * e + Math.sin(c * PI) * 0.5, -5.0 + (STAND.z + 5.0) * e);
      var yw = PI + 0.6 * (1 - e) - 0.15 * e + (P.play > 0.05 ? Math.sin(phT * 0.9) * 0.08 * P.play : 0);
      piv.rotation.set(0.3 * (1 - e), yw, -0.4 * (1 - e));
      if (c >= 1 && ch && ch.state === 'float') try { ch.setState('idle'); } catch (x) { }
    } else if (ph === 'saved') {
      // in mot rullen, sedan längs skrovet bort mot slussen
      if (phT < 1.2) R.lerp(LAUNCH, 1 - Math.exp(-3 * dt)); else { R.x = damp(R.x, -3.4, 0.9, dt); R.y = damp(R.y, -1.15, 1.2, dt); R.z = damp(R.z, -1.6, 0.9, dt); }
      piv.quaternion.slerp(qx.setFromEuler(EU.set(0.2, -PI * 0.4, 0)), 1 - Math.exp(-1.5 * dt));
      if (phT > 4.5 && ch) ch.group.visible = false;
      if (phT < 1.2) { fRib.mesh.visible = true; head.visible = false; lineTo(R, 0.05); } else fRib.mesh.visible = false;
    } else if (ph !== 'idle' && ph !== 'leaving') {
      var spd = ph === 'choice' ? 0.3 : ph === 'lost' ? 1 + Math.min(4, phT * 0.06) : ph === 'reel' ? 0 : 1;
      R.addScaledVector(RV, dt * spd);
      if (ph === 'lost') RV.y += dt * 0.004;
      if (W.lengthSq() > 1e-6) { var a = W.length() * dt; qx.setFromAxisAngle(tmp.copy(W).normalize(), a); piv.quaternion.premultiply(qx); }
      if (ph === 'lost' && phT > 36 && ch) ch.group.visible = false;
    }
    piv.position.copy(R);
    if (ch) { lookV.copy(HR.camera.position); piv.updateMatrixWorld(true); piv.worldToLocal(lookV); try { ch.lookAt(ph === 'lost' && phT > 20 ? null : lookV); } catch (e) { } }
    // säkerhetslinan
    beltPos(belt);
    if (tRib.mesh.visible) {
      if (tether.cut >= 0) tether.pinB = true;
      tether.step(dt, ANCHOR, belt, tether.cut >= 0 ? 0.9 : 1.8);
      if (tether.cut >= 0 && R.distanceTo(ANCHOR) > 12) tRib.mesh.visible = false;
      var p = tether.p, n = tether.n; for (var i = 0; i < n * 3; i++) tRib.pts[i] = p[i];
      if (tether.cut >= 0) { cutRibbons(); } else tRib.update();
    }
    droneTick(dt);
    if (sp && sp.life > 0) {
      sp.life -= dt * 0.9; var pa = sparks.geometry.attributes.position.array;
      for (var s = 0; s < sp.n * 3; s++) pa[s] += sp.v[s] * dt;
      sparks.geometry.attributes.position.needsUpdate = true; sparks.material.opacity = Math.max(0, sp.life); if (sp.life <= 0) sparks.visible = false;
    }
    if (ph === 'lost' && phT > 33) { /* tyst */ } else if (AU.crkLvl > 0 && rnd() < dt * 2.5) noisePop();
  }
  var tB = null;
  function cutRibbons() {
    // två bitar: från öglan till snittet, från snittet till Ronny (andra bandet byggs vid behov)
    var k = tether.cut + 1, n = tether.n;
    if (!tB) { tB = new Ribbon(n, 0.035, tRib.mesh.material); G.add(tB.mesh); }
    tB.mesh.visible = tRib.mesh.visible;
    for (var i = 0; i < n; i++) { var j = Math.min(n - 1, k + i); tB.pts[i * 3] = tether.p[j * 3]; tB.pts[i * 3 + 1] = tether.p[j * 3 + 1]; tB.pts[i * 3 + 2] = tether.p[j * 3 + 2]; }
    tB.update(n - k); tRib.update(k);
  }
  function noisePop() { var c = AU.ctx; if (!c || muted()) return; try { noiseHit(c, c.currentTime + 0.01, 0.03 + rnd() * 0.05, 'bandpass', 1500 + rnd() * 2500, 1, 0.05 * AU.crkLvl * 3); } catch (e) { } }

  // ------------------------------------------------------------------ menyn: spela om scenen
  var menuOn = false;
  function addMenu() {
    if (menuOn || !HR.menu || typeof HR.menu.add !== 'function' || !SV.outcome) return;
    try { HR.menu.add({ id: 'ronnyeva', label: 'Spela om scenen', icon: '🎷', sub: 'Ronnys rymdpromenad', help: 'Spelar om Ronnys rymdpromenad från början, så att du kan prova det andra slutet.', onClick: function () { replay(); } }); menuOn = true; }
    catch (e) { fail('menu', e); }
  }
  function removeMenu() { if (!menuOn) return; menuOn = false; try { if (HR.menu && HR.menu.remove) HR.menu.remove('ronnyeva'); } catch (e) { } }
  function replay() {
    if (sceneOn) return false;
    SV.outcome = null; SV.chose = 0; SV.talks = Math.max(2, SV.talks); persist(); removeMenu();
    brig('mementos', false);
    try { if (HR.flags) { HR.flags.set('ronny-lost', false); } } catch (e) { }
    beginLeaving(true);
    ada('Ronny har redan dräkten på sig och står i slussen. Sätt dig i pilotstolen när du är redo.', { tone: 'info', priority: true });
    return true;
  }
  function reset() {
    if (sceneOn) teardown();
    jz('radio', false);
    SV = { talks: 0, everRescued: SV.everRescued || 0, everLost: SV.everLost || 0 }; persist();
    setPhase('idle'); clearAsk(); removeMenu();
    brig('away', false); brig('mementos', false);
    return true;
  }

  // ------------------------------------------------------------------ API
  HR.ronnyeva = {
    start: function () {
      try {
        if (sceneOn) return true;
        if (SV.outcome) { SV.outcome = null; persist(); removeMenu(); brig('mementos', false); }
        var flight = HR.state.mode === 'flight' && !(HR.walk && HR.walk.active);
        if (flight) { SV.pending = 1; persist(); startScene(); } else beginLeaving(false);
        return true;
      } catch (e) { fail('start', e); return false; }
    },
    state: function () { return { phase: ph, t: +phT.toFixed(2), scene: sceneOn, talks: SV.talks, pending: !!SV.pending, outcome: SV.outcome || null, dist: sceneOn ? +dist().toFixed(2) : null, tension: +F.tension.toFixed(3), attempts: attempts, power: +IN.charge.toFixed(3), need: sceneOn ? +needPower().toFixed(3) : null, control: HR.state.control }; },
    choose: function (r) { try { if (ph === 'intro' || ph === 'drift') { if (ph === 'intro') { snap(); } setPhase('choice'); show(buildUI().choice, true); } return choose(r); } catch (e) { fail('choose', e); return false; } },
    cast: function (arg) {
      try {
        if (ph !== 'aim') return false;
        var rs = ronnyScreen(RS);
        if (arg && typeof arg === 'object' && isFinite(arg.x)) { IN.x = arg.x; IN.y = arg.y; doCast(arg.power != null ? arg.power : needPower(), null); }
        else if (typeof arg === 'number') { if (rs) { IN.x = rs.x; IN.y = rs.y; } doCast(arg, null); }
        else { if (rs) { IN.x = rs.x; IN.y = rs.y; } doCast(needPower(), 'hit'); }
        return true;
      } catch (e) { fail('cast', e); return false; }
    },
    _forceHook: function () { try { if (ph === 'aim' || ph === 'cast' || ph === 'retract') { F.from.copy(LAUNCH); fRib.mesh.visible = true; hook(); return true; } } catch (e) { fail('hook', e); } return false; },
    _hold: function (on) { press(!!on); },
    _tension: function (v) { if (isFinite(v)) F.tension = clamp(+v, 0, 1); return F.tension; },
    reset: reset, replay: replay,
    outcome: function () { return SV.outcome || null; },
    gone: function () { return SV.outcome === 'lost'; },
    brigState: function () { return SV.outcome === 'lost' ? 'gone' : (SV.pending || sceneOn || ph === 'leaving') ? 'away' : null; }
  };

  // ------------------------------------------------------------------ modul
  HR.register({
    id: 'ronnyeva',
    init: function () {
      var on = function (n, f) { HR.bus.on(n, function (e) { try { f(e || {}); } catch (err) { fail(n, err); } }); };
      on('dialog:close', function (e) {
        if (!e.tree || e.tree.id !== 'brig-ronny' || (e.reason !== 'end' && e.reason !== 'closed')) return;
        if (SV.outcome || SV.pending || sceneOn || ph !== 'idle') return;
        SV.talks = (SV.talks | 0) + 1; persist();
        if (SV.talks >= 2) setTimeout(function () { if (ph === 'idle' && !SV.outcome) beginLeaving(false); }, 900);
      });
      on('ronnyeva:bucket', function () { sfx('thud'); });
      on('place:enter', function (e) { if (e.place && e.place.id === 'ship' && ph === 'leaving' && ui && !sceneOn) show(ui.obj, true); });
      on('start', function () { if (SV.pending && !SV.outcome && ph === 'idle') { setPhase('leaving'); setTimeout(askSeat, 4000); } addMenu(); });
      addMenu();
    },
    update: function (dt) {
      if (typeof S_pauseSaid === 'undefined') S_pauseSaid = false;
      try {
        if (ui) {
          if (ui.radioT > 0) { ui.radioT -= dt; if (ui.radioT <= 0) show(ui.radio, false); }
          if (ui.msgT > 0) { ui.msgT -= dt; if (ui.msgT <= 0) show(ui.msg, false); }
        }
        if (ph === 'leaving') { leavingTick(dt); return; }
        if (!sceneOn) return;
        if (HR.state.mode !== 'flight') {   // spelaren reste sig mitt i scenen: pausa tills hen sitter igen
          if (!S_pauseSaid) { S_pauseSaid = true; try { HR.say && HR.say('Kapten! Ronny är ute på nosen. Sätt dig i stolen igen – vi behöver dig vid rutan.', { key: 'ronnyeva:pause', force: true }); } catch (e) { } }
          if (ui && ui.choice) show(ui.choice, false);
          return;
        }
        S_pauseSaid = false;
        runScript(dt);
        if (!sceneOn) return;
        if (ph === 'choice' && ui && !ui.choice.classList.contains('on')) show(ui.choice, true);
        if (ph === 'retract') retractTick(dt);
        sceneTick(dt);
        fishTick(dt);
        if (ph === 'drift' || ph === 'choice') { if (dist() > 22) { show(ui && ui.choice, false); chose = false; startLost(); } }
      } catch (e) { fail('update', e); }
    }
  });
})();
