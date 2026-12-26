/* HYPERREALM – HR_DATA.timeline : universums historia och framtid som tidsaxel.
 *
 * Tidskoordinat: logT = log10(år sedan Big Bang).  Nu ≈ 10.1395.  Plancktiden (5,39e-44 s) ≈ -50.77.
 * {
 *   nowLogT, minLogT, maxLogT, nowYears (13.787e9), secPerYear,
 *   epochs: [ { id, name, logTStart, logTEnd,     // sorterade, SAMMANHÄNGANDE (logTStart === föregående logTEnd)
 *               timeLabel,                        // svensk etikett för intervallet
 *               tempK,                            // representativ temperatur (strålning/CMB) i epoken, kelvin
 *               z,                                // representativ rödförskjutning; 0 = nu; null = framtid.
 *                                                 //   (före rekombinationen är z ≈ tempK/2.725, bara storleksordning)
 *               desc, facts:[..], real, source,   // real:false = spekulativt / bortom etablerad fysik
 *               visual:{ bg:[r,g,b], glow, starDensity, galaxyDensity, nebulaDensity,
 *                        starTint:[r,g,b], cmb, chaos },     // allt 0..1
 *               allows:{ stars, galaxies, planets, life, civilizations, blackHoles, pulsars } } ],  // booleans
 *   milestones: [ { id, name, logT, desc, real, source,
 *                   agoYears? } ],                // sorterade. agoYears: + = år före nu, - = år efter nu
 *                                                 //   (använd den för sena händelser: logT skiljer knappt 1977 från nu)
 *   cmb: { tempNowK, peakFreqNowHz, tempAtRelease, zRelease, note },
 *   fn:  { tempAtZ(z) -> K,  cmbPeakHz(tempK) -> Hz,
 *          logTToLabel(logT, sup?) -> "3 minuter" | "380 000 år" | "13,8 miljarder år" | "10^67 år"
 *                                     (sup=true ger "10⁶⁷ år"),
 *          epochAt(logT) -> epoch }
 * }
 * allows är fysikaliskt försiktiga; spelet får bryta mot dem med innehåll märkt real:false.
 */
window.HR_DATA = window.HR_DATA || {};
(function () {
  var SEC_PER_YEAR = 3.15576e7, NOW = 13.787e9;
  function r4(x) { return Math.round(x * 1e4) / 1e4; }
  function sec(s) { return r4(Math.log10(s / SEC_PER_YEAR)); }   // sekunder efter Big Bang -> logT
  function yr(y) { return r4(Math.log10(y)); }                   // år efter Big Bang -> logT
  function ago(y) { return Math.log10(NOW - y); }                // år före nu -> logT (full precision)
  function V(bg, glow, sd, gd, nd, tint, cmb, chaos) {
    return { bg: bg, glow: glow, starDensity: sd, galaxyDensity: gd, nebulaDensity: nd, starTint: tint, cmb: cmb, chaos: chaos };
  }
  function A(list) {   // "stars galaxies ..." -> alla sju booleans
    var o = {}, on = list ? list.split(' ') : [];
    ['stars', 'galaxies', 'planets', 'life', 'civilizations', 'blackHoles', 'pulsars'].forEach(function (k) { o[k] = on.indexOf(k) >= 0; });
    return o;
  }
  var ALL = 'stars galaxies planets life civilizations blackHoles pulsars', W = [1, 1, 1];

  // Epokgränser i logT (21 gränser -> 20 epoker)
  var B = [-51, sec(1e-43), sec(1e-36), sec(1e-32), sec(1e-12), sec(1e-5), sec(1), sec(180), sec(1200),
    yr(2.5e5), yr(5e5), yr(1e8), yr(2.5e8), yr(1e9), yr(8e9), yr(14.5e9), yr(25e9), 14, 40, 100, 106];

  var E = [
    { id: 'planck', name: 'Planckepoken', timeLabel: '0 – 10⁻⁴³ s', tempK: 1.4e32, z: 5e31, real: true, source: 'Plancktid 5,39·10⁻⁴⁴ s (CODATA)',
      desc: 'Tidens första ögonblick. Gravitation och kvantfysik är ett och samma, och ingen känd fysik kan beskriva vad som händer.',
      facts: ['Plancktiden är 5,39·10⁻⁴⁴ sekunder – den kortaste meningsfulla tiden.', 'Plancktemperaturen är cirka 1,4·10³² K.', 'Plancklängden är 1,6·10⁻³⁵ m.', 'Det krävs en teori för kvantgravitation för att förstå epoken – den saknas ännu.'],
      visual: V([1, 1, 1], 1, 0, 0, 0, W, 0, 1), allows: A('') },
    { id: 'grand-unification', name: 'Den stora föreningens epok', timeLabel: '10⁻⁴³ – 10⁻³⁶ s', tempK: 1e28, z: 4e27, real: false, source: 'GUT-teorier (obekräftade)',
      desc: 'Gravitationen har lösgjort sig. Stark, svag och elektromagnetisk kraft tros ännu vara en enda urkraft – en hypotes som aldrig bekräftats.',
      facts: ['Föreningen väntas ske vid cirka 10¹⁶ GeV, långt bortom alla acceleratorer.', 'Storförenade teorier förutsäger att protonen sönderfaller – något ingen sett.', 'När den starka kraften bryter sig loss kan inflationen ha startat.'],
      visual: V([1, 0.97, 1], 1, 0, 0, 0, W, 0, 0.95), allows: A('') },
    { id: 'inflation', name: 'Inflationen', timeLabel: '10⁻³⁶ – 10⁻³² s', tempK: 1e27, z: 4e26, real: true, source: 'Guth 1981; stöds av Planck 2018 (ledande teori, ej bevisad)',
      desc: 'Rymden sväller exponentiellt – snabbare än ljuset. Kvantfluktuationer dras ut till fröna för alla framtida galaxer.',
      facts: ['Universum växte minst 10²⁶ gånger på en bråkdel av en sekund.', 'Förklarar varför rymden är så platt och jämn åt alla håll.', 'När inflationen tog slut blev dess energi till het partikelsoppa ("återupphettning").', 'Tidpunkten och temperaturen är modellberoende.'],
      visual: V([0.95, 0.85, 1], 1, 0, 0, 0, W, 0, 1), allows: A('') },
    { id: 'electroweak', name: 'Elektrosvaga epoken', timeLabel: '10⁻³² – 10⁻¹² s', tempK: 1e15, z: 4e14, real: true, source: 'Standardmodellen; Higgs upptäckt vid CERN 2012',
      desc: 'Elektromagnetism och svag kraft är fortfarande samma kraft. Vid epokens slut slår Higgsfältet till och partiklarna får massa.',
      facts: ['Symmetrin bryts vid cirka 10¹⁵ K (≈100 GeV) – energier som LHC når.', 'W- och Z-bosonerna blir tunga; fotonen förblir masslös.', 'Före brottet rörde sig alla partiklar med ljusets hastighet.'],
      visual: V([1, 0.9, 0.95], 1, 0, 0, 0, W, 0, 0.9), allows: A('') },
    { id: 'quark', name: 'Kvarkepoken', timeLabel: '10⁻¹² – 10⁻⁵ s', tempK: 1e13, z: 4e12, real: true, source: 'Standardmodellen; kvark-gluonplasma vid RHIC/LHC',
      desc: 'En kokande soppa av fria kvarkar och gluoner fyller allt. Det är för hett för att protoner ska kunna hålla ihop.',
      facts: ['Kvark-gluonplasma har återskapats i partikelacceleratorer.', 'Soppan fryser till protoner och neutroner vid cirka 2·10¹² K.', 'På en miljard antikvarkar gick det en miljard och en kvark – överskottet är all materia vi ser.'],
      visual: V([1, 0.85, 0.8], 1, 0, 0, 0, W, 0, 0.85), allows: A('') },
    { id: 'hadron', name: 'Hadronepoken', timeLabel: '10⁻⁵ – 1 s', tempK: 1e11, z: 4e10, real: true, source: 'Standardkosmologi (Kolb & Turner 1990)',
      desc: 'Kvarkarna låses in i protoner och neutroner. Materia och antimateria förintar varandra i ett gammablixtrande inferno.',
      facts: ['Nästan alla hadroner och antihadroner förintas – en på miljarden överlever.', 'Vid ungefär 1 sekund och 10¹⁰ K släpper neutrinerna taget och far fritt.', 'Förhållandet neutroner:protoner fryser vid ungefär 1:6.'],
      visual: V([1, 0.85, 0.7], 1, 0, 0, 0, W, 0, 0.75), allows: A('') },
    { id: 'lepton', name: 'Leptonepoken', timeLabel: '1 s – 3 min', tempK: 3e9, z: 1e9, real: true, source: 'Standardkosmologi (Kolb & Turner 1990)',
      desc: 'Elektroner och positroner dominerar tills de förintar varandra och värmer upp ljuset. Kvar blir ett litet överskott av elektroner.',
      facts: ['Det mesta av elektron–positron-förintelsen är klar efter cirka 10 sekunder.', 'Neutrinerna från den här tiden finns kvar i dag som en bakgrund på 1,95 K – ännu aldrig direkt uppmätt.', 'Fria neutroner sönderfaller med en halveringstid på cirka 10 minuter – klockan tickar.'],
      visual: V([1, 0.88, 0.7], 1, 0, 0, 0, W, 0, 0.65), allows: A('') },
    { id: 'nucleosynthesis', name: 'Nukleosyntesen', timeLabel: '3 – 20 min', tempK: 8e8, z: 3e8, real: true, source: 'Alpher, Bethe & Gamow 1948; Planck 2018',
      desc: 'Hela universum är en fusionsreaktor. På en kvart smids de första atomkärnorna – sedan blir det för svalt och glest.',
      facts: ['Resultat: cirka 75 % väte och 25 % helium-4 (i massa).', 'Dessutom spår av deuterium, helium-3 och litium-7.', 'De uppmätta halterna stämmer med teorin – ett av Big Bangs starkaste bevis.', 'Allt tyngre än litium skapas långt senare, i stjärnor.'],
      visual: V([1, 0.9, 0.75], 1, 0, 0, 0, W, 0, 0.55), allows: A('') },
    { id: 'photon', name: 'Fotonepoken', timeLabel: '20 min – 250 000 år', tempK: 9300, z: 3400, real: true, source: 'Planck 2018',
      desc: 'Ett ogenomskinligt, glödande plasma. Ljuset studsar mot fria elektroner och kommer ingenstans – universum är en lysande dimma.',
      facts: ['Efter cirka 51 000 år (z ≈ 3400) väger materian tyngre än strålningen.', 'Ljudvågor i plasmat lämnar avtryck som syns i galaxernas fördelning än i dag.', 'Inga atomer finns ännu – bara kärnor, elektroner och ljus.'],
      visual: V([1, 0.8, 0.5], 0.95, 0, 0, 0, W, 0.2, 0.4), allows: A('') },
    { id: 'recombination', name: 'Rekombinationen – ljuset släpps fritt', timeLabel: '≈ 380 000 år', tempK: 3000, z: 1090, real: true, source: 'Penzias & Wilson 1965; COBE/FIRAS; Planck 2018',
      desc: 'Elektroner fångas in av kärnorna och de första atomerna bildas. Dimman lättar och ljuset far fritt – det är den kosmiska bakgrundsstrålningen.',
      facts: ['Universum är cirka 3000 K och glöder orange som en glödtråd.', 'Samma ljus når oss i dag utsträckt 1090 gånger: 2,725 K med topp vid 160 GHz.', 'Ojämnheterna är bara en del på 100 000 – men blev till galaxer.', 'En liten del av bruset i en gammal analog tv var just det här ljuset.'],
      visual: V([0.95, 0.5, 0.15], 0.8, 0, 0, 0, W, 1, 0.2), allows: A('') },
    { id: 'dark-ages', name: 'Den mörka tiden', timeLabel: '500 000 – 100 miljoner år', tempK: 275, z: 100, real: true, source: 'Planck 2018; Loeb 2014',
      desc: 'Glöden bleknar ut i infrarött och inga stjärnor har tänts. Bara kall vätgas som långsamt faller in mot den mörka materians klumpar.',
      facts: ['Enda signalen är vätets 21 cm-linje (1420,4 MHz), nedskiftad till cirka 14–46 MHz.', 'Vid z ≈ 100, omkring 15 miljoner år, var hela universum rumstempererat.', 'Ingen har ännu uppmätt signalen – den kräver radioteleskop på månens baksida.'],
      visual: V([0.03, 0.01, 0.01], 0.04, 0, 0, 0.15, W, 0.25, 0.05), allows: A('') },
    { id: 'cosmic-dawn', name: 'Den kosmiska gryningen', timeLabel: '100 – 250 miljoner år', tempK: 57, z: 20, real: true, source: 'Bromm & Larson 2004; JWST',
      desc: 'De första stjärnorna tänds: jättar av rent väte och helium som brinner blåvitt, lever kort och dör i våldsamma supernovor.',
      facts: ['Population III-stjärnor vägde tiotals till hundratals solmassor.', 'De levde bara några miljoner år – ingen har ännu observerats direkt.', 'De skapade de första tunga grundämnena: kol, syre, järn.', 'Vätets 21 cm-linje från z ≈ 20 hamnar vid cirka 68 MHz.'],
      visual: V([0.01, 0.01, 0.04], 0.08, 0.12, 0.02, 0.3, [0.65, 0.8, 1], 0.08, 0.2), allows: A('stars blackHoles pulsars') },
    { id: 'reionization', name: 'Återjoniseringen', timeLabel: '250 miljoner – 1 miljard år', tempK: 24, z: 7.7, real: true, source: 'Planck 2018 (z ≈ 7,7); JWST',
      desc: 'Ultraviolett ljus från unga stjärnor och galaxer bränner bubblor i vätgasen tills hela rymden åter är joniserad – och genomskinlig.',
      facts: ['Halvvägs vid z ≈ 7,7, klart vid z ≈ 5,5–6.', 'JWST ser oväntat ljusa galaxer redan vid z ≈ 14.', 'Kvasarer med svarta hål på över en miljard solmassor finns redan vid z ≈ 7,6.'],
      visual: V([0.02, 0.02, 0.07], 0.12, 0.3, 0.2, 0.5, [0.7, 0.82, 1], 0.04, 0.3), allows: A('stars galaxies blackHoles pulsars') },
    { id: 'cosmic-noon', name: 'Galaxernas tid och kosmiskt middagsljus', timeLabel: '1 – 8 miljarder år', tempK: 8.2, z: 2, real: true, source: 'Madau & Dickinson 2014',
      desc: 'Galaxer krockar, växer och föder stjärnor i rasande takt. Kvasarer lyser som fyrar över hela universum.',
      facts: ['Stjärnbildningen toppade vid z ≈ 2, cirka 3,5 miljarder år efter Big Bang.', 'Då föddes stjärnor ungefär tio gånger snabbare än i dag.', 'Även kvasarerna var som flest vid z ≈ 2–3.', 'Vintergatans skiva tar form.'],
      visual: V([0.02, 0.02, 0.08], 0.1, 0.8, 0.9, 0.8, [0.85, 0.9, 1], 0.01, 0.25), allows: A(ALL) },
    { id: 'present', name: 'Nutiden – den mörka energins tid', timeLabel: '8 – 14,5 miljarder år', tempK: 2.725, z: 0, real: true, source: 'Planck 2018 (ålder 13,787 miljarder år)',
      desc: 'Solen och jorden föds, liv uppstår och börjar lyssna mot stjärnorna. Samtidigt tar mörk energi över och expansionen accelererar.',
      facts: ['Universum är 13,787 ± 0,020 miljarder år gammalt.', 'Solen bildades 9,2 miljarder år efter Big Bang.', 'Innehåll: cirka 68 % mörk energi, 27 % mörk materia, 5 % vanlig materia.', 'Expansionen har accelererat sedan ungefär 7,7 miljarder år efter Big Bang.', 'Bakgrundsstrålningen är 2,725 K med topp vid 160,2 GHz.'],
      visual: V([0.01, 0.015, 0.05], 0.05, 1, 1, 0.6, [1, 0.96, 0.9], 0, 0.1), allows: A(ALL) },
    { id: 'near-future', name: 'Den nära framtiden', timeLabel: '14,5 – 25 miljarder år', tempK: 2, z: null, real: true, source: 'van der Marel m.fl. 2012; Schröder & Smith 2008',
      desc: 'Andromeda fyller natthimlen och smälter samman med Vintergatan. Solen sväller till en röd jätte och jorden bränns till slagg.',
      facts: ['Andromeda närmar sig med cirka 110 km/s.', 'Om cirka 5 miljarder år tar solens väte i kärnan slut.', 'Som röd jätte når solen ungefär ut till jordens bana.', 'Solen slutar som en vit dvärg, stor som jorden.'],
      visual: V([0.02, 0.012, 0.04], 0.06, 0.9, 0.8, 0.45, [1, 0.88, 0.75], 0, 0.15), allows: A(ALL) },
    { id: 'late-stelliferous', name: 'Den sena stjärneran', timeLabel: '25 miljarder – 10¹⁴ år', tempK: 1e-3, z: null, real: true, source: 'Adams & Laughlin 1997; Krauss & Scherrer 2007',
      desc: 'Gasen tar slut och inga nya stjärnor föds. Kvar glöder sparsamma röda dvärgar i en galax som blivit ensam i ett tomt universum.',
      facts: ['De minsta röda dvärgarna kan lysa i upp till cirka 10 biljoner (10¹³) år.', 'Efter omkring 100–150 miljarder år har alla galaxer utanför vår egen grupp försvunnit ur sikte.', 'Bakgrundsstrålningen tunnas ut tills den inte går att mäta – spåren av Big Bang suddas ut.', 'De sista stjärnorna slocknar efter ungefär 10¹⁴ år.'],
      visual: V([0.015, 0.005, 0.01], 0.02, 0.35, 0.05, 0.05, [1, 0.35, 0.2], 0, 0.05), allows: A(ALL) },
    { id: 'degenerate', name: 'Den degenererade eran', timeLabel: '10¹⁴ – 10⁴⁰ år', tempK: 2e-30, z: null, real: true, source: 'Adams & Laughlin 1997 (protonsönderfall hypotetiskt)',
      desc: 'Bara stjärnlik finns kvar: vita dvärgar, bruna dvärgar, neutronstjärnor och svarta hål. Ibland krockar två och tänder en sista gnista.',
      facts: ['Planeter slits loss från sina stjärnor efter cirka 10¹⁵ år.', 'Galaxerna löses upp efter cirka 10¹⁹–10²⁰ år; resterna faller in i svarta hål.', 'Protonsönderfall är hypotetiskt: experiment visar att protonen lever längre än 10³⁴ år.', 'Om protonen sönderfaller löses all vanlig materia upp före cirka 10⁴⁰ år.'],
      visual: V([0.006, 0.003, 0.006], 0.01, 0.04, 0, 0, [0.6, 0.25, 0.2], 0, 0.02), allows: A('planets blackHoles') },
    { id: 'black-hole', name: 'De svarta hålens era', timeLabel: '10⁴⁰ – 10¹⁰⁰ år', tempK: 2e-30, z: null, real: true, source: 'Hawking 1974; Adams & Laughlin 1997',
      desc: 'Svarta hål är det enda som finns kvar. Oändligt långsamt läcker de bort som Hawkingstrålning – och dör i en sista blixt.',
      facts: ['Ett svart hål med solens massa har temperaturen 6·10⁻⁸ K och avdunstar på cirka 2·10⁶⁷ år.', 'Vintergatans centrala svarta hål behöver cirka 10⁸⁷ år.', 'De allra största försvinner efter ungefär 10¹⁰⁰ år.', 'Hawkingstrålning har aldrig observerats – den är en teoretisk förutsägelse.'],
      visual: V([0, 0, 0.004], 0.005, 0, 0, 0, [0.5, 0.6, 1], 0, 0.02), allows: A('blackHoles') },
    { id: 'dark-era', name: 'Den mörka eran – värmedöden', timeLabel: '> 10¹⁰⁰ år', tempK: 2e-30, z: null, real: false, source: 'Adams & Laughlin 1997 (extrapolering)',
      desc: 'Ingenting händer längre. Enstaka fotoner, neutriner och elektroner driver genom ett mörker som bara blir större och kallare.',
      facts: ['Partiklarna är så utspridda att de nästan aldrig möts.', 'Om mörk energi är konstant når rymden aldrig riktigt 0 K – horisonten glöder vid cirka 10⁻³⁰ K.', 'Ingen användbar energi finns kvar: maximal entropi.', 'Spekulativt – okänd fysik kan ändra slutet.'],
      visual: V([0, 0, 0], 0, 0, 0, 0, [0.3, 0.3, 0.4], 0, 0), allows: A('') }
  ];
  E.forEach(function (e, i) { e.logTStart = B[i]; e.logTEnd = B[i + 1]; });

  function M(id, name, logT, desc, real, source, agoYears) {
    var m = { id: id, name: name, logT: logT, desc: desc, real: real, source: source };
    if (agoYears !== undefined) m.agoYears = agoYears;
    return m;
  }
  var MS = [
    M('first-nuclei', 'De första atomkärnorna', sec(180), 'Tre minuter efter Big Bang börjar protoner och neutroner smälta samman till helium.', true, 'Big Bang-nukleosyntes'),
    M('matter-radiation-equality', 'Materian tar över', yr(5.1e4), 'Efter cirka 51 000 år (z ≈ 3400) väger materian tyngre än ljuset, och gravitationen kan börja bygga strukturer.', true, 'Planck 2018'),
    M('first-atoms', 'De första atomerna', yr(3.8e5), 'Efter 380 000 år binds elektronerna till kärnorna. Universum blir genomskinligt och bakgrundsstrålningen släpps fri.', true, 'Planck 2018'),
    M('first-stars', 'De första stjärnorna', yr(1.8e8), 'Ungefär 100–200 miljoner år efter Big Bang tänds de första stjärnorna. Tidpunkten är osäker.', true, 'Bromm & Larson 2004'),
    M('oldest-galaxy-jwst', 'Äldsta galaxen JWST har sett', yr(2.9e8), 'Rekordgalaxerna JADES-GS-z14-0 och MoM-z14 ligger vid z ≈ 14, ungefär 280–290 miljoner år efter Big Bang. Rekordet slås ofta.', true, 'JWST: Carniani m.fl. 2024; Naidu m.fl. 2025'),
    M('milky-way-disk', 'Vintergatans skiva', yr(8e8), 'Vintergatans tjocka skiva började bildas för cirka 13 miljarder år sedan. Den tunna skivan med solen kom senare.', true, 'Xiang & Rix 2022'),
    M('cosmic-noon', 'Kosmiskt middagsljus', yr(3.5e9), 'Vid z ≈ 2 föds fler stjärnor än någonsin förr eller senare.', true, 'Madau & Dickinson 2014'),
    M('solar-system', 'Solsystemet föds', ago(4.567e9), 'För 4,57 miljarder år sedan kollapsar ett gasmoln och bildar solen och planeterna.', true, 'Blydatering av meteoriter', 4.567e9),
    M('dark-energy-dominates', 'Mörk energi tar över', yr(1e10), 'Omkring 10 miljarder år efter Big Bang blir mörk energi universums största beståndsdel. Exakt tidpunkt beror på modellen.', true, 'Planck 2018 (ΛCDM)'),
    M('life-on-earth', 'Liv på jorden', ago(3.5e9), 'De äldsta säkra spåren av liv är minst 3,5 miljarder år gamla. Livet kan vara äldre än så.', true, 'Fossila stromatoliter, Pilbara', 3.5e9),
    M('cambrian-explosion', 'Kambriska explosionen', ago(5.39e8), 'För cirka 539 miljoner år sedan dyker nästan alla stora djurgrupper upp på geologiskt kort tid.', true, 'International Commission on Stratigraphy', 5.39e8),
    M('dinosaur-extinction', 'Dinosaurierna dör ut', ago(6.6e7), 'För 66 miljoner år sedan slår en asteroid ned vid Chicxulub i Mexiko.', true, 'Alvarez m.fl. 1980', 6.6e7),
    M('homo-sapiens', 'Homo sapiens', ago(3e5), 'De äldsta kända fossilen av vår art är cirka 300 000 år gamla.', true, 'Jebel Irhoud, Hublin m.fl. 2017', 3e5),
    M('first-radio', 'Första radiosändningarna', ago(125), 'Marconi sänder radio 1895 och över Atlanten 1901. Jordens radiobubbla är nu cirka 125 ljusår i radie.', true, 'Marconi 1895–1901', 125),
    M('wow-signal', 'Wow!-signalen', ago(49), 'Den 15 augusti 1977 fångar teleskopet Big Ear en 72 sekunder lång, smal signal nära 1420 MHz. Den har aldrig hörts igen.', true, 'Ehman 1977, Ohio State', 49),
    M('today', 'I dag', 10.1395, '13,787 miljarder år efter Big Bang. Du sitter vid mottagaren.', true, 'Planck 2018', 0),
    M('earth-oceans-boil', 'Jordens hav kokar bort', Math.log10(NOW + 1.1e9), 'Om ungefär en miljard år är solen cirka 10 % ljusare och jorden blir för het för flytande vatten.', true, 'Kasting 1988', -1.1e9),
    M('andromeda-collision', 'Krocken med Andromeda', Math.log10(NOW + 4.5e9), 'Om cirka 4,5 miljarder år väntas Vintergatan och Andromeda mötas. Nyare mätningar gör tidpunkten – och själva krocken – osäker.', true, 'van der Marel m.fl. 2012; Sawala m.fl. 2025', -4.5e9),
    M('sun-red-giant', 'Solen blir en röd jätte', Math.log10(NOW + 5e9), 'Om cirka 5 miljarder år tar vätet i solens kärna slut och solen börjar svälla.', true, 'Schröder & Smith 2008', -5e9),
    M('sun-dies', 'Solens död', Math.log10(NOW + 7.6e9), 'Om cirka 7,6 miljarder år kastar solen av sig sina yttre lager och blir en vit dvärg.', true, 'Schröder & Smith 2008', -7.6e9),
    M('lonely-galaxy', 'Ensamma i mörkret', yr(1.5e11), 'Alla galaxer utanför vår egen grupp har glidit bortom horisonten. Framtida astronomer kan inte se att universum expanderar.', true, 'Krauss & Scherrer 2007'),
    M('last-star-dies', 'Den sista stjärnan slocknar', 14, 'Efter cirka 10¹⁴ år har den sista röda dvärgen brunnit ut.', true, 'Adams & Laughlin 1997'),
    M('proton-decay', 'Protonerna sönderfaller (hypotetiskt)', 37, 'Om protonen är instabil löses all materia upp. Ingen har sett det: livslängden är uppmätt till över 10³⁴ år.', false, 'Super-Kamiokande (undre gräns); Adams & Laughlin 1997'),
    M('stellar-black-hole-evaporates', 'Ett svart hål med solens massa avdunstar', 67.3, 'Efter cirka 2·10⁶⁷ år har Hawkingstrålningen tömt ett svart hål på en solmassa.', true, 'Hawking 1974; Page 1976'),
    M('supermassive-black-hole-evaporates', 'De största svarta hålen avdunstar', 100, 'Ett svart hål på hundra miljarder solmassor försvinner efter cirka 10¹⁰⁰ år. Sedan finns inget kvar.', true, 'Hawking 1974; Adams & Laughlin 1997')
  ];

  var SUP = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
  function pow10(x, unit, sup) {          // "10^67 år", "5·10^-44 s"
    var e = Math.floor(Math.log10(x)), m = Math.round(x / Math.pow(10, e));
    if (m === 10) { m = 1; e += 1; }
    var es = String(e);
    if (sup) es = es.split('').map(function (c) { return SUP[c]; }).join('');
    return (m > 1 ? m + '·' : '') + '10' + (sup ? '' : '^') + es + ' ' + unit;
  }
  function num(x, sig) {                  // svensk talformatering: decimalkomma, mellanrum som tusentalsavgränsare
    var n = Number(x.toPrecision(sig)), p = String(n).split('.');
    p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return p.join(',');
  }
  function unit(x, sig, one, many) { var s = num(x, sig); return s + ' ' + (s === '1' ? one : many); }
  function logTToLabel(logT, sup) {
    var y = Math.pow(10, logT);
    if (y >= 1e15) return pow10(y, 'år', sup);
    if (y >= 1e12) return unit(y / 1e12, 3, 'biljon år', 'biljoner år');
    if (y >= 1e9) return unit(y / 1e9, 3, 'miljard år', 'miljarder år');
    if (y >= 1e6) return unit(y / 1e6, 3, 'miljon år', 'miljoner år');
    if (y >= 1) return num(y, y >= 1000 ? 3 : 2) + ' år';
    var s = y * SEC_PER_YEAR;
    if (s >= 86400) return unit(s / 86400, 2, 'dag', 'dagar');
    if (s >= 3600) return unit(s / 3600, 2, 'timme', 'timmar');
    if (s >= 60) return unit(s / 60, 2, 'minut', 'minuter');
    if (s >= 1) return unit(s, 2, 'sekund', 'sekunder');
    if (s >= 1e-3) return num(s * 1e3, 2) + ' ms';
    return pow10(s, 's', sup);
  }

  window.HR_DATA.timeline = {
    nowLogT: 10.1395, minLogT: -51, maxLogT: 106, nowYears: NOW, secPerYear: SEC_PER_YEAR,
    epochs: E,
    milestones: MS,
    cmb: {
      tempNowK: 2.725, peakFreqNowHz: 160.23e9, tempAtRelease: 3000, zRelease: 1090,
      note: 'Bakgrundsstrålningen är en nästan perfekt svartkropp. T(z) = 2,725·(1+z) K och toppfrekvensen är 58,79 GHz per kelvin (Wiens lag). Vid frisläppandet: cirka 3000 K, topp i nära infrarött (≈1,7·10¹⁴ Hz).'
    },
    fn: {
      tempAtZ: function (z) { return 2.725 * (1 + z); },
      cmbPeakHz: function (tempK) { return 5.879e10 * tempK; },
      logTToLabel: logTToLabel,
      epochAt: function (logT) {
        for (var i = 0; i < E.length; i++) if (logT < E[i].logTEnd) return E[i];
        return E[E.length - 1];
      }
    }
  };
})();
