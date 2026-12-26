/* Hyperrealm — wormhole.js
   Maskhål: spelets snabbresenät. Varje mynning är en SFÄR som visar den andra sidans himmel,
   hoptryckt som i en glaskula (aldrig en tratt). Parvisa mynningar wh:<typ>-a / wh:<typ>-b,
   ensamma icke-genomfarbara wh:<typ>. Äger efterbehandlingsparametern `warp`.
   Sänder 'wormhole:enter' {entity,to}, 'wormhole:exit' {entity,from}, 'wormhole:bounce' {entity}.
   Exponerar HR.hyperHub (Vector3) och HR.wormhole { mouths, travel(entity), busy }. */
(function () {
  'use strict';
  var HR = window.HR, THREE = HR.THREE, U = HR.util;
  var WD = (HR.data && HR.data.wormholes) || { types: [], concepts: [], quantum: [] };
  var TL = (HR.data && HR.data.timeline) || { nowLogT: 10.1395, minLogT: -51, maxLogT: 106 };

  // Hyperrealm-navet: bestäms redan när filen laddas så att alla moduler ser samma punkt.
  try { if (!HR.hyperHub) HR.hyperHub = HR.world.place('hyper-hub', 7600, 8200); } catch (e) { HR.hyperHub = new THREE.Vector3(5600, 900, -5400); }

  var LAYOUT = [
    { type: 'morris-thorne', R: 40, a: [560, 760], b: [5200, 5800] },
    { type: 'visser-thin-shell', R: 30, a: [1500, 2100], b: [3600, 4300] },
    { type: 'ellis-drainhole', R: 34, a: [2300, 2900], b: [4500, 5200] },
    { type: 'time-machine', R: 36, a: [1900, 2600], b: [3000, 3700] },
    { type: 'hyperrealm-conduit', R: 38, a: [1000, 1600], b: 'hub' },
    { type: 'einstein-rosen', R: 28, a: [2700, 3400] },
    { type: 'kerr-ring', R: 32, a: [3900, 4700] }
  ];
  var BOUNCE_TEXT = {
    'einstein-rosen': 'Halsen snörptes av fortare än ljuset hinner igenom, så vi kastades tillbaka. En Einstein–Rosen-brygga går inte att passera.',
    'kerr-ring': 'Passagen stängdes: strålningen som faller in blåförskjuts utan gräns vid den inre horisonten. Genvägen genom Kerr-ringen är bara spekulation.'
  };
  var TIME_CONCEPTS = ['chronology-protection', 'closed-timelike-curves', 'grandfather-novikov'];

  var mouths = [], trip = null, cooldown = 0, tripTimer = null, slowT = 0, builtLogT = TL.nowLogT;
  var tunnel = null, tunnelU = null, flashEl = null, flashT = 0;
  var shared = { uTime: { value: 0 }, uPix: { value: 0.001 }, uFlash: { value: 0 }, uFlashColor: { value: new THREE.Vector3(1, 1, 1) } };
  var v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), m4 = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);

  function typeOf(id) { for (var i = 0; i < WD.types.length; i++) if (WD.types[i].id === id) return WD.types[i]; return null; }
  function hexToVec(hex, fallback) {
    var c = new THREE.Color(); try { c.set(hex || fallback); } catch (e) { c.set(fallback); }
    return new THREE.Vector3(c.r, c.g, c.b);
  }
  function shortText(text, max) {
    var parts = String(text || '').split(/(?<=[.!?])\s+/), out = '';
    for (var i = 0; i < parts.length; i++) { if (out && (out.length + parts[i].length + 1) > max) break; out += (out ? ' ' : '') + parts[i]; }
    return out || String(text || '').slice(0, max);
  }

  // ---------- shaders ----------
  var NOISE = [
    'float h31(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }',
    'float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),',
    '             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }',
    'float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < OCT; i++) { s += a * vn(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s; }'
  ].join('\n');

  var MOUTH_VS = 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
  var MOUTH_FS = [
    'precision highp float;',
    'uniform vec3 uCenter, uThroat, uRim, uFlashColor;',
    'uniform float uR, uTime, uPix, uDist, uFlick, uSeed, uFade, uFlash;',
    'varying vec3 vW;',
    NOISE,
    'float stars(vec3 d, float sc){ vec3 p = d * sc; vec3 i = floor(p); vec3 f = fract(p) - 0.5; float h = h31(i + uSeed);',
    '  vec3 o = vec3(h31(i + 1.3), h31(i + 7.1), h31(i + 3.7)) - 0.5; float r = length(f - o * 0.6);',
    '  return step(0.68, h) * smoothstep(0.13, 0.0, r) * (0.5 + (h - 0.68) * 7.0); }',
    'vec3 sky(vec3 d, float detail){',
    '  float ca = cos(uTime * 0.025 + uSeed), sa = sin(uTime * 0.025 + uSeed); d = vec3(d.x * ca - d.z * sa, d.y, d.x * sa + d.z * ca);',
    '  float n = fbm(d * 1.7 + uSeed); float n2 = fbm(d * 3.9 - uSeed * 1.3 + n * 1.5);',
    '  float m = smoothstep(0.36, 0.78, n); vec3 neb = uThroat * (0.05 + 1.9 * m) + mix(uThroat, uRim, 0.7) * pow(n2, 4.0) * 5.0 * (0.15 + m);',
    '  float band = pow(1.0 - abs(dot(d, normalize(vec3(0.3, 0.8, 0.5)))), 5.0); neb += (uRim * 0.4 + uThroat) * band * band * (0.2 + n);',
    '  float st = stars(d, 20.0) + stars(d.zxy, 43.0) * 0.7;',
    '  return neb + mix(vec3(1.0, 0.96, 0.9), uRim, 0.25) * st * 4.0 * detail;',
    '}',
    'void main(){',
    '  vec3 ro = cameraPosition, rd = normalize(vW - ro), oc = ro - uCenter;',
    '  float bq = dot(oc, rd), oo = dot(oc, oc), c = oo - uR * uR, h = bq * bq - c;',
    '  float fw = max(sqrt(oo) * uPix / uR, 0.0015) * 1.5;',
    '  float b = sqrt(max(oo - bq * bq, 0.0)) / uR;',
    '  if (bq > 0.0 && c > 0.0) b = 99.0;',
    '  float fl = 1.0 - uFlick * (0.5 * vn(vec3(uTime * 7.0, uSeed, 0.0)) + 0.3 * step(0.78, vn(vec3(uTime * 23.0, 3.0, uSeed))));',
    '  float detail = clamp(1.0 - fw * 5.0, 0.0, 1.0);',
    '  vec3 col = vec3(0.0); float a = 0.0;',
    '  if (c < 0.0) { col = sky(rd, 1.0) * fl; a = 1.0; }',
    '  else if (b < 1.0) {',
    '    float t = -bq - sqrt(max(h, 0.0)); vec3 n = (oc + rd * t) / uR;',
    '    float bb = clamp(b + uFlick * 0.025 * sin(uTime * 31.0 + b * 40.0 + n.y * 9.0), 0.0, 0.999);',
    '    vec3 ax = cross(rd, n); float al = length(ax); ax = al > 1e-4 ? ax / al : vec3(0.0, 1.0, 0.0);',
    '    float th = bb * (0.5 + 1.5 * uDist) + uDist * 0.10 * bb * bb * bb / (1.05 - bb);',   // glaskula: allt mer hoptryckt mot kanten
    '    vec3 d = rd * cos(th) + cross(ax, rd) * sin(th);',
    '    col = sky(d, detail * (1.0 - bb * bb * bb * 0.6)) * fl;',
    '    col *= 0.75 + 0.25 * sqrt(1.0 - bb * bb);',
    '    float rr = (b - 0.978) / 0.013; col += uRim * (exp(-rr * rr) * 2.6 + pow(b, 12.0) * 0.35) * (0.6 + 0.4 * fl);',   // Einsteinring
    '    a = 1.0 - smoothstep(1.0 - fw, 1.0, b);',
    '  }',
    '  col = mix(col, uFlashColor * 1.5, clamp(uFlash, 0.0, 1.0));',
    '  col = 1.0 - exp(-col * 1.25);',
    '  float e = max(b - 1.0, 0.0);',
    '  vec3 halo = uRim * (0.55 * exp(-e * 8.0) + 0.07 / (1.0 + e * e * 40.0)) * smoothstep(2.35, 1.25, b) * step(b, 50.0) * (1.0 + min(fw * 8.0, 1.2)) * (0.7 + 0.3 * fl);',
    '  halo *= (1.0 - a) * (1.0 - clamp(uFlash, 0.0, 1.0));',
    '  gl_FragColor = vec4((col * a + halo) * uFade, a * uFade);',
    '}'
  ].join('\n');

  var MOTE_VS = [
    'attribute vec4 aOrb; uniform float uTime, uR, uSize; varying float vTw;',
    'void main(){',
    '  float ang = aOrb.y + uTime * aOrb.w; float r = uR * aOrb.x;',
    '  vec3 p = vec3(cos(ang) * r, 0.0, sin(ang) * r);',
    '  float ci = cos(aOrb.z), si = sin(aOrb.z); p = vec3(p.x, p.y * ci - p.z * si, p.y * si + p.z * ci);',
    '  float cn = cos(aOrb.z * 7.3), sn = sin(aOrb.z * 7.3); p = vec3(p.x * cn - p.z * sn, p.y, p.x * sn + p.z * cn);',
    '  vTw = 0.55 + 0.45 * sin(uTime * 3.0 + aOrb.y * 9.0);',
    '  vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;',
    '  gl_PointSize = clamp(uSize / max(-mv.z, 1.0), 1.0, 14.0);',
    '}'
  ].join('\n');
  var MOTE_FS = 'precision mediump float; uniform vec3 uCol; varying float vTw; void main(){ vec2 q = gl_PointCoord - 0.5; float d = length(q) * 2.0; float g = exp(-d * d * 5.0) * smoothstep(1.0, 0.6, d); gl_FragColor = vec4((uCol * 1.3 + 0.35) * g * vTw, 1.0); }';

  var TUNNEL_VS = [
    'uniform float uT, uLen, uRad, uBend; varying float vD; varying float vA;',
    'void main(){',
    '  float k = position.y + 0.5; float d = k * uLen; vD = d; vA = uv.x;',
    '  vec2 ring = position.xz * uRad * (1.0 + 0.10 * sin(d * 0.045 - uT * 3.0));',
    '  vec2 off = vec2(sin(uT * 0.55) * 0.9 + 0.5, cos(uT * 0.43) * 0.8 - 0.35) * k * k * uBend;',
    '  off += vec2(sin(d * 0.013 + uT * 1.3), cos(d * 0.017 - uT * 1.1)) * k * uBend * 0.16;',
    '  vec3 p = vec3(ring + off, 4.0 - d);',
    '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);',
    '}'
  ].join('\n');
  var TUNNEL_FS = [
    'precision highp float;',
    'uniform float uT, uZ, uFade, uSeed; uniform vec3 uC1, uC2; varying float vD; varying float vA;',
    NOISE,
    'float h21(vec2 p){ return h31(vec3(p, uSeed)); }',
    'void main(){',
    '  float ang = (vA + vD * 0.0009 * sin(uT * 0.7)) * 6.2831853; vec2 cs = vec2(cos(ang), sin(ang));',
    '  float z = vD * 0.035 + uZ;',
    '  float n = fbm(vec3(cs * 1.5, z * 0.30) + uSeed); float n2 = fbm(vec3(cs * 3.6 + n * 1.4, z * 0.75 + 3.0));',
    '  float m = smoothstep(0.34, 0.75, n); vec3 col = uC1 * (0.04 + 1.5 * m) + mix(uC1, uC2, 0.7) * pow(n2, 4.0) * 5.0 * (0.2 + m);',
    '  float sa = vA * 180.0; float ia = floor(sa); float hz = h21(vec2(ia, 1.0));',     // ljusstrimmor längs röret
    '  float zz = z * (0.5 + hz * 1.3) + hz * 40.0; float iz = floor(zz); float hh = h21(vec2(ia, iz)); float fz = fract(zz);',
    '  float streak = step(0.74, hh) * smoothstep(0.5, 0.05, abs(fract(sa) - 0.5)) * smoothstep(0.0, 0.08, fz) * smoothstep(1.0, 0.25, fz);',
    '  col += mix(vec3(1.0), uC2, 0.45) * streak * (0.5 + hh * 1.8);',
    '  float sb = vA * 41.0; float ib = floor(sb); float hb = h21(vec2(ib, 7.0)); float zb = z * (0.25 + hb * 0.4) + hb * 17.0; float hc = h21(vec2(ib, floor(zb) + 31.0));',
    '  col += uC2 * step(0.78, hc) * smoothstep(0.5, 0.0, abs(fract(sb) - 0.5)) * smoothstep(0.0, 0.2, fract(zb)) * smoothstep(1.0, 0.4, fract(zb)) * 0.9;',
    '  float ring = pow(0.5 + 0.5 * sin(vD * 0.085 + uZ * 4.0), 26.0); col += uC2 * ring * 0.55;',
    '  float g = smoothstep(60.0, 330.0, vD); col = mix(col, (uC2 * 0.9 + vec3(0.55)) * 1.9, g * g * g);',
    '  col *= 0.35 + 0.65 * smoothstep(0.0, 30.0, vD);',
    '  col = 1.0 - exp(-col * 1.25);',
    '  gl_FragColor = vec4(col, uFade);',
    '}'
  ].join('\n');

  // ---------- bygg en mynning ----------
  function buildMouth(id, type, pos, R, seed) {
    var vis = type.visual || {}, trav = !!type.traversable;
    var throat = hexToVec(vis.throatColor, '#1b3a6b'), rim = hexToVec(vis.rimColor, '#8fd3ff');
    var mx = Math.max(throat.x, throat.y, throat.z);
    if (mx > 0.12) throat.multiplyScalar(0.6 / mx);          // mörka datafärger lyfts så att "den andra himlen" syns
    var flick = vis.flicker == null ? 0.05 : vis.flicker; if (!trav) flick = Math.max(flick, 0.55);
    var group = new THREE.Group();
    var mat = new THREE.ShaderMaterial({
      vertexShader: MOUTH_VS, fragmentShader: MOUTH_FS, defines: { OCT: HR.lowPower ? 3 : 4 },
      uniforms: {
        uCenter: { value: pos.clone() }, uThroat: { value: throat }, uRim: { value: rim },
        uR: { value: R }, uDist: { value: vis.distortion == null ? 0.6 : vis.distortion }, uFlick: { value: flick },
        uSeed: { value: (seed % 97) * 0.37 + 1.0 }, uFade: { value: 1 },
        uTime: shared.uTime, uPix: shared.uPix, uFlash: shared.uFlash, uFlashColor: shared.uFlashColor
      },
      side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor
    });
    var mesh = new THREE.Mesh(new THREE.SphereGeometry(R * 2.4, 20, 14), mat);
    mesh.layers.set(HR.OVERLAY_LAYER); mesh.renderOrder = 2;
    group.add(mesh);

    var N = HR.lowPower ? 26 : 46, orb = new Float32Array(N * 4), posA = new Float32Array(N * 3), r = U.rng('wh-motes:' + id);
    for (var i = 0; i < N; i++) { orb[i * 4] = 1.18 + r() * 0.75; orb[i * 4 + 1] = r() * 6.2832; orb[i * 4 + 2] = r() * 6.2832; orb[i * 4 + 3] = (0.25 + r() * 0.55) * (r() < 0.5 ? -1 : 1); }
    var pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(posA, 3)); pg.setAttribute('aOrb', new THREE.BufferAttribute(orb, 4));
    pg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), R * 2.2);
    var pm = new THREE.ShaderMaterial({
      vertexShader: MOTE_VS, fragmentShader: MOTE_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: shared.uTime, uR: { value: R }, uSize: { value: 900 }, uCol: { value: rim } }
    });
    var motes = new THREE.Points(pg, pm); group.add(motes);
    group.position.copy(pos);

    var e = HR.world.add({
      id: id, kind: 'wormhole', name: type.name, position: pos, radius: R, object3D: group,
      real: type.real, desc: type.desc, data: type, hyperOnly: type.id === 'hyperrealm-conduit' ? true : undefined,
      onSelect: function (ent) { describe(ent); }
    });
    e.traversable = trav; e.partner = null;
    e._wh = { mat: mat, motes: motes, lens: null, armed: true, fade: 1, occl: false, near: false };
    try { e._wh.lens = HR.post.addLens({ position: pos, radius: R * 0.9, shadow: false, strength: 0.7 }); } catch (err) {}
    mouths.push(e);
    return e;
  }

  function placeSpread(seed, range, other) {
    var p = HR.world.place(seed, range[0], range[1]);
    if (!other) return p;
    for (var k = 1; k < 7; k++) {                       // paren ska spänna över världen: inte åt samma håll
      if (p.clone().normalize().dot(v1.copy(other).normalize()) < 0.3) break;
      p = HR.world.place(seed + ':' + k, range[0], range[1]);
    }
    return p;
  }

  // ---------- vart leder den? ----------
  function nearestNotable(ent) {
    var best = null, bd = Infinity, list = HR.world.list;
    for (var i = 0; i < list.length; i++) {
      var o = list[i]; if (o.kind === 'wormhole' || !o.name || o.marker === false) continue;
      if (o.hyperOnly && !ent.hyperOnly) continue;
      var d = o.position.distanceTo(ent.position); if (d < bd) { bd = d; best = o; }
    }
    return best && bd < 2500 ? best : null;
  }
  function whereText(ent) {
    if (ent.position.length() < 800) return 'nära solsystemet';
    var n = nearestNotable(ent);
    if (n) return 'nära ' + n.name;
    if (ent.hyperOnly && ent.position.length() > 7000) return 'vid Hyperrealm-navet, längst ut';
    return U.fmtNum(Math.round(ent.position.length() / 10) * 10, 0) + ' enheter från solsystemet';
  }
  function describe(ent) {
    var t = ent.data || {}, s = t.desc || '';
    if (!ent.traversable || !ent.partner) s += ' Går inte att passera: flyger du in snörps halsen av och du kastas tillbaka.';
    else {
      var far = Math.round(ent.position.distanceTo(ent.partner.position) / 10) * 10;
      s += ' Den här mynningen leder till sin tvilling ' + U.fmtNum(far, 0) + ' enheter bort, ' + whereText(ent.partner) + '.';
      if (t.id === 'time-machine') s += ' Resan flyttar också klockan: ' + (ent._wh.sign < 0 ? 'bakåt' : 'framåt') + ' i kosmisk tid.';
    }
    ent.desc = s; return s;
  }

  // ---------- tunnel ----------
  function buildTunnel() {
    tunnelU = {
      uT: { value: 0 }, uZ: { value: 0 }, uFade: { value: 0 }, uSeed: { value: 1 }, uLen: { value: 520 }, uRad: { value: 7 }, uBend: { value: 170 },
      uC1: { value: new THREE.Vector3(0.1, 0.3, 0.6) }, uC2: { value: new THREE.Vector3(0.6, 0.85, 1) }
    };
    var mat = new THREE.ShaderMaterial({
      vertexShader: TUNNEL_VS, fragmentShader: TUNNEL_FS, uniforms: tunnelU, defines: { OCT: HR.lowPower ? 3 : 4 },
      side: THREE.BackSide, transparent: true, depthTest: true, depthWrite: true
    });
    tunnel = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 48, HR.lowPower ? 56 : 90, true), mat);
    tunnel.layers.set(HR.OVERLAY_LAYER); tunnel.frustumCulled = false; tunnel.renderOrder = 20; tunnel.visible = false;
    HR.camera.add(tunnel);
  }

  function flash(color, strength) {
    if (!flashEl) return;
    flashEl.style.background = 'radial-gradient(circle at 50% 50%, ' + color + ' 0%, rgba(255,255,255,0) 75%)';
    flashT = strength; flashEl.style.opacity = String(Math.min(1, strength));
  }

  function nextConcept(type) {
    var all = (WD.concepts || []).concat(WD.quantum || []), byId = {}, i, c;
    for (i = 0; i < all.length; i++) byId[all[i].id] = all[i];
    if (type && type.id === 'time-machine') {
      for (i = 0; i < TIME_CONCEPTS.length; i++) { c = byId[TIME_CONCEPTS[i]]; if (c && !HR.state.discoveries['wh:concept-' + c.id]) return c; }
    }
    var gen = [], wc = (WD.concepts || []).filter(function (x) { return TIME_CONCEPTS.indexOf(x.id) < 0 && x.id !== 'never-observed'; }), q = WD.quantum || [];
    wc.sort(function (a, b) { return (a.id === 'lensed-sphere' ? -1 : 0) - (b.id === 'lensed-sphere' ? -1 : 0); });
    for (i = 0; i < Math.max(wc.length, q.length); i++) { if (wc[i]) gen.push(wc[i]); if (q[i]) gen.push(q[i]); }
    for (i = 0; i < TIME_CONCEPTS.length; i++) if (byId[TIME_CONCEPTS[i]]) gen.push(byId[TIME_CONCEPTS[i]]);
    if (!gen.length) return null;
    var idx = HR.save.get('wh.ci', 0) | 0; HR.save.set('wh.ci', idx + 1);
    return gen[idx % gen.length];
  }

  function startTrip(from) {
    if (trip || !from || !from.partner) return false;
    var to = from.partner, type = from.data || {}, tr = type.travel || {};
    var D = U.clamp((tr.durationS || 8) * 0.3, 2.5, 5);
    trip = { from: from, to: to, t: 0, D: D, moved: false, type: type, risk: tr.risk || 0, start: HR.player.position.clone() };
    cooldown = D + 2.5;
    HR.state.control = false;
    try { HR.flyTo(null); } catch (e) {}
    var w = from._wh;
    tunnelU.uC1.value.copy(w.mat.uniforms.uThroat.value); if (tunnelU.uC1.value.length() < 0.2) tunnelU.uC1.value.set(0.12, 0.16, 0.35);
    tunnelU.uC2.value.copy(w.mat.uniforms.uRim.value);
    tunnelU.uSeed.value = w.mat.uniforms.uSeed.value; tunnelU.uT.value = 0; tunnelU.uZ.value = 0; tunnelU.uFade.value = 0;
    tunnel.visible = true;
    var me = trip;
    if (tripTimer) clearTimeout(tripTimer);
    tripTimer = setTimeout(function () { if (trip === me) endTrip(); }, (D + 2) * 1000);   // nödbroms: tunneln tar alltid slut
    HR.bus.emit('wormhole:enter', { entity: from, to: to });
    try {
      var c = nextConcept(type);
      if (c) {
        HR.discover('wh:concept-' + c.id, { title: c.title, text: c.text + (c.analogy ? ' ' + c.analogy : ''), kind: 'concept', real: c.real, points: 40 });
        var line = c.title + ': ' + shortText(c.text, 150);
        if (c.analogy && line.length < 150) line += ' ' + c.analogy;
        HR.say(line, { tone: 'science' });
      }
    } catch (e) { HR.fail('wormhole:concept', e); }
    return true;
  }

  function moveAcross(tp) {
    if (tp.moved) return; tp.moved = true;
    var to = tp.to, P = HR.player, dir = v2;
    var n = nearestNotable(to);
    if (to.position.length() < 800) dir.copy(to.position).multiplyScalar(-1);
    else if (n) dir.copy(n.position).sub(to.position);
    else dir.copy(to.position).multiplyScalar(-1);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
    dir.normalize();
    tp.dir = dir.clone();
    tp.exitPos = to.position.clone().addScaledVector(dir, to.radius * 1.7 + 20);
    HR.teleport(tp.exitPos);
    m4.lookAt(tp.exitPos, v3.copy(tp.exitPos).add(dir), UP); P.quaternion.setFromRotationMatrix(m4).normalize();
    to._wh.armed = false;
    var shift = (tp.type.travel && tp.type.travel.timeShiftLogT) || 0;
    if (shift) {
      var sign = tp.from._wh.sign || 1, was = HR.state.logT, want = was + Math.abs(shift) * sign;
      var next = U.clamp(Math.max(want, builtLogT), TL.minLogT, TL.maxLogT);
      tp.timeMsg = (want < builtLogT - 1e-6)
        ? 'Längre bakåt går det inte: du kan aldrig komma ut före ögonblicket då tidsmaskinen byggdes. Vi är kvar vid ' + U.fmtTime(next) + '.'
        : 'Maskhålet flyttade oss ' + (sign < 0 ? 'bakåt' : 'framåt') + ' i tiden, till ' + U.fmtTime(next) + '. Bakåt går det aldrig längre än till när maskinen byggdes.';
      if (Math.abs(next - was) > 1e-6) HR.setTime(next);
    }
  }

  function endTrip() {
    var tp = trip; if (!tp) return;
    trip = null;
    if (tripTimer) { clearTimeout(tripTimer); tripTimer = null; }
    try { moveAcross(tp); } catch (e) { HR.fail('wormhole:move', e); }
    try {
      if (tp.exitPos) { HR.player.position.copy(tp.exitPos); HR.player.velocity.copy(tp.dir).multiplyScalar(140); }
    } catch (e2) {}
    HR.post.params.warp = 0;
    if (tunnel) tunnel.visible = false;
    if (tunnelU) tunnelU.uFade.value = 0;
    HR.state.control = true;
    cooldown = 2.5;
    HR.post.params.shake = Math.max(HR.post.params.shake, 1.2);
    flash('rgba(235,245,255,0.85)', 0.7);
    try {
      HR.bus.emit('wormhole:exit', { entity: tp.to, from: tp.from });
      if (tp.timeMsg) HR.say(tp.timeMsg, { tone: 'science' });
      else HR.ui.toast('Ute ur maskhålet · ' + whereText(tp.to), 'ok');
    } catch (e3) { HR.fail('wormhole:exit', e3); }
  }

  function stepTrip(dt) {
    var tp = trip, P = HR.player, p = HR.post.params;
    tp.t += dt;
    var k = U.clamp(tp.t / tp.D, 0, 1);
    var env = Math.sin(Math.PI * k);
    p.warp = Math.pow(env, 0.6);
    p.shake = Math.max(p.shake, (0.5 + 1.6 * tp.risk) * env + 0.15);
    tunnelU.uFade.value = Math.min(1, k / 0.13) * Math.min(1, (1 - k) / 0.2);
    var sp = 1.4 + 5.5 * env;
    tunnelU.uT.value += dt; tunnelU.uZ.value += dt * sp;
    P.velocity.set(0, 0, 0);
    if (!tp.moved) {
      P.position.lerpVectors(tp.start, tp.from.position, Math.min(1, k / 0.2));
      if (k >= 0.5) moveAcross(tp);
    } else if (tp.exitPos) P.position.copy(tp.exitPos);
    if (k >= 1) endTrip();
  }

  function bounce(e) {
    var P = HR.player;
    v1.copy(P.position).sub(e.position); if (v1.lengthSq() < 1e-4) v1.copy(P.forward).multiplyScalar(-1);
    v1.normalize();
    P.position.copy(e.position).addScaledVector(v1, e.radius * 1.25);
    P.velocity.copy(v1).multiplyScalar(300);
    try { HR.flyTo(null); } catch (err) {}
    e._wh.armed = false; cooldown = 2;
    HR.post.params.shake = Math.max(HR.post.params.shake, 4);
    flash('rgba(255,255,255,0.95)', 1);
    HR.bus.emit('wormhole:bounce', { entity: e });
    HR.say(BOUNCE_TEXT[e.data.id] || (e.name + ' går inte att passera. Halsen snörptes av och vi kastades tillbaka.'), { tone: 'warn', key: 'wh-bounce-' + e.data.id, cooldown: 25 });
  }

  function approach(e) {
    var t = e.data, first = !HR.save.get('wh.seen', false);
    var isNew = HR.discover('wh:' + t.id, { title: t.name, text: t.desc, kind: 'wormhole', real: t.real });
    if (first) {
      HR.save.set('wh.seen', true);
      var no = null; (WD.concepts || []).forEach(function (c) { if (c.id === 'never-observed') no = c; });
      if (no) HR.discover('wh:concept-never-observed', { title: no.title, text: no.text, kind: 'concept', real: no.real, points: 40 });
      HR.say('Ett maskhål: sfären visar himlen på andra sidan. Inget maskhål har någonsin observerats – det här är teori. ' + (e.traversable ? 'Flyg in i sfären för att resa.' : 'Just det här går inte att passera.'), { tone: 'science', key: 'wh-first' });
    } else if (t.real === false) {
      HR.say(t.name + ': spelets egen påhittade genväg, ingen känd fysik tillåter den. Flyg in så kommer du ut ' + whereText(e.partner || e) + '.', { tone: 'alien', key: 'wh-near-' + t.id });
    } else if (!e.traversable) {
      HR.say(t.name + ' (teori från ' + t.year + '). Den här går inte att passera – flyger du in snörps halsen av.', { tone: 'warn', key: 'wh-near-' + t.id });
    } else if (isNew || true) {
      HR.say(t.name + ' (teori från ' + t.year + '). Flyg in i sfären så kommer du ut ' + whereText(e.partner) + '.', { tone: 'science', key: 'wh-near-' + e.id });
    }
  }

  function checkOcclusion(e) {
    var list = HR.world.list, P = HR.player.position;
    v1.copy(e.position).sub(P); var d = v1.length(); if (d < 1) return false; v1.multiplyScalar(1 / d);
    for (var i = 0; i < list.length; i++) {
      var o = list[i]; if (!o.active || o.kind === 'wormhole' || !o.object3D || o.dist >= d - e.radius || o.dist < 1) continue;
      v2.copy(o.position).sub(P).multiplyScalar(1 / o.dist);
      var cosA = v1.dot(v2); if (cosA <= 0) continue;
      var sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
      if (sinA < (o.radius / o.dist) * 0.9) return true;       // mynningens mitt ligger bakom objektets skiva
    }
    return false;
  }

  // ---------- modul ----------
  HR.register({
    id: 'wormhole',
    init: function () {
      var st = document.createElement('style');
      st.textContent = '.wormhole-flash{position:absolute;inset:0;opacity:0;pointer-events:none;will-change:opacity}';
      document.head.appendChild(st);
      flashEl = HR.ui.el('div', { class: 'wormhole-flash' }); HR.ui.fx.appendChild(flashEl);

      var tm = typeOf('time-machine');
      builtLogT = TL.nowLogT + Math.min(0, (tm && tm.travel && tm.travel.timeShiftLogT) || -0.5);

      LAYOUT.forEach(function (L, i) {
        var type = typeOf(L.type); if (!type) return;
        if (L.b && type.traversable) {
          var pa = HR.world.place('wh:' + L.type + '-a', L.a[0], L.a[1]);
          var a = buildMouth('wh:' + L.type + '-a', type, pa, L.R, i * 2 + 1);
          var pb = L.b === 'hub' ? HR.hyperHub.clone() : placeSpread('wh:' + L.type + '-b', L.b, pa);
          var b = buildMouth('wh:' + L.type + '-b', type, pb, L.R, i * 2 + 2);
          a.partner = b; b.partner = a;
          a.name = type.name + ' · A'; b.name = type.name + ' · B';
          var sh = (type.travel && type.travel.timeShiftLogT) || 0;
          a._wh.sign = sh < 0 ? -1 : 1; b._wh.sign = -a._wh.sign;
          if (sh) { a.existsLogT = [builtLogT, TL.maxLogT]; b.existsLogT = [builtLogT, TL.maxLogT]; }
        } else {
          buildMouth('wh:' + L.type, type, HR.world.place('wh:' + L.type, L.a[0], L.a[1]), L.R, i * 2 + 1);
        }
      });
      HR.world.refresh();
      buildTunnel();

      HR.wormhole = {
        mouths: mouths,
        get busy() { return !!trip; },
        travel: function (ent) { if (typeof ent === 'string') ent = HR.world.get(ent); return !!(ent && ent.traversable && startTrip(ent)); }
      };
      HR.bus.on('ready', function () { mouths.forEach(function (m) { try { describe(m); } catch (e) {} }); });
    },

    update: function (dt, t) {
      var P = HR.player, S = HR.state, pp = HR.post.params, i, e, w;
      shared.uTime.value = t % 4000;
      shared.uPix.value = 2 * Math.tan(HR.camera.fov * Math.PI / 360) / Math.max(200, (HR.view && HR.view.h) || 700);
      shared.uFlash.value = pp.flash || 0;
      if (pp.flashColor) shared.uFlashColor.value.set(pp.flashColor[0] * pp.tint[0], pp.flashColor[1] * pp.tint[1], pp.flashColor[2] * pp.tint[2]);
      if (flashT > 0) { flashT = Math.max(0, flashT - dt * 1.6); if (flashEl) flashEl.style.opacity = flashT < 0.01 ? '0' : flashT.toFixed(2); }
      if (cooldown > 0) cooldown -= dt;

      if (trip) {
        try { stepTrip(dt); } catch (err) { HR.fail('wormhole:trip', err); try { endTrip(); } catch (e2) { trip = null; S.control = true; pp.warp = 0; if (tunnel) tunnel.visible = false; } }
      }

      slowT += dt; var slow = slowT > 0.12; if (slow) slowT = 0;
      for (i = 0; i < mouths.length; i++) {
        e = mouths[i]; w = e._wh;
        if (w.lens) w.lens.enabled = e.active && !trip;
        if (!e.active) continue;
        var d = e.dist, R = e.radius;
        if (slow) {
          w.motes.visible = d < 1600;
          w.occl = d > R * 3 && checkOcclusion(e);
          if (!w.near && d < R * 6 && S.started && !trip) { w.near = true; try { approach(e); } catch (err2) { HR.fail('wormhole:approach', err2); } }
          else if (w.near && d > R * 9) w.near = false;
        }
        w.fade = U.damp(w.fade, w.occl ? 0 : 1, 6, dt); w.mat.uniforms.uFade.value = w.fade;
        if (!w.armed && d > R * 1.5) w.armed = true;
        if (trip || !S.started) continue;
        if (d < R * 2.4 && d > 1 && w.armed && S.control) {                       // mjukt drag in mot halsen
          var g = Math.min(110, 55 * (R / d) * (R / d)) * (1 - d / (R * 2.4));
          v1.copy(e.position).sub(P.position).multiplyScalar(g / d); P.accel.add(v1);
          pp.shake = Math.max(pp.shake, 0.25 * (1 - d / (R * 2.4)));
        }
        if (d < R * 0.8 && w.armed && cooldown <= 0 && S.control) {
          if (e.traversable && e.partner) startTrip(e); else bounce(e);
        }
      }
    }
  });
})();
