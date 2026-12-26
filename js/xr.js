/* Hyperrealm — xr.js  (modul-id 'xr')
   WebXR för Meta Quest 2 (three r128, renderer.xr). Allt här är ett TILLÄGG: utan VR-session händer ingenting,
   desktop och mobil är oförändrade.

   API  HR.xr = {
          supported() -> Promise<bool>   navigator.xr.isSessionSupported('immersive-vr') (false i sandlådor / utan WebXR)
          active() -> bool               en VR-session pågår
          enter() -> Promise<bool>       MÅSTE anropas direkt i ett klick (användargest). Startar spelet om det inte startat.
          exit()                         lämnar VR
          rig: THREE.Group               spelarens rigg (huvud = rig * HMD-pose). Barn: camera, handkontrollerna.
          camera: THREE.PerspectiveCamera  VR-kameran (barn till rig). HR.camera följer huvudets pose i världen i VR.
          controllers: [{ grip, ray, hand:'left'|'right'|null, gamepad, source, line }]   index 0/1 som three ger dem
          controller(hand) -> post|null
          ray(hand) -> { origin:Vector3, dir:Vector3 }   världskoordinater (samma objekt varje gång, kopiera om du sparar)
          haptic(hand, strength 0..1, ms)               hand: 'left'|'right'|'both'
          comfort: { vignette:true, snapTurn:30, smooth:false }   setComfort(key, value) sparar ('xr.comfort')
          recenter()                     ställer huvudet i pilotstolen / över fötterna igen (även vänster spak-klick)
          setRayLength(hand, meter)      hur lång den synliga strålen är (xrui kortar den mot paneler)
          LAYER: 5                       objekt på detta lager ritas SIST i VR, efter rensat djup (handkontroller, UI)
          cockpit: bool                  true = i flygläge visas skeppets riktiga cockpit runt pilotstolen
        }
   HÄNDELSER  'xr:start' {}  'xr:end' {}
              'xr:select' {hand, ray, handled:false}   avtryckaren trycks ned. Sätt payload.handled = true om du tog
                          klicket (t.ex. en panel) — då gör xr.js ingenting mer med det trycket.
              'xr:squeeze' {hand, handled:false}       grepp-knappen
              'xr:menu' {hand}                          B eller Y (handledsmenyn, xrui.js)
              'xr:use' {hand, ray, handled:false} / 'xr:useend' {hand}   höger avtryckare till fots när strålen inte pekar
                          på en kontextknapp: verktyget i handen (tools.js) tar trycket genom att sätta handled = true
              'xr:button' {hand, name:'a'|'b'|'x'|'y'|'stick', pressed}
   STYRNING   Flyg: vänster spak gas/sidled · höger spak gir/tipp (snabbvridning om comfort.snapTurn och !smooth) ·
              höger avtryckare boost (håll), vänster avtryckare broms · grepp: höger upp, vänster ner ·
              kort tryck på höger avtryckare väljer det strålen pekar på · A/X = första kontextknappen.
              Gå: vänster spak går dit du tittar · höger spak åt sidan vrider 30° · höger spak framåt = teleportbåge,
              släpp för att hoppa · höger avtryckare = använd det strålen pekar på (samma väg som E / HR.pickAt) ·
              vänster avtryckare springer · höger spak-klick hoppar · A/X = första kontextknappen.
   RITNING    I VR ritas scenen rakt till VR-bufferten (ingen efterbehandling): lager 0, sedan rensat djup och lager 1
              (överlägget) + lager 5. Billiga ersättare: blixt/varp/hyper tonar en sfär runt huvudet. Skärmrymds-
              cockpitramen (ship:frame) göms under VR-ritningen; i stället visas skeppets cockpit i 3D.
              Handverktyget (tools.js) sitter i höger handkontroll. Fast foveation 1, MSAA-lager,
              framebufferScaleFactor 0,9 (0,75 vid låg kvalitet).                                              */
(function () {
  'use strict';
  var HR = window.HR; if (!HR || !HR.bus) return;
  var THREE = HR.THREE, U = HR.util;
  var V3 = THREE.Vector3, Q4 = THREE.Quaternion;
  var LAYER = 5;
  var SEAT_EYE = new V3(0, 1.36, -12.98);       // pilotens ögon i skeppets lokala meter (ship.js: sits ovansida 0,54, z −13,1)
  var MSG_BLOCKED = 'VR kunde inte starta här. Öppna spelet från dess egen adress i Quest-webbläsaren (inte inuti claude.ai), så fungerar knappen Gå in i VR.';

  var comfort = { vignette: true, snapTurn: 30, smooth: false };
  (function () { var s = HR.save.get('xr.comfort', null); if (s && typeof s === 'object') for (var k in comfort) if (typeof s[k] === typeof comfort[k]) comfort[k] = s[k]; })();

  var rig = new THREE.Group(); rig.name = 'xr:rig';
  var cam = new THREE.PerspectiveCamera(70, 1, 0.05, 150000); cam.name = 'xr:camera'; rig.add(cam);
  var session = null, presenting = false, supP = null, refType = 'local-floor';
  var ctrls = [], rays = { left: { origin: new V3(), dir: new V3(0, 0, -1) }, right: { origin: new V3(), dir: new V3(0, 0, -1) } };

  // huvudets pose i referensrummet (från XRFrame), kalibrering och riggens mål
  var head = { p: new V3(0, 1.6, 0), q: new Q4(), last: new V3(), has: false };
  var calib = { p: new V3(0, 1.2, 0), yaw: 0, pending: true };
  var tv = new V3(), tv2 = new V3(), tv3 = new V3(), tq = new Q4(), tq2 = new Q4(), tm = new THREE.Matrix4(), te = new THREE.Euler(0, 0, 0, 'YXZ');
  var AY = new V3(0, 1, 0), prevRigQ = new Q4(), turnRate = 0, moveAmt = 0;

  var api = HR.xr = {
    LAYER: LAYER, rig: rig, camera: cam, controllers: ctrls, comfort: comfort, cockpit: true,
    supported: supported, active: function () { return presenting; }, enter: enter, exit: exit,
    ray: function (hand) { return rays[hand === 'left' ? 'left' : 'right']; },
    controller: function (hand) { for (var i = 0; i < ctrls.length; i++) if (ctrls[i].hand === hand) return ctrls[i]; return null; },
    haptic: haptic, recenter: function () { calib.pending = true; },
    setComfort: function (k, v) { if (!(k in comfort)) return; comfort[k] = typeof comfort[k] === 'number' ? +v : !!v; HR.save.set('xr.comfort', comfort); HR.bus.emit('xr:comfort', { key: k, value: comfort[k] }); },
    setRayLength: function (hand, len) { var c = api.controller(hand); if (c) c.rayLen = U.clamp(+len || 6, 0.05, 60); },
    get session() { return session; },
    _perf: function () { return { on: perf.on, lights: perf.lights.length, hidden: perf.hidden.length, small: perf.small.length, culled: perf.culled.length, halved: perf.pts.length }; }
  };

  // ======================================================================= stöd och start
  function supported() {
    if (supP) return supP;
    supP = new Promise(function (res) {
      try {
        if (!navigator.xr || !navigator.xr.isSessionSupported || window.isSecureContext === false) { res(false); return; }
        navigator.xr.isSessionSupported('immersive-vr').then(function (ok) { res(!!ok); }, function () { res(false); });
      } catch (e) { res(false); }
    });
    return supP;
  }
  function explain(err) {
    var m = MSG_BLOCKED;
    try { if (HR.ui && HR.ui.toast && HR.state.started) HR.ui.toast(m, 'warn'); } catch (e) {}
    if (entryMsg) { entryMsg.textContent = m; entryMsg.classList.remove('hide'); }
    if (err && window.console) console.warn('[xr] VR-sessionen nekades:', err && (err.name + ': ' + err.message));
  }
  function enter() {
    if (session) return Promise.resolve(true);
    if (!navigator.xr || !navigator.xr.requestSession || !HR.renderer) { explain(null); return Promise.resolve(false); }
    var p;
    try { p = navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] }); }   // direkt i gesten
    catch (e) { explain(e); return Promise.resolve(false); }
    return p.then(onSession).catch(function (err) { explain(err); try { if (session) session.end(); } catch (e) {} return false; });
  }
  function exit() { if (session) { try { session.end(); } catch (e) { onEnd(); } } }

  function frameScale() {
    var q = HR.quality && HR.quality.level;
    return q === 'low' ? 0.75 : 0.9;
  }
  function onSession(s) {
    session = s;
    var R = HR.renderer;
    return s.requestReferenceSpace('local-floor').then(function () { return 'local-floor'; }, function () { return 'local'; }).then(function (type) {
      refType = type;
      R.xr.enabled = true;
      R.xr.setReferenceSpaceType(type);
      R.xr.setFramebufferScaleFactor(frameScale());
      s.addEventListener('end', onEnd);
      return R.xr.setSession(s);
    }).then(function () {
      upgradeLayer(s);
      perfStart();
      presenting = true; calib.pending = true; head.has = false;
      if (!rig.parent && HR.scene) HR.scene.add(rig);
      if (HR.startGame && !HR.state.started) HR.startGame();
      if (HR._loop) HR._loop.xr(true);
      document.body.classList.add('xr-on');
      HR.bus.emit('xr:start', {});
      setTimeout(function () { if (presenting) HR.say('Du är i VR. Vänster spak flyger, höger spak vrider, höger avtryckare ger boost. B eller Y öppnar menyn.', { key: 'xr:hello', tone: 'ok' }); }, 600);
      return true;
    });
  }
  // MSAA + fast foveation: byt ut lagret three skapade (kontexten har antialias:false) mot ett med antialias.
  function upgradeLayer(s) {
    try {
      var gl = HR.renderer.getContext();
      if (window.XRWebGLLayer) {
        var layer = new window.XRWebGLLayer(s, gl, { antialias: true, alpha: false, depth: true, stencil: false, framebufferScaleFactor: frameScale() });
        if ('fixedFoveation' in layer) layer.fixedFoveation = 1;
        s.updateRenderState({ baseLayer: layer });
        return;
      }
    } catch (e) { /* behåll threes lager */ }
    try { var bl = s.renderState.baseLayer; if (bl && 'fixedFoveation' in bl) bl.fixedFoveation = 1; } catch (e2) {}
  }
  function onEnd() {
    if (!session && !presenting) return;
    session = null; presenting = false;
    perfStop();
    try { if (HR._loop) HR._loop.xr(false); } catch (e) {}
    try { HR.renderer.xr.enabled = false; } catch (e) {}
    showCockpit(false); arc.line.visible = false; arc.ring.visible = false; fxSphere.visible = false; vig.visible = false;
    if (HR.walk) { HR.walk.aim = null; HR.walk.gaze = null; }
    resetInput();
    document.body.classList.remove('xr-on');
    HR.bus.emit('xr:end', {});
  }

  // ======================================================================= handkontroller
  // En enda mesh per handkontroll (delarna slås ihop med hörnfärger): 1 ritanrop i stället för 5, per öga.
  var models = {};
  function buildModel(hand) {
    var L = hand === 'left', parts = [
      [new THREE.CylinderGeometry(0.017, 0.021, 0.11, 14), [-1.05, 0, 0], [0, -0.012, 0.045], 0x4a505c],
      [new THREE.TorusGeometry(0.038, 0.007, 8, 28), [0.35, 0, 0], [L ? 0.012 : -0.012, 0.022, -0.012], L ? 0x3fb6e8 : 0xf0a040],
      [new THREE.CylinderGeometry(0.026, 0.026, 0.012, 18), [0.35, 0, 0], [0, 0.03, 0], 0x5d6472],
      [new THREE.SphereGeometry(0.008, 10, 8), [0, 0, 0], [0, 0.04, 0.005], 0x2a2a2a],
      [new THREE.BoxGeometry(0.012, 0.022, 0.016), [0, 0, 0], [0, 0, -0.022], L ? 0x2f86b0 : 0xb87628]
    ];
    var pos = [], nor = [], col = [], m4 = new THREE.Matrix4(), n3 = new THREE.Matrix3(), c = new THREE.Color(), v = new THREE.Vector3();
    parts.forEach(function (pt) {
      var g = pt[0].index ? pt[0].toNonIndexed() : pt[0];
      m4.compose(v.set(pt[2][0], pt[2][1], pt[2][2]), new THREE.Quaternion().setFromEuler(new THREE.Euler(pt[1][0], pt[1][1], pt[1][2])), new THREE.Vector3(1, 1, 1));
      n3.getNormalMatrix(m4); c.setHex(pt[3]);
      var P = g.attributes.position, N = g.attributes.normal;
      for (var k = 0; k < P.count; k++) {
        v.fromBufferAttribute(P, k).applyMatrix4(m4); pos.push(v.x, v.y, v.z);
        v.fromBufferAttribute(N, k).applyMatrix3(n3).normalize(); nor.push(v.x, v.y, v.z);
        var sh = 0.62 + 0.38 * Math.max(0, v.y * 0.7 + v.z * 0.3); col.push(c.r * sh, c.g * sh, c.b * sh);
      }
      g.dispose(); if (g !== pt[0]) pt[0].dispose();
    });
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    var mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true }));
    mesh.name = 'xr:model-' + hand; mesh.layers.set(LAYER); mesh.renderOrder = 9500;
    return mesh;
  }
  function buildRayLine() {
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, -1], 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute([1, 0.75, 0.35, 0.1, 0.12, 0.2], 3));
    var l = new THREE.Line(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthTest: false }));
    l.name = 'xr:ray'; l.layers.set(LAYER); l.renderOrder = 9600; l.frustumCulled = false; l.scale.z = 6;
    var dot = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd9a0, depthTest: false }));
    dot.layers.set(LAYER); dot.renderOrder = 9601; dot.position.z = -0.03; l.add(dot);
    return l;
  }
  function initControllers() {
    var X = HR.renderer.xr;
    for (var i = 0; i < 2; i++) (function (i) {
      var ray = X.getController(i), grip = X.getControllerGrip(i);
      var c = { index: i, ray: ray, grip: grip, hand: null, gamepad: null, source: null, line: buildRayLine(), model: null, rayLen: 6,
        prev: { trig: false, sq: false, a: false, b: false, stick: false }, selT: 0, selHandled: false, selecting: false };
      ray.add(c.line); c.line.visible = false;
      rig.add(ray); rig.add(grip);
      ray.addEventListener('connected', function (e) {
        var src = e.data; c.source = src; c.gamepad = src && src.gamepad || null; c.hand = src && src.handedness === 'left' ? 'left' : 'right';
        if (src && src.targetRayMode === 'gaze') { c.line.visible = false; return; }
        if (c.model) grip.remove(c.model);
        c.model = models[c.hand] || (models[c.hand] = buildModel(c.hand)); grip.add(c.model); c.line.visible = true;
      });
      ray.addEventListener('disconnected', function () { c.source = null; c.gamepad = null; c.line.visible = false; if (c.model) { grip.remove(c.model); c.model = null; } });
      ray.addEventListener('selectstart', function () { onSelectStart(c); });
      ray.addEventListener('selectend', function () { onSelectEnd(c); });
      ray.addEventListener('squeezestart', function () { var p = { hand: c.hand, handled: false }; HR.bus.emit('xr:squeeze', p); c.sqHandled = !!p.handled; });
      ctrls.push(c);
    })(i);
  }
  function haptic(hand, strength, ms) {
    if (!presenting) return false;
    var ok = false;
    for (var i = 0; i < ctrls.length; i++) {
      var c = ctrls[i]; if (hand !== 'both' && hand && c.hand !== hand) continue;
      try {
        var gp = c.source && c.source.gamepad, h = gp && gp.hapticActuators && gp.hapticActuators[0];
        if (h && h.pulse) { h.pulse(U.clamp(strength == null ? 0.5 : strength, 0, 1), Math.max(1, ms || 40)); ok = true; }
      } catch (e) {}
    }
    return ok;
  }

  // ---- strålar i världen
  function updateRays() {
    for (var i = 0; i < ctrls.length; i++) {
      var c = ctrls[i]; if (!c.hand) continue;
      var r = rays[c.hand]; c.ray.updateMatrixWorld(true);
      r.origin.setFromMatrixPosition(c.ray.matrixWorld);
      r.dir.set(0, 0, -1).transformDirection(c.ray.matrixWorld);
      c.line.scale.z = c.rayLen;
    }
  }
  function rayQuat(hand, out) { var c = api.controller(hand); if (!c) return out.identity(); c.ray.matrixWorld.decompose(tv3, out, tv2); return out; }

  // ---- avtryckaren: först xrui (handled), sedan kontextknapp / plocka längs strålen
  function onSelectStart(c) {
    if (!presenting || !c.hand) return;
    updateRays();
    var p = { hand: c.hand, ray: rays[c.hand], handled: false };
    HR.bus.emit('xr:select', p);
    c.selHandled = !!p.handled; c.selT = 0; c.selecting = true;
    if (c.selHandled) { haptic(c.hand, 0.3, 25); return; }
    if (HR.state.mode === 'walk' && c.hand === 'right') useAlongRay(c);
  }
  function onSelectEnd(c) {
    if (!presenting || !c.hand) return;
    if (c.toolUse) { c.toolUse = false; HR.bus.emit('xr:useend', { hand: c.hand }); }
    var tapped = c.selecting && !c.selHandled && c.selT < 0.3;
    c.selecting = false;
    if (tapped && HR.state.mode !== 'walk' && c.hand === 'right') {
      updateRays();
      var e = HR.pickAlong ? HR.pickAlong(rays.right.origin, rayQuat('right', tq2)) : null;
      if (e) haptic('right', 0.35, 30);
    }
  }
  // ordning: kontextknapp som strålen pekar på -> verktyget i handen ('xr:use') -> kontextknapp från blicken -> plocka längs strålen
  function useAlongRay(c) {
    var hand = c.hand, list = HR.prompts ? HR.prompts() : [];
    if (list.length && list[0].via === 'aim' && HR.usePrompt) { HR.usePrompt(0); haptic(hand, 0.45, 40); return; }
    var u = { hand: hand, ray: rays[hand], handled: false };
    HR.bus.emit('xr:use', u);
    if (u.handled) { c.toolUse = true; return; }
    if (list.length && HR.usePrompt) { HR.usePrompt(0); haptic(hand, 0.45, 40); return; }
    if (HR.pickAlong) { HR.pickAlong(rays[hand].origin, rayQuat(hand, tq2)); haptic(hand, 0.2, 20); }
  }

  // ======================================================================= inmatning (före core:s spelaruppdatering)
  var snap = { armed: true, flightArmed: true }, tele = { aiming: false, valid: false, pos: new V3() };
  function resetInput() {
    var x = HR._xin; if (!x) return;
    x.fwd = x.strafe = x.lift = x.yaw = x.pitch = x.mx = x.mz = x.up = 0; x.boost = x.brake = x.run = x.jump = false;
  }
  function dz(v) { var a = Math.abs(v); return a < 0.14 ? 0 : (v > 0 ? 1 : -1) * (a - 0.14) / 0.86; }
  function btnPressed(gp, i) { var b = gp && gp.buttons && gp.buttons[i]; return !!(b && (b.pressed || b.value > 0.55)); }
  function btnVal(gp, i) { var b = gp && gp.buttons && gp.buttons[i]; return b ? (b.value || (b.pressed ? 1 : 0)) : 0; }
  var AX_L = [0, 0], AX_R = [0, 0], AX_NONE = [];
  function axes(gp, out) { var a = gp && gp.axes || AX_NONE, o = a.length >= 4 ? 2 : 0; out[0] = a[o] || 0; out[1] = a[o + 1] || 0; return out; }
  function edge(c, name, now) { var was = c.prev[name]; c.prev[name] = now; return now && !was; }

  function preInput(dt) {
    var x = HR._xin; if (!x) return;
    resetInput();
    if (!presenting) return;
    var L = api.controller('left'), R = api.controller('right');
    var lg = L && L.source && L.source.gamepad, rg = R && R.source && R.source.gamepad;
    var la = axes(lg, AX_L), ra = axes(rg, AX_R), walk = HR.state.mode === 'walk';
    for (var i = 0; i < ctrls.length; i++) { if (ctrls[i].selecting) ctrls[i].selT += dt; }

    // knappar: A/X = första kontextknappen, B/Y = meny, vänster spak-klick = centrera om
    [L, R].forEach(function (c) {
      if (!c || !c.source) return; var gp = c.source.gamepad;
      var a = btnPressed(gp, 4), b = btnPressed(gp, 5), st = btnPressed(gp, 3);
      var na = c.hand === 'left' ? 'x' : 'a', nb = c.hand === 'left' ? 'y' : 'b';
      if (a !== c.prev.a) HR.bus.emit('xr:button', { hand: c.hand, name: na, pressed: a });
      if (b !== c.prev.b) HR.bus.emit('xr:button', { hand: c.hand, name: nb, pressed: b });
      if (st !== c.prev.stick) HR.bus.emit('xr:button', { hand: c.hand, name: 'stick', pressed: st });
      if (edge(c, 'a', a) && !HR.state.modal) { if (HR.usePrompt && HR.usePrompt(0)) haptic(c.hand, 0.45, 40); }
      if (edge(c, 'b', b)) HR.bus.emit('xr:menu', { hand: c.hand });
      if (edge(c, 'stick', st)) { if (c.hand === 'left') { calib.pending = true; haptic('left', 0.25, 30); } else if (walk) x.jump = true; }
    });

    var lt = L ? btnVal(lg, 0) : 0, rt = R ? btnVal(rg, 0) : 0, ls = L ? btnVal(lg, 1) : 0, rs = R ? btnVal(rg, 1) : 0;
    var lx = dz(la[0]), ly = dz(la[1]), rx = dz(ra[0]), ry = dz(ra[1]);
    if (!walk) {
      x.fwd = -ly; x.strafe = lx;
      x.lift = (rs > 0.5 && !(R && R.sqHandled) ? 1 : 0) - (ls > 0.5 && !(L && L.sqHandled) ? 1 : 0);
      if (comfort.smooth || !comfort.snapTurn) { x.yaw = -rx * 1.5 * dt; }
      else {
        if (Math.abs(ra[0]) < 0.35) snap.flightArmed = true;
        if (snap.flightArmed && Math.abs(ra[0]) > 0.75) { snap.flightArmed = false; x.yaw = -Math.sign(ra[0]) * comfort.snapTurn * Math.PI / 180; fadeKick(); }
      }
      x.pitch = -ry * 1.1 * dt;
      x.boost = !!(R && R.selecting && !R.selHandled && R.selT > 0.25 && rt > 0.5);
      x.brake = !!(L && L.selecting && !L.selHandled && lt > 0.5);
      tele.aiming = false;
    } else {
      // gå dit huvudet tittar
      var hy = headYawLocal(), sh = Math.sin(hy), ch = Math.cos(hy), mz = -ly, mx = lx;
      x.mx = mz * -sh + mx * ch; x.mz = mz * ch + mx * sh;
      x.run = !!(L && L.selecting && !L.selHandled);
      var W = HR.walk, g = W && W.place ? (W.place.gravity == null ? 9.8 : W.place.gravity) : 9.8;
      if (g === 0) x.up = (rs > 0.5 ? 1 : 0) - (ls > 0.5 ? 1 : 0);
      // höger spak: framåt = teleport, sidled = vridning
      var wantTele = g !== 0 && ra[1] < -0.7 && Math.abs(ra[0]) < 0.6;
      if (wantTele) { tele.aiming = true; computeArc(); }
      else if (tele.aiming && Math.abs(ra[1]) < 0.35) { tele.aiming = false; if (tele.valid) doTeleport(); hideArc(); }
      else if (tele.aiming && ra[1] >= -0.7) { /* håller kvar bågen tills spaken släpps */ computeArc(); }
      if (!tele.aiming) {
        if (comfort.smooth) { if (W) W.yaw -= rx * 1.8 * dt; }
        else {
          if (Math.abs(ra[0]) < 0.35) snap.armed = true;
          if (snap.armed && Math.abs(ra[0]) > 0.75 && W) { snap.armed = false; W.yaw -= Math.sign(ra[0]) * (comfort.snapTurn || 30) * Math.PI / 180; fadeKick(); }
        }
      }
    }
  }
  function headYawLocal() { te.setFromQuaternion(head.q, 'YXZ'); return te.y - calib.yaw; }

  // ======================================================================= riggen (efter core:s spelaruppdatering)
  var P = HR.player;
  function readHead() {
    var f = HR._xrFrame, R = HR.renderer, ref = R && R.xr && R.xr.getReferenceSpace && R.xr.getReferenceSpace();
    if (!f || !ref) return false;
    var pose = null; try { pose = f.getViewerPose(ref); } catch (e) { pose = null; }
    if (!pose) return false;
    var t = pose.transform, o = t.orientation, p = t.position;
    head.p.set(p.x, p.y, p.z); head.q.set(o.x, o.y, o.z, o.w);
    return true;
  }
  function doCalibrate() {
    calib.p.copy(head.p); te.setFromQuaternion(head.q, 'YXZ'); calib.yaw = te.y; calib.pending = false; head.last.copy(head.p);
  }
  function postRig(dt) {
    if (!presenting) return;
    var got = readHead();
    if (got && (calib.pending || !head.has)) { doCalibrate(); head.has = true; }
    var walk = HR.state.mode === 'walk' && HR.walk && HR.walk.place, W = HR.walk;
    if (walk) {
      var grp = W.place.group, a = W.yaw - calib.yaw;
      // fysiska steg flyttar fötterna (krockar tar core hand om nästa bildruta)
      if (got) {
        tv.set(head.p.x - head.last.x, 0, head.p.z - head.last.z);
        if (tv.lengthSq() < 0.25) { tv.applyAxisAngle(AY, a); W.pos.x += tv.x; W.pos.z += tv.z; }
        head.last.copy(head.p);
      }
      tq.setFromAxisAngle(AY, a);
      tv.set(head.p.x, 0, head.p.z).applyQuaternion(tq);
      tv2.set(W.pos.x - tv.x, W.pos.y + (W.eye - calib.p.y), W.pos.z - tv.z);
      if (grp) { tv2.applyQuaternion(grp.quaternion).add(grp.position); rig.quaternion.copy(grp.quaternion).multiply(tq); }
      else rig.quaternion.copy(tq);
      rig.position.copy(tv2);
      // blick och sikte till core (platslokalt)
      te.setFromQuaternion(head.q, 'YXZ'); W.pitch = U.clamp(te.x, -1.45, 1.45);
      showCockpit(false);
    } else {
      tq.setFromAxisAngle(AY, -calib.yaw); rig.quaternion.copy(P.quaternion).multiply(tq);
      tv.copy(calib.p).applyQuaternion(rig.quaternion);
      rig.position.copy(P.position).sub(tv);
      showCockpit(api.cockpit && HR.state.mode === 'flight' && !outsideScene(dt));
      if (W) { W.aim = null; W.gaze = null; }
    }
    rig.updateMatrixWorld(true);
    updateRays();
    if (walk) updateAim();
    headToCamera();
    try { perfTick(dt); } catch (e) { if (!perf.err) { perf.err = 1; if (HR.fail) HR.fail('xr.perf', e); } }
    // komfortvinjett: vridning och fart
    tq2.copy(prevRigQ).invert().multiply(rig.quaternion); var ang = 2 * Math.acos(Math.min(1, Math.abs(tq2.w)));
    prevRigQ.copy(rig.quaternion);
    turnRate = U.damp(turnRate, dt > 0 ? Math.min(ang / dt, 6) : 0, 10, dt);
    var mv = walk ? Math.hypot(W.vel.x, W.vel.z) / 6 : Math.min(1, (P.speed || 0) / (P.cruise * 2.5)) * 0.5;
    moveAmt = U.damp(moveAmt, Math.min(1, mv), 6, dt);
  }
  var aimO = new V3(), aimD = new V3(), aim = { origin: aimO, dir: aimD }, invQ = new Q4();
  var gzO = new V3(), gzD = new V3(), gaze = { origin: gzO, dir: gzD };
  function updateAim() {
    var W = HR.walk, grp = W.place.group, r = rays.right; if (!grp) { W.aim = W.gaze = null; return; }
    invQ.copy(grp.quaternion).invert();
    // huvudets blick (platslokalt)
    tv.copy(head.p).applyMatrix4(rig.matrixWorld); gzO.copy(tv).sub(grp.position).applyQuaternion(invQ);
    tq.copy(rig.quaternion).multiply(head.q); gzD.set(0, 0, -1).applyQuaternion(tq).applyQuaternion(invQ).normalize();
    W.gaze = gaze;
    if (!api.controller('right')) { W.aim = null; return; }
    aimO.copy(r.origin).sub(grp.position).applyQuaternion(invQ);
    aimD.copy(r.dir).applyQuaternion(invQ).normalize();
    W.aim = aim;
  }
  // HR.camera = huvudets pose i världen (moduler som läser kamerans position/riktning ser det spelaren ser)
  function headToCamera() {
    var C = HR.camera; if (!C) return;
    tv.copy(head.p).applyMatrix4(rig.matrixWorld); C.position.copy(tv);
    C.quaternion.copy(rig.quaternion).multiply(head.q); C.updateMatrixWorld(true);
  }

  // ---- skeppets cockpit runt pilotstolen i flygläge
  // ======================================================================= prestanda i VR (Quest 2)
  // Bara medan sessionen pågår; allt återställs vid avslut. Inga allokeringar i tick().
  //  - ljusbudget: högst LIGHT_MAX lokala punkt-/spotljus synliga (de som lyser mest där huvudet är); solen
  //    (avstånd 0), halvklotljuset och riktade ljus räknas inte. Antalet hålls konstant => ingen omkompilering.
  //  - partiklar: stora Points-moln (stjärnor, damm, regn) ritas till hälften via drawRange.
  //  - småsaker långt bort (skyltar, affischer, smådetaljer) i platsen man går i: göms när de syns mindre än
  //    ~0,7° (r/d < CULL_K). Allt göms via layers (inte .visible), så modulernas egna visa/göm störs inte.
  var LIGHT_MAX = 3, CULL_K = 0.018, CHAR_FAR = 24;
  var perf = { on: false, lights: [], hidden: [], scanT: 0, tickT: 0, cullT: 0, pts: [], score: [], small: [], chars: [], culled: [], place: null,
    camP: new THREE.Vector3(), lp: new THREE.Vector3() };
  function hideL(o) { if (o.userData.xrMask == null) { o.userData.xrMask = o.layers.mask; o.layers.mask = 0; } }
  function showL(o) { if (o.userData.xrMask != null) { o.layers.mask = o.userData.xrMask; o.userData.xrMask = null; } }
  function perfCollect(o) {
    if ((o.isPointLight || o.isSpotLight) && o.distance > 0 && o !== HR.sunLight) perf.lights.push(o);
    else if (o.isPoints && o.geometry && o.geometry.attributes && o.geometry.attributes.position && !o.userData.xrHalf) {
      var g = o.geometry, n = g.attributes.position.count;
      if (n >= 600 && g.drawRange.count === Infinity && !g.index) { o.userData.xrHalf = true; g.setDrawRange(0, Math.ceil(n / 2)); perf.pts.push(o); }
    }
  }
  function perfScan() {
    perf.lights.length = 0;
    try { HR.scene.traverse(perfCollect); } catch (e) {}
    // platsens småsaker: raka barn till platsgruppen som är enkla meshar/sprites
    var pl = HR.walk && HR.walk.place, g = pl && pl.group;
    if (pl !== perf.place) { unCull(); perf.small.length = 0; perf.chars.length = 0; perf.place = pl;
      if (g) for (var i = 0; i < g.children.length; i++) { var o = g.children[i];
        if (o.isGroup && /^char:/.test(o.name)) { var cm = []; o.traverse(function (x) { if (x.isMesh || x.isPoints || x.isSprite) cm.push(x); }); if (cm.length) perf.chars.push({ g: o, m: cm }); continue; }
        if (!(o.isMesh || o.isSprite) || o.isSkinnedMesh || o.children.length || !o.geometry) continue;
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        var bs = o.geometry.boundingSphere; if (!bs || !(bs.radius > 0) || bs.radius > 6) continue;
        perf.small.push(o);
      }
    }
  }
  function unCull() { for (var i = 0; i < perf.culled.length; i++) showL(perf.culled[i]); perf.culled.length = 0; }
  function perfStart() { perf.lastS = 0; perf.on = true; perf.scanT = 0; perf.tickT = 0; perf.cullT = 0; perf.place = null; }
  function perfStop() {
    perf.on = false;
    for (var i = 0; i < perf.hidden.length; i++) showL(perf.hidden[i]);
    perf.hidden.length = 0; unCull(); perf.small.length = 0; perf.chars.length = 0; perf.place = null;
    for (var j = 0; j < perf.pts.length; j++) { var o = perf.pts[j]; o.userData.xrHalf = false; try { o.geometry.setDrawRange(0, Infinity); } catch (e) {} }
    perf.pts.length = 0; perf.lights.length = 0;
  }
  function perfTick(dt) {
    if (!perf.on) return;
    // väggklocka: oberoende av spelets dt (som är tak-begränsat)
    var nowS = performance.now() / 1000; dt = perf.lastS ? Math.min(1, nowS - perf.lastS) : 0; perf.lastS = nowS;
    perf.scanT -= dt; if (perf.scanT <= 0) { perf.scanT = 1; perfScan(); }
    if (HR.camera) perf.camP.setFromMatrixPosition(HR.camera.matrixWorld);
    var i;
    perf.cullT -= dt;
    if (perf.cullT <= 0) {
      perf.cullT = 0.4; unCull();
      var sm = perf.small, sc = perf.lp;
      for (i = 0; i < sm.length; i++) { var o = sm[i], bs = o.geometry.boundingSphere;
        sc.copy(bs.center).applyMatrix4(o.matrixWorld);
        var r = bs.radius * Math.max(o.scale.x, o.scale.y, o.scale.z), d = sc.distanceTo(perf.camP);
        if (d > 6 && r / d < CULL_K) { hideL(o); perf.culled.push(o); } }
      // figurer långt bort (kropp + skuggfläck = 2 ritanrop var)
      var ch = perf.chars;
      for (i = 0; i < ch.length; i++) { var cg = ch[i].g; if (!cg.parent) continue;
        sc.setFromMatrixPosition(cg.matrixWorld);
        if (sc.distanceTo(perf.camP) > CHAR_FAR) for (var j = 0; j < ch[i].m.length; j++) { hideL(ch[i].m[j]); perf.culled.push(ch[i].m[j]); } }
    }
    perf.tickT -= dt; if (perf.tickT > 0) return; perf.tickT = 0.2;
    var L = perf.lights, S = perf.score, k;
    for (i = 0; i < perf.hidden.length; i++) showL(perf.hidden[i]);
    perf.hidden.length = 0; S.length = L.length;
    for (i = 0; i < L.length; i++) {
      var l = L[i], vis = l.visible, p = l.parent, top = l;
      while (vis && p) { if (!p.visible) vis = false; top = p; p = p.parent; }
      if (!vis || top !== HR.scene) { S[i] = -2; continue; }
      perf.lp.setFromMatrixPosition(l.matrixWorld);
      var dd = perf.lp.distanceTo(perf.camP);
      S[i] = l.intensity > 0 ? l.intensity * Math.max(0, 1 - dd / (l.distance * 1.5)) + 0.001 / (1 + dd) : -1;
    }
    for (k = 0; k < LIGHT_MAX; k++) {
      var bi = -1, bsc = -1.5;
      for (i = 0; i < L.length; i++) if (S[i] > bsc) { bsc = S[i]; bi = i; }
      if (bi < 0) break; S[bi] = -3;
    }
    for (i = 0; i < L.length; i++) if (S[i] > -2 && S[i] !== -3) { hideL(L[i]); perf.hidden.push(L[i]); }
  }
  var cockpitOn = false;
  // Scener som ritar skeppets utsida själva (Ronnys rymdpromenad: skrovet + Ronny framför nosen, byggd för
  // datorns vy utan 3D-hytt). Där skulle instrumentbrädan skymma allt, så hytten göms medan scenen pågår.
  var outT = 0, outOn = false;
  function outsideScene(dt) {
    outT -= dt || 0; if (outT > 0) return outOn; outT = 0.25;
    var on = false; try { var R = HR.ronnyeva, st = R && R.state && R.state(); on = !!(st && st.scene); } catch (e) { on = false; }
    return (outOn = on);
  }
  function showCockpit(on) {
    var place = HR.places && HR.places.get && HR.places.get('ship');
    if (!place) { cockpitOn = false; return; }
    if (on) {
      var g = place.group || (HR.ensurePlace && HR.ensurePlace('ship')); if (!g) return;
      if (!g.parent) HR.scene.add(g);
      g.quaternion.copy(P.quaternion);
      tv.copy(SEAT_EYE).applyQuaternion(P.quaternion); g.position.copy(P.position).sub(tv);
      g.visible = true; cockpitOn = true;
    } else if (cockpitOn) {
      cockpitOn = false;
      var g2 = place.group;
      if (g2 && g2.parent && !(HR.walk && HR.walk.place === place)) g2.parent.remove(g2);
    }
  }

  // ======================================================================= teleportbåge
  var ARC_N = 48;
  var arc = (function () {
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC_N * 3), 3));
    var line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x5fe0c8, transparent: true, opacity: 0.9 }));
    line.frustumCulled = false; line.visible = false; line.name = 'xr:arc';
    var ring = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 32), new THREE.MeshBasicMaterial({ color: 0x5fe0c8, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
    ring.visible = false; ring.name = 'xr:arc-ring';
    return { line: line, ring: ring, local: [] };
  })();
  for (var ai = 0; ai < ARC_N; ai++) arc.local.push(new V3());
  var arcP = new V3(), arcV = new V3();
  function computeArc() {
    var W = HR.walk, pl = W && W.place, grp = pl && pl.group; if (!grp || !api.controller('right')) { hideArc(); return; }
    var r = rays.right; invQ.copy(grp.quaternion).invert();
    arcP.copy(r.origin).sub(grp.position).applyQuaternion(invQ);
    arcV.copy(r.dir).applyQuaternion(invQ).normalize().multiplyScalar(7.5);
    var n = 0, hit = false, cols = pl.colliders || [], bd = pl.bounds, dtS = 0.045;
    tele.valid = false;
    for (var i = 0; i < ARC_N; i++) {
      arc.local[i].copy(arcP); n = i + 1;
      var gy = W.groundAt(arcP.x, arcP.z, arcP.y + 0.3);
      if (i > 0 && gy != null && arcP.y <= gy + 0.02) {
        arcP.y = gy; arc.local[i].copy(arcP); hit = true; break;
      }
      // väggar: bågen stannar i en låda
      var blocked = false;
      for (var k = 0; k < cols.length; k++) { var b = cols[k]; if (arcP.x > b[0] && arcP.x < b[3] && arcP.z > b[2] && arcP.z < b[5] && arcP.y > b[1] && arcP.y < b[4] - 0.05) { blocked = true; break; } }
      if (blocked) break;
      arcP.addScaledVector(arcV, dtS); arcV.y -= 9.8 * dtS;
    }
    if (hit) {
      var ok = true;
      if (bd) ok = arcP.x >= bd.minX && arcP.x <= bd.maxX && arcP.z >= bd.minZ && arcP.z <= bd.maxZ;
      if (ok && Math.hypot(arcP.x - W.pos.x, arcP.z - W.pos.z) > 12) ok = false;
      // inte upp på möbler: landningen får ligga högst 0,45 m över platsens eget golv där
      if (ok && pl.groundAt) { var base = null; try { base = pl.groundAt(arcP.x, arcP.z, arcP.y + 0.3); } catch (e) { base = null; } if (base != null && isFinite(base) && arcP.y > base + 0.45) ok = false; }
      // fötterna får inte hamna inuti en låda
      for (var k2 = 0; ok && k2 < cols.length; k2++) { var c = cols[k2]; if (arcP.x > c[0] - 0.2 && arcP.x < c[3] + 0.2 && arcP.z > c[2] - 0.2 && arcP.z < c[5] + 0.2 && c[4] > arcP.y + 0.4 && c[1] < arcP.y + 1.7) ok = false; }
      tele.valid = ok; if (ok) tele.pos.copy(arcP);
    }
    var pos = arc.line.geometry.attributes.position;
    for (var j = 0; j < ARC_N; j++) { tv.copy(arc.local[Math.min(j, n - 1)]).applyQuaternion(grp.quaternion).add(grp.position); pos.setXYZ(j, tv.x, tv.y, tv.z); }
    pos.needsUpdate = true;
    var col = tele.valid ? 0x5fe0c8 : 0xff5a4a; arc.line.material.color.setHex(col); arc.ring.material.color.setHex(col);
    arc.line.visible = true;
    if (hit) {
      arc.ring.visible = true; tv.copy(arcP); tv.y += 0.02; tv.applyQuaternion(grp.quaternion).add(grp.position); arc.ring.position.copy(tv);
      arc.ring.quaternion.copy(grp.quaternion); tq.setFromAxisAngle(tv2.set(1, 0, 0), -Math.PI / 2); arc.ring.quaternion.multiply(tq);
    } else arc.ring.visible = false;
  }
  function hideArc() { arc.line.visible = false; arc.ring.visible = false; tele.valid = false; }
  function doTeleport() {
    var W = HR.walk; if (!W || !W.place) return;
    W.teleport(tv.copy(tele.pos)); fadeKick(0.5); haptic('right', 0.3, 30);
    HR.bus.emit('xr:teleport', { pos: tele.pos.clone() });
  }

  // ======================================================================= komfort: vinjett och tonsfär
  var vig = (function () {
    var m = new THREE.ShaderMaterial({
      uniforms: { uK: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'precision mediump float; varying vec2 vP; uniform float uK; void main(){ float r = length(vP); float a = smoothstep(mix(1.05, 0.38, uK), mix(1.25, 0.72, uK), r) * min(1.0, uK * 1.6); gl_FragColor = vec4(0.0, 0.0, 0.0, a); }'
    });
    var mesh = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), m);
    mesh.position.z = -0.32; mesh.scale.setScalar(0.32); mesh.renderOrder = 9900; mesh.layers.set(LAYER); mesh.frustumCulled = false; mesh.visible = false; mesh.name = 'xr:vignette';
    return mesh;
  })();
  var fxSphere = (function () {
    var m = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false, depthWrite: false });
    var mesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), m);
    mesh.renderOrder = 9800; mesh.layers.set(LAYER); mesh.frustumCulled = false; mesh.visible = false; mesh.name = 'xr:fx';
    return mesh;
  })();
  var kick = 0;
  function fadeKick(k) { kick = Math.max(kick, k == null ? 0.35 : k); }
  var vigK = 0;
  function updateComfort(dt) {
    var want = 0;
    if (comfort.vignette) want = U.clamp(turnRate * 0.35 + moveAmt * 0.55, 0, 0.85);
    vigK = U.damp(vigK, want, want > vigK ? 8 : 3, dt);
    vig.material.uniforms.uK.value = vigK; vig.visible = vigK > 0.02;
    // blixt / varp / hyper / tidsresa: billiga ersättare för efterbehandlingen
    var p = HR.post.params, f = U.clamp(p.flash || 0, 0, 1), w = U.clamp(p.warp || 0, 0, 1), h = U.clamp(p.hyper || 0, 0, 1);
    kick = Math.max(0, kick - dt * 3);
    var op = Math.max(f, w * 0.35, h * 0.18, kick), M = fxSphere.material;
    if (f >= w * 0.35 && f >= h * 0.18 && f >= kick) M.color.setRGB(p.flashColor[0], p.flashColor[1], p.flashColor[2]);
    else if (kick > w * 0.35 && kick > h * 0.18) M.color.setRGB(0, 0, 0);
    else if (w * 0.35 >= h * 0.18) M.color.setRGB(0.35, 0.55, 1.0);
    else M.color.setRGB(0.55, 0.25, 0.85);
    M.opacity = op; fxSphere.visible = op > 0.01;
  }

  // ======================================================================= ritning i VR
  var screenSpace = null, lastBg = new THREE.Color(), ssTry = 0;
  function findScreenSpace() {
    if (screenSpace && ssTry++ % 90) return;
    screenSpace = [];
    // skärmrymdsramen och verktyget som sitter fast framför desktop-kameran passar inte i VR (göms bara under ritningen)
    ['ship:frame'].forEach(function (n) { var o = HR.scene && HR.scene.getObjectByName(n); if (o) screenSpace.push(o); });
  }
  var ssVis = [], vrCam = null;
  function mask(m) { if (!vrCam) return; vrCam.layers.mask = m; var subs = vrCam.cameras || []; for (var k = 0; k < subs.length; k++) subs[k].layers.mask = m; }
  function renderXR(t) {
    var R = HR.renderer, S = HR.scene; if (!R || !S) return false;
    if (!screenSpace || screenSpace.length < 1) findScreenSpace();
    headToCamera();                                                   // ta bort andra modulers kameragung/skak
    for (var i = 0; i < screenSpace.length; i++) { ssVis[i] = screenSpace[i].visible; screenSpace[i].visible = false; }
    cam.near = 0.05; cam.far = HR.camera.far || 150000;
    lastBg.setRGB(HR.env.bg[0], HR.env.bg[1], HR.env.bg[2]); R.setClearColor(lastBg, 1);
    var vr = R.xr.getCamera(cam); vrCam = vr;
    try {
      R.setRenderTarget(null);
      mask(1); R.autoClear = true; R.render(S, cam);
      var m2 = (HR.spaceFx !== false ? (1 << HR.OVERLAY_LAYER) : 0) | (1 << LAYER);
      mask(m2); R.autoClear = false; R.clearDepth(); R.render(S, cam);
    } finally {
      R.autoClear = true; mask(1);
      for (var j = 0; j < screenSpace.length; j++) screenSpace[j].visible = ssVis[j];
    }
    return true;
  }

  // ======================================================================= ingång: knapp på startskärmen och i menyn
  var entry = null, entryMsg = null;
  function buildEntry() {
    var st = document.createElement('style');
    st.textContent = '.xr-entry{margin:16px 0 0;display:flex;flex-direction:column;align-items:flex-start;gap:6px;max-width:100%}' +
      '.xr-entry .btn{min-height:44px;padding:10px 22px;font-size:15px;display:inline-flex;align-items:center;gap:8px}' +
      '.xr-entry .xr-msg{margin:0;font-size:12.5px;line-height:1.35;color:var(--text,#e9e6dc);background:var(--glass,rgba(8,10,16,.8));border:1px solid var(--line,rgba(255,255,255,.12));border-radius:8px;padding:6px 10px}' +
      '.xr-entry .xr-msg.hide{display:none}.xr-entry.hide{display:none}' +
      'body.xr-on #start, body.xr-on .xr-entry{display:none}';
    document.head.appendChild(st);
    var el = HR.ui.el;
    var b = el('button', { class: 'btn', type: 'button', id: 'xrEnter', 'aria-label': 'Gå in i VR', html: '<svg width="20" height="14" viewBox="0 0 20 14" aria-hidden="true"><path d="M2 2h16a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-5l-2-3h-2l-2 3H2a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="1.6"/></svg><span>Gå in i VR</span>' });
    HR.ui.help(b, 'Startar spelet i VR-headsetet (Meta Quest). Du flyger med spakarna och pekar med handkontrollerna.');
    b.addEventListener('click', function () { enter(); });
    entryMsg = el('p', { class: 'xr-msg hide', role: 'status' });
    entry = el('div', { class: 'xr-entry' }, [b, entryMsg]);
    // ett eget element sist i startkortet (kortets egen markup rörs inte)
    var card = document.querySelector('#start .startcard') || document.getElementById('start');
    if (card) card.appendChild(entry); else document.body.appendChild(entry);
    HR.bus.on('start', function () { if (entry) entry.classList.add('hide'); });
    if (HR.state.started) entry.classList.add('hide');
  }
  function addMenuEntry() {
    try {
      if (HR.menu && HR.menu.add) HR.menu.add({ id: 'xr', label: 'Gå in i VR', icon: '◐', help: 'Startar VR-läget i ett Quest-headset.', sub: 'Meta Quest', onClick: function () { enter(); } });
    } catch (e) { HR.fail('xr.menu', e); }
  }

  // ======================================================================= modul
  HR.register({
    id: 'xr',
    init: function () {
      if (!HR.renderer || !HR.renderer.xr) return;
      HR.scene.add(rig);
      HR.scene.add(arc.line); HR.scene.add(arc.ring);
      cam.add(vig); cam.add(fxSphere);
      initControllers();
      HR._hooks.pre = preInput;
      HR._hooks.post = postRig;
      HR._hooks.render = renderXR;
      HR.bus.on('discover', function () { haptic('both', 0.6, 110); });
      HR.bus.on('death', function () { haptic('both', 1, 300); });
      HR.bus.on('ui', function (p) { if (p && p.kind === 'alert') haptic('both', 0.5, 80); else if (p && p.kind === 'reward') haptic('both', 0.35, 60); });
      HR.bus.on('mode', function () { hideArc(); calib.pending = true; });
      supported().then(function (ok) {
        if (!ok) return;
        try { buildEntry(); addMenuEntry(); } catch (e) { HR.fail('xr.entry', e); }
      });
    },
    update: function (dt) {
      if (!presenting) return;
      updateComfort(dt);
    }
  });
})();
