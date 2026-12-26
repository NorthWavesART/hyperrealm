/* Hyperrealm — spectro.js  (modul-id 'spectro')
   SPEKTROMETERN: transmissionsspektroskopi som minispel, byggt på riktiga (förenklade) mätningar.

   IDÉ   När en planet passerar framför sin stjärna silas lite stjärnljus genom planetens atmosfär.
         Gaser sväljer vissa våglängder, så planeten ser lite större ut just där: transitdjupet
         (andelen ljus som skyms) blir högre i gasernas band. Spelaren ser en transit, får ett
         spektrum (våglängd µm mot transitdjup %) med brus och drar molekylkort till topparna.
         Rätt kort låses, modellkurvan läggs på och ett χ²-mått (reducerat chi-två, räknat på riktigt
         mellan data och modell) sjunker mot ≈1.
   MÅL   Verkliga: WASP-39 b, WASP-96 b, HD 209458 b, K2-18 b (finns i spelet), TRAPPIST-1 b och c,
         GJ 1214 b. Bara K2-18 b finns som 3D-planet; övriga är spektrometermål i listan i skärmen.
         Fiktivt: Samlarnas hemvärld (real:false, tydligt märkt). Banden är ungefärliga ("förenklat").
   NÅS VIA  flygknappen "Mät atmosfären" (HR.actions 'spectro:measure') nära en exoplanet,
         tangent Y, HR.menu.add ("Spektrometern") om settings.js finns, och HR.spectro.open(id).
   API   HR.spectro = { open(targetId?), close(), isOpen(), targets() -> [{id,name,real,solved}],
                        solved() -> {id:true}, solve(id) (test/fusk: lås alla rätta kort) }
   HÄNDELSER  'spectro:open' {planet}  'spectro:close'  'spectro:lock' {planet, mol}
              'spectro:solved' {planet, real}
   UPPTÄCKTER 'spectro:<målid>' kind 'spectro', real = målets real. Belöning första gången:
              verkliga: 1 datakärna + 120 krediter, fiktivt: 1 signalkristall (HR.inv.add, om den finns).
   SPARAT  HR.save 'spectro' { solved:{id:true} }                                                     */
(function () {
  'use strict';
  var HR = window.HR; if (!HR) return;
  var U = HR.util;
  var el = function (t, a, c) { return HR.ui.el(t, a, c); };
  function fail(w, e) { try { HR.fail('spectro:' + w, e); } catch (x) {} }
  function help(n, t) { try { HR.ui.help(n, t); } catch (e) {} return n; }
  function emit(e, p) { try { HR.bus.emit(e, p); } catch (x) {} }
  function blip(k) { try { if (HR.audio && HR.audio.blip && !(HR.audio.muted && HR.audio.muted())) HR.audio.blip(k); } catch (e) {} }
  function num(n, d) { return U.fmtNum(n, d); }

  // ------------------------------------------------------------------ data
  // Molekylkort. bands = huvudband i µm (förenklat). flat = kort som förklarar ett platt spektrum.
  var MOLS = [
    { id: 'H2O', f: 'H₂O', name: 'Vatten', bands: [1.15, 1.4, 1.9, 2.7], col: '#6fc3ff', txt: '1,4 · 1,9 · 2,7 µm' },
    { id: 'CO2', f: 'CO₂', name: 'Koldioxid', bands: [4.3], col: '#ff9a5c', txt: '4,3 µm' },
    { id: 'CH4', f: 'CH₄', name: 'Metan', bands: [1.7, 2.3, 3.3], col: '#8fe3a2', txt: '1,7 · 2,3 · 3,3 µm' },
    { id: 'CO', f: 'CO', name: 'Kolmonoxid', bands: [2.35, 4.6], col: '#d0d6e2', txt: '2,3 · 4,6 µm' },
    { id: 'SO2', f: 'SO₂', name: 'Svaveldioxid', bands: [4.05], col: '#ffe066', txt: '4,05 µm' },
    { id: 'Na', f: 'Na', name: 'Natrium', bands: [0.589], col: '#ffc24a', txt: '0,59 µm' },
    { id: 'K', f: 'K', name: 'Kalium', bands: [0.767], col: '#ff7ab8', txt: '0,77 µm' },
    { id: 'NH3', f: 'NH₃', name: 'Ammoniak', bands: [1.5, 2.0, 3.0], col: '#b48cff', txt: '1,5 · 2,0 · 3,0 µm' },
    { id: 'DMS', f: 'DMS', name: 'Dimetylsulfid', bands: [3.4], col: '#5cffc8', txt: '≈3,4 µm' },
    { id: 'haze', f: 'Moln/dis', name: 'Döljer banden', bands: [], col: '#c7cbd6', txt: 'platt / blå lutning', flat: true },
    { id: 'bare', f: 'Ingen tjock', name: 'atmosfär', bands: [], col: '#e0a070', txt: 'platt, bar sten', flat: true }
  ];
  var MOL = {}; MOLS.forEach(function (m) { MOL[m.id] = m; });
  function ft(b, a, s) { return { b: b, a: a, s: s || 0.05 }; }
  // Värden: transitdjup i ppm (miljondelar). base ≈ (Rp/R*)², band-amplituder ungefärliga ur publicerade spektra.
  var TARGETS = [
    { id: 'wasp-39b', name: 'WASP-39 b', real: true, star: 'WASP-39 · gul dvärg (G8) · ca 700 ljusår', starCol: [1, 0.9, 0.72],
      inst: 'JWST NIRSpec PRISM, 2022', range: [0.5, 5.3], n: 96, noise: 60, base: 21400,
      feat: { Na: [ft(0.589, 380, 0.02)], K: [ft(0.767, 300, 0.016)], H2O: [ft(1.15, 220), ft(1.4, 420, 0.06), ft(1.88, 430, 0.06), ft(2.75, 560, 0.07)],
              SO2: [ft(4.05, 330, 0.022)], CO2: [ft(4.3, 1100, 0.035)] },
      answer: ['H2O', 'CO2', 'SO2', 'Na', 'K'],
      notes: { CO: 'Kolmonoxid vid 4,6 µm har bara antytts svagt i WASP-39 b. Den räknas inte som säker här.',
               CH4: 'Ingen metan syns. Vid över 800 °C finns kolet främst som CO och CO₂.' },
      intro: 'En het "Saturnus" som går runt sin stjärna på fyra dygn. JWST:s första stora atmosfärsmål.',
      result: 'JWST såg 2022 för första gången koldioxid i en exoplanets atmosfär, vid 4,3 µm. Svaveldioxid vid ca 4,05 µm bildas av fotokemi: stjärnljus bryter isär molekyler högt upp. Det var första gången fotokemi sågs på en exoplanet. Vatten, natrium och kalium syns också.',
      source: 'JWST ERS 2022–2023 (Rustamkulov, Alderson, Tsai m.fl.)' },
    { id: 'wasp-96b', name: 'WASP-96 b', real: true, star: 'WASP-96 · gul dvärg (G8) · ca 1 150 ljusår', starCol: [1, 0.9, 0.74],
      inst: 'JWST NIRISS SOSS, 2022', range: [0.6, 2.85], n: 80, noise: 75, base: 14600, haze: 70,
      feat: { H2O: [ft(1.15, 260), ft(1.4, 430, 0.06), ft(1.9, 400, 0.06)] },
      answer: ['H2O', 'haze'],
      notes: { Na: 'Natrium har setts från marken (VLT 2018) vid 0,59 µm, men det ligger utanför det här instrumentets område.' },
      intro: 'Het gasjätte, halva Saturnus massa men större än Jupiter. Det första exoplanetspektrum JWST visade upp (juli 2022).',
      result: 'JWST:s första exoplanetspektrum, från juli 2022, visar tydliga vattenband. Banden är något dämpade och kortvågigt ljus sprids mer. Det tyder på moln och dis högt upp i atmosfären.',
      source: 'NASA/ESA/CSA juli 2022 · Radica m.fl. 2023' },
    { id: 'hd-209458b', name: 'HD 209458 b', real: true, star: 'HD 209458 · sollik (G0) · ca 160 ljusår', starCol: [1, 0.96, 0.86],
      inst: 'Hubble STIS + WFC3, 2001–2013', range: [0.3, 1.7], n: 90, noise: 38, base: 14600,
      feat: { Na: [ft(0.589, 240, 0.03)], H2O: [ft(1.15, 100), ft(1.4, 220, 0.06)] },
      answer: ['Na', 'H2O'],
      notes: { K: 'Kalium har inte setts säkert på HD 209458 b.' },
      intro: 'Den första exoplaneten man såg passera framför sin stjärna (1999). Smeknamn: Osiris.',
      result: 'Hubbles mätning från 2001, publicerad 2002, fann natrium. I natriums gula ljus skymde planeten ungefär 0,02 % mer. Det var den första atmosfär som mätts på en planet utanför solsystemet. Vatten vid 1,4 µm kom senare. Studier från 2020 har ifrågasatt hur mycket av natriumsignalen som kommer från stjärnan själv.',
      source: 'Charbonneau m.fl. 2002 · Deming m.fl. 2013 · Casasayas-Barris m.fl. 2020' },
    { id: 'k2-18b', name: 'K2-18 b', real: true, entity: 'planet:k2-18b', star: 'K2-18 · röd dvärg (M2.5) · 124 ljusår', starCol: [1, 0.7, 0.45],
      inst: 'JWST NIRISS + NIRSpec, 2023', range: [0.9, 5.2], n: 84, noise: 34, base: 2950,
      feat: { CH4: [ft(1.7, 90), ft(2.3, 115), ft(3.3, 150)], CO2: [ft(4.3, 130, 0.04)] },
      answer: ['CH4', 'CO2'],
      notes: { DMS: 'DMS är omstritt. 2023 fanns bara en svag antydan, och 2025 kom ett nytt påstående från MIRI-data. Andra forskare som analyserat samma data finner ingen säker signal. DMS är inte bekräftat, så det räknas inte här.',
               H2O: 'Vatten syntes inte säkert 2023. Det kan ha frusit ut längre ner, eller saknas.',
               NH3: 'Ammoniak syntes inte. Ett hav under atmosfären är en föreslagen förklaring, men inte den enda.' },
      intro: 'Sub-Neptunus i den beboeliga zonen, 2,6 gånger jordens radie.',
      result: 'JWST fann 2023 metan och koldioxid. Det var första gången kolmolekyler sågs hos en planet i en beboelig zon. Vissa forskare föreslår ett hav under en vätgasatmosfär (en "hycean"-värld), andra en gasrik mini-Neptunus. Frågan är inte avgjord, och det finns inget bekräftat tecken på liv.',
      source: 'Madhusudhan m.fl. 2023, 2025 · flera oberoende omanalyser 2025' },
    { id: 'trappist-1b', name: 'TRAPPIST-1 b', real: true, star: 'TRAPPIST-1 · ultrakall röd dvärg · 41 ljusår', starCol: [1, 0.55, 0.32], system: 'trappist-1',
      inst: 'JWST NIRISS (transmission) + MIRI 15 µm (värme), 2023', range: [0.6, 5.0], n: 76, noise: 110, base: 7430, flat: true,
      thermal: 'Värme vid 15 µm (MIRI): dagsidan ≈ 500 K, lika varm som bar, mörk sten.',
      spots: [ft(1.4, 90, 0.08), ft(1.9, 70, 0.08)],
      hypo: { H2O: [ft(1.15, 450), ft(1.4, 700, 0.06), ft(1.9, 650, 0.06), ft(2.7, 700, 0.07)], CH4: [ft(2.3, 500), ft(3.3, 800)], CO2: [ft(4.3, 600, 0.04)] },
      answer: ['bare'],
      notes: { H2O: 'Det lilla vattenspåret kommer från kalla fläckar på stjärnan, inte från planeten. Det kallas stjärnkontamination.',
               haze: 'Moln skulle också göra spektrumet platt. Men värmen vid 15 µm visar en dagsida på ca 500 K, precis som bar sten. En atmosfär skulle föra bort värme.' },
      intro: 'Innersta planeten hos TRAPPIST-1, stenig och nästan lika stor som jorden.',
      result: 'JWST mätte 2023 dagsidans värme vid 15 µm till ungefär 500 K, vilket stämmer med bar sten utan atmosfär. Transmissionsspektrumet är platt, och de små krusningarna kommer från stjärnans fläckar. Troligen finns ingen tjock atmosfär. En analys från 2024 håller en disig CO₂-atmosfär öppen, så frågan är inte helt stängd.',
      source: 'Greene m.fl. 2023 · Lim m.fl. 2023 · Ducrot m.fl. 2024' },
    { id: 'trappist-1c', name: 'TRAPPIST-1 c', real: true, star: 'TRAPPIST-1 · ultrakall röd dvärg · 41 ljusår', starCol: [1, 0.55, 0.32], system: 'trappist-1',
      inst: 'JWST MIRI 15 µm (värme) + transmission, 2023', range: [0.6, 5.0], n: 76, noise: 115, base: 7120, flat: true,
      thermal: 'Värme vid 15 µm (MIRI): dagsidan ≈ 380 K. En tjock CO₂-atmosfär som Venus skulle ge mycket mindre.',
      spots: [ft(1.4, 70, 0.08)],
      hypo: { CO2: [ft(4.3, 900, 0.04), ft(2.0, 250, 0.04)], H2O: [ft(1.4, 350, 0.06), ft(1.9, 330, 0.06), ft(2.7, 400, 0.07)] },
      answer: ['bare'],
      notes: { CO2: 'En tjock koldioxidatmosfär som Venus passar inte: dagsidan på ca 380 K är för het för det, och CO₂-bandet vid 4,3 µm syns inte.',
               haze: 'Värmemätningen vid 15 µm talar emot en tjock, molnig atmosfär. Dagsidan är för het.' },
      intro: 'Den näst innersta planeten hos TRAPPIST-1, ungefär lika stor som jorden.',
      result: 'MIRI mätte 2023 dagsidans värme till ungefär 380 K. Det utesluter en tjock koldioxidatmosfär som Venus. En tunn atmosfär kan inte uteslutas.',
      source: 'Zieba m.fl. 2023' },
    { id: 'gj-1214b', name: 'GJ 1214 b', real: true, star: 'GJ 1214 · röd dvärg (M4.5) · 48 ljusår', starCol: [1, 0.62, 0.4],
      inst: 'Hubble WFC3 2014 + JWST 2023 (förenklat)', range: [0.8, 5.0], n: 78, noise: 40, base: 13500, flat: true,
      hypo: { H2O: [ft(1.15, 300), ft(1.4, 450, 0.06), ft(1.9, 420, 0.06), ft(2.7, 500, 0.07)], CH4: [ft(2.3, 350), ft(3.3, 500)] },
      answer: ['haze'],
      notes: { bare: 'GJ 1214 b har för låg täthet för att vara naken sten. Den måste ha ett tjockt gashölje, så något döljer gaserna.' },
      intro: 'Sub-Neptunus, 2,7 gånger jordens radie men med låg täthet. Den måste alltså ha ett tjockt hölje.',
      result: 'Hubble fann 2014 ett nästan helt platt spektrum: moln eller dis högt upp döljer gaserna under. JWST:s värmemätningar 2023 pekar mot en disig atmosfär med mycket tunga molekyler.',
      source: 'Kreidberg m.fl. 2014 · Kempton m.fl. 2023' },
    { id: 'samlarna-hem', name: 'Tidvattenhem', real: false, civ: 'samlarna', star: 'Orange dvärg · 340 ljusår (påhittad)', starCol: [1, 0.78, 0.5],
      inst: 'Lyssnarens spektrometer (fiktiv mätning)', range: [0.6, 5.2], n: 84, noise: 60, base: 9000,
      feat: { H2O: [ft(1.4, 500, 0.06), ft(1.9, 480, 0.06)], CH4: [ft(1.7, 420), ft(2.3, 460)], NH3: [ft(3.0, 520, 0.045)], DMS: [ft(3.45, 650, 0.04)] },
      answer: ['H2O', 'CH4', 'NH3', 'DMS'],
      notes: {},
      intro: 'FIKTION: Samlarnas hemvärld, en varm havsplanet i spelets påhittade civilisation.',
      result: 'FIKTION. Här syns DMS, ammoniak, metan och vatten i jättemängder samtidigt. På riktigt skulle en sådan blandning reagera bort på kort tid om inget hela tiden fyllde på. I spelet sköts det av Samlarnas atmosfärsfabriker. Ingen verklig planet har visat något liknande.',
      source: 'Påhittat för Hyperrealm' }
  ];
  var TBY = {}; TARGETS.forEach(function (t) { TBY[t.id] = t; });

  // ------------------------------------------------------------------ sparat
  var ST = HR.save.get('spectro', null) || {};
  if (!ST.solved || typeof ST.solved !== 'object') ST.solved = {};
  function persist() { HR.save.set('spectro', ST); }

  // ------------------------------------------------------------------ modell
  var cur = null;                // aktuellt mål
  var G = { n: 0, lam: null, ln: null, data: null, truth: null, model: null, hypo: null };
  var locked = {}, phase = 'idle', phaseT = 0, reveal = 0, fails = 0, chi0 = 1, chi = 1, chiShown = 1;
  function gauss(x, c, s) { var d = (x - c) / s; return Math.exp(-0.5 * d * d); }
  function addFeat(arr, list, mul) {
    if (!list) return;
    for (var i = 0; i < list.length; i++) {
      var f = list[i], lc = Math.log(f.b);
      for (var k = 0; k < G.n; k++) arr[k] += f.a * mul * gauss(G.ln[k], lc, f.s);
    }
  }
  function addHaze(arr, amp) {
    for (var k = 0; k < G.n; k++) { var l = G.lam[k]; if (l < 0.95) arr[k] += amp * (Math.pow(0.95 / l, 4) - 1); }
  }
  function buildTarget(t) {
    var n = t.n, l0 = Math.log(t.range[0]), l1 = Math.log(t.range[1]);
    G.n = n; G.lam = new Float32Array(n); G.ln = new Float32Array(n);
    G.data = new Float32Array(n); G.truth = new Float32Array(n); G.model = new Float32Array(n); G.hypo = new Float32Array(n);
    for (var k = 0; k < n; k++) { G.ln[k] = l0 + (l1 - l0) * (k + 0.5) / n; G.lam[k] = Math.exp(G.ln[k]); G.truth[k] = t.base; G.hypo[k] = 0; }
    var key; for (key in (t.feat || {})) addFeat(G.truth, t.feat[key], 1);
    if (t.haze) addHaze(G.truth, t.haze);
    if (t.spots) addFeat(G.truth, t.spots, 1);
    if (t.hypo) for (key in t.hypo) addFeat(G.hypo, t.hypo[key], 1);
    var r = U.rng('spectro:' + t.id);
    for (k = 0; k < n; k++) {
      var u1 = Math.max(1e-6, r()), u2 = r(), g = Math.sqrt(-2 * Math.log(u1)) * Math.cos(6.2831853 * u2);
      G.data[k] = G.truth[k] + g * t.noise;
    }
  }
  function computeModel() {
    var t = cur; if (!t) return;
    var flatOk = locked.haze || locked.bare;
    for (var k = 0; k < G.n; k++) G.model[k] = t.base + (t.flat && !flatOk ? G.hypo[k] : 0);
    for (var id in locked) if (t.feat && t.feat[id]) addFeat(G.model, t.feat[id], 1);
    if (locked.haze && t.haze) addHaze(G.model, t.haze);
    if (flatOk && t.spots) addFeat(G.model, t.spots, 1);     // stjärnans fläckar modelleras när planeten väl förklarats
    var s = 0;
    for (k = 0; k < G.n; k++) { var d = (G.data[k] - G.model[k]) / t.noise; s += d * d; }
    chi = s / G.n;
  }
  function solvedAll() { var a = cur.answer; for (var i = 0; i < a.length; i++) if (!locked[a[i]]) return false; return true; }

  // ------------------------------------------------------------------ stil
  var CSS = [
    '.spectro-sheet{position:fixed;inset:0;z-index:9;display:flex;flex-direction:column;background:rgba(3,5,11,.95);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);',
    ' padding:calc(8px + var(--sat)) calc(10px + var(--sar)) calc(8px + var(--sab)) calc(10px + var(--sal));color:var(--text)}',
    '.spectro-head{display:flex;align-items:center;gap:8px;flex:none;min-height:46px}',
    '.spectro-head h2{margin:0;font:700 16px/1 var(--f-display);letter-spacing:.14em;text-transform:uppercase;color:var(--cold);flex:none}',
    '.spectro-pl{flex:1 1 auto;min-width:0;display:flex;align-items:center;gap:6px;overflow:hidden}',
    '.spectro-pl b{font:700 15px/1.1 var(--f-display);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.spectro-head .btn{min-height:44px;flex:none}',
    '.spectro-head .xbtn{width:44px;height:44px;font-size:22px;flex:none}',
    '.spectro-body{position:relative;flex:1 1 auto;min-height:0;display:grid;grid-template-columns:minmax(0,1.6fr) minmax(320px,1fr);gap:10px;margin-top:6px}',
    '.spectro-main{display:flex;flex-direction:column;gap:8px;min-height:0}',
    '.spectro-tr{position:relative;flex:none;height:118px;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:#02030a}',
    '.spectro-sp{position:relative;flex:1 1 auto;min-height:200px;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:#03050b}',
    '.spectro-tr canvas,.spectro-sp canvas{position:absolute;inset:0;width:100%;height:100%;display:block}',
    '.spectro-sp canvas{touch-action:none;cursor:crosshair}',
    '.spectro-side{display:flex;flex-direction:column;gap:8px;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch}',
    '.spectro-fit{display:flex;align-items:center;gap:8px;font:600 12px/1 var(--f-mono);color:var(--dim);flex:none}',
    '.spectro-fit .bar{flex:1 1 auto;height:12px;border-radius:6px;background:rgba(255,255,255,.07);overflow:hidden;border:1px solid var(--line)}',
    '.spectro-fit .bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#ff6b5e,#ffb347 45%,#8fe3a2);transition:width .35s}',
    '.spectro-fit .v{min-width:86px;text-align:right;color:var(--text)}',
    '.spectro-ada{flex:none;font-size:13.5px;line-height:1.38;padding:8px 10px;border-radius:10px;border:1px solid rgba(127,214,255,.35);background:rgba(127,214,255,.06);min-height:44px}',
    '.spectro-ada b{color:var(--cold);font:700 11px/1 var(--f-display);letter-spacing:.12em;margin-right:6px}',
    '.spectro-ada.bad{border-color:rgba(255,107,94,.55);background:rgba(255,107,94,.07)}',
    '.spectro-ada.good{border-color:rgba(143,227,162,.6);background:rgba(143,227,162,.07)}',
    '.spectro-ada.fic{border-color:rgba(197,139,255,.55);background:rgba(197,139,255,.07)}',
    '.spectro-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;flex:none}',
    '.spectro-card{position:relative;min-height:50px;border-radius:10px;border:1px solid var(--line);background:rgba(255,255,255,.05);color:var(--text);padding:5px 4px 4px;',
    ' display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;cursor:grab;touch-action:none;font:inherit;text-align:center}',
    '.spectro-card .f{font:700 16px/1 var(--f-display)}',
    '.spectro-card .s{font:500 9.5px/1.15 var(--f-mono);color:var(--dim);max-width:100%;overflow:hidden;white-space:normal;word-spacing:-1px}',
    '.spectro-card.flat .f{font-size:12px}',
    '.spectro-card.sel{border-color:var(--signal);box-shadow:0 0 0 2px rgba(255,179,71,.35) inset}',
    '.spectro-card.ok{border-color:var(--ok);background:rgba(143,227,162,.12);cursor:default}',
    '.spectro-card.ok::after{content:"✓";position:absolute;right:5px;top:3px;font-size:11px;color:var(--ok)}',
    '.spectro-card.drag{opacity:.35}',
    '.spectro-card:disabled{opacity:.45}',
    '.spectro-info{font-size:13px;line-height:1.45;color:var(--text);border:1px solid var(--line);border-radius:10px;padding:9px 11px;background:rgba(255,255,255,.03)}',
    '.spectro-info .src{display:block;margin-top:6px;font:500 11px/1.3 var(--f-mono);color:var(--dim)}',
    '.spectro-info .th{display:block;margin-top:6px;color:var(--signal)}',
    '.spectro-row{display:flex;gap:8px;flex-wrap:wrap}',
    '.spectro-row .btn{min-height:44px;flex:1 1 auto}',
    '.spectro-ghost{position:fixed;z-index:11;pointer-events:none;transform:translate(-50%,-50%);padding:8px 12px;border-radius:10px;border:1px solid var(--signal);',
    ' background:rgba(10,14,24,.92);font:700 16px/1 var(--f-display);color:var(--text);box-shadow:0 8px 24px rgba(0,0,0,.6)}',
    '.spectro-list{position:absolute;inset:0;z-index:2;background:#03050b;border:1px solid var(--line);border-radius:12px;overflow:auto;-webkit-overflow-scrolling:touch;padding:10px;display:flex;flex-direction:column;gap:8px}',
    '.spectro-list h3{margin:2px 0 0;font:700 13px/1.2 var(--f-display);letter-spacing:.1em;text-transform:uppercase;color:var(--dim)}',
    '.spectro-li{display:flex;align-items:center;gap:10px;min-height:56px;padding:8px 10px;border-radius:10px;border:1px solid var(--line);background:rgba(255,255,255,.04);color:var(--text);text-align:left;font:inherit;cursor:pointer;width:100%}',
    '.spectro-li:hover{border-color:var(--cold)}',
    '.spectro-li .t{flex:1 1 auto;min-width:0}',
    '.spectro-li .t b{display:block;font:700 14.5px/1.2 var(--f-display)}',
    '.spectro-li .t span{display:block;font-size:12px;color:var(--dim);line-height:1.3}',
    '.spectro-li .ck{flex:none;font:700 12px/1 var(--f-mono);color:var(--ok)}',
    '.spectro-note{font-size:13px;line-height:1.4;color:var(--signal);padding:2px 2px 4px}',
    '@media (max-width:719px) and (orientation:portrait){',
    ' .spectro-body{display:flex;flex-direction:column;gap:7px}',
    ' .spectro-main{flex:1 1 auto;gap:6px;min-height:44vh}',
    ' .spectro-tr{height:84px}',
    ' .spectro-sp{min-height:170px}',
    ' .spectro-side{flex:0 1 auto;min-height:0;overflow:auto}',
    ' .spectro-sheet.solved .spectro-cards{display:none}',
    ' .spectro-head h2{display:none}',
    ' .spectro-ada{font-size:13px;min-height:0}',
    ' .spectro-info.rinfo{max-height:30vh;overflow:auto}',
    '}',
    '@media (max-height:500px){',
    ' .spectro-tr{height:70px}',
    ' .spectro-sp{min-height:140px}',
    ' .spectro-body{grid-template-columns:minmax(0,1.25fr) minmax(300px,1fr)}',
    ' .spectro-card{min-height:42px}',
    ' .spectro-card .f{font-size:14px}',
    ' .spectro-head{min-height:44px}',
    '}'
  ].join('\n');

  // ------------------------------------------------------------------ DOM
  var entNote = '', sheet = null, ui = {}, isOpen = false, drag = null, selMol = null, flash = { t: 0, x: 0, ok: false }, guide = { on: false, lam: 0 };
  function buildSheet() {
    if (sheet) return;
    sheet = el('div', { class: 'spectro-sheet hide', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Spektrometern' });
    var x = el('button', { class: 'xbtn', type: 'button', 'aria-label': 'Stäng', text: '×' });
    help(x, 'Stänger spektrometern.'); x.addEventListener('click', close);
    var lb = el('button', { class: 'btn sm', type: 'button', text: 'Mål' });
    help(lb, 'Visar alla planeter du kan mäta atmosfären på.'); lb.addEventListener('click', function () { showList(!ui.list || ui.list.classList.contains('hide')); });
    ui.pl = el('div', { class: 'spectro-pl' });
    var head = el('div', { class: 'spectro-head' }, [el('h2', { text: 'Spektrometern' }), ui.pl, lb, x]);
    ui.trc = el('canvas', { 'aria-label': 'Transit' });
    help(ui.trc, 'Planeten passerar framför stjärnan. Kurvan till höger visar hur mycket ljus som skyms.');
    ui.spc = el('canvas', { 'aria-label': 'Transmissionsspektrum' });
    help(ui.spc, 'Spektrumet: transitdjup mot våglängd. Toppar betyder att en gas sväljer ljus just där. Dra ett molekylkort hit.');
    var main = el('div', { class: 'spectro-main' }, [el('div', { class: 'spectro-tr' }, [ui.trc]), el('div', { class: 'spectro-sp' }, [ui.spc])]);
    ui.bar = el('i'); ui.chiv = el('span', { class: 'v', text: 'χ² –' });
    var fit = el('div', { class: 'spectro-fit' }, [el('span', { text: 'Passning' }), el('div', { class: 'bar' }, [ui.bar]), ui.chiv]);
    help(fit, 'Hur väl modellen passar mätningen. χ² nära 1 betyder att resten bara är brus.');
    ui.ada = el('div', { class: 'spectro-ada', role: 'status' });
    ui.cards = el('div', { class: 'spectro-cards' });
    ui.cardEl = {};
    MOLS.forEach(function (m) {
      var c = el('button', { class: 'spectro-card' + (m.flat ? ' flat' : ''), type: 'button', 'data-m': m.id },
        [el('span', { class: 'f', text: m.f, style: { color: m.col } }), el('span', { class: 's', text: m.flat ? m.name : m.txt })]);
      help(c, m.flat ? (m.id === 'haze' ? 'Moln eller dis som döljer gasernas band. Dra till ett platt spektrum.' : 'Förklaringen att planeten saknar tjock atmosfär. Dra till ett platt spektrum.')
                     : m.name + ' (' + m.f + ') sväljer ljus vid ' + m.txt + '. Dra kortet till en topp där.');
      c.addEventListener('pointerdown', function (ev) { cardDown(ev, m, c); });
      ui.cards.appendChild(c); ui.cardEl[m.id] = c;
    });
    ui.info = el('div', { class: 'spectro-info' });
    ui.side = el('div', { class: 'spectro-side' }, [fit, ui.ada, ui.cards, ui.info]);
    ui.list = el('div', { class: 'spectro-list hide' });
    ui.body = el('div', { class: 'spectro-body' }, [main, ui.side, ui.list]);
    sheet.appendChild(head); sheet.appendChild(ui.body);
    document.body.appendChild(sheet);
    ui.ghost = el('div', { class: 'spectro-ghost hide' }); document.body.appendChild(ui.ghost);
    ui.spc.addEventListener('pointerdown', chartDown);
    ui.spc.addEventListener('pointerup', chartUp);
    ui.spc.addEventListener('pointermove', chartMove);
    ui.spc.addEventListener('pointerleave', function () { if (!drag) { guide.on = false; } });
  }
  function adaLine(text, cls) {
    if (!ui.ada) return;
    ui.ada.className = 'spectro-ada' + (cls ? ' ' + cls : '');
    ui.ada.innerHTML = ''; ui.ada.appendChild(el('b', { text: 'ADA' })); ui.ada.appendChild(document.createTextNode(text));
  }
  function setHead() {
    ui.pl.innerHTML = '';
    if (!cur) return;
    ui.pl.appendChild(el('b', { text: cur.name }));
    ui.pl.appendChild(el('span', { class: 'tag ' + (cur.real ? 'real' : 'fiction'), text: cur.real ? 'Verklig' : 'Fiktion' }));
  }
  function renderInfo() {
    var t = cur; ui.info.innerHTML = ''; if (!t) return;
    var done = phase === 'solved';
    ui.info.className = 'spectro-info' + (done ? ' rinfo' : '');
    if (done) {
      ui.info.appendChild(el('div', { text: t.result }));
      ui.info.appendChild(el('span', { class: 'src', text: (t.real ? 'Källa: ' : '') + t.source + (t.real ? ' · Förenklad återgivning.' : '') }));
      var row = el('div', { class: 'spectro-row', style: { marginTop: '8px' } });
      var nx = nextTarget();
      if (nx) { var nb = el('button', { class: 'btn pri', type: 'button', text: 'Nästa: ' + nx.name }); help(nb, 'Öppnar nästa planet som inte är mätt än.'); nb.addEventListener('click', function () { load(nx.id); }); row.appendChild(nb); }
      var lb = el('button', { class: 'btn', type: 'button', text: 'Alla mål' }); help(lb, 'Visar listan med alla mål.'); lb.addEventListener('click', function () { showList(true); });
      row.appendChild(lb); ui.info.appendChild(row);
    } else {
      if (entNote) ui.info.appendChild(el('div', { class: 'spectro-note', text: entNote }));
      ui.info.appendChild(el('div', { text: t.intro }));
      if (t.thermal) ui.info.appendChild(el('span', { class: 'th', text: t.thermal }));
      ui.info.appendChild(el('span', { class: 'src', text: 'Stjärna: ' + t.star }));
      ui.info.appendChild(el('span', { class: 'src', text: (t.real ? 'Data: ' : '') + t.inst + (t.real ? ' · förenklat' : '') }));
    }
  }
  function renderCards() {
    if (sheet) sheet.classList.toggle('solved', phase === 'solved');
    for (var id in ui.cardEl) {
      var c = ui.cardEl[id];
      c.classList.toggle('ok', !!locked[id]);
      c.classList.toggle('sel', selMol === id);
      c.disabled = phase === 'solved';
    }
  }
  function renderFit() {
    var p = chi0 > 1.05 ? U.clamp(1 - Math.log(Math.max(chi, 1)) / Math.log(chi0), 0, 1) : 1;
    if (phase === 'transit') p = 0;
    ui.bar.style.width = (p * 100).toFixed(0) + '%';
    ui.chiv.textContent = phase === 'transit' ? 'χ² –' : 'χ² ' + num(chi, chi < 10 ? 2 : 1);
  }

  // ------------------------------------------------------------------ mållista
  function nextTarget() {
    var i0 = cur ? TARGETS.indexOf(cur) : -1;
    for (var k = 1; k <= TARGETS.length; k++) { var t = TARGETS[(i0 + k) % TARGETS.length]; if (!ST.solved[t.id] && t !== cur) return t; }
    return null;
  }
  function showList(on, note) {
    if (!ui.list) return;
    if (!on) { ui.list.classList.add('hide'); return; }
    ui.list.innerHTML = '';
    if (note) ui.list.appendChild(el('div', { class: 'spectro-note', text: note }));
    ui.list.appendChild(el('h3', { text: 'Verkliga mätningar (förenklade)' }));
    var fic = false;
    TARGETS.forEach(function (t) {
      if (!t.real && !fic) { fic = true; ui.list.appendChild(el('h3', { text: 'Fiktion' })); }
      var where = t.entity ? 'Finns i spelet nära sin stjärna' : t.real ? 'Bara i spektrometern' : 'Spelets påhittade värld';
      var b = el('button', { class: 'spectro-li', type: 'button' }, [
        el('span', { class: 'tag ' + (t.real ? 'real' : 'fiction'), text: t.real ? 'Verklig' : 'Fiktion' }),
        el('span', { class: 't' }, [el('b', { text: t.name }), el('span', { text: t.star + ' · ' + where })]),
        el('span', { class: 'ck', text: ST.solved[t.id] ? '✓ mätt' : '' })
      ]);
      help(b, 'Mät atmosfären på ' + t.name + '.');
      b.addEventListener('click', function () { load(t.id); });
      ui.list.appendChild(b);
    });
    ui.list.classList.remove('hide'); ui.list.scrollTop = 0;
  }

  // ------------------------------------------------------------------ öppna / stäng
  function load(id) {
    var t = TBY[id] || TARGETS[0];
    if (cur !== t) entNote = '';
    cur = t; locked = {}; fails = 0; selMol = null; flash.t = 0; guide.on = false;
    buildTarget(t); computeModel(); chi0 = chi; chiShown = chi;
    phase = 'transit'; phaseT = 0; reveal = 0;
    if (ST.solved[t.id]) {              // redan mätt: visa facit direkt
      t.answer.forEach(function (m) { locked[m] = true; }); computeModel(); phase = 'solved'; reveal = 1; phaseT = 9;
    }
    showList(false); setHead(); renderInfo(); renderCards(); renderFit();
    if (phase === 'solved') adaLine('Den här är redan mätt. Läs vad forskarna kom fram till, eller välj ett nytt mål.', 'good');
    else adaLine('Planeten passerar framför stjärnan. Jag mäter hur mycket ljus som skyms vid varje våglängd …', t.real ? '' : 'fic');
    if (!t.real) { try { HR.say('Obs: Tidvattenhem är fiktion, en del av spelets påhittade civilisationer. Mätningen är påhittad.', { tone: 'info', key: 'spectro:fiction' }); } catch (e) {} }
    sizeAll(); drawSpec(); drawTransit();
    emit('spectro:open', { planet: t.id });
    blip('open');
  }
  function open(id, note) {
    if (!HR.state.started) return;
    buildSheet();
    if (!isOpen) { isOpen = true; sheet.classList.remove('hide'); HR.state.modal = true; }
    if (id && TBY[id]) load(id);
    else if (!cur) load(nextTarget() ? nextTarget().id : TARGETS[0].id);
    else { sizeAll(); drawSpec(); }
    if (note) showList(true, note);
    try { HR.say('Transmissionsspektroskopi: när planeten passerar framför stjärnan silas ljuset genom dess atmosfär. Gaser sväljer vissa våglängder, och där ser planeten lite större ut. Dra en molekyl till en topp.', { tone: 'science', key: 'spectro:method' }); } catch (e) {}
  }
  function close() {
    if (!isOpen) return;
    isOpen = false; sheet.classList.add('hide'); endDrag(true);
    var m = document.getElementById('modal');
    if (!m || m.classList.contains('hide')) HR.state.modal = false;
    emit('spectro:close', {});
    blip('close');
  }

  // närmaste exoplanet i flygläge
  function nearPlanet() {
    var L = HR.world && HR.world.list; if (!L || !HR.player) return null;
    var best = null, bd = 160;
    for (var i = 0; i < L.length; i++) {
      var e = L[i]; if (!e || e.kind !== 'planet' || e.type !== 'exoplanet' || e.active === false) continue;
      var d = e.dist != null ? e.dist : e.position.distanceTo(HR.player.position);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
  function openFromEntity(e) {
    if (!e) { open(); return; }
    var pid = String(e.id).replace(/^planet:/, ''), d = e.data || {};
    if (TBY[pid]) { open(pid); return; }
    if (d.star === 'trappist-1') {
      if (!cur || cur.id !== 'trappist-1b') { cur = null; }
      open('trappist-1b');
      entNote = e.name + ' studeras just nu av JWST, och svaret är inte klart (2025: ingen vätgasatmosfär, annat oavgjort). Här mäter vi systemets innersta planet b.';
      renderInfo();
      return;
    }
    var why = d.method === 'radial-velocity'
      ? e.name + ' hittades genom att stjärnan gungar (radialhastighet). Den passerar inte framför stjärnan sett från jorden, så transmissionsspektroskopi går inte. Välj ett mål:'
      : e.name + ' är för liten eller för avlägsen för att dagens teleskop ska ha mätt dess atmosfär. Välj ett mål:';
    open(null, why);
  }

  // ------------------------------------------------------------------ dra och släpp
  function cardDown(ev, m, c) {
    if (phase === 'solved' || locked[m.id]) { if (locked[m.id]) adaLine(m.f + ' är redan på plats.', ''); return; }
    ev.preventDefault();
    drag = { m: m, c: c, x0: ev.clientX, y0: ev.clientY, moved: false, id: ev.pointerId, touch: ev.pointerType !== 'mouse' };
    window.addEventListener('pointermove', dragMove);
    window.addEventListener('pointerup', dragUp);
    window.addEventListener('pointercancel', dragCancel);
  }
  function dragMove(ev) {
    if (!drag || ev.pointerId !== drag.id) return;
    var dx = ev.clientX - drag.x0, dy = ev.clientY - drag.y0;
    if (!drag.moved && dx * dx + dy * dy > 64) {
      drag.moved = true; drag.c.classList.add('drag');
      ui.ghost.textContent = drag.m.f; ui.ghost.style.color = drag.m.col; ui.ghost.classList.remove('hide');
    }
    if (!drag.moved) return;
    var gy = ev.clientY - (drag.touch ? 46 : 0);
    ui.ghost.style.left = ev.clientX + 'px'; ui.ghost.style.top = gy + 'px';
    var r = ui.spc.getBoundingClientRect();
    if (ev.clientX >= r.left && ev.clientX <= r.right && gy >= r.top - 30 && gy <= r.bottom + 10) { guide.on = true; guide.lam = lamAtX(ev.clientX - r.left); }
    else guide.on = false;
  }
  function dragUp(ev) {
    if (!drag || ev.pointerId !== drag.id) return;
    var d = drag;
    if (!d.moved) {                    // tryck = välj kortet, tryck sedan i spektrumet
      endDrag(false);
      selMol = selMol === d.m.id ? null : d.m.id; renderCards();
      if (selMol) adaLine('Valt: ' + d.m.f + '. Tryck nu där i spektrumet du tror att ' + d.m.name.toLowerCase() + ' syns.', '');
      blip('click');
      return;
    }
    var gy = ev.clientY - (d.touch ? 46 : 0), r = ui.spc.getBoundingClientRect();
    var inside = ev.clientX >= r.left && ev.clientX <= r.right && gy >= r.top - 30 && gy <= r.bottom + 10;
    endDrag(false);
    if (inside) tryDrop(d.m, ev.clientX - r.left);
  }
  function dragCancel() { endDrag(false); }
  function endDrag(silent) {
    window.removeEventListener('pointermove', dragMove);
    window.removeEventListener('pointerup', dragUp);
    window.removeEventListener('pointercancel', dragCancel);
    if (drag && drag.c) drag.c.classList.remove('drag');
    drag = null; guide.on = false;
    if (ui.ghost) ui.ghost.classList.add('hide');
  }
  function chartDown(ev) { if (selMol) ev.preventDefault(); }
  function chartMove(ev) {
    if (drag || !selMol) return;
    var r = ui.spc.getBoundingClientRect(); guide.on = true; guide.lam = lamAtX(ev.clientX - r.left);
  }
  function chartUp(ev) {
    if (drag || !selMol) return;
    var r = ui.spc.getBoundingClientRect(), m = MOL[selMol];
    selMol = null; renderCards(); guide.on = false;
    tryDrop(m, ev.clientX - r.left);
  }

  // ------------------------------------------------------------------ bedömning
  function fmtL(l) { return num(l, l < 1 ? 2 : l < 3 ? 2 : 1); }
  function nearestTrueFeature(lnx) {
    var t = cur, best = null, bd = 0.13;
    for (var id in (t.feat || {})) t.feat[id].forEach(function (f) { var d = Math.abs(Math.log(f.b) - lnx); if (d < bd) { bd = d; best = { m: id, b: f.b }; } });
    return best;
  }
  function tryDrop(m, px) {
    if (!cur || phase === 'solved') return;
    if (phase !== 'play') { adaLine('Vänta tills spektrumet är klart.', ''); return; }
    var lam = lamAtX(px), lnx = Math.log(lam), t = cur, inAns = t.answer.indexOf(m.id) >= 0;
    var fx = px;
    if (inAns && m.flat) { accept(m, fx); return; }
    if (inAns) {
      var list = t.feat[m.id] || [], ok = false;
      for (var i = 0; i < list.length; i++) { var f = list[i]; if (Math.abs(Math.log(f.b) - lnx) < Math.max(0.13, f.s * 2.6)) { ok = true; break; } }
      if (ok) { accept(m, fx); return; }
      var bands = list.map(function (f) { return fmtL(f.b); }).join(', ');
      reject(m, fx, m.f + ' finns nog, men inte vid ' + fmtL(lam) + ' µm. Leta efter en topp vid ' + bands + ' µm.');
      return;
    }
    // fel kort
    var txt = t.notes && t.notes[m.id];
    if (!txt) {
      if (m.flat) txt = m.id === 'haze' ? 'Banden syns tydligt, så inga tjocka moln döljer dem här.' : 'Spektrumet har tydliga gasband. Planeten har alltså en atmosfär.';
      else {
        var inRange = m.bands.some(function (b) { return b >= t.range[0] && b <= t.range[1]; });
        if (!inRange) txt = m.name + 's band (' + m.txt + ') ligger utanför det här instrumentets mätområde.';
        else if (t.flat) txt = 'Spektrumet är platt: inga band från ' + m.name.toLowerCase() + ' syns. Förväntningsmodellen med klar vätgas passar dåligt. Något gör spektrumet platt.';
        else {
          var nf = nearestTrueFeature(lnx);
          txt = nf ? 'Toppen vid ' + fmtL(nf.b) + ' µm passar inte ' + m.f + '. Titta på kortens våglängder.' : 'Inga tecken på ' + m.name.toLowerCase() + ' (' + m.f + ') i den här atmosfären.';
        }
      }
    }
    reject(m, fx, txt);
  }
  function accept(m, px) {
    locked[m.id] = true; computeModel();
    flash.t = 0.9; flash.x = px; flash.ok = true;
    blip('lock');
    emit('spectro:lock', { planet: cur.id, mol: m.id });
    renderCards(); renderFit();
    if (solvedAll()) { solve(); return; }
    var left = cur.answer.filter(function (a) { return !locked[a]; }).length;
    adaLine(m.f + ' låst! Modellen passar bättre: χ² ' + num(chi, chi < 10 ? 2 : 1) + '. ' + (left === 1 ? 'En sak kvar att förklara.' : left + ' saker kvar att förklara.'), 'good');
  }
  function reject(m, px, txt) {
    fails++; flash.t = 0.9; flash.x = px; flash.ok = false;
    blip('error');
    if (fails >= 3 && fails % 3 === 0) {
      var a = null; for (var i = 0; i < cur.answer.length; i++) if (!locked[cur.answer[i]]) { a = cur.answer[i]; break; }
      if (a) {
        var mm = MOL[a], fl = cur.feat && cur.feat[a];
        txt += ' Tips: ' + (mm.flat ? 'prova kortet "' + mm.f + ' ' + (a === 'bare' ? mm.name : '') + '".' : 'leta efter ' + mm.f + ' vid ' + (fl ? fl.map(function (f) { return fmtL(f.b); }).join(', ') : mm.txt) + ' µm.');
      }
    }
    adaLine(txt, 'bad');
  }
  function solve() {
    var t = cur, first = !ST.solved[t.id];
    phase = 'solved'; computeModel();
    ST.solved[t.id] = true; persist();
    renderCards(); renderFit(); renderInfo();
    blip('science');
    adaLine((t.real ? 'Atmosfären förklarad! ' : 'Fiktiv atmosfär förklarad! ') + 'Modellen följer mätningen med χ² ' + num(chi, 2) + ' – resten är brus.', t.real ? 'good' : 'fic');
    if (first) {
      try {
        HR.discover('spectro:' + t.id, { title: 'Atmosfär: ' + t.name, text: t.result, kind: 'spectro', real: t.real, points: t.real ? 150 : 80 });
      } catch (e) { fail('discover', e); }
      try {
        if (HR.inv && HR.inv.add) {
          if (t.real) { HR.inv.add('data-core', 1, { silent: true }); HR.inv.add('credits', 120, { silent: true }); }
          else HR.inv.add('signal-crystal', 1, { silent: true });
          adaLine((t.real ? 'Atmosfären förklarad! Belöning: 1 datakärna och 120 krediter.' : 'Fiktiv atmosfär förklarad! Belöning: 1 signalkristall.') + ' χ² ' + num(chi, 2) + '.', t.real ? 'good' : 'fic');
        }
      } catch (e) { fail('reward', e); }
    }
    emit('spectro:solved', { planet: t.id, real: t.real });
  }

  // ------------------------------------------------------------------ rita
  var dpr = 1, SW = 0, SH = 0, TW = 0, TH = 0, sctx = null, tctx = null;
  var PAD = { l: 50, r: 10, t: 12, b: 30 };
  function sizeAll() {
    if (!ui.spc) return;
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    var w = ui.spc.clientWidth, h = ui.spc.clientHeight;
    if (w !== SW || h !== SH || ui.spc.width !== Math.round(w * dpr)) { SW = w; SH = h; ui.spc.width = Math.max(1, Math.round(w * dpr)); ui.spc.height = Math.max(1, Math.round(h * dpr)); sctx = ui.spc.getContext('2d'); }
    w = ui.trc.clientWidth; h = ui.trc.clientHeight;
    if (w !== TW || h !== TH || ui.trc.width !== Math.round(w * dpr)) { TW = w; TH = h; ui.trc.width = Math.max(1, Math.round(w * dpr)); ui.trc.height = Math.max(1, Math.round(h * dpr)); tctx = ui.trc.getContext('2d'); }
    PAD.l = SW < 420 ? 44 : 52;
  }
  function lamAtX(px) {
    if (!cur) return 1;
    var l0 = Math.log(cur.range[0]), l1 = Math.log(cur.range[1]), f = U.clamp((px - PAD.l) / Math.max(1, SW - PAD.l - PAD.r), 0, 1);
    return Math.exp(l0 + (l1 - l0) * f);
  }
  function xOf(lam) { var l0 = Math.log(cur.range[0]), l1 = Math.log(cur.range[1]); return PAD.l + (Math.log(lam) - l0) / (l1 - l0) * (SW - PAD.l - PAD.r); }
  var yMin = 0, yMax = 1;
  function yOf(v) { return PAD.t + (1 - (v - yMin) / (yMax - yMin)) * (SH - PAD.t - PAD.b); }
  var TICKS = [0.3, 0.4, 0.5, 0.6, 0.8, 1, 1.5, 2, 3, 4, 5];
  function drawSpec() {
    if (!sctx || !cur || SW < 10) return;
    var c = sctx, t = cur, k, i;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, SW, SH);
    // y-område från data och modell
    var lo = 1e9, hi = -1e9;
    for (k = 0; k < G.n; k++) {
      lo = Math.min(lo, G.data[k] - t.noise, G.model[k]); hi = Math.max(hi, G.data[k] + t.noise, G.model[k]);
    }
    var padv = (hi - lo) * 0.1 + 20; yMin = lo - padv; yMax = hi + padv;
    // rutnät
    c.lineWidth = 1; c.font = '500 10.5px ' + monoFont(); c.textBaseline = 'middle';
    var span = yMax - yMin, step = niceStep(span / 5), dec = step >= 1000 ? 1 : step >= 100 ? 2 : 3;
    c.textAlign = 'right';
    for (var v = Math.ceil(yMin / step) * step; v <= yMax; v += step) {
      var y = Math.round(yOf(v)) + 0.5;
      c.strokeStyle = 'rgba(160,190,230,.09)'; c.beginPath(); c.moveTo(PAD.l, y); c.lineTo(SW - PAD.r, y); c.stroke();
      c.fillStyle = 'rgba(160,170,190,.85)'; c.fillText(num(v / 10000, dec), PAD.l - 5, y);
    }
    c.textAlign = 'center'; c.textBaseline = 'top';
    for (i = 0; i < TICKS.length; i++) {
      var L = TICKS[i]; if (L < t.range[0] || L > t.range[1]) continue;
      var x = Math.round(xOf(L)) + 0.5;
      c.strokeStyle = 'rgba(160,190,230,.09)'; c.beginPath(); c.moveTo(x, PAD.t); c.lineTo(x, SH - PAD.b); c.stroke();
      c.fillStyle = 'rgba(160,170,190,.85)'; c.fillText(num(L, 1), x, SH - PAD.b + 4);
    }
    c.fillStyle = 'rgba(143,151,168,.9)'; c.textAlign = 'right'; c.fillText('µm', SW - PAD.r, SH - PAD.b + 16);
    c.save(); c.translate(11, (SH - PAD.b + PAD.t) / 2); c.rotate(-Math.PI / 2); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('transitdjup %', 0, 0); c.restore();
    // låsta band
    for (var id in locked) {
      var m = MOL[id], fl = t.feat && t.feat[id]; if (!m || !fl) continue;
      for (i = 0; i < fl.length; i++) {
        var f = fl[i], xa = xOf(f.b * Math.exp(-f.s * 1.8)), xb = xOf(f.b * Math.exp(f.s * 1.8));
        c.fillStyle = hexA(m.col, 0.13); c.fillRect(xa, PAD.t, xb - xa, SH - PAD.t - PAD.b);
        c.fillStyle = m.col; c.font = '700 11px ' + dispFont(); c.textAlign = 'center'; c.textBaseline = 'top';
        c.fillText(m.f, (xa + xb) / 2, PAD.t + 2 + (i % 2) * 12);
      }
    }
    // förväntningsmodell för platta mål
    var nShow = phase === 'transit' ? 0 : Math.floor(G.n * U.clamp(reveal, 0, 1));
    // datapunkter
    for (k = 0; k < nShow; k++) {
      var px = xOf(G.lam[k]), py = yOf(G.data[k]), e = (SH - PAD.t - PAD.b) * t.noise / (yMax - yMin);
      c.strokeStyle = 'rgba(200,210,230,.32)'; c.beginPath(); c.moveTo(px, py - e); c.lineTo(px, py + e); c.stroke();
      c.fillStyle = '#e9e6dc'; c.beginPath(); c.arc(px, py, SW < 420 ? 1.9 : 2.3, 0, 6.2832); c.fill();
    }
    // modell
    if (phase !== 'transit') {
      c.lineWidth = 2.2; c.strokeStyle = phase === 'solved' ? '#8fe3a2' : (t.flat && !(locked.haze || locked.bare) ? '#ff9a5c' : '#7fd6ff');
      c.beginPath();
      var steps = Math.max(60, Math.floor(SW / 3));
      for (i = 0; i <= steps; i++) {
        var fx = i / steps, kk = Math.min(G.n - 1, Math.max(0, fx * G.n - 0.5)), k0 = Math.floor(kk), k1 = Math.min(G.n - 1, k0 + 1), w = kk - k0;
        var mv = G.model[k0] * (1 - w) + G.model[k1] * w, xx = PAD.l + fx * (SW - PAD.l - PAD.r);
        if (i === 0) c.moveTo(xx, yOf(mv)); else c.lineTo(xx, yOf(mv));
      }
      c.stroke(); c.lineWidth = 1;
      // förklaring
      c.font = '500 10.5px ' + monoFont(); c.textAlign = 'right'; c.textBaseline = 'top';
      c.fillStyle = c.strokeStyle;
      var lab = phase === 'solved' ? 'modell: förklarad' : (t.flat && !(locked.haze || locked.bare) ? 'förväntan: klar vätgasatmosfär' : 'modell');
      c.textAlign = 'left'; c.textBaseline = 'bottom';
      c.fillText('— ' + lab, PAD.l + 6, SH - PAD.b - 4);
      c.fillStyle = 'rgba(233,230,220,.75)'; c.fillText('● mätning ± brus', PAD.l + 6, SH - PAD.b - 18);
    }
    // guide vid drag
    if (guide.on) {
      var gx = Math.round(xOf(guide.lam)) + 0.5;
      c.strokeStyle = 'rgba(255,179,71,.85)'; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(gx, PAD.t); c.lineTo(gx, SH - PAD.b); c.stroke(); c.setLineDash([]);
      c.fillStyle = '#ffb347'; c.font = '600 12px ' + monoFont(); c.textBaseline = 'top';
      c.textAlign = gx > SW - 70 ? 'right' : 'left'; c.fillText(fmtL(guide.lam) + ' µm', gx + (gx > SW - 70 ? -5 : 5), PAD.t + 30);
    }
    if (flash.t > 0) {
      c.strokeStyle = flash.ok ? 'rgba(143,227,162,' + flash.t + ')' : 'rgba(255,107,94,' + flash.t + ')';
      c.lineWidth = 3; c.beginPath(); c.moveTo(flash.x, PAD.t); c.lineTo(flash.x, SH - PAD.b); c.stroke(); c.lineWidth = 1;
    }
    if (phase === 'transit') {
      c.fillStyle = 'rgba(127,214,255,.8)'; c.font = '600 13px ' + dispFont(); c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('Mäter transit …', (SW + PAD.l) / 2, SH / 2);
    }
    if (t.real === false) { c.fillStyle = 'rgba(197,139,255,.85)'; c.font = '700 10px ' + monoFont(); c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText('FIKTION', PAD.l + 6, PAD.t + 4); }
  }
  function niceStep(raw) { var p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), n = raw / p; return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * p; }
  function hexA(h, a) { var n = parseInt(h.slice(1), 16); return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; }
  function monoFont() { return '"IBM Plex Mono", ui-monospace, Menlo, monospace'; }
  function dispFont() { return '"Chakra Petch", "Trebuchet MS", system-ui, sans-serif'; }

  // cirkelöverlapp (andel av stjärnskivan som skyms)
  function overlap(d, R, r) {
    if (d >= R + r) return 0;
    if (d <= R - r) return r * r / (R * R);
    var a = r * r * Math.acos((d * d + r * r - R * R) / (2 * d * r)) + R * R * Math.acos((d * d + R * R - r * r) / (2 * d * R))
      - 0.5 * Math.sqrt(Math.max(0, (-d + r + R) * (d + r - R) * (d - r + R) * (d + r + R)));
    return a / (Math.PI * R * R);
  }
  var trT = 0;
  function drawTransit() {
    if (!tctx || !cur || TW < 10) return;
    var c = tctx, t = cur, W = TW, H = TH;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    var split = Math.min(W * 0.36, H * 1.9), R = Math.min(split * 0.36, H * 0.38), cx = split * 0.5, cy = H * 0.5;
    var rr = Math.sqrt(t.base / 1e6), pr = Math.max(R * rr, 3);
    var col = t.starCol;
    // glöd
    var g = c.createRadialGradient(cx, cy, R * 0.6, cx, cy, R * 1.7);
    g.addColorStop(0, 'rgba(' + (col[0] * 255 | 0) + ',' + (col[1] * 255 | 0) + ',' + (col[2] * 255 | 0) + ',.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, split, H);
    // stjärnskiva med randfördunkling
    g = c.createRadialGradient(cx - R * 0.1, cy - R * 0.1, 0, cx, cy, R);
    g.addColorStop(0, 'rgb(255,' + (240 + col[1] * 15 | 0) + ',' + (200 + col[2] * 55 | 0) + ')');
    g.addColorStop(0.65, 'rgb(' + (col[0] * 250 | 0) + ',' + (col[1] * 215 | 0) + ',' + (col[2] * 170 | 0) + ')');
    g.addColorStop(1, 'rgb(' + (col[0] * 150 | 0) + ',' + (col[1] * 90 | 0) + ',' + (col[2] * 60 | 0) + ')');
    c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R, 0, 6.2832); c.fill();
    // planetens läge: fas 0..1 över en transit (loopar)
    var ph = (trT % 4.2) / 4.2, span = R + pr + 6, px = cx - span + ph * span * 2, py = cy + R * 0.18;
    // atmosfärsring
    c.strokeStyle = t.real ? 'rgba(127,214,255,.85)' : 'rgba(197,139,255,.85)'; c.lineWidth = Math.max(1.2, pr * 0.22);
    c.beginPath(); c.arc(px, py, pr + c.lineWidth * 0.5, 0, 6.2832); c.stroke();
    c.fillStyle = '#020306'; c.beginPath(); c.arc(px, py, pr, 0, 6.2832); c.fill();
    // ljuskurva
    var gx0 = split + 12, gx1 = W - 10, gy0 = 16, gy1 = H - 18, depth = t.base / 1e6;
    var fTop = 1 + depth * 0.25, fBot = 1 - depth * 1.35;
    c.strokeStyle = 'rgba(160,190,230,.18)'; c.lineWidth = 1; c.strokeRect(gx0 + 0.5, gy0 + 0.5, gx1 - gx0, gy1 - gy0);
    c.font = '500 10px ' + monoFont(); c.fillStyle = 'rgba(160,170,190,.85)'; c.textAlign = 'left'; c.textBaseline = 'top';
    c.fillText('ljus från stjärnan', gx0 + 4, 2);
    c.textAlign = 'right'; c.fillText('djup ' + num(depth * 100, depth < 0.01 ? 2 : 1) + ' %', gx1, 2);
    c.textBaseline = 'bottom'; c.textAlign = 'left'; c.fillText('tid →', gx0 + 4, H - 2);
    var maxPh = phase === 'transit' ? ph : 1, N = 80;
    c.strokeStyle = '#ffb347'; c.lineWidth = 1.8; c.beginPath();
    for (var i = 0; i <= N; i++) {
      var q = i / N; if (q > maxPh) break;
      var xq = cx - span + q * span * 2, d = Math.sqrt((xq - cx) * (xq - cx) + (py - cy) * (py - cy));
      var fl = 1 - overlap(d, R, pr) * (depth / Math.max(1e-6, (pr * pr) / (R * R)));
      var X = gx0 + q * (gx1 - gx0), Y = gy0 + (fTop - fl) / (fTop - fBot) * (gy1 - gy0);
      if (i === 0) c.moveTo(X, Y); else c.lineTo(X, Y);
    }
    c.stroke();
    // markör för nuvarande fas
    var Xn = gx0 + ph * (gx1 - gx0);
    c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = 1; c.beginPath(); c.moveTo(Xn, gy0); c.lineTo(Xn, gy1); c.stroke();
  }

  // ------------------------------------------------------------------ uppdatering
  var drawAcc = 0, sizeAcc = 0, lastNow = 0;
  function tick(dt) {
    if (!isOpen || !cur) return;
    trT += dt;
    phaseT += dt;
    if (phase === 'transit' && phaseT > 2.6) { phase = 'reveal'; phaseT = 0; adaLine('Spektrum klart snart …', cur.real ? '' : 'fic'); }
    if (phase === 'reveal') {
      reveal = Math.min(1, phaseT / 1.3);
      if (reveal >= 1) {
        phase = 'play'; renderFit();
        adaLine(cur.flat
          ? 'Orange kurva: vad en klar vätgasatmosfär borde ge. Mätningen ser annorlunda ut. Vilket kort förklarar det?' + (cur.thermal ? ' Ledtråd: ' + cur.thermal : '')
          : 'Toppar = där gaser sväljer ljus. Dra ett molekylkort till en topp, eller tryck på kortet och sedan på toppen.', cur.real ? '' : 'fic');
        blip('ping');
      }
    }
    if (flash.t > 0) flash.t = Math.max(0, flash.t - dt * 1.4);
    sizeAcc -= dt; if (sizeAcc <= 0) { sizeAcc = 0.5; sizeAll(); }
    drawAcc -= dt;
    if (drawAcc <= 0) { drawAcc = 1 / 30; drawTransit(); drawSpec(); }
  }

  // ------------------------------------------------------------------ in/ut
  var menuDone = false;
  function tryMenu() {
    if (menuDone || !HR.menu || typeof HR.menu.add !== 'function') return;
    try {
      HR.menu.add({ id: 'spectro', label: 'Spektrometern', icon: '≋', help: 'Mät exoplaneters atmosfärer med transmissionsspektroskopi (tangent Y).',
        onClick: function () { if (HR.menu.close) try { HR.menu.close(); } catch (e) {} var p = HR.state.mode === 'flight' ? nearPlanet() : null; if (p) openFromEntity(p); else open(); } });
      menuDone = true;
    } catch (err) { fail('menu', err); menuDone = true; }
  }
  function onKey(e) {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.code === 'KeyY' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (isOpen) { close(); return; }
      if (HR.state.modal || !HR.state.started) return;
      var p = HR.state.mode === 'flight' ? nearPlanet() : null;
      if (p) openFromEntity(p); else open();
    } else if (e.code === 'Escape' && isOpen) {
      if (ui.list && !ui.list.classList.contains('hide') && cur) showList(false); else close();
    }
  }

  HR.spectro = {
    open: function (id) { open(id); }, close: close, isOpen: function () { return isOpen; },
    targets: function () { return TARGETS.map(function (t) { return { id: t.id, name: t.name, real: t.real, solved: !!ST.solved[t.id] }; }); },
    solved: function () { return JSON.parse(JSON.stringify(ST.solved)); },
    solve: function (id) {
      if (id && (!cur || cur.id !== id)) open(id); else if (!isOpen) open(id);
      if (!cur || phase === 'solved') return false;
      phase = 'play'; reveal = 1;
      cur.answer.forEach(function (a) { if (!locked[a]) { locked[a] = true; } });
      computeModel(); solve(); return true;
    },
    _dropTest: function (molId, lam) { if (!cur) return; var m = MOL[molId]; if (m) tryDrop(m, xOf(lam)); }
  };

  HR.register({
    id: 'spectro',
    init: function () {
      var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
      window.addEventListener('keydown', onKey);
      HR.bus.on('ready', tryMenu); HR.bus.on('start', tryMenu);
      HR.bus.on('resize', function () { if (isOpen) { sizeAll(); drawSpec(); drawTransit(); } });
      HR.bus.on('mode', function (ev) { if (isOpen && ev && ev.mode === 'walk') close(); });
      if (HR.actions && HR.actions.add) HR.actions.add({
        id: 'spectro:measure', label: 'Mät atmosfären', priority: 1.95,
        test: function () { return HR.state.mode === 'flight' && HR.state.started && !isOpen && !!nearPlanet(); },
        run: function () { openFromEntity(nearPlanet()); }
      });
      tryMenu();
    },
    update: function (dt) {
      if (!menuDone && HR.menu) tryMenu();
      // väggklocka: animationen ska ta lika lång tid även när bildfrekvensen är låg
      var now = (window.performance && performance.now) ? performance.now() : Date.now();
      var rdt = lastNow ? U.clamp((now - lastNow) / 1000, 0, 0.5) : dt; lastNow = now;
      if (isOpen) { try { tick(rdt); } catch (err) { fail('tick', err); } }
    }
  });
})();
