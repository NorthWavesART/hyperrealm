/* Hyperrealm — hyper.js
   HYPERREALMEN: spelets påhittade andra lager av verkligheten (alltid märkt real:false), byggt av
   riktiga idéer: 4D-geometri, rumsfrekvens, interferens, sammanflätning.
   Äger post-parametrarna `hyper` och `grain`. Skapar entiteterna `hyper:<data-id>` ur waves.hyper[].
   Exponerar HR.hyper = { charge() -> 0..1, toggle(), capacity() }.
   Egna händelser: 'hyper:found'{entity}, 'hyper:empty'{}. Lyssnar på 'gift'{kind:'hyper-sight'}. */
(function () {
  'use strict';
  var HR = window.HR, THREE = HR.THREE, U = HR.util;

  // ------------------------------------------------------------------ tillstånd
  var BASE_CAP = 25, RECHARGE_S = 40;
  var capMul = 1, charge = BASE_CAP, kLin = 0, k = 0, starBoost = 1;
  var btn = null, meterFill = null, readEl = null, readTxt = null, readDot = null;
  var uiT = 0, slowT = 0, scanT = 0, lastMeter = -1, lastRead = '', lowWarned = false;
  var lattice = null, threads = null, arcs = null, disc = null;
  var NT = 24, SEG = 22, NA = 4, NI = 4;
  var slots = [], pickE = [], pickP = [], pairs = [], knots = [];
  var lockAmt = 0, lam = 12, lockHold = 0, tuneHold = 0, allFound = false;
  var tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), qInv = new THREE.Quaternion();
  var endLocal = new THREE.Vector3(0, -4.4, -9), hubFallback = new THREE.Vector3(900, 380, -1700);
  var palette = [], emBands = [];
  var FIXED = [
    { type: 'tess', dir: [0.55, 0.42, -0.72], dist: 15000, scale: 4300, speed: 0.16 },
    { type: 'c16', dir: [-0.78, 0.22, -0.3], dist: 16500, scale: 4800, speed: 0.13 },
    { type: 'c24', dir: [0.1, -0.35, 0.93], dist: 17000, scale: 5200, speed: 0.1 }
  ];

  function cap() { return BASE_CAP * capMul; }

  // ------------------------------------------------------------------ färg per frekvens
  function hex(h) { var n = parseInt(String(h).replace('#', ''), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }
  function buildPalette() {
    var W = HR.data.waves, i;
    var vis = W && W.visible ? W.visible.filter(function (v) { return !v.line; }).slice().sort(function (a, b) { return a.freq - b.freq; }) : [];
    if (vis.length < 3) vis = [{ name: 'Röd', color: '#ff0000' }, { name: 'Gul', color: '#ffff00' }, { name: 'Grön', color: '#5eff00' }, { name: 'Blå', color: '#00a9ff' }, { name: 'Violett', color: '#8300b5' }];
    for (i = 0; i < vis.length; i++) {
      var c = hex(vis[i].color), l = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2], lift = l < 0.35 ? 0.34 : 0.14;
      palette.push({ name: vis[i].name, c: [c[0] + (1 - c[0]) * lift, c[1] + (1 - c[1]) * lift, c[2] + (1 - c[2]) * lift] });
    }
    emBands = (W && W.em) || [];
  }
  // låg radio = rött ... hög = violett. 300 MHz–10 GHz (där nästan allt sänder) får halva skalan.
  function freqU(f) {
    var x = Math.log(Math.max(f, 1)) / Math.LN10;
    if (x <= 6) return 0;
    if (x < 8.5) return (x - 6) / 2.5 * 0.3;
    if (x < 10) return 0.3 + (x - 8.5) / 1.5 * 0.5;
    if (x < 11.5) return 0.8 + (x - 10) / 1.5 * 0.2;
    return 1;
  }
  function freqColor(f, out) {
    var u = freqU(f) * (palette.length - 1), i = Math.min(palette.length - 2, Math.floor(u)), t = u - i, a = palette[i].c, b = palette[i + 1].c;
    out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; out[2] = a[2] + (b[2] - a[2]) * t; return out;
  }
  function freqColorName(f) { return palette[Math.round(freqU(f) * (palette.length - 1))].name.toLowerCase(); }
  function bandName(f) {
    for (var i = 0; i < emBands.length; i++) if (f >= emBands[i].fMin && f < emBands[i].fMax) return emBands[i].name.toLowerCase();
    return 'radiovågor';
  }

  // ------------------------------------------------------------------ 4D-polytoper
  function polytope(type) {
    var v = [], e = [], i, j, a, b, s1, s2;
    if (type === 'tess') {
      for (i = 0; i < 16; i++) v.push([(i & 1 ? 0.5 : -0.5), (i & 2 ? 0.5 : -0.5), (i & 4 ? 0.5 : -0.5), (i & 8 ? 0.5 : -0.5)]);
    } else if (type === 'c16') {
      for (i = 0; i < 4; i++) for (s1 = -1; s1 <= 1; s1 += 2) { a = [0, 0, 0, 0]; a[i] = s1; v.push(a); }
    } else {
      var r = Math.SQRT1_2;
      for (i = 0; i < 4; i++) for (j = i + 1; j < 4; j++) for (s1 = -1; s1 <= 1; s1 += 2) for (s2 = -1; s2 <= 1; s2 += 2) { a = [0, 0, 0, 0]; a[i] = s1 * r; a[j] = s2 * r; v.push(a); }
    }
    var want = type === 'c16' ? 2 : 1;   // kantlängd i kvadrat (radie 1)
    for (i = 0; i < v.length; i++) for (j = i + 1; j < v.length; j++) {
      a = v[i]; b = v[j];
      var d = (a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]) + (a[2] - b[2]) * (a[2] - b[2]) + (a[3] - b[3]) * (a[3] - b[3]);
      if (Math.abs(d - want) < 0.01) e.push([i, j]);
    }
    return { v: v, e: e };
  }

  var LAT_VS = [
    'attribute vec4 a4; attribute vec4 b4; attribute vec4 aI;',
    'uniform vec4 uC[NI]; uniform vec4 uQ[NI]; uniform float uTime, uPx, uK;',
    'varying vec3 vCol; varying vec3 vUv;',
    'vec4 rot4(vec4 p, float a, float b, float c){',
    '  float ca = cos(a), sa = sin(a); p = vec4(ca*p.x - sa*p.w, p.y, p.z, sa*p.x + ca*p.w);',
    '  ca = cos(b); sa = sin(b); p = vec4(p.x, ca*p.y - sa*p.z, sa*p.y + ca*p.z, p.w);',
    '  ca = cos(c); sa = sin(c); p = vec4(p.x, p.y, ca*p.z - sa*p.w, sa*p.z + ca*p.w); return p; }',
    'vec3 proj(vec4 p){ return p.xyz * (1.9 / (2.6 - p.w)); }',     // perspektiv från 4D ner till 3D
    'void main(){',
    '  int i = int(aI.w + 0.5); vec4 C = uC[i]; vec4 Q = uQ[i];',
    '  float tm = uTime * Q.w + Q.x;',
    '  vec4 pa = rot4(a4, tm * 0.9, tm * 0.61, tm * 0.37); vec4 pb = rot4(b4, tm * 0.9, tm * 0.61, tm * 0.37);',
    '  vec3 A = (viewMatrix * vec4(C.xyz + proj(pa) * C.w, 0.0)).xyz; vec3 B = (viewMatrix * vec4(C.xyz + proj(pb) * C.w, 0.0)).xyz;',
    '  vec3 p; float wd; float node = step(0.5, aI.z);',
    '  if (node > 0.5) {',
    '    p = A; float d = length(p); float sz = max(uPx * d * 6.0, C.w * 0.03) * aI.z; p.xy += aI.xy * sz; wd = pa.w; vUv = vec3(aI.xy, 1.0);',
    '  } else {',
    '    p = mix(A, B, aI.x); vec3 tg = normalize(B - A + vec3(1e-5)); vec3 n = normalize(cross(tg, p) + vec3(0.0, 1e-6, 0.0));',
    '    float d = length(p); p += n * aI.y * max(uPx * d * 2.6, C.w * 0.007); wd = mix(pa.w, pb.w, aI.x); vUv = vec3(aI.x, aI.y, 0.0);',
    '  }',
    '  float h = clamp(wd * 0.75 + 0.5, 0.0, 1.0);',
    // färger väljs FÖRE cores hyperfilter (som flyttar grönt->blått, blått->rött): ut blir blåviolett -> rosavitt
    '  vec3 far = mix(vec3(0.05, 0.62, 0.22), vec3(0.10, 0.50, 0.42), Q.z);',
    '  vec3 near = mix(vec3(1.25, 1.0, 1.2), vec3(0.75, 0.55, 1.5), Q.z);',
    '  float sh = 0.82 + 0.18 * sin(uTime * 5.0 + a4.x * 9.0 + a4.w * 7.0 + Q.x);',
    '  vCol = mix(far, near, h * h) * Q.y * uK * sh * (0.55 + 0.75 * h);',
    '  gl_Position = projectionMatrix * vec4(p, 1.0);',
    '}'
  ].join('\n');
  var LAT_FS = [
    'precision mediump float; varying vec3 vCol; varying vec3 vUv;',
    'void main(){',
    '  float a;',
    '  if (vUv.z > 0.5) { float r = dot(vUv.xy, vUv.xy); a = exp(-r * 5.5) * 0.9 + exp(-r * 40.0) * 1.6; a *= smoothstep(1.0, 0.7, r); }',
    '  else { float y = abs(vUv.y); a = exp(-y * y * 4.5) * 0.5 + pow(1.0 - y, 5.0) * 0.9; a *= smoothstep(1.0, 0.8, y); }',
    '  gl_FragColor = vec4(vCol * a, 1.0);',
    '}'
  ].join('\n');

  function buildLattice() {
    var H = (HR.data.waves && HR.data.waves.hyper) || [];
    var inst = [], i;
    FIXED.forEach(function (f) { inst.push({ type: f.type, core: 0, alpha: 0.6, speed: f.speed, tint: 0 }); });
    inst.push({ type: 'c24', core: 0, alpha: 0.85, speed: 0.34, tint: 0 });          // följer hyperhubben
    for (i = 0; i < H.length; i++) inst.push({ type: i % 2 ? 'c16' : 'tess', core: 5.5, alpha: 1, speed: 0.75, tint: 0 });
    NI = inst.length;
    var a4 = [], b4 = [], aI = [], idx = [], n = 0, cache = {};
    var CORN = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    function quad(A, B, node, ii) {
      for (var c = 0; c < 4; c++) {
        a4.push(A[0], A[1], A[2], A[3]); b4.push(B[0], B[1], B[2], B[3]);
        if (node) aI.push(CORN[c][0], CORN[c][1], node, ii); else aI.push(c === 1 || c === 2 ? 1 : 0, c < 2 ? -1 : 1, 0, ii);
      }
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4;
    }
    inst.forEach(function (it, ii) {
      var P = cache[it.type] || (cache[it.type] = polytope(it.type));
      P.e.forEach(function (e) { quad(P.v[e[0]], P.v[e[1]], 0, ii); });
      P.v.forEach(function (v) { quad(v, v, 1, ii); });
      if (it.core) quad([0, 0, 0, 0], [0, 0, 0, 0], it.core, ii);
    });
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('a4', new THREE.BufferAttribute(new Float32Array(a4), 4));
    g.setAttribute('b4', new THREE.BufferAttribute(new Float32Array(b4), 4));
    g.setAttribute('aI', new THREE.BufferAttribute(new Float32Array(aI), 4));
    g.setIndex(idx);
    var uC = [], uQ = [];
    for (i = 0; i < NI; i++) { uC.push(new THREE.Vector4(0, 0, -1e6, 1)); uQ.push(new THREE.Vector4(i * 1.7, inst[i].alpha, inst[i].tint, inst[i].speed)); }
    var m = new THREE.ShaderMaterial({
      defines: { NI: NI }, vertexShader: LAT_VS, fragmentShader: LAT_FS,
      uniforms: { uC: { value: uC }, uQ: { value: uQ }, uTime: { value: 0 }, uPx: { value: 0.001 }, uK: { value: 0 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
    lattice = new THREE.Mesh(g, m); lattice.frustumCulled = false; lattice.visible = false; lattice.renderOrder = 20;
    lattice.userData.inst = inst;
    HR.scene.add(lattice);
  }

  // ------------------------------------------------------------------ trådar och bågar (kameravända band)
  function ribbonVS(useB) {
    return [
      'attribute vec4 aP;',                       // slot, kardel, s (0..1), sida
      'uniform vec3 uA[NS]; uniform vec4 uCol[NS]; uniform vec4 uPar[NS];',     // par: fas, fläta, pulstakt, båge
      useB ? 'uniform vec3 uB[NS];' : 'uniform vec3 uEnd;',
      'uniform float uTime, uPx, uK, uWidth;',
      'varying vec4 vCol; varying vec4 vUv;',
      'vec3 cpos(vec3 A, vec3 B, float s, float dA, float dB, vec4 par, float strand){',
      '  float t = s * dA / max(s * dA + (1.0 - s) * dB, 1e-3);',       // jämnt fördelad på skärmen, inte i rummet
      '  vec3 p = mix(A, B, t); vec3 ax = B - A; float len = length(ax); ax /= max(len, 1e-3);',
      '  p.y += sin(3.14159 * t) * par.w * len;',
      '  float d = length(p); vec3 n1 = normalize(cross(ax, p) + vec3(1e-5, 0.0, 0.0)); vec3 n2 = cross(ax, n1);',
      '  float env = smoothstep(0.0, 0.07, s) * smoothstep(1.0, 0.88, s);',
      '  float th = s * 37.7 + strand * 2.0944 + uTime * 1.6 + par.x;',
      '  vec3 braid = (n1 * cos(th) + n2 * sin(th)) * uPx * d * 6.5;',
      '  vec3 wave = n1 * sin(s * 15.0 + par.x - uTime * 2.0) * uPx * d * 2.6;',
      '  return p + mix(wave, braid, par.y) * env;',
      '}',
      'void main(){',
      '  int i = int(aP.x + 0.5); vec3 A = uA[i]; vec4 col = uCol[i]; vec4 par = uPar[i];',
      useB ? '  vec3 B = uB[i];' : '  vec3 B = uEnd;',
      '  if (col.a < 0.004 || (par.y < 0.5 && aP.y > 0.5)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec4(0.0); vUv = vec4(0.0); return; }',
      '  float dA = length(A), dB = length(B);',
      '  vec3 p = cpos(A, B, aP.z, dA, dB, par, aP.y);',
      '  vec3 tg = cpos(A, B, min(aP.z + 0.012, 1.0), dA, dB, par, aP.y) - cpos(A, B, max(aP.z - 0.012, 0.0), dA, dB, par, aP.y);',
      '  vec3 n = normalize(cross(tg, p) + vec3(0.0, 1e-6, 0.0));',
      '  p += n * aP.w * uPx * length(p) * uWidth * (par.y > 0.5 ? 0.8 : 1.0);',
      '  vCol = vec4(col.rgb, col.a * uK); vUv = vec4(aP.w, aP.z, par.z, par.x);',
      '  gl_Position = projectionMatrix * vec4((viewMatrix * vec4(p, 0.0)).xyz, 1.0);',
      '}'
    ].join('\n');
  }
  var RIB_FS = [
    'precision highp float; varying vec4 vCol; varying vec4 vUv; uniform float uTime, uFade;',
    'void main(){',
    '  float y = abs(vUv.x), s = vUv.y;',
    '  float a = exp(-y * y * 5.0) * 0.45 + pow(1.0 - y, 4.0) * 0.85; a *= smoothstep(1.0, 0.75, y);',
    '  float pulse = pow(0.5 + 0.5 * sin(6.2832 * (s * 3.0 - uTime * vUv.z) + vUv.w), 8.0);',
    '  float along = mix(1.0, mix(1.0, 0.16, smoothstep(0.1, 0.97, s)), uFade) * smoothstep(0.0, 0.03, s);',
    '  float b = a * vCol.a * along * (0.5 + 1.5 * pulse);',
    '  gl_FragColor = vec4(mix(vCol.rgb, vec3(1.0), pulse * 0.35 * a) * b, 1.0);',
    '}'
  ].join('\n');
  function buildRibbon(nSlots, strands, seg, useB, layer, width, fade) {
    var aP = [], idx = [], n = 0, s, st, j;
    for (s = 0; s < nSlots; s++) for (st = 0; st < strands; st++) for (j = 0; j < seg; j++) {
      var t0 = j / seg, t1 = (j + 1) / seg;
      aP.push(s, st, t0, -1, s, st, t1, -1, s, st, t1, 1, s, st, t0, 1);
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4;
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aP', new THREE.BufferAttribute(new Float32Array(aP), 4));
    g.setIndex(idx);
    var uA = [], uCol = [], uPar = [], uB = [];
    for (s = 0; s < nSlots; s++) { uA.push(new THREE.Vector3(0, 0, -100)); uB.push(new THREE.Vector3(0, 0, -200)); uCol.push(new THREE.Vector4(1, 1, 1, 0)); uPar.push(new THREE.Vector4(s * 2.4, 0, 1, 0)); }
    var un = { uA: { value: uA }, uCol: { value: uCol }, uPar: { value: uPar }, uTime: { value: 0 }, uPx: { value: 0.001 }, uK: { value: 0 }, uWidth: { value: width }, uFade: { value: fade } };
    if (useB) un.uB = { value: uB }; else un.uEnd = { value: new THREE.Vector3(0, -4, -9) };
    var m = new THREE.ShaderMaterial({
      defines: { NS: nSlots }, vertexShader: ribbonVS(useB), fragmentShader: RIB_FS, uniforms: un,
      transparent: true, depthWrite: false, depthTest: layer === 0, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
    var mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 21; mesh.layers.set(layer);
    HR.scene.add(mesh); return mesh;
  }

  // ------------------------------------------------------------------ stående vågor runt skeppet
  var DISC_R = 300, DISC_Y = -13;
  var DISC_VS = 'varying vec2 vP; uniform float uR; void main(){ vP = position.xz * uR; gl_Position = projectionMatrix * modelViewMatrix * vec4(position * uR, 1.0); }';
  var DISC_FS = [
    'precision highp float; varying vec2 vP; uniform float uLam, uLock, uTime, uK, uFoot, uR; uniform vec2 uDir;',
    'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }',
    'void main(){',
    '  float r = length(vP); float kk = 6.2832 / uLam;',
    '  float mask = smoothstep(9.0, 34.0, r) * (1.0 - smoothstep(uR * 0.18, uR * 0.72, r));',
    '  float fine = 1.0 - smoothstep(uLam * 0.16, uLam * 0.5, r * r * uFoot);',     // tona bort det som blir finare än en pixel
    '  float n = noise(vP * 0.035 + vec2(uTime * 0.23, -uTime * 0.17));',
    '  float ph = kk * r + (n - 0.5) * 6.0 * (1.0 - uLock);',
    '  float trav = pow(0.5 + 0.5 * sin(ph - uTime * 2.6), 5.0) * (0.45 + 0.55 * n);',          // olåst: ringar som vandrar utåt
    '  float nodes = pow(abs(sin(kk * r)), 16.0);',                                              // låst: stående våg, ringarna står still
    '  float inc = 0.5 + 0.5 * cos(kk * dot(uDir, vP) + uTime * 2.6);',                         // den infallande vågen från källan
    '  float locked = nodes * (0.22 + 0.95 * inc * inc * inc);',
    '  float v = mix(trav, locked, uLock) * mix(0.15, 1.0, fine);',
    '  vec3 col = mix(vec3(0.10, 0.62, 0.30), vec3(1.15, 1.0, 1.05), uLock);',
    '  gl_FragColor = vec4(col * v * mask * uK * mix(0.3, 0.36, uLock) * (1.0 - 0.55 * uLock * smoothstep(40.0, 150.0, r)), 1.0);',
    '}'
  ].join('\n');
  function buildDisc() {
    var g = new THREE.PlaneGeometry(2, 2); g.rotateX(-Math.PI / 2);
    var m = new THREE.ShaderMaterial({
      vertexShader: DISC_VS, fragmentShader: DISC_FS,
      uniforms: { uLam: { value: 12 }, uLock: { value: 0 }, uTime: { value: 0 }, uK: { value: 0 }, uFoot: { value: 0.0001 }, uR: { value: DISC_R }, uDir: { value: new THREE.Vector2(0, -1) } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
    disc = new THREE.Mesh(g, m); disc.frustumCulled = false; disc.visible = false; disc.renderOrder = 19;
    HR.scene.add(disc);
  }

  // ------------------------------------------------------------------ hyperresonanser (entiteter)
  function buildResonances() {
    var H = (HR.data.waves && HR.data.waves.hyper) || [];
    H.forEach(function (h, i) {
      var id = 'hyper:' + h.id;
      var e = HR.world.add({
        id: id, kind: 'hyper', name: h.name, position: HR.world.place(id, 800, 6000, 420), radius: 70,
        hyperOnly: true, real: false, freq: h.freq, tol: 0.0016, power: 1, range: 4500,
        signal: { kind: 'hum', rateHz: 0.6 + (i % 4) * 0.45 }, desc: h.desc, data: h,
        onSelect: function (ent) {
          if (HR.state.discoveries[ent.id]) HR.say(ent.name + ' (' + h.formula + '). ' + h.desc, { tone: 'alien', key: 'hyper-sel-' + ent.id, cooldown: 20 });
          else HR.say('En knut i hypergittret, spelets påhitt. Ledtråd till frekvensen: ' + h.formula + (capMul > 1 ? ' = ' + U.fmtFreq(h.freq) : '') + '. Ställ in mottagaren där eller flyg in i knuten.', { tone: 'alien', key: 'hyper-hint-' + ent.id, cooldown: 20 });
        }
      });
      knots.push({ e: e, inst: FIXED.length + 1 + i, found: !!HR.state.discoveries[id] });
    });
    allFound = knots.length > 0 && knots.every(function (kn) { return kn.found; });
  }
  function foundKnot(kn, how) {
    if (kn.found) return; kn.found = true;
    var e = kn.e, h = e.data;
    if (HR.discover(e.id, { title: e.name, text: h.desc + ' Formel: ' + h.formula + ' = ' + U.fmtFreq(h.freq) + '.', kind: 'hyper', real: false, points: 150 })) {
      charge = Math.min(cap(), charge + cap() * 0.4);
      HR.say(e.name + ', ' + U.fmtFreq(h.freq) + '. ' + h.desc + ' Hyperladdningen fylldes på.', { tone: 'alien' });
      HR.post.params.shake = Math.max(HR.post.params.shake, 1.2);
      HR.bus.emit('hyper:found', { entity: e, how: how });
    }
    var left = 0; for (var i = 0; i < knots.length; i++) if (!knots[i].found) left++;
    if (!left) choir(); else HR.ui.toast('Hyperresonans ' + (knots.length - left) + ' av ' + knots.length, 'ok');
  }
  function choir() {
    allFound = true;
    if (HR.discover('hyper:choir', {
      title: 'Hyperkören', kind: 'hyper', real: false, points: 500,
      text: 'Alla hyperresonanser funna. Verkligt i det du såg: vätelinjen, vattenhålet, Schumannresonansen, bakgrundsstrålningen och Planckskalan, liksom 4D-kroppar som tesserakten, interferens, stående vågor och sammanflätning. Påhittat av spelet: att tal som φ och π gånger de frekvenserna öppnar en högre dimension, att den går att se, och att signaler syns som trådar.'
    })) {
      HR.say('Alla hyperresonanser är funna. Ärligt talat: frekvenserna bygger på verkliga konstanter, och tesserakten, interferensen och sammanflätningen är riktig matematik och fysik.', { tone: 'science' });
      HR.say('Men hyperrealmen själv, trådarna och att φ eller π gånger vätelinjen öppnar en annan dimension är spelets påhitt. Ingen har mätt något sådant.', { tone: 'science' });
    }
  }

  // ------------------------------------------------------------------ UI
  function buildUI() {
    var st = document.createElement('style');
    st.textContent = [
      '#dock-hyper { position: relative; }',
      '#dock-hyper .ico { color: var(--hyper); }',
      '#dock-hyper.on { background: rgba(197, 139, 255, .2); border-color: var(--hyper); box-shadow: 0 0 14px rgba(197, 139, 255, .35); }',
      '.hyper-meter { position: absolute; left: 6px; right: 6px; bottom: 2px; height: 3px; border-radius: 2px; background: rgba(160, 190, 230, .16); overflow: hidden; pointer-events: none; }',
      '.hyper-meter b { display: block; width: 100%; height: 100%; background: var(--hyper); transform-origin: 0 50%; transition: transform .2s linear; }',
      '#dock-hyper.hyper-low .hyper-meter b { background: var(--warn); }',
      '#dock-hyper.hyper-full .hyper-meter b { background: linear-gradient(90deg, var(--hyper), #fff); }',
      '.hyper-read { position: fixed; left: 50%; transform: translate(-50%, 0); display: flex; align-items: center; gap: 7px; max-width: calc(100% - 24px);',
      '  padding: 5px 10px; border-radius: 999px; background: rgba(10, 14, 24, .62); border: 1px solid rgba(197, 139, 255, .4);',
      '  font: 500 11px/1.2 var(--f-mono); color: var(--text); letter-spacing: .02em; white-space: nowrap; opacity: 0; transition: opacity .35s; }',
      '.hyper-read.hyper-show { opacity: 1; }',
      '.hyper-read i { flex: 0 0 auto; width: 9px; height: 9px; border-radius: 50%; background: #fff; box-shadow: 0 0 8px currentColor; }',
      '.hyper-read span { overflow: hidden; text-overflow: ellipsis; }',
      '@media (max-width: 560px) { .hyper-read { font-size: 10px; padding: 4px 8px; } }'
    ].join('\n');
    document.head.appendChild(st);
    btn = HR.ui.addButton({
      id: 'hyper', label: 'Hyper',
      icon: '<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"><rect x="1.5" y="1.5" width="15" height="15"/><rect x="5.7" y="5.7" width="6.6" height="6.6"/><path d="M1.5 1.5l4.2 4.2M16.5 1.5l-4.2 4.2M1.5 16.5l4.2-4.2M16.5 16.5l-4.2-4.2"/></svg>',
      help: 'Slår på och av hypersynen (tangent H): spelets påhittade extra sinne som visar signaltrådar, 4D-gitter och dolda arter tills laddningen tar slut.',
      onClick: function () { toggle(); }
    });
    var meter = HR.ui.el('i', { class: 'hyper-meter' }, [meterFill = HR.ui.el('b')]);
    HR.ui.help(meter, 'Hyperladdning: räcker ungefär 25 sekunder och laddas på 40, snabbare nära en stjärna.');
    btn.appendChild(meter);
    readEl = HR.ui.el('div', { class: 'hyper-read' }, [readDot = HR.ui.el('i'), readTxt = HR.ui.el('span', { text: '' })]);
    HR.ui.help(readEl, 'Visar vilken frekvens den starkaste signaltråden framför skeppet har, så att du vet vart mottagaren ska ställas.');
    if (HR.ui.fx) HR.ui.fx.appendChild(readEl);
  }
  function toggle() {
    if (!HR.state.hyperOn && charge < cap() * 0.12) {
      HR.say('Hyperladdningen är för låg. Vänta några sekunder, eller flyg nära en stjärna så går det fortare.', { tone: 'warn', key: 'hyper-lowstart', cooldown: 8 });
      return;
    }
    HR.setHyper(!HR.state.hyperOn);
  }
  function onHyper(p) {
    if (btn) btn.classList.toggle('on', !!p.on);
    if (!p.on) return;
    lowWarned = false;
    if (HR.discover('hyper:first', {
      title: 'Hyperrealmen', kind: 'hyper', real: false, points: 100,
      text: 'Spelets påhitt: ett högre lager av verkligheten som farkoster och frekvenser sägs komma ifrån. Hypersynen visar signaler som färgade trådar (rött = låg frekvens, violett = hög), fyrdimensionella kroppar som gitter och stående vågor runt skeppet. Geometrin och vågläran är verkliga, platsen är dikt.'
    })) {
      HR.say('Det här är hyperrealmen, spelets påhitt: en högre dimension som skeppet kan se in i medan laddningen räcker. Följ de färgade trådarna till det som sänder, rött är låg frekvens och violett hög, och leta efter skimrande knutar i gittret.', { tone: 'alien', key: 'hyper-first' });
    }
  }
  function onGift(p) {
    var kind = p && (p.kind || (p.gift && p.gift.kind));
    if (kind !== 'hyper-sight' || capMul > 1) return;
    capMul = 2; HR.save.set('hyper.cap', 2); charge = cap();
    HR.say('Hypersynen har fått dubbel laddning. Den visar nu också trådarnas exakta frekvens.', { tone: 'ok', key: 'hyper-gift' });
  }

  // ------------------------------------------------------------------ uppdateringar
  function nearStar() {
    var list = HR.world.list, best = 1e9;
    for (var i = 0; i < list.length; i++) { var e = list[i]; if (e.active && e.kind === 'star' && e.dist < best) best = e.dist; }
    starBoost = 1 + 2 * U.clamp(1 - best / 800, 0, 1);
  }
  function scanPairs() {
    var list = HR.world.list, i; pairs.length = 0;
    for (i = 0; i < list.length && pairs.length < NA; i++) {
      var id = list[i].id;
      if (id.length > 5 && id.slice(0, 3) === 'wh:' && id.slice(-2) === '-a') {
        var b = HR.world.get(id.slice(0, -2) + '-b'); if (b) pairs.push(list[i], b);
      }
    }
  }
  function assignSlots() {
    var sig = HR.signals, cnt = 0, i, j, s, pos, sl;
    for (i = 0; i < sig.length; i++) {
      s = sig[i]; var p = s.presence; if (!(p > 0.003) || !s.entity.active) continue;
      if (cnt < NT) pos = cnt++; else if (p > pickP[NT - 1]) pos = NT - 1; else continue;
      while (pos > 0 && pickP[pos - 1] < p) { pickP[pos] = pickP[pos - 1]; pickE[pos] = pickE[pos - 1]; pos--; }
      pickP[pos] = p; pickE[pos] = s.entity;
    }
    for (i = 0; i < NT; i++) slots[i].keep = false;
    for (j = 0; j < cnt; j++) {
      var e = pickE[j], tgt = U.clamp(0.22 + Math.sqrt(pickP[j]) * 0.95, 0, 1);
      for (i = 0; i < NT; i++) if (slots[i].e === e) { slots[i].keep = true; slots[i].target = tgt; pickE[j] = null; break; }
    }
    for (j = 0; j < cnt; j++) {
      if (!pickE[j]) continue;
      for (i = 0; i < NT; i++) {
        sl = slots[i];
        if (!sl.keep && (sl.e === null || sl.a < 0.02)) {
          sl.e = pickE[j]; sl.keep = true; sl.a = 0; sl.target = U.clamp(0.22 + Math.sqrt(pickP[j]) * 0.95, 0, 1);
          freqColor(sl.e.freq, sl.col);
          var rate = sl.e.signal && sl.e.signal.rateHz > 0 ? sl.e.signal.rateHz : 0.5;
          sl.rate = U.clamp(0.22 + 0.85 * Math.log(1 + rate) / Math.LN10, 0.22, 3.2);
          sl.braid = sl.e.kind === 'civ' || sl.e.id.slice(0, 4) === 'civ:' ? 1 : 0;
          break;
        }
      }
      pickE[j] = null;
    }
    for (i = 0; i < NT; i++) if (!slots[i].keep) slots[i].target = 0;
  }
  function updateRead() {
    // den starkaste tråden nära siktet
    var best = null, bp = 0.12, i;
    for (i = 0; i < HR.signals.length; i++) { var s = HR.signals[i]; if (s.presence > bp && s.entity.active) { bp = s.presence; best = s.entity; } }
    var txt = '';
    if (best && k > 0.5) {
      txt = capMul > 1 ? 'Tråd: ' + U.fmtFreq(best.freq) + ' · ' + freqColorName(best.freq)
        : 'Tråd: ' + freqColorName(best.freq) + ' · ' + bandName(best.freq);
      if (best.kind === 'civ') txt += ' · flätad';
    }
    if (txt !== lastRead) {
      lastRead = txt;
      if (txt) { readTxt.textContent = txt; var c = freqColor(best.freq, tmpCol); readDot.style.background = readDot.style.color = 'rgb(' + Math.round(c[0] * 255) + ',' + Math.round(c[1] * 255) + ',' + Math.round(c[2] * 255) + ')'; }
      readEl.classList.toggle('hyper-show', !!txt);
    }
  }
  var tmpCol = [1, 1, 1];
  function layout() {
    var cam = HR.camera; if (!cam || !HR.view) return;
    var tanH = Math.tan(cam.fov * Math.PI / 360), frac = HR.view.h > HR.view.w ? 0.2 : 0.27;   // trådarna samlas en bit under siktet
    endLocal.set(0, -frac * 2 * tanH * 9, -9);
    if (readEl) readEl.style.top = (HR.view.h > HR.view.w ? Math.round(HR.view.h * 0.5 + 30) : Math.round(HR.view.h * (0.5 + frac) + 14)) + 'px';
  }

  function update(dt, t) {
    var S = HR.state, P = HR.player, pp = HR.post.params, i;
    // --- laddning
    if (S.started) {
      if (S.hyperOn) {
        charge -= dt;
        if (charge < cap() * 0.2 && !lowWarned) { lowWarned = true; HR.say('Hyperladdningen är snart slut.', { tone: 'warn', key: 'hyper-low', cooldown: 30 }); }
        if (charge <= 0) {
          charge = 0; HR.setHyper(false); HR.bus.emit('hyper:empty', {});
          HR.say('Hyperladdningen är slut, så hypersynen stängdes av. Den laddas upp på ungefär 40 sekunder, snabbare nära en stjärna.', { tone: 'warn', key: 'hyper-empty', cooldown: 20 });
        }
      } else if (charge < cap()) charge = Math.min(cap(), charge + dt * cap() / RECHARGE_S * starBoost);
    }
    // --- övertoning
    kLin = U.clamp(kLin + (S.hyperOn ? dt : -dt) / 0.8, 0, 1);
    k = kLin * kLin * (3 - 2 * kLin);
    pp.hyper = k * 0.92; pp.grain = 0.035 + 0.04 * k;

    // --- UI (högst ~5 ggr/s)
    uiT += dt;
    if (uiT > 0.2) {
      uiT = 0;
      var m = Math.round(charge / cap() * 50) / 50;
      if (m !== lastMeter && meterFill) {
        lastMeter = m; meterFill.style.transform = 'scaleX(' + m + ')';
        btn.classList.toggle('hyper-low', m < 0.2); btn.classList.toggle('hyper-full', m >= 1);
      }
      if (readEl) updateRead();
      if (k > 0.02) assignSlots();
    }
    slowT += dt; if (slowT > 0.6) { slowT = 0; nearStar(); }
    scanT += dt; if (scanT > 2.5) { scanT = 0; scanPairs(); }

    var vis = k > 0.01;
    if (lattice) lattice.visible = vis; if (threads) threads.visible = vis; if (disc) disc.visible = vis;
    if (!vis) { if (arcs) arcs.visible = false; lockAmt = 0; lockHold = 0; tuneHold = 0; return; }

    var cam = HR.camera, tanH = Math.tan(cam.fov * Math.PI / 360), px = 2 * tanH / Math.max(HR.view ? HR.view.h : 600, 100);
    var cp = cam.position;

    // --- gitter
    if (lattice) {
      var lu = lattice.material.uniforms, uC = lu.uC.value, uQ = lu.uQ.value;
      lu.uTime.value = t % 2000; lu.uPx.value = px; lu.uK.value = k;
      for (i = 0; i < FIXED.length; i++) {
        var f = FIXED[i]; uC[i].set(f.dir[0] * f.dist - cp.x, f.dir[1] * f.dist - cp.y, f.dir[2] * f.dist - cp.z, f.scale);
      }
      var hub = HR.hyperHub && HR.hyperHub.isVector3 ? HR.hyperHub : hubFallback;
      uC[FIXED.length].set(hub.x - cp.x, hub.y - cp.y, hub.z - cp.z, 330);
      for (i = 0; i < knots.length; i++) {
        var kn = knots[i], e = kn.e, ii = kn.inst;
        uC[ii].set(e.position.x - cp.x, e.position.y - cp.y, e.position.z - cp.z, e.radius);
        uQ[ii].y = e.active ? (kn.found ? 0.6 : 1.15) : 0; uQ[ii].z = kn.found ? 1 : 0;
        if (!kn.found && e.active) {
          var sg = HR.signalOf(e);
          if (e.dist < e.radius * 1.4) foundKnot(kn, 'flight');
          else if (S.locked === e) foundKnot(kn, 'lock');
          else if (sg && sg.strength > 0.5) { kn.hold = (kn.hold || 0) + dt; if (kn.hold > 1.6) foundKnot(kn, 'tune'); }
          else kn.hold = 0;
        }
      }
    }

    // --- trådar (överlägg: verkliga spektralfärger, opåverkade av filtret)
    if (threads) {
      var tu = threads.material.uniforms;
      tu.uTime.value = t % 2000; tu.uPx.value = px; tu.uK.value = k;
      tu.uEnd.value.copy(endLocal).applyQuaternion(cam.quaternion);
      for (i = 0; i < NT; i++) {
        var sl = slots[i], en = sl.e;
        if (en && !en.active) sl.target = 0;
        sl.a = U.damp(sl.a, sl.target, 5, dt);
        if (!en || sl.a < 0.004) { tu.uCol.value[i].w = 0; if (en && sl.target === 0) sl.e = null; continue; }
        tu.uA.value[i].set(en.position.x - cp.x, en.position.y - cp.y, en.position.z - cp.z);
        tu.uCol.value[i].set(sl.col[0], sl.col[1], sl.col[2], sl.a * (S.locked === en ? 1.5 : 1));
        var par = tu.uPar.value[i]; par.y = sl.braid; par.z = sl.rate;
      }
    }

    // --- sammanflätningsbågar mellan maskhålsmynningar
    if (arcs) {
      var au = arcs.material.uniforms, any = false;
      au.uTime.value = t % 2000; au.uPx.value = px; au.uK.value = k;
      for (i = 0; i < NA; i++) {
        var a = pairs[i * 2], b = pairs[i * 2 + 1];
        if (a && b && a.active && b.active) {
          any = true;
          au.uA.value[i].set(a.position.x - cp.x, a.position.y - cp.y, a.position.z - cp.z);
          au.uB.value[i].set(b.position.x - cp.x, b.position.y - cp.y, b.position.z - cp.z);
          au.uCol.value[i].set(0.25, 1.0, 0.85, 0.6);
        } else au.uCol.value[i].w = 0;
      }
      arcs.visible = any;
      if (any && k > 0.95) HR.say('Bågarna binder ihop maskhålens två mynningar. Att sammanflätning och maskhål kan vara samma sak kallas ER=EPR och är en obevisad teori; att det syns så här är spelets påhitt.', { tone: 'science', key: 'hyper-erepr' });
    }

    // --- stående vågor: ringavståndet visar våglängden (rumsfrekvens), låser när du är rätt inställd
    if (disc) {
      var du = disc.material.uniforms, top = HR.signals[0], tgt = 0;
      var lx = Math.log(Math.max(S.freq, 1)) / Math.LN10;
      var lamT = U.clamp(42 * Math.pow(10, -(lx - 6) / 5), 3.2, 130);
      lam = U.damp(lam, lamT, 5, dt);
      if (top && top.entity.active) {
        tgt = U.clamp((top.freqMatch - 0.35) / 0.45, 0, 1) * U.clamp((top.presence - 0.06) / 0.2, 0, 1);
        qInv.copy(P.quaternion).invert();
        tmp.copy(top.entity.position).sub(P.position).applyQuaternion(qInv);
        var dl = Math.hypot(tmp.x, tmp.z) || 1; du.uDir.value.set(tmp.x / dl, tmp.z / dl);
      }
      lockAmt = U.damp(lockAmt, tgt, 4, dt);
      du.uLam.value = lam; du.uLock.value = lockAmt; du.uTime.value = t % 2000; du.uK.value = k;
      du.uFoot.value = px / Math.abs(DISC_Y) * 1.3;
      tmp2.set(0, DISC_Y, 0).applyQuaternion(P.quaternion);
      disc.position.copy(P.position).add(tmp2); disc.quaternion.copy(P.quaternion);
      if (lockAmt > 0.8 && k > 0.9) {
        lockHold += dt;
        if (lockHold > 0.7 && !S.discoveries['hyper:concept-spatial']) {
          var W = HR.data.waves, c = null;
          if (W && W.concepts) for (i = 0; i < W.concepts.length; i++) if (W.concepts[i].id === 'tid-och-rum') c = W.concepts[i];
          if (HR.discover('hyper:concept-spatial', {
            title: c ? c.title : 'Frekvens i tid och i rum', kind: 'concept', real: c ? c.real : true, points: 120,
            text: c ? c.text : 'Vanlig frekvens räknar svängningar per sekund. Rumsfrekvens räknar svängningar per meter.'
          })) HR.say('Ringarna låste sig: mottagaren är inställd exakt på källan. Avståndet mellan ringarna visar våglängden, alltså svängningar per meter i stället för per sekund. Det kallas rumsfrekvens och är verklig fysik.', { tone: 'science', key: 'hyper-spatial' });
        }
      } else lockHold = 0;
    }
  }

  // ------------------------------------------------------------------ registrering
  HR.hyper = {
    charge: function () { return U.clamp(charge / cap(), 0, 1); },
    capacity: function () { return cap(); },
    toggle: function () { toggle(); },
    threadColor: function (f) { return freqColor(f, [0, 0, 0]); }
  };

  HR.register({
    id: 'hyper',
    init: function () {
      capMul = HR.save.get('hyper.cap', 1) === 2 ? 2 : 1; charge = cap();
      if (HR.lowPower) { NT = 16; SEG = 16; }
      buildPalette();
      for (var i = 0; i < NT; i++) { slots.push({ e: null, a: 0, target: 0, keep: false, col: [1, 1, 1], rate: 1, braid: 0 }); pickE.push(null); pickP.push(0); }
      buildUI();
      buildResonances();
      try {
        buildLattice();
        threads = buildRibbon(NT, 3, SEG, false, HR.OVERLAY_LAYER, 2.3, 1);
        arcs = buildRibbon(NA, 3, 40, true, 0, 2.2, 0);
        for (i = 0; i < NA; i++) arcs.material.uniforms.uPar.value[i].set(i * 1.9, 1, 0.35, 0.16);
        buildDisc();
      } catch (err) { HR.fail('hyper.build', err); }
      layout();
      HR.bus.on('resize', layout);
      HR.bus.on('hyper', onHyper);
      HR.bus.on('gift', onGift); HR.bus.on('aliens:gift', onGift);
      HR.bus.on('key', function (p) { if (p.code === 'KeyH' && HR.state.started && !HR.state.modal) toggle(); });
      HR.bus.on('signal:lock', function (p) {
        var e = p && p.entity; if (!e || e.kind !== 'hyper') return;
        for (var j = 0; j < knots.length; j++) if (knots[j].e === e) foundKnot(knots[j], 'lock');
      });
      scanPairs();
      if (HR.state.hyperOn && btn) btn.classList.add('on');
    },
    update: update
  });
})();
