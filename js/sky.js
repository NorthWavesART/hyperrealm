/* Hyperrealm — sky.js
   Universums bakgrund: allt som ligger oändligt långt bort, och hur det ser ut i varje kosmisk epok.
   - Himmelssfär som följer kameran. Vintergatan, stoftstråk, nebulosor och CMB-mönstret bakas EN gång
     till två kubkartor (dyr fbm-shader körs bara vid start); per bildruta kostar himlen två uppslag
     plus ett animerat plasma som bara räknas när HR.env.glow > 0.
   - Punktstjärnor (svartkroppsfärg, verklighetsnära ljusfördelning, egen tröskel så de tänds en och en),
     bakgrundsgalaxer (spiraler/elliptiska i shadern) och rymdstoft nära kameran som dras ut i fartstreck.
   Läser HR.env varje bildruta. Skapar inga entiteter, inget UI, rör inga efterbehandlingsparametrar. */
(function () {
  'use strict';
  var HR = window.HR, THREE = HR.THREE, U = HR.util;

  var group, skyMat, starMat, galMat, dustMat, dustMesh, cubeA, cubeB;
  var res = new THREE.Vector2(), tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion();
  var R_SKY = 90000, R_STAR = 60000, R_GAL = 70000, DUST_L = 640;

  // Galaktiskt koordinatsystem (delas av bakningen och stjärnornas fördelning).
  var POLE = new THREE.Vector3(0.42, 0.86, 0.29).normalize();
  var CEN = new THREE.Vector3(-0.38, 0.12, -0.92); CEN.addScaledVector(POLE, -CEN.dot(POLE)).normalize();
  var GZ = new THREE.Vector3().crossVectors(CEN, POLE).normalize();

  // Plasmats karaktär per epok: [nyans, spridning, mättnad, frekvens, fart, sträckning]
  var PAL = {
    'planck': [0.34, 0.14, 0.50, 3.4, 2.6, 0],
    'grand-unification': [0.22, 0.30, 0.70, 2.5, 1.9, 0],
    'inflation': [0.36, 0.30, 0.90, 1.7, 2.4, 1],
    'electroweak': [0.12, 0.36, 0.75, 2.1, 1.6, 0.12],
    'quark': [0.0, 1.9, 1.0, 2.4, 1.5, 0],
    'hadron': [0.95, 0.30, 0.70, 2.0, 1.2, 0],
    'lepton': [0.90, 0.20, 0.55, 1.8, 0.9, 0],
    'nucleosynthesis': [0.86, 0.14, 0.45, 1.6, 0.7, 0],
    'photon': [0.88, 0.10, 0.35, 1.3, 0.45, 0],
    'recombination': [0.90, 0.08, 0.20, 1.2, 0.3, 0]
  };
  var PAL_DEF = [0.9, 0.1, 0.0, 1.4, 0.3, 0];
  var pal = PAL_DEF.slice(), hot = 0, plasmaT = 0;

  // ---------- GLSL: brus ----------
  var NOISE = [
    'float hash3(vec3 p){ p = fract(p * 0.3183099 + vec3(0.11, 0.23, 0.37)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
    'float vnoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),',
    '             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z); }',
    'float fbm2(vec3 p){ return vnoise(p) * 0.64 + vnoise(p * 2.03 + 7.1) * 0.36; }',
    'float fbm3(vec3 p){ return vnoise(p) * 0.54 + vnoise(p * 2.03 + 7.1) * 0.29 + vnoise(p * 4.11 + 3.7) * 0.17; }',
    'float fbm4(vec3 p){ return vnoise(p) * 0.50 + vnoise(p * 2.03 + 7.1) * 0.26 + vnoise(p * 4.11 + 3.7) * 0.15 + vnoise(p * 8.27 + 1.9) * 0.09; }',
    'float fbm6(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 6; i++) { s += a * vnoise(p); p = p * 2.03 + 5.3; a *= 0.5; } return s / 0.984; }'
  ].join('\n');

  var DIR_VS = 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

  // ---------- bakning: A = Vintergatan (rgb) + CMB-mönster (a), B = nebulosor (rgb) ----------
  var BAKE_COMMON = 'precision highp float; varying vec3 vDir; uniform vec3 uCen, uPole, uGz;\n' + NOISE + '\n';
  var BAKE_A = BAKE_COMMON + [
    'void main(){',
    '  vec3 d = normalize(vDir); vec3 g = vec3(dot(d, uCen), dot(d, uPole), dot(d, uGz));',
    '  float b = asin(clamp(g.y, -1.0, 1.0));',
    '  float lc = acos(clamp(g.x / max(length(g.xz), 1e-4), -1.0, 1.0));',      // vinkel från centrum längs planet
    '  float bb = b + (fbm3(g * 2.3 + 1.7) - 0.5) * 0.10;',
    '  float sig = 0.075 + 0.12 * exp(-lc * lc / 0.30);',
    '  float band = exp(-bb * bb / (sig * sig));',
    '  float halo = exp(-abs(bb) / 0.30) * 0.10;',
    '  float along = 0.26 + 0.74 * exp(-lc * lc / 1.5);',
    '  float clouds = 0.30 + 1.45 * fbm6(g * 5.0 + 3.1);',
    '  float I = (band * clouds + halo) * along;',
    '  float bulge = exp(-sqrt(lc * lc / 0.11 + bb * bb / 0.040) * 1.6);',
    // stoftstråk: förvrängt brus + åsar, starkast nära planet
    '  float w = fbm3(g * 3.1 + 7.0);',
    '  float dn = fbm6(g * 6.5 + w * 2.2 + 13.0);',
    '  float ridge = 1.0 - abs(2.0 * fbm6(g * 10.0 + dn * 1.5 + 4.0) - 1.0);',
    '  float dustMask = exp(-bb * bb / (sig * sig * 0.42));',
    '  float dust = smoothstep(0.56, 0.88, dn * 0.62 + ridge * 0.50) * dustMask;',
    '  float rift = exp(-pow((bb - 0.012 + (w - 0.5) * 0.05) / (0.018 + 0.02 * w), 2.0)) * smoothstep(0.25, 0.6, fbm3(g * 4.0 + 21.0)) * exp(-lc * lc / 2.5);',
    '  dust = clamp(dust * 1.1 + rift * 0.85, 0.0, 1.5) * (1.0 - 0.35 * bulge);',
    '  vec3 colDisk = vec3(0.60, 0.71, 1.0), colBulge = vec3(1.0, 0.80, 0.52);',
    '  vec3 c = mix(colDisk, colBulge, clamp(bulge * 1.3 + exp(-lc * lc / 0.7) * 0.40, 0.0, 1.0)) * I * 0.58 + colBulge * bulge * 0.80 * (0.8 + 0.4 * fbm3(g * 9.0 + 2.0));',
    '  c *= exp(-dust * vec3(1.5, 2.1, 2.9));',
    '  c += vec3(0.30, 0.10, 0.05) * dust * band * along * 0.05;',              // svagt rödbrunt sken i stoftet
    '  c *= 0.90 + 0.20 * vnoise(g * 90.0);',                                   // korn av oupplösta stjärnor
    '  c += vec3(0.5, 0.6, 0.9) * pow(vnoise(g * 410.0), 14.0) * band * along * 0.5 * exp(-dust * 2.0);',
    // CMB: fläckar kring en grads skala (överdrivna), plus svagare större skalor
    '  float cm = vnoise(d * 62.0) * 0.40 + vnoise(d * 128.0 + 9.0) * 0.20 + vnoise(d * 27.0 + 4.0) * 0.26 + vnoise(d * 9.0 + 2.0) * 0.14;',
    '  cm = smoothstep(0.24, 0.76, cm);',
    '  gl_FragColor = vec4(c, cm);',
    '}'
  ].join('\n');
  var BAKE_B = BAKE_COMMON + [
    'void main(){',
    '  vec3 d = normalize(vDir); vec3 g = vec3(dot(d, uCen), dot(d, uPole), dot(d, uGz));',
    '  float b = asin(clamp(g.y, -1.0, 1.0));',
    '  float w = fbm3(g * 2.0 + 31.0);',
    '  float n1 = fbm6(g * 3.2 + w * 1.6 + 11.0);',
    '  float n2 = fbm6(g * 7.0 + n1 * 2.0 + 23.0);',
    '  float n3 = fbm6(g * 4.3 - w * 1.9 + 47.0);',
    '  float plane = 0.16 + 0.84 * exp(-b * b / 0.10);',
    '  float fil = pow(1.0 - abs(2.0 * n2 - 1.0), 3.0);',
    '  float mHa = smoothstep(0.52, 0.78, n1) * plane;',
    '  float mO3 = smoothstep(0.56, 0.82, n3) * (0.3 + 0.7 * plane);',
    '  float mRf = smoothstep(0.55, 0.80, fbm6(g * 2.6 + 71.0 + w)) * (0.35 + 0.65 * plane);',
    '  vec3 c = vec3(0.95, 0.20, 0.26) * mHa * (0.25 + 0.75 * n2 + 0.6 * fil);',
    '  c += vec3(0.12, 0.62, 0.66) * mO3 * (0.2 + 0.6 * fil + 0.3 * n2) * 0.7;',
    '  c += vec3(0.20, 0.32, 0.95) * mRf * (0.3 + 0.7 * n2) * 0.55;',
    '  c += vec3(0.05, 0.03, 0.09) * w * (0.4 + 0.6 * plane);',                   // mycket svagt allmänt dis
    '  c *= 0.30;',
    '  gl_FragColor = vec4(c, 1.0);',
    '}'
  ].join('\n');

  // ---------- himmel per bildruta ----------
  function skyFS(low) {
    return [
      'precision highp float; varying vec3 vDir;',
      'uniform samplerCube tA, tB; uniform float uHas;',
      'uniform vec3 uBg, uTint, uCamOff, uFwd;',
      'uniform float uMW, uNeb, uGlow, uCmb, uChaos, uT, uStretch;',
      'uniform vec4 uPal;',     // nyans, spridning, mättnad, frekvens
      NOISE,
      'void main(){',
      '  vec3 d = normalize(vDir);',
      '  vec4 A = textureCube(tA, d) * uHas; vec3 B = textureCube(tB, d).rgb * uHas;',
      '  float lum = dot(A.rgb, vec3(0.3, 0.5, 0.2));',
      '  vec3 col = mix(vec3(lum), A.rgb, 0.35 + 0.65 * min(uTint.g + 0.3, 1.0)) * uTint * uMW + B * uNeb * mix(vec3(1.0), uTint, 0.5);',
      '  vec3 base = uBg; float cp = A.a;',
      '  if (uGlow > 0.012) {',
      '    vec3 q = d * uPal.w + uCamOff;',
      low
        ? '    float w1 = fbm2(q + vec3(0.0, uT * 0.31, 0.0)), w2 = fbm2(q * 1.3 + vec3(5.2, 1.3, -uT * 0.27)); vec3 w = vec3(w1, w2, 1.0 - w1 * w2 * 2.0 + 0.0) - 0.5;'
        : '    vec3 w = vec3(fbm3(q + vec3(0.0, uT * 0.31, 0.0)), fbm3(q * 1.3 + vec3(5.2, 1.3, -uT * 0.27)), fbm3(q * 0.9 + vec3(-uT * 0.2, 9.1, 3.3))) - 0.5;',
      '    float n = ' + (low ? 'fbm3' : 'fbm4') + '(q * 1.9 + w * (1.0 + 2.8 * uChaos) + vec3(0.0, 0.0, uT * 0.15));',
      '    float ridge = 1.0 - abs(2.0 * n - 1.0);',
      '    float veins = pow(ridge, 9.0);',
      '    float m = ' + (low ? 'fbm2' : 'fbm3') + '(q * 0.75 - w * 1.6 + 17.0 + vec3(uT * 0.07));',
      '    float k = 0.10 + uChaos * (0.45 + 0.45 * uChaos);',
      '    float body = mix(0.82, 0.10 + 0.95 * smoothstep(0.20, 0.80, n), k);',
      '    vec3 pc = 0.5 + 0.5 * cos(6.2832 * ((m - 0.5) * uPal.y * 1.5 + (n - 0.5) * uPal.y * 0.5 + uPal.x + vec3(0.0, 0.333, 0.667)));',
      '    pc = pc * pc * 1.15 + 0.04;',
      '    vec3 tc = mix(vec3(1.0), pc, uPal.z);',
      low ? '    float fine = 0.0;' : '    float fine = pow(1.0 - abs(2.0 * fbm3(q * 5.3 + w * (2.0 + 5.0 * uChaos) + vec3(uT * 0.4, 0.0, -uT * 0.23)) - 1.0), 9.0) * smoothstep(0.25, 0.7, n);',
      '    float hotv = veins * (0.40 + 0.60 * uChaos) + fine * 0.8 * uChaos;',
      '    vec3 pl = uBg * tc * body * (0.50 + 0.30 * (1.0 - uPal.z)) + uBg * (0.35 + 0.65 * mix(vec3(1.0), pc, uPal.z * 0.35)) * hotv;',
      '    if (uStretch > 0.01) {',
      '      float ca = dot(d, uFwd); float th = acos(clamp(ca, -1.0, 1.0)); vec3 pr = normalize(d - uFwd * ca + vec3(1e-5));',
      '      float st = vnoise(pr * 21.0 + vec3(th * 1.3 - uT * 1.1)) * (0.5 + 0.5 * vnoise(pr * 47.0 + vec3(th * 2.6 - uT * 1.9)));',
      '      st = pow(st, 3.0) * 6.0 * smoothstep(0.03, 0.5, th);',
      '      pl = pl * (1.0 - 0.45 * uStretch) + (pc * 0.6 + 0.4) * st * uStretch;',
      '      pl += vec3(0.9, 0.95, 1.0) * exp(-th * th / 0.02) * 0.6 * uStretch;',
      '    }',
      '    base = mix(base, pl, clamp(uGlow * 1.15, 0.0, 1.0));',
      '  }',
      '  if (uCmb > 0.004) {',
      '    base *= mix(vec3(1.0), (0.26 + 1.20 * cp) * mix(vec3(1.0, 0.50, 0.28), vec3(1.0, 1.10, 1.22), cp), uCmb);',
      '    col += vec3(0.58, 0.10, 0.03) * uCmb * (1.0 - uGlow) * (0.12 + cp * cp * 1.25);',
      '  }',
      '  gl_FragColor = vec4(col + base, 1.0);',
      '}'
    ].join('\n');
  }

  // ---------- stjärnor ----------
  var STAR_VS = [
    'attribute vec3 aColor; attribute vec4 aData;',     // x flöde, y tröskel, z fas, w blinktakt
    'uniform float uDensity, uPx, uTime, uGain, uHot; uniform vec3 uTint;',
    'varying vec3 vCol; varying float vBig;',
    'void main(){',
    '  float vis = smoothstep(aData.y * 0.96, aData.y * 0.96 + 0.04, uDensity);',
    '  float f = aData.x * (1.0 + uHot * 13.0);',
    '  float tw = 1.0 + 0.16 * sin(uTime * aData.w + aData.z) * step(0.35, f);',
    '  vBig = smoothstep(2.5, 6.0, f);',
    '  float size = mix(1.8 + 1.15 * sqrt(max(f - 0.8, 0.0)), 9.0 + 6.5 * log2(max(f, 1.0)), vBig) * uPx * (1.0 + 0.35 * uHot);',
    '  vec3 c = mix(aColor, vec3(0.50, 0.70, 1.0), uHot * 0.85);',
    '  float l = dot(c, vec3(0.33));',
    '  c = mix(vec3(l), c, 0.5 + 0.5 * min(uTint.g + uTint.b, 1.0)) * uTint;',
    '  vCol = c * mix(min(f, 1.5), 1.0 + 0.12 * log2(max(f, 1.0)), vBig) * tw * vis * uGain;',
    '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
    '  gl_PointSize = vis > 0.002 ? size : 0.0;',
    '}'
  ].join('\n');
  var STAR_FS = [
    'precision mediump float; varying vec3 vCol; varying float vBig;',
    'void main(){',
    '  vec2 p = gl_PointCoord * 2.0 - 1.0; float r2 = dot(p, p);',
    '  float a = exp(-r2 * 3.6);',
    '  if (vBig > 0.001) {',
    '    float edge = max(0.0, 1.0 - r2); edge *= edge;',
    '    float core = exp(-r2 * 90.0) * 1.6 + 0.085 / (1.0 + r2 * 60.0) + exp(-r2 * 9.0) * 0.10;',
    '    vec2 ap = abs(p);',
    '    float sp = (exp(-ap.y * 46.0) * exp(-ap.x * 3.2) + exp(-ap.x * 46.0) * exp(-ap.y * 3.2)) * 0.30;',
    '    a = mix(a, (core + sp) * edge, vBig);',
    '  }',
    '  gl_FragColor = vec4(vCol * a, 1.0);',
    '}'
  ].join('\n');

  // ---------- bakgrundsgalaxer ----------
  var GAL_VS = [
    'attribute vec3 aColor; attribute vec4 aData; attribute vec2 aShape;',   // aData: storlek px, rotation, axelförhållande, typ; aShape: tröskel, armfas
    'uniform float uDensity, uPx, uGain; uniform vec3 uTint;',
    'varying vec3 vCol; varying vec4 vD; varying float vPh;',
    'void main(){',
    '  float vis = smoothstep(aShape.x * 0.95, aShape.x * 0.95 + 0.05, uDensity);',
    '  vCol = aColor * mix(vec3(1.0), uTint, 0.6) * vis * uGain; vD = aData; vPh = aShape.y;',
    '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
    '  gl_PointSize = vis > 0.002 ? max(aData.x * uPx, 2.0) : 0.0;',
    '}'
  ].join('\n');
  var GAL_FS = [
    'precision mediump float; varying vec3 vCol; varying vec4 vD; varying float vPh;',
    'void main(){',
    '  vec2 p = gl_PointCoord * 2.0 - 1.0; float cs = cos(vD.y), sn = sin(vD.y);',
    '  p = vec2(cs * p.x - sn * p.y, sn * p.x + cs * p.y); p.y /= vD.z;',
    '  float r = length(p); float edge = smoothstep(1.0, 0.55, r);',
    '  float I; vec3 c = vCol;',
    '  if (vD.w < 0.5) { I = exp(-r * 7.0) * 1.2 + exp(-r * 2.6) * 0.16; c *= vec3(1.0, 0.86, 0.66); }',
    '  else {',
    '    float th = atan(p.y, p.x);',
    '    float arms = 0.5 + 0.5 * cos(2.0 * th - 6.5 * log(r + 0.08) + vPh);',
    
    '    float disk = exp(-r * 3.4) * (0.50 + 0.60 * arms * smoothstep(0.05, 0.3, r));',
    '    float bulge = exp(-r * 13.0) * 1.5;',
    '    I = disk * 0.6 + bulge; c = c * (disk * 0.6) / max(I, 1e-4) + vCol * vec3(1.0, 0.85, 0.62) * bulge / max(I, 1e-4);',
    '  }',
    '  gl_FragColor = vec4(c * I * edge, 1.0);',
    '}'
  ].join('\n');

  // ---------- rymdstoft ----------
  var DUST_VS = [
    'attribute vec3 aCorner;',     // x längs (0/1), y sida (-1/1), z slump
    'uniform vec3 uCamMod, uVelView; uniform vec2 uRes; uniform float uL, uAmt;',
    'varying vec3 vP; varying float vA;',
    'void main(){',
    '  vec3 rel = mod(position - uCamMod + 0.5 * uL, uL) - 0.5 * uL;',
    '  vec3 p0 = mat3(viewMatrix) * rel; vec3 p1 = p0 + uVelView;',
    '  float dist = length(p0);',
    '  float fade = smoothstep(0.5 * uL, 0.30 * uL, dist) * smoothstep(4.0, 26.0, dist);',
    '  if (p0.z > -1.5 || p1.z > -1.5 || fade < 0.003) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vP = vec3(0.0); vA = 0.0; return; }',
    '  vec4 c0 = projectionMatrix * vec4(p0, 1.0), c1 = projectionMatrix * vec4(p1, 1.0);',
    '  vec2 s0 = c0.xy / c0.w * 0.5 * uRes, s1 = c1.xy / c1.w * 0.5 * uRes;',
    '  vec2 dv = s1 - s0; float len = length(dv); vec2 dn = len > 0.01 ? dv / len : vec2(1.0, 0.0); len = min(len, uRes.y * 0.35);',
    '  float wpx = clamp((0.35 + 0.5 * aCorner.z) * uRes.y / dist * 0.9, 1.1, 3.6) * (uRes.y / 900.0 * 0.5 + 0.5);',
    '  vec2 lp = vec2(aCorner.x * (len + 2.0 * wpx) - wpx, aCorner.y * wpx);',
    '  vec2 s = s0 + dn * lp.x + vec2(-dn.y, dn.x) * lp.y;',
    '  vP = vec3(lp, len); vA = fade * uAmt * (0.45 + 0.55 * aCorner.z) / (1.0 + len / (wpx * 9.0)); ',
    '  gl_Position = vec4(s / (0.5 * uRes) * c0.w, c0.z, c0.w);',
    '  vP.xy /= wpx; vP.z /= wpx;',
    '}'
  ].join('\n');
  var DUST_FS = [
    'precision mediump float; varying vec3 vP; varying float vA; uniform vec3 uCol;',
    'void main(){ float dx = vP.x - clamp(vP.x, 0.0, vP.z); float dd = dx * dx + vP.y * vP.y; gl_FragColor = vec4(uCol * vA * exp(-dd * 3.2), 1.0); }'
  ].join('\n');

  // ---------- hjälpare ----------
  function blackbody(T, out) {
    var t = T / 100, r, g, b;
    r = t <= 66 ? 1 : 1.2929 * Math.pow(t - 60, -0.1332);
    g = t <= 66 ? 0.3901 * Math.log(t) - 0.6318 : 1.1299 * Math.pow(t - 60, -0.0755);
    b = t >= 66 ? 1 : (t <= 19 ? 0 : 0.5432 * Math.log(t - 10) - 1.1963);
    r = U.clamp(r, 0, 1); g = U.clamp(g, 0, 1); b = U.clamp(b, 0, 1);
    var k = 0.22; r += (1 - r) * k; g += (1 - g) * k; b += (1 - b) * k;      // ögat ser stjärnfärger blekta
    var m = Math.max(r, g, b); out[0] = r / m; out[1] = g / m; out[2] = b / m; return out;
  }
  function galDir(gx, gy, gz, out) {
    return out.set(0, 0, 0).addScaledVector(CEN, gx).addScaledVector(POLE, gy).addScaledVector(GZ, gz).normalize();
  }
  function gauss(r) { return (r() + r() + r() + r() - 2) * 0.866; }

  function bake(renderer, size) {
    var opts = { format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false, stencilBuffer: false };
    var geo = new THREE.IcosahedronGeometry(5, 3), scn = new THREE.Scene();
    var u = { uCen: { value: CEN }, uPole: { value: POLE }, uGz: { value: GZ } };
    var mesh = new THREE.Mesh(geo, null); mesh.frustumCulled = false; scn.add(mesh);
    var out = [];
    [BAKE_A, BAKE_B].forEach(function (fs) {
      var rt = new THREE.WebGLCubeRenderTarget(size, opts);
      var mat = new THREE.ShaderMaterial({ vertexShader: DIR_VS, fragmentShader: fs, uniforms: u, side: THREE.BackSide, depthTest: false, depthWrite: false });
      mesh.material = mat;
      var cam = new THREE.CubeCamera(0.1, 20, rt);
      cam.update(renderer, scn);
      mat.dispose(); out.push(rt);
    });
    geo.dispose();
    return out;
  }

  function buildStars(low) {
    var nFaint = low ? 6600 : 21000, nBright = low ? 150 : 260, n = nFaint + nBright;
    var pos = new Float32Array(n * 3), col = new Float32Array(n * 3), dat = new Float32Array(n * 4);
    var r = U.rng('sky:stars'), c = [0, 0, 0], v = new THREE.Vector3();
    for (var i = 0; i < n; i++) {
      var big = i >= nFaint, gx, gy, gz;
      if (r() < (big ? 0.35 : 0.62)) {                       // skivan: tätare mot planet och mot centrum
        var l = r() < 0.45 ? gauss(r) * 0.9 : r() * Math.PI * 2;
        var b = gauss(r) * (0.10 + 0.14 * Math.exp(-l * l / 0.5) + (big ? 0.1 : 0));
        gx = Math.cos(l) * Math.cos(b); gz = Math.sin(l) * Math.cos(b); gy = Math.sin(b);
      } else { gy = r() * 2 - 1; var a = r() * Math.PI * 2, s = Math.sqrt(1 - gy * gy); gx = s * Math.cos(a); gz = s * Math.sin(a); }
      galDir(gx, gy, gz, v).multiplyScalar(R_STAR);
      pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
      var f, T, q = r();
      if (big) {
        f = 3.2 * Math.pow(Math.max(r(), 0.004), -0.62); if (f > 64) f = 64;
        T = q < 0.3 ? 3300 + r() * 1400 : q < 0.55 ? 5000 + r() * 2200 : q < 0.82 ? 7500 + r() * 4500 : 12000 + r() * 18000;
      } else {
        f = 0.19 * Math.pow(Math.max(r(), 0.0015), -0.58); if (f > 3.2) f = 3.2;      // många svaga, få ljusa
        T = q < 0.42 ? 3100 + r() * 1900 : q < 0.76 ? 5000 + r() * 2000 : q < 0.94 ? 7000 + r() * 4000 : 11000 + r() * 17000;
      }
      blackbody(T, c); col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
      dat[i * 4] = f; dat[i * 4 + 1] = 0.02 + 0.96 * r(); dat[i * 4 + 2] = r() * 6.283; dat[i * 4 + 3] = 0.6 + r() * 2.6;
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aData', new THREE.BufferAttribute(dat, 4));
    starMat = new THREE.ShaderMaterial({
      vertexShader: STAR_VS, fragmentShader: STAR_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uDensity: { value: 1 }, uPx: { value: 1 }, uTime: { value: 0 }, uGain: { value: 1 }, uHot: { value: 0 }, uTint: { value: new THREE.Vector3(1, 1, 1) } }
    });
    var p = new THREE.Points(g, starMat); p.frustumCulled = false; p.renderOrder = -990; return p;
  }

  function buildGalaxies(low) {
    var nSmall = low ? 260 : 620, nBig = low ? 26 : 46, n = nSmall + nBig;
    var pos = new Float32Array(n * 3), col = new Float32Array(n * 3), dat = new Float32Array(n * 4), shp = new Float32Array(n * 2);
    var r = U.rng('sky:galaxies'), v = new THREE.Vector3();
    for (var i = 0; i < n; i++) {
      var big = i >= nSmall, gy, a, s, tries = 0;
      do { gy = r() * 2 - 1; tries++; } while (Math.abs(gy) < 0.22 && r() < 0.85 && tries < 8);     // undvik Vintergatans plan
      a = r() * Math.PI * 2; s = Math.sqrt(1 - gy * gy);
      galDir(s * Math.cos(a), gy, s * Math.sin(a), v).multiplyScalar(R_GAL);
      pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
      var spiral = r() < (big ? 0.75 : 0.6);
      var size = big ? 26 + Math.pow(r(), 1.6) * 34 : 4.5 + Math.pow(r(), 2.2) * 13;
      var warm = r(), lum = big ? 0.55 + r() * 0.45 : 0.32 + r() * 0.5;
      col[i * 3] = (0.72 + 0.28 * warm) * lum; col[i * 3 + 1] = (0.78 + 0.08 * warm) * lum; col[i * 3 + 2] = (1.0 - 0.38 * warm) * lum;
      dat[i * 4] = size; dat[i * 4 + 1] = r() * 6.283; dat[i * 4 + 2] = spiral ? 0.22 + r() * 0.78 : 0.55 + r() * 0.45; dat[i * 4 + 3] = spiral ? 1 : 0;
      shp[i * 2] = 0.01 + 0.97 * r(); shp[i * 2 + 1] = r() * 6.283;
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aData', new THREE.BufferAttribute(dat, 4));
    g.setAttribute('aShape', new THREE.BufferAttribute(shp, 2));
    galMat = new THREE.ShaderMaterial({
      vertexShader: GAL_VS, fragmentShader: GAL_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uDensity: { value: 1 }, uPx: { value: 1 }, uGain: { value: 1 }, uTint: { value: new THREE.Vector3(1, 1, 1) } }
    });
    var p = new THREE.Points(g, galMat); p.frustumCulled = false; p.renderOrder = -995; return p;
  }

  function buildDust(low) {
    var n = low ? 380 : 800, pos = new Float32Array(n * 12), cor = new Float32Array(n * 12), idx = new Uint16Array(n * 6);
    var r = U.rng('sky:dust');
    for (var i = 0; i < n; i++) {
      var x = r() * DUST_L, y = r() * DUST_L, z = r() * DUST_L, s = r();
      for (var k = 0; k < 4; k++) {
        var o = (i * 4 + k) * 3; pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
        cor[o] = k & 1; cor[o + 1] = k < 2 ? -1 : 1; cor[o + 2] = s;
      }
      var b = i * 4, j = i * 6; idx[j] = b; idx[j + 1] = b + 1; idx[j + 2] = b + 2; idx[j + 3] = b + 2; idx[j + 4] = b + 1; idx[j + 5] = b + 3;
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aCorner', new THREE.BufferAttribute(cor, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    dustMat = new THREE.ShaderMaterial({
      vertexShader: DUST_VS, fragmentShader: DUST_FS, transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uCamMod: { value: new THREE.Vector3() }, uVelView: { value: new THREE.Vector3() }, uRes: { value: new THREE.Vector2(1, 1) }, uL: { value: DUST_L }, uAmt: { value: 0 }, uCol: { value: new THREE.Vector3(0.7, 0.8, 1) } }
    });
    var m = new THREE.Mesh(g, dustMat); m.frustumCulled = false; m.renderOrder = 900; return m;
  }

  var streakT = 0.04, dustAmt = 0;

  HR.register({
    id: 'sky',
    init: function () {
      var low = !!HR.lowPower, has = 0;
      try {
        var cubes = bake(HR.renderer, low ? 768 : 1024);
        cubeA = cubes[0]; cubeB = cubes[1]; has = 1;
      } catch (err) { HR.fail('sky.bake', err); }
      group = new THREE.Group(); group.name = 'sky';
      skyMat = new THREE.ShaderMaterial({
        vertexShader: DIR_VS, fragmentShader: skyFS(low), side: THREE.BackSide, depthTest: false, depthWrite: false,
        uniforms: {
          tA: { value: cubeA ? cubeA.texture : null }, tB: { value: cubeB ? cubeB.texture : null }, uHas: { value: has },
          uBg: { value: new THREE.Vector3() }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uCamOff: { value: new THREE.Vector3() }, uFwd: { value: new THREE.Vector3(0, 0, -1) },
          uMW: { value: 1 }, uNeb: { value: 0.6 }, uGlow: { value: 0 }, uCmb: { value: 0 }, uChaos: { value: 0 }, uT: { value: 0 }, uStretch: { value: 0 },
          uPal: { value: new THREE.Vector4(0.9, 0.1, 0, 1.4) }
        }
      });
      var sphere = new THREE.Mesh(new THREE.IcosahedronGeometry(R_SKY, 3), skyMat);
      sphere.frustumCulled = false; sphere.renderOrder = -1000; group.add(sphere);
      group.add(buildGalaxies(low));
      group.add(buildStars(low));
      HR.scene.add(group);
      dustMesh = buildDust(low); HR.scene.add(dustMesh);
      var ep = HR.state.epoch, p0 = ep && PAL[ep.id]; if (p0) pal = p0.slice();
      hot = ep && ep.id === 'cosmic-dawn' ? 1 : ep && ep.id === 'reionization' ? 0.45 : 0;
    },
    update: function (dt, t) {
      if (!group) return;
      var E = HR.env, P = HR.player, cam = HR.camera, ep = HR.state.epoch, i;
      group.position.copy(cam.position);
      HR.renderer.getSize(res);
      var px = Math.max(0.6, res.y / 900);

      // epokens plasmakaraktär, mjukt
      var tp = (ep && PAL[ep.id]) || PAL_DEF, kk = 1 - Math.exp(-2.2 * dt);
      for (i = 0; i < 6; i++) pal[i] += (tp[i] - pal[i]) * kk;
      var hotT = ep ? (ep.id === 'cosmic-dawn' ? 1 : ep.id === 'reionization' ? 0.45 : 0) : 0;
      hot += (hotT - hot) * kk;
      plasmaT += dt * pal[4] * (0.35 + 0.65 * E.chaos); if (plasmaT > 4000) plasmaT -= 4000;

      var sd = E.starDensity, gd = E.galaxyDensity, tint = E.starTint, u = skyMat.uniforms;
      u.uBg.value.set(E.bg[0], E.bg[1], E.bg[2]);
      u.uTint.value.set(tint[0], tint[1], tint[2]);
      u.uMW.value = sd * Math.sqrt(U.clamp(gd * 1.5, 0, 1));
      u.uNeb.value = E.nebulaDensity * 1.5;
      u.uGlow.value = E.glow < 0.1 ? 0 : U.clamp((E.glow - 0.1) / 0.6, 0, 1);       // sena epokers svaga "glow" är inget plasma
      u.uCmb.value = E.cmb; u.uChaos.value = E.chaos; u.uT.value = plasmaT; u.uStretch.value = pal[5];
      u.uPal.value.set(pal[0], pal[1], pal[2], pal[3]);
      u.uCamOff.value.copy(P.position).multiplyScalar(0.0012);
      u.uFwd.value.copy(P.forward);

      var su = starMat.uniforms;
      su.uDensity.value = sd; su.uPx.value = px; su.uTime.value = t % 628.3; su.uHot.value = hot;
      su.uGain.value = sd <= 0.001 ? 0 : Math.max(0.5 + 0.5 * Math.min(1, sd * 1.4), hot) * (1 + hot * 0.3);
      su.uTint.value.set(tint[0], tint[1], tint[2]);
      var gu = galMat.uniforms;
      gu.uDensity.value = gd; gu.uPx.value = px; gu.uGain.value = gd <= 0.001 ? 0 : 0.7 + 0.3 * gd;
      gu.uTint.value.set(tint[0], tint[1], tint[2]);

      // rymdstoft: fartstreck i kamerans rymd
      var du = dustMat.uniforms, L = DUST_L, cp = cam.position;
      du.uCamMod.value.set(((cp.x % L) + L) % L, ((cp.y % L) + L) % L, ((cp.z % L) + L) % L);
      streakT = U.damp(streakT, P.boosting ? 0.06 : 0.035, 4, dt);
      tmpQ.copy(cam.quaternion).invert();
      du.uVelView.value.copy(P.velocity).applyQuaternion(tmpQ).multiplyScalar(streakT);
      du.uRes.value.copy(res);
      var want = (0.10 + 0.90 * U.clamp(sd * 1.2 + E.nebulaDensity * 0.6 + E.glow * 0.5, 0, 1)) * (0.18 + 0.82 * U.clamp((P.speed - 4) / 110, 0, 1)) * (P.boosting ? 1.25 : 0.85);
      dustAmt = U.damp(dustAmt, want, 5, dt);
      du.uAmt.value = dustAmt; dustMesh.visible = dustAmt > 0.004;
      du.uCol.value.set(0.55 + 0.35 * tint[0], 0.62 + 0.3 * tint[1], 0.75 + 0.25 * tint[2]);
    }
  });
})();
