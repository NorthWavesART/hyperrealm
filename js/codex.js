/* Hyperrealm — codex.js  (modul-id 'codex')
   PRESTATIONER, KODEX OCH SPELARPROFIL: långsiktig motivation.

   UTMÄRKELSER  60 märken i brons/silver/guld, drivna av befintliga händelser (discover, contact, decode:done,
                place:enter, build:made, unit:added, quest:done, job:done, combat:end, wormhole:enter,
                blackhole:near, death, timejump:done, hyper:found, tour, gift, travel:jump, photo, story:end …)
                och runda 4 (weather:*, mine:yield, outpost:built, ruins:done, spectro:solved, race:finish).
                Vissa är dolda tills de låses upp. Räknare visas som "3/10 svarta hål". Varje märke har ett
                procedurellt ritat emblem (canvas 2D). Upplåsning: egen toast + kort Web Audio-klang
                (tyst om HR.audio.muted()), HR.bus.emit('codex:badge', {id}). Silver ger 30 kr, guld 120 kr.
                Märken som följer av upptäckter räknas även retroaktivt för gamla sparfiler (en samlad toast).
   STATISTIK    flugen sträcka (spelskala 1 enhet = 0,01 ljusår; AE), hoppad sträcka, tid i hyperrealmen,
                tidigaste/senaste kosmiska tid, närmaste svarta hål (rs), största tidsdilatation, platser,
                varelser, byggen.
   KODEX        uppslagsverk över HR.state.discoveries, grupperat per kategori, märkt VERKLIGT / TEORI /
                FOLKLORE / FIKTION, med sökruta.
   PROFIL       rangtitel ur pilotpoäng (märkespoäng + 2 per upptäckt), pilotkort (canvas, ladda ner PNG).
   NÅS VIA      tangent K (dator) · pausmenyn: "Utmärkelser" och "Kodex" (HR.menu.add, om settings.js finns).
                Helskärmsark med egen DOM; HR.state.modal = true medan det är öppet.
   API          HR.codex = { open(tab?), close(), toggle(), isOpen(), badges(), stats(), rank(), unlock(id) }
                tab: 'badges' | 'codex' | 'profile'
   HÄNDELSER    'codex:badge' {id, tier, name}   'codex:open' {tab}   'codex:close'
   SPARAT       HR.save 'codex' { v, got:{id:ms}, cnt:{}, sets:{namn:{nyckel:1}}, st:{…}, seen:{id:1}, call } */
(function () {
  'use strict';
  var HR = window.HR; if (!HR || !HR.bus) return;
  var U = HR.util;
  var el = function (t, a, c) { return HR.ui.el(t, a, c); };
  function fail(w, e) { try { HR.fail('codex:' + w, e); } catch (x) {} }
  function help(n, t) { try { HR.ui.help(n, t); } catch (e) {} return n; }
  function emit(e, p) { try { HR.bus.emit(e, p); } catch (x) {} }
  function say(t, o) { try { HR.say(t, o); } catch (e) {} }
  function num(n, d) { return Number(n).toLocaleString('sv-SE', { maximumFractionDigits: d == null ? 0 : d }); }

  var LY_PER_UNIT = 0.01, AU_PER_LY = 63241.077;

  // ================================================================== sparat
  function isObj(o) { return o && typeof o === 'object' && !Array.isArray(o); }
  function loadSave() {
    var s = null; try { s = HR.save.get('codex', null); } catch (e) { s = null; }
    if (!isObj(s)) s = {};
    ['got', 'cnt', 'sets', 'st', 'seen'].forEach(function (k) { if (!isObj(s[k])) s[k] = {}; });
    var st = s.st;
    ['dist', 'jump', 'hyperT', 'playT'].forEach(function (k) { st[k] = +st[k] > 0 ? +st[k] : 0; });
    st.maxDil = +st.maxDil >= 1 ? +st.maxDil : 1;
    st.minRs = +st.minRs > 0 ? +st.minRs : null;
    st.minLogT = isFinite(+st.minLogT) && st.minLogT !== null ? +st.minLogT : null;
    st.maxLogT = isFinite(+st.maxLogT) && st.maxLogT !== null ? +st.maxLogT : null;
    for (var k in s.cnt) if (!(+s.cnt[k] >= 0)) s.cnt[k] = 0;
    for (var j in s.sets) if (!isObj(s.sets[j])) s.sets[j] = {};
    if (typeof s.call !== 'string') s.call = '';
    s.v = 1;
    return s;
  }
  var SV = loadSave();
  var dirty = false, saveT = 0;
  function persist() { dirty = true; }
  function flush() { if (!dirty) return; dirty = false; try { HR.save.set('codex', SV); } catch (e) {} }
  function inc(k, n) { SV.cnt[k] = (SV.cnt[k] || 0) + (n == null ? 1 : n); persist(); want(); }
  function cnt(k) { return SV.cnt[k] || 0; }
  function addSet(k, key) { if (key == null || key === '') return; var s = SV.sets[k] || (SV.sets[k] = {}); key = String(key); if (!s[key]) { s[key] = 1; persist(); want(); } }
  function setN(k) { var s = SV.sets[k]; if (!s) return 0; var n = 0; for (var x in s) n++; return n; }

  // ================================================================== hjälpare: upptäckter och data
  function D() { return (HR.state && HR.state.discoveries) || {}; }
  function has(id) { return !!D()[id]; }
  function dc(pre, not) {
    var n = 0, d = D(); for (var k in d) {
      if (k.indexOf(pre) !== 0) continue;
      if (not) { var skip = false; for (var i = 0; i < not.length; i++) if (k.indexOf(not[i]) === 0) { skip = true; break; } if (skip) continue; }
      n++;
    }
    return n;
  }
  function discTotal() { var n = 0, d = D(); for (var k in d) n++; return n; }
  function speciesList() { var c = HR.data && HR.data.civs; return (c && Array.isArray(c.species)) ? c.species : []; }
  function civCount() {
    var sp = speciesList(), n = 0;
    for (var i = 0; i < sp.length; i++) if (has('civ:' + sp[i].id) || (SV.sets.civ && SV.sets.civ[sp[i].id])) n++;
    return Math.max(n, setN('civ'));
  }
  function civTotal() { return speciesList().length || 10; }
  function bhCount() { return dc('bh:', ['bh:concept-', 'bh:evaporation']); }
  function bhTotal() { var b = HR.data && HR.data.blackholes; var n = b && Array.isArray(b.catalog) ? b.catalog.length : 0; return n ? Math.min(n, 12) : 8; }
  function epochTotal() { var t = HR.data && HR.data.timeline; return t && Array.isArray(t.epochs) && t.epochs.length ? t.epochs.length : 12; }
  function worldTotal() { var n = 0; try { var l = HR.places && HR.places.list; for (var k in l) if (k.indexOf('world:') === 0) n++; } catch (e) {} return n || 9; }
  function placesWith(pre) { var s = SV.sets.place || {}, n = 0; for (var k in s) if (k.indexOf(pre) === 0) n++; return n; }
  function unitCount(cats) { var n = 0; try { if (HR.units && HR.units.byCategory) cats.forEach(function (c) { n += (HR.units.byCategory(c) || []).length; }); } catch (e) {} return n; }
  function ly() { return SV.st.dist * LY_PER_UNIT; }

  // ================================================================== utmärkelser
  var CATS = [
    ['signal', 'Signaler och upptäckter'], ['grav', 'Svarta hål och maskhål'], ['tid', 'Tidsresor'], ['kontakt', 'Kontakt'],
    ['hyper', 'Hyperrealmen'], ['fots', 'Till fots'], ['bygg', 'Byggare och flotta'], ['uppdrag', 'Uppdrag och strid'],
    ['falt', 'Fältarbete'], ['resa', 'Resor'], ['ovrigt', 'Övrigt']
  ];
  var TIER = { b: { name: 'Brons', pts: 10, cr: 0, rim: ['#f0b27a', '#9c5b2c', '#5a2f12'] }, s: { name: 'Silver', pts: 25, cr: 30, rim: ['#f4f8fc', '#a9b6c4', '#56616e'] }, g: { name: 'Guld', pts: 60, cr: 120, rim: ['#fff1b0', '#e7b23c', '#7a5212'] } };
  var BADGES = [], BY = {};
  function B(id, cat, tier, name, desc, icon, goal, prog, unit, hidden) {
    var b = { id: id, cat: cat, tier: tier, name: name, desc: desc, icon: icon, goal: goal, prog: prog, unit: unit || '', hidden: !!hidden };
    BADGES.push(b); BY[id] = b;
  }
  function flag(v) { return v ? 1 : 0; }
  // --- signaler
  B('sig-1', 'signal', 'b', 'Första signalen', 'Gör din första upptäckt.', 'wave', 1, discTotal, 'upptäckter');
  B('sig-100', 'signal', 'g', 'Stjärnkatalogen', 'Samla 100 upptäckter i loggboken.', 'book', 100, discTotal, 'upptäckter');
  B('hi-line', 'signal', 'b', 'Tjugoen centimeter', 'Hitta vätelinjen vid 1420 MHz.', 'dish', 1, function () { return flag(has('line:hi-21cm')); });
  B('lines-5', 'signal', 'b', 'Prisman', 'Identifiera fem spektrallinjer.', 'prism', 5, function () { return dc('line:'); }, 'linjer');
  B('cmb', 'signal', 's', 'Ekot av början', 'Hör den kosmiska bakgrundsstrålningen.', 'sun', 1, function () { return flag(has('line:cmb')); });
  // --- svarta hål och maskhål
  B('bh-1', 'grav', 'b', 'Vid horisonten', 'Hitta ditt första svarta hål.', 'bh', 1, bhCount, 'svarta hål');
  B('bh-all', 'grav', 's', 'Mörkrets kartograf', 'Hitta många svarta hål.', 'bh', 0, bhCount, 'svarta hål');
  B('bh-10rs', 'grav', 's', 'Nära ögat', 'Flyg inom 10 Schwarzschildradier från ett svart hål.', 'bh', 1, function () { return flag(SV.st.minRs !== null && SV.st.minRs <= 10); });
  B('bh-photon', 'grav', 'g', 'Fotonsfären', 'Flyg innanför 1,6 rs, där ljuset självt kan gå i bana.', 'eye', 1, function () { return flag(SV.st.minRs !== null && SV.st.minRs <= 1.6); }, '', true);
  B('dil-10', 'grav', 's', 'Långsam sekund', 'Upplev tidsdilatation där en sekund hos dig är tio därute.', 'hourglass', 1, function () { return flag(SV.st.maxDil >= 10); });
  B('bh-death', 'grav', 'b', 'Spagettifierad', 'Fall in i ett svart hål.', 'spaghetti', 1, function () { return cnt('death'); }, '', true);
  B('bh-evap', 'grav', 'g', 'Hawkings vittne', 'Se ett svart hål dunsta bort.', 'spark', 1, function () { return flag(has('bh:evaporation') || cnt('evap')); }, '', true);
  B('wh-1', 'grav', 'b', 'Genvägen', 'Res genom ett maskhål.', 'wh', 1, function () { return cnt('wh'); }, 'resor');
  B('wh-bounce', 'grav', 'b', 'Studsad', 'Bli tillbakakastad av ett maskhål.', 'wh', 1, function () { return cnt('whBounce'); }, '', true);
  // --- tid
  B('tj-1', 'tid', 'b', 'Tidsturist', 'Gör din första tidsresa.', 'hourglass', 1, function () { return cnt('tj'); }, 'resor');
  B('bigbang', 'tid', 's', 'Nära början', 'Res till universums första år.', 'spark', 1, function () { return flag(SV.st.minLogT !== null && SV.st.minLogT < 0); });
  B('planck', 'tid', 'g', 'Planckväggen', 'Res ända in i den första bråkdelen av en sekund.', 'spark', 1, function () { return flag(SV.st.minLogT !== null && SV.st.minLogT < -30); }, '', true);
  B('farfut', 'tid', 's', 'Sista ljuset', 'Res bortom stjärnornas tid, mot universums slut.', 'sun', 1, function () { return flag(SV.st.maxLogT !== null && SV.st.maxLogT > 40); });
  B('epochs-8', 'tid', 's', 'Epokvandrare', 'Besök åtta kosmiska epoker.', 'hourglass', 8, function () { return dc('epoch:', ['epoch:ms-']); }, 'epoker');
  B('epochs-all', 'tid', 'g', 'Hela berättelsen', 'Besök alla kosmiska epoker.', 'book', 0, function () { return dc('epoch:', ['epoch:ms-']); }, 'epoker');
  // --- kontakt
  B('civ-1', 'kontakt', 's', 'Första kontakten', 'Få kontakt med en civilisation.', 'tri', 1, civCount, 'civilisationer');
  B('civ-5', 'kontakt', 's', 'Diplomat', 'Få kontakt med fem civilisationer.', 'tri', 5, civCount, 'civilisationer');
  B('civ-all', 'kontakt', 'g', 'Galaxens värd', 'Få kontakt med alla civilisationer.', 'tri', 0, civCount, 'civilisationer');
  B('dec-1', 'kontakt', 'b', 'Kodknäckare', 'Avkoda ett meddelande.', 'key', 1, function () { return cnt('decode'); }, 'meddelanden');
  B('gift', 'kontakt', 'b', 'Gåvan', 'Ta emot en gåva från en civilisation.', 'gift', 1, function () { return cnt('gift'); });
  B('drake', 'kontakt', 'b', 'Ekvationen', 'Hitta Drakes ekvation och Fermis paradox.', 'book', 2, function () { return flag(has('civ:drake')) + flag(has('civ:fermi')); }, 'av två');
  B('folk-3', 'kontakt', 's', 'Folkloresamlare', 'Möt tre farkoster ur ufo-folkloren.', 'saucer', 3, function () { return Math.max(dc('encounter:', ['encounter:saucer', 'encounter:zeta']), setN('enc')); }, 'möten');
  B('saucer', 'kontakt', 's', 'Ombord hos de grå', 'Kliv ombord på ett tefat.', 'saucer', 1, function () { return flag((SV.sets.place || {}).saucer || has('encounter:saucer')); }, '', true);
  // --- hyper
  B('hyp-1', 'hyper', 's', 'Andra sidan', 'Hitta en hyperresonans.', 'diamond', 1, function () { return Math.max(dc('hyper:'), cnt('hyper')); });
  B('hyp-time', 'hyper', 's', 'Hyperrealmsvana', 'Tillbringa tio minuter i hyperrealmen.', 'diamond', 10, function () { return Math.floor(SV.st.hyperT / 60); }, 'minuter');
  B('hyp-choir', 'hyper', 'g', 'Körens dirigent', 'Hitta alla hyperresonanser.', 'diamond', 1, function () { return flag(has('hyper:choir')); }, '', true);
  // --- till fots
  B('tour', 'fots', 'b', 'Välkommen ombord', 'Gå hela rundturen på skeppet.', 'door', 1, function () { return cnt('tour'); });
  B('land-1', 'fots', 'b', 'Fotavtryck', 'Landa på en himlakropp.', 'flag', 1, function () { return setN('land'); }, 'landningar');
  B('land-10', 'fots', 's', 'Världsvandrare', 'Landa på tio olika platser.', 'flag', 10, function () { return setN('land'); }, 'platser');
  B('port', 'fots', 'b', 'Neonnätter', 'Gå i Port Asfalt på Mars.', 'neon', 1, function () { return flag((SV.sets.place || {})['port-asfalt']); });
  B('station', 'fots', 'b', 'Knutpunkt', 'Besök rymdstationen Knutpunkten.', 'ring', 1, function () { return flag((SV.sets.place || {}).knutpunkten); });
  B('worlds-3', 'fots', 's', 'Gäst hos främlingar', 'Besök tre främmande världar.', 'tri', 3, function () { return placesWith('world:'); }, 'världar');
  B('eva', 'fots', 'b', 'Magnetstövlar', 'Gå ut på skrovet.', 'helmet', 1, function () { return flag((SV.sets.place || {}).hull); });
  B('beings-10', 'fots', 's', 'Känd i kvarteren', 'Prata med tio olika varelser.', 'faces', 10, function () { return setN('being'); }, 'varelser');
  // --- bygg
  B('build-1', 'bygg', 'b', 'Verkstadsdebut', 'Bygg något.', 'gear', 1, function () { return cnt('build'); }, 'byggen');
  B('build-30', 'bygg', 'g', 'Varvsmästare', 'Bygg trettio saker.', 'gear', 30, function () { return cnt('build'); }, 'byggen');
  B('drones-3', 'bygg', 's', 'Svärmens hjärta', 'Ha tre drönare, robotar eller svärmar samtidigt.', 'drone', 3, function () { return Math.max(cnt('droneMax'), unitCount(['drone', 'robot', 'swarm'])); }, 'enheter');
  B('fleet-3', 'bygg', 'g', 'Amiral', 'Ha tre skepp i din flotta.', 'ship', 3, function () { return Math.max(cnt('fleetMax'), unitCount(['ship', 'fleet', 'alien'])); }, 'skepp');
  // --- uppdrag och strid
  B('quest-1', 'uppdrag', 'b', 'Ärendet', 'Slutför ett uppdrag åt någon du mött.', 'check', 1, function () { return cnt('quest'); }, 'uppdrag');
  B('job-1', 'uppdrag', 'b', 'Frilansare', 'Klara ett kontrakt från uppdragstavlan.', 'check', 1, function () { return cnt('job'); }, 'kontrakt');
  B('job-25', 'uppdrag', 'g', 'Legend på tavlan', 'Klara tjugofem kontrakt.', 'check', 25, function () { return cnt('job'); }, 'kontrakt');
  B('win-1', 'uppdrag', 's', 'Försvarare', 'Slå tillbaka ett anfall.', 'shield', 1, function () { return cnt('win'); }, 'segrar');
  // --- fältarbete (runda 4)
  B('wx-3', 'falt', 'b', 'Stormjägare', 'Upplev tre olika väderhändelser.', 'cloud', 3, function () { return setN('wx'); }, 'väder');
  B('mine-50', 'falt', 'b', 'Malmletare', 'Bryt 50 enheter malm.', 'pick', 50, function () { return cnt('mine'); }, 'enheter');
  B('outpost-1', 'falt', 's', 'Nybyggare', 'Bygg en utpost.', 'house', 1, function () { return cnt('outpost'); }, 'utposter');
  B('ruins-1', 'falt', 's', 'Arkeolog', 'Utforska en ruin till slutet.', 'column', 1, function () { return cnt('ruins'); }, 'ruiner');
  B('spec-1', 'falt', 'b', 'Spektroskopist', 'Läs av en planets atmosfär i spektrum.', 'prism', 1, function () { return cnt('spectro'); }, 'planeter');
  B('race-1', 'falt', 'b', 'Startlinjen', 'Kör klart ett lopp.', 'race', 1, function () { return cnt('race'); }, 'lopp');
  B('race-rec', 'falt', 's', 'Banrekord', 'Slå ditt eget rekord på en bana.', 'race', 1, function () { return cnt('raceRec'); });
  // --- resor
  B('dist-100', 'resa', 'b', 'Långfärd', 'Flyg 100 ljusår (spelskala).', 'star', 100, function () { return Math.floor(ly()); }, 'ljusår');
  B('dist-1k', 'resa', 's', 'Ljusårsslukare', 'Flyg 1 000 ljusår (spelskala).', 'star', 1000, function () { return Math.floor(ly()); }, 'ljusår');
  B('dist-10k', 'resa', 'g', 'Galaxkorsare', 'Flyg 10 000 ljusår (spelskala).', 'star', 10000, function () { return Math.floor(ly()); }, 'ljusår');
  // --- övrigt
  B('photo', 'ovrigt', 'b', 'Fotograf', 'Öppna fotoläget.', 'eye', 1, function () { return cnt('photo'); });
  B('story', 'ovrigt', 'g', 'Slutet på början', 'Nå slutet av berättelsen.', 'book', 1, function () { return cnt('storyEnd'); });
  function rva(k) { try { var r = HR.save.get('ronnyeva', null); return r && r[k] ? 1 : 0; } catch (e) { return 0; } }
  B('rymdfiskare', 'ovrigt', 'g', 'Rymdfiskare', 'Fiska upp Ronny med magnetlinan när han driver iväg i rymden.', 'helmet', 1, function () { return rva('everRescued'); });
  B('tystnaden', 'ovrigt', 'b', 'Tystnaden', 'Ronnys sista ton över radion.', 'wave', 1, function () { return rva('everLost'); }, '', true);
  B('meta', 'ovrigt', 'g', 'Kodexens väktare', 'Lås upp 40 utmärkelser.', 'book', 40, function () { return gotCount(); }, 'utmärkelser', true);

  function goalOf(b) {
    if (b.goal) return b.goal;
    if (b.id === 'bh-all') return bhTotal();
    if (b.id === 'epochs-all') return epochTotal();
    if (b.id === 'civ-all') return civTotal();
    return 1;
  }
  function progOf(b) { var v = 0; try { v = +b.prog() || 0; } catch (e) { v = 0; } return v; }
  function gotCount() { var n = 0; for (var k in SV.got) if (BY[k]) n++; return n; }
  function badgePts() { var p = 0; for (var k in SV.got) if (BY[k]) p += TIER[BY[k].tier].pts; return p; }
  function pilotPts() { return badgePts() + discTotal() * 2; }

  var RANKS = [
    [0, 'Lyssnare'], [40, 'Brusvakt'], [100, 'Signaljägare'], [190, 'Frekvensspårare'], [300, 'Horisontseglare'],
    [440, 'Tidsvandrare'], [620, 'Kontaktpilot'], [840, 'Stjärnkartograf'], [1100, 'Maskhålsnavigatör'],
    [1400, 'Galaxvandrare'], [1800, 'Rumtidens lots'], [2300, 'Hyperrealmens väktare']
  ];
  function rank() {
    var p = pilotPts(), i = 0; for (var k = 0; k < RANKS.length; k++) if (p >= RANKS[k][0]) i = k;
    var nx = RANKS[i + 1] || null;
    return { i: i, name: RANKS[i][1], pts: p, at: RANKS[i][0], next: nx ? nx[0] : null, nextName: nx ? nx[1] : null };
  }

  // ---------- upplåsning
  var wantCheck = true, checkT = 0, ready = false;
  function want() { wantCheck = true; }
  function check(silent) {
    var fresh = [];
    for (var pass = 0; pass < 2; pass++) {          // andra varvet: meta-märket som beror på antal
      for (var i = 0; i < BADGES.length; i++) {
        var b = BADGES[i]; if (SV.got[b.id]) continue;
        if (progOf(b) >= goalOf(b)) { SV.got[b.id] = Date.now(); fresh.push(b); persist(); }
      }
    }
    if (!fresh.length) return;
    var r0 = lastRank;
    fresh.forEach(function (b) {
      var t = TIER[b.tier];
      if (t.cr) { try { if (HR.inv && HR.inv.add) HR.inv.add('credits', t.cr, { silent: true }); } catch (e) { fail('reward', e); } }
      emit('codex:badge', { id: b.id, tier: b.tier, name: b.name });
    });
    if (silent) {
      if (fresh.length) queueToast({ title: fresh.length + (fresh.length === 1 ? ' utmärkelse' : ' utmärkelser') + ' från tidigare färder', sub: 'Tryck K eller öppna menyn → Utmärkelser.', badge: fresh[0], quiet: true });
    } else {
      fresh.forEach(function (b) { queueToast({ title: b.name, sub: TIER[b.tier].name + ' · ' + b.desc + (TIER[b.tier].cr ? ' +' + TIER[b.tier].cr + ' kr' : ''), badge: b }); });
      if (!SV.cnt.firstBadgeSaid) { SV.cnt.firstBadgeSaid = 1; say('Ny utmärkelse. Alla dina märken, din statistik och kodexen över allt du hittat finns under tangent K eller i menyn.', { tone: 'ok', key: 'codex:first' }); }
    }
    var r1 = rank();
    if (lastRank !== null && r1.i > r0) queueToast({ title: 'Ny rang: ' + r1.name, sub: r1.pts + ' pilotpoäng', rank: true });
    lastRank = r1.i;
    if (isOpen) render();
  }
  var lastRank = null;

  // ================================================================== emblem (canvas 2D)
  var embCache = {};
  function emblemURL(b, locked, size) {
    var key = b.id + (locked ? (b.hidden ? ':h' : ':l') : ':u') + ':' + size;
    if (embCache[key]) return embCache[key];
    var cv = document.createElement('canvas'); cv.width = cv.height = size;
    drawEmblem(cv.getContext('2d'), b, locked, size, 0, 0);
    var u = ''; try { u = cv.toDataURL('image/png'); } catch (e) { u = ''; }
    embCache[key] = u; return u;
  }
  function drawEmblem(g, b, locked, size, ox, oy) {
    var R = size / 2, cx = ox + R, cy = oy + R, t = TIER[b.tier], rim = locked ? ['#59606c', '#323843', '#1a1e26'] : t.rim;
    var seed = U.hash(b.id), rnd = U.rng(seed);
    g.save();
    // yttre glöd
    if (!locked) { var gl = g.createRadialGradient(cx, cy, R * 0.6, cx, cy, R); gl.addColorStop(0, 'rgba(255,179,71,0.0)'); gl.addColorStop(0.85, 'rgba(255,179,71,0.18)'); gl.addColorStop(1, 'rgba(255,179,71,0)'); g.fillStyle = gl; g.fillRect(ox, oy, size, size); }
    // kant: kugg/nockar
    var notches = b.tier === 'g' ? 24 : b.tier === 's' ? 18 : 12, ro = R * 0.94, ri = R * 0.86;
    g.beginPath();
    for (var i = 0; i <= notches * 2; i++) { var a = i / (notches * 2) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? ri : ro; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
    g.closePath();
    var rg = g.createLinearGradient(ox, oy, ox + size, oy + size); rg.addColorStop(0, rim[0]); rg.addColorStop(0.5, rim[1]); rg.addColorStop(1, rim[2]);
    g.fillStyle = rg; g.fill();
    // skiva
    var fr = R * 0.78;
    var fg = g.createRadialGradient(cx - fr * 0.3, cy - fr * 0.35, fr * 0.1, cx, cy, fr);
    fg.addColorStop(0, locked ? '#1c2029' : '#1d2333'); fg.addColorStop(1, locked ? '#0b0d12' : '#070a12');
    g.beginPath(); g.arc(cx, cy, fr, 0, Math.PI * 2); g.fillStyle = fg; g.fill();
    g.lineWidth = Math.max(1, size * 0.018); g.strokeStyle = locked ? 'rgba(120,130,145,.5)' : 'rgba(255,179,71,.75)'; g.stroke();
    // instrumentskala
    var ticks = 36; g.lineWidth = Math.max(0.7, size * 0.01);
    for (var k = 0; k < ticks; k++) {
      var aa = k / ticks * Math.PI * 2, long = k % 3 === 0, r1 = fr * 0.9, r2 = fr * (long ? 0.8 : 0.85);
      g.strokeStyle = locked ? 'rgba(120,130,145,.35)' : (long ? 'rgba(255,200,120,.7)' : 'rgba(255,179,71,.35)');
      g.beginPath(); g.moveTo(cx + Math.cos(aa) * r1, cy + Math.sin(aa) * r1); g.lineTo(cx + Math.cos(aa) * r2, cy + Math.sin(aa) * r2); g.stroke();
    }
    // en "nål" som varierar per märke
    var na = rnd() * Math.PI * 2;
    g.strokeStyle = locked ? 'rgba(120,130,145,.3)' : 'rgba(127,214,255,.55)'; g.lineWidth = Math.max(0.8, size * 0.012);
    g.beginPath(); g.arc(cx, cy, fr * 0.72, na, na + 0.6 + rnd() * 1.2); g.stroke();
    // symbol
    g.translate(cx, cy); var s = fr * 0.52; g.scale(s, s);
    g.lineWidth = 0.11; g.lineCap = 'round'; g.lineJoin = 'round';
    var col = locked ? '#6d7482' : '#ffc673';
    g.strokeStyle = col; g.fillStyle = col;
    if (!locked) { g.shadowColor = 'rgba(255,170,60,.9)'; g.shadowBlur = size * 0.08; }
    if (locked && b.hidden) glyphQ(g); else { try { (GLYPH[b.icon] || GLYPH.star)(g, rnd); } catch (e) {} }
    g.restore();
    // tier-prickar
    if (!locked) {
      var n = b.tier === 'g' ? 3 : b.tier === 's' ? 2 : 1;
      for (var d = 0; d < n; d++) { g.beginPath(); g.arc(cx + (d - (n - 1) / 2) * size * 0.07, cy + fr * 0.83, size * 0.018, 0, Math.PI * 2); g.fillStyle = rim[0]; g.fill(); }
    }
  }
  function P(g, pts, close) { g.beginPath(); g.moveTo(pts[0], pts[1]); for (var i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); if (close) g.closePath(); g.stroke(); }
  function C(g, x, y, r, fill) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); if (fill) g.fill(); else g.stroke(); }
  function glyphQ(g) { g.font = 'bold 1.3px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 0, 0.05); }
  var GLYPH = {
    wave: function (g) { g.beginPath(); for (var i = 0; i <= 40; i++) { var x = -0.9 + i * 0.045; g.lineTo(x, Math.sin(i * 0.55) * 0.45 * Math.exp(-Math.abs(x) * 0.8)); } g.stroke(); },
    pulse: function (g) { P(g, [-0.9, 0.2, -0.45, 0.2, -0.3, -0.6, -0.12, 0.5, 0.05, 0.2, 0.9, 0.2]); C(g, 0.6, -0.45, 0.12, true); },
    dish: function (g) { g.beginPath(); g.arc(-0.1, -0.1, 0.65, 0.25 * Math.PI, 1.25 * Math.PI); g.closePath(); g.stroke(); P(g, [-0.1, -0.1, 0.45, -0.65]); C(g, 0.5, -0.7, 0.09, true); P(g, [-0.1, 0.35, -0.3, 0.85, 0.3, 0.85]); },
    prism: function (g) { P(g, [0, -0.7, 0.6, 0.45, -0.6, 0.45], true); P(g, [-0.95, 0.05, -0.3, -0.05]); g.lineWidth = 0.07; P(g, [0.3, -0.05, 0.95, -0.35]); P(g, [0.3, 0.0, 0.95, 0.0]); P(g, [0.3, 0.05, 0.95, 0.35]); },
    sun: function (g) { C(g, 0, 0, 0.35); for (var i = 0; i < 12; i++) { var a = i / 12 * Math.PI * 2; P(g, [Math.cos(a) * 0.5, Math.sin(a) * 0.5, Math.cos(a) * (i % 2 ? 0.7 : 0.85), Math.sin(a) * (i % 2 ? 0.7 : 0.85)]); } },
    bh: function (g) { g.save(); g.scale(1, 0.35); C(g, 0, 0, 0.9); g.restore(); g.save(); g.shadowBlur = 0; g.fillStyle = '#05070c'; C(g, 0, 0, 0.38, true); g.restore(); C(g, 0, 0, 0.42); g.beginPath(); g.arc(0, 0, 0.58, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); },
    wh: function (g) { g.beginPath(); for (var i = 0; i <= 80; i++) { var a = i * 0.16, r = 0.05 + i * 0.0105; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.stroke(); },
    hourglass: function (g) { P(g, [-0.5, -0.8, 0.5, -0.8, -0.5, 0.8, 0.5, 0.8, -0.5, -0.8]); P(g, [-0.15, 0.55, 0.15, 0.55]); C(g, 0, 0.62, 0.05, true); },
    spark: function (g) { P(g, [0, -0.9, 0.15, -0.15, 0.9, 0, 0.15, 0.15, 0, 0.9, -0.15, 0.15, -0.9, 0, -0.15, -0.15], true); C(g, 0, 0, 0.12, true); },
    spaghetti: function (g) { for (var k = -1; k <= 1; k++) { g.beginPath(); for (var i = 0; i <= 24; i++) { var y = -0.85 + i * 0.07; g.lineTo(k * 0.3 * (1 - i / 30) + Math.sin(i * 0.7 + k) * 0.12, y); } g.stroke(); } C(g, 0, 0.75, 0.13, true); },
    eye: function (g) { g.beginPath(); g.moveTo(-0.85, 0); g.quadraticCurveTo(0, -0.75, 0.85, 0); g.quadraticCurveTo(0, 0.75, -0.85, 0); g.stroke(); C(g, 0, 0, 0.25); C(g, 0, 0, 0.1, true); },
    tri: function (g) { P(g, [0, -0.8, 0.75, 0.55, -0.75, 0.55], true); C(g, 0, 0.1, 0.18); P(g, [0, -0.8, 0, -0.08]); },
    key: function (g) { P(g, [-0.55, -0.6, -0.8, -0.6, -0.8, 0.6, -0.55, 0.6]); P(g, [0.55, -0.6, 0.8, -0.6, 0.8, 0.6, 0.55, 0.6]); g.lineWidth = 0.09; P(g, [-0.4, -0.25, 0.4, -0.25]); P(g, [-0.4, 0.05, 0.15, 0.05]); P(g, [-0.4, 0.35, 0.3, 0.35]); },
    gift: function (g) { P(g, [-0.65, -0.2, 0.65, -0.2, 0.65, 0.75, -0.65, 0.75], true); P(g, [0, -0.2, 0, 0.75]); P(g, [-0.75, -0.2, 0.75, -0.2]); g.beginPath(); g.ellipse(-0.25, -0.45, 0.25, 0.15, 0.4, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.ellipse(0.25, -0.45, 0.25, 0.15, -0.4, 0, Math.PI * 2); g.stroke(); },
    book: function (g) { P(g, [0, -0.55, -0.8, -0.7, -0.8, 0.6, 0, 0.75, 0.8, 0.6, 0.8, -0.7, 0, -0.55, 0, 0.75]); g.lineWidth = 0.06; P(g, [-0.6, -0.3, -0.15, -0.22]); P(g, [-0.6, 0.0, -0.15, 0.08]); P(g, [0.15, -0.22, 0.6, -0.3]); },
    saucer: function (g) { g.beginPath(); g.ellipse(0, 0.05, 0.9, 0.25, 0, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(0, -0.05, 0.38, Math.PI, 0); g.stroke(); g.lineWidth = 0.06; P(g, [-0.3, 0.35, -0.55, 0.85]); P(g, [0.3, 0.35, 0.55, 0.85]); P(g, [0, 0.35, 0, 0.88]); },
    diamond: function (g) { P(g, [0, -0.85, 0.6, 0, 0, 0.85, -0.6, 0], true); P(g, [0, -0.45, 0.3, 0, 0, 0.45, -0.3, 0], true); },
    door: function (g) { P(g, [-0.45, 0.8, -0.45, -0.45, 0, -0.8, 0.45, -0.45, 0.45, 0.8], false); P(g, [-0.8, 0.8, 0.8, 0.8]); C(g, 0.22, 0.2, 0.06, true); },
    flag: function (g) { P(g, [-0.5, 0.85, -0.5, -0.8]); P(g, [-0.5, -0.8, 0.6, -0.6, -0.5, -0.25]); g.beginPath(); g.arc(0, 1.5, 1.05, -Math.PI * 0.82, -Math.PI * 0.18); g.stroke(); },
    neon: function (g) { P(g, [-0.7, 0.8, -0.7, -0.5, -0.35, -0.5, -0.35, 0.8]); P(g, [-0.1, 0.8, -0.1, -0.8, 0.3, -0.8, 0.3, 0.8]); P(g, [0.5, 0.8, 0.5, -0.2, 0.8, -0.2, 0.8, 0.8]); },
    ring: function (g) { C(g, 0, 0, 0.7); C(g, 0, 0, 0.42); for (var i = 0; i < 6; i++) { var a = i / 6 * Math.PI * 2; P(g, [Math.cos(a) * 0.42, Math.sin(a) * 0.42, Math.cos(a) * 0.7, Math.sin(a) * 0.7]); } C(g, 0, 0, 0.1, true); },
    helmet: function (g) { g.beginPath(); g.arc(0, 0, 0.75, Math.PI * 0.9, Math.PI * 2.1); g.lineTo(0.7, 0.7); g.lineTo(-0.7, 0.7); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(-0.45, 0.1); g.quadraticCurveTo(0, -0.45, 0.45, 0.1); g.quadraticCurveTo(0, 0.3, -0.45, 0.1); g.stroke(); },
    faces: function (g) { C(g, -0.35, -0.3, 0.25); C(g, 0.38, -0.2, 0.22); g.beginPath(); g.arc(-0.35, 0.55, 0.45, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); g.beginPath(); g.arc(0.38, 0.6, 0.4, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); },
    gear: function (g) { g.beginPath(); for (var i = 0; i <= 32; i++) { var a = i / 32 * Math.PI * 2, r = (Math.floor(i / 2) % 2) ? 0.62 : 0.8; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.stroke(); C(g, 0, 0, 0.25); },
    drone: function (g) { P(g, [-0.55, -0.55, 0.55, 0.55]); P(g, [0.55, -0.55, -0.55, 0.55]); C(g, 0, 0, 0.18, true); [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]].forEach(function (p) { C(g, p[0], p[1], 0.22); }); },
    ship: function (g) { P(g, [0, -0.85, 0.35, 0.3, 0.75, 0.65, 0.2, 0.5, 0, 0.75, -0.2, 0.5, -0.75, 0.65, -0.35, 0.3], true); P(g, [0, -0.4, 0, 0.2]); },
    check: function (g) { P(g, [-0.65, -0.65, 0.65, -0.65, 0.65, 0.65, -0.65, 0.65], true); P(g, [-0.35, 0.0, -0.08, 0.3, 0.4, -0.3]); },
    shield: function (g) { g.beginPath(); g.moveTo(0, -0.85); g.lineTo(0.7, -0.55); g.quadraticCurveTo(0.65, 0.45, 0, 0.88); g.quadraticCurveTo(-0.65, 0.45, -0.7, -0.55); g.closePath(); g.stroke(); P(g, [0, -0.5, 0, 0.5]); P(g, [-0.35, -0.1, 0.35, -0.1]); },
    cloud: function (g) { g.beginPath(); g.arc(-0.35, 0.05, 0.3, Math.PI * 0.5, Math.PI * 1.5); g.arc(0.0, -0.25, 0.38, Math.PI, Math.PI * 2); g.arc(0.42, 0.05, 0.3, Math.PI * 1.5, Math.PI * 0.5); g.closePath(); g.stroke(); P(g, [-0.05, 0.4, -0.25, 0.85, 0.05, 0.7, -0.1, 1.0]); },
    pick: function (g) { g.beginPath(); g.arc(0, 0.55, 1.0, -Math.PI * 0.78, -Math.PI * 0.22); g.stroke(); P(g, [0, -0.45, -0.1, 0.85]); P(g, [0.45, 0.4, 0.7, 0.65, 0.55, 0.85], true); },
    house: function (g) { g.beginPath(); g.arc(0, 0.5, 0.7, Math.PI, 0); g.stroke(); P(g, [-0.9, 0.5, 0.9, 0.5]); P(g, [-0.15, 0.5, -0.15, 0.15, 0.15, 0.15, 0.15, 0.5]); P(g, [0.35, -0.2, 0.35, -0.75]); C(g, 0.35, -0.8, 0.07, true); },
    column: function (g) { P(g, [-0.75, -0.6, 0.75, -0.6]); P(g, [-0.65, -0.75, 0.65, -0.75]); P(g, [-0.75, 0.75, 0.75, 0.75]); [-0.45, 0, 0.45].forEach(function (x, i) { P(g, [x, -0.6, x, i === 2 ? 0.1 : 0.75]); }); P(g, [0.35, 0.3, 0.6, 0.55]); },
    race: function (g) { for (var r = 0; r < 4; r++) for (var c = 0; c < 4; c++) if ((r + c) % 2 === 0) g.fillRect(-0.6 + c * 0.3, -0.7 + r * 0.25, 0.3, 0.25); P(g, [-0.6, -0.7, 0.6, -0.7, 0.6, 0.3, -0.6, 0.3], true); P(g, [-0.6, 0.3, -0.6, 0.9]); },
    star: function (g) { var p = []; for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.35 : 0.85; p.push(Math.cos(a) * r, Math.sin(a) * r); } P(g, p, true); }
  };

  // ================================================================== toast + klang
  var toastQ = [], toastEl = null, toastT = 0, toastCur = null, actx = null;
  function queueToast(o) { toastQ.push(o); if (toastQ.length > 6) toastQ.splice(0, toastQ.length - 6); }
  function showToast(o) {
    if (!toastEl) { toastEl = el('div', { class: 'codex-toast hide', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(toastEl); toastEl.addEventListener('click', function () { toastEl.classList.add('hide'); open(o.rank ? 'profile' : 'badges'); }); }
    toastEl.innerHTML = '';
    var img = o.badge ? el('img', { class: 'codex-timg', alt: '', src: emblemURL(o.badge, false, 112) }) : el('div', { class: 'codex-trank', text: '★' });
    toastEl.appendChild(img);
    toastEl.appendChild(el('div', { class: 'codex-ttxt' }, [el('small', { text: o.rank ? 'Befordran' : (o.quiet ? 'Kodex' : 'Ny utmärkelse') }), el('b', { text: o.title }), el('span', { text: o.sub || '' })]));
    toastEl.className = 'codex-toast' + (o.badge ? ' t-' + o.badge.tier : ' t-g') + (isOpen ? ' low' : '');
    void toastEl.offsetWidth; toastEl.classList.add('in');
    chime(o.badge ? o.badge.tier : 'g');
    toastT = Date.now() + 3800;
  }
  // väggklocka: toasten ska inte frysa när pausmenyn stoppar modulernas update()
  setInterval(function () {
    try {
      if (!ready) return;
      var now = Date.now();
      if (toastEl && toastEl.classList.contains('in')) {
        if (HR.state.paused || now > toastT) { if (HR.state.paused && toastCur && now < toastT - 1500) toastQ.unshift(toastCur); toastCur = null; toastEl.classList.remove('in'); toastT = now + 450; }
        return;
      }
      if (toastQ.length && !HR.state.paused && now > toastT) { toastCur = toastQ.shift(); showToast(toastCur); }
    } catch (e) { fail('toast', e); }
  }, 200);
  function chime(tier) {
    try {
      if (HR.audio && HR.audio.muted && HR.audio.muted()) return;
      if (!actx) { var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; actx = new AC(); }
      if (actx.state === 'suspended') actx.resume();
      var notes = tier === 'g' ? [659.25, 830.61, 987.77, 1318.5] : tier === 's' ? [587.33, 880, 1174.7] : [523.25, 783.99];
      var t0 = actx.currentTime + 0.03, out = actx.createGain(); out.gain.value = 0.11; out.connect(actx.destination);
      notes.forEach(function (f, i) {
        var t = t0 + i * 0.085;
        [[1, 'sine', 1], [2.01, 'sine', 0.28], [3.0, 'triangle', 0.08]].forEach(function (h) {
          var o = actx.createOscillator(), gn = actx.createGain();
          o.type = h[1]; o.frequency.value = f * h[0];
          gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(h[2], t + 0.012); gn.gain.exponentialRampToValueAtTime(0.0001, t + 1.1 - i * 0.1);
          o.connect(gn); gn.connect(out); o.start(t); o.stop(t + 1.2);
        });
      });
    } catch (e) { /* ljud är inte kritiskt */ }
  }

  // ================================================================== kodex (uppslagsverk)
  var CODEX_CAT = {
    star: 'Himlakroppar', planet: 'Himlakroppar', deep: 'Himlakroppar', source: 'Radiokällor och pulsarer', echo: 'Radiokällor och pulsarer',
    bh: 'Svarta hål', wh: 'Maskhål', line: 'Spektrallinjer och signaler', epoch: 'Kosmisk historia', civ: 'Civilisationer och SETI',
    hyper: 'Hyperrealmen', tech: 'Teknik och ritningar', surface: 'Ytor och landningar', world: 'Främmande världar',
    encounter: 'Möten och folklore', city: 'Platser', station: 'Platser', combat: 'Platser',
    weather: 'Väder', mine: 'Gruvdrift', mining: 'Gruvdrift', outpost: 'Utposter', ruins: 'Ruiner', spectro: 'Spektroskopi', race: 'Lopp'
  };
  var CAT_ORDER = ['Himlakroppar', 'Radiokällor och pulsarer', 'Spektrallinjer och signaler', 'Svarta hål', 'Maskhål', 'Kosmisk historia',
    'Civilisationer och SETI', 'Möten och folklore', 'Hyperrealmen', 'Ytor och landningar', 'Främmande världar', 'Platser', 'Teknik och ritningar',
    'Väder', 'Gruvdrift', 'Utposter', 'Ruiner', 'Spektroskopi', 'Lopp'];
  var FOLK_KINDS = { grey: 1, mantis: 1, nordic: 1, reptilian: 1, encounter: 1, folklore: 1 };
  function tagOf(id, e) {
    var r = e && e.real;
    if (r === 'folklore' || String(id).indexOf('encounter:') === 0 || (e && FOLK_KINDS[e.kind])) return ['folk', 'Folklore'];
    if (r === true) return ['real', 'Verkligt'];
    if (r === 'theory' || r === 'speculative' || r === 'teori') return ['theory', 'Teori'];
    return ['fiction', 'Fiktion'];
  }
  function catOf(id) {
    var pre = String(id).split(':')[0];
    if (pre === 'bh' && String(id).indexOf('bh:concept-') === 0) return 'Svarta hål';
    return CODEX_CAT[pre] || (pre ? pre.charAt(0).toUpperCase() + pre.slice(1) : 'Övrigt');
  }
  function entryText(id, e) {
    if (e && e.text) return e.text;
    try { var w = HR.world && HR.world.get(id); if (w && w.desc) return w.desc; } catch (x) {}
    return 'Ingen beskrivning sparad.';
  }

  // ================================================================== statistik
  function fmtDur(s) {
    s = Math.floor(s || 0); var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    if (h) return h + ' h ' + m + ' min'; if (m) return m + ' min ' + (s % 60) + ' s'; return (s % 60) + ' s';
  }
  function fmtLyN(v) { return v >= 100 ? num(v, 0) : v >= 1 ? num(v, 1) : num(v, 3); }
  function fmtAU(v) { if (v >= 1e9) return num(v / 1e9, 2) + ' miljarder'; if (v >= 1e6) return num(v / 1e6, 2) + ' miljoner'; return num(v, 0); }
  function fmtT(logT) { if (logT === null || !isFinite(logT)) return '–'; try { return U.fmtTime(logT); } catch (e) { return '10^' + logT.toFixed(1) + ' år'; } }
  function statsList() {
    var st = SV.st, L = ly();
    return [
      ['Flugen sträcka', fmtLyN(L) + ' ljusår', fmtAU(L * AU_PER_LY) + ' AE · spelskala'],
      ['Hoppad sträcka', fmtLyN(st.jump * LY_PER_UNIT) + ' ljusår', 'maskhål och snabbresor'],
      ['Tid i hyperrealmen', fmtDur(st.hyperT), ''],
      ['Speltid', fmtDur(st.playT), 'sedan Kodex började räkna'],
      ['Tidigaste tid', fmtT(st.minLogT), 'efter Big Bang'],
      ['Senaste tid', fmtT(st.maxLogT), 'efter Big Bang'],
      ['Närmast ett svart hål', st.minRs === null ? '–' : num(st.minRs, st.minRs < 10 ? 2 : 0) + ' rs', 'Schwarzschildradier'],
      ['Största tidsdilatation', st.maxDil > 1.001 ? '1 s = ' + (st.maxDil >= 1000 ? num(st.maxDil, 0) : num(st.maxDil, 2)) + ' s' : '–', 'din sekund mot omvärldens'],
      ['Platser besökta', num(setN('place')), ''],
      ['Varelser mötta', num(setN('being') + civCount()), 'samtal och kontakter'],
      ['Saker byggda', num(cnt('build')), ''],
      ['Upptäckter', num(discTotal()), num(HR.state.score || 0) + ' poäng']
    ];
  }

  // ================================================================== stil
  var CSS = [
    '.codex-sheet{position:fixed;inset:0;z-index:9;display:flex;flex-direction:column;background:rgba(3,5,11,.95);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);',
    ' padding:calc(8px + var(--sat)) calc(10px + var(--sar)) calc(8px + var(--sab)) calc(10px + var(--sal));color:var(--text);touch-action:pan-y;-webkit-user-select:text;user-select:text}',
    '.codex-head{display:flex;align-items:center;gap:10px;flex:none;min-height:48px}',
    '.codex-head h2{margin:0;font:700 18px/1 var(--f-display);letter-spacing:.14em;text-transform:uppercase;color:var(--signal);flex:none}',
    '.codex-tabs{display:flex;gap:6px;flex:1 1 auto;min-width:0;justify-content:center}',
    '.codex-tab{font:600 13px/1 var(--f-display);letter-spacing:.06em;color:var(--dim);background:rgba(255,255,255,.04);border:1px solid var(--line);border-radius:10px;min-height:44px;padding:0 14px;cursor:pointer;flex:0 1 auto;white-space:nowrap}',
    '.codex-tab.on{color:#1a1206;background:var(--signal);border-color:var(--signal)}',
    '.codex-head .xbtn{width:44px;height:44px;font-size:22px}',
    '.codex-body{flex:1 1 auto;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch;margin-top:8px;padding:0 2px 24px}',
    '.codex-wrap{max-width:1100px;margin:0 auto}',
    '.codex-sum{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:4px 2px 10px;font:500 13px/1.4 var(--f-mono);color:var(--dim)}',
    '.codex-sum b{color:var(--text);font-weight:600}',
    '.codex-chips{display:flex;gap:6px;flex-wrap:wrap;margin-left:auto}',
    '.codex-chip{font:600 12px/1 var(--f-display);letter-spacing:.05em;color:var(--dim);background:rgba(255,255,255,.04);border:1px solid var(--line);border-radius:9px;min-height:40px;padding:0 12px;cursor:pointer}',
    '.codex-chip.on{color:var(--signal);border-color:var(--signal)}',
    '.codex-h{font:700 11px/1 var(--f-display);letter-spacing:.16em;text-transform:uppercase;color:var(--dim);margin:18px 2px 8px;display:flex;gap:8px;align-items:center}',
    '.codex-h span{color:var(--signal);letter-spacing:.04em}',
    '.codex-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:8px}',
    '.codex-badge{display:flex;gap:10px;align-items:center;border:1px solid var(--line);border-radius:12px;padding:8px 10px;background:rgba(255,255,255,.03);min-height:84px}',
    '.codex-badge.got{border-color:rgba(255,179,71,.35);background:linear-gradient(100deg,rgba(255,179,71,.08),rgba(255,255,255,.02))}',
    '.codex-badge.new{box-shadow:inset 3px 0 0 var(--ok)}',
    '.codex-badge img{width:64px;height:64px;flex:none}',
    '.codex-badge.lock img{opacity:.7}',
    '.codex-bt{min-width:0;flex:1}',
    '.codex-bt b{display:block;font:600 14.5px/1.25 var(--f-body)}',
    '.codex-bt .codex-tier{font:600 10px/1 var(--f-mono);letter-spacing:.08em;text-transform:uppercase;margin-left:6px;vertical-align:2px}',
    '.codex-tier.b{color:#e0a26c}.codex-tier.s{color:#c9d3de}.codex-tier.g{color:#ffd76a}',
    '.codex-bt p{margin:3px 0 0;font-size:12.5px;line-height:1.35;color:var(--dim)}',
    '.codex-bar{height:5px;border-radius:3px;background:rgba(255,255,255,.08);margin-top:6px;overflow:hidden}',
    '.codex-bar i{display:block;height:100%;background:var(--signal);border-radius:3px}',
    '.codex-pg{font:500 11px/1.2 var(--f-mono);color:var(--dim);margin-top:3px}',
    '.codex-search{display:flex;gap:8px;align-items:center;margin:4px 2px 8px}',
    '.codex-search input{flex:1;min-width:0;min-height:44px;font:500 15px/1 var(--f-body);color:var(--text);background:rgba(255,255,255,.05);border:1px solid var(--line);border-radius:10px;padding:0 12px;outline:none}',
    '.codex-search input:focus{border-color:var(--signal)}',
    '.codex-legend{display:flex;gap:6px;flex-wrap:wrap;margin:0 2px 6px;align-items:center;font-size:12px;color:var(--dim)}',
    '.codex-tag{display:inline-block;font:600 10px/1 var(--f-mono);letter-spacing:.08em;text-transform:uppercase;padding:4px 6px;border-radius:5px;border:1px solid;flex:none}',
    '.codex-tag.real{color:var(--cold);border-color:rgba(127,214,255,.5)}.codex-tag.theory{color:var(--signal);border-color:rgba(255,179,71,.5)}',
    '.codex-tag.fiction{color:var(--hyper);border-color:rgba(197,139,255,.5)}.codex-tag.folk{color:#ff9ec4;border-color:rgba(255,158,196,.5)}',
    '.codex-e{border:1px solid var(--line);border-radius:10px;margin-bottom:6px;background:rgba(255,255,255,.03)}',
    '.codex-eh{display:flex;align-items:center;gap:8px;min-height:44px;padding:6px 12px;cursor:pointer}',
    '.codex-eh b{font:600 14.5px/1.3 var(--f-body);flex:1;min-width:0;overflow-wrap:anywhere}',
    '.codex-eh::after{content:"▸";color:var(--dim);flex:none;transition:transform .15s}',
    '.codex-e.open .codex-eh::after{transform:rotate(90deg)}',
    '.codex-et{padding:0 12px 10px;font-size:13.5px;line-height:1.5;color:var(--text)}',
    '.codex-et small{display:block;margin-top:6px;color:var(--dim);font:500 11px/1.3 var(--f-mono)}',
    '.codex-empty{color:var(--dim);font-size:14px;padding:16px 4px}',
    '.codex-prof{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:14px}',
    '.codex-rank{border:1px solid rgba(255,179,71,.4);border-radius:14px;padding:14px 16px;background:linear-gradient(120deg,rgba(255,179,71,.10),rgba(255,255,255,.02))}',
    '.codex-rank small{font:700 11px/1 var(--f-display);letter-spacing:.16em;text-transform:uppercase;color:var(--dim)}',
    '.codex-rank h3{margin:6px 0 2px;font:700 26px/1.1 var(--f-display);letter-spacing:.04em;color:var(--signal)}',
    '.codex-rank p{margin:2px 0 0;font-size:13px;color:var(--dim)}',
    '.codex-call{display:flex;gap:8px;align-items:center;margin-top:10px}',
    '.codex-call label{font-size:12.5px;color:var(--dim);flex:none}',
    '.codex-call input{flex:1;min-width:0;min-height:42px;font:600 15px/1 var(--f-display);letter-spacing:.06em;color:var(--text);background:rgba(0,0,0,.3);border:1px solid var(--line);border-radius:9px;padding:0 10px;outline:none}',
    '.codex-stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:12px}',
    '.codex-st{border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:rgba(255,255,255,.03);min-width:0}',
    '.codex-st small{display:block;font-size:11.5px;color:var(--dim)}',
    '.codex-st b{display:block;font:600 15px/1.3 var(--f-mono);overflow-wrap:anywhere}',
    '.codex-st i{display:block;font-style:normal;font-size:10.5px;color:var(--dim)}',
    '.codex-card{display:flex;flex-direction:column;gap:10px}',
    '.codex-card canvas{width:100%;height:auto;border-radius:12px;border:1px solid var(--line);display:block}',
    '.codex-card .btn{min-height:46px}',
    '@media (max-width:719px){.codex-prof{grid-template-columns:minmax(0,1fr)}.codex-head h2{font-size:15px;letter-spacing:.08em}.codex-tab{padding:0 10px}',
    ' .codex-grid{grid-template-columns:minmax(0,1fr)}.codex-chips{margin-left:0}}',
    '@media (max-width:400px){.codex-head h2{display:none}.codex-tab{padding:0 9px;font-size:12.5px}}',
    '.codex-toast{position:fixed;z-index:30;left:50%;top:calc(70px + var(--sat));transform:translate(-50%,-14px);opacity:0;display:flex;gap:12px;align-items:center;',
    ' width:min(400px,calc(100% - 24px));background:linear-gradient(110deg,rgba(30,22,10,.96),rgba(11,16,27,.96));border:1px solid rgba(255,179,71,.55);border-radius:14px;',
    ' padding:10px 14px 10px 10px;box-shadow:0 10px 30px rgba(0,0,0,.6),0 0 24px rgba(255,179,71,.18);transition:opacity .35s,transform .35s;cursor:pointer;pointer-events:auto}',
    '.codex-toast.in{opacity:1;transform:translate(-50%,0)}',
    '.codex-toast.low{top:auto;bottom:calc(16px + var(--sab))}',
    '.codex-toast.t-s{border-color:rgba(220,230,240,.6)}.codex-toast.t-g{border-color:rgba(255,215,106,.8);box-shadow:0 10px 30px rgba(0,0,0,.6),0 0 30px rgba(255,200,80,.35)}',
    '.codex-timg{width:56px;height:56px;flex:none}',
    '.codex-trank{width:56px;height:56px;flex:none;display:flex;align-items:center;justify-content:center;font-size:30px;color:var(--signal);border:2px solid var(--signal);border-radius:50%}',
    '.codex-ttxt{min-width:0}.codex-ttxt small{display:block;font:700 10px/1 var(--f-display);letter-spacing:.18em;text-transform:uppercase;color:var(--signal)}',
    '.codex-ttxt b{display:block;font:700 16px/1.25 var(--f-display);letter-spacing:.03em;margin-top:3px}.codex-ttxt span{display:block;font-size:12.5px;color:var(--dim);line-height:1.3}',
    '@media (prefers-reduced-motion:reduce){.codex-toast{transition:none}}'
  ].join('\n');

  // ================================================================== arket
  var sheet = null, ui = {}, isOpen = false, tab = 'badges', filter = 'all', query = '', openEntries = {};
  function buildSheet() {
    if (sheet) return;
    sheet = el('div', { class: 'codex-sheet hide', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Kodex' });
    var x = el('button', { class: 'xbtn', type: 'button', 'aria-label': 'Stäng', text: '×' });
    help(x, 'Stänger kodexen.'); x.addEventListener('click', close);
    var tabs = el('div', { class: 'codex-tabs' }); ui.tabs = {};
    [['badges', 'Utmärkelser', 'Dina märken i brons, silver och guld, med hur långt du kommit mot varje.'], ['codex', 'Kodex', 'Uppslagsverk över allt du har upptäckt, med sökning.'], ['profile', 'Profil', 'Din rang, statistik och ditt pilotkort.']].forEach(function (t) {
      var b = el('button', { class: 'codex-tab', type: 'button', text: t[1], 'data-t': t[0] });
      help(b, t[2]); b.addEventListener('click', function () { setTab(t[0]); });
      ui.tabs[t[0]] = b; tabs.appendChild(b);
    });
    var head = el('div', { class: 'codex-head' }, [el('h2', { text: 'Kodex' }), tabs, x]);
    ui.body = el('div', { class: 'codex-body' });
    sheet.appendChild(head); sheet.appendChild(ui.body);
    document.body.appendChild(sheet);
  }
  function setTab(t) {
    tab = t === 'codex' || t === 'profile' ? t : 'badges';
    for (var k in ui.tabs) ui.tabs[k].classList.toggle('on', k === tab);
    ui.body.scrollTop = 0;
    render();
  }
  function render() {
    if (!sheet) return;
    try {
      ui.body.innerHTML = '';
      var w = el('div', { class: 'codex-wrap' }); ui.body.appendChild(w);
      if (tab === 'badges') renderBadges(w); else if (tab === 'codex') renderCodex(w); else renderProfile(w);
    } catch (e) { fail('render', e); }
  }
  function open(t) {
    if (!HR.state.started) return;
    buildSheet();
    check(false);
    if (!isOpen) { isOpen = true; sheet.classList.remove('hide'); HR.state.modal = true; try { HR.ui.closePanels(); } catch (e) {} }
    setTab(t || tab);
    emit('codex:open', { tab: tab });
    say('Här är dina utmärkelser, kodexen över allt du hittat och din pilotprofil. Märkningen visar vad som är verklig vetenskap, teori, folklore eller påhitt.', { key: 'codex:intro' });
  }
  function close() {
    if (!isOpen) return;
    isOpen = false; sheet.classList.add('hide');
    // markera upplåsta som sedda
    for (var k in SV.got) if (!SV.seen[k]) { SV.seen[k] = 1; persist(); }
    var m = document.getElementById('modal');
    if (!m || m.classList.contains('hide')) HR.state.modal = false;
    try { if (document.activeElement && sheet.contains(document.activeElement)) document.activeElement.blur(); } catch (e) {}
    emit('codex:close', {});
  }
  function toggle(t) { if (isOpen && (!t || t === tab)) close(); else open(t); }

  function renderBadges(w) {
    var got = gotCount();
    var chips = el('div', { class: 'codex-chips' });
    [['all', 'Alla'], ['got', 'Upplåsta'], ['open', 'Kvar']].forEach(function (c) {
      var b = el('button', { class: 'codex-chip' + (filter === c[0] ? ' on' : ''), type: 'button', text: c[1] });
      help(b, 'Visar ' + c[1].toLowerCase() + ' utmärkelser.');
      b.addEventListener('click', function () { filter = c[0]; render(); });
      chips.appendChild(b);
    });
    var r = rank();
    w.appendChild(el('div', { class: 'codex-sum' }, [el('span', { html: '<b>' + got + '</b> av ' + BADGES.length + ' upplåsta' }), el('span', { html: '<b>' + badgePts() + '</b> märkespoäng' }), el('span', { html: 'Rang: <b>' + r.name + '</b>' }), chips]));
    CATS.forEach(function (c) {
      var list = BADGES.filter(function (b) { if (b.cat !== c[0]) return false; var g = !!SV.got[b.id]; return filter === 'all' || (filter === 'got' ? g : !g); });
      if (!list.length) return;
      var n = list.filter(function (b) { return SV.got[b.id]; }).length;
      w.appendChild(el('div', { class: 'codex-h', html: c[1] + ' <span>' + n + '/' + list.length + '</span>' }));
      var grid = el('div', { class: 'codex-grid' });
      list.forEach(function (b) { grid.appendChild(badgeCard(b)); });
      w.appendChild(grid);
    });
    if (filter !== 'all' && !w.querySelector('.codex-grid')) w.appendChild(el('div', { class: 'codex-empty', text: filter === 'got' ? 'Inga utmärkelser än. Upptäck något, så kommer de.' : 'Alla utmärkelser är upplåsta. Imponerande.' }));
  }
  function badgeCard(b) {
    var g = !!SV.got[b.id], secret = b.hidden && !g, goal = goalOf(b), p = Math.min(progOf(b), goal);
    var card = el('div', { class: 'codex-badge' + (g ? ' got' : ' lock') + (g && !SV.seen[b.id] ? ' new' : '') });
    card.appendChild(el('img', { src: emblemURL(b, !g, 128), alt: '' }));
    var t = el('div', { class: 'codex-bt' });
    var title = el('b', { text: secret ? 'Dold utmärkelse' : b.name }); title.appendChild(el('span', { class: 'codex-tier ' + b.tier, text: TIER[b.tier].name }));
    t.appendChild(title);
    t.appendChild(el('p', { text: secret ? 'Fortsätt utforska. Den här visar sig när du gör något ovanligt.' : b.desc }));
    if (g) {
      var dt = ''; try { dt = new Date(SV.got[b.id]).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) {}
      t.appendChild(el('div', { class: 'codex-pg', text: 'Upplåst ' + dt + (TIER[b.tier].cr ? ' · +' + TIER[b.tier].cr + ' kr' : '') }));
    } else if (!secret && goal > 1) {
      t.appendChild(el('div', { class: 'codex-bar' }, [el('i', { style: 'width:' + Math.round(p / goal * 100) + '%' })]));
      t.appendChild(el('div', { class: 'codex-pg', text: num(p) + '/' + num(goal) + (b.unit ? ' ' + b.unit : '') }));
    }
    card.appendChild(t);
    help(card, secret ? 'En dold utmärkelse.' : b.name + ': ' + b.desc);
    return card;
  }

  var searchT = null;
  function renderCodex(w) {
    var inp = el('input', { type: 'search', placeholder: 'Sök i kodexen …', 'aria-label': 'Sök i kodexen', value: query, enterkeyhint: 'search' });
    inp.value = query;
    help(inp, 'Skriv för att filtrera på namn och text.');
    var listHost = el('div');
    inp.addEventListener('input', function () { query = inp.value; clearTimeout(searchT); searchT = setTimeout(function () { fillCodex(listHost); }, 120); });
    inp.addEventListener('keydown', function (e) { if (e.code === 'Escape') { e.stopPropagation(); if (inp.value) { inp.value = ''; query = ''; fillCodex(listHost); } else inp.blur(); } });
    w.appendChild(el('div', { class: 'codex-search' }, [inp]));
    w.appendChild(el('div', { class: 'codex-legend' }, [
      el('span', { class: 'codex-tag real', text: 'Verkligt' }), el('span', { text: 'uppmätt vetenskap' }),
      el('span', { class: 'codex-tag theory', text: 'Teori' }), el('span', { text: 'förutsagt, inte observerat' }),
      el('span', { class: 'codex-tag folk', text: 'Folklore' }), el('span', { text: 'ufo-berättelser' }),
      el('span', { class: 'codex-tag fiction', text: 'Fiktion' }), el('span', { text: 'påhittat för spelet' })
    ]));
    w.appendChild(listHost);
    fillCodex(listHost);
  }
  function fillCodex(host) {
    host.innerHTML = '';
    var d = D(), q = (query || '').trim().toLowerCase(), groups = {}, total = 0, shown = 0;
    for (var id in d) {
      total++;
      var e = d[id] || {}, title = String(e.title || id), txt = entryText(id, e);
      if (q && (title + ' ' + txt).toLowerCase().indexOf(q) < 0) continue;
      var c = catOf(id); (groups[c] = groups[c] || []).push({ id: id, e: e, title: title, txt: txt });
      shown++;
    }
    if (!total) { host.appendChild(el('div', { class: 'codex-empty', text: 'Kodexen är tom. Ställ in mottagaren, flyg nära något och markera det, så fylls den på.' })); return; }
    host.appendChild(el('div', { class: 'codex-sum', html: q ? '<b>' + shown + '</b> av ' + total + ' poster matchar' : '<b>' + total + '</b> poster' }));
    var names = Object.keys(groups).sort(function (a, b) { var ia = CAT_ORDER.indexOf(a), ib = CAT_ORDER.indexOf(b); if (ia < 0) ia = 99; if (ib < 0) ib = 99; return ia - ib || a.localeCompare(b, 'sv'); });
    if (!names.length) host.appendChild(el('div', { class: 'codex-empty', text: 'Inget matchar "' + query + '".' }));
    names.forEach(function (n) {
      var arr = groups[n].sort(function (a, b) { return a.title.localeCompare(b.title, 'sv'); });
      host.appendChild(el('div', { class: 'codex-h', html: escapeHtml(n) + ' <span>' + arr.length + '</span>' }));
      arr.forEach(function (it) {
        var tg = tagOf(it.id, it.e);
        var row = el('div', { class: 'codex-e' + (openEntries[it.id] ? ' open' : '') });
        var hd = el('div', { class: 'codex-eh', role: 'button', tabindex: '0' }, [el('b', { text: it.title }), el('span', { class: 'codex-tag ' + tg[0], text: tg[1] })]);
        var body = null;
        function show() {
          var on = !openEntries[it.id]; openEntries[it.id] = on; row.classList.toggle('open', on);
          if (on && !body) {
            body = el('div', { class: 'codex-et' }, [document.createTextNode(it.txt)]);
            var meta = []; if (it.e.logT != null && isFinite(it.e.logT)) meta.push('Upptäckt vid ' + fmtT(it.e.logT) + ' efter Big Bang');
            if (it.e.at) { try { meta.push(new Date(it.e.at).toLocaleDateString('sv-SE')); } catch (x) {} }
            if (meta.length) body.appendChild(el('small', { text: meta.join(' · ') }));
            row.appendChild(body);
          }
          if (body) body.style.display = on ? '' : 'none';
        }
        hd.addEventListener('click', show);
        hd.addEventListener('keydown', function (e) { if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); show(); } });
        row.appendChild(hd);
        if (openEntries[it.id]) { openEntries[it.id] = false; show(); }
        host.appendChild(row);
      });
    });
  }
  function escapeHtml(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function renderProfile(w) {
    var r = rank();
    var left = el('div');
    var rk = el('div', { class: 'codex-rank' });
    rk.appendChild(el('small', { text: 'Rang ' + (r.i + 1) + ' av ' + RANKS.length }));
    rk.appendChild(el('h3', { text: r.name }));
    rk.appendChild(el('p', { text: r.pts + ' pilotpoäng (märken + 2 per upptäckt)' }));
    if (r.next !== null) {
      rk.appendChild(el('div', { class: 'codex-bar' }, [el('i', { style: 'width:' + Math.round((r.pts - r.at) / (r.next - r.at) * 100) + '%' })]));
      rk.appendChild(el('p', { text: (r.next - r.pts) + ' poäng kvar till ' + r.nextName }));
    } else rk.appendChild(el('p', { text: 'Högsta rangen. Rumtiden är din.' }));
    var inp = el('input', { type: 'text', maxlength: '18', value: SV.call || '', placeholder: 'Pilot', 'aria-label': 'Anropssignal' });
    inp.value = SV.call || '';
    help(inp, 'Ditt namn på pilotkortet.');
    inp.addEventListener('input', function () { SV.call = inp.value.slice(0, 18); persist(); drawCardSoon(); });
    rk.appendChild(el('div', { class: 'codex-call' }, [el('label', { text: 'Anropssignal' }), inp]));
    left.appendChild(rk);
    var stg = el('div', { class: 'codex-stats' });
    statsList().forEach(function (s) { stg.appendChild(el('div', { class: 'codex-st' }, [el('small', { text: s[0] }), el('b', { text: s[1] }), s[2] ? el('i', { text: s[2] }) : null].filter(Boolean))); });
    left.appendChild(stg);
    var right = el('div', { class: 'codex-card' });
    var cv = ui.card = el('canvas', { width: '1200', height: '675', 'aria-label': 'Pilotkort' });
    var dl = el('button', { class: 'btn pri', type: 'button', text: 'Ladda ner pilotkort (PNG)' });
    help(dl, 'Sparar pilotkortet som en bild som du kan dela.');
    dl.addEventListener('click', download);
    right.appendChild(cv); right.appendChild(dl);
    w.appendChild(el('div', { class: 'codex-prof' }, [left, right]));
    drawCard(cv);
  }
  var cardT = null;
  function drawCardSoon() { clearTimeout(cardT); cardT = setTimeout(function () { if (ui.card && isOpen) drawCard(ui.card); }, 150); }

  // ---------- pilotkort
  function topBadges(n) {
    var order = { g: 0, s: 1, b: 2 };
    return BADGES.filter(function (b) { return SV.got[b.id]; }).sort(function (a, b) { return order[a.tier] - order[b.tier] || SV.got[b.id] - SV.got[a.id]; }).slice(0, n);
  }
  function drawCard(cv) {
    var g = cv.getContext('2d'), W = cv.width, H = cv.height, r = rank();
    g.save();
    var bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#0d1220'); bg.addColorStop(0.6, '#070a13'); bg.addColorStop(1, '#140e07');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // stjärnor
    var rnd = U.rng(U.hash(SV.call || 'pilot') ^ 0x51ed);
    for (var i = 0; i < 260; i++) { var a = rnd() * 0.7 + 0.1; g.fillStyle = 'rgba(230,235,255,' + a.toFixed(2) + ')'; var s = rnd() < 0.08 ? 2.2 : 1.1; g.fillRect(rnd() * W, rnd() * H, s, s); }
    // svart hål-dekor
    var hx = W - 210, hy = 170;
    var gl = g.createRadialGradient(hx, hy, 40, hx, hy, 190); gl.addColorStop(0, 'rgba(255,180,80,0.0)'); gl.addColorStop(0.35, 'rgba(255,170,70,0.35)'); gl.addColorStop(1, 'rgba(255,150,50,0)');
    g.fillStyle = gl; g.beginPath(); g.arc(hx, hy, 190, 0, Math.PI * 2); g.fill();
    g.save(); g.translate(hx, hy); g.rotate(-0.25); g.scale(1, 0.28); g.strokeStyle = 'rgba(255,200,120,.85)'; g.lineWidth = 9; g.beginPath(); g.arc(0, 0, 150, 0, Math.PI * 2); g.stroke(); g.restore();
    g.fillStyle = '#020306'; g.beginPath(); g.arc(hx, hy, 58, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255,210,140,.9)'; g.lineWidth = 2.5; g.beginPath(); g.arc(hx, hy, 61, 0, Math.PI * 2); g.stroke();
    // ram
    g.strokeStyle = 'rgba(255,179,71,.85)'; g.lineWidth = 3; rr(g, 18, 18, W - 36, H - 36, 22); g.stroke();
    g.strokeStyle = 'rgba(255,179,71,.25)'; g.lineWidth = 1; rr(g, 30, 30, W - 60, H - 60, 16); g.stroke();
    // text
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#ffb347'; g.font = '700 22px "Chakra Petch", "Trebuchet MS", sans-serif';
    sp(g, 'HYPERREALM · PILOTKORT', 60, 82, 5);
    g.fillStyle = '#8f97a8'; g.font = '500 18px "IBM Plex Mono", monospace'; g.fillText('Fraktaren Lyssnaren', 60, 112);
    g.fillStyle = '#e9e6dc'; g.font = '700 64px "Chakra Petch", "Trebuchet MS", sans-serif';
    g.fillText(fit(g, (SV.call || 'Pilot').toUpperCase(), 720), 60, 192);
    g.fillStyle = '#ffc673'; g.font = '700 38px "Chakra Petch", "Trebuchet MS", sans-serif'; g.fillText(r.name, 60, 246);
    g.fillStyle = '#8f97a8'; g.font = '500 19px "IBM Plex Mono", monospace';
    g.fillText('Rang ' + (r.i + 1) + '/' + RANKS.length + ' · ' + r.pts + ' pilotpoäng · ' + gotCount() + '/' + BADGES.length + ' utmärkelser', 60, 282);
    // statistik
    var st = statsList(), pick = [0, 4, 6, 7, 8, 11], x0 = 60, y0 = 330;
    pick.forEach(function (k, j) {
      var cx = x0 + (j % 3) * 250, cy = y0 + Math.floor(j / 3) * 92;
      g.fillStyle = 'rgba(255,255,255,.04)'; rr(g, cx, cy, 236, 78, 10); g.fill();
      g.strokeStyle = 'rgba(160,190,230,.18)'; g.lineWidth = 1; g.stroke();
      g.fillStyle = '#8f97a8'; g.font = '500 15px "IBM Plex Sans", sans-serif'; g.fillText(st[k][0], cx + 12, cy + 26);
      g.fillStyle = '#e9e6dc'; g.font = '600 22px "IBM Plex Mono", monospace'; g.fillText(fit(g, st[k][1], 214), cx + 12, cy + 58);
    });
    // märken
    var tb = topBadges(6), bx = 60, by = 530;
    g.fillStyle = '#8f97a8'; g.font = '700 14px "Chakra Petch", sans-serif'; sp(g, 'FRÄMSTA UTMÄRKELSER', bx, by - 12, 3);
    if (!tb.length) { g.fillStyle = '#5c6372'; g.font = '500 18px "IBM Plex Sans", sans-serif'; g.fillText('Inga än – resan har just börjat.', bx, by + 50); }
    tb.forEach(function (b, j) {
      var ex = bx + j * 128;
      drawEmblem(g, b, false, 96, ex, by);
      g.fillStyle = '#cfd3dc'; g.font = '500 12.5px "IBM Plex Sans", sans-serif'; g.textAlign = 'center';
      g.fillText(fit(g, b.name, 122), ex + 48, by + 114); g.textAlign = 'left';
    });
    // höger: datum + märkning
    g.textAlign = 'right'; g.fillStyle = '#8f97a8'; g.font = '500 14px "IBM Plex Sans", sans-serif';
    ['Avstånd i spelskala.', 'Fysiken är verklig,', 'civilisationerna påhittade.'].forEach(function (l, j) { g.fillText(l, W - 60, H - 118 + j * 20); });
    var ds = ''; try { ds = new Date().toLocaleDateString('sv-SE'); } catch (e) {}
    g.fillStyle = '#5c6372'; g.font = '500 15px "IBM Plex Mono", monospace'; g.fillText(ds, W - 60, H - 46);
    g.textAlign = 'left';
    g.restore();
  }
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function sp(g, t, x, y, s) { for (var i = 0; i < t.length; i++) { g.fillText(t[i], x, y); x += g.measureText(t[i]).width + s; } }
  function fit(g, t, maxW) { t = String(t); if (g.measureText(t).width <= maxW) return t; while (t.length > 1 && g.measureText(t + '…').width > maxW) t = t.slice(0, -1); return t + '…'; }
  function download() {
    try {
      var cv = document.createElement('canvas'); cv.width = 1200; cv.height = 675; drawCard(cv);
      var name = 'hyperrealm-pilotkort-' + ((SV.call || 'pilot').toLowerCase().replace(/[^a-z0-9åäö]+/g, '-').replace(/^-|-$/g, '') || 'pilot') + '.png';
      var done = function (url, revoke) {
        var a = document.createElement('a'); a.href = url; a.download = name; a.rel = 'noopener';
        document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); if (revoke) URL.revokeObjectURL(url); }, 1500);
      };
      if (cv.toBlob) cv.toBlob(function (bl) { if (bl) done(URL.createObjectURL(bl), true); else done(cv.toDataURL('image/png'), false); }, 'image/png');
      else done(cv.toDataURL('image/png'), false);
      emit('codex:card', {});
    } catch (e) { fail('download', e); try { HR.ui.toast('Kunde inte spara bilden.', 'warn'); } catch (x) {} }
  }

  // ================================================================== händelser
  function on(ev, fn) { HR.bus.on(ev, function (p) { try { fn(p || {}); } catch (e) { fail(ev, e); } }); }
  function wire() {
    on('discover', function () { want(); });
    on('contact', function (p) { var sp = p.species; if (sp && sp.id) addSet('civ', sp.id); else if (p.entity && p.entity.id) addSet('civ', String(p.entity.id).replace(/^civ:/, '')); inc('contact'); });
    on('decode:done', function (p) { if (p.ok !== false) inc('decode'); });
    on('gift', function (p) { if (!p.restored) inc('gift'); });
    on('place:enter', function (p) { var pl = p.place; var id = pl && (pl.id || pl); if (id) addSet('place', id); });
    on('travel:visit', function (p) { if (p.place) addSet('place', p.place); });
    on('landing:land', function (p) { var s = p.site || {}; addSet('land', s.placeId || s.id || (p.body && p.body.id) || ''); });
    on('build:made', function () { inc('build'); });
    on('unit:added', function () { unitsSnapshot(); });
    on('unit:removed', function () { unitsSnapshot(); });
    on('quest:done', function () { inc('quest'); });
    on('job:done', function () { inc('job'); });
    on('combat:end', function (p) { if (p.won || p.win || p.outcome === 'win' || p.outcome === 'won') inc('win'); });
    on('combat:lost', function () { inc('lost'); });
    on('wormhole:enter', function () { inc('wh'); });
    on('wormhole:bounce', function () { inc('whBounce'); });
    on('blackhole:near', function (p) {
      var st = SV.st;
      if (p.rs > 0 && p.r >= 0) { var x = p.r / p.rs; if (isFinite(x) && (st.minRs === null || x < st.minRs - 0.005)) { st.minRs = x; persist(); if (x <= 10) want(); } }
      if (p.dilation > 0) { var f = 1 / p.dilation; if (isFinite(f) && f > st.maxDil * 1.01) { st.maxDil = Math.min(f, 1e6); persist(); if (f >= 2) want(); } }
    });
    on('blackhole:evaporate', function () { inc('evap'); });
    on('death', function () { inc('death'); });
    on('timejump:done', function (p) { inc('tj'); noteLogT(p.to); });
    on('time', function (p) { if (p.jump) noteLogT(p.logT); });
    on('hyper:found', function () { inc('hyper'); });
    on('tour', function (p) { if (p.done || p.step === 'done') inc('tour'); });
    on('crew:tour', function (p) { if (p.state === 'done' && !cnt('tour')) inc('tour'); });
    on('dialog:open', function (p) { var n = p.npc; var id = n && (n.id || n.name || n.key) || (p.tree && (p.tree.npc || p.tree.who)); if (id) addSet('being', id); });
    on('encounters:start', function (p) { if (p.kind) addSet('enc', p.kind); });
    on('travel:jump', function () { inc('jumps'); });
    on('photo', function (p) { if (p.on) inc('photo'); });
    on('story:end', function () { inc('storyEnd'); });
    on('rep:perk', function () { inc('perk'); });
    // runda 4
    on('mine:yield', function (p) { var n = +p.n; inc('mine', n > 0 && isFinite(n) ? Math.min(n, 1000) : 1); });
    on('outpost:built', function () { inc('outpost'); });
    on('ruins:done', function () { inc('ruins'); });
    on('spectro:solved', function (p) { inc('spectro'); if (p.planet) addSet('spectro', p.planet.id || p.planet); });
    on('race:finish', function (p) {
      inc('race');
      var t = +p.time, b = +p.best;
      if (p.record || p.newBest || (isFinite(t) && isFinite(b) && t > 0 && t <= b && (p.prevBest == null || t < +p.prevBest || !isFinite(+p.prevBest)))) {
        // första loppet på en bana är alltid "bäst"; räkna rekord först när banan körts förut
        var tr = String(p.track && (p.track.id || p.track) || 'bana'); SV.sets.raceRuns = SV.sets.raceRuns || {};
        if (SV.sets.raceRuns[tr] || p.record || p.newBest) inc('raceRec');
      }
      var tr2 = String(p.track && (p.track.id || p.track) || 'bana'); addSet('raceRuns', tr2);
    });
  }
  function weatherEvt(name, p) {
    var k = name.slice(8); if (/tick|update|frame|level|intensity/.test(k)) return;
    var kind = p && (p.kind || p.type || p.id || p.name); kind = kind && typeof kind === 'object' ? (kind.id || kind.name) : kind;
    var place = p && p.place ? (p.place.id || p.place) : '';
    addSet('wx', kind ? String(kind) + (place ? '@' + place : '') : k + (place ? '@' + place : ''));
  }
  // jokertecken för weather:* — vi vet inte exakt vilka namn väder-modulen sänder
  (function wrapEmit() {
    var orig = HR.bus.emit;
    if (typeof orig !== 'function' || orig.__codex) return;
    var w = function (e, p) {
      var r = orig.apply(this, arguments);
      if (typeof e === 'string' && e.charCodeAt(0) === 119 && e.indexOf('weather:') === 0) { try { weatherEvt(e, p); } catch (x) { fail('weather', x); } }
      return r;
    };
    w.__codex = true; HR.bus.emit = w;
  })();
  function unitsSnapshot() {
    var d = unitCount(['drone', 'robot', 'swarm']), f = unitCount(['ship', 'fleet', 'alien']);
    if (d > cnt('droneMax')) { SV.cnt.droneMax = d; persist(); want(); }
    if (f > cnt('fleetMax')) { SV.cnt.fleetMax = f; persist(); want(); }
  }
  function noteLogT(l) {
    if (typeof l !== 'number' || !isFinite(l)) return;
    var st = SV.st;
    if (st.minLogT === null || l < st.minLogT) { st.minLogT = l; persist(); want(); }
    if (st.maxLogT === null || l > st.maxLogT) { st.maxLogT = l; persist(); want(); }
  }
  function retro() {
    // platser och besök som andra moduler redan sparat
    try { if (HR.travel && HR.travel.visits) { var v = HR.travel.visits(); for (var k in v) addSet('place', k); } } catch (e) {}
    try { var d = D(); for (var id in d) { var m = /^surface:([^:]+)$/.exec(id); if (m) addSet('land', 'surface:' + m[1]); if (/^world:[^:]+$/.test(id)) addSet('place', id); if (id === 'city:port-asfalt') addSet('place', 'port-asfalt'); if (id === 'station:knutpunkten') addSet('place', 'knutpunkten'); } } catch (e) {}
    try { var t = HR.state.logT; if (isFinite(t)) noteLogT(t); } catch (e) {}
    unitsSnapshot();
  }

  // ================================================================== tangent + meny
  function onKey(e) {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.code === 'KeyK' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (isOpen) { close(); return; }
      if (HR.state.modal || !HR.state.started || HR.state.paused) return;
      if (HR.dialog && HR.dialog.isOpen && HR.dialog.isOpen()) return;
      open();
    } else if (e.code === 'Escape' && isOpen) { e.preventDefault(); e.stopImmediatePropagation(); close(); }
  }
  var menuDone = false;
  function tryMenu() {
    if (menuDone || !HR.menu || typeof HR.menu.add !== 'function') return;
    try {
      HR.menu.add({ id: 'codex-badges', label: 'Utmärkelser', icon: '✪', help: 'Dina utmärkelser, din rang och ditt pilotkort.', onClick: function () { try { if (HR.menu.isOpen && HR.menu.isOpen()) HR.menu.close(); } catch (e) {} open('badges'); } });
      HR.menu.add({ id: 'codex', label: 'Kodex', icon: '❖', help: 'Uppslagsverk över allt du har upptäckt, märkt verkligt, teori, folklore eller fiktion.', onClick: function () { try { if (HR.menu.isOpen && HR.menu.isOpen()) HR.menu.close(); } catch (e) {} open('codex'); } });
      menuDone = true;
    } catch (err) { fail('menu', err); menuDone = true; }
  }

  // ================================================================== API + register
  HR.codex = {
    open: open, close: close, toggle: toggle, isOpen: function () { return isOpen; },
    badges: function () { return BADGES.map(function (b) { var g = goalOf(b); return { id: b.id, name: b.name, tier: b.tier, cat: b.cat, hidden: b.hidden, got: !!SV.got[b.id], progress: Math.min(progOf(b), g), goal: g }; }); },
    stats: function () { return JSON.parse(JSON.stringify(SV.st)); },
    rank: rank,
    unlock: function (id) { var b = BY[id]; if (!b || SV.got[id]) return false; SV.got[id] = Date.now(); persist(); queueToast({ title: b.name, sub: TIER[b.tier].name + ' · ' + b.desc, badge: b }); emit('codex:badge', { id: id, tier: b.tier, name: b.name }); if (isOpen) render(); return true; }
  };

  var prev = null, logTT = 0, started = false, startT = 0;
  HR.register({
    id: 'codex',
    init: function () {
      HR.bus.on('ronnyeva:end', function () { want(); });
      var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
      prev = new HR.THREE.Vector3();
      wire();
      window.addEventListener('keydown', onKey, true);
      HR.bus.on('ready', tryMenu); HR.bus.on('start', tryMenu);
      HR.bus.on('start', function () { started = true; startT = 0.4; try { prev.copy(HR.player.position); } catch (e) {} });
      window.addEventListener('pagehide', flush);
      document.addEventListener('visibilitychange', function () { if (document.hidden) flush(); });
      tryMenu();
    },
    update: function (dt) {
      if (!HR.state.started) return;
      var S = HR.state, st = SV.st;
      if (!started) { started = true; startT = 0.4; prev.copy(HR.player.position); }
      if (startT > 0) { startT -= dt; if (startT <= 0) { retro(); lastRank = rank().i; check(true); wantCheck = false; ready = true; } }
      // sträcka
      var p = HR.player.position, d = p.distanceTo(prev);
      if (d > 0) {
        var lim = Math.max(80, (HR.player.speed || 0) * dt * 3 + 40);
        if (S.mode === 'flight' && d <= lim) st.dist += d; else if (d > lim) st.jump += d;
        prev.copy(p);
      }
      st.playT += dt;
      if (S.hyperOn) st.hyperT += dt;
      logTT -= dt; if (logTT <= 0) { logTT = 0.5; noteLogT(S.logT); if (S.hyperOn || d > 0) want(); }
      // kontroll (strypt)
      checkT -= dt;
      if (ready && wantCheck && checkT <= 0) { checkT = 0.4; wantCheck = false; check(false); }
      // spara
      saveT -= dt; if (saveT <= 0) { saveT = 3; dirty = true; flush(); }
    }
  });
})();
