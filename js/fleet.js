/* Hyperrealm — fleet.js  (modul-id 'fleet')
   Spelarens flotta som riktiga skepp i rymden: 3D-kroppar för HR.units av kategori ship, fleet och
   alien, formationer runt spelarskeppet, order per skepp, hopp genom maskhål och panelen "Flotta".

   API   HR.fleet = {
           ships()            -> [{ uid, unit, object3D, position (Vector3, levande), command, visible }]
           flagship()         -> unit | null   (störst skepp med rollen flagship, annars störst skepp)
           setPlayerShip(uid) -> bool          uid = enhetens uid, eller null = tillbaka till Lyssnaren.
                                               Ändrar HR.player.speedMul/boostMul multiplikativt (ångras
                                               helt vid byte), sparas i HR.save 'fleet'.
           playerShip()       -> unit | null   (null = Lyssnaren)
           review(on?)        -> bool          utifrånkamera som visar flottan (bara i flygläge)
           displayLength(sizeM) -> längd i världsenheter (världen är hoptryckt: 480 m blir ca 28 enh.)
         }
   Händelser som sänds:
     'fleet:playership' { unit|null, stats, speedMul, boostMul }   spelaren bytte skepp (null = Lyssnaren)
     'fleet:review'     { on }             utifrånkameran slogs på/av (cockpitramen bör gömmas när on)
     'fleet:report'     { unit, entity }   ett utforskande skepp rapporterar från en plats
     'fleet:jump'       { count, reason:'wormhole'|'teleport' }   flottan hoppade efter spelaren
   Lyssnar: 'ready', 'unit:added' / 'unit:removed' / 'unit:command' / 'unit:changed' / 'units:formation',
     'wormhole:enter' / 'wormhole:exit' / 'wormhole:bounce', 'mode', 'build:ship'.
   Order (HR.units.commandsFor): follow/formation = formationsplats (formation är stramare), recall = tätt
     intill skeppet, scan = vid bana runt spelaren, guard/relay = stannar där ordern gavs (unit.target med
     position eller entitets-id gäller annars), mine = parkerar vid närmaste himlakropp, explore = flyger
     själv mellan platser och rapporterar.
   Skala: skeppens verkliga längd (look.sizeM) trycks ihop till världsenheter med 0,6 · m^0,62.
   Ritanrop: 2 per synligt skepp (skrov + ljus/motorer i en egen shader), högst 12 skepp syns (7 på
   telefon), långt bort ritas bara ljusen. Allt är egna procedurella modeller. */
(function () {
  'use strict';
  var HR = window.HR, THREE = HR.THREE, U = HR.util;
  var LOW = !!HR.lowPower, MAXVIS = LOW ? 7 : 12;
  var CATS = { ship: 1, fleet: 1, alien: 1 };
  var FOLLOW = { follow: 1, formation: 1, recall: 1, scan: 1 };
  var ROLE_SV = { scout: 'spanare', miner: 'gruvskepp', carrier: 'bärare', science: 'forskning', flagship: 'flaggskepp', relay: 'relä', guard: 'vakt', harvester: 'samlare', builder: 'byggare', companion: 'följeslagare' };

  var ships = [], byUid = {}, followers = [], inited = false, ready = false, layoutDirty = true;
  var saved = HR.save.get('fleet', null) || {}; if (typeof saved !== 'object') saved = {};
  saved.anchors = saved.anchors || {}; saved.said = saved.said || {};
  var playerUid = saved.ship == null ? null : saved.ship, spF = 1, boF = 1;
  var lys = null;                       // Lyssnaren som eskort / egen kropp i utifrånvyn
  var uTime = { value: 0 }, lastP = new THREE.Vector3(), haveLast = false, inWorm = false, visT = 0, lineup = false;
  var review = { on: false, t: 0, a: 0, R: 80 }, panel = null, panelDirty = true, panelT = 0, saveT = 0, lastReport = -99;
  var v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), q1 = new THREE.Quaternion(), m1 = new THREE.Matrix4();
  var UP = new THREE.Vector3(0, 1, 0), pUp = new THREE.Vector3(), pFwd = new THREE.Vector3(), pRight = new THREE.Vector3();

  function fail(w, e) { try { HR.fail('fleet:' + w, e); } catch (x) {} }
  function persist() { saved.ship = playerUid; HR.save.set('fleet', saved); }
  function bpOf(u) { try { return (HR.build && HR.build.get && HR.build.get(u.bp)) || null; } catch (e) { return null; } }
  function dispLen(m) { return U.clamp(0.6 * Math.pow(Math.max(0.3, +m || 5), 0.62), 1.1, 30); }

  // =====================================================================================
  //  Geometribyggare: delar samlas i två listor (skrov, ljus) och slås ihop till två nät.
  // =====================================================================================
  var G_BOX = keep(new THREE.BoxGeometry(1, 1, 1)), G_SPH = keep(new THREE.SphereGeometry(0.5, 18, 12)), G_LAMP = keep(new THREE.IcosahedronGeometry(0.5, 1)),
      G_DISC = keep(new THREE.CircleGeometry(0.5, 16)), G_PLUME = keep((function () { var g = new THREE.CylinderGeometry(0.03, 0.5, 1, 12, 5, true); g.rotateX(Math.PI / 2); g.translate(0, 0, 0.5); return g; })());
  function keep(g) { g._keep = true; return g; }
  function C(c) { return c instanceof THREE.Color ? c : new THREE.Color(c); }
  function sh(c, k) { var o = C(c).clone(); o.r = Math.min(1.6, o.r * k); o.g = Math.min(1.6, o.g * k); o.b = Math.min(1.6, o.b * k); return o; }
  function mixC(a, b, t) { return C(a).clone().lerp(C(b), t); }
  function fixOut(g) {            // se till att en svarvad yta har normalerna utåt
    var p = g.attributes.position, n = g.attributes.normal, s = 0, i;
    for (i = 0; i < p.count; i++) s += p.getX(i) * n.getX(i) + p.getZ(i) * n.getZ(i);
    if (s < 0) { for (i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); var ix = g.index; if (ix) for (i = 0; i < ix.count; i += 3) { var a = ix.getX(i); ix.setX(i, ix.getX(i + 2)); ix.setX(i + 2, a); } }
    return g;
  }
  function latheG(profile, seg, axis) {   // profile [[läge längs axeln, radie], ...]
    var pts = []; for (var i = 0; i < profile.length; i++) pts.push(new THREE.Vector2(Math.max(profile[i][1], 0.0005), profile[i][0]));
    var g = fixOut(new THREE.LatheGeometry(pts, seg || 20)); if (axis !== 'y') g.rotateX(Math.PI / 2); return g;
  }
  function taperG(w, h, d, fx, fy, ys, bx, by) {    // låda vars främre (−Z) ände krymps med fx, fy; bakre med bx, by
    var g = new THREE.BoxGeometry(w, h, d, 1, 1, 3).toNonIndexed(), p = g.attributes.position;
    for (var i = 0; i < p.count; i++) { var t = 0.5 - p.getZ(i) / d, kx = U.lerp(bx == null ? 1 : bx, fx, t * t), ky = U.lerp(by == null ? 1 : by, fy, t * t); p.setX(i, p.getX(i) * kx); p.setY(i, p.getY(i) * ky + (ys || 0) * t); }
    g.computeVertexNormals(); return g;
  }
  function flatG(g) { var n = g.toNonIndexed(); g.dispose(); n.computeVertexNormals(); return n; }

  function Bld(S) { this.S = S; this.h = []; this.g = []; this.uvk = 12 * Math.pow(S, 0.35) / S; }
  Bld.prototype.put = function (list, geo, x, y, z, c, o) {
    var m = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1);
    if (o && o.r) e.set(o.r[0], o.r[1], o.r[2]); q.setFromEuler(e);
    if (o && o.s != null) { if (typeof o.s === 'number') s.setScalar(o.s); else s.set(o.s[0], o.s[1], o.s[2]); }
    m.compose(new THREE.Vector3(x, y, z), q, s);
    list.push({ g: geo, m: m, c: C(c), k: (o && o.k) || null, s: s });
    return this;
  };
  // --- skrovdelar
  Bld.prototype.box = function (w, h, d, x, y, z, c, r) { return this.put(this.h, G_BOX, x, y, z, c, { s: [w, h, d], r: r }); };
  Bld.prototype.sph = function (rx, ry, rz, x, y, z, c, r) { return this.put(this.h, G_SPH, x, y, z, c, { s: [rx * 2, ry * 2, rz * 2], r: r }); };
  Bld.prototype.cyl = function (r1, r2, len, x, y, z, c, axis, seg, r) {      // r1 = fram/upp, r2 = bak/ned
    var g = new THREE.CylinderGeometry(r1, r2, len, seg || 14); if (axis === 'z' || !axis) g.rotateX(-Math.PI / 2); else if (axis === 'x') g.rotateZ(Math.PI / 2);
    return this.put(this.h, g, x, y, z, c, { r: r });
  };
  Bld.prototype.tor = function (R, r, x, y, z, c, axis, seg, list) {
    var g = new THREE.TorusGeometry(R, r, 8, seg || 28); if (axis === 'y') g.rotateX(Math.PI / 2); else if (axis === 'x') g.rotateY(Math.PI / 2);
    return this.put(list || this.h, g, x, y, z, c, list ? { k: [0, 0, 0] } : null);
  };
  Bld.prototype.lathe = function (profile, c, axis, x, y, z, s, seg, r) { return this.put(this.h, latheG(profile, seg, axis), x || 0, y || 0, z || 0, c, { s: s, r: r }); };
  Bld.prototype.taper = function (w, h, d, fx, fy, x, y, z, c, o) { o = o || {}; return this.put(this.h, taperG(w, h, d, fx, fy, o.ys, o.bx, o.by), x, y, z, c, o); };
  Bld.prototype.geo = function (g, x, y, z, c, o) { return this.put(this.h, g, x, y, z, c, o); };
  // --- ljusdelar (additiva): k = [typ, a, b]  typ 0 fast · 1 blink (a fas, b takt) · 2 flamma · 3 puls (a fas, b takt)
  Bld.prototype.lamp = function (x, y, z, r, c, k) { return this.put(this.g, G_LAMP, x, y, z, c, { s: r * 2, k: k || [0, 0, 0] }); };
  Bld.prototype.gbox = function (w, h, d, x, y, z, c, k, r) { return this.put(this.g, G_BOX, x, y, z, c, { s: [w, h, d], k: k || [0, 0, 0], r: r }); };
  Bld.prototype.gdisc = function (rad, x, y, z, c, k, r) { return this.put(this.g, G_DISC, x, y, z, c, { s: rad * 2, k: k || [0, 0, 0], r: r }); };
  Bld.prototype.ggeo = function (g, x, y, z, c, k, o) { o = o || {}; o.k = k || [0, 0, 0]; return this.put(this.g, g, x, y, z, c, o); };
  Bld.prototype.plume = function (x, y, z, r, len, c) {
    this.put(this.g, G_PLUME, x, y, z, c, { s: [r * 2, r * 2, len], k: [2, len, 0] });
    return this.put(this.g, G_PLUME, x, y, z, mixC(c, 0xffffff, 0.7), { s: [r * 1.1, r * 1.1, len * 0.55], k: [2, len * 0.55, 0] });
  };
  Bld.prototype.engine = function (x, y, z, r, c, len, hull) {      // munstycke + glödskiva + flamma bakåt (+Z)
    this.cyl(r * 0.85, r * 1.15, r * 1.5, x, y, z + r * 0.75, hull || 0x2a2d33, 'z', 14);
    this.gdisc(r * 0.95, x, y, z + r * 1.52, mixC(c, 0xffffff, 0.45), [0, 0, 0]);
    return this.plume(x, y, z + r * 1.5, r * 0.9, len == null ? r * 7 : len, c);
  };
  Bld.prototype.row = function (x0, y0, z0, x1, y1, z1, n, w, h, d, c, seed, k) {     // fönsterrad
    var r = U.rng(seed || 7);
    for (var i = 0; i < n; i++) { var t = n > 1 ? i / (n - 1) : 0.5; if (r() < 0.22) continue; this.gbox(w, h, d, U.lerp(x0, x1, t), U.lerp(y0, y1, t), U.lerp(z0, z1, t), c, k); }
    return this;
  };
  function mergeList(list, glow, uvk) {
    var nv = 0, ni = 0, i, j, it, g;
    for (i = 0; i < list.length; i++) { g = list[i].g; nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
    var pos = new Float32Array(nv * 3), col = new Float32Array(nv * 3), nor = glow ? null : new Float32Array(nv * 3), uv = glow ? null : new Float32Array(nv * 2), ak = glow ? new Float32Array(nv * 3) : null;
    var idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), vo = 0, io = 0, nm = new THREE.Matrix3(), v = new THREE.Vector3();
    for (i = 0; i < list.length; i++) {
      it = list[i]; g = it.g; var p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv, cnt = p.count, su = 1, sv = 1;
      if (!glow) {
        nm.getNormalMatrix(it.m);
        if (!g.boundingBox) g.computeBoundingBox();
        var bb = g.boundingBox, d = [(bb.max.x - bb.min.x) * Math.abs(it.s.x), (bb.max.y - bb.min.y) * Math.abs(it.s.y), (bb.max.z - bb.min.z) * Math.abs(it.s.z)].sort(function (a, b) { return b - a; });
        su = Math.max(0.3, d[0] * uvk); sv = Math.max(0.3, d[1] * uvk);
      }
      for (j = 0; j < cnt; j++) {
        var o = vo + j;
        v.set(p.getX(j), p.getY(j), p.getZ(j)); var lz = v.z; v.applyMatrix4(it.m); pos[o * 3] = v.x; pos[o * 3 + 1] = v.y; pos[o * 3 + 2] = v.z;
        col[o * 3] = it.c.r; col[o * 3 + 1] = it.c.g; col[o * 3 + 2] = it.c.b;
        if (glow) { ak[o * 3] = it.k[0]; ak[o * 3 + 1] = it.k[1]; ak[o * 3 + 2] = it.k[0] === 2 ? lz : it.k[2]; }
        else {
          if (n) { v.set(n.getX(j), n.getY(j), n.getZ(j)).applyMatrix3(nm).normalize(); nor[o * 3] = v.x; nor[o * 3 + 1] = v.y; nor[o * 3 + 2] = v.z; } else nor[o * 3 + 1] = 1;
          if (t) { uv[o * 2] = t.getX(j) * su; uv[o * 2 + 1] = t.getY(j) * sv; }
        }
      }
      if (g.index) { for (j = 0; j < g.index.count; j++) idx[io++] = g.index.getX(j) + vo; } else { for (j = 0; j < cnt; j++) idx[io++] = vo + j; }
      vo += cnt;
    }
    for (i = 0; i < list.length; i++) if (!list[i].g._keep) { list[i].g.dispose(); list[i].g._keep = true; }
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (glow) out.setAttribute('aK', new THREE.BufferAttribute(ak, 3)); else { out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
    out.setIndex(new THREE.BufferAttribute(idx, 1)); out.computeBoundingSphere();
    return out;
  }

  // =====================================================================================
  //  Material
  // =====================================================================================
  var matCache = {};
  function hullMat(kind, tint) {
    var key = kind + (tint || ''); if (matCache[key]) return matCache[key];
    var m = null;
    try {
      var F = HR.fx && HR.fx.mat;
      if (F) { var src = kind === 'alloy' ? F.alienAlloy({ tint: 0xffffff }) : kind === 'organic' ? F.alienOrganic({ tint: 0xffffff }) : kind === 'crystal' ? F.alienCrystal({ tint: tint || 0xffd9a0 }) : F.hull({ tint: 0xffffff }); if (src && src.clone) m = src.clone(); }
    } catch (e) { m = null; }
    if (!m) m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: kind === 'alloy' ? 0.25 : 0.6, metalness: kind === 'alloy' ? 0.9 : 0.3 });
    m.vertexColors = true; m.side = THREE.DoubleSide; m.name = 'fleet:' + key;
    return (matCache[key] = m);
  }
  var GLOW_VS = 'attribute vec3 aK; uniform float uTime; uniform float uThr; uniform float uFade; uniform float uSeed; varying vec3 vC;\n' +
    'void main(){ vec3 p = position; float k = aK.x; float I = 1.0;\n' +
    ' if (k > 1.5 && k < 2.5) { float th = 0.22 + 0.78 * uThr; p.z -= aK.z * aK.y * (1.0 - th); float fl = 0.84 + 0.16 * sin(uTime * 33.0 + aK.z * 11.0 + uSeed * 5.0); I = pow(max(0.0, 1.0 - aK.z), 1.7) * (0.3 + 1.0 * uThr) * fl; }\n' +
    ' else if (k > 0.5 && k < 1.5) { I = step(fract(uTime * aK.z + aK.y + uSeed), 0.13) * 1.7 + 0.05; }\n' +
    ' else if (k > 2.5) { I = 0.6 + 0.4 * sin(uTime * aK.z + aK.y * 6.2832 + uSeed); }\n' +
    ' vC = color * I * uFade; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }';
  var GLOW_FS = 'varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }';
  function glowMat(seed) {
    return new THREE.ShaderMaterial({ uniforms: { uTime: uTime, uThr: { value: 0.3 }, uFade: { value: 1 }, uSeed: { value: seed || 0 } }, vertexShader: GLOW_VS, fragmentShader: GLOW_FS,
      vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  }
  var flashTex = null;
  function getFlashTex() {
    if (flashTex) return flashTex;
    var c = document.createElement('canvas'); c.width = c.height = 128; var x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.1, 'rgba(255,255,255,.8)'); g.addColorStop(0.3, 'rgba(255,255,255,.2)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    x.globalCompositeOperation = 'lighter'; var l = x.createLinearGradient(0, 0, 128, 0); l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(0.5, 'rgba(255,255,255,.9)'); l.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = l; x.fillRect(0, 62, 128, 4); x.save(); x.translate(64, 64); x.rotate(Math.PI / 2); x.translate(-64, -64); x.fillRect(0, 63, 128, 2); x.restore();
    return (flashTex = new THREE.CanvasTexture(c));
  }
  var flashes = [];
  function flash(pos, size, color) {
    var f = null, i;
    for (i = 0; i < flashes.length; i++) if (flashes[i].t >= 1) { f = flashes[i]; break; }
    if (!f) { if (flashes.length >= 6) return; var sm = new THREE.SpriteMaterial({ map: getFlashTex(), color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }); f = { s: new THREE.Sprite(sm), t: 1, size: 1 }; f.s.visible = false; HR.scene.add(f.s); flashes.push(f); }
    f.t = 0; f.size = size; f.s.position.copy(pos); f.s.material.color.set(color || 0xbfe0ff); f.s.visible = true;
  }

  // =====================================================================================
  //  Skeppsmodeller. Nos mot −Z, +Y upp, mått i meter (S = look.sizeM = längd).
  // =====================================================================================
  var RED = 0xff3020, GRN = 0x30ff60, WHT = 0xffffff, DARK = 0x24272d;
  var DESIGN = {};
  DESIGN.skyttel = function (b, S, c, g) {
    var k = S / 9;
    b.taper(4.2 * k, 1.7 * k, 7.6 * k, 0.28, 0.4, 0, 0, -0.3 * k, c, { ys: -0.25 * k });
    b.taper(2.8 * k, 0.9 * k, 4.6 * k, 0.45, 0.5, 0, 0.95 * k, 0.9 * k, sh(c, 0.8));
    b.sph(1.15 * k, 0.6 * k, 1.6 * k, 0, 0.62 * k, -1.75 * k, 0x101722);
    b.gbox(1.5 * k, 0.07 * k, 0.5 * k, 0, 0.98 * k, -2.0 * k, mixC(g, WHT, 0.3), [0, 0, 0], [0.5, 0, 0]);
    for (var s = -1; s <= 1; s += 2) {
      b.taper(2.6 * k, 0.16 * k, 3.0 * k, 0.25, 1, s * 3.2 * k, -0.35 * k, 1.5 * k, sh(c, 0.85), { r: [0, 0, -s * 0.16] });
      b.box(0.14 * k, 1.2 * k, 1.5 * k, s * 4.35 * k, 0.1 * k, 2.2 * k, 0xe8792a, [0, 0, -s * 0.2]);
      b.lamp(s * 4.5 * k, 0.75 * k, 2.2 * k, 0.15 * k, s < 0 ? RED : GRN, [1, s < 0 ? 0 : 0.5, 0.9]);
      b.box(0.14 * k, 0.75 * k, 0.14 * k, s * 1.45 * k, -1.15 * k, 1.6 * k, DARK); b.box(0.26 * k, 0.09 * k, 1.5 * k, s * 1.45 * k, -1.52 * k, 1.6 * k, DARK);
      for (var t = -1; t <= 1; t += 2) b.engine(s * 0.95 * k, 0.12 * k + t * 0.42 * k, 3.3 * k, 0.36 * k, g, 3.4 * k);
    }
    b.box(4.25 * k, 0.22 * k, 0.5 * k, 0, 0.3 * k, 1.0 * k, 0xe8792a);
    b.box(0.14 * k, 0.7 * k, 0.14 * k, 0, -1.0 * k, -2.4 * k, DARK); b.box(0.24 * k, 0.09 * k, 1.0 * k, 0, -1.38 * k, -2.4 * k, DARK);
    b.lamp(0, 1.5 * k, 1.6 * k, 0.13 * k, WHT, [1, 0.25, 0.7]);
  };
  DESIGN.ljussegelsond = function (b, S, c, g) {
    var n = 10, sg = new THREE.PlaneGeometry(S, S, n, n), p = sg.attributes.position, i;
    for (i = 0; i < p.count; i++) { var x = p.getX(i) / (S / 2), y = p.getY(i) / (S / 2); p.setZ(i, (x * x + y * y) * S * 0.045 + Math.sin(x * 9) * Math.sin(y * 9) * S * 0.004); }
    sg.computeVertexNormals(); sg.rotateZ(Math.PI / 4);
    b.geo(sg, 0, 0, 0, sh(c, 1.15));
    var L = S * 0.7071;
    b.cyl(0.02 * S, 0.02 * S, L * 2, 0, 0, 0.012 * S, 0x6a7078, 'x', 6); b.cyl(0.02 * S, 0.02 * S, L * 2, 0, 0, 0.012 * S, 0x6a7078, 'y', 6);
    b.box(0.07 * S, 0.07 * S, 0.02 * S, 0, 0, -0.03 * S, 0x22262d);
    b.lamp(0, 0, -0.05 * S, 0.03 * S, g, [3, 0, 2.5]);
    b.gdisc(0.34 * S, 0, 0, -0.012 * S, sh(g, 0.16), [3, 0.3, 0.7]);
    for (i = 0; i < 4; i++) { var a = i * Math.PI / 2; b.lamp(Math.cos(a) * L, Math.sin(a) * L, 0.05 * S, 0.016 * S, i % 2 ? g : WHT, [1, i * 0.25, 0.6]); }
  };
  DESIGN.jonspanare = function (b, S, c, g) {
    var k = S / 14;
    b.lathe([[-7 * k, 0.02], [-6.2 * k, 0.28 * k], [-4.6 * k, 0.62 * k], [-1.5 * k, 0.8 * k], [1.2 * k, 0.7 * k], [1.6 * k, 0.35 * k], [4.6 * k, 0.3 * k], [5.0 * k, 0.75 * k], [6.2 * k, 0.85 * k]], c, 'z', 0, 0, 0, null, 14);
    for (var i = 0; i < 5; i++) b.tor(0.42 * k, 0.05 * k, 0, 0, (1.9 + i * 0.62) * k, sh(c, 0.6), 'z', 10);
    for (var s = -1; s <= 1; s += 2) {
      b.box(5.2 * k, 0.05 * k, 1.5 * k, s * 3.5 * k, 0, 0.2 * k, 0x15254f);
      b.box(5.2 * k, 0.07 * k, 0.07 * k, s * 3.5 * k, 0, 0.2 * k, 0xb9c2cc); b.box(0.06 * k, 0.07 * k, 1.5 * k, s * 2.2 * k, 0, 0.2 * k, 0xb9c2cc); b.box(0.06 * k, 0.07 * k, 1.5 * k, s * 4.4 * k, 0, 0.2 * k, 0xb9c2cc);
      b.gbox(5.0 * k, 0.02 * k, 1.36 * k, s * 3.5 * k, 0.04 * k, 0.2 * k, 0x0a1a55, [0, 0, 0]);
      b.lamp(s * 6.1 * k, 0, 0.2 * k, 0.1 * k, s < 0 ? RED : GRN, [1, s < 0 ? 0 : 0.5, 0.8]);
    }
    b.lathe([[0, 0.02], [0.12 * k, 0.5 * k], [0.4 * k, 0.95 * k], [0.46 * k, 1.0 * k]], sh(c, 1.05), 'y', 0, 1.05 * k, -3.2 * k, null, 16, [-0.6, 0, 0]);
    b.cyl(0.05 * k, 0.05 * k, 0.9 * k, 0, 0.75 * k, -3.0 * k, 0x6a7078, 'y', 6);
    b.lamp(0, 1.5 * k, -3.6 * k, 0.07 * k, g, [3, 0, 3]);
    b.cyl(0.03 * k, 0.03 * k, 2.4 * k, 0, -0.9 * k, -4.2 * k, 0x8a9199, 'y', 5, [0.5, 0, 0]);
    b.tor(0.6 * k, 0.07 * k, 0, 0, 6.25 * k, g, 'z', 16, b.g);
    b.gdisc(0.55 * k, 0, 0, 6.26 * k, mixC(g, WHT, 0.5), [0, 0, 0]);
    b.plume(0, 0, 6.25 * k, 0.45 * k, 7 * k, g);
  };
  DESIGN.gruvpram = function (b, S, c, g) {
    var k = S / 60, y = 0xd8a520, i, s;
    b.box(20 * k, 4 * k, 44 * k, 0, -5 * k, 2 * k, sh(c, 0.75));                               // köl/ram
    for (i = 0; i < 3; i++) {                                                                // tre malmfickor
      var z = (-11 + i * 12) * k;
      b.taper(18 * k, 10 * k, 10.5 * k, 1, 1, 0, 2 * k, z, c, { by: 1 });
      b.box(16 * k, 0.6 * k, 8.6 * k, 0, 7.05 * k, z, 0x17130d);
      for (var j = 0; j < 5; j++) { var rr = U.rng('ore' + i + j); b.sph((2 + rr() * 2) * k, (1.2 + rr()) * k, (2 + rr() * 2) * k, (rr() - 0.5) * 11 * k, 7.2 * k, z + (rr() - 0.5) * 5 * k, j % 2 ? 0x6b5c48 : 0x8a7f72); }
      b.box(18.6 * k, 1.0 * k, 0.9 * k, 0, 7 * k, z - 5.3 * k, y); b.box(18.6 * k, 1.0 * k, 0.9 * k, 0, 7 * k, z + 5.3 * k, 0x1c1c1c);
    }
    b.taper(14 * k, 7 * k, 9 * k, 0.75, 0.6, 0, 6.5 * k, 23 * k, sh(c, 1.25), { ys: 0 });       // styrhytt bak
    b.gbox(10 * k, 1.3 * k, 0.3 * k, 0, 7.6 * k, 18.6 * k, 0xffe9b0, [0, 0, 0], [-0.25, 0, 0]);
    b.box(22 * k, 2 * k, 3 * k, 0, -2 * k, -19 * k, y);
    for (s = -1; s <= 1; s += 2) {                                                           // gripklor fram
      b.box(2 * k, 2 * k, 12 * k, s * 7 * k, 0, -24 * k, y, [0.22, s * 0.12, 0]);
      b.box(1.6 * k, 1.6 * k, 8 * k, s * 5.2 * k, -3.2 * k, -30.5 * k, sh(c, 0.6), [-0.75, s * 0.35, 0]);
      b.cyl(1.4 * k, 1.4 * k, 2.6 * k, s * 7.9 * k, 1.4 * k, -29.5 * k, DARK, 'x', 10);
      b.lamp(s * 6 * k, 2.6 * k, -19 * k, 0.9 * k, 0xffd9a0, [0, 0, 0]);
      b.lamp(s * 10.4 * k, 7.6 * k, -16 * k, 0.5 * k, 0xffa020, [1, s < 0 ? 0 : 0.5, 1.1]);
      for (i = -1; i <= 1; i += 2) b.engine(s * 7.5 * k, (-2 + i * 4.2) * k, 26 * k, 2.6 * k, g, 15 * k);
      b.box(1 * k, 1 * k, 44 * k, s * 10 * k, -2.4 * k, 2 * k, DARK);
    }
    b.lamp(0, -4 * k, -21 * k, 1.3 * k, mixC(g, WHT, 0.6), [0, 0, 0]);
    b.cyl(0.25 * k, 0.25 * k, 7 * k, 4 * k, 13 * k, 24 * k, 0x8a9199, 'y', 5); b.lamp(4 * k, 16.6 * k, 24 * k, 0.4 * k, RED, [1, 0.2, 0.8]);
  };
  DESIGN.forskningsskepp = function (b, S, c, g) {
    var k = S / 80, i, s;
    b.lathe([[-38 * k, 0.1], [-36 * k, 3 * k], [-30 * k, 5 * k], [-18 * k, 5.2 * k], [-17 * k, 3 * k], [-6 * k, 3 * k], [-5 * k, 5.6 * k], [10 * k, 5.6 * k], [11 * k, 3.2 * k], [24 * k, 3.2 * k], [25 * k, 6 * k], [34 * k, 6.4 * k], [36 * k, 4 * k]], c, 'z', 0, 0, 0, null, 18);
    b.sph(7.5 * k, 7.5 * k, 7.5 * k, 0, 0, -11.5 * k, sh(c, 1.05));                              // labbklot
    b.tor(7.6 * k, 0.5 * k, 0, 0, -11.5 * k, 0x3b6fa8, 'z', 24); b.tor(7.6 * k, 0.5 * k, 0, 0, -11.5 * k, 0x3b6fa8, 'y', 24);
    for (i = 0; i < 4; i++) b.tor(3.6 * k, 0.45 * k, 0, 0, (13 + i * 3) * k, sh(c, 0.7), 'z', 14);
    b.cyl(0.8 * k, 1.1 * k, 16 * k, 0, 11 * k, 3 * k, sh(c, 0.75), 'y', 8);                      // mast + stor antenn
    b.lathe([[0, 0.3 * k], [1.5 * k, 8 * k], [4.2 * k, 14 * k], [7.5 * k, 19 * k], [7.9 * k, 19.3 * k]], sh(c, 1.1), 'y', 0, 19 * k, 3 * k, null, 28, [-0.95, 0, 0]);
    b.cyl(0.25 * k, 0.25 * k, 13 * k, 0, 23.6 * k, -3.4 * k, 0x8a9199, 'y', 5, [-0.95, 0, 0]);
    b.lamp(0, 27.5 * k, -8.6 * k, 0.9 * k, g, [3, 0, 2]);
    for (s = -1; s <= 1; s += 2) {
      b.box(30 * k, 0.3 * k, 9 * k, s * 21 * k, 0, 17.5 * k, 0x14244e); b.box(30 * k, 0.5 * k, 0.5 * k, s * 21 * k, 0, 17.5 * k, 0xb9c2cc);
      for (i = 0; i < 4; i++) b.box(0.4 * k, 0.5 * k, 9 * k, s * (9 + i * 8) * k, 0, 17.5 * k, 0xb9c2cc);
      b.gbox(29 * k, 0.1 * k, 8.4 * k, s * 21 * k, 0.26 * k, 17.5 * k, 0x08164a, [0, 0, 0]);
      b.lamp(s * 36.4 * k, 0, 17.5 * k, 0.6 * k, s < 0 ? RED : GRN, [1, s < 0 ? 0 : 0.5, 0.8]);
      b.engine(s * 3.4 * k, 0, 35.4 * k, 2.3 * k, g, 20 * k);
      b.row(s * 5.3 * k, 1.2 * k, -29 * k, s * 5.45 * k, 1.2 * k, -19 * k, 7, 0.25 * k, 0.8 * k, 0.9 * k, 0xfff0c8, 11 + s);
      b.row(s * 5.75 * k, 1.5 * k, -3.5 * k, s * 5.75 * k, 1.5 * k, 9 * k, 9, 0.25 * k, 0.8 * k, 0.9 * k, 0xfff0c8, 21 + s);
      b.cyl(0.12 * k, 0.12 * k, 14 * k, s * 2 * k, -9 * k, -30 * k, 0x8a9199, 'y', 5, [0.5, 0, s * 0.3]);
    }
    b.gbox(4 * k, 1.2 * k, 0.4 * k, 0, 2.6 * k, -35.6 * k, 0xbfe6ff, [0, 0, 0], [-0.6, 0, 0]);
    b.lamp(0, -7 * k, 30 * k, 0.6 * k, WHT, [1, 0.3, 0.7]);
  };
  DESIGN.hangarskepp = function (b, S, c, g) {
    var k = S / 220, i, s, lo = sh(c, 0.7), hi = sh(c, 1.25);
    b.taper(64 * k, 24 * k, 150 * k, 1, 1, 0, 0, 20 * k, c);                                       // huvudskrov
    b.taper(64 * k, 24 * k, 56 * k, 0.32, 0.4, 0, 0, -83 * k, c, { ys: 5 * k });                    // bog
    b.box(70 * k, 2.2 * k, 196 * k, 0, 12.6 * k, 0, lo);                                         // flygdäck
    b.box(30 * k, 8 * k, 120 * k, 0, -15 * k, 22 * k, lo);                                        // köl
    b.taper(40 * k, 20 * k, 26 * k, 1, 1, 0, 0, 104 * k, lo, { bx: 0.8, by: 0.8 });
    for (s = -1; s <= 1; s += 2) {
      for (i = 0; i < 3; i++) {                                                               // hangarportar i sidan
        var z = (-22 + i * 38) * k;
        b.box(1.4 * k, 12.4 * k, 26 * k, s * 32 * k, -1 * k, z, 0x0b0d11);
        b.gbox(0.5 * k, 10 * k, 23 * k, s * 32.9 * k, -1 * k, z, sh(g, 0.55), [3, i * 0.2, 1.2]);
        b.gbox(0.8 * k, 0.9 * k, 26 * k, s * 33 * k, 5.6 * k, z, mixC(g, WHT, 0.4), [0, 0, 0]);
        b.box(3 * k, 14 * k, 3 * k, s * 32.4 * k, -1 * k, z + 15 * k, hi);
      }
      b.row(s * 32.3 * k, 8.6 * k, -50 * k, s * 32.3 * k, 8.6 * k, 92 * k, 34, 0.5 * k, 1.1 * k, 1.8 * k, 0xfff0c8, 31 + s);
      b.row(s * 32.3 * k, -8.6 * k, -44 * k, s * 32.3 * k, -8.6 * k, 92 * k, 30, 0.5 * k, 1.1 * k, 1.8 * k, 0xfff0c8, 41 + s);
      b.row(s * 30 * k, 13.9 * k, -92 * k, s * 30 * k, 13.9 * k, 94 * k, 20, 1.2 * k, 0.5 * k, 1.2 * k, s < 0 ? RED : GRN, 51 + s, [1, 0, 0.5]);
      for (i = -1; i <= 1; i += 2) b.engine(s * 11 * k, i * 5 * k, 115 * k, 4.6 * k, g, 34 * k);
      b.box(8 * k, 4 * k, 40 * k, s * 36 * k, -9 * k, 60 * k, lo);
      b.lamp(s * 36 * k, 12 * k, -96 * k, 1.5 * k, s < 0 ? RED : GRN, [1, s < 0 ? 0 : 0.5, 0.7]);
    }
    b.row(0, 13.9 * k, -92 * k, 0, 13.9 * k, 90 * k, 26, 1.4 * k, 0.4 * k, 3.6 * k, mixC(g, WHT, 0.5), 3, [1, 0.5, 0.25]);   // däckets mittlinje
    b.taper(12 * k, 20 * k, 34 * k, 0.7, 0.8, 24 * k, 23 * k, 44 * k, hi);                          // ö/torn
    b.box(14 * k, 4 * k, 16 * k, 24 * k, 34.5 * k, 46 * k, c);
    b.gbox(14.4 * k, 1.5 * k, 12 * k, 24 * k, 35 * k, 44 * k, 0xcfeaff, [0, 0, 0]);
    b.row(17.7 * k, 22 * k, 32 * k, 17.7 * k, 22 * k, 58 * k, 8, 0.4 * k, 1.2 * k, 1.6 * k, 0xfff0c8, 77);
    b.cyl(0.5 * k, 0.8 * k, 22 * k, 24 * k, 47 * k, 50 * k, 0x8a9199, 'y', 6); b.lamp(24 * k, 58.6 * k, 50 * k, 1.3 * k, RED, [1, 0.1, 0.6]);
    b.lathe([[0, 0.2 * k], [1 * k, 4 * k], [3 * k, 6.5 * k]], hi, 'y', 24 * k, 38 * k, 36 * k, null, 14, [-0.5, 0, 0]);
  };
  DESIGN.flaggskepp = function (b, S, c, g) {
    var k = S / 480, i, s, lo = sh(c, 0.62), mid = sh(c, 0.82);
    b.taper(92 * k, 34 * k, 330 * k, 0.07, 0.16, 0, 0, -70 * k, c, { ys: -6 * k });                 // lång kil
    b.taper(60 * k, 22 * k, 250 * k, 0.1, 0.3, 0, 18 * k, -20 * k, mid, { ys: -8 * k });             // ryggås
    b.taper(40 * k, 20 * k, 200 * k, 0.15, 0.4, 0, -20 * k, -10 * k, lo, { ys: 6 * k });              // buk
    b.taper(92 * k, 34 * k, 130 * k, 1, 1, 0, 0, 160 * k, c, { bx: 0.6, by: 0.75 });                 // akter
    b.box(26 * k, 12 * k, 150 * k, 0, 0, 165 * k, lo);
    // ringdrift
    var R = 118 * k;
    b.tor(R, 9 * k, 0, 0, 150 * k, mid, 'z', 44);
    b.tor(R - 8.6 * k, 2.6 * k, 0, 0, 150 * k, sh(g, 1.1), 'z', 44, b.g);
    b.tor(R + 8.6 * k, 1.2 * k, 0, 0, 150 * k, sh(g, 0.6), 'z', 44, b.g);
    for (i = 0; i < 4; i++) { var a = Math.PI / 4 + i * Math.PI / 2; b.box(8 * k, R * 0.82, 14 * k, Math.cos(a) * R * 0.6, Math.sin(a) * R * 0.6, 150 * k, lo, [0, 0, a - Math.PI / 2]); b.lamp(Math.cos(a) * (R + 11 * k), Math.sin(a) * (R + 11 * k), 150 * k, 2.6 * k, WHT, [1, i * 0.25, 0.5]); }
    for (i = 0; i < 12; i++) { var a2 = i / 12 * Math.PI * 2; b.gbox(3 * k, 3 * k, 12 * k, Math.cos(a2) * (R - 3 * k), Math.sin(a2) * (R - 3 * k), 159.6 * k, mixC(g, WHT, 0.5), [3, i / 12, 3]); }
    // brygga
    b.taper(30 * k, 26 * k, 60 * k, 0.5, 0.55, 0, 40 * k, 95 * k, c, { ys: -4 * k });
    b.box(40 * k, 7 * k, 30 * k, 0, 55 * k, 100 * k, mid);
    b.gbox(40.6 * k, 2.4 * k, 26 * k, 0, 56 * k, 98 * k, 0xd8ecff, [0, 0, 0]);
    b.gbox(24 * k, 2 * k, 1 * k, 0, 44 * k, 66.5 * k, 0xd8ecff, [0, 0, 0], [-0.2, 0, 0]);
    b.cyl(0.8 * k, 1.4 * k, 40 * k, 0, 78 * k, 108 * k, 0x8a9199, 'y', 6); b.lamp(0, 99 * k, 108 * k, 2.6 * k, g, [3, 0, 2]);
    // antenn fram
    b.lathe([[0, 0.5 * k], [3 * k, 12 * k], [9 * k, 22 * k], [9.8 * k, 22.6 * k]], sh(c, 1.1), 'y', 0, 30 * k, -40 * k, null, 24, [-0.8, 0, 0]);
    b.cyl(1.2 * k, 2 * k, 14 * k, 0, 22 * k, -36 * k, lo, 'y', 8);
    for (s = -1; s <= 1; s += 2) {
      b.gbox(1.5 * k, 9 * k, 70 * k, s * 44.5 * k, -3 * k, 60 * k, sh(g, 0.6), [3, 0.2, 1]);               // hangarslits
      b.box(3 * k, 13 * k, 74 * k, s * 43.6 * k, -3 * k, 60 * k, 0x0b0d11);
      b.taper(14 * k, 10 * k, 180 * k, 0.2, 0.4, s * 34 * k, -24 * k, 70 * k, lo);                       // kölar
      b.row(s * 8 * k, 4 * k, -225 * k, s * 44 * k, 9 * k, -30 * k, 34, 0.8 * k, 1.3 * k, 2.6 * k, 0xfff0c8, 61 + s);
      b.row(s * 9 * k, -4 * k, -215 * k, s * 45 * k, -9 * k, -20 * k, 28, 0.8 * k, 1.3 * k, 2.6 * k, 0xfff0c8, 71 + s);
      b.row(s * 46.6 * k, 10 * k, 0, s * 46.6 * k, 10 * k, 150 * k, 30, 0.8 * k, 1.4 * k, 2.6 * k, 0xfff0c8, 81 + s);
      b.row(s * 27 * k, 30.4 * k, -80 * k, s * 30 * k, 29.4 * k, 60 * k, 22, 1.2 * k, 0.6 * k, 2.4 * k, 0xfff0c8, 91 + s);
      b.engine(s * 26 * k, 0, 226 * k, 11 * k, g, 90 * k);
      b.lamp(s * 47 * k, 0, 96 * k, 2.4 * k, s < 0 ? RED : GRN, [1, s < 0 ? 0 : 0.5, 0.6]);
      b.gbox(1 * k, 1.4 * k, 120 * k, s * 20 * k, 29.6 * k, -40 * k, sh(g, 0.8), [0, 0, 0], [0, s * 0.06, 0]);
    }
    b.engine(0, 0, 240 * k, 15 * k, g, 120 * k);
    b.lamp(0, -1 * k, -236 * k, 2.2 * k, WHT, [1, 0.6, 0.6]);
  };
  // ---- flottenheter
  DESIGN.formationsdator = function (b, S, c, g) {
    var k = S / 0.8, i;
    b.box(0.62 * k, 0.62 * k, 0.62 * k, 0, 0, 0, sh(c, 2.2));
    for (i = 0; i < 4; i++) { var a = i * Math.PI / 2; b.gbox(0.44 * k, 0.44 * k, 0.02 * k, Math.sin(a) * 0.32 * k, 0, Math.cos(a) * 0.32 * k, sh(g, 0.75), [3, i * 0.25, 2], [0, a, 0]); b.box(0.1 * k, 0.1 * k, 0.1 * k, Math.sin(a + 0.785) * 0.46 * k, -0.33 * k, Math.cos(a + 0.785) * 0.46 * k, 0x8a9199); }
    b.box(0.7 * k, 0.05 * k, 0.7 * k, 0, 0.33 * k, 0, 0x8a9199); b.box(0.7 * k, 0.05 * k, 0.7 * k, 0, -0.33 * k, 0, 0x8a9199);
    b.cyl(0.012 * k, 0.02 * k, 0.6 * k, 0.2 * k, 0.65 * k, 0.2 * k, 0xb9c2cc, 'y', 5); b.lamp(0.2 * k, 0.97 * k, 0.2 * k, 0.045 * k, g, [1, 0, 1.2]);
    b.lathe([[0, 0.01 * k], [0.05 * k, 0.12 * k], [0.1 * k, 0.17 * k]], 0xcfd8e3, 'y', -0.15 * k, 0.4 * k, -0.1 * k, null, 10);
  };
  DESIGN.flottrela = function (b, S, c, g) {
    var k = S / 10, R = 4.4 * k, i;
    b.tor(R, 0.34 * k, 0, 0, 0, c, 'z', 36);
    b.tor(R, 0.1 * k, 0, 0, -0.36 * k, g, 'z', 36, b.g);
    b.lathe([[-1.6 * k, 0.3 * k], [-1.2 * k, 0.9 * k], [1.0 * k, 0.9 * k], [1.5 * k, 0.4 * k]], sh(c, 0.85), 'z', 0, 0, 0, null, 12);
    for (i = 0; i < 3; i++) { var a = i * Math.PI * 2 / 3 + 0.5; b.box(0.22 * k, R - 0.6 * k, 0.22 * k, Math.cos(a) * R * 0.56, Math.sin(a) * R * 0.56, 0, 0x8a9199, [0, 0, a - Math.PI / 2]); b.cyl(0.03 * k, 0.05 * k, 1.8 * k, Math.cos(a) * (R + 1.1 * k), Math.sin(a) * (R + 1.1 * k), 0, 0xb9c2cc, 'y', 5, [0, 0, a - Math.PI / 2]); b.lamp(Math.cos(a) * (R + 2.05 * k), Math.sin(a) * (R + 2.05 * k), 0, 0.14 * k, g, [1, i / 3, 1]); }
    b.lathe([[0, 0.05 * k], [0.25 * k, 1.0 * k], [0.7 * k, 1.75 * k], [0.76 * k, 1.8 * k]], sh(c, 1.1), 'z', 0, 0, -2.4 * k, null, 20, [Math.PI, 0, 0]);
    b.cyl(0.07 * k, 0.07 * k, 1.4 * k, 0, 0, -2.6 * k, 0x8a9199, 'z', 6);
    b.lamp(0, 0, -3.4 * k, 0.2 * k, mixC(g, WHT, 0.5), [3, 0, 5]);
    b.gbox(0.06 * k, 0.06 * k, 5 * k, 0, 0, -6 * k, sh(g, 0.5), [3, 0, 5]);
  };
  DESIGN.bransledepa = function (b, S, c, g) {
    var k = S / 40, R = 15 * k, i;
    b.tor(R, 0.9 * k, 0, 0, 0, 0x8a9199, 'y', 40);
    for (i = 0; i < 6; i++) {
      var a = i * Math.PI / 3;
      b.sph(3.4 * k, 3.4 * k, 3.4 * k, Math.cos(a) * R, 0, Math.sin(a) * R, i % 2 ? c : sh(c, 0.8));
      b.tor(3.45 * k, 0.3 * k, Math.cos(a) * R, 0, Math.sin(a) * R, 0x5d6670, 'y', 16);
      b.gbox(0.5 * k, 0.5 * k, 0.5 * k, Math.cos(a) * R, 3.5 * k, Math.sin(a) * R, g, [1, i / 6, 0.5]);
      if (i % 2 === 0) b.box(0.5 * k, 0.5 * k, R - 4 * k, Math.cos(a) * R * 0.5, 0, Math.sin(a) * R * 0.5, 0x6a7078, [0, Math.PI / 2 - a, 0]);
    }
    b.cyl(3 * k, 3 * k, 9 * k, 0, 0, 0, 0xd9dde3, 'y', 14); b.cyl(3.6 * k, 3.6 * k, 1 * k, 0, 4.6 * k, 0, 0x5d6670, 'y', 14);
    b.gdisc(2.2 * k, 0, 5.15 * k, 0, mixC(g, WHT, 0.4), [3, 0, 1.5], [-Math.PI / 2, 0, 0]);
    b.tor(2.8 * k, 0.2 * k, 0, 5.2 * k, 0, 0xffd23f, 'y', 20, b.g);
    for (i = -1; i <= 1; i += 2) { b.box(0.4 * k, 12 * k, 0.4 * k, 0, -10 * k, 0, 0x8a9199); b.box(14 * k, 0.2 * k, 6 * k, i * 7.6 * k, -14 * k, 0, 0x14244e); b.gbox(13.6 * k, 0.1 * k, 5.6 * k, i * 7.6 * k, -13.85 * k, 0, 0x08164a, [0, 0, 0]); }
    b.lamp(0, -16.4 * k, 0, 0.5 * k, RED, [1, 0, 0.7]);
  };
  // ---- alienteknik
  DESIGN.samlarskiva = function (b, S, c, g) {       // Samlarna: mjuk lins med ljuskapslar i kanten och sugöppning under
    var R = S / 2, i;
    b.lathe([[-0.2 * R, 0.02], [-0.19 * R, 0.3 * R], [-0.1 * R, 0.78 * R], [0, R], [0.08 * R, 0.8 * R], [0.2 * R, 0.5 * R], [0.3 * R, 0.24 * R], [0.33 * R, 0.02]], c, 'y', 0, 0, 0, null, 32);
    b.tor(0.5 * R, 0.035 * R, 0, 0.2 * R, 0, sh(c, 0.55), 'y', 28);
    for (i = 0; i < 8; i++) { var a = i * Math.PI / 4; b.sph(0.1 * R, 0.07 * R, 0.1 * R, Math.cos(a) * 0.93 * R, 0, Math.sin(a) * 0.93 * R, sh(c, 0.7)); b.lamp(Math.cos(a) * 1.0 * R, 0, Math.sin(a) * 1.0 * R, 0.07 * R, mixC(g, WHT, 0.35), [1, i / 8, 0.9]); }
    b.tor(0.3 * R, 0.04 * R, 0, -0.2 * R, 0, mixC(g, WHT, 0.3), 'y', 24, b.g);
    b.gdisc(0.27 * R, 0, -0.21 * R, 0, sh(g, 0.5), [3, 0, 2.2], [Math.PI / 2, 0, 0]);
    var cone = new THREE.CylinderGeometry(0.1 * R, 0.5 * R, 0.9 * R, 16, 1, true);
    b.ggeo(cone, 0, -0.66 * R, 0, sh(g, 0.1), [3, 0.5, 2.2]);
    b.lamp(0, 0.34 * R, 0, 0.06 * R, g, [3, 0.2, 1.4]);
  };
  DESIGN.pulskapsel = function (b, S, c, g) {        // Pulsväktarna: sömlös kapsel, blinkar som en pulsar
    var L = S / 2, r = S * 0.19, pr = [], i;
    for (i = 0; i <= 8; i++) { var a = i / 8 * Math.PI / 2; pr.push([-L + r - Math.cos(a) * r + 0, Math.sin(a) * r]); }
    for (i = 8; i >= 0; i--) { var a2 = i / 8 * Math.PI / 2; pr.push([L - r + Math.cos(a2) * r, Math.sin(a2) * r]); }
    b.lathe(pr, sh(c, 1.1), 'z', 0, 0, 0, null, 24);
    var pr2 = pr.map(function (p) { return [p[0] * 1.03, p[1] * 1.1]; });
    b.ggeo(latheG(pr2, 20, 'z'), 0, 0, 0, sh(g, 0.16), [3, 0, 1.2]);
    b.ggeo(new THREE.TorusGeometry(r * 1.02, r * 0.04, 6, 28), 0, 0, 0, mixC(g, WHT, 0.5), [1, 0, 1.4]);
    b.ggeo(new THREE.TorusGeometry(r * 0.9, r * 0.03, 6, 24), 0, 0, -L * 0.62, sh(g, 0.7), [1, 0.06, 1.4]);
    b.ggeo(new THREE.TorusGeometry(r * 0.9, r * 0.03, 6, 24), 0, 0, L * 0.62, sh(g, 0.7), [1, 0.94, 1.4]);
  };
  DESIGN.kvillerring = function (b, S, c, g) {       // Kvillrarna: lekfull ring som flyger genom sig själv
    var R = S * 0.42, i;
    b.tor(R, R * 0.2, 0, 0, 0, c, 'z', 32);
    b.tor(R * 0.78, R * 0.05, 0, 0, 0, mixC(g, WHT, 0.3), 'z', 28, b.g);
    b.tor(R * 1.24, R * 0.025, 0, 0, 0, sh(g, 0.8), 'z', 28, b.g);
    for (i = 0; i < 3; i++) { var a = i * Math.PI * 2 / 3 + 0.5; b.sph(R * 0.16, R * 0.16, R * 0.3, Math.cos(a) * R, Math.sin(a) * R, R * 0.15, sh(c, 1.15)); b.lamp(Math.cos(a) * R, Math.sin(a) * R, R * 0.5, R * 0.1, mixC(g, WHT, 0.5), [1, i / 3, 2.2]); }
    b.gdisc(R * 0.74, 0, 0, 0, sh(g, 0.13), [3, 0, 4]);
    b.plume(0, 0, R * 0.1, R * 0.5, R * 4, sh(g, 0.6));
  };
  DESIGN.asktriangel = function (b, S, c, g) {       // Askflottan: mörk pansrad triangel, röda hörnljus
    var R = S * 0.56, i;
    function tri(r, h) { var t = new THREE.CylinderGeometry(r, r, h, 3, 1); t.rotateY(Math.PI); return flatG(t); }
    function wedge(r0, r1, h) { var t = new THREE.CylinderGeometry(r0, r1, h, 3, 1); t.rotateY(Math.PI); return flatG(t); }
    b.geo(tri(R, 0.06 * S), 0, 0, 0, sh(c, 1.5));
    b.geo(wedge(R * 0.62, R * 0.9, 0.055 * S), 0, 0.055 * S, 0, sh(c, 1.9));
    b.geo(wedge(R * 0.3, R * 0.55, 0.045 * S), 0, 0.1 * S, R * 0.04, sh(c, 2.4));
    b.geo(wedge(R * 0.88, R * 0.6, 0.05 * S), 0, -0.052 * S, 0, sh(c, 1.2));
    for (i = 0; i < 3; i++) {
      var a = Math.PI + i * Math.PI * 2 / 3, x = Math.sin(a) * R * 0.72, z = Math.cos(a) * R * 0.72;
      b.cyl(0.055 * S, 0.062 * S, 0.02 * S, x, -0.085 * S, z, 0x101014, 'y', 16);
      b.gdisc(0.05 * S, x, -0.097 * S, z, sh(RED, 1.15), [3, i / 3, 1.1], [Math.PI / 2, 0, 0]);
      b.lamp(x, -0.1 * S, z, 0.03 * S, 0xffc0a0, [0, 0, 0]);
      var a2 = a + Math.PI / 3, e = R * 0.5 * 0.985;
      b.gbox(R * 1.45, 0.006 * S, 0.008 * S, Math.sin(a2) * e, 0.031 * S, Math.cos(a2) * e, sh(g, 0.75), [3, i / 3, 0.6], [0, a2, 0]);
      b.box(R * 0.5, 0.012 * S, 0.035 * S, Math.sin(a2) * R * 0.33, 0.085 * S, Math.cos(a2) * R * 0.33, sh(c, 0.8), [0, a2, 0]);
    }
    b.gdisc(0.03 * S, 0, -0.08 * S, 0, sh(RED, 0.5), [3, 0.5, 0.5], [Math.PI / 2, 0, 0]);
    b.gbox(0.06 * S, 0.008 * S, 0.02 * S, 0, 0.123 * S, -R * 0.05, sh(g, 0.9), [0, 0, 0]);
  };
  DESIGN.gryningsskarva = function (b, S, c, g) {    // Gryningsvävarna: kristallskärva med glödande kärna
    var i;
    function shard(r, lf, lb, n) { var a = new THREE.ConeGeometry(r, lf, n, 1, true); a.rotateX(-Math.PI / 2); a.translate(0, 0, -lf / 2); var d = new THREE.ConeGeometry(r, lb, n, 1, true); d.rotateX(Math.PI / 2); d.rotateZ(Math.PI); d.translate(0, 0, lb / 2);
      var all = mergeTwo(a, d); return flatG(all); }
    b.geo(shard(S * 0.16, S * 0.62, S * 0.38, 5), 0, 0, 0, 0xffffff, { s: [1, 1.5, 1], r: [0, 0, 0.3] });
    b.geo(shard(S * 0.07, S * 0.3, S * 0.2, 4), S * 0.2, S * 0.1, S * 0.08, 0xf4e6d0, { r: [0.1, 0.25, 0.8] });
    b.geo(shard(S * 0.05, S * 0.2, S * 0.16, 4), -S * 0.19, -S * 0.14, -S * 0.02, 0xf4e6d0, { r: [-0.15, -0.3, 0.2] });
    b.geo(shard(S * 0.035, S * 0.14, S * 0.1, 3), -S * 0.1, S * 0.24, S * 0.16, 0xf4e6d0, { r: [0.3, 0.1, 1.3] });
    b.ggeo(shard(S * 0.09, S * 0.4, S * 0.26, 5), 0, 0, 0, sh(g, 0.55), [3, 0, 0.8], { s: [1, 1.5, 1], r: [0, 0, 0.3] });
    b.ggeo(shard(S * 0.185, S * 0.66, S * 0.41, 5), 0, 0, 0, sh(g, 0.1), [3, 0.5, 0.8], { s: [1, 1.5, 1], r: [0, 0, 0.3] });
    b.lamp(0, 0, 0, S * 0.045, mixC(g, WHT, 0.6), [3, 0, 0.8]);
    for (i = 0; i < 3; i++) b.lamp([S * 0.2, -S * 0.19, -S * 0.1][i], [S * 0.1, -S * 0.14, S * 0.24][i], [S * 0.08, -S * 0.02, S * 0.16][i], S * 0.018, mixC(g, WHT, 0.4), [3, 0.3 * i, 1.3]);
  };
  function mergeTwo(a, d) {
    var pa = a.attributes.position, pd = d.attributes.position, n = pa.count + pd.count, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = [], i;
    pos.set(pa.array, 0); pos.set(pd.array, pa.count * 3); uv.set(a.attributes.uv.array, 0); uv.set(d.attributes.uv.array, pa.count * 2);
    for (i = 0; i < a.index.count; i++) idx.push(a.index.getX(i)); for (i = 0; i < d.index.count; i++) idx.push(d.index.getX(i) + pa.count);
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); a.dispose(); d.dispose(); return g;
  }
  DESIGN['gra-spanarskiva'] = function (b, S, c, g) {    // Grey-folklore: slät grå skiva med låg kupol och ett svagt ljus undertill
    var R = S / 2, i;
    b.lathe([[-0.16 * R, 0.02], [-0.15 * R, 0.42 * R], [-0.04 * R, 0.95 * R], [0, R], [0.04 * R, 0.95 * R], [0.12 * R, 0.5 * R], [0.14 * R, 0.4 * R]], c, 'y', 0, 0, 0, null, 36);
    b.lathe([[0.12 * R, 0.42 * R], [0.24 * R, 0.36 * R], [0.34 * R, 0.22 * R], [0.38 * R, 0.02]], sh(c, 0.5), 'y', 0, 0, 0, null, 24);
    b.tor(0.42 * R, 0.02 * R, 0, 0.13 * R, 0, sh(c, 0.6), 'y', 28);
    b.gdisc(0.36 * R, 0, -0.165 * R, 0, sh(g, 0.6), [3, 0, 0.9], [Math.PI / 2, 0, 0]);
    b.lamp(0, -0.17 * R, 0, 0.09 * R, mixC(g, WHT, 0.5), [3, 0, 0.9]);
    for (i = 0; i < 3; i++) { var a = i * Math.PI * 2 / 3; b.sph(0.09 * R, 0.04 * R, 0.09 * R, Math.cos(a) * 0.62 * R, -0.1 * R, Math.sin(a) * 0.62 * R, sh(c, 0.6)); }
    b.ggeo(new THREE.TorusGeometry(0.3 * R, 0.012 * R, 5, 24), 0, 0.3 * R, 0, sh(g, 0.35), [3, 0.4, 0.5], { r: [Math.PI / 2, 0, 0] });
  };
  DESIGN['mantis-kupskepp'] = function (b, S, c, g) {    // Mantis-folklore: vuxet kupskepp med celler, ben och antenner
    var k = S / 160, i, s, hi = sh(c, 1.35), lo = sh(c, 0.7);
    b.sph(34 * k, 15 * k, 46 * k, 0, 0, -20 * k, c);                                  // mantelkropp
    b.sph(20 * k, 12 * k, 24 * k, 0, 6 * k, -52 * k, hi);                             // huvudsköld
    for (i = 0; i < 4; i++) b.sph((26 - i * 4.5) * k, (13 - i * 2) * k, 17 * k, 0, -1 * k, (22 + i * 17) * k, i % 2 ? hi : c);    // bakkroppens segment
    b.sph(4 * k, 4 * k, 9 * k, 0, -2 * k, 82 * k, lo);
    for (s = -1; s <= 1; s += 2) {
      b.sph(40 * k, 3.2 * k, 24 * k, s * 40 * k, 1 * k, -14 * k, lo, [0, s * 0.35, s * 0.1]);          // vinglober
      b.sph(22 * k, 2.2 * k, 12 * k, s * 66 * k, 4 * k, 0, lo, [0, s * 0.7, s * 0.16]);
      for (i = 0; i < 7; i++) {                                                                   // celler på flanken
        var z = (-40 + i * 9.5) * k, x = s * (26 + Math.sin(i * 1.3) * 3) * k, y = (6 + (i % 2) * 4.5) * k;
        b.cyl(4.2 * k, 4.6 * k, 5 * k, x, y, z, lo, 'y', 6, [0, 0, -s * 0.5]);
        b.ggeo(new THREE.CircleGeometry(3.4 * k, 6), x + s * 1.3 * k, y + 2.4 * k, z, sh(g, 0.75), [3, i * 0.13 + (s > 0 ? 0.5 : 0), 1.1], { r: [-Math.PI / 2, 0, -s * 0.5] });
      }
      for (i = 0; i < 3; i++) {                                                                   // sex ben
        var lz = (-30 + i * 22) * k;
        b.cyl(1.2 * k, 2.2 * k, 30 * k, s * 26 * k, -12 * k, lz, lo, 'y', 6, [0.15 * (i - 1), 0, s * 1.0]);
        b.cyl(0.4 * k, 1.2 * k, 34 * k, s * 43 * k, -33 * k, lz + (i - 1) * 5 * k, hi, 'y', 6, [0.2 * (i - 1), 0, -s * 0.35]);
        b.lamp(s * 49 * k, -49 * k, lz + (i - 1) * 8 * k, 1.2 * k, g, [3, i * 0.3, 1.5]);
      }
      b.cyl(0.25 * k, 1.1 * k, 60 * k, s * 12 * k, 14 * k, -92 * k, hi, 'y', 6, [-1.25, 0, -s * 0.22]);   // antenner
      b.lamp(s * 18.5 * k, 23.5 * k, -120 * k, 1.3 * k, g, [1, s > 0 ? 0.5 : 0, 0.8]);
      b.sph(5 * k, 3.4 * k, 7 * k, s * 11 * k, 10 * k, -64 * k, 0x0d1208);                               // ögonkupor
      b.ggeo(G_SPH, s * 11.6 * k, 10.6 * k, -65 * k, sh(g, 0.3), [3, 0, 0.7], { s: [9 * k, 6 * k, 12.5 * k] });
    }
    for (i = 0; i < 5; i++) b.gbox(18 * k, 0.5 * k, 1.2 * k, 0, (13.6 - i * 1.1) * k, (16 + i * 15) * k, sh(g, 0.7), [3, i * 0.2, 1.4]);
    b.gdisc(4 * k, 0, -2 * k, 91.2 * k, sh(g, 0.8), [3, 0, 2]);
    b.plume(0, -2 * k, 90 * k, 4 * k, 50 * k, sh(g, 0.55));
  };
  DESIGN['nordiskt-langskepp'] = function (b, S, c, g) {   // Nordics-folklore: långt ljust skepp med uppsvängda stävar och ett segel av ljus
    var k = S / 190, i, s, gold = mixC(g, 0xffffff, 0.2);
    b.lathe([[-78 * k, 0.4 * k], [-66 * k, 5 * k], [-40 * k, 9.5 * k], [0, 11.5 * k], [40 * k, 9.5 * k], [64 * k, 5.5 * k], [76 * k, 0.6 * k]], c, 'z', 0, 0, 0, [1.25, 0.8, 1], 24);
    b.box(1.2 * k, 5 * k, 140 * k, 0, -9.6 * k, 0, sh(c, 0.75));                                       // köl
    for (s = -1; s <= 1; s += 2) {                                                                  // stävar: fram (−Z) högre än bak
      var n = 6, px = 0, py = 3 * k, pz = s * 70 * k, ang = 0.55;
      for (i = 0; i < n; i++) {
        var len = (s < 0 ? 12 : 8) * k * (1 - i * 0.08), r = (3.4 - i * 0.5) * k, dy = Math.sin(ang) * len, dz = Math.cos(ang) * len * s;
        b.cyl(Math.max(0.4 * k, r - 0.5 * k), r, len * 1.08, px, py + dy / 2, pz + dz / 2, i % 2 ? sh(c, 0.9) : c, 'y', 8, [s * (Math.PI / 2 - ang), 0, 0]);
        py += dy; pz += dz; ang += (s < 0 ? 0.42 : 0.5);
      }
      b.lamp(px, py, pz, 2.2 * k, gold, [3, s < 0 ? 0 : 0.5, 1.2]);
      b.row(s * 13.6 * k, 2.4 * k, -44 * k, s * 13.6 * k, 2.4 * k, 44 * k, 12, 0.6 * k, 4.4 * k, 4.4 * k, sh(gold, 0.95), 5, [3, 0.1, 0.9]);    // ljussköldar längs relingen
      b.box(0.8 * k, 1.2 * k, 100 * k, s * 13.4 * k, 4.6 * k, 0, sh(c, 0.8));
      b.cyl(0.3 * k, 0.3 * k, 46 * k, s * 22 * k, 30 * k, -6 * k, 0xd9d2c0, 'y', 5, [0, 0, -s * 0.95]);                       // rå
    }
    b.cyl(0.9 * k, 1.5 * k, 70 * k, 0, 40 * k, -6 * k, 0xd9d2c0, 'y', 8);                                // mast
    var sail = new THREE.PlaneGeometry(82 * k, 54 * k, 10, 6), p = sail.attributes.position;        // ljussegel
    for (i = 0; i < p.count; i++) { var x = p.getX(i) / (41 * k), y = p.getY(i) / (27 * k); p.setZ(i, -(1 - x * x) * (1 - y * y * 0.6) * 9 * k); p.setX(i, p.getX(i) * (0.72 + 0.28 * (y * 0.5 + 0.5))); }
    b.ggeo(sail, 0, 44 * k, -7 * k, sh(g, 0.3), [3, 0, 0.7]);
    for (i = -2; i <= 2; i++) b.gbox(0.5 * k, 54 * k, 0.5 * k, i * 16 * k, 44 * k, (-7 - (1 - i * i / 6.5) * 9) * k, sh(g, 0.55), [3, 0.15 * i, 0.7], [0, 0, i * -0.06]);
    b.gbox(84 * k, 0.8 * k, 0.8 * k, 0, 71 * k, -7 * k, sh(gold, 0.9), [0, 0, 0]);
    b.taper(14 * k, 5 * k, 50 * k, 0.5, 0.6, 0, 8.6 * k, 4 * k, sh(c, 0.92));                            // däckshus
    b.row(-7.2 * k, 9 * k, -14 * k, -7.2 * k, 9 * k, 26 * k, 9, 0.3 * k, 1 * k, 1.6 * k, 0xfff3d0, 3);
    b.row(7.2 * k, 9 * k, -14 * k, 7.2 * k, 9 * k, 26 * k, 9, 0.3 * k, 1 * k, 1.6 * k, 0xfff3d0, 4);
    b.tor(15 * k, 1.5 * k, 0, 0, 60 * k, sh(c, 0.85), 'z', 28);                                        // ringdrift akter
    b.tor(13.2 * k, 0.6 * k, 0, 0, 60.6 * k, gold, 'z', 28, b.g);
    b.gdisc(12.6 * k, 0, 0, 61 * k, sh(g, 0.16), [3, 0, 3]);
    b.plume(0, 0, 76 * k, 4 * k, 60 * k, g);
  };
  DESIGN.lyssnaren = function (b, S, c, g) {          // reservmodell av spelarens fraktskepp (används om HR.shipModel saknas)
    var k = S / 34, s;
    b.taper(9 * k, 5 * k, 22 * k, 0.5, 0.55, 0, 0, -4 * k, c, { ys: -0.6 * k });
    b.box(10 * k, 5.6 * k, 10 * k, 0, 0, 10 * k, sh(c, 0.8));
    b.gbox(4.4 * k, 0.9 * k, 0.2 * k, 0, 1.0 * k, -14.6 * k, 0xcfeaff, [0, 0, 0], [-0.5, 0, 0]);
    b.lathe([[0, 0.1 * k], [0.5 * k, 2.2 * k], [1.5 * k, 3.6 * k]], sh(c, 1.15), 'y', 0, 4.4 * k, 3 * k, null, 16, [-0.4, 0, 0]);
    b.cyl(0.2 * k, 0.3 * k, 2.4 * k, 0, 3.4 * k, 3 * k, 0x8a9199, 'y', 6);
    for (s = -1; s <= 1; s += 2) { b.cyl(2.2 * k, 2.2 * k, 12 * k, s * 6.4 * k, -0.6 * k, 6 * k, sh(c, 0.7), 'z', 12); b.engine(s * 6.4 * k, -0.6 * k, 12 * k, 1.7 * k, g, 9 * k); b.lamp(s * 8.7 * k, -0.6 * k, 2 * k, 0.3 * k, s < 0 ? RED : GRN, [1, s < 0 ? 0 : 0.5, 0.8]); }
    b.box(9.4 * k, 0.5 * k, 1 * k, 0, 1.2 * k, 2 * k, 0xffb347);
  };
  var DMETA = {      // material, extra skalfaktor för visning, om skeppet ska "ligga plant" (skivor)
    skyttel: { m: 'hull' }, ljussegelsond: { m: 'alloy', mul: 2.6 }, jonspanare: { m: 'hull', mul: 1.15 }, gruvpram: { m: 'hull' }, forskningsskepp: { m: 'hull' }, hangarskepp: { m: 'hull' }, flaggskepp: { m: 'hull' },
    formationsdator: { m: 'hull', mul: 1.0 }, flottrela: { m: 'hull' }, bransledepa: { m: 'hull', flat: 1 },
    samlarskiva: { m: 'alloy', flat: 1, mul: 1.25 }, pulskapsel: { m: 'alloy' }, kvillerring: { m: 'alloy', mul: 1.5, zig: 1 }, asktriangel: { m: 'hull', flat: 1 }, gryningsskarva: { m: 'crystal' },
    'gra-spanarskiva': { m: 'alloy', flat: 1, mul: 1.1 }, 'mantis-kupskepp': { m: 'organic' }, 'nordiskt-langskepp': { m: 'alloy' }, lyssnaren: { m: 'hull' }
  };
  function designFor(bpId, look) {
    if (DESIGN[bpId]) return bpId;
    var s = look && look.shape;      // okända ritningar: välj efter form
    return s === 'disc' ? 'gra-spanarskiva' : s === 'ring' ? 'flottrela' : s === 'triangle' ? 'asktriangel' : s === 'shard' ? 'gryningsskarva' : s === 'tictac' ? 'pulskapsel' : s === 'needle' ? 'jonspanare' : s === 'freighter' ? 'forskningsskepp' : s === 'cube' ? 'formationsdator' : s === 'manta' ? 'mantis-kupskepp' : s === 'quad' ? 'ljussegelsond' : 'skyttel';
  }
  function buildBody(bpId, look, seed) {
    look = look || {};
    var S = Math.max(0.3, +look.sizeM || 10), id = designFor(bpId, look), meta = DMETA[id] || { m: 'hull' };
    var b = new Bld(S), col = look.color || '#cfd8e3', glo = look.glow || '#66d9ff';
    DESIGN[id](b, S, C(col), C(glo));
    var grp = new THREE.Group(), hg = mergeList(b.h, false, b.uvk), gg = mergeList(b.g, true, 1);
    var hull = new THREE.Mesh(hg, hullMat(meta.m, meta.m === 'crystal' ? col : null)), gm = glowMat(seed), glow = new THREE.Mesh(gg, gm);
    glow.renderOrder = 2; grp.add(hull); grp.add(glow);
    var L = dispLen(S) * (meta.mul || 1), ext = Math.max(hg.boundingSphere.radius + hg.boundingSphere.center.length(), 0.001);
    var sc = L / S; grp.scale.setScalar(sc);
    return { group: grp, hull: hull, glow: glow, glowMat: gm, scale: sc, R: ext * sc, Rm: ext, L: L, meta: meta, design: id };
  }
  // ---- Räknarmolnet: ett moln av korn som räknar ihop sig till klot, lins och antenn
  function buildCloud(look, seed) {
    var n = LOW ? 420 : 1100, pos = new Float32Array(n * 3), as = new Float32Array(n * 4), r = U.rng('cloud' + seed), i;
    for (i = 0; i < n; i++) { as[i * 4] = r(); as[i * 4 + 1] = r(); as[i * 4 + 2] = r(); as[i * 4 + 3] = r(); }
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aS', new THREE.BufferAttribute(as, 4));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.3);
    var mat = new THREE.ShaderMaterial({ uniforms: { uTime: uTime, uColor: { value: C(look && look.glow || '#00e5ff') }, uPx: { value: 600 }, uFade: { value: 1 }, uSeed: { value: seed % 17 } },
      vertexShader: 'attribute vec4 aS; uniform float uTime; uniform float uPx; uniform float uFade; uniform float uSeed; uniform vec3 uColor; varying vec3 vC;\n' +
        'void main(){ float a = aS.x * 6.2832, z = aS.y * 2.0 - 1.0, s = sqrt(max(0.0, 1.0 - z * z));\n' +
        ' vec3 sp = vec3(s * cos(a), z, s * sin(a)) * (0.82 + 0.18 * aS.z);\n' +                                    // klot
        ' float rr = sqrt(aS.y); vec3 lens = vec3(rr * cos(a), (aS.z - 0.5) * 0.3 * (1.0 - rr * rr), rr * sin(a));\n' +   // lins
        ' vec3 dish = vec3(rr * cos(a) * 0.95, rr * sin(a) * 0.95, rr * rr * 0.55 - 0.3 + (aS.z - 0.5) * 0.05);\n' +      // antenn
        ' float ph = mod(uTime * 0.07 + uSeed * 0.31, 3.0); float w0 = smoothstep(0.0, 0.25, ph) * (1.0 - smoothstep(1.0, 1.25, ph)); float w1 = smoothstep(1.0, 1.25, ph) * (1.0 - smoothstep(2.0, 2.25, ph)); float w2 = 1.0 - w0 - w1;\n' +
        ' vec3 p = sp * w2 + lens * w0 + dish * w1; p += 0.05 * vec3(sin(uTime * (0.6 + aS.w) + aS.x * 40.0), cos(uTime * (0.5 + aS.z) + aS.y * 40.0), sin(uTime * 0.7 + aS.w * 40.0));\n' +
        ' float ca = cos(uTime * 0.15), sa = sin(uTime * 0.15); p.xz = mat2(ca, -sa, sa, ca) * p.xz;\n' +
        ' vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(uPx * (0.012 + 0.014 * aS.w) / max(0.5, -mv.z), 1.0, 5.0);\n' +
        ' float tw = 0.55 + 0.45 * sin(uTime * (1.5 + aS.z * 3.0) + aS.w * 50.0); vC = mix(uColor, vec3(1.0), 0.25 + 0.4 * aS.w) * tw * uFade; }',
      fragmentShader: 'varying vec3 vC; void main(){ vec2 d = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.1, length(d)); gl_FragColor = vec4(vC * a, 1.0); }',
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    var pts = new THREE.Points(g, mat), grp = new THREE.Group(), L = 4.2; grp.add(pts); grp.scale.setScalar(L);
    return { group: grp, hull: null, glow: pts, glowMat: mat, scale: L, R: L * 1.2, Rm: 1.2, L: L * 2, meta: { m: 'cloud' }, design: 'raknarmoln', cloud: true };
  }
  function lysBody() {
    var body = null;
    try {
      if (HR.shipModel && HR.shipModel.create) {
        var m = HR.shipModel.create({ gear: false, lights: true }), kill = [];
        if (m && m.isObject3D) {
          m.traverse(function (o) { if (o.isLight) kill.push(o); }); kill.forEach(function (o) { if (o.parent) o.parent.remove(o); });
          var len = +HR.shipModel.length || 34, L = dispLen(len), grp = new THREE.Group(); grp.add(m); grp.scale.setScalar(L / len);
          body = { group: grp, hull: m, glow: null, glowMat: null, scale: L / len, R: L * 0.6, Rm: len * 0.6, L: L, meta: { m: 'ext' }, design: 'shipModel', ext: true };
        }
      }
    } catch (e) { body = null; }
    if (!body) body = buildBody('lyssnaren', { sizeM: 34, color: '#b9c0c8', glow: '#66d9ff' }, 3);
    return body;
  }

  // =====================================================================================
  //  Skeppsobjekt
  // =====================================================================================
  var lineupQ = null;
  var ST_OK = 0, ST_IN = 1, ST_OUT = 2, ST_GONE = 3;
  function speedF(stats) { var s = +(stats && stats.speed) || 10; return U.clamp(0.5 + 0.45 * Math.log(s) / Math.LN10, 0.7, 1.8); }
  function makeShip(unit, isLys) {
    var body, look = unit ? unit.look : null;
    try { body = isLys ? lysBody() : (unit.bp === 'raknarmoln' || (look && look.shape === 'tetra' && unit.stats && unit.stats.swarmSize)) ? buildCloud(look, unit.uid) : buildBody(unit.bp, look, (unit.uid * 1.37) % 6.28); }
    catch (e) { fail('build:' + (unit ? unit.bp : 'lys'), e); try { body = buildBody('skyttel', { sizeM: (look && look.sizeM) || 9, color: look && look.color, glow: look && look.glow }, 1); } catch (e2) { return null; } }
    var s = {
      unit: unit, uid: unit ? unit.uid : 'lyssnaren', isLys: !!isLys, body: body, group: body.group, R: body.R, L: body.L, baseScale: body.scale,
      pos: new THREE.Vector3(), vel: new THREE.Vector3(), slot: new THREE.Vector3(), tgt: new THREE.Vector3(), from: new THREE.Vector3(), anchor: null,
      st: ST_GONE, t: 0, timer: 0, show: 0, thr: 0.3, f: speedF(unit ? unit.stats : { speed: 30 }), cmd: unit ? unit.command : 'follow', vis: false, self: false, arrived: false,
      shield: null, beam: null, ex: null, exT: 0, exN: 0, hitT: 2, dist: 0, seed: unit ? (unit.uid * 0.618) % 1 : 0.37, body2: null
    };
    s.group.visible = false; HR.scene.add(s.group);
    return s;
  }
  function disposeShip(s) {
    try {
      if (s.group.parent) s.group.parent.remove(s.group);
      if (s.body.ext) { /* modellen ägs av eva.js: lämna dess material i fred */ }
      else { if (s.body.hull) s.body.hull.geometry.dispose(); if (s.body.glow) s.body.glow.geometry.dispose(); if (s.body.glowMat) s.body.glowMat.dispose(); }
      dropExtras(s);
    } catch (e) { fail('dispose', e); }
  }
  function dropExtras(s) {
    if (s.shield) { try { s.shield.dispose(); } catch (e) {} s.shield = null; }
    if (s.beam) { try { s.beam.dispose(); } catch (e) {} s.beam = null; }
  }
  function isFleetUnit(u) { return !!(u && CATS[u.category]); }
  function addUnit(u, announce) {
    if (!isFleetUnit(u) || byUid[u.uid]) return null;
    var s = makeShip(u, false); if (!s) return null;
    ships.push(s); byUid[u.uid] = s; layoutDirty = true; panelDirty = true;
    s.self = (playerUid === u.uid);
    var a = saved.anchors[u.uid]; if (a && a.length === 3) s.anchor = new THREE.Vector3(a[0], a[1], a[2]);
    if (announce) { s.show = 6; s.timer = 0.3; s.st = ST_GONE; }
    else { s.timer = 0; s.st = ST_GONE; s.quick = true; }
    return s;
  }
  function removeUnit(u) {
    var s = u && byUid[u.uid]; if (!s) return;
    if (playerUid === u.uid) setPlayerShip(null, true);
    if (s.vis) flash(s.pos, s.R * 5, 0xffd9a0);
    disposeShip(s); delete byUid[u.uid]; delete saved.anchors[u.uid]; var i = ships.indexOf(s); if (i >= 0) ships.splice(i, 1);
    layoutDirty = true; panelDirty = true; persist();
  }
  function rebuild() {
    var list = []; try { list = (HR.units && HR.units.list && HR.units.list()) || []; } catch (e) { list = []; }
    var seen = {}, i;
    for (i = 0; i < list.length; i++) if (isFleetUnit(list[i]) && list[i].alive !== false) { seen[list[i].uid] = 1; if (!byUid[list[i].uid]) addUnit(list[i], false); }
    for (i = ships.length - 1; i >= 0; i--) if (!ships[i].isLys && !seen[ships[i].uid]) removeUnit(ships[i].unit);
    if (playerUid != null && !byUid[playerUid]) { playerUid = null; persist(); }
    layoutDirty = true; panelDirty = true;
  }
  function ensureLys() {
    if (lys) return lys;
    lys = makeShip(null, true); if (!lys) return null;
    lys.f = 1.1; lys.self = (playerUid == null); lys.st = ST_GONE; lys.quick = true; ships.push(lys); layoutDirty = true;
    return lys;
  }

  // =====================================================================================
  //  Formationer
  // =====================================================================================
  function hasComputer() { try { return !HR.build || !HR.build.get || !HR.build.get('formationsdator') || (HR.units.count('formationsdator') > 0); } catch (e) { return true; } }
  function currentFormation() { try { return (HR.units && HR.units.formation && HR.units.formation()) || 'wedge'; } catch (e) { return 'wedge'; } }
  function refreshFollowers() {
    followers.length = 0;
    for (var i = 0; i < ships.length; i++) { var s = ships[i]; if (s.self) continue; var c = s.isLys ? 'follow' : s.unit.command; s.cmd = c; if (c === 'follow' || c === 'formation' || !knownCmd(c)) followers.push(s); }
    followers.sort(function (a, b) { return (a.R - b.R) || (a.uid < b.uid ? -1 : 1); });
    layoutDirty = false;
  }
  function knownCmd(c) { return c === 'follow' || c === 'formation' || c === 'recall' || c === 'scan' || c === 'guard' || c === 'relay' || c === 'mine' || c === 'explore'; }
  var GA = 2.39996323;
  function layout(t) {
    if (layoutDirty) refreshFollowers();
    var n = followers.length, form = currentFormation(), i, s, maxR = 0, accL = 0, accR = 0, acc = 0;
    for (i = 0; i < n; i++) if (followers[i].R > maxR) maxR = followers[i].R;
    if (lineup) {                    // utvecklingsläge: alla på rad framför kameran
      var tot = 0; for (i = 0; i < n; i++) tot += followers[i].R * 2 + 3;
      var x = -tot / 2; for (i = 0; i < n; i++) { s = followers[i]; x += s.R + 1.5; s.slot.set(x, 0, -(tot * 0.52 + 5)); x += s.R + 1.5; }
      return;
    }
    var cols = Math.max(1, Math.ceil(Math.sqrt(n * 1.7))), rows = Math.max(1, Math.ceil(n / cols)), cell = 14 + maxR * 1.7;
    for (i = 0; i < n; i++) {
      s = followers[i];
      if (s.show > 0) { var sd = (s.uid % 2 === 0 || s.isLys) ? 1 : -1; s.slot.set(sd * (9 + s.R * 1.5), -1.5 - s.R * 0.25, -(24 + s.R * 2.6)); continue; }
      if (form === 'line') { acc += 10 + s.R * 1.3; s.slot.set(0, -3 - s.R * 0.4, acc); acc += s.R * 1.3; }
      else if (form === 'sphere') { var R = 34 + maxR * 1.6 + n * 1.5, z = n > 1 ? 1 - 2 * (i + 0.5) / n : 0, rr = Math.sqrt(1 - z * z), a = i * GA; s.slot.set(Math.cos(a) * rr * R, z * R * 0.8, Math.sin(a) * rr * R); }
      else if (form === 'wall') { var cx = i % cols, cy = Math.floor(i / cols); s.slot.set((cx - (cols - 1) / 2) * cell, ((rows - 1) / 2 - cy) * cell * 0.62, -(60 + maxR * 2.2 + cols * 6)); }
      else if (form === 'helix') { var ah = i * 1.9 + t * 0.22, rh = 24 + maxR * 1.3; s.slot.set(Math.cos(ah) * rh, Math.sin(ah) * rh, -(44 + maxR) + i * (9 + maxR * 0.5)); }
      else if (form === 'ring') { var ar = i / n * Math.PI * 2 + t * 0.05, Rr = 40 + maxR * 1.5 + n * 2.2; s.slot.set(Math.cos(ar) * Rr, -2, Math.sin(ar) * Rr); }
      else {                         // wedge (kil)
        if (i % 2 === 0) { accR += 11 + s.R * 1.25; s.slot.set(accR, -2 - accR * 0.06, accR * 0.62 - 4); accR += s.R * 1.25; }
        else { accL += 11 + s.R * 1.25; s.slot.set(-accL, -2 - accL * 0.06, accL * 0.62 - 4); accL += s.R * 1.25; }
      }
    }
  }

  // =====================================================================================
  //  Rörelse
  // =====================================================================================
  function nearestBody(pos, maxD) {
    var best = null, bd = maxD || 2500, L = HR.world.list;
    for (var i = 0; i < L.length; i++) { var e = L[i]; if (!e.active || e.kind !== 'planet' || !(e.radius > 0)) continue; var d = e.position.distanceTo(pos) - e.radius; if (d < bd) { bd = d; best = e; } }
    return best;
  }
  function pickExplore(s) {
    var L = HR.world.list, n = L.length; if (!n) return null;
    var start = U.hash('ex' + s.uid + ':' + (s.exN++)) % n, P = HR.player.position;
    for (var j = 0; j < n; j++) { var e = L[(start + j) % n]; if (!e || !e.active || e === s.ex || e.marker === false || e.hyperOnly) continue; if (e.kind !== 'star' && e.kind !== 'planet' && e.kind !== 'deep' && e.kind !== 'source') continue; if (e.position.distanceTo(P) < 250) continue; return e; }
    return null;
  }
  function targetEntity(u) {
    var t = u && u.target; if (!t) return null;
    if (typeof t === 'string') { var e = HR.world.get(t); return e && e.position ? e : null; }
    if (t.position && t.position.isVector3) return t;
    if (t.entity) { var e2 = typeof t.entity === 'string' ? HR.world.get(t.entity) : t.entity; return e2 && e2.position ? e2 : null; }
    return null;
  }
  function setAnchor(s, v) {
    if (!s.anchor) s.anchor = new THREE.Vector3(); s.anchor.copy(v);
    if (!s.isLys) { saved.anchors[s.uid] = [Math.round(v.x * 10) / 10, Math.round(v.y * 10) / 10, Math.round(v.z * 10) / 10]; saveT = 2; }
  }
  // sätter s.tgt (världen) och returnerar 1 om målet rör sig med spelaren, annars 0
  function computeTarget(s, t) {
    var P = HR.player, c = s.cmd, e, a, r;
    if (s.self) { s.tgt.copy(P.position); return 1; }
    if (c === 'recall') { var sd = (s.uid % 2) ? -1 : 1; s.slot.set(sd * (8 + s.R * 1.4), -2 - s.R * 0.3, -(20 + s.R * 2.4)); }
    else if (c === 'scan') { a = t * (0.16 + s.seed * 0.08) + s.seed * 6.28; r = 110 + s.seed * 70 + s.R * 2; s.slot.set(Math.cos(a) * r, Math.sin(a * 0.7) * r * 0.3, Math.sin(a) * r * 0.8 - 40); }
    else if (c === 'guard' || c === 'relay') {
      e = targetEntity(s.unit);
      if (e) { a = t * 0.05 + s.seed * 6.28; r = (e.radius || 5) * 1.8 + s.R * 2 + 12; s.tgt.set(Math.cos(a) * r, Math.sin(a * 0.6) * r * 0.15, Math.sin(a) * r).add(e.position); return 0; }
      if (!s.anchor) setAnchor(s, s.st === ST_GONE ? v4.copy(P.position).addScaledVector(pFwd, 60 + s.R * 3).addScaledVector(pRight, (s.seed - 0.5) * 80) : s.pos);
      if (c === 'guard') { a = t * 0.07 + s.seed * 6.28; r = 10 + s.R * 1.2; s.tgt.set(Math.cos(a) * r, Math.sin(a * 0.5) * r * 0.2, Math.sin(a) * r).add(s.anchor); }
      else s.tgt.copy(s.anchor);
      return 0;
    }
    else if (c === 'mine') {
      e = targetEntity(s.unit) || s.body2;
      if (!e || !e.active) { if (s.mineT == null || t - s.mineT > 4) { s.mineT = t; s.body2 = nearestBody(s.st === ST_GONE ? P.position : s.pos, 3000); } e = s.body2; }
      if (e && e.active) { a = t * 0.04 + s.seed * 6.28; r = (e.radius || 5) * 1.35 + s.R * 1.6 + 3; s.tgt.set(Math.cos(a) * r, Math.sin(a * 0.9) * r * 0.25, Math.sin(a) * r).add(e.position); s.mineE = e; return 0; }
      s.mineE = null;
      if (!s.anchor) setAnchor(s, s.st === ST_GONE ? v4.copy(P.position).addScaledVector(pFwd, 70).addScaledVector(pRight, (s.seed - 0.5) * 90) : s.pos);
      s.tgt.copy(s.anchor); return 0;
    }
    else if (c === 'explore') {
      if (!s.ex || !s.ex.active) { s.ex = pickExplore(s); s.exT = 0; }
      if (s.ex) { a = t * 0.06 + s.seed * 6.28; r = (s.ex.radius || 5) * 2.2 + s.R * 2 + 25; s.tgt.set(Math.cos(a) * r, Math.sin(a * 0.7) * r * 0.2, Math.sin(a) * r).add(s.ex.position); return 0; }
      s.slot.set(60, 0, -80);
    }
    v1.copy(s.slot);
    if (!lineup && s.show <= 0) {
      var loose = (c === 'follow' ? (hasComputer() ? 1 : 2.2) : 0.35) * Math.min(4, 1 + s.R * 0.15);
      v1.x += Math.sin(t * 0.31 + s.seed * 40) * loose; v1.y += Math.sin(t * 0.23 + s.seed * 70) * loose * 0.7; v1.z += Math.cos(t * 0.19 + s.seed * 90) * loose;
      if (s.body.meta.zig) { v1.x += Math.sin(t * 2.3 + s.seed * 9) * 5; v1.y += Math.sin(t * 3.1 + s.seed * 5) * 3.5; v1.z += Math.sin(t * 1.3) * 4; }
    }
    s.tgt.copy(v1.applyQuaternion(P.quaternion)).add(P.position);
    return 1;
  }
  function startArrive(s, quick) {
    s.st = ST_IN; s.t = quick ? 0.55 : 0; s.arrived = false;
    s.group.quaternion.copy(HR.player.quaternion);
  }
  function step(s, dt, t) {
    var P = HR.player, moving, d;
    if (s.show > 0) s.show -= dt;
    if (s.st === ST_GONE) {
      s.group.visible = false; s.vis = false;
      if (inWorm || s.self) return;
      s.timer -= dt; if (s.timer > 0) return;
      moving = computeTarget(s, t);
      if (!moving && !s.quick) { s.pos.copy(s.tgt); s.vel.set(0, 0, 0); s.st = ST_OK; return; }
      if (!moving) { s.pos.copy(s.tgt); s.vel.set(0, 0, 0); s.st = ST_OK; s.quick = false; return; }
      startArrive(s, s.quick); s.quick = false;
    }
    moving = computeTarget(s, t);
    if (s.self) { s.pos.copy(P.position); s.vel.copy(P.velocity); s.group.position.copy(s.pos); s.group.quaternion.copy(P.quaternion); return; }
    if (lineup && lineupQ) { s.pos.copy(s.tgt); s.vel.set(0, 0, 0); s.st = ST_OK; s.group.scale.setScalar(s.baseScale); s.group.position.copy(s.pos); s.group.quaternion.copy(P.quaternion).multiply(lineupQ); s.thr = 0.8; return; }
    if (s.st === ST_IN) {
      s.t += dt / 1.1; var k = Math.min(1, s.t), e = 1 - Math.pow(1 - k, 3), back = (1 - e) * (420 + s.R * 14);
      s.pos.copy(s.tgt).addScaledVector(pFwd, -back);
      s.vel.copy(P.velocity);
      s.group.position.copy(s.pos); s.group.quaternion.slerp(P.quaternion, Math.min(1, dt * 4));
      s.group.scale.set(s.baseScale, s.baseScale, s.baseScale * (1 + (1 - e) * 5)); s.thr = 1 - e * 0.6;
      if (!s.arrived && k > 0.6) { s.arrived = true; flash(s.tgt, Math.max(14, s.R * 6), 0xcfe6ff); }
      if (k >= 1) { s.st = ST_OK; s.group.scale.setScalar(s.baseScale); }
      return;
    }
    if (s.st === ST_OUT) {
      s.t += dt / 0.7; var ko = Math.min(1, s.t);
      s.vel.addScaledVector(v1.copy(s.from).sub(s.pos).normalize(), dt * 1800); s.pos.addScaledVector(s.vel, dt);
      s.group.position.copy(s.pos); s.group.scale.set(s.baseScale * (1 - ko * 0.7), s.baseScale * (1 - ko * 0.7), s.baseScale * (1 + ko * 6)); s.thr = 1;
      if (s.vel.lengthSq() > 100) { m1.lookAt(s.pos, v1.copy(s.pos).add(s.vel), pUp); q1.setFromRotationMatrix(m1); s.group.quaternion.slerp(q1, Math.min(1, dt * 8)); }
      if (ko >= 1) { if (s.vis) flash(s.pos, Math.max(12, s.R * 5), 0xbfd8ff); s.st = ST_GONE; s.timer = 1e9; s.group.scale.setScalar(s.baseScale); }
      return;
    }
    // ---- vanlig stationshållning: fjäder mot målet, fartgräns som släpper när skeppet halkat efter
    v1.copy(s.tgt).sub(s.pos); d = v1.length(); s.dist = d;
    if (moving && d > 2600 && !inWorm) { if (s.vis) flash(s.pos, s.R * 5, 0xbfd8ff); s.st = ST_GONE; s.timer = 0.3 + s.seed * 0.9; return; }
    var kp = s.cmd === 'formation' || s.cmd === 'recall' ? 1.6 : 1.05, vmax = 330 * s.f * (s.cmd === 'explore' ? 1.6 : 1) + (d > 140 ? (d - 140) * 1.2 : 0);
    v2.copy(v1).multiplyScalar(kp); var wl = v2.length(); if (wl > vmax) v2.multiplyScalar(vmax / wl);
    if (moving) { v2.add(P.velocity); wl = v2.length(); var cap = Math.max(vmax, 60); if (wl > cap) v2.multiplyScalar(cap / wl); }
    var resp = 1.1 + s.f * 1.1, kd = 1 - Math.exp(-resp * dt);
    v3.copy(v2).sub(s.vel); var acc = v3.length() * resp;
    s.vel.addScaledVector(v3, kd); s.pos.addScaledVector(s.vel, dt);
    var sp = s.vel.length();
    s.thr = U.damp(s.thr, U.clamp(0.12 + sp / 420 + acc / 500, 0.1, 1), 3, dt);
    // riktning
    var flat = s.body.meta.flat || s.body.cloud;
    if (moving) {
      if (!flat && sp > 25 && d > 6 + s.R) { m1.lookAt(s.pos, v3.copy(s.pos).add(s.vel), pUp); q1.setFromRotationMatrix(m1); } else q1.copy(P.quaternion);
      s.group.quaternion.slerp(q1, 1 - Math.exp(-2.2 * dt));
    } else if (!flat) {
      if (sp > 12) { m1.lookAt(s.pos, v3.copy(s.pos).add(s.vel), UP); q1.setFromRotationMatrix(m1); s.group.quaternion.slerp(q1, 1 - Math.exp(-1.6 * dt)); }
      else if (s.cmd === 'relay') { q1.setFromAxisAngle(UP, dt * 0.12); s.group.quaternion.premultiply(q1); }
    } else { q1.setFromAxisAngle(UP, t * 0.05 + s.seed * 6); s.group.quaternion.slerp(q1, 1 - Math.exp(-1.5 * dt)); }
    s.group.position.copy(s.pos);
    // ---- särskilda order
    if (s.cmd === 'recall' && !s.recallSaid && d < 6 + s.R && s.unit) { s.recallSaid = true; HR.ui.toast(s.unit.name + ' ligger nu intill skeppet.', 'ok'); }
    if (s.cmd === 'explore' && s.ex && d < 60 + s.R * 3) {
      s.exT += dt;
      if (s.exT > 40) {
        s.exT = 0;
        if (t - lastReport > 25 && s.unit) { lastReport = t; var dd = Math.round(s.ex.position.distanceTo(P.position)); HR.ui.toast(s.unit.name + ' rapporterar från ' + (s.ex.name || 'okänd plats') + ', ' + U.fmtNum(dd, 0) + ' enheter bort.'); HR.bus.emit('fleet:report', { unit: s.unit, entity: s.ex }); }
        s.ex = pickExplore(s);
      }
    }
    extras(s, dt, t, d);
  }
  function extras(s, dt, t, d) {
    var wantShield = s.vis && s.cmd === 'guard' && s.unit && (s.unit.stats.shield || s.unit.stats.shields || s.unit.stats.firepower) && HR.fx && HR.fx.shieldBubble;
    if (wantShield && !s.shield) { try { s.shield = HR.fx.shieldBubble(s.body.Rm * 1.08, { color: s.unit.look && s.unit.look.glow || 0x7fd6ff }); s.shield.object.renderOrder = 3; s.group.add(s.shield.object); } catch (e) { s.shield = null; fail('shield', e); } }
    else if (!wantShield && s.shield && s.cmd !== 'guard') { try { s.shield.dispose(); } catch (e2) {} s.shield = null; }
    if (s.shield) { s.shield.object.visible = s.vis; s.hitT -= dt; if (s.hitT < 0) { s.hitT = 3 + Math.random() * 5; v3.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5); try { s.shield.hit(v3); } catch (e3) {} } }
    var wantBeam = s.vis && s.cmd === 'mine' && s.mineE && s.mineE.active && d < 30 + s.R * 2 && HR.fx && HR.fx.beam;
    if (wantBeam && !s.beam) { try { s.beam = HR.fx.beam({ color: s.unit.look && s.unit.look.glow || 0xff8c3a, width: Math.max(0.5, s.R * 0.12) }); HR.scene.add(s.beam.object); } catch (e4) { s.beam = null; } }
    if (s.beam) {
      if (!wantBeam) { try { s.beam.dispose(); } catch (e5) {} s.beam = null; }
      else { v3.copy(s.pos).sub(s.mineE.position).normalize().multiplyScalar(s.mineE.radius || 1).add(s.mineE.position); try { s.beam.set(s.pos, v3); s.beam.setPower(0.55 + 0.45 * Math.sin(t * 9 + s.seed * 20)); } catch (e6) {} }
    }
  }
  function updateVisibility() {
    var cam = HR.camera.position, i, s, hideAll = false, n = 0;
    try { hideAll = !!(HR.walk && HR.walk.active && HR.walk.place && !HR.walk.place.attached); } catch (e) {}
    for (i = 0; i < ships.length; i++) { s = ships[i]; s.cd = s.pos.distanceTo(cam) - s.R; }
    order.length = 0; for (i = 0; i < ships.length; i++) order.push(ships[i]);
    order.sort(byCd);
    for (i = 0; i < order.length; i++) {
      s = order[i];
      var on = !hideAll && s.st !== ST_GONE && (!s.self || review.on) && n < MAXVIS && s.cd < Math.max(1500, s.R * 500);
      if (on) n++;
      s.vis = on; s.group.visible = on;
      if (on && s.body.hull && !s.body.ext && !s.body.cloud) s.body.hull.visible = s.cd < s.R * 260;
    }
  }
  var order = []; function byCd(a, b) { return a.cd - b.cd; }

  // =====================================================================================
  //  Hopp: maskhål och teleport
  // =====================================================================================
  function jumpOut(toward) {
    var n = 0;
    for (var i = 0; i < ships.length; i++) {
      var s = ships[i]; if (s.self || s.st === ST_GONE || !(FOLLOW[s.cmd] || !knownCmd(s.cmd))) continue;
      if (s.st === ST_IN) { s.st = ST_GONE; s.timer = 1e9; continue; }
      s.st = ST_OUT; s.t = -(i % 5) * 0.12; s.from.copy(toward || v1.copy(HR.player.position).addScaledVector(pFwd, 300)); n++;
    }
    return n;
  }
  function jumpIn(reason) {
    var n = 0;
    for (var i = 0; i < ships.length; i++) {
      var s = ships[i]; if (s.self) continue;
      if (s.st === ST_GONE || s.st === ST_OUT) { if (FOLLOW[s.cmd] || !knownCmd(s.cmd) || s.st === ST_OUT) { s.st = ST_GONE; s.group.scale.setScalar(s.baseScale); s.timer = 0.5 + n * 0.22; s.quick = false; n++; } }
    }
    if (n) HR.bus.emit('fleet:jump', { count: n, reason: reason });
    return n;
  }

  // =====================================================================================
  //  Spelarens skepp
  // =====================================================================================
  function canPilot(u) {
    if (!u || !isFleetUnit(u) || u.category === 'fleet') return false;
    var l = u.look || {}; if (l.shape === 'tetra' || (+l.sizeM || 0) < 5) return false;
    return true;
  }
  function applyFactors(u) {
    var P = HR.player, nf = 1, nb = 1;
    if (u) { nf = speedF(u.stats) / 1.0; var size = +(u.look && u.look.sizeM) || 30; nb = size < 20 ? 1.15 : size > 150 ? 0.9 : 1; nf = Math.round(nf * 100) / 100; }
    if (P.speedMul > 0) P.speedMul = P.speedMul / spF * nf; if (P.boostMul > 0) P.boostMul = P.boostMul / boF * nb;
    spF = nf; boF = nb;
  }
  function setPlayerShip(uid, silent) {
    var u = null;
    if (uid != null) { try { u = HR.units.get(uid); } catch (e) { u = null; } if (!u || !byUid[u.uid] || !canPilot(u)) { if (!silent && u) HR.ui.toast(u.name + ' går inte att flyga själv.', 'warn'); return false; } }
    var old = playerUid; playerUid = u ? u.uid : null;
    for (var i = 0; i < ships.length; i++) { var s = ships[i], was = s.self; s.self = s.isLys ? playerUid == null : s.uid === playerUid; if (was && !s.self) { s.st = ST_GONE; s.timer = 0.4; s.quick = true; s.show = 5; } if (s.self) dropExtras(s); }
    if (u) ensureLys();
    applyFactors(u); persist(); layoutDirty = true; panelDirty = true;
    if (old !== playerUid || !silent) {
      HR.bus.emit('fleet:playership', { unit: u, stats: u ? u.stats : null, speedMul: spF, boostMul: boF });
      if (!silent) {
        if (u) HR.say('Du flyger nu ' + u.name + '. Farten är ' + U.fmtNum(spF * 100, 0) + ' % av Lyssnarens. Lyssnaren följer med i flottan, och du byter tillbaka i panelen Flotta.', { tone: 'ok' });
        else HR.say('Du är tillbaka i Lyssnaren. Farten är som vanligt igen.', { tone: 'ok' });
        try { HR.post.params.shake = Math.max(HR.post.params.shake, 0.6); } catch (e2) {}
      }
    }
    return true;
  }
  function playerUnit() { return playerUid == null ? null : (byUid[playerUid] ? byUid[playerUid].unit : null); }
  function flagship() {
    var best = null, bs = -1, any = null, as = -1;
    for (var i = 0; i < ships.length; i++) { var s = ships[i]; if (s.isLys) continue; var z = +(s.unit.look && s.unit.look.sizeM) || 0; if (s.unit.category === 'fleet') continue; if (s.unit.role === 'flagship' && z > bs) { bs = z; best = s.unit; } if (z > as) { as = z; any = s.unit; } }
    return best || any;
  }

  // =====================================================================================
  //  Utifrånkamera
  // =====================================================================================
  function setReview(on) {
    on = on == null ? !review.on : !!on;
    if (on && (HR.state.mode !== 'flight' || inWorm)) { HR.ui.toast('Flottvyn fungerar bara när du flyger.', 'warn'); return false; }
    if (on === review.on) return on;
    review.on = on; review.t = 0; review.a = 0.6;
    if (on) { if (playerUid == null) ensureLys(); visT = 0; }
    document.body.classList.toggle('fleet-review', on);
    HR.bus.emit('fleet:review', { on: on }); panelDirty = true;
    return on;
  }
  function updateReview(dt) {
    if (!review.on) return;
    if (HR.state.mode !== 'flight' || inWorm) { setReview(false); return; }
    review.t += dt; if (review.t > 14) { setReview(false); return; }
    var P = HR.player, ext = 20, n = 0, i; v2.set(0, 0, 0);
    for (i = 0; i < ships.length; i++) { var s = ships[i]; if (!s.vis || s.self) continue; var d = s.pos.distanceTo(P.position); if (d > 420) continue; if (d + s.R > ext) ext = d + s.R; v2.add(s.pos); n++; }
    if (n) v2.multiplyScalar(1 / n).sub(P.position).multiplyScalar(0.45);
    review.R = U.damp(review.R, U.clamp(ext * 1.25 + 16, 30, 380), 3, dt);
    var a = review.a + review.t * 0.14, cam = HR.camera, e = Math.min(1, review.t / 1.2); e = e * e * (3 - 2 * e);
    v1.copy(pRight).multiplyScalar(Math.sin(a) * review.R).addScaledVector(pFwd, -Math.cos(a) * review.R).addScaledVector(pUp, review.R * 0.32).multiplyScalar(e).add(P.position);
    v3.copy(P.position).addScaledVector(v2, e).addScaledVector(pFwd, (1 - e) * 50);
    cam.position.copy(v1); m1.lookAt(v1, v3, pUp); cam.quaternion.setFromRotationMatrix(m1); cam.updateMatrixWorld(true);
  }

  // =====================================================================================
  //  Panelen "Flotta"
  // =====================================================================================
  var CSS = '.fleet-sum{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:8px}' +
    '.fleet-sum div{background:rgba(255,255,255,.04);border:1px solid var(--line);border-radius:8px;padding:6px 4px;text-align:center;min-width:0}' +
    '.fleet-sum b{display:block;font:600 15px/1.1 var(--f-mono);color:var(--text)}.fleet-sum span{font:600 9px/1.2 var(--f-display);letter-spacing:.08em;text-transform:uppercase;color:var(--dim)}' +
    '.fleet-sum .over b{color:var(--warn)}' +
    '.fleet-me{display:flex;align-items:center;gap:8px;flex-wrap:wrap;border:1px solid rgba(255,179,71,.4);border-radius:10px;padding:8px 10px;margin-bottom:8px}' +
    '.fleet-me .fleet-grow{flex:1 1 150px;min-width:0}.fleet-me small{display:block;color:var(--dim);font-size:12px}' +
    '.fleet-h{font:700 11px/1 var(--f-display);letter-spacing:.12em;text-transform:uppercase;color:var(--dim);margin:10px 0 6px}' +
    '.fleet-forms{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}.fleet-forms .btn{padding:8px 4px;min-height:40px;font-size:13px}' +
    '.fleet-forms .btn.on{background:rgba(255,179,71,.18);border-color:var(--signal);color:#fff}' +
    '.fleet-desc{color:var(--dim);font-size:12.5px;margin:6px 0 2px;min-height:2.6em}' +
    '.fleet-bulk{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}.fleet-bulk .btn{flex:1 1 auto;min-height:40px;padding:8px 10px;font-size:13px}' +
    '.fleet-card{border:1px solid var(--line);border-radius:10px;padding:8px 10px;margin-top:6px;background:rgba(255,255,255,.03)}' +
    '.fleet-card.me{border-color:var(--signal)}' +
    '.fleet-top{display:flex;align-items:center;gap:8px;min-width:0}.fleet-dot{width:12px;height:12px;border-radius:50%;flex:none;box-shadow:0 0 8px currentColor;background:currentColor}' +
    '.fleet-name{font:600 15px/1.2 var(--f-display);flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.fleet-ico{width:40px;height:40px;border-radius:8px;border:1px solid var(--line);background:transparent;color:var(--dim);font-size:15px;cursor:pointer;flex:none}' +
    '.fleet-ico:hover{color:var(--text);border-color:var(--text)}' +
    '.fleet-meta{color:var(--dim);font-size:12.5px;margin:2px 0 6px;overflow-wrap:anywhere}' +
    '.fleet-acts{display:flex;gap:6px;flex-wrap:wrap;align-items:center}' +
    '.fleet-acts select{flex:1 1 120px;min-width:0;min-height:40px;border-radius:10px;border:1px solid var(--line);background:#0b101b;color:var(--text);font:600 13px/1 var(--f-display);padding:0 8px}' +
    '.fleet-acts .btn{min-height:40px;padding:8px 10px;font-size:12.5px;flex:0 1 auto}' +
    '.fleet-in{flex:1 1 auto;min-width:0;min-height:40px;border-radius:8px;border:1px solid var(--signal);background:#0b101b;color:var(--text);font:600 14px/1 var(--f-display);padding:0 8px;-webkit-user-select:text;user-select:text}' +
    '.fleet-empty{color:var(--dim);font-size:13.5px;padding:10px 2px}';
  var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3l3.2 7H8.8z"/><path d="M5 12l2.4 5H2.6z"/><path d="M19 12l2.4 5h-4.8z"/><path d="M12 14l2.4 6H9.6z"/></svg>';
  var renameUid = null, scrapUid = null, scrapTimer = null;
  function el(tag, attrs, kids) { return HR.ui.el(tag, attrs, kids); }
  function btn(label, help, fn, cls) { var b = el('button', { class: 'btn ' + (cls || ''), type: 'button', text: label }); HR.ui.help(b, help); b.addEventListener('click', function (ev) { if (document.body.classList.contains('helpmode')) return; try { fn(ev, b); } catch (e) { fail('ui', e); } }); return b; }
  function fleetUnits() { var out = []; for (var i = 0; i < ships.length; i++) if (!ships[i].isLys) out.push(ships[i].unit); out.sort(function (a, b) { return ((+(b.look && b.look.sizeM) || 0) - (+(a.look && a.look.sizeM) || 0)) || (a.uid - b.uid); }); return out; }
  function tagFor(bp) { var r = bp ? bp.real : false; return r === true ? ['real', 'Verklig teknik'] : r === 'theory' ? ['theory', 'Teori'] : ['fiction', 'Fiktion']; }
  function fmtSize(m) { m = +m || 0; return m >= 10 ? Math.round(m) + ' m' : m >= 1 ? U.fmtNum(m, 1) + ' m' : m >= 0.1 ? U.fmtNum(m * 100, 0) + ' cm' : 'korn'; }
  function renderPanel() {
    if (!panel) return; var body = panel.body; panelDirty = false;
    var keepScroll = panel.el ? panel.el.scrollTop : 0;
    body.innerHTML = '';
    var list = fleetUnits(), i, sum = { crew: 0, hull: 0, cargo: 0, fire: 0 }, cap = 0;
    for (i = 0; i < list.length; i++) { var st = list[i].stats || {}; sum.crew += +st.crew || 0; sum.hull += +st.hull || 0; sum.cargo += +st.cargo || 0; sum.fire += +st.firepower || 0; }
    try { cap = +(HR.build && HR.build.bonus && HR.build.bonus('fleetSize')) || 0; } catch (e) { cap = 0; }
    var nShips = 0; for (i = 0; i < list.length; i++) if (list[i].category !== 'fleet') nShips++;
    var sumEl = el('div', { class: 'fleet-sum' }, [
      el('div', { class: cap && nShips > cap ? 'over' : '' }, [el('b', { text: nShips + (cap ? ' / ' + cap : '') }), el('span', { text: 'Skepp' })]),
      el('div', null, [el('b', { text: U.fmtNum(sum.crew, 0) }), el('span', { text: 'Besättning' })]),
      el('div', null, [el('b', { text: U.fmtNum(sum.hull, 0) }), el('span', { text: 'Skrov' })]),
      el('div', null, [el('b', { text: U.fmtNum(sum.cargo, 0) }), el('span', { text: 'Last' })])
    ]);
    HR.ui.help(sumEl, cap ? 'Flottans storlek mot gränsen från formationsdator och flottrelä (' + cap + ' skepp), plus summerad besättning, skrovstyrka och lastplats.' : 'Flottans storlek, besättning, skrovstyrka och lastplats. Bygg en formationsdator för att få en flottgräns att fylla.');
    body.appendChild(sumEl);
    // spelarens skepp
    var pu = playerUnit(), me = el('div', { class: 'fleet-me' }, [el('div', { class: 'fleet-grow' }, [el('b', { text: 'Du flyger: ' + (pu ? pu.name : 'Lyssnaren') }), el('small', { text: pu ? 'Fart ' + U.fmtNum(spF * 100, 0) + ' % av Lyssnarens · boost ' + U.fmtNum(boF * 100, 0) + ' %' : 'Ditt fraktskepp. Välj ett annat skepp i listan för att flyga det.' })])]);
    if (pu) me.appendChild(btn('Tillbaka till Lyssnaren', 'Byter tillbaka till fraktskeppet Lyssnaren och återställer farten.', function () { setPlayerShip(null); }, 'sm'));
    me.appendChild(btn(review.on ? 'Till cockpit' : 'Visa flottan', 'Flyttar kameran ut ur skeppet en stund så att du ser hela flottan utifrån.', function () { setReview(); }, 'sm'));
    body.appendChild(me);
    if (!list.length) {
      body.appendChild(el('div', { class: 'fleet-empty', text: 'Du har inga skepp i flottan än. Bygg en skyttel eller en jonspanare under Bygg, fliken Skepp. Färdiga skepp dyker upp här och lägger sig bredvid dig i rymden.' }));
      if (HR.build && HR.build.open) body.appendChild(btn('Öppna Bygg', 'Öppnar byggpanelen på fliken Skepp.', function () { HR.build.open('ship'); }, 'pri'));
      return;
    }
    // formation
    body.appendChild(el('div', { class: 'fleet-h', text: 'Formation' }));
    var forms = []; try { forms = HR.units.formations() || []; } catch (e2) { forms = []; }
    var cur = currentFormation(), fb = el('div', { class: 'fleet-forms' }), desc = el('div', { class: 'fleet-desc' });
    forms.forEach(function (f) {
      var b = btn(f.name, 'Formationen ' + f.name + '. ' + f.desc, function () { try { HR.units.formation(f.id); } catch (e3) {} panelDirty = true; }, f.id === cur ? 'on' : '');
      fb.appendChild(b); if (f.id === cur) desc.textContent = f.desc + (hasComputer() ? '' : ' Utan formationsdator håller skeppen bara ungefärliga platser.');
    });
    body.appendChild(fb); body.appendChild(desc);
    var bulk = el('div', { class: 'fleet-bulk' });
    bulk.appendChild(btn('Alla: följ mig', 'Ger alla skepp ordern Följ mig, så att de samlas runt dig i vald formation.', function () { orderAll('follow'); }));
    bulk.appendChild(btn('Alla: kalla hem', 'Kallar hem alla skepp så att de lägger sig tätt intill ditt skepp.', function () { orderAll('recall'); }));
    body.appendChild(bulk);
    // lista
    body.appendChild(el('div', { class: 'fleet-h', text: 'Skepp och order' }));
    list.forEach(function (u) { try { body.appendChild(card(u)); } catch (e4) { fail('card', e4); } });
    if (panel.el) panel.el.scrollTop = keepScroll;
  }
  function orderAll(cmd) {
    var ids = []; for (var i = 0; i < ships.length; i++) if (!ships[i].isLys && !ships[i].self) ids.push(ships[i].uid);
    var n = 0; try { n = HR.units.command(ids, cmd); } catch (e) {}
    if (n) HR.ui.toast(n + ' skepp: ' + (cmd === 'recall' ? 'kallas hem' : 'följer dig'), 'ok');
  }
  function card(u) {
    var bp = bpOf(u), look = u.look || {}, isMe = playerUid === u.uid, tg = tagFor(bp);
    var c = el('div', { class: 'fleet-card' + (isMe ? ' me' : '') });
    var dot = el('span', { class: 'fleet-dot' }); dot.style.color = look.glow || '#7fd6ff';
    var top = el('div', { class: 'fleet-top' }, [dot]);
    if (renameUid === u.uid) {
      var inp = el('input', { class: 'fleet-in', type: 'text', maxlength: '24', value: u.name, 'aria-label': 'Nytt namn' });
      ['keydown', 'keyup', 'keypress'].forEach(function (ev) { inp.addEventListener(ev, function (e) { e.stopPropagation(); if (ev === 'keydown' && e.key === 'Enter') done(true); if (ev === 'keydown' && e.key === 'Escape') done(false); }); });
      var done = function (ok) { var v = inp.value; renameUid = null; if (ok) { try { HR.units.rename(u.uid, v); } catch (e) {} } panelDirty = true; };
      top.appendChild(inp); top.appendChild(btn('Spara', 'Sparar det nya namnet på skeppet.', function () { done(true); }, 'sm'));
      setTimeout(function () { try { inp.focus(); inp.select(); } catch (e) {} }, 30);
    } else {
      top.appendChild(el('span', { class: 'fleet-name', text: u.name }));
      top.appendChild(el('span', { class: 'tag ' + tg[0], text: tg[1] }));
      var rn = el('button', { class: 'fleet-ico', type: 'button', 'aria-label': 'Byt namn', text: '✎' }); HR.ui.help(rn, 'Byt namn på skeppet.');
      rn.addEventListener('click', function () { if (document.body.classList.contains('helpmode')) return; renameUid = u.uid; panelDirty = true; panelT = 0; });
      top.appendChild(rn);
    }
    c.appendChild(top);
    var st = u.stats || {}, bits = [(bp && bp.name) || u.bp, ROLE_SV[u.role] || u.role, fmtSize(look.sizeM)];
    if (st.crew) bits.push(st.crew + ' ombord'); if (st.hangar) bits.push('hangar ' + st.hangar); if (st.firepower) bits.push('försvar ' + st.firepower);
    c.appendChild(el('div', { class: 'fleet-meta', text: bits.join(' · ') }));
    var acts = el('div', { class: 'fleet-acts' });
    if (isMe) acts.appendChild(el('span', { class: 'dim', text: 'Du sitter vid spakarna här.' }));
    else {
      var cmds = []; try { cmds = HR.units.commandsFor(u) || []; } catch (e) { cmds = []; }
      var sel = el('select', { 'aria-label': 'Order till ' + u.name });
      cmds.forEach(function (cm) { var o = el('option', { value: cm.id, text: cm.name }); if (cm.id === u.command) o.selected = true; sel.appendChild(o); });
      var cd = null; for (var i = 0; i < cmds.length; i++) if (cmds[i].id === u.command) cd = cmds[i];
      HR.ui.help(sel, 'Välj order för ' + u.name + '. Just nu: ' + (cd ? cd.name + '. ' + cd.desc : u.command + '.'));
      sel.addEventListener('change', function () {
        var n = 0; try { n = HR.units.command(u.uid, sel.value, null); } catch (e) {}
        if (n) { var cm = null; for (var j = 0; j < cmds.length; j++) if (cmds[j].id === sel.value) cm = cmds[j]; if (cm) HR.ui.toast(u.name + ': ' + cm.name + '. ' + cm.desc); }
        panelDirty = true;
      });
      acts.appendChild(sel);
      if (canPilot(u)) acts.appendChild(btn('Gör till mitt skepp', 'Du tar över ' + u.name + ' och flyger det själv. Farten ändras efter skeppet, och Lyssnaren följer med i flottan.', function () { setPlayerShip(u.uid); }));
    }
    var sb = btn(scrapUid === u.uid ? 'Säkert?' : 'Skrota', 'Skrotar skeppet och ger tillbaka hälften av materialet. Tryck två gånger för att bekräfta.', function () {
      if (scrapUid === u.uid) { scrapUid = null; try { HR.units.scrap(u.uid); } catch (e) {} panelDirty = true; return; }
      scrapUid = u.uid; panelDirty = true; panelT = 0; if (scrapTimer) clearTimeout(scrapTimer); scrapTimer = setTimeout(function () { scrapUid = null; panelDirty = true; }, 3500);
    }, 'sm');
    if (scrapUid === u.uid) sb.style.borderColor = 'var(--warn)';
    acts.appendChild(sb);
    c.appendChild(acts);
    return c;
  }

  // =====================================================================================
  //  Händelser
  // =====================================================================================
  function firstSentence(t) { t = String(t || ''); var i = t.indexOf('. '); return i > 0 ? t.slice(0, i + 1) : t; }
  function introduce(u) {
    var bp = bpOf(u), key = u.bp;
    if (saved.said[key]) { return; }
    saved.said[key] = 1; persist();
    var cmds = []; try { cmds = (HR.units.commandsFor(u) || []).filter(function (c) { return c.id !== 'follow' && c.id !== 'recall' && c.id !== 'formation'; }).slice(0, 3).map(function (c) { return c.name.toLowerCase(); }); } catch (e) {}
    var txt = u.name + ' har lagt sig bredvid oss. ' + firstSentence(bp && bp.desc) + (cmds.length ? ' Den kan ' + cmds.join(', ') + ' – ge order i panelen Flotta.' : ' Den följer dig; order ger du i panelen Flotta.');
    HR.say(txt, { tone: 'ok', key: 'fleet-new-' + key });
    if (panel && panel.button && !panel.isOpen) panel.button.classList.add('alert');
  }
  function onCommand(p) {
    var list = (p && p.units) || [];
    for (var i = 0; i < list.length; i++) {
      var s = byUid[list[i].uid]; if (!s) continue;
      var c = list[i].command; s.cmd = c; s.recallSaid = false; s.ex = null; s.body2 = null; s.mineE = null; s.mineT = null;
      if (c === 'guard' || c === 'relay' || c === 'mine') { if (s.st !== ST_GONE) setAnchor(s, s.pos); else { s.anchor = null; delete saved.anchors[s.uid]; } }
      else if (s.anchor) { s.anchor = null; delete saved.anchors[s.uid]; saveT = 2; }
      if (c !== 'guard' && s.shield) { try { s.shield.dispose(); } catch (e) {} s.shield = null; }
    }
    layoutDirty = true; panelDirty = true;
  }

  function init() {
    try { var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st); } catch (e) { fail('css', e); }
    try {
      panel = HR.ui.addPanel({ id: 'fleet', label: 'Flotta', title: 'Flotta', icon: ICON, help: 'Flottan: se dina skepp, välj formation, ge order och byt vilket skepp du själv flyger.',
        build: function () {}, onOpen: function () { panelDirty = true; renderPanel(); HR.say('Här styr du flottan. Välj formation, ge varje skepp en order i listan, eller ta över ett skepp med Gör till mitt skepp.', { key: 'fleet-panel', tone: 'info' }); }, onClose: function () { renameUid = null; } });
    } catch (e2) { fail('panel', e2); }
    var B = HR.bus;
    B.on('ready', function () { ready = true; try { rebuild(); if (playerUid != null && byUid[playerUid]) { var pu = byUid[playerUid].unit; playerUid = null; setPlayerShip(pu.uid, true); } } catch (e) { fail('ready', e); } });
    B.on('unit:added', function (p) { try { var u = p && p.unit; if (!isFleetUnit(u)) return; var s = addUnit(u, ready && HR.state.started); if (s && ready && HR.state.started) introduce(u); } catch (e) { fail('unit:added', e); } });
    B.on('unit:removed', function (p) { try { if (p && p.unit) removeUnit(p.unit); } catch (e) { fail('unit:removed', e); } });
    B.on('unit:command', function (p) { try { onCommand(p); } catch (e) { fail('unit:command', e); } });
    B.on('unit:changed', function (p) { try { var u = p && p.unit; if (u && isFleetUnit(u)) { if (u.alive === false && byUid[u.uid]) removeUnit(u); else if (u.alive !== false && !byUid[u.uid]) addUnit(u, false); } panelDirty = true; } catch (e) { fail('unit:changed', e); } });
    B.on('units:formation', function (p) {
      layoutDirty = true; panelDirty = true;
      try { var f = null, fs = HR.units.formations(); for (var i = 0; i < fs.length; i++) if (fs[i].id === (p && p.id)) f = fs[i]; if (f && followers.length && HR.state.started) HR.ui.toast('Formation: ' + f.name); } catch (e) {}
    });
    B.on('build:ship', function () { panelDirty = true; });
    B.on('build:made', function () { panelDirty = true; });
    B.on('wormhole:enter', function (p) { inWorm = true; if (review.on) setReview(false); try { jumpOut(p && p.entity && p.entity.position); } catch (e) { fail('wh:enter', e); } });
    B.on('wormhole:exit', function () { inWorm = false; haveLast = false; try { if (jumpIn('wormhole')) HR.say('Flottan kom igenom maskhålet efter oss. Skepp som vaktar, bryter eller utforskar blev kvar där de var.', { key: 'fleet-wormhole', tone: 'info' }); } catch (e) { fail('wh:exit', e); } });
    B.on('wormhole:bounce', function () { inWorm = false; haveLast = false; try { jumpIn('wormhole'); } catch (e) {} });
    B.on('mode', function () { if (review.on) setReview(false); visT = 0; });
    B.on('place:enter', function () { visT = 0; }); B.on('place:exit', function () { visT = 0; });
    HR.fleet = {
      ships: function () { var out = []; for (var i = 0; i < ships.length; i++) { var s = ships[i]; if (s.isLys) continue; out.push({ uid: s.uid, unit: s.unit, object3D: s.group, position: s.pos, command: s.unit.command, visible: s.vis }); } return out; },
      flagship: flagship, setPlayerShip: function (uid) { try { return setPlayerShip(uid == null ? null : (typeof uid === 'object' ? uid.uid : uid)); } catch (e) { fail('setPlayerShip', e); return false; } },
      playerShip: playerUnit, canPilot: canPilot, review: setReview, displayLength: dispLen,
      _lineup: function (on, yaw, pitch) { lineup = !!on; lineupQ = yaw == null ? null : new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch || 0, yaw, 0, 'YXZ')); }
    };
    inited = true;
    if (HR.state.started || (HR.units && HR.units.list && HR.units.list().length && false)) rebuild();
  }

  function update(dt, t) {
    if (!inited) return;
    uTime.value = t;
    var P = HR.player, i;
    pFwd.set(0, 0, -1).applyQuaternion(P.quaternion); pUp.set(0, 1, 0).applyQuaternion(P.quaternion); pRight.set(1, 0, 0).applyQuaternion(P.quaternion);
    if (haveLast && !inWorm && P.position.distanceToSquared(lastP) > 700 * 700) {        // spelaren flyttades (tidsresa, landning, teleport)
      for (i = 0; i < ships.length; i++) { var s0 = ships[i]; if (!s0.self && s0.st !== ST_GONE && (FOLLOW[s0.cmd] || !knownCmd(s0.cmd))) { s0.st = ST_GONE; s0.timer = 1e9; s0.vis = false; s0.group.visible = false; } }
      jumpIn('teleport');
    }
    lastP.copy(P.position); haveLast = true;
    if (!ships.length) { if (flashes.length) updateFlashes(dt); return; }
    layout(t);
    for (i = 0; i < ships.length; i++) {
      var s = ships[i]; step(s, dt, t);
      var gm = s.body.glowMat; if (gm) { if (gm.uniforms.uThr) gm.uniforms.uThr.value = s.thr; if (s.body.cloud) gm.uniforms.uPx.value = HR.renderer ? HR.renderer.domElement.height : 700; }
    }
    visT -= dt; if (visT <= 0) { visT = 0.35; updateVisibility(); }
    updateFlashes(dt);
    updateReview(dt);
    if (saveT > 0) { saveT -= dt; if (saveT <= 0) persist(); }
    panelT -= dt; if (panelT <= 0) { panelT = 0.3; if (panelDirty && panel && panel.isOpen && document.activeElement && document.activeElement.tagName !== 'SELECT' && !(document.activeElement.classList && document.activeElement.classList.contains('fleet-in'))) renderPanel(); else if (panelDirty && panel && panel.isOpen && !document.activeElement) renderPanel(); }
  }
  function updateFlashes(dt) {
    for (var i = 0; i < flashes.length; i++) {
      var f = flashes[i]; if (f.t >= 1) continue;
      f.t += dt / 0.6; var k = Math.min(1, f.t), sc = f.size * (0.3 + 1.6 * Math.sqrt(k));
      f.s.scale.set(sc, sc, 1); f.s.material.opacity = (1 - k) * (1 - k); if (k >= 1) f.s.visible = false;
    }
  }

  HR.register({ id: 'fleet', init: function () { try { init(); } catch (e) { fail('init', e); } }, update: update });
})();
