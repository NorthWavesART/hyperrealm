/* HYPERREALM — data/tech.js  ->  window.HR_DATA.tech
 * Byggsystemets data: resurser, ritningar (verktyg, drönare, robotar, svärmar, skepp, moduler,
 * flottor, alienteknik), enhetskommandon och formationer. All spelartext på svenska.
 * real:true = finns/har byggts · real:'theory' = fysikaliskt tänkbart, obyggt · real:false = påhittat.
 *
 * SCHEMA
 *  resources[]   {id, name, unit, desc, color, rarity 1..5, real, source, foundOn:[tags],
 *                 places:[ids ur targets.solarSystem/exoplanets där den passar — valfri]}
 *                tags: 'rocky','ice','desert','gas','asteroid','city','station','alien','blackhole','hyper'
 *  start         {resources:{id:antal}, blueprints:[kända från start], units:{blueprintId:antal redan byggda}}
 *  categories[]  {id:'tool'|'drone'|'robot'|'swarm'|'ship'|'module'|'fleet'|'alien', name, desc, icon (kort text)}
 *  blueprints[]  {id, category, name, desc, tier 1..5, cost:{resourceId:antal}, buildSeconds 3..30,
 *                 requires:[...], stats:{...}, look:{shape,sizeM,color,glow,parts[]}, role, real, basis}
 *    requires    blueprint-id  = spelaren har byggt minst en sådan (start.units räknas)
 *                'contact:<art-id ur civs.species>' · 'rep:<fraktion>:<nivå>' (fraktioner här: greys, mantis,
 *                nordics) · 'visit:<tag eller plats-id>' · 'mission:<id>'  — tolkas milt av byggmodulen.
 *    stats       speed (m/s till fots/drönare, km/s för skepp), cargo (enheter), scanRange (m; skepp: km),
 *                mineRate (enheter/minut), hull, firepower (endast försvar), swarmSize, crew, range (ljusår,
 *                0 = lokal), tunerBonus (0.1 = +10 % känslighet), hyperBonus, growPerMin (svärm som växer själv)
 *  unitCommands[] {id, name, desc, roles:[roller som kan utföra det]}
 *  formations[]   {id, name, desc}
 *  balance       {antaganden bakom kostnaderna}
 *  fn.canAfford(inv, bp) -> bool      inv = {id:antal} | {resources:{...}} | objekt med get(id)
 *  fn.missing(inv, bp)   -> {resourceId: brist}  (tomt objekt = råd)
 *  fn.totalCost(bp, n)   -> {resourceId: antal}  för n stycken
 *  fn.blueprint(id), fn.resource(id), fn.parseReq(str) -> {kind:'blueprint'|'contact'|'rep'|'visit'|'mission', id, level}
 */
window.HR_DATA = window.HR_DATA || {};
(function () {
  function bp(id, category, tier, name, desc, cost, buildSeconds, requires, stats, look, role, real, basis) {
    return { id: id, category: category, name: name, desc: desc, tier: tier, cost: cost, buildSeconds: buildSeconds,
      requires: requires, stats: stats, look: look, role: role, real: real, basis: basis };
  }
  function lk(shape, sizeM, color, glow, parts) { return { shape: shape, sizeM: sizeM, color: color, glow: glow, parts: parts }; }

  var tech = {
    resources: [
      { id: 'iron-nickel', name: 'Järn-nickel', unit: 'kg', color: '#9aa3ad', rarity: 1, real: true,
        desc: 'Grundmetallen i nästan allt du bygger: skrov, balkar och ramar.',
        source: 'Metallrika asteroider består till stor del av järn och nickel. NASA:s sond Psyche (uppskjuten 2023) är på väg till en sådan.',
        foundOn: ['asteroid', 'rocky', 'desert'], places: ['mars'] },
      { id: 'silicon', name: 'Kisel', unit: 'kg', color: '#6f7f9c', rarity: 1, real: true,
        desc: 'Blir elektronik, solceller och glas.',
        source: 'Silikater – kisel bundet till syre – utgör det mesta av stenplaneters skorpa.',
        foundOn: ['rocky', 'desert', 'asteroid'], places: ['mars', 'earth'] },
      { id: 'water-ice', name: 'Vattenis', unit: 'kg', color: '#bfe8ff', rarity: 1, real: true,
        desc: 'Dricksvatten, kylning och – uppdelat i väte och syre – raketbränsle.',
        source: 'Is finns i ständigt skuggade kratrar vid månens poler (LCROSS 2009), i Mars polarkalotter och som skal på Europa och Enceladus.',
        foundOn: ['ice', 'asteroid', 'rocky'], places: ['europa', 'enceladus', 'mars'] },
      { id: 'carbon', name: 'Kol', unit: 'kg', color: '#4a4f57', rarity: 1, real: true,
        desc: 'Kolfiber, plaster och smörjmedel. Lätt och starkt.',
        source: 'Kolrika asteroider (C-typ) är den vanligaste asteroidtypen. Titan har sjöar av flytande metan och etan.',
        foundOn: ['asteroid', 'ice', 'rocky'], places: ['titan'] },
      { id: 'copper', name: 'Koppar', unit: 'kg', color: '#d9824a', rarity: 2, real: true,
        desc: 'Ledningar, spolar och motorlindningar.',
        source: 'En av de bästa elektriska ledarna. Bryts på jorden ur malm; i rymden finns den utspädd i metallrika kroppar.',
        foundOn: ['rocky', 'asteroid', 'city'], places: ['earth', 'mars'] },
      { id: 'titanium', name: 'Titan (metall)', unit: 'kg', color: '#c9d2dc', rarity: 2, real: true,
        desc: 'Lätt, stark och värmetålig metall för skepp och rustning. Inte att förväxla med månen Titan.',
        source: 'Mineralet ilmenit i månens mörka lavaslätter innehåller titan. Används i dagens flygplan och rymdfarkoster.',
        foundOn: ['rocky', 'desert', 'asteroid'], places: ['mars'] },
      { id: 'rare-earths', name: 'Sällsynta jordartsmetaller', unit: 'kg', color: '#b58cff', rarity: 3, real: true,
        desc: 'Starka magneter, lasrar och sensorer kräver dem.',
        source: '17 grundämnen, bland dem neodym som ger de starkaste permanentmagneterna. Vissa månbergarter (KREEP) är rika på dem.',
        foundOn: ['rocky', 'desert', 'asteroid'], places: ['mars'] },
      { id: 'deuterium', name: 'Deuterium', unit: 'kg', color: '#66d9ff', rarity: 3, real: true,
        desc: 'Tungt väte. Bränsle till fusionsdrivna skepp.',
        source: 'Ungefär en väteatom av 6 400 i havsvatten är deuterium. Fusion med deuterium görs i experiment, men ger ännu inget kraftverk.',
        foundOn: ['ice', 'gas', 'station'], places: ['europa', 'enceladus', 'jupiter'] },
      { id: 'helium-3', name: 'Helium-3', unit: 'kg', color: '#ffe38a', rarity: 4, real: true,
        desc: 'Sällsynt lätt helium. Driver de renaste fusionsreaktorerna i spelet.',
        source: 'Solvinden har planterat små mängder i månens ytgrus, och gasjättarnas atmosfärer innehåller mycket mer. Fusion med helium-3 är ännu inte bemästrad.',
        foundOn: ['gas', 'rocky', 'station'], places: ['jupiter', 'saturn'] },
      { id: 'data-core', name: 'Datakärna', unit: 'st', color: '#5cffc8', rarity: 3, real: false,
        desc: 'Bärgat minne ur vrak och övergivna stationer. Behövs till smarta maskiner.',
        source: 'Påhittad spelresurs. Verklig förebild: gamla sonder som Voyager bär fortfarande sina data och sina guldskivor.',
        foundOn: ['station', 'city', 'alien', 'asteroid'], places: ['voyager-1'] },
      { id: 'antimatter', name: 'Antimateria', unit: 'mg', color: '#ff5cf0', rarity: 5, real: 'theory',
        desc: 'Förintas mot vanlig materia och blir ren energi. Du hanterar milligram i magnetflaskor.',
        source: 'Antimateria finns och tillverkas vid CERN, men bara i försvinnande små mängder – långt under ett mikrogram totalt. Som bränsle är den teori.',
        foundOn: ['blackhole', 'station', 'alien'] },
      { id: 'exotic-matter', name: 'Exotisk materia', unit: 'g', color: '#8a7dff', rarity: 5, real: 'theory',
        desc: 'Materia med negativ energitäthet. Håller maskhål öppna och matar hyperdriften.',
        source: 'Krävs i ekvationerna för maskhål och warpbubblor, men ingen har hittat eller tillverkat den. I spelet är den påhittad.',
        foundOn: ['hyper', 'blackhole', 'alien'] },
      { id: 'signal-crystal', name: 'Signalkristall', unit: 'st', color: '#2ad4a0', rarity: 4, real: false,
        desc: 'Främmande material som svänger i takt med radiosignaler. Kärnan i all alienteknik du bygger.',
        source: 'Helt påhittad för spelet. Ingen utomjordisk teknik har någonsin hittats.',
        foundOn: ['alien', 'hyper'] },
      { id: 'credits', name: 'Krediter', unit: 'kr', color: '#ffd23f', rarity: 1, real: false,
        desc: 'Handelsvalutan på stationer och i städer. Får du för uppdrag, fynd och sålda resurser.',
        source: 'Påhittad spelvaluta.',
        foundOn: ['city', 'station', 'alien'] }
    ],

    start: {
      resources: { 'iron-nickel': 30, 'silicon': 16, 'copper': 8, 'carbon': 10, 'water-ice': 6, 'credits': 150 },
      blueprints: ['gruvlaser', 'spanardronare'],
      units: { 'gruvlaser': 1 }
    },

    balance: {
      note: 'Gruvlasern ger ca 30 enheter/minut av vanliga resurser. Första drönaren går att bygga direkt ur startlagret, skytteln efter ca 15 minuter, flaggskeppet är ett långtidsmål.',
      baseMinePerMin: 30
    },

    categories: [
      { id: 'tool', name: 'Verktyg', icon: 'VRK', desc: 'Det du bär i händerna och på dräkten.' },
      { id: 'drone', name: 'Drönare', icon: 'DRN', desc: 'Små flygande hjälpredor som spanar, bryter och lagar.' },
      { id: 'robot', name: 'Robotar', icon: 'ROB', desc: 'Maskiner som går, rullar och klättrar bredvid dig.' },
      { id: 'swarm', name: 'Svärmar', icon: 'SVR', desc: 'Många små enheter som arbetar som en.' },
      { id: 'ship', name: 'Skepp', icon: 'SKP', desc: 'Farkoster som flyger själva eller i din flotta.' },
      { id: 'module', name: 'Skeppsmoduler', icon: 'MOD', desc: 'Uppgraderingar till ditt eget skepp Lyssnaren.' },
      { id: 'fleet', name: 'Flotta', icon: 'FLT', desc: 'Teknik som får många skepp att fungera ihop.' },
      { id: 'alien', name: 'Alienteknik', icon: 'ALN', desc: 'Farkoster byggda med kunskap från dem du fått kontakt med. Allt här är påhittat.' }
    ],

    blueprints: [
      // ───── VERKTYG ─────
      bp('gruvlaser', 'tool', 1, 'Gruvlaser', 'Handhållen laser som bränner loss malm ur berg och is. Sikta på en fyndighet och håll in.',
        { 'iron-nickel': 10, 'silicon': 6, 'copper': 4 }, 4, [],
        { mineRate: 30, range: 0, scanRange: 12 }, lk('needle', 0.6, '#8b949e', '#ff7a3a', ['lens', 'grip']), 'miner', true,
        'Marsbilen Curiosity förångar sten med laser (ChemCam) för att analysera den. Att bryta malm så är ännu inte gjort.'),
      bp('skanner', 'tool', 1, 'Handskanner', 'Visar vilka resurser som finns i marken omkring dig och märker ut dem.',
        { 'silicon': 14, 'copper': 8, 'iron-nickel': 6 }, 5, ['gruvlaser'],
        { scanRange: 60 }, lk('cube', 0.25, '#3b4656', '#4fb3ff', ['dish', 'screen']), 'science', true,
        'Spektrometrar som läser av bergarters sammansättning finns på dagens marsbilar.'),
      bp('fabrikatorn', 'tool', 1, 'Fabrikatorn', 'Byggverktyget. Skriver ut delar lager för lager och låser upp större byggen i verkstaden.',
        { 'iron-nickel': 30, 'silicon': 18, 'copper': 10, 'carbon': 8 }, 8, ['gruvlaser'],
        { buildSpeed: 1.25 }, lk('wedge', 0.5, '#d0d6dd', '#ffd23f', ['nozzle', 'grip', 'spool']), 'builder', true,
        '3D-skrivare har använts på rymdstationen ISS sedan 2014.'),
      bp('jetpack', 'tool', 2, 'Jetpack', 'Gasdysor på ryggen. Ger längre hopp på planeter och fri manövrering ute på skrovet.',
        { 'titanium': 14, 'carbon': 20, 'copper': 10, 'water-ice': 20 }, 8, ['fabrikatorn'],
        { speed: 9, jumpBoost: 2.5, fuel: 40 }, lk('cube', 0.7, '#e6e9ee', '#66d9ff', ['thrusters:4', 'tank']), 'scout', true,
        'Astronauten Bruce McCandless flög fritt från rymdfärjan med ryggenheten MMU 1984.'),
      bp('oversattare', 'tool', 2, 'Översättaren', 'Öronsnäcka som tolkar främmande språk. Ju mer du lyssnar på en art, desto bättre blir den.',
        { 'silicon': 30, 'rare-earths': 6, 'copper': 12, 'data-core': 1 }, 10, ['skanner'],
        { languages: 3, learnRate: 1 }, lk('orb', 0.05, '#f4f0ff', '#b48cff', ['antenna']), 'companion', 'theory',
        'Maskinöversättning mellan människospråk finns. Ett helt okänt språk utan gemensam nyckel är ett olöst problem.'),
      bp('plasmaklinga', 'tool', 3, 'Plasmaklinga', 'En klinga av instängd, glödande plasma. Skär genom skrovplåt och låsta dörrar – och ser väldigt bra ut i mörker.',
        { 'titanium': 20, 'rare-earths': 14, 'copper': 20, 'deuterium': 6, 'credits': 300 }, 14, ['fabrikatorn', 'visit:city'],
        { cut: 5, firepower: 2, reachM: 1.1 }, lk('needle', 1.2, '#2b2b33', '#5cf2ff', ['blade', 'hilt', 'emitter']), 'guard', false,
        'Plasmaskärare finns i verkstäder, men en fri klinga av plasma som håller formen är påhittad.'),

      // ───── DRÖNARE ─────
      bp('spanardronare', 'drone', 1, 'Spanardrönare', 'Liten drönare som flyger i förväg och märker ut resurser och intressanta platser.',
        { 'iron-nickel': 18, 'silicon': 10, 'copper': 5 }, 6, [],
        { speed: 14, scanRange: 150, hull: 10, range: 0 }, lk('quad', 0.5, '#dfe5ec', '#4fb3ff', ['rotors', 'eye']), 'scout', true,
        'Helikoptern Ingenuity gjorde 2021 den första motordrivna flygningen på en annan planet, Mars.'),
      bp('foljeoga', 'drone', 1, 'Följeöga', 'Svävande kamera som följer dig, lyser upp mörka gångar och låter dig se dig själv utifrån.',
        { 'silicon': 14, 'copper': 6, 'carbon': 6 }, 5, ['spanardronare'],
        { speed: 8, scanRange: 40, hull: 6, light: 1 }, lk('orb', 0.2, '#f2f4f7', '#ffe38a', ['eye', 'lamp']), 'companion', true,
        'Japans kameraboll Int-Ball har svävat runt och filmat inne i rymdstationen ISS sedan 2017.'),
      bp('gruvdronare', 'drone', 2, 'Gruvdrönare', 'Bryter på egen hand den fyndighet du pekar ut och flyger hem med lasten.',
        { 'iron-nickel': 40, 'silicon': 16, 'copper': 14, 'carbon': 10 }, 9, ['spanardronare', 'skanner'],
        { speed: 7, cargo: 40, mineRate: 20, hull: 22 }, lk('quad', 0.9, '#c98a3a', '#ff7a3a', ['rotors', 'claw', 'lens']), 'miner', 'theory',
        'Sonden OSIRIS-REx hämtade prover från asteroiden Bennu 2020. Gruvdrift i rymden är ännu bara planer.'),
      bp('reladronare', 'drone', 2, 'Relädrönare', 'Hänger kvar högt upp och skickar din radio vidare, så att du når skeppet bakom berg och horisont.',
        { 'silicon': 26, 'copper': 16, 'carbon': 10, 'rare-earths': 3 }, 9, ['skanner'],
        { speed: 10, scanRange: 400, relayRange: 2000, tunerBonus: 0.05, hull: 10 }, lk('disc', 0.8, '#cfd8e3', '#2ad4a0', ['dish', 'antenna', 'solar-panel']), 'relay', true,
        'Sonder i bana runt Mars skickar vidare marsbilarnas data till jorden.'),
      bp('reparationsdronare', 'drone', 2, 'Reparationsdrönare', 'Svetsar och lappar skrov och maskiner. Lagar ditt skepp medan du gör annat.',
        { 'iron-nickel': 30, 'titanium': 10, 'copper': 14, 'silicon': 14 }, 10, ['fabrikatorn'],
        { speed: 6, repairRate: 4, hull: 18 }, lk('orb', 0.45, '#ffd23f', '#ffffff', ['claw', 'welder', 'thrusters:4']), 'builder', 'theory',
        'NASA:s Astrobee-robotar flyger fritt inne i ISS sedan 2019. Reparationer på egen hand är nästa steg.'),
      bp('kryobot', 'drone', 3, 'Kryobot', 'Smälter sig ner genom is och simmar i det som finns under. Hämtar deuterium och prover ur dolda hav.',
        { 'titanium': 30, 'copper': 20, 'rare-earths': 8, 'deuterium': 4 }, 14, ['gruvdronare', 'visit:ice'],
        { speed: 2, cargo: 30, mineRate: 14, scanRange: 200, hull: 40 }, lk('needle', 1.8, '#e8f6ff', '#ff8c3a', ['heat-tip', 'tether', 'eye']), 'harvester', 'theory',
        'Smältsonder, kryobotar, har föreslagits för att nå havet under Europas istäcke. Ingen har ännu skickats.'),

      // ───── ROBOTAR ─────
      bp('arbetare', 'robot', 2, 'Arbetsrobot', 'Tvåbent robot som bär, bygger och bemannar verkstaden. Behövs för allt som är större än en drönare.',
        { 'iron-nickel': 60, 'silicon': 30, 'copper': 20, 'carbon': 20 }, 12, ['fabrikatorn'],
        { speed: 3.5, cargo: 60, buildSpeed: 1.5, hull: 40 }, lk('biped', 1.8, '#d9dde3', '#ffd23f', ['hands', 'eye', 'backpack']), 'builder', true,
        'Människolika roboten Robonaut 2 kom till rymdstationen ISS 2011.'),
      bp('bandlastare', 'robot', 2, 'Bandlastare', 'Larvfotsvagn som följer dig och bär tunga laster över sten och sand.',
        { 'iron-nickel': 80, 'carbon': 30, 'copper': 16, 'titanium': 10 }, 12, ['gruvdronare'],
        { speed: 3, cargo: 300, hull: 70 }, lk('tracked', 2.2, '#8a7a4a', '#ff8c3a', ['tracks', 'bin', 'lamp']), 'carrier', true,
        'Larvband och stora hjul bär redan forskningsrobotar över svår terräng på jorden.'),
      bp('vaktrobot', 'robot', 3, 'Vaktrobot', 'Står vakt vid landningsplatsen och skyddar dig och dina maskiner med en sköld och en bedövande puls.',
        { 'titanium': 50, 'iron-nickel': 60, 'rare-earths': 12, 'copper': 24 }, 15, ['arbetare'],
        { speed: 4, hull: 120, firepower: 6, scanRange: 80 }, lk('biped', 2.1, '#3b4656', '#ff2a2a', ['shield-arm', 'eye', 'antenna']), 'guard', false,
        'Påhittad. Skölden och pulsen är till för försvar – roboten anfaller aldrig först.'),
      bp('kompanjon', 'robot', 3, 'Kompanjonen', 'En pratglad liten robot som följer dig, minns vad ni sett och förklarar fynden med egna ord.',
        { 'silicon': 50, 'copper': 20, 'rare-earths': 10, 'data-core': 2, 'carbon': 20 }, 16, ['arbetare', 'oversattare'],
        { speed: 4.5, scanRange: 50, talk: 1, hull: 25 }, lk('orb', 0.6, '#f2f4f7', '#5cffc8', ['eye', 'antenna', 'legs:2']), 'companion', true,
        'Den talande assistenten CIMON, en svävande boll med ansikte på skärm, testades på ISS 2018.'),
      bp('klatterspindel', 'robot', 3, 'Klätterspindel', 'Sexbent robot med magnetfötter. Går på skrovets utsida och på lodräta väggar, lagar och monterar moduler.',
        { 'titanium': 40, 'iron-nickel': 40, 'rare-earths': 10, 'copper': 20 }, 14, ['reparationsdronare'],
        { speed: 2.5, repairRate: 8, hull: 50, climb: 1 }, lk('spider', 1.4, '#c9d2dc', '#66d9ff', ['legs:6', 'claw', 'welder']), 'builder', 'theory',
        'Robotarmen Canadarm2 "går" längs ISS utsida genom att flytta sig mellan fästpunkter.'),

      // ───── SVÄRMAR ─────
      bp('mikrosvarm', 'swarm', 2, 'Mikrosvärm (50)', 'Femtio tumstora enheter som sprider ut sig och kartlägger ett helt område på en gång.',
        { 'silicon': 50, 'copper': 20, 'carbon': 20, 'iron-nickel': 20 }, 12, ['spanardronare', 'fabrikatorn'],
        { swarmSize: 50, speed: 10, scanRange: 500, hull: 1 }, lk('tetra', 0.05, '#e6e9ee', '#4fb3ff', ['rotors']), 'scout', true,
        'Svärmrobotik finns: 2014 fick forskare vid Harvard 1 024 små Kilobots att forma mönster tillsammans.'),
      bp('skordesvarm', 'swarm', 3, 'Skördesvärm (200)', 'Tvåhundra små brytare som äter sig igenom en asteroid eller ett malmfält och bär hem smulorna.',
        { 'iron-nickel': 160, 'silicon': 90, 'copper': 50, 'titanium': 20, 'rare-earths': 8 }, 18, ['mikrosvarm', 'gruvdronare'],
        { swarmSize: 200, speed: 6, mineRate: 90, cargo: 400, hull: 2 }, lk('tetra', 0.12, '#c98a3a', '#ff7a3a', ['claw', 'thrusters:4']), 'harvester', 'theory',
        'Bygger på verklig svärmrobotik, men ingen svärm har ännu brutit något i rymden.'),
      bp('sensornat', 'swarm', 3, 'Sensornät', 'Hundratals små antenner som sprider ut sig runt skeppet och lyssnar som en enda jättelik mottagare.',
        { 'silicon': 120, 'copper': 60, 'rare-earths': 16, 'carbon': 30 }, 18, ['mikrosvarm', 'reladronare'],
        { swarmSize: 300, tunerBonus: 0.35, scanRange: 5000, hull: 1 }, lk('cube', 0.1, '#cfe8ff', '#2ad4a0', ['antenna', 'solar-panel']), 'relay', true,
        'Radioteleskop som VLA och LOFAR kopplar ihop många antenner till en. Små satelliter i kubformat (CubeSats) är standard sedan 1999.'),
      bp('von-neumann-svarm', 'swarm', 5, 'Von Neumann-svärm', 'Maskiner som bygger kopior av sig själva av det de bryter. Svärmen växer sakta på egen hand – håll koll på den.',
        { 'iron-nickel': 400, 'silicon': 300, 'rare-earths': 60, 'titanium': 80, 'data-core': 6, 'helium-3': 10 }, 28, ['skordesvarm', 'arbetare', 'mission:svarmens-regler'],
        { swarmSize: 100, growPerMin: 4, maxSize: 2000, mineRate: 60, speed: 5, hull: 2 }, lk('tetra', 0.2, '#b8c4d0', '#00e5ff', ['claw', 'nozzle', 'thrusters:4']), 'harvester', 'theory',
        'Matematikern John von Neumann beskrev självkopierande maskiner på 1940-talet. Ingen har byggt en.'),

      // ───── SKEPP ─────
      bp('skyttel', 'ship', 2, 'Skyttel', 'Ditt första egna småskepp. Tar dig och lite last mellan Lyssnaren och ytan, eller flyger ärenden själv.',
        { 'iron-nickel': 220, 'titanium': 40, 'silicon': 80, 'copper': 40, 'carbon': 60, 'water-ice': 30 }, 20, ['fabrikatorn', 'arbetare'],
        { speed: 12, cargo: 200, hull: 150, crew: 2, range: 0 }, lk('wedge', 9, '#d9dde3', '#66d9ff', ['thrusters:4', 'cockpit', 'landing-legs']), 'carrier', true,
        'Små farkoster som går mellan bana och yta har funnits sedan Apollos månlandare 1969.'),
      bp('ljussegelsond', 'ship', 3, 'Ljussegelsond', 'Ett gram elektronik på ett hårtunt segel. Skjuts iväg med laser och når grannstjärnor långt före dig.',
        { 'carbon': 80, 'silicon': 40, 'rare-earths': 12, 'copper': 20 }, 14, ['mikrosvarm', 'storantenn'],
        { speed: 60000, scanRange: 50000, hull: 1, range: 12 }, lk('quad', 4, '#f4f0ff', '#ffe38a', ['solar-sail', 'chip']), 'scout', 'theory',
        'Solsegel fungerar: japanska IKAROS seglade 2010. Breakthrough Starshot (förslag 2016) vill skicka gramlätta segel mot Alfa Centauri i en femtedel av ljusfarten.'),
      bp('jonspanare', 'ship', 3, 'Jonspanare', 'Snålt och uthålligt spaningsskepp. Flyger själv till en plats du väljer och rapporterar vad som finns där.',
        { 'titanium': 120, 'silicon': 120, 'copper': 60, 'rare-earths': 20, 'deuterium': 20 }, 22, ['skyttel', 'skanner'],
        { speed: 40, scanRange: 20000, cargo: 40, hull: 120, crew: 0, range: 20 }, lk('needle', 14, '#cfd8e3', '#5cf2ff', ['ion-engine', 'solar-panel', 'dish']), 'scout', true,
        'Jonmotorer finns: sonden Dawn använde dem för att besöka både Vesta och Ceres. Svag dragkraft, men den håller på i åratal.'),
      bp('gruvpram', 'ship', 3, 'Gruvpråm', 'Stort, långsamt lastskepp som parkerar vid en asteroid och fyller lastrummen åt dig.',
        { 'iron-nickel': 500, 'titanium': 100, 'copper': 80, 'carbon': 120, 'deuterium': 20 }, 24, ['skyttel', 'bandlastare'],
        { speed: 6, cargo: 2500, mineRate: 150, hull: 400, crew: 1, range: 5 }, lk('freighter', 60, '#8a7a4a', '#ff8c3a', ['claw', 'bin', 'thrusters:4', 'lamp']), 'miner', 'theory',
        'Asteroidbrytning har utretts i årtionden men aldrig gjorts.'),
      bp('forskningsskepp', 'ship', 4, 'Forskningsskepp', 'Flygande observatorium med en 40-metersantenn. Lyssnar åt dig på en annan plats och hittar svaga signaler.',
        { 'titanium': 300, 'silicon': 400, 'copper': 160, 'rare-earths': 80, 'deuterium': 60, 'data-core': 4 }, 26, ['jonspanare', 'storantenn'],
        { speed: 20, scanRange: 200000, tunerBonus: 0.25, hull: 300, crew: 6, range: 100 }, lk('freighter', 80, '#e6e9ee', '#4fb3ff', ['dish', 'antenna', 'ion-engine', 'solar-panel']), 'science', 'theory',
        'De största styrbara radioteleskopen på jorden är omkring 100 meter. Ett i rymden slipper atmosfären och jordens radiobrus.'),
      bp('hangarskepp', 'ship', 4, 'Hangarskepp', 'Moderskepp som bär, laddar och lagar dina drönare, svärmar och småskepp.',
        { 'iron-nickel': 1200, 'titanium': 400, 'copper': 200, 'carbon': 300, 'deuterium': 120, 'helium-3': 20 }, 28, ['gruvpram', 'formationsdator'],
        { speed: 10, cargo: 4000, hull: 1200, crew: 20, hangar: 24, range: 200 }, lk('freighter', 220, '#5a6472', '#ffd23f', ['hangar', 'thrusters:4', 'antenna']), 'carrier', false,
        'Påhittat, men tanken på stora byggen i rymden är gammal: fysikern Gerard O\'Neill ritade kilometerlånga rymdkolonier på 1970-talet.'),
      bp('flaggskepp', 'ship', 5, 'Flaggskeppet Fyrbåken', 'Flottans hjärta: fusionsdrift, hyperkärna, stor antenn och plats för hela besättningen. Ett långtidsbygge.',
        { 'iron-nickel': 3000, 'titanium': 1500, 'silicon': 1200, 'rare-earths': 300, 'helium-3': 120, 'data-core': 12, 'antimatter': 8, 'exotic-matter': 6 }, 30,
        ['hangarskepp', 'forskningsskepp', 'hyperkondensator', 'flottrela'],
        { speed: 80, cargo: 8000, hull: 4000, firepower: 20, crew: 60, tunerBonus: 0.3, hyperBonus: 0.5, range: 100000 }, lk('wedge', 480, '#dfe5ec', '#8a7dff', ['ring-drive', 'dish', 'hangar', 'bridge']), 'flagship', false,
        'Påhittat. Alcubierres warpmetrik (1994) visar att relativitetsteorin tillåter en sådan bubbla på papper, men den kräver negativ energi som ingen kan framställa.'),

      // ───── MODULER TILL LYSSNAREN ─────
      bp('storantenn', 'module', 2, 'Stor parabolantenn', 'Fäller ut en dubbelt så stor antenn på Lyssnaren. Mottagaren hör svagare signaler.',
        { 'iron-nickel': 60, 'silicon': 50, 'copper': 40, 'carbon': 20 }, 12, ['skanner', 'fabrikatorn'],
        { tunerBonus: 0.2 }, lk('disc', 12, '#e6e9ee', '#4fb3ff', ['dish', 'antenna']), 'science', true,
        'Dubbelt så stor diameter samlar fyra gånger så mycket signal. Rymdnätverket DSN använder 70-metersantenner.'),
      bp('lastrum', 'module', 2, 'Utökat lastrum', 'Fler containrar i Lyssnarens buk. Du kan bära mycket mer innan du måste lasta av.',
        { 'iron-nickel': 120, 'carbon': 40, 'titanium': 20 }, 10, ['fabrikatorn'],
        { cargo: 1000 }, lk('cube', 6, '#8a7a4a', '#ffd23f', ['bin']), 'carrier', true,
        'Standardcontainrar gjorde sjöfrakten effektiv – samma idé fungerar i ett skepp.'),
      bp('skold', 'module', 3, 'Skrovsköld', 'Dubbla skyddslager och ett magnetfält runt skrovet. Lyssnaren tål mer strålning, grus och stötar.',
        { 'titanium': 120, 'iron-nickel': 100, 'copper': 60, 'rare-earths': 20 }, 16, ['lastrum', 'reparationsdronare'],
        { hull: 300, radShield: 0.5 }, lk('ring', 30, '#c9d2dc', '#66d9ff', ['plates', 'coil']), 'guard', 'theory',
        'Whipple-sköldar – tunna plåtar med mellanrum – skyddar ISS mot småskräp. Magnetisk strålskärm är än så länge teori.'),
      bp('extramotor', 'module', 3, 'Extra fusionsmotor', 'En motor till i aktern. Högre toppfart och kortare bromssträcka.',
        { 'titanium': 160, 'copper': 80, 'rare-earths': 30, 'deuterium': 60, 'helium-3': 6 }, 18, ['skyttel'],
        { speedBonus: 0.35, boostBonus: 0.25 }, lk('needle', 8, '#5a6472', '#ff8c3a', ['nozzle', 'tank']), 'carrier', 'theory',
        'Fusionsdrift är obyggd. Bussards ramjet (1960) tänkte sig till och med att samla vätet längs vägen.'),
      bp('holobord', 'module', 3, 'Hologrambord Mk II', 'Kartbordet på bryggan visar hela flottan, alla fynd och rutter i tre dimensioner som du kan gå runt.',
        { 'silicon': 100, 'rare-earths': 24, 'copper': 40, 'data-core': 3 }, 14, ['skanner', 'arbetare'],
        { mapRange: 3, fleetView: 1 }, lk('disc', 2.4, '#1c2430', '#5cf2ff', ['hologram', 'screen']), 'science', false,
        'Fritt svävande hologram som i spelet finns inte. Verkliga volymskärmar är små och ljussvaga.'),
      bp('hyperkondensator', 'module', 4, 'Hyperkondensator', 'Lagrar laddningen till hyperrealm-språnget. Du kan stanna längre där och laddar om snabbare.',
        { 'titanium': 200, 'rare-earths': 80, 'copper': 120, 'helium-3': 30, 'exotic-matter': 2 }, 22, ['storantenn', 'extramotor', 'visit:hyper'],
        { hyperBonus: 0.5, hyperRecharge: 0.3 }, lk('ring', 5, '#3a3f5c', '#8a7dff', ['coil', 'ring-drive']), 'science', false,
        'Hyperrealm är påhittat. Superkondensatorer som laddar ur mycket energi snabbt är däremot verkliga.'),

      // ───── FLOTTA ─────
      bp('formationsdator', 'fleet', 3, 'Formationsdator', 'Låter dina skepp och svärmar hålla formation och röra sig som en enhet. Låser upp formationerna.',
        { 'silicon': 140, 'copper': 50, 'rare-earths': 20, 'data-core': 2 }, 14, ['skyttel', 'mikrosvarm'],
        { fleetSize: 8, formations: 6 }, lk('cube', 0.8, '#1c2430', '#2ad4a0', ['screen', 'antenna']), 'relay', true,
        'Satelliter flyger redan i exakt formation; ESA:s Proba-3 håller två farkoster på millimetern när.'),
      bp('flottrela', 'fleet', 4, 'Flottrelä', 'Laserlänk mellan alla dina skepp. Ger order och får rapporter över många ljusår utan att tappa kontakten.',
        { 'silicon': 200, 'rare-earths': 60, 'copper': 100, 'titanium': 80, 'signal-crystal': 2 }, 20, ['reladronare', 'jonspanare', 'formationsdator'],
        { fleetSize: 20, relayRange: 1000, tunerBonus: 0.1 }, lk('ring', 10, '#cfd8e3', '#2ad4a0', ['dish', 'laser', 'antenna']), 'relay', false,
        'Laserkommunikation i rymden är verklig, men aldrig snabbare än ljuset. Reläets ögonblickliga räckvidd är påhittad.'),
      bp('bransledepa', 'fleet', 3, 'Bränsledepå', 'Tankstation i bana som gör is till bränsle. Dina skepp fyller på själva och når längre.',
        { 'iron-nickel': 300, 'titanium': 60, 'copper': 60, 'water-ice': 400 }, 18, ['gruvpram'],
        { cargo: 3000, rangeBonus: 0.5 }, lk('ring', 40, '#bfe8ff', '#66d9ff', ['tank', 'solar-panel', 'dock']), 'carrier', 'theory',
        'Vatten kan delas i väte och syre, det vanligaste raketbränslet. Depåer i bana är föreslagna men obyggda.'),

      // ───── ALIENTEKNIK (allt påhittat) ─────
      bp('samlarskiva', 'alien', 3, 'Samlarskiva', 'Liten skiva efter Samlarnas ritning. Kretsar kring fynd och suger upp lösa resurser.',
        { 'titanium': 80, 'silicon': 80, 'signal-crystal': 2, 'water-ice': 60 }, 16, ['contact:samlarna', 'fabrikatorn'],
        { speed: 30, cargo: 300, mineRate: 40, hull: 90, range: 10 }, lk('disc', 6, '#7fe3c4', '#2ad4a0', ['rim-lights', 'tractor']), 'harvester', false,
        'Påhittad. Ordet "flygande tefat" föddes i tidningarna 1947 efter piloten Kenneth Arnolds rapport.'),
      bp('pulskapsel', 'alien', 3, 'Pulskapsel', 'Slät vit kapsel utan vingar eller synliga motorer. Blinkar i takt med en pulsar och vässar mottagaren.',
        { 'titanium': 100, 'rare-earths': 30, 'signal-crystal': 3, 'deuterium': 20 }, 18, ['contact:pulsvaktarna', 'storantenn'],
        { speed: 90, scanRange: 80000, tunerBonus: 0.3, hull: 60, range: 50 }, lk('tictac', 12, '#cfe8ff', '#4fb3ff', ['seamless']), 'science', false,
        'Påhittad. Formen lånar från piloternas beskrivning av "Tic Tac"-objektet 2004 – en oförklarad iakttagelse, inget bevis för besökare.'),
      bp('kvillerring', 'alien', 3, 'Kvillerring', 'Lekfull ring som sicksackar före skeppet. Blixtsnabb spanare som aldrig flyger rakt.',
        { 'carbon': 80, 'copper': 60, 'signal-crystal': 2, 'rare-earths': 16 }, 14, ['contact:kvillrarna', 'spanardronare'],
        { speed: 140, scanRange: 30000, hull: 30, range: 5 }, lk('ring', 3, '#ff9de1', '#ff4fc8', ['ring-drive']), 'scout', false,
        'Påhittad, efter Kvillrarnas egna farkoster i spelet.'),
      bp('asktriangel', 'alien', 4, 'Asktriangel', 'Mörk, tyst triangel med pansar från Askflottan. Tål mest av allt du kan bygga och vaktar flottan.',
        { 'titanium': 400, 'iron-nickel': 400, 'signal-crystal': 4, 'helium-3': 20, 'rare-earths': 40 }, 24, ['contact:askflottan', 'skold'],
        { speed: 50, hull: 1500, firepower: 14, scanRange: 20000, range: 100 }, lk('triangle', 45, '#2b2b33', '#ff2a2a', ['corner-lights', 'plates']), 'guard', false,
        'Påhittad. Svarta trianglar är en klassisk UFO-berättelse, känd bland annat från rapporterna i Belgien 1989–1990.'),
      bp('gryningsskarva', 'alien', 4, 'Gryningsskärva', 'Kristallskärva som svävar stilla och minns ljus. Förlänger hur långt tidsväljaren ser klart.',
        { 'silicon': 300, 'signal-crystal': 6, 'rare-earths': 60, 'helium-3': 20 }, 22, ['contact:gryningsvavarna', 'forskningsskepp'],
        { speed: 20, scanRange: 150000, tunerBonus: 0.2, timeBonus: 0.25, hull: 200, range: 500 }, lk('shard', 22, '#ffd9a0', '#ff8c3a', ['facets', 'glow-core']), 'science', false,
        'Påhittad, efter Gryningsvävarnas farkoster i spelet.'),
      bp('raknarmoln', 'alien', 5, 'Räknarmoln', 'Ett moln av tänkande korn som räknar ihop sig till det du behöver: lins, antenn eller sköld.',
        { 'silicon': 600, 'data-core': 10, 'signal-crystal': 8, 'exotic-matter': 2, 'rare-earths': 100 }, 28, ['contact:raknarna', 'von-neumann-svarm', 'sensornat'],
        { swarmSize: 5000, tunerBonus: 0.4, hyperBonus: 0.4, scanRange: 500000, hull: 5 }, lk('tetra', 0.02, '#b8c4d0', '#00e5ff', ['grain']), 'relay', false,
        'Påhittat. "Smart damm" – sensorer små som sandkorn – är en verklig forskningsidé från 1990-talet.'),
      bp('gra-spanarskiva', 'alien', 3, 'Grå spanarskiva', 'Tyst liten skiva i Grey-stil med ett svagt ljus undertill. Smyger nära utan att bli sedd.',
        { 'titanium': 120, 'silicon': 60, 'signal-crystal': 3, 'rare-earths': 20 }, 16, ['rep:greys:40', 'oversattare'],
        { speed: 70, scanRange: 40000, stealth: 0.6, hull: 80, crew: 3, range: 30 }, lk('disc', 9, '#9aa3ad', '#bfe8ff', ['dome', 'under-light']), 'scout', false,
        'Påhittad. "Greys" är UFO-folklore; bilden av dem formades av berättelsen om paret Hill 1961. Inget tyder på att de finns.'),
      bp('mantis-kupskepp', 'alien', 4, 'Mantis-kupskepp', 'Vuxet snarare än byggt: ett kupskepp med celler där dina svärmar vilar, laddar och förökar sig.',
        { 'carbon': 600, 'iron-nickel': 400, 'signal-crystal': 6, 'water-ice': 300, 'data-core': 4 }, 26, ['rep:mantis:60', 'skordesvarm'],
        { speed: 15, cargo: 3000, hull: 900, hangar: 40, swarmBonus: 0.5, crew: 12, range: 150 }, lk('manta', 160, '#3d5a3a', '#b6ff5c', ['cells', 'legs:6', 'antenna']), 'carrier', false,
        'Påhittat. Insektslika "Mantis"-varelser hör till UFO-folkloren och finns bara i berättelser.'),
      bp('nordiskt-langskepp', 'alien', 5, 'Nordiskt långskepp', 'Långt, ljust skepp med mjuka linjer och ett segel av ljus. Snabbast i flottan och välkommet i varje hamn.',
        { 'titanium': 800, 'silicon': 500, 'signal-crystal': 10, 'helium-3': 60, 'antimatter': 3, 'credits': 2000 }, 30, ['rep:nordics:70', 'jonspanare', 'flottrela'],
        { speed: 160, cargo: 1500, hull: 1100, crew: 24, tunerBonus: 0.15, repBonus: 0.25, range: 5000 }, lk('needle', 190, '#f4f0ff', '#ffe38a', ['solar-sail', 'prow', 'ring-drive']), 'flagship', false,
        'Påhittat. "Nordics" kommer ur 1950-talets kontaktberättelser, till exempel George Adamskis – folklore, inte fakta.')
    ],

    unitCommands: [
      { id: 'follow', name: 'Följ mig', desc: 'Enheten håller sig nära dig vart du än går eller flyger.',
        roles: ['scout', 'miner', 'builder', 'guard', 'carrier', 'science', 'companion', 'relay', 'flagship', 'harvester'] },
      { id: 'scan', name: 'Skanna', desc: 'Söker av området och märker ut resurser, signaler och platser.', roles: ['scout', 'science', 'companion', 'relay'] },
      { id: 'mine', name: 'Bryt', desc: 'Bryter närmaste fyndighet och bär lasten till skeppet.', roles: ['miner', 'harvester'] },
      { id: 'guard', name: 'Vakta', desc: 'Stannar här och skyddar platsen. Försvarar bara – anfaller aldrig först.', roles: ['guard', 'flagship'] },
      { id: 'formation', name: 'Formation', desc: 'Intar vald formation runt dig. Kräver formationsdatorn.', roles: ['scout', 'guard', 'carrier', 'science', 'flagship', 'relay', 'harvester'] },
      { id: 'explore', name: 'Utforska', desc: 'Ger sig av på egen hand och rapporterar hem vad den hittar.', roles: ['scout', 'science'] },
      { id: 'recall', name: 'Kalla hem', desc: 'Avbryter allt och återvänder till skeppet.',
        roles: ['scout', 'miner', 'builder', 'guard', 'carrier', 'science', 'companion', 'relay', 'flagship', 'harvester'] },
      { id: 'relay', name: 'Relä', desc: 'Parkerar och skickar din signal vidare, så att radion och mottagaren når längre.', roles: ['relay', 'science', 'flagship'] }
    ],

    formations: [
      { id: 'wedge', name: 'Kil', desc: 'Du i spetsen, resten snett bakom. Bra när ni flyger fort åt ett håll.' },
      { id: 'line', name: 'Linje', desc: 'Alla på rad efter dig. Smal – passar genom maskhål och trånga passager.' },
      { id: 'sphere', name: 'Sfär', desc: 'Enheterna bildar ett skal runt dig. Skyddar från alla håll.' },
      { id: 'wall', name: 'Mur', desc: 'En platt vägg framför dig. Fungerar som en enda stor antenn eller sköld.' },
      { id: 'helix', name: 'Spiral', desc: 'Enheterna skruvar sig runt din bana. Söker av en bred tunnel av rymd.' },
      { id: 'ring', name: 'Ring', desc: 'En cirkel runt en punkt du väljer. Bra för att vakta eller lyssna på ett fynd.' }
    ]
  };

  // ───── funktioner ─────
  var bpIndex = {}, resIndex = {};
  tech.blueprints.forEach(function (b) { bpIndex[b.id] = b; });
  tech.resources.forEach(function (r) { resIndex[r.id] = r; });

  function have(inv, id) {
    if (!inv) return 0;
    var v;
    if (typeof inv.get === 'function') v = inv.get(id);
    else if (inv.resources && typeof inv.resources === 'object') v = inv.resources[id];
    else v = inv[id];
    v = +v;
    return v > 0 ? v : 0;
  }
  function asBp(b) { return typeof b === 'string' ? bpIndex[b] : b; }

  tech.fn = {
    blueprint: function (id) { return bpIndex[id] || null; },
    resource: function (id) { return resIndex[id] || null; },
    totalCost: function (b, n) {
      b = asBp(b); var out = {}; if (!b || !b.cost) return out;
      n = Math.max(0, Math.floor(n === undefined ? 1 : +n || 0));
      for (var k in b.cost) if (Object.prototype.hasOwnProperty.call(b.cost, k)) out[k] = b.cost[k] * n;
      return out;
    },
    missing: function (inv, b, n) {
      var cost = tech.fn.totalCost(b, n === undefined ? 1 : n), out = {};
      for (var k in cost) { var d = cost[k] - have(inv, k); if (d > 0) out[k] = d; }
      return out;
    },
    canAfford: function (inv, b, n) {
      if (!asBp(b)) return false;
      var m = tech.fn.missing(inv, b, n);
      for (var k in m) return false;
      return true;
    },
    parseReq: function (s) {
      s = String(s); var p = s.split(':');
      if (p.length === 1) return { kind: 'blueprint', id: s, level: 0 };
      if (p[0] === 'rep') return { kind: 'rep', id: p[1], level: +p[2] || 0 };
      return { kind: p[0], id: p.slice(1).join(':'), level: 0 };
    }
  };

  window.HR_DATA.tech = tech;
})();
