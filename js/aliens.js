/* Hyperrealm — aliens.js  (modul 'aliens')
   De påhittade civilisationerna (real:false) och första kontakten – spelets mål.
   Skapar en entitet `civ:<art-id>` per art i HR.data.civs.species, ritar deras hem (megastruktur
   eller planet med stadsljus) och farkoster, och sköter flödet:
     signal låst -> avkodare (2 pussel ur HR.data.messages) -> första kontakt -> gåva.
   Händelser som sänds: 'decode:start'{entity} 'decode:done'{entity,ok} 'contact'{entity,species}
     'gift'{kind,species,restored?} 'jam'{seconds}
   Kodex: civ:<id> (fiktion) · civ:drake civ:kardashev civ:fermi (verkligt) · civ:mega-<id> (teori)
     · civ:techno-city-lights (verkligt)
   Sparat: HR.save 'aliens' {st, solved, eps} och 'gifts' {kind:[art-id]}.
   API: HR.aliens = { species[], status(id), hintFor(logT), hasGift(kind), gifts, openDrake(), contacted() } */
(function () {
  'use strict';
  var HR = window.HR, THREE = HR.THREE, U = HR.util, el = HR.ui.el;
  var CIV = HR.data.civs || null, MSG = HR.data.messages || null, TL = HR.data.timeline || null;

  var DETAIL = 3400;            // inom detta avstånd ritas hem och farkoster
  var CRAFT_SCALE = 5.5;          // världsenheter per craft.size
  var recs = [], byId = {}, uTime = { value: 0 }, uPx = { value: 600 };
  var saved = HR.save.get('aliens', null) || {};
  saved.st = saved.st || {}; saved.solved = saved.solved || []; saved.eps = saved.eps || [];
  var gifts = HR.save.get('gifts', null) || {};
  var dec = null, pending = null, pendingT = 0, slow = 0, teaseCd = 8, glowTex = null;
  var P = HR.player;
  var v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), vR = new THREE.Vector3(), vUp = new THREE.Vector3();
  var q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m4 = new THREE.Matrix4(), sc = new THREE.Vector3();
  var AY = new THREE.Vector3(0, 1, 0);

  function persist() { HR.save.set('aliens', saved); }
  function hex(c) { var k = new THREE.Color(c); return new THREE.Vector3(k.r, k.g, k.b); }
  function sv(n, d) { return U.fmtNum(n, d); }
  function band(f) {
    if (f >= 1e9) return 'runt ' + sv(Math.round(f / 1e8) / 10, 1) + ' GHz';
    return 'runt ' + sv(Math.round(f / 1e7) * 10, 0) + ' MHz';
  }
  var TEMPER = { curious: 'nyfikna', hostile: 'fientliga', shy: 'skygga', ancient: 'uråldriga', playful: 'lekfulla', machine: 'maskiner', dying: 'döende' };
  var RATE = { pulse: 8, primes: 5, chirp: 1.2, drift: 0.4, fm: 3, 'silence-gaps': 2 };

  // ======================================================================== GLSL
  var NOISE = [
    'float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
    'float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);',
    ' return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),',
    '            mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }',
    'float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * n3(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }'
  ].join('\n');
  var ORBIT = 'vec3 orbitPos(vec4 o, float ang){ vec3 p = vec3(cos(ang), 0.0, sin(ang)) * o.x; float ci = cos(o.y), si = sin(o.y);' +
    ' p = vec3(p.x, -p.z * si, p.z * ci); float cn = cos(o.z), sn = sin(o.z); return vec3(p.x * cn + p.z * sn, p.y, -p.x * sn + p.z * cn); }';
  var VS = [
    'varying vec3 vN; varying vec3 vW; varying vec3 vO; varying vec3 vNl; varying vec2 vUv;',
    'void main(){ vO = position; vNl = normal; vUv = uv;',
    '#ifdef USE_INSTANCING',
    '  mat4 m = modelMatrix * instanceMatrix;',
    '#else',
    '  mat4 m = modelMatrix;',
    '#endif',
    '  vec4 w = m * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(m) * normal); gl_Position = projectionMatrix * viewMatrix * w; }'
  ].join('\n');
  var HEAD = 'varying vec3 vN; varying vec3 vW; varying vec3 vO; varying vec3 vNl; varying vec2 vUv; uniform float uTime;\n';

  var FS_STAR = HEAD + NOISE + [
    'uniform vec3 uCol; uniform float uDim;',
    'void main(){ vec3 N = normalize(vN), V = normalize(cameraPosition - vW); float mu = max(dot(N, V), 0.0);',
    '  vec3 p = normalize(vO) * 5.0; float g = fbm(p + vec3(0.0, uTime * 0.06, 0.0)); float g2 = fbm(p * 3.1 - uTime * 0.09);',
    '  float spot = smoothstep(0.34, 0.24, fbm(p * 0.7 + 3.0));',
    '  float limb = 0.3 + 0.7 * pow(mu, 0.55);',
    '  vec3 c = uCol * (0.45 + 0.8 * g + 0.45 * g2) * limb * (1.0 - 0.55 * spot);',
    '  c = mix(c, vec3(max(c.r, max(c.g, c.b))), 0.18 * mu);',
    '  gl_FragColor = vec4(c * uDim * 1.2, 1.0); }'
  ].join('\n');

  // Dysonsvärm: instansade paneler i banor. Baksidan (utåt) är mörk, insidan lyser och blänker.
  var VS_SWARM = ORBIT + [
    'attribute vec4 aOrb; attribute vec2 aMisc; uniform float uTime;',
    'varying vec3 vNw; varying vec3 vW; varying vec2 vP; varying float vSeed;',
    'void main(){ float w = 0.11 * pow(46.0 / aOrb.x, 1.5); float ang = aOrb.w + uTime * w;',
    '  vec3 c = orbitPos(aOrb, ang); vec3 t = normalize(orbitPos(aOrb, ang + 0.02) - c); vec3 n = normalize(c); vec3 b = cross(n, t);',
    '  vec3 n2 = normalize(n + t * 0.32 * sin(uTime * 0.7 + aMisc.y * 40.0) + b * 0.32 * cos(uTime * 0.53 + aMisc.y * 23.0));',
    '  vec3 t2 = normalize(cross(b, n2)); vec3 b2 = cross(n2, t2);',
    '  vec3 lp = c + (t2 * position.x + b2 * position.y) * aMisc.x;',
    '  vec4 wp = modelMatrix * vec4(lp, 1.0); vW = wp.xyz; vNw = normalize(mat3(modelMatrix) * n2); vP = position.xy; vSeed = aMisc.y;',
    '  gl_Position = projectionMatrix * viewMatrix * wp; }'
  ].join('\n');
  var FS_SWARM = [
    'uniform vec3 uStar; uniform vec3 uGlow; uniform vec3 uCenter; varying vec3 vNw; varying vec3 vW; varying vec2 vP; varying float vSeed;',
    'void main(){ vec3 n = normalize(vNw), V = normalize(cameraPosition - vW); vec3 rd = normalize(vW - uCenter);',
    '  float f = dot(n, V); float edge = smoothstep(0.30, 0.46, length(vP)); vec3 c;',
    '  if (f > 0.0) { c = vec3(0.010, 0.011, 0.016) + vec3(0.10, 0.12, 0.16) * pow(1.0 - f, 4.0) + uGlow * edge * (0.35 + 0.35 * step(0.82, fract(vSeed * 7.3))); }',
    '  else { vec3 R = rd - 2.0 * dot(rd, n) * n; float gl = pow(max(dot(R, V), 0.0), 36.0);',
    '    c = uStar * (0.16 + 0.3 * fract(vSeed * 3.7) + 4.5 * gl) * (1.0 - edge * 0.6); }',
    '  gl_FragColor = vec4(c, 1.0); }'
  ].join('\n');

  // Skal (Dysonsfär, matrjosjkalager): panelrutnät, luckor där stjärnljuset läcker ut.
  var FS_SHELL = HEAD + NOISE + [
    'uniform vec3 uBase; uniform vec3 uSeam; uniform vec3 uInner; uniform float uRows, uHole, uBand, uSeed, uAp;',
    'void main(){ vec3 d = normalize(vO); float lat = asin(clamp(d.y, -1.0, 1.0)); float lon = atan(d.z, d.x);',
    '  float fr = (lat / 3.14159265 + 0.5) * uRows; float row = floor(fr);',
    '  float latc = ((row + 0.5) / uRows - 0.5) * 3.14159265; float cols = max(3.0, floor(uRows * 2.0 * cos(latc) + 0.5));',
    '  float fc = (lon / 6.2831853 + 0.5) * cols + mod(row, 2.0) * 0.5; float col = mod(floor(fc), cols);',
    '  vec2 cu = vec2(fract(fc), fract(fr)); float id = h3(vec3(col, row, uSeed)); float big = fbm(d * 2.3 + uSeed);',
    '  float ap = dot(d, vec3(0.468, 0.328, 0.749)); if (ap > uAp) discard;',
    '  if (id * 0.5 + big * 0.9 > 1.12 - uHole) discard;',
    '  if (uBand > 0.5 && mod(row + 1.0, uBand) < 1.0) discard;',
    '  float e = min(min(cu.x, 1.0 - cu.x), min(cu.y, 1.0 - cu.y)); float seam = max(smoothstep(0.05, 0.0, e), smoothstep(uAp - 0.035, uAp, ap));',
    '  vec3 N = normalize(vN), V = normalize(cameraPosition - vW); float mu = abs(dot(N, V)); vec3 c;',
    '  if (gl_FrontFacing) {',
    '    float grain = n3(d * 46.0); float heat = fbm(d * 3.0 + vec3(0.0, uTime * 0.02, 0.0));',
    '    c = uBase * (0.22 + 0.5 * grain) * (0.35 + 0.65 * mu) + uInner * (0.05 + 0.16 * heat * heat) + vec3(0.22, 0.3, 0.45) * pow(1.0 - mu, 3.0) * 0.5;',
    '    c += uSeam * seam * (0.9 + 0.6 * sin(uTime * 0.8 + id * 30.0));',
    '    vec2 q = cu - 0.5; c += uSeam * step(0.9, fract(id * 13.7)) * smoothstep(0.12, 0.02, length(q)) * 1.6;',
    '  } else { c = uInner * (0.55 + 0.6 * id) * (1.0 - seam * 0.6); }',
    '  gl_FragColor = vec4(c, 1.0); }'
  ].join('\n');

  // Planet: 0 hav, 1 is, 2 sönderbränd, 3 herrelös. Stadsljus på nattsidan.
  var FS_PLANET = HEAD + NOISE + [
    'uniform vec3 uL; uniform vec3 uSun; uniform vec3 uGlow; uniform float uType, uCity, uSeed;',
    'void main(){ vec3 N = normalize(vN), V = normalize(cameraPosition - vW), d = normalize(vO);',
    '  float mu = max(dot(N, V), 0.0); float nl = dot(N, uL); float day = smoothstep(-0.12, 0.4, nl); float night = 1.0 - smoothstep(-0.3, 0.08, nl);',
    '  float h = fbm(d * 2.4 + uSeed); float det = fbm(d * 9.0 + uSeed); vec3 c; vec3 em = vec3(0.0); vec3 atm = vec3(0.3, 0.5, 1.0);',
    '  vec3 q = d * 80.0; float cell = h3(floor(q)); float dot1 = smoothstep(0.5, 0.12, length(fract(q) - 0.5)); float clus = smoothstep(0.42, 0.66, fbm(d * 6.0 + 9.0 + uSeed));',
    '  float ridge = 1.0 - abs(2.0 * fbm(d * 4.6 + uSeed * 2.0) - 1.0);',
    '  if (uType < 0.5) {',
    '    float land = smoothstep(0.50, 0.54, h + det * 0.14);',
    '    vec3 sea = mix(vec3(0.01, 0.05, 0.15), vec3(0.03, 0.17, 0.32), det);',
    '    vec3 gr = mix(vec3(0.09, 0.22, 0.09), vec3(0.34, 0.27, 0.16), smoothstep(0.55, 0.72, h + det * 0.2));',
    '    c = mix(sea, gr, land) * day * uSun * 1.25; c += uSun * pow(max(dot(reflect(-uL, N), V), 0.0), 50.0) * (1.0 - land) * day * 0.9;',
    '    float cl = smoothstep(0.50, 0.74, fbm(d * 4.0 + vec3(uTime * 0.012, 0.0, 0.0) + 5.0)); c = mix(c, vec3(0.95) * day * uSun, cl * 0.82);',
    '    em = mix(vec3(1.0, 0.74, 0.38), uGlow, 0.3) * step(1.0 - 0.42 * uCity, cell) * dot1 * clus * land * night * (1.0 - cl * 0.7) * 2.2;',
    '  } else if (uType < 1.5) {',
    '    float cr = pow(ridge, 9.0); c = mix(vec3(0.50, 0.66, 0.82), vec3(0.92, 0.96, 1.0), h + det * 0.3) * (1.0 - cr * 0.6) * day * uSun * 1.1;',
    '    c += uSun * pow(max(dot(reflect(-uL, N), V), 0.0), 24.0) * day * 0.35;',
    '    em = uGlow * (pow(ridge, 16.0) * 1.3 + step(1.0 - 0.3 * uCity, cell) * dot1 * cr * 6.0) * (0.25 + 0.75 * night); atm = vec3(0.55, 0.75, 1.0);',
    '  } else if (uType < 2.5) {',
    '    c = (vec3(0.10, 0.075, 0.06) + det * 0.10) * day * uSun; float lava = pow(ridge, 12.0);',
    '    em = vec3(1.0, 0.33, 0.07) * lava * (0.8 + 0.4 * sin(uTime * 0.6 + h * 20.0)) + uGlow * step(1.0 - 0.5 * uCity, cell) * dot1 * clus * (0.3 + 0.7 * night) * 2.4; atm = vec3(0.5, 0.6, 1.0) * 0.5;',
    '  } else {',
    '    c = vec3(0.018, 0.018, 0.03) * (0.5 + det) * (0.4 + 0.6 * mu);',
    '    em = uGlow * (pow(ridge, 14.0) * 0.55 + step(1.0 - 0.12 * uCity, cell) * dot1 * clus * 1.6); atm = uGlow * 0.35; day = 0.25;',
    '  }',
    '  c += em; c += atm * pow(1.0 - mu, 2.6) * (0.12 + 0.88 * day) * 0.9;',
    '  gl_FragColor = vec4(c, 1.0); }'
  ].join('\n');

  var FS_GIANT = HEAD + NOISE + [
    'uniform vec3 uL; uniform vec3 uA; uniform vec3 uB;',
    'void main(){ vec3 N = normalize(vN), V = normalize(cameraPosition - vW), d = normalize(vO); float mu = max(dot(N, V), 0.0);',
    '  float tu = fbm(d * vec3(2.0, 7.0, 2.0) + vec3(uTime * 0.008, 0.0, 0.0)); float b = sin(d.y * 17.0 + tu * 5.0) * 0.5 + 0.5;',
    '  float storm = smoothstep(0.22, 0.0, length((d - normalize(vec3(0.6, -0.28, 0.74))) * vec3(1.0, 2.2, 1.0)));',
    '  vec3 c = mix(uA, uB, b) * (0.8 + 0.4 * fbm(d * 12.0)); c = mix(c, vec3(0.9, 0.5, 0.3), storm * 0.7);',
    '  float day = smoothstep(-0.1, 0.5, dot(N, uL)); c *= (0.03 + day) * pow(mu, 0.35); c += vec3(0.5, 0.6, 0.9) * pow(1.0 - mu, 3.0) * day * 0.5;',
    '  gl_FragColor = vec4(c, 1.0); }'
  ].join('\n');
  var FS_RINGS = HEAD + NOISE + [
    'uniform vec3 uCol; uniform float uIn, uOut; uniform vec3 uL; uniform mat4 modelMatrix;',
    'void main(){ float r = (length(vO.xy) - uIn) / (uOut - uIn); float a = n3(vec3(r * 34.0, 0.0, 1.0)) * 0.6 + n3(vec3(r * 110.0, 2.0, 0.0)) * 0.4;',
    '  a *= smoothstep(0.0, 0.05, r) * smoothstep(1.0, 0.9, r) * (1.0 - 0.85 * smoothstep(0.03, 0.0, abs(r - 0.58)));',
    '  vec3 dW = normalize(vW - (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz); float sh = smoothstep(0.55, 0.85, -dot(dW, uL));',   // planetens skugga över ringen
    '  gl_FragColor = vec4(uCol * (0.5 + 0.7 * a) * (1.0 - 0.9 * sh), a * 0.85); }'
  ].join('\n');

  // Skrov med fönsterrader (ringstation, spegelns baksida, ringvärld).
  var FS_HULL = HEAD + NOISE + [
    'uniform vec3 uGlow; uniform vec3 uStar; uniform vec2 uWin; uniform float uMirror;',
    'void main(){ vec3 N = normalize(vN), V = normalize(cameraPosition - vW); if (!gl_FrontFacing) N = -N; float mu = max(dot(N, V), 0.0);',
    '  vec2 g = vUv * uWin; vec2 cell = floor(g), f = fract(g); float id = h3(vec3(cell, 3.0));',
    '  float rib = smoothstep(0.06, 0.0, min(f.x, f.y));',
    '  float win = step(0.62, id) * smoothstep(0.5, 0.3, max(abs(f.x - 0.5), abs(f.y - 0.5) * 1.6));',
    '  vec3 c;',
    '  if (uMirror > 1.5) {',                                            // ringvärldens insida: land och hav i dagsljus
    '    float h = fbm(vec3(vUv * vec2(60.0, 3.0), 1.0)); float land = smoothstep(0.48, 0.54, h); float dayk = smoothstep(0.42, 0.5, fract(vUv.x * 12.0)) * smoothstep(1.0, 0.92, fract(vUv.x * 12.0));',
    '    c = mix(vec3(0.03, 0.16, 0.34), vec3(0.14, 0.32, 0.12), land) * uStar * (0.06 + 1.2 * dayk) + mix(vec3(1.0, 0.8, 0.45), uGlow, 0.3) * step(0.9, h3(vec3(floor(vUv * vec2(900.0, 24.0)), 5.0))) * land * (1.0 - dayk) * 1.6;',
    '  } else if (uMirror > 0.5 && !gl_FrontFacing) {',                  // spegelns insida: reflekterar stjärnan
    '    float hot = pow(mu, 1.5); c = uStar * (0.55 + 1.3 * hot) * (1.0 - rib * 0.75) * (0.85 + 0.3 * id);',
    '  } else {',
    '    c = vec3(0.05, 0.055, 0.07) * (0.5 + 0.6 * n3(vO * 3.0)) * (0.3 + 0.7 * mu) + vec3(0.25, 0.32, 0.45) * pow(1.0 - mu, 3.0) * 0.6;',
    '    c += uGlow * rib * 0.25 + mix(vec3(1.0, 0.85, 0.6), uGlow, 0.5) * win * (1.2 + 0.5 * sin(uTime * 0.7 + id * 40.0));',
    '  }',
    '  gl_FragColor = vec4(c, 1.0); }'
  ].join('\n');

  var FS_BEAM = HEAD + NOISE + [
    'uniform vec3 uCol; uniform float uPow;',
    'void main(){ vec3 N = normalize(vN), V = normalize(cameraPosition - vW); float face = pow(abs(dot(N, V)), 1.4); float t = vUv.y;',
    '  float st = fbm(vec3(vUv.x * 30.0, t * 5.0 - uTime * 1.6, 0.0)); float a = pow(t, uPow) * (0.35 + 0.9 * st) * face;',
    '  gl_FragColor = vec4(uCol * a * 1.5, a); }'
  ].join('\n');

  var FS_ERGO = HEAD + NOISE + [
    'uniform vec3 uCol; uniform float uIn, uOut; uniform mat4 modelMatrix;',
    'void main(){ float rr = length(vO.xy); float r = (rr - uIn) / (uOut - uIn); float a = atan(vO.y, vO.x) + 5.0 / (0.25 + r) - uTime * (0.9 - 0.5 * r);',
    '  float s = fbm(vec3(cos(a) * 2.2, sin(a) * 2.2, r * 5.0)); s = pow(s, 2.2) * 3.2;',
    '  float fall = smoothstep(0.0, 0.08, r) * pow(1.0 - r, 1.8);',
    '  vec3 V = normalize(cameraPosition - vW); vec3 tang = normalize(mat3(modelMatrix) * vec3(-vO.y, vO.x, 0.0)); float dop = 1.0 + 0.75 * dot(tang, V);',   // dopplerförstärkning
    '  float k = s * fall * dop; gl_FragColor = vec4(mix(uCol, vec3(1.0, 0.75, 0.5), r) * k * 1.4, k); }'
  ].join('\n');

  // Punkter i banor (trafik, infallande massa) och fria punkter (farkostglöd, väv, plasmatrådar).
  var VS_ORBP = ORBIT + [
    'attribute vec4 aOrb; attribute vec2 aMisc; uniform float uTime, uPx, uInfall, uRate; varying float vB;',
    'void main(){ float k = fract(aMisc.y * 3.7 + uTime * 0.035 * (0.5 + aMisc.y)); float rr = aOrb.x * (1.0 - uInfall * k);',
    '  float ang = aOrb.w + uTime * uRate * pow(30.0 / rr, 1.5) * (0.6 + 0.8 * aMisc.y);',
    '  vec3 p = orbitPos(vec4(rr, aOrb.yzw), ang); vec4 mv = modelViewMatrix * vec4(p, 1.0);',
    '  vB = (0.55 + 0.45 * sin(uTime * 3.0 + aMisc.y * 90.0)) * (1.0 + uInfall * k * 2.5);',
    '  gl_PointSize = clamp(aMisc.x * uPx / max(-mv.z, 1.0), 1.5, 40.0); gl_Position = projectionMatrix * mv; }'
  ].join('\n');
  var VS_PTS = [
    'attribute float aSize; attribute float aSeed; uniform float uTime, uPx, uTw; varying float vB;',
    'void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vB = 1.0 - uTw * (0.5 + 0.5 * sin(uTime * 2.0 + aSeed * 60.0));',
    '  gl_PointSize = clamp(aSize * uPx / max(-mv.z, 1.0), 1.5, 300.0); gl_Position = projectionMatrix * mv; }'
  ].join('\n');
  // dipolfält: plasma som strömmar längs fältlinjer kring en stjärna (Gryningsvävarna)
  var VS_FIELD = [
    'attribute vec4 aLine; attribute vec2 aMisc; uniform float uTime, uPx, uRs; varying float vB;',
    'void main(){ float s = fract(aLine.z + uTime * aLine.w); float la = mix(-1.32, 1.32, s); float cl = cos(la); float r = aLine.x * cl * cl;',
    '  float az = aLine.y + 0.12 * sin(uTime * 0.15 + aLine.x * 0.7) * cl;',
    '  vec3 p = r * vec3(cl * cos(az), sin(la), cl * sin(az)); vec4 mv = modelViewMatrix * vec4(p, 1.0);',
    '  float vis = smoothstep(uRs, uRs * 1.25, r); vB = vis * (0.35 + 0.65 * pow(0.5 + 0.5 * sin(s * 40.0 + aMisc.y * 30.0 - uTime * 2.0), 3.0));',
    '  gl_PointSize = clamp(aMisc.x * uPx / max(-mv.z, 1.0), 1.0, 26.0) * step(0.01, vis); gl_Position = projectionMatrix * mv; }'
  ].join('\n');
  var FS_PTS = 'uniform vec3 uCol; uniform float uGain; varying float vB; void main(){ vec2 q = gl_PointCoord - 0.5; float d = length(q) * 2.0; float a = exp(-d * d * 4.5) * smoothstep(1.0, 0.7, d) * vB;' +
    ' gl_FragColor = vec4(uCol * a * uGain, a); }';

  // Farkoster: metalliskt fresnel-skrov, glödande kant, undersken, löpande ljus.
  var FS_CRAFT = HEAD + [
    'uniform vec3 uCol; uniform vec3 uGlow; uniform vec3 uL; uniform float uShape;',
    'void main(){ vec3 N = normalize(vN), V = normalize(cameraPosition - vW); if (!gl_FrontFacing) N = -N; float mu = max(dot(N, V), 0.0); float fres = pow(1.0 - mu, 3.0);',
    '  vec3 R = reflect(-V, N);',
    '  vec3 env = mix(vec3(0.015, 0.02, 0.04), vec3(0.32, 0.42, 0.66), smoothstep(-0.4, 1.0, R.y)) + vec3(1.0, 0.95, 0.85) * pow(max(dot(R, uL), 0.0), 48.0) * 2.6;',
    '  float dif = max(dot(N, uL), 0.0) * 0.7 + 0.1;',
    '  vec3 c = uCol * dif * 0.3 + env * (0.3 + 0.7 * fres) * mix(vec3(1.0), uCol, 0.55) + uCol * pow(max(dot(N, normalize(uL + V)), 0.0), 18.0) * 0.6 + uGlow * fres * 0.5;',
    '  float a = atan(vO.z, vO.x); float rr = length(vO.xz);',
    '  float under = smoothstep(0.15, 0.9, -vNl.y); float uk = uShape < 0.5 ? smoothstep(0.5, 0.15, rr) * 1.6 + 0.12 : uShape < 1.5 ? 0.0 : uShape < 2.5 ? 0.12 : uShape < 3.5 ? 0.6 : 0.8;',
    '  c += uGlow * under * uk * (1.0 + 0.45 * sin(uTime * 6.0));',
    '  if (uShape < 0.5) c += vec3(1.0, 0.96, 0.9) * pow(max(sin(a * 6.0 + uTime * 5.0), 0.0), 10.0) * smoothstep(0.72, 0.88, rr) * smoothstep(1.02, 0.94, rr) * 2.2;',
    '  else if (uShape < 1.5) c += uGlow * smoothstep(0.035, 0.0, abs(vO.x)) * 1.4;',
    '  else if (uShape < 2.5) c += ((uGlow + 0.35) * smoothstep(0.80, 0.93, rr) + vec3(1.0, 0.9, 0.8) * smoothstep(0.16, 0.04, rr)) * step(vNl.y, -0.5) * 2.6;',
    '  else if (uShape < 3.5) c += uGlow * pow(max(sin(vO.y * 9.0 - uTime * 3.0), 0.0), 6.0) * 0.8;',
    '  else if (uShape < 4.5) c += uGlow * pow(max(sin(a * 12.0 - uTime * 7.0), 0.0), 4.0) * 1.2;',
    '  else c += uGlow * (0.35 + 0.35 * sin(uTime * 2.0 + vO.y * 4.0));',
    '  gl_FragColor = vec4(c, 1.0); }'
  ].join('\n');

  function mat(fs, uniforms, opts) {
    uniforms.uTime = uTime;
    var o = { vertexShader: VS, fragmentShader: fs, uniforms: uniforms };
    if (opts) for (var k in opts) o[k] = opts[k];
    return new THREE.ShaderMaterial(o);
  }
  function addMat(fs, uniforms, vs) {
    uniforms.uTime = uTime; uniforms.uPx = uPx;
    return new THREE.ShaderMaterial({ vertexShader: vs || VS, fragmentShader: fs, uniforms: uniforms, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide });
  }
  function getGlowTex() {
    if (glowTex) return glowTex;
    var c = document.createElement('canvas'); c.width = c.height = 128; var g = c.getContext('2d');
    var gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.12, 'rgba(255,255,255,0.75)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.22)');
    gr.addColorStop(0.6, 'rgba(255,255,255,0.05)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    glowTex = new THREE.CanvasTexture(c); return glowTex;
  }
  function glowSprite(col, size, gain) {
    var m = new THREE.SpriteMaterial({ map: getGlowTex(), color: new THREE.Color(col.x * gain, col.y * gain, col.z * gain), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    var s = new THREE.Sprite(m); s.scale.set(size, size, 1); return s;
  }
  function starMesh(R, col, dim) {
    return new THREE.Mesh(new THREE.SphereGeometry(R, 40, 28), mat(FS_STAR, { uCol: { value: col }, uDim: { value: dim == null ? 1 : dim } }));
  }
  function orbitPoints(n, seed, rMin, rMax, sizeMin, sizeMax, col, gain, infall, rate, flat) {
    var r = U.rng(seed), orb = new Float32Array(n * 4), misc = new Float32Array(n * 2), pos = new Float32Array(n * 3), fam = [];
    for (var f = 0; f < 4; f++) fam.push([(r() - 0.5) * (flat ? 0.25 : 2.6), r() * 6.283]);
    for (var i = 0; i < n; i++) {
      var F = fam[i % 4];
      orb[i * 4] = rMin + (rMax - rMin) * r(); orb[i * 4 + 1] = F[0] + (r() - 0.5) * 0.12; orb[i * 4 + 2] = F[1] + (r() - 0.5) * 0.1; orb[i * 4 + 3] = r() * 6.283;
      misc[i * 2] = sizeMin + (sizeMax - sizeMin) * r() * r(); misc[i * 2 + 1] = r();
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aOrb', new THREE.BufferAttribute(orb, 4)); g.setAttribute('aMisc', new THREE.BufferAttribute(misc, 2));
    var p = new THREE.Points(g, addMat(FS_PTS, { uCol: { value: col }, uGain: { value: gain }, uInfall: { value: infall || 0 }, uRate: { value: rate == null ? 0.25 : rate } }, VS_ORBP));
    p.frustumCulled = false; return p;
  }

  // ======================================================================== hem
  var HOMES = {
    gryningsvavarna: { kind: 'cloud' },
    pulsvaktarna: { kind: 'planet', ptype: 2, host: 'pulsar' },
    samlarna: { kind: 'planet', ptype: 0, host: 'star', star: [1.0, 0.6, 0.3] },
    skymningsfolket: { kind: 'planet', ptype: 3, host: 'none' },
    kvillrarna: { kind: 'planet', ptype: 1, host: 'giant' }
  };
  function homeCfg(sp) {
    if (HOMES[sp.id]) return HOMES[sp.id];
    if (sp.megastructure) return { kind: sp.megastructure };
    return { kind: 'planet', ptype: 0, host: 'star', star: [1, 0.85, 0.6] };
  }
  function homeRadius(cfg) { return cfg.kind === 'planet' ? 38 : 80; }

  function buildHome(rec) {
    var sp = rec.sp, cfg = rec.cfg, g = rec.detail, glow = hex(sp.craft.glow), col = hex(sp.craft.color), spin = rec.spin;
    var lite = HR.lowPower, seed = (U.hash(sp.id) % 1000) / 37;
    function shell(R, rows, hole, bandN, base, seam, inner, sd, ap) {
      var m = new THREE.Mesh(new THREE.SphereGeometry(R, 56, 36), mat(FS_SHELL, { uBase: { value: base }, uSeam: { value: seam }, uInner: { value: inner },
        uRows: { value: rows }, uHole: { value: hole }, uBand: { value: bandN }, uSeed: { value: sd }, uAp: { value: ap == null ? 2 : ap } }, { side: THREE.DoubleSide }));
      g.add(m); return m;
    }
    if (cfg.kind === 'dyson-swarm') {
      var sc1 = new THREE.Vector3(1.0, 0.84, 0.5);
      g.add(starMesh(26, sc1, 1));
      var n = lite ? 1300 : 2800, r = U.rng('swarm:' + sp.id), orb = new Float32Array(n * 4), misc = new Float32Array(n * 2), fam = [];
      for (var f = 0; f < 7; f++) fam.push([r() * 3.1416, r() * 6.283, 44 + r() * 30]);
      for (var i = 0; i < n; i++) {
        var belt = r() < 0.62, F = fam[i % 7];
        orb[i * 4] = belt ? F[2] + (r() - 0.5) * 5 : 42 + r() * 38;
        orb[i * 4 + 1] = belt ? F[0] + (r() - 0.5) * 0.14 : r() * 3.1416;
        orb[i * 4 + 2] = belt ? F[1] + (r() - 0.5) * 0.1 : r() * 6.283;
        orb[i * 4 + 3] = r() * 6.283; misc[i * 2] = (lite ? 3.4 : 2.5) + r() * 2.6; misc[i * 2 + 1] = r();
      }
      var ig = new THREE.InstancedBufferGeometry().copy(new THREE.CircleGeometry(0.5, 6)); ig.instanceCount = n;
      ig.setAttribute('aOrb', new THREE.InstancedBufferAttribute(orb, 4)); ig.setAttribute('aMisc', new THREE.InstancedBufferAttribute(misc, 2));
      var sm = new THREE.ShaderMaterial({ vertexShader: VS_SWARM, fragmentShader: FS_SWARM, side: THREE.DoubleSide,
        uniforms: { uTime: uTime, uStar: { value: sc1 }, uGlow: { value: glow }, uCenter: { value: rec.ent.position } } });
      var mesh = new THREE.Mesh(ig, sm); mesh.frustumCulled = false; g.add(mesh);
    } else if (cfg.kind === 'dyson-sphere') {
      var red = new THREE.Vector3(1.0, 0.36, 0.14);
      g.add(starMesh(22, red, 1));
      var sh = shell(58, 34, 0.17, 0, new THREE.Vector3(0.20, 0.17, 0.16), new THREE.Vector3(0.9, 0.34, 0.12), new THREE.Vector3(1.0, 0.45, 0.2), seed, 0.9);
      spin.push({ o: sh, ax: new THREE.Vector3(0.2, 1, 0.1).normalize(), w: 0.012 });
    } else if (cfg.kind === 'matrioshka-brain') {
      var rd = new THREE.Vector3(1.0, 0.3, 0.12);
      g.add(starMesh(15, rd, 1.1));
      var A = [[30, 12, 0.34, 3, 0.02], [48, 16, 0.3, 4, -0.014], [70, 22, 0.26, 5, 0.009]];
      for (var k = 0; k < 3; k++) {
        var hot = 1 - k * 0.38;
        var s3 = shell(A[k][0], A[k][1], A[k][2], A[k][3], new THREE.Vector3(0.15, 0.18, 0.22),
          new THREE.Vector3(glow.x * (0.4 + k * 0.3) + 1.0 * hot * 0.5, glow.y * (0.4 + k * 0.3) + 0.3 * hot * 0.5, glow.z * (0.4 + k * 0.3)),
          new THREE.Vector3(1.0 * hot + 0.1, 0.34 * hot + 0.25 * (1 - hot), 0.14 * hot + 0.4 * (1 - hot)), seed + k * 3.1);
        s3.rotation.set(k * 1.1, k * 0.7, k * 0.4);
        spin.push({ o: s3, ax: new THREE.Vector3(Math.sin(k * 2.1), 1, Math.cos(k * 1.3)).normalize(), w: A[k][4] });
      }
    } else if (cfg.kind === 'shkadov-thruster') {
      var wc = new THREE.Vector3(0.75, 0.82, 1.0);
      g.add(starMesh(28, wc, 1.1));
      var tilt = new THREE.Group(); tilt.rotation.set(0.5, 0, 1.1); g.add(tilt);
      var mirror = new THREE.Mesh(new THREE.SphereGeometry(70, 56, 24, 0, Math.PI * 2, 0, 1.12),
        mat(FS_HULL, { uGlow: { value: glow }, uStar: { value: wc }, uWin: { value: new THREE.Vector2(36, 12) }, uMirror: { value: 1 } }, { side: THREE.DoubleSide }));
      tilt.add(mirror);
      var beam = new THREE.Mesh(new THREE.CylinderGeometry(20, 64, 520, 40, 1, true), addMat(FS_BEAM, { uCol: { value: new THREE.Vector3(0.6, 0.7, 1.0) }, uPow: { value: 1.7 } }));
      beam.position.y = -260 - 18; tilt.add(beam);          // ljuset som slipper ut bort från spegeln = dragkraften
      // väven: stjärnor inlagda i ett mönster
      var nw = lite ? 1100 : 2600, rw = U.rng('weave'), pos = new Float32Array(nw * 3), size = new Float32Array(nw), sd = new Float32Array(nw);
      for (var w = 0; w < nw; w++) {
        var arm = w % 6, tt = rw(), rad = 110 + tt * 330, ang = arm * 1.0472 + tt * 4.2 + (rw() - 0.5) * 0.05;
        var wob = Math.sin(tt * 26 + arm * 2.094) * 16;
        pos[w * 3] = Math.cos(ang) * rad; pos[w * 3 + 1] = wob + (rw() - 0.5) * 3; pos[w * 3 + 2] = Math.sin(ang) * rad;
        size[w] = 1.5 + rw() * rw() * 5; sd[w] = rw();
      }
      var wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); wg.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); wg.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
      var weave = new THREE.Points(wg, addMat(FS_PTS, { uCol: { value: glow }, uGain: { value: 1.3 }, uTw: { value: 0.6 } }, VS_PTS)); weave.frustumCulled = false;
      weave.rotation.set(0.5, 0, 1.1); g.add(weave); spin.push({ o: weave, ax: AY, w: 0.01, local: true });
    } else if (cfg.kind === 'penrose-station') {
      var hole = new THREE.Mesh(new THREE.SphereGeometry(13, 32, 20), new THREE.MeshBasicMaterial({ color: 0x000000 })); g.add(hole);
      var tl = new THREE.Group(); tl.rotation.set(1.15, 0, 0.35); g.add(tl);
      var ergo = new THREE.Mesh(new THREE.RingGeometry(15, 62, 96, 1), addMat(FS_ERGO, { uCol: { value: glow }, uIn: { value: 15 }, uOut: { value: 62 } })); tl.add(ergo);
      var ring = new THREE.Mesh(new THREE.TorusGeometry(72, 2.6, 12, 120), mat(FS_HULL, { uGlow: { value: glow }, uStar: { value: glow }, uWin: { value: new THREE.Vector2(220, 8) }, uMirror: { value: 0 } }));
      tl.add(ring); spin.push({ o: ring, ax: new THREE.Vector3(0, 0, 1), w: 0.05, local: true });
      var st = orbitPoints(lite ? 600 : 1500, 'penrose', 66, 72, 1.2, 4.5, new THREE.Vector3(0.8, 0.92, 1.0), 1.5, 0.72, 0.5, true);
      st.rotation.x = Math.PI / 2; tl.add(st);
      if (HR.post && HR.post.addLens) rec.lens = HR.post.addLens({ position: rec.ent.position, radius: 14, shadow: true, strength: 1, enabled: false });
    } else if (cfg.kind === 'ringworld' || cfg.kind === 'alderson-disc') {
      var yc = new THREE.Vector3(1.0, 0.86, 0.6);
      g.add(starMesh(20, yc, 1));
      var rw2 = new THREE.Mesh(new THREE.CylinderGeometry(78, 78, 9, 160, 1, true),
        mat(FS_HULL, { uGlow: { value: glow }, uStar: { value: yc }, uWin: { value: new THREE.Vector2(300, 3) }, uMirror: { value: 2 } }, { side: THREE.BackSide }));
      var rwo = new THREE.Mesh(new THREE.CylinderGeometry(78.4, 78.4, 9, 160, 1, true),
        mat(FS_HULL, { uGlow: { value: glow }, uStar: { value: yc }, uWin: { value: new THREE.Vector2(300, 3) }, uMirror: { value: 0 } }));
      var rt = new THREE.Group(); rt.rotation.set(0.5, 0, 0.3); rt.add(rw2); rt.add(rwo); g.add(rt); spin.push({ o: rt, ax: AY, w: 0.03, local: true });
    } else if (cfg.kind === 'cloud') {
      var bc = new THREE.Vector3(0.6, 0.76, 1.0);
      g.add(starMesh(30, bc, 1.0));
      var nf = lite ? 2400 : 6000, rf = U.rng('field:' + sp.id), line = new Float32Array(nf * 4), mi = new Float32Array(nf * 2), p0 = new Float32Array(nf * 3), nl = 30;
      var lines = []; for (var li = 0; li < nl; li++) lines.push([52 + rf() * 95, rf() * 6.283, 0.012 + rf() * 0.03]);
      for (var j = 0; j < nf; j++) {
        var Ln = lines[j % nl];
        line[j * 4] = Ln[0] + (rf() - 0.5) * 1.6; line[j * 4 + 1] = Ln[1] + (rf() - 0.5) * 0.022; line[j * 4 + 2] = rf(); line[j * 4 + 3] = Ln[2];
        mi[j * 2] = 0.8 + rf() * rf() * 2.6; mi[j * 2 + 1] = rf();
      }
      var fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(p0, 3)); fg.setAttribute('aLine', new THREE.BufferAttribute(line, 4)); fg.setAttribute('aMisc', new THREE.BufferAttribute(mi, 2));
      var fp = new THREE.Points(fg, addMat(FS_PTS, { uCol: { value: new THREE.Vector3(1.0, 0.62, 0.3) }, uGain: { value: 1.25 }, uRs: { value: 31 } }, VS_FIELD));
      fp.frustumCulled = false; fp.rotation.set(0.4, 0, 0.3); g.add(fp); spin.push({ o: fp, ax: AY, w: 0.02, local: true });
    } else {
      buildPlanet(rec, g, glow, col, seed);
    }
  }
  function buildPlanet(rec, g, glow, col, seed) {
    var sp = rec.sp, cfg = rec.cfg, L = U.dir('host:' + sp.id), spin = rec.spin;
    var sun = cfg.host === 'none' ? new THREE.Vector3(0.05, 0.05, 0.07) : cfg.host === 'pulsar' ? new THREE.Vector3(0.7, 0.85, 1.2) : new THREE.Vector3(1.1, 1.0, 0.9);
    var R = cfg.host === 'giant' ? 22 : 30;
    var pm = mat(FS_PLANET, { uL: { value: L }, uSun: { value: sun }, uGlow: { value: glow }, uType: { value: cfg.ptype }, uCity: { value: U.clamp(sp.kardashev, 0.3, 1.6) }, uSeed: { value: seed } });
    var planet = new THREE.Mesh(new THREE.SphereGeometry(R, 56, 36), pm); planet.rotation.z = 0.3; g.add(planet);
    spin.push({ o: planet, ax: AY, w: 0.012, local: true });
    var nT = Math.round((HR.lowPower ? 50 : 110) * U.clamp(sp.kardashev, 0.35, 1.5));
    var traffic = orbitPoints(nT, 'traffic:' + sp.id, R * 1.25, R * 2.2, 1.0, 2.6, new THREE.Vector3(glow.x * 0.6 + 0.4, glow.y * 0.6 + 0.4, glow.z * 0.6 + 0.4), 1.3, 0, 0.22, false);
    g.add(traffic);
    if (cfg.host === 'star') {
      var scol = new THREE.Vector3(cfg.star[0], cfg.star[1], cfg.star[2]);
      var s = starMesh(24, scol, 1); s.position.copy(L).multiplyScalar(520); g.add(s);
      var gs = glowSprite(scol, 190, 0.8); gs.position.copy(s.position); g.add(gs);
    } else if (cfg.host === 'pulsar') {
      var pg = new THREE.Group(); pg.position.copy(L).multiplyScalar(430); g.add(pg);
      var bcol = new THREE.Vector3(0.6, 0.8, 1.0);
      pg.add(starMesh(4, bcol, 2.2)); var ps = glowSprite(bcol, 120, 1.0); pg.add(ps);
      var bg = new THREE.Group(); bg.rotation.z = 0.5; pg.add(bg);
      for (var i = 0; i < 2; i++) {
        var cone = new THREE.Mesh(new THREE.CylinderGeometry(2, 22, 330, 20, 1, true), addMat(FS_BEAM, { uCol: { value: new THREE.Vector3(0.5, 0.75, 1.0) }, uPow: { value: 1.3 } }));
        cone.position.y = i ? -167 : 167; if (!i) cone.rotation.z = Math.PI; bg.add(cone);
      }
      spin.push({ o: pg, ax: new THREE.Vector3(0.3, 0.2, 1).normalize(), w: 2.6, local: true });
    } else if (cfg.host === 'giant') {
      var gd = U.dir('giant:' + sp.id), gg = new THREE.Group(); gg.position.copy(gd).multiplyScalar(360); gg.rotation.set(0.35, 0, 0.25); g.add(gg);
      var giant = new THREE.Mesh(new THREE.SphereGeometry(105, 56, 36), mat(FS_GIANT, { uL: { value: L }, uA: { value: new THREE.Vector3(0.78, 0.62, 0.42) }, uB: { value: new THREE.Vector3(0.42, 0.3, 0.24) } }));
      gg.add(giant); spin.push({ o: giant, ax: AY, w: 0.02, local: true });
      var rings = new THREE.Mesh(new THREE.RingGeometry(135, 235, 120, 1), mat(FS_RINGS, { uCol: { value: new THREE.Vector3(0.85, 0.78, 0.66) }, uIn: { value: 135 }, uOut: { value: 235 }, uL: { value: L } },
        { transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      rings.rotation.x = Math.PI / 2; gg.add(rings);
    }
  }

  // ======================================================================== farkoster
  var SHAPES = { disc: 0, tictac: 1, triangle: 2, sphere: 3, ring: 4, shard: 5, swarm: 6 };
  function fixNormals(geo) {
    geo.computeVertexNormals(); geo.computeBoundingBox();
    var c = geo.boundingBox.getCenter(new THREE.Vector3()), p = geo.attributes.position, n = geo.attributes.normal, s = 0;
    for (var i = 0; i < p.count; i++) s += (p.getX(i) - c.x) * n.getX(i) + (p.getY(i) - c.y) * n.getY(i) + (p.getZ(i) - c.z) * n.getZ(i);
    if (s < 0) for (i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
    return geo;
  }
  function craftGeo(shape) {
    var pts = [], i, a;
    if (shape === 'disc') {
      [[0.001, 0.30], [0.16, 0.28], [0.30, 0.2], [0.4, 0.1], [0.92, 0.025], [1.0, -0.015], [0.72, -0.07], [0.36, -0.13], [0.2, -0.2], [0.001, -0.21]].forEach(function (p) { pts.push(new THREE.Vector2(p[0], p[1])); });
      return fixNormals(new THREE.LatheGeometry(pts, 36));
    }
    if (shape === 'tictac') {
      for (i = 0; i <= 8; i++) { a = i / 8 * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0.001, Math.sin(a) * 0.34), 1.0 - 0.34 + Math.cos(a) * 0.34)); }
      for (i = 0; i <= 8; i++) { a = i / 8 * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0.001, Math.cos(a) * 0.34), -1.0 + 0.34 - Math.sin(a) * 0.34)); }
      var g = new THREE.LatheGeometry(pts, 24); g.rotateZ(Math.PI / 2); return fixNormals(g);
    }
    if (shape === 'triangle') { var t = new THREE.CylinderGeometry(0.97, 1.04, 0.1, 3, 1); return t; }
    if (shape === 'sphere') return new THREE.SphereGeometry(1, 28, 20);
    if (shape === 'ring') return new THREE.TorusGeometry(0.82, 0.2, 14, 44).rotateX(Math.PI / 2);
    if (shape === 'shard') { var o = new THREE.OctahedronGeometry(1, 0); o.scale(0.42, 1.5, 0.42); o.computeVertexNormals(); return o; }
    return new THREE.TetrahedronGeometry(0.26, 0);
  }
  function buildCrafts(rec) {
    var sp = rec.sp, cr = sp.craft, n = 2 + U.hash('n:' + sp.id) % 4, swarm = cr.shape === 'swarm', sub = swarm ? (HR.lowPower ? 14 : 22) : 1;
    if (swarm) n = 3;
    var glow = hex(cr.glow);
    var m = mat(FS_CRAFT, { uCol: { value: hex(cr.color) }, uGlow: { value: glow }, uL: { value: new THREE.Vector3(0.5, 0.6, 0.62).normalize() }, uShape: { value: SHAPES[cr.shape] == null ? 3 : SHAPES[cr.shape] } },
      { side: THREE.DoubleSide });
    var im = new THREE.InstancedMesh(craftGeo(cr.shape), m, n * sub); im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    var gp = new Float32Array(n * 3), gsz = new Float32Array(n), gsd = new Float32Array(n);
    var gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(gp, 3).setUsage(THREE.DynamicDrawUsage));
    gg.setAttribute('aSize', new THREE.BufferAttribute(gsz, 1).setUsage(THREE.DynamicDrawUsage)); gg.setAttribute('aSeed', new THREE.BufferAttribute(gsd, 1));
    var pts = new THREE.Points(gg, addMat(FS_PTS, { uCol: { value: glow }, uGain: { value: 0.2 }, uTw: { value: 0.25 } }, VS_PTS)); pts.frustumCulled = false;
    rec.craftGroup.add(im); rec.craftGroup.add(pts);
    var size = cr.size * CRAFT_SCALE, R = rec.R, list = [];
    for (var i = 0; i < n; i++) {
      var r = U.rng('craft:' + sp.id + ':' + i), d = U.dir('cd:' + sp.id + ':' + i), u = new THREE.Vector3(d.z, 0, -d.x).normalize(), w = new THREE.Vector3().crossVectors(d, u).normalize();
      var c = { i: i, rng: r, off: d.clone().multiplyScalar(R * (1.7 + r() * 1.0)), u: u, w: w, orbR: R * (1.5 + r() * 1.3), orbW: (0.25 + r() * 0.35) * (r() < 0.5 ? -1 : 1),
        a: r() * 6.283, b: r() * 6.283, timer: r() * 2, cool: 0, flash: 0, side: i % 2 ? 1 : -1, spin: r() * 6.283,
        pos: new THREE.Vector3(), tgt: new THREE.Vector3(), vel: new THREE.Vector3(), lam: 2 };
      c.pos.copy(rec.ent.position).add(c.off); c.tgt.copy(c.pos); gsd[i] = r(); list.push(c);
    }
    rec.crafts = list; rec.im = im; rec.glowPts = pts; rec.sub = sub; rec.craftSize = size;
    rec.buzz = { t: -1, cd: 6 + Math.random() * 6, from: new THREE.Vector3(), to: new THREE.Vector3(), hit: false };
  }
  function randAround(c, home, rMin, rMax, out) {
    var z = c.rng() * 2 - 1, a = c.rng() * 6.283, s = Math.sqrt(1 - z * z), R = rMin + (rMax - rMin) * c.rng();
    return out.set(home.x + s * Math.cos(a) * R, home.y + z * 0.6 * R, home.z + s * Math.sin(a) * R);
  }
  function updateCrafts(rec, dt, t) {
    var sp = rec.sp, list = rec.crafts, home = rec.ent.position, motion = sp.craft.motion, R = rec.R, st = status(sp.id), contacted = st === 'contacted';
    var hostile = sp.temperament === 'hostile' && !contacted && !gifts.shield, shy = sp.temperament === 'shy' && !contacted;
    var nearPlayer = rec.ent.active && rec.ent.dist < 1700, i, c;
    vR.set(1, 0, 0).applyQuaternion(P.quaternion); vUp.set(0, 1, 0).applyQuaternion(P.quaternion);
    var hf = Math.atan(Math.tan(HR.camera.fov * Math.PI / 360) * HR.camera.aspect);
    // fientliga: en farkost stryker förbi spelaren och stör mottagaren
    var bz = rec.buzz;
    if (hostile && nearPlayer && HR.state.started && !HR.state.modal) {
      if (bz.t < 0) { bz.cd -= dt; if (bz.cd <= 0) { bz.t = 0; bz.hit = false; bz.from.copy(P.position).addScaledVector(P.forward, -420).addScaledVector(vR, 60 * list[0].side).addScaledVector(vUp, 30);
        bz.to.copy(P.position).addScaledVector(P.forward, 620).addScaledVector(vR, -14 * list[0].side).addScaledVector(vUp, 5); list[0].pos.copy(bz.from); } }
    } else if (bz.t < 0) bz.cd = Math.max(bz.cd, 4);
    if (bz.t >= 0) {
      bz.t += dt / 1.15;
      if (!bz.hit && bz.t > 0.4) {
        bz.hit = true; HR.post.params.shake = Math.max(HR.post.params.shake, 2.4);
        HR.bus.emit('jam', { seconds: 3, by: rec.ent });
        HR.say('En okänd farkost strök förbi och störde mottagaren i tre sekunder. Någon här vill inte bli avlyssnad.', { tone: 'warn', key: 'aliens:buzz:' + sp.id, cooldown: 90 });
      }
      if (bz.t >= 1) { bz.t = -1; bz.cd = 14 + Math.random() * 10; }
    }
    for (i = 0; i < list.length; i++) {
      c = list[i]; c.flash = Math.max(0, c.flash - dt * 2.5); if (c.cool > 0) c.cool -= dt;
      var mode = motion;
      if (rec.gatherT > 0) mode = 'gather'; else if (rec.escortT > 0 && i === 0) mode = 'escort';
      else if (bz.t >= 0 && i === 0) mode = 'buzz';
      else if (motion === 'stalk' && (!nearPlayer || i > 1 || c.cool > 0)) mode = 'hover';
      if (mode === 'gather') {
        c.tgt.copy(P.position).addScaledVector(P.forward, 42 + rec.craftSize * 3.5).addScaledVector(vR, (i - (list.length - 1) / 2) * (9 + rec.craftSize * 2.2)).addScaledVector(vUp, 8 + rec.craftSize * 1.2 + Math.sin(t * 1.3 + c.a) * 2 + Math.cos(i * 2.2) * 3);
        c.lam = 2.2;
      } else if (mode === 'escort') {
        c.tgt.copy(P.position).addScaledVector(P.forward, 40 + rec.craftSize * 3).addScaledVector(vR, 15 + rec.craftSize * 1.5).addScaledVector(vUp, -7 + Math.sin(t * 0.9) * 2); c.lam = 3.2;
      } else if (mode === 'buzz') {
        c.pos.lerpVectors(bz.from, bz.to, bz.t); c.tgt.copy(c.pos); c.lam = 30;
      } else if (mode === 'stalk') {
        // håller sig precis utanför synfältets kant, snett framför spelaren
        var th = hf + 0.34, D = 170 + rec.craftSize * 3;
        c.tgt.copy(P.position).addScaledVector(P.forward, Math.cos(th) * D).addScaledVector(vR, Math.sin(th) * D * c.side).addScaledVector(vUp, Math.sin(t * 0.5 + c.a) * 12); c.lam = 1.5;
      } else if (mode === 'orbit') {
        var ang = c.a + t * c.orbW; c.tgt.copy(home).addScaledVector(c.u, Math.cos(ang) * c.orbR).addScaledVector(c.w, Math.sin(ang) * c.orbR); c.lam = 4;
      } else if (mode === 'zigzag') {
        c.timer -= dt; if (c.timer <= 0) { randAround(c, home, R * 1.4, R * 3.4, c.tgt); c.timer = 0.3 + c.rng() * 0.9; } c.lam = 11;
      } else if (mode === 'blink') {
        c.timer -= dt; if (c.timer <= 0) { randAround(c, home, R * 1.4, R * 3.2, c.tgt); c.pos.copy(c.tgt); c.flash = 1; c.timer = 1.4 + c.rng() * 2.8; } c.lam = 2;
      } else {
        c.tgt.copy(home).add(c.off); c.tgt.y += Math.sin(t * 0.6 + c.a) * 4; c.tgt.x += Math.sin(t * 0.23 + c.b) * 6; c.lam = 1.4;
      }
      // skygga: blinkar bort när spelaren kommer nära eller tittar rakt på dem
      if (shy && c.cool <= 0 && mode !== 'gather') {
        v1.copy(c.pos).sub(P.position); var dp = v1.length() || 1, facing = v1.dot(P.forward) / dp;
        if (dp < 230 || (facing > Math.cos(hf * 0.8) && dp < 520)) {
          randAround(c, home, R * 3, R * 7, c.tgt); c.pos.copy(c.tgt); c.flash = 1; c.cool = 5 + c.rng() * 4; c.off.copy(c.tgt).sub(home);
          HR.say('Farkosten blinkade bort när du kom nära. De är skygga – lyssna i stället för att jaga.', { key: 'aliens:shy:' + sp.id, cooldown: 120 });
        }
      }
      v1.copy(c.pos);
      var k = 1 - Math.exp(-c.lam * dt); c.pos.lerp(c.tgt, k);
      v1.sub(c.pos).multiplyScalar(-1 / Math.max(dt, 0.001)); c.vel.lerp(v1, 1 - Math.exp(-5 * dt));
      // orientering: luta i färdriktningen, snurra
      c.spin += dt * (sp.craft.shape === 'disc' ? 1.6 : sp.craft.shape === 'ring' ? 2.4 : sp.craft.shape === 'shard' ? 0.5 : 0.0);
      v2.copy(c.vel).multiplyScalar(0.0035); if (v2.lengthSq() > 0.49) v2.setLength(0.7); v2.y += 1; v2.normalize();
      q1.setFromUnitVectors(AY, v2);
      var yaw = c.spin;
      if ((sp.craft.shape === 'triangle' || sp.craft.shape === 'tictac') && c.vel.lengthSq() > 9) yaw = Math.atan2(c.vel.x, c.vel.z) + (sp.craft.shape === 'tictac' ? Math.PI / 2 : 0);
      else if (sp.craft.shape === 'triangle' || sp.craft.shape === 'tictac') yaw = c.a;
      q2.setFromAxisAngle(AY, yaw); q1.multiply(q2);
      var s = rec.craftSize * (1 + c.flash * 0.8);
      if (rec.sub === 1) {
        sc.set(s, s, s); v2.copy(c.pos).sub(home); m4.compose(v2, q1, sc); rec.im.setMatrixAt(i, m4);
      } else {
        for (var j = 0; j < rec.sub; j++) {
          var ph = j * 2.399 + c.a, rr = s * (0.5 + 0.5 * Math.sin(j * 1.7 + t * 0.7)), yy = Math.cos(j * 0.9 + t * 1.1 + c.b) * s * 0.55, an = ph + t * (0.9 + (j % 5) * 0.22);
          v2.set(c.pos.x - home.x + Math.cos(an) * rr, c.pos.y - home.y + yy, c.pos.z - home.z + Math.sin(an) * rr);
          q2.setFromAxisAngle(AY, an * 2.0); sc.set(s, s, s); m4.compose(v2, q2, sc); rec.im.setMatrixAt(i * rec.sub + j, m4);
        }
      }
      var gp = rec.glowPts.geometry.attributes;
      gp.position.setXYZ(i, c.pos.x - home.x, c.pos.y - home.y, c.pos.z - home.z); gp.aSize.setX(i, s * (2.6 + c.flash * 9));
    }
    rec.im.instanceMatrix.needsUpdate = true; rec.glowPts.geometry.attributes.position.needsUpdate = true; rec.glowPts.geometry.attributes.aSize.needsUpdate = true;
    if (rec.gatherT > 0) { rec.gatherT -= dt; if (rec.gatherT <= 0 && contacted) { rec.escortT = 70; HR.say('En av deras farkoster följer med dig en stund.', { key: 'aliens:escort:' + sp.id }); } }
    else if (rec.escortT > 0) rec.escortT -= dt;
  }

  // ======================================================================== status, gåvor, ledtrådar
  function status(id) { return saved.st[id] || 'unknown'; }
  function contactedCount() { var n = 0; for (var k in saved.st) if (saved.st[k] === 'contacted') n++; return n; }
  function hasGift(kind) { return !!(gifts[kind] && gifts[kind].length); }
  function epochName(logT) { var e = HR.epochAt ? HR.epochAt(logT) : null; return e ? e.name : U.fmtTime(logT); }
  function hintFor(logT) {
    if (logT == null) logT = HR.state.logT;
    var open = recs.filter(function (r) { return status(r.sp.id) !== 'contacted'; });
    if (!open.length) return 'Alla civilisationer är kontaktade. Ingen okänd sänder längre.';
    var here = open.filter(function (r) { return logT >= r.sp.existsLogT[0] && logT <= r.sp.existsLogT[1]; });
    if (here.length) {
      here.sort(function (a, b) { return (a.sp.hyperOnly ? 1 : 0) - (b.sp.hyperOnly ? 1 : 0) || a.ent.dist - b.ent.dist; });
      var r = here[0];
      return 'I den här tiden sänder någon ' + band(r.sp.freq) + '.' + (r.sp.hyperOnly ? ' Källan syns bara i hyperrealm.' : ' Vrid mottagaren dit och sök av himlen.');
    }
    var best = null, bd = Infinity;
    open.forEach(function (r) { var d = logT < r.sp.existsLogT[0] ? r.sp.existsLogT[0] - logT : logT - r.sp.existsLogT[1]; if (d < bd) { bd = d; best = r; } });
    var fwd = logT < best.sp.existsLogT[0], target = fwd ? best.sp.existsLogT[0] + 0.02 : best.sp.existsLogT[1] - 0.02;
    return 'Ingen okänd sänder i den här tiden. Res ' + (fwd ? 'framåt' : 'bakåt') + ' till ' + epochName(target) + ' och lyssna ' + band(best.sp.freq) + '.' + (best.sp.hyperOnly ? ' Källan syns bara i hyperrealm.' : '');
  }
  function targetLogT(sp) { var now = TL ? TL.nowLogT : 10.14; return (now >= sp.existsLogT[0] && now <= sp.existsLogT[1]) ? now : (sp.existsLogT[0] + sp.existsLogT[1]) / 2; }

  function applyGift(rec, restored) {
    var sp = rec.sp, g = sp.gift; if (!g) return;
    if (!restored) { gifts[g.kind] = gifts[g.kind] || []; if (gifts[g.kind].indexOf(sp.id) < 0) gifts[g.kind].push(sp.id); HR.save.set('gifts', gifts); }
    if (g.kind === 'speed') P.speedMul *= 1.25;
    else if (g.kind === 'lore') {
      var cand = recs.filter(function (r) { return status(r.sp.id) === 'unknown'; }).sort(function (a, b) { return a.ent.position.distanceTo(rec.ent.position) - b.ent.position.distanceTo(rec.ent.position); });
      cand.slice(0, 3).forEach(function (r) { r.ent.marker = true; r.ent.name = 'Okänd källa (Samlarnas karta)'; r.mapped = true; });
    }
    HR.bus.emit('gift', { kind: g.kind, species: sp, restored: !!restored });
  }

  // ======================================================================== avkodaren
  var css = [
    '.aliens-head{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px}',
    '.aliens-head .mono{font-size:12.5px;color:var(--dim)}',
    '.aliens-steps{margin-left:auto;display:flex;gap:5px}.aliens-steps i{width:22px;height:5px;border-radius:3px;background:var(--line);display:block}',
    '.aliens-steps i.on{background:var(--signal)}.aliens-steps i.ok{background:var(--ok)}',
    '.aliens-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:12px}',
    '@media (min-width:700px){.aliens-grid{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start}}',
    '.aliens-screen{background:#05080f;border:1px solid var(--line);border-radius:10px;padding:8px;min-width:0}',
    '.aliens-cv{display:block;width:100%;border-radius:6px}',
    '.aliens-w{display:flex;align-items:center;gap:8px;margin-top:8px}',
    '.aliens-w .btn{min-width:44px;padding:0 8px;font-size:18px}.aliens-w .lbl{flex:1;text-align:center;font:600 13px/1.2 var(--f-mono);color:var(--cold);min-width:0}',
    '.aliens-w input{flex:1 1 60px;min-width:0;height:40px}',
    '.aliens-q h3{margin:0 0 6px;font:700 16px/1.25 var(--f-display);letter-spacing:.04em;color:var(--text)}',
    '.aliens-q p{margin:0 0 10px;font-size:14.5px;line-height:1.45;overflow-wrap:anywhere}',
    '.aliens-opts{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px}',
    '.aliens-opt{min-height:48px;font:600 15px/1.25 var(--f-body);letter-spacing:0;text-align:center;white-space:normal;overflow-wrap:anywhere;padding:9px 10px}',
    '.aliens-opt.wrong{border-color:var(--warn);color:var(--warn);opacity:.55;text-decoration:line-through}',
    '.aliens-opt.right{border-color:var(--ok);background:rgba(143,227,162,.16);color:#fff;opacity:1}',
    '.aliens-note{margin-top:10px;padding:9px 11px;border-radius:8px;border:1px solid var(--line);font-size:13.5px;line-height:1.45;overflow-wrap:anywhere}',
    '.aliens-note.hint{border-color:rgba(255,107,94,.5);color:#ffd0ca}.aliens-note.ok{border-color:rgba(143,227,162,.5)}',
    '.aliens-note b{color:var(--ok);font-family:var(--f-display);letter-spacing:.05em}',
    '.aliens-foot{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:12px}',
    '.aliens-eyebrow{font:600 11px/1 var(--f-mono);letter-spacing:.22em;text-transform:uppercase;color:var(--hyper);margin:0 0 6px}',
    '.aliens-name{margin:0 0 8px;font:700 clamp(24px,7vw,36px)/1.05 var(--f-display);letter-spacing:.04em;color:var(--text);overflow-wrap:anywhere}',
    '.aliens-quote{margin:12px 0;padding:12px 14px;border-left:3px solid var(--hyper);background:rgba(197,139,255,.08);border-radius:0 10px 10px 0;font-size:16px;line-height:1.45;overflow-wrap:anywhere}',
    '.aliens-facts{display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px 12px;font-size:13.5px;line-height:1.45;margin:10px 0}',
    '.aliens-facts dt{font:600 11px/1.6 var(--f-mono);letter-spacing:.08em;text-transform:uppercase;color:var(--dim)}.aliens-facts dd{margin:0;overflow-wrap:anywhere}',
    '.aliens-gift{padding:10px 12px;border:1px solid rgba(255,179,71,.5);border-radius:10px;background:rgba(255,179,71,.08);font-size:14px;line-height:1.4}',
    '.aliens-gift b{display:block;font:700 11px/1 var(--f-display);letter-spacing:.14em;color:var(--signal);margin-bottom:5px}',
    '.aliens-drake .f{font:600 15px/1.3 var(--f-mono);color:var(--cold);margin:0 0 4px;overflow-wrap:anywhere}',
    '.aliens-n{margin:10px 0;padding:10px 12px;border-radius:10px;border:1px solid rgba(127,214,255,.45);background:rgba(127,214,255,.07)}',
    '.aliens-n .v{font:700 26px/1.1 var(--f-mono);color:var(--cold);font-variant-numeric:tabular-nums}.aliens-n .t{font-size:13.5px;margin-top:4px}',
    '.aliens-prm{padding:8px 0;border-top:1px solid var(--line)}',
    '.aliens-prm .top{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}.aliens-prm .sym{font:700 14px/1 var(--f-mono);color:var(--signal);min-width:24px}',
    '.aliens-prm .nm{font-weight:600;font-size:14px}.aliens-prm .val{margin-left:auto;font:600 13.5px/1 var(--f-mono);color:var(--text)}',
    '.aliens-prm input{height:40px;display:block}.aliens-prm .d{font-size:12.5px;color:var(--dim);line-height:1.4}',
    '.aliens-pulse{position:absolute;inset:0;pointer-events:none;opacity:0;animation:aliens-pulse 2.6s ease-out forwards}',
    '@keyframes aliens-pulse{0%{opacity:0;transform:scale(.4)}12%{opacity:.85}100%{opacity:0;transform:scale(1.6)}}',
    '@media (prefers-reduced-motion:reduce){.aliens-pulse{animation-duration:.01s}}'
  ].join('\n');

  function tierOf(sp) { return sp.kardashev <= 1.2 ? 1 : sp.kardashev <= 2.2 ? 2 : 3; }
  function pickPuzzles(sp) {
    var all = (MSG && MSG.puzzles) || [], tier = tierOf(sp), r = U.rng('pz:' + sp.id + ':' + saved.solved.length), out = [];
    function shuffled(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
    var fresh = function (p) { return saved.solved.indexOf(p.id) < 0; };
    var pools = [all.filter(function (p) { return p.tier === tier && fresh(p); }), all.filter(function (p) { return p.tier !== tier && fresh(p); }).sort(function (a, b) { return Math.abs(a.tier - tier) - Math.abs(b.tier - tier); }), all];
    var first = shuffled(pools[0]);
    var bm = first.filter(function (p) { return p.type === 'bitmap'; })[0];        // en bild om det finns någon kvar: bästa aha-ögonblicket
    var other = first.filter(function (p) { return p.type !== 'bitmap'; })[0];
    if (other) out.push(other); if (bm) out.push(bm);
    for (var k = 0; k < pools.length && out.length < 2; k++) { var pl = k === 0 ? first : pools[k]; for (var i = 0; i < pl.length && out.length < 2; i++) if (out.indexOf(pl[i]) < 0) out.push(pl[i]); }
    return out.slice(0, 2);
  }
  function hintOf(pz, d) {
    if (pz.type === 'bitmap') {
      if (d.width !== pz.width) return 'Bilden är inte rätt ihopsatt än. ' + pz.bits.length + ' = ' + Math.min(pz.width, pz.height) + ' × ' + Math.max(pz.width, pz.height) + ' – prova den andra bredden.';
      return 'Bredden stämmer. Titta på konturen en gång till: vad liknar den?';
    }
    if (pz.seq && pz.options.every(function (o) { return /^\d+$/.test(o); })) {
      var s = pz.seq, diffs = [], ratio = s[1] / s[0], geo = true, i;
      for (i = 1; i < s.length; i++) { diffs.push(s[i] - s[i - 1]); if (s[i] / s[i - 1] !== ratio) geo = false; }
      if (/prim/.test(pz.id) && !/semi/.test(pz.id)) return 'Vilka tal går bara att dela med 1 och med sig själva?';
      if (/semi/.test(pz.id)) return 'Dela upp varje tal i primtal. Nästa tal ska ha exakt två primfaktorer.';
      if (geo && ratio !== 1) return 'Jämför varje tal med det förra: det är alltid ' + sv(ratio) + ' gånger större.';
      return 'Titta på stegen mellan talen: ' + diffs.map(function (x) { return (x >= 0 ? '+' : '') + x; }).join(', ') + ' … Hur fortsätter stegen?';
    }
    if (pz.seq) return 'Fråga inte efter nästa tal. Vad i naturen räknas med just de här talen?';
    return 'Inte rätt. Det alternativet är struket – läs frågan en gång till och prova igen.';
  }
  function fitCanvas(d, cssH) {
    var cv = d.canvas, w = cv.clientWidth || 300, dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.style.height = cssH + 'px'; cv.width = Math.round(w * dpr); cv.height = Math.round(cssH * dpr);
    d.cw = w; d.ch = cssH; d.dpr = dpr; d.ctx = cv.getContext('2d'); d.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function screenH() { return Math.max(120, Math.min(250, Math.round(window.innerHeight * 0.3))); }

  function drawPulses(d, pz, t) {
    var g = d.ctx, W = d.cw, H = d.ch, seq = pz.seq, total = 0, i, j;
    for (i = 0; i < seq.length; i++) total += seq[i] + 1.6;
    total += 3.2;
    var u = (W - 16) / total, x = 8, base = H * 0.62, amp = H * 0.36, sweep = ((t - d.t0) * 0.28) % 1.35, sx = 8 + Math.min(sweep, 1) * (W - 16);
    g.clearRect(0, 0, W, H);
    g.strokeStyle = 'rgba(160,190,230,.12)'; g.lineWidth = 1; g.beginPath();
    for (i = 1; i < 6; i++) { g.moveTo(0, H * i / 6); g.lineTo(W, H * i / 6); } g.stroke();
    g.lineWidth = 2; g.strokeStyle = '#ffb347'; g.shadowColor = '#ffb347'; g.shadowBlur = 8; g.beginPath(); g.moveTo(0, base);
    var labels = [];
    for (i = 0; i < seq.length; i++) {
      var x0 = x;
      for (j = 0; j < seq[i]; j++) { var a = x + j * u, b = a + u * 0.55; if (a > sx) break; g.lineTo(a, base); g.lineTo(a, base - amp); g.lineTo(Math.min(b, sx), base - amp); if (b <= sx) g.lineTo(b, base); }
      x += seq[i] * u; if (x0 + seq[i] * u * 0.5 < sx) labels.push([x0 + (seq[i] * u - u * 0.45) / 2, seq[i]]);
      x += u * 1.6;
    }
    g.lineTo(Math.min(sx, x), base); g.stroke(); g.shadowBlur = 0;
    g.fillStyle = '#8f97a8'; g.font = '600 12px ' + 'ui-monospace, Menlo, Consolas, monospace'; g.textAlign = 'center';
    for (i = 0; i < labels.length; i++) g.fillText(labels[i][1], labels[i][0], base + 17);
    var qx = x, qw = u * 2.6; g.strokeStyle = 'rgba(127,214,255,.8)'; g.setLineDash([4, 4]); g.lineWidth = 1.5; g.strokeRect(qx, base - amp, Math.min(qw, W - qx - 4), amp); g.setLineDash([]);
    g.fillStyle = '#7fd6ff'; g.font = '700 18px ui-monospace, Menlo, Consolas, monospace'; g.fillText('?', qx + Math.min(qw, W - qx - 4) / 2, base - amp / 2 + 6);
    if (sweep < 1) { g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(sx, 4, 1.5, H - 8); }
  }
  function drawSequence(d, pz, t) {
    var g = d.ctx, W = d.cw, H = d.ch, seq = pz.seq, n = seq.length + 1, gap = 6, tw = Math.min(64, (W - 12 - gap * (n - 1)) / n), th = Math.min(tw * 1.1, H * 0.42), x0 = (W - (tw * n + gap * (n - 1))) / 2, y0 = H * 0.5;
    var shown = Math.min(n, (t - d.t0) * 3.2), i;
    g.clearRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,179,71,.75)'; g.lineWidth = 1.5; g.beginPath();
    for (i = 0; i <= W; i += 2) { var k = i / W * n, idx = Math.min(seq.length - 1, Math.floor(k)), fr = k < seq.length ? 6 + (seq[idx] % 7) * 2.2 : 3; var y = H * 0.24 + Math.sin(i * 0.05 * fr + t * 5) * H * 0.12 * (k < shown ? 1 : 0.15); if (i === 0) g.moveTo(i, y); else g.lineTo(i, y); }
    g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (i = 0; i < n; i++) {
      if (i > shown) break;
      var x = x0 + i * (tw + gap), last = i === n - 1;
      g.fillStyle = last ? 'rgba(127,214,255,.10)' : 'rgba(255,179,71,.10)'; g.strokeStyle = last ? '#7fd6ff' : 'rgba(255,179,71,.7)'; g.lineWidth = 1.5;
      if (last) g.setLineDash([4, 4]); g.fillRect(x, y0, tw, th); g.strokeRect(x, y0, tw, th); g.setLineDash([]);
      g.fillStyle = last ? '#7fd6ff' : '#e9e6dc'; g.font = '700 ' + Math.max(12, Math.min(24, tw * 0.48)) + 'px ui-monospace, Menlo, Consolas, monospace';
      g.fillText(last ? '?' : String(seq[i]), x + tw / 2, y0 + th / 2 + 1);
    }
    g.textBaseline = 'alphabetic';
  }
  function drawSpectrum(d, rec, t) {
    var g = d.ctx, W = d.cw, H = d.ch, i; g.clearRect(0, 0, W, H);
    g.strokeStyle = 'rgba(127,214,255,.55)'; g.lineWidth = 1.2; g.beginPath();
    for (i = 0; i <= W; i += 3) { var n = (Math.sin(i * 12.9898 + Math.floor(t * 9) * 78.233) * 43758.5453) % 1; n = Math.abs(n); var y = H * 0.8 - n * H * 0.14; if (i === 0) g.moveTo(i, y); else g.lineTo(i, y); }
    g.stroke();
    var cx = W * 0.5, pk = H * (0.6 + 0.04 * Math.sin(t * RATE[rec.sp.modulation] * 2 || t));
    g.strokeStyle = '#ffb347'; g.shadowColor = '#ffb347'; g.shadowBlur = 10; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, H * 0.8); g.lineTo(cx, H * 0.8 - pk); g.stroke(); g.shadowBlur = 0;
    g.fillStyle = '#ffb347'; g.font = '600 12px ui-monospace, Menlo, Consolas, monospace'; g.textAlign = 'center';
    g.fillText(U.fmtFreq(rec.sp.freq), cx, H * 0.8 - pk - 8 < 14 ? 14 : H * 0.8 - pk - 8);
    g.fillStyle = '#8f97a8'; g.fillText('bandbredd ' + sv(rec.sp.bandwidthHz, 0) + ' Hz · konstgjord', cx, H - 6);
  }
  function drawBitmap(d, pz) {
    var g = d.ctx, W = d.cw, H = d.ch, n = pz.bits.length, cols = d.width, rows = Math.ceil(n / cols), i;
    g.clearRect(0, 0, W, H);
    if (rows === 1) {
      var cwd = W / n, y = H / 2 - 16;
      for (i = 0; i < n; i++) { g.fillStyle = pz.bits.charAt(i) === '1' ? '#ffb347' : 'rgba(160,190,230,.10)'; g.fillRect(i * cwd, y, Math.max(cwd - 0.35, 0.6), 32); }
      return;
    }
    var cell = Math.max(2, Math.floor(Math.min((W - 4) / cols, (H - 4) / rows))), ox = Math.round((W - cell * cols) / 2), oy = Math.round((H - cell * rows) / 2), pad = cell > 6 ? 1 : 0.5;
    for (i = 0; i < n; i++) {
      var cx = i % cols, cy = Math.floor(i / cols), on = pz.bits.charAt(i) === '1';
      g.fillStyle = on ? '#ffb347' : 'rgba(160,190,230,.07)'; g.fillRect(ox + cx * cell + pad, oy + cy * cell + pad, cell - pad * 2, cell - pad * 2);
    }
  }

  function header(d) {
    var steps = el('div', { class: 'aliens-steps', help: 'Visar hur många av signalens två meddelanden du har avkodat.' });
    for (var i = 0; i < d.list.length; i++) steps.appendChild(el('i', { class: i < d.idx ? 'ok' : i === d.idx ? 'on' : '' }));
    return el('div', { class: 'aliens-head' }, [el('span', { class: 'tag fiction', text: 'Fiktion' }), el('span', { class: 'mono', text: U.fmtFreq(d.rec.sp.freq) + ' · ' + sv(d.rec.sp.bandwidthHz, 0) + ' Hz bred' }), steps]);
  }
  function renderPuzzle() {
    var d = dec; if (!d) return; var body = d.body, pz = d.list[d.idx], solved = false; body.innerHTML = ''; d.draw = null; d.pz = pz; d.wrongNow = 0;
    body.appendChild(header(d));
    var cv = el('canvas', { class: 'aliens-cv', help: 'Signalen som mottagaren fångar, ritad som den kommer in.' }); d.canvas = cv;
    var screen = el('div', { class: 'aliens-screen' }, [cv]);
    var q = el('div', { class: 'aliens-q' }, [el('h3', { text: 'Meddelande ' + (d.idx + 1) + ' av ' + d.list.length + ' · ' + pz.title }), el('p', { text: pz.prompt })]);
    var opts = el('div', { class: 'aliens-opts' }), note = el('div', { class: 'aliens-note hide' }), foot = el('div', { class: 'aliens-foot' });
    q.appendChild(opts); q.appendChild(note); q.appendChild(foot);
    body.appendChild(el('div', { class: 'aliens-grid' }, [screen, q]));
    if (pz.type === 'bitmap') {
      var n = pz.bits.length, ws = [], i; for (i = 2; i <= n; i++) if (n % i === 0) ws.push(i);
      ws.sort(function (a, b) { return b - a; });      // börja med hela bitströmmen på en rad, sedan de två rutnäten
      var pos = 0; d.width = ws[0];
      var lbl = el('div', { class: 'lbl', help: 'Vald bredd på rutnätet och hur många rader det ger.' });
      var range = el('input', { type: 'range', min: 0, max: ws.length - 1, step: 1, value: 0, 'aria-label': 'Rutnätets bredd', help: 'Dra för att vika bitströmmen i olika bredder. Bara rätt bredd ger en bild.' });
      var setW = function (p) { pos = U.clamp(p, 0, ws.length - 1); d.width = ws[pos]; range.value = pos; lbl.textContent = d.width === n ? n + ' bitar på en rad' : 'Bredd ' + d.width + ' · ' + (n / d.width) + ' rader'; drawBitmap(d, pz); };
      range.addEventListener('input', function () { setW(+range.value); });
      var bL = el('button', { class: 'btn', type: 'button', text: '◀', 'aria-label': 'Föregående bredd', help: 'Byter till föregående rutnätsbredd.', onclick: function () { setW(pos - 1); } });
      var bR = el('button', { class: 'btn', type: 'button', text: '▶', 'aria-label': 'Nästa bredd', help: 'Byter till nästa rutnätsbredd.', onclick: function () { setW(pos + 1); } });
      screen.appendChild(el('div', { class: 'aliens-w' }, [bL, range, bR])); screen.appendChild(lbl); lbl.style.marginTop = '6px'; lbl.className = 'lbl mono dim'; lbl.style.textAlign = 'center'; lbl.style.fontSize = '13px';
      d.refit = function () { fitCanvas(d, screenH()); setW(pos); };
    } else {
      d.t0 = uTime.value;
      var fn = pz.type === 'pulses' ? drawPulses : pz.type === 'sequence' ? drawSequence : null;
      d.refit = function () { fitCanvas(d, fn ? Math.min(screenH(), 170) : Math.min(screenH(), 130)); };
      d.draw = function (t) { if (!d.ctx) return; if (fn) fn(d, pz, t); else drawSpectrum(d, d.rec, t); };
    }
    pz.options.forEach(function (text, i) {
      var b = el('button', { class: 'btn aliens-opt', type: 'button', text: text, help: 'Svarsalternativ. Fel svar ger en ledtråd och kostar några poäng.' });
      b.addEventListener('click', function () {
        if (solved || b.disabled) return;
        if (i === pz.answer) {
          solved = true; b.classList.add('right'); Array.prototype.forEach.call(opts.children, function (o) { if (o !== b) o.disabled = true; });
          if (saved.solved.indexOf(pz.id) < 0) { saved.solved.push(pz.id); persist(); }
          HR.discover('civ:msg-' + pz.id, { title: 'Meddelande: ' + pz.title, text: pz.explanation, kind: 'message', real: false, points: d.wrongNow ? 20 : 50 });
          note.className = 'aliens-note ok'; note.innerHTML = ''; note.appendChild(el('b', { text: 'RÄTT. ' })); note.appendChild(document.createTextNode(pz.explanation));
          if (pz.type === 'bitmap' && d.width !== pz.width) { var ws2 = d.width; d.width = pz.width; drawBitmap(d, pz); d.width = ws2; }
          var last = d.idx === d.list.length - 1;
          if (last) { d.decoded = true; HR.bus.emit('decode:done', { entity: d.rec.ent, ok: true }); }
          var nb = el('button', { class: 'btn pri', type: 'button', text: last ? 'Skicka svar' : 'Nästa meddelande',
            help: last ? 'Sänder ett svar på samma frekvens. Då vet de att du finns.' : 'Går vidare till signalens nästa meddelande.',
            onclick: function () { if (last) doContact(d.rec); else { d.idx++; renderPuzzle(); } } });
          foot.appendChild(nb); try { nb.focus({ preventScroll: true }); nb.scrollIntoView({ block: 'nearest' }); } catch (e) {}
        } else {
          b.classList.add('wrong'); b.disabled = true; d.wrongNow++; d.wrong++;
          HR.addScore(-Math.min(15, HR.state.score));
          note.className = 'aliens-note hint'; note.textContent = hintOf(pz, d);
        }
      });
      opts.appendChild(b);
    });
    d.refit();
  }
  function openDecoder(rec) {
    if (dec || HR.state.modal || status(rec.sp.id) === 'contacted') return false;
    var list = pickPuzzles(rec.sp);
    if (!list.length) { doContactCore(rec); afterClose(rec); return true; }
    dec = { rec: rec, list: list, idx: 0, wrong: 0, decoded: false, contacted: false, draw: null, refit: null, t0: 0 };
    HR.ui.closePanels && HR.ui.closePanels();
    HR.bus.emit('decode:start', { entity: rec.ent });
    dec.modal = HR.ui.modal({ title: 'Avkodare – okänd signal', wide: true, build: function (body) { dec.body = body; renderPuzzle(); },
      onClose: function () {
        var d = dec; dec = null; if (!d) return;
        if (d.decoded && !d.contacted) doContactCore(d.rec);
        if (d.decoded) afterClose(d.rec);
        else { HR.bus.emit('decode:done', { entity: d.rec.ent, ok: false }); HR.say('Avkodningen är pausad. Lås signalen igen, eller markera källan, för att fortsätta.', { key: 'aliens:pause', cooldown: 20 }); }
      } });
    return true;
  }

  // ---------- första kontakt ----------
  function doContactCore(rec) {
    var sp = rec.sp, e = rec.ent; if (status(sp.id) === 'contacted') return;
    saved.st[sp.id] = 'contacted'; persist(); if (dec) dec.contacted = true;
    e.marker = true; e.name = sp.name; e.desc = sp.lore;
    HR.bus.emit('contact', { entity: e, species: sp });
    HR.discover('civ:' + sp.id, { title: sp.name, text: sp.lore + ' ' + sp.freqRationale, kind: 'civ', real: false, points: 500 });
    applyGift(rec, false);
    var ks = CIV.kardashev || [];
    if (ks.length) HR.discover('civ:kardashev', { title: 'Kardashevskalan', kind: 'civ', real: true, points: 150,
      text: ks.slice(0, 4).map(function (k) { return k.name + ': ' + k.desc; }).join(' ') + ' ' + ks[0].example + ' ' + sp.name + ' ligger på ungefär ' + sv(sp.kardashev, 1) + ' (påhittat värde).' });
    if (contactedCount() === 2) fermi(true);
  }
  function doContact(rec) {
    var d = dec; if (!d) return; doContactCore(rec);
    var sp = rec.sp, body = d.body; body.innerHTML = ''; d.draw = null; d.refit = null;
    var h2 = body.parentNode && body.parentNode.querySelector('.phead h2'); if (h2) h2.textContent = 'Första kontakt';
    var K = el('span', { class: 'tag theory', text: 'Kardashev ' + sv(sp.kardashev, 1), help: 'Hur mycket energi civilisationen använder på Kardashevskalan. Mänskligheten ligger på ungefär 0,73.' });
    body.appendChild(el('p', { class: 'aliens-eyebrow', text: 'Svar mottaget · ' + U.fmtFreq(sp.freq) }));
    body.appendChild(el('h3', { class: 'aliens-name', text: sp.name }));
    body.appendChild(el('div', { class: 'row' }, [el('span', { class: 'tag fiction', text: 'Fiktion', help: 'Arten är påhittad för spelet. Ingen utomjordisk civilisation har någonsin upptäckts.' }), K, el('span', { class: 'tag', text: TEMPER[sp.temperament] || sp.temperament })]));
    body.appendChild(el('div', { class: 'aliens-quote', text: '”' + sp.greeting + '”' }));
    var dl = el('dl', { class: 'aliens-facts' });
    [['Biologi', sp.biology], ['Hem', sp.home], ['Frekvens', sp.freqRationale], ['Historia', sp.lore]].forEach(function (r) { dl.appendChild(el('dt', { text: r[0] })); dl.appendChild(el('dd', { text: r[1] })); });
    body.appendChild(dl);
    if (sp.gift) body.appendChild(el('div', { class: 'aliens-gift', help: 'Det du fick av civilisationen. Gåvan gäller resten av spelet.' }, [el('b', { text: 'GÅVA' }), document.createTextNode(sp.gift.text + (sp.gift.kind === 'speed' ? ' Marschfarten ökar med 25 %.' : ''))]));
    body.appendChild(el('div', { class: 'aliens-foot' }, [
      el('button', { class: 'btn', type: 'button', text: 'Drakes ekvation', help: 'Öppnar Drakes ekvation: räkna själv ut hur många civilisationer som kan finnas i Vintergatan.', onclick: function () { renderDrake(body, function () { doContactView(rec); }); } }),
      el('button', { class: 'btn pri', type: 'button', text: 'Tillbaka till skeppet', help: 'Stänger avkodaren. Deras farkoster kommer fram till dig.', onclick: function () { d.modal.close(); } })]));
    var card = body.parentNode; if (card) card.scrollTop = 0;
  }
  function doContactView(rec) { if (dec) doContact(rec); }
  function afterClose(rec) {
    var sp = rec.sp, glow = sp.craft.glow;
    var fx = el('div', { class: 'aliens-pulse' }); fx.style.background = 'radial-gradient(circle at 50% 50%, ' + glow + ' 0%, rgba(0,0,0,0) 62%)';
    HR.ui.fx.appendChild(fx); setTimeout(function () { if (fx.parentNode) fx.parentNode.removeChild(fx); }, 2800);
    HR.post.params.shake = Math.max(HR.post.params.shake, 0.9);
    if (!rec.built && rec.ent.active) { rec.built = true; try { buildHome(rec); buildCrafts(rec); } catch (err) { HR.fail('aliens.build:' + sp.id, err); } }
    rec.gatherT = 14; rec.escortT = 0;
    HR.say(sp.greeting, { who: sp.name.toUpperCase(), tone: 'alien', priority: true });
    if (sp.gift) HR.say('Första kontakt med ' + sp.name + '. Gåva: ' + sp.gift.text + (sp.gift.kind === 'speed' ? ' Marschfarten ökar med 25 %.' : ''), { tone: 'ok' });
    var left = recs.length - contactedCount();
    if (left > 0) HR.say(left + ' civilisationer återstår. ' + hintFor(HR.state.logT)); else HR.say('Det var den sista. Du har talat med alla som någonsin sänt.', { tone: 'ok' });
  }

  // ---------- Drakes ekvation ----------
  function fmtN(n) {
    if (n >= 1e6) return sv(n / 1e6, 1) + ' miljoner';
    if (n >= 100) return sv(Math.round(n), 0); if (n >= 1) return sv(n, 1);
    if (n >= 0.001) return sv(n, 3); return n.toExponential(1).replace('.', ',').replace('e', ' · 10^');
  }
  function renderDrake(body, back) {
    var dr = CIV && CIV.drake; if (!dr) return;
    body.innerHTML = ''; if (dec) { dec.draw = null; dec.refit = null; }
    var h2 = body.parentNode && body.parentNode.querySelector('.phead h2'); if (h2) h2.textContent = 'Drakes ekvation';
    HR.discover('civ:drake', { title: 'Drakes ekvation', text: dr.formula + '. ' + dr.note, kind: 'civ', real: true, points: 150 });
    var vals = {}, wrap = el('div', { class: 'aliens-drake' });
    wrap.appendChild(el('div', { class: 'row', style: { marginBottom: '8px' } }, [el('span', { class: 'tag real', text: 'Verklig vetenskap' }), el('span', { class: 'dim', text: 'Frank Drake, 1961' })]));
    wrap.appendChild(el('p', { class: 'f', text: dr.formula }));
    var nv = el('div', { class: 'v' }), nt = el('div', { class: 't' });
    wrap.appendChild(el('div', { class: 'aliens-n', help: 'N: antal civilisationer i Vintergatan som går att höra just nu, med dina värden.' }, [nv, nt]));
    function refresh() {
      var N = dr.compute(vals); nv.textContent = 'N ≈ ' + fmtN(N);
      nt.textContent = N < 1 ? 'Mindre än en. Med de här talen är vi troligen ensamma i galaxen just nu.' : N < 100 ? 'En handfull, utspridda över 100 000 ljusår. Svåra att hitta – men de finns.' : N < 1e5 ? 'Tusentals röster. Då borde någon redan ha hörts: Fermis paradox.' : 'En fullsatt galax. Då är tystnaden vi faktiskt hör mycket svår att förklara.';
    }
    var rows = [];
    dr.params.forEach(function (p) {
      vals[p.id] = p.def;
      var val = el('span', { class: 'val' });
      var inp = el('input', { type: 'range', min: 0, max: 1000, step: 1, 'aria-label': p.name, help: p.name + ': ' + p.desc });
      var toV = function (x) { x /= 1000; return p.log ? p.min * Math.pow(p.max / p.min, x) : p.min + (p.max - p.min) * x; };
      var toX = function (v) { return Math.round(1000 * (p.log ? Math.log(v / p.min) / Math.log(p.max / p.min) : (v - p.min) / (p.max - p.min))); };
      var show = function () { var v = vals[p.id]; val.textContent = (v >= 1e6 ? fmtN(v) : v >= 100 ? sv(Math.round(v), 0) : v >= 0.01 ? sv(v, 2) : fmtN(v)) + ' ' + (p.unit === 'andel' ? '' : p.unit); };
      inp.value = toX(p.def); show();
      inp.addEventListener('input', function () { vals[p.id] = toV(+inp.value); show(); refresh(); });
      rows.push(function () { vals[p.id] = p.def; inp.value = toX(p.def); show(); });
      wrap.appendChild(el('div', { class: 'aliens-prm' }, [
        el('div', { class: 'top' }, [el('span', { class: 'sym', text: p.symbol }), el('span', { class: 'nm', text: p.name }), el('span', { class: 'tag ' + (p.measured ? 'real' : 'theory'), text: p.measured ? 'Uppmätt' : 'Gissning' }), val]),
        inp, el('div', { class: 'd', text: p.desc })]));
    });
    wrap.appendChild(el('p', { class: 'dim', style: { fontSize: '13px', margin: '8px 0 0' }, text: dr.note }));
    var foot = el('div', { class: 'aliens-foot' }, [
      el('button', { class: 'btn', type: 'button', text: 'Återställ', help: 'Sätter alla reglage till standardvärdena.', onclick: function () { rows.forEach(function (f) { f(); }); refresh(); } }),
      el('button', { class: 'btn pri', type: 'button', text: back ? 'Tillbaka' : 'Stäng', help: 'Lämnar Drakes ekvation.', onclick: function () { back && back(); } })]);
    wrap.appendChild(foot); body.appendChild(wrap); refresh();
    var card = body.parentNode; if (card) card.scrollTop = 0;
  }
  function openDrake() {
    if (HR.state.modal || !CIV || !CIV.drake) return false;
    var m = HR.ui.modal({ title: 'Drakes ekvation', wide: true, build: function (body) { renderDrake(body, function () { m.close(); }); } });
    return true;
  }
  function fermi(afterContact) {
    var F = CIV && CIV.fermi; if (!F || !F.length || HR.state.discoveries['civ:fermi']) return;
    var txt = F[0].text + ' Förslag på svar: ' + F.slice(1).map(function (f) { return f.title; }).join(', ') + '.';
    if (HR.discover('civ:fermi', { title: F[0].title, text: txt, kind: 'civ', real: true, points: 150 }))
      HR.say(afterContact ? 'Två svar på kort tid. Ändå är vår egen himmel tyst på riktigt – det kallas Fermis paradox: var är alla?' : 'Tre epoker och ingen har svarat. Det kallas Fermis paradox: galaxen är gammal och enorm, så var är alla? ' + hintFor(HR.state.logT), { tone: 'science' });
  }

  // ======================================================================== händelser
  function onLock(p) {
    var e = p.entity; if (!e || e.kind !== 'civ') return; var rec = byId[e.id]; if (!rec) return;
    var sp = rec.sp, st = status(sp.id);
    if (st === 'contacted') { HR.say('Det här är ' + sp.name + ' igen, på ' + U.fmtFreq(sp.freq) + '. Kanalen står öppen.', { tone: 'alien', key: 'aliens:again:' + sp.id, cooldown: 60 }); return; }
    if (st === 'unknown') {
      saved.st[sp.id] = 'detected'; persist(); e.marker = true; e.name = 'Okänd smalbandig signal'; e.desc = 'Konstgjord signal på ' + U.fmtFreq(sp.freq) + ', ' + sv(sp.bandwidthHz, 0) + ' Hz bred. Inte avkodad än.';
      HR.say('Låst på en smalbandig signal vid ' + U.fmtFreq(sp.freq) + ', bara ' + sv(sp.bandwidthHz, 0) + ' Hz bred. Naturen gör inte så smala signaler – någon sänder. Jag öppnar avkodaren.', { tone: 'alien', priority: true });
      var dr = CIV.drake;
      if (dr && HR.discover('civ:drake', { title: 'Drakes ekvation', text: dr.formula + '. ' + dr.note, kind: 'civ', real: true, points: 150 })) { /* räknekortet nås från kontaktskärmen */ }
    } else HR.say('Samma smalbandiga signal igen. Jag öppnar avkodaren.', { tone: 'alien', key: 'aliens:re:' + sp.id, cooldown: 20 });
    pending = rec; pendingT = st === 'unknown' ? 1.6 : 0.7;
  }
  function onSelect(e) {
    var rec = byId[e.id]; if (!rec) return; var sp = rec.sp, st = status(sp.id);
    if (st === 'contacted') HR.say(sp.name + ': ' + sp.home, { tone: 'alien', key: 'aliens:sel:' + sp.id, cooldown: 60 });
    else if (st === 'detected') { if (HR.state.locked === e && !dec) { pending = rec; pendingT = 0.3; } else HR.say('Här sänder någon på ' + U.fmtFreq(sp.freq) + '. Lås mottagaren på signalen för att avkoda den.', { key: 'aliens:sel:' + sp.id, cooldown: 40 }); }
    else HR.say(rec.mapped ? 'Samlarnas karta pekar hit. Sök av radiobandet ' + band(sp.freq) + ' medan du pekar skeppet mot källan.' : 'Det där är inte naturligt. Sök av radiobandet medan du pekar skeppet mot det.', { key: 'aliens:sel:' + sp.id, cooldown: 40 });
  }

  function megaCodex(rec) {
    var sp = rec.sp;
    if (sp.megastructure) {
      var m = (CIV.megastructures || []).filter(function (x) { return x.id === sp.megastructure; })[0]; if (!m) return;
      if (HR.discover('civ:mega-' + m.id, { title: m.name, text: m.desc + ' Krävs ungefär Kardashev ' + sv(m.kardashevNeeded, 1) + '. Ingen sådan har hittats på riktigt.', kind: 'civ', real: m.real, points: 150 }))
        HR.say(m.name + ': ' + m.desc, { tone: 'science', key: 'aliens:mega:' + m.id });
    } else if (rec.cfg.kind === 'planet') {
      var c = (CIV.technosignatures || []).filter(function (x) { return x.id === 'city-lights'; })[0]; if (!c) return;
      if (HR.discover('civ:techno-city-lights', { title: c.name, text: c.desc, kind: 'civ', real: c.real, points: 100 }))
        HR.say('Ljuspunkter på nattsidan och trafik i omloppsbana. ' + c.desc, { tone: 'science', key: 'aliens:city' });
    }
  }
  function slowTick(dts) {
    var built = false, i, rec, e;
    teaseCd -= dts;
    for (i = 0; i < recs.length; i++) {
      rec = recs[i]; e = rec.ent;
      var near = e.active && e.dist < DETAIL;
      if (near && !rec.built && !built) { rec.built = true; built = true; try { buildHome(rec); buildCrafts(rec); } catch (err) { HR.fail('aliens.build:' + rec.sp.id, err); } }
      rec.detail.visible = near;
      rec.craftGroup.visible = !!rec.crafts && (near || rec.escortT > 0 || rec.gatherT > 0);
      if (rec.lens) rec.lens.enabled = near;
      if (!HR.state.started) continue;
      var st = status(rec.sp.id);
      if (near && e.dist < rec.R * 9 && !rec.codex) { rec.codex = true; megaCodex(rec); }
      // ledtråd före upptäckt: rätt tid, inom räckhåll, inte inställd
      if (st === 'unknown' && !rec.teased && !HR.state.modal) {
        if (e.active && e.dist < 3000) {
          var s = HR.signalOf(e); if (!s || s.freqMatch < 0.25) rec.nearT += dts; else rec.nearT = 0;
          if (rec.nearT > 5 && teaseCd <= 0) { rec.teased = true; teaseCd = 45;
            HR.say('Något smalbandigt sänder härifrån, ' + band(rec.sp.freq) + '. Naturen gör inte så smala signaler. Sök av bandet och peka skeppet runt.', { tone: 'alien', key: 'aliens:tease:' + rec.sp.id }); }
        } else if (rec.sp.hyperOnly && !HR.state.hyperOn && e.dist < 2200 && HR.state.logT >= rec.sp.existsLogT[0] && HR.state.logT <= rec.sp.existsLogT[1]) {
          rec.nearT += dts;
          if (rec.nearT > 4 && teaseCd <= 0) { rec.nearT = 0; teaseCd = 45; HR.say('Mottagaren fladdrar här utan att något syns. Det kan gömma sig något som bara finns i hyperrealm.', { tone: 'alien', key: 'aliens:hyper:' + rec.sp.id }); }
        } else rec.nearT = 0;
      }
    }
    if (pending) {
      pendingT -= dts;
      if (pendingT <= 0 && !HR.state.modal && !dec) { var r = pending; pending = null; if (HR.state.locked === r.ent && status(r.sp.id) !== 'contacted') openDecoder(r); }
      else if (pending && HR.state.locked !== pending.ent) pending = null;
    }
  }

  // ======================================================================== init
  function hubPos() { var h = HR.hyperHub; if (!h) return null; if (h.isVector3) return h; if (h.position && h.position.isVector3) return h.position; return null; }
  function placeHome(sp, R) {
    if (sp.hyperOnly) {
      var hub = hubPos();
      if (hub) {
        var r = U.rng('civhub:' + sp.id), p = new THREE.Vector3();
        for (var t = 0; t < 30; t++) {
          var z = r() * 2 - 1, a = r() * 6.283, s = Math.sqrt(1 - z * z), d = 420 + r() * 480; p.set(hub.x + s * Math.cos(a) * d, hub.y + z * 0.5 * d, hub.z + s * Math.sin(a) * d);
          var ok = true; for (var i = 0; i < HR.world.list.length; i++) { var o = HR.world.list[i]; if (o.position.distanceTo(p) < 330 + (o.radius || 0)) { ok = false; break; } }
          if (ok) break;
        }
        return p;
      }
      return clearPlace(sp, 5200, 7000);
    }
    return clearPlace(sp, 1200, 7000);
  }
  function clearPlace(sp, a, b) {       // håll hemmen borta från svarta hål, vars linser och tidvatten annars stör
    var best = null, bs = -Infinity;
    for (var k = 0; k < 16; k++) {
      var p = HR.world.place('civ:' + sp.id + (k ? ':' + k : ''), a, b, 700), sc0 = Infinity;
      for (var i = 0; i < HR.world.list.length; i++) { var o = HR.world.list[i]; if (o.kind === 'blackhole') sc0 = Math.min(sc0, o.position.distanceTo(p) - (o.radius || 0) * 9 - 800); }
      if (sc0 > bs) { bs = sc0; best = p; }
      if (sc0 >= 0) break;
    }
    return best;
  }
  function farGlow(rec) {
    var k = rec.cfg.kind, sp = rec.sp, c, size, gain;
    if (k === 'dyson-swarm') { c = new THREE.Vector3(1.0, 0.5, 0.25); size = 210; gain = 0.5; }
    else if (k === 'dyson-sphere') { c = new THREE.Vector3(1.0, 0.22, 0.1); size = 190; gain = 0.42; }
    else if (k === 'matrioshka-brain') { c = new THREE.Vector3(0.9, 0.35, 0.3); size = 220; gain = 0.4; }
    else if (k === 'shkadov-thruster') { c = new THREE.Vector3(0.75, 0.82, 1.0); size = 260; gain = 0.9; }
    else if (k === 'penrose-station') { c = hex(sp.craft.glow); size = 150; gain = 0.16; }
    else if (k === 'cloud') { c = new THREE.Vector3(0.6, 0.76, 1.0); size = 300; gain = 1.0; }
    else if (k === 'ringworld' || k === 'alderson-disc') { c = new THREE.Vector3(1.0, 0.86, 0.6); size = 180; gain = 0.9; }
    else return null;
    return glowSprite(c, size, gain);
  }

  function init() {
    if (!CIV || !CIV.species) return;
    var st = el('style'); st.textContent = css; document.head.appendChild(st);
    CIV.species.forEach(function (sp) {
      var cfg = homeCfg(sp), R = homeRadius(cfg), state = status(sp.id), grp = new THREE.Group(), detail = new THREE.Group(), craftGroup = new THREE.Group();
      detail.visible = false; craftGroup.visible = false; grp.add(detail); grp.add(craftGroup);
      var pos = placeHome(sp, R);
      var ent = HR.world.add({
        id: 'civ:' + sp.id, kind: 'civ', position: pos, radius: R, object3D: grp,
        name: state === 'contacted' ? sp.name : state === 'detected' ? 'Okänd smalbandig signal' : 'Okänd källa',
        desc: state === 'contacted' ? sp.lore : 'Något här ser inte naturligt ut. Sök av radiobandet medan du pekar skeppet hitåt.',
        existsLogT: sp.existsLogT.slice(), hyperOnly: !!sp.hyperOnly,
        freq: sp.freq, bandwidthHz: sp.bandwidthHz, tol: sp.bandwidthHz <= 1000 ? 0.0012 : undefined, power: 0.8, range: 5000,
        signal: { kind: sp.modulation, rateHz: RATE[sp.modulation] || 2 }, real: false, data: sp, marker: state !== 'unknown', onSelect: onSelect
      });
      grp.position.copy(pos);
      var rec = { sp: sp, ent: ent, cfg: cfg, R: R, grp: grp, detail: detail, craftGroup: craftGroup, spin: [], built: false, crafts: null, gatherT: 0, escortT: 0, nearT: 0, teased: false, codex: false, lens: null, mapped: false };
      var fg = farGlow(rec); if (fg) grp.add(fg);
      recs.push(rec); byId[ent.id] = rec;
    });
    // återställ gåvor från tidigare sessioner
    recs.forEach(function (r) { if (status(r.sp.id) === 'contacted' && r.sp.gift && (r.sp.gift.kind === 'speed' || r.sp.gift.kind === 'lore')) { var k = r.sp.gift.kind; if (k === 'speed') P.speedMul *= 1.25; else applyGiftLore(r); } });
    HR.bus.on('start', function () {
      recs.forEach(function (r) { if (status(r.sp.id) === 'contacted' && r.sp.gift) HR.bus.emit('gift', { kind: r.sp.gift.kind, species: r.sp, restored: true }); });
      noteEpoch(HR.state.epoch);
    });
    HR.bus.on('signal:lock', onLock);
    HR.bus.on('epoch', function (p) { noteEpoch(p.epoch); });
    HR.bus.on('resize', function () { if (dec && dec.refit) { try { dec.refit(); } catch (e) {} } });
    HR.aliens.species = recs.map(function (r) { return { id: r.sp.id, name: r.sp.name, entity: r.ent, freq: r.sp.freq, existsLogT: r.sp.existsLogT, hyperOnly: !!r.sp.hyperOnly, kardashev: r.sp.kardashev, logT: targetLogT(r.sp), data: r.sp }; });
  }
  function applyGiftLore(rec) {
    recs.filter(function (r) { return status(r.sp.id) === 'unknown'; }).sort(function (a, b) { return a.ent.position.distanceTo(rec.ent.position) - b.ent.position.distanceTo(rec.ent.position); })
      .slice(0, 3).forEach(function (r) { r.ent.marker = true; r.ent.name = 'Okänd källa (Samlarnas karta)'; r.mapped = true; });
  }
  function noteEpoch(ep) {
    if (!ep || !ep.id || !HR.state.started) return;
    if (saved.eps.indexOf(ep.id) < 0) { saved.eps.push(ep.id); persist(); }
    if (saved.eps.length >= 3 && contactedCount() === 0) fermi(false);
  }

  function update(dt, t) {
    uTime.value = t;
    uPx.value = HR.renderer ? HR.renderer.domElement.height * HR.camera.projectionMatrix.elements[5] * 0.5 : 600;
    slow += dt; if (slow >= 0.25) { slowTick(slow); slow = 0; }
    for (var i = 0; i < recs.length; i++) {
      var rec = recs[i]; if (!rec.built || !rec.ent.active) continue;
      if (rec.detail.visible) for (var j = 0; j < rec.spin.length; j++) { var s = rec.spin[j]; s.o.rotateOnAxis(s.ax, s.w * dt); }
      if (rec.crafts && rec.craftGroup.visible) updateCrafts(rec, dt, t);
    }
    if (dec && dec.draw) dec.draw(t);
  }

  HR.aliens = { species: [], status: status, hintFor: hintFor, hasGift: hasGift, gifts: gifts, openDrake: openDrake, contacted: contactedCount,
    _dec: function () { return dec; }, _recs: recs };
  HR.register({ id: 'aliens', init: init, update: update });
})();
