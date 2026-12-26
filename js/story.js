/* Hyperrealm — story.js  (id 'story', körs sist)
   Sandlådans ryggrad: guiden (onboarding), uppdragskedjan, loggboken och ADA:s löpande rapport.
   Skapar: HR.story { current(), focus(), skipTutorial(), reset(), summary(), missions, chapter2, isDone(id) }, panelen 'log',
   målkortet i #side. current() = guiden/kapitel 1 (oförändrat); focus() = det målkortet visar (kan vara kapitel 2).
   Kapitel 2 "Ombord" löper bredvid kapitel 1 och drivs av 'place:enter' 'tour' 'build:made' 'unit:added' 'unit:command'
   'tool:use' 'inv' 'rep' 'flag' 'quest:done' 'dialog:open' 'discover' samt av spelets läge (HR.units, HR.flags, HR.inv).
   Sänder: 'story:step'{id,index}  'story:mission'{id,index,chapter?:2}  'story:tutorial:done'{skipped}
           'story:rank'{rank,index}  'story:end'{}  'story:reset'{} (strax innan allt sparat raderas)
   Lyssnar defensivt: villkor bygger på upptäckter (prefix + datauppslag) och flera tänkbara händelsenamn. */
(function () {
  'use strict';
  var HR = window.HR; if (!HR) return;
  var U = HR.util, el = HR.ui.el, DATA = HR.data || {};
  var S = HR.state;

  // ------------------------------------------------------------------ data-uppslag
  function arr(a) { return Array.isArray(a) ? a : []; }
  var TL = DATA.timeline || {}, EPOCHS = arr(TL.epochs), NOW = TL.nowLogT == null ? 10.1395 : TL.nowLogT;
  var SPECIES = arr(DATA.civs && DATA.civs.species);
  var LINES = arr(DATA.spectrum && DATA.spectrum.lines);
  var SOURCES = arr(DATA.sources && DATA.sources.list);
  var BHCAT = arr(DATA.blackholes && DATA.blackholes.catalog);
  var H_HZ = (DATA.seti && DATA.seti.H_LINE_HZ) || 1420.40575e6;
  function nearestLine(hz) { var b = null, bd = Infinity; LINES.forEach(function (l) { var d = Math.abs(Math.log(l.freq / hz)); if (d < bd) { bd = d; b = l; } }); return bd < 0.003 ? b : null; }
  var H_LINE = nearestLine(H_HZ);
  var CMB_LINE = LINES.filter(function (l) { return /^cmb/.test(l.id) || /bakgrund/i.test(l.name); })[0] || null;
  var CMB_HZ = (CMB_LINE && CMB_LINE.freq) || (TL.cmb && TL.cmb.peakFreqNowHz) || 160.23e9;
  var WOW = arr(DATA.seti && DATA.seti.events).filter(function (e) { return /wow/i.test(e.id) || /wow/i.test(e.name); })[0] || null;
  var SGRA = BHCAT.filter(function (b) { return /sagittarius|sgr-a/i.test(b.id); })[0] || null;
  var PULSAR_IDS = {}; SOURCES.forEach(function (s) { if (/pulsar/.test(s.type || '')) PULSAR_IDS[s.id] = s; });
  var FIRST_PULSAR = SOURCES.filter(function (s) { return s.type === 'pulsar'; })[0] || null;
  var SPEC_BY_ID = {}; SPECIES.forEach(function (s) { SPEC_BY_ID[s.id] = s; });
  var LAST_EPOCH = EPOCHS.length ? EPOCHS[EPOCHS.length - 1] : null;
  function epochById(id) { for (var i = 0; i < EPOCHS.length; i++) if (EPOCHS[i].id === id) return EPOCHS[i]; return null; }
  function epochLike(re) { for (var i = 0; i < EPOCHS.length; i++) if (re.test(EPOCHS[i].id)) return EPOCHS[i]; return null; }
  var EP_RECOMB = epochLike(/recomb/), EP_DAWN = epochLike(/dawn/), EP_BH = epochLike(/^black-hole/);
  function fq(hz) { return U.fmtFreq(hz); }
  function num(n, d) { return U.fmtNum(n, d); }
  function epochName(logT) { var e = HR.epochAt ? HR.epochAt(logT) : null; return e ? e.name.split(' – ')[0] : U.fmtTime(logT); }
  function dockLabel(id, def) { var b = document.querySelector('#dock-' + id + ' .lbl'); return (b && b.textContent) || def; }

  // ------------------------------------------------------------------ sparat läge
  var SAVE = 'story';
  function fresh() { return { seen: false, tut: 0, tutDone: false, skipped: false, m: 0, done: {}, epochs: {}, contacts: {}, decoded: 0, tuned: {}, flags: {}, rank: 0, ended: false, said: {}, c2: {}, c2f: {}, met: {}, last: 0 }; }
  var st = fresh();
  (function () { var s = HR.save.get(SAVE, null); if (s && typeof s === 'object') for (var k in st) if (s[k] != null && typeof s[k] === typeof st[k]) st[k] = s[k]; })();
  var saveDirty = false, saveT = 0;
  function save() { saveDirty = true; }
  var adaLog = arr(HR.save.get('story.ada', [])).slice(0, 40), adaDirty = false;

  // ------------------------------------------------------------------ hjälpare kring upptäckter
  function D() { return S.discoveries || {}; }
  function has(id) { return !!D()[id]; }
  function countPrefix(p) { var n = 0, d = D(); for (var k in d) if (k.lastIndexOf(p, 0) === 0) n++; return n; }
  function anyId(re) { var d = D(); for (var k in d) if (re.test(k)) return true; return false; }
  function discCount() { var n = 0, d = D(); for (var k in d) n++; return n; }
  function visited(ep) { return !!ep && (!!st.epochs[ep.id] || has('epoch:' + ep.id)); }
  function decodedCount() {
    var n = 0, d = D();
    for (var k in d) if (/^(msg|message|puzzle|decode|aliens:msg|aliens:puzzle)[:\-]/.test(k) || /^(message|puzzle|meddelande|decode)$/.test(d[k].kind || '')) n++;
    return Math.max(n, st.decoded | 0, alSolved);
  }
  var alSolved = 0, alDirty = true, alT = 0;      // antal lösta pussel enligt aliens-modulens sparfil
  function syncAliens() {
    alDirty = false;
    try { var a = HR.save.get('aliens', null); if (a && Array.isArray(a.solved)) alSolved = a.solved.length; } catch (e) {}
    var d = D(), ch = false;
    for (var i = 0; i < SPECIES.length; i++) {
      var id = SPECIES[i].id, x = d['civ:' + id];
      if (x && st.contacts[id] == null) { st.contacts[id] = typeof x.logT === 'number' ? Math.round(x.logT * 1000) / 1000 : NOW; ch = true; }
    }
    if (ch) { save(); markDirty(); }
  }
  function contactCount() { var n = 0; for (var k in st.contacts) n++; return n; }
  function speciesContacted() { var n = 0; for (var i = 0; i < SPECIES.length; i++) if (st.contacts[SPECIES[i].id] != null) n++; return n; }
  function allContacted() { return SPECIES.length ? (speciesContacted() >= SPECIES.length || contactCount() >= SPECIES.length) : contactCount() >= 10; }

  // ------------------------------------------------------------------ guiden
  var touch = HR.isTouch;
  var STEPS = [
    { id: 'look', title: 'Se dig omkring', flag: 'looked',
      hint: touch ? 'Dra med fingret i rymden för att vrida skeppet.' : 'Dra med musen i rymden, eller använd piltangenterna.',
      say: touch ? 'dra med fingret i rymden och se dig omkring.' : 'dra med musen i rymden och se dig omkring.',
      praise: 'Snyggt. Ljuspunkterna är riktiga stjärnor ur katalogerna.' },
    { id: 'fly', title: 'Flyg framåt', flag: 'flew',
      hint: touch ? 'Lägg vänster tumme nere till vänster och dra uppåt. BOOST ger fyrdubbel fart.' : 'Håll W för att flyga. Shift ger boost, mellanslag bromsar.',
      say: touch ? 'dra vänster tumme uppåt för att flyga.' : 'håll W för att flyga.',
      praise: touch ? 'Du flyger! BOOST ger fyra gånger farten.' : 'Du flyger! Shift ger fyra gånger farten.' },
    { id: 'select', title: 'Markera ett objekt', flag: 'selected',
      hint: (touch ? 'Tryck' : 'Klicka') + ' på en stjärna eller en markör i rymden.',
      say: (touch ? 'tryck' : 'klicka') + ' på en markör i rymden för att markera den.',
      praise: function () { return 'Markerat' + (ctx.selName ? ': ' + ctx.selName : '') + '.'; } },
    { id: 'arrive', title: 'Flyg till det markerade', flag: 'arrived',
      hint: 'Tryck Flyg dit på kortet med namnet, eller styr dit själv tills du är nära.',
      say: 'tryck Flyg dit på kortet – autopiloten tar dig dit.',
      praise: 'Framme. Allt du utforskar hamnar i loggen.' },
    { id: 'tuner', title: 'Öppna mottagaren', flag: 'tunerOpen', dock: 'tuner',
      hint: function () { return 'Tryck på ' + dockLabel('tuner', 'Mottagare') + ' i knappraden uppe.'; },
      say: function () { return 'öppna mottagaren: knappen ' + dockLabel('tuner', 'Mottagare') + ' uppe.'; },
      praise: 'Mottagaren är öppen. Den hör allt från 1 Hz till 1 THz.' },
    { id: 'hline', title: 'Ställ in vätelinjen ' + num(H_HZ / 1e6, 1) + ' MHz', flag: 'tunedH', dock: 'tuner',
      hint: 'Tryck på knappen H 21 cm i mottagaren, eller ratta till ' + num(H_HZ / 1e6, 1) + ' MHz. Neutralt väte, universums vanligaste ämne, sänder just där.',
      say: 'tryck på H 21 cm – vätelinjen.',
      praise: 'Vätelinjen! Här lyssnade Projekt Ozma redan 1960.' },
    { id: 'lock', title: 'Lås en signal', flag: 'locked', dock: 'tuner',
      hint: 'Jag vänder nosen mot en källa (den gröna ringen). Tryck Sök i strålen i mottagaren och håll skeppet stilla. Kommer du ur kurs: tryck på den gröna MÅL-pilen.',
      say: 'jag vänder nosen mot en källa – tryck Sök i strålen.',
      praise: function () { return 'Låst' + (ctx.lockName ? ' på ' + ctx.lockName : '') + '! Din första källa.'; } },
    { id: 'time', title: 'Gör ett tidshopp', flag: 'jumped', dock: 'time',
      hint: function () { return 'Öppna ' + dockLabel('time', 'Tid') + ' och välj en annan epok, från Big Bang till värmedöden.'; },
      say: function () { return 'öppna ' + dockLabel('time', 'Tid') + ' och hoppa till en annan epok.'; },
      praise: 'Du har rest i tiden. Varje steg på skalan är tio gånger längre än det förra.' },
    { id: 'hyper', title: 'Slå på hyperrealmen', flag: 'hypered', dock: 'hyper',
      hint: function () { return 'Tryck på ' + dockLabel('hyper', 'Hyper') + ' uppe. Det lagret är påhittat och märks som fiktion.'; },
      say: function () { return 'sista: slå på ' + dockLabel('hyper', 'Hyper') + '.'; },
      praise: 'Allt i hyperrealmen är påhittat och märks som fiktion.' }
  ];
  function stepIdx(id) { for (var i = 0; i < STEPS.length; i++) if (STEPS[i].id === id) return i; return STEPS.length; }
  var TUNER_IDX = stepIdx('tuner'), TIME_IDX = stepIdx('time'), SELECT_IDX = stepIdx('select');
  var ctx = { selName: '', lockName: '', selEnt: null };
  var fl = {};                       // sessionsflaggor för guiden (det spelaren faktiskt har gjort)
  var tut = { t: 0, hinted: false, wait: 0 };
  function val(v) { return typeof v === 'function' ? v() : v; }
  function dockExists(id) { return !!document.getElementById('dock-' + id) || !!HR.ui.panel(id); }

  // ------------------------------------------------------------------ uppdrag
  function sp(filter) { for (var i = 0; i < SPECIES.length; i++) if (filter(SPECIES[i])) return SPECIES[i]; return null; }
  var SP_NOW = sp(function (s) { return !s.hyperOnly && s.existsLogT[0] <= NOW && s.existsLogT[1] >= NOW; });
  var SP_FUT = sp(function (s) { return !s.hyperOnly && s.existsLogT[0] > NOW + 0.3; });
  var SP_HYP = sp(function (s) { return s.hyperOnly && s.existsLogT[0] <= NOW && s.existsLogT[1] >= NOW; }) || sp(function (s) { return s.hyperOnly; });
  var SP_GIFT = sp(function (s) { return s.gift && s.gift.kind === 'time-range'; });
  var HYP0 = arr(DATA.waves && DATA.waves.hyper)[0] || null;
  function isFutureContact() {
    for (var k in st.contacts) {
      var s = SPEC_BY_ID[k], t = st.contacts[k];
      if ((typeof t === 'number' && t > NOW + 0.15) || (s && s.existsLogT[0] > NOW + 0.15)) return true;
    }
    return false;
  }
  function isHyperContact() {
    for (var k in st.contacts) { var s = SPEC_BY_ID[k]; if (s && s.hyperOnly) return true; }
    return !!st.flags.hyperContact;
  }
  var MISSIONS = [
    { id: 'pulsar', title: 'Hitta en pulsar', pts: 300, dock: 'tuner',
      why: 'Pulsarer är snurrande neutronstjärnor. Den första, 1967, kallades först LGM-1 – "små gröna män" – innan man förstod vad den var.',
      hint: function () { return FIRST_PULSAR ? 'Ställ in ' + fq(FIRST_PULSAR.freq) + ' och sök efter ' + FIRST_PULSAR.name + '. Lyssna efter jämna pulser.' : 'Sök efter en källa med jämna pulser i mottagaren.'; },
      cond: function () { var d = D(); for (var k in d) if (k.lastIndexOf('source:', 0) === 0 && (PULSAR_IDS[k.slice(7)] || /pulsar|psr/.test(k) || /pulsar/i.test(d[k].kind || ''))) return true; return false; } },
    { id: 'wow', title: 'Hör Wow!-ekot', pts: 400, dock: 'tuner',
      why: 'Den 15 augusti 1977 fångade teleskopet Big Ear 72 sekunder smalbandig signal intill vätelinjen. Den har aldrig hörts igen.',
      hint: function () { return 'Ställ in ' + (WOW && WOW.freq ? fq(WOW.freq) : '1 420,456 MHz') + ' i nutiden och rikta skeppet mot ekots markör.'; },
      cond: function () { return (WOW && has('echo:' + WOW.id)) || anyId(/^echo:.*wow/i); } },
    { id: 'sgra', title: 'Besök Sagittarius A*', pts: 400,
      why: function () { return SGRA ? 'Vintergatans centrum är ett svart hål på ' + num(SGRA.massSolar / 1e6, 1) + ' miljoner solmassor, ' + num(SGRA.distanceLy, 0) + ' ljusår från jorden.' : 'I Vintergatans centrum finns ett svart hål på miljoner solmassor.'; },
      hint: 'Markera Sagittarius A* och flyg dit. Svarta hål ligger 2 500–6 500 enheter hemifrån.',
      cond: function () {
        if (SGRA && has('bh:' + SGRA.id)) return true;
        if (anyId(/^bh:.*(sagittarius|sgr)/i)) return true;
        if (SGRA && HR.world.get('bh:' + SGRA.id)) return false;      // finns i världen men är inte besökt än
        for (var i = 0; i < BHCAT.length; i++) if (has('bh:' + BHCAT[i].id)) return true;   // reserv: vilket katalogiserat hål som helst
        return false;
      } },
    { id: 'photon', title: 'Snudda vid fotonsfären', pts: 600,
      why: 'Vid 1,5 Schwarzschildradier (rs) går ljuset i cirkel runt hålet. Innanför kan ingen bana hålla, hur hårt man än gasar.',
      hint: 'Flyg närmare än 2 rs från ett svart hål och ta dig ut igen. Vänd och boosta rakt utåt i tid – innanför 1,5 rs är det för sent.',
      cond: function () { return !!st.flags.photon || anyId(/^bh:concept-photon/i); } },
    { id: 'wormhole', title: 'Res genom ett maskhål', pts: 600,
      why: 'Maskhål är giltiga lösningar till Einsteins ekvationer, men inget har någonsin observerats. Ett farbart kräver exotisk materia med negativ energi.',
      hint: 'Leta upp en maskhålsmynning – en kula som visar en annan himmel – och flyg rakt in.',
      cond: function () { return !!st.flags.wormhole; } },
    { id: 'cmb', title: 'Hitta universums första ljus', pts: 700, dock: function () { return visited(EP_RECOMB) ? 'tuner' : 'time'; },
      why: '380 000 år efter Big Bang blev universum genomskinligt. Det ljuset når oss i dag utsträckt 1 090 gånger: bakgrundsstrålningen på 2,725 K.',
      hint: function () {
        var a = visited(EP_RECOMB), b = cmbFound();
        return (a ? '✓ ' : '') + 'Res till Rekombinationen på tidsaxeln. ' + (b ? '✓ ' : '') + 'Ställ in bakgrundsstrålningens topp, ' + fq(CMB_HZ) + ' i nutiden.';
      },
      cond: function () { return visited(EP_RECOMB) && cmbFound(); } },
    { id: 'dawn', title: 'Se den kosmiska gryningen', pts: 400, dock: 'time',
      why: 'De första stjärnorna tändes ungefär 100–200 miljoner år efter Big Bang och gjorde slut på den mörka tiden.',
      hint: 'Res till Den kosmiska gryningen på tidsaxeln.',
      cond: function () { return visited(EP_DAWN); } },
    { id: 'contact', title: 'Första kontakten', pts: 800, dock: 'tuner',
      why: 'Ingen utomjordisk civilisation har någonsin upptäckts. Spelets arter är påhittade, men de sänder på frekvenser byggda av riktig fysik.',
      hint: function () { return SP_NOW ? 'I nutiden: ställ in ' + fq(SP_NOW.freq) + ' (' + SP_NOW.name + '), håll skeppet riktat dit tills signalen låser och lös meddelandena i avkodaren.' : 'Leta efter en smalbandig signal som inte liknar någon naturlig källa.'; },
      cond: function () { return contactCount() >= 1; } },
    { id: 'decode', title: 'Avkoda tre meddelanden', pts: 700,
      why: 'Arecibomeddelandet 1974 var 1 679 bitar – ett semiprimtal som bara går att lägga i ett rutnät på 23 × 73. Matematik är det enda vi säkert delar.',
      hint: function () { return 'Varje art sänder flera meddelanden i avkodaren. ' + Math.min(3, decodedCount()) + ' av 3 lösta – lås nästa arts signal för fler.'; },
      cond: function () { return decodedCount() >= 3; } },
    { id: 'future', title: 'Möt någon i den avlägsna framtiden', pts: 800, dock: 'time',
      why: 'Om cirka 150 miljarder år har alla galaxer utanför vår egen grupp glidit bortom horisonten. Den som lever då ser ett tomt universum.',
      hint: function () { return 'Res förbi Den nära framtiden och lyssna efter någon som sänder då' + (SP_FUT ? ', till exempel ' + SP_FUT.name + ' på ' + fq(SP_FUT.freq) + ' (' + U.fmtTime((SP_FUT.existsLogT[0] + SP_FUT.existsLogT[1]) / 2) + ').' : '.'); },
      cond: isFutureContact },
    { id: 'resonance', title: 'Hitta en resonans i hyperrealmen', pts: 500, dock: function () { return S.hyperOn ? 'tuner' : 'hyper'; },
      why: 'Hyperrealmen är spelets påhitt: frekvenser byggda av riktiga konstanter, som vätelinjen gånger gyllene snittet. Ingen fysik säger att lagret finns.',
      hint: function () { return 'Slå på hyperrealmen' + (HYP0 ? ' och ställ in ' + fq(HYP0.freq) + ' (' + HYP0.name + ').' : ' och sök efter en resonans.'); },
      cond: resonanceFound },
    { id: 'hypercontact', title: 'Kontakta en art i hyperrealmen', pts: 800, dock: function () { return S.hyperOn ? 'tuner' : 'hyper'; },
      why: 'Några av spelets arter syns bara i hyperrealmen. Det är ren fiktion – och märks så i loggen.',
      hint: function () { return SP_HYP ? 'Slå på hyperrealmen, res till ' + U.fmtTime((Math.max(SP_HYP.existsLogT[0], Math.min(NOW, SP_HYP.existsLogT[1])))) + ' och ställ in ' + fq(SP_HYP.freq) + ' (' + SP_HYP.name + ').' : 'Slå på hyperrealmen och sök efter en art som bara sänder där.'; },
      cond: isHyperContact },
    { id: 'evaporate', title: 'Se ett svart hål avdunsta', pts: 900, dock: 'time',
      why: 'Hawkingstrålning får svarta hål att långsamt tappa massa. Ett med solens massa är borta efter cirka 2·10⁶⁷ år, de största efter 10¹⁰⁰.',
      hint: function () {
        var lockd = false; try { lockd = !!(HR.timeline && HR.timeline.isUnlocked && !HR.timeline.isUnlocked()); } catch (e) {}
        if (lockd) return 'Tidsaxeln bortom 10¹⁴ år är låst. ' + (SP_GIFT ? 'Kontakta ' + SP_GIFT.name + ' (' + U.fmtTime((SP_GIFT.existsLogT[0] + SP_GIFT.existsLogT[1]) / 2) + ' efter Big Bang, ' + fq(SP_GIFT.freq) + ') – de låser upp den.' : 'Kontakta en äldre civilisation för att låsa upp den.');
        return 'Res till ' + (EP_BH ? EP_BH.name : 'de svarta hålens era') + ' och flyg till ett svart hål – eller res ända till värmedöden, sista epoken.';
      },
      cond: function () { return has('bh:evaporation') || anyId(/^bh:.*(evapor|avdunst|hawking)/i) || visited(LAST_EPOCH); } },
    { id: 'all', title: 'Kontakta alla arter', pts: 2500,
      why: 'Drakes ekvation försöker räkna hur många som sänder just nu. Bara två av dess sju faktorer är uppmätta – resten är gissningar.',
      hint: function () { return speciesContacted() + ' av ' + (SPECIES.length || 10) + ' arter kontaktade. De lever i olika tider, och några bara i hyperrealmen.'; },
      cond: allContacted }
  ];
  function resonanceFound() {
    if (st.flags.resonance) return true;
    var H = arr(DATA.waves && DATA.waves.hyper);
    for (var i = 0; i < H.length; i++) if (has('hyper:' + H[i].id) || has('hyper:' + String(H[i].id).replace(/^hyper-/, ''))) return true;
    return !H.length && countPrefix('hyper:') > 0;
  }
  function cmbFound() { return (CMB_LINE && (has('line:' + CMB_LINE.id) || st.tuned[CMB_LINE.id])) || anyId(/^line:.*cmb/i) || anyId(/^source:.*cmb/i); }

  var RANKS = [
    { name: 'Lyssnare', at: 0 }, { name: 'Signaljägare', at: 1500 }, { name: 'Tidsresenär', at: 4000 },
    { name: 'Kontaktperson', at: 8000 }, { name: 'Kosmisk arkivarie', at: 15000 }
  ];
  function rankIndex(score) { var r = 0; for (var i = 0; i < RANKS.length; i++) if (score >= RANKS[i].at) r = i; return r; }

  // ------------------------------------------------------------------ aktuellt mål
  function current() {
    if (!st.tutDone) {
      var s = STEPS[st.tut] || STEPS[STEPS.length - 1];
      var h = val(s.hint), walking = S.mode === 'walk';
      if (walking) h = 'Gå till pilotstolen i cockpit och sätt dig (' + USE + '). Sedan: ' + h.charAt(0).toLowerCase() + h.slice(1);
      return { kind: 'tutorial', id: s.id, index: st.tut, total: STEPS.length, title: s.title, why: 'Guiden visar skeppets instrument ett i taget. Du kan hoppa över den i Logg.', hint: h, dock: walking ? null : (s.dock || null) };
    }
    var m = MISSIONS[st.m];
    if (!m) return { kind: 'free', id: 'free', index: MISSIONS.length, total: MISSIONS.length, title: 'Alla uppdrag klara', why: 'Resten är fri utforskning. Loggen visar vad som finns kvar att upptäcka.', hint: discCount() + ' upptäckter hittills.', dock: null };
    return { kind: 'mission', id: m.id, index: st.m, total: MISSIONS.length, title: m.title, why: val(m.why), hint: val(m.hint), dock: val(m.dock) || null, points: m.pts };
  }

  // ------------------------------------------------------------------ kapitel 2 "Ombord"
  // Fristående spår bredvid kapitel 1: varje uppdrag blir klart så fort dess villkor är uppfyllt (ingen fast ordning).
  // Villkoren bygger på sparade fakta (st.c2f, sätts av händelser) ELLER på spelets läge just nu (enheter, flaggor,
  // föremål), så att sådant som redan är gjort räknas direkt vid laddning. Alla främmande API:er är vaktade.
  function pid(p) { if (!p) return ''; if (typeof p === 'string') return p; var x = p.place !== undefined ? p.place : p; return !x ? '' : typeof x === 'string' ? x : String(x.id || ''); }
  function fact(k, v) { v = v === undefined ? 1 : v; if (st.c2f[k] === v) return; st.c2f[k] = v; c2Dirty = true; save(); dirty.missions = true; }
  function meet(tag) { if (!tag || st.met[tag]) return; st.met[tag] = 1; save(); dirty.codex = true; }
  function unitsOf(cat) {
    try { if (HR.units && HR.units.byCategory) { var a = HR.units.byCategory(cat) || [], n = 0; for (var i = 0; i < a.length; i++) if (a[i] && a[i].alive !== false) n++; return n; } } catch (e) {}
    return 0;
  }
  function flagOn(n) { try { return !!(HR.flags && HR.flags.get && HR.flags.get(n)); } catch (e) { return false; } }
  function hasItem(id) { try { return !!(HR.inv && HR.inv.hasItem && HR.inv.hasItem(id)); } catch (e) { return false; } }
  function questDone(id) { try { return !!(HR.quests && HR.quests.state && HR.quests.state(id) === 'done'); } catch (e) { return false; } }
  var RES_NAMES = { 'iron-nickel': 'järn-nickel', silicon: 'kisel', copper: 'koppar', titanium: 'titan', 'rare-earths': 'sällsynta jordartsmetaller', deuterium: 'deuterium',
    'helium-3': 'helium-3', 'data-core': 'datakärna', 'signal-crystal': 'signalkristall', credits: 'krediter', 'water-ice': 'vattenis', carbon: 'kol' };
  var KG = { 'iron-nickel': 1, silicon: 1, 'water-ice': 1, carbon: 1, copper: 1, titanium: 1, 'rare-earths': 1, deuterium: 1, 'helium-3': 1 };
  (function () { var R = arr(DATA.tech && DATA.tech.resources); if (R.length) { KG = {}; R.forEach(function (r) { if (r.unit === 'kg') KG[r.id] = 1; }); } })();
  function bpName(id) { try { var b = HR.build && HR.build.get && HR.build.get(id); if (b && b.name) return b.name; } catch (e) {} var B = arr(DATA.tech && DATA.tech.blueprints); for (var i = 0; i < B.length; i++) if (B[i].id === id) return B[i].name; return id; }
  var TOUR = arr(DATA.talk && DATA.talk.tourSteps);
  var TOUR_N = TOUR.length || 8;
  function tourLen() { try { var n = HR.crew && HR.crew.tour && HR.crew.tour.length && HR.crew.tour.length(); if (n > 0) return n; } catch (e) {} return TOUR_N; }
  function tourSeen() { var t = st.c2f.tour, n = 0; if (t && typeof t === 'object') for (var k in t) n++; return n; }
  function tourDone() { return !!st.c2f.tourDone || flagOn('tour-done') || questDone('ship-tour') || tourSeen() >= TOUR_N; }
  var MINE_KG = 50, REP_GAIN = 10, FLEET_N = 3;
  var CREW_FACTION = { besattningen: 1, crew: 1 };
  var FACTION_START = {}; arr(DATA.beings && DATA.beings.factions).forEach(function (f) { FACTION_START[f.id] = +f.repStart || 0; });
  function repBest() {                 // största rykteslyftet hos en fraktion utanför besättningen
    var best = 0, r = st.c2f.rep, k;
    if (r && typeof r === 'object') for (k in r) if (r[k] > best) best = r[k];
    try {
      if (HR.rep && HR.rep.factions) arr(HR.rep.factions()).forEach(function (f) {
        if (!f || CREW_FACTION[f.id] || typeof f.value !== 'number') return;
        var d = f.value - (FACTION_START[f.id] || 0); if (d > best) best = d;
      });
    } catch (e) {}
    return best;
  }
  function shipCount() { return unitsOf('ship') + unitsOf('alien'); }
  function minedKg() { return Math.floor(+st.c2f.mined || 0); }
  var USE = touch ? 'tryck på rutan som dyker upp' : 'tryck E';
  var TAP = touch ? 'tryck på' : 'klicka på';
  var WHEEL = touch ? 'verktygsremsan' : 'tangenterna 1–6';
  var FIRE = touch ? 'knappen ANVÄND' : 'F eller vänster musknapp';
  function tick(ok) { return ok ? '✓ ' : ''; }
  var C2 = [
    { id: 'stand-up', title: 'Res dig ur pilotstolen', pts: 100,
      how: touch ? 'Tryck på rutan ”Res dig ur stolen” mitt i bild. Gå med vänster tumme och dra med fingret för att se dig om.'
                 : 'Klicka på rutan ”Res dig ur stolen” mitt i bild, eller tryck E. Gå med WASD och dra med musen för att se dig om.',
      why: 'Lyssnaren är ett helt fraktskepp, inte bara en cockpit. Besättningen, verkstaden och luftslussen finns bakom pilotstolen.',
      cond: function () { return !!st.c2f.ship || !!st.c2f.walked; } },
    { id: 'tour', title: 'Gå rundturen med Nit', pts: 300, reward: { res: { credits: 100 } },
      how: function () { return (crewTour() === 'active' ? 'Följ roboten Nit: han går före och väntar vid varje stopp. ' : 'Prata med roboten Nit ombord (' + USE + ') och be om rundturen. Han går före och väntar vid varje stopp. ') + Math.min(tourSeen(), tourLen()) + ' av ' + tourLen() + ' stopp klara.'; },
      why: 'Rundturen går genom cockpit, korridoren, holobordet, verkstaden och hytten – allt du behöver hitta till senare. Idris har en gåva åt dig efteråt.',
      cond: tourDone },
    { id: 'hull', title: 'Gå ut på skrovet', pts: 200, reward: { res: { titanium: 6 } },
      how: 'Gå till luftslussen ombord, öppna den inre dörren (' + USE + ') och kliv ut. Magnetstövlarna håller dig kvar på skrovet.',
      why: 'Rymdpromenader är verkliga: den första gjorde Aleksej Leonov 1965, och den varade tolv minuter. Magnetstövlar att gå i är däremot spelets påhitt.',
      cond: function () { return !!st.c2f.hull; } },
    { id: 'drone', title: 'Bygg din första drönare', pts: 300, dock: 'build', reward: { res: { silicon: 14, copper: 8 } },
      how: 'Öppna Bygg i knappraden uppe, eller gå till byggbänken ombord där bygget går dubbelt så fort. Välj Drönare, sedan ' + bpName('spanardronare') + ', och ' + TAP + ' Bygg.',
      why: 'Drönare är dina ögon och händer där du inte själv är. Helikoptern Ingenuity gjorde 72 flygningar på Mars mellan 2021 och 2024.',
      cond: function () { return !!st.c2f.drone || unitsOf('drone') > 0; } },
    { id: 'command', title: 'Ge drönaren en order', pts: 200, dock: 'build',
      how: 'Öppna Bygg och fliken Mina enheter. Välj drönaren och ' + TAP + ' en order, till exempel Skanna eller Utforska.',
      why: 'Enheter gör bara det du ber dem om. Varje roll har sina egna order: spanare skannar, gruvdrönare bryter, vakter vaktar.',
      cond: function () { return !!st.c2f.command; } },
    { id: 'land', title: 'Landa på månen eller Mars', pts: 400, reward: { res: { titanium: 10 } },
      how: 'Sätt dig i pilotstolen, flyg nära månen eller Mars och ' + TAP + ' ”Landa på …” när rutan dyker upp. Gå sedan ut genom luftslussen.',
      why: 'Tolv människor har gått på månen, alla mellan 1969 och 1972. På Mars har hittills bara robotar landat.',
      cond: function () { return !!st.c2f.landed; } },
    { id: 'mine', title: 'Bryt ' + MINE_KG + ' kg med gruvlasern', pts: 400, reward: { bp: 'gruvdronare' },
      how: function () { return 'På en yta: välj gruvlasern med ' + WHEEL + ', sikta på en malmklump och håll in ' + FIRE + '. ' + Math.min(minedKg(), MINE_KG) + ' av ' + MINE_KG + ' kg brutna.'; },
      why: 'Allt du bygger börjar som sten. Att leva av det som finns på plats är verklig rymdteknik: instrumentet MOXIE gjorde syre av Mars luft 2021.',
      cond: function () { return minedKg() >= MINE_KG; } },
    { id: 'port', title: 'Besök Port Asfalt', pts: 400, reward: { res: { credits: 200 } },
      how: 'Flyg till Mars, ' + TAP + ' ”Landa på …” och välj Port Asfalt. Gå ner för rampen och in bland neonskyltarna.',
      why: 'Port Asfalt är spelets påhittade rymdhamn på Mars, med handel, verkstäder och folk av alla sorter. Tyngden är verklig: 38 procent av jordens.',
      cond: function () { return !!st.c2f.port; } },
    { id: 'rep', title: 'Vinn en fraktions förtroende', pts: 400, reward: { res: { 'data-core': 1 } },
      how: function () { return 'Prata med folk i hamnen eller på stationen (' + USE + ') och välj svar som hjälper dem. Höj ryktet med ' + REP_GAIN + ' hos en fraktion utanför besättningen. Hittills: +' + Math.max(0, Math.min(REP_GAIN, Math.floor(repBest()))) + '.'; },
      why: 'Rykte öppnar dörrar: bättre priser, nya ritningar och landningstillstånd. Varje fraktion minns vad du har gjort.',
      cond: function () { return repBest() >= REP_GAIN; } },
    { id: 'station', title: 'Docka vid Knutpunkten', pts: 500, reward: { res: { deuterium: 6 } },
      how: 'Markera stationen Knutpunkten nära jorden, flyg dit och ' + TAP + ' ”Landa på …” när rutan dyker upp.',
      why: 'Knutpunkten är påhittad, men rymdstationer är verkliga: ISS har varit bemannad utan avbrott sedan november 2000.',
      cond: function () { return !!st.c2f.station; } },
    { id: 'robot', title: 'Bygg en robot', pts: 500, dock: 'build', reward: { res: { titanium: 20 } },
      how: 'I Bygg: bygg först ' + bpName('fabrikatorn') + ' under Verktyg, sedan ' + bpName('arbetare') + ' under Robotar.',
      why: 'Robotar bär, bygger och vaktar. Den första industriroboten, Unimate, började arbeta i en bilfabrik 1961.',
      cond: function () { return !!st.c2f.robot || unitsOf('robot') > 0; } },
    { id: 'swarm', title: 'Bygg en svärm', pts: 600, dock: 'build', reward: { res: { silicon: 40 }, unlock: 'mission:svarmens-regler', note: 'kravet ”Svärmens regler” uppfyllt' },
      how: 'I Bygg under Svärmar: ' + bpName('mikrosvarm') + ' kräver en spanardrönare och ' + bpName('fabrikatorn') + '.',
      why: 'Många små enkla maskiner klarar det en stor inte gör. År 2014 fick forskare 1 024 små robotar att själva ordna sig i former.',
      cond: function () { return !!st.c2f.swarm || unitsOf('swarm') > 0; } },
    { id: 'translator', title: 'Skaffa översättaren', pts: 500, dock: 'build', reward: { res: { 'rare-earths': 8 } },
      how: 'I Bygg under Verktyg: bygg ' + bpName('skanner') + ' och sedan ' + bpName('oversattare') + '. Den kräver en datakärna, som du får genom handel och uppdrag.',
      why: 'Utan översättare hör du bara ljud. Ingen vet hur ett främmande språk skulle tolkas – redan 1960 föreslogs konstspråket Lincos, byggt på matematik.',
      cond: function () { return !!st.c2f.translator || hasItem('oversattare'); } },
    { id: 'encounter', title: 'Möt en besökare ur ufo-folkloren', pts: 600, reward: { res: { 'signal-crystal': 1 } },
      how: 'Flyg runt i nutiden tills en främmande farkost anropar dig. Svara på anropet (' + TAP + ' rutan som dyker upp) och följ med ombord om du vågar.',
      why: 'De grå, mantis, de nordiska och reptilerna kommer ur 1900-talets ufo-berättelser. Inget av det är belagt – i spelet är de fiktion och märks så.',
      cond: function () { return !!st.met.folklore; } },
    { id: 'world', title: 'Besök en främmande värld', pts: 800, dock: 'tuner', reward: { res: { 'signal-crystal': 2 } },
      how: 'Kontakta först en art med mottagaren. Sedan dyker ”Landa på …” upp vid deras värld – flyg dit och landa.',
      why: 'Över 5 000 planeter runt andra stjärnor är bekräftade. Ingen vet om någon är bebodd; spelets bosättningar är påhittade.',
      cond: function () { return !!st.c2f.world; } },
    { id: 'duel', title: 'Träna med plasmaklingan', pts: 600, reward: { res: { credits: 300 } },
      how: 'Bygg ' + bpName('plasmaklinga') + ' (kräver ' + bpName('fabrikatorn') + ' och ett besök i Port Asfalt), välj den med ' + WHEEL + ' och vinn en träningsduell: hugg med ' + FIRE + '.',
      why: 'Plasmaklingan är ren fiktion. Verklig plasma måste hållas på plats av magnetfält och går inte att forma till ett blad.',
      cond: function () { return !!st.c2f.duel || flagOn('duel-won'); } },
    { id: 'fleet', title: 'Bilda en flotta om tre skepp', pts: 1200, dock: 'build', reward: { bp: 'formationsdator', res: { 'helium-3': 10 } },
      how: function () {
        var n = shipCount();
        return tick(n >= 1) + 'Bygg ett skepp under Skepp i Bygg (' + bpName('skyttel') + ' kräver ' + bpName('fabrikatorn') + ' och en ' + bpName('arbetare') + '). '
          + tick(n >= FLEET_N - 1) + 'Lyssnaren räknas som det första skeppet – bygg två till. ' + Math.min(FLEET_N, n + 1) + ' av ' + FLEET_N + ' skepp.';
      },
      why: 'Ett skepp kan bara vara på ett ställe. En flotta kan bryta, spana och bära samtidigt, och den flyger i formation runt dig.',
      cond: function () { return shipCount() >= FLEET_N - 1; } },
    { id: 'aliencraft', title: 'Gör en främmande farkost till din', pts: 1500, dock: 'build',
      how: 'I Bygg under Alienteknik: varje farkost kräver kontakt med en art eller högt rykte hos de grå, mantis eller de nordiska, plus signalkristaller.',
      why: 'Främmande teknik är spelets påhitt, men byggd på idéer som finns på riktigt: solsegel, svärmar och sonder som bygger kopior av sig själva.',
      cond: function () { return !!st.c2f.aliencraft || unitsOf('alien') > 0; } }
  ];
  var C2_BY_ID = {}; C2.forEach(function (m, i) { m.n = i; C2_BY_ID[m.id] = m; });
  function c2DoneCount() { var n = 0; for (var i = 0; i < C2.length; i++) if (st.c2[C2[i].id]) n++; return n; }
  function c2Next() { for (var i = 0; i < C2.length; i++) if (!st.c2[C2[i].id]) return C2[i]; return null; }
  function rewardText(m) {
    var p = ['+' + num(m.pts, 0) + ' p'], r = m.reward;
    if (r) {
      if (r.res) for (var k in r.res) p.push(r.res[k] + (KG[k] ? ' kg ' : ' ') + (RES_NAMES[k] || k));
      if (r.bp) p.push('ritningen ' + bpName(r.bp));
      if (r.note) p.push(r.note);
    }
    return p.join(' · ');
  }
  // Delar ut resurser/ritning. Ger false om byggmodulen saknas just nu, så att det prövas igen senare.
  function deliver(m) {
    var r = m.reward; if (!r) return true;
    delivering = true;
    try {
      if (r.res) { if (!(HR.inv && HR.inv.add)) { delivering = false; return false; } for (var k in r.res) HR.inv.add(k, r.res[k], { silent: true, force: true }); }
      if (r.bp) { if (!(HR.build && HR.build.grant)) { delivering = false; return false; } HR.build.grant(r.bp, { silent: true }); }
      if (r.unlock) { if (!(HR.build && HR.build.unlock)) { delivering = false; return false; } HR.build.unlock(r.unlock); }
    } catch (e) { HR.fail('story.reward', e); } finally { delivering = false; }
    return true;
  }
  var CREW_TOLD = { 'stand-up': 1, tour: 1, drone: 1 };
  var c2Dirty = true, c2Wait = 0, c2Retry = 0, c2Acc = 0, delivering = false;
  function pollC2(dt) {
    if (c2Wait > 0) { c2Wait -= dt; return; }
    c2Acc += dt; if (c2Acc < 1) return;      // villkoren läser andra modulers listor: en gång i sekunden räcker
    dt = c2Acc; c2Acc = 0;
    c2Retry -= dt;
    if (c2Retry <= 0) {                // belöningar som inte kunde delas ut när uppdraget blev klart
      c2Retry = 3;
      for (var j = 0; j < C2.length; j++) if (st.c2[C2[j].id] === 1 && deliver(C2[j])) { st.c2[C2[j].id] = 2; save(); }
    }
    var doneNow = [], pts = 0;
    for (var i = 0; i < C2.length; i++) {
      var m = C2[i], ok = false;
      if (st.c2[m.id]) continue;
      try { ok = !!m.cond(); } catch (e) { ok = false; }
      if (!ok) continue;
      st.c2[m.id] = 1; doneNow.push(m); pts += m.pts;
    }
    if (!doneNow.length) return;
    st.last = 2; HR.save.set(SAVE, st);             // spara före belöningen: aldrig dubbelt
    doneNow.forEach(function (m2) { if (deliver(m2)) st.c2[m2.id] = 2; HR.bus.emit('story:mission', { id: m2.id, index: m2.n, chapter: 2 }); });
    HR.save.set(SAVE, st); saveDirty = false;
    markDirty(); objKey = ''; flashObjective(); c2Wait = 2.5;
    if (HR.addScore) HR.addScore(pts);
    var next = c2Next();
    if (doneNow.length === 1) {
      HR.ui.toast('Ombord klart: ' + doneNow[0].title + ' (' + rewardText(doneNow[0]) + ')', 'ok');
      // de första stegen ombord berättar besättningen själv; ADA håller tyst så att inget krockar
      var fc2 = st.tutDone ? focus(true) : null;
      if (!CREW_TOLD[doneNow[0].id]) say('Klart: ' + doneNow[0].title + '!' + (fc2 && fc2.kind !== 'free' ? ' Nästa: ' + fc2.title + '.' : next ? '' : ' Hela kapitlet Ombord är klart.'), { tone: 'ok' });
    } else {
      HR.ui.toast('Ombord klart: ' + doneNow.map(function (x) { return x.title; }).join(', ') + ' (+' + num(pts, 0) + ' p)', 'ok');
      say('Avklarat ombord: ' + doneNow.map(function (x) { return x.title; }).join(', ') + '.' + (next ? ' Nästa: ' + next.title + '.' : ' Hela kapitlet Ombord är klart.'), { tone: 'ok' });
    }
    if (!next) later('Kapitlet Ombord är klart: du har gått på skrovet, byggt en flotta och gjort främmande teknik till din egen. Resten är fri utforskning.', { tone: 'ok' }, 'c2end');
  }
  // Vilket kapitel målkortet visar: 0 = guiden, 1 = kapitel 1, 2 = kapitel 2.
  // Guiden först; efter låsningen en paus ("mellanspel") där Tove bjuder in till rundturen; sedan guidens sista
  // steg; därefter växlar kortet mellan spåren: klarar du ett Lyssna-uppdrag visas Ombord, och tvärtom.
  function focusChapter() {
    var n2 = c2Next(), walking = S.mode === 'walk';
    if (!st.tutDone) {
      if (interActive() && n2) return 2;
      if (walking && n2 && !interOver()) return 2;
      return 0;
    }
    if (!n2) return 1;
    if (st.m >= MISSIONS.length || walking) return 2;
    return st.last === 1 ? 2 : st.last === 2 ? 1 : 2;
  }
  // ---- mellanspelet: 0/undefined = inte börjat, 1 = pågår (Tove har bjudit in), 2 = över
  function interActive() { return st.c2f.inter === 1; }
  function interOver() { return st.c2f.inter === 2; }
  var interT0 = -1, interSayT = -1;
  function crewTour() { try { return (HR.crew && HR.crew.tour && HR.crew.tour.state()) || 'none'; } catch (e) { return 'none'; } }
  function pollInter() {
    if (st.tutDone) return;
    var ci = st.c2f.inter;
    if (!ci && st.tut >= TIME_IDX) {
      if (st.c2['stand-up'] && (st.c2.tour || tourDone())) { st.c2f.inter = 2; save(); return; }
      st.c2f.inter = 1; save(); interT0 = now; objKey = ''; dirty.missions = true;
      if (S.mode !== 'walk') interSayT = now + 4.5;
      return;
    }
    if (ci !== 1) return;
    if (interT0 < 0) interT0 = now;
    var ts = crewTour();
    if (st.c2.tour || tourDone() || ts === 'done' || ts === 'skipped' || now - interT0 > 600) endInter();
  }
  function endInter() {
    if (st.c2f.inter === 2) return;
    st.c2f.inter = 2; save(); objKey = ''; dirty.missions = true; tut.t = 0; tut.hinted = false; tut.wait = 3;
    var s0 = STEPS[st.tut];
    if (s0 && !st.tutDone) later(S.mode === 'walk' ? 'När du sitter i pilotstolen igen: ' + val(s0.say) : 'Tillbaka till guiden: ' + val(s0.say), { tone: 'info' }, 'inter-back');
  }
  function focus(lite) {
    var ch = focusChapter();
    if (ch !== 2) { var c = current(); c.chapter = c.kind === 'tutorial' ? 0 : 1; return c; }
    var m = c2Next();
    return { kind: 'mission', chapter: 2, id: m.id, index: c2DoneCount(), total: C2.length, title: m.title, why: val(m.why), hint: lite ? '' : val(m.how), dock: S.mode === 'walk' ? null : (m.dock || null), points: m.pts, reward: lite ? '' : rewardText(m) };
  }
  function otherChapter() {            // det andra spårets nästa steg, om båda har något kvar
    if (!st.tutDone || S.mode === 'walk') return null;
    var n2 = c2Next(), m1 = MISSIONS[st.m]; if (!n2 || !m1) return null;
    return focusChapter() === 2 ? { chapter: 1, title: m1.title } : { chapter: 2, title: n2.title };
  }

  // Händelser från gå-läget, byggandet och mötena -> fakta för kapitel 2 och kunskapsposterna.
  var KIND_TAG = { cyborg: 'cyborg', android: 'android', 'drone-mind': 'drone', 'swarm-mind': 'swarm', 'ship-ai': 'shipai', 'uploaded-mind': 'upload', 'uplifted-animal': 'uplift',
    grey: 'grey', 'tall-grey': 'grey', mantis: 'mantis', nordic: 'nordic', 'tall-white': 'nordic', reptilian: 'reptilian', 'energy-being': 'folklore', hybrid: 'folklore' };
  var FOLK = { grey: 1, mantis: 1, nordic: 1, reptilian: 1, folklore: 1 };
  var FACTION_TAG = { 'de-stilla': 'grey', greys: 'grey', kupan: 'mantis', mantis: 'mantis', ljusfolket: 'nordic', nordics: 'nordic', fjallhovet: 'reptilian', reptilians: 'reptilian' };
  function meetKind(k) {
    if (!k || typeof k !== 'string') return;
    var t = KIND_TAG[k] || (/^human/.test(k) ? 'human' : /^robot/.test(k) ? 'robot' : '');
    if (!t) return;
    meet(t); if (FOLK[t]) meet('folklore');
  }
  function meetText(s) {               // upptäckts-id eller flaggnamn som nämner en folklorefigur
    s = String(s || '').toLowerCase();
    if (/grey|gr[aå]\b|gr[aå]-|de-stilla/.test(s)) meet('grey');
    if (/mantis|kupan/.test(s)) meet('mantis');
    if (/nordic|nordisk|ljusfolk|tall-white/.test(s)) meet('nordic');
    if (/reptil|fjallhov/.test(s)) meet('reptilian');
    meet('folklore');
  }
  function onPlace(id) {
    if (!id) return;
    fact('walked'); meet('walk');
    if (id === 'ship') { fact('ship'); meet('human'); meet('cyborg'); meet('robot'); meet('shipai'); }
    else if (id === 'hull' || id === 'eva') { fact('hull'); meet('hull'); }
    else if (id === 'port-asfalt') { fact('port'); fact('landed'); meet('land'); meet('port'); meet('human'); }
    else if (id === 'knutpunkten' || /^station[:\-]/.test(id)) { fact('station'); meet('station'); meet('human'); }
    else if (id.lastIndexOf('surface:', 0) === 0) { fact('landed'); meet('land'); }
    else if (id.lastIndexOf('world:', 0) === 0) { fact('world'); fact('landed'); meet('land'); meet('world'); if (/grey|mantis|nordic|reptil/.test(id)) meetText(id); }
    else if (id === 'saucer' || /^saucer|^encounter/.test(id)) { meet('folklore'); }
  }
  function onUnitCat(cat) {
    if (cat === 'drone') { fact('drone'); meet('drone'); meet('build'); }
    else if (cat === 'robot') { fact('robot'); meet('robot'); meet('build'); }
    else if (cat === 'swarm') { fact('swarm'); meet('swarm'); meet('build'); }
    else if (cat === 'ship') { meet('fleet'); meet('build'); }
    else if (cat === 'alien') { fact('aliencraft'); meet('aliencraft'); meet('fleet'); }
    else if (cat) meet('build');
  }
  function onItem(id) {
    id = String(id || '');
    if (/oversatt|translator/.test(id)) { fact('translator'); meet('translator'); }
    if (/plasmakl|blade/.test(id)) meet('blade');
    if (/gruvlaser|laser/.test(id)) meet('mine');
  }
  function onFlag(name, value) {
    if (!name || value === false) return;
    name = String(name);
    if (name === 'tour-done') fact('tourDone');
    else if (name === 'duel-won') { fact('duel'); meet('blade'); }
    else if (name.lastIndexOf('met:', 0) === 0) meetText(name);
    else if (name === 'met-idris') meet('cyborg'); else if (name === 'met-nit') meet('robot'); else if (name === 'met-ada') meet('shipai');
    else if (/^android-/.test(name)) meet('android');
    c2Dirty = true;
  }
  var lastLaserT = -99;
  function toolId(x) { return !x ? '' : typeof x === 'string' ? x : String(x.id || ''); }
  function laserActive() {
    if (now - lastLaserT < 4) return true;
    var w = HR.walk; if (!w || !w.active) return false;
    try { if (HR.tools) return /gruvlaser/.test(toolId(HR.tools.current)); } catch (e) {}
    var p = pid(w.place);              // verktygsmodulen saknas: räkna det som bryts till fots på en yta
    return /^(surface|world):/.test(p);
  }
  function wireC2(B) {
    B.on('place:enter', function (p) { onPlace(pid(p)); });
    B.on('mode', function (p) {
      if (p && p.mode === 'walk') {
        fact('walked'); meet('walk');
        later(touch ? 'Till fots: vänster tumme går, dra för att se dig om. Rutan mitt i bild använder saken framför dig.'
                    : 'Till fots: WASD går, musen tittar, E använder saken framför dig.', { tone: 'info' }, 'walkctl');
      } else if (p && p.mode === 'flight' && interActive() && st.c2['stand-up'] && crewTour() !== 'active') endInter();
      objKey = ''; dirty.ada = true;
    });
    B.on('interact', function (p) { var it = p && (p.item || p); if (it && it.id === 'workbench') meet('build'); });
    B.on('tour', function (p) {
      var s = p && (p.step != null ? p.step : p.id); if (s == null && typeof p === 'string') s = p;
      if (p && (p.done === true || p.finished === true)) fact('tourDone');
      if (s == null) return; s = String(s);
      if (/^(done|klar|end|finish|finished|complete)$/.test(s)) { fact('tourDone'); return; }
      var t = st.c2f.tour; if (!t || typeof t !== 'object') t = st.c2f.tour = {};
      if (!t[s]) { t[s] = 1; c2Dirty = true; save(); dirty.missions = true; objKey = ''; }
    });
    B.on('quest:done', function (p) { if (p && p.id === 'ship-tour') fact('tourDone'); c2Dirty = true; });
    B.on('build:made', function (p) {
      if (!p) return;
      var cat = p.category || (p.blueprint && p.blueprint.category) || (p.unit && p.unit.category);
      onUnitCat(cat); if (cat === 'tool') onItem(p.id || (p.blueprint && p.blueprint.id));
    });
    B.on('unit:added', function (p) { var u = p && (p.unit || p); if (u) onUnitCat(u.category); });
    B.on('unit:command', function (p) { var u = p && p.units, n = Array.isArray(u) ? u.length : typeof u === 'number' ? u : 1; if (n > 0) fact('command'); });
    B.on('inv:item', function (p) { if (p) onItem(p.id || (p.blueprint && (p.blueprint.id || p.blueprint))); });
    B.on('tool:use', function (p) { var id = toolId(p && (p.id || p.tool)); if (/gruvlaser/.test(id)) { lastLaserT = now; meet('mine'); } else if (/plasmakl/.test(id)) meet('blade'); else if (/oversatt/.test(id)) meet('translator'); });
    B.on('tool:equip', function (p) { var id = toolId(p && p.id); if (/plasmakl/.test(id)) meet('blade'); });
    B.on('inv', function (p) {
      if (!p || !(p.delta > 0) || !KG[p.id] || st.c2.mine || !S.started || delivering) return;
      if (!laserActive()) return;
      st.c2f.mined = (+st.c2f.mined || 0) + p.delta; c2Dirty = true; save(); dirty.missions = true; meet('mine');
    });
    B.on('rep', function (p) {
      if (!p) return;
      var f = String(p.faction || ''); if (FACTION_TAG[f]) meetText(f); if (/overforda|uploaded/.test(f)) meet('upload'); if (/vattenhal|pact/.test(f)) meet('uplift');
      meet('rep');
      if (!(p.delta > 0) || CREW_FACTION[f] || !f) return;
      var r = st.c2f.rep; if (!r || typeof r !== 'object') r = st.c2f.rep = {};
      r[f] = (r[f] || 0) + p.delta; c2Dirty = true; save(); dirty.missions = true;
    });
    B.on('flag', function (p) { if (p) onFlag(p.name, p.value); });
    B.on('dialog:open', function (p) { if (!p) return; var t = p.tree || {}; meetKind(t.speakerKind); if (p.npc) meetKind(p.npc.kind || p.npc.kindId); if (p.kind) meetKind(p.kind); });
    B.on('dialog:line', function (p) { var n = p && p.node; if (n && typeof n.speaker === 'string' && KIND_TAG[n.speaker]) meetKind(n.speaker); });
    B.on('dialog:close', function () { c2Dirty = true; });
    B.on('discover', function (p) {
      var id = p && p.id ? String(p.id) : ''; if (!id) return;
      if (id.lastIndexOf('encounter:', 0) === 0) meetText(id);
      else if (id.lastIndexOf('being:', 0) === 0 || id.lastIndexOf('kind:', 0) === 0) meetKind(id.slice(id.indexOf(':') + 1));
    });
    B.on('ready', function () { c2Dirty = true; syncC2(); });
  }
  // Läser av spelets läge (det som kan ha hänt utan att en händelse nådde hit, t.ex. före en omladdning).
  function syncC2() {
    c2Dirty = false;
    try {
      var w = HR.walk; if (w && w.active && w.place) onPlace(pid(w.place));
      var L = HR.landing && HR.landing.current;
      if (L) { var pl = (L.site && (L.site.placeId || L.site.id)) || L.placeId || ''; if (pl !== 'knutpunkten') { fact('landed'); meet('land'); } if (pl) onPlace(String(pl)); }
      if (unitsOf('drone') > 0) onUnitCat('drone');
      if (unitsOf('robot') > 0) onUnitCat('robot');
      if (unitsOf('swarm') > 0) onUnitCat('swarm');
      if (unitsOf('ship') > 0) onUnitCat('ship');
      if (unitsOf('alien') > 0) onUnitCat('alien');
      if (hasItem('oversattare')) onItem('oversattare');
      if (hasItem('plasmaklinga')) meet('blade');
      if (flagOn('tour-done')) fact('tourDone');
      if (flagOn('duel-won')) onFlag('duel-won', true);
      if (HR.flags && HR.flags.all) { var F = HR.flags.all() || {}; for (var k in F) if (F[k] && (k.lastIndexOf('met', 0) === 0 || /^android-/.test(k))) onFlag(k, F[k]); }
      if (HR.build && HR.build.check) {
        if (HR.build.check('visit:port-asfalt').ok) { fact('port'); fact('landed'); meet('port'); meet('land'); }
        if (HR.build.check('visit:knutpunkten').ok) { fact('station'); meet('station'); }
      }
      var d = D(); for (var id in d) if (id.lastIndexOf('encounter:', 0) === 0) meetText(id);
      if (repBest() > 0) meet('rep');
    } catch (e) { HR.fail('story.sync', e); }
  }

  // ------------------------------------------------------------------ ADA: när får hon prata?
  var now = 0, quietUntil = 0, inTunnel = false, lastOther = -99, lastOwn = -99, lastUnsol = -99, lastActivity = 0, own = false;
  function quiet() { return now < quietUntil || inTunnel || !S.control || S.modal; }
  function say(text, o) { own = true; try { HR.say(text, o); } finally { own = false; } lastOwn = now; }
  function unsolicited(text, o) {
    if (!S.started || quiet() || now - lastUnsol < 12 || now - lastOther < 6 || now - lastOwn < 6) return false;
    lastUnsol = now; say(text, o); return true;
  }
  var pending = [];                  // rader som väntar på en lugn stund (högst en per ~12 s)
  function later(text, o, key, cond) {
    if (key) { if (st.said[key]) return; st.said[key] = 1; save(); }
    if (pending.length < 4) pending.push({ text: text, o: o || {}, born: now, cond: cond || null });
  }

  // ------------------------------------------------------------------ stil
  var css = [
    '.story-obj{display:block;width:auto;max-width:320px;min-width:150px;text-align:left;font:500 12.5px/1.35 var(--f-body);color:var(--text);background:var(--glass);',
    ' border:1px solid var(--line);border-left:3px solid var(--signal);border-radius:10px;padding:0 10px;cursor:pointer;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);}',
    '.story-obj.done{border-left-color:var(--ok);} .story-obj.c2{border-left-color:var(--cold);} .story-obj.c2 .story-obj-k{color:var(--cold);}',
    '.story-obj-h{display:none;margin:-4px 0 8px;font:500 12px/1.35 var(--f-body);color:#cdd2dc;overflow:hidden;display:none;-webkit-box-orient:vertical;-webkit-line-clamp:2;}',
    '.story-obj.hint .story-obj-h{display:-webkit-box;}',
    '.story-obj.hint{animation:storyhint 1.2s ease-out 1;}',
    '@keyframes storyhint{0%{transform:translateX(-6px);opacity:.4}100%{transform:none;opacity:1}}',
    '.story-obj-line{display:flex;align-items:center;gap:7px;height:40px;min-width:0;}',
    '.story-obj-k{flex:none;font:700 9.5px/1 var(--f-display);letter-spacing:.14em;color:var(--signal);}',
    '.story-obj-t{flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600;}',
    '.story-obj-n{flex:none;font:500 10px/1 var(--f-mono);color:var(--dim);}',
    '.story-obj-more{display:none;padding:0 0 10px;color:#cdd2dc;font-size:12.5px;white-space:normal;max-height:min(250px,38vh);overflow:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;}',
    '.story-obj.open .story-obj-more{display:block;} .story-obj.open .story-obj-t{white-space:normal;}',
    '.story-obj.open .story-obj-line{height:auto;min-height:40px;padding:6px 0;}',
    '.story-obj-more b{display:block;font:700 9.5px/1 var(--f-display);letter-spacing:.12em;color:var(--cold);margin:6px 0 3px;}',
    '.story-obj-sw{display:block;margin-top:10px;padding:9px 10px;min-height:40px;box-sizing:border-box;border:1px solid var(--line);border-radius:8px;color:var(--signal);font-weight:600;}',
    '.story-m.tap{cursor:pointer;} .story-m.open2 .story-dot{border-color:var(--cold);color:var(--cold);}',
    '.story-rew{font:500 11px/1.4 var(--f-mono);color:var(--ok);margin-top:4px;overflow-wrap:anywhere;}',
    '.story-ctl{border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin:0 0 12px;font-size:13px;color:#d6dae2;}',
    '.story-ctl h4{margin:0 0 6px;font:700 10.5px/1.2 var(--f-display);letter-spacing:.12em;text-transform:uppercase;color:var(--cold);}',
    '.story-ctl p{margin:6px 0 0;overflow-wrap:anywhere;} .story-ctl p b{color:var(--signal);font-weight:600;} .story-ctl p.dim{color:var(--dim);font-size:12.5px;}',
    '.story-obj.flash{animation:storyflash 1.1s ease-out;}',
    '@keyframes storyflash{0%{box-shadow:0 0 0 0 rgba(143,227,162,.8);border-color:var(--ok);}100%{box-shadow:0 0 0 14px rgba(143,227,162,0);}}',
    '@media (max-width:560px){.story-obj{max-width:230px;}}',
    '@media (max-height:480px){.story-obj{max-width:230px;}}',
    '.story-tabs{display:flex;gap:4px;margin:0 0 10px;}',
    '.story-tab{flex:1 1 0;min-width:0;min-height:40px;padding:4px 2px;font:600 11.5px/1.1 var(--f-display);letter-spacing:.04em;color:var(--dim);background:transparent;',
    ' border:1px solid var(--line);border-radius:9px;cursor:pointer;overflow:hidden;text-overflow:ellipsis;}',
    '.story-tab.on{color:#1a1206;background:var(--signal);border-color:var(--signal);}',
    '.story-tab i{font:500 10px/1 var(--f-mono);font-style:normal;opacity:.8;margin-left:3px;}',
    '.story-rank{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:4px;}',
    '.story-rank b{font:700 15px/1.2 var(--f-display);letter-spacing:.04em;color:var(--text);}',
    '.story-bar{height:5px;border-radius:3px;background:rgba(255,255,255,.08);overflow:hidden;margin:2px 0 4px;}',
    '.story-bar i{display:block;height:100%;background:var(--signal);border-radius:3px;}',
    '.story-h{font:700 10.5px/1 var(--f-display);letter-spacing:.14em;text-transform:uppercase;color:var(--cold);margin:14px 0 6px;}',
    '.story-m{display:flex;gap:9px;align-items:flex-start;padding:8px 0;border-top:1px solid rgba(160,190,230,.1);font-size:13.5px;}',
    '.story-m .story-dot{flex:none;width:20px;height:20px;border-radius:50%;border:1.5px solid var(--line);display:flex;align-items:center;justify-content:center;font:700 11px/1 var(--f-mono);color:var(--dim);margin-top:1px;}',
    '.story-m.done .story-dot{background:var(--ok);border-color:var(--ok);color:#06240d;}',
    '.story-m.cur .story-dot{border-color:var(--signal);color:var(--signal);box-shadow:0 0 10px rgba(255,179,71,.45);}',
    '.story-m.lock{color:var(--dim);} .story-m.done .story-mt{color:#b9c0cc;}',
    '.story-mb{flex:1 1 auto;min-width:0;} .story-mt{font-weight:600;overflow-wrap:anywhere;}',
    '.story-m .story-pts{flex:none;font:500 11px/1.6 var(--f-mono);color:var(--dim);white-space:nowrap;}',
    '.story-m.done .story-pts{color:var(--ok);}',
    '.story-sub{font-size:12.5px;color:#c4c9d4;margin-top:3px;overflow-wrap:anywhere;} .story-sub.hint{color:var(--signal);}',
    '.story-early{font:500 10.5px/1 var(--f-mono);color:var(--ok);margin-top:4px;}',
    '.story-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;}',
    '.story-grp{display:flex;width:100%;align-items:center;justify-content:space-between;gap:8px;min-height:42px;padding:6px 10px;margin-top:6px;text-align:left;',
    ' font:600 13px/1.2 var(--f-display);letter-spacing:.04em;color:var(--text);background:rgba(255,255,255,.045);border:1px solid var(--line);border-radius:9px;cursor:pointer;}',
    '.story-grp span:last-child{flex:none;font:500 11px/1 var(--f-mono);color:var(--dim);}',
    '.story-grp.open{border-color:rgba(255,179,71,.5);}',
    '.story-row{display:block;width:100%;text-align:left;min-height:40px;padding:8px 4px 8px 10px;background:transparent;border:0;border-bottom:1px solid rgba(160,190,230,.1);',
    ' color:var(--text);font:400 13.5px/1.4 var(--f-body);cursor:pointer;}',
    '.story-row-h{display:flex;align-items:center;gap:8px;min-width:0;}',
    '.story-row-t{flex:1 1 auto;min-width:0;font-weight:600;overflow-wrap:anywhere;}',
    '.story-row .tag{flex:none;}',
    '.story-row-m{font:500 10.5px/1.3 var(--f-mono);color:var(--dim);margin-top:3px;}',
    '.story-row-x{display:none;margin-top:6px;color:#cdd2dc;font-size:13px;overflow-wrap:anywhere;-webkit-user-select:text;user-select:text;}',
    '.story-row.open .story-row-x{display:block;}',
    '.story-row.locked{cursor:default;} .story-row.locked .story-row-t{color:var(--dim);font-weight:500;}',
    '.story-src{display:block;margin-top:5px;font:500 10.5px/1.3 var(--f-mono);color:var(--dim);}',
    '.story-empty{color:var(--dim);font-size:13px;padding:10px 0;}',
    '.story-ada{padding:8px 0 8px 10px;border-left:2px solid var(--signal);margin:0 0 8px;font-size:13.5px;-webkit-user-select:text;user-select:text;}',
    '.story-ada.tone-warn{border-left-color:var(--warn);} .story-ada.tone-alien{border-left-color:var(--hyper);} .story-ada.tone-science{border-left-color:var(--cold);} .story-ada.tone-ok{border-left-color:var(--ok);}',
    '.story-ada small{display:block;font:500 10px/1 var(--f-mono);color:var(--dim);margin-bottom:4px;letter-spacing:.06em;}',
    '.story-stats{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0;}',
    '.story-stat{border:1px solid var(--line);border-radius:10px;padding:10px 12px;min-width:0;}',
    '.story-stat b{display:block;font:700 22px/1.1 var(--f-display);color:var(--text);} .story-stat span{font-size:12px;color:var(--dim);}',
    '.story-stat.real b{color:var(--cold);} .story-stat.fic b{color:var(--hyper);} .story-stat.the b{color:var(--signal);}',
    '.story-p{font-size:14px;color:#d6dae2;margin:8px 0;} .story-p.small{font-size:12.5px;color:var(--dim);}',
    '.story-drake{border-left:3px solid var(--cold);padding:8px 0 8px 12px;margin:12px 0;font-size:13.5px;color:#d6dae2;}',
    '.story-drake .mono{display:block;color:var(--cold);margin-bottom:5px;font-size:13px;}'
  ].join('\n');

  // ------------------------------------------------------------------ målkortet
  var obj = null, objK = null, objT = null, objN = null, objMore = null, objOpen = false, objKey = '', objHint = null, objFresh = -99, objHintOn = null, objHidden = null, objLastId = '';
  function buildObjective() {
    if (!HR.ui.side) return;
    objT = el('span', { class: 'story-obj-t' }); objN = el('span', { class: 'story-obj-n' }); objMore = el('div', { class: 'story-obj-more' });
    objHint = el('span', { class: 'story-obj-h' });
    obj = el('button', { class: 'story-obj hide', type: 'button', 'aria-label': 'Aktuellt mål – öppnar loggen' }, [el('div', { class: 'story-obj-line' }, [objK = el('span', { class: 'story-obj-k', text: 'MÅL' }), objT, objN]), objHint]);
    HR.ui.help(obj, 'Ditt aktuella mål och kort hur du gör. Tryck för att öppna loggen med hela förklaringen, belöningen och båda spåren.');
    obj.addEventListener('click', function () {
      if (document.body.classList.contains('helpmode')) return;
      var c = focus(true);
      tab = 'missions'; openGroups['ch:1'] = c.chapter === 1; openGroups['ch:2'] = c.chapter === 2;
      if (c.chapter === 2) openRows['m:' + c.id] = true;
      var p = HR.ui.panel('log'); if (p) p.open();
      objFresh = now;
    });
    HR.ui.side.appendChild(obj);
  }
  function refreshObjective() {
    if (!obj) return;
    var c = focus(true), key = c.chapter + c.id + '|' + c.index + '|' + S.mode;
    if (key !== objKey) {
      if (objLastId !== c.chapter + c.id) { objLastId = c.chapter + c.id; objFresh = now; }
      objKey = key;
      objT.textContent = c.title;
      if (objK) objK.textContent = c.chapter === 2 ? 'OMBORD' : c.chapter === 0 ? 'GUIDE' : 'MÅL';
      objN.textContent = c.kind === 'free' ? '✓' : (c.chapter === 2 && !st.tutDone) ? '' : (c.chapter === 2 ? c.index : c.index + 1) + '/' + c.total;
      obj.classList.toggle('done', c.kind === 'free');
      obj.classList.toggle('c2', c.chapter === 2);
      var h = c.chapter === 2 ? val(C2_BY_ID[c.id] && C2_BY_ID[c.id].how) : c.hint;
      objHint.textContent = h || '';
      objHintOn = null;
    }
    // kort tips under rubriken: när målet är nytt och när spelaren verkar ha fastnat
    var age = now - objFresh, hintOn = c.kind !== 'free' && !!objHint.textContent && (age < 25 || age > 70);
    if (hintOn !== objHintOn) { objHintOn = hintOn; obj.classList.toggle('hint', hintOn); }
    // rundturens eget kort (crew.js) visar stegen medan turen pågår: då behövs inte det här
    var hide = !S.started || (HR.crew && HR.crew.tour && HR.crew.tour.cardShown && HR.crew.tour.cardShown());
    if (hide !== objHidden) { objHidden = hide; obj.classList.toggle('hide', hide); }
    // dator: kortet sist i #side (längst ner, nära blicken). Mobil: #side är en kort kolumn upptill som kan
    // rulla, så målet ligger först (efter rundturens kort) och HUD:ens objektkort under det.
    var side = obj.parentNode;
    if (side) {
      if (!touch) { if (side.lastElementChild !== obj) side.appendChild(obj); }
      else {
        var ce = side.querySelector('.crew-obj'), want = ce && ce.parentNode === side ? ce.nextElementSibling : side.firstElementChild;
        if (want !== obj) side.insertBefore(obj, want || null);
      }
    }
    setDockAlert(S.started && !hide ? c.dock : null);
  }
  function setTrack(ch) { st.last = ch; save(); objKey = ''; dirty.missions = true; refreshObjective(); render(true); }
  function flashObjective() { if (!obj) return; obj.classList.remove('flash'); void obj.offsetWidth; obj.classList.add('flash'); }
  var alertId = null;
  function setDockAlert(id) {
    if (alertId && alertId !== id) { var o = document.getElementById('dock-' + alertId); if (o) o.classList.remove('alert'); alertId = null; }
    if (!id) return;
    var b = document.getElementById('dock-' + id); if (!b) return;
    var on = b.classList.contains('on');
    if (on) { if (alertId === id) { b.classList.remove('alert'); alertId = null; } return; }
    if (b.classList.contains('alert')) return;      // redan pulserande (kanske av en annan modul) – rör den inte
    b.classList.add('alert'); alertId = id;
  }

  // ------------------------------------------------------------------ kodex (Kunskap)
  var CATS = [
    { id: 'radio', name: 'Radio & SETI' }, { id: 'bh', name: 'Svarta hål' }, { id: 'wh', name: 'Maskhål & kvant' },
    { id: 'cosmos', name: 'Kosmos & tid' }, { id: 'life', name: 'Liv & civilisationer' },
    { id: 'ombord', name: 'Ombord & bygge' }, { id: 'beings', name: 'Varelser & sinnen' }
  ];
  var CODEX = [];
  function addCodex(cat, list, sort, map) {
    arr(list).forEach(function (it, i) {
      var e = map(it, i) || {};
      CODEX.push({ key: cat + ':' + sort + ':' + (it.id != null ? it.id : i), cat: cat, sort: e.sort || sort, title: e.title || it.title || it.name || String(it.id), text: e.text || it.text || it.desc || '',
        real: it.real === undefined ? true : it.real, source: it.source || '', base: i % 4 === 0, link: e.link || null, alt: e.alt || '', lockHint: e.lockHint || '', slot: -1 });
    });
  }
  function buildCodex() {
    var seti = DATA.seti || {}, wv = DATA.waves || {}, bh = DATA.blackholes || {}, wh = DATA.wormholes || {}, cv = DATA.civs || {}, tg = DATA.targets || {}, ms = DATA.messages || {};
    addCodex('radio', seti.concepts, 'Begrepp', function () { return {}; });
    addCodex('radio', wv.concepts, 'Vågor', function () { return {}; });
    addCodex('radio', seti.events, 'SETI', function (e) {
      return { sort: 'SETI ' + (e.year || ''), title: e.name, text: e.desc + (e.explanation ? ' ' + e.explanation : '') + (e.freq ? ' Frekvens: ' + fq(e.freq) + '.' : ''),
        link: e.freq ? { disc: 'echo:' + e.id, freq: e.freq, tuneKey: 'e:' + e.id } : null, lockHint: e.freq ? 'ratta in ekot på ' + fq(e.freq) : '' };
    });
    addCodex('radio', ms.background, 'Meddelanden', function () { return {}; });
    addCodex('radio', LINES, 'Linje', function (l) {
      return { title: l.name, text: l.desc + ' Frekvens: ' + fq(l.freq) + (l.species ? ' · ' + l.species : '') + '.', link: { disc: 'line:' + l.id, freq: l.freq, tuneKey: l.id }, lockHint: 'ställ in ' + fq(l.freq) };
    });
    addCodex('bh', bh.concepts, 'Begrepp', function (c) { return { alt: 'bh:concept-' + c.id }; });
    addCodex('wh', wh.concepts, 'Maskhål', function (c) { return { alt: 'wh:concept-' + c.id }; });
    addCodex('wh', wh.quantum, 'Kvant', function (q) { return { text: q.text + (q.analogy ? ' ' + q.analogy : ''), alt: 'wh:concept-' + q.id }; });
    addCodex('cosmos', EPOCHS, 'Epok', function (e) {
      return { title: e.name, text: e.desc + ' ' + arr(e.facts).join(' ') + ' Tid: ' + (e.timeLabel || '') + '.', link: { epoch: e.id }, lockHint: 'res hit på tidsaxeln' };
    });
    addCodex('cosmos', TL.milestones, 'Milstolpe', function (m) {
      var ep = HR.epochAt ? HR.epochAt(m.logT) : null;
      return { title: m.name, text: m.desc + ' Tidpunkt: ' + U.fmtTime(m.logT) + ' efter Big Bang.', link: ep ? { epoch: ep.id } : null, alt: 'epoch:ms-' + m.id, lockHint: ep ? 'besök ' + ep.name.split(' – ')[0] : '' };
    });
    if (TL.cmb && TL.cmb.note) CODEX.push({ key: 'cosmos:cmb', cat: 'cosmos', sort: 'Strålning', title: 'Bakgrundsstrålningen i siffror', text: TL.cmb.note, real: true, source: 'COBE/FIRAS; Planck 2018', base: true, link: null, lockHint: '', slot: -1 });
    addCodex('life', cv.fermi, 'Fermi', function () { return { alt: 'civ:fermi' }; });
    addCodex('life', tg.habitability, 'Beboelighet', function () { return {}; });
    addCodex('life', cv.kardashev, 'Kardasjev', function (k) { return { title: k.name, text: k.desc + (k.example ? ' ' + k.example : ''), alt: 'civ:kardashev' }; });
    addCodex('life', cv.technosignatures, 'Teknosignatur', function (t) { return { title: t.name, text: t.desc + (t.freq ? ' Frekvens: ' + fq(t.freq) + '.' : ''), alt: 'civ:techno-' + t.id }; });
    addCodex('life', cv.megastructures, 'Megastruktur', function (m) { return { title: m.name, text: m.desc + (m.kardashevNeeded != null ? ' Kräver ungefär Kardasjev ' + num(m.kardashevNeeded, 1) + '.' : ''), alt: 'civ:mega-' + m.id }; });
    if (cv.drake && cv.drake.params) {
      CODEX.push({ key: 'life:drake', cat: 'life', sort: 'Drake', title: 'Drakes ekvation: ' + cv.drake.formula, real: true, source: 'Drake 1961', base: true, link: null, lockHint: '', slot: -1,
        text: cv.drake.note + ' ' + cv.drake.params.map(function (p) { return p.symbol + ' = ' + p.name.toLowerCase() + (p.measured ? ' (uppmätt)' : ' (gissning)'); }).join(' · ') + '.' });
    }
    // ---- kapitel 2: system ombord och varelser. need = taggen i st.met som låser upp posten (första mötet med saken).
    function cx(cat, id, sort, title, real, need, lockHint, text, source) {
      CODEX.push({ key: cat + ':' + id, cat: cat, sort: sort, title: title, text: text, real: real, source: source || '', base: !need, need: need || '', link: null, alt: '', lockHint: lockHint || '', slot: -1 });
    }
    cx('ombord', 'walk', 'System', 'Lyssnaren och gå-läget', false, 'walk', 'res dig ur pilotstolen',
      'Fraktaren Lyssnaren är spelets påhitt: cockpit, korridor, holobord, verkstad, hytt och luftsluss. Till fots rör du dig i meter i stället för i rymdens enheter, och skeppet står parkerat där du lämnade det. Verkligt: sedan november 2000 har det alltid bott människor ombord på ett rymdskepp, den internationella rymdstationen ISS.', 'NASA: ISS');
    cx('ombord', 'hull', 'System', 'Skrovet och rymdpromenader', 'theory', 'hull', 'gå ut genom luftslussen',
      'Den första rymdpromenaden gjorde Aleksej Leonov den 18 mars 1965; den varade drygt tolv minuter. Riktiga astronauter håller sig fast med linor och handtag. Magnetstövlar att gå i är en gammal idé som aldrig har använts i tjänst – i spelet fungerar de.', 'Roskosmos; NASA');
    cx('ombord', 'land', 'System', 'Landning', true, 'land', 'landa på månen eller Mars',
      'Tolv människor har gått på månen, alla i Apolloprogrammet 1969–1972. På Mars har bara robotar landat; den första landaren som arbetade länge på ytan var Viking 1 år 1976. Spelets landningar är förkortade: en verklig nedstigning till Mars yta tar omkring sju minuter och sker helt automatiskt.', 'NASA');
    cx('ombord', 'mine', 'System', 'Gruvlasern och råvarorna', 'theory', 'mine', 'bryt malm med gruvlasern',
      'Att bryta råvaror på andra himlakroppar har ingen gjort i stor skala, men grunden är provad: instrumentet MOXIE på rovern Perseverance gjorde syre av Mars koldioxid 2021, och sonderna Hayabusa2 och OSIRIS-REx har hämtat hem prov från asteroider. Asteroider av järn-nickel finns på riktigt. Handlasern är påhittad.', 'NASA/JPL; JAXA');
    cx('ombord', 'build', 'System', 'Byggbänken och fabrikatorn', 'theory', 'build', 'bygg något i Bygg',
      'I spelet blir råvaror till färdiga maskiner på några sekunder. Verkligheten är långsammare men på väg: sedan 2014 finns en 3D-skrivare på ISS som skriver ut verktyg i plast. En maskin som bygger vad som helst av rå malm finns inte.', 'NASA: 3D Printing in Zero-G');
    cx('ombord', 'rep', 'System', 'Rykte och fraktioner', false, 'rep', 'prata med folk tills ryktet ändras',
      'Varje grupp du möter minns vad du gör. Högt rykte ger bättre priser, ritningar och tillträde; lågt rykte stänger dörrar. Fraktionerna är påhittade, från Asfaltsgillet i hamnen till folklorens besökare.');
    cx('ombord', 'port', 'Plats', 'Port Asfalt', false, 'port', 'besök Port Asfalt på Mars',
      'En påhittad rymdhamn på Mars: asfalt, neon, verkstäder och handel. Verkligt är planeten runt omkring. Tyngdkraften är 3,71 m/s², 38 procent av jordens, luften är nästan ren koldioxid med under en procent av jordens tryck, och ingen människa har varit där.', 'NASA Mars Fact Sheet');
    cx('ombord', 'station', 'Plats', 'Stationen Knutpunkten', false, 'station', 'docka vid Knutpunkten',
      'Knutpunkten är spelets påhittade mötesplats i omloppsbana nära jorden. Förebilden finns: ISS går runt jorden på cirka 400 kilometers höjd, ett varv på ungefär 90 minuter, och har varit bemannad utan avbrott sedan den 2 november 2000.', 'NASA: ISS');
    cx('ombord', 'translator', 'Verktyg', 'Översättaren', false, 'translator', 'skaffa översättaren',
      'En apparat som tolkar främmande språk direkt är fiktion. Ingen vet ens om ett främmande meddelande går att förstå. Det närmaste som finns är idéer om språk byggda på matematik, som Hans Freudenthals Lincos från 1960, och det är därför spelets meddelanden börjar med primtal.', 'Freudenthal 1960');
    cx('ombord', 'blade', 'Verktyg', 'Plasmaklingan', false, 'blade', 'bygg eller pröva plasmaklingan',
      'Ett blad av instängd plasma är ren fiktion. Riktig plasma är gas så het att atomerna tappat sina elektroner; den måste hållas på plats av starka magnetfält, som i fusionsreaktorer, och strålar bort sin värme åt alla håll. Ingen känd fysik ger den en skarp kant.');
    cx('ombord', 'fleet', 'System', 'Skepp och flottor', 'theory', 'fleet', 'bygg ett skepp',
      'Dina byggda skepp följer Lyssnaren i formation och kan bryta, spana och bära. Förarlösa farkoster som samarbetar finns redan som satellitkonstellationer. Ljusseglet bygger på ett riktigt förslag: Breakthrough Starshot presenterades 2016 och vill skjuta gramlätta sonder mot Alfa Centauri med laser.', 'Breakthrough Initiatives 2016');
    cx('ombord', 'aliencraft', 'System', 'Främmande farkoster', false, 'aliencraft', 'bygg något under Alienteknik',
      'Samlarskivor, kupskepp och spanarskivor är spelets påhitt. Ingen främmande farkost har någonsin hittats eller undersökts. Idéerna bakom är lånade från sådant som går att räkna på: solsegel, svärmar och sonder som bygger kopior av sig själva.');
    cx('ombord', 'world', 'Plats', 'Främmande världar', false, 'world', 'landa på en främmande arts värld',
      'Spelets bosättningar är påhittade. Verkligt: över 5 000 planeter runt andra stjärnor är bekräftade sedan den första runt en solliknande stjärna hittades 1995. Vi känner storlek och omloppstid för många, luftens sammansättning för några få, och liv för ingen.', 'NASA Exoplanet Archive');

    cx('beings', 'folklore-seti', 'Viktigt', 'Folklore och vetenskap är olika saker', true, '', '',
      'De grå, mantis, de nordiska och reptilerna i spelet kommer ur ufo-folkloren: berättelser som spridits sedan 1940-talet. Det finns inga belagda bevis för att någon sådan varelse eller farkost har besökt jorden. Sökandet efter liv är däremot riktig vetenskap: SETI har lyssnat efter radiosignaler sedan Projekt Ozma 1960, och i dag söker man teknosignaturer med stora radioteleskop. Hittills har ingenting hittats.', 'SETI Institute; Breakthrough Listen');
    cx('beings', 'human', 'Varelse', 'Människor i rymden', true, 'human', 'möt besättningen ombord',
      'Jurij Gagarin blev den första människan i rymden den 12 april 1961. Sedan dess har över 600 personer varit där. Besättningen på Lyssnaren och folket i hamnarna är påhittade personer, men yrkena finns: pilot, tekniker, forskare, handlare.', 'Roskosmos; NASA');
    cx('beings', 'cyborg', 'Varelse', 'Cyborger', 'theory', 'cyborg', 'möt Idris ombord',
      'Ordet cyborg myntades 1960 av Manfred Clynes och Nathan Kline. Början finns redan: pacemakrar, cochleaimplantat som ger döva hörsel och proteser som styrs av nervsignaler. En människa som Idris, med hörseln kopplad rakt in i en radiomottagare, är fortfarande teori.', 'Clynes & Kline 1960');
    cx('beings', 'android', 'Varelse', 'Androider', 'theory', 'android', 'prata med en android',
      'En android är en maskin byggd i människoform. Människolika robotar som går och griper finns som prototyper. Om en maskin kan tänka eller känna som en människa vet ingen, och det finns inget test som avgör saken.');
    cx('beings', 'robot', 'Varelse', 'Robotar', true, 'robot', 'möt Nit eller bygg en robot',
      'Den första industriroboten, Unimate, började arbeta i en bilfabrik 1961. I dag finns miljontals robotar i fabriker, och robotar har arbetat i rymden länge: rymdstationens robotarmar och roverna på Mars. Nit, som pratar och frågar, är påhittad.', 'IFR; NASA');
    cx('beings', 'drone', 'Varelse', 'Drönarsinnen', 'theory', 'drone', 'bygg en drönare',
      'Drönare som flyger själva efter en plan finns överallt, och helikoptern Ingenuity flög på Mars utan att någon styrde i realtid – radiosignalen dit tar flera minuter. En drönare med eget omdöme och personlighet är teori.', 'NASA/JPL');
    cx('beings', 'swarm', 'Varelse', 'Svärmsinnen', 'theory', 'swarm', 'bygg en svärm',
      'I en svärm följer varje del enkla regler, och helheten gör något ingen del kan ensam – som myror och fiskstim. År 2014 fick forskare vid Harvard 1 024 små robotar att själva ordna sig i former. Att en svärm skulle bli ett eget medvetande är spekulation.', 'Rubenstein m.fl., Science 2014');
    cx('beings', 'shipai', 'Varelse', 'Skepps-AI', 'theory', 'shipai', 'möt ADA ombord',
      'ADA är skeppets dator och visar sig som ett hologram. Autopiloter och datorer som fattar egna beslut finns: rymdsonder måste klara sig själva när signalen hem tar timmar. En självständig skeppsintelligens med egen vilja är teori.');
    cx('beings', 'upload', 'Varelse', 'Överförda sinnen', 'theory', 'upload', 'möt ett överfört sinne',
      'Tanken är att kartlägga en hjärna så noga att den kan köras i en dator. Det som faktiskt är gjort: rundmasken C. elegans alla 302 nervceller kartlades 1986, och 2024 blev en hel bananflugehjärna med omkring 139 000 nervceller klar. En människohjärna har runt 86 miljarder. Ingen vet om en kopia skulle vara medveten.', 'White m.fl. 1986; FlyWire 2024');
    cx('beings', 'uplift', 'Varelse', 'Lyfta djur', false, 'uplift', 'möt ett lyft djur',
      'Djur som gjorts talande med genteknik är påhitt. Verkligt är hur klipska vissa djur är utan hjälp: nykaledonska kråkor tillverkar egna verktyg, och bläckfiskar löser pussel. Intelligens har uppstått flera gånger på jorden, på helt olika vägar.');
    cx('beings', 'grey', 'UFO-folklore', 'De grå', false, 'grey', 'möt de grå',
      'Folklore, inte fakta. Bilden av en liten grå varelse med stort huvud och mörka ögon slog igenom efter Betty och Barney Hills berättelse om en natt i New Hampshire 1961, och spreds sedan genom böcker och film. Att berättelsen berättades är verklig kulturhistoria; ingenting belägger att händelsen ägde rum. I spelet är de grå fiktion.');
    cx('beings', 'mantis', 'UFO-folklore', 'Mantis', false, 'mantis', 'möt en mantis',
      'Folklore, inte fakta. Höga varelser som liknar bönsyrsor dyker upp i bortförandeberättelser från 1980- och 90-talen. Det finns inga belagda möten och inga fysiska spår. I spelet är de fiktion.');
    cx('beings', 'nordic', 'UFO-folklore', 'De nordiska', false, 'nordic', 'möt de nordiska',
      'Folklore, inte fakta. På 1950-talet berättade så kallade kontaktpersoner, mest känd George Adamski från 1952, om långa, ljusa, människolika besökare med fredsbudskap. Berättelserna speglar sin tids rädsla för atomkrig; inga bevis har någonsin lagts fram. I spelet är de fiktion.');
    cx('beings', 'reptilian', 'UFO-folklore', 'Reptilerna', false, 'reptilian', 'möt en reptil',
      'Folklore, inte fakta. Ormfolk finns i gamla myter, och tanken på förklädda reptilvarelser spreds genom konspirationsteorier på 1990-talet. Den är helt grundlös. I spelet är reptilerna påhittade figurer och ingenting annat.');
    addCodex('beings', DATA.beings && DATA.beings.concepts, 'Begrepp', function () { return {}; });
    // platsnummer bland de allmänt låsta posterna i varje kategori
    var n = {};
    CODEX.forEach(function (e) { if (!e.base && !e.link) { n[e.cat] = (n[e.cat] || 0) + 1; e.slot = n[e.cat]; } });
  }
  var catProg = { radio: 0, bh: 0, wh: 0, cosmos: 0, life: 0, ombord: 0, beings: 0 }, allDone = false;
  function computeCatProgress() {
    var d = D(), c = { source: 0, echo: 0, line: 0, bh: 0, wh: 0, hyper: 0, civ: 0, planet: 0, star: 0, deep: 0 };
    for (var k in d) { var p = k.slice(0, k.indexOf(':')); if (c[p] != null) c[p]++; }
    var md = st.tutDone ? st.m : 0; allDone = st.m >= MISSIONS.length;
    catProg.radio = c.source + c.echo + c.line + md;
    catProg.bh = c.bh * 2 + (st.flags.photon ? 3 : 0) + (st.flags.bhNear ? 2 : 0) + md;
    catProg.wh = c.wh * 2 + c.hyper * 2 + (st.flags.wormhole ? 4 : 0) + md;
    catProg.life = c.civ * 2 + contactCount() * 3 + decodedCount() * 2 + c.planet + Math.floor((c.star + c.deep) / 2) + md;
    catProg.cosmos = md;
    var mt = 0; for (var q in st.met) mt++;
    catProg.ombord = c2DoneCount(); catProg.beings = mt + c2DoneCount();
  }
  function unlocked(e) {
    if (e.need) return !!st.met[e.need];
    if (e.base || allDone || (e.alt && has(e.alt))) return true;
    if (e.link) {
      if (e.link.epoch) return !!st.epochs[e.link.epoch] || has('epoch:' + e.link.epoch);
      return has(e.link.disc) || !!st.tuned[e.link.tuneKey];
    }
    return catProg[e.cat] >= e.slot;
  }
  var codexOpenCount = -1;
  function countCodex() { computeCatProgress(); var n = 0; for (var i = 0; i < CODEX.length; i++) if (unlocked(CODEX[i])) n++; return n; }
  // frekvensmål för "har rattat in" (linjer och ekon), förberäknat
  var TUNE = [];
  function buildTune() { CODEX.forEach(function (e) { if (e.link && e.link.freq) TUNE.push({ k: e.link.tuneKey, lf: Math.log(e.link.freq) }); }); }

  // ------------------------------------------------------------------ loggpanelen
  var panel = null, tabBody = null, tabBtns = {}, tab = 'missions', dirty = { missions: true, disc: true, codex: true, ada: true };
  var openRows = {}, openGroups = { 'codex:radio': false }, resetArmed = 0, lastRender = -9;
  var KINDS = [['star', 'Stjärnor'], ['planet', 'Planeter'], ['deep', 'Djuprymd'], ['source', 'Radiokällor'], ['echo', 'SETI-ekon'], ['line', 'Spektrallinjer'], ['bh', 'Svarta hål'],
    ['wh', 'Maskhål'], ['civ', 'Civilisationer'], ['epoch', 'Epoker'], ['hyper', 'Hyperrealm'], ['other', 'Övrigt']];
  function tagFor(real) {
    return real === false ? el('span', { class: 'tag fiction', text: 'Fiktion' }) : real === 'theory' ? el('span', { class: 'tag theory', text: 'Teori' }) : el('span', { class: 'tag real', text: 'Verkligt' });
  }
  function markDirty(which) { if (which) dirty[which] = true; else { dirty.missions = dirty.disc = dirty.codex = dirty.ada = true; } }
  function buildPanel(body) {
    var tabs = el('div', { class: 'story-tabs', role: 'tablist' });
    [['missions', 'Uppdrag', 'Guiden och uppdragskedjan: vad som är klart, vad som är nästa mål och varför.'],
     ['disc', 'Upptäckter', 'Allt du har hittat, grupperat efter sort och märkt som verkligt, teori eller fiktion.'],
     ['codex', 'Kunskap', 'Uppslagsverket: riktig vetenskap som låses upp när du upptäcker mer.'],
     ['ada', 'ADA', 'ADA:s hjälp: reglagen för läget du är i, och det senaste hon har sagt, nyast först.']].forEach(function (t) {
      var b = el('button', { class: 'story-tab', type: 'button', role: 'tab', text: t[1] });
      HR.ui.help(b, t[2]);
      b.addEventListener('click', function () { if (document.body.classList.contains('helpmode')) return; setTab(t[0]); });
      tabBtns[t[0]] = b; tabs.appendChild(b);
    });
    tabBody = el('div', { class: 'story-tabbody' });
    body.appendChild(tabs); body.appendChild(tabBody);
  }
  function setTab(id) {
    tab = id; resetArmed = 0;
    for (var k in tabBtns) { tabBtns[k].classList.toggle('on', k === id); tabBtns[k].setAttribute('aria-selected', k === id ? 'true' : 'false'); }
    dirty[id] = true; render(true);
    if (panel && panel.el) panel.el.scrollTop = 0;
  }
  function render(force) {
    if (!panel || !panel.isOpen || !tabBody) return;
    if (!dirty[tab] && !force) return;
    if (!force && now - lastRender < 0.5) return;
    lastRender = now; dirty[tab] = false;
    var sc = panel.el ? panel.el.scrollTop : 0;
    var frag = document.createDocumentFragment();
    try {
      if (tab === 'missions') renderMissions(frag); else if (tab === 'disc') renderDisc(frag); else if (tab === 'codex') renderCodex(frag); else renderAda(frag);
    } catch (err) { HR.fail('story.render', err); }
    tabBody.textContent = ''; tabBody.appendChild(frag);
    if (panel.el) panel.el.scrollTop = sc;
  }
  function actionBtn(label, help, fn, cls) {
    var b = el('button', { class: 'btn sm' + (cls ? ' ' + cls : ''), type: 'button', text: label });
    b.style.minHeight = '40px'; HR.ui.help(b, help);
    b.addEventListener('click', function (ev) { if (document.body.classList.contains('helpmode')) return; try { fn(ev, b); } catch (err) { HR.fail('story.btn', err); } });
    return b;
  }
  function renderMissions(f) {
    var r = rankIndex(S.score), next = RANKS[r + 1];
    f.appendChild(el('div', { class: 'story-rank' }, [el('b', { text: RANKS[r].name }), el('span', { class: 'mono dim', text: num(S.score, 0) + ' p' + (next ? ' · nästa rang vid ' + num(next.at, 0) : '') })]));
    var frac = next ? U.clamp((S.score - RANKS[r].at) / (next.at - RANKS[r].at), 0, 1) : 1;
    var bar = el('div', { class: 'story-bar' }, [el('i', { style: { width: Math.round(frac * 100) + '%' } })]);
    HR.ui.help(bar, 'Visar hur långt du har kvar till nästa rang. Poäng får du för upptäckter och uppdrag.'); f.appendChild(bar);
    if (!st.tutDone) {
      f.appendChild(el('div', { class: 'story-h', text: 'Guiden · steg ' + (st.tut + 1) + ' av ' + STEPS.length }));
      if (interActive()) f.appendChild(el('p', { class: 'story-p small', text: 'Paus i guiden: res dig ur pilotstolen och gå rundturen ombord. Guiden fortsätter med tidshoppet när du sitter i stolen igen.' }));
      STEPS.forEach(function (s, i) {
        var cls = i < st.tut ? 'done' : i === st.tut ? 'cur' : 'lock';
        var b = el('div', { class: 'story-mb' }, [el('div', { class: 'story-mt', text: s.title })]);
        if (i === st.tut) b.appendChild(el('div', { class: 'story-sub hint', text: val(s.hint) }));
        f.appendChild(el('div', { class: 'story-m ' + cls }, [el('span', { class: 'story-dot', text: i < st.tut ? '✓' : String(i + 1) }), b]));
      });
      f.appendChild(el('div', { class: 'story-actions' }, [actionBtn('Hoppa över guiden', 'Avslutar guiden direkt och går vidare till uppdragen.', function () { skipTutorial(); })]));
    }
    var fc = focusChapter(), d1 = st.tutDone ? Math.min(st.m, MISSIONS.length) : 0, d2 = c2DoneCount();
    if (openGroups['ch:1'] == null) openGroups['ch:1'] = fc !== 2;
    if (openGroups['ch:2'] == null) openGroups['ch:2'] = fc === 2;
    f.appendChild(el('div', { class: 'story-h', text: 'Två spår – gör dem i vilken takt du vill' }));
    f.appendChild(groupBtn('ch:1', 'Kapitel 1 · Lyssna', d1 + '/' + MISSIONS.length, 'Visar eller döljer kapitel 1: uppdragen med mottagaren, tidsresorna och de svarta hålen. De görs i tur och ordning.'));
    f.appendChild(groupBtn('ch:2', 'Kapitel 2 · Ombord', d2 + '/' + C2.length, 'Visar eller döljer kapitel 2: gå runt i skeppet, bygg drönare och skepp, landa och möt andra. Uppdragen kan göras i valfri ordning.'));
    if (openGroups['ch:1']) f.appendChild(el('div', { class: 'story-h', text: 'Kapitel 1 · Lyssna · ' + d1 + ' av ' + MISSIONS.length }));
    if (openGroups['ch:1']) MISSIONS.forEach(function (m, i) {
      var done = st.tutDone && i < st.m, cur = st.tutDone && i === st.m, early = false;
      if (!done && !cur) { try { early = !!m.cond(); } catch (e) {} }
      var b = el('div', { class: 'story-mb' }, [el('div', { class: 'story-mt', text: m.title })]);
      if (cur) { b.appendChild(el('div', { class: 'story-sub', text: val(m.why) })); b.appendChild(el('div', { class: 'story-sub hint', text: val(m.hint) })); }
      else if (done) b.appendChild(el('div', { class: 'story-sub', text: val(m.why) }));
      if (early) b.appendChild(el('div', { class: 'story-early', text: 'redan uppfyllt – räknas när det blir dess tur' }));
      f.appendChild(el('div', { class: 'story-m ' + (done ? 'done' : cur ? 'cur' : 'lock') }, [el('span', { class: 'story-dot', text: done ? '✓' : String(i + 1) }), b, el('span', { class: 'story-pts', text: (done ? '+' : '') + num(m.pts, 0) + ' p' })]));
    });
    if (openGroups['ch:2']) {
      var nx = c2Next();
      f.appendChild(el('div', { class: 'story-h', text: 'Kapitel 2 · Ombord · ' + d2 + ' av ' + C2.length }));
      f.appendChild(el('p', { class: 'story-p small', text: 'Går att göra när som helst och i valfri ordning. Tryck på ett uppdrag för att se hur du gör.' }));
      C2.forEach(function (m, i) {
        var done = !!st.c2[m.id], cur = !done && nx === m, open = cur || !!openRows['m:' + m.id];
        var b = el('div', { class: 'story-mb' }, [el('div', { class: 'story-mt', text: m.title })]);
        if (done) b.appendChild(el('div', { class: 'story-sub', text: val(m.why) }));
        else if (open) {
          b.appendChild(el('div', { class: 'story-sub hint', text: val(m.how) }));
          b.appendChild(el('div', { class: 'story-sub', text: val(m.why) }));
          b.appendChild(el('div', { class: 'story-rew', text: 'Belöning: ' + rewardText(m) }));
        }
        var row = el('div', { class: 'story-m ' + (done ? 'done' : cur ? 'cur' : 'tap' + (open ? ' open2' : '')) }, [el('span', { class: 'story-dot', text: done ? '✓' : String(i + 1) }), b, el('span', { class: 'story-pts', text: (done ? '+' : '') + num(m.pts, 0) + ' p' })]);
        if (!done && !cur) {
          row.setAttribute('role', 'button'); row.setAttribute('tabindex', '0'); row.setAttribute('aria-expanded', open ? 'true' : 'false');
          HR.ui.help(row, 'Ett uppdrag i kapitlet Ombord. Tryck för att se hur du gör, varför och vad du får.');
          var tg = function () { if (document.body.classList.contains('helpmode')) return; openRows['m:' + m.id] = !openRows['m:' + m.id]; dirty.missions = true; render(true); };
          row.addEventListener('click', tg);
          row.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); tg(); } });
        }
        f.appendChild(row);
      });
    }
    var acts = el('div', { class: 'story-actions' });
    acts.appendChild(actionBtn('Sammanfattning', 'Visar en lägesrapport: vad du har hittat, vad som var verkligt och vad som var påhittat.', function () { showSummary(false); }));
    if (st.tutDone && c2Next() && MISSIONS[st.m]) acts.appendChild(actionBtn('Målkortet: ' + (focusChapter() === 2 ? 'Ombord' : 'Lyssna'), 'Byter vilket kapitel målkortet i rymden visar: Lyssna (kapitel 1) eller Ombord (kapitel 2). Till fots visar kortet alltid Ombord.', function () { setTrack(focusChapter() === 2 ? 1 : 2); }));
    acts.appendChild(actionBtn(resetArmed ? 'Tryck igen för att radera allt' : 'Nollställ spelet', 'Raderar alla upptäckter, poäng, uppdrag, råvaror, byggen och rykte och börjar om. Kräver två tryck.', function () {
      if (resetArmed && now - resetArmed < 6) { reset(); return; }
      resetArmed = now || 0.001; dirty.missions = true; render(true);
    }, resetArmed ? 'story-danger' : ''));
    f.appendChild(acts);
    if (resetArmed) f.appendChild(el('p', { class: 'story-p small', text: 'Allt sparat försvinner: upptäckter, poäng, uppdrag, last, ritningar, byggda enheter, rykte och position. Tryck en gång till inom några sekunder för att bekräfta.' }));
  }
  function discRow(id, d) {
    var open = !!openRows['d:' + id];
    var row = el('button', { class: 'story-row' + (open ? ' open' : ''), type: 'button', 'aria-expanded': open ? 'true' : 'false' }, [
      el('div', { class: 'story-row-h' }, [el('span', { class: 'story-row-t', text: d.title || id }), tagFor(d.real)]),
      el('div', { class: 'story-row-m', text: 'hittad i ' + epochName(d.logT == null ? NOW : d.logT) }),
      el('div', { class: 'story-row-x', text: d.text || 'Ingen beskrivning sparad.' })]);
    HR.ui.help(row, 'En upptäckt. Tryck för att läsa vad det är. Etiketten säger om det är verkligt, teori eller fiktion.');
    row.addEventListener('click', function () { if (document.body.classList.contains('helpmode')) return; var o = !openRows['d:' + id]; openRows['d:' + id] = o; row.classList.toggle('open', o); row.setAttribute('aria-expanded', o ? 'true' : 'false'); });
    return row;
  }
  function groupBtn(key, label, count, help) {
    var open = !!openGroups[key];
    var b = el('button', { class: 'story-grp' + (open ? ' open' : ''), type: 'button', 'aria-expanded': open ? 'true' : 'false' }, [el('span', { text: label }), el('span', { text: count + (open ? '  –' : '  +') })]);
    HR.ui.help(b, help);
    b.addEventListener('click', function () { if (document.body.classList.contains('helpmode')) return; openGroups[key] = !openGroups[key]; dirty[tab] = true; render(true); });
    return b;
  }
  function renderDisc(f) {
    var d = D(), ids = Object.keys(d), n = ids.length, real = 0, fic = 0, the = 0;
    ids.forEach(function (k) { var r = d[k].real; if (r === false) fic++; else if (r === 'theory') the++; else real++; });
    f.appendChild(el('div', { class: 'story-rank' }, [el('b', { text: n + (n === 1 ? ' upptäckt' : ' upptäckter') }),
      el('span', { class: 'row' }, [el('span', { class: 'tag real', text: real + ' verkliga' }), el('span', { class: 'tag theory', text: the + ' teori' }), el('span', { class: 'tag fiction', text: fic + ' fiktion' })])]));
    if (!n) { f.appendChild(el('div', { class: 'story-empty', text: 'Inget hittat än. Markera ett objekt i rymden eller ratta in en signal i mottagaren, så hamnar det här.' })); return; }
    ids.sort(function (a, b) { return (d[b].at || 0) - (d[a].at || 0); });
    f.appendChild(el('div', { class: 'story-h', text: 'Senaste' }));
    ids.slice(0, 4).forEach(function (k) { f.appendChild(discRow(k, d[k])); });
    f.appendChild(el('div', { class: 'story-h', text: 'Efter sort' }));
    var groups = {};
    ids.forEach(function (k) { var p = k.indexOf(':') > 0 ? k.slice(0, k.indexOf(':')) : 'other', g = null; for (var i = 0; i < KINDS.length; i++) if (KINDS[i][0] === p) g = p; g = g || 'other'; (groups[g] = groups[g] || []).push(k); });
    KINDS.forEach(function (K) {
      var g = groups[K[0]]; if (!g) return;
      f.appendChild(groupBtn('disc:' + K[0], K[1], String(g.length), 'Visar eller döljer dina upptäckter av sorten ' + K[1].toLowerCase() + '.'));
      if (openGroups['disc:' + K[0]]) g.forEach(function (k) { f.appendChild(discRow(k, d[k])); });
    });
  }
  function renderCodex(f) {
    computeCatProgress();
    var tot = 0, opn = 0, per = {};
    CODEX.forEach(function (e) { var u = unlocked(e); e._u = u; tot++; if (u) opn++; var p = per[e.cat] = per[e.cat] || [0, 0]; p[1]++; if (u) p[0]++; });
    f.appendChild(el('div', { class: 'story-rank' }, [el('b', { text: 'Kunskap' }), el('span', { class: 'mono dim', text: opn + ' av ' + tot + ' upplåsta' })]));
    var bar = el('div', { class: 'story-bar' }, [el('i', { style: { width: Math.round(100 * opn / Math.max(1, tot)) + '%' } })]);
    HR.ui.help(bar, 'Andel av uppslagsverket som är upplåst. Varje upptäckt och uppdrag låser upp mer.'); f.appendChild(bar);
    f.appendChild(el('p', { class: 'story-p small', text: 'Riktig vetenskap ur spelets källor. Poster låses upp när du upptäcker saker som hör ihop med dem.' }));
    CATS.forEach(function (c) {
      var p = per[c.id]; if (!p) return;
      f.appendChild(groupBtn('codex:' + c.id, c.name, p[0] + '/' + p[1], 'Visar eller döljer kunskapsposterna om ' + c.name.toLowerCase() + '.'));
      if (!openGroups['codex:' + c.id]) return;
      CODEX.forEach(function (e) {
        if (e.cat !== c.id) return;
        if (!e._u) {
          var lr = el('div', { class: 'story-row locked' }, [el('div', { class: 'story-row-h' }, [el('span', { class: 'story-row-t', text: e.title }), el('span', { class: 'tag', text: 'Låst' })]),
            el('div', { class: 'story-row-m', text: e.lockHint ? 'lås upp: ' + e.lockHint : 'upptäck mer för att låsa upp' })]);
          HR.ui.help(lr, 'En låst kunskapspost. Den öppnas när du upptäcker något som hör ihop med den.'); f.appendChild(lr); return;
        }
        var open = !!openRows['c:' + e.key];
        var x = el('div', { class: 'story-row-x' }, [document.createTextNode(e.text), e.source ? el('span', { class: 'story-src', text: 'Källa: ' + e.source }) : null]);
        var row = el('button', { class: 'story-row' + (open ? ' open' : ''), type: 'button', 'aria-expanded': open ? 'true' : 'false' }, [
          el('div', { class: 'story-row-h' }, [el('span', { class: 'story-row-t', text: e.title }), tagFor(e.real)]), el('div', { class: 'story-row-m', text: e.sort }), x]);
        HR.ui.help(row, 'En kunskapspost. Tryck för att läsa den.');
        row.addEventListener('click', function () { if (document.body.classList.contains('helpmode')) return; var o = !openRows['c:' + e.key]; openRows['c:' + e.key] = o; row.classList.toggle('open', o); row.setAttribute('aria-expanded', o ? 'true' : 'false'); });
        f.appendChild(row);
      });
    });
  }
  function clock(at) { var d = new Date(at); function p(n) { return (n < 10 ? '0' : '') + n; } return p(d.getHours()) + ':' + p(d.getMinutes()); }
  function ctlLine(label, text, dim) { return el('p', dim ? { class: 'dim' } : {}, [el('b', { text: label + ': ' }), document.createTextNode(text)]); }
  function renderControls(f) {
    var walk = S.mode === 'walk', box = el('div', { class: 'story-ctl' });
    var key, tch;
    if (walk) {
      var zero = false; try { zero = !!(HR.walk && HR.walk.place && HR.walk.place.gravity === 0); } catch (e) {}
      box.appendChild(el('h4', { text: 'Till fots – så styr du' }));
      key = 'W A S D går och dra med musen för att se dig om. Shift springer, mellanslag hoppar. E använder det du står vid och tittar på (dörr, stol, person); G väljer det andra alternativet när två rutor visas. 1–6 väljer verktyg, F eller vänster musknapp använder det.';
      tch = 'Vänster tumme nere till vänster går, dra med fingret över bilden för att se dig om. SPRING och HOPPA sitter nere till höger. Tryck på rutan mitt i bild (till exempel ”Sätt dig i pilotstolen”) för att använda det du står vid. Verktygsremsan väljer verktyg, och knappen ANVÄND använder det.';
      box.appendChild(ctlLine(touch ? 'Pekskärm' : 'Dator', touch ? tch : key, false));
      box.appendChild(ctlLine(touch ? 'Med tangentbord' : 'På pekskärm', touch ? key : tch, true));
      if (zero) box.appendChild(ctlLine('Tyngdlöst', 'här svävar du dit du tittar: sikta och gå framåt.', false));
      box.appendChild(ctlLine('Tillbaka', 'gå till pilotstolen i cockpit och sätt dig, så flyger du igen. Ute på en yta: gå uppför rampen till skeppet.', false));
    } else {
      box.appendChild(el('h4', { text: 'I pilotstolen – så styr du' }));
      key = 'W flyger, dra med musen eller använd piltangenterna för att vrida skeppet. Shift ger boost, mellanslag bromsar. Klicka på en stjärna eller markör för att markera den. E eller rutan mitt i bild: ”Res dig ur stolen”, ”Landa på …”.';
      tch = 'Vänster tumme nere till vänster flyger, dra med fingret i rymden för att vrida skeppet. BOOST och BROMS sitter nere till höger. Tryck på en stjärna eller markör för att markera den. Rutan mitt i bild: ”Res dig ur stolen”, ”Landa på …”.';
      box.appendChild(ctlLine(touch ? 'Pekskärm' : 'Dator', touch ? tch : key, false));
      box.appendChild(ctlLine(touch ? 'Med tangentbord' : 'På pekskärm', touch ? key : tch, true));
      box.appendChild(ctlLine('Till fots', 'res dig ur stolen, så byter den här rutan till gångreglagen.', true));
    }
    HR.ui.help(box, 'Reglagen för läget du är i just nu: i pilotstolen eller till fots, för både dator och pekskärm.');
    f.appendChild(box);
  }
  function renderAda(f) {
    renderControls(f);
    f.appendChild(el('p', { class: 'story-p small', text: 'ADA:s löpande rapport – det senaste hon har sagt, nyast först.' }));
    if (!adaLog.length) { f.appendChild(el('div', { class: 'story-empty', text: 'ADA har inte sagt något än.' })); return; }
    adaLog.forEach(function (a) {
      f.appendChild(el('div', { class: 'story-ada tone-' + (a.tone || 'info') }, [el('small', { text: clock(a.at) + ' · ' + (a.who || 'ADA') + (a.ep ? ' · ' + a.ep : '') }), document.createTextNode(a.text)]));
    });
  }

  // ------------------------------------------------------------------ sammanfattning / slut
  function stats() {
    var d = D(), real = 0, fic = 0, the = 0, n = 0, ep = 0;
    for (var k in d) { n++; var r = d[k].real; if (r === false) fic++; else if (r === 'theory') the++; else real++; }
    for (var i = 0; i < EPOCHS.length; i++) if (visited(EPOCHS[i])) ep++;
    return { total: n, real: real, fiction: fic, theory: the, epochs: ep, epochsTotal: EPOCHS.length, contacts: SPECIES.length ? Math.max(speciesContacted(), Math.min(contactCount(), SPECIES.length)) : contactCount(),
      species: SPECIES.length || 10, decoded: decodedCount(), missions: st.tutDone ? Math.min(st.m, MISSIONS.length) : 0, missionsTotal: MISSIONS.length, aboard: c2DoneCount(), aboardTotal: C2.length, score: S.score, rank: RANKS[rankIndex(S.score)].name, ended: !!st.ended };
  }
  function stat(cls, n, label) { return el('div', { class: 'story-stat ' + cls }, [el('b', { text: String(n) }), el('span', { text: label })]); }
  function showSummary(ending) {
    var s = stats(), dr = DATA.civs && DATA.civs.drake, N = null;
    try { if (dr && dr.compute) N = dr.compute(); } catch (e) {}
    HR.ui.closePanels();
    HR.ui.modal({
      title: ending ? 'Du hörde dem alla' : 'Läget just nu', wide: false,
      build: function (body, api) {
        body.appendChild(el('p', { class: 'story-p', text: ending
          ? 'Alla ' + s.species + ' arter är kontaktade. Här är vad resan bestod av – och vad av det som finns på riktigt.'
          : 'Rang: ' + s.rank + ' · ' + num(s.score, 0) + ' poäng · ' + s.missions + ' av ' + s.missionsTotal + ' uppdrag klara i kapitel 1, ' + s.aboard + ' av ' + s.aboardTotal + ' ombord.' }));
        body.appendChild(el('div', { class: 'story-stats' }, [
          stat('real', s.real, 'verkliga upptäckter'), stat('fic', s.fiction, 'påhittade (fiktion)'),
          stat('the', s.theory, 'teori – möjligt men osett'), stat('', s.epochs + ' / ' + s.epochsTotal, 'epoker besökta'),
          stat('fic', s.contacts + ' / ' + s.species, 'civilisationer kontaktade'), stat('', s.decoded, 'meddelanden avkodade')]));
        body.appendChild(el('p', { class: 'story-p', text: 'Verkligt: varje frekvens på skalan, pulsarerna, de svarta hålen, SETI-historien och hela tidsaxeln från Big Bang till värmedöden. Teori: maskhålen – tillåtna av ekvationerna, aldrig sedda. Påhittat: civilisationerna, deras meddelanden och hyperrealmen.' }));
        if (dr) {
          body.appendChild(el('div', { class: 'story-drake' }, [el('span', { class: 'mono', text: dr.formula }),
            document.createTextNode('Med spelets utgångsvärden ger Drakes ekvation N ≈ ' + (N == null ? '?' : num(N, 0)) + ' sändande civilisationer i Vintergatan. Bara stjärnbildningen och andelen stjärnor med planeter är uppmätta; resten är gissningar som kan ändra svaret från noll till miljoner. I spelet hittade du ' + s.contacts + '. I verkligheten har vi hittills hört ingen – och lyssnat på en mycket liten del av himlen.')]));
        }
        var b = el('button', { class: 'btn pri', type: 'button', text: ending ? 'Fortsätt utforska' : 'Stäng' });
        HR.ui.help(b, 'Stänger sammanfattningen och går tillbaka till rymden.'); b.addEventListener('click', function () { api.close(); });
        body.appendChild(el('div', { class: 'story-actions' }, [b]));
      }
    });
  }
  var ENDING = [
    ['Det var alla. Arter från den kosmiska gryningen till de svarta hålens era – och du hörde varenda en.', 'ok'],
    ['Det här var verkligt: varje frekvens på skalan, varje pulsar och svart hål i katalogen, och hela tidsaxeln från Big Bang till värmedöden.', 'science'],
    ['Fysiken också: fotonsfären vid 1,5 radier, rödförskjutningen, Hawkingstrålningen. Maskhålen är teori – ingen har sett ett.', 'science'],
    ['Det här var påhittat: civilisationerna, deras meddelanden och hyperrealmen. Ingen har någonsin hört någon där ute.', 'alien'],
    ['Men vätelinjen finns, och vi lyssnar på den på riktigt. Tack för att du lyssnade med mig.', 'info']
  ];
  var ending = { on: false, i: 0, t: 0 };
  function startEnding() { if (ending.on) return; ending.on = true; ending.i = 0; ending.t = 3; st.ended = true; save(); HR.bus.emit('story:end', {}); }
  function tickEnding(dt) {
    if (!ending.on || quiet()) return;
    ending.t -= dt; if (ending.t > 0) return;
    if (ending.i < ENDING.length) { var L = ENDING[ending.i++]; say(L[0], { tone: L[1], ms: 6500 }); ending.t = 7.2; }
    else { ending.on = false; showSummary(true); }
  }

  // ------------------------------------------------------------------ guide: logik
  function stepIntro(i) {
    var s = STEPS[i]; if (!s) return '';
    var t = val(s.say); return t.charAt(0).toUpperCase() + t.slice(1);
  }
  function tutorialDone(skipped) {
    if (st.tutDone) return;
    st.tutDone = true; st.skipped = !!skipped; tut.t = 0; save(); markDirty('missions'); objKey = '';
    HR.bus.emit('story:tutorial:done', { skipped: !!skipped });
    var m = MISSIONS[st.m];
    if (skipped) say('Guiden är avstängd. ' + (m ? 'Första uppdraget: ' + m.title + '. ' : '') + 'Allt står i Logg, och hjälpläget förklarar varje knapp.', { tone: 'info' });
    if (st.c2f.inter !== 2) { st.c2f.inter = 2; save(); }
    c2Intro();
    missionWait = 5;
  }
  function c2Intro() {
    var n = c2Next(); if (!n || c2DoneCount() > 0) return;
    later('Ett spår till väntar i Logg: Ombord. Först: ' + n.title + '.', { tone: 'info' }, 'c2intro', function () { return c2DoneCount() === 0; });
  }
  function skipTutorial() { if (st.tutDone) return; tutorialDone(true); refreshObjective(); render(true); }
  function advanceStep(reason) {
    var s = STEPS[st.tut], last = st.tut >= STEPS.length - 1;
    st.tut++; tut.t = 0; tut.hinted = false; tut.aimed = false; tut.wait = 2.2; save(); markDirty('missions'); objKey = ''; flashObjective();
    HR.bus.emit('story:step', { id: s.id, index: st.tut - 1, reason: reason });
    var pre = reason === 'done' ? val(s.praise) : reason === 'missing' ? '' : 'Vi går vidare – det där kan du prova senare.';
    if (reason === 'done' && s.id === 'lock') lockWow();
    if (last) {
      say((pre ? pre + ' ' : '') + 'Guiden är klar' + (MISSIONS[st.m] ? '. Första uppdraget: ' + MISSIONS[st.m].title + '.' : '.'), { tone: 'ok', priority: true });
      st.tut = STEPS.length - 1; tutorialDone(false); return;
    }
    if (st.tut === SELECT_IDX && reason === 'done') flybyT = now + 2.5;      // första "wow": ett skepp passerar
    if (st.tut >= TIME_IDX && !st.c2f.inter) {
      pollInter();
      if (st.c2f.inter !== 2) { say(pre || 'Bra jobbat.', { tone: 'ok', priority: true }); return; }
    }
    // en kort rad: beröm + nästa steg. priority: instruktionen får inte fastna bakom annat prat
    say((pre ? pre + ' ' : '') + (pre ? 'Nu: ' + val(STEPS[st.tut].say) : stepIntro(st.tut)), { tone: reason === 'done' ? 'ok' : 'info', priority: true });
  }
  function pollTutorial(dt) {
    if (tut.wait > 0) { tut.wait -= dt; return; }
    var s = STEPS[st.tut]; if (!s) { tutorialDone(false); return; }
    if (fl[s.flag]) { advanceStep('done'); return; }
    if (interActive()) return;                       // under mellanspelet tjatar guiden inte
    tut.t += dt;
    if (s.id === 'lock' && !tut.aimed && tut.t > 1.2 && !S.locked && S.mode === 'flight') {
      tut.aimed = true; var src = bestSource();
      try { if (src && HR.hud && HR.hud.aim) HR.hud.aim(src); } catch (e) {}
    }
    var missing = s.dock && !dockExists(s.dock);
    if (missing) { if (tut.t > 5) advanceStep('missing'); return; }
    if (tut.t > 150) { advanceStep('timeout'); return; }
    if (tut.t > (st.tut >= SELECT_IDX ? 45 : 70) && !tut.hinted) { tut.hinted = true; say('Tips: ' + val(s.hint), { tone: 'info' }); }
  }

  // ------------------------------------------------------------------ första "wow": ett fraktskepp passerar
  // Strax efter att spelaren lärt sig flyga glider fraktaren Vandraren förbi framför rutan (HR.shipModel från eva.js,
  // skalad till spelets flygskala). Rörelsen räknas i spelarens ram vid start, så den syns oavsett fart. Engångs.
  var flybyT = -1, fb = null, fbV = null, fbQ = null, fbQ2 = null, fbE = null;
  function startFlyby() {
    flybyT = -1;
    if (fb || st.flags.flyby || S.mode !== 'flight' || !S.started) return;
    var M = HR.shipModel; if (!M || !M.create || !HR.scene) return;
    var g = null; try { g = M.create({ gear: false, lights: true, name: false, engines: true, throttle: 1 }); } catch (e) { g = null; }
    if (!g) return;
    st.flags.flyby = 1; save();
    var THREE = HR.THREE, holder = new THREE.Group(), len = +M.length || 34;
    holder.add(g); holder.scale.setScalar(11 / len); holder.name = 'story:flyby';
    try { if (g.userData && g.userData.setThrottle) g.userData.setThrottle(1); } catch (e2) {}
    if (!fbV) { fbV = new THREE.Vector3(); fbQ = new THREE.Quaternion(); fbQ2 = new THREE.Quaternion(); fbE = new THREE.Euler(); }
    fb = { g: holder, m: g, t: 0, dur: 10, q: HR.player.quaternion.clone(), said: false };
    HR.scene.add(holder); tickFlyby(0);
  }
  function tickFlyby(dt) {
    if (!fb) return;
    fb.t += dt; var k = fb.t / fb.dur;
    if (k >= 1 || S.mode !== 'flight') { endFlyby(); return; }
    var e = k * k * (3 - 2 * k) * 0.35 + k * 0.65;                  // lite inbromsning mitt framför
    fbV.set(-95 + 190 * e, 9 - 6 * e, -34 + 10 * Math.sin(e * Math.PI)).applyQuaternion(fb.q).add(HR.player.position);
    fb.g.position.copy(fbV);
    fbE.set(0.05 * Math.sin(e * 6.28), -Math.PI / 2 + 0.12 * (e - 0.5), -0.16 + 0.32 * e, 'YXZ'); fbQ2.setFromEuler(fbE);
    fb.g.quaternion.copy(fb.q).multiply(fbQ2);
    if (HR.post && HR.post.params && k > 0.38 && k < 0.6) HR.post.params.shake = Math.max(HR.post.params.shake, 0.35);
    if (!fb.said && k > 0.22) {
      fb.said = true;
      say('Titta! Fraktaren Vandraren glider förbi, på väg mot Mars med is. Vi är inte ensamma härute.', { tone: 'ok', priority: true });
      later('Nu: ' + val(STEPS[SELECT_IDX].say), { tone: 'info' }, '', function () { return !st.tutDone && st.tut === SELECT_IDX; });
    }
  }
  function endFlyby() {
    if (!fb) return;
    try { if (fb.m && fb.m.userData && fb.m.userData.dispose) fb.m.userData.dispose(); } catch (e) {}
    if (fb.g.parent) fb.g.parent.remove(fb.g);
    fb = null;
  }
  function lockWow() {
    try { if (HR.post && HR.post.params) HR.post.params.shake = Math.max(HR.post.params.shake, 0.5); } catch (e) {}
    HR.ui.toast('Första låsningen! Det du hör är ' + (ctx.lockName || 'källan') + ' på riktigt avstånd.', 'ok');
    try { if (HR.crew && HR.crew.bark) HR.crew.bark('idris', 'onContact', { force: true, remote: true }); } catch (e2) {}
  }

  // ------------------------------------------------------------------ fokus: en sak i taget
  // Under guidens första steg göms flygknapparna ("Res dig ur stolen", "Landa på …", resor) och ADA:s
  // signaltips från andra moduler, så att bara guidens steg syns. Under mellanspelet visas bara "Res dig ur stolen".
  var gateStart = -1;
  function gateOn() {
    if (!S.started || st.tutDone || S.mode !== 'flight') return false;
    if (st.c2f.walked || st.c2['stand-up']) return false;
    if (gateStart < 0) gateStart = now;
    if (now - gateStart > 480) return false;
    return st.tut < TIME_IDX;
  }
  function actionHidden(id) {
    if (gateOn()) return true;
    if (!st.tutDone && interActive() && S.mode === 'flight' && id !== 'ship:stand') return true;
    return false;
  }
  function wrapActions() {
    var A = HR.actions; if (!A || !A.add || A.add._story) return;
    var orig = A.add;
    var add = function (a) {
      if (a && a.id && typeof a === 'object' && !a._storyGate) {
        var t0 = a.test, id = a.id;
        a.test = function () { if (actionHidden(id)) return false; return t0 ? t0.apply(this, arguments) : true; };
        a._storyGate = true;
      }
      return orig.apply(this, arguments);
    };
    add._story = true; A.add = add;
  }
  var held = [], realSay = null;
  function releaseHeld() {
    if (!held.length || !realSay || !st.tutDone || quiet() || now - lastOwn < 8 || now - lastOther < 6) return;
    var h = held.shift(); try { realSay.call(HR, h.text, h.o); } catch (e) {}
  }
  function wrapSay() {
    var real = HR.say; if (typeof real !== 'function' || real._story) return;
    var w = function (text, o) {
      if (!own && S.started && !st.tutDone && !(o && o.priority)) {
        var t = String(text || '');
        // tidiga signaltips från andra moduler kommer före mottagaren i guiden: guiden tar det själv
        // (under rundturen likaså: då handlar det om skeppet, inte om antennen)
        if ((st.tut < TUNER_IDX || interActive()) && /mottagar|frekvens|signal|sänder|strålen/i.test(t) && !/^Det här är mottagaren/.test(t)) return;
        // verktyg, ritningar och order är egna system: de raderna sparas tills guiden är klar
        if (/verktyg|mushjulet|1–6|gruvlaser|Mina enheter|ritning/i.test(t)) { if (held.length < 3) held.push({ text: t, o: o || {} }); return; }
      }
      return real.apply(this, arguments);
    };
    realSay = real;
    w._story = true; HR.say = w;
  }
  // Var målet finns, för HUD:ens MÅL-pil. Flyg: { entity }. Ombord: { place:'ship', pos:{x,y,z} lokalt }.
  var tgtCache = null, tgtT = -9;
  var WALK_POINT = { hull: 'airlock-inner', mine: 'seat', drone: 'workbench', command: 'workbench', robot: 'workbench', swarm: 'workbench', translator: 'workbench',
    fleet: 'workbench', aliencraft: 'workbench', land: 'seat', port: 'seat', station: 'seat', rep: 'seat', encounter: 'seat', world: 'seat', duel: 'workbench' };
  function bestSource() {
    var list = HR.world && HR.world.list, best = null, bs = 0;
    if (!list) return null;
    for (var i = 0; i < list.length; i++) {
      var e = list[i]; if (!e || !e.active || !e.freq || !e.position || e.marker === false) continue;
      var id = String(e.id || ''); if (/^(civ|encounter|hyper):/.test(id)) continue;
      var d = e.dist || 1e9, r = e.range || 4000, sc = (e.power == null ? 1 : e.power) / (1 + (d / r) * (d / r));
      if (sc > bs) { bs = sc; best = e; }
    }
    return bs > 0.15 ? best : null;
  }
  function target() {
    if (!S.started) return null;
    if (now - tgtT < 1 && tgtCache !== undefined) return tgtCache;
    tgtT = now; tgtCache = null;
    try {
      var c = focus(true), w = HR.walk;
      if (S.mode === 'walk') {
        var pl = w && w.place && w.place.id; if (pl !== 'ship') return null;
        if (crewTour() === 'active') return null;                 // Nit visar vägen
        var key = c.chapter === 0 ? 'seat' : WALK_POINT[c.id];
        if (c.chapter === 1) key = 'seat';
        var pts = HR.ship && HR.ship.points, p = key && pts && pts[key];
        if (p) tgtCache = { place: 'ship', pos: p, label: key === 'seat' ? 'Pilotstolen' : key === 'workbench' ? 'Byggbänken' : key === 'airlock-inner' ? 'Luftslussen' : 'Mål' };
        return tgtCache;
      }
      var g = function (id) { var e = id && HR.world.get(id); return e && e.active ? e : null; }, e = null;
      if (c.chapter === 0) { if (c.id === 'lock' && !S.locked) e = (S.target && S.target.freq && S.target.active) ? null : bestSource(); }
      else if (c.chapter === 1) {
        if (c.id === 'pulsar' && FIRST_PULSAR) e = g('source:' + FIRST_PULSAR.id);
        else if (c.id === 'wow' && WOW) e = g('echo:' + WOW.id);
        else if (c.id === 'sgra' && SGRA) e = g('bh:' + SGRA.id);
      } else if (c.chapter === 2) {
        if (c.id === 'land' || c.id === 'port' || c.id === 'mine') e = g('planet:mars');
        else if (c.id === 'station') e = g('station:knutpunkten');
      }
      if (e && e !== S.target) tgtCache = { entity: e, label: c.id === 'lock' ? 'Signal' : e.name || 'Mål' };
    } catch (err) { tgtCache = null; }
    return tgtCache;
  }

  // ------------------------------------------------------------------ uppdrag: logik
  var missionWait = 0;
  function pollMissions(dt) {
    if (missionWait > 0) { missionWait -= dt; return; }
    if (st.m >= MISSIONS.length) return;
    var doneNow = [], pts = 0, guard = 0;
    while (st.m < MISSIONS.length && guard++ < MISSIONS.length) {
      var m = MISSIONS[st.m], ok = false;
      try { ok = !!m.cond(); } catch (e) { ok = false; }
      if (!ok) break;
      st.done[m.id] = 1; st.m++; doneNow.push(m); pts += m.pts;
      HR.bus.emit('story:mission', { id: m.id, index: st.m - 1 });
    }
    if (!doneNow.length) return;
    st.last = 1; save(); markDirty(); objKey = ''; flashObjective(); missionWait = 6;
    if (HR.addScore) HR.addScore(pts);
    var next = MISSIONS[st.m], fin = !next;
    HR.ui.toast('Uppdrag klart: ' + doneNow.map(function (m) { return m.title; }).join(', ') + ' (+' + num(pts, 0) + ' p)', 'ok');
    if (fin) { startEnding(); return; }
    var line = doneNow.length === 1
      ? 'Uppdrag klart: ' + doneNow[0].title + '. ' + firstSentence(val(doneNow[0].why))
      : 'Redan avklarat: ' + doneNow.map(function (m) { return m.title; }).join(', ') + '.';
    var fc = focus(true);
    say(line + ' Nästa: ' + (fc && fc.kind !== 'free' ? fc.title : next.title) + '.', { tone: 'ok' });
  }
  function firstSentence(t) { var i = t.indexOf('. '); return i > 0 && i < 150 ? t.slice(0, i + 1) : (t.length < 150 ? t : ''); }

  // ------------------------------------------------------------------ rang
  function checkRank(announce) {
    var r = rankIndex(S.score);
    if (r > st.rank) {
      st.rank = r; save(); markDirty('missions');
      HR.bus.emit('story:rank', { rank: RANKS[r].name, index: r });
      if (announce) { pending.unshift({ text: 'Ny rang: ' + RANKS[r].name + '. ' + num(S.score, 0) + ' poäng' + (RANKS[r + 1] ? ', nästa rang vid ' + num(RANKS[r + 1].at, 0) + '.' : ' – högsta rangen.'), o: { tone: 'ok' }, born: now }); }
    } else if (r < st.rank) st.rank = r;
  }

  // ------------------------------------------------------------------ händelser
  var startQuat = null, startLogT = null, lastDecodeT = -9;
  function onStart() {
    now = now || 0.001; lastActivity = now;
    startQuat = HR.player.quaternion.clone(); startLogT = S.logT;
    if (S.epoch) st.epochs[S.epoch.id] = 1;
    objHidden = null;
    var returning = st.seen;
    st.seen = true; save();
    if (!returning) {
      // en enda rad: vem ADA är och vad du ska göra just nu
      say('Jag är ADA, skeppets dator. Först: ' + val(STEPS[st.tut].say), { tone: 'info', key: 'story:intro1', priority: true });
      tut.wait = 2;
    } else {
      var c = focus();
      say('Välkommen tillbaka. ' + num(S.score, 0) + ' poäng, rang ' + RANKS[rankIndex(S.score)].name + '. ' + (c.kind === 'free' ? 'Alla uppdrag är klara – fri utforskning.' : (c.kind === 'tutorial' ? 'Guiden fortsätter: ' : 'Nästa uppdrag: ') + c.title + '.'), { tone: 'info', key: 'story:back' });
      tut.wait = 4; missionWait = 6;
    }
    refreshObjective();
  }
  function entName(e) { return e && (e.name || (e.data && e.data.name)) || ''; }
  function onContact(p) {
    var e = p && p.entity, id = e && e.id ? String(e.id) : (p && (p.id || (p.species && p.species.id))) || '';
    id = String(id).replace(/^civ:/, '');
    quietUntil = Math.max(quietUntil, now + 20);
    if (!id) id = 'okand-' + contactCount();
    if (st.contacts[id] == null) {
      st.contacts[id] = Math.round(S.logT * 1000) / 1000;
      if ((e && e.hyperOnly) || S.hyperOn && SPEC_BY_ID[id] && SPEC_BY_ID[id].hyperOnly) st.flags.hyperContact = 1;
      save(); markDirty();
    }
  }
  function onEpoch(p) {
    var ep = p && p.epoch; if (!ep) return;
    if (!st.epochs[ep.id]) { st.epochs[ep.id] = 1; save(); markDirty(); }
    if (S.started && ep.allows && !ep.allows.stars && !ep.allows.life) {
      var future = ep.logTStart > NOW;
      later(future ? 'Här lever ingenting längre och stjärnorna är slut. Öppna mottagaren – det som finns kvar hörs bara som radio.'
                   : 'Här finns varken stjärnor eller liv ännu. Öppna mottagaren – strålningen från Big Bang fyller hela skalan.', { tone: 'science', key: 'story:dead:' + (future ? 'f' : 'p'), cooldown: 240 });
    }
  }
  // Allt som går över bussen passerar här (se wrap nedan): flexibel matchning av andra modulers egna händelsenamn.
  var CLASS = {};
  function classify(e) {
    var c = CLASS[e]; if (c !== undefined) return c;
    c = '';
    if (/^story:|^say$|^score$|^resize$|^discover$|^signal:/.test(e)) c = '';
    else if (/decod|avkod|solved|puzzle:(ok|done|correct|win)|message:(done|read)/i.test(e) && !/fail|wrong|open|start|show|begin/i.test(e)) c = 'decode';
    else if (/^(timejump|timeline|time):.*(done|arriv|jumped|end|land)/i.test(e) || e === 'timejump') c = 'jump';
    else if (/^(tap|select|freq|panel|time|hyper|key|wheel|autopilot)$/.test(e)) c = 'act';
    CLASS[e] = c; return c;
  }
  function observe(e, p) {
    var c = classify(e); if (!c) return;
    lastActivity = now;
    if (c === 'decode') {
      if (p && (p.ok === false || p.correct === false || p.success === false || p.solved === false)) return;
      if (now - lastDecodeT < 1.5) return; lastDecodeT = now;
      st.decoded = (st.decoded | 0) + 1; save(); markDirty('missions');
    } else if (c === 'jump') { if (S.started) fl.jumped = true; }
  }
  function wire() {
    var B = HR.bus, orig = B.emit;
    B.emit = function (e, p) { try { observe(e, p); } catch (err) {} return orig.call(B, e, p); };
    B.on('start', onStart);
    wireC2(B);
    B.on('select', function (p) { if (p.entity && S.started) { fl.selected = true; fl.arrived = false; ctx.selEnt = p.entity; ctx.selName = entName(p.entity); } });
    B.on('arrive', function (p) { if (fl.selected) fl.arrived = true; });
    B.on('panel', function (p) { if (p.id === 'tuner' && p.open) fl.tunerOpen = true; });
    B.on('signal:lock', function (p) { if (p.entity) { fl.locked = true; ctx.lockName = entName(p.entity); } });
    B.on('hyper', function (p) { if (p.on) fl.hypered = true; });
    B.on('time', function (p) { if (S.started && startLogT != null && Math.abs(S.logT - startLogT) > 0.05 && p.jump > 0.02) fl.jumped = true; });
    B.on('timejump:done', function () { if (S.started) fl.jumped = true; });
    B.on('epoch', function (p) { if (S.started) fl.jumpedEpoch = true; onEpoch(p); });
    B.on('contact', onContact);
    B.on('wormhole:enter', function () { inTunnel = true; });
    B.on('wormhole:exit', function () { inTunnel = false; quietUntil = Math.max(quietUntil, now + 5); if (!st.flags.wormhole) { st.flags.wormhole = 1; save(); markDirty(); } });
    B.on('hyper:found', function () { if (!st.flags.resonance) { st.flags.resonance = 1; save(); markDirty(); } });
    B.on('death', function () { inTunnel = false; photonT = 0; quietUntil = Math.max(quietUntil, now + 8); });
    B.on('blackhole:near', function (p) {
      if (!st.flags.bhNear) { st.flags.bhNear = 1; save(); }
      if (p && p.rs > 0 && p.r > 0 && p.r < 2 * p.rs) photonT = now;       // inne vid fotonsfären; "överlevt" när vi är ute igen
      else if (p && p.rs > 0 && p.r > 2.6 * p.rs && photonT > 0 && !st.flags.photon) { st.flags.photon = 1; photonT = 0; save(); markDirty(); }
      if (p && p.rs > 0) { lastBh.r = p.r; lastBh.rs = p.rs; lastBh.t = now; lastBh.e = p.entity || null; }
    });
    B.on('discover', function (p) {
      markDirty(); lastActivity = now; alDirty = true;
      if (H_LINE && p && p.id === 'line:' + H_LINE.id) fl.hDisc = true;
      var n = discCount();
      if (n === 10) later('Tio upptäckter. Loggen sorterar dem och säger vilka som är verkliga och vilka som är påhittade.', { tone: 'ok' }, 'd10');
      else if (n === 25) later('Tjugofem upptäckter. Under Kunskap i loggen låses mer bakgrund upp för varje fynd.', { tone: 'ok' }, 'd25');
      else if (n === 50) later('Femtio upptäckter. Det är mer än de flesta radioteleskop hittar på en natt.', { tone: 'ok' }, 'd50');
    });
    B.on('score', function () { checkRank(S.started); markDirty('missions'); alDirty = true; });
    B.on('say', function (p) {
      if (!own) lastOther = now;
      adaLog.unshift({ text: p.text, who: p.who || 'ADA', tone: p.tone || 'info', at: Date.now(), ep: S.epoch ? S.epoch.name.split(' – ')[0] : '' });
      if (adaLog.length > 40) adaLog.length = 40;
      adaDirty = true; dirty.ada = true;
    });
  }
  var photonT = 0, lastBh = { r: 0, rs: 0, t: -99, e: null };

  // ------------------------------------------------------------------ avfrågning 4 ggr/s
  var pollAcc = 0, tmpQ = null, idleSaid = 0, tuneAcc = 0;
  function poll(dt) {
    var P = HR.player;
    // guideflaggor ur spelets läge (räcker även om en händelse uteblir)
    if (!st.tutDone) {
      if (startQuat && !fl.looked) { var dq = Math.abs(startQuat.dot(P.quaternion)); if (dq < 0.985) fl.looked = true; }
      if (P.speed > 30) fl.flew = true;
      if (S.target && !fl.selected) { fl.selected = true; ctx.selEnt = S.target; ctx.selName = entName(S.target); }
      var te = S.target || ctx.selEnt;
      if (fl.selected && te && te.dist < (te.radius || 10) * 4 + 80) fl.arrived = true;
      var tp = HR.ui.panel('tuner'); if (tp && tp.isOpen) fl.tunerOpen = true;
      if (Math.abs(S.freq / H_HZ - 1) < 0.003 || fl.hDisc) fl.tunedH = true;
      if (S.locked) { fl.locked = true; ctx.lockName = entName(S.locked); }
      if (S.hyperOn) fl.hypered = true;
      if (fl.jumpedEpoch || (startLogT != null && Math.abs(S.logT - startLogT) > 0.3)) fl.jumped = true;
    }
    // fotonsfären: ute igen utan ny närkontakt
    if (photonT > 0 && !st.flags.photon && now - lastBh.t > 3 && now - photonT > 3) {
      var e = lastBh.e; if (!e || !isFinite(e.dist) || e.dist > (e.radius || 0) * 3) { st.flags.photon = 1; photonT = 0; save(); markDirty(); }
    }
    // inrattade linjer/ekon (låser upp kunskapsposter)
    tuneAcc += dt;
    if (tuneAcc > 0.5 && S.started) {
      tuneAcc = 0; var lf = Math.log(S.freq);
      for (var i = 0; i < TUNE.length; i++) if (Math.abs(TUNE[i].lf - lf) < 0.003 && !st.tuned[TUNE[i].k]) { st.tuned[TUNE[i].k] = 1; save(); dirty.codex = true; }
    }
    alT += dt; if (alDirty && alT > 1) { alT = 0; syncAliens(); }
    c2SyncT += dt; if (c2SyncT > (c2Dirty ? 0.5 : 4)) { c2SyncT = 0; syncC2(); }
    if (P.speed > 20) lastActivity = now;
    if (!S.started) return;
    if (!st.tutDone) pollInter(); else if (held.length) releaseHeld();
    if (interSayT > 0 && now > interSayT && !quiet() && S.mode === 'flight') {
      interSayT = -1;
      if (interActive() && !st.c2['stand-up']) {
        say(touch ? 'Tove här, från verkstaden. Snyggt låst! Res dig ur stolen – tryck på rutan mitt i bild – och kom bak. Vi har något åt dig.'
                  : 'Tove här, från verkstaden. Snyggt låst! Res dig ur stolen – rutan mitt i bild eller E – och kom bak. Vi har något åt dig.', { who: 'Tove', tone: 'info', priority: true });
      }
    }
    if (!quiet()) {
      if (!st.tutDone) { if (S.mode !== 'walk') pollTutorial(dt); } else if (!ending.on) pollMissions(dt);
      if (!ending.on) pollC2(dt);
    }
    // sparsamma kommentarer
    if (st.tutDone && S.mode !== 'walk' && P.boosting && !HR.autopilot && P.speed > 320) later('Boost: fyra gånger marschfart. Verkliga avstånd är så stora att ljuset självt behöver år – här är de ihoptryckta.', { tone: 'info' }, 'boost');
    if (st.tutDone && P.position.lengthSq() > 9e6) later('Du är över 3 000 enheter hemifrån. Pulsarer och andra källor ligger här ute, svarta hål ännu längre bort.', { tone: 'info' }, 'far');
    if (pending.length && !ending.on) {
      var q = pending[0];
      if (now - q.born > 90 || (q.cond && !q.cond())) pending.shift();
      else if (unsolicited(q.text, q.o)) pending.shift();
    } else if (now - lastActivity > 60 && now - idleSaid > 120 && !ending.on && crewTour() !== 'active' && !(HR.dialog && HR.dialog.isOpen && HR.dialog.isOpen())) {
      var c = focus();
      if (unsolicited(c.kind === 'free' ? 'Allt är klart, men rymden finns kvar. Loggen visar vad du inte har hittat än.' : 'Vill du ha något att göra? Aktuellt mål: ' + c.title + '. ' + c.hint, { tone: 'info' })) idleSaid = now;
    }
    // ny kunskap
    var n = countCodex();
    if (codexOpenCount >= 0 && n > codexOpenCount) { dirty.codex = true; if (now - lastCodexToast > 40 && missionWait <= 0 && st.tutDone) { lastCodexToast = now; HR.ui.toast('Ny kunskap i loggen (' + n + ' av ' + CODEX.length + ')', 'science'); } }
    codexOpenCount = n;
    refreshObjective();
    render(false);
  }
  var lastCodexToast = -99, c2SyncT = 0;

  // ------------------------------------------------------------------ nollställning
  function tryReset(o, name) { try { if (o && typeof o.reset === 'function') { o.reset(); return true; } } catch (e) { try { HR.fail('story.reset:' + name, e); } catch (e2) {} } return false; }
  function reset() {
    resetting = true;
    try { HR.bus.emit('story:reset', {}); } catch (e0) {}
    // Andra moduler nollställer sitt eget minne först (de sparar annars tillbaka det vid omladdningen).
    var mods = ['inv', 'build', 'units', 'dialog', 'flags', 'quests', 'rep', 'tour', 'crew', 'ship', 'eva', 'landing', 'sites', 'tools', 'drones', 'fleet', 'encounters', 'city', 'station', 'alienworlds'];
    var did = {};
    mods.forEach(function (n) { var o = HR[n]; if (o && did[n] === undefined) did[n] = tryReset(o, n); });
    if (!did.flags) { try { if (HR.flags && HR.flags.all && HR.flags.set) { var F = HR.flags.all() || {}; for (var fk in F) if (F[fk]) HR.flags.set(fk, false); } } catch (e1) {} }
    if (!did.rep) { try { if (HR.rep && HR.rep.factions && HR.rep.set) arr(HR.rep.factions()).forEach(function (fa) { if (fa && fa.id) HR.rep.set(fa.id, FACTION_START[fa.id] || 0); }); } catch (e3) {} }
    try {
      var rm = [];
      for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.lastIndexOf((HR.save && HR.save.prefix) || 'hyperrealm.v1.', 0) === 0) rm.push(k); }
      rm.forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) {}
    // även i minnet, ifall sidan inte kan laddas om
    var d = S.discoveries; for (var k2 in d) delete d[k2];
    S.score = 0; st = fresh(); fl = {}; adaLog.length = 0; pending.length = 0; saveDirty = false; adaDirty = false; resetArmed = 0;
    HR.save.set('disc', {}); HR.save.set('score', 0); HR.save.set(SAVE, st); HR.save.set('story.ada', []); HR.save.set('pos', null);
    try { localStorage.removeItem(((HR.save && HR.save.prefix) || 'hyperrealm.v1.') + 'pos'); } catch (e) {}
    // Spärra sparandet tills sidan har laddats om: andra modulers pagehide-sparning får inte väcka det raderade till liv.
    var realSet = HR.save.set;
    HR.save.set = function (k, v) { if (k === SAVE || k === 'story.ada' || k === 'disc' || k === 'score') realSet.call(HR.save, k, v); };
    try { window.location.reload(); } catch (e) {}
    // om omladdning inte tillåts: börja om på plats
    setTimeout(function () {
      HR.save.set = realSet;
      resetting = false; st.seen = true; c2Dirty = true; objKey = ''; markDirty(); HR.bus.emit('score', { score: 0 });
      startQuat = HR.player.quaternion.clone(); startLogT = S.logT; tut.t = 0; tut.wait = 1;
      say('Allt är nollställt. Vi börjar om: ' + stepIntro(0), { tone: 'info' }); render(true);
    }, 1500);
  }
  var resetting = false;

  // ------------------------------------------------------------------ registrering
  HR.story = {
    current: current, focus: function () { return focus(false); }, skipTutorial: skipTutorial,
    chapter2: C2.map(function (m) { return { id: m.id, title: m.title, points: m.pts }; }),
    isDone: function (id) { return !!(st.c2[id] || st.done[id]); }, reset: reset, summary: function () { showSummary(false); }, stats: stats,
    missions: MISSIONS.map(function (m) { return { id: m.id, title: m.title, points: m.pts }; }), steps: STEPS.map(function (s) { return { id: s.id, title: s.title }; }),
    // för HUD och andra moduler: var målet finns (MÅL-pilen), om introduktionen pågår, och om ett system är presenterat
    target: target,
    busy: function () { return !!S.started && !st.tutDone; },          // guiden/mellanspelet pågår: starta inga egna händelser då
    shown: function (sys) {
      if (st.tutDone) return true;
      if (sys === 'tuner') return st.tut >= TUNER_IDX;
      if (sys === 'time') return st.tut >= TIME_IDX && !interActive();
      if (sys === 'hyper') return st.tut >= stepIdx('hyper');
      return true;
    },
    stage: function () { return st.tutDone ? 'free' : interActive() ? 'inter' : STEPS[st.tut] ? STEPS[st.tut].id : 'free'; }
  };
  HR.register({
    id: 'story',
    init: function () {
      var style = document.createElement('style'); style.textContent = css + '\n.story-danger{border-color:var(--warn)!important;color:var(--warn)!important;}'; document.head.appendChild(style);
      buildCodex(); buildTune();
      // Ny spelare: första folkloremötet (encounters.js) får inte avbryta guiden. Modulen läser sin sparfil i sin
      // egen init (efter vår); en ny fil med 'last' framflyttad ger guiden och rundturen arbetsro i ca 7 minuters flygtid.
      try { if (!st.seen && HR.save.get('encounters', null) == null) HR.save.set('encounters', { play: 0, last: 200, cd: {}, n: {}, told: false }); } catch (e) {}
      panel = HR.ui.addPanel({
        id: 'log', label: 'Logg', title: 'Loggbok',
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5h10.5a1.5 1.5 0 0 1 1.5 1.5v15.5H7.5A1.5 1.5 0 0 1 6 19V3.5z"/><path d="M6 17.5h12M9.5 8h5M9.5 11.5h5"/></svg>',
        help: 'Loggboken: uppdrag, upptäckter, kunskap och allt ADA har sagt.',
        build: buildPanel,
        onOpen: function () { markDirty(); resetArmed = 0; setTab(tab); },
        onClose: function () { resetArmed = 0; }
      });
      buildObjective();
      wire(); wrapActions(); wrapSay();
      var flush = function () { HR.save.set(SAVE, st); HR.save.set('story.ada', adaLog); saveDirty = adaDirty = false; };
      window.addEventListener('pagehide', function () { if (!resetting) flush(); });
      document.addEventListener('visibilitychange', function () { if (document.hidden && !resetting) flush(); });
      st.rank = Math.max(st.rank, 0); if (rankIndex(S.score) > st.rank) st.rank = rankIndex(S.score);
      if (S.epoch && S.started) st.epochs[S.epoch.id] = 1;
      codexOpenCount = -1;
    },
    update: function (dt) {
      now += dt;
      if (resetting) return;
      if (ending.on) tickEnding(dt);
      if (fb) { try { tickFlyby(dt); } catch (e) { endFlyby(); HR.fail('story.flyby', e); } }
      else if (flybyT > 0 && now > flybyT && !quiet()) startFlyby();
      pollAcc += dt;
      if (pollAcc >= 0.25) { var d = pollAcc; pollAcc = 0; poll(d); }
      saveT += dt;
      if (saveT > 2) {
        saveT = 0;
        if (saveDirty) { saveDirty = false; HR.save.set(SAVE, st); }
        if (adaDirty) { adaDirty = false; HR.save.set('story.ada', adaLog); }
      }
    }
  });
})();
