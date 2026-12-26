/* Hyperrealm — ruins.js  (modul-id 'ruins')
   VALVET: en påhittad (real:false) uråldrig ruin byggd av "Murarna", ett folk som inte finns.
   Hittas i flygläge som en drivande ring av mörka monoliter (entitet 'ruins:valvet', syns starkare i
   hyperrealmen). Nära ringen ger flygknappen "Gå in i Valvet" fickplatsen 'ruins:valvet'.

   PLATSEN (fickplats, attached:false, eget ljus och dimma) — fem salar längs −Z:
     1 Ljussalen          vrid tre spegelpelare så att ljusstrålen träffar glyfen        pussel 'ljus'
     2 Tonsalen           lyssna på porten och spela samma fyra toner på tonstenarna     pussel 'ton'
                          (varje ton har egen färg och form och visas på portens skärm: går utan ljud)
     3 Gravitationssalen  spakar vrider tyngden: golv -> östra väggen -> taket; spaken i taket
                          lossar porten                                                  pussel 'grav'
     4 Stjärnsalen        vrid tre ringar i en pulsarkarta tills den stämmer med väggens  pussel 'stjarna'
                          (en förenklad nick till den VERKLIGA pulsarkartan på Pioneer 10/11-plattorna)
     5 Arkivet            Murarnas sista ord och arvet: ritningen 'hyperkondensator' (HR.build.grant),
                          'gift' {kind:'hyper-sight', source:'ruins'}, signalkristaller och exotisk materia.
   Glyftavlor i varje sal ("Läs glyferna") öppnar en glidande panel med svensk översättning (märkt påhittat).
   Pausmenyn får raden "Valvets glyfer" när minst en glyf är läst.

   GRAVITATION: core har bara tyngd längs platsens −Y. Vi vrider därför HELA platsens innehåll (undergruppen
   'world') åt ena hållet runt salens mitt och platsgruppen lika mycket åt andra hållet: världen står still,
   men spelarens "ner" pekar mot väggen/taket. Kolliderare och interact-punkter räknas om för varje läge.

   API   HR.ruins = { entity, enter(), state(), use(itemId), solve(id), gravity(k), reset() }
   Händelser (sänds): 'ruins:enter' {first}, 'ruins:puzzle' {id}, 'ruins:done' {}, 'ruins:exit' {}
   Upptäckter: 'ruins:valvet', 'ruins:ljus', 'ruins:ton', 'ruins:grav', 'ruins:stjarna', 'ruins:arkiv',
               'ruins:glyf-<id>'   (alla real:false utom att stjärnglyfen berättar om den verkliga plattan)
   Sparas: HR.save 'ruins' = { solved:{id:true}, read:{id:true}, rewarded, visits, mirrors:[], rings:[] } */
(function () {
  'use strict';
  var HR = window.HR; if (!HR) return;
  var THREE = HR.THREE, U = HR.util, V3 = THREE.Vector3;
  var PLACE = 'ruins:valvet', ENT = 'ruins:valvet', SAVE = 'ruins';
  var LOW = !!HR.lowPower, TAU = Math.PI * 2;

  function fail(w, e) { if (HR.fail) HR.fail('ruins:' + w, e); }
  function say(t, o) { try { HR.say(t, o); } catch (e) { } }
  function toast(t, tone) { try { HR.ui.toast(t, tone); } catch (e) { } }
  function emit(e, p) { try { HR.bus.emit(e, p || {}); } catch (x) { } }

  // =====================================================================================
  //  DATA (allt om Murarna är påhittat)
  // =====================================================================================
  var PIONEER = 'Verkligt: rymdsonderna Pioneer 10 och 11 (uppskjutna 1972 och 1973) bär en guldpläterad platta med en liknande karta. ' +
    'Den visar solens läge med hjälp av 14 pulsarer, deras perioder skrivna som binära tal, och en lång linje mot galaxens mitt. ' +
    'Kartan i Valvet är en förenklad nick till den, inte en exakt kopia. Murarna och Valvet är påhittade.';
  var LORE = {
    ljus: { title: 'Ljusets glyf', room: 'Ljussalen', seed: 11, text: 'Ni som läser detta har följt ljuset hit. Vi kallade oss Murarna. Vi byggde Valvet i glipan mellan rummen, där hyperrealmens trådar korsar varandra. Ljuset först: den som kan böja en stråle kan också läsa oss.' },
    ton: { title: 'Tonernas glyf', room: 'Tonsalen', seed: 23, text: 'Allt som finns svänger. Vi talade inte med ord utan med intervall, och vi hälsade varandra med fyra toner. Den som kan lyssna och svara får gå vidare.' },
    grav: { title: 'Tyngdens glyf', room: 'Gravitationssalen', seed: 37, text: 'Upp och ner är vanor, inte lagar. Våra barn lärde sig gå på väggarna innan de gick på golven. Den som bara litar på golvet ser aldrig taket.' },
    stjarna: { title: 'Fyrarnas glyf', room: 'Stjärnsalen', seed: 41, text: 'Vi skrev vår adress med de snurrande stjärnorna, fyrarna som aldrig tystnar. Varje linje är en fyr, varje streck dess takt. Den som kan läsa kartan vet var vi bodde, och när.', real: PIONEER },
    arkiv1: { title: 'Murarnas avsked', room: 'Arkivet', seed: 53, text: 'Vi var aldrig många. Vi lyssnade i en miljon år och hörde nästan ingen. Till slut gick vi in i trådarna för att lyssna därifrån. Valvet lämnade vi kvar som en fyr, så som pulsarerna är fyrar.' },
    arkiv2: { title: 'Arvet', room: 'Arkivet', seed: 67, text: 'Ta det vi lämnar: en ritning för att bära mer av hyperrealmen, och ögon som ser trådarnas toner. Vi ber bara om en sak: lyssna vidare, och svara den som söker er.' }
  };
  var PUZ = {
    ljus: { title: 'Ljusstrålen', text: 'Du vred Valvets speglar så att ljuset nådde glyfen. Påhittat pussel i en påhittad ruin.' },
    ton: { title: 'Tonporten', text: 'Du svarade porten med samma fyra toner. Murarnas hälsning (påhittad).' },
    grav: { title: 'Gravitationssalen', text: 'Du gick på väggen och taket för att lossa porten. Riktig fysik: tyngd känns bara som en riktning, och i fritt fall finns ingen. Salen är påhittad.' },
    stjarna: { title: 'Stjärnkartan', text: 'Du ställde in Murarnas pulsarkarta. Den är en förenklad nick till den verkliga kartan på Pioneer 10 och 11.' }
  };
  var NOTES = [
    { name: 'röda', color: '#ff6b5e', hex: 0xff6b5e, f: 261.63, shape: 'circle' },
    { name: 'bärnstensgula', color: '#ffb347', hex: 0xffb347, f: 293.66, shape: 'triangle' },
    { name: 'gröna', color: '#8fe3a2', hex: 0x8fe3a2, f: 329.63, shape: 'square' },
    { name: 'blå', color: '#7fd6ff', hex: 0x7fd6ff, f: 392.0, shape: 'diamond' },
    { name: 'violetta', color: '#c58bff', hex: 0xc58bff, f: 440.0, shape: 'star' }
  ];
  var SEQ = [2, 0, 4, 1];
  // pulsarkartan: [vinkel i grader, längd] per ring (förenklad efter Pioneerplattans stil, inte exakta värden)
  var PULSARS = [
    [[20, 0.62], [95, 0.78], [160, 0.5], [250, 0.82], [310, 0.56]],
    [[45, 1.32], [130, 1.12], [205, 1.4], [285, 1.2], [340, 1.05]],
    [[70, 1.85], [185, 1.68], [235, 1.98], [300, 1.76], [0, 2.45]]   // sista = linjen mot galaxens mitt
  ];
  var RING_R = [0.92, 1.52, 2.12], RING_STEPS = 6, RING_START = [2, 4, 1];
  var MIRROR_START = [0, 2, 3];

  // =====================================================================================
  //  SPARA
  // =====================================================================================
  var prog = load();
  function load() {
    var s = HR.save.get(SAVE, null) || {};
    return { solved: s.solved || {}, read: s.read || {}, rewarded: !!s.rewarded, done: !!s.done, visits: s.visits || 0,
      mirrors: Array.isArray(s.mirrors) && s.mirrors.length === 3 ? s.mirrors : MIRROR_START.slice(),
      rings: Array.isArray(s.rings) && s.rings.length === 3 ? s.rings : RING_START.slice() };
  }
  function persist() { HR.save.set(SAVE, prog); }

  // =====================================================================================
  //  GLYFER (procedurella, deterministiska)
  // =====================================================================================
  function drawGlyph(ctx, seed, x, y, s, color, lw) {
    var r = U.rng('glyf' + seed), i, n = 3 + Math.floor(r() * 3), pts = [];
    for (i = 0; i < 9; i++) pts.push([x + s * (0.18 + 0.32 * (i % 3)), y + s * (0.18 + 0.32 * Math.floor(i / 3))]);
    ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = lw || s * 0.085; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    var a = pts[Math.floor(r() * 9)]; ctx.moveTo(a[0], a[1]);
    for (i = 0; i < n; i++) { var b = pts[Math.floor(r() * 9)]; if (r() < 0.3) { a = b; ctx.moveTo(b[0], b[1]); } else ctx.lineTo(b[0], b[1]); }
    ctx.stroke();
    if (r() < 0.55) { var c = pts[Math.floor(r() * 9)]; ctx.beginPath(); ctx.arc(c[0], c[1], s * (0.08 + r() * 0.08), 0, TAU); ctx.stroke(); }
    if (r() < 0.45) { var d = pts[Math.floor(r() * 9)]; ctx.beginPath(); ctx.arc(d[0], d[1], s * 0.05, 0, TAU); ctx.fill(); }
    ctx.restore();
  }
  function drawShape(ctx, shape, x, y, s, color, fill) {
    ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = Math.max(2, s * 0.12); ctx.lineJoin = 'round';
    ctx.beginPath();
    if (shape === 'circle') ctx.arc(x, y, s * 0.42, 0, TAU);
    else if (shape === 'triangle') { ctx.moveTo(x, y - s * 0.45); ctx.lineTo(x + s * 0.45, y + s * 0.38); ctx.lineTo(x - s * 0.45, y + s * 0.38); ctx.closePath(); }
    else if (shape === 'square') ctx.rect(x - s * 0.36, y - s * 0.36, s * 0.72, s * 0.72);
    else if (shape === 'diamond') { ctx.moveTo(x, y - s * 0.48); ctx.lineTo(x + s * 0.4, y); ctx.lineTo(x, y + s * 0.48); ctx.lineTo(x - s * 0.4, y); ctx.closePath(); }
    else { for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? s * 0.2 : s * 0.48; ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); }
    if (fill) ctx.fill(); else ctx.stroke();
    ctx.restore();
  }
  function canvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  // =====================================================================================
  //  LJUD (egen kontext; följer HR.audio.muted())
  // =====================================================================================
  var AC = null, aOut = null, drone = null;
  function muted() { try { return !!(HR.audio && HR.audio.muted && HR.audio.muted()); } catch (e) { return false; } }
  function actx() {
    if (AC) { if (AC.state === 'suspended') { try { AC.resume(); } catch (e) { } } return AC; }
    try { var C = window.AudioContext || window.webkitAudioContext; if (!C) return null; AC = new C(); aOut = AC.createGain(); aOut.gain.value = 0.55; aOut.connect(AC.destination); } catch (e) { AC = null; }
    return AC;
  }
  function tone(f, delay, dur, vol, type) {
    if (muted()) return; var c = actx(); if (!c) return;
    try {
      var t0 = c.currentTime + (delay || 0) + 0.02, d = dur || 1.1, o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain();
      o.type = type || 'sine'; o2.type = 'triangle'; o.frequency.value = f; o2.frequency.value = f * 2.003;
      var g2 = c.createGain(); g2.gain.value = 0.18;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol || 0.22, t0 + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
      o.connect(g); o2.connect(g2); g2.connect(g); g.connect(aOut);
      o.start(t0); o2.start(t0); o.stop(t0 + d + 0.05); o2.stop(t0 + d + 0.05);
    } catch (e) { }
  }
  function chord(fs, delay) { for (var i = 0; i < fs.length; i++) tone(fs[i], (delay || 0) + i * 0.09, 2.2, 0.12); }
  function buzz() { tone(110, 0, 0.5, 0.18, 'sawtooth'); tone(116, 0, 0.5, 0.12, 'square'); }
  function startDrone() {
    if (drone || muted()) return; var c = actx(); if (!c) return;
    try {
      var g = c.createGain(), lp = c.createBiquadFilter(), oscs = [];
      lp.type = 'lowpass'; lp.frequency.value = 380; g.gain.value = 0.0001;
      [55, 55.4, 82.4, 110.7].forEach(function (f, i) { var o = c.createOscillator(); o.type = i < 2 ? 'sawtooth' : 'sine'; o.frequency.value = f; o.connect(lp); o.start(); oscs.push(o); });
      lp.connect(g); g.connect(aOut); g.gain.exponentialRampToValueAtTime(0.05, c.currentTime + 2.5);
      drone = { g: g, oscs: oscs };
    } catch (e) { drone = null; }
  }
  function stopDrone() {
    if (!drone || !AC) { drone = null; return; }
    var d = drone; drone = null;
    try { d.g.gain.cancelScheduledValues(AC.currentTime); d.g.gain.setValueAtTime(Math.max(0.0001, d.g.gain.value), AC.currentTime); d.g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + 0.8); d.oscs.forEach(function (o) { o.stop(AC.currentTime + 0.9); }); } catch (e) { }
  }

  // =====================================================================================
  //  FLYGLÄGE: entiteten (ring av monoliter)
  // =====================================================================================
  var entity = null, ext = null, extSpin = null, extGlow = null, extPortal = null, hyperHinted = false;
  function buildExterior() {
    var fx = HR.fx, g = new THREE.Group(), list = [], seams = [], r = U.rng('valvet-ext'), tmp = [], i;
    extSpin = new THREE.Group(); g.add(extSpin);
    var N = 11;
    for (i = 0; i < N; i++) {
      var a = i / N * TAU + (r() - 0.5) * 0.12, h = 3.4 + r() * 2.6, w = 1.6 + r() * 1.1, R = 10 + (r() - 0.5) * 1.2;
      var bg = fx.geo.box(w, h, 1.5 + r() * 0.6), sg = new THREE.BoxGeometry(0.16, h * 0.72, 1.7 + 0.7);
      tmp.push(bg, sg);
      var rot = [(r() - 0.5) * 0.25, (r() - 0.5) * 0.25, a - Math.PI / 2 + (r() - 0.5) * 0.15], pos = [Math.cos(a) * (R + h / 2 - 1.5), Math.sin(a) * (R + h / 2 - 1.5), (r() - 0.5) * 1.2];
      list.push({ geometry: bg, position: pos, rotation: rot });
      seams.push({ geometry: sg, position: pos, rotation: rot });
    }
    var stone = new THREE.Mesh(fx.geo.merge(list), fx.mat.rock({ tint: 0x3a3546, strata: true }));
    var glow = new THREE.Mesh(fx.geo.merge(seams), fx.mat.emissive({ color: 0xb48cff, power: 1.3 }));
    extSpin.add(stone); extSpin.add(glow);
    for (i = 0; i < tmp.length; i++) tmp[i].dispose();
    extPortal = fx.portalRing(8.2, { color: 0x8f6bff }); g.add(extPortal.object);
    extGlow = fx.glow({ color: 0xb48cff, size: 30, opacity: 0.5 }); g.add(extGlow);
    g.quaternion.setFromEuler(new THREE.Euler(0.35, 0.8, 0.1));
    return g;
  }
  function addEntity() {
    var TL = (HR.data && HR.data.timeline) || {}, NOW = TL.nowLogT || 10.1395;
    var pos = HR.world.place('ruins:valvet', 650, 1150, 240);
    try { ext = HR.fx ? buildExterior() : null; } catch (err) { fail('exterior', err); ext = null; }
    entity = HR.world.add({
      id: ENT, kind: 'ruin', name: 'Valvet', position: pos, radius: 12, object3D: ext || undefined,
      existsLogT: [NOW - 1.2, NOW + 3], real: false,
      desc: 'En drivande ring av mörka stenblock med lysande glyfer. Påhittad ruin efter ett påhittat folk, Murarna.',
      onSelect: function () { found(); }
    });
    HR.ruins.entity = entity;
  }
  function found() {
    if (HR.discover(ENT, { title: 'Valvet', text: 'En ring av monoliter som driver i rymden, med en ruin inuti. Byggd av Murarna. Allt detta är påhittat.', kind: 'ruin', real: false, points: 150 }))
      say('Valvet: en ring av stenblock med glyfer som lyser. Det är spelets påhitt, ingen verklig ruin. Flyg nära och gå in.', { key: 'ruins-found', tone: 'alien' });
  }
  function updateExterior(dt, t) {
    if (!entity || !entity.active || !ext) return;
    extSpin.rotation.z += dt * 0.05;
    var d = entity.dist || 100, hy = HR.state.hyperOn ? 1 : 0;
    var gs = U.clamp(d * 0.06, 26, 160) * (1 + hy * 0.6);
    extGlow.scale.set(gs, gs, 1);
    extGlow.material.opacity = (0.25 + 0.2 * Math.sin(t * 0.9) * Math.sin(t * 0.37) + hy * 0.45) * U.clamp((d - 30) / 120, 0.15, 1);
    if (d < 320) found();
  }

  // =====================================================================================
  //  PLATSEN
  // =====================================================================================
  var ROOMS = {
    ljus: { w: 14, h: 7, d: 16, z: -6, light: 0xffc27a, li: 1.5 },
    ton: { w: 8, h: 5, d: 10, z: -19.6, light: 0x7fd6ff, li: 1.1 },
    grav: { w: 12, h: 10, d: 12, z: -31.2, light: 0xb48cff, li: 1.5 },
    star: { w: 14, h: 8, d: 14, z: -44.8, light: 0x6f9bff, li: 1.3 },
    arch: { w: 12, h: 9, d: 12, z: -58.4, light: 0xffd38a, li: 1.5 }
  };
  var ORDER = ['ljus', 'ton', 'grav', 'star', 'arch'];
  var GATES = [{ id: 'g1', z: -14.3, puzzle: 'ljus' }, { id: 'g2', z: -24.9, puzzle: 'ton' }, { id: 'g3', z: -37.5, puzzle: 'grav' }, { id: 'g4', z: -52.1, puzzle: 'stjarna' }];
  var GC = new V3(0, 5, -31.2);      // gravitationssalens mitt (rotationsaxel längs Z)
  var GBOX = [-6, 0, -37.2, 6, 10, -25.2];

  var place = null, world = null, base = new V3(), owned = [], effects = [], baseCols = [], items = [], itemById = {};
  var gates = {}, mirrors = [], beams = [], beamHit = null, glyphTarget = null, stones = [], tonePanel = null, toneDraw = null;
  var rings = [], refMat = null, heart = null, heartRing = null, sprites = [], shaftU = { uTime: { value: 0 }, uColor: { value: new THREE.Color() } }, shaftMats = [];
  var gravK = 0, anim = null, curRoom = '', toneState = { input: [], playing: -1, playT: 0, heard: false, flash: 0, lit: [0, 0, 0, 0, 0] };
  var tmpV = new V3(), tmpV2 = new V3(), tmpQ = new THREE.Quaternion(), qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), qInv = new THREE.Quaternion(), ZAX = new V3(0, 0, 1);
  var beamPts = [new V3(), new V3(), new V3(), new V3(), new V3(), new V3()], beamN = 0, beamOK = false;

  // ---------- transformer design <-> fysik (gravitationsläge k: 0 golv, 1 östra väggen, 2 taket) ----------
  function rotFor(k, out) { return out.setFromAxisAngle(ZAX, k * Math.PI / 2); }
  function toPhys(d, k, out) { rotFor(k, tmpQ).conjugate(); return out.copy(d).sub(GC).applyQuaternion(tmpQ).add(GC); }
  function toDesign(p, k, out) { rotFor(k, tmpQ); return out.copy(p).sub(GC).applyQuaternion(tmpQ).add(GC); }
  function boxPhys(b, k) {
    if (!k) return b.slice();
    tmpV.set(b[0], b[1], b[2]); toPhys(tmpV, k, tmpV); tmpV2.set(b[3], b[4], b[5]); toPhys(tmpV2, k, tmpV2);
    return [Math.min(tmpV.x, tmpV2.x), Math.min(tmpV.y, tmpV2.y), Math.min(tmpV.z, tmpV2.z), Math.max(tmpV.x, tmpV2.x), Math.max(tmpV.y, tmpV2.y), Math.max(tmpV.z, tmpV2.z)];
  }
  function applyFrame(q) {
    if (!place || !place.group || !world) return;
    place.group.quaternion.copy(q);
    qInv.copy(q).conjugate(); world.quaternion.copy(qInv);
    tmpV.copy(GC).applyQuaternion(qInv); world.position.copy(GC).sub(tmpV);
    tmpV.copy(GC).applyQuaternion(q); place.group.position.copy(base).add(GC).sub(tmpV);
    place.group.updateMatrixWorld(true);
  }
  function rebuildColliders() {
    if (!place) return;
    var out = [], i, k = gravK;
    for (i = 0; i < baseCols.length; i++) out.push(boxPhys(baseCols[i], k));
    for (var id in gates) { var G = gates[id]; if (G.blocking) out.push(boxPhys(G.box, k)); }
    if (k) { out.push(boxPhys([-1.1, 0, -25.5, 1.1, 3.2, -24.6], k)); out.push(boxPhys([-1.1, 0, -37.8, 1.1, 3.2, -36.9], k)); }
    place.colliders = out;
    for (i = 0; i < items.length; i++) if (items[i].design) toPhys(items[i].design, k, items[i].position);
  }

  // ---------- bygghjälp ----------
  var lists = {};
  function put(key, geometry, pos, rot, uv) { owned.push(geometry); (lists[key] || (lists[key] = [])).push({ geometry: geometry, position: pos, rotation: rot || null, uv: uv || undefined }); }
  function solid(b) { baseCols.push(b); }
  function addItem(o) {
    o.position = new V3(); o.design = new V3(o.at[0], o.at[1], o.at[2]); o.position.copy(o.design);
    o.radius = o.radius || 2.3; items.push(o); itemById[o.id] = o; return o;
  }
  function own(o) { if (o.geometry) owned.push(o.geometry); if (o.material && o.material._ruinsOwn) owned.push(o.material); return o; }
  function addFx(e, parent, pos) { effects.push(e); if (pos) e.object.position.set(pos[0], pos[1], pos[2]); (parent || world).add(e.object); return e; }
  function ownMat(m) { m._ruinsOwn = true; owned.push(m); return m; }
  function canvasTex(c, rep) { var t = new THREE.CanvasTexture(c); if (rep) { t.wrapS = THREE.RepeatWrapping; } t.anisotropy = 4; owned.push(t); return t; }
  function addMat(map, color) { return ownMat(new THREE.MeshBasicMaterial({ map: map, color: color == null ? 0xffffff : color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); }

  function shaftMaterial(color, pow) {
    var m = new THREE.ShaderMaterial({
      uniforms: { uTime: shaftU.uTime, uColor: { value: new THREE.Color(color) }, uPow: { value: pow } },
      vertexShader: 'varying float vF; varying float vY; varying vec3 vP; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * normal); vF = abs(dot(n, normalize(-mv.xyz))); vY = uv.y; vP = position; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 uColor; uniform float uTime; uniform float uPow; varying float vF; varying float vY; varying vec3 vP;' +
        'void main(){ float e = pow(vF, 2.2); float fall = mix(0.2, 1.0, vY) * smoothstep(0.0, 0.12, vY) * smoothstep(1.0, 0.9, vY); float n = 0.7 + 0.3 * sin(vP.y * 2.7 + uTime * 0.6 + vP.x * 3.1) * sin(uTime * 0.41 + vP.z * 2.3 + vP.y);' +
        ' gl_FragColor = vec4(uColor * e * fall * n * uPow, 1.0); }',
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    return ownMat(m);
  }
  function shaft(top, bottom, rTop, rBot, color, pow) {
    var dir = tmpV.set(bottom[0] - top[0], bottom[1] - top[1], bottom[2] - top[2]), L = dir.length();
    var g = new THREE.CylinderGeometry(rTop, rBot, L, 18, 1, true); owned.push(g);
    var m = new THREE.Mesh(g, shaftMaterial(color, pow));
    m.position.set((top[0] + bottom[0]) / 2, (top[1] + bottom[1]) / 2, (top[2] + bottom[2]) / 2);
    m.quaternion.setFromUnitVectors(tmpV2.set(0, 1, 0), dir.multiplyScalar(-1 / L));
    m.renderOrder = 5; world.add(m); return m;
  }
  function brazier(x, y, z, color) {
    var bowl = new THREE.CylinderGeometry(0.32, 0.16, 0.26, 10), stem = new THREE.CylinderGeometry(0.06, 0.1, y - 0.13, 6);
    put('bronze', bowl, [x, y, z]); put('bronze', stem, [x, (y - 0.13) / 2, z]);
    var s = HR.fx.glow({ color: color, size: 1.3, opacity: 0.9 }); s.position.set(x, y + 0.32, z); world.add(s);
    sprites.push({ s: s, base: 1.3, ph: x * 1.7 + z * 0.37 });
    solid([x - 0.3, 0, z - 0.3, x + 0.3, y + 0.15, z + 0.3]);
  }
  function friezeTexture() {
    var c = canvas(1024, 128), x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 128);
    x.strokeStyle = 'rgba(200,150,255,0.55)'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, 10); x.lineTo(1024, 10); x.moveTo(0, 118); x.lineTo(1024, 118); x.stroke();
    for (var i = 0; i < 12; i++) drawGlyph(x, 900 + i, i * 85 + 8, 22, 84, 'rgba(205,165,255,0.95)', 6);
    return canvasTex(c, true);
  }
  function frieze(room, mat) {
    var R = ROOMS[room], y = Math.min(R.h - 0.9, 3.7), h = 0.5, z0 = R.z, hw = R.w / 2 - 0.02, hd = R.d / 2 - 0.02;
    var segs = [[R.w, 0, z0 - hd, 0], [R.w, 0, z0 + hd, Math.PI], [R.d, hw, z0, -Math.PI / 2], [R.d, -hw, z0, Math.PI / 2]];
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i], g = new THREE.PlaneGeometry(s[0], h); owned.push(g);
      (lists.frieze || (lists.frieze = [])).push({ geometry: g, position: [s[1], y, s[2]], rotation: [0, s[3], 0], uv: [s[0] / 1.9, 1, 0, 0] });
    }
  }
  function tablet(id, pos, rotY, rotZ) {
    var L = LORE[id], c = canvas(256, 384), x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, 256, 384);
    x.strokeStyle = 'rgba(255,190,110,0.9)'; x.lineWidth = 5; x.strokeRect(12, 12, 232, 360);
    x.strokeStyle = 'rgba(255,190,110,0.4)'; x.lineWidth = 2; x.strokeRect(22, 22, 212, 340);
    for (var r = 0; r < 4; r++) for (var q = 0; q < 3; q++) drawGlyph(x, L.seed * 31 + r * 3 + q, 32 + q * 66, 40 + r * 80, 62, 'rgba(255,200,120,1)', 5);
    var m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.35), addMat(canvasTex(c), 0xffffff)); owned.push(m.geometry);
    m.position.set(pos[0], pos[1], pos[2]); m.rotation.set(0, rotY || 0, rotZ || 0, 'YXZ'); world.add(m);
    var back = new THREE.BoxGeometry(1.1, 1.55, 0.08); put('bronze', back, [pos[0] - Math.sin(rotY || 0) * 0.05, pos[1], pos[2] - Math.cos(rotY || 0) * 0.05], [0, rotY || 0, rotZ || 0]);
    var nrm = new V3(Math.sin(rotY || 0), 0, Math.cos(rotY || 0));
    addItem({ id: 'glyf-' + id, at: [pos[0] + nrm.x * 0.6, pos[1] - 0.1, pos[2] + nrm.z * 0.6], radius: 2.6, label: 'Läs glyferna: ' + L.title.toLowerCase(), onUse: function () { showLore(id); } });
    return m;
  }

  // ---------- rummen ----------
  function buildShells(fx) {
    ORDER.forEach(function (k) {
      var R = ROOMS[k], doors = [];
      if (k !== 'ljus') doors.push({ wall: 's', x: 0, w: 2, h: 3 });
      if (k !== 'arch') doors.push({ wall: 'n', x: 0, w: 2, h: 3 });
      var sh = fx.geo.roomShell({ w: R.w, h: R.h, d: R.d, origin: [0, 0, R.z], doors: doors, thickness: 0.3 });
      lists.floor = (lists.floor || []).concat([{ geometry: sh.floor }]); lists.wall = (lists.wall || []).concat([{ geometry: sh.walls }]);
      lists.ceil = (lists.ceil || []).concat([{ geometry: sh.ceiling }]); lists.trim = (lists.trim || []).concat([{ geometry: sh.trim }]);
      owned.push(sh.floor, sh.walls, sh.ceiling, sh.trim);
      baseCols = baseCols.concat(sh.colliders); baseCols.push(sh.floorCollider, sh.ceilingCollider);
      // pelare längs långväggarna
      var n = Math.max(2, Math.round(R.d / 5)), i;
      for (i = 0; i < n; i++) {
        var z = R.z - R.d / 2 + (i + 0.5) * R.d / n;
        [-1, 1].forEach(function (s) {
          var x = s * (R.w / 2 - 0.35);
          if (k === 'ljus' && s < 0 && Math.abs(z + 11) < 1.2) return;       // glyfmålet sitter där
          if (k === 'grav') return;
          put('stone', fx.geo.box(0.7, R.h, 0.7), [x, R.h / 2, z]);
          put('bronze', new THREE.BoxGeometry(0.8, 0.18, 0.8), [x, R.h - 0.45, z]);
          put('bronze', new THREE.BoxGeometry(0.8, 0.14, 0.8), [x, 0.07, z]);
          solid([x - 0.36, 0, z - 0.36, x + 0.36, R.h, z + 0.36]);
        });
      }
      // ljusstrimma längs golvkanten
      put('emis', new THREE.BoxGeometry(R.w - 1.6, 0.03, 0.05), [0, 0.02, R.z - R.d / 2 + 0.06]);
      put('emis', new THREE.BoxGeometry(R.w - 1.6, 0.03, 0.05), [0, 0.02, R.z + R.d / 2 - 0.06]);
    });
    // trösklar mellan salarna
    GATES.forEach(function (G) { put('floor', fx.geo.box(2.0, 0.2, 0.62), [0, -0.1, G.z]); solid([-1, -0.2, G.z - 0.31, 1, 0, G.z + 0.31]); });
  }
  function buildGate(G, fx) {
    var grp = new THREE.Group(); grp.position.set(0, 0, G.z);
    var slab = new THREE.Mesh(fx.geo.box(2.0, 3.0, 0.4), fx.mat.rock({ tint: 0x4a4458 })); own(slab); slab.position.y = 1.5; grp.add(slab);
    var c = canvas(256, 384), x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 256, 384);
    x.strokeStyle = 'rgba(190,140,255,0.8)'; x.lineWidth = 6; x.beginPath(); x.arc(128, 150, 80, 0, TAU); x.stroke();
    drawGlyph(x, 'gate' + G.id, 68, 90, 120, 'rgba(220,180,255,1)', 9);
    x.lineWidth = 3; x.strokeRect(20, 20, 216, 344);
    var mat = addMat(canvasTex(c), 0xffffff);
    [1, -1].forEach(function (s) { var p = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.25), mat); owned.push(p.geometry); p.position.set(0, 1.55, s * 0.205); if (s < 0) p.rotation.y = Math.PI; grp.add(p); });
    world.add(grp);
    var g = { id: G.id, puzzle: G.puzzle, grp: grp, mat: mat, open: !!prog.solved[G.puzzle], t: prog.solved[G.puzzle] ? 1 : 0, blocking: !prog.solved[G.puzzle], box: [-1, 0, G.z - 0.3, 1, 3, G.z + 0.3] };
    grp.position.y = -3.05 * g.t; grp.visible = g.t < 1;
    gates[G.id] = g;
  }
  function openGate(id) {
    var g = gates[id]; if (!g || g.open) return; g.open = true;
    tone(98, 0, 2.5, 0.16, 'sawtooth'); tone(147, 0.1, 2.4, 0.12);
    try { HR.post.params.shake = Math.max(HR.post.params.shake, 0.6); } catch (e) { }
  }

  // ---------- 1 Ljussalen ----------
  var SRC = new V3(-5, 1.3, -1), GLY = new V3(-7, 1.3, -11), LBOX = [-7, -14, 7, 2];
  var MPOS = [new V3(-5, 1.3, -5), new V3(4, 1.3, -5), new V3(4, 1.3, -11)];
  function buildLight(fx) {
    var i;
    put('stone', fx.geo.box(0.8, 1.0, 0.8), [SRC.x, 0.5, SRC.z]); solid([SRC.x - 0.4, 0, SRC.z - 0.4, SRC.x + 0.4, 1.0, SRC.z + 0.4]);
    var cg = new THREE.OctahedronGeometry(0.26, 0); owned.push(cg);
    var crystal = new THREE.Mesh(cg, fx.mat.emissive({ color: 0xffe2a8, power: 1.6 })); crystal.position.copy(SRC); crystal.scale.set(1, 1.6, 1); world.add(crystal);
    var oc = new THREE.CircleGeometry(0.95, 24); owned.push(oc);
    var ocu = new THREE.Mesh(oc, fx.mat.emissive({ color: 0xfff0d0, power: 1.5 })); ocu.position.set(SRC.x, 6.98, SRC.z); ocu.rotation.x = Math.PI / 2; world.add(ocu);
    put('bronze', new THREE.TorusGeometry(1.05, 0.09, 6, 28), [SRC.x, 6.95, SRC.z], [Math.PI / 2, 0, 0]);
    shaft([SRC.x, 6.95, SRC.z], [SRC.x, 0.9, SRC.z], 0.95, 0.45, 0xffd9a0, 0.55);
    // glyfmålet på västra väggen
    var c = canvas(256, 256), x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 256, 256);
    x.strokeStyle = 'rgba(255,210,140,1)'; x.lineWidth = 8; x.beginPath(); x.arc(128, 128, 104, 0, TAU); x.stroke(); drawGlyph(x, 'sol', 48, 48, 160, 'rgba(255,220,150,1)', 10);
    glyphTarget = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), addMat(canvasTex(c), 0x553a22)); owned.push(glyphTarget.geometry);
    glyphTarget.position.set(GLY.x + 0.03, 1.5, GLY.z); glyphTarget.rotation.y = Math.PI / 2; world.add(glyphTarget);
    // speglar
    var mm = ownMat(new THREE.MeshStandardMaterial({ color: 0xc8d4ea, metalness: 0.85, roughness: 0.18, envMap: fx.envMap || null, emissive: 0x2a3448, envMapIntensity: 1.4 }));
    for (i = 0; i < 3; i++) {
      var P = MPOS[i];
      put('stone', new THREE.CylinderGeometry(0.34, 0.42, 0.85, 10), [P.x, 0.425, P.z]);
      put('bronze', new THREE.TorusGeometry(0.4, 0.05, 6, 20), [P.x, 0.86, P.z], [Math.PI / 2, 0, 0]);
      solid([P.x - 0.45, 0, P.z - 0.45, P.x + 0.45, 1.9, P.z + 0.45]);
      var head = new THREE.Group(); head.position.copy(P); world.add(head);
      var mg = fx.geo.box(0.95, 0.95, 0.06); owned.push(mg);
      var mirror = new THREE.Mesh(mg, mm); head.add(mirror);
      var fr = new THREE.BoxGeometry(1.05, 0.08, 0.1); owned.push(fr);
      var t1 = new THREE.Mesh(fr, fx.mat.metal({ tint: 0xb08a4a, brushed: true })); t1.position.y = 0.5; head.add(t1);
      var t2 = new THREE.Mesh(fr, t1.material); t2.position.y = -0.5; head.add(t2);
      var m = { i: i, head: head, a: prog.mirrors[i] % 4, cur: 0 };
      m.cur = -m.a * Math.PI / 4; head.rotation.y = m.cur;
      mirrors.push(m);
      (function (mi) {
        addItem({ id: 'spegel-' + (mi.i + 1), at: [P.x, 1.3, P.z], radius: 2.4, label: 'Vrid spegel ' + (mi.i + 1), enabled: function () { return !prog.solved.ljus; },
          onUse: function () { mi.a = (mi.a + 1) % 4; prog.mirrors[mi.i] = mi.a; persist(); tone(520 + mi.i * 90, 0, 0.35, 0.1, 'triangle'); traceBeam(); if (beamOK) solve('ljus'); } });
      })(m);
    }
    for (i = 0; i < 5; i++) { var b = fx.beam({ color: 0xffc879, width: 0.13 }); world.add(b.object); b.setPower(0); beams.push(b); effects.push(b); }
    beamHit = fx.glow({ color: 0xffd9a0, size: 0.9, opacity: 0.9 }); world.add(beamHit);
    tablet('ljus', [6.97, 1.9, -3.2], -Math.PI / 2);
    brazier(-5.6, 1.0, 1.2, 0xffa84a); brazier(5.6, 1.0, 1.2, 0xffa84a);
    // utgång
    var portal = addFx(fx.portalRing(1.25, { color: 0x9a7bff }), world, [0, 1.6, 1.9]); portal.object.rotation.y = Math.PI;
    addItem({ id: 'lamna', at: [0, 1.4, 1.4], radius: 2.4, label: 'Lämna Valvet (tillbaka till skeppet)', onUse: leave });
    addFx(fx.dustMotes([-6.5, 0.3, -13.5, 6.5, 6.5, 1.5], { count: LOW ? 90 : 220, color: 0xffe2b8 }));
    traceBeam();
  }
  function mirrorAt(p, d, from) {
    var best = -1, bd = 1e9;
    for (var i = 0; i < 3; i++) {
      if (i === from) continue; var M = MPOS[i];
      var dx = M.x - p.x, dz = M.z - p.z, along = dx * d.x + dz * d.z; if (along <= 0.05) continue;
      var px = dx - d.x * along, pz = dz - d.z * along; if (px * px + pz * pz > 0.09) continue;
      if (along < bd) { bd = along; best = i; }
    }
    return best;
  }
  function traceBeam() {
    var p = tmpV.copy(SRC), d = tmpV2.set(0, 0, -1), from = -1, i;
    beamN = 0; beamOK = false; beamPts[beamN++].copy(p);
    for (var hop = 0; hop < 5; hop++) {
      var mi = mirrorAt(p, d, from);
      if (mi < 0) {   // till väggen
        var t = 1e9;
        if (d.x > 0.5) t = (LBOX[2] - p.x); else if (d.x < -0.5) t = (p.x - LBOX[0]); else if (d.z > 0.5) t = (LBOX[3] - p.z); else if (d.z < -0.5) t = (p.z - LBOX[1]);
        p.addScaledVector(d, t); beamPts[beamN++].copy(p);
        beamOK = Math.abs(p.x - GLY.x) < 0.05 && Math.abs(p.z - GLY.z) < 0.45;
        break;
      }
      p.copy(MPOS[mi]); beamPts[beamN++].copy(p); from = mi;
      var th = mirrors[mi] ? mirrors[mi].a * Math.PI / 4 : 0, nx = -Math.sin(th), nz = Math.cos(th), dn = d.x * nx + d.z * nz;
      if (Math.abs(dn) < 0.1 || Math.abs(Math.abs(dn) - 1) < 0.1) break;    // längs eller rakt mot spegeln: strålen tar slut här
      d.x -= 2 * dn * nx; d.z -= 2 * dn * nz; d.x = Math.round(d.x); d.z = Math.round(d.z);
    }
    for (i = 0; i < beams.length; i++) {
      if (i < beamN - 1) { beams[i].set(beamPts[i], beamPts[i + 1]); beams[i].setPower(1); } else beams[i].setPower(0);
    }
    if (beamHit) beamHit.position.copy(beamPts[beamN - 1]);
    if (glyphTarget) glyphTarget.material.color.setHex(beamOK || prog.solved.ljus ? 0xffffff : 0x553a22);
  }

  // ---------- 2 Tonsalen ----------
  var STONE_X = [-3, -1.5, 0, 1.5, 3], STONE_Z = -18.8;
  function buildTone(fx) {
    var i;
    for (i = 0; i < 5; i++) {
      var N = NOTES[i], x = STONE_X[i];
      put('stone', fx.geo.box(0.4, 1.1, 0.4), [x, 0.55, STONE_Z]);
      put('bronze', new THREE.BoxGeometry(0.5, 0.08, 0.5), [x, 1.12, STONE_Z]);
      solid([x - 0.22, 0, STONE_Z - 0.22, x + 0.22, 1.15, STONE_Z + 0.22]);
      var c = canvas(128, 128), ctx = c.getContext('2d'); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 128, 128); drawShape(ctx, N.shape, 64, 64, 96, '#ffffff', false);
      var mat = addMat(canvasTex(c), N.hex);
      var pl = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), mat); owned.push(pl.geometry); pl.position.set(x, 0.8, STONE_Z + 0.205); world.add(pl);
      var top = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), mat); owned.push(top.geometry); top.position.set(x, 1.165, STONE_Z); top.rotation.x = -Math.PI / 2; world.add(top);
      var gl = fx.glow({ color: N.hex, size: 0.9, opacity: 0.2 }); gl.position.set(x, 1.45, STONE_Z); world.add(gl);
      stones.push({ i: i, mat: mat, glow: gl });
      (function (k) {
        addItem({ id: 'ton-' + (k + 1), at: [x, 1.2, STONE_Z], radius: 1.7, label: 'Slå an den ' + NOTES[k].name + ' tonen', onUse: function () { strike(k); } });
      })(i);
    }
    // portens skärm: visar tonföljden med former och färger (fungerar utan ljud)
    toneDraw = function (ctx, t, w, h) {
      ctx.fillStyle = '#07050d'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(190,150,255,0.7)'; ctx.lineWidth = 3; ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.fillStyle = '#d9c8ff'; ctx.font = '600 22px "Chakra Petch", sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(prog.solved.ton ? 'PORTEN ÖPPEN' : (toneState.heard ? 'SVARA PORTEN' : 'LYSSNA FÖRST'), w / 2, 34);
      for (var j = 0; j < SEQ.length; j++) {
        var cx = w / 2 + (j - 1.5) * 112, cy = 140, n = NOTES[SEQ[j]], on = toneState.heard || prog.solved.ton || toneState.playing >= j;
        var done = prog.solved.ton || j < toneState.input.length, playing = toneState.playing === j;
        ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2; ctx.strokeRect(cx - 48, cy - 48, 96, 96);
        if (on) drawShape(ctx, n.shape, cx, cy, playing ? 92 : 76, n.color, done || playing);
        else { ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fillText('?', cx, cy + 8); }
      }
      if (toneState.flash > 0) { ctx.fillStyle = 'rgba(255,90,80,' + (toneState.flash * 0.45).toFixed(2) + ')'; ctx.fillRect(0, 0, w, h); }
      ctx.fillStyle = 'rgba(220,210,255,0.75)'; ctx.font = '500 16px "IBM Plex Sans", sans-serif';
      ctx.fillText('Spela tonerna i samma ordning på stenarna', w / 2, h - 18);
    };
    var sm = HR.fx.mat.screen(toneDraw, { w: 512, h: 256, fps: 10 }); ownMat(sm);
    tonePanel = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.9), sm); owned.push(tonePanel.geometry);
    tonePanel.position.set(-2.4, 1.75, -24.53); world.add(tonePanel);
    put('bronze', new THREE.BoxGeometry(2.0, 1.1, 0.1), [-2.4, 1.75, -24.6]);
    addItem({ id: 'lyssna', at: [-2.4, 1.5, -23.9], radius: 2.4, label: 'Lyssna på porten', onUse: playSeq });
    tablet('ton', [-3.97, 1.9, -20.7], Math.PI / 2);
    brazier(-3.2, 1.0, -15.4, 0x7fd6ff); brazier(3.2, 1.0, -23.9, 0x7fd6ff);
  }
  function playSeq() {
    if (prog.solved.ton) { say('Porten är redan öppen.', { key: 'ruins-ton-open', cooldown: 20 }); return; }
    toneState.playing = 0; toneState.playT = 0; toneState.input.length = 0; toneState.heard = true;
    say('Porten sjunger fyra toner. Formerna och färgerna syns på skärmen. Spela samma följd på stenarna.', { key: 'ruins-ton-hint' });
    sound(SEQ[0]);
  }
  function sound(k) { tone(NOTES[k].f, 0, 1.2, 0.22); toneState.lit[k] = 1; }
  function strike(k) {
    if (prog.solved.ton) { sound(k); return; }
    sound(k);
    var need = SEQ[toneState.input.length];
    if (k !== need) {
      toneState.input.length = 0; toneState.flash = 1;
      setTimeout(buzz, 250);
      if (k === SEQ[0]) toneState.input.push(k);
      if (!toneState.heard) say('Stenarna svarar porten. Lyssna på porten först: skärmen bredvid den visar vilka toner den vill ha.', { key: 'ruins-ton-first' });
      else toast('Fel ton – börja om från början', 'warn');
      return;
    }
    toneState.input.push(k);
    if (toneState.input.length === SEQ.length) { chord([261.63, 329.63, 392, 523.25], 0.4); solve('ton'); }
  }

  // ---------- 3 Gravitationssalen ----------
  function pedestal(fx, surf, nrm, color, rotEuler) {
    var grp = new THREE.Group(); grp.position.set(surf[0], surf[1], surf[2]); grp.rotation.set(rotEuler[0], rotEuler[1], rotEuler[2]); world.add(grp);
    var col = new THREE.Mesh(fx.geo.box(0.42, 1.0, 0.42), fx.mat.rock({ tint: 0x6a6276 })); own(col); col.position.y = 0.5; grp.add(col);
    var cap = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.07, 16), fx.mat.emissive({ color: color, power: 1.4 })); own(cap); cap.position.y = 1.03; grp.add(cap);
    var gl = fx.glow({ color: color, size: 0.8, opacity: 0.7 }); gl.position.y = 1.2; grp.add(gl);
    sprites.push({ s: gl, base: 0.8, ph: surf[2] });
    var bx = [0, 0, 0, 0, 0, 0];
    for (var j = 0; j < 3; j++) { if (nrm[j]) { bx[j] = Math.min(surf[j], surf[j] + nrm[j]); bx[j + 3] = Math.max(surf[j], surf[j] + nrm[j]); } else { bx[j] = surf[j] - 0.21; bx[j + 3] = surf[j] + 0.21; } }
    solid(bx);
    return [surf[0] + nrm[0] * 1.15, surf[1] + nrm[1] * 1.15, surf[2] + nrm[2] * 1.15];
  }
  function buildGrav(fx) {
    var FLOOR = [0, 1, 0], EAST = [-1, 0, 0], CEIL = [0, -1, 0];
    var rEast = [0, 0, Math.PI / 2], rCeil = [Math.PI, 0, 0];
    var pA = pedestal(fx, [-2.5, 0, -29], FLOOR, 0xb48cff, [0, 0, 0]);
    var pB = pedestal(fx, [6, 6.5, -33], EAST, 0xb48cff, rEast);
    var pB2 = pedestal(fx, [6, 2.6, -27.6], EAST, 0x8fe3a2, rEast);
    var pC = pedestal(fx, [2.5, 10, -33.8], CEIL, 0x8fe3a2, rCeil);
    var pL = pedestal(fx, [-2.5, 10, -35.6], CEIL, 0xffb347, rCeil);
    function busy() { return !!anim; }
    addItem({ id: 'tyngd-golv', at: pA, radius: 2.2, label: 'Vrid tyngden mot östra väggen', enabled: function () { return gravK === 0 && !busy(); }, onUse: function () { setGravity(1); } });
    addItem({ id: 'tyngd-vagg', at: pB, radius: 2.2, label: 'Vrid tyngden mot taket', enabled: function () { return gravK === 1 && !busy(); }, onUse: function () { setGravity(2); } });
    addItem({ id: 'tyngd-vagg-ner', at: pB2, radius: 2.2, label: 'Vrid tyngden tillbaka mot golvet', enabled: function () { return gravK === 1 && !busy(); }, onUse: function () { setGravity(0); } });
    addItem({ id: 'tyngd-tak', at: pC, radius: 2.2, label: 'Vrid tyngden tillbaka mot golvet', enabled: function () { return gravK === 2 && !busy(); }, onUse: function () { setGravity(0); } });
    addItem({ id: 'portspak', at: pL, radius: 2.2, label: 'Lossa porten', enabled: function () { return gravK === 2 && !busy() && !prog.solved.grav; },
      onUse: function () { solve('grav'); say('Porten är lös. Vrid tyngden tillbaka mot golvet och gå ut genom norra porten.', { key: 'ruins-grav-lever', tone: 'ok' }); } });
    // lysande stigar: golv -> östra väggen -> taket
    put('emis', new THREE.BoxGeometry(0.08, 0.02, 0.08), [0, 0.01, -29]);
    put('emis', new THREE.BoxGeometry(8.3, 0.02, 0.06), [1.85, 0.01, -29]);             // golv mot öster
    put('emis', new THREE.BoxGeometry(0.02, 6.5, 0.06), [5.99, 3.25, -29]);             // upp på väggen
    put('emis', new THREE.BoxGeometry(0.02, 0.06, 4.1), [5.99, 6.5, -31]);
    put('emis', new THREE.BoxGeometry(0.02, 3.5, 0.06), [5.99, 8.25, -33]);             // vidare mot taket
    put('emis', new THREE.BoxGeometry(3.5, 0.02, 0.06), [4.25, 9.99, -33]);
    put('emis', new THREE.BoxGeometry(0.06, 0.02, 2.7), [2.5, 9.99, -34.65]);
    put('emis', new THREE.BoxGeometry(5.0, 0.02, 0.06), [0, 9.99, -35.6]);
    // takets "golv": plattor och ett mönster så att taket ser gångbart ut
    for (var i = 0; i < 4; i++) put('bronze', new THREE.BoxGeometry(10.4, 0.06, 0.12), [0, 9.96, -26.7 - i * 3]);
    for (i = 0; i < 4; i++) put('bronze', new THREE.BoxGeometry(0.06, 10.4, 0.12), [5.96, 5, -26.7 - i * 3]);
    // ljusschakt in genom springor högt på västra väggen
    shaft([-6, 8.6, -28], [2, 0.2, -28.6], 0.25, 1.1, 0xc4a8ff, 0.35);
    shaft([-6, 8.6, -34], [1.2, 0.2, -34.2], 0.25, 1.1, 0xc4a8ff, 0.3);
    put('emis', new THREE.BoxGeometry(0.04, 1.4, 0.35), [-5.99, 8.6, -28]);
    put('emis', new THREE.BoxGeometry(0.04, 1.4, 0.35), [-5.99, 8.6, -34]);
    // tyngdglyfen sitter högt på norra väggen, rättvänd när man står på östra väggen
    tablet('grav', [4.3, 7.6, -37.17], 0, Math.PI / 2);
    addFx(fx.dustMotes([-5.5, 0.4, -36.8, 5.5, 9.6, -25.6], { count: LOW ? 90 : 220, color: 0xd8c8ff }));
    brazier(-5.2, 1.0, -26.0, 0xb48cff);
  }
  function setGravity(k, instant) {
    if (!place || k === gravK && !anim) return;
    var from = anim ? anim.to : gravK;
    if (instant) { anim = null; gravK = k; rotFor(k, qA); applyFrame(qA); place.gravity = 9.8; rebuildColliders(); return; }
    var d = toDesign(HR.walk.pos, gravK, new V3());
    // lyft spelaren mot salens mitt en aning, så att hen faller mot den nya ytan
    d.x = U.clamp(d.x, GBOX[0] + 0.8, GBOX[3] - 0.8); d.y = U.clamp(d.y + 0.6, GBOX[1] + 0.8, GBOX[4] - 0.8); d.z = U.clamp(d.z, GBOX[2] + 0.8, GBOX[5] - 0.8);
    anim = { from: from, to: k, t: 0, dur: 1.4, d: d };
    place.gravity = 0; HR.walk.vel.set(0, 0, 0);
    tone(70, 0, 1.6, 0.2, 'sawtooth'); tone(140, 0.2, 1.4, 0.1);
    try { HR.post.params.shake = Math.max(HR.post.params.shake, 0.8); } catch (e) { }
    say(k === 0 ? 'Tyngden pekar mot golvet igen.' : k === 1 ? 'Tyngden vrids mot östra väggen. Det blir ditt nya golv. Följ den lysande stigen.' : 'Nu är taket ditt golv. Spaken där lossar porten.', { key: 'ruins-grav-' + k, cooldown: 30 });
    HR.bus.emit('ruins:gravity', { k: k });
  }
  function updateGravAnim(dt) {
    if (!anim) return;
    anim.t = Math.min(1, anim.t + dt / anim.dur);
    var e = anim.t * anim.t * (3 - 2 * anim.t);
    rotFor(anim.from, qA); rotFor(anim.to, qB); tmpQ.copy(qA).slerp(qB, e);
    applyFrame(tmpQ);
    qInv.copy(tmpQ).conjugate();
    HR.walk.pos.copy(anim.d).sub(GC).applyQuaternion(qInv).add(GC); HR.walk.vel.set(0, 0, 0);
    HR.walk.pitch *= 0.96;
    if (anim.t >= 1) { gravK = anim.to; anim = null; place.gravity = 9.8; rebuildColliders(); }
  }

  // ---------- 4 Stjärnsalen ----------
  var HOLO = new V3(2.2, 3.0, -46.4), REF = new V3(-3.7, 4.5, -51.66);
  function ringGeometry(ri, ticks) {
    var parts = [], lines = PULSARS[ri], i, j, r = U.rng('ring' + ri);
    function seg(x0, y0, x1, y1, w) {
      var dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy); if (L < 1e-4) return;
      var g = new THREE.PlaneGeometry(L, w); owned.push(g);
      parts.push({ geometry: g, position: [(x0 + x1) / 2, (y0 + y1) / 2, 0], rotation: [0, 0, Math.atan2(dy, dx)] });
    }
    for (i = 0; i < lines.length; i++) {
      var a = lines[i][0] * Math.PI / 180, L = lines[i][1], ca = Math.cos(a), sa = Math.sin(a), gc = ri === 2 && i === lines.length - 1;
      seg(0, 0, ca * L, sa * L, gc ? 0.05 : 0.035);
      if (ticks && !gc) {   // binära streck för perioden (påhittade värden i Pioneerplattans stil)
        var bits = 5 + Math.floor(r() * 4);
        for (j = 0; j < bits; j++) { var u = L * (0.35 + 0.6 * j / bits), big = r() < 0.5, tl = big ? 0.12 : 0.06; seg(ca * u - sa * tl, sa * u + ca * tl, ca * u + sa * tl, sa * u - ca * tl, 0.022); }
      }
    }
    var cr = new THREE.RingGeometry(RING_R[ri] - 0.015, RING_R[ri] + 0.015, 72); owned.push(cr); parts.push({ geometry: cr });
    var out = HR.fx.geo.merge(parts); owned.push(out); return out;
  }
  function buildStar(fx) {
    var i;
    // hologrammet: tre ringar som snurrar runt Z (skivan står upp mot ingången)
    var holo = new THREE.Group(); holo.position.copy(HOLO); world.add(holo);
    for (i = 0; i < 3; i++) {
      var mat = ownMat(new THREE.MeshBasicMaterial({ color: 0x5fd0ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      var m = new THREE.Mesh(ringGeometry(i, true), mat); holo.add(m);
      var rg = { i: i, mesh: m, mat: mat, off: prog.rings[i] % RING_STEPS, cur: 0 };
      rg.cur = rg.off * TAU / RING_STEPS; m.rotation.z = rg.cur; rings.push(rg);
    }
    var sun = fx.glow({ color: 0xffe6b0, size: 0.6, opacity: 1 }); holo.add(sun);
    // emittern i golvet + svag ljuskägla
    put('bronze', new THREE.CylinderGeometry(0.9, 1.1, 0.2, 20), [HOLO.x, 0.1, HOLO.z]);
    put('emis', new THREE.CylinderGeometry(0.6, 0.6, 0.03, 20), [HOLO.x, 0.21, HOLO.z]);
    solid([HOLO.x - 1.0, 0, HOLO.z - 1.0, HOLO.x + 1.0, 0.2, HOLO.z + 1.0]);
    shaft([HOLO.x, 7.95, HOLO.z], [HOLO.x, 0.3, HOLO.z], 0.5, 1.4, 0x8fb8ff, 0.28);
    // facit: Murarnas karta inristad på norra väggen ovanför porten
    var c = canvas(512, 512), x = c.getContext('2d'), S = 512 / 5.2, cx = 256, cy = 256;
    x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512);
    x.strokeStyle = 'rgba(255,196,110,0.95)'; x.lineCap = 'round';
    for (i = 0; i < 3; i++) {
      x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, RING_R[i] * S, 0, TAU); x.stroke();
      var r = U.rng('ring' + i);
      PULSARS[i].forEach(function (p, j) {
        var a = p[0] * Math.PI / 180, L = p[1], gc = i === 2 && j === PULSARS[i].length - 1;
        x.lineWidth = gc ? 5 : 3.5; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * L * S, cy - Math.sin(a) * L * S); x.stroke();
        if (!gc) { var bits = 5 + Math.floor(r() * 4); for (var k = 0; k < bits; k++) { var u = L * (0.35 + 0.6 * k / bits), big = r() < 0.5, tl = big ? 0.12 : 0.06, ca = Math.cos(a), sa = Math.sin(a); x.lineWidth = 2; x.beginPath(); x.moveTo(cx + (ca * u - sa * tl) * S, cy - (sa * u + ca * tl) * S); x.lineTo(cx + (ca * u + sa * tl) * S, cy - (sa * u - ca * tl) * S); x.stroke(); } }
      });
    }
    x.fillStyle = 'rgba(255,230,170,1)'; x.beginPath(); x.arc(cx, cy, 7, 0, TAU); x.fill();
    refMat = addMat(canvasTex(c), 0x8a6a40);
    var ref = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6), refMat); owned.push(ref.geometry); ref.position.copy(REF); world.add(ref);
    put('ceil', fx.geo.box(4.9, 4.9, 0.12), [REF.x, REF.y, -51.74]);
    put('bronze', new THREE.TorusGeometry(2.35, 0.07, 6, 48), [REF.x, REF.y, -51.64]);
    var rl = fx.geo.label('MURARNAS KARTA', { size: 0.16, color: '#ffc879' }); rl.position.set(REF.x, REF.y - 2.65, -51.6); world.add(rl);
    // tre pulpeter, en per ring
    var names = ['INRE RINGEN', 'MELLANRINGEN', 'YTTRE RINGEN'], cxs = [-2.7, 0, 2.7];
    for (i = 0; i < 3; i++) {
      var X = cxs[i], Z = -42.4;
      put('stone', fx.geo.box(0.8, 1.0, 0.5), [X, 0.5, Z]);
      put('bronze', new THREE.BoxGeometry(0.9, 0.06, 0.62), [X, 1.06, Z], [-0.35, 0, 0]);
      put('emis', new THREE.TorusGeometry(0.12 + i * 0.06, 0.012, 4, 24), [X, 1.1, Z], [Math.PI / 2 - 0.35, 0, 0]);
      solid([X - 0.42, 0, Z - 0.3, X + 0.42, 1.1, Z + 0.3]);
      var lb = fx.geo.label(names[i], { size: 0.11, color: '#9fdcff' }); lb.position.set(X, 0.72, Z + 0.26); world.add(lb);
      (function (k) {
        addItem({ id: 'ring-' + (k + 1), at: [X, 1.25, Z], radius: 1.9, label: 'Vrid ' + names[k].toLowerCase(), enabled: function () { return !prog.solved.stjarna; },
          onUse: function () { var rg = rings[k]; rg.off = (rg.off + 1) % RING_STEPS; prog.rings[k] = rg.off; persist(); tone(330 + k * 110, 0, 0.4, 0.1, 'triangle'); checkStar(); } });
      })(i);
    }
    tablet('stjarna', [-6.97, 1.9, -42.5], Math.PI / 2);
    brazier(5.8, 1.0, -38.6, 0x6f9bff); brazier(-5.8, 1.0, -51.0, 0x6f9bff);
    checkStar(true);
  }
  function checkStar(silent) {
    var all = true;
    for (var i = 0; i < rings.length; i++) { var ok = rings[i].off === 0 || prog.solved.stjarna; rings[i].mat.color.setHex(ok ? 0xffc860 : 0x5fd0ff); if (!ok) all = false; }
    if (refMat) refMat.color.setHex(prog.solved.stjarna ? 0xffffff : 0x8a6a40);
    if (all && !silent && !prog.solved.stjarna) { chord([293.66, 369.99, 440, 587.33], 0.2); solve('stjarna'); }
  }

  // ---------- 5 Arkivet ----------
  var HEART = new V3(0, 4.4, -59.2);
  function buildArchive(fx) {
    var ig = new THREE.OctahedronGeometry(0.8, 0); ig.scale(1, 1.7, 1); owned.push(ig);
    heart = addFx(fx.hologram(ig, { color: 0xc58bff, flicker: 0.2 }), world, [HEART.x, HEART.y, HEART.z]);
    heartRing = addFx(fx.holoRing(1.7, { color: 0xffc879 }), world, [HEART.x, 2.4, HEART.z]);
    var inner = fx.glow({ color: 0xe0c8ff, size: 2.4, opacity: 0.8 }); inner.position.copy(HEART); world.add(inner); sprites.push({ s: inner, base: 2.4, ph: 3 });
    var oc = new THREE.CircleGeometry(1.1, 24); owned.push(oc);
    var ocu = new THREE.Mesh(oc, fx.mat.emissive({ color: 0xffe9c0, power: 1.4 })); ocu.position.set(HEART.x, 8.98, HEART.z); ocu.rotation.x = Math.PI / 2; world.add(ocu);
    shaft([HEART.x, 8.95, HEART.z], [HEART.x, 0.1, HEART.z], 1.1, 1.6, 0xffe2b0, 0.4);
    // altaret
    put('stone', fx.geo.box(1.5, 0.95, 0.8), [0, 0.475, -56.4]);
    put('bronze', new THREE.BoxGeometry(1.7, 0.08, 1.0), [0, 0.99, -56.4]);
    put('emis', new THREE.BoxGeometry(1.2, 0.02, 0.05), [0, 1.04, -56.1]);
    solid([-0.85, 0, -56.9, 0.85, 1.05, -55.9]);
    var gift = fx.glow({ color: 0xc58bff, size: 0.8, opacity: 0.9 }); gift.position.set(0, 1.35, -56.4); world.add(gift); sprites.push({ s: gift, base: 0.8, ph: 1, gift: true });
    addItem({ id: 'arv', at: [0, 1.3, -56.0], radius: 2.4, label: 'Ta emot Murarnas arv', enabled: function () { return !prog.rewarded; }, onUse: reward });
    tablet('arkiv1', [-5.97, 1.9, -57.4], Math.PI / 2);
    tablet('arkiv2', [5.97, 1.9, -59.4], -Math.PI / 2);
    var portal = addFx(fx.portalRing(1.3, { color: 0x7fd6ff }), world, [0, 1.7, -64.3]);
    void portal;
    addItem({ id: 'lamna-arkiv', at: [0, 1.4, -63.6], radius: 2.4, label: 'Lämna Valvet (tillbaka till skeppet)', onUse: leave });
    addFx(fx.dustMotes([-5.5, 0.3, -63.8, 5.5, 8.5, -53], { count: LOW ? 80 : 180, color: 0xffe2b8 }));
    brazier(-4.8, 1.0, -63.2, 0xffc06a); brazier(4.8, 1.0, -63.2, 0xffc06a);
  }

  // ---------- hela platsen ----------
  function buildAll() {
    var fx = HR.fx, i;
    world = new THREE.Group(); world.name = 'ruins:world'; place.group.add(world);
    lists = {}; baseCols = []; items = []; itemById = {}; gates = {}; mirrors = []; beams = []; stones = []; rings = []; sprites = []; effects = []; owned = []; shaftMats = [];
    buildShells(fx);
    GATES.forEach(function (G) { buildGate(G, fx); });
    buildLight(fx); buildTone(fx); buildGrav(fx); buildStar(fx); buildArchive(fx);
    var fmat = addMat(friezeTexture(), 0xb48cff);
    ORDER.forEach(function (k) { frieze(k, fmat); });
    // ljus: en punktlampa per sal (5 st)
    ORDER.forEach(function (k) {
      var R = ROOMS[k], L = new THREE.PointLight(R.light, R.li, Math.max(R.w, R.d) * 1.6, 1.6);
      L.position.set(k === 'ljus' ? -1 : 0, R.h - 1.4, R.z); world.add(L);
    });
    var M = {
      floor: fx.mat.rock({ tint: 0x4d4652 }), wall: fx.mat.rock({ tint: 0x4a4458, strata: true }), ceil: fx.mat.rock({ tint: 0x2e2a36 }),
      trim: fx.mat.metal({ tint: 0xb08a4a, brushed: true }), stone: fx.mat.rock({ tint: 0x6a6276 }), bronze: fx.mat.metal({ tint: 0x9a7a44, brushed: true }),
      emis: fx.mat.emissive({ color: 0xc8a2ff, power: 1.25 }), frieze: fmat
    };
    for (var key in lists) {
      if (!lists[key].length) continue;
      var g = fx.geo.merge(lists[key]); owned.push(g);
      var mesh = new THREE.Mesh(g, M[key] || M.stone); world.add(mesh);
    }
    lists = {};
    place.interact = items;
    for (i = 0; i < GATES.length; i++) { var gg = gates[GATES[i].id]; gg.grp.position.y = -3.05 * gg.t; }
  }
  function disposeAll() {
    var i;
    for (i = 0; i < effects.length; i++) { try { effects[i].dispose(); } catch (e) { } }
    for (i = 0; i < owned.length; i++) { try { if (owned[i] && owned[i].dispose) owned[i].dispose(); } catch (e) { } }
    effects = []; owned = []; sprites = []; mirrors = []; beams = []; stones = []; rings = []; items = []; itemById = {}; gates = {};
    beamHit = null; glyphTarget = null; tonePanel = null; refMat = null; heart = null; heartRing = null;
    if (world && world.parent) world.parent.remove(world);
    world = null;
    if (place) { place.interact = []; place.colliders = []; }
  }

  function roomAt(z) { for (var i = 0; i < ORDER.length; i++) { var R = ROOMS[ORDER[i]]; if (z <= R.z + R.d / 2 + 0.3 && z >= R.z - R.d / 2 - 0.3) return ORDER[i]; } return ''; }
  var ROOM_HINT = {
    ljus: 'Ljussalen. Strålen från kristallen måste nå glyfen på västra väggen. Gå fram till en spegel och vrid den.',
    ton: 'Tonsalen. Lyssna på porten, och spela sedan samma toner på stenarna. Skärmen visar formerna om ljudet är av.',
    grav: 'Gravitationssalen. Porten mot norr lossas från taket. Spakarna här vrider tyngden ett kvarts varv i taget.',
    star: 'Stjärnsalen. Vrid ringarna tills hologrammet stämmer med kartan på väggen. Det här är en nick till en verklig karta.',
    arch: 'Arkivet, Murarnas sista sal. Läs tavlorna och ta emot det de lämnade.'
  };

  function solve(id) {
    if (prog.solved[id]) return;
    prog.solved[id] = true; persist();
    var P = PUZ[id];
    HR.discover('ruins:' + id, { title: 'Valvet: ' + P.title, text: P.text, kind: 'ruin', real: false, points: 120 });
    emit('ruins:puzzle', { id: id });
    var map = { ljus: 'g1', ton: 'g2', grav: 'g3', stjarna: 'g4' };
    if (gates[map[id]]) { openGate(map[id]); gates[map[id]].blocking = false; rebuildColliders(); }
    if (id === 'ljus') { traceBeam(); say('Strålen träffar glyfen. Porten mot nästa sal sjunker ner i golvet.', { key: 'ruins-ljus-ok', tone: 'ok' }); }
    if (id === 'ton') say('Porten svarar med samma toner och glider undan.', { key: 'ruins-ton-ok', tone: 'ok' });
    if (id === 'stjarna') { checkStar(true); say('Kartan stämmer. Murarna skrev sin adress med pulsarer, precis som Pioneer-plattan gör med vår.', { key: 'ruins-star-ok', tone: 'science' }); }
    try { emit('ui', { kind: 'reward' }); } catch (e) { }
  }
  function reward() {
    if (prog.rewarded) return;
    prog.rewarded = true; prog.done = true; persist();
    var got = [];
    try { if (HR.build && HR.build.grant && HR.build.get && HR.build.get('hyperkondensator')) { HR.build.grant('hyperkondensator', { silent: true }); got.push('ritningen Hyperkondensator'); } } catch (e) { fail('grant', e); }
    try { if (HR.inv && HR.inv.add) { HR.inv.add('signal-crystal', 4, { force: true }); HR.inv.add('exotic-matter', 2, { force: true }); got.push('4 signalkristaller', '2 exotisk materia'); } } catch (e) { fail('inv', e); }
    emit('gift', { kind: 'hyper-sight', source: 'ruins' }); got.push('skarpare hypersyn');
    try { if (HR.flags && HR.flags.set) HR.flags.set('ruins-done', true); } catch (e) { }
    try { if (HR.build && HR.build.unlock) HR.build.unlock('visit:hyper'); } catch (e) { }
    HR.discover('ruins:arkiv', { title: 'Valvet: Murarnas arv', text: 'Du tog emot Murarnas arv: ' + got.join(', ') + '. Murarna är påhittade.', kind: 'ruin', real: false, points: 300 });
    chord([261.63, 329.63, 392, 493.88, 587.33], 0);
    toast('Murarnas arv: ' + got.join(', '), 'ok');
    say('Du fick ' + got.join(', ') + '. Allt i Valvet är påhittat, men gåvorna fungerar i spelet. Portalen bakom hjärtat leder hem.', { key: 'ruins-reward', tone: 'ok' });
    emit('ruins:done', {});
    emit('ui', { kind: 'reward' });
  }
  function leave() {
    if (HR.walk.place !== place) return;
    HR.leavePlace();
  }
  function enter() {
    if (!place) return false;
    found();
    return HR.enterPlace(PLACE);
  }

  // =====================================================================================
  //  GLYFPANELEN (glidande, svensk översättning)
  // =====================================================================================
  var lore = null, loreParts = {}, menuAdded = false;
  function css() {
    if (document.getElementById('ruins-css')) return;
    var s = document.createElement('style'); s.id = 'ruins-css';
    s.textContent = [
      '.ruins-lore{position:fixed;z-index:7;right:calc(12px + var(--sar));top:calc(78px + var(--sat));width:min(380px,calc(100vw - 24px));max-height:calc(100% - 180px);overflow:auto;',
      ' background:var(--glass);border:1px solid rgba(197,139,255,.45);border-radius:var(--r);padding:14px 16px 16px;color:var(--text);font-family:var(--f-body);',
      ' box-shadow:0 10px 40px rgba(0,0,0,.5),0 0 24px rgba(197,139,255,.15);transform:translateX(calc(100% + 40px));opacity:0;transition:transform .45s cubic-bezier(.2,.8,.2,1),opacity .35s;pointer-events:none;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}',
      '.ruins-lore.open{transform:none;opacity:1;pointer-events:auto}',
      '.ruins-lore-head{display:flex;align-items:center;gap:8px;margin-bottom:8px}',
      '.ruins-lore-head h3{flex:1;margin:0;font-family:var(--f-display);font-size:18px;letter-spacing:.04em;color:#e3cfff;min-width:0}',
      '.ruins-x{flex:none;width:40px;height:40px;border-radius:10px;border:1px solid var(--line);background:rgba(255,255,255,.05);color:var(--text);font-size:22px;cursor:pointer}',
      '.ruins-tag{flex:none;font:600 11px var(--f-mono);padding:3px 7px;border-radius:6px;border:1px solid rgba(197,139,255,.6);color:var(--hyper);text-transform:uppercase;letter-spacing:.06em}',
      '.ruins-tag.real{border-color:rgba(127,214,255,.6);color:var(--cold)}',
      '.ruins-room{font:500 12px var(--f-mono);color:var(--dim);margin:0 0 8px}',
      '.ruins-gl{display:block;width:100%;height:auto;max-height:110px;border-radius:8px;background:#06040b;margin-bottom:10px}',
      '.ruins-tr{font-size:15px;line-height:1.55;margin:0 0 10px}',
      '.ruins-tr span{opacity:0;transition:opacity .4s}.ruins-lore.open .ruins-tr span{opacity:1}',
      '.ruins-real{font-size:13.5px;line-height:1.5;margin:10px 0 0;padding:9px 11px;border-radius:8px;background:rgba(127,214,255,.08);border-left:3px solid var(--cold)}',
      '.ruins-note{font-size:12px;color:var(--dim);margin:8px 0 0}',
      'body.ruins-reading #prompt{display:none}',
      'body.touch .ruins-lore{left:calc(8px + var(--sal));right:calc(8px + var(--sar));width:auto;top:calc(104px + var(--sat));max-height:calc(100% - 350px - var(--sat));min-height:180px;padding:12px 14px 14px}',
      'body.touch .ruins-tr{font-size:15px}',
      '@media (orientation:landscape) and (max-height:500px){body.touch .ruins-lore{left:auto;width:min(420px,50vw);top:calc(66px + var(--sat));max-height:calc(100% - 74px - var(--sat) - var(--sab));min-height:0} body.touch .ruins-gl{max-height:64px} body.touch.ruins-reading #bubble{visibility:hidden}}',
      '.ruins-list h4{margin:14px 0 4px;font-family:var(--f-display);color:#e3cfff}.ruins-list p{margin:0 0 6px;line-height:1.5}'
    ].join('\n');
    document.head.appendChild(s);
  }
  function buildLorePanel() {
    if (lore) return;
    css();
    var el = HR.ui.el;
    var x = el('button', { class: 'ruins-x', type: 'button', 'aria-label': 'Stäng', text: '×' });
    HR.ui.help(x, 'Stänger översättningen.');
    x.addEventListener('click', hideLore);
    loreParts.title = el('h3', { text: '' }); loreParts.room = el('p', { class: 'ruins-room', text: '' });
    loreParts.cv = el('canvas', { class: 'ruins-gl', width: 720, height: 120, 'aria-hidden': 'true' });
    loreParts.tr = el('p', { class: 'ruins-tr' }); loreParts.real = el('p', { class: 'ruins-real' });
    loreParts.note = el('p', { class: 'ruins-note', text: 'ADA: översättningen är ungefärlig. Murarna, deras språk och Valvet är påhittade.' });
    var tag = el('span', { class: 'ruins-tag', text: 'Påhittat' });
    HR.ui.help(tag, 'Texten och folket som skrev den är påhittade för spelet.');
    lore = el('div', { class: 'ruins-lore', role: 'dialog', 'aria-label': 'Glyföversättning', 'aria-hidden': 'true' },
      [el('div', { class: 'ruins-lore-head' }, [tag, loreParts.title, x]), loreParts.room, loreParts.cv, loreParts.tr, loreParts.real, loreParts.note]);
    HR.ui.help(lore, 'Översättning av Murarnas glyfer till svenska.');
    (HR.ui.side || document.body).appendChild(lore);
  }
  function showLore(id) {
    var L = LORE[id]; if (!L) return;
    buildLorePanel();
    loreParts.title.textContent = L.title; loreParts.room.textContent = L.room + ' · glyftavla';
    var c = loreParts.cv.getContext('2d'); c.clearRect(0, 0, 720, 120); c.fillStyle = '#06040b'; c.fillRect(0, 0, 720, 120);
    for (var i = 0; i < 8; i++) drawGlyph(c, L.seed * 31 + i, 14 + i * 88, 14, 88, i % 3 ? 'rgba(255,200,120,0.95)' : 'rgba(205,165,255,0.95)', 5);
    loreParts.tr.innerHTML = '';
    L.text.split(' ').forEach(function (w, j) { var s = document.createElement('span'); s.textContent = w + ' '; s.style.transitionDelay = (0.15 + j * 0.035).toFixed(2) + 's'; loreParts.tr.appendChild(s); });
    if (L.real) { loreParts.real.style.display = ''; loreParts.real.textContent = L.real; } else loreParts.real.style.display = 'none';
    lore.classList.remove('open'); void lore.offsetWidth; lore.classList.add('open'); lore.setAttribute('aria-hidden', 'false');
    document.body.classList.add('ruins-reading');
    tone(587.33, 0, 0.9, 0.08); tone(880, 0.12, 0.9, 0.05);
    var first = !prog.read[id];
    prog.read[id] = true; persist();
    HR.discover('ruins:glyf-' + id, { title: 'Glyf: ' + L.title, text: L.text + (L.real ? ' — ' + L.real : ''), kind: 'ruin', real: false, points: 40 });
    if (first) say(L.real ? 'Jag översätter glyferna. Texten är påhittad, men kartan den beskriver har en verklig förebild: läs rutan under.' : 'Jag översätter glyferna så gott det går. Murarna och deras språk är påhittade.', { key: L.real ? 'ruins-lore-real' : 'ruins-lore-first' });
    addMenu();
  }
  function hideLore() {
    if (!lore) return;
    lore.classList.remove('open'); lore.setAttribute('aria-hidden', 'true'); document.body.classList.remove('ruins-reading');
  }
  function addMenu() {
    if (menuAdded || !HR.menu || !HR.menu.add) return;
    var any = false; for (var k in prog.read) if (prog.read[k]) any = true;
    if (!any) return;
    menuAdded = true;
    try { HR.menu.add({ id: 'ruins-glyfer', label: 'Valvets glyfer', icon: '◈', help: 'Visar alla glyfer du har läst i Valvet, översatta till svenska.', onClick: openList }); } catch (e) { fail('menu', e); }
  }
  function openList() {
    HR.ui.modal({ title: 'Valvets glyfer (påhittat)', build: function (body) {
      css(); var el = HR.ui.el, wrap = el('div', { class: 'ruins-list' }), n = 0;
      Object.keys(LORE).forEach(function (id) {
        if (!prog.read[id]) return; n++; var L = LORE[id];
        wrap.appendChild(el('h4', { text: L.title + ' · ' + L.room })); wrap.appendChild(el('p', { text: L.text }));
        if (L.real) wrap.appendChild(el('p', { class: 'ruins-real', text: L.real }));
      });
      if (!n) wrap.appendChild(el('p', { class: 'dim', text: 'Du har inte läst några glyfer ännu.' }));
      wrap.appendChild(el('p', { class: 'ruins-note', text: 'Murarna och Valvet är påhittade för spelet.' }));
      body.appendChild(wrap);
    } });
  }

  // =====================================================================================
  //  PLATSOBJEKTET
  // =====================================================================================
  var tAcc = 0;
  function makePlace() {
    place = {
      id: PLACE, name: 'Valvet', attached: false, space: false, ambient: LOW ? 0.2 : 0.13, tags: ['ruin', 'hyper', 'valvet'], real: false,
      spawn: { pos: [0, 0, -0.4], yaw: 0 },
      spawns: { ramp: { pos: [0, 0, -0.4], yaw: 0 }, ton: { pos: [0, 0, -15.6], yaw: 0 }, grav: { pos: [0, 0, -26.4], yaw: 0 }, star: { pos: [0, 0, -39], yaw: 0 }, arch: { pos: [0, 0, -53.6], yaw: 0 } },
      gravity: 9.8, killY: -40, colliders: [], interact: [],
      build: function () { },
      onEnter: function () {
        try {
          base.copy(place.group.position); gravK = 0; anim = null; place.gravity = 9.8;
          place.group.quaternion.set(0, 0, 0, 1);
          buildAll(); rotFor(0, qA); applyFrame(qA); rebuildColliders();
          if (HR.fx && HR.fx.setFog) HR.fx.setFog(0x0a0712, 10, 52);
          var first = !prog.visits; prog.visits++; persist(); curRoom = '';
          startDrone();
          if (first) say('Det här är Valvet, en påhittad ruin efter ett påhittat folk, Murarna. Varje sal är ett pussel som öppnar nästa port. Glyftavlorna kan jag översätta: gå fram och läs.', { key: 'ruins-enter', tone: 'alien', priority: true });
          emit('ruins:enter', { first: first });
          try { if (HR.feel && HR.feel.title) HR.feel.title('VALVET', 'Påhittad ruin · Murarnas salar'); } catch (e) { }
        } catch (err) { fail('onEnter', err); }
      },
      onExit: function () {
        hideLore(); stopDrone();
        try { disposeAll(); } catch (err) { fail('onExit', err); }
        gravK = 0; anim = null; place.gravity = 9.8;
        if (place.group) { place.group.quaternion.set(0, 0, 0, 1); }
        emit('ruins:exit', {});
      },
      update: function (dt, t) {
        if (!world) return;
        updateGravAnim(dt);
        shaftU.uTime.value = t % 1000;
        var i;
        for (i = 0; i < mirrors.length; i++) { var m = mirrors[i], target = -m.a * Math.PI / 4; while (target - m.cur > Math.PI) target -= TAU; while (target - m.cur < -Math.PI) target += TAU; m.cur = U.damp(m.cur, target, 8, dt); m.head.rotation.y = m.cur; }
        for (i = 0; i < rings.length; i++) { var r = rings[i], tg = r.off * TAU / RING_STEPS; if (tg < r.cur - Math.PI) r.cur -= TAU; r.cur = U.damp(r.cur, tg, 6, dt); r.mesh.rotation.z = r.cur + (prog.solved.stjarna ? 0 : Math.sin(t * 0.7 + i) * 0.004); }
        for (var id in gates) { var G = gates[id]; if (G.open && G.t < 1) { G.t = Math.min(1, G.t + dt / 2.2); G.grp.position.y = -3.05 * G.t * G.t; G.grp.visible = G.t < 1; } }
        for (i = 0; i < sprites.length; i++) { var S = sprites[i]; if (S.gift) { S.s.visible = !prog.rewarded; } var k = S.base * (0.9 + 0.1 * Math.sin(t * 7.3 + S.ph) * Math.sin(t * 3.1 + S.ph * 2)); S.s.scale.set(k, k, 1); }
        if (heart) { heart.object.rotation.y += dt * 0.35; heart.object.rotation.x = Math.sin(t * 0.3) * 0.3; heart.object.position.y = HEART.y + Math.sin(t * 0.8) * 0.12; }
        // tonföljden spelas upp
        if (toneState.playing >= 0) {
          toneState.playT += dt;
          if (toneState.playT > 0.75) { toneState.playT = 0; toneState.playing++; if (toneState.playing >= SEQ.length) toneState.playing = -1; else sound(SEQ[toneState.playing]); }
        }
        toneState.flash = Math.max(0, toneState.flash - dt * 1.5);
        for (i = 0; i < stones.length; i++) { var st = stones[i]; toneState.lit[i] = Math.max(0, toneState.lit[i] - dt * 1.2); st.glow.material.opacity = 0.2 + toneState.lit[i] * 0.8; var s2 = 0.9 + toneState.lit[i] * 0.9; st.glow.scale.set(s2, s2, 1); }
        // vilken sal? (en gång per sal och besök)
        tAcc += dt;
        if (tAcc > 0.4) {
          tAcc = 0;
          if (!anim && gravK === 0) {
            var rm = roomAt(HR.walk.pos.z);
            if (rm && rm !== curRoom) { curRoom = rm; say(ROOM_HINT[rm], { key: 'ruins-room-' + rm, tone: rm === 'star' ? 'science' : 'info' }); }
          }
          if (gravK !== 0 && !anim) {   // säkerhet: har spelaren hamnat utanför salen, ställ tillbaka tyngden
            toDesign(HR.walk.pos, gravK, tmpV);
            if (tmpV.x < GBOX[0] - 1 || tmpV.x > GBOX[3] + 1 || tmpV.y < GBOX[1] - 1.5 || tmpV.y > GBOX[4] + 1 || tmpV.z < GBOX[2] - 1 || tmpV.z > GBOX[5] + 1) { setGravity(0, true); HR.walk.teleport(tmpV.set(0, 0, -26.4), 0); }
          }
        }
      }
    };
    HR.places.register(place);
  }

  // =====================================================================================
  //  MODUL
  // =====================================================================================
  HR.ruins = {
    entity: null, placeId: PLACE,
    enter: enter,
    state: function () { return { solved: Object.assign({}, prog.solved), read: Object.assign({}, prog.read), rewarded: prog.rewarded, gravity: gravK, animating: !!anim, beamOK: beamOK, rings: prog.rings.slice(), mirrors: prog.mirrors.slice(), toneInput: toneState.input.slice() }; },
    use: function (id) { var it = itemById[id]; if (!it) return false; if (it.enabled && !it.enabled()) return false; HR.bus.emit('interact', { place: place, item: it }); it.onUse(it); return true; },
    item: function (id) { return itemById[id] || null; },
    solve: function (id) { if (PUZ[id]) solve(id); },
    gravity: function (k, instant) { setGravity(k, instant); },
    showLore: showLore, hideLore: hideLore,
    reset: function () { prog = { solved: {}, read: {}, rewarded: false, done: false, visits: 0, mirrors: MIRROR_START.slice(), rings: RING_START.slice() }; persist(); }
  };
  HR.register({
    id: 'ruins',
    init: function () {
      if (!HR.places || !HR.fx) { fail('init', new Error('HR.places eller HR.fx saknas')); return; }
      makePlace();
      addEntity();
      addMenu();
      if (HR.actions) HR.actions.add({ id: 'ruins-enter', label: 'Gå in i Valvet', priority: 7,
        test: function () { return HR.state.mode === 'flight' && !!entity && entity.active && entity.dist < 90; }, run: enter });
      HR.bus.on('arrive', function (p) { if (p && p.entity === entity) { found(); say('Vi ligger still vid Valvet. Tryck på Gå in i Valvet.', { key: 'ruins-arrive' }); } });
      HR.bus.on('hyper', function (p) {
        if (!p || !p.on || hyperHinted || !entity || !entity.active || HR.state.discoveries[ENT]) return;
        hyperHinted = true;
        say('Hypersynen lyser upp något: en ring av stenblock där trådarna korsas. Jag markerar den, Valvet. Påhittat, som hela hyperrealmen.', { key: 'ruins-hyper', tone: 'alien' });
        try { if (!HR.state.target) HR.select(entity); } catch (e) { }
      });
      HR.bus.on('key', function (p) { if (p && p.code === 'Escape') hideLore(); });
      HR.bus.on('walk:fell', function (p) { if (p && p.place === place && gravK !== 0) setGravity(0, true); });
    },
    update: function (dt, t) {
      if (HR.state.mode === 'flight') updateExterior(dt, t);
    }
  });
})();
