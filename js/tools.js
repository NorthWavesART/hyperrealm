/* Hyperrealm — tools.js  (modul-id 'tools')  →  window.HR.tools
   Handverktyg i gå-läge, sedda i första person (en vy-modell fäst vid kameran, nere till höger).
   HR.tools finns direkt när filen laddats (inte först i init), så platser kan anropa addTarget i sin build().

   ================================ API ================================
   HR.tools.list() -> [{ id, name, key (1–6), hand (bool: bärs i handen), owned, equipped }]
   HR.tools.equip(id | null) -> bool     byter handverktyg (bara ägda: HR.inv.hasItem). null = tom hand.
                                         'jetpack' slår av/på jetpacken, 'oversattare' visar bara status.
   HR.tools.current                      id för verktyget i handen eller null (läs-egenskap)
   HR.tools.use(down)                    true = avtryckaren in, false = släpp (samma som F / klick / ANVÄND)
   HR.tools.addTarget(t) -> t            t = { place:'<plats-id>', pos:{x,y,z} platslokalt (får ändras efteråt),
                                               radius (std 1), kinds:['mine'|'blade'|'scan'|'weld'], label,
                                               onHit(info{tool, kind, dt, power, target, point:{x,y,z}}),
                                               onScan?() -> sträng, disabled? (true = hoppas över) }
   HR.tools.removeTarget(t)
   HR.tools.ray() -> { origin:Vector3, dir:Vector3 }   ögats stråle i platsens lokala koordinater (nya vektorer)
   HR.tools.aimed() -> { target, dist } | null         målet under siktet just nu (högst 60 m)
   HR.tools.fuel                         jetpackens bränsle 0..1 (läs-egenskap)
   HR.tools.duel(placeGroup, {x,y,z}, {onEnd(result)}) -> { stop(), active }   träningsduell mot en
                                         sparringdrönare på den platsen (platslokala koordinater).
                                         Startas också av 'interact' med id 'duel-ring'.
   Räckvidd: gruvlaser 32 m ('mine', onHit varje bildruta med dt, power = mineRate/30),
             plasmaklinga 2,8 m ('blade', onHit en gång per hugg med dt 0,35 och power = stats.cut),
             fabrikatorn 3,5 m ('weld', onHit varje bildruta med dt), skanner 60 m ('scan', onHit en gång, dt 0).
   Jetpack: verkar alltid när den ägs och är påslagen (ingen hand behövs): håll HOPPA i luften.
   Gruvlasern blir varm: ca 6 s oavbruten eld överhettar den (pipan glöder, den ventilerar ånga och går
   inte att avfyra förrän den svalnat). R ventilerar i förtid (dator); värmemätaren sitter vänster om siktet.
   HR.tools.heat (0..1, läs-egenskap). Skannern visar alla malmmål inom räckhåll med en kontur genom
   terrängen i 7 s, och på planetytor ('surface:*') hittar den dolda malmådror (mål med hidden:true hoppas
   över av siktet tills en skanning avslöjat dem). Mål kan själva sätta hidden:true.
   Klingan: lyckad parering ger träffpaus, vit blixt, gnistregn och en FOV-stöt (HR.feel.punch om den finns).

   ============================== HÄNDELSER ==============================
   'tool:equip' {id}            'tool:use' {id, target|null}
   'tools:hum' {id, level 0..1, on}   (plasmaklingans surr: tänd/släckt/hugg — för ljudmodulen)
   'tools:jet' {on}             'tools:scan' {target|null, text}
   'tools:duel' {state:'start'|'block'|'hit'|'struck'|'win'|'lose'|'abort', score:[du, robot]}
   'tools:heat' {id:'gruvlaser', state:'overheat'|'vent'|'ready'}   'tools:reveal' {n}  (antal konturer)
   Flagga 'duel-won' (HR.flags) sätts vid första vinsten.

   ============================== STYRNING ==============================
   1–6 väljer verktyg (samma tangent igen = tom hand, 0 = tom hand), mushjulet bläddrar.
   Använd: F, höger musknapp, vänsterklick utan att dra, eller håll vänster musknapp stilla ett ögonblick
   (då går det sedan att sikta medan man håller). Pekskärm: knappen ANVÄND och verktygsraden.
   ======================================================================== */
(function () {
  'use strict';
  var HR = window.HR; if (!HR) return;
  var THREE = HR.THREE, U = HR.util;
  var ORDER = ['gruvlaser', 'skanner', 'fabrikatorn', 'plasmaklinga', 'jetpack', 'oversattare'];
  var DEF = {
    gruvlaser: { name: 'Gruvlaser', short: 'LASER', hand: true, range: 32, kind: 'mine', color: 0xff7a3a, hint: 'Håll in för att bränna loss malm.' },
    skanner: { name: 'Handskanner', short: 'SKAN', hand: true, range: 60, kind: 'scan', color: 0x4fb3ff, hint: 'Använd för att läsa av det närmaste.' },
    fabrikatorn: { name: 'Fabrikatorn', short: 'FAB', hand: true, range: 3.5, kind: 'weld', color: 0xffd23f, hint: 'Använd för att öppna bygglistan. Håll in mot skador för att svetsa.' },
    plasmaklinga: { name: 'Plasmaklinga', short: 'KLINGA', hand: true, range: 2.8, kind: 'blade', color: 0x5cf2ff, hint: 'Hugg för att skära upp förseglade lådor och dörrar.' },
    jetpack: { name: 'Jetpack', short: 'JET', hand: false, hint: 'Håll HOPPA i luften för att flyga. Bränslet laddas på marken.' },
    oversattare: { name: 'Översättaren', short: 'TOLK', hand: false, hint: 'Tolkar främmande språk i samtal. Alltid på.' }
  };
  // ---- uppgraderingar (görs vid verktygsbänken, sparas i 'tools.up')
  var UP = {
    gruvlaser: { fx: ['Grundlaser', '+30 % brytkraft, längre räckvidd', '+60 % brytkraft, tål längre eld', '+90 % brytkraft, nästan aldrig överhettad'],
      cost: [{ 'iron-nickel': 12, silicon: 6 }, { copper: 10, carbon: 12 }, { 'iron-nickel': 40, 'rare-earths': 4 }] },
    skanner: { fx: ['Grundskanner', '80 m räckvidd', '100 m räckvidd', '120 m räckvidd'],
      cost: [{ silicon: 10, copper: 4 }, { copper: 10, 'data-core': 1 }, { 'rare-earths': 5, 'data-core': 2 }] },
    fabrikatorn: { fx: ['Grundfabrikator', '+40 % svetsfart', '+80 % svetsfart', '+120 % svetsfart'],
      cost: [{ 'iron-nickel': 20, copper: 6 }, { silicon: 20, carbon: 16 }, { titanium: 12, 'rare-earths': 4 }] },
    plasmaklinga: { fx: ['Grundklinga', '+35 % skärkraft', '+70 % skärkraft, längre klinga', '+105 % skärkraft'],
      cost: [{ titanium: 6, copper: 10 }, { titanium: 12, deuterium: 3 }, { 'rare-earths': 8, deuterium: 6 }] },
    jetpack: { fx: ['Grundtank', '+35 % flygtid', '+70 % flygtid', '+105 % flygtid'],
      cost: [{ carbon: 12, 'water-ice': 10 }, { titanium: 10, 'water-ice': 20 }, { titanium: 18, deuterium: 5 }] }
  };
  var levels = {}, BASE_RANGE = {};
  function lvl(id) { return UP[id] ? Math.max(0, Math.min(3, levels[id] | 0)) : 0; }
  function powerMul(id) { return 1 + (id === 'gruvlaser' ? 0.3 : id === 'fabrikatorn' ? 0.4 : id === 'plasmaklinga' ? 0.35 : 0) * lvl(id); }
  var RANGE_K = { gruvlaser: 0.12, skanner: 1 / 3, fabrikatorn: 0.12, plasmaklinga: 0.07 };
  function applyLevels() { for (var id in RANGE_K) { if (!BASE_RANGE[id]) BASE_RANGE[id] = DEF[id].range; DEF[id].range = Math.round(BASE_RANGE[id] * (1 + RANGE_K[id] * lvl(id)) * 10) / 10; } }
  function upInfo(id) {
    var u = UP[id]; if (!u) return null; var k = lvl(id), c = k < 3 ? u.cost[k] : null, miss = {}, ok = !!c && has(id);
    if (c) for (var r in c) { var h = (HR.inv && +HR.inv.count(r)) || 0; if (h < c[r]) { miss[r] = Math.ceil(c[r] - h); ok = false; } }
    return { level: k, max: 3, now: u.fx[k], next: k < 3 ? u.fx[k + 1] : '', cost: c, missing: miss, ok: ok };
  }
  function upgrade(id) {
    var s = upInfo(id); if (!s || !s.ok) return false;
    var take = {}; for (var r in s.cost) take[r] = s.cost[r];
    if (!HR.inv.takeAll(take)) return false;
    levels[id] = s.level + 1; HR.save.set('tools.up', levels); applyLevels(); if (ready) buildStrip(); blip('ok');
    HR.bus.emit('tool:upgrade', { id: id, level: levels[id] });
    return true;
  }
  var ICON = {
    gruvlaser: '<path d="M3 15h9l2-3h3v3h3M6 15v4h4v-4M14 12V9H5v6M19 7l2-2M21 12h2M17 6V4"/>',
    skanner: '<rect x="6" y="9" width="10" height="11" rx="2"/><path d="M9 20v2h4v-2M9 13h4M5 6c3-3 9-3 12 0M8 7.5c2-1.6 4-1.6 6 0"/>',
    fabrikatorn: '<path d="M4 9h11l5 3-5 3H4zM7 15l-1 6h4l1-6M8 9V5h5v4M21 12h2"/>',
    plasmaklinga: '<path d="M4 20l5-5M7 13l4 4M10 14L21 3l-1 4-8 9"/>',
    jetpack: '<rect x="5" y="4" width="5" height="12" rx="2.5"/><rect x="14" y="4" width="5" height="12" rx="2.5"/><path d="M10 9h4M7.5 19v3M16.5 19v3"/>',
    oversattare: '<circle cx="12" cy="12" r="4"/><path d="M5 5a10 10 0 000 14M19 5a10 10 0 010 14"/>'
  };
  function icon(id) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[id] + '</svg>'; }
  var KIND_TOOL = { mine: 'gruvlaser', blade: 'plasmaklinga', weld: 'fabrikatorn', scan: 'skanner' };
  var VERB = { mine: 'Håll in för att bryta', blade: 'Hugg för att skära', weld: 'Håll in för att svetsa', scan: 'Använd för att läsa av' };
  var AIM_RANGE = 60, VM_SCALE = 0.3, VM_DEPTH = 0.2;

  var targets = [], cur = null, pending = undefined, useHeld = false, pulseT = 0, ready = false;
  var owned = {}, ownT = 0, ownKey = '', jetOn = true, fuel = 1, jetThrust = false, jetDry = false, airT = 0, jumpKey = false, jumpBtn = false, speedMulMine = false;
  var shownNow = false, raise = 0, loan = false;
  var aim = { target: null, dist: 0, t: 0 }, aimKey = '';
  var ro = new THREE.Vector3(), rd = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), qT = new THREE.Quaternion();
  var hitInfo = { tool: '', kind: '', dt: 0, power: 1, target: null, point: { x: 0, y: 0, z: 0 } };
  var WK = function () { return HR.walk; };

  function nameOf(id) { var bp = HR.build && HR.build.get && HR.build.get(id); return (bp && bp.name) || (DEF[id] && DEF[id].name) || id; }
  function statOf(id, key, def) { var bp = HR.build && HR.build.get && HR.build.get(id); var v = bp && bp.stats && bp.stats[key]; return typeof v === 'number' && v > 0 ? v : def; }
  function has(id) { if (id === 'plasmaklinga' && loan) return true; try { return !!(HR.inv && HR.inv.hasItem && HR.inv.hasItem(id)); } catch (e) { return false; } }
  function refreshOwned() {
    var key = ''; for (var i = 0; i < ORDER.length; i++) { owned[ORDER[i]] = has(ORDER[i]); key += owned[ORDER[i]] ? '1' : '0'; }
    if (key !== ownKey) { ownKey = key; if (ready) buildStrip(); if (cur && !owned[cur] && pending === undefined) equip(null); }
  }
  function blip(k) { try { if (HR.audio && HR.audio.blip) HR.audio.blip(k); } catch (e) {} }
  function toast(t, tone) { try { if (HR.ui && HR.ui.toast) HR.ui.toast(t, tone); } catch (e) {} }
  function place() { var w = HR.walk; return w && w.active ? w.place : null; }
  function localToWorld(v, out) { var p = place(), g = p && p.group; out.copy(v); if (g) out.applyQuaternion(g.quaternion).add(g.position); return out; }
  function worldToLocal(v, out) { var p = place(), g = p && p.group; out.copy(v); if (g) { out.sub(g.position); qT.copy(g.quaternion).invert(); out.applyQuaternion(qT); } return out; }

  // ============================== mål och sikte ==============================
  function xrOn() { try { return !!(HR.xr && HR.xr.active && HR.xr.active()); } catch (e) { return false; } }
  function setRay() { var w = HR.walk; if (xrOn() && w.aim && w.aim.origin) { ro.copy(w.aim.origin); rd.copy(w.aim.dir); return; } ro.set(w.pos.x, w.pos.y + w.eye, w.pos.z); w.forward(rd); }
  // VR: vy-modellen sitter i höger handkontroll (grip) i stället för framför kameran
  var xrBuzz = 0, XR_BASE = new THREE.Vector3(0, -0.005, 0.03), XR_ROT = new THREE.Euler(-0.35, 0, 0);
  function placeVM() {
    var grip = null; if (xrOn()) { var c = HR.xr.controller && HR.xr.controller('right'); grip = c && c.grip || null; }
    var parent = grip || HR.camera;
    if (vm.parent !== parent) { if (vm.parent) vm.parent.remove(vm); parent.add(vm); }
    if (grip) { vm.position.copy(XR_BASE); vm.rotation.copy(XR_ROT); } else { vm.position.copy(vmBase); vm.rotation.set(0, 0, 0); }
    return !!grip;
  }
  // närmaste mål längs strålen. kind = null: alla. pad = extra radie (siktehjälp)
  function castTargets(kind, pad, maxT, out) {
    var p = place(); out.target = null; out.dist = 0; out.t = 0; if (!p) return out;
    var best = null, bt = maxT;
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i]; if (!t || t.disabled || t.hidden || t.place !== p.id || !t.pos) continue;
      if (kind && (!t.kinds || t.kinds.indexOf(kind) < 0)) continue;
      var ox = t.pos.x - ro.x, oy = t.pos.y - ro.y, oz = t.pos.z - ro.z, r = (t.radius || 1) + pad;
      var tca = ox * rd.x + oy * rd.y + oz * rd.z, l2 = ox * ox + oy * oy + oz * oz;
      if (tca < 0 && l2 > r * r) continue;
      var d2 = l2 - tca * tca; if (d2 > r * r) continue;
      var th = Math.max(0, tca - Math.sqrt(r * r - d2));
      if (th < bt) { bt = th; best = t; }
    }
    out.target = best; out.t = bt; out.dist = bt; return out;
  }
  function castWorld(maxT) {     // väggar (kolliderare) och mark: var strålen tar slut
    var p = place(), best = maxT; if (!p) return best;
    var c = p.colliders || [];
    for (var i = 0; i < c.length; i++) {
      var b = c[i], t0 = 0, t1 = best, ok = true;
      for (var a = 0; a < 3; a++) {
        var o = a === 0 ? ro.x : a === 1 ? ro.y : ro.z, d = a === 0 ? rd.x : a === 1 ? rd.y : rd.z, mn = b[a], mx = b[a + 3];
        if (Math.abs(d) < 1e-6) { if (o < mn || o > mx) { ok = false; break; } }
        else { var ta = (mn - o) / d, tb = (mx - o) / d; if (ta > tb) { var s = ta; ta = tb; tb = s; } if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) { ok = false; break; } }
      }
      if (ok && t0 > 0.05 && t0 < best) best = t0;
    }
    if (p.groundAt) {
      try {
        var prev = 0;
        for (var t = 1.25; t < best; t += 1.25) {
          var y = ro.y + rd.y * t, gy = p.groundAt(ro.x + rd.x * t, ro.z + rd.z * t, y + 0.5);
          if (gy != null && isFinite(gy) && y < gy) { best = Math.max(0.3, (prev + t) * 0.5); break; }
          prev = t;
        }
      } catch (e) {}
    }
    return best;
  }
  function fire(t, tool, kind, dt, power, dist) {
    if (!t || !t.onHit) return;
    hitInfo.tool = tool; hitInfo.kind = kind; hitInfo.dt = dt; hitInfo.power = power; hitInfo.target = t;
    hitInfo.point.x = ro.x + rd.x * dist; hitInfo.point.y = ro.y + rd.y * dist; hitInfo.point.z = ro.z + rd.z * dist;
    try { t.onHit(hitInfo); } catch (err) { if (!t._err) { t._err = true; HR.fail('tools.onHit', err); } }
  }

  // ============================== vy-modell ==============================
  var vm = null, holder = null, swingG = null, models = {}, light = null, stdMat = null, glowMat = null;
  function mats() {
    if (stdMat) return;
    var fx = HR.fx, src = null; try { src = fx && fx.mat && fx.mat.metal ? fx.mat.metal({ brushed: true }) : null; } catch (e) {}
    stdMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.72, roughness: 0.4, envMap: (fx && fx.envMap) || null, envMapIntensity: 1.15, emissive: 0x14171c });
    if (src && src.normalMap) { stdMat.normalMap = src.normalMap; stdMat.normalScale = new THREE.Vector2(0.35, 0.35); }
    if (src && src.roughnessMap) stdMat.roughnessMap = src.roughnessMap;
    glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  }
  var mM = new THREE.Matrix4(), mQ = new THREE.Quaternion(), mE = new THREE.Euler(), mS = new THREE.Vector3(), mV = new THREE.Vector3(), mN = new THREE.Matrix3(), mC = new THREE.Color();
  // parts: [geometry, [x,y,z], [rx,ry,rz], färg (hex | [r,g,b]), skala (tal | [x,y,z])]
  function merge(parts) {
    var pos = [], nor = [], uv = [], col = [];
    parts.forEach(function (p) {
      var g = p[0].index ? p[0].toNonIndexed() : p[0], P = p[1] || [0, 0, 0], R = p[2] || [0, 0, 0], sc = p[4];
      mS.set(1, 1, 1); if (typeof sc === 'number') mS.setScalar(sc); else if (sc) mS.fromArray(sc);
      mE.set(R[0], R[1], R[2]); mQ.setFromEuler(mE); mM.compose(mV.fromArray(P), mQ, mS); mN.getNormalMatrix(mM);
      if (Array.isArray(p[3])) mC.setRGB(p[3][0], p[3][1], p[3][2]); else mC.set(p[3] == null ? 0x8b949e : p[3]);
      var a = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
      for (var i = 0; i < a.count; i++) {
        mV.fromBufferAttribute(a, i).applyMatrix4(mM); pos.push(mV.x, mV.y, mV.z);
        mV.fromBufferAttribute(n, i).applyMatrix3(mN).normalize(); nor.push(mV.x, mV.y, mV.z);
        uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0); col.push(mC.r, mC.g, mC.b);
      }
      if (g !== p[0]) g.dispose(); p[0].dispose();
    });
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return out;
  }
  function B(w, h, d) { return new THREE.BoxGeometry(w, h, d); }
  function C(r1, r2, h, seg) { return new THREE.CylinderGeometry(r1, r2, h, seg || 14); }
  function T(R, r, arc, seg) { return new THREE.TorusGeometry(R, r, 8, seg || 20, arc || Math.PI * 2); }
  function Sp(r) { return new THREE.SphereGeometry(r, 16, 10); }
  var HP = Math.PI / 2;
  function build2(std, glow) {
    mats(); var g = new THREE.Group();
    if (std && std.length) { var a = new THREE.Mesh(merge(std), stdMat); a.frustumCulled = false; g.add(a); }
    if (glow && glow.length) { var b = new THREE.Mesh(merge(glow), glowMat); b.frustumCulled = false; g.add(b); }
    return g;
  }

  // Modellrum: handen i origo, −Z framåt, +Y upp, naturlig storlek i meter (hela vy-modellen skalas sedan).
  function mkLaser() {
    var dk = 0x2a2e35, gr = 0x7d8791, or = 0xb5532a, G = [1.6, 0.62, 0.2];
    var g = build2([
      [B(0.07, 0.085, 0.24), [0, 0, -0.02], null, 0x5b636d],
      [B(0.052, 0.018, 0.2), [0, 0.05, -0.03], null, or],
      [B(0.074, 0.03, 0.05), [0, -0.01, 0.105], null, dk],
      [C(0.021, 0.021, 0.22), [0, 0.005, -0.24], [HP, 0, 0], dk],
      [C(0.037, 0.037, 0.008, 18), [0, 0.005, -0.165], [HP, 0, 0], gr],
      [C(0.037, 0.037, 0.008, 18), [0, 0.005, -0.195], [HP, 0, 0], gr],
      [C(0.037, 0.037, 0.008, 18), [0, 0.005, -0.225], [HP, 0, 0], gr],
      [C(0.037, 0.037, 0.008, 18), [0, 0.005, -0.255], [HP, 0, 0], gr],
      [C(0.03, 0.022, 0.045, 18), [0, 0.005, -0.335], [-HP, 0, 0], gr],
      [B(0.042, 0.12, 0.05), [0, -0.09, 0.055], [0.32, 0, 0], dk],
      [T(0.03, 0.005, Math.PI), [0, -0.05, -0.005], [0, HP, Math.PI], dk],
      [C(0.019, 0.019, 0.11), [0.046, -0.005, -0.01], [HP, 0, 0], 0x3a3f47],
      [C(0.019, 0.019, 0.11), [-0.046, -0.005, -0.01], [HP, 0, 0], 0x3a3f47],
      [T(0.035, 0.005, Math.PI * 0.9, 14), [0.03, 0.02, -0.1], [0, HP, 0.3], dk],
      [B(0.012, 0.03, 0.012), [0, 0.07, -0.11], null, dk], [B(0.012, 0.022, 0.012), [0, 0.066, 0.06], null, dk]
    ], [
      [C(0.016, 0.016, 0.004, 16), [0, 0.005, -0.3585], [HP, 0, 0], G],
      [B(0.004, 0.012, 0.08), [0.066, -0.005, -0.01], null, G],
      [B(0.004, 0.012, 0.08), [-0.066, -0.005, -0.01], null, G],
      [B(0.03, 0.003, 0.05), [0, 0.0605, -0.07], null, [0.3, 1.25, 0.55]]
    ]);
    // detaljer: kylflänsar, energicell, kabel, sikte, gummigrepp, nitar
    g.add(build2([
      [B(0.006, 0.05, 0.1), [0.04, 0.03, -0.06], null, 0x48505a], [B(0.006, 0.05, 0.1), [-0.04, 0.03, -0.06], null, 0x48505a],
      [B(0.006, 0.044, 0.1), [0.048, 0.03, -0.06], null, 0x3d444d], [B(0.006, 0.044, 0.1), [-0.048, 0.03, -0.06], null, 0x3d444d],
      [C(0.017, 0.017, 0.075, 14), [0, -0.05, 0.02], [HP, 0, 0], 0x8a6a2a], [C(0.019, 0.019, 0.008, 14), [0, -0.05, -0.02], [HP, 0, 0], dk], [C(0.019, 0.019, 0.008, 14), [0, -0.05, 0.06], [HP, 0, 0], dk],
      [T(0.04, 0.0045, Math.PI * 0.8, 12), [-0.03, -0.02, 0.03], [HP, 0, 0.4], 0x1c1f24],
      [B(0.024, 0.022, 0.06), [0, 0.085, -0.01], null, dk], [C(0.009, 0.009, 0.064, 10), [0, 0.098, -0.01], [HP, 0, 0], 0x1a1c20],
      [B(0.046, 0.1, 0.012), [0, -0.095, 0.075], [0.32, 0, 0], 0x15171a], [B(0.046, 0.1, 0.012), [0, -0.095, 0.035], [0.32, 0, 0], 0x15171a],
      [Sp(0.004), [0.036, 0.03, 0.08], null, gr], [Sp(0.004), [-0.036, 0.03, 0.08], null, gr], [Sp(0.004), [0.036, -0.03, 0.08], null, gr], [Sp(0.004), [-0.036, -0.03, 0.08], null, gr]
    ], [
      [C(0.0095, 0.0095, 0.002, 10), [0, 0.098, -0.0425], [HP, 0, 0], [1.4, 0.25, 0.15]]
    ]));
    var heatMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    var heat = new THREE.Mesh(merge([
      [C(0.0385, 0.0385, 0.009, 18), [0, 0.005, -0.165], [HP, 0, 0], [1.6, 0.5, 0.12]], [C(0.0385, 0.0385, 0.009, 18), [0, 0.005, -0.195], [HP, 0, 0], [1.6, 0.5, 0.12]],
      [C(0.0385, 0.0385, 0.009, 18), [0, 0.005, -0.225], [HP, 0, 0], [1.6, 0.5, 0.12]], [C(0.0385, 0.0385, 0.009, 18), [0, 0.005, -0.255], [HP, 0, 0], [1.6, 0.5, 0.12]],
      [C(0.0225, 0.0225, 0.2, 14), [0, 0.005, -0.24], [HP, 0, 0], [1.2, 0.35, 0.1]], [C(0.031, 0.023, 0.046, 18), [0, 0.005, -0.335], [-HP, 0, 0], [1.7, 0.7, 0.2]]
    ]), heatMat); heat.frustumCulled = false; g.add(heat);
    var gauge = new THREE.Mesh(new THREE.PlaneGeometry(0.028, 0.006), new THREE.MeshBasicMaterial({ color: 0x55ff88, fog: false })); gauge.rotation.x = -HP; gauge.position.set(0, 0.0625, -0.035); g.add(gauge);
    var mz = new THREE.Object3D(); mz.position.set(0, 0.005, -0.365); g.add(mz);
    return { group: g, muzzle: mz, rot: [0.02, 0.1, 0], pos: [0, 0, 0], heat: heat, gauge: gauge };
  }
  function mkScanner() {
    var dk = 0x242932, bl = [0.4, 1.0, 1.7];
    var g = build2([
      [B(0.11, 0.024, 0.17), [0, 0, 0], null, 0x3b4656],
      [B(0.118, 0.012, 0.03), [0, 0, -0.092], null, dk], [B(0.118, 0.012, 0.02), [0, 0, 0.09], null, dk],
      [B(0.094, 0.004, 0.11), [0, 0.014, -0.01], null, 0x0c1016],
      [C(0.035, 0.012, 0.03, 18), [0, 0.012, -0.125], [-HP * 0.75, 0, 0], 0x9aa6b4],
      [C(0.003, 0.003, 0.05, 6), [0, 0.03, -0.14], [-0.6, 0, 0], 0x9aa6b4],
      [C(0.004, 0.004, 0.09, 6), [0.05, 0.02, -0.12], [-HP, 0, 0.0], dk], [C(0.004, 0.004, 0.09, 6), [-0.05, 0.02, -0.12], [-HP, 0, 0], dk],
      [B(0.04, 0.035, 0.1), [0, -0.03, 0.03], [0.1, 0, 0], dk],
      [C(0.008, 0.008, 0.006, 10), [-0.036, 0.015, 0.065], null, 0x9aa6b4], [C(0.008, 0.008, 0.006, 10), [-0.012, 0.015, 0.065], null, 0x9aa6b4]
    ], [
      [Sp(0.006), [0, 0.048, -0.158], null, bl], [B(0.09, 0.004, 0.004), [0, 0.006, -0.108], null, bl],
      [Sp(0.005), [0.05, 0.02, -0.166], null, bl], [Sp(0.005), [-0.05, 0.02, -0.166], null, bl],
      [C(0.006, 0.006, 0.004, 10), [0.03, 0.017, 0.065], null, [0.3, 1.3, 0.5]]
    ]);
    var scr = null;
    try {
      if (HR.fx && HR.fx.mat && HR.fx.mat.screen && HR.fx.screens && HR.fx.screens.radar) {
        scr = new THREE.Mesh(new THREE.PlaneGeometry(0.088, 0.088), HR.fx.mat.screen(HR.fx.screens.radar, { fps: 10, w: 128, h: 128 }));
        scr.rotation.x = -HP; scr.position.set(0, 0.0165, -0.02); g.add(scr);
      }
    } catch (e) {}
    g.add(build2([
      [B(0.006, 0.02, 0.15), [0.058, -0.002, 0], null, 0x15181d], [B(0.006, 0.02, 0.15), [-0.058, -0.002, 0], null, 0x15181d],
      [C(0.0045, 0.0045, 0.006, 8), [0.012, 0.015, 0.065], null, 0xc0392b], [C(0.0045, 0.0045, 0.006, 8), [0.03, 0.015, 0.082], null, 0x9aa6b4],
      [T(0.028, 0.003, 0, 18), [0, 0.012, -0.125], [-HP * 0.75 + HP, 0, 0], 0x6a7480], [C(0.002, 0.002, 0.07, 5), [-0.04, 0.05, 0.06], [-0.25, 0, 0.1], 0x9aa6b4]
    ], [[Sp(0.0035), [-0.042, 0.084, 0.068], null, [1.6, 0.4, 0.2]]]));
    var mz = new THREE.Object3D(); mz.position.set(0, 0.03, -0.15); g.add(mz);
    return { group: g, muzzle: mz, rot: [0.95, 0.28, 0.05], pos: [-0.02, 0.03, 0.02] };
  }
  function mkFab() {
    var wh = 0xc9cfd6, ye = 0xe0b422, dk = 0x24272d, G = [1.7, 1.25, 0.25];
    var g = build2([
      [B(0.08, 0.07, 0.2), [0, 0, 0], null, wh],
      [B(0.082, 0.02, 0.06), [0, -0.012, 0.05], null, ye], [B(0.082, 0.02, 0.02), [0, -0.012, -0.07], null, dk],
      [B(0.056, 0.05, 0.08), [0, -0.004, -0.14], null, 0x8d949c],
      [C(0.012, 0.024, 0.05, 14), [0, -0.004, -0.205], [-HP, 0, 0], dk],
      [T(0.042, 0.015, 0, 22), [0, 0.072, 0.02], [0, HP, 0], ye],
      [C(0.012, 0.012, 0.05, 10), [0, 0.072, 0.02], [0, 0, HP], dk],
      [B(0.006, 0.05, 0.03), [0.024, 0.055, 0.02], null, dk], [B(0.006, 0.05, 0.03), [-0.024, 0.055, 0.02], null, dk],
      [C(0.003, 0.003, 0.13, 6), [0, 0.045, -0.075], [HP * 1.16, 0, 0], ye],
      [C(0.005, 0.005, 0.2, 6), [0.046, 0.02, -0.03], [HP, 0, 0], dk], [C(0.005, 0.005, 0.2, 6), [-0.046, 0.02, -0.03], [HP, 0, 0], dk],
      [B(0.042, 0.12, 0.05), [0, -0.09, 0.05], [0.3, 0, 0], dk],
      [B(0.05, 0.035, 0.02), [0, 0.012, 0.108], [-0.3, 0, 0], dk]
    ], [
      [C(0.007, 0.004, 0.012, 10), [0, -0.004, -0.234], [-HP, 0, 0], G],
      [B(0.038, 0.02, 0.003), [0, 0.014, 0.1195], [-0.3, 0, 0], G],
      [B(0.004, 0.008, 0.12), [0.041, -0.02, -0.01], null, G], [B(0.004, 0.008, 0.12), [-0.041, -0.02, -0.01], null, G]
    ]);
    g.add(build2([
      [C(0.022, 0.022, 0.12, 14), [0.058, 0.0, 0.01], [HP, 0, 0], 0x5a6470], [C(0.024, 0.024, 0.01, 14), [0.058, 0, -0.05], [HP, 0, 0], ye], [Sp(0.022), [0.058, 0, 0.07], null, 0x5a6470],
      [C(0.004, 0.004, 0.06, 6), [0.04, -0.02, -0.07], [HP * 0.8, 0, 0.5], dk],
      [B(0.07, 0.004, 0.05), [0, 0.0365, -0.02], null, 0x1a1d22], [B(0.012, 0.012, 0.004), [0.028, 0.035, 0.07], null, 0xc0392b]
    ], [[B(0.05, 0.002, 0.03), [0, 0.039, -0.02], null, [0.25, 1.0, 1.4]], [B(0.003, 0.003, 0.03), [0.058, 0.023, 0.01], null, G]]));
    var mz = new THREE.Object3D(); mz.position.set(0, -0.004, -0.245); g.add(mz);
    return { group: g, muzzle: mz, rot: [0.03, 0.12, 0], pos: [0, 0, 0] };
  }
  // Öppen magnetflaska: två skenor, tre spolringar och en synlig plasmacell; platt bandklinga ur en slits.
  function hiltParts(cu, G) {
    var dk = 0x23242b, st = 0x8a909a;
    return [[
      [B(0.008, 0.2, 0.022), [0.024, -0.105, 0], null, st], [B(0.008, 0.2, 0.022), [-0.024, -0.105, 0], null, st],
      [T(0.027, 0.0065, 0, 20), [0, -0.035, 0], [HP, 0, 0], cu], [T(0.027, 0.0065, 0, 20), [0, -0.105, 0], [HP, 0, 0], cu], [T(0.027, 0.0065, 0, 20), [0, -0.175, 0], [HP, 0, 0], cu],
      [B(0.074, 0.014, 0.026), [0, -0.004, 0], null, dk],
      [B(0.012, 0.1, 0.03), [-0.046, -0.04, 0], [0, 0, -0.22], st],
      [C(0.024, 0.02, 0.02, 14), [0, -0.213, 0], null, dk],
      [C(0.0175, 0.0175, 0.105, 12), [0, -0.275, 0], null, dk],
      [C(0.0195, 0.0195, 0.008, 12), [0, -0.245, 0], null, st], [C(0.0195, 0.0195, 0.008, 12), [0, -0.275, 0], null, st], [C(0.0195, 0.0195, 0.008, 12), [0, -0.305, 0], null, st],
      [C(0.023, 0.016, 0.018, 12), [0, -0.336, 0], null, st]
    ], [
      [C(0.0105, 0.0105, 0.15, 10), [0, -0.105, 0], null, G],
      [B(0.05, 0.004, 0.008), [0, 0.0035, 0], null, G],
      [Sp(0.006), [0, -0.347, 0], null, G]
    ]];
  }
  function mkBlade() {
    var hp = hiltParts(0xb87333, [0.45, 1.5, 1.7]), g = build2(hp[0], hp[1]), bl = null;
    try { if (HR.fx && HR.fx.blade) { bl = HR.fx.blade({ color: 0x5cf2ff, length: 0.95, width: 0.06 }); g.add(bl.object); } } catch (e) { bl = null; }
    return { group: g, blade: bl, rot: [-0.62, 0.0, 0.2], pos: [0.02, 0.15, -0.05] };
  }
  var MK = { gruvlaser: mkLaser, skanner: mkScanner, fabrikatorn: mkFab, plasmaklinga: mkBlade };
  function model(id) {
    if (models[id]) return models[id]; if (!MK[id] || !swingG) return null;
    var m = MK[id](); m.group.rotation.set(m.rot[0], m.rot[1], m.rot[2]); m.group.position.set(m.pos[0], m.pos[1], m.pos[2]); m.group.visible = false;
    swingG.add(m.group); models[id] = m; return m;
  }
  function initVM() {
    vm = new THREE.Group(); vm.name = 'tools:vm'; vm.visible = false; vm.scale.setScalar(VM_SCALE);
    holder = new THREE.Group(); swingG = new THREE.Group(); vm.add(holder); holder.add(swingG);
    HR.camera.add(vm);
    light = new THREE.PointLight(0x5cf2ff, 0, 7, 1.6); HR.scene.add(light);
    layoutVM();
  }
  var vmBase = new THREE.Vector3();
  function layoutVM() {
    if (!vm) return; var cam = HR.camera, hh = Math.tan(cam.fov * Math.PI / 360) * VM_DEPTH, hw = hh * cam.aspect;
    var portrait = cam.aspect < 1;
    vmBase.set(portrait ? hw * 0.52 : Math.min(hw * 0.5, hh * 0.92), portrait ? -hh * 0.33 : -hh * 0.56, -VM_DEPTH);
  }

  // ============================== DOM ==============================
  var ui = {}, hintT = 0;
  function initDOM() {
    var el = HR.ui.el, st = document.createElement('style');
    st.textContent = [
      '.tools-ui{position:absolute;inset:0;pointer-events:none;display:none}',
      '.tools-ui.on{display:block}',
      '.tools-strip{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(12px + var(--sab));display:flex;gap:6px;padding:7px;border-radius:16px;background:linear-gradient(180deg,rgba(20,28,44,.82),rgba(6,9,16,.9));border:1px solid rgba(143,190,255,.22);box-shadow:0 10px 30px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.06);pointer-events:none}',
      '.tools-slot{position:relative;pointer-events:auto;width:62px;height:62px;padding:0;border-radius:11px;border:1px solid var(--line);background:rgba(255,255,255,.035);color:var(--text);cursor:pointer;',
      ' font:700 8.5px/1 var(--f-display);letter-spacing:.08em;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;transition:transform .12s,border-color .12s,background .12s}',
      '.tools-slot .ti{display:block;width:28px;height:28px}.tools-slot .ti svg{width:100%;height:100%}',
      '.tools-slot kbd{position:absolute;left:5px;top:4px;font:600 9px/1 var(--f-mono);color:var(--dim)}',
      '.tools-slot .tp{display:flex;gap:3px;height:3px}.tools-slot .tp u{width:9px;height:3px;border-radius:2px;background:rgba(233,230,220,.18)}.tools-slot .tp u.f{background:var(--cold);box-shadow:0 0 6px var(--cold)}',
      '.tools-slot.on{border-color:var(--signal);color:var(--signal);background:rgba(255,179,71,.17);transform:translateY(-6px);box-shadow:0 6px 18px rgba(255,179,71,.28)}',
      '.tools-slot.on kbd{color:var(--signal)}',
      '.tools-slot.passive.on{border-color:rgba(143,227,162,.6);color:var(--ok);background:rgba(143,227,162,.08);transform:none;box-shadow:none}',
      '.tools-slot.passive.on kbd{color:var(--ok)}',
      '.tools-slot.locked{opacity:.34;border-style:dashed}',
      '.tools-slot.bench{margin-left:8px;border-color:rgba(127,214,255,.45);color:var(--cold)}',
      '.tools-slot i{position:absolute;left:6px;right:6px;bottom:2px;height:3px;border-radius:2px;background:rgba(233,230,220,.15);overflow:hidden}',
      '.tools-slot i b{display:block;height:100%;width:100%;background:var(--cold);transform-origin:0 50%}',
      'body.touch .tools-slot kbd{display:none} body.touch .tools-slot{width:48px;height:48px;font-size:7.5px;gap:2px} body.touch .tools-slot .ti{width:21px;height:21px} body.touch .tools-slot .tp u{width:7px} body.touch .tools-slot.on{transform:none}',
      'body.touch .tools-strip{display:grid;grid-template-columns:48px 48px;gap:4px;padding:5px;left:auto;transform:none;right:calc(6px + var(--sar));bottom:auto;top:calc(160px + var(--sat))} body.touch .tools-slot.bench{margin-left:0}',
      'body.walk:not(.touch) #bubble{bottom:calc(104px + var(--sab))}',
      '.tools-ui.duel .tools-strip,.tools-ui.duel .tools-read{display:none}',
      'body.touch .tools-duel{top:calc(168px + var(--sat))}',
      '.tools-read{position:absolute;right:calc(14px + var(--sar));top:calc(70px + var(--sat));max-width:min(300px,calc(100% - 28px));padding:7px 11px 8px;border-radius:10px;background:var(--glass);border:1px solid var(--line);',
      ' font:400 12.5px/1.35 var(--f-body);color:var(--text);opacity:0;transition:opacity .35s;text-align:right;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}',
      '.tools-read.on{opacity:1}',
      '.tools-read b{display:block;font:700 11px/1.2 var(--f-display);letter-spacing:.12em;color:var(--signal);text-transform:uppercase;margin-bottom:2px}',
      'body.touch .tools-read{top:calc(172px + var(--sat));right:calc(108px + var(--sar));max-width:min(270px,calc(100% - 120px))}',
      '.tools-aim{position:absolute;left:50%;bottom:calc(50% + 12px);transform:translateX(-50%);width:max-content;max-width:min(300px,calc(100% - 40px));text-align:center;font:600 11px/1.3 var(--f-mono);color:var(--text);',
      ' text-shadow:0 1px 4px #000,0 0 10px rgba(0,0,0,.9);opacity:0;transition:opacity .15s}',
      '.tools-aim.on{opacity:1}',
      '.tools-aim span{display:block;font-weight:400;font-size:10.5px;color:var(--signal)}',
      '.tools-aim.far span{color:var(--dim)}',
      '.tools-fuel{position:absolute;left:calc(50% + 44px);top:calc(50% - 24px);width:6px;height:48px;border-radius:3px;border:1px solid rgba(233,230,220,.5);background:rgba(4,6,12,.5);overflow:hidden;opacity:0;transition:opacity .3s}',
      '.tools-fuel.on{opacity:1}',
      '.tools-fuel b{position:absolute;left:0;right:0;bottom:0;height:100%;background:var(--cold);transform-origin:50% 100%}',
      '.tools-fuel.low b{background:var(--warn)}',
      '#tUse{right:calc(178px + var(--sar));bottom:calc(22px + var(--sab));width:64px;height:64px;font-size:10px;border-color:rgba(255,179,71,.7)}',
      '.tools-duel{position:absolute;left:50%;top:21%;transform:translateX(-50%);width:min(330px,calc(100% - 24px));text-align:center;display:none;padding:8px 12px 9px;border-radius:12px;background:var(--glass);border:1px solid var(--line)}',
      '.tools-duel.on{display:block}',
      '.tools-duel .sc{font:600 11px/1.2 var(--f-mono);color:var(--dim);letter-spacing:.06em;display:flex;justify-content:center;gap:16px}',
      '.tools-duel .sc b{color:var(--ok);letter-spacing:.2em} .tools-duel .sc b.r{color:var(--warn)}',
      '.tools-duel .cue{font:700 17px/1.25 var(--f-display);letter-spacing:.08em;color:var(--text);margin-top:5px;min-height:1.25em}',
      '.tools-duel .cue.block{color:#fff;text-shadow:0 0 12px var(--warn)} .tools-duel .cue.go{color:var(--ok)} .tools-duel .cue.bad{color:var(--warn)}',
      '.tools-ring{position:absolute;left:50%;top:50%;width:64px;height:64px;margin:-32px 0 0 -32px;border-radius:50%;border:3px solid var(--warn);opacity:0;will-change:transform}',
      '.tools-ring.now{border-color:#fff;box-shadow:0 0 18px #fff}',
      '.tools-ringc{position:absolute;left:50%;top:50%;width:64px;height:64px;margin:-32px 0 0 -32px;border-radius:50%;border:1.5px solid rgba(233,230,220,.55);opacity:0}',
      '.tools-hurt{position:absolute;inset:0;background:radial-gradient(ellipse at center,rgba(255,107,94,0) 45%,rgba(255,107,94,.5) 100%);opacity:0;transition:opacity .5s}',
      '.tools-hurt.on{opacity:1;transition:none}',
      '.tools-parry{position:absolute;inset:0;background:radial-gradient(ellipse at center,rgba(220,250,255,.55) 0%,rgba(92,242,255,.18) 40%,rgba(92,242,255,0) 70%);opacity:0}',
      '.tools-parry.on{animation:tools-parry .32s ease-out}',
      '@keyframes tools-parry{0%{opacity:1}100%{opacity:0}}',
      '.tools-heat{position:absolute;right:calc(50% + 40px);top:calc(50% - 24px);width:6px;height:48px;border-radius:3px;border:1px solid rgba(233,230,220,.5);background:rgba(4,6,12,.5);overflow:hidden;opacity:0;transition:opacity .3s}',
      '.tools-heat.on{opacity:1}',
      '.tools-heat b{position:absolute;left:0;right:0;bottom:0;height:100%;background:linear-gradient(0deg,#8fe3a2,#ffb347 70%,#ff5e4e);transform-origin:50% 100%;transform:scaleY(0)}',
      '.tools-heat.hot{border-color:#ff5e4e;box-shadow:0 0 8px rgba(255,94,78,.6)}',
      '@media (max-height:480px){body.touch .tools-strip{display:flex;flex-direction:row;top:auto;bottom:calc(114px + var(--sab));right:calc(10px + var(--sar))}',
      ' body.touch .tools-read{top:auto;right:calc(10px + var(--sar));bottom:calc(164px + var(--sab))} body.touch .tools-duel,.tools-duel{top:calc(64px + var(--sat));padding:5px 10px 6px} .tools-duel .cue{font-size:14px;margin-top:2px}}'
    ].join('\n');
    document.head.appendChild(st);
    ui.root = el('div', { class: 'tools-ui' });
    ui.hurt = el('div', { class: 'tools-hurt' });
    ui.strip = el('div', { class: 'tools-strip', role: 'toolbar', 'aria-label': 'Verktyg' });
    ui.read = el('div', { class: 'tools-read', help: 'Visar vilket verktyg du håller och vad skannern senast hittade.' });
    ui.aim = el('div', { class: 'tools-aim', help: 'Namnet på det du siktar på och vilket verktyg som biter på det.' });
    ui.fuelB = el('b'); ui.fuel = el('div', { class: 'tools-fuel', help: 'Jetpackens bränsle. Laddas när du står på marken.' }, [ui.fuelB]);
    ui.ringc = el('div', { class: 'tools-ringc' }); ui.ring = el('div', { class: 'tools-ring' });
    ui.dScore = el('div', { class: 'sc' }); ui.dCue = el('div', { class: 'cue' });
    ui.duel = el('div', { class: 'tools-duel', help: 'Träningsduellen: ställningen och vad du ska göra just nu.' }, [ui.dScore, ui.dCue]);
    ui.heatB = el('b'); ui.heat = el('div', { class: 'tools-heat', help: 'Gruvlaserns värme. Blir den röd överhettas lasern och måste ventilera.' }, [ui.heatB]);
    ui.parry = el('div', { class: 'tools-parry' });
    [ui.hurt, ui.parry, ui.ringc, ui.ring, ui.aim, ui.fuel, ui.heat, ui.duel, ui.read, ui.strip].forEach(function (n) { ui.root.appendChild(n); });
    ui.use = el('div', { class: 'tbtn', id: 'tUse', text: 'ANVÄND', help: 'Använder verktyget du håller: hugg, bränn, skanna eller bygg.' });
    ui.use.addEventListener('pointerdown', function (e) { e.preventDefault(); ui.use.classList.add('on'); try { ui.use.setPointerCapture(e.pointerId); } catch (x) {} use(true); });
    var up = function () { if (!ui.use.classList.contains('on')) return; ui.use.classList.remove('on'); use(false); };
    ui.use.addEventListener('pointerup', up); ui.use.addEventListener('pointercancel', up); ui.use.addEventListener('lostpointercapture', up);
    ui.root.appendChild(ui.use);
    HR.ui.touch.appendChild(ui.root);
  }
  function buildStrip() {
    if (!ui.strip) return; var el = HR.ui.el; ui.strip.innerHTML = ''; ui.slots = {}; ui.jetBar = null;
    ORDER.forEach(function (id, i) {
      var d = DEF[id], mine = !!owned[id], k = lvl(id);
      var kids = [el('kbd', { text: String(i + 1) }), el('span', { class: 'ti', html: icon(id) }), el('span', { class: 'tn', text: d.short })];
      if (UP[id]) kids.push(el('span', { class: 'tp', html: [1, 2, 3].map(function (n) { return '<u class="' + (n <= k ? 'f' : '') + '"></u>'; }).join('') }));
      if (id === 'jetpack' && mine) { ui.jetBar = el('b'); kids.push(el('i', null, [ui.jetBar])); }
      var b = el('button', { class: 'tools-slot' + (d.hand ? '' : ' passive') + (mine ? '' : ' locked'), type: 'button', 'aria-label': nameOf(id) + (mine ? '' : ' (inte byggd)'),
        help: nameOf(id) + ': ' + (mine ? d.hint + (UP[id] ? ' Nivå ' + k + ' av 3, uppgraderas vid verktygsbänken.' : '') : 'Inte byggd än. Bygg den vid verktygsbänken i verkstaden.') }, kids);
      b.addEventListener('click', function () {
        if (document.body.classList.contains('helpmode')) return;
        if (!owned[id]) { toast(nameOf(id) + ': bygg den vid verktygsbänken i verkstaden.', 'warn'); return; }
        equip(d.hand && cur === id ? null : id);
      });
      ui.strip.appendChild(b); ui.slots[id] = b;
    });
    var wb = el('button', { class: 'tools-slot bench', type: 'button', 'aria-label': 'Verktygsbänk', help: 'Verktygsbänken: bygg och uppgradera verktyg. Du måste stå vid bänken i skeppets verkstad.' },
      [el('span', { class: 'ti', html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10h18M5 10v10M19 10v10M5 15h14M8 7l3-3 2 2-3 3M14 4h4v3"/></svg>' }), el('span', { class: 'tn', text: 'BÄNK' })]);
    wb.addEventListener('click', function () {
      if (document.body.classList.contains('helpmode')) return;
      if (HR.build && HR.build.atWorkbench && HR.workbench) HR.workbench.open(); else toast('Verktygsbänken står i verkstaden ombord på skeppet.');
    });
    ui.strip.appendChild(wb);
    markStrip();
  }
  function markStrip() {
    if (!ui.slots) return;
    for (var id in ui.slots) ui.slots[id].classList.toggle('on', id === 'jetpack' ? jetOn : id === 'oversattare' ? true : (pending !== undefined ? pending : cur) === id);
  }
  function readout(title, text, secs) {
    if (!ui.read) return; ui.read.innerHTML = ''; ui.read.appendChild(HR.ui.el('b', { text: title })); ui.read.appendChild(document.createTextNode(text || ''));
    ui.read.classList.add('on'); hintT = secs || 4;
  }

  // ============================== välj och använd ==============================
  function equip(id) {
    if (id === undefined) id = null;
    if (id && !DEF[id]) { var alias = { laser: 'gruvlaser', scanner: 'skanner', fabricator: 'fabrikatorn', blade: 'plasmaklinga', translator: 'oversattare' }; id = alias[id] || id; if (!DEF[id]) return false; }
    if (duel && duel.active && id !== 'plasmaklinga') { toast('Duellen pågår. Klingan stannar i handen.'); return false; }
    if (id && !has(id)) { toast(nameOf(id) + ' har du inte byggt ännu.', 'warn'); return false; }
    if (id === 'jetpack') { jetOn = !jetOn; HR.save.set('tools.jet', jetOn); markStrip(); readout('Jetpack ' + (jetOn ? 'på' : 'av'), jetOn ? DEF.jetpack.hint : 'Avstängd. Välj den igen för att slå på.'); blip('click'); return true; }
    if (id === 'oversattare') { readout('Översättaren', DEF.oversattare.hint); return true; }
    var now = pending !== undefined ? pending : cur; if (id === now) return true;
    pending = id; useHeld = false; pulseT = 0; stopContinuous();
    var m = cur && models[cur]; if (m && m.blade) { m.blade.retract(); HR.bus.emit('tools:hum', { id: 'plasmaklinga', level: 0, on: false }); }
    markStrip(); blip('click');
    if (id) readout(nameOf(id), DEF[id].hint); else readout('Tom hand', 'Välj ett verktyg i raden.', 2);
    HR.save.set('tools.cur', id);
    return true;
  }
  function finishSwap() {
    var old = cur && models[cur]; if (old) { old.group.visible = false; if (old.blade) old.blade.setExtended(0); }
    cur = pending; pending = undefined; swing.active = false; swingG.rotation.set(0, 0, 0); swingG.position.set(0, 0, 0);
    var m = cur ? model(cur) : null; if (m) { m.group.visible = true; if (m.blade) { m.blade.setExtended(0); m.blade.extend(); HR.bus.emit('tools:hum', { id: 'plasmaklinga', level: 0.45, on: true }); } }
    markStrip(); HR.bus.emit('tool:equip', { id: cur });
  }
  function cycle(dir) {
    var hand = ORDER.filter(function (id) { return DEF[id].hand && owned[id]; }); if (!hand.length) return;
    var now = pending !== undefined ? pending : cur, i = hand.indexOf(now);
    equip(hand[(i + dir + hand.length * 2 + (i < 0 && dir < 0 ? 1 : 0)) % hand.length]);
  }
  function canAct() { var S = HR.state; return S.started && S.mode === 'walk' && S.control && !S.modal && !!place(); }
  function use(down) {
    down = !!down;
    if (!down) { useHeld = false; return; }
    if (!canAct()) return;
    var was = useHeld; useHeld = true; if (was) return;
    pressed();
  }
  function pressed() {
    if (pending !== undefined) return;
    if (duel && duel.active) { startSwing(); duelPress(); return; }
    if (!cur) { readout('Tom hand', HR.isTouch ? 'Välj ett verktyg i raden till höger.' : 'Välj ett verktyg med 1–6 eller mushjulet.', 3); return; }
    setRay(); castTargets(null, HR.isTouch ? 0.25 : 0.08, AIM_RANGE, aim);
    var tgt = aim.target;
    if (cur === 'plasmaklinga') { startSwing(); HR.bus.emit('tool:use', { id: cur, target: tgt && aim.dist <= DEF[cur].range ? tgt : null }); return; }
    if (cur === 'skanner') { doScan(); return; }
    if (cur === 'fabrikatorn') {
      var weld = tgt && tgt.kinds && tgt.kinds.indexOf('weld') >= 0 && aim.dist <= DEF.fabrikatorn.range;
      HR.bus.emit('tool:use', { id: cur, target: weld ? tgt : null }); lastHitT = weld ? tgt : null;
      if (!weld) { useHeld = false; openBuild(); }
      return;
    }
    if (cur === 'gruvlaser') { lastHitT = tgt && tgt.kinds && tgt.kinds.indexOf('mine') >= 0 && aim.dist <= DEF.gruvlaser.range ? tgt : null; HR.bus.emit('tool:use', { id: cur, target: lastHitT }); }
  }

  // ---- kontinuerliga strålar (gruvlaser, svets)
  var beams = {}, sparkLoop = null, sparkCol = 0, beamPow = 0, lastHitT = null;
  function getBeam(id) {
    if (beams[id] !== undefined) return beams[id];
    var b = null; try { if (HR.fx && HR.fx.beam) { b = HR.fx.beam({ color: DEF[id].color, width: id === 'gruvlaser' ? 0.07 : 0.035 }); b.object.visible = false; HR.scene.add(b.object); } } catch (e) { b = null; }
    beams[id] = b; return b;
  }
  function getSparks() {
    if (sparkLoop !== null) return sparkLoop || null;
    try { if (HR.fx && HR.fx.sparks) { sparkLoop = HR.fx.sparks(null, { loop: true, count: HR.lowPower ? 22 : 40, color: 0xffb347, speed: 2.6, life: 0.7 }); sparkLoop.object.visible = false; HR.scene.add(sparkLoop.object); } else sparkLoop = false; } catch (e) { sparkLoop = false; }
    return sparkLoop || null;
  }
  function stopContinuous() {
    for (var k in beams) if (beams[k]) beams[k].object.visible = false;
    if (sparkLoop) sparkLoop.object.visible = false; beamPow = 0;
  }
  function burst(worldPos, color, n) {
    try { if (HR.fx && HR.fx.sparks) HR.scene.add(HR.fx.sparks(worldPos, { count: n || 30, color: color, speed: 3.4, life: 0.8 }).object); } catch (e) {}
  }
  function updateBeam(dt, id) {
    var d = DEF[id], m = models[id], bm = getBeam(id), sp = getSparks();
    setRay(); castTargets(null, 0.05, d.range, aim);
    var tgt = aim.target, ok = !!(tgt && tgt.kinds && tgt.kinds.indexOf(d.kind) >= 0), end = d.range, solid = false;
    if (id === 'fabrikatorn') { if (!ok) { stopContinuous(); return false; } end = aim.dist; solid = true; }
    else { var w = castWorld(d.range); if (tgt && aim.dist <= w) { end = aim.dist; solid = true; } else { end = w; solid = w < d.range - 0.01; ok = false; tgt = null; } }
    beamPow = Math.min(1, beamPow + dt * 5);
    v1.set(ro.x + rd.x * end, ro.y + rd.y * end, ro.z + rd.z * end); localToWorld(v1, v2);        // v2 = träffpunkt (värld)
    if (m && m.muzzle) m.muzzle.getWorldPosition(v3); else v3.copy(HR.camera.position);
    if (bm) { bm.set(v3, v2); bm.setPower(beamPow * (0.85 + 0.15 * Math.sin(performance.now() * 0.03))); }
    if (sp) { sp.object.visible = solid; if (solid) { sp.object.position.copy(v2); var pl = place(); if (pl && pl.group) sp.object.quaternion.copy(pl.group.quaternion); } }
    light.color.setHex(d.color); light.intensity = solid ? 1.1 * beamPow : 0.35 * beamPow; light.position.copy(solid ? v2 : v3); if (solid) light.position.addScaledVector(v1.copy(v3).sub(v2).normalize(), 0.25);
    if (ok) {
      var pw = (id === 'gruvlaser' ? statOf(id, 'mineRate', 30) / 30 : statOf(id, 'buildSpeed', 1)) * powerMul(id);
      fire(tgt, id, d.kind, dt, pw * beamPow, end);
      if (tgt !== lastHitT) { HR.bus.emit('tool:use', { id: id, target: tgt }); lastHitT = tgt; }
    }
    return true;
  }

  // ---- gruvlaserns värme
  var heat = { k: 0, lock: false, vent: 0, warned: false, steam: null, shown: -1 };
  function ventLaser(manual) {
    if (heat.vent > 0) return;
    heat.vent = manual ? 1.0 : 1.6; heat.lock = true; stopContinuous(); useHeld = false;
    blip(manual ? 'click' : 'warn');
    if (!manual) { readout('Gruvlaser överhettad', 'Pipan ventilerar. Släpp avtryckaren en stund.', 3); HR.say && HR.say('Gruvlasern blev för varm och ventilerar. Korta skurar håller den sval längre.', { key: 'tools:overheat', tone: 'warn' }); }
    else readout('Gruvlaser', 'Ventilerar …', 1.5);
    HR.bus.emit('tools:heat', { id: 'gruvlaser', state: manual ? 'vent' : 'overheat' });
    try { if (HR.fx && HR.fx.steamVent && !heat.steam) { heat.steam = HR.fx.steamVent({ height: 0.5, rate: 2.4, color: 0xdde6ee }); HR.scene.add(heat.steam.object); } if (heat.steam) heat.steam.object.visible = true; } catch (e) { heat.steam = null; }
  }
  function updateHeat(dt, firing) {
    var m = models.gruvlaser;
    if (firing) heat.k = Math.min(1, heat.k + dt / (6 * (1 + 0.45 * lvl('gruvlaser'))));
    else heat.k = Math.max(0, heat.k - dt / (heat.vent > 0 ? 0.9 : 2.6));
    if (firing && heat.k >= 1) ventLaser(false);
    if (heat.vent > 0) { heat.vent -= dt; if (heat.vent <= 0) { heat.vent = 0; if (heat.steam) heat.steam.object.visible = false; } }
    if (heat.lock && heat.vent <= 0 && heat.k < 0.35) { heat.lock = false; blip('ok'); HR.bus.emit('tools:heat', { id: 'gruvlaser', state: 'ready' }); if (cur === 'gruvlaser') readout('Gruvlaser', 'Sval igen. Redo.', 1.5); }
    if (m) {
      var hk = heat.k * heat.k; if (m.heat) { m.heat.material.opacity = Math.min(1, hk * 1.2); m.heat.visible = hk > 0.01; }
      if (m.gauge) m.gauge.material.color.setRGB(0.3 + 1.2 * heat.k, 1.0 - 0.75 * heat.k, 0.5 - 0.4 * heat.k).multiplyScalar(heat.lock && (performance.now() / 160 | 0) % 2 ? 0.3 : 1);
      if (m.gauge) m.gauge.scale.x = 0.15 + 0.85 * heat.k;
      var vk = heat.vent > 0 ? Math.sin(Math.min(1, heat.vent / 1.6) * Math.PI) : 0;
      m.group.rotation.z = m.rot[2] + vk * 0.55; m.group.rotation.x = m.rot[0] + vk * 0.25;
      if (heat.steam && heat.steam.object.visible && m.muzzle) { m.muzzle.getWorldPosition(heat.steam.object.position); var pl = place(); if (pl && pl.group) heat.steam.object.quaternion.copy(pl.group.quaternion); }
    }
    if (ui.heat) { var hs = Math.round(heat.k * 40) / 40; if (hs !== heat.shown) { heat.shown = hs; ui.heatB.style.transform = 'scaleY(' + hs + ')'; ui.heat.classList.toggle('hot', heat.k > 0.7 || heat.lock); } ui.heat.classList.toggle('on', cur === 'gruvlaser' && (heat.k > 0.02 || heat.lock)); }
  }

  // ---- skannerns kontur: malm syns genom marken en stund
  var REV = [], revGeo = null;
  function revMat() {
    return new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uA: { value: 0 }, uT: { value: 0 }, uC: { value: new THREE.Color(0xffc24a) } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float uA; uniform float uT; uniform vec3 uC; varying vec3 vN; varying vec3 vV; varying vec3 vP;\n' +
        'void main(){ float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); float rim = smoothstep(0.55, 0.95, f); float band = smoothstep(0.08, 0.0, abs(fract(vP.y * 2.5 - uT * 1.4) - 0.5) - 0.38);' +
        ' float a = (rim * 0.9 + band * 0.25 * f + 0.04) * uA; gl_FragColor = vec4(uC * a * 1.4, a); }'
    });
  }
  function reveal(list) {
    if (!revGeo) revGeo = new THREE.IcosahedronGeometry(1, 2);
    for (var i = 0; i < list.length && i < 10; i++) {
      var r = REV[i]; if (!r) { r = REV[i] = { mesh: new THREE.Mesh(revGeo, revMat()), t: null, a: 0, age: 0 }; r.mesh.renderOrder = 9; r.mesh.frustumCulled = false; HR.scene.add(r.mesh); }
      r.t = list[i]; r.age = -i * 0.12; r.mesh.visible = true; r.mesh.material.uniforms.uC.value.setHex(list[i]._vein ? 0x5cf2ff : 0xffc24a);
    }
    for (; i < REV.length; i++) { REV[i].t = null; REV[i].mesh.visible = false; }
    if (list.length) HR.bus.emit('tools:reveal', { n: list.length });
  }
  function updateReveal(dt, t) {
    var p = place();
    for (var i = 0; i < REV.length; i++) {
      var r = REV[i]; if (!r.t) continue;
      r.age += dt; var tg = r.t;
      if (!p || tg.place !== p.id || r.age > 7 || tg.disabled) { r.t = null; r.mesh.visible = false; continue; }
      var a = r.age < 0 ? 0 : Math.min(1, r.age / 0.35) * Math.min(1, (7 - r.age) / 1.2);
      v1.set(tg.pos.x, tg.pos.y, tg.pos.z); localToWorld(v1, r.mesh.position); if (p.group) r.mesh.quaternion.copy(p.group.quaternion);
      r.mesh.scale.setScalar((tg.radius || 1) * (1.05 + 0.05 * Math.sin(t * 4 + i)) * (r.age < 0.35 ? 0.6 + r.age : 1));
      r.mesh.material.uniforms.uA.value = a; r.mesh.material.uniforms.uT.value = t;
    }
  }
  // dolda malmådror på planetytor: hittas bara med skannern
  var veins = {}, veinTex = null;
  function veinTexture() {
    if (veinTex) return veinTex;
    var c = document.createElement('canvas'); c.width = c.height = 256; var x = c.getContext('2d'), r = U.rng('veins');
    x.lineCap = 'round';
    function br(px, py, a, len, w, d) { if (d > 5 || len < 6) return; var nx = px + Math.cos(a) * len, ny = py + Math.sin(a) * len; x.lineWidth = w; x.beginPath(); x.moveTo(px, py); x.lineTo(nx, ny); x.stroke(); br(nx, ny, a + (r() - 0.5) * 1.1, len * 0.78, w * 0.72, d + 1); if (r() < 0.6) br(nx, ny, a + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.6), len * 0.6, w * 0.6, d + 1); }
    for (var k = 0; k < 2; k++) { x.strokeStyle = k ? 'rgba(200,255,255,0.95)' : 'rgba(60,200,255,0.45)'; for (var j = 0; j < 5; j++) br(128, 128, j * 1.26 + 0.3, k ? 34 : 40, k ? 3 : 9, 0); }
    var g = x.createRadialGradient(128, 128, 4, 128, 128, 120); g.addColorStop(0, 'rgba(120,230,255,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.globalCompositeOperation = 'lighter'; x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    veinTex = new THREE.CanvasTexture(c); return veinTex;
  }
  var VEIN_RES = [['iron-nickel', 'järn-nickel'], ['silicon', 'kisel']];
  function spawnVeins(p) {
    if (!p || !p.group || String(p.id).indexOf('surface:') !== 0 || !p.groundAt || veins[p.id]) return [];
    var w = HR.walk, out = [], r = U.rng(String(p.id) + ':veins'), list = veins[p.id] = [];
    for (var i = 0; i < 2; i++) {
      var a = w.yaw + (i ? 0.7 : -0.6) + (r() - 0.5) * 0.5, d = 9 + r() * 9, x = w.pos.x - Math.sin(a) * d, z = w.pos.z - Math.cos(a) * d, gy = null;
      try { gy = p.groundAt(x, z, w.pos.y + 5); } catch (e) { gy = null; }
      if (gy == null || !isFinite(gy) || Math.abs(gy - w.pos.y) > 6) continue;
      var res = VEIN_RES[i % VEIN_RES.length], nm = res[1];
      try { if (HR.inv && HR.inv.name) nm = String(HR.inv.name(res[0]) || nm).toLowerCase(); } catch (e2) {}
      var g = new THREE.Group(); g.position.set(x, gy + 0.03, z); g.visible = false;
      var dec = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: veinTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
      dec.rotation.x = -Math.PI / 2; dec.rotation.z = r() * 6.28; g.add(dec);
      var cm = new THREE.MeshStandardMaterial({ color: 0x3a6a8a, emissive: 0x2aa8e0, emissiveIntensity: 0.9, roughness: 0.25, metalness: 0.3, transparent: true, opacity: 0 });
      for (var k = 0; k < 3; k++) { var cr = new THREE.Mesh(new THREE.OctahedronGeometry(0.16 + r() * 0.12, 0), cm); cr.position.set((r() - 0.5) * 0.6, 0.08, (r() - 0.5) * 0.6); cr.scale.y = 1.8 + r(); cr.rotation.set((r() - 0.5) * 0.6, r() * 3, (r() - 0.5) * 0.6); g.add(cr); }
      p.group.add(g);
      var vn = { group: g, dec: dec, cm: cm, res: res[0], left: 3, prog: 0, fade: 0 };
      vn.t = HR.tools.addTarget({ place: p.id, pos: { x: x, y: gy + 0.5, z: z }, radius: 1.1, kinds: ['mine', 'scan'], label: 'Dold malmåder: ' + nm, hidden: true, _vein: true,
        onHit: function (inf) { var v = this._vn; if (!v || v.left <= 0 || (inf && inf.kind !== 'mine')) return; v.prog += (inf.dt || 0.3) * (inf.power || 1); if (v.prog >= 1) { v.prog = 0; v.left--; try { HR.inv.add(v.res, 3); } catch (e) {} burst(localToWorld(v1.set(this.pos.x, this.pos.y, this.pos.z), v2), 0x8fe8ff, 30); if (v.left <= 0) { this.disabled = true; toast('Ådran är tömd.', 'ok'); } } },
        onScan: function () { var v = this._vn; return v && v.left > 0 ? 'En åder under ytan, ungefär ' + v.left * 3 + ' kg kvar. Bryt den med gruvlasern.' : 'Tömd.'; } });
      vn.t._vn = vn; list.push(vn); out.push(vn.t);
    }
    return out;
  }
  function updateVeins(dt) {
    var p = place(), L = p && veins[p.id]; if (!L) return;
    for (var i = 0; i < L.length; i++) { var v = L[i]; if (v.t.hidden) continue; v.fade = Math.min(1, v.fade + dt / 0.8); v.group.visible = true; v.dec.material.opacity = v.fade * (v.left > 0 ? 0.9 : 0.25); v.cm.opacity = v.fade * (v.left > 0 ? 1 : 0.3); }
  }

  // ---- skanner
  var scanRing = null, scanT = -1, scanCd = 0, pingRing = null, pingT = -1, scanRes = { target: null, dist: 0, t: 0 };
  function doScan() {
    if (scanCd > 0) return; scanCd = 0.9;
    var p = place(), w = HR.walk, best = null, bd = 1e9, n = 0, i, t;
    var fresh = []; try { fresh = spawnVeins(p); } catch (e0) { fresh = []; }
    var rv = [];
    for (i = 0; i < targets.length; i++) { t = targets[i]; if (!t || t.disabled || !p || t.place !== p.id || !t.pos || !t.kinds || t.kinds.indexOf('mine') < 0) continue;
      if (Math.hypot(t.pos.x - w.pos.x, t.pos.z - w.pos.z) > DEF.skanner.range) continue; if (t.hidden) t.hidden = false; rv.push(t); }
    reveal(rv);
    if (fresh.length) { HR.say && HR.say('Skannern hittade dolda malmådror under ytan. Konturerna visar var – bryt dem med gruvlasern.', { key: 'tools:veins', tone: 'science' }); }
    setRay(); castTargets(null, 0.3, DEF.skanner.range, scanRes);
    for (i = 0; i < targets.length; i++) {
      t = targets[i]; if (!t || t.disabled || t.hidden || !p || t.place !== p.id || !t.pos) continue;
      var d = Math.hypot(t.pos.x - w.pos.x, t.pos.y - (w.pos.y + 1), t.pos.z - w.pos.z) - (t.radius || 1); if (d > DEF.skanner.range) continue;
      n++; if (d < bd) { bd = d; best = t; }
    }
    if (scanRes.target) { best = scanRes.target; bd = scanRes.dist; }
    try {
      if (HR.fx && HR.fx.holoRing) {
        if (!scanRing) { scanRing = HR.fx.holoRing(1, { color: 0x4fb3ff, width: 0.05 }); HR.scene.add(scanRing.object); }
        if (!pingRing) { pingRing = HR.fx.holoRing(1, { color: 0x8fe3a2, width: 0.12 }); HR.scene.add(pingRing.object); }
      }
    } catch (e) {}
    scanT = 0; blip('ping');
    var text;
    if (!best) { text = 'Inget att läsa av inom ' + DEF.skanner.range + ' m.'; pingT = -1; if (pingRing) pingRing.object.visible = false; }
    else {
      var extra = ''; try { if (best.onScan) extra = best.onScan() || ''; } catch (err) { extra = ''; }
      text = (best.label || 'Okänt föremål') + ' · ' + Math.max(0, Math.round(bd)) + ' m' + (extra ? '. ' + extra : '') + (n > 1 ? ' (+' + (n - 1) + ' till i närheten)' : '');
      pingT = 0; v1.set(best.pos.x, best.pos.y, best.pos.z); if (pingRing) { localToWorld(v1, pingRing.object.position); pingRing.object.scale.setScalar(Math.max(0.5, (best.radius || 1) * 1.15)); if (p && p.group) pingRing.object.quaternion.copy(p.group.quaternion); }
      if (best.kinds && best.kinds.indexOf('scan') >= 0) { setRay(); fire(best, 'skanner', 'scan', 0, 1, Math.max(0, bd)); }
    }
    readout('Handskanner', text, 7); toast(text, best ? 'science' : null);
    HR.bus.emit('tool:use', { id: 'skanner', target: best || null }); HR.bus.emit('tools:scan', { target: best || null, text: text });
  }
  function updateScan(dt) {
    if (scanCd > 0) scanCd -= dt;
    if (scanT >= 0 && scanRing) {
      scanT += dt; var k = scanT / 1.3, o = scanRing.object, p = place(), w = HR.walk;
      if (k >= 1 || !p) { scanT = -1; o.visible = false; }
      else { o.visible = true; v1.set(w.pos.x, w.pos.y + 0.12, w.pos.z); localToWorld(v1, o.position); if (p.group) o.quaternion.copy(p.group.quaternion); o.scale.setScalar(0.4 + k * k * 26); }
    }
    if (pingT >= 0 && pingRing) { pingT += dt; var po = pingRing.object; if (pingT > 4 || !place()) { pingT = -1; po.visible = false; } else { po.visible = true; po.rotation.y += dt * 1.5; } }
  }

  // ---- fabrikatorn: bygglista + holo-förhandsvisning
  var preview = null;
  function clearPreview() { if (!preview) return; preview.parts.forEach(function (e) { try { e.dispose(); } catch (x) {} }); if (preview.group.parent) preview.group.parent.remove(preview.group); preview = null; }
  function openBuild() {
    var p = place(), w = HR.walk;
    if (p && p.group && HR.fx && HR.fx.hologram) {
      try {
        clearPreview(); setRay();
        var d = Math.min(2.6, castWorld(2.6)), x = ro.x + rd.x * d, z = ro.z + rd.z * d, gy = null;
        try { gy = p.groundAt ? p.groundAt(x, z, w.pos.y + 0.6) : null; } catch (e) {}
        if (gy == null || !isFinite(gy) || Math.abs(gy - w.pos.y) > 2) gy = w.pos.y;
        var g = new THREE.Group(), parts = [];
        var h = HR.fx.hologram(new THREE.OctahedronGeometry(0.22, 0), { color: 0xffd23f, scan: 1 }); h.object.position.y = 0.75; g.add(h.object); parts.push(h);
        var fr = HR.fx.hologram(new THREE.BoxGeometry(0.62, 0.62, 0.62), { color: 0xffd23f, opacity: 0.35 }); fr.object.position.y = 0.75; g.add(fr.object); parts.push(fr);
        if (HR.fx.holoRing) { var rg = HR.fx.holoRing(0.55, { color: 0xffd23f }); rg.object.position.y = 0.03; g.add(rg.object); parts.push(rg); }
        g.position.set(x, gy, z); p.group.add(g); preview = { group: g, parts: parts, spin: h.object, place: p.id };
      } catch (err) { preview = null; }
    }
    blip('open');
    try { if (HR.build && HR.build.open) HR.build.open(); else toast('Bygglistan finns inte här.', 'warn'); } catch (err2) { HR.fail('tools.build.open', err2); }
  }

  // ---- klingans hugg
  var swing = { active: false, i: 0, t: 0, hit: false, back: 0 }, swingN = 0;
  var SW = [   // [rz0, rz1, rx0, rx1, px, py]  i modellrum kring handen
    [-0.55, 1.75, 0.25, -0.75, -0.22, 0.02],
    [1.55, -0.75, -0.55, -0.25, -0.2, -0.05],
    [0.25, 0.45, 0.85, -1.35, -0.14, 0.08]
  ];
  function startSwing() {
    var m = models.plasmaklinga; if (!m) return;
    if (swing.active && swing.t < 0.24) return;
    swing.active = true; swing.i = swingN % 3; swingN++; swing.t = 0; swing.hit = false;
    HR.bus.emit('tools:hum', { id: 'plasmaklinga', level: 1, on: true });
  }
  function updateSwing(dt) {
    if (!swing.active) { if (useHeld && cur === 'plasmaklinga' && !(duel && duel.active) && pending === undefined) startSwing(); return; }
    var a = SW[swing.i], D = 0.3, R = 0.22; swing.t += dt;
    var k = Math.min(1, swing.t / D), e = k * k * (3 - 2 * k), back = swing.t > D ? Math.min(1, (swing.t - D) / R) : 0, f = 1 - back * back * (3 - 2 * back);
    var inn = Math.min(1, swing.t / 0.07);
    swingG.rotation.z = (a[0] * (1 - e) + a[1] * e) * f * inn; swingG.rotation.x = (a[2] * (1 - e) + a[3] * e) * f * inn;
    swingG.position.x = a[4] * Math.sin(Math.PI * Math.min(1, swing.t / (D + R))); swingG.position.y = a[5] * Math.sin(Math.PI * k) * f;
    if (!swing.hit && k >= 0.5) {
      swing.hit = true;
      if (!(duel && duel.active)) {
        setRay(); castTargets('blade', 0.4, DEF.plasmaklinga.range, aim);
        if (aim.target) {
          fire(aim.target, 'plasmaklinga', 'blade', 0.35, statOf('plasmaklinga', 'cut', 5) * powerMul('plasmaklinga'), aim.dist);
          v1.set(ro.x + rd.x * aim.dist, ro.y + rd.y * aim.dist, ro.z + rd.z * aim.dist); burst(localToWorld(v1, v2), 0x9ff4ff, 34);
          HR.post.params.shake = Math.max(HR.post.params.shake, 0.5); blip('tick');
        }
      }
    }
    if (swing.t >= D + R) { swing.active = false; swingG.rotation.set(0, 0, 0); swingG.position.set(0, 0, 0); if (useHeld && cur === 'plasmaklinga' && !(duel && duel.active)) startSwing(); }
  }

  // ============================== jetpack ==============================
  var jetGlow = null;
  function updateJet(dt, active) {
    var w = HR.walk, p = place(), was = jetThrust; jetThrust = false;
    if (active && p && owned.jetpack && jetOn) {
      var g = p.gravity == null ? 9.8 : p.gravity, jump = jumpKey || jumpBtn;
      if (g > 0) {
        if (speedMulMine) { w.speedMul = 1; speedMulMine = false; }
        airT = w.grounded ? 0 : airT + dt;
        if (fuel <= 0) jetDry = true; if (jetDry && (!jump || fuel > 0.3)) jetDry = false;
        if (jump && !w.grounded && airT > 0.16 && fuel > 0 && !jetDry) {
          jetThrust = true; fuel = Math.max(0, fuel - dt / (3.4 * (1 + 0.35 * lvl('jetpack'))));
          w.vel.y += (g + 8.5) * dt; var top = 3.2 + statOf('jetpack', 'jumpBoost', 2.5); if (w.vel.y > top) w.vel.y = top;
        } else fuel = Math.min(1, fuel + dt / (w.grounded ? 2.2 : 10));
      } else {
        fuel = Math.min(1, fuel + dt / 2.2);
        if (w.speedMul === 1 || w.speedMul == null) { w.speedMul = 1.7; speedMulMine = true; }
      }
    } else { fuel = Math.min(1, fuel + dt / 2.2); if (speedMulMine && w) { w.speedMul = 1; speedMulMine = false; } }
    if (jetThrust !== was) { HR.bus.emit('tools:jet', { on: jetThrust }); if (jetThrust) HR.say && HR.say('Jetpacken bär dig så länge bränslet räcker. Det laddas igen när du står på marken.', { key: 'tools:jet', tone: 'info' }); }
    if (jetThrust) {
      if (!jetGlow && HR.fx && HR.fx.glow) { try { jetGlow = HR.fx.glow({ color: 0x66d9ff, size: 1.1, opacity: 0.9 }); HR.scene.add(jetGlow); } catch (e) { jetGlow = null; } }
      if (jetGlow) { jetGlow.visible = true; v1.set(w.pos.x + Math.sin(w.yaw) * 0.25, w.pos.y + 0.55, w.pos.z + Math.cos(w.yaw) * 0.25); localToWorld(v1, jetGlow.position); var s = 0.9 + Math.random() * 0.4; jetGlow.scale.set(s, s, 1); }
      HR.post.params.shake = Math.max(HR.post.params.shake, 0.22);
    } else if (jetGlow) jetGlow.visible = false;
  }

  // ============================== träningsduell ==============================
  var duel = null;
  function mkDrone() {
    var hp = hiltParts(0x8a6a3a, [1.7, 0.75, 0.25]), root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    var dk = 0x2c3038, pl = 0x8f98a3, ye = 0xd8a92a;
    body.add(build2([
      [Sp(0.27), [0, 0, 0], null, 0x59616c, [1, 0.82, 1]],
      [T(0.34, 0.028, 0, 30), [0, -0.02, 0], [HP, 0, 0], ye],
      [B(0.3, 0.11, 0.08), [0, 0.05, 0.215], null, dk],
      [C(0.1, 0.16, 0.14, 16), [0, -0.25, 0], null, dk], [C(0.05, 0.09, 0.07, 14), [0, -0.345, 0], null, pl],
      [B(0.03, 0.2, 0.14), [0.12, 0.27, -0.06], [0.25, 0, -0.2], pl], [B(0.03, 0.2, 0.14), [-0.12, 0.27, -0.06], [0.25, 0, 0.2], pl],
      [Sp(0.075), [0.36, 0, 0.04], null, dk], [Sp(0.055), [-0.36, 0, 0.04], null, dk],
      [B(0.05, 0.04, 0.16), [-0.37, -0.02, 0.12], null, pl]
    ], [
      [B(0.24, 0.012, 0.004), [0, 0.085, 0.257], null, [1.5, 0.9, 0.3]],
      [C(0.045, 0.045, 0.004, 14), [0, -0.382, 0], null, [0.5, 1.2, 1.7]]
    ]));
    var eyeM = new THREE.MeshBasicMaterial({ color: 0x7fd6ff, fog: false }), eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10), eyeM); eye.position.set(0, 0.04, 0.262); eye.scale.z = 0.5; body.add(eye);
    var arm = new THREE.Group(); arm.position.set(0.36, 0, 0.04); body.add(arm);
    var fore = build2([[C(0.03, 0.024, 0.3, 10), [0, 0, 0.15], [HP, 0, 0], pl], [Sp(0.045), [0, 0, 0.31], null, dk]], null); arm.add(fore);
    var hand = new THREE.Group(); hand.position.set(0, 0, 0.31); arm.add(hand);
    var hilt = build2(hp[0], hp[1]); hilt.position.y = 0.2; hand.add(hilt);
    var bl = null; try { if (HR.fx && HR.fx.blade) { bl = HR.fx.blade({ color: 0xff9a3a, length: 0.9, width: 0.06 }); hilt.add(bl.object); } } catch (e) { bl = null; }
    var glow = null; try { if (HR.fx && HR.fx.glow) { glow = HR.fx.glow({ color: 0x66d9ff, size: 0.7, opacity: 0.8 }); glow.position.y = -0.45; body.add(glow); } } catch (e2) {}
    var lab = null; try { if (HR.fx && HR.fx.geo && HR.fx.geo.label) { lab = HR.fx.geo.label('SPARRINGDRÖNARE', { size: 0.07, color: '#ffd9a0', sprite: true }); lab.position.y = 0.58; body.add(lab); } } catch (e3) {}
    return { root: root, body: body, arm: arm, hand: hand, blade: bl, eye: eyeM };
  }
  function pips(n) { return (n > 0 ? '●' : '○') + (n > 1 ? '●' : '○') + (n > 2 ? '●' : '○'); }
  function duelHud(cue, cls) {
    var d = duel; if (!d || !ui.duel) return;
    ui.dScore.innerHTML = ''; ui.dScore.appendChild(document.createTextNode('DU ')); ui.dScore.appendChild(HR.ui.el('b', { text: pips(d.score[0]) }));
    ui.dScore.appendChild(document.createTextNode(' DRÖNAREN ')); ui.dScore.appendChild(HR.ui.el('b', { class: 'r', text: pips(d.score[1]) }));
    if (cue != null) { ui.dCue.textContent = cue; ui.dCue.className = 'cue' + (cls ? ' ' + cls : ''); }
  }
  function startDuel(group, pos, opts) {
    if (duel && duel.active) return duel.handle;
    if (HR.state.mode !== 'walk' || !place()) { toast('Duellen kräver att du står på platsen.', 'warn'); return null; }
    if (duel) endDuelCleanup(true);
    var w = HR.walk, p = place(); group = group || p.group; pos = pos || { x: w.pos.x, y: w.pos.y, z: w.pos.z };
    var dr; try { dr = mkDrone(); } catch (err) { HR.fail('tools.duel', err); return null; }
    var cx = pos.x || 0, cy = pos.y || 0, cz = pos.z || 0, dx = cx - w.pos.x, dz = cz - w.pos.z, dl = Math.hypot(dx, dz);
    if (dl < 1.6) { cx = w.pos.x - Math.sin(w.yaw) * 2.3; cz = w.pos.z - Math.cos(w.yaw) * 2.3; }
    dr.root.position.set(cx, cy, cz); group.add(dr.root);
    duel = { active: true, group: group, place: p.id, dr: dr, cx: pos.x || 0, cy: cy, cz: pos.z || 0, state: 'intro', t: 0, dur: 2.6, score: [0, 0], round: 0, blockOK: false, early: false, lock: 0,
      prev: pending !== undefined ? pending : cur, opts: opts || {}, armX: -0.5, armZ: 0, back: 0, endT: 0, result: null, handle: null };
    duel.handle = { stop: function () { abortDuel('abort'); }, get active() { return !!(duel && duel.active); } };
    loan = !has('plasmaklinga'); refreshOwned();
    if ((pending !== undefined ? pending : cur) !== 'plasmaklinga') { pending = 'plasmaklinga'; markStrip(); }
    if (dr.blade) dr.blade.extend();
    ui.duel.classList.add('on'); ui.root.classList.add('duel'); duelHud('GÖR DIG REDO', '');
    HR.say && HR.say(HR.isTouch ? 'Träningsduell. Vänd dig mot drönaren. Tryck ANVÄND när ringen sluter sig för att blockera, och en gång till för att slå när den vacklar. Tre träffar vinner.'
      : 'Träningsduell. Vänd dig mot drönaren. Tryck F eller klicka när ringen sluter sig för att blockera, och en gång till för att slå när den vacklar. Tre träffar vinner.', { key: 'tools:duel-intro', tone: 'info' });
    HR.bus.emit('tools:duel', { state: 'start', score: duel.score });
    return duel.handle;
  }
  function facingDrone() {
    var d = duel; setRay(); v1.copy(d.dr.root.position); v1.y += 1.25; v1.sub(ro); var l = v1.length() || 1;
    return l < 4.5 && v1.dot(rd) / l > (HR.isTouch ? 0.6 : 0.74);
  }
  function droneWorld(out, up) { var d = duel; out.copy(d.dr.root.position); out.y += up; d.group.updateWorldMatrix(true, false); return out.applyMatrix4(d.group.matrixWorld); }
  function duelPress() {
    var d = duel; if (!d || !d.active || d.lock > 0) return;
    var face = facingDrone();
    if (d.state === 'windup') {
      var left = d.dur - d.t;
      if (left <= 0.3 && face) { d.blockOK = true; }
      else if (left > 0.3) { d.early = true; d.lock = 0.45; duelHud('FÖR TIDIGT', 'bad'); }
      else duelHud('VÄND DIG MOT DRÖNAREN', 'bad');
    } else if (d.state === 'impact') { if (face) d.blockOK = true; }
    else if (d.state === 'open') {
      if (!face) { duelHud('VÄND DIG MOT DRÖNAREN', 'bad'); return; }
      d.score[0]++; d.back = 1; burst(droneWorld(v2, 1.25), 0x9ff4ff, 40); blip('ok'); HR.post.params.shake = Math.max(HR.post.params.shake, 0.4);
      HR.bus.emit('tools:duel', { state: 'hit', score: d.score });
      setDuel('recover', 1.0); duelHud('TRÄFF!', 'go');
    } else if (d.state === 'guard' || d.state === 'recover') {
      if (face && d.state === 'guard') { burst(droneWorld(v2, 1.3), 0xffc27a, 16); blip('tick'); HR.post.params.shake = Math.max(HR.post.params.shake, 0.25); duelHud('PARERAT. VÄNTA PÅ ANFALLET', ''); d.lock = 0.35; }
    }
  }
  function setDuel(s, dur) { duel.state = s; duel.t = 0; duel.dur = dur; }
  function updateDuel(dt, t) {
    var d = duel; if (!d) return;
    if (hitStop > 0) { hitStop -= dt; return; }
    var dr = d.dr, w = HR.walk, p = place();
    if (!d.active) {            // efterspel: drönaren bugar och försvinner
      d.endT += dt; dr.body.rotation.x = U.damp(dr.body.rotation.x, d.result === 'win' ? 0.5 : 0, 4, dt); dr.body.position.y = 1.25 + Math.sin(t * 2.2) * 0.04;
      if (d.endT > 3.2 || !p || p.id !== d.place) endDuelCleanup(false);
      return;
    }
    if (!p || p.id !== d.place || HR.state.mode !== 'walk') { abortDuel('abort'); return; }
    var px = w.pos.x, pz = w.pos.z, rp = dr.root.position, dx = rp.x - px, dz = rp.z - pz, dl = Math.hypot(dx, dz) || 1;
    if (Math.hypot(px - d.cx, pz - d.cz) > 11) { abortDuel('abort'); toast('Du lämnade ringen. Duellen avbröts.'); return; }
    // håll avstånd ca 2,1 m, stanna nära ringens mitt
    var want = 2.15 + d.back * 0.7, tx = px + dx / dl * want, tz = pz + dz / dl * want, ox = tx - d.cx, oz = tz - d.cz, ol = Math.hypot(ox, oz);
    if (ol > 4) { tx = d.cx + ox / ol * 4; tz = d.cz + oz / ol * 4; }
    rp.x = U.damp(rp.x, tx, 3, dt); rp.z = U.damp(rp.z, tz, 3, dt); rp.y = U.damp(rp.y, w.pos.y, 3, dt);
    d.back = Math.max(0, d.back - dt * 1.4); if (d.lock > 0) d.lock -= dt;
    var yaw = Math.atan2(px - rp.x, pz - rp.z), dy = yaw - dr.root.rotation.y; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
    dr.root.rotation.y += dy * Math.min(1, dt * 7);
    dr.body.position.y = 1.25 + Math.sin(t * 2.2) * 0.05; dr.body.rotation.x = U.damp(dr.body.rotation.x, -d.back * 0.35, 8, dt); dr.body.rotation.z = Math.sin(t * 1.3) * 0.04;
    d.t += dt; var ax = 0.25, az = 0.5, ring = 0, ringNow = false;
    if (d.state === 'intro') { if (d.t >= d.dur) { setDuel('guard', 1.2); duelHud('VÄNTA PÅ ANFALLET', ''); } }
    else if (d.state === 'guard') {
      dr.eye.color.setHex(0x7fd6ff);
      if (d.t >= d.dur) { d.round++; d.blockOK = false; d.early = false; setDuel('windup', Math.max(0.5, 1.05 - d.round * 0.05 - Math.random() * 0.3)); duelHud('ANFALL KOMMER …', 'bad'); blip('warn'); }
    } else if (d.state === 'windup') {
      var k = d.t / d.dur; ax = 0.25 - 1.6 * Math.min(1, k * 1.6); az = 0.5 - 0.5 * k; dr.eye.color.setHex(0xff5a4a);
      ring = 1; ringNow = d.dur - d.t <= 0.3; if (ringNow && !d.cueNow) { d.cueNow = true; duelHud('BLOCKERA!', 'block'); }
      ui.ring.style.transform = 'scale(' + (1 + 2.4 * (1 - k)).toFixed(3) + ')';
      if (d.t >= d.dur) { d.cueNow = false; if (d.blockOK) duelBlocked(); else setDuel('impact', 0.14); }
    } else if (d.state === 'impact') {
      ax = -1.35 + 2.7 * Math.min(1, d.t / 0.12); az = 0; ring = 1; ringNow = true; ui.ring.style.transform = 'scale(1)';
      if (d.blockOK) duelBlocked();
      else if (d.t >= d.dur) {
        d.score[1]++; HR.post.params.shake = Math.max(HR.post.params.shake, 1.2); blip('error');
        ui.hurt.classList.add('on'); setTimeout(function () { if (ui.hurt) ui.hurt.classList.remove('on'); }, 60);
        HR.bus.emit('tools:duel', { state: 'struck', score: d.score });
        setDuel('recover', 1.1); duelHud(d.early ? 'FÖR TIDIGT – TRÄFFAD' : 'TRÄFFAD', 'bad');
      }
    } else if (d.state === 'open') {
      ax = 0.2; az = -1.2; dr.eye.color.setHex(0x8fe3a2); dr.body.rotation.z = Math.sin(t * 9) * 0.12;
      if (d.t >= d.dur) { setDuel('guard', 0.8 + Math.random() * 0.8); duelHud('FÖR LÅNGSAMT. VÄNTA PÅ NÄSTA', ''); }
    } else if (d.state === 'recover') {
      dr.eye.color.setHex(0x7fd6ff);
      if (d.t >= d.dur) {
        if (d.score[0] >= 3 || d.score[1] >= 3) { finishDuel(d.score[0] >= 3 ? 'win' : 'lose'); return; }
        setDuel('guard', 0.7 + Math.random() * 1.1); duelHud('VÄNTA PÅ ANFALLET', '');
      }
    }
    dr.arm.rotation.x = U.damp(dr.arm.rotation.x, ax, d.state === 'impact' ? 40 : 12, dt); dr.arm.rotation.z = U.damp(dr.arm.rotation.z, az, 10, dt);
    ui.ring.style.opacity = ring ? '1' : '0'; ui.ringc.style.opacity = ring ? '1' : '0'; ui.ring.classList.toggle('now', ringNow);
  }
  var hitStop = 0;
  function duelBlocked() {
    var d = duel; d.blockOK = false; d.back = 1; startSwing();
    burst(droneWorld(v2, 1.35).lerp(HR.camera.position, 0.45), 0xffffff, 44); blip('lock'); HR.post.params.shake = Math.max(HR.post.params.shake, 0.6);
    // pareringskänsla: kort träffpaus, vit blixt, extra gnistor och en FOV-stöt
    hitStop = 0.09; burst(droneWorld(v2, 1.2).lerp(HR.camera.position, 0.55), 0x9ff4ff, 30); blip('ping');
    if (ui.parry) { ui.parry.classList.remove('on'); void ui.parry.offsetWidth; ui.parry.classList.add('on'); }
    try { if (HR.feel && HR.feel.punch) HR.feel.punch(-4); } catch (e) {}
    var mb = models.plasmaklinga && models.plasmaklinga.blade; if (mb && mb.setExtended) { mb.setExtended(1.25); setTimeout(function () { try { mb.setExtended(1); } catch (e) {} }, 140); }
    HR.bus.emit('tools:hum', { id: 'plasmaklinga', level: 1, on: true }); HR.bus.emit('tools:duel', { state: 'block', score: d.score });
    setDuel('open', 1.5); duelHud('BLOCKERAT – SLÅ NU!', 'go');
  }
  function duelRestore() {
    var d = duel; ui.ring.style.opacity = '0'; ui.ringc.style.opacity = '0'; ui.root.classList.remove('duel');
    var back = d.prev && d.prev !== 'plasmaklinga' ? d.prev : (loan ? null : 'plasmaklinga');
    d.active = false; if (d.dr.blade) d.dr.blade.retract();
    var now = pending !== undefined ? pending : cur;
    if (back !== 'plasmaklinga' && now === 'plasmaklinga') { pending = back; var m = models.plasmaklinga; if (m && m.blade) m.blade.retract(); }
    loan = false; refreshOwned(); markStrip();
  }
  function finishDuel(res) {
    var d = duel; d.result = res; d.endT = 0; duelRestore();
    if (res === 'win') {
      var first = !(HR.flags && HR.flags.get && HR.flags.get('duel-won')), cr = first ? 150 : 40, extra = '';
      try { if (HR.flags && HR.flags.set) HR.flags.set('duel-won', true); } catch (e) {}
      try { if (HR.inv && HR.inv.add) HR.inv.add('credits', cr); } catch (e1) {}
      try { if (HR.rep && HR.rep.add) HR.rep.add('humans', first ? 4 : 1, 'Träningsduell'); } catch (e2) {}
      try { if (first && HR.build && HR.build.grant && HR.build.owns && !HR.build.owns('plasmaklinga') && HR.build.grant('plasmaklinga', { silent: true })) extra = ' Du fick också ritningen till plasmaklingan.'; } catch (e3) {}
      duelHud('DU VANN!', 'go'); blip('ok'); toast('Du vann träningsduellen: +' + cr + ' krediter.' + extra, 'ok');
      HR.say && HR.say('Tre träffar. Drönaren bugar och betalar ut ' + cr + ' krediter.' + extra, { tone: 'ok' });
    } else { duelHud('DRÖNAREN VANN', 'bad'); toast('Drönaren vann den här gången. Försök igen vid ringen.'); HR.say && HR.say('Drönaren fick in tre träffar. Ingen skada skedd: det är bara träning. Vänta in ringen innan du blockerar.', { key: 'tools:duel-lose', tone: 'info' }); }
    HR.bus.emit('tools:duel', { state: res, score: d.score });
    try { if (d.opts.onEnd) d.opts.onEnd(res); } catch (e4) { HR.fail('tools.duel.onEnd', e4); }
  }
  function abortDuel(why) {
    var d = duel; if (!d || !d.active) return; d.result = why; duelRestore(); d.endT = 2.4;
    HR.bus.emit('tools:duel', { state: 'abort', score: d.score });
    try { if (d.opts.onEnd) d.opts.onEnd('abort'); } catch (e) {}
    if (!place() || place().id !== d.place) endDuelCleanup(false);
  }
  function endDuelCleanup(force) {
    var d = duel; if (!d) return; if (d.active && !force) return;
    if (d.active) duelRestore();
    try { if (d.dr.blade) d.dr.blade.dispose(); } catch (e) {}
    if (d.dr.root.parent) d.dr.root.parent.remove(d.dr.root);
    d.dr.root.traverse(function (o) { if (o.geometry && o.geometry.dispose && !o.isSprite) o.geometry.dispose(); });
    if (ui.duel) ui.duel.classList.remove('on'); duel = null;
  }

  // ============================== inmatning ==============================
  var mouse = { down: false, id: -1, x: 0, y: 0, t: 0, moved: false, firing: false, btn: 0 };
  function initInput() {
    window.addEventListener('keydown', function (e) {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.code === 'Space') jumpKey = true;
      if (e.repeat || !shownNow) return;
      if (e.code === 'KeyF') use(true);
      else if (e.code === 'KeyR' && cur === 'gruvlaser' && heat.k > 0.25) ventLaser(true);
      else if (/^Digit[0-6]$/.test(e.code)) { var n = +e.code.slice(5); if (n === 0) equip(null); else { var id = ORDER[n - 1]; equip(DEF[id].hand && (pending !== undefined ? pending : cur) === id ? null : id); } }
    });
    window.addEventListener('keyup', function (e) { if (e.code === 'Space') jumpKey = false; if (e.code === 'KeyF') use(false); });
    window.addEventListener('blur', function () { jumpKey = false; jumpBtn = false; use(false); mouse.down = false; });
    var cv = HR.canvas || document.getElementById('gl');
    if (cv) {
      cv.addEventListener('pointerdown', function (e) {
        if (e.pointerType !== 'mouse' || !shownNow) return;
        mouse.down = true; mouse.id = e.pointerId; mouse.x = e.clientX; mouse.y = e.clientY; mouse.t = performance.now(); mouse.moved = false; mouse.firing = false; mouse.btn = e.button;
        if (e.button === 2 || (e.button === 0 && document.pointerLockElement === cv)) { mouse.firing = true; use(true); }
      });
      cv.addEventListener('pointermove', function (e) { if (mouse.down && e.pointerId === mouse.id && !mouse.firing && Math.abs(e.clientX - mouse.x) + Math.abs(e.clientY - mouse.y) > 8) mouse.moved = true; });
      var up = function (e) {
        if (!mouse.down || e.pointerId !== mouse.id) return; mouse.down = false;
        if (mouse.firing) use(false);
        else if (!mouse.moved && e.type === 'pointerup' && mouse.btn === 0 && shownNow) { use(true); pulseT = cur === 'gruvlaser' || cur === 'fabrikatorn' ? 0.5 : 0.05; }
      };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    }
    var jb = document.getElementById('tBrake');
    if (jb) {
      jb.addEventListener('pointerdown', function () { jumpBtn = true; });
      var ju = function () { jumpBtn = false; }; jb.addEventListener('pointerup', ju); jb.addEventListener('pointercancel', ju); jb.addEventListener('lostpointercapture', ju);
    }
    HR.bus.on('wheel', function (p) { if (shownNow && !(duel && duel.active)) cycle(p.dy > 0 ? 1 : -1); });
  }

  // ============================== API ==============================
  HR.tools = {
    level: lvl, upgradeInfo: upInfo,
    displayModel: function (id) {   // kopia av verktygets 3D-modell, t.ex. för att hänga på väggen
      var m = model(id); if (!m) return null; var g = m.group.clone(true); g.visible = true; g.position.set(0, 0, 0); g.rotation.set(0, 0, 0);
      g.traverse(function (o) { o.layers.set(0); o.renderOrder = 0; o.frustumCulled = true; }); return g;
    }, upgrade: upgrade, icon: icon, names: nameOf, order: ORDER,
    list: function () { return ORDER.map(function (id, i) { return { id: id, name: nameOf(id), key: i + 1, hand: DEF[id].hand, owned: has(id), equipped: id === 'jetpack' ? jetOn && has(id) : id === 'oversattare' ? has(id) : cur === id }; }); },
    equip: function (id) { try { return equip(id); } catch (err) { HR.fail('tools.equip', err); return false; } },
    use: function (down) { try { use(down); } catch (err) { HR.fail('tools.use', err); } },
    addTarget: function (t) { if (!t) return t; if (!t.pos) t.pos = { x: 0, y: 0, z: 0 }; if (!t.kinds) t.kinds = ['scan']; if (!t.radius) t.radius = 1; if (targets.indexOf(t) < 0) targets.push(t); return t; },
    removeTarget: function (t) { var i = targets.indexOf(t); if (i >= 0) targets.splice(i, 1); if (aim.target === t) aim.target = null; if (lastHitT === t) lastHitT = null; },
    ray: function () { var o = new THREE.Vector3(), d = new THREE.Vector3(0, 0, -1), w = HR.walk; if (w) { if (xrOn() && w.aim && w.aim.origin) { o.copy(w.aim.origin); d.copy(w.aim.dir); } else { o.set(w.pos.x, w.pos.y + w.eye, w.pos.z); w.forward(d); } } return { origin: o, dir: d }; },
    aimed: function () { return aim.target ? { target: aim.target, dist: aim.dist } : null; },
    duel: function (group, pos, opts) { try { return startDuel(group, pos, opts); } catch (err) { HR.fail('tools.duel', err); return null; } },
    targets: targets
  };
  Object.defineProperty(HR.tools, 'current', { get: function () { return cur; }, enumerable: true });
  Object.defineProperty(HR.tools, 'fuel', { get: function () { return fuel; }, enumerable: true });
  Object.defineProperty(HR.tools, 'heat', { get: function () { return heat.k; }, enumerable: true });

  // ============================== modul ==============================
  var lastYaw = 0, lastPitch = 0, swayX = 0, swayY = 0, uiT = 0, introDone = false, fuelShown = -1;
  function updateAim() {
    setRay(); castTargets(null, HR.isTouch ? 0.2 : 0.05, AIM_RANGE, aim);
    var t = aim.target, key = '';
    if (t) {
      var kinds = t.kinds || [], d = cur && DEF[cur], hint = '', far = false, i;
      if (duel && duel.active) hint = '';
      else if (d && d.hand && kinds.indexOf(d.kind) >= 0) { if (aim.dist <= d.range) hint = VERB[d.kind]; else { hint = 'För långt bort'; far = true; } }
      else {
        var need = null, have = null; for (i = 0; i < kinds.length; i++) { var id = KIND_TOOL[kinds[i]]; if (!id) continue; if (owned[id]) { if (!have) have = id; } else if (!need) need = id; }
        if (have) hint = 'Byt till ' + nameOf(have).toLowerCase() + ' (' + (ORDER.indexOf(have) + 1) + ')'; else if (need) { hint = 'Kräver ' + nameOf(need).toLowerCase(); far = true; }
      }
      key = (t.label || '') + '|' + Math.round(aim.dist) + '|' + hint + '|' + far;
      if (key !== aimKey) {
        ui.aim.innerHTML = ''; ui.aim.appendChild(document.createTextNode((t.label || 'Föremål') + ' · ' + Math.round(aim.dist) + ' m'));
        if (hint) ui.aim.appendChild(HR.ui.el('span', { text: hint })); ui.aim.classList.toggle('far', far);
      }
    }
    if (key !== aimKey) { aimKey = key; ui.aim.classList.toggle('on', !!t); }
  }
  function update(dt, t) {
    var S = HR.state, w = HR.walk, show = S.started && S.mode === 'walk' && !!w && !!w.place && S.control && !S.modal && !document.body.classList.contains('dialog-open');
    ownT -= dt; if (ownT <= 0) { ownT = 0.5; refreshOwned(); }
    if (show !== shownNow) {
      shownNow = show; ui.root.classList.toggle('on', show);
      if (!show) { use(false); stopContinuous(); mouse.down = false; light.intensity = 0; if (scanRing) scanRing.object.visible = false; if (pingRing) pingRing.object.visible = false; scanT = pingT = -1; ui.aim.classList.remove('on'); aimKey = ''; }
      else {
        lastYaw = w.yaw; lastPitch = w.pitch; raise = 0;
        if (!introDone) {
          introDone = true; var sv = HR.save.get('tools.cur', undefined);
          if (cur === null && pending === undefined) { var first = sv && owned[sv] && DEF[sv].hand ? sv : (sv === null ? null : (owned.gruvlaser ? 'gruvlaser' : null)); if (first) { pending = first; markStrip(); } }
          if (ownKey.indexOf('1') >= 0) HR.say(HR.isTouch ? 'Du bär dina verktyg med dig. Välj i raden till höger och tryck ANVÄND. Gruvlasern bränner loss malm där du siktar.'
            : 'Du bär dina verktyg med dig. Välj med 1–6 eller mushjulet. Använd med F eller ett klick; håll in för gruvlasern. Uppgradera dem vid bänken i verkstaden.', { key: 'tools:intro', tone: 'info' });
        }
      }
    }
    updateJet(dt, show);
    if (duel) updateDuel(dt, t);
    if (preview) { preview.spin.rotation.y += dt * 0.9; if (!place() || place().id !== preview.place) clearPreview(); }
    updateScan(dt); updateReveal(dt, t); updateVeins(dt);
    if (!show) { vm.visible = false; if (heat.k > 0) heat.k = Math.max(0, heat.k - dt / 2.6); return; }

    // byte: sänk, byt, höj
    if (pending !== undefined) { raise -= dt / 0.16; if (raise <= 0) { raise = 0; finishSwap(); } }
    else if (raise < 1) raise = Math.min(1, raise + dt / 0.24);
    var m = cur ? models[cur] : null; vm.visible = !!m;
    if (pulseT > 0) { pulseT -= dt; if (pulseT <= 0 && !mouse.firing && !(ui.use && ui.use.classList.contains('on'))) useHeld = false; }
    if (mouse.down && !mouse.firing && !mouse.moved && mouse.btn === 0 && performance.now() - mouse.t > 190) { mouse.firing = true; use(true); }

    // gung och släp
    var dyaw = w.yaw - lastYaw, dp = w.pitch - lastPitch; lastYaw = w.yaw; lastPitch = w.pitch; if (dyaw > 3) dyaw -= Math.PI * 2; if (dyaw < -3) dyaw += Math.PI * 2;
    var inv = 1 / Math.max(dt, 0.004);
    swayX = U.damp(swayX, U.clamp(dyaw * inv * 0.02, -0.07, 0.07), 9, dt); swayY = U.damp(swayY, U.clamp(-dp * inv * 0.02, -0.06, 0.06), 9, dt);
    var hs = Math.min(1, Math.hypot(w.vel.x, w.vel.z) / 4) * (w.grounded ? 1 : 0.2), ease = raise * raise * (3 - 2 * raise);
    var inXR = placeVM(); if (inXR) { swayX = swayY = 0; hs = 0; }
    holder.position.set(swayX + Math.cos(w.bob) * 0.012 * hs, swayY + Math.sin(w.bob * 2) * 0.01 * hs + Math.sin(t * 1.7) * 0.004 - (1 - ease) * 0.5 - U.clamp(w.vel.y, -6, 6) * 0.004, 0);
    holder.rotation.set((1 - ease) * 0.9 + swayY * 1.2, -swayX * 1.6, -swayX * 1.1);

    // verktygens arbete
    var working = false;
    if (cur === 'plasmaklinga' || swing.active) updateSwing(dt);
    if (cur === 'gruvlaser' && useHeld && heat.lock) { useHeld = false; if (heat.vent <= 0) readout('Gruvlaser', 'Fortfarande för varm. Vänta tills mätaren är grön.', 1.5); }
    if (pending === undefined && useHeld && (cur === 'gruvlaser' || cur === 'fabrikatorn')) working = updateBeam(dt, cur);
    updateHeat(dt, working && cur === 'gruvlaser');
    if (working && inXR) { xrBuzz -= dt; if (xrBuzz <= 0) { xrBuzz = 0.12; try { HR.xr.haptic('right', cur === 'gruvlaser' ? 0.25 : 0.15, 60); } catch (e) {} } }
    if (!working) {
      if (beamPow > 0) stopContinuous();
      var bl = m && m.blade;
      if (bl && raise > 0.5) { light.color.setHex(0x5cf2ff); light.intensity = 0.75 * bl.extended * (0.92 + 0.08 * Math.sin(t * 31)); if (bl.tip) light.position.copy(bl.tip).lerp(HR.camera.position, 0.5); else light.position.copy(HR.camera.position); }
      else light.intensity = 0;
    }
    if (m && m.muzzle && cur === 'gruvlaser') m.group.position.z = m.pos[2] + (working ? 0.006 * Math.sin(t * 90) : 0);

    // gränssnitt (glest)
    uiT -= dt;
    if (uiT <= 0) {
      uiT = 0.15; updateAim();
      var f = Math.round(fuel * 40) / 40;
      if (owned.jetpack && f !== fuelShown) { fuelShown = f; ui.fuelB.style.transform = 'scaleY(' + f + ')'; if (ui.jetBar) ui.jetBar.style.transform = 'scaleX(' + f + ')'; ui.fuel.classList.toggle('low', f < 0.25); }
      ui.fuel.classList.toggle('on', owned.jetpack && jetOn && fuel < 0.995);
      if (hintT > 0) { hintT -= 0.15; if (hintT <= 0) ui.read.classList.remove('on'); }
    }
  }

  HR.register({
    id: 'tools',
    init: function () {
      jetOn = HR.save.get('tools.jet', true) !== false;
      levels = HR.save.get('tools.up', null) || {}; applyLevels();
      initDOM(); initVM(); initInput(); ready = true; refreshOwned(); buildStrip();
      HR.bus.on('resize', layoutVM);
      // VR: höger avtryckare använder verktyget i handen (xr.js frågar först om strålen pekar på en kontextknapp)
      HR.bus.on('xr:use', function (p) {
        if (!p || p.handled || p.hand !== 'right' || !cur || !DEF[cur] || !DEF[cur].hand || !canAct()) return;
        p.handled = true; use(true);
      });
      HR.bus.on('xr:useend', function (p) { if (p && p.hand === 'right') use(false); });
      HR.bus.on('xr:end', function () { if (vm) placeVM(); useHeld = false; });
      HR.bus.on('inv:item', function () { ownT = 0; });
      HR.bus.on('place:exit', function () { stopContinuous(); clearPreview(); if (duel) { if (duel.active) abortDuel('abort'); endDuelCleanup(true); } if (jetGlow) jetGlow.visible = false; aim.target = null; });
      HR.bus.on('interact', function (e) {
        var it = (e && e.item) || e || {}, id = (e && e.id) || it.id; if (id !== 'duel-ring' || (duel && duel.active)) return;
        var p = (e && e.place) || place(), pos = it.position || null;
        startDuel(p && p.group, pos ? { x: pos.x, y: (HR.walk && HR.walk.pos.y) || 0, z: pos.z } : null);
      });
      HR.bus.on('build:made', function () { if (preview && HR.fx && HR.fx.sparks) { try { var s = HR.fx.sparks(new THREE.Vector3(0, 0.75, 0), { count: 40, color: 0xffd23f }); preview.group.add(s.object); } catch (e) {} } });
    },
    update: update
  });
})();
