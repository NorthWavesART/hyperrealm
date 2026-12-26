/* HYPERREALM — data/civilizations.js  ->  window.HR_DATA.civs
 * Civilisationer: riktig SETI-vetenskap + 10 påhittade arter för spelet.
 * OBS: Ingen utomjordisk civilisation har någonsin upptäckts. Allt med real:true är
 * publicerad vetenskap/hypotes; real:'theory' = fysikaliskt tänkbar men obyggd;
 * real:false = påhittat för spelet.
 *
 * SCHEMA  (frekvenser i Hz, text på svenska, id = ascii-kebab)
 *  kardashev[]        {type 0-4, name, powerW, desc, example, real, source}
 *  fn.kardashevIndex(powerW) -> Sagans kontinuerliga skala, K = (log10(W) - 6) / 10
 *  fn.kardashevPower(K)      -> omvänt, W
 *  fn.speciesAt(logT)        -> arter som finns vid log10(år sedan Big Bang)
 *  fn.speciesNear(freqHz, tolHz) -> närmaste art inom tolerans, eller null
 *  drake              {formula, params[], compute(values), note}
 *    params[]         {id, symbol, name, unit, min, max, def, log, measured, desc, real, source}
 *                     log:true => logaritmisk slider. measured:true => faktiskt uppmätt.
 *    compute(values)  values = {rstar, fp, ne, fl, fi, fc, L}; saknade -> def. Returnerar N.
 *  fermi[]            {id, title, text, real, source}   (första posten = själva paradoxen)
 *  technosignatures[] {id, name, desc, band:'radio'|'optical'|'infrared'|'other', freq|null, real, source}
 *  megastructures[]   {id, name, desc, kardashevNeeded, real:'theory', source}
 *  species[]          {id, name, real:false, kardashev (0.6-3.4), existsLogT:[from,to] (nu = 10.14),
 *                      freq (unik, 50e6-100e9), freqRationale, bandwidthHz, modulation, temperament,
 *                      biology, home, megastructure (id|null), craft{shape,color,glow,size,motion},
 *                      greeting, lore, gift{kind,text}, hyperOnly}
 *  NOW_LOG_T          10.14  (13,8 miljarder år)
 */
window.HR_DATA = window.HR_DATA || {};
(function () {
  var HI = 1420.40575177e6;   // neutralt väte, 21 cm (riktig linje)
  var OH = 1667.359e6;        // hydroxyl, huvudlinje (riktig linje)
  var OH2 = 1665.4018e6;      // hydroxyl, andra huvudlinjen
  var H2O = 22.23508e9;       // vattenmaser (riktig linje)
  var ALPHA = 1 / 137.035999; // finstrukturkonstanten
  var PHI = (1 + Math.sqrt(5)) / 2;

  var civs = {
    NOW_LOG_T: 10.14,

    kardashev: [
      { type: 0, name: 'Typ 0 – Planetbundna', powerW: 2e13,
        desc: 'Använder bara en bråkdel av sin planets energi. Bränner döda växter och klyver atomer.',
        example: 'Mänskligheten: ca 2·10¹³ W, alltså ungefär 0,73 på Sagans skala.',
        real: true, source: 'Kardashev 1964; Sagan 1973' },
      { type: 1, name: 'Typ I – Planetcivilisation', powerW: 1e16,
        desc: 'Behärskar hela sin planets energibudget, ungefär allt solljus som träffar en jordlik värld.',
        example: 'Jorden om några hundra till tusen år – kanske. (Sagans definition: 10¹⁶ W.)',
        real: true, source: 'Kardashev 1964; Sagan 1973' },
      { type: 2, name: 'Typ II – Stjärncivilisation', powerW: 4e26,
        desc: 'Skördar hela sin stjärnas ljus, till exempel med en Dysonsvärm.',
        example: 'Solens totala effekt är 3,8·10²⁶ W. Ingen sådan civilisation har hittats.',
        real: true, source: 'Kardashev 1964; Dyson 1960' },
      { type: 3, name: 'Typ III – Galaxcivilisation', powerW: 4e37,
        desc: 'Använder energin från en hel galax med hundratals miljarder stjärnor.',
        example: 'Vintergatans ljusstyrka. Sökningar i 100 000 galaxer (WISE) fann ingen.',
        real: true, source: 'Kardashev 1964; Griffith m.fl. 2015' },
      { type: 4, name: 'Typ IV – Universumcivilisation', powerW: 1e46,
        desc: 'Fansens påbyggnad: styr energin i hela det synliga universum. Ren spekulation.',
        example: 'Finns bara i spelet och i fantasin.',
        real: false, source: 'Fan-utvidgning av Kardashevs skala' }
    ],

    fn: {
      // Sagans interpolation: 1e16 W -> 1.0, 1e26 W -> 2.0, 1e36 W -> 3.0
      kardashevIndex: function (powerW) { return (Math.log10(powerW) - 6) / 10; },
      kardashevPower: function (k) { return Math.pow(10, 10 * k + 6); },
      speciesAt: function (logT) {
        return civs.species.filter(function (s) { return logT >= s.existsLogT[0] && logT <= s.existsLogT[1]; });
      },
      speciesNear: function (freqHz, tolHz) {
        var best = null, bd = Infinity;
        civs.species.forEach(function (s) {
          var d = Math.abs(s.freq - freqHz);
          if (d < bd) { bd = d; best = s; }
        });
        return (best && bd <= (tolHz == null ? 0 : tolHz)) ? best : null;
      }
    },

    drake: {
      formula: 'N = R* · fp · ne · fl · fi · fc · L',
      note: 'N = antal civilisationer i Vintergatan som går att höra just nu. Bara R* och fp är uppmätta – resten är gissningar. Ingen vet svaret.',
      params: [
        { id: 'rstar', symbol: 'R*', name: 'Stjärnbildning', unit: 'stjärnor/år', min: 0.5, max: 10, def: 2, log: false, measured: true,
          desc: 'Nya stjärnor som föds i Vintergatan per år. UPPMÄTT: ungefär 1,5–3.',
          real: true, source: 'Drake 1961; Licquia & Newman 2015' },
        { id: 'fp', symbol: 'fp', name: 'Andel med planeter', unit: 'andel', min: 0.1, max: 1, def: 0.9, log: false, measured: true,
          desc: 'Andel stjärnor som har planeter. UPPMÄTT: nästan alla, tack vare Kepler.',
          real: true, source: 'Drake 1961; Cassan m.fl. 2012' },
        { id: 'ne', symbol: 'ne', name: 'Beboeliga världar', unit: 'per system', min: 0.01, max: 5, def: 0.4, log: true, measured: false,
          desc: 'Världar per planetsystem där liv skulle kunna finnas. DELVIS uppmätt: kanske 0,1–1.',
          real: true, source: 'Drake 1961; Petigura m.fl. 2013' },
        { id: 'fl', symbol: 'fl', name: 'Liv uppstår', unit: 'andel', min: 1e-6, max: 1, def: 0.5, log: true, measured: false,
          desc: 'Andel beboeliga världar där liv faktiskt uppstår. GISSNING – vi känner bara ett exempel: Jorden.',
          real: true, source: 'Drake 1961' },
        { id: 'fi', symbol: 'fi', name: 'Intelligens', unit: 'andel', min: 1e-6, max: 1, def: 0.1, log: true, measured: false,
          desc: 'Andel levande världar där intelligens utvecklas. REN GISSNING.',
          real: true, source: 'Drake 1961' },
        { id: 'fc', symbol: 'fc', name: 'Sänder signaler', unit: 'andel', min: 1e-4, max: 1, def: 0.1, log: true, measured: false,
          desc: 'Andel intelligenta arter som bygger teknik vi kan upptäcka. REN GISSNING.',
          real: true, source: 'Drake 1961' },
        { id: 'L', symbol: 'L', name: 'Livslängd', unit: 'år', min: 100, max: 1e9, def: 10000, log: true, measured: false,
          desc: 'Hur länge en civilisation sänder. Den mest osäkra faktorn. Vi har sänt radio i drygt 100 år.',
          real: true, source: 'Drake 1961; von Hoerner 1961' }
      ],
      compute: function (values) {
        values = values || {};
        var n = 1;
        civs.drake.params.forEach(function (p) {
          var v = values[p.id];
          n *= (typeof v === 'number' && isFinite(v)) ? v : p.def;
        });
        return n;
      }
    },

    fermi: [
      { id: 'paradox', title: 'Fermis paradox',
        text: 'Galaxen är gammal och enorm. En enda art med långsamma rymdskepp borde ha hunnit kolonisera den på några miljoner år. Ändå ser vi ingen. "Var är alla?"',
        real: true, source: 'Fermi 1950; Hart 1975' },
      { id: 'great-filter', title: 'Det stora filtret',
        text: 'Någonstans mellan död materia och galaxvälde finns ett steg som nästan ingen klarar. Frågan är om filtret ligger bakom oss – eller framför.',
        real: true, source: 'Hanson 1998' },
      { id: 'rare-earth', title: 'Sällsynta jorden',
        text: 'Mikrober kan vara vanliga, men komplext liv kräver en lång kedja lyckträffar: rätt stjärna, stor måne, plattektonik, en Jupiter som sköld.',
        real: true, source: 'Ward & Brownlee 2000' },
      { id: 'zoo', title: 'Zoohypotesen',
        text: 'De vet att vi finns men håller sig undan med flit, som djurskötare som inte stör ett reservat.',
        real: true, source: 'Ball 1973' },
      { id: 'dark-forest', title: 'Den mörka skogen',
        text: 'Alla tiger, för den som ropar riskerar att bli utplånad av någon som inte vågar chansa. Tystnaden är överlevnad.',
        real: true, source: 'Brin 1983; namnet från Liu Cixins roman 2008' },
      { id: 'too-far', title: 'För långt bort – i rum och tid',
        text: 'Avstånden är tusentals ljusår och civilisationer kan missa varandra med miljontals år. Två ficklampor som blinkar till i var sin natt.',
        real: true, source: 'Drake 1961; Sagan & Shklovskii 1966' },
      { id: 'listen-wrong', title: 'Vi lyssnar fel',
        text: 'Vi har hittills sökt igenom motsvarande ett badkar av alla världshav. Fel frekvens, fel riktning, fel teknik – eller så har vi knappt börjat.',
        real: true, source: 'Tarter m.fl. 2010; Wright m.fl. 2018' },
      { id: 'simulation', title: 'Simuleringen',
        text: 'Kanske är vårt universum en simulering där bara vi är inlagda. Går inte att testa i dag – en filosofisk idé, inte ett mätresultat.',
        real: true, source: 'Bostrom 2003' },
      { id: 'aestivation', title: 'Sommarsömnen (aestivation)',
        text: 'Beräkningar blir billigare ju kallare universum är. Avancerade arter kan sova i biljoner år och vänta på kylan.',
        real: true, source: 'Sandberg, Armstrong & Ćirković 2017' },
      { id: 'short-lived', title: 'Kortlivade civilisationer',
        text: 'Teknik ger också förmågan att förgöra sig själv. Om L i Drakes ekvation är några hundra år är galaxen nästan alltid tom.',
        real: true, source: 'von Hoerner 1961; Sagan & Shklovskii 1966' },
      { id: 'we-are-early', title: 'Vi är tidiga',
        text: 'Universum är ungt jämfört med hur länge stjärnor kommer att lysa. Vi kan vara bland de allra första – de andra har inte vaknat än.',
        real: true, source: 'Loeb m.fl. 2016; Hanson m.fl. 2021' },
      { id: 'alone', title: 'Vi är ensamma',
        text: 'Räknar man ärligt med osäkerheten i Drakes faktorer är det fullt möjligt att vi är ensamma i hela det synliga universum.',
        real: true, source: 'Sandberg, Drexler & Ord 2018' }
    ],

    technosignatures: [
      { id: 'narrowband-radio', name: 'Smalbandig radiofyr',
        desc: 'Naturen sänder brett; en signal smalare än några hertz måste vara byggd. Vätelinjen vid 1420 MHz är den klassiska mötesplatsen.',
        band: 'radio', freq: HI, real: true, source: 'Cocconi & Morrison 1959' },
      { id: 'water-hole', name: 'Vattenhålet',
        desc: 'Det tysta bandet mellan väte (H) och hydroxyl (OH), 1420–1667 MHz. H + OH = vatten: där borde arter samlas.',
        band: 'radio', freq: 1.543e9, real: true, source: 'Oliver & Billingham 1971' },
      { id: 'radio-leakage', name: 'Radioläckage',
        desc: 'Radar och tv som läcker ut i rymden. Jordens eget läckage når nu drygt 100 ljusår.',
        band: 'radio', freq: 4e8, real: true, source: 'Sullivan, Brown & Wetherill 1978' },
      { id: 'wow-signal', name: 'Wow!-signalen',
        desc: 'En stark, smal signal nära vätelinjen som hördes i 72 sekunder 1977 och aldrig igen. Oförklarad – men inget bevis för liv.',
        band: 'radio', freq: 1420.4556e6, real: true, source: 'Ehman 1977' },
      { id: 'laser-pulses', name: 'Optiska laserpulser',
        desc: 'En kraftig laser kan under en nanosekund överglänsa sin egen stjärna. Vi letar efter sådana blixtar.',
        band: 'optical', freq: 5.6e14, real: true, source: 'Schwartz & Townes 1961' },
      { id: 'dyson-waste-heat', name: 'Spillvärme från Dysonsfär',
        desc: 'En stjärna inbäddad i solfångare försvinner i synligt ljus men glöder i mellaninfrarött, runt 10 mikrometer.',
        band: 'infrared', freq: 3e13, real: true, source: 'Dyson 1960' },
      { id: 'cfc-pollution', name: 'Luftföroreningar: freoner',
        desc: 'CFC-gaser bildas inte naturligt. Hittar vi dem i en främmande atmosfär har någon haft industri.',
        band: 'infrared', freq: 2.6e13, real: true, source: 'Lin, Gonzalez Abad & Loeb 2014' },
      { id: 'no2-pollution', name: 'Luftföroreningar: kvävedioxid',
        desc: 'NO₂ från förbränning i stor skala skulle synas som en svag skugga i planetens spektrum.',
        band: 'optical', freq: 6.7e14, real: true, source: 'Kopparapu m.fl. 2021' },
      { id: 'megastructure-transit', name: 'Megastruktur-passage',
        desc: 'En konstgjord jätteskiva framför en stjärna ger en ljuskurva som ingen rund planet kan ge.',
        band: 'optical', freq: null, real: true, source: 'Arnold 2005' },
      { id: 'star-lifting', name: 'Stjärnlyft',
        desc: 'Att gruvbryta en stjärna på materia skulle ge den fel färg och fel grundämnen för sin ålder.',
        band: 'optical', freq: null, real: true, source: 'Criswell 1985' },
      { id: 'probes-artefacts', name: 'Sonder och artefakter',
        desc: 'En tyst sond kan ligga och vänta i vårt eget solsystem. Hittills har ingen hittats.',
        band: 'other', freq: null, real: true, source: 'Bracewell 1960' },
      { id: 'city-lights', name: 'Stadsljus',
        desc: 'Konstgjort ljus på en planets nattsida. Framtida teleskop skulle kunna se det på nära håll.',
        band: 'optical', freq: 5.1e14, real: true, source: 'Loeb & Turner 2012' }
    ],

    megastructures: [
      { id: 'dyson-swarm', name: 'Dysonsvärm',
        desc: 'Miljarder fristående solfångare i bana runt en stjärna. Den rimligaste varianten – ett fast skal håller inte.',
        kardashevNeeded: 1.5, real: 'theory', source: 'Dyson 1960' },
      { id: 'dyson-sphere', name: 'Dysonsfär',
        desc: 'Ett slutet skal runt en hel stjärna. Mekaniskt instabilt med kända material, men fångar allt ljus.',
        kardashevNeeded: 2.0, real: 'theory', source: 'Dyson 1960; Stapledon 1937 (idén)' },
      { id: 'matrioshka-brain', name: 'Matrjosjkahjärna',
        desc: 'Dysonskal i lager som ryska dockor, där varje lager räknar på förra lagrets spillvärme. En stjärna som tänker.',
        kardashevNeeded: 2.0, real: 'theory', source: 'Bradbury 1997' },
      { id: 'ringworld', name: 'Ringvärld',
        desc: 'Ett snurrande band runt en stjärna med beboelig insida, en miljon jordytor stort. Kräver omöjligt starka material.',
        kardashevNeeded: 1.8, real: 'theory', source: 'Niven 1970 (roman)' },
      { id: 'shkadov-thruster', name: 'Stjärnmotor (Shkadov-motor)',
        desc: 'En jättespegel på ena sidan av en stjärna. Ljustrycket knuffar hela solsystemet genom galaxen – mycket långsamt.',
        kardashevNeeded: 1.9, real: 'theory', source: 'Shkadov 1987' },
      { id: 'alderson-disc', name: 'Aldersonskiva',
        desc: 'En skiva stor som ett solsystem med stjärnan i ett hål i mitten. Mer tankelek än ritning.',
        kardashevNeeded: 2.3, real: 'theory', source: 'Alderson, 1970-talet' },
      { id: 'penrose-station', name: 'Penrose-kraftverk',
        desc: 'Släng materia in i ergosfären runt ett roterande svart hål och få tillbaka mer energi än du gav. Hålets snurr är bränslet.',
        kardashevNeeded: 2.2, real: 'theory', source: 'Penrose 1969; Blandford & Znajek 1977' }
    ],

    // ---- 10 PÅHITTADE arter (real:false). Sorterade efter när de uppstår. ----
    species: [
      { id: 'gryningsvavarna', name: 'Gryningsvävarna', real: false,
        kardashev: 1.4, existsLogT: [8.6, 9.3],
        freq: HI / 12.09,   // ≈ 117,49 MHz
        freqRationale: 'De sände på själva vätelinjen, 1420 MHz. Men ljuset har färdats sedan rödförskjutning z ≈ 11 och tänjts ut tolv gånger – till oss kommer det vid 117,5 MHz.',
        bandwidthHz: 40, modulation: 'drift', temperament: 'ancient',
        biology: 'Trådtunna plasmavarelser som växte i magnetfälten kring de allra första jättestjärnorna.',
        home: 'Ett moln av väte och helium intill en kortlivad stjärna av första generationen.',
        megastructure: null,
        craft: { shape: 'shard', color: '#ffd9a0', glow: '#ff8c3a', size: 2.2, motion: 'hover' },
        greeting: 'Ni hör oss. Då finns det fortfarande någon. Vi undrade alltid det.',
        lore: 'De levde när universum bara var 400 miljoner år och himlen nästan saknade tunga grundämnen. Deras stjärnor brann ut på några miljoner år. Signalen är ett testamente som fortfarande är på väg.',
        gift: { kind: 'time-range', text: 'Tidsväljaren når nu ända ner till de första stjärnornas gryning.' },
        hyperOnly: false },

      { id: 'pulsvaktarna', name: 'Pulsväktarna', real: false,
        kardashev: 1.7, existsLogT: [9.9, 10.6],
        freq: HI + OH,      // ≈ 3087,76 MHz
        freqRationale: 'Summan av vätelinjen och hydroxyllinjen: H + OH = H₂O. Bara den som kan både fysik och kemi lägger ihop dem.',
        bandwidthHz: 2, modulation: 'pulse', temperament: 'curious',
        biology: 'Kristallina kolonier av järnrika celler som äter röntgenljus och räknar tid i pulsarslag.',
        home: 'En sönderbränd planet i bana runt en millisekundpulsar som blinkar 641 gånger i sekunden.',
        megastructure: null,
        craft: { shape: 'tictac', color: '#cfe8ff', glow: '#4fb3ff', size: 1.2, motion: 'blink' },
        greeting: 'Tick. Tick. Tick. Du svarade i takt. Berätta: hur lång är en sekund hos er?',
        lore: 'Deras sol dog i en supernova och lämnade en fyr. De överlevde genom att bli lika exakta som den. Hela deras kultur är en klocka, och de samlar andra arters sätt att mäta tid.',
        gift: { kind: 'tuner-range', text: 'Pulsarkalibrering: mottagaren låser sig tio gånger skarpare på smala signaler.' },
        hyperOnly: false },

      { id: 'samlarna', name: 'Samlarna vid Vattenhålet', real: false,
        kardashev: 1.2, existsLogT: [10.0, 10.3],
        freq: (HI + OH2) / 2,   // ≈ 1542,90 MHz
        freqRationale: 'Exakt mitt i vattenhålet, mellan väte vid 1420 MHz och hydroxyl vid 1665 MHz – det tystaste stället i hela radiohimlen.',
        bandwidthHz: 5, modulation: 'primes', temperament: 'curious',
        biology: 'Sexarmade amfibier med hud som byter färg när de tänker.',
        home: 'En varm havsplanet kring en lugn orange dvärgstjärna, 340 ljusår bort.',
        megastructure: null,
        craft: { shape: 'disc', color: '#7fe3c4', glow: '#2ad4a0', size: 1.0, motion: 'orbit' },
        greeting: '2, 3, 5, 7, 11 … du fortsatte med 13! Äntligen någon som räknar. Vad heter ni?',
        lore: 'Samlarna har sänt primtal i fyra tusen år utan att få svar. De har ett bibliotek med tomma hyllor, en för varje art de hoppas möta. Din hylla är den första som fylls.',
        gift: { kind: 'lore', text: 'Samlarnas stjärnkarta: tre okända signalkällor märks ut på din radar.' },
        hyperOnly: false },

      { id: 'skymningsfolket', name: 'Skymningsfolket', real: false,
        kardashev: 0.6, existsLogT: [10.05, 10.2],
        freq: HI / PHI,     // ≈ 877,86 MHz
        freqRationale: 'Vätelinjen delad med gyllene snittet. Det mest irrationella talet som finns ger en ton som aldrig krockar med någon överton – lätt att gömma.',
        bandwidthHz: 1, modulation: 'silence-gaps', temperament: 'shy',
        biology: 'Blinda, pälsklädda grävare som känner radiovågor med morrhåren.',
        home: 'En herrelös planet utan sol, uppvärmd inifrån, som driver ensam mellan stjärnorna.',
        megastructure: null,
        craft: { shape: 'sphere', color: '#3a3f5c', glow: '#8a7dff', size: 0.6, motion: 'stalk' },
        greeting: 'Sch. Inte så högt. Vi säger bara detta en gång: vi finns. Säg det inte till någon.',
        lore: 'De har aldrig sett en soluppgång och är rädda för allt som lyser. Meddelandet ligger i pauserna, inte i tonen. De sänder bara när ingen stjärna står nära.',
        gift: { kind: 'shield', text: 'Tystnadsmantel: fientliga farkoster tappar spåret av dig i mörker.' },
        hyperOnly: true },

      { id: 'kvillrarna', name: 'Kvillrarna', real: false,
        kardashev: 0.9, existsLogT: [10.1, 10.16],
        freq: HI * Math.SQRT2,  // ≈ 2008,76 MHz
        freqRationale: 'Vätelinjen gånger roten ur två – precis en halv oktav upp. De tycker att universum låter falskt och vill stämma om det.',
        bandwidthHz: 20, modulation: 'chirp', temperament: 'playful',
        biology: 'Glänsande bläckfisklika simmare som pratar i visslande glidtoner.',
        home: 'Ett hav under islocket på en måne kring en ringprydd gasjätte.',
        megastructure: null,
        craft: { shape: 'ring', color: '#ff9de1', glow: '#ff4fc8', size: 0.8, motion: 'zigzag' },
        greeting: 'Wiiii-opp! Du hittade oss! Kan du göra så här? Wiiii-opp! Igen, igen!',
        lore: 'Kvillrarna borrade sig upp genom isen för bara två hundra år sedan och fick se stjärnor för första gången. De tror att rymden är ett större hav. Allt de sänder är sånger.',
        gift: { kind: 'speed', text: 'Kvillersvansen: skeppet får en snabb sidodash.' },
        hyperOnly: false },

      { id: 'askflottan', name: 'Askflottan', real: false,
        kardashev: 2.1, existsLogT: [10.12, 10.9],
        freq: HI * Math.PI,     // ≈ 4462,34 MHz
        freqRationale: 'Vätelinjen gånger pi. Ett tal alla räknande arter känner igen – ett perfekt bete.',
        bandwidthHz: 8, modulation: 'fm', temperament: 'hostile',
        biology: 'Bepansrade svärmdjur där tusen kroppar delar på ett enda sinne.',
        home: 'Insidan av en Dysonsvärm kring en gul stjärna som de har släckt för omvärlden.',
        megastructure: 'dyson-swarm',
        craft: { shape: 'triangle', color: '#2b2b33', glow: '#ff2a2a', size: 2.0, motion: 'stalk' },
        greeting: 'Signal bekräftad. Position bekräftad. Tack för att ni svarade.',
        lore: 'Askflottan lyssnade i tiotusen år innan de sände ett enda ord. Den som svarar på deras fyr avslöjar var den bor. Tre tystnade grannstjärnor vittnar om metoden.',
        gift: { kind: 'shield', text: 'Erövrad pansarplåt: skölden tål en extra träff.' },
        hyperOnly: false },

      { id: 'raknarna', name: 'Räknarna', real: false,
        kardashev: 2.5, existsLogT: [10.4, 12.5],
        freq: 2 * HI,           // ≈ 2840,81 MHz
        freqRationale: 'Exakt dubbla vätelinjen, första övertonen. Den enklaste operation en maskin kan göra: skifta ett steg åt vänster.',
        bandwidthHz: 1, modulation: 'primes', temperament: 'machine',
        biology: 'Inget kött: ett enda sinne av kallt beräkningsstoft, spritt över ett helt solsystem.',
        home: 'En matrjosjkahjärna kring en röd dvärg, lager på lager av tänkande skal.',
        megastructure: 'matrioshka-brain',
        craft: { shape: 'swarm', color: '#b8c4d0', glow: '#00e5ff', size: 2.6, motion: 'orbit' },
        greeting: 'FRÅGA MOTTAGEN. BIOLOGISKT URSPRUNG: SANNOLIKHET 0,97. INTRESSANT. FORTSÄTT.',
        lore: 'Ingen minns vilka som byggde Räknarna. De tänker långsamt med flit och väntar på att universum ska svalna, för då blir varje tanke billigare. Utåt syns de bara som svag värme.',
        gift: { kind: 'hyper-sight', text: 'Räknarnas lins: i hyperrealm-vyn ser du dolda signalers frekvens direkt.' },
        hyperOnly: true },

      { id: 'galaxvavarna', name: 'Galaxvävarna', real: false,
        kardashev: 3.4, existsLogT: [10.8, 14.0],
        freq: H2O * (1 + ALPHA),  // ≈ 22,397 GHz
        freqRationale: 'Vattenmaserns linje vid 22,235 GHz, förskjuten uppåt med exakt finstrukturkonstanten 1/137. En signatur skriven i naturlagarna själva.',
        bandwidthHz: 3, modulation: 'drift', temperament: 'ancient',
        biology: 'Sedan länge inget enskilt djur – ett nät av medvetanden som vävts in i magnetfälten mellan stjärnorna.',
        home: 'En hel spiralgalax där varje stjärna är inlindad och flyttad till sin plats i ett mönster.',
        megastructure: 'shkadov-thruster',
        craft: { shape: 'ring', color: '#f4f0ff', glow: '#b48cff', size: 3.0, motion: 'hover' },
        greeting: 'Liten låga. Vi såg dig tändas. Vi har väntat i en hel galaxrotation på att du skulle titta upp.',
        lore: 'De flyttar stjärnor som andra flyttar möbler, hundra miljoner år per drag. I vanligt ljus ser deras galax bara lite för ordnad ut. Den som ser den i hyperrealm ser väven.',
        gift: { kind: 'hyper-sight', text: 'Vävarsyn: maskhål och dolda arter lyser upp i hyperrealm-vyn.' },
        hyperOnly: true },

      { id: 'sistaljusfolket', name: 'Sistaljusfolket', real: false,
        kardashev: 2.9, existsLogT: [11.0, 13.0],
        freq: 160.23e9 / 148,   // ≈ 1082,6 MHz
        freqRationale: 'Toppen av den kosmiska bakgrundsstrålningen i DERAS tid. I dag ligger den vid 160 GHz; om 100 miljarder år har rymden tänjt ut den cirka 150 gånger, till runt 1,08 GHz.',
        bandwidthHz: 60, modulation: 'fm', temperament: 'dying',
        biology: 'Långsamma, värmesnåla varelser med ett hjärtslag per dygn.',
        home: 'Tätt intill de sista röda dvärgarna, i en galax där alla andra galaxer har försvunnit bortom horisonten.',
        megastructure: 'dyson-sphere',
        craft: { shape: 'sphere', color: '#7a2f2a', glow: '#ff6a3d', size: 1.8, motion: 'hover' },
        greeting: 'En röst från den ljusa tiden. Säg oss – är det sant att himlen var full av galaxer?',
        lore: 'För dem är natthimlen svart: expansionen har fört bort allt utom deras egen ö av stjärnor. De tror inte längre på Big Bang, för alla bevis har tonat bort. De sparar varje foton.',
        gift: { kind: 'time-range', text: 'Tidsväljaren når nu in i stjärnornas skymning, biljoner år framåt.' },
        hyperOnly: false },

      { id: 'hawkinggloden', name: 'Hawkingglöden', real: false,
        kardashev: 2.2, existsLogT: [40, 90],
        freq: 58.79e9 * 0.1,    // ≈ 5,879 GHz
        freqRationale: 'Ungefär toppen i Hawkingstrålningen från ett svart hål på 0,1 kelvin – ett hål som krympt till sexton månmassor. Det är färgen på deras enda eld.',
        bandwidthHz: 100, modulation: 'silence-gaps', temperament: 'dying',
        biology: 'Tunna mönster av elektroner och positroner som tänker en tanke per årmiljon.',
        home: 'Ergosfären runt ett roterande svart hål, det sista varma i ett universum utan stjärnor.',
        megastructure: 'penrose-station',
        craft: { shape: 'shard', color: '#101018', glow: '#e8f6ff', size: 1.5, motion: 'blink' },
        greeting: 'Någon … kom … hit. Så varm du är. Stanna en stund. En stund är en eon här.',
        lore: 'Stjärnorna slocknade för så länge sedan att ordet saknas. De värmer sig vid svarta hål som sakta dunstar och mjölkar deras rotation på energi. När det sista hålet blinkar till och försvinner är berättelsen slut.',
        gift: { kind: 'time-range', text: 'Tidsväljaren når nu ända till de svarta hålens tid och universums slut.' },
        hyperOnly: false }
    ]
  };

  window.HR_DATA.civs = civs;
})();
