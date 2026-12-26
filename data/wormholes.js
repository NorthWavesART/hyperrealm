/*
 * HYPERREALM – data: wormholes & quantum physics          key: window.HR_DATA.wormholes
 *
 * SCHEMA
 *   types[]    {id, name, traversable:boolean, year, desc, real, source,
 *               visual:{throatColor:'#rrggbb', rimColor:'#rrggbb', distortion:0..1, flicker:0..1},
 *               travel:{durationS, risk:0..1, timeShiftLogT}}
 *                 visual  – art direction: a wormhole mouth is a SPHERE showing the lens-distorted sky
 *                           of the other side (never a funnel). throatColor tints that inner sky,
 *                           rimColor tints the Einstein-ring edge, distortion = lensing strength,
 *                           flicker = instability of the image.
 *                 travel  – durationS = game seconds in the tunnel; risk = chance the trip fails
 *                           (1 = always fatal/impossible, use together with traversable:false);
 *                           timeShiftLogT = signed shift of log10(cosmic time in years) at the exit.
 *                           0 = pure space travel. Only 'time-machine' is non-zero. Physics rule the
 *                           game should respect: you can never exit earlier than the moment the
 *                           time machine was built.
 *   concepts[] {id, title, text, real, source}
 *   quantum[]  {id, title, text, analogy, gameUse, real, source}
 *                 analogy = everyday Swedish analogy (player-visible); gameUse = English dev note.
 *   fn         {photonEnergyJ(freqHz), photonEnergyEV(freqHz), wavelengthM(freqHz),
 *               tunnelProb(barrierEV, energyEV, widthNm)}
 *   planck     {lengthM, timeS, massKg, tempK, energyJ}   (CODATA 2018)
 *
 * THE `real` FLAG (same meaning everywhere)
 *   true      – established physics: measured in experiments/observations, or a proven result.
 *   'theory'  – serious published physics that is unobserved or unproven. EVERY wormhole type is
 *               at most 'theory': no wormhole has ever been observed.
 *   false     – game fiction.
 * All player-visible strings (name, desc, title, text, analogy) are Swedish; gameUse/source are not shown.
 */
window.HR_DATA = window.HR_DATA || {};

window.HR_DATA.wormholes = {

  types: [
    {
      id: 'einstein-rosen', name: 'Einstein–Rosen-brygga', traversable: false, year: 1935,
      desc: 'Den första "bron" i rumtiden: en matematisk lösning som binder ihop två svarta hål-liknande områden. Men halsen snörps av fortare än ens ljus hinner igenom – ingen kan passera. Ingen sådan brygga har någonsin observerats.',
      real: 'theory', source: 'Einstein & Rosen 1935; Fuller & Wheeler 1962',
      visual: { throatColor: '#0a0a14', rimColor: '#c9d6ff', distortion: 0.95, flicker: 0.1 },
      travel: { durationS: 0, risk: 1, timeShiftLogT: 0 }
    },
    {
      id: 'morris-thorne', name: 'Morris–Thorne-maskhål', traversable: true, year: 1988,
      desc: 'Ett maskhål ritat för att en människa ska överleva resan: ingen horisont, milda tidvattenkrafter. Priset är att halsen måste hållas öppen av exotisk materia med negativ energi, något ingen vet hur man skaffar i sådana mängder. Aldrig observerat – bara uträknat.',
      real: 'theory', source: 'Morris & Thorne 1988',
      visual: { throatColor: '#1b3a6b', rimColor: '#8fd3ff', distortion: 0.7, flicker: 0.05 },
      travel: { durationS: 12, risk: 0.15, timeShiftLogT: 0 }
    },
    {
      id: 'ellis-drainhole', name: 'Ellis dräneringshål', traversable: true, year: 1973,
      desc: 'Det enklaste genomfarbara maskhålet på papper: en slät hals utan horisont och utan singularitet, uppburen av ett spökfält med negativ energi. Rymden "rinner" igenom som vatten genom ett avlopp. Rent teoretiskt – inget sådant fält är känt i naturen.',
      real: 'theory', source: 'Ellis 1973; Bronnikov 1973',
      visual: { throatColor: '#123d3a', rimColor: '#7ef5d2', distortion: 0.6, flicker: 0.03 },
      travel: { durationS: 10, risk: 0.1, timeShiftLogT: 0 }
    },
    {
      id: 'visser-thin-shell', name: 'Vissers tunnskalsmaskhål', traversable: true, year: 1989,
      desc: 'Klipp ut ett hål ur två rymder och sy ihop kanterna: all exotisk materia samlas då i ett tunt skal eller en ram runt öppningen. Flyger du genom mitten av ramen rör du aldrig vid det exotiska. En elegant räkneövning – ingen har sett eller byggt något liknande.',
      real: 'theory', source: 'Visser 1989',
      visual: { throatColor: '#2a1b55', rimColor: '#ffd36e', distortion: 0.45, flicker: 0.08 },
      travel: { durationS: 6, risk: 0.2, timeShiftLogT: 0 }
    },
    {
      id: 'kerr-ring', name: 'Kerr-ringen', traversable: false, year: 1963,
      desc: 'Roterande svarta hål finns på riktigt, och Kerrs ekvationer ger dem en ringformad singularitet som man på papperet kan flyga igenom till ett annat universum. Men den inre horisonten tros vara instabil: infallande strålning blåförskjuts utan gräns och förstör passagen. Genvägen är ren spekulation.',
      real: 'theory', source: 'Kerr 1963; Poisson & Israel 1990',
      visual: { throatColor: '#3a0d0d', rimColor: '#ff9a4d', distortion: 1, flicker: 0.6 },
      travel: { durationS: 20, risk: 1, timeShiftLogT: 0 }
    },
    {
      id: 'time-machine', name: 'Maskhålstidsmaskin', traversable: true, year: 1988,
      desc: 'Ta ett genomfarbart maskhål och skicka iväg ena mynningen i nära ljusfart och hem igen. Tidsdilatationen gör mynningarna osynkade, så att ett kliv genom halsen blir ett kliv i tiden. Du kan aldrig komma längre bakåt än till ögonblicket då maskinen byggdes – och ingen vet om naturen alls tillåter det.',
      real: 'theory', source: 'Morris, Thorne & Yurtsever 1988',
      visual: { throatColor: '#40245e', rimColor: '#e6b3ff', distortion: 0.8, flicker: 0.45 },
      travel: { durationS: 15, risk: 0.5, timeShiftLogT: -0.5 }
    },
    {
      id: 'er-epr', name: 'ER=EPR-mikromaskhål', traversable: false, year: 2013,
      desc: 'En djärv hypotes: två sammanflätade partiklar är förbundna av ett pyttelitet maskhål, så att sammanflätning och rumtidens geometri är samma sak. Bron går inte att resa eller skicka signaler igenom fortare än ljuset. Obevisat, men en ledtråd i jakten på kvantgravitation.',
      real: 'theory', source: 'Maldacena & Susskind 2013; Gao, Jafferis & Wall 2017',
      visual: { throatColor: '#101830', rimColor: '#66ffe0', distortion: 0.3, flicker: 0.9 },
      travel: { durationS: 0, risk: 1, timeShiftLogT: 0 }
    },
    {
      id: 'krasnikov-tube', name: 'Krasnikov-tub', traversable: true, year: 1995,
      desc: 'Ingen hals utan en tunnel av förvriden rumtid som läggs ut bakom ett skepp på en långsam utresa. Hemresan genom tuben kan sedan gå godtyckligt fort, sett från jorden. Kräver negativ energi i orimliga mängder och har aldrig observerats.',
      real: 'theory', source: 'Krasnikov 1995; Everett & Roman 1997',
      visual: { throatColor: '#0d2b45', rimColor: '#9fb8ff', distortion: 0.5, flicker: 0.15 },
      travel: { durationS: 25, risk: 0.25, timeShiftLogT: 0 }
    },
    {
      id: 'hyperrealm-conduit', name: 'Hyperrealm-ledning', traversable: true, year: null,
      desc: 'Spelets egen uppfinning: de äldsta civilisationerna har vävt ett nät av stabila ledningar genom Hyperrealm, låsta på var sin frekvens. Ställ in rätt ton och mynningen öppnar sig som en glasklar sfär. Detta är fiktion – ingen känd fysik tillåter det.',
      real: false, source: 'Spelfiktion (Hyperrealm)',
      visual: { throatColor: '#00303a', rimColor: '#00ffd0', distortion: 0.55, flicker: 0.2 },
      travel: { durationS: 4, risk: 0.02, timeShiftLogT: 0 }
    }
  ],

  concepts: [
    {
      id: 'embedding-diagram', title: 'Inbäddningsdiagram',
      text: 'Den klassiska tratt-bilden är ett diagram, inte ett foto. Man tar en platt skiva av rummet och buktar den i en påhittad extra dimension för att visa krökningen. Ett verkligt maskhål skulle inte se ut som en tratt, utan som en kula.',
      real: true, source: 'Flamm 1916; Misner, Thorne & Wheeler 1973'
    },
    {
      id: 'throat', title: 'Halsen',
      text: 'Halsen är maskhålets trängsta ställe: den minsta sfären du måste passera. För att komma igenom måste ljusstrålar som först dras ihop åter spridas ut, och det klarar vanlig materia inte av. Därför behövs något som stöter bort i stället för att dra.',
      real: 'theory', source: 'Morris & Thorne 1988'
    },
    {
      id: 'exotic-matter', title: 'Exotisk materia och negativ energi',
      text: 'Ett genomfarbart maskhål kräver materia som bryter mot energivillkoren – i praktiken negativ energitäthet. Kvantfysiken tillåter små, kortlivade doser negativ energi, men kvantolikheter sätter hårda gränser för hur mycket och hur länge. Att samla nog för ett maskhål i människostorlek ligger långt bortom allt vi känner till.',
      real: 'theory', source: 'Morris & Thorne 1988; Ford & Roman 1995'
    },
    {
      id: 'casimir-effect', title: 'Casimireffekten',
      text: 'Två oladdade metallplattor i vakuum dras mot varandra, eftersom färre vakuumsvängningar får plats mellan dem än utanför. Kraften är uppmätt i labbet, och energitätheten mellan plattorna är enligt teorin negativ. Det är det tydligaste exemplet vi har – men mängden är ofattbart liten.',
      real: true, source: 'Casimir 1948; Lamoreaux 1997'
    },
    {
      id: 'chronology-protection', title: 'Kronologiskyddet',
      text: 'Stephen Hawking gissade att fysikens lagar alltid stoppar tidsmaskiner. Precis när en tidsslinga håller på att bildas skulle vakuumsvängningar byggas upp och förstöra maskhålet. Förmodan är obevisad – avgörandet kräver en teori för kvantgravitation.',
      real: 'theory', source: 'Hawking 1992'
    },
    {
      id: 'closed-timelike-curves', title: 'Slutna tidslika kurvor',
      text: 'En sluten tidslik kurva är en bana genom rumtiden som leder tillbaka till sin egen startpunkt – även i tiden. Einsteins ekvationer har sådana lösningar, till exempel Gödels roterande universum. Om något liknande kan finnas i vårt verkliga universum vet ingen.',
      real: 'theory', source: 'Gödel 1949'
    },
    {
      id: 'grandfather-novikov', title: 'Farfarsparadoxen och Novikovs princip',
      text: 'Om du reser bakåt och hindrar din egen födelse – vem gjorde då resan? Novikovs självkonsistensprincip svarar att bara motsägelsefria historier kan hända: allt du gör i det förflutna var redan en del av det. Du kan besöka historien men inte ändra den.',
      real: 'theory', source: 'Friedman, Morris, Novikov m.fl. 1990'
    },
    {
      id: 'lensed-sphere', title: 'En kula med en annan himmel',
      text: 'Mynningen är en öppning i tre dimensioner, alltså ser den ut som en sfär från alla håll. I den syns hela himlen från andra sidan, hoptryckt som i en glaskula. Runt kanten böjs ljuset från din egen sida till ringar, precis som vid en gravitationslins.',
      real: 'theory', source: 'James, von Tunzelmann, Franklin & Thorne 2015'
    },
    {
      id: 'interstellar-visualisation', title: 'Interstellar och Kip Thorne',
      text: 'Till filmen Interstellar (2014) räknade fysikern Kip Thorne och effektstudion DNEG ut hur ljusstrålar faktiskt skulle gå genom ett maskhål. Resultatet blev en kristallkula vid Saturnus, och arbetet publicerades som vetenskapliga artiklar. Bilden bygger på riktig relativitetsteori – maskhålet självt är fortfarande hypotetiskt.',
      real: true, source: 'James, von Tunzelmann, Franklin & Thorne 2015'
    },
    {
      id: 'never-observed', title: 'Aldrig sett ett enda',
      text: 'Inget maskhål har någonsin observerats, trots sökningar efter deras linseffekter. De finns som lösningar till Einsteins ekvationer, och det är allt vi vet. Att de är tillåtna på papperet betyder inte att universum har gjort några.',
      real: true, source: 'Visser 1995 (översikt)'
    }
  ],

  quantum: [
    {
      id: 'superposition', title: 'Superposition',
      text: 'Ett kvantsystem kan vara i flera tillstånd på en gång, till exempel spinn upp och spinn ner samtidigt. Det är inte okunskap om vilket som gäller, utan en verklig blandning som går att mäta genom interferens.',
      analogy: 'Som ett mynt som snurrar på bordet: varken krona eller klave förrän det landar.',
      gameUse: 'Unresolved signals: a source shown as several ghost frequencies until the player locks on.',
      real: true, source: 'Schrödinger 1926'
    },
    {
      id: 'measurement', title: 'Mätning och kollaps',
      text: 'När du mäter får du ett enda besked, aldrig blandningen. Vågfunktionen ger bara sannolikheten för varje utfall, och efter mätningen är systemet i det tillstånd du såg. Varför det går till så är fortfarande omdiskuterat.',
      analogy: 'Som att öppna ugnsluckan för att kolla sockerkakan – själva tittandet ändrar resultatet.',
      gameUse: 'Scanning a superposed signal collapses it to one outcome, weighted by probability.',
      real: true, source: 'Born 1926; von Neumann 1932'
    },
    {
      id: 'uncertainty', title: 'Heisenbergs osäkerhetsrelation',
      text: 'Läge och rörelsemängd kan inte båda vara skarpa samtidigt: Δx·Δp ≥ ħ/2. Det beror inte på klumpiga instrument utan på hur naturen är byggd. Samma sorts gräns gäller för vågor: en kort puls kan inte ha en exakt frekvens.',
      analogy: 'Som ett foto av en bil i fart: skarp bild visar var den är, suddig bild visar hur fort det går.',
      gameUse: 'Tuner trade-off: narrow frequency filter = slow lock, short pulse = wide frequency blur.',
      real: true, source: 'Heisenberg 1927; Kennard 1927'
    },
    {
      id: 'entanglement', title: 'Sammanflätning och Bell-tester',
      text: 'Två sammanflätade partiklar beskrivs av ett enda gemensamt tillstånd, hur långt isär de än är. Mätningar på dem stämmer överens starkare än någon lokal "dold bruksanvisning" kan förklara. Experimenten gav Aspect, Clauser och Zeilinger Nobelpriset i fysik 2022.',
      analogy: 'Som två tärningar i var sin stad som alltid visar matchande resultat – utan att någon bestämt det i förväg.',
      gameUse: 'Paired beacons: reading one instantly reveals the state of its twin (after data is compared).',
      real: true, source: 'Einstein, Podolsky & Rosen 1935; Bell 1964; Aspect 1982'
    },
    {
      id: 'no-communication', title: 'Ingen signal snabbare än ljuset',
      text: 'Sammanflätning kan INTE användas för att skicka meddelanden fortare än ljuset. Varje mätning ser för sig själv ut som rent brus; mönstret syns först när båda sidor jämför sina resultat över en vanlig, långsam kanal. Relativitetsteorin klarar sig oskadd.',
      analogy: 'Som två förseglade kuvert med samma slumptal: du vet direkt vad kompisen har, men du kan inte bestämma vad som står där.',
      gameUse: 'Hard rule: entangled links never carry messages; alien FTL chat must use the fictional conduit.',
      real: true, source: 'Eberhard 1978; Ghirardi, Rimini & Weber 1980'
    },
    {
      id: 'tunnelling', title: 'Tunneleffekten',
      text: 'En partikel kan dyka upp på andra sidan en barriär den inte har energi nog att ta sig över. Sannolikheten sjunker exponentiellt med barriärens bredd. Utan tunnling skulle solens fusion inte fungera – och inte heller flashminnen eller sveptunnelmikroskop.',
      analogy: 'Som en boll som rullar mot en kulle den inte orkar över – och ibland ändå ligger på andra sidan.',
      gameUse: 'Use fn.tunnelProb for a small chance to leak a probe/signal through an energy barrier.',
      real: true, source: 'Gamow 1928; Binnig & Rohrer 1982'
    },
    {
      id: 'wave-particle', title: 'Våg–partikel och dubbelspalten',
      text: 'Skicka elektroner en i taget mot två spalter: varje elektron landar som en prick, men prickarna bygger långsamt upp ett randigt vågmönster. Tar du reda på vilken spalt de gick igenom försvinner ränderna.',
      analogy: 'Som regndroppar som faller en och en men ändå ritar vågränder på marken.',
      gameUse: 'Signal detection built photon by photon: dots accumulate into an interference pattern.',
      real: true, source: 'Young 1801; Davisson & Germer 1927; Tonomura 1989'
    },
    {
      id: 'planck-relation', title: 'Kvantisering: E = h·f',
      text: 'Ljus och radiovågor kommer i paket, fotoner, och varje pakets energi är frekvensen gånger Plancks konstant. Hög frekvens betyder energirika fotoner, låg frekvens svaga. Därför berättar frekvensen på din mottagare hur våldsam källan är.',
      analogy: 'Som mynt: du kan betala med enkronor eller tior, men aldrig med en halv peng.',
      gameUse: 'Core tuner link: show photon energy (fn.photonEnergyEV) next to the tuned frequency.',
      real: true, source: 'Planck 1900; Einstein 1905'
    },
    {
      id: 'vacuum-fluctuations', title: 'Vakuumfluktuationer',
      text: 'Tomrummet är aldrig helt stilla: kvantfälten darrar även i sitt lägsta tillstånd. Darret går inte att se direkt, men det flyttar väteatomens energinivåer en aning (Lambskiftet) och ger Casimireffekten.',
      analogy: 'Som en sjö som ser spegelblank ut på håll men krusas av små vågor på nära håll.',
      gameUse: 'Baseline noise floor of the tuner that can never be filtered to zero.',
      real: true, source: 'Lamb & Retherford 1947'
    },
    {
      id: 'zero-point-energy', title: 'Nollpunktsenergi',
      text: 'Inte ens vid absoluta nollpunkten står allt stilla – osäkerhetsrelationen förbjuder det. Den minsta möjliga energin är aldrig noll, vilket är skälet till att helium förblir flytande vid normalt tryck hur kallt det än blir. Den går inte att tappa av som gratis energi.',
      analogy: 'Som en gunga som aldrig hänger helt still, hur länge du än väntar.',
      gameUse: 'Flavor for the lowest possible energy state; never an exploitable power source.',
      real: true, source: 'Planck 1911; Einstein & Stern 1913'
    },
    {
      id: 'quantum-foam', title: 'Kvantskum',
      text: 'På Plancklängden, 1,6·10⁻³⁵ meter, kan själva rumtiden tänkas bubbla och skumma, kanske med pyttesmå maskhål som blinkar till och försvinner. Idén är John Wheelers och har aldrig kunnat testas – ingen mätning når i närheten av så små skalor.',
      analogy: 'Som havet från ett flygplan: slätt på avstånd, vilt skum nära ytan.',
      gameUse: 'Visual texture at maximum zoom; fictional origin story for seeding conduits.',
      real: 'theory', source: 'Wheeler 1955'
    },
    {
      id: 'hawking-radiation', title: 'Hawkingstrålning',
      text: 'Kvanteffekter vid horisonten får svarta hål att glöda svagt och långsamt förlora massa. Ju mindre hål, desto varmare – ett hål med solens massa är bara 60 miljarddels kelvin. Förutsägelsen är allmänt accepterad men strålningen har aldrig uppmätts från ett riktigt svart hål.',
      analogy: 'Som en isbit som dunstar så långsamt att du aldrig hinner se det hända.',
      gameUse: 'Black holes evaporate in the far-future eras; tiny holes end as a detectable flash.',
      real: 'theory', source: 'Hawking 1974'
    },
    {
      id: 'many-worlds', title: 'Många världar',
      text: 'I Everetts tolkning kollapsar ingenting: varje möjligt mätresultat inträffar, i var sin gren av verkligheten. Tolkningen ger exakt samma förutsägelser som vanlig kvantmekanik, så inget experiment har kunnat avgöra saken. Grenarna kan inte tala med varandra.',
      analogy: 'Som en stig som delar sig vid varje vägskäl – och du går alla vägarna på en gång.',
      gameUse: 'Narrative frame for save/branch mechanics; label clearly as an interpretation.',
      real: 'theory', source: 'Everett 1957'
    },
    {
      id: 'decoherence', title: 'Dekoherens',
      text: 'Superpositioner är ömtåliga. Så fort ett system knuffas av luftmolekyler, värme eller ljus läcker dess kvantegenskaper ut i omgivningen och det börjar uppträda klassiskt. Därför ser vi aldrig en katt på två ställen samtidigt.',
      analogy: 'Som en viskning i ett fullsatt rum: den finns kvar, men drunknar i sorlet.',
      gameUse: 'Timer on fragile quantum signals: noise/heat near the receiver makes them fade.',
      real: true, source: 'Zeh 1970; Zurek 1981'
    },
    {
      id: 'teleportation', title: 'Kvantteleportering',
      text: 'Med ett sammanflätat par och ett vanligt meddelande kan ett kvanttillstånd flyttas från en partikel till en annan. Det är tillståndet som flyttas, inte materian, och originalet förstörs på vägen. Eftersom det vanliga meddelandet behövs går det aldrig fortare än ljuset.',
      analogy: 'Som att faxa ett brev där originalet självförstörs i samma stund som kopian skrivs ut.',
      gameUse: 'Transfer of information/states between stations, limited by light-speed classical link.',
      real: true, source: 'Bennett m.fl. 1993; Bouwmeester m.fl. 1997'
    },
    {
      id: 'hyperfine-21cm', title: 'Vätets spinnflipp – 21 cm-linjen',
      text: 'I en väteatom kan elektronens och protonens spinn peka åt samma eller motsatt håll. När elektronen flippar till det lägre läget sänds en radiofoton ut på 1420,406 MHz, våglängd 21 cm. För en enskild atom händer det i snitt en gång på omkring tio miljoner år – men galaxen har så mycket väte att linjen hörs överallt.',
      analogy: 'Som två kompassnålar bredvid varandra: de trivs bäst åt motsatt håll, och när den ena slår om hörs ett pyttelitet klick.',
      gameUse: 'Anchor frequency of the tuner (1420.405751768 MHz); redshifted copies mark earlier eras.',
      real: true, source: 'van de Hulst 1944; Ewen & Purcell 1951'
    }
  ],

  fn: {
    /* Photon energy in joule, E = h·f (h exact, SI 2019). */
    photonEnergyJ: function (freqHz) { return 6.62607015e-34 * freqHz; },

    /* Photon energy in electronvolt (1 eV = 1.602176634e-19 J). 1420.4 MHz -> ~5.87e-6 eV. */
    photonEnergyEV: function (freqHz) { return 6.62607015e-34 * freqHz / 1.602176634e-19; },

    /* Vacuum wavelength in metres, λ = c/f. 1420.4 MHz -> ~0.211 m. */
    wavelengthM: function (freqHz) { return 299792458 / freqHz; },

    /* Probability (0..1) that an ELECTRON of kinetic energy `energyEV` tunnels through a
     * rectangular barrier of height `barrierEV` and width `widthNm` (nanometres).
     * Wide-barrier (WKB) approximation: T ≈ exp(-2·κ·L), κ = sqrt(2·m_e·(V−E)) / ħ.
     * The prefactor 16·(E/V)·(1−E/V) is dropped, so this is an order-of-magnitude estimate that is
     * best when κL >> 1. Returns 1 when E ≥ V (classically allowed; reflection ignored) or width ≤ 0.
     * Example: tunnelProb(5, 1, 0.5) ≈ 3.5e-5. */
    tunnelProb: function (barrierEV, energyEV, widthNm) {
      var dV = barrierEV - energyEV;
      if (!(dV > 0) || !(widthNm > 0)) return 1;
      var kappa = Math.sqrt(2 * 9.1093837015e-31 * dV * 1.602176634e-19) / 1.054571817e-34; // 1/m
      return Math.exp(-2 * kappa * widthNm * 1e-9);
    }
  },

  /* Planck units, CODATA 2018 (built from ħ, G, c, k_B). energyJ = massKg·c². */
  planck: {
    lengthM: 1.616255e-35,
    timeS: 5.391247e-44,
    massKg: 2.176434e-8,
    tempK: 1.416784e32,
    energyJ: 1.956082e9
  }
};
