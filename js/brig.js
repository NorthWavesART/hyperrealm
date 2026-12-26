/* Hyperrealm — brig.js  (modul-id 'brig')
   Fripassageraren i skeppets arrest: tenorsaxofonisten Ronny "Rymdröret" Rörblad. Han blev påkommen i en
   låda märkt "Diverse rymdskrot", och valde själv arresten "för akustiken". Dörren är inte låst. Han får mat
   genom luckan, vatten ur en droppflaska ("droppet") och kaffe. Han lider inte: han trivs.

   Figuren byggs med HR.chars (mössa, solglasögon, lös skjorta med uppkavlade ärmar) + en procedurell
   tenorsax (böjd mässingskropp, klocka, klaffar, S-böjd hals, munstycke, halsrem). Armarna läggs med en
   liten tvåbens-IK ovanpå chars-animationen, så händerna sitter på saxen.
   Läggs i plats 'ship' vid 'place:enter' på HR.ship.brig {x,y,z,yaw,door(open?),bounds} (skeppsmodulen
   bygger cellen). Saknas HR.ship.brig byggs en enkel reservcell i cockpitens bakre styrbordshörn.

   ============================== API ==============================
   HR.brig = { npc (HR.chars-figuren eller null), free() -> bool, isFree() -> bool (är ute på promenad),
               feed(kind 'food'|'coffee'|'water') -> bool, request(styleId) -> bool, talk() }
   ANIMATION  gungar i takt (HR.jazz.beat()), lyfter saxen och gungar när HR.jazz.saxOn(), vilar saxen i
              remmen och knäpper med fingrarna/nickar när pianot tar solot, smuttar/äter när han fått något.
   LJUD       HR.jazz.setSource(saxklockans världsposition) varje bildruta medan han står i skeppet,
              setSource(null) när spelaren lämnar skeppet.
   INTERACT   'brig' (från skeppsmodulen, märks om till "Prata med saxofonisten") eller egen 'brig:sax'
              som följer honom (även på promenad). Telefon: ANVÄND-knappen.
   HÄNDELSER  'brig:feed' {kind}   'brig:free' {}   'brig:request' {style}   (+ 'brig:back' {} när han gått in igen)
   SPARAT     HR.save 'brig' = { met, fed:{food,coffee,water}, freed, req }
   RYMDPROMENADEN (ronnyeva.js)  HR.brig.away(on) göm/visa honom (är ute / borta), leave(cb) går ut ur cellen och
              försvinner mot korridoren, say(text) pratbubbla + röst, radio(text) bara röst, mementos(on) mössan och
              saxlådan på kojen, body (kroppsparametrarna), buildSax(). Samtalet får en rad efter räddningen.
   ================================================================= */
(function () {
  'use strict';
  var HR = window.HR; if (!HR || !HR.THREE) return;
  var THREE = HR.THREE;
  var PI = Math.PI, TAU = PI * 2;
  var NAME = 'Ronny Rörblad', SHORT = 'Ronny';
  var S = (HR.save && HR.save.get('brig', null)) || {};
  if (!S.fed || typeof S.fed !== 'object') S.fed = { food: 0, coffee: 0, water: 0 };
  S.freed = S.freed | 0;
  function save() { try { if (HR.save) HR.save.set('brig', S); } catch (e) { } }
  function emit(n, p) { try { HR.bus.emit(n, p || {}); } catch (e) { } }
  function fail(w, e) { if (HR.fail) HR.fail('brig.' + w, e); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function damp(a, b, l, dt) { return a + (b - a) * (1 - Math.exp(-l * dt)); }
  function hyp(x, z) { return Math.sqrt(x * x + z * z); }
  function rnd() { return Math.random(); }
  function pick(a) { return a[(Math.random() * a.length) | 0]; }

  // ------------------------------------------------------------------ jazzmotorn (vaktad)
  var J = {
    ok: function () { return !!(HR.jazz && typeof HR.jazz.playing === 'function'); },
    playing: function () { try { return J.ok() && !!HR.jazz.playing(); } catch (e) { return false; } },
    beat: function () { try { if (J.ok() && HR.jazz.beat) { var b = +HR.jazz.beat(); if (isFinite(b)) return b; } } catch (e) { } return now * 1.6; },
    saxOn: function () { try { return J.ok() && !!(HR.jazz.saxOn && HR.jazz.saxOn()); } catch (e) { return false; } },
    level: function () { try { var l = J.ok() && HR.jazz.level ? +HR.jazz.level() : 0; return isFinite(l) ? clamp(l, 0, 1) : 0; } catch (e) { return 0; } },
    styles: function () { try { var s = J.ok() && HR.jazz.styles ? HR.jazz.styles() : []; return Array.isArray(s) ? s.filter(function (x) { return x && x.id; }) : []; } catch (e) { return []; } },
    style: function (id) { try { return J.ok() && HR.jazz.style ? HR.jazz.style(id) : null; } catch (e) { return null; } },
    start: function () { try { if (J.ok() && HR.jazz.start) HR.jazz.start(); } catch (e) { fail('jazz.start', e); } },
    stop: function () { try { if (J.ok() && HR.jazz.stop) HR.jazz.stop(); } catch (e) { fail('jazz.stop', e); } },
    src: function (v) { try { if (HR.jazz && HR.jazz.setSource) HR.jazz.setSource(v); } catch (e) { } }
  };
  function styleName(id) { var s = J.styles(); for (var i = 0; i < s.length; i++) if (s[i].id === id) return s[i].name || id; return id; }

  // ------------------------------------------------------------------ material
  var MATS = null;
  function mats() {
    if (MATS) return MATS;
    var std = function (c, m, r, e) { return new THREE.MeshStandardMaterial({ color: c, metalness: m, roughness: r, emissive: e || 0x000000 }); };
    MATS = {
      brass: std(0xe0aa3e, 0.55, 0.32, 0x3a2405), brassDk: std(0xa8741f, 0.6, 0.4, 0x241503),
      pearl: std(0xf4ead8, 0.05, 0.3, 0x2a2620), black: std(0x121214, 0.2, 0.45), strap: std(0x2b1d14, 0.0, 0.85, 0x0a0604),
      knit: std(0x2f8f86, 0.0, 0.95, 0x06140f), knit2: std(0xe7b13c, 0.0, 0.95, 0x1a1205),
      lens: std(0x0b0b10, 0.6, 0.12, 0x000000), frame: std(0x1a1a1c, 0.4, 0.4),
      mug: std(0xe9e3d6, 0.0, 0.5, 0x15130f), coffee: std(0x3a2214, 0.0, 0.3), bread: std(0xd9a65b, 0.0, 0.8, 0x1a1006),
      cheese: std(0xf2cf55, 0.0, 0.6, 0x1a1404), leaf: std(0x5fae3e, 0.0, 0.7), bottle: new THREE.MeshStandardMaterial({ color: 0xa8e2ff, metalness: 0.0, roughness: 0.15, transparent: true, opacity: 0.55, emissive: 0x0a1a22 }),
      cap: std(0x3d7fd9, 0.1, 0.5)
    };
    return MATS;
  }
  function mesh(g, m, x, y, z, rx, ry, rz) { var o = new THREE.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0); if (rx || ry || rz) o.rotation.set(rx || 0, ry || 0, rz || 0); return o; }
  function cylBetween(a, b, r0, r1, m, segs) {
    var d = new THREE.Vector3().subVectors(b, a), L = d.length();
    var g = new THREE.CylinderGeometry(r1, r0, L, segs || 10, 1, true); var o = new THREE.Mesh(g, m);
    o.position.copy(a).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return o;
  }

  // ------------------------------------------------------------------ tenorsaxen (egen ram: munstyckets spets i origo, kroppen nedåt -Y, framåt -Z)
  var SAX = { bell: new THREE.Vector3(0, -0.40, -0.40), handL: new THREE.Vector3(-0.045, -0.25, -0.13), handR: new THREE.Vector3(0.05, -0.50, -0.14), ring: new THREE.Vector3(0, -0.2, -0.15) };
  function buildSax() {
    var M = mats(), g = new THREE.Group(); g.name = 'brig:sax';
    var low = HR.lowPower;
    // munstycke + ligatur
    g.add(cylBetween(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.012, -0.07), 0.006, 0.011, M.black, 10));
    g.add(mesh(new THREE.TorusGeometry(0.0115, 0.0025, 5, 12), M.brass, 0, -0.01, -0.055, 1.4, 0, 0));
    // S-böjd hals
    var neck = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.012, -0.068), new THREE.Vector3(0, -0.03, -0.12), new THREE.Vector3(0, -0.075, -0.165), new THREE.Vector3(0, -0.13, -0.18)]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(neck, low ? 10 : 18, 0.011, 8, false), M.brass));
    g.add(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.05, 5), M.brass, 0.012, -0.06, -0.14, 0.9, 0, 0));   // oktavklaff
    // kroppen (konisk)
    g.add(cylBetween(new THREE.Vector3(0, -0.125, -0.18), new THREE.Vector3(0, -0.64, -0.2), 0.017, 0.04, M.brass, low ? 12 : 18));
    g.add(mesh(new THREE.TorusGeometry(0.019, 0.004, 6, 14), M.brassDk, 0, -0.13, -0.18, PI / 2, 0, 0));
    // bågen (U) och klockdelen
    var bow = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.62, -0.2), new THREE.Vector3(0, -0.71, -0.215), new THREE.Vector3(0, -0.735, -0.29), new THREE.Vector3(0, -0.70, -0.36), new THREE.Vector3(0, -0.62, -0.385)]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(bow, low ? 10 : 18, 0.041, 12, false), M.brass));
    g.add(cylBetween(new THREE.Vector3(0, -0.625, -0.385), new THREE.Vector3(0, -0.47, -0.395), 0.041, 0.05, M.brass, 14));
    // klockan (svängd lathe)
    var pts = []; for (var i = 0; i <= 10; i++) { var k = i / 10; pts.push(new THREE.Vector2(0.05 + 0.04 * Math.pow(k, 2.2), k * 0.075)); }
    var bell = new THREE.Mesh(new THREE.LatheGeometry(pts, low ? 14 : 22), M.brass); bell.material.side = THREE.DoubleSide;
    bell.position.set(0, -0.47, -0.395); bell.rotation.x = -0.12; g.add(bell);
    g.add(mesh(new THREE.TorusGeometry(0.09, 0.005, 6, low ? 16 : 26), M.brassDk, 0, -0.397, -0.404, PI / 2 - 0.12, 0, 0));
    var inner = mesh(new THREE.CircleGeometry(0.05, 14), M.black, 0, -0.47, -0.395, -PI / 2 - 0.12, 0, 0); g.add(inner);
    // klaffar: pärlknappar på spelarsidan, stora klaffkuddar på sidan, en stång längs kroppen
    var pearlG = new THREE.CylinderGeometry(0.0075, 0.0075, 0.006, 10), padG = new THREE.CylinderGeometry(0.016, 0.016, 0.008, 12);
    var keysY = [-0.2, -0.235, -0.27, -0.36, -0.40, -0.44];
    keysY.forEach(function (y, n) { var z = -0.18 - 0.02 * ((y + 0.125) / -0.515); var p = mesh(pearlG, M.pearl, -0.004, y, z + 0.03 + (n > 2 ? 0.004 : 0), PI / 2, 0, 0); g.add(p);
      g.add(mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.03, 4), M.brass, -0.004, y, z + 0.018, PI / 2, 0, 0)); });
    [-0.17, -0.3, -0.38, -0.48, -0.56].forEach(function (y, n) { var r = 0.022 + n * 0.005; g.add(mesh(padG, M.brassDk, (n % 2 ? 1 : -1) * (r + 0.01), y, -0.19, 0, 0, PI / 2)); });
    g.add(cylBetween(new THREE.Vector3(0.024, -0.16, -0.17), new THREE.Vector3(0.042, -0.6, -0.19), 0.0025, 0.0025, M.brass, 4));
    g.add(cylBetween(new THREE.Vector3(-0.024, -0.16, -0.17), new THREE.Vector3(-0.042, -0.6, -0.19), 0.0025, 0.0025, M.brass, 4));
    g.add(mesh(new THREE.TorusGeometry(0.03, 0.003, 4, 10, PI), M.brass, 0, -0.6, -0.17, 0, 0, PI));  // tumvila/skydd
    g.add(mesh(new THREE.TorusGeometry(0.008, 0.002, 4, 8), M.brass, SAX.ring.x, SAX.ring.y, SAX.ring.z, 0, PI / 2, 0));  // remring
    if (low && HR.mergeStatic) HR.mergeStatic(g);   // Quest/mobil: ~32 delar -> en mesh per material (samma utseende)
    return g;
  }

  // ------------------------------------------------------------------ figuren
  var BODY = { base: 'human-colonist', plan: 'humanoid', human: true, heightM: 1.79, build: 'average', headScale: 1, eyeSize: 1, eyeColor: '#4a3524',
    skin: '#b27a55', skin2: '#7d5036', outfit: 'coverall', outfitColor: '#b1462e', accent: '#f2c14e', hair: 'none', hairColor: '#2a1a12', features: ['bare-arms'] };
  var ch = null, built = null, atts = [], sax = null, strapA = null, strapB = null, held = {}, bunkG = null;
  var tmpM = new THREE.Matrix4(), tmpM2 = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion();
  var v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), bellW = new THREE.Vector3();
  var A1 = new THREE.Vector3(), A2 = new THREE.Vector3(), A3 = new THREE.Vector3(), B1 = new THREE.Vector3(), B2 = new THREE.Vector3(), B3 = new THREE.Vector3();
  var MA = new THREE.Matrix4(), MB = new THREE.Matrix4(), XAX = new THREE.Vector3(1, 0, 0);
  var saxM = new THREE.Matrix4(), saxPos = new THREE.Vector3(), saxQ = new THREE.Quaternion(), saxE = new THREE.Euler(), ONE = new THREE.Vector3(1, 1, 1);
  var mouthC = new THREE.Vector3(), chestInv = new THREE.Matrix4();

  // tillstånd för poserna (alla 0..1, mjukt)
  var P = { play: 0, ik: 0, snap: 0, eat: 0, lift: 0, hold: null, holdT: 0, sipT: 0 };

  function makeChar() {
    var c = HR.chars.make(BODY, { seed: 21, name: NAME, vary: false, lod: 'off' });
    if (!c || !c.group || !c.rig || !c.inner) return c;
    var M = mats(), meta = c.meta || {}, hH = meta.hH || 0.24, f = meta.face || { ex: 0.035, ey: hH * 0.5, ez: -0.09 };
    var hw = 0.335 * hH, hd = 0.41 * hH;
    // mössa (fäst i huvudbenet)
    var hat = new THREE.Group();
    var cap = mesh(new THREE.SphereGeometry(1, 18, 10, 0, TAU, 0, PI * 0.56), M.knit); cap.scale.set(hw * 1.2, hH * 0.56, hd * 1.16); cap.position.set(0, hH * 0.56, hd * 0.06); hat.add(cap);
    var rim = mesh(new THREE.CylinderGeometry(1, 1.02, 1, 18, 1, true), M.knit2); rim.scale.set(hw * 1.24, hH * 0.13, hd * 1.2); rim.position.set(0, hH * 0.6, hd * 0.06); hat.add(rim);
    hat.add(mesh(new THREE.SphereGeometry(hH * 0.12, 8, 6), M.knit2, 0, hH * 1.14, hd * 0.12));
    attach(c, 'head', hat, null);
    // runda solglasögon
    var gl = new THREE.Group(), lr = Math.max(0.017, hH * 0.085), ez = f.ez - (f.er || 0.014) - 0.012, ex = f.ex, ey = f.ey + hH * 0.01;
    [-1, 1].forEach(function (s) {
      gl.add(mesh(new THREE.CircleGeometry(lr, 14), M.lens, s * ex, ey, ez - 0.002, 0, s * 0.12 + PI, 0));
      gl.add(mesh(new THREE.TorusGeometry(lr, 0.0024, 5, 16), M.frame, s * ex, ey, ez, 0, s * 0.12, 0));
      gl.add(cylBetween(new THREE.Vector3(s * (ex + lr), ey, ez + 0.004), new THREE.Vector3(s * hw * 1.04, ey + 0.004, ez * 0.1), 0.0018, 0.0018, M.frame, 4));
    });
    gl.add(cylBetween(new THREE.Vector3(-ex + lr, ey + 0.004, ez - 0.002), new THREE.Vector3(ex - lr, ey + 0.004, ez - 0.002), 0.002, 0.002, M.frame, 4));
    attach(c, 'head', gl, null);
    // saxen (ram räknas om varje bildruta i brösthöjd)
    sax = buildSax(); attach(c, 'chest', sax, saxM);
    // halsrem: två remmar från remringen upp runt nacken
    strapA = cylBetween(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), 0.006, 0.006, M.strap, 5); strapB = strapA.clone();
    [strapA, strapB].forEach(function (s) { s.matrixAutoUpdate = false; c.inner.add(s); });
    var collar = mesh(new THREE.TorusGeometry(0.075, 0.007, 5, 16), M.strap); collar.scale.set(1, 1.1, 1);
    var collarG = new THREE.Group(); collar.rotation.x = PI / 2 - 0.25; collar.position.set(0, 0.225 * (meta.u || 1.8) * 0.97, 0.005); collarG.add(collar); attach(c, 'chest', collarG, null);
    // saker att hålla i vänster hand
    var mug = new THREE.Group(); mug.add(mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.085, 14), M.mug)); mug.add(mesh(new THREE.CircleGeometry(0.032, 12), M.coffee, 0, 0.038, 0, -PI / 2, 0, 0));
    mug.add(mesh(new THREE.TorusGeometry(0.022, 0.006, 5, 10), M.mug, 0.04, 0, 0)); held.coffee = mug;
    var sw = new THREE.Group(); sw.add(mesh(new THREE.BoxGeometry(0.1, 0.018, 0.075), M.bread, 0, -0.016, 0)); sw.add(mesh(new THREE.BoxGeometry(0.104, 0.008, 0.079), M.cheese, 0, -0.003, 0));
    sw.add(mesh(new THREE.BoxGeometry(0.11, 0.005, 0.082), M.leaf, 0, 0.003, 0)); sw.add(mesh(new THREE.BoxGeometry(0.1, 0.018, 0.075), M.bread, 0, 0.014, 0)); held.food = sw;
    var bt = new THREE.Group(); bt.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.15, 12), M.bottle)); bt.add(mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.03, 10), M.cap, 0, 0.088, 0));
    bt.add(mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.03, 6), M.cap, 0, 0.115, 0)); held.water = bt;
    ['coffee', 'food', 'water'].forEach(function (k) { var o = new THREE.Group(); held[k].rotation.set(PI / 2, 0, 0); held[k].position.set(0, -0.08, -0.03); o.add(held[k]); o.visible = false; held[k] = o; attach(c, 'handL', o, null); });
    // egen tick: kör chars-animationen, lägg våra poser ovanpå, räkna om benuniformerna
    var proto = Object.getPrototypeOf(c), base = proto && proto._tick;
    if (typeof base === 'function') c._tick = function (dt, force) { base.call(this, dt, force); try { overlay(this, clamp(+dt || 0, 0, 0.1)); } catch (e) { fail('overlay', e); } };
    return c;
  }
  function attach(c, boneName, obj, mat) { obj.matrixAutoUpdate = false; c.inner.add(obj); atts.push({ bone: c.rig.map[boneName], obj: obj, m: mat }); }

  // ------------------------------------------------------------------ tvåbens-IK (målpunkt i bröstets rum)
  var ikQ = new THREE.Quaternion();
  function solveArm(c, side, target, elbowHint, w, handRot) {
    if (w < 0.002) return;
    var n = side > 0 ? 'R' : 'L', ua = c.rig.map['uArm' + n], fa = c.rig.map['fArm' + n], hd = c.rig.map['hand' + n]; if (!ua || !fa || !hd) return;
    var LA = fa.position.length(), LF = hd.position.length();
    v1.subVectors(target, ua.position); var d = v1.length();
    d = clamp(d, Math.abs(LA - LF) + 0.01, (LA + LF) * 0.985);
    var cosE = clamp((LA * LA + LF * LF - d * d) / (2 * LA * LF), -1, 1), bend = PI - Math.acos(cosE);
    // lokal ram: handen med armbågen böjd 'bend' runt X
    A1.set(0, -LA - LF * Math.cos(bend), -LF * Math.sin(bend)).normalize(); A2.copy(XAX); A3.crossVectors(A1, A2);
    B1.copy(v1).normalize();
    v2.copy(elbowHint).addScaledVector(B1, -elbowHint.dot(B1)); if (v2.lengthSq() < 1e-6) v2.set(side * 0.3, -1, 0.3);
    v2.normalize(); B2.crossVectors(v2, B1).normalize(); B3.crossVectors(B1, B2);
    MA.makeBasis(A1, A2, A3); MB.makeBasis(B1, B2, B3); MA.transpose(); MB.multiply(MA); ikQ.setFromRotationMatrix(MB);
    ua.quaternion.slerp(ikQ, w);
    fa.rotation.x = fa.rotation.x + (bend - fa.rotation.x) * w; fa.rotation.y *= (1 - w); fa.rotation.z *= (1 - w);
    if (handRot) { hd.rotation.set(hd.rotation.x + (handRot[0] - hd.rotation.x) * w, hd.rotation.y + (handRot[1] - hd.rotation.y) * w, hd.rotation.z + (handRot[2] - hd.rotation.z) * w); }
  }

  // ------------------------------------------------------------------ poser ovanpå chars-animationen
  var HINT_R = new THREE.Vector3(0.5, -0.6, 0.55), HINT_L = new THREE.Vector3(-0.85, -0.5, 0.3), HINT_SNAP = new THREE.Vector3(0.6, -0.7, 0.3), HINT_EAT = new THREE.Vector3(-0.6, -0.8, 0.2);
  var tL = new THREE.Vector3(), tR = new THREE.Vector3();
  var lastBeat = 0, saxLast = -99;
  function overlay(c, dt) {
    var map = c.rig.map, beat = J.beat(), playing = J.playing(), lvl = J.level();
    if (playing && J.saxOn()) saxLast = now; var saxOn = playing && now - saxLast < 1.4;   // håll saxen uppe över korta pauser mellan fraser
    var walking = !!(walk && walk.moving) || (stroll.s === 'out' || stroll.s === 'in'), talking = dlgOpen() && HR.dialog.current && (HR.dialog.current() || {}).npc === c;
    var want = walking || talking ? 0 : saxOn && !P.hold ? 1 : 0;
    P.play = damp(P.play, want, want > P.play ? 3.2 : 2.2, dt);
    P.snap = damp(P.snap, (!walking && !talking && playing && !saxOn && !P.hold) ? 1 : 0, 3, dt);
    P.eat = damp(P.eat, (!walking && P.hold) ? 1 : 0, 3, dt);
    P.ik = damp(P.ik, walking ? 0 : 1, 4, dt);
    var groove = playing ? 1 : 0.25, ph = beat * PI, frac = beat - Math.floor(beat), pulse = Math.exp(-frac * 6);
    // gung i takt: höften åt ena hållet per slag, bröstet tillbaka, nick på varje slag
    var pel = map.pelvis, chest = map.chest, neck = map.neck, head = map.head;
    var sway = Math.sin(ph) * (0.045 + 0.03 * lvl) * groove * (1 - 0.6 * P.eat) * (walking ? 0 : 1);
    if (pel) { pel.rotation.z += sway; pel.position.y -= (0.012 + 0.01 * P.play) * pulse * groove * (walking ? 0 : 1); }
    if (chest) { chest.rotation.z -= sway * 0.7; chest.rotation.x += -0.1 * P.play * (0.4 + lvl) + 0.03 * P.play * pulse + P.eat * 0.03; chest.rotation.y += 0.05 * Math.sin(ph * 0.5) * P.play; }
    if (neck) neck.rotation.x += (0.07 * pulse * groove * (1 - P.play)) + 0.06 * P.play;
    if (head) { head.rotation.x += 0.08 * P.snap * pulse - 0.02 * P.play; head.rotation.z += 0.05 * P.snap * Math.sin(ph); }
    c.rig.root.updateMatrixWorld(true);
    // munnen i bröstets rum
    var jaw = map.jaw || map.head;
    chestInv.copy(chest.matrixWorld).invert(); mouthC.setFromMatrixPosition(jaw.matrixWorld).applyMatrix4(chestInv);
    // saxens ram: spela (munstycket i munnen) <-> vila i remmen
    var pw = P.play, u = (c.meta && c.meta.u) || 1.79;
    saxPos.set(0.02 * (1 - pw) + 0.004, mouthC.y * pw + (0.17 * u * 0.55) * (1 - pw), (mouthC.z - 0.012) * pw + (-0.125) * (1 - pw));
    saxE.set(0.1 * pw + 0.32 * (1 - pw) + 0.04 * Math.sin(ph) * pw, -0.25 * pw - 0.35 * (1 - pw), 0.4 * pw + 0.62 * (1 - pw) + 0.03 * Math.sin(ph * 0.5) * pw);
    saxQ.setFromEuler(saxE); saxM.compose(saxPos, saxQ, ONE);
    // händerna
    var ikW = P.ik;
    // höger: på saxen (spelar / vilar), eller knäpper med fingrarna när pianot har solot
    tR.copy(SAX.handR).applyMatrix4(saxM);
    if (P.snap > 0.01) { v3.set(0.24, 0.13 + 0.03 * pulse, -0.15); tR.lerp(v3, P.snap); }
    solveArm(c, 1, tR, P.snap > 0.5 ? HINT_SNAP : HINT_R, ikW * Math.max(pw, P.snap, 0.65 * (1 - P.eat)), [0.15 - 0.6 * P.snap * pulse, 0.5 - 0.5 * P.snap, -0.3 * P.snap]);
    // vänster: övre greppet, eller äter/dricker
    tL.copy(SAX.handL).applyMatrix4(saxM);
    if (P.eat > 0.01) {
      P.sipT += dt; var cyc = (P.sipT % 3.6) / 3.6, up = cyc < 0.35 ? Math.sin(cyc / 0.35 * PI) : 0; P.lift = up;
      v3.set(mouthC.x - 0.04, mouthC.y - 0.06, mouthC.z - 0.1); v4.set(-0.12, 0.12, -0.22); v4.lerp(v3, up); tL.lerp(v4, P.eat);
    }
    solveArm(c, -1, tL, P.eat > 0.5 ? HINT_EAT : HINT_L, ikW * Math.max(pw, P.eat, 0.7 * (1 - P.snap)), [0.25 + 0.4 * P.eat * P.lift, -0.6 * (1 - P.eat), 0.2]);
    c.rig.root.updateMatrixWorld(true);
    // benuniformer (samma layout som chars.js)
    var bones = c.rig.bones, U = c.uB, i, o;
    for (i = 0; i < bones.length; i++) { var m = bones[i].matrixWorld.elements; o = i * 12;
      U[o] = m[0]; U[o + 1] = m[4]; U[o + 2] = m[8]; U[o + 3] = m[12]; U[o + 4] = m[1]; U[o + 5] = m[5]; U[o + 6] = m[9]; U[o + 7] = m[13]; U[o + 8] = m[2]; U[o + 9] = m[6]; U[o + 10] = m[10]; U[o + 11] = m[14]; }
    // tillbehör följer sina ben
    for (i = 0; i < atts.length; i++) { var a = atts[i]; if (!a.bone) continue; a.obj.matrix.copy(a.bone.matrixWorld); if (a.m) a.obj.matrix.multiply(a.m); a.obj.matrixWorldNeedsUpdate = true; }
    // remmen: från remringen till båda sidor av kragen
    if (strapA && chest) { v3.copy(SAX.ring).applyMatrix4(saxM).applyMatrix4(chest.matrixWorld);
      strapTo(strapA, v3, v4.set(-0.07, 0.225 * u * 0.97 + 0.01, -0.03).applyMatrix4(chest.matrixWorld));
      strapTo(strapB, v3, v4.set(0.07, 0.225 * u * 0.97 + 0.01, -0.03).applyMatrix4(chest.matrixWorld)); }
    if (playing && Math.floor(beat) !== lastBeat) lastBeat = Math.floor(beat);
  }
  var UPV = new THREE.Vector3(0, 1, 0);
  function strapTo(o, a, b) { v2.subVectors(b, a); var L = v2.length(); tmpQ.setFromUnitVectors(UPV, v2.normalize()); v1.copy(a).add(b).multiplyScalar(0.5); o.matrix.compose(v1, tmpQ, v4.set(1, Math.max(0.01, L), 1)); o.matrixWorldNeedsUpdate = true; }

  // ------------------------------------------------------------------ cellen: skeppets (HR.ship.brig) eller reservcell
  var cell = null, fb = null;
  function shipBrig() { var b = HR.ship && HR.ship.brig; return (b && isFinite(+b.x) && isFinite(+b.z)) ? b : null; }
  function resolveCell(place) {
    var b = shipBrig();
    if (b) {
      var bd = b.bounds || { minX: b.x - 0.7, maxX: b.x + 0.7, minZ: b.z - 0.7, maxZ: b.z + 0.7 };
      return { x: +b.x, y: +b.y || 0, z: +b.z, yaw: +b.yaw || 0, bounds: bd, door: function (o) { try { return b.door ? b.door(o) : false; } catch (e) { fail('door', e); return false; } }, exit: b.exit || b.doorPos || null, fb: false };
    }
    return buildFallback(place);
  }
  function buildFallback(place) {
    if (fb && fb.group && fb.group.parent === place.group) return fb.cell;
    var M = mats(), g = new THREE.Group(); g.name = 'brig:fallback';
    var X0 = 1.15, X1 = 2.45, Z0 = -11.65, Z1 = -10.05, H = 2.15;
    var glass = new THREE.MeshStandardMaterial({ color: 0x9fd8ff, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.18, emissive: 0x0b2030, depthWrite: false, side: THREE.DoubleSide });
    var frame = new THREE.MeshStandardMaterial({ color: 0x5a6472, metalness: 0.6, roughness: 0.45, emissive: 0x0b0d10 });
    var warm = new THREE.MeshStandardMaterial({ color: 0x3a2a20, metalness: 0.0, roughness: 0.9, emissive: 0x120904 });
    // golvmatta (varm), väggar av glas (norr) + dörr (väster), ramar
    g.add(mesh(new THREE.BoxGeometry(X1 - X0, 0.01, Z1 - Z0), warm, (X0 + X1) / 2, 0.006, (Z0 + Z1) / 2));
    g.add(mesh(new THREE.PlaneGeometry(X1 - X0, H), glass, (X0 + X1) / 2, H / 2, Z0));
    var dz0 = -11.05, dz1 = -10.15;
    g.add(mesh(new THREE.PlaneGeometry(dz0 - Z0, H), glass, X0, H / 2, (Z0 + dz0) / 2, 0, PI / 2, 0));
    var doorM = mesh(new THREE.PlaneGeometry(dz1 - dz0, H - 0.05), glass, X0, H / 2, (dz0 + dz1) / 2, 0, PI / 2, 0); g.add(doorM);
    [[X0, Z0], [X1, Z0], [X0, dz0], [X0, Z1]].forEach(function (p) { g.add(mesh(new THREE.BoxGeometry(0.06, H, 0.06), frame, p[0], H / 2, p[1])); });
    g.add(mesh(new THREE.BoxGeometry(X1 - X0, 0.06, 0.06), frame, (X0 + X1) / 2, H, Z0)); g.add(mesh(new THREE.BoxGeometry(0.06, 0.06, Z1 - Z0), frame, X0, H, (Z0 + Z1) / 2));
    // brits, pall, lampa, droppflaska, skylt
    g.add(mesh(new THREE.BoxGeometry(0.55, 0.08, 1.3), frame, X1 - 0.3, 0.42, (Z0 + Z1) / 2 + 0.05)); g.add(mesh(new THREE.BoxGeometry(0.5, 0.08, 1.25), M.knit, X1 - 0.3, 0.49, (Z0 + Z1) / 2 + 0.05));
    g.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.04, 12), frame, X0 + 0.45, 0.44, Z0 + 0.35)); g.add(mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.42, 6), frame, X0 + 0.45, 0.21, Z0 + 0.35));
    var lamp = mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffc87a }), (X0 + X1) / 2, H - 0.12, (Z0 + Z1) / 2); g.add(lamp);
    var drip = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.2, 10), M.bottle, X1 - 0.06, 1.25, Z0 + 0.4); g.add(drip); g.add(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.08, 4), M.cap, X1 - 0.06, 1.11, Z0 + 0.4));
    var cv = document.createElement('canvas'); cv.width = 256; cv.height = 96; var x = cv.getContext('2d');
    x.fillStyle = '#1a1410'; x.fillRect(0, 0, 256, 96); x.strokeStyle = '#ffb347'; x.lineWidth = 6; x.strokeRect(5, 5, 246, 86);
    x.fillStyle = '#ffcf7a'; x.font = 'bold 46px sans-serif'; x.textAlign = 'center'; x.fillText('BRIGG', 128, 52); x.font = '20px sans-serif'; x.fillStyle = '#d9c2a0'; x.fillText('(olåst · bra akustik)', 128, 80);
    var tex = new THREE.CanvasTexture(cv); var sign = mesh(new THREE.PlaneGeometry(0.6, 0.225), new THREE.MeshBasicMaterial({ map: tex, transparent: true }), X0 - 0.035, H - 0.2, (Z0 + dz0) / 2, 0, -PI / 2, 0); g.add(sign);
    place.group.add(g);
    var cols = place.colliders = place.colliders || [];
    var wallN = [X0, 0, Z0 - 0.04, X1, H, Z0 + 0.04], wallW = [X0 - 0.04, 0, Z0, X0 + 0.04, H, dz0], doorC = [X0 - 0.04, 0, dz0, X0 + 0.04, H, dz1], back = [X0 - 0.04, 0, dz1, X0 + 0.04, H, Z1];
    cols.push(wallN, wallW, back, doorC);
    var open = false;
    var c = { x: (X0 + X1) / 2 - 0.05, y: 0, z: (Z0 + Z1) / 2 + 0.1, yaw: PI / 2 + 0.25, bounds: { minX: X0, maxX: X1, minZ: Z0, maxZ: Z1 }, exit: { x: X0 - 0.55, z: (dz0 + dz1) / 2 }, fb: true,
      door: function (o) { if (o == null) return open; o = !!o; if (o === open) return open; open = o; doorM.visible = !o; var i = cols.indexOf(doorC); if (o && i >= 0) cols.splice(i, 1); else if (!o && i < 0) cols.push(doorC); emit('ship:brig', { open: o, fallback: true }); return open; } };
    fb = { group: g, cell: c };
    return c;
  }
  // utgång: punkt strax utanför cellen som går att nå i rak linje från hans plats när dörren är öppen
  function exitPoint(place) {
    var c = cell; if (!c) return null;
    if (c.exit && isFinite(+c.exit.x)) return { x: +c.exit.x, z: +c.exit.z };
    var b = c.bounds, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, cand = [], cols = (place && place.colliders) || [];
    for (var f = 0; f < 4; f++) for (var s = -1; s <= 1; s++) {
      var x, z; if (f === 0) { x = b.minX - 0.55; z = cz + s * (b.maxZ - b.minZ) * 0.28; } else if (f === 1) { x = b.maxX + 0.55; z = cz + s * (b.maxZ - b.minZ) * 0.28; }
      else if (f === 2) { z = b.minZ - 0.55; x = cx + s * (b.maxX - b.minX) * 0.28; } else { z = b.maxZ + 0.55; x = cx + s * (b.maxX - b.minX) * 0.28; }
      var dc = hyp(x - 0, z - (-12.5));
      cand.push({ x: x, z: z, sc: dc + (clearLine(cols, c.x, c.z, x, z) ? 0 : 100) + (clearLine(cols, x, z, x, z) ? 0 : 50) });
    }
    cand.sort(function (a, b2) { return a.sc - b2.sc; });
    return cand[0];
  }
  function clearLine(cols, ax, az, bx, bz) {
    var n = Math.max(2, Math.ceil(hyp(bx - ax, bz - az) / 0.08));
    for (var i = 0; i <= n; i++) { var k = i / n, x = ax + (bx - ax) * k, z = az + (bz - az) * k;
      for (var j = 0; j < cols.length; j++) { var q = cols[j]; if (!q || q[4] < 0.4 || q[1] > 1.4) continue; if (x > q[0] - 0.12 && x < q[3] + 0.12 && z > q[2] - 0.12 && z < q[5] + 0.12) return false; } }
    return true;
  }

  // ------------------------------------------------------------------ placering
  var walk = null, item = null, shipItem = null, label = null, now = 0;
  function inShip() { var w = HR.walk; return !!(w && w.active && w.place && built && w.place === built.place && ch && ch.group.parent === built.place.group); }
  function dlgOpen() { return !!(HR.dialog && HR.dialog.isOpen && HR.dialog.isOpen()); }
  function place(p) {
    if (!p || !p.group || !HR.chars || !HR.chars.make) return;
    if (!ch) { ch = makeChar(); if (!ch || !ch.group) { ch = null; return; } }
    cell = resolveCell(p);
    if (!built || built.group !== p.group) {
      p.group.add(ch.group);
      if (walk && walk.dispose) { try { walk.dispose(); } catch (e) { } }
      walk = HR.chars.walker ? HR.chars.walker(ch, { speed: 0.85, avoidPlayer: true, turn: 5 }) : null;
      built = { place: p, group: p.group };
    }
    home();
    // samtalspunkt: skeppets 'brig' om den finns, annars vår egen (följer honom)
    var list = p.interact = p.interact || [];
    shipItem = null; for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === 'brig') shipItem = list[i];
    if (shipItem) { shipItem.label = 'Prata med saxofonisten'; }
    var rv = null; try { rv = HR.ronnyeva && HR.ronnyeva.brigState ? HR.ronnyeva.brigState() : null; } catch (e) { rv = null; }
    if (rv || away) setAway(!!rv); mementos(rv === 'gone');
    if (!item) item = { id: 'brig:sax', position: new THREE.Vector3(), radius: 2.6, label: 'Prata med saxofonisten', onUse: function () { talk(); },
      enabled: function () { return !!ch && ch.group.visible && !dlgOpen() && (!shipItem || stroll.s !== 'home'); } };
    if (list.indexOf(item) < 0) list.push(item);
    greetT = 2.5;
  }
  var away = false, mem = null;
  function home() {
    if (!ch || !cell) return;
    if (away) { stroll.s = 'away'; if (walk) walk.stop(); ch.group.visible = false; return; }
    stroll.s = 'home'; stroll.t = 0; if (walk) { walk.stop(); walk.speed = 0; }
    ch.group.position.set(cell.x, cell.y || 0, cell.z); ch.group.rotation.y = cell.yaw || 0;
    if (walk && walk.faceTo) walk.faceTo(cell.x - Math.sin(cell.yaw) * 2, cell.z - Math.cos(cell.yaw) * 2);
    try { ch.setState('idle'); } catch (e) { }
  }

  // ------------------------------------------------------------------ promenaden ("Släpp ut honom")
  var stroll = { s: 'home', t: 0, ex: null, spot: null, px: 0, pz: 0, still: 0, asked: false };
  var STROLL_SPOTS = [{ x: 1.25, z: -12.9 }, { x: -0.9, z: -13.3 }, { x: 0.6, z: -11.6 }];
  function free() {
    if (!ch || !cell || !inShip()) { S.freed++; save(); emit('brig:free', {}); return false; }
    if (stroll.s !== 'home') return true;
    cell.door(true); S.freed++; save(); emit('brig:free', {});
    stroll.s = 'wait'; stroll.t = 0.9; stroll.still = 0; stroll.asked = false; stroll.px = ch.group.position.x; stroll.pz = ch.group.position.z; floatSay(pick(['En promenad! Benen tackar.', 'Ut i stora världen… eller ja, cockpit.', 'Okej, en sväng. Sen tillbaka till studion.']));
    return true;
  }
  function strollTick(dt) {
    if (stroll.s === 'home' || !ch || !walk) return;
    stroll.t -= dt;
    if (stroll.s === 'wait' && stroll.t <= 0) {
      stroll.ex = exitPoint(built.place); var sp = pick(STROLL_SPOTS); stroll.spot = sp;
      stroll.s = 'out'; walk.goTo(stroll.ex.x, stroll.ex.z, function () { walk.goTo(sp.x, sp.z, function () { stroll.s = 'look'; stroll.t = 6 + rnd() * 3; walk.faceTo && walk.faceTo(sp.x * 0.3, -15); floatSay(pick(['Wow. Stjärnorna svänger. Men akustiken härute… platt som en pannkaka.', 'Fin utsikt! Men lyssna: ingen efterklang alls. Tragiskt.', 'Hörru, rymden är tyst. Det är därför den behöver mig.'])); }); });
    } else if (stroll.s === 'look') {
      if (stroll.t <= 0) { stroll.s = 'in'; stroll.still = 0; stroll.asked = false; walk.goTo(stroll.ex.x, stroll.ex.z, function () { walk.goTo(cell.x, cell.z, function () { home(); cell.door(false); floatSay(pick(['Ahh. Hör du skillnaden? Nej? Det gör jag.', 'Hemma! Det här rummet har en klang som en katedral i miniatyr.', 'Tillbaka i studion. Dörren får gärna vara olåst, jag går ingenstans.'])); emit('brig:back', {}); }); }); }
    }
    // fastnat (oftast för att kaptenen står i vägen): be om ursäkt, sedan nöj dig med där du står
    if (stroll.s === 'out' || stroll.s === 'in') {
      var g = ch.group.position, mv = hyp(g.x - stroll.px, g.z - stroll.pz);
      if (mv > 0.12) { stroll.px = g.x; stroll.pz = g.z; stroll.still = 0; } else stroll.still += dt;
      if (stroll.still > 2.5 && !stroll.asked) { stroll.asked = true; floatSay(pick(['Ursäkta kapten, får jag slinka förbi?', 'Pardon! En saxofonist på väg.', 'Kliv åt sidan lite, så bjuder jag på en trudelutt.'])); }
      if (stroll.still > 7) {
        stroll.still = 0;
        if (stroll.s === 'out') { walk.stop(); stroll.s = 'look'; stroll.t = 5; floatSay('Här är bra. Jag ser stjärnorna härifrån också.'); }
        else { home(); cell.door(false); emit('brig:back', {}); }
      }
    }
  }

  // ------------------------------------------------------------------ rymdpromenaden (ronnyeva.js): ut ur cellen, mot korridoren
  function setAway(on) {
    away = !!on;
    if (!ch) return;
    if (away) { ch.group.visible = false; stroll.s = 'away'; if (walk) walk.stop(); if (srcOn) { J.src(null); srcOn = false; } try { VOX.hush(); } catch (e) { } }
    else { ch.group.visible = true; stroll.s = 'home'; if (cell) { home(); try { cell.door(false); } catch (e) { } } }
    if (shipItem) shipItem.label = away ? 'Titta in i briggen' : 'Prata med saxofonisten';
  }
  function leave(cb) {
    var done = function () { setAway(true); if (cb) try { cb(); } catch (e) { fail('leave.cb', e); } };
    if (!ch || !cell || !walk || !inShip() || away) { done(); return; }
    try { cell.door(true); } catch (e) { }
    stroll.s = 'eva'; var ex = exitPoint(built.place) || { x: 1.9, z: -11.55 }, gone = false;
    var fin = function () { if (gone) return; gone = true; try { cell.door(false); } catch (e) { } done(); };
    setTimeout(function () { if (stroll.s !== 'eva') return; walk.goTo(ex.x, ex.z, function () { walk.goTo(0.35, -10.45, function () { fin(); }); }); }, 700);
    setTimeout(fin, 16000);                       // fastnar han (spelaren i vägen) försvinner han ändå
  }
  function mementos(on) {
    if (!built || !built.place || !built.place.group) return;
    if (on && !mem) {
      var M = mats(), g = new THREE.Group(); g.name = 'brig:mementos';
      var cap = mesh(new THREE.SphereGeometry(0.11, 14, 8, 0, TAU, 0, PI * 0.55), M.knit); cap.scale.set(1, 0.85, 1.05); g.add(cap);
      var rim = mesh(new THREE.CylinderGeometry(0.112, 0.115, 0.04, 14, 1, true), M.knit2, 0, 0.0, 0); g.add(rim);
      g.add(mesh(new THREE.SphereGeometry(0.03, 8, 6), M.knit2, 0, 0.1, 0));
      g.position.set(4.25, 0.56, -10.55); g.rotation.set(-0.25, 0.6, 0.2);
      var box = new THREE.Group();
      box.add(mesh(new THREE.BoxGeometry(0.3, 0.12, 0.78), M.black)); box.add(mesh(new THREE.BoxGeometry(0.31, 0.02, 0.79), M.brassDk));
      box.add(mesh(new THREE.BoxGeometry(0.1, 0.03, 0.03), M.strap, 0.16, 0, 0)); box.add(mesh(new THREE.BoxGeometry(0.02, 0.025, 0.04), M.brass, 0.13, 0.065, -0.2)); box.add(mesh(new THREE.BoxGeometry(0.02, 0.025, 0.04), M.brass, 0.13, 0.065, 0.2));
      box.position.set(4.32, 0.6, -11.35); box.rotation.y = 0.08;
      var root = new THREE.Group(); root.add(g); root.add(box);
      mem = root; built.place.group.add(root);
    }
    if (mem) { mem.visible = !!on; if (on && mem.parent !== built.place.group) built.place.group.add(mem); }
  }
  function evaOutcome() { try { return HR.ronnyeva && HR.ronnyeva.outcome ? HR.ronnyeva.outcome() : null; } catch (e) { return null; } }

  // ------------------------------------------------------------------ mat, dryck, önskningar
  var FEED = {
    food: ['Rymdmacka med ost! Smulor i munstycket är jazzens fiende nummer ett, så jag äter först och spelar sen.', 'Mmm. Du vet vad man säger: en mätt saxofonist spelar inte fel, han spelar ”alternativa toner”.'],
    coffee: ['Kaffe! Bebop byggdes på kaffe och nattliga jamsessioner. Nu klarar jag 300 slag i minuten. Åtminstone när jag pratar.', 'Svart och starkt, som en låg ton på en barytonsax. Tack!'],
    water: ['Droppet är påfyllt! Lugn, det är bara vatten i en flaska med pip. Läkare hatar det här tricket.', 'Vatten! En hydrerad saxofonist är en glad saxofonist. Rörbladet tackar också.']
  };
  function feed(kind) {
    if (!FEED[kind]) kind = 'food';
    if (kind === 'water') { try { if (HR.inv && HR.inv.count && HR.inv.count('water-ice') >= 1) HR.inv.take('water-ice', 1); } catch (e) { } }
    S.fed[kind] = (S.fed[kind] | 0) + 1; save();
    P.hold = kind; P.holdT = kind === 'food' ? 9 : 10; P.sipT = 0;
    for (var k in held) if (held[k]) held[k].visible = k === kind;
    try { if (ch) ch.setMood('happy'); } catch (e) { }
    emit('brig:feed', { kind: kind });
    return true;
  }
  function request(id) {
    if (!J.ok()) { floatSay('Bandet är inte här än. Men jag kan nynna!'); emit('brig:request', { style: id }); return false; }
    if (!J.playing()) J.start();
    var r = J.style(id); S.req = id; save();
    emit('brig:request', { style: id });
    return r != null;
  }
  var lastFloat = -99;
  function floatSay(t) {
    if (!ch || away || !HR.dialog || !HR.dialog.floatText) return; lastFloat = now;
    ch.headPos(v4); v4.y += 0.32; try { HR.dialog.floatText(v4, t, { local: true, ms: 1600 + t.length * 60 }); } catch (e) { }
    try { ch.say(Math.min(4, t.length / 20)); } catch (e) { }
    try { var w = HR.walk, gp = ch.group.position, dd = w && w.pos ? hyp(w.pos.x - gp.x, w.pos.z - gp.z) : 3; if (dd < 9) sayLine(t, { gain: Math.max(0.25, 1 - dd / 9) }); } catch (e) { }
  }

  // ------------------------------------------------------------------ samtalet
  var FACTS = [
    'Saxofonen uppfanns av belgaren Adolphe Sax i början av 1840-talet och patenterades i Paris 1846. Den är gjord av mässing men räknas som träblåsinstrument, för tonen kommer från ett rörblad.',
    'Swingen tog över på 1930-talet: storband med Duke Ellington och Count Basie. Folk dansade så golven gungade. Typ som jag nu, fast med fler människor.',
    'Bebop kom i mitten av 1940-talet. Charlie Parker på altsax och Dizzy Gillespie på trumpet spelade snabbt, med kluriga harmonier. Musik för att lyssna, inte bara dansa.',
    'Coleman Hawkins spelade in ”Body and Soul” 1939, och plötsligt var tenorsaxen ett soloinstrument på riktigt. Han är min idol. Han satt dock aldrig i en arrest. Synd, tänk vilken klang det hade blivit.',
    'Miles Davis ”Kind of Blue” från 1959 är modal jazz: man improviserar över skalor i stället för snabba ackordbyten. En av de mest sålda jazzskivorna någonsin.',
    'John Coltrane, tenorsax, spelade in ”Giant Steps” 1959. Ackorden byter så snabbt att musiker fortfarande övar på den som en sorts gymnastik.',
    'Jan Johansson gjorde ”Jazz på svenska” 1964: svenska folkvisor på piano och bas. Och Lars Gullin var en svensk barytonsaxofonist som hyllades även i USA.',
    'Sun Ra ledde ett jazzband på jorden men påstod att han kom från Saturnus. Filmen ”Space Is the Place” är från 1970-talet. Rymdjazz är alltså ingen ny idé. Jag är bara den första som tog sig ut på riktigt.',
    'Voyagersonderna från 1977 bär en guldskiva med musik från jorden, och där finns jazz: Louis Armstrong spelar ”Melancholy Blues”. Jazzen är redan i interstellära rymden. Jag hämtar bara in försprånget.',
    'I vakuum hörs ingenting, ljud behöver luft. Därför spelar jag inomhus. Och därför är det här rummet så viktigt. Hårda väggar! Glas! Efterklang!'
  ];
  var factI = (Math.random() * FACTS.length) | 0;
  var GREET = ['Välkommen till studion! Du är min publik. Hela publiken, faktiskt.', 'Tjena kapten! Har du hört hur fint det klingar här inne?', 'Psst. Vill du höra något fint? Jag tar önskningar.', 'Du igen! Min trognaste lyssnare. Min enda, men ändå.'];
  function buildTree() {
    var styles = J.styles(), nodes = {}, first = !S.met;
    var talkOpts = [
      { text: 'Vem är du egentligen?', next: 'who' },
      { text: 'Varför sitter du i arresten?', next: 'why' },
      { text: 'Kan du spela något annat?', next: 'req' },
      { text: 'Är du hungrig?', next: 'food' },
      { text: 'Släpp ut honom (dörren är inte ens låst)', next: 'free', 'if': function () { return stroll.s === 'home'; } },
      { text: 'Berätta något om jazz', next: 'fact0' },
      { text: 'Hej då, Ronny.', next: 'bye' }
    ];
    var saved = evaOutcome() === 'rescued';
    if (saved) talkOpts.splice(talkOpts.length - 1, 0, { text: 'Hur mår du efter rymdpromenaden?', next: 'eva' });
    nodes.eva = { text: 'Fiskad ur rymden. Jag skriver en låt om det: ”Linan som höll”. Den går i moll i början och dur när rullen börjar snurra. Tack, kapten. På riktigt.', mood: 'happy', options: [{ text: 'Ingen fara. Håll dig i linan nästa gång.', next: 'eva2' }] };
    nodes.eva2 = { text: 'Nästa gång spelar jag under stjärnorna genom rutan. Akustiken härinne är ändå bättre. Och här finns inga drönare.', mood: 'happy', options: [{ text: 'Tillbaka', next: 'main' }] };
    var savedHi = false; if (saved && !S.evaSaid) { S.evaSaid = 1; save(); first = false; savedHi = true; }
    nodes.start = { text: savedHi ? 'Kapten! Fiskad ur rymden. Jag skriver en låt om det: ”Linan som höll”.' : first ? 'Psst. Ja, du. Ronny Rörblad, tenorsax, fripassagerare och skeppets bästa akustikkonsult. Jag gömde mig i en låda märkt ”Diverse rymdskrot”. Jag var diverse.' : (stroll.s !== 'home' ? 'Jag är ute på en liten sväng. Snart tillbaka i studion, lova.' : pick(GREET)), mood: 'happy', options: talkOpts, effects: function () { if (!S.met) { S.met = 1; save(); } } };
    nodes.main = { text: pick(['Något mer? Jag har hela kvällen. Och hela resan, faktiskt.', 'Vad vill du snacka om?', 'Säg till, kapten.']), options: talkOpts };
    nodes.who = { text: 'Född i Mölndal, uppvuxen i ett trapphus med fantastisk efterklang. Har spelat på bröllop, begravningar och en gång för en kvasar. Kvasaren applåderade inte, men den tittade åt mitt håll.', options: [{ text: 'Hur hamnade du ombord?', next: 'who2' }, { text: 'Tillbaka', next: 'main' }] };
    nodes.who2 = { text: 'Jag hörde att Lyssnaren skulle lyssna efter signaler från rymden. Då tänkte jag: de behöver nog någon som sänder också. Lådan var rymligare än man tror. Nit hittade mig när jag övade skalor. Hon säger att det lät som ett larm. Det var en ballad.', mood: 'happy', options: [{ text: 'Ha! Tillbaka', next: 'main' }] };
    nodes.why = { text: 'Arresten? Nej, nej. Det här är en studio. Hårda väggar, glasdörr, lågt tak: det svänger i varje hörn. I mässen låter det som att spela i en kastrull.', options: [{ text: 'Men dörren är ju olåst?', next: 'why2' }, { text: 'Tillbaka', next: 'main' }] };
    nodes.why2 = { text: 'Precis! Fri vilja, perfekt akustik och mat genom en lucka. Det är i princip ett femstjärnigt hotell. Och flaskan där med slangen? Den är för vatten. Jag kallar den ”droppet”. Ingen fara, jag mår prima.', mood: 'happy', options: [{ text: 'Du är en märklig man, Ronny.', next: 'why3' }] };
    nodes.why3 = { text: 'Tack! Det är det finaste en publik har sagt till mig.', mood: 'happy', options: [{ text: 'Tillbaka', next: 'main' }] };
    // önskningar
    var ro = [];
    if (styles.length) {
      styles.forEach(function (s, i) { ro.push({ text: String(s.name || s.id), next: 'st' + i, effects: function () { request(s.id); } });
        nodes['st' + i] = { text: pick(['Ah, ', 'Snyggt val: ', 'Mm, ']) + String(s.name || s.id).toLowerCase() + '. ' + pick(['Räkna in: ett, två… ett, två, tre, fyra!', 'Hör hur väggarna gillar det.', 'Det här är min favorit. Det säger jag om alla, men ändå.']), mood: 'happy', options: [{ text: 'Spela!', next: null }, { text: 'Något annat', next: 'req' }, { text: 'Tillbaka', next: 'main' }] }; });
      ro.push({ text: 'Spela igen', next: 'resume', 'if': function () { return !J.playing(); }, effects: function () { J.start(); } });
      ro.push({ text: 'Paus i musiken, tack', next: 'pause', 'if': function () { return J.playing(); }, effects: function () { J.stop(); } });
    }
    ro.push({ text: 'Tillbaka', next: 'main' });
    nodes.req = { text: styles.length ? 'Önska en låt! Jag tar allt utom tystnad. Tystnad är rymdens grej, och den har redan monopol.' : 'Bandet har inte riggat upp än. Men jag kan nynna! Hmm-hmm-hmmmm…', options: ro };
    nodes.pause = { text: 'Paus! Bra, då hinner jag byta rörblad. Och äta en kanelbulle, om någon har en.', options: [{ text: 'Tillbaka', next: 'main' }] };
    nodes.resume = { text: 'Där är vi igen! Rymden var tyst i tretton miljarder år, den klarar sig utan paus.', mood: 'happy', options: [{ text: 'Tillbaka', next: 'main' }] };
    // mat
    var hasIce = false; try { hasIce = !!(HR.inv && HR.inv.count && HR.inv.count('water-ice') >= 1); } catch (e) { }
    nodes.food = { text: 'Mat? Du är en ängel med boardingkort. Luckan sitter där, bredvid dörren som inte är låst.', options: [
      { text: 'Ge honom en macka', next: 'fed-food', effects: function () { feed('food'); } },
      { text: 'Ge honom kaffe', next: 'fed-coffee', effects: function () { feed('coffee'); } },
      { text: hasIce ? 'Fyll på droppet (smält 1 kg vattenis)' : 'Fyll på droppet (vatten ur tanken)', next: 'fed-water', effects: function () { feed('water'); } },
      { text: 'Tillbaka', next: 'main' }] };
    ['food', 'coffee', 'water'].forEach(function (k) { nodes['fed-' + k] = { text: pick(FEED[k]), mood: 'happy', options: [{ text: 'Smaklig måltid!', next: null }, { text: 'Tillbaka', next: 'main' }] }; });
    // släpp ut
    nodes.free = { text: 'Ut? Jaha. Ja, varför inte, en promenad för benen. Men jag säger det redan nu: jag kommer tillbaka. Det är akustiken.', mood: 'happy', options: [{ text: 'Gå du, Ronny.', next: null, effects: function () { pendFree = true; } }, { text: 'Nej förresten, stanna.', next: 'main' }] };
    // fakta
    for (var f = 0; f < 4; f++) { var t = FACTS[(factI + f) % FACTS.length]; nodes['fact' + f] = { text: t, options: f < 3 ? [{ text: 'En till!', next: 'fact' + (f + 1) }, { text: 'Tillbaka', next: 'main' }] : [{ text: 'Du kan ju allt!', next: 'factEnd' }] }; }
    nodes.factEnd = { text: 'Jag läste mycket i lådan. Det var mörkt, men jag hade pannlampa.', mood: 'happy', options: [{ text: 'Tillbaka', next: 'main' }] };
    factI = (factI + 4) % FACTS.length;
    nodes.bye = { text: pick(['Ses, kapten! Dörren är öppen. Alltså inte öppen, men olåst.', 'Hej då! Jag kör en låt till dig när du går.', 'Lycka till där ute. Stjärnorna är fina men de har ingen rytm.']), mood: 'happy' };
    return { id: 'brig-ronny', title: 'Saxofonisten', speakerKind: 'human', speakerName: NAME, start: 'start', nodes: nodes, noTranslator: true };
  }
  var pendFree = false;
  function talk() {
    if (away) {
      if (evaOutcome() === 'lost') { try { HR.say('Briggen är tom. Hans mössa och saxlådan ligger kvar på kojen, där han lämnade dem. Det är tyst härinne nu.', { tone: 'info', key: 'brig:empty', cooldown: 40 }); } catch (e) { } }
      else { try { HR.say('Ronny är inte här. Han är ute på sin rymdpromenad.', { tone: 'info', key: 'brig:away', cooldown: 20 }); } catch (e) { } }
      return false;
    }
    if (!HR.dialog || !HR.dialog.open || dlgOpen()) return false;
    var tree; try { tree = HR.dialog.register(buildTree()); } catch (e) { fail('tree', e); return false; }
    try { if (ch) { ch.lookAtPlayer(true); } } catch (e) { }
    var ok = HR.dialog.open(tree, { npc: ch, name: NAME, kind: 'human', translate: true, onEnd: function () { if (pendFree) { pendFree = false; free(); } } });
    // porträtt av just Ronny (samma kropp och frö som figuren)
    if (ok) try { var pe = document.querySelector('.dialog-port'); if (pe && HR.chars.portrait) { var cv = HR.chars.portrait(BODY, 96, { seed: 21, mood: 'happy' }); if (cv) { pe.innerHTML = ''; pe.appendChild(cv); } } } catch (e) { }
    return ok;
  }

  // ------------------------------------------------------------------ småprat
  var BARKS = ['Hör ni efterklangen?!', 'Den här tonen ägnar jag åt Adolphe Sax.', 'Kapten! Önskningar tas emot vid luckan.', 'Skeppets bästa rum. Jag har testat alla.', 'Ingen fara, dörren är olåst. Jag bara trivs.', 'Ett, två… ett-två-tre-fyra!', 'Den här går ut till alla kvasarer där ute.'];
  var barkT = 18, greetT = 0;
  function barkTick(dt) {
    if (away || !inShip() || dlgOpen() || stroll.s !== 'home') return;
    var w = HR.walk, g = ch.group.position, d = hyp(w.pos.x - g.x, w.pos.z - g.z);
    if (greetT > 0) { greetT -= dt; if (greetT <= 0 && !S.greeted && d < 6) { S.greeted = 1; save(); floatSay('Psst! Här borta! Saxofonisten i arresten. Jag tar önskningar.'); } else if (greetT <= 0 && !S.greeted) greetT = 1; }
    barkT -= dt; if (barkT > 0) return; barkT = 28 + rnd() * 26;
    if (d < 5.5 && d > 0.8 && now - lastFloat > 15) { if (rnd() < 0.3 && !(HR.jazz && HR.jazz.saxOn && HR.jazz.saxOn())) { lastFloat = now; try { ch.say(1.5); } catch (e) { } VOX.scat(); } else floatSay(pick(BARKS)); }
  }

  // ------------------------------------------------------------------ Ronnys röst
  // Procedurell talröst (formantsyntes, inga ljudfiler): en neutral, generisk mansröst som "mumlar" texten stavelse
  // för stavelse med svenska vokalformanter, i takt med att texten skrivs ut. Ibland en scatfras.
  var VOX = (function () {
    var ctx = null, out = null, src = null, noise = null, nG = null, srcG = null, F = [], busyTo = 0, gest = false;
    var FORM = { a: [650, 1000, 2500], e: [420, 2000, 2600], i: [290, 2250, 2950], o: [380, 750, 2400], u: [320, 1600, 2250],
      y: [270, 1900, 2450], 'å': [460, 820, 2500], 'ä': [560, 1750, 2500], 'ö': [420, 1450, 2350] };
    var VOW = 'aeiouyåäö';
    function vol() {
      try { if (HR.audio && HR.audio.muted && HR.audio.muted()) return 0; } catch (e) { }
      var v = 1; try { if (HR.settings && HR.settings.get) { var x = HR.settings.get('volEffects'); if (typeof x === 'number') v = x; } } catch (e) { }
      return v;
    }
    function make() {
      if (ctx) return true;
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC || !gest) return false;
      ctx = new AC();
      out = ctx.createGain(); out.gain.value = 0;
      var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200; lp.Q.value = 0.5;
      var comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 4;
      out.connect(lp); lp.connect(comp); comp.connect(ctx.destination);
      src = ctx.createOscillator(); src.type = 'sawtooth'; src.frequency.value = 108;
      var vib = ctx.createOscillator(), vibG = ctx.createGain(); vib.frequency.value = 5.2; vibG.gain.value = 0.5; vib.connect(vibG); vibG.connect(src.frequency); vib.start();
      srcG = ctx.createGain(); srcG.gain.value = 0.55; src.connect(srcG);
      var len = ctx.sampleRate, nb = ctx.createBuffer(1, len, ctx.sampleRate), d = nb.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      noise = ctx.createBufferSource(); noise.buffer = nb; noise.loop = true;
      nG = ctx.createGain(); nG.gain.value = 0.012; noise.connect(nG);           // heshet (andning genom hela rösten)
      var hiss = ctx.createBiquadFilter(); hiss.type = 'highpass'; hiss.frequency.value = 3500;
      VOX.cons = ctx.createGain(); VOX.cons.gain.value = 0; noise.connect(hiss); hiss.connect(VOX.cons); VOX.cons.connect(lp);
      [1, 0.55, 0.28].forEach(function (g, k) {
        var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = k === 0 ? 5 : 8; bp.frequency.value = FORM.a[k];
        var gg = ctx.createGain(); gg.gain.value = g * 2.2;
        srcG.connect(bp); nG.connect(bp); bp.connect(gg); gg.connect(out); F.push(bp);
      });
      src.start(); noise.start();
      return true;
    }
    function sylls(t) {
      var s = String(t || '').toLowerCase().replace(/[^a-zåäöé0-9 ,.!?…\-]/g, ''), res = [], cur = { c: '', v: '' };
      for (var i = 0; i < s.length; i++) {
        var ch = s[i] === 'é' ? 'e' : s[i];
        if (VOW.indexOf(ch) >= 0) { cur.v = ch; res.push(cur); cur = { c: '', v: '' }; }
        else if (/[ ,.!?…\-]/.test(ch)) { if (/[,.!?…]/.test(ch)) res.push({ p: ch }); }
        else cur.c += ch;
      }
      return res;
    }
    function speak(text, opts) {
      opts = opts || {};
      if (!make()) return 0;
      var v = vol() * (opts.gain == null ? 1 : opts.gain); if (v <= 0.01) return 0;
      if (ctx.state === 'suspended') try { ctx.resume(); } catch (e) { }
      var S2 = sylls(text).slice(0, opts.max || 70); if (!S2.length) return 0;
      var t = Math.max(ctx.currentTime + 0.03, busyTo), base = 118 + Math.random() * 6, f0 = base, g = out.gain, ff = src.frequency;
      var rate = opts.rate || 1, q = /\?\s*$/.test(text), ex = /!/.test(text);
      g.cancelScheduledValues(t); ff.cancelScheduledValues(t);
      F.forEach(function (bp) { bp.frequency.cancelScheduledValues(t); });
      var lvl = 0.55 * v * (ex ? 1.25 : 1);
      for (var i = 0; i < S2.length; i++) {
        var sy = S2[i];
        if (sy.p) { var pz = sy.p === ',' ? 0.12 : 0.26; g.setTargetAtTime(0, t, 0.02); t += pz / rate; f0 = base + (Math.random() - 0.5) * 8; continue; }
        var dur = (0.1 + Math.random() * 0.06 + sy.c.length * 0.018) / rate, fm = FORM[sy.v] || FORM.a, last = i >= S2.length - 2;
        // konsonant: väsljud för s/f/sh/x, kort tystnad för klusiler, annars glid
        if (/[sfxzc]/.test(sy.c)) { VOX.cons.gain.setTargetAtTime(0.11 * v, t, 0.008); VOX.cons.gain.setTargetAtTime(0, t + 0.05 / rate, 0.012); g.setTargetAtTime(lvl * 0.15, t, 0.01); t += 0.045 / rate; }
        else if (/[ptkbdg]/.test(sy.c)) { g.setTargetAtTime(0, t, 0.006); t += 0.03 / rate; }
        f0 += (Math.random() - 0.48) * 14; f0 = Math.max(base - 18, Math.min(base + 30, f0));
        var tgt = last ? (q ? f0 * 1.25 : f0 * 0.86) : f0;
        ff.setTargetAtTime(tgt, t, 0.04);
        for (var k = 0; k < 3; k++) F[k].frequency.setTargetAtTime(fm[k] * (0.97 + Math.random() * 0.06), t, 0.025);
        g.setTargetAtTime(lvl * (0.85 + Math.random() * 0.3), t, 0.015);
        t += dur;
        g.setTargetAtTime(lvl * 0.45, t - dur * 0.25, 0.03);
      }
      g.setTargetAtTime(0, t, 0.05); VOX.cons.gain.setTargetAtTime(0, t, 0.02);
      busyTo = t + 0.08;
      return t - ctx.currentTime;
    }
    function hush() { if (!ctx) return; var t = ctx.currentTime; out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0, t, 0.03); busyTo = 0; }
    var SCAT = ['Dubi-dubi-dap, ba-di-ja!', 'Skubi-dubi-doo-bop!', 'Bi-ba-di-dap, du-ba-ja-o!', 'Dau-ba-dau, di-bi-du-ah!'];
    function scat() { return speak(SCAT[(Math.random() * SCAT.length) | 0], { rate: 1.35, gain: 0.9 }); }
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (n) { window.addEventListener(n, function () { gest = true; }, { passive: true, once: false }); });
    return { speak: speak, hush: hush, scat: scat, cons: null };
  })();

  // ------------------------------------------------------------------ tydligt tal (enhetens talsyntes)
  // Ronny pratar riktiga ord med webbläsarens/telefonens svenska röst (Web Speech API, ingen fil, inget konto).
  // Föredrar en svensk mansröst; finns ingen svensk röst alls faller han tillbaka på den procedurella rösten ovan.
  var TALK = (function () {
    var SS = window.speechSynthesis, U = window.SpeechSynthesisUtterance, voice = null, picked = false;
    var MALE = /(oskar|bengt|erik|alvar|olle|nils|karl|anders|johan|sven|male|man\b|herr|-x-cmh|-x-dfc|sv-se-x-lfs)/i;
    var FEMALE = /(alva|klara|astrid|hedda|sofie|female|kvinna|-x-cfg|-x-afp)/i;
    function pick() {
      if (!SS || !U) return null;
      var vs = []; try { vs = SS.getVoices() || []; } catch (e) { }
      if (!vs.length) return null;
      var sv = vs.filter(function (v) { return /^sv/i.test(v.lang || ''); });
      if (!sv.length) { picked = true; return null; }
      var m = sv.filter(function (v) { return MALE.test(v.name + ' ' + v.voiceURI); });
      var nf = sv.filter(function (v) { return !FEMALE.test(v.name + ' ' + v.voiceURI); });
      picked = true;
      return (m[0] || nf[0] || sv[0]);
    }
    if (SS) { try { SS.addEventListener ? SS.addEventListener('voiceschanged', function () { voice = pick(); }) : (SS.onvoiceschanged = function () { voice = pick(); }); } catch (e) { } voice = pick(); }
    function clean(t) {
      return String(t || '').replace(/[♪♫*_#~<>\[\]{}|]/g, ' ').replace(/[“”"]/g, '').replace(/…/g, '.').replace(/\s+/g, ' ').trim();
    }
    function muted() { try { return !!(HR.audio && HR.audio.muted && HR.audio.muted()); } catch (e) { return false; } }
    function vol() { var v = 1; try { if (HR.settings && HR.settings.get) { var x = HR.settings.get('volEffects'); if (typeof x === 'number') v = x; } } catch (e) { } return v; }
    function ok() { if (!picked || !voice) voice = pick(); return !!(SS && U && voice); }
    function speak(text, opts) {
      opts = opts || {};
      if (!ok() || muted()) return false;
      var t = clean(text); if (!t) return false;
      try {
        SS.cancel();
        var u = new U(t); u.voice = voice; u.lang = voice.lang || 'sv-SE';
        u.rate = 1.0; u.pitch = MALE.test(voice.name + ' ' + voice.voiceURI) ? 1.0 : 0.8;   // okänd/kvinnlig röst: lite mörkare
        u.volume = Math.max(0, Math.min(1, vol() * (opts.gain == null ? 1 : opts.gain)));
        if (u.volume < 0.02) return false;
        u.onstart = function () { try { if (ch) ch.say(Math.min(12, t.length / 14)); } catch (e) { } };
        u.onend = function () { try { if (ch && ch.say) ch.say(0.05); } catch (e) { } };
        SS.speak(u);
        return true;
      } catch (e) { return false; }
    }
    function hush() { try { if (SS) SS.cancel(); } catch (e) { } }
    return { speak: speak, hush: hush, available: ok, voice: function () { return voice ? voice.name + ' (' + voice.lang + ')' : null; } };
  })();
  function sayLine(text, opts) { if (TALK.speak(text, opts)) { VOX.hush(); return; } VOX.speak(text, opts); }

  // ------------------------------------------------------------------ API + modul
  HR.brig = {
    get npc() { return ch; },
    free: function () { try { return free(); } catch (e) { fail('free', e); return false; } },
    isFree: function () { return stroll.s !== 'home'; },
    feed: function (k) { try { return feed(k); } catch (e) { fail('feed', e); return false; } },
    request: function (id) { try { return request(id); } catch (e) { fail('request', e); return false; } },
    talk: function () { try { return talk(); } catch (e) { fail('talk', e); return false; } },
    voice: VOX,
    talkVoice: TALK,
    body: BODY,
    buildSax: function () { return buildSax(); },
    say: function (t) { try { if (away) sayLine(t); else floatSay(t); } catch (e) { fail('say', e); } },
    radio: function (t, o) { try { sayLine(t, o || { rate: 1.05 }); } catch (e) { fail('radio', e); } },
    hush: function () { try { VOX.hush(); TALK.hush(); } catch (e) { } },
    away: function (on) { if (on != null) { try { setAway(on); } catch (e) { fail('away', e); } } return away; },
    leave: function (cb) { try { leave(cb); } catch (e) { fail('leave', e); setAway(true); if (cb) cb(); } },
    mementos: function (on) { try { mementos(on); } catch (e) { fail('mementos', e); } }
  };

  var srcOn = false;
  HR.register({
    id: 'brig',
    init: function () {
      var on = function (n, f) { HR.bus.on(n, function (e) { try { f(e || {}); } catch (err) { fail(n, err); } }); };
      on('place:enter', function (e) { if (e.place && e.place.id === 'ship') place(e.place); else if (srcOn) { J.src(null); srcOn = false; } });
      on('place:exit', function (e) { if (e.place && e.place.id === 'ship') { if (stroll.s === 'eva') setAway(true); else if (stroll.s !== 'home' && !away) { home(); if (cell) cell.door(false); } if (srcOn) { J.src(null); srcOn = false; } } });
      on('dialog:line', function (e) { if (e.tree && e.tree.id === 'brig-ronny' && e.node) { VOX.hush(); sayLine(e.node.text, { rate: 1.15 }); } });
      on('dialog:end', function () { VOX.hush(); TALK.hush(); });
      on('place:exit', function () { TALK.hush(); });
      on('interact', function (e) { var it = e.item; if (it && it.id === 'brig' && inShip()) talk(); });
      on('jazz:solo', function (e) { if (inShip() && !dlgOpen() && stroll.s === 'home' && rnd() < 0.35 && now - lastFloat > 12) floatSay(e.on ? pick(['Pianot! Ta det, pianot!', 'Mitt solo! Håll i mössan.']) : pick(['Snyggt, pianot.', 'Knäpp med mig: två och fyra!'])); });
      on('ship:brig', function (e) { if (e.fallback || !inShip() || stroll.s !== 'home' || dlgOpen()) return; if (e.open && now - lastFloat > 6) floatSay(pick(['Ojdå, öppen dörr! Det drar i efterklangen.', 'Tack, men jag trivs här inne. Stäng gärna, ljudet rinner ut.'])); });
    },
    update: function (dt) {
      now += dt;
      if (!ch || !built) return;
      if (!inShip() || away) { if (srcOn) { J.src(null); srcOn = false; } return; }
      if (walk) walk.update(dt);
      strollTick(dt);
      if (P.hold) { P.holdT -= dt; if (P.holdT <= 0) { held[P.hold].visible = false; P.hold = null; try { ch.setMood('neutral'); } catch (e) { } } }
      // blick: rakt fram när han spelar (munstycket ska sitta still), annars på spelaren
      var wantLook = P.play < 0.3 || dlgOpen(); if (wantLook !== ch._brigLook) { ch._brigLook = wantLook; try { if (wantLook) ch.lookAtPlayer(true); else { ch.lookAtPlayer(false); ch.lookAt(null); } } catch (e) { } }
      // ljudkällan: saxens klocka i världen
      if (sax) { bellW.copy(SAX.bell).applyMatrix4(sax.matrixWorld); if (isFinite(bellW.x)) { J.src(bellW); srcOn = true; } }
      // samtalspunkten följer huvudet
      if (item) { ch.headPos(item.position); if (item.position.y < 1) item.position.y = 1; }
      barkTick(dt);
    }
  });
})();
