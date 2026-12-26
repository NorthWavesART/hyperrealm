/* Hyperrealm — blackhole.js
   Svarta hål: ackretionsskivor, jetstrålar, gravitation på skeppet, tidsdilatation, fall genom
   horisonten och Hawkingavdunstning. All fysik räknas med HR.data.blackholes.fn i SI och skalas
   till spelvärlden med rs = skuggradie / 2,6.
   Entiteter:  bh:<katalog-id>      Upptäckter: bh:<id>, bh:concept-<id>, bh:evaporation
   Händelser:  'blackhole:near' {entity, r, rs, dilation}   'death' {cause:'blackhole', entity}
               'blackhole:evaporate' {entity}
   Äger efterbehandlingens `vignette` och `tint`. */
(function () {
  'use strict';
  var HR = window.HR, THREE = HR.THREE, U = HR.util;

  // ------------------------------------------------------------------ text
  var SUP = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
  function sup(n) { return String(n).split('').map(function (c) { return SUP[c] || c; }).join(''); }
  function num(n, d) { return U.fmtNum(n, d == null ? 1 : d); }
  function sig(n) { return n >= 100 ? num(Math.round(n), 0) : n >= 10 ? num(n, 1) : num(n, 2); }
  function sci(n) {
    if (!isFinite(n) || n === 0) return String(n);
    var e = Math.floor(Math.log10(Math.abs(n))), m = n / Math.pow(10, e);
    if (Math.round(m * 10) / 10 >= 10) { m = 1; e += 1; }
    var ms = num(m, 1);
    return (ms === '1' ? '' : ms + '·') + '10' + sup(e);
  }
  function big(n) {
    if (n >= 1e15 || n < 1e-3) return sci(n);
    if (n >= 1e12) return sig(n / 1e12) + ' biljoner';
    if (n >= 1e9) return sig(n / 1e9) + ' miljarder';
    if (n >= 1e6) return sig(n / 1e6) + ' miljoner';
    return sig(n);
  }
  function fmtLen(m, au) {
    if (m < 1e-6) return sig(m * 1e9) + ' nanometer';
    if (m < 1e-3) return sig(m * 1e6) + ' mikrometer';
    if (m < 1) return sig(m * 1e3) + ' mm';
    if (m < 1e3) return sig(m) + ' m';
    if (m < 1.5e12 || !au) return big(m / 1e3) + ' km';
    return sig(m / au) + ' AU';
  }
  function fmtG(a) { var g = a / 9.80665; return big(g) + ' g'; }
  function fmtRatio(n) { return n >= 100 ? num(Math.round(n), 0) : n >= 10 ? num(n, 1) : num(n, 2); }

  // ------------------------------------------------------------------ shaders
  var NOISE = [
    'float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }',
    'float pn(vec2 p, float per){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); float x0 = mod(i.x, per), x1 = mod(i.x + 1., per);',
    '  return mix(mix(hash(vec2(x0, i.y)), hash(vec2(x1, i.y)), f.x), mix(hash(vec2(x0, i.y + 1.)), hash(vec2(x1, i.y + 1.)), f.x), f.y); }'
  ].join('\n');

  var DISC_VS = [
    'varying vec2 vP;',
    '#ifdef OVERLAY',
    'uniform vec2 uLensC; uniform float uLensR, uAspect; uniform vec3 uCamL; varying float vFront;',
    '#endif',
    'void main(){',
    '  vP = position.xy;',
    '  vec4 cp = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
    '#ifdef OVERLAY',
    // främre halvan ritas ovanpå skuggan. Linsavböjningen tonas från full (vid sidorna, samma djup som
    // hålet) till noll (rakt framför), med samma avbildning som kärnans skärmrymdslins: r - rE²/r = s.
    '  float c = clamp(dot(normalize(position), normalize(uCamL)), 0.0, 1.0); vFront = c;',
    '  float w = 1.0 - smoothstep(0.0, 0.85, c);',
    '  if (cp.w > 0.01) {',
    '    vec2 ndc = cp.xy / cp.w; vec2 d = (ndc - uLensC) * vec2(uAspect, 1.0) * 0.5;',
    '    float s = max(length(d), 1e-5); float r = 0.5 * (s + sqrt(s*s + 9.0 * uLensR * uLensR * w));',
    '    d *= r / s; ndc = uLensC + d * 2.0 / vec2(uAspect, 1.0); cp.xy = ndc * cp.w;',
    '  }',
    '#endif',
    '  gl_Position = cp;',
    '}'
  ].join('\n');

  var DISC_FS = [
    'precision highp float;',
    'uniform float uTime, uRs, uOuter, uDim, uSeed, uGain; uniform vec3 uColor, uCamL; varying vec2 vP;',
    '#ifdef OVERLAY',
    'uniform vec3 uTint; uniform float uFade; varying float vFront;',
    '#endif',
    NOISE,
    'float streak(float a, float x){ float n = 0., am = .5, per = 5., fr = 1.5;',
    '  for (int i = 0; i < 4; i++) { n += am * pn(vec2(a * per, x * fr + uSeed + float(i) * 7.3), per); per *= 2.; fr *= 1.9; am *= .5; } return n; }',
    'void main(){',
    '  float rr = max(length(vP), 1e-4); float x = rr / uRs;',
    '  float a = atan(vP.y, vP.x) / 6.2831853 + 0.5;',
    // differentiell rotation (fortare inåt). Skjuvningen nollställs i två överlappande faser så mönstret aldrig lindas upp.
    '  float om = 0.055 * pow(3.0 / max(x, 2.0), 1.5), omRef = 0.014; const float T = 18.0;',
    '  float t1 = mod(uTime, T), t2 = mod(uTime + T * .5, T); float base = a - omRef * uTime;',
    '  float n1 = streak(base - (om - omRef) * (t1 - T * .5), x), n2 = streak(base - (om - omRef) * (t2 - T * .5) + .37, x);',
    '  float n = mix(n2, n1, 1.0 - abs(2.0 * t1 / T - 1.0));',
    '  float bands = 0.72 + 0.28 * sin(x * 7.0 + n * 9.0 + uSeed);',
    '  float prof = smoothstep(2.85, 3.6, x);',
    '#ifndef OVERLAY',
    // innanför ISCO: gas som störtar in. Ses bara via linsen (skuggan täcker mitten) och fyller ringen närmast skuggan.
    '  float pl = smoothstep(0.7, 3.2, x); prof = max(prof, pl * pl * 0.5);',
    '#endif',
    '  prof *= 1.0 - smoothstep(uOuter * .5, uOuter, x);',
    '  float I = prof * pow(3.3 / max(x, 3.0), 1.7) * (0.22 + 3.4 * n * n) * bands;',
    // Dopplerstrålning: sidan som rör sig mot dig är mycket ljusare och blåare.
    '  vec3 tang = vec3(-vP.y, vP.x, 0.0) / rr; vec3 vd = normalize(uCamL - vec3(vP, 0.0));',
    '  float beta = sqrt(0.5 / max(x, 2.6)) * 0.95; float D = sqrt(1.0 - beta * beta) / (1.0 - beta * dot(tang, vd));',
    '  float beam = D * D * D;',
    '  float tc = smoothstep(3.0, uOuter * .8, x);',
    '  vec3 hot = mix(vec3(0.82, 0.91, 1.0), uColor, 0.3);',
    '  vec3 cold = mix(uColor, vec3(1.0, 0.36, 0.08), 0.62) * 0.85;',
    '  vec3 col = mix(hot, uColor, smoothstep(0.0, 0.42, tc)); col = mix(col, cold, smoothstep(0.3, 1.0, tc));',
    '  float sh = clamp((D - 1.0) * 1.3, -0.7, 0.9);',
    '  col *= vec3(1.0 - 0.38 * sh, 1.0 + 0.04 * sh, 1.0 + 0.7 * sh);',
    '  col *= I * beam * uGain * uDim;',
    '  float mx = max(col.r, max(col.g, col.b)) + 1e-4, tm = 1.0 - exp(-mx * 1.25);',
    '  col = mix(col * (tm / mx), vec3(tm), smoothstep(0.9, 3.0, mx) * 0.55);',
    '#ifdef OVERLAY',
    '  col = (1.0 - exp(-col * 1.7)) * min(uTint, vec3(1.0));',
    '  float f = uFade * smoothstep(0.04, 0.55, vFront) * 0.9; col *= f;',
    '  gl_FragColor = vec4(col, clamp(max(col.r, max(col.g, col.b)) * 1.7, 0.0, 1.0));',
    '#else',
    '  gl_FragColor = vec4(col, 1.0);',
    '#endif',
    '}'
  ].join('\n');

  var JET_VS = [
    'uniform float uStart, uLen, uBase; varying float vH, vA; varying vec3 vN, vV;',
    'void main(){ float s = position.y < 0.0 ? -1.0 : 1.0; float h = abs(position.y); vH = h; vA = atan(position.z, position.x) / 6.2831853 + 0.5;',
    '  float rad = uBase * (0.10 + pow(h, 0.8));',
    '  vec3 p = vec3(position.x * rad, s * (uStart + h * uLen), position.z * rad);',
    '  vec4 mv = modelViewMatrix * vec4(p, 1.0); vN = normalize(normalMatrix * vec3(position.x, 0.0, position.z)); vV = normalize(-mv.xyz);',
    '  gl_Position = projectionMatrix * mv; }'
  ].join('\n');
  var JET_FS = [
    'precision highp float; uniform float uTime, uSeed, uGain, uDim; uniform vec3 uColor; varying float vH, vA; varying vec3 vN, vV;',
    NOISE,
    'void main(){ float f = abs(dot(normalize(vN), normalize(vV))); float core = pow(f, 2.4);',
    '  float along = smoothstep(0.0, 0.07, vH) * pow(1.0 - vH, 1.5);',
    '  float k = pn(vec2(vA * 3.0 + vH * 2.0, vH * 9.0 - uTime * 0.35 + uSeed), 3.0); k = 0.45 + 1.1 * k * k;',
    '  float k2 = 0.75 + 0.5 * pn(vec2(vA * 6.0 - vH * 5.0, vH * 26.0 - uTime * 0.9 + uSeed), 6.0);',
    '  vec3 col = mix(vec3(0.72, 0.85, 1.0), uColor, smoothstep(0.0, 0.75, vH));',
    '  gl_FragColor = vec4(col * core * along * k * k2 * uGain * uDim, 1.0); }'
  ].join('\n');

  var STAR_VS = [
    'uniform vec3 uTear; uniform float uTearAmt; varying vec3 vN, vV, vO;',
    'void main(){ vec3 p = position + uTear * pow(max(dot(normal, uTear), 0.0), 3.0) * uTearAmt; vO = position;',
    '  vec4 mv = modelViewMatrix * vec4(p, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }'
  ].join('\n');
  var STAR_FS = [
    'precision highp float; uniform float uTime, uDim; uniform vec3 uColor; varying vec3 vN, vV, vO;',
    'float h3(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }',
    'float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);',
    '  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),',
    '             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }',
    'void main(){ float mu = max(dot(normalize(vN), normalize(vV)), 0.0);',
    '  float limb = 0.22 + 0.78 * pow(mu, 0.75);',
    '  float g = n3(vO * 5.0 + vec3(0.0, uTime * 0.04, 0.0)) * 0.6 + n3(vO * 13.0 - vec3(uTime * 0.07)) * 0.4;',
    '  vec3 col = uColor * uColor * limb * (0.3 + 1.0 * g * g * 1.6) * 1.0 + uColor * pow(1.0 - mu, 3.0) * 0.25;',
    '  col = mix(col, vec3(1.0), smoothstep(0.55, 0.9, g * limb) * 0.45);',
    '  gl_FragColor = vec4(col * uDim, 1.0); }'
  ].join('\n');

  var STREAM_VS = 'varying vec2 vUv; varying vec3 vN, vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }';
  var STREAM_FS = [
    'precision highp float; uniform float uTime, uDim; uniform vec3 uColor; varying vec2 vUv; varying vec3 vN, vV;',
    NOISE,
    'void main(){ float f = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);',
    '  float ends = smoothstep(0.0, 0.08, vUv.x) * (1.0 - smoothstep(0.7, 1.0, vUv.x));',
    '  float k = pn(vec2(vUv.x * 16.0 - uTime * 0.9, vUv.y * 4.0), 4096.0); k = 0.35 + 1.6 * k * k;',
    '  vec3 col = mix(uColor, vec3(1.0, 0.75, 0.55), vUv.x * 0.6);',
    '  gl_FragColor = vec4(col * f * ends * k * 0.8 * uDim, 1.0); }'
  ].join('\n');

  // ------------------------------------------------------------------ konfiguration
  // R = skuggans radie i spelenheter (rs = R / 2,6). outer = skivans ytterkant i rs. jets = längd i R.
  var CFG = [
    { id: 'ton-618', R: 400, min: 6000, max: 6500, sep: 1700, outer: 5.5, jets: 5, start: 8.9, gain: 1.15, concept: 'relativistic-jets' },
    { id: 'm87-star', R: 240, min: 5500, max: 6100, sep: 1300, outer: 8, jets: 7, start: 8.9, gain: 1.0, concept: 'relativistic-jets' },
    { id: 'sagittarius-a-star', R: 70, min: 2560, max: 2640, sep: 450, outer: 12, jets: 0, start: 8.9, gain: 0.95 },
    { id: 'cygnus-x-1', R: 12, min: 3300, max: 3900, sep: 320, outer: 12, jets: 13, start: 'recent', gain: 1.1, companion: 'giant', concept: 'ergosphere' },
    { id: 'gaia-bh1', R: 10, min: 2900, max: 3500, sep: 300, outer: 0, jets: 0, start: 9.9, companion: 'sun', concept: 'no-hair-theorem' },
    { id: 'primordial-bh', R: 2.5, min: 3900, max: 4600, sep: 260, outer: 0, jets: 0, start: -7.5, hawking: true, concept: 'hawking-radiation' }
  ];

  var holes = [], BH = null, FN = null, C = null, concepts = {};
  var uTime = { value: 0 }, uDim = { value: 1 }, uTint = { value: new THREE.Vector3(1, 1, 1) };
  var Z = new THREE.Vector3(0, 0, 1), UP = new THREE.Vector3(0, 1, 0);
  var v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), m1 = new THREE.Matrix4(), q1 = new THREE.Quaternion();
  var glowTex = null, card = null, cardEls = null, cardShown = false;
  var slowT = 0, near = null, nearPayload = { entity: null, r: 0, rs: 0, dilation: 1 };
  var fall = null, evap = null, evapSprite = null, stretchOn = false;
  var vigCur = 0.35, tintCur = [1, 1, 1], tintT = [1, 1, 1];
  var lastLogT = null;

  function makeGlowTex() {
    var c = document.createElement('canvas'); c.width = c.height = 128; var g = c.getContext('2d');
    var gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.12, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.16)');
    gr.addColorStop(0.7, 'rgba(255,255,255,0.03)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    var t = new THREE.CanvasTexture(c); t.minFilter = THREE.LinearFilter; return t;
  }
  function glowSprite(color, size, opacity) {
    var m = new THREE.SpriteMaterial({ map: glowTex, color: color, transparent: true, opacity: opacity, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true });
    var s = new THREE.Sprite(m); s.scale.set(size, size, 1); return s;
  }
  function shader(vs, fs, uniforms, o) {
    return new THREE.ShaderMaterial(Object.assign({ vertexShader: vs, fragmentShader: fs, uniforms: uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }, o || {}));
  }

  // skivans normal: nästan världens "upp", lutad 14° mot +Z, och aldrig rakt från kanten sett hemifrån.
  function discNormal(pos) {
    var d = v1.copy(pos).multiplyScalar(-1).normalize(), n = new THREE.Vector3(0, Math.cos(0.245), Math.sin(0.245));
    var q = n.dot(d);
    if (Math.abs(q) < 0.2) { n.addScaledVector(d, (q < 0 ? -0.2 : 0.2) - q); n.normalize(); }
    return n;
  }

  // ------------------------------------------------------------------ bygg ett hål
  function build(cfg, cat) {
    var TL = HR.data.timeline || {}, now = TL.nowLogT || 10.1395;
    var massKg = cat.massSolar * C.Msun, rsM = FN.schwarzschildRadius(massKg);
    var R = cfg.R, rs = R / 2.6, evapY = FN.evaporationYears(massKg);
    var start = cfg.start === 'recent' ? Math.log10(Math.pow(10, now) - 5e6) : cfg.start, end = Math.log10(evapY);
    var pos = HR.world.place('bh:' + cat.id, cfg.min, cfg.max, cfg.sep);
    var color = new THREE.Color(cat.color || '#ff8a3c'), seed = (U.hash(cat.id) % 1000) / 10;
    var group = new THREE.Group(), normal = discNormal(pos);
    group.quaternion.setFromUnitVectors(Z, normal); group.position.copy(pos);
    var h = {
      cfg: cfg, cat: cat, id: 'bh:' + cat.id, R: R, rs: rs, massKg: massKg, rsM: rsM, evapY: evapY, start: start, end: end,
      group: group, normal: normal, color: color, scale: 1, zone: 0, dil: 0, prevAlive: false, camL: new THREE.Vector3(1, 0, 0),
      physics: !cfg.hawking, outerR: cfg.outer * rs, jetLen: cfg.jets * R
    };
    h.gravRange = Math.min(25 * rs, 1800);
    h.nearRange = Math.max(Math.min(30 * rs, 2200), 120);

    if (cfg.outer > 0) {
      var seg = HR.lowPower ? 96 : 160;
      var geo = new THREE.RingGeometry(0.6 * rs, cfg.outer * rs, seg, 12);
      var un = function () {
        return { uTime: uTime, uRs: { value: rs }, uOuter: { value: cfg.outer }, uDim: uDim, uSeed: { value: seed }, uGain: { value: 1.5 * cfg.gain }, uColor: { value: color }, uCamL: { value: h.camL } };
      };
      h.disc = new THREE.Mesh(geo, shader(DISC_VS, DISC_FS, un()));
      h.disc.renderOrder = 2; group.add(h.disc);
      var uo = un(); uo.uLensC = { value: new THREE.Vector2() }; uo.uLensR = { value: 0 }; uo.uAspect = { value: 1 }; uo.uTint = uTint; uo.uFade = { value: 1 };
      h.front = new THREE.Mesh(geo, shader(DISC_VS, DISC_FS, uo, {
        defines: { OVERLAY: 1 }, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthTest: false
      }));
      h.front.layers.set(HR.OVERLAY_LAYER); h.front.frustumCulled = false; h.front.visible = false; group.add(h.front);
      h.glow = glowSprite(color, cfg.outer * rs * 3.4, 0.5); group.add(h.glow);
    }
    if (cfg.jets) {
      var jm = shader(JET_VS, JET_FS, { uTime: uTime, uDim: uDim, uSeed: { value: seed }, uGain: { value: 1.5 }, uColor: { value: color.clone().lerp(new THREE.Color(0.55, 0.7, 1), 0.55) }, uStart: { value: rs * 1.6 }, uLen: { value: h.jetLen }, uBase: { value: h.jetLen * 0.085 } });
      h.jet = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 2, 20, HR.lowPower ? 24 : 48, true), jm);
      h.jet.rotation.x = Math.PI / 2; h.jet.frustumCulled = false; group.add(h.jet);
    }
    if (cfg.companion === 'giant') {
      // blå superjätte som töms på gas genom en ström in i skivan
      var D = 112, sr = 40, sc = new THREE.Color(0.62, 0.78, 1.0);
      h.star = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), new THREE.ShaderMaterial({ vertexShader: STAR_VS, fragmentShader: STAR_FS, uniforms: { uTime: uTime, uDim: { value: 1 }, uColor: { value: sc }, uTear: { value: new THREE.Vector3(-1, 0, 0) }, uTearAmt: { value: 0.42 } } }));
      h.star.scale.setScalar(sr); h.star.position.set(D, 0, 0); group.add(h.star);
      h.starGlow = glowSprite(sc, sr * 5.0, 0.28); h.starGlow.position.copy(h.star.position); group.add(h.starGlow);
      var pts = [], N = 26;
      for (var i = 0; i <= N; i++) { var f = i / N, th = f * Math.PI * 1.55, rad = U.lerp(D - sr * 1.38, rs * 6.5, Math.pow(f, 0.8)); pts.push(new THREE.Vector3(Math.cos(th) * rad, Math.sin(th) * rad, Math.sin(f * Math.PI) * 1.5)); }
      h.stream = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, 2.6, 8, false), shader(STREAM_VS, STREAM_FS, { uTime: uTime, uDim: { value: 1 }, uColor: { value: sc } }));
      group.add(h.stream);
    } else if (cfg.companion === 'sun') {
      var sc2 = new THREE.Color(1.0, 0.86, 0.6);
      h.star = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), new THREE.ShaderMaterial({ vertexShader: STAR_VS, fragmentShader: STAR_FS, uniforms: { uTime: uTime, uDim: { value: 1 }, uColor: { value: sc2 }, uTear: { value: new THREE.Vector3(1, 0, 0) }, uTearAmt: { value: 0 } } }));
      h.star.scale.setScalar(6); group.add(h.star);
      h.starGlow = glowSprite(sc2, 46, 0.7); group.add(h.starGlow);
      h.orbit = 62;
    }
    if (cfg.hawking) {
      // 1 200 K: mörkröd glöd. Katalogfärgen ligger som en svag yttre halo.
      h.glow = glowSprite(new THREE.Color(1.0, 0.36, 0.12), 26, 0.95); group.add(h.glow);
      h.halo = glowSprite(color, 90, 0.16); group.add(h.halo);
    }

    if (!cfg.hawking) h.lens = HR.post.addLens({ position: pos, radius: R, shadow: true, strength: 1 });

    var uncertain = cat.massUncertain ? ' (osäker uppskattning)' : '';
    var massTxt = cat.massSolar >= 1 ? big(cat.massSolar) + ' solmassor' : sci(massKg) + ' kg';
    var facts = 'Massa: ' + massTxt + uncertain + '. Schwarzschildradie: ' + fmtLen(rsM, C.au) + '. ' +
      (cat.distanceLy ? 'Avstånd från jorden: ' + big(cat.distanceLy) + ' ljusår. ' : 'Avstånd: okänt, aldrig observerat. ');
    h.massTxt = massTxt; h.facts = facts;
    h.entity = HR.world.add({
      id: h.id, kind: 'blackhole', name: cat.name, position: pos, radius: R, object3D: group,
      existsLogT: [start, end], real: cat.real, data: cat,
      desc: cat.desc + ' ' + facts + (cat.host ? 'Plats: ' + cat.host + '. ' : '') + 'Källa: ' + cat.source + '.',
      freq: cat.radioFreq || undefined, bandwidthHz: cat.radioFreq ? cat.radioFreq * 0.2 : undefined, power: cat.radioFreq ? 0.85 : undefined,
      range: 7000, signal: cat.radioFreq ? { kind: 'hiss', rateHz: 0 } : undefined,
      rs: rs, massKg: massKg, rsMeters: rsM, discOuter: h.outerR
    });
    holes.push(h);
    return h;
  }

  // ------------------------------------------------------------------ upptäckter
  function concept(id, speak) {
    var c = concepts[id]; if (!c) return false;
    var first = HR.discover('bh:concept-' + id, { title: c.title, text: c.text, kind: 'concept', real: c.real, points: 60 });
    if (first && speak) HR.say(firstSentences(c.text, 2), { tone: 'science', key: 'bh:c:' + id });
    return first;
  }
  function firstSentences(t, n) {
    var parts = String(t).match(/[^.!?]+[.!?]+/g) || [t]; return parts.slice(0, n).join('').trim();
  }
  function discoverHole(h) {
    var cat = h.cat, T = FN.hawkingTempK(h.massKg);
    var text = cat.desc + ' ' + h.facts + 'Hawkingtemperatur: ' + (T >= 1 ? sig(T) : sci(T)) + ' K. Dunstar helt efter cirka ' + sci(h.evapY) + ' år. Källa: ' + cat.source + '.';
    if (!HR.discover(h.id, { title: cat.name, text: text, kind: 'blackhole', real: cat.real, points: cat.type === 'ultramassive' || cat.type === 'supermassive' ? 250 : 180 })) return;
    var line;
    if (h.cfg.hawking) line = 'Ett primordialt svart hål, en hypotes som aldrig har observerats. Det väger ' + h.massTxt + ' men är bara ' + fmtLen(h.rsM) + ' i radie, och glöder på ' + sig(T) + ' K av Hawkingstrålning.';
    else if (!h.cfg.outer) line = cat.name + ': ett svart hål utan skiva, helt mörkt. Du ser det bara på hur stjärnan bakom böjs runt det. Massa ' + h.massTxt + ', horisontens radie ' + fmtLen(h.rsM) + '.';
    else line = 'Det här är ' + cat.name + '. Massa ' + h.massTxt + ', horisontens radie ' + fmtLen(h.rsM, C.au) + '. Den lysande skivan är gas som faller in.';
    HR.say(line, { tone: 'science', key: 'bh:disc:' + cat.id });
    if (h.cfg.concept) concept(h.cfg.concept, false);
  }

  // ------------------------------------------------------------------ avläsningskort
  function buildCard() {
    var st = document.createElement('style');
    st.textContent = [
      '.blackhole-card{background:var(--glass);border:1px solid var(--line);border-radius:var(--r);padding:8px 10px;min-width:176px;max-width:230px;',
      ' font:500 12px/1.35 var(--f-body);color:var(--text);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}',
      '.blackhole-card.blackhole-hide{display:none}',
      '.blackhole-card h3{margin:0 0 4px;font:600 12px/1.2 var(--f-display);letter-spacing:.06em;text-transform:uppercase;color:var(--signal);overflow-wrap:anywhere}',
      '.blackhole-row{display:flex;justify-content:space-between;gap:10px;align-items:baseline}',
      '.blackhole-row span:first-child{color:var(--dim)}',
      '.blackhole-row span:last-child{font-family:var(--f-mono);font-variant-numeric:tabular-nums;text-align:right}',
      '.blackhole-zone{margin-top:4px;font:600 11px/1.3 var(--f-body);color:var(--ok)}',
      '.blackhole-zone.blackhole-warn{color:var(--signal)}.blackhole-zone.blackhole-bad{color:var(--warn)}',
      '@media (max-height:480px){.blackhole-card{padding:6px 8px;font-size:11px}}'
    ].join('');
    document.head.appendChild(st);
    var el = HR.ui.el;
    cardEls = { name: el('h3'), r: el('span'), t: el('span'), g: el('span'), zone: el('div', { class: 'blackhole-zone' }) };
    card = el('div', { class: 'blackhole-card blackhole-hide' }, [cardEls.name,
      el('div', { class: 'blackhole-row' }, [el('span', { text: 'Avstånd' }), cardEls.r]),
      el('div', { class: 'blackhole-row' }, [el('span', { text: '1 s här' }), cardEls.t]),
      el('div', { class: 'blackhole-row' }, [el('span', { text: 'Tidvatten' }), cardEls.g]),
      cardEls.zone]);
    HR.ui.help(card, 'Visar hur nära det svarta hålet du är i Schwarzschildradier (rs), hur mycket långsammare din klocka går och hur hårt tidvattnet sträcker en människa.');
    if (HR.ui.side) HR.ui.side.appendChild(card);
  }
  function updateCard(h, x, rate) {
    if (!card) return;
    var show = !!h && !fall;
    if (show !== cardShown) { cardShown = show; card.classList.toggle('blackhole-hide', !show); }
    if (!show) return;
    cardEls.name.textContent = h.cat.name;
    cardEls.r.textContent = num(x, x < 10 ? 2 : 1) + ' rs';
    cardEls.t.textContent = '= ' + num(1 / Math.max(rate, 1e-4), 3) + ' s ute';
    cardEls.g.textContent = fmtG(FN.tidalAccel(h.massKg, Math.max(x, 1) * h.rsM, 2));
    var z = cardEls.zone, cls = 'blackhole-zone', txt;
    if (x < 1.5) { txt = 'Innanför fotonsfären – ingen väg ut'; cls += ' blackhole-bad'; }
    else if (x < 3) { txt = 'Innanför ISCO – banan faller inåt'; cls += ' blackhole-bad'; }
    else if (x < 6) { txt = 'Nära ISCO (3 rs) – håll farten uppe'; cls += ' blackhole-warn'; }
    else txt = 'Stabil bana möjlig';
    if (z.textContent !== txt) { z.textContent = txt; z.className = cls; }
  }

  // ------------------------------------------------------------------ fall genom horisonten
  function startFall(h) {
    var S = HR.state, P = HR.player;
    fall = { h: h, t: 0, said: false, dead: false, back: false, out: new THREE.Vector3() };
    fall.out.copy(h.entity.position).multiplyScalar(-1);
    if (fall.out.lengthSq() < 1) fall.out.copy(P.position).sub(h.entity.position);
    fall.out.normalize();
    S.control = false; HR.flyTo(null);
    var c = concepts['event-horizon'];
    HR.say('Du har passerat händelsehorisonten. Härifrån pekar alla vägar inåt, inte ens ljus tar sig ut.', { tone: 'warn', priority: true });
    HR.discover('bh:concept-event-horizon', c ? { title: c.title, text: c.text, kind: 'concept', real: c.real, points: 120 } : { title: 'Händelsehorisonten', kind: 'concept' });
  }
  function tidalLine(h) {
    var a = FN.tidalAccel(h.massKg, h.rsM, 2);
    if (a > 1e4) {
      var rLethal = Math.pow(2 * C.G * h.massKg * 2 / 1e4, 1 / 3);
      return 'Spaghettifiering: vid horisonten drar tidvattnet ' + fmtG(a) + ' mellan huvud och fötter. Du hade slitits sönder redan ' + fmtLen(rLethal) + ' från hålet – små hål är värst, eftersom kraften växer när horisonten krymper.';
    }
    return 'Vid den här horisonten är tidvattnet bara ' + fmtG(a) + ' mellan huvud och fötter, du märker ingenting. Hålet är så stort att spaghettifieringen kommer först längre in, nära singulariteten.';
  }
  function setStretch(k) {
    var cam = HR.camera; if (!cam) return;
    cam.updateProjectionMatrix();
    if (k > 0.001) { var e = cam.projectionMatrix.elements; e[5] *= 1 + 2.2 * k; e[0] *= 1 - 0.3 * k; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); stretchOn = true; }
    else stretchOn = false;
  }
  function updateFall(dt) {
    var S = HR.state, P = HR.player, p = HR.post.params, h = fall.h, c = h.entity.position;
    fall.t += dt; var t = fall.t;
    if (!fall.dead) {
      S.control = false;
      // dras mot mitten, men stanna en bit ifrån så att linsen fortsätter rita skuggan
      v1.copy(P.position).sub(c); var d = v1.length(), dMin = Math.max(1.6, h.rs * 0.12);
      if (d > dMin) { var nd = Math.max(dMin, d * Math.exp(-0.9 * dt)); P.position.copy(c).addScaledVector(v1, nd / (d || 1)); }
      P.velocity.set(0, 0, 0);
      var k = U.clamp(t / 5.5, 0, 1); k = k * k * (3 - 2 * k);
      setStretch(k);
      p.shake = Math.max(p.shake, 1.2 + 5.5 * k);
      vigCur = U.damp(vigCur, 1, 3, dt);
      var blk = U.clamp((t - 5.8) / 1.2, 0, 1);
      tintT[0] = (1 + 0.9 * k) * (1 - blk); tintT[1] = (1 - 0.72 * k) * (1 - blk); tintT[2] = (1 - 0.82 * k) * (1 - blk);
      if (!fall.said && t > 2.8) { fall.said = true; HR.say(tidalLine(h), { tone: 'science', priority: true }); concept('spaghettification', false); }
      if (t > 7.2) {
        fall.dead = true; setStretch(0);
        HR.bus.emit('death', { cause: 'blackhole', entity: h.entity });
        concept('singularity', false);
        var dist = Math.min(40 * h.rs, 2500);
        v1.copy(c).addScaledVector(fall.out, dist); HR.teleport(v1);
        m1.lookAt(v1, c, UP); P.quaternion.setFromRotationMatrix(m1);
        h.zone = 0; h.dil = 0;
      }
    } else {
      var b = U.clamp((t - 7.2) / 2.2, 0, 1);
      tintT[0] = tintT[1] = tintT[2] = b; if (b >= 1) tintT[0] = tintT[1] = tintT[2] = 1;
      vigCur = U.damp(vigCur, 0.35, 1.5, dt);
      if (!fall.back && t > 8.0) {
        fall.back = true; S.control = true;
        HR.say('Jag startade om oss ' + num(Math.min(40, 2500 / h.rs), 0) + ' rs från hålet. I verkligheten kommer ingenting tillbaka ut – det här går bara i ett spel.', { tone: 'ok', priority: true });
      }
      if (t > 9.6) { fall = null; }
    }
    for (var i = 0; i < 3; i++) tintCur[i] = U.damp(tintCur[i], tintT[i], fall && !fall.dead ? 4 : 6, dt);
    p.vignette = vigCur; p.tint[0] = tintCur[0]; p.tint[1] = tintCur[1]; p.tint[2] = tintCur[2];
    S.clockRate = fall && !fall.dead ? 1e-4 : 1;
  }

  // ------------------------------------------------------------------ avdunstning
  function startEvap(h) {
    if (!evapSprite) { evapSprite = glowSprite(new THREE.Color(0.8, 0.9, 1), 1, 1); evapSprite.material.depthTest = false; evapSprite.visible = false; HR.scene.add(evapSprite); }
    evap = { t: 0, R: Math.max(h.R, 40) };
    evapSprite.position.copy(h.entity.position); evapSprite.visible = true;
    var tSec = 1, mLast = Math.pow(tSec * C.hbar * Math.pow(C.c, 4) / (5120 * Math.PI * C.G * C.G), 1 / 3), mt = mLast * C.c * C.c / 4.184e15;
    var hr = concepts['hawking-radiation'];
    HR.discover('bh:evaporation', {
      title: 'Ett svart hål dunstar', kind: 'event', real: 'theory', points: 400,
      text: h.cat.name + ' försvann i en blixt av Hawkingstrålning efter cirka ' + sci(h.evapY) + ' år. Ju mindre hålet blir, desto varmare och snabbare strålar det. Den sista sekunden frigörs ungefär ' + big(mt) + ' megaton TNT. Strålningen är förutsagd av teorin men har aldrig observerats.'
    });
    if (hr) HR.discover('bh:concept-hawking-radiation', { title: hr.title, text: hr.text, kind: 'concept', real: hr.real, points: 60 });
    concept('information-paradox', false);
    HR.say(h.cat.name + ' dunstade just bort i en Hawkingblixt, efter ' + sci(h.evapY) + ' år. Den sista sekunden strålar hålet ut som ' + big(mt) + ' megaton TNT.', { tone: 'science', key: 'bh:evap:' + h.cat.id, cooldown: 30 });
    HR.bus.emit('blackhole:evaporate', { entity: h.entity });
  }
  function updateEvap(dt) {
    evap.t += dt; var k = evap.t / 3.2, p = HR.post.params;
    if (k >= 1) { evap = null; evapSprite.visible = false; return; }
    var s = evap.R * (1.5 + 60 * Math.pow(k, 0.6)); evapSprite.scale.set(s, s, 1);
    evapSprite.material.opacity = Math.pow(1 - k, 1.5);
    p.shake = Math.max(p.shake, 2.5 * (1 - k));
  }

  // ------------------------------------------------------------------ per bildruta
  function updateVisual(h, dt, t, logT) {
    var e = h.entity, cam = HR.camera;
    if (h.lens) h.lens.enabled = e.active;
    if (!e.active) { if (h.front) h.front.visible = false; return; }
    // Hawkingkrympning: M ∝ (1 − t/t_evap)^(1/3)
    var k = 1, dl = logT - h.end;
    if (dl > -2.5) k = Math.max(0.05, Math.cbrt(Math.max(0, 1 - Math.pow(10, dl))));
    if (k !== h.scale) { h.scale = k; h.group.scale.setScalar(k); if (h.lens) h.lens.radius = h.R * k; }
    h.group.updateMatrixWorld(true);
    h.camL.copy(cam.position); h.group.worldToLocal(h.camL);
    if (h.front) {
      var R = h.R * k, d = e.dist;
      v1.copy(e.position).applyMatrix4(cam.matrixWorldInverse);
      var on = v1.z < -1 && d < R * 46 && d > R * 2.2;
      h.front.visible = on;
      if (on) {
        var u = h.front.material.uniforms, tanH = Math.tan(cam.fov * Math.PI / 360), ang = Math.min((R / -v1.z) / (2 * tanH), 0.6);
        v1.applyMatrix4(cam.projectionMatrix);
        u.uLensC.value.set(v1.x, v1.y); u.uLensR.value = ang; u.uAspect.value = cam.aspect;
        u.uFade.value = U.clamp((d / R - 2.2) / 1.2, 0, 1) * U.clamp((46 - d / R) / 8, 0, 1);
      }
      if (h.glow) h.glow.material.opacity = 0.5 * uDim.value + (1 - k) * 0.5;
    }
    if (h.orbit) {
      var a = t * 0.14 + 1.2; h.star.position.set(Math.cos(a) * h.orbit, Math.sin(a) * h.orbit, 0); h.starGlow.position.copy(h.star.position);
    }
    if (h.cfg.hawking) { var fl = 0.85 + 0.15 * Math.sin(t * 7.3) * Math.sin(t * 3.1); h.glow.material.opacity = fl; }
    if (h.star) {
      var stars = !HR.state.epoch || !HR.state.epoch.allows || HR.state.epoch.allows.stars !== false;
      h.star.visible = stars; h.starGlow.visible = stars; if (h.stream) h.stream.visible = stars;
    }
  }

  function gravity(h, dt) {
    var P = HR.player, e = h.entity, r = e.dist; if (r > h.gravRange || r < 1e-3) return;
    var rs = h.rs * h.scale, x = Math.max(r / rs, 1.02);
    // 1/r² med en relativistisk skärpning nära horisonten: från ~1,6 rs räcker inte ens full boost.
    var g = 900 / (x * x) / Math.pow(1 - 1 / x, 1.2); if (g > 3500) g = 3500;
    var fade = U.clamp((h.gravRange - r) / (h.gravRange * 0.4), 0, 1); g *= fade;
    v1.copy(e.position).sub(P.position).multiplyScalar(1 / r);
    P.accel.addScaledVector(v1, g);
    // tar bort motorns dämpning i sidled nära hålet, så att en bana håller sig om du har fart
    var vr = P.velocity.dot(v1); v2.copy(P.velocity).addScaledVector(v1, -vr);
    P.accel.addScaledVector(v2, 0.55 * U.clamp((25 - x) / 10, 0, 1) * fade);
  }

  var ZONES = [30, 12, 3, 2, 1.5], DIL = [1.1, 1.5, 3];
  function zoneEvents(h, x, rate) {
    var z = 0, i; for (i = 0; i < ZONES.length; i++) if (x < ZONES[i]) z = i + 1;
    if (z > h.zone) {
      var id = h.cat.id, n = h.cat.name;
      if (z >= 5) {
        HR.say('Du är innanför fotonsfären, 1,5 rs. Här går ljuset självt i bana runt hålet – inte ens full boost räcker för att komma ut.', { tone: 'warn', key: 'bh:ph:' + id, cooldown: 40, priority: true });
        concept('photon-sphere', false);
      } else if (z === 4) {
        HR.say('Sista chansen: vänd bort från ' + n + ' och håll boost rakt ut, nu.', { tone: 'warn', key: 'bh:last:' + id, cooldown: 40, priority: true });
      } else if (z === 3) {
        HR.say('Varning, du passerar ISCO på 3 rs. Närmare än så finns inga stabila banor – materia som passerar gränsen störtar rakt in.', { tone: 'warn', key: 'bh:isco:' + id, cooldown: 40 });
        concept('isco', false);
      } else if (z === 2) {
        HR.say('Gravitationen från ' + n + ' drar i skeppet. Släpper du reglagen faller du långsamt inåt, men med fart i sidled går du i bana.', { tone: 'info', key: 'bh:grav:' + id, cooldown: 120 });
        if (h.cfg.outer) concept('accretion-disc', false);
      }
    }
    h.zone = z;
    var N = 1 / Math.max(rate, 1e-4), dz = 0; for (i = 0; i < DIL.length; i++) if (N >= DIL[i]) dz = i + 1;
    if (dz > h.dil && x > 1.04) {
      var first = concept('time-dilation', false);
      HR.say((first ? 'Tiden går långsammare nära hålet. ' : '') + '1 sekund för dig är ' + num(N, 2) + ' sekunder där ute.', { tone: 'science', key: 'bh:dil:' + h.cat.id + ':' + dz, cooldown: 40 });
    }
    h.dil = dz;
  }

  function slowTick(logT) {
    var S = HR.state, P = HR.player, i, h;
    for (i = 0; i < holes.length; i++) {
      h = holes[i]; var e = h.entity; if (!e.active) continue;
      if (e.dist < h.nearRange * h.scale + 0) discoverHole(h);
      if (h.cfg.hawking && e.dist < 12) {
        HR.say('Du flög rakt igenom hålet. Det är bara ' + fmtLen(h.rsM) + ' i radie, mindre än en bakterie, så skeppet märkte knappt något.', { tone: 'info', key: 'bh:thru', cooldown: 30 });
        HR.post.params.shake = Math.max(HR.post.params.shake, 1.2);
      }
      if (h.jet && e.dist < h.jetLen * 1.1) concept('relativistic-jets', true);
      if (h.scale < 0.93 && e.dist < 4500) {
        HR.say(h.cat.name + ' krymper. Hawkingstrålningen tär på massan, och ju mindre hålet blir desto fortare går det. Temperaturen är ändå bara ' + sci(FN.hawkingTempK(h.massKg * Math.pow(h.scale, 3))) + ' K.', { tone: 'science', key: 'bh:shrink:' + h.cat.id, cooldown: 90 });
        concept('hawking-radiation', false);
      }
      if (!S.discoveries['bh:concept-gravitational-lensing'] && e.dist < h.R * 14 && h.lens) {
        var pr = HR.project(e.position);
        if (!pr.behind && pr.x > 0 && pr.y > 0 && pr.x < HR.view.w && pr.y < HR.view.h) {
          if (concept('gravitational-lensing', false)) HR.say(h.cfg.outer ? 'Se hur ljuset böjs runt hålet. Massan kröker rumtiden, så du ser skivans baksida ovanför och under skuggan.' : 'Se hur stjärnorna bakom hålet böjs till bågar. Massan kröker rumtiden och fungerar som en lins.', { tone: 'science', key: 'bh:lens' });
        }
      }
    }
    if (near && !fall) {
      var x = near.entity.dist / (near.rs * near.scale), rate = Math.max(FN.timeDilation(x, 1), 1e-4);
      nearPayload.entity = near.entity; nearPayload.r = near.entity.dist; nearPayload.rs = near.rs * near.scale; nearPayload.dilation = rate;
      HR.bus.emit('blackhole:near', nearPayload);
      updateCard(near, x, rate);
    } else updateCard(null);
  }

  function update(dt, t) {
    if (!holes.length) return;
    var S = HR.state, P = HR.player, p = HR.post.params, logT = S.logT, i, h;
    uTime.value = t % 3600;
    uDim.value = U.damp(uDim.value, logT > 14 ? 0.55 : 1, 2, dt);
    uTint.value.set(Math.min(p.tint[0], 1.3), Math.min(p.tint[1], 1.3), Math.min(p.tint[2], 1.3));

    // avdunstning: hålet fanns nyss och tiden har gått förbi dess slut
    var best = null;
    for (i = 0; i < holes.length; i++) {
      h = holes[i]; var alive = logT >= h.start && logT <= h.end;
      if (h.prevAlive && !alive && logT > h.end && lastLogT !== null && lastLogT > h.end - 1.5 && S.started && h.physics && h.entity.dist < 5200 && (!best || h.entity.dist < best.entity.dist)) best = h;
      h.prevAlive = alive;
      updateVisual(h, dt, t, logT);
    }
    if (best) startEvap(best);
    if (evap) updateEvap(dt);
    lastLogT = logT;

    if (fall) { updateFall(dt); slowT += dt; if (slowT > 0.25) { slowT = 0; slowTick(logT); } return; }
    if (stretchOn) setStretch(0);

    // närmaste aktiva hål med fysik
    near = null; var nx = 1e9;
    if (S.started) for (i = 0; i < holes.length; i++) {
      h = holes[i]; if (!h.entity.active || !h.physics) continue;
      var x = h.entity.dist / (h.rs * h.scale);
      if (S.control) gravity(h, dt);
      if (x < 30 && x < nx) { nx = x; near = h; }
    }
    var rate = 1, depth = 0;
    if (near) {
      rate = Math.max(FN.timeDilation(nx, 1), 1e-4); depth = 1 - rate;
      if (S.control) {
        zoneEvents(near, nx, rate);
        if (nx < 3) p.shake = Math.max(p.shake, 0.25 + (3 - nx) * 1.1);
        if (nx < 1 || near.entity.dist < 1.2) { startFall(near); return; }
      }
    }
    for (i = 0; i < holes.length; i++) if (holes[i] !== near) { holes[i].zone = 0; holes[i].dil = 0; }
    S.clockRate = rate;

    // gravitationell blåförskjutning av himlen + tunnelseende ju djupare du går
    var a = U.clamp(depth * 1.6, 0, 1), fl = evap ? Math.pow(Math.max(0, 1 - evap.t / 1.4), 2) * 1.6 : 0;
    tintT[0] = 1 - 0.5 * a + fl; tintT[1] = 1 - 0.16 * a + fl; tintT[2] = 1 + 0.55 * a + fl * 1.2;
    for (i = 0; i < 3; i++) tintCur[i] = U.damp(tintCur[i], tintT[i], 4, dt);
    vigCur = U.damp(vigCur, 0.35 + 0.65 * U.clamp(depth * 1.9, 0, 1), 3, dt);
    p.vignette = vigCur; p.tint[0] = tintCur[0]; p.tint[1] = tintCur[1]; p.tint[2] = tintCur[2];

    slowT += dt; if (slowT > 0.25) { slowT = 0; slowTick(logT); }
  }

  function init() {
    BH = HR.data && HR.data.blackholes;
    if (!BH || !BH.fn || !BH.catalog) return;
    FN = BH.fn; C = BH.constants;
    (BH.concepts || []).forEach(function (c) { concepts[c.id] = c; });
    glowTex = makeGlowTex();
    CFG.forEach(function (cfg) {
      var cat = null; for (var i = 0; i < BH.catalog.length; i++) if (BH.catalog[i].id === cfg.id) cat = BH.catalog[i];
      if (!cat) return;
      try { build(cfg, cat); } catch (err) { HR.fail('blackhole.build:' + cfg.id, err); }
    });
    buildCard();
    HR.bus.on('epoch', function (ev) {
      if (ev.epoch && ev.epoch.id === 'black-hole' && HR.state.started) {
        concept('hawking-radiation', false);
      }
    });
    HR.blackholes = { list: holes };
  }

  HR.register({ id: 'blackhole', init: init, update: update });
})();
