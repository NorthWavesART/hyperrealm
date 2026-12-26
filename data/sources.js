/*
 * HR_DATA.sources — naturliga kosmiska radiokällor (spelets "inte aliens"-fynd och villospår).
 *
 * {
 *   list: [ {
 *     id            ascii-kebab, unikt
 *     name          visningsnamn (svenska)
 *     type          'pulsar'|'millisecond-pulsar'|'magnetar'|'frb'|'quasar'|'radio-galaxy'|'maser'|'snr'|'agn'|'star'|'planet'
 *                   (matchar types[].id)
 *     freq          Hz. Verklig frekvens där källan upptäcktes eller berömt observeras = tunerfrekvens i spelet.
 *                   Masrar: linjens verkliga frekvens. Flera källor kan ligga nära varandra (t.ex. två
 *                   vattenmasrar på 22,235 GHz) – skilj dem då på riktning/avstånd.
 *     bandwidthHz   Hz, grov bredd på signalen runt freq (bredbandiga källor stort värde, masrar smalt)
 *     periodS       rotationsperiod i sekunder (pulsarer/magnetarer), annars null
 *     distanceLy    ljusår (kosmologiska avstånd är avrundade; planeter/solen = typiskt avstånd från jorden)
 *     constellation stjärnbild (svenskt namn) eller null för solsystemsobjekt som rör sig
 *     existsLogT    [från, till] i log10(år sedan Big Bang) då den här SORTENS objekt kan finnas. Nu = 10.14.
 *                   Grova spelvärden, inte mätdata.
 *     color         '#rrggbb' föreslagen glödfärg
 *     sound         { kind:'pulse'|'burst'|'hiss'|'hum'|'chirp'|'crackle', rateHz }
 *                   pulsarer: rateHz = 1/periodS (över ~50 Hz hörs det som en ton -> 'hum')
 *     desc          1–3 meningar svenska
 *     real          true = etablerad observation
 *     source        kort källhänvisning
 *   } ],
 *   types: [ { id, name, desc, howToRecognize } ]   // svensk förklaring per typ
 * }
 */
window.HR_DATA = window.HR_DATA || {};
window.HR_DATA.sources = {
  list: [
    // ---------- PULSARER ----------
    {
      id: 'psr-b1919-21', name: 'PSR B1919+21 ("LGM-1")', type: 'pulsar',
      freq: 81.5e6, bandwidthHz: 40e6, periodS: 1.3373,
      distanceLy: 1000, constellation: 'Räven',
      existsLogT: [8.5, 14], color: '#7fe3ff',
      sound: { kind: 'pulse', rateHz: 0.748 },
      desc: 'Den allra första pulsaren, upptäckt 1967 av Jocelyn Bell. Tickade så exakt var 1,3373:e sekund att den på skämt döptes till LGM-1 – "Little Green Men".',
      real: true, source: 'Hewish, Bell m.fl. 1968 (Nature), 81,5 MHz; ATNF-katalogen'
    },
    {
      id: 'crab-pulsar', name: 'Krabbpulsaren (PSR B0531+21)', type: 'pulsar',
      freq: 112e6, bandwidthHz: 60e6, periodS: 0.0334,
      distanceLy: 6500, constellation: 'Oxen',
      existsLogT: [8.5, 14], color: '#9fd0ff',
      sound: { kind: 'pulse', rateHz: 29.9 },
      desc: 'Resten av supernovan som kinesiska astronomer såg år 1054. Snurrar cirka 30 varv per sekund och skickar ibland jättepulser som är tusentals gånger starkare än de vanliga.',
      real: true, source: 'Staelin & Reifenstein 1968 (ca 112 MHz); Jodrell Bank Crab-efemerid'
    },
    {
      id: 'vela-pulsar', name: 'Velapulsaren (PSR B0833-45)', type: 'pulsar',
      freq: 408e6, bandwidthHz: 200e6, periodS: 0.0893,
      distanceLy: 940, constellation: 'Seglet',
      existsLogT: [8.5, 14], color: '#8fb8ff',
      sound: { kind: 'pulse', rateHz: 11.2 },
      desc: 'Himlens starkaste radiopulsar, cirka 11 000 år gammal. Ungefär vart tredje år "hickar" den till i en glitch och snurrar plötsligt en aning fortare.',
      real: true, source: 'Large, Vaughan & Mills 1968 (Molonglo 408 MHz); Dodson m.fl. 2003 (parallax)'
    },
    {
      id: 'hulse-taylor', name: 'Hulse–Taylor-pulsaren (PSR B1913+16)', type: 'pulsar',
      freq: 1408e6, bandwidthHz: 400e6, periodS: 0.05903,
      distanceLy: 21000, constellation: 'Örnen',
      existsLogT: [8.5, 14], color: '#b9a6ff',
      sound: { kind: 'pulse', rateHz: 16.94 },
      desc: 'En pulsar som kretsar runt en annan neutronstjärna på 7,75 timmar. Banan krymper precis så som Einsteins gravitationsvågor förutsäger – det gav Nobelpriset 1993.',
      real: true, source: 'Hulse & Taylor 1975; Weisberg, Nice & Taylor 2010'
    },
    {
      id: 'double-pulsar', name: 'Dubbelpulsaren (PSR J0737-3039A/B)', type: 'pulsar',
      freq: 820e6, bandwidthHz: 200e6, periodS: 0.0227,
      distanceLy: 2400, constellation: 'Akterskeppet',
      existsLogT: [8.5, 14], color: '#c58cff',
      sound: { kind: 'pulse', rateHz: 44.05 },
      desc: 'Det enda kända systemet där båda neutronstjärnorna setts som pulsarer: A snurrar på 22,7 ms, B på 2,77 s. De kretsar runt varandra på bara 2,45 timmar och smälter samman om cirka 85 miljoner år.',
      real: true, source: 'Burgay m.fl. 2003; Lyne m.fl. 2004; Kramer m.fl. 2021'
    },
    // ---------- MILLISEKUNDPULSARER ----------
    {
      id: 'psr-b1937-21', name: 'PSR B1937+21', type: 'millisecond-pulsar',
      freq: 2380e6, bandwidthHz: 400e6, periodS: 0.0015578,
      distanceLy: 11000, constellation: 'Räven',
      existsLogT: [9, 14], color: '#ffe27a',
      sound: { kind: 'hum', rateHz: 641.9 },
      desc: 'Den första millisekundpulsaren, hittad 1982. Snurrar 642 varv per sekund – så jämnt att den tävlar med atomur.',
      real: true, source: 'Backer m.fl. 1982 (Arecibo); Kaspi, Taylor & Ryba 1994'
    },
    {
      id: 'psr-j1748-2446ad', name: 'PSR J1748-2446ad', type: 'millisecond-pulsar',
      freq: 1950e6, bandwidthHz: 600e6, periodS: 0.00139595,
      distanceLy: 18000, constellation: 'Skytten',
      existsLogT: [9, 14], color: '#fff2a8',
      sound: { kind: 'hum', rateHz: 716.36 },
      desc: 'Den snabbast snurrande pulsar vi känner till: 716 varv per sekund. Ytan vid ekvatorn rusar fram med nästan en fjärdedel av ljusets hastighet. Bor i klothopen Terzan 5.',
      real: true, source: 'Hessels m.fl. 2006 (Science), Green Bank 2 GHz'
    },
    {
      id: 'psr-j0437-4715', name: 'PSR J0437-4715', type: 'millisecond-pulsar',
      freq: 436e6, bandwidthHz: 200e6, periodS: 0.005757,
      distanceLy: 510, constellation: 'Målaren',
      existsLogT: [9, 14], color: '#ffd36b',
      sound: { kind: 'hum', rateHz: 173.7 },
      desc: 'Den närmaste och ljusstarkaste millisekundpulsaren. Snurrar 174 varv per sekund i sällskap med en vit dvärg och används som kosmisk klocka i jakten på gravitationsvågor.',
      real: true, source: 'Johnston m.fl. 1993 (Parkes 436 MHz); Reardon m.fl. 2016'
    },
    {
      id: 'psr-b1257-12', name: 'PSR B1257+12 ("Lich")', type: 'millisecond-pulsar',
      freq: 430e6, bandwidthHz: 200e6, periodS: 0.006219,
      distanceLy: 2300, constellation: 'Jungfrun',
      existsLogT: [9, 14], color: '#ffc46b',
      sound: { kind: 'hum', rateHz: 160.8 },
      desc: 'Här hittades de första planeterna utanför solsystemet, 1992. Små rubbningar i pulsarens tickande avslöjade tre världar runt en död stjärna.',
      real: true, source: 'Wolszczan & Frail 1992 (Nature), Arecibo 430 MHz'
    },
    // ---------- MAGNETARER ----------
    {
      id: 'sgr-1935-2154', name: 'SGR 1935+2154', type: 'magnetar',
      freq: 600e6, bandwidthHz: 400e6, periodS: 3.245,
      distanceLy: 30000, constellation: 'Räven',
      existsLogT: [8.5, 14], color: '#ff5fd2',
      sound: { kind: 'burst', rateHz: 0.308 },
      desc: 'Magnetaren som den 28 april 2020 skickade ut en radioblixt lik en FRB – inifrån vår egen galax. Det första beviset för att magnetarer kan ligga bakom gåtan. Avståndet är osäkert.',
      real: true, source: 'CHIME/FRB Collab. 2020 (400–800 MHz); Bochenek m.fl. 2020 (STARE2, 1,4 GHz)'
    },
    {
      id: 'gleam-x-j1627', name: 'GLEAM-X J1627-52', type: 'magnetar',
      freq: 154e6, bandwidthHz: 150e6, periodS: 1091,
      distanceLy: 4200, constellation: 'Vinkelhaken',
      existsLogT: [8.5, 14], color: '#ff8ae0',
      sound: { kind: 'pulse', rateHz: 0.000917 },
      desc: 'Ett radiofyrtorn som blinkade en gång var 18:e minut i tre månader 2018 – och sedan tystnade. Ingen vet säkert vad det är; kanske en ultralångsam magnetar, kanske en vit dvärg.',
      real: true, source: 'Hurley-Walker m.fl. 2022 (Nature), Murchison Widefield Array 72–231 MHz'
    },
    // ---------- SNABBA RADIOBLIXTAR ----------
    {
      id: 'frb-20121102a', name: 'FRB 20121102A', type: 'frb',
      freq: 3e9, bandwidthHz: 1e9, periodS: null,
      distanceLy: 3e9, constellation: 'Kusken',
      existsLogT: [8.5, 14], color: '#ff9a3c',
      sound: { kind: 'burst', rateHz: 0.1 },
      desc: 'Den första radioblixten som upprepade sig. Millisekundkorta smällar från en dvärggalax cirka tre miljarder ljusår bort (z = 0,193), i skov som verkar återkomma ungefär var 157:e dag.',
      real: true, source: 'Spitler m.fl. 2014, 2016 (Arecibo); Chatterjee m.fl. 2017 (VLA 3 GHz); Rajwade m.fl. 2020'
    },
    {
      id: 'frb-20180916b', name: 'FRB 20180916B', type: 'frb',
      freq: 150e6, bandwidthHz: 80e6, periodS: null,
      distanceLy: 4.9e8, constellation: 'Cassiopeja',
      existsLogT: [8.5, 14], color: '#ffb347',
      sound: { kind: 'burst', rateHz: 0.2 },
      desc: 'Radioblixten med klocka: aktiv i några dagar, tyst resten, i en cykel på 16,35 dygn. Upptäckt av CHIME vid 400–800 MHz och senare hörd ända ner till 110 MHz.',
      real: true, source: 'CHIME/FRB Collab. 2020 (Nature); Marcote m.fl. 2020; Pleunis m.fl. 2021 (LOFAR)'
    },
    {
      id: 'frb-20200120e', name: 'FRB 20200120E (M81)', type: 'frb',
      freq: 1.4e9, bandwidthHz: 300e6, periodS: null,
      distanceLy: 1.2e7, constellation: 'Stora björnen',
      existsLogT: [8.5, 14], color: '#ffcf6e',
      sound: { kind: 'burst', rateHz: 0.3 },
      desc: 'Den närmaste kända radioblixten utanför Vintergatan, bara 12 miljoner ljusår bort. Den sitter i en uråldrig klothop vid galaxen M81 – en plats där ingen väntade sig något sådant.',
      real: true, source: 'Bhardwaj m.fl. 2021 (CHIME); Kirsten m.fl. 2022 (Nature, EVN 1,4 GHz)'
    },
    // ---------- SVARTA HÅL / AKTIVA KÄRNOR ----------
    {
      id: 'sgr-a-star', name: 'Sagittarius A*', type: 'agn',
      freq: 230e9, bandwidthHz: 8e9, periodS: null,
      distanceLy: 26700, constellation: 'Skytten',
      existsLogT: [8.6, 12], color: '#ff7a2f',
      sound: { kind: 'hiss', rateHz: 0 },
      desc: 'Vintergatans eget supermassiva svarta hål, drygt fyra miljoner solmassor. Upptäckt som radiokälla 1974 och fotograferat av Event Horizon Telescope 2022.',
      real: true, source: 'Balick & Brown 1974; EHT Collab. 2022 (230 GHz); GRAVITY Collab.'
    },
    {
      id: 'm87-star', name: 'M87* (Virgo A)', type: 'agn',
      freq: 86e9, bandwidthHz: 4e9, periodS: null,
      distanceLy: 5.5e7, constellation: 'Jungfrun',
      existsLogT: [8.6, 12], color: '#ff9440',
      sound: { kind: 'hiss', rateHz: 0 },
      desc: 'Det första svarta hål som avbildats (2019, vid 230 GHz): 6,5 miljarder solmassor. Vid 86 GHz syns både ringen och roten till en jetstråle som sträcker sig tusentals ljusår.',
      real: true, source: 'EHT Collab. 2019; Lu m.fl. 2023 (Nature, 86 GHz)'
    },
    {
      id: 'cygnus-a', name: 'Cygnus A (3C 405)', type: 'radio-galaxy',
      freq: 4.9e9, bandwidthHz: 2e9, periodS: null,
      distanceLy: 7.6e8, constellation: 'Svanen',
      existsLogT: [8.9, 11], color: '#ff6b6b',
      sound: { kind: 'hiss', rateHz: 0 },
      desc: 'En av himlens starkaste radiokällor trots att den ligger 760 miljoner ljusår bort. Två jetstrålar från ett svart hål blåser upp radiolober som tillsammans spänner över nästan en halv miljon ljusår.',
      real: true, source: 'Reber 1944; Perley, Dreher & Cowan 1984 (VLA 4,9 GHz); z = 0,0561'
    },
    {
      id: 'centaurus-a', name: 'Centaurus A (NGC 5128)', type: 'radio-galaxy',
      freq: 100e6, bandwidthHz: 80e6, periodS: null,
      distanceLy: 1.24e7, constellation: 'Kentauren',
      existsLogT: [8.9, 11], color: '#ff8370',
      sound: { kind: 'hiss', rateHz: 0 },
      desc: 'Den närmaste radiogalaxen. Dess radiolober täcker ungefär åtta grader av himlen – många fullmånar i rad – men är osynliga för ögat.',
      real: true, source: 'Bolton, Stanley & Slee 1949 (100 MHz); Harris m.fl. 2010 (avstånd 3,8 Mpc)'
    },
    {
      id: '3c-273', name: '3C 273', type: 'quasar',
      freq: 178e6, bandwidthHz: 100e6, periodS: null,
      distanceLy: 2.4e9, constellation: 'Jungfrun',
      existsLogT: [8.85, 10.3], color: '#6fa8ff',
      sound: { kind: 'hiss', rateHz: 0 },
      desc: 'Den första kvasaren som avslöjades. 1963 insåg Maarten Schmidt att den "stjärnan" hade rödförskjutning 0,158 – den låg miljarder ljusår bort och lyste starkare än hela galaxer.',
      real: true, source: 'Hazard m.fl. 1963; Schmidt 1963 (Nature); 3C-katalogen (178 MHz)'
    },
    // ---------- SUPERNOVAREST ----------
    {
      id: 'cassiopeia-a', name: 'Cassiopeia A', type: 'snr',
      freq: 1e9, bandwidthHz: 800e6, periodS: null,
      distanceLy: 11000, constellation: 'Cassiopeja',
      existsLogT: [8.3, 14], color: '#59ffa8',
      sound: { kind: 'hiss', rateHz: 0 },
      desc: 'Den starkaste radiokällan på himlen utanför solsystemet: ett expanderande skal efter en stjärna vars explosionsljus nådde jorden runt år 1680. Den bleknar med knappt en procent per år.',
      real: true, source: 'Ryle & Smith 1948; Baars m.fl. 1977 (ca 2700 Jy vid 1 GHz)'
    },
    // ---------- MASRAR ----------
    {
      id: 'orion-kl-maser', name: 'Orion KL – vattenmaser', type: 'maser',
      freq: 22.23508e9, bandwidthHz: 1e6, periodS: null,
      distanceLy: 1350, constellation: 'Orion',
      existsLogT: [8.7, 14], color: '#4dffd0',
      sound: { kind: 'hum', rateHz: 0 },
      desc: 'I Orionnebulosans stjärnfabrik förstärker vattenmolekyler mikrovågor till en naturlig laser på exakt 22,235 GHz. Ibland blossar den upp och blir tusentals gånger starkare.',
      real: true, source: 'Cheung m.fl. 1969; Menten m.fl. 2007 (avstånd 414 pc)'
    },
    {
      id: 'w49n-maser', name: 'W49N – vattenmaser', type: 'maser',
      freq: 22.23508e9, bandwidthHz: 3e7, periodS: null,
      distanceLy: 36000, constellation: 'Örnen',
      existsLogT: [8.7, 14], color: '#3de8ff',
      sound: { kind: 'hum', rateHz: 0 },
      desc: 'Vintergatans kraftfullaste vattenmaser, på andra sidan galaxen. Hundratals maserfläckar slungas ut från nyfödda jättestjärnor i hundratals kilometer per sekund.',
      real: true, source: 'Gwinn, Moran & Reid 1992; Zhang m.fl. 2013 (avstånd 11,1 kpc)'
    },
    {
      id: 'w3-oh-maser', name: 'W3(OH) – hydroxylmaser', type: 'maser',
      freq: 1665.4018e6, bandwidthHz: 3e4, periodS: null,
      distanceLy: 6400, constellation: 'Cassiopeja',
      existsLogT: [8.7, 14], color: '#66ffb0',
      sound: { kind: 'hum', rateHz: 0 },
      desc: 'När OH-masrar upptäcktes 1965 var linjerna så smala och starka att källan kallades "mysterium". Ligger nära vätelinjen – ett klassiskt villospår för den som letar konstgjorda signaler.',
      real: true, source: 'Weaver m.fl. 1965; Xu m.fl. 2006 (avstånd 1,95 kpc)'
    },
    {
      id: 'ngc-4258-megamaser', name: 'NGC 4258 (M106) – megamaser', type: 'maser',
      freq: 22.2001e9, bandwidthHz: 7e6, periodS: null,
      distanceLy: 2.47e7, constellation: 'Jakthundarna',
      existsLogT: [8.7, 14], color: '#2fffe0',
      sound: { kind: 'hum', rateHz: 0 },
      desc: 'Vattenmasrar i en skiva runt galaxens centrum rör sig i perfekta Keplerbanor – så vägdes ett svart hål på cirka 40 miljoner solmassor. Linjen är rödförskjuten 35 MHz från 22,235 GHz, och sidogrupper ligger ±1000 km/s därifrån.',
      real: true, source: 'Miyoshi m.fl. 1995 (Nature); Reid m.fl. 2019 (avstånd 7,58 Mpc)'
    },
    // ---------- SOLSYSTEMET ----------
    {
      id: 'sun-f107', name: 'Solen (10,7 cm-flödet)', type: 'star',
      freq: 2800e6, bandwidthHz: 100e6, periodS: null,
      distanceLy: 1.58e-5, constellation: null,
      existsLogT: [9.97, 10.28], color: '#ffd23f',
      sound: { kind: 'hiss', rateHz: 0 },
      desc: 'Solens brus vid 2800 MHz (10,7 cm våglängd) har mätts dagligen i Kanada sedan 1947 och är ett av de bästa måtten på solaktiviteten. Vid utbrott dränker den allt annat.',
      real: true, source: 'Covington 1947; Tapping 2013 (F10.7, DRAO Penticton)'
    },
    {
      id: 'jupiter-decametric', name: 'Jupiter – dekameterskurar', type: 'planet',
      freq: 22.2e6, bandwidthHz: 30e6, periodS: null,
      distanceLy: 8.2e-5, constellation: null,
      existsLogT: [9.97, 10.6], color: '#ffb26b',
      sound: { kind: 'crackle', rateHz: 20 },
      desc: 'Jupiter är en av himlens starkaste radiokällor mellan cirka 10 och 40 MHz. Skurarna styrs av månen Io, som driver en väldig elektrisk ström genom planetens magnetfält – det låter som vågor och smatter.',
      real: true, source: 'Burke & Franklin 1955 (22,2 MHz); Bigg 1964 (Io-styrningen)'
    },
    {
      id: 'saturn-skr', name: 'Saturnus – kilometerstrålning', type: 'planet',
      freq: 200e3, bandwidthHz: 1e6, periodS: null,
      distanceLy: 1.5e-4, constellation: null,
      existsLogT: [9.97, 10.6], color: '#e8d08a',
      sound: { kind: 'chirp', rateHz: 2 },
      desc: 'Saturnus norrsken sänder radio runt 100–400 kHz, upptäckt av Voyager 1 år 1980. Jordens jonosfär stoppar så låga frekvenser – den går bara att höra från rymden.',
      real: true, source: 'Kaiser m.fl. 1980 (Voyager); Cassini RPWS'
    }
  ],

  types: [
    {
      id: 'pulsar', name: 'Pulsar',
      desc: 'En snurrande neutronstjärna – en stjärnkärna tung som solen men stor som en stad. Radiostrålar från magnetpolerna sveper förbi oss som ljuset från en fyr.',
      howToRecognize: 'Regelbundna pulser över ett brett frekvensband. Låga frekvenser kommer fram något senare än höga (dispersion), perioden blir långsamt längre och pulserna bär inget meddelande – varje varv ser nästan likadant ut.'
    },
    {
      id: 'millisecond-pulsar', name: 'Millisekundpulsar',
      desc: 'En gammal pulsar som snurrats upp till hundratals varv per sekund av gas från en grannstjärna. Stabil som ett atomur.',
      howToRecognize: 'Så snabba pulser att de hörs som en ren ton. Ser misstänkt "teknisk" ut, men signalen är bredbandig, dispergerad och fullständigt enformig.'
    },
    {
      id: 'magnetar', name: 'Magnetar',
      desc: 'En neutronstjärna med universums starkaste magnetfält, upp till tusen biljoner gånger jordens. När skorpan spricker kommer våldsamma utbrott.',
      howToRecognize: 'Långsam rotation (sekunder eller mer) och nyckfulla utbrott: tyst i åratal, sedan plötsliga skurar. Oförutsägbart men utan mönster eller kodning.'
    },
    {
      id: 'frb', name: 'Snabb radioblixt (FRB)',
      desc: 'En millisekundkort radiosmäll från en annan galax som på ett ögonblick släpper ut lika mycket energi som solen gör på dagar. Ursprunget är inte helt löst; magnetarer är huvudmisstänkta.',
      howToRecognize: 'En enda kort, bredbandig smäll som sveper kraftigt från höga till låga frekvenser – ett tecken på att den färdats genom miljarder ljusår av tunn gas. Vissa upprepar sig, men aldrig med innehåll.'
    },
    {
      id: 'quasar', name: 'Kvasar',
      desc: 'Ett supermassivt svart hål som slukar gas så häftigt att omgivningen lyser starkare än hela galaxen. Vanligast när universum var ungt.',
      howToRecognize: 'Jämnt, bredbandigt brus utan rytm som flimrar långsamt över dagar till år. Kraftig rödförskjutning visar att den ligger miljarder ljusår bort.'
    },
    {
      id: 'radio-galaxy', name: 'Radiogalax',
      desc: 'En galax vars centrala svarta hål skjuter ut jetstrålar som blåser upp radiolober långt större än galaxen själv.',
      howToRecognize: 'Stadigt bredbandigt brus, starkast vid låga frekvenser, från ett utsträckt område på himlen – inte från en punkt. Ändras inte märkbart under en människas livstid.'
    },
    {
      id: 'agn', name: 'Aktiv galaxkärna / svart hål',
      desc: 'Het gas som virvlar närmast ett supermassivt svart hål i en galax centrum och strålar i radio och millimetervågor.',
      howToRecognize: 'Kompakt källa med brett, flackt spektrum som flimrar oregelbundet på minuter till månader. Inga linjer, ingen takt.'
    },
    {
      id: 'maser', name: 'Kosmisk maser',
      desc: 'Naturens egen mikrovågslaser: molekyler som vatten eller hydroxyl i gasmoln förstärker strålning på en exakt frekvens.',
      howToRecognize: 'Det svåraste villospåret – extremt smal och stark, precis som en sändare. Men frekvensen är alltid en känd molekyllinje (t.ex. 22,235 GHz eller 1665 MHz), och den bär ingen modulation.'
    },
    {
      id: 'snr', name: 'Supernovarest',
      desc: 'Det expanderande skalet efter en exploderad stjärna. Elektroner som virvlar i magnetfält ger synkrotronstrålning i tusentals år.',
      howToRecognize: 'Konstant, bredbandigt brus från ett utsträckt skal, starkare ju lägre frekvens. Bleknar sakta över årtionden.'
    },
    {
      id: 'star', name: 'Stjärna',
      desc: 'Stjärnors heta atmosfärer och magnetiska utbrott sänder radio. Solen är överlägset starkast för oss, bara för att den är så nära.',
      howToRecognize: 'Brus vars styrka följer stjärnans aktivitet: en lugn grundnivå plus plötsliga utbrott som driver i frekvens. Följer stjärnans rotation och fläckcykel, inte en klocka.'
    },
    {
      id: 'planet', name: 'Planet',
      desc: 'Planeter med magnetfält sänder radio när laddade partiklar spiralar ner mot polerna – samma process som skapar norrsken.',
      howToRecognize: 'Låga frekvenser med en skarp övre gräns som bestäms av magnetfältets styrka. Skurarna följer planetens rotation och månarnas lägen, och källan vandrar över himlen.'
    }
  ]
};
