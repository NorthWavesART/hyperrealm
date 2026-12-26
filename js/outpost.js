/* Hyperrealm — outpost.js  (modul-id 'outpost')
   DIN EGEN UTPOST: basbygge till fots på en planetyta (Månen, Mars och övriga fasta vilda ytor).

   Så når spelaren den
     • Landa på en fast vild yta ('surface:<kropp>' från landing.js), gå minst ~20 m från skeppet:
       en interact "Grunda utpost här" följer blicken (E / knappen på skärmen). En utpost per kropp, högst 3.
     • Vid utposten: interact "Bygg på utposten" på kärnan, eller tangenten B. Byggmenyn (HR.ui.modal) visar
       moduler, kostnad (riktiga HR.inv-råvaror) och kraft. Välj → en spökmodell snäpper till ett 4 m-rutnät
       framför dig (grön = går, röd = blockerat). Placera: klick/tryck på marken, Enter eller knappen PLACERA.
       Rotera: R eller knappen. Avbryt: Esc eller knappen. "Riv en modul" i menyn: sikta och bekräfta (75 % åter).
     • Pausmenyn (HR.menu, om den finns): "Utposter" – status och produktion för alla utposter var du än är.

   Simulering: solpaneler (× solfaktor för kroppen) och radioisotopbatteri ger kraft, modulerna drar kraft. Brist =
   allt går i takt med kvoten. Producenter lägger råvaror i HR.inv i realtid var du än är (överskott som inte får
   plats väntar i utpostens lager). Ikapp-räkning sedan förra besöket/sessionen, högst 6 h.

   Sparas: HR.save 'outpost' = { v:1, posts:{ <kropp>: { body, name, cx, cz, mods:[{t,gx,gz,r}], buf:{}, frac:{}, made } },
           last, said:{} }

   Händelser (sänds): 'outpost:found' {body, x, z}  'outpost:built' {module, body, gx, gz, r}
                      'outpost:removed' {module, body}  'outpost:yield' {body, item, n}
                      'outpost:telescope' {body}  + 'gift' {kind:'tuner-range', source:'outpost'} (radioteleskopet)
   Lyssnar: 'place:enter' / 'place:exit' / 'tap' / 'ready'.
   API: HR.outpost = { list(), get(body), status(body) -> {supply, demand, ratio, rates{}}, open(), found(), types }
*/
(function () {
  'use strict';
  var HR = window.HR; if (!HR) return;
  var THREE = HR.THREE, U = HR.util;
  var CELL = 4, GRID = 7, AWAY_MAX_H = 6, MAX_POSTS = 3, BUF_CAP = 400;
  function fail(w, e) { if (HR.fail) HR.fail('outpost:' + w, e); }
  function say(t, o) { try { if (HR.say) HR.say(t, o); } catch (e) {} }
  function toast(t, tone) { try { if (HR.ui && HR.ui.toast) HR.ui.toast(t, tone); } catch (e) {} }
  function emit(e, p) { try { HR.bus.emit(e, p); } catch (err) {} }
  function el(tag, a, c) { return HR.ui.el(tag, a, c); }
  function help(x, t) { try { if (HR.ui.help) HR.ui.help(x, t); } catch (e) {} return x; }
  function num(n, d) { return U.fmtNum(n, d == null ? 1 : d); }

  // ============================================================================================
  //  Data
  // ============================================================================================
  // Solfaktor: solinstrålning jämfört med vid jorden (verklig fysik: avståndets kvadrat, Titans dis).
  var SUN = { moon: 1, earth: 0.55, mars: 0.43, europa: 0.037, enceladus: 0.011, titan: 0.001 };
  var BODY_NAME = { moon: 'Månen', mars: 'Mars', earth: 'Jorden', europa: 'Europa', enceladus: 'Enceladus', titan: 'Titan' };
  var ICE = { moon: 0.4, mars: 0.6, europa: 1.2, enceladus: 1.2, titan: 0.5, earth: 0.3 };
  // kraft i kW (spelskala), produktion per minut vid full kraft
  var T = {
    core: { name: 'Utpostkärna', w: 1, d: 1, power: 0.5, cost: { 'iron-nickel': 6, 'silicon': 2 }, desc: 'Styrdator, batteri och radio. Hjärtat i utposten.', real: true, fixed: true },
    habitat: { name: 'Habitatkupol', w: 2, d: 2, power: -3, cost: { 'iron-nickel': 14, 'titanium': 3, 'water-ice': 4, 'carbon': 4 }, desc: 'Bostad med regolit som strålskydd. Besättningen höjer all produktion med 25 % och robotar börjar arbeta.', real: true },
    solar: { name: 'Solpaneler', w: 1, d: 1, power: 6, solar: true, cost: { 'silicon': 8, 'copper': 2, 'iron-nickel': 2 }, desc: 'Kiselceller. Ger 6 kW vid jordens avstånd från solen, mindre längre ut.', real: true },
    rtg: { name: 'Kärnkraftsbatteri (RTG)', w: 1, d: 1, power: 2.5, cost: { 'titanium': 4, 'rare-earths': 1, 'copper': 3, 'iron-nickel': 4 }, desc: 'Radioisotopbatteri: värme från plutonium-238 blir el. Jämn kraft dag som natt.', real: true },
    isborr: { name: 'Isborr (vattenutvinning)', w: 1, d: 1, power: -3, cost: { 'iron-nickel': 10, 'copper': 3, 'titanium': 2 }, desc: 'Borrar fram is ur marken och smälter den: ISRU, att använda det som finns på plats.', real: true },
    vaxthus: { name: 'Växthus', w: 1, d: 2, power: -2, cost: { 'silicon': 6, 'carbon': 4, 'water-ice': 6 }, desc: 'Odlar växter under LED-ljus. Ger kol (biomassa) och syre.', real: true },
    teleskop: { name: 'Radioteleskop', w: 2, d: 2, power: -1.5, cost: { 'iron-nickel': 12, 'copper': 6, 'silicon': 6, 'rare-earths': 1 }, desc: 'Lyssnar på himlen dygnet runt. Ger mottagaren längre räckvidd och ibland en datakärna.', real: true },
    platta: { name: 'Landningsplatta', w: 2, d: 2, power: 0, cost: { 'iron-nickel': 6, 'silicon': 4 }, desc: 'Sintrad regolit: ingen sten som blästras iväg när skepp landar. Med ljus i kanten.', real: true },
    hangar: { name: 'Drönarhangar', w: 2, d: 1, power: -2.5, cost: { 'iron-nickel': 12, 'copper': 4, 'silicon': 4, 'titanium': 2 }, desc: 'Gruvdrönare som samlar järn-nickel och kisel ur regoliten.', real: true },
    mast: { name: 'Kommunikationsmast', w: 1, d: 1, power: -0.5, cost: { 'iron-nickel': 6, 'copper': 4 }, desc: 'Länk till skeppet var du än är. Bättre styrning ger +15 % produktion.', real: true },
    skylt: { name: 'Hologramskylt', w: 1, d: 1, power: -0.2, cost: { 'silicon': 2, 'copper': 1, 'credits': 20 }, desc: 'Utpostens namn i ljus. Mest för syns skull.', real: false }
  };
  var ORDER = ['solar', 'rtg', 'habitat', 'isborr', 'vaxthus', 'hangar', 'teleskop', 'mast', 'platta', 'skylt'];
  function prodOf(t, body) {
    var o = null;
    if (t === 'isborr') { o = { 'water-ice': ICE[body] != null ? ICE[body] : 0.5 }; if (body === 'moon') o['helium-3'] = 0.015; }
    else if (t === 'vaxthus') o = { 'carbon': 0.25 };
    else if (t === 'hangar') { o = { 'iron-nickel': 0.4, 'silicon': 0.25 }; if (body === 'moon') o['titanium'] = 0.04; if (body === 'mars') o['copper'] = 0.04; }
    else if (t === 'teleskop') o = { 'data-core': 0.02 };
    return o;
  }
  function sunOf(body) { return SUN[body] != null ? SUN[body] : 0.7; }

  // ============================================================================================
  //  Sparning och simulering
  // ============================================================================================
  var S = HR.save.get('outpost', null);
  if (!S || S.v !== 1 || typeof S.posts !== 'object') S = { v: 1, posts: {}, last: Date.now(), said: {} };
  if (!S.said) S.said = {};
  var dirty = false, saveT = 0;
  var frozen = false;
  function clean(k, v) { return k && k.charAt(0) === '_' ? undefined : v; }
  function save() {
    if (frozen) return; S.last = Date.now(); dirty = false;
    try { HR.save.set('outpost', JSON.parse(JSON.stringify(S, clean))); } catch (e) { fail('save', e); }
  }

  function status(post) {
    var supply = 0, demand = 0, hab = false, mast = false, i, m, tp, sun = sunOf(post.body);
    for (i = 0; i < post.mods.length; i++) {
      m = post.mods[i]; tp = T[m.t]; if (!tp) continue;
      if (tp.power > 0) supply += tp.solar ? tp.power * sun : tp.power; else demand -= tp.power;
      if (m.t === 'habitat') hab = true; if (m.t === 'mast') mast = true;
    }
    var ratio = demand > 0 ? Math.min(1, supply / demand) : 1, bonus = 1 + (hab ? 0.25 : 0) + (mast ? 0.15 : 0), rates = {};
    for (i = 0; i < post.mods.length; i++) {
      var p = prodOf(post.mods[i].t, post.body); if (!p) continue;
      for (var k in p) rates[k] = (rates[k] || 0) + p[k] * ratio * bonus;
    }
    return { supply: supply, demand: demand, ratio: ratio, bonus: bonus, rates: rates, hab: hab };
  }
  function produce(post, minutes, report) {
    var st = status(post), k, got = report || null;
    if (!post.frac) post.frac = {}; if (!post.buf) post.buf = {};
    for (k in st.rates) {
      post.frac[k] = (post.frac[k] || 0) + st.rates[k] * minutes;
      var whole = Math.floor(post.frac[k]);
      if (whole > 0) { post.frac[k] -= whole; post.buf[k] = Math.min(BUF_CAP, (post.buf[k] || 0) + whole); if (got) got[k] = (got[k] || 0) + whole; }
    }
    // töm lagret till lastrummet så långt det går
    if (HR.inv && HR.inv.add) for (k in post.buf) {
      var n = post.buf[k]; if (!(n > 0)) continue;
      var over = 0; try { over = HR.inv.add(k, n, { silent: true }) || 0; } catch (e) { over = n; }
      var moved = n - over; post.buf[k] = over; if (!over) delete post.buf[k];
      if (moved > 0) { dirty = true; emit('outpost:yield', { body: post.body, item: k, n: moved }); }
    }
  }
  var pendingToast = null;
  function catchUp() {
    var gone = (Date.now() - (S.last || Date.now())) / 60000; gone = Math.min(AWAY_MAX_H * 60, Math.max(0, gone));
    if (gone < 0.5) return;
    var rep = {}, any = false, b, k;
    for (b in S.posts) produce(S.posts[b], gone, rep);
    var parts = [];
    for (k in rep) { any = true; parts.push(num(rep[k], 0) + ' ' + unitOf(k) + ' ' + resName(k).toLowerCase()); }
    var waiting = false; for (b in S.posts) for (k in (S.posts[b].buf || {})) if (S.posts[b].buf[k] > 0) waiting = true;
    if (any) pendingToast = function () { toast('Medan du var borta producerade utposterna ' + parts.slice(0, 4).join(', ') + (waiting ? '. En del väntar på plats i lastrummet.' : '.'), 'ok'); };
    if (any && HR.state.started) setTimeout(function () { if (pendingToast) { pendingToast(); pendingToast = null; } }, 2500);
    save();
  }
  function resName(id) { try { return (HR.inv && HR.inv.name && HR.inv.name(id)) || id; } catch (e) { return id; } }
  function unitOf(id) {
    try { var r = HR.inv.resources(); for (var i = 0; i < r.length; i++) if (r[i].id === id) return r[i].unit || ''; } catch (e) {}
    return '';
  }

  // ============================================================================================
  //  Geometri (procedurell, delad mall per modultyp; slås ihop per material för hela utposten)
  // ============================================================================================
  var mats = null, ghostMat = null, tplCache = {};
  var _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _up = new THREE.Vector3(0, 1, 0);
  function solarTex() {
    var c = document.createElement('canvas'); c.width = c.height = 128; var x = c.getContext('2d'), i, j;
    x.fillStyle = '#0a1430'; x.fillRect(0, 0, 128, 128);
    for (i = 0; i < 4; i++) for (j = 0; j < 4; j++) {
      var g = x.createLinearGradient(i * 32, j * 32, i * 32 + 32, j * 32 + 32); g.addColorStop(0, '#1b3a7a'); g.addColorStop(0.5, '#10265a'); g.addColorStop(1, '#183470');
      x.fillStyle = g; x.fillRect(i * 32 + 2, j * 32 + 2, 28, 28);
      x.strokeStyle = 'rgba(190,210,240,0.35)'; x.lineWidth = 1; x.beginPath(); for (var k = 1; k < 4; k++) { x.moveTo(i * 32 + 2 + k * 7, j * 32 + 2); x.lineTo(i * 32 + 2 + k * 7, j * 32 + 30); } x.stroke();
    }
    var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.5, 0.5); return t;
  }
  function getMats(pl) {
    var fx = HR.fx && HR.fx.mat;
    function std(col, met, rough) { return new THREE.MeshStandardMaterial({ color: col, metalness: met, roughness: rough, envMap: HR.fx && HR.fx.envMap || null }); }
    if (!mats) {
      mats = {
        hull: fx && fx.hull ? fx.hull({ tint: 0xdfe3e6 }) : std(0xdfe3e6, 0.3, 0.6),
        dark: fx && fx.metal ? fx.metal({ tint: 0x3a3f46 }) : std(0x3a3f46, 0.6, 0.5),
        steel: fx && fx.metal ? fx.metal({ tint: 0xb8c0c8, brushed: true }) : std(0xb8c0c8, 0.8, 0.35),
        pad: fx && fx.concrete ? fx.concrete({ tint: 0x9a968e }) : std(0x8a867e, 0, 0.9),
        glow: new THREE.MeshBasicMaterial({ vertexColors: true, color: 0xffffff }),
        glass: fx && fx.glass ? fx.glass({ tint: 0xbfe6ff, opacity: 0.2 }) : new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.2, depthWrite: false }),
        white: std(0xe8ebee, 0.15, 0.55),
        solar: new THREE.MeshStandardMaterial({ map: solarTex(), color: 0xffffff, metalness: 0.55, roughness: 0.22, envMap: HR.fx && HR.fx.envMap || null, emissive: 0x050a18 })
      };
      mats.glow.color.setScalar(1.7);
      mats.dish = mats.hull.clone(); mats.dish.side = THREE.DoubleSide;
    }
    // vallen tar platsens markmaterial (regolit på Månen, sand på Mars …)
    var lk = pl && pl._look, key = lk ? (lk.mat || 'regolith') + ':' + lk.tint : 'x';
    if (mats._bermKey !== key) {
      mats._bermKey = key;
      try { mats.berm = (lk && fx && fx[lk.mat]) ? fx[lk.mat]({ tint: lk.tint }) : (fx && fx.regolith ? fx.regolith({ tint: 0x96928b }) : std(0x96928b, 0, 1)); } catch (e) { mats.berm = std(0x96928b, 0, 1); }
    }
    return mats;
  }
  function getGhostMat() {
    if (ghostMat) return ghostMat;
    ghostMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uC: { value: new THREE.Color(0x5cff9a) }, uT: { value: 0 } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'uniform vec3 uC; uniform float uT; varying vec3 vN; varying vec3 vV; varying vec3 vW; void main(){ float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); float s = 0.55 + 0.45 * step(0.5, fract(vW.y * 6.0 - uT * 1.5)); float a = (0.16 + pow(f, 2.0) * 0.7) * s; gl_FragColor = vec4(uC * 1.4 * a, a); }'
    });
    return ghostMat;
  }
  // delar: [mat, geometry, pos, rot, scale, color]
  function box(w, h, d) { return HR.fx && HR.fx.geo && HR.fx.geo.box ? HR.fx.geo.box(w, h, d) : new THREE.BoxGeometry(w, h, d); }
  function partMatrix(p, out) {
    _e.set(p.rot ? p.rot[0] : 0, p.rot ? p.rot[1] : 0, p.rot ? p.rot[2] : 0); _q.setFromEuler(_e);
    _v.set(p.pos[0], p.pos[1], p.pos[2]);
    if (p.scl) _s.set(p.scl[0], p.scl[1], p.scl[2]); else _s.set(1, 1, 1);
    return out.compose(_v, _q, _s);
  }
  function beamPart(list, mat, a, b, t, color) {    // fyrkantig balk från a till b
    var dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.01;
    _v.set(dx / L, dy / L, dz / L); _q.setFromUnitVectors(_up, _v); _e.setFromQuaternion(_q);
    list.push({ mat: mat, geo: box(t, L, t), pos: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], rot: [_e.x, _e.y, _e.z], color: color });
  }
  function P(list, mat, geo, pos, rot, scl, color) { list.push({ mat: mat, geo: geo, pos: pos, rot: rot, scl: scl, color: color }); }
  var WARM = 0xffd2a0, CYAN = 0x6fe8ff, AMBER = 0xffb347, RED = 0xff3b30, GREEN = 0x5cff8a;

  // Mall per typ: { parts:[...] statiska, dyn:[...] delar som också är rörliga (bara spöket använder dem som statiska),
  //                 cols:[[minx,miny,minz,maxx,maxy,maxz]] lokala, door:[x,z] lokal punkt framför dörren }
  function template(t) {
    if (tplCache[t]) return tplCache[t];
    var tp = T[t], W = tp.w * CELL, D = tp.d * CELL, L = [], dyn = [], cols = [], i, a;
    // grundplatta av sintrad regolit (täcker sluttningar)
    if (t !== 'platta') { P(L, 'pad', box(W - 0.35, 1.6, D - 0.35), [0, -0.68, 0]); cols.push([-W / 2 + 0.2, -1.5, -D / 2 + 0.2, W / 2 - 0.2, 0.12, D / 2 - 0.2]); }
    var door = [0, -D / 2 - 0.9];
    if (t === 'core') {
      P(L, 'hull', box(0.9, 1.25, 0.6), [0, 0.74, 0.1]);
      P(L, 'dark', box(1.0, 0.12, 0.7), [0, 1.42, 0.1]);
      P(L, 'steel', new THREE.CylinderGeometry(0.035, 0.035, 2.2, 6), [1.25, 1.22, 1.2]);
      P(L, 'glow', new THREE.SphereGeometry(0.08, 8, 6), [1.25, 2.35, 1.2], null, null, CYAN);
      P(L, 'dark', box(0.7, 0.5, 0.5), [-1.1, 0.37, 1.1]); P(L, 'glow', box(0.5, 0.05, 0.02), [-1.1, 0.52, 0.84], null, null, GREEN);
      [[-1.55, -1.55], [1.55, -1.55], [-1.55, 1.55], [1.55, 1.55]].forEach(function (c) {
        P(L, 'dark', box(0.12, 0.55, 0.12), [c[0], 0.39, c[1]]); P(L, 'glow', box(0.16, 0.09, 0.16), [c[0], 0.71, c[1]], null, null, WARM);
      });
      dyn.push({ mat: 'dark', geo: box(0.72, 0.5, 0.04), pos: [0, 1.6, -0.16], rot: [-0.35, 0, 0] });
      cols.push([-0.5, 0, -0.25, 0.5, 1.5, 0.45]); door = [0, -1.3];
    } else if (t === 'habitat') {
      P(L, 'berm', new THREE.CylinderGeometry(3.75, 4.15, 0.7, 30, 1, true), [0, 0.42, 0]);
      P(L, 'berm', new THREE.SphereGeometry(3.6, 30, 12, 0, Math.PI * 2, 0, Math.PI / 2), [0, 0.1, 0], null, [1, 0.8, 1]);
      P(L, 'white', new THREE.CylinderGeometry(3.45, 3.45, 0.5, 30, 1, true), [0, 1.3, 0]);
      for (i = 0; i < 10; i++) { a = i / 10 * Math.PI * 2 + 0.31; if (Math.abs(Math.sin(a)) < 0.25 && Math.cos(a) < 0) continue; P(L, 'glow', box(0.85, 0.26, 0.12), [Math.sin(a) * 3.47, 1.3, Math.cos(a) * 3.47], [0, a, 0], null, WARM); }
      var tun = new THREE.CylinderGeometry(0.95, 0.95, 2.4, 16); tun.rotateX(Math.PI / 2);
      P(L, 'white', tun, [0, 1.0, -3.7]);
      var rim = new THREE.TorusGeometry(0.98, 0.07, 6, 18); P(L, 'dark', rim, [0, 1.0, -4.85]);
      P(L, 'dark', box(1.15, 1.7, 0.1), [0, 0.95, -4.92]); P(L, 'glow', box(1.2, 0.07, 0.06), [0, 1.9, -4.95], null, null, CYAN);
      P(L, 'glow', box(0.06, 0.06, 0.04), [0.72, 1.2, -4.95], null, null, GREEN);
      P(L, 'steel', new THREE.CylinderGeometry(0.25, 0.32, 0.35, 12), [0, 2.95, 0]);
      P(L, 'steel', new THREE.CylinderGeometry(0.03, 0.03, 1.5, 6), [0.8, 3.3, 0.5]); P(L, 'glow', new THREE.SphereGeometry(0.07, 8, 6), [0.8, 4.05, 0.5], null, null, RED);
      P(L, 'dark', box(1.3, 1.0, 0.9), [3.1, 0.62, 2.7]); P(L, 'glow', box(0.5, 0.06, 0.02), [3.1, 0.9, 2.24], null, null, GREEN);
      cols.push([-3.0, -0.5, -3.0, 3.0, 2.8, 3.0], [-1.0, -0.5, -4.95, 1.0, 1.95, -2.6]); door = [0, -5.9];
    } else if (t === 'solar') {
      [-0.9, 0.9].forEach(function (x) {
        P(L, 'steel', new THREE.CylinderGeometry(0.07, 0.09, 1.3, 8), [x, 0.75, 0]);
        P(L, 'solar', box(1.7, 0.06, 2.6), [x, 1.45, 0], [-0.45, 0, 0]);
        P(L, 'dark', box(1.76, 0.04, 2.66), [x, 1.41, 0.02], [-0.45, 0, 0]);
      });
      P(L, 'dark', box(0.5, 0.6, 0.35), [0, 0.42, 1.45]); P(L, 'glow', box(0.08, 0.08, 0.02), [0.12, 0.55, 1.27], null, null, GREEN);
      cols.push([-1.05, 0, -0.15, -0.75, 1.4, 0.15], [0.75, 0, -0.15, 1.05, 1.4, 0.15]); door = [0, -2.3];
    } else if (t === 'rtg') {
      P(L, 'dark', new THREE.CylinderGeometry(0.3, 0.3, 1.1, 14), [0, 0.75, 0]);
      for (i = 0; i < 8; i++) { a = i / 8 * Math.PI * 2; P(L, 'steel', box(0.035, 0.95, 0.4), [Math.sin(a) * 0.48, 0.78, Math.cos(a) * 0.48], [0, a, 0]); }
      P(L, 'steel', new THREE.CylinderGeometry(0.36, 0.36, 0.08, 14), [0, 1.34, 0]);
      P(L, 'dark', new THREE.CylinderGeometry(0.5, 0.55, 0.12, 14), [0, 0.18, 0]);
      var hr = new THREE.TorusGeometry(0.42, 0.03, 4, 24); hr.rotateX(Math.PI / 2); P(L, 'glow', hr, [0, 0.27, 0], null, null, 0xff6a2a);
      [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]].forEach(function (c, k, arr) {
        P(L, 'dark', box(0.08, 1.0, 0.08), [c[0], 0.6, c[1]]); P(L, 'glow', box(0.12, 0.06, 0.12), [c[0], 1.12, c[1]], null, null, AMBER);
        var n = arr[(k + 1) % 4]; beamPart(L, 'steel', [c[0], 0.9, c[1]], [n[0], 0.9, n[1]], 0.04); beamPart(L, 'steel', [c[0], 0.5, c[1]], [n[0], 0.5, n[1]], 0.04);
      });
      beamPart(L, 'dark', [0.3, 0.2, 0], [1.8, 0.15, 0.4], 0.06);
      cols.push([-1.55, 0, -1.55, 1.55, 1.0, -1.45], [-1.55, 0, 1.45, 1.55, 1.0, 1.55], [-1.55, 0, -1.55, -1.45, 1.0, 1.55], [1.45, 0, -1.55, 1.55, 1.0, 1.55]); door = [0, -2.3];
    } else if (t === 'isborr') {
      var apex = [0, 3.6, 0];
      for (i = 0; i < 3; i++) { a = i / 3 * Math.PI * 2 + 0.5; beamPart(L, 'steel', [Math.sin(a) * 1.3, 0.1, Math.cos(a) * 1.3], apex, 0.11); }
      P(L, 'steel', new THREE.CylinderGeometry(0.08, 0.08, 3.7, 8), [0, 1.65, 0]);
      P(L, 'dark', box(0.55, 0.45, 0.55), [0, 3.55, 0]); P(L, 'glow', box(0.3, 0.05, 0.02), [0, 3.62, -0.29], null, null, AMBER);
      P(L, 'dark', new THREE.CylinderGeometry(0.4, 0.45, 0.3, 12), [0, 0.27, 0]);
      var tank = new THREE.CylinderGeometry(0.55, 0.55, 1.6, 14); tank.rotateZ(Math.PI / 2);
      P(L, 'hull', tank, [0.3, 0.72, 1.25]);
      var band = new THREE.CylinderGeometry(0.565, 0.565, 0.12, 14, 1, true); band.rotateZ(Math.PI / 2);
      P(L, 'glow', band, [0.3, 0.72, 1.25], null, null, CYAN); P(L, 'glow', band, [-0.25, 0.72, 1.25], null, null, CYAN);
      beamPart(L, 'dark', [0, 0.3, 0.2], [0.3, 0.55, 0.9], 0.08);
      cols.push([-1.25, 0, -1.25, 1.25, 3.6, 1.25], [-0.55, 0, 0.65, 1.15, 1.3, 1.85]); door = [0, -2.3];
      dyn.push({ steam: [0, 0.4, 0] });
    } else if (t === 'vaxthus') {
      P(L, 'hull', box(3.4, 0.5, 7.4), [0, 0.37, 0]);
      var vault = new THREE.CylinderGeometry(1.7, 1.7, 7.3, 20, 1, true, Math.PI / 2, Math.PI); vault.rotateX(Math.PI / 2);
      P(L, 'glass', vault, [0, 0.62, 0]);
      [1, -1].forEach(function (s) { var cap = new THREE.CircleGeometry(1.7, 16, 0, Math.PI); P(L, 'glass', cap, [0, 0.62, s * 3.65], [0, s > 0 ? 0 : Math.PI, 0]); });
      for (i = 0; i < 5; i++) { var rib = new THREE.TorusGeometry(1.72, 0.045, 4, 14, Math.PI); P(L, 'steel', rib, [0, 0.62, -3.6 + i * 1.8]); }
      P(L, 'steel', box(0.06, 0.06, 7.3), [0, 2.33, 0]);
      [-0.7, 0.7].forEach(function (x) {
        P(L, 'dark', box(0.8, 0.32, 6.4), [x, 0.78, 0.2]);
        P(L, 'glow', box(0.66, 0.16, 6.2), [x, 1.0, 0.2], null, null, 0x2f9a3e);
        for (var k = 0; k < 6; k++) P(L, 'glow', new THREE.SphereGeometry(0.22, 6, 4), [x, 1.12, -2.4 + k * 1.0], null, [1, 0.8, 1], 0x3fb04c);
        P(L, 'glow', box(0.06, 0.04, 6.0), [x, 1.95, 0.2], null, null, 0xff5ce0);
      });
      P(L, 'dark', box(1.0, 1.6, 0.1), [0, 1.2, -3.72]); P(L, 'glow', box(1.05, 0.06, 0.05), [0, 2.05, -3.75], null, null, CYAN);
      cols.push([-1.75, 0, -3.75, 1.75, 2.4, 3.75]); door = [0, -4.6];
    } else if (t === 'teleskop') {
      P(L, 'hull', new THREE.CylinderGeometry(1.0, 1.2, 0.7, 18), [0, 0.47, 0]);
      P(L, 'dark', box(0.8, 2.6, 0.8), [0, 2.0, 0]);
      P(L, 'steel', box(1.6, 0.25, 0.5), [0, 3.25, 0]);
      P(L, 'hull', box(1.7, 1.25, 1.3), [2.5, 0.75, 2.5]); P(L, 'glow', box(0.9, 0.3, 0.04), [2.5, 0.95, 1.83], null, null, WARM);
      beamPart(L, 'dark', [0.4, 0.3, 0.4], [1.8, 0.25, 2.0], 0.07);
      dyn.push({ dish: true });
      cols.push([-1.1, 0, -1.1, 1.1, 3.3, 1.1], [1.6, 0, 1.8, 3.4, 1.4, 3.2]); door = [0, -4.6];
    } else if (t === 'platta') {
      P(L, 'pad', new THREE.CylinderGeometry(3.85, 3.95, 1.6, 8), [0, -0.55, 0], [0, Math.PI / 8, 0]);
      var rg = new THREE.TorusGeometry(1.9, 0.07, 4, 40); rg.rotateX(Math.PI / 2); P(L, 'glow', rg, [0, 0.27, 0], null, null, 0xc8c8b8);
      P(L, 'glow', box(0.25, 0.02, 2.2), [-0.55, 0.26, 0], null, null, 0xc8c8b8); P(L, 'glow', box(0.25, 0.02, 2.2), [0.55, 0.26, 0], null, null, 0xc8c8b8); P(L, 'glow', box(0.9, 0.02, 0.25), [0, 0.26, 0], null, null, 0xc8c8b8);
      for (i = 0; i < 16; i++) { a = i / 16 * Math.PI * 2; P(L, 'glow', box(0.18, 0.08, 0.18), [Math.sin(a) * 3.45, 0.28, Math.cos(a) * 3.45], null, null, i % 2 ? AMBER : 0x8fe3ff); }
      cols.push([-3.6, -1.5, -3.6, 3.6, 0.25, 3.6]); door = [0, -4.5];
    } else if (t === 'hangar') {
      var sh = new THREE.CylinderGeometry(1.8, 1.8, 7.3, 18, 1, true, 0, Math.PI); sh.rotateZ(Math.PI / 2); sh.scale(1, 1.15, 1);
      P(L, 'hull', sh, [0, 0.2, 0]);
      [1, -1].forEach(function (s) { var cap = new THREE.CircleGeometry(1.8, 16, -Math.PI / 2, Math.PI); cap.scale(1, 1.15, 1); P(L, 'hull', cap, [s * 3.65, 0.2, 0], [0, s * Math.PI / 2, Math.PI / 2]); });
      P(L, 'dark', box(3.2, 1.7, 0.12), [0, 1.0, -1.62]);
      for (i = 0; i < 6; i++) P(L, 'steel', box(3.1, 0.03, 0.03), [0, 0.35 + i * 0.27, -1.69]);
      P(L, 'glow', box(3.3, 0.07, 0.06), [0, 1.92, -1.7], null, null, CYAN);
      P(L, 'glow', box(0.1, 0.1, 0.05), [-1.85, 1.6, -1.6], null, null, AMBER); P(L, 'glow', box(0.1, 0.1, 0.05), [1.85, 1.6, -1.6], null, null, AMBER);
      P(L, 'steel', new THREE.CylinderGeometry(0.03, 0.03, 1.2, 6), [2.6, 2.6, 0.5]);
      dyn.push({ drone: true });
      cols.push([-3.7, 0, -1.7, 3.7, 2.2, 1.7]); door = [0, -2.7];
    } else if (t === 'mast') {
      var legs = [], H = 9.5, k;
      for (i = 0; i < 3; i++) { a = i / 3 * Math.PI * 2; legs.push([Math.sin(a), Math.cos(a)]); }
      for (i = 0; i < 3; i++) beamPart(L, 'steel', [legs[i][0] * 0.65, 0.1, legs[i][1] * 0.65], [legs[i][0] * 0.16, H, legs[i][1] * 0.16], 0.07);
      for (k = 0; k < 6; k++) {
        var y0 = 0.6 + k * 1.45, y1 = y0 + 1.45, r0 = 0.65 - (y0 / H) * 0.49, r1 = 0.65 - (y1 / H) * 0.49;
        for (i = 0; i < 3; i++) { var j2 = (i + 1) % 3; beamPart(L, 'steel', [legs[i][0] * r0, y0, legs[i][1] * r0], [legs[j2][0] * r1, y1, legs[j2][1] * r1], 0.035); beamPart(L, 'steel', [legs[i][0] * r0, y0, legs[i][1] * r0], [legs[j2][0] * r0, y0, legs[j2][1] * r0], 0.035); }
      }
      var sd = new THREE.SphereGeometry(0.75, 16, 5, 0, Math.PI * 2, 0, 0.7); sd.rotateX(-Math.PI / 2);
      P(L, 'hull', sd, [0, 6.6, -0.7]); P(L, 'steel', new THREE.CylinderGeometry(0.025, 0.025, 2.0, 5), [0, H + 1.0, 0]);
      P(L, 'glow', new THREE.SphereGeometry(0.1, 8, 6), [0, H + 2.0, 0], null, null, RED);
      P(L, 'dark', box(0.8, 1.1, 0.6), [1.2, 0.67, 1.0]); P(L, 'glow', box(0.06, 0.06, 0.02), [1.0, 0.95, 0.69], null, null, GREEN); P(L, 'glow', box(0.06, 0.06, 0.02), [1.15, 0.95, 0.69], null, null, AMBER);
      dyn.push({ beacon: [0, H + 2.0, 0] });
      cols.push([-0.7, 0, -0.7, 0.7, 9, 0.7], [0.8, 0, 0.7, 1.6, 1.2, 1.3]); door = [0, -2.3];
    } else if (t === 'skylt') {
      P(L, 'dark', new THREE.CylinderGeometry(0.65, 0.75, 0.4, 18), [0, 0.32, 0]);
      var sr = new THREE.TorusGeometry(0.55, 0.03, 4, 30); sr.rotateX(Math.PI / 2); P(L, 'glow', sr, [0, 0.53, 0], null, null, CYAN);
      dyn.push({ holo: true, ghostGeo: box(3.2, 0.9, 0.05), pos: [0, 2.0, 0] });
      cols.push([-0.7, 0, -0.7, 0.7, 0.5, 0.7]); door = [0, -1.6];
    }
    var tpl = { parts: L, dyn: dyn, cols: cols, door: door, ghost: null };
    // spökgeometri: allt i en
    var gl = [];
    for (i = 0; i < L.length; i++) gl.push({ geometry: L[i].geo, matrix: partMatrix(L[i], new THREE.Matrix4()) });
    for (i = 0; i < dyn.length; i++) {
      if (dyn[i].geo) gl.push({ geometry: dyn[i].geo, matrix: partMatrix(dyn[i], new THREE.Matrix4()) });
      if (dyn[i].ghostGeo) gl.push({ geometry: dyn[i].ghostGeo, position: dyn[i].pos });
      if (dyn[i].dish) { var dg = dishGeo(); gl.push({ geometry: dg, position: [0, 3.4, 0], rotation: [-0.55, 0, 0] }); }
    }
    tpl.ghost = mergeList(gl);
    tplCache[t] = tpl; return tpl;
  }
  var _dishGeo = null;
  function dishGeo() {
    if (_dishGeo) return _dishGeo;
    var d = new THREE.SphereGeometry(3.3, 26, 6, 0, Math.PI * 2, 0, 0.6); d.rotateX(Math.PI); d.translate(0, 3.3, 0);
    var list = [{ geometry: d }], f = [0, 1.9, 0], r = 3.3 * Math.sin(0.6), h = 3.3 * (1 - Math.cos(0.6)), tmp = [];
    for (var i = 0; i < 3; i++) { var a = i / 3 * Math.PI * 2; beamPart(tmp, 'x', [Math.sin(a) * r * 0.95, h, Math.cos(a) * r * 0.95], f, 0.05); }
    for (i = 0; i < tmp.length; i++) list.push({ geometry: tmp[i].geo, matrix: partMatrix(tmp[i], new THREE.Matrix4()) });
    list.push({ geometry: new THREE.CylinderGeometry(0.16, 0.22, 0.4, 10), position: [0, 2.0, 0] });
    list.push({ geometry: new THREE.CylinderGeometry(0.3, 0.3, 0.3, 10), position: [0, 0.05, 0] });
    _dishGeo = mergeList(list); return _dishGeo;
  }
  function mergeList(list) {
    if (HR.fx && HR.fx.geo && HR.fx.geo.merge) return HR.fx.geo.merge(list);
    return new THREE.BoxGeometry(1, 1, 1);
  }

  // ============================================================================================
  //  Scen för aktuell plats
  // ============================================================================================
  var V = null;      // { pl, post, root, meshes:[], dyn:[], cols:[], items:[], lights:[], robots:[], walkers:[] }
  var found = null;  // interact-posten "Grunda utpost här"
  var buildIt = null;
  function curPlace() { var W = HR.walk; return W && W.active && W.place ? W.place : null; }
  function bodyOfPlace(pl) {
    if (!pl || !pl.id || pl.id.indexOf('surface:') !== 0) return null;
    if (pl._look && pl._look.gas) return null;
    return pl.id.slice(8);
  }
  function H(pl, x, z) {
    try { if (pl._T && pl._T.H) return pl._T.H(x, z); var g = pl.groundAt ? pl.groundAt(x, z, 50) : 0; return g == null ? 0 : g; } catch (e) { return 0; }
  }
  function modRect(post, m) {      // världsrektangel (platsens koordinater) för en modul
    var tp = T[m.t], w = (m.r & 1) ? tp.d : tp.w, d = (m.r & 1) ? tp.w : tp.d;
    var x0 = post.cx + (m.gx - 0.5) * CELL, z0 = post.cz + (m.gz - 0.5) * CELL;
    return { x0: x0, z0: z0, x1: x0 + w * CELL, z1: z0 + d * CELL, cx: x0 + w * CELL / 2, cz: z0 + d * CELL / 2, w: w, d: d };
  }
  function modBaseY(pl, r) {
    var a = H(pl, r.cx, r.cz), mx = a, mn = a, ins = 0.6, pts = [[r.x0 + ins, r.z0 + ins], [r.x1 - ins, r.z0 + ins], [r.x0 + ins, r.z1 - ins], [r.x1 - ins, r.z1 - ins]];
    for (var i = 0; i < 4; i++) { var h = H(pl, pts[i][0], pts[i][1]); if (h > mx) mx = h; if (h < mn) mn = h; }
    return { y: mx, slope: mx - mn };
  }
  function rotXZ(x, z, r, out) {   // samma som en rotation runt Y med r * 90°
    var c = [1, 0, -1, 0][r & 3], s = [0, 1, 0, -1][r & 3];
    out[0] = x * c + z * s; out[1] = -x * s + z * c; return out;
  }
  var _rx = [0, 0];
  function modMatrix(m, rect, y, out) {
    _e.set(0, (m.r & 3) * Math.PI / 2, 0); _q.setFromEuler(_e); _v.set(rect.cx, y, rect.cz); _s.set(1, 1, 1);
    return out.compose(_v, _q, _s);
  }

  function clearView() {
    if (!V) return;
    var pl = V.pl, i;
    for (i = 0; i < V.meshes.length; i++) { V.meshes[i].geometry.dispose(); if (V.meshes[i].parent) V.meshes[i].parent.remove(V.meshes[i]); }
    V.meshes.length = 0;
    clearDyn();
    for (i = 0; i < V.cols.length; i++) { var k = pl.colliders.indexOf(V.cols[i]); if (k >= 0) pl.colliders.splice(k, 1); }
    V.cols.length = 0;
  }
  function clearDyn() {
    if (!V) return;
    for (var i = 0; i < V.dyn.length; i++) {
      var d = V.dyn[i];
      try { if (d.fx && d.fx.dispose) d.fx.dispose(); } catch (e) {}
      if (d.obj && d.obj.parent) d.obj.parent.remove(d.obj);
      if (d.ownMat && d.obj && d.obj.material) d.obj.material.dispose();
      if (d.ownGeo && d.obj && d.obj.geometry) d.obj.geometry.dispose();
    }
    V.dyn.length = 0;
    for (i = 0; i < V.robots.length; i++) { try { if (V.walkers[i] && V.walkers[i].dispose) V.walkers[i].dispose(); V.robots[i].dispose(); } catch (e) {} }
    V.robots.length = 0; V.walkers.length = 0;
    for (i = 0; i < V.lights.length; i++) if (V.lights[i].parent) V.lights[i].parent.remove(V.lights[i]);
    V.lights.length = 0;
  }
  function rebuild() {
    if (!V || !V.post) return;
    clearView();
    var pl = V.pl, post = V.post, M = getMats(pl), buckets = {}, i, j, m, tpl, rect, by;
    var colorBuckets = { glow: true };
    for (i = 0; i < post.mods.length; i++) {
      m = post.mods[i]; if (!T[m.t]) continue; tpl = template(m.t); rect = modRect(post, m); by = modBaseY(pl, rect).y; m._y = by; m._rect = rect;
      modMatrix(m, rect, by, _m2);
      for (j = 0; j < tpl.parts.length; j++) {
        var p = tpl.parts[j], arr = buckets[p.mat] || (buckets[p.mat] = []);
        var mm = new THREE.Matrix4().multiplyMatrices(_m2, partMatrix(p, _m));
        arr.push({ geometry: p.geo, matrix: mm, color: colorBuckets[p.mat] ? (p.color != null ? p.color : 0xffffff) : undefined });
      }
      // kolliderare
      for (j = 0; j < tpl.cols.length; j++) {
        var c = tpl.cols[j], a0 = rotXZ(c[0], c[2], m.r, [0, 0]), a1 = rotXZ(c[3], c[5], m.r, [0, 0]);
        var col = [rect.cx + Math.min(a0[0], a1[0]), by + c[1], rect.cz + Math.min(a0[1], a1[1]), rect.cx + Math.max(a0[0], a1[0]), by + c[4], rect.cz + Math.max(a0[1], a1[1])];
        col._outpost = true; V.cols.push(col); pl.colliders.push(col);
      }
    }
    for (var key in buckets) {
      var g = mergeList(buckets[key]), mesh = new THREE.Mesh(g, M[key] || M.hull);
      mesh.name = 'outpost:' + key; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      if (key === 'glass') mesh.renderOrder = 2;
      V.root.add(mesh); V.meshes.push(mesh);
    }
    buildDyn();
    if (V.item) { var cm = coreMod(post); if (cm && cm._rect) V.item.position.set(cm._rect.cx, cm._y + 1.6, cm._rect.cz); }
  }
  function coreMod(post) { for (var i = 0; i < post.mods.length; i++) if (post.mods[i].t === 'core') return post.mods[i]; return null; }
  function worldOfLocal(m, lx, ly, lz, out) { rotXZ(lx, lz, m.r, _rx); return out.set(m._rect.cx + _rx[0], m._y + ly, m._rect.cz + _rx[1]); }
  function buildDyn() {
    var pl = V.pl, post = V.post, M = getMats(pl), fx = HR.fx || {}, i, m, tpl, nSteam = 0, nHolo = 0, nBeacon = 0, nDrone = 0;
    for (i = 0; i < post.mods.length; i++) {
      m = post.mods[i]; tpl = template(m.t);
      for (var j = 0; j < tpl.dyn.length; j++) {
        var d = tpl.dyn[j];
        try {
          if (d.dish) {
            var dish = new THREE.Mesh(dishGeo(), M.dish); worldOfLocal(m, 0, 3.4, 0, dish.position); dish.rotation.order = 'YXZ'; dish.rotation.set(-0.55, m.r * Math.PI / 2, 0);
            V.root.add(dish); V.dyn.push({ obj: dish, kind: 'dish', ph: i * 1.7 });
          } else if (d.steam && fx.steamVent && nSteam < 2) {
            nSteam++; var sv = fx.steamVent({ height: 4, color: 0xeaf4ff, rate: 0.5 }); worldOfLocal(m, d.steam[0], d.steam[1], d.steam[2], sv.object.position); V.root.add(sv.object); V.dyn.push({ fx: sv, obj: sv.object });
          } else if (d.beacon && fx.glow && nBeacon < 3) {
            nBeacon++; var gs = fx.glow({ color: 0xff3020, size: 1.6, opacity: 0.9 }); worldOfLocal(m, d.beacon[0], d.beacon[1], d.beacon[2], gs.position); V.root.add(gs); V.dyn.push({ obj: gs, kind: 'beacon', ownMat: true, ph: i });
          } else if (d.holo && fx.holoText && nHolo < 3) {
            nHolo++; var ht = fx.holoText(post.name.toUpperCase(), { size: 0.55, color: 0x7fd6ff, align: 'center' }); worldOfLocal(m, 0, 2.0, 0, ht.object.position); ht.object.rotation.y = m.r * Math.PI / 2 + Math.PI;
            V.root.add(ht.object); V.dyn.push({ fx: ht, obj: ht.object, kind: 'holo', base: ht.object.rotation.y });
          } else if (d.drone && nDrone < 2) {
            nDrone++; var dg = mergeList([{ geometry: box(0.5, 0.12, 0.5) }, { geometry: box(0.9, 0.04, 0.08), rotation: [0, 0.785, 0] }, { geometry: box(0.9, 0.04, 0.08), rotation: [0, -0.785, 0] }]);
            var dr = new THREE.Mesh(dg, M.dark); worldOfLocal(m, 0, 3.2, 0, dr.position);
            var lamp = fx.glow ? fx.glow({ color: 0x8fe3ff, size: 0.7, opacity: 0.9 }) : null; if (lamp) { lamp.position.set(0, -0.1, 0); dr.add(lamp); }
            V.root.add(dr); V.dyn.push({ obj: dr, kind: 'drone', ownGeo: true, cx: dr.position.x, cz: dr.position.z, cy: dr.position.y, ph: i * 2.1, lamp: lamp });
          } else if (m.t === 'core' && d.geo && fx.mat && fx.mat.screen) {
            var scr = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.44), fx.mat.screen(drawScreen, { fps: 3, w: 256, h: 128 }));
            var lp = worldOfLocal(m, 0, 1.6, -0.19, _v2); scr.position.copy(lp); scr.rotation.order = 'YXZ'; scr.rotation.set(-0.35, m.r * Math.PI / 2 + Math.PI, 0);
            V.root.add(scr); V.dyn.push({ obj: scr, ownMat: true, ownGeo: true });
          }
        } catch (e) { fail('dyn', e); }
      }
    }
    // ljus: ett varmt vid kärnan, ett vid första habitatet
    var cm = coreMod(post), lit = 0, night = nightK();
    function addLight(x, y, z, k) { var L = new THREE.PointLight(0xffd2a0, k, 30, 1.6); L.position.set(x, y, z); V.root.add(L); V.lights.push(L); lit++; }
    if (cm && cm._rect) addLight(cm._rect.cx, cm._y + 3.2, cm._rect.cz, 0.9 * night);
    for (i = 0; i < post.mods.length && lit < 2; i++) if (post.mods[i].t === 'habitat') { m = post.mods[i]; worldOfLocal(m, 0, 2.2, -5.6, _v2); addLight(_v2.x, _v2.y, _v2.z, 1.1 * night); }
    // robotar när det finns ett habitat
    var st = status(post);
    if (st.hab && HR.chars && HR.chars.make) {
      var n = 2 + (countOf(post, 'hangar') ? 1 : 0), wps = [];
      for (i = 0; i < post.mods.length; i++) { m = post.mods[i]; var tp2 = template(m.t); var dw = worldOfLocal(m, tp2.door[0], 0, tp2.door[1], _v2); if (!blockedAt(post, dw.x, dw.z)) wps.push([dw.x, dw.z]); }
      if (wps.length >= 2) for (i = 0; i < n; i++) {
        try {
          var ch = HR.chars.make(i === 2 ? 'robot-guard' : 'robot-worker', { seed: 31 + i * 7, name: 'Byggrobot ' + (i + 1), lod: 'auto' });
          var sp = wps[(i * 2) % wps.length]; ch.group.position.set(sp[0], H(pl, sp[0], sp[1]), sp[1]);
          pl.group.add(ch.group); V.robots.push(ch);
          var wk = HR.chars.walker ? HR.chars.walker(ch, { speed: 1.1, groundAt: function (x, z) { return H(pl, x, z); }, blocked: function (x, z) { return blockedAt(post, x, z); } }) : null;
          if (wk) wk.wander(wps, { pause: [2, 6] });
          V.walkers.push(wk);
        } catch (e) { fail('robot', e); }
      }
    }
  }
  function countOf(post, t) { var n = 0; for (var i = 0; i < post.mods.length; i++) if (post.mods[i].t === t) n++; return n; }
  function blockedAt(post, x, z) {
    for (var i = 0; i < post.mods.length; i++) { var r = post.mods[i]._rect; if (r && x > r.x0 + 0.3 && x < r.x1 - 0.3 && z > r.z0 + 0.3 && z < r.z1 - 0.3) return true; }
    return false;
  }
  function nightK() {
    try { var w = HR.weather; if (w) { var n = typeof w.isNight === 'function' ? w.isNight() : w.night; if (n) return 1.6; } } catch (e) {}
    var lk = V && V.pl && V.pl._look; return lk && !lk.airy ? 1.3 : 0.9;     // svart himmel: lampor syns mer
  }
  var scrPost = null;
  function drawScreen(c, t, w, h) {
    var post = scrPost; c.fillStyle = '#04100c'; c.fillRect(0, 0, w, h);
    if (!post) return;
    var st = status(post), k = st.demand > 0 ? Math.min(1, st.supply / st.demand) : 1;
    c.fillStyle = '#8fe3a2'; c.font = '700 20px monospace'; c.fillText('UTPOST ' + (BODY_NAME[post.body] || post.body).toUpperCase(), 10, 26);
    c.font = '16px monospace'; c.fillStyle = k < 1 ? '#ff8a6a' : '#cfeedd';
    c.fillText('KRAFT ' + st.supply.toFixed(1) + '/' + st.demand.toFixed(1) + ' kW', 10, 52);
    c.fillStyle = '#123'; c.fillRect(10, 62, w - 20, 10); c.fillStyle = k < 1 ? '#ff6b5e' : '#8fe3a2'; c.fillRect(10, 62, (w - 20) * k, 10);
    var y = 92, n = 0; c.fillStyle = '#7fd6ff';
    for (var r in st.rates) { if (n++ > 1) break; c.fillText(resName(r).slice(0, 12) + ' +' + (st.rates[r] * 60).toFixed(1) + '/h', 10, y); y += 20; }
    if (!n) { c.fillStyle = '#8f97a8'; c.fillText('INGEN PRODUKTION', 10, y); }
    c.fillStyle = 'rgba(0,0,0,0.25)'; for (var yy = 0; yy < h; yy += 3) c.fillRect(0, yy, w, 1);
  }

  // ============================================================================================
  //  Bygga: spöke, rutnät, placering
  // ============================================================================================
  var B = { mode: null, type: null, r: 0, gx: 0, gz: 0, ok: false, why: '', mesh: null, target: null, key: '', removeIdx: -1 };
  function cellsOf(post, t, gx, gz, r) {
    var tp = T[t], w = (r & 1) ? tp.d : tp.w, d = (r & 1) ? tp.w : tp.d, out = [];
    for (var i = 0; i < w; i++) for (var j = 0; j < d; j++) out.push([gx + i, gz + j]);
    return out;
  }
  function occupied(post, ci, cj) {
    for (var i = 0; i < post.mods.length; i++) {
      var m = post.mods[i], tp = T[m.t]; if (!tp) continue; var w = (m.r & 1) ? tp.d : tp.w, d = (m.r & 1) ? tp.w : tp.d;
      if (ci >= m.gx && ci < m.gx + w && cj >= m.gz && cj < m.gz + d) return i;
    }
    return -1;
  }
  function checkPlace(pl, post, t, gx, gz, r) {
    var cells = cellsOf(post, t, gx, gz, r), i, k, lk = pl._look || {};
    for (i = 0; i < cells.length; i++) {
      var ci = cells[i][0], cj = cells[i][1];
      if (Math.abs(ci) > GRID || Math.abs(cj) > GRID) return 'Utanför utpostens område.';
      if (occupied(post, ci, cj) >= 0) return 'Rutan är upptagen.';
      var x0 = post.cx + (ci - 0.5) * CELL, z0 = post.cz + (cj - 0.5) * CELL, x1 = x0 + CELL, z1 = z0 + CELL;
      if (Math.hypot((x0 + x1) / 2, (z0 + z1) / 2) > 118) return 'För långt från skeppet.';
      var cs = pl.colliders;
      for (k = 0; k < cs.length; k++) { var c = cs[k]; if (c._outpost) continue; if (c[3] > x0 + 0.2 && c[0] < x1 - 0.2 && c[5] > z0 + 0.2 && c[2] < z1 - 0.2) return 'Något står i vägen.'; }
      var it = pl.interact;
      for (k = 0; k < it.length; k++) { var q = it[k]; if (!q || q === found || (V && q === V.item) || !q.position) continue; if (q.position.x > x0 - 1 && q.position.x < x1 + 1 && q.position.z > z0 - 1 && q.position.z < z1 + 1) return 'Här finns något att undersöka.'; }
      if (lk.liquid && H(pl, (x0 + x1) / 2, (z0 + z1) / 2) < lk.liquid.y + 0.4) return 'För blött.';
    }
    var tp = T[t], w = (r & 1) ? tp.d : tp.w, d = (r & 1) ? tp.w : tp.d;
    var rect = { x0: post.cx + (gx - 0.5) * CELL, z0: post.cz + (gz - 0.5) * CELL }; rect.x1 = rect.x0 + w * CELL; rect.z1 = rect.z0 + d * CELL; rect.cx = (rect.x0 + rect.x1) / 2; rect.cz = (rect.z0 + rect.z1) / 2;
    var bs = modBaseY(pl, rect); B.y = bs.y; B.rect = rect;
    if (bs.slope > 1.5) return 'För brant.';
    var W = HR.walk, p = W.pos;
    if (p.x > rect.x0 - 0.3 && p.x < rect.x1 + 0.3 && p.z > rect.z0 - 0.3 && p.z < rect.z1 + 0.3) return 'Du står i vägen.';
    if (!B.free && HR.inv && HR.inv.has && !HR.inv.has(T[t].cost)) return 'Råvarorna räcker inte.';
    return '';
  }
  function aimPoint(out) {
    var W = HR.walk, fx = -Math.sin(W.yaw), fz = -Math.cos(W.yaw), d = 12;
    if (W.pitch < -0.06) d = U.clamp((W.eye + 0.3) / Math.tan(-W.pitch), 3, 22);
    var tp = B.type ? T[B.type] : null, minD = tp ? Math.max(tp.w, tp.d) * CELL * 0.5 + 1.6 : 2;
    if (d < minD) d = minD;
    out[0] = W.pos.x + fx * d; out[1] = W.pos.z + fz * d; return out;
  }
  var _aim = [0, 0];
  function startPlace(t) {
    if (!V || !V.post) return;
    B.mode = 'place'; B.type = t; B.key = ''; B.r = B.r || 0;
    if (B.mesh) { V.root.remove(B.mesh); B.mesh = null; }
    B.mesh = new THREE.Mesh(template(t).ghost, getGhostMat()); B.mesh.renderOrder = 5; V.root.add(B.mesh);
    showBar(true);
    say(HR.isTouch ? 'Titta dit modulen ska stå. Grönt betyder att den går att bygga. Tryck PLACERA.' : 'Titta dit modulen ska stå. Grönt går, rött är blockerat. Klicka eller Enter för att placera, R roterar, Esc avbryter.', { key: 'outpost:placehint', tone: 'info' });
  }
  function startRemove() {
    if (!V || !V.post) return;
    B.mode = 'remove'; B.type = null; B.key = ''; B.removeIdx = -1;
    if (B.mesh) { V.root.remove(B.mesh); }
    B.mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), getGhostMat()); B.mesh._own = true; B.mesh.renderOrder = 5; B.mesh.visible = false; V.root.add(B.mesh);
    showBar(true);
  }
  function stopBuild() {
    if (B.mesh) { if (B.mesh.parent) B.mesh.parent.remove(B.mesh); if (B.mesh._own) B.mesh.geometry.dispose(); B.mesh = null; }
    B.mode = null; B.type = null; showBar(false);
  }
  function updateBuild(dt, t) {
    if (!B.mode || !V || !V.post) return;
    var pl = V.pl, post = V.post, gm = getGhostMat(); gm.uniforms.uT.value = t;
    aimPoint(_aim);
    if (B.mode === 'place') {
      var tp = T[B.type], w = (B.r & 1) ? tp.d : tp.w, d = (B.r & 1) ? tp.w : tp.d;
      var gx = Math.round((_aim[0] - post.cx) / CELL - (w - 1) / 2), gz = Math.round((_aim[1] - post.cz) / CELL - (d - 1) / 2);
      var key = gx + ',' + gz + ',' + B.r + ',' + Math.round(HR.walk.pos.x) + ',' + Math.round(HR.walk.pos.z);
      if (key !== B.key) {
        B.key = key; B.gx = gx; B.gz = gz;
        B.why = checkPlace(pl, post, B.type, gx, gz, B.r); B.ok = !B.why;
        B.mesh.position.set(B.rect.cx, B.y, B.rect.cz); B.mesh.rotation.set(0, B.r * Math.PI / 2, 0);
        gm.uniforms.uC.value.setHex(B.ok ? 0x5cff9a : 0xff5040);
        setBarInfo(tp.name + (B.ok ? '' : ' – ' + B.why), B.ok);
      }
    } else {
      var ci = Math.round((_aim[0] - post.cx) / CELL), cj = Math.round((_aim[1] - post.cz) / CELL), idx = occupied(post, ci, cj);
      if (idx !== B.removeIdx) {
        B.removeIdx = idx; var m = post.mods[idx];
        if (m && m._rect && m.t !== 'core') {
          B.mesh.visible = true; B.mesh.position.set(m._rect.cx, m._y + 1.6, m._rect.cz); B.mesh.scale.set(m._rect.w * CELL - 0.3, 3.4, m._rect.d * CELL - 0.3);
          gm.uniforms.uC.value.setHex(0xff5040); setBarInfo('Riv: ' + T[m.t].name + ' (75 % åter)', true);
        } else { B.mesh.visible = false; setBarInfo(m && m.t === 'core' ? 'Kärnan kan inte rivas.' : 'Sikta på en modul.', false); }
      }
    }
  }
  function rotate() { if (B.mode === 'place') { B.r = (B.r + 1) & 3; B.key = ''; } }
  function confirm() {
    if (!V || !V.post || !B.mode) return;
    var post = V.post;
    if (B.mode === 'place') {
      B.key = ''; updateBuild(0, 0);
      if (!B.ok) { toast(B.why || 'Går inte att bygga här.', 'warn'); return; }
      var tp = T[B.type];
      if (HR.inv && HR.inv.takeAll && !HR.inv.takeAll(tp.cost)) { toast('Råvarorna räcker inte.', 'warn'); return; }
      var m = { t: B.type, gx: B.gx, gz: B.gz, r: B.r };
      post.mods.push(m); save(); rebuild();
      if (B.mesh && B.mesh.parent !== V.root) V.root.add(B.mesh);
      try { if (HR.feel && HR.feel.thud) HR.feel.thud(); } catch (e) {}
      try { if (HR.fx && HR.fx.sparks) { var sp = HR.fx.sparks(new THREE.Vector3(m._rect.cx, m._y + 0.3, m._rect.cz), { count: 40, color: 0xffd2a0, speed: 4, life: 1.2 }); V.root.add(sp.object); } } catch (e) {}
      toast(tp.name + ' byggd.', 'ok');
      emit('outpost:built', { module: m.t, body: post.body, gx: m.gx, gz: m.gz, r: m.r });
      explain(m.t, post);
      B.key = '';
      if (HR.inv && HR.inv.has && !HR.inv.has(tp.cost)) { stopBuild(); }
    } else {
      var idx = B.removeIdx, mm = post.mods[idx];
      if (!mm || mm.t === 'core') { toast('Sikta på en modul att riva.', 'warn'); return; }
      post.mods.splice(idx, 1);
      var c = T[mm.t].cost, back = [];
      for (var k in c) { var n = Math.floor(c[k] * 0.75); if (n > 0) { try { HR.inv.add(k, n, { force: true, silent: true }); } catch (e) {} back.push(n + ' ' + resName(k).toLowerCase()); } }
      save(); rebuild(); if (B.mesh && B.mesh.parent !== V.root) V.root.add(B.mesh); B.removeIdx = -2;
      toast(T[mm.t].name + ' riven. Tillbaka: ' + back.join(', ') + '.', 'ok');
      emit('outpost:removed', { module: mm.t, body: post.body });
    }
  }

  // ============================================================================================
  //  ADA förklarar (en gång var)
  // ============================================================================================
  function once(key, text, tone) { if (S.said[key]) return; S.said[key] = 1; dirty = true; say(text, { key: 'outpost:' + key, tone: tone || 'science', ms: 11000 }); }
  function explain(t, post) {
    var b = post.body;
    if (t === 'habitat') once('regolith', 'Verkligt: kupan täcks med regolit. Ett par meter lös jord över taket stoppar det mesta av den kosmiska strålningen och skyddar mot mikrometeoriter. Nu flyttar robotarna in.');
    else if (t === 'rtg') once('rtg', 'Verkligt: ett radioisotopbatteri gör el av värmen från plutonium-238. Rovrarna Curiosity och Perseverance på Mars drivs så, med ungefär 110 watt. Det går lika bra natt som dag.');
    else if (t === 'solar') {
      if (b === 'mars') once('solar-mars', 'Verkligt: på Mars ger solpaneler bara drygt 40 procent av vad de ger vid jorden, och damm på panelerna sänker det mer.');
      else if (b === 'moon') once('solar-moon', 'Verkligt: månnatten varar ungefär 14 jorddygn. Här står solen still, men en riktig månbas behöver batterier eller radioisotopbatterier för natten.');
      else if (sunOf(b) < 0.1) once('solar-far', 'Så här långt från solen ger panelerna nästan ingenting. Det är därför sonder i yttre solsystemet går på radioisotopbatterier.');
    } else if (t === 'isborr') {
      if (b === 'moon') once('ice-moon', 'Verkligt: 2009 slog LCROSS ner i en skuggig krater vid månens sydpol och fann vattenis. Månens regolit innehåller också lite helium-3 från solvinden.');
      else if (b === 'mars') once('ice-mars', 'Verkligt: Mars har mycket is under ytan. Landaren Phoenix grävde fram is 2008. Vatten ger dricksvatten, syre och raketbränsle.');
      else once('ice', 'Isborren smälter is ur marken. Att använda det som finns på plats kallas ISRU och är grunden för alla riktiga planer på baser.');
    } else if (t === 'teleskop') once('teleskop', b === 'moon' ? 'Verkligt: månens baksida är skyddad från jordens radiobrus och är den tystaste platsen för radioastronomi vi känner till. Mottagaren får längre räckvidd.' : 'Radioteleskopet lyssnar dygnet runt. Mottagaren i skeppet får längre räckvidd.');
    else if (t === 'vaxthus') once('vaxthus', 'Växter under rosa LED-ljus: röd och blå våglängd är de som växterna tar upp bäst. Odling på plats är en del av ISRU-tanken.');
    else if (t === 'platta') once('platta', 'Verkligt: en landningsplatta av sintrad regolit hindrar att raketmotorn blåser iväg sten och damm i hög fart.');
    else if (t === 'skylt') once('skylt', 'Hologramskylten är ren fiktion, men snygg.', 'alien');
    if (t === 'teleskop' && !S.teleskop) {
      S.teleskop = 1; dirty = true;
      emit('gift', { kind: 'tuner-range', source: 'outpost' }); emit('outpost:telescope', { body: b });
      try { if (HR.flags && HR.flags.set) HR.flags.set('outpost:telescope', true); } catch (e) {}
    }
    var st = status(post);
    if (st.demand > st.supply + 0.01) once('deficit:' + b, 'Utposten drar mer kraft än den får, så allt går långsammare. Bygg fler solpaneler eller ett radioisotopbatteri.', 'warn');
  }

  // ============================================================================================
  //  Grunda
  // ============================================================================================
  function postCount() { var n = 0; for (var k in S.posts) n++; return n; }
  function foundWhy(pl, body) {
    if (!body) return 'Här går det inte att bygga.';
    if (S.posts[body]) return 'Du har redan en utpost här.';
    if (postCount() >= MAX_POSTS) return 'Du har redan ' + MAX_POSTS + ' utposter.';
    if (B.mode) return 'Du bygger redan.';
    var p = HR.walk.pos, r = Math.hypot(p.x, p.z);
    if (r < 20) return 'För nära skeppet.';
    if (r > 100) return 'För långt från skeppet.';
    var it = pl.interact;
    for (var i = 0; i < it.length; i++) { var q = it[i]; if (!q || q === found || !q.position) continue; if (Math.abs(q.position.x - p.x) < 4 && Math.abs(q.position.z - p.z) < 4) return 'Något annat står här.'; }
    var lk = pl._look; if (lk && lk.liquid && H(pl, p.x, p.z) < lk.liquid.y + 0.4) return 'För blött.';
    return '';
  }
  function canFound(pl, body) { return !foundWhy(pl, body); }
  function doFound() {
    var pl = curPlace(), body = bodyOfPlace(pl); if (!pl) return; var why = foundWhy(pl, body); if (why) { toast(why, 'warn'); return 'nej: ' + why; }
    var p = HR.walk.pos, fx = -Math.sin(HR.walk.yaw), fz = -Math.cos(HR.walk.yaw);
    var cx = Math.round(p.x + fx * 4), cz = Math.round(p.z + fz * 4);
    var post = { body: body, name: (BODY_NAME[body] || body) + 'bas ' + (postCount() + 1), cx: cx, cz: cz, mods: [], buf: {}, frac: {}, made: Date.now() };
    if (body === 'moon') post.name = 'Månbas Ett'; else if (body === 'mars') post.name = 'Marsbas Ett';
    var bad = checkPlaceFree(pl, post, 'core', 0, 0, 0);
    post.mods.push({ t: 'core', gx: 0, gz: 0, r: 0 });
    if (bad) { toast('Går inte att grunda här: ' + bad, 'warn'); return 'nej: ' + bad; }
    if (HR.inv && HR.inv.takeAll && !HR.inv.takeAll(T.core.cost)) { toast('Kärnan kräver ' + costText(T.core.cost) + '.', 'warn'); return 'nej: kostnad'; }
    S.posts[body] = post; save();
    attach(pl, post);
    toast('Utpost grundad: ' + post.name, 'ok');
    emit('outpost:found', { body: body, x: cx, z: cz });
    once('isru', 'Utposten är grundad. Riktiga baser bygger på ISRU: att använda is och regolit på plats i stället för att frakta allt hemifrån. ' + (HR.isTouch ? 'Gå fram till kärnan och tryck BYGG.' : 'Tryck B eller gå fram till kärnan för att bygga.'));
  }
  function checkPlaceFree(pl, post, t, gx, gz, r) { B.free = true; var w = checkPlace(pl, post, t, gx, gz, r); B.free = false; return w; }
  function costText(c) { var o = []; for (var k in c) o.push(c[k] + ' ' + resName(k).toLowerCase()); return o.join(', '); }

  // ============================================================================================
  //  Gå in / ut ur en yta
  // ============================================================================================
  function attach(pl, post) {
    if (V && V.pl === pl && V.post === post) return;
    detach(false);
    var root = new THREE.Group(); root.name = 'outpost'; pl.group.add(root);
    V = { pl: pl, post: post, root: root, meshes: [], dyn: [], cols: [], lights: [], robots: [], walkers: [], item: null, t: 0 };
    scrPost = post;
    V.item = { id: 'outpost-build', position: new THREE.Vector3(), radius: 3.2, label: 'Bygg på utposten', onUse: function () { openMenu(); }, enabled: function () { return !B.mode; } };
    pl.interact.push(V.item);
    rebuild();
  }
  function detach(keepFound) {
    stopBuild(); closeCard();
    if (!V) return;
    var pl = V.pl; clearView();
    if (V.root && V.root.parent) V.root.parent.remove(V.root);
    if (V.item) { var k = pl.interact.indexOf(V.item); if (k >= 0) pl.interact.splice(k, 1); }
    V = null; scrPost = null; void keepFound;
  }
  function onEnter(e) {
    var pl = e && e.place, body = bodyOfPlace(pl);
    detach(); removeFound();
    if (!body || !pl.group) return;
    if (S.posts[body]) attach(pl, S.posts[body]);
    else if (postCount() < MAX_POSTS) {
      found = { id: 'outpost-found', position: new THREE.Vector3(0, -999, 0), radius: 3, label: 'Grunda utpost här', onUse: doFound, enabled: function () { return canFound(pl, body); } };
      pl.interact.push(found); found._pl = pl;
      if (body === 'moon' || body === 'mars') setTimeout(function () { var c = curPlace(); if (c === pl && !S.posts[body]) once('hint:' + body, 'Här kan du bygga en egen utpost. Gå en bit från skeppet till plan mark, så dyker knappen Grunda utpost här upp.', 'info'); }, 9000);
    }
  }
  function removeFound() {
    if (!found) return; var pl = found._pl; if (pl) { var k = pl.interact.indexOf(found); if (k >= 0) pl.interact.splice(k, 1); } found = null;
  }
  function onExit() { detach(); removeFound(); if (dirty) save(); }

  // ============================================================================================
  //  UI: stil, byggmeny, placeringsrad, statuskort, pausmeny
  // ============================================================================================
  var css = [
    '.outpost-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px;margin-top:8px}',
    '.outpost-card{display:flex;flex-direction:column;gap:4px;text-align:left;min-height:96px;padding:10px 11px;border-radius:10px;border:1px solid var(--line);background:rgba(255,255,255,.035);color:var(--text);font:inherit;cursor:pointer}',
    '.outpost-card:hover{border-color:var(--signal)}.outpost-card.no{opacity:.62}',
    '.outpost-card b{font:600 15px/1.2 var(--f-display);letter-spacing:.02em}',
    '.outpost-card small{color:var(--dim);font-size:12.5px;line-height:1.35}',
    '.outpost-cost{display:flex;flex-wrap:wrap;gap:4px;margin-top:2px}',
    '.outpost-cost span{font:500 11.5px/1 var(--f-mono);padding:3px 6px;border-radius:6px;background:rgba(143,227,162,.13);color:var(--ok)}',
    '.outpost-cost span.lack{background:rgba(255,107,94,.14);color:var(--warn)}',
    '.outpost-cost span.pw{background:rgba(127,214,255,.12);color:var(--cold)}.outpost-cost span.pw.neg{background:rgba(255,179,71,.12);color:var(--signal)}',
    '.outpost-sum{display:flex;flex-wrap:wrap;gap:6px 14px;font:500 13px/1.4 var(--f-mono);color:var(--text)}',
    '.outpost-sum .warn{color:var(--warn)}',
    '.outpost-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}',
    '.outpost-btn{min-height:46px;padding:8px 16px;border-radius:10px;border:1px solid var(--line);background:rgba(255,255,255,.06);color:var(--text);font:600 14px/1 var(--f-display);letter-spacing:.04em;cursor:pointer}',
    '.outpost-btn.pri{background:rgba(255,179,71,.22);border-color:var(--signal)}.outpost-btn.red{border-color:var(--warn);color:#ffd0ca}',
    '#outpost-bar{position:fixed;z-index:6;left:50%;bottom:calc(168px + var(--sab));transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none;max-width:calc(100% - 20px)}',
    '#outpost-bar .outpost-info{pointer-events:none;font:600 13px/1.3 var(--f-display);padding:6px 12px;border-radius:8px;background:var(--glass);border:1px solid var(--line);color:var(--ok);text-align:center;max-width:100%}',
    '#outpost-bar .outpost-info.bad{color:var(--warn)}',
    '#outpost-bar .outpost-btns{display:flex;gap:8px;pointer-events:auto}',
    '#outpost-bar .outpost-btn{background:var(--glass);min-width:92px}',
    '#outpost-bar kbd{font:600 11px/1 var(--f-mono);opacity:.65;margin-left:6px}',
    'body.touch #outpost-bar kbd{display:none}',
    'body.touch #outpost-bar{left:auto;right:calc(10px + var(--sar));transform:none;bottom:calc(122px + var(--sab));align-items:flex-end}',
    '@media (orientation:portrait){body.touch #outpost-bar{bottom:auto;top:calc(312px + var(--sat));left:50%;right:auto;transform:translateX(-50%);align-items:center;width:calc(100% - 20px)}body.touch #outpost-bar .outpost-btn{min-width:0;flex:1 1 0;padding:8px 6px}body.touch #outpost-bar .outpost-btns{width:100%}body.touch #outpost-bar .outpost-info{max-width:100%}}',
    'body.touch #outpost-bar .outpost-btn{min-height:52px;min-width:120px;font-size:15px}',
    '@media (max-width:560px){body.touch #outpost-bar .outpost-info{max-width:58vw;font-size:12px}}',
    '.outpost-stat{min-width:190px;max-width:250px;padding:9px 11px;border-radius:10px;background:var(--glass);border:1px solid var(--line);font:500 12.5px/1.45 var(--f-mono);margin-top:6px}',
    '.outpost-stat h4{margin:0 0 4px;font:600 12px/1.2 var(--f-display);letter-spacing:.12em;color:var(--signal)}',
    '.outpost-stat .bar{height:6px;border-radius:3px;background:rgba(255,255,255,.08);overflow:hidden;margin:3px 0 5px}.outpost-stat .bar i{display:block;height:100%;background:var(--ok)}',
    '.outpost-stat .bar.low i{background:var(--warn)}.outpost-stat .pr{color:var(--cold)}',
    '.outpost-list{display:flex;flex-direction:column;gap:10px}.outpost-list section{padding:10px;border:1px solid var(--line);border-radius:10px}',
    '.outpost-list h3{margin:0 0 6px;font:600 15px/1.2 var(--f-display)}'
  ].join('\n');
  function ensureStyle() { if (document.getElementById('outpost-style')) return; var s = document.createElement('style'); s.id = 'outpost-style'; s.textContent = css; document.head.appendChild(s); }

  function fmtRate(perMin) { var h = perMin * 60; return (h >= 10 ? h.toFixed(0) : h.toFixed(1)).replace('.', ','); }
  function summaryEl(post) {
    var st = status(post), box2 = el('div', { class: 'outpost-sum' });
    box2.appendChild(el('span', { class: st.supply + 0.01 < st.demand ? 'warn' : '', text: 'Kraft ' + num(st.supply) + ' / ' + num(st.demand) + ' kW' + (st.ratio < 1 ? ' (' + Math.round(st.ratio * 100) + ' %)' : '') }));
    box2.appendChild(el('span', { text: 'Sol ' + Math.round(sunOf(post.body) * 100) + ' %' }));
    if (st.bonus > 1) box2.appendChild(el('span', { text: 'Bonus +' + Math.round((st.bonus - 1) * 100) + ' %' }));
    var any = false; for (var k in st.rates) { any = true; box2.appendChild(el('span', { text: resName(k) + ' +' + fmtRate(st.rates[k]) + '/h' })); }
    if (!any) box2.appendChild(el('span', { text: 'Ingen produktion än' }));
    var lag = []; for (var b2 in (post.buf || {})) if (post.buf[b2] > 0) lag.push(post.buf[b2] + ' ' + resName(b2).toLowerCase());
    if (lag.length) box2.appendChild(el('span', { class: 'warn', text: 'Väntar på plats i lastrummet: ' + lag.join(', ') }));
    return box2;
  }
  var menuApi = null;
  function openMenu() {
    if (!V || !V.post || !HR.ui || !HR.ui.modal) return;
    if (B.mode) stopBuild();
    var post = V.post;
    menuApi = HR.ui.modal({
      title: 'Bygg på ' + post.name, wide: true,
      build: function (body, api) {
        body.appendChild(summaryEl(post));
        var grid = el('div', { class: 'outpost-grid' });
        ORDER.forEach(function (t) {
          var tp = T[t], ok = !HR.inv || !HR.inv.has || HR.inv.has(tp.cost), cost = el('div', { class: 'outpost-cost' });
          for (var k in tp.cost) { var have = HR.inv && HR.inv.count ? HR.inv.count(k) : 0; cost.appendChild(el('span', { class: have >= tp.cost[k] ? '' : 'lack', text: tp.cost[k] + ' ' + resName(k).toLowerCase() })); }
          var pw = tp.solar ? '+' + num(tp.power * sunOf(post.body)) + ' kW' : tp.power > 0 ? '+' + num(tp.power) + ' kW' : tp.power < 0 ? num(tp.power) + ' kW' : '0 kW';
          cost.appendChild(el('span', { class: 'pw' + (tp.power < 0 ? ' neg' : ''), text: pw }));
          var n = countOf(post, t);
          var card = el('button', { class: 'outpost-card' + (ok ? '' : ' no'), type: 'button' }, [
            el('b', { text: tp.name + (n ? '  ×' + n : '') }), el('small', { text: tp.desc + (tp.real === false ? ' (Fiktion.)' : '') }), cost]);
          help(card, 'Välj ' + tp.name.toLowerCase() + ' och placera den på rutnätet framför dig.');
          card.addEventListener('click', function () {
            if (!ok) { toast('Saknar råvaror: bryt malm eller låt utposten producera.', 'warn'); return; }
            api.close(); startPlace(t);
          });
          grid.appendChild(card);
        });
        body.appendChild(grid);
        var row = el('div', { class: 'outpost-row' });
        var rm = el('button', { class: 'outpost-btn red', type: 'button', text: 'Riv en modul' }); help(rm, 'Sikta på en modul och riv den. Du får tillbaka 75 % av råvarorna.');
        rm.addEventListener('click', function () { api.close(); startRemove(); });
        row.appendChild(rm); body.appendChild(row);
      },
      onClose: function () { menuApi = null; }
    });
  }
  var bar = null, barInfo = null;
  function showBar(on) {
    if (!bar) {
      bar = el('div', { id: 'outpost-bar', class: 'hide' });
      barInfo = el('div', { class: 'outpost-info' });
      var row = el('div', { class: 'outpost-btns' });
      function mk(label, kbd, cls, fn, h) { var b = el('button', { class: 'outpost-btn ' + cls, type: 'button' }, [el('span', { text: label }), el('kbd', { text: kbd })]); help(b, h); b.addEventListener('click', function (ev) { ev.stopPropagation(); fn(); }); row.appendChild(b); return b; }
      bar._rot = mk('↻ Rotera', 'R', '', rotate, 'Vrider modulen ett kvarts varv.');
      bar._ok = mk('✓ Placera', 'Enter', 'pri', confirm, 'Bygger modulen där spökbilden står.');
      mk('✕ Avbryt', 'Esc', '', stopBuild, 'Slutar bygga.');
      bar.appendChild(barInfo); bar.appendChild(row); document.body.appendChild(bar);
    }
    bar.classList.toggle('hide', !on);
    if (on) { bar._rot.classList.toggle('hide', B.mode !== 'place'); bar._ok.firstChild.textContent = B.mode === 'remove' ? '✓ Riv' : '✓ Placera'; }
  }
  function setBarInfo(t, ok) { if (!barInfo) return; if (barInfo.textContent !== t) barInfo.textContent = t; barInfo.classList.toggle('bad', !ok); }

  var card = null, cardT = 0;
  function closeCard() { if (card && card.parentNode) card.parentNode.removeChild(card); card = null; }
  function updateCard(dt) {
    cardT -= dt; if (cardT > 0) return; cardT = 0.5;
    var near = V && V.post && HR.state.mode === 'walk' && Math.hypot(HR.walk.pos.x - V.post.cx, HR.walk.pos.z - V.post.cz) < 34;
    if (!near) { closeCard(); return; }
    if (!card) {
      card = el('div', { class: 'outpost-stat' }); help(card, 'Utpostens kraft och produktion per timme.');
      card._h = el('h4'); card._p = el('div'); card._bar = el('div', { class: 'bar' }, [el('i')]); card._r = el('div', { class: 'pr' });
      card.appendChild(card._h); card.appendChild(card._p); card.appendChild(card._bar); card.appendChild(card._r);
      var side = HR.ui.side || document.getElementById('side'); if (side) side.appendChild(card);
    }
    var post = V.post, st = status(post), txt = 'KRAFT ' + num(st.supply) + ' / ' + num(st.demand) + ' kW', r = [];
    for (var k in st.rates) r.push(resName(k) + ' +' + fmtRate(st.rates[k]) + '/h');
    var h = post.name.toUpperCase();
    if (card._h.textContent !== h) card._h.textContent = h;
    if (card._p.textContent !== txt) card._p.textContent = txt;
    var w = Math.round((st.demand > 0 ? Math.min(1, st.supply / st.demand) : 1) * 100) + '%'; if (card._bar.firstChild.style.width !== w) card._bar.firstChild.style.width = w;
    card._bar.classList.toggle('low', st.ratio < 1);
    var rt = r.length ? r.join('\n') : (HR.isTouch ? 'Tryck BYGG vid kärnan.' : 'B = bygg'); if (card._r.textContent !== rt) { card._r.textContent = rt; card._r.style.whiteSpace = 'pre-line'; }
  }
  function openList() {
    if (!HR.ui || !HR.ui.modal) return;
    HR.ui.modal({
      title: 'Utposter', build: function (body) {
        var list = el('div', { class: 'outpost-list' }), any = false;
        for (var b in S.posts) {
          any = true; var post = S.posts[b], sec = el('section');
          sec.appendChild(el('h3', { text: post.name + ' · ' + (BODY_NAME[b] || b) + ' · ' + post.mods.length + ' moduler' }));
          sec.appendChild(summaryEl(post)); list.appendChild(sec);
        }
        if (!any) list.appendChild(el('p', { class: 'dim', text: 'Du har ingen utpost än. Landa på Månen eller Mars, gå en bit från skeppet och välj Grunda utpost här.' }));
        body.appendChild(list);
      }
    });
  }

  // ============================================================================================
  //  Modul
  // ============================================================================================
  HR.outpost = {
    get busy() { return !!B.mode; },
    types: T, list: function () { var o = []; for (var k in S.posts) o.push(S.posts[k]); return o; },
    get: function (b) { return S.posts[b] || null; }, status: function (b) { return S.posts[b] ? status(S.posts[b]) : null; },
    open: function () { if (V && V.post) openMenu(); else openList(); }, found: doFound,
    _debug: function () { return { V: !!V, mode: B.mode, ok: B.ok, why: B.why, gx: B.gx, gz: B.gz, r: B.r, dyn: V ? V.dyn.length : 0, meshes: V ? V.meshes.length : 0, robots: V ? V.robots.length : 0 }; },
    _place: function (t, gx, gz, r) { if (!V || !V.post) return 'ingen'; var w = checkPlace(V.pl, V.post, t, gx, gz, r || 0); if (w) return w; if (HR.inv.takeAll && !HR.inv.takeAll(T[t].cost)) return 'kostnad'; V.post.mods.push({ t: t, gx: gx, gz: gz, r: r || 0 }); save(); rebuild(); explain(t, V.post); emit('outpost:built', { module: t, body: V.post.body, gx: gx, gz: gz, r: r || 0 }); return 'ok'; },
    _age: function (h) { save(); S.last = Date.now() - h * 3600e3; HR.save.set('outpost', JSON.parse(JSON.stringify(S, clean))); frozen = true; },
    _start: startPlace, _confirm: confirm, _rotate: rotate, _remove: startRemove, _stop: stopBuild
  };
  var tickT = 0, lastTick = 0, menuWasOpen = false, menuOpenedAt = -1e9;
  HR.register({
    id: 'outpost',
    init: function () {
      ensureStyle();
      catchUp(); lastTick = Date.now();
      HR.bus.on('place:enter', function (e) { try { onEnter(e); } catch (err) { fail('enter', err); } });
      HR.bus.on('place:exit', function () { try { onExit(); } catch (err) { fail('exit', err); } });
      HR.bus.on('tap', function () { if (B.mode && V && !HR.state.modal) { try { confirm(); } catch (err) { fail('tap', err); } } });
      HR.bus.on('start', function () { setTimeout(function () { if (pendingToast) { pendingToast(); pendingToast = null; } }, 2500); });
      HR.bus.on('ready', function () { if (S.teleskop) emit('gift', { kind: 'tuner-range', source: 'outpost', restored: true }); });
      try { if (HR.menu && HR.menu.add) HR.menu.add({ id: 'outpost', label: 'Utposter', icon: '⌂', help: 'Status och produktion för dina utposter.', onClick: function () { try { if (HR.menu.close) HR.menu.close(); } catch (e) {} openList(); } }); } catch (e) { fail('menu', e); }
      window.addEventListener('pagehide', function () { save(); });
      document.addEventListener('visibilitychange', function () { if (document.hidden) save(); });
      window.addEventListener('keydown', function (ev) {
        if (!HR.state.started || ev.ctrlKey || ev.metaKey || ev.altKey) return;
        if (ev.target && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return;
        if (B.mode) {
          if (ev.code === 'Escape') { ev.stopImmediatePropagation(); ev.preventDefault(); stopBuild(); return; }
          if (HR.state.modal) return;
          if (ev.code === 'KeyR' && !ev.repeat) { rotate(); return; }
          if ((ev.code === 'Enter' || ev.code === 'NumpadEnter') && !ev.repeat) { ev.stopImmediatePropagation(); confirm(); return; }
        }
        if (ev.code === 'KeyB' && !ev.repeat && !HR.state.modal && V && V.post && HR.state.mode === 'walk') {
          if (Math.hypot(HR.walk.pos.x - V.post.cx, HR.walk.pos.z - V.post.cz) < 40) openMenu(); else toast('Gå närmare utposten för att bygga.', 'info');
        }
      }, true);
      // settings.js fångar Esc (capture, laddas före oss) och öppnar pausmenyn: avbryt bygget på keyup och stäng
      // menyn igen om det var just den knapptryckningen som öppnade den.
      window.addEventListener('keyup', function (ev) {
        if (ev.code !== 'Escape' || !B.mode) return;
        stopBuild();
        try { if (HR.menu && HR.menu.isOpen && HR.menu.isOpen() && (!menuWasOpen || performance.now() - menuOpenedAt < 1500) && HR.menu.close) HR.menu.close(); } catch (e) {}
      }, true);
    },
    update: function (dt, t) {
      try { var mo = !!(HR.menu && HR.menu.isOpen && HR.menu.isOpen()); if (mo && !menuWasOpen) menuOpenedAt = performance.now(); menuWasOpen = mo; } catch (e) {}
      // simulering i realtid, en gång per sekund, var spelaren än är
      tickT += dt;
      if (tickT >= 1) {
        tickT = 0; var now = Date.now(), mins = Math.min(5, Math.max(0, (now - lastTick) / 60000)); lastTick = now;
        for (var b in S.posts) produce(S.posts[b], mins, null);
        S.last = now; saveT += 1; if (saveT > 15 || (dirty && saveT > 3)) { saveT = 0; save(); }
      }
      if (found) {
        var pl = found._pl, W = HR.walk;
        if (curPlace() === pl) { var fx = -Math.sin(W.yaw), fz = -Math.cos(W.yaw); found.position.set(W.pos.x + fx * 1.6, W.pos.y + W.eye - 0.3, W.pos.z + fz * 1.6); }
      }
      if (!V) return;
      if (curPlace() !== V.pl) { detach(); return; }
      updateBuild(dt, t);
      updateCard(dt);
      for (var i = 0; i < V.dyn.length; i++) {
        var d = V.dyn[i];
        if (d.kind === 'dish') d.obj.rotation.y += dt * 0.05;
        else if (d.kind === 'beacon') d.obj.material.opacity = (Math.sin(t * 3 + d.ph) > 0.6) ? 0.95 : 0.08;
        else if (d.kind === 'drone') { var a = t * 0.5 + d.ph; d.obj.position.set(d.cx + Math.cos(a) * 9, d.cy + 2.5 + Math.sin(t * 1.3 + d.ph) * 0.6, d.cz + Math.sin(a) * 9); d.obj.rotation.y = -a; }
      }
      for (i = 0; i < V.walkers.length; i++) if (V.walkers[i]) V.walkers[i].update(dt);
    }
  });
})();
