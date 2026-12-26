/* Hyperrealm — city.js  (modul-id 'city')
   Fickplatsen 'port-asfalt': människornas rymdhamn på Mars i skymningen, under en tryckkupol.
   Våt asfalt, neon och hologram. Allt är påhitt utom Mars-fakta i den offentliga terminalen.

   PLATS      id 'port-asfalt', tags ['city','port','mars'], gravity 3,71 (Mars riktiga tyngdkraft),
              gångyta 120 x 80 m (x -60..60, z -40..40). Spawn 'ramp' (vid skeppets ramp) = förvald spawn.
   SAJT       HR.sites.register({ id:'port-asfalt', body:'planet:mars', placeId:'port-asfalt', spawn:'ramp' })
              registreras i init och igen vid 'ready'/'start'. Finns HR.sites aldrig: flygknappen
              "Landa i Port Asfalt" nära planet:mars (action-id 'city-land').
   INTERACT   talk-bror talk-yrsa talk-vendela talk-naima talk-eftertanke talk-juni talk-maj talk-sjuan
              talk-grind (träden port-* och bot-* i data/talk.js) · workshop (eget träd 'city-workshop',
              ger ritningen 'arbetare' mot 8 koppar eller om flaggan worker-solved är satt) ·
              market-stall (köp/sälj-ruta) · noticeboard (uppdrag) · terminal (Mars-fakta) ·
              bar-door (rykten, sätter flaggorna rumour-*) · duel-ring (bara interact; tools.js äger duellen) ·
              greet-<n> (namnlösa invånare: en replik) · skeppets ramp via HR.landing.addParkedShip
              (reserv 'city-ramp').
   FLAGGOR    läser gate-open (vaktroboten Grind sätter den) -> grinden mellan plattan och staden öppnas.
              sätter city-workshop-asked, city-workshop-done, rumour-machines/-ancient/-bait/-shy.
   UPPDRAG    city-verkstad (eget) samt worker-strike, tea-rumours, find-water-hole från anslagstavlan.
   UPPTÄCKT   'city:port-asfalt' (påhitt), 'city:mars-terminal' (riktigt).
   HR.city    = { place, openMarket(), openBoard(), openTerminal() }
*/
(function () {
  'use strict';
  var HR = window.HR; if (!HR) return;
  var THREE = HR.THREE, U = HR.util;
  var ID = 'port-asfalt';
  var BOUNDS = { minX: -60, maxX: 60, minZ: -40, maxZ: 40 };
  var SHIP = { x: -40, y: 0, z: 0, yaw: 0 };
  var GATE_X = -16;
  var LOW = !!HR.lowPower;

  var place = null, built = false, G = null;
  var npcs = [], walkers = [], unnamed = [];
  var gate = { open: false, collider: null, mesh: null, label: null, t: 0 };
  var barkT = 6, edgeT = 0, beacon = null, beaconT = 0, rumourI = 0, saidGate = false;
  var tmpV = new THREE.Vector3();

  function say(text, o) { try { if (HR.say) HR.say(text, o || {}); } catch (e) {} }
  function toast(text, tone) { try { if (HR.ui && HR.ui.toast) HR.ui.toast(text, tone); } catch (e) {} }
  function flag(n) { try { return !!(HR.flags && HR.flags.get(n)); } catch (e) { return false; } }
  function setFlag(n) { try { if (HR.flags && HR.flags.set) HR.flags.set(n, true); } catch (e) {} }
  function fail(where, err) { if (HR.fail) HR.fail('city:' + where, err); }

  // ====================================================================== bygget
  function build(group) {
    G = group; built = true;
    var fx = HR.fx;
    if (!fx || !fx.mat || !fx.geo) { buildBare(group); return; }
    var geo = fx.geo, mat = fx.mat;
    var rnd = U.rng('port-asfalt');
    var parts = {}, mats = {};
    var colliders = place.colliders;

    function P(key, geometry, x, y, z, color, rot, scale, uv) {
      (parts[key] = parts[key] || []).push({ geometry: geometry, position: [x, y, z], rotation: rot || undefined, scale: scale || undefined, color: color == null ? (key === 'cont' ? 0xffffff : undefined) : color, uv: uv || undefined });
    }
    function box(key, w, h, d, x, y, z, color, rot) { P(key, geo.box(w, h, d), x, y, z, color, rot); }
    function col(x0, y0, z0, x1, y1, z1) { var c = [Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1)]; colliders.push(c); return c; }

    mats.cont = mat.hull({ tint: 0xffffff }).clone(); mats.cont.vertexColors = true;
    mats.conc = mat.concrete({ tint: 0x55524f });
    mats.metal = mat.metal({ tint: 0x6a717c });
    mats.dark = mat.metal({ tint: 0x23262c });
    mats.rock = mat.rock({ tint: 0x7a4630, strata: true });
    mats.fabric = mat.fabric({ tint: 0xb04a2e });
    mats.winWarm = mat.emissive({ color: 0xffb765, power: 1.0 });
    mats.winCool = mat.emissive({ color: 0x8fd4ff, power: 0.95 });
    mats.winDim = mat.emissive({ color: 0x8a4a2a, power: 0.45 });
    mats.glassDark = mat.metal({ tint: 0x10141c, brushed: true });
    mats.door = mat.emissive({ color: 0xff8a2a, power: 0.85 });
    mats.lamp = mat.lightStrip({ color: 0xffd2a0 });
    mats.stud = mat.lightStrip({ color: 0x59e0ff });
    mats.red = mat.emissive({ color: 0xff3a2a, power: 1.3 });
    mats.amber = mat.lightStrip({ color: 0xffa040 });
    var NEON = { pink: 0xff3d9a, cyan: 0x59e0ff, amber: 0xffa63d, green: 0x6dff9a };
    Object.keys(NEON).forEach(function (k) { mats['neon-' + k] = mat.neon({ color: NEON[k], flicker: k === 'pink' ? 0.25 : 0.08 }); });

    function asphalt(o) { o.tint = 0x9c9c9c; return mat.asphalt(o); }
    // ---------- himmel, kupol, mark, mesor ----------
    var sunDir = [-1, 0.075, -0.22];
    if (fx.skyDome) {
      var sky = fx.skyDome({ top: 0x0d0b17, horizon: 0x8f5c48, ground: 0x1c100c, sunDir: sunDir, sunColor: 0xb9d6ff, sunSize: 0.035, stars: 0.5, clouds: 0.22, radius: 5000 });
      group.add(sky.object);
    }
    // marken utanför: marsdamm
    var rego = new THREE.Mesh(geo.plane(3600, 3600), mat.regolith({ tint: 0x7a4a34 })); rego.position.set(0, -0.06, 0); group.add(rego);
    // hela hamnen: våt asfalt
    var asph = new THREE.Mesh(geo.plane(150, 110), asphalt({ wet: true })); asph.position.set(0, 0, 0); group.add(asph);
    // landningsplattan
    var pad = new THREE.Mesh(geo.plane(30, 30), asphalt({ wet: true, markings: 'pad', size: 30 })); pad.position.set(SHIP.x, 0.02, SHIP.z); group.add(pad);
    // huvudgatan (längs X): mittstreck + kantlinjer
    var street = new THREE.Mesh(geo.plane(8, 28), asphalt({ wet: true, markings: 'runway', size: 8 }));
    street.rotation.y = Math.PI / 2; street.position.set(-2, 0.022, 0); group.add(street);
    // övergångsställen
    [[-12.5, 0], [9.5, 0]].forEach(function (c) {
      var cw = new THREE.Mesh(geo.plane(8, 4), asphalt({ wet: true, markings: 'crosswalk', size: 4 }));
      cw.rotation.y = Math.PI / 2; cw.position.set(c[0], 0.03, c[1]); group.add(cw);
    });
    // parkeringsrutor för lastkärror söder om plattan
    var park = new THREE.Mesh(geo.plane(20, 5), asphalt({ wet: true, markings: 'parking', size: 5 })); park.position.set(-30, 0.025, 34); group.add(park);

    // mesor vid horisonten (utanför kupolen)
    var nMesa = LOW ? 11 : 18;
    for (var mi = 0; mi < nMesa; mi++) {
      var ang = (mi / nMesa) * Math.PI * 2 + rnd() * 0.25, dist = 420 + rnd() * 900, mh = 50 + rnd() * 150, mr = 90 + rnd() * 220;
      if (Math.cos(ang) < -0.93 && Math.abs(Math.sin(ang)) < 0.2) dist += 500;     // lämna luft kring den nedgående solen
      var mx = Math.cos(ang) * dist, mz = Math.sin(ang) * dist;
      P('rock', new THREE.CylinderGeometry(mr * (0.62 + rnd() * 0.2), mr, mh, 9, 3), mx, mh / 2 - 2, mz, null, [0, rnd() * 3, 0], [1, 1, 0.6 + rnd() * 0.7], [mr * 0.9, mh * 0.5, 0, 0]);
      P('rock', new THREE.CylinderGeometry(mr * 1.25, mr * 1.9, mh * 0.34, 9, 1), mx, mh * 0.17 - 2, mz, null, [0, rnd() * 3, 0], [1, 1, 0.6 + rnd() * 0.7], [mr, mh * 0.2, 0, 0]);
      if (rnd() < 0.5) P('rock', new THREE.CylinderGeometry(mr * 0.2, mr * 0.3, mh * 1.3, 7, 2), mx + mr * 1.3, mh * 0.65 - 2, mz + mr * 0.4, null, [0, rnd() * 3, 0], null, [mr * 0.3, mh * 0.6, 0, 0]);
    }
    // kupolens ribbor (geodetiskt nät) + fotring
    try {
      var ico = new THREE.IcosahedronGeometry(128, 2), edges = new THREE.EdgesGeometry(ico, 1);
      var dome = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x7f93b8, transparent: true, opacity: 0.1, fog: false, depthWrite: false }));
      dome.position.set(0, -34, 0); dome.rotation.set(0.12, 0.4, 0.05); group.add(dome); ico.dispose();
    } catch (e) { fail('dome', e); }
    P('conc', new THREE.CylinderGeometry(124.5, 125.5, 3.2, 72, 1, true), 0, 1.4, 0, null, null, null, [130, 1, 0, 0]);

    // ---------- containerhus ----------
    var CL = 6.06, CH = 2.6, CW = 2.44;
    var PAL = [0x7a3a20, 0x224e52, 0x80661f, 0x3a4554, 0x77736b, 0x57211e, 0x2c4b34, 0x5a3350, 0x2a3760];
    function bldg(x0, z0, nx, nz, levels, o) {
      o = o || {};
      var alongZ = !!o.alongZ, mx2 = alongZ ? CW : CL, mz2 = alongZ ? CL : CW, w = nx * mx2, d = nz * mz2, top = 0;
      for (var l = 0; l < levels; l++) for (var ix = 0; ix < nx; ix++) for (var iz = 0; iz < nz; iz++) {
        if (l > 0 && l === levels - 1 && o.gap && rnd() < o.gap) continue;
        var c = o.color != null && (o.mono || rnd() < 0.6) ? o.color : PAL[(rnd() * PAL.length) | 0];
        var jx = l > 0 && !o.tidy ? (rnd() - 0.5) * 0.22 : 0, jz = l > 0 && !o.tidy ? (rnd() - 0.5) * 0.12 : 0;
        box('cont', mx2 - 0.05, CH - 0.03, mz2 - 0.05, x0 + (ix + 0.5) * mx2 + jx, l * CH + CH / 2, z0 + (iz + 0.5) * mz2 + jz, c);
        top = Math.max(top, (l + 1) * CH);
      }
      if (!o.noCollide) col(x0, 0, z0, x0 + w, top, z0 + d);
      return { x0: x0, z0: z0, x1: x0 + w, z1: z0 + d, h: top };
    }
    // fönster/dörrar på en fasad. axis 'z': fasaden ligger i planet z = at, vänd åt dir (+1 = +Z). axis 'x' likaså.
    function facade(axis, at, a0, a1, levels, dir, o) {
      o = o || {};
      var n = Math.max(1, Math.round((a1 - a0) / 3.03)), step = (a1 - a0) / n, e = at + dir * 0.03;
      for (var l = o.fromLevel || 0; l < levels; l++) for (var i = 0; i < n; i++) {
        var r = rnd(); if (r < 0.2) continue;
        var key = r < 0.5 ? 'glassDark' : r < 0.8 ? 'winWarm' : r < 0.92 ? 'winCool' : 'winDim';
        var a = a0 + (i + 0.5) * step, y = l * CH + 1.5, ww = 0.9 + rnd() * 0.5, hh = 0.62 + rnd() * 0.3;
        if (axis === 'z') { box('dark', ww + 0.16, hh + 0.16, 0.06, a, y, e); box(key, ww, hh, 0.05, a, y, e + dir * 0.03); box('dark', 0.05, hh, 0.04, a + (rnd() - 0.5) * 0.3, y, e + dir * 0.05); box('dark', ww + 0.3, 0.06, 0.16, a, y - hh / 2 - 0.1, e + dir * 0.05); }
        else { box('dark', 0.06, hh + 0.16, ww + 0.16, e, y, a); box(key, 0.05, hh, ww, e + dir * 0.03, y, a); box('dark', 0.04, hh, 0.05, e + dir * 0.05, y, a + (rnd() - 0.5) * 0.3); box('dark', 0.16, 0.06, ww + 0.3, e + dir * 0.05, y - hh / 2 - 0.1, a); }
      }
    }
    function neonLine(k, x0, y0, z0, x1, y1, z1) {
      var dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, len = Math.sqrt(dx * dx + dy * dy + dz * dz); if (len < 0.01) return;
      var rot = Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > Math.abs(dz) ? [0, 0, Math.PI / 2] : Math.abs(dz) > Math.abs(dy) ? [Math.PI / 2, 0, 0] : null;
      P('neon-' + k, new THREE.CylinderGeometry(0.085, 0.085, len, 8, 1), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, null, rot);
    }
    function neonRectZ(k, cx, cy, z, w, h) { neonLine(k, cx - w / 2, cy - h / 2, z, cx + w / 2, cy - h / 2, z); neonLine(k, cx - w / 2, cy + h / 2, z, cx + w / 2, cy + h / 2, z); neonLine(k, cx - w / 2, cy - h / 2, z, cx - w / 2, cy + h / 2, z); neonLine(k, cx + w / 2, cy - h / 2, z, cx + w / 2, cy + h / 2, z); }
    function neonRectX(k, x, cy, cz, w, h) { neonLine(k, x, cy - h / 2, cz - w / 2, x, cy - h / 2, cz + w / 2); neonLine(k, x, cy + h / 2, cz - w / 2, x, cy + h / 2, cz + w / 2); neonLine(k, x, cy - h / 2, cz - w / 2, x, cy + h / 2, cz - w / 2); neonLine(k, x, cy - h / 2, cz + w / 2, x, cy + h / 2, cz + w / 2); }
    function sign(text, o, x, y, z, ry) {
      try { var m = geo.label(text, o); m.position.set(x, y, z); if (ry) m.rotation.y = ry; group.add(m); return m; } catch (e) { fail('label', e); return null; }
    }
    function holoText(text, o, x, y, z, ry) {
      if (!fx.holoText) return null;
      try { var h = fx.holoText(text, o); h.object.position.set(x, y, z); if (ry) h.object.rotation.y = ry; group.add(h.object); return h; } catch (e) { fail('holoText', e); return null; }
    }
    function doorZ(x, z, dir, key) { box('dark', 1.5, 2.3, 0.12, x, 1.15, z + dir * 0.02); box(key || 'winWarm', 1.1, 1.9, 0.05, x, 1.05, z + dir * 0.09); }
    function lampPost(x, z, dx, dz) {
      box('dark', 0.14, 6.2, 0.14, x, 3.1, z); box('dark', Math.abs(dx) * 1.6 + 0.12, 0.1, Math.abs(dz) * 1.6 + 0.12, x + dx * 0.8, 6.15, z + dz * 0.8);
      box('lamp', Math.abs(dx) * 0.9 + 0.22, 0.08, Math.abs(dz) * 0.9 + 0.22, x + dx * 1.3, 6.06, z + dz * 1.3);
      col(x - 0.1, 0, z - 0.1, x + 0.1, 6.2, z + 0.1);
    }
    function crate(x, z, s, c, y) { box('cont', s, s, s, x, (y || 0) + s / 2, z, c, [0, rnd() * 0.6, 0]); }

    // --- plattans sida ---
    // hamnkontoret (norr om plattan = "till vänster" när man går mot grinden)
    var office = bldg(-28.2, -21.4, 2, 3, 2, { color: 0x6f6b64, tidy: true, mono: true });
    facade('z', office.z1, office.x0, office.x1, 2, 1);
    doorZ(-22.1, office.z1, 1, 'winWarm'); neonRectZ('amber', -22.1, 1.2, office.z1 + 0.12, 1.7, 2.5);
    sign('HAMNKONTOR', { size: 0.62, color: '#ffb347' }, -22.1, 3.25, office.z1 + 0.1);
    sign('TILLSTÅND · BRÄNSLE · TULL', { size: 0.2, color: '#ffb347', bg: '#0b101b', border: true }, -22.1, 2.72, office.z1 + 0.11);
    // antennmast på kontorstaket
    box('dark', 0.16, 7, 0.16, -26, office.h + 3.5, -19); box('red', 0.22, 0.22, 0.22, -26, office.h + 7.1, -19);
    P('metal', new THREE.SphereGeometry(1.5, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2.4), -19.5, office.h + 1.2, -18.5, null, [Math.PI * 0.82, 0.5, 0]);
    box('dark', 0.14, 1.4, 0.14, -19.5, office.h + 0.7, -18.5);
    // laststaplar söder om plattan (Sjuans arbetsplats)
    var cargo = bldg(-34.2, 25, 2, 3, 2, { gap: 0.45 });
    bldg(-21.5, 27.4, 1, 2, 1, {});
    bldg(-58.5, -36, 3, 1, 2, { alongZ: true, gap: 0.5 });
    bldg(-58.5, 14, 2, 1, 1, { alongZ: true });
    for (var ci = 0; ci < 9; ci++) { var cs = 0.7 + rnd() * 0.6; crate(-31 + rnd() * 9, 22.6 + rnd() * 1.6, cs, PAL[(rnd() * PAL.length) | 0]); }
    col(-31.6, 0, 22.2, -21.6, 1.2, 24.6);
    // lastkärror på parkeringen
    for (var k2 = 0; k2 < 3; k2++) {
      var kx = -37.5 + k2 * 5 + (k2 === 2 ? 5 : 0), kz = 34;
      box('metal', 2.2, 0.25, 3.6, kx, 0.55, kz); box('cont', 2, 1.3, 2.2, kx, 1.33, kz + 0.5, PAL[(k2 * 3 + 1) % PAL.length]); box('dark', 2.3, 0.4, 0.4, kx, 0.3, kz - 1.3); box('dark', 2.3, 0.4, 0.4, kx, 0.3, kz + 1.3);
      box('amber', 0.3, 0.12, 0.06, kx - 0.7, 0.72, kz - 1.83); box('amber', 0.3, 0.12, 0.06, kx + 0.7, 0.72, kz - 1.83);
      col(kx - 1.15, 0, kz - 1.85, kx + 1.15, 2, kz + 1.85);
    }
    // ljusknappar runt plattan
    for (var si = 0; si < 28; si++) { var sa = si / 28 * Math.PI * 2; box('stud', 0.22, 0.06, 0.22, SHIP.x + Math.cos(sa) * 16.6, 0.05, SHIP.z + Math.sin(sa) * 16.6); }
    // styrtorn utanför området i nordväst, med rött varningsljus
    box('conc', 5, 26, 5, -50, 13, -56); box('dark', 8.5, 3.2, 8.5, -50, 27.6, -56); box('winCool', 8.6, 1.2, 8.6, -50, 27.9, -56); box('dark', 0.3, 5, 0.3, -50, 31.7, -56);

    // --- stängsel och grind mellan plattan och staden ---
    function fence(z0, z1) {
      var n = Math.max(1, Math.round(Math.abs(z1 - z0) / 3));
      for (var i = 0; i <= n; i++) box('dark', 0.12, 3.2, 0.12, GATE_X, 1.6, z0 + (z1 - z0) * i / n);
      box('dark', 0.07, 0.07, Math.abs(z1 - z0), GATE_X, 3.15, (z0 + z1) / 2); box('dark', 0.07, 0.07, Math.abs(z1 - z0), GATE_X, 1.7, (z0 + z1) / 2); box('dark', 0.07, 0.07, Math.abs(z1 - z0), GATE_X, 0.25, (z0 + z1) / 2);
      box('stud', 0.05, 0.05, Math.abs(z1 - z0), GATE_X, 3.26, (z0 + z1) / 2);
      col(GATE_X - 0.15, 0, z0, GATE_X + 0.15, 12, z1);
    }
    fence(-14.1, -5); fence(5, 41); fence(-41, -21.4);
    box('conc', 1, 4.2, 1, GATE_X, 2.1, -5.2); box('conc', 1, 4.2, 1, GATE_X, 2.1, 5.2); box('dark', 0.5, 0.5, 11.4, GATE_X, 4.45, 0);
    box('amber', 0.2, 0.2, 0.2, GATE_X, 4.35, -5.2); box('amber', 0.2, 0.2, 0.2, GATE_X, 4.35, 5.2);
    col(GATE_X - 0.5, 0, -5.7, GATE_X + 0.5, 12, -4.7); col(GATE_X - 0.5, 0, 4.7, GATE_X + 0.5, 12, 5.7);
    sign('PORT ASFALT', { size: 0.8, color: '#8fe9ff' }, GATE_X - 0.3, 5.35, 0, -Math.PI / 2);
    sign('STADEN', { size: 0.3, color: '#ffb347', bg: '#0b101b', border: true }, GATE_X - 0.27, 4.45, 0, -Math.PI / 2);
    sign('LANDNINGSPLATTA 1', { size: 0.3, color: '#ffb347', bg: '#0b101b', border: true }, GATE_X + 0.27, 4.45, 0, Math.PI / 2);
    // spärren: ett rött hologramfält som släcks när vakten har sett tillståndet
    try {
      var gm = fx.hologramMaterial ? fx.hologramMaterial({ color: 0xff4a3a, scan: 1, opacity: 0.22, grid: true }) : new THREE.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0.3, side: THREE.DoubleSide });
      gate.mesh = new THREE.Mesh(new THREE.PlaneGeometry(9.4, 3.9), gm); gate.mesh.rotation.y = Math.PI / 2; gate.mesh.position.set(GATE_X, 2.0, 0); group.add(gate.mesh);
      gate.label = sign('TILLSTÅND KRÄVS\nvisa det för vakten', { size: 0.42, color: '#ffd0c8', align: 'center' }, GATE_X - 0.08, 2.3, 0, -Math.PI / 2);
    } catch (e) { fail('gate', e); }
    gate.collider = col(GATE_X - 0.2, 0, -4.7, GATE_X + 0.2, 12, 4.7);

    // --- gatan: norra raden ---
    // Kopparhands delar: container längst in, markis, disk
    var stallB = bldg(-13.1, -12.2, 2, 1, 1, { color: 0x224e52, tidy: true });
    bldg(-13.1, -14.7, 2, 1, 2, { gap: 0.5 });
    box('fabric', 12.4, 0.08, 3.9, -7.05, 2.78, -7.9, null, [0.1, 0, 0]);
    box('dark', 0.1, 2.6, 0.1, -13, 1.3, -6.2); box('dark', 0.1, 2.6, 0.1, -1.1, 1.3, -6.2); box('dark', 0.1, 2.6, 0.1, -7.05, 1.3, -6.2);
    box('metal', 9.6, 1.02, 0.8, -7.6, 0.51, -7.1); box('dark', 9.8, 0.06, 0.95, -7.6, 1.05, -7.1); col(-12.4, 0, -7.5, -2.8, 1.05, -6.7);
    box('lamp', 10.5, 0.05, 0.1, -7.05, 2.6, -7.4);
    for (var sh2 = 0; sh2 < 3; sh2++) box('dark', 11.6, 0.06, 0.5, -7.05, 0.7 + sh2 * 0.75, -9.4);
    for (var cr = 0; cr < 16; cr++) { var cy2 = [0.73, 1.48, 2.23][(rnd() * 3) | 0], cs2 = 0.3 + rnd() * 0.25; box('cont', cs2, cs2, cs2 * 0.9, -12.4 + rnd() * 10.8, cy2 + cs2 / 2, -9.4, PAL[(rnd() * PAL.length) | 0]); }
    [[-11.6, 0.35], [-10.9, 0.25], [-9, 0.3], [-4.4, 0.28]].forEach(function (c) { box('cont', c[1], c[1], c[1], c[0], 1.08 + c[1] / 2, -7.1, 0xd9824a, [0, rnd(), 0]); });
    sign('KOPPARHANDS DELAR', { size: 0.6, color: '#ff5aa8' }, -7.05, 3.6, -6.9); neonLine('pink', -12.6, 3.1, -6.9, -1.5, 3.1, -6.9);
    sign('KÖPER · SÄLJER · FRÅGAR INTE', { size: 0.19, color: '#ff9ad0', bg: '#0b101b', border: true }, -7.05, 2.38, -5.98);
    // prisskärm på disken
    try {
      var tick = mat.screen(fx.screens.textScroll(['JÄRN-NICKEL  KÖP 3  SÄLJ 4', 'KISEL        KÖP 3  SÄLJ 4', 'KOPPAR       KÖP 4  SÄLJ 6', 'TITAN        KÖP 4  SÄLJ 6', 'DATAKÄRNA    KÖP 11 SÄLJ 16', 'KURS: STABIL', 'KREDIT GES EJ'], { color: '#ff9ad0' }));
      var tm = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), tick); tm.position.set(-5.6, 1.56, -7.1); tm.rotation.x = -0.25; group.add(tm); box('dark', 1, 1, 0.08, -5.6, 1.55, -7.18, null, [-0.25, 0, 0]);
    } catch (e) { fail('screen', e); }
    // tehuset Tysta Bandet
    var tea = bldg(-0.5, -13.9, 2, 3, 2, { color: 0x2c4b34, tidy: true }); bldg(-0.5, -13.9 + CW, 1, 2, 1, { noCollide: true, color: 0x2c4b34 }); // extra modul under tredje våningen (osynlig inuti)
    box('cont', CL - 0.05, CH - 0.03, CW * 2, 2.6, 2 * CH + CH / 2, -12.6, 0x6f6b64);
    facade('z', tea.z1, tea.x0, tea.x1, 2, 1); box('winWarm', 3.4, 1.3, 0.05, 2.6, 2 * CH + 1.4, -12.6 + CW + 0.02);
    doorZ(5.6, tea.z1, 1, 'winWarm'); neonRectZ('green', 5.6, 1.2, tea.z1 + 0.12, 1.7, 2.5);
    sign('TYSTA BANDET', { size: 0.6, color: '#7dffa8' }, 5.6, 3.35, tea.z1 + 0.1); sign('TEHUS · 1420–1667 MHz', { size: 0.2, color: '#6dff9a', bg: '#0b101b', border: true }, 5.6, 2.78, tea.z1 + 0.11);
    for (var ln = 0; ln < 5; ln++) { P('winWarm', new THREE.SphereGeometry(0.17, 10, 8), 0.6 + ln * 2.4, 2.35 - (ln % 2) * 0.15, -5.8); box('dark', 0.02, 0.5, 0.02, 0.6 + ln * 2.4, 2.75, -5.8); }
    box('dark', 11.2, 0.05, 0.05, 5.4, 3.0, -5.8); box('dark', 0.08, 3, 0.08, -0.2, 1.5, -5.8); box('dark', 0.08, 3, 0.08, 11, 1.5, -5.8);

    // --- gatan: södra raden ---
    // robotverkstaden: förgård med skärmtak och arbetsbänk
    var shop = bldg(-13.1, 8.6, 2, 3, 2, { color: 0x3a4554, tidy: true });
    facade('z', shop.z0, shop.x0, shop.x1, 2, -1, { fromLevel: 1 });
    box('dark', 5.2, 2.45, 0.1, -9.4, 1.22, shop.z0 - 0.03); box('winCool', 4.6, 0.5, 0.05, -9.4, 2.05, shop.z0 - 0.09); neonRectZ('cyan', -9.4, 1.25, shop.z0 - 0.12, 5.4, 2.6);
    box('metal', 12.2, 0.1, 2.5, -7.05, 2.75, 7.4, null, [-0.06, 0, 0]); box('dark', 0.1, 2.7, 0.1, -13, 1.35, 6.3); box('dark', 0.1, 2.7, 0.1, -1.1, 1.35, 6.3);
    box('lamp', 6, 0.05, 0.1, -5, 2.62, 7.3);
    sign('ROBOTVERKSTAD', { size: 0.6, color: '#6fe6ff' }, -7.05, 3.5, shop.z0 - 0.1, Math.PI); sign('LAGAS MEDAN DU VÄNTAR', { size: 0.19, color: '#59e0ff', bg: '#0b101b', border: true }, -7.05, 2.95, shop.z0 - 0.11, Math.PI);
    // bänk med en halvfärdig robot
    box('metal', 3, 0.9, 1, -3.6, 0.45, 7.6); box('dark', 3.1, 0.06, 1.1, -3.6, 0.93, 7.6); col(-5.15, 0, 7.05, -2.05, 0.96, 8.15);
    box('cont', 1.1, 0.4, 0.55, -3.7, 1.16, 7.6, 0xd18a1f); P('cont', new THREE.SphereGeometry(0.24, 12, 8), -2.85, 1.2, 7.6, 0xd18a1f); box('dark', 0.9, 0.14, 0.14, -4.5, 1.05, 7.4, null, [0, 0.3, 0]); box('stud', 0.1, 0.06, 0.02, -2.85, 1.22, 7.36);
    // robotarm från taket
    box('dark', 0.2, 1.0, 0.2, -3.9, 2.2, 8.2); box('amber', 0.16, 0.9, 0.16, -3.75, 1.75, 7.95, null, [0.6, 0, 0.3]); box('dark', 0.24, 0.24, 0.24, -3.9, 1.72, 8.2);
    // gasflaskor, däckstapel
    for (var gb = 0; gb < 3; gb++) P('metal', new THREE.CylinderGeometry(0.16, 0.16, 1.3, 10), -12.4 + gb * 0.38, 0.65, 8.1);
    col(-12.7, 0, 7.8, -11.4, 1.3, 8.5);
    // härbärget med anslagstavlan
    var inn = bldg(0.9, 6.6, 2, 3, 3, { gap: 0.4, color: 0x5a3350 });
    facade('z', inn.z0, inn.x0, inn.x1, 3, -1);
    doorZ(9.6, inn.z0, -1, 'winCool'); sign('HÄRBÄRGE', { size: 0.5, color: '#d59bff' }, 9.6, 3.1, inn.z0 - 0.1, Math.PI); neonLine('pink', 8.3, 2.7, inn.z0 - 0.1, 10.9, 2.7, inn.z0 - 0.1);
    box('dark', 3.2, 2, 0.12, 4, 1.6, inn.z0 - 0.06); box('lamp', 3.2, 0.05, 0.14, 4, 2.68, inn.z0 - 0.16);
    sign('ANSLAG', { size: 0.26, color: '#ffe9c0' }, 4, 2.38, inn.z0 - 0.14, Math.PI);
    sign('LASTARE 7 SÖKER\nNÅGON SOM LYSSNAR', { size: 0.11, color: '#1b1b1b', bg: '#e9dfc4' }, 3.05, 1.75, inn.z0 - 0.14, Math.PI);
    sign('KOPPAR KÖPES\nVerkstaden', { size: 0.11, color: '#1b1b1b', bg: '#c9e4d4' }, 4.35, 1.85, inn.z0 - 0.14, Math.PI);
    sign('TE OCH RYKTEN\n5 krediter', { size: 0.11, color: '#1b1b1b', bg: '#f0c9c0' }, 4.9, 1.2, inn.z0 - 0.14, Math.PI);
    sign('SÖKES: vattenhålet\nLyssnarakademin', { size: 0.1, color: '#1b1b1b', bg: '#d8d8f0' }, 3.3, 1.12, inn.z0 - 0.14, Math.PI);

    // --- torget ---
    var SQ = { x: 26, z: 0 };
    P('conc', new THREE.CylinderGeometry(3.3, 3.7, 0.5, 28), SQ.x, 0.25, SQ.z, null, null, null, [8, 0.5, 0, 0]);
    P('dark', new THREE.CylinderGeometry(1.5, 1.9, 0.5, 20), SQ.x, 0.75, SQ.z); P('stud', new THREE.TorusGeometry(1.52, 0.05, 6, 40), SQ.x, 1.01, SQ.z, null, [Math.PI / 2, 0, 0]);
    P('stud', new THREE.TorusGeometry(3.45, 0.04, 6, 56), SQ.x, 0.51, SQ.z, null, [Math.PI / 2, 0, 0]);
    place._plinth = { x: SQ.x, z: SQ.z, r: 3.75 };
    col(SQ.x - 2.6, 0, SQ.z - 2.6, SQ.x + 2.6, 0.5, SQ.z + 2.6); col(SQ.x - 1.4, 0, SQ.z - 1.4, SQ.x + 1.4, 1.0, SQ.z + 1.4);
    if (fx.holoPlanet) { try { var hg = fx.holoPlanet(3.1, { color: 0x59e0ff }); hg.object.position.set(SQ.x, 5.6, SQ.z); group.add(hg.object); } catch (e) { fail('globe', e); } }
    if (fx.holoRing) { try { var hr1 = fx.holoRing(4.3, { color: 0x59e0ff }); hr1.object.position.set(SQ.x, 5.6, SQ.z); hr1.object.rotation.x = 0.35; group.add(hr1.object); } catch (e) { fail('ring', e); } }
    holoText('PORT ASFALT · MARS', { size: 0.55, color: 0xbfefff }, SQ.x, 10, SQ.z, -Math.PI / 2);
    // ljuskon under globen
    try { var cone = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 1.3, 1.7, 24, 1, true), fx.hologramMaterial ? fx.hologramMaterial({ color: 0x59e0ff, opacity: 0.22, scan: 0.4 }) : mats.stud); cone.position.set(SQ.x, 1.9, SQ.z); group.add(cone); } catch (e) {}
    // bänkar
    function bench(x, z, alongX) { var w = alongX ? 2.2 : 0.55, d = alongX ? 0.55 : 2.2; box('metal', w, 0.08, d, x, 0.46, z); box('dark', alongX ? 0.1 : 0.45, 0.44, alongX ? 0.45 : 0.1, x - (alongX ? 0.9 : 0), 0.22, z - (alongX ? 0 : 0.9)); box('dark', alongX ? 0.1 : 0.45, 0.44, alongX ? 0.45 : 0.1, x + (alongX ? 0.9 : 0), 0.22, z + (alongX ? 0 : 0.9)); col(x - w / 2, 0, z - d / 2, x + w / 2, 0.5, z + d / 2); }
    bench(19.5, 9.6, true); bench(32, -9, true); bench(17, -8.5, false);
    // Lyssnarakademins fältstation + offentlig terminal
    var fs = bldg(28, 15.6, 1, 1, 1, { color: 0x77736b, tidy: true });
    box('winCool', 2.2, 0.9, 0.05, 31, 1.55, fs.z0 - 0.03); sign('LYSSNARAKADEMIN', { size: 0.34, color: '#bfefff' }, 31, 2.95, fs.z0 - 0.08, Math.PI); sign('FÄLTSTATION 3', { size: 0.17, color: '#7fd6ff', bg: '#0b101b', border: true }, 31, 2.3, fs.z0 - 0.09, Math.PI);
    P('metal', new THREE.SphereGeometry(1.25, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2.5), 32.4, 3.7, 16.9, null, [Math.PI * 0.78, -0.6, 0]); box('dark', 0.12, 1.2, 0.12, 32.4, 3.1, 16.9);
    box('dark', 0.9, 2.0, 0.5, 25.4, 1.0, 15.2); box('stud', 0.95, 0.05, 0.55, 25.4, 2.03, 15.2); col(24.9, 0, 14.9, 25.9, 2.0, 15.5);
    try {
      var ts = mat.screen(fx.screens.textScroll(['OFFENTLIG TERMINAL', 'MARS · FAKTA', 'SOL: 24 h 39 min 35 s', 'ÅR: 687 JORDDYGN', 'TYNGD: 3,71 m/s²', 'LUFT: 95 % CO2', 'TRYCK: < 1 % AV JORDENS', 'TRYCK PÅ [E] FÖR MER'], { color: '#7fd6ff' }));
      var tsm = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), ts); tsm.rotation.y = Math.PI; tsm.position.set(25.4, 1.45, 14.94); group.add(tsm);
    } catch (e) { fail('terminal', e); }
    sign('TERMINAL', { size: 0.13, color: '#7fd6ff', bg: '#0b101b', border: true }, 25.4, 1.93, 14.94, Math.PI);

    // --- baren Vattenhålet (öster om torget), dörren vetter mot väster ---
    var bar = bldg(42, -7.32, 2, 6, 2, { color: 0x57211e, tidy: true, mono: true });
    box('dark', 0.08, 1.5, 9.4, bar.x0 - 0.04, 3.75, 0);
    box('dark', 0.14, 2.6, 2.0, bar.x0 - 0.02, 1.3, 0); box('door', 0.05, 2.25, 1.5, bar.x0 - 0.1, 1.13, 0); neonRectX('amber', bar.x0 - 0.14, 1.3, 0, 2.1, 2.7);
    for (var bd = 0; bd < 7; bd++) box('dark', 0.03, 2.2, 0.04, bar.x0 - 0.14, 1.12, -0.63 + bd * 0.21);
    sign('VATTENHÅLET', { size: 0.85, color: '#ffb040' }, bar.x0 - 0.12, 3.95, 0, -Math.PI / 2); sign('BAR · ÖPPET TILLS SOLEN GÅR UPP', { size: 0.2, color: '#ffa63d', bg: '#0b101b', border: true }, bar.x0 - 0.13, 3.2, 0, -Math.PI / 2);
    neonLine('cyan', bar.x0 - 0.12, 4.75, -5.2, bar.x0 - 0.12, 4.75, 5.2); neonLine('amber', bar.x0 - 0.12, 0.2, -7.2, bar.x0 - 0.12, 0.2, -1.2); neonLine('amber', bar.x0 - 0.12, 0.2, 1.2, bar.x0 - 0.12, 0.2, 7.2);
    P('neon-cyan', new THREE.TorusGeometry(0.55, 0.045, 6, 28), bar.x0 - 0.13, 1.9, -3.4, null, [0, Math.PI / 2, 0]); P('neon-cyan', new THREE.TorusGeometry(0.32, 0.04, 6, 24), bar.x0 - 0.13, 2.55, -2.75, null, [0, Math.PI / 2, 0]); P('neon-pink', new THREE.TorusGeometry(0.32, 0.04, 6, 24), bar.x0 - 0.13, 1.25, -2.75, null, [0, Math.PI / 2, 0]);
    [3.2, 4.6, 6].forEach(function (pz) { P('winCool', new THREE.CylinderGeometry(0.42, 0.42, 0.06, 18), bar.x0 - 0.04, 1.7, pz, null, [0, 0, Math.PI / 2]); P('dark', new THREE.TorusGeometry(0.44, 0.05, 6, 20), bar.x0 - 0.07, 1.7, pz, null, [0, Math.PI / 2, 0]); });
    box('fabric', 2.2, 0.08, 15, bar.x0 - 1.0, 2.95, 0, null, [0, 0, 0.16]);
    // ståbord utanför
    [[40.3, 4.6], [40.4, -5.6]].forEach(function (c) { P('dark', new THREE.CylinderGeometry(0.45, 0.45, 0.05, 14), c[0], 1.08, c[1]); P('dark', new THREE.CylinderGeometry(0.05, 0.25, 1.06, 8), c[0], 0.53, c[1]); col(c[0] - 0.3, 0, c[1] - 0.3, c[0] + 0.3, 1.1, c[1] + 0.3); });
    // hologram: ett glas som snurrar över taket
    if (fx.hologram) { try {
      var pts = [[0.02, 0], [0.5, 0.02], [0.5, 0.08], [0.1, 0.12], [0.08, 0.9], [0.62, 1.5], [0.7, 2.3], [0.66, 2.3], [0.56, 1.52], [0.02, 1.0]].map(function (p) { return new THREE.Vector2(p[0], p[1]); });
      var glass = fx.hologram(new THREE.LatheGeometry(pts, 20), { color: 0xffa63d, base: false }); glass.object.position.set(46, bar.h + 0.6, 0); glass.object.scale.set(1.5, 1.5, 1.5); group.add(glass.object); place._glass = glass.object;
    } catch (e) { fail('glass', e); } }

    // --- duellringen norr om torget ---
    var RING = { x: 27, z: -27 };
    P('neon-pink', new THREE.TorusGeometry(5.2, 0.05, 6, 64), RING.x, 0.06, RING.z, null, [Math.PI / 2, 0, 0]); P('neon-cyan', new THREE.TorusGeometry(1.0, 0.035, 6, 32), RING.x, 0.05, RING.z, null, [Math.PI / 2, 0, 0]);
    for (var rp = 0; rp < 4; rp++) { var ra = rp / 4 * Math.PI * 2 + Math.PI / 4, rx = RING.x + Math.cos(ra) * 6, rz = RING.z + Math.sin(ra) * 6; box('dark', 0.18, 2.6, 0.18, rx, 1.3, rz); box('neon-pink', 0.08, 2.2, 0.08, rx - Math.cos(ra) * 0.12, 1.4, rz - Math.sin(ra) * 0.12); col(rx - 0.12, 0, rz - 0.12, rx + 0.12, 2.6, rz + 0.12); }
    holoText('DUELLRING\nplasmaklinga · träning', { size: 0.42, color: 0xff7ac0 }, RING.x, 4.3, RING.z - 6.2);
    place._ring = RING;

    // --- övriga staplar och kulisser innanför området ---
    var d1 = bldg(38, -37.6, 2, 3, 3, { gap: 0.4 }); facade('z', d1.z1, d1.x0, d1.x1, 3, 1); sign('LAGER 4', { size: 0.5, color: '#ffd9a0' }, 44, 6.4, d1.z1 + 0.1);
    var d2 = bldg(-10, -34, 2, 3, 2, { gap: 0.4 }); facade('z', d2.z1, d2.x0, d2.x1, 2, 1);
    bldg(4.5, -29, 1, 2, 1, {});
    var d3 = bldg(2, 24, 2, 3, 2, { gap: 0.3 }); facade('z', d3.z0, d3.x0, d3.x1, 2, -1);
    var d4 = bldg(40, 22, 2, 3, 3, { gap: 0.4 }); facade('z', d4.z0, d4.x0, d4.x1, 3, -1); facade('x', d4.x0, d4.z0, d4.z1, 3, -1); sign('CYBORGKLINIK', { size: 0.42, color: '#c8ffd9' }, 46, 6.4, d4.z0 - 0.1, Math.PI); neonLine('green', 41, 5.85, d4.z0 - 0.1, 51, 5.85, d4.z0 - 0.1);
    bldg(54.4, -18, 1, 2, 2, { alongZ: true, gap: 0.5 }); bldg(54.4, 9, 1, 1, 1, { alongZ: true });
    bldg(16, 30.5, 2, 2, 1, {}); bldg(-14.4, 26, 1, 2, 2, { alongZ: true, gap: 0.5 }); bldg(-14.4, -26, 1, 1, 1, { alongZ: true });
    for (var c3 = 0; c3 < (LOW ? 8 : 16); c3++) { var qx = 13 + rnd() * 40, qz = (rnd() < 0.5 ? -1 : 1) * (17 + rnd() * 4), qs = 0.6 + rnd() * 0.7; if (Math.abs(qx - 26) < 6 || (qx > 23 && qx < 35 && qz > 12)) continue; crate(qx, qz, qs, PAL[(rnd() * PAL.length) | 0]); col(qx - qs * 0.55, 0, qz - qs * 0.55, qx + qs * 0.55, qs, qz + qs * 0.55); }
    // låg betongbarriär runt hela området + varningsljus
    box('conc', 122, 0.9, 0.6, 0, 0.45, -40.8); box('conc', 122, 0.9, 0.6, 0, 0.45, 40.8); box('conc', 0.6, 0.9, 82, -60.8, 0.45, 0); box('conc', 0.6, 0.9, 82, 60.8, 0.45, 0);
    box('amber', 122, 0.06, 0.08, 0, 0.93, -40.6); box('amber', 122, 0.06, 0.08, 0, 0.93, 40.6); box('amber', 0.08, 0.06, 82, -60.6, 0.93, 0); box('amber', 0.08, 0.06, 82, 60.6, 0.93, 0);
    // silhuetter utanför: höga hus med tända fönster (innanför kupolen)
    [[-28, -62, 16, 20], [12, -66, 22, 34], [44, -60, 14, 22], [78, -30, 14, 28], [80, 22, 18, 40], [50, 62, 20, 24], [6, 64, 16, 30], [-34, 60, 22, 18], [74, -58, 12, 46]].forEach(function (t, i) {
      box('conc', t[2], t[3], t[2] * 0.7, t[0], t[3] / 2, t[1]);
      var faceZ = Math.abs(t[1]) > 50, sgn = faceZ ? (t[1] < 0 ? 1 : -1) : (t[0] < 0 ? 1 : -1);
      for (var wy = 3; wy < t[3] - 2; wy += 3.2) for (var wx = -t[2] / 2 + 1.5; wx < t[2] / 2 - 1; wx += 2.6) {
        if (rnd() < 0.5) continue; var kk = rnd() < 0.7 ? 'winWarm' : 'winCool';
        if (faceZ) box(kk, 1.2, 1.4, 0.06, t[0] + wx, wy, t[1] + sgn * (t[2] * 0.35 + 0.04)); else box(kk, 0.06, 1.4, 1.2, t[0] + sgn * (t[2] / 2 + 0.04), wy, t[1] + wx * 0.7);
      }
      if (i % 2 === 0) box('red', 0.4, 0.4, 0.4, t[0], t[3] + 0.3, t[1]);
    });

    // --- gatlyktor ---
    var LAMPS = [[-10, -4.6, 0, 1], [2, 4.6, 0, -1], [10.5, -4.6, 0, 1], [-14.2, 6.6, 0, -1], [15, -15, 1, 0], [37, -15, -1, 0], [15, 16, 1, 0], [38, 16.5, -1, 0], [-19, 14, -1, 0], [-19, -9.5, -1, 0], [22, -21, 1, 0], [50, 12, -1, 0]];
    LAMPS.forEach(function (l) { lampPost(l[0], l[1], l[2], l[3]); });

    // --- hologramreklam ---
    holoText('ROBOTAR LAGAS\nmedan du väntar', { size: 0.5, color: 0x59e0ff }, -7, shop.h + 1.5, 10, Math.PI);
    holoText('TE · TYSTNAD · RYKTEN', { size: 0.42, color: 0x6dff9a }, 5.5, tea.h + 3.6, -9.5);
    if (fx.holoPlanet) { try { var titan = fx.holoPlanet(1.5, { color: 0xffa63d }); titan.object.position.set(7, inn.h + 2.6, 10); group.add(titan.object); } catch (e) {} }
    holoText('RES TILL TITAN\nmetansjöar i orange dis', { size: 0.5, color: 0xffa63d }, 7, inn.h + 5.2, 10, Math.PI);
    if (!LOW) {
      holoText('BYT IN DIN GAMLA ARM\nCyborgkliniken · torget syd', { size: 0.4, color: 0x6dff9a }, 46, d4.h + 1.5, 24, -Math.PI / 2);
      holoText('NYLAGD ASFALT\nvar rädd om den', { size: 0.42, color: 0xffa63d }, -22, office.h + 1.6, -17, 0);
      holoText('LAGER 4 · MALM IN · MASKINER UT', { size: 0.4, color: 0xff7ac0 }, 44, d1.h + 1.2, -34, 0);
    }

    // --- ljusslingor över gatan, neon längs takkanterna ---
    [-11, -5.2, 1.2, 7.4].forEach(function (lx, li) {
      box('dark', 0.03, 0.03, 13, lx, 5.02, 0);
      for (var b3 = -6; b3 <= 6; b3++) { var sag = 4.95 - 0.55 * (1 - (b3 * b3) / 36); P(['winWarm', 'neon-pink', 'winWarm', 'neon-cyan'][(b3 + 6 + li) % 4], new THREE.SphereGeometry(0.09, 6, 5), lx + Math.sin(b3 * 1.7) * 0.08, sag, b3 * 1.02); }
    });
    neonLine('pink', -0.5, tea.h + 0.05, tea.z1 + 0.06, 11.6, tea.h + 0.05, tea.z1 + 0.06); neonLine('cyan', -13.1, shop.h + 0.05, shop.z0 - 0.06, -1, shop.h + 0.05, shop.z0 - 0.06);
    neonLine('cyan', 0.9, 2 * CH, inn.z0 - 0.06, 13, 2 * CH, inn.z0 - 0.06); neonLine('green', -13.1, CH + 0.05, -12.2 + CW + 0.06, -1, CH + 0.05, -12.2 + CW + 0.06);
    neonLine('pink', 13.06, 0.3, inn.z0 - 0.06, 13.06, inn.h, inn.z0 - 0.06); neonLine('green', 11.66, 0.3, tea.z1 + 0.06, 11.66, tea.h, tea.z1 + 0.06);
    neonLine('amber', office.x0, office.h + 0.05, office.z1 + 0.06, office.x1, office.h + 0.05, office.z1 + 0.06);
    neonLine('pink', d1.x0, d1.h + 0.05, d1.z1 + 0.06, d1.x1, d1.h + 0.05, d1.z1 + 0.06); neonLine('cyan', d3.x0, d3.h + 0.05, d3.z0 - 0.06, d3.x1, d3.h + 0.05, d3.z0 - 0.06);

    // --- ljuspölar på den våta asfalten (additiva skivor: lyktor och neon speglas i marken) ---
    try {
      var pc = document.createElement('canvas'); pc.width = pc.height = 64; var px = pc.getContext('2d'), pg = px.createRadialGradient(32, 32, 0, 32, 32, 32);
      pg.addColorStop(0, 'rgba(255,255,255,0.85)'); pg.addColorStop(0.3, 'rgba(255,255,255,0.4)'); pg.addColorStop(0.65, 'rgba(255,255,255,0.1)'); pg.addColorStop(1, 'rgba(255,255,255,0)'); px.fillStyle = pg; px.fillRect(0, 0, 64, 64);
      var ptex = new THREE.CanvasTexture(pc), pools = [], pq = new THREE.PlaneGeometry(1, 1); pq.rotateX(-Math.PI / 2);
      var pool = function (x, z, sx, sz, c) { pools.push({ geometry: pq, position: [x, 0.045 + pools.length * 0.0006, z], scale: [sx, 1, sz], color: c }); };
      LAMPS.forEach(function (l) { pool(l[0] + l[2] * 1.3, l[1] + l[3] * 1.3, 11, 11, 0x5a4630); });
      pool(-7, -4.6, 14, 5, 0x7a1f4c); pool(5.6, -4.8, 9, 5, 0x1f6a3a); pool(-8, 5.4, 12, 5, 0x1c5a6c); pool(9.6, 5, 6, 4, 0x4a2a6a);
      pool(39.2, 0, 7, 12, 0x7a4a14); pool(SQ.x, SQ.z, 26, 26, 0x154a5c); pool(RING.x, RING.z, 15, 15, 0x5c1a40); pool(-22.1, -11.6, 8, 5, 0x6a4414); pool(GATE_X, 0, 6, 12, 0x103c48);
      pool(25.4, 13.6, 5, 4, 0x154a5c); pool(SHIP.x, SHIP.z, 40, 40, 0x0c2a34);
      var pm = new THREE.Mesh(geo.merge(pools), new THREE.MeshBasicMaterial({ map: ptex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      pm.renderOrder = 2; group.add(pm);
    } catch (e) { fail('pools', e); }

    // ---------- slå ihop allt statiskt ----------
    Object.keys(parts).forEach(function (k) {
      try {
        var g2 = geo.merge(parts[k]), m = mats[k] || mats.dark, mesh = new THREE.Mesh(g2, m); mesh.name = 'city:' + k;
        if (k === 'rock') mesh.frustumCulled = false;
        group.add(mesh);
      } catch (e) { fail('merge:' + k, e); }
    });

    // ---------- bränsledepå vid plattan: tankar, rörgata och slang (fyller den tomma ytan norr om skeppet) ----------
    (function () {
      var tx = -49, tz = -24;
      [[0, 0], [4.2, 0.4]].forEach(function (o) {
        P('metal', new THREE.CylinderGeometry(1.7, 1.7, 5.4, 20), tx + o[0], 2.9, tz + o[1], null, null, null, [6, 3, 0, 0]);
        P('dark', new THREE.CylinderGeometry(1.76, 1.76, 0.12, 20), tx + o[0], 1.6, tz + o[1]); P('dark', new THREE.CylinderGeometry(1.76, 1.76, 0.12, 20), tx + o[0], 4.4, tz + o[1]);
        P('metal', new THREE.SphereGeometry(1.7, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), tx + o[0], 5.6, tz + o[1]);
        for (var k = 0; k < 4; k++) { var a = k * Math.PI / 2 + 0.4; box('dark', 0.18, 0.3, 0.18, tx + o[0] + Math.cos(a) * 1.4, 0.15, tz + o[1] + Math.sin(a) * 1.4); }
        box('red', 0.12, 0.12, 0.12, tx + o[0], 6.85, tz + o[1]);
        col(tx + o[0] - 1.75, 0, tz + o[1] - 1.75, tx + o[0] + 1.75, 6.8, tz + o[1] + 1.75);
      });
      sign('BRÄNSLE · METAN/LOX', { size: 0.3, color: '#ffb347', bg: '#0b101b', border: true }, tx + 2.1, 3.2, tz + 1.92);
      // rörgata mot plattan
      box('metal', 0.32, 0.32, 13, tx + 2, 0.55, tz + 8.5, null, [Math.PI / 2, 0, 0]); box('metal', 0.32, 0.32, 13, tx + 2.5, 0.55, tz + 8.5);
      for (var r2 = 0; r2 < 5; r2++) box('dark', 1.2, 0.5, 0.2, tx + 2.25, 0.25, tz + 3 + r2 * 2.8);
      box('dark', 0.9, 1.1, 0.7, tx + 2.25, 0.55, tz + 15.3); box('amber', 0.5, 0.08, 0.05, tx + 2.25, 0.9, tz + 15.66);
      col(tx + 1.6, 0, tz + 1.8, tx + 2.9, 1.1, tz + 15.7);
      // servicevagn med blinkljus
      box('cont', 2.4, 1.2, 1.5, -27.5, 0.95, -9, 0xd18a1f); box('dark', 2.6, 0.35, 1.7, -27.5, 0.25, -9); box('glassDark', 0.9, 0.6, 1.3, -28.1, 1.85, -9); box('amber', 0.2, 0.12, 0.2, -27.2, 1.62, -9);
      col(-28.8, 0, -9.85, -26.2, 2.2, -8.15);
    })();

    // ---------- ljus (6 st) ----------
    var sun = new THREE.DirectionalLight(0xb9a0b0, 0.2); sun.position.set(sunDir[0] * 100, 14, sunDir[2] * 100); sun.target.position.set(0, 0, 0); group.add(sun); group.add(sun.target);
    function pl(c, i, d, x, y, z) { var l = new THREE.PointLight(c, i, d, 1.6); l.position.set(x, y, z); group.add(l); return l; }
    pl(0xffb070, 1.5, 70, -26, 11, -10);          // plattans natriumljus
    pl(0xff4fa0, 1.5, 36, -4, 4.2, -3);           // gatan: rosa neon
    pl(0x59e0ff, 1.7, 44, SQ.x, 5.5, SQ.z + 0.1); // torget: globen
    pl(0xffa040, 1.5, 30, 39.6, 3.2, 0);          // baren
    pl(0x8fe0ff, 1.1, 26, -6, 3.2, 6.6);          // verkstaden
    // glorior
    if (fx.glow) {
      [[0xffb070, 5, -26, 11, -10], [0xffa040, 3.2, 41.3, 2.4, 0], [0xff3a2a, 2.2, -50, 34.4, -56], [0xffd2a0, 2.4, -10, 6.0, -3.3], [0xffd2a0, 2.4, 2, 6.0, 3.3], [0xffd2a0, 2.4, 10.5, 6.0, -3.3]].slice(0, LOW ? 3 : 6).forEach(function (s) {
        try { var sp = fx.glow({ color: s[0], size: s[1], opacity: 0.7 }); sp.position.set(s[2], s[3], s[4]); group.add(sp); if (s[0] === 0xff3a2a) beacon = sp; } catch (e) {}
      });
      // Mars blå solnedgång: blått sken närmast solen över mesorna i väster (riktigt fenomen)
      try { var halo = fx.glow({ color: 0x5f8fd8, size: 1500, opacity: 0.55 }); halo.position.set(sunDir[0] * 3800, sunDir[1] * 3800 + 40, sunDir[2] * 3800); group.add(halo); } catch (e) {}
    }

    // ---------- väder och ånga ----------
    if (fx.rain) { try { var rn = fx.rain([-66, 0, -46, 66, 34, 46], { count: LOW ? 420 : 1000, color: 0xaec4dd, wind: [1.2, 0.4] }); group.add(rn.object); } catch (e) { fail('rain', e); } }
    if (fx.steamVent) {
      [[1.5, 0, 2.6, 3.5], [43.2, bar.h, -5, 4], [-11, shop.h, 12, 4.5], [18, 0, -3, 3]].slice(0, LOW ? 2 : 4).forEach(function (s) {
        try { var sv = fx.steamVent({ height: s[3], color: 0xc8d2de, rate: 1 }); sv.object.position.set(s[0], s[1] + 0.05, s[2]); group.add(sv.object); if (s[1] === 0) { var gr = new THREE.Mesh(geo.box(1.1, 0.04, 1.1), mat.floorGrate({ tint: 0x555a62 })); gr.position.set(s[0], 0.035, s[2]); group.add(gr); } } catch (e) { fail('steam', e); }
      });
    }
    if (fx.sparks) { try { var spk = fx.sparks(new THREE.Vector3(-3.2, 1.3, 7.6), { loop: true, count: LOW ? 16 : 32, color: 0xffc070, speed: 1.6, life: 0.7 }); group.add(spk.object); } catch (e) {} }

    // ---------- skeppet ----------
    parkShip(group);
    // ---------- invånare ----------
    try { populate(group); } catch (e) { fail('populate', e); }
    // ---------- användbara saker ----------
    addInteracts();
  }

  // reservbygge om fxkit saknas: en plan yta och skeppets ramp, så att spelaren aldrig fastnar
  function buildBare(group) {
    var m = new THREE.Mesh(new THREE.PlaneGeometry(150, 110), new THREE.MeshBasicMaterial({ color: 0x1a1c22 })); m.rotation.x = -Math.PI / 2; group.add(m);
    group.add(new THREE.HemisphereLight(0x8899bb, 0x332211, 0.8));
    gate.open = true; parkShip(group); addInteracts();
  }

  // ---------------------------------------------------------------- skeppet
  function parkShip(group) {
    var res = null;
    try { if (HR.landing && HR.landing.addParkedShip) res = HR.landing.addParkedShip(group, { x: SHIP.x, y: SHIP.y, z: SHIP.z, yaw: SHIP.yaw }); } catch (e) { fail('addParkedShip', e); res = null; }
    var rampPos = null;
    if (res && res.group) {
      try {   // landing.js lovar hjulen på marken; kolla ändå och rätta om modellen hamnat fel i höjd
        res.group.updateMatrixWorld(true);
        var bb = new THREE.Box3(), any = false;
        res.group.traverse(function (o) { if (o.isMesh && o.geometry && !o.isSprite && !(o.material && o.material.transparent)) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); var b2 = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); bb.union(b2); any = true; } });
        if (any) { var base = bb.min.y - group.getWorldPosition(tmpV).y; if (Math.abs(base) > 1.2 && Math.abs(base) < 12) { res.group.position.y -= base; (res.colliders || []).forEach(function (c) { c[1] -= base; c[4] -= base; }); (res.interact || []).forEach(function (it) { if (it.position) it.position.y -= base; }); } }
      } catch (e) { fail('shipFix', e); }
      (res.colliders || []).forEach(function (c) { place.colliders.push(c); });
      (res.interact || []).forEach(function (it) { if (place.interact.indexOf(it) < 0) place.interact.push(it); if (!rampPos && it.position) rampPos = it.position; });
    } else {
      rampPos = fallbackShip(group);
    }
    // spawn 'ramp': en fri punkt ett par meter från rampen, blicken mot staden (österut)
    var rx = rampPos ? rampPos.x : SHIP.x + 6, rz = rampPos ? rampPos.z : SHIP.z + 6;
    var ox = rx - SHIP.x, oz = rz - SHIP.z, ol = Math.sqrt(ox * ox + oz * oz) || 1; ox /= ol; oz /= ol;
    var cand = [[rx + ox * 3, rz + oz * 3], [rx + 3.2, rz], [rx, rz + 3.2], [rx, rz - 3.2], [rx - 3.2, rz], [rx + ox * 6, rz + oz * 6], [rx + 6, rz], [SHIP.x + 17, SHIP.z + 6]], sp = cand[cand.length - 1];
    for (var i = 0; i < cand.length; i++) { var c = cand[i]; if (c[0] < BOUNDS.minX + 2 || c[0] > GATE_X - 2 || Math.abs(c[1]) > 38) continue; if (!blockedAt(c[0], c[1], 0.8, 1.9)) { sp = c; break; } }
    var s = { pos: [sp[0], 0.05, sp[1]], yaw: -Math.PI / 2 };
    var rr = res && res.ramp;
    if (rr && isFinite(rr.x) && isFinite(rr.z) && rr.x > BOUNDS.minX + 1 && rr.x < GATE_X - 1 && Math.abs(rr.z) < 39) s = { pos: [rr.x, (rr.y || 0) + 0.05, rr.z], yaw: 0 };
    // första vyn: från plattans kant rakt mot grinden och neonstaden bakom den (skeppet och rampen åt sidan)
    if (!blockedAt(-26, 9, 0.8, 1.9)) s = { pos: [-26, 0.05, 9], yaw: 0 };
    s.yaw = Math.atan2(-(GATE_X + 6 - s.pos[0]), -(-1 - s.pos[2]));
    place.spawns.ramp = s; place.spawn = s;
  }
  function fallbackShip(group) {
    var fx = HR.fx, hull = fx && fx.mat ? fx.mat.hull({ tint: 0x8f989f }) : new THREE.MeshStandardMaterial({ color: 0x8f989f, roughness: 0.6, metalness: 0.5 });
    var dark = fx && fx.mat ? fx.mat.metal({ tint: 0x2b2f36 }) : new THREE.MeshStandardMaterial({ color: 0x2b2f36 });
    var g = new THREE.Group(); g.position.set(SHIP.x, 0, SHIP.z); g.rotation.y = SHIP.yaw;
    function b(m, w, h, d, x, y, z, rx) { var me = new THREE.Mesh(fx && fx.geo ? fx.geo.box(w, h, d) : new THREE.BoxGeometry(w, h, d), m); me.position.set(x, y, z); if (rx) me.rotation.x = rx; g.add(me); return me; }
    b(hull, 7, 4.6, 24, 0, 4.9, 1); b(hull, 5, 3.4, 7, 0, 4.6, -14); b(hull, 3, 2.2, 4, 0, 4.2, -19); b(dark, 4.4, 1, 3, 0, 6.6, -13.5);
    b(hull, 3.4, 3.4, 9, -5.2, 4.6, 10); b(hull, 3.4, 3.4, 9, 5.2, 4.6, 10); b(dark, 2.6, 2.6, 1, -5.2, 4.6, 14.8); b(dark, 2.6, 2.6, 1, 5.2, 4.6, 14.8);
    [[-3, -8], [3, -8], [-5, 9], [5, 9]].forEach(function (p) { b(dark, 0.4, 2.8, 0.4, p[0], 1.4, p[1]); b(dark, 1.4, 0.2, 1.8, p[0], 0.1, p[1]); place.colliders.push([SHIP.x + p[0] - 0.4, 0, SHIP.z + p[1] - 0.5, SHIP.x + p[0] + 0.4, 2.8, SHIP.z + p[1] + 0.5]); });
    b(dark, 2.2, 0.16, 5.4, 6.0, 1.3, -1, 0); g.children[g.children.length - 1].rotation.set(0, 0, -0.5); g.children[g.children.length - 1].scale.set(1, 1, 0.45);
    if (fx && fx.mat) { b(fx.mat.lightStrip({ color: 0x7fd6ff }), 0.1, 1.9, 1.3, 3.56, 3.6, -1); b(fx.mat.lightStrip({ color: 0xffd2a0 }), 6.6, 0.08, 0.2, 0, 2.58, -6); }
    group.add(g);
    place.colliders.push([SHIP.x - 3.5, 2.6, SHIP.z - 21, SHIP.x + 3.5, 8, SHIP.z + 13]);
    var pos = new THREE.Vector3(SHIP.x + 5.6, 1.4, SHIP.z - 1);
    place.interact.push({ id: 'city-ramp', position: pos, radius: 3.6,
      label: HR.places && HR.places.get && HR.places.get('ship') ? 'Gå ombord' : 'Lyft från Port Asfalt',
      onUse: function () {
        try {
          if (HR.places && HR.places.get('ship')) HR.enterPlace('ship', { spawn: 'airlock' });
          else if (HR.landing && HR.landing.takeOff && HR.landing.current) HR.landing.takeOff();
          else HR.leavePlace();
        } catch (e) { fail('ramp', e); HR.leavePlace(); }
      } });
    return pos;
  }

  function blockedAt(x, z, margin, minTop) {
    var c = place.colliders, m = margin == null ? 0.45 : margin;
    for (var i = 0; i < c.length; i++) { var b = c[i]; if (b[4] < (minTop || 0.3) && b[4] < 0.3) continue; if (b[1] > 2.2) continue; if (x > b[0] - m && x < b[3] + m && z > b[2] - m && z < b[5] + m) return true; }
    return x < BOUNDS.minX + 1 || x > BOUNDS.maxX - 1 || z < BOUNDS.minZ + 1 || z > BOUNDS.maxZ - 1;
  }

  // ---------------------------------------------------------------- invånare
  var OWN_BARKS = {
    'uplifted-animal': ['Krr. Blankt skepp. Ditt?', 'Jag stal den inte. Jag flyttade den, krr, till mig.', 'Lås med fem steg? Ge mig något svårt.', 'Regn under tak. Bara människor kommer på sådant.', 'Krr. Du tappade ingenting. Jag kollade.'],
    'hybrid': ['Hej. Jag säger det högt, för din skull.', 'Ledig kväll. Jag tittar på neonet. Det säger ingenting, och det är skönt.', 'Var räknas man som hemma: där man föddes, eller där någon väntar?', 'De menar sällan illa. De menar sällan något alls.'],
    'human-colonist': ['Min farmor byggde den här kupolen.', 'Regnet är kondens från kupolen. Det faller varje kväll.', 'Här delar man vatten innan man delar namn.'],
    'any': ['God kväll.', 'Fin kväll under kupolen.', 'Akta pölarna.']
  };
  function barkFor(n) {
    var s = null;
    try { if (HR.dialog && HR.dialog.bark) s = HR.dialog.bark(n.barkKind || n.kind); } catch (e) { s = null; }
    if (!s) { var a = OWN_BARKS[n.kind] || OWN_BARKS.any; n._bi = ((n._bi == null ? (Math.random() * a.length) | 0 : n._bi + 1)) % a.length; s = a[n._bi]; }
    return s;
  }
  function speak(n, text) {
    if (!text) return;
    try {
      var ok = false;
      if (HR.dialog && HR.dialog.floatText && n.char) { n.char.headPos(tmpV); tmpV.y += 0.38 * (n.scale || 1); ok = HR.dialog.floatText(tmpV, text, { local: true }); if (n.char.say) n.char.say(2.4); }
      if (!ok) toast((n.name ? n.name + ': ' : '') + text);
    } catch (e) { toast(text); }
  }
  function face(g, dx, dz) { g.rotation.y = Math.atan2(-dx, -dz); }

  function populate(group) {
    if (!HR.chars || !HR.chars.make) return;
    var C = HR.chars;
    var list = [
      // namngivna (träd ur data/talk.js)
      { id: 'bror', name: 'Bror Kvist', kind: 'human-colonist', tree: 'port-harbour', x: -22.1, z: -12.3, f: [0.2, 1], seed: 11 },
      { id: 'grind', name: 'Grind', kind: 'robot-guard', tree: 'bot-guard', x: -18.2, z: 3.4, f: [-1, -0.25], seed: 3 },
      { id: 'sjuan', name: 'Lastare 7', kind: 'robot-worker', tree: 'bot-worker', x: -27.5, z: 20.8, f: [-0.4, -1], seed: 7, state: 'work', call: 'Sjuan' },
      { id: 'juni', name: 'Juni', kind: 'human-colonist', barkKind: 'human-child', tree: 'port-child', x: -19.2, z: 9.5, f: [-1, -0.3], seed: 23, scale: 0.62, body: { base: 'human-colonist', headScale: 1.22, outfitColor: '#d8b23a', accent: '#59e0ff', hair: 'tail', limbThickness: 0.85 } },
      { id: 'yrsa', name: 'Yrsa Kopparhand', kind: 'human-trader', tree: 'port-trader', x: -10.2, z: -8.2, f: [0, 1], seed: 5 },
      { id: 'ragna', name: 'Ragna Lödare', kind: 'cyborg', tree: 'city-workshop', x: -6.6, z: 7.0, f: [0.1, -1], seed: 17, interactId: 'workshop', label: 'Prata med Ragna i verkstaden' },
      { id: 'vendela', name: 'Vendela', kind: 'human-colonist', tree: 'port-teahouse', x: 4.0, z: -5.7, f: [0, 1], seed: 31 },
      { id: 'naima', name: 'Naima Lindqvist', kind: 'human-scientist', tree: 'port-scientist', x: 30.6, z: 14.4, f: [-0.3, -1], seed: 41 },
      { id: 'eftertanke', name: 'Eftertanke', kind: 'android', tree: 'port-android', x: 19.5, z: 9.25, f: [0.5, -1], seed: 2, state: 'sit' },
      { id: 'maj', name: 'Maj Holmér', kind: 'human-spacer', tree: 'port-veteran', x: 40.1, z: 3.4, f: [-1, 0.2], seed: 53, low: false, body: { base: 'human-spacer', hair: 'bun', hairColor: '#c9c9c9' } },
      // namnlösa
      { kind: 'hybrid', x: 40.6, z: -4.4, f: [-1, 0.3], seed: 9, label: 'Hälsa på hybriden' },
      { kind: 'uplifted-animal', x: 15, z: -4, seed: 4, label: 'Hälsa på korpen', path: [[14, -3], [21, -9], [31, -7], [33.5, 5], [23, 11.5], [14.5, 6], [3, -4.6]], speed: 1.0 },
      { kind: 'cyborg', x: -10, z: 5.2, seed: 61, label: 'Hälsa på cyborgen', low: false, loop: true, path: [[-12, 5.2], [11, 5.3], [15, 12], [36, 12.5], [38, -11], [15, -11], [11, -5.2], [-12, -5.2]], speed: 1.25 },
      { kind: 'robot-worker', x: -24, z: 21, seed: 77, label: 'Hälsa på lastroboten', low: false, loop: true, path: [[-21.5, 21], [-20.5, -6.5], [-21, 21], [-54, 23], [-55, -23], [-33, -24.5], [-54.5, -23], [-54, 22]], speed: 1.1 },
      { kind: 'human-spacer', x: 30, z: 6, seed: 88, label: 'Hälsa på rymdfararen', low: false, area: { minX: 14, maxX: 38, minZ: -13, maxZ: 12 }, speed: 1.2 },
      { kind: 'human-trader', x: 12, z: -12, seed: 93, label: 'Hälsa på handlaren', low: false, loop: true, path: [[-1.5, -5.2], [13, -13], [33, -16.5], [37.5, 15], [15, 14.5], [13.5, 5.5]], speed: 1.15 }
    ];
    list.forEach(function (d, i) {
      if (LOW && d.low === false) return;
      var ch;
      try { ch = C.make(d.body || d.kind, { seed: d.seed || i, name: d.name, scale: d.scale || 1 }); } catch (e) { fail('make:' + d.kind, e); return; }
      if (!ch || !ch.group) return;
      ch.group.position.set(d.x, 0, d.z); if (d.f) face(ch.group, d.f[0], d.f[1]);
      group.add(ch.group);
      var n = { def: d, id: d.id, name: d.name, kind: d.kind, barkKind: d.barkKind, char: ch, scale: d.scale || 1, tree: d.tree, walker: null, item: null };
      try { if (d.state && ch.setState) ch.setState(d.state); if (ch.lookAtPlayer) ch.lookAtPlayer(true); } catch (e) {}
      if ((d.path || d.area) && C.walker) {
        try {
          var w = C.walker(ch, { speed: d.speed || 1.2, blocked: function (x, z) { return blockedAt(x, z, 0.4); } });
          w.wander(d.path || d.area, { pause: d.loop ? [0.2, 2.5] : [1.5, 6], loop: !!d.loop }); n.walker = w; walkers.push(w);
        } catch (e) { fail('walker', e); }
      }
      // interact
      var h = Math.min(1.5, (ch.height || 1.7) * 0.8);
      if (d.tree) {
        n.item = { id: d.interactId || ('talk-' + d.id), position: new THREE.Vector3(d.x, h, d.z), radius: 3.2, label: d.label || ('Prata med ' + (d.call || d.name)), onUse: function () { talk(n); } };
      } else {
        n.item = { id: 'greet-' + i, position: new THREE.Vector3(d.x, h, d.z), radius: 2.8, label: d.label || 'Hälsa', onUse: function () { speak(n, barkFor(n)); n.quiet = 6; } };
        unnamed.push(n);
      }
      place.interact.push(n.item);
      npcs.push(n);
    });
  }

  function talk(n) {
    try {
      var D = HR.dialog;
      if (D && D.open && (!D.find || D.find(n.tree))) {
        if (n.char.setState && n.def.state !== 'sit') n.char.setState('talk');
        var ok = D.open(n.tree, { npc: n.char, name: n.name, onEnd: function () { try { if (n.char.setState) n.char.setState(n.def.state || 'idle'); } catch (e) {} checkGate(true); } });
        if (ok) return;
      }
    } catch (e) { fail('talk:' + n.id, e); }
    speak(n, barkFor(n));
    if (n.id === 'grind') { setFlag('gate-open'); checkGate(true); }
  }

  // ---------------------------------------------------------------- grinden
  function checkGate(announce) {
    if (!built) return;
    var want = flag('gate-open') || !HR.flags || !HR.dialog || (HR.dialog.find && !HR.dialog.find('bot-guard')) || !HR.chars;
    if (want === gate.open && gate._init) return;
    gate._init = true; gate.open = want;
    if (gate.mesh) gate.mesh.visible = !want; if (gate.label) gate.label.visible = !want;
    var i = place.colliders.indexOf(gate.collider);
    if (want && i >= 0) place.colliders.splice(i, 1); else if (!want && i < 0 && gate.collider) place.colliders.push(gate.collider);
    if (want && announce && !saidGate) { saidGate = true; toast('Grinden till staden är öppen.', 'ok'); say('Staden är öppen. Följ neonskyltarna: marknadsstånd, robotverkstad, anslagstavla, tehus, bar och duellring.', { tone: 'ok', key: 'city:gate-open' }); }
  }

  // ---------------------------------------------------------------- UI: stil
  var styled = false;
  function style() {
    if (styled) return; styled = true;
    var st = document.createElement('style');
    st.textContent = [
      '.city-head{display:flex;gap:8px 16px;flex-wrap:wrap;align-items:baseline;margin:0 0 10px;font-size:14px}',
      '.city-head b{color:var(--signal)}',
      '.city-note{font-size:13px;line-height:1.45;margin:0 0 10px}',
      '.city-list{display:flex;flex-direction:column;gap:8px}',
      '.city-row{border:1px solid var(--line);border-radius:10px;padding:9px 10px;background:rgba(255,255,255,.03)}',
      '.city-row.flash{border-color:var(--signal)}',
      '.city-top{display:flex;justify-content:space-between;gap:8px;align-items:baseline;flex-wrap:wrap;margin-bottom:7px}',
      '.city-name{font-weight:600;font-size:14px}',
      '.city-dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:7px;vertical-align:baseline}',
      '.city-btns{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}',
      '.city-btns .btn{padding:8px 4px;min-height:42px;font-size:12px;letter-spacing:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.city-job h3,.city-fact h3{margin:0 0 4px;font-size:14px;line-height:1.3}',
      '.city-job p,.city-fact p{margin:0 0 8px;font-size:13px;line-height:1.45}',
      '.city-fact p{margin:0}',
      '.city-job .row{justify-content:space-between}',
      '.city-fact .tag{margin-left:6px;vertical-align:middle}',
      '@media (max-width:420px){.city-btns{grid-template-columns:repeat(2,minmax(0,1fr))}}'
    ].join('\n');
    document.head.appendChild(st);
  }
  function el(tag, attrs, kids) { return HR.ui.el(tag, attrs, kids); }
  function help(e, t) { try { HR.ui.help(e, t); } catch (err) {} return e; }

  // ---------------------------------------------------------------- UI: marknadsståndet
  var BUY = [0, 4, 6, 16, 45, 140], SELL = [0, 3, 4, 11, 30, 90];
  function resources() {
    var t = HR.data && HR.data.tech, out = [];
    if (!t || !t.resources) return out;
    t.resources.forEach(function (r) { if (r.id === 'credits' || !(r.rarity >= 1) || r.rarity > 4) return; out.push(r); });
    return out;
  }
  function openMarket() {
    if (!HR.inv || !HR.ui || !HR.ui.modal) { toast('Ståndet har stängt för kvällen.'); return; }
    style();
    var res = resources(), rows = [], headC, headL, traded = false;
    var regular = false; try { regular = !!(HR.rep && HR.rep.get('traders') >= 10); } catch (e) {}
    function refresh() {
      headC.textContent = U.fmtNum(HR.inv.count('credits'), 0) + ' kr';
      try { headL.textContent = U.fmtNum(HR.inv.used(), 0) + ' / ' + U.fmtNum(HR.inv.capacity(), 0) + ' kg'; } catch (e) { headL.textContent = '–'; }
      rows.forEach(function (r) {
        var have = HR.inv.count(r.res.id), cr = HR.inv.count('credits');
        r.have.textContent = 'Du har ' + U.fmtNum(have, 0) + ' ' + (r.res.unit || '');
        r.b1.disabled = !r.sells || cr < r.buy; r.b10.disabled = !r.sells || cr < r.buy * 10;
        r.s1.disabled = have < 1; r.s10.disabled = have < 1;
        r.s10.textContent = have >= 10 ? 'Sälj 10' : 'Sälj allt';
      });
    }
    function flash(r) { r.row.classList.add('flash'); setTimeout(function () { r.row.classList.remove('flash'); }, 350); }
    function rep() { if (traded) return; traded = true; try { if (HR.rep && HR.rep.add) HR.rep.add('traders', 1, 'Handel i Port Asfalt'); } catch (e) {} }
    function buy(r, n) {
      try {
        var cost = r.buy * n; if (!HR.inv.take('credits', cost)) { toast('Du har inte råd.', 'warn'); return; }
        var over = HR.inv.add(r.res.id, n, { silent: true }) || 0;
        if (over > 0) { HR.inv.add('credits', over * r.buy, { silent: true }); toast(over >= n ? 'Lastrummet är fullt.' : 'Lastrummet blev fullt: du fick ' + (n - over) + ' av ' + n + '.', 'warn'); }
        if (over < n) { rep(); flash(r); }
      } catch (e) { fail('buy', e); }
      refresh();
    }
    function sell(r, n) {
      try {
        n = Math.min(n, HR.inv.count(r.res.id)); if (n < 1) return;
        if (HR.inv.take(r.res.id, n)) { HR.inv.add('credits', n * r.sell, { silent: true }); rep(); flash(r); }
      } catch (e) { fail('sell', e); }
      refresh();
    }
    HR.ui.modal({ title: 'Kopparhands delar', wide: true, build: function (body) {
      headC = el('b', { class: 'mono' }); headL = el('b', { class: 'mono' });
      body.appendChild(el('div', { class: 'city-head' }, [el('span', null, [document.createTextNode('Krediter: '), help(headC, 'Så många krediter har du att handla för.')]), el('span', null, [document.createTextNode('Last: '), help(headL, 'Hur mycket av lastrummet som är fyllt. Bara varor som mäts i kg tar plats.')])]));
      body.appendChild(el('p', { class: 'city-note dim', text: 'Yrsa köper och säljer råvaror. Priset står på knappen, per styck. Ovanliga varor säljer hon bara till stamkunder' + (regular ? ' – och det är du.' : ' (rykte 10 hos handlarna).') }));
      var list = el('div', { class: 'city-list' }); body.appendChild(list);
      res.forEach(function (rs) {
        var r = { res: rs, buy: BUY[rs.rarity], sell: SELL[rs.rarity], sells: rs.rarity <= 2 || (rs.rarity === 3 && regular) };
        r.have = el('span', { class: 'dim mono', style: { fontSize: '12px' } });
        var dot = el('span', { class: 'city-dot' }); dot.style.background = rs.color || '#999';
        r.b1 = el('button', { class: 'btn', type: 'button', text: r.sells ? 'Köp 1 · ' + r.buy + ' kr' : 'Säljs ej' });
        r.b10 = el('button', { class: 'btn', type: 'button', text: r.sells ? 'Köp 10' : '–' });
        r.s1 = el('button', { class: 'btn', type: 'button', text: 'Sälj 1 · ' + r.sell + ' kr' });
        r.s10 = el('button', { class: 'btn', type: 'button', text: 'Sälj 10' });
        help(r.b1, r.sells ? 'Köper en enhet ' + rs.name + ' för ' + r.buy + ' krediter.' : 'Yrsa säljer inte ' + rs.name + ' till dig än.');
        help(r.b10, 'Köper tio enheter ' + rs.name + ' för ' + (r.buy * 10) + ' krediter.');
        help(r.s1, 'Säljer en enhet ' + rs.name + ' och ger dig ' + r.sell + ' krediter.');
        help(r.s10, 'Säljer tio enheter ' + rs.name + ', eller allt du har om det är färre.');
        r.b1.addEventListener('click', function () { buy(r, 1); }); r.b10.addEventListener('click', function () { buy(r, 10); });
        r.s1.addEventListener('click', function () { sell(r, 1); }); r.s10.addEventListener('click', function () { sell(r, 10); });
        r.row = el('div', { class: 'city-row' }, [el('div', { class: 'city-top' }, [el('span', { class: 'city-name' }, [dot, document.createTextNode(rs.name)]), r.have]), el('div', { class: 'city-btns' }, [r.b1, r.b10, r.s1, r.s10])]);
        list.appendChild(r.row); rows.push(r);
      });
      if (!res.length) list.appendChild(el('p', { class: 'dim', text: 'Hyllorna är tomma i dag.' }));
      refresh();
    } });
    say('Här byter du råvaror mot krediter och tvärtom. Sälj det du har gott om och köp det ritningarna kräver.', { key: 'city:market', tone: 'info' });
  }

  // ---------------------------------------------------------------- UI: anslagstavlan
  var JOBS = [
    { id: 'worker-strike', title: 'Lastrobotarnas minne', text: 'Lastare 7 på plattan har ett klagomål som ingen har tid med. Lyssna på Sjuan och ta upp saken med hamnmästare Kvist.', who: 'Lastare 7, landningsplatta 1' },
    { id: 'city-verkstad', title: 'Koppar till verkstaden', text: 'Ragna Lödare i robotverkstaden behöver 8 kg koppar till en bränd lindning. Betalning: ritningen till en arbetsrobot.', who: 'Robotverkstaden, huvudgatan' },
    { id: 'tea-rumours', title: 'Rykten över en kopp te', text: 'Vendela på tehuset Tysta Bandet säljer te för 5 krediter och bjuder på rykten om märkliga sändare. Ryktena ger frekvenser att leta på.', who: 'Tysta Bandet, huvudgatan' },
    { id: 'find-water-hole', title: 'Hitta vattenhålet', text: 'Lyssnarakademin söker lyssnare som ställer in mottagaren på det tysta bandet mellan väte (1420 MHz) och hydroxyl (1665–1667 MHz).', who: 'Naima Lindqvist, fältstationen vid torget' }
  ];
  function openBoard() {
    if (!HR.ui || !HR.ui.modal) return;
    style();
    HR.ui.modal({ title: 'Anslagstavlan', build: function (body) {
      body.appendChild(el('p', { class: 'city-note dim', text: 'Jobb som folk i hamnen vill ha gjorda. Tar du ett hamnar det bland dina uppdrag.' }));
      var list = el('div', { class: 'city-list' }); body.appendChild(list);
      JOBS.forEach(function (j) {
        var st = null; try { st = HR.quests && HR.quests.state(j.id); } catch (e) {}
        var tag = el('span', { class: 'tag' + (st === 'done' ? ' real' : st === 'active' ? ' theory' : ''), text: st === 'done' ? 'Klart' : st === 'active' ? 'Pågår' : 'Ledigt' });
        var b = el('button', { class: 'btn', type: 'button', text: 'Ta jobbet' }); help(b, 'Lägger till jobbet "' + j.title + '" bland dina uppdrag.');
        if (st || !HR.quests) b.disabled = true;
        b.addEventListener('click', function () {
          try { if (HR.quests && HR.quests.start(j.id, { title: j.title, text: j.text })) { b.disabled = true; tag.textContent = 'Pågår'; tag.className = 'tag theory'; toast('Nytt uppdrag: ' + j.title, 'ok'); } } catch (e) { fail('job', e); }
        });
        list.appendChild(el('div', { class: 'city-row city-job' }, [el('h3', { text: j.title }), el('p', { text: j.text }), el('div', { class: 'row' }, [el('span', { class: 'dim', style: { fontSize: '12px' }, text: j.who }), tag, b])]));
      });
    } });
  }

  // ---------------------------------------------------------------- UI: terminalen (riktiga Mars-fakta)
  var FACTS = [
    ['Dygnet', 'Ett marsdygn kallas sol och är 24 timmar, 39 minuter och 35 sekunder långt. Ett marsår är 687 jorddygn.', true],
    ['Tyngden', 'Tyngdaccelerationen vid ytan är 3,71 m/s², ungefär 38 procent av jordens. Hoppa, så märker du skillnaden.', true],
    ['Luften', 'Atmosfären är till omkring 95 procent koldioxid, och trycket vid ytan är mindre än en hundradel av jordens. Flytande vatten är inte stabilt i det fria.', true],
    ['Kylan', 'Medeltemperaturen ligger kring minus 60 grader Celsius.', true],
    ['Skymningen', 'Solnedgångar på Mars är blåa närmast solen. Det fina dammet sprider blått ljus framåt, medan resten av himlen går i gulbrunt.', true],
    ['Bergen', 'Olympus Mons är solsystemets högsta kända vulkan, omkring 22 kilometer hög. Dalsystemet Valles Marineris är ungefär 4 000 kilometer långt.', true],
    ['Månarna', 'Mars har två små månar, Phobos och Deimos. Asaph Hall upptäckte dem 1877.', true],
    ['Avståndet', 'Ett radiomeddelande mellan jorden och Mars tar mellan ungefär 3 och 22 minuter, beroende på var planeterna står i sina banor.', true],
    ['Besöken', 'Viking 1 landade 1976. Rovern Perseverance landade i kratern Jezero 2021, och helikoptern Ingenuity gjorde samma år den första motordrivna flygningen på en annan planet.', true],
    ['Port Asfalt', 'Staden, kupolen och regnet här inne är påhitt. Ingen människa har ännu varit på Mars.', false]
  ];
  function openTerminal() {
    if (!HR.ui || !HR.ui.modal) return;
    style();
    HR.ui.modal({ title: 'Offentlig terminal: Mars', build: function (body) {
      var list = el('div', { class: 'city-list' }); body.appendChild(list);
      FACTS.forEach(function (f) {
        list.appendChild(el('div', { class: 'city-row city-fact' }, [el('h3', null, [document.createTextNode(f[0]), el('span', { class: 'tag ' + (f[2] ? 'real' : 'fiction'), text: f[2] ? 'Riktigt' : 'Påhitt' })]), el('p', { text: f[1] })]));
      });
    } });
    try { HR.discover('city:mars-terminal', { title: 'Mars i siffror', text: 'Ett marsdygn (sol) är 24 h 39 min 35 s, året 687 jorddygn, tyngden 3,71 m/s² och luften till 95 procent koldioxid. Solnedgångarna är blåa.', kind: 'place', real: true, points: 60 }); } catch (e) {}
  }

  // ---------------------------------------------------------------- övriga interacts
  var RUMOURS = [
    ['rumour-machines', '”…en enda ren ton nära två gånger vätelinjen. Primtal i takt. Ingen människa har det tålamodet.”'],
    ['rumour-shy', '”…strax under 900 megahertz. Mest tystnad, med pauser som betyder något. Ropa inte. Vänta.”'],
    ['rumour-ancient', '”…under 120 megahertz driver en ton som är äldre än nästan alla stjärnor. Den hörs bara i universums barndom.”'],
    ['rumour-bait', '”…vätelinjen gånger pi. De som svarade på den fyren har slutat komma hit.”']
  ];
  function addInteracts() {
    var I = place.interact;
    I.push({ id: 'market-stall', position: new THREE.Vector3(-5.6, 1.3, -6.9), radius: 3, label: 'Handla i Kopparhands delar', onUse: openMarket });
    I.push({ id: 'noticeboard', position: new THREE.Vector3(4, 1.6, 6.3), radius: 3, label: 'Läs anslagstavlan', onUse: openBoard });
    I.push({ id: 'terminal', position: new THREE.Vector3(25.4, 1.45, 14.7), radius: 2.8, label: 'Använd terminalen', onUse: openTerminal });
    I.push({ id: 'bar-door', position: new THREE.Vector3(41.6, 1.4, 0), radius: 3, label: 'Tjuvlyssna vid Vattenhålets dörr', onUse: function () {
      var r = RUMOURS[rumourI % RUMOURS.length]; rumourI++;
      var ok = false; try { tmpV.set(41.7, 2.3, 0); ok = HR.dialog && HR.dialog.floatText && HR.dialog.floatText(tmpV, r[1], { local: true, ms: 6500 }); } catch (e) {}
      if (!ok) toast(r[1]);
      var isNew = !flag(r[0]); setFlag(r[0]);
      if (isNew) say('Ett rykte om en sändare. Jag har antecknat frekvensen. Pröva den på mottagaren när vi flyger igen.', { key: 'city:rumour', tone: 'info' });
      checkQuests();
    } });
    var ring = place._ring || { x: 27, z: -27 };
    I.push({ id: 'duel-ring', position: new THREE.Vector3(ring.x, 1.2, ring.z), radius: 4.6, label: 'Kliv in i duellringen', onUse: function () {
      // tools.js äger duellen och lyssnar på 'interact' (item.id === 'duel-ring'), som core just har sänt.
      if (!HR.tools) toast('Ringen är tom i kväll. Tränaren kommer när du har en plasmaklinga.');
      else { var has = false; try { has = HR.inv && HR.inv.hasItem && HR.inv.hasItem('plasmaklinga'); } catch (e) {} if (!has) say('Duellringen är till för träning med plasmaklinga. Bygg en vid arbetsbänken först: ritningen kräver att du har besökt en stad, och det har du nu.', { key: 'city:duel', tone: 'info' }); }
    } });
  }

  // eget samtalsträd för verkstaden
  function registerTree() {
    if (!HR.dialog || !HR.dialog.register) return;
    function startQuest() { try { if (HR.quests) HR.quests.start('city-verkstad', { title: JOBS[1].title, text: JOBS[1].text }); } catch (e) {} }
    function doneQuest() { try { if (HR.quests && HR.quests.state('city-verkstad') !== 'done') HR.quests.done('city-verkstad'); } catch (e) {} try { if (HR.build && HR.build.grant) HR.build.grant('arbetare'); } catch (e2) {} }
    HR.dialog.register({ id: 'city-workshop', title: 'Robotverkstaden', speakerKind: 'cyborg', speakerName: 'Ragna Lödare', faction: 'machines', start: 'a', nodes: {
      a: { text: 'Verkstan. Ragna Lödare. Halva jag är hopskruvad här inne, så jag vet vad jag pratar om. Vad gäller det?', options: [
        { text: 'Kan du lära mig bygga robotar?', if: '!flag:city-workshop-done', next: 'b' },
        { text: 'Här är åtta kilo koppar.', if: 'flag:city-workshop-asked && !flag:city-workshop-done && has:copper:8', effects: ['take:copper:8', 'flag:city-workshop-done', 'rep:machines:+4', doneQuest], next: 'done' },
        { text: 'Hamnmästaren slutar radera Sjuans minne.', if: 'flag:city-workshop-asked && !flag:city-workshop-done && flag:worker-solved', effects: ['flag:city-workshop-done', 'rep:machines:+6', doneQuest], next: 'done2' },
        { text: 'Vad är det som ligger på bänken?', next: 'bench' },
        { text: 'Hur går det med arbetsroboten?', if: 'flag:city-workshop-done', next: 'after' },
        { text: 'Jag ska inte störa.', next: null } ] },
      b: { text: 'Ritningar delar jag inte ut gratis. Men lindningen i den här lastaren är bränd, och koppar är dyrt under kupolen. Kom med åtta kilo, så får du ritningen till en arbetsrobot.', effects: ['flag:city-workshop-asked', startQuest], options: [
        { text: 'Jag ordnar koppar.', next: null },
        { text: 'Finns det något annat sätt?', next: 'alt' } ] },
      alt: { text: 'Ett. Lastrobotarna på plattan får minnet raderat varje säsong. Får du hamnmästaren att sluta med det, bjuder jag på ritningen. Jag lagar hellre maskiner som minns vad som var fel på dem.', mood: 'worried', next: 'a' },
      bench: { text: 'En lastare, modell som Sjuan. Axelmotorn har gått varm. Yrsa tvärs över gatan säljer koppar, om du inte har egen. Säg inte att jag sa att hon tar för mycket betalt.', next: 'a' },
      done: { text: 'Åtta kilo, ren vara. Då är ritningen din: en arbetsrobot med två armar och bättre tålamod än du. Bygg den vid din arbetsbänk.', mood: 'happy', next: null },
      done2: { text: 'Gjorde du det? Då får hon behålla allt hon har lärt sig. Det är värt mer än koppar. Ritningen till en arbetsrobot är din, och jag bjuder.', mood: 'happy', next: null },
      after: { text: 'Smörj lederna var hundrade timme och prata med den ibland. Det sista står inte i manualen, men det hjälper.', next: 'a' } } });
  }

  function checkQuests() {
    try {
      var Q = HR.quests; if (!Q) return;
      if (Q.state('worker-strike') === 'active' && flag('worker-solved')) Q.done('worker-strike');
      if (Q.state('tea-rumours') === 'active') { var n = 0; ['rumour-machines', 'rumour-ancient', 'rumour-bait', 'rumour-shy'].forEach(function (f) { if (flag(f)) n++; }); if (n >= 2) Q.done('tea-rumours'); }
    } catch (e) { fail('quests', e); }
  }

  // ---------------------------------------------------------------- plats
  place = {
    id: ID, name: 'Port Asfalt', attached: false, tags: ['city', 'port', 'mars'],
    gravity: 3.71, ambient: 0.1, space: false, killY: -20,
    bounds: BOUNDS,
    spawn: { pos: [SHIP.x + 17, 0.05, SHIP.z + 6], yaw: -Math.PI / 2 },
    spawns: { ramp: { pos: [SHIP.x + 17, 0.05, SHIP.z + 6], yaw: -Math.PI / 2 }, gate: { pos: [GATE_X - 4, 0.05, 0], yaw: -Math.PI / 2 }, square: { pos: [14, 0.05, 0], yaw: -Math.PI / 2 } },
    colliders: [], interact: [],
    groundAt: function () { return 0; },
    build: function (group) { try { build(group); } catch (e) { fail('build', e); if (!place.interact.length) { try { buildBare(group); } catch (e2) { fail('bare', e2); } } } },
    onEnter: function () {
      try { if (HR.fx && HR.fx.setFog) HR.fx.setFog(0x2a1c22, 50, 1150); } catch (e) {}
      try { if (HR.landingEnv) HR.landingEnv.enter([0x7a6a9a, 0x2a1810]); } catch (e) {}
      try { var L = HR.chars && HR.chars.light; if (L) { L.ambient.setRGB(0.36, 0.33, 0.44); L.key.setRGB(0.98, 0.66, 0.62); L.rim.setRGB(0.30, 0.66, 0.88); } } catch (e) {}
      checkGate(false); checkQuests(); barkT = 5; edgeT = 0;
      try { HR.discover('city:port-asfalt', { title: 'Port Asfalt', text: 'Människornas rymdhamn på Mars: en stad av staplade containrar under en tryckkupol, med våt asfalt, neon och hologram. Staden är påhitt; ingen människa har ännu varit på Mars.', kind: 'place', real: false, points: 150 }); } catch (e) {}
      if (!gate.open) say('Port Asfalt, Mars. Grinden till staden är spärrad: hämta landningstillstånd hos hamnmästaren i hamnkontoret norr om plattan och visa det för vaktroboten.', { key: 'city:arrive', tone: 'info' });
      else say('Port Asfalt, Mars. Staden ligger bortom grinden i öster. Tyngden här är bara 38 procent av jordens, så du hoppar högt.', { key: 'city:arrive2', tone: 'info' });
    },
    onExit: function () {
      try { if (HR.landingEnv) HR.landingEnv.exit(); } catch (e) {}
      try { if (HR.chars && HR.chars.resetLight) HR.chars.resetLight(); } catch (e) {}
      try { if (HR.fx && HR.fx.clearFog) HR.fx.clearFog(); } catch (e) {}
    },
    update: function (dt, t) {
      var i, n, W = HR.walk, p = W.pos;
      for (i = 0; i < walkers.length; i++) walkers[i].update(dt);
      for (i = 0; i < unnamed.length; i++) { n = unnamed[i]; if (n.walker) { n.item.position.x = n.char.group.position.x; n.item.position.z = n.char.group.position.z; } if (n.quiet > 0) n.quiet -= dt; }
      // grinden
      gate.t -= dt; if (gate.t <= 0) { gate.t = 0.5; checkGate(true); }
      // kanten: bromsa in och vänd spelaren tillbaka
      var m = 1.6, push = 0;
      if (p.x > BOUNDS.maxX - m) { p.x -= (p.x - (BOUNDS.maxX - m)) * Math.min(1, 6 * dt); push = 1; } else if (p.x < BOUNDS.minX + m) { p.x += ((BOUNDS.minX + m) - p.x) * Math.min(1, 6 * dt); push = 1; }
      if (p.z > BOUNDS.maxZ - m) { p.z -= (p.z - (BOUNDS.maxZ - m)) * Math.min(1, 6 * dt); push = 1; } else if (p.z < BOUNDS.minZ + m) { p.z += ((BOUNDS.minZ + m) - p.z) * Math.min(1, 6 * dt); push = 1; }
      edgeT -= dt; if (push && edgeT <= 0) { edgeT = 8; toast('Här slutar hamnområdet. Utanför barriären finns bara kupolväggen.', 'warn'); }
      // varningsljuset på tornet
      if (beacon) { beaconT += dt; beacon.material.opacity = (beaconT % 1.6) < 0.25 ? 0.95 : 0.12; }
      if (place._glass) place._glass.rotation.y += dt * 0.5;
      // spontana repliker från namnlösa i närheten
      barkT -= dt;
      if (barkT <= 0) {
        barkT = 7 + Math.random() * 6;
        if (HR.state.control && !HR.state.modal && !(HR.dialog && HR.dialog.isOpen && HR.dialog.isOpen())) {
          var best = null, bd = 49;
          for (i = 0; i < unnamed.length; i++) { n = unnamed[i]; if (n.quiet > 0) continue; var g = n.char.group.position, dx = g.x - p.x, dz = g.z - p.z, d2 = dx * dx + dz * dz; if (d2 < bd) { bd = d2; best = n; } }
          if (best) { speak(best, barkFor(best)); best.quiet = 20; }
        }
      }
    }
  };

  // ---------------------------------------------------------------- sajt och reservknapp
  var siteDone = false;
  function registerSite() {
    if (siteDone) return true;
    try {
      if (HR.sites && HR.sites.register) {
        HR.sites.register({ id: ID, body: 'planet:mars', label: 'Port Asfalt', placeId: ID, spawn: 'ramp', verb: 'Landa i', hint: 'Människornas rymdhamn under kupol: neon, handel, verkstad och folk att prata med.', available: function () { return true; } });
        siteDone = true; if (HR.actions) HR.actions.remove('city-land');
        return true;
      }
    } catch (e) { fail('site', e); }
    return false;
  }
  function fallbackAction() {
    if (siteDone || !HR.actions || !HR.actions.add) return;
    HR.actions.add({ id: 'city-land', label: 'Landa i Port Asfalt', priority: 4,
      test: function () {
        if (registerSite()) return false;
        var e = HR.world && HR.world.get('planet:mars'); if (!e || !e.active) return false;
        return e.dist != null && e.dist < (e.radius || 10) * 6 + 40;
      },
      run: function () { HR.enterPlace(ID, { spawn: 'ramp' }); } });
  }

  HR.city = { place: place, openMarket: openMarket, openBoard: openBoard, openTerminal: openTerminal };

  HR.register({
    id: 'city',
    init: function () {
      if (HR.places && HR.places.register) HR.places.register(place);
      registerTree();
      registerSite();
      HR.bus.on('ready', function () { if (!registerSite()) fallbackAction(); });
      HR.bus.on('start', function () { registerSite(); });
      HR.bus.on('flag', function (e) { if (!e) return; if (e.name === 'gate-open' && HR.walk && HR.walk.place === place) checkGate(true); if (e.name === 'worker-solved' || String(e.name).indexOf('rumour-') === 0) checkQuests(); });
    },
    update: function () {}
  });
})();
