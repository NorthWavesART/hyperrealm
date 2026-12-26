/* Hyperrealm — chars.js  (HR.chars)
   Procedurella varelser: människor, robotar, androider, AI-hologram, Greys, Mantis, Nordics, Reptilians,
   energivarelser m.m. Allt byggs av primitiv geometri (inga tillgångar) och ritas med EN skinnad mesh per
   figur (egen vertex-skinning i shadern) + ev. en partikelpunktmoln + en skuggfläck. HR.chars finns direkt
   när filen laddats (inte först i init), så senare moduler kan använda den i sin init.

   ============================== API ==============================
   HR.chars.kinds() -> ['human-spacer', ...]            alla kända kind-id (inbyggda + HR_DATA.beings.kinds)
   HR.chars.body(kind) -> body-objekt (kopia)           de kroppsparametrar som används för ett kind-id

   HR.chars.make(kindOrBody, opts) -> char
       kindOrBody  kind-id (sträng) ELLER ett body-objekt:
                   { plan:'humanoid'|'insectoid'|'serpentine-humanoid'|'floating'|'quadruped'|'cephalopod'|
                          'swarm'|'hologram', heightM, headScale, eyeSize, eyeColor, skin, skin2,
                     limbThickness, arms(2|4), fingers, neckLength, build:'slim'|'average'|'heavy'|'spindly',
                     features:[...], outfit, outfitColor, accent,
                     head?:'human'|'grey'|'reptile'|'dome'|'visor'|'round' (valfri; gissas annars),
                     hair?:'short'|'crop'|'long'|'bun'|'tail'|'crest'|'bald'|'none', hairColor?, human?:bool,
                     hoverM? (svävhöjd för plan 'floating' utan glow-core), base?:'kind-id' }
                   Samma skalor som data/beings.js (1 = människa; eyeSize 0 = inga ögon). Saknade fält fylls
                   från `base`, annars från en mall som passar plan/features. Ett kind-id slås först upp i
                   HR_DATA.beings.kinds[].body (data vinner över de inbyggda mallarna), sedan fn.bodyFor(id).
                   Extra features utöver briefens lista: 'claws','slit-pupil','luminous','seams','pauldrons',
                   'feathers','fade-legs','small-nose','thin-hair'.
                   plan 'floating': med 'glow-core'/'translucent' = energivarelse (heightM = hela figuren, svävar
                   0,3 m över golvet), annars drönare (heightM = kroppens diameter, svävar i ögonhöjd).
                   'exposed-joints'/'treads' ger en helt mekanisk kropp (utom för kind cyborg/android).
       opts        { seed:0 (heltal: deterministisk variation i längd, hy, hår, färg), name, scale:1,
                     lod:'auto' (hoppa över animation > 40 m från kameran; 'off' = animera alltid),
                     shadow:true (mjuk skuggfläck under fötterna), vary:true (false = ingen slumpvariation) }
       char = {
         group        THREE.Group. Fötterna står på y = 0 i gruppens origo, figuren tittar mot -Z (yaw 0 =
                      samma som HR.walk yaw 0). 1 enhet = 1 meter. Lägg gruppen i din plats: place.add(char.group).
         height       total höjd i meter (med opts.scale). radius  ungefärlig kollisionsradie (m)
         kind, name, body
         update(dt,t) animerar. BEHÖVER INTE ANROPAS: modulen uppdaterar själv alla figurer som sitter i
                      scenen och är synliga. Att anropa den ändå är ofarligt (en gång per bildruta räknas).
         setState(s)  'idle'|'walk'|'run'|'talk'|'sit'|'work'|'float'   (mjuk övergång)
         setSpeed(v)  m/s; styr stegfrekvens och steglängd (walker gör det åt dig)
         lookAt(v)    Vector3 i FÖRÄLDERNS rum (samma rum som group.position) eller null = titta rakt fram.
                      Huvud och ögon följer mjukt, begränsat till ±75°.
         lookAtPlayer(on)  true = följ spelarens ögon automatiskt när HR.walk är aktiv (inom 9 m)
         say(seconds) mun/ljus-animation + gester så länge
         setMood(m)   'neutral'|'happy'|'worried'|'angry'|'curious'|'sad'
         headPos(out) -> Vector3 huvudets mitt i förälderns rum (för namnskyltar/pratbubblor)
         dispose()    tar bort ur föräldern och frigör GPU-resurser
       }
   HR.chars.walker(char, opts) -> { goTo(x,z,onArrive?), wander(area, {pause:[min,max]}), follow(getVec3, dist),
                                    stop(), update(dt), moving, speed }
       Flyttar char.group i förälderns XZ-plan. area = {minX,maxX,minZ,maxZ} eller en lista vägpunkter
       ([[x,z],...] / [{x,z}] / [Vector3]). opts { speed:1.3 (m/s), run:false, turn:6, blocked(x,z)->bool,
       groundAt(x,z)->y, avoidPlayer:true }. Du anropar walker.update(dt) varje bildruta (i platsens update).
       wander(area,{pause:[1.5,5], loop:true (gå vägpunkterna i ordning)}). goTo:s onArrive får false om
       vägen var blockerad. faceTo(x,z) vrider direkt. Undviker spelaren (HR.walk.pos) och andra gångare —
       förutsätter att figuren ligger direkt i platsens grupp. walker.dispose() när figuren tas bort.
       Gångaren sätter char.state 'walk' och tillbaka; sätt 'sit'/'work'/'talk' själv när den står still.
   HR.chars.portrait(kindOrBody, sizePx, opts) -> <canvas> (ny canvas varje gång; bilden cachas per kind+seed).
       Ritar först en 2D-siluett och byter till en 3D-renderad byst inom några bildrutor. opts { seed, mood }.
   HR.chars.light = { ambient:Color, key:Color, rim:Color, keyDir:Vector3 (vy-rum) }  delat ljus för alla
       figurer. Figurerna använder INTE scenens lampor (de ska se bra ut även i mörka rum); en plats kan
       tona dem genom att ändra dessa färger i onEnter och återställa med HR.chars.resetLight().
   HR.chars.count() -> antal levande figurer
   Kostnad: 1 mesh (~3 000 hörn) + 1 skuggfläck (+ 1 punktmoln för svärm/energi) per figur, ~0,02 ms/bildruta.
   Hologram (plan 'hologram' / feature 'translucent') använder modulens egen skinnade hologram-shader.
   Realism (runda 3): hud med inlindat ljus och varm terminator ("genomlysning"), procedurell ansiktsmålning
   (ögonhålor, kinder, näs-läppveck, skäggstubb) och relief via skärmrymdsderivator (porer, tygveck, hårstrån
   med anisotropisk glans), iris med fibrer + limbalring, ögonvitor, fransar, läppar, näsvingar. Tomgång:
   andning, viktförskjutning mellan benen, blickar åt sidan, axelryck, dubbelblinkningar. Gång: steglängd
   som följer den faktiska benamplituden (mindre glid), häl-/tåavrullning och höftsväng. API oförändrat.
   ================================================================== */
(function () {
  'use strict';
  var HR = window.HR; if (!HR || !HR.THREE) return;
  var THREE = HR.THREE, U = HR.util;
  var MAXB = 32, TAU = Math.PI * 2, PI = Math.PI;
  var clamp = U.clamp, lerp = U.lerp;
  function damp(a, b, l, dt) { return a + (b - a) * (1 - Math.exp(-l * dt)); }

  // ------------------------------------------------------------------ färg
  var _c = new THREE.Color();
  function rgb(x, def) {
    if (x == null) x = def == null ? 0x888888 : def;
    if (Array.isArray(x)) return [x[0], x[1], x[2]];
    try { _c.set(x); } catch (e) { _c.set(0x888888); }
    if (isNaN(_c.r)) _c.set(0x888888);
    return [_c.r, _c.g, _c.b];
  }
  function mul(c, k) { return [c[0] * k, c[1] * k, c[2] * k]; }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

  // ------------------------------------------------------------------ geometribyggare
  var _v = new THREE.Vector3(), _e = new THREE.Euler(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
  function TR(x, y, z, ex, ey, ez, sx, sy, sz) {
    var m = new THREE.Matrix4();
    _q.setFromEuler(_e.set(ex || 0, ey || 0, ez || 0, 'YXZ'));
    m.compose(_v.set(x, y, z), _q, _s.set(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz));
    return m;
  }
  function axisM(ax, ay, az, bx, by, bz) {   // Y-axeln pekar från a mot b, origo i a
    var dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
    var Y = new THREE.Vector3(dx / L, dy / L, dz / L), X = new THREE.Vector3();
    if (Math.abs(Y.z) > 0.98) X.set(1, 0, 0); else X.crossVectors(Y, new THREE.Vector3(0, 0, 1)).normalize();
    var Z = new THREE.Vector3().crossVectors(X, Y);
    var m = new THREE.Matrix4().makeBasis(X, Y, Z); m.setPosition(ax, ay, az); m._len = L; return m;
  }
  function Builder(off) {
    this.off = !!off; this.p = []; this.n = []; this.c = []; this.m = []; this.b = []; this.idx = [];
    this._b = 0; this._c = [1, 1, 1]; this._m = [0, 0.2, 0, 0];
  }
  var BP = Builder.prototype;
  BP.bone = function (i) { this._b = i; return this; };
  BP.col = function (c) { this._c = Array.isArray(c) ? c : rgb(c); return this; };
  // emis: självlysande (>0.9 bloomar), gloss 0..1, talk: 1 = pulserar när figuren pratar, pat: mönster
  // (0 inget, 1 fjäll, 2 tyg, 3 paneler, 4 hud, 5 fasettöga)
  BP.mat = function (emis, gloss, talk, pat) { this._m = [emis || 0, gloss == null ? 0.2 : gloss, talk || 0, pat || 0]; return this; };
  BP.poly = function (P, T, m, hard) {
    if (this.off) return;
    var i, nV = P.length / 3, e;
    if (m) { e = m.elements; for (i = 0; i < nV; i++) { var x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      P[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; } }
    var base = this.p.length / 3, c = this._c, mm = this._m, b = this._b, k, a0, a1, a2;
    var N = hard ? null : new Float32Array(nV * 3);
    for (i = 0; i < T.length; i += 3) {
      a0 = T[i] * 3; a1 = T[i + 1] * 3; a2 = T[i + 2] * 3;
      var ux = P[a1] - P[a0], uy = P[a1 + 1] - P[a0 + 1], uz = P[a1 + 2] - P[a0 + 2];
      var vx = P[a2] - P[a0], vy = P[a2 + 1] - P[a0 + 1], vz = P[a2 + 2] - P[a0 + 2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (hard) {
        var l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l;
        var b0 = this.p.length / 3;
        for (k = 0; k < 3; k++) { var a = T[i + k] * 3; this.p.push(P[a], P[a + 1], P[a + 2]); this.n.push(nx, ny, nz); this.c.push(c[0], c[1], c[2]); this.m.push(mm[0], mm[1], mm[2], mm[3]); this.b.push(b); }
        this.idx.push(b0, b0 + 1, b0 + 2);
      } else {
        N[a0] += nx; N[a0 + 1] += ny; N[a0 + 2] += nz; N[a1] += nx; N[a1 + 1] += ny; N[a1 + 2] += nz; N[a2] += nx; N[a2 + 1] += ny; N[a2 + 2] += nz;
        this.idx.push(base + T[i], base + T[i + 1], base + T[i + 2]);
      }
    }
    if (!hard) for (i = 0; i < nV; i++) {
      var qx = N[i * 3], qy = N[i * 3 + 1], qz = N[i * 3 + 2], ql = Math.sqrt(qx * qx + qy * qy + qz * qz) || 1;
      this.p.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); this.n.push(qx / ql, qy / ql, qz / ql);
      this.c.push(c[0], c[1], c[2]); this.m.push(mm[0], mm[1], mm[2], mm[3]); this.b.push(b);
    }
  };
  // loft: ringar [y, rx, rz, zoff, xoff] längs lokala Y (stigande), tvärsnitt = (super)ellips
  BP.loft = function (rings, o) {
    if (this.off) return;
    o = o || {}; var segs = o.segs || 10, sq = o.sq || 1, n = rings.length, P = [], T = [], i, j;
    if (rings[n - 1][0] < rings[0][0]) rings = rings.slice().reverse();
    for (i = 0; i < n; i++) { var r = rings[i]; for (j = 0; j < segs; j++) {
      var th = (j / segs) * TAU + (o.rot0 || 0), s = Math.sin(th), c = Math.cos(th);
      if (sq !== 1) { s = (s < 0 ? -1 : 1) * Math.pow(Math.abs(s), sq); c = (c < 0 ? -1 : 1) * Math.pow(Math.abs(c), sq); }
      P.push((r[4] || 0) + r[1] * s, r[0], (r[3] || 0) + r[2] * c); } }
    for (i = 0; i < n - 1; i++) for (j = 0; j < segs; j++) { var a = i * segs + j, b = i * segs + (j + 1) % segs, c2 = a + segs, d = b + segs; T.push(a, b, c2, b, d, c2); }
    if (o.capA !== false) { var r0 = rings[0]; P.push(r0[4] || 0, o.apexA != null ? o.apexA : r0[0], r0[3] || 0); var ca = P.length / 3 - 1; for (j = 0; j < segs; j++) T.push(ca, (j + 1) % segs, j); }
    if (o.capB !== false) { var rn = rings[n - 1]; P.push(rn[4] || 0, o.apexB != null ? o.apexB : rn[0], rn[3] || 0); var cb = P.length / 3 - 1, bs = (n - 1) * segs; for (j = 0; j < segs; j++) T.push(cb, bs + j, bs + (j + 1) % segs); }
    this.poly(P, T, o.m, o.hard);
  };
  // ellipsoid (eller del av: polvinkel a0..a1 räknat från toppen). o: {segs, rings, rot:[ex,ey,ez], a0, a1, close}
  BP.ell = function (x, y, z, rx, ry, rz, o) {
    if (this.off) return;
    o = o || {}; var segs = o.segs || 10, nr = o.rings || Math.max(4, (segs >> 1) + 1), a0 = o.a0 || 0, a1 = o.a1 == null ? PI : o.a1, rings = [];
    var top = a0 < 0.01, bot = a1 > PI - 0.01;
    for (var i = 0; i <= nr; i++) { var ph = a1 + (a0 - a1) * (i / nr); if ((bot && i === 0) || (top && i === nr)) continue; var sp = Math.sin(ph); rings.push([ry * Math.cos(ph), rx * sp, rz * sp]); }
    var rot = o.rot || [0, 0, 0];
    this.loft(rings, { segs: segs, m: TR(x, y, z, rot[0], rot[1], rot[2]), capA: bot || !!o.close, capB: top, apexA: bot ? -ry : undefined, apexB: top ? ry : undefined, hard: o.hard });
  };
  // kapsel från a till b med radie r1 -> r2. o: {segs, flat (z-radie-faktor), bulge, capA:false, capB:false}
  BP.cap = function (ax, ay, az, bx, by, bz, r1, r2, o) {
    if (this.off) return;
    o = o || {}; if (r2 == null) r2 = r1; var m = axisM(ax, ay, az, bx, by, bz), L = m._len, f = o.flat || 1, R = [];
    if (o.capA !== false) R.push([-r1 * 0.75, r1 * 0.66, r1 * 0.66 * f], [-r1 * 0.38, r1 * 0.925, r1 * 0.925 * f]);
    R.push([0, r1, r1 * f]);
    if (o.bulge) { var rm = (r1 + r2) * 0.5 * o.bulge; R.push([L * (o.bulgeAt || 0.35), rm, rm * f]); }
    R.push([L, r2, r2 * f]);
    if (o.capB !== false) R.push([L + r2 * 0.38, r2 * 0.925, r2 * 0.925 * f], [L + r2 * 0.75, r2 * 0.66, r2 * 0.66 * f]);
    this.loft(R, { segs: o.segs || 8, m: m, capA: true, capB: true, apexA: o.capA !== false ? -r1 : 0, apexB: o.capB !== false ? L + r2 : L, hard: o.hard });
  };
  // cylinder/kon med plana lock (hårda kanter mellan sida och lock)
  BP.cyl = function (ax, ay, az, bx, by, bz, r1, r2, o) {
    if (this.off) return;
    o = o || {}; if (r2 == null) r2 = r1; var m = axisM(ax, ay, az, bx, by, bz), L = m._len, segs = o.segs || 10;
    this.loft([[0, r1, r1], [L, r2, r2]], { segs: segs, m: m, capA: false, capB: false, hard: o.hard });
    if (r1 > 1e-4 && o.capA !== false) this.loft([[0, r1, r1], [0.0001, r1, r1]], { segs: segs, m: m, capA: true, capB: false, hard: true });
    if (r2 > 1e-4 && o.capB !== false) this.loft([[L - 0.0001, r2, r2], [L, r2, r2]], { segs: segs, m: m, capA: false, capB: true, hard: true });
  };
  // rundad låda (superellips-loft). storlekar = hela mått. o: {rot, sq, segs, taper (toppens skala), hard}
  BP.rbox = function (x, y, z, sx, sy, sz, o) {
    if (this.off) return;
    o = o || {}; var hx = sx / 2, hy = sy / 2, hz = sz / 2, t = o.taper == null ? 1 : o.taper, rot = o.rot || [0, 0, 0], bv = o.bevel == null ? 0.86 : o.bevel;
    var k = 1 / Math.pow(0.7071, o.sq || 0.3) * 0.98;   // så att hörnen når ut till måtten
    k = lerp(1, k, 0.35);
    this.loft([[-hy, hx * bv * k, hz * bv * k], [-hy * 0.84, hx * k, hz * k], [hy * 0.84, hx * k * t, hz * k * t], [hy, hx * bv * k * t, hz * bv * k * t]],
      { segs: o.segs || 12, sq: o.sq || 0.3, m: TR(x, y, z, rot[0], rot[1], rot[2]), hard: o.hard });
  };
  BP.box = function (x, y, z, sx, sy, sz, rot) {
    if (this.off) return;
    var a = sx / 2, b = sy / 2, c = sz / 2;
    var P = [-a, -b, -c, a, -b, -c, a, b, -c, -a, b, -c, -a, -b, c, a, -b, c, a, b, c, -a, b, c];
    var T = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 6, 2, 3, 7, 6, 1, 2, 6, 1, 6, 5, 0, 4, 7, 0, 7, 3];
    rot = rot || [0, 0, 0]; this.poly(P, T, TR(x, y, z, rot[0], rot[1], rot[2]), true);
  };
  BP.torus = function (x, y, z, R, r, o) {   // ring i XZ-planet (axel = Y) om ingen rot
    if (this.off) return;
    o = o || {}; var ns = o.segs || 14, nt = o.tube || 6, P = [], T = [], i, j, sx = o.sx || 1, sz = o.sz || 1;
    for (i = 0; i < ns; i++) { var a = i / ns * TAU; for (j = 0; j < nt; j++) { var bb = j / nt * TAU, rr = R + r * Math.cos(bb); P.push(Math.sin(a) * rr * sx, r * Math.sin(bb), Math.cos(a) * rr * sz); } }
    for (i = 0; i < ns; i++) for (j = 0; j < nt; j++) { var p0 = i * nt + j, p1 = ((i + 1) % ns) * nt + j, p2 = i * nt + (j + 1) % nt, p3 = ((i + 1) % ns) * nt + (j + 1) % nt; T.push(p0, p1, p2, p1, p3, p2); }
    var rot = o.rot || [0, 0, 0]; this.poly(P, T, TR(x, y, z, rot[0], rot[1], rot[2]), false);
  };
  BP.build = function () {
    var g = new THREE.BufferGeometry(), nV = this.p.length / 3;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.n), 3));
    g.setAttribute('aCol', new THREE.BufferAttribute(new Float32Array(this.c), 3));
    g.setAttribute('aMat', new THREE.BufferAttribute(new Float32Array(this.m), 4));
    g.setAttribute('aBone', new THREE.BufferAttribute(new Float32Array(this.b), 1));
    g.setIndex(new THREE.BufferAttribute(nV > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1));
    return g;
  };

  // ------------------------------------------------------------------ rigg (ben = Object3D utanför scenen)
  function Rig() { this.root = new THREE.Object3D(); this.bones = []; this.map = {}; }
  Rig.prototype.add = function (name, parent, x, y, z, rx, ry, rz) {
    var o = new THREE.Object3D(); o.name = name; o.position.set(x || 0, y || 0, z || 0);
    o.userData = { px: x || 0, py: y || 0, pz: z || 0, rx: rx || 0, ry: ry || 0, rz: rz || 0 };
    o.rotation.set(rx || 0, ry || 0, rz || 0);
    (parent == null ? this.root : this.map[parent]).add(o);
    o.userData.i = this.bones.length; this.map[name] = o; this.bones.push(o);
    if (this.bones.length > MAXB) throw new Error('chars: för många ben');
    return o.userData.i;
  };
  var NUL = new THREE.Object3D(); NUL.userData = { px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0, i: 0 };

  // ------------------------------------------------------------------ shaders
  var LIGHT = { ambient: new THREE.Color(), key: new THREE.Color(), rim: new THREE.Color(), keyDir: new THREE.Vector3() };
  function resetLight() { LIGHT.ambient.setRGB(0.36, 0.39, 0.46); LIGHT.key.setRGB(0.80, 0.75, 0.68); LIGHT.rim.setRGB(0.30, 0.48, 0.70); LIGHT.keyDir.set(-0.45, 0.62, 0.64).normalize(); }
  resetLight();
  var SH = { uTime: { value: 0 }, uH: { value: 800 }, uAmb: { value: LIGHT.ambient }, uKey: { value: LIGHT.key }, uRim: { value: LIGHT.rim }, uKeyDir: { value: LIGHT.keyDir } };

  var SKIN_VS = [
    'attribute vec3 aCol; attribute vec4 aMat; attribute float aBone;',
    'uniform vec4 uB[' + (MAXB * 3) + '];',
    'varying vec3 vN; varying vec3 vV; varying vec3 vCol; varying vec3 vP; varying vec3 vL; varying vec4 vMat; varying float vUp; varying float vBone; varying vec3 vT;',
    '#include <fog_pars_vertex>',
    'void main(){',
    '  int i = int(aBone + 0.5) * 3;',
    '  vec4 r0 = uB[i]; vec4 r1 = uB[i + 1]; vec4 r2 = uB[i + 2];',
    '  vec4 p = vec4(position, 1.0);',
    '  vec3 lp = vec3(dot(r0, p), dot(r1, p), dot(r2, p));',
    '  vec3 ln = normalize(vec3(dot(r0.xyz, normal), dot(r1.xyz, normal), dot(r2.xyz, normal)));',
    // hårstrånas riktning (benlokalt: nedåt och bakåt från hjässan) -> vy-rum, för anisotropisk glans
    '  vec3 tl = normalize(vec3(position.x * 0.6, -1.0, 0.45 + position.z * 2.0));',
    '  vT = normalize(normalMatrix * vec3(dot(r0.xyz, tl), dot(r1.xyz, tl), dot(r2.xyz, tl)));',
    '  vec4 mvPosition = modelViewMatrix * vec4(lp, 1.0);',
    '  gl_Position = projectionMatrix * mvPosition;',
    '  vN = normalize(normalMatrix * ln); vV = -mvPosition.xyz; vCol = aCol; vMat = aMat; vP = position; vL = lp; vUp = ln.y; vBone = aBone;',
    '  #include <fog_vertex>',
    '}'].join('\n');
  var NOISE = [
    'float h3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }',
    'float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),',
    '             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }'].join('\n');
  // Mönster (aMat.w): 0 slät, 1 fjäll, 2 tyg (veck + väv), 3 paneler, 4 hud (porer, ansiktsfärg), 5 fasettöga,
  // 6 hår (strån + anisotropisk glans), 7 iris (fibrer + limbalring), 8 ögonvita (rödare mot kanten)
  // Relief via skärmrymdsderivator (bump utan tangenter). uFace = (ögon-x, ögon-y, ögon-z, huvudhöjd) i huvudbenets
  // rum, uFace2 = (mun-y, mun-z, huvudbenets index, flaggor: 1 kvinna, 2 skäggstubb), uNeck = (halsbenets index, halsens topp-y)
  var SOLID_FS = [
    'uniform vec3 uAmb; uniform vec3 uKey; uniform vec3 uRim; uniform vec3 uKeyDir; uniform float uTalk; uniform float uTime; uniform float uFlash;',
    'uniform vec4 uFace; uniform vec4 uFace2; uniform vec2 uNeck; uniform float uEyeR;',
    'varying vec3 vN; varying vec3 vV; varying vec3 vCol; varying vec3 vP; varying vec3 vL; varying vec4 vMat; varying float vUp; varying float vBone; varying vec3 vT;',
    '#include <fog_pars_fragment>',
    NOISE,
    'vec3 bumpN(vec3 pos, vec3 n, float h){',
    '  vec3 dpx = dFdx(pos), dpy = dFdy(pos); float hx = dFdx(h), hy = dFdy(h);',
    '  vec3 r1 = cross(dpy, n), r2 = cross(n, dpx); float det = dot(dpx, r1);',
    '  if (abs(det) < 1e-12) return n;',
    '  vec3 g = sign(det) * (hx * r1 + hy * r2); return normalize(abs(det) * n - g); }',
    'void main(){',
    '  vec3 n = normalize(vN); float dist = length(vV); vec3 v = vV / dist;',
    '  if (dot(n, v) < -0.2) n = -n;',
    '  vec3 base = vCol; float gloss = vMat.y; float pat = vMat.w;',
    '  float amp = clamp(7.0 / dist - 0.45, 0.0, 1.0); float fine = clamp(2.6 / dist - 0.35, 0.0, 1.0);',
    '  float h = 0.0; float skin = 0.0; float hair = 0.0; float ao = 1.0;',
    '  if (pat > 0.5) {',
    '    if (pat < 1.5) {',                                   // fjäll
    '      vec2 g = vec2((vP.x + vP.z * 0.7) * 46.0, vP.y * 40.0); g.x += step(1.0, mod(g.y, 2.0)) * 0.5;',
    '      float d = length(fract(g) - 0.5); float s = smoothstep(0.55, 0.12, d);',
    '      base *= 1.0 + amp * (-0.26 + 0.40 * s); gloss += amp * 0.25 * s; base *= 0.9 + 0.2 * vn(vP * 9.0); h = s * 0.0016 * amp;',
    '    } else if (pat < 2.5) {',                            // tyg: veck runt lederna + väv
    '      float fo = vn(vec3(vP.x * 13.0, vP.y * 46.0, vP.z * 13.0)); float fo2 = vn(vec3(vP.x * 31.0 + 3.1, vP.y * 19.0, vP.z * 31.0));',
    '      float weave = sin(vP.x * 900.0 + vP.z * 900.0) * sin(vP.y * 900.0);',
    '      h = (fo * fo * 0.0042 + fo2 * 0.0013) * amp + weave * 0.00005 * fine;',
    '      base *= 0.86 + 0.2 * mix(0.5, vn(vP * 42.0), amp) + 0.1 * (fo - 0.5) * amp; ao = 0.8 + 0.2 * smoothstep(0.1, 0.6, fo);',
    '    } else if (pat < 3.5) {',                            // paneler
    '      float l = min(abs(fract(vP.y * 6.0) - 0.5), abs(fract((vP.x - vP.z) * 5.0) - 0.5));',
    '      float gr = smoothstep(0.04, 0.0, l); base *= 1.0 - 0.42 * amp * gr; base *= 0.9 + 0.2 * vn(vP * 14.0); h = -gr * 0.0012 * amp;',
    '    } else if (pat < 4.5) {',                            // hud
    '      skin = 1.0; float pn = vn(vP * 26.0); base *= 0.93 + 0.14 * pn;',
    '#ifndef LOWP',
    '      h = (vn(vP * 520.0) * 0.00007 + vn(vP * 140.0) * 0.0001) * fine;',
    '#endif',
    '      if (abs(vBone - uFace2.z) < 0.5) {',               // ansiktets "målning": ögonhålor, kinder, läppar, skäggstubb
    '        vec3 q = vP; float hh = uFace.w; float er = uEyeR;',
    '        vec3 e1 = (q - vec3(-uFace.x, uFace.y - er * 0.25, uFace.z + er * 0.4)) / vec3(2.0 * er, 1.55 * er, 2.2 * er);',
    '        vec3 e2 = (q - vec3( uFace.x, uFace.y - er * 0.25, uFace.z + er * 0.4)) / vec3(2.0 * er, 1.55 * er, 2.2 * er);',
    '        float so = 1.0 - smoothstep(0.55, 1.35, min(length(e1), length(e2)));',
    '        base *= mix(vec3(1.0), vec3(0.8, 0.72, 0.74), so * 0.42); ao *= 1.0 - 0.1 * so;',
    '        float front = smoothstep(-0.05 * hh, -0.25 * hh, q.z);',
    '        vec2 c1 = vec2(abs(q.x) - uFace.x * 1.05, q.y - uFace.y + 0.17 * hh) / (0.13 * hh); float bl = exp(-dot(c1, c1)) * front;',
    '        base = mix(base, base * vec3(1.1, 0.86, 0.84), bl * (0.35 + 0.25 * mod(uFace2.w, 2.0)));',
    '        float nl = abs(abs(q.x) - (0.07 + (uFace.y - q.y) * 0.25) * hh) / (0.012 * hh); float ny = smoothstep(uFace2.x - 0.02 * hh, uFace2.x + 0.05 * hh, q.y) * smoothstep(uFace.y - 0.08 * hh, uFace.y - 0.2 * hh, q.y);',
    '        ao *= 1.0 - 0.14 * exp(-nl * nl) * ny * front;',
    '        if (uFace2.w > 1.5) { float bz = smoothstep(uFace2.x + 0.1 * hh, uFace2.x - 0.02 * hh, q.y) * smoothstep(0.3 * hh, 0.0, abs(q.y - uFace2.x + 0.02 * hh) - 0.12 * hh) * smoothstep(0.02 * hh, -0.12 * hh, q.z);',
    '          bz = max(bz, smoothstep(uFace2.x + 0.02 * hh, uFace2.x - 0.01 * hh, q.y) * smoothstep(0.1 * hh, -0.15 * hh, q.z) * step(0.0, uFace.y - q.y));',
    '          float st = 0.55 + 0.45 * h3(floor(q * 2600.0)); base = mix(base, base * vec3(0.66, 0.66, 0.7), bz * st * 0.7); }',
    '      } else if (abs(vBone - uNeck.x) < 0.5) {',
    '        ao *= 1.0 - 0.42 * smoothstep(uNeck.y - 0.075, uNeck.y, vP.y) * smoothstep(0.0, -0.02, vP.z);',
    '      }',
    '    } else if (pat < 5.5) {',                            // fasettöga
    '      vec2 g = vec2((vP.x + vP.z) * 190.0, vP.y * 170.0); g.x += step(1.0, mod(g.y, 2.0)) * 0.5;',
    '      float d = length(fract(g) - 0.5); base *= 1.0 + amp * (0.55 * smoothstep(0.5, 0.1, d) - 0.25);',
    '    } else if (pat < 6.5) {',                            // hår
    '      hair = 1.0; float sx = vP.x * 260.0 + vn(vP * vec3(14.0, 4.0, 14.0)) * 9.0 + vP.z * 60.0;',
    '      float st = sin(sx) * 0.5 + 0.5; float cl = vn(vec3(vP.x * 70.0, vP.y * 9.0, vP.z * 70.0));',
    '      h = (st * 0.0005 + cl * 0.0022) * amp; base *= 0.72 + 0.36 * cl + 0.12 * st * fine; ao = 0.7 + 0.3 * cl;',
    '    } else if (pat < 7.5) {',                            // iris
    '      float r = length(vP.xy) / max(1e-4, uEyeR * 0.52); float a = atan(vP.y, vP.x);',
    '      float fib = 0.5 + 0.5 * sin(a * 37.0 + vn(vec3(a * 6.0, r * 5.0, 0.0)) * 5.0);',
    '      base *= (0.62 + 0.55 * fib * (0.6 + 0.4 * r)) * mix(1.0, 0.35, smoothstep(0.72, 0.98, r)); base += vec3(0.08, 0.06, 0.02) * smoothstep(0.5, 0.25, r);',
    '    } else {',                                           // ögonvita
    '      float r = length(vP.xy) / max(1e-4, uEyeR); base = mix(base, vec3(0.86, 0.66, 0.62), smoothstep(0.62, 1.0, r) * 0.45);',
    '    }',
    '  }',
    '  if (h != 0.0) n = bumpN(-vV, n, h);',
    '  float ndl = dot(n, uKeyDir); float dif = max(ndl * 0.7 + 0.3, 0.0); dif *= dif;',
    '  float hemi = 0.5 + 0.5 * vUp;',
    '  vec3 lit;',
    '  if (skin > 0.5) {',                                    // mjuk "genomlysning": inlindat ljus + varm terminator
    '    float wr = max((ndl + 0.5) / 1.5, 0.0); float sss = smoothstep(-0.45, 0.1, ndl) * (1.0 - smoothstep(0.1, 0.65, ndl));',
    '    lit = uAmb * (0.3 + 0.55 * hemi) * ao + uKey * (wr * wr * 1.02 * mix(1.0, ao, 0.5)) + uKey * vec3(0.62, 0.2, 0.12) * sss * 0.6;',
    '  } else lit = (uAmb * (0.42 + 0.58 * hemi) + uKey * dif) * ao;',
    '  vec3 col = base * lit;',
    '  vec3 hv = normalize(uKeyDir + v); float ndh = max(dot(n, hv), 0.0);',
    '  if (hair > 0.5) {',                                    // Kajiya-Kay: två förskjutna glansband
    '    vec3 T = normalize(vT); float th = dot(T, hv); float s1 = sqrt(max(0.0, 1.0 - th * th));',
    '    float th2 = dot(normalize(T + n * 0.25), hv); float s2 = sqrt(max(0.0, 1.0 - th2 * th2));',
    '    col += uKey * (pow(s1, 90.0) * 0.22 + pow(s2, 24.0) * 0.12 * base * 2.5) * smoothstep(-0.2, 0.3, ndl) * ao;',
    '  } else {',
    '    float sp = pow(ndh, mix(8.0, 180.0, gloss)) * (0.03 + gloss * gloss * 1.5);',
    '    if (skin > 0.5) sp = pow(ndh, 42.0) * 0.16 + pow(ndh, 9.0) * 0.035;',
    '    col += uKey * sp * step(0.0, ndl + 0.2) * ao;',
    '  }',
    '  float fr = pow(1.0 - max(dot(n, v), 0.0), 3.0);',
    '  col += uRim * fr * (0.30 + gloss * 0.9) * (hair > 0.5 ? 0.6 : 1.0);',
    '  if (skin > 0.5) col += base * vec3(0.30, 0.10, 0.06) * fr;',
    '  col = min(col, vec3(0.86));',
    '  float em = vMat.x * (1.0 + vMat.z * (uTalk * 1.6 - 0.45));',
    '  col += vCol * em + uFlash;',
    '  gl_FragColor = vec4(col, 1.0);',
    '  #include <fog_fragment>',
    '}'].join('\n');
  var HOLO_FS = [
    'uniform vec3 uHolo; uniform float uTalk; uniform float uTime; uniform float uFadeY; uniform float uMixCol; uniform float uSolid; uniform float uSeed; uniform float uBody; uniform float uGain;',
    'varying vec3 vN; varying vec3 vV; varying vec3 vCol; varying vec3 vP; varying vec3 vL; varying vec4 vMat; varying float vUp;',
    '#include <fog_pars_fragment>',
    'void main(){',
    '  vec3 n = normalize(vN); vec3 v = normalize(vV);',
    '  float fr = pow(1.0 - abs(dot(n, v)), 1.5);',
    '  float dist = length(vV); float sa = clamp(5.0 / dist - 0.3, 0.0, 1.0);',
    '  float scan = 1.0 - 0.3 * sa * (0.5 + 0.5 * sin(vL.y * 230.0 - uTime * 5.0));',
    '  float band = smoothstep(0.06, 0.0, abs(fract(vL.y * 0.35 - uTime * 0.23 + uSeed) - 0.5) - 0.02);',
    '  float fl = 0.90 + 0.10 * sin(uTime * 31.0 + uSeed * 9.0) * sin(uTime * 7.3);',
    '  float lum = dot(vCol, vec3(0.3, 0.5, 0.2));',
    '  vec3 tint = mix(uHolo * (0.35 + 0.9 * lum), vCol, uMixCol);',
    '  float em = vMat.x * (1.0 + vMat.z * (uTalk * 1.6 - 0.45));',
    '  vec3 col = tint * (0.55 + 1.3 * fr) * scan * fl + uHolo * band * 0.45 + vCol * em;',
    '  float fade = smoothstep(uFadeY - 0.45, uFadeY + 0.15, vL.y);',
    '  float a = clamp((uBody + 0.8 * fr) * scan * fl + band * 0.3 + em, 0.0, 1.0) * fade;',
    '  gl_FragColor = vec4(col * a * uGain, a * uSolid);',
    '  #include <fog_fragment>',
    '}'].join('\n');
  var PTS_VS = [
    'attribute float aBone; attribute vec4 aRnd; attribute vec3 aCol;',
    'uniform vec4 uB[' + (MAXB * 3) + ']; uniform float uTime; uniform float uH; uniform float uMode; uniform float uTalk; uniform float uSize;',
    'varying vec3 vCol; varying float vA;',
    'void main(){',
    '  int i = int(aBone + 0.5) * 3; vec4 r0 = uB[i]; vec4 r1 = uB[i + 1]; vec4 r2 = uB[i + 2];',
    '  float t = uTime * aRnd.y + aRnd.x * 6.2832; vec3 q;',
    '  if (uMode < 0.5) {',                                   // svärm: punkt på kroppen + virvel
    '    q = position + vec3(sin(t), cos(t * 1.31 + aRnd.x * 40.0), sin(t * 0.73 + aRnd.x * 90.0)) * aRnd.z;',
    '  } else if (uMode < 1.5) {',                            // omlopp: position = (radie, lutning, höjd)
    '    float r = position.x * (1.0 + 0.12 * sin(t * 0.37)); vec3 o = vec3(cos(t) * r, 0.0, sin(t) * r);',
    '    float ci = cos(position.y), si = sin(position.y); o = vec3(o.x, -o.z * si, o.z * ci);',
    '    float cy = cos(aRnd.x * 17.0), sy = sin(aRnd.x * 17.0); o = vec3(o.x * cy - o.z * sy, o.y, o.x * sy + o.z * cy);',
    '    q = o + vec3(0.0, position.z, 0.0);',
    '  } else {',                                             // stigande gnistor: position = start, stiger och börjar om
    '    float k = fract(t * 0.16); q = position + vec3(sin(t) * aRnd.z, k * 0.9, cos(t * 1.3) * aRnd.z);',
    '  }',
    '  vec4 p = vec4(q, 1.0); vec3 lp = vec3(dot(r0, p), dot(r1, p), dot(r2, p));',
    '  vec4 mv = modelViewMatrix * vec4(lp, 1.0); gl_Position = projectionMatrix * mv;',
    '  float tw = 0.75 + 0.25 * sin(t * 3.0 + aRnd.x * 50.0);',
    '  gl_PointSize = clamp(aRnd.w * uSize * (1.0 + 0.35 * uTalk) * projectionMatrix[1][1] * uH * 0.5 / max(0.1, -mv.z), 1.0, 96.0);',
    '  vCol = aCol * tw * (1.0 + 0.5 * uTalk); vA = uMode > 1.5 ? 1.0 - fract(t * 0.16) : 1.0;',
    '}'].join('\n');
  var PTS_FS = [
    'varying vec3 vCol; varying float vA;',
    'void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0; float a = smoothstep(1.0, 0.0, r); a = a * a + 0.6 * smoothstep(0.35, 0.0, r);',
    '  gl_FragColor = vec4(vCol * vA, a); }'].join('\n');

  function boneUniform() { var a = new Float32Array(MAXB * 12); for (var i = 0; i < MAXB; i++) { a[i * 12] = 1; a[i * 12 + 5] = 1; a[i * 12 + 10] = 1; } return a; }
  function solidMaterial(uB) {
    return new THREE.ShaderMaterial({
      uniforms: Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), {
        uB: { value: uB }, uTalk: { value: 0 }, uFlash: { value: 0 }, uTime: SH.uTime, uAmb: SH.uAmb, uKey: SH.uKey, uRim: SH.uRim, uKeyDir: SH.uKeyDir,
        uFace: { value: new THREE.Vector4(0, 0, 0, 0.23) }, uFace2: { value: new THREE.Vector4(0, 0, -9, 0) }, uNeck: { value: new THREE.Vector2(-9, 0) }, uEyeR: { value: 0.015 } }),
      vertexShader: SKIN_VS, fragmentShader: SOLID_FS, fog: true, extensions: { derivatives: true }, defines: HR.lowPower ? { LOWP: 1 } : {}
    });
  }
  function holoMaterial(uB, color, mixCol, seed, soft) {
    return new THREE.ShaderMaterial({
      uniforms: Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), {
        uB: { value: uB }, uTalk: { value: 0 }, uTime: SH.uTime, uHolo: { value: new THREE.Color(color[0], color[1], color[2]) },
        uFadeY: { value: -100 }, uMixCol: { value: mixCol || 0 }, uSolid: { value: soft ? 0.12 : 0.45 }, uSeed: { value: seed || 0 }, uBody: { value: soft ? 0.2 : 0.42 }, uGain: { value: soft ? 0.6 : 1 } }),
      vertexShader: SKIN_VS, fragmentShader: HOLO_FS, fog: true, transparent: true, depthWrite: !soft,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: soft ? THREE.DoubleSide : THREE.FrontSide
    });
  }
  function pointsMaterial(uB, mode, size) {
    return new THREE.ShaderMaterial({
      uniforms: { uB: { value: uB }, uTime: SH.uTime, uH: SH.uH, uMode: { value: mode }, uTalk: { value: 0 }, uSize: { value: size || 1 } },
      vertexShader: PTS_VS, fragmentShader: PTS_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    });
  }
  var shadowGeo = null, shadowMat = null;
  function shadowMesh(r, strength) {
    if (!shadowGeo) {
      shadowGeo = new THREE.PlaneGeometry(1, 1); shadowGeo.rotateX(-PI / 2);
      shadowMat = new THREE.ShaderMaterial({
        uniforms: { uK: { value: 0.5 } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec2 vUv; uniform float uK; void main(){ float r = length(vUv - 0.5) * 2.0; float a = smoothstep(1.0, 0.15, r); gl_FragColor = vec4(0.0, 0.0, 0.0, a * a * uK); }'
      });
    }
    var m = new THREE.Mesh(shadowGeo, shadowMat); m.scale.set(r * 2, 1, r * 2); m.position.y = 0.012; m.renderOrder = -1; m.userData.k = strength; return m;
  }

  // ------------------------------------------------------------------ kroppsmallar (reserv om data/beings.js saknas)
  var HUMAN = { plan: 'humanoid', heightM: 1.75, headScale: 1, eyeSize: 1, eyeColor: '#5b4632', skin: '#d9a57c', skin2: '#b9825c', limbThickness: 1,
    arms: 2, fingers: 5, neckLength: 1, build: 'average', features: [], outfit: 'coverall', outfitColor: '#5d6b78', accent: '#e8a13a', head: 'human', human: true };
  function P(o) { var r = {}, k; for (k in HUMAN) r[k] = HUMAN[k]; for (k in o) r[k] = o[k]; if (!o.human) r.human = false; return r; }
  var PRESETS = {
    'human-spacer':    P({ human: true, outfit: 'suit-spacer', outfitColor: '#c9cdd4', accent: '#ff7a1f', build: 'average' }),
    'human-colonist':  P({ human: true, outfit: 'coverall', outfitColor: '#66744f', accent: '#e0a030', build: 'average' }),
    'human-scientist': P({ human: true, outfit: 'labcoat', outfitColor: '#eceff2', accent: '#27b3a8', build: 'slim' }),
    'human-trader':    P({ human: true, outfit: 'cloak', outfitColor: '#7c3327', accent: '#e3b548', build: 'heavy' }),
    'cyborg':          P({ human: true, cyborg: true, heightM: 1.86, build: 'heavy', outfit: 'armor', outfitColor: '#3c424c', accent: '#ff3b2f', eyeColor: '#ff4030', features: ['chest-light'], hair: 'bald' }),
    'android':         P({ heightM: 1.78, build: 'slim', skin: '#dfe5ec', skin2: '#aeb9c6', eyeColor: '#39d5ff', outfit: 'jumpsuit-silver', outfitColor: '#2b3340', accent: '#39d5ff', features: ['chest-light'], hair: 'none', head: 'human', android: true, extra: ['seams'] }),
    'robot-worker':    P({ heightM: 1.92, build: 'heavy', skin: '#d59a17', skin2: '#2b2e33', eyeColor: '#ffd24a', outfit: 'none', accent: '#ffb300', fingers: 3, features: ['exposed-joints', 'antenna-mast', 'chest-light'], head: 'dome', headScale: 0.95 }),
    'robot-guard':     P({ heightM: 2.08, build: 'heavy', skin: '#3d4653', skin2: '#191c21', eyeColor: '#ff2a1a', outfit: 'none', accent: '#ff2a1a', fingers: 4, features: ['exposed-joints', 'visor', 'chest-light'], head: 'visor', headScale: 0.92, extra: ['pauldrons'] }),
    'robot-companion': P({ heightM: 1.12, build: 'average', skin: '#eef1f4', skin2: '#30353d', eyeColor: '#35e0c8', outfit: 'none', accent: '#35e0c8', fingers: 3, features: ['exposed-joints', 'chest-light'], head: 'round', headScale: 1.75, limbThickness: 0.9 }),
    'drone-mind':      P({ plan: 'floating', heightM: 1.55, skin: '#c7ccd3', skin2: '#22262c', eyeColor: '#49c8ff', accent: '#49c8ff', features: ['hover', 'antenna-mast'], outfit: 'none' }),
    'ship-ai':         P({ plan: 'hologram', heightM: 1.78, build: 'slim', skin: '#4fd8ff', skin2: '#1a6fa8', eyeColor: '#ffffff', accent: '#bff4ff', outfit: 'robe', outfitColor: '#2aa8e0', hair: 'short', features: ['translucent'] }),
    'swarm-mind':      P({ plan: 'swarm', heightM: 1.9, build: 'slim', skin: '#ffb347', skin2: '#ff5a1f', eyeColor: '#fff4c8', accent: '#ffd98a', outfit: 'none' }),
    'uploaded-mind':   P({ plan: 'hologram', heightM: 1.72, build: 'average', skin: '#ffc46b', skin2: '#c27a18', eyeColor: '#ffffff', accent: '#fff0c4', outfit: 'coverall', outfitColor: '#ffb040', hair: 'short', features: ['translucent', 'glow-core'], extra: ['fade-legs', 'hover'] }),
    'uplifted-animal': P({ heightM: 0.8, headScale: 0.9, eyeSize: 1.2, build: 'spindly', limbThickness: 0.5, fingers: 3, neckLength: 0.8, skin: '#16171c', skin2: '#2a3350', eyeColor: '#f2c230', accent: '#f2c230', outfit: 'coverall', outfitColor: '#4a4f63', features: ['beak', 'wings-folded'], head: 'human', hair: 'none', extra: ['feathers'] }),
    'grey':            P({ heightM: 1.22, headScale: 1.72, eyeSize: 3, eyeColor: '#050608', skin: '#989c9b', skin2: '#6f7374', limbThickness: 0.62, fingers: 4, neckLength: 1.5, build: 'spindly', features: ['no-nose', 'slit-mouth', 'almond-eyes'], outfit: 'none', head: 'grey', hair: 'none' }),
    'tall-grey':       P({ heightM: 2.12, headScale: 1.42, eyeSize: 2.7, eyeColor: '#050608', skin: '#b9b6ad', skin2: '#85827b', limbThickness: 0.6, fingers: 4, neckLength: 2.1, build: 'spindly', features: ['no-nose', 'slit-mouth', 'almond-eyes'], outfit: 'cloak', outfitColor: '#2a2140', accent: '#b58cff', head: 'grey', hair: 'none' }),
    'mantis':          P({ plan: 'insectoid', heightM: 2.35, headScale: 1, eyeSize: 2.4, eyeColor: '#b3261c', skin: '#6d8a3c', skin2: '#3b4f22', limbThickness: 1, arms: 2, fingers: 2, build: 'spindly', features: ['antennae', 'mandibles', 'compound-eyes'], outfit: 'cloak', outfitColor: '#3a1f4d', accent: '#d8b34a' }),
    'nordic':          P({ human: true, heightM: 2.02, build: 'slim', skin: '#f4e3d3', skin2: '#e2c4ae', eyeColor: '#4fb4ff', eyeSize: 1.12, outfit: 'jumpsuit-silver', outfitColor: '#dfe8f2', accent: '#ffd76a', features: ['long-hair'], hair: 'long', hairColor: '#f3e3a6', fixedTone: true, extra: ['luminous'] }),
    'reptilian':       P({ plan: 'serpentine-humanoid', heightM: 2.12, build: 'heavy', skin: '#4d6b3a', skin2: '#c2b46a', eyeColor: '#ffc21a', eyeSize: 1.25, fingers: 4, features: ['scales', 'crest', 'tail'], extra: ['slit-pupil', 'claws'], outfit: 'armor', outfitColor: '#6b4a25', accent: '#d9902a', head: 'reptile', hair: 'none' }),
    'tall-white':      P({ heightM: 2.2, build: 'slim', skin: '#f1f1f4', skin2: '#cfd2da', eyeColor: '#2f7dff', eyeSize: 1.75, headScale: 1.08, neckLength: 1.4, limbThickness: 0.85, features: ['almond-eyes', 'slit-mouth', 'long-hair'], extra: ['small-nose'], outfit: 'robe', outfitColor: '#f4f5f8', accent: '#9fc4ff', head: 'human', hair: 'long', hairColor: '#f6f6f2' }),
    'energy-being':    P({ plan: 'floating', heightM: 1.9, skin: '#fff1c2', skin2: '#7fd6ff', eyeColor: '#ffffff', accent: '#9fe6ff', features: ['hover', 'glow-core', 'translucent'], outfit: 'none' }),
    'hybrid':          P({ heightM: 1.56, headScale: 1.22, eyeSize: 1.9, eyeColor: '#0b0d12', skin: '#d8cfc9', skin2: '#b3a8a3', limbThickness: 0.8, neckLength: 1.25, build: 'slim', features: ['almond-eyes', 'long-hair'], extra: ['small-nose', 'slit-mouth', 'thin-hair'], outfit: 'jumpsuit-silver', outfitColor: '#8e99a8', accent: '#7fe0d0', head: 'human', hair: 'long', hairColor: '#a8946a' }),
    '_humanoid':       P({ hair: 'none', head: undefined }),
    '_quadruped':      P({ plan: 'quadruped', heightM: 1.0, skin: '#6b5a48', skin2: '#d9cdb8', eyeColor: '#f0b429', accent: '#3fd0ff', outfit: 'none', features: ['tail'], hair: 'none' }),
    '_cephalopod':     P({ plan: 'cephalopod', heightM: 1.7, skin: '#7a3f6b', skin2: '#e0a6c8', eyeColor: '#f2d23a', eyeSize: 2, accent: '#62f0d2', features: ['tentacles'], outfit: 'none' })
  };
  var HUMAN_SKINS = ['#f3cdb0', '#e6b48e', '#d39a6c', '#b97b50', '#94603c', '#6f4429', '#523020', '#f0d2bb'];
  var HAIR_COLS = ['#17120f', '#2a1b12', '#4a2e18', '#6b4423', '#9a6a33', '#c9a25a', '#8c8c90', '#dcdad2', '#7a2b17'];
  var HAIR_STYLES = ['short', 'short', 'long', 'bun', 'tail', 'bald', 'crop', 'short', 'crop'];

  function dataBody(id) {
    var d = HR.data && HR.data.beings, ks = d && (d.kinds || d.list);
    if (!ks) return null;
    if (Array.isArray(ks)) { for (var i = 0; i < ks.length; i++) if (ks[i] && ks[i].id === id) return ks[i].body || null; return null; }
    return ks[id] ? (ks[id].body || null) : null;
  }
  function kinds() {
    var out = [], seen = {}, k, d = HR.data && HR.data.beings, ks = d && (d.kinds || d.list);
    for (k in PRESETS) if (k.charAt(0) !== '_') { out.push(k); seen[k] = 1; }
    if (Array.isArray(ks)) ks.forEach(function (x) { if (x && x.id && x.body && !seen[x.id]) { seen[x.id] = 1; out.push(x.id); } });
    else if (ks) for (k in ks) if (ks[k] && ks[k].body && !seen[k]) { seen[k] = 1; out.push(k); }
    return out;
  }
  var PLAN_BASE = { 'insectoid': 'mantis', 'serpentine-humanoid': 'reptilian', 'floating': 'drone-mind', 'quadruped': '_quadruped', 'cephalopod': '_cephalopod', 'swarm': 'swarm-mind', 'hologram': 'ship-ai' };
  var ALIEN_F = ['no-nose', 'almond-eyes', 'scales', 'exposed-joints', 'crest', 'tail', 'antennae', 'compound-eyes', 'mandibles', 'tentacles', 'beak', 'glow-core', 'translucent', 'treads', 'wings-folded', 'hover', 'slit-mouth'];
  function num(v, def, lo, hi) { v = +v; if (!isFinite(v)) v = def; return clamp(v, lo, hi); }
  // -> fullständigt body-objekt (alltid nytt objekt, säkra värden)
  function resolveBody(kindOrBody) {
    var src = null, id = null, base = null, k, byId = false, obj = false;
    if (typeof kindOrBody === 'string') { id = kindOrBody; src = dataBody(id); base = PRESETS[id]; byId = !!base; if (!base && !src) { var fb = HR.data && HR.data.beings && HR.data.beings.fn && HR.data.beings.fn.bodyFor; if (fb) { try { var r = fb(id); if (r && typeof r === 'object') src = r; } catch (e) { } } } }
    else if (kindOrBody && typeof kindOrBody === 'object') { obj = true; src = kindOrBody.body && typeof kindOrBody.body === 'object' ? kindOrBody.body : kindOrBody; id = kindOrBody.id || src.id || null; base = PRESETS[src.base] || PRESETS[id]; byId = !!base;
      if (!base && typeof src.base === 'string' && dataBody(src.base)) { var db = dataBody(src.base), merged = {}; for (k in db) merged[k] = db[k]; for (k in src) if (src[k] != null) merged[k] = src[k]; src = merged; } }
    if (!base && src) {
      var f = Array.isArray(src.features) ? src.features : [];
      if (src.plan === 'floating') base = f.indexOf('glow-core') >= 0 || f.indexOf('translucent') >= 0 ? PRESETS['energy-being'] : PRESETS['drone-mind'];
      else if (src.plan && PLAN_BASE[src.plan]) base = PRESETS[PLAN_BASE[src.plan]];
      else if (f.indexOf('exposed-joints') >= 0 || f.indexOf('treads') >= 0) base = PRESETS['robot-worker'];
      else if (f.indexOf('almond-eyes') >= 0 && f.indexOf('no-nose') >= 0) base = PRESETS.grey;
      else { var humanLike = !(+src.headScale > 1.12 || +src.headScale < 0.88 || +src.eyeSize > 1.35 || +src.eyeSize === 0 || +src.arms === 4);
        for (k = 0; k < ALIEN_F.length; k++) if (f.indexOf(ALIEN_F[k]) >= 0) humanLike = false;
        base = humanLike ? PRESETS['human-colonist'] : PRESETS._humanoid; }
    }
    if (!base) base = PRESETS['human-colonist'];
    var b = {}; for (k in base) b[k] = base[k];
    if (src) for (k in src) if (src[k] != null && k !== 'base') b[k] = src[k];
    if (src && src.plan && src.plan !== base.plan) { b.head = src.head; b.human = !!src.human; }
    b._obj = obj;
    b.id = id || b.id || 'custom';
    b.plan = String(b.plan || 'humanoid');
    b.features = Array.isArray(b.features) ? b.features.slice() : [];
    if (byId && Array.isArray(base.extra) && b.plan === base.plan) base.extra.forEach(function (x) { if (b.features.indexOf(x) < 0) b.features.push(x); });
    b.heightM = num(b.heightM, 1.75, 0.2, 6);
    b.headScale = num(b.headScale, 1, 0.5, 2.6);
    b.eyeSize = num(b.eyeSize, 1, 0, 4);
    b.limbThickness = num(b.limbThickness, 1, 0.15, 2.2);
    b.neckLength = num(b.neckLength, 1, 0, 4);
    b.arms = (+b.arms === 4) ? 4 : 2;
    b.fingers = Math.round(num(b.fingers, 5, 0, 6));
    if (['slim', 'average', 'heavy', 'spindly'].indexOf(b.build) < 0) b.build = 'average';
    return b;
  }
  function has(b, f) { return b.features.indexOf(f) >= 0; }

  // ------------------------------------------------------------------ humanoid
  var BUILD = { slim: { w: 0.9, d: 0.9, l: 0.95 }, average: { w: 1, d: 1, l: 1 }, heavy: { w: 1.2, d: 1.24, l: 1.26 }, spindly: { w: 0.7, d: 0.72, l: 0.9 } };
  var DARK = [0.075, 0.08, 0.09], METAL = [0.62, 0.64, 0.68];

  function headShape(style, hH) {
    var hw, hd, F;
    if (style === 'grey') { hw = 0.41 * hH; hd = 0.48 * hH; F = [[0.02, 0.13, 0.13, -0.30], [0.09, 0.33, 0.33, -0.26], [0.2, 0.55, 0.55, -0.18], [0.34, 0.77, 0.79, -0.08], [0.5, 0.94, 0.97, 0.02], [0.66, 1, 1.07, 0.08], [0.82, 0.92, 1, 0.12], [0.94, 0.62, 0.7, 0.14]]; }
    else if (style === 'reptile') { hw = 0.36 * hH; hd = 0.44 * hH; F = [[0.16, 0.5, 0.5, 0.05], [0.28, 0.8, 0.8, 0.02], [0.42, 0.96, 0.98, 0], [0.58, 1, 1.02, 0.02], [0.72, 0.9, 0.96, 0.06], [0.84, 0.66, 0.74, 0.1]]; }
    else { hw = 0.335 * hH; hd = 0.41 * hH; F = [[0.02, 0.3, 0.28, -0.38], [0.1, 0.62, 0.62, -0.22], [0.22, 0.82, 0.84, -0.1], [0.38, 0.93, 0.95, -0.03], [0.52, 0.98, 1, 0], [0.68, 0.99, 1.02, 0.03], [0.84, 0.8, 0.85, 0.05], [0.95, 0.5, 0.54, 0.06]]; }
    var rings = F.map(function (f) { return [f[0] * hH, f[1] * hw, f[2] * hd, f[3] * hd]; });
    function ringAt(y) {
      if (y <= rings[0][0]) return rings[0]; var n = rings.length; if (y >= rings[n - 1][0]) return rings[n - 1];
      for (var i = 0; i < n - 1; i++) if (y <= rings[i + 1][0]) { var a = rings[i], b = rings[i + 1], t = (y - a[0]) / (b[0] - a[0]); return [y, lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)]; }
      return rings[n - 1];
    }
    return { hw: hw, hd: hd, rings: rings, top: style === 'reptile' ? 0.92 * hH : hH,
      front: function (y, x) { var r = ringAt(y), k = clamp(x / r[1], -0.98, 0.98); return r[3] - r[2] * Math.sqrt(1 - k * k); },
      width: function (y) { return ringAt(y)[1]; } };
  }

  function buildHumanoid(body, rnd, B, rig, opt) {
    opt = opt || {};
    var hs = body.headScale, bf = BUILD[body.build], bw = bf.w, bd = bf.d, lt = clamp(body.limbThickness * bf.l, 0.5, 1.7);
    var mech = (has(body, 'exposed-joints') || has(body, 'treads')) && !body.cyborg && !body.android;
    if (mech) lt = clamp(lt, 0.8, 1.45);
    var holoB = body.plan === 'hologram' || has(body, 'translucent');
    var noEyes = body.eyeSize < 0.05, beak = has(body, 'beak'), feathers = has(body, 'feathers');
    var style = body.head || (mech ? 'dome' : (has(body, 'almond-eyes') && has(body, 'no-nose')) ? 'grey' : (body.plan === 'serpentine-humanoid' || has(body, 'scales')) ? 'reptile' : 'human');
    if (['human', 'grey', 'reptile', 'dome', 'visor', 'round'].indexOf(style) < 0) style = 'human';
    var neckX = (body.neckLength - 1) * 0.03;
    var PH = has(body, 'treads') ? 0.34 : 0.56, TOP = PH + 0.31;
    var u = body.heightM / (TOP + neckX + 0.133 * hs * (style === 'reptile' ? 0.92 * 1.22 : 1));
    var hH = 0.133 * u * hs * (style === 'reptile' ? 1.22 : 1), HS = headShape(style, hH), hw = HS.hw, hd = HS.hd;
    var fem = body.human ? rnd() < 0.5 : false, vary = opt.vary === false ? 0 : 1;
    if (fem) { bw *= 0.94; }
    var armLen = style === 'grey' ? 1.14 : mech ? 1.04 : 1, LA = 0.165 * u * armLen, LF = 0.145 * u * armLen, LT = 0.245 * u, LS = 0.245 * u;
    var skin = rgb(body.skin), skin2 = rgb(body.skin2, mul(skin, 0.72)), oc = rgb(body.outfitColor, 0x5d6b78), ac = rgb(body.accent, 0xe8a13a), eyeC = rgb(body.eyeColor, 0x222222);
    var lum = has(body, 'luminous') ? 0.1 : 0, skinPat = has(body, 'scales') ? 1 : mech ? 3 : feathers ? 2 : 4, skinGloss = mech ? 0.55 : has(body, 'scales') ? 0.4 : 0.3;
    var outfit = mech ? 'none' : (body.outfit || 'none');
    var hairStyle = body.hair, hairC = rgb(body.hairColor, 0x2a1b12);
    if (body.human && !body.hair) hairStyle = HAIR_STYLES[(rnd() * HAIR_STYLES.length) | 0]; else rnd();
    if (body.human && !body.hairColor) hairC = rgb(HAIR_COLS[(rnd() * HAIR_COLS.length) | 0]); else rnd();
    if (has(body, 'long-hair')) hairStyle = 'long';
    if (!hairStyle) hairStyle = 'none';
    var beard = body.human && !fem && rnd() < 0.22;

    // ---- ben
    var sx = (0.103 * bw + 0.006) * u, shY = 0.186 * u;
    var treads = has(body, 'treads');
    rig.add('pelvis', null, 0, PH * u, 0);
    rig.add('chest', 'pelvis', 0, 0.06 * u, 0);
    rig.add('neck', 'chest', 0, 0.215 * u, 0.006 * u);
    rig.add('head', 'neck', 0, (0.035 + neckX) * u, 0);
    // ansiktspunkter per huvudtyp
    var es = Math.max(0.3, body.eyeSize), almond = has(body, 'almond-eyes') || style === 'grey', er, ex, ey, ez, my, mz, eyeYaw = 0;
    if (style === 'grey') { er = Math.min(0.24, 0.076 * es) * hH; ex = 0.2 * hH; ey = 0.37 * hH; ez = HS.front(ey, ex) + er * 0.2; my = 0.115 * hH; }
    else if (style === 'reptile') { er = 0.06 * hH * Math.sqrt(es); ex = 0.25 * hH; ey = 0.62 * hH; ez = -0.27 * hH; my = 0.3 * hH; eyeYaw = 0.75; }
    else if (style === 'dome') { er = 0.13 * hH; ex = 0; ey = 0.42 * hH; ez = -0.36 * hH; my = 0.14 * hH; }
    else if (style === 'visor') { er = 0.05 * hH; ex = 0.12 * hH; ey = 0.52 * hH; ez = -0.36 * hH; my = 0.2 * hH; }
    else if (style === 'round') { er = 0.1 * hH; ex = 0.17 * hH; ey = 0.5 * hH; ez = -0.43 * hH; my = 0.3 * hH; }
    else if (almond) { er = Math.min(0.17, 0.07 * es) * hH; ex = 0.45 * hw; ey = 0.5 * hH; ez = HS.front(ey, ex) + er * 0.22; my = 0.19 * hH; }
    else { er = 0.058 * hH * Math.sqrt(es); ex = 0.43 * hw; ey = 0.5 * hH; ez = HS.front(ey, ex) + er * 0.62; my = 0.19 * hH; }
    mz = (style === 'human' || style === 'grey') ? HS.front(my, 0) + 0.004 * hH : -0.3 * hH;
    if (style === 'reptile') { my = 0.3 * hH; mz = -0.12 * hH; }
    if (style === 'round') mz = -0.47 * hH;
    if (style === 'dome' || style === 'visor') mz = -0.37 * hH;
    rig.add('eyeL', 'head', -ex, ey, ez, 0, eyeYaw, 0);
    rig.add('eyeR', 'head', ex, ey, ez, 0, -eyeYaw, 0);
    rig.add('lid', 'head', 0, ey, ez);
    var browY = ey + er * (almond ? 0.9 : 1.75), hasBrow = style === 'human' && !almond && !noEyes && !beak;
    if (hasBrow) { rig.add('browL', 'head', -ex, browY, HS.front(browY, ex) - 0.004 * hH); rig.add('browR', 'head', ex, browY, HS.front(browY, ex) - 0.004 * hH); }
    rig.add('jaw', 'head', 0, my, mz);
    var side, S = [-1, 1], nm = ['L', 'R'], i;
    for (i = 0; i < 2; i++) { side = S[i];
      rig.add('uArm' + nm[i], 'chest', side * sx, shY, 0, 0, 0, side * (mech ? 0.14 : 0.09));
      rig.add('fArm' + nm[i], 'uArm' + nm[i], 0, -LA, 0, 0.14, 0, 0);
      rig.add('hand' + nm[i], 'fArm' + nm[i], 0, -LF, 0);
    }
    var hipX = (treads ? 0.07 : mech ? 0.062 : 0.05) * bw * u;
    for (i = 0; i < 2; i++) { side = S[i];
      rig.add('thigh' + nm[i], 'pelvis', side * hipX, -0.03 * u, 0);
      rig.add('shin' + nm[i], 'thigh' + nm[i], 0, -LT, 0);
      rig.add('foot' + nm[i], 'shin' + nm[i], 0, -LS, 0);
    }
    var hasTail = has(body, 'tail');
    if (hasTail) { rig.add('tail1', 'pelvis', 0, -0.03 * u, 0.055 * bd * u, 0.7, 0, 0); rig.add('tail2', 'tail1', 0, 0, 0.2 * u, -0.3, 0, 0); rig.add('tail3', 'tail2', 0, 0, 0.2 * u, -0.32, 0, 0); }
    if (body.arms === 4) for (i = 0; i < 2; i++) { side = S[i];
      rig.add('uArm2' + nm[i], 'chest', side * sx * 0.92, shY - 0.075 * u, -0.01 * u, 0.25, 0, side * 0.2);
      rig.add('fArm2' + nm[i], 'uArm2' + nm[i], 0, -LA * 0.9, 0, 0.6, 0, 0);
      rig.add('hand2' + nm[i], 'fArm2' + nm[i], 0, -LF * 0.9, 0);
    }
    var bi = function (n) { return rig.map[n] ? rig.map[n].userData.i : 0; };

    // ---- färgzoner
    var R = {}, sk = { c: skin, g: skinGloss, p: skinPat, e: lum };
    function cloth(c, g, p) { return { c: c, g: g == null ? 0.12 : g, p: p == null ? 2 : p, e: 0 }; }
    var boot = cloth([0.1, 0.1, 0.115], 0.35, 0), glove = cloth([0.13, 0.13, 0.15], 0.3, 2);
    if (outfit === 'suit-spacer') { var su = cloth(oc, 0.38, 3); R = { torso: su, arm: su, fore: su, hand: glove, pelvis: su, thigh: su, shin: su, foot: boot }; }
    else if (outfit === 'coverall') { var cv = cloth(oc, 0.1, 2); R = { torso: cv, arm: cv, fore: has(body, 'bare-arms') ? sk : cv, hand: sk, pelvis: cv, thigh: cv, shin: cv, foot: boot }; }
    else if (outfit === 'labcoat') { var lc = cloth(oc, 0.16, 2), tr = cloth([0.16, 0.18, 0.22], 0.1, 2); R = { torso: lc, arm: lc, fore: lc, hand: sk, pelvis: tr, thigh: tr, shin: tr, foot: boot }; }
    else if (outfit === 'robe') { var rb = cloth(oc, 0.14, 2); R = { torso: rb, arm: rb, fore: rb, hand: sk, pelvis: rb, thigh: cloth(mul(oc, 0.6)), shin: cloth(mul(oc, 0.6)), foot: boot }; }
    else if (outfit === 'cloak') { var tu = cloth(mul(oc, 0.5), 0.12, 2); R = { torso: tu, arm: tu, fore: tu, hand: sk, pelvis: tu, thigh: cloth([0.13, 0.12, 0.12]), shin: boot, foot: boot }; }
    else if (outfit === 'armor') { var un = cloth([0.1, 0.105, 0.12], 0.25, 2); R = { torso: un, arm: un, fore: un, hand: glove, pelvis: un, thigh: un, shin: un, foot: boot }; if (!body.human) { R.arm = sk; R.fore = sk; R.hand = sk; R.thigh = sk; R.foot = sk; } }
    else if (outfit === 'jumpsuit-silver') { var js = cloth(oc, 0.72, 0); R = { torso: js, arm: js, fore: js, hand: sk, pelvis: js, thigh: js, shin: js, foot: cloth(mul(oc, 0.8), 0.75, 0) }; }
    else R = { torso: sk, arm: sk, fore: sk, hand: sk, pelvis: sk, thigh: sk, shin: sk, foot: sk };
    function set(r) { B.col(r.c).mat(r.e || 0, r.g, 0, r.p); }
    var paint = { c: skin, g: 0.55, p: 3, e: 0 }, strut = { c: skin2, g: 0.6, p: 0, e: 0 }, jointM = { c: [0.16, 0.17, 0.19], g: 0.75, p: 0, e: 0 };

    // ---- bål
    if (!mech) {
      B.bone(bi('pelvis')); set(R.pelvis);
      var hipW = fem ? 1.06 : 1;
      var thR = 0.052 * lt * (0.6 + 0.4 * bw) * u, hipR = Math.max(0.05 * bw * u + thR * 0.95, 0.078 * bw * u) * hipW;
      B.loft([[-0.068 * u, hipR * 0.42, 0.04 * bd * u], [-0.04 * u, hipR * 0.9, 0.062 * bd * u], [0, Math.max(hipR, 0.086 * bw * u), 0.067 * bd * u], [0.06 * u, 0.08 * bw * u, 0.06 * bd * u]], { segs: 12, sq: 0.9 });
      B.bone(bi('chest')); set(R.torso);
      var wst = fem ? 0.9 : 1, shw = fem ? 0.95 : 1;
      B.loft([[-0.04 * u, 0.079 * bw * u, 0.058 * bd * u, 0], [0.03 * u, 0.075 * bw * wst * u, 0.056 * bd * u, 0], [0.10 * u, 0.09 * bw * u, 0.067 * bd * u, -0.004 * u],
        [0.16 * u, 0.104 * bw * shw * u, 0.071 * bd * u, -0.006 * u], [0.198 * u, 0.108 * bw * shw * u, 0.058 * bd * u, 0], [0.224 * u, 0.066 * bw * u, 0.046 * bd * u, 0.004 * u], [0.243 * u, 0.032 * u, 0.032 * u, 0.006 * u]], { segs: 18, sq: 0.88 });
      for (var tq = 0; tq < 2; tq++) { B.ell((tq ? 1 : -1) * 0.052 * bw * u, 0.212 * u, 0.012 * bd * u, 0.06 * bw * u, 0.024 * u, 0.04 * bd * u, { segs: 10, rot: [0, 0, (tq ? -1 : 1) * 0.42] });
        B.ell((tq ? 1 : -1) * 0.094 * bw * u, 0.183 * u, 0, 0.034 * u, 0.04 * u, 0.044 * bd * u, { segs: 10, rot: [0, 0, (tq ? -1 : 1) * 0.5] }); }
      if (fem && R.torso !== sk) { for (tq = 0; tq < 2; tq++) B.ell((tq ? 1 : -1) * 0.038 * bw * u, 0.138 * u, -0.048 * bd * u, 0.04 * bw * u, 0.032 * u, 0.022 * bd * u, { segs: 10 }); }
    } else {
      B.bone(bi('pelvis')); set(strut);
      B.rbox(0, -0.01 * u, 0, 0.19 * bw * u, 0.085 * u, 0.12 * bd * u, { taper: 1.1 });
      set(paint); B.rbox(0, -0.012 * u, -0.045 * bd * u, 0.09 * bw * u, 0.07 * u, 0.05 * u, {});
      B.bone(bi('chest')); set(jointM);
      B.cyl(0, -0.03 * u, 0, 0, 0.06 * u, 0, 0.042 * bw * u, 0.042 * bw * u, { segs: 10 });
      B.torus(0, 0, 0, 0.045 * bw * u, 0.008 * u, {}); B.torus(0, 0.025 * u, 0, 0.045 * bw * u, 0.008 * u, {});
      set(paint);
      if (style === 'round') B.ell(0, 0.125 * u, 0, 0.115 * bw * u, 0.105 * u, 0.09 * bd * u, { segs: 14 });
      else {
        B.loft([[0.04 * u, 0.085 * bw * u, 0.062 * bd * u], [0.07 * u, 0.105 * bw * u, 0.075 * bd * u], [0.17 * u, 0.128 * bw * u, 0.085 * bd * u], [0.215 * u, 0.12 * bw * u, 0.075 * bd * u], [0.232 * u, 0.09 * bw * u, 0.055 * bd * u]], { segs: 12, sq: 0.45 });
        set(strut); B.rbox(0, 0.15 * u, -0.08 * bd * u, 0.16 * bw * u, 0.075 * u, 0.03 * u, {});       // bröstpanel
        B.rbox(0, 0.13 * u, 0.085 * bd * u, 0.15 * bw * u, 0.14 * u, 0.05 * u, {});                  // ryggpaket
        B.col(ac).mat(0.15, 0.6, 0, 0); B.box(0, 0.075 * u, -0.079 * bd * u, 0.17 * bw * u, 0.012 * u, 0.012 * u);
        B.col([0.25, 1, 0.45]).mat(1.6, 0.5, 0, 0); B.ell(-0.05 * bw * u, 0.165 * u, -0.097 * bd * u, 0.007 * u, 0.007 * u, 0.004 * u, { segs: 6 });
        B.col([1, 0.7, 0.15]).mat(1.6, 0.5, 0, 0); B.ell(-0.028 * bw * u, 0.165 * u, -0.097 * bd * u, 0.007 * u, 0.007 * u, 0.004 * u, { segs: 6 });
      }
      set(jointM); B.cyl(0, 0.215 * u, 0.004 * u, 0, 0.27 * u, 0.004 * u, 0.03 * u, 0.026 * u, { segs: 8 });
    }
    if (has(body, 'chest-light')) {
      B.bone(bi('chest')); var cz = mech ? (style === 'round' ? -0.092 * bd * u : -0.097 * bd * u) : (outfit === 'armor' ? -0.088 * bd * u : -0.076 * bd * u);
      B.col([0.1, 0.1, 0.12]).mat(0, 0.7, 0, 0); B.ell((mech && style !== 'round' ? 0.035 * bw * u : 0), 0.15 * u, cz + 0.004 * u, 0.026 * u, 0.026 * u, 0.012 * u, { segs: 10 });
      B.col(ac).mat(1.7, 0.6, 0.7, 0); B.ell((mech && style !== 'round' ? 0.035 * bw * u : 0), 0.15 * u, cz - 0.001 * u, 0.018 * u, 0.018 * u, 0.01 * u, { segs: 10 });
    }
    if (has(body, 'glow-core')) { B.bone(bi('chest')); B.col(ac).mat(1.5, 0.5, 0.6, 0); B.ell(0, 0.13 * u, (mech ? -0.097 : -0.07) * bd * u, 0.022 * u, 0.028 * u, 0.012 * u, { segs: 10 }); B.col(ac).mat(0.5, 0.5, 0.6, 0); B.torus(0, 0.13 * u, (mech ? -0.1 : -0.074) * bd * u, 0.036 * u, 0.004 * u, { rot: [PI / 2, 0, 0], segs: 14, tube: 4 }); }

    // ---- armar
    var seamJ = (body.android || body.cyborg) && (has(body, 'exposed-joints') || has(body, 'seams'));
    function organicArm(pre, side, sc, RA, RF, RH) {
      var la = LA * sc, lf = LF * sc, t = lt * sc;
      B.bone(bi('uArm' + pre)); set(RA);
      B.ell(-side * 0.004 * u, 0.002 * u, 0, 0.034 * t * u, 0.034 * t * u, 0.036 * t * u, { segs: 8 });
      B.cap(0, 0, 0, 0, -la, 0, 0.031 * t * u, 0.024 * t * u, { segs: 8, bulge: 1.08 });
      if (seamJ) { B.col([0.1, 0.11, 0.13]).mat(0, 0.7, 0, 0); B.torus(0, -la, 0, 0.0245 * t * u, 0.006 * u, { segs: 10, tube: 5 }); B.col(ac).mat(1.1, 0.6, 0, 0); B.ell(side * 0.025 * t * u, -la, 0, 0.006 * u, 0.008 * u, 0.008 * u, { segs: 6 }); }
      B.bone(bi('fArm' + pre)); set(RF);
      B.cap(0, 0, 0, 0, -lf, 0, 0.0255 * t * u, 0.0175 * t * u, { segs: 8, bulge: 1.1, bulgeAt: 0.25 });
      B.bone(bi('hand' + pre)); set(RH);
      var hsz = (style === 'grey' ? 1.15 : 1) * sc * (0.75 + 0.25 * Math.min(1.3, lt)), nf = Math.max(1, body.fingers - 1), fl = (style === 'grey' ? 0.07 : 0.043) * u * hsz, fr = 0.0062 * u * hsz * (5 / (nf + 1) * 0.35 + 0.65);
      B.ell(0, -0.034 * u * hsz, 0, 0.0125 * u * hsz, 0.038 * u * hsz, 0.027 * u * hsz, { segs: 8 });
      for (var f = 0; f < nf; f++) { var fz = (nf === 1 ? 0 : (f / (nf - 1) - 0.5)) * 0.042 * u * hsz, k = 1 - Math.abs(f / Math.max(1, nf - 1) - 0.4) * 0.3;
        B.cap(0, -0.062 * u * hsz, fz, side * -0.006 * u, -0.062 * u * hsz - fl * k, fz * 1.15 - 0.006 * u, fr, fr * 0.8, { segs: 5 }); }
      B.cap(0, -0.022 * u * hsz, -0.022 * u * hsz, side * -0.008 * u, -0.06 * u * hsz, -0.042 * u * hsz, fr * 1.15, fr * 0.9, { segs: 5 });
      if (has(body, 'claws')) { B.col(DARK).mat(0, 0.7, 0, 0); for (f = 0; f < nf; f++) { var cz2 = (nf === 1 ? 0 : (f / (nf - 1) - 0.5)) * 0.048 * u * hsz; B.cyl(0, -0.06 * u * hsz - fl, cz2, 0, -0.06 * u * hsz - fl - 0.02 * u, cz2 - 0.008 * u, fr * 0.8, 0, { segs: 5 }); } }
    }
    function mechArm(pre, side, sc) {
      var la = LA * sc, lf = LF * sc, t = lt * sc, round = style === 'round';
      B.bone(bi('uArm' + pre)); set(jointM); B.ell(0, 0, 0, 0.043 * t * u, 0.043 * t * u, 0.043 * t * u, { segs: 10 });
      B.col(ac).mat(0.25, 0.7, 0, 0); B.torus(side * 0.03 * t * u, 0, 0, 0.03 * t * u, 0.006 * u, { rot: [0, 0, PI / 2], segs: 12, tube: 5 });
      set(strut); B.cyl(0, 0, 0, 0, -la, 0, 0.017 * t * u, 0.017 * t * u, { segs: 8 });
      set(paint);
      if (round) B.cap(0, -la * 0.3, 0, 0, -la * 0.78, 0, 0.032 * t * u, 0.03 * t * u, { segs: 8 });
      else B.rbox(side * 0.006 * u, -la * 0.5, 0, 0.062 * t * u, la * 0.62, 0.066 * t * u, { taper: 1.12 });
      if (has(body, 'pauldrons')) { B.ell(side * 0.012 * u, 0.012 * u, 0, 0.07 * t * u, 0.06 * t * u, 0.075 * t * u, { segs: 10, a1: PI * 0.55, rot: [0, 0, -side * 0.35] }); }
      B.bone(bi('fArm' + pre)); set(jointM); B.ell(0, 0, 0, 0.03 * t * u, 0.03 * t * u, 0.03 * t * u, { segs: 8 });
      set(strut); B.cyl(0, 0, 0, 0, -lf, 0, 0.014 * t * u, 0.014 * t * u, { segs: 8 });
      set(paint);
      if (round) B.cap(0, -lf * 0.3, 0, 0, -lf * 0.85, 0, 0.026 * t * u, 0.033 * t * u, { segs: 8 });
      else B.loft([[-lf * 0.97, 0.036 * t * u, 0.038 * t * u], [-lf * 0.8, 0.04 * t * u, 0.042 * t * u], [-lf * 0.3, 0.03 * t * u, 0.032 * t * u], [-lf * 0.22, 0.022 * t * u, 0.024 * t * u]], { segs: 8, sq: 0.5 });
      B.col(ac).mat(0.9, 0.6, 0, 0); B.box(side * 0.035 * t * u, -lf * 0.62, 0, 0.006 * u, lf * 0.3, 0.012 * u);
      B.bone(bi('hand' + pre)); set(jointM);
      B.rbox(0, -0.028 * u, 0, 0.03 * u * t, 0.05 * u, 0.05 * u * t, {});
      var nf = Math.max(2, body.fingers - 1);
      for (var f = 0; f < nf; f++) { var fz = (f / (nf - 1) - 0.5) * 0.04 * u * t; B.cap(0, -0.055 * u, fz, side * -0.008 * u, -0.1 * u, fz * 1.2 - 0.008 * u, 0.0085 * u * t, 0.007 * u * t, { segs: 5 }); }
      B.cap(0, -0.03 * u, -0.028 * u * t, side * -0.012 * u, -0.085 * u, -0.04 * u * t, 0.009 * u * t, 0.007 * u * t, { segs: 5 });
    }
    for (i = 0; i < 2; i++) {
      var metalArm = body.cyborg && i === 1;
      if (mech || metalArm) mechArm(nm[i], S[i], 1); else organicArm(nm[i], S[i], 1, R.arm, R.fore, R.hand);
      if (body.arms === 4) { if (mech) mechArm('2' + nm[i], S[i], 0.85); else organicArm('2' + nm[i], S[i], 0.85, R.arm, R.fore, R.hand); }
    }

    // ---- ben och fötter
    function foot(r, wide, len, hgt) {
      set(r);
      B.loft([[0, 0.022 * wide * u, 0.02 * hgt * u, 0], [0.03 * u, 0.03 * wide * u, 0.027 * hgt * u, 0.004 * u], [0.095 * len * u, 0.035 * wide * u, 0.02 * hgt * u, -0.006 * u], [0.14 * len * u, 0.03 * wide * u, 0.013 * hgt * u, -0.012 * u]],
        { segs: 8, sq: 0.8, m: TR(0, -0.017 * u, 0.045 * u, -PI / 2, 0, 0) });
    }
    if (treads) {
      B.bone(bi('pelvis')); set(strut);
      B.cyl(0, -0.2 * u, 0, 0, -0.03 * u, 0, 0.085 * u, 0.06 * u, { segs: 10 });
      B.torus(0, -0.1 * u, 0, 0.074 * u, 0.012 * u, { segs: 12, tube: 5 });
      B.rbox(0, -0.215 * u, 0, 0.3 * bw * u, 0.08 * u, 0.24 * u, {});
      for (i = 0; i < 2; i++) { var txp = S[i] * 0.16 * bw * u;
        set(jointM); B.loft([[-0.24 * u, 0.055 * u, 0.05 * u, 0.02 * u], [-0.19 * u, 0.06 * u, 0.085 * u], [0.19 * u, 0.06 * u, 0.085 * u], [0.24 * u, 0.055 * u, 0.05 * u, 0.02 * u]], { segs: 10, sq: 0.55, m: TR(txp, -0.255 * u, 0, PI / 2, 0, 0) });
        set(paint); B.rbox(txp, -0.165 * u, 0, 0.135 * u, 0.03 * u, 0.4 * u, {});
        B.col([0.3, 0.31, 0.34]).mat(0, 0.8, 0, 0); for (var wq = -1; wq <= 1; wq++) B.cyl(txp + S[i] * 0.055 * u, -0.255 * u, wq * 0.15 * u, txp + S[i] * 0.068 * u, -0.255 * u, wq * 0.15 * u, 0.055 * u, 0.048 * u, { segs: 8 }); }
    } else for (i = 0; i < 2; i++) { side = S[i];
      if (!mech) {
        B.bone(bi('thigh' + nm[i])); set(R.thigh);
        B.cap(0, 0.005 * u, 0, 0, -LT, 0, 0.052 * lt * (0.6 + 0.4 * bw) * u, 0.035 * lt * u, { segs: 9, bulge: 1.04 });
        B.bone(bi('shin' + nm[i])); set(R.shin);
        B.loft([[-LS - 0.005 * u, 0.024 * lt * u, 0.026 * lt * u, 0], [-LS * 0.75, 0.026 * lt * u, 0.03 * lt * u, 0.002 * u], [-LS * 0.32, 0.035 * lt * u, 0.04 * lt * u, 0.006 * u], [-LS * 0.06, 0.034 * lt * u, 0.036 * lt * u, 0], [0.01 * u, 0.03 * lt * u, 0.03 * lt * u, 0]], { segs: 9 });
        B.bone(bi('foot' + nm[i]));
        if (outfit === 'none' && !body.human) foot(R.foot, 0.85 * Math.max(0.75, lt), 0.95, 0.85); else foot(R.foot, 1.05, 1.02, 1.1);
        if (has(body, 'claws')) { B.col(DARK).mat(0, 0.7, 0, 0); for (var tc = -1; tc <= 1; tc++) B.cyl(tc * 0.02 * u, -0.03 * u, -0.09 * u, tc * 0.024 * u, -0.036 * u, -0.125 * u, 0.007 * u, 0, { segs: 5 }); }
      } else {
        var round = style === 'round';
        B.bone(bi('thigh' + nm[i])); set(jointM); B.ell(0, 0, 0, 0.042 * lt * u, 0.042 * lt * u, 0.042 * lt * u, { segs: 10 });
        set(strut); B.cyl(0, 0, 0, 0, -LT, 0, 0.02 * lt * u, 0.02 * lt * u, { segs: 8 });
        set(paint);
        if (round) B.cap(0, -LT * 0.3, 0, 0, -LT * 0.75, 0, 0.04 * lt * u, 0.035 * lt * u, { segs: 8 });
        else B.loft([[-LT * 0.86, 0.036 * lt * u, 0.04 * lt * u], [-LT * 0.5, 0.045 * lt * u, 0.05 * lt * u, -0.004 * u], [-LT * 0.2, 0.048 * lt * u, 0.052 * lt * u, -0.004 * u], [-LT * 0.12, 0.036 * lt * u, 0.04 * lt * u]], { segs: 8, sq: 0.5 });
        B.bone(bi('shin' + nm[i])); set(jointM); B.ell(0, 0, 0, 0.034 * lt * u, 0.034 * lt * u, 0.034 * lt * u, { segs: 8 });
        B.col(ac).mat(0.25, 0.7, 0, 0); B.torus(side * 0.025 * lt * u, 0, 0, 0.024 * lt * u, 0.006 * u, { rot: [0, 0, PI / 2], segs: 12, tube: 5 });
        set(strut); B.cyl(0, 0, 0, 0, -LS, 0, 0.016 * lt * u, 0.016 * lt * u, { segs: 8 });
        set(paint);
        B.loft([[-LS * 0.98, 0.04 * lt * u, 0.046 * lt * u, 0.004 * u], [-LS * 0.8, 0.043 * lt * u, 0.05 * lt * u, 0.004 * u], [-LS * 0.3, 0.034 * lt * u, 0.04 * lt * u, 0.004 * u], [-LS * 0.18, 0.026 * lt * u, 0.03 * lt * u]], { segs: 8, sq: 0.5 });
        B.bone(bi('foot' + nm[i])); set(jointM);
        B.loft([[0, 0.04 * lt * u, 0.022 * u, 0], [0.05 * u, 0.05 * lt * u, 0.028 * u, 0.004 * u], [0.16 * u, 0.05 * lt * u, 0.022 * u, -0.004 * u], [0.2 * u, 0.04 * lt * u, 0.014 * u, -0.01 * u]], { segs: 8, sq: 0.45, m: TR(0, -0.014 * u, 0.07 * u, -PI / 2, 0, 0) });
      }
    }

    // ---- svans
    if (hasTail) {
      var tr0 = 0.05 * lt * u, tl = 0.2 * u, tcol = sk;
      B.bone(bi('tail1')); set(tcol); B.cap(0, 0, -0.03 * u, 0, 0, tl, tr0 * 1.15, tr0 * 0.8, { segs: 8 });
      B.bone(bi('tail2')); B.cap(0, 0, 0, 0, 0, tl, tr0 * 0.8, tr0 * 0.5, { segs: 8 });
      B.bone(bi('tail3')); B.cap(0, 0, 0, 0, 0, tl * 1.25, tr0 * 0.5, tr0 * 0.12, { segs: 7 });
      if (has(body, 'crest')) { B.col(skin2).mat(0, 0.4, 0, 1); for (var tb = 1; tb <= 2; tb++) { B.bone(bi('tail' + tb)); for (var ts = 0; ts < 3; ts++) B.cyl(0, tr0 * (tb === 1 ? 0.9 : 0.6), ts * tl / 3 + 0.02 * u, 0, tr0 * (tb === 1 ? 0.9 : 0.6) + 0.035 * u, ts * tl / 3 + 0.05 * u, 0.012 * u, 0, { segs: 5 }); } }
    }

    // ---- klädsel-detaljer
    var front = function (y) { return -(y > 0.13 * u ? 0.074 : 0.066) * bd * u; };
    if (outfit === 'suit-spacer') {
      B.bone(bi('chest')); B.col(METAL).mat(0, 0.8, 0, 0); B.torus(0, 0.238 * u, 0.006 * u, 0.047 * u, 0.012 * u, { segs: 14 });
      B.col([0.13, 0.14, 0.16]).mat(0, 0.5, 0, 0); B.rbox(0, 0.14 * u, front(0.14 * u) - 0.008 * u, 0.1 * bw * u, 0.065 * u, 0.03 * u, {});
      B.col([0.25, 1, 0.45]).mat(1.6, 0.5, 0, 0); B.ell(-0.028 * u, 0.152 * u, front(0.15 * u) - 0.024 * u, 0.006 * u, 0.006 * u, 0.004 * u, { segs: 6 });
      B.col(ac).mat(1.5, 0.5, 0.6, 0); B.box(0.014 * u, 0.15 * u, front(0.15 * u) - 0.0235 * u, 0.04 * u, 0.012 * u, 0.004 * u);
      B.col(ac).mat(0, 0.3, 0, 0); B.box(0.014 * u, 0.125 * u, front(0.15 * u) - 0.0235 * u, 0.04 * u, 0.008 * u, 0.004 * u);
      B.col(mul(oc, 0.78)).mat(0, 0.35, 0, 3); B.rbox(0, 0.115 * u, 0.088 * bd * u, 0.15 * bw * u, 0.2 * u, 0.075 * u, {});
      B.col(METAL).mat(0, 0.8, 0, 0); B.cyl(0.045 * u, 0.2 * u, 0.1 * bd * u, 0.045 * u, 0.25 * u, 0.1 * bd * u, 0.012 * u, 0.012 * u, { segs: 6 });
      B.bone(bi('pelvis')); B.col([0.12, 0.125, 0.14]).mat(0, 0.4, 0, 0); B.torus(0, 0.04 * u, 0, 0.083 * bw * u, 0.012 * u, { sz: (0.064 * bd) / (0.083 * bw), segs: 16 });
      B.col(ac).mat(0, 0.6, 0, 0); B.rbox(0, 0.04 * u, -0.066 * bd * u, 0.03 * u, 0.025 * u, 0.012 * u, {});
      B.col([0.13, 0.14, 0.16]).mat(0, 0.4, 0, 0); B.rbox(0.07 * bw * u, 0.02 * u, -0.045 * bd * u, 0.035 * u, 0.045 * u, 0.025 * u, {});
      for (i = 0; i < 2; i++) { side = S[i];
        B.bone(bi('uArm' + nm[i])); B.col(ac).mat(0, 0.35, 0, 0); B.rbox(side * 0.03 * lt * u, -0.055 * u, 0, 0.01 * u, 0.045 * u, 0.045 * u, {});
        B.col([0.92, 0.93, 0.95]).mat(0, 0.3, 0, 0); B.box(side * (0.03 * lt + 0.0055) * u, -0.055 * u, 0, 0.002 * u, 0.012 * u, 0.03 * u);
        B.col(METAL).mat(0, 0.8, 0, 0); B.torus(0, -LA + 0.012 * u, 0, 0.027 * lt * u, 0.006 * u, { segs: 10, tube: 5 });
        B.bone(bi('fArm' + nm[i])); B.col(METAL).mat(0, 0.8, 0, 0); B.torus(0, -LF + 0.012 * u, 0, 0.02 * lt * u, 0.007 * u, { segs: 10, tube: 5 });
        B.bone(bi('shin' + nm[i])); B.col([0.13, 0.14, 0.16]).mat(0, 0.45, 0, 0); B.ell(0, -0.012 * u, -0.028 * lt * u, 0.03 * lt * u, 0.04 * u, 0.022 * u, { segs: 8 });
        B.col(ac).mat(0, 0.4, 0, 0); B.torus(0, -LS * 0.62, 0.003 * u, 0.031 * lt * u, 0.006 * u, { segs: 10, tube: 5 });
        B.col([0.1, 0.1, 0.115]).mat(0, 0.35, 0, 0); B.cap(0, -LS * 0.66, 0.002 * u, 0, -LS, 0, 0.031 * lt * u, 0.029 * lt * u, { segs: 8, capA: false, capB: false });
      }
      B.bone(bi('fArmL')); B.col([0.1, 0.11, 0.13]).mat(0, 0.6, 0, 0); B.rbox(-0.022 * lt * u, -LF * 0.6, 0, 0.012 * u, 0.05 * u, 0.035 * u, {});
      B.col(ac).mat(1.3, 0.6, 0, 0); B.box(-(0.022 * lt + 0.0065) * u, -LF * 0.6, 0, 0.002 * u, 0.034 * u, 0.022 * u);
    } else if (outfit === 'coverall') {
      B.bone(bi('chest')); B.col(mul(oc, 0.8)).mat(0, 0.1, 0, 2); B.torus(0, 0.236 * u, 0.006 * u, 0.04 * u, 0.012 * u, { segs: 12 });
      B.col(mul(oc, 0.82)).mat(0, 0.1, 0, 2); B.rbox(0.045 * bw * u, 0.15 * u, front(0.15 * u) - 0.002 * u, 0.045 * u, 0.04 * u, 0.012 * u, {});
      B.col(ac).mat(0, 0.3, 0, 0); B.box(-0.045 * bw * u, 0.165 * u, front(0.16 * u) - 0.004 * u, 0.04 * u, 0.014 * u, 0.004 * u);
      B.col(DARK).mat(0, 0.3, 0, 0); B.box(0, 0.1 * u, front(0.1 * u) - 0.0015 * u, 0.006 * u, 0.24 * u, 0.004 * u);
      B.bone(bi('pelvis')); B.col([0.16, 0.13, 0.1]).mat(0, 0.3, 0, 0); B.torus(0, 0.045 * u, 0, 0.083 * bw * u, 0.011 * u, { sz: (0.064 * bd) / (0.083 * bw), segs: 16 });
      B.col(METAL).mat(0, 0.8, 0, 0); B.rbox(0, 0.045 * u, -0.066 * bd * u, 0.026 * u, 0.022 * u, 0.01 * u, {});
      B.col([0.2, 0.17, 0.13]).mat(0, 0.25, 0, 2); B.rbox(-0.075 * bw * u, 0.015 * u, -0.04 * bd * u, 0.04 * u, 0.055 * u, 0.03 * u, {}); B.rbox(0.08 * bw * u, 0.01 * u, 0.01 * u, 0.03 * u, 0.06 * u, 0.05 * u, {});
      for (i = 0; i < 2; i++) { B.bone(bi('shin' + nm[i])); B.col([0.1, 0.1, 0.115]).mat(0, 0.35, 0, 0); B.cap(0, -LS * 0.6, 0.003 * u, 0, -LS, 0, 0.032 * lt * u, 0.029 * lt * u, { segs: 8, capA: false, capB: false });
        B.bone(bi('uArm' + nm[i])); B.col(ac).mat(0, 0.3, 0, 0); B.torus(0, -LA * 0.35, 0, 0.03 * lt * u, 0.005 * u, { segs: 10, tube: 5 }); }
    } else if (outfit === 'labcoat') {
      B.bone(bi('pelvis')); set(R.torso);
      B.loft([[-0.25 * u, 0.108 * bw * u, 0.088 * bd * u], [-0.1 * u, 0.102 * bw * u, 0.082 * bd * u], [0.02 * u, 0.094 * bw * u, 0.071 * bd * u], [0.07 * u, 0.082 * bw * u, 0.062 * bd * u]], { segs: 14, sq: 0.9, capA: false, capB: false });
      B.col(mul(oc, 0.55)).mat(0, 0.1, 0, 0); B.box(0, -0.1 * u, -0.086 * bd * u, 0.005 * u, 0.3 * u, 0.004 * u);
      B.bone(bi('chest'));
      B.col(mul(oc, 0.86)).mat(0, 0.16, 0, 2);
      B.rbox(-0.04 * bw * u, 0.17 * u, front(0.17 * u) - 0.001 * u, 0.03 * u, 0.1 * u, 0.012 * u, { rot: [0, 0, 0.3] }); B.rbox(0.04 * bw * u, 0.17 * u, front(0.17 * u) - 0.001 * u, 0.03 * u, 0.1 * u, 0.012 * u, { rot: [0, 0, -0.3] });
      B.col(mul(oc, 0.55)).mat(0, 0.1, 0, 0); B.box(0, 0.06 * u, front(0.06 * u) - 0.002 * u, 0.005 * u, 0.2 * u, 0.004 * u);
      B.col(mul(oc, 0.88)).mat(0, 0.16, 0, 2); B.rbox(0.05 * bw * u, 0.13 * u, front(0.13 * u) - 0.003 * u, 0.04 * u, 0.035 * u, 0.008 * u, {});
      B.col(ac).mat(1.1, 0.5, 0, 0); B.box(0.05 * bw * u, 0.15 * u, front(0.15 * u) - 0.008 * u, 0.006 * u, 0.02 * u, 0.004 * u);
      B.col([0.95, 0.96, 0.98]).mat(0.5, 0.5, 0, 0); B.box(-0.05 * bw * u, 0.135 * u, front(0.135 * u) - 0.006 * u, 0.03 * u, 0.04 * u, 0.003 * u);
    } else if (outfit === 'robe') {
      B.bone(bi('pelvis')); set(R.torso);
      B.loft([[-0.5 * u, 0.145 * bw * u, 0.135 * bd * u], [-0.3 * u, 0.12 * bw * u, 0.105 * bd * u], [-0.05 * u, 0.098 * bw * u, 0.075 * bd * u], [0.07 * u, 0.082 * bw * u, 0.062 * bd * u]], { segs: 14, capA: false, capB: false });
      B.col(ac).mat(0.12, 0.5, 0, 0); B.torus(0, 0.045 * u, 0, 0.085 * bw * u, 0.012 * u, { sz: (0.066 * bd) / (0.085 * bw), segs: 16 });
      B.box(0, -0.22 * u, -0.1 * bd * u - 0.012 * u, 0.035 * u, 0.5 * u, 0.006 * u, [0.085, 0, 0]);
      B.bone(bi('chest')); B.col(mul(oc, 0.85)).mat(0, 0.14, 0, 2); B.torus(0, 0.232 * u, 0.012 * u, 0.05 * u, 0.02 * u, { segs: 12, rot: [-0.25, 0, 0] });
      B.col(ac).mat(0.12, 0.5, 0, 0); B.box(0, 0.11 * u, front(0.11 * u) - 0.004 * u, 0.035 * u, 0.2 * u, 0.006 * u);
      for (i = 0; i < 2; i++) { B.bone(bi('fArm' + nm[i])); set(R.fore); B.loft([[-LF * 1.02, 0.045 * lt * u, 0.05 * lt * u, 0.012 * u], [-LF * 0.5, 0.034 * lt * u, 0.036 * lt * u, 0.004 * u], [0, 0.027 * lt * u, 0.027 * lt * u]], { segs: 9, capA: false }); }
    } else if (outfit === 'cloak') {
      B.bone(bi('chest')); B.col(oc).mat(0, 0.16, 0, 2);
      B.loft([[-0.56 * u, 0.17 * bw * u, 0.05 * u, 0.125 * bd * u], [-0.3 * u, 0.165 * bw * u, 0.055 * u, 0.115 * bd * u], [0, 0.14 * bw * u, 0.05 * u, 0.09 * bd * u], [0.17 * u, 0.115 * bw * u, 0.045 * u, 0.06 * bd * u], [0.225 * u, 0.07 * bw * u, 0.04 * u, 0.03 * bd * u]], { segs: 12 });
      B.ell(0, 0.205 * u, 0.006 * u, 0.142 * bw * u, 0.036 * u, 0.088 * bd * u, { segs: 12 });
      B.col(mul(oc, 0.8)).mat(0, 0.16, 0, 2); B.torus(0, 0.238 * u, 0.012 * u, 0.048 * u, 0.02 * u, { segs: 12, rot: [-0.3, 0, 0] });
      B.col(ac).mat(1.0, 0.8, 0, 0); B.ell(0, 0.215 * u, -0.062 * bd * u, 0.014 * u, 0.014 * u, 0.008 * u, { segs: 8 });
      B.col(ac).mat(0, 0.7, 0, 0); B.box(0, 0.185 * u, -0.07 * bd * u, 0.12 * bw * u, 0.006 * u, 0.006 * u);
      B.bone(bi('pelvis')); B.col([0.16, 0.13, 0.1]).mat(0, 0.3, 0, 0); B.torus(0, 0.045 * u, 0, 0.083 * bw * u, 0.011 * u, { sz: (0.064 * bd) / (0.083 * bw), segs: 16 });
      B.col(ac).mat(0, 0.7, 0, 0); B.rbox(0, 0.045 * u, -0.066 * bd * u, 0.028 * u, 0.026 * u, 0.01 * u, {});
      if (style !== 'grey') { B.col([0.2, 0.17, 0.13]).mat(0, 0.25, 0, 2); B.rbox(-0.08 * bw * u, 0.0, -0.03 * bd * u, 0.04 * u, 0.06 * u, 0.035 * u, {}); }
      B.col(R.torso.c).mat(0, 0.12, 0, 2); B.loft([[-0.2 * u, 0.1 * bw * u, 0.08 * bd * u], [-0.05 * u, 0.095 * bw * u, 0.072 * bd * u], [0.05 * u, 0.083 * bw * u, 0.063 * bd * u]], { segs: 12, capA: false, capB: false });
    } else if (outfit === 'armor') {
      var pl = { c: oc, g: 0.72, p: 3, e: 0 };
      B.bone(bi('chest')); set(pl);
      B.loft([[0.045 * u, 0.086 * bw * u, 0.07 * bd * u, -0.004 * u], [0.1 * u, 0.1 * bw * u, 0.08 * bd * u, -0.006 * u], [0.165 * u, 0.112 * bw * u, 0.084 * bd * u, -0.008 * u], [0.2 * u, 0.108 * bw * u, 0.07 * bd * u, -0.002 * u], [0.228 * u, 0.07 * bw * u, 0.052 * bd * u, 0.004 * u]], { segs: 12, sq: 0.7 });
      B.col(ac).mat(1.2, 0.6, 0, 0); B.box(-0.05 * bw * u, 0.105 * u, -0.086 * bd * u, 0.035 * u, 0.006 * u, 0.006 * u); B.box(0.05 * bw * u, 0.105 * u, -0.086 * bd * u, 0.035 * u, 0.006 * u, 0.006 * u);
      B.col(mul(oc, 0.7)).mat(0, 0.6, 0, 0); B.torus(0, 0.236 * u, 0.006 * u, 0.045 * u, 0.014 * u, { segs: 12 });
      B.bone(bi('pelvis')); set(pl); B.torus(0, 0.04 * u, 0, 0.086 * bw * u, 0.016 * u, { sz: (0.068 * bd) / (0.086 * bw), segs: 16 });
      B.rbox(0, -0.02 * u, -0.066 * bd * u, 0.07 * bw * u, 0.09 * u, 0.02 * u, { taper: 0.7 });
      var ltA = Math.min(lt, 1.15);
      for (i = 0; i < 2; i++) { side = S[i]; if (body.cyborg && i === 1) { } else {
          B.bone(bi('uArm' + nm[i])); set(pl); B.ell(side * 0.006 * u, 0.01 * u, 0, 0.05 * ltA * u, 0.046 * ltA * u, 0.054 * ltA * u, { segs: 10, a1: PI * 0.56, rot: [0, 0, -side * 0.3] });
          B.bone(bi('fArm' + nm[i])); set(pl); B.cap(0, -LF * 0.3, 0, 0, -LF * 0.85, 0, 0.0285 * lt * u, 0.022 * lt * u, { segs: 8 }); }
        if (body.human) { B.bone(bi('thigh' + nm[i])); set(pl); B.ell(side * 0.012 * u, -LT * 0.4, -0.008 * u, 0.05 * lt * u, LT * 0.33, 0.052 * lt * u, { segs: 8 }); }
        B.bone(bi('shin' + nm[i])); set(pl); B.loft([[-LS * 0.95, 0.03 * lt * u, 0.034 * lt * u], [-LS * 0.5, 0.04 * lt * u, 0.046 * lt * u, 0.002 * u], [-LS * 0.1, 0.04 * lt * u, 0.042 * lt * u, -0.004 * u], [0.03 * u, 0.03 * lt * u, 0.03 * lt * u, -0.012 * u]], { segs: 8, sq: 0.8 }); }
    } else if (outfit === 'jumpsuit-silver') {
      B.bone(bi('chest')); B.col(mul(oc, 0.82)).mat(0, 0.75, 0, 0); B.torus(0, 0.24 * u, 0.006 * u, 0.036 * u, 0.014 * u, { segs: 12 });
      B.col(ac).mat(0.55, 0.7, 0, 0); B.box(0, 0.12 * u, front(0.12 * u) - 0.004 * u, 0.008 * u, 0.2 * u, 0.004 * u);
      B.ell(-0.05 * bw * u, 0.17 * u, front(0.17 * u) + 0.003 * u, 0.014 * u, 0.014 * u, 0.006 * u, { segs: 8 });
      B.bone(bi('pelvis')); B.col(ac).mat(0.4, 0.7, 0, 0); B.torus(0, 0.045 * u, 0, 0.082 * bw * u, 0.008 * u, { sz: (0.063 * bd) / (0.082 * bw), segs: 16 });
      for (i = 0; i < 2; i++) { B.bone(bi('fArm' + nm[i])); B.col(ac).mat(0.4, 0.7, 0, 0); B.torus(0, -LF + 0.015 * u, 0, 0.02 * lt * u, 0.005 * u, { segs: 10, tube: 5 });
        B.bone(bi('shin' + nm[i])); B.torus(0, -LS * 0.7, 0.003 * u, 0.03 * lt * u, 0.005 * u, { segs: 10, tube: 5 }); }
    }
    if (feathers) { B.bone(bi('pelvis')); B.col(skin2).mat(0, 0.35, 0, 2); for (i = -1; i <= 1; i++) B.ell(i * 0.03 * u, -0.1 * u, 0.1 * u, 0.028 * u, 0.02 * u, 0.16 * u, { segs: 7, rot: [0.75, i * 0.25, 0] }); }
    if (has(body, 'wings-folded')) { B.bone(bi('chest')); B.col(skin2).mat(0, 0.3, 0, 2); for (i = 0; i < 2; i++) { B.ell(S[i] * 0.075 * bw * u, 0.03 * u, 0.085 * bd * u, 0.055 * u, 0.26 * u, 0.035 * u, { segs: 8, rot: [0.14, S[i] * 0.3, S[i] * 0.12] }); B.ell(S[i] * 0.1 * bw * u, 0.1 * u, 0.05 * bd * u, 0.04 * u, 0.13 * u, 0.05 * u, { segs: 8, rot: [0.1, S[i] * 0.5, S[i] * 0.1] }); } }

    // ---- hals och huvud
    B.bone(bi('neck'));
    var nr = (style === 'grey' ? 0.017 : mech ? 0.02 : 0.03 * (0.75 + 0.25 * bw)) * u * Math.max(0.6, Math.min(1.25, lt + (body.human ? 0.1 : 0)));
    if (mech) { set(jointM); B.cyl(0, -0.01 * u, 0, 0, (0.045 + neckX) * u, 0, nr, nr, { segs: 8 }); B.torus(0, 0.012 * u, 0, nr * 1.2, 0.006 * u, { segs: 10, tube: 5 }); }
    else { set(sk); B.cap(0, -0.012 * u, 0, 0, (0.035 + neckX) * u + 0.14 * hH, 0.03 * hH, nr * 1.08, nr * (style === 'reptile' ? 1.25 : 0.95), { segs: 9 }); }
    var H = bi('head'); B.bone(H);
    var meta = { jawRot: false, eyeTrack: true, lidMin: 0.03 };
    function eyeballs(irisEm) {
      for (var q = 0; q < 2; q++) { B.bone(bi('eye' + nm[q]));
        B.col([0.9, 0.89, 0.86]).mat(0.04, 0.85, 0, 8); B.ell(0, 0, 0, er, er, er, { segs: 12 });
        B.col(eyeC).mat(irisEm, 0.95, 0, 7); B.ell(0, 0, -er * 0.72, er * 0.52, er * 0.52, er * 0.34, { segs: 12 });
        B.col([0.01, 0.01, 0.012]).mat(0, 1, 0, 0);
        if (has(body, 'slit-pupil')) B.ell(0, 0, -er * 0.93, er * 0.11, er * 0.5, er * 0.16, { segs: 6 }); else B.ell(0, 0, -er * 0.93, er * 0.26, er * 0.26, er * 0.14, { segs: 8 });
        if (!holoB) { B.col([1, 1, 1]).mat(0.55, 1, 0, 0); B.ell(-er * 0.2, er * 0.22, -er * 1.0, er * 0.07, er * 0.07, er * 0.03, { segs: 5 }); } }
    }
    function almondEyes(scaleUp) {
      var a = er, b = er * 0.56, c = er * 0.34, compound = has(body, 'compound-eyes'), roll = style === 'grey' ? 0.36 : 0.16;
      for (var q = 0; q < 2; q++) { var sd = S[q]; B.bone(bi('eye' + nm[q]));
        B.col(eyeC).mat(compound ? 0.15 : 0, 1, 0, compound ? 5 : 0); B.ell(0, 0, 0, a, b, c, { segs: 12, rot: [0, -sd * 0.5, sd * roll] });
        B.bone(bi('lid')); set(sk); B.ell(sd * ex, 0, 0, a * 1.05, b * 1.08, c * 1.12, { segs: 10, rot: [0, -sd * 0.5, sd * roll] }); }
      B.bone(H); set({ c: mul(skin, 0.86), g: skinGloss, p: skinPat, e: lum });
      for (q = 0; q < 2; q++) { sd = S[q]; B.ell(sd * ex, ey + b * 0.62, ez + c * 0.5, a * 1.06, b * 0.8, c * 1.3, { segs: 10, rot: [0, -sd * 0.5, sd * roll] }); }
    }
    function mouthSlit(w, h, colr) { B.bone(bi('jaw')); B.col(holoB ? rgb(body.accent) : (colr || [0.3, 0.1, 0.09])).mat(holoB ? 1.0 : 0, 0.3, holoB ? 0.8 : 0, 0); B.ell(0, 0, 0, w, h, 0.014 * hH, { segs: 8 }); }

    if (style === 'human' || style === 'grey') {
      set(sk); B.loft(HS.rings, { segs: 14, apexB: hH });
      if (noEyes) { }
      else if (style === 'human' && !almond) {
        eyeballs(holoB ? 1.8 : body.android ? 1.3 : body.cyborg ? 0 : 0.06);
        B.bone(bi('lid')); set(sk); for (i = 0; i < 2; i++) B.ell(S[i] * ex, 0, 0, er * 1.09, er * 1.09, er * 1.09, { segs: 8 });
        B.bone(H); set({ c: mul(skin, 0.9), g: skinGloss, p: skinPat, e: lum });
        for (i = 0; i < 2; i++) B.ell(S[i] * ex, ey + er * 0.78, ez - er * 0.06, er * 1.32, er * 0.58, er * 1.02, { segs: 10, rot: [0, 0, -S[i] * 0.12] });   // övre ögonlock
        for (i = 0; i < 2; i++) B.ell(S[i] * ex, ey - er * 0.86, ez - er * 0.02, er * 1.22, er * 0.42, er * 1.0, { segs: 10, rot: [0, 0, S[i] * 0.1] });    // undre ögonlock
        if (!holoB) { B.col(mix(mul(hairC, 0.5), mul(skin, 0.45), 0.4)).mat(0, 0.3, 0, 0); for (i = 0; i < 2; i++) B.ell(S[i] * ex, ey + er * 0.22, ez - er * 0.84, er * 0.98, er * 0.065, er * 0.28, { segs: 8, rot: [0, 0, -S[i] * 0.12] }); set(sk); }   // fransar
        set({ c: mul(skin, 0.97), g: skinGloss, p: skinPat, e: lum }); for (i = 0; i < 2; i++) B.ell(S[i] * ex * 1.02, ey + er * 1.55, ez + er * 0.15, er * 1.7, er * 0.55, er * 0.9, { segs: 8 });   // ögonbrynsbåge
        var brC = holoB ? rgb(body.accent) : body.android ? mul(skin, 0.6) : mul(hairC, 0.8);
        for (i = 0; i < 2; i++) { B.bone(bi('brow' + nm[i])); B.col(brC).mat(holoB ? 0.9 : 0, 0.2, 0, holoB ? 0 : 6); B.cap(-er * 1.15, -S[i] * er * 0.12, 0, er * 1.15, S[i] * er * 0.12, 0, er * 0.2, er * 0.2, { segs: 5, flat: 0.6 }); }
      } else {
        almondEyes();
      }
      B.bone(H); set(sk);
      if (has(body, 'no-nose')) { B.col(mul(skin, 0.35)).mat(0, 0.2, 0, 0); for (i = 0; i < 2; i++) B.ell(S[i] * 0.022 * hH, 0.215 * hH, HS.front(0.215 * hH, 0.02 * hH) + 0.002 * hH, 0.008 * hH, 0.013 * hH, 0.006 * hH, { segs: 6 }); }
      else if (!beak) { var nk = has(body, 'small-nose') ? 0.6 : 1, ny0 = ey - 0.01 * hH, ny1 = 0.335 * hH;
        B.cap(0, ny0, HS.front(ny0, 0) + 0.012 * hH, 0, ny1, HS.front(ny1, 0) - 0.045 * hH * nk, 0.022 * hH * nk, 0.034 * hH * nk, { segs: 7 });
        B.ell(0, ny1 - 0.012 * hH, HS.front(ny1, 0) - 0.02 * hH * nk, 0.05 * hH * nk, 0.026 * hH, 0.036 * hH * nk, { segs: 7 });
        if (style === 'human') { var nwz = HS.front(ny1, 0.04 * hH) - 0.006 * hH * nk;
          for (i = 0; i < 2; i++) B.ell(S[i] * 0.04 * hH * nk, ny1 - 0.006 * hH, nwz, 0.022 * hH * nk, 0.024 * hH, 0.026 * hH * nk, { segs: 7 });
          B.col(mul(skin, 0.28)).mat(0, 0.1, 0, 0); for (i = 0; i < 2; i++) B.ell(S[i] * 0.02 * hH * nk, ny1 - 0.033 * hH, HS.front(ny1, 0) - 0.006 * hH * nk, 0.011 * hH * nk, 0.006 * hH, 0.014 * hH * nk, { segs: 6, rot: [0.3, 0, S[i] * 0.4] });
          set(sk); } }
      else { var bkC = mix(rgb(body.accent), [0.2, 0.18, 0.15], 0.55), bz = HS.front(0.36 * hH, 0) + 0.08 * hH;
        B.col(bkC).mat(0, 0.65, 0, 0); B.loft([[0, 0.11 * hH, 0.075 * hH, 0], [0.16 * hH, 0.085 * hH, 0.055 * hH, -0.012 * hH], [0.36 * hH, 0.04 * hH, 0.025 * hH, -0.04 * hH]], { segs: 8, m: TR(0, 0.37 * hH, bz, -PI / 2, 0, 0), apexB: 0.46 * hH });
        B.bone(bi('jaw')); B.col(mul(bkC, 0.8)).mat(0, 0.65, 0, 0); B.loft([[0, 0.095 * hH, 0.035 * hH, 0], [0.16 * hH, 0.07 * hH, 0.028 * hH, 0], [0.32 * hH, 0.03 * hH, 0.014 * hH, 0.006 * hH]], { segs: 8, m: TR(0, -0.005 * hH, 0.06 * hH, -PI / 2, 0, 0), apexB: 0.38 * hH });
        B.bone(H); meta.jawRot = true; }
      if (beak) { }
      else if (has(body, 'slit-mouth') || style === 'grey' || !body.human && !body.android) mouthSlit(0.055 * hH, 0.0055 * hH, mul(skin, 0.3));
      else { mouthSlit(0.085 * hH, 0.011 * hH, mix(mul(skin, 0.55), [0.45, 0.1, 0.1], 0.5));
        var lipC = mix(skin, [0.72, 0.32, 0.3], fem ? 0.42 : 0.22);
        B.bone(H); set({ c: lipC, g: 0.5, p: 0, e: lum }); B.ell(0, my - 0.021 * hH, mz + 0.006 * hH, 0.066 * hH, 0.017 * hH, 0.02 * hH, { segs: 9 });
        B.ell(0, my + 0.016 * hH, mz + 0.005 * hH, 0.07 * hH, 0.012 * hH, 0.017 * hH, { segs: 9, rot: [0.25, 0, 0] });
        set(sk); B.ell(0, my - 0.105 * hH, HS.front(my - 0.105 * hH, 0) + 0.02 * hH, fem ? 0.05 * hH : 0.068 * hH, 0.04 * hH, 0.026 * hH, { segs: 8 }); }
      if (style === 'human' && (body.human || body.android || has(body, 'long-hair'))) { B.bone(H); set(sk); for (i = 0; i < 2; i++) B.ell(S[i] * HS.width(0.46 * hH) * 0.99, 0.46 * hH, 0.035 * hH, 0.022 * hH, 0.075 * hH, 0.045 * hH, { segs: 7, rot: [0, 0, -S[i] * 0.15] }); }
      // hår
      B.bone(H); B.col(hairC).mat(lum * 1.2, 0.38, 0, 6);
      var cy = 0.56 * hH, czh = 0.045 * hd, crx = hw * 1.11, cry = 0.485 * hH, crz = hd * 1.15;
      if (has(body, 'thin-hair')) { crx *= 0.975; crz *= 0.975; }
      if (hairStyle === 'crop') B.ell(0, cy, czh, crx * 0.985, cry * 0.985, crz * 0.985, { segs: 14, rings: 7, a1: 1.62, rot: [0.72, 0, 0] });
      if (hairStyle === 'short' || hairStyle === 'bun' || hairStyle === 'tail' || hairStyle === 'long') B.ell(0, cy, czh, crx, cry, crz, { segs: 14, rings: 7, a1: 1.78, rot: [0.66, 0, 0] });
      if (hairStyle === 'short') { B.ell(0, 0.5 * hH, 0.3 * hd, hw * 1.04, 0.36 * hH, hd * 0.82, { segs: 10 });
        B.ell(0, 0.86 * hH, -0.38 * hd, hw * 0.72, 0.1 * hH, hd * 0.36, { segs: 10, rot: [-0.35, 0, 0] });
        for (i = 0; i < 2; i++) B.ell(S[i] * hw * 0.55, 0.88 * hH, -0.05 * hd, hw * 0.5, 0.12 * hH, hd * 0.7, { segs: 9, rot: [0, 0, S[i] * 0.25] }); }
      if (hairStyle === 'crop') { B.ell(0, 0.83 * hH, -0.3 * hd, hw * 0.75, 0.08 * hH, hd * 0.4, { segs: 10, rot: [-0.3, 0, 0] }); }
      if (hairStyle === 'long') { B.ell(0, 0.3 * hH, 0.42 * hd, hw * 1.1, 0.62 * hH, hd * 0.78, { segs: 12 }); B.ell(0, -0.12 * hH, 0.5 * hd, hw * 1.02, 0.42 * hH, hd * 0.5, { segs: 10 });
        B.ell(0, 0.9 * hH, -0.12 * hd, hw * 0.95, 0.12 * hH, hd * 0.85, { segs: 12 }); for (i = 0; i < 2; i++) B.ell(S[i] * hw * 0.62, -0.25 * hH, 0.25 * hd, hw * 0.4, 0.35 * hH, hd * 0.4, { segs: 8, rot: [0.2, 0, S[i] * 0.2] });
        for (i = 0; i < 2; i++) B.ell(S[i] * hw * 0.98, 0.22 * hH, -0.05 * hd, hw * 0.24, 0.5 * hH, hd * 0.4, { segs: 8 }); }
      if (hairStyle === 'bun') { B.ell(0, 0.5 * hH, 0.3 * hd, hw * 1.04, 0.36 * hH, hd * 0.82, { segs: 10 }); B.ell(0, 0.86 * hH, 0.8 * hd, 0.16 * hH, 0.15 * hH, 0.16 * hH, { segs: 8 }); }
      if (hairStyle === 'tail') { B.ell(0, 0.5 * hH, 0.3 * hd, hw * 1.04, 0.36 * hH, hd * 0.82, { segs: 10 }); B.cap(0, 0.72 * hH, hd * 1.0, 0, 0.05 * hH, hd * 1.5, 0.075 * hH, 0.03 * hH, { segs: 7 }); }
      if (hairStyle === 'crest') { B.ell(0, 0.62 * hH, 0.1 * hd, 0.06 * hH, 0.47 * hH, hd * 1.02, { segs: 10 }); B.col(mul(hairC, 0.6)).mat(0, 0.2, 0, 2); B.ell(0, cy, czh, crx * 0.94, cry * 0.97, crz * 0.92, { segs: 12, a1: 1.7, rot: [0.62, 0, 0] }); }
      if (hairStyle === 'wisp') { B.ell(0, cy, czh, crx * 0.95, cry * 0.985, crz * 0.93, { segs: 12, a1: 1.35, rot: [0.75, 0, 0] }); }
      if (beard) { B.col(mul(hairC, 0.9)).mat(0, 0.3, 0, 6); B.ell(0, 0.13 * hH, -0.17 * hd, hw * 0.76, 0.15 * hH, hd * 0.74, { segs: 10 }); }
      if (body.android || has(body, 'seams')) {
        B.col([0.12, 0.14, 0.17]).mat(0, 0.6, 0, 0); B.torus(0, 0.7 * hH, 0.04 * hd, hw * 0.985, 0.006 * hH, { sz: hd * 1.03 / hw, segs: 16, tube: 4, rot: [0.25, 0, 0] });
        B.col(ac).mat(1.4, 0.6, 0.6, 0); for (i = 0; i < 2; i++) B.ell(S[i] * HS.width(0.46 * hH) * 1.0, 0.46 * hH, 0.035 * hH, 0.012 * hH, 0.04 * hH, 0.04 * hH, { segs: 8 });
        B.col(mul(skin, 0.8)).mat(0, 0.5, 0, 0); B.ell(0, cy, czh, crx * 0.93, cry * 0.97, crz * 0.915, { segs: 12, a1: 1.5, rot: [0.7, 0, 0] });
      }
      if (body.cyborg) {
        B.bone(H); B.col([0.2, 0.21, 0.24]).mat(0, 0.8, 0, 3);
        B.ell(ex, ey + er * 0.2, ez - er * 0.1, er * 2.1, er * 1.9, er * 1.5, { segs: 10 });
        B.ell(hw * 0.72, 0.22 * hH, -0.25 * hd, hw * 0.36, 0.2 * hH, hd * 0.6, { segs: 8 });
        B.ell(hw * 0.6, 0.62 * hH, 0.3 * hd, hw * 0.5, 0.3 * hH, hd * 0.7, { segs: 8 });
        B.bone(bi('eyeR')); B.col([0.05, 0.05, 0.06]).mat(0, 1, 0, 0); B.cyl(0, 0, -er * 0.6, 0, 0, -er * 1.7, er * 1.15, er * 1.0, { segs: 10 });
        B.col(eyeC).mat(2.4, 0.9, 0.3, 0); B.ell(0, 0, -er * 1.7, er * 0.7, er * 0.7, er * 0.3, { segs: 8 });
      }
    } else if (style === 'reptile') {
      set(sk); B.loft(HS.rings, { segs: 12, apexB: 0.92 * hH, apexA: 0.1 * hH });
      // nos (överkäke) och underkäke
      B.loft([[0, 0.27 * hH, 0.17 * hH, 0], [0.22 * hH, 0.22 * hH, 0.14 * hH, -0.015 * hH], [0.42 * hH, 0.17 * hH, 0.1 * hH, -0.035 * hH], [0.54 * hH, 0.11 * hH, 0.06 * hH, -0.05 * hH]], { segs: 10, sq: 0.8, m: TR(0, 0.46 * hH, -0.22 * hH, -PI / 2, 0, 0) });
      B.col(mul(skin, 0.3)).mat(0, 0.3, 0, 0); for (i = 0; i < 2; i++) B.ell(S[i] * 0.05 * hH, 0.47 * hH, -0.79 * hH, 0.014 * hH, 0.012 * hH, 0.02 * hH, { segs: 6 });
      B.bone(bi('jaw')); set({ c: mix(skin, skin2, 0.55), g: skinGloss, p: 1, e: 0 });
      B.loft([[0, 0.23 * hH, 0.07 * hH, 0], [0.3 * hH, 0.19 * hH, 0.06 * hH, 0], [0.52 * hH, 0.13 * hH, 0.045 * hH, 0.004 * hH], [0.62 * hH, 0.07 * hH, 0.03 * hH, 0.008 * hH]], { segs: 10, sq: 0.8, m: TR(0, -0.01 * hH, 0.04 * hH, -PI / 2, 0, 0) });
      B.col([0.5, 0.12, 0.12]).mat(0, 0.4, 0, 0); B.ell(0, 0.035 * hH, -0.28 * hH, 0.14 * hH, 0.02 * hH, 0.26 * hH, { segs: 8 });
      B.col([0.93, 0.9, 0.8]).mat(0, 0.6, 0, 0); for (i = 0; i < 2; i++) for (var tt = 0; tt < 4; tt++) B.cyl(S[i] * (0.16 - tt * 0.022) * hH, 0.03 * hH, -(0.2 + tt * 0.1) * hH, S[i] * (0.16 - tt * 0.022) * hH, 0.085 * hH, -(0.2 + tt * 0.1) * hH, 0.014 * hH, 0, { segs: 4 });
      meta.jawRot = true;
      eyeballs(0.55);
      B.bone(bi('lid')); set(sk); for (i = 0; i < 2; i++) B.ell(S[i] * ex, 0, 0, er * 1.1, er * 1.1, er * 1.1, { segs: 8 });
      B.bone(H); set({ c: mul(skin, 0.8), g: skinGloss, p: 1, e: 0 });
      for (i = 0; i < 2; i++) B.ell(S[i] * (ex - 0.01 * hH), ey + er * 0.95, ez - 0.01 * hH, er * 1.3, er * 0.7, er * 2.3, { segs: 8, rot: [0.35, -S[i] * 0.5, -S[i] * 0.2] });
      if (has(body, 'crest')) { B.col(skin2).mat(0, 0.45, 0, 1); for (var cr = 0; cr < 6; cr++) { var ca = -0.5 + cr * 0.42, cyy = 0.5 * hH + Math.cos(ca) * 0.4 * hH, czz = 0.03 * hH + Math.sin(ca) * 0.44 * hH, ch = (0.2 - Math.abs(cr - 1.5) * 0.03) * hH;
          B.cyl(0, cyy, czz, 0, cyy + Math.cos(ca - 0.5) * ch, czz + Math.sin(ca + 0.3) * ch, 0.045 * hH, 0, { segs: 5 }); } }
    } else if (style === 'dome') {
      set(paint); B.cyl(0, 0.08 * hH, 0, 0, 0.5 * hH, 0, 0.36 * hH, 0.38 * hH, { segs: 12 });
      B.ell(0, 0.5 * hH, 0, 0.38 * hH, 0.42 * hH, 0.38 * hH, { segs: 12, a1: PI / 2 });
      set(strut); B.torus(0, 0.5 * hH, 0, 0.385 * hH, 0.02 * hH, { segs: 14, tube: 5 }); B.cyl(0, 0, 0, 0, 0.1 * hH, 0, 0.26 * hH, 0.33 * hH, { segs: 10 });
      B.col([0.07, 0.07, 0.08]).mat(0, 0.9, 0, 0); B.cyl(0, ey, -0.3 * hH, 0, ey, -0.44 * hH, 0.19 * hH, 0.17 * hH, { segs: 12 });
      B.bone(bi('eyeL')); B.col(eyeC).mat(1.9, 0.9, 0.25, 0); B.ell(0, 0, -0.07 * hH, er, er, er * 0.45, { segs: 10 });
      B.col([0.02, 0.02, 0.02]).mat(0, 1, 0, 0); B.ell(0, 0, -0.105 * hH, er * 0.4, er * 0.4, er * 0.25, { segs: 8 });
      B.bone(H); B.col(ac).mat(1.5, 0.5, 1, 0); for (i = -1; i <= 1; i++) B.box(i * 0.07 * hH, my, -0.365 * hH, 0.045 * hH, 0.05 * hH, 0.02 * hH);
      set(jointM); for (i = 0; i < 2; i++) B.cyl(S[i] * 0.36 * hH, 0.3 * hH, 0, S[i] * 0.43 * hH, 0.3 * hH, 0, 0.08 * hH, 0.07 * hH, { segs: 8 });
      meta.lidMin = 0; meta.noLid = true;
    } else if (style === 'visor') {
      set(paint);
      B.loft([[0.0, 0.2 * hH, 0.24 * hH, 0], [0.18 * hH, 0.31 * hH, 0.36 * hH, -0.02 * hH], [0.5 * hH, 0.34 * hH, 0.4 * hH, 0], [0.8 * hH, 0.3 * hH, 0.37 * hH, 0.04 * hH], [0.97 * hH, 0.17 * hH, 0.22 * hH, 0.06 * hH]], { segs: 10, sq: 0.6, hard: false });
      set(strut); B.ell(0, 0.55 * hH, 0.06 * hH, 0.07 * hH, 0.5 * hH, 0.42 * hH, { segs: 8 });
      B.col([0.05, 0.05, 0.06]).mat(0, 0.95, 0, 0); B.ell(0, ey, -0.13 * hH, 0.32 * hH, 0.1 * hH, 0.3 * hH, { segs: 12 });
      B.col(eyeC).mat(2.3, 0.8, 0.35, 0); B.ell(0, ey, -0.145 * hH, 0.29 * hH, 0.032 * hH, 0.3 * hH, { segs: 12 });
      set(strut); B.loft([[0, 0.2 * hH, 0.14 * hH], [0.14 * hH, 0.16 * hH, 0.1 * hH], [0.2 * hH, 0.1 * hH, 0.06 * hH]], { segs: 8, sq: 0.6, m: TR(0, 0.2 * hH, -0.24 * hH, -PI / 2 + 0.25, 0, 0) });
      B.col(ac).mat(1.2, 0.5, 1, 0); for (i = -1; i <= 1; i += 2) B.box(i * 0.05 * hH, 0.19 * hH, -0.435 * hH, 0.012 * hH, 0.05 * hH, 0.02 * hH);
      meta.noLid = true; meta.eyeTrack = false;
    } else {   // round
      set(paint); B.ell(0, 0.5 * hH, 0, 0.47 * hH, 0.46 * hH, 0.47 * hH, { segs: 16, rings: 9 });
      B.col([0.05, 0.055, 0.07]).mat(0, 0.95, 0, 0); B.ell(0, 0.47 * hH, -0.2 * hH, 0.37 * hH, 0.27 * hH, 0.3 * hH, { segs: 14 });
      for (i = 0; i < 2; i++) { B.bone(bi('eye' + nm[i])); B.col(eyeC).mat(2.0, 0.8, 0.2, 0); B.ell(0, 0, -0.012 * hH, er, er * 1.15, er * 0.3, { segs: 10 }); }
      B.bone(bi('lid')); B.col([0.05, 0.055, 0.07]).mat(0, 0.95, 0, 0); for (i = 0; i < 2; i++) B.ell(S[i] * ex, 0, -0.018 * hH, er * 1.1, er * 1.25, er * 0.34, { segs: 8 });
      B.bone(bi('jaw')); B.col(eyeC).mat(1.6, 0.8, 0.8, 0); B.ell(0, 0, 0, 0.07 * hH, 0.014 * hH, 0.02 * hH, { segs: 8 });
      B.bone(H); set(jointM); for (i = 0; i < 2; i++) { B.cyl(S[i] * 0.44 * hH, 0.5 * hH, 0, S[i] * 0.53 * hH, 0.5 * hH, 0, 0.11 * hH, 0.09 * hH, { segs: 10 }); }
      B.col(ac).mat(1.2, 0.6, 0, 0); for (i = 0; i < 2; i++) B.ell(S[i] * 0.535 * hH, 0.5 * hH, 0, 0.012 * hH, 0.05 * hH, 0.05 * hH, { segs: 8 });
    }
    // ---- drag som gäller alla huvuden
    B.bone(H);
    var topY = HS.top;
    if (has(body, 'antenna-mast')) { set(jointM); var ax0 = 0.2 * hH, ay0 = topY * (style === 'dome' ? 0.86 : 0.9); B.cyl(ax0, ay0, 0.05 * hH, ax0 + 0.02 * hH, ay0 + 0.55 * hH, 0.07 * hH, 0.014 * hH, 0.008 * hH, { segs: 5 }); B.col(ac).mat(2.2, 0.5, 0.4, 0); B.ell(ax0 + 0.02 * hH, ay0 + 0.57 * hH, 0.07 * hH, 0.028 * hH, 0.028 * hH, 0.028 * hH, { segs: 6 }); }
    if (has(body, 'antennae')) { B.col(skin2).mat(0, 0.4, 0, 0); for (i = 0; i < 2; i++) { B.cap(S[i] * 0.1 * hH, topY * 0.92, -0.1 * hH, S[i] * 0.22 * hH, topY + 0.35 * hH, -0.22 * hH, 0.012 * hH, 0.007 * hH, { segs: 5 }); B.ell(S[i] * 0.22 * hH, topY + 0.36 * hH, -0.22 * hH, 0.022 * hH, 0.022 * hH, 0.022 * hH, { segs: 6 }); } }
    if (has(body, 'crest') && style !== 'reptile' && hairStyle !== 'crest') { B.col(skin2).mat(0, 0.4, 0, skinPat); B.ell(0, 0.66 * hH, 0.12 * hd, 0.035 * hH, 0.48 * hH, hd * 1.0, { segs: 10 }); }
    if (has(body, 'visor') && !body.cyborg && (style === 'human' || style === 'grey')) { B.col([0.05, 0.06, 0.08]).mat(0, 0.95, 0, 0); B.ell(0, ey, HS.front(ey, 0) + 0.3 * hd, HS.width(ey) * 1.04, 0.1 * hH, hd * 0.42, { segs: 12 }); B.col(ac).mat(1.6, 0.8, 0.3, 0); B.ell(0, ey, HS.front(ey, 0) + 0.29 * hd, HS.width(ey) * 1.03, 0.014 * hH, hd * 0.42, { segs: 12 }); }
    if (has(body, 'mandibles') && style !== 'reptile') { B.bone(bi('jaw')); B.col(skin2).mat(0, 0.6, 0, 0); for (i = 0; i < 2; i++) B.cap(S[i] * 0.07 * hH, 0, 0, S[i] * 0.03 * hH, -0.1 * hH, -0.07 * hH, 0.02 * hH, 0.006 * hH, { segs: 5 }); }
    if (has(body, 'tentacles')) { B.bone(bi('jaw')); set(sk); for (i = 0; i < 4; i++) { var txx = (i - 1.5) * 0.05 * hH; B.cap(txx, -0.02 * hH, 0, txx * 1.3, -0.4 * hH - (i % 2) * 0.1 * hH, -0.03 * hH, 0.03 * hH, 0.008 * hH, { segs: 6 }); } }

    var stub = !fem && body.human && !body.android && !beard && !holoB && rnd() < 0.55 ? 2 : 0;
    var faceU = (style === 'human' || style === 'grey') && !mech ? { ex: ex, ey: ey, ez: ez, hH: hH, my: my, mz: mz, head: H, flags: (fem ? 1 : 0) + stub, neck: bi('neck'), neckTop: (0.035 + neckX) * u + 0.14 * hH, er: er } : null;
    return { face: faceU, u: u, hH: hH, height: body.heightM, headY: (TOP + neckX) * u + hH * 0.52, headR: Math.max(hw, hd, hH * 0.5), jawRot: meta.jawRot, eyeTrack: meta.eyeTrack, noLid: !!meta.noLid,
      mech: mech, treads: treads, robe: outfit === 'robe' || outfit === 'labcoat' || outfit === 'cloak', legLen: 0.52 * u, hasBrow: hasBrow, almond: almond, radius: Math.max(0.22, 0.14 * bw * u), style: style,
      focusY: (TOP + neckX) * u + hH * 0.3, focusR: mech ? hH * 1.45 + 0.05 * u : hH * 1.02 + 0.035 * u, hover: has(body, 'hover') };
  }

  // ------------------------------------------------------------------ insektoid (Mantis)
  function buildInsectoid(body, rnd, B, rig) {
    var s = body.heightM / 2.35, lt = clamp(0.55 + body.limbThickness, 0.7, 1.5), skin = rgb(body.skin), skin2 = rgb(body.skin2, mul(skin, 0.6)), eyeC = rgb(body.eyeColor, 0xb3261c), ac = rgb(body.accent), oc = rgb(body.outfitColor, 0x3a1f4d);
    var sk = function (k) { B.col(k ? mul(skin, k) : skin).mat(0, 0.5, 0, 4); }, sk2 = function () { B.col(skin2).mat(0, 0.6, 0, 4); };
    var S = [-1, 1], nm = ['L', 'R'], i, sd, es = clamp(body.eyeSize / 2.4, 0.6, 1.4);
    rig.add('body', null, 0, 1.03 * s, 0.1 * s);
    rig.add('abdomen', 'body', 0, 0.0, 0.1 * s, -0.22, 0, 0);
    rig.add('pro', 'body', 0, 0.06 * s, -0.08 * s, -0.3, 0, 0);
    rig.add('head', 'pro', 0, 0.86 * s, -0.02 * s, 0.38, 0, 0);
    rig.add('jaw', 'head', 0, -0.2 * s * body.headScale, -0.06 * s);
    rig.add('antL', 'head', -0.05 * s, 0.07 * s, -0.04 * s, 0.5, 0, 0.35); rig.add('antR', 'head', 0.05 * s, 0.07 * s, -0.04 * s, 0.5, 0, -0.35);
    var LC = 0.36 * s, LFm = 0.44 * s, LTb = 0.4 * s;
    for (i = 0; i < 2; i++) { sd = S[i];
      rig.add('uArm' + nm[i], 'pro', sd * 0.085 * s, 0.6 * s, -0.035 * s, 1.35, 0, sd * 0.12);
      rig.add('fArm' + nm[i], 'uArm' + nm[i], 0, -LC, 0, 1.45, 0, 0);
      rig.add('hand' + nm[i], 'fArm' + nm[i], 0, -LFm, 0, -2.55, 0, 0);
    }
    // 4 gångben: lår ut/upp, skenben ner
    var legs = [['legA', -0.03, 0.55], ['legB', 0.13, -0.75]], Lf = 0.42 * s, kneeA = 2.3, footA = -0.1;
    var rise = -Math.cos(kneeA) * Lf, hubY = 1.03 * s, Lt2 = (hubY - 0.02 * s + rise) / Math.cos(footA);
    for (var l = 0; l < 2; l++) for (i = 0; i < 2; i++) { sd = S[i];
      rig.add(legs[l][0] + nm[i], 'body', sd * 0.08 * s, -0.02 * s, legs[l][1] * s, 0, sd * legs[l][2], sd * kneeA);
      rig.add(legs[l][0] + 'b' + nm[i], legs[l][0] + nm[i], 0, -Lf, 0, 0, 0, sd * (footA - kneeA));
    }
    var bi = function (n) { return rig.map[n].userData.i; };
    // mellankropp
    B.bone(bi('body')); sk();
    B.ell(0, 0, 0.03 * s, 0.13 * s, 0.12 * s, 0.2 * s, { segs: 10 });
    // bakkropp: lång droppe bakåt
    B.bone(bi('abdomen')); sk();
    B.loft([[0, 0.09 * s, 0.085 * s], [0.2 * s, 0.15 * s, 0.13 * s, 0.01 * s], [0.5 * s, 0.17 * s, 0.14 * s, 0.02 * s], [0.8 * s, 0.12 * s, 0.1 * s, 0.01 * s], [1.02 * s, 0.045 * s, 0.04 * s, -0.01 * s]], { segs: 10, m: TR(0, 0, 0, PI / 2, 0, 0), apexB: 1.1 * s });
    sk2(); for (i = 1; i <= 5; i++) B.torus(0, 0.004 * s * i, 0.16 * s * i, (0.16 - Math.abs(i - 2.6) * 0.022) * s, 0.011 * s, { rot: [PI / 2, 0, 0], sz: 0.84, segs: 12, tube: 4 });
    // vingsköldar längs ryggen
    B.col(mul(skin, 0.7)).mat(0, 0.65, 0, 4); for (i = 0; i < 2; i++) B.ell(S[i] * 0.06 * s, 0.125 * s, 0.52 * s, 0.085 * s, 0.022 * s, 0.5 * s, { segs: 8, rot: [0.03, S[i] * 0.05, S[i] * 0.4] });
    // framkropp (lång "hals")
    B.bone(bi('pro')); sk();
    B.loft([[-0.05 * s, 0.1 * s, 0.1 * s], [0.15 * s, 0.075 * s, 0.075 * s], [0.5 * s, 0.07 * s, 0.065 * s], [0.62 * s, 0.1 * s, 0.075 * s], [0.74 * s, 0.07 * s, 0.06 * s], [0.84 * s, 0.035 * s, 0.035 * s]], { segs: 10 });
    sk2(); B.ell(0, 0.6 * s, 0.03 * s, 0.11 * s, 0.1 * s, 0.06 * s, { segs: 8 });
    if (body.outfit === 'cloak' || body.outfit === 'robe') {
      B.col(oc).mat(0, 0.16, 0, 2);
      B.loft([[-0.5 * s, 0.26 * s, 0.07 * s, 0.26 * s], [-0.2 * s, 0.23 * s, 0.07 * s, 0.2 * s], [0.3 * s, 0.17 * s, 0.06 * s, 0.1 * s], [0.6 * s, 0.14 * s, 0.07 * s, 0.05 * s], [0.72 * s, 0.07 * s, 0.05 * s, 0.03 * s]], { segs: 10 });
      B.ell(0, 0.63 * s, 0.01 * s, 0.17 * s, 0.06 * s, 0.11 * s, { segs: 10 });
      B.col(mul(oc, 0.75)).mat(0, 0.16, 0, 2); B.torus(0, 0.72 * s, 0.0, 0.065 * s, 0.028 * s, { segs: 10 });
      B.col(ac).mat(1.1, 0.8, 0.5, 0); B.ell(0, 0.66 * s, -0.1 * s, 0.022 * s, 0.022 * s, 0.012 * s, { segs: 8 });
      B.col(ac).mat(0, 0.7, 0, 0); B.torus(0, 0.63 * s, 0.01 * s, 0.168 * s, 0.006 * s, { sz: 0.65, segs: 14, tube: 4 });
    }
    // huvud: trekantigt, ögon i de övre hörnen
    var hk = s * body.headScale;
    B.bone(bi('head')); sk(1.05);
    B.loft([[-0.25 * hk, 0.02 * hk, 0.025 * hk, -0.07 * hk], [-0.17 * hk, 0.055 * hk, 0.05 * hk, -0.055 * hk], [-0.06 * hk, 0.12 * hk, 0.075 * hk, -0.02 * hk], [0.03 * hk, 0.165 * hk, 0.085 * hk, 0], [0.09 * hk, 0.13 * hk, 0.07 * hk, 0.01 * hk]], { segs: 10, sq: 0.85, apexB: 0.11 * hk });
    B.col(eyeC).mat(0.22, 1, 0, 5);
    for (i = 0; i < 2; i++) B.ell(S[i] * 0.145 * hk, 0.035 * hk, -0.035 * hk, 0.075 * hk * es, 0.115 * hk * es, 0.075 * hk * es, { segs: 12, rot: [0.15, -S[i] * 0.5, S[i] * 0.55] });
    B.col([0.05, 0.02, 0.02]).mat(0, 1, 0, 0); for (i = 0; i < 2; i++) B.ell(S[i] * 0.125 * hk, 0.03 * hk, -0.103 * hk * (0.6 + 0.4 * es), 0.016 * hk, 0.022 * hk, 0.01 * hk, { segs: 6 });   // skenpupill
    B.col([0.04, 0.03, 0.02]).mat(0, 1, 0, 0); for (i = -1; i <= 1; i++) B.ell(i * 0.028 * hk, 0.07 * hk, -0.075 * hk, 0.01 * hk, 0.01 * hk, 0.008 * hk, { segs: 5 });         // punktögon
    B.bone(bi('jaw')); sk2();
    for (i = 0; i < 2; i++) B.cap(S[i] * 0.04 * hk, 0.02 * hk, 0, S[i] * 0.012 * hk, -0.085 * hk, -0.02 * hk, 0.018 * hk, 0.005 * hk, { segs: 5 });
    B.col(mul(skin, 0.6)).mat(0, 0.5, 0, 4); for (i = 0; i < 2; i++) B.cap(S[i] * 0.02 * hk, 0.0, -0.02 * hk, S[i] * 0.03 * hk, -0.06 * hk, -0.06 * hk, 0.008 * hk, 0.004 * hk, { segs: 4 });
    for (i = 0; i < 2; i++) { B.bone(bi('ant' + nm[i])); sk2(); B.cap(0, 0, 0, 0, 0.3 * s, 0, 0.009 * s, 0.006 * s, { segs: 5 }); B.cap(0, 0.3 * s, 0, 0, 0.55 * s, 0.1 * s, 0.006 * s, 0.003 * s, { segs: 5 }); }
    // fångstarmar
    for (i = 0; i < 2; i++) { sd = S[i];
      B.bone(bi('uArm' + nm[i])); sk2(); B.ell(0, 0, 0, 0.04 * s, 0.04 * s, 0.04 * s, { segs: 8 }); sk(); B.cap(0, 0, 0, 0, -LC, 0, 0.03 * lt * s, 0.026 * lt * s, { segs: 7 });
      B.bone(bi('fArm' + nm[i])); sk2(); B.ell(0, 0, 0, 0.034 * s, 0.034 * s, 0.034 * s, { segs: 7 });
      sk(1.08); B.loft([[-LFm, 0.022 * lt * s, 0.03 * lt * s], [-LFm * 0.7, 0.03 * lt * s, 0.05 * lt * s, 0.01 * s], [-LFm * 0.3, 0.034 * lt * s, 0.06 * lt * s, 0.012 * s], [0, 0.026 * lt * s, 0.035 * lt * s]], { segs: 8 });
      B.col(mul(skin2, 0.6)).mat(0, 0.7, 0, 0); for (var sp = 0; sp < 5; sp++) B.cyl(0, -LFm * (0.2 + sp * 0.15), 0.05 * lt * s, 0, -LFm * (0.23 + sp * 0.15), 0.1 * lt * s, 0.009 * s, 0, { segs: 4 });
      B.bone(bi('hand' + nm[i])); sk2(); B.ell(0, 0, 0, 0.026 * s, 0.026 * s, 0.026 * s, { segs: 6 });
      sk(0.9); B.loft([[-LTb, 0.006 * s, 0.008 * s, 0.02 * s], [-LTb * 0.6, 0.014 * lt * s, 0.028 * lt * s], [0, 0.018 * lt * s, 0.026 * lt * s]], { segs: 6, apexA: -LTb - 0.06 * s });
      B.col(mul(skin2, 0.6)).mat(0, 0.7, 0, 0); for (sp = 0; sp < 5; sp++) B.cyl(0, -LTb * (0.15 + sp * 0.15), 0.02 * lt * s, 0, -LTb * (0.19 + sp * 0.15), 0.06 * lt * s, 0.007 * s, 0, { segs: 4 });
    }
    // gångben
    for (l = 0; l < 2; l++) for (i = 0; i < 2; i++) {
      B.bone(bi(legs[l][0] + nm[i])); sk2(); B.ell(0, 0, 0, 0.04 * s, 0.04 * s, 0.04 * s, { segs: 7 }); sk(); B.cap(0, 0, 0, 0, -Lf, 0, 0.03 * lt * s, 0.02 * lt * s, { segs: 7, bulge: 1.15 });
      B.bone(bi(legs[l][0] + 'b' + nm[i])); sk2(); B.ell(0, 0, 0, 0.028 * s, 0.028 * s, 0.028 * s, { segs: 6 });
      sk(0.85); B.cap(0, 0, 0, 0, -Lt2 + 0.03 * s, 0, 0.019 * lt * s, 0.011 * lt * s, { segs: 6 });
      sk2(); B.cap(0, -Lt2 + 0.03 * s, 0, 0, -Lt2 + 0.012 * s, -0.07 * s, 0.012 * s, 0.006 * s, { segs: 5 });
    }
    var headY = 1.03 * s + 0.06 * s + 0.86 * s * Math.cos(0.3), headZ = 0.1 * s - 0.08 * s - 0.86 * s * Math.sin(0.3);
    return { plan: 'insectoid', s: s, height: body.heightM, headY: headY - 0.04 * s, headR: 0.2 * hk, radius: 0.45 * s, focus: [0, headY - 0.07 * s, headZ - 0.03 * s], focusR: 0.4 * hk + 0.12 * s, jawRot: false };
  }

  // ------------------------------------------------------------------ fyrbent (upplyft djur)
  function buildQuadruped(body, rnd, B, rig) {
    var h = body.heightM, lt = body.limbThickness, fur = rgb(body.skin), fur2 = rgb(body.skin2, mul(fur, 1.4)), eyeC = rgb(body.eyeColor, 0xf0b429), ac = rgb(body.accent, 0x3fd0ff), oc = rgb(body.outfitColor, 0x2f3640);
    var S = [-1, 1], nm = ['L', 'R'], i, sd, hk = h * body.headScale;
    var F = function (k) { B.col(k ? mul(fur, k) : fur).mat(0, 0.18, 0, 2); }, F2 = function () { B.col(fur2).mat(0, 0.18, 0, 2); };
    rig.add('body', null, 0, 0.6 * h, 0);
    rig.add('neck', 'body', 0, 0.07 * h, -0.3 * h);
    rig.add('head', 'neck', 0, 0.2 * h, -0.13 * h);
    rig.add('jaw', 'head', 0, -0.025 * hk, -0.07 * hk);
    rig.add('earL', 'head', -0.062 * hk, 0.085 * hk, 0.03 * hk, 0, 0, 0.25); rig.add('earR', 'head', 0.062 * hk, 0.085 * hk, 0.03 * hk, 0, 0, -0.25);
    rig.add('lid', 'head', 0, 0.035 * hk, -0.088 * hk);
    rig.add('tail1', 'body', 0, 0.05 * h, 0.33 * h, -0.7, 0, 0); rig.add('tail2', 'tail1', 0, 0, 0.19 * h, 0.35, 0, 0);
    var LU = 0.27 * h, LL = 0.275 * h;
    for (i = 0; i < 2; i++) { sd = S[i];
      rig.add('fl' + nm[i], 'body', sd * 0.095 * h, -0.05 * h, -0.25 * h, -0.12, 0, 0); rig.add('flb' + nm[i], 'fl' + nm[i], 0, -LU, 0, 0.2, 0, 0);
      rig.add('hl' + nm[i], 'body', sd * 0.095 * h, -0.03 * h, 0.27 * h, 0.5, 0, 0); rig.add('hlb' + nm[i], 'hl' + nm[i], 0, -LU, 0, -1.0, 0, 0);
    }
    var bi = function (n) { return rig.map[n].userData.i; };
    B.bone(bi('body')); F();
    B.loft([[-0.36 * h, 0.07 * h, 0.08 * h, -0.02 * h], [-0.28 * h, 0.115 * h, 0.14 * h, 0.01 * h], [-0.1 * h, 0.125 * h, 0.15 * h, 0.02 * h], [0.12 * h, 0.105 * h, 0.115 * h, -0.02 * h], [0.3 * h, 0.105 * h, 0.115 * h, -0.02 * h], [0.4 * h, 0.06 * h, 0.07 * h, -0.03 * h]], { segs: 12, m: TR(0, 0, 0, PI / 2, 0, 0) });
    F2(); B.ell(0, -0.1 * h, -0.2 * h, 0.085 * h, 0.07 * h, 0.16 * h, { segs: 8 });
    var gear = body.outfit && body.outfit !== 'none', noEyes = body.eyeSize < 0.05;
    if (!gear) { B.col(ac).mat(1.5, 0.6, 0.5, 0); for (i = 0; i < 5; i++) for (var gs = 0; gs < 2; gs++) B.ell(S[gs] * (0.118 - Math.abs(i - 1.5) * 0.008) * h, 0.03 * h, (-0.26 + i * 0.13) * h, 0.006 * h, 0.014 * h, 0.022 * h, { segs: 6 }); }
    if (gear) {
    // sele + ryggpaket
    B.col(oc).mat(0, 0.4, 0, 3); B.torus(0, 0.0, -0.17 * h, 0.14 * h, 0.018 * h, { rot: [PI / 2, 0, 0], sx: 0.9, sz: 1.08, segs: 14, tube: 5 });
    B.torus(0, -0.01 * h, 0.1 * h, 0.115 * h, 0.014 * h, { rot: [PI / 2, 0, 0], sx: 0.95, sz: 1.02, segs: 14, tube: 5 });
    B.rbox(0, 0.145 * h, -0.03 * h, 0.17 * h, 0.07 * h, 0.3 * h, {});
    B.col(ac).mat(1.5, 0.6, 0, 0); B.box(0.087 * h, 0.15 * h, -0.03 * h, 0.004 * h, 0.014 * h, 0.2 * h); B.box(-0.087 * h, 0.15 * h, -0.03 * h, 0.004 * h, 0.014 * h, 0.2 * h);
    B.col(METAL).mat(0, 0.8, 0, 0); B.cyl(0.05 * h, 0.18 * h, 0.08 * h, 0.05 * h, 0.3 * h, 0.1 * h, 0.006 * h, 0.004 * h, { segs: 5 });
    B.col(ac).mat(2, 0.5, 0.5, 0); B.ell(0.05 * h, 0.305 * h, 0.1 * h, 0.012 * h, 0.012 * h, 0.012 * h, { segs: 6 });
    }
    B.bone(bi('neck')); F(); B.cap(0, -0.03 * h, 0.03 * h, 0, 0.19 * h, -0.12 * h, 0.1 * h, 0.07 * h, { segs: 9 });
    F2(); B.ell(0, 0.03 * h, -0.07 * h, 0.06 * h, 0.1 * h, 0.05 * h, { segs: 7, rot: [-0.55, 0, 0] });
    if (gear) { B.col(oc).mat(0, 0.5, 0, 0); B.torus(0, 0.13 * h, -0.08 * h, 0.076 * h, 0.016 * h, { rot: [-0.55, 0, 0], segs: 12, tube: 5 }); }
    B.col(ac).mat(1.6, 0.6, 1, 0); B.ell(0, 0.09 * h, -0.155 * h, 0.022 * h, 0.022 * h, 0.014 * h, { segs: 8 });   // översättarljus
    B.bone(bi('head')); F();
    B.ell(0, 0.03 * hk, 0, 0.085 * hk, 0.08 * hk, 0.095 * hk, { segs: 12 });
    B.loft([[0, 0.06 * hk, 0.05 * hk, 0], [0.1 * hk, 0.045 * hk, 0.04 * hk, -0.008 * hk], [0.17 * hk, 0.034 * hk, 0.03 * hk, -0.012 * hk]], { segs: 9, m: TR(0, 0.012 * hk, -0.06 * hk, -PI / 2, 0, 0), apexB: 0.185 * hk });
    F2(); B.ell(0, -0.012 * hk, -0.12 * hk, 0.045 * hk, 0.03 * hk, 0.1 * hk, { segs: 8 });
    B.col([0.04, 0.035, 0.035]).mat(0, 0.8, 0, 0); B.ell(0, 0.022 * hk, -0.238 * hk, 0.02 * hk, 0.016 * hk, 0.014 * hk, { segs: 7 });
    if (has(body, 'antennae')) { B.col(ac).mat(0.9, 0.5, 0.4, 0); for (i = 0; i < 2; i++) { B.cap(S[i] * 0.04 * hk, 0.09 * hk, -0.04 * hk, S[i] * 0.09 * hk, 0.26 * hk, -0.12 * hk, 0.008 * hk, 0.005 * hk, { segs: 5 }); B.ell(S[i] * 0.09 * hk, 0.27 * hk, -0.12 * hk, 0.016 * hk, 0.016 * hk, 0.016 * hk, { segs: 6 }); } }
    if (!noEyes) for (i = 0; i < 2; i++) { sd = S[i];
      B.col(eyeC).mat(0.35, 0.95, 0, 0); B.ell(sd * 0.045 * hk, 0.045 * hk, -0.078 * hk, 0.017 * hk, 0.017 * hk, 0.012 * hk, { segs: 8, rot: [0, -sd * 0.45, 0] });
      B.col([0.01, 0.01, 0.01]).mat(0, 1, 0, 0); B.ell(sd * 0.049 * hk, 0.045 * hk, -0.087 * hk, 0.008 * hk, 0.009 * hk, 0.005 * hk, { segs: 6, rot: [0, -sd * 0.45, 0] });
      F(0.8); B.ell(sd * 0.045 * hk, 0.064 * hk, -0.074 * hk, 0.024 * hk, 0.012 * hk, 0.018 * hk, { segs: 6, rot: [0, -sd * 0.45, sd * 0.3] });
    }
    B.bone(bi('lid')); F(0.9); if (!noEyes) for (i = 0; i < 2; i++) B.ell(S[i] * 0.045 * hk, 0.01 * hk, 0.01 * hk, 0.019 * hk, 0.019 * hk, 0.014 * hk, { segs: 6, rot: [0, -S[i] * 0.45, 0] });
    for (i = 0; i < 2; i++) { B.bone(bi('ear' + nm[i])); F(0.85); B.loft([[0, 0.032 * hk, 0.014 * hk], [0.06 * hk, 0.024 * hk, 0.01 * hk], [0.11 * hk, 0.008 * hk, 0.005 * hk]], { segs: 7, apexB: 0.125 * hk });
      B.col(mix(fur2, [0.8, 0.5, 0.5], 0.4)).mat(0, 0.2, 0, 0); B.ell(0, 0.05 * hk, -0.008 * hk, 0.018 * hk, 0.045 * hk, 0.006 * hk, { segs: 6 }); }
    B.bone(bi('jaw')); F2(); B.loft([[0, 0.04 * hk, 0.018 * hk], [0.1 * hk, 0.03 * hk, 0.014 * hk], [0.15 * hk, 0.018 * hk, 0.01 * hk]], { segs: 7, m: TR(0, -0.012 * hk, 0.01 * hk, -PI / 2, 0, 0), apexB: 0.16 * hk });
    B.col([0.55, 0.2, 0.22]).mat(0, 0.4, 0, 0); B.ell(0, 0.0, -0.07 * hk, 0.022 * hk, 0.006 * hk, 0.06 * hk, { segs: 6 });
    B.bone(bi('tail1')); F(); B.cap(0, 0, -0.02 * h, 0, 0, 0.19 * h, 0.04 * h, 0.045 * h, { segs: 7 });
    B.bone(bi('tail2')); F(); B.cap(0, 0, 0, 0, 0, 0.2 * h, 0.045 * h, 0.02 * h, { segs: 7 }); F2(); B.ell(0, 0, 0.21 * h, 0.022 * h, 0.022 * h, 0.035 * h, { segs: 6 });
    function leg(up, lo, front) {
      B.bone(bi(up)); F(); B.cap(0, 0.03 * h, 0, 0, -LU, 0, (front ? 0.055 : 0.07) * lt * h, 0.034 * lt * h, { segs: 8, flat: 1.25 });
      B.bone(bi(lo)); F(0.92); B.cap(0, 0, 0, 0, -LL + 0.03 * h, 0, 0.032 * lt * h, 0.024 * lt * h, { segs: 7 });
      F2(); B.ell(0, -LL + 0.028 * h, -0.02 * h, 0.036 * lt * h, 0.028 * h, 0.05 * lt * h, { segs: 7 });
    }
    for (i = 0; i < 2; i++) { leg('fl' + nm[i], 'flb' + nm[i], true); leg('hl' + nm[i], 'hlb' + nm[i], false); }
    return { plan: 'quadruped', height: h, headY: 0.87 * h, headR: 0.12 * hk, radius: 0.32 * h + 0.1, focus: [0, 0.875 * h, -0.5 * h], focusR: 0.26 * hk, jawRot: true, LU: LU };
  }

  // ------------------------------------------------------------------ bläckfisklik
  function buildCephalopod(body, rnd, B, rig) {
    var H = body.heightM, skin = rgb(body.skin), skin2 = rgb(body.skin2, mul(skin, 1.4)), eyeC = rgb(body.eyeColor, 0xf2d23a), ac = rgb(body.accent), S = [-1, 1], nm = ['L', 'R'], i;
    var NT = 6, SL = 0.27 * H, er = 0.06 * H * Math.sqrt(body.eyeSize / 2);
    rig.add('body', null, 0, 0.56 * H, 0);
    rig.add('mantle', 'body', 0, 0.06 * H, 0.02 * H, 0.3, 0, 0);
    rig.add('eyeL', 'body', -0.13 * H, 0.03 * H, -0.1 * H, 0, 0.7, 0); rig.add('eyeR', 'body', 0.13 * H, 0.03 * H, -0.1 * H, 0, -0.7, 0);
    rig.add('lid', 'body', 0, 0.03 * H, -0.1 * H);
    for (i = 0; i < NT; i++) { var th = (i + 0.5) / NT * TAU;
      rig.add('t' + i + 'a', 'body', Math.sin(th) * 0.09 * H, -0.08 * H, Math.cos(th) * 0.09 * H, 0, th - PI / 2, 0.42); rig.add('t' + i + 'b', 't' + i + 'a', 0, -SL, 0, 0, 0, 0.45); rig.add('t' + i + 'c', 't' + i + 'b', 0, -SL, 0, 0, 0, 0.75); }
    var bi = function (n) { return rig.map[n].userData.i; };
    B.bone(bi('body')); B.col(skin).mat(0.03, 0.55, 0, 4); B.ell(0, 0, 0, 0.17 * H, 0.13 * H, 0.16 * H, { segs: 12 });
    B.col(skin2).mat(0, 0.5, 0, 4); B.ell(0, -0.05 * H, -0.04 * H, 0.12 * H, 0.08 * H, 0.12 * H, { segs: 10 });
    B.col(ac).mat(1.3, 0.6, 1, 0); for (i = -2; i <= 2; i++) B.ell(i * 0.035 * H, -0.035 * H - Math.abs(i) * 0.006 * H, -0.148 * H + Math.abs(i) * 0.01 * H, 0.009 * H, 0.009 * H, 0.006 * H, { segs: 5 });
    B.bone(bi('mantle')); B.col(skin).mat(0.03, 0.55, 0, 4);
    B.loft([[0, 0.15 * H, 0.14 * H], [0.14 * H, 0.17 * H, 0.165 * H, 0.01 * H], [0.3 * H, 0.14 * H, 0.14 * H, 0.03 * H], [0.42 * H, 0.08 * H, 0.085 * H, 0.05 * H]], { segs: 12, apexB: 0.48 * H });
    B.col(skin2).mat(0.2, 0.5, 0, 0); for (i = 0; i < 7; i++) B.ell(Math.sin(i * 2.4) * 0.13 * H, (0.1 + (i % 4) * 0.07) * H, Math.cos(i * 2.4) * 0.125 * H + 0.015 * H, 0.02 * H, 0.025 * H, 0.02 * H, { segs: 5 });
    for (i = 0; i < 2; i++) { B.bone(bi('eye' + nm[i])); B.col(eyeC).mat(0.4, 0.95, 0, 0); B.ell(0, 0, 0, er, er, er, { segs: 10 });
      B.col([0.01, 0.01, 0.01]).mat(0, 1, 0, 0); B.ell(0, 0, -er * 0.86, er * 0.6, er * 0.16, er * 0.2, { segs: 7 });
      B.bone(bi('lid')); B.col(skin).mat(0, 0.5, 0, 4); B.ell(S[i] * 0.13 * H, 0, 0, er * 1.1, er * 1.1, er * 1.1, { segs: 7 }); }
    for (i = 0; i < NT; i++) { var r0 = 0.045 * H * body.limbThickness;
      B.bone(bi('t' + i + 'a')); B.col(skin).mat(0.03, 0.55, 0, 4); B.cap(0, 0.02 * H, 0, 0, -SL, 0, r0, r0 * 0.72, { segs: 7 });
      B.bone(bi('t' + i + 'b')); B.cap(0, 0, 0, 0, -SL, 0, r0 * 0.72, r0 * 0.45, { segs: 7 });
      B.bone(bi('t' + i + 'c')); B.cap(0, 0, 0, 0, -SL, 0, r0 * 0.45, r0 * 0.12, { segs: 6 });
      B.col(skin2).mat(0, 0.5, 0, 0); for (var k = 0; k < 3; k++) B.ell(r0 * 0.3, -SL * (0.2 + k * 0.28), 0, r0 * 0.14, r0 * 0.22, r0 * 0.22, { segs: 5 }); }
    return { plan: 'cephalopod', height: H * 1.08, headY: 0.64 * H, headR: 0.2 * H, radius: 0.4 * H, focus: [0, 0.68 * H, 0], focusR: 0.42 * H, NT: NT };
  }

  // ------------------------------------------------------------------ svävande: drönare / energivarelse
  function buildDrone(body, rnd, B, rig) {
    var r = clamp(body.heightM * 0.5, 0.1, 1.5), k = r / 0.25, H = (+body.hoverM > 0 ? +body.hoverM : Math.max(1.4, r * 1.75)) + r * 0.9, shell = rgb(body.skin), dark = rgb(body.skin2, 0x22262c), eyeC = rgb(body.eyeColor, 0x49c8ff), ac = rgb(body.accent, 0x49c8ff), S = [-1, 1], nm = ['L', 'R'], i;
    rig.add('body', null, 0, H - r * 0.9, 0);
    rig.add('eyeL', 'body', 0, 0.02 * k, -r * 0.92);
    rig.add('finL', 'body', -r * 0.95, 0.02 * k, 0.03 * k); rig.add('finR', 'body', r * 0.95, 0.02 * k, 0.03 * k);
    for (i = 0; i < 2; i++) { rig.add('uArm' + nm[i], 'body', S[i] * r * 0.45, -r * 0.62, -r * 0.25, 0.3, 0, S[i] * 0.15); rig.add('fArm' + nm[i], 'uArm' + nm[i], 0, -0.22 * k, 0, 0.9, 0, 0); }
    var bi = function (n) { return rig.map[n].userData.i; };
    B.bone(bi('body')); B.col(shell).mat(0, 0.6, 0, 3);
    B.ell(0, 0, 0, r, r * 0.8, r * 1.08, { segs: 16, rings: 9, a1: PI * 0.47 }); B.ell(0, -0.012 * k, 0, r, r * 0.74, r * 1.08, { segs: 16, rings: 9, a0: PI * 0.53 });
    B.col(dark).mat(0, 0.7, 0, 0); B.ell(0, -0.006 * k, 0, r * 0.97, r * 0.2, r * 1.05, { segs: 16 });
    B.col(ac).mat(1.5, 0.6, 0.8, 0); B.torus(0, -0.006 * k, 0, r * 0.985, 0.008 * k, { sz: 1.08, segs: 20, tube: 4 });
    B.col(dark).mat(0, 0.9, 0, 0); B.cyl(0, 0.02 * k, -r * 0.8, 0, 0.02 * k, -r * 1.12, r * 0.42, r * 0.36, { segs: 12 });
    B.col(dark).mat(0, 0.6, 0, 0); B.cyl(0, -r * 0.6, 0, 0, -r * 0.86, 0, r * 0.45, r * 0.32, { segs: 10 });
    B.col(ac).mat(2.2, 0.5, 0, 0); B.cyl(0, -r * 0.86, 0, 0, -r * 0.875, 0, r * 0.26, r * 0.26, { segs: 10 });
    B.col([0.25, 1, 0.45]).mat(1.6, 0.5, 0, 0); B.ell(r * 0.4, r * 0.5, -r * 0.62, 0.012 * k, 0.012 * k, 0.008 * k, { segs: 6 });
    B.col([1, 0.5, 0.15]).mat(1.6, 0.5, 1, 0); B.ell(r * 0.52, r * 0.42, -r * 0.55, 0.012 * k, 0.012 * k, 0.008 * k, { segs: 6 });
    if (has(body, 'antenna-mast')) { B.col(METAL).mat(0, 0.8, 0, 0); B.cyl(-r * 0.3, r * 0.6, r * 0.3, -r * 0.36, r * 1.7, r * 0.4, 0.008 * k, 0.004 * k, { segs: 5 }); B.col(ac).mat(2.2, 0.5, 0.4, 0); B.ell(-r * 0.36, r * 1.72, r * 0.4, 0.014 * k, 0.014 * k, 0.014 * k, { segs: 6 });
      B.col(METAL).mat(0, 0.8, 0, 0); B.cyl(r * 0.15, r * 0.7, r * 0.4, r * 0.15, r * 1.15, r * 0.4, 0.012 * k, 0.012 * k, { segs: 6 }); B.ell(r * 0.15, r * 1.18, r * 0.4, 0.05 * k, 0.012 * k, 0.05 * k, { segs: 8 }); }
    B.bone(bi('eyeL')); B.col(eyeC).mat(2.0, 0.95, 0.3, 0); B.ell(0, 0, -r * 0.2, r * 0.28, r * 0.28, r * 0.1, { segs: 12 });
    B.col([0.02, 0.02, 0.03]).mat(0, 1, 0, 0); B.ell(0, 0, -r * 0.25, r * 0.12, r * 0.12, r * 0.07, { segs: 8 });
    for (i = 0; i < 2; i++) { B.bone(bi('fin' + nm[i])); B.col(shell).mat(0, 0.6, 0, 3);
      B.loft([[0, 0.02 * k, 0.09 * k], [0.12 * k, 0.014 * k, 0.07 * k, 0.03 * k], [0.24 * k, 0.006 * k, 0.03 * k, 0.07 * k]], { segs: 8, m: TR(0, 0, 0, 0, 0, -S[i] * (PI / 2 - 0.25)) });
      B.col(ac).mat(1.6, 0.5, 0, 0); B.ell(S[i] * 0.235 * k, 0.062 * k, 0.07 * k, 0.012 * k, 0.012 * k, 0.012 * k, { segs: 6 });
      B.bone(bi('uArm' + nm[i])); B.col(dark).mat(0, 0.7, 0, 0); B.ell(0, 0, 0, 0.03 * k, 0.03 * k, 0.03 * k, { segs: 7 }); B.cyl(0, 0, 0, 0, -0.22 * k, 0, 0.012 * k, 0.012 * k, { segs: 6 });
      B.bone(bi('fArm' + nm[i])); B.ell(0, 0, 0, 0.022 * k, 0.022 * k, 0.022 * k, { segs: 6 }); B.cyl(0, 0, 0, 0, -0.18 * k, 0, 0.01 * k, 0.01 * k, { segs: 6 });
      B.col(METAL).mat(0, 0.8, 0, 0); B.cap(0, -0.18 * k, 0.012 * k, 0, -0.25 * k, 0.03 * k, 0.007 * k, 0.004 * k, { segs: 4 }); B.cap(0, -0.18 * k, -0.012 * k, 0, -0.25 * k, -0.03 * k, 0.007 * k, 0.004 * k, { segs: 4 }); }
    return { plan: 'floating', sub: 'drone', height: H, headY: H - r * 0.9, headR: r, radius: r + 0.12, focus: [0, H - r * 0.9, 0], focusR: r * 2.3, r: r };
  }
  function buildEnergy(body, rnd, B, rig) {
    var k = body.heightM / 1.9, lift = 0.28, H = body.heightM + lift, core = rgb(body.skin, 0xfff1c2), halo = rgb(body.skin2, 0x7fd6ff), ac = rgb(body.accent, 0x9fe6ff), i;
    var cy = H - 0.62 * k, NW = has(body, 'tentacles') ? 7 : 5, WL = 0.36 * k;
    rig.add('body', null, 0, cy, 0);
    rig.add('shell1', 'body', 0, 0, 0); rig.add('shell2', 'body', 0, 0, 0);
    rig.add('head', 'body', 0, 0.36 * k, 0);
    for (i = 0; i < NW; i++) { var th = i / NW * TAU + 0.3; rig.add('w' + i + 'a', 'body', Math.sin(th) * 0.1 * k, -0.14 * k, Math.cos(th) * 0.1 * k, 0, th - PI / 2, 0.22); rig.add('w' + i + 'b', 'w' + i + 'a', 0, -WL, 0, 0, 0, -0.2); rig.add('w' + i + 'c', 'w' + i + 'b', 0, -WL, 0, 0, 0, -0.15); }
    var bi = function (n) { return rig.map[n].userData.i; };
    B.bone(bi('body')); B.col(core).mat(2.6, 0.5, 0.35, 0); B.ell(0, 0, 0, 0.1 * k, 0.12 * k, 0.1 * k, { segs: 12 });
    B.col(mix(core, halo, 0.5)).mat(0.35, 0.5, 0.4, 0); B.ell(0, 0.02 * k, 0, 0.2 * k, 0.27 * k, 0.19 * k, { segs: 14 });
    B.bone(bi('shell1')); B.col(halo).mat(0.5, 0.5, 0.3, 0); B.torus(0, 0, 0, 0.3 * k, 0.012 * k, { segs: 24, tube: 5, rot: [0.5, 0, 0.2] });
    B.bone(bi('shell2')); B.col(ac).mat(0.5, 0.5, 0.3, 0); B.torus(0, 0, 0, 0.36 * k, 0.009 * k, { segs: 24, tube: 5, rot: [-0.7, 0, -0.5] });
    B.bone(bi('head')); B.col(mix(core, halo, 0.35)).mat(0.5, 0.5, 0.4, 0); B.ell(0, 0, 0, 0.11 * k, 0.13 * k, 0.11 * k, { segs: 12 });
    if (body.eyeSize >= 0.05) { B.col(rgb(body.eyeColor, 0xffffff)).mat(2.8, 0.5, 0.2, 0); } else { B.col(core).mat(1.2, 0.5, 0.2, 0); }
    if (body.eyeSize >= 0.05) B.ell(-0.04 * k, 0.015 * k, -0.09 * k, 0.018 * k, 0.026 * k, 0.012 * k, { segs: 6 }); if (body.eyeSize >= 0.05) B.ell(0.04 * k, 0.015 * k, -0.09 * k, 0.018 * k, 0.026 * k, 0.012 * k, { segs: 6 });
    for (i = 0; i < NW; i++) { B.col(mix(core, halo, 0.6)).mat(0.3, 0.5, 0.3, 0);
      B.bone(bi('w' + i + 'a')); B.cap(0, 0.05 * k, 0, 0, -WL, 0, 0.06 * k, 0.04 * k, { segs: 7 });
      B.bone(bi('w' + i + 'b')); B.cap(0, 0, 0, 0, -WL, 0, 0.04 * k, 0.024 * k, { segs: 7 });
      B.bone(bi('w' + i + 'c')); B.col(halo).mat(0.25, 0.5, 0.3, 0); B.cap(0, 0, 0, 0, -WL, 0, 0.024 * k, 0.004 * k, { segs: 6 }); }
    return { plan: 'floating', sub: 'energy', height: H, headY: cy + 0.36 * k, headR: 0.14 * k, radius: 0.4 * k, focus: [0, cy + 0.2 * k, 0], focusR: 0.62 * k, NW: NW, k: k, cy: cy };
  }
  function motesGeometry(rnd, n, boneI, k, cols) {
    var p = new Float32Array(n * 3), b = new Float32Array(n), r = new Float32Array(n * 4), c = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) { var rad = (0.3 + rnd() * 0.55) * k; p[i * 3] = rad; p[i * 3 + 1] = (rnd() - 0.5) * 2.4; p[i * 3 + 2] = (rnd() - 0.5) * 0.5 * k; b[i] = boneI;
      r[i * 4] = rnd(); r[i * 4 + 1] = (0.5 + rnd() * 1.3) * (rnd() < 0.5 ? -1 : 1) * 0.3 / rad * k; r[i * 4 + 2] = 0; r[i * 4 + 3] = (0.035 + rnd() * rnd() * 0.07) * k;
      var cc = cols[(rnd() * cols.length) | 0], e = 0.8 + rnd() * 0.9; c[i * 3] = cc[0] * e; c[i * 3 + 1] = cc[1] * e; c[i * 3 + 2] = cc[2] * e; }
    return ptsGeo(p, b, r, c);
  }
  function ptsGeo(p, b, r, c) {
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aBone', new THREE.BufferAttribute(b, 1));
    g.setAttribute('aRnd', new THREE.BufferAttribute(r, 4)); g.setAttribute('aCol', new THREE.BufferAttribute(c, 3)); return g;
  }
  // punkter utströdda på en byggd kropp (för svärmen): slumpade trianglar, benindex följer med
  function sampleSurface(B, rnd, n, cols, jitter, size) {
    var p = new Float32Array(n * 3), b = new Float32Array(n), r = new Float32Array(n * 4), c = new Float32Array(n * 3), nT = B.idx.length / 3;
    for (var i = 0; i < n; i++) { var t = ((rnd() * nT) | 0) * 3, a = B.idx[t], bb = B.idx[t + 1], cc = B.idx[t + 2], u1 = rnd(), u2 = rnd(); if (u1 + u2 > 1) { u1 = 1 - u1; u2 = 1 - u2; } var u0 = 1 - u1 - u2;
      // alla tre hörnen måste höra till samma ben; annars ta hörn a
      var same = B.b[a] === B.b[bb] && B.b[a] === B.b[cc];
      for (var k = 0; k < 3; k++) p[i * 3 + k] = same ? B.p[a * 3 + k] * u0 + B.p[bb * 3 + k] * u1 + B.p[cc * 3 + k] * u2 : B.p[a * 3 + k];
      b[i] = B.b[a]; r[i * 4] = rnd(); r[i * 4 + 1] = 0.8 + rnd() * 2.2; r[i * 4 + 2] = jitter * (0.4 + rnd() * rnd() * 2.2); r[i * 4 + 3] = size * (0.5 + rnd() * rnd() * 1.6);
      var col = cols[(rnd() * cols.length) | 0], e = 0.55 + rnd() * 0.9; c[i * 3] = col[0] * e; c[i * 3 + 1] = col[1] * e; c[i * 3 + 2] = col[2] * e; }
    return ptsGeo(p, b, r, c);
  }

  // ------------------------------------------------------------------ animation
  function RR(o, x, y, z) { var d = o.userData; o.rotation.set(d.rx + x, d.ry + y, d.rz + z); }
  function bone(c, n) { return c.rig.map[n] || NUL; }
  var MOODS = ['happy', 'worried', 'angry', 'curious', 'sad'];

  function fl0(M, w) { return M.hover ? 1 : w.float; }
  function animHumanoid(c, dt) {
    var M = c.meta, u = M.u, w = c.w, t = c.t, sf = c.seedF, mw = c.moodW, mech = M.mech ? 1 : 0;
    var sp = c.spd, run = clamp((sp - 2.3) / 2.2, 0, 1);
    c._aK = (M.robe ? 0.72 : 1) * (mech ? 0.88 : 1);
    var A = clamp(0.2 + 0.19 * sp, 0, 0.82) * w.walk * c._aK;
    var ph = c.phase, sL = Math.sin(ph), still = 1 - w.walk;
    // tomgångsrörelser: viktförskjutning mellan benen, blickar åt sidan, axelryck
    var fz = c.fid; fz.t -= dt;
    if (fz.t <= 0) { fz.t = 3.5 + Math.random() * 6; var rr = Math.random(); if (rr < 0.55) fz.w = (fz.w > 0 ? -1 : 1) * (0.5 + Math.random() * 0.5); else if (rr < 0.8) { fz.gy = (Math.random() - 0.5) * 1.1; fz.gp = (Math.random() - 0.4) * 0.25; fz.gT = 0.8 + Math.random() * 1.6; } else fz.sh = 1; }
    if (fz.gT > 0) { fz.gT -= dt; if (fz.gT <= 0) { fz.gy = 0; fz.gp = 0; } }
    var idleK = still * (1 - w.sit) * (1 - w.work) * (1 - w.talk * 0.6) * (1 - fl0(M, w)) * (M.mech ? 0.35 : 1);
    fz.wv = damp(fz.wv, fz.w * idleK, 1.6, dt); fz.gyv = damp(fz.gyv, c.lookT ? 0 : fz.gy * idleK, 4, dt); fz.gpv = damp(fz.gpv, c.lookT ? 0 : fz.gp * idleK, 4, dt);
    fz.shv = damp(fz.shv, fz.sh, 6, dt); if (fz.shv > 0.92) fz.sh = 0;
    var wsh = fz.wv;
    var br = Math.sin(t * 1.5 + sf * 6.3), sway = Math.sin(t * 0.6 + sf * 11) * (mech ? 0.3 : 1);
    var talk = w.talk, g1 = Math.sin(t * 2.3 + sf * 5), g2 = Math.sin(t * 3.7 + sf * 2), g3 = Math.sin(t * 1.1 + sf * 3);
    var sit = w.sit, work = w.work, fl = M.hover ? 1 : w.float, noLegs = M.treads || M.hover;
    var pelvis = bone(c, 'pelvis'), chest = bone(c, 'chest'), d = pelvis.userData;
    var drop = noLegs ? 0 : M.legLen * (1 - Math.cos(A * Math.abs(sL)));
    pelvis.position.y = d.py - drop - sit * 0.245 * u + fl * (0.1 + 0.035 * Math.sin(t * 1.3 + sf * 4)) * u / 0.95 + (M.treads ? 0.004 * Math.sin(t * 31) * w.walk : 0) - Math.abs(wsh) * 0.006 * u;
    pelvis.position.x = d.px + (noLegs ? 0 : wsh * 0.026 * u + 0.012 * u * Math.sin(ph) * w.walk * (1 - run));
    var pYaw = -0.2 * A * sL;
    RR(pelvis, 0.07 * run * w.walk + 0.03 * work + fl * 0.03 * g3, pYaw, 0.022 * sway * still * (1 - Math.abs(wsh)) + (noLegs ? 0 : wsh * 0.075) - 0.05 * Math.sin(ph) * w.walk * (1 - run));
    var cYaw = 0.34 * A * sL + c.lookYaw * 0.14;
    RR(chest, 0.014 * br + 0.06 * run * w.walk + work * 0.13 - sit * 0.04 + mw.sad * 0.12 + mw.worried * 0.05 - mw.happy * 0.03 + mw.curious * 0.06 + talk * 0.02 * g3, cYaw - pYaw, -0.02 * sway * still - wsh * 0.06 + 0.04 * Math.sin(ph) * w.walk * (1 - run));
    var bs = 1 + 0.016 * br * (mech ? 0 : 1); chest.scale.set(bs, 1 + 0.006 * br * (mech ? 0 : 1), bs);
    var idleYaw = c.lookT ? 0 : 0.1 * Math.sin(t * 0.37 + sf * 3) * still, idleP = c.lookT ? 0 : 0.04 * Math.sin(t * 0.53 + sf);
    var hy = c.lookYaw * 0.86 - 0.34 * A * sL * 0.85 + idleYaw + fz.gyv, hp = c.lookPitch + idleP + fz.gpv + wsh * 0.02 - work * 0.25 - mw.sad * 0.25 - mw.angry * 0.07 + mw.happy * 0.05 + talk * 0.035 * Math.sin(t * 4.6 + sf);
    RR(bone(c, 'neck'), hp * 0.35, hy * 0.35, 0);
    RR(bone(c, 'head'), hp * 0.65, hy * 0.65, mw.curious * 0.17 + talk * 0.03 * g3 + (mech ? 0.02 * Math.sin(t * 0.9) : 0));
    // armar
    var swing = 0.95 * A, el = w.walk * (0.22 + 1.15 * run);
    var sgn, i, nm = i;
    for (i = 0; i < 2; i++) {
      sgn = i === 0 ? -1 : 1; var s2 = i === 0 ? -sL : sL, n = i === 0 ? 'L' : 'R', dom = i === 1 ? 1 : 0.35;
      var gx = talk * dom * (0.38 + 0.22 * (i ? g1 : g2)), ge = talk * dom * (0.95 + 0.4 * (i ? g2 : g1));
      var wx = work * (0.78 + 0.05 * g1), we = work * (0.8 + 0.14 * Math.sin(t * 6.1 + i * 2.1));
      var ua = bone(c, 'uArm' + n); ua.position.y = ua.userData.py + (0.0035 * br + 0.012 * fz.shv * Math.sin(fz.shv * PI)) * u * (mech ? 0 : 1);
      RR(ua, swing * s2 + gx + wx + sit * 0.3 + mw.worried * 0.12 + 0.015 * g3 * still, 0, sgn * (talk * dom * 0.14 + mw.angry * 0.13 + 0.01 * br - work * 0.08 + wsh * sgn * 0.03));
      RR(bone(c, 'fArm' + n), el + Math.max(0, s2) * 0.35 * w.walk + ge + we + sit * 0.72 + mw.worried * 0.45 + mw.angry * 0.3, 0, 0);
      RR(bone(c, 'hand' + n), talk * dom * 0.3 * g2, talk * dom * 0.4 * sgn, 0);
      if (c.body.arms === 4) { RR(bone(c, 'uArm2' + n), 0.05 * g3 + talk * 0.2 * (i ? g2 : g1) + work * 0.5, 0, 0); RR(bone(c, 'fArm2' + n), 0.1 * g1 + talk * 0.4 + work * 0.4 * Math.sin(t * 5 + i), 0, 0); }
    }
    // ben
    if (!noLegs) for (i = 0; i < 2; i++) {
      n = i === 0 ? 'L' : 'R'; var p = ph + (i === 0 ? 0 : PI), s = Math.sin(p), k = Math.max(0, Math.cos(p + 0.6));
      var relax = Math.max(0, (i === 0 ? 1 : -1) * wsh), side0 = i === 0 ? -1 : 1;
      var th = A * s * (1 - sit) + sit * 1.47 + fl * (0.14 + 0.05 * Math.sin(t * 1.1 + i * 2)) + relax * 0.1;
      var kn = clamp(A * 2.3, 0, 1.35) * k + 0.12 * A + sit * 1.47 + fl * (0.32 + 0.06 * Math.sin(t * 0.9 + i)) + relax * 0.22;
      RR(bone(c, 'thigh' + n), th, 0, (i === 0 ? 1 : -1) * sit * 0.06 - wsh * 0.075 + side0 * 0.0);
      RR(bone(c, 'shin' + n), -kn, 0, 0);
      var roll = Math.cos(p) > 0 ? -Math.max(0, s) * A * 0.25 : Math.max(0, -s) * A * 0.5;   // hälisättning / tåavskjut
      RR(bone(c, 'foot' + n), -(th - kn) * 0.85 - fl * 0.5 - roll * (1 - sit) - Math.max(0, -s) * A * 0.12 * (1 - sit), 0, wsh * 0.075);
    }
    if (c.rig.map.tail1) { var ty = 0.22 * Math.sin(t * 1.05 + sf * 4) * (0.5 + 0.5 * still) + 0.3 * A * sL;
      RR(bone(c, 'tail1'), 0.05 * g3 + sit * 0.6, ty, 0); RR(bone(c, 'tail2'), 0.06 * g1, ty * 1.2 + 0.1 * Math.sin(t * 1.05 + sf * 4 - 0.9), 0); RR(bone(c, 'tail3'), 0.08 * g2, ty * 1.3 + 0.16 * Math.sin(t * 1.05 + sf * 4 - 1.8), 0); }
    face(c, dt);
  }
  // ögon, ögonlock, ögonbryn, mun — gemensamt
  function face(c, dt) {
    var M = c.meta, mw = c.moodW, t = c.t;
    c.sacT -= dt; if (c.sacT <= 0) { c.sacT = 0.7 + Math.random() * 2.2; c.sacX = (Math.random() - 0.5) * 0.3; c.sacY = (Math.random() - 0.5) * 0.14; }
    if (M.eyeTrack !== false) { var ex = c.lookPitch * 0.3 + c.sacY * (c.lookT ? 0.25 : 1), ey = c.lookYaw * 0.3 + c.sacX * (c.lookT ? 0.25 : 1);
      RR(bone(c, 'eyeL'), ex, ey, 0); RR(bone(c, 'eyeR'), ex, ey, 0); }
    c.blinkT -= dt; if (c.blinkT <= 0) { c.blinkT = Math.random() < 0.15 ? 0.32 : 1.8 + Math.random() * 4.2; c.blinkP = 0.17; }
    var s = 0; if (c.blinkP > 0) { c.blinkP -= dt; s = Math.sin(PI * clamp(1 - c.blinkP / 0.17, 0, 1)); }
    var lid = c.rig.map.lid; if (lid && !M.noLid) { var ls = Math.max(0.02, s); lid.scale.set(0.5 + 0.5 * ls, ls, ls); }
    if (M.hasBrow) { var bl = c.rig.map.browL, brr = c.rig.map.browR, k = mw.angry * 0.38 - (mw.worried + mw.sad) * 0.3, up = (mw.happy * 0.1 + mw.curious * 0.25 + mw.worried * 0.12 - mw.angry * 0.12) * M.hH * 0.05;
      bl.rotation.z = -k; brr.rotation.z = k; bl.position.y = bl.userData.py + up * 0.5; brr.position.y = brr.userData.py + up * (1 + mw.curious); }
    var jaw = c.rig.map.jaw;
    if (jaw) { var o = c.mouth;
      if (M.jawRot) RR(jaw, -0.32 * o - mw.angry * 0.06, 0, 0);
      else jaw.scale.set(1 + mw.happy * 0.22 - o * 0.12 - mw.sad * 0.1, 1 + o * (M.almond ? 6 : 3.4) + mw.happy * 0.5, 1); }
  }

  function animInsectoid(c, dt) {
    var M = c.meta, s = M.s, w = c.w, t = c.t, sf = c.seedF, mw = c.moodW, talk = w.talk, ph = c.phase;
    var A = w.walk * clamp(c.spd / 1.2, 0.35, 1.4), g1 = Math.sin(t * 2.1 + sf * 5), g2 = Math.sin(t * 3.3 + sf * 2), br = Math.sin(t * 1.3 + sf * 6);
    var body = bone(c, 'body'), d = body.userData;
    body.position.y = d.py + 0.012 * s * br + 0.02 * s * A * Math.abs(Math.sin(ph)) - w.sit * 0.3 * s + w.float * 0.15 * s;
    RR(body, 0.015 * br + w.work * 0.1, 0.03 * A * Math.sin(ph), 0.02 * A * Math.cos(ph));
    var ab = bone(c, 'abdomen'); RR(ab, 0.04 * Math.sin(t * 0.9 + sf) + w.sit * 0.2, 0.1 * A * Math.sin(ph - 0.8) + 0.03 * Math.sin(t * 0.5), 0); ab.scale.set(1 + 0.02 * br, 1 + 0.02 * br, 1);
    RR(bone(c, 'pro'), 0.025 * Math.sin(t * 0.7 + sf * 2) + talk * 0.04 * g1 - mw.sad * 0.15 - mw.curious * 0.1 - w.work * 0.2 + mw.angry * 0.1, c.lookYaw * 0.2, 0);
    var tl = Math.sin(t * 0.45 + sf * 7); tl = tl * tl * tl;
    RR(bone(c, 'head'), -c.lookPitch * -0.9 + (c.lookT ? 0 : 0.05 * Math.sin(t * 0.6)) - mw.sad * 0.2, c.lookYaw * 0.75 + (c.lookT ? 0 : 0.25 * Math.sin(t * 0.31 + sf * 3)), 0.28 * tl + mw.curious * 0.3);
    var jaw = bone(c, 'jaw'); jaw.scale.set(1 + c.mouth * 0.9 + 0.08 * Math.max(0, g2), 1 + c.mouth * 0.2, 1);
    RR(bone(c, 'antL'), 0.16 * Math.sin(t * 2.1 + sf) + mw.angry * 0.5 - mw.curious * 0.3, 0, 0.1 * Math.sin(t * 1.7)); RR(bone(c, 'antR'), 0.16 * Math.sin(t * 2.4 + 1 + sf) + mw.angry * 0.5 - mw.curious * 0.3, 0, -0.1 * Math.sin(t * 1.9));
    for (var i = 0; i < 2; i++) { var n = i ? 'R' : 'L', sd = i ? 1 : -1, dom = i ? 1 : 0.4, o = Math.sin(t * 0.8 + i * 1.3 + sf * 4);
      var ext = talk * dom * (0.6 + 0.3 * (i ? g1 : g2)) + w.work * (0.75 + 0.2 * Math.sin(t * 4 + i * 2)) + mw.angry * 0.5;
      RR(bone(c, 'uArm' + n), 0.05 * o + ext * 0.3 + A * 0.08 * Math.sin(ph + i * PI), 0, sd * (ext * 0.15));
      RR(bone(c, 'fArm' + n), 0.07 * o - ext * 0.75, 0, 0);
      RR(bone(c, 'hand' + n), 0.05 * Math.sin(t * 0.8 + 2 + i) + ext * 1.25, 0, 0); }
    var legs = ['legA', 'legB'];
    for (var l = 0; l < 2; l++) for (i = 0; i < 2; i++) { n = i ? 'R' : 'L'; sd = i ? 1 : -1; var p = ph + ((l + i) % 2 ? PI : 0), sw = Math.sin(p), lift = Math.max(0, Math.cos(p));
      var fold = w.sit * 0.42;
      RR(bone(c, legs[l] + n), 0, sd * 0.3 * A * sw, sd * (0.13 * A * lift + fold + 0.01 * br));
      RR(bone(c, legs[l] + 'b' + n), 0, 0, sd * (-0.1 * A * lift - fold * 0.75)); }
  }

  function animQuadruped(c, dt) {
    var M = c.meta, h = M.height, w = c.w, t = c.t, sf = c.seedF, mw = c.moodW, ph = c.phase, sit = w.sit;
    var A = w.walk * clamp(0.22 + c.spd * 0.16, 0, 0.75), br = Math.sin(t * 1.9 + sf * 6), g1 = Math.sin(t * 2.2 + sf);
    var body = bone(c, 'body'), d = body.userData;
    body.position.y = d.py + 0.006 * h * br - M.LU * (1 - Math.cos(A * Math.abs(Math.sin(ph)))) - sit * 0.1 * h + w.float * 0.2 * h;
    RR(body, sit * 0.42 + 0.02 * A * Math.sin(ph * 2), 0, 0.03 * A * Math.sin(ph)); body.scale.set(1 + 0.012 * br, 1 + 0.012 * br, 1);
    var hp = c.lookPitch + (c.lookT ? 0 : 0.05 * Math.sin(t * 0.5 + sf)) - sit * 0.35 - mw.sad * 0.35 + mw.happy * 0.08, hy = c.lookYaw + (c.lookT ? 0 : 0.2 * Math.sin(t * 0.33 + sf * 3));
    RR(bone(c, 'neck'), hp * 0.4 + 0.03 * A * Math.sin(ph * 2 + 1), hy * 0.45, 0);
    RR(bone(c, 'head'), hp * 0.6 + w.talk * 0.04 * g1, hy * 0.55, mw.curious * 0.35 + 0.1 * Math.pow(Math.sin(t * 0.4 + sf * 5), 5));
    RR(bone(c, 'jaw'), -0.3 * c.mouth - mw.happy * 0.12 * (0.6 + 0.4 * Math.sin(t * 7)), 0, 0);
    var et = Math.pow(Math.max(0, Math.sin(t * 0.7 + sf * 9)), 12);
    RR(bone(c, 'earL'), -mw.sad * 0.6 - mw.angry * 0.5 + 0.2 * et, 0, -(mw.sad + mw.worried) * 0.5); RR(bone(c, 'earR'), -mw.sad * 0.6 - mw.angry * 0.5 + 0.15 * et, 0, (mw.sad + mw.worried) * 0.5);
    var wag = (0.25 + mw.happy * 1.2 + w.talk * 0.3) * Math.sin(t * (2.5 + mw.happy * 6) + sf);
    RR(bone(c, 'tail1'), -mw.sad * 0.9 + mw.happy * 0.5 + mw.curious * 0.3 - sit * 0.4, wag * 0.5, 0); RR(bone(c, 'tail2'), 0.1 * g1, wag * 0.8, 0);
    var nm = ['L', 'R'];
    for (var i = 0; i < 2; i++) {
      var pf = ph + (i ? PI : 0), ph2 = ph + (i ? 0 : PI);
      var sF = Math.sin(pf), kF = Math.max(0, Math.cos(pf + 0.5)), sH = Math.sin(ph2), kH = Math.max(0, Math.cos(ph2 + 0.5));
      RR(bone(c, 'fl' + nm[i]), A * sF - sit * 0.5, 0, 0); RR(bone(c, 'flb' + nm[i]), -A * 1.6 * kF - 0.05 * A + sit * 0.08, 0, 0);
      RR(bone(c, 'hl' + nm[i]), A * sH + sit * 0.75, 0, 0); RR(bone(c, 'hlb' + nm[i]), -A * 1.3 * kH - sit * 0.85, 0, 0);
    }
    var lid = c.rig.map.lid; c.blinkT -= dt; if (c.blinkT <= 0) { c.blinkT = 2 + Math.random() * 4; c.blinkP = 0.17; }
    var s = 0; if (c.blinkP > 0) { c.blinkP -= dt; s = Math.sin(PI * clamp(1 - c.blinkP / 0.17, 0, 1)); } s = Math.max(0.02, s); lid.scale.set(1, s, s);
    lid.position.y = lid.userData.py + (1 - s) * -0.0 ;
  }

  function animCephalopod(c, dt) {
    var M = c.meta, H = M.height, w = c.w, t = c.t, sf = c.seedF, ph = c.phase, talk = w.talk, mw = c.moodW;
    var body = bone(c, 'body'), d = body.userData, pul = Math.sin(t * 1.6 + sf * 4);
    body.position.y = d.py + 0.025 * H * Math.sin(t * 1.1 + sf) + w.float * 0.3 * H - w.sit * 0.12 * H + 0.02 * H * w.walk * Math.sin(ph * 2);
    RR(body, c.lookPitch * 0.5 + 0.03 * Math.sin(t * 0.7), c.lookYaw * 0.8, 0.03 * Math.sin(t * 0.9 + sf));
    var mt = bone(c, 'mantle'); RR(mt, 0.06 * Math.sin(t * 0.8 + sf) - mw.sad * 0.3 + mw.curious * 0.15, 0, 0.04 * Math.sin(t * 0.6)); mt.scale.set(1 + 0.04 * pul, 1 - 0.03 * pul, 1 + 0.04 * pul);
    for (var i = 0; i < M.NT; i++) { var a = t * 1.2 + i * 1.05 + sf * 3, front = (i === 2 || i === 3) ? 1 : 0, wk = w.walk * Math.sin(ph + i * PI);
      var up = front * (talk * (0.55 + 0.3 * Math.sin(t * 2.4 + i)) + w.work * 0.8);
      RR(bone(c, 't' + i + 'a'), 0, 0.12 * wk, 0.1 * Math.sin(a) + 0.22 * wk + up + w.sit * 0.3);
      RR(bone(c, 't' + i + 'b'), 0, 0, 0.16 * Math.sin(a + 1) - 0.15 * wk + up * 0.4);
      RR(bone(c, 't' + i + 'c'), 0, 0, 0.24 * Math.sin(a + 2) + up * 0.6); }
    face(c, dt);
  }

  function animDrone(c, dt) {
    var M = c.meta, w = c.w, t = c.t, sf = c.seedF, talk = w.talk, body = bone(c, 'body'), d = body.userData;
    body.position.y = d.py + 0.035 * Math.sin(t * 1.7 + sf * 5) + 0.012 * Math.sin(t * 4.3) - w.sit * 0.5 * M.height;
    RR(body, -c.lookPitch * -0.6 + 0.03 * Math.sin(t * 1.1 + sf) - w.walk * 0.16 * clamp(c.spd / 1.5, 0, 1.5), c.lookYaw * 0.85 + (c.lookT ? 0 : 0.25 * Math.sin(t * 0.3 + sf * 2)), 0.04 * Math.sin(t * 0.9 + sf * 3));
    var eye = bone(c, 'eyeL'); RR(eye, c.lookPitch * 0.3 + c.sacY, c.lookYaw * 0.15 + c.sacX, 0);
    c.sacT -= dt; if (c.sacT <= 0) { c.sacT = 0.6 + Math.random() * 2; c.sacX = (Math.random() - 0.5) * 0.25; c.sacY = (Math.random() - 0.5) * 0.15; }
    c.blinkT -= dt; if (c.blinkT <= 0) { c.blinkT = 2 + Math.random() * 5; c.blinkP = 0.2; }
    var s = 1; if (c.blinkP > 0) { c.blinkP -= dt; s = 1 - 0.85 * Math.sin(PI * clamp(1 - c.blinkP / 0.2, 0, 1)); } eye.scale.set(1 + 0.1 * c.talkGlow, s * (1 + 0.1 * c.talkGlow), 1);
    RR(bone(c, 'finL'), 0, 0, 0.12 * Math.sin(t * 2.3 + sf) + w.walk * 0.25); RR(bone(c, 'finR'), 0, 0, -0.12 * Math.sin(t * 2.3 + sf) - w.walk * 0.25);
    for (var i = 0; i < 2; i++) { var n = i ? 'R' : 'L', g = Math.sin(t * 2.6 + i * 2 + sf);
      RR(bone(c, 'uArm' + n), 0.06 * Math.sin(t * 1.3 + i) + talk * (0.5 + 0.25 * g) + w.work * 0.9, 0, 0); RR(bone(c, 'fArm' + n), 0.1 * Math.sin(t * 1.7 + i) + talk * 0.4 * g + w.work * (0.3 * Math.sin(t * 6 + i * 2)), 0, 0); }
  }
  function animEnergy(c, dt) {
    var M = c.meta, k = M.k, w = c.w, t = c.t, sf = c.seedF, body = bone(c, 'body'), d = body.userData, mw = c.moodW;
    body.position.y = d.py + 0.06 * k * Math.sin(t * 0.9 + sf * 5) - w.sit * 0.4 * k;
    var pu = 1 + 0.05 * Math.sin(t * 2.2 + sf) + 0.14 * c.talkGlow + mw.angry * 0.1;
    RR(body, -w.walk * 0.12, c.lookYaw * 0.8, 0); body.scale.set(pu, pu, pu);
    bone(c, 'shell1').rotation.set(0.2 * Math.sin(t * 0.5), t * (0.7 + mw.angry), 0); bone(c, 'shell2').rotation.set(t * 0.45, 0, t * 0.3);
    var hd = bone(c, 'head'); hd.position.y = hd.userData.py + 0.02 * k * Math.sin(t * 1.4 + sf * 2) - mw.sad * 0.08 * k; RR(hd, c.lookPitch * 0.8, c.lookYaw * 0.2 + (c.lookT ? 0 : 0.3 * Math.sin(t * 0.4 + sf)), mw.curious * 0.3);
    for (var i = 0; i < M.NW; i++) { var a = t * 1.3 + i * 1.3 + sf * 4, tr = w.walk * 0.5;
      RR(bone(c, 'w' + i + 'a'), 0, 0, 0.12 * Math.sin(a) + w.talk * 0.25 * Math.sin(t * 3 + i) - tr * 0.2);
      RR(bone(c, 'w' + i + 'b'), 0, 0, 0.2 * Math.sin(a - 0.8)); RR(bone(c, 'w' + i + 'c'), 0, 0, 0.3 * Math.sin(a - 1.6)); }
  }
  var ANIM = { humanoid: animHumanoid, insectoid: animInsectoid, quadruped: animQuadruped, cephalopod: animCephalopod, drone: animDrone, energy: animEnergy };

  // ------------------------------------------------------------------ figur
  var GEO = {}, LIVE = [], TIME = 0;
  var _hsl = { h: 0, s: 0, l: 0 }, _col = new THREE.Color(), _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q1 = new THREE.Quaternion();
  function jitterColor(c, rnd, dh, dl) { var a = rgb(c); _col.setRGB(a[0], a[1], a[2]); _col.getHSL(_hsl); _col.setHSL((_hsl.h + (rnd() - 0.5) * dh + 1) % 1, _hsl.s, clamp(_hsl.l + (rnd() - 0.5) * dl, 0.02, 0.97)); return [_col.r, _col.g, _col.b]; }
  function applyVariation(b, rnd) {
    b.heightM *= b.human ? 0.93 + rnd() * 0.13 : 0.96 + rnd() * 0.08;
    if (b._obj) { rnd(); rnd(); rnd(); rnd(); rnd(); }
    else if (b.human && !b.fixedTone) { var sk = rgb(HUMAN_SKINS[(rnd() * HUMAN_SKINS.length) | 0]); b.skin = sk; b.skin2 = mul(sk, 0.74);
      if (!b.cyborg) b.eyeColor = ['#5b4632', '#3b2a1c', '#4a6b8a', '#5d7a4a', '#2e2218', '#6b6f78'][(rnd() * 6) | 0]; else rnd();
      if (rnd() < 0.3) b.build = ['slim', 'average', 'heavy'][(rnd() * 3) | 0]; else rnd();
      if (b.outfitColor) b.outfitColor = jitterColor(b.outfitColor, rnd, 0.06, 0.1);
    } else if (!b.human) { var k = 0.93 + rnd() * 0.14; b.skin = mul(rgb(b.skin), k); if (b.skin2) b.skin2 = mul(rgb(b.skin2), k); rnd(); rnd(); rnd(); rnd(); }
  }
  function keyOf(kindOrBody) {
    if (typeof kindOrBody === 'string') return kindOrBody;
    try { return 'o' + U.hash(JSON.stringify(kindOrBody, function (k, v) { return typeof v === 'function' ? undefined : v; })); } catch (e) { return 'o' + Math.random(); }
  }
  function buildPlan(body, rnd, B, rig) {
    var p = body.plan, meta;
    if (p === 'insectoid') { meta = buildInsectoid(body, rnd, B, rig); meta.anim = 'insectoid'; }
    else if (p === 'quadruped') { meta = buildQuadruped(body, rnd, B, rig); meta.anim = 'quadruped'; }
    else if (p === 'cephalopod') { meta = buildCephalopod(body, rnd, B, rig); meta.anim = 'cephalopod'; }
    else if (p === 'floating') { if (has(body, 'glow-core')) { meta = buildEnergy(body, rnd, B, rig); meta.anim = 'energy'; } else { meta = buildDrone(body, rnd, B, rig); meta.anim = 'drone'; } }
    else { meta = buildHumanoid(body, rnd, B, rig); meta.anim = 'humanoid'; meta.plan = p; }
    return meta;
  }

  function Char(kindOrBody, opts) {
    opts = opts || {};
    var body = resolveBody(kindOrBody), seed = opts.seed | 0, key = keyOf(kindOrBody) + '#' + seed + (opts.vary === false ? 'n' : '');
    if (body.plan === 'serpentine-humanoid') ['scales', 'tail', 'claws'].forEach(function (f) { if (!has(body, f)) body.features.push(f); });
    if (body.plan === 'swarm') { body.outfit = 'none'; body.hair = 'none'; body.human = false; }
    var h0 = U.hash(String(body.id) + '/' + seed);
    if (opts.vary !== false) applyVariation(body, U.rng(h0 ^ 0x5bd1e995));
    var ent = GEO[key], B = new Builder(!!ent), rig = new Rig(), meta = buildPlan(body, U.rng(h0 + 17), B, rig);
    var holo = body.plan === 'hologram' || has(body, 'translucent'), swarm = body.plan === 'swarm';
    if (!ent) {
      ent = GEO[key] = { refs: 0, geo: null, pts: null };
      var rp = U.rng(h0 + 99), skinC = rgb(body.skin), acc = rgb(body.accent), s2 = rgb(body.skin2, mul(skinC, 0.7));
      if (swarm) ent.pts = sampleSurface(B, rp, HR.lowPower ? 650 : 1200, [rgb(body.eyeColor, acc), acc, skinC, acc], 0.035, 0.036);
      else { ent.geo = B.build(); ent.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, meta.height * 0.5, 0), meta.height * 0.8 + 0.7); }
      if (meta.sub === 'energy') ent.pts = motesGeometry(rp, HR.lowPower ? 46 : 80, rig.map.body.userData.i, meta.k, [skinC, s2, acc, [1, 1, 1]]);
      if (has(body, 'fade-legs')) { var n = 40, p = new Float32Array(n * 3), bb = new Float32Array(n), r = new Float32Array(n * 4), cc = new Float32Array(n * 3), pi = rig.map.pelvis.userData.i, py = rig.map.pelvis.userData.py;
        for (var i = 0; i < n; i++) { var a = rp() * TAU, rr = Math.sqrt(rp()) * 0.24; p[i * 3] = Math.sin(a) * rr; p[i * 3 + 1] = -py + 0.06 + rp() * 0.25; p[i * 3 + 2] = Math.cos(a) * rr; bb[i] = pi; r[i * 4] = rp(); r[i * 4 + 1] = 1.5 + rp() * 2; r[i * 4 + 2] = 0.03; r[i * 4 + 3] = 0.012 + rp() * 0.02;
          var e = 0.8 + rp(); cc[i * 3] = skinC[0] * e; cc[i * 3 + 1] = skinC[1] * e; cc[i * 3 + 2] = skinC[2] * e; }
        ent.pts = ptsGeo(p, bb, r, cc); }
      if (ent.pts) ent.pts.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, meta.height * 0.5, 0), meta.height * 0.8 + 1);
    }
    ent.refs++;
    this._key = key; this._ent = ent; this.rig = rig; this.meta = meta; this.body = body; this.kind = body.id; this.name = opts.name || '';
    this.uB = boneUniform();
    var sc = opts.scale || 1; this.scale = sc; this.height = meta.height * sc; this.radius = (meta.radius || 0.3) * sc;
    this.group = new THREE.Group(); this.group.name = 'char:' + body.id; this.group.userData.char = this;
    var inner = this.inner = new THREE.Group(); inner.scale.setScalar(sc); this.group.add(inner);
    this.mats = [];
    if (ent.geo) {
      var mat = holo ? holoMaterial(this.uB, rgb(body.skin), meta.sub === 'energy' ? 0.75 : meta.plan === 'cephalopod' ? 0.6 : 0.3, (h0 % 1000) / 1000, meta.sub === 'energy') : solidMaterial(this.uB);
      if (has(body, 'fade-legs')) mat.uniforms.uFadeY.value = meta.legLen * 0.75;
      var fc = meta.face; if (fc && mat.uniforms.uFace) { mat.uniforms.uFace.value.set(fc.ex, fc.ey, fc.ez, fc.hH); mat.uniforms.uFace2.value.set(fc.my, fc.mz, fc.head, fc.flags); mat.uniforms.uNeck.value.set(fc.neck, fc.neckTop); mat.uniforms.uEyeR.value = fc.er; }
      this.mesh = new THREE.Mesh(ent.geo, mat); this.mats.push(mat); inner.add(this.mesh); if (holo) this.mesh.renderOrder = 2;
    }
    if (ent.pts) { var pm = pointsMaterial(this.uB, swarm ? 0 : meta.sub === 'energy' ? 1 : 2, 1); this.points = new THREE.Points(ent.pts, pm); this.points.renderOrder = 3; this.mats.push(pm); inner.add(this.points); }
    if (opts.shadow !== false) { this.shadow = shadowMesh((meta.radius || 0.3) * (meta.plan === 'insectoid' || meta.plan === 'quadruped' ? 1.5 : 1.25) * ((holo || swarm) ? 0.8 : 1), 1); inner.add(this.shadow); }
    this.lod = opts.lod === 'off' ? 'off' : 'auto';
    this.seedF = (h0 % 9973) / 9973;
    this.state = meta.hover || body.plan === 'floating' ? 'float' : 'idle';
    this.w = { walk: 0, talk: 0, sit: 0, work: 0, float: 0 };
    this.moodW = { happy: 0, worried: 0, angry: 0, curious: 0, sad: 0 }; this.mood = 'neutral';
    this.speed = 0; this.spd = 0; this.phase = this.seedF * 6; this.t = this.seedF * 50; this.sayT = 0; this.mouth = 0; this.talkGlow = 0;
    this.lookT = null; this._look = new THREE.Vector3(); this._auto = false; this.lookYaw = 0; this.lookPitch = 0;
    this.fid = { t: 1 + this.seedF * 4, w: this.seedF < 0.5 ? -0.6 : 0.6, wv: 0, gy: 0, gp: 0, gT: 0, gyv: 0, gpv: 0, sh: 0, shv: 0 };
    this.blinkT = 1 + this.seedF * 4; this.blinkP = 0; this.sacT = 0; this.sacX = 0; this.sacY = 0; this._stamp = -1; this._dead = false;
    this._focus = meta.focus || [0, meta.focusY || meta.headY, 0];
    LIVE.push(this);
    this._tick(0.016, true);
  }
  var CP = Char.prototype;
  CP.setState = function (s) { if (s === 'idle' || s === 'walk' || s === 'run' || s === 'talk' || s === 'sit' || s === 'work' || s === 'float') { this.state = s; if (s === 'walk' && this.speed < 0.2) this.speed = 1.3; if (s === 'run' && this.speed < 2.5) this.speed = 3.6; if (s !== 'walk' && s !== 'run') this.speed = 0; } return this; };
  CP.setSpeed = function (v) { this.speed = Math.max(0, +v || 0); return this; };
  CP.lookAt = function (v) { if (v && v.isVector3) { this._look.copy(v); this.lookT = this._look; } else if (v && typeof v.x === 'number') { this._look.set(v.x, v.y || 0, v.z || 0); this.lookT = this._look; } else this.lookT = null; this._auto = false; return this; };
  CP.lookAtPlayer = function (on) { this._auto = on !== false; if (!this._auto) this.lookT = null; return this; };
  CP.say = function (sec) { this.sayT = Math.max(this.sayT, sec == null ? 2.5 : +sec || 0); return this; };
  CP.setMood = function (m) { this.mood = MOODS.indexOf(m) >= 0 ? m : 'neutral'; return this; };
  CP.headPos = function (out) { out = out || new THREE.Vector3(); var f = this.meta.focus; out.set(f ? f[0] : 0, this.meta.headY, f ? f[2] : 0).multiplyScalar(this.scale).applyQuaternion(this.group.quaternion).add(this.group.position); return out; };
  CP.update = function (dt, t) {
    if (this._dead) return;
    var r = HR.renderer, f = r && r.info ? r.info.render.frame : -2;
    if (f === this._stamp && f >= 0) return; this._stamp = f; this._tick(dt);
  };
  CP._tick = function (dt, force) {
    dt = clamp(+dt || 0, 0, 0.1);
    var g = this.group, cam = HR.camera, M = this.meta, w = this.w, i;
    this.t += dt;
    // tillstånd (billigt, alltid)
    if (this.sayT > 0) this.sayT -= dt;
    var talking = this.state === 'talk' || this.sayT > 0, st = this.state;
    this.spd = damp(this.spd, this.speed, 6, dt);
    w.walk = damp(w.walk, this.spd > 0.08 ? 1 : 0, 7, dt); w.talk = damp(w.talk, talking ? 1 : 0, 6, dt);
    w.sit = damp(w.sit, st === 'sit' ? 1 : 0, 4, dt); w.work = damp(w.work, st === 'work' ? 1 : 0, 4, dt); w.float = damp(w.float, st === 'float' ? 1 : 0, 3, dt);
    for (i = 0; i < 5; i++) { var mk = MOODS[i]; this.moodW[mk] = damp(this.moodW[mk], this.mood === mk ? 1 : 0, 4, dt); }
    var stride = M.anim === 'humanoid' ? Math.max(0.5, 4 * M.legLen * 0.97 * Math.sin(clamp(0.2 + 0.19 * this.spd, 0.2, 0.82) * (this._aK || 1))) : M.anim === 'quadruped' ? Math.max(0.4, 4 * M.LU * 2 * Math.sin(clamp(0.22 + this.spd * 0.16, 0, 0.75))) : 1.3 * (M.s || 1);
    this.phase += TAU * this.spd / stride * dt;
    var mo = talking ? (0.25 + 0.75 * Math.abs(Math.sin(this.t * 13.1 + this.seedF * 7)) * Math.abs(Math.sin(this.t * 4.3 + 1))) : 0;
    this.mouth = damp(this.mouth, mo, 22, dt); this.talkGlow = damp(this.talkGlow, talking ? 0.45 + 0.55 * Math.abs(Math.sin(this.t * 9.7)) : 0, 14, dt);
    for (i = 0; i < this.mats.length; i++) this.mats[i].uniforms.uTalk.value = this.talkGlow;
    // LOD
    if (!force && cam && this.lod === 'auto') {
      var e = g.matrixWorld.elements, ce = cam.matrixWorld.elements, dx = e[12] - ce[12], dy = e[13] - ce[13], dz = e[14] - ce[14], d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > 1600) return;
      if (d2 > 36) { var along = -(dx * ce[8] + dy * ce[9] + dz * ce[10]); if (along < -this.height) return; }   // bakom kameran
    }
    // blick
    var ty = 0, tp = 0, tgt = this.lookT;
    if (this._auto && cam) { _v1.setFromMatrixPosition(cam.matrixWorld); if (g.parent) g.parent.worldToLocal(_v1); if (_v1.distanceToSquared(g.position) < 81) { this._look.copy(_v1); tgt = this.lookT = this._look; } else tgt = this.lookT = null; }
    if (tgt) {
      _v2.copy(tgt).sub(g.position); _q1.copy(g.quaternion).invert(); _v2.applyQuaternion(_q1).multiplyScalar(1 / this.scale);
      var f = this._focus, lx = _v2.x - f[0], ly = _v2.y - M.headY, lz = _v2.z - f[2], hd = Math.sqrt(lx * lx + lz * lz);
      ty = Math.atan2(-lx, -lz); tp = Math.atan2(ly, Math.max(0.2, hd));
      if (Math.abs(ty) > 2.2) { ty = 0; tp = 0; } else { ty = clamp(ty, -1.3, 1.3); tp = clamp(tp, -0.6, 0.6); }
    }
    this.lookYaw = damp(this.lookYaw, ty, 5, dt); this.lookPitch = damp(this.lookPitch, tp, 5, dt);
    ANIM[M.anim](this, dt);
    this.rig.root.updateMatrixWorld(true);
    var bones = this.rig.bones, u = this.uB, n = bones.length, o;
    for (i = 0; i < n; i++) { var m = bones[i].matrixWorld.elements; o = i * 12;
      u[o] = m[0]; u[o + 1] = m[4]; u[o + 2] = m[8]; u[o + 3] = m[12]; u[o + 4] = m[1]; u[o + 5] = m[5]; u[o + 6] = m[9]; u[o + 7] = m[13]; u[o + 8] = m[2]; u[o + 9] = m[6]; u[o + 10] = m[10]; u[o + 11] = m[14]; }
  };
  CP.dispose = function () {
    if (this._dead) return; this._dead = true;
    var i = LIVE.indexOf(this); if (i >= 0) LIVE.splice(i, 1);
    if (this.group.parent) this.group.parent.remove(this.group);
    for (i = 0; i < this.mats.length; i++) this.mats[i].dispose();
    var ent = this._ent; if (--ent.refs <= 0) { if (ent.geo) ent.geo.dispose(); if (ent.pts) ent.pts.dispose(); if (GEO[this._key] === ent) delete GEO[this._key]; }
  };
  function make(kindOrBody, opts) {
    try { return new Char(kindOrBody, opts); }
    catch (err) { if (HR.fail) HR.fail('chars.make', err); try { return new Char('human-colonist', opts); } catch (e2) { return dummyChar(); } }
  }
  function dummyChar() { var n = function () { return this; }; return { group: new THREE.Group(), height: 1.7, radius: 0.3, kind: 'none', name: '', body: {}, update: n, setState: n, setSpeed: n, lookAt: n, lookAtPlayer: n, say: n, setMood: n, headPos: function (o) { return (o || new THREE.Vector3()).set(0, 1.6, 0); }, dispose: n }; }

  // ------------------------------------------------------------------ gångare
  function angDiff(a, b) { var d = (b - a) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return d; }
  var WALKERS = [];
  function walker(char, o) {
    o = o || {};
    var g = char.group, W = { moving: false, speed: 0, mode: 'idle' };
    var base = o.speed || 1.3, turn = o.turn || 6, blocked = o.blocked || null, groundAt = o.groundAt || null, avoid = o.avoidPlayer !== false;
    var tx = 0, tz = 0, has = false, cb = null, area = null, wps = null, wi = 0, pause = 0, pmin = 1.5, pmax = 5, getT = null, fdist = 1.6, stuck = 0, yaw = g.rotation.y, idleState = null;
    function pt(p) { return Array.isArray(p) ? { x: p[0], z: p.length > 2 ? p[2] : p[1] } : { x: p.x, z: p.z }; }
    function pick() {
      if (wps && wps.length) { var p; if (W.loop) { wi = (wi + 1) % wps.length; p = wps[wi]; } else { var j = (Math.random() * wps.length) | 0; if (j === wi && wps.length > 1) j = (j + 1) % wps.length; wi = j; p = wps[j]; } tx = p.x; tz = p.z; has = true; }
      else if (area) { for (var k = 0; k < 8; k++) { tx = lerp(area.minX, area.maxX, Math.random()); tz = lerp(area.minZ, area.maxZ, Math.random()); if (!blocked || !blocked(tx, tz)) break; } has = true; }
    }
    W.goTo = function (x, z, onArrive) { W.mode = 'goto'; tx = +x; tz = +z; has = true; cb = onArrive || null; stuck = 0; return W; };
    W.wander = function (a, opt) { opt = opt || {}; W.mode = 'wander'; area = null; wps = null; W.loop = !!opt.loop;
      if (Array.isArray(a)) wps = a.map(pt); else if (a) area = { minX: Math.min(a.minX, a.maxX), maxX: Math.max(a.minX, a.maxX), minZ: Math.min(a.minZ, a.maxZ), maxZ: Math.max(a.minZ, a.maxZ) };
      if (opt.pause) { pmin = opt.pause[0]; pmax = opt.pause[1]; } wi = -1; pause = Math.random() * 1.5; has = false; cb = null; return W; };
    W.follow = function (fn, dist) { W.mode = 'follow'; getT = typeof fn === 'function' ? fn : function () { return fn; }; fdist = dist || 1.6; cb = null; return W; };
    W.stop = function () { W.mode = 'idle'; has = false; cb = null; return W; };
    W.setSpeed = function (v) { base = v; return W; };
    W.update = function (dt) {
      dt = clamp(+dt || 0, 0, 0.1);
      var px = g.position.x, pz = g.position.z, want = 0, spdMax = base;
      if (W.mode === 'follow' && getT) { var tv = getT(); if (tv) { tx = tv.x; tz = tv.z; has = true; } }
      if (W.mode === 'wander' && !has) { pause -= dt; if (pause <= 0) pick(); }
      var dx = tx - px, dz = tz - pz, dist = Math.sqrt(dx * dx + dz * dz), stopAt = W.mode === 'follow' ? fdist : 0.18;
      if (has && dist > stopAt) {
        want = Math.min(spdMax * (W.mode === 'follow' && dist > fdist * 2.5 ? (o.run === false ? 1 : 2.4) : o.run === true ? 2.6 : 1), Math.max(0.35, (dist - stopAt) * 2.5));
      } else if (has && W.mode !== 'follow') { has = false; if (W.mode === 'goto') { W.mode = 'idle'; var f = cb; cb = null; if (f) { try { f(); } catch (e) { if (HR.fail) HR.fail('chars.walker.onArrive', e); } } } else if (W.mode === 'wander') pause = lerp(pmin, pmax, Math.random()); }
      // undvik spelaren
      var hx = dist > 1e-4 ? dx / dist : 0, hz = dist > 1e-4 ? dz / dist : 0;
      var wk = HR.walk;
      if (avoid && wk && wk.active && wk.pos) { var ax = px - wk.pos.x, az = pz - wk.pos.z, ad = Math.sqrt(ax * ax + az * az), R0 = char.radius + (wk.radius || 0.35) + 0.25;
        if (ad < R0 + 0.7 && Math.abs((wk.pos.y || 0) - g.position.y) < 2) {
          var toward = -(hx * ax + hz * az) / (ad || 1);       // >0: vi går mot spelaren
          if (ad < R0 && toward > 0.2 && want > 0) want = 0;
          else if (want > 0 && toward > 0) { var sdx = -az / (ad || 1), sdz = ax / (ad || 1), sgn = (hx * sdx + hz * sdz) >= 0 ? 1 : -1, k = (1 - (ad - R0) / 0.7) * 0.9; hx += sdx * sgn * k; hz += sdz * sgn * k; var hl = Math.sqrt(hx * hx + hz * hz) || 1; hx /= hl; hz /= hl; want *= 0.75; }
        } }
      // håll avstånd till andra gångare i samma rum
      if (want > 0) for (var wi2 = 0; wi2 < WALKERS.length; wi2++) { var ow = WALKERS[wi2]; if (ow === W) continue; var og = ow.char.group; if (og.parent !== g.parent || ow.char._dead) { if (ow.char._dead) { WALKERS.splice(wi2--, 1); } continue; }
        var bx = px - og.position.x, bz = pz - og.position.z, bd2 = bx * bx + bz * bz, rr = char.radius + ow.char.radius + 0.25;
        if (bd2 < rr * rr && bd2 > 1e-6) { var bdd = Math.sqrt(bd2), push = (1 - bdd / rr) * 1.2; if (-(hx * bx + hz * bz) / bdd > 0.3 || bdd < rr * 0.6) { hx += bx / bdd * push - bz / bdd * push * 0.6; hz += bz / bdd * push + bx / bdd * push * 0.6; var hl2 = Math.sqrt(hx * hx + hz * hz) || 1; hx /= hl2; hz /= hl2; } } }
      if (want > 0) { var ty = Math.atan2(-hx, -hz), dy = angDiff(yaw, ty); yaw += dy * (1 - Math.exp(-turn * dt)); want *= clamp(1.25 - Math.abs(dy) * 0.9, 0.05, 1); }
      else if (W.mode === 'follow' && has && dist > 0.05) { yaw += angDiff(yaw, Math.atan2(-dx, -dz)) * (1 - Math.exp(-turn * 0.6 * dt)); }
      W.speed = damp(W.speed, want, want > W.speed ? 4 : 8, dt);
      if (W.speed > 0.02) {
        var fx = -Math.sin(yaw), fz = -Math.cos(yaw), nx = px + fx * W.speed * dt, nz = pz + fz * W.speed * dt;
        if (blocked && blocked(nx, nz)) { if (!blocked(nx, pz)) nz = pz; else if (!blocked(px, nz)) nx = px; else { nx = px; nz = pz; } stuck += dt; if (nx === px && nz === pz) { W.speed = 0; stuck += dt; } }
        else stuck = Math.max(0, stuck - dt * 0.5);
        if (stuck > 1.2) { stuck = 0; if (W.mode === 'wander') { has = false; pause = 0.3 + Math.random(); } else if (W.mode === 'goto') { has = false; W.mode = 'idle'; var f2 = cb; cb = null; if (f2) { try { f2(false); } catch (e3) { } } } }
        g.position.x = nx; g.position.z = nz;
        if (groundAt) { var gy = groundAt(nx, nz); if (gy != null && isFinite(gy)) g.position.y = damp(g.position.y, gy, 12, dt); }
      }
      g.rotation.y = yaw;
      W.moving = W.speed > 0.06;
      char.setSpeed(W.moving ? W.speed : 0);
      if (W.moving) { if (char.state !== 'walk' && char.state !== 'run') { idleState = char.state; char.state = 'walk'; } }
      else if (char.state === 'walk' || char.state === 'run') { char.state = idleState && idleState !== 'walk' && idleState !== 'run' ? idleState : (char.meta && (char.meta.hover || char.body.plan === 'floating') ? 'float' : 'idle'); }
    };
    W.faceTo = function (x, z) { yaw = Math.atan2(-(x - g.position.x), -(z - g.position.z)); return W; };
    W.char = char; W.dispose = function () { var i = WALKERS.indexOf(W); if (i >= 0) WALKERS.splice(i, 1); };
    WALKERS.push(W);
    return W;
  }

  // ------------------------------------------------------------------ porträtt
  var PORT = {}, PQ = [], pumping = false, PR = null;
  function silhouette(cv, body) {
    var x = cv.getContext('2d'), S = cv.width, sk = rgb(body.skin), ac = rgb(body.accent), oc = body.outfit && body.outfit !== 'none' ? rgb(body.outfitColor) : mul(sk, 0.8);
    function css(c, k) { k = k == null ? 1 : k; return 'rgb(' + Math.round(clamp(c[0] * k, 0, 1) * 255) + ',' + Math.round(clamp(c[1] * k, 0, 1) * 255) + ',' + Math.round(clamp(c[2] * k, 0, 1) * 255) + ')'; }
    var gr = x.createRadialGradient(S * 0.5, S * 0.42, S * 0.05, S * 0.5, S * 0.5, S * 0.75); gr.addColorStop(0, css(mix([0.1, 0.13, 0.19], ac, 0.18))); gr.addColorStop(1, '#05070c'); x.fillStyle = gr; x.fillRect(0, 0, S, S);
    var hs = clamp(body.headScale, 0.8, 1.6), hr = S * 0.19 * hs;
    x.fillStyle = css(oc, 0.8); x.beginPath(); x.ellipse(S * 0.5, S * 1.02, S * 0.4, S * 0.3, 0, 0, TAU); x.fill();
    x.fillStyle = css(sk, 0.85); x.beginPath(); x.ellipse(S * 0.5, S * 0.44, hr * 0.82, hr, 0, 0, TAU); x.fill();
    x.fillStyle = has(body, 'almond-eyes') ? '#050608' : css(rgb(body.eyeColor), 1); var er = hr * (has(body, 'almond-eyes') ? 0.3 : 0.1);
    x.beginPath(); x.ellipse(S * 0.5 - hr * 0.36, S * 0.46, er, er * 0.6, 0.35, 0, TAU); x.ellipse(S * 0.5 + hr * 0.36, S * 0.46, er, er * 0.6, -0.35, 0, TAU); x.fill();
  }
  function portraitRig() {
    if (PR) return PR;
    var S = 320, rt = new THREE.WebGLRenderTarget(S, S, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, depthBuffer: true, stencilBuffer: false });
    PR = { S: S, rt: rt, scene: new THREE.Scene(), cam: new THREE.PerspectiveCamera(24, 1, 0.05, 60), buf: new Uint8Array(S * S * 4), clear: new THREE.Color() };
    return PR;
  }
  function renderPortrait(ent) {
    var r = HR.renderer, P = portraitRig(), S = P.S, c = null;
    var prevRT = r.getRenderTarget(), prevA = r.getClearAlpha(), prevAuto = r.autoClear, prevH = SH.uH.value; r.getClearColor(P.clear);
    var xrOn = !!(r.xr && r.xr.enabled && r.xr.isPresenting); if (xrOn) r.xr.enabled = false;   // i VR: rendera porträttet med den vanliga kameran
    try {
      c = new Char(ent.src, { seed: ent.seed, shadow: false, lod: 'off' });
      if (ent.mood) { c.setMood(ent.mood); for (var k in c.moodW) c.moodW[k] = c.mood === k ? 1 : 0; }
      if (c.mesh && c.mesh.material.uniforms.uGain && c.meta.sub === 'energy') c.mesh.material.uniforms.uGain.value = 0.3;
      c.t = 3.1; c.blinkT = 99; c.sacT = 99; c.lookYaw = -0.2; c._tick(0.001, true);
      var yawG = 0.38; c.group.rotation.y = yawG; P.scene.add(c.group);
      var f = c._focus, M = c.meta, fr = (M.focusR || 0.3) * c.scale, fy = (M.focus ? f[1] : (M.focusY || M.headY)) * c.scale;
      _v1.set(f[0] * c.scale, fy, f[2] * c.scale).applyAxisAngle(_v2.set(0, 1, 0), yawG);
      var d = fr / Math.tan(12 * PI / 180);
      P.cam.position.set(_v1.x, _v1.y + fr * 0.2, _v1.z - d); P.cam.lookAt(_v1.x, _v1.y - fr * 0.08, _v1.z); P.cam.updateMatrixWorld(true);
      SH.uH.value = S;
      r.setRenderTarget(P.rt); r.setClearColor(0x000000, 0); r.autoClear = true; r.clear(); r.render(P.scene, P.cam);
      r.readRenderTargetPixels(P.rt, 0, 0, S, S, P.buf);
    } finally {
      if (xrOn) r.xr.enabled = true;
      r.setRenderTarget(prevRT); r.setClearColor(P.clear, prevA); r.autoClear = prevAuto; SH.uH.value = prevH;
      if (c) { P.scene.remove(c.group); c.dispose(); }
    }
    var m = document.createElement('canvas'); m.width = m.height = S; var x = m.getContext('2d'), img = x.createImageData(S, S), o = img.data, b = P.buf, ac = rgb(ent.body.accent), any = 0;
    var c0 = mix([0.11, 0.14, 0.2], ac, 0.2), c1 = [0.02, 0.028, 0.045];
    for (var y = 0; y < S; y++) for (var xx = 0; xx < S; xx++) {
      var si = ((S - 1 - y) * S + xx) * 4, di = (y * S + xx) * 4, a = b[si + 3] / 255, ux = xx / S - 0.5, uy = y / S - 0.42, rr = clamp(Math.sqrt(ux * ux + uy * uy) * 1.7, 0, 1);
      if (a > 0.5) any++;
      o[di] = Math.min(255, lerp(c0[0], c1[0], rr) * 255 * (1 - a) + b[si]); o[di + 1] = Math.min(255, lerp(c0[1], c1[1], rr) * 255 * (1 - a) + b[si + 1]); o[di + 2] = Math.min(255, lerp(c0[2], c1[2], rr) * 255 * (1 - a) + b[si + 2]); o[di + 3] = 255;
    }
    if (any < 50 && ent.body.plan !== 'swarm' && !has(ent.body, 'translucent') && ent.body.plan !== 'hologram') throw new Error('tom porträttbild');
    x.putImageData(img, 0, 0); return m;
  }
  function blit(cv, master) { var x = cv.getContext('2d'); x.imageSmoothingEnabled = true; if (x.imageSmoothingQuality) x.imageSmoothingQuality = 'high'; x.clearRect(0, 0, cv.width, cv.height); x.drawImage(master, 0, 0, cv.width, cv.height); }
  function pump() {
    if (!PQ.length) { pumping = false; return; }
    if (HR.renderer) { var ent = PORT[PQ.shift()];
      if (ent && !ent.master) { try { ent.master = renderPortrait(ent); ent.waiting.forEach(function (cv) { blit(cv, ent.master); }); } catch (err) { ent.failed = true; if (HR.fail && !pump._warned) { pump._warned = true; HR.fail('chars.portrait', err); } } ent.waiting.length = 0; } }
    nextPump();
  }
  // i VR vilar fönstrets requestAnimationFrame (Quest), så porträttkön drivs med en timer där
  function nextPump() { var r = HR.renderer; if (r && r.xr && r.xr.isPresenting) setTimeout(pump, 30); else requestAnimationFrame(pump); }
  function portrait(kindOrBody, size, opts) {
    opts = opts || {}; size = clamp(Math.round(+size || 96), 16, 512);
    var cv = document.createElement('canvas'), px = Math.min(320, Math.round(size * Math.min(2, window.devicePixelRatio || 1)));
    cv.width = cv.height = px; cv.style.width = cv.style.height = size + 'px'; cv.className = 'chars-portrait';
    var key = keyOf(kindOrBody) + '#' + (opts.seed | 0) + '#' + (opts.mood || ''), ent = PORT[key];
    try {
      if (ent && ent.master) { blit(cv, ent.master); return cv; }
      var body = ent ? ent.body : resolveBody(kindOrBody); silhouette(cv, body);
      if (!ent) { ent = PORT[key] = { src: kindOrBody, seed: opts.seed | 0, mood: opts.mood || '', body: body, waiting: [], master: null, failed: false }; PQ.push(key); }
      if (!ent.failed) { ent.waiting.push(cv); if (!pumping) { pumping = true; nextPump(); } }
    } catch (err) { if (HR.fail) HR.fail('chars.portrait', err); }
    return cv;
  }

  // ------------------------------------------------------------------ export + modul
  HR.chars = {
    make: make, walker: walker, portrait: portrait, kinds: kinds,
    body: function (k) { return resolveBody(k); },
    light: LIGHT, resetLight: resetLight,
    count: function () { return LIVE.length; },
    _live: LIVE
  };
  function attached(c) { var o = c.group, sc = HR.scene; while (o) { if (!o.visible) return false; if (o === sc) return true; o = o.parent; } return false; }
  HR.register({
    id: 'chars',
    init: function () { },
    update: function (dt, t) {
      TIME += dt; SH.uTime.value = TIME % 900;
      var r = HR.renderer; if (r && r.domElement) SH.uH.value = r.domElement.height;
      for (var i = LIVE.length - 1; i >= 0; i--) { var c = LIVE[i]; if (attached(c)) c.update(dt, t); }
    }
  });
})();
