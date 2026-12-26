/* Hyperrealm — eva.js  (modul-id 'eva')
   1) HR.shipModel — utsidan av fraktaren "Lyssnaren" (egen design: lång asymmetrisk skrovbalk, nos
      förskjuten åt babord, sensorbom åt styrbord, lastkapslar längs sidorna, två förskjutna
      motorgondoler, stor vikbar parabolantenn på ryggen). Finns direkt när filen laddats.
        HR.shipModel.create({gear:true, lights:true, engines:true}) -> THREE.Group
            Modellkoordinater: origo i skrovets mitt, nosen mot −Z, +Y upp, 1 enhet = 1 m.
            Lägsta punkt (landställets fötter) y = −4.2  -> ställ modellen på y = 4.2 över marken.
            gear:false  = infällt landställ och ingen ramp (lägsta punkt y ≈ −2.4).
            group.userData = { setThrottle(0..1), dish (Object3D, rotation.order 'YXZ'), setDish(az, el),
                               engines:[fx.engineGlow...], dispose() }
        .length 34   .width   .deckY 2 (ryggdäckets höjd)   .gearY −4.2
        .hatch  {x,y,z}  bordningsluckan i babords sida (rampens topp)
        .ramp   {x,y,z}  rampens fot på marken (här ställer man sig för "Gå ombord")
        .topHatch {x,y,z}  ryggluckan (EVA) uppe på däck
        .bbox { min:[x,y,z], max:[x,y,z] }  (med landställ och ramp; antennen inräknad)
        .colliders(opts) -> [[minx,miny,minz,maxx,maxy,maxz], ...] grova lådor i modellkoordinater
   2) Platsen 'hull' (attached, space:true, sun:1.2): gå på skrovets rygg med magnetkängor.
      Spawn 'airlock'. Luckan -> HR.enterPlace('ship',{spawn:'airlock'}). Uppgifter: rikta om
      huvudantennen (flagga 'antenna-aligned', 'gift'{kind:'tuner-range', source:'eva'}), laga ett
      mikrometeorithål (kostar råvaror ur HR.inv, flagga 'hull-patched'), läsa skrovplåten.
      Kliver man över kanten drar säkerhetslinan tillbaka en.
      Egna händelser: 'eva:aligned' {}, 'eva:patched' {}, 'eva:fell' {}.
      Sparat: HR.save 'eva' { aligned:ms, patched:ms }.
   3) Finns inte platsen 'ship' läggs flyghandlingen "Gå ut på skrovet" till som reserv.
   4) Rymdpromenadskänsla (bara på 'hull'): visirets HUD (syre, dräkttryck, linans längd, kängor), syret
      räcker 10 min (varning vid 30 % och 10 %, vid 0 % drar linan in dig), en synlig säkerhetslina från
      luckan till midjan, långsammare magnetsteg (HR.walk.speedMul), motorerna glöder akterut, och en
      svetsuppgift: en spricka i däcket svetsas med fabrikatorn (HR.tools-mål kind 'weld'; följ den
      glödande änden). Flagga 'hull-welded', händelse 'eva:welded' {}, sparas i 'eva'.welded. */
(function () {
  'use strict';
  var HR = window.HR; if (!HR) return;
  var THREE = HR.THREE, U = HR.util;
  function FX() { return HR.fx || null; }
  function fail(w, e) { if (HR.fail) HR.fail('eva:' + w, e); }

  var LENGTH = 34, DECK_Y = 2.0, GEAR_Y = -4.2;
  var HATCH = { x: -3.95, y: -2.0, z: -5.5 }, RAMP = { x: -7.7, y: -4.2, z: -5.5 }, TOP_HATCH = { x: 0, y: DECK_Y, z: -6.3 };
  var MAST = { x: 1.0, z: 6.0, pivotY: 5.6 }, DISH_R = 3.2, DISH_F = 2.2;
  var DISH_OK = { az: 0.65, el: -0.5 }, DISH_OFF = { az: 2.5, el: 0.9 };
  // räcken längs däckets kanter: [x, z0, z1] (+ en tvärgående i fören). Luckor = där man kan kliva över kanten.
  var RAILS = [[1.75, -9.5, -1.5], [1.75, 0.5, 10.5], [-1.75, -9.5, 2.0], [-1.75, 4.0, 10.5]];
  var BOW_RAIL = { z: -9.5, x0: -1.75, x1: 1.75 };
  var LAMPS = [[1.75, -4.0], [-1.75, 0.5], [1.75, 9.0]];
  var CRATE = { x: -1.15, z: 8.4 }, CONSOLE = { x: 1.0, z: 5.15 };

  // ------------------------------------------------------------------ delade uniformer (lanternor)
  var uT = { value: 0 }, uH = { value: 800 };

  // ------------------------------------------------------------------ geometrihjälp
  var _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3(), _col = new THREE.Color();
  var YAX = new THREE.Vector3(0, 1, 0);
  function box(w, h, d) { var f = FX(); return f && f.geo && f.geo.box ? f.geo.box(w, h, d) : new THREE.BoxGeometry(w, h, d); }

  // Loft: åttkantigt tvärsnitt (avfasade hörn) genom stationer längs Z. Plattskuggat, UV i meter, vertexfärg.
  // station = [z, x, y, w, h, ct, cb]; colFn(j, i) -> hex för sida j (0 fas uppe styrbord, 1 styrbords sida,
  // 2 fas nere styrbord, 3 botten, 4 fas nere babord, 5 babords sida, 6 fas uppe babord, 7 ovansida) i segment i.
  function ring(s) {
    var x = s[1], y = s[2], hw = s[3] / 2, hh = s[4] / 2, ct = s[5], cb = s[6];
    return [[x + hw - ct, y + hh], [x + hw, y + hh - ct], [x + hw, y - hh + cb], [x + hw - cb, y - hh], [x - hw + cb, y - hh], [x - hw, y - hh + cb], [x - hw, y + hh - ct], [x - hw + ct, y + hh]];
  }
  function loft(st, colFn, caps) {
    var pos = [], nor = [], uv = [], col = [];
    function tri(ax, ay, az, bx, by, bz, cx, cy, cz, rx, ry, rz, u0, v0, u1, v1, u2, v2, c) {
      _a.set(bx - ax, by - ay, bz - az); _b.set(cx - ax, cy - ay, cz - az); _n.crossVectors(_a, _b);
      if (_n.lengthSq() < 1e-10) return;
      _n.normalize();
      if (_n.x * rx + _n.y * ry + _n.z * rz < 0) { var t; t = bx; bx = cx; cx = t; t = by; by = cy; cy = t; t = bz; bz = cz; cz = t; t = u1; u1 = u2; u2 = t; t = v1; v1 = v2; v2 = t; _n.negate(); }
      pos.push(ax, ay, az, bx, by, bz, cx, cy, cz); uv.push(u0, v0, u1, v1, u2, v2);
      _col.set(c == null ? 0xffffff : c);
      for (var k = 0; k < 3; k++) { nor.push(_n.x, _n.y, _n.z); col.push(_col.r, _col.g, _col.b); }
    }
    var R = st.map(ring), i, j;
    for (i = 0; i < st.length - 1; i++) {
      var A = R[i], B = R[i + 1], z0 = st[i][0], z1 = st[i + 1][0], cx = (st[i][1] + st[i + 1][1]) / 2, cy = (st[i][2] + st[i + 1][2]) / 2, u = 0;
      for (j = 0; j < 8; j++) {
        var k = (j + 1) % 8, a = A[j], b = A[k], c = B[k], d = B[j], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        var mx = (a[0] + b[0] + c[0] + d[0]) / 4 - cx, my = (a[1] + b[1] + c[1] + d[1]) / 4 - cy, cc = colFn ? colFn(j, i) : null;
        var sg = j >= 4 && j <= 6 ? 1 : -1, v0 = sg * u, v1 = sg * (u + len), ua = sg * z0, ub = sg * z1;   // U längs skrovet, V runt: texturens text står rätt på båda sidor
        tri(a[0], a[1], z0, b[0], b[1], z0, c[0], c[1], z1, mx, my, 0, ua, v0, ua, v1, ub, v1, cc);
        tri(a[0], a[1], z0, c[0], c[1], z1, d[0], d[1], z1, mx, my, 0, ua, v0, ub, v1, ub, v0, cc);
        u += len;
      }
    }
    if (caps !== false) [0, st.length - 1].forEach(function (si) {
      var rr = R[si], z = st[si][0], x0 = st[si][1], y0 = st[si][2], dir = si === 0 ? -1 : 1, cc = colFn ? colFn(si === 0 ? 8 : 9, si) : null;
      for (var q = 0; q < 8; q++) { var p = rr[q], p2 = rr[(q + 1) % 8]; tri(x0, y0, z, p[0], p[1], z, p2[0], p2[1], z, 0, 0, dir, x0, y0, p[0], p[1], p2[0], p2[1], cc); }
    });
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  }
  // en kopia med omvänd lindning och normaler (för tunna skal som ska synas från båda håll)
  function flipped(g) {
    var f = g.clone(), n = f.attributes.normal, i;
    for (i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
    if (f.index) { var ia = f.index.array; for (i = 0; i < ia.length; i += 3) { var t = ia[i + 1]; ia[i + 1] = ia[i + 2]; ia[i + 2] = t; } }
    return f;
  }
  function strutMatrix(a, b) {
    _a.set(a[0], a[1], a[2]); _b.set(b[0], b[1], b[2]); _c.subVectors(_b, _a); var len = _c.length(); _c.multiplyScalar(1 / (len || 1));
    var q = new THREE.Quaternion().setFromUnitVectors(YAX, _c);
    return { m: new THREE.Matrix4().compose(_a.clone().add(_b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)), len: len };
  }
  function dishProfile(R, f, r0, n) { var pts = []; for (var i = 0; i <= n; i++) { var r = r0 + (R - r0) * i / n; pts.push(new THREE.Vector2(r, r * r / (4 * f))); } return pts; }

  // ------------------------------------------------------------------ färger
  var C = { white: 0xd9dcd6, light: 0xb9bfc0, grey: 0x868d93, dark: 0x41474e, belly: 0x5a6067, black: 0x1c2026, ochre: 0xd08a24, teal: 0x3c8f8c, rust: 0xa4472f, yellow: 0xe0b62a, steel: 0xaab2ba };

  // ------------------------------------------------------------------ delar (byggs en gång per gear-läge)
  var built = {};
  function buildParts(gear) {
    var key = gear ? 'g' : 'n'; if (built[key]) return built[key];
    var f = FX(), P = { hull: [], panel: [], metal: [], deck: [], canopy: [], lit: [], dish: [] }, lights = [];
    function put(k, geometry, o) { o = o || {}; o.geometry = geometry; P[k].push(o); return o; }
    function bx(k, w, h, d, x, y, z, color, rot) { return put(k, box(w, h, d), { position: [x, y, z], rotation: rot, color: color }); }
    function cyl(k, rTop, rBot, len, seg, x, y, z, color, rot, open) {
      return put(k, new THREE.CylinderGeometry(rTop, rBot, len, seg || 12, 1, !!open), { position: [x, y, z], rotation: rot, color: color, uv: [Math.PI * (rTop + rBot), len] });
    }
    function strut(k, a, b, r, color, seg) { var s = strutMatrix(a, b); return put(k, new THREE.CylinderGeometry(r, r, s.len, seg || 6, 1, false), { matrix: s.m, color: color, uv: [Math.PI * 2 * r, s.len] }); }
    function light(x, y, z, color, size, rate, phase) { lights.push({ p: [x, y, z], c: color, s: size, r: rate || 0, ph: phase || 0 }); }
    var RX = Math.PI / 2;

    // ---- skrovbalk + nos (nosen förskjuten åt babord)
    var spine = [
      [-17.0, -1.45, -0.65, 1.2, 0.8, 0.3, 0.3],
      [-16.4, -1.40, -0.60, 2.2, 1.5, 0.5, 0.5],
      [-14.5, -1.10, -0.35, 3.6, 2.6, 0.8, 0.9],
      [-12.0, -0.50, -0.10, 5.0, 3.5, 1.0, 1.1],
      [-10.0, 0, 0, 6.0, 4.0, 1.0, 1.2],
      [-9.3, 0, 0, 6.0, 4.0, 1.0, 1.2],
      [8.3, 0, 0, 6.0, 4.0, 1.0, 1.2],
      [9.0, 0, 0, 6.0, 4.0, 1.0, 1.2],
      [11.5, 0, 0.05, 5.0, 3.6, 0.9, 1.0],
      [13.5, 0, 0.15, 3.4, 2.6, 0.7, 0.8]
    ];
    put('hull', loft(spine, function (j, i) {
      if (j === 8) return C.dark; if (j === 9) return C.dark;
      if (j === 3) return C.belly; if (j === 2 || j === 4) return C.grey;
      if ((i === 4 || i === 6) && j !== 7) return C.ochre;
      if (j === 7) return i < 4 ? C.white : C.light;
      return C.white;
    }));
    // köl, bukpaneler, akterlucka
    bx('panel', 1.4, 0.4, 15, 0, -2.2, 0.5, C.dark);
    bx('panel', 2.6, 0.12, 3.2, 0, -2.04, -6.5, C.grey); bx('panel', 2.6, 0.12, 3.2, 0, -2.04, 6.0, C.grey);
    bx('panel', 2.2, 1.5, 0.12, 0, 0.15, 13.52, C.black);
    bx('metal', 2.6, 0.12, 0.2, 0, 1.0, 13.55, C.steel); bx('metal', 2.6, 0.12, 0.2, 0, -0.7, 13.55, C.steel);
    // sidolister och serviceluckor längs fasningarna
    [-1, 1].forEach(function (s) {
      bx('panel', 0.14, 0.5, 18.6, s * 3.02, 0.72, -0.5, C.dark);
      for (var i = 0; i < 6; i++) put('panel', box(0.9, 0.05, 1.5), { position: [s * 2.52, 1.52, -7.8 + i * 3.1], rotation: [0, 0, -s * Math.PI / 4], color: i % 2 ? C.grey : C.dark });
      bx('hull', 0.1, 0.9, 2.4, s * 3.0, 0.0, 7.6, C.white);
    });
    // ryggdäck (gångyta)
    bx('deck', 3.3, 0.05, 20, 0, DECK_Y + 0.015, 0.5);
    bx('metal', 0.08, 0.06, 20, 1.66, DECK_Y + 0.03, 0.5, C.steel); bx('metal', 0.08, 0.06, 20, -1.66, DECK_Y + 0.03, 0.5, C.steel);

    // ---- cockpitkåpa på nosen
    put('canopy', loft([
      [-15.3, -1.25, 0.55, 1.3, 0.5, 0.2, 0.05],
      [-14.0, -1.00, 1.05, 2.3, 1.0, 0.4, 0.05],
      [-12.0, -0.55, 1.62, 2.9, 1.25, 0.5, 0.05],
      [-10.4, -0.30, 1.85, 2.6, 0.9, 0.4, 0.05]
    ]));
    [[-14.0, -1.00, 1.05, 2.36, 1.06], [-12.0, -0.55, 1.62, 2.96, 1.31]].forEach(function (r) {
      put('hull', loft([[r[0] - 0.07, r[1], r[2], r[3], r[4], 0.42, 0.05], [r[0] + 0.07, r[1], r[2], r[3], r[4], 0.42, 0.05]], function () { return C.light; }));
    });
    bx('hull', 0.12, 0.1, 4.6, -0.78, 2.2, -12.6, C.light, [0.26, 0.14, 0]);
    // antennspröt på nosen
    strut('metal', [-1.9, 0.5, -15.2], [-2.2, 3.3, -14.6], 0.03, C.steel, 5);
    strut('metal', [-0.5, 0.6, -15.4], [-0.3, 2.6, -15.0], 0.025, C.steel, 5);

    // ---- sensorbom åt styrbord fram
    bx('hull', 1.5, 1.3, 2.8, 2.25, 0.7, -9.4, C.light);
    strut('metal', [2.3, 0.7, -10.6], [2.3, 0.7, -16.2], 0.2, C.steel, 10);
    cyl('metal', 0.3, 0.3, 0.35, 10, 2.3, 0.7, -12.2, C.dark, [RX, 0, 0]); cyl('metal', 0.3, 0.3, 0.35, 10, 2.3, 0.7, -14.4, C.dark, [RX, 0, 0]);
    strut('metal', [1.15, 0.1, -13.6], [2.3, 0.7, -12.9], 0.07, C.steel, 5);
    strut('metal', [0.6, -0.2, -14.6], [2.3, 0.7, -14.4], 0.07, C.steel, 5);
    bx('hull', 0.8, 0.8, 1.0, 2.3, 0.7, -16.3, C.white);
    bx('panel', 0.84, 0.3, 0.5, 2.3, 0.7, -16.3, C.ochre);
    (function () {   // liten skål i bomens spets, riktad framåt
      var g = new THREE.LatheGeometry(dishProfile(0.55, 0.45, 0.02, 4), 14);
      [g, flipped(g)].forEach(function (gg) { put('hull', gg, { position: [2.3, 0.7, -16.82], rotation: [-RX, 0, 0], color: C.white, uv: [3, 0.6] }); });
      strut('metal', [2.3, 0.7, -16.8], [2.3, 0.7, -16.62], 0.04, C.dark, 5);
    })();

    // ---- lastkapslar
    function pod(s, zc, color, L) {
      var x = s * 4.3, y = -0.45, z0 = zc - L / 2, z1 = zc + L / 2;
      put('hull', loft([[z0, x, y, 1.7, 2.0, 0.4, 0.4], [z0 + 0.35, x, y, 2.3, 2.6, 0.55, 0.55], [z1 - 0.35, x, y, 2.3, 2.6, 0.55, 0.55], [z1, x, y, 1.7, 2.0, 0.4, 0.4]], function (j, i) {
        if (j >= 8) return C.dark; if (i !== 1) return C.grey; return j === 3 ? C.belly : color;
      }));
      bx('panel', 0.06, 1.2, L - 1.6, x + s * 1.16, y, zc, C.light);                 // lastlucka på utsidan
      bx('metal', 0.08, 0.1, L - 1.5, x + s * 1.2, y + 0.65, zc, C.steel);
      [-1.25, 1.25].forEach(function (dz) { bx('panel', 1.0, 1.1, 0.45, s * 3.2, y + 0.1, zc + dz, C.dark); bx('metal', 0.5, 1.5, 0.2, s * 3.25, y + 0.1, zc + dz, C.steel); });
    }
    pod(1, -7.0, C.ochre, 4.2); pod(1, -2.4, C.light, 4.2); pod(1, 2.2, C.ochre, 4.2);
    pod(-1, -0.4, C.teal, 4.2); pod(-1, 4.2, C.rust, 4.2);
    // bärbalk under kapslarna
    bx('panel', 0.35, 0.35, 13.6, 3.25, -1.55, -2.4, C.dark); bx('panel', 0.35, 0.35, 9.0, -3.25, -1.55, 1.9, C.dark);

    // ---- luftslussmodul i babords sida (bordningslucka)
    bx('hull', 1.1, 2.4, 2.4, -3.4, -0.8, -5.5, C.white);
    bx('panel', 0.08, 1.95, 1.25, -3.97, -0.98, -5.5, C.dark);
    bx('metal', 0.1, 2.1, 0.1, -3.98, -0.95, -6.2, C.steel); bx('metal', 0.1, 2.1, 0.1, -3.98, -0.95, -4.8, C.steel);
    bx('lit', 0.04, 0.07, 1.1, -3.99, 0.16, -5.5, 0xfff0c8);
    bx('hull', 0.06, 0.3, 2.4, -3.97, -1.85, -5.5, C.yellow);

    // ---- motorgondoler (förskjutna i höjd)
    var nac = [{ s: -1, x: -5.3, y: 1.0 }, { s: 1, x: 5.3, y: -0.2 }];
    nac.forEach(function (n) {
      var s = n.s, x = n.x, y = n.y;
      cyl('hull', 1.45, 1.1, 7.4, 20, x, y, 12.6, C.white, [RX, 0, 0], true);
      cyl('metal', 1.1, 0.78, 0.55, 20, x, y, 8.63, C.dark, [RX, 0, 0], true);
      put('metal', new THREE.ConeGeometry(0.55, 1.5, 14), { position: [x, y, 8.5], rotation: [-RX, 0, 0], color: C.steel, uv: [3, 1.5] });
      put('metal', new THREE.CircleGeometry(0.8, 20), { position: [x, y, 8.75], rotation: [0, Math.PI, 0], color: C.black });
      cyl('hull', 1.26, 1.22, 0.3, 20, x, y, 11.0, C.ochre, [RX, 0, 0], true);
      cyl('hull', 1.42, 1.39, 0.3, 20, x, y, 14.6, C.dark, [RX, 0, 0], true);
      cyl('metal', 1.12, 1.47, 0.7, 20, x, y, 16.65, C.dark, [RX, 0, 0], true);
      (function () { var g = new THREE.CylinderGeometry(1.08, 1.4, 0.68, 20, 1, true); put('metal', flipped(g), { position: [x, y, 16.65], rotation: [RX, 0, 0], color: C.black }); })();
      put('lit', new THREE.CircleGeometry(1.3, 20), { position: [x, y, 16.36], color: 0x9fdcff });
      put('lit', new THREE.RingGeometry(1.0, 1.1, 24), { position: [x, y, 16.98], color: 0xcdeeff });
      // stabilisator på utsidan och pylon in mot skrovet
      put('hull', box(0.14, 1.7, 2.8), { position: [x + s * 0.2, y + 1.9, 14.2], rotation: [-0.35, 0, -s * 0.18], color: C.light });
      var ax = s * 2.5, ay = 0.35, bxx = x - s * 1.1, dy = y - ay, dx = bxx - ax, len = Math.hypot(dx, dy);
      put('hull', box(len + 0.4, 0.5, 3.6), { position: [(ax + bxx) / 2, (ay + y) / 2, 10.9], rotation: [0, 0, Math.atan2(dy, dx)], color: C.light });
      put('panel', box(len * 0.6, 0.56, 1.2), { position: [(ax + bxx) / 2, (ay + y) / 2, 10.9], rotation: [0, 0, Math.atan2(dy, dx)], color: C.dark });
      light(x + s * 1.5, y, 12.5, s < 0 ? 0xff3a2a : 0x3aff6a, 0.9);
      light(x + s * 0.2, y + 2.75, 14.6, 0xffffff, 0.8, 0.9, s < 0 ? 0 : 0.5);
    });

    // ---- landställ + ramp
    if (gear) {
      var legs = [[-0.6, -11.3, -0.6, -1.85], [-2.9, 6.5, -2.0, -1.7], [2.9, 6.5, 2.0, -1.7]];
      legs.forEach(function (l, i) {
        var fx0 = l[0], z = l[1], tx = l[2], ty = l[3];
        strut('metal', [tx, ty, z], [fx0, -3.95, z], 0.16, C.steel, 8);
        strut('metal', [tx, ty, z + 1.3], [fx0, -3.5, z + 0.1], 0.07, C.dark, 6);
        strut('metal', [tx, ty, z - 1.3], [fx0, -3.5, z - 0.1], 0.07, C.dark, 6);
        cyl('metal', 0.24, 0.24, 0.5, 8, (tx + fx0) / 2 + (fx0 - tx) * 0.25, -3.3, z, C.dark, [0, 0, i === 0 ? 0 : (fx0 > 0 ? 0.42 : -0.42)]);
        bx('metal', i === 0 ? 0.9 : 1.2, 0.2, i === 0 ? 1.2 : 1.6, fx0, GEAR_Y + 0.1, z, C.dark);
        bx('panel', 0.08, 1.0, 1.6, tx + (i === 0 ? 0.5 : (tx > 0 ? -0.55 : 0.55)), ty - 0.55, z, C.grey);
      });
      // ramp från bordningsluckan ned till marken åt babord
      var rx0 = -3.9, ry0 = -2.0, rx1 = RAMP.x + 0.1, ry1 = GEAR_Y + 0.11, rl = Math.hypot(rx1 - rx0, ry1 - ry0), ra = Math.atan2(ry1 - ry0, rx1 - rx0);
      put('deck', box(rl, 0.08, 1.5), { position: [(rx0 + rx1) / 2, (ry0 + ry1) / 2, -5.5], rotation: [0, 0, ra] });
      [-0.8, 0.8].forEach(function (dz) {
        put('metal', box(rl, 0.16, 0.1), { position: [(rx0 + rx1) / 2, (ry0 + ry1) / 2 - 0.02, -5.5 + dz], rotation: [0, 0, ra], color: C.steel });
        put('lit', box(rl * 0.9, 0.03, 0.03), { position: [(rx0 + rx1) / 2, (ry0 + ry1) / 2 + 0.09, -5.5 + dz * 0.93], rotation: [0, 0, ra], color: 0xffe9b0 });
      });
      strut('metal', [-4.0, -0.6, -6.3], [-6.2, -3.2, -6.3], 0.035, C.steel, 5); strut('metal', [-4.0, -0.6, -4.7], [-6.2, -3.2, -4.7], 0.035, C.steel, 5);
    } else {
      bx('panel', 1.0, 0.08, 1.8, -0.6, -2.02, -11.3, C.grey);
    }

    // ---- däcksutrustning: räcken, lyktstolpar, lucka, mast, konsol, utriggare med småskålar, låda
    function rail(x0, z0, x1, z1) {
      var y = DECK_Y, L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 2));
      strut('metal', [x0, y + 1.05, z0], [x1, y + 1.05, z1], 0.035, C.steel, 6);
      strut('metal', [x0, y + 0.55, z0], [x1, y + 0.55, z1], 0.022, C.steel, 5);
      for (var i = 0; i <= n; i++) { var k = i / n, px = x0 + (x1 - x0) * k, pz = z0 + (z1 - z0) * k; strut('metal', [px, y, pz], [px, y + 1.05, pz], 0.03, C.steel, 6); }
    }
    RAILS.forEach(function (r) { rail(r[0], r[1], r[0], r[2]); });
    rail(BOW_RAIL.x0, BOW_RAIL.z, BOW_RAIL.x1, BOW_RAIL.z);
    // varselmålning vid öppningarna
    bx('hull', 0.3, 0.02, 2.0, 1.78, DECK_Y + 0.01, -0.5, C.yellow); bx('hull', 0.3, 0.02, 2.0, -1.78, DECK_Y + 0.01, 3.0, C.yellow);
    bx('hull', 3.3, 0.02, 0.3, 0, DECK_Y + 0.045, 10.4, C.yellow);
    LAMPS.forEach(function (l) {
      var s = l[0] > 0 ? 1 : -1;
      strut('metal', [l[0], DECK_Y, l[1]], [l[0], DECK_Y + 2.7, l[1]], 0.045, C.steel, 6);
      strut('metal', [l[0], DECK_Y + 2.7, l[1]], [l[0] - s * 0.5, DECK_Y + 2.8, l[1]], 0.035, C.steel, 6);
      bx('metal', 0.34, 0.08, 0.2, l[0] - s * 0.5, DECK_Y + 2.78, l[1], C.dark);
      bx('lit', 0.28, 0.03, 0.15, l[0] - s * 0.5, DECK_Y + 2.73, l[1], 0xfff0d0);
      light(l[0] - s * 0.5, DECK_Y + 2.7, l[1], 0xffe6c0, 0.7);
    });
    // rygglucka (EVA): karm, öppet lock, ljusring
    cyl('metal', 0.9, 0.95, 0.16, 20, TOP_HATCH.x, DECK_Y + 0.08, TOP_HATCH.z, C.steel);
    cyl('panel', 0.74, 0.74, 0.18, 20, TOP_HATCH.x, DECK_Y + 0.085, TOP_HATCH.z, C.black);
    put('lit', new THREE.TorusGeometry(0.78, 0.03, 6, 28), { position: [TOP_HATCH.x, DECK_Y + 0.17, TOP_HATCH.z], rotation: [RX, 0, 0], color: 0x8fffc0 });
    cyl('hull', 0.82, 0.82, 0.1, 20, TOP_HATCH.x, DECK_Y + 0.85, TOP_HATCH.z - 1.0, C.light, [RX - 0.12, 0, 0]);
    cyl('metal', 0.2, 0.2, 0.14, 10, TOP_HATCH.x, DECK_Y + 0.86, TOP_HATCH.z - 0.93, C.steel, [RX - 0.12, 0, 0]);
    bx('metal', 0.5, 0.14, 0.14, TOP_HATCH.x, DECK_Y + 0.1, TOP_HATCH.z - 0.92, C.dark);
    // antennmast
    bx('hull', 1.1, 0.5, 1.1, MAST.x, DECK_Y + 0.25, MAST.z, C.light);
    cyl('metal', 0.2, 0.32, MAST.pivotY - DECK_Y - 0.55, 12, MAST.x, (DECK_Y + 0.5 + MAST.pivotY - 0.05) / 2, MAST.z, C.steel);
    cyl('metal', 0.36, 0.36, 0.25, 12, MAST.x, DECK_Y + 1.6, MAST.z, C.dark);
    put('metal', new THREE.SphereGeometry(0.38, 14, 10), { position: [MAST.x, MAST.pivotY, MAST.z], color: C.dark, uv: [2, 1] });
    [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].forEach(function (d) { strut('metal', [MAST.x + d[0], DECK_Y + 0.5, MAST.z + d[1]], [MAST.x + d[0] * 0.2, DECK_Y + 2.4, MAST.z + d[1] * 0.2], 0.04, C.steel, 5); });
    // konsol vid masten (skärmen läggs till av platsen)
    bx('panel', 0.7, 1.0, 0.4, CONSOLE.x, DECK_Y + 0.5, CONSOLE.z, C.dark);
    put('panel', box(0.74, 0.5, 0.08), { position: [CONSOLE.x, DECK_Y + 1.12, CONSOLE.z - 0.1], rotation: [0.5, 0, 0], color: C.grey });
    // utriggare med två småskålar åt styrbord
    strut('metal', [1.7, DECK_Y + 0.1, 3.0], [5.7, DECK_Y + 0.9, 3.0], 0.11, C.steel, 8);
    strut('metal', [3.05, 0.9, 3.0], [4.4, DECK_Y + 0.6, 3.0], 0.06, C.steel, 5);
    bx('hull', 0.7, 0.4, 0.7, 1.9, DECK_Y + 0.2, 3.0, C.light);
    [[4.0, 0.3, -0.5, 0.5], [5.6, -0.2, -0.35, -0.6]].forEach(function (d) {
      var by = DECK_Y + 0.1 + (d[0] - 1.7) * 0.2;
      strut('metal', [d[0], by, 3.0], [d[0], by + 0.8, 3.0], 0.06, C.steel, 6);
      var g = new THREE.LatheGeometry(dishProfile(0.85, 0.6, 0.03, 5), 18), m = new THREE.Matrix4().compose(new THREE.Vector3(d[0], by + 0.85, 3.0), new THREE.Quaternion().setFromEuler(new THREE.Euler(d[2], d[1], d[3], 'YXZ')), new THREE.Vector3(1, 1, 1));
      put('hull', g, { matrix: m, color: C.white, uv: [5, 0.9] }); put('hull', flipped(g), { matrix: m, color: C.light, uv: [5, 0.9] });
      var tip = new THREE.Vector3(0, 0.6, 0).applyMatrix4(m), base = new THREE.Vector3(0, 0, 0).applyMatrix4(m);
      strut('metal', [base.x, base.y, base.z], [tip.x, tip.y, tip.z], 0.025, C.dark, 5);
    });
    // verktygslåda och kabeltrumma
    bx('hull', 0.8, 0.7, 0.8, CRATE.x, DECK_Y + 0.38, CRATE.z, C.ochre); bx('metal', 0.84, 0.06, 0.84, CRATE.x, DECK_Y + 0.5, CRATE.z, C.dark);
    cyl('metal', 0.32, 0.32, 0.5, 12, CRATE.x, DECK_Y + 0.35, CRATE.z + 0.95, C.dark, [0, 0, RX]);
    cyl('metal', 0.4, 0.4, 0.05, 12, CRATE.x - 0.27, DECK_Y + 0.43, CRATE.z + 0.95, C.steel, [0, 0, RX]); cyl('metal', 0.4, 0.4, 0.05, 12, CRATE.x + 0.27, DECK_Y + 0.43, CRATE.z + 0.95, C.steel, [0, 0, RX]);
    // ventiler och värmeväxlare på ryggen utanför räckena finns inte plats för; lägg dem på akterkonen
    bx('panel', 1.6, 0.3, 1.4, 0, 1.95, 12.2, C.dark, [-0.12, 0, 0]);
    bx('metal', 1.7, 0.06, 0.1, 0, 2.08, 11.8, C.steel); bx('metal', 1.7, 0.06, 0.1, 0, 2.03, 12.2, C.steel); bx('metal', 1.7, 0.06, 0.1, 0, 1.98, 12.6, C.steel);

    // ---- lanternor
    light(2.3, 0.7, -17.05, 0xffffff, 0.7);
    light(-1.45, -0.2, -17.05, 0xcfe6ff, 0.6);
    light(0, -2.45, 0.5, 0xff4030, 0.9, 0.7, 0.2);
    light(0, 1.6, 13.6, 0xffffff, 0.8, 1.1, 0.6);
    light(-3.99, 0.3, -5.5, 0xffe9b0, 0.5);
    light(TOP_HATCH.x, DECK_Y + 0.25, TOP_HATCH.z, 0x8fffc0, 0.5);
    // fönsterrad (lyser varmt) längs styrbords övre fasning på nosen + hyttventiler
    for (var w = 0; w < 3; w++) bx('lit', 0.03, 0.24, 0.42, 3.015, -0.05, 4.75 + w * 0.62, 0xffe2a8);

    // ---- huvudantennen (egen mesh, vrids). Lokalt: pivot i origo, siktlinje längs +Y.
    (function () {
      var N = 12, off = 0.55, gap = 0.035;
      for (var i = 0; i < N; i++) {
        var g = new THREE.LatheGeometry(dishProfile(DISH_R, DISH_F, 0.5, 6), 2, i / N * Math.PI * 2 + gap, Math.PI * 2 / N - gap * 2);
        put('dish', g, { position: [0, off, 0], color: i % 2 ? C.white : 0xc6cbc8, uv: [1.6, 3.2] });
        put('dish', flipped(g), { position: [0, off, 0], color: i % 2 ? C.light : C.grey, uv: [1.6, 3.2] });
        var a = (i + 0.5) / N * Math.PI * 2 + gap * 0, r1 = DISH_R * 0.98, a0 = i / N * Math.PI * 2;   // revben på baksidan längs varje skarv (LatheGeometry: x = r sin φ, z = r cos φ)
        strutTo('dish', [Math.sin(a0) * 0.45, off - 0.05, Math.cos(a0) * 0.45], [Math.sin(a0) * r1, off + r1 * r1 / (4 * DISH_F) - 0.04, Math.cos(a0) * r1], 0.035, C.grey);
        if (i % 4 === 0) strutTo('dish', [Math.sin(a) * DISH_R * 0.96, off + DISH_R * DISH_R * 0.92 / (4 * DISH_F), Math.cos(a) * DISH_R * 0.96], [Math.sin(a) * 0.18, off + DISH_F - 0.1, Math.cos(a) * 0.18], 0.03, C.steel);
      }
      function strutTo(k, p, q, r, color) { var s = strutMatrix(p, q); put(k, new THREE.CylinderGeometry(r, r, s.len, 5, 1, false), { matrix: s.m, color: color, uv: [0.3, s.len] }); }
      put('dish', new THREE.TorusGeometry(DISH_R, 0.05, 5, 48), { position: [0, off + DISH_R * DISH_R / (4 * DISH_F), 0], rotation: [RX, 0, 0], color: C.grey, uv: [20, 0.3] });
      put('dish', new THREE.CylinderGeometry(0.55, 0.3, 0.5, 12), { position: [0, off - 0.2, 0], color: C.dark, uv: [3, 0.5] });
      put('dish', new THREE.CylinderGeometry(0.22, 0.22, 0.5, 10), { position: [0, 0.1, 0], color: C.grey, uv: [1.4, 0.5] });
      put('dish', new THREE.CylinderGeometry(0.2, 0.28, 0.5, 10), { position: [0, off + DISH_F - 0.05, 0], color: C.ochre, uv: [1.5, 0.5] });
      put('dish', new THREE.ConeGeometry(0.3, 0.35, 10), { position: [0, off + DISH_F - 0.45, 0], rotation: [Math.PI, 0, 0], color: C.dark, uv: [1.5, 0.4] });
      put('dish', box(0.5, 0.5, 0.9), { position: [0, -0.05, 0], color: C.dark });
    })();

    var merge = f.geo.merge, geo = {};
    Object.keys(P).forEach(function (k) { if (P[k].length) geo[k] = merge(P[k]); });
    // lanternor som punkter
    var n = lights.length, lp = new Float32Array(n * 3), lc = new Float32Array(n * 3), lb = new Float32Array(n * 3);
    lights.forEach(function (l, i) { lp.set(l.p, i * 3); _col.set(l.c); lc[i * 3] = _col.r; lc[i * 3 + 1] = _col.g; lc[i * 3 + 2] = _col.b; lb[i * 3] = l.s; lb[i * 3 + 1] = l.r; lb[i * 3 + 2] = l.ph; });
    var lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3)); lg.setAttribute('aC', new THREE.BufferAttribute(lc, 3)); lg.setAttribute('aB', new THREE.BufferAttribute(lb, 3));
    lg.computeBoundingSphere();
    geo.lights = lg;
    built[key] = { geo: geo, nac: nac };
    return built[key];
  }

  // ------------------------------------------------------------------ material (delade)
  var mats = null;
  function materials() {
    if (mats) return mats;
    var f = FX(), M = f.mat;
    function vc(m) { m = m.clone(); m.vertexColors = true; m.name += ':eva'; return m; }
    mats = {
      hull: vc(M.hull({ tint: 0xffffff })), panel: vc(M.panel({ tint: 0xffffff })), metal: vc(M.metal({ tint: 0xffffff, brushed: true })),
      deck: M.deck({ tint: 0x444a52 }),
      canopy: new THREE.MeshStandardMaterial({ color: 0x070b12, roughness: 0.12, metalness: 0.95, envMap: f.envMap || null, envMapIntensity: 1.0, emissive: 0x070f1c }),
      lit: new THREE.MeshBasicMaterial({ vertexColors: true }),
      lights: new THREE.ShaderMaterial({
        uniforms: { uT: uT, uH: uH }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: 'attribute vec3 aC; attribute vec3 aB; uniform float uT; uniform float uH; varying vec3 vC;\nvoid main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;' +
          ' float on = aB.y > 0.0 ? 0.06 + step(0.86, fract(uT * aB.y + aB.z)) : 0.85 + 0.15 * sin(uT * 3.0 + aB.x * 40.0);' +
          ' gl_PointSize = clamp(aB.x * uH * 0.5 * projectionMatrix[1][1] / max(0.1, -mv.z), 3.0, 120.0); vC = aC * on; }',
        fragmentShader: 'varying vec3 vC;\nvoid main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - d), 2.4); float core = smoothstep(0.22, 0.0, d); gl_FragColor = vec4(vC * a * 1.3 + vec3(core) * dot(vC, vec3(0.4)), 1.0); }'
      })
    };
    mats.dish = mats.hull;
    return mats;
  }

  // ------------------------------------------------------------------ reservmodell (om fxkit saknas)
  function blockShip() {
    var g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x9aa2ab, roughness: 0.7, metalness: 0.3 });
    var a = new THREE.Mesh(new THREE.BoxGeometry(6, 4, 27), m); g.add(a);
    var b = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 8), m); b.position.set(-5.3, 1, 13); g.add(b);
    var c = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 8), m); c.position.set(5.3, -0.2, 13); g.add(c);
    var d = new THREE.Mesh(new THREE.BoxGeometry(1, 2.2, 1), m); d.position.set(0, -3.1, 6); g.add(d);
    var e = d.clone(); e.position.set(0, -3.1, -9); g.add(e);
    g.userData = { setThrottle: function () {}, setDish: function () {}, dish: null, engines: [], dispose: function () {} };
    return g;
  }

  // ------------------------------------------------------------------ HR.shipModel.create
  function create(opts) {
    opts = opts || {};
    var f = FX();
    if (!f || !f.mat || !f.geo || !f.geo.merge) return blockShip();
    var gear = opts.gear !== false, g = new THREE.Group(), parts, M;
    g.name = 'shipModel:lyssnaren';
    try { parts = buildParts(gear); M = materials(); } catch (err) { fail('shipModel', err); return blockShip(); }
    ['hull', 'panel', 'metal', 'deck', 'canopy', 'lit'].forEach(function (k) { if (parts.geo[k]) { var m = new THREE.Mesh(parts.geo[k], M[k]); m.name = 'ship:' + k; g.add(m); } });
    var dish = new THREE.Mesh(parts.geo.dish, M.dish); dish.name = 'ship:dish'; dish.rotation.order = 'YXZ'; dish.position.set(MAST.x, MAST.pivotY, MAST.z);
    dish.rotation.set(DISH_OK.el, DISH_OK.az, 0); g.add(dish);
    if (opts.lights !== false) { var pts = new THREE.Points(parts.geo.lights, M.lights); pts.name = 'ship:lights'; g.add(pts); }
    if (opts.name !== false && f.geo.label) try {
      [-1, 1].forEach(function (s) { var nm = f.geo.label('LYSSNAREN', { size: 0.3, color: '#1d2329', weight: 700 }); nm.position.set(s * 3.06, 0, 7.65); nm.rotation.y = s * Math.PI / 2; g.add(nm); });
    } catch (err) { fail('label', err); }
    var engines = [];
    if (opts.engines !== false && f.engineGlow) parts.nac.forEach(function (n) {
      try { var e = f.engineGlow({ color: 0x7fd6ff, size: 1.05 }); e.object.position.set(n.x, n.y, 16.9); e.setThrottle(opts.throttle == null ? 0.12 : opts.throttle); g.add(e.object); engines.push(e); } catch (err) { fail('engineGlow', err); }
    });
    g.userData = {
      dish: dish, engines: engines, gear: gear,
      setThrottle: function (k) { for (var i = 0; i < engines.length; i++) engines[i].setThrottle(k); },
      setDish: function (az, el) { dish.rotation.set(el, az, 0); },
      dispose: function () { for (var i = 0; i < engines.length; i++) engines[i].dispose(); engines.length = 0; if (g.parent) g.parent.remove(g); }   // geometrier/material är delade: kastas inte
    };
    return g;
  }
  // grova kollisionslådor i modellkoordinater (för parkerade skepp på marken)
  function modelColliders(opts) {
    var gear = !opts || opts.gear !== false;
    var c = [
      [-3, -2.4, -10, 3, 2.1, 13.5], [-2.6, -1.9, -17, 1.3, 1.9, -10], [1.5, 0, -17.1, 3.1, 1.4, -8],
      [3, -1.8, -9.1, 5.5, 0.9, 4.3], [-5.5, -1.8, -2.5, -3, 0.9, 6.3], [-4.0, -2.0, -6.7, -3, 0.4, -4.3],
      [-6.8, -0.5, 8.4, -3.8, 2.5, 17], [3.8, -1.7, 8.4, 6.8, 1.3, 17]
    ];
    if (gear) c.push([-1.1, GEAR_Y, -11.9, -0.1, -1.8, -10.7], [-3.5, GEAR_Y, 5.7, -2.3, -1.6, 7.3], [2.3, GEAR_Y, 5.7, 3.5, -1.6, 7.3]);
    return c;
  }
  HR.shipModel = {
    create: create, length: LENGTH, width: 13.6, deckY: DECK_Y, gearY: GEAR_Y,
    hatch: HATCH, ramp: RAMP, topHatch: TOP_HATCH,
    bbox: { min: [-7.8, GEAR_Y, -17.1], max: [6.8, 9.6, 17.0] },
    colliders: modelColliders, name: 'Lyssnaren'
  };

  // =================================================================== PLATSEN 'hull'
  var save = HR.save.get('eva', null) || {};
  var ALIGN_MS = 30 * 60000, HOLE_MS = 12 * 60000;
  function isAligned() { return !!save.aligned && Date.now() - save.aligned < ALIGN_MS; }
  function isPatched() { return !!save.patched && Date.now() - save.patched < HOLE_MS; }
  function persist() { HR.save.set('eva', save); }
  var PATCH_COST = { 'iron-nickel': 4, 'silicon': 2 };
  var HOLE = new THREE.Vector3(-0.65, 0.05, -1.9), PLAQUE = new THREE.Vector3(-0.95, 1.15, -9.25);
  var st = { model: null, dish: null, az: 0, el: 0, slew: 0, slewFrom: [0, 0], vent: null, sparks: null, holeMesh: null, patchMesh: null, beam: null,
             pull: 0, pullFrom: new THREE.Vector3(), pullTo: new THREE.Vector3(), safe: new THREE.Vector3(0, 0, -5), anchor: new THREE.Vector3(0, 1.0, -5), tmp: new THREE.Vector3(), tmp2: new THREE.Vector3(),
             group: null, holeLight: null, entered: 0 };

  // ------------------------------------------------------------------ rymdpromenadskänsla
  var WELD_MS = 20 * 60000, O2_SECS = 600;
  var ANCHOR = new THREE.Vector3(0.62, 0.28, -5.35);
  var SEAM_A = new THREE.Vector3(0.05, 0.052, 1.55), SEAM_B = new THREE.Vector3(1.25, 0.052, 2.15);
  var ev = { o2: 1, warn: 0, hud: null, el: {}, hudT: 0, tether: null, tPos: null, speed0: 1, run0: 1.9, onHull: false,
             weldK: 0, heat: 0, crackle: 0, seam: null, seamMat: null, target: null, front: null, engGlow: [], engLight: null, hitT: 0 };
  function isWelded() { return !!save.welded && Date.now() - save.welded < WELD_MS; }
  function hasFab() { try { return !!(HR.inv && HR.inv.hasItem && HR.inv.hasItem('fabrikatorn')); } catch (e) { return false; } }
  function buildSeam(group) {
    var L = SEAM_A.distanceTo(SEAM_B), g = new THREE.PlaneGeometry(L, 0.16, 40, 1);
    ev.seamMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      uniforms: { uK: { value: 0 }, uHeat: { value: 0 }, uT: uT },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uK; uniform float uHeat; uniform float uT; varying vec2 vUv;\n' +
        'float h(float n){ return fract(sin(n * 91.7) * 43758.5); } float vn(float x){ float i = floor(x), f = fract(x); return mix(h(i), h(i + 1.0), f * f * (3.0 - 2.0 * f)); }\n' +
        'void main(){ float u = vUv.x, v = vUv.y - 0.5;' +
        ' float jag = (vn(u * 23.0) - 0.5) * 0.28 + (vn(u * 71.0) - 0.5) * 0.1; float d = abs(v - jag);' +
        ' float crack = smoothstep(0.09, 0.0, d) * smoothstep(0.0, 0.04, u) * smoothstep(1.0, 0.96, u);' +
        ' float glowC = smoothstep(0.3, 0.0, d) * (0.25 + 0.15 * sin(uT * 3.0 + u * 9.0));' +
        ' vec4 c = vec4(0.02, 0.015, 0.012, crack * 0.95) + vec4(1.0, 0.45, 0.15, 0.0) * glowC * 0.0;' +
        ' if (u < uK) {' +                                                             // svetsfog: rippel + värme nära fronten
        '   float bead = smoothstep(0.42, 0.2, abs(v - jag)); float rip = 0.6 + 0.4 * sin(u * 260.0);' +
        '   float hot = exp(-(uK - u) * 9.0) * (0.35 + 0.65 * uHeat);' +
        '   vec3 metal = vec3(0.32, 0.3, 0.28) * rip + vec3(0.12, 0.08, 0.2) * smoothstep(0.25, 0.0, uK - u);' +
        '   vec3 col = mix(metal, vec3(1.6, 0.75, 0.25), hot) + vec3(1.0, 0.95, 0.8) * pow(hot, 3.0) * 1.5;' +
        '   c = vec4(col, bead);' +
        ' } else { float fr = exp(-(u - uK) * 30.0) * uHeat; c.rgb += vec3(1.0, 0.5, 0.15) * fr * crack * 2.0; c.a = max(c.a, fr * crack); }' +
        ' gl_FragColor = c; }'
    });
    var m = new THREE.Mesh(g, ev.seamMat); m.rotation.order = 'YXZ'; m.rotation.set(-Math.PI / 2, -Math.atan2(SEAM_B.z - SEAM_A.z, SEAM_B.x - SEAM_A.x), 0);
    m.position.copy(SEAM_A).add(SEAM_B).multiplyScalar(0.5); m.renderOrder = 3; group.add(m); ev.seam = m;
    var f = FX(); if (f && f.glow) { ev.front = f.glow({ color: 0xffb060, size: 0.5, opacity: 0 }); group.add(ev.front); }
  }
  function seamPoint(k, out) { return out.copy(SEAM_A).lerp(SEAM_B, U.clamp(k, 0, 1)); }
  function weldTarget() {
    if (ev.target || !HR.tools || !HR.tools.addTarget) return;
    ev.target = HR.tools.addTarget({ place: 'hull', pos: { x: SEAM_A.x, y: 0.08, z: SEAM_A.z }, radius: 0.42, kinds: ['weld'], label: 'Svetsa sprickan',
      onHit: function (info) {
        if (isWelded()) return;
        var dt = Math.min(0.1, (info && info.dt) || 0.016);
        ev.weldK = Math.min(1, ev.weldK + dt / 7.5); ev.heat = 1; ev.hitT = 0.15;
        HR.post.params.shake = Math.max(HR.post.params.shake, 0.06);
        ev.crackle -= dt; if (ev.crackle <= 0) { ev.crackle = 0.11 + Math.random() * 0.12; try { if (HR.audio && HR.audio.blip) HR.audio.blip('tick'); } catch (e) {} }
        if (ev.weldK >= 1) weldDone();
      },
      onScan: function () { return isWelded() ? 'Svetsfogen håller. Ingen spänning i plåten.' : 'Utmattningsspricka i däcksplåten, 1,3 m. Svetsa med fabrikatorn.'; },
      disabled: false });
  }
  function weldDone() {
    save.welded = Date.now(); persist(); ev.weldK = 1;
    if (ev.target) ev.target.disabled = true;
    try { var f = FX(); if (f && f.sparks && st.group) st.group.add(f.sparks(SEAM_B.clone().setY(0.12), { count: 60, color: 0xffd080, speed: 3, life: 1.1 }).object); } catch (err) { fail('sparks', err); }
    HR.post.params.shake = Math.max(HR.post.params.shake, 0.3);
    try { if (HR.audio && HR.audio.blip) HR.audio.blip('ok'); } catch (e) {}
    if (HR.flags && HR.flags.set) HR.flags.set('hull-welded', true);
    if (HR.addScore) HR.addScore(30);
    HR.ui.toast('Sprickan är svetsad. Fogen svalnar.', 'ok');
    HR.say('Snygg fog. Metallen glöder en stund – i vakuum finns ingen luft som kyler, så värmen strålar bort långsamt.', { tone: 'science', key: 'eva-welded' });
    HR.bus.emit('eva:welded', {});
  }
  function useWeld() {
    if (isWelded()) return;
    if (!hasFab()) { HR.ui.toast('Du behöver fabrikatorn för att svetsa. Den byggs vid byggbänken.', 'warn'); return; }
    if (HR.tools && HR.tools.equip && HR.tools.current !== 'fabrikatorn') HR.tools.equip('fabrikatorn');
    HR.say('Sikta på sprickans glödande ände och håll ANVÄND. Följ fogen till andra änden.', { key: 'eva-weld-how' });
  }
  function buildTether(group) {
    var N = 30, g = new THREE.BufferGeometry(), pos = new Float32Array((N + 1) * 2 * 3), idx = [];
    for (var i = 0; i < N; i++) { var o = i * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
    var m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xd8a030, side: THREE.DoubleSide })); m.frustumCulled = false; m.name = 'eva:tether';
    group.add(m); ev.tether = m; ev.tN = N;
    var f = FX(); if (f && f.geo) { var ring = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.015, 6, 14), f.mat.metal({ tint: 0xc9a25a })); ring.position.copy(ANCHOR); ring.rotation.x = Math.PI / 2; group.add(ring); }
  }
  var _ta = new THREE.Vector3(), _tb = new THREE.Vector3(), _tp = new THREE.Vector3(), _tq = new THREE.Vector3(), _ts = new THREE.Vector3(), _tc = new THREE.Vector3();
  function updateTether(t) {
    var m = ev.tether; if (!m) return;
    var W = HR.walk, P = m.geometry.attributes.position, N = ev.tN, yaw = W.yaw || 0;
    _tb.set(W.pos.x + Math.cos(yaw) * 0.2 - Math.sin(yaw) * 0.12, W.pos.y + 0.92, W.pos.z - Math.sin(yaw) * 0.2 - Math.cos(yaw) * 0.12);
    _ta.copy(ANCHOR); _tc.set(W.pos.x, W.pos.y + W.eye, W.pos.z);
    var d = _ta.distanceTo(_tb), sag = 0.18 + 0.05 * Math.min(d, 14), wig = 0.1 + 0.015 * Math.min(d, 14);
    for (var i = 0; i <= N; i++) {
      var s = i / N, b = Math.sin(Math.PI * s);
      _tp.copy(_ta).lerp(_tb, s); _tp.y -= sag * b; _tp.x += wig * b * Math.sin(t * 0.9 + s * 4.0); _tp.z += wig * 0.6 * b * Math.cos(t * 0.7 + s * 3.0);
      if (_tp.y < 0.03) _tp.y = 0.03;
      var s2 = Math.min(1, (i + 1) / N); _tq.copy(_ta).lerp(_tb, s2); _tq.y -= sag * Math.sin(Math.PI * s2); _tq.sub(_tp); if (i === N) _tq.copy(_tb).sub(_ta);
      _ts.copy(_tp).sub(_tc).cross(_tq).normalize().multiplyScalar(0.016 + 0.006 * b);
      P.setXYZ(i * 2, _tp.x + _ts.x, _tp.y + _ts.y, _tp.z + _ts.z); P.setXYZ(i * 2 + 1, _tp.x - _ts.x, _tp.y - _ts.y, _tp.z - _ts.z);
    }
    P.needsUpdate = true; ev.tLen = d;
  }
  function buildHud() {
    if (ev.hud) return;
    var el = HR.ui.el, root = el('div', { class: 'eva-visor' });
    var ro = el('div', { class: 'eva-ro' });
    function row(k, lab) { var b = el('b', { text: '' }), r = el('div', { class: 'eva-row' }, [el('span', { text: lab }), b]); ro.appendChild(r); ev.el[k] = b; return r; }
    row('o2', 'O₂'); var bar = el('i', { class: 'eva-bar' }, [el('i')]); ro.firstChild.appendChild(bar); ev.el.bar = bar.firstChild;
    row('suit', 'DRÄKT'); row('len', 'LINA'); row('boots', 'KÄNGOR'); ev.el.weldRow = row('weld', 'SÖM');
    root.appendChild(el('div', { class: 'eva-vig' })); root.appendChild(el('div', { class: 'eva-refl' })); root.appendChild(ro);
    (HR.ui.fx || document.body).appendChild(root); ev.hud = root;
    try { HR.ui.help(ro, 'Visirets mätare: syre kvar i dräkten, dräkttryck, hur långt säkerhetslinan är utdragen och om magnetkängorna håller.'); } catch (e) {}
  }
  function updateHud(dt) {
    if (!ev.hud) return;
    var show = ev.onHull && HR.state.mode === 'walk';
    if (ev.hud.classList.contains('on') !== show) ev.hud.classList.toggle('on', show);
    if (!show) return;
    ev.hudT -= dt; if (ev.hudT > 0) return; ev.hudT = 0.2;
    var o = Math.max(0, ev.o2), E = ev.el, fmt = function (x, n) { return x.toFixed(n).replace('.', ','); };
    E.o2.textContent = Math.round(o * 100) + ' %'; E.bar.style.width = (o * 100).toFixed(1) + '%';
    ev.hud.classList.toggle('low', o < 0.3); ev.hud.classList.toggle('crit', o < 0.1);
    E.suit.textContent = fmt(29.6 - (1 - o) * 0.4, 1) + ' kPa';
    E.len.textContent = fmt(ev.tLen || 0, 1) + ' m';
    E.boots.textContent = HR.walk.grounded ? 'MAGNETISKA' : 'LÖSA';
    var weldOn = ev.weldK > 0 && !isWelded() || ev.hitT > 0; E.weldRow.style.display = weldOn ? '' : 'none';
    if (weldOn) E.weld.textContent = Math.round(ev.weldK * 100) + ' %';
  }
  function evaUpdate(dt, t) {
    var W = HR.walk;
    W.speedMul = 0.58; W.runMul = 1.45;
    // syre
    ev.o2 -= dt / O2_SECS;
    if (ev.o2 < 0.3 && ev.warn < 1) { ev.warn = 1; HR.say('Syret är nere på 30 procent. Gå mot luckan inom några minuter.', { tone: 'warn', key: 'eva-o2-30' }); }
    if (ev.o2 < 0.1 && ev.warn < 2) { ev.warn = 2; HR.ui.toast('Syret är nästan slut!', 'warn'); HR.say('Tio procent syre kvar. Gå in nu – annars drar linan in dig.', { tone: 'warn', key: 'eva-o2-10' }); }
    if (ev.o2 <= 0) { ev.o2 = 1; HR.ui.toast('Syret tog slut. Linan drog in dig genom luckan.', 'warn'); if (HR.places.get('ship')) HR.enterPlace('ship', { spawn: 'airlock' }); else HR.leavePlace(); return; }
    updateTether(t);
    // motorerna akterut: tomgång med lätt pulserande sken
    var thr = 0.42 + 0.05 * Math.sin(t * 2.3) + 0.025 * Math.sin(t * 13.7);
    if (st.model && st.model.userData && st.model.userData.setThrottle) st.model.userData.setThrottle(thr);
    for (var i = 0; i < ev.engGlow.length; i++) ev.engGlow[i].material.opacity = 0.32 + 0.12 * Math.sin(t * 2.3 + i) + 0.05 * Math.sin(t * 17 + i * 3);
    if (ev.engLight) ev.engLight.intensity = 0.75 + 0.15 * Math.sin(t * 2.3);
    // svetsfogen
    ev.heat = Math.max(0, ev.heat - dt * 1.6); ev.hitT -= dt;
    var welded = isWelded(), k = welded ? 1 : ev.weldK;
    if (ev.seamMat) { ev.seamMat.uniforms.uK.value = k; ev.seamMat.uniforms.uHeat.value = welded ? Math.max(0, 1 - (Date.now() - save.welded) / 9000) : ev.heat; }
    if (ev.target) { seamPoint(k, _tp); ev.target.pos.x = _tp.x; ev.target.pos.y = 0.08; ev.target.pos.z = _tp.z; ev.target.disabled = welded; ev.target.label = 'Svetsa sprickan (' + Math.round(k * 100) + ' %)'; }
    if (ev.front) { seamPoint(k, _tp); ev.front.position.set(_tp.x, 0.1, _tp.z); ev.front.material.opacity = welded ? 0 : 0.25 + 0.75 * ev.heat; ev.front.scale.setScalar(0.35 + 0.5 * ev.heat); }
  }

  function costText() {
    var parts = [];
    for (var k in PATCH_COST) parts.push(PATCH_COST[k] + ' kg ' + String(HR.inv && HR.inv.name ? HR.inv.name(k) : k).toLowerCase());
    return parts.join(' och ');
  }
  function refreshHole() {
    var ok = isPatched();
    if (st.holeMesh) st.holeMesh.visible = !ok;
    if (st.patchMesh) st.patchMesh.visible = ok;
    if (st.vent) st.vent.object.visible = !ok;
    if (st.sparks) st.sparks.object.visible = !ok;
    if (st.holeLight) st.holeLight.visible = !ok;
  }
  function usePatch() {
    if (isPatched()) return;
    var inv = HR.inv;
    if (inv && inv.has && inv.takeAll) {
      if (!inv.has(PATCH_COST)) {
        HR.ui.toast('Du behöver ' + costText() + ' för en lagningsplåt.', 'warn');
        HR.say('Hålet går att täta med en plåt. Det kostar ' + costText() + ' – bryt mer med gruvlasern om lagret är tomt.', { tone: 'warn', key: 'eva-patch-need' });
        return;
      }
      if (!inv.takeAll(PATCH_COST)) return;
    }
    save.patched = Date.now(); persist(); refreshHole();
    try { var f = FX(); if (f && f.sparks && st.group) st.group.add(f.sparks(HOLE.clone().setY(0.12), { count: 40, color: 0xffc66a, speed: 2.6, life: 1.0 }).object); } catch (err) { fail('sparks', err); }
    HR.post.params.shake = Math.max(HR.post.params.shake, 0.25);
    if (HR.flags && HR.flags.set) HR.flags.set('hull-patched', true);
    if (HR.addScore) HR.addScore(40);
    HR.ui.toast('Hålet är tätat. −' + costText() + '.', 'ok');
    HR.say('Tätt igen. Det där var ett korn mindre än ett sandkorn – men i tiotals kilometer per sekund slår det rakt igenom plåt. Därför har skrovet dubbla lager.', { tone: 'science', key: 'eva-patched' });
    HR.bus.emit('eva:patched', {});
  }
  function useAntenna() {
    if (isAligned() || st.slew > 0) return;
    st.slew = 0.0001; st.slewFrom[0] = st.az; st.slewFrom[1] = st.el;
    HR.ui.toast('Antennen riktas om …');
  }
  function antennaDone() {
    save.aligned = Date.now(); persist();
    if (HR.flags && HR.flags.set) HR.flags.set('antenna-aligned', true);
    if (HR.addScore) HR.addScore(40);
    HR.bus.emit('gift', { kind: 'tuner-range', source: 'eva' });
    HR.say('Huvudantennen pekar rätt igen. I en halvtimme fångar mottagaren svaga toppar på längre håll.', { tone: 'ok', key: 'eva-aligned' });
    HR.bus.emit('eva:aligned', {});
  }
  function usePlaque() {
    var el = HR.ui.el;
    HR.ui.modal({
      title: 'Skrovplåt', build: function (body) {
        body.appendChild(el('div', { class: 'eva-plq' }, [
          el('div', { class: 'eva-plq-name', text: 'LYSSNAREN' }),
          el('div', { class: 'eva-plq-sub', text: 'Fraktare, ombyggd till lyssningsskepp' }),
          el('div', { class: 'eva-plq-rows' }, [
            row('Längd', '34 m'), row('Bredd', '13,6 m'), row('Huvudantenn', 'Parabol, 6,4 m, tolv vikbara blad'),
            row('Lastkapslar', '5 st, löstagbara'), row('Motorer', 'Två gondoler, förskjutna i höjd'), row('Besättning', '1 pilot, 3 ombord')
          ]),
          el('p', { class: 'eva-plq-motto', text: '”Den som lyssnar länge nog får svar.”' }),
          el('p', { class: 'dim', text: 'En parabol samlar radiovågor i en brännpunkt – ju större skål, desto svagare signaler går att höra. Skeppet och dess historia är påhittade.' }),
          el('span', { class: 'tag fiction', text: 'Fiktion' })
        ]));
        function row(a, b) { return el('div', { class: 'eva-plq-row' }, [el('span', { class: 'dim', text: a }), el('span', { text: b })]); }
      }
    });
    HR.say('Skrovplåten sitter här sedan ombyggnaden. Antennen akterut är skeppets öra – den kan du rikta om vid konsolen under masten.', { key: 'eva-plaque' });
  }
  function useHatch() {
    if (HR.places.get('ship')) HR.enterPlace('ship', { spawn: 'airlock' });
    else HR.leavePlace();
  }

  var colliders = [];
  RAILS.forEach(function (r) { colliders.push([r[0] - 0.07, 0, r[1], r[0] + 0.07, 1.12, r[2]]); });
  colliders.push([BOW_RAIL.x0, 0, BOW_RAIL.z - 0.07, BOW_RAIL.x1, 1.12, BOW_RAIL.z + 0.07]);
  colliders.push([MAST.x - 0.55, 0, MAST.z - 0.55, MAST.x + 0.55, 3.4, MAST.z + 0.55]);
  colliders.push([CONSOLE.x - 0.37, 0, CONSOLE.z - 0.3, CONSOLE.x + 0.37, 1.3, CONSOLE.z + 0.2]);
  colliders.push([CRATE.x - 0.42, 0, CRATE.z - 0.42, CRATE.x + 0.42, 0.75, CRATE.z + 0.42]);
  colliders.push([CRATE.x - 0.3, 0, CRATE.z + 0.6, CRATE.x + 0.3, 0.75, CRATE.z + 1.3]);
  colliders.push([TOP_HATCH.x - 0.82, 0, TOP_HATCH.z - 1.12, TOP_HATCH.x + 0.82, 1.7, TOP_HATCH.z - 0.9]);     // det öppna locket
  colliders.push([PLAQUE.x - 0.5, 0, PLAQUE.z - 0.2, PLAQUE.x + 0.5, 1.45, PLAQUE.z + 0.02]);
  colliders.push([1.5, 0, 2.6, 2.3, 0.45, 3.4]);                                                               // utriggarens fot
  LAMPS.forEach(function (l) { colliders.push([l[0] - 0.08, 0, l[1] - 0.08, l[0] + 0.08, 2.7, l[1] + 0.08]); });

  var place = {
    id: 'hull', name: 'Skrovet utanpå Lyssnaren', attached: true, space: true, sun: 1.2, ambient: 0.34, tags: ['hull', 'eva'],
    gravity: 6.5, killY: -40,
    spawn: { pos: [0, 0, -4.4], yaw: Math.PI },
    spawns: { airlock: { pos: [0, 0, -4.4], yaw: Math.PI }, antenna: { pos: [-0.6, 0, 3.6], yaw: Math.PI }, bow: { pos: [0.4, 0, -8.2], yaw: 0 } },
    colliders: colliders,
    groundAt: function (x, z, y) {
      if (x > -2.0 && x < 2.0 && z > -10.0 && z < 10.9) return 0;
      return null;
    },
    interact: [
      { id: 'hull-hatch', position: new THREE.Vector3(TOP_HATCH.x, 0.5, TOP_HATCH.z), radius: 2.6, label: 'Gå in genom luftslussen', onUse: useHatch },
      { id: 'hull-antenna', position: new THREE.Vector3(CONSOLE.x, 1.15, CONSOLE.z - 0.15), radius: 2.6, label: 'Rikta om huvudantennen', onUse: useAntenna, enabled: function () { return !isAligned() && st.slew <= 0; } },
      { id: 'hull-patch', position: HOLE.clone().setY(0.2), radius: 2.4, label: 'Laga mikrometeorithålet', onUse: usePatch, enabled: function () { return !isPatched(); } },
      { id: 'hull-plaque', position: PLAQUE.clone(), radius: 2.3, label: 'Läs skrovplåten', onUse: usePlaque },
      { id: 'hull-weld', position: SEAM_A.clone().lerp(SEAM_B, 0.5).setY(0.25), radius: 2.2, label: 'Svetsa sprickan i däcket', onUse: useWeld, enabled: function () { return !isWelded() && HR.tools && HR.tools.current !== 'fabrikatorn'; } }
    ],
    build: function (group) {
      var f = FX(); st.group = group;
      var model = create({ gear: false, lights: true, throttle: 0.1 }); model.position.y = -DECK_Y; group.add(model);
      st.model = model; st.dish = model.userData.dish;
      // ljus: tre däckslyktor + ett svalt ljus vid antennen
      LAMPS.forEach(function (l) { var s = l[0] > 0 ? 1 : -1, pl = new THREE.PointLight(0xffe2bd, 0.95, 15, 1.4); pl.position.set(l[0] - s * 0.6, 2.55, l[1]); group.add(pl); });
      var dl = new THREE.PointLight(0x9fd2ff, 0.55, 16, 1.2); dl.position.set(-0.8, 2.6, 6.0); group.add(dl);
      if (!f || !f.geo) return;
      // skrovplåt på ställ i fören
      var mM = f.mat.metal({ brushed: true });
      var stand = new THREE.Mesh(box(0.95, 1.4, 0.1), f.mat.panel({ tint: 0x555c64 })); stand.position.set(PLAQUE.x, 0.7, PLAQUE.z - 0.08); group.add(stand);
      var brass = new THREE.Mesh(box(0.85, 0.62, 0.02), f.mat.metal({ tint: 0xc9a25a })); brass.position.set(PLAQUE.x, 1.05, PLAQUE.z - 0.02); group.add(brass);
      var pl1 = f.geo.label('LYSSNAREN', { size: 0.12, color: '#1c1204', bg: '#c8a45c', weight: 700 }); pl1.position.set(PLAQUE.x, 1.2, PLAQUE.z - 0.005); group.add(pl1);
      var pl2 = f.geo.label('Fraktare · lyssningsskepp\n34 m · LY-7', { size: 0.055, color: '#1c1204', bg: '#c8a45c' }); pl2.position.set(PLAQUE.x, 0.95, PLAQUE.z - 0.005); group.add(pl2);
      // skyltar
      var s1 = f.geo.label('LUFTSLUSS', { size: 0.16, color: '#9fffd0', bg: '#0b101b', border: true }); s1.position.set(TOP_HATCH.x, 1.95, TOP_HATCH.z - 1.02); s1.rotation.y = Math.PI; group.add(s1);
      var s1b = f.geo.label('LUFTSLUSS', { size: 0.16, color: '#9fffd0', bg: '#0b101b', border: true }); s1b.position.set(TOP_HATCH.x, 1.95, TOP_HATCH.z - 1.0); group.add(s1b);
      var post = new THREE.Mesh(box(0.05, 0.4, 0.05), mM); post.position.set(TOP_HATCH.x, 1.72, TOP_HATCH.z - 1.01); group.add(post);
      // antennkonsolens skärm
      try {
        var scr = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.4), f.mat.screen(drawConsole, { w: 256, h: 128, fps: 8 }));
        scr.position.set(CONSOLE.x, 1.14, CONSOLE.z - 0.155); scr.rotation.set(-0.5, Math.PI, 0, 'YXZ'); group.add(scr);
      } catch (err) { fail('screen', err); }
      var s2 = f.geo.label('HUVUDANTENN', { size: 0.09, color: '#ffb347', bg: '#0b101b', border: true }); s2.position.set(CONSOLE.x, 0.62, CONSOLE.z - 0.21); s2.rotation.y = Math.PI; group.add(s2);
      // skeppsnamn på skrovsidorna (akter om kapslarna)
      // mikrometeorithålet
      st.holeMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: holeTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      st.holeMesh.rotation.x = -Math.PI / 2; st.holeMesh.position.set(HOLE.x, 0.047, HOLE.z); group.add(st.holeMesh);
      st.patchMesh = new THREE.Mesh(box(0.62, 0.025, 0.62), f.mat.metal({ tint: 0x6a7178 })); st.patchMesh.position.set(HOLE.x, 0.055, HOLE.z); st.patchMesh.rotation.y = 0.3; group.add(st.patchMesh);
      try {
        st.vent = f.steamVent({ height: 2.4, color: 0xdfeaff, rate: 0.9 }); st.vent.object.position.set(HOLE.x, 0.05, HOLE.z); group.add(st.vent.object);
        st.sparks = f.sparks(new THREE.Vector3(HOLE.x, 0.08, HOLE.z), { count: 14, color: 0xffb060, speed: 1.4, life: 0.7, loop: true }); group.add(st.sparks.object);
        st.holeLight = f.glow({ color: 0xff9a50, size: 0.7, opacity: 0.6 }); st.holeLight.position.set(HOLE.x, 0.12, HOLE.z); group.add(st.holeLight);
        st.beam = f.beam({ color: 0xffd27a, width: 0.05 }); st.beam.object.visible = false; group.add(st.beam.object);
      } catch (err) { fail('fx', err); }
      refreshHole();
      try { buildSeam(group); buildTether(group); } catch (err) { fail('evafeel', err); }
      try {
        var eL = new THREE.PointLight(0x8fd0ff, 0.8, 16, 1.3); eL.position.set(0, -1.4, 15.8); group.add(eL); ev.engLight = eL;
        if (st.model && st.model.userData) {
          [[-5.3, 1.0], [5.3, -0.2]].forEach(function (n) { var gl = f.glow({ color: 0x9fe0ff, size: 7.5, opacity: 0.35 }); gl.position.set(n[0] * 1.08, n[1] - DECK_Y + 0.4, 19.2); group.add(gl); ev.engGlow.push(gl); });
        }
      } catch (err) { fail('engines', err); }
    },
    onEnter: function () {
      st.pull = 0; st.entered = 0; st.safe.set(0, 0, -4.4);
      ev.onHull = true; ev.o2 = 1; ev.warn = 0; ev.speed0 = HR.walk.speedMul || 1; ev.run0 = HR.walk.runMul || 1.9; if (!isWelded() && ev.weldK >= 1) ev.weldK = 0;
      weldTarget(); buildHud();
      if (st.beam) st.beam.object.visible = false;
      var ok = isAligned(); st.az = ok ? DISH_OK.az : DISH_OFF.az; st.el = ok ? DISH_OK.el : DISH_OFF.el; st.slew = 0;
      refreshHole();
      HR.say('Du står på Lyssnarens rygg. Magnetkängorna håller dig mot plåten och säkerhetslinan drar in dig om du kliver över kanten. Luckan bakom dig leder in igen.', { key: 'eva-first', tone: 'info' });
    },
    onExit: function () { if (st.beam) st.beam.object.visible = false; st.pull = 0; ev.onHull = false; HR.walk.speedMul = ev.speed0 || 1; HR.walk.runMul = ev.run0 || 1.9; updateHud(0); },
    update: function (dt, t) {
      var W = HR.walk, pos = W.pos; st.entered += dt;
      try { evaUpdate(dt, t); } catch (err) { fail('evaUpdate', err); }
      if (!ev.onHull) return;
      // antennen
      if (st.dish) {
        if (st.slew > 0) {
          st.slew += dt / 3.2; var k = Math.min(1, st.slew), e = k * k * (3 - 2 * k);
          st.az = st.slewFrom[0] + (DISH_OK.az - st.slewFrom[0]) * e; st.el = st.slewFrom[1] + (DISH_OK.el - st.slewFrom[1]) * e;
          if (k >= 1) { st.slew = 0; antennaDone(); }
        } else if (!isAligned() && Math.abs(st.az - DISH_OFF.az) > 0.01) { st.az = U.damp(st.az, DISH_OFF.az, 0.6, dt); st.el = U.damp(st.el, DISH_OFF.el, 0.6, dt); }
        var wob = isAligned() || st.slew > 0 ? 0.004 : 0.03;
        st.dish.rotation.set(st.el + Math.sin(t * 0.7) * wob, st.az + Math.sin(t * 0.43) * wob * 1.5, 0);
      }
      // säkerhetslinan
      if (st.pull > 0) {
        st.pull += dt / 1.5; var p = Math.min(1, st.pull), s = p * p * (3 - 2 * p);
        pos.lerpVectors(st.pullFrom, st.pullTo, s); pos.y += Math.sin(p * Math.PI) * 1.6; W.vel.set(0, 0, 0);
        if (st.beam) { st.tmp.copy(pos); st.tmp.y += 1.0; st.beam.set(st.anchor, st.tmp); }
        if (p >= 1) { st.pull = 0; pos.copy(st.pullTo); if (st.beam) st.beam.object.visible = false; }
      } else {
        if (W.grounded && pos.y > -0.2) { st.safe.set(U.clamp(pos.x, -1.2, 1.2), 0, U.clamp(pos.z, -8.6, 9.6)); }
        if (pos.y < -1.3 || Math.abs(pos.x) > 14 || pos.z < -24 || pos.z > 24) startPull();
      }
      if (st.entered > 20 && !isAligned()) HR.say('Huvudantennen akterut har glidit ur läge. Gå till konsolen under masten och rikta om den, så hör mottagaren bättre.', { key: 'eva-hint-antenna' });
      if (st.entered > 70 && !isWelded()) HR.say('Det går en spricka i däcket mellan luckan och masten. Med fabrikatorn kan du svetsa ihop den.', { key: 'eva-hint-weld' });
      if (st.entered > 45 && !isPatched()) HR.say('Det läcker gas ur ett litet hål i däcket strax akter om luckan. Det går att laga om du har plåt i lasten.', { key: 'eva-hint-hole' });
    }
  };
  function startPull() {
    var W = HR.walk; st.pull = 0.0001; st.pullFrom.copy(W.pos); st.pullTo.copy(st.safe); W.vel.set(0, 0, 0);
    st.anchor.set(st.safe.x > 0 ? 1.75 : -1.75, 1.05, st.safe.z);
    if (st.beam) st.beam.object.visible = true;
    HR.post.params.shake = Math.max(HR.post.params.shake, 0.4);
    HR.ui.toast('Säkerhetslinan drar in dig.', 'warn');
    HR.say('Du klev över kanten. Linan drar tillbaka dig – utan den hade du fortsatt rakt ut i samma fart för alltid.', { key: 'eva-fell', tone: 'warn' });
    HR.bus.emit('eva:fell', {});
  }
  function drawConsole(ctx, t, w, h) {
    ctx.fillStyle = '#05080f'; ctx.fillRect(0, 0, w, h);
    var ok = isAligned(), slew = st.slew > 0, err = Math.hypot(st.az - DISH_OK.az, st.el - DISH_OK.el), q = U.clamp(1 - err / 2.3, 0.05, 1);
    ctx.strokeStyle = 'rgba(127,214,255,.35)'; ctx.lineWidth = 1; ctx.strokeRect(3.5, 3.5, w - 7, h - 7);
    ctx.font = '700 15px monospace'; ctx.fillStyle = '#7fd6ff'; ctx.textBaseline = 'top'; ctx.fillText('HUVUDANTENN', 12, 10);
    ctx.font = '700 22px monospace'; ctx.fillStyle = ok ? '#8fffc0' : slew ? '#ffd27a' : (Math.sin(t * 6) > 0 ? '#ff6a4a' : '#7a2a1c');
    ctx.fillText(ok ? 'INRIKTAD' : slew ? 'RIKTAR OM' : 'UR LÄGE', 12, 32);
    ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(12, 70, w - 24, 14);
    ctx.fillStyle = ok ? '#8fffc0' : '#ffb347'; ctx.fillRect(12, 70, (w - 24) * q, 14);
    ctx.font = '12px monospace'; ctx.fillStyle = '#9fb0c0'; ctx.fillText('SIGNAL ' + Math.round(q * 100) + ' %', 12, 92);
    ctx.fillText(ok ? '' : slew ? '' : 'TRYCK E', w - 70, 92);
  }
  var holeTex = null;
  function holeTexture() {
    if (holeTex) return holeTex;
    var c = document.createElement('canvas'); c.width = c.height = 128; var x = c.getContext('2d'), r = U.rng(77), i;
    var g = x.createRadialGradient(64, 64, 2, 64, 64, 62); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.16, 'rgba(0,0,0,1)'); g.addColorStop(0.2, 'rgba(255,190,110,.95)'); g.addColorStop(0.27, 'rgba(40,22,12,.9)'); g.addColorStop(0.6, 'rgba(20,14,10,.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    x.strokeStyle = 'rgba(8,6,5,.85)'; x.lineWidth = 1.6;
    for (i = 0; i < 9; i++) { var a = r() * 6.283, l = 20 + r() * 34; x.beginPath(); x.moveTo(64 + Math.cos(a) * 11, 64 + Math.sin(a) * 11); x.lineTo(64 + Math.cos(a + 0.2) * l * 0.6, 64 + Math.sin(a + 0.2) * l * 0.6); x.lineTo(64 + Math.cos(a - 0.1) * l, 64 + Math.sin(a - 0.1) * l); x.stroke(); }
    holeTex = new THREE.CanvasTexture(c); return holeTex;
  }
  HR.places.register(place);

  // =================================================================== modul
  HR.register({
    id: 'eva',
    init: function () {
      var css = document.createElement('style');
      css.textContent = '.eva-plq{display:flex;flex-direction:column;gap:10px;align-items:flex-start}' +
        '.eva-plq-name{font:700 26px/1 var(--f-display, sans-serif);letter-spacing:.2em;color:var(--signal, #ffb347)}' +
        '.eva-plq-sub{font-size:14px;opacity:.85}' +
        '.eva-plq-rows{display:flex;flex-direction:column;gap:4px;width:100%}' +
        '.eva-plq-row{display:flex;justify-content:space-between;gap:12px;font-size:14px;line-height:1.35;border-bottom:1px solid rgba(255,255,255,.08);padding:3px 0}' +
        '.eva-plq-row span:last-child{text-align:right}' +
        '.eva-plq-motto{font-style:italic;margin:4px 0 0}' +
        '.eva-visor{position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .8s ease}.eva-visor.on{opacity:1}' +
        '.eva-vig{position:absolute;inset:-2%;border-radius:46%/40%;box-shadow:inset 0 0 0 3px rgba(160,200,230,.10),inset 0 0 90px 40px rgba(2,6,12,.78),inset 0 0 220px 60px rgba(20,40,70,.28);animation:eva-breath 4.2s ease-in-out infinite}' +
        '.eva-refl{position:absolute;left:-10%;top:-30%;width:70%;height:60%;border-radius:50%;background:radial-gradient(ellipse at 60% 70%,rgba(180,220,255,.07),rgba(180,220,255,0) 60%);transform:rotate(-18deg)}' +
        '@keyframes eva-breath{0%,100%{opacity:.92}45%{opacity:1}}' +
        '.eva-ro{position:absolute;left:max(14px,env(safe-area-inset-left));top:34%;display:flex;flex-direction:column;gap:3px;padding:8px 10px;border-left:2px solid rgba(127,214,255,.55);background:linear-gradient(90deg,rgba(5,12,22,.55),rgba(5,12,22,0));font:600 11px/1.25 var(--f-mono,ui-monospace,monospace);letter-spacing:.08em;color:#9fdcff;text-shadow:0 0 6px rgba(80,180,255,.5);min-width:150px}' +
        '.eva-row{display:flex;align-items:center;gap:8px}.eva-row span{width:52px;opacity:.7}.eva-row b{font-weight:700;color:#d8f2ff}' +
        '.eva-bar{display:inline-block;width:46px;height:5px;background:rgba(127,214,255,.18);border-radius:3px;overflow:hidden}.eva-bar i{display:block;height:100%;background:#8fe3ff;border-radius:3px}' +
        '.eva-visor.low .eva-ro{color:#ffcf8a;border-color:#ffb347}.eva-visor.low .eva-bar i{background:#ffb347}' +
        '.eva-visor.crit .eva-ro{color:#ff8a7a;border-color:#ff5e4e;animation:eva-blink .7s steps(2) infinite}.eva-visor.crit .eva-bar i{background:#ff5e4e}' +
        '@keyframes eva-blink{50%{opacity:.45}}' +
        '@media (max-width:600px){.eva-ro{top:36%;font-size:10px;min-width:128px;padding:6px 8px}.eva-row span{width:44px}.eva-vig{box-shadow:inset 0 0 0 2px rgba(160,200,230,.10),inset 0 0 50px 22px rgba(2,6,12,.75),inset 0 0 120px 30px rgba(20,40,70,.25)}}';
      document.head.appendChild(css);
      // reserv: finns inget skeppsinre går man ut direkt från pilotstolen
      HR.actions.add({ id: 'eva-hull', label: 'Gå ut på skrovet', priority: 1,
        test: function () { return !HR.places.get('ship') && !(HR.landing && HR.landing.current); },
        run: function () { HR.enterPlace('hull', { spawn: 'airlock' }); } });
      HR.bus.on('walk:fell', function (p) { if (p && p.place === place) { st.pull = 0; if (st.beam) st.beam.object.visible = false; HR.ui.toast('Säkerhetslinan drog in dig.', 'warn'); } });
      HR.bus.on('ready', function () { if (isAligned()) HR.bus.emit('gift', { kind: 'tuner-range', source: 'eva', restored: true }); });
    },
    update: function (dt, t) {
      uT.value = t;
      var c = HR.renderer && HR.renderer.domElement; if (c) uH.value = c.height;
      updateHud(dt);
    }
  });
})();
