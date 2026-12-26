/* Hyperrealm — drones.js  (modul-id 'drones')  →  window.HR.drones
   De synliga kropparna för allt spelaren bygger i kategorierna drone, robot och swarm (HR.units).
   Håller ingen egen speldata utom svärmstorleken för självväxande svärmar: allt annat läses ur HR.units.

   FLYGLÄGE   Enheterna eskorterar skeppet i lösa banor runt synfältets kant (anpassas efter bildformat).
              Order (HR.units.command):  follow/recall = eskort · formation = platser enligt HR.units.formation()
              scan/explore = spanar framför skeppet och märker ut oupptäckta objekt (ring + toast, ingen HR.discover)
              mine = pendlar med stråle mellan närmaste kropp (planet/asteroid inom 350 enh) eller en drivande
              malmklump som modulen själv lägger ut · guard = sköld uppe vid flanken · relay = parkerar i världen
              med synlig länk till skeppet. Byggarroller (reparationsdrönare, klätterspindel) svetsar på skrovet.
   GÅ-LÄGE    Högst 4 markrobotar + 2 svävande drönare följer spelaren i platsens lokala rum längs spelarens
              egna spår (inga kolliderare, blockerar inga dörrar). I platsen 'ship' stannar de största utanför.
              I öppna, skeppsfästa platser (t.ex. skrovet) syns flygeskorten kvar runt skeppet.
   UI         Tryck på en enhet (flyg eller till fots) -> kommandokort i HR.ui.side: döp om, order, skrota,
              bläddra. Knappen "Alla enheter" öppnar byggpanelens flik "Mina enheter" (HR.build.open('units')).

   API   HR.drones.visible() -> [{uid, bp, name, category, mode:'flight'|'walk', swarm, position:Vector3 (värld)}]
         HR.drones.focus(uid) -> bool     markerar enheten och öppnar kommandokortet (null = stäng)
         HR.drones.swarmSize(uid) -> antal enheter i en svärm (växer för Von Neumann-svärmen)
         HR.drones.stats() -> { bodies, swarms, motes, stowed, drawCalls, ms }   (ms = medelkostnad per bildruta)
   Händelser som sänds:  'drones:found' {entity, unit}   'drones:grow' {unit, size}   'drones:select' {unit|null}
   Lyssnar: 'ready' 'unit:added' 'unit:removed' 'unit:command' 'unit:changed' 'units:formation'
            'place:enter' 'place:exit' 'mode' 'tap'
   Sparas: HR.save 'drones' = { vn:{uid:antal}, seen:{ritnings-id:1} }
   Ritanrop: 2 per synlig kropp (kropp + additivt lager), 1 per svärm (+1 för sensornätets trådar),
             + strålar 1, gnistor 1, malmklump 1. Tak: 24 kroppar (16 på pekskärm) + 4 svärmar.           */
(function () {
  'use strict';
  var HR = window.HR; if (!HR || !HR.THREE) return;
  var THREE = HR.THREE, U = HR.util, LOW = !!HR.lowPower;
  var MAX_BODIES = LOW ? 16 : 24, MAX_SWARMS = 4, TAU = Math.PI * 2;
  var CATS = { drone: 1, robot: 1, swarm: 1 };
  function fail(w, e) { if (HR.fail) HR.fail('drones:' + w, e); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function hash01(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  // =====================================================================================================
  // shaders
  // =====================================================================================================
  var shared = {
    uTime: { value: 0 }, uLight: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() }, uUp: { value: new THREE.Vector3(0, 1, 0) },
    uSky: { value: new THREE.Color(0.2, 0.24, 0.34) }, uGround: { value: new THREE.Color(0.05, 0.05, 0.07) }, uKey: { value: new THREE.Color(1.0, 0.96, 0.88) },
    uPx: { value: 600 }
  };
  var BODY_VS = [
    'attribute vec3 aCol; attribute vec2 aFx; attribute vec4 aLimb; attribute vec2 aAnim;',
    'uniform float uGait, uWalk, uTime;',
    'varying vec3 vN, vC, vW, vO; varying vec2 vFx;',
    '#include <fog_pars_vertex>',
    'void main(){',
    '  vec3 p = position, n = normal;',
    '  if (aAnim.x != 0.0) {',
    '    vec3 q = p - aLimb.xyz; float ph = uGait + aLimb.w;',
    '    if (aAnim.y < 0.5) { float a = aAnim.x * sin(ph) * uWalk, c = cos(a), s = sin(a);',
    '      q = vec3(q.x, q.y*c - q.z*s, q.y*s + q.z*c); n = vec3(n.x, n.y*c - n.z*s, n.y*s + n.z*c); }',
    '    else if (aAnim.y < 1.5) { float a = aAnim.x * sin(ph) * uWalk, c = cos(a), s = sin(a);',
    '      q = vec3(q.x*c + q.z*s, q.y, -q.x*s + q.z*c); n = vec3(n.x*c + n.z*s, n.y, -n.x*s + n.z*c);',
    '      q.y += max(0.0, cos(ph)) * abs(aAnim.x) * 0.45 * length(q.xz) * uWalk; }',
    '    else { float a = uTime * aAnim.x + aLimb.w, c = cos(a), s = sin(a);',
    '      q = vec3(q.x*c + q.z*s, q.y, -q.x*s + q.z*c); n = vec3(n.x*c + n.z*s, n.y, -n.x*s + n.z*c); }',
    '    p = aLimb.xyz + q;',
    '  }',
    '  vO = p; vC = aCol; vFx = aFx;',
    '  vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * n);',
    '  vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;',
    '  #include <fog_vertex>',
    '}'].join('\n');
  var BODY_FS = [
    'uniform vec3 uLight, uUp, uSky, uGround, uKey, uGlow; uniform vec2 uH;',
    'uniform float uTime, uBuild, uSel, uDetail, uLights;',
    'varying vec3 vN, vC, vW, vO; varying vec2 vFx;',
    '#include <fog_pars_fragment>',
    'float h3(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }',
    'void main(){',
    '  float hh = (vO.y - uH.x) / max(uH.y - uH.x, 0.001), edge = uBuild * 1.2 - 0.1;',
    '  if (hh > edge + 0.02 * sin(vO.x * 60.0 + vO.z * 47.0)) discard;',
    '  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;',
    '  vec3 V = normalize(cameraPosition - vW);',
    '  float nl = dot(N, uLight), dif = max(nl * 0.8 + 0.2, 0.0); dif *= dif;',
    '  vec3 amb = mix(uGround, uSky, dot(N, uUp) * 0.5 + 0.5);',
    '  vec3 g = vO * uDetail, f = abs(fract(g) - 0.5);',
    '  float ln = smoothstep(0.0, 0.035, min(min(f.x, f.y), f.z));',
    '  float grime = h3(floor(g * 2.0)) * 0.16 + h3(floor(vO * uDetail * 23.0)) * 0.08;',
    '  vec3 base = vC * (0.86 - grime) * mix(0.55, 1.0, ln);',
    '  float sp = pow(max(dot(N, normalize(uLight + V)), 0.0), 36.0) * step(0.0, nl);',
    '  float fr = pow(1.0 - max(dot(N, V), 0.0), 3.0);',
    '  vec3 col = base * (amb + uKey * dif * 0.8) + uKey * sp * 0.3 * ln + fr * (uSky * 0.4 + uGlow * 0.1);',
    '  col = col / (1.0 + dot(col, vec3(0.3333)) * 0.75);',
    '  if (vFx.x > 0.0) {',
    '    float bl = 1.0;',
    '    if (vFx.y > 1.0) bl = 0.35 + 0.65 * step(0.45, fract(uTime * 9.0 + vFx.y * 3.7) * fract(uTime * 2.3 + vFx.y));',
    '    else if (vFx.y > 0.0) bl = 0.12 + 0.88 * step(0.72, fract(uTime * 0.9 + vFx.y));',
    '    col = mix(col * 0.3, vC * vFx.x * bl, uLights) + vC * 0.06;',
    '  }',
    '  col += uGlow * smoothstep(edge - 0.12, edge, hh) * 3.0 * step(uBuild, 0.999);',
    '  col += uGlow * uSel * (fr * 1.6 + 0.10) * (0.7 + 0.3 * sin(uTime * 6.0));',
    '  gl_FragColor = vec4(col, 1.0);',
    '  #include <fog_fragment>',
    '}'].join('\n');
  var FX_VS = [
    'attribute vec3 aCol; attribute vec4 aCS; attribute float aKind;',
    'varying vec3 vC; varying vec2 vUv; varying float vK;',
    'void main(){',
    '  vUv = uv; vC = aCol; vK = aKind;',
    '  vec4 mv;',
    '  if (aCS.w > 0.0) { mv = modelViewMatrix * vec4(aCS.xyz, 1.0); mv.xy += (uv - 0.5) * aCS.w * length(modelMatrix[0].xyz); }',
    '  else mv = modelViewMatrix * vec4(position, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '}'].join('\n');
  var FX_FS = [
    'uniform float uTime, uPower, uShield, uFade;',
    'varying vec3 vC; varying vec2 vUv; varying float vK;',
    'void main(){',
    '  vec2 p = vUv * 2.0 - 1.0; float r = length(p), a = 0.0;',
    '  if (vK < 0.5) { a = pow(max(0.0, 1.0 - r), 2.4); }',
    '  else if (vK < 1.5) { float an = atan(p.y, p.x);',
    '    a = smoothstep(1.0, 0.93, r) * (0.07 + 0.2 * pow(0.5 + 0.5 * sin(an * 2.0 + uTime * 41.0), 3.0)) + smoothstep(0.08, 0.0, abs(r - 0.93)) * 0.14; a *= 0.4 + 0.6 * uPower; }',
    '  else if (vK < 2.5) { float x = abs(p.x), w = mix(1.0, 0.12, vUv.y);',
    '    a = pow(max(0.0, 1.0 - x / w), 1.6) * pow(1.0 - vUv.y, 1.4) * (0.75 + 0.25 * sin(uTime * 53.0 + vUv.y * 20.0)) * uPower; }',
    '  else if (vK < 3.5) { vec2 h = p * 4.5; h.x += 0.5 * floor(mod(h.y, 2.0)); vec2 c = abs(fract(h) - 0.5);',
    '    a = (smoothstep(0.38, 0.5, max(c.x, c.y)) * 0.55 + 0.1 + smoothstep(0.75, 1.0, r) * 0.7) * smoothstep(1.0, 0.96, r) * uShield * (0.75 + 0.25 * sin(uTime * 3.0 - r * 6.0)); }',
    '  else { float x = abs(p.x), w = mix(0.14, 1.0, vUv.y);',
    '    a = max(0.0, 1.0 - x / w) * pow(1.0 - vUv.y, 1.8) * 0.5; }',
    '  gl_FragColor = vec4(vC * a * uFade * 0.5, 1.0);',
    '}'].join('\n');
  var SW_VS = [
    'attribute float aSeed; attribute float aBorn;',
    'uniform float uTime, uPx, uSize, uBuild;',
    'varying float vS, vFl;',
    'void main(){',
    '  vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;',
    '  vFl = exp(-max(uTime - aBorn, 0.0) * 1.1); vS = aSeed;',
    '  float sz = uSize * (0.7 + 0.6 * fract(aSeed * 7.13)) * (1.0 + vFl * 1.6) * uBuild * length(modelMatrix[0].xyz);',
    '  gl_PointSize = clamp(sz * uPx / max(-mv.z, 0.1), 1.8, 56.0);',
    '}'].join('\n');
  var SW_FS = [
    'uniform vec3 uBase, uGlow; uniform float uTime, uShape, uSel;',
    'varying float vS, vFl;',
    'void main(){',
    '  vec2 p = gl_PointCoord * 2.0 - 1.0; float a = uTime * (0.6 + fract(vS * 3.7) * 2.4) + vS * 40.0, c = cos(a), s = sin(a);',
    '  if (uShape > 0.5 && uShape < 1.5) { a = vS * 6.0; c = cos(a); s = sin(a); }',
    '  p = vec2(p.x * c - p.y * s, p.x * s + p.y * c);',
    '  float d;',
    '  if (uShape < 0.5) d = max(abs(p.x) * 0.866 + p.y * 0.5, -p.y) - 0.42;',
    '  else if (uShape < 1.5) d = max(abs(p.x), abs(p.y)) - 0.6;',
    '  else if (uShape < 2.5) d = abs(p.x) * 0.8 + abs(p.y) - 0.8;',
    '  else d = max(abs(p.x) * 0.866 + abs(p.y) * 0.5, abs(p.y)) - 0.7;',
    '  if (d > 0.0) discard;',
    '  float shade = 0.5 + 0.5 * p.y, core = smoothstep(0.42, 0.0, length(p));',
    '  float bl = pow(0.5 + 0.5 * sin(uTime * (1.5 + fract(vS * 9.1) * 3.0) + vS * 60.0), 6.0);',
    '  vec3 col = uBase * (0.25 + 0.75 * shade) + uGlow * (core * (0.55 + 1.7 * bl) + vFl * 2.5 + uSel * 0.5);',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'].join('\n');
  var BEAM_VS = 'attribute vec4 aCol; varying vec4 vC; varying vec2 vUv; void main(){ vC = aCol; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  var BEAM_FS = 'uniform float uTime; varying vec4 vC; varying vec2 vUv; void main(){ float x = 1.0 - abs(vUv.x * 2.0 - 1.0); float a = pow(x, 2.2) * (0.6 + 0.4 * sin(vUv.y * 2.2 - uTime * 22.0)) + pow(x, 9.0) * 0.8; gl_FragColor = vec4(vC.rgb * a * vC.a, 1.0); }';
  var SPARK_VS = 'attribute vec4 aCol; uniform float uPx; varying vec4 vC; void main(){ vC = aCol; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(0.16 * uPx / max(-mv.z, 0.1), 1.5, 9.0) * (0.4 + 0.6 * aCol.a); }';
  var SPARK_FS = 'varying vec4 vC; void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float a = max(0.0, 1.0 - dot(p, p)); gl_FragColor = vec4(vC.rgb * a * vC.a * 1.6, 1.0); }';

  var bodyProto = null, fxProto = null;
  function bodyMaterial(glow, detail) {
    if (!bodyProto) bodyProto = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uTime: { value: 0 }, uLight: { value: null }, uUp: { value: null }, uSky: { value: null }, uGround: { value: null }, uKey: { value: null },
        uGlow: { value: new THREE.Color(1, 1, 1) }, uH: { value: new THREE.Vector2(0, 1) }, uGait: { value: 0 }, uWalk: { value: 0 },
        uBuild: { value: 1 }, uSel: { value: 0 }, uDetail: { value: 4 }, uLights: { value: 1 } }]),
      vertexShader: BODY_VS, fragmentShader: BODY_FS, fog: true, side: THREE.DoubleSide });
    var m = bodyProto.clone(), u = m.uniforms;
    u.uTime = shared.uTime; u.uLight = shared.uLight; u.uUp = shared.uUp; u.uSky = shared.uSky; u.uGround = shared.uGround; u.uKey = shared.uKey;
    u.uGlow.value.set(glow); u.uDetail.value = detail;
    return m;
  }
  function fxMaterial() {
    if (!fxProto) fxProto = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPower: { value: 0.6 }, uShield: { value: 0 }, uFade: { value: 1 } },
      vertexShader: FX_VS, fragmentShader: FX_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    var m = fxProto.clone(); m.uniforms.uTime = shared.uTime; return m;
  }

  // =====================================================================================================
  // geometribyggare: allt slås ihop till EN geometri per kropp (+ en för det additiva lagret)
  // =====================================================================================================
  var _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(),
    _n3 = new THREE.Matrix3(), _c = new THREE.Color(), _q2 = new THREE.Quaternion(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), UPV = new THREE.Vector3(0, 1, 0);
  function Builder() { this.P = []; this.N = []; this.C = []; this.F = []; this.L = []; this.A = []; this.limb = null; }
  // limb = [pivotX, pivotY, pivotZ, fas, amplitud, axel]   axel 0 = sväng kring X (ben/armar), 1 = kring Y + lyft (spindelben), 2 = snurra kring Y
  Builder.prototype.add = function (geo, x, y, z, col, o) {
    o = o || {}; var g = geo.index ? geo.toNonIndexed() : geo;
    if (o.q) _q.copy(o.q); else if (o.r) { _e.set(o.r[0], o.r[1], o.r[2]); _q.setFromEuler(_e); } else _q.set(0, 0, 0, 1);
    var s = o.s; if (s == null) _s.set(1, 1, 1); else if (typeof s === 'number') _s.set(s, s, s); else _s.set(s[0], s[1], s[2]);
    _m4.compose(_v.set(x, y, z), _q, _s); _n3.getNormalMatrix(_m4);
    var pa = g.attributes.position, na = g.attributes.normal, e = o.e || 0, bl = o.bl || 0, L = o.limb || this.limb; _c.set(col);
    for (var i = 0; i < pa.count; i++) {
      _v.fromBufferAttribute(pa, i).applyMatrix4(_m4); this.P.push(_v.x, _v.y, _v.z);
      _v.fromBufferAttribute(na, i).applyMatrix3(_n3).normalize(); this.N.push(_v.x, _v.y, _v.z);
      this.C.push(_c.r, _c.g, _c.b); this.F.push(e, bl);
      if (L) { this.L.push(L[0], L[1], L[2], L[3]); this.A.push(L[4], L[5] || 0); } else { this.L.push(0, 0, 0, 0); this.A.push(0, 0); }
    }
    if (g !== geo) g.dispose(); geo.dispose();
    return this;
  };
  Builder.prototype.strut = function (x0, y0, z0, x1, y1, z1, th, col, o) {   // balk mellan två punkter
    _a.set(x1 - x0, y1 - y0, z1 - z0); var len = _a.length() || 0.001; _a.multiplyScalar(1 / len); _q2.setFromUnitVectors(UPV, _a);
    o = o || {}; o.q = _q2;
    return this.add(o.round ? new THREE.CylinderGeometry(th * 0.5, th * 0.5, len, 7) : new THREE.BoxGeometry(th, len, o.w || th), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, col, o);
  };
  Builder.prototype.build = function () {
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('aCol', new THREE.Float32BufferAttribute(this.C, 3)); g.setAttribute('aFx', new THREE.Float32BufferAttribute(this.F, 2));
    g.setAttribute('aLimb', new THREE.Float32BufferAttribute(this.L, 4)); g.setAttribute('aAnim', new THREE.Float32BufferAttribute(this.A, 2));
    g.computeBoundingBox(); g.computeBoundingSphere(); g.boundingSphere.radius *= 1.25;
    return g;
  };
  function FxB() { this.P = []; this.C = []; this.UV = []; this.CS = []; this.K = []; }
  var QUV = [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1];
  FxB.prototype.quad = function (p, col, k, kind, cs) {   // p = 4 hörn (12 tal): 00, 10, 11, 01
    _c.set(col); var idx = [0, 1, 2, 0, 2, 3];
    for (var i = 0; i < 6; i++) { var j = idx[i] * 3; this.P.push(p[j], p[j + 1], p[j + 2]); this.C.push(_c.r * k, _c.g * k, _c.b * k); this.UV.push(QUV[i * 2], QUV[i * 2 + 1]); this.K.push(kind); this.CS.push(cs ? cs[0] : 0, cs ? cs[1] : 0, cs ? cs[2] : 0, cs ? cs[3] : 0); }
    return this;
  };
  FxB.prototype.halo = function (x, y, z, size, col, k) { return this.quad([x, y, z, x, y, z, x, y, z, x, y, z], col, k == null ? 1 : k, 0, [x, y, z, size]); };
  FxB.prototype.disc = function (x, y, z, r, col, k, kind, facing) {   // facing 'y' (liggande) eller 'z' (stående, mot -Z)
    var p = facing === 'z' ? [x - r, y - r, z, x + r, y - r, z, x + r, y + r, z, x - r, y + r, z] : [x - r, y, z - r, x + r, y, z - r, x + r, y, z + r, x - r, y, z + r];
    return this.quad(p, col, k == null ? 1 : k, kind == null ? 1 : kind);
  };
  FxB.prototype.flame = function (x, y, z, dx, dy, dz, len, rad, col, k, kind) {   // två korsade plan längs (dx,dy,dz)
    _a.set(dx, dy, dz).normalize(); _b.set(0, 1, 0); if (Math.abs(_a.y) > 0.9) _b.set(1, 0, 0);
    var s1 = new THREE.Vector3().crossVectors(_a, _b).normalize(), s2 = new THREE.Vector3().crossVectors(_a, s1).normalize();
    var ex = x + _a.x * len, ey = y + _a.y * len, ez = z + _a.z * len, ss = [s1, s2];
    for (var i = 0; i < 2; i++) { var s = ss[i];
      this.quad([x - s.x * rad, y - s.y * rad, z - s.z * rad, x + s.x * rad, y + s.y * rad, z + s.z * rad, ex + s.x * rad, ey + s.y * rad, ez + s.z * rad, ex - s.x * rad, ey - s.y * rad, ez - s.z * rad], col, k == null ? 1 : k, kind == null ? 2 : kind); }
    return this;
  };
  FxB.prototype.build = function () {
    if (!this.P.length) return null;
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('aCol', new THREE.Float32BufferAttribute(this.C, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.UV, 2)); g.setAttribute('aCS', new THREE.Float32BufferAttribute(this.CS, 4));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.K, 1));
    return g;
  };
  function box(w, h, d) { return new THREE.BoxGeometry(w, h, d); }
  function cyl(rt, rb, h, seg, open) { return new THREE.CylinderGeometry(rt, rb, h, seg || 12, 1, !!open); }
  function sph(r, w, h) { return new THREE.SphereGeometry(r, w || 14, h || 10); }
  function tor(R, r, seg) { return new THREE.TorusGeometry(R, r, 6, seg || 18); }
  function cone(r, h, seg) { return new THREE.ConeGeometry(r, h, seg || 10); }
  function shade(col, k) { var c = new THREE.Color(col); return c.multiplyScalar(k); }
  function mixc(a, b, k) { return new THREE.Color(a).lerp(new THREE.Color(b), k); }
  var HX = Math.PI / 2, DARK = 0x14171c, STEEL = 0x596270, HAZ = 0xf2c230, RED = 0xff3030, GREEN = 0x30ff6a;

  // =====================================================================================================
  // modeller. Meter, näsan mot -Z. Drönare: origo i mitten. Markrobotar: fötterna på y = 0.
  // =====================================================================================================
  var MODELS = {};
  MODELS.spanardronare = function (b, f, S, base, glow) {            // smal fyrrotorig spanare med stort öga
    var a = S * 0.42, i, sx, sz;
    b.add(sph(S * 0.2), 0, 0, -S * 0.02, base, { s: [1, 0.5, 1.7] });
    b.add(sph(S * 0.13), 0, S * 0.055, -S * 0.1, 0x0d131c, { s: [1, 0.6, 1.4] });
    b.strut(-a, S * 0.02, -a, a, S * 0.02, a, S * 0.05, shade(base, 0.6)); b.strut(a, S * 0.02, -a, -a, S * 0.02, a, S * 0.05, shade(base, 0.6));
    for (i = 0; i < 4; i++) { sx = i & 1 ? 1 : -1; sz = i & 2 ? 1 : -1;
      b.add(tor(S * 0.2, S * 0.02), sx * a, S * 0.05, sz * a, DARK, { r: [HX, 0, 0] });
      b.add(cyl(S * 0.035, S * 0.045, S * 0.09, 8), sx * a, S * 0.03, sz * a, STEEL);
      f.disc(sx * a, S * 0.07, sz * a, S * 0.19, glow, 0.9, 1); }
    b.add(tor(S * 0.085, S * 0.025, 14), 0, -S * 0.03, -S * 0.3, DARK);
    b.add(sph(S * 0.07), 0, -S * 0.03, -S * 0.31, glow, { e: 2.4 });
    b.strut(0, S * 0.02, S * 0.2, 0, S * 0.05, S * 0.62, S * 0.035, shade(base, 0.8));
    b.add(box(S * 0.015, S * 0.16, S * 0.12), 0, S * 0.12, S * 0.58, base);
    b.add(sph(S * 0.022, 6, 5), -a, S * 0.09, -a - S * 0.2, RED, { e: 2.5, bl: 0.2 }); b.add(sph(S * 0.022, 6, 5), a, S * 0.09, -a - S * 0.2, GREEN, { e: 2.5, bl: 0.7 });
    b.add(sph(S * 0.02, 6, 5), 0, S * 0.21, S * 0.58, 0xffffff, { e: 3, bl: 0.45 });
    b.strut(-S * 0.12, -S * 0.12, -S * 0.15, -S * 0.12, -S * 0.12, S * 0.18, S * 0.02, STEEL, { round: 1 }); b.strut(S * 0.12, -S * 0.12, -S * 0.15, S * 0.12, -S * 0.12, S * 0.18, S * 0.02, STEEL, { round: 1 });
    f.halo(0, -S * 0.03, -S * 0.33, S * 0.75, glow, 0.8); f.flame(0, 0, S * 0.3, 0, -0.2, 1, S * 0.5, S * 0.07, glow, 0.9);
  };
  MODELS.foljeoga = function (b, f, S, base, glow) {                  // litet svävande klot: ett enda stort öga och en lampa
    var R = S * 0.5;
    b.add(sph(R, 18, 12), 0, 0, 0, base);
    b.add(cyl(R * 1.01, R * 1.01, R * 0.16, 18), 0, 0, 0, STEEL);
    b.add(cyl(R * 0.62, R * 0.7, R * 0.2, 16), 0, 0, -R * 0.86, 0x0a0d12, { r: [HX, 0, 0] });
    b.add(tor(R * 0.42, R * 0.07, 14), 0, 0, -R * 0.98, mixc(glow, 0xffffff, 0.3), { e: 1.5 });
    b.add(sph(R * 0.26), 0, 0, -R * 0.95, 0xffffff, { e: 2.8 });
    b.add(tor(R * 1.55, R * 0.05, 26), 0, 0, 0, glow, { r: [HX + 0.35, 0, 0.2], e: 1.3, limb: [0, 0, 0, 0, 0.8, 2] });
    b.add(cone(R * 0.3, R * 0.4, 8), 0, -R * 1.05, -R * 0.2, STEEL, { r: [Math.PI, 0, 0] });
    b.add(sph(R * 0.2, 8, 6), 0, -R * 1.2, -R * 0.2, glow, { e: 2.6 });
    for (var i = 0; i < 3; i++) { var an = i * TAU / 3 + 0.5; b.add(box(R * 0.06, R * 0.5, R * 0.4), Math.sin(an) * R * 0.95, R * 0.25, Math.cos(an) * R * 0.95 + R * 0.1, shade(base, 0.7), { r: [0, an, 0] }); }
    f.halo(0, 0, -R * 1.0, S * 2.6, glow, 0.75); f.halo(0, -R * 1.2, -R * 0.2, S * 1.6, glow, 0.5);
    f.flame(0, -R * 1.2, -R * 0.2, 0, -0.75, -1, S * 3.2, S * 1.1, glow, 0.55, 4);
  };
  MODELS.gruvdronare = function (b, f, S, base, glow) {               // tung låda med kåpade rotorer, lastbinge och gripklo
    var i, sx, sz, a = S * 0.44;
    b.add(box(S * 0.5, S * 0.26, S * 0.66), 0, 0, 0, base);
    b.add(box(S * 0.4, S * 0.08, S * 0.4), 0, S * 0.16, -S * 0.1, shade(base, 0.55));
    for (i = 0; i < 6; i++) b.add(box(S * 0.512, S * 0.05, S * 0.055), 0, -S * 0.07, -S * 0.3 + i * S * 0.11, i & 1 ? DARK : HAZ, { r: [0, 0, 0] });
    b.add(box(S * 0.44, S * 0.2, S * 0.03), 0, S * 0.22, S * 0.33, shade(base, 0.7)); b.add(box(S * 0.03, S * 0.2, S * 0.26), -S * 0.22, S * 0.22, S * 0.2, shade(base, 0.7)); b.add(box(S * 0.03, S * 0.2, S * 0.26), S * 0.22, S * 0.22, S * 0.2, shade(base, 0.7));
    b.add(sph(S * 0.09, 6, 5), -S * 0.07, S * 0.2, S * 0.2, 0x6b4a2c); b.add(sph(S * 0.075, 6, 5), S * 0.08, S * 0.22, S * 0.22, 0x7a5a3a); b.add(sph(S * 0.05, 6, 5), 0.0, S * 0.27, S * 0.15, glow, { e: 0.9 });
    for (i = 0; i < 4; i++) { sx = i & 1 ? 1 : -1; sz = i & 2 ? 1 : -1;
      b.add(cyl(S * 0.21, S * 0.21, S * 0.12, 14, true), sx * a, S * 0.04, sz * a, DARK);
      b.add(tor(S * 0.21, S * 0.022, 14), sx * a, S * 0.1, sz * a, HAZ, { r: [HX, 0, 0] });
      b.strut(sx * S * 0.22, S * 0.03, sz * S * 0.26, sx * a, S * 0.03, sz * a, S * 0.06, STEEL);
      b.add(cyl(S * 0.04, S * 0.04, S * 0.1, 8), sx * a, S * 0.04, sz * a, STEEL);
      f.disc(sx * a, S * 0.06, sz * a, S * 0.2, glow, 0.8, 1); }
    b.add(cyl(S * 0.11, S * 0.13, S * 0.12, 12), 0, 0, -S * 0.36, DARK, { r: [HX, 0, 0] });
    b.add(cyl(S * 0.085, S * 0.085, S * 0.03, 12), 0, 0, -S * 0.425, glow, { r: [HX, 0, 0], e: 2.6 });
    b.strut(0, -S * 0.13, -S * 0.05, 0, -S * 0.32, -S * 0.12, S * 0.07, STEEL, { round: 1 });
    b.add(sph(S * 0.055, 8, 6), 0, -S * 0.33, -S * 0.12, glow, { e: 1.4 });
    for (i = 0; i < 3; i++) { var an = i * TAU / 3; b.strut(Math.sin(an) * S * 0.04, -S * 0.34, -S * 0.12 + Math.cos(an) * S * 0.04, Math.sin(an) * S * 0.16, -S * 0.5, -S * 0.12 + Math.cos(an) * S * 0.16, S * 0.035, DARK); b.add(cone(S * 0.025, S * 0.1, 5), Math.sin(an) * S * 0.14, -S * 0.56, -S * 0.12 + Math.cos(an) * S * 0.14, STEEL, { r: [Math.PI, 0, 0] }); }
    b.add(sph(S * 0.03, 6, 5), -S * 0.2, S * 0.22, -S * 0.26, glow, { e: 2.6, bl: 0.3 }); b.add(sph(S * 0.03, 6, 5), S * 0.2, S * 0.22, -S * 0.26, glow, { e: 2.6, bl: 0.8 });
    f.halo(0, 0, -S * 0.44, S * 0.8, glow, 0.8); f.flame(-S * 0.15, -S * 0.13, S * 0.2, 0, -1, 0.3, S * 0.4, S * 0.08, glow, 0.8); f.flame(S * 0.15, -S * 0.13, S * 0.2, 0, -1, 0.3, S * 0.4, S * 0.08, glow, 0.8);
  };
  MODELS.reladronare = function (b, f, S, base, glow) {               // platt skiva med snurrande parabol, sprötantenn och solpaneler
    var R = S * 0.5, piv = [0, R * 0.3, 0, 0, 0.7, 2];
    b.add(cyl(R, R, S * 0.07, 24), 0, 0, 0, base);
    b.add(cyl(R, R * 0.55, S * 0.1, 24), 0, -S * 0.085, 0, shade(base, 0.7));
    b.add(tor(R * 0.93, S * 0.018, 28), 0, -S * 0.05, 0, glow, { r: [HX, 0, 0], e: 2.2 });
    b.add(cyl(R * 0.3, R * 0.36, S * 0.06, 14), 0, S * 0.06, 0, STEEL);
    b.add(cyl(R * 0.62, R * 0.1, S * 0.16, 18, true), 0, S * 0.24, 0, mixc(base, 0xffffff, 0.3), { r: [0.3, 0, 0], limb: piv });
    b.strut(0, S * 0.18, 0, 0, S * 0.36, S * 0.09, S * 0.02, STEEL, { limb: piv });
    b.add(sph(S * 0.035, 8, 6), 0, S * 0.37, S * 0.1, glow, { e: 2.4, limb: piv });
    b.strut(R * 0.62, 0, R * 0.3, R * 0.7, S * 0.85, R * 0.36, S * 0.018, STEEL, { round: 1 });
    b.add(sph(S * 0.03, 6, 5), R * 0.7, S * 0.87, R * 0.36, glow, { e: 3, bl: 0.5 });
    for (var sx = -1; sx <= 1; sx += 2) {
      b.strut(sx * R, 0, 0, sx * R * 1.25, 0, 0, S * 0.03, STEEL);
      b.add(box(S * 0.55, S * 0.012, S * 0.3), sx * (R * 1.25 + S * 0.275), 0, 0, 0x1a3a8a);
      b.add(box(S * 0.56, S * 0.004, S * 0.012), sx * (R * 1.25 + S * 0.275), S * 0.009, 0, 0x9fc4ff, { e: 0.9 });
      b.add(box(S * 0.012, S * 0.02, S * 0.31), sx * (R * 1.25 + S * 0.55), 0, 0, STEEL); }
    f.halo(R * 0.7, S * 0.87, R * 0.36, S * 0.6, glow, 0.9); f.halo(0, -S * 0.1, 0, S * 1.5, glow, 0.35);
    f.flame(0, -S * 0.13, 0, 0, -1, 0, S * 0.35, S * 0.14, glow, 0.6);
  };
  MODELS.reparationsdronare = function (b, f, S, base, glow) {        // gult klot med två verktygsarmar: klo och svets
    var R = S * 0.5, i;
    b.add(sph(R, 18, 12), 0, 0, 0, base);
    b.add(cyl(R * 1.01, R * 1.01, R * 0.24, 18), 0, -R * 0.1, 0, DARK);
    b.add(sph(R * 0.5, 12, 8), 0, R * 0.22, -R * 0.62, 0x0b1018, { s: [1.5, 0.55, 0.8] });
    b.add(box(R * 0.9, R * 0.1, R * 0.05), 0, R * 0.22, -R * 0.99, 0x9fe0ff, { e: 2.0 });
    b.add(box(R * 0.5, R * 0.16, R * 0.4), 0, R * 0.95, R * 0.1, STEEL); b.add(sph(R * 0.09, 6, 5), 0, R * 1.1, R * 0.1, 0xff8c1a, { e: 2.6, bl: 0.4 });
    for (var sx = -1; sx <= 1; sx += 2) {
      b.add(sph(R * 0.22, 8, 6), sx * R * 0.85, -R * 0.15, -R * 0.35, STEEL);
      b.strut(sx * R * 0.85, -R * 0.15, -R * 0.35, sx * R * 0.95, -R * 0.75, -R * 1.0, R * 0.14, shade(base, 0.8));
      b.add(sph(R * 0.13, 6, 5), sx * R * 0.95, -R * 0.75, -R * 1.0, DARK);
      b.strut(sx * R * 0.95, -R * 0.75, -R * 1.0, sx * R * 0.6, -R * 0.55, -R * 1.65, R * 0.11, STEEL);
      if (sx < 0) { b.strut(-R * 0.6, -R * 0.55, -R * 1.65, -R * 0.72, -R * 0.45, -R * 1.95, R * 0.06, DARK); b.strut(-R * 0.6, -R * 0.55, -R * 1.65, -R * 0.45, -R * 0.68, -R * 1.95, R * 0.06, DARK); }
      else { b.add(cyl(R * 0.07, R * 0.1, R * 0.3, 8), R * 0.52, -R * 0.5, -R * 1.78, DARK, { r: [HX - 0.3, 0, 0.3] }); b.add(sph(R * 0.08, 6, 5), R * 0.47, -R * 0.46, -R * 1.95, 0xffffff, { e: 3.2, bl: 2.3 }); }
    }
    for (i = 0; i < 4; i++) { var ax = i & 1 ? 1 : -1, ay = i & 2 ? 1 : -1;
      b.add(cone(R * 0.2, R * 0.34, 8), ax * R * 0.55, ay * R * 0.55, R * 0.72, DARK, { r: [-HX, 0, 0] });
      f.flame(ax * R * 0.55, ay * R * 0.55, R * 0.85, 0, 0, 1, S * 0.6, S * 0.1, 0x8fd0ff, 0.9); }
    f.halo(R * 0.47, -R * 0.46, -R * 1.95, S * 1.3, 0xbfe4ff, 0.8); f.halo(0, R * 0.22, -R, S * 0.9, 0x9fe0ff, 0.4);
  };
  MODELS.kryobot = function (b, f, S, base, glow) {                   // lång nål med glödande smältspets och släpande kabel
    var r = S * 0.075, i;
    b.add(cyl(r, r, S * 0.62, 14), 0, 0, 0, base, { r: [HX, 0, 0] });
    for (i = 0; i < 4; i++) b.add(tor(r * 1.04, r * 0.16, 12), 0, 0, -S * 0.22 + i * S * 0.15, i === 0 ? glow : STEEL, i === 0 ? { e: 1.6 } : null);
    b.add(cone(r, S * 0.2, 14), 0, 0, -S * 0.41, mixc(glow, 0xfff0c0, 0.35), { r: [-HX, 0, 0], e: 2.3 });
    b.add(cyl(r * 1.15, r * 1.15, S * 0.03, 14), 0, 0, -S * 0.31, DARK, { r: [HX, 0, 0] });
    for (i = 0; i < 3; i++) { var an = i * TAU / 3; b.add(sph(r * 0.3, 6, 5), Math.sin(an) * r * 0.95, Math.cos(an) * r * 0.95, -S * 0.16, 0x9fe8ff, { e: 2.4 });
      b.add(box(r * 0.12, r * 1.3, S * 0.14), Math.sin(an) * r * 1.5, Math.cos(an) * r * 1.5, S * 0.24, shade(base, 0.65), { r: [0, 0, -an] }); }
    b.add(cone(r, S * 0.07, 12), 0, 0, S * 0.345, STEEL, { r: [HX, 0, 0] });
    var px = 0, py = 0, pz = S * 0.37;
    for (i = 0; i < 7; i++) { var nx = Math.sin(i * 1.3) * r * 0.9, ny = -i * r * 0.22 + Math.cos(i * 1.7) * r * 0.5, nz = pz + S * 0.09;
      b.strut(px, py, pz, nx, ny, nz, r * 0.28, i & 1 ? DARK : 0x2a2f38, { round: 1, limb: [0, 0, S * 0.37, i * 0.7, 0.1 + i * 0.025, 0] }); px = nx; py = ny; pz = nz; }
    f.halo(0, 0, -S * 0.5, S * 0.75, glow, 1.0); f.flame(0, 0, -S * 0.46, 0, 0, -1, S * 0.3, S * 0.07, glow, 1.0, 4); f.flame(0, 0, S * 0.36, 0, 0, 1, S * 0.3, S * 0.05, 0x8fd0ff, 0.7);
  };
  function bipedLegs(b, H, hipX, hipY, thighC, shinC, footC, thick, digi) {
    for (var sx = -1; sx <= 1; sx += 2) {
      b.limb = [sx * hipX, hipY, 0, sx < 0 ? 0 : Math.PI, 0.55, 0];
      var kz = digi ? -H * 0.07 : -H * 0.012, ky = hipY * 0.52;
      b.add(sph(thick * 0.75, 8, 6), sx * hipX, hipY, 0, STEEL);
      b.strut(sx * hipX, hipY, 0, sx * hipX, ky, kz, thick * 1.15, thighC, { w: thick * 1.3 });
      b.add(sph(thick * 0.62, 8, 6), sx * hipX, ky, kz, DARK);
      b.strut(sx * hipX, ky, kz, sx * hipX, H * 0.045, digi ? H * 0.03 : 0, thick * 0.9, shinC, { w: thick * 1.05 });
      b.add(box(thick * 1.5, H * 0.04, H * 0.14), sx * hipX, H * 0.02, -H * 0.025, footC);
    }
    b.limb = null;
  }
  MODELS.arbetare = function (b, f, H, base, glow) {                  // tvåbent arbetare: fyrkantig, ryggsäck, gripklor, gult visir
    var dk = shade(base, 0.45), sx;
    bipedLegs(b, H, H * 0.085, H * 0.5, base, dk, DARK, H * 0.062, false);
    b.add(box(H * 0.22, H * 0.08, H * 0.13), 0, H * 0.52, 0, DARK);
    b.add(cyl(H * 0.06, H * 0.07, H * 0.06, 10), 0, H * 0.58, 0, STEEL);
    b.add(box(H * 0.27, H * 0.22, H * 0.165), 0, H * 0.71, 0, base);
    b.add(box(H * 0.16, H * 0.05, H * 0.012), 0, H * 0.75, -H * 0.086, glow, { e: 1.7 });
    b.add(box(H * 0.16, H * 0.07, H * 0.012), 0, H * 0.67, -H * 0.086, DARK);
    for (var i = 0; i < 4; i++) b.add(box(H * 0.03, H * 0.012, H * 0.014), -H * 0.06 + i * H * 0.04, H * 0.67, -H * 0.09, i === 1 ? GREEN : i === 3 ? RED : 0x8fd0ff, { e: 1.6, bl: i === 3 ? 0.6 : 0 });
    b.add(box(H * 0.21, H * 0.24, H * 0.1), 0, H * 0.7, H * 0.13, dk);
    b.add(cyl(H * 0.035, H * 0.035, H * 0.2, 8), -H * 0.06, H * 0.7, H * 0.2, HAZ); b.add(cyl(H * 0.035, H * 0.035, H * 0.2, 8), H * 0.06, H * 0.7, H * 0.2, STEEL);
    b.strut(H * 0.08, H * 0.82, H * 0.14, H * 0.09, H * 1.0, H * 0.15, H * 0.01, STEEL, { round: 1 }); b.add(sph(H * 0.012, 6, 4), H * 0.09, H * 1.0, H * 0.15, glow, { e: 2.6, bl: 0.35 });
    b.add(cyl(H * 0.035, H * 0.04, H * 0.04, 8), 0, H * 0.84, 0, STEEL);
    b.add(box(H * 0.135, H * 0.105, H * 0.135), 0, H * 0.91, 0, base);
    b.add(box(H * 0.14, H * 0.02, H * 0.14), 0, H * 0.965, 0, dk);
    b.add(box(H * 0.115, H * 0.036, H * 0.016), 0, H * 0.915, -H * 0.068, glow, { e: 2.5 });
    for (sx = -1; sx <= 1; sx += 2) {
      b.limb = [sx * H * 0.17, H * 0.79, 0, sx < 0 ? Math.PI : 0, 0.45, 0];
      b.add(box(H * 0.085, H * 0.07, H * 0.11), sx * H * 0.175, H * 0.8, 0, HAZ);
      b.strut(sx * H * 0.18, H * 0.78, 0, sx * H * 0.19, H * 0.61, 0, H * 0.055, base);
      b.add(sph(H * 0.034, 8, 6), sx * H * 0.19, H * 0.6, 0, DARK);
      b.strut(sx * H * 0.19, H * 0.6, 0, sx * H * 0.19, H * 0.43, -H * 0.03, H * 0.048, dk);
      b.add(box(H * 0.014, H * 0.07, H * 0.03), sx * H * 0.172, H * 0.39, -H * 0.035, STEEL); b.add(box(H * 0.014, H * 0.07, H * 0.03), sx * H * 0.208, H * 0.39, -H * 0.035, STEEL);
    }
    b.limb = null;
    f.halo(0, H * 0.915, -H * 0.08, H * 0.3, glow, 0.6); f.flame(-H * 0.06, H * 0.58, H * 0.2, 0, -1, 0.25, H * 0.3, H * 0.04, 0x8fd0ff, 0.8); f.flame(H * 0.06, H * 0.58, H * 0.2, 0, -1, 0.25, H * 0.3, H * 0.04, 0x8fd0ff, 0.8);
  };
  MODELS.vaktrobot = function (b, f, H, base, glow) {                 // bred mörk väktare: sköldarm, rött ögonspringa, antenn
    var lt = mixc(base, 0x9aa6b8, 0.35), sx, i;
    bipedLegs(b, H, H * 0.1, H * 0.48, lt, base, DARK, H * 0.075, true);
    b.add(box(H * 0.2, H * 0.13, H * 0.13), 0, H * 0.53, 0, DARK);
    b.add(box(H * 0.36, H * 0.2, H * 0.19), 0, H * 0.71, 0, base);
    b.add(box(H * 0.3, H * 0.06, H * 0.2), 0, H * 0.6, 0, lt);
    for (i = -1; i <= 1; i += 2) b.strut(0, H * 0.67, -H * 0.097, i * H * 0.09, H * 0.76, -H * 0.097, H * 0.02, glow, { e: 2.0, w: H * 0.008 });
    b.add(box(H * 0.11, H * 0.075, H * 0.12), 0, H * 0.845, -H * 0.01, lt);
    b.add(box(H * 0.095, H * 0.018, H * 0.012), 0, H * 0.85, -H * 0.072, glow, { e: 2.8 });
    b.add(box(H * 0.13, H * 0.03, H * 0.14), 0, H * 0.89, 0, base);
    for (sx = -1; sx <= 1; sx += 2) {
      b.add(box(H * 0.13, H * 0.11, H * 0.17), sx * H * 0.235, H * 0.78, 0, lt);
      b.add(box(H * 0.135, H * 0.02, H * 0.175), sx * H * 0.235, H * 0.79, 0, glow, { e: 0.7 });
    }
    b.strut(H * 0.26, H * 0.83, H * 0.05, H * 0.28, H * 1.08, H * 0.06, H * 0.012, STEEL, { round: 1 }); b.add(sph(H * 0.014, 6, 4), H * 0.28, H * 1.09, H * 0.06, glow, { e: 3, bl: 0.55 });
    b.limb = [H * 0.24, H * 0.76, 0, 0, 0.2, 0];
    b.strut(H * 0.25, H * 0.74, 0, H * 0.27, H * 0.57, 0, H * 0.07, base); b.add(sph(H * 0.04, 8, 6), H * 0.27, H * 0.56, 0, DARK);
    b.strut(H * 0.27, H * 0.56, 0, H * 0.27, H * 0.42, -H * 0.1, H * 0.075, lt, { round: 1 });
    b.add(tor(H * 0.04, H * 0.012, 10), H * 0.27, H * 0.44, -H * 0.085, glow, { e: 2.2, r: [0.6, 0, 0] });
    b.add(sph(H * 0.025, 6, 5), H * 0.27, H * 0.4, -H * 0.125, glow, { e: 2.6 });
    b.limb = null;
    b.strut(-H * 0.25, H * 0.74, 0, -H * 0.27, H * 0.6, -H * 0.08, H * 0.07, base); b.strut(-H * 0.27, H * 0.6, -H * 0.08, -H * 0.2, H * 0.56, -H * 0.19, H * 0.06, lt);
    b.add(box(H * 0.3, H * 0.5, H * 0.022), -H * 0.19, H * 0.55, -H * 0.215, base);
    b.add(box(H * 0.22, H * 0.4, H * 0.012), -H * 0.19, H * 0.55, -H * 0.232, lt);
    b.add(box(H * 0.31, H * 0.014, H * 0.03), -H * 0.19, H * 0.8, -H * 0.215, glow, { e: 1.8 }); b.add(box(H * 0.31, H * 0.014, H * 0.03), -H * 0.19, H * 0.3, -H * 0.215, glow, { e: 1.8 });
    b.add(box(H * 0.06, H * 0.06, H * 0.02), -H * 0.19, H * 0.55, -H * 0.24, glow, { e: 2.4, r: [0, 0, Math.PI / 4] });
    f.disc(-H * 0.19, H * 0.55, -H * 0.27, H * 0.42, glow, 1.1, 3, 'z'); f.halo(0, H * 0.85, -H * 0.08, H * 0.32, glow, 0.7);
    f.flame(-H * 0.1, H * 0.5, H * 0.1, 0, -1, 0.3, H * 0.28, H * 0.04, 0xff9a7a, 0.7); f.flame(H * 0.1, H * 0.5, H * 0.1, 0, -1, 0.3, H * 0.28, H * 0.04, 0xff9a7a, 0.7);
  };
  MODELS.kompanjon = function (b, f, S, base, glow) {                 // litet runt sällskap: ansiktsskärm med två ögon, antenn, stora fötter
    var R = S * 0.4, cy = S * 0.6, sx;
    b.add(sph(R, 20, 14), 0, cy, 0, base);
    b.add(tor(R * 0.99, R * 0.055, 22), 0, cy - R * 0.12, 0, glow, { r: [HX, 0, 0], e: 0.9 });
    b.add(sph(R * 0.72, 16, 10), 0, cy + R * 0.12, -R * 0.42, 0x070b10, { s: [1, 0.78, 0.75] });
    for (sx = -1; sx <= 1; sx += 2) {
      b.add(sph(R * 0.14, 10, 8), sx * R * 0.26, cy + R * 0.2, -R * 0.93, glow, { e: 2.7, s: [1, 1.35, 0.5] });
      b.add(cyl(R * 0.2, R * 0.2, R * 0.1, 12), sx * R * 0.98, cy + R * 0.1, 0, glow, { r: [0, 0, HX], e: 1.1 });
      b.strut(sx * R * 0.9, cy - R * 0.25, 0, sx * R * 1.15, cy - R * 0.62, -R * 0.1, R * 0.13, STEEL, { round: 1, limb: [sx * R * 0.9, cy - R * 0.25, 0, sx < 0 ? Math.PI : 0, 0.5, 0] });
      b.limb = [sx * R * 0.4, cy - R * 0.7, 0, sx < 0 ? 0 : Math.PI, 0.75, 0];
      b.add(cyl(R * 0.12, R * 0.1, S * 0.24, 8), sx * R * 0.4, S * 0.14, 0, STEEL);
      b.add(sph(R * 0.3, 10, 6), sx * R * 0.4, S * 0.045, -R * 0.14, shade(base, 0.85), { s: [1, 0.5, 1.6] });
      b.add(box(R * 0.5, S * 0.02, R * 0.8), sx * R * 0.4, S * 0.012, -R * 0.14, DARK);
      b.limb = null;
    }
    b.add(box(R * 0.3, R * 0.045, R * 0.03), 0, cy - R * 0.08, -R * 0.93, glow, { e: 1.8 });
    b.strut(0, cy + R * 0.95, 0, R * 0.12, cy + R * 1.55, R * 0.05, R * 0.045, STEEL, { round: 1 });
    b.add(sph(R * 0.12, 8, 6), R * 0.12, cy + R * 1.6, R * 0.05, glow, { e: 2.8, bl: 0.3 });
    f.halo(0, cy + R * 0.15, -R * 1.0, S * 1.1, glow, 0.55); f.halo(R * 0.12, cy + R * 1.6, R * 0.05, S * 0.5, glow, 0.7);
    f.flame(0, cy - R * 0.9, R * 0.1, 0, -1, 0.2, S * 0.4, S * 0.08, glow, 0.7);
  };
  MODELS.bandlastare = function (b, f, S, base, glow) {               // larvfotsvagn med öppen lastbinge, strålkastare och varningsfyr
    var L = S, W = S * 0.6, sx, i, dk = shade(base, 0.6), lt = mixc(base, 0xd8c890, 0.3);
    for (sx = -1; sx <= 1; sx += 2) {
      var x = sx * W * 0.42;
      b.add(box(W * 0.24, L * 0.17, L * 0.78), x, L * 0.1, 0, 0x17181b);
      b.add(cyl(L * 0.085, L * 0.085, W * 0.24, 12), x, L * 0.1, -L * 0.39, 0x17181b, { r: [0, 0, HX] }); b.add(cyl(L * 0.085, L * 0.085, W * 0.24, 12), x, L * 0.1, L * 0.39, 0x17181b, { r: [0, 0, HX] });
      for (i = 0; i < 9; i++) b.add(box(W * 0.26, L * 0.012, L * 0.03), x, L * 0.19, -L * 0.38 + i * L * 0.095, 0x2c2e33);
      for (i = 0; i < 4; i++) { b.add(cyl(L * 0.062, L * 0.062, W * 0.02, 10), x + sx * W * 0.125, L * 0.1, -L * 0.3 + i * L * 0.2, lt, { r: [0, 0, HX] }); b.add(cyl(L * 0.02, L * 0.02, W * 0.03, 6), x + sx * W * 0.13, L * 0.1, -L * 0.3 + i * L * 0.2, glow, { r: [0, 0, HX], e: 1.2 }); }
    }
    b.add(box(W * 0.62, L * 0.09, L * 0.84), 0, L * 0.22, 0, dk);
    b.add(box(W * 0.9, L * 0.03, L * 0.6), 0, L * 0.28, L * 0.1, base);
    b.add(box(W * 0.9, L * 0.2, L * 0.025), 0, L * 0.38, L * 0.4, base); b.add(box(W * 0.9, L * 0.2, L * 0.025), 0, L * 0.38, -L * 0.2, base);
    b.add(box(W * 0.03, L * 0.2, L * 0.6), -W * 0.44, L * 0.38, L * 0.1, base); b.add(box(W * 0.03, L * 0.2, L * 0.6), W * 0.44, L * 0.38, L * 0.1, base);
    for (i = 0; i < 5; i++) b.add(box(W * 0.17, L * 0.035, L * 0.012), -W * 0.36 + i * W * 0.18, L * 0.33, L * 0.415, i & 1 ? DARK : HAZ);
    b.add(box(W * 0.34, L * 0.15, L * 0.22), -W * 0.2, L * 0.37, L * 0.2, 0x5b6470); b.add(box(W * 0.3, L * 0.12, L * 0.2), W * 0.22, L * 0.355, L * 0.24, 0x2c5a8a);
    b.add(box(W * 0.26, L * 0.1, L * 0.18), W * 0.1, L * 0.345, -L * 0.03, 0x7a5a3a); b.add(sph(L * 0.05, 6, 5), -W * 0.2, L * 0.35, -L * 0.05, glow, { e: 0.8 });
    b.add(box(W * 0.6, L * 0.14, L * 0.16), 0, L * 0.33, -L * 0.31, lt);
    b.add(box(W * 0.5, L * 0.05, L * 0.012), 0, L * 0.35, -L * 0.392, 0x0a0d12);
    for (sx = -1; sx <= 1; sx += 2) { b.add(cyl(L * 0.03, L * 0.035, L * 0.03, 10), sx * W * 0.22, L * 0.29, -L * 0.395, glow, { r: [HX, 0, 0], e: 2.7 }); f.halo(sx * W * 0.22, L * 0.29, -L * 0.41, L * 0.3, glow, 0.8); f.flame(sx * W * 0.22, L * 0.29, -L * 0.41, 0, -0.25, -1, L * 1.1, L * 0.3, glow, 0.5, 4); }
    b.strut(W * 0.25, L * 0.4, -L * 0.3, W * 0.25, L * 0.64, -L * 0.3, L * 0.012, STEEL, { round: 1 });
    b.add(cyl(L * 0.025, L * 0.025, L * 0.03, 8), W * 0.25, L * 0.65, -L * 0.3, glow, { e: 3, bl: 0.4 });
    f.halo(W * 0.25, L * 0.65, -L * 0.3, L * 0.3, glow, 0.8);
    f.flame(-W * 0.3, L * 0.05, L * 0.3, 0, -1, 0.3, L * 0.2, L * 0.05, 0x8fd0ff, 0.7); f.flame(W * 0.3, L * 0.05, L * 0.3, 0, -1, 0.3, L * 0.2, L * 0.05, 0x8fd0ff, 0.7);
  };
  MODELS.klatterspindel = function (b, f, S, base, glow) {            // sexbent magnetfotad klättrare, låg kropp, verktyg fram
    var by = S * 0.25, R = S * 0.19, i, dk = shade(base, 0.5);
    b.add(cyl(R, R * 1.15, S * 0.1, 6), 0, by, 0, base);
    b.add(sph(R * 0.8, 12, 8), 0, by + S * 0.05, 0, dk, { s: [1, 0.45, 1] });
    b.add(sph(R * 0.75, 10, 8), 0, by + S * 0.02, R * 1.25, base, { s: [0.9, 0.6, 1.1] });
    b.add(tor(R * 0.62, S * 0.012, 14), 0, by + S * 0.03, R * 1.25, glow, { r: [HX, 0, 0], e: 1.2 });
    for (i = -1; i <= 1; i++) b.add(sph(S * 0.022, 6, 5), i * S * 0.045, by + S * 0.035 - Math.abs(i) * S * 0.012, -R * 0.98, glow, { e: 2.8 });
    var angs = [0.6, 1.57, 2.5];
    for (i = 0; i < 6; i++) {
      var sx = i & 1 ? 1 : -1, an = angs[i >> 1], dx = Math.sin(an) * sx, dz = -Math.cos(an);
      var hx = dx * R, hz = dz * R, kx = dx * S * 0.36, kz = dz * S * 0.36, ky = by + S * 0.16, fx = dx * S * 0.5, fz = dz * S * 0.5;
      b.limb = [hx, by, hz, ((i >> 1) + (i & 1)) % 2 ? Math.PI : 0, 0.3, 1];
      b.add(sph(S * 0.035, 6, 5), hx, by, hz, STEEL);
      b.strut(hx, by, hz, kx, ky, kz, S * 0.04, base);
      b.add(sph(S * 0.03, 6, 5), kx, ky, kz, glow, { e: 1.5 });
      b.strut(kx, ky, kz, fx, S * 0.02, fz, S * 0.028, dk);
      b.add(cyl(S * 0.04, S * 0.045, S * 0.02, 8), fx, S * 0.01, fz, STEEL);
    }
    b.limb = null;
    b.strut(-S * 0.05, by, -R, -S * 0.08, by - S * 0.02, -R - S * 0.2, S * 0.025, STEEL); b.strut(-S * 0.08, by - S * 0.02, -R - S * 0.2, -S * 0.11, by - S * 0.06, -R - S * 0.28, S * 0.016, DARK); b.strut(-S * 0.08, by - S * 0.02, -R - S * 0.2, -S * 0.05, by - S * 0.06, -R - S * 0.28, S * 0.016, DARK);
    b.strut(S * 0.05, by, -R, S * 0.08, by - S * 0.03, -R - S * 0.22, S * 0.025, STEEL); b.add(sph(S * 0.022, 6, 5), S * 0.085, by - S * 0.035, -R - S * 0.25, 0xffffff, { e: 3.2, bl: 2.6 });
    b.add(sph(S * 0.018, 6, 4), 0, by + S * 0.12, R * 1.3, glow, { e: 2.8, bl: 0.5 });
    f.halo(S * 0.085, by - S * 0.035, -R - S * 0.25, S * 0.4, 0xbfe4ff, 0.7); f.halo(0, by + S * 0.03, -R, S * 0.35, glow, 0.6);
    f.flame(0, by - S * 0.05, R, 0, -1, 0.2, S * 0.2, S * 0.05, glow, 0.7);
  };
  MODELS.generic = function (b, f, S, base, glow, look) {             // okänd ritning: byggs ur look.shape
    var sh = String(look && look.shape || '');
    if (/biped|humanoid/.test(sh)) return MODELS.arbetare(b, f, S, base, glow);
    if (/track|wheel|rover/.test(sh)) return MODELS.bandlastare(b, f, S, base, glow);
    if (/spider|leg/.test(sh)) return MODELS.klatterspindel(b, f, S, base, glow);
    if (/quad|rotor/.test(sh)) return MODELS.spanardronare(b, f, S, base, glow);
    if (/disc|dish/.test(sh)) return MODELS.reladronare(b, f, S, base, glow);
    if (/needle|rod/.test(sh)) return MODELS.kryobot(b, f, S, base, glow);
    return MODELS.reparationsdronare(b, f, S, base, glow);
  };

  // =====================================================================================================
  // texter
  // =====================================================================================================
  var EXPLAIN = {
    spanardronare: 'Spanardrönaren flyger före skeppet. Ge den order Skanna eller Utforska, så märker den ut saker du inte har hittat än.',
    foljeoga: 'Följeögat håller sig vid din sida, både i rymden och när du går till fots. Tryck på det för att ge det order.',
    gruvdronare: 'Gruvdrönaren bryter malm åt dig. Med order Bryt pendlar den mellan närmaste fyndighet och lastrummet.',
    reladronare: 'Relädrönaren kan parkeras med order Relä. Då ligger den kvar där du lämnade den, och du ser länken mellan den och skeppet.',
    reparationsdronare: 'Reparationsdrönaren svetsar på skrovet av sig själv medan du flyger. Gnistorna du ser är den som arbetar.',
    kryobot: 'Kryoboten smälter sig genom is. Med order Bryt hämtar den deuterium och prover och bär hem dem.',
    arbetare: 'Arbetsroboten gör byggen i verkstaden snabbare och går med dig när du lämnar skeppet.',
    bandlastare: 'Bandlastaren ger dig mer lastutrymme och rullar efter dig när du går till fots.',
    vaktrobot: 'Vaktroboten skyddar dig. Med order Vakta ställer den sig vid skeppets flank med skölden uppe.',
    kompanjon: 'Kompanjonen följer dig till fots och kommenterar det ni ser. Den kan också skanna åt dig.',
    klatterspindel: 'Klätterspindeln går på skrovet med magnetfötter och lagar det. Den följer dig också till fots.',
    mikrosvarm: 'Mikrosvärmen är femtio små enheter som rör sig som ett stim. Order Skanna sprider ut dem över ett stort område.',
    skordesvarm: 'Skördesvärmen bryter mycket malm på en gång. Order Bryt skickar den i en ström mellan fyndigheten och skeppet.',
    sensornat: 'Sensornätet lägger sig som ett nät runt skeppet och gör mottagaren känsligare. Det syns som gröna punkter runt dig.',
    'von-neumann-svarm': 'Von Neumann-svärmen bygger kopior av sig själv och växer av sig själv upp till sitt tak. Order Kalla hem stoppar tillväxten.'
  };
  var SHORT = {
    spanardronare: 'Flyger i förväg och märker ut fynd.', foljeoga: 'Följer dig i rymden och till fots.', gruvdronare: 'Ge order Bryt för att få malm.',
    reladronare: 'Ge order Relä för att parkera en länk.', reparationsdronare: 'Svetsar på skrovet av sig själv.', kryobot: 'Ge order Bryt för att hämta is och deuterium.',
    arbetare: 'Snabbar på byggen och går med dig.', bandlastare: 'Mer last. Rullar efter dig till fots.', vaktrobot: 'Ge order Vakta för sköld vid flanken.',
    kompanjon: 'Går med dig och pratar.', klatterspindel: 'Lagar skrovet och går med dig.', mikrosvarm: 'Ett stim som kan skanna.',
    skordesvarm: 'Ge order Bryt för att skörda malm.', sensornat: 'Ett nät som förstärker mottagaren.', 'von-neumann-svarm': 'Växer av sig själv. Håll koll på den.'
  };
  var CHAT = ['Jag räknade stegen hit. Vill du veta hur många? Inte? Okej.', 'Det här stället har bra eko. Hör du?', 'Jag sparar allt vi ser. Du kan fråga mig sen.',
    'Om du går vilse hittar jag tillbaka till skeppet.', 'Jag gillar när vi går i samma takt.', 'Säg till om jag ska skanna något.', 'Mina fötter är för stora. Jag vet.', 'Tyst här. Jag gillar det.'];

  // =====================================================================================================
  // tillstånd
  // =====================================================================================================
  var root = null, ents = [], byUid = {}, stowed = 0, started = false, dirtyList = true, pollT = 0;
  var store = { vn: {}, seen: {} }, storeDirty = false, storeT = 0;
  var P = null, Qs = new THREE.Quaternion(), prevP = new THREE.Vector3(), dP = new THREE.Vector3(), havePrev = false;
  var v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), v5 = new THREE.Vector3(), q1 = new THREE.Quaternion(), m1 = new THREE.Matrix4();
  var fwd = new THREE.Vector3(), upv = new THREE.Vector3(), rightv = new THREE.Vector3(), tanX = 0.6, tanY = 0.6;
  var selected = null, costMs = 0, frameN = 0;
  var walkPlace = null, walkGroup = null, crumbs = [], crumbN = 0, crumbHead = 0, CR = 96, barkT = 40;

  function bpOf(u) { try { return HR.build && HR.build.get ? HR.build.get(u.bp) : null; } catch (e) { return null; } }
  function isMine(u) { return !!u && CATS[u.category] === 1; }
  function unitList() { try { return (HR.units && HR.units.list && HR.units.list()) || []; } catch (e) { return []; } }
  function saveStore() { storeDirty = false; HR.save.set('drones', store); }

  // ---------------------------------------------------------------- strålar (ett ritanrop) och gnistor (ett)
  var beams = null, beamN = 0, BEAM_MAX = 14, sparks = null, SP_MAX = LOW ? 110 : 200, spN = 0;
  function makePools() {
    var g = new THREE.BufferGeometry(), idx = [], uv = new Float32Array(BEAM_MAX * 8), i;
    for (i = 0; i < BEAM_MAX; i++) { idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); uv.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8); }
    g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BEAM_MAX * 12), 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aCol', new THREE.BufferAttribute(new Float32Array(BEAM_MAX * 16), 4));
    beams = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uTime: shared.uTime }, vertexShader: BEAM_VS, fragmentShader: BEAM_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    beams.frustumCulled = false; beams.renderOrder = 5; g.setDrawRange(0, 0);
    var sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SP_MAX * 3), 3)); sg.setAttribute('aCol', new THREE.BufferAttribute(new Float32Array(SP_MAX * 4), 4));
    sparks = new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: { uPx: shared.uPx }, vertexShader: SPARK_VS, fragmentShader: SPARK_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sparks.frustumCulled = false; sparks.userData = { vel: new Float32Array(SP_MAX * 3), life: new Float32Array(SP_MAX), max: new Float32Array(SP_MAX), col: new Float32Array(SP_MAX * 3) };
    sg.setDrawRange(0, SP_MAX);
  }
  var camPos = new THREE.Vector3();
  function beam(a, b, col, width, power) {   // världskoordinater; kallas varje bildruta medan strålen ska synas
    if (!beams || beamN >= BEAM_MAX) return;
    var pa = beams.geometry.attributes.position.array, ca = beams.geometry.attributes.aCol.array, uva = beams.geometry.attributes.uv.array, o = beamN * 12, c = beamN * 16, i;
    v4.subVectors(b, a); var len = v4.length(); if (len < 0.001) return;
    v5.subVectors(camPos, a).cross(v4); var sl = v5.length(); if (sl < 1e-6) return; v5.multiplyScalar(width * 0.5 / sl);
    pa[o] = a.x - v5.x; pa[o + 1] = a.y - v5.y; pa[o + 2] = a.z - v5.z; pa[o + 3] = a.x + v5.x; pa[o + 4] = a.y + v5.y; pa[o + 5] = a.z + v5.z;
    pa[o + 6] = b.x + v5.x; pa[o + 7] = b.y + v5.y; pa[o + 8] = b.z + v5.z; pa[o + 9] = b.x - v5.x; pa[o + 10] = b.y - v5.y; pa[o + 11] = b.z - v5.z;
    var k = len / Math.max(width, 0.01); uva[beamN * 8 + 5] = k; uva[beamN * 8 + 7] = k;
    _c.set(col); for (i = 0; i < 4; i++) { ca[c + i * 4] = _c.r; ca[c + i * 4 + 1] = _c.g; ca[c + i * 4 + 2] = _c.b; ca[c + i * 4 + 3] = power; }
    beamN++;
  }
  function spark(pos, n, col, speed, life, inherit) {
    if (!sparks) return; var d = sparks.userData, pa = sparks.geometry.attributes.position.array; _c.set(col);
    for (var k = 0; k < n; k++) {
      var i = spN; spN = (spN + 1) % SP_MAX;
      pa[i * 3] = pos.x; pa[i * 3 + 1] = pos.y; pa[i * 3 + 2] = pos.z;
      var z = Math.random() * 2 - 1, a = Math.random() * TAU, s = Math.sqrt(1 - z * z), sp = speed * (0.3 + Math.random() * 0.7);
      d.vel[i * 3] = s * Math.cos(a) * sp + (inherit ? inherit.x : 0); d.vel[i * 3 + 1] = z * sp + (inherit ? inherit.y : 0); d.vel[i * 3 + 2] = s * Math.sin(a) * sp + (inherit ? inherit.z : 0);
      d.life[i] = d.max[i] = life * (0.5 + Math.random() * 0.5); d.col[i * 3] = _c.r; d.col[i * 3 + 1] = _c.g; d.col[i * 3 + 2] = _c.b;
    }
  }
  function updateSparks(dt) {
    var d = sparks.userData, pa = sparks.geometry.attributes.position.array, ca = sparks.geometry.attributes.aCol.array, any = false;
    for (var i = 0; i < SP_MAX; i++) {
      if (d.life[i] <= 0) { if (ca[i * 4 + 3] !== 0) { ca[i * 4 + 3] = 0; any = true; } continue; }
      d.life[i] -= dt; any = true;
      pa[i * 3] += d.vel[i * 3] * dt; pa[i * 3 + 1] += d.vel[i * 3 + 1] * dt; pa[i * 3 + 2] += d.vel[i * 3 + 2] * dt;
      var k = Math.max(0, d.life[i] / d.max[i]); ca[i * 4] = d.col[i * 3]; ca[i * 4 + 1] = d.col[i * 3 + 1]; ca[i * 4 + 2] = d.col[i * 3 + 2]; ca[i * 4 + 3] = k;
    }
    if (any) { sparks.geometry.attributes.position.needsUpdate = true; sparks.geometry.attributes.aCol.needsUpdate = true; }
    sparks.visible = any;
  }

  // ---------------------------------------------------------------- malmklumpen (lokalt gruvmål när ingen kropp är nära)
  var rock = null, rockR = 9, rockOn = false, rockHeat = 0, rockSpin = new THREE.Vector3(0.3, 1, 0.2).normalize();
  function makeRock() {
    var g0 = new THREE.IcosahedronGeometry(1, 2); if (g0.index) { var t = g0.toNonIndexed(); g0.dispose(); g0 = t; }
    var pa = g0.attributes.position, b = new Builder(), i, tri = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], n = new THREE.Vector3();
    for (i = 0; i < pa.count; i += 3) {
      for (var k = 0; k < 3; k++) { var p = tri[k].fromBufferAttribute(pa, i + k).normalize();
        var r = 1 + 0.22 * Math.sin(p.x * 3.1 + p.y * 1.7) + 0.16 * Math.sin(p.z * 5.3 + p.x * 2.2) + 0.1 * Math.sin(p.y * 9.1 + p.z * 4.0); p.multiplyScalar(r * (1 - 0.25 * Math.abs(p.y))); }
      n.subVectors(tri[1], tri[0]).cross(v1.subVectors(tri[2], tri[0])).normalize();
      var h = hash01(i * 0.37), ore = h > 0.86, c = ore ? _c.setRGB(1, 0.55, 0.2) : _c.setRGB(0.34 + h * 0.16, 0.29 + h * 0.12, 0.25 + h * 0.08);
      for (k = 0; k < 3; k++) { b.P.push(tri[k].x, tri[k].y, tri[k].z); b.N.push(n.x, n.y, n.z); b.C.push(c.r, c.g, c.b); b.F.push(ore ? 1.5 : 0, 0); b.L.push(0, 0, 0, 0); b.A.push(0, 0); }
    }
    g0.dispose();
    var g = b.build(), m = bodyMaterial(0xff7a3a, 1.3); m.uniforms.uH.value.set(-2, 2);
    rock = new THREE.Mesh(g, m); rock.scale.setScalar(rockR); rock.visible = false; rock.name = 'drones:rock';
    root.add(rock);
  }
  function placeRock() {
    if (!rock) makeRock();
    var side = Math.random() < 0.5 ? -1 : 1;
    rock.position.copy(P.position).addScaledVector(fwd, 120 + Math.random() * 40).addScaledVector(rightv, side * (45 + Math.random() * 25)).addScaledVector(upv, -14 + Math.random() * 20);
    rockOn = true; rock.visible = true; rock.material.uniforms.uBuild.value = 1;
    HR.say('Ingen fyndighet nära. Jag har pekat ut en drivande malmklump åt gruvenheterna – den ligger snett framför skeppet.', { tone: 'info', key: 'drones:rock' });
  }
  var mineTarget = { pos: new THREE.Vector3(), radius: 9, name: 'malmklump', entity: null, ok: false }, mineT = 0, miners = 0;
  function updateMineTarget(dt) {
    mineT -= dt; if (mineT > 0) return; mineT = 1.2;
    mineTarget.entity = null; mineTarget.ok = false;
    if (!miners) { if (rock) { rock.visible = false; rockOn = false; } return; }
    var list = HR.world && HR.world.list || [], best = null, bd = 350;
    for (var i = 0; i < list.length; i++) { var e = list[i]; if (!e.active || !e.position || !/planet|asteroid|moon|comet|rock|belt|ore/.test(String(e.kind))) continue;
      var d = e.position.distanceTo(P.position) - (e.radius || 0); if (d < bd) { bd = d; best = e; } }
    if (best) {
      mineTarget.entity = best; mineTarget.radius = best.radius || 10; mineTarget.name = best.name || 'fyndigheten'; mineTarget.ok = true;
      v1.subVectors(P.position, best.position).normalize(); mineTarget.pos.copy(best.position).addScaledVector(v1, mineTarget.radius);
      if (rock) { rock.visible = false; rockOn = false; }
      return;
    }
    var sp = HR.player.speed || 0;
    if (!rockOn || rock.position.distanceTo(P.position) > 700) { if (sp < 80) placeRock(); else { if (rock) rock.visible = false; rockOn = false; return; } }
    v1.subVectors(P.position, rock.position).normalize(); mineTarget.pos.copy(rock.position).addScaledVector(v1, rockR * 0.95); mineTarget.radius = rockR; mineTarget.name = 'drivande malmklump'; mineTarget.ok = true;
  }

  // =====================================================================================================
  // skapa / ta bort kroppar
  // =====================================================================================================
  function makeEnt(u) {
    var bp = bpOf(u) || {}, look = u.look || bp.look || {}, stats = u.stats || bp.stats || {};
    var S = clamp(+look.sizeM || 0.6, 0.05, 4), base = new THREE.Color(look.color || '#c9d2dc'), glow = new THREE.Color(look.glow || '#7fd6ff');
    var e = { u: u, uid: u.uid, bp: u.bp, cat: u.category, role: u.role, swarm: u.category === 'swarm', size: S, glow: glow, base: base, stats: stats,
      obj: null, pos: new THREE.Vector3(), prev: new THREE.Vector3(), mode: 'flight', seed: hash01(u.uid * 3.7 + 1.3), build: 0, st: 'escort', stT: 0, cmd: null,
      anchor: new THREE.Vector3(), hasAnchor: false, weldT: 12 + hash01(u.uid) * 25, weld: 0, scanT: 6 + hash01(u.uid + 5) * 8, carryGlow: 0, gait: 0, walkAmt: 0,
      yaw: 0, wpos: new THREE.Vector3(), slot: 0, pingT: 0, ping: new THREE.Vector3(), shield: 0, hover: false, sel: 0, power: 0.6 };
    if (e.swarm) makeSwarm(e, look, stats);
    else {
      var b = new Builder(), f = new FxB(), fn = MODELS[u.bp] || MODELS.generic;
      fn(b, f, S, base, glow, look);
      var g = b.build(), mb = bodyMaterial(glow, 5.5 / Math.max(S, 0.25));
      mb.uniforms.uH.value.set(g.boundingBox.min.y, g.boundingBox.max.y);
      var body = new THREE.Mesh(g, mb), grp = new THREE.Group(); grp.add(body);
      var fg = f.build();
      if (fg) { var mf = fxMaterial(), fx = new THREE.Mesh(fg, mf); fx.frustumCulled = false; fx.renderOrder = 4; grp.add(fx); e.fx = fx; e.mf = mf; }
      e.body = body; e.mb = mb; e.obj = grp; e.fscale = (0.9 + 0.5 * S) / S; e.hover = u.category === 'drone';
      e.pickR = (0.9 + 0.5 * S) * 0.7; e.cy = (g.boundingBox.min.y + g.boundingBox.max.y) * 0.5;
      grp.scale.setScalar(e.fscale);
    }
    e.obj.name = 'drones:' + u.bp + ':' + u.uid;
    return e;
  }
  function disposeEnt(e) {
    if (e.obj && e.obj.parent) e.obj.parent.remove(e.obj);
    if (e.body) { e.body.geometry.dispose(); e.mb.dispose(); }
    if (e.fx) { e.fx.geometry.dispose(); e.mf.dispose(); }
    if (e.sw) { e.sw.points.geometry.dispose(); e.sw.mat.dispose(); if (e.sw.lines) { e.sw.lines.geometry.dispose(); e.sw.lines.material.dispose(); } }
  }
  function sync(fresh) {   // stäm av mot HR.units.list(); fresh = uid som ska få monteringseffekten
    dirtyList = false;
    var list = unitList(), seen = {}, nb = 0, ns = 0, i, e, u; stowed = 0;
    for (i = 0; i < ents.length; i++) { if (ents[i].swarm) ns++; else nb++; }
    for (i = 0; i < list.length; i++) {
      u = list[i]; if (!isMine(u)) continue; seen[u.uid] = 1;
      e = byUid[u.uid];
      if (e) { e.u = u; continue; }
      if (u.category === 'swarm' ? ns >= MAX_SWARMS : nb >= MAX_BODIES) { stowed++; continue; }
      try { e = makeEnt(u); } catch (err) { fail('make:' + u.bp, err); continue; }
      if (u.category === 'swarm') ns++; else nb++;
      ents.push(e); byUid[u.uid] = e; root.add(e.obj);
      if (fresh != null && fresh === u.uid && P) { e.build = 0; e.pos.copy(P.position).addScaledVector(fwd, 5).addScaledVector(upv, -3); }
      else { e.build = 1; if (P) slotPos(e, ents.length - 1, 0, e.pos); }
      e.prev.copy(e.pos); e.obj.position.copy(e.pos); e.obj.quaternion.copy(Qs);
      applyCommand(e, true);
    }
    for (i = ents.length - 1; i >= 0; i--) if (!seen[ents[i].uid]) removeEnt(ents[i]);
    for (i = 0, nb = 0; i < ents.length; i++) if (!ents[i].swarm) ents[i].slot = nb++;
    if (walkPlace) pickFollowers();
    if (card.el && selected) renderCard();
  }
  function removeEnt(e) {
    var i = ents.indexOf(e); if (i >= 0) ents.splice(i, 1); delete byUid[e.uid];
    if (selected === e) select(null);
    if (e.obj && e.obj.parent && e.mode === 'flight' && root.visible) { e.obj.getWorldPosition(v1); spark(v1, 26, e.glow, 9, 0.9, HR.player.velocity); }
    disposeEnt(e);
    if (store.vn[e.uid] != null) { delete store.vn[e.uid]; storeDirty = true; }
  }

  // =====================================================================================================
  // svärmar
  // =====================================================================================================
  var SWARM_CFG = {
    mikrosvarm: { R: 5.2, size: 0.17, shape: 0, noise: 7, vmax: 10, swirl: 2.2, off: [0.55, 0.42, 20] },
    skordesvarm: { R: 4.2, size: 0.2, shape: 2, noise: 3.2, vmax: 7, swirl: 1.2, off: [-0.6, -0.35, 22] },
    sensornat: { R: 30, size: 0.2, shape: 1, lattice: true, off: [0, 0, 0] },
    'von-neumann-svarm': { R: 3.2, size: 0.27, shape: 3, noise: 2.2, vmax: 5, swirl: 0.7, off: [-0.5, 0.5, 26], grows: true }
  };
  function makeSwarm(e, look, stats) {
    var cfg = SWARM_CFG[e.bp] || { R: 5, size: clamp((+look.sizeM || 0.1) * 1.6, 0.14, 0.3), shape: /cube/.test(String(look.shape)) ? 1 : 0, noise: 4, vmax: 7, swirl: 1.5, off: [0.4, -0.4, 24], grows: +stats.growPerMin > 0 };
    var nominal = Math.max(8, +stats.swarmSize || 60), cap = cfg.grows ? (LOW ? 320 : 640) : Math.round(nominal * (LOW && nominal > 120 ? 0.6 : 1));
    var n = nominal; if (cfg.grows) { n = +store.vn[e.uid] || nominal; n = clamp(n, nominal, +stats.maxSize || 2000); }
    var sw = e.sw = { cfg: cfg, cap: cap, n: n, nominal: nominal, count: cfg.grows ? Math.min(cap, Math.round(n)) : cap,
      p: new Float32Array(cap * 3), v: new Float32Array(cap * 3), sd: new Float32Array(cap), born: new Float32Array(cap), R: cfg.R, spread: 1, stream: new THREE.Vector3(), streaming: 0, said: 0 };
    var i, g = new THREE.BufferGeometry();
    for (i = 0; i < cap; i++) { sw.sd[i] = hash01(i * 1.13 + e.uid * 0.71); sw.born[i] = -100; seedMote(sw, i, 1); }
    g.setAttribute('position', new THREE.BufferAttribute(sw.p, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(sw.sd, 1)); g.setAttribute('aBorn', new THREE.BufferAttribute(sw.born, 1));
    g.setDrawRange(0, sw.count);
    sw.mat = new THREE.ShaderMaterial({ uniforms: { uTime: shared.uTime, uPx: shared.uPx, uSize: { value: cfg.size }, uBuild: { value: 1 }, uBase: { value: e.base.clone() }, uGlow: { value: e.glow.clone() }, uShape: { value: cfg.shape }, uSel: { value: 0 } },
      vertexShader: SW_VS, fragmentShader: SW_FS });
    sw.points = new THREE.Points(g, sw.mat); sw.points.frustumCulled = false;
    e.obj = new THREE.Group(); e.obj.add(sw.points);
    if (cfg.lattice) {
      var idx = [], N = sw.count;
      for (i = 0; i < N; i++) { if (i + 13 < N) idx.push(i, i + 13); if (i + 8 < N && (i % 3 === 0)) idx.push(i, i + 8); }
      var lg = new THREE.BufferGeometry(); lg.setAttribute('position', g.attributes.position); lg.setIndex(idx);
      sw.lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: e.glow.clone().multiplyScalar(0.5), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
      sw.lines.frustumCulled = false; e.obj.add(sw.lines);
      for (i = 0; i < N; i++) latticePos(sw, i, 1);
    }
    e.pickR = cfg.lattice ? 0 : cfg.R * 0.9; e.cy = 0; e.fscale = 1;
  }
  function seedMote(sw, i, k) {
    var z = Math.random() * 2 - 1, a = Math.random() * TAU, s = Math.sqrt(1 - z * z), r = sw.cfg.R * k * (0.2 + 0.8 * Math.random());
    sw.p[i * 3] = s * Math.cos(a) * r; sw.p[i * 3 + 1] = z * r; sw.p[i * 3 + 2] = s * Math.sin(a) * r; sw.v[i * 3] = sw.v[i * 3 + 1] = sw.v[i * 3 + 2] = 0;
  }
  function latticePos(sw, i, k) {
    var N = sw.count, y = 1 - (i + 0.5) / N * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996323, R = sw.cfg.R * k * (1 + 0.04 * Math.sin(sw.sd[i] * 40));
    sw.p[i * 3] = Math.cos(a) * r * R; sw.p[i * 3 + 1] = y * R * 0.62; sw.p[i * 3 + 2] = Math.sin(a) * r * R;
  }
  function simSwarm(e, dt, t) {
    var sw = e.sw, cfg = sw.cfg, n = sw.count, p = sw.p, v = sw.v, i, cmd = e.cmd;
    if (cfg.lattice) {
      var want = cmd === 'scan' || cmd === 'relay' ? 1.45 : cmd === 'recall' ? 0.6 : 1;
      if (Math.abs(sw.spread - want) > 0.002 || e.build < 1) { sw.spread = U.damp(sw.spread, want, 1.5, dt); var k = sw.spread * (0.15 + 0.85 * e.build); for (i = 0; i < n; i++) latticePos(sw, i, k); sw.points.geometry.attributes.position.needsUpdate = true; }
      e.obj.rotation.y = t * 0.035; e.obj.rotation.x = Math.sin(t * 0.05) * 0.12;
      return;
    }
    var wantS = cmd === 'scan' || cmd === 'explore' ? 2.6 : cmd === 'recall' ? 0.7 : 1; sw.spread = U.damp(sw.spread, wantS, 1.2, dt);
    var R = sw.R * sw.spread * (cfg.grows ? Math.pow(Math.max(n, 20) / 100, 0.34) : 1), vmax = cfg.vmax * (0.8 + 0.4 * sw.spread), nz = cfg.noise, sx = sw.stream.x, sy = sw.stream.y, sz = sw.stream.z, st = sw.streaming;
    var sep = R * 0.16, sep2 = sep * sep, fr = frameN, dd = Math.min(dt, 0.05), drag = Math.exp(-1.6 * dd);
    for (i = 0; i < n; i++) {
      var o = i * 3, s = sw.sd[i], gx = 0, gy = 0, gz = 0;
      if (st > 0.01 && (i & 1)) { var ph = t * 0.12 + s; ph -= Math.floor(ph); var tri = (ph < 0.5 ? ph * 2 : 2 - ph * 2) * st; gx = sx * tri; gy = sy * tri; gz = sz * tri; }
      var dx = p[o] - gx, dy = p[o + 1] - gy, dz = p[o + 2] - gz, d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 0.001, rad = R * (0.3 + 0.7 * s), fs = (rad - d) / d * 2.4;
      var ax = dx * fs + (-dz) / d * cfg.swirl * vmax * 0.5 + Math.sin(t * 1.3 + s * 40 + p[o + 1] * 0.6) * nz;
      var ay = dy * fs + Math.sin(t * 1.7 + s * 71 + p[o + 2] * 0.6) * nz * 0.8;
      var az = dz * fs + (dx) / d * cfg.swirl * vmax * 0.5 + Math.cos(t * 1.1 + s * 13 + p[o] * 0.6) * nz;
      var j = ((i * 13 + fr * 7) % n) * 3;
      if (j !== o) { var ex = p[o] - p[j], ey = p[o + 1] - p[j + 1], ez = p[o + 2] - p[j + 2], e2 = ex * ex + ey * ey + ez * ez;
        if (e2 < sep2 && e2 > 1e-6) { var pk = (sep2 - e2) / sep2 * 30 / Math.sqrt(e2); ax += ex * pk; ay += ey * pk; az += ez * pk; }
        else if (e2 < sep2 * 9) { v[o] += (v[j] - v[o]) * 0.04; v[o + 1] += (v[j + 1] - v[o + 1]) * 0.04; v[o + 2] += (v[j + 2] - v[o + 2]) * 0.04; } }
      v[o] = (v[o] + ax * dd) * drag; v[o + 1] = (v[o + 1] + ay * dd) * drag; v[o + 2] = (v[o + 2] + az * dd) * drag;
      var sp = Math.sqrt(v[o] * v[o] + v[o + 1] * v[o + 1] + v[o + 2] * v[o + 2]);
      if (sp > vmax) { sp = vmax / sp; v[o] *= sp; v[o + 1] *= sp; v[o + 2] *= sp; }
      p[o] += v[o] * dd; p[o + 1] += v[o + 1] * dd; p[o + 2] += v[o + 2] * dd;
    }
    sw.points.geometry.attributes.position.needsUpdate = true;
  }
  function growSwarm(e, dt, t) {
    var sw = e.sw, st = e.stats, rate = +st.growPerMin || 0; if (!rate || !e.u.alive || e.cmd === 'recall') return;
    var max = +st.maxSize || 2000; if (sw.n >= max) return;
    var before = Math.floor(sw.n); sw.n = Math.min(max, sw.n + rate / 60 * dt * (e.cmd === 'mine' ? 2 : 1));
    var now = Math.floor(sw.n); if (now === before) return;
    store.vn[e.uid] = now; storeDirty = true;
    if (sw.count < sw.cap) {
      var i = sw.count, src = Math.floor(Math.random() * sw.count) * 3;
      sw.p[i * 3] = sw.p[src]; sw.p[i * 3 + 1] = sw.p[src + 1]; sw.p[i * 3 + 2] = sw.p[src + 2]; sw.v[i * 3] = sw.v[i * 3 + 1] = sw.v[i * 3 + 2] = 0;
      sw.born[i] = t; sw.born[src / 3] = t; sw.points.geometry.attributes.aBorn.needsUpdate = true;
      sw.count++; sw.points.geometry.setDrawRange(0, sw.count);
    }
    HR.bus.emit('drones:grow', { unit: e.u, size: now });
    var marks = [200, 500, 1000, max];
    for (var k = 0; k < marks.length; k++) if (before < marks[k] && now >= marks[k] && sw.said < marks[k]) {
      sw.said = marks[k];
      if (marks[k] >= max) HR.say(e.u.name + ' har nått sitt tak på ' + U.fmtNum(max, 0) + ' enheter och slutar bygga kopior.', { tone: 'ok', key: 'drones:vnmax:' + e.uid });
      else HR.say(e.u.name + ' har vuxit till ' + U.fmtNum(marks[k], 0) + ' enheter. Order Kalla hem stoppar tillväxten.', { tone: marks[k] >= 1000 ? 'warn' : 'info', key: 'drones:vn' + marks[k] + ':' + e.uid });
    }
  }

  // =====================================================================================================
  // flyg: platser, order, rörelse
  // =====================================================================================================
  function slotLocal(e, i, t, out) {   // eskortplats i skeppets (utjämnade) rum, runt synfältets kant
    var d = 11 + (i % 6) * 2.5 + e.seed * 2, w = 0.07 + e.seed * 0.08, th, rho;
    if (e.cat === 'robot') { th = -HX + Math.sin(t * w * 1.4 + i * 2.4) * 1.05; rho = 0.74 + 0.1 * Math.sin(t * 0.2 + i); }
    else { th = i * 2.399 + t * w * (i & 1 ? 1 : -1); rho = 0.5 + 0.34 * hash01(i + e.seed); }
    var hx = d * tanX * 0.92, hy = d * tanY * 0.8;
    return out.set(Math.cos(th) * hx * rho, Math.sin(th) * hy * rho + Math.sin(t * 0.9 + e.seed * 30) * 0.35, -d - Math.sin(t * 0.23 + i) * 1.5);
  }
  function formLocal(e, t, out) {
    var id = 'wedge', n = 0, k = 0, i; try { id = HR.units.formation() || 'wedge'; } catch (x) {}
    for (i = 0; i < ents.length; i++) if (!ents[i].swarm && ents[i].cmd === 'formation') { if (ents[i] === e) k = n; n++; }
    var row = (k >> 1) + 1, side = k & 1 ? 1 : -1, hx = tanX, hy = tanY;
    switch (id) {
      case 'line': return out.set((k - (n - 1) / 2) * Math.min(3.2, 18 * hx * 1.7 / Math.max(n, 1)), -18 * hy * 0.55, -18);
      case 'sphere': var y = 1 - (k + 0.5) / Math.max(n, 1) * 2, r = Math.sqrt(1 - y * y), a = k * 2.39996 + t * 0.1; return out.set(Math.cos(a) * r * 15, y * 9, Math.sin(a) * r * 15);
      case 'wall': var cols = Math.max(1, Math.ceil(Math.sqrt(n * 1.6 * Math.max(hx / hy, 0.4)))), cx = k % cols, cyy = Math.floor(k / cols), rows = Math.ceil(n / cols);
        return out.set((cx - (cols - 1) / 2) * Math.min(3.5, 24 * hx * 1.6 / cols), ((rows - 1) / 2 - cyy) * 3, -24);
      case 'helix': var ha = k * 0.9 + t * 0.6; return out.set(Math.cos(ha) * Math.min(6, 14 * hx * 0.8), Math.sin(ha) * 5, -10 - k * 2);
      case 'ring': var ra = k / Math.max(n, 1) * TAU + t * 0.15; return out.set(Math.cos(ra) * Math.min(9, 17 * hx * 0.85), Math.sin(ra) * Math.min(9, 17 * hy * 0.8), -17);
      default: return out.set(side * row * Math.min(3, 12 * hx * 0.5), -2.2 - row * 0.5, -9 - row * 3.2);
    }
  }
  function slotPos(e, i, t, out) {
    if (e.swarm) { var o = e.sw.cfg.off, d = o[2]; return out.copy(P.position).addScaledVector(rightv, o[0] * d * tanX).addScaledVector(upv, o[1] * d * tanY).addScaledVector(fwd, d); }
    slotLocal(e, i, t, v1); return out.copy(v1).applyQuaternion(Qs).add(P.position);
  }
  function applyCommand(e, silent) {
    var cmd = e.u.alive === false ? 'dead' : (e.u.command || 'follow'), was = e.cmd; e.cmd = cmd;
    if (cmd === was) return;
    e.st = 'escort'; e.stT = 0; e.hasAnchor = false;
    if (cmd === 'mine') e.st = 'out';
    if (cmd === 'relay' && P) { e.hasAnchor = true; if (silent) e.anchor.copy(e.pos); else e.anchor.copy(P.position).addScaledVector(fwd, 38).addScaledVector(rightv, (e.seed - 0.5) * 30).addScaledVector(upv, 6 + e.seed * 8); }
    if (cmd === 'scan' || cmd === 'explore') e.scanT = 3 + e.seed * 3;
  }
  var hinted = {}, pings = [];
  function scoutReveal(e, far) {
    var list = HR.world && HR.world.list || [], best = null, bd = far ? 5200 : 2600, i, disc = HR.state.discoveries || {};
    for (i = 0; i < list.length; i++) { var w = list[i]; if (!w.active || !w.position || w.marker === false || disc[w.id] || hinted[w.id] || !w.name) continue;
      var d = w.position.distanceTo(P.position); if (d < bd && d > (w.radius || 0) + 30) { bd = d; best = w; } }
    if (!best) return false;
    hinted[best.id] = 1;
    HR.ui.toast(e.u.name + ' har hittat något: ' + best.name + ', ' + U.fmtNum(bd, 0) + ' enheter bort.', 'ok');
    HR.say('Spanaren har märkt ut ett fynd med en blå ring. Tryck på ringen för att välja det som mål.', { tone: 'info', key: 'drones:found-help' });
    addPing(best, e);
    e.pingT = 2.2; e.ping.copy(best.position);
    HR.bus.emit('drones:found', { entity: best, unit: e.u });
    return true;
  }
  function moveToward(e, target, speed, dt) { v2.subVectors(target, e.pos); var d = v2.length(); if (d < 1e-4) return 0; var s = Math.min(d, speed * dt); e.pos.addScaledVector(v2, s / d); return d - s; }

  function updateFlightBody(e, dt, t) {
    var cmd = e.cmd, carry = true, k, look = null, pw = 0.45 + 0.55 * clamp((HR.player.speed || 0) / 320, 0, 1), sh = 0;
    e.stT += dt;
    if (cmd === 'dead') { slotLocal(e, e.slot, 0, v1); v3.copy(v1).applyQuaternion(Qs).add(P.position); pw = 0; }
    else if (cmd === 'formation') { formLocal(e, t, v1); v3.copy(v1).applyQuaternion(Qs).add(P.position); }
    else if (cmd === 'scan' || cmd === 'explore') {
      var far = cmd === 'explore', dep = far ? 150 : 55;
      v1.set(Math.sin(t * 0.45 + e.seed * 9) * dep * tanX * 0.8, Math.sin(t * 0.31 + e.seed * 17) * dep * tanY * 0.6, -(dep + Math.sin(t * 0.2 + e.seed * 5) * dep * 0.3));
      v3.copy(v1).applyQuaternion(Qs).add(P.position);
      e.scanT -= dt; if (e.scanT <= 0) { e.scanT = scoutReveal(e, far) ? 16 + e.seed * 8 : 9; }
      pw = 1;
    }
    else if (cmd === 'guard') { var gs = e.slot & 1 ? 1 : -1, gd = 13; v1.set(gs * gd * tanX * 0.78 + Math.sin(t * 0.3 + e.seed * 7) * 0.6, -gd * tanY * 0.25, -gd); v3.copy(v1).applyQuaternion(Qs).add(P.position); sh = 1; }
    else if (cmd === 'relay' && e.hasAnchor) {
      carry = false; v3.copy(e.anchor);
      v1.set(0, -2.4, -3).applyQuaternion(P.quaternion).add(P.position);
      var dl = e.pos.distanceTo(v1); if (e.build >= 1) beam(e.pos, v1, e.glow, clamp(dl * 0.006, 0.14, 4), 0.5 + 0.2 * Math.sin(t * 3));
    }
    else if (cmd === 'mine') {
      if (!mineTarget.ok) { slotLocal(e, e.slot, t, v1); v3.copy(v1).applyQuaternion(Qs).add(P.position); e.st = 'out'; e.stT = 0; }
      else if (e.st === 'out') { carry = false; pw = 1; look = mineTarget.pos;
        v3.copy(mineTarget.pos).addScaledVector(v1.subVectors(P.position, mineTarget.pos).normalize(), 2.5 + e.size).addScaledVector(upv, (e.seed - 0.5) * 6);
        if (moveToward(e, v3, 70 + (HR.player.speed || 0) * 1.3, dt) < 0.6) { e.st = 'work'; e.stT = 0; }
        v3.copy(e.pos); }
      else if (e.st === 'work') { carry = false; look = mineTarget.pos;
        v3.copy(mineTarget.pos).addScaledVector(v1.subVectors(P.position, mineTarget.pos).normalize(), 2.5 + e.size).addScaledVector(upv, (e.seed - 0.5) * 6);
        v1.copy(mineTarget.pos).addScaledVector(upv, (e.seed - 0.5) * 5 + Math.sin(t * 2 + e.seed * 9) * 0.6);
        beam(e.pos, v1, e.glow, 0.35, 1.2); if (Math.random() < dt * 30) spark(v1, 2, 0xffb060, 7, 0.7, null);
        rockHeat = 1; e.carryGlow = Math.min(1, e.stT / 4.5);
        if (e.stT > 4.5 + e.seed) { e.st = 'back'; e.stT = 0; } }
      else if (e.st === 'back') { carry = false; pw = 1;
        v3.set((e.slot & 1 ? 2.6 : -2.6), -3, -8).applyQuaternion(P.quaternion).add(P.position);
        if (moveToward(e, v3, 90 + (HR.player.speed || 0) * 1.6, dt) < 0.8) { e.st = 'unload'; e.stT = 0; }
        v3.copy(e.pos); }
      else { v1.set((e.slot & 1 ? 2.6 : -2.6), -3, -8); v3.copy(v1).applyQuaternion(P.quaternion).add(P.position);
        v1.set(0, -2.6, -3.5).applyQuaternion(P.quaternion).add(P.position);
        beam(e.pos, v1, 0xffd9a0, 0.3, 0.9 * (1 - e.stT / 1.3)); e.carryGlow = Math.max(0, 1 - e.stT / 1.3);
        if (e.stT > 1.3) { e.st = 'out'; e.stT = 0; } }
    }
    else {   // follow / recall / okänd order
      if (e.weld > 0) { e.weld -= dt; var ws = e.slot & 1 ? 1 : -1;
        v1.set(ws * (2.2 + Math.sin(t * 0.7) * 0.5), -2.7, -7 + Math.sin(t * 0.5 + e.seed * 4) * 0.6); v3.copy(v1).applyQuaternion(P.quaternion).add(P.position);
        if (e.pos.distanceTo(v3) < 1.5) { v1.set(ws * 2.0, -3.1, -6.2).applyQuaternion(P.quaternion).add(P.position);
          if (Math.random() < dt * 22) spark(v1, 2, 0xcfe6ff, 5, 0.5, HR.player.velocity);
          if (Math.random() < 0.5) beam(e.pos, v1, 0xdff0ff, 0.12, 0.8 + Math.random() * 0.6); }
      } else { slotLocal(e, e.slot, t, v1); v3.copy(v1).applyQuaternion(Qs).add(P.position);
        if (e.role === 'builder' && e.build >= 1) { e.weldT -= dt; if (e.weldT <= 0) { e.weldT = 28 + Math.random() * 30; e.weld = 5 + Math.random() * 3; } } }
    }
    if (carry) { e.pos.add(dP); k = 1 - Math.exp(-(cmd === 'dead' ? 1.2 : 2.6) * dt); e.pos.lerp(v3, k); }
    else if (cmd === 'relay') { k = 1 - Math.exp(-1.5 * dt); e.pos.lerp(v3, k); }
    // riktning
    if (cmd === 'dead') { q1.setFromAxisAngle(v1.set(0.3, 1, 0.2).normalize(), dt * 0.3); e.obj.quaternion.premultiply(q1); }
    else {
      if (look) v1.subVectors(look, e.pos); else { v1.subVectors(e.pos, e.prev).sub(carry ? dP : v2.set(0, 0, 0)).multiplyScalar(1 / Math.max(dt, 0.001)); if (!carry) v1.multiplyScalar(4); v1.multiplyScalar(0.35).addScaledVector(fwd, carry ? 3.2 : 0.6); }
      if (v1.lengthSq() > 1e-6) { v2.copy(e.pos).add(v1); m1.lookAt(e.pos, v2, upv); q1.setFromRotationMatrix(m1); e.obj.quaternion.slerp(q1, 1 - Math.exp(-4 * dt)); }
    }
    if (e.pingT > 0) { e.pingT -= dt; v1.subVectors(e.ping, e.pos).normalize().multiplyScalar(60).add(e.pos); beam(e.pos, v1, 0x7fd6ff, 0.5, e.pingT * 0.5); }
    e.prev.copy(e.pos); e.obj.position.copy(e.pos);
    e.power = U.damp(e.power, pw, 4, dt); e.shield = U.damp(e.shield, sh, 3, dt);
    var dcam = e.pos.distanceTo(camPos); e.obj.visible = dcam < 2500; if (e.fx) e.fx.visible = dcam < 400;
    e.obj.scale.setScalar(e.fscale * (dcam > 60 ? Math.min(3, 1 + (dcam - 60) * 0.006) : 1));
    e.mb.uniforms.uWalk.value = 0.25; e.gait += dt * 1.5; e.mb.uniforms.uGait.value = e.gait;
  }
  function updateFlightSwarm(e, dt, t) {
    var sw = e.sw, cmd = e.cmd, o = sw.cfg.off, d = o[2];
    if (cmd === 'scan' || cmd === 'explore') d *= 2.2;
    v3.copy(P.position).addScaledVector(rightv, o[0] * d * tanX).addScaledVector(upv, o[1] * d * tanY).addScaledVector(fwd, d);
    e.pos.add(dP); e.pos.lerp(v3, 1 - Math.exp(-1.6 * dt)); e.obj.position.copy(e.pos);
    var want = 0;
    if (cmd === 'mine' && mineTarget.ok) { want = 1; v1.subVectors(mineTarget.pos, e.pos); var L = v1.length(); if (L > 130) v1.multiplyScalar(130 / L); sw.stream.lerp(v1, 1 - Math.exp(-2 * dt)); if (L < 135) rockHeat = 1; }
    sw.streaming = U.damp(sw.streaming, want, 1.5, dt);
    if (!sw.cfg.lattice && (cmd === 'scan' || cmd === 'explore')) { e.scanT -= dt; if (e.scanT <= 0) e.scanT = scoutReveal(e, true) ? 20 : 10; }
    if (cmd !== 'dead') simSwarm(e, dt, t);
    sw.mat.uniforms.uBuild.value = e.build;
  }

  // =====================================================================================================
  // gå-läge: följare i platsens lokala rum
  // =====================================================================================================
  function eligible(e) { return !e.swarm && e.u.alive !== false && e.bp !== 'kryobot' && /^(follow|formation|recall|scan)$/.test(e.cmd || 'follow'); }
  function pickFollowers() {
    if (!walkPlace || !walkGroup) return;
    var ground = [], hover = [], i, e, inShip = walkPlace.id === 'ship', pri = { foljeoga: 0, spanardronare: 1, reparationsdronare: 2, gruvdronare: 3, reladronare: 4 }, gpri = { kompanjon: 0, arbetare: 1, klatterspindel: 2, vaktrobot: 3, bandlastare: 4 };
    for (i = 0; i < ents.length; i++) { e = ents[i]; if (!eligible(e)) continue;
      if (e.cat === 'robot') { if (inShip && e.size > 1.9) continue; ground.push(e); } else hover.push(e); }
    ground.sort(function (a, b) { return (gpri[a.bp] == null ? 9 : gpri[a.bp]) - (gpri[b.bp] == null ? 9 : gpri[b.bp]) || a.uid - b.uid; });
    hover.sort(function (a, b) { return (pri[a.bp] == null ? 9 : pri[a.bp]) - (pri[b.bp] == null ? 9 : pri[b.bp]) || a.uid - b.uid; });
    ground.length = Math.min(ground.length, 4); hover.length = Math.min(hover.length, 2);
    var want = ground.concat(hover), W = HR.walk;
    for (i = 0; i < ents.length; i++) { e = ents[i]; if (e.mode === 'walk' && want.indexOf(e) < 0) toFlight(e); }
    for (i = 0; i < want.length; i++) { e = want[i]; e.wslot = i < ground.length ? i : i - ground.length;
      if (e.mode === 'walk') continue;
      e.mode = 'walk'; walkGroup.add(e.obj); e.obj.visible = true; if (e.fx) e.fx.visible = true;
      e.obj.scale.setScalar(e.size < 0.3 ? 1.4 : 1); e.obj.quaternion.set(0, 0, 0, 1);
      var back = 1.5 + e.wslot * 1.2, sgn = e.wslot & 1 ? 1 : -1;
      if (e.hover) e.wpos.set(W.pos.x + Math.sin(W.yaw) * 0.5 + Math.cos(W.yaw) * sgn * 0.8, W.pos.y + 1.6, W.pos.z + Math.cos(W.yaw) * 0.5 - Math.sin(W.yaw) * sgn * 0.8);
      else e.wpos.set(W.pos.x + Math.sin(W.yaw) * back + Math.cos(W.yaw) * sgn * 0.4, W.pos.y, W.pos.z + Math.cos(W.yaw) * back - Math.sin(W.yaw) * sgn * 0.4);
      e.yaw = W.yaw; e.obj.position.copy(e.wpos); e.walkAmt = 0; e.shield = 0;
    }
  }
  function toFlight(e) {
    if (e.mode !== 'walk') return; e.mode = 'flight';
    root.add(e.obj); e.obj.scale.setScalar(e.fscale); if (P) { slotPos(e, e.slot, 0, e.pos); e.prev.copy(e.pos); e.obj.position.copy(e.pos); e.obj.quaternion.copy(Qs); }
  }
  function onPlaceEnter(p) {
    var place = p && p.place; if (!place || !place.group) return;
    onPlaceExit();
    walkPlace = place; walkGroup = place.group; crumbN = 0; crumbHead = 0; barkT = 25 + Math.random() * 30;
    pickFollowers();
    var n = 0; for (var i = 0; i < ents.length; i++) if (ents[i].mode === 'walk') n++;
    if (n) HR.say('Dina robotar går med dig här. Tryck på en av dem för att ge order eller be den stanna i rymden.', { tone: 'info', key: 'drones:walk-help' });
  }
  function onPlaceExit() {
    if (!walkPlace) return;
    for (var i = 0; i < ents.length; i++) if (ents[i].mode === 'walk') toFlight(ents[i]);
    walkPlace = null; walkGroup = null;
  }
  function crumbAt(dist, out) {   // punkt 'dist' meter bakåt längs spelarens spår
    var W = HR.walk; if (!crumbN) return out.copy(W.pos);
    var px = W.pos.x, py = W.pos.y, pz = W.pos.z, acc = 0;
    for (var k = 0; k < crumbN; k++) { var c = crumbs[(crumbHead - 1 - k + CR * 2) % CR], seg = Math.hypot(c.x - px, c.z - pz) + 1e-5;
      if (acc + seg >= dist) { var f = (dist - acc) / seg; return out.set(px + (c.x - px) * f, py + (c.y - py) * f, pz + (c.z - pz) * f); }
      acc += seg; px = c.x; py = c.y; pz = c.z; }
    return out.set(px, py, pz);
  }
  function updateWalk(dt, t) {
    var W = HR.walk, i, e, n = 0; if (!W || !W.pos) return;
    var last = crumbN ? crumbs[(crumbHead - 1 + CR) % CR] : null;
    if (!last || Math.hypot(last.x - W.pos.x, last.z - W.pos.z) > 0.45 || Math.abs(last.y - W.pos.y) > 0.4) {
      if (!crumbs[crumbHead]) crumbs[crumbHead] = new THREE.Vector3(); crumbs[crumbHead].copy(W.pos); crumbHead = (crumbHead + 1) % CR; if (crumbN < CR) crumbN++; }
    var fx = -Math.sin(W.yaw), fz = -Math.cos(W.yaw), rx = Math.cos(W.yaw), rz = -Math.sin(W.yaw), pspeed = Math.hypot(W.vel.x, W.vel.z);
    for (i = 0; i < ents.length; i++) {
      e = ents[i]; if (e.mode !== 'walk') continue; n++;
      var sgn = e.wslot & 1 ? 1 : -1, sp = 0;
      if (e.hover) {
        var fwdD = 2.1 + e.wslot * 0.5, side = sgn * (0.8 + e.wslot * 0.15), hgt = 1.5 + e.wslot * 0.45 + Math.sin(t * 1.3 + e.seed * 9) * 0.06;
        v3.set(W.pos.x + fx * fwdD + rx * side, W.pos.y + hgt, W.pos.z + fz * fwdD + rz * side);
        var dh = e.wpos.distanceTo(v3); if (dh > 30) e.wpos.copy(v3); else e.wpos.lerp(v3, 1 - Math.exp(-2.2 * dt));
        e.yaw = dampAngle(e.yaw, W.yaw + sgn * 0.25, 3, dt); e.obj.position.copy(e.wpos); e.obj.rotation.set(Math.sin(t * 0.9 + e.seed * 5) * 0.05, e.yaw, Math.sin(t * 1.1 + e.seed * 3) * 0.06);
        e.power = U.damp(e.power, 0.7, 4, dt); e.mb.uniforms.uWalk.value = 0.25; e.gait += dt * 1.5; e.mb.uniforms.uGait.value = e.gait;
        continue;
      }
      crumbAt(1.6 + e.wslot * 1.35 + e.size * 0.25, v3);
      var dx = v3.x - e.wpos.x, dz = v3.z - e.wpos.z, d = Math.hypot(dx, dz);
      if (d > 28) { crumbAt(2.5 + e.wslot, v3); e.wpos.copy(v3); d = 0; e.build = 0.2; }
      if (d > 0.25) { var maxS = d > 5 ? 9 : Math.max(+e.stats.speed || 3.5, pspeed * 1.05); sp = Math.min(maxS, d * 2.2); var st = Math.min(d, sp * dt); e.wpos.x += dx / d * st; e.wpos.z += dz / d * st; e.yaw = dampAngle(e.yaw, Math.atan2(-dx, -dz), 6, dt); }
      else e.yaw = dampAngle(e.yaw, Math.atan2(-(W.pos.x - e.wpos.x), -(W.pos.z - e.wpos.z)), 2, dt);
      // håll avstånd till spelaren och till varandra
      var px = e.wpos.x - W.pos.x, pz = e.wpos.z - W.pos.z, pd = Math.hypot(px, pz), minD = 0.75 + e.size * 0.22;
      if (pd < minD && Math.abs(e.wpos.y - W.pos.y) < 2) { if (pd < 0.01) { px = -fx; pz = -fz; pd = 1; } e.wpos.x = W.pos.x + px / pd * minD; e.wpos.z = W.pos.z + pz / pd * minD; }
      for (var j = i + 1; j < ents.length; j++) { var o = ents[j]; if (o.mode !== 'walk' || o.hover) continue;
        var ox = o.wpos.x - e.wpos.x, oz = o.wpos.z - e.wpos.z, od = Math.hypot(ox, oz), need = 0.45 + (e.size + o.size) * 0.2;
        if (od < need && od > 0.001) { var push = (need - od) * 0.5; e.wpos.x -= ox / od * push; e.wpos.z -= oz / od * push; o.wpos.x += ox / od * push; o.wpos.z += oz / od * push; } }
      var gy = v3.y;
      if (walkPlace.groundAt) { try { var g = walkPlace.groundAt(e.wpos.x, e.wpos.z, e.wpos.y + 0.6); if (g != null && isFinite(g) && Math.abs(g - e.wpos.y) < 1.6) gy = g; } catch (err) {} }
      e.wpos.y = U.damp(e.wpos.y, gy, 10, dt);
      e.walkAmt = U.damp(e.walkAmt, clamp(sp / 1.2, 0, 1), 8, dt); e.gait += dt * (2.5 + sp * 2.2 / Math.max(e.size, 0.5));
      e.mb.uniforms.uWalk.value = e.walkAmt; e.mb.uniforms.uGait.value = e.gait;
      var bob = e.bp === 'bandlastare' ? Math.sin(e.gait * 3) * 0.008 * e.walkAmt : Math.abs(Math.sin(e.gait)) * 0.03 * e.walkAmt * e.size;
      e.obj.position.set(e.wpos.x, e.wpos.y + bob, e.wpos.z); e.obj.rotation.set(0, e.yaw, 0);
      e.power = U.damp(e.power, 0, 6, dt);
    }
    // kompanjonen pratar ibland
    if (n) { barkT -= dt; if (barkT <= 0) { barkT = 55 + Math.random() * 60;
      for (i = 0; i < ents.length; i++) { e = ents[i]; if (e.mode !== 'walk' || e.bp !== 'kompanjon' || HR.state.modal) continue;
        var txt = null; try { if (HR.dialog && HR.dialog.bark) txt = HR.dialog.bark('kompanjon', walkPlace.id) || HR.dialog.bark('robot-companion', walkPlace.id); } catch (err) {}
        if (!txt) txt = CHAT[Math.floor(Math.random() * CHAT.length)];
        v1.set(e.wpos.x, e.wpos.y + e.size * 1.25, e.wpos.z); var ok = false;
        try { if (HR.dialog && HR.dialog.floatText) ok = HR.dialog.floatText(v1, txt, { local: true, ms: 5200 }); } catch (err) {}
        if (!ok) HR.ui.toast(e.u.name + ': ' + txt);
        break; } } }
  }
  function dampAngle(a, b, l, dt) { var d = b - a; d -= Math.round(d / TAU) * TAU; return a + d * (1 - Math.exp(-l * dt)); }

  // =====================================================================================================
  // markeringar i HUD: vald enhet + spanarfynd
  // =====================================================================================================
  var selEl = null, pv = new THREE.Vector3(), PR = { x: 0, y: 0, behind: false, dist: 0 };
  function proj(v) {
    var cam = HR.camera; pv.copy(v).applyMatrix4(cam.matrixWorldInverse); PR.behind = pv.z > -0.05; PR.dist = pv.length();
    pv.applyMatrix4(cam.projectionMatrix); PR.x = (pv.x * 0.5 + 0.5) * HR.view.w; PR.y = (-pv.y * 0.5 + 0.5) * HR.view.h; return PR;
  }
  function worldPos(e, out) {
    if (e.mode === 'walk') { out.copy(e.wpos); out.y += e.hover ? 0 : e.size * 0.5; return HR.walk.localToWorld(out, out); }
    out.copy(e.pos); if (!e.swarm && !e.hover) out.addScaledVector(upv, e.cy * e.fscale); return out;
  }
  function entVisible(e) { return e.mode === 'walk' ? !!walkGroup : (root.visible && e.obj.visible); }
  function addPing(ent, e) {
    if (!HR.ui.markers) return;
    var p = null; for (var i = 0; i < pings.length; i++) if (!pings[i].on) { p = pings[i]; break; }
    if (!p) { if (pings.length >= 3) { p = pings[0]; for (i = 1; i < pings.length; i++) if (pings[i].until < p.until) p = pings[i]; }
      else { p = { el: HR.ui.el('button', { class: 'drones-ping', type: 'button' }, [HR.ui.el('i'), HR.ui.el('span')]), on: false }; HR.ui.help(p.el, 'Ett fynd som din spanare har märkt ut. Tryck för att välja det som mål.');
        p.el.addEventListener('click', function () { if (p.ent && HR.select) HR.select(p.ent); p.until = 0; }); HR.ui.markers.appendChild(p.el); pings.push(p); } }
    p.ent = ent; p.on = true; p.until = performance.now() + 16000; p.el.lastChild.textContent = ent.name; p.el.style.display = '';
  }
  function updateMarkers() {
    var now = performance.now(), i;
    for (i = 0; i < pings.length; i++) { var p = pings[i]; if (!p.on) continue;
      if (now > p.until || !p.ent.active || HR.state.mode !== 'flight') { p.on = false; p.el.style.display = 'none'; continue; }
      proj(p.ent.position); if (PR.behind) { p.el.style.opacity = '0'; continue; }
      p.el.style.opacity = '1'; p.el.style.transform = 'translate(' + Math.round(clamp(PR.x, 30, HR.view.w - 30)) + 'px,' + Math.round(clamp(PR.y, 60, HR.view.h - 60)) + 'px)'; }
    if (!selEl) return;
    if (!selected || !entVisible(selected) || (selected.swarm && selected.sw.cfg.lattice)) { if (selEl.style.display !== 'none') selEl.style.display = 'none'; return; }
    proj(worldPos(selected, v1));
    if (PR.behind) { selEl.style.display = 'none'; return; }
    var r = clamp(pickPx(selected, PR.dist) * 1.15, 18, 150);
    selEl.style.display = ''; selEl.style.transform = 'translate(' + Math.round(PR.x) + 'px,' + Math.round(PR.y) + 'px)'; selEl.style.width = selEl.style.height = Math.round(r * 2) + 'px';
  }
  function pickPx(e, dist) {   // enhetens skenbara radie i CSS-pixlar
    var rw = e.mode === 'walk' ? Math.max(0.3, e.size * 0.6) : (e.pickR || 1);
    return rw / Math.max(dist, 0.5) * shared.uPx.value * (HR.view.h / Math.max(HR.renderer.domElement.height, 1));
  }
  function onTap(p) {
    if (!p || !started || HR.state.modal) return;
    var best = null, bd = 1e9, i, e;
    for (i = 0; i < ents.length; i++) { e = ents[i]; if (!entVisible(e) || (e.swarm && e.sw.cfg.lattice)) continue;
      proj(worldPos(e, v1)); if (PR.behind) continue;
      var pr = Math.max(HR.isTouch ? 30 : 22, pickPx(e, PR.dist));
      var d = Math.hypot(PR.x - p.x, PR.y - p.y); if (d < pr && d < bd) { bd = d; best = e; } }
    if (best) select(best);
  }

  // =====================================================================================================
  // kommandokortet
  // =====================================================================================================
  var card = { el: null, name: null, sub: null, desc: null, cmds: null, foot: null, renaming: false, armed: 0, stateT: 0, lastState: '' };
  var CSS = [
    '.drones-card{width:min(320px,calc(100vw - 20px));box-sizing:border-box;background:var(--glass);border:1px solid var(--line);border-radius:var(--r);padding:10px 12px 10px;color:var(--text);font:400 13px/1.35 var(--f-body);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}',
    '.drones-head{display:flex;align-items:center;gap:8px;min-width:0}',
    '.drones-dot{flex:none;width:12px;height:12px;border-radius:50%;box-shadow:0 0 10px currentColor;background:currentColor}',
    '.drones-name{flex:1 1 auto;min-width:0;min-height:40px;display:flex;align-items:center;gap:6px;background:none;border:0;padding:0;color:var(--text);font:600 16px/1.1 var(--f-display);letter-spacing:.03em;text-align:left;cursor:pointer;overflow:hidden}',
    '.drones-name b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}',
    '.drones-name span{color:var(--dim);font-size:13px;flex:none}',
    '.drones-x{flex:none;width:40px;height:40px;border-radius:10px;border:1px solid var(--line);background:rgba(255,255,255,.05);color:var(--text);font:400 20px/1 var(--f-body);cursor:pointer}',
    '.drones-input{flex:1 1 auto;min-width:0;height:40px;box-sizing:border-box;border-radius:8px;border:1px solid var(--cold);background:rgba(0,0,0,.4);color:var(--text);font:500 15px var(--f-body);padding:0 10px}',
    '.drones-sub{margin:2px 0 0;color:var(--cold);font:500 12px/1.3 var(--f-mono);overflow-wrap:anywhere}',
    '.drones-desc{margin:5px 0 8px;color:var(--dim);font-size:12.5px;overflow-wrap:anywhere}',
    '.drones-cmds{display:flex;flex-wrap:wrap;gap:6px}',
    '.drones-cmds .btn,.drones-foot .btn{min-height:40px}',
    '.drones-cmds .btn.on{border-color:var(--signal);color:var(--signal);background:rgba(255,179,71,.12)}',
    '.drones-foot{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;padding-top:8px;border-top:1px solid var(--line);align-items:center}',
    '.drones-foot .drones-nav{min-width:40px;padding-left:0;padding-right:0}',
    '.drones-foot .drones-scrap{margin-left:auto;color:var(--warn);border-color:rgba(255,107,94,.45)}',
    '.drones-foot .drones-scrap.armed{background:var(--warn);color:#1a0806;border-color:var(--warn)}',
    '.drones-sel{position:absolute;left:0;top:0;margin:0;pointer-events:none;box-sizing:border-box;border:1.5px solid var(--cold);border-radius:50%;translate:-50% -50%;opacity:.85;box-shadow:0 0 12px rgba(127,214,255,.5),inset 0 0 10px rgba(127,214,255,.25);border-left-color:transparent;border-right-color:transparent;animation:drones-spin 5s linear infinite}',
    '@keyframes drones-spin{to{rotate:360deg}}',
    '.drones-ping{position:absolute;left:0;top:0;translate:-50% -50%;pointer-events:auto;display:flex;flex-direction:column;align-items:center;gap:4px;min-width:44px;min-height:44px;background:none;border:0;padding:0;color:var(--cold);font:600 11px/1.1 var(--f-mono);cursor:pointer;transition:opacity .2s}',
    '.drones-ping i{width:30px;height:30px;border-radius:50%;border:2px solid var(--cold);box-shadow:0 0 14px rgba(127,214,255,.7);animation:drones-pulse 1.4s ease-out infinite}',
    '.drones-ping span{background:rgba(4,6,12,.7);padding:2px 6px;border-radius:6px;white-space:nowrap;max-width:150px;overflow:hidden;text-overflow:ellipsis}',
    '@keyframes drones-pulse{0%{scale:.6;opacity:1}100%{scale:1.25;opacity:.25}}'
  ].join('\n');
  function stateText(e) {
    var u = e.u, cmd = e.cmd;
    if (u.alive === false) return 'Ur funktion';
    if (e.swarm) { var n = e.sw.cfg.grows ? Math.floor(e.sw.n) : e.sw.nominal, s = U.fmtNum(n, 0) + ' enheter';
      if (e.sw.cfg.grows) s += cmd === 'recall' ? ' · vilar, växer inte' : e.sw.n >= (+e.stats.maxSize || 2000) ? ' · fullvuxen' : ' · växer ' + U.fmtNum((+e.stats.growPerMin || 0) * (cmd === 'mine' ? 2 : 1), 0) + '/min';
      if (cmd === 'mine') s += mineTarget.ok ? ' · bryter ' + mineTarget.name : ' · väntar: flyg långsammare';
      else if (cmd === 'scan' || cmd === 'explore') s += ' · söker av området';
      return s; }
    if (e.mode === 'walk') return 'Går med dig';
    switch (cmd) {
      case 'mine': return !mineTarget.ok ? 'Väntar: flyg långsammare, så hittar jag malm' : e.st === 'out' ? 'På väg till ' + mineTarget.name : e.st === 'work' ? 'Bryter ' + mineTarget.name : e.st === 'back' ? 'Flyger hem med last' : 'Lastar av';
      case 'scan': return 'Skannar framför skeppet';
      case 'explore': return 'Utforskar långt framför skeppet';
      case 'guard': return 'Vaktar med skölden uppe';
      case 'relay': return 'Relä · ' + U.fmtNum(e.pos.distanceTo(P.position), 0) + ' enheter från skeppet';
      case 'formation': return 'I formation';
      case 'recall': return 'Hemkallad, håller sig nära';
      default: return e.weld > 0 ? 'Svetsar på skrovet' : 'Följer dig';
    }
  }
  function buildCard() {
    var el = HR.ui.el;
    card.el = el('div', { class: 'drones-card', role: 'dialog', 'aria-label': 'Enhet' });
    card.dot = el('span', { class: 'drones-dot' });
    card.head = el('div', { class: 'drones-head' });
    card.sub = el('p', { class: 'drones-sub' }); card.desc = el('p', { class: 'drones-desc' });
    card.cmds = el('div', { class: 'drones-cmds' }); card.foot = el('div', { class: 'drones-foot' });
    card.el.appendChild(card.head); card.el.appendChild(card.sub); card.el.appendChild(card.desc); card.el.appendChild(card.cmds); card.el.appendChild(card.foot);
    card.el.style.display = 'none';
    (HR.ui.side || document.body).appendChild(card.el);
    selEl = el('div', { class: 'drones-sel' }); selEl.style.display = 'none'; if (HR.ui.markers) HR.ui.markers.appendChild(selEl);
  }
  function selTarget() { var t = HR.state.target; return t ? { id: t.id, name: t.name } : null; }
  function renderCard() {
    var e = selected, el = HR.ui.el; if (!card.el) return;
    if (!e) { card.el.style.display = 'none'; return; }
    var u = e.u, bp = bpOf(u) || {};
    card.el.style.display = ''; card.dot.style.color = '#' + e.glow.getHexString();
    card.head.textContent = ''; card.head.appendChild(card.dot);
    if (card.renaming) {
      var inp = el('input', { class: 'drones-input', type: 'text', maxlength: '24', value: u.name, 'aria-label': 'Nytt namn' });
      var ok = function () { try { HR.units.rename(u.uid, inp.value); } catch (x) {} card.renaming = false; renderCard(); };
      ['keydown', 'keyup', 'keypress'].forEach(function (tp) { inp.addEventListener(tp, function (ev) { ev.stopPropagation(); if (tp === 'keydown') { if (ev.key === 'Enter') ok(); else if (ev.key === 'Escape') { card.renaming = false; renderCard(); } } }); });
      card.head.appendChild(inp);
      card.head.appendChild(HR.ui.help(el('button', { class: 'btn sm', type: 'button', text: 'OK', style: { minHeight: '40px' }, onclick: ok }), 'Sparar det nya namnet.'));
      setTimeout(function () { try { inp.focus(); inp.select(); } catch (x) {} }, 30);
    } else {
      card.head.appendChild(HR.ui.help(el('button', { class: 'drones-name', type: 'button', onclick: function () { card.renaming = true; renderCard(); } }, [el('b', { text: u.name }), el('span', { text: '✎' })]), 'Tryck för att döpa om enheten.'));
      card.head.appendChild(HR.ui.help(el('button', { class: 'drones-x', type: 'button', text: '×', 'aria-label': 'Stäng', onclick: function () { select(null); } }), 'Stänger kortet. Enheten fortsätter med sin order.'));
    }
    card.desc.textContent = (bp.name ? bp.name.replace(/\s*\(\d+\)/, '') + '. ' : '') + (SHORT[u.bp] || bp.desc || '');
    card.cmds.textContent = '';
    var cmds = []; try { cmds = HR.units.commandsFor(u) || []; } catch (x) {}
    if (u.alive !== false) cmds.forEach(function (c) {
      card.cmds.appendChild(HR.ui.help(el('button', { class: 'btn sm' + (u.command === c.id ? ' on' : ''), type: 'button', text: c.short || c.name || c.id,
        onclick: function () { try { HR.units.command(u.uid, c.id, selTarget()); } catch (x) { fail('command', x); } } }), (c.desc || 'Ger ordern ' + (c.name || c.id) + '.') + ' Gäller ' + u.name + '.'));
    });
    card.foot.textContent = '';
    if (ents.length > 1) {
      card.foot.appendChild(HR.ui.help(el('button', { class: 'btn sm drones-nav', type: 'button', text: '‹', 'aria-label': 'Föregående enhet', onclick: function () { cycle(-1); } }), 'Visar föregående enhet.'));
      card.foot.appendChild(HR.ui.help(el('button', { class: 'btn sm drones-nav', type: 'button', text: '›', 'aria-label': 'Nästa enhet', onclick: function () { cycle(1); } }), 'Visar nästa enhet.'));
    }
    if (HR.build && HR.build.open) card.foot.appendChild(HR.ui.help(el('button', { class: 'btn sm', type: 'button', text: 'Alla enheter', onclick: function () { try { HR.build.open('units'); } catch (x) {} } }), 'Öppnar listan över allt du har byggt, i byggpanelen.'));
    var armed = card.armed > 0;
    card.foot.appendChild(HR.ui.help(el('button', { class: 'btn sm drones-scrap' + (armed ? ' armed' : ''), type: 'button', text: armed ? 'Säker? Skrota' : 'Skrota',
      onclick: function () { if (card.armed > 0) { card.armed = 0; try { HR.units.scrap(u.uid); } catch (x) { fail('scrap', x); } } else { card.armed = 4; renderCard(); } } }), 'Skrotar enheten och ger tillbaka hälften av råvarorna. Tryck två gånger.'));
    card.lastState = ''; card.stateT = 0;
  }
  function cycle(dir) { if (!ents.length) return; var i = ents.indexOf(selected); i = (i + dir + ents.length) % ents.length; select(ents[i]); }
  function select(e) {
    if (selected === e) { if (e && card.el) card.el.style.display = ''; return; }
    selected = e || null; card.renaming = false; card.armed = 0;
    if (!card.el) buildCard();
    renderCard();
    try { HR.bus.emit('drones:select', { unit: e ? e.u : null }); } catch (x) {}
  }
  function updateCard(dt) {
    if (!selected || !card.el) return;
    if (card.armed > 0) { card.armed -= dt; if (card.armed <= 0) { card.armed = 0; renderCard(); } }
    card.stateT -= dt; if (card.stateT > 0) return; card.stateT = 0.4;
    var s = stateText(selected); if (s !== card.lastState) { card.lastState = s; card.sub.textContent = s; }
  }

  // =====================================================================================================
  // händelser
  // =====================================================================================================
  function onAdded(p) {
    var u = p && p.unit; if (!isMine(u) || !root) return;
    sync(u.uid);
    var bp = bpOf(u) || {}, e = byUid[u.uid];
    HR.ui.toast(u.name + ' är klar. ' + (SHORT[u.bp] || ''), 'ok');
    if (!store.seen[u.bp]) { store.seen[u.bp] = 1; storeDirty = true;
      HR.say(EXPLAIN[u.bp] || ((bp.name || u.name) + ': ' + (bp.desc || 'en ny enhet som följer dig.') + ' Tryck på den för att ge order.'), { tone: 'info', key: 'drones:type:' + u.bp }); }
    if (!e && started) HR.ui.toast('Du har fler enheter än som syns. Resten väntar i hangaren.', 'info');
    if (e && root.visible && started) { spark(e.pos, 30, e.glow, 8, 0.9, HR.player.velocity); }
  }
  function onRemoved(p) { var u = p && p.unit; if (!u) return; var e = byUid[u.uid]; if (e) removeEnt(e); dirtyList = true; }
  function onCommand(p) {
    var list = p && p.units || [], i, e;
    for (i = 0; i < list.length; i++) { e = byUid[list[i].uid]; if (!e) continue; e.u = list[i]; applyCommand(e, false); }
    if (walkPlace) pickFollowers();
    if (selected) renderCard();
    if (p && p.command === 'mine') mineT = 0;
  }
  function onChanged(p) { var u = p && p.unit, e = u && byUid[u.uid]; if (!e) return; e.u = u; applyCommand(e, false); if (walkPlace) pickFollowers(); if (selected === e && !card.renaming) renderCard(); }

  // =====================================================================================================
  // modul
  // =====================================================================================================
  function init() {
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    var sv = HR.save.get('drones', null); if (sv && typeof sv === 'object') { store.vn = sv.vn || {}; store.seen = sv.seen || {}; }
    root = new THREE.Group(); root.name = 'drones'; HR.scene.add(root);
    makePools(); root.add(beams); root.add(sparks);
    P = HR.player;
    HR.bus.on('ready', function () { started = true; try { sync(null); } catch (e) { fail('ready', e); } });
    HR.bus.on('unit:added', onAdded); HR.bus.on('unit:removed', onRemoved); HR.bus.on('unit:command', onCommand); HR.bus.on('unit:changed', onChanged);
    HR.bus.on('units:formation', function () { /* platserna räknas om varje bildruta */ });
    HR.bus.on('place:enter', onPlaceEnter); HR.bus.on('place:exit', onPlaceExit);
    HR.bus.on('tap', onTap);
    HR.bus.on('key', function (p) { if (p && p.code === 'Escape' && selected) select(null); });
  }
  function update(dt, t) {
    if (!root || !P) return;
    var t0 = performance.now(), i, e;
    frameN++; shared.uTime.value = t;
    var cam = HR.camera, S = HR.state, flightSpace = S.mode !== 'walk' || (walkPlace && walkPlace.attached && walkPlace.space !== false && HR.spaceFx !== false);
    tanY = Math.tan(cam.fov * Math.PI / 360); tanX = tanY * cam.aspect; shared.uPx.value = HR.renderer.domElement.height / (2 * tanY);
    camPos.setFromMatrixPosition(cam.matrixWorld);
    // spelarens rum (utjämnat så att eskorten släpar lite i svängar)
    if (!havePrev) { prevP.copy(P.position); Qs.copy(P.quaternion); havePrev = true; }
    dP.subVectors(P.position, prevP); prevP.copy(P.position);
    Qs.slerp(P.quaternion, 1 - Math.exp(-3.2 * dt));
    fwd.set(0, 0, -1).applyQuaternion(P.quaternion); upv.set(0, 1, 0).applyQuaternion(P.quaternion); rightv.set(1, 0, 0).applyQuaternion(P.quaternion);
    pollT -= dt; if (pollT <= 0 || dirtyList) { pollT = 2.5; var n = 0, list = unitList(); for (i = 0; i < list.length; i++) if (isMine(list[i])) n++; if (dirtyList || n !== ents.length + stowed) sync(null); }
    // ljus
    if (S.mode === 'walk' && walkGroup) {
      shared.uUp.value.set(0, 1, 0).applyQuaternion(walkGroup.quaternion); shared.uLight.value.set(0.35, 0.85, 0.4).normalize().applyQuaternion(walkGroup.quaternion);
      var cl = HR.chars && HR.chars.light;
      if (cl && cl.ambient && cl.key) { shared.uSky.value.copy(cl.ambient).multiplyScalar(1.5); shared.uGround.value.copy(cl.ambient).multiplyScalar(0.5); shared.uKey.value.copy(cl.key).multiplyScalar(0.8); }
      else { shared.uSky.value.setRGB(0.4, 0.44, 0.52); shared.uGround.value.setRGB(0.13, 0.13, 0.15); shared.uKey.value.setRGB(0.62, 0.6, 0.56); }
    } else {
      shared.uUp.value.copy(upv); var pl = P.position.length();
      if (pl > 40) shared.uLight.value.copy(P.position).multiplyScalar(-1 / pl); else shared.uLight.value.set(0.4, 0.8, 0.3).normalize();
      shared.uSky.value.setRGB(0.2, 0.25, 0.36); shared.uGround.value.setRGB(0.06, 0.06, 0.09); shared.uKey.value.setRGB(1.0, 0.96, 0.88);
    }
    root.visible = !!flightSpace;
    beamN = 0; miners = 0;
    for (i = 0; i < ents.length; i++) { e = ents[i]; if (e.cmd === 'mine' && e.mode === 'flight' && (e.role === 'miner' || e.role === 'harvester')) miners++; }
    if (flightSpace) updateMineTarget(dt);
    rockHeat = Math.max(0, rockHeat - dt * 0.8);
    if (rock && rock.visible) { q1.setFromAxisAngle(rockSpin, dt * 0.08); rock.quaternion.premultiply(q1); rock.material.uniforms.uLights.value = 0.35 + rockHeat * 0.65; }
    for (i = 0; i < ents.length; i++) {
      e = ents[i];
      try {
        if (e.build < 1) e.build = Math.min(1, e.build + dt / 2.4);
        if (e.swarm) { growSwarm(e, dt, t); if (flightSpace) updateFlightSwarm(e, dt, t); else e.pos.add(dP); e.sw.mat.uniforms.uSel.value = selected === e ? 1 : 0; continue; }
        if (e.mode === 'flight') { if (flightSpace) updateFlightBody(e, dt, t); else { e.pos.add(dP); e.prev.copy(e.pos); } }
        e.sel = U.damp(e.sel, selected === e ? 1 : 0, 8, dt);
        var ub = e.mb.uniforms; ub.uBuild.value = e.build; ub.uSel.value = e.sel; ub.uLights.value = e.cmd === 'dead' ? 0.05 : 1;
        if (e.mf) { var uf = e.mf.uniforms; uf.uPower.value = e.power; uf.uShield.value = e.shield; uf.uFade.value = e.cmd === 'dead' ? 0.05 : e.build; }
      } catch (err) { fail('unit:' + e.bp, err); }
    }
    if (S.mode === 'walk' && walkPlace) { try { updateWalk(dt, t); } catch (err) { fail('walk', err); } }
    if (beams) { var bg = beams.geometry; bg.setDrawRange(0, beamN * 6); if (beamN) { bg.attributes.position.needsUpdate = true; bg.attributes.aCol.needsUpdate = true; bg.attributes.uv.needsUpdate = true; } beams.visible = beamN > 0; }
    updateSparks(dt);
    updateMarkers(); updateCard(dt);
    storeT -= dt; if (storeDirty && storeT <= 0) { storeT = 15; saveStore(); }
    if (HR.drones._after) HR.drones._after(dt, t);   // endast för test
    costMs += (performance.now() - t0 - costMs) * 0.05;
  }

  HR.drones = {
    visible: function () {
      var out = [];
      for (var i = 0; i < ents.length; i++) { var e = ents[i]; if (!entVisible(e)) continue; out.push({ uid: e.uid, bp: e.bp, name: e.u.name, category: e.cat, mode: e.mode, swarm: !!e.swarm, position: worldPos(e, new THREE.Vector3()) }); }
      return out;
    },
    focus: function (uid) { if (uid == null) { select(null); return true; } var e = byUid[uid]; if (!e) return false; select(e); return true; },
    swarmSize: function (uid) { var e = byUid[uid]; return e && e.sw ? (e.sw.cfg.grows ? Math.floor(e.sw.n) : e.sw.nominal) : 0; },
    stats: function () { var b = 0, s = 0, m = 0, dc = 0; for (var i = 0; i < ents.length; i++) { var e = ents[i]; if (e.swarm) { s++; m += e.sw.count; dc += e.sw.lines ? 2 : 1; } else { b++; dc += e.fx ? 2 : 1; } }
      return { bodies: b, swarms: s, motes: m, stowed: stowed, drawCalls: dc + 2 + (rock && rock.visible ? 1 : 0), ms: Math.round(costMs * 1000) / 1000 }; }
  };
  HR.register({ id: 'drones', init: init, update: update });
})();
