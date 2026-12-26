/* Hyperrealm — mining.js  (modul-id 'mining')
   GRUVDRIFT I RYMDEN: i flygläget kan du bryta stenar i fyra fält med skeppets gruvstråle.
     mine:belt     Asteroidbältet mellan Mars och Jupiter (real)   C-, S- och M-typer
     mine:rings    Saturnus ringar (real)                          partiklar av vattenis
     mine:kuiper   Kuiperbältet bortom de yttre planeterna (real)  isklumpar med tholiner
     mine:skarv    Skärvfältet vid KIC 8462852 (real:false)        skrovsplitter från en påhittad Dysonsvärm
   Fältens läge räknas fram ur objects.js-entiteterna (planet:mars/jupiter/saturn, star:kic-8462852).
   Stenarna läggs ut deterministiskt i ett rutnät kring kameran (bara nära spelaren), i fyra InstancedMesh
   (tre klumpiga stenformer + en plåtsplitterform) med egen shader: snurr, sprickor och tona-in sker i GPU:n.
   Brytning: rikta (klick/tryck på en sten, kontextknappen "Sikta gruvlasern" eller siktet), HÅLL B på
   tangentbordet eller knappen BORRA. Strålen värmer lasern (värmemätare, överhettning), stenen spricker,
   krymper och delas i fragment; små glödande bitar flyger till skeppet och hamnar i HR.inv.
   Sällsynta fynd: pallasit (real), klar is (real), tholinkärna (real), resonanskristall (påhitt) och en
   enda relik (påhitt) i Skärvfältet som pekar mot hyperrealmen.
   Nås även via pausmenyn (HR.menu 'mining' → "Gruvdrift": fält, klasser, Flyg dit).

   API   HR.mining = { fields() -> [entity], fieldAt(pos) -> fieldId|null, target() -> {cls,kg,kgMax,dist}|null,
                       hold(bool) (som att hålla B), aim() (välj sten framför), stats(), open(), _state() }
   HÄNDELSER  'mine:start' {field, cls}   'mine:stop' {field, reason}   'mine:yield' {item, n, field, cls}
              'mine:crack' {field, cls, rare}  'mine:rare' {id}  'mine:relic' {}  'mine:field' {field, prev}
   SPARAT     HR.save 'mining' = { told:{}, total:{item:n}, rocks, relic, rare:{} }
   Ritanrop: högst 4 stenmeshar (bara de som har instanser) + 1 partikelsystem + 1 stråle. */
(function () {
  'use strict';
  var HR = window.HR; if (!HR || !HR.THREE) return;
  var THREE = HR.THREE, U = HR.util, V3 = THREE.Vector3;
  var LOW = !!HR.lowPower;
  function fail(w, e) { try { HR.fail('mining:' + w, e); } catch (x) {} }
  function say(t, o) { try { HR.say(t, o || {}); } catch (e) {} }
  function toast(t, tone) { try { HR.ui.toast(t, tone); } catch (e) {} }
  function emit(e, p) { try { HR.bus.emit(e, p); } catch (x) {} }
  function el(t, a, c) { return HR.ui.el(t, a, c); }
  function S() { return HR.state; }

  // ============================================================== data (inline)
  // Sammansättning: ungefärliga värden ur meteoritforskning och rymdsonder (Dawn, Hayabusa, OSIRIS-REx,
  // Cassini, New Horizons). Gruvutbytet mappas till spelets riktiga råvaror (data/tech.js).
  var CLASSES = {
    C: { name: 'C-typ', long: 'Kolhaltig asteroid (C-typ)', real: true, col: [0.25, 0.235, 0.215], metal: 0,
      comp: [['Silikater och lermineraler', 70], ['Järnoxider och sulfider', 15], ['Vatten bundet i mineraler', 10], ['Kol och organiska ämnen', 5]],
      yields: [['water-ice', 0.4], ['carbon', 0.35], ['silicon', 0.25]],
      say: 'C-typ: kolhaltig asteroid, den vanligaste sorten – ungefär tre av fyra i bältet. Mörk som sot, med vatten bundet i lermineraler och organiska molekyler. Den ger vattenis, kol och kisel.' },
    S: { name: 'S-typ', long: 'Stenig asteroid (S-typ, silikat)', real: true, col: [0.56, 0.46, 0.35], metal: 0,
      comp: [['Silikater (olivin, pyroxen)', 75], ['Järn-nickelmetall', 18], ['Sulfider (troilit)', 7]],
      yields: [['silicon', 0.55], ['iron-nickel', 0.37], ['titanium', 0.08]],
      say: 'S-typ: stenig asteroid av silikatmineraler som olivin och pyroxen, med korn av järn-nickel. Vanligast i bältets inre del. Den ger kisel, järn-nickel och lite titan.' },
    M: { name: 'M-typ', long: 'Metallasteroid (M-typ)', real: true, col: [0.6, 0.6, 0.62], metal: 1,
      comp: [['Järn', 86], ['Nickel', 9], ['Troilit (järnsulfid)', 4], ['Kobolt och platinametaller', 1]],
      yields: [['iron-nickel', 0.9], ['copper', 0.1]],
      say: 'M-typ: metallasteroid, troligen järn-nickelkärnan från en krossad tidig småplanet – samma material som järnmeteoriter. Psyche, dit NASA:s sond är på väg, är den största kända. Ger mest järn-nickel.' },
    I: { name: 'Ringis', long: 'Ringpartikel (vattenis)', real: true, col: [0.74, 0.77, 0.8], metal: 0,
      comp: [['Vattenis', 95], ['Silikatstoft', 3], ['Organiska föroreningar', 2]],
      yields: [['water-ice', 0.93], ['carbon', 0.04], ['deuterium', 0.03]],
      say: 'Saturnus ringar är till över 95 procent vattenis – bitar från dammkorn till husstora block, i ett lager som oftast bara är tiotals meter tjockt. Här bryter vi nästan rent vatten, och ur det lite deuterium.' },
    K: { name: 'Kuiperobjekt', long: 'Isig småkropp (Kuiperbältet)', real: true, col: [0.6, 0.43, 0.34], metal: 0,
      comp: [['Vattenis', 45], ['Sten och stoft', 35], ['Metan-, kväve- och kolmonoxidis', 15], ['Tholiner (röda organiska ämnen)', 5]],
      yields: [['water-ice', 0.5], ['carbon', 0.3], ['deuterium', 0.1], ['silicon', 0.1]],
      say: 'Kuiperbältet: kalla isklumpar kvar från solsystemets födelse, långt bortom Neptunus. Vattenis, frusen metan och kväve, och rödbruna tholiner som strålning bakat fram. Pluto och Arrokoth hör hit.' },
    X: { name: 'Skrovsplitter', long: 'Splitter av främmande legering', real: false, col: [0.42, 0.45, 0.52], metal: 1,
      comp: [['Okänd legering', 60], ['Titan', 20], ['Kolfiberliknande väv', 15], ['Resonerande gitter', 5]],
      yields: [['titanium', 0.45], ['iron-nickel', 0.3], ['rare-earths', 0.25]],
      say: 'Det här är påhitt: splitter av skrovplåt från en sönderslagen Dysonsvärm. Legeringen finns inte i någon tabell. Den ger titan, järn-nickel och sällsynta jordartsmetaller.' }
  };
  var RARES = {
    belt: { id: 'pallasit', cls: 'S', name: 'Pallasit', real: true, glint: [0.55, 1.0, 0.35],
      text: 'Pallasit: järn-nickelmetall full av gröna olivinkristaller, bildad där kärna och mantel möttes i en krossad småplanet. Bara ett par procent av alla meteoriter är sådana.',
      reward: [['iron-nickel', 18], ['silicon', 10], ['credits', 120]] },
    rings: { id: 'klaris', cls: 'I', name: 'Kristallklart isblock', real: true, glint: [0.45, 0.8, 1.0],
      text: 'Ett kristallklart isblock utan stoft. I vatten är ungefär ett väte på 6 000 tungt väte – vi har kokat ut deuteriumet.',
      reward: [['water-ice', 26], ['deuterium', 6]] },
    kuiper: { id: 'tholinkarna', cls: 'K', name: 'Tholinkärna', real: true, glint: [1.0, 0.55, 0.25],
      text: 'En kärna rik på tholiner, de rödbruna organiska ämnen som färgar Arrokoth och Plutos polområden. Laboratorier betalar bra för prover.',
      reward: [['carbon', 16], ['deuterium', 8], ['credits', 90]] },
    skarv: { id: 'resonanskristall', cls: 'X', name: 'Resonanskristall', real: false, glint: [0.75, 0.45, 1.0],
      text: 'Påhitt: en kristall som surrar svagt när mottagaren är på. Den svänger i takt med radiosignaler – kärnan i alienteknik.',
      reward: [['signal-crystal', 1], ['data-core', 1], ['rare-earths', 8]] }
  };
  var RELIC = { name: 'Den tysta nyckeln', real: false,
    text: 'Påhitt: en platta av svart glas med mönster som rör sig när du inte tittar rakt på dem. Mönstret är samma interferensgitter som hyperrealmens fält. Inskriften, översatt av ADA: "Det som hörs mellan frekvenserna är en dörr. Vi gick in och stängde den bakom oss."',
    reward: [['signal-crystal', 2], ['exotic-matter', 1], ['data-core', 2]] };

  // ============================================================== sparat läge
  var SV = HR.save.get('mining', null); if (!SV || typeof SV !== 'object') SV = {};
  SV.told = SV.told || {}; SV.total = SV.total || {}; SV.rocks = SV.rocks | 0; SV.rare = SV.rare || {}; SV.relic = !!SV.relic;
  var saveDirty = false, saveT = 0;
  function persist() { saveDirty = false; HR.save.set('mining', SV); }
  function tellOnce(key, text, tone) { if (SV.told[key]) return false; SV.told[key] = 1; saveDirty = true; say(text, { tone: tone || 'science', key: 'mining:' + key }); return true; }

  // ============================================================== fält
  var FIELDS = [];        // {id, ent, kind:'torus'|'ring'|'blob', ...}
  var FBYID = {};
  var tmpA = new V3(), tmpB = new V3(), tmpC = new V3(), tmpD = new V3(), tmpQ = new THREE.Quaternion(), tmpM = new THREE.Matrix4();
  var SUNP = new V3(120, -20, -380);
  function ent(id) { try { return HR.world.get(id); } catch (e) { return null; } }
  function xzDist(a, b) { var dx = a.x - b.x, dz = a.z - b.z; return Math.sqrt(dx * dx + dz * dz); }

  function buildFields() {
    var sun = ent('star:sun'); if (sun) SUNP = sun.position;
    var mars = ent('planet:mars'), jup = ent('planet:jupiter'), sat = ent('planet:saturn'), earth = ent('planet:earth');
    var homeWin = (earth && earth.existsLogT) || null;
    // --- asteroidbältet: torus runt solen mellan Mars och Jupiter
    var rm = mars ? xzDist(mars.position, SUNP) : 380, rj = jup ? xzDist(jup.position, SUNP) : 670;
    var Rb = (rm + rj) / 2, mid = new V3();
    if (mars && jup) mid.copy(mars.position).add(jup.position).multiplyScalar(0.5); else mid.set(-220, -5, 10);
    mid.sub(SUNP); mid.y = 0; if (mid.lengthSq() < 1) mid.set(-1, 0, 1); mid.normalize();
    addField({ id: 'belt', name: 'Asteroidbältet', kind: 'torus', c: SUNP, R: Rb, hw: (rj - rm) * 0.22, hh: 30, fill: 0.62, real: true,
      light: SUNP, lcol: [1.25, 1.18, 1.08], win: homeWin, pos: new V3(SUNP.x + mid.x * Rb, SUNP.y, SUNP.z + mid.z * Rb),
      desc: 'Miljontals stenar i bana mellan Mars och Jupiter – rester som aldrig blev en planet, eftersom Jupiters tyngdkraft rörde om. Riktiga avstånd mellan stenarna är enorma; här är fältet tätt för spelets skull. Kolhaltiga C-typer, steniga S-typer och metalliska M-typer.' });
    // --- Saturnus ringar
    if (sat) {
      var n = new V3(0, 0, 1).applyEuler(new THREE.Euler(-Math.PI / 2 + 0.466, 0, 0.3));
      var u = new V3(1, 0, 0).applyEuler(new THREE.Euler(-Math.PI / 2 + 0.466, 0, 0.3));
      var Rs = sat.radius || 25, rp = sat.position.clone().addScaledVector(u, Rs * 1.6);
      addField({ id: 'rings', name: 'Saturnus ringar', kind: 'ring', c: sat.position, n: n, R1: Rs * 1.24, R2: Rs * 2.22, Rp: Rs, fill: 2.6, real: true,
        light: SUNP, lcol: [1.0, 0.97, 0.9], win: sat.existsLogT || homeWin, pos: rp,
        desc: 'Saturnus ringar: miljarder isbitar i bana runt planeten, över 95 procent vattenis. Ringarna är hundratusentals kilometer breda men oftast bara tiotals meter tjocka. Mörka Cassinidelningen är ett glapp som månen Mimas håller rent.' });
    }
    // --- Kuiperbältet
    var rs = sat ? xzDist(sat.position, SUNP) : 760, Rk = rs * 1.5;
    var vg = ent('planet:voyager-1'), kd = new V3(-0.51, 0, 0.86);
    if (vg) { kd.copy(vg.position).sub(SUNP); kd.y = 0; if (kd.lengthSq() < 1) kd.set(-0.51, 0, 0.86); kd.normalize(); }
    addField({ id: 'kuiper', name: 'Kuiperbältet', kind: 'torus', c: SUNP, R: Rk, hw: 110, hh: 45, fill: 0.4, real: true,
      light: SUNP, lcol: [0.7, 0.72, 0.8], win: homeWin, pos: new V3(SUNP.x + kd.x * Rk, SUNP.y + 10, SUNP.z + kd.z * Rk),
      desc: 'Kuiperbältet: en ring av isiga småkroppar bortom Neptunus, 30–50 gånger längre från solen än jorden. Pluto, Eris och Arrokoth hör hit. Isen är kvar från solsystemets födelse för 4,6 miljarder år sedan. Avståndet är hoptryckt i spelet.' });
    // --- Skärvfältet (påhitt) vid KIC 8462852
    var ks = ent('star:kic-8462852');
    if (ks) {
      var dir = new V3().copy(ks.position).multiplyScalar(-1); if (dir.lengthSq() < 1) dir.set(0, 0, 1); dir.normalize();
      var cpos = ks.position.clone().addScaledVector(dir, (ks.radius || 12) * 3 + 120);
      addField({ id: 'skarv', name: 'Skärvfältet', kind: 'blob', c: cpos, R: 110, fill: 0.46, real: false, shard: true,
        light: ks.position, lcol: [1.15, 1.15, 1.3], win: ks.existsLogT || null, pos: cpos.clone(),
        desc: 'PÅHITT: ett skräpfält av skrovplåt från en sönderslagen Dysonsvärm vid KIC 8462852 (Tabbys stjärna). Stjärnans ojämna ljusdippar finns på riktigt men förklaras troligen av stoft – megastrukturen är spelets fiktion.' });
    }
  }
  function addField(f) {
    f.ent = HR.world.add({
      id: 'mine:' + f.id, kind: 'field', type: 'mining-field', name: f.name, position: f.pos, radius: 12, real: f.real,
      existsLogT: f.win || undefined, desc: f.desc + ' Gruvfält: bromsa in, rikta nosen mot en sten och håll B (eller BORRA).',
      onSelect: function () { if (!SV.told['sel:' + f.id]) { SV.told['sel:' + f.id] = 1; saveDirty = true; say(f.name + ' är ett gruvfält' + (f.real ? '' : ' (påhitt)') + '. Tryck Flyg dit, bromsa bland stenarna och håll B eller BORRA för gruvstrålen.', { tone: 'info', key: 'mining:sel:' + f.id }); } }
    });
    f.idx = FIELDS.length; FIELDS.push(f); FBYID[f.id] = f;
  }
  // täthet 0..1 i punkten p; skriver fältet i out.f
  var fOut = { f: null, h: 0 };
  function density(p, out) {
    out.f = null; var best = 0;
    for (var i = 0; i < FIELDS.length; i++) {
      var f = FIELDS[i]; if (!f.ent || !f.ent.active) continue; var d = 0;
      if (f.kind === 'torus') {
        var dx = p.x - f.c.x, dz = p.z - f.c.z, dy = p.y - f.c.y, r = Math.sqrt(dx * dx + dz * dz) - f.R;
        if (Math.abs(r) > f.hw * 2.2 || Math.abs(dy) > f.hh * 2.5) continue;
        d = Math.exp(-(r * r) / (f.hw * f.hw)) * Math.exp(-(dy * dy) / (f.hh * f.hh));
      } else if (f.kind === 'ring') {
        tmpD.copy(p).sub(f.c); var h = tmpD.dot(f.n); if (Math.abs(h) > 60) continue;
        tmpD.addScaledVector(f.n, -h); var rr = tmpD.length(); if (rr < f.R1 * 0.95 || rr > f.R2 * 1.05) continue;
        var t = (rr / f.Rp - 1.22) / 1.03;
        d = (1 - 0.9 * (U.clamp((t - 0.68) / 0.015, 0, 1) - U.clamp((t - 0.745) / 0.015, 0, 1))) * U.clamp((rr - f.R1 * 0.95) / (f.R1 * 0.1), 0, 1) * U.clamp((f.R2 * 1.05 - rr) / (f.R2 * 0.1), 0, 1);
        d *= Math.exp(-(h * h) / 400); out.h = h;
      } else {
        var q = tmpD.copy(p).sub(f.c).length() / f.R; if (q > 1.2) continue;
        d = U.clamp((1.15 - q) / 0.6, 0, 1);
      }
      if (d > best) { best = d; out.f = f; }
    }
    return best;
  }

  // ============================================================== geometri
  function h3(x, y, z) { var h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); }
  function n3(x, y, z) {
    var ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
    function L(a, b, t) { return a + (b - a) * t; }
    return L(L(L(h3(ix, iy, iz), h3(ix + 1, iy, iz), fx), L(h3(ix, iy + 1, iz), h3(ix + 1, iy + 1, iz), fx), fy),
      L(L(h3(ix, iy, iz + 1), h3(ix + 1, iy, iz + 1), fx), L(h3(ix, iy + 1, iz + 1), h3(ix + 1, iy + 1, iz + 1), fx), fy), fz);
  }
  function lumpy(seed, detail, sx, sy, sz) {
    var g = new THREE.IcosahedronGeometry(1, detail), pos = g.attributes.position, r = U.rng('rock' + seed), i, k;
    var craters = []; for (k = 0; k < 6; k++) { var cd = new V3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize(); craters.push([cd, 0.75 + r() * 0.2, 0.08 + r() * 0.12]); }
    var o = r() * 50, v = new V3();
    for (i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).normalize();
      var rad = 1 + 0.32 * (n3(v.x * 1.3 + o, v.y * 1.3, v.z * 1.3) - 0.5) + 0.14 * (n3(v.x * 3.1, v.y * 3.1 + o, v.z * 3.1) - 0.5) + 0.05 * (n3(v.x * 7, v.y * 7, v.z * 7 + o) - 0.5);
      for (k = 0; k < craters.length; k++) { var c = v.dot(craters[k][0]); if (c > craters[k][1]) { var q = (c - craters[k][1]) / (1 - craters[k][1]); rad -= craters[k][2] * (1 - (1 - q) * (1 - q)) * 0.9; } }
      pos.setXYZ(i, v.x * rad * sx, v.y * rad * sy, v.z * rad * sz);
    }
    smoothNormals(g, 0.82);
    return g;
  }
  function smoothNormals(g, amt) {          // blanda platta (fasetterade) och utjämnade normaler
    g.computeVertexNormals();
    var pos = g.attributes.position, nor = g.attributes.normal, acc = {}, key, i;
    function K(i) { return Math.round(pos.getX(i) * 1e3) + ',' + Math.round(pos.getY(i) * 1e3) + ',' + Math.round(pos.getZ(i) * 1e3); }
    for (i = 0; i < pos.count; i++) { key = K(i); var a = acc[key] || (acc[key] = [0, 0, 0]); a[0] += nor.getX(i); a[1] += nor.getY(i); a[2] += nor.getZ(i); }
    for (i = 0; i < pos.count; i++) {
      var s = acc[K(i)], l = Math.hypot(s[0], s[1], s[2]) || 1, fx = nor.getX(i), fy = nor.getY(i), fz = nor.getZ(i);
      var x = fx * (1 - amt) + s[0] / l * amt, y = fy * (1 - amt) + s[1] / l * amt, z = fz * (1 - amt) + s[2] / l * amt, m = Math.hypot(x, y, z) || 1;
      nor.setXYZ(i, x / m, y / m, z / m);
    }
    nor.needsUpdate = true;
  }
  function shard() {
    var g = new THREE.BoxGeometry(2, 0.28, 1.3, 5, 1, 4).toNonIndexed(), pos = g.attributes.position, i;
    for (i = 0; i < pos.count; i++) {
      var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      var e = 0.25 * (n3(x * 2.3 + 3, 0.5, z * 2.3) - 0.5);                // ojämn brottkant
      var bend = 0.12 * x * x;                                               // lätt böjd plåt
      var taper = 1 - 0.35 * Math.max(0, x) / 1;                             // avsmalnande skärva
      pos.setXYZ(i, x * (1 + e), y + bend + (n3(x * 4, z * 4, 1) - 0.5) * 0.05, z * taper * (1 + e));
    }
    smoothNormals(g, 0.25);
    return g;
  }

  // ============================================================== material
  var rockMat = null, fxMat = null, beamMat = null;
  var NOISE = [
    'float hh(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
    'float nz(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(mix(hh(i), hh(i + vec3(1,0,0)), f.x), mix(hh(i + vec3(0,1,0)), hh(i + vec3(1,1,0)), f.x), f.y),',
    '             mix(mix(hh(i + vec3(0,0,1)), hh(i + vec3(1,0,1)), f.x), mix(hh(i + vec3(0,1,1)), hh(i + vec3(1,1,1)), f.x), f.y), f.z); }'
  ].join('\n');
  function makeRockMat() {
    return new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uFar: { value: 110 }, uSun: { value: new V3() }, uSunCol: { value: new V3(1.2, 1.15, 1.05) } },
      vertexShader: [
        'attribute vec3 aCol; attribute vec4 aInfo; attribute vec4 aSpin;',
        'uniform float uTime; uniform float uFar;',
        'varying vec3 vN; varying vec3 vW; varying vec3 vL; varying vec3 vCol; varying vec4 vInfo;',
        'vec3 rotA(vec3 v, vec3 k, float a){ float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }',
        'void main(){',
        '  float ang = uTime * aSpin.w + aInfo.x * 6.2831;',
        '  vec3 p = rotA(position, aSpin.xyz, ang); vec3 n = rotA(normal, aSpin.xyz, ang);',
        '  mat4 im = mat4(1.0);',
        '  #ifdef USE_INSTANCING',
        '  im = instanceMatrix;',
        '  #endif',
        '  mat4 M = modelMatrix * im;',
        '  vec3 c = (M * vec4(0.0, 0.0, 0.0, 1.0)).xyz;',
        '  float k = 1.0 - smoothstep(uFar * 0.72, uFar, distance(c, cameraPosition));',
        '  vec3 w = (M * vec4(p, 1.0)).xyz; w = c + (w - c) * k;',
        '  vW = w; vL = position; vN = normalize(mat3(M) * n); vCol = aCol; vInfo = aInfo;',
        '  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);',
        '}'].join('\n'),
      fragmentShader: [
        'uniform vec3 uSun; uniform vec3 uSunCol; uniform float uTime;',
        'varying vec3 vN; varying vec3 vW; varying vec3 vL; varying vec3 vCol; varying vec4 vInfo;',
        NOISE,
        'void main(){',
        '  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;',
        '  vec3 L = normalize(uSun - vW), V = normalize(cameraPosition - vW);',
        '  float sd = vInfo.x * 41.0; vec3 q = vL * 2.4 + sd;',
        '  float a = nz(q), b = nz(q * 3.3 + 7.0), c = nz(q * 11.0);',
        '  float tex = a * 0.45 + b * 0.35 + c * 0.2;',
        '  float kind = vInfo.w;',
        '  vec3 alb = vCol * (0.5 + 0.85 * tex);',
        '  if (kind > 1.5 && kind < 2.5) alb = vec3(0.32, 0.31, 0.3) * (0.6 + 0.6 * tex);',          // sällsynt: mörk bas, glittrande kristaller
        '  if (kind > 2.5) alb = vec3(0.05, 0.05, 0.07);',                                          // reliken: svart glas
        '  float dl = dot(N, L); float dif = max(dl, 0.0);',
        '  float head = max(dot(N, V), 0.0);',
        '  vec3 col = alb * (uSunCol * dif * 1.1 + vec3(0.055, 0.06, 0.075) + vec3(0.16, 0.17, 0.19) * head * head + vec3(0.03) * max(-dl, 0.0));',
        '  float spec = pow(max(dot(N, normalize(L + V)), 0.0), 36.0);',
        '  float met = (kind > 0.5 && kind < 1.5) ? 1.0 : (kind > 2.5 ? 1.4 : 0.12);',
        '  col += uSunCol * spec * met * (0.35 + 0.65 * b) * (dif > 0.0 ? 1.0 : 0.0) * 0.8;',
        '  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);',
        '  float icy = smoothstep(0.55, 0.72, dot(vCol, vec3(0.3333)));',                         // is: ljusspridning och glitter
        '  col += alb * icy * (0.3 + 0.5 * rim + 0.3 * max(dl + 0.4, 0.0)) + uSunCol * icy * pow(c, 9.0) * 1.6 * dif;',
        '  col += vec3(0.04, 0.05, 0.07) * rim;',
        '  if (kind > 1.5 && kind < 2.5) {',                                                    // kristallglitter
        '    float g = pow(nz(vL * 9.0 + sd), 7.0) * 9.0; float tw = 0.6 + 0.4 * sin(uTime * 3.0 + c * 20.0);',
        '    col += vCol * g * tw * (0.5 + dif);',
        '    col += vCol * 0.25 * (0.6 + 0.4 * sin(uTime * 2.0));',
        '  }',
        '  if (kind > 2.5) {',                                                                    // relikens runor
        '    float ln = abs(fract(vL.x * 3.0 + nz(vL * 2.0 + uTime * 0.15) * 1.5) - 0.5);',
        '    float ln2 = abs(fract(vL.z * 5.0 - uTime * 0.2) - 0.5);',
        '    float r = (1.0 - smoothstep(0.0, 0.05, ln)) + (1.0 - smoothstep(0.0, 0.03, ln2)) * 0.5;',
        '    col += vec3(0.75, 0.5, 1.4) * r * (0.7 + 0.3 * sin(uTime * 2.3));',
        '  }',
        '  if (kind > 3.5) {',                                                                    // främmande plåt: svaga ledningsbanor
        '    float tr = 1.0 - smoothstep(0.0, 0.04, abs(fract(vL.x * 4.0 + floor(vL.z * 3.0) * 0.37) - 0.5));',
        '    col += vec3(0.2, 0.75, 1.0) * tr * step(0.55, nz(vL * 3.0 + sd)) * 0.6;',
        '  }',
        '  float cr = vInfo.y;',                                                                  // sprickor som glöder
        '  if (cr > 0.001) {',
        '    float r1 = abs(nz(vL * 3.2 + sd * 1.7) - 0.5), r2 = abs(nz(vL * 7.0 - sd) - 0.5);',
        '    float line = (1.0 - smoothstep(0.0, 0.012 + 0.05 * cr, r1)) + (1.0 - smoothstep(0.0, 0.008 + 0.03 * cr, r2)) * step(0.4, cr);',
        '    col += vec3(1.8, 0.62, 0.16) * line * min(1.0, cr * 1.6) * (0.75 + 0.25 * sin(uTime * 17.0 + sd));',
        '  }',
        '  float hl = vInfo.z;',                                                                  // markerad: kall kantglöd
        '  col += vec3(0.25, 0.75, 1.0) * rim * hl * 0.9;',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'].join('\n')
    });
  }
  function makeFxMat() {
    return new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 300 } },
      vertexShader: [
        'attribute vec3 aColor; attribute float aSize; varying vec3 vC;',
        'uniform float uScale;',
        'void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vC = aColor;',
        '  gl_PointSize = aSize > 0.0 ? clamp(aSize * uScale / max(-mv.z, 0.5), 1.5, 48.0) : 0.0;',
        '  gl_Position = projectionMatrix * mv; }'].join('\n'),
      fragmentShader: [
        'varying vec3 vC;',
        'void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0; if (r > 1.0) discard;',
        '  float a = exp(-r * r * 4.0) + 0.6 * exp(-r * r * 30.0);',
        '  gl_FragColor = vec4(vC * a, 1.0); }'].join('\n'),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    });
  }
  function makeBeamMat() {
    return new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uHeat: { value: 0 }, uLen: { value: 10 }, uOn: { value: 0 } },
      vertexShader: [
        'varying vec3 vN; varying vec3 vV; varying float vY;',
        'void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); vY = position.y;',
        '  gl_Position = projectionMatrix * viewMatrix * w; }'].join('\n'),
      fragmentShader: [
        'uniform float uTime, uHeat, uLen, uOn; varying vec3 vN; varying vec3 vV; varying float vY;',
        'void main(){',
        '  float f = abs(dot(normalize(vN), vV));',
        '  float core = pow(f, 6.0), glow = pow(f, 1.6);',
        '  float pulse = 0.75 + 0.25 * sin(vY * uLen * 0.9 - uTime * 40.0);',
        '  float ends = smoothstep(0.0, 0.03, vY) * (0.6 + 0.4 * smoothstep(1.0, 0.9, vY));',
        '  vec3 cool = vec3(0.45, 0.9, 1.6), hot = vec3(1.8, 0.7, 0.25);',
        '  vec3 c = mix(cool, hot, uHeat);',
        '  vec3 col = (c * glow * 0.7 * pulse + vec3(1.4) * core) * ends * uOn;',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'].join('\n'),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
  }

  // ============================================================== stenpool
  var NV = 4, CAPV = LOW ? 70 : 130, meshes = [], cnt = [0, 0, 0, 0], byIdx = [[], [], [], []], aCol = [], aInfo = [], aSpin = [];
  var ROCKS = [], freeRocks = [], live = [];          // live: lista med levande stenar
  var CELL = 40, RADC = LOW ? 2.4 : 3.1, FAR = RADC * CELL, OFFS = [];
  var cellStamp = new Map(), stamp = 0, mined = new Set(), relicRock = null;
  function mkRock() { return { alive: false, v: 0, idx: -1, pos: new V3(), q: new THREE.Quaternion(), st: new V3(1, 1, 1), vel: new V3(), s0: 1, s: 1, cls: 'C', f: null, kg: 0, kgMax: 1, rare: false, relic: false, cell: -1, id: -1, dyn: false, crack: 0, hl: 0, seed: 0, chunk: 0, cracked: 0, r: 1, kind: 0 }; }
  function buildPool() {
    var dt = LOW ? 2 : 3, geos = [lumpy(1, dt, 1, 0.85, 0.95), lumpy(2, dt, 1.25, 0.7, 0.8), lumpy(3, dt, 0.95, 0.95, 0.9), shard()];
    rockMat = makeRockMat();
    for (var v = 0; v < NV; v++) {
      var m = new THREE.InstancedMesh(geos[v], rockMat, CAPV);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      aCol[v] = new THREE.InstancedBufferAttribute(new Float32Array(CAPV * 3), 3); aCol[v].setUsage(THREE.DynamicDrawUsage);
      aInfo[v] = new THREE.InstancedBufferAttribute(new Float32Array(CAPV * 4), 4); aInfo[v].setUsage(THREE.DynamicDrawUsage);
      aSpin[v] = new THREE.InstancedBufferAttribute(new Float32Array(CAPV * 4), 4); aSpin[v].setUsage(THREE.DynamicDrawUsage);
      geos[v].setAttribute('aCol', aCol[v]); geos[v].setAttribute('aInfo', aInfo[v]); geos[v].setAttribute('aSpin', aSpin[v]);
      m.count = 0; m.frustumCulled = false; m.visible = false; m.name = 'mining-rocks-' + v;
      HR.scene.add(m); meshes.push(m);
    }
    var total = CAPV * NV + 8;
    for (var i = 0; i < total; i++) { var r = mkRock(); ROCKS.push(r); freeRocks.push(r); }
    // rutnätets grannceller, närmast först
    var R = Math.ceil(RADC);
    for (var x = -R; x <= R; x++) for (var y = -R; y <= R; y++) for (var z = -R; z <= R; z++) { var d = Math.sqrt(x * x + y * y + z * z); if (d <= RADC + 0.5) OFFS.push([x, y, z, d]); }
    OFFS.sort(function (a, b) { return a[3] - b[3]; });
  }
  function writeMatrix(r) {
    tmpA.copy(r.st).multiplyScalar(r.s); tmpM.compose(r.pos, r.q, tmpA);
    tmpM.toArray(meshes[r.v].instanceMatrix.array, r.idx * 16); meshes[r.v].instanceMatrix.needsUpdate = true;
  }
  function writeInfo(r) { var a = aInfo[r.v].array, o = r.idx * 4; a[o] = r.seed; a[o + 1] = r.crack; a[o + 2] = r.hl; a[o + 3] = r.kind; aInfo[r.v].needsUpdate = true; }
  function spawnRock(f, pos, s, cls, rnd, opts) {
    opts = opts || {};
    var v = opts.v != null ? opts.v : (f.shard ? (rnd() < 0.8 ? 3 : 2) : Math.floor(rnd() * 3));
    if (cnt[v] >= CAPV || !freeRocks.length) return null;
    var r = freeRocks.pop(), C = CLASSES[cls];
    r.alive = true; r.v = v; r.idx = cnt[v]++; byIdx[v][r.idx] = r; live.push(r);
    r.pos.copy(pos); r.s0 = r.s = s; r.cls = cls; r.f = f; r.rare = !!opts.rare; r.relic = !!opts.relic; r.cell = opts.cell != null ? opts.cell : -1; r.id = opts.id != null ? opts.id : -1;
    r.dyn = !!opts.dyn; r.vel.set(0, 0, 0); r.crack = 0; r.hl = 0; r.chunk = 0; r.cracked = 0; r.seed = rnd();
    tmpA.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1); if (tmpA.lengthSq() < 1e-4) tmpA.set(0, 1, 0); tmpA.normalize();
    r.q.setFromAxisAngle(tmpA, rnd() * 6.283);
    r.st.set(1, 0.75 + rnd() * 0.35, 0.8 + rnd() * 0.3);
    r.r = s * Math.max(r.st.x, r.st.y, r.st.z) * (v === 3 ? 1.1 : 1.15);
    r.kgMax = r.kg = opts.kg || Math.min(64, Math.max(3, Math.round((f.id === 'rings' ? 9 : 8) * Math.pow(s, 1.3) + 2)));
    r.kind = r.relic ? 3 : r.rare ? 2 : (v === 3 ? 4 : C.metal);
    var ca = aCol[v].array, o3 = r.idx * 3, base = r.rare ? (RARES[f.id] && RARES[f.id].glint || [1, 1, 1]) : C.col, tint = 0.85 + rnd() * 0.3;
    if (r.relic) base = [0.8, 0.55, 1.4];
    ca[o3] = base[0] * tint; ca[o3 + 1] = base[1] * (0.92 + rnd() * 0.16) * tint; ca[o3 + 2] = base[2] * tint; aCol[v].needsUpdate = true;
    var sa = aSpin[v].array, o4 = r.idx * 4;
    tmpA.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1); if (tmpA.lengthSq() < 1e-4) tmpA.set(0, 1, 0); tmpA.normalize();
    sa[o4] = tmpA.x; sa[o4 + 1] = tmpA.y; sa[o4 + 2] = tmpA.z; sa[o4 + 3] = (rnd() - 0.5) * (0.5 / Math.max(0.6, s)) * (r.dyn ? 4 : 1); aSpin[v].needsUpdate = true;
    writeMatrix(r); writeInfo(r);
    meshes[v].count = cnt[v]; meshes[v].visible = true;
    return r;
  }
  function freeRock(r) {
    if (!r || !r.alive) return;
    var v = r.v, j = r.idx, last = cnt[v] - 1;
    if (j !== last) {
      var L = byIdx[v][last], m = meshes[v].instanceMatrix.array, k;
      for (k = 0; k < 16; k++) m[j * 16 + k] = m[last * 16 + k];
      var c = aCol[v].array, inf = aInfo[v].array, sp = aSpin[v].array;
      for (k = 0; k < 3; k++) c[j * 3 + k] = c[last * 3 + k];
      for (k = 0; k < 4; k++) { inf[j * 4 + k] = inf[last * 4 + k]; sp[j * 4 + k] = sp[last * 4 + k]; }
      byIdx[v][j] = L; L.idx = j;
      meshes[v].instanceMatrix.needsUpdate = true; aCol[v].needsUpdate = true; aInfo[v].needsUpdate = true; aSpin[v].needsUpdate = true;
    }
    byIdx[v][last] = null; cnt[v]--; meshes[v].count = cnt[v]; if (!cnt[v]) meshes[v].visible = false;
    r.alive = false; r.idx = -1;
    var li = live.indexOf(r); if (li >= 0) { live[li] = live[live.length - 1]; live.pop(); }
    if (r === relicRock) relicRock = null;
    if (target === r) setTarget(null);
    if (cand === r) cand = null;
    freeRocks.push(r);
  }
  function keyOf(ix, iy, iz) { return ((ix + 2048) * 4096 + (iy + 2048)) * 4096 + (iz + 2048); }
  var cellRng = { s: 1 };
  function crand() { var s = cellRng.s = (cellRng.s + 0x6D2B79F5) | 0, t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  function classFor(f, p, rnd) {
    if (f.id === 'rings') return 'I';
    if (f.id === 'kuiper') return 'K';
    if (f.id === 'skarv') return 'X';
    // bältet: S-typer dominerar inre delen, C-typer den yttre (riktigt mönster), M-typer få
    var rx = Math.sqrt((p.x - f.c.x) * (p.x - f.c.x) + (p.z - f.c.z) * (p.z - f.c.z)), t = U.clamp((rx - (f.R - f.hw)) / (2 * f.hw), 0, 1);
    var u = rnd(), pm = 0.08, ps = U.lerp(0.45, 0.08, t);
    return u < pm ? 'M' : u < pm + ps ? 'S' : 'C';
  }
  function spawnCell(ix, iy, iz, key) {
    cellRng.s = (key % 2147483647) | 0 || 1; crand(); crand();
    for (var k = 0; k < 8; k++) {
      var px = (ix + crand()) * CELL, py = (iy + crand()) * CELL, pz = (iz + crand()) * CELL, a = crand(), sz = crand(), rr = crand();
      tmpB.set(px, py, pz);
      var d = density(tmpB, fOut), f = fOut.f; if (!f || a > d * f.fill) continue;
      var id = key * 8 + k; if (mined.has(id)) continue;
      if (f.kind === 'ring') tmpB.addScaledVector(f.n, -fOut.h * 0.97);          // plattas till ett tunt lager
      var s;
      if (f.id === 'rings') s = 0.3 + 1.5 * sz * sz * sz;
      else if (f.id === 'kuiper') s = 0.8 + 4.5 * sz * sz * sz + (sz > 0.985 ? 5 : 0);
      else if (f.id === 'skarv') s = 0.7 + 2.6 * sz * sz;
      else s = 0.6 + 3.8 * sz * sz * sz + (sz > 0.98 ? 6 : 0);
      var rare = rr < (LOW ? 0.02 : 0.015) && !!RARES[f.id];
      if (rare) s = Math.max(s, 1.4);
      var cls = rare ? RARES[f.id].cls : classFor(f, tmpB, crand);
      spawnRock(f, tmpB, s, cls, crand, { cell: key, id: id, rare: rare, kg: rare ? Math.round(10 + s * 6) : 0 });
    }
  }
  var gridT = 0, lastCell = NaN;
  function updateGrid(force) {
    var P = HR.player.position, ix = Math.floor(P.x / CELL), iy = Math.floor(P.y / CELL), iz = Math.floor(P.z / CELL), ck = keyOf(ix, iy, iz);
    if (!force && ck === lastCell) return; lastCell = ck; stamp++;
    for (var i = 0; i < OFFS.length; i++) {
      var o = OFFS[i], k = keyOf(ix + o[0], iy + o[1], iz + o[2]);
      if (!cellStamp.has(k)) spawnCell(ix + o[0], iy + o[1], iz + o[2], k);
      cellStamp.set(k, stamp);
    }
    cellStamp.forEach(function (st, k) { if (st !== stamp) cellStamp.delete(k); });
    for (var j = live.length - 1; j >= 0; j--) {
      var r = live[j]; if (r.dyn || r.relic || r === target) continue;
      if (cellStamp.get(r.cell) !== stamp) freeRock(r);
    }
    if (mined.size > 3000) mined.clear();
  }
  function clearAll() { for (var j = live.length - 1; j >= 0; j--) freeRock(live[j]); cellStamp.clear(); lastCell = NaN; }

  // ============================================================== partiklar (gnistor, bitar, nedslagsglöd)
  var NP = LOW ? 110 : 200, fx = null, fxPos, fxCol, fxSize, pv = [], pl = new Float32Array(NP), pk = new Uint8Array(NP), pItem = [], pN = new Float32Array(NP), pT = new Float32Array(NP), pNext = 0, fxLive = 0;
  var ITEMCOL = { 'water-ice': [0.5, 0.85, 1.4], 'carbon': [0.9, 0.85, 0.8], 'silicon': [0.75, 0.9, 1.2], 'iron-nickel': [1.3, 1.0, 0.65], 'copper': [1.5, 0.7, 0.35], 'titanium': [0.95, 1.0, 1.25],
    'rare-earths': [1.1, 0.6, 1.3], 'deuterium': [0.6, 0.7, 1.6], 'credits': [1.6, 1.35, 0.5], 'signal-crystal': [0.9, 0.5, 1.7], 'data-core': [0.4, 1.5, 1.1], 'exotic-matter': [1.6, 0.4, 1.2] };
  function buildFx() {
    var g = new THREE.BufferGeometry();
    fxPos = new THREE.BufferAttribute(new Float32Array(NP * 3), 3); fxCol = new THREE.BufferAttribute(new Float32Array(NP * 3), 3); fxSize = new THREE.BufferAttribute(new Float32Array(NP), 1);
    fxPos.setUsage(THREE.DynamicDrawUsage); fxCol.setUsage(THREE.DynamicDrawUsage); fxSize.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', fxPos); g.setAttribute('aColor', fxCol); g.setAttribute('aSize', fxSize);
    fxMat = makeFxMat(); fx = new THREE.Points(g, fxMat); fx.frustumCulled = false; fx.renderOrder = 6; fx.visible = false; HR.scene.add(fx);
    for (var i = 0; i < NP; i++) { pv.push(new V3()); pItem.push(null); }
  }
  function particle(kind, p, vel, col, size, life, item, n) {
    var i = pNext; pNext = (pNext + 1) % NP;
    if (pk[i] === 2 && pItem[i]) collect(i);        // ringbufferten skriver över en bit: räkna in den först
    pk[i] = kind; pl[i] = life; pT[i] = 0; pItem[i] = item || null; pN[i] = n || 0; pv[i].copy(vel);
    fxPos.array[i * 3] = p.x; fxPos.array[i * 3 + 1] = p.y; fxPos.array[i * 3 + 2] = p.z;
    fxCol.array[i * 3] = col[0]; fxCol.array[i * 3 + 1] = col[1]; fxCol.array[i * 3 + 2] = col[2]; fxSize.array[i] = size;
    fxLive = 1;
  }
  var shipPt = new V3();
  function updateFx(dt) {
    if (!fxLive) { if (fx.visible) fx.visible = false; return; }
    var any = 0, a = fxPos.array, P = HR.player;
    shipPt.set(0, -1.6, -2.5).applyQuaternion(P.quaternion).add(P.position);
    for (var i = 0; i < NP; i++) {
      var k = pk[i]; if (!k) continue; any = 1; pT[i] += dt;
      var o = i * 3, x = a[o], y = a[o + 1], z = a[o + 2], v = pv[i];
      if (k === 2) {     // bit som flyger till skeppet (zon-styrd målsökning)
        var dx = shipPt.x - x, dy = shipPt.y - y, dz = shipPt.z - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        var pull = Math.min(1, pT[i] / 0.6), spd = 25 + 60 * pull + P.speed;
        v.x = U.damp(v.x, dx / d * spd, 2 + 6 * pull, dt); v.y = U.damp(v.y, dy / d * spd, 2 + 6 * pull, dt); v.z = U.damp(v.z, dz / d * spd, 2 + 6 * pull, dt);
        if (d < 2.2 || pT[i] > 4) { collect(i); continue; }
        fxSize.array[i] = 0.32 + 0.1 * Math.sin(pT[i] * 18);
      } else {
        pl[i] -= dt; if (pl[i] <= 0) { pk[i] = 0; fxSize.array[i] = 0; continue; }
        if (k === 1) { v.multiplyScalar(Math.exp(-1.5 * dt)); fxSize.array[i] *= Math.exp(-2.2 * dt); }
        if (k === 3) fxSize.array[i] = pl[i] > 0 ? fxSize.array[i] * Math.exp(-14 * dt) : 0;
      }
      a[o] = x + v.x * dt; a[o + 1] = y + v.y * dt; a[o + 2] = z + v.z * dt;
    }
    fxPos.needsUpdate = true; fxSize.needsUpdate = true; fxCol.needsUpdate = true;
    fx.visible = !!any; fxLive = any;
  }
  function spawnPickup(from, item, n) {
    tmpC.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(14);
    particle(2, from, tmpC, ITEMCOL[item] || [1, 1, 1], 1, 9, item, n);
  }

  // ============================================================== inventarie
  var gain = {}, gainT = 0, fullT = 0;
  function collect(i) {
    var item = pItem[i], n = pN[i]; pk[i] = 0; fxSize.array[i] = 0; pItem[i] = null; if (!item || !n) return;
    var added = n;
    try {
      if (HR.inv && HR.inv.add) { var over = HR.inv.add(item, n, { silent: true }) || 0; added = n - over; if (over > 0) cargoFull(); }
    } catch (e) { fail('inv', e); }
    if (added > 0) {
      gain[item] = (gain[item] || 0) + added; gainT = gainT || 1.2;
      SV.total[item] = (SV.total[item] || 0) + added; saveDirty = true;
      emit('mine:yield', { item: item, n: added, field: curField ? curField.id : null, cls: lastCls });
      sfx('pick');
    }
  }
  function cargoFull() {
    if (fullT > 0) return; fullT = 12;
    toast('Lastrummet är fullt – resten av malmen flyter bort.', 'warn');
    tellOnce('full', 'Lastrummet är fullt. Bygg ett större lastrum i verkstaden, eller lämna råvaror på ett gruvkontrakt vid en uppdragstavla.', 'warn');
  }
  function itemName(id) { try { if (HR.inv && HR.inv.name) return HR.inv.name(id); } catch (e) {} return id; }
  function unitOf(id) { try { var r = HR.data.tech && HR.data.tech.fn && HR.data.tech.fn.resource(id); if (r && r.unit) return r.unit; } catch (e) {} return 'kg'; }
  function flushGain(dt) {
    if (!gainT) return; gainT -= dt; if (gainT > 0) return; gainT = 0;
    var parts = [];
    for (var k in gain) { if (gain[k] > 0) parts.push('+' + Math.round(gain[k]) + ' ' + unitOf(k) + ' ' + itemName(k)); gain[k] = 0; }
    if (parts.length) toast(parts.join(' · '), 'ok');
  }
  function pickYield(cls) {
    var y = CLASSES[cls].yields, u = Math.random(), acc = 0;
    for (var i = 0; i < y.length; i++) { acc += y[i][1]; if (u <= acc) return y[i][0]; }
    return y[0][0];
  }

  // ============================================================== ljud (egen liten Web Audio)
  var AC = null, master = null, noiseBuf = null, hum = null, pickT = 0;
  function muted() { try { return !!(HR.audio && HR.audio.muted && HR.audio.muted()); } catch (e) { return false; } }
  function vol() { var v = 1; try { if (HR.settings && HR.settings.get) { var x = HR.settings.get('volEffects'); if (x != null && isFinite(x)) v = x * x; } } catch (e) {} return v; }
  function ac() {
    if (muted()) return null;
    if (!AC) {
      try {
        var C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
        AC = new C(); master = AC.createGain(); master.gain.value = 0.55; master.connect(AC.destination);
        noiseBuf = AC.createBuffer(1, Math.floor(AC.sampleRate * 0.6), AC.sampleRate);
        var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      } catch (e) { AC = null; return null; }
    }
    if (AC.state === 'suspended') { try { AC.resume(); } catch (e) {} }
    master.gain.value = 0.55 * vol();
    return AC;
  }
  function humStart() {
    var c = ac(); if (!c || hum) return;
    try {
      var t = c.currentTime, g = c.createGain(), lp = c.createBiquadFilter(), o1 = c.createOscillator(), o2 = c.createOscillator(), o3 = c.createOscillator(), lfo = c.createOscillator(), lg = c.createGain();
      o1.type = 'sawtooth'; o2.type = 'sawtooth'; o3.type = 'sine'; o1.frequency.value = 96; o2.frequency.value = 96.8; o3.frequency.value = 192;
      lp.type = 'lowpass'; lp.frequency.value = 700; lp.Q.value = 5;
      lfo.frequency.value = 7; lg.gain.value = 140; lfo.connect(lg); lg.connect(lp.frequency);
      o1.connect(lp); o2.connect(lp); o3.connect(lp); lp.connect(g); g.connect(master);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.08);
      [o1, o2, o3, lfo].forEach(function (o) { o.start(t); });
      hum = { g: g, lp: lp, o: [o1, o2, o3, lfo] };
    } catch (e) { hum = null; }
  }
  function humSet(heat) {
    if (!hum || !AC) return;
    if (muted()) { hum.g.gain.value = 0; return; }
    var t = AC.currentTime;
    hum.o[0].frequency.setTargetAtTime(96 + heat * 60, t, 0.1); hum.o[1].frequency.setTargetAtTime(96.8 + heat * 61, t, 0.1); hum.o[2].frequency.setTargetAtTime(192 + heat * 120, t, 0.1);
    hum.lp.frequency.setTargetAtTime(700 + heat * 1400, t, 0.1);
  }
  function humStop() {
    if (!hum || !AC) { hum = null; return; }
    var h = hum, t = AC.currentTime; hum = null;
    try { h.g.gain.cancelScheduledValues(t); h.g.gain.setTargetAtTime(0, t, 0.05); h.o.forEach(function (o) { o.stop(t + 0.3); }); } catch (e) {}
  }
  function sfx(kind) {
    var c = ac(); if (!c) return;
    try {
      var t = c.currentTime, g, o;
      if (kind === 'pick') {
        if (pickT > 0) return; pickT = 0.07;
        o = c.createOscillator(); g = c.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(880 + Math.random() * 300, t); o.frequency.exponentialRampToValueAtTime(1500, t + 0.08);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
        o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.14); return;
      }
      if (kind === 'heat') {
        o = c.createOscillator(); g = c.createGain(); o.type = 'square'; o.frequency.setValueAtTime(420, t); o.frequency.setValueAtTime(320, t + 0.12);
        g.gain.setValueAtTime(0.04, t); g.gain.setValueAtTime(0.0001, t + 0.24); o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.26); return;
      }
      // spricka / krossa: brus genom bandpass + dov duns
      var big = kind === 'break', n = c.createBufferSource(), bp = c.createBiquadFilter(); g = c.createGain();
      n.buffer = noiseBuf; bp.type = 'bandpass'; bp.frequency.value = big ? 700 : 1500; bp.Q.value = big ? 0.8 : 2.5;
      g.gain.setValueAtTime(big ? 0.5 : 0.3, t); g.gain.exponentialRampToValueAtTime(0.0001, t + (big ? 0.5 : 0.18));
      n.connect(bp); bp.connect(g); g.connect(master); n.start(t); n.stop(t + 0.55);
      o = c.createOscillator(); var g2 = c.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(big ? 90 : 140, t); o.frequency.exponentialRampToValueAtTime(big ? 35 : 60, t + 0.3);
      g2.gain.setValueAtTime(big ? 0.45 : 0.18, t); g2.gain.exponentialRampToValueAtTime(0.0001, t + (big ? 0.45 : 0.2));
      o.connect(g2); g2.connect(master); o.start(t); o.stop(t + 0.5);
      if (kind === 'rare') {
        [660, 990, 1320].forEach(function (f, i) { var oo = c.createOscillator(), gg = c.createGain(); oo.type = 'triangle'; oo.frequency.value = f; gg.gain.setValueAtTime(0.0001, t + i * 0.09); gg.gain.exponentialRampToValueAtTime(0.06, t + i * 0.09 + 0.02); gg.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.09 + 0.6); oo.connect(gg); gg.connect(master); oo.start(t + i * 0.09); oo.stop(t + i * 0.09 + 0.65); });
      }
    } catch (e) {}
  }

  // ============================================================== sikte och brytning
  var target = null, cand = null, holdKey = false, holdBtn = false, holdApi = false, beaming = false, heat = 0, over = false, curField = null, lastCls = null;
  var RANGE = 95, MAXSPD = 75, HEAT_UP = 0.21, HEAT_DN = 0.32, RATE = 6.5;
  var blocked = '', candT = 0, beam = null, beamGlowT = 0, sparkT = 0;
  var camFwd = new V3(), beamFrom = new V3(), hitPt = new V3(), ndc = new V3();
  function setTarget(r) {
    if (target === r) return;
    if (target && target.alive) { target.hl = 0; writeInfo(target); }
    target = r;
    if (r) {
      r.hl = 1; writeInfo(r); lastCls = r.cls;
      explainClass(r);
    }
    cardKey = '';
  }
  function explainClass(r) {
    var C = CLASSES[r.cls];
    if (r.relic) return;
    if (r.rare) { var R = RARES[r.f.id]; if (R) tellOnce('rare:' + R.id, 'Skannern hittar något ovanligt: ' + R.name.toLowerCase() + '. ' + (R.real ? '' : 'Det är påhitt. ') + 'Bryt den – den är värd mer.', 'ok'); return; }
    if (!SV.told['cls:' + r.cls]) {
      tellOnce('cls:' + r.cls, C.say, C.real ? 'science' : 'alien');
      try { HR.discover('mine:class-' + r.cls.toLowerCase(), { title: C.long, text: C.say, kind: 'asteroid', real: C.real, points: 15 }); } catch (e) {}
    }
  }
  function rockScore(r, maxCos) {
    tmpA.copy(r.pos).sub(HR.camera.position); var d = tmpA.length(); if (d - r.r > RANGE || d < 0.01) return -1;
    var c = tmpA.dot(camFwd) / d; if (c < maxCos) return -1;
    return c * 2 - d / RANGE * 0.6 + Math.min(r.r / Math.max(d, 1), 0.3) * 1.5;   // nära siktet, nära skeppet, stor på skärmen
  }
  function bestInFront(maxCos) {
    var best = null, bs = -1;
    for (var i = 0; i < live.length; i++) { var r = live[i], s = rockScore(r, maxCos); if (s > bs) { bs = s; best = r; } }
    return best;
  }
  function aim() {
    camFwd.set(0, 0, -1).applyQuaternion(HR.camera.quaternion);
    var r = bestInFront(Math.cos(0.6));
    if (r) { setTarget(r); sfx('pick'); return true; }
    toast(curField ? 'Ingen sten inom räckhåll framför nosen.' : 'Inget gruvfält här.', 'warn'); return false;
  }
  function onTap(p) {
    if (!curField || S().mode !== 'flight' || !p || p.x == null) return;
    var cam = HR.camera, best = null, bd = 1e9, h = HR.view.h, foc = h / (2 * Math.tan(cam.fov * Math.PI / 360));
    for (var i = 0; i < live.length; i++) {
      var r = live[i]; ndc.copy(r.pos).applyMatrix4(cam.matrixWorldInverse); if (ndc.z > -0.5) continue; var dist = -ndc.z;
      if (dist > RANGE * 1.6) continue;
      ndc.applyMatrix4(cam.projectionMatrix);
      var x = (ndc.x * 0.5 + 0.5) * HR.view.w, y = (-ndc.y * 0.5 + 0.5) * h, pr = Math.max(26, r.r / dist * foc * 1.2), d = Math.hypot(x - p.x, y - p.y);
      if (d < pr && d / pr + dist / 400 < bd) { bd = d / pr + dist / 400; best = r; }
    }
    if (best) { setTarget(best); sfx('pick'); }
  }

  function startBeam() {
    if (beaming) return; beaming = true; humStart();
    emit('mine:start', { field: curField ? curField.id : null, cls: target ? target.cls : null });
    tellOnce('first-beam', 'Gruvstrålen värmer stenen tills den spricker. Håll koll på värmemätaren – släpp innan lasern överhettas, så kyls den.', 'info');
  }
  function stopBeam(reason) {
    if (!beaming) return; beaming = false; humStop();
    emit('mine:stop', { field: curField ? curField.id : null, reason: reason || 'release' });
  }
  function holding() { return holdKey || holdBtn || holdApi; }

  function mineStep(dt, t) {
    var want = holding() && S().mode === 'flight' && S().control && !S().modal && !!curField;
    blocked = '';
    if (want && !target) {
      camFwd.set(0, 0, -1).applyQuaternion(HR.camera.quaternion);
      var r0 = bestInFront(Math.cos(0.35)); if (r0) setTarget(r0); else blocked = 'Ingen sten i siktet';
    }
    var r = target, ok = want && !!r && !over;
    if (want && over) blocked = 'Lasern kyls';
    if (r) {
      tmpA.copy(r.pos).sub(HR.camera.position); var d = tmpA.length();
      camFwd.set(0, 0, -1).applyQuaternion(HR.camera.quaternion);
      if (d - r.r > RANGE * 1.5) { setTarget(null); r = null; ok = false; }
      else if (ok) {
        if (d - r.r > RANGE) { ok = false; blocked = 'För långt bort'; }
        else if (tmpA.dot(camFwd) / d < 0.55) { ok = false; blocked = 'Vänd nosen mot stenen'; }
        else if (HR.player.speed > MAXSPD) { ok = false; blocked = 'Bromsa – för hög fart'; }
      }
    }
    if (ok) startBeam(); else stopBeam(over ? 'heat' : 'release');
    // värme
    if (beaming) {
      heat += dt * HEAT_UP;
      if (heat >= 1) {
        heat = 1; over = true; stopBeam('heat'); sfx('heat');
        toast('Gruvlasern är överhettad – släpp och låt den kylas.', 'warn');
        tellOnce('heat', 'Överhettad! Lasern stänger av sig tills den svalnat till ungefär en tredjedel. Korta skurar är effektivast.', 'warn');
      }
    } else { heat = Math.max(0, heat - dt * HEAT_DN * (over ? 0.85 : 1)); if (over && heat < 0.35) over = false; }
    humSet(heat);
    // själva brytningen
    if (beaming && target) {
      r = target;
      var bonus = 1; try { if (HR.inv && HR.inv.hasItem && HR.inv.hasItem('gruvlaser')) bonus = 1.25; } catch (e) {}
      var dk = Math.min(r.kg, RATE * bonus * dt * (r.relic ? 0.5 : 1));
      r.kg -= dk; r.chunk += dk;
      // träffpunkt på stenens yta, mot skeppet
      hitPt.copy(HR.camera.position).sub(r.pos).normalize().multiplyScalar(r.r * 0.8 * (r.s / r.s0) ).add(r.pos);
      var per = r.rare || r.relic ? 4 : 3;
      while (r.chunk >= per && !r.rare && !r.relic) { r.chunk -= per; spawnPickup(hitPt, pickYield(r.cls), per); }
      var left = r.kg / r.kgMax;
      r.crack = 1 - left; r.s = r.s0 * (0.5 + 0.5 * Math.pow(left, 0.6)); writeMatrix(r); writeInfo(r);
      var stage = r.crack > 0.66 ? 2 : r.crack > 0.33 ? 1 : 0;
      if (stage > r.cracked) { r.cracked = stage; sfx('crack'); HR.post.params.shake = Math.max(HR.post.params.shake || 0, 0.25); emit('mine:crack', { field: r.f.id, cls: r.cls, rare: r.rare }); }
      sparkT -= dt;
      while (sparkT < 0) {
        sparkT += LOW ? 0.06 : 0.035;
        tmpC.copy(hitPt).sub(r.pos).normalize().multiplyScalar(6 + Math.random() * 10).add(tmpB.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(12));
        particle(1, hitPt, tmpC, heat > 0.6 ? [1.6, 0.7, 0.25] : [1.5, 1.0, 0.5], 0.1 + Math.random() * 0.12, 0.35 + Math.random() * 0.35);
      }
      beamGlowT -= dt; if (beamGlowT < 0) { beamGlowT = 0.05; particle(3, hitPt, tmpC.set(0, 0, 0), heat > 0.6 ? [1.8, 0.8, 0.3] : [0.9, 1.4, 1.9], 1.2 + r.r * 0.25, 0.06); }
      if (r.kg <= 0.001) breakRock(r);
    }
  }
  function breakRock(r) {
    var f = r.f, pos = tmpD.copy(r.pos), cls = r.cls, s0 = r.s0, rare = r.rare, relic = r.relic, v = r.v;
    sfx(rare || relic ? 'rare' : 'break');
    HR.post.params.shake = Math.max(HR.post.params.shake || 0, 0.6);
    if (r.id >= 0) mined.add(r.id);
    SV.rocks++; saveDirty = true;
    // burst av gnistor
    for (var i = 0; i < (LOW ? 14 : 26); i++) {
      tmpC.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(8 + Math.random() * 18);
      particle(1, pos, tmpC, [1.6, 0.8, 0.35], 0.18 + Math.random() * 0.22, 0.6 + Math.random() * 0.6);
    }
    var keep = new V3().copy(pos);      // (bara vid krossning, inte per bildruta)
    freeRock(r);
    if (relic) { relicFound(keep); return; }
    if (rare) { rareFound(f, keep); return; }
    // krossbonus: rest-chunk + en bit extra
    spawnPickup(keep, pickYield(cls), 2);
    // fragment
    if (s0 > 1.1) {
      var n = s0 > 3 ? 3 + (Math.random() < 0.5 ? 1 : 0) : 2;
      for (var k = 0; k < n; k++) {
        tmpB.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
        tmpC.copy(keep).addScaledVector(tmpB, s0 * 0.45);
        var fr = spawnRock(f, tmpC, s0 * (0.28 + Math.random() * 0.14), cls, Math.random, { dyn: true, v: v, kg: Math.max(3, Math.round(s0 * 2.2)) });
        if (fr) fr.vel.copy(tmpB).multiplyScalar(2.5 + Math.random() * 4);
      }
    }
    emit('mine:crack', { field: f.id, cls: cls, rare: false, broken: true });
    if (SV.rocks === 1) say('Stenen sprack! Bitarna flyger in i lastrummet, och fragmenten går också att bryta.', { tone: 'ok', key: 'mining:firstbreak' });
  }
  function rareFound(f, pos) {
    var R = RARES[f.id]; if (!R) return;
    for (var i = 0; i < R.reward.length; i++) {
      var it = R.reward[i], n = it[1], parts = Math.min(4, Math.max(1, Math.ceil(n / 6)));
      for (var k = 0; k < parts; k++) spawnPickup(pos, it[0], Math.ceil(n / parts));
    }
    SV.rare[R.id] = (SV.rare[R.id] || 0) + 1; saveDirty = true;
    var first = false;
    try { first = HR.discover('mine:' + R.id, { title: R.name, text: R.text, kind: 'mineral', real: R.real, points: 60 }); } catch (e) {}
    say(R.text, { tone: R.real ? 'science' : 'alien', key: first ? 'mining:rarefind:' + R.id : null });
    emit('mine:rare', { id: R.id, field: f.id });
  }
  function relicFound(pos) {
    SV.relic = true; saveDirty = true; persist();
    for (var i = 0; i < RELIC.reward.length; i++) for (var k = 0; k < RELIC.reward[i][1]; k++) spawnPickup(pos, RELIC.reward[i][0], 1);
    try { HR.discover('mine:relic', { title: RELIC.name, text: RELIC.text, kind: 'relic', real: false, points: 250 }); } catch (e) {}
    try { if (HR.flags && HR.flags.set) HR.flags.set('mining:relic', true); } catch (e) {}
    try { if (HR.build && HR.build.unlock) HR.build.unlock('discover:mine:relic'); } catch (e) {}
    emit('mine:relic', {});
    say('Reliken är påhitt, men den känns verklig. ' + RELIC.text.replace(/^Påhitt: /, '') + ' Prova hyperrealmen (H) – kanske är det där dörren finns.', { tone: 'alien', key: 'mining:relic', priority: 2 });
    try {
      HR.ui.modal({ title: RELIC.name, build: function (b) {
        b.appendChild(el('p', { html: '<span class="tag fiction">påhitt</span>' }));
        b.appendChild(el('p', { text: RELIC.text }));
        b.appendChild(el('p', { class: 'dim', text: 'Du fick 2 signalkristaller, 1 g exotisk materia och 2 datakärnor.' }));
      } });
    } catch (e) {}
  }
  function updateRelic() {
    var f = FBYID.skarv; if (!f) return;
    if (relicRock && (!f.ent || !f.ent.active)) { freeRock(relicRock); return; }
    if (SV.relic || relicRock || !f.ent || !f.ent.active) return;
    if (HR.player.position.distanceTo(f.c) > FAR + 20) return;
    var rng = U.rng('mining-relic');
    tmpB.copy(f.c).add(tmpC.set(18, 6, -10));
    relicRock = spawnRock(f, tmpB, 2.2, 'X', rng, { v: 3, relic: true, kg: 24 });
  }

  // dynamiska fragment, kollisioner med skeppet
  var bumpT = 0;
  function updateRocks(dt) {
    var P = HR.player, any = false;
    for (var i = live.length - 1; i >= 0; i--) {
      var r = live[i];
      if (r.dyn) {
        r.pos.addScaledVector(r.vel, dt); r.vel.multiplyScalar(Math.exp(-0.25 * dt)); writeMatrix(r); any = true;
        if (r.pos.distanceToSquared(P.position) > FAR * FAR * 1.1 && r !== target) { freeRock(r); continue; }
      }
      // skeppet puttas undan från stenar (ingen skada här – combat.js sköter stenfältens faror)
      var dx = P.position.x - r.pos.x, dy = P.position.y - r.pos.y, dz = P.position.z - r.pos.z, d2 = dx * dx + dy * dy + dz * dz, rr = r.r * 0.85 + 1.2;
      if (d2 < rr * rr && d2 > 1e-6) {
        var d = Math.sqrt(d2), k = (rr - d) / d;
        P.position.x += dx * k; P.position.y += dy * k; P.position.z += dz * k;
        var vn = (P.velocity.x * dx + P.velocity.y * dy + P.velocity.z * dz) / d;
        if (vn < 0) { P.velocity.x -= 1.6 * vn * dx / d; P.velocity.y -= 1.6 * vn * dy / d; P.velocity.z -= 1.6 * vn * dz / d; }
        if (bumpT <= 0) { bumpT = 0.6; HR.post.params.shake = Math.max(HR.post.params.shake || 0, Math.min(1.2, 0.2 + Math.abs(vn) * 0.02)); sfx('crack'); }
      }
    }
    bumpT -= dt;
  }

  function updateBeam(t) {
    var on = beaming && target && target.alive;
    if (!on) { if (beam.visible) beam.visible = false; return; }
    var cam = HR.camera;
    beamFrom.set(0.85, -0.75, -1.6).applyQuaternion(cam.quaternion).add(cam.position);
    tmpA.copy(hitPt).sub(beamFrom); var len = tmpA.length(); if (len < 0.01) { beam.visible = false; return; }
    tmpA.divideScalar(len);
    beam.position.copy(beamFrom); tmpQ.setFromUnitVectors(tmpB.set(0, 1, 0), tmpA); beam.quaternion.copy(tmpQ);
    var w = 0.07 + 0.015 * Math.sin(t * 50);
    beam.scale.set(w, len, w); beam.visible = true;
    beamMat.uniforms.uLen.value = len; beamMat.uniforms.uHeat.value = heat; beamMat.uniforms.uOn.value = 1; beamMat.uniforms.uTime.value = t;
  }

  // ============================================================== UI
  var css = [
    '.mining-ui{position:fixed;inset:0;pointer-events:none;z-index:4;font-family:var(--f-sans,sans-serif)}',
    '.mining-ui.mining-off{display:none}',
    '.mining-card{position:absolute;right:calc(14px + var(--sar,0px));top:calc(118px + var(--sat,0px));width:232px;max-height:calc(100vh - 260px);overflow:auto;padding:10px 12px 11px;border-radius:12px;background:var(--glass,rgba(8,12,20,.72));border:1px solid rgba(120,200,255,.35);color:var(--text,#e9e6dc);box-shadow:0 8px 24px rgba(0,0,0,.45);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);pointer-events:auto}',
    '.mining-card.mining-hide{display:none}',
    '.mining-top{display:flex;align-items:center;justify-content:space-between;gap:6px;font:600 10px/1 var(--f-mono,monospace);letter-spacing:.14em;color:#9fd6ff;text-transform:uppercase}',
    '.mining-name{margin:6px 0 2px;font:700 15px/1.2 var(--f-display,sans-serif);letter-spacing:.02em}',
    '.mining-sub{font-size:12px;color:#b9c0cc;line-height:1.3}',
    '.mining-comp{margin:8px 0 6px;display:flex;flex-direction:column;gap:4px}',
    '.mining-row{display:grid;grid-template-columns:1fr 34px;gap:2px 6px;align-items:center;font-size:11.5px;line-height:1.2;color:#d5d9e2}',
    '.mining-row em{grid-column:1 / span 2;display:block;height:4px;border-radius:2px;background:rgba(255,255,255,.1);overflow:hidden;font-style:normal}',
    '.mining-row em i{display:block;height:100%;background:linear-gradient(90deg,#5fc8ff,#b9f0ff)}',
    '.mining-row b{font:600 11px/1 var(--f-mono,monospace);text-align:right;color:#9fd6ff}',
    '.mining-gives{font-size:12px;color:#ffd79a;line-height:1.35}',
    '.mining-meta{margin-top:5px;display:flex;justify-content:space-between;font:500 11px/1 var(--f-mono,monospace);color:#aab3c0}',
    '.mining-kg{margin-top:6px;height:5px;border-radius:3px;background:rgba(255,255,255,.1);overflow:hidden}.mining-kg i{display:block;height:100%;background:#ffb347;transform-origin:0 50%}',
    '.mining-block{margin-top:6px;font:600 11.5px/1.2 var(--f-display,sans-serif);color:#ffb3aa;min-height:14px}',
    '.mining-ctl{position:absolute;right:calc(22px + var(--sar,0px));bottom:calc(26px + var(--sab,0px));display:flex;flex-direction:row;align-items:center;gap:10px;pointer-events:none}',
    '.mining-btn{--h:0;position:relative;width:96px;height:96px;border-radius:50%;pointer-events:auto;touch-action:none;user-select:none;-webkit-user-select:none;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;',
    '  color:#e9f7ff;font:700 14px/1 var(--f-display,sans-serif);letter-spacing:.1em;border:none;',
    '  background:radial-gradient(circle at 50% 50%,rgba(10,22,34,.78) 0 58%,transparent 59%),conic-gradient(var(--hc,#5fc8ff) calc(var(--h)*1turn),rgba(255,255,255,.14) 0);box-shadow:0 6px 20px rgba(0,0,0,.45)}',
    '.mining-btn small{font:600 10px/1 var(--f-mono,monospace);letter-spacing:.06em;color:#9fd6ff}',
    '.mining-btn.on{background:radial-gradient(circle at 50% 50%,rgba(95,200,255,.55) 0 58%,transparent 59%),conic-gradient(var(--hc,#5fc8ff) calc(var(--h)*1turn),rgba(255,255,255,.14) 0);color:#04121c}',
    '.mining-btn.on small{color:#04121c}',
    '.mining-btn.over{--hc:#ff6b5e;color:#ffb3aa}',
    '.mining-hint{font:600 11px/1.2 var(--f-mono,monospace);color:#cfe9ff;background:rgba(6,10,18,.6);padding:4px 7px;border-radius:6px;white-space:nowrap}',
    '.mining-field{position:absolute;left:50%;top:calc(64px + var(--sat,0px));transform:translateX(-50%);font:600 11px/1 var(--f-mono,monospace);letter-spacing:.16em;text-transform:uppercase;color:#9fd6ff;background:rgba(6,10,18,.55);padding:5px 10px;border-radius:999px;white-space:nowrap}',
    '.mining-br{position:absolute;left:0;top:0;width:40px;height:40px;margin:-20px 0 0 -20px;display:none;will-change:transform;pointer-events:none}',
    '.mining-br i{position:absolute;width:10px;height:10px;border:2px solid #7fd8ff}',
    '.mining-br i:nth-child(1){left:0;top:0;border-right:none;border-bottom:none}.mining-br i:nth-child(2){right:0;top:0;border-left:none;border-bottom:none}',
    '.mining-br i:nth-child(3){left:0;bottom:0;border-right:none;border-top:none}.mining-br i:nth-child(4){right:0;bottom:0;border-left:none;border-top:none}',
    '.mining-br.cand i{border-color:rgba(200,230,255,.5);border-width:1.5px}',
    '.mining-br.rare i{border-color:#c9ff7a}',
    '.mining-br span{position:absolute;left:50%;top:100%;margin-top:4px;transform:translateX(-50%);font:600 10px/1 var(--f-mono,monospace);color:#cfe9ff;white-space:nowrap;text-shadow:0 1px 3px #000}',
    '.mining-line{display:none;margin:4px 0 3px;font-size:12px;line-height:1.3;color:#cfe3f2}',
    'body.touch .mining-card{right:auto;left:calc(8px + var(--sal,0px));top:auto;bottom:calc(252px + var(--sab,0px));width:min(184px,calc(100vw - 150px));padding:8px 10px 9px;cursor:pointer}',
    'body.touch .mining-card.mining-x{width:min(236px,calc(100vw - 140px))}',
    'body.touch .mining-card:not(.mining-x) .mining-comp{display:none}body.touch .mining-card:not(.mining-x) .mining-line{display:block}',
    'body.touch .mining-gives{font-size:11.5px}body.touch .mining-top{font-size:9px;letter-spacing:.1em}',
    'body.touch .mining-sub,body.touch .mining-block,body.touch .mining-field{display:none}',
    'body.touch .mining-comp{margin:5px 0 4px;gap:3px}body.touch .mining-comp .mining-row:nth-child(n+4){display:none}',
    'body.touch .mining-name{font-size:14px;margin:5px 0 0}',
    'body.touch .mining-ctl{right:calc(12px + var(--sar,0px));bottom:calc(252px + var(--sab,0px));flex-direction:column;gap:5px}',
    'body.touch .mining-btn{width:100px;height:100px;font-size:15px}',
    'body.touch .mining-hint{font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:#9fd6ff;max-width:124px;white-space:normal;text-align:center}',
    '@media (max-height:500px) and (orientation:landscape){body.touch .mining-ctl{right:calc(104px + var(--sar,0px));bottom:calc(90px + var(--sab,0px))}body.touch .mining-btn{width:78px;height:78px;font-size:13px}',
    '  body.touch .mining-card{left:calc(8px + var(--sal,0px));right:auto;bottom:calc(132px + var(--sab,0px));max-height:calc(100vh - 190px);overflow:auto;width:184px}body.touch .mining-card.mining-x{width:224px}body.touch .mining-comp .mining-row:nth-child(n+3){display:none}body.touch .mining-card:not(.mining-x) .mining-line,body.touch .mining-card:not(.mining-x) .mining-gives{display:none}body.touch .mining-name{font-size:12.5px}}',
    '.mining-info{font-size:14px;line-height:1.45}.mining-info h4{margin:14px 0 6px;font:700 13px/1.2 var(--f-display,sans-serif);letter-spacing:.06em;text-transform:uppercase;color:#9fd6ff}',
    '.mining-info .mining-frow{display:flex;gap:10px;align-items:flex-start;justify-content:space-between;padding:8px 0;border-top:1px solid rgba(255,255,255,.08)}',
    '.mining-info .mining-frow p{margin:3px 0 0;font-size:12.5px;color:#b9c0cc}',
    '.mining-info .btn{min-height:40px;flex:none}',
    '.mining-info .mining-cls{padding:6px 0;border-top:1px solid rgba(255,255,255,.06);font-size:12.5px;color:#c9ced8}.mining-info .mining-cls b{color:var(--text,#fff)}'
  ].join('\n');
  var ui = { root: null, card: null, ctl: null, btn: null, hint: null, field: null, br: null, brLbl: null };
  var cardKey = '', uiT = 0, lastHeatTxt = -1;
  function buildUI() {
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    ui.root = el('div', { class: 'mining-ui mining-off' });
    ui.field = el('div', { class: 'mining-field' });
    HR.ui.help(ui.field, 'Gruvfältet du är i just nu.');
    ui.card = el('div', { class: 'mining-card mining-hide' });
    HR.ui.help(ui.card, 'Skannern: stenens klass, vad den består av och vad den ger när du bryter den.');
    ui.cTop = el('div', { class: 'mining-top' }); ui.cName = el('div', { class: 'mining-name' }); ui.cSub = el('div', { class: 'mining-sub' });
    ui.cComp = el('div', { class: 'mining-comp' }); ui.cGives = el('div', { class: 'mining-gives' }); ui.cMeta = el('div', { class: 'mining-meta' });
    ui.cKg = el('i'); ui.cBlock = el('div', { class: 'mining-block' }); ui.cLine = el('div', { class: 'mining-line' });
    [ui.cTop, ui.cName, ui.cSub, ui.cComp, ui.cLine, ui.cGives, ui.cMeta, el('div', { class: 'mining-kg' }, [ui.cKg]), ui.cBlock].forEach(function (n) { ui.card.appendChild(n); });
    ui.btn = el('div', { class: 'mining-btn', role: 'button', 'aria-label': 'Borra' }, [el('span', { text: 'BORRA' }), el('small', { text: HR.isTouch ? 'håll in' : 'håll B' })]);
    HR.ui.help(ui.btn, 'Håll in för att köra gruvstrålen mot stenen i siktet. Ringen runt knappen är laserns värme.');
    ui.hint = el('div', { class: 'mining-hint', text: 'Klicka på en sten · håll B' });
    ui.ctl = el('div', { class: 'mining-ctl' }, [ui.hint, ui.btn]);
    ui.br = el('div', { class: 'mining-br' }, [el('i'), el('i'), el('i'), el('i'), ui.brLbl = el('span')]);
    ui.root.appendChild(ui.field); ui.root.appendChild(ui.br); ui.root.appendChild(ui.card); ui.root.appendChild(ui.ctl);
    document.body.appendChild(ui.root);
    ui.card.addEventListener('click', function () { if (document.body.classList.contains('helpmode')) return; ui.card.classList.toggle('mining-x'); });
    var down = function (e) { e.preventDefault(); holdBtn = true; ac(); ui.btn.classList.add('on'); try { ui.btn.setPointerCapture(e.pointerId); } catch (x) {} };
    var up = function () { holdBtn = false; ui.btn.classList.remove('on'); };
    ui.btn.addEventListener('pointerdown', down); ui.btn.addEventListener('pointerup', up); ui.btn.addEventListener('pointercancel', up); ui.btn.addEventListener('lostpointercapture', up);
    ui.btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }
  function pct(n) { return Math.round(n) + ' %'; }
  function renderCard(r) {
    var C = CLASSES[r.cls], R = r.rare ? RARES[r.f.id] : null, real = r.relic ? false : R ? R.real : C.real;
    var key = (r.relic ? 'relic' : r.cls + (r.rare ? 'r' : '')) + '|' + (r === target ? 1 : 0);
    if (key !== cardKey) {
      cardKey = key;
      ui.cTop.innerHTML = '';
      ui.cTop.appendChild(el('span', { text: r === target ? 'Skanner · låst' : 'Skanner · sikte' }));
      ui.cTop.appendChild(el('span', { class: 'tag ' + (real ? 'real' : 'fiction'), text: real ? 'verkligt' : 'påhitt' }));
      ui.cName.textContent = r.relic ? RELIC.name : R ? R.name : C.long;
      ui.cSub.textContent = r.relic ? 'Okänd artefakt i svart glas. Energimönster rör sig under ytan.' : R ? R.text.split('.')[0] + '.' : (r.f.name + ' · klass ' + C.name);
      ui.cComp.innerHTML = '';
      var comp = r.relic ? [['Okänt glasliknande material', 90], ['Interferensgitter', 10]] : C.comp;
      if (R && R.id === 'pallasit') comp = [['Järn-nickelmetall', 55], ['Olivinkristaller', 43], ['Sulfider', 2]];
      ui.cLine.textContent = comp.slice(0, 2).map(function (c) { return c[0] + ' ' + pct(c[1]); }).join(' · ') + (comp.length > 2 ? ' …' : '');
      comp.forEach(function (c) { ui.cComp.appendChild(el('div', { class: 'mining-row' }, [el('span', { text: c[0] }), el('b', { text: pct(c[1]) }), el('em', null, [el('i', { style: 'width:' + c[1] + '%' })])])); });
      var gives = r.relic ? RELIC.reward : R ? R.reward : C.yields;
      ui.cGives.textContent = 'Ger: ' + gives.map(function (g) { return itemName(g[0]); }).join(', ');
    }
    var d = Math.max(0, r.pos.distanceTo(HR.camera.position) - r.r);
    ui.cMeta.textContent = Math.round(r.kg) + ' / ' + Math.round(r.kgMax) + ' kg kvar · ' + Math.round(d) + ' m';
    ui.cKg.style.transform = 'scaleX(' + U.clamp(r.kg / r.kgMax, 0, 1).toFixed(3) + ')';
    ui.cBlock.textContent = blocked || (beaming ? 'Strålen är på – stenen värms' : (r === target ? (HR.isTouch ? 'Håll BORRA' : 'Håll B eller BORRA') : 'Tryck på stenen eller håll BORRA'));
  }
  function updateUI(dt) {
    var show = !!curField && S().mode === 'flight' && S().started;
    ui.root.classList.toggle('mining-off', !show);
    if (!show) { ui.br.style.display = 'none'; return; }
    // fästen runt målet (varje bildruta, bara transform)
    var r = target || cand;
    if (r && r.alive) {
      var cam = HR.camera; ndc.copy(r.pos).applyMatrix4(cam.matrixWorldInverse);
      if (ndc.z < -0.5) {
        var dist = -ndc.z, foc = HR.view.h / (2 * Math.tan(cam.fov * Math.PI / 360)), sz = U.clamp(r.r / dist * foc * 2.4, 26, 220);
        ndc.applyMatrix4(cam.projectionMatrix);
        var x = (ndc.x * 0.5 + 0.5) * HR.view.w, y = (-ndc.y * 0.5 + 0.5) * HR.view.h;
        ui.br.style.display = 'block'; ui.br.style.width = ui.br.style.height = Math.round(sz) + 'px'; ui.br.style.margin = (-sz / 2) + 'px 0 0 ' + (-sz / 2) + 'px';
        ui.br.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
        var bc = 'mining-br' + (r === target ? '' : ' cand') + (r.rare || r.relic ? ' rare' : '');
        if (ui.br.className !== bc) ui.br.className = bc;
      } else ui.br.style.display = 'none';
    } else ui.br.style.display = 'none';
    // värmering
    var hv = Math.round(heat * 50) / 50;
    if (hv !== lastHeatTxt) { lastHeatTxt = hv; ui.btn.style.setProperty('--h', hv.toFixed(2)); ui.btn.style.setProperty('--hc', over ? '#ff6b5e' : hv > 0.7 ? '#ffb347' : '#5fc8ff'); }
    ui.btn.classList.toggle('over', over);
    uiT -= dt; if (uiT > 0) return; uiT = 0.2;
    var ft = curField.name + (curField.real ? '' : ' · påhitt');
    if (ui.field.textContent !== ft) ui.field.textContent = ft;
    if (r && r.alive) {
      ui.card.classList.remove('mining-hide'); renderCard(r);
      var lbl = r.relic ? 'RELIK' : r.rare ? 'SÄLLSYNT' : CLASSES[r.cls].name.toUpperCase();
      if (ui.brLbl.textContent !== lbl) ui.brLbl.textContent = lbl;
    } else { ui.card.classList.add('mining-hide'); cardKey = ''; }
    var h = HR.isTouch ? (over ? 'Lasern kyls…' : blocked || curField.name) : over ? 'Lasern kyls…' : blocked ? blocked : (target ? 'Håll B · klicka annan sten' : 'Klicka på en sten · håll B');
    if (ui.hint.textContent !== h) ui.hint.textContent = h;
  }

  // ============================================================== info (pausmenyn)
  function openInfo() {
    var api = null;
    try {
      api = HR.ui.modal({ title: 'Gruvdrift', wide: true, build: function (b) {
        var w = el('div', { class: 'mining-info' }); b.appendChild(w);
        w.appendChild(el('p', { text: 'Bryt stenar i rymden med skeppets gruvstråle. Flyg till ett fält, bromsa, tryck på en sten (eller sikta med nosen) och håll ' + (HR.isTouch ? 'BORRA' : 'B eller BORRA') + '. Släpp innan lasern överhettas. Bitarna flyger själva in i lastrummet.' }));
        w.appendChild(el('h4', { text: 'Fält' }));
        FIELDS.forEach(function (f) {
          var d = f.ent ? Math.round(f.ent.position.distanceTo(HR.player.position)) : 0, act = f.ent && f.ent.active;
          var go = el('button', { class: 'btn pri sm', type: 'button', text: act ? 'Flyg dit' : 'Finns inte nu' });
          if (!act) go.disabled = true;
          go.addEventListener('click', function () { try { HR.select(f.ent); HR.flyTo(f.ent); } catch (e) { fail('flyto', e); } if (api) api.close(); });
          HR.ui.help(go, 'Autopiloten flyger dig till fältet.');
          w.appendChild(el('div', { class: 'mining-frow' }, [el('div', null, [el('b', { text: f.name + ' ' }), el('span', { class: 'tag ' + (f.real ? 'real' : 'fiction'), text: f.real ? 'verkligt' : 'påhitt' }), el('p', { text: f.desc + (act ? ' Avstånd: ' + U.fmtNum(d, 0) + '.' : '') })]), go]));
        });
        w.appendChild(el('h4', { text: 'Stenarnas klasser' }));
        ['C', 'S', 'M', 'I', 'K', 'X'].forEach(function (k) {
          var C = CLASSES[k];
          w.appendChild(el('div', { class: 'mining-cls' }, [el('b', { text: C.long + ' ' }), el('span', { class: 'tag ' + (C.real ? 'real' : 'fiction'), text: C.real ? 'verkligt' : 'påhitt' }), el('div', { text: C.say })]));
        });
        var tot = Object.keys(SV.total).filter(function (k) { return SV.total[k] > 0; }).map(function (k) { return Math.round(SV.total[k]) + ' ' + unitOf(k) + ' ' + itemName(k); });
        w.appendChild(el('h4', { text: 'Din gruvlogg' }));
        w.appendChild(el('p', { text: SV.rocks + ' stenar krossade. ' + (tot.length ? 'Brutet: ' + tot.join(', ') + '.' : 'Inget brutet än.') + (SV.relic ? ' Du har hittat reliken.' : '') }));
        w.appendChild(el('p', { class: 'dim', text: 'Tips: råvarorna går till bygget i verkstaden och till gruvkontrakt på uppdragstavlorna.' }));
      } });
    } catch (e) { fail('info', e); }
  }

  // ============================================================== flödet
  var fieldT = 0, inited = false;
  function updateField(dt) {
    fieldT -= dt; if (fieldT > 0) return; fieldT = 0.3;
    var d = density(HR.player.position, fOut), f = d > 0.04 ? fOut.f : null;
    // lite marginal så att HUD:en inte fladdrar i kanten
    if (!f && curField && curField.ent && curField.ent.active) { var d2 = densityOf(curField, HR.player.position); if (d2 > 0.015) f = curField; }
    if (f !== curField) {
      var prev = curField; curField = f;
      emit('mine:field', { field: f ? f.id : null, prev: prev ? prev.id : null });
      if (!f) { setTarget(null); cand = null; stopBeam('leave'); }
      else enteredField(f);
    }
  }
  function densityOf(f, p) {
    var save = FIELDS; FIELDS = [f]; var d = density(p, fOut); FIELDS = save; return d;
  }
  function enteredField(f) {
    var first = false;
    try { first = HR.discover('mine:' + f.id, { title: f.name, text: f.desc, kind: 'field', real: f.real, points: 40 }); } catch (e) {}
    var lines = {
      belt: 'Vi är i asteroidbältet. På riktigt ligger stenarna i snitt hundratusentals kilometer ifrån varandra – här är de tätt packade för spelets skull. Bromsa, tryck på en sten och håll B eller BORRA.',
      rings: 'Vi är inne i Saturnus ringar. Allt glittrande runt oss är is. Bromsa och bryt – ringpartiklar är små men rena.',
      kuiper: 'Kuiperbältet. Långt från solen är allt kallt och mörkt, och isen har legat orörd i 4,6 miljarder år.',
      skarv: 'Det här fältet är påhitt: skrovsplitter från en sönderslagen Dysonsvärm vid KIC 8462852. Stjärnans märkliga ljusdippar är verkliga men förklaras troligen av stoft. Någonstans här ska något ovanligt finnas.'
    };
    if (!SV.told['field:' + f.id]) { SV.told['field:' + f.id] = 1; saveDirty = true; say(lines[f.id] || f.desc, { tone: f.real ? 'science' : 'alien', key: 'mining:field:' + f.id }); }
    else if (first) toast(f.name);
  }
  function setLight() {
    var f = curField || nearestField();
    if (!f) return;
    rockMat.uniforms.uSun.value.copy(f.light);
    var c = f.lcol; rockMat.uniforms.uSunCol.value.set(c[0], c[1], c[2]);
  }
  function nearestField() {
    var best = null, bd = 1e18;
    for (var i = 0; i < FIELDS.length; i++) { var f = FIELDS[i]; if (!f.ent) continue; var d = f.ent.position.distanceToSquared(HR.player.position); if (d < bd) { bd = d; best = f; } }
    return best;
  }

  function init() {
    if (inited) return; inited = true;
    try { buildFields(); } catch (e) { fail('fields', e); }
    try { buildPool(); buildFx(); } catch (e) { fail('pool', e); }
    try {
      var bg = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true); bg.translate(0, 0.5, 0);
      beamMat = makeBeamMat(); beam = new THREE.Mesh(bg, beamMat); beam.frustumCulled = false; beam.visible = false; beam.renderOrder = 7; HR.scene.add(beam);
    } catch (e) { fail('beam', e); }
    try { buildUI(); } catch (e) { fail('ui', e); }
    rockMat.uniforms.uFar.value = FAR;
    HR.bus.on('tap', function (p) { try { onTap(p); } catch (e) { fail('tap', e); } });
    HR.bus.on('mode', function (p) { if (p && p.mode !== 'flight') { holdKey = holdBtn = false; stopBeam('mode'); } });
    HR.bus.on('time', function () { fieldT = 0; });
    HR.bus.on('epoch', function () { try { clearAll(); } catch (e) { fail('epoch', e); } });
    window.addEventListener('keydown', function (e) {
      if (e.code !== 'KeyB' || e.repeat) return;
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (!S().started || S().mode !== 'flight') return;
      if (!curField) { if (!SV.told['nofield']) { SV.told.nofield = 1; saveDirty = true; } toast('Inget gruvfält här. Pausmenyn → Gruvdrift visar fälten.', 'warn'); return; }
      holdKey = true; ac();
    });
    window.addEventListener('keyup', function (e) { if (e.code === 'KeyB') holdKey = false; });
    window.addEventListener('blur', function () { holdKey = false; holdBtn = false; });
    // kontextknapp i flygläget
    if (HR.actions && HR.actions.add) HR.actions.add({
      id: 'mining-aim', priority: 3,
      label: function () { return target ? 'Byt sten (gruvlaser)' : 'Sikta gruvlasern'; },
      test: function () { return !!curField && S().mode === 'flight' && live.length > 0; },
      run: function () { aim(); }
    });
    if (HR.menu && HR.menu.add) {
      try { HR.menu.add({ id: 'mining', label: 'Gruvdrift', icon: '⛏', help: 'Gruvfälten, stenarnas klasser och vad du har brutit.', onClick: openInfo }); } catch (e) { fail('menu', e); }
    }
  }

  function update(dt, t) {
    if (!rockMat || !inited) return;
    var mode = S().mode, place = HR.walk && HR.walk.place, visible = mode === 'flight' || !!(place && place.attached && place.space === true);
    for (var v = 0; v < NV; v++) meshes[v].visible = visible && cnt[v] > 0;
    if (!visible) { stopBeam('mode'); if (beam) beam.visible = false; fx.visible = false; updateUI(dt); return; }
    rockMat.uniforms.uTime.value = t;
    gridT -= dt; if (gridT <= 0) { gridT = 0.25; updateGrid(false); }
    updateField(dt); setLight(); updateRelic();
    if (mode === 'flight') {
      // kandidat i siktet (bara visning) ~10 ggr/s
      candT -= dt;
      if (candT <= 0) {
        candT = 0.1; var prevC = cand;
        if (curField && !target) { camFwd.set(0, 0, -1).applyQuaternion(HR.camera.quaternion); cand = bestInFront(Math.cos(0.35)); } else cand = null;
        if (prevC !== cand) { if (prevC && prevC.alive && prevC !== target) { prevC.hl = 0; writeInfo(prevC); } if (cand) { cand.hl = 0.45; writeInfo(cand); } cardKey = ''; }
      }
      mineStep(dt, t);
      updateRocks(dt);
    }
    updateBeam(t); updateFx(dt); flushGain(dt); updateUI(dt);
    pickT -= dt; fullT -= dt;
    if (saveDirty) { saveT -= dt; if (saveT <= 0) { saveT = 3; persist(); } }
  }

  HR.mining = {
    fields: function () { return FIELDS.map(function (f) { return f.ent; }); },
    fieldAt: function (p) { var d = density(p || HR.player.position, fOut); return d > 0.04 && fOut.f ? fOut.f.id : null; },
    target: function () { var r = target; return r && r.alive ? { cls: r.cls, kg: r.kg, kgMax: r.kgMax, rare: r.rare, relic: r.relic, dist: r.pos.distanceTo(HR.camera.position) } : null; },
    hold: function (b) { holdApi = !!b; if (b) ac(); },
    aim: function () { return aim(); },
    stats: function () { return { rocks: SV.rocks, total: JSON.parse(JSON.stringify(SV.total)), relic: SV.relic, rare: JSON.parse(JSON.stringify(SV.rare)) }; },
    open: openInfo,
    _state: function () {
      return { field: curField && curField.id, live: live.length, counts: cnt.slice(), cells: cellStamp.size, heat: +heat.toFixed(2), over: over, beaming: beaming, blocked: blocked,
        target: target ? { cls: target.cls, kg: +target.kg.toFixed(1), rare: target.rare, relic: target.relic } : null, cand: cand ? cand.cls : null, relicRock: !!relicRock };
    },
    _face: function () { var r = target || cand || bestInFront(-1); if (!r) return false; tmpM.lookAt(HR.player.position, r.pos, tmpA.set(0, 1, 0)); HR.player.quaternion.setFromRotationMatrix(tmpM); if (!target) setTarget(r); return true; },
    _relicPos: function () { var f = FBYID.skarv; return f ? f.c.clone().add(new V3(18, 6, -10)) : null; }
  };
  HR.register({ id: 'mining', init: init, update: update });
})();
