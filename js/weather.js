/* Hyperrealm — weather.js  (modul-id 'weather')
   VÄDER OCH DYGN: levande väder på ytor man går på, byggt på verklig planetvetenskap, och rymdväder i flygläge.

   VAR      'surface:<kropp>' (landing.js): earth (regn, åska, norrsken om natten, snabbat dygn) · mars (dammvirvlar,
            dammstorm, blå solnedgång, snabbat marsdygn) · titan (metanduggregn, orange dis) · moon (inget väder:
            mikrometeoritgnistor) · europa (isglitter, jupitersken) · enceladus (snö från gejsrarna) · jupiter/saturnus
            (verkliga vindar och ammoniakis kring den påhittade plattformen) · exoplaneter (påhittat väder per yttyp,
            real:false; flares på planeter kring röda dvärgar). 'port-asfalt' (city.js): väder bara UTANFÖR kupolen
            (dammvägg vid horisonten, avlägsna virvlar, himlens färg). 'world:<id>' (alienworlds.js): påhittat väder.
            Flygläge: solstormar (koronamassutkast) nära solsystemet, sänder 'weather:solarstorm' {on, strength}.
   HUR      Väderlägen byts med några minuters mellanrum och tonas mjukt. Billiga partiklar: ett Points/LineSegments
            per effekt, all rörelse i vertexshadern (inga allokeringar per bildruta). Dimma, himlens uniforms
            (fx.skyDome), hemisfärljus och ytans solljus moduleras och återställs vid utgång. Vindbyar knuffar
            gångkameran lite (feel.js har inget vind-API). Eget litet Web Audio-nät (vind, regnsus, åska) som skapas
            efter en användargest och följer HR.audio.muted().
   HÄNDELSER (sänds)  'weather:change' {place, state, name, real}   'weather:lightning' {dist}
                      'weather:solarstorm' {on, strength}
   API      HR.weather = { info() -> {place, state, name, real, wind, temp, pressure} | null, set(stateId, {instant}) -> bool,
                           states() -> [id], day(phase0..1) (bara jord/mars), solarStorm(on), strike(front?) }
   UI       Pausmenyn: "Väder här" (HR.menu.add) visar läget, vinden, temperatur och tryck.               */
(function () {
  'use strict';
  var HR = window.HR; if (!HR) return;
  var THREE = HR.THREE, U = HR.util, V3 = THREE.Vector3;
  function fail(w, e) { if (HR.fail) HR.fail('weather:' + w, e); }
  function say(t, o) { try { if (HR.say) HR.say(t, o || {}); } catch (e) {} }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // ============================================================================================
  //  Data: profiler per plats. Lägen: fogK (dimmans räckvidd x), sky (stormfärg [top, hor]) + skyK, dark (ljus ned),
  //  clouds (+molntäcke), wind m/s, gust 0..1, devils (antal virvlar), bolts (blixtar/min), L {lager: styrka 0..1}
  // ============================================================================================
  var LAY = {
    dust: { kind: 'points', n: 2600, size: 0.07, color: 0xf4cca0, alpha: 0.8, box: [36, 14, 36], y: 5, fall: -0.15, windMul: 1, turb: 0.5 },
    puff: { kind: 'points', n: 260, size: 3.4, color: 0x8a5634, alpha: 0.2, box: [60, 16, 60], y: 5, fall: 0, windMul: 0.9, turb: 1.5 },
    rain: { kind: 'lines', n: 3000, color: 0xd0dcea, alpha: 0.6, box: [30, 20, 30], y: 7, fall: -9, windMul: 0.35, turb: 0, streak: 0.9 },
    drizzle: { kind: 'lines', n: 1500, color: 0xffe2b8, alpha: 0.5, box: [26, 12, 26], y: 4, fall: -1.6, windMul: 0.5, turb: 0.15, streak: 0.12 },
    drops: { kind: 'points', n: 700, size: 0.045, color: 0xffe8c8, alpha: 0.65, box: [20, 10, 20], y: 3, fall: -1.6, windMul: 0.5, turb: 0.1 },
    haze: { kind: 'points', n: 700, size: 1.8, color: 0xc08038, alpha: 0.06, box: [50, 14, 50], y: 4, fall: -0.05, windMul: 1, turb: 1.2 },
    snow: { kind: 'points', n: 1800, size: 0.05, color: 0xf2f6ff, alpha: 0.85, box: [30, 14, 30], y: 5, fall: -0.45, windMul: 0.8, turb: 0.6 },
    sparkle: { kind: 'points', n: 500, size: 0.09, color: 0xffffff, alpha: 1.6, box: [26, 0.6, 26], y: -0.05, fall: 0, windMul: 0, turb: 0, add: true, twinkle: 1, rate: 0.35 },
    impact: { kind: 'points', n: 140, size: 0.24, color: 0xffe8c0, alpha: 2.6, box: [40, 0.4, 40], y: 0, fall: 0, windMul: 0, turb: 0, add: true, twinkle: 1, rate: 0.12 },
    glint: { kind: 'points', n: 900, size: 0.075, color: 0x8fd4ff, alpha: 1.8, box: [24, 0.5, 24], y: 0, fall: 0, windMul: 0, turb: 0, add: true, twinkle: 0.9, rate: 0.6, view: true },
    stream: { kind: 'lines', n: 900, color: 0xf6efe0, alpha: 0.28, box: [70, 30, 70], y: 6, fall: -0.3, windMul: 1, turb: 0.4, streak: 2.6 },
    flakes: { kind: 'points', n: 1100, size: 0.06, color: 0xfff6e8, alpha: 0.8, box: [34, 16, 34], y: 6, fall: -0.8, windMul: 1, turb: 0.7 },
    ash: { kind: 'points', n: 1500, size: 0.05, color: 0x4a403c, alpha: 0.9, box: [32, 14, 32], y: 6, fall: -0.7, windMul: 0.6, turb: 0.5 },
    ember: { kind: 'points', n: 220, size: 0.06, color: 0xff7a2a, alpha: 1.6, box: [28, 12, 28], y: 3, fall: 0.6, windMul: 0.5, turb: 0.8, add: true, twinkle: 0.4, rate: 0.4 },
    motes: { kind: 'points', n: 500, size: 0.05, color: 0xfff0d8, alpha: 0.9, box: [26, 10, 26], y: 3, fall: 0.05, windMul: 0.3, turb: 0.6, add: true, twinkle: 0.5, rate: 0.25 },
    bubbles: { kind: 'points', n: 700, size: 0.08, color: 0x7affe8, alpha: 1.2, box: [24, 14, 24], y: 5, fall: 0.6, windMul: 0.2, turb: 0.5, add: true, twinkle: 0.3, rate: 0.3 },
    pollen: { kind: 'points', n: 900, size: 0.06, color: 0xffc040, alpha: 1.1, box: [30, 12, 30], y: 4, fall: -0.1, windMul: 0.7, turb: 0.9, add: true, twinkle: 0.4, rate: 0.2 },
    seeds: { kind: 'points', n: 800, size: 0.07, color: 0xffd8a0, alpha: 1.3, box: [30, 16, 30], y: 6, fall: 0.15, windMul: 0.3, turb: 1.0, add: true, twinkle: 0.6, rate: 0.3 },
    beat: { kind: 'points', n: 700, size: 0.06, color: 0x8fd0ff, alpha: 1.5, box: [30, 14, 30], y: 5, fall: 0, windMul: 0.2, turb: 0.3, add: true, pulse: 1 }
  };

  var MARS_SKY = [0x5a3622, 0x9a6038];
  var P = {};
  P.earth = {
    real: true, name: 'Jorden', temp: 'omkring 15 °C', pressure: '1 bar', day: { len: 720, night: [0x02050e, 0x0a1528], dusk: [0x23305a, 0xff8a4a], duskSun: 0xffa060 },
    audio: { wind: 0.09, windHz: 520, rainHz: 1600 }, push: 0.03, aurora: true,
    states: [
      { id: 'klart', name: 'Klart', w: 3, wind: 4, gust: 0.3, L: {} },
      { id: 'mulet', name: 'Mulet', w: 2, wind: 7, gust: 0.5, clouds: 0.45, dark: 0.18, fogK: 0.7, sky: [0x50607a, 0x9aa8b8], skyK: 0.45, L: {} },
      { id: 'regn', name: 'Regn', w: 2, veil: 0.45, wind: 8, gust: 0.6, clouds: 0.6, dark: 0.38, fogK: 0.22, sky: [0x3a4656, 0x6c7886], skyK: 0.8, L: { rain: 0.75 },
        say: 'Regn. Vattenånga från havet kondenserar i molnen tills dropparna blir så tunga att de faller, stora droppar i ungefär nio meter per sekund.' },
      { id: 'aska', name: 'Åska', w: 1.4, veil: 0.55, wind: 13, gust: 0.9, clouds: 0.7, dark: 0.55, fogK: 0.16, sky: [0x1c2230, 0x4a5462], skyK: 0.92, bolts: 7, L: { rain: 1 },
        say: 'Åska. En blixt hettar upp luften till omkring 30 000 grader på ett ögonblick, och tryckvågen hör vi som åska. Räkna sekunderna till knallen och dela med tre: då har du avståndet i kilometer.' },
      { id: 'norrsken', name: 'Norrsken', w: 2.5, night: true, wind: 2, gust: 0.2, L: {}, aurora: 1,
        say: 'Norrsken. Laddade partiklar från solvinden leds av jordens magnetfält ner mot polerna och får syret att lysa grönt, 100 till 250 kilometer upp.' }
    ],
    nightSay: 'Natt. Jorden snurrar ett varv på 24 timmar. Här har jag skyndat på dygnet så att du hinner se det.'
  };
  P.mars = {
    real: true, name: 'Mars', temp: 'omkring −60 °C i medel', pressure: '0,006 bar (under 1 % av jordens)', day: { len: 780, night: [0x050304, 0x160c08], dusk: [0x2a2a38, 0x6a5a62], duskSun: 0x5a8cff, halo: true },
    audio: { wind: 0.05, windHz: 240, rainHz: 0, thin: true }, push: 0.012,
    states: [
      { id: 'klart', name: 'Klart och torrt', w: 2, wind: 5, gust: 0.4, L: { dust: 0.18 } },
      { id: 'blasigt', name: 'Blåsigt', w: 2, veil: 0.25, wind: 11, gust: 0.6, devils: 1, fogK: 0.75, sky: MARS_SKY, skyK: 0.2, L: { dust: 0.5, puff: 0.25 },
        say: 'Det blåser upp. Rovern Perseverance har spelat in vinden på Mars: ljudet blir svagt och dovt, för den tunna luften bär dåligt och dämpar de ljusa tonerna.' },
      { id: 'virvlar', name: 'Dammvirvlar', w: 2, wind: 7, gust: 0.5, devils: 3, L: { dust: 0.35 },
        say: 'Dammvirvlar. Solen värmer marken, den varma luften stiger och börjar snurra. Virvlarna kan bli flera kilometer höga, och de har blåst rent rovrarnas solpaneler.' },
      { id: 'dammstorm', name: 'Dammstorm', w: 1.3, veil: 0.9, wind: 24, gust: 1, devils: 0, fogK: 0.05, sky: MARS_SKY, skyK: 0.85, dark: 0.5, clouds: 0, L: { dust: 1, puff: 1 },
        say: 'Dammstorm. Vinden kan nå 25 meter per sekund, men luften är så tunn att den knappt knuffar dig. 2018 täckte en storm hela planeten och släckte rovern Opportunity.' }
    ],
    duskSay: 'Solnedgången på Mars är blå. Det fina dammet sprider blått ljus framåt, så himlen närmast solen blir blå. Ett marsdygn är 24 timmar och 40 minuter; här går det fortare.'
  };
  P.titan = {
    real: true, name: 'Titan', temp: 'omkring −179 °C', pressure: '1,5 bar', audio: { wind: 0.11, windHz: 170, rainHz: 700 }, push: 0.015,
    states: [
      { id: 'dis', name: 'Orange dis', w: 2, wind: 1, gust: 0.2, L: { haze: 0.6 } },
      { id: 'duggregn', name: 'Metanduggregn', w: 2, veil: 0.25, wind: 1.5, gust: 0.3, fogK: 0.65, dark: 0.15, L: { drizzle: 0.85, drops: 0.8, haze: 0.4 },
        say: 'Metanregn. Dropparna kan bli en centimeter stora men faller sakta, bara cirka 1,6 meter per sekund, i den täta luften och låga tyngden. Cassini såg marken mörkna av regn.' },
      { id: 'tjockt', name: 'Tjockt dis', w: 1.5, veil: 0.5, wind: 0.8, gust: 0.2, fogK: 0.45, dark: 0.25, L: { haze: 1, drops: 0.2 },
        say: 'Diset tätnar. Det är en smog av kolväten som solljuset bygger av metan högt uppe. Bara någon procent av solljuset når ända ner hit.' }
    ],
    noDay: 'Titan har inget snabbt dygn: en dag där varar nästan 16 jorddygn, lika länge som ett varv runt Saturnus.'
  };
  P.moon = {
    real: true, name: 'Månen', temp: '−170 °C i natt till +120 °C i sol', pressure: 'vakuum', audio: null,
    states: [{ id: 'stilla', name: 'Inget väder', w: 1, wind: 0, L: { impact: 0.8, sparkle: 0.5 },
      say: 'Inget väder här: utan luft finns ingen vind och inga moln. Men solvinden slår rakt ner i marken och små mikrometeoriter slår ner hela tiden. Gnistorna är förstärkta så att du ser dem.' }],
    noDay: 'En dag på Månen är nästan en månad lång, och Jorden står still på himlen. Det svaga skenet över nattsidan kallas jordsken.'
  };
  P.europa = {
    real: true, name: 'Europa', temp: 'omkring −160 °C', pressure: 'vakuum (spår av syre)', audio: null,
    states: [{ id: 'stilla', name: 'Inget väder', w: 1, wind: 0, L: { glint: 0.9, impact: 0.3 },
      say: 'Inget väder: Europa har nästan ingen luft. Glittret är solljus i iskristaller. Marken badar i strålning från Jupiters magnetfält, och Jupiter själv lyser upp natten, jupitersken.' }],
    noDay: 'Europa vänder alltid samma sida mot Jupiter. Ett dygn här är tre och en halv jorddygn.'
  };
  P.enceladus = {
    real: true, name: 'Enceladus', temp: 'omkring −200 °C', pressure: 'vakuum', audio: null,
    states: [
      { id: 'stilla', name: 'Stilla', w: 1, wind: 0, L: { glint: 0.8, snow: 0.12 } },
      { id: 'sno', name: 'Snö från gejsrarna', w: 1.5, wind: 0, L: { glint: 0.5, snow: 0.7 },
        say: 'Det snöar från gejsrarna. Iskornen faller tillbaka och täcker sydpolen med nysnö, därför är Enceladus den vitaste ytan i solsystemet.' }
    ]
  };
  P.jupiter = {
    real: true, name: 'Jupiter', temp: 'omkring −110 °C vid 1 bar', pressure: 'omkring 1 bar (plattformens höjd)', audio: { wind: 0.14, windHz: 320, rainHz: 0 }, push: 0.012,
    states: [
      { id: 'lugnt', name: 'Lugnare bälte', w: 1.5, wind: 18, gust: 0.4, L: { stream: 0.35, flakes: 0.15 } },
      { id: 'jet', name: 'Jetström med ammoniakis', w: 2, wind: 40, gust: 0.8, fogK: 0.6, L: { stream: 1, flakes: 0.8 },
        say: 'Vinden är verklig: Jupiters jetströmmar blåser i över 150 meter per sekund. De vita flingorna är ammoniakis, samma ämne som de översta molnen. Plattformen är påhittad.' }
    ]
  };
  P.saturn = {
    real: true, name: 'Saturnus', temp: 'omkring −140 °C vid 1 bar', pressure: 'omkring 1 bar (plattformens höjd)', audio: { wind: 0.14, windHz: 300, rainHz: 0 }, push: 0.012,
    states: [
      { id: 'lugnt', name: 'Lugnare bälte', w: 1.5, wind: 20, gust: 0.4, L: { stream: 0.4, flakes: 0.1 } },
      { id: 'jet', name: 'Ekvatorsvind', w: 2, wind: 45, gust: 0.8, fogK: 0.6, L: { stream: 1, flakes: 0.6 },
        say: 'Saturnus vindar vid ekvatorn når ungefär 500 meter per sekund, bland de snabbaste i solsystemet. Flingorna är ammoniakis. Plattformen är påhittad.' }
    ]
  };
  // Exoplaneter: påhittat (real:false), per yttyp
  var EXO = {
    ocean: { audio: { wind: 0.08, windHz: 480, rainHz: 1500 }, push: 0.03, states: [
      { id: 'klart', name: 'Klart', w: 2, wind: 4, gust: 0.3, L: {} },
      { id: 'regn', name: 'Regn', w: 2, wind: 9, gust: 0.6, clouds: 0.5, dark: 0.35, fogK: 0.25, sky: [0x30343e, 0x606672], skyK: 0.7, L: { rain: 0.8 }, say: 'Påhittat väder: regn. Om den här planeten har hav och moln vet ingen ännu.' },
      { id: 'storm', name: 'Åskstorm', w: 1, veil: 0.55, wind: 15, gust: 1, clouds: 0.7, dark: 0.55, fogK: 0.15, sky: [0x1c1e26, 0x44485a], skyK: 0.9, bolts: 6, L: { rain: 1 }, say: 'Påhittat: en åskstorm. Blixtar är verkliga på jorden, Jupiter och Saturnus, men här är allt en gissning.' }] },
    icy: { audio: { wind: 0.09, windHz: 600, rainHz: 0 }, push: 0.03, states: [
      { id: 'klart', name: 'Kallt och klart', w: 2, wind: 3, gust: 0.3, L: { glint: 0.6 } },
      { id: 'sno', name: 'Snöfall', w: 2, veil: 0.35, wind: 6, gust: 0.5, fogK: 0.45, dark: 0.15, L: { snow: 0.8 }, say: 'Påhittat väder: snöfall. Ingen vet om den här planeten ens har luft.' },
      { id: 'snostorm', name: 'Snöstorm', w: 1, veil: 0.75, wind: 16, gust: 1, fogK: 0.12, dark: 0.35, L: { snow: 1 }, say: 'Påhittat: en snöstorm. Det är en gissning, ingen har sett vädret här.' }] },
    desert: { audio: { wind: 0.08, windHz: 380, rainHz: 0 }, push: 0.03, states: [
      { id: 'klart', name: 'Torrt', w: 2, wind: 5, gust: 0.4, L: { dust: 0.2 } },
      { id: 'virvlar', name: 'Dammvirvlar', w: 1.5, wind: 7, gust: 0.5, devils: 2, L: { dust: 0.4 }, say: 'Påhittat väder: dammvirvlar, lånade från Mars. Om planeten har luft vet ingen.' },
      { id: 'storm', name: 'Sandstorm', w: 1, veil: 0.9, wind: 20, gust: 1, fogK: 0.08, dark: 0.45, sky: [0x5a4434, 0x8a6a4a], skyK: 0.8, L: { dust: 1, puff: 0.9 }, say: 'Påhittat: en sandstorm. Hela vädret här är en gissning.' }] },
    volcanic: { audio: { wind: 0.08, windHz: 260, rainHz: 0 }, push: 0.02, states: [
      { id: 'glod', name: 'Glödande luft', w: 2, wind: 3, gust: 0.4, L: { ember: 0.5, ash: 0.15 } },
      { id: 'aska', name: 'Askregn', w: 1.5, veil: 0.5, wind: 6, gust: 0.6, fogK: 0.4, dark: 0.3, L: { ash: 1, ember: 0.8 }, say: 'Påhittat väder: askregn. Men vulkaner sprutar verkligen aska; Jupiters måne Io har hundratals aktiva vulkaner.' }] },
    rocky: { audio: null, states: [
      { id: 'stilla', name: 'Inget väder', w: 1, wind: 0, L: { impact: 0.5, sparkle: 0.3 }, say: 'Påhittat: jag gissar att planeten saknar luft, så här finns inget väder. Bara mikrometeoriter som gnistrar.' }] },
    gas: { audio: { wind: 0.13, windHz: 300, rainHz: 0 }, push: 0.03, states: [
      { id: 'jet', name: 'Jetström', w: 1, wind: 35, gust: 0.8, L: { stream: 1, flakes: 0.4 }, say: 'Påhittat väder i molnen. Gasjättar har verkligen våldsamma jetströmmar, men den här har ingen sett.' }] }
  };
  // Främmande världar (alienworlds.js): allt påhittat
  var WORLD = {
    samlarna: { name: 'Tidvattensbiblioteket', st: [['ljumt', 'Ljumt duggregn', { drizzle: 0.5, drops: 0.6 }], 'Påhittat väder: ljumt duggregn från tidvattnet. Samlarna säger att det har regnat i tusen år.'], wind: 3 },
    pulsvaktarna: { name: 'Taktstaden', st: [['takt', 'Pulsljus', { beat: 1 }], 'Påhittat: gnistorna i luften blinkar i takt med en pulsar. Pulsarer är verkliga, ljuset här är det inte.'], wind: 1 },
    kvillrarna: { name: 'Sångdjupet', st: [['bubblor', 'Lysande bubblor', { bubbles: 1 }], 'Påhittat: lysande bubblor stiger ur djupet. Självlysande liv finns i jordens hav, men inte så här.'], wind: 0.5 },
    raknarna: { name: 'Valv 61', st: [['frost', 'Kall gnistfrost', { motes: 0.8, snow: 0.2 }], 'Påhittat: kylan i valvet frostar luften till gnistor. Det är fiktion.'], wind: 0.5 },
    sistaljusfolket: { name: 'Sista härden', st: [['aska', 'Askfall', { ash: 0.7, ember: 0.6 }], 'Påhittat: aska och glöd faller från en döende himmel.'], wind: 2 },
    gryningsvavarna: { name: 'Väven', st: [['fro', 'Stjärnfrö', { seeds: 1 }], 'Påhittat: glödande korn svävar uppåt, som om stjärnor föds i luften. Det är fiktion.'], wind: 1 },
    greys: { name: 'Station Tystnad', st: [['stoft', 'Stilla stoft', { motes: 0.5 }], 'Påhittat: stoftet svävar nästan orörligt här. Allt på stationen är fiktion.'], wind: 0.2 },
    mantis: { name: 'Kupans hov', st: [['pollen', 'Bärnstenspollen', { pollen: 1 }], 'Påhittat: varmt pollen driver genom hovet. Fiktion, som allt hos Kupan.'], wind: 3 },
    nordics: { name: 'Ljushallen', st: [['ljussno', 'Ljussnö', { snow: 0.5, motes: 0.6 }], 'Påhittat: en mjuk snö av ljus faller i hallen. Det är fiktion.'], wind: 1 }
  };
  var CITY = {
    real: true, name: 'Port Asfalt', city: true, temp: 'utomhus omkring −60 °C, under kupolen +18 °C', pressure: 'utomhus 0,006 bar, under kupolen 1 bar', audio: { wind: 0.025, windHz: 220, rainHz: 0, thin: true },
    states: [
      { id: 'klart', name: 'Klart utanför kupolen', w: 2, wind: 5, L: {} },
      { id: 'virvlar', name: 'Dammvirvlar på slätten', w: 2, wind: 8, farDevils: 3, L: {},
        say: 'Ser du virvlarna ute på slätten? Dammvirvlar är verkliga på Mars: solvärmd luft som stiger och snurrar. Kupolen håller dem ute.' },
      { id: 'storm', name: 'Dammstorm utanför', w: 1.5, wind: 22, gust: 0.8, wall: 1, sky: [0x2a1a14, 0x6a4026], skyK: 0.7, dark: 0.15, fogTint: 0.4, L: {},
        say: 'En dammstorm drar fram utanför kupolen. Den kan vara i veckor, men glaset och trycket här inne håller dammet ute. Stormar på Mars kan täcka hela planeten.' }
    ]
  };

  function profileFor(pl) {
    if (!pl || !pl.id) return null;
    var id = pl.id, k, pr, w;
    if (id === 'port-asfalt') return { key: 'port-asfalt', p: CITY };
    if (id.indexOf('surface:') === 0) {
      k = id.slice(8); var b = pl._body || {};
      if (P[k]) return { key: k, p: P[k] };
      if (b.exo || !P[k]) {
        var t = EXO[b.type] || EXO.rocky;
        pr = { real: false, name: b.name || k, temp: 'okänd', pressure: 'okänt', audio: t.audio, push: t.push || 0, states: t.states, flares: !!b.cool, exo: true };
        return { key: k, p: pr };
      }
    }
    if (id.indexOf('world:') === 0) {
      k = id.slice(6); w = WORLD[k];
      if (!w) w = { name: pl.name || k, st: [['stoft', 'Svävande stoft', { motes: 0.6 }], 'Påhittat väder. Allt här är fiktion.'], wind: 1 };
      if (!w._p) w._p = { real: false, name: w.name, temp: 'okänd', pressure: 'okänt', audio: w.wind > 1.5 ? { wind: 0.04, windHz: 400, rainHz: 0 } : null, push: 0,
        states: [{ id: w.st[0][0], name: w.st[0][1], w: 1, wind: w.wind, gust: 0.3, L: w.st[0][2], say: w.st[1] }] };
      if (k === 'samlarna') w._p.audio = { wind: 0.04, windHz: 420, rainHz: 1300 };
      return { key: 'world:' + k, p: w._p };
    }
    return null;
  }

  // ============================================================================================
  //  Partikellager: positioner i en låda som följer spelaren, rörelse helt i vertexshadern
  // ============================================================================================
  var VS =
    'attribute float aR; attribute float aEnd;\n' +
    'uniform vec3 uOff; uniform vec3 uCam; uniform vec3 uBox; uniform vec3 uDir; uniform float uSize; uniform float uScale; uniform float uAlpha;\n' +
    'uniform float uTime; uniform float uTurb; uniform float uTw; uniform float uRate; uniform float uPulse; varying float vA;\n' +
    'void main(){\n' +
    '  vec3 p = mod(position * uBox + uOff - uCam + 0.5 * uBox, uBox) - 0.5 * uBox;\n' +
    '  float e = max(abs(p.x) / uBox.x, abs(p.z) / uBox.z) * 2.0; float fy = abs(p.y) / uBox.y * 2.0;\n' +
    '  float a = (1.0 - smoothstep(0.7, 1.0, e)) * (1.0 - smoothstep(0.75, 1.0, fy));\n' +
    '  p.x += sin(uTime * 0.9 + aR * 40.0) * uTurb; p.z += cos(uTime * 0.7 + aR * 31.0) * uTurb; p.y += sin(uTime * 1.3 + aR * 17.0) * uTurb * 0.4;\n' +
    '  p -= uDir * aEnd;\n' +
    '  if (uTw > 0.0) { float ph = fract(aR * 91.7 + uTime * uRate * (0.6 + aR)); a *= mix(1.0, smoothstep(0.8, 0.94, ph) * (1.0 - smoothstep(0.94, 1.0, ph)) * 3.0, uTw); }\n' +
    '  if (uPulse > 0.0) { a *= 0.15 + 1.6 * pow(max(0.0, sin(uTime * 4.2 - length(p.xz) * 0.35)), 8.0); }\n' +
    '  vA = a * uAlpha * (1.0 - aEnd * 0.85);\n' +
    '  vec4 mv = modelViewMatrix * vec4(uCam + p, 1.0); gl_Position = projectionMatrix * mv;\n' +
    '  gl_PointSize = clamp(uSize * uScale / max(-mv.z, 0.05), 1.0, 96.0);\n' +
    '}';
  var FS_PT = 'uniform vec3 uColor; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.05, d); if (vA * a < 0.003) discard; gl_FragColor = vec4(uColor, vA * a); }';
  var FS_LN = 'uniform vec3 uColor; varying float vA; void main(){ if (vA < 0.003) discard; gl_FragColor = vec4(uColor, vA); }';

  function qFactor() {
    var q = 1;
    try { if (HR.quality && typeof HR.quality.particles === 'number') q = HR.quality.particles; else if (HR.lowPower) q = 0.35; } catch (e) {}
    if (HR.isTouch) q = Math.min(q, 0.55);
    return clamp(q, 0.15, 1);
  }
  function makeLayer(id, cfg, parent, q) {
    var lines = cfg.kind === 'lines', n = Math.max(16, Math.round(cfg.n * q)), vpp = lines ? 2 : 1;
    var pos = new Float32Array(n * vpp * 3), ar = new Float32Array(n * vpp), ae = new Float32Array(n * vpp), i, j, x, y, z, r;
    for (i = 0; i < n; i++) {
      x = Math.random(); y = Math.random(); z = Math.random(); r = Math.random();
      for (j = 0; j < vpp; j++) { var k = i * vpp + j; pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z; ar[k] = r; ae[k] = j; }
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aR', new THREE.BufferAttribute(ar, 1)); g.setAttribute('aEnd', new THREE.BufferAttribute(ae, 1));
    g.setDrawRange(0, 0);
    var u = {
      uOff: { value: new V3() }, uCam: { value: new V3() }, uBox: { value: new V3(cfg.box[0], cfg.box[1], cfg.box[2]) }, uDir: { value: new V3() },
      uSize: { value: cfg.size || 0.05 }, uScale: { value: 500 }, uAlpha: { value: 0 }, uTime: uTime, uTurb: { value: cfg.turb || 0 },
      uTw: { value: cfg.twinkle || 0 }, uRate: { value: cfg.rate || 0.3 }, uPulse: { value: cfg.pulse || 0 }, uColor: { value: new THREE.Color(cfg.color) }
    };
    var m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: lines ? FS_LN : FS_PT, transparent: true, depthWrite: false, fog: false,
      blending: cfg.add ? THREE.AdditiveBlending : THREE.NormalBlending });
    var o = lines ? new THREE.LineSegments(g, m) : new THREE.Points(g, m);
    o.frustumCulled = false; o.renderOrder = 5; o.name = 'weather:' + id;
    parent.add(o);
    return { id: id, cfg: cfg, obj: o, geo: g, mat: m, u: u, n: n, vpp: vpp, I: 0, base: new THREE.Color(cfg.color) };
  }
  function disposeLayer(L) { if (!L) return; if (L.obj.parent) L.obj.parent.remove(L.obj); L.geo.dispose(); L.mat.dispose(); }

  // Dammvirvlar: ett Points-moln, tre virvlar som spiraler i vertexshadern
  var DEV_VS =
    'attribute float aR; uniform vec4 uD0; uniform vec4 uD1; uniform vec4 uD2; uniform vec3 uDA; uniform float uTime; uniform float uScale; varying float vA;\n' +
    'void main(){ float i = position.x; vec4 D = i < 0.5 ? uD0 : (i < 1.5 ? uD1 : uD2); float A = i < 0.5 ? uDA.x : (i < 1.5 ? uDA.y : uDA.z);\n' +
    '  float h = fract(position.y + uTime * 0.05 * (0.6 + aR)); float H = h * D.w; float rad = (0.6 + h * h * D.w * 0.16) * (0.35 + 0.65 * aR);\n' +
    '  float ang = position.z * 6.2832 + uTime * (2.6 - h * 1.3) * (0.8 + aR * 0.4);\n' +
    '  vec3 wp = D.xyz + vec3(cos(ang) * rad + sin(H * 0.08 + uTime * 0.3) * h * 3.0, H, sin(ang) * rad);\n' +
    '  vA = A * smoothstep(0.0, 0.06, h) * pow(1.0 - h, 0.8) * (0.5 + 0.5 * aR);\n' +
    '  vec4 mv = modelViewMatrix * vec4(wp, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp((0.6 + h * 2.6) * (D.w / 40.0) * uScale / max(-mv.z, 0.1), 1.0, 128.0); }';
  var DEV_FS = 'uniform vec3 uColor; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); if (vA * a < 0.004) discard; gl_FragColor = vec4(uColor, vA * a * 0.55); }';
  function makeDevils(parent, q, color) {
    var n = Math.round(1500 * q), pos = new Float32Array(n * 3), ar = new Float32Array(n);
    for (var i = 0; i < n; i++) { pos[i * 3] = i % 3; pos[i * 3 + 1] = Math.random(); pos[i * 3 + 2] = Math.random(); ar[i] = Math.random(); }
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aR', new THREE.BufferAttribute(ar, 1));
    var u = { uD0: { value: new THREE.Vector4() }, uD1: { value: new THREE.Vector4() }, uD2: { value: new THREE.Vector4() }, uDA: { value: new V3() }, uTime: uTime, uScale: { value: 500 }, uColor: { value: new THREE.Color(color) } };
    var m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: DEV_VS, fragmentShader: DEV_FS, transparent: true, depthWrite: false, fog: false });
    var o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 4; o.name = 'weather:devils'; parent.add(o);
    var list = [];
    for (var k = 0; k < 3; k++) list.push({ x: 0, z: 0, vx: 0, vz: 0, h: 40, life: 0, max: 1, a: 0, on: false, u: u['uD' + k].value });
    return { obj: o, geo: g, mat: m, u: u, list: list, base: new THREE.Color(color) };
  }

  // Band: norrsken (strålar) eller dammvägg vid horisonten (utanför kupolen)
  var BAND_VS = 'varying vec2 vUv; uniform float uTime; uniform float uMode; void main(){ vUv = uv; vec3 p = position;' +
    ' if (uMode < 0.5) { float w = sin(uv.x * 18.0 + uTime * 0.12) * 0.05 + sin(uv.x * 7.0 - uTime * 0.07) * 0.06; p.xz *= 1.0 + w; }' +
    ' gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }';
  var BAND_FS = 'varying vec2 vUv; uniform float uTime; uniform float uA; uniform float uMode; uniform vec3 uC1; uniform vec3 uC2;\n' +
    'float h1(float x){ return fract(sin(x * 127.1) * 43758.5453); } float n1(float x){ float i = floor(x), f = fract(x); return mix(h1(i), h1(i + 1.0), f * f * (3.0 - 2.0 * f)); }\n' +
    'float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float a = h1(i.x + i.y * 57.0), b = h1(i.x + 1.0 + i.y * 57.0), c = h1(i.x + (i.y + 1.0) * 57.0), d = h1(i.x + 1.0 + (i.y + 1.0) * 57.0); return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }\n' +
    'void main(){ float y = vUv.y, x = vUv.x; float edge = smoothstep(0.0, 0.08, x) * smoothstep(1.0, 0.92, x);\n' +
    ' if (uMode < 0.5) { float r = n1(x * 90.0 + uTime * 0.25) * 0.6 + n1(x * 260.0 - uTime * 0.9) * 0.4; r = pow(r, 2.2);\n' +
    '   float c = smoothstep(0.0, 0.07, y) * pow(1.0 - y, 1.6) * (0.55 + 0.45 * sin(x * 22.0 + uTime * 0.35));\n' +
    '   vec3 col = mix(uC1, uC2, smoothstep(0.35, 0.95, y)); gl_FragColor = vec4(col * (r * c * uA * edge * 2.2), 1.0); }\n' +
    ' else { float n = n2(vec2(x * 60.0 - uTime * 0.25, y * 5.0)) * 0.6 + n2(vec2(x * 170.0 - uTime * 0.6, y * 12.0)) * 0.4;\n' +
    '   float a = uA * smoothstep(1.0, 0.15, y) * (0.45 + 0.75 * n); gl_FragColor = vec4(mix(uC1, uC2, y + n * 0.3), clamp(a, 0.0, 0.95)); } }';
  function makeBand(parent, mode, R, H, y0, th0, thL, c1, c2) {
    var g = new THREE.CylinderGeometry(R, R, H, 64, 1, true, th0, thL);
    var u = { uTime: uTime, uA: { value: 0 }, uMode: { value: mode }, uC1: { value: new THREE.Color(c1) }, uC2: { value: new THREE.Color(c2) } };
    var m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: BAND_VS, fragmentShader: BAND_FS, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
      blending: mode < 0.5 ? THREE.AdditiveBlending : THREE.NormalBlending });
    var o = new THREE.Mesh(g, m); o.position.y = y0 + H / 2; o.frustumCulled = false; o.renderOrder = -800; o.visible = false; o.name = 'weather:band'; parent.add(o);
    return { obj: o, geo: g, mat: m, u: u };
  }

  // Slöja: en sfär runt spelaren i dimmans färg som döljer allt längre bort (även sådant som inte tar dimma)
  function makeVeil(parent) {
    var g = new THREE.SphereGeometry(1, 24, 12), u = { uC: { value: new THREE.Color() }, uA: { value: 0 } };
    var m = new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
      vertexShader: 'varying float vY; void main(){ vY = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uC; uniform float uA; varying float vY; void main(){ gl_FragColor = vec4(uC, uA * (1.0 - 0.35 * smoothstep(0.1, 0.9, vY))); }' });
    var o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 3; o.visible = false; o.name = 'weather:veil'; parent.add(o);
    return { obj: o, geo: g, mat: m, u: u };
  }

  // Blixt: en förallokerad sicksacklinje som skrivs om vid varje nedslag
  var BOLT_N = 36;
  function makeBolt(parent) {
    var pos = new Float32Array(BOLT_N * 2 * 3), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var m = new THREE.LineBasicMaterial({ color: new THREE.Color(2.4, 2.4, 3.0), transparent: true, opacity: 1, fog: false, depthWrite: false, blending: THREE.AdditiveBlending });
    var o = new THREE.LineSegments(g, m); o.frustumCulled = false; o.visible = false; o.renderOrder = 6; o.name = 'weather:bolt'; parent.add(o);
    return { obj: o, geo: g, mat: m, pos: pos, t: 0 };
  }

  // ============================================================================================
  //  Tillstånd
  // ============================================================================================
  var uTime = { value: 0 };
  var W = null;          // aktiv väderplats
  var said = {};          // lokalt "sagt" (HR.say key tar resten)
  var tmpC = new THREE.Color(), tmpC2 = new THREE.Color(), tmpC3 = new THREE.Color(), WHITE = new THREE.Color(1, 1, 1);
  var _v = new V3();

  function findSky(group) {
    if (!group) return null;
    for (var i = 0; i < group.children.length; i++) { var c = group.children[i]; if (c.name === 'fx:skyDome' && c.material && c.material.uniforms) return c; }
    return null;
  }
  function begin(pl) {
    var pf = profileFor(pl); if (!pf || !pl.group) return;
    end();
    var p = pf.p, q = qFactor(), g = pl.group, i;
    W = { pl: pl, key: pf.key, p: p, q: q, layers: {}, layerList: [], st: null, stT: 0, t: 0, flashT: 0, boltT: rnd(4, 9), wind: new V3(), windAng: Math.random() * 6.28, windSpd: 0, gustPh: Math.random() * 100,
      cur: { fogK: 1, skyK: 0, dark: 0, clouds: 0, wind: 0, gust: 0, aurora: 0, wall: 0, fogTint: 0, veil: 0 }, skyT: [new THREE.Color(), new THREE.Color()], skyHas: false,
      dayPh: 0, night: 0, dusk: 0, flash: 0, flareT: p.flares ? rnd(60, 140) : 0, sayT: 6, noDaySaid: false, boltIx: 0 };
    // grundvärden att återställa
    var fog = HR.scene && HR.scene.fog; W.fog0 = fog && fog.isFog ? { c: fog.color.clone(), near: fog.near, far: fog.far } : null;
    W.hemi0 = HR.hemiLight ? HR.hemiLight.intensity : null;
    var sky = findSky(g); if (sky) {
      var su = sky.material.uniforms; W.sky = sky;
      W.sky0 = { top: su.uTop.value.clone(), hor: su.uHor.value.clone(), sunC: su.uSunC.value.clone(), sun: su.uSun.value.clone(), stars: su.uStars.value, clouds: su.uClouds.value, hasClouds: !!sky.material.defines.CLOUDS };
    }
    for (i = 0; i < g.children.length; i++) {
      var c = g.children[i];
      if (c.isDirectionalLight && !W.dl) { W.dl = c; W.dl0 = { i: c.intensity, c: c.color.clone(), p: c.position.clone() }; }
      if (c.isSprite && c.position.length() > 5000 && !W.halo) { W.halo = c; W.halo0 = { p: c.position.clone(), o: c.material.opacity, c: c.material.color.clone() }; }
    }
    // lager som profilen kan använda
    var need = {};
    p.states.forEach(function (s) { for (var k in s.L) need[k] = 1; });
    for (var k in need) if (LAY[k]) { var L = makeLayer(k, LAY[k], g, q); W.layers[k] = L; W.layerList.push(L); }
    var devils = p.states.some(function (s) { return s.devils || s.farDevils; });
    if (devils) W.devils = makeDevils(g, q, p.city ? 0xa06a46 : (pf.key === 'mars' ? 0xc08a5a : 0xb89a7a));
    if (p.aurora) W.aurora = makeBand(g, 0, 2600, 1100, 420, Math.PI * 0.55, Math.PI * 0.9, 0x40ff9a, 0xb050ff);
    if (p.states.some(function (s) { return s.wall; })) W.wall = makeBand(g, 1, 700, 260, -10, 0, Math.PI * 2, 0x7a4a2c, 0xb07a50);
    if (p.states.some(function (s) { return s.bolts; })) W.bolt = makeBolt(g);
    if (W.fog0 && p.states.some(function (s) { return s.veil; })) W.veil = makeVeil(g);
    if (p.day) { var e0 = W.sky0 ? Math.asin(clamp(W.sky0.sun.y, -1, 1)) : 0.4; W.dayE = 0.78; W.dayPh = Math.asin(clamp(e0 / W.dayE, -1, 1)) / Math.PI * 0.75; W.dayAz = W.sky0 ? new V3(W.sky0.sun.x, 0, W.sky0.sun.z).normalize() : new V3(0.6, 0, -0.8); }
    var mem = memo[pf.key], now = Date.now();
    if (mem && now - mem.at < 240000) { HR.weather.set(mem.id, { instant: true }); W.stT = mem.left; if (mem.dayPh != null && p.day) W.dayPh = mem.dayPh; W.sayT = 0; }
    else pickState(null);
    HR.bus.emit('weather:change', { place: pl.id, state: W.st.id, name: W.st.name, real: p.real });
  }
  var memo = {};      // senaste läget per plats, så att ett kort besök i skeppet inte byter vädret
  function end() {
    if (!W) return;
    memo[W.key] = { id: W.st.id, left: Math.max(20, W.stT), dayPh: W.dayPh, at: Date.now() };
    try {
      W.layerList.forEach(disposeLayer);
      if (W.devils) disposeLayer(W.devils);
      if (W.aurora) disposeLayer(W.aurora);
      if (W.wall) disposeLayer(W.wall);
      if (W.bolt) disposeLayer(W.bolt);
      if (W.veil) disposeLayer(W.veil);
      if (W.sky && W.sky0) {
        var su = W.sky.material.uniforms; su.uTop.value.copy(W.sky0.top); su.uHor.value.copy(W.sky0.hor); su.uSunC.value.copy(W.sky0.sunC); su.uSun.value.copy(W.sky0.sun); su.uStars.value = W.sky0.stars; su.uClouds.value = W.sky0.clouds;
      }
      if (W.dl) { W.dl.intensity = W.dl0.i; W.dl.color.copy(W.dl0.c); W.dl.position.copy(W.dl0.p); }
      if (W.halo) { W.halo.position.copy(W.halo0.p); W.halo.material.opacity = W.halo0.o; W.halo.material.color.copy(W.halo0.c); }
      if (W.hemi0 != null && HR.hemiLight && HR.state.mode === 'walk' && HR.walk && HR.walk.place === W.pl) HR.hemiLight.intensity = W.hemi0;
    } catch (e) { fail('end', e); }
    W = null; audioTarget(0, 0); setShade(0, 0, 0, 0, 0);
  }
  function pickState(force) {
    var p = W.p, list = p.states, s = null, i;
    if (force) { for (i = 0; i < list.length; i++) if (list[i].id === force) s = list[i]; }
    if (!s) {
      var tot = 0, ok = [];
      for (i = 0; i < list.length; i++) { var c = list[i]; if (c === W.st && list.length > 1) continue; if (c.night && W.night < 0.6) continue; ok.push(c); tot += c.w || 1; }
      if (!ok.length) ok = list.slice(0, 1), tot = ok[0].w || 1;
      // ett pågående solstormsminne gör norrsken troligare
      var r = Math.random() * tot;
      for (i = 0; i < ok.length; i++) { r -= ok[i].w || 1; if (r <= 0) { s = ok[i]; break; } }
      if (!s) s = ok[ok.length - 1];
      if (W.night > 0.6 && p.aurora && (auroraBoost > 0 || Math.random() < 0.45)) for (i = 0; i < list.length; i++) if (list[i].aurora) s = list[i];
    }
    var prev = W.st; W.st = s; W.stT = rnd(110, 220);
    if (prev && prev !== s) HR.bus.emit('weather:change', { place: W.pl.id, state: s.id, name: s.name, real: p.real });
    W.sayT = prev ? 4 : 7;
    return s;
  }
  function tellState() {
    var s = W.st, p = W.p; if (!s.say) return;
    var key = 'weather:' + W.key + ':' + s.id;
    if (said[key]) return; said[key] = 1;
    say(s.say, { tone: p.real === false ? 'alien' : 'science', key: key, ms: 9000 });
    try { HR.discover(key, { title: 'Väder: ' + s.name + ' (' + (p.name || W.key) + ')', text: s.say, kind: 'weather', real: p.real === false ? false : true, points: 15 }); } catch (e) {}
  }

  // Skärmskugga: motorns material har en konstant omgivningsreflex (envMap) som ljusen inte styr, så natt och
  // storm mörkas också med ett multiplicerande lager i #fx (och blixtar med ett ljust 'screen'-lager)
  var shade = null, flashEl = null, shadeKey = '', flashKey = -1;
  function ensureShade() {
    if (shade) return true;
    var host = (HR.ui && HR.ui.fx) || document.getElementById('fx'); if (!host) return false;
    shade = document.createElement('div'); shade.className = 'weather-shade'; host.appendChild(shade);
    flashEl = document.createElement('div'); flashEl.className = 'weather-flash'; host.appendChild(flashEl);
    return true;
  }
  function setShade(r, g, b, a, fl) {
    if (!ensureShade()) return;
    var key = a > 0.004 ? 'rgba(' + Math.round(r * 255) + ',' + Math.round(g * 255) + ',' + Math.round(b * 255) + ',' + a.toFixed(3) + ')' : '';
    if (key !== shadeKey) { shadeKey = key; shade.style.display = key ? 'block' : 'none'; if (key) shade.style.background = key; }
    var f = Math.round(fl * 40) / 40; if (f !== flashKey) { flashKey = f; flashEl.style.display = f > 0 ? 'block' : 'none'; flashEl.style.opacity = f; }
  }

  // ============================================================================================
  //  Uppdatering
  // ============================================================================================
  function scaleOf() {
    var cv = HR.renderer && HR.renderer.domElement, h = cv ? cv.height : 800, cam = HR.camera;
    return h * 0.5 / Math.tan((cam ? cam.fov : 65) * Math.PI / 360);
  }
  function updatePlace(dt, t) {
    var w = W, p = w.p, s = w.st, c = w.cur, k = 1 - Math.exp(-dt / 9), i, L;
    w.t += dt; w.stT -= dt;
    if (w.stT <= 0) pickState(null);
    if (w.sayT > 0) { w.sayT -= dt; if (w.sayT <= 0) tellState(); }
    // dygn
    if (p.day) {
      var Ld = p.day.len, dayFrac = 0.75;
      w.dayPh = (w.dayPh + dt / Ld) % 1;
      var ph = w.dayPh, el = ph < dayFrac ? Math.sin(ph / dayFrac * Math.PI) * w.dayE : -Math.sin((ph - dayFrac) / (1 - dayFrac) * Math.PI) * 0.5;
      w.sunEl = el;
      w.night = clamp((0.06 - el) / 0.22, 0, 1);
      w.dusk = clamp(1 - Math.abs(el - 0.02) / 0.2, 0, 1) * (1 - w.night * 0.6);
      if (w.night > 0.7 && !said['night:' + w.key] && p.nightSay) { said['night:' + w.key] = 1; say(p.nightSay, { tone: 'science', key: 'weather:night:' + w.key }); }
      if (w.dusk > 0.6 && ph > 0.5 && ph < dayFrac + 0.02 && !said['dusk:' + w.key] && p.duskSay) { said['dusk:' + w.key] = 1; say(p.duskSay, { tone: 'science', key: 'weather:dusk:' + w.key, ms: 9000 }); }
      if (s.night && w.night < 0.4) pickState(null);
      else if (!s.night && p.aurora && w.night > 0.8 && w.stT > 30 && (auroraBoost > 0 || s.id === 'klart')) { w.stT = Math.min(w.stT, 8); }
    } else if (p.noDay && !w.noDaySaid && w.t > 40) { w.noDaySaid = true; say(p.noDay, { tone: 'science', key: 'weather:noday:' + w.key }); }
    if (auroraBoost > 0) auroraBoost -= dt;
    // mjuka mål
    c.fogK += ((s.fogK || 1) - c.fogK) * k; c.skyK += ((s.skyK || 0) - c.skyK) * k; c.dark += ((s.dark || 0) - c.dark) * k; c.clouds += ((s.clouds || 0) - c.clouds) * k;
    c.wind += ((s.wind || 0) - c.wind) * k; c.gust += ((s.gust || 0) - c.gust) * k; c.aurora += ((s.aurora || 0) * (p.day ? w.night : 1) - c.aurora) * k;
    c.wall += ((s.wall || 0) - c.wall) * k; c.veil += ((s.veil || 0) - c.veil) * k; c.fogTint += ((s.fogTint || 0) - c.fogTint) * k;
    if (s.sky) { tmpC.setHex(s.sky[0]); tmpC2.setHex(s.sky[1]); if (!w.skyHas) { w.skyT[0].copy(tmpC); w.skyT[1].copy(tmpC2); w.skyHas = true; } else { w.skyT[0].lerp(tmpC, k); w.skyT[1].lerp(tmpC2, k); } }
    // vind med byar
    w.windAng += (Math.sin(t * 0.031 + w.gustPh) * 0.02) * dt;
    var gn = (Math.sin(t * 0.83 + w.gustPh) * 0.5 + Math.sin(t * 2.1 + 1.7) * 0.3 + Math.sin(t * 0.27) * 0.4);
    var gust = Math.max(0, gn) * c.gust; w.gust = gust;
    w.windSpd = c.wind * (0.75 + 0.6 * gust);
    w.wind.set(Math.cos(w.windAng) * w.windSpd, 0, Math.sin(w.windAng) * w.windSpd);
    var light = (1 - c.dark * 0.7) * (p.day ? 1 - w.night * 0.72 : 1);
    var scale = scaleOf(), WK = HR.walk, fp = WK.pos;
    // lager
    for (i = 0; i < w.layerList.length; i++) {
      L = w.layerList[i]; var target = (s.L[L.id] || 0); L.I += (target - L.I) * k;
      var I = L.I; if (I < 0.004) { L.geo.setDrawRange(0, 0); L.obj.visible = false; continue; }
      L.obj.visible = true; L.geo.setDrawRange(0, Math.round(L.n * clamp(I * 1.15, 0, 1)) * L.vpp);
      var cf = L.cfg, u = L.u, vx = w.wind.x * cf.windMul, vz = w.wind.z * cf.windMul, vy = cf.fall;
      u.uOff.value.x = (u.uOff.value.x + vx * dt) % cf.box[0]; u.uOff.value.y = (u.uOff.value.y + vy * dt) % cf.box[1]; u.uOff.value.z = (u.uOff.value.z + vz * dt) % cf.box[2];
      if (cf.view) { u.uOff.value.x = 0; u.uOff.value.z = 0; }
      u.uCam.value.set(fp.x, fp.y + cf.y, fp.z);
      if (cf.kind === 'lines') { _v.set(vx, vy, vz); var vl = _v.length() || 1; u.uDir.value.copy(_v).multiplyScalar(cf.streak / vl * Math.min(1.6, 0.6 + vl / 12)); }
      u.uScale.value = scale; u.uAlpha.value = cf.alpha * clamp(0.35 + I * 0.8, 0, 1);
      u.uColor.value.copy(L.base).multiplyScalar(cf.add ? 1 : clamp(light + w.flash * 0.8, 0.15, 1.6));
    }
    // virvlar
    if (w.devils) updateDevils(w, s, dt, scale, light);
    if (w.aurora) { w.aurora.u.uA.value = c.aurora; w.aurora.obj.visible = c.aurora > 0.01; }
    if (w.wall) { w.wall.u.uA.value = c.wall * 0.85; w.wall.obj.visible = c.wall > 0.01; }
    // blixtar
    if (w.bolt) {
      var b = w.bolt; if (b.t > 0) { b.t -= dt; b.mat.opacity = b.t > 0 ? (0.6 + 0.4 * Math.sin(b.t * 90)) * clamp(b.t / 0.2, 0, 1) : 0; if (b.t <= 0) b.obj.visible = false; }
      if (s.bolts) { w.boltT -= dt; if (w.boltT <= 0) { w.boltT = rnd(0.5, 2) * 60 / s.bolts; strike(); } }
    }
    w.flash *= Math.exp(-dt * 7);
    // flares (röd dvärg, exoplanet)
    if (p.flares) { w.flareT -= dt; if (w.flareT <= 0) { w.flareT = rnd(90, 200); w.flash = Math.max(w.flash, 0.9); w.flareCol = 1;
      say('Ett utbrott på stjärnan! Röda dvärgar får verkliga flares som kan bli tusentals gånger kraftigare än solens. Ytan och vädret här är påhittade.', { tone: 'warn', key: 'weather:flare' }); } }
    // himmel, dimma, ljus
    applyEnv(w, c, light);
    w.shT = (w.shT || 0) - dt;
    if (w.shT <= 0 || w.flash > 0.02) {
      w.shT = 0.1;
      var nA = p.day ? w.night * 0.55 + w.dusk * 0.18 : 0, sA = c.dark * 0.55, tot = clamp(nA + sA, 0, 0.72), tr = 0, tg = 0, tb = 0;
      if (tot > 0.002) {
        var sr = 0.3, sg = 0.22, sb = 0.16;
        if (w.skyHas) { sr = w.skyT[1].r * 0.45; sg = w.skyT[1].g * 0.45; sb = w.skyT[1].b * 0.45; }
        var wn = nA / (nA + sA + 1e-5); tr = 0.02 * wn + sr * (1 - wn); tg = 0.035 * wn + sg * (1 - wn); tb = 0.09 * wn + sb * (1 - wn);
      }
      setShade(tr, tg, tb, tot, clamp(w.flash * 0.45, 0, 0.5));
    }
    // vindknuff (bara på marken, liten)
    if (p.push && WK.grounded && HR.state.control && !HR.state.modal && WK.place === w.pl) {
      var pk = p.push * gust * c.wind * dt;
      fp.x += w.wind.x / (w.windSpd || 1) * pk; fp.z += w.wind.z / (w.windSpd || 1) * pk;
    }
    // ljud
    var a = p.audio;
    if (a) {
      var rainI = Math.max(w.layers.rain ? w.layers.rain.I : 0, w.layers.drizzle ? w.layers.drizzle.I * 0.45 : 0, (w.layers.drops ? w.layers.drops.I * 0.3 : 0));
      audioTarget(a.wind * clamp(c.wind / 12, 0.15, 1.4) * (0.7 + gust * 0.8), a.rainHz ? rainI * 0.12 : 0, a.windHz * (0.8 + gust * 0.5), a.rainHz || 1500);
    } else audioTarget(0, 0);
  }
  function updateDevils(w, s, dt, scale, light) {
    var D = w.devils, want = s.devils || s.farDevils || 0, far = !!s.farDevils, pl = w.pl, fp = HR.walk.pos, i, d, n = 0;
    D.u.uScale.value = scale; D.u.uColor.value.copy(D.base).multiplyScalar(clamp(light, 0.2, 1));
    for (i = 0; i < 3; i++) if (D.list[i].on) n++;
    for (i = 0; i < 3; i++) {
      d = D.list[i];
      if (!d.on && n < want && Math.random() < dt * 0.25) {
        var ang = Math.random() * 6.283, r = far ? rnd(220, 480) : rnd(45, 110);
        d.x = (far ? 0 : fp.x) + Math.cos(ang) * r; d.z = (far ? 0 : fp.z) + Math.sin(ang) * r; d.h = far ? rnd(120, 260) : rnd(30, 70); d.max = rnd(40, 90); d.life = 0; d.on = true; n++;
        d.vx = w.wind.x * 0.25 + rnd(-1.5, 1.5); d.vz = w.wind.z * 0.25 + rnd(-1.5, 1.5);
      }
      if (d.on) {
        d.life += dt; d.x += d.vx * dt; d.z += d.vz * dt;
        if (d.life > d.max || (n > want && d.life > 6)) { d.a -= dt * 0.25; if (d.a <= 0) { d.a = 0; d.on = false; n--; } }
        else d.a = Math.min(1, d.a + dt * 0.25);
        var gy = 0; try { if (pl.groundAt) { var gg = pl.groundAt(d.x, d.z, 500); if (gg != null && isFinite(gg)) gy = gg; } } catch (e) {}
        d.u.set(d.x, gy - 0.5, d.z, d.h);
      }
    }
    D.u.uDA.value.set(D.list[0].a, D.list[1].a, D.list[2].a);
    D.obj.visible = D.list[0].a + D.list[1].a + D.list[2].a > 0.001;
  }
  function applyEnv(w, c, light) {
    var p = w.p, fog = HR.scene && HR.scene.fog;
    // himmel
    if (w.sky && w.sky0) {
      var su = w.sky.material.uniforms, s0 = w.sky0;
      tmpC.copy(s0.top); tmpC2.copy(s0.hor);
      if (p.day) {
        var dd = p.day;
        tmpC3.setHex(dd.dusk[0]); tmpC.lerp(tmpC3, w.dusk * 0.7); tmpC3.setHex(dd.dusk[1]); tmpC2.lerp(tmpC3, w.dusk * 0.75);
        tmpC3.setHex(dd.night[0]); tmpC.lerp(tmpC3, w.night); tmpC3.setHex(dd.night[1]); tmpC2.lerp(tmpC3, w.night);
        // solens bana
        var el = w.sunEl, ce = Math.cos(el);
        su.uSun.value.set(w.dayAz.x * ce, Math.sin(el), w.dayAz.z * ce);
        su.uSunC.value.copy(s0.sunC); tmpC3.setHex(dd.duskSun); su.uSunC.value.lerp(tmpC3, w.dusk * 0.8).multiplyScalar(1 - w.night);
        su.uStars.value = Math.max(s0.stars, w.night * 0.85 * (1 - c.clouds));
        if (w.dl) {
          w.dl.position.copy(su.uSun.value).multiplyScalar(300);
          w.dl.intensity = w.dl0.i * clamp(Math.sin(el) * 3 + 0.15, 0.04, 1) * (1 - c.dark * 0.6);
          w.dl.color.copy(w.dl0.c); tmpC3.setHex(dd.duskSun); w.dl.color.lerp(tmpC3, w.dusk * 0.5);
        }
        if (w.halo) {
          w.halo.position.copy(su.uSun.value).multiplyScalar(7000);
          w.halo.material.opacity = w.halo0.o * (1 + w.dusk * 2.2) * (1 - w.night) * (1 - c.skyK);
          w.halo.material.color.copy(w.halo0.c); tmpC3.setHex(0x3060ff); w.halo.material.color.lerp(tmpC3, w.dusk * 0.9);
        }
      } else {
        su.uSunC.value.copy(s0.sunC);
        if (w.dl) w.dl.intensity = w.dl0.i * (1 - c.dark * 0.6);
      }
      if (w.skyHas && c.skyK > 0.002) {
        tmpC3.copy(w.skyT[0]).multiplyScalar(p.day ? 1 - w.night * 0.8 : 1); tmpC.lerp(tmpC3, c.skyK);
        tmpC3.copy(w.skyT[1]).multiplyScalar(p.day ? 1 - w.night * 0.8 : 1); tmpC2.lerp(tmpC3, c.skyK);
        su.uSunC.value.multiplyScalar(1 - c.skyK * 0.85);
      }
      tmpC.multiplyScalar(1 - c.dark * 0.35); tmpC2.multiplyScalar(1 - c.dark * 0.3);
      if (w.flash > 0.01) { tmpC.lerp(WHITE, w.flash * 0.5); tmpC2.lerp(WHITE, w.flash * 0.6); }
      su.uTop.value.copy(tmpC); su.uHor.value.copy(tmpC2);
      var cl = s0.clouds + c.clouds; if (cl > 0.001) { if (!w.sky.material.defines.CLOUDS) { w.sky.material.defines.CLOUDS = 1; w.sky.material.needsUpdate = true; } } su.uClouds.value = Math.min(1, cl);
    }
    // dimma
    if (fog && fog.isFog && w.fog0) {
      var f0 = w.fog0;
      if (p.city) { fog.color.copy(f0.c); if (w.skyHas) fog.color.lerp(w.skyT[1], c.fogTint); }
      else {
        fog.near = f0.near * Math.max(0.05, c.fogK); fog.far = f0.far * c.fogK;
        fog.color.copy(f0.c);
        if (p.day) { tmpC3.setHex(p.day.night[1]); fog.color.lerp(tmpC3, w.night); }
        if (w.skyHas) { tmpC3.copy(w.skyT[1]).multiplyScalar(p.day ? 1 - w.night * 0.8 : 1); fog.color.lerp(tmpC3, c.skyK * 0.85); }
        fog.color.multiplyScalar(1 - c.dark * 0.3);
      }
      if (w.flash > 0.01) fog.color.lerp(WHITE, w.flash * 0.3);
      if (w.veil) {
        var vv = w.veil; vv.obj.visible = c.veil > 0.01;
        if (vv.obj.visible) { var fp = HR.walk.pos; vv.obj.position.set(fp.x, fp.y + 1.6, fp.z); vv.obj.scale.setScalar(clamp(fog.far * 0.85, 60, 900)); vv.u.uC.value.copy(fog.color); vv.u.uA.value = c.veil; }
      }
    }
    // hemisfärljus
    if (HR.hemiLight && w.hemi0 != null && HR.walk.place === w.pl) HR.hemiLight.intensity = w.hemi0 * light + w.flash * 1.4;
  }
  function strike(front) {
    if (!W || !W.bolt) return;
    var b = W.bolt, fp = HR.walk.pos, ang = front ? Math.atan2(-Math.cos(HR.walk.yaw), -Math.sin(HR.walk.yaw)) + rnd(-0.3, 0.3) : Math.random() * 6.283, dist = rnd(250, 1400), gx = fp.x + Math.cos(ang) * dist, gz = fp.z + Math.sin(ang) * dist, top = rnd(380, 600), i;
    var x = gx + rnd(-60, 60), z = gz + rnd(-60, 60), y = top, a = b.pos, nx, ny, nz;
    for (i = 0; i < BOLT_N; i++) {
      var f = (i + 1) / BOLT_N;
      ny = top * (1 - f); nx = x + (gx - x) * 0.08 + rnd(-1, 1) * 22 * (1 - f * 0.5); nz = z + (gz - z) * 0.08 + rnd(-1, 1) * 22 * (1 - f * 0.5);
      if (i === BOLT_N - 1) { nx = gx; nz = gz; ny = -2; }
      a[i * 6] = x; a[i * 6 + 1] = y; a[i * 6 + 2] = z; a[i * 6 + 3] = nx; a[i * 6 + 4] = ny; a[i * 6 + 5] = nz;
      x = nx; y = ny; z = nz;
    }
    b.geo.attributes.position.needsUpdate = true; b.obj.visible = true; b.t = 0.28; b.mat.opacity = 1;
    W.flash = Math.max(W.flash, clamp(1.3 - dist / 1600, 0.35, 1));
    thunder(dist);
    HR.bus.emit('weather:lightning', { dist: dist });
  }

  // ============================================================================================
  //  Rymdväder: solstorm (koronamassutkast) i flygläge
  // ============================================================================================
  var storm = { on: false, t: 0, dur: 0, I: 0, next: rnd(260, 520), L: null, dir: new V3(1, 0, 0) };
  var auroraBoost = 0;
  var STORM_LAY = { kind: 'lines', n: 1400, color: 0xffd28a, alpha: 0.32, box: [420, 260, 420], y: 0, fall: 0, windMul: 0, turb: 0, streak: 26, add: true };
  function solarStorm(on) {
    if (on === storm.on) return;
    storm.on = on;
    if (on) {
      storm.t = 0; storm.dur = rnd(55, 95); auroraBoost = 900;
      var pp = HR.player && HR.player.position; if (pp && pp.lengthSq() > 1) storm.dir.copy(pp).normalize(); else storm.dir.set(0.7, 0.1, -0.7).normalize();
      say('Solstorm! Ett koronamassutkast: solen har slungat ut miljarder ton laddad gas. Radion knastrar en stund. På jorden ger sådana stormar norrsken långt söderut.', { tone: 'warn', key: 'weather:cme', ms: 9000 });
      try { HR.discover('weather:solarstorm', { title: 'Solstorm (koronamassutkast)', text: 'Ett moln av laddad gas från solen. Verkligt: det tar oftast ett till tre dygn att nå jorden; här går det fortare.', kind: 'weather', real: true, points: 20 }); } catch (e) {}
      try { if (HR.ui && HR.ui.toast) HR.ui.toast('Rymdväder: solstorm', 'warn'); } catch (e) {}
    } else { storm.next = rnd(480, 900); say('Solstormen har passerat.', { tone: 'ok', key: 'weather:cme:end', cooldown: 120 }); }
    HR.bus.emit('weather:solarstorm', { on: on, strength: on ? 1 : 0 });
  }
  function updateStorm(dt, t) {
    var flight = HR.state.mode === 'flight' && HR.state.started;
    if (!storm.on) {
      if (flight && !HR.state.paused && HR.player && HR.player.position.length() < 2200) { storm.next -= dt; if (storm.next <= 0) solarStorm(true); }
    } else { storm.t += dt; if (storm.t > storm.dur) solarStorm(false); }
    var target = storm.on && flight ? clamp(Math.min(storm.t / 6, (storm.dur - storm.t) / 8), 0, 1) : 0;
    storm.I += (target - storm.I) * (1 - Math.exp(-dt * 1.5));
    if (storm.I > 0.01) {
      if (!storm.L && HR.scene) storm.L = makeLayer('solarstorm', STORM_LAY, HR.scene, qFactor());
      var L = storm.L, u = L.u, cf = STORM_LAY, cam = HR.camera.position, sp = 420;
      L.obj.visible = true; L.geo.setDrawRange(0, Math.round(L.n * storm.I) * 2);
      u.uOff.value.x = (u.uOff.value.x + storm.dir.x * sp * dt) % cf.box[0]; u.uOff.value.y = (u.uOff.value.y + storm.dir.y * sp * dt) % cf.box[1]; u.uOff.value.z = (u.uOff.value.z + storm.dir.z * sp * dt) % cf.box[2];
      u.uCam.value.copy(cam); u.uDir.value.copy(storm.dir).multiplyScalar(cf.streak); u.uAlpha.value = cf.alpha * storm.I; u.uScale.value = scaleOf();
      audioStorm(storm.I * 0.035);
    } else if (storm.L) { disposeLayer(storm.L); storm.L = null; audioStorm(0); }
  }

  // ============================================================================================
  //  Ljud: eget litet nät (vind, regnsus, åska), skapas efter en användargest
  // ============================================================================================
  var A = null, gestured = false, muteCheck = 0, idle = 0;
  var want = { wind: 0, rain: 0, windHz: 400, rainHz: 1500, storm: 0 };
  function audioMuted() { try { return !!(HR.audio && HR.audio.muted && HR.audio.muted()); } catch (e) { return false; } }
  function ensureAudio() {
    if (A || !gestured) return A;
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    try {
      var ctx = new AC(), sr = ctx.sampleRate, buf = ctx.createBuffer(1, sr * 2, sr), d = buf.getChannelData(0), i, last = 0;
      for (i = 0; i < d.length; i++) { var wv = Math.random() * 2 - 1; last = (last + 0.04 * wv) / 1.04; d[i] = wv * 0.6 + last * 3; }
      var master = ctx.createGain(); master.gain.value = 0.8; master.connect(ctx.destination);
      function loop(off) { var s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, off); return s; }
      var ws = loop(0), wf = ctx.createBiquadFilter(), wg = ctx.createGain(); wf.type = 'bandpass'; wf.Q.value = 0.8; wf.frequency.value = 400; wg.gain.value = 0;
      ws.connect(wf); wf.connect(wg); wg.connect(master);
      var rs = loop(0.9), rf = ctx.createBiquadFilter(), rg = ctx.createGain(); rf.type = 'highpass'; rf.frequency.value = 1500; rg.gain.value = 0;
      rs.connect(rf); rf.connect(rg); rg.connect(master);
      var ss = loop(1.4), sf = ctx.createBiquadFilter(), sg = ctx.createGain(); sf.type = 'bandpass'; sf.frequency.value = 3200; sf.Q.value = 2.5; sg.gain.value = 0;
      ss.connect(sf); sf.connect(sg); sg.connect(master);
      A = { ctx: ctx, buf: buf, master: master, wf: wf, wg: wg, rf: rf, rg: rg, sf: sf, sg: sg, asleep: false };
    } catch (e) { fail('audio', e); A = null; gestured = false; }
    return A;
  }
  function audioTarget(wind, rain, windHz, rainHz) { want.wind = wind; want.rain = rain; if (windHz) want.windHz = windHz; if (rainHz) want.rainHz = rainHz; }
  function audioStorm(v) { want.storm = v; }
  function updateAudio(dt) {
    muteCheck -= dt; if (muteCheck > 0) return; muteCheck = 0.12;
    var need = want.wind + want.rain + want.storm > 0.001;
    if (!A) { if (need) ensureAudio(); if (!A) return; }
    var ctx = A.ctx, now = ctx.currentTime, m = audioMuted() || document.hidden;
    if (m || !need) { idle += 0.12; } else idle = 0;
    if ((m || idle > 3) && !A.asleep) { A.asleep = true; A.master.gain.setTargetAtTime(0, now, 0.05); setTimeout(function () { if (A && A.asleep) try { A.ctx.suspend(); } catch (e) {} }, 300); return; }
    if (!A.asleep && ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
    if (A.asleep) { if (m || !need) return; A.asleep = false; try { ctx.resume(); } catch (e) {} A.master.gain.setTargetAtTime(0.8, now, 0.2); }
    A.wg.gain.setTargetAtTime(want.wind, now, 0.35); A.wf.frequency.setTargetAtTime(want.windHz, now, 0.5);
    A.rg.gain.setTargetAtTime(want.rain, now, 0.6); A.rf.frequency.setTargetAtTime(want.rainHz, now, 0.5);
    A.sg.gain.setTargetAtTime(want.storm * (0.5 + Math.random()), now, 0.04);
  }
  function thunder(dist) {
    if (!A || A.asleep || audioMuted()) return;
    try {
      var ctx = A.ctx, t0 = ctx.currentTime + Math.min(dist / 343, 6), near = dist < 600, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = A.buf; s.playbackRate.value = 0.35; f.type = 'lowpass'; f.frequency.setValueAtTime(near ? 900 : 380, t0); f.frequency.exponentialRampToValueAtTime(90, t0 + 3.5);
      var pk = clamp(0.9 - dist / 2200, 0.18, 0.8);
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(pk, t0 + (near ? 0.03 : 0.25)); g.gain.setTargetAtTime(pk * 0.5, t0 + 0.4, 0.4); g.gain.setTargetAtTime(0, t0 + 1.2, 1.1);
      s.connect(f); f.connect(g); g.connect(A.master); s.start(t0, Math.random()); s.stop(t0 + 6);
      s.onended = function () { try { s.disconnect(); f.disconnect(); g.disconnect(); } catch (e) {} };
    } catch (e) { fail('thunder', e); }
  }

  // ============================================================================================
  //  Meny: "Väder här"
  // ============================================================================================
  function info() {
    if (!W) return null;
    var p = W.p;
    return { place: W.pl.id, state: W.st.id, name: W.st.name, real: p.real, wind: Math.round(W.windSpd || W.st.wind || 0), temp: p.temp || 'okänd', pressure: p.pressure || 'okänt', night: W.night || 0 };
  }
  function openInfo() {
    if (!HR.ui || !HR.ui.modal) return;
    var el = HR.ui.el, i = info();
    HR.ui.modal({ title: 'Väder här', build: function (body) {
      if (!i) {
        body.appendChild(el('p', { text: storm.on ? 'Rymdväder: en solstorm passerar just nu. Laddade partiklar från solen sveper förbi skeppet.' : 'Inget väder i rymden just nu. Landa på en planet eller måne för att se dess väder.' }));
        return;
      }
      var rows = [['Plats', W.p.name || W.key], ['Läge', i.name + (W.p.day ? (W.night > 0.6 ? ' · natt' : W.dusk > 0.5 ? ' · skymning' : ' · dag') : '')], ['Vind', (W.p.city ? 'utanför kupolen ' : '') + i.wind + ' m/s'], ['Temperatur', i.temp], ['Lufttryck', i.pressure]];
      rows.forEach(function (r) { body.appendChild(el('div', { class: 'row weather-row' }, [el('span', { class: 'dim', text: r[0] }), el('b', { text: r[1] })])); });
      body.appendChild(el('span', { class: 'tag ' + (W.p.real === false ? 'fiction' : 'real'), text: W.p.real === false ? 'Påhittat väder' : 'Bygger på verklig vetenskap' }));
      if (W.st.say) body.appendChild(el('p', { class: 'weather-txt', text: W.st.say }));
    } });
  }

  // ============================================================================================
  //  Modul
  // ============================================================================================
  HR.weather = {
    info: info,
    set: function (id, o) {
      if (!W) return false; var ok = W.p.states.some(function (s) { return s.id === id; }); if (!ok) return false; var s = pickState(id);
      if (o && o.instant) {
        var c = W.cur; c.fogK = s.fogK || 1; c.skyK = s.skyK || 0; c.dark = s.dark || 0; c.clouds = s.clouds || 0; c.wind = s.wind || 0; c.gust = s.gust || 0; c.aurora = s.aurora || 0; c.wall = s.wall || 0; c.fogTint = s.fogTint || 0; c.veil = s.veil || 0;
        if (s.sky) { W.skyT[0].setHex(s.sky[0]); W.skyT[1].setHex(s.sky[1]); W.skyHas = true; }
        W.layerList.forEach(function (L) { L.I = s.L[L.id] || 0; });
      }
      return true;
    },
    states: function () { return W ? W.p.states.map(function (s) { return s.id; }) : []; },
    day: function (ph) { if (W && W.p.day) W.dayPh = ((+ph % 1) + 1) % 1; },
    solarStorm: function (on) { solarStorm(on !== false); },
    strike: function (front) { strike(!!front); },
    _w: function () { return W; },
    _audio: function () { return A ? A.ctx.state + (A.asleep ? ':vilar' : '') : 'ingen'; }
  };
  HR.register({
    id: 'weather',
    init: function () {
      try {
        var st = document.createElement('style');
        st.textContent = '.weather-row{display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-bottom:1px solid rgba(255,255,255,.08);font-size:14px;}.weather-row b{text-align:right;}.weather-txt{margin-top:12px;font-size:14px;line-height:1.45;}' +
          '.weather-shade{position:absolute;inset:0;display:none;pointer-events:none;}.weather-flash{position:absolute;inset:0;display:none;background:#e8eeff;opacity:0;pointer-events:none;}';
        document.head.appendChild(st);
      } catch (e) {}
      HR.bus.on('place:enter', function (e) { try { if (e && e.place) { if (W && W.pl !== e.place) end(); begin(e.place); } } catch (err) { fail('enter', err); W = null; } });
      HR.bus.on('place:exit', function (e) { try { if (W && (!e || !e.place || e.place === W.pl)) end(); } catch (err) { fail('exit', err); W = null; } });
      HR.bus.on('settings', function (e) {
        if (!e || e.key !== 'quality' || !W) return;
        var pl = W.pl; if (Math.abs(qFactor() - W.q) < 0.05) return;
        var old = W, I = {}; old.layerList.forEach(function (L) { I[L.id] = L.I; });
        end(); begin(pl); if (!W) return;
        W.st = old.st; W.stT = old.stT; W.cur = old.cur; W.dayPh = old.dayPh; W.skyT = old.skyT; W.skyHas = old.skyHas; W.t = old.t; W.noDaySaid = old.noDaySaid; W.sayT = old.sayT;
        W.layerList.forEach(function (L) { L.I = I[L.id] || 0; });
      });
      function g() { if (!HR.state.started) return; gestured = true; if (A && A.ctx.state === 'suspended' && !A.asleep) try { A.ctx.resume(); } catch (e) {} }
      ['pointerdown', 'keydown', 'touchend'].forEach(function (ev) { window.addEventListener(ev, g, true); });
      function addMenu() { try { if (HR.menu && HR.menu.add) HR.menu.add({ id: 'weather', label: 'Väder här', icon: '☁', help: 'Visar vädret där du är: läge, vind, temperatur och lufttryck.', onClick: openInfo }); } catch (e) {} }
      addMenu(); HR.bus.on('ready', addMenu);
    },
    update: function (dt, t) {
      uTime.value = t;
      if (W) {
        if (HR.state.mode !== 'walk' || !HR.walk || HR.walk.place !== W.pl) end();
        else updatePlace(dt, t);
      }
      updateStorm(dt, t);
      updateAudio(dt);
    }
  });
})();
