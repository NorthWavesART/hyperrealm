/* Hyperrealm — crew.js  (modul-id 'crew')
   Besättningen ombord på fraktaren Lyssnaren som levande guider: Tove (maskinchef, verkstaden),
   Idris (xenolingvist, mottagaren i cockpit), roboten Nit (patrullerar, leder rundturen) och ADA som
   hologram vid holobordet. Figurerna byggs med HR.chars och läggs i plats 'ship' när 'place:enter'
   kommer för den (place.group finns då). Lägen: HR.ship.crewSpots / HR.ship.points om de finns, annars
   platsens interact-punkter (seat, radio-console, holotable, workbench, bunk, airlock-inner), annars
   lediga rutor på ökande gångavstånd från spawn. Ingen ställs närmare en spawnpunkt än 1,3 m.

   ============================== API ==============================
   HR.crew.get(id) -> { id, data (posten ur HR_DATA.talk.crew), char, walker } | null   id: tove|idris|nit|ada
   HR.crew.list() -> [id, ...]            HR.crew.talk(id) -> öppnar samtalet med den figuren
   HR.crew.bark(id|null, context, {remote, force}) -> bool     context = nyckel i talk.crewBarks (onContact …)
   HR.crew.jazz = { state() -> {playing, gig:''|'go'|'play', beat, spin}, jam() (Nit går till hinken nu), spin() }
   JAZZ (runda 5) medan HR.jazz spelar och figuren är ledig: Tove nickar och trampar takten, Idris trummar med fingrarna,
              ADA:s hologram pulserar i takt, Nit spelar hink med två skiftnycklar vid briggen och snurrar ibland.
              Rundturen går alltid före. Nya samtalsgrenar om musikern; ADA kommenterar stilbyte och första 'brig:free'.
   HR.crew.tour = { state() -> 'none'|'active'|'paused'|'skipped'|'done', index() -> 0..n, step() -> tourStep|null,
                    phase() -> 'go'|'wait'|'talk'|'do', start(restart?), pause(), skip(), next() }
   INTERACT   lägger { id:'crew:<id>', label:'Prata med <namn>' } i platsens interact-lista (följer figuren).
   RUNDTUREN  (HR_DATA.talk.tourSteps, 8 steg; Nit är guide, Tove erbjuder den över internradion första
              gången spelaren reser sig ur stolen). Per steg: Nit kör före till stationen, väntar in
              spelaren, förklarar (träd tour-N; dess sista val sänder 'tour'{step:<steg-id>} via dialog.js),
              och går vidare när 'interact' kommer med stegets interactId. Steg 1 (stå upp) och steg 8
              (landa: förklaras vid stolen) kräver inget interact. Finns inget interact med det id:t i
              platsen går turen vidare direkt efter förklaringen, så den kan aldrig låsa sig.
   HÄNDELSER  'tour' {step:<steg-id>}              ett steg förklarat (från dialog.js; crew sänder samma
                                                   händelse själv med skipped:true om steget hoppas över
                                                   eller samtalet stängs med krysset)
              'tour' {step:'done', done:true}      hela rundturen klar (sätter också flag tour-done och
                                                   gör klart uppdraget 'ship-tour')
              'crew:tour' {state:'start'|'step'|'pause'|'skip'|'done', index, step}
              'crew:bark' {id, text, context}
   SPARAT     HR.save 'crew' = { t:{ s, i, ex, u }, off }
   ================================================================= */
(function () {
  'use strict';
  var HR = window.HR; if (!HR) return;
  var THREE = HR.THREE || window.THREE;
  var PLACE = 'ship', IDS = ['tove', 'idris', 'nit', 'ada'];
  var FIRST = { tove: 'Tove', idris: 'Idris', nit: 'Nit', ada: 'ADA' };
  var M = {}, built = null, now = 0, rnd = Math.random;
  var v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  var S = (HR.save && HR.save.get('crew', null)) || {};
  if (!S.t || typeof S.t !== 'object') S.t = { s: 'none', i: 0, ex: false, u: false };
  var T = S.t, phase = 'go', waitT = 0, nagT = 0, lastClose = -10, pendingStart = 0, pendingOffer = -1, pendingMain = false;
  function save() { if (HR.save) HR.save.set('crew', S); }
  function talkData() { return (HR.data && HR.data.talk) || (window.HR_DATA && window.HR_DATA.talk) || {}; }
  function steps() { return talkData().tourSteps || []; }
  // Rundturen är kort: stoppen inne i skeppet (till och med hytten). Slussen/skrovet och landningen kommer
  // senare som egna uppdrag i loggen (kapitel Ombord), så att varje nytt system får sin egen stund.
  var SHORT_END = 'quarters';
  function tourLen() { var a = steps(), n = a.length; for (var i = 0; i < a.length; i++) if (a[i].id === SHORT_END) { n = i + 1; break; } return a.length ? Math.max(1, Math.min(n, a.length)) : 0; }
  function curStep() { return T.i < tourLen() ? (steps()[T.i] || null) : null; }
  function inShip() { var w = HR.walk; return !!(w && w.active && w.place && w.place.id === PLACE && built && built.place === w.place); }
  function dlgOpen() { return !!(HR.dialog && HR.dialog.isOpen && HR.dialog.isOpen()); }
  function emit(n, p) { try { HR.bus.emit(n, p); } catch (e) { } }
  function hyp(x, z) { return Math.sqrt(x * x + z * z); }
  function xyz(p) { if (!p) return null; if (Array.isArray(p)) return { x: +p[0] || 0, y: +p[1] || 0, z: +p[2] || 0 }; if (p.pos) { var q = xyz(p.pos); q.yaw = p.yaw; return q; } return { x: +p.x || 0, y: +p.y || 0, z: +p.z || 0, yaw: p.yaw }; }

  // ------------------------------------------------------------------ rutnät och vägar (platsens colliders)
  var G = { ok: false, cell: 0.2, minX: 0, minZ: 0, nx: 0, nz: 0, blk: null, floor: null, dist: null, q: null, y: 0, place: null, max: 0 };
  var spawnPts = [];
  function gridSetup(place) {
    var c = place.colliders || [], b = place.bounds, sp = xyz(place.spawn) || { x: 0, y: 0, z: 0 }, i;
    var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    if (b && isFinite(b.minX) && isFinite(b.maxX) && isFinite(b.minZ) && isFinite(b.maxZ)) { minX = b.minX; maxX = b.maxX; minZ = b.minZ; maxZ = b.maxZ; }
    else if (c.length) { for (i = 0; i < c.length; i++) { var k = c[i]; if (!k) continue; if (k[0] < minX) minX = k[0]; if (k[3] > maxX) maxX = k[3]; if (k[2] < minZ) minZ = k[2]; if (k[5] > maxZ) maxZ = k[5]; } }
    if (!isFinite(minX) || !isFinite(maxX) || !isFinite(minZ) || !isFinite(maxZ)) { minX = sp.x - 12; maxX = sp.x + 12; minZ = sp.z - 12; maxZ = sp.z + 12; }
    minX = Math.max(minX, sp.x - 45); maxX = Math.min(maxX, sp.x + 45); minZ = Math.max(minZ, sp.z - 45); maxZ = Math.min(maxZ, sp.z + 45);
    if (maxX - minX < 2) { minX = sp.x - 6; maxX = sp.x + 6; } if (maxZ - minZ < 2) { minZ = sp.z - 6; maxZ = sp.z + 6; }
    G.cell = 0.2; G.minX = minX; G.minZ = minZ; G.nx = Math.ceil((maxX - minX) / G.cell) + 1; G.nz = Math.ceil((maxZ - minZ) / G.cell) + 1;
    var n = G.nx * G.nz; G.blk = new Uint8Array(n); G.dist = new Int32Array(n); G.q = new Int32Array(n); G.floor = null; G.y = sp.y; G.place = place; G.ok = true;
    // golvmask: rutor utan golv är spärrade (bara om platsen har groundAt och masken verkar rimlig)
    if (typeof place.groundAt === 'function' && n <= 90000) {
      var fl = new Uint8Array(n), bad = 0, x, z;
      try {
        for (z = 0; z < G.nz; z++) for (x = 0; x < G.nx; x++) { var gy = place.groundAt(G.minX + (x + 0.5) * G.cell, G.minZ + (z + 0.5) * G.cell, G.y + 0.5); if (gy == null || !isFinite(gy) || Math.abs(gy - G.y) > 0.7) { fl[z * G.nx + x] = 1; bad++; } }
        var sc = cellAt(sp.x, sp.z); if (bad < n * 0.985 && sc >= 0 && !fl[sc]) G.floor = fl;
      } catch (e) { G.floor = null; }
    }
    spawnPts.length = 0; spawnPts.push(sp);
    if (place.spawns) for (var key in place.spawns) { var q = xyz(place.spawns[key]); if (q) spawnPts.push(q); }
  }
  function cellAt(x, z) { var cx = Math.floor((x - G.minX) / G.cell), cz = Math.floor((z - G.minZ) / G.cell); return (cx < 0 || cz < 0 || cx >= G.nx || cz >= G.nz) ? -1 : cz * G.nx + cx; }
  function cellX(i) { return G.minX + ((i % G.nx) + 0.5) * G.cell; }
  function cellZ(i) { return G.minZ + (((i / G.nx) | 0) + 0.5) * G.cell; }
  function gridRaster() {
    if (!G.ok) return; var blk = G.blk, c = G.place.colliders || [], infl = 0.27, y = G.y, i, x, z;
    if (G.floor) blk.set(G.floor); else blk.fill(0);
    for (i = 0; i < c.length; i++) {
      var k = c[i]; if (!k || k[4] <= y + 0.3 || k[1] >= y + 1.0) continue;
      var x0 = Math.max(0, Math.floor((k[0] - infl - G.minX) / G.cell)), x1 = Math.min(G.nx - 1, Math.floor((k[3] + infl - G.minX) / G.cell));
      var z0 = Math.max(0, Math.floor((k[2] - infl - G.minZ) / G.cell)), z1 = Math.min(G.nz - 1, Math.floor((k[5] + infl - G.minZ) / G.cell));
      for (z = z0; z <= z1; z++) { var o = z * G.nx; for (x = x0; x <= x1; x++) blk[o + x] = 1; }
    }
  }
  function isBlocked(x, z) { if (!G.ok) return false; var i = cellAt(x, z); return i < 0 || G.blk[i] === 1; }
  function nearestFree(x, z, maxR) {
    var i = cellAt(x, z); if (i >= 0 && !G.blk[i]) return i;
    var cx = Math.floor((x - G.minX) / G.cell), cz = Math.floor((z - G.minZ) / G.cell), R = Math.ceil((maxR || 1.6) / G.cell), best = -1, bd = 1e9;
    for (var r = 1; r <= R && best < 0; r++) for (var dz = -r; dz <= r; dz++) for (var dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue; var ax = cx + dx, az = cz + dz; if (ax < 0 || az < 0 || ax >= G.nx || az >= G.nz) continue;
      var j = az * G.nx + ax; if (G.blk[j]) continue; var d = dx * dx + dz * dz; if (d < bd) { bd = d; best = j; }
    }
    return best;
  }
  // bredden-först från (x,z): G.dist = antal steg, -1 = onåbar
  function flood(x, z) {
    var dist = G.dist, q = G.q, blk = G.blk, nx = G.nx, nz = G.nz; dist.fill(-1); G.max = 0;
    var s = nearestFree(x, z, 2.5); if (s < 0) return -1;
    var h = 0, t = 0; q[t++] = s; dist[s] = 0;
    while (h < t) {
      var i = q[h++], cx = i % nx, cz = (i / nx) | 0, d = dist[i] + 1;
      for (var k = 0; k < 8; k++) {
        var dx = k === 0 || k === 4 || k === 5 ? 1 : (k === 1 || k === 6 || k === 7 ? -1 : 0), dz = k === 2 || k === 4 || k === 6 ? 1 : (k === 3 || k === 5 || k === 7 ? -1 : 0);
        var ax = cx + dx, az = cz + dz; if (ax < 0 || az < 0 || ax >= nx || az >= nz) continue;
        var j = az * nx + ax; if (blk[j] || dist[j] >= 0) continue;
        if (dx && dz && (blk[cz * nx + ax] || blk[az * nx + cx])) continue;      // skär inte hörn
        dist[j] = d; q[t++] = j;
      }
    }
    G.max = dist[q[t - 1]]; G.count = t;
    return s;
  }
  function los(ax, az, bx, bz) {
    var d = hyp(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / 0.09));
    for (var i = 0; i <= n; i++) { var k = i / n; if (isBlocked(ax + (bx - ax) * k, az + (bz - az) * k)) return false; }
    return true;
  }
  function findPath(sx, sz, tx, tz) {
    if (!G.ok) return [[tx, tz]];
    gridRaster();
    var tc = flood(tx, tz); if (tc < 0) return null;
    var s = nearestFree(sx, sz, 2.5); if (s < 0 || G.dist[s] < 0) return null;
    var cells = [s], i = s, nx = G.nx, guard = 0;
    while (G.dist[i] > 0 && guard++ < 20000) {
      var cx = i % nx, cz = (i / nx) | 0, best = -1, bd = G.dist[i];
      for (var dz = -1; dz <= 1; dz++) for (var dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue; var ax = cx + dx, az = cz + dz; if (ax < 0 || az < 0 || ax >= nx || az >= G.nz) continue;
        var j = az * nx + ax, dj = G.dist[j]; if (dj < 0 || dj >= bd) continue;
        if (dx && dz && (G.blk[cz * nx + ax] || G.blk[az * nx + cx])) continue;
        if (dj < bd || (best >= 0 && !(dx && dz))) { bd = dj; best = j; }
      }
      if (best < 0) return null; i = best; cells.push(i);
    }
    // dra snöret rakt
    var pts = [], a = 0, px = cellX(cells[0]), pz = cellZ(cells[0]);
    while (a < cells.length - 1) {
      var b = cells.length - 1;
      while (b > a + 1 && !los(px, pz, cellX(cells[b]), cellZ(cells[b]))) b = a + Math.max(1, ((b - a) / 2) | 0);
      // b är nu en synlig (eller nästa) ruta; pröva att gå lite längre igen
      while (b < cells.length - 1 && los(px, pz, cellX(cells[b + 1]), cellZ(cells[b + 1]))) b++;
      px = cellX(cells[b]); pz = cellZ(cells[b]); pts.push([px, pz]); a = b;
    }
    if (!pts.length) pts.push([cellX(tc), cellZ(tc)]);
    var ti = cellAt(tx, tz); if (ti >= 0 && !G.blk[ti]) { var L = pts[pts.length - 1]; if (hyp(L[0] - tx, L[1] - tz) < G.cell * 1.6) { L[0] = tx; L[1] = tz; } }
    return pts;
  }
  function farFromSpawns(x, z, r) { for (var i = 0; i < spawnPts.length; i++) if (hyp(spawnPts[i].x - x, spawnPts[i].z - z) < r) return false; return true; }
  // ledig, nåbar ruta i ringen [rmin, rmax] kring (px,pz) med kortast gångväg i det aktuella flood-fältet
  function standNear(px, pz, rmin, rmax, avoid, avoidR, filt) {
    if (!G.ok) return null;
    var R = Math.ceil(rmax / G.cell), cx = Math.floor((px - G.minX) / G.cell), cz = Math.floor((pz - G.minZ) / G.cell), best = -1, bs = 1e9;
    for (var dz = -R; dz <= R; dz++) for (var dx = -R; dx <= R; dx++) {
      var ax = cx + dx, az = cz + dz; if (ax < 0 || az < 0 || ax >= G.nx || az >= G.nz) continue;
      var j = az * G.nx + ax, d = G.dist[j]; if (d < 0) continue;
      var x = cellX(j), z = cellZ(j), r = hyp(x - px, z - pz); if (r < rmin || r > rmax) continue;
      if (!farFromSpawns(x, z, 1.3)) continue;
      if (filt && !filt(x, z)) continue;
      var ok = true; if (avoid) for (var a = 0; a < avoid.length; a++) if (avoid[a] && hyp(avoid[a].x - x, avoid[a].z - z) < (avoidR || 1)) { ok = false; break; }
      if (!ok) continue;
      // lite marginal till väggar: räkna spärrade grannar
      var wall = 0; for (var k = 0; k < 4; k++) { var bx = ax + (k === 0 ? 2 : k === 1 ? -2 : 0), bz = az + (k === 2 ? 2 : k === 3 ? -2 : 0); if (bx < 0 || bz < 0 || bx >= G.nx || bz >= G.nz || G.blk[bz * G.nx + bx]) wall++; }
      var sc = d + wall * 3 + Math.abs(r - (rmin + rmax) * 0.5) * 2; if (sc < bs) { bs = sc; best = j; }
    }
    return best < 0 ? null : { x: cellX(best), y: G.y, z: cellZ(best) };
  }
  function atFraction(f, avoid) {       // nåbar ruta vid andelen f av längsta gångavståndet (reservlägen)
    var want = Math.max(6, Math.round(G.max * f)), best = -1, bs = 1e9;
    for (var j = 0; j < G.dist.length; j += 3) { var d = G.dist[j]; if (d < 0) continue; var x = cellX(j), z = cellZ(j); if (!farFromSpawns(x, z, 1.6)) continue;
      var ok = true; for (var a = 0; a < avoid.length; a++) if (avoid[a] && hyp(avoid[a].x - x, avoid[a].z - z) < 1.6) { ok = false; break; } if (!ok) continue;
      var sc = Math.abs(d - want); if (sc < bs) { bs = sc; best = j; } }
    return best < 0 ? null : { x: cellX(best), y: G.y, z: cellZ(best) };
  }
  function groundY(x, z, y) {
    var p = built && built.place; if (!p || typeof p.groundAt !== 'function') return y;
    try { var g = p.groundAt(x, z, y + 0.5); return (g != null && isFinite(g) && Math.abs(g - y) < 1.2) ? g : y; } catch (e) { return y; }
  }

  // ------------------------------------------------------------------ lägen
  var POINTS = {}, STAND = {}, PATROL = [];
  function pointOf(place, id) {
    var sp = HR.ship && HR.ship.points && HR.ship.points[id]; if (sp) return xyz(sp);
    var list = place.interact || []; for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id && list[i].position) return xyz(list[i].position);
    return null;
  }
  function yawTo(fx, fz, tx, tz) { return Math.atan2(-(tx - fx), -(tz - fz)); }
  function resolveSpots(place) {
    gridSetup(place); gridRaster();
    var sp = spawnPts[0], cs = (HR.ship && HR.ship.crewSpots) || {}, used = [], out = {}, st = steps(), i;
    flood(sp.x, sp.z);
    POINTS = {}; STAND = {}; PATROL = [];
    var ids = ['seat', 'radio-console', 'corridor-door', 'holotable', 'workbench', 'bunk', 'airlock-inner'];
    for (i = 0; i < st.length; i++) if (st[i].interactId && ids.indexOf(st[i].interactId) < 0) ids.push(st[i].interactId);
    for (i = 0; i < ids.length; i++) POINTS[ids[i]] = pointOf(place, ids[i]);
    if (!POINTS.seat) POINTS.seat = xyz(place.spawns && place.spawns.seat) || sp;
    function crewSpot(id, pointId, frac, rmin, rmax) {
      var c = xyz(cs[id]), p = POINTS[pointId], s = null;
      if (c) { s = { x: c.x, y: c.y, z: c.z, yaw: c.yaw != null ? c.yaw : (p ? yawTo(c.x, c.z, p.x, p.z) : 0), given: true }; }
      else {
        if (p) s = standNear(p.x, p.z, rmin, rmax, used, 1.1);
        if (!s) s = atFraction(frac, used);
        if (!s) s = { x: sp.x + 2 + used.length * 1.5, y: sp.y, z: sp.z + 2 };
        s.yaw = p ? yawTo(s.x, s.z, p.x, p.z) : yawTo(s.x, s.z, sp.x, sp.z);
      }
      used.push(s); out[id] = s; return s;
    }
    crewSpot('idris', 'radio-console', 0.12, 0.75, 1.5);
    crewSpot('ada', 'holotable', 0.4, 0.9, 1.6);
    crewSpot('tove', 'workbench', 0.7, 0.8, 1.6);
    crewSpot('nit', 'airlock-inner', 0.95, 1.2, 2.2);
    // guidens stationer (där Nit ställer sig): intill punkten, på den sida man kommer från, inte på besättningen
    var avoid = [out.idris, out.ada, out.tove];
    for (i = 0; i < ids.length; i++) {
      var id = ids[i], p = POINTS[id], s = null;
      if (p) s = id === 'seat' ? standNear(p.x, p.z, 1.4, 2.4, avoid, 0.9) : standNear(p.x, p.z, 0.9, 1.9, avoid, 0.9);
      if (!s && p) s = standNear(p.x, p.z, 0.5, 3.2, avoid, 0.7);
      STAND[id] = s;
    }
    if (!STAND.seat) STAND.seat = standNear(sp.x, sp.z, 1.4, 3, avoid, 0.9) || atFraction(0.06, avoid);
    if (!STAND['radio-console']) STAND['radio-console'] = standNear(out.idris.x, out.idris.z, 0.9, 1.8, avoid, 0.9) || atFraction(0.15, avoid);
    if (!STAND['corridor-door']) STAND['corridor-door'] = atFraction(0.28, avoid);
    if (!STAND.holotable) STAND.holotable = standNear(out.ada.x, out.ada.z, 0.9, 1.8, avoid, 0.9) || atFraction(0.42, avoid);
    if (!STAND.workbench) STAND.workbench = standNear(out.tove.x, out.tove.z, 0.9, 1.8, avoid, 0.9) || atFraction(0.68, avoid);
    if (!STAND.bunk) STAND.bunk = atFraction(0.82, avoid);
    if (!STAND['airlock-inner']) STAND['airlock-inner'] = (place.spawns && place.spawns.airlock && standNear(xyz(place.spawns.airlock).x, xyz(place.spawns.airlock).z, 1.4, 2.6, avoid, 0.9)) || atFraction(0.95, avoid);
    for (i = 0; i < ids.length; i++) { var q = STAND[ids[i]]; if (!q) continue; var dup = false; for (var j = 0; j < PATROL.length; j++) if (hyp(PATROL[j].x - q.x, PATROL[j].z - q.z) < 1.5) dup = true; if (!dup) PATROL.push(q); }
    if (!out.nit.given && STAND['airlock-inner']) { /* Nit börjar vid slussen men patrullerar */ }
    return out;
  }
  function stationOf(st) { return (st && (STAND[st.interactId] || STAND.seat)) || null; }

  // ------------------------------------------------------------------ figurer
  function bodyFor(d) {
    var L = d.look || {}, b = { base: d.kind };
    if (L.outfitColor) b.outfitColor = L.outfitColor; if (L.accent) b.accent = L.accent; if (L.heightM) b.heightM = L.heightM;
    if (d.id === 'tove') { b.hair = 'short'; b.hairColor = '#a7a9ab'; b.outfit = 'coverall'; }
    if (d.id === 'idris') { b.hair = 'short'; b.hairColor = '#1c1a1d'; b.eyeColor = '#7fe0d0'; b.skin = '#a9805e'; b.features = ['chest-light']; b.outfit = 'labcoat'; b.limbThickness = 1; }
    if (d.id === 'nit') { b.skin = L.outfitColor || '#e8e4d8'; b.skin2 = L.accent || '#ff7a2f'; b.eyeColor = '#ffd34a'; }
    if (d.id === 'ada') { b.skin2 = L.outfitColor || '#39c6ff'; b.eyeColor = L.accent || '#b8f0ff'; }
    return b;
  }
  function makeLabel(text, color) {
    if (!(HR.fx && HR.fx.geo && HR.fx.geo.label)) return null;
    try {
      var s = HR.fx.geo.label(text, { size: 0.095, color: color || '#ffe2b0', bg: 'rgba(6,10,18,0.62)', sprite: true, weight: 600 });
      if (s && s.material) { s.material = s.material.clone(); s.material.transparent = true; s.material.depthWrite = false; s.material.fog = false; }
      if (s) s.renderOrder = 20;
      return s;
    } catch (e) { return null; }
  }
  function disposeAll() {
    if (!built) return;
    disposeProps(); GIG.s = ''; adaCol = null; ringCol = null;
    var list = built.place.interact || [];
    for (var i = list.length - 1; i >= 0; i--) if (list[i] && typeof list[i].id === 'string' && list[i].id.indexOf('crew:') === 0) list.splice(i, 1);
    IDS.forEach(function (id) { var m = M[id]; if (!m) return;
      try { if (m.label) { if (m.label.parent) m.label.parent.remove(m.label); if (m.label.material) m.label.material.dispose(); } if (m.guideLabel) { if (m.guideLabel.parent) m.guideLabel.parent.remove(m.guideLabel); if (m.guideLabel.material) m.guideLabel.material.dispose(); }
        if (m.ring && m.ring.dispose) m.ring.dispose(); if (m.char && m.char.dispose) m.char.dispose(); } catch (e) { }
      delete M[id]; });
    built = null;
  }
  function attach(place) {
    if (!place || !place.group || !HR.chars || !HR.chars.make) return;
    if (built && built.place === place && built.group === place.group) { reenter(); return; }
    disposeAll();
    built = { place: place, group: place.group };
    if (!S.met) { S.met = 1; save(); }
    var spots = resolveSpots(place), crew = talkData().crew || [];
    IDS.forEach(function (id, n) {
      var d = null; for (var i = 0; i < crew.length; i++) if (crew[i].id === id) d = crew[i];
      if (!d) d = { id: id, name: FIRST[id], kind: id === 'nit' ? 'robot-companion' : id === 'ada' ? 'ship-ai' : 'human-spacer', tree: id + '-main' };
      var ch; try { ch = HR.chars.make(bodyFor(d), { seed: 11 + n * 7, name: d.name, vary: false, lod: 'auto' }); } catch (e) { if (HR.fail) HR.fail('crew.make:' + id, e); return; }
      if (!ch || !ch.group) return;
      var s = spots[id], m = M[id] = { id: id, data: d, char: ch, home: s, mode: 'home', t: 8 + rnd() * 20, nav: null, hold: false, cur: '', work: id === 'tove' || id === 'idris' ? 'work' : null };
      ch.group.position.set(s.x, s.given ? s.y : groundY(s.x, s.z, s.y), s.z); ch.group.rotation.y = s.yaw || 0;
      place.group.add(ch.group);
      try { ch.lookAtPlayer(true); } catch (e2) { }
      if (id !== 'ada' && HR.chars.walker) {
        m.walker = HR.chars.walker(ch, { speed: id === 'nit' ? 1.25 : 1.05, blocked: isBlocked, avoidPlayer: true, groundAt: function (x, z) { return groundY(x, z, ch.group.position.y); } });
        faceYaw(m, s.yaw || 0);
      }
      m.label = makeLabel(FIRST[id], id === 'ada' ? '#bfeaff' : id === 'nit' ? '#ffd0a0' : '#ffe2b0'); if (m.label) place.group.add(m.label);
      if (id === 'nit') { m.guideLabel = makeLabel('Nit  ›  följ mig', '#ffb347'); if (m.guideLabel) { m.guideLabel.visible = false; place.group.add(m.guideLabel); } }
      if (id === 'ada' && HR.fx && HR.fx.holoRing) { try { m.ring = HR.fx.holoRing(0.42, { color: 0x58d7ff, width: 0.05 }); m.ring.object.position.y = 0.03; ch.group.add(m.ring.object); } catch (e3) { m.ring = null; } }
      m.ipos = new THREE.Vector3(s.x, s.y + 1.4, s.z);
      m.item = { id: 'crew:' + id, position: m.ipos, radius: 2.7, label: 'Prata med ' + FIRST[id], onUse: function () { talk(id); }, enabled: function () { return ch.group.visible && !dlgOpen(); } };
      place.interact = place.interact || []; place.interact.push(m.item);
      if (m.work) setSt(m, m.work);
      m.gz = 0; m.gigK = 0; hookRig(m);
    });
    reenter();
  }
  function setSt(m, s) { if (m.cur === s) return; m.cur = s; try { m.char.setState(s); } catch (e) { } }
  function faceYaw(m, yaw) { var g = m.char.group.position; if (m.walker && m.walker.faceTo) m.walker.faceTo(g.x - Math.sin(yaw) * 2, g.z - Math.cos(yaw) * 2); else m.char.group.rotation.y = yaw; }
  function facePlayer(m) { var w = HR.walk; if (!w || !w.pos) return; var g = m.char.group.position; if (hyp(w.pos.x - g.x, w.pos.z - g.z) < 0.2) return; if (m.walker && m.walker.faceTo) m.walker.faceTo(w.pos.x, w.pos.z); else m.char.group.rotation.y = yawTo(g.x, g.z, w.pos.x, w.pos.z); }
  function distP(m) { var w = HR.walk, g = m.char.group.position; return hyp(w.pos.x - g.x, w.pos.z - g.z); }
  function teleport(m, x, z) { var g = m.char.group.position; g.set(x, groundY(x, z, g.y), z); if (m.walker) m.walker.stop(); m.nav = null; }
  function reenter() {
    // ny vistelse i skeppet: nollställ rörelser, låt colliders/dörrar räknas om
    gridRaster();
    IDS.forEach(function (id) { var m = M[id]; if (!m) return; m.nav = null; m.hold = false; if (m.walker) m.walker.stop();
      if (id === 'ada') { adaHome(m); }
      else if (id !== 'nit') { var g = m.char.group.position; g.set(m.home.x, m.home.given ? m.home.y : groundY(m.home.x, m.home.z, m.home.y), m.home.z); faceYaw(m, m.home.yaw || 0); m.mode = 'home'; m.t = 10 + rnd() * 25; m.cur = ''; setSt(m, m.work || 'idle'); } });
    phase = T.ex ? 'do' : 'go'; waitT = 0; nagT = 6;
    if (T.s === 'active' && T.ex) afterExplained(true);
    // stå aldrig på spelaren
    var w = HR.walk; if (w && w.pos) IDS.forEach(function (id) { var m = M[id]; if (!m || !m.walker) return; if (distP(m) < 1.1) { flood(w.pos.x, w.pos.z); var s = standNear(w.pos.x, w.pos.z, 1.5, 3, null, 0); if (s) teleport(m, s.x, s.z); } });
  }

  // ------------------------------------------------------------------ gå längs väg
  function navTo(m, x, z, cb, opt) {
    opt = opt || {}; if (!m.walker) return false;
    var g = m.char.group.position, p = findPath(g.x, g.z, x, z);
    if (!p) { m.nav = null; if (opt.tp) { teleport(m, x, z); if (cb) cb(true); return true; } if (cb) cb(false); return false; }
    var len = 0, px = g.x, pz = g.z; for (var i = 0; i < p.length; i++) { len += hyp(p[i][0] - px, p[i][1] - pz); px = p[i][0]; pz = p[i][1]; }
    var n = m.nav = { path: p, i: 0, cb: cb || null, tp: !!opt.tp, fail: 0, paused: false, left: len / Math.max(0.5, opt.speed || 1.2) * 2.2 + 8, x: x, z: z, opt: opt };
    n.arr = function (ok) {
      if (m.nav !== n) return;
      if (ok === false) { n.fail++; if (n.fail > 2) return navEnd(m, n, false); var q = findPath(g.x, g.z, x, z); if (!q) return navEnd(m, n, false); n.path = q; n.i = 0; m.walker.goTo(q[0][0], q[0][1], n.arr); return; }
      if (n.i >= n.path.length - 1) return navEnd(m, n, true);
      n.i++; m.walker.goTo(n.path[n.i][0], n.path[n.i][1], n.arr);
    };
    m.walker.goTo(p[0][0], p[0][1], n.arr);
    return true;
  }
  function navEnd(m, n, ok) {
    m.nav = null; if (!ok && n.tp) { teleport(m, n.x, n.z); ok = true; }
    if (n.cb) { try { n.cb(ok); } catch (e) { if (HR.fail) HR.fail('crew.nav', e); } }
  }
  function navTick(m, dt) {
    var n = m.nav; if (!n || n.paused) return;
    n.left -= dt; if (n.left <= 0) { if (m.walker) m.walker.stop(); return navEnd(m, n, false); }
    if (n.i < n.path.length - 1) { var g = m.char.group.position, w = n.path[n.i]; if (hyp(w[0] - g.x, w[1] - g.z) < 0.45) { n.i++; m.walker.goTo(n.path[n.i][0], n.path[n.i][1], n.arr); } }
  }
  function navPause(m, on) { var n = m.nav; if (!n || n.paused === on) return; n.paused = on; if (on) m.walker.stop(); else m.walker.goTo(n.path[n.i][0], n.path[n.i][1], n.arr); }

  // ------------------------------------------------------------------ vardagsrutiner
  function crewIdle(m, dt) {
    var dp = distP(m);
    if (m.mode === 'home') {
      setSt(m, dp < 2.7 ? 'idle' : (m.work || 'idle'));
      m.t -= dt;
      if (m.t <= 0) {
        m.t = 6;
        if (dp > 4 && !dlgOpen()) {
          for (var k = 0; k < 6; k++) { var a = rnd() * 6.283, r = 1.1 + rnd() * 1.7, x = m.home.x + Math.cos(a) * r, z = m.home.z + Math.sin(a) * r;
            if (isBlocked(x, z) || !los(m.home.x, m.home.z, x, z) || !farFromSpawns(x, z, 1.3)) continue;
            m.mode = 'out'; setSt(m, 'idle'); m.walker.goTo(x, z, function () { m.mode = 'pause'; m.t = 3 + rnd() * 5; }); m.left = 12; break; }
        }
      }
    } else if (m.mode === 'out') { m.left -= dt; if (m.left <= 0) { m.walker.stop(); m.mode = 'pause'; m.t = 1; } }
    else if (m.mode === 'pause') {
      m.t -= dt; if (m.t <= 0) { m.mode = 'back'; m.left = 14; m.walker.goTo(m.home.x, m.home.z, function () { m.mode = 'home'; faceYaw(m, m.home.yaw || 0); m.t = 22 + rnd() * 30; }); }
    } else if (m.mode === 'back') { m.left -= dt; if (m.left <= 0) { teleport(m, m.home.x, m.home.z); faceYaw(m, m.home.yaw || 0); m.mode = 'home'; m.t = 25; } }
  }
  var patrolI = 0;
  function nitPatrol(m, dt) {
    if (m.nav) return;
    m.t -= dt; if (m.t > 0) return;
    if (!PATROL.length) { m.t = 10; return; }
    patrolI = (patrolI + 1) % PATROL.length; var p = PATROL[patrolI];
    m.walker.setSpeed(1.25); m.t = 4;
    navTo(m, p.x, p.z, function () { m.t = 2.5 + rnd() * 5; }, { speed: 1.25 });
  }
  // ADA: hemma vid holobordet; visar sig nära spelaren när hon talar
  var adaAway = 0, adaBlink = 0;
  function adaHome(m) { var g = m.char.group; g.position.set(m.home.x, m.home.given ? m.home.y : groundY(m.home.x, m.home.z, m.home.y), m.home.z); g.rotation.y = m.home.yaw || 0; adaAway = 0; adaBlink = 0.35; }
  function adaAppear(sec) {
    var m = M.ada, w = HR.walk; if (!m || !inShip() || dlgOpen()) return;
    if (hyp(w.pos.x - m.home.x, w.pos.z - m.home.z) < 5.5 && adaAway <= 0) return;
    if (adaAway > 0) { adaAway = Math.max(adaAway, sec); return; }
    gridRaster();
    var offs = [0, 0.45, -0.45, 0.9, -0.9];
    for (var d = 2.0; d >= 1.3; d -= 0.35) for (var i = 0; i < offs.length; i++) {
      var a = w.yaw + offs[i], x = w.pos.x - Math.sin(a) * d, z = w.pos.z - Math.cos(a) * d;
      if (isBlocked(x, z) || !los(w.pos.x, w.pos.z, x, z)) continue;
      m.char.group.position.set(x, groundY(x, z, w.pos.y), z); m.char.group.rotation.y = yawTo(x, z, w.pos.x, w.pos.z);
      adaAway = sec; adaBlink = 0.35; try { m.char.say(Math.min(sec, 5)); } catch (e) { } return;
    }
  }

  // ------------------------------------------------------------------ samtal
  var menuTree = null, offerTree = null;
  function registerTrees() {
    if (!HR.dialog || !HR.dialog.register) return;
    menuTree = HR.dialog.register({ id: 'crew-tour-menu', title: 'Rundturen', speakerKind: 'robot-companion', speakerName: 'Nit', start: 'a', nodes: {
      a: { text: 'Rundturen pågår, kapten! Vad behöver du?', mood: 'happy', options: [
        { text: 'Vad ska jag göra nu?', next: 'hint' },
        { text: 'Hoppa över det här stoppet.', effects: [function () { pendingNext = true; }], next: null },
        { text: 'Vi pausar rundturen.', next: 'quit' },
        { text: 'Jag har andra frågor.', effects: [function () { pendingMain = true; }], next: null },
        { text: 'Vi fortsätter.', next: null } ] },
      hint: { text: '…', next: 'a' },
      quit: { text: 'Åh. Okej. Jag sparar var vi var. Punkt ett: det är inte ditt fel. Punkt två: säg till mig när du vill fortsätta.', mood: 'sad', options: [
        { text: 'Vi fortsätter ändå.', next: null },
        { text: 'Pausa.', effects: [function () { pendingPause = true; }], next: null } ] } } });
    offerTree = HR.dialog.register({ id: 'crew-tour-offer', title: 'Internradion', speakerKind: 'human-spacer', speakerName: 'Tove Bergfalk', faction: 'besattningen', start: 'a', nodes: {
      a: { text: 'Kapten på benen. Det var på tiden. Tove här, från verkstaden. Nit har övat på en rundtur genom skeppet i en vecka. Sex stopp, sedan har Idris något åt dig.', next: 'b' },
      b: { text: 'Säg ja. Annars är det jag som får höra om det.', options: [
        { text: 'Visa mig runt.', effects: [function () { pendingStart = 1; }], next: 'c' },
        { text: 'Senare.', next: 'later' },
        { text: 'Jag hittar själv.', effects: [function () { pendingSkip = true; }], next: 'skip' } ] },
      c: { speaker: 'Nit', text: 'Ja! Punkt ett: stå kvar. Jag kommer till dig. Jag kommer fort!', mood: 'happy', next: null },
      later: { text: 'Gör som du vill. Prata med Nit när du har tid. Han väntar. Det är han bra på.', next: null },
      skip: { text: 'Bra. Stolen flyger, bänken bygger, slussen är ingen leksak. Resten lär du dig. Nit finns kvar om du ångrar dig.', next: null } } });
  }
  var pendingNext = false, pendingPause = false, pendingSkip = false;
  function talk(id) {
    var m = M[id]; if (!m || !HR.dialog || !HR.dialog.open || dlgOpen()) return false;
    var tree = m.data.tree || (id + '-main');
    if (id === 'nit' && T.s === 'active' && menuTree) {
      var st = curStep();
      if (phase === 'wait' && st && !T.ex) return openStep(st);
      menuTree.nodes.hint.text = st ? 'Stopp ' + (T.i + 1) + ' av ' + tourLen() + ': ' + st.title + '. ' + st.hint : 'Följ mig bara.';
      tree = menuTree.id;
    }
    if (m.walker) { m.walker.stop(); if (m.nav) m.nav = null; } facePlayer(m);
    if (id === 'ada') { adaAway = 0; }
    var ok = false;
    try { ok = HR.dialog.open(tree, { npc: m.char, name: m.data.name, onEnd: function () { lastClose = now; } }); } catch (e) { if (HR.fail) HR.fail('crew.talk', e); }
    return ok;
  }

  // ------------------------------------------------------------------ rundturen
  function tourEmit(state) { var st = curStep(); emit('crew:tour', { state: state, index: T.i, step: st ? st.id : null }); }
  function tourStart(restart) {
    var n = tourLen(); if (!n) return false;
    if (T.s === 'active') return true;
    if (T.s === 'done' && !restart) return false;
    if (restart || T.s === 'done' || T.i >= n) { T.i = 0; T.ex = false; T.u = false; }
    T.s = 'active'; phase = T.ex ? 'do' : 'go'; waitT = 0; nagT = 5; save();
    try { if (HR.quests && !HR.quests.state('ship-tour')) HR.quests.start('ship-tour', { title: 'Rundtur på Lyssnaren', text: 'Följ Nit genom skeppets åtta stopp. Han kör före och väntar på dig.' }); } catch (e) { }
    if (HR.ui && HR.ui.toast) HR.ui.toast(T.i > 0 ? 'Rundturen fortsätter: stopp ' + (T.i + 1) + ' av ' + n + '.' : 'Rundtur: följ Nit. Han kör före och väntar på dig.', 'info');
    tourEmit('start'); cardDirty = true;
    return true;
  }
  function tourPause() { if (T.s !== 'active') return; T.s = 'paused'; save(); tourEmit('pause'); cardDirty = true; stopGuide(); if (HR.ui && HR.ui.toast) HR.ui.toast('Rundturen är pausad. Prata med Nit för att fortsätta.', 'info'); }
  function tourSkip() { if (T.s === 'done') return; T.s = 'skipped'; save(); tourEmit('skip'); cardDirty = true; stopGuide(); }
  function stopGuide() { var m = M.nit; if (m && m.walker) { m.walker.stop(); m.nav = null; m.walker.setSpeed(1.25); m.t = 2; } }
  function hasInteract(id) {
    var p = built && built.place, list = (p && p.interact) || [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return true;
    return false;
  }
  function needsUse(st) { var n = tourLen(); return T.i > 0 && T.i < n - 1 && !!st.interactId && inShip() && hasInteract(st.interactId); }
  var selfEmit = false;
  function emitTourStep(st, skipped) { selfEmit = true; emit('tour', skipped ? { step: st.id, skipped: true } : { step: st.id }); selfEmit = false; onExplained(st.id); }
  function onExplained(stepId) {
    var st = curStep(); if (T.s !== 'active' || !st || st.id !== stepId || T.ex) return;
    T.ex = true; save(); afterExplained(false);
  }
  function afterExplained(resume) {
    var st = curStep(); if (!st) return;
    if (!T.u && needsUse(st)) { phase = 'do'; nagT = 25; cardDirty = true; return; }
    if (resume && T.i > 0 && T.i < tourLen() - 1 && !T.u && !inShip()) { phase = 'do'; return; }
    tourAdvance();
  }
  function tourAdvance() {
    var n = tourLen(); T.i++; T.ex = false; T.u = false; save(); cardDirty = true;
    if (T.i >= n) return tourFinish();
    phase = 'go'; waitT = 0; nagT = 9; tourEmit('step');
    var m = M.nit; if (m && inShip() && !dlgOpen()) say(m, 'Följ mig, kapten!', 2200);
  }
  function tourFinish() {
    T.s = 'done'; T.i = tourLen(); save(); stopGuide();
    try { if (HR.flags) HR.flags.set('tour-done', true); } catch (e) { }
    try { if (HR.quests) HR.quests.done('ship-tour'); } catch (e2) { }
    selfEmit = true; emit('tour', { step: 'done', done: true }); selfEmit = false;
    emit('crew:tour', { state: 'done', index: T.i, step: null });
    if (HR.ui && HR.ui.toast) HR.ui.toast('Rundturen är klar!', 'ok');
    cardDirty = true;
    if (!S.gift) { fin.s = 'nit'; fin.t = 0.8; }
  }
  // ------------------------------------------------------------------ avslutning: Nit firar, Idris kommer med en gåva
  var fin = { s: '', t: 0 }, giftTree = null;
  function giveGift() {
    if (S.gift) return; S.gift = 1; save();
    var drones = 0; try { drones = (HR.units && HR.units.byCategory) ? (HR.units.byCategory('drone') || []).length : 0; } catch (e) { }
    var ok = false;
    try { if (!drones && HR.build && HR.build.give) ok = !!HR.build.give('spanardronare'); } catch (e2) { ok = false; }
    if (!ok) { try { if (HR.inv && HR.inv.add) HR.inv.add('credits', 150, { force: true }); } catch (e3) { } if (HR.ui && HR.ui.toast) HR.ui.toast('Gåva från Idris: 150 krediter', 'ok'); }
    else if (HR.ui && HR.ui.toast) HR.ui.toast('Gåva från Idris: en spanardrönare – den flyger med dig nu', 'ok');
    emit('crew:gift', { from: 'idris', drone: ok });
  }
  function registerGift() {
    if (!HR.dialog || !HR.dialog.register) return;
    giftTree = HR.dialog.register({ id: 'crew-gift', title: 'En gåva', speakerKind: 'cyborg', speakerName: 'Idris Sandvall', faction: 'besattningen', start: 'a', nodes: {
      a: { text: 'Kapten! Medan Nit visade dig runt trimmade jag en spanardrönare åt dig. Den hör saker som jag missar.', mood: 'happy', options: [
        { text: 'Tack, Idris!', effects: [function () { giveGift(); }], next: 'b' } ] },
      b: { text: 'Den flyger med oss vart vi än åker och spanar när du ber den. Sätt dig i pilotstolen när du vill – ADA har mer att visa dig.', next: null } } });
  }
  function finTick(dt) {
    if (!fin.s) return;
    if (!inShip()) return;                                   // väntar tills spelaren är ombord igen
    fin.t -= dt; if (fin.t > 0 || dlgOpen()) return;
    var w = HR.walk, mi = M.idris, mn = M.nit;
    if (fin.s === 'nit') {
      if (mn) { facePlayer(mn); try { mn.char.setMood('happy'); } catch (e) { } say(mn, 'Rundturen är klar! Sex stopp, noll olyckor.', 2600); }
      fin.s = 'walk'; fin.t = 2.4; return;
    }
    if (fin.s === 'walk') {
      if (!mi || !mi.walker) { fin.s = 'talk'; return; }
      gridRaster(); flood(w.pos.x, w.pos.z);
      var sp = standNear(w.pos.x, w.pos.z, 1.2, 2.2, null, 0);
      fin.s = 'walking'; fin.t = 0; fin.left = 12;
      if (sp) { mi.mode = 'gift'; setSt(mi, 'idle'); mi.walker.setSpeed(1.6); navTo(mi, sp.x, sp.z, function () { fin.s = 'talk'; }, { tp: true, speed: 1.6 }); }
      else fin.s = 'talk';
      say(mi, 'Kapten! Vänta lite!', 2200);
      return;
    }
    if (fin.s === 'walking') {
      fin.left -= Math.max(dt, 0.016); if (mi) facePlayer(mi);
      if (fin.left <= 0 || (mi && distP(mi) < 2.0)) { if (mi && mi.walker) { mi.walker.stop(); mi.nav = null; } fin.s = 'talk'; }
      return;
    }
    if (fin.s === 'talk') {
      fin.s = '';
      if (mi) { if (mi.walker) { mi.walker.stop(); mi.nav = null; } facePlayer(mi); mi.mode = 'pause'; mi.t = 6; }
      var ok = false;
      try { ok = HR.dialog && HR.dialog.open && HR.dialog.open('crew-gift', { npc: mi ? mi.char : null, name: mi ? mi.data.name : 'Idris', onEnd: function () { lastClose = now; giveGift(); } }); } catch (e2) { ok = false; }
      if (!ok) giveGift();
    }
  }
  function tourNext() {         // hoppa över aktuellt stopp
    var st = curStep(); if (T.s !== 'active' || !st) return;
    if (!T.ex) { selfEmit = true; emit('tour', { step: st.id, skipped: true }); selfEmit = false; }
    tourAdvance();
  }
  function openStep(st) {
    var m = M.nit, ok = false;
    stopReact(st);
    if (m) { if (m.walker) m.walker.stop(); m.nav = null; facePlayer(m); }
    phase = 'talk';
    try {
      ok = HR.dialog && HR.dialog.open && HR.dialog.open(st.tree, { npc: m ? m.char : null, onEnd: function (info) {
        lastClose = now;
        if (T.s === 'active' && curStep() === st && !T.ex && info && (info.reason === 'closed' || info.reason === 'end')) emitTourStep(st, true);
      } });
    } catch (e) { ok = false; }
    if (!ok) { if (HR.ui && HR.ui.toast) HR.ui.toast(st.title + ': ' + st.hint, 'info'); emitTourStep(st, true); }
    return !!ok;
  }
  function say(m, text, ms) {
    if (!m || !text) return;
    try { m.char.headPos(v1); v1.y += 0.32; if (HR.dialog && HR.dialog.floatText) HR.dialog.floatText(v1, text, { ms: ms || 0, local: true }); m.char.say(Math.min(4, 1.2 + text.length * 0.05)); } catch (e) { }
  }
  function tourTick(dt) {
    if (pendingStart && !dlgOpen()) { pendingStart = 0; tourStart(T.s === 'done'); }
    if (pendingSkip && !dlgOpen()) { pendingSkip = false; tourSkip(); if (HR.ui && HR.ui.toast) HR.ui.toast('Du kan be Nit om rundturen när du vill.', 'info'); }
    if (pendingPause && !dlgOpen()) { pendingPause = false; tourPause(); }
    if (pendingNext && !dlgOpen()) { pendingNext = false; tourNext(); }
    if (pendingMain && !dlgOpen()) { pendingMain = false; var mm = M.nit; if (mm && HR.dialog) { try { HR.dialog.open(mm.data.tree || 'nit-main', { npc: mm.char, name: mm.data.name, onEnd: function () { lastClose = now; } }); } catch (e) { } } }
    if (T.s !== 'active' || !inShip()) return;
    var st = curStep(); if (!st) { tourFinish(); return; }
    if (dlgOpen()) return;
    var m = M.nit, sp = stationOf(st), w = HR.walk, S0 = HR.state;
    if (phase === 'talk') { phase = T.ex ? 'do' : 'wait'; waitT = -1.5; }
    if (phase === 'go') {
      if (!m || !m.walker || !sp) { phase = 'wait'; waitT = 0; return; }
      var g = m.char.group.position, d = hyp(g.x - sp.x, g.z - sp.z);
      if (!m.nav) {
        if (d < 0.6) { phase = 'wait'; waitT = 0; nagT = 10; facePlayer(m); m.walker.setSpeed(1.25); return; }
        if (d > 11 && (T.i === 0 || distP(m) > 14)) {      // långt bort: dyk upp i närheten i stället för att låta spelaren vänta
          gridRaster(); flood(sp.x, sp.z); var near = standNear(sp.x, sp.z, 3.5, 6.5, [w.pos], 3); if (near) teleport(m, near.x, near.z);
        }
        m.walker.setSpeed(3.1); navTo(m, sp.x, sp.z, null, { tp: true, speed: 3.1 });
      } else {
        var dp = distP(m), pd = hyp(w.pos.x - sp.x, w.pos.z - sp.z);
        if (!m.nav.paused && dp > 8 && d < pd) { navPause(m, true); facePlayer(m); nagT = 0; }
        else if (m.nav.paused && (dp < 4.5 || d >= pd)) navPause(m, false);
        if (m.nav && m.nav.paused) { facePlayer(m); nagT -= dt; if (nagT <= 0) { nagT = 12; say(m, 'Hitåt, kapten!', 2400); } }
      }
    } else if (phase === 'wait') {
      waitT += dt;
      var rx = m ? m.char.group.position.x : (sp ? sp.x : w.pos.x), rz = m ? m.char.group.position.z : (sp ? sp.z : w.pos.z), pdist = hyp(w.pos.x - rx, w.pos.z - rz);
      if (m && sp && !m.nav && hyp(rx - sp.x, rz - sp.z) > 1.2) { phase = 'go'; return; }
      if (m) facePlayer(m);
      if (pdist < 3.3 && waitT > 0.5 && S0.control !== false && !S0.modal && now - lastClose > 0.7) { openStep(st); return; }
      nagT -= dt; if (nagT <= 0 && pdist > 3.3) { nagT = 14; say(m, 'Hitåt, kapten! Stopp ' + (T.i + 1) + '.', 2600); }
    } else if (phase === 'do') {
      if (!needsUse(st) || T.u) { tourAdvance(); return; }
      if (m) { if (!m.nav && sp && hyp(m.char.group.position.x - sp.x, m.char.group.position.z - sp.z) > 1.5) navTo(m, sp.x, sp.z, null, { tp: true, speed: 2 }); else if (!m.nav) facePlayer(m); }
      nagT -= dt; if (nagT <= 0) { nagT = 32; if (m && distP(m) < 9) say(m, 'Din tur, kapten: ' + st.title.toLowerCase() + '.', 3200); }
    }
  }
  function onInteract(e) {
    var id = e && ((e.item && e.item.id) || e.id); if (!id || T.s !== 'active') return;
    var st = curStep(); if (!st || st.interactId !== id) return;
    if (T.i === 0 || T.i >= tourLen() - 1) return;
    T.u = true; save();
    if (T.ex) tourAdvance();
  }

  // ------------------------------------------------------------------ målkort (i #side)
  var card = null, cardT = null, cardN = null, cardMore = null, cardHint = null, cardDirty = true, cardAcc = 0, cardKey = '';
  function buildCard() {
    if (card || !HR.ui || !HR.ui.side || !HR.ui.el) return;
    var el = HR.ui.el, css = document.createElement('style');
    css.textContent = [
      '.crew-obj{display:block;width:auto;max-width:320px;min-width:170px;text-align:left;font:500 12.5px/1.35 var(--f-body);color:var(--text);background:var(--glass);',
      ' border:1px solid var(--line);border-left:3px solid var(--cold,#6fd0ff);border-radius:10px;padding:0 10px;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);}',
      '.crew-obj.hide{display:none;}',
      '.crew-obj-line{display:flex;align-items:center;gap:7px;height:40px;min-width:0;width:100%;background:none;border:0;padding:0;color:inherit;font:inherit;cursor:pointer;text-align:left;}',
      '.crew-obj-k{flex:none;font:700 9.5px/1 var(--f-display);letter-spacing:.14em;color:var(--cold,#6fd0ff);}',
      '.crew-obj-t{flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600;}',
      '.crew-obj-n{flex:none;font:500 10px/1 var(--f-mono);color:var(--dim);}',
      '.crew-obj-more{display:none;padding:0 0 10px;color:#cdd2dc;font-size:12.5px;white-space:normal;}',
      '.crew-obj.open .crew-obj-more{display:block;}.crew-obj.open .crew-obj-t{white-space:normal;}',
      '.crew-obj.open .crew-obj-line{height:auto;min-height:40px;padding:6px 0;}',
      '.crew-obj-btns{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;}',
      '.crew-obj-btns .btn{min-height:40px;padding:6px 12px;font-size:12px;}',
      '@media (max-width:560px){.crew-obj{max-width:230px;}}',
      '@media (max-height:480px){.crew-obj{max-width:230px;}}'
    ].join('\n');
    document.head.appendChild(css);
    cardT = el('span', { class: 'crew-obj-t' }); cardN = el('span', { class: 'crew-obj-n' }); cardHint = el('div', { class: 'crew-obj-h' });
    var head = el('button', { class: 'crew-obj-line', type: 'button', 'aria-expanded': 'false' }, [el('span', { class: 'crew-obj-k', text: 'RUNDTUR' }), cardT, cardN]);
    var bNext = el('button', { class: 'btn', type: 'button', text: 'Hoppa över stoppet' }), bPause = el('button', { class: 'btn', type: 'button', text: 'Pausa' });
    cardMore = el('div', { class: 'crew-obj-more' }, [cardHint, el('div', { class: 'crew-obj-btns' }, [bNext, bPause])]);
    card = el('div', { class: 'crew-obj hide' }, [head, cardMore]);
    head.addEventListener('click', function () { var o = card.classList.toggle('open'); head.setAttribute('aria-expanded', o ? 'true' : 'false'); });
    bNext.addEventListener('click', function () { tourNext(); });
    bPause.addEventListener('click', function () { card.classList.remove('open'); tourPause(); });
    HR.ui.help(head, 'Visar vilket stopp på rundturen du är på. Tryck för att läsa vad du ska göra.');
    HR.ui.help(bNext, 'Hoppar över det här stoppet och låter Nit köra vidare till nästa.');
    HR.ui.help(bPause, 'Pausar rundturen. Prata med Nit för att fortsätta där du var.');
    if (HR.ui.side.firstChild) HR.ui.side.insertBefore(card, HR.ui.side.firstChild); else HR.ui.side.appendChild(card);
  }
  function cardUpdate() {
    if (!card) return;
    var st = curStep(), n = tourLen(), show = T.s === 'active' && !!st && (inShip() || (T.i === 0 && HR.state.mode === 'flight' && HR.state.started));
    var key = show ? T.i + '|' + phase + '|' + (T.ex ? 1 : 0) : 'x';
    if (key === cardKey) return; cardKey = key;
    card.classList.toggle('hide', !show); if (!show) { card.classList.remove('open'); return; }
    cardT.textContent = st.title; cardN.textContent = (T.i + 1) + '/' + n;
    cardHint.textContent = phase === 'do' || T.ex || T.i === 0 ? st.hint : 'Följ Nit till nästa stopp. Han väntar på dig där.';
  }

  // ------------------------------------------------------------------ liv ombord: hälsningar och reaktioner
  var GREET = {
    tove: ['Kapten.', 'Rör inget som lyser rött.', 'Motorn mår bra. Jag också.'],
    idris: ['Lyssna… nej, det var kylpumpen.', 'Hör du bruset? Det är vackert.', 'Kapten. Allt tyst på bandet.'],
    nit: ['Kapten! Hej igen!', 'Punkt ett: hej. Punkt två: hej.', 'Jag har räknat skruvarna. Alla finns kvar.']
  };
  var greetT = {}, greetAcc = 0;
  function greetTick(dt) {
    greetAcc += dt; if (greetAcc < 0.4) return; greetAcc = 0;
    if (dlgOpen() || fin.s || (HR.state && HR.state.modal)) return;
    for (var i = 0; i < IDS.length; i++) {
      var id = IDS[i], m = M[id]; if (!m || !GREET[id] || !m.char.group.visible) continue;
      if (id === 'nit' && T.s === 'active') continue;          // guiden pratar redan
      var d = distP(m); if (d > 3.0 || d < 0.7) continue;
      if (greetT[id] != null && now - greetT[id] < 120) continue;
      if (now - lastBark < 5) continue;
      greetT[id] = now; lastBark = now;
      if (m.walker && m.mode === 'home') { facePlayer(m); }
      try { m.char.setMood('happy'); } catch (e) { }
      var L = GREET[id]; say(m, L[(rnd() * L.length) | 0], 2400);
      return;
    }
  }
  var STOP_CREW = { cockpit: 'idris', holotable: 'ada', workshop: 'tove' };
  function stopReact(st) {
    var id = st && STOP_CREW[st.id], m = id && M[id]; if (!m) return;
    if (m.walker) { m.walker.stop(); m.nav = null; m.mode = 'home'; m.t = 20; }
    facePlayer(m); try { m.char.setMood('happy'); m.char.say(2.4); } catch (e) { }
    greetT[id] = now;
  }
  function cheer() {
    if (!inShip() || dlgOpen()) return;
    var best = null, bd = 9;
    IDS.forEach(function (k) { var m = M[k]; if (m && GREET[k]) { var d = distP(m); if (d < bd) { bd = d; best = m; } } });
    if (!best) return;
    facePlayer(best); try { best.char.setMood('happy'); } catch (e) { }
    say(best, best.id === 'nit' ? 'Snyggt! Punkt ett: snyggt.' : best.id === 'tove' ? 'Inte illa, kapten.' : 'Bra gjort, kapten.', 2200);
  }

  // ------------------------------------------------------------------ repliker (barks)
  var lastBark = -100, ctxLast = {}, idleBarkT = 30;
  function metCrew() { return !!(S.met || S.off || T.s !== 'none'); }
  function bark(id, ctx, o) {
    o = o || {};
    if (!HR.dialog || !HR.dialog.bark) return false;
    var ship = inShip();
    if (!o.force) { if (now - lastBark < (ship ? 14 : 45)) return false; if (ctxLast[ctx] != null && now - ctxLast[ctx] < 60) return false; }
    if (ship && dlgOpen()) return false;
    if (!id || (ship && (!M[id] || distP(M[id]) > 11))) {
      var pool = [];
      if (ship) IDS.forEach(function (k) { if (M[k] && distP(M[k]) < 11) pool.push(k); });
      else pool = o.pool || ['tove', 'idris', 'nit'];
      if (!pool.length) return false; id = pool[(rnd() * pool.length) | 0];
    }
    if (!ship && !metCrew()) return false;              // ingen "Tove: …" innan spelaren vet vem Tove är
    var text = null; try { text = HR.dialog.bark(id, ctx); } catch (e) { }
    if (!text) return false;
    if (ship && M[id]) say(M[id], text);
    else if (o.remote !== false && HR.ui && HR.ui.toast && HR.state.started) HR.ui.toast(FIRST[id] + ': ”' + text + '”', 'info');
    else return false;
    lastBark = now; ctxLast[ctx] = now; emit('crew:bark', { id: id, text: text, context: ctx });
    return true;
  }

  // ------------------------------------------------------------------ jazz ombord (runda 5): besättningen lyssnar
  // HR.jazz (jazz.js) och HR.brig (brig.js) kan saknas: allt är vaktat. Takten läses ur HR.jazz.beat(), annars ur
  // 'jazz:beat'. Rörelserna läggs som små tillägg på benen precis innan chars.js räknar ut dem (krok på rig.root).
  var JZ = { on: false, poll: 0, lastN: 0, lastT: -1, bpm: 120, b: 0, ph: 0, n: 0, styleT: -100, soloT: -100, reactT: -100, gigT: 14, spin: 0, spinT: 12 };
  var GIG = { s: '', spot: null, props: null, left: 0, hits: [0, 0] };
  var adaCol = null, ringCol = null, _cA = null, _cB = null;
  function jazzApi() { var j = HR.jazz; return j && typeof j === 'object' ? j : null; }
  function jzCall(fn, def) { var j = jazzApi(); if (!j || typeof j[fn] !== 'function') return def; try { var v = j[fn](); return v == null ? def : v; } catch (e) { return def; } }
  function jzPlaying() { var j = jazzApi(); if (j && typeof j.playing === 'function') { try { return !!j.playing(); } catch (e) { } } return JZ.on; }
  function jzTick(dt) {
    JZ.poll -= dt; if (JZ.poll <= 0) { JZ.poll = 0.5; JZ.on = jzPlaying(); var bp = +jzCall('bpm', 0); if (bp > 30 && bp < 400) JZ.bpm = bp; }
    var b = +jzCall('beat', NaN); if (b === 0) b = NaN;            // 0 = motorn har inte kommit igång än
    if (!isFinite(b)) b = JZ.lastT < 0 ? now * JZ.bpm / 60 : JZ.lastN + (now - JZ.lastT) * JZ.bpm / 60;
    JZ.b = b; JZ.n = Math.floor(b); JZ.ph = b - JZ.n;
  }
  function brigSpot() {
    var b = HR.ship && HR.ship.brig, p = null;
    if (b && isFinite(+b.x) && isFinite(+b.z)) p = { x: +b.x, z: +b.z };
    if (b && b.bounds && isFinite(b.bounds.minX)) p = { x: (b.bounds.minX + b.bounds.maxX) / 2, z: (b.bounds.minZ + b.bounds.maxZ) / 2 };
    return p || { x: 1.7, z: -10.8 };                       // briefens hörn: bakre styrbord i cockpit
  }
  function rooms0() { var r = HR.ship && HR.ship.rooms && HR.ship.rooms.cockpit; return r && isFinite(r.minX) ? { x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 } : { x: 0, z: -12.5 }; }
  function bone(m, n) { var r = m.char && m.char.rig; return (r && r.map && r.map[n]) || null; }
  // krok: körs i chars.js _tick efter animationen och före uppladdningen av benmatriserna
  function hookRig(m) {
    var r = m.char && m.char.rig && m.char.rig.root; if (!r || r._crewJazz || typeof r.updateMatrixWorld !== 'function') return;
    var orig = r.updateMatrixWorld; r._crewJazz = true;
    r.updateMatrixWorld = function (f) { if (m.gz > 0.01 || m.gigK > 0.01) { try { groove(m); } catch (e) { } } return orig.call(this, f); };
  }
  function pulse(ph, k) { return Math.exp(-ph * (k || 6)); }        // slag på taktslaget, klingar av
  function groove(m) {
    var k = m.gz || 0, ph = JZ.ph, p = pulse(ph, 5), b, h;
    if (m.id === 'tove') {
      // nickar på slaget och trampar takten med högerfoten (tån lyfter mellan slagen)
      if ((b = bone(m, 'head'))) b.rotation.x -= 0.11 * k * p;
      if ((b = bone(m, 'neck'))) b.rotation.x -= 0.04 * k * p;
      if ((b = bone(m, 'footR'))) b.rotation.x += 0.32 * k * Math.pow(Math.sin(Math.PI * ph), 2);
    } else if (m.id === 'idris') {
      // fingrar trummar på konsolen: åttondelar som växlar hand, lätt nick
      var e8 = JZ.b * 2, f = e8 - Math.floor(e8), side = Math.floor(e8) & 1;
      if ((b = bone(m, 'handL'))) b.rotation.x += 0.38 * k * (side ? 0 : pulse(f, 7)) - 0.12 * k;
      if ((b = bone(m, 'handR'))) b.rotation.x += 0.38 * k * (side ? pulse(f, 7) : 0) - 0.12 * k;
      if ((b = bone(m, 'head'))) b.rotation.x -= 0.05 * k * p;
    } else if (m.id === 'nit') {
      var g = m.gigK || 0;
      if ((b = bone(m, 'head'))) { b.rotation.x -= (0.08 * k + 0.1 * g) * p; b.rotation.z += 0.06 * k * Math.sin(JZ.b * Math.PI); }
      if ((b = bone(m, 'pelvis'))) b.rotation.z += 0.05 * k * Math.sin(JZ.b * Math.PI) * (1 - g);
      if (g > 0.01) {
        // hinkspel: vänster på slaget, höger på det svängda "och" (2/3 in i slaget)
        var tl = ph, tr = ph - 2 / 3; if (tr < 0) tr += 1;
        var aL = 1 - pulse(tl, 9), aR = 1 - pulse(tr, 9);
        if ((b = bone(m, 'uArmL'))) b.rotation.x += g * (0.3 + 0.3 * aL);
        if ((b = bone(m, 'fArmL'))) b.rotation.x += g * (0.1 + 0.75 * aL);
        if ((b = bone(m, 'uArmR'))) b.rotation.x += g * (0.3 + 0.3 * aR);
        if ((b = bone(m, 'fArmR'))) b.rotation.x += g * (0.1 + 0.75 * aR);
        if ((b = bone(m, 'chest'))) b.rotation.x += g * 0.18;
      }
    }
  }
  // hink + två skiftnycklar (procedurellt, några få ritanrop)
  function buildProps() {
    if (GIG.props || !built) return GIG.props;
    try {
      var grp = new THREE.Group(); grp.name = 'crew:bucket';
      var mb = new THREE.MeshStandardMaterial({ color: 0x6f9cc0, metalness: 0.25, roughness: 0.5, emissive: 0x1c2a38 });
      var mr = new THREE.MeshStandardMaterial({ color: 0xb8c2cc, metalness: 0.4, roughness: 0.35, emissive: 0x2a2f36 });
      var bk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.3, 18, 1, false), mb); bk.position.y = 0.15; grp.add(bk);   // upp och ner: smal botten uppåt
      var rim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.012, 6, 24), mr); rim.rotation.x = Math.PI / 2; rim.position.y = 0.012; grp.add(rim);
      var hdl = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.006, 4, 16, Math.PI), mr); hdl.position.set(0, 0.07, 0); hdl.rotation.z = Math.PI; grp.add(hdl);
      var top = new THREE.Mesh(new THREE.CircleGeometry(0.12, 18), mr); top.rotation.x = -Math.PI / 2; top.position.y = 0.301; grp.add(top);
      function wrench() {
        var w = new THREE.Group(), sh = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.13, 0.008), mr); sh.position.y = -0.065; w.add(sh);
        var jaw = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.008, 5, 10, Math.PI * 1.45), mr); jaw.position.y = -0.14; jaw.rotation.z = Math.PI * 0.27; w.add(jaw);
        return w;
      }
      var wl = wrench(), wr = wrench();
      grp.visible = false; built.place.group.add(grp);
      GIG.props = { grp: grp, top: top, wl: wl, wr: wr, geo: [bk, rim, hdl, top, wl.children[0], wl.children[1], wr.children[0], wr.children[1]], mats: [mb, mr] };
    } catch (e) { GIG.props = null; if (HR.fail) HR.fail('crew.props', e); }
    return GIG.props;
  }
  function disposeProps() {
    var P = GIG.props; if (!P) return; GIG.props = null;
    try { [P.grp, P.wl, P.wr].forEach(function (o) { if (o.parent) o.parent.remove(o); }); P.geo.forEach(function (o) { if (o.geometry) o.geometry.dispose(); }); P.mats.forEach(function (x) { x.dispose(); }); } catch (e) { }
  }
  function propsShow(m, on) {
    var P = GIG.props; if (!P) return;
    P.grp.visible = on;
    var inner = m && m.char && (m.char.inner || m.char.group);
    if (on && m && m.char.group && P.grp.parent !== m.char.group) m.char.group.add(P.grp);      // hinken följer Nit (framför fötterna)
    if (on && inner) { if (P.wl.parent !== inner) inner.add(P.wl); if (P.wr.parent !== inner) inner.add(P.wr); }
    P.wl.visible = P.wr.visible = on;
    if (!on) { if (P.wl.parent) P.wl.parent.remove(P.wl); if (P.wr.parent) P.wr.parent.remove(P.wr); }
  }
  var _mw = new THREE.Matrix4();
  function propsTick(m) {
    var P = GIG.props; if (!P || !P.grp.visible || !m) return;
    var hl = bone(m, 'handL'), hr = bone(m, 'handR');
    if (hl) { hl.updateMatrixWorld(); P.wl.position.setFromMatrixPosition(hl.matrixWorld); P.wl.quaternion.setFromRotationMatrix(_mw.extractRotation(hl.matrixWorld)); }
    if (hr) { hr.updateMatrixWorld(); P.wr.position.setFromMatrixPosition(hr.matrixWorld); P.wr.quaternion.setFromRotationMatrix(_mw.extractRotation(hr.matrixWorld)); }
    // hinkens lock gungar lite på varje slag
    P.top.position.y = 0.301 - 0.004 * pulse(JZ.ph, 10);
  }
  function gigOk() { return JZ.on && T.s !== 'active' && !fin.s && inShip(); }
  function gigStart(m) {
    var bs = brigSpot(), bb = HR.ship && HR.ship.brig && HR.ship.brig.bounds, w = HR.walk, c = rooms0();
    gridRaster(); flood(c.x, c.z);                            // från cockpit: Nit ställer sig utanför cellen, inte i den
    var avoid = [M.idris && M.idris.char.group.position, M.tove && M.tove.char.group.position, w && w.pos, POINTS.seat];
    var inBrig = function (x, z) { return !(bb && x > bb.minX - 0.35 && x < bb.maxX + 0.35 && z > bb.minZ - 0.35 && z < bb.maxZ + 0.35); };
    var s = standNear(bs.x, bs.z, 1.2, 3.0, avoid, 1.0, inBrig) || standNear(bs.x, bs.z, 0.8, 4.0, avoid, 0.8, inBrig); if (!s) return false;
    // titta in mot cockpitens mitt; hinken står framför
    var yaw = yawTo(s.x, s.z, c.x, c.z);
    if (hyp(s.x - c.x, s.z - c.z) < 0.8) yaw = yawTo(s.x, s.z, bs.x, bs.z) + Math.PI;
    GIG.spot = { x: s.x, z: s.z, yaw: yaw }; GIG.s = 'go'; GIG.left = 40;
    m.walker.setSpeed(1.25); navTo(m, s.x, s.z, function (ok) { if (GIG.s !== 'go') return; if (!ok) { gigEnd(m); return; } GIG.s = 'play'; GIG.left = 35 + rnd() * 35; faceYaw(m, GIG.spot.yaw); setSt(m, 'idle');
      if (buildProps()) { GIG.props.grp.position.set(0, 0, -0.27); propsShow(m, true); }
      if (distP(m) < 8 && now - lastBark > 6) { lastBark = now; say(m, NIT_GIG[(rnd() * NIT_GIG.length) | 0], 2600); } }, { speed: 1.25, tp: true });
    return true;
  }
  function gigEnd(m) { GIG.s = ''; propsShow(m, false); if (m) { m.t = 3 + rnd() * 4; } JZ.gigT = 50 + rnd() * 50; }
  var NIT_GIG = ['Punkt ett: hink. Punkt två: skiftnycklar. Punkt tre: swing!', 'Jag kompar! Säg inte till Tove.', 'Två skiftnycklar, en hink, noll övning.'];
  function nitJazz(m, dt) {
    // returnerar true om Nit är upptagen med musiken (då patrullerar han inte)
    if (!gigOk()) { if (GIG.s) { if (m.walker && GIG.s === 'go') { m.walker.stop(); m.nav = null; } gigEnd(m); } return false; }
    if (GIG.s === 'go') { GIG.left -= dt; if (GIG.left <= 0 || !m.nav) { if (GIG.s === 'go') gigEnd(m); } return true; }
    if (GIG.s === 'play') {
      GIG.left -= dt; faceYaw(m, GIG.spot.yaw);
      if (distP(m) < 0.9 || GIG.left <= 0) { gigEnd(m); return false; }
      return true;
    }
    JZ.gigT -= dt; if (JZ.gigT <= 0 && !m.hold) { JZ.gigT = 20; if (m.nav && m.walker) { m.walker.stop(); m.nav = null; } if (gigStart(m)) return true; }
    return false;
  }
  function crewJazz(dt) {
    var on = JZ.on;
    if (GIG.s && !gigOk()) gigEnd(M.nit);           // rundturen/avslutningen går före: hinken bort direkt
    for (var i = 0; i < IDS.length; i++) {
      var m = M[IDS[i]]; if (!m) continue;
      var idle = on && !m.hold && !(m.walker && m.walker.moving) && !m.nav;
      if (m.id === 'tove' || m.id === 'idris') idle = idle && (m.mode === 'home' || m.mode === 'pause');
      if (m.id === 'nit') idle = idle && T.s !== 'active' && !fin.s;
      if (m.id === 'idris' && fin.s) idle = false;
      m.gz = (m.gz || 0) + ((idle ? 1 : 0) - (m.gz || 0)) * Math.min(1, dt * 3);
      if (m.id === 'nit') { var gk = GIG.s === 'play' && !m.hold ? 1 : 0; m.gigK = (m.gigK || 0) + (gk - (m.gigK || 0)) * Math.min(1, dt * 4); }
    }
    // Nit: liten dansvända då och då (snurrar den inre gruppen; gångaren styr den yttre)
    var n = M.nit;
    if (n && n.char.inner) {
      if (JZ.spin > 0) { JZ.spin -= dt; var s = 1 - Math.max(0, JZ.spin) / 1.1, e = s < 0.5 ? 2 * s * s : 1 - Math.pow(-2 * s + 2, 2) / 2; n.char.inner.rotation.y = e * Math.PI * 2; if (JZ.spin <= 0) n.char.inner.rotation.y = 0; }
      else if (on && n.gz > 0.8 && !n.hold) { JZ.spinT -= dt; if (JZ.spinT <= 0 && JZ.ph < 0.1) { JZ.spinT = 22 + rnd() * 30; JZ.spin = 1.1; } }
    }
    if (n && GIG.s === 'play') propsTick(n);
    // ADA: hologrammet pulserar mjukt i takt
    var a = M.ada; if (a) {
      var mat = a.char.mats && a.char.mats[0], u = mat && mat.uniforms && mat.uniforms.uHolo;
      var ru = a.ring && a.ring.object && a.ring.object.material && a.ring.object.material.uniforms && a.ring.object.material.uniforms.uColor;
      if (u && !adaCol) { adaCol = u.value.clone(); _cA = new THREE.Color(); _cB = new THREE.Color(0xa98bff); }
      if (ru && !ringCol) ringCol = ru.value.clone();
      var k = (a.gz || 0) * pulse(JZ.ph, 4);
      if (u && adaCol) { if (k > 0.003) { _cA.copy(adaCol).lerp(_cB, 0.35 * k).multiplyScalar(1 + 0.25 * k); u.value.copy(_cA); } else u.value.copy(adaCol); }
      if (ru && ringCol) { if (k > 0.003) ru.value.copy(ringCol).multiplyScalar(1 + 0.6 * k); else ru.value.copy(ringCol); }
      if (a.ring && a.ring.object) a.ring.object.scale.setScalar(1 + 0.05 * k);
    }
  }
  // repliker kring musiken
  function nearestCrew(maxD, ids) { var best = null, bd = maxD || 9; (ids || IDS).forEach(function (k) { var m = M[k]; if (m && m.char.group.visible && m.id !== 'ada') { var d = distP(m); if (d < bd) { bd = d; best = m; } } }); return best; }
  function crewLine(lines, cool, ids) {
    if (!inShip() || dlgOpen() || now - JZ.reactT < (cool || 25) || now - lastBark < 6) return false;
    var m = nearestCrew(9, ids); if (!m || !lines[m.id]) return false;
    var L = lines[m.id]; JZ.reactT = now; lastBark = now; facePlayer(m); try { m.char.setMood('happy'); } catch (e) { }
    say(m, L[(rnd() * L.length) | 0], 2800); return true;
  }
  var JZ_LINES = {
    start: { tove: ['Där är han igen. Ingen rör min verktygslåda.', 'Nåja. Det är bättre än kylpumpen.'], idris: ['Lyssna. Han börjar med en fråga.', 'Ny fras. Samma grammatik.'], nit: ['Musik! Punkt ett: jag gungar.', 'Takten är tillbaka!'] },
    solo: { tove: ['Han spelar som en överhettad turbin. Snyggt.'], idris: ['Nu byter han dialekt.', 'Bisats, bisats, bisats… och punkt.'], nit: ['Solo! Jag räknar inte, jag lyssnar.'] },
    feed: { tove: ['Mat i luckan. Bra. Hungriga musiker spelar för fort.'], idris: ['Han säger tack i takt.'], nit: ['Matlucka: öppnad. Musiker: nöjd. Punkt tre: kaffe?'] },
    request: { tove: ['Önskelåt? Ta något med mycket bas. Det maskerar motorn.'], idris: ['En önskan är också ett yttrande.'], nit: ['Önskelåt mottagen! Jag hämtar hinken.'] }
  };
  var ADA_STYLE = [
    'Stilbyte noterat: %s. Jag justerar luftfuktigheten för saxofonens skull.',
    '%s. Jag har sänkt fläktarna en halv ton så att de inte stör.',
    'Nu %s. Musikern påstår att skrovet resonerar bättre så. Jag tänker inte motsäga honom.'
  ];
  function styleName(id) { var a = jzCall('styles', null); if (Array.isArray(a)) for (var i = 0; i < a.length; i++) if (a[i] && a[i].id === id && a[i].name) return String(a[i].name); return id ? String(id) : 'en ny stil'; }
  function adaSay(text, key) { try { if (HR.say) HR.say(text, { who: 'ADA', tone: 'info', key: key }); } catch (e) { } }
  function wireJazz(on) {
    on('jazz:start', function () { JZ.on = true; JZ.poll = 0.5; JZ.gigT = 8 + rnd() * 10; JZ.spinT = 10 + rnd() * 10; if (rnd() < 0.6) setTimeout(function () { crewLine(JZ_LINES.start, 40); }, 1800); });
    on('jazz:stop', function () { JZ.on = false; var n = M.nit; if (GIG.s && n) { if (n.walker && GIG.s === 'go') { n.walker.stop(); n.nav = null; } gigEnd(n); } });
    on('jazz:beat', function (e) { var nb = +e.n; if (isFinite(nb)) { JZ.lastN = nb; JZ.lastT = now; } });
    on('jazz:solo', function (e) { if (e.on && now - JZ.soloT > 30) { JZ.soloT = now; if (M.nit && M.nit.gz > 0.5 && JZ.spin <= 0 && rnd() < 0.5) JZ.spin = 1.1; else crewLine(JZ_LINES.solo, 30); } });
    on('jazz:style', function (e) {
      if (now - JZ.styleT < 45 || !HR.state || !HR.state.started) return; JZ.styleT = now;
      try { if (HR.ronnyeva && HR.ronnyeva.state().scene) return; } catch (x) { }
      var t = ADA_STYLE[(rnd() * ADA_STYLE.length) | 0].replace('%s', styleName(e.id)); adaSay(t.charAt(0).toUpperCase() + t.slice(1));
    });
    on('brig:free', function () {
      if (S.jzFree) return; S.jzFree = 1; save();
      adaSay('Cellen har aldrig varit låst, kapten. Men jag uppskattar gesten. Kulturell last får röra sig fritt.', 'crew-brig-free');
    });
    on('brig:feed', function () { if (rnd() < 0.5) crewLine(JZ_LINES.feed, 30); });
    on('brig:request', function () { crewLine(JZ_LINES.request, 30); });
    // Ronnys rymdpromenad (ronnyeva.js): besättningen reagerar nästa gång spelaren går i skeppet
    on('ronnyeva:end', function (e) { S.rv = e.outcome === 'rescued' ? 'saved' : e.chose ? 'drift' : 'tried'; save(); });
    on('place:enter', function (e) { if (S.rv && e.place && e.place.id === PLACE) setTimeout(rvReact, 2600); });
  }
  var RV_LINES = {
    saved: { tove: 'Fiskad med magnetlinan. Jag ska kolla rullen, den har aldrig dragit en saxofonist förut.', idris: 'Han pratar om det som om det var en spelning. Det var det kanske.', nit: 'Fångst registrerad: en Ronny. Punkt ett: släpp aldrig linan.' },
    drift: { tove: 'Du lät honom bara driva. Jag vet inte vad jag ska säga till dig just nu.', idris: 'Hans sista fras slutade inte på grundtonen. Den bara… fortsatte. Utåt.', nit: '…dunk.' },
    tried: { tove: 'Du försökte. Linan räckte inte. Det är inte ditt fel, men det känns ändå.', idris: 'Hans sista fras slutade inte på grundtonen. Den bara… fortsatte. Utåt.', nit: '…dunk.' }
  };
  function rvReact() {
    var k = S.rv, L = RV_LINES[k]; if (!L || !inShip() || dlgOpen()) return;
    S.rv = null; save(); lastBark = now;
    var t = 0;
    ['tove', 'idris', 'nit'].forEach(function (id) {
      var m = M[id]; if (!m) return;
      setTimeout(function () {
        if (!inShip()) return;
        try { m.char.setMood(k === 'saved' ? 'happy' : k === 'drift' && id === 'tove' ? 'angry' : 'sad'); } catch (e) { }
        if (distP(m) < 9) say(m, L[id], 4200); else if (HR.say) HR.say(L[id], { who: FIRST[id], tone: 'info' });
        if (id === 'nit' && k !== 'saved') try { HR.bus.emit('ronnyeva:bucket', {}); } catch (e) { }
      }, t);
      t += 4600;
    });
  }
  // nya grenar i besättningens samtal: om musikern (visas bara när brig.js finns)
  function hasMusician() { return !!(HR.brig || (HR.ship && HR.ship.brig) || HR.jazz); }
  var JAZZ_TALK = {
    'tove-main': { opt: 'Vad tycker du om saxofonisten?', nodes: {
      jz1: { text: 'Saxofonisten? Han tog min verktygslåda som pall. Utan att fråga. Nu ligger hylsnycklarna sorterade efter tonart.', mood: 'angry', next: 'jz2' },
      jz2: { text: 'Och han trampar takten på locket. Men… när motorn går tungt följer han brummet och spelar ovanpå. Det låter som om reaktorn sjunger.', next: 'jz3' },
      jz3: { text: 'Säg inte till honom att jag nynnade. Och säg till honom att jag vill ha tillbaka låda. Efter låten.', mood: 'happy', next: 'start' } } },
    'idris-main': { opt: 'Hur låter saxofonisten för dig?', nodes: {
      jz1: { text: 'Som ett språk. Han ställer en fråga i fyra takter och svarar själv i fyra till. Subjekt, predikat, och en blå ton där ingen väntade sig den.', mood: 'curious', next: 'jz2' },
      jz2: { text: 'Improvisation är att tala ett språk man kan utantill men meningar man aldrig sagt förut. Orden är nya, grammatiken sitter i fingrarna.', next: 'jz3' },
      jz3: { text: 'Jag har börjat transkribera honom. Han säger att jag missar alla pauser. Pauserna är poängen, säger han. Det skulle en del utomjordingar hålla med om.', mood: 'happy', next: 'start' } } },
    'nit-main': { opt: 'Gillar du jazzen, Nit?', nodes: {
      jz1: { text: 'Ja! Punkt ett: jag har mätt hans swing. Åttondelarna ligger på 2:1, nästan exakt triol. Punkt två: "nästan" är det viktiga, säger han.', mood: 'happy', next: 'jz2' },
      jz2: { text: 'Punkt tre: jag spelar slagverk nu. En upp-och-nervänd hink och två skiftnycklar. Punkt fyra: skiftnycklarna är Toves. Punkt fem: säg inte till Tove.', next: 'start' } } },
    'ada-main': { opt: 'Vem är egentligen saxofonisten?', nodes: {
      jz1: { text: 'Formellt är han en fripassagerare. Jag har loggat honom som "kulturell last": ömtålig, förvaras rumstempererad, kräver kaffe.', next: 'jz2' },
      jz2: { text: 'Cellen är olåst. Han valde den själv för akustikens skull. Jag har räknat på saken, och han har rätt: det är skeppets bästa rum för låga frekvenser. Irriterande.', mood: 'happy', next: 'start' } } }
  };
  function registerJazzTalk() {
    if (!HR.dialog || !HR.dialog.find || !HR.dialog.register) return;
    Object.keys(JAZZ_TALK).forEach(function (id) {
      try {
        var t = HR.dialog.find(id); if (!t || !t.nodes || !t.nodes.start || !Array.isArray(t.nodes.start.options) || t.nodes.jz1) return;
        var c = JSON.parse(JSON.stringify(t)), J = JAZZ_TALK[id], opts = c.nodes.start.options;
        for (var k in J.nodes) c.nodes[k] = J.nodes[k];
        opts.splice(Math.max(0, opts.length - 1), 0, { text: J.opt, if: hasMusician, next: 'jz1' });
        HR.dialog.register(c);
      } catch (e) { if (HR.fail) HR.fail('crew.jazzTalk', e); }
    });
  }

  // ------------------------------------------------------------------ händelser
  function wire() {
    var on = function (n, f) { HR.bus.on(n, function (e) { try { f(e || {}); } catch (err) { if (HR.fail) HR.fail('crew.' + n, err); } }); };
    on('place:enter', function (e) {
      var p = e.place; if (!p) return;
      if (p.id === PLACE) {
        attach(p);
        if (!S.off && T.s === 'none' && !e.from) pendingOffer = 1.3;
        else if (T.s === 'active' && T.i === 0 && !e.from) { /* Nit möter vid stolen */ }
        cardDirty = true; idleBarkT = 20 + rnd() * 20;
      } else if (p.id !== 'hull' && e.from && e.from.id === PLACE && (!HR.landing || HR.landing.current)) {
        setTimeout(function () { bark(null, 'onLanding', { pool: ['nit', 'tove', 'idris'] }); }, 2500);
      }
    });
    on('place:exit', function (e) { if (e.place && e.place.id === PLACE) { IDS.forEach(function (id) { var m = M[id]; if (m) { if (m.walker) m.walker.stop(); m.nav = null; } }); pendingOffer = -1; cardDirty = true; } });
    on('mode', function () { cardDirty = true; });
    on('interact', onInteract);
    on('tour', function (e) { if (!selfEmit && e.step) onExplained(e.step); });
    on('panel', function (e) { var st = curStep(); if (e.open && e.id === 'build' && T.s === 'active' && st && st.interactId === 'workbench' && inShip()) onInteract({ id: 'workbench' }); });
    on('build:queued', function () { var st = curStep(); if (T.s === 'active' && st && st.interactId === 'workbench') onInteract({ id: 'workbench' }); });
    on('dialog:choice', function (e) {
      var ef = e.option && e.option.effects, tr = e.tree && e.tree.id;
      if (tr === 'nit-main' && ef && (ef === 'quest:ship-tour' || (ef.indexOf && ef.indexOf('quest:ship-tour') >= 0))) pendingStart = 1;
    });
    on('quest:start', function (e) { if (e.id === 'ship-tour' && (T.s === 'none' || T.s === 'skipped' || T.s === 'paused') && !(HR.dialog && HR.dialog.current && HR.dialog.current() && /^tour-/.test((HR.dialog.current().tree || {}).id || ''))) pendingStart = 1; });
    on('dialog:close', function () { lastClose = now; });
    on('say', function (e) { if (!e.who || e.who === 'ADA') adaAppear(Math.min(9, 3 + String(e.text || '').length * 0.05)); });
    on('contact', function () { bark(rnd() < 0.6 ? 'idris' : null, 'onContact', { force: now - lastBark > 8 }); });
    on('decode:done', function (e) { if (e.ok !== false) bark('idris', 'onContact'); });
    on('build:made', function () { bark(rnd() < 0.6 ? 'tove' : 'nit', 'onBuild'); });
    on('blackhole:near', function () { if (now - (ctxLast.onDanger || -999) > 90) bark(null, 'onDanger'); });
    on('time', function (e) { if (e.jump) bark(null, 'onTimejump'); });
    on('discover', function () { if (rnd() < 0.3) bark(null, 'onDiscover'); });
    on('story:mission', function (e) { if (e && e.chapter === 2 && e.id !== 'stand-up') setTimeout(cheer, 900); });
    on('walk:fell', function (e) { if (e.place && e.place.id === PLACE) bark('nit', 'onDanger', { force: true }); });
    wireJazz(on);
  }

  // ------------------------------------------------------------------ modul
  HR.crew = {
    get: function (id) { return M[id] || null; }, list: function () { return IDS.filter(function (id) { return !!M[id]; }); },
    talk: talk, bark: bark,
    jazz: { state: function () { return { playing: JZ.on, gig: GIG.s, beat: JZ.b, spin: JZ.spin > 0 }; }, jam: function () { JZ.gigT = 0; }, spin: function () { if (JZ.spin <= 0) JZ.spin = 1.1; } },
    tour: { state: function () { return T.s; }, index: function () { return T.i; }, step: curStep, phase: function () { return phase; },
      length: function () { return tourLen(); }, cardShown: function () { return !!card && !card.classList.contains('hide'); },
      start: function (restart) { return tourStart(restart); }, pause: tourPause, skip: tourSkip, next: tourNext }
  };

  HR.register({
    id: 'crew',
    init: function () {
      registerTrees(); registerGift(); registerJazzTalk(); wire(); buildCard();
      // sista stoppet i den korta rundturen är hytten: Nits avslutande val ska inte fråga efter slussen
      try {
        var t6 = HR.dialog && HR.dialog.find && HR.dialog.find('tour-6');
        if (t6 && t6.nodes && t6.nodes.b && t6.nodes.b.options && t6.nodes.b.options[0] && tourLen() === 6) {
          var c6 = JSON.parse(JSON.stringify(t6)); c6.nodes.b.options[0].text = 'Tack för rundturen, Nit!'; HR.dialog.register(c6);
        }
      } catch (e) { }
      // om skeppsplatsen redan är aktiv (t.ex. laddat mitt i en vistelse)
      var w = HR.walk; if (w && w.active && w.place && w.place.id === PLACE) attach(w.place);
      if (T.s === 'done' && !S.gift) { fin.s = 'walk'; fin.t = 4; }        // äldre sparfil: rundturen klar men ingen gåva än
    },
    update: function (dt, t) {
      now += dt;
      jzTick(dt);
      cardAcc += dt; if (cardAcc > 0.2 || cardDirty) { cardAcc = 0; cardDirty = false; cardUpdate(); }
      if (!inShip()) { if (pendingStart && !dlgOpen() && HR.state.mode !== 'walk') { /* startas när spelaren är ombord */ } return; }
      var w = HR.walk, open = dlgOpen(), cur = open && HR.dialog.current ? HR.dialog.current() : null, i, m;
      // erbjudandet första gången spelaren reser sig
      if (pendingOffer > 0) { pendingOffer -= dt; if (pendingOffer <= 0) { if (open || HR.state.modal || HR.state.control === false) pendingOffer = 0.6; else { pendingOffer = -1; S.off = 1; save(); var ok = false; try { ok = HR.dialog && HR.dialog.open && HR.dialog.open('crew-tour-offer', {}); } catch (e) { } if (!ok && HR.ui && HR.ui.toast) HR.ui.toast('Prata med roboten Nit om du vill ha en rundtur på skeppet.', 'info'); } } }
      for (i = 0; i < IDS.length; i++) {
        m = M[IDS[i]]; if (!m) continue;
        var hold = !!(cur && cur.npc === m.char);
        if (hold && !m.hold) { if (m.walker) m.walker.stop(); m.nav = null; facePlayer(m); setSt(m, 'idle'); m.cur = ''; }
        if (!hold && m.hold && m.walker && m.id !== 'nit') { m.mode = 'pause'; m.t = 0.8; }
        m.hold = hold;
        if (!hold) {
          if (m.id === 'nit') { navTick(m, dt); if (T.s !== 'active' && !open && !nitJazz(m, dt)) nitPatrol(m, dt); }
          else if (m.walker) crewIdle(m, dt);
          else if (m.id === 'ada') {
            if (adaAway > 0) { adaAway -= dt; if (adaAway <= 0) adaHome(m); }
            if (adaBlink > 0) { adaBlink -= dt; m.char.group.visible = adaBlink <= 0 || ((adaBlink * 22) | 0) % 2 === 0; }
          }
        } else if (m.id === 'ada') m.char.group.visible = true;
        if (m.walker) m.walker.update(dt);
        // namnskylt + samtalspunkt följer huvudet
        m.char.headPos(v1);
        m.ipos.copy(v1); if (m.ipos.y < 1.0) m.ipos.y = 1.0;
        var lab = m.label, gl = m.guideLabel, guide = !!gl && T.s === 'active';
        if (gl) gl.visible = false;
        if (guide) { if (lab) lab.visible = false; lab = gl; }
        if (lab) {
          var dd = hyp(w.pos.x - v1.x, w.pos.z - v1.z), op = open ? 0 : Math.max(0, Math.min(1, (guide ? 16 - dd : 9 - dd) / 3)) * (dd < 0.9 ? dd / 0.9 : 1);
          lab.visible = op > 0.02 && m.char.group.visible;
          if (lab.visible) { lab.position.set(v1.x, v1.y + (m.id === 'nit' ? 0.34 : 0.3), v1.z); lab.material.opacity = op; }
        }
      }
      crewJazz(dt);
      tourTick(dt); finTick(dt); greetTick(dt);
      // småprat när spelaren är nära
      idleBarkT -= dt;
      if (idleBarkT <= 0) { idleBarkT = 38 + rnd() * 30; if (!open && T.s !== 'active' || (T.s === 'active' && phase === 'do' && !open)) { var best = null, bd = 7; for (i = 0; i < IDS.length; i++) { m = M[IDS[i]]; if (!m) continue; var d2 = distP(m); if (d2 < bd && d2 > 1.2) { bd = d2; best = m; } } if (best) bark(best.id, 'idle', { remote: false }); } }
    }
  });
})();
