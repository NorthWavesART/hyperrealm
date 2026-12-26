/* HR_DATA.seti — SETI-historien som "ekon" spelaren kan ratta in.
 *
 * Schema:
 *   events[]   { id, name, year, freq, bandwidthHz, durationS, target, distanceLy,
 *                status, desc, explanation, real, source }
 *       freq         Hz, eller null om händelsen inte är en radiofrekvens-händelse
 *       bandwidthHz  Hz eller null (okänd / ej meningsfull)
 *       durationS    sekunder eller null
 *       distanceLy   ljusår eller null
 *       status       'unexplained' | 'explained' | 'transmitted' | 'ongoing' | 'debunked'
 *                    ('transmitted' = något mänskligheten själv skickade ut)
 *   projects[] { id, name, years, desc, bandHz:[fMin,fMax]|null, real, source }
 *   arecibo    { freq, bits, cols, rows, bitRate, durationS, powerW, shiftHz, year,
 *                target, distanceLy, sections:[{name, desc}] }  (sections i ordning uppifrån och ner)
 *   concepts[] { id, title, text, real }
 *   H_LINE_HZ  vätelinjens frekvens (Hz), bekvämlighetskonstant
 * All text på svenska. Alla frekvenser i Hz. real:true = etablerad vetenskap/historia.
 */
window.HR_DATA = window.HR_DATA || {};
window.HR_DATA.seti = {
  H_LINE_HZ: 1420.40575e6,

  events: [
    { id: 'radio-silence-mars-1924', name: 'Radiotystnad för Mars', year: 1924, freq: null, bandwidthHz: null, durationS: null,
      target: 'Mars (i opposition)', distanceLy: null, status: 'explained',
      desc: 'I augusti 1924, när Mars stod ovanligt nära, bad USA:s flotta sina stationer att tystna fem minuter varje timme och lyssna efter marsianer.',
      explanation: 'Inget annat än jordiskt brus och störningar hördes.', real: true,
      source: 'National Radio Silence Day, 21–23 aug 1924 (D. P. Todd, US Navy)' },

    { id: 'project-ozma', name: 'Projekt Ozma', year: 1960, freq: 1420.40575e6, bandwidthHz: 100, durationS: null,
      target: 'Tau Ceti och Epsilon Eridani', distanceLy: 11.9, status: 'explained',
      desc: 'Frank Drake riktar 26-metersteleskopet i Green Bank mot två solliknande grannstjärnor och lyssnar på vätelinjen. Den första moderna SETI-sökningen.',
      explanation: 'Cirka 150 timmars lyssnande gav ingenting – utom ett falsklarm från ett hemligt militärflygplan. Tau Ceti ligger 11,9 ljusår bort, Epsilon Eridani 10,5.', real: true,
      source: 'Drake 1961, Physics Today; NRAO Green Bank' },

    { id: 'cp1919-lgm1', name: 'CP 1919 – "LGM-1"', year: 1967, freq: 81.5e6, bandwidthHz: null, durationS: null,
      target: 'Stjärnbilden Räven (Vulpecula)', distanceLy: null, status: 'explained',
      desc: 'Jocelyn Bell hittar "lite ludd" på skrivarremsan: en puls var 1,3373:e sekund, exakt som ett urverk. Halvt på skämt döps källan till LGM-1 – Little Green Men.',
      explanation: 'Den första pulsaren: en snabbt roterande neutronstjärna vars radiostråle sveper förbi jorden som en fyr. Idag kallad PSR B1919+21.', real: true,
      periodS: 1.3373,
      source: 'Hewish, Bell m.fl. 1968, Nature 217, 709' },

    { id: 'pioneer-plaque', name: 'Pioneer-plaketten', year: 1972, freq: null, bandwidthHz: null, durationS: null,
      target: 'Ut ur solsystemet (Pioneer 10 ungefär mot Aldebaran)', distanceLy: null, status: 'transmitted',
      desc: 'En guldanodiserad aluminiumplatta på Pioneer 10 och 11: en man och en kvinna, vår plats bland 14 pulsarer och väteatomens 21 cm-övergång som måttstock.',
      explanation: 'Mänsklighetens första fysiska visitkort till stjärnorna, ritat av Carl Sagan, Frank Drake och Linda Salzman Sagan.', real: true,
      source: 'Sagan, Salzman Sagan & Drake 1972, Science 175, 881' },

    { id: 'arecibo-message', name: 'Arecibomeddelandet', year: 1974, freq: 2380e6, bandwidthHz: 10, durationS: 168,
      target: 'Klotformiga stjärnhopen M13 i Herkules', distanceLy: 25000, status: 'transmitted',
      desc: '1 679 bitar, sända en enda gång den 16 november 1974. 1 679 = 23 × 73, två primtal – ordna bitarna i ett rutnät och en bild träder fram.',
      explanation: 'En demonstration av vad tekniken klarade snarare än ett seriöst kontaktförsök. Svaret kan tidigast komma om cirka 50 000 år.', real: true,
      source: 'The Staff at the NAIC 1975, Icarus 26, 462' },

    { id: 'wow-signal', name: 'Wow!-signalen', year: 1977, freq: 1420.4556e6, bandwidthHz: 10000, durationS: 72,
      target: 'Skytten, nära Chi Sagittarii', distanceLy: null, status: 'unexplained',
      desc: 'Den 15 augusti 1977 fångar Big Ear en stark, smalbandig signal intill vätelinjen. Jerry Ehman ringar in koden 6EQUJ5 på utskriften och skriver "Wow!" i marginalen.',
      explanation: 'Aldrig återfunnen trots många försök. De 72 sekunderna är precis den tid en fast punkt på himlen tar att passera teleskopets lob. En nyare hypotes är ett vätemoln som kortvarigt lyste upp av en magnetar – men gåtan är olöst.', real: true,
      code: '6EQUJ5', bandwidthIsUpperLimit: true, altFreq: 1420.356e6,
      source: 'Ehman, Ohio State Univ. Radio Observatory; frekvensen anges som 1420,4556 MHz (Ehman) eller 1420,356 MHz (Kraus)' },

    { id: 'voyager-golden-record', name: 'Voyagers guldskiva', year: 1977, freq: null, bandwidthHz: null, durationS: null,
      target: 'Interstellära rymden', distanceLy: null, status: 'transmitted',
      desc: 'Två förgyllda kopparskivor med 115 bilder, hälsningar på 55 språk, ljud från jorden och 90 minuter musik – från Bach till Chuck Berry.',
      explanation: 'En flaskpost i den kosmiska oceanen. Voyager 1 lämnade heliosfären 2012 och viskar fortfarande hem på X-bandet (ca 8,4 GHz) med omkring 20 watt.', real: true,
      downlinkHz: 8.4e9,
      source: 'NASA/JPL Voyager; Sagan m.fl. 1978, Murmurs of Earth' },

    { id: 'perytons', name: 'Perytonerna i Parkes', year: 1998, freq: 1.4e9, bandwidthHz: null, durationS: 0.25,
      target: 'Parkes-teleskopet, Australien (hela himlen på en gång)', distanceLy: 0, status: 'explained',
      desc: 'Mystiska radioskurar vid 1,4 GHz som liknade signaler från djupa rymden – men som märkligt nog helst dök upp vid lunchtid.',
      explanation: 'År 2015 fälldes boven: observatoriets mikrovågsugn. När luckan öppnades i förtid läckte magnetronen (2,4 GHz) en skur som även syntes vid 1,4 GHz.', real: true,
      sourceFreqHz: 2.4e9,
      source: 'Petroff m.fl. 2015, MNRAS 451, 3933' },

    { id: 'cosmic-call', name: 'Cosmic Call', year: 1999, freq: 5.01e9, bandwidthHz: null, durationS: null,
      target: 'Ett antal solliknande stjärnor inom cirka 70 ljusår', distanceLy: null, status: 'transmitted',
      desc: 'Från 70-metersantennen i Jevpatorija på Krim sänds 1999 och 2003 ett matematiskt "lexikon" och hälsningar från allmänheten mot närbelägna stjärnor.',
      explanation: 'Avsiktliga meddelanden (METI) med 150 kW sändareffekt. De första når sina mål under 2030-talet och framåt.', real: true,
      source: 'Zaitsev, IRE RAS; Jevpatorija RT-70 planetradar' },

    { id: 'lorimer-burst', name: 'Lorimerskuren', year: 2001, freq: 1.4e9, bandwidthHz: null, durationS: 0.005,
      target: 'Nära Lilla magellanska molnet på himlen, men långt bortom det', distanceLy: null, status: 'unexplained',
      desc: 'En enda våldsam radioblixt på mindre än fem millisekunder, inspelad i Parkes 2001 men upptäckt i arkivet först 2007. Den första snabba radioblixten (FRB).',
      explanation: 'Lågfrekvenserna kom efter högfrekvenserna – signalen hade färdats genom miljarder ljusår av tunn gas. Naturligt ursprung, troligen en magnetar, men just den här blixten har aldrig upprepats.', real: true,
      foundYear: 2007,
      source: 'Lorimer m.fl. 2007, Science 318, 777 (FRB 010724)' },

    { id: 'shgb02-14a', name: 'SHGb02+14a', year: 2003, freq: 1420e6, bandwidthHz: null, durationS: 60,
      target: 'Mellan Fiskarna och Väduren – ingen stjärna inom 1 000 ljusår', distanceLy: null, status: 'explained',
      desc: 'SETI@home:s mest omtalade kandidat: en svag signal nära 1420 MHz som fångades tre gånger från samma tomma fläck på himlen, totalt ungefär en minut.',
      explanation: 'Frekvensen drev orimligt fort (8–37 Hz/s) och började varje gång om från samma värde. Sannolikt slump, brus eller en egenhet i Arecibos mottagare – aldrig bekräftad.', real: true,
      source: 'SETI@home / UC Berkeley, omobservation vid Arecibo mars 2003' },

    { id: 'frb-121102', name: 'FRB 121102 – den första repeteraren', year: 2012, freq: 1.4e9, bandwidthHz: null, durationS: 0.003,
      target: 'Dvärggalax i stjärnbilden Kusken', distanceLy: 3e9, status: 'ongoing',
      desc: 'En radioblixt som vägrade vara en engångshändelse. Arecibo såg den 2012, och 2015 kom den tillbaka – gång på gång, från en liten galax tre miljarder ljusår bort.',
      explanation: 'Att källan upprepas betyder att den överlever sina utbrott. Troligen en ung, extremt magnetisk neutronstjärna i en våldsam omgivning. Aktiviteten kommer i cykler om cirka 157 dygn.', real: true,
      source: 'Spitler m.fl. 2014 & 2016 (Nature 531, 202); Chatterjee m.fl. 2017' },

    { id: 'hd-164595', name: 'Signalen från HD 164595', year: 2015, freq: 11e9, bandwidthHz: null, durationS: null,
      target: 'HD 164595, solliknande stjärna i Herkules', distanceLy: 94, status: 'debunked',
      desc: 'Ryska RATAN-600 registrerar en kort signaltopp vid 11 GHz från en sollik stjärna med en känd planet. Ett år senare exploderar nyheten i medierna.',
      explanation: 'Uppföljningar hörde ingenting. Det ryska teamet konstaterade själva att signalen hade jordiskt ursprung, troligen en satellit.', real: true,
      source: 'RATAN-600 / Specialastrofysikaliska observatoriet (SAO RAS) 2016' },

    { id: 'tabbys-star', name: 'Tabbys stjärna (KIC 8462852)', year: 2015, freq: null, bandwidthHz: null, durationS: null,
      target: 'Stjärnbilden Svanen', distanceLy: 1470, status: 'explained',
      desc: 'Keplerteleskopet ser en stjärna tappa upp till 22 % av sitt ljus i oregelbundna dippar. Ingen planet är så stor – kunde det vara en megastruktur under bygge?',
      explanation: 'Dipparna är djupare i blått än i rött ljus. Det pekar på fint stoft, inte ogenomskinliga byggen. Radiosökningar hittade ingenting.', real: true,
      source: 'Boyajian m.fl. 2016 (MNRAS 457, 3988) & 2018 (ApJL 853, L8)' },

    { id: 'oumuamua', name: '1I/ʻOumuamua', year: 2017, freq: null, bandwidthHz: null, durationS: null,
      target: 'Genom solsystemet, på väg ut igen', distanceLy: null, status: 'unexplained',
      desc: 'Den första kända besökaren från en annan stjärna: avlång eller platt, tumlande och svagt accelererande utan synlig kometsvans. Namnet är hawaiiska för "spanare".',
      explanation: 'Sannolikt ett naturligt objekt – kanske ett isfragment som gasar av osynligt – men exakt vad är omdiskuterat. Breakthrough Listen lyssnade med Green Bank-teleskopet och hörde ingen sändare.', real: true,
      source: 'Meech m.fl. 2017, Nature 552, 378; Micheli m.fl. 2018, Nature 559, 223' },

    { id: 'blc1', name: 'BLC1 – Breakthrough Listen Candidate 1', year: 2019, freq: 982.002e6, bandwidthHz: null, durationS: null,
      target: 'Proxima Centauri, vår närmaste stjärna', distanceLy: 4.24, status: 'explained',
      desc: 'Våren 2019 fångar Parkes en nålsmal ton vid 982,002 MHz som bara syns när teleskopet pekar mot Proxima Centauri. Den driver långsamt i frekvens – precis som en sändare på en planet borde.',
      explanation: 'Ett års detektivarbete visade att tonen var en blandningsprodukt från jordisk elektronik – ovanligt lömsk radiostörning, inte en hälsning från Proxima b.', real: true,
      source: 'Smith m.fl. 2021 & Sheikh m.fl. 2021, Nature Astronomy 5' },

    { id: 'frb-200428', name: 'FRB 200428 – blixten från Vintergatan', year: 2020, freq: 1.4e9, bandwidthHz: null, durationS: 0.001,
      target: 'Magnetaren SGR 1935+2154 i Räven', distanceLy: 30000, status: 'explained',
      desc: 'Den 28 april 2020 smäller en radioblixt av i vår egen galax, samtidigt som en känd magnetar får ett röntgenutbrott. Rykande pistol.',
      explanation: 'Första beviset för att magnetarer – neutronstjärnor med gigantiska magnetfält – kan skapa snabba radioblixtar.', real: true,
      source: 'CHIME/FRB Collaboration 2020 & Bochenek m.fl. 2020, Nature 587' }
  ],

  projects: [
    { id: 'ozma', name: 'Projekt Ozma', years: '1960',
      desc: 'Frank Drakes pionjärsökning i Green Bank, West Virginia. En enda kanal på 100 Hz svepte över 400 kHz kring vätelinjen. Uppkallat efter prinsessan i landet Oz.',
      bandHz: [1420.2e6, 1420.6e6], real: true, source: 'NRAO; Drake 1961' },
    { id: 'big-ear', name: 'Big Ear', years: '1963–1998',
      desc: 'Ohio State-universitetets platta jätteteleskop, stort som tre fotbollsplaner. Lät jordens rotation svepa himlen och lyssnade efter SETI-signaler 1973–1995 i 50 kanaler om 10 kHz. Revs för att ge plats åt en golfbana.',
      bandHz: [1420.15e6, 1420.65e6], real: true, source: 'Ohio State University Radio Observatory (Kraus, Dixon)' },
    { id: 'arecibo-observatory', name: 'Areciboobservatoriet', years: '1963–2020',
      desc: 'Den 305 meter breda skålen i en sänka på Puerto Rico: världens största teleskop i över femtio år, planetradar och SETI-arbetshäst. Rasade samman den 1 december 2020.',
      bandHz: [300e6, 10e9], real: true, source: 'NAIC / NSF' },
    { id: 'serendip', name: 'SERENDIP', years: '1979–',
      desc: 'Berkeleys "snålskjuts-SETI": en extra mottagare som lyssnar dit astronomerna ändå råkar peka teleskopet. SERENDIP IV på Arecibo följde 168 miljoner kanaler över 100 MHz.',
      bandHz: [1370e6, 1470e6], real: true, source: 'UC Berkeley SETI Research Center' },
    { id: 'meta-beta', name: 'META och BETA', years: '1985–1999',
      desc: 'Paul Horowitz megakanalsökningar med Harvards 26-metersteleskop, delvis bekostade av Steven Spielberg. META hade 8,4 miljoner kanaler; BETA täckte hela "vattenhålet".',
      bandHz: [1400e6, 1720e6], real: true, source: 'Horowitz & Sagan 1993, ApJ 415, 218; The Planetary Society' },
    { id: 'nasa-hrms', name: 'NASA HRMS', years: '1992–1993',
      desc: 'NASA:s stora satsning, High Resolution Microwave Survey, startade på 500-årsdagen av Columbus landstigning. Kongressen drog in pengarna efter knappt ett år.',
      bandHz: [1e9, 10e9], real: true, source: 'NASA Ames / JPL' },
    { id: 'phoenix', name: 'Projekt Phoenix', years: '1995–2004',
      desc: 'SETI-institutet reste sig ur askan efter NASA:s nedlagda program och granskade omkring 800 stjärnor inom 200 ljusår, hertz för hertz, med Parkes, Green Bank och Arecibo. Inget fynd.',
      bandHz: [1200e6, 3000e6], real: true, source: 'SETI Institute (Tarter, Backus m.fl.)' },
    { id: 'seti-at-home', name: 'SETI@home', years: '1999–2020',
      desc: 'Miljontals hemdatorer världen över tuggade Arecibodata som skärmsläckare – ett 2,5 MHz brett band kring vätelinjen. Ett av historiens största distribuerade beräkningsprojekt.',
      bandHz: [1418.75e6, 1421.25e6], real: true, source: 'UC Berkeley Space Sciences Laboratory' },
    { id: 'ata', name: 'Allen Telescope Array', years: '2007–',
      desc: '42 parabolantenner på 6,1 meter i Hat Creek, Kalifornien – det första radioteleskopet byggt med SETI som huvuduppgift, uppkallat efter finansiären Paul Allen.',
      bandHz: [0.5e9, 11.2e9], real: true, source: 'SETI Institute' },
    { id: 'breakthrough-listen', name: 'Breakthrough Listen', years: '2015–',
      desc: 'Jurij Milners tioåriga satsning på 100 miljoner dollar, lanserad tillsammans med Stephen Hawking. Lyssnar på en miljon stjärnor och hundra galaxer med Green Bank, Parkes och MeerKAT.',
      bandHz: [1e9, 12e9], real: true, source: 'Breakthrough Initiatives; UC Berkeley SETI Research Center' },
    { id: 'fast', name: 'FAST – Himmelsögat', years: '2016–',
      desc: 'Kinas 500 meter breda teleskop i en karstsänka i Guizhou, världens största enskilda skål. SETI hör till dess uttalade vetenskapliga mål.',
      bandHz: [70e6, 3e9], real: true, source: 'National Astronomical Observatories of China (NAOC)' }
  ],

  arecibo: {
    freq: 2380e6,
    bits: 1679, cols: 23, rows: 73,
    bitRate: 10,            // bitar per sekund
    durationS: 168,         // 1679 bitar / 10 bit/s
    shiftHz: 10,            // frekvensskift mellan "0" och "1"
    powerW: 450e3,          // sändareffekt (vanligen angiven siffra)
    wavelengthM: 0.126,     // meddelandets egen längdenhet
    year: 1974,
    target: 'M13',
    distanceLy: 25000,
    real: true,
    source: 'The Staff at the NAIC 1975, Icarus 26, 462 (Drake, Sagan m.fl.)',
    sections: [
      { name: 'Talen 1–10', desc: 'Överst står talen ett till tio i binär form – nyckeln till att läsa resten.' },
      { name: 'Livets grundämnen', desc: 'Atomnumren 1, 6, 7, 8 och 15: väte, kol, kväve, syre och fosfor – byggstenarna i DNA.' },
      { name: 'Nukleotiderna', desc: 'Kemiska formler för sockret, fosfaten och de fyra baserna som DNA-molekylen byggs av.' },
      { name: 'Dubbelspiralen', desc: 'DNA:s dubbelhelix, virad kring ett tal: antalet baspar i människans arvsmassa enligt 1974 års uppskattning (cirka 4,3 miljarder).' },
      { name: 'Människan', desc: 'En streckfigur, flankerad av vår längd (14 våglängder ≈ 1,76 m) och jordens befolkning 1974: omkring 4,3 miljarder.' },
      { name: 'Solsystemet', desc: 'Solen och nio planeter på rad. Den tredje är förskjuten mot människofiguren: här bor vi.' },
      { name: 'Teleskopet', desc: 'Areciboskålen som sände meddelandet, och dess diameter: 2 430 våglängder ≈ 306 meter.' }
    ]
  },

  concepts: [
    { id: 'why-1420', title: 'Varför 1420 MHz?', real: true,
      text: 'Neutralt väte, universums vanligaste ämne, strålar vid 1420,40575 MHz (våglängd 21,1 cm) när elektronens spinn slår om. Varje radioastronom i galaxen känner till den linjen. Cocconi och Morrison föreslog 1959 att det är den naturliga mötesplatsen på radioskalan.' },
    { id: 'water-hole', title: 'Vattenhålet', real: true,
      text: 'Mellan vätets linje (H, 1420 MHz) och hydroxylens linjer (OH, 1612–1720 MHz) ligger ett av radiohimlens tystaste band. H + OH = vatten. "Var ska vi mötas, om inte vid vattenhålet?" frågade Bernard Oliver 1971.' },
    { id: 'microwave-window', title: 'Mikrovågsfönstret', real: true,
      text: 'Mellan ungefär 1 och 10 GHz är himlen som tystast: under det brusar Vintergatans synkrotronstrålning, över det brusar atmosfärens vatten och syre. Här når en sändare längst per watt.' },
    { id: 'narrowband', title: 'Smalbandigt mot bredbandigt', real: true,
      text: 'Naturen sänder brett: även de skarpaste kosmiska masrarna är hundratals hertz breda. En signal som bara är några få hertz bred kräver, så vitt vi vet, en konstruerad sändare. Därför delar SETI upp bandet i miljarder kanaler på omkring 1 Hz.' },
    { id: 'drift-rate', title: 'Dopplerdrift', real: true,
      text: 'En sändare på en roterande planet i bana kring en stjärna accelererar i förhållande till oss, så tonen glider i frekvens. Bara jordens rotation ger upp till cirka 0,16 Hz/s vid 1420 MHz. En ton som driver lagom är intressant – en som står blickstilla kommer nästan säkert från vår egen mark.' },
    { id: 'dispersion', title: 'Dispersion', real: true,
      text: 'Fria elektroner i rymden bromsar låga frekvenser mer än höga, med en fördröjning proportionell mot 1/f². En kort puls anländer därför som ett fallande svep. Ju större svep, desto mer gas – och desto längre väg – har signalen färdats.' },
    { id: 'rfi', title: 'Radiostörningar (RFI)', real: true,
      text: 'Mobiler, satelliter, radar, flygplan och mikrovågsugnar: nästan alla "kandidater" är vi själva. Testet är att flytta teleskopet. En äkta himmelssignal försvinner när man pekar bort och kommer tillbaka när man pekar dit igen; en störning struntar i vart skålen tittar.' },
    { id: 'technosignature', title: 'Teknosignatur', real: true,
      text: 'Varje mätbart spår av teknik: radiosändningar, laserpulser, spillvärme från megastrukturer, industrigaser i en atmosfär. Begreppet myntades av Jill Tarter 2007 som motsvarighet till biosignaturer, spåren av liv.' },
    { id: 'rio-scale', title: 'Rioskalan', real: true,
      text: 'En skala från 0 (ingen betydelse) till 10 (extraordinär) för hur viktig en påstådd upptäckt av utomjordisk intelligens är – en Richterskala för kontakt. Den väger följderna om det är sant mot hur trovärdigt det är. Föreslagen av Iván Almár och Jill Tarter i Rio de Janeiro år 2000.' },
    { id: 'drake-equation', title: 'Drakes ekvation', real: true,
      text: 'N = R* · fp · ne · fl · fi · fc · L. Frank Drakes formel från 1961 för antalet civilisationer i Vintergatan som vi skulle kunna höra. De första faktorerna är astronomi vi numera kan mäta; den sista, L – hur länge en civilisation sänder – är den stora okända.' },
    { id: 'fermi-paradox', title: 'Fermis paradox', real: true,
      text: '"Var är alla?" undrade fysikern Enrico Fermi över en lunch i Los Alamos 1950. Galaxen är över tio miljarder år gammal och kunde ha koloniserats många gånger om – ändå ser och hör vi ingen.' },
    { id: 'kardashev-scale', title: 'Kardasjevskalan', real: true,
      text: 'Nikolaj Kardasjev sorterade 1964 civilisationer efter energiförbrukning: typ I använder en hel planets effekt, typ II en hel stjärnas (cirka 4 × 10^26 W för solen), typ III en hel galax. Mänskligheten har inte nått typ I.' },
    { id: 'dyson-sphere', title: 'Dysonsfär', real: true,
      text: 'Freeman Dyson påpekade 1960 att en civilisation som fångar det mesta av sin stjärnas ljus ändå måste stråla ut spillvärmen. Leta alltså efter stjärnor som lyser svagt i synligt ljus men starkt i infrarött.' }
  ]
};
