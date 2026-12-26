/* Hyperrealm — objects.js
   Alla naturliga objekt som går att flyga till (utom svarta hål och maskhål):
   solen och solsystemet, stjärnor, exoplaneter, naturliga radiokällor, djuprymdsobjekt och
   historiska SETI-"ekon". Allt ritas i sju instansade/batchade draw calls:
     glöd (billboards) · stjärnytor · planeter · Saturnus ringar · punktmoln (galaxer, hopar,
     gnistor) · nebulosor (billboards med brusshader) · strålar (pulsarkäglor och jetstrålar).
   LOD sköts i shadrarna via avstånd; epoker via uLogT mot varje instans livsfönster.
   Entitets-id: star:<id> planet:<id> source:<id> deep:<id> echo:<id>. */
(function () {
  'use strict';
  var HR = window.HR, THREE = HR.THREE, U = HR.util;
  var D = HR.data || {}, TG = D.targets || {}, TL = D.timeline || {};
  var NOW = TL.nowLogT || 10.1395, NOWY = TL.nowYears || Math.pow(10, NOW);
  var V3 = THREE.Vector3;

  var mine = [];            // mina entiteter
  var glows = [], starSpecs = [], planetSpecs = [], nebSpecs = [], beamSpecs = [], pointJobs = [];
  var orbiters = [];        // {e, parent:Vector3, a, w, ph, ux, uz, spec}
  var mats = [], built = false, planetPosAttr = null, saturnRing = null, sunEnt = null, pointsMat = null;
  var checkT = 0, checkI = 0;

  // ---------- hjälpare ----------
  function rgb(hex, k) {
    var n = parseInt(String(hex || '#ffffff').replace('#', ''), 16); if (!isFinite(n)) n = 0xffffff; k = k == null ? 1 : k;
    return [((n >> 16) & 255) / 255 * k, ((n >> 8) & 255) / 255 * k, (n & 255) / 255 * k];
  }
  function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function byId(list, id) { if (!list) return null; for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function lifeYears(ageYr, remainYr, pad) {      // fönster i logT kring "nu"
    pad = pad == null ? 0.0005 : pad;
    return [Math.log10(Math.max(1e7, NOWY - ageYr)) - pad, Math.log10(NOWY + Math.max(remainYr, 1e5)) + pad];
  }
  function allowWindow(key) {                    // epokernas "allows" ur tidslinjedatat
    var eps = TL.epochs || [], a = Infinity, b = -Infinity;
    for (var i = 0; i < eps.length; i++) if (eps[i].allows && eps[i].allows[key]) { a = Math.min(a, eps[i].logTStart); b = Math.max(b, eps[i].logTEnd); }
    return a === Infinity ? [-Infinity, Infinity] : [a, b];
  }
  function clampWin(w, key) { var al = allowWindow(key); var a = Math.max(w[0], al[0]), b = Math.min(w[1], al[1]); return b > a ? [a, b] : w; }
  function lyText(ly) {
    if (ly == null || !isFinite(ly)) return null;
    if (ly >= 1e9) return U.fmtNum(ly / 1e9, 1) + ' miljarder ljusår';
    if (ly >= 1e6) return U.fmtNum(ly / 1e6, 1) + ' miljoner ljusår';
    if (ly >= 100) return U.fmtNum(ly, 0) + ' ljusår';
    return U.fmtNum(ly, 2) + ' ljusår';
  }
  function gauss(r) { return (r() + r() + r() + r() - 2) * 1.732; }
  function add(e) { HR.world.add(e); mine.push(e); return e; }
  function glow(pos, col, R, minAng, inten, style, life, fr, fa) {
    var g = { pos: pos, col: col, R: R, minAng: minAng, I: inten, style: style || 0, life: life || [-99, 999], fr: fr || 0, fa: fa || 0 };
    glows.push(g); return g;
  }
  function typeName(t) { var ty = D.sources && byId(D.sources.types, t); return ty ? ty.name : 'Radiokälla'; }

  // ============================================================================================
  //  ENTITETER
  // ============================================================================================
  var SUN_POS = new V3(120, -20, -380);
  var HOME_WIN = [9.964, 10.3];                 // solen bildades ca 9,2 miljarder år efter Big Bang
  var HOME_PL = [9.966, 10.28];
  var STAR_AGE_GYR = {                          // ungefärliga åldrar (miljarder år) ur litteraturen
    'alpha-centauri-a': 5.3, 'alpha-centauri-b': 5.3, 'proxima-centauri': 4.85, 'barnards-star': 10, 'wolf-359': 0.3,
    'sirius': 0.24, 'epsilon-eridani': 0.6, 'ross-128': 9.5, 'tau-ceti': 5.8, 'teegardens-star': 8, 'vega': 0.455,
    'trappist-1': 7.6, 'lhs-1140': 5, '51-pegasi': 6.1, 'toi-700': 1.5, 'k2-18': 2.4, 'betelgeuse': 0.009,
    'kepler-186': 4, 'kepler-22': 4, 'kic-8462852': 1, 'kepler-452': 6
  };
  function starRadius(rs) { return rs > 20 ? 60 : U.clamp(9 + 13 * Math.log10(Math.max(rs, 0.08) / 0.1), 8, 34); }
  function starWindow(s) {
    if (s.id === 'sun') return HOME_WIN;
    var age = (STAR_AGE_GYR[s.id] || 5) * 1e9, m = s.massSolar || 1;
    var total = 1e10 * Math.pow(m, -2.5);       // huvudseriens livslängd ~ 10 Gyr · M^-2,5
    var w = lifeYears(age, total - age);
    w[1] = Math.min(w[1], 12.9);
    return clampWin(w, 'stars');
  }

  function makeStar(s, pos) {
    var isSun = s.id === 'sun', R = starRadius(s.radiusSolar || 1), col = rgb(s.color), win = starWindow(s);
    var t = s.tempK || 5500, dwarf = t < 4000 && R < 40, giant = R >= 60;
    var text = s.desc + (isSun ? ' Yttemperatur: ' + U.fmtNum(s.tempK, 0) + ' K.' : ' Avstånd: ' + lyText(s.distanceLy) + '. Spektralklass ' + s.spectral + ', ' + U.fmtNum(s.tempK, 0) + ' K.');
    var e = {
      id: 'star:' + s.id, kind: 'star', type: giant ? 'supergiant' : dwarf ? 'red-dwarf' : 'star', name: s.name, position: pos, radius: R,
      existsLogT: win, real: s.real !== false, desc: text, data: s, distanceLy: s.distanceLy,
      _say: isSun ? 'Solen, vår egen stjärna. Allt radiobrus härifrån dränker svaga signaler – flyg utåt för att höra bättre.'
        : s.name + ', spektralklass ' + s.spectral + ', ' + lyText(s.distanceLy) + ' från jorden.' + (s.setiNote ? ' ' + s.setiNote : '')
    };
    if (isSun) {
      var sf = D.sources && byId(D.sources.list, 'sun-f107'), sol = byId(TG.solarSystem, 'sol');
      if (sf) { e.freq = sf.freq; e.bandwidthHz = sf.bandwidthHz; e.signal = { kind: sf.sound.kind, rateHz: sf.sound.rateHz }; e.power = 0.55; e.range = 1100; e.sourceId = sf.id; e.desc += ' ' + sf.desc; }
      if (sol && sol.radioNote) e.radioNote = sol.radioNote;
      sunEnt = e;
    }
    add(e);
    var corona = dwarf ? 2.6 : giant ? 2.3 : t > 8000 ? 4.2 : 3.4;
    var inten = dwarf ? 0.6 : giant ? 0.95 : t > 8000 ? 1.25 : isSun ? 1.25 : 1.0;
    glow(pos, mix3(col, [1, 1, 1], 0.25), R * corona, dwarf ? 0.0035 : giant ? 0.008 : t > 8000 ? 0.0075 : 0.0055, inten, 0, win);
    starSpecs.push({ pos: pos, col: col, R: R, seed: (U.hash(s.id) % 1000) / 100, gran: giant ? 2.2 : dwarf ? 7 : 11, act: dwarf ? 1 : giant ? 0.5 : 0.25, life: win });
    return e;
  }

  function planetLook(o) {   // -> {type, A, B, at, atmo}
    if (o.gas) return { type: 1, A: o.hot ? [0.8, 0.42, 0.2] : [0.56, 0.72, 0.86], B: o.hot ? [0.32, 0.14, 0.18] : [0.34, 0.5, 0.76], at: o.hot ? [1, 0.55, 0.3] : [0.45, 0.7, 1], atmo: o.hot ? 0.5 : 0.8 };
    var tK = o.eqTempK, A, B;
    if (tK != null && tK < 205) { A = [0.74, 0.79, 0.85]; B = [0.42, 0.47, 0.56]; }
    else if (tK != null && tK > 300) { A = [0.5, 0.3, 0.2]; B = [0.2, 0.12, 0.1]; }
    else { A = [0.62, 0.5, 0.38]; B = [0.3, 0.26, 0.24]; }
    return { type: 0, A: A, B: B, at: [0.38, 0.62, 1], atmo: o.hz ? 1 : 0.12 };
  }
  function addPlanetSpec(e, look, lightPos, lightCol, life) {
    var sp = { e: e, pos: e.position, R: e.radius, seed: (U.hash(e.id) % 997) / 97, type: look.type, atmo: look.atmo, A: look.A, B: look.B, at: look.at, light: lightPos, lcol: lightCol, life: life };
    planetSpecs.push(sp); return sp;
  }

  function buildHome() {
    var sunRec = byId(TG.stars, 'sun') || { id: 'sun', name: 'Solen', spectral: 'G2V', tempK: 5772, massSolar: 1, radiusSolar: 1, distanceLy: 0, color: '#fff4e8', desc: 'Vår egen stjärna.', real: true };
    makeStar(sunRec, SUN_POS.clone());
    if (HR.sunLight) HR.sunLight.position.copy(SUN_POS);
    var sunCol = [1.25, 1.2, 1.1];
    var defs = {
      earth: { pos: [-17, 3, -52], R: 10, look: { type: 2, A: [0.2, 0.36, 0.13], B: [0.02, 0.09, 0.26], at: [0.35, 0.6, 1], atmo: 2 } },
      mars: { pos: [-190, 30, -160], R: 6, look: { type: 0, A: [0.8, 0.42, 0.22], B: [0.42, 0.2, 0.12], at: [0.95, 0.7, 0.5], atmo: 0.55 } },
      jupiter: { pos: [-250, -40, 180], R: 30, look: { type: 1, A: [0.88, 0.76, 0.6], B: [0.56, 0.36, 0.24], at: [0.95, 0.8, 0.6], atmo: 0.35 }, src: 'jupiter-decametric' },
      saturn: { pos: [380, 70, 330], R: 25, look: { type: 1, A: [0.92, 0.84, 0.62], B: [0.74, 0.64, 0.44], at: [0.95, 0.85, 0.6], atmo: 0.35 }, src: 'saturn-skr' },
      moon: { moonOf: 'earth', a: 30, per: 95, R: 2.7, look: { type: 3, A: [0.62, 0.61, 0.6], B: [0.36, 0.35, 0.35], at: [1, 1, 1], atmo: 0 } },
      europa: { moonOf: 'jupiter', a: 64, per: 70, R: 2.6, look: { type: 3, A: [0.9, 0.88, 0.82], B: [0.52, 0.3, 0.2], at: [1, 1, 1], atmo: 0 } },
      enceladus: { moonOf: 'saturn', a: 66, per: 55, R: 2.2, look: { type: 3, A: [0.97, 0.98, 1], B: [0.6, 0.76, 0.92], at: [0.8, 0.9, 1], atmo: 0.2 } },
      titan: { moonOf: 'saturn', a: 88, per: 110, R: 3.6, look: { type: 1, A: [0.86, 0.6, 0.25], B: [0.76, 0.5, 0.2], at: [1, 0.7, 0.3], atmo: 1 } }
    };
    var ss = TG.solarSystem || [];
    ss.forEach(function (b) {
      var d = defs[b.id]; if (!d) return;
      var pos = d.pos ? new V3(d.pos[0], d.pos[1], d.pos[2]) : new V3();
      var e = {
        id: 'planet:' + b.id, kind: 'planet', type: b.type, name: b.name, position: pos, radius: d.R, existsLogT: HOME_PL, real: b.real !== false,
        desc: b.desc + ' Ljuset från solen tar ' + b.lightTime + ' hit.' + (b.radioNote ? ' ' + b.radioNote : ''), data: b,
        _say: b.id === 'earth' ? 'Jorden, hemma. Härifrån har vår radio läckt ut i drygt hundra år. Tryck på ett objekt för att markera det och flyga dit.' : b.name + '. ' + (b.radioNote || b.desc)
      };
      var src = d.src && D.sources && byId(D.sources.list, d.src);
      if (src) {
        e.freq = src.freq; e.bandwidthHz = src.bandwidthHz; e.signal = { kind: src.sound.kind, rateHz: src.sound.rateHz }; e.power = 0.7; e.range = 1300; e.sourceId = src.id;
        e.desc += ' ' + src.desc; e._say = b.name + ' sänder radio på ' + U.fmtFreq(src.freq) + '. Ställ in mottagaren där och rikta nosen mot planeten.';
      }
      add(e);
      var sp = addPlanetSpec(e, d.look, SUN_POS, sunCol, HOME_PL);
      d.ent = e; d.spec = sp;
    });
    ['moon', 'europa', 'enceladus', 'titan'].forEach(function (id) {
      var d = defs[id], p = d && d.ent && defs[d.moonOf] && defs[d.moonOf].ent; if (!p) return;
      var tilt = id === 'europa' ? 0.05 : id === 'moon' ? 0.09 : 0.466;   // Saturnus axellutning 26,7 grader
      orbiters.push({ e: d.ent, parent: p.position, a: d.a, w: Math.PI * 2 / d.per, ph: U.hash(id) % 6, ux: new V3(1, 0, 0), uz: new V3(0, Math.sin(tilt), Math.cos(tilt)) });
    });
    if (defs.saturn.ent) saturnRing = defs.saturn.ent;
    // Voyager 1
    var vg = byId(ss, 'voyager-1');
    if (vg) {
      var vp = new V3(-420, 260, 520), vwin = [NOW - 1e-5, 10.3];
      add({
        id: 'planet:voyager-1', kind: 'planet', type: 'probe', name: vg.name, position: vp, radius: 3, existsLogT: vwin, real: true,
        desc: vg.desc + ' Avstånd från solen: över ' + U.fmtNum(vg.distanceAU, 0) + ' AU, ljustid ' + vg.lightTime + '. ' + (vg.radioNote || ''), data: vg,
        freq: 8.4e9, bandwidthHz: 2e6, power: 0.3, range: 1500, signal: { kind: 'hum', rateHz: 160 },
        _say: 'Voyager 1, människans mest avlägsna föremål. Den sänder med ungefär 22 watt på 8,4 GHz – prova att ställa in den.'
      });
      glow(vp, [1, 0.93, 0.8], 5, 0.0022, 0.8, 6, vwin, 1.3, 0.5);
    }
  }

  function buildStars() {
    var list = (TG.stars || []).filter(function (s) { return s.id !== 'sun'; }).slice().sort(function (a, b) { return a.distanceLy - b.distanceLy; });
    var n = list.length, placed = {};
    list.forEach(function (s, i) {
      var a = 340 + (2500 - 340 - 200) * (i / Math.max(1, n - 1)), pos;
      if (s.id === 'alpha-centauri-b' && placed['alpha-centauri-a']) pos = placed['alpha-centauri-a'].clone().add(new V3(62, 7, -24));
      else if (s.id === 'proxima-centauri' && placed['alpha-centauri-a']) pos = placed['alpha-centauri-a'].clone().add(new V3(-125, -42, 92));
      else pos = HR.world.place('star:' + s.id, a, a + 200, 230);
      placed[s.id] = pos;
      var e = makeStar(s, pos);
      // exoplaneter
      var pl = (TG.exoplanets || []).filter(function (p) { return p.star === s.id; });
      var r = U.rng('orb:' + s.id), inc = (r() - 0.5) * 1.2, az = r() * 6.283;
      var ux = new V3(Math.cos(az), 0, Math.sin(az)), uz = new V3(-Math.sin(az) * Math.cos(inc), Math.sin(inc), Math.cos(az) * Math.cos(inc));
      var scol = rgb(s.color, 1.25), pwin = clampWin([e.existsLogT[0] + 0.004, e.existsLogT[1]], 'planets');
      e._planets = [];
      pl.forEach(function (p, k) {
        var rE = p.radiusEarth || (p.massEarth > 100 ? 12 : Math.pow(p.massEarth || 1, 0.28));
        var R = U.clamp(3.2 * Math.pow(rE, 0.45), 2.6, 10);
        var hz = !!p.inHabitableZone;
        var txt = p.desc + ' Omloppstid: ' + U.fmtNum(p.periodDays, 2) + ' dygn.' + (p.eqTempK ? ' Jämviktstemperatur: ' + U.fmtNum(p.eqTempK, 0) + ' K.' : '') + (hz ? ' Ligger i den beboeliga zonen.' : '');
        var pe = add({
          id: 'planet:' + p.id, kind: 'planet', type: 'exoplanet', name: p.name, position: pos.clone(), radius: R, existsLogT: pwin, real: p.real !== false,
          desc: txt, data: p, marker: false, _star: e,
          _say: p.name + ' går ett varv runt ' + s.name + ' på ' + U.fmtNum(p.periodDays, 1) + ' dygn.' + (hz ? ' Den ligger i den beboeliga zonen, där flytande vatten är möjligt.' : ' Den ligger för nära stjärnan för flytande vatten.')
        });
        e._planets.push(pe);
        addPlanetSpec(pe, planetLook({ gas: rE >= 1.9, hot: (p.eqTempK || 0) > 700, eqTempK: p.eqTempK, hz: hz }), pos, scol, pwin);
        orbiters.push({ e: pe, parent: pos, a: e.radius * 2.6 + 16 + k * 17, w: Math.PI * 2 / U.clamp(20 * Math.sqrt(p.periodDays), 40, 400), ph: r() * 6.283, ux: ux, uz: uz });
      });
    });
  }

  function buildRemnants() {
    var defs = [
      { id: 'sun-white-dwarf', name: 'Solens vita dvärg', pos: SUN_POS.clone(), win: [10.3, 15], R: 5, col: [0.8, 0.88, 1], I: 0.9, real: 'theory',
        desc: 'Det här blir kvar av solen: en vit dvärg, stor som jorden men med ungefär halva solens massa. Ingen fusion pågår längre – den lyser av gammal värme och svalnar i biljoner år.' },
      { id: 'white-dwarf', name: 'Svalnande vit dvärg', pos: HR.world.place('star:white-dwarf', 700, 1300, 200), win: [12, 15.5], R: 5, col: [1, 0.86, 0.66], I: 0.6, real: true,
        desc: 'En utbränd stjärnkärna av kol och syre, ungefär lika stor som jorden. Vita dvärgar finns redan idag (Sirius B är den närmaste), men i den här tiden är de det ljusaste som finns kvar.' },
      { id: 'last-red-dwarf', name: 'En av de sista röda dvärgarna', pos: HR.world.place('star:last-red-dwarf', 400, 1000, 200), win: [12, 14], R: 10, col: [1, 0.5, 0.26], I: 0.5, real: 'theory',
        desc: 'Röda dvärgar bränner sitt väte så långsamt att de minsta kan lysa i biljoner år – hundratals gånger längre än universum hittills har funnits. När de slocknar är stjärnornas tid över.' },
      { id: 'black-dwarf', name: 'Svart dvärg', pos: SUN_POS.clone(), win: [15, 37], R: 5, col: [0.16, 0.06, 0.04], I: 0.22, real: 'theory',
        desc: 'En vit dvärg som har svalnat tills den inte lyser längre. Ingen sådan finns ännu – universum är alldeles för ungt. Det tar uppskattningsvis 10¹⁵ år eller mer.' }
    ];
    defs.forEach(function (d) {
      add({ id: 'star:' + d.id, kind: 'star', type: 'remnant', name: d.name, position: d.pos, radius: d.R, existsLogT: d.win, real: d.real, desc: d.desc, data: d, _say: d.name + '. ' + d.desc });
      glow(d.pos, d.col, d.R * 3.2, 0.004 * (0.4 + d.I), d.I, 3, d.win);
      starSpecs.push({ pos: d.pos, col: d.col, R: d.R, seed: d.R, gran: d.id === 'last-red-dwarf' ? 6 : 14, act: d.id === 'last-red-dwarf' ? 1 : 0.05, life: d.win });
    });
  }

  // ---------- djuprymden ----------
  var DEEP_R = {
    'milky-way-centre': 330, 'large-magellanic-cloud': 300, 'small-magellanic-cloud': 220, 'andromeda-m31': 600, 'triangulum-m33': 300,
    'whirlpool-m51': 330, 'sombrero-m104': 300, 'm87-virgo-a': 380, 'virgo-cluster': 600, 'great-attractor': 500, 'laniakea': 600,
    'bootes-void': 600, 'jades-gs-z14-0': 150, 'orion-nebula-m42': 360, 'ring-nebula-m57': 150, 'crab-nebula-m1': 200,
    'eagle-nebula-m16': 340, 'carina-nebula': 420, 'omega-centauri': 220, 'm13-hercules': 190
  };
  var NEB_WIN = [NOW - 0.004, NOW + 0.004];     // gasmoln lever bara några tiotal miljoner år
  function deepWindow(o) {
    if (o.type === 'nebula' || o.type === 'supernova-remnant') return NEB_WIN;
    if (o.type === 'globular') return [8.7, 13];
    if (o.id === 'andromeda-m31') return [9.0, Math.log10(NOWY + 4.5e9)];           // krockar med Vintergatan om ca 4,5 miljarder år
    if (o.id === 'large-magellanic-cloud' || o.id === 'small-magellanic-cloud') return [9.0, 10.6];
    if (o.id === 'jades-gs-z14-0') return [8.45, 12];                                 // sedd 290 miljoner år efter Big Bang
    if (o.type === 'structure' || o.type === 'galaxy-cluster') return [9.3, 10.9];   // expansionen drar isär superhoparna
    if (o.type === 'void') return [9.3, 12];
    return clampWin([8.9, 12], 'galaxies');
  }
  var deepEnts = {};
  function buildDeep() {
    var list = (TG.deepSky || []).slice().sort(function (a, b) { return (a.distanceLy || 1e12) - (b.distanceLy || 1e12); });
    var n = list.length;
    list.forEach(function (o, i) {
      var R = DEEP_R[o.id] || 260, a = 3000 + 4300 * (i / Math.max(1, n - 1));
      var pos = HR.world.place('deep:' + o.id, a, a + 600, 620), win = deepWindow(o);
      var dist = o.distanceLy ? lyText(o.distanceLy) : null;
      var e = add({
        id: 'deep:' + o.id, kind: 'deep', type: o.type, name: o.name, position: pos, radius: R, existsLogT: win, real: o.real !== false,
        desc: o.desc + (dist ? ' Avstånd: ' + dist + (o.redshift ? ' i ljusets restid (rödförskjutning z = ' + U.fmtNum(o.redshift, 1) + ')' : '') + '.' : '') + (o.sizeLy ? ' Storlek: ungefär ' + lyText(o.sizeLy) + ' tvärs över.' : ''),
        data: o, distanceLy: o.distanceLy,
        _say: o.desc.length <= 170 ? o.name + ': ' + o.desc : o.name + (dist ? ', ' + dist + ' från jorden.' : '.') + ' Flyg runt och se den från flera håll.'
      });
      deepEnts[o.id] = e;
    });
  }

  // ---------- radiokällor ----------
  var srcEnts = {};
  function buildSources() {
    var S = D.sources && D.sources.list; if (!S) return;
    var bhIds = {};
    ((D.blackholes && D.blackholes.catalog) || []).forEach(function (b) { bhIds[b.id] = 1; });
    var skip = { 'sun-f107': 1, 'jupiter-decametric': 1, 'saturn-skr': 1 };
    var list = S.filter(function (s) {
      if (skip[s.id]) return false;
      if (bhIds[s.id] || bhIds[s.id.replace('sgr-a-star', 'sagittarius-a-star')]) return false;   // svarta hål ägs av blackhole-modulen
      return true;
    }).slice().sort(function (a, b) { return (a.distanceLy || 0) - (b.distanceLy || 0); });
    var n = list.length;
    list.forEach(function (s, i) {
      var t = s.type, a = 1500 + 3000 * (i / Math.max(1, n - 1)), pos;
      var R = t === 'snr' ? 170 : t === 'maser' ? 80 : (t === 'radio-galaxy' || t === 'quasar' || t === 'agn') ? 55 : t === 'frb' ? 7 : 8;
      if (s.id === 'crab-pulsar' && deepEnts['crab-nebula-m1']) pos = deepEnts['crab-nebula-m1'].position.clone();
      else if (s.id === 'orion-kl-maser' && deepEnts['orion-nebula-m42']) { pos = deepEnts['orion-nebula-m42'].position.clone().add(new V3(70, 40, 30)); R = 45; }
      else pos = HR.world.place('source:' + s.id, a, a + 500, 380);
      var win = s.existsLogT ? s.existsLogT.slice() : [8.5, 14];
      if (s.id === 'crab-pulsar' || s.id === 'cassiopeia-a') win = [Math.max(win[0], NEB_WIN[0]), win[1]];   // supernovorna sågs år 1054 och omkring 1680
      if (s.id === 'orion-kl-maser') win = NEB_WIN;
      var per = s.periodS ? (s.periodS < 1 ? U.fmtNum(s.periodS * 1000, 3) + ' ms' : U.fmtNum(s.periodS, 4) + ' s') : null;
      var e = add({
        id: 'source:' + s.id, kind: 'source', type: t, name: s.name, position: pos, radius: R, existsLogT: win, real: s.real !== false,
        freq: s.freq, bandwidthHz: s.bandwidthHz, power: t === 'frb' ? 0.8 : 1, range: 4500,
        signal: { kind: (s.sound && s.sound.kind) || 'hiss', rateHz: (s.sound && s.sound.rateHz) || 0 },
        desc: s.desc + ' Frekvens: ' + U.fmtFreq(s.freq) + '.' + (per ? ' Period: ' + per + '.' : '') + (s.distanceLy ? ' Avstånd: ' + lyText(s.distanceLy) + '.' : ''),
        data: s, distanceLy: s.distanceLy,
        _say: typeName(t) + ': ' + s.name + '. Den sänder kring ' + U.fmtFreq(s.freq) + ' – ställ in mottagaren där och rikta nosen hit.' +
          (per && s.periodS < 0.4 ? ' Verklig period ' + per + '; strålarna visas nedsaktade.' : '')
      });
      srcEnts[s.id] = e;
    });
  }

  // ---------- SETI-ekon ----------
  var echoEnts = {};
  var ECHO = {
    'project-ozma': { kind: 'hum', rate: 0 }, 'arecibo-message': { kind: 'pulse', rate: 10 }, 'wow-signal': { kind: 'hum', rate: 0 },
    'perytons': { kind: 'chirp', rate: 1 }, 'cosmic-call': { kind: 'pulse', rate: 4 }, 'lorimer-burst': { kind: 'burst', rate: 0.2 },
    'shgb02-14a': { kind: 'hum', rate: 0 }, 'hd-164595': { kind: 'hum', rate: 0 }, 'blc1': { kind: 'hum', rate: 0 }
  };
  function buildEchoes() {
    var ev = D.seti && D.seti.events; if (!ev) return;
    var win = [10.13, 10.15];
    ev.forEach(function (x) {
      var c = ECHO[x.id]; if (!c || typeof x.freq !== 'number') return;      // LGM-1 och FRB-händelserna finns redan som källor
      if (x.id === 'arecibo-message' && D.seti.arecibo && D.seti.arecibo.bitRate) c.rate = D.seti.arecibo.bitRate;
      var pos = HR.world.place('echo:' + x.id, 900, 2600, 240);
      var e = add({
        id: 'echo:' + x.id, kind: 'echo', type: x.status, name: x.name, position: pos, radius: 6, existsLogT: win, real: x.real !== false,
        freq: x.freq, bandwidthHz: x.bandwidthHz || 2000, power: 0.42, range: 2300, signal: { kind: c.kind, rateHz: c.rate },
        desc: x.desc + ' ' + (x.explanation || '') + ' Frekvens: ' + U.fmtFreq(x.freq) + ' (' + x.year + ').', data: x,
        _say: 'Ett eko ur SETI-historien: ' + x.name + ', ' + x.year + ', på ' + U.fmtFreq(x.freq) + '. ' + (x.explanation || '')
      });
      echoEnts[x.id] = e;
      glow(pos, x.status === 'unexplained' ? [1, 0.72, 0.3] : [0.5, 0.86, 1], 9, 0.0045, 0.75, 2, win);
    });
  }
  function placeEchoes() {       // körs vid 'ready' när andra moduler har lagt ut sina objekt
    function toward(e, target, dist, off) {
      if (!e || !target) return;
      var d = target.clone(); if (d.lengthSq() < 1) return; d.normalize().multiplyScalar(dist); if (off) d.add(off);
      e.position.copy(d);
    }
    var g = HR.world.get.bind(HR.world);
    var prox = g('star:proxima-centauri'), tau = g('star:tau-ceti'), earth = g('planet:earth');
    if (echoEnts['blc1'] && prox) echoEnts['blc1'].position.copy(prox.position).add(new V3(46, 22, -30));
    if (echoEnts['project-ozma'] && tau) echoEnts['project-ozma'].position.copy(tau.position).add(new V3(-70, 34, 40));
    if (echoEnts['perytons'] && earth) echoEnts['perytons'].position.copy(earth.position).add(new V3(120, 46, 60));
    var m13 = deepEnts['m13-hercules'], mw = deepEnts['milky-way-centre'], smc = deepEnts['small-magellanic-cloud'];
    toward(echoEnts['arecibo-message'], m13 && m13.position, 520);                       // sändes mot M13
    toward(echoEnts['wow-signal'], mw && mw.position, 1700, new V3(160, 120, -90));    // kom från Skytten
    toward(echoEnts['lorimer-burst'], smc && smc.position, 2400, new V3(-140, 90, 60));
  }

  // ============================================================================================
  //  GRAFIK
  // ============================================================================================
  var GL_NOISE3 = [
    'float h3(vec3 p){ p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
    'float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),',
    '             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }',
    'float fbm3(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * n3(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s; }'
  ].join('\n');
  var GL_NOISE2 = [
    'float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    'float n2(vec2 x){ vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }',
    'float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < OCT; i++) { s += a * n2(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= 0.5; } return s; }',
    'float ridge(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < OCT; i++) { float n = 1.0 - abs(n2(p) * 2.0 - 1.0); s += a * n * n; p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; } return s; }'
  ].join('\n');
  var uTime = { value: 0 }, uLogT = { value: NOW }, uPx = { value: 600 };
  function mat(o) {
    o.uniforms = Object.assign({ uTime: uTime, uLogT: uLogT }, o.uniforms || {});
    var m = new THREE.ShaderMaterial(o); mats.push(m); return m;
  }
  function instGeo(base, count, attrs) {
    var g = new THREE.InstancedBufferGeometry();
    g.index = base.index; for (var k in base.attributes) g.setAttribute(k, base.attributes[k]);
    for (var name in attrs) g.setAttribute(name, new THREE.InstancedBufferAttribute(attrs[name].a, attrs[name].n));
    g.instanceCount = count; return g;
  }
  function fill(arr, i, n, v) { for (var k = 0; k < n; k++) arr[i * n + k] = v[k]; }
  function addMesh(obj, order) { obj.frustumCulled = false; obj.renderOrder = order || 0; obj.matrixAutoUpdate = false; HR.scene.add(obj); return obj; }

  // ---- glöd ----
  function buildGlows() {
    var n = glows.length; if (!n) return;
    var P = new Float32Array(n * 3), C = new Float32Array(n * 3), Q = new Float32Array(n * 4), F = new Float32Array(n * 4);
    glows.forEach(function (g, i) {
      fill(P, i, 3, [g.pos.x, g.pos.y, g.pos.z]); fill(C, i, 3, g.col); fill(Q, i, 4, [g.R, g.minAng, g.I, g.style]); fill(F, i, 4, [g.life[0], g.life[1], g.fr, g.fa]);
    });
    var geo = instGeo(new THREE.PlaneGeometry(2, 2), n, { iPos: { a: P, n: 3 }, iCol: { a: C, n: 3 }, iParm: { a: Q, n: 4 }, iFx: { a: F, n: 4 } });
    var m = mat({
      vertexShader: [
        'attribute vec3 iPos; attribute vec3 iCol; attribute vec4 iParm; attribute vec4 iFx; uniform float uTime, uLogT;',
        'varying vec2 vUv; varying vec3 vCol; varying float vStyle; varying float vK;',
        'void main(){',
        '  vUv = position.xy; vec4 mv = viewMatrix * vec4(iPos, 1.0); float d = length(mv.xyz);',
        '  float style = iParm.w; float s = max(iParm.x, d * iParm.y);',
        '  float I = iParm.z * mix(1.0, 0.55, smoothstep(1500.0, 9000.0, d));',
        '  float ph = iPos.x * 0.731 + iPos.z * 0.317;',
        '  if (style > 3.5 && style < 4.5) {',                                 // FRB: slumpvisa blixtar
        '    float tt = uTime * iFx.z + ph; float k = floor(tt); float on = step(0.4, fract(sin(k * 91.7 + ph) * 43758.5453));',
        '    float fl = on * exp(-fract(tt) * 14.0); I *= fl; s *= 0.35 + 1.4 * fl;',
        '  } else if (style > 4.5 && style < 5.5) {',                          // magnetar: våldsamt flimmer
        '    float k2 = floor(uTime * 13.0); I *= 0.45 + 1.5 * step(0.72, fract(sin(k2 * 12.9898 + ph) * 43758.5453)) + 0.25 * sin(uTime * 31.0 + ph);',
        '  } else if (iFx.w > 0.0) { I *= 1.0 - iFx.w + iFx.w * (0.5 + 0.5 * sin(uTime * iFx.z + ph)); }',
        '  mv.xy += position.xy * s; gl_Position = projectionMatrix * mv;',
        '  if (uLogT < iFx.x || uLogT > iFx.y || I <= 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
        '  vCol = iCol; vK = I; vStyle = style;',
        '}'].join('\n'),
      fragmentShader: [
        'varying vec2 vUv; varying vec3 vCol; varying float vStyle; varying float vK; uniform float uTime;',
        'void main(){',
        '  float r = length(vUv); if (r > 1.0) discard; float a; float edge = 1.0 - smoothstep(0.55, 1.0, r);',
        '  if (vStyle < 0.5) {',
        '    a = exp(-r * r * 26.0) * 1.5 + 0.3 / (1.0 + r * r * 26.0);',
        '    a += (exp(-abs(vUv.y) * 70.0) + exp(-abs(vUv.x) * 70.0)) * exp(-r * 4.5) * 0.3;',
        '  } else if (vStyle < 1.5) { a = exp(-r * r * 5.0) * 0.8; }',
        '  else if (vStyle < 2.5) {',
        '    float ang = atan(vUv.y, vUv.x);',
        '    a = exp(-pow((r - 0.55) / 0.06, 2.0)) * (0.45 + 0.55 * sin(ang * 5.0 + uTime * 2.6)) + exp(-pow((r - 0.3) / 0.04, 2.0)) * (0.3 + 0.3 * sin(ang * 3.0 - uTime * 3.4));',
        '    a += exp(-r * r * 90.0) * (0.9 + 0.5 * sin(uTime * 6.0));',
        '  } else {',
        '    a = exp(-r * r * 110.0) * 2.4 + 0.1 / (1.0 + r * r * 50.0);',
        '    a += (exp(-abs(vUv.y) * 90.0) + exp(-abs(vUv.x) * 90.0)) * exp(-r * 3.5) * 0.7;',
        '  }',
        '  gl_FragColor = vec4(vCol * a * edge * vK, 1.0);',
        '}'].join('\n'),
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false
    });
    addMesh(new THREE.Mesh(geo, m), 20);
  }

  // ---- stjärnytor ----
  function buildStarMesh() {
    var n = starSpecs.length; if (!n) return;
    var P = new Float32Array(n * 3), C = new Float32Array(n * 3), Q = new Float32Array(n * 4), L = new Float32Array(n * 2);
    starSpecs.forEach(function (s, i) { fill(P, i, 3, [s.pos.x, s.pos.y, s.pos.z]); fill(C, i, 3, s.col); fill(Q, i, 4, [s.R, s.seed, s.gran, s.act]); fill(L, i, 2, s.life); });
    var geo = instGeo(new THREE.SphereGeometry(1, HR.lowPower ? 32 : 48, HR.lowPower ? 20 : 28), n, { iPos: { a: P, n: 3 }, iCol: { a: C, n: 3 }, iParm: { a: Q, n: 4 }, iLife: { a: L, n: 2 } });
    var m = mat({
      vertexShader: [
        'attribute vec3 iPos; attribute vec3 iCol; attribute vec4 iParm; attribute vec2 iLife; uniform float uLogT;',
        'varying vec3 vN; varying vec3 vW; varying vec3 vCol; varying vec4 vParm;',
        'void main(){ vN = position; vec3 w = iPos + position * iParm.x; vW = w; vCol = iCol; vParm = iParm;',
        '  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);',
        '  if (uLogT < iLife.x || uLogT > iLife.y || distance(cameraPosition, iPos) > iParm.x * 500.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }'].join('\n'),
      fragmentShader: [
        'varying vec3 vN; varying vec3 vW; varying vec3 vCol; varying vec4 vParm; uniform float uTime;', GL_NOISE3,
        'void main(){',
        '  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW); float mu = clamp(dot(N, V), 0.0, 1.0);',
        '  float seed = vParm.y; float ang = uTime * 0.012 + seed; float ca = cos(ang), sa = sin(ang);',
        '  vec3 Pn = vec3(N.x * ca - N.z * sa, N.y, N.x * sa + N.z * ca);',
        '  vec3 p = Pn * vParm.z + vec3(seed * 13.1, 0.0, seed * 7.7);',
        '  float warp = fbm3(p * 0.5 + vec3(0.0, uTime * 0.03, 0.0));',
        '  float cells = n3(p * 2.6 + warp * 2.5 + vec3(0.0, 0.0, uTime * 0.12));',
        '  float gran = 0.55 * fbm3(p + warp * 1.5 - vec3(uTime * 0.04, 0.0, 0.0)) + 0.45 * cells;',
        '  float spots = smoothstep(0.6, 0.74, fbm3(Pn * 2.3 + vec3(seed * 3.3, seed, uTime * 0.004))) * vParm.w;',
        '  float limb = 1.0 - 0.7 * (1.0 - pow(mu, 0.5));',
        '  float ct = 0.4 + 0.6 * vParm.w; vec3 c = vCol * (0.95 - 0.55 * ct + 1.1 * ct * gran);',
        '  c = mix(c, vec3(1.0, 0.98, 0.94) * max(max(vCol.r, vCol.g), vCol.b), smoothstep(0.5, 0.85, gran) * 0.3);',
        '  c *= 1.0 - 0.72 * spots;',
        '  c *= limb * 1.3;',
        '  c *= mix(vec3(1.0, 0.66, 0.42), vec3(1.0), smoothstep(0.0, 0.55, mu));',
        '  gl_FragColor = vec4(c, 1.0);',
        '}'].join('\n')
    });
    addMesh(new THREE.Mesh(geo, m), 1);
  }

  // ---- planeter ----
  function buildPlanetMesh() {
    var n = planetSpecs.length; if (!n) return;
    var P = new Float32Array(n * 3), Q = new Float32Array(n * 4), A = new Float32Array(n * 3), B = new Float32Array(n * 3), AT = new Float32Array(n * 3),
      LP = new Float32Array(n * 3), LC = new Float32Array(n * 3), L = new Float32Array(n * 2);
    planetSpecs.forEach(function (s, i) {
      s.i = i; fill(P, i, 3, [s.pos.x, s.pos.y, s.pos.z]); fill(Q, i, 4, [s.R, s.seed, s.type, s.atmo]); fill(A, i, 3, s.A); fill(B, i, 3, s.B); fill(AT, i, 3, s.at);
      fill(LP, i, 3, [s.light.x, s.light.y, s.light.z]); fill(LC, i, 3, s.lcol); fill(L, i, 2, s.life);
    });
    var geo = instGeo(new THREE.SphereGeometry(1, HR.lowPower ? 28 : 40, HR.lowPower ? 18 : 26), n, {
      iPos: { a: P, n: 3 }, iParm: { a: Q, n: 4 }, iColA: { a: A, n: 3 }, iColB: { a: B, n: 3 }, iAt: { a: AT, n: 3 }, iLight: { a: LP, n: 3 }, iLCol: { a: LC, n: 3 }, iLife: { a: L, n: 2 }
    });
    planetPosAttr = geo.attributes.iPos; planetPosAttr.setUsage(THREE.DynamicDrawUsage);
    var m = mat({
      vertexShader: [
        'attribute vec3 iPos; attribute vec4 iParm; attribute vec3 iColA; attribute vec3 iColB; attribute vec3 iAt; attribute vec3 iLight; attribute vec3 iLCol; attribute vec2 iLife; uniform float uLogT;',
        'varying vec3 vN; varying vec3 vW; varying vec3 vC; varying vec4 vParm; varying vec3 vA; varying vec3 vB; varying vec3 vAt; varying vec3 vL; varying vec3 vLC;',
        'void main(){ vN = position; vec3 w = iPos + position * iParm.x; vW = w; vC = iPos; vParm = iParm; vA = iColA; vB = iColB; vAt = iAt; vL = iLight; vLC = iLCol;',
        '  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);',
        '  if (uLogT < iLife.x || uLogT > iLife.y || distance(cameraPosition, iPos) > iParm.x * 700.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }'].join('\n'),
      fragmentShader: [
        'varying vec3 vN; varying vec3 vW; varying vec3 vC; varying vec4 vParm; varying vec3 vA; varying vec3 vB; varying vec3 vAt; varying vec3 vL; varying vec3 vLC; uniform float uTime;', GL_NOISE3,
        'void main(){',
        '  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW); vec3 L = normalize(vL - vC);',
        '  float mu = clamp(dot(N, V), 0.0, 1.0); float seed = vParm.y, type = vParm.z, atmo = vParm.w;',
        '  float ang = uTime * 0.025 + seed; float ca = cos(ang), sa = sin(ang);',
        '  vec3 P = vec3(N.x * ca - N.z * sa, N.y, N.x * sa + N.z * ca); vec3 so = vec3(seed * 5.1, seed * 2.3, seed * 9.7);',
        '  vec3 alb; float spec = 0.0; float land = 1.0; float cloud = 0.0; float city = 0.0;',
        '  if (type < 0.5) {',                                                       // sten
        '    float h = fbm3(P * 2.1 + so); float d = fbm3(P * 7.5 + so * 2.0); float cr = smoothstep(0.62, 0.66, n3(P * 6.0 + so)) * 0.25;',
        '    alb = mix(vB, vA, smoothstep(0.32, 0.68, h)) * (0.62 + 0.75 * d) * (1.0 - cr);',
        '    alb = mix(alb, vec3(0.9, 0.93, 0.97), smoothstep(0.8, 0.9, abs(P.y) + 0.12 * d) * step(0.4, atmo));',
        '    if (atmo > 0.8) { cloud = smoothstep(0.52, 0.72, fbm3(P * 3.0 + so + vec3(uTime * 0.01, 0.0, 0.0))) * 0.55; alb = mix(alb, vec3(0.9), cloud); }',
        '  } else if (type < 1.5) {',                                                // gas
        '    float w = fbm3(vec3(P.x * 1.6, P.y * 5.0, P.z * 1.6) + so);',
        '    float nb = 9.0 + 7.0 * fract(seed);',
        '    float b = sin((P.y + (w - 0.5) * 0.22) * nb) * 0.5 + 0.5;',
        '    float fine = fbm3(vec3(P.x * 3.0, P.y * 22.0, P.z * 3.0) + so + vec3(uTime * 0.01, 0.0, 0.0));',
        '    alb = mix(vB, vA, smoothstep(0.2, 0.8, b)) * (0.72 + 0.56 * fine);',
        '    float st = 1.0 - smoothstep(0.0, 0.13, length(vec2((P.y + 0.3) * 1.9, atan(P.z, P.x) * 0.5 - 0.3 + fract(seed * 3.0))));',
        '    alb = mix(alb, vB * vec3(1.25, 0.7, 0.55), st * 0.8);',
        '  } else if (type < 2.5) {',                                                // jorden
        '    float h = fbm3(P * 1.7 + so) + 0.3 * fbm3(P * 5.5 + so); land = smoothstep(0.6, 0.64, h);',
        '    float d2 = fbm3(P * 9.0 + so);',
        '    vec3 lc = mix(vA, vec3(0.5, 0.42, 0.26), smoothstep(0.35, 0.75, d2 + (0.3 - abs(P.y)) * 0.4));',
        '    alb = mix(vB * (0.8 + 0.5 * d2), lc, land);',
        '    alb = mix(alb, vec3(0.93, 0.96, 1.0), smoothstep(0.84, 0.9, abs(P.y) + 0.1 * d2));',
        '    cloud = smoothstep(0.5, 0.72, fbm3(P * 2.6 + vec3(uTime * 0.012, seed, 0.0)) * 0.8 + 0.25 * fbm3(P * 8.0 - vec3(uTime * 0.02, 0.0, seed)));',
        '    alb = mix(alb, vec3(0.96), cloud * 0.9);',
        '    vec3 Hh = normalize(L + V); spec = pow(max(dot(N, Hh), 0.0), 60.0) * (1.0 - land) * (1.0 - cloud) * 0.9;',
        '    city = land * smoothstep(0.7, 0.9, n3(P * 46.0 + so)) * smoothstep(0.5, 0.62, fbm3(P * 5.0 + so * 1.7)) * (1.0 - cloud);',
        '  } else {',                                                                // is
        '    float cr2 = 1.0 - abs(n3(P * 5.0 + so) * 2.0 - 1.0); float cr3 = 1.0 - abs(n3(P * 11.0 - so) * 2.0 - 1.0);',
        '    alb = mix(vA, vB, smoothstep(0.86, 0.98, max(cr2, cr3)) * 0.8) * (0.85 + 0.25 * fbm3(P * 3.0 + so));',
        '  }',
        '  float day = dot(N, L); float lit = smoothstep(-0.16, 0.5, day);',
        '  vec3 col = alb * vLC * lit + alb * vec3(0.06, 0.075, 0.115) + vLC * spec * lit;',
        '  col += vec3(1.0, 0.72, 0.36) * city * (1.0 - smoothstep(-0.2, 0.05, day)) * step(1.5, atmo) * 0.95;',
        '  float am = min(atmo, 1.0); float rim = pow(1.0 - mu, 2.6);',
        '  col = mix(col, vAt * vLC * lit, 0.14 * am);',
        '  float back = pow(max(dot(-V, L), 0.0), 3.0);',
        '  col += vAt * rim * am * (smoothstep(-0.45, 0.35, day) + back * 1.1) * max(vLC.r, max(vLC.g, vLC.b));',
        '  col += vAt * pow(1.0 - mu, 6.0) * am * back * 1.6;',
        '  col += vAt * vec3(1.0, 0.55, 0.3) * rim * am * (1.0 - smoothstep(0.0, 0.3, abs(day))) * 0.35;',   // skymningsband
        '  gl_FragColor = vec4(col, 1.0);',
        '}'].join('\n')
    });
    addMesh(new THREE.Mesh(geo, m), 2);
  }

  function buildSaturnRing() {
    if (!saturnRing) return;
    var R = saturnRing.radius, geo = new THREE.RingGeometry(R * 1.22, R * 2.25, 96, 1);
    var m = mat({
      uniforms: { uC: { value: saturnRing.position }, uR: { value: R }, uSun: { value: SUN_POS } },
      vertexShader: 'varying vec3 vL; varying vec3 vW; void main(){ vL = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: [
        'varying vec3 vL; varying vec3 vW; uniform vec3 uC, uSun; uniform float uR;',
        'float h1(float x){ return fract(sin(x * 127.1) * 43758.5453); }',
        'float n1(float x){ float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h1(i), h1(i + 1.0), f); }',
        'void main(){',
        '  float t = (length(vL) / uR - 1.22) / 1.03;',
        '  float a = 0.55 * n1(t * 60.0) + 0.3 * n1(t * 190.0) + 0.3;',
        '  a *= smoothstep(0.0, 0.03, t) * (1.0 - smoothstep(0.96, 1.0, t));',
        '  a *= 1.0 - 0.92 * (smoothstep(0.685, 0.7, t) - smoothstep(0.745, 0.76, t));',      // Cassinis delning
        '  a *= mix(0.45, 1.0, smoothstep(0.02, 0.28, t));',                                   // C-ringen är tunn
        '  vec3 Ld = normalize(uSun - uC); vec3 rel = vW - uC; float al = dot(rel, Ld); float pr = length(rel - al * Ld);',
        '  float sh = (al < 0.0) ? smoothstep(uR * 0.96, uR * 1.03, pr) : 1.0;',
        '  vec3 col = mix(vec3(0.62, 0.52, 0.4), vec3(0.95, 0.88, 0.72), n1(t * 23.0 + 4.0)) * (0.05 + 1.0 * sh);',
        '  gl_FragColor = vec4(col * a, a);',
        '}'].join('\n'),
      side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor
    });
    var mesh = new THREE.Mesh(geo, m); mesh.rotation.x = -Math.PI / 2 + 0.466; mesh.rotation.z = 0.3; mesh.renderOrder = 3;
    mesh.position.copy(saturnRing.position);
    saturnRing.object3D = mesh; HR.scene.add(mesh); mesh.visible = !!saturnRing.active;
  }

  // ---- punktmoln ----
  function PB(cap) { this.p = new Float32Array(cap * 3); this.c = new Float32Array(cap * 3); this.a = new Float32Array(cap * 4); this.n = 0; this.cap = cap; }
  PB.prototype.pt = function (x, y, z, col, k, size, tw, life) {
    if (this.n >= this.cap) return; var i = this.n++;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.c[i * 3] = col[0] * k; this.c[i * 3 + 1] = col[1] * k; this.c[i * 3 + 2] = col[2] * k;
    this.a[i * 4] = size; this.a[i * 4 + 1] = tw; this.a[i * 4 + 2] = life[0]; this.a[i * 4 + 3] = life[1];
  };
  var tmpV = new V3(), tmpQ = new THREE.Quaternion(), UPY = new V3(0, 1, 0);
  function orient(center, inclDeg, seed) {     // skivans normal: inclDeg från siktlinjen mot hemmet
    var los = center.clone().multiplyScalar(-1).normalize(), r = U.rng('ori:' + seed);
    var perp = new V3(r() - 0.5, r() - 0.5, r() - 0.5).cross(los).normalize(), i = inclDeg * Math.PI / 180;
    var nrm = los.multiplyScalar(Math.cos(i)).addScaledVector(perp, Math.sin(i)).normalize();
    return new THREE.Quaternion().setFromUnitVectors(UPY, nrm);
  }
  function put(pb, c, q, x, y, z, col, k, size, tw, life) { tmpV.set(x, y, z); if (q) tmpV.applyQuaternion(q); pb.pt(c.x + tmpV.x, c.y + tmpV.y, c.z + tmpV.z, col, k, size, tw, life); }

  function genSpiral(pb, n, c, R, o, life, seed) {
    var r = U.rng('gal:' + seed), q = o.q, core = o.core, arm = o.arm, pink = [1, 0.42, 0.6];
    neb(c, R * 1.08, o.arms === 3 ? 7 : 6, o.wind, o.discI || 1, core, arm, life, q);
    for (var i = 0; i < n; i++) {
      var u = r();
      if (u < o.bulge) {
        var s = R * o.bulgeR; put(pb, c, q, gauss(r) * s, gauss(r) * s * (o.bulgeFlat || 0.7), gauss(r) * s, core, 0.45 + 0.5 * r(), R * (0.012 + 0.014 * r()), 0, life);
      } else if (u < o.bulge + 0.05) {
        var rh = R * 0.75 * Math.sqrt(r()), th0 = r() * 6.283; put(pb, c, q, Math.cos(th0) * rh, gauss(r) * R * 0.02, Math.sin(th0) * rh, mix3(core, arm, rh / R), 0.07, R * 0.16, 0, life);   // dis
      } else {
        var rad = R * Math.min(1, 0.06 + -Math.log(1 - r() * 0.97) * 0.3), t = rad / R;
        if (o.gap && t > o.gap[0] && t < o.gap[1]) { i--; continue; }
        var th = r() < 0.22 ? r() * 6.283 : Math.floor(r() * o.arms) * 6.283 / o.arms + o.wind * Math.log(1 + rad / (R * 0.14)) + gauss(r) * 0.2 * (1.25 - 0.7 * t);
        var col = mix3(core, arm, U.clamp((t - 0.1) / 0.45, 0, 1)), k = (0.22 + 0.4 * r()) * (1 - 0.35 * t), sz = R * (0.006 + 0.008 * r());
        if (r() < (o.hii == null ? 0.03 : o.hii) * 0.5 && t > 0.2) { col = pink; k = 0.7; sz *= 1.7; }
        put(pb, c, q, Math.cos(th) * rad, gauss(r) * R * o.thick * (1 - 0.5 * t), Math.sin(th) * rad, col, k, sz, 0, life);
      }
    }
  }
  function genBall(pb, n, c, R, o, life, seed) {          // elliptisk galax / klotformig hop (Plummer-profil)
    var r = U.rng('ball:' + seed);
    for (var i = 0; i < n; i++) {
      var u = Math.max(1e-4, r()), rr = Math.min(R, o.a * R / Math.sqrt(Math.pow(u, -2 / 3) - 1 + 1e-6));
      var z = r() * 2 - 1, a = r() * 6.283, s = Math.sqrt(1 - z * z), pick = r();
      var col = pick < (o.redFrac || 0) ? [1, 0.6, 0.32] : pick > 1 - (o.blueFrac || 0) ? [0.7, 0.82, 1] : o.col;
      put(pb, c, o.q, s * Math.cos(a) * rr * (o.sx || 1), z * rr * (o.sy || 1), s * Math.sin(a) * rr, col, (0.3 + 0.6 * r()) * (o.k || 1), R * (o.size || 0.012) * (0.6 + 0.9 * r()), o.tw || 0, life);
    }
  }
  function genIrregular(pb, n, c, R, o, life, seed) {
    var r = U.rng('irr:' + seed), clumps = [];
    for (var j = 0; j < 7; j++) clumps.push([gauss(r) * R * 0.3, gauss(r) * R * 0.12, gauss(r) * R * 0.22, R * (0.08 + 0.16 * r())]);
    for (var i = 0; i < n; i++) {
      if (r() < 0.45) { var t = gauss(r) * R * 0.36; put(pb, o.c2 || c, o.q, t, gauss(r) * R * 0.07, gauss(r) * R * 0.1 + t * 0.2, o.col, 0.3 + 0.5 * r(), R * 0.014, 0, life); }   // stav
      else { var cl = clumps[Math.floor(r() * clumps.length)], hot = r() < 0.12; put(pb, c, o.q, cl[0] + gauss(r) * cl[3], cl[1] + gauss(r) * cl[3] * 0.6, cl[2] + gauss(r) * cl[3], hot ? (o.hot || [1, 0.45, 0.62]) : o.col, hot ? 0.8 : 0.28 + 0.45 * r(), R * (hot ? 0.026 : 0.013), 0, life); }
    }
  }
  function genCluster(pb, n, c, R, o, life, seed) {       // galaxhop: varje punkt är en hel galax
    var r = U.rng('clu:' + seed);
    for (var i = 0; i < n; i++) {
      var rr = R * Math.pow(r(), o.conc || 1.6), z = r() * 2 - 1, a = r() * 6.283, s = Math.sqrt(1 - z * z);
      var col = r() < 0.7 ? o.col : [0.75, 0.84, 1];
      put(pb, c, null, s * Math.cos(a) * rr, z * rr * 0.75, s * Math.sin(a) * rr, col, 0.3 + 0.55 * r(), R * (0.014 + 0.03 * r() * r()), 0, life);
    }
  }
  function genFilaments(pb, n, c, R, o, life, seed) {     // Laniakea: strömmar av galaxer in mot attraktorn
    var r = U.rng('fil:' + seed), strands = 13, per = Math.floor(n / strands);
    for (var j = 0; j < strands; j++) {
      var z = r() * 2 - 1, a = r() * 6.283, s = Math.sqrt(1 - z * z), sx = s * Math.cos(a) * R, sy = z * R * 0.6, sz = s * Math.sin(a) * R;
      var bx = gauss(r) * R * 0.35, by = gauss(r) * R * 0.25, bz = gauss(r) * R * 0.35;
      for (var i = 0; i < per; i++) {
        var t = Math.pow(r(), 0.8), it = 1 - t, w = 2 * t * it, jit = R * 0.035 * (0.4 + t);
        put(pb, c, null, sx * t * t + bx * w + gauss(r) * jit, sy * t * t + by * w + gauss(r) * jit, sz * t * t + bz * w + gauss(r) * jit,
          mix3([1, 0.93, 0.8], o.col, t), 0.25 + 0.55 * r() * (1.2 - t), R * (0.01 + 0.02 * r() * r()), 0, life);
      }
    }
  }
  function genShell(pb, n, c, R, o, life, seed) {         // tomrum: galaxer bara i väggarna
    var r = U.rng('void:' + seed);
    for (var i = 0; i < n; i++) {
      var z = r() * 2 - 1, a = r() * 6.283, s = Math.sqrt(1 - z * z), rr = R * (0.88 + 0.3 * r() * r());
      put(pb, c, null, s * Math.cos(a) * rr, z * rr, s * Math.sin(a) * rr, r() < 0.5 ? [0.72, 0.8, 1] : [1, 0.86, 0.66], 0.2 + 0.4 * r(), R * (0.01 + 0.016 * r()), 0, life);
    }
  }
  function genField(pb, n, c, R, col, life, seed, tw, flat, big) {   // unga stjärnor i en nebulosa / masergnistor
    var r = U.rng('fld:' + seed);
    for (var i = 0; i < n; i++) {
      var hot = r() < 0.3;
      put(pb, c, null, gauss(r) * R * 0.3, gauss(r) * R * 0.3 * (flat || 1), gauss(r) * R * 0.3, hot ? [0.75, 0.86, 1] : col, (0.45 + 0.55 * r()) * (big ? 1.5 : 1), R * (0.008 + 0.016 * r() * r()) * (big || 1), tw, life);
    }
  }
  function genLoops(pb, n, c, R, col, life, seed) {       // magnetarens dipolfält: r = L sin²θ
    var r = U.rng('mag:' + seed), q = new THREE.Quaternion().setFromUnitVectors(UPY, U.dir('magax:' + seed));
    for (var i = 0; i < n; i++) {
      var Lr = R * (3 + 3.2 * Math.floor(r() * 3)), phi = Math.floor(r() * 8) * 0.785 + gauss(r) * 0.015, th = r() * Math.PI, rr = Lr * Math.sin(th) * Math.sin(th);
      put(pb, c, q, rr * Math.sin(th) * Math.cos(phi), rr * Math.cos(th), rr * Math.sin(th) * Math.sin(phi), col, 0.6 + 0.6 * r(), R * 0.2, 0.8, life);
    }
  }

  function buildPoints() {
    var budget = HR.lowPower ? 7600 : 23500, wsum = 0;
    pointJobs.forEach(function (j) { wsum += j.w; });
    var pb = new PB(budget);
    pointJobs.forEach(function (j) { var n = Math.max(8, Math.floor(budget * j.w / wsum) - 1); try { j.fn(pb, n); } catch (err) { HR.fail('objects.points', err); } });
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pb.p.subarray(0, pb.n * 3), 3));
    geo.setAttribute('aCol', new THREE.BufferAttribute(pb.c.subarray(0, pb.n * 3), 3));
    geo.setAttribute('aP', new THREE.BufferAttribute(pb.a.subarray(0, pb.n * 4), 4));
    pointsMat = mat({
      uniforms: { uPx: uPx },
      vertexShader: [
        'attribute vec3 aCol; attribute vec4 aP; uniform float uTime, uLogT, uPx; varying vec3 vCol;',
        'void main(){ vec4 mv = viewMatrix * vec4(position, 1.0); float d = max(-mv.z, 0.001); float px = aP.x * uPx / d; float k = 1.0;',
        '  if (px < 1.3) { k *= px * px / 1.69; px = 1.3; }',
        '  if (px > 34.0) { float f = 34.0 / px; k *= f * f; px = 34.0; }',
        '  float tw = aP.y; if (tw > 0.0) { float s = 0.5 + 0.5 * sin(uTime * (1.5 + fract(position.x * 0.37) * 5.0) + position.z * 3.1); k *= 1.0 - tw + tw * s * s * 2.2; }',
        '  gl_PointSize = px; gl_Position = projectionMatrix * mv; vCol = aCol * k;',
        '  if (uLogT < aP.z || uLogT > aP.w || mv.z > -1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }'].join('\n'),
      fragmentShader: 'varying vec3 vCol; void main(){ vec2 q = gl_PointCoord - 0.5; float r = dot(q, q) * 4.0; if (r > 1.0) discard; float a = exp(-r * 4.0) - 0.018; gl_FragColor = vec4(vCol * a, 1.0); }',
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false
    });
    addMesh(new THREE.Points(geo, pointsMat), 10);
  }

  // ---- nebulosor ----
  function neb(pos, R, mode, seed, inten, A, B, life, q) { nebSpecs.push({ pos: pos, R: R, mode: mode, seed: seed, I: inten, A: A, B: B, life: life, q: q }); }
  function buildNebulae() {
    var n = nebSpecs.length; if (!n) return;
    var P = new Float32Array(n * 3), Q = new Float32Array(n * 4), A = new Float32Array(n * 3), B = new Float32Array(n * 3), L = new Float32Array(n * 2), QQ = new Float32Array(n * 4);
    nebSpecs.forEach(function (s, i) { if (s.q) fill(QQ, i, 4, [s.q.x, s.q.y, s.q.z, s.q.w]); fill(P, i, 3, [s.pos.x, s.pos.y, s.pos.z]); fill(Q, i, 4, [s.R, s.mode, s.seed, s.I]); fill(A, i, 3, s.A); fill(B, i, 3, s.B); fill(L, i, 2, s.life); });
    var geo = instGeo(new THREE.PlaneGeometry(2, 2), n, { iPos: { a: P, n: 3 }, iParm: { a: Q, n: 4 }, iColA: { a: A, n: 3 }, iColB: { a: B, n: 3 }, iLife: { a: L, n: 2 }, iQ: { a: QQ, n: 4 } });
    var m = mat({
      defines: { OCT: HR.lowPower ? 4 : 5 },
      vertexShader: [
        'attribute vec3 iPos; attribute vec4 iParm; attribute vec3 iColA; attribute vec3 iColB; attribute vec2 iLife; attribute vec4 iQ; uniform float uLogT;',
        'varying vec2 vUv; varying vec4 vParm; varying vec3 vA; varying vec3 vB; varying float vFade;',
        'void main(){ vUv = position.xy; vParm = iParm; vA = iColA; vB = iColB;',
        '  vec3 toC = cameraPosition - iPos; float d = length(toC); toC /= max(d, 0.001);',
        '  vec3 up0 = abs(toC.y) > 0.96 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);',
        '  vec3 rt = normalize(cross(up0, toC)); vec3 up = cross(toC, rt);',
        '  vec3 w = iPos + (rt * position.x + up * position.y) * iParm.x;',
        '  vFade = smoothstep(iParm.x * 0.12, iParm.x * 0.8, d) * (1.0 - smoothstep(iParm.x * 40.0, iParm.x * 70.0, d));',
        '  if (dot(iQ, iQ) > 0.5) {',                                            // fast plan (galaxskiva) i stället för billboard
        '    vec3 v = vec3(position.x, 0.0, position.y) * iParm.x; v = v + 2.0 * cross(iQ.xyz, cross(iQ.xyz, v) + iQ.w * v);',
        '    w = iPos + v; vFade = 1.0 - smoothstep(iParm.x * 40.0, iParm.x * 70.0, d);',
        '  }',
        '  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);',
        '  if (uLogT < iLife.x || uLogT > iLife.y || vFade <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }'].join('\n'),
      fragmentShader: [
        'varying vec2 vUv; varying vec4 vParm; varying vec3 vA; varying vec3 vB; varying float vFade; uniform float uTime;', GL_NOISE2,
        'void main(){',
        '  vec2 uv = vUv; float r = length(uv); if (r > 1.0) discard;',
        '  float mode = vParm.y; vec2 so = vec2(vParm.z * 3.7, vParm.z * 1.9); float t = uTime * 0.01; vec3 col = vec3(0.0);',
        '  float mask = 1.0 - smoothstep(0.35, 1.0, r);',
        '  if (mode < 0.5) {',                                                   // emissionsmoln (Orion, Carina)
        '    vec2 w = vec2(fbm(uv * 1.5 + so + t), fbm(uv * 1.5 + so + 5.2 - t));',
        '    float dn = fbm(uv * 2.2 + so + w * 1.3);',
        '    float fan = smoothstep(-0.9, 0.5, uv.y + 0.35 * sin(uv.x * 2.4 + vParm.z)) ;',
        '    float body = smoothstep(0.34, 0.8, dn * (0.6 + 0.9 * mask) * (0.55 + 0.45 * fan));',
        '    float dust = smoothstep(0.42, 0.7, fbm(uv * 3.3 - so * 1.3 + w));',
        '    float core = exp(-dot(uv - vec2(0.08, -0.05), uv - vec2(0.08, -0.05)) * 9.0);',
        '    float fil = pow(clamp(ridge(uv * 2.6 + so + w) * 1.1, 0.0, 1.0), 3.0);',
        '    col = mix(vB, vA, smoothstep(0.25, 0.95, body * (0.5 + 0.8 * fil))) * body * (0.35 + 0.9 * fil) * (1.0 - 0.85 * dust);',
        '    col += mix(vA, vec3(0.8, 0.95, 1.0), 0.5) * core * (0.4 + 0.9 * dn) * (1.0 - 0.6 * dust);',
        '    col += vec3(0.25, 0.4, 0.75) * smoothstep(0.5, 0.9, fbm(uv * 1.9 + so * 2.1)) * mask * 0.13;',   // reflektionsdis
        '    col *= mask;',
        '  } else if (mode < 1.5) {',                                            // planetarisk nebulosa (Ringen)
        '    vec2 e = vec2(uv.x, uv.y * 1.22); float er = length(e); float ang = atan(e.y, e.x);',
        '    float fil = 0.7 + 0.5 * fbm(vec2(ang * 3.0, er * 6.0) + so);',
        '    float ring = exp(-pow((er - 0.5) / 0.1, 2.0)) * (0.35 + 0.9 * fil * fil);',
        '    float inner = (1.0 - smoothstep(0.0, 0.5, er)) * 0.3;',
        '    float halo = exp(-pow((er - 0.72) / 0.14, 2.0)) * 0.3 * fbm(vec2(ang * 5.0, er * 3.0) - so);',
        '    col = mix(vA, vec3(1.0, 0.85, 0.4), smoothstep(0.42, 0.58, er)) * ring;',
        '    col = mix(col, vB * ring * 1.2, smoothstep(0.52, 0.68, er));',
        '    col += vec3(0.25, 0.55, 0.9) * inner + vB * halo;',
        '  } else if (mode < 2.5) {',                                            // Krabban: filament + blå synkrotrondimma
        '    vec2 e = vec2(uv.x * 0.9 + uv.y * 0.22, uv.y * 1.2); float er = length(e);',
        '    float m2 = 1.0 - smoothstep(0.45, 0.82, er + 0.12 * fbm(uv * 3.0 + so));',
        '    float f1 = ridge(uv * 3.2 + so + 0.3 * fbm(uv * 2.0)); float f2 = ridge(uv * 6.5 - so);',
        '    float fil = pow(clamp(f1 * 1.15, 0.0, 1.0), 5.0) * 2.4 + pow(clamp(f2 * 1.1, 0.0, 1.0), 6.0) * 1.1;',
        '    col = mix(vB, vA, fbm(uv * 2.4 + so * 0.7)) * fil * m2 * (0.5 + 0.9 * smoothstep(0.0, 0.7, er));',
        '    col += vec3(0.42, 0.62, 1.0) * (1.0 - smoothstep(0.0, 0.62, er)) * (0.3 + 0.5 * fbm(uv * 2.6 - so + t * 3.0)) * 0.85;',
        '  } else if (mode < 3.5) {',                                            // Örnnebulosan: Skapelsens pelare
        '    float bg = fbm(uv * 1.6 + so + t); float bg2 = fbm(uv * 3.1 - so);',
        '    float bm = mask * smoothstep(0.3, 0.62, fbm(uv * 1.3 - so * 0.7) + 0.35 * mask);',
        '    col = mix(vec3(0.03, 0.2, 0.3), vec3(0.16, 0.5, 0.6), bg) * (0.2 + 1.8 * bg2 * bg2) * bm;',
        '    col += vec3(0.9, 0.55, 0.22) * smoothstep(0.45, 0.85, fbm(uv * 1.2 + so * 2.0)) * bm * 0.55;',
        '    float pm = 0.0; float rimG = 0.0;',
        '    for (int i = 0; i < 3; i++) {',
        '      float fi = float(i); float cx = -0.3 + 0.27 * fi; float top = 0.5 - 0.25 * fi - 0.05 * fi * fi;',
        '      float wob = (fbm(vec2(uv.y * 2.4 + fi * 7.0, fi) + so) - 0.5) * 0.26;',
        '      float wd = (0.085 - 0.012 * fi) * (1.0 + 1.2 * smoothstep(top, -0.9, uv.y)) * (0.75 + 0.5 * fbm(vec2(uv.y * 6.0, fi * 3.0) - so));',
        '      float dx = abs(uv.x - cx - wob * smoothstep(top - 0.9, top, uv.y) - (top - uv.y) * (0.1 * fi - 0.06)) / wd;',
        '      float cap = smoothstep(top + 0.02, top - 0.1, uv.y + 0.05 * dx * dx);',
        '      float body = (1.0 - smoothstep(0.75, 1.0, dx)) * cap;',
        '      rimG = max(rimG, (smoothstep(0.45, 0.95, dx) * (1.0 - smoothstep(0.95, 1.25, dx)) + smoothstep(top - 0.14, top, uv.y) * (1.0 - smoothstep(0.0, 1.1, dx))) * smoothstep(top + 0.06, top - 0.03, uv.y));',
        '      pm = max(pm, body);',
        '    }',
        '    float det = fbm(uv * 7.0 + so);',
        '    vec3 pil = mix(vB * 0.22, vA * 0.75, smoothstep(0.3, 0.9, det + uv.y * 0.35)) * (0.5 + 0.8 * det);',
        '    col = mix(col, pil, pm * 0.94);',
        '    col += vec3(1.0, 0.8, 0.45) * rimG * (0.5 + 0.7 * det) * 0.75 * smoothstep(-1.0, -0.3, uv.y);',
        '    col *= 1.0 - smoothstep(0.7, 1.0, r);',
        '  } else if (mode < 4.5) {',                                            // supernovarest: skal av trasiga filament
        '    float ang = atan(uv.y, uv.x); float wobR = r + 0.07 * (fbm(vec2(ang * 2.0, 1.0) + so) - 0.5);',
        '    float shell = exp(-pow((wobR - 0.66) / 0.1, 2.0));',
        '    float f1 = ridge(uv * 4.0 + so); float f2 = ridge(uv * 9.0 - so + f1);',
        '    float knots = pow(clamp(f1 * 1.2, 0.0, 1.0), 4.0) * 2.2 + pow(clamp(f2, 0.0, 1.0), 6.0) * 1.5;',
        '    float inside = (1.0 - smoothstep(0.3, 0.72, wobR));',
        '    vec3 tint = mix(vA, vB, fbm(uv * 2.3 + so * 1.9));',
        '    tint = mix(tint, vec3(0.4, 1.0, 0.55), smoothstep(0.62, 0.8, fbm(uv * 3.1 - so)) * 0.7);',
        '    col = tint * knots * (shell * 1.25 + inside * 0.3);',
        '    col += vec3(0.4, 0.55, 1.0) * exp(-pow((wobR - 0.76) / 0.035, 2.0)) * 0.55 * (0.5 + fbm(vec2(ang * 6.0, 2.0) - so));',   // yttre chockvåg
        '  } else if (mode > 5.5) {',                                            // spiralgalax sedd i sitt eget plan
        '    float arms = mode < 6.5 ? 2.0 : 3.0; float wind = vParm.z; float ang = atan(uv.y, uv.x);',
        '    float nz = fbm(uv * 5.0 + so); float nz2 = fbm(uv * 15.0 - so);',
        '    float ph = arms * (ang - wind * log(1.0 + r / 0.14)) + (nz - 0.5) * 2.4;',
        '    float arm = pow(0.5 + 0.5 * cos(ph), 2.2);',
        '    float lane = pow(0.5 + 0.5 * cos(ph + 1.15), 5.0);',
        '    float disc = exp(-r * 3.3);',
        '    float I = disc * (0.2 + 1.5 * arm * (0.5 + 1.0 * nz2));',
        '    I *= 1.0 - 0.75 * lane * smoothstep(0.04, 0.2, r) * (0.4 + nz);',
        '    col = mix(vA, vB, smoothstep(0.06, 0.4, r) * (0.3 + 0.7 * arm)) * I * 1.5;',
        '    col += vec3(1.0, 0.36, 0.52) * arm * disc * smoothstep(0.7, 0.86, n2(uv * 52.0 + so)) * smoothstep(0.12, 0.3, r) * 2.4;',
        '    col += vB * arm * disc * smoothstep(0.66, 0.9, n2(uv * 90.0 - so)) * 1.2;',
        '    col += vA * (exp(-r * r * 90.0) * 1.2 + exp(-r * r * 18.0) * 0.3);',
        '    col *= 1.0 - smoothstep(0.7, 1.0, r);',
        '  } else {',                                                            // mörkt molekylmoln (maser)
        '    float dn = fbm(uv * 2.0 + so + 0.6 * fbm(uv * 3.0 - so + t));',
        '    col = mix(vB, vA, dn) * smoothstep(0.3, 0.85, dn * (0.5 + mask)) * mask;',
        '    col += vA * exp(-r * r * 14.0) * 0.5;',
        '  }',
        '  gl_FragColor = vec4(col * vParm.w * vFade, 1.0);',
        '}'].join('\n'),
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide
    });
    addMesh(new THREE.Mesh(geo, m), 8);
  }

  // ---- strålar: pulsarkäglor och jetstrålar ----
  function beam(pos, axis, len, w, tilt, rate, col, mode, life) { beamSpecs.push({ pos: pos, axis: axis, len: len, w: w, tilt: tilt, rate: rate, col: col, mode: mode, life: life }); }
  function buildBeams() {
    var n = beamSpecs.length; if (!n) return;
    var SEG = 18, pos = [], nor = [], at = [], idx = [], v = 0;
    [1, -1].forEach(function (sg) {
      for (var j = 0; j <= SEG; j++) {
        var a = j / SEG * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a);
        pos.push(0, 0, 0, cx, sg, cz); nor.push(cx, 0, cz, cx, 0, cz); at.push(0, 1);
        if (j < SEG) { var b = v + j * 2; idx.push(b, b + 1, b + 3, b, b + 3, b + 2); }
      }
      v += (SEG + 1) * 2;
    });
    var base = new THREE.BufferGeometry();
    base.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); base.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    base.setAttribute('aT', new THREE.Float32BufferAttribute(at, 1)); base.setIndex(idx);
    var P = new Float32Array(n * 3), AX = new Float32Array(n * 3), Q = new Float32Array(n * 4), C = new Float32Array(n * 4), L = new Float32Array(n * 2);
    beamSpecs.forEach(function (s, i) { fill(P, i, 3, [s.pos.x, s.pos.y, s.pos.z]); fill(AX, i, 3, [s.axis.x, s.axis.y, s.axis.z]); fill(Q, i, 4, [s.len, s.w, s.tilt, s.rate]); fill(C, i, 4, [s.col[0], s.col[1], s.col[2], s.mode]); fill(L, i, 2, s.life); });
    var geo = instGeo(base, n, { iPos: { a: P, n: 3 }, iAxis: { a: AX, n: 3 }, iParm: { a: Q, n: 4 }, iCol: { a: C, n: 4 }, iLife: { a: L, n: 2 } });
    var m = mat({
      vertexShader: [
        'attribute vec3 iPos; attribute vec3 iAxis; attribute vec4 iParm; attribute vec4 iCol; attribute vec2 iLife; attribute float aT; uniform float uTime, uLogT;',
        'varying float vT; varying float vF; varying vec4 vCol; varying float vFade;',
        'void main(){',
        '  float len = iParm.x, w = iParm.y, tilt = iParm.z;',
        '  vec3 p = vec3(position.x * len * w, position.y * len, position.z * len * w); vec3 nn = normal;',
        '  float ct = cos(tilt), st = sin(tilt); p = vec3(p.x * ct - p.y * st, p.x * st + p.y * ct, p.z); nn = vec3(nn.x * ct - nn.y * st, nn.x * st + nn.y * ct, nn.z);',
        '  float a = uTime * iParm.w + iPos.x * 0.37; float ca = cos(a), sa = sin(a);',
        '  p = vec3(p.x * ca - p.z * sa, p.y, p.x * sa + p.z * ca); nn = vec3(nn.x * ca - nn.z * sa, nn.y, nn.x * sa + nn.z * ca);',
        '  vec3 ax = normalize(iAxis); vec3 t1 = normalize(cross(ax, abs(ax.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))); vec3 t2 = cross(ax, t1);',
        '  vec3 wp = iPos + t1 * p.x + ax * p.y + t2 * p.z; vec3 wn = t1 * nn.x + ax * nn.y + t2 * nn.z;',
        '  vF = abs(dot(normalize(wn), normalize(cameraPosition - wp))); vT = aT; vCol = iCol;',
        '  float d = distance(cameraPosition, iPos); vFade = 1.0 - smoothstep(len * 14.0, len * 26.0, d);',
        '  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);',
        '  if (uLogT < iLife.x || uLogT > iLife.y || vFade <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }'].join('\n'),
      fragmentShader: [
        'varying float vT; varying float vF; varying vec4 vCol; varying float vFade; uniform float uTime;',
        'void main(){ float a;',
        '  if (vCol.w < 0.5) a = pow(vF, 1.6) * pow(1.0 - vT, 1.7) * smoothstep(0.0, 0.02, vT) * 0.95;',
        '  else a = pow(vF, 2.2) * pow(1.0 - vT, 0.9) * (0.55 + 0.45 * sin(vT * 46.0 - uTime * 3.0) * sin(vT * 17.0 - uTime * 1.3)) * 0.9;',
        '  gl_FragColor = vec4(vCol.rgb * a * vFade, 1.0); }'].join('\n'),
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide
    });
    addMesh(new THREE.Mesh(geo, m), 12);
  }

  // ---------- utseende per objekt (körs vid 'ready', när alla positioner är slutliga) ----------
  function setupSourceLooks() {
    Object.keys(srcEnts).forEach(function (id) {
      var e = srcEnts[id], s = e.data, t = e.type, col = rgb(s.color), p = e.position, win = e.existsLogT, ax = U.dir('ax:' + id);
      if (t === 'pulsar' || t === 'millisecond-pulsar') {
        var rev = U.clamp(1 / (s.periodS || 1), 0.12, t === 'pulsar' ? 2.2 : 3.2);     // synliga varv per sekund (verkliga är upp till 716)
        glow(p, mix3(col, [1, 1, 1], 0.5), 30, 0.0048, 1.5, 3, win, rev * 6.283, 0.3);
        beam(p, ax, 150, 0.075, 0.6, rev * 6.283, mix3(col, [1, 1, 1], 0.2), 0, win);
      } else if (t === 'magnetar') {
        glow(p, mix3(col, [1, 1, 1], 0.4), 44, 0.005, 1.5, 5, win);
        beam(p, ax, 110, 0.07, 0.35, U.clamp(6.283 / (s.periodS || 3), 0.25, 3), col, 0, win);
        (function (pp, cc, w, sid) { pointJobs.push({ w: 0.22, fn: function (pb, n) { genLoops(pb, n, pp, 8, cc, w, sid); } }); })(p, mix3(col, [1, 1, 1], 0.3), win, id);
      } else if (t === 'frb') {
        glow(p, mix3(col, [1, 1, 1], 0.6), 60, 0.02, 2.2, 4, win, U.clamp((s.sound && s.sound.rateHz) || 0.2, 0.08, 0.4) * 1.6, 0);
        glow(p, col, 40, 0.0016, 0.1, 1, win);                                        // värdgalaxen: en knappt synlig fläck
      } else if (t === 'radio-galaxy' || t === 'quasar' || t === 'agn') {
        var len = t === 'quasar' ? 520 : 760, far = ax.clone().multiplyScalar(len * 0.92);
        glow(p, mix3(col, [1, 1, 1], 0.55), t === 'quasar' ? 150 : 90, t === 'quasar' ? 0.008 : 0.005, t === 'quasar' ? 1.5 : 1.0, 0, win, 0.7, 0.2);
        beam(p, ax, len, 0.05, 0, 0, mix3(col, [0.6, 0.8, 1], 0.5), 1, win);
        glow(p.clone().add(far), mix3(col, [1, 0.6, 0.5], 0.3), len * 0.4, 0, 0.6, 1, win); glow(p.clone().sub(far), mix3(col, [1, 0.6, 0.5], 0.3), len * 0.4, 0, 0.6, 1, win);    // radiolober
        (function (pp, cc, w, sid) { pointJobs.push({ w: 0.35, fn: function (pb, n) { genBall(pb, n, pp, 170, { a: 0.22, col: cc, sy: 0.7, size: 0.012, k: 0.7 }, w, sid); } }); })(p, [1, 0.86, 0.66], win, id);
      } else if (t === 'snr') {
        neb(p, e.radius * 1.5, 4, U.hash(id) % 17, 1.15, mix3(col, [1, 0.5, 0.25], 0.5), [0.45, 0.75, 1], win);
        glow(p, col, e.radius * 0.5, 0.0045, 0.35, 1, win);
      } else if (t === 'maser') {
        neb(p, e.radius * 1.7, 5, U.hash(id) % 13, 0.5, [0.75, 0.25, 0.16], [0.16, 0.05, 0.08], win);
        glow(p, col, e.radius * 0.4, 0.004, 0.55, 1, win, 2.2, 0.3);
        (function (pp, R, cc, w, sid) { pointJobs.push({ w: 0.16, fn: function (pb, n) { genField(pb, n, pp, R * 1.6, cc, w, sid, 0.92, 0.6, 2.2); } }); })(p, e.radius, mix3(col, [1, 1, 1], 0.3), win, id);
      } else glow(p, col, e.radius * 2, 0.004, 0.8, 0, win);
    });
  }
  function setupDeepLooks() {
    Object.keys(deepEnts).forEach(function (id) {
      var e = deepEnts[id], o = e.data, c = e.position, R = e.radius, win = e.existsLogT, col = rgb(o.color), w = 1, fn = null, gI = 0.55, gR = 0.3, gA = 0.006;
      var warm = [1, 0.84, 0.6], blue = [0.62, 0.76, 1];
      if (id === 'andromeda-m31') { w = 3.4; fn = function (pb, n) { genSpiral(pb, n, c, R, { q: orient(c, 77, id), arms: 2, wind: 3.4, bulge: 0.24, bulgeR: 0.1, thick: 0.018, core: [1, 0.86, 0.62], arm: [0.66, 0.78, 1], hii: 0.035 }, win, id); genBall(pb, 40, c.clone().add(new V3(R * 0.34, R * 0.2, R * 0.1)), R * 0.1, { a: 0.3, col: warm, size: 0.03 }, win, id + 'm110'); }; gI = 0.7; gR = 0.16; }
      else if (id === 'milky-way-centre') { w = 2.2; fn = function (pb, n) { genSpiral(pb, n, c, R, { q: orient(c, 84, id), arms: 2, wind: 2.2, bulge: 0.6, bulgeR: 0.3, bulgeFlat: 0.6, thick: 0.03, core: [1, 0.82, 0.55], arm: [1, 0.9, 0.75], hii: 0.02 }, win, id); }; gI = 0.4; gR = 0.55; }
      else if (id === 'whirlpool-m51') { w = 2.1; fn = function (pb, n) { genSpiral(pb, n - 120, c, R, { q: orient(c, 22, id), arms: 2, wind: 4.6, bulge: 0.12, bulgeR: 0.07, thick: 0.014, core: [1, 0.88, 0.66], arm: [0.56, 0.72, 1], hii: 0.09 }, win, id); tmpV.set(R * 0.86, 0, R * 0.42).applyQuaternion(orient(c, 22, id)); genBall(pb, 120, c.clone().add(tmpV), R * 0.2, { a: 0.3, col: [1, 0.8, 0.55], size: 0.06 }, win, id + 'b'); }; gR = 0.12; }
      else if (id === 'triangulum-m33') { w = 1.4; fn = function (pb, n) { genSpiral(pb, n, c, R, { q: orient(c, 54, id), arms: 3, wind: 2.4, bulge: 0.06, bulgeR: 0.07, thick: 0.03, core: [0.95, 0.88, 0.78], arm: [0.6, 0.76, 1], hii: 0.11 }, win, id); }; gI = 0.35; gR = 0.14; }
      else if (id === 'sombrero-m104') { w = 1.5; fn = function (pb, n) { genSpiral(pb, n, c, R, { q: orient(c, 84, id), arms: 2, wind: 6, bulge: 0.5, bulgeR: 0.2, bulgeFlat: 0.75, thick: 0.008, core: [1, 0.9, 0.72], arm: [1, 0.86, 0.66], hii: 0, gap: [0.62, 0.8] }, win, id); }; gI = 0.75; gR = 0.24; }
      else if (id === 'm87-virgo-a') { w = 1.2; fn = function (pb, n) { genBall(pb, n, c, R, { a: 0.24, col: [1, 0.84, 0.6], sy: 0.85, size: 0.013 }, win, id); }; gI = 0.75; gR = 0.3; }
      else if (o.type === 'galaxy' && o.shape === 'irregular') { w = id === 'jades-gs-z14-0' ? 0.4 : id === 'large-magellanic-cloud' ? 1.2 : 0.8; fn = function (pb, n) { genIrregular(pb, n, c, R, { q: orient(c, 40, id), col: mix3(col, [1, 1, 1], 0.15), hot: id === 'jades-gs-z14-0' ? [1, 0.75, 0.5] : null }, win, id); }; gI = 0.3; gR = 0.3; }
      else if (o.type === 'galaxy') { fn = function (pb, n) { genSpiral(pb, n, c, R, { q: orient(c, 45, id), arms: 2, wind: 3, bulge: 0.2, bulgeR: 0.1, thick: 0.02, core: warm, arm: blue }, win, id); }; }
      else if (o.type === 'galaxy-cluster') { w = 0.5; fn = function (pb, n) { genCluster(pb, n, c, R, { col: [1, 0.86, 0.64], conc: 1.7 }, win, id); }; gI = 0.3; gR = 0.3; }
      else if (id === 'laniakea') { w = 1.2; fn = function (pb, n) { genFilaments(pb, n, c, R, { col: mix3(col, [1, 1, 1], 0.2) }, win, id); }; gI = 0.3; gR = 0.2; }
      else if (o.type === 'structure') { w = 0.5; fn = function (pb, n) { genCluster(pb, n, c, R, { col: mix3(col, [1, 1, 1], 0.2), conc: 1.1 }, win, id); }; gI = 0.5; gR = 0.5; }
      else if (o.type === 'void') { w = 0.5; fn = function (pb, n) { genShell(pb, n, c, R, {}, win, id); }; gI = 0; }
      else if (o.type === 'globular') { w = id === 'omega-centauri' ? 2.2 : 1.7; fn = function (pb, n) { genBall(pb, n, c, R, { a: id === 'omega-centauri' ? 0.13 : 0.1, col: [1, 0.93, 0.78], redFrac: 0.14, blueFrac: 0.06, size: 0.015, tw: 0.25, k: 1.5 }, win, id); }; gI = 0.8; gR = 0.3; }
      else if (id === 'orion-nebula-m42') {
        neb(c, R * 1.25, 0, 3, 1.15, [1, 0.45, 0.62], [0.55, 0.08, 0.16], win); w = 0.3; fn = function (pb, n) { genField(pb, n, c, R * 1.2, [1, 0.8, 0.7], win, id, 0.2); }; gI = 0.25; gR = 0.45;
        [[0, 0], [9, 5], [-7, 7], [3, -9]].forEach(function (d) { glow(c.clone().add(new V3(d[0] + 28, d[1] - 18, 0)), [0.8, 0.9, 1], 14, 0.0016, 0.9, 3, win); });    // Trapetset
      }
      else if (id === 'carina-nebula') {
        neb(c, R * 1.25, 0, 11, 1.1, [1, 0.56, 0.34], [0.5, 0.1, 0.07], win); w = 0.4; fn = function (pb, n) { genField(pb, n, c, R * 1.3, [1, 0.85, 0.7], win, id, 0.2); }; gI = 0.25; gR = 0.45;
        glow(c.clone().add(new V3(30, -20, 0)), [1, 0.85, 0.6], 34, 0.003, 1.1, 0, win, 0.9, 0.25);                            // Eta Carinae
      }
      else if (id === 'ring-nebula-m57') { neb(c, R * 1.3, 1, 5, 1.2, [0.3, 0.9, 0.75], [1, 0.3, 0.2], win); glow(c, [0.8, 0.9, 1], 9, 0.0015, 1.0, 3, win); gI = 0.2; gR = 0.5; col = [0.4, 0.85, 0.75]; }
      else if (id === 'crab-nebula-m1') { neb(c, R * 1.3, 2, 7, 1.25, [1, 0.62, 0.25], [0.95, 0.22, 0.12], win); w = 0.12; fn = function (pb, n) { genField(pb, n, c, R, [1, 0.9, 0.8], win, id, 0.1); }; gI = 0.22; gR = 0.45; }
      else if (id === 'eagle-nebula-m16') { neb(c, R * 1.3, 3, 9, 1.2, [0.85, 0.55, 0.3], [0.4, 0.22, 0.12], win); w = 0.3; fn = function (pb, n) { genField(pb, n, c.clone().add(new V3(0, R * 0.6, 0)), R * 1.3, [0.85, 0.9, 1], win, id, 0.25, 0.5); }; gI = 0.22; gR = 0.5; col = [0.4, 0.75, 0.8]; }
      else if (o.type === 'nebula' || o.type === 'supernova-remnant') { neb(c, R * 1.25, o.type === 'nebula' ? 0 : 4, U.hash(id) % 19, 1, col, mix3(col, [0.3, 0, 0.1], 0.6), win); gI = 0.25; gR = 0.45; }
      if (fn) pointJobs.push({ w: w, fn: fn });
      if (gI > 0) glow(c, mix3(col, [1, 1, 1], 0.2), R * gR, gA, gI, 1, win);
    });
  }

  function relocate() {       // lägg galaxer och radiogalaxer där blackhole-modulen har ställt deras svarta hål
    function snap(e, bhId, off) {
      var b = HR.world.get('bh:' + bhId); if (!e || !b || !b.position) return;
      var L = b.position.length(); if (L < 1200 || L > 8900) return;
      e.position.copy(b.position); if (off) e.position.add(off);
    }
    snap(deepEnts['milky-way-centre'], 'sagittarius-a-star'); snap(deepEnts['m87-virgo-a'], 'm87-star'); snap(srcEnts['centaurus-a'], 'centaurus-a-star');
    var m31 = HR.world.get('bh:m31-star'); if (m31 && deepEnts['andromeda-m31']) snap(deepEnts['andromeda-m31'], 'm31-star');
  }

  function build() {
    if (built) return; built = true;
    try { relocate(); placeEchoes(); setupSourceLooks(); setupDeepLooks(); } catch (err) { HR.fail('objects.setup', err); }
    var steps = [buildStarMesh, buildPlanetMesh, buildSaturnRing, buildPoints, buildNebulae, buildBeams, buildGlows];
    for (var i = 0; i < steps.length; i++) { try { steps[i](); } catch (err) { HR.fail('objects.build', err); } }
    syncMarkers();
  }

  // ============================================================================================
  //  UPPTÄCKTER
  // ============================================================================================
  function syncMarkers() {
    var disc = HR.state.discoveries || {};
    for (var i = 0; i < mine.length; i++) { var e = mine[i]; if (e._star && e.marker === false && disc[e._star.id]) delete e.marker; }
  }
  function found(e, how) {
    if (!e || !e._say && !e.desc) return;
    var first = HR.discover(e.id, { title: e.name, text: e.desc, kind: e.kind, real: e.real });
    if (!first) return;
    var line = e._say || e.name;
    if (e._planets && e._planets.length) line += ' ' + (e._planets.length === 1 ? 'En känd planet kretsar här' : e._planets.length + ' kända planeter kretsar här') + ' – markörerna visas nu.';
    if (how === 'lock' && e.freq) line = 'Signalen kommer från ' + e.name + '. ' + line;
    HR.say(line, { tone: e.kind === 'echo' ? 'info' : 'science', key: 'obj:' + e.id });
    syncMarkers();
  }
  function isMine(e) { return !!e && mine.indexOf(e) >= 0; }

  // ============================================================================================
  HR.register({
    id: 'objects',
    init: function () {
      var steps = [buildHome, buildStars, buildRemnants, buildDeep, buildSources, buildEchoes];
      for (var i = 0; i < steps.length; i++) { try { steps[i](); } catch (err) { HR.fail('objects.init', err); } }
      HR.bus.on('ready', build);
      HR.bus.on('signal:lock', function (p) { if (isMine(p.entity) && HR.state.started) found(p.entity, 'lock'); });
      HR.bus.on('discover', function (p) { if (p && p.id && p.id.indexOf('star:') === 0) syncMarkers(); });
    },
    update: function (dt, t) {
      if (!built) build();
      uTime.value = t % 3600; uLogT.value = HR.state.logT;
      var cam = HR.camera, cv = HR.renderer.domElement;
      uPx.value = cv.height / (2 * Math.tan(cam.fov * Math.PI / 360));
      // banor
      for (var i = 0; i < orbiters.length; i++) {
        var o = orbiters[i], a = o.ph + t * o.w, cx = Math.cos(a) * o.a, sz = Math.sin(a) * o.a, p = o.e.position;
        p.x = o.parent.x + o.ux.x * cx + o.uz.x * sz; p.y = o.parent.y + o.ux.y * cx + o.uz.y * sz; p.z = o.parent.z + o.ux.z * cx + o.uz.z * sz;
      }
      if (planetPosAttr) {
        var arr = planetPosAttr.array;
        for (i = 0; i < planetSpecs.length; i++) { var s = planetSpecs[i], q = s.pos; arr[i * 3] = q.x; arr[i * 3 + 1] = q.y; arr[i * 3 + 2] = q.z; }
        planetPosAttr.needsUpdate = true;
      }
      if (HR.sunLight && sunEnt) HR.sunLight.intensity = U.damp(HR.sunLight.intensity, sunEnt.active ? 1.4 : 0.25, 2, dt);
      // upptäckter: några entiteter per bildruta
      if (HR.state.started) {
        var n = mine.length, per = Math.min(n, 24);
        for (i = 0; i < per; i++) {
          var e = mine[checkI]; checkI = (checkI + 1) % n;
          if (e.active && e.dist < e.radius * 4 + 60 && !HR.state.discoveries[e.id]) { found(e, 'near'); break; }
        }
      }
    }
  });
})();
