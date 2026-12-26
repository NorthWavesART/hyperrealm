/* HR_DATA.blackholes — black hole physics + catalog for Hyperrealm.
 *
 * SCHEMA
 *   constants : { G, c, hbar, kB, Msun, ly, au, yearS }            SI units (ly and au in metres, yearS in seconds)
 *   fn        : pure functions, SI in / SI out (see the one-line unit comment on each).
 *               "rs" always means the Schwarzschild radius in metres. Non-rotating (Schwarzschild) hole assumed.
 *   catalog[] : { id, name, type, massSolar, distanceLy, spin, host, desc, radioFreq, color, real, source,
 *                 massUncertain?, gwFreqHz? }
 *               type       'stellar' | 'intermediate' | 'supermassive' | 'ultramassive' | 'primordial'
 *               massSolar  mass in solar masses (multiply by constants.Msun for kg)
 *               distanceLy light years; for cosmological objects (> 1e9 ly) this is the light-travel distance
 *               spin       dimensionless a* 0..1, or null when not reliably measured
 *               radioFreq  Hz, a frequency the object is famously observed at; null if none
 *               color      '#rrggbb' suggested accretion-glow colour (artistic)
 *               real       true = observed object; false = hypothetical
 *               massUncertain (optional) true when the mass is a rough/model estimate
 *               gwFreqHz   (optional) peak gravitational-wave frequency in Hz (NOT radio; it is spacetime strain)
 *   concepts[]: { id, title, text, real }   Swedish codex entries
 *   gameplay  : { notes }                   English notes for the gameplay coders
 * All player-visible text (name/host/desc/title/text) is Swedish.
 */
window.HR_DATA = window.HR_DATA || {};
(function () {
  var C = {
    G: 6.67430e-11,        // m³ kg⁻¹ s⁻²
    c: 299792458,          // m/s (exact)
    hbar: 1.054571817e-34, // J s
    kB: 1.380649e-23,      // J/K (exact)
    Msun: 1.98847e30,      // kg
    ly: 9.4607304725808e15,// m (Julian light year)
    au: 1.495978707e11,    // m (exact)
    yearS: 31557600        // s (Julian year)
  };

  var fn = {
    // kg -> m. Event-horizon radius rs = 2GM/c².
    schwarzschildRadius: function (massKg) { return 2 * C.G * massKg / (C.c * C.c); },
    // m -> m. Radius where light can orbit: 1.5 rs.
    photonSphere: function (rs) { return 1.5 * rs; },
    // m -> m. Innermost stable circular orbit, non-rotating hole: 3 rs.
    isco: function (rs) { return 3 * rs; },
    // m -> m. Apparent radius of the dark "shadow" seen from afar: sqrt(27)/2 rs ≈ 2.598 rs.
    shadowRadius: function (rs) { return Math.sqrt(27) / 2 * rs; },
    // (m, m) -> dimensionless 0..1. Hovering (static) observer: proper time per far-away time = sqrt(1 - rs/r); 0 at/inside horizon.
    timeDilation: function (r, rs) { return r > rs ? Math.sqrt(1 - rs / r) : 0; },
    // (m, m) -> dimensionless 0..1. Circular orbit: sqrt(1 - 1.5 rs/r); valid for r > 1.5 rs, returns 0 otherwise.
    orbitalTimeDilation: function (r, rs) { return r > 1.5 * rs ? Math.sqrt(1 - 1.5 * rs / r) : 0; },
    // (m, m) -> dimensionless. Gravitational redshift factor 1+z = 1/sqrt(1 - rs/r) for light emitted at r; Infinity at/inside horizon.
    gravRedshift: function (r, rs) { return r > rs ? 1 / Math.sqrt(1 - rs / r) : Infinity; },
    // (m, m) -> radians. Weak-field light bending for impact parameter b: 2 rs / b (= 4GM/(c² b)). Only accurate for b >> rs.
    lightDeflection: function (b, rs) { return 2 * rs / b; },
    // kg -> K. Hawking temperature ħc³/(8πGMk_B).
    hawkingTempK: function (massKg) {
      return C.hbar * Math.pow(C.c, 3) / (8 * Math.PI * C.G * massKg * C.kB);
    },
    // kg -> years. Evaporation time 5120πG²M³/(ħc⁴) (photons only, no infall), converted to Julian years.
    evaporationYears: function (massKg) {
      return 5120 * Math.PI * C.G * C.G * Math.pow(massKg, 3) / (C.hbar * Math.pow(C.c, 4)) / C.yearS;
    },
    // (kg, m, m) -> m/s². Newtonian tidal stretch between head and toe of a body of length L at distance r: 2GM L / r³.
    tidalAccel: function (massKg, r, bodyLength) { return 2 * C.G * massKg * bodyLength / Math.pow(r, 3); },
    // (m, m) -> fraction of c. APPROXIMATION: Newtonian circular speed sqrt(GM/r)/c = sqrt(rs/(2r)).
    // Good far out; near the hole treat it as a visual cue only (gives 0.41c at ISCO, 0.58c at the photon sphere; real value there is c).
    orbitalSpeed: function (r, rs) { return Math.sqrt(rs / (2 * r)); },
    // kg -> Hz. Wien-type peak frequency of a blackbody at the Hawking temperature: ≈ 5.879e10 Hz/K × T.
    hawkingPeakHz: function (massKg) { return 5.879e10 * fn.hawkingTempK(massKg); }
  };

  var catalog = [
    { id: 'sagittarius-a-star', name: 'Sagittarius A*', type: 'supermassive', massSolar: 4.3e6, distanceLy: 26700, spin: null,
      host: 'Vintergatans centrum',
      desc: 'Vår egen galax mörka hjärta. Stjärnan S2 rusar runt det på 16 år – och 2022 fick vi den första bilden av dess skugga.',
      radioFreq: 230e9, color: '#ff8a3c', real: true, source: 'GRAVITY 2019; EHT 2022' },
    { id: 'm87-star', name: 'M87*', type: 'supermassive', massSolar: 6.5e9, distanceLy: 55e6, spin: null,
      host: 'Galaxen Messier 87, Virgohopen',
      desc: 'Det första svarta hål som någonsin fotograferats. Dess skugga är större än hela vårt solsystem, och en jetstråle på tusentals ljusår skjuter ut ur galaxen.',
      radioFreq: 230e9, color: '#ff6a1a', real: true, source: 'EHT 2019' },
    { id: 'cygnus-x-1', name: 'Cygnus X-1', type: 'stellar', massSolar: 21, distanceLy: 7200, spin: null,
      host: 'Dubbelstjärna i Svanen, Vintergatan',
      desc: 'Det första objekt som allmänt accepterades som ett svart hål. Det sliter gas från en blå superjätte och snurrar nära maxgränsen.',
      radioFreq: 8.4e9, color: '#7fb8ff', real: true, source: 'Miller-Jones m.fl. 2021' },
    { id: 'v404-cygni', name: 'V404 Cygni', type: 'stellar', massSolar: 9, distanceLy: 7800, spin: null,
      host: 'Dubbelstjärna i Svanen, Vintergatan',
      desc: 'Ett sovande monster som vaknar i våldsamma utbrott. 2015 blixtrade det så starkt att amatörteleskop kunde se det, med vinglande jetstrålar.',
      radioFreq: 8.4e9, color: '#ff4d6d', real: true, source: 'Miller-Jones m.fl. 2009, 2019' },
    { id: 'gaia-bh1', name: 'Gaia BH1', type: 'stellar', massSolar: 9.6, distanceLy: 1560, spin: null,
      host: 'Ormbäraren, Vintergatan',
      desc: 'Närmaste kända svarta hålet. Helt tyst och mörkt – det avslöjades bara av att en sollik stjärna vinglar runt ingenting.',
      radioFreq: null, color: '#3a3f5c', real: true, source: 'El-Badry m.fl. 2023 (Gaia DR3)' },
    { id: 'gaia-bh3', name: 'Gaia BH3', type: 'stellar', massSolar: 33, distanceLy: 1900, spin: null,
      host: 'Örnen, Vintergatan',
      desc: 'Det tyngsta kända stjärnsvarta hålet i Vintergatan. Sover i mörkret med en uråldrig stjärna som enda sällskap.',
      radioFreq: null, color: '#4a4466', real: true, source: 'Gaia Collaboration 2024' },
    { id: 'gw150914', name: 'GW150914 (kollisionsrest)', type: 'stellar', massSolar: 62, distanceLy: 1.3e9, spin: 0.67,
      host: 'Okänd galax, södra stjärnhimlen',
      desc: 'Två svarta hål på cirka 36 och 29 solmassor smälte samman. Tre solmassor blev ren gravitationsvågsenergi – den första skälvning i rumtiden som människan uppmätte.',
      radioFreq: null, gwFreqHz: 150, color: '#b57bff', real: true, source: 'LIGO 2016' },
    { id: 'gw190521', name: 'GW190521 (kollisionsrest)', type: 'intermediate', massSolar: 142, distanceLy: 7e9, spin: null,
      host: 'Okänd galax',
      desc: 'Den första säkra observationen av ett mellanstort svart hål, fött ur en kollision när universum var hälften så gammalt som nu.',
      radioFreq: null, gwFreqHz: 60, color: '#9a6bff', real: true, massUncertain: true, source: 'LIGO/Virgo 2020' },
    { id: 'centaurus-a-star', name: 'Centaurus A*', type: 'supermassive', massSolar: 5.5e7, distanceLy: 12e6, spin: null,
      host: 'Galaxen Centaurus A (NGC 5128)',
      desc: 'Motorn i himlens närmaste stora radiogalax. Dess jetstrålar blåser upp radiobubblor som är en miljon ljusår stora.',
      radioFreq: 230e9, color: '#ffb347', real: true, source: 'Cappellari m.fl. 2009; EHT 2021' },
    { id: 'm31-star', name: 'M31*', type: 'supermassive', massSolar: 1.4e8, distanceLy: 2.5e6, spin: null,
      host: 'Andromedagalaxen',
      desc: 'Grannens centrala jätte, över trettio gånger tyngre än vår egen. Om några miljarder år möter den Sagittarius A*.',
      radioFreq: null, color: '#ffd9a0', real: true, source: 'Bender m.fl. 2005' },
    { id: 'ton-618', name: 'TON 618', type: 'ultramassive', massSolar: 4e10, distanceLy: 1.08e10, spin: null,
      host: 'Kvasar i Jakthundarna',
      desc: 'En kvasar som lyser starkare än hundra biljoner solar. Massan är uppskattad till omkring 40 miljarder solmassor – horisonten skulle svälja solsystemet många gånger om.',
      radioFreq: 408e6, color: '#fff2c4', real: true, massUncertain: true, source: 'Shemmer m.fl. 2004; Ge m.fl. 2019 (uppskattad massa)' },
    { id: 'phoenix-a-star', name: 'Phoenix A*', type: 'ultramassive', massSolar: 1e11, distanceLy: 5.7e9, spin: null,
      host: 'Centralgalaxen i Fenixhopen',
      desc: 'Kanske det tyngsta svarta hålet vi känner till – runt hundra miljarder solmassor. Men siffran kommer från en modell, inte en direkt mätning, och är mycket osäker.',
      radioFreq: null, color: '#ffe9d6', real: true, massUncertain: true, source: 'Brockamp m.fl. 2016 (modellberäkning, osäker)' },
    { id: 'primordial-bh', name: 'Primordialt svart hål', type: 'primordial', massSolar: 5e-11, distanceLy: null, spin: null,
      host: 'Okänd – kanske överallt',
      desc: 'Hypotetiskt hål fött ur den täta ursoppan en bråkdel av en sekund efter Big Bang. Tungt som en asteroid, mindre än en atom – och aldrig observerat.',
      radioFreq: null, color: '#c8ffe8', real: false, source: 'Hawking 1971 (hypotes)' }
  ];

  var concepts = [
    { id: 'event-horizon', title: 'Händelsehorisonten', real: true,
      text: 'Gränsen utan återvändo. Innanför Schwarzschildradien rs = 2GM/c² pekar alla vägar inåt – inte ens ljus kan ta sig ut. Du märker inget särskilt när du passerar; det är just det som är obehagligt.' },
    { id: 'singularity', title: 'Singulariteten', real: true,
      text: 'Den punkt (eller ring, om hålet roterar) där relativitetsteorin förutsäger oändlig täthet. I själva verket är det platsen där vår fysik slutar fungera – ingen vet vad som egentligen finns där.' },
    { id: 'photon-sphere', title: 'Fotonsfären', real: true,
      text: 'På 1,5 rs kan ljus gå i omlopp runt hålet. Här skulle du kunna se din egen nacke. Banan är instabil: minsta knuff skickar ljuset inåt eller ut i rymden. Hålets "skugga" ser ut att vara 2,6 rs stor.' },
    { id: 'isco', title: 'ISCO – innersta stabila banan', real: true,
      text: 'Närmare än 3 rs (för ett icke-roterande hål) finns inga stabila cirkelbanor. Materia som passerar gränsen störtar rakt in. Kring snabbt roterande hål kryper gränsen ända in mot horisonten.' },
    { id: 'accretion-disc', title: 'Ackretionsskivan', real: true,
      text: 'Gas som faller in hamnar i en virvlande skiva. Friktionen hettar upp den till miljontals grader så att den lyser i allt från radio till röntgen. Upp till 6–40 % av massan blir strålning – kärnfusion klarar 0,7 %.' },
    { id: 'relativistic-jets', title: 'Relativistiska jetstrålar', real: true,
      text: 'Magnetfält som vrids upp av skivan och hålets rotation slungar ut plasma längs polerna i nära ljusets hastighet. Strålarna kan bli miljontals ljusår långa och lyser starkt i radio.' },
    { id: 'gravitational-lensing', title: 'Gravitationslinser och Einsteinringen', real: true,
      text: 'Massa kröker rumtiden och böjer ljus med vinkeln 4GM/(c²b). Ligger en ljuskälla exakt bakom hålet smetas den ut till en perfekt ring – en Einsteinring. Därför ser du skivans baksida ovanför och under hålet.' },
    { id: 'spaghettification', title: 'Spaghettifiering', real: true,
      text: 'Tidvattenkraften drar hårdare i fötterna än i huvudet och sträcker ut dig till en tråd. Paradoxalt nog är små hål värst: vid ett stjärnhål slits du sönder långt utanför horisonten, medan du kan glida in i ett supermassivt utan att känna något.' },
    { id: 'time-dilation', title: 'Tidsdilatation', real: true,
      text: 'Nära hålet går din klocka långsammare än långt bort, med faktorn √(1 − rs/r). "En timme = sju år" som i Interstellar kräver en bana alldeles intill horisonten på ett hål som roterar nästan maximalt – kring ett icke-roterande hål finns ingen stabil bana med så extrem effekt.' },
    { id: 'hawking-radiation', title: 'Hawkingstrålning', real: true,
      text: 'Kvanteffekter får svarta hål att glöda svagt och sakta förlora massa. Ett hål med solens massa är 60 miljarddels kelvin varmt och behöver cirka 10⁶⁷ år för att dunsta. Teorin är väl grundad men strålningen har aldrig observerats.' },
    { id: 'information-paradox', title: 'Informationsparadoxen', real: true,
      text: 'Om ett hål dunstar helt till formlös värmestrålning, vart tar informationen om allt som föll in vägen? Kvantfysiken förbjuder att den förstörs. Gåtan är fortfarande olöst.' },
    { id: 'no-hair-theorem', title: 'Inget-hår-teoremet', real: true,
      text: 'Ett svart hål beskrivs helt av tre tal: massa, rotation och elektrisk laddning. Allt annat om det som föll in – "håret" – är osynligt utifrån.' },
    { id: 'ergosphere', title: 'Ergosfären och Penroseprocessen', real: true,
      text: 'Runt ett roterande hål släpas själva rumtiden med i rotationen. I ergosfären kan ingenting stå still. Penrose visade att man i teorin kan stjäla upp till 29 % av hålets massenergi härifrån.' },
    { id: 'wormholes', title: 'Maskhål', real: false,
      text: 'Einsteins ekvationer tillåter tunnlar mellan avlägsna platser i rumtiden. Men att hålla en öppen kräver exotisk materia med negativ energi som ingen har sett. Ren spekulation – än så länge.' },
    { id: 'white-holes', title: 'Vita hål', real: false,
      text: 'Ett svart hål baklänges i tiden: ett område som ingenting kan ta sig in i, bara ut ur. Matematiken tillåter dem, men inget vitt hål har någonsin observerats.' }
  ];

  var notes = [
    'Mass in kg = entry.massSolar * constants.Msun; rs = fn.schwarzschildRadius(massKg). Express all gameplay distances in units of rs so one scene scales to every hole.',
    'Landmarks (non-rotating): horizon 1 rs, photon sphere 1.5 rs, shadow edge as seen from afar 2.598 rs (draw the dark disc this size, not 1 rs), ISCO 3 rs. Inner edge of the accretion disc = fn.isco(rs).',
    'Clock rate: hovering ship -> fn.timeDilation(r, rs); orbiting ship -> fn.orbitalTimeDilation(r, rs). Universe time advances dt / rate per ship dt. At ISCO the orbital factor is only 0.707; clamp the rate (e.g. >= 1e-4) to avoid division by zero.',
    'Tuning: a signal emitted at r arrives at fEmit / fn.gravRedshift(r, rs). Conversely the ship deep in the well sees outside signals blueshifted by the same factor. Great for a "retune as you descend" mechanic.',
    'Lensing: fn.lightDeflection(b, rs) is the bend angle (rad) for a background star at impact parameter b; use it for b > ~3 rs and clamp/ramp to a full ring effect near b = 2.6 rs. Einstein ring appears when source, hole and camera align.',
    'Safety: stable orbits only outside fn.isco(rs); between 1.5 and 3 rs orbits decay (spiral-in), below 1.5 rs even full thrust tangentially cannot hold an orbit. fn.orbitalSpeed is Newtonian — use for visuals/HUD, not as exact GR.',
    'Spaghettification: fn.tidalAccel(massKg, r, 2) for a 2 m human; ~10 g (100 m/s²) hurts, ~1e4+ m/s² is lethal. Stellar holes kill far outside the horizon; Sgr A* and bigger are gentle at the horizon.',
    'Hawking: fn.hawkingTempK / fn.hawkingPeakHz are absurdly small for real holes (kHz and below, undetectable) — only the hypothetical primordial entry glows; fn.evaporationYears drives far-future time travel (stellar holes gone after ~1e67 yr, the largest ~1e100 yr).',
    'catalog.spin is null when unmeasured; pick a random plausible value (0.5–0.95) for visuals if needed. gwFreqHz is gravitational-wave strain, not radio — if used as a tunable "signal", label it as such. distanceLy is null for the hypothetical primordial entry (place it anywhere).'
  ].join('\n');

  window.HR_DATA.blackholes = {
    constants: C,
    fn: fn,
    catalog: catalog,
    concepts: concepts,
    gameplay: { notes: notes }
  };
})();
