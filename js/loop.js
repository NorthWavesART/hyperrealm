/* Hyperrealm — loop.js  (modul-id 'loop')
   KARRIÄR: spelets kärnloop i kampanjläget.
     utforska → gör en aktivitet → få XP, krediter och råvaror → uppgradera skeppet → lås upp nästa sektor →
     svårare och bättre expeditioner.
   Bara aktiv när HR.gameMode !== 'fritt' (saknas HR.gameMode räknas det som kampanj). I fritt spel finns
   HR.loop men active() är false och inget visas.

   PILOTNIVÅ  XP från befintliga händelser (discover, contact, decode:done, mine:yield, race:finish, spectro:solved,
              ruins:puzzle/done, outpost:found/built, weather:change/solarstorm, job:done, combat:end, story:mission,
              codex:badge, wormhole:enter, blackhole:near, hyper:found, travel:visit, timejump:done, ronnyeva:end).
              Gamla sparfiler räknas retroaktivt en gång (upptäckter, medaljer, spektrum, Valvet, utposter, kontrakt,
              uppdrag och utmärkelser) utan att något i berättelsen ändras.
   SEKTORER   Solsystemet → Närområdet → Vintergatan → Hyperrealmen → Tidens ände (nivå 1/3/6/10/15, eller retroaktivt
              om du redan har varit där). Mjuk spärr: inget blockeras. Låsta sektorer visas med låsmarkörer och ADA
              säger en rad när du flyger in. Upplåst sektor = expeditioner därifrån, sektorbonus på XP och högre
              uppgraderingsnivåer.
   UPPGRADERINGAR (3 nivåer var, krediter + råvaror, nivå k kräver sektor k):
              skanner   +10 % XP på upptäckter per nivå och knappen "Skanna sektorn" (sätter resmål på närmaste
                        oupptäckta objekt via HR.travel.setTarget, räckvidd 1500/2600/4000)
              motor     HR.player.speedMul × (1 + 0,07 per nivå)  (samma faktormönster som inventory.js)
              sköld     +20 sköld per nivå till combat.js via HR.build.shipStats() (dekoreras) + 'build:ship'
              gruvlaser +15 % råvaror per nivå på varje 'mine:yield' (HR.inv.add)
              fiskelina dämpar linans spänning i rymdfisket (HR.ronnyeva, fasen 'reel')
              mottagare 'gift' {kind:'tuner-range', source:'loop'} på nivå 1, +15 % XP/kr på signaler per nivå och
                        5 kr per ny låst källa
   EXPEDITIONER 3 roterande uppdrag byggda av befintliga aktiviteter. Klar → "Hämta belöning" → ny expedition.
              "Byt" byter ut en (gratis med byteskupong, 1 ny per 8 min speltid, högst 2; annars 30 kr).
   NÅS VIA    HUD-kortet i #side (tryck = öppna), tangent U (dator), HR.menu "Karriär", VR: HR.xrui.menu (om den finns).
              Arket är ett HR.ui.modal, så VR-spegeln (xrui.js) kan läsa det.
   API        HR.loop = { active(), level(), xp() -> {total, into, need, level}, tier() (högsta upplåsta, 0..4),
                          sector() (där du är, 0..4), tiers(), board(), claim(i), reroll(i), upgrades(), buy(id),
                          scan(), addXP(n, why), open(), close(), isOpen(), state() }
   HÄNDELSER  'loop:xp' {n, total, level}  'loop:level' {level}  'loop:unlock' {tier}  'loop:expedition' {id, done}
              'loop:upgrade' {id, level}
   SPARAT     HR.save 'loop' = { v, xp, lvl, tier, retro, board, seq, tokens, tokT, up, stats, seen, told } */
(function () {
  'use strict';
  var HR = window.HR; if (!HR) return;
  var U = HR.util;
  function fail(w, e) { try { if (HR.fail) HR.fail('loop.' + w, e); } catch (e2) { } }
  function emit(n, p) { try { HR.bus.emit(n, p || {}); } catch (e) { fail('emit', e); } }
  function on(n, f) { HR.bus.on(n, function (p) { if (!ACTIVE) return; try { f(p || {}); } catch (e) { fail('on.' + n, e); } }); }
  function toast(t, tone) { try { HR.ui.toast(t, tone || 'ok'); } catch (e) { } }
  function busy() { try { return !!(HR.story && HR.story.busy && HR.story.busy()); } catch (e) { return false; } }
  function say(t, o) { if (busy()) return; try { HR.say(t, o || { tone: 'info' }); } catch (e) { } }
  function inv(fn, a, b, c) { try { if (HR.inv && typeof HR.inv[fn] === 'function') return HR.inv[fn](a, b, c); } catch (e) { fail('inv.' + fn, e); } return null; }
  function credits() { return +inv('count', 'credits') || 0; }
  function resName(id) { var n = inv('name', id); return n || id; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function fmt(n) { n = Math.round(n); return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  function rnd(a) { return a[Math.floor(Math.random() * a.length)]; }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  var ACTIVE = false;

  // ------------------------------------------------------------------ data
  var TIERS = [
    { id: 'sol', name: 'Solsystemet', lvl: 1, desc: 'Planeterna, månarna, Asteroidbältet och Kuiperbältet.' },
    { id: 'nara', name: 'Närområdet', lvl: 3, desc: 'De närmaste stjärnorna och deras exoplaneter, Valvet och Skärvfältet.' },
    { id: 'galax', name: 'Vintergatan', lvl: 6, desc: 'Nebulosor, pulsarer långt bort, svarta hål och andra galaxer.' },
    { id: 'hyper', name: 'Hyperrealmen', lvl: 10, desc: 'Det påhittade lagret bakom rymden. Slå på HYPER för att komma dit.' },
    { id: 'slut', name: 'Tidens ände', lvl: 15, desc: 'Djup tidsresa: universums första miljon år eller långt efter nutid.' }
  ];
  var TIER_MUL = [1, 1.5, 2.2, 3, 4];
  var MAXLVL = 30;
  var TITLES = ['Kadett', 'Pilot', 'Navigatör', 'Löjtnant', 'Kapten', 'Kommendör', 'Stjärnseglare', 'Hyperpilot', 'Tidsväktare', 'Legend'];
  function title(l) { return TITLES[Math.min(TITLES.length - 1, Math.floor((l - 1) / 3))]; }
  function need(l) { return Math.round(80 * Math.pow(l, 1.35)); }      // XP från nivå l till l+1

  var UPG = [
    { id: 'skanner', name: 'Skanner', icon: '◎', fx: function (k) { return k ? '+' + (k * 10) + ' % XP på upptäckter · Skanna sektorn (' + fmt(scanRange(k)) + ' enh)' : 'Ingen sektorskanning'; },
      help: 'Skannern ger mer XP för upptäckter och låter dig skanna sektorn efter närmaste oupptäckta objekt.',
      cost: [{ credits: 120, 'silicon': 15 }, { credits: 320, 'copper': 12, 'data-core': 1 }, { credits: 760, 'rare-earths': 8, 'signal-crystal': 2 }] },
    { id: 'motor', name: 'Motor', icon: '➤', fx: function (k) { return k ? '+' + (k * 7) + ' % marschfart och boost' : 'Grundmotor'; },
      help: 'Motorn gör skeppet snabbare i flygläget, även i ringloppen.',
      cost: [{ credits: 150, 'iron-nickel': 20 }, { credits: 380, 'titanium': 12, 'deuterium': 4 }, { credits: 820, 'helium-3': 6, 'antimatter': 1 }] },
    { id: 'skold', name: 'Sköld', icon: '⬡', fx: function (k) { return k ? '+' + (k * 20) + ' sköld (max)' : 'Grundsköld'; },
      help: 'Sköldförstärkaren höjer skeppets maximala sköld i strid och mot faror.',
      cost: [{ credits: 140, 'iron-nickel': 15, 'silicon': 8 }, { credits: 360, 'titanium': 14 }, { credits: 800, 'exotic-matter': 1, 'rare-earths': 6 }] },
    { id: 'gruvlaser', name: 'Malmutbyte', icon: '✦', fx: function (k) { return k ? '+' + (k * 15) + ' % råvaror från brytning' : 'Grundutbyte'; },
      help: 'Malmsållet ger mer råvaror för varje sten du bryter. Själva gruvlasern uppgraderar du vid verktygsbänken.',
      cost: [{ credits: 110, 'iron-nickel': 10 }, { credits: 300, 'copper': 10, 'water-ice': 15 }, { credits: 700, 'rare-earths': 8, 'deuterium': 4 }] },
    { id: 'fiskelina', name: 'Fiskelina', icon: '∿', fx: function (k) { return k ? 'Dämpar spänningstoppar i rymdfisket (' + ['', 'lätt', 'tydligt', 'starkt'][k] + ')' : 'Vanlig magnetlina'; },
      help: 'Den dämpade magnetlinan gör det lättare att hålla spänningen i det gröna när du räddar någon med rymdfiske.',
      cost: [{ credits: 90, 'carbon': 10 }, { credits: 240, 'titanium': 8 }, { credits: 560, 'signal-crystal': 1, 'carbon': 20 }] },
    { id: 'mottagare', name: 'Mottagare', icon: '≋', fx: function (k) { return k ? 'Längre finjustering · +' + (k * 15) + ' % XP på signaler · 5 kr per ny låst källa' : 'Grundmottagare'; },
      help: 'Den uppgraderade mottagaren fångar toppar på längre håll och ger mer för signaler och kontakter.',
      cost: [{ credits: 130, 'copper': 6 }, { credits: 340, 'copper': 12, 'data-core': 1 }, { credits: 780, 'signal-crystal': 3 }] }
  ];
  var UPG_BY = {}; UPG.forEach(function (u) { UPG_BY[u.id] = u; });
  function scanRange(k) { return [0, 1500, 2600, 4000][k] || 0; }
  var REWARD_RES = [['iron-nickel', 'silicon', 'water-ice', 'carbon'], ['copper', 'titanium', 'carbon', 'data-core'], ['rare-earths', 'deuterium', 'helium-3', 'data-core'], ['signal-crystal', 'exotic-matter', 'data-core'], ['antimatter', 'exotic-matter', 'signal-crystal']];
  var KG = { 'iron-nickel': 1, silicon: 1, 'water-ice': 1, carbon: 1, copper: 1, titanium: 1, 'rare-earths': 1, deuterium: 1, 'helium-3': 1 };
  var CALM = { klart: 1, stilla: 1, lugnt: 1 };
  var REROLL_COST = 30, TOKEN_SEC = 480, TOKEN_MAX = 2;

  // ------------------------------------------------------------------ sparat
  var SV;
  function fresh() { return { v: 1, xp: 0, lvl: 1, tier: 0, retro: 0, board: [], seq: 0, tokens: 1, tokT: 0, up: {}, stats: { exp: 0, bonusKg: 0, scans: 0 }, seen: {}, told: {} }; }
  function load() {
    var s = null; try { s = HR.save.get('loop', null); } catch (e) { }
    if (!s || typeof s !== 'object' || s.v !== 1) s = fresh();
    var f = fresh(); for (var k in f) if (s[k] == null) s[k] = f[k];
    if (!Array.isArray(s.board)) s.board = [];
    s.lvl = clamp(s.lvl | 0, 1, MAXLVL); s.tier = clamp(s.tier | 0, 0, 4);
    return s;
  }
  var dirty = false, saveT = 0, noSave = false;
  function persist() { if (noSave || !SV) return; dirty = false; try { HR.save.set('loop', SV); } catch (e) { } }
  function mark() { dirty = true; uiDirty = true; }

  // ------------------------------------------------------------------ sektorer
  var NOW = 10.1395;
  function deepTime(l) { return l >= 11.2 || l <= 6; }
  function tierOfPos(p) { var d = p.length(); return d < 800 ? 0 : d < 2500 ? 1 : 2; }
  function tierOfEnt(e) {
    if (!e) return -1;
    if (e.hyperOnly || /^hyper:/.test(e.id)) return 3;
    if (/^epoch:/.test(e.id)) return 4;
    return e.position ? tierOfPos(e.position) : -1;
  }
  function tierOfId(id) {
    var e = null; try { e = HR.world.get(id); } catch (er) { }
    var t = tierOfEnt(e); if (t >= 0) return t;
    if (/^epoch:/.test(id)) return 4;
    if (/^hyper:/.test(id)) return 3;
    return sectorNow();
  }
  function sectorNow() {
    var S = HR.state;
    if (S.hyperOn) return 3;
    if (deepTime(+S.logT)) return 4;
    try { return tierOfPos(HR.player.position); } catch (e) { return 0; }
  }
  function lvlTier(l) { var t = 0; for (var i = 0; i < TIERS.length; i++) if (l >= TIERS[i].lvl) t = i; return t; }
  function checkUnlock(quiet) {
    var t = Math.max(SV.tier, lvlTier(SV.lvl));
    while (SV.tier < t) {
      SV.tier++; mark(); emit('loop:unlock', { tier: SV.tier, id: TIERS[SV.tier].id, name: TIERS[SV.tier].name });
      if (!quiet) {
        toast('Ny sektor upplåst: ' + TIERS[SV.tier].name, 'ok');
        say('Ny sektor upplåst: ' + TIERS[SV.tier].name + '. Där finns svårare expeditioner med bättre belöningar, och nya uppgraderingsnivåer.', { tone: 'ok', key: 'loop-unlock-' + SV.tier });
      }
    }
  }

  // ------------------------------------------------------------------ XP och nivå
  var gainShow = 0, gainT = 0;
  function addXP(n, why, quiet) {
    if (!ACTIVE || !(n > 0)) return 0;
    n = Math.max(1, Math.round(n));
    SV.xp += n; mark();
    var lv0 = SV.lvl;
    while (SV.lvl < MAXLVL && SV.xp >= totalFor(SV.lvl + 1)) SV.lvl++;
    emit('loop:xp', { n: n, total: SV.xp, level: SV.lvl, why: why || '' });
    if (!quiet) { gainShow += n; gainT = 2.2; }
    if (SV.lvl > lv0) {
      for (var l = lv0 + 1; l <= SV.lvl; l++) {
        emit('loop:level', { level: l });
        if (!quiet) { var cr = 40 * l; inv('add', 'credits', cr, { silent: true }); toast('Pilotnivå ' + l + ' – ' + title(l) + ' · +' + cr + ' kr', 'ok'); }
      }
      if (!quiet) say('Pilotnivå ' + SV.lvl + '. Du har fått krediter – titta i Karriär (U) om du har råd med en uppgradering.', { tone: 'ok', key: 'loop-lvl-' + SV.lvl });
      checkUnlock(quiet);
      if (flash) { flash = 1.2; }
    }
    return n;
  }
  function totalFor(l) { var s = 0; for (var i = 1; i < l; i++) s += need(i); return s; }
  function xpInfo() { var base = totalFor(SV.lvl), nd = SV.lvl >= MAXLVL ? 1 : need(SV.lvl); return { total: SV.xp, into: SV.xp - base, need: nd, level: SV.lvl, max: SV.lvl >= MAXLVL }; }
  function secMul(t) { return t <= SV.tier ? TIER_MUL[clamp(t, 0, 4)] : 1; }   // sektorbonus bara i upplåsta sektorer
  function lv(id) { return SV.up[id] | 0; }
  function once(key) { if (SV.seen[key]) return false; SV.seen[key] = 1; mark(); return true; }

  // ------------------------------------------------------------------ retroaktivt (en gång)
  function retro() {
    if (SV.retro) return;
    SV.retro = 1; mark();
    var x = 0, tierSeen = [0, 0, 0, 0, 0], d = HR.state.discoveries || {}, k;
    for (k in d) { x += 12; var t = tierOfId(k); if (t >= 0) tierSeen[t]++; }
    function g(key) { try { return HR.save.get(key, null); } catch (e) { return null; } }
    var r = g('race'); if (r && r.medal) for (k in r.medal) x += 25 * (r.medal[k] | 0);
    var sp = g('spectro'); if (sp && sp.solved) x += 60 * Object.keys(sp.solved).length;
    var ru = g('ruins'); if (ru && ru.solved) x += 50 * Object.keys(ru.solved).length;
    var op = g('outpost'); if (op && op.posts) for (k in op.posts) { x += 40; x += 15 * ((op.posts[k].mods || []).length); }
    var jb = g('jobs'); if (jb) x += 35 * (+jb.completed || (Array.isArray(jb.done) ? jb.done.length : 0) || 0);
    var cx = g('codex'); if (cx && cx.got) x += 15 * Object.keys(cx.got).length;
    try { if (HR.story) { (HR.story.missions || []).concat(HR.story.chapter2 || []).forEach(function (m) { if (HR.story.isDone(m.id)) x += 30; }); } } catch (e) { }
    x = Math.round(x * 0.8);
    var lv0 = SV.lvl;
    if (x > 0) addXP(x, 'retro', true);
    // redan besökta sektorer räknas som upplåsta (och allt före dem)
    var t2 = SV.tier;
    if (tierSeen[1] >= 3) t2 = Math.max(t2, 1);
    if (tierSeen[2] >= 3) t2 = Math.max(t2, 2);
    if (tierSeen[3] >= 1) t2 = Math.max(t2, 3);
    if (tierSeen[4] >= 3) t2 = Math.max(t2, 4);
    while (SV.tier < t2) { SV.tier++; emit('loop:unlock', { tier: SV.tier, id: TIERS[SV.tier].id, name: TIERS[SV.tier].name, retro: true }); }
    if (x >= 100) toast('Karriär: tidigare färder räknade, +' + fmt(x) + ' XP · pilotnivå ' + SV.lvl, 'ok');
    if (SV.lvl > lv0 || SV.tier > 0) mark();
  }

  // ------------------------------------------------------------------ expeditioner
  function have(o) { return !!o; }
  function ents(kind) { try { return HR.world.list.filter(function (e) { return e.kind === kind; }); } catch (e) { return []; } }
  function disc(id) { return !!(HR.state.discoveries && HR.state.discoveries[id]); }
  var MINE_NAMES = { 'mine:belt': 'Asteroidbältet', 'mine:rings': 'Saturnus ringar', 'mine:kuiper': 'Kuiperbältet', 'mine:skarv': 'Skärvfältet' };
  var MEDALS = ['Ingen medalj', 'Brons', 'Silver', 'Guld'];
  function medalIdx(m) { if (typeof m === 'number') return m; var i = MEDALS.indexOf(String(m)); return i < 0 ? 0 : i; }
  function bodyName(id) { try { var e = HR.world.get(id); if (e && e.name) return e.name; } catch (er) { } return id; }

  var GEN = {
    mine: function (t) {
      var opts = t === 0 ? ['mine:belt', 'mine:rings', 'mine:kuiper'] : t === 1 ? ['mine:skarv', 'mine:kuiper'] : null;
      if (!opts) return null;
      var f = rnd(opts); try { if (!HR.world.get(f)) return null; } catch (e) { return null; }
      var g = Math.round((30 + 15 * t + SV.lvl * 2) / 5) * 5;
      return { title: 'Bryt ' + g + ' kg i ' + MINE_NAMES[f], desc: 'Flyg till fältet, sikta på en sten och håll B (eller BORRA).', goal: g, unit: 'kg', p: { field: f }, target: f };
    },
    race: function (t) {
      if (!HR.race || !HR.race.tracks) return null;
      var by = t === 0 ? ['saturnus'] : t === 1 ? ['asteroider', 'maskhal'] : t === 2 ? ['slangen'] : null; if (!by) return null;
      var sv = null; try { sv = HR.save.get('race', null); } catch (e) { }
      var cand = [];
      HR.race.tracks().forEach(function (tr) {
        if (by.indexOf(tr.id) < 0) return;
        var has = sv && sv.medal ? (sv.medal[tr.id] | 0) : 0, want = Math.max(has + 1, SV.lvl >= 8 ? 2 : 1);
        if (want <= 3) cand.push({ tr: tr, m: Math.min(3, want) });
      });
      if (!cand.length) return null;
      var c = rnd(cand);
      return { title: 'Ta ' + MEDALS[c.m].toLowerCase() + ' i ringloppet ' + c.tr.name, desc: 'Flyg till startbojen och tryck "Starta lopp". Lista över banor: tangent L.', goal: 1, p: { track: c.tr.id, medal: c.m }, target: 'race:' + c.tr.id };
    },
    spectro: function (t) {
      if (t > 1 || !HR.spectro || !HR.spectro.targets) return null;
      var l = HR.spectro.targets().filter(function (x) { return !x.solved; }); if (!l.length) return null;
      var x = rnd(l);
      return { title: 'Lös atmosfären hos ' + x.name, desc: 'Öppna spektrometern (Y) och dra molekylkorten till topparna.', goal: 1, p: { target: x.id } };
    },
    signal: function (t) {
      if (t > 2) return null;
      var g = 2 + t;
      return { title: 'Lås mottagaren på ' + g + ' olika källor', desc: 'Öppna RADIO, rikta skeppet mot en källa och ställ in frekvensen tills den låser.', goal: g, p: { seen: [] } };
    },
    contact: function (t) {
      if (t < 1 || t > 2) return null;
      var c = ents('civ').filter(function (e) { return !e.hyperOnly && !disc(e.id); }); if (!c.length) return null;
      return { title: 'Få kontakt med en okänd civilisation', desc: 'Lås en främmande signal i mottagaren och avkoda den.', goal: 1, p: {} };
    },
    visit: function (t) {
      if (t > 1 || !HR.sites || !HR.sites.list) return null;
      var vis = {}; try { vis = (HR.travel && HR.travel.visits && HR.travel.visits()) || {}; } catch (e) { }
      var l = HR.sites.list().filter(function (s) {
        if (!s || !s.id || /^world:/.test(s.id)) return false;
        var b = null; try { b = HR.world.get(s.body); } catch (e) { }
        if (!b || !b.position) return false;
        return tierOfPos(b.position) === t;
      });
      if (!l.length) return null;
      var nv = l.filter(function (s) { return !vis[s.id]; }); var s = rnd(nv.length ? nv : l);
      return { title: 'Landa: ' + (s.name || bodyName(s.body)), desc: 'Flyg dit och välj landning, eller använd Resor (T) om platsen redan är öppen.', goal: 1, p: { place: s.id }, target: s.body, site: s.id };
    },
    weather: function (t) {
      if (t > 1) return null;
      if (Math.random() < 0.4) return { title: 'Flyg igenom en solstorm', desc: 'Solstormar kommer ibland nära solsystemet. ADA varnar när en är på väg.', goal: 1, p: { storm: 1 } };
      return { title: 'Upplev 2 olika väderlägen på planetytor', desc: 'Landa och vänta ut vädret: regn, åska, dammvirvlar, dis eller snö räknas.', goal: 2, p: { seen: [] } };
    },
    ruins: function (t) {
      if (t !== 1 || !HR.ruins) return null;
      var sv = null; try { sv = HR.save.get('ruins', null); } catch (e) { }
      if (sv && sv.solved && Object.keys(sv.solved).length >= 4) return null;
      return { title: 'Lös ett pussel i Valvet', desc: 'Leta upp ringen av mörka monoliter och välj "Gå in i Valvet".', goal: 1, p: {}, target: 'ruins:valvet' };
    },
    outpost: function (t) {
      if (t > 1 || !HR.outpost || !HR.outpost.list) return null;
      var n = 0; try { n = HR.outpost.list().length; } catch (e) { }
      if (!n) return { title: 'Grunda en utpost', desc: 'Landa på Månen eller Mars, gå en bit från skeppet och välj "Grunda utpost här".', goal: 1, p: { found: 1 }, target: 'planet:moon' };
      var g = 2 + t;
      return { title: 'Bygg ' + g + ' moduler på en utpost', desc: 'Vid utposten: tryck B eller "Bygg på utposten".', goal: g, p: {} };
    },
    discover: function (t) {
      if (t > 3) return null;
      var g = t >= 2 ? 2 : 3;
      return { title: 'Gör ' + g + ' nya upptäckter i ' + TIERS[t].name, desc: 'Flyg runt, markera objekt och lås signaler. ' + TIERS[t].desc, goal: g, p: { tier: t } };
    },
    wormhole: function (t) {
      if (t !== 1 && t !== 2) return null;
      return { title: 'Flyg genom ett maskhål', desc: 'Maskhålen syns som linsande ringar. Flyg rakt in i mynningen.', goal: 1, p: {}, target: t === 1 ? 'wh:morris-thorne-a' : 'wh:einstein-rosen' };
    },
    blackhole: function (t) {
      if (t !== 2) return null;
      return { title: 'Närma dig ett svart hål', desc: 'Flyg nära, men inte för nära: titta på tidsdilatationen.', goal: 1, p: {}, target: 'bh:sagittarius-a-star' };
    },
    combat: function (t) {
      if (t < 1 || t > 2 || !HR.combat) return null;
      try { if (HR.combat.peaceful && HR.combat.peaceful()) return null; } catch (e) { }
      return { title: 'Slå tillbaka Skrotvargarna', desc: 'Piraterna dyker upp i yttre områden. Skjut med X eller knappen SKJUT.', goal: 1, p: {} };
    },
    job: function (t) {
      if (t > 2 || !HR.jobs) return null;
      return { title: 'Slutför ett kontrakt från Uppdragstavlan', desc: 'Tavlor finns i Port Asfalt, på Knutpunkten och på främmande världar (J).', goal: 1, p: {} };
    },
    hyper: function (t) {
      if (t !== 3) return null;
      return { title: 'Hitta en källa i hyperrealmen', desc: 'Slå på HYPER och leta med mottagaren efter de påhittade hyperkällorna.', goal: 1, p: {} };
    },
    hyperdisc: function (t) {
      if (t !== 3) return null;
      return { title: 'Gör 2 upptäckter i hyperrealmen', desc: 'Allt i hyperrealmen är påhittat och tydligt märkt som fiktion.', goal: 2, p: { tier: 3 } };
    },
    deeptime: function (t) {
      if (t !== 4) return null;
      var past = Math.random() < 0.5;
      return { title: past ? 'Res till universums första miljon år' : 'Res långt bortom nutid', desc: 'Öppna TID och dra reglaget ' + (past ? 'mot Big Bang.' : 'mot framtiden, förbi 160 miljarder år.'), goal: 1, p: { past: past ? 1 : 0 } };
    },
    epochs: function (t) {
      if (t !== 4) return null;
      return { title: 'Gör 2 upptäckter i djup tid', desc: 'Res i tiden och lås på signaler som bara finns i andra epoker.', goal: 2, p: { deep: 1 } };
    }
  };
  var BASE_CR = { mine: 70, race: 110, spectro: 120, signal: 60, contact: 150, visit: 80, weather: 70, ruins: 140, outpost: 90, discover: 70, wormhole: 90, blackhole: 120, combat: 120, job: 90, hyper: 140, hyperdisc: 130, deeptime: 150, epochs: 160 };

  function makeExp(tier, avoid) {
    var types = shuffle(Object.keys(GEN));
    for (var i = 0; i < types.length; i++) {
      var ty = types[i]; if (avoid[ty]) continue;
      var x = null; try { x = GEN[ty](tier); } catch (e) { fail('gen.' + ty, e); x = null; }
      if (!x) continue;
      var m = TIER_MUL[tier] * (1 + SV.lvl * 0.04);
      var res = {}, rid = rnd(REWARD_RES[tier]); res[rid] = KG[rid] ? Math.round(8 + 6 * tier + Math.random() * 6) : 1 + (tier >= 3 ? 1 : 0);
      SV.seq++;
      return { id: 'x' + SV.seq, type: ty, tier: tier, title: x.title, desc: x.desc, goal: x.goal, unit: x.unit || '', prog: 0, p: x.p, target: x.target || null, site: x.site || null,
               rw: { cr: Math.round(BASE_CR[ty] * m / 5) * 5, xp: Math.round(55 * m), res: res }, done: false };
    }
    return null;
  }
  function fillBoard() {
    var changed = false;
    for (var i = 0; i < 3; i++) {
      if (SV.board[i]) continue;
      var avoid = {}; SV.board.forEach(function (b) { if (b) avoid[b.type] = 1; });
      // plats 0: högsta upplåsta sektorn, övriga: blandat bland upplåsta
      var tiers = [];
      if (i === 0 || !SV.board.some(function (b) { return b && b.tier === SV.tier; })) tiers.push(SV.tier);
      for (var t = SV.tier; t >= 0; t--) tiers.push(Math.random() < 0.5 ? t : Math.floor(Math.random() * (SV.tier + 1)));
      tiers.push(0);
      var x = null;
      for (var j = 0; j < tiers.length && !x; j++) x = makeExp(tiers[j], avoid);
      if (!x) x = makeExp(0, {});
      if (x) { SV.board[i] = x; changed = true; }
    }
    if (changed) mark();
  }
  function progress(type, fn) {
    var hit = false;
    SV.board.forEach(function (x) {
      if (!x || x.done || x.type !== type) return;
      var before = x.prog, r = fn(x); if (r == null) return;
      x.prog = clamp(r, 0, x.goal);
      if (x.prog !== before) {
        hit = true;
        if (x.prog >= x.goal) {
          x.done = true; emit('loop:expedition', { id: x.id, type: x.type, done: true, title: x.title });
          toast('Expedition klar: ' + x.title + ' – hämta belöningen i Karriär (U)', 'ok');
          say('Expeditionen är klar. Öppna Karriär och hämta belöningen.', { tone: 'ok', key: 'loop-exp-first' });
          flash = 1.2;
        } else emit('loop:expedition', { id: x.id, type: x.type, done: false, prog: x.prog, goal: x.goal });
      }
    });
    if (hit) mark();
  }
  function claim(i) {
    var x = SV.board[i]; if (!x || !x.done) return false;
    inv('add', 'credits', x.rw.cr, { silent: true });
    var got = [x.rw.cr + ' kr'];
    for (var r in x.rw.res) { var over = +inv('add', r, x.rw.res[r], { silent: true }) || 0; var n = x.rw.res[r] - over; if (n > 0) got.push(n + (KG[r] ? ' kg ' : ' ') + resName(r).toLowerCase()); }
    SV.board[i] = null; SV.stats.exp++;
    addXP(x.rw.xp, 'expedition');
    toast('Belöning: ' + got.join(', ') + ' · +' + x.rw.xp + ' XP', 'ok');
    fillBoard(); mark(); return true;
  }
  function reroll(i) {
    if (!SV.board[i]) return false;
    if (SV.tokens > 0) SV.tokens--;
    else { if (credits() < REROLL_COST) { toast('Du behöver ' + REROLL_COST + ' kr eller en byteskupong för att byta.', 'warn'); return false; } inv('take', 'credits', REROLL_COST); }
    var old = SV.board[i]; SV.board[i] = null;
    var avoid = {}; avoid[old.type] = 1; SV.board.forEach(function (b) { if (b) avoid[b.type] = 1; });
    var x = makeExp(old.tier, avoid) || makeExp(Math.floor(Math.random() * (SV.tier + 1)), avoid) || makeExp(0, {});
    SV.board[i] = x || old; mark(); return true;
  }

  // ------------------------------------------------------------------ uppgraderingar
  function upgState(id) {
    var u = UPG_BY[id], k = lv(id);
    if (k >= 3) return { max: true, ok: false, k: k };
    var c = u.cost[k], needTier = k, miss = [];
    if (SV.tier < needTier) return { ok: false, k: k, cost: c, why: 'Kräver sektorn ' + TIERS[needTier].name + ' (pilotnivå ' + TIERS[needTier].lvl + ')' };
    for (var r in c) { var have = r === 'credits' ? credits() : (+inv('count', r) || 0); if (have < c[r]) miss.push(r === 'credits' ? (c[r] - Math.floor(have)) + ' kr' : (Math.ceil(c[r] - have)) + (KG[r] ? ' kg ' : ' ') + resName(r).toLowerCase()); }
    return { ok: !miss.length, k: k, cost: c, why: miss.length ? 'Saknas: ' + miss.join(', ') : '' };
  }
  function costText(c) { var a = []; for (var r in c) a.push(r === 'credits' ? c[r] + ' kr' : c[r] + (KG[r] ? ' kg ' : ' ') + resName(r).toLowerCase()); return a.join(' · '); }
  function buy(id) {
    var s = upgState(id); if (!s.ok) { if (s.why) toast(s.why, 'warn'); return false; }
    var take = {}; for (var r in s.cost) take[r] = s.cost[r];
    var ok = HR.inv && HR.inv.takeAll ? HR.inv.takeAll(take) : false;
    if (!ok) { toast('Det gick inte att betala uppgraderingen.', 'warn'); return false; }
    SV.up[id] = s.k + 1; mark();
    applyUpgrades(false, id);
    emit('loop:upgrade', { id: id, level: SV.up[id] });
    toast(UPG_BY[id].name + ' nivå ' + SV.up[id] + ': ' + UPG_BY[id].fx(SV.up[id]), 'ok');
    say(UPG_BY[id].name + ' är uppgraderad. ' + UPG_BY[id].help, { tone: 'ok', key: 'loop-up-' + id });
    return true;
  }
  var speedFactor = 1;
  function applyUpgrades(restored, which) {
    // motor
    try { var P = HR.player, f = 1 + 0.07 * lv('motor'); if (P && P.speedMul > 0 && f !== speedFactor) { P.speedMul = P.speedMul / speedFactor * f; speedFactor = f; } } catch (e) { fail('motor', e); }
    // sköld: combat.js läser HR.build.shipStats() när 'build:ship' kommer
    if (!which || which === 'skold') { if (lv('skold') > 0) { try { emit('build:ship', { stats: HR.build && HR.build.shipStats ? HR.build.shipStats() : {}, source: 'loop' }); } catch (e) { fail('skold', e); } } }
    // mottagare
    if ((!which || which === 'mottagare') && lv('mottagare') > 0 && (which === 'mottagare' ? lv('mottagare') === 1 : true)) emit('gift', { kind: 'tuner-range', source: 'loop', restored: !!restored });
  }
  function wrapShipStats() {
    if (!HR.build || typeof HR.build.shipStats !== 'function' || HR.build.shipStats._loop) return;
    var orig = HR.build.shipStats;
    var w = function () {
      var s = orig.apply(this, arguments) || {}, add = ACTIVE ? 20 * lv('skold') : 0;
      if (!add) return s;
      var c = {}; for (var k in s) c[k] = s[k]; c.shield = (+c.shield || 0) + add; return c;
    };
    w._loop = true; HR.build.shipStats = w;
  }
  // gruvlaser: fraktioner samlas tills det blir hela kg
  var mineAcc = {};
  function mineBonus(p) {
    var k = lv('gruvlaser'); if (!k || !p.item || !(p.n > 0)) return;
    mineAcc[p.item] = (mineAcc[p.item] || 0) + p.n * 0.15 * k;
    var whole = Math.floor(mineAcc[p.item]); if (whole < 1) return;
    mineAcc[p.item] -= whole;
    var over = +inv('add', p.item, whole, { silent: true }) || 0;
    SV.stats.bonusKg += whole - over; mark();
  }
  // skanner
  var scanCd = 0;
  function scan() {
    var k = lv('skanner'); if (!k) { toast('Skannern behöver uppgraderas först (Karriär → Uppgraderingar).', 'warn'); return null; }
    if (scanCd > 0) { toast('Skannern laddar om: ' + Math.ceil(scanCd) + ' s', 'info'); return null; }
    var best = null, bd = scanRange(k), P = HR.player.position;
    for (var i = 0; i < HR.world.list.length; i++) {
      var e = HR.world.list[i];
      if (!e || !e.active || e.marker === false || disc(e.id) || !e.position) continue;
      if (!/^(star|planet|deep|source|echo|bh|wh|civ|hyper|mine|ruins|race):/.test(e.id)) continue;
      var d = e.position.distanceTo(P); if (d < bd) { bd = d; best = e; }
    }
    scanCd = 45; SV.stats.scans++; mark();
    if (!best) { toast('Skannern hittar inget oupptäckt inom ' + fmt(scanRange(k)) + ' enheter. Flyg vidare och försök igen.', 'info'); return null; }
    try { if (HR.travel && HR.travel.setTarget) HR.travel.setTarget(best, { label: 'Skannerfynd', source: 'loop' }); else HR.select(best); } catch (e) { fail('scan', e); }
    toast('Skannerfynd: ' + (best.name || 'okänt objekt') + ' · ' + fmt(bd) + ' enheter bort', 'ok');
    say('Skannern har markerat något du inte har upptäckt än. Följ markören.', { tone: 'info', key: 'loop-scan' });
    return best;
  }
  function setCourse(x) {
    if (!x || !x.target) return;
    try {
      var e = HR.world.get(x.target); if (!e) return;
      if (HR.travel && HR.travel.setCourse) HR.travel.setCourse(e, x.site || undefined); else HR.flyTo(e);
      toast('Kurs satt: ' + (e.name || x.title), 'info');
    } catch (er) { fail('course', er); }
  }

  // ------------------------------------------------------------------ händelser
  function wire() {
    on('discover', function (p) {
      if (!p.id) return;
      var t = tierOfId(p.id), sig = /^(source|echo|civ|line|hyper):/.test(p.id);
      var x = 12 * secMul(t) * (1 + 0.1 * lv('skanner')) * (sig ? 1 + 0.15 * lv('mottagare') : 1);
      addXP(x, 'discover');
      progress('discover', function (e) { return t === e.p.tier ? e.prog + 1 : null; });
      progress('hyperdisc', function (e) { return t === 3 ? e.prog + 1 : null; });
      progress('epochs', function (e) { return deepTime(+HR.state.logT) || t === 4 ? e.prog + 1 : null; });
    });
    on('signal:lock', function (p) {
      var id = p.entity && p.entity.id; if (!id) return;
      if (once('lock:' + id)) { addXP(4 * (1 + 0.15 * lv('mottagare')), 'lock'); if (lv('mottagare') >= 1) inv('add', 'credits', 5, { silent: true }); }
      progress('signal', function (e) { if (e.p.seen.indexOf(id) >= 0) return null; e.p.seen.push(id); return e.p.seen.length; });
    });
    on('contact', function (p) { var id = p.entity && p.entity.id; if (id && !once('contact:' + id)) return; addXP(45 * secMul(sectorNow()) * (1 + 0.15 * lv('mottagare')), 'contact'); progress('contact', function (e) { return e.prog + 1; }); });
    on('decode:done', function (p) { if (!p.ok) return; var id = p.entity && p.entity.id; if (id && !once('decode:' + id)) return; addXP(30 * (1 + 0.15 * lv('mottagare')), 'decode'); });
    var mineXp = 0;
    on('mine:yield', function (p) {
      mineBonus(p);
      mineXp += (+p.n || 0) * 0.5 * secMul(sectorNow()); if (mineXp >= 1) { var w = Math.floor(mineXp); mineXp -= w; addXP(w, 'mine'); }
      progress('mine', function (e) { return !e.p.field || e.p.field === p.field ? e.prog + (+p.n || 0) : null; });
    });
    on('race:finish', function (p) {
      var m = medalIdx(p.medal); addXP(15 + 25 * m, 'race');
      progress('race', function (e) { return p.track === e.p.track && m >= e.p.medal ? 1 : null; });
    });
    on('spectro:solved', function (p) { addXP(60, 'spectro'); progress('spectro', function (e) { return p.planet === e.p.target ? 1 : null; }); });
    on('ruins:puzzle', function () { addXP(50 * secMul(1), 'ruins'); progress('ruins', function (e) { return 1; }); });
    on('ruins:done', function () { if (once('ruins:done')) addXP(120, 'ruins'); });
    on('outpost:found', function () { addXP(40, 'outpost'); progress('outpost', function (e) { return e.p.found ? 1 : null; }); });
    on('outpost:built', function () { addXP(15, 'outpost'); progress('outpost', function (e) { return e.p.found ? null : e.prog + 1; }); });
    on('weather:change', function (p) {
      if (!p.state || CALM[p.state]) return;
      var key = (p.place || '') + '|' + p.state;
      if (once('wx:' + key)) addXP(15, 'weather');
      progress('weather', function (e) { if (e.p.storm || e.p.seen.indexOf(key) >= 0) return null; e.p.seen.push(key); return e.p.seen.length; });
    });
    on('weather:solarstorm', function (p) { if (!p.on) return; addXP(10, 'weather'); progress('weather', function (e) { return e.p.storm ? 1 : null; }); });
    on('job:done', function (p) { var cr = p.reward && +p.reward.credits || 0; addXP(35 + Math.min(60, cr / 10), 'job'); progress('job', function (e) { return 1; }); });
    on('combat:end', function (p) { if (!(p.won || p.outcome === 'won')) return; addXP(40 * secMul(sectorNow()), 'combat'); progress('combat', function (e) { return 1; }); });
    on('story:mission', function (p) { if (once('mis:' + (p.chapter || 1) + ':' + p.id)) addXP(40, 'story'); });
    on('codex:badge', function (p) { addXP(p.tier === 'g' || p.tier === 'gold' ? 60 : p.tier === 's' || p.tier === 'silver' ? 25 : 10, 'badge'); });
    on('wormhole:enter', function (p) { var id = p.entity && p.entity.id; if (id && once('wh:' + id)) addXP(20 * secMul(tierOfId(id)), 'wormhole'); progress('wormhole', function (e) { return 1; }); });
    on('blackhole:near', function (p) { var id = p.entity && p.entity.id; if (id && once('bh:' + id)) addXP(25 * secMul(tierOfId(id)), 'blackhole'); progress('blackhole', function (e) { return 1; }); });
    on('hyper:found', function (p) { addXP(30 * secMul(3), 'hyper'); progress('hyper', function (e) { return 1; }); });
    on('travel:visit', function (p) { if (p.first) addXP(20 * secMul(sectorNow()), 'visit'); });
    on('place:enter', function (p) { var id = p.place && p.place.id; if (!id) return; progress('visit', function (e) { return id === e.p.place ? 1 : null; }); });
    var tjT = 0;
    on('timejump:done', function (p) {
      var to = +p.to; if (!isFinite(to)) to = +HR.state.logT;
      if (deepTime(to)) { if (once('deep:' + Math.round(to))) addXP(20 * secMul(4), 'time'); }
      else if (clock - tjT > 60 || !tjT) { tjT = clock || 1; addXP(5, 'time'); }
      progress('deeptime', function (e) { return (e.p.past ? to <= 6 : to >= 11.2) ? 1 : null; });
    });
    on('ronnyeva:end', function (p) { if (once('ronny:' + p.outcome)) addXP(p.outcome === 'rescued' ? 80 : 30, 'ronny'); });
    on('inv', function (p) { if (p.id === 'credits' || UPG_RES[p.id]) uiDirty = true; });
    HR.bus.on('story:reset', function () { noSave = true; SV = fresh(); });
  }
  var UPG_RES = {}; UPG.forEach(function (u) { u.cost.forEach(function (c) { for (var r in c) UPG_RES[r] = 1; }); });

  // ------------------------------------------------------------------ HUD-kort
  var css = [
    '.loop-card{display:block;box-sizing:border-box;width:auto;min-width:170px;max-width:320px;text-align:left;cursor:pointer;color:var(--text);background:var(--glass);',
    ' border:1px solid var(--line);border-left:3px solid #ffc861;border-radius:10px;padding:5px 10px 6px;font:500 12px/1.3 var(--f-body);',
    ' -webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);position:relative;overflow:hidden}',
    '.loop-card.hide{display:none}',
    '.loop-row{display:flex;align-items:center;gap:7px;min-height:18px;min-width:0}',
    '.loop-k{flex:none;font:700 9.5px/1 var(--f-display);letter-spacing:.14em;color:var(--signal)}',
    '.loop-lv{flex:none;font:700 12px/1 var(--f-display);color:var(--text)}',
    '.loop-bar{flex:1 1 60px;min-width:40px;height:5px;border-radius:3px;background:rgba(255,255,255,.12);overflow:hidden}',
    '.loop-bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,var(--signal),#ffe2a0);transition:width .4s}',
    '.loop-gain{flex:none;font:600 10.5px/1 var(--f-mono);color:var(--ok);opacity:0;transition:opacity .3s}',
    '.loop-gain.on{opacity:1}',
    '.loop-sec{flex:none;font:500 10px/1 var(--f-mono);color:var(--dim)}',
    '.loop-exp{margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#cdd2dc;font-size:11.5px}',
    '.loop-exp b{color:var(--ok);font-weight:600}',
    '.loop-card.flash{animation:loopflash 1.1s ease-out}',
    '@keyframes loopflash{0%{box-shadow:0 0 0 0 rgba(255,200,110,.8)}100%{box-shadow:0 0 0 14px rgba(255,200,110,0)}}',
    'body.touch .loop-card{min-height:40px;min-width:0;max-width:min(215px,calc(100vw - 175px));padding:4px 9px} body.touch .loop-sec{display:none}',
    '@media (max-height:480px){.loop-card{max-width:230px}.loop-exp{display:none}.loop-card{min-height:40px;display:flex;flex-direction:column;justify-content:center}.loop-card.hide{display:none}}',
    // låsmarkörer
    '.loop-lock{position:absolute;left:0;top:0;transform:translate(-9999px,0);pointer-events:none;display:flex;align-items:center;gap:4px;padding:2px 6px;border-radius:8px;',
    ' font:600 10px/1.2 var(--f-mono);color:#ffcf8a;background:rgba(20,16,10,.55);border:1px solid rgba(255,190,110,.35);white-space:nowrap}',
    '.loop-lock svg{width:10px;height:10px;flex:none}',
    // arket
    '.loop-sheet{font:500 13px/1.45 var(--f-body);color:var(--text)}',
    '.loop-sheet h3{margin:16px 0 8px;font:700 11px/1.2 var(--f-display);letter-spacing:.14em;text-transform:uppercase;color:var(--cold)}',
    '.loop-top{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center}',
    '.loop-big{font:700 26px/1 var(--f-display);color:var(--signal)}',
    '.loop-ttl{font:600 14px/1.2 var(--f-display)}',
    '.loop-xpb{flex:1 1 200px;min-width:160px}',
    '.loop-xpb .loop-bar{height:8px;margin:5px 0 3px}',
    '.loop-xpb small,.loop-dim{color:var(--dim);font-size:12px}',
    '.loop-cr{font:600 14px/1 var(--f-mono);color:var(--ok)}',
    '.loop-flow{margin:10px 0 0;padding:8px 10px;border:1px dashed var(--line);border-radius:8px;color:#cdd2dc;font-size:12.5px;overflow-wrap:anywhere}',
    '.loop-tiers{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px}',
    '.loop-tier{border:1px solid var(--line);border-radius:8px;padding:7px 6px;min-width:0;font-size:11.5px;line-height:1.25}',
    '.loop-tier b{display:block;font:600 12px/1.2 var(--f-display);overflow-wrap:anywhere}',
    '.loop-tier.on{border-color:rgba(143,227,162,.55)} .loop-tier.on b{color:var(--ok)}',
    '.loop-tier.lock{opacity:.7} .loop-tier.lock b{color:#ffcf8a}',
    '.loop-tier.here{box-shadow:inset 0 0 0 1px var(--signal)}',
    '.loop-exps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}',
    '.loop-x{border:1px solid var(--line);border-radius:10px;padding:9px 10px;display:flex;flex-direction:column;gap:5px;min-width:0}',
    '.loop-x.done{border-color:var(--ok)}',
    '.loop-x b{font:600 13px/1.25 var(--f-display);overflow-wrap:anywhere}',
    '.loop-x p{margin:0;color:#cdd2dc;font-size:12px;overflow-wrap:anywhere}',
    '.loop-x .loop-bar{flex:none;height:6px}',
    '.loop-rw{font:500 11px/1.35 var(--f-mono);color:var(--ok);overflow-wrap:anywhere}',
    '.loop-tag{display:inline-block;font:600 9.5px/1 var(--f-display);letter-spacing:.1em;color:var(--dim);text-transform:uppercase}',
    '.loop-btns{display:flex;gap:6px;flex-wrap:wrap;margin-top:auto}',
    '.loop-btns .btn,.loop-up .btn,.loop-scan{min-height:40px;padding:6px 10px;font-size:12px}',
    '.loop-ups{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}',
    '.loop-up{border:1px solid var(--line);border-radius:10px;padding:9px 10px;display:flex;flex-direction:column;gap:4px;min-width:0}',
    '.loop-up b{font:600 13px/1.2 var(--f-display)} .loop-up b span{color:var(--signal);margin-right:6px}',
    '.loop-pips{display:inline-flex;gap:3px;margin-left:6px;vertical-align:middle} .loop-pips i{width:12px;height:5px;border-radius:2px;background:rgba(255,255,255,.15)} .loop-pips i.on{background:var(--signal)}',
    '.loop-up p{margin:0;font-size:12px;color:#cdd2dc;overflow-wrap:anywhere} .loop-up .loop-why{color:#ffcf8a}',
    '@media (max-width:700px){.loop-exps{grid-template-columns:1fr}.loop-ups{grid-template-columns:1fr}.loop-tiers{grid-template-columns:repeat(2,minmax(0,1fr))}}'
  ].join('\n');

  var card = null, cLv, cBar, cGain, cSec, cExp, flash = 0, uiDirty = true, cardKey = '';
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function buildCard() {
    if (card || !HR.ui.side) return;
    card = el('button', 'loop-card hide'); card.type = 'button'; card.setAttribute('aria-label', 'Karriär – öppnar pilotnivå, expeditioner och uppgraderingar');
    var r1 = el('div', 'loop-row');
    r1.appendChild(el('span', 'loop-k', 'KARRIÄR'));
    cLv = el('span', 'loop-lv'); r1.appendChild(cLv);
    var b = el('span', 'loop-bar'); cBar = el('i'); b.appendChild(cBar); r1.appendChild(b);
    cGain = el('span', 'loop-gain'); r1.appendChild(cGain);
    cSec = el('span', 'loop-sec'); r1.appendChild(cSec);
    card.appendChild(r1);
    cExp = el('div', 'loop-exp'); card.appendChild(cExp);
    card.addEventListener('click', function () { open(); });
    try { HR.ui.help(card, 'Karriären: pilotnivå, sektorer, expeditioner och skeppsuppgraderingar. Tryck för att öppna (tangent U).'); } catch (e) { }
    HR.ui.side.appendChild(card);
  }
  function placeCard() {
    var side = card && card.parentNode; if (!side) return;
    var obj = side.querySelector('.story-obj');
    if (!HR.isTouch) { if (obj && obj.parentNode === side) { if (card.nextElementSibling !== obj) side.insertBefore(card, obj); } else if (side.lastElementChild !== card) side.appendChild(card); }
    else { var want = obj && obj.parentNode === side ? obj.nextElementSibling : null; if (want !== card && !(want === null && side.lastElementChild === card)) side.insertBefore(card, want); }
  }
  function trackedExp() {
    var b = SV.board, i;
    for (i = 0; i < b.length; i++) if (b[i] && b[i].done) return b[i];
    var best = null, bf = -1;
    for (i = 0; i < b.length; i++) if (b[i]) { var f = b[i].prog / b[i].goal; if (f > bf) { bf = f; best = b[i]; } }
    return best;
  }
  function refreshCard() {
    if (!card) return;
    var hide = !HR.state.started || busy() || HR.state.control === false || (HR.state.mode !== 'flight' && HR.state.mode !== 'walk');
    card.classList.toggle('hide', hide);
    if (hide) return;
    placeCard();
    var xi = xpInfo(), x = trackedExp(), sec = sectorNow();
    var key = xi.total + '|' + sec + '|' + (x ? x.id + x.prog + x.done : '') + '|' + SV.tier;
    if (key !== cardKey) {
      cardKey = key;
      cLv.textContent = 'Nivå ' + xi.level;
      cBar.style.width = (xi.max ? 100 : Math.round(100 * xi.into / xi.need)) + '%';
      cSec.textContent = (sec > SV.tier ? '🔒 ' : '') + TIERS[sec].name;
      if (x) { cExp.textContent = ''; if (x.done) { cExp.appendChild(el('b', null, '✓ Klar: ')); cExp.appendChild(document.createTextNode(x.title + ' – hämta belöning')); } else cExp.textContent = x.title + ' · ' + fmt(x.prog) + '/' + fmt(x.goal) + (x.unit ? ' ' + x.unit : ''); }
      else cExp.textContent = 'Tryck U för expeditioner';
    }
  }

  // ------------------------------------------------------------------ låsmarkörer (nästa låsta sektor, 3 närmaste objekt)
  var LOCK_SVG = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="2" y="5.2" width="8" height="5.6" rx="1.2" fill="currentColor" stroke="none"/><path d="M3.8 5.2V3.8a2.2 2.2 0 0 1 4.4 0v1.4"/></svg>';
  var locks = [], lockEnts = [], lockScanT = 0;
  function buildLocks() {
    if (!HR.ui.markers) return;
    for (var i = 0; i < 3; i++) { var m = el('div', 'loop-lock'); m.innerHTML = LOCK_SVG + '<span></span>'; HR.ui.markers.appendChild(m); locks.push({ el: m, sp: m.lastChild, txt: '', vis: false }); }
  }
  function scanLocks() {
    lockEnts.length = 0;
    var t = SV.tier + 1; if (t > 2 || !HR.state.started || HR.state.mode !== 'flight' || HR.state.hyperOn || deepTime(+HR.state.logT) || sectorNow() >= t) return;
    var P = HR.player.position, L = HR.world.list, cand = [];
    for (var i = 0; i < L.length; i++) { var e = L[i]; if (!e || !e.active || e.marker === false || !e.position || !/^(star|deep|source|bh|planet):/.test(e.id)) continue; if (tierOfPos(e.position) !== t) continue; var dd = e.position.distanceTo(P); if (dd > 250) cand.push({ e: e, d: dd }); }
    cand.sort(function (a, b) { return a.d - b.d; });
    for (var j = 0; j < Math.min(3, cand.length); j++) lockEnts.push(cand[j].e);
  }
  function drawLocks() {
    for (var i = 0; i < locks.length; i++) {
      var L = locks[i], e = lockEnts[i], show = false;
      if (e && HR.state.mode === 'flight' && !HR.state.modal) {
        var p = HR.project(e.position);
        if (!p.behind && p.x > 0 && p.y > 0 && p.x < window.innerWidth && p.y < window.innerHeight) {
          show = true;
          var txt = TIERS[SV.tier + 1].name + ' · nivå ' + TIERS[SV.tier + 1].lvl;
          if (txt !== L.txt) { L.txt = txt; L.sp.textContent = txt; }
          L.el.style.transform = 'translate(' + Math.round(p.x - 46) + 'px,' + Math.round(p.y - 40) + 'px)';
        }
      }
      if (show !== L.vis) { L.vis = show; if (!show) L.el.style.transform = 'translate(-9999px,0)'; }
    }
  }

  // ------------------------------------------------------------------ arket
  var sheet = null, sheetBody = null;
  function isOpen() { return !!sheet; }
  function open() {
    if (!ACTIVE) return;
    if (sheet) return;
    try { if (HR.menu && HR.menu.isOpen && HR.menu.isOpen()) HR.menu.close(); } catch (e) { }
    fillBoard();
    sheet = HR.ui.modal({ title: 'Karriär', wide: true, build: function (body) { sheetBody = el('div', 'loop-sheet'); body.appendChild(sheetBody); renderSheet(); }, onClose: function () { sheet = null; sheetBody = null; } });
    say('Karriären: gör expeditioner och aktiviteter för XP och krediter, köp uppgraderingar och lås upp nya sektorer.', { tone: 'info', key: 'loop-open' });
  }
  function close() { if (sheet) { var s = sheet; sheet = null; try { s.close(); } catch (e) { } } }
  function btn(label, help, fn, cls) {
    var b = el('button', 'btn' + (cls ? ' ' + cls : ''), label); b.type = 'button';
    b.addEventListener('click', function (ev) { ev.stopPropagation(); try { fn(); } catch (e) { fail('btn', e); } renderSheet(); });
    try { HR.ui.help(b, help); } catch (e) { }
    return b;
  }
  function renderSheet() {
    if (!sheetBody) return;
    var B = sheetBody, xi = xpInfo(), sec = sectorNow();
    var keepScroll = B.parentNode ? B.parentNode.scrollTop : 0;
    B.innerHTML = '';
    var top = el('div', 'loop-top');
    top.appendChild(el('div', 'loop-big', String(xi.level)));
    var tt = el('div'); tt.appendChild(el('div', 'loop-ttl', title(xi.level))); tt.appendChild(el('div', 'loop-dim', 'Pilotnivå')); top.appendChild(tt);
    var xb = el('div', 'loop-xpb'), bar = el('div', 'loop-bar'), bi = el('i'); bi.style.width = (xi.max ? 100 : Math.round(100 * xi.into / xi.need)) + '%'; bar.appendChild(bi);
    xb.appendChild(el('small', null, xi.max ? 'Högsta nivån' : fmt(xi.into) + ' / ' + fmt(xi.need) + ' XP till nivå ' + (xi.level + 1))); xb.appendChild(bar);
    xb.appendChild(el('small', null, 'Totalt ' + fmt(xi.total) + ' XP · ' + SV.stats.exp + ' expeditioner klara')); top.appendChild(xb);
    var cr = el('div'); cr.appendChild(el('div', 'loop-cr', fmt(credits()) + ' kr')); cr.appendChild(el('div', 'loop-dim', 'Krediter')); top.appendChild(cr);
    B.appendChild(top);
    B.appendChild(el('div', 'loop-flow', 'Utforska → gör aktiviteter och expeditioner → få XP, krediter och råvaror → uppgradera skeppet → lås upp nästa sektor → svårare expeditioner med bättre belöningar.'));

    B.appendChild(el('h3', null, 'Sektorer'));
    var tg = el('div', 'loop-tiers');
    TIERS.forEach(function (t, i) {
      var c = el('div', 'loop-tier ' + (i <= SV.tier ? 'on' : 'lock') + (i === sec ? ' here' : ''));
      c.appendChild(el('b', null, (i <= SV.tier ? '✓ ' : '🔒 ') + t.name));
      c.appendChild(el('span', 'loop-dim', i <= SV.tier ? (i === sec ? 'Du är här · bonus ×' + TIER_MUL[i] : 'Upplåst · bonus ×' + TIER_MUL[i]) : 'Nivå ' + t.lvl + (i === sec ? ' · du är här' : '')));
      try { HR.ui.help(c, t.desc); } catch (e) { }
      tg.appendChild(c);
    });
    B.appendChild(tg);

    var hd = el('h3', null, 'Expeditioner'); B.appendChild(hd);
    var info = el('p', 'loop-dim', 'Byteskuponger: ' + SV.tokens + ' av ' + TOKEN_MAX + (SV.tokens < TOKEN_MAX ? ' (ny om ' + Math.ceil((TOKEN_SEC - SV.tokT) / 60) + ' min speltid)' : '') + '. Utan kupong kostar ett byte ' + REROLL_COST + ' kr.');
    info.style.margin = '0 0 8px'; B.appendChild(info);
    var xg = el('div', 'loop-exps');
    SV.board.forEach(function (x, i) {
      if (!x) return;
      var c = el('div', 'loop-x' + (x.done ? ' done' : ''));
      c.appendChild(el('span', 'loop-tag', TIERS[x.tier].name));
      c.appendChild(el('b', null, x.title));
      c.appendChild(el('p', null, x.desc));
      var bar2 = el('div', 'loop-bar'), b2 = el('i'); b2.style.width = Math.round(100 * x.prog / x.goal) + '%'; bar2.appendChild(b2); c.appendChild(bar2);
      c.appendChild(el('span', 'loop-dim', x.done ? 'Klar!' : fmt(x.prog) + ' / ' + fmt(x.goal) + (x.unit ? ' ' + x.unit : '')));
      var rs = []; for (var r in x.rw.res) rs.push(x.rw.res[r] + (KG[r] ? ' kg ' : ' ') + resName(r).toLowerCase());
      c.appendChild(el('div', 'loop-rw', 'Belöning: ' + x.rw.cr + ' kr · ' + x.rw.xp + ' XP · ' + rs.join(', ')));
      var bs = el('div', 'loop-btns');
      if (x.done) bs.appendChild(btn('Hämta belöning', 'Tar emot belöningen och lägger in en ny expedition.', function () { claim(i); }));
      else {
        if (x.target) bs.appendChild(btn('Sätt kurs', 'Sätter kurs mot expeditionens mål.', function () { setCourse(x); close(); }));
        bs.appendChild(btn(SV.tokens > 0 ? 'Byt (kupong)' : 'Byt (' + REROLL_COST + ' kr)', 'Byter ut expeditionen mot en ny.', function () { reroll(i); }));
      }
      c.appendChild(bs); xg.appendChild(c);
    });
    B.appendChild(xg);

    B.appendChild(el('h3', null, 'Skeppsuppgraderingar'));
    var ug = el('div', 'loop-ups');
    UPG.forEach(function (u) {
      var s = upgState(u.id), k = lv(u.id), c = el('div', 'loop-up');
      var h = el('b'); var ic = el('span', null, u.icon); h.appendChild(ic); h.appendChild(document.createTextNode(u.name));
      var pp = el('span', 'loop-pips'); for (var q = 0; q < 3; q++) pp.appendChild(el('i', q < k ? 'on' : null)); h.appendChild(pp); c.appendChild(h);
      c.appendChild(el('p', null, 'Nu: ' + u.fx(k)));
      if (!s.max) {
        c.appendChild(el('p', null, 'Nivå ' + (k + 1) + ': ' + u.fx(k + 1)));
        c.appendChild(el('p', 'loop-dim', 'Kostnad: ' + costText(s.cost)));
        if (s.why) c.appendChild(el('p', 'loop-why', s.why));
        var b3 = btn('Uppgradera', u.help, function () { buy(u.id); }); if (!s.ok) b3.disabled = true; var bw = el('div', 'loop-btns'); bw.appendChild(b3);
        if (u.id === 'skanner' && k > 0) bw.appendChild(btn('Skanna sektorn', 'Markerar närmaste objekt du inte har upptäckt.', function () { if (scan()) close(); }));
        c.appendChild(bw);
      } else {
        c.appendChild(el('p', 'loop-dim', 'Fullt uppgraderad.'));
        if (u.id === 'skanner') { var bw2 = el('div', 'loop-btns'); bw2.appendChild(btn('Skanna sektorn', 'Markerar närmaste objekt du inte har upptäckt.', function () { if (scan()) close(); })); c.appendChild(bw2); }
      }
      if (u.id === 'gruvlaser' && SV.stats.bonusKg > 0) c.appendChild(el('p', 'loop-dim', 'Extra hittills: ' + fmt(SV.stats.bonusKg) + ' kg'));
      ug.appendChild(c);
    });
    B.appendChild(ug);
    if (B.parentNode) B.parentNode.scrollTop = keepScroll;
    uiDirty = false;
  }

  // ------------------------------------------------------------------ tangent, meny, VR
  function onKey(e) {
    if (!ACTIVE || e.code !== 'KeyU' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (sheet) { close(); return; }
    if (!HR.state.started || HR.state.modal || HR.state.paused) return;
    try { if (HR.dialog && HR.dialog.isOpen && HR.dialog.isOpen()) return; } catch (er) { }
    open();
  }
  var menuDone = false, xrDone = false;
  function tryMenu() {
    if (!menuDone && HR.menu && typeof HR.menu.add === 'function') {
      menuDone = true;
      try { HR.menu.add({ id: 'loop', label: 'Karriär', icon: '▲', help: 'Pilotnivå, sektorer, expeditioner och skeppsuppgraderingar (tangent U).', onClick: function () { try { HR.menu.close(); } catch (e) { } open(); } }); } catch (e) { fail('menu', e); }
    }
    if (!xrDone && HR.xrui && HR.xrui.menu && typeof HR.xrui.menu.add === 'function') {
      xrDone = true;
      try { HR.xrui.menu.add({ id: 'loop', label: 'Karriär', onClick: function () { open(); } }); } catch (e) { fail('xrmenu', e); }
    }
  }

  // ------------------------------------------------------------------ update
  var tick = 0, lastSec = -1, enterT = 0;
  var clock = 0;
  function update(dt) {
    if (!ACTIVE || !SV) return;
    clock += dt;
    if (!HR.state.started) return;
    // byteskuponger (speltid, inte pausad)
    if (SV.tokens < TOKEN_MAX && !HR.state.paused) { SV.tokT += dt; if (SV.tokT >= TOKEN_SEC) { SV.tokT = 0; SV.tokens++; mark(); } }
    if (scanCd > 0) scanCd -= dt;
    // fiskelina: dämpa spänningstoppar medan Ronny rullas in
    if (fishOn) {
      try {
        var tn = HR.ronnyeva._tension(), k = lv('fiskelina');
        if (tn > 0.8) HR.ronnyeva._tension(tn - Math.min(tn - 0.8, 0.45 * k * dt));
        else if (tn < 0.3) HR.ronnyeva._tension(tn + Math.min(0.3 - tn, 0.08 * k * dt));
      } catch (e) { fishOn = false; }
    }
    if (gainT > 0) { gainT -= dt; if (gainT <= 0) gainShow = 0; }
    if (flash > 0) { if (card && flash >= 1.2) { card.classList.remove('flash'); void card.offsetWidth; card.classList.add('flash'); } flash -= dt; if (flash <= 0 && card) card.classList.remove('flash'); }
    drawLocks();
    tick -= dt; if (tick > 0) return; tick = 0.2;
    // fiskeläget
    fishOn = false;
    if (lv('fiskelina') > 0 && HR.ronnyeva && typeof HR.ronnyeva._tension === 'function' && HR.ronnyeva.state) { try { fishOn = HR.ronnyeva.state().phase === 'reel'; } catch (e) { } }
    if (card) { if (gainShow > 0) { cGain.textContent = '+' + gainShow + ' XP'; cGain.classList.add('on'); } else cGain.classList.remove('on'); }
    refreshCard();
    if (sheet && uiDirty) renderSheet();
    // sektorbyte: ADA berättar om låst sektor en gång per sektor och session
    var sec = sectorNow();
    if (sec !== lastSec) { lastSec = sec; enterT = 2; }
    if (enterT > 0) { enterT -= 0.2; if (enterT <= 0 && HR.state.mode === 'flight') {
      if (sec > SV.tier) say('Du är i ' + TIERS[sec].name + '. Sektorn är inte upplåst för din pilotnivå än (nivå ' + TIERS[sec].lvl + '). Flyg gärna runt, men expeditioner och sektorbonus här kommer senare.', { tone: 'warn', key: 'loop-locked-' + sec });
      else if (sec > 0) say('Välkommen till ' + TIERS[sec].name + '. Här ger aktiviteter ×' + String(TIER_MUL[sec]).replace('.', ',') + ' XP.', { tone: 'info', key: 'loop-in-' + sec });
    } }
    lockScanT -= 0.2; if (lockScanT <= 0) { lockScanT = 2; scanLocks(); }
    if (!SV.board.length || SV.board.some(function (b) { return !b; })) fillBoard();
    saveT -= 0.2; if (saveT <= 0) { saveT = 3; if (dirty) persist(); }
  }
  var fishOn = false;

  // ------------------------------------------------------------------ API + register
  HR.loop = {
    active: function () { return ACTIVE; },
    level: function () { return SV ? SV.lvl : 1; },
    xp: function () { return SV ? xpInfo() : { total: 0, into: 0, need: need(1), level: 1 }; },
    tier: function () { return SV ? SV.tier : 0; },
    sector: function () { return sectorNow(); },
    tiers: function () { return TIERS.map(function (t, i) { return { id: t.id, name: t.name, level: t.lvl, unlocked: !!SV && i <= SV.tier }; }); },
    board: function () { return SV ? JSON.parse(JSON.stringify(SV.board)) : []; },
    claim: function (i) { if (!ACTIVE) return false; var r = claim(i); renderSheet(); return r; },
    reroll: function (i) { if (!ACTIVE) return false; var r = reroll(i); renderSheet(); return r; },
    upgrades: function () { return UPG.map(function (u) { var s = SV ? upgState(u.id) : {}; return { id: u.id, name: u.name, level: SV ? lv(u.id) : 0, max: 3, ok: !!s.ok, why: s.why || '', effect: u.fx(SV ? lv(u.id) : 0) }; }); },
    buy: function (id) { if (!ACTIVE || !UPG_BY[id]) return false; var r = buy(id); renderSheet(); return r; },
    scan: function () { return ACTIVE ? scan() : null; },
    addXP: function (n, why) { return addXP(+n, why || 'extern'); },
    open: open, close: close, isOpen: isOpen,
    state: function () { return SV ? JSON.parse(JSON.stringify(SV)) : null; },
    _speedFactor: function () { return speedFactor; }
  };

  HR.register({
    id: 'loop',
    init: function () {
      ACTIVE = HR.gameMode !== 'fritt';
      if (!ACTIVE) return;
      SV = load();
      var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
      wrapShipStats();
      wire();
      buildCard(); buildLocks();
      window.addEventListener('keydown', onKey, true);
      HR.bus.on('ready', function () { if (!ACTIVE) return; tryMenu(); applyUpgrades(true); });
      HR.bus.on('start', function () {
        if (!ACTIVE) return; tryMenu();
        setTimeout(function () { try { retro(); checkUnlock(true); fillBoard(); uiDirty = true; persist(); } catch (e) { fail('retro', e); } }, 600);
      });
      HR.bus.on('xr:start', tryMenu);
      tryMenu();
      window.addEventListener('pagehide', function () { if (dirty) persist(); });
      document.addEventListener('visibilitychange', function () { if (document.hidden && dirty) persist(); });
    },
    update: function (dt) { try { update(dt); } catch (e) { fail('update', e); } }
  });
})();
