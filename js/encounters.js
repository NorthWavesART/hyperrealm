/* Hyperrealm — encounters.js  (modul-id 'encounters')
   NÄRKONTAKT med UFO-folklorens besökare: De grå, Mantis, De nordiska och Reptilfolket. I spelets
   påhitt glider de in från hyperrealmen. ALLT här är fiktion byggd på folklore (real:false) och ADA
   säger det första gången, tillsammans med läget i verkligheten: inga belagda besök.

   HR.encounters = {
     trigger(kind, opts) -> bool   kind 'grey'|'mantis'|'nordic'|'reptilian'. opts { force:true (std), fast:true
                                   (hoppa över inflygningen), board:true (grey: gå direkt till strålen) }
     active                         null eller kind-id för mötet som pågår
     phase()                        'approach'|'hail'|'tune'|'talk'|'offer'|'beam'|'aboard'|'chase'|'held'|'depart'|null
     answer() flee() tune() board() decline() end()   samma som knapparna (för berättelse och test)
     kinds()                        ['grey','mantis','nordic','reptilian']
   }
   Plats: 'saucer' (fickplats) – insidan av De grås farkost. Utgångsplattan = HR.leavePlace().
   Händelser: 'encounters:start'{kind} 'encounters:hail'{kind} 'encounters:outcome'{kind, outcome}
              'encounters:end'{kind}. Sänder 'jam'{seconds} till mottagaren vid inflygningen.
   Flaggor (HR.flags): met:greys met:mantis met:nordics met:reptilians aboard:saucer
   Upptäckter: encounter:grey encounter:mantis encounter:nordic encounter:reptilian encounter:saucer
               encounter:zeta-karta (alla real:false)
   Entitet under mötet: 'encounter:<kind>' (kind 'craft', real:false) med egen bärvåg i spektrumet.
   Sparat: HR.save 'encounters' { play, last, cd{kind}, n{kind}, told }.
   Utlösare i flygläge: vätelinjen (grå), hyperläge (mantis), vattenhålet (nordiska), långt från
   stjärnor (reptil), 8 upptäckter (första mötet), slump med lång nedkylning. */
(function () {
  'use strict';
  var HR = window.HR, THREE = HR.THREE, U = HR.util;
  var TAU = Math.PI * 2;
  var H_LINE = 1420.40575e6, OH_LINE = 1665.402e6;

  var KINDS = {
    grey: {
      id: 'grey', craft: 'Grå spanarskiva', who: 'De grå', faction: 'de-stilla', met: 'met:greys', enclave: 'greys',
      tree: 'meet-grey', speaker: 'grey', freq: 1480.0e6, color: '#bfe8ff', D: 40, size: 10,
      hail: 'En tyst skiva med ett roterande ljusband. De sänder ett kort, upprepat anrop.',
      text: 'En skiva med roterande ljusband som stannar tvärt och svänger i räta vinklar. Påhitt i spelet, byggt på UFO-folklorens "Greys": bilden av dem formades av paret Hills berättelse 1961. I verkligheten finns inga belagda besök.',
      gift: ['signal-crystal', 2], bp: 'gra-spanarskiva', bpRep: 40,
      bye: 'Skivan vinklar upp och är borta. Ingen känd motor svänger så.'
    },
    mantis: {
      id: 'mantis', craft: 'Mantis-kupskepp', who: 'Kupan', faction: 'kupan', met: 'met:mantis', enclave: 'mantis',
      tree: 'meet-mantis', speaker: 'mantis', freq: 1612.231e6, color: '#d9ff3a', D: 105, size: 36,
      hail: 'Ett vuxet, ledat skepp med lysande celler. Anropet låter som tusen röster i takt.',
      text: 'Ett ledat kupskepp som ser vuxet ut snarare än byggt, med celler som andas ljus. Påhitt i spelet, byggt på UFO-folklorens insektslika "Mantis"-gestalter. De finns bara i berättelser.',
      gift: ['carbon', 30], bp: 'mantis-kupskepp', bpRep: 60,
      bye: 'Kupskeppet viker av i en rät vinkel, utan att sakta in. Det är fiktion: verklig massa har tröghet.'
    },
    nordic: {
      id: 'nordic', craft: 'Nordiskt långskepp', who: 'Ljusfolket', faction: 'ljusfolket', met: 'met:nordics', enclave: 'nordics',
      tree: 'meet-nordic', speaker: 'nordic', freq: OH_LINE, color: '#ffe38a', D: 112, size: 40,
      hail: 'Ett långt, ljust skepp med ett segel av ljus. Anropet är vänligt och mycket långt.',
      text: 'Ett lysande långskepp med ett segel av ljus. Påhitt i spelet, byggt på 1950-talets kontaktberättelser om "Nordics" – folklore, inte fakta. Inga belagda besök finns.',
      gift: ['helium-3', 5], bp: 'nordiskt-langskepp', bpRep: 70,
      bye: 'Långskeppet reser seglet och försvinner i ett enda ryck.'
    },
    reptilian: {
      id: 'reptilian', craft: 'Fjällhovets kil', who: 'Fjällhovet', faction: 'fjallhovet', met: 'met:reptilians', enclave: 'reptilians',
      tree: 'meet-reptilian', speaker: 'reptilian', freq: 408.0e6, color: '#ffb100', D: 85, size: 20,
      hail: 'En mörk, kantig kil med bärnstensljus. De kräver att vi uppger vårt ärende.',
      text: 'En mörk kantig kil som bevakar sitt "revir". Påhitt i spelet, byggt på sägnerna om reptilfolk – en konspirationsmyt utan något stöd i verkligheten.',
      gift: null, bp: null, bpRep: 0,
      bye: 'Kilen vänder på stället och drar sig tillbaka till sitt revir.'
    }
  };
  var ORDER = ['grey', 'mantis', 'nordic', 'reptilian'];

  // ------------------------------------------------------------------ sparat
  var sv = { play: 0, last: -999, cd: {}, n: {}, told: false };
  function load() { var s = HR.save.get('encounters', null); if (s && typeof s === 'object') { sv.play = +s.play || 0; sv.last = s.last == null ? -999 : +s.last; sv.cd = s.cd || {}; sv.n = s.n || {}; sv.told = !!s.told; } }
  function store() { HR.save.set('encounters', sv); }

  // ------------------------------------------------------------------ små hjälpare
  var uT = { value: 0 };
  var v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), e1 = new THREE.Euler();
  var UP = new THREE.Vector3(0, 1, 0);
  function say(text, o) { try { HR.say(text, o || {}); } catch (e) {} }
  function toast(text, tone) { try { if (HR.ui && HR.ui.toast) HR.ui.toast(text, tone); } catch (e) {} }
  function flag(name) { try { if (HR.flags && HR.flags.set) HR.flags.set(name, true); } catch (e) {} }
  function hasFlag(name) { try { return !!(HR.flags && HR.flags.get && HR.flags.get(name)); } catch (e) { return false; } }
  function rep(K, d, why) { try { if (HR.rep && HR.rep.add) return HR.rep.add(K.faction, d, why); } catch (e) {} return 0; }
  function repOf(K) { try { if (HR.rep && HR.rep.get) return +HR.rep.get(K.faction) || 0; } catch (e) {} return 0; }
  function resName(id) { try { if (HR.inv && HR.inv.name) return HR.inv.name(id) || id; } catch (e) {} return id; }
  function give(id, n) { try { if (HR.inv && HR.inv.add) { HR.inv.add(id, n, { silent: true }); return true; } } catch (e) {} return false; }
  function emit(ev, p) { try { HR.bus.emit(ev, p); } catch (e) {} }
  function fmtF(hz) { return U.fmtFreq ? U.fmtFreq(hz) : (hz / 1e6).toFixed(3) + ' MHz'; }

  var glowTex = null;
  function glowSprite(color, size, opacity) {
    if (!glowTex) {
      var c = document.createElement('canvas'); c.width = c.height = 128; var x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,.55)'); g.addColorStop(0.45, 'rgba(255,255,255,.14)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 128, 128); glowTex = new THREE.CanvasTexture(c);
    }
    var m = new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(color), transparent: true, opacity: opacity == null ? 1 : opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    var s = new THREE.Sprite(m); s.scale.set(size, size, 1); return s;
  }
  // slår ihop geometrier (med matris) till en icke-indexerad geometri: position, normal, uv
  function merge(parts) {
    var n = 0, i, list = [];
    for (i = 0; i < parts.length; i++) {
      var g = parts[i].g.index ? parts[i].g.toNonIndexed() : parts[i].g.clone();
      if (parts[i].m) g.applyMatrix4(parts[i].m);
      if (!g.attributes.normal) g.computeVertexNormals();
      list.push(g); n += g.attributes.position.count; parts[i].g.dispose();
    }
    var P = new Float32Array(n * 3), N = new Float32Array(n * 3), T = new Float32Array(n * 2), o = 0;
    for (i = 0; i < list.length; i++) {
      var a = list[i].attributes, c = a.position.count;
      P.set(a.position.array.subarray(0, c * 3), o * 3); N.set(a.normal.array.subarray(0, c * 3), o * 3);
      if (a.uv) T.set(a.uv.array.subarray(0, c * 2), o * 2);
      o += c; list[i].dispose();
    }
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3)); out.setAttribute('uv', new THREE.BufferAttribute(T, 2));
    return out;
  }
  function mtx(px, py, pz, rx, ry, rz, sx, sy, sz) {
    var m = new THREE.Matrix4(); e1.set(rx || 0, ry || 0, rz || 0);
    m.compose(new THREE.Vector3(px, py, pz), new THREE.Quaternion().setFromEuler(e1), new THREE.Vector3(sx == null ? 1 : sx, sy == null ? (sx == null ? 1 : sx) : sy, sz == null ? (sx == null ? 1 : sx) : sz));
    return m;
  }
  // parametrisk yta fn(u,v,out) med släta normaler; closeV = sömmen v=0/1 svetsas
  function surf(nu, nv, fn, closeV) {
    var P = new Float32Array((nu + 1) * (nv + 1) * 3), T = new Float32Array((nu + 1) * (nv + 1) * 2), I = [], i, j, k = 0, p = new THREE.Vector3();
    for (i = 0; i <= nu; i++) for (j = 0; j <= nv; j++) { fn(i / nu, j / nv, p); P[k * 3] = p.x; P[k * 3 + 1] = p.y; P[k * 3 + 2] = p.z; T[k * 2] = i / nu; T[k * 2 + 1] = j / nv; k++; }
    for (i = 0; i < nu; i++) for (j = 0; j < nv; j++) { var a = i * (nv + 1) + j, b = a + nv + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(T, 2)); g.setIndex(I); g.computeVertexNormals();
    if (closeV) {
      var N = g.attributes.normal.array;
      for (i = 0; i <= nu; i++) {
        var s = i * (nv + 1) * 3, e = (i * (nv + 1) + nv) * 3, x = N[s] + N[e], y = N[s + 1] + N[e + 1], z = N[s + 2] + N[e + 2], l = Math.hypot(x, y, z) || 1;
        N[s] = N[e] = x / l; N[s + 1] = N[e + 1] = y / l; N[s + 2] = N[e + 2] = z / l;
      }
    }
    return g;
  }

  // ------------------------------------------------------------------ farkosternas shader
  var VS = 'varying vec3 vP; varying vec3 vWN; varying vec3 vWP; varying vec2 vUv;\n' +
    'void main(){ vP = position; vUv = uv; vWN = normalize(mat3(modelMatrix) * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vWP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }';
  var FS_HEAD = 'precision highp float;\nuniform float uT; uniform float uPow; uniform vec3 uA; uniform vec3 uB; uniform vec3 uG;\n' +
    'varying vec3 vP; varying vec3 vWN; varying vec3 vWP; varying vec2 vUv;\n' +
    'float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n' +
    'float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), f.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + vec2(1.0, 1.0)), f.x), f.y); }\n' +
    'float fbm(vec2 p){ return 0.55 * vn(p) + 0.3 * vn(p * 2.1 + 3.7) + 0.15 * vn(p * 4.3 + 9.1); }\n' +
    'vec3 envc(vec3 r){ float h = r.y * 0.5 + 0.5; vec3 c = mix(vec3(0.015, 0.02, 0.05), vec3(0.42, 0.52, 0.72), smoothstep(0.3, 1.0, h));\n' +
    '  c += vec3(1.0, 0.82, 0.62) * pow(max(dot(r, normalize(vec3(0.45, 0.5, 0.55))), 0.0), 18.0) * 1.3; c += vec3(0.35, 0.2, 0.4) * fbm(r.xz * 2.5 + r.y) * 0.35; return c; }\n' +
    'vec3 lit(vec3 base, float metal, float gloss, out float fres){ vec3 N = normalize(vWN); vec3 V = normalize(cameraPosition - vWP); if (dot(N, V) < 0.0) N = -N;\n' +
    '  fres = pow(1.0 - max(dot(N, V), 0.0), 3.0); vec3 L = normalize(vec3(0.45, 0.62, 0.5)); float dif = max(dot(N, L), 0.0) * 0.85 + 0.18;\n' +
    '  vec3 R = reflect(-V, N); vec3 e = envc(R); vec3 c = base * dif * (1.0 - metal * 0.6) + e * mix(vec3(1.0), base * 2.2, metal) * gloss * (0.35 + 0.65 * fres); return c; }\n';
  function craftMat(fsBody, A, B, G, opts) {
    opts = opts || {};
    return new THREE.ShaderMaterial({
      uniforms: { uT: uT, uPow: { value: 1 }, uA: { value: new THREE.Color(A) }, uB: { value: new THREE.Color(B) }, uG: { value: new THREE.Color(G) } },
      vertexShader: opts.vs || VS, fragmentShader: FS_HEAD + fsBody, side: THREE.DoubleSide,
      transparent: !!opts.add, blending: opts.add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: !opts.add
    });
  }

  // ---- De grås spanarskiva: linsformad skiva, kupol, roterande ljusband i kanten
  function buildGrey() {
    var grp = new THREE.Group(), pts = [], prof = [[0.001, -1.55], [1.6, -1.6], [2.6, -1.35], [3.0, -1.0], [5.2, -0.85], [8.4, -0.42], [9.7, -0.14], [10, 0], [9.7, 0.16], [8.2, 0.52], [5.4, 0.98], [3.9, 1.22], [3.55, 1.5], [3.3, 2.2], [2.5, 2.95], [1.3, 3.35], [0.001, 3.45]];
    for (var i = 0; i < prof.length; i++) pts.push(new THREE.Vector2(prof[i][0], prof[i][1]));
    var sp = new THREE.SplineCurve(pts), g = new THREE.LatheGeometry(sp.getPoints(70), 72); g.computeVertexNormals();
    // svetsa sömmen
    (function () { var N = g.attributes.normal.array, rows = 71, seg = 72, r; for (r = 0; r < rows; r++) { var a = r * 3, b = (seg * rows + r) * 3, x = N[a] + N[b], y = N[a + 1] + N[b + 1], z = N[a + 2] + N[b + 2], l = Math.hypot(x, y, z) || 1; N[a] = N[b] = x / l; N[a + 1] = N[b + 1] = y / l; N[a + 2] = N[b + 2] = z / l; } })();
    var mat = craftMat(
      'void main(){ float fres; float r = length(vP.xz); float a = atan(vP.z, vP.x);\n' +
      '  float flow = fbm(vec2(a * 2.0 + uT * 0.05, r * 0.35 - uT * 0.03));\n' +
      '  vec3 base = mix(uA, uB, flow); vec3 c = lit(base, 0.85, 0.8, fres);\n' +
      '  float groove = smoothstep(0.06, 0.0, abs(fract(r * 0.5) - 0.5) - 0.44) * step(vP.y, 1.2); c *= 1.0 - 0.35 * groove;\n' +
      // roterande ljusband i kanten
      '  float band = smoothstep(8.5, 9.1, r) * smoothstep(10.02, 9.75, r);\n' +
      '  float cells = smoothstep(0.42, 0.2, abs(fract(a / 6.2832 * 36.0) - 0.5));\n' +
      '  float chase = pow(0.5 + 0.5 * cos(a * 3.0 - uT * 4.2), 3.0); float chase2 = pow(0.5 + 0.5 * cos(a * 1.0 + uT * 1.7), 8.0);\n' +
      '  vec3 rim = (uG * (0.5 + 3.2 * chase) + vec3(1.0, 0.95, 0.8) * chase2 * 2.6) * cells * band;\n' +
      '  rim += uG * smoothstep(9.2, 10.0, r) * 0.55;\n' +
      // undersidan: ljusbrunn + tre svaga lyktor
      '  float under = step(vP.y, -0.3);\n' +
      '  float well = smoothstep(3.1, 0.4, r) * under; float pulse = 0.75 + 0.25 * sin(uT * 2.3);\n' +
      '  float ring2 = smoothstep(0.22, 0.0, abs(r - 6.3)) * under * (0.4 + 0.6 * step(0.5, fract(a / 6.2832 * 3.0 + uT * 0.12)));\n' +
      '  vec3 em = vec3(0.75, 0.93, 1.0) * well * 2.6 * pulse * uPow + uG * ring2 * 1.3;\n' +
      // kupolen: mjölkigt glas med inre sken
      '  float dome = smoothstep(1.35, 1.75, vP.y); c = mix(c, c * 0.55 + vec3(0.55, 0.8, 0.95) * (0.28 + 0.9 * fres), dome);\n' +
      '  em += vec3(0.6, 0.85, 1.0) * dome * (0.22 + 0.12 * sin(uT * 1.3 + a * 2.0));\n' +
      '  c += uG * fres * 0.5 + rim + em; gl_FragColor = vec4(c, 1.0); }',
      0x3f4750, 0x7f8b97, 0x58c8ff);
    var mesh = new THREE.Mesh(g, mat); grp.add(mesh);
    var gl1 = glowSprite(0xbfe8ff, 16, 0.75); gl1.position.y = -2.2; grp.add(gl1);
    var gl2 = glowSprite(0x9fd0ff, 46, 0.22); grp.add(gl2);
    return {
      group: grp, mat: mat, bottom: -1.6,
      update: function (t) { gl1.material.opacity = 0.6 + 0.2 * Math.sin(t * 2.3); },
      dispose: function () { g.dispose(); mat.dispose(); gl1.material.dispose(); gl2.material.dispose(); }
    };
  }

  // ---- Mantis kupskepp: ledat, organiskt, med andande celler, spröt och ben
  function buildMantis() {
    var grp = new THREE.Group(), parts = [], rad = [3.6, 6.4, 9.2, 10.6, 9.6, 7.2, 4.4, 2.2], n = rad.length, i, j;
    var rnd = U.rng('enc-mantis');
    for (i = 0; i < n; i++) {
      var sg = new THREE.SphereGeometry(1, 26, 18), p = sg.attributes.position, r = rad[i];
      for (j = 0; j < p.count; j++) {   // lite knölig: vuxen, inte byggd
        var x = p.getX(j), y = p.getY(j), z = p.getZ(j), k = 1 + 0.06 * Math.sin(x * 5.1 + i) * Math.cos(y * 4.3 + z * 3.7 + i * 2.0);
        var top = y > 0 ? 1 + 0.22 * y : 1; p.setXYZ(j, x * k, y * k * top, z * k);
      }
      sg.computeVertexNormals();
      parts.push({ g: sg, m: mtx(0, (i - 3.2) * (i - 3.2) * 0.14 - 0.8, -34 + i * 9.4, 0, 0, 0, r * 1.12, r * 0.82, 6.4 + r * 0.12) });
    }
    function tube(pts, r0) { var c = new THREE.CatmullRomCurve3(pts.map(function (a) { return new THREE.Vector3(a[0], a[1], a[2]); })); return new THREE.TubeGeometry(c, 14, r0, 6, false); }
    // spröt framtill (−Z), sex ben/revben undertill, ryggtaggar
    for (i = -1; i <= 1; i += 2) parts.push({ g: tube([[i * 1.6, 1.6, -35], [i * 4.5, 5.5, -43], [i * 8.5, 7.5, -52], [i * 11, 5.5, -60]], 0.45) });
    for (i = 0; i < 3; i++) for (j = -1; j <= 1; j += 2) {
      var zz = -17 + i * 10.5, w = 9.5 + (i === 1 ? 1.5 : 0);
      parts.push({ g: tube([[j * w * 0.75, -3.5, zz], [j * (w + 5), -5.5, zz + 1], [j * (w + 9), -11, zz + 3.5], [j * (w + 7.5), -17, zz + 6.5]], 0.85) });
    }
    for (i = 0; i < 6; i++) parts.push({ g: new THREE.ConeGeometry(0.9, 5.5 - Math.abs(i - 2.5) * 0.7, 6), m: mtx(0, 7.6 - Math.abs(i - 2.3) * 1.15, -22 + i * 8.6, -0.5, 0, 0) });
    var g = merge(parts);
    var mat = craftMat(
      'void main(){ float fres; float zc = (vP.z + 34.0) / 9.4; float seg = floor(zc + 0.5); float joint = abs(fract(zc + 0.5) - 0.5);\n' +
      '  float a = atan(vP.x, -vP.y); vec2 hp = vec2(a * 7.2343, vP.z) * 0.22; vec2 hr = vec2(1.0, 1.7320508), hh = hr * 0.5;\n' +
      '  vec2 ga = mod(hp, hr) - hh, gb = mod(hp - hh, hr) - hh; vec2 gv = dot(ga, ga) < dot(gb, gb) ? ga : gb; vec2 ci = floor((hp - gv) * 2.0 + 0.5);\n' +
      '  float cell = max(abs(gv.x), dot(abs(gv), vec2(0.5, 0.8660254))) * 2.0; float cid = h1(ci * 0.37 + 1.7);\n' +
      '  float thin = step(11.8, length(vP.xy)) + step(vP.z, -39.5); cell = mix(cell, 0.4, clamp(thin, 0.0, 1.0));\n' +
      '  float plate = smoothstep(0.98, 0.8, cell); float dome = 1.0 - cell * cell; float ridge = 0.5 + 0.5 * sin(vP.z * 2.6 + fbm(vP.xy * 0.3) * 6.0);\n' +
      '  vec3 base = mix(uA, uB, (0.25 + 0.75 * cid) * dome) * (0.7 + 0.3 * ridge) * plate;\n' +
      '  vec3 c = lit(base, 0.5, 0.75 + 0.5 * dome * plate, fres);\n' +
      '  float breathe = 0.5 + 0.5 * sin(uT * 1.4 + cid * 6.28 + seg * 0.9); float seam = smoothstep(0.84, 1.0, cell);\n' +
      '  float belly = smoothstep(3.0, -5.0, vP.y); float lamp = step(0.78 - 0.3 * belly, cid) * smoothstep(0.8, 0.2, cell);\n' +
      '  vec3 em = uG * seam * (0.12 + 0.75 * breathe * (0.2 + 0.8 * belly)) + mix(uG, vec3(1.0, 1.0, 0.7), 0.45) * lamp * (0.25 + 0.75 * breathe) * 2.3;\n' +
      '  float jg = smoothstep(0.36, 0.5, joint); c *= 1.0 - 0.75 * jg; em += uG * smoothstep(0.44, 0.5, joint) * 1.2 * (0.55 + 0.45 * sin(uT * 2.0 - seg * 1.3));\n' +
      '  em += uG * clamp(thin, 0.0, 1.0) * 0.3;\n' +
      '  c += em * uPow + mix(uG, vec3(0.3, 0.9, 0.6), 0.5) * fres * 0.55; gl_FragColor = vec4(c, 1.0); }',
      0x141d12, 0x58703f, 0xc9ff4a);
    grp.add(new THREE.Mesh(g, mat));
    // svärmen: små ljus som kretsar kring kroppen
    var N = HR.lowPower ? 160 : 380, sd = new Float32Array(N * 4), pp = new Float32Array(N * 3);
    for (i = 0; i < N * 4; i++) sd[i] = rnd();
    var pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('aS', new THREE.BufferAttribute(sd, 4));
    var pm = new THREE.ShaderMaterial({
      uniforms: { uT: uT, uG: { value: new THREE.Color(0xd9ff3a) } }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      vertexShader: 'attribute vec4 aS; uniform float uT; varying float vA;\nvoid main(){ float a = aS.x * 6.2832 + uT * (0.25 + aS.y * 0.7) * (aS.w > 0.5 ? 1.0 : -1.0); float z = mix(-40.0, 38.0, fract(aS.z + uT * 0.012 * (aS.y - 0.4)));\n' +
        '  float env = sin(3.1416 * clamp((z + 40.0) / 78.0, 0.0, 1.0)); float r = (7.0 + 11.0 * aS.w + 2.5 * sin(uT * 0.9 + aS.x * 40.0)) * (0.35 + 0.75 * env);\n' +
        '  vec3 p = vec3(cos(a) * r * 1.15, sin(a) * r * 0.85 + 1.0, z); vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;\n' +
        '  gl_PointSize = clamp((0.5 + aS.y) * 520.0 / max(1.0, -mv.z), 1.2, 7.0); vA = 0.55 + 0.45 * sin(uT * 3.0 + aS.x * 90.0); }',
      fragmentShader: 'uniform vec3 uG; varying float vA;\nvoid main(){ float d = length(gl_PointCoord - 0.5); float k = smoothstep(0.5, 0.05, d); gl_FragColor = vec4(mix(uG, vec3(1.0), 0.35) * k * vA * 1.5, k); }'
    });
    var pts = new THREE.Points(pg, pm); pts.frustumCulled = false; grp.add(pts);
    var gl = glowSprite(0xb6ff5c, 90, 0.2); grp.add(gl);
    return { group: grp, mat: mat, bottom: -9, update: function () {}, dispose: function () { g.dispose(); mat.dispose(); pg.dispose(); pm.dispose(); gl.material.dispose(); } };
  }

  // ---- Nordiskt långskepp: lysande smäckert skrov med uppsvängda stävar, segel av ljus, ringdrift
  function buildNordic() {
    var grp = new THREE.Group(), L = 82;
    function keel(s) { var a = Math.abs(s); return Math.pow(a, 3.2) * (s > 0 ? 15 : 10.5); }
    var hull = surf(64, 28, function (u, v, o) {
      var s = u * 2 - 1, a = Math.abs(s), w = Math.pow(Math.max(0, 1 - Math.pow(a, 2.4)), 0.62), an = v * TAU, cx = Math.cos(an), sy = Math.sin(an);
      var X = 6.2 * w * cx * (1 + 0.12 * Math.max(0, sy)), Y = (sy > 0 ? 2.4 : 6.4) * w * sy + keel(s);
      o.set(X, Y, -s * L / 2 + (a > 0.9 ? (s > 0 ? 1 : -1) * (a - 0.9) * 26 * 0 : 0));
    }, true);
    var hm = craftMat(
      'void main(){ float fres; float s = vUv.x; float v = vUv.y; float flow = fbm(vec2(s * 26.0 - uT * 0.35, v * 6.0));\n' +
      '  vec3 base = mix(uA, uB, 0.35 + 0.65 * flow); vec3 c = lit(base, 0.25, 1.1, fres);\n' +
      '  float strake = smoothstep(0.03, 0.0, abs(fract(v * 7.0) - 0.5) - 0.455); c *= 1.0 - 0.22 * strake;\n' +
      '  float gun = smoothstep(0.035, 0.0, abs(v - 0.045)) + smoothstep(0.035, 0.0, abs(v - 0.455));\n' +
      '  float ports = smoothstep(0.3, 0.12, abs(fract(s * 34.0) - 0.5)) * (smoothstep(0.03, 0.0, abs(v - 0.94)) + smoothstep(0.03, 0.0, abs(v - 0.56))) * step(0.12, s) * step(s, 0.88);\n' +
      '  float wave = 0.5 + 0.5 * sin(s * 40.0 - uT * 3.0);\n' +
      '  vec3 em = uG * gun * (0.8 + 0.9 * wave) + vec3(1.0, 0.96, 0.85) * ports * (1.2 + 0.8 * wave);\n' +
      '  em += uB * 0.34 + mix(uG, vec3(0.7, 0.55, 1.0), 0.5) * pow(flow, 2.0) * 0.35;\n' +
      '  float tip = smoothstep(0.9, 1.0, abs(s * 2.0 - 1.0)); em += uG * tip * 1.6;\n' +
      '  c += em * uPow + mix(vec3(0.72, 0.6, 1.0), uG, 0.4) * fres * 1.1; gl_FragColor = vec4(c, 1.0); }',
      0xbfb6da, 0xfff8ea, 0xffe38a);
    grp.add(new THREE.Mesh(hull, hm));
    // seglet av ljus
    var sail = surf(28, 20, function (u, v, o) {
      var half = (1 - 0.72 * v) * 19, z = -2 + (u * 2 - 1) * half, bil = Math.sin(u * Math.PI) * (5.5 - 2.5 * v) * (0.35 + 0.65 * Math.sin(v * Math.PI * 0.9 + 0.3));
      o.set(bil, 4.2 + v * 31, z);
    }, false);
    var sm = craftMat(
      'void main(){ float u = vUv.x, v = vUv.y; float edge = smoothstep(0.0, 0.1, u) * smoothstep(1.0, 0.9, u) * smoothstep(0.0, 0.06, v) * smoothstep(1.0, 0.75, v);\n' +
      '  float streak = fbm(vec2(u * 16.0, v * 3.0 - uT * 0.5)); float fine = 0.6 + 0.4 * sin(u * 90.0 + sin(v * 9.0 + uT) * 2.0);\n' +
      '  float rim = smoothstep(0.12, 0.0, u) + smoothstep(0.88, 1.0, u) + smoothstep(0.1, 0.0, v);\n' +
      '  vec3 col = mix(mix(uG, vec3(1.0, 0.95, 0.8), smoothstep(0.0, 0.6, v)), vec3(0.8, 0.72, 1.0), smoothstep(0.7, 1.0, v)) * vec3(0.9, 1.0, 0.85); vec3 c = col * (0.16 + 0.7 * streak * fine) * edge + mix(col, vec3(1.0), 0.5) * rim * 0.5 * smoothstep(1.0, 0.6, v);\n' +
      '  gl_FragColor = vec4(c * uPow * 0.85, 1.0); }',
      0xffffff, 0xffffff, 0xffe38a, { add: true });
    var sMesh = new THREE.Mesh(sail, sm); sMesh.renderOrder = 3; grp.add(sMesh);
    // mast och ringdrift (lyser)
    var parts = [{ g: new THREE.CylinderGeometry(0.16, 0.3, 33, 8), m: mtx(0, 18, -2) }, { g: new THREE.TorusGeometry(7.2, 0.55, 12, 64), m: mtx(0, 6.5, 37) }, { g: new THREE.TorusGeometry(4.6, 0.3, 10, 48), m: mtx(0, 6.5, 39.5) }];
    var rg = merge(parts);
    var rm = craftMat(
      'void main(){ float a = atan(vP.y - 6.5, vP.x); float ring = step(30.0, vP.z); float run = 0.5 + 0.5 * sin(a * 6.0 - uT * 5.0);\n' +
      '  vec3 c = mix(vec3(1.0, 0.97, 0.88) * 0.9, uG * (0.7 + 1.9 * run) + vec3(1.0) * pow(run, 6.0), ring); gl_FragColor = vec4(c * uPow, 1.0); }',
      0xffffff, 0xffffff, 0xffe38a);
    grp.add(new THREE.Mesh(rg, rm));
    var g1 = glowSprite(0xffe9b0, 30, 0.8); g1.position.set(0, 6.5, 38.5); grp.add(g1);
    var g2 = glowSprite(0xcbb4ff, 130, 0.2); g2.position.set(0, 12, 0); grp.add(g2);
    var g3 = glowSprite(0xfff2c8, 12, 0.9); g3.position.set(0, keel(1) + 0.5, -L / 2); grp.add(g3);
    return {
      group: grp, mat: hm, mats: [hm, sm, rm], bottom: -4.5,
      update: function (t) { g1.material.opacity = 0.65 + 0.2 * Math.sin(t * 5); },
      dispose: function () { hull.dispose(); hm.dispose(); sail.dispose(); sm.dispose(); rg.dispose(); rm.dispose(); g1.material.dispose(); g2.material.dispose(); g3.material.dispose(); }
    };
  }

  // ---- Fjällhovets kil: mörk, kantig, fasetterad, bärnstensspringor
  function buildReptilian() {
    var grp = new THREE.Group(), tri = [], cen = new THREE.Vector3(0, 0.4, 2);
    function T3(a, b, c) {   // vänd så att normalen pekar utåt
      v1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); v2.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); v1.cross(v2);
      v3.set((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3).sub(cen);
      if (v1.dot(v3) < 0) { var t = b; b = c; c = t; }
      tri.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    }
    function Q(a, b, c, d) { T3(a, b, c); T3(a, c, d); }
    var N = [0, 0.1, -21], Lw = [-16, -0.1, 11], Rw = [16, -0.1, 11], T = [0, 3.4, 3], TB = [0, 2.0, 12.5], K = [0, -2.0, 1], KB = [0, -1.1, 12.5];
    var Ls = [-7.5, 1.5, 6], Rs = [7.5, 1.5, 6], Lr = [-9, 0.8, 12], Rr = [9, 0.8, 12], Lk = [-8.5, -0.8, 12], Rk = [8.5, -0.8, 12];
    T3(N, Ls, T); T3(N, Lw, Ls); T3(N, T, Rs); T3(N, Rs, Rw);                 // ovansida fram
    T3(Ls, Lr, TB); T3(Ls, TB, T); T3(Lw, Lr, Ls); T3(Rs, TB, Rr); T3(Rs, T, TB); T3(Rw, Rs, Rr);   // ovansida bak
    T3(N, K, Lw); T3(N, Rw, K); T3(Lw, K, Lk); T3(K, KB, Lk); T3(Rw, Rk, K); T3(K, Rk, KB);     // undersida
    T3(Lw, Lk, Lr); T3(Rw, Rr, Rk); Q(Lr, Lk, KB, TB); Q(Rr, TB, KB, Rk);     // akter
    // fenor och brygga
    function fin(s) { var a = [s * 9.5, 1.0, 4], b = [s * 10.5, 0.9, 11.5], c = [s * 13, 6.4, 13.5], d = [s * 8.6, 0.9, 11]; cen.set(s * 10.4, 2.2, 10); T3(a, b, c); T3(a, c, d); T3(b, d, c); T3(a, d, b); }
    fin(-1); fin(1); cen.set(0, 3.6, 1);
    var b0 = [-1.7, 2.3, -4], b1 = [1.7, 2.3, -4], b2 = [2.3, 2.8, 4], b3 = [-2.3, 2.8, 4], bt0 = [-1.0, 4.3, 0.5], bt1 = [1.0, 4.3, 0.5], bt2 = [1.3, 4.5, 3.6], bt3 = [-1.3, 4.5, 3.6];
    Q(b0, b1, bt1, bt0); Q(b1, b2, bt2, bt1); Q(b2, b3, bt3, bt2); Q(b3, b0, bt0, bt3); Q(bt0, bt1, bt2, bt3);
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tri), 3)); g.computeVertexNormals();
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(tri.length / 3 * 2), 2));
    var mat = craftMat(
      'float seg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }\n' +
      'void main(){ float fres; vec2 p = vP.xz; vec2 gp = p * 0.55; vec2 gi = floor(gp), gf = fract(gp); float pid = h1(gi);\n' +
      '  float line = smoothstep(0.06, 0.0, min(gf.x, gf.y)); vec3 base = mix(uA, uB, pid * 0.7 + 0.3 * fbm(p * 1.3)); base *= 1.0 - 0.5 * line;\n' +
      '  vec3 c = lit(base, 0.7, 0.8, fres);\n' +
      '  float ax = abs(p.x); float dl = seg(vec2(ax, p.y), vec2(0.0, -21.0), vec2(16.0, 11.0));\n' +
      '  float up = step(0.0, vWN.y) ; vec3 Nl = normalize(vWN);\n' +
      '  float topF = step(0.05, vP.y); float slit = smoothstep(0.2, 0.04, abs(dl - 1.5)) * (0.55 + 0.45 * sin((p.y + uT * 6.0) * 0.5)) * topF * step(vP.y, 2.2);\n' +
      '  float slit2 = smoothstep(0.16, 0.03, abs(dl - 3.6)) * topF * step(vP.y, 2.6) * (0.35 + 0.65 * step(0.6, pid));\n' +
      // undersidan: tre hörnljus + rött mittöga (folklorens "svarta triangel")
      '  float under = step(vP.y, -0.05);\n' +
      '  float c1 = smoothstep(2.2, 0.3, length(p - vec2(0.0, -14.5))); float c2 = smoothstep(2.2, 0.3, length(vec2(ax, p.y) - vec2(10.5, 8.0)));\n' +
      '  float eye = smoothstep(2.6, 0.4, length(p - vec2(0.0, 2.0))); float pulse = 0.6 + 0.4 * sin(uT * 2.6);\n' +
      '  vec3 em = uG * (slit * 2.2 + slit2 * 1.0) + (vec3(1.0, 0.86, 0.55) * (c1 + c2) * 2.6 + vec3(1.0, 0.16, 0.08) * eye * 2.4 * pulse) * under;\n' +
      // akterns motorspringor
      '  float aft = step(11.6, p.y) * step(abs(vP.y), 1.6); float bars = step(0.3, fract(p.x * 0.25)) * smoothstep(0.55, 0.1, abs(vP.y - 0.45));\n' +
      '  em += mix(vec3(1.0, 0.45, 0.1), vec3(1.0, 0.85, 0.6), 0.3 + 0.3 * sin(uT * 9.0 + p.x)) * aft * bars * 1.9;\n' +
      // bryggans fönsterspringa
      '  float win = step(2.9, vP.y) * smoothstep(0.22, 0.05, abs(vP.y - 3.55)) * step(p.y, 0.4) * step(abs(p.x), 1.5); em += uG * win * 2.0;\n' +
      '  c += em * uPow + uG * fres * 0.22 + vec3(0.25, 0.3, 0.4) * fres * 0.5; gl_FragColor = vec4(c, 1.0); }',
      0x0b0c10, 0x23262e, 0xffb100);
    grp.add(new THREE.Mesh(g, mat));
    var gs = [glowSprite(0xffd28a, 7, 0.9), glowSprite(0xffd28a, 7, 0.9), glowSprite(0xffd28a, 7, 0.9), glowSprite(0xff3a1a, 9, 0.8), glowSprite(0xff8a2a, 26, 0.55)];
    gs[0].position.set(0, -1.2, -14.5); gs[1].position.set(-10.5, -1.0, 8); gs[2].position.set(10.5, -1.0, 8); gs[3].position.set(0, -2.6, 2); gs[4].position.set(0, 0.4, 14.5);
    for (var i = 0; i < gs.length; i++) grp.add(gs[i]);
    return {
      group: grp, mat: mat, bottom: -2,
      update: function (t) { gs[3].material.opacity = 0.5 + 0.35 * Math.sin(t * 2.6); },
      dispose: function () { g.dispose(); mat.dispose(); for (var i = 0; i < gs.length; i++) gs[i].material.dispose(); }
    };
  }
  var BUILD = { grey: buildGrey, mantis: buildMantis, nordic: buildNordic, reptilian: buildReptilian };
  // lokal vridning (sedd från spelaren) så att varje farkost visar sin bästa sida
  var POSE = { grey: [-0.24, 0, 0.12], mantis: [0.22, 0.95, 0.06], nordic: [0.10, 1.08, 0.04], reptilian: [-0.5, 0.6, 0.12] };

  // ------------------------------------------------------------------ UI: anropskort + brus
  var ui = { card: null, head: null, text: null, btns: null, bar: null, cv: null, ctx: null, read: null, staticEl: null, fade: null, key: '' };
  function css() {
    var s = document.createElement('style');
    s.textContent =
      '.encounters-card{width:min(330px,calc(100vw - 24px));box-sizing:border-box;background:var(--glass);border:1px solid var(--line);border-left:3px solid var(--hyper);border-radius:var(--r);padding:10px 12px 12px;margin-top:8px;font:14px/1.35 var(--f-body);color:var(--text);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}' +
      '.encounters-card[hidden]{display:none}' +
      '.encounters-head{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;font:600 15px/1.2 var(--f-display);letter-spacing:.03em}' +
      '.encounters-text{margin:7px 0 9px;color:var(--text);overflow-wrap:anywhere}' +
      '.encounters-read{font:12px/1.4 var(--f-mono);color:var(--dim);margin:0 0 8px;overflow-wrap:anywhere}' +
      '.encounters-read b{color:var(--cold);font-weight:600}' +
      '.encounters-btns{display:flex;flex-wrap:wrap;gap:8px}' +
      '.encounters-btns .btn{min-height:42px;flex:1 1 auto;padding:9px 12px}' +
      '.encounters-btns .encounters-step{flex:1 1 44px;min-width:44px;padding:9px 4px;font-family:var(--f-mono)}' +
      '.encounters-cv{display:block;width:100%;height:56px;border-radius:8px;background:rgba(4,6,12,.7);border:1px solid var(--line);margin:0 0 8px}' +
      '.encounters-bar{height:3px;border-radius:2px;background:var(--hyper);transform-origin:left center;margin-top:10px;opacity:.8}' +
      '.encounters-static{position:absolute;inset:0;opacity:0;pointer-events:none;mix-blend-mode:screen;background:repeating-linear-gradient(0deg,rgba(190,220,255,.10) 0 1px,transparent 1px 3px),repeating-linear-gradient(90deg,rgba(255,255,255,.03) 0 2px,transparent 2px 7px)}' +
      '.encounters-fade{position:absolute;inset:0;opacity:0;pointer-events:none;background:radial-gradient(circle at 50% 40%,#fff 0%,#dff1ff 45%,#9fc8e8 100%)}' +
      'body.dialog-open .encounters-card{display:none}';
    document.head.appendChild(s);
  }
  function buildUI() {
    css();
    var el = HR.ui.el;
    ui.head = el('div', { class: 'encounters-head' });
    ui.text = el('div', { class: 'encounters-text' });
    ui.cv = el('canvas', { class: 'encounters-cv', width: 300, height: 56 }); ui.ctx = ui.cv.getContext('2d');
    ui.read = el('div', { class: 'encounters-read' });
    ui.btns = el('div', { class: 'encounters-btns' });
    ui.bar = el('div', { class: 'encounters-bar' });
    ui.card = el('div', { class: 'encounters-card' }, [ui.head, ui.text, ui.cv, ui.read, ui.btns, ui.bar]);
    ui.card.hidden = true;
    HR.ui.help(ui.card, 'Anrop från en okänd farkost. Allt här är påhitt byggt på UFO-folklore – välj hur du svarar.');
    HR.ui.help(ui.cv, 'Två vågor: deras bärvåg och din mottagare. När de går i takt har du tonat in dem.');
    HR.ui.help(ui.read, 'Deras frekvens och din mottagares frekvens just nu.');
    (HR.ui.side || document.body).appendChild(ui.card);
    ui.staticEl = el('div', { class: 'encounters-static' }); ui.fade = el('div', { class: 'encounters-fade' });
    var fx = HR.ui.fx || document.body; fx.appendChild(ui.staticEl); fx.appendChild(ui.fade);
  }
  function btn(label, help, fn, cls) {
    var b = HR.ui.el('button', { type: 'button', class: 'btn' + (cls ? ' ' + cls : ''), text: label });
    b.addEventListener('click', function (ev) { ev.stopPropagation(); try { fn(); } catch (err) { HR.fail('encounters:btn', err); } });
    HR.ui.help(b, help); return b;
  }
  // visar kortet. key gör att samma läge inte byggs om.
  function card(key, title, text, buttons, opts) {
    if (!ui.card) return;
    if (key == null) { ui.card.hidden = true; ui.key = ''; return; }
    if (ui.key === key) return; ui.key = key; opts = opts || {};
    ui.head.innerHTML = '';
    ui.head.appendChild(HR.ui.el('span', { class: 'tag fiction', text: 'Folklore · fiktion' }));
    ui.head.appendChild(HR.ui.el('span', { text: title }));
    ui.text.textContent = text || '';
    ui.cv.style.display = opts.wave ? 'block' : 'none'; ui.read.style.display = opts.read ? 'block' : 'none';
    ui.btns.innerHTML = ''; (buttons || []).forEach(function (b) { ui.btns.appendChild(b); });
    ui.btns.style.display = buttons && buttons.length ? 'flex' : 'none';
    ui.bar.style.display = opts.bar ? 'block' : 'none'; ui.bar.style.transform = 'scaleX(1)';
    ui.card.hidden = false;
  }

  // ------------------------------------------------------------------ mötet
  var enc = null, fadeK = 0, fadeTo = 0, staticK = 0, uiT = 0;
  var trig = { h: 0, hole: 0, hyper: 0, far: 0, farChk: 0, isFar: false, rollT: 30, discHint: false };
  var P = null;

  function aspectK() { var a = (HR.camera && HR.camera.aspect) || 1.6; return a < 1 ? 1.55 : 1; }
  function hoverPoint(K, out) { var a = (HR.camera && HR.camera.aspect) || 1.6, D = K.D * aspectK(); return out.set(0, a < 1 ? D * 0.02 : D * 0.11, -D); }
  function setLegs(e, list) { e.legs = list; e.legI = 0; e.legT = 0; e.from.copy(e.loc); }
  function canStart() {
    var S = HR.state;
    if (!S.started || S.mode !== 'flight' || !S.control || S.modal) return false;
    if (HR.walk && HR.walk.place) return false;
    if (HR.dialog && HR.dialog.isOpen && HR.dialog.isOpen()) return false;
    if (HR.landing && HR.landing.current) return false;
    if (S.clockRate < 0.9 || (HR.post && HR.post.params.warp > 0.08) || (HR.env && HR.env.chaos > 0.5)) return false;
    return true;
  }

  function trigger(kind, opts) {
    opts = opts || {};
    var K = KINDS[kind]; if (!K) return false;
    if (enc) { if (opts.force === false) return false; finish(true); }
    if (opts.force === false && !canStart()) return false;
    if (HR.walk && HR.walk.place) { if (opts.force === false) return false; try { HR.leavePlace(); } catch (e) {} }
    var craft;
    try { craft = BUILD[kind](); } catch (err) { HR.fail('encounters:build:' + kind, err); return false; }
    craft.group.scale.setScalar(1);
    var e = enc = { kind: kind, K: K, craft: craft, phase: 'approach', t: 0, loc: new THREE.Vector3(), from: new THREE.Vector3(), hover: new THREE.Vector3(),
      legs: null, legI: 0, legT: 0, blinkT: 4, jx: 0, jy: 0, pose: POSE[kind], first: !sv.n[kind], good: false, talked: false, tuned: false,
      beam: null, world: false, chaseT: 0, nearT: 0, tuneHold: 0, tuneT: 0, returnAfterTalk: false, spoke: false, entity: null, timeout: 55 };
    hoverPoint(K, e.hover);
    var D = K.D * aspectK(), xs = aspectK() > 1 ? 0.5 : 1, hy = e.hover.y;
    e.loc.set(D * 6 * xs, D * 3.2, -D * 14); e.from.copy(e.loc);
    if (opts.fast) { e.loc.copy(e.hover); e.from.copy(e.loc); e.legs = []; }
    else setLegs(e, [
      { to: [D * 2.0 * xs, D * 1.5, -D * 4], dur: 0.5, hold: 0.55 },
      { to: [D * 2.0 * xs, hy, -D * 4], dur: 0.16, hold: 0.4 },
      { to: [-D * 1.1 * xs, hy, -D * 4], dur: 0.2, hold: 0.5 },
      { to: [-D * 1.1 * xs, hy, -D], dur: 0.22, hold: 0.35 },
      { to: [0, hy, -D], dur: 0.16, hold: 0.25 }]);
    place(e, 0);
    // entitet: syns som markör och som bärvåg i spektrumet
    try {
      e.entity = HR.world.add({ id: 'encounter:' + kind, kind: 'craft', name: K.craft, position: craft.group.position, radius: K.size, object3D: craft.group,
        marker: false, freq: K.freq, bandwidthHz: K.freq * 0.004, power: 1, range: 6000, signal: { kind: 'chirp', rateHz: 2 }, real: false, desc: K.text });
    } catch (err) { if (!craft.group.parent) HR.scene.add(craft.group); }
    if (!craft.group.parent) HR.scene.add(craft.group);
    sv.last = sv.play; sv.cd[kind] = sv.play; sv.n[kind] = (sv.n[kind] || 0) + 1; store();
    emit('jam', { seconds: 3 }); staticK = 1;
    if (HR.post) HR.post.params.shake = Math.max(HR.post.params.shake, 0.5);
    say('Okänd farkost. Den stannar tvärt och svänger i räta vinklar – så rör sig ingen känd motor.', { tone: 'warn', key: 'enc-approach', cooldown: 60 });
    emit('encounters:start', { kind: kind });
    if (opts.board && kind === 'grey') { e.loc.copy(e.hover); e.legs = []; e.autoBoard = true; }
    return true;
  }

  // räknar ut farkostens världsläge ur dess lokala läge framför spelaren
  function place(e, t) {
    var g = e.craft.group, pz = e.pose;
    if (!e.world) {
      v1.copy(e.loc); v1.x += e.jx; v1.y += e.jy + Math.sin(t * 0.9) * e.K.size * 0.03;
      v1.applyQuaternion(P.quaternion); g.position.copy(P.position).add(v1);
      e1.set(pz[0] + Math.sin(t * 0.6) * 0.03, pz[1] + (e.kind === 'grey' ? 0 : Math.sin(t * 0.23) * 0.05), pz[2] + Math.sin(t * 0.8) * 0.025, 'YXZ');
      q1.setFromEuler(e1); g.quaternion.copy(P.quaternion).multiply(q1);
    }
    if (e.kind === 'grey') { /* skivan snurrar inte – ljusbandet gör det */ }
  }
  function locFromWorld(e) { q2.copy(P.quaternion).invert(); e.loc.copy(e.craft.group.position).sub(P.position).applyQuaternion(q2); e.jx = e.jy = 0; e.world = false; }

  function runLegs(e, dt) {   // -> true när alla ben är klara
    if (!e.legs || e.legI >= e.legs.length) return true;
    var L = e.legs[e.legI]; e.legT += dt;
    var k = Math.min(1, e.legT / L.dur);
    e.loc.set(U.lerp(e.from.x, L.to[0], k), U.lerp(e.from.y, L.to[1], k), U.lerp(e.from.z, L.to[2], k));
    if (e.legT >= L.dur + (L.hold || 0)) {
      e.legI++; e.legT = 0; e.from.copy(e.loc);
      if (HR.post && e.legI < e.legs.length) HR.post.params.shake = Math.max(HR.post.params.shake, 0.25);
    }
    return e.legI >= e.legs.length;
  }

  function folkloreOnce() {
    if (sv.told) return; sv.told = true; store();
    say('Viktigt: det här är spelets påhitt, hämtat ur UFO-folkloren. I verkligheten finns inga belagda bevis för besök från andra världar.', { tone: 'science', key: 'enc-folklore', priority: 2 });
  }
  function hail(e) {
    e.phase = 'hail'; e.t = 0; e.timeout = 55; ui.key = '';
    folkloreOnce();
    try { HR.discover('encounter:' + e.kind, { title: e.K.craft, text: e.K.text, kind: 'encounter', real: false, points: 150 }); } catch (err) {}
    emit('encounters:hail', { kind: e.kind });
    if (e.autoBoard) { e.autoBoard = false; offer(e); board(); return; }
    say(e.K.hail + ' Du kan svara, tona in deras frekvens eller flyga härifrån.', { tone: 'alien', key: 'enc-hail-' + e.kind, cooldown: 30 });
  }
  function hailCard(e) {
    if (ui.key === 'hail:' + e.kind) return;
    card('hail:' + e.kind, e.K.craft, e.K.who + ' anropar på ' + fmtF(e.K.freq) + '.', [
      btn('Svara', 'Öppnar ett samtal med besökarna över radion.', answer, 'pri'),
      btn('Tona in deras frekvens', 'Ställ in mottagaren på deras bärvåg. Det ses som en artighet och ger bättre anseende.', tune),
      btn(e.kind === 'reptilian' ? 'Fly' : 'Flyg härifrån', e.kind === 'reptilian' ? 'Vänd och flyg undan. Fjällhovet brukar ta upp jakten.' : 'Avböj anropet. De följer inte efter.', flee)
    ], { bar: true });
  }

  // ---- utfall
  function markMet(e) {
    var K = e.K; if (e.good) return; e.good = true;
    flag(K.met); flag('met-' + e.kind);
    try { if (HR.alienworlds && HR.alienworlds.unlock) HR.alienworlds.unlock(K.enclave); } catch (err) {}
    if (e.first && K.gift && give(K.gift[0], K.gift[1])) toast('Gåva från ' + K.who + ': ' + K.gift[1] + ' ' + resName(K.gift[0]), 'ok');
    checkBlueprint(K);
  }
  function checkBlueprint(K) {
    if (!K.bp || !HR.build || !HR.build.grant) return;
    try {
      if (repOf(K) >= K.bpRep && !(HR.build.owns && HR.build.owns(K.bp))) {
        if (HR.build.grant(K.bp)) toast(K.who + ' delar en ritning: ' + ((HR.build.get && HR.build.get(K.bp) || {}).name || K.bp), 'ok');
      }
    } catch (err) {}
  }
  function openTalk(e, treeId, after) {
    var K = e.K, done = false;
    function end(info) {
      if (done) return; done = true; e.talkOpen = false;
      if (enc !== e) return;
      try { after(info || {}); } catch (err) { HR.fail('encounters:talk', err); depart(e); }
    }
    e.phase = 'talk'; e.t = 0; e.talkOpen = true; card(null);
    var ok = false;
    try { if (HR.dialog && HR.dialog.open) ok = HR.dialog.open(treeId, { npc: null, kind: K.speaker, faction: K.faction, translate: true, onEnd: end }); } catch (err) { ok = false; }
    if (!ok) {   // samtalssystemet saknas: en kort hälsning ur datat i stället
      var kd = null; try { kd = HR.data.beings && HR.data.beings.fn && HR.data.beings.fn.kind(K.speaker); } catch (err) {}
      say((kd && kd.greeting) || 'De svarar med en ton vi inte kan tyda.', { who: K.who, tone: 'alien' });
      e.talkFallback = 3.5; e.talkEnd = end;
    }
  }
  function answer() {
    var e = enc; if (!e || (e.phase !== 'hail' && e.phase !== 'tune')) return;
    if (e.phase === 'tune') e.tuned = false;
    openTalk(e, e.K.tree, function () { afterTalk(e); });
    emit('encounters:outcome', { kind: e.kind, outcome: 'talk' });
  }
  function afterTalk(e) {
    var K = e.K;
    if (!e.talked) { e.talked = true; rep(K, e.first ? 5 : 2, 'Svarade på anropet'); }
    markMet(e);
    if (e.kind === 'grey') { offer(e); return; }
    say(e.tuned ? K.who + ' tackar för tonen. ' + K.bye : K.bye, { tone: 'info', key: 'enc-bye-' + e.kind, cooldown: 20 });
    depart(e, 2.2);
  }
  function tune() {
    var e = enc; if (!e || e.phase !== 'hail') return;
    e.phase = 'tune'; e.t = 0; e.tuneHold = 0; e.tuneT = 40; ui.key = '';
    var f0 = e.K.freq * (Math.random() < 0.5 ? 1.046 : 0.957);
    setF(f0, 0.5);
    say('Tona in dem: stega mottagaren med pilarna tills de två vågorna går i takt, och håll kvar en stund.', { tone: 'info', key: 'enc-tune', cooldown: 90 });
  }
  function setF(hz, dur) {
    try { if (HR.tuner && HR.tuner.tuneTo) { HR.tuner.tuneTo(hz, dur ? { dur: dur } : { sweep: false }); return; } } catch (err) {}
    HR.setFreq(hz);
  }
  function step(mult) { var e = enc; if (!e || e.phase !== 'tune') return; setF(U.clamp(HR.state.freq * mult, 1, 1e12), 0); }
  function tuneCard(e) {
    if (ui.key === 'tune:' + e.kind) return;
    card('tune:' + e.kind, 'Tona in ' + e.K.who, 'Få vågorna att gå i takt.', [
      btn('◀◀', 'Sänker mottagarens frekvens med ett stort steg (2 %).', function () { step(1 / 1.02); }, 'encounters-step'),
      btn('◀', 'Sänker mottagarens frekvens med ett litet steg (0,3 %).', function () { step(1 / 1.003); }, 'encounters-step'),
      btn('▶', 'Höjer mottagarens frekvens med ett litet steg (0,3 %).', function () { step(1.003); }, 'encounters-step'),
      btn('▶▶', 'Höjer mottagarens frekvens med ett stort steg (2 %).', function () { step(1.02); }, 'encounters-step'),
      btn('Svara utan att tona', 'Hoppar över intoningen och öppnar samtalet direkt.', answer)
    ], { wave: true, read: true, bar: true });
  }
  function tuneOk(e) {
    e.tuned = true;
    rep(e.K, 6, 'Tonade in deras frekvens');
    if (give('signal-crystal', 1)) toast('I takt! ' + e.K.who + ' skickar en signalkristall som tack.', 'ok'); else toast('I takt med ' + e.K.who + '.', 'ok');
    try { HR.addScore(60); } catch (err) {}
    emit('encounters:outcome', { kind: e.kind, outcome: 'tuned' });
    openTalk(e, e.K.tree, function () { afterTalk(e); });
  }
  function flee() {
    var e = enc; if (!e || (e.phase !== 'hail' && e.phase !== 'tune' && e.phase !== 'offer')) return;
    if (e.phase === 'offer') { decline(); return; }
    emit('encounters:outcome', { kind: e.kind, outcome: 'flee' });
    if (e.kind === 'reptilian') {
      if (e.entity) e.entity.marker = true; e.phase = 'chase'; e.t = 0; e.chaseT = 16; e.nearT = 0; e.world = true; e.delay = 1.0; ui.key = '';
      say('Fjällhovet tar upp jakten. Håll BOOST och håll undan tills de tröttnar.', { tone: 'warn', key: 'enc-chase', cooldown: 30 });
      return;
    }
    say(e.K.who + ' följer inte efter. ' + e.K.bye, { tone: 'info', key: 'enc-flee-' + e.kind, cooldown: 20 });
    depart(e, 1.2);
  }
  function chaseCard(e, dist) {
    if (ui.key !== 'chase') card('chase', 'Jakt: ' + e.K.craft, 'Håll undan med BOOST.', [btn('Stanna och svara', 'Ger upp flykten och svarar på anropet i stället.', function () { giveUp(); })], { read: true, bar: true });
    ui.read.innerHTML = 'Avstånd <b>' + Math.round(dist) + '</b> · kvar <b>' + Math.ceil(e.chaseT) + ' s</b>';
    ui.bar.style.transform = 'scaleX(' + U.clamp(e.chaseT / 16, 0, 1).toFixed(3) + ')';
  }
  function giveUp() { var e = enc; if (!e || e.phase !== 'chase') return; locFromWorld(e); setLegs(e, [{ to: [e.hover.x, e.hover.y, e.hover.z], dur: 0.3, hold: 0.2 }]); e.phase = 'return'; e.t = 0; card(null); }
  function caught(e) {
    if (e.entity) e.entity.marker = false; e.phase = 'held'; e.t = 0; locFromWorld(e); setLegs(e, [{ to: [e.hover.x, e.hover.y + e.K.D * 0.1, e.hover.z * 0.8], dur: 0.25, hold: 0 }]);
    card(null); beamOn(e, 0xffb100);
    if (HR.post) HR.post.params.shake = Math.max(HR.post.params.shake, 0.8);
    say('De har fångat oss i en dragstråle. Ingen fara: Fjällhovet vill bara ha sin revirsavgift betald.', { tone: 'warn', key: 'enc-caught', cooldown: 20 });
    emit('encounters:outcome', { kind: e.kind, outcome: 'caught' });
  }
  function escaped(e) {
    rep(e.K, 3, 'Höll undan för Fjällhovet'); markMet(e);
    try { HR.addScore(80); } catch (err) {}
    say('De ger upp. Fjällhovet respekterar den som inte låter sig fångas. ' + e.K.bye, { tone: 'ok', key: 'enc-escaped', cooldown: 20 });
    emit('encounters:outcome', { kind: e.kind, outcome: 'escaped' });
    locFromWorld(e); depart(e, 0.2);
  }
  // ---- De grå: erbjudande om att lyftas ombord
  function offer(e) {
    e.phase = 'offer'; e.t = 0; e.timeout = 30; ui.key = '';
    var D = e.K.D * aspectK();
    setLegs(e, [{ to: [e.loc.x, D * 0.55, e.loc.z], dur: 0.14, hold: 0.3 }, { to: [0, D * 0.55, -D * 0.8], dur: 0.16, hold: 0 }]);
    beamOn(e, 0xbfe8ff);
    say('De grå riktar ett mjukt ljus mot oss och bjuder ombord. Du väljer själv – och du kan alltid gå tillbaka.', { tone: 'alien', key: 'enc-offer', cooldown: 30 });
  }
  function offerCard(e) {
    if (ui.key === 'offer') return;
    card('offer', 'Inbjudan ombord', 'Strålen lyfter dig till skivan om du vill. Du kan när som helst gå tillbaka via plattan.', [
      btn('Låt strålen lyfta dig', 'Du lyfts ombord på De grås farkost och kan gå omkring där.', board, 'pri'),
      btn('Tacka nej', 'Avböjer inbjudan. De grå flyger vidare.', decline)
    ], { bar: true });
  }
  function board() {
    var e = enc; if (!e || e.kind !== 'grey') return;
    if (e.phase !== 'offer') { if (e.phase === 'hail' || e.phase === 'tune') offer(e); else return; }
    if (!HR.places || !HR.places.get('saucer')) { decline(); return; }
    e.phase = 'beam'; e.t = 0; card(null); markMet(e);
    emit('encounters:outcome', { kind: e.kind, outcome: 'board' });
  }
  function decline() {
    var e = enc; if (!e || e.phase !== 'offer') return;
    beamOff(e); say('De grå noterar svaret. ' + e.K.bye, { tone: 'info', key: 'enc-decline', cooldown: 20 });
    depart(e, 1.0);
  }
  function beamOn(e, color) {
    if (e.beam) return;
    var h = 1, b = null;
    try { if (HR.fx && HR.fx.tractorCone) b = HR.fx.tractorCone(h, 0.22, { color: color, opacity: 0.3 }); } catch (err) { b = null; }
    if (!b) {
      var g = new THREE.CylinderGeometry(0.02, 0.22, 1, 24, 1, true); g.translate(0, -0.5, 0);
      var m = new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      var o = new THREE.Mesh(g, m); b = { object: o, dispose: function () { g.dispose(); m.dispose(); if (o.parent) o.parent.remove(o); } };
    }
    e.beam = b; HR.scene.add(b.object);
  }
  function beamOff(e) { if (e.beam) { try { e.beam.dispose(); } catch (err) {} if (e.beam.object && e.beam.object.parent) e.beam.object.parent.remove(e.beam.object); e.beam = null; } }
  function aimBeam(e) {
    if (!e.beam) return;
    var o = e.beam.object, g = e.craft.group;
    v1.set(0, e.craft.bottom, 0).applyQuaternion(g.quaternion).add(g.position);   // strålens spets under farkosten
    v2.copy(P.position).sub(v1); var len = v2.length() + 6; v2.normalize();
    o.position.copy(v1); v3.set(0, -1, 0); o.quaternion.setFromUnitVectors(v3, v2); o.scale.set(len, len, len);
  }

  function depart(e, wait) {
    if (e.phase === 'depart') return;
    e.phase = 'depart'; e.t = 0; e.wait = wait || 0; e.world = false; card(null); beamOff(e);
    var D = e.K.D * aspectK();
    e.depLegs = [{ to: [e.loc.x, e.loc.y + D * 0.7, e.loc.z], dur: 0.14, hold: 0.45 }, { to: [e.loc.x + D * 3, e.loc.y + D * 0.7, e.loc.z], dur: 0.16, hold: 0.3 }, { to: [e.loc.x + D * 3, e.loc.y + D * 40, e.loc.z - D * 60], dur: 0.4, hold: 0 }];
    e.legs = null;
  }
  function finish(silent) {
    var e = enc; if (!e) return; enc = null;
    beamOff(e); card(null);
    try { HR.world.remove('encounter:' + e.kind); } catch (err) {}
    if (e.craft.group.parent) e.craft.group.parent.remove(e.craft.group);
    try { e.craft.dispose(); } catch (err) {}
    fadeTo = 0; sv.last = sv.play; store();
    if (!silent) emit('encounters:end', { kind: e.kind });
  }

  // ---- uppdatering av ett pågående möte
  function updateEnc(dt, t) {
    var e = enc, K = e.K, S = HR.state, mode = S.mode;
    e.t += dt; e.craft.update(t);
    var inFlight = mode === 'flight' && !(HR.walk && HR.walk.place);
    // spelaren gick någon annanstans (reste sig ur stolen, landade): mötet avslutas stilla
    if (!inFlight && e.phase !== 'aboard' && e.phase !== 'depart') { if (e.phase === 'beam') { fadeTo = 0; } depart(e, 0); }

    switch (e.phase) {
      case 'approach':
        staticK = Math.max(staticK, 0.6);
        if (runLegs(e, dt)) hail(e);
        break;
      case 'hail':
        hover(e, dt); hailCard(e);
        e.timeout -= dt; ui.bar.style.transform = 'scaleX(' + U.clamp(e.timeout / 55, 0, 1).toFixed(3) + ')';
        if (e.timeout <= 0) { say('Ingen svarade. ' + K.bye, { tone: 'info', key: 'enc-timeout', cooldown: 20 }); emit('encounters:outcome', { kind: e.kind, outcome: 'ignored' }); depart(e, 0); }
        break;
      case 'tune': {
        hover(e, dt); tuneCard(e);
        var err = Math.abs(Math.log(S.freq / K.freq)), ok = err < 0.0022;
        e.tuneHold = ok ? e.tuneHold + dt : Math.max(0, e.tuneHold - dt * 2); e.tuneT -= dt;
        e.craft.mat.uniforms.uPow.value = 1 + (ok ? 0.8 * Math.min(1, e.tuneHold / 1.4) : 0);
        drawWave(e, t, err, ok);
        if (e.tuneHold >= 1.4) { e.craft.mat.uniforms.uPow.value = 1; tuneOk(e); }
        else if (e.tuneT <= 0) { e.phase = 'hail'; e.t = 0; e.timeout = 30; ui.key = ''; toast('Tonen gled undan. Du kan försöka igen eller bara svara.', 'info'); }
        break;
      }
      case 'talk':
        hover(e, dt);
        if (e.talkFallback != null) { e.talkFallback -= dt; if (e.talkFallback <= 0) { e.talkFallback = null; var f = e.talkEnd; e.talkEnd = null; if (f) f({ reason: 'end' }); } }
        else if (e.talkOpen && e.t > 1.5 && HR.dialog && HR.dialog.isOpen && !HR.dialog.isOpen()) { e.talkOpen = false; afterTalk(e); }   // skyddsnät om onEnd uteblev
        break;
      case 'offer':
        runLegs(e, dt); aimBeam(e); offerCard(e);
        e.timeout -= dt; ui.bar.style.transform = 'scaleX(' + U.clamp(e.timeout / 30, 0, 1).toFixed(3) + ')';
        if (e.timeout <= 0) decline();
        break;
      case 'beam': {
        runLegs(e, dt); aimBeam(e);
        if (HR.post) HR.post.params.shake = Math.max(HR.post.params.shake, 0.25 + e.t * 0.2);
        v1.copy(e.craft.group.position).sub(P.position).normalize().multiplyScalar(30); P.accel.add(v1);
        fadeTo = U.clamp((e.t - 1.2) / 1.4, 0, 1);
        if (e.t >= 2.9) {
          e.phase = 'aboard'; e.t = 0; beamOff(e); e.craft.group.visible = false; var okP = false; try { okP = HR.enterPlace('saucer'); } catch (err2) { okP = false; }
          fadeK = 1; fadeTo = 0;
          if (!okP) { e.craft.group.visible = true; depart(e, 0.5); }
        }
        break;
      }
      case 'aboard':
        e.craft.group.visible = false;
        if (inFlight && e.t > 0.3) backFromSaucer(e);
        break;
      case 'chase': {
        var g = e.craft.group; chaseMove(e, dt);
        var d = g.position.distanceTo(P.position); e.chaseT -= dt;
        if (d < 45) e.nearT += dt; else e.nearT = Math.max(0, e.nearT - dt * 0.5);
        if (uiT <= 0) chaseCard(e, d);
        if (e.nearT > 2.2) caught(e); else if (e.chaseT <= 0 || d > 2600) { if (d > 110) escaped(e); else caught(e); }
        break;
      }
      case 'return':
        if (runLegs(e, dt)) { e.phase = 'hail'; e.t = 0; e.timeout = 40; ui.key = ''; answer(); }
        break;
      case 'held':
        runLegs(e, dt); aimBeam(e);
        v1.copy(P.velocity).multiplyScalar(-3.5); P.accel.add(v1);
        if (e.t > 2.4) {
          beamOff(e);
          var fee = 0; try { if (HR.inv && HR.inv.count) { fee = Math.min(40, HR.inv.count('credits') | 0); if (fee > 0) HR.inv.take('credits', fee); } } catch (err3) { fee = 0; }
          rep(K, -2, 'Flydde från Fjällhovets anrop');
          toast(fee > 0 ? 'Fjällhovet tog ut en revirsavgift: ' + fee + ' krediter.' : 'Fjällhovet skrev upp en varning i tre exemplar.', 'warn');
          openTalk(e, K.tree, function () { afterTalk(e); });
        }
        break;
      case 'depart':
        if (e.wait > 0) { e.wait -= dt; hover(e, dt); if (e.wait <= 0) { e.craft.group.visible = true; } break; }
        if (!e.legs) { setLegs(e, e.depLegs); if (HR.post && inFlight) HR.post.params.shake = Math.max(HR.post.params.shake, 0.3); }
        if (runLegs(e, dt)) { finish(false); return; }
        break;
    }
    if (enc === e) { place(e, t); if (e.beam) aimBeam(e); }
  }
  function hover(e, dt) {
    hoverPoint(e.K, e.hover);
    if (e.legs && e.legI < e.legs.length) { runLegs(e, dt); return; }
    e.loc.x = U.damp(e.loc.x, e.hover.x, 2.5, dt); e.loc.y = U.damp(e.loc.y, e.hover.y, 2.5, dt); e.loc.z = U.damp(e.loc.z, e.hover.z, 2.5, dt);
    e.blinkT -= dt;
    if (e.blinkT <= 0) {   // ett litet omöjligt sidsteg: flyttar sig utan att accelerera
      e.blinkT = 3.5 + Math.random() * 4; var s = e.K.D * 0.07;
      if (Math.random() < 0.5) e.jx = (Math.random() < 0.5 ? -1 : 1) * s * (0.5 + Math.random()); else e.jy = (Math.random() - 0.5) * s * 1.5;
      if (Math.random() < 0.35) e.jx = e.jy = 0;
    }
  }
  function chaseMove(e, dt) {
    var g = e.craft.group;
    if (e.delay > 0) { e.delay -= dt; return; }
    v1.copy(P.position).sub(g.position); var d = v1.length(); if (d < 1) return; v1.multiplyScalar(1 / d);
    var sp = Math.min(d > 30 ? 400 : 0, d * 4);
    g.position.addScaledVector(v1, sp * dt);
    m1.lookAt(g.position, P.position, UP); q1.setFromRotationMatrix(m1); g.quaternion.slerp(q1, Math.min(1, dt * 6));
  }
  function backFromSaucer(e) {
    var K = e.K;
    if (!hasFlag('aboard:saucer')) {
      flag('aboard:saucer'); rep(K, 6, 'Besökte De grås farkost');
      if (give('signal-crystal', 2)) toast('I lastrummet ligger 2 signalkristaller och ett vattnat krukväxtskott.', 'ok');
    }
    checkBlueprint(K);
    e.craft.group.visible = true;
    hoverPoint(K, e.hover); e.loc.copy(e.hover); e.from.copy(e.loc); e.legs = null;
    fadeK = 1; fadeTo = 0;
    say('Vi sitter i pilotstolen igen. Skeppsklockan har gått fyra minuter. ' + K.bye, { tone: 'ok', key: 'enc-back', cooldown: 20 });
    emit('encounters:outcome', { kind: e.kind, outcome: 'returned' });
    depart(e, 3.5);
  }
  function drawWave(e, t, err, ok) {
    var c = ui.ctx; if (!c) return; var w = ui.cv.width, h = ui.cv.height, i, x;
    c.clearRect(0, 0, w, h);
    var ratio = HR.state.freq / e.K.freq, k1 = 0.2, k2 = 0.2 * (1 + (ratio - 1) * 14);
    c.lineWidth = 2; c.strokeStyle = e.K.color; c.beginPath();
    for (x = 0; x <= w; x += 3) { var y = h / 2 + Math.sin(x * k1 - t * 5) * h * 0.3; if (x) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke();
    c.strokeStyle = ok ? '#8fe3a2' : '#7fd6ff'; c.beginPath();
    for (x = 0; x <= w; x += 3) { var y2 = h / 2 + Math.sin(x * k2 - t * 5) * h * 0.3; if (x) c.lineTo(x, y2); else c.moveTo(x, y2); } c.stroke();
    if (uiT <= 0) {
      ui.read.innerHTML = 'Deras <b>' + fmtF(e.K.freq) + '</b> · din <b>' + fmtF(HR.state.freq) + '</b>' + (ok ? ' · <b>i takt – håll kvar</b>' : (ratio > 1 ? ' · för högt ◀' : ' · för lågt ▶'));
      ui.bar.style.transform = 'scaleX(' + U.clamp(ok ? e.tuneHold / 1.4 : e.tuneT / 40, 0, 1).toFixed(3) + ')';
    }
  }

  // ------------------------------------------------------------------ utlösare
  function nearestStarDist() {
    var L = HR.world.list, best = Infinity, p = P.position;
    for (var i = 0; i < L.length; i++) { var en = L[i]; if (!en.active || en.kind !== 'star') continue; var d = en.position.distanceToSquared(p); if (d < best) best = d; }
    return Math.sqrt(best);
  }
  function kindReady(kind) { var c = sv.cd[kind]; return c == null || sv.play - c > 600; }
  function updateTriggers(dt) {
    var S = HR.state;
    if (!canStart()) return;
    if (HR.story && HR.story.busy && HR.story.busy()) return;   // aldrig mitt i guiden
    sv.play += dt;
    var f = S.freq, onH = Math.abs(Math.log(f / H_LINE)) < 0.003, inHole = f > H_LINE * 1.004 && f < OH_LINE * 1.002;
    trig.h = onH ? trig.h + dt : Math.max(0, trig.h - dt * 0.5);
    trig.hole = inHole ? trig.hole + dt : Math.max(0, trig.hole - dt * 0.5);
    trig.hyper = S.hyperOn ? trig.hyper + dt : Math.max(0, trig.hyper - dt);
    trig.farChk -= dt; if (trig.farChk <= 0) { trig.farChk = 2; trig.isFar = nearestStarDist() > 700; }
    trig.far = trig.isFar ? trig.far + dt : Math.max(0, trig.far - dt);
    if (sv.play < 75 || sv.play - sv.last < 240) return;
    var pick = null;
    if (trig.h > 20 && kindReady('grey')) pick = 'grey';
    else if (trig.hyper > 25 && kindReady('mantis')) pick = 'mantis';
    else if (trig.hole > 30 && kindReady('nordic')) pick = 'nordic';
    else if (trig.far > 40 && kindReady('reptilian')) pick = 'reptilian';
    else {
      var nd = 0, D = S.discoveries; for (var k in D) nd++;
      if (nd >= 8 && !sv.n.grey && !sv.n.mantis && !sv.n.nordic && !sv.n.reptilian) pick = 'grey';   // första mötet efter 8 upptäckter
      else {
        trig.rollT -= dt;
        if (trig.rollT <= 0) {
          trig.rollT = 60;
          if (nd >= 5 && sv.play - sv.last > 420 && Math.random() < 0.14) {
            var c = ORDER.filter(kindReady); if (c.length) pick = c[(Math.random() * c.length) | 0];
          }
        }
      }
    }
    if (pick) { trig.h = trig.hole = trig.hyper = trig.far = 0; trigger(pick, { force: false }); }
  }

  // ------------------------------------------------------------------ platsen 'saucer'
  var SR = 9.0;   // rummets radie
  var saucer = { chars: [], walker: null, fxs: [], lights: [], told: false, returnPending: false, planet: null };
  function registerSaucer() {
    if (!HR.places || !HR.places.register) return;
    var place = {
      id: 'saucer', name: 'De grås farkost', attached: false, tags: ['alien', 'saucer', 'greys'],
      spawn: { pos: [0, 0, 6.3], yaw: 0 }, gravity: 7.5, ambient: 0.62, space: false, killY: -20,
      colliders: [], interact: [],
      groundAt: function (x, z) { return x * x + z * z < (SR + 1) * (SR + 1) ? 0 : null; },
      bounds: { minX: -SR, maxX: SR, minZ: -SR, maxZ: SR },
      build: function (group) { try { buildSaucer(group, place); } catch (err) { HR.fail('encounters:saucer', err); } },
      onEnter: function () {
        try { if (HR.fx && HR.fx.setFog) HR.fx.setFog(0x8fa6b8, 14, 70); } catch (e) {}
        try { if (HR.chars && HR.chars.light) { HR.chars.light.ambient.setRGB(0.5, 0.56, 0.62); HR.chars.light.key.setRGB(0.95, 1.0, 1.05); HR.chars.light.rim.setRGB(0.55, 0.8, 1.0); } } catch (e) {}
        saucer.returnPending = false;
        folkloreOnce();
        try { HR.discover('encounter:saucer', { title: 'Ombord på De grås farkost', text: 'Ett runt rum utan hörn eller skarvar, med ljus som inte kommer någonstans ifrån. Undersökningsbordet ur berättelserna används här bara till krukväxter. Påhitt i spelet, byggt på UFO-folklore – inget sådant möte är belagt.', kind: 'encounter', real: false, points: 200 }); } catch (e) {}
        say('Vi är ombord på De grås farkost – i spelets påhitt. De iakttar och frågar, mer gör de inte. Plattan bakom dig tar dig tillbaka till Lyssnaren när du vill.', { tone: 'alien', key: 'enc-saucer-in', cooldown: 40 });
      },
      onExit: function () {
        try { if (HR.chars && HR.chars.resetLight) HR.chars.resetLight(); } catch (e) {}
        try { if (HR.fx && HR.fx.clearFog) HR.fx.clearFog(); } catch (e) {}
      },
      update: function (dt, t) {
        var w = HR.walk, r = Math.hypot(w.pos.x, w.pos.z), max = SR - 0.75;
        if (r > max) { w.pos.x *= max / r; w.pos.z *= max / r; }
        if (saucer.walker) { try { saucer.walker.update(dt); } catch (e) {} }
        if (saucer.planet) saucer.planet.uniforms.uT.value = t;
      }
    };
    HR.places.register(place);
  }
  function nameOf(group, i) { try { var fn = HR.data.beings && HR.data.beings.fn; if (fn && fn.name) return fn.name(group, (i * 0.37 + 0.11) % 1); } catch (e) {} return null; }
  function buildSaucer(group, place) {
    var fx = HR.fx, M = fx && fx.mat, i;
    function alloy(tint) { var m = M && M.alienAlloy ? M.alienAlloy({ tint: tint }).clone() : new THREE.MeshStandardMaterial({ color: tint, metalness: 0.7, roughness: 0.3 }); m.side = THREE.DoubleSide; return m; }
    // --- skalet: golv, vägg och kupol som EN sömlös svarvad yta
    var prof = [[0.001, 0], [4, 0], [7.6, 0], [8.4, 0.06], [8.85, 0.35], [9.0, 0.95], [9.0, 2.0], [8.8, 3.0], [8.1, 3.95], [6.8, 4.75], [4.9, 5.35], [2.6, 5.72], [0.001, 5.85]], pts = [];
    for (i = 0; i < prof.length; i++) pts.push(new THREE.Vector2(prof[i][0], prof[i][1]));
    var sg = new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(60), 80); sg.computeVertexNormals();
    (function () { var N = sg.attributes.normal.array, rows = 61, seg = 80, r; for (r = 0; r < rows; r++) { var a = r * 3, b = (seg * rows + r) * 3, x = N[a] + N[b], y = N[a + 1] + N[b + 1], z = N[a + 2] + N[b + 2], l = Math.hypot(x, y, z) || 1; N[a] = N[b] = x / l; N[a + 1] = N[b + 1] = y / l; N[a + 2] = N[b + 2] = z / l; } })();
    (function () { var uv = sg.attributes.uv; for (var k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 56, uv.getY(k) * 20); })();
    // normalerna ska peka inåt (mot rummet) för rätt ljus
    (function () { var N = sg.attributes.normal, Pp = sg.attributes.position, k, flip = 0; for (k = 0; k < N.count; k += 97) { if (N.getX(k) * Pp.getX(k) + N.getZ(k) * Pp.getZ(k) + N.getY(k) * (Pp.getY(k) - 2) > 0) flip++; else flip--; } if (flip > 0) for (k = 0; k < N.count; k++) N.setXYZ(k, -N.getX(k), -N.getY(k), -N.getZ(k)); })();
    var shell = new THREE.Mesh(sg, alloy(0xc4ced6)); group.add(shell);
    // --- ljus från ingenstans: inga armaturer, bara ljus
    var l1 = new THREE.PointLight(0xdff0ff, 0.95, 26, 1.4); l1.position.set(0, 4.6, 0); group.add(l1);
    var l2 = new THREE.PointLight(0xbfe0ff, 0.5, 16, 1.6); l2.position.set(-4.5, 1.6, 3.5); group.add(l2);
    var l3 = new THREE.PointLight(0xfff0e0, 0.45, 16, 1.6); l3.position.set(5, 1.4, 2.5); group.add(l3);
    // svag ljusrand i hålkälen och en ring i golvet
    var strip = M && M.lightStrip ? M.lightStrip({ color: 0xcfeaff }) : new THREE.MeshBasicMaterial({ color: 0xcfeaff });
    var soft = M && M.emissive ? M.emissive({ color: 0x9fc4dc, power: 0.55 }) : new THREE.MeshBasicMaterial({ color: 0x6f8ca0 });
    var cove = new THREE.Mesh(new THREE.TorusGeometry(8.52, 0.025, 6, 96), strip); cove.rotation.x = Math.PI / 2; cove.position.y = 0.1; group.add(cove);
    var ring = new THREE.Mesh(new THREE.RingGeometry(2.55, 2.62, 72), soft); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.012; group.add(ring);
    var ring2 = new THREE.Mesh(new THREE.RingGeometry(5.6, 5.64, 96), soft); ring2.rotation.x = -Math.PI / 2; ring2.position.y = 0.012; group.add(ring2);

    // --- stjärnkartan i mitten
    var ped = new THREE.Mesh(new THREE.LatheGeometry([[0.001, 0], [1.25, 0], [1.2, 0.1], [0.75, 0.22], [0.5, 0.5], [0.62, 0.78], [0.85, 0.86], [0.001, 0.9]].map(function (a) { return new THREE.Vector2(a[0], a[1]); }), 40), alloy(0xaab6c0));
    ped.geometry.computeVertexNormals(); group.add(ped);
    place.colliders.push([-0.8, 0, -0.8, 0.8, 0.9, 0.8]);
    if (fx && fx.holoGalaxy) {
      var gal = fx.holoGalaxy(1.9, { color: 0x9fd8ff, count: HR.lowPower ? 1200 : 2600 }); gal.object.position.set(0, 2.05, 0); gal.object.rotation.x = 0.32; group.add(gal.object); saucer.fxs.push(gal);
      var hr = fx.holoRing(1.05, { color: 0x7fd6ff }); hr.object.position.set(0, 0.95, 0); group.add(hr.object); saucer.fxs.push(hr);
      var cone = fx.tractorCone ? fx.tractorCone(1.6, 1.9, { color: 0x7fd6ff, opacity: 0.07 }) : null;
      if (cone) { cone.object.position.set(0, 0.92, 0); cone.object.rotation.x = Math.PI; group.add(cone.object); saucer.fxs.push(cone); }
      var t1 = fx.holoText('ZETA RETICULI\n39 ljusår · ur berättelsen från 1961', { size: 0.11, color: 0xffe9a8 }); t1.object.position.set(1.15, 2.72, 0.5); group.add(t1.object); saucer.fxs.push(t1);
      var t2 = fx.holoText('SOLEN', { size: 0.1, color: 0x9fd8ff }); t2.object.position.set(-0.95, 1.72, 0.7); group.add(t2.object); saucer.fxs.push(t2);
      saucer.labels = [t1.object, t2.object];
    }
    var s1 = glowSprite(0xffe9a8, 0.34, 1); s1.position.set(0.72, 2.42, 0.42); group.add(s1);
    var s2 = glowSprite(0x9fd8ff, 0.26, 1); s2.position.set(-0.62, 1.93, 0.55); group.add(s2);
    var lg = new THREE.BufferGeometry().setFromPoints([s1.position, s2.position]);
    group.add(new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false })));

    // --- undersökningsbordet: används INTE på spelaren. Här står krukväxter.
    var tx = -5.3, tz = -1.4, tparts = [];
    var slab = new THREE.CylinderGeometry(1, 1, 0.1, 40); tparts.push({ g: slab, m: mtx(tx, 0.92, tz, 0, 0.5, 0, 1.15, 1, 0.5) });
    var stalk = new THREE.LatheGeometry([[0.001, 0], [0.55, 0], [0.42, 0.08], [0.16, 0.3], [0.13, 0.7], [0.3, 0.86], [0.001, 0.88]].map(function (a) { return new THREE.Vector2(a[0], a[1]); }), 24); stalk.computeVertexNormals();
    tparts.push({ g: stalk, m: mtx(tx, 0, tz) });
    group.add(new THREE.Mesh(merge(tparts), alloy(0xb4c0ca)));
    place.colliders.push([tx - 1.05, 0, tz - 0.75, tx + 1.05, 0.97, tz + 0.75]);
    var potM = M && M.plastic ? M.plastic({ tint: 0xb9704a }) : new THREE.MeshStandardMaterial({ color: 0xb9704a });
    var leafM = M && M.plastic ? M.plastic({ tint: 0x3f9a4c }).clone() : new THREE.MeshStandardMaterial({ color: 0x3f9a4c }); leafM.side = THREE.DoubleSide;
    var pots = [], leaves = [], rr = U.rng('enc-plants');
    for (i = 0; i < 4; i++) {
      var ang = 0.5, off = (i - 1.5) * 0.52, px = tx + Math.cos(ang) * off, pz = tz - Math.sin(ang) * off, ph = 0.14 + rr() * 0.06;
      pots.push({ g: new THREE.CylinderGeometry(0.1, 0.075, ph, 12), m: mtx(px, 0.97 + ph / 2, pz) });
      var nl = 5 + (rr() * 4 | 0);
      for (var j = 0; j < nl; j++) {
        var la = rr() * TAU, lt = 0.35 + rr() * 0.7, ll = 0.16 + rr() * 0.2;
        var lgeo = new THREE.SphereGeometry(1, 6, 4);
        leaves.push({ g: lgeo, m: new THREE.Matrix4().multiplyMatrices(mtx(px, 0.97 + ph, pz, 0, la, 0), new THREE.Matrix4().multiplyMatrices(mtx(0, 0, 0, 0, 0, lt), mtx(0, ll * 0.9, 0, 0, 0, 0, 0.012, ll, 0.05 + rr() * 0.03))) });
      }
    }
    group.add(new THREE.Mesh(merge(pots), potM)); group.add(new THREE.Mesh(merge(leaves), leafM));
    var halo = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.018, 6, 48), strip); halo.rotation.x = Math.PI / 2; halo.position.set(tx, 2.75, tz); group.add(halo);
    var tl = new THREE.PointLight(0xe8fff0, 0.5, 6, 1.5); tl.position.set(tx, 2.5, tz); group.add(tl);

    // --- fönstret: en bild av jorden, följer väggens rundning
    var wg = new THREE.CylinderGeometry(SR - 0.06, SR - 0.06, 2.3, 48, 1, true, Math.PI - 0.62, 1.24); wg.translate(0, 2.0, 0);
    var wm = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 } }, side: THREE.DoubleSide, transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'precision highp float; uniform float uT; varying vec2 vUv;\n' +
        'float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n' +
        'float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), f.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + vec2(1.0, 1.0)), f.x), f.y); }\n' +
        'float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ s += a * vn(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }\n' +
        'void main(){ vec2 uv = vUv; vec2 q = (uv - 0.5) * vec2(4.2, 1.0) * 2.0;\n' +
        '  float edge = smoothstep(1.0, 0.82, length(q / vec2(4.0, 0.98)));\n' +
        '  vec3 col = vec3(0.004, 0.006, 0.014); vec2 sp = floor(uv * vec2(520.0, 130.0)); float st = step(0.9965, h1(sp)); col += vec3(0.8, 0.88, 1.0) * st * (0.5 + 0.5 * sin(uT * 2.0 + h1(sp + 3.0) * 40.0));\n' +
        '  vec2 pc = q - vec2(-0.9, -0.12); float r = length(pc) / 0.78;\n' +
        '  if (r < 1.0) { float z = sqrt(1.0 - r * r); vec3 n = vec3(pc / 0.78, z); float lon = atan(n.x, n.z) + uT * 0.02, lat = asin(clamp(n.y, -1.0, 1.0));\n' +
        '    float land = smoothstep(0.5, 0.56, fbm(vec2(lon * 1.6, lat * 2.2) + 2.0)); float cl = smoothstep(0.52, 0.75, fbm(vec2(lon * 2.6 + uT * 0.01, lat * 4.0) + 9.0));\n' +
        '    vec3 sea = mix(vec3(0.02, 0.09, 0.28), vec3(0.05, 0.25, 0.5), z); vec3 ld = mix(vec3(0.1, 0.3, 0.1), vec3(0.45, 0.38, 0.22), fbm(vec2(lon, lat) * 5.0)); ld = mix(ld, vec3(0.9), smoothstep(1.15, 1.35, abs(lat)));\n' +
        '    vec3 s = mix(sea, ld, land); s = mix(s, vec3(1.0), cl * 0.85); float d = clamp(dot(n, normalize(vec3(0.75, 0.35, 0.55))), 0.0, 1.0);\n' +
        '    s *= 0.03 + 1.25 * d; s += vec3(0.3, 0.55, 1.0) * pow(1.0 - z, 2.5) * (0.25 + d); col = s; }\n' +
        '  else { col += vec3(0.25, 0.5, 1.0) * smoothstep(1.12, 1.0, r) * 0.45 * smoothstep(-0.6, 0.6, dot(normalize(pc), normalize(vec2(0.75, 0.35)))); }\n' +
        '  vec2 mc = q - vec2(1.55, 0.42); float mr = length(mc) / 0.13; if (mr < 1.0) { float mz = sqrt(1.0 - mr * mr); col = vec3(0.72, 0.7, 0.66) * (0.03 + clamp(dot(vec3(mc / 0.13, mz), normalize(vec3(0.75, 0.35, 0.55))), 0.0, 1.0)) * (0.8 + 0.3 * vn(mc * 60.0)); }\n' +
        '  gl_FragColor = vec4(col * 1.15, edge); }'
    });
    group.add(new THREE.Mesh(wg, wm)); saucer.planet = wm;
    var wl = new THREE.PointLight(0x6fa8ff, 0.4, 9, 1.6); wl.position.set(0, 2.1, -7.4); group.add(wl);

    // --- utgångsplattan (där du kommer in): ljuspelare tillbaka till Lyssnaren
    var pad = new THREE.Mesh(new THREE.CircleGeometry(1.0, 48), M && M.emissive ? M.emissive({ color: 0xbfe8ff, power: 0.8 }) : new THREE.MeshBasicMaterial({ color: 0x9fc8e0 })); pad.rotation.x = -Math.PI / 2; pad.position.set(0, 0.015, 6.3); group.add(pad);
    var padRing = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.03, 6, 64), strip); padRing.rotation.x = Math.PI / 2; padRing.position.set(0, 0.03, 6.3); group.add(padRing);
    if (fx && fx.tractorCone) { var pc = fx.tractorCone(4.3, 1.05, { color: 0xbfe8ff, opacity: 0.1 }); pc.object.position.set(0, 4.3, 6.3); group.add(pc.object); saucer.fxs.push(pc); }
    if (fx && fx.dustMotes) { try { var dm = fx.dustMotes([-7, 0.3, -7, 7, 4.5, 7], { count: HR.lowPower ? 90 : 220, color: 0xdff0ff }); group.add(dm.object); saucer.fxs.push(dm); } catch (e) {} }

    // --- de som bor här: en lång grå och tre grå
    var C = HR.chars, leader = null, greys = [];
    if (C && C.make) {
      try {
        leader = C.make('tall-grey', { seed: 4, name: nameOf('grey', 0) || 'Den långa' }); leader.group.position.set(1.9, 0, -1.3); leader.group.rotation.y = -0.35 + Math.PI; group.add(leader.group);
        leader.lookAtPlayer(true); saucer.chars.push(leader);
        var spots = [[-4.2, -0.2, Math.PI * 0.62], [-1.6, -6.4, 0], [3.6, 2.6, Math.PI * 0.8]];
        for (i = 0; i < 3; i++) {
          var c = C.make('grey', { seed: 11 + i * 7, name: nameOf('grey', i + 1) || 'Grå' }); c.group.position.set(spots[i][0], 0, spots[i][1]); c.group.rotation.y = spots[i][2]; group.add(c.group);
          greys.push(c); saucer.chars.push(c);
        }
        greys[0].setState('work'); greys[1].setState('idle'); greys[2].lookAtPlayer(true); greys[0].lookAtPlayer(false);
        if (C.walker) {
          saucer.walker = C.walker(greys[2], { speed: 0.7, blocked: function (x, z) { var r = Math.hypot(x, z); return r > 7.3 || r < 1.9 || (Math.abs(x - tx) < 1.6 && Math.abs(z - tz) < 1.3) || Math.hypot(x, z - 6.3) < 1.6; } });
          saucer.walker.wander([[3.6, 2.6], [5.6, -1.5], [3.2, -5.2], [6.2, 1.8], [2.6, 4.6]], { pause: [3, 7] });
        }
      } catch (err) { HR.fail('encounters:chars', err); }
    }
    saucer.leader = leader; saucer.greys = greys;

    // --- saker att göra
    function talk(treeId, npc, kind, after) {
      var ok = false;
      try { if (HR.dialog && HR.dialog.open) ok = HR.dialog.open(treeId, { npc: npc || null, kind: kind, faction: 'de-stilla', translate: true, onEnd: function (info) { try { after && after(info); } catch (e) {} } }); } catch (e) {}
      if (!ok) say('De ser på dig länge utan att blinka. Sedan nickar en av dem, nästan artigt.', { tone: 'alien', key: 'enc-notalk', cooldown: 8 });
      return ok;
    }
    place.interact.push(
      { id: 'saucer-exit', position: new THREE.Vector3(0, 1.0, 6.3), radius: 2.2, label: 'Ställ dig på plattan – tillbaka till Lyssnaren', onUse: function () { leaveSaucer(); } },
      { id: 'saucer-leader', position: new THREE.Vector3(1.9, 1.7, -1.3), radius: 3.0, label: 'Prata med den långa grå', onUse: function () {
        talk('meet-tall-grey', leader, 'tall-grey', function () { flag('met:greys'); checkBlueprint(KINDS.grey); }); } },
      { id: 'saucer-greys', position: new THREE.Vector3(-1.6, 1.1, -6.4), radius: 2.8, label: 'Svara på de grås fråga', onUse: function () {
        saucer.returnPending = false;
        talk('aboard-saucer', greys[1] || null, 'grey', function () { flag('met:greys'); if (saucer.returnPending) { saucer.returnPending = false; leaveSaucer(); } }); } },
      { id: 'saucer-map', position: new THREE.Vector3(0, 1.6, 0), radius: 3.2, label: 'Fråga om stjärnkartan', onUse: function () {
        var first = false; try { first = HR.discover('encounter:zeta-karta', { title: 'Stjärnkartan: Zeta Reticuli', text: 'De grå pekar ut dubbelstjärnan Zeta Reticuli, 39 ljusår bort. Stjärnorna finns på riktigt. Att besökare skulle komma därifrån är folklore: det bygger på en tolkning från 1960-talet av Betty Hills ritade "stjärnkarta". Inga planeter är bekräftade där.', kind: 'encounter', real: false, points: 120 }); } catch (e) {}
        if (first) rep(KINDS.grey, 2, 'Frågade om stjärnkartan');
        if (leader) { try { leader.say(4); } catch (e) {} }
        say('De pekar ut Zeta Reticuli, 39 ljusår bort. Stjärnorna finns på riktigt – att någon kommer därifrån är folklore från 1960-talet.', { tone: 'science', key: 'enc-map', cooldown: 15 }); } },
      { id: 'saucer-table', position: new THREE.Vector3(tx + 0.6, 1.1, tz + 0.3), radius: 2.4, label: 'Se på undersökningsbordet', onUse: function () {
        if (greys[0]) { try { greys[0].say(3); } catch (e) {} }
        say('Undersökningsbordet ur berättelserna. Här står bara krukväxter på det: de tar skott, aldrig hela plantan. Ingen rör dig.', { tone: 'alien', key: 'enc-table', cooldown: 15 }); } },
      { id: 'saucer-window', position: new THREE.Vector3(0, 1.8, -8.2), radius: 3.0, label: 'Se ut genom fönstret', onUse: function () {
        say('Fönstret visar jorden, var farkosten än är. Det är en bild, inte en ruta. De brukar bli tysta här, säger de.', { tone: 'alien', key: 'enc-window', cooldown: 15 }); } }
    );
  }
  function leaveSaucer() {
    if (!(HR.walk && HR.walk.place && HR.walk.place.id === 'saucer')) return;
    fadeK = 1; fadeTo = 0;
    try { HR.leavePlace(); } catch (e) { HR.fail('encounters:leave', e); }
  }

  // ------------------------------------------------------------------ modul
  var api = {
    trigger: function (kind, opts) { try { return trigger(kind, opts); } catch (err) { HR.fail('encounters:trigger', err); return false; } },
    phase: function () { return enc ? enc.phase : null; },
    answer: answer, flee: flee, tune: tune, board: board, decline: decline, giveUp: giveUp,
    end: function () { if (enc) { if (HR.walk && HR.walk.place && HR.walk.place.id === 'saucer') leaveSaucer(); if (enc) depart(enc, 0); } },
    kinds: function () { return ORDER.slice(); },
    _enc: function () { return enc; }
  };
  Object.defineProperty(api, 'active', { enumerable: true, get: function () { return enc ? enc.kind : null; } });
  HR.encounters = api;

  HR.register({
    id: 'encounters',
    init: function () {
      P = HR.player; load(); buildUI(); registerSaucer();
      HR.bus.on('saucer:return', function () { saucer.returnPending = true; });
      HR.bus.on('saucer:tour', function () { try { HR.discover('encounter:zeta-karta', { title: 'Stjärnkartan: Zeta Reticuli', text: 'De grå visar sitt skepp och sin karta. Stjärnan Zeta Reticuli finns på riktigt, 39 ljusår bort; berättelsen om besökare därifrån är folklore.', kind: 'encounter', real: false, points: 120 }); } catch (e) {} });
      HR.bus.on('rep', function () { for (var i = 0; i < ORDER.length; i++) if (hasFlag(KINDS[ORDER[i]].met)) checkBlueprint(KINDS[ORDER[i]]); });
    },
    update: function (dt, t) {
      if (!P) return;
      uT.value = t; uiT -= dt;
      if (enc) updateEnc(dt, t); else updateTriggers(dt);
      if (uiT <= 0) uiT = 0.2;
      trig.saveT = (trig.saveT || 0) + dt; if (trig.saveT > 15) { trig.saveT = 0; store(); }
      // brus över instrumenten och vit toning
      staticK = Math.max(0, staticK - dt * 0.7);
      var so = staticK * (0.45 + 0.4 * Math.random());
      if (ui.staticEl && (so > 0.004 || ui.staticOn)) { ui.staticOn = so > 0.004; ui.staticEl.style.opacity = so.toFixed(3); ui.staticEl.style.backgroundPosition = '0 ' + ((t * 240) % 9 | 0) + 'px'; }
      if (fadeK !== fadeTo || ui.fadeOn) {
        fadeK = fadeTo > fadeK ? fadeTo : Math.max(fadeTo, fadeK - dt * 0.9);
        ui.fadeOn = fadeK > 0.004; if (ui.fade) ui.fade.style.opacity = fadeK.toFixed(3);
      }
    }
  });
})();
