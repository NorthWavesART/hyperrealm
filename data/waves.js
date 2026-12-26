/* HYPERREALM – data/waves.js  →  window.HR_DATA.waves
 * Everything about waves & frequency that is NOT a specific radio source.
 * Units: frequencies in Hz, times in s (unless "Years"), masses in solar masses,
 * distances in light-years. Player-visible text is Swedish. real:true = real science
 * (with `source`), real:false = game fiction.
 *
 * SCHEMA
 *  constants  {c, h, eV, HI, OH, phi, planckFreq, cmbPeak, tSunS}  physical constants used below
 *  em[]       {id,name,fMin,fMax,wavelength,photonEnergy,desc,sources,color,real}  contiguous 3 Hz → 1e24 Hz
 *  visible[]  {name,freq,wavelengthNm,color, line?:true}  rainbow colours + famous spectral lines (line:true)
 *  gw         {desc, bands[{id,name,fMin,fMax,detector,sourcesDesc,real,source,detected}],
 *              events[{id,name,year,fStartHz,fPeakHz,durationS,m1Solar,m2Solar,chirpMassSolar,finalSolar,
 *                      distanceLy,energyRadiatedSolar,desc,real,source}]}
 *  resonances[] {id,name,freq,fMin?,fMax?,desc,real,source}   freq = representative value; fMin/fMax when it is a band
 *  fn         pure functions (see comments at each one)
 *  cosmology  {H0 (km/s/Mpc), omegaM, omegaL, ageYears, source}
 *  hyper[]    {id,name,freq,formula,desc,real:false}   GAME FICTION resonances built from real constants
 *  concepts[] {id,title,text,real}   Swedish codex entries
 */
window.HR_DATA = window.HR_DATA || {};
(function () {
  var C = 299792458;                 // m/s (exact)
  var HI = 1420405751.768;           // Hz, hydrogen 21 cm hyperfine line
  var OH = 1665401800;               // Hz, strongest OH main line (upper edge of the "water hole")
  var PHI = (1 + Math.sqrt(5)) / 2;
  var PLANCK_F = 1.8549e43;          // Hz, 1 / Planck time (5.391e-44 s)
  var SCHUMANN = 7.83;
  var T_SUN = 4.925491e-6;           // s, G*Msun/c^3
  var H0 = 67.66, OM = 0.3111, OL = 0.6889;        // Planck 2018 (TT,TE,EE+lowE+lensing+BAO)
  var H0_PER_YEAR = H0 / 3.0856775814914e19 * 3.15576e7;   // km/s/Mpc → 1/yr
  var T_PREF = 2 / (3 * H0_PER_YEAR * Math.sqrt(OL));      // years
  var LOGT_MIN = 5.5;

  function nm(l) { return C / (l * 1e-9); }
  function asinh(x) { return Math.log(x + Math.sqrt(x * x + 1)); }
  function sinh(x) { return (Math.exp(x) - Math.exp(-x)) / 2; }

  var fn = {
    /* Cosmological redshift: a wave emitted at fRest from redshift z arrives at fRest/(1+z). */
    observedFreq: function (fRest, z) { return fRest / (1 + z); },
    /* Redshift needed to move fRest down to fObs. */
    zFromFreqs: function (fRest, fObs) { return fRest / fObs - 1; },
    /* Classical Doppler, valid for |v| << c. vRadialMs > 0 = receding (lower frequency). */
    dopplerShift: function (fRest, vRadialMs) { return fRest * (1 - vRadialMs / C); },
    /* Relativistic radial Doppler. beta = v/c, > 0 receding. f = fRest*sqrt((1-beta)/(1+beta)). */
    relDoppler: function (fRest, beta) { return fRest * Math.sqrt((1 - beta) / (1 + beta)); },
    /* log10(age of the universe in YEARS at redshift z), flat ΛCDM (matter + Λ, no radiation):
     *   t(z) = 2/(3 H0 sqrt(ΩΛ)) * asinh( sqrt(ΩΛ/Ωm) * (1+z)^(-3/2) )
     * z=0 → 13.79 Gyr (log 10.14). Radiation is ignored, so very early times come out too old:
     * z=1100 gives ~470 000 yr instead of the true ~380 000 yr. Good to a few % for z < 100. */
    lookbackLogT: function (z) {
      return Math.log(T_PREF * asinh(Math.sqrt(OL / OM) * Math.pow(1 + z, -1.5))) / Math.LN10;
    },
    /* Inverse of lookbackLogT (exact analytic inverse): redshift at which the universe was
     * 10^logT years old. Input clamped to 5.5 … log10(age today ≈ 10.14); returns z >= 0. */
    zAtLogT: function (logT) {
      var hi = fn.lookbackLogT(0);
      if (!(logT > LOGT_MIN)) logT = LOGT_MIN;
      if (logT >= hi) return 0;
      var s = sinh(Math.pow(10, logT) / T_PREF) / Math.sqrt(OL / OM);
      return Math.max(0, Math.pow(s, -2 / 3) - 1);
    },
    /* Frequency (Hz) at which 21 cm hydrogen emitted at cosmic age 10^logT years arrives TODAY. */
    hiFreqAtLogT: function (logT) { return HI / (1 + fn.zAtLogT(logT)); },
    /* Gravitational-wave frequency (Hz) of a circular inspiral at time t (s), merging at tMerge (s):
     *   f = (1/π) * (5 / (256 τ))^(3/8) * (G Mc / c^3)^(-5/8),   τ = tMerge - t
     * Mc = chirp mass = (m1 m2)^(3/5) / (m1+m2)^(1/5), in solar masses. Leading (Newtonian) order;
     * only valid before merger. Returns Infinity for τ <= 0 – cap it at the event's fPeakHz. */
    chirpFreq: function (t, tMerge, chirpMassSolar) {
      var tau = tMerge - t;
      if (!(tau > 0)) return Infinity;
      return Math.pow(5 / (256 * tau), 0.375) * Math.pow(chirpMassSolar * T_SUN, -0.625) / Math.PI;
    },
    /* Helper: chirp mass in solar masses. */
    chirpMass: function (m1, m2) { return Math.pow(m1 * m2, 0.6) / Math.pow(m1 + m2, 0.2); }
  };

  window.HR_DATA.waves = {
    constants: { c: C, h: 6.62607015e-34, eV: 1.602176634e-19, HI: HI, OH: OH, phi: PHI,
                 planckFreq: PLANCK_F, cmbPeak: 1.6023e11, tSunS: T_SUN },

    em: [
      { id: 'radio', name: 'Radiovågor', fMin: 3, fMax: 3e8, wavelength: '100 000 km – 1 m', photonEnergy: '10⁻¹⁴ eV – 1,2 µeV',
        desc: 'Spektrumets längsta vågor. De går rakt igenom damm och gas, så radio avslöjar det som ljuset döljer.',
        sources: 'Pulsarer, Jupiters norrsken, solstormar, radiogalaxer, väte från universums gryning', color: '#7a2e2e', real: true },
      { id: 'microwave', name: 'Mikrovågor', fMin: 3e8, fMax: 3e11, wavelength: '1 m – 1 mm', photonEnergy: '1,2 µeV – 1,2 meV',
        desc: 'Här ligger vätets 21 cm-linje och Big Bangs eftersken. Det tystaste fönstret i hela kosmos.',
        sources: 'Kosmiska bakgrundsstrålningen (topp 160 GHz), neutralt väte 1420 MHz, masrar, molekylmoln', color: '#b5482a', real: true },
      { id: 'far-infrared', name: 'Fjärrinfrarött', fMin: 3e11, fMax: 1.5e13, wavelength: '1 mm – 20 µm', photonEnergy: '1,2 – 62 meV',
        desc: 'Värmestrålning från det kalla universum. Jordens luft sväljer nästan allt, så teleskopen måste upp i rymden.',
        sources: 'Kallt stoft (10–100 K), stjärnbildningsmoln, avlägsna stoftiga galaxer', color: '#c9622b', real: true },
      { id: 'mid-infrared', name: 'Mellaninfrarött', fMin: 1.5e13, fMax: 1e14, wavelength: '20 – 3 µm', photonEnergy: '62 meV – 0,41 eV',
        desc: 'Planeternas egen glöd. Här lyser världar i rumstemperatur starkast.',
        sources: 'Planeter, protoplanetära skivor, varmt stoft, organiska molekyler (PAH)', color: '#d97a2e', real: true },
      { id: 'near-infrared', name: 'Närinfrarött', fMin: 1e14, fMax: 4.0e14, wavelength: '3 µm – 750 nm', photonEnergy: '0,41 – 1,65 eV',
        desc: 'Strax bortom det röda. Hit har ljuset från de allra första galaxerna töjts ut.',
        sources: 'Röda dvärgar, bruna dvärgar, rödförskjutna urgalaxer (JWST), Vintergatans centrum', color: '#e8553a', real: true },
      { id: 'visible', name: 'Synligt ljus', fMin: 4.0e14, fMax: 7.9e14, wavelength: '750 – 380 nm', photonEnergy: '1,65 – 3,27 eV',
        desc: 'Mindre än en oktav av spektrumet – allt våra ögon någonsin har sett. Solen lyser som starkast just här.',
        sources: 'Stjärnor, glödande gasnebulosor, galaxer, reflekterat ljus från planeter', color: '#8fe36b', real: true },
      { id: 'ultraviolet', name: 'Ultraviolett', fMin: 7.9e14, fMax: 3e16, wavelength: '380 – 10 nm', photonEnergy: '3,27 – 124 eV',
        desc: 'Ljus med nog kraft att slita elektroner från atomer. Över 13,6 eV joniseras väte.',
        sources: 'Heta unga stjärnor, vita dvärgar, kvasarer, solens korona, Lyman-alfa 121,6 nm', color: '#8a5cf0', real: true },
      { id: 'x-ray', name: 'Röntgen', fMin: 3e16, fMax: 3e19, wavelength: '10 nm – 10 pm', photonEnergy: '124 eV – 124 keV',
        desc: 'Strålning från gas på miljontals grader. Röntgen visar var materia faller, krockar och slits sönder.',
        sources: 'Ackretionsskivor runt svarta hål, neutronstjärnor, supernovarester, het gas i galaxhopar', color: '#3fa7ff', real: true },
      { id: 'gamma', name: 'Gammastrålning', fMin: 3e19, fMax: 1e24, wavelength: 'kortare än 10 pm', photonEnergy: 'över 124 keV',
        desc: 'Universums mest energirika ljus. En enda gammablixt kan för ett ögonblick överglänsa hela galaxer.',
        sources: 'Gammablixtar, kolliderande neutronstjärnor, blazarer, pulsarer, materia–antimateria (511 keV)', color: '#e6f4ff', real: true }
    ],

    visible: [
      { name: 'Röd', freq: nm(700), wavelengthNm: 700, color: '#ff0000' },
      { name: 'Orange', freq: nm(620), wavelengthNm: 620, color: '#ff7700' },
      { name: 'Gul', freq: nm(580), wavelengthNm: 580, color: '#ffff00' },
      { name: 'Grön', freq: nm(530), wavelengthNm: 530, color: '#5eff00' },
      { name: 'Cyan', freq: nm(490), wavelengthNm: 490, color: '#00ffff' },
      { name: 'Blå', freq: nm(470), wavelengthNm: 470, color: '#00a9ff' },
      { name: 'Indigo', freq: nm(445), wavelengthNm: 445, color: '#0028ff' },
      { name: 'Violett', freq: nm(400), wavelengthNm: 400, color: '#8300b5' },
      { name: 'H-alfa (vätets röda glöd)', freq: nm(656.28), wavelengthNm: 656.28, color: '#ff2a1f', line: true },
      { name: 'Natrium D (gatlyktans gula)', freq: nm(589.3), wavelengthNm: 589.3, color: '#ffd000', line: true },
      { name: 'Syre [O III] (nebulosornas gröna)', freq: nm(500.7), wavelengthNm: 500.7, color: '#00ff92', line: true },
      { name: 'H-beta', freq: nm(486.13), wavelengthNm: 486.13, color: '#00efff', line: true }
    ],

    gw: {
      desc: 'Gravitationsvågor är inte ljus – det är rumtiden själv som darrar när massor accelererar. De färdas med ljusets hastighet rakt igenom allt, och LIGO:s frekvenser råkar ligga mitt i det hörbara: sammansmältningar låter som ett stigande kvitter.',
      bands: [
        { id: 'gw-primordial', name: 'Urtidsvågor', fMin: 1e-18, fMax: 1e-16, detector: 'B-modspolarisation i bakgrundsstrålningen (BICEP/Keck, LiteBIRD)',
          sourcesDesc: 'Gravitationsvågor från själva inflationen, lika långa som det synliga universum. Eftersökta men ännu aldrig funna.', real: true, detected: false, source: 'BICEP/Keck 2021 (övre gräns)' },
        { id: 'gw-pta', name: 'Nanohertzbandet', fMin: 1e-9, fMax: 1e-7, detector: 'Pulsartidtagning (NANOGrav, EPTA, PPTA, CPTA)',
          sourcesDesc: 'Ett brus av vågor med årslånga perioder, troligen från par av supermassiva svarta hål i hela universum. Galaxens pulsarer är detektorn.', real: true, detected: true, source: 'NANOGrav 15 år, 2023' },
        { id: 'gw-lisa', name: 'Millihertzbandet', fMin: 1e-4, fMax: 1e-1, detector: 'LISA (planerad, uppskjutning ca 2035)',
          sourcesDesc: 'Supermassiva svarta hål som smälter samman, täta vita dvärgpar i Vintergatan och små kroppar som spiralerar in i jättehål.', real: true, detected: false, source: 'ESA LISA' },
        { id: 'gw-ground', name: 'Det hörbara bandet', fMin: 10, fMax: 5000, detector: 'LIGO, Virgo, KAGRA',
          sourcesDesc: 'Sista sekunderna när svarta hål och neutronstjärnor av stjärnmassa krockar. Frekvensen stiger till ett kvitter.', real: true, detected: true, source: 'LIGO 2016' }
      ],
      events: [
        { id: 'gw150914', name: 'GW150914', year: 2015, fStartHz: 35, fPeakHz: 250, durationS: 0.2, m1Solar: 36, m2Solar: 29, chirpMassSolar: fn.chirpMass(36, 29),
          finalSolar: 62, distanceLy: 1.3e9, energyRadiatedSolar: 3,
          desc: 'Den första gravitationsvågen människan fångade. Två svarta hål blev ett, och tre solmassor förvandlades till ren rumtidsdallring på en femtedels sekund.',
          real: true, source: 'LIGO/Virgo 2016, PRL 116, 061102' },
        { id: 'gw170817', name: 'GW170817', year: 2017, fStartHz: 24, fPeakHz: 1500, durationS: 100, m1Solar: 1.46, m2Solar: 1.27, chirpMassSolar: 1.188,
          finalSolar: 2.7, distanceLy: 1.3e8, energyRadiatedSolar: 0.04,
          desc: 'Två neutronstjärnor spiralerade ihop i hundra sekunder. 1,7 sekunder senare kom en gammablixt, sedan en kilonova som smidde guld och platina.',
          real: true, source: 'LIGO/Virgo 2017, PRL 119, 161101 (fPeak och energi ungefärliga)' },
        { id: 'gw190521', name: 'GW190521', year: 2019, fStartHz: 30, fPeakHz: 60, durationS: 0.1, m1Solar: 85, m2Solar: 66, chirpMassSolar: fn.chirpMass(85, 66),
          finalSolar: 142, distanceLy: 1.7e10, energyRadiatedSolar: 8,
          desc: 'En kort, dov duns från två jättar. Resultatet blev det första säkra svarta hålet av mellanstorlek – 142 solmassor.',
          real: true, source: 'LIGO/Virgo 2020, PRL 125, 101102 (luminositetsavstånd)' }
      ]
    },

    resonances: [
      { id: 'schumann-1', name: 'Schumannresonans 1', freq: 7.83, desc: 'Jordens grundton. Blixtar får hålrummet mellan marken och jonosfären att ringa – en våg lika lång som planetens omkrets.', real: true, source: 'Schumann 1952' },
      { id: 'schumann-2', name: 'Schumannresonans 2', freq: 14.3, desc: 'Andra övertonen i jordens elektromagnetiska hålrum.', real: true, source: 'Schumann 1952; Balser & Wagner 1960' },
      { id: 'schumann-3', name: 'Schumannresonans 3', freq: 20.8, desc: 'Tredje övertonen. Ungefär 50 blixtar i sekunden håller klockan igång.', real: true, source: 'Balser & Wagner 1960' },
      { id: 'schumann-4', name: 'Schumannresonans 4', freq: 27.3, desc: 'Fjärde övertonen i jordens hålrum.', real: true, source: 'Balser & Wagner 1960' },
      { id: 'schumann-5', name: 'Schumannresonans 5', freq: 33.8, desc: 'Femte övertonen, svag men mätbar.', real: true, source: 'Balser & Wagner 1960' },
      { id: 'solar-5min', name: 'Solens femminuterspuls', freq: 3.3e-3, desc: 'Hela solytan gungar upp och ner med fem minuters period. Ljudvågor fångade inuti stjärnan låter oss se dess inre.', real: true, source: 'Leighton m.fl. 1962' },
      { id: 'mains-50', name: 'Nätbrum 50 Hz', freq: 50, desc: 'Elnätets brum i Europa, Asien och Afrika. En ren ton som naturen aldrig gör – en äkta teknosignatur från jorden.', real: true, source: 'Elnätsstandard (IEC)' },
      { id: 'mains-60', name: 'Nätbrum 60 Hz', freq: 60, desc: 'Elnätets brum i Nordamerika. Dess övertoner läcker ända upp i magnetosfären.', real: true, source: 'Elnätsstandard; Helliwell m.fl. 1975' },
      { id: 'whistlers', name: 'Visslare', freq: 5e3, fMin: 300, fMax: 3e4, desc: 'Blixtens radiopuls följer jordens magnetfält ut i rymden och tillbaka. Höga toner kommer först – det låter som en fallande vissling.', real: true, source: 'Storey 1953' },
      { id: 'dawn-chorus', name: 'Gryningskören', freq: 2e3, fMin: 300, fMax: 1e4, desc: 'Elektroner i strålningsbältena kvittrar som fåglar i VLF-radio, oftast kring gryningen.', real: true, source: 'Van Allen Probes/EMFISIS' },
      { id: 'akr', name: 'Norrskenets radio', freq: 2.5e5, fMin: 5e4, fMax: 5e5, desc: 'Norrskenet är en kraftig radiosändare som bara hörs från rymden. Jordens starkaste naturliga radiosignal.', real: true, source: 'Gurnett 1974' },
      { id: 'ionosphere-cutoff', name: 'Jonosfärens gräns', freq: 1e7, desc: 'Under cirka 10 MHz studsar radiovågor mot jonosfären. Allt lägre är osynligt från marken – och jordens egna sändare stängs inne.', real: true, source: 'Jonosfärens plasmafrekvens (varierar 3–15 MHz)' },
      { id: 'jupiter-cutoff', name: 'Jupiters dekameterbrus', freq: 3.95e7, fMin: 1e7, fMax: 3.95e7, desc: 'Jupiter dånar i kortvåg, styrd av månen Io. Vid cirka 40 MHz tar det tvärt slut – där sätter planetens magnetfält gränsen.', real: true, source: 'Burke & Franklin 1955' },
      { id: 'fm-band', name: 'FM-bandet', freq: 9.8e7, fMin: 8.75e7, fMax: 1.08e8, desc: 'Mänsklighetens musik och prat. FM går rakt igenom jonosfären och ut i rymden.', real: true, source: 'ITU-R BS.450' },
      { id: 'tv-leakage', name: 'TV-läckaget', freq: 2e8, fMin: 4.7e7, fMax: 8.6e8, desc: 'TV-sändarnas smala bärvågor är det av vår vardagsradio som hörs längst ut i rymden.', real: true, source: 'Sullivan, Brown & Wetherill 1978' },
      { id: 'planetary-radar', name: 'Planetradar', freq: 2.38e9, desc: 'Arecibos radar var jordens skarpaste radioblixt – i strålens riktning starkare än solen på samma frekvens.', real: true, source: 'Arecibo 2380 MHz (S-band)' },
      { id: 'tech-bubble', name: 'Mänsklighetens radiobubbla', freq: 1e8, fMin: 4e7, fMax: 3e9, radiusLy: 120,
        desc: 'Ett skal av radio växer runt jorden med ett ljusår per år. Radions födelse kring 1900 ger cirka 120 ljusårs radie i dag; stark FM, TV och radar från 1930-talet når runt 90. Redan efter några ljusår drunknar signalen dock i bruset.',
        real: true, source: 'Radie = c × tid sedan första sändningar (Marconi 1901, Fessenden 1906)' }
    ],

    fn: fn,

    cosmology: { H0: H0, omegaM: OM, omegaL: OL, ageYears: 13.787e9, source: 'Planck 2018' },

    hyper: [
      { id: 'hyper-gyllene-vate', name: 'Gyllene vätet', freq: HI * PHI, formula: 'HI × φ',
        desc: 'Spelets påhitt: vätelinjen gånger gyllene snittet, 2,298 GHz. Här sägs hyperrymdens väv vara som tunnast.', real: false },
      { id: 'hyper-pi-vate', name: 'Pi-fyren', freq: HI * Math.PI, formula: 'HI × π',
        desc: 'Spelets påhitt: 4,462 GHz. Den som kan både fysik och matematik borde leta här – SETI-forskare har faktiskt föreslagit just det.', real: false },
      { id: 'hyper-skuggvate', name: 'Skuggvätet', freq: HI / PHI, formula: 'HI ÷ φ',
        desc: 'Spelets påhitt: 877,9 MHz, det gyllene vätets spegelbild. Signaler härifrån verkar komma från ingenstans.', real: false },
      { id: 'hyper-vattenhalet', name: 'Vattenhålets hjärta', freq: Math.sqrt(HI * OH), formula: '√(HI × OH)',
        desc: 'Spelets påhitt: mittpunkten mellan väte och hydroxyl, 1,538 GHz. Vattenhålet är verkligt – mötesplatsen i dess mitt är vår dikt.', real: false },
      { id: 'hyper-schumann-8', name: 'Jordens åttonde oktav', freq: SCHUMANN * Math.pow(2, 8), formula: '7,83 Hz × 2⁸',
        desc: 'Spelets påhitt: jordens grundton åtta oktaver upp, 2004 Hz – en hörbar ton som öppnar hemportalen.', real: false },
      { id: 'hyper-schumann-27', name: 'Jordens tjugosjunde oktav', freq: SCHUMANN * Math.pow(2, 27), formula: '7,83 Hz × 2²⁷',
        desc: 'Spelets påhitt: 27 oktaver över Schumanntonen hamnar på 1,051 GHz. Planetens röst, översatt till stjärnornas band.', real: false },
      { id: 'hyper-planck-eko', name: 'Planckekot', freq: PLANCK_F * 1e-34, formula: 'Planckfrekvensen × 10⁻³⁴',
        desc: 'Spelets påhitt: rumtidens högsta tänkbara frekvens, nedskalad 34 tiopotenser till 1,855 GHz. Ett eko från verklighetens minsta korn.', real: false },
      { id: 'hyper-urljus-oktav', name: 'Urljusets underton', freq: 1.6023e11 / Math.pow(2, 7), formula: 'CMB-toppen 160,2 GHz ÷ 2⁷',
        desc: 'Spelets påhitt: sju oktaver under bakgrundsstrålningens topp, 1,252 GHz. Tidsmaskinens stämton.', real: false }
    ],

    concepts: [
      { id: 'frekvens-vaglangd-energi', title: 'Frekvens, våglängd och energi', real: true,
        text: 'Tre sätt att beskriva samma våg. Frekvens är svängningar per sekund (Hz), våglängd är avståndet mellan två toppar. För ljus gäller c = f × λ, och varje foton bär energin E = h × f. Dubbel frekvens ger halva våglängden och dubbla energin.' },
      { id: 'tid-och-rum', title: 'Frekvens i tid och i rum', real: true,
        text: 'Vanlig frekvens räknar svängningar per sekund. Rumsfrekvens räknar svängningar per meter – eller per grad på himlen. Fina detaljer är höga rumsfrekvenser, stora mjuka former är låga. Varje bild kan byggas av sådana vågmönster.' },
      { id: 'cmb-toppar', title: 'Big Bangs ackord', real: true,
        text: 'Bakgrundsstrålningens fläckar är ljudvågor som frös fast 380 000 år efter Big Bang. Sorterar man fläckarna efter storlek får man ett effektspektrum med toppar. Den första ligger vid multipol l ≈ 220, fläckar på ungefär en grad. Topparnas lägen avslöjar universums form och innehåll.' },
      { id: 'interferometri', title: 'Teleskop stora som jorden', real: true,
        text: 'Två antenner med avståndet B mäter en enda rumsfrekvens på himlen, B/λ. Många antennpar ger många rumsfrekvenser som pusslas ihop till en bild. Event Horizon Telescope kopplar ihop hela jorden vid 230 GHz och ser 25 miljondels bågsekund – nog för skuggan av ett svart hål.' },
      { id: 'rodforskjutning', title: 'Rödförskjutning: uttöjt rum', real: true,
        text: 'När universum växer töjs ljusvågorna med. Ljus med rödförskjutning z sändes när universum var 1+z gånger mindre, och når oss med frekvensen f/(1+z). Ju lägre frekvens, desto äldre ljus.' },
      { id: 'doppler', title: 'Dopplereffekten', real: true,
        text: 'En källa som närmar sig pressar ihop vågorna till högre frekvens, en som flyr drar ut dem. Skiftet är ungefär v/c. Så mäter vi hur galaxer roterar, hittar planeter som rycker i sina stjärnor – och skiljer en sändare på en snurrande planet från naturligt brus.' },
      { id: '21cm-tidsmaskin', title: 'Vätets tidsmaskin', real: true,
        text: 'Neutralt väte sänder alltid på 1420,4 MHz. Väte från en annan epok har töjts till en annan frekvens: 203 MHz kommer från z = 6, 129 MHz från z = 10, och 1,3 MHz från tiden då bakgrundsstrålningen släpptes fri. Varje läge på ratten är en egen tid i universums historia.' },
      { id: 'kvitter', title: 'Kvitter', real: true,
        text: 'Två kroppar i omlopp förlorar energi som gravitationsvågor, faller närmare och snurrar fortare. Frekvensen stiger som (tid kvar)^(−3/8) – ett kvitter som slutar i en smäll. Hur fort tonen stiger avslöjar systemets kvittermassa.' },
      { id: 'vattenhalet', title: 'Vattenhålet', real: true,
        text: 'Mellan vätets linje (1420 MHz) och hydroxylens (1665 MHz) är himlen som tystast. H och OH bildar tillsammans vatten, så bandet kallas vattenhålet – en naturlig mötesplats för civilisationer som vill bli hörda.' },
      { id: 'atmosfarens-fonster', title: 'Atmosfärens fönster', real: true,
        text: 'Jordens luft släpper bara igenom två breda fönster: synligt ljus och radio mellan ungefär 10 MHz och några tiotal GHz. Under 10 MHz stänger jonosfären, och infrarött, UV, röntgen och gamma stoppas högt upp. Därför lyssnar vi med radio från marken och skickar resten av teleskopen till rymden.' }
    ]
  };
})();
