/* HR_DATA.messages — "avkoda signalen"-pussel + faktabakgrund (kodex).
 *
 * {
 *   background: [ {id, title, text, real:true, source} ]   // verkliga fakta, svenska
 *   puzzles: [ {
 *     id, tier: 1|2|3,                  // svårighetsgrad
 *     type: 'pulses'|'sequence'|'bitmap'|'math'|'physics',
 *     title, prompt,                    // svenska, visas för spelaren
 *     options: [string], answer: index, // ALLA typer: tryck på ett av 3-4 alternativ
 *     explanation,                      // visas efter svar
 *     real: false,                      // pusslen är påhittade (men bygger på verkliga idéer)
 *
 *     seq: [number],                    // endast 'pulses'/'sequence': signalens innehåll.
 *                                       //   'pulses' = rita som pulsgrupper (3 = tre blipp)
 *                                       //   'sequence' = visa som tal
 *     bits: '0101…',                    // endast 'bitmap': längd = width*height (semiprimtal)
 *     width, height,                    //   rätt rutnät (båda primtal, olika). Rad för rad,
 *                                       //   vänster->höger, uppifrån och ned. '1' = tänd ruta.
 *     depicts                           //   vad bilden föreställer
 *   } ]
 * }
 * Bitmap-flöde: låt spelaren välja bredd bland delarna till bits.length
 * (width eller height) med ett reglage; rita bits med vald bredd. Bara rätt bredd ger en bild.
 * Därefter frågan "Vad visar bilden?" med options/answer.
 */
window.HR_DATA = window.HR_DATA || {};
(function () {
  // Bilder ritas som rader ('#' = 1, '.' = 0) och plattas ut till en bitsträng.
  function pic(rows) {
    return rows.join('').replace(/#/g, '1').replace(/\./g, '0');
  }

  var ARROW = [ // 5 x 7
    '..#..',
    '.###.',
    '#.#.#',
    '..#..',
    '..#..',
    '..#..',
    '..#..'
  ];
  var FIGURE = [ // 7 x 11
    '..###..',
    '..#.#..',
    '..###..',
    '...#...',
    '#######',
    '...#...',
    '...#...',
    '..#.#..',
    '.#...#.',
    '#.....#',
    '#.....#'
  ];
  var ATOM = [ // 13 x 11
    '....#####....',
    '..##.....##..',
    '.#.........#.',
    '#...........#',
    '#....###....#',
    '#....###....#',
    '#....###....#',
    '#...........#',
    '.#.........#.',
    '..##.....##..',
    '....#####....'
  ];
  var DNA = [ // 11 x 13
    '.#.......#.',
    '..#######..',
    '...#...#...',
    '.....#.....',
    '...#...#...',
    '..#######..',
    '.#.......#.',
    '..#######..',
    '...#...#...',
    '.....#.....',
    '...#...#...',
    '..#######..',
    '.#.......#.'
  ];
  var ROCKET = [ // 13 x 17
    '......#......',
    '.....###.....',
    '....#####....',
    '....#####....',
    '....##.##....',
    '....##.##....',
    '....#####....',
    '....#####....',
    '....#####....',
    '....#####....',
    '...#######...',
    '..#########..',
    '.###.###.###.',
    '.##..###..##.',
    '.....#.#.....',
    '....#.#.#....',
    '.....#.#.....'
  ];
  var SAUCER = [ // 17 x 13
    '.................',
    '......#####......',
    '.....#.....#.....',
    '....#.......#....',
    '..#############..',
    '##.##.##.##.##.##',
    '.###############.',
    '...###########...',
    '....#...#...#....',
    '...#....#....#...',
    '..#.....#.....#..',
    '.#......#......#.',
    '.................'
  ];
  var SYSTEM = [ // 19 x 17
    '...................',
    '...................',
    '###................',
    '####...............',
    '#####..............',
    '######.............',
    '######.......#.....',
    '#######............',
    '#######..#.#...##.#',
    '#######........##..',
    '######.............',
    '######.............',
    '#####..............',
    '####...............',
    '###................',
    '...................',
    '...................'
  ];

  window.HR_DATA.messages = {
    background: [
      {
        id: 'bg-drake-1961',
        title: 'Drakes testmeddelande',
        text: 'Efter det första SETI-mötet i Green Bank 1961 skickade Frank Drake ett brev med 551 nollor och ettor till kollegorna. 551 = 19 × 29, två primtal – lägger man bitarna i ett rutnät med 29 rader och 19 kolumner blir det en bild. Nästan ingen lyckades tolka den; Bernard Oliver var den som knäckte koden.',
        real: true,
        source: 'Frank Drake, 551-bitars testmeddelande (1961–62); Drake & Sobel, "Is Anyone Out There?" (1992)'
      },
      {
        id: 'bg-arecibo-1974',
        title: 'Arecibomeddelandet',
        text: 'Den 16 november 1974 sände Arecibo-teleskopet 1679 bitar mot stjärnhopen M13, cirka 25 000 ljusår bort. 1679 = 23 × 73. Med 23 kolumner och 73 rader syns talen 1–10, atomnumren för väte, kol, kväve, syre och fosfor, DNA-spiralen, en människa, solsystemet och teleskopet. Sändningen gick på 2380 MHz och tog knappt tre minuter.',
        real: true,
        source: 'Arecibo-meddelandet, 1974 (Drake, Sagan m.fl.); NAIC/Cornell'
      },
      {
        id: 'bg-why-primes',
        title: 'Varför primtal?',
        text: 'Pulsarer tickar jämnt och gasmoln brusar, men ingen känd naturlig process sänder ut primtalen 2, 3, 5, 7, 11 … i ordning. En sådan följd vore därför ett tydligt tecken på avsikt: "här finns någon som kan räkna". Samma idé används i Carl Sagans roman Kontakt.',
        real: true,
        source: 'Cocconi & Morrison, Nature 184 (1959); Carl Sagan, "Contact" (1985)'
      },
      {
        id: 'bg-semiprime',
        title: 'Varför semiprimtal?',
        text: 'Ett semiprimtal är produkten av exakt två primtal. Om ett meddelande har p × q bitar finns det bara ett sätt att lägga dem i en rektangel (plus den liggande varianten). Mottagaren provar de två bredderna – den ena ger brus, den andra en bild. Antalet bitar är alltså själva bruksanvisningen.',
        real: true,
        source: 'Principen bakom Drakes pictogram (1961) och Arecibomeddelandet (1974)'
      },
      {
        id: 'bg-lincos',
        title: 'Lincos – ett språk från noll',
        text: 'Matematikern Hans Freudenthal gav 1960 ut Lincos, ett konstgjort språk för radiokontakt. Det börjar med pulser som betyder tal, visar sedan exempel som "1 + 1 = 2" tills mottagaren förstår tecknen för plus och lika med, och bygger vidare mot tid, beteende och samtal – allt lärt ut genom exempel.',
        real: true,
        source: 'Hans Freudenthal, "Lincos: Design of a Language for Cosmic Intercourse, Part I" (1960)'
      },
      {
        id: 'bg-dutil-dumas',
        title: 'Cosmic Call och Dutil–Dumas-primern',
        text: 'Cosmic Call sändes 1999 och 2003 från 70-metersantennen i Jevpatorija mot närbelägna stjärnor. Kanadensarna Yvan Dutil och Stéphane Dumas ritade en "primer" på 23 sidor om 127 × 127 pixlar. Tecknen gjordes medvetet olika varandra så att de tål brus, och sidorna går från tal och räknesätt till kemi, fysik och biologi.',
        real: true,
        source: 'Dutil & Dumas, Cosmic Call 1999/2003 (Evpatoria Planetary Radar)'
      },
      {
        id: 'bg-hydrogen-line',
        title: 'Vätelinjen – en naturlig mötesplats',
        text: 'Neutralt väte strålar på 1420,4 MHz (21 cm våglängd). Väte är universums vanligaste ämne, så alla radioastronomer känner till frekvensen. Cocconi och Morrison föreslog 1959 att man skulle lyssna just där. Området mellan vätelinjen och OH-linjerna (ca 1420–1666 MHz) kallas "vattenhålet".',
        real: true,
        source: 'Cocconi & Morrison, "Searching for Interstellar Communications", Nature 184 (1959); Project Cyclops (1971)'
      },
      {
        id: 'bg-universal-language',
        title: 'Är matematik ett universellt språk?',
        text: 'Argumentet: 2 + 2 = 4 och vätets frekvens är desamma överallt, så tal och fysik är gemensam mark. Motargumenten: vår matematik kan vara formad av människans hjärna och sinnen, bilder förutsätter syn, och till och med forskare hade svårt att tolka Drakes testbild. Att förstå att något är ett meddelande är lättare än att förstå vad det säger.',
        real: true,
        source: 'D. Vakoch (red.), "Archaeology, Anthropology, and Interstellar Communication", NASA SP-2013-4413 (2014)'
      }
    ],

    puzzles: [
      /* ---------- TIER 1 ---------- */
      {
        id: 'pulses-count', tier: 1, type: 'pulses',
        title: 'Någon räknar',
        prompt: 'Signalen kommer i grupper av pulser. Hur många pulser har nästa grupp?',
        seq: [1, 2, 3, 4, 5],
        options: ['5', '6', '7', '10'], answer: 1,
        explanation: 'Signalen räknar uppåt: 1, 2, 3, 4, 5, 6. Att räkna i pulser är första steget i både Lincos och Arecibomeddelandet.',
        real: false
      },
      {
        id: 'pulses-primes', tier: 1, type: 'pulses',
        title: 'Primtalsfyren',
        prompt: 'Pulsgrupperna följer ett mönster som naturen inte gör själv. Vad kommer härnäst?',
        seq: [2, 3, 5, 7, 11],
        options: ['12', '13', '14', '15'], answer: 1,
        explanation: 'Det är primtalen: 2, 3, 5, 7, 11, 13. Inget känt naturfenomen sänder primtal i ordning – därför är de en klassisk "vi finns"-signal.',
        real: false
      },
      {
        id: 'seq-doubling', tier: 1, type: 'sequence',
        title: 'Dubbelt upp',
        prompt: 'Signalen innehåller en talföljd. Vilket tal kommer sedan?',
        seq: [1, 2, 4, 8, 16],
        options: ['20', '24', '32', '64'], answer: 2,
        explanation: 'Varje tal är dubbelt så stort som det förra: 32. Tvåpotenser är grunden för binära tal – nollor och ettor.',
        real: false
      },
      {
        id: 'seq-squares', tier: 1, type: 'sequence',
        title: 'Kvadraterna',
        prompt: 'Vilket tal fortsätter följden?',
        seq: [1, 4, 9, 16, 25],
        options: ['30', '36', '49', '50'], answer: 1,
        explanation: 'Det är kvadrattalen 1², 2², 3², 4², 5² – nästa är 6² = 36. Avsändaren visar att de kan multiplicera.',
        real: false
      },
      {
        id: 'math-not-prime', tier: 1, type: 'math',
        title: 'Falsk fyr',
        prompt: 'Fyra signaler påstår sig sända primtal. En av dem är brus. Vilket tal är INTE ett primtal?',
        options: ['7', '11', '9', '13'], answer: 2,
        explanation: '9 = 3 × 3 och är alltså inget primtal. Ett primtal går bara att dela med 1 och sig självt.',
        real: false
      },
      {
        id: 'physics-hydrogen-count', tier: 1, type: 'physics',
        title: 'Det enklaste ämnet',
        prompt: 'Signalen ligger på vätets frekvens och upprepar ett enda tal: antalet protoner i en väteatom. Vilket tal?',
        options: ['1', '2', '6', '8'], answer: 0,
        explanation: 'Väte har 1 proton och 1 elektron. Arecibomeddelandet listar atomnummer på samma sätt, med väte = 1 först.',
        real: false
      },
      {
        id: 'bitmap-arrow', tier: 1, type: 'bitmap',
        title: '35 bitar',
        prompt: 'Signalen har 35 bitar. 35 = 5 × 7. Prova bredderna tills en bild syns. Vad visar den?',
        bits: pic(ARROW), width: 5, height: 7,
        depicts: 'En pil som pekar uppåt',
        options: ['En pil', 'En ring', 'Ett kors', 'En människa'], answer: 0,
        explanation: 'Med bredden 5 blir bitarna en pil. Eftersom 35 bara kan delas som 5 × 7 finns det bara två rutnät att prova.',
        real: false
      },
      {
        id: 'bitmap-figure', tier: 1, type: 'bitmap',
        title: 'Avsändaren',
        prompt: 'Signalen har 77 bitar. 77 = 7 × 11. Hitta rätt bredd. Vad visar bilden?',
        bits: pic(FIGURE), width: 7, height: 11,
        depicts: 'En figur med huvud, två armar och två ben',
        options: ['En raket', 'En figur med armar och ben', 'En stjärna med planeter', 'En pil'], answer: 1,
        explanation: 'En varelse med huvud, armar och ben. Arecibomeddelandet innehåller en liknande streckgubbe som visar hur människan ser ut.',
        real: false
      },

      /* ---------- TIER 2 ---------- */
      {
        id: 'seq-fibonacci', tier: 2, type: 'sequence',
        title: 'Summan av två',
        prompt: 'Vilket tal kommer sedan?',
        seq: [1, 1, 2, 3, 5, 8, 13],
        options: ['18', '20', '21', '26'], answer: 2,
        explanation: 'Varje tal är summan av de två föregående: 8 + 13 = 21. Det är Fibonaccis talföljd – ett bevis på att avsändaren kan addera.',
        real: false
      },
      {
        id: 'seq-triangular', tier: 2, type: 'sequence',
        title: 'Växande steg',
        prompt: 'Stegen mellan talen växer. Vilket tal kommer sedan?',
        seq: [1, 3, 6, 10, 15],
        options: ['18', '20', '21', '25'], answer: 2,
        explanation: 'Stegen är +2, +3, +4, +5 och sedan +6: 15 + 6 = 21. Det är triangeltalen, 1 + 2 + 3 + …',
        real: false
      },
      {
        id: 'math-binary', tier: 2, type: 'math',
        title: 'Nollor och ettor',
        prompt: 'Signalen visar: 1 = 1, 10 = 2, 11 = 3, 100 = 4, 101 = 5. Vad betyder 110?',
        options: ['6', '7', '8', '110'], answer: 0,
        explanation: 'Det är binära tal: 110 = 4 + 2 + 0 = 6. Arecibomeddelandet börjar just med talen 1–10 skrivna binärt.',
        real: false
      },
      {
        id: 'math-lincos-plus', tier: 2, type: 'math',
        title: 'Ett okänt tecken',
        prompt: 'Signalen lär ut ett tecken med exempel:  •• ◊ ••• = •••••   och   ••• ◊ • = ••••   och   • ◊ • = ••.  Vad betyder ◊?',
        options: ['Minus', 'Plus', 'Gånger', 'Större än'], answer: 1,
        explanation: '2 ◊ 3 = 5, 3 ◊ 1 = 4, 1 ◊ 1 = 2 – bara plus stämmer på alla tre. Så lär Lincos ut sina tecken: genom många exempel.',
        real: false
      },
      {
        id: 'math-pi-ratio', tier: 2, type: 'math',
        title: 'Två bärvågor',
        prompt: 'Signalens två frekvenser har förhållandet 3,14159… Vad pekar avsändaren på?',
        options: ['Antalet dagar på ett år', 'En cirkels omkrets delad med diametern', 'Ljusets hastighet', 'Ett primtal'], answer: 1,
        explanation: 'Talet är π: omkretsen delad med diametern är samma för alla cirklar i hela universum.',
        real: false
      },
      {
        id: 'math-arecibo-grid', tier: 2, type: 'math',
        title: '1679 bitar',
        prompt: 'Meddelandet har exakt 1679 bitar. Vilket rutnät går det att lägga dem i?',
        options: ['31 × 53', '37 × 47', '23 × 73', '41 × 41'], answer: 2,
        explanation: '23 × 73 = 1679, och både 23 och 73 är primtal. Det är precis samma antal bitar som i Arecibomeddelandet från 1974.',
        real: false
      },
      {
        id: 'physics-21cm', tier: 2, type: 'physics',
        title: 'Vätets våglängd',
        prompt: 'Signalen ligger på 1420,4 MHz, vätets egen frekvens. Vilken våglängd har den radiovågen?',
        options: ['Cirka 21 mm', 'Cirka 21 cm', 'Cirka 21 m', 'Cirka 21 km'], answer: 1,
        explanation: 'Ljusets hastighet delad med 1420,4 MHz ger 21,1 cm. "21-centimeterslinjen" används för att kartlägga vätgasen i Vintergatan.',
        real: false
      },
      {
        id: 'bitmap-atom', tier: 2, type: 'bitmap',
        title: '143 bitar',
        prompt: 'Signalen har 143 bitar. 143 = 11 × 13. Hitta rätt bredd. Vad visar bilden?',
        bits: pic(ATOM), width: 13, height: 11,
        depicts: 'En atom: en kärna i mitten med en bana runt',
        options: ['En pil', 'En DNA-spiral', 'En kärna med en ring runt', 'En raket'], answer: 2,
        explanation: 'En klump i mitten och en ring runt: en kärna med en elektronbana, som väte. Det enklaste ämnet är en naturlig startpunkt.',
        real: false
      },
      {
        id: 'bitmap-dna', tier: 2, type: 'bitmap',
        title: 'Livets stege',
        prompt: 'Även den här signalen har 143 bitar – men rätt bredd är inte densamma som förra gången. Vad visar bilden?',
        bits: pic(DNA), width: 11, height: 13,
        depicts: 'En tvinnad stege, som en DNA-spiral',
        options: ['En tvinnad stege (spiral)', 'En ring med en prick', 'En pil', 'En figur med armar och ben'], answer: 0,
        explanation: 'Två trådar som korsar varandra med pinnar emellan – en dubbelspiral. Arecibomeddelandet ritar människans DNA på samma sätt.',
        real: false
      },
      {
        id: 'bitmap-rocket', tier: 2, type: 'bitmap',
        title: '221 bitar',
        prompt: 'Signalen har 221 bitar. 221 = 13 × 17. Hitta rätt bredd. Vad visar bilden?',
        bits: pic(ROCKET), width: 13, height: 17,
        depicts: 'En raket med fönster, fenor och eldsflamma',
        options: ['En figur med armar och ben', 'En stjärna med planeter', 'En ring', 'En raket'], answer: 3,
        explanation: 'En spetsig kropp med fenor och eld under: en farkost. Avsändaren visar att de kan lämna sin planet.',
        real: false
      },

      /* ---------- TIER 3 ---------- */
      {
        id: 'seq-semiprimes', tier: 3, type: 'sequence',
        title: 'Produkter av två',
        prompt: 'Varje tal i följden är två primtal gånger varandra. Vilket tal kommer sedan?',
        seq: [4, 6, 9, 10, 14, 15],
        options: ['16', '18', '20', '21'], answer: 3,
        explanation: 'Semiprimtalen: 2×2, 2×3, 3×3, 2×5, 2×7, 3×5 och sedan 3×7 = 21. (16, 18 och 20 har fler än två primfaktorer.) Semiprimtal används som bitantal i bildmeddelanden.',
        real: false
      },
      {
        id: 'seq-life-elements', tier: 3, type: 'sequence',
        title: 'Fem tal',
        prompt: 'Signalen upprepar fem tal. Vad beskriver de?',
        seq: [1, 6, 7, 8, 15],
        options: ['De fem första primtalen', 'Atomnumren för väte, kol, kväve, syre och fosfor', 'Planeternas avstånd från stjärnan', 'Antal månar per planet'], answer: 1,
        explanation: 'H = 1, C = 6, N = 7, O = 8, P = 15: byggstenarna i DNA. Exakt de fem atomnumren står i Arecibomeddelandet.',
        real: false
      },
      {
        id: 'math-base-six', tier: 3, type: 'math',
        title: 'Hur räknar de?',
        prompt: 'Avsändaren räknar: 1, 2, 3, 4, 5, 10, 11, 12, 13, 14, 15, 20 … Vilken talbas använder de?',
        options: ['Bas 5', 'Bas 6', 'Bas 8', 'Bas 10'], answer: 1,
        explanation: 'Efter 5 kommer "10", så de har sex siffror (0–5): bas 6. Kanske har de sex fingrar? Vi använder bas 10 för att vi har tio.',
        real: false
      },
      {
        id: 'physics-pi-hydrogen', tier: 3, type: 'physics',
        title: 'En omöjlig frekvens',
        prompt: 'Signalen ligger på 4462,3 MHz. Vätelinjen ligger på 1420,4 MHz. Vad har avsändaren multiplicerat vätets frekvens med?',
        options: ['2', '3', 'π (3,1416…)', 'e (2,7183…)'], answer: 2,
        explanation: '1420,4 MHz × π ≈ 4462,3 MHz. Ingen naturlig källa sänder där, så frekvensen själv säger "det här är konstgjort". SETI-forskare har på riktigt letat på π gånger vätelinjen.',
        real: false
      },
      {
        id: 'physics-fine-structure', tier: 3, type: 'physics',
        title: 'Talet 137',
        prompt: 'Signalen upprepar talet 137,036 – ett rent tal utan enhet. Vilken naturkonstant är det?',
        options: ['Ljusets hastighet i km/s', 'Protonens massa delad med elektronens', 'Ett delat med finstrukturkonstanten (1/α)', 'Universums ålder i miljarder år'], answer: 2,
        explanation: '1/α ≈ 137,036 styr hur starkt ljus och laddade partiklar påverkar varandra. Talet saknar enhet, så det blir detsamma oavsett om man mäter i meter eller i alien-enheter.',
        real: false
      },
      {
        id: 'physics-mass-ratio', tier: 3, type: 'physics',
        title: 'Tung och lätt',
        prompt: 'Signalen visar en väteatom och sedan talet 1836. Vad betyder talet?',
        options: ['Protonen är 1836 gånger tyngre än elektronen', 'Vätets frekvens i MHz', 'Antalet atomer i en vattendroppe', 'Vätets kokpunkt i grader'], answer: 0,
        explanation: 'Protonens massa är cirka 1836 gånger elektronens. Också ett tal utan enhet – en fingervisning om att avsändaren förstår atomen.',
        real: false
      },
      {
        id: 'bitmap-saucer', tier: 3, type: 'bitmap',
        title: 'Samma 221 bitar?',
        prompt: 'Signalen har 221 bitar = 13 × 17. Hitta rätt bredd. Vad visar bilden?',
        bits: pic(SAUCER), width: 17, height: 13,
        depicts: 'En skivformad farkost med kupol, fönsterrad och tre strålar under',
        options: ['En DNA-spiral', 'En skivformad farkost med kupol', 'En atom', 'En pil'], answer: 1,
        explanation: 'En platt skiva med kupol ovanpå och strålar under: en farkost. Lägg märke till att bredden här är 17, inte 13 – bitantalet ger två möjligheter, bilden avgör.',
        real: false
      },
      {
        id: 'bitmap-system', tier: 3, type: 'bitmap',
        title: '323 bitar',
        prompt: 'Signalen har 323 bitar. 323 = 17 × 19. Hitta rätt bredd. Vad visar bilden?',
        bits: pic(SYSTEM), width: 19, height: 17,
        depicts: 'Ett solsystem: en stor stjärna till vänster och fem planeter på rad, där den tredje är upplyft',
        options: ['En raket som lyfter', 'En figur med armar och ben', 'En stjärna med planeter – en av dem utmärkt', 'En atom med en elektron'], answer: 2,
        explanation: 'En stor stjärna och en rad planeter, där den tredje är flyttad ur raden: "här bor vi". Arecibomeddelandet markerar jorden på precis samma sätt.',
        real: false
      }
    ]
  };
})();
