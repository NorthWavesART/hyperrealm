/* Hyperrealm — inventory.js  (modul-id 'inventory')
   Råvaror, ritningar, byggkö och registret över allt spelaren har byggt. Panelen "Bygg" (Verkstad).
   Skapar HR.inv, HR.build och HR.units REDAN NÄR FILEN LADDAS (inte i init), så senare moduler kan
   använda dem i sin init. Håller bara DATA: 3D-objekt för enheter görs av andra moduler som lyssnar
   på händelserna nedan och läser HR.units.list() vid 'ready'.
   Data: HR.data.tech (data/tech.js). Saknas den är alla listor tomma och inget kastar.

   ================================ API ================================
   HR.inv
     count(id) -> n                     add(id, n, {silent, force}) -> ÖVERSKOTT som inte fick plats (0 = allt fick plats)
     take(id, n) -> bool (allt eller inget)   takeAll({id:n}) -> bool   has({id:n}) -> bool   all() -> {id:n} (kopia)
     capacity() -> lastgräns i kg   used()   free()      Bara resurser med unit 'kg' tar plats; krediter,
                                        datakärnor, kristaller, antimateria m.m. är viktlösa och har ingen gräns.
     hasItem(looseId) -> bool   giveItem(id, {silent}) -> bool (ny?)   items() -> [ritnings-id]
       Föremål = verktygsritningar (kategori 'tool') som byggts/getts. Godtar ritnings-id ('gruvlaser'), hela ord
       ur id:t, och engelska alias: 'translator' 'plasma-blade'/'blade' 'mining-laser'/'laser' 'scanner'
       'jetpack' 'fabricator' (även med prefixet 'tool:'/'item:').
     resources() -> [{id,name,unit,color,...}]   name(id) -> svenskt namn   reset()
   HR.build
     blueprints() -> [bp]   byCategory(cat) -> [bp]   get(id) -> bp|null   categories() -> [{id,name}]
     owns(id) -> bool        ritningen är känd (startritning, tilldelad med grant, eller kraven uppfyllda)
     grant(id, {silent}) -> bool (ny?)   lär ut en ritning; ADA säger det en gång. En tilldelad ritning
                             räknas som upplåst: `requires` hoppas över (kostnaden gäller fortfarande).
     available(id) -> { ok, missingCost:{id:n}, missingReq:[svenska strängar], reason:'' }
     make(id, {instant, free}) -> { ok:true, job } | { ok:true, instant:true, unit } | { ok:false, reason, missingCost, missingReq }
                             tar kostnaden direkt; högst 3 jobb i kö, ett byggs åt gången.
     give(id) -> unit|true|null   färdig sak utan kostnad och krav (gåvor, belöningar)
     cancel(jobIndex) -> bool (full återbetalning)   jobs() -> [{id, t(0..1), seconds, left}]
     builtCount(id) -> n   modules() -> {id:n}
     shipStats() -> {stat: summa över installerade moduler}
     bonus(stat) -> summa av stat över ägda verktyg + moduler + levande enheter (t.ex. 'tunerBonus', 'fleetSize')
     rate() -> byggfartens faktor just nu (bänk x2, bästa stats.buildSpeed)
     unlock(req)             markera ett krav som uppfyllt, t.ex. unlock('visit:city'), unlock('mission:svarmens-regler')
     check(req) -> { ok, text }   pröva en enskild kravsträng
     atWorkbench  (bool, sätts av skeppsmodulen)  true = byggen går dubbelt så fort
     open(categoryId | 'units')   öppna panelen
   HR.units
     list() -> [unit]  (den levande arrayen: ändra inte fälten direkt, använd metoderna)
       unit = { uid, bp, category, role, name, stats, look, command, target, alive, builtAt }
     byCategory(cat)   count(bpId?) (för verktyg/moduler: 1 om ägd)   get(uid)
     command(uidOrList, commandId, target) -> antal enheter som fick ordern (0 = ogiltig order för rollen)
     commandsFor(unit) -> [{id,name,desc,roles}]   remove(uid) -> bool   scrap(uid) -> bool (tar bort, ger 50 % tillbaka)
     rename(uid, name)   setAlive(uid, bool)   formation() -> id   formation(id) -> sätter   formations()
     incomePerMin() -> {resId: n}   aktuell gruvinkomst

   ============================== HÄNDELSER ==============================
   'inv' {id, count, delta}        'inv:item' {id, blueprint}   'inv:full' {id, overflow}
   'build:queued' {id, index}      'build:progress' {id, t, index}   'build:made' {id, unit|null, blueprint, category}
   'build:cancel' {id}             'build:grant' {id}       'build:ship' {stats}   (moduler installerade/ändrade)
   'unit:added' {unit}             'unit:removed' {unit, reason:'removed'|'scrap'}  'unit:command' {units, command, target}
   'unit:changed' {unit}           'units:formation' {id}
   Sänder också 'gift' {kind:'tuner-range'|'hyper-sight', source:'build'} när något med stats.tunerBonus/hyperBonus
   byggs (och med restored:true vid 'ready').
   Lyssnar: 'place:enter' {place} (place.id och place.tags sparas som 'visit:<...>'), 'contact', 'discover', 'rep', 'flag'.

   ============================ SPARAS (HR.save) ============================
   'inv' = { v, res, known, built, items, modules, jobs, units, seq, uid, form, flags, seen, met, said, last }

   =========================== TOLKNING AV DATA ===========================
   requires (alla måste gälla; en inre array = något av dem):
     '<ritnings-id>'      minst en byggd (verktyg/moduler: ägd; start.units räknas)      'item:<id>'  HR.inv.hasItem
     'contact:<art>'      HR.aliens.status(art) === 'contacted'
     'rep:<fraktion>:<n>' HR.rep.get(fraktion) >= n (kort-id:n via HR.rep, reserv HR_DATA.beings.aliases)
     'visit:<tagg>'       en besökt plats har taggen i place.tags, eller dess id innehåller taggen
     'mission:<id>'       HR.quests.state(id) === 'done' eller uppdraget avklarat i HR.story; annars 10 upptäckter
     'discover:<id>'      finns i HR.state.discoveries      'units:<n>' / 'built:<id>:<n>'
     Varje kravsträng kan också uppfyllas med HR.build.unlock(sträng) eller en flagga med samma namn i HR.flags.
   stats på moduler: cargo (+lastgräns), speedBonus/speed (HR.player.speedMul), boostBonus (HR.player.boostMul),
     tunerBonus, hyperBonus (gåvohändelser), övrigt summeras i shipStats().
   stats på enheter: cargo (+lastgräns), mineRate (enheter per MINUT när ordern är 'mine' och rollen är
     miner/harvester; delas lika över de vanliga råvarorna (rarity 1), eller går helt till unit.target om det är
     ett resurs-id eller {resource:id}), buildSpeed (snabbare byggen). growPerMin/swarmSize lämnas åt andra moduler.
   ======================================================================== */
(function () {
  'use strict';
  var HR = window.HR; if (!HR) return;
  var U = HR.util, el = HR.ui.el;
  var SAVE = 'inv', MAX_JOBS = 3, AWAY_MAX = 1800;
  function fail(w, e) { if (HR.fail) HR.fail('inventory:' + w, e); }

  // ------------------------------------------------------------------ data (tolerant inläsning)
  var TECH = (HR.data && HR.data.tech) || (window.HR_DATA && window.HR_DATA.tech) || {};
  function listOf(x) {
    if (!x) return [];
    if (Array.isArray(x)) return x.filter(function (o) { return o != null; }).map(function (o) { return typeof o === 'object' ? o : { id: String(o), name: String(o) }; });
    if (typeof x === 'object') return Object.keys(x).map(function (k) {
      var o = x[k]; if (o && typeof o === 'object') { if (o.id == null) { var c = {}; for (var p in o) c[p] = o[p]; c.id = k; return c; } return o; }
      return { id: k, name: String(o), count: +o || 1 };
    });
    return [];
  }
  var CAT_NAMES = { tool: 'Verktyg', module: 'Moduler', drone: 'Drönare', robot: 'Robotar', swarm: 'Svärmar', ship: 'Skepp', fleet: 'Flotta', alien: 'Alienteknik' };
  var RES = listOf(TECH.resources), RESI = {}, BP = listOf(TECH.blueprints).filter(function (b) { return b && b.id; }), BPI = {},
    CATS = listOf(TECH.categories), CMDS = listOf(TECH.unitCommands), CMDI = {}, FORMS = listOf(TECH.formations), FN = TECH.fn || {};
  RES.forEach(function (r) { RESI[r.id] = r; });
  BP.forEach(function (b) { BPI[b.id] = b; });
  if (!CATS.length) { var seenCat = {}; BP.forEach(function (b) { if (b.category && !seenCat[b.category]) { seenCat[b.category] = 1; CATS.push({ id: b.category, name: CAT_NAMES[b.category] || cap(b.category) }); } }); }
  if (!CMDS.length && BP.length) CMDS = [
    { id: 'follow', name: 'Följ mig', desc: 'Enheten håller sig nära dig.' },
    { id: 'mine', name: 'Bryt', roles: ['miner', 'harvester'], desc: 'Enheten bryter råvaror och lämnar dem i lastrummet.' },
    { id: 'scan', name: 'Skanna', roles: ['scout', 'science', 'relay'], desc: 'Enheten söker av omgivningen.' },
    { id: 'guard', name: 'Vakta', desc: 'Enheten skyddar platsen.' }, { id: 'recall', name: 'Kalla hem', desc: 'Enheten återvänder till skeppet.' }];
  CMDS.forEach(function (c) { CMDI[c.id] = c; });
  function cap(s) { s = String(s == null ? '' : s).replace(/[-_]/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); }
  function isTool(b) { return !!b && /^tools?$/.test(String(b.category)); }
  function isModule(b) { return !!b && /^(ship-)?modules?$/.test(String(b.category)); }
  function isUnitBp(b) { return !!b && !isTool(b) && !isModule(b); }
  function maxOf(b) { return b.max != null ? +b.max : (b.unique || isTool(b) || isModule(b)) ? 1 : Infinity; }
  function costOf(b) {
    if (b._cost) return b._cost; var c = {}, x = b.cost;
    if (Array.isArray(x)) x.forEach(function (o) { if (Array.isArray(o)) c[o[0]] = +o[1] || 0; else if (o && o.id) c[o.id] = +(o.n != null ? o.n : o.count != null ? o.count : o.amount) || 0; });
    else if (x && typeof x === 'object') for (var k in x) if (+x[k] > 0) c[k] = +x[k];
    try { Object.defineProperty(b, '_cost', { value: c, enumerable: false }); } catch (e) {}
    return c;
  }
  function resName(id) { var r = RESI[id]; return r ? (r.name || id) : cap(id); }
  function resShort(id) { var r = RESI[id]; if (!r) return cap(id); if (r.short) return r.short; var n = String(r.name || id).replace(/\s*\(.*\)\s*/, ''); return n.length > 16 ? n.split(' ')[0] : n; }
  function resColor(id) { var r = RESI[id]; return css(r && r.color, '#9fb3c8'); }
  function weightless(id) { var r = RESI[id]; if (!r) return true; return r.weightless === true || r.cargo === false || r.weight === 0 || (r.unit != null && r.unit !== 'kg'); }
  function css(c, def) {
    if (c == null) return def || '#ffb347';
    if (typeof c === 'number') return '#' + ('000000' + (c >>> 0).toString(16)).slice(-6);
    if (Array.isArray(c)) { var m = (c[0] <= 1 && c[1] <= 1 && c[2] <= 1) ? 255 : 1; return 'rgb(' + Math.round(c[0] * m) + ',' + Math.round(c[1] * m) + ',' + Math.round(c[2] * m) + ')'; }
    return String(c);
  }
  function num(n) { n = Math.floor(n + 1e-6); return n >= 10000 ? U.fmtNum(n / 1000, 1) + 'k' : String(n); }
  function secs(s) { s = Math.max(0, Math.ceil(s)); return s >= 60 ? Math.floor(s / 60) + ' min' + (s % 60 ? ' ' + (s % 60) + ' s' : '') : s + ' s'; }

  // engelska lösa verktygs-id:n -> verklig ritning (andra moduler frågar med dem)
  var ALIAS = {};
  (function () {
    var want = { translator: /overs|övers|translat/, 'plasma-blade': /klinga|blade/, blade: /klinga|blade/, 'energy-blade': /klinga|blade/, 'mining-laser': /gruvlaser|mining/, laser: /gruvlaser|laser/,
      scanner: /skanner|scanner/, jetpack: /jetpack|jet/, fabricator: /fabrikat|fabricat/ };
    for (var k in want) for (var i = 0; i < BP.length; i++) if (isTool(BP[i]) && want[k].test((BP[i].id + ' ' + (BP[i].name || '')).toLowerCase())) { ALIAS[k] = BP[i].id; break; }
  })();

  // ------------------------------------------------------------------ tillstånd
  var S = { v: 1, res: {}, known: {}, built: {}, items: {}, modules: {}, jobs: [], units: [], seq: {}, uid: 1, form: null, flags: {}, seen: {}, met: {}, said: {}, last: 0 };
  var units = [], dirty = false, capCache = -1, usedCache = -1, shipStatsCache = null, speedFactor = 1, boostFactor = 1, awayNote = null;
  var START = TECH.start || {};
  function startRes() { var s = START.resources || START.inventory || START.res; if (s) return s; var o = {}; for (var k in START) if (typeof START[k] === 'number' && k !== 'capacity' && k !== 'cargo') o[k] = START[k]; return o; }
  var BASE_CAP = +(START.capacity || START.cargo || (TECH.balance && TECH.balance.baseCargo) || 0) || 500;

  function fresh() {
    S.res = {}; S.known = {}; S.built = {}; S.items = {}; S.modules = {}; S.jobs = []; S.units = []; S.seq = {}; S.uid = 1;
    S.form = FORMS[0] ? FORMS[0].id : null; S.flags = {}; S.seen = {}; S.met = {}; S.said = {}; S.last = Date.now(); units.length = 0;
    var sr = startRes(); for (var k in sr) if (+sr[k] > 0) S.res[k] = +sr[k];
    listOf(START.blueprints).forEach(function (b) { if (BPI[b.id]) S.known[b.id] = 1; });
    listOf(START.items || START.tools).concat(listOf(START.modules), listOf(START.units)).forEach(function (o) {
      var b = BPI[o.id] || BPI[o.bp]; if (!b) { if (o.id) S.items[o.id] = 1; return; }
      var n = Math.max(1, Math.min(50, +o.count || +o.n || 1)); S.known[b.id] = 1;
      if (isTool(b)) { S.items[b.id] = 1; S.built[b.id] = 1; }
      else if (isModule(b)) { S.modules[b.id] = 1; S.built[b.id] = 1; }
      else while (n-- > 0) { S.built[b.id] = (S.built[b.id] || 0) + 1; units.push(newUnit(b)); }
    });
  }
  function hydrate(u) {     // sparad enhet -> full enhet (stats/look hämtas färskt ur ritningen)
    var bp = BPI[u.bp]; if (!bp) return null;
    return { uid: u.uid, bp: bp.id, category: bp.category, role: bp.role || bp.category, name: u.name || bp.name, stats: copy(bp.stats), look: copy(bp.look),
      command: u.command || 'follow', target: u.target == null ? null : u.target, alive: u.alive !== false, builtAt: u.builtAt || 0 };
  }
  function copy(o) { var c = {}; if (o) for (var k in o) c[k] = o[k]; return c; }
  function load() {
    var sv = null; try { sv = HR.save.get(SAVE, null); } catch (e) {}
    if (!sv || typeof sv !== 'object' || sv.v !== 1) { fresh(); return; }
    ['res', 'known', 'built', 'items', 'modules', 'seq', 'flags', 'seen', 'met', 'said'].forEach(function (k) { S[k] = (sv[k] && typeof sv[k] === 'object' && !Array.isArray(sv[k])) ? sv[k] : {}; });
    S.uid = +sv.uid || 1; S.form = sv.form || (FORMS[0] ? FORMS[0].id : null); S.last = +sv.last || Date.now();
    S.jobs = (Array.isArray(sv.jobs) ? sv.jobs : []).filter(function (j) { return j && BPI[j.id] && j.dur >= 0; }).slice(0, MAX_JOBS);
    units.length = 0; (Array.isArray(sv.units) ? sv.units : []).forEach(function (u) { var h = u && hydrate(u); if (h) { units.push(h); if (h.uid >= S.uid) S.uid = h.uid + 1; } });
    for (var k in S.res) if (!(S.res[k] > 0)) delete S.res[k];
  }
  function persist() {
    dirty = false; S.last = Date.now();
    S.units = units.map(function (u) { var t = u.target; if (t && typeof t === 'object') { try { t = JSON.parse(JSON.stringify(t)); } catch (e) { t = null; } } return { uid: u.uid, bp: u.bp, name: u.name, command: u.command, target: t, alive: u.alive, builtAt: u.builtAt }; });
    HR.save.set(SAVE, S);
  }
  function touch() { dirty = true; capCache = usedCache = -1; }
  function emit(e, p) { HR.bus.emit(e, p); }

  // ------------------------------------------------------------------ HR.inv
  function count(id) { return S.res[id] || 0; }
  function used() { if (usedCache >= 0) return usedCache; var n = 0; for (var k in S.res) if (!weightless(k)) n += S.res[k]; return (usedCache = n); }
  function capacity() {
    if (capCache >= 0) return capCache; var c = BASE_CAP, k, i;
    for (k in S.modules) { var b = BPI[k]; if (b && b.stats && +b.stats.cargo) c += +b.stats.cargo * S.modules[k]; }
    for (i = 0; i < units.length; i++) if (units[i].alive && +units[i].stats.cargo) c += +units[i].stats.cargo;
    return (capCache = c);
  }
  function add(id, n, o) {
    n = +n; if (!id || !(n > 0)) return 0; o = o || {};
    var fit = n, over = 0;
    if (!o.force && !weightless(id)) { fit = Math.min(n, Math.max(0, capacity() - used())); over = n - fit; }
    if (fit > 0) { S.res[id] = count(id) + fit; touch(); emit('inv', { id: id, count: S.res[id], delta: fit }); if (!o.silent) gain(id, fit); uiDirty(1); }
    if (over > 0) {
      emit('inv:full', { id: id, overflow: over });
      if (!o.silent) HR.say('Lastrummet är fullt, så ' + num(Math.max(1, over)) + ' ' + resName(id).toLowerCase() + ' fick lämnas kvar. Bygg något av det du har, eller modulen Utökat lastrum i Bygg.', { tone: 'warn', key: 'inv-full', cooldown: 180 });
    }
    return over;
  }
  function take(id, n) {
    n = +n; if (!(n > 0)) return true; if (count(id) + 1e-9 < n) return false;
    S.res[id] = count(id) - n; if (S.res[id] < 1e-9) delete S.res[id]; touch(); emit('inv', { id: id, count: count(id), delta: -n }); uiDirty(1); return true;
  }
  function has(map) { for (var k in map) if (count(k) + 1e-9 < +map[k]) return false; return true; }
  function takeAll(map) { if (!map || !has(map)) return false; for (var k in map) take(k, +map[k]); return true; }
  function itemKey(q) { return String(q == null ? '' : q).toLowerCase().replace(/^(tool|item)[:\/]/, ''); }
  function hasItem(q) {
    q = itemKey(q); if (!q) return false; if (S.items[q]) return true;
    if (ALIAS[q]) return !!S.items[ALIAS[q]];
    var qt = q.split(/[-_:.\s]+/);
    for (var id in S.items) {
      var it = id.toLowerCase().split(/[-_:.\s]+/);
      for (var a = 0; a + qt.length <= it.length; a++) { var ok = true; for (var b = 0; b < qt.length; b++) if (it[a + b] !== qt[b]) { ok = false; break; } if (ok) return true; }
    }
    return false;
  }
  function resolveTool(q) {           // löst id -> verktygsritning, om det finns en
    q = itemKey(q); if (BPI[q] && isTool(BPI[q])) return BPI[q];
    if (ALIAS[q]) return BPI[ALIAS[q]];
    var hit = null; BP.forEach(function (b) { if (hit || !isTool(b)) return; var id = b.id.toLowerCase(); if (id.slice(-q.length - 1) === '-' + q || id.slice(0, q.length + 1) === q + '-') hit = b; });
    return hit;
  }
  function giveItem(q, o) {
    var bp = resolveTool(q), id = bp ? bp.id : itemKey(q); if (!id || S.items[id]) return false;
    S.items[id] = 1; if (bp) { S.known[id] = S.known[id] || 1; S.built[id] = Math.max(1, S.built[id] || 0); }
    touch(); emit('inv:item', { id: id, blueprint: bp || null }); uiDirty(7);
    if (!(o && o.silent)) HR.ui.toast('Nytt verktyg: ' + (bp ? bp.name : cap(id)), 'ok');
    return true;
  }
  HR.inv = {
    count: count, add: add, take: take, takeAll: takeAll, has: has, all: function () { return copy(S.res); },
    capacity: capacity, used: used, free: function () { return Math.max(0, capacity() - used()); },
    hasItem: hasItem, giveItem: giveItem, items: function () { return Object.keys(S.items); },
    resources: function () { return RES.slice(); }, name: resName,
    reset: function () { fresh(); applyShip(false); touch(); persist(); uiDirty(7); }
  };

  // ------------------------------------------------------------------ krav
  function flag(k) {
    if (S.flags[k]) return true; var F = HR.flags; if (!F) return false;
    try { if (typeof F.get === 'function') return !!F.get(k); if (typeof F.has === 'function') return !!F.has(k); return !!F[k]; } catch (e) { return false; }
  }
  function findName(root, id) {
    if (!root || typeof root !== 'object') return null;
    for (var k in root) { var v = root[k]; if (!v || typeof v !== 'object') continue;
      if (Array.isArray(v)) { for (var i = 0; i < v.length; i++) if (v[i] && v[i].id === id && v[i].name) return v[i].name; }
      else if (v[id] && v[id].name) return v[id].name; else if (v.id === id && v.name) return v.name; }
    return null;
  }
  function speciesName(id) {
    var a = HR.aliens && HR.aliens.species; if (a) for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i].name;
    return findName({ c: HR.data.civs && (HR.data.civs.species || HR.data.civs) }, id) || findName(HR.data.beings, id) || cap(id);
  }
  function aliasOf(f) { var A = HR.data.beings && HR.data.beings.aliases; return (A && A[f]) || f; }
  function repOf(f) {
    var v = 0, R = HR.rep; if (!R || !R.get) return 0;
    try { v = +R.get(f) || 0; var a = aliasOf(f); if (a !== f) v = Math.max(v, +R.get(a) || 0); } catch (e) {}
    return v;
  }
  function factionName(id) {
    var R = HR.rep; try { if (R && R.info) { var n = R.info(id); if (n && n.name) return n.name; } } catch (e) {}
    var a = aliasOf(id); return findName(HR.data.beings, a) || findName({ f: TECH.factions }, a) || cap(a);
  }
  var TAG_NAMES = { city: 'en stad', ice: 'en isvärld', hyper: 'hyperrealmen', rocky: 'en stenvärld', desert: 'en ökenvärld', gas: 'en gasjätte', asteroid: 'en asteroid', station: 'en rymdstation', alien: 'en främmande bosättning', blackhole: 'ett svart hål' };
  function tagName(tag) { var p = HR.places && HR.places.get && HR.places.get(tag); return (p && p.name) || TAG_NAMES[tag] || cap(tag); }
  function visited(tag) {
    if (S.flags['visit:' + tag]) return true;
    for (var k in S.flags) if (k.lastIndexOf('visit:', 0) === 0 && k.indexOf(tag, 6) >= 0) return true;
    if (tag === 'hyper' && HR.state.discoveries) for (var d in HR.state.discoveries) if (d.lastIndexOf('hyper:', 0) === 0) return true;
    return false;
  }
  function discCount() { var n = 0, d = HR.state && HR.state.discoveries; if (d) for (var k in d) n++; return n; }
  function missionState(id) {
    try { if (HR.quests && HR.quests.state) { var q = HR.quests.state(id); if (q === 'done') return OK; if (q === 'active') { var g = HR.quests.get && HR.quests.get(id); return { ok: false, text: 'Kräver uppdraget ”' + ((g && g.title) || cap(id)) + '”' }; } } } catch (e) {}
    var st = HR.story;
    try {
      if (st && st.missions && st.current) for (var i = 0; i < st.missions.length; i++) if (st.missions[i].id === id) {
        var c = st.current(); return { ok: c.kind === 'free' || (c.kind !== 'tutorial' && c.index > i), text: 'Kräver uppdraget ”' + st.missions[i].title + '”' };
      }
    } catch (e) {}
    return { ok: discCount() >= 10, text: 'Kräver uppdraget ”' + cap(id) + '” eller 10 upptäckter i loggen (du har ' + discCount() + ')' };
  }
  var OK = { ok: true, text: '' };
  function check(r) {
    if (Array.isArray(r)) { var texts = []; for (var i = 0; i < r.length; i++) { var c = check(r[i]); if (c.ok) return OK; texts.push(c.text.replace(/^Kräver /, '')); } return r.length ? { ok: false, text: 'Kräver ' + texts.join(' eller ') } : OK; }
    if (typeof r !== 'string' || !r) return OK;
    if (flag(r)) return OK;
    var p = r.split(':'), k = p.length > 1 ? p[0] : '', v = p.slice(1).join(':'), b;
    if (!k) {
      b = BPI[r];
      if (b) return { ok: (isTool(b) ? !!S.items[b.id] : isModule(b) ? !!S.modules[b.id] : (S.built[b.id] || 0) > 0), text: 'Kräver att du har byggt ' + b.name };
      return { ok: hasItem(r), text: 'Kräver ' + cap(r) };
    }
    switch (k) {
      case 'contact': { var st = null; try { st = HR.aliens && HR.aliens.status && HR.aliens.status(v); } catch (e) {} return { ok: st === 'contacted', text: 'Kräver kontakt med ' + speciesName(v) }; }
      case 'rep': { var n = +p[p.length - 1] || 0, f = p.slice(1, p.length - 1).join(':') || v, have = repOf(f); return { ok: have >= n, text: 'Kräver anseende ' + n + ' hos ' + factionName(f) + ' (du har ' + Math.floor(have) + ')' }; }
      case 'visit': return { ok: visited(v), text: 'Kräver att du har besökt ' + tagName(v) };
      case 'mission': case 'quest': return missionState(v);
      case 'item': case 'tool': return { ok: hasItem(v), text: 'Kräver verktyget ' + ((resolveTool(v) || {}).name || cap(v)) };
      case 'discover': case 'disc': return { ok: !!(HR.state.discoveries && HR.state.discoveries[v]), text: 'Kräver upptäckten ' + v };
      case 'units': return { ok: units.length >= (+v || 1), text: 'Kräver ' + (+v || 1) + ' byggda enheter' };
      case 'built': { b = BPI[p[1]]; var need = +p[2] || 1; return { ok: (S.built[p[1]] || 0) >= need, text: 'Kräver ' + need + ' byggda ' + (b ? b.name : cap(p[1])) }; }
    }
    return { ok: false, text: 'Kräver ' + cap(v) + ' (' + k + ')' };
  }
  function reqsOf(b) { var r = b.requires; return r == null ? [] : Array.isArray(r) ? r : [r]; }
  function reqMissing(b) { var out = [], r = reqsOf(b); for (var i = 0; i < r.length; i++) { var c = check(r[i]); if (!c.ok) out.push(c.text); } return out; }
  function needsGrant(b) { return !!(b.secret || b.hidden || b.grantOnly || b.granted === false); }

  // ------------------------------------------------------------------ HR.build
  function owns(id) { var b = BPI[id]; if (!b) return false; if (S.known[id]) return true; return !needsGrant(b) && reqMissing(b).length === 0; }
  function grant(id, o) {
    var b = BPI[id]; if (!b || S.known[id] === 2) return false;
    S.known[id] = 2; touch(); uiDirty(6); emit('build:grant', { id: id });
    if (!(o && o.silent)) { HR.say('Ny ritning i verkstaden: ' + b.name + '. Öppna Bygg för att se vad den kostar.', { tone: 'ok', key: 'inv-grant-' + id }); alertDock(); }
    return true;
  }
  function queued(id) { var n = 0; for (var i = 0; i < S.jobs.length; i++) if (S.jobs[i].id === id) n++; return n; }
  function have(b) { return isTool(b) ? (S.items[b.id] ? 1 : 0) : isModule(b) ? (S.modules[b.id] || 0) : unitCountBp(b.id); }
  function available(id) {
    var b = BPI[id], out = { ok: false, missingCost: {}, missingReq: [], reason: '' };
    if (!b) { out.reason = 'Okänd ritning'; out.missingReq.push('Okänd ritning: ' + id); return out; }
    if (S.known[id] !== 2) out.missingReq = reqMissing(b);
    if (needsGrant(b) && !S.known[id]) out.missingReq.unshift(b.unlockHint || 'Ritningen måste du få av någon som kan tekniken');
    var c = costOf(b), short = [], kg = 0;
    for (var k in c) { if (!weightless(k)) kg += c[k]; var miss = c[k] - count(k); if (miss > 1e-9) { out.missingCost[k] = Math.ceil(miss - 1e-9); short.push(out.missingCost[k] + ' ' + resName(k).toLowerCase()); } }
    if (have(b) + queued(id) >= maxOf(b)) out.reason = queued(id) ? 'Byggs redan' : isTool(b) ? 'Du har redan det här verktyget' : isModule(b) ? 'Redan installerad på skeppet' : 'Du kan inte ha fler av den här';
    else if (out.missingReq.length) out.reason = out.missingReq[0];
    else if (short.length) out.reason = kg > capacity() ? 'Kräver ' + num(kg) + ' kg råvaror men lastrummet rymmer ' + num(capacity()) + ' kg – bygg mer lastutrymme först' : 'Saknar ' + short.join(', ');
    out.ok = !out.reason; return out;
  }
  function bpSeconds(b) { return Math.max(0, +b.buildSeconds || 0); }
  function eachOwned(fn) {     // fn(stats, antal) för ägda verktyg, moduler och levande enheter
    var k, b, i; for (k in S.items) { b = BPI[k]; if (b && b.stats) fn(b.stats, 1); }
    for (k in S.modules) { b = BPI[k]; if (b && b.stats) fn(b.stats, S.modules[k]); }
    for (i = 0; i < units.length; i++) if (units[i].alive) fn(units[i].stats, 1);
  }
  function bonus(stat) { var s = 0; eachOwned(function (st, n) { if (typeof st[stat] === 'number') s += st[stat] * n; }); return s; }
  var rateCache = 0;
  function buildSpeed() { if (rateCache) return rateCache; var m = 1; eachOwned(function (st) { if (+st.buildSpeed > m) m = +st.buildSpeed; }); return (rateCache = m); }
  function rate() { return (HR.build.atWorkbench ? 2 : 1) * buildSpeed(); }
  function make(id, o) {
    o = o || {}; var b = BPI[id], a = available(id);
    if (o.free && b && !a.ok && !a.missingReq.length && have(b) + queued(id) < maxOf(b)) { a.ok = true; a.reason = ''; a.missingCost = {}; }
    if (!a.ok) return a;
    if (!o.instant && bpSeconds(b) > 0 && S.jobs.length >= MAX_JOBS) { a.ok = false; a.reason = 'Byggkön är full (högst ' + MAX_JOBS + ' jobb)'; return a; }
    var c = o.free ? {} : costOf(b);
    if (!takeAll(c)) { a.ok = false; a.reason = 'Saknar råvaror'; return a; }
    if (o.instant || bpSeconds(b) <= 0) return { ok: true, instant: true, unit: complete(b) };
    var job = { id: id, dur: bpSeconds(b), done: 0, cost: copy(c) };
    S.jobs.push(job); touch(); uiDirty(7); emit('build:queued', { id: id, index: S.jobs.length - 1 });
    return { ok: true, job: jobView(job) };
  }
  function jobView(j) { return { id: j.id, t: j.dur > 0 ? Math.min(1, j.done / j.dur) : 1, seconds: j.dur, left: Math.max(0, j.dur - j.done) }; }
  function cancel(i) {
    var j = S.jobs[i]; if (!j) return false; S.jobs.splice(i, 1);
    for (var k in j.cost) add(k, j.cost[k], { silent: true, force: true });
    touch(); uiDirty(7); emit('build:cancel', { id: j.id }); return true;
  }
  function complete(b) {
    var unit = null; S.built[b.id] = (S.built[b.id] || 0) + 1; if (!S.known[b.id]) S.known[b.id] = 1;
    if (isTool(b)) { if (!S.items[b.id]) { S.items[b.id] = 1; touch(); emit('inv:item', { id: b.id, blueprint: b }); } }
    else if (isModule(b)) { S.modules[b.id] = (S.modules[b.id] || 0) + 1; }
    else { unit = newUnit(b); units.push(unit); touch(); emit('unit:added', { unit: unit }); }
    touch(); rateCache = 0; uiDirty(7); applyShip(false, b);
    emit('build:made', { id: b.id, unit: unit, blueprint: b, category: b.category });
    try { HR.discover('tech:' + b.id, { title: b.name, text: (b.desc || '') + (b.basis ? ' Bakgrund: ' + b.basis : ''), kind: 'tech', real: b.real === undefined ? false : b.real, points: 5 }); } catch (e) {}
    if (!S.said.first) {
      S.said.first = 1;
      HR.say(unit ? 'Första bygget klart: ' + unit.name + '. Ge den en order under Mina enheter i Bygg, till exempel att följa dig eller skanna.'
        : 'Första bygget klart: ' + b.name + '. ' + (isTool(b) ? 'Verktyget finns nu alltid med dig.' : 'Modulen är installerad på skeppet och verkar direkt.'), { tone: 'ok', key: 'inv-first-build' });
    } else HR.ui.toast('Klart: ' + (unit ? unit.name : b.name), 'ok');
    unlockT = 0; persist(); return unit || true;
  }
  function give(id) { var b = BPI[id]; if (!b) return null; if (have(b) >= maxOf(b)) return null; return complete(b); }
  function shipStats() {
    if (shipStatsCache) return shipStatsCache; var s = {};
    for (var k in S.modules) { var b = BPI[k]; if (!b || !b.stats) continue; for (var q in b.stats) { var v = b.stats[q]; if (typeof v === 'number') s[q] = (s[q] || 0) + v * S.modules[k]; else if (s[q] === undefined) s[q] = v; } }
    return (shipStatsCache = s);
  }
  function speedMulOf(v) { v = +v; if (!(v > 0)) return 1; return v > 3 ? 1 + v / 100 : v >= 1 ? v : 1 + v; }
  function applyShip(restored, newBp) {
    shipStatsCache = null; capCache = -1; var f = 1, bf = 1, k;
    for (k in S.modules) { var b = BPI[k]; if (!b || !b.stats) continue; var n = S.modules[k]; if (b.stats.speed != null) f *= speedMulOf(b.stats.speed); if (+b.stats.speedBonus) f *= 1 + b.stats.speedBonus * n; if (+b.stats.boostBonus) bf *= 1 + b.stats.boostBonus * n; }
    try {
      var P = HR.player;
      if (P && P.speedMul > 0) { P.speedMul = P.speedMul / speedFactor * f; speedFactor = f; }
      if (P && P.boostMul > 0) { P.boostMul = P.boostMul / boostFactor * bf; boostFactor = bf; }
    } catch (e) {}
    var ns = newBp && newBp.stats;
    if (restored ? bonus('tunerBonus') > 0 : (ns && +ns.tunerBonus > 0)) emit('gift', { kind: 'tuner-range', source: 'build', restored: !!restored });
    if (restored ? bonus('hyperBonus') > 0 : (ns && +ns.hyperBonus > 0)) emit('gift', { kind: 'hyper-sight', source: 'build', restored: !!restored });
    if (restored || !newBp || isModule(newBp)) emit('build:ship', { stats: shipStats() });
  }
  HR.build = {
    atWorkbench: false,
    blueprints: function () { return BP.slice(); }, byCategory: function (c) { return BP.filter(function (b) { return b.category === c; }); },
    get: function (id) { return BPI[id] || null; }, categories: function () { return CATS.slice(); },
    owns: owns, grant: grant, available: available, make: make, give: give, cancel: cancel,
    jobs: function () { return S.jobs.map(jobView); }, builtCount: function (id) { return S.built[id] || 0; },
    modules: function () { return copy(S.modules); }, shipStats: shipStats, bonus: bonus, rate: rate,
    unlock: function (r) { if (!r || S.flags[r]) return false; S.flags[r] = 1; touch(); unlockT = 0; return true; },
    check: check, open: function (cat) { if (cat && (cat === 'units' || CATS.some(function (c) { return c.id === cat; }))) tab = cat; if (panel) { panel.open(); uiFlags = 7; render(); } }
  };

  // ------------------------------------------------------------------ HR.units
  function newUnit(b) {
    var base = b.unitName || b.callsign || b.short || String(b.name || b.id).replace(/\s*\(.*?\)\s*/g, '').trim() || 'Enhet';
    if (base.length > 20) base = base.split(' ')[0];
    var n = (S.seq[b.id] = (S.seq[b.id] || 0) + 1);
    return { uid: S.uid++, bp: b.id, category: b.category, role: b.role || b.category, name: base + '-' + n, stats: copy(b.stats), look: copy(b.look), command: 'follow', target: null, alive: true, builtAt: Date.now() };
  }
  function getUnit(uid) { if (uid && typeof uid === 'object') uid = uid.uid; for (var i = 0; i < units.length; i++) if (units[i].uid === +uid) return units[i]; return null; }
  function unitCountBp(bp) { var n = 0; for (var i = 0; i < units.length; i++) if (units[i].bp === bp) n++; return n; }
  function unitCount(bp) { if (bp == null) return units.length; var b = BPI[bp]; return b && !isUnitBp(b) ? have(b) : unitCountBp(bp); }
  function roleOk(cmd, u) {
    var r = cmd.roles || cmd.role || cmd.for; if (!r || r === '*' || r === 'all' || r === 'any') return true;
    if (!Array.isArray(r)) r = [r];
    return r.indexOf('*') >= 0 || r.indexOf('all') >= 0 || r.indexOf(u.role) >= 0 || r.indexOf(u.category) >= 0 || r.indexOf(u.bp) >= 0;
  }
  function isMiner(u) { return /min|harvest/i.test(u.role || '') && +u.stats.mineRate > 0; }
  function commandsFor(u) { u = getUnit(u); return u ? CMDS.filter(function (c) { return roleOk(c, u); }) : []; }
  function command(who, cmdId, target) {
    var c = CMDI[cmdId]; if (!c) return 0;
    var list = (Array.isArray(who) ? who : [who]).map(getUnit).filter(function (u) { return u && u.alive && roleOk(c, u); });
    if (!list.length) return 0;
    if (cmdId === 'formation' && BPI.formationsdator && !unitCountBp('formationsdator')) { HR.ui.toast('Formation kräver att du har byggt en Formationsdator (fliken Flotta).', 'warn'); return 0; }
    if (target === undefined) target = null;
    list.forEach(function (u) { u.command = cmdId; u.target = target; });
    touch(); uiDirty(5); emit('unit:command', { units: list, command: cmdId, target: target });
    if (cmdId === 'mine' && !S.said.mine && list.some(isMiner)) {
      S.said.mine = 1;
      HR.say(list[0].name + ' bryter nu råvaror åt dig. Det den hittar hamnar i lastrummet så länge det finns plats, även medan du gör annat.', { tone: 'ok', key: 'inv-first-mine' });
    }
    return list.length;
  }
  function removeUnit(uid, reason) {
    var u = getUnit(uid); if (!u) return false; units.splice(units.indexOf(u), 1);
    touch(); rateCache = 0; uiDirty(7); emit('unit:removed', { unit: u, reason: reason || 'removed' }); return true;
  }
  function scrap(uid) {
    var u = getUnit(uid); if (!u) return false; var b = BPI[u.bp], c = b ? costOf(b) : {};
    removeUnit(u, 'scrap'); for (var k in c) { var n = Math.floor(c[k] * 0.5); if (n > 0) add(k, n, { force: true }); }
    return true;
  }
  HR.units = {
    list: function () { return units; }, byCategory: function (c) { return units.filter(function (u) { return u.category === c; }); },
    count: unitCount, get: getUnit, command: command, commandsFor: commandsFor, remove: function (uid) { return removeUnit(uid); }, scrap: scrap,
    rename: function (uid, name) { var u = getUnit(uid); name = String(name == null ? '' : name).replace(/\s+/g, ' ').trim().slice(0, 24); if (!u || !name) return false; u.name = name; touch(); uiDirty(4); emit('unit:changed', { unit: u }); return true; },
    setAlive: function (uid, a) { var u = getUnit(uid); if (!u) return false; u.alive = !!a; touch(); rateCache = 0; uiDirty(5); emit('unit:changed', { unit: u }); return true; },
    formation: function (id) {
      if (id === undefined) return S.form;
      if (FORMS.length && !FORMS.some(function (f) { return f.id === id; })) return S.form;
      if (S.form !== id) { S.form = id; touch(); uiDirty(4); emit('units:formation', { id: id }); } return S.form;
    },
    formations: function () { return FORMS.slice(); }, incomePerMin: incomePerMin
  };

  // ------------------------------------------------------------------ gruvinkomst
  var BASIC = RES.filter(function (r) { return (r.rarity != null ? r.rarity <= 1 : (r.tier == null || r.tier <= 1)) && !weightless(r.id); });
  if (!BASIC.length) BASIC = RES.slice(0, 1);
  function yieldOf(u, out) {     // lägger enhetens utbyte per minut i out {res: n}
    var rate = +u.stats.mineRate || 0; if (!(rate > 0)) return;
    var y = null, t = u.target, k, sum = 0;
    if (typeof t === 'string' && RESI[t]) y = t; else if (t && typeof t === 'object' && RESI[t.resource]) y = t.resource;
    if (!y) y = u.stats.mineResource || u.stats.yields || null;
    if (typeof y === 'string') { out[y] = (out[y] || 0) + rate; return; }
    if (Array.isArray(y) && y.length) { for (k = 0; k < y.length; k++) out[y[k]] = (out[y[k]] || 0) + rate / y.length; return; }
    if (y && typeof y === 'object') { for (k in y) sum += +y[k] || 0; if (sum > 0) { for (k in y) out[k] = (out[k] || 0) + rate * (+y[k] || 0) / sum; return; } }
    for (k = 0; k < BASIC.length; k++) out[BASIC[k].id] = (out[BASIC[k].id] || 0) + rate / BASIC.length;
  }
  var incomeTmp = {}, acc = {};
  function incomeInto(out) { var k; for (k in out) out[k] = 0; for (var i = 0; i < units.length; i++) { var u = units[i]; if (u.alive && u.command === 'mine' && isMiner(u)) yieldOf(u, out); } return out; }
  function incomePerMin() { var o = incomeInto({}); for (var k in o) if (!o[k]) delete o[k]; return o; }
  function mineTick(seconds, silent) {
    var inc = incomeInto(incomeTmp), got = null;
    for (var k in inc) {
      if (!(inc[k] > 0)) continue;
      acc[k] = (acc[k] || 0) + inc[k] * seconds / 60;
      if (acc[k] >= 1) { var n = Math.floor(acc[k]); acc[k] -= n; var over = add(k, n, { silent: silent }); if (silent && n - over > 0) { got = got || {}; got[k] = n - over; } if (over > 0) acc[k] = 0; }
    }
    return got;
  }

  // ------------------------------------------------------------------ uppstart av tillstånd (vid laddning)
  try { load(); } catch (e) { fail('load', e); fresh(); }
  (function away() {
    var gone = Math.min(AWAY_MAX, Math.max(0, (Date.now() - S.last) / 1000)); if (gone < 20) return;
    try {
      var got = mineTick(gone, true), made = [], left = gone;
      while (S.jobs.length && left > 0) { var j = S.jobs[0], need = j.dur - j.done; if (need <= left) { left -= need; S.jobs.shift(); made.push(BPI[j.id]); } else { j.done += left; left = 0; } }
      awayNote = { got: got, made: made, mins: Math.round(gone / 60) };     // färdiga jobb levereras i init
    } catch (e) { fail('away', e); }
  })();

  // ------------------------------------------------------------------ vinsträknare i #fx
  var gainBox = null, gains = {}, gainN = 0;
  function gain(id, n) {
    if (!gainBox || !HR.state.started) return;
    var g = gains[id];
    if (!g) g = gains[id] = { n: 0, t: 0, shown: false, el: el('div', { class: 'inventory-gain' }, [el('i', { style: { background: resColor(id) } }), el('b', { class: 'mono' }), el('span', { text: resShort(id).toLowerCase() })]) };
    g.n += n; g.t = 2.8; g.el.children[1].textContent = '+' + num(g.n); g.el.classList.remove('out');
    if (!g.shown) { g.shown = true; gainN++; placeGains(); gainBox.appendChild(g.el); }
  }
  function placeGains() {
    try {
      var phone = document.body.classList.contains('touch') || window.innerWidth <= 560, side = HR.ui.side, bar = document.getElementById('bar');
      var sr = side && side.children.length ? side.getBoundingClientRect() : null, br = bar ? bar.getBoundingClientRect() : null;
      if (phone) { var top = (br ? br.bottom : 60) + 6; if (sr && sr.height > 4 && sr.top < top + 60) top = Math.min(sr.bottom + 6, window.innerHeight * 0.5); gainBox.style.top = Math.round(top) + 'px'; gainBox.style.bottom = 'auto'; }
      else { gainBox.style.top = 'auto'; gainBox.style.bottom = Math.round(sr && sr.height > 4 ? window.innerHeight - sr.top + 8 : 16) + 'px'; }
    } catch (e) {}
  }
  function updateGains(dt) {
    if (!gainN) return;
    for (var k in gains) { var g = gains[k]; if (!g.shown) continue; g.t -= dt; if (g.t <= 0) { g.shown = false; g.n = 0; gainN--; if (g.el.parentNode) g.el.parentNode.removeChild(g.el); } else if (g.t < 0.5) g.el.classList.add('out'); }
  }

  // ------------------------------------------------------------------ ikoner (ritas från look)
  var iconCache = {};
  function iconUrl(b, size) {
    var key = b.id + '@' + size; if (iconCache[key] != null) return iconCache[key];
    var c = document.createElement('canvas'), dpr = Math.min(2, window.devicePixelRatio || 1); c.width = c.height = Math.round(size * dpr);
    try { var x = c.getContext('2d'); x.scale(c.width / 64, c.height / 64); drawIcon(x, b); iconCache[key] = c.toDataURL(); } catch (e) { iconCache[key] = ''; }
    return iconCache[key];
  }
  function iconKind(b) {
    var L = b.look || {}, shape = String(L.shape || '').toLowerCase(), parts = (L.parts || []).join(' '), id = b.id.toLowerCase(), tool = isTool(b);
    if (+(b.stats || {}).swarmSize > 0 || /swarm|cloud|flock/.test(shape)) return 'swarm';
    if (/blade/.test(parts) || /klinga|blade|sword/.test(id + shape)) return 'blade';
    if (/solar-sail/.test(parts) && /quad/.test(shape)) return 'sail';
    switch (shape) {
      case 'needle': return tool ? 'laser' : 'needle';
      case 'wedge': case 'dart': case 'arrow': case 'delta': return tool ? 'laser' : 'dart';
      case 'cube': case 'box': return /thrusters/.test(parts) ? 'jet' : /dish/.test(parts) && tool ? 'scanner' : 'cube';
      case 'orb': case 'sphere': return 'orb';
      case 'quad': case 'drone': return 'quad';
      case 'disc': case 'saucer': case 'disk': return /^dish/.test(parts) ? 'dish' : 'saucer';
      case 'biped': case 'robot': case 'humanoid': return 'robot';
      case 'tracked': return 'tracked';
      case 'spider': return 'spider';
      case 'tetra': case 'triangle': case 'pyramid': return 'tri';
      case 'freighter': return 'freighter';
      case 'ring': case 'torus': return 'ring';
      case 'tictac': case 'capsule': case 'cigar': return 'tictac';
      case 'shard': case 'crystal': return 'crystal';
      case 'manta': return 'manta';
    }
    return tool ? 'laser' : isModule(b) ? 'cube' : /ship|fleet|alien/.test(b.category) ? 'dart' : /robot/.test(b.category) ? 'robot' : /drone/.test(b.category) ? 'quad' : 'hex';
  }
  function drawIcon(x, b) {
    var L = b.look || {}, col = css(L.color, '#c9d2dc'), accn = css(L.glow || L.accent, '#ffb347'), r = U.rng('icon:' + b.id), i, a, p;
    var g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,.13)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    x.lineWidth = 2.2; x.lineJoin = 'round'; x.lineCap = 'round';
    function base() { x.fillStyle = col; x.strokeStyle = col; x.shadowColor = accn; x.shadowBlur = 7; x.globalAlpha = 1; }
    function hot() { x.fillStyle = accn; x.strokeStyle = accn; x.shadowColor = accn; x.shadowBlur = 11; x.globalAlpha = 1; }
    function dark(al) { x.fillStyle = 'rgba(0,0,0,' + (al || 0.32) + ')'; x.shadowBlur = 0; }
    function poly(q, fill) { x.beginPath(); for (var n = 0; n < q.length; n += 2) n ? x.lineTo(q[n], q[n + 1]) : x.moveTo(q[n], q[n + 1]); x.closePath(); fill === false ? x.stroke() : x.fill(); }
    function circ(cx, cy, rr, fill) { x.beginPath(); x.arc(cx, cy, rr, 0, 6.2832); fill === false ? x.stroke() : x.fill(); }
    function ell(cx, cy, rx, ry, fill) { x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 6.2832); fill === false ? x.stroke() : x.fill(); }
    function line(a1, b1, a2, b2) { x.beginPath(); x.moveTo(a1, b1); x.lineTo(a2, b2); x.stroke(); }
    base();
    switch (iconKind(b)) {
      case 'swarm': for (i = 0; i < 15; i++) { a = r() * 6.28; var d = 5 + r() * 21, sx = 32 + Math.cos(a) * d, sy = 32 + Math.sin(a) * d * 0.82, ss = 2 + r() * 2.6; if (i % 4 === 0) hot(); else base(); poly([sx, sy - ss, sx + ss, sy + ss * 0.8, sx - ss, sy + ss * 0.8]); } break;
      case 'saucer': ell(32, 37, 26, 7); x.globalAlpha = 0.8; x.beginPath(); x.ellipse(32, 33, 12, 10, 0, 3.1416, 6.2832); x.fill(); hot(); for (i = -2; i <= 2; i++) circ(32 + i * 9.5, 38, 1.6); break;
      case 'blade': x.lineWidth = 5; line(15, 52, 24, 43); x.lineWidth = 2.4; line(19, 39, 28, 48); hot(); x.shadowBlur = 14; x.lineWidth = 3.6; line(26, 41, 53, 11); break;
      case 'quad': x.lineWidth = 3; line(16, 18, 48, 46); line(48, 18, 16, 46); poly([24, 26, 40, 26, 43, 38, 21, 38]); x.lineWidth = 1.8; [[16, 18], [48, 18], [16, 46], [48, 46]].forEach(function (q) { ell(q[0], q[1], 8, 3.4, false); }); hot(); circ(32, 32, 3); break;
      case 'sail': x.globalAlpha = 0.55; poly([32, 5, 59, 32, 32, 59, 5, 32]); base(); x.lineWidth = 1.4; line(32, 5, 32, 59); line(5, 32, 59, 32); hot(); circ(32, 32, 3.2); break;
      case 'spider': x.lineWidth = 2; for (i = 0; i < 3; i++) { line(26, 30 + i * 4, 11, 20 + i * 12); line(38, 30 + i * 4, 53, 20 + i * 12); line(11, 20 + i * 12, 7, 31 + i * 12); line(53, 20 + i * 12, 57, 31 + i * 12); } ell(32, 35, 9, 11); circ(32, 21, 6); hot(); circ(29.5, 20, 1.4); circ(34.5, 20, 1.4); break;
      case 'robot': poly([25, 7, 39, 7, 39, 19, 25, 19]); poly([21, 22, 43, 22, 40, 41, 24, 41]); x.lineWidth = 3.6; line(17, 24, 14, 40); line(47, 24, 50, 40); line(27, 43, 26, 58); line(37, 43, 38, 58); hot(); x.fillRect(28, 11, 8, 3); break;
      case 'tracked': poly([14, 16, 50, 16, 54, 36, 10, 36]); dark(0.3); x.fillRect(18, 20, 28, 9); base(); x.lineWidth = 9; line(14, 46, 50, 46); dark(0.45); for (i = 0; i < 4; i++) circ(16 + i * 10.6, 46, 2.6); hot(); circ(50, 22, 2.4); break;
      case 'dish': x.beginPath(); x.arc(27, 30, 16, 0.55, 3.65); x.closePath(); x.fill(); x.lineWidth = 2.6; line(27, 38, 27, 55); line(17, 56, 37, 56); hot(); x.lineWidth = 1.8; for (i = 1; i <= 3; i++) { x.globalAlpha = 1 - i * 0.22; x.beginPath(); x.arc(37, 19, 4 + i * 6, -1.3, 0.3); x.stroke(); } x.globalAlpha = 1; circ(37, 19, 2.2); break;
      case 'scanner': poly([18, 14, 46, 14, 46, 42, 18, 42]); x.fillRect(27, 42, 10, 16); dark(0.55); x.fillRect(22, 18, 20, 16); hot(); x.lineWidth = 1.6; x.beginPath(); x.arc(32, 33, 6, 3.6, 5.8); x.stroke(); x.beginPath(); x.arc(32, 33, 11, 3.6, 5.8); x.stroke(); circ(32, 31, 1.6); break;
      case 'laser': poly([9, 35, 35, 26, 39, 36, 13, 45]); poly([17, 44, 26, 41, 27, 55, 20, 56]); x.lineWidth = 3; line(37, 30, 43, 28); hot(); x.shadowBlur = 13; x.lineWidth = 2.4; line(44, 27.5, 59, 22); circ(44, 27.5, 2.8); break;
      case 'jet': poly([14, 10, 29, 10, 30, 40, 13, 40]); poly([35, 10, 50, 10, 51, 40, 34, 40]); x.fillRect(27, 17, 10, 6); hot(); x.shadowBlur = 13; poly([16, 42, 27, 42, 21.5, 59]); poly([37, 42, 48, 42, 42.5, 59]); break;
      case 'ring': x.lineWidth = 6; ell(32, 32, 21, 21, false); hot(); x.lineWidth = 1.5; ell(32, 32, 13, 13, false); circ(32, 32, 2.8); break;
      case 'crystal': poly([30, 4, 47, 24, 36, 60, 19, 30]); x.shadowBlur = 0; x.fillStyle = 'rgba(255,255,255,.35)'; poly([30, 4, 38, 26, 36, 60]); hot(); x.lineWidth = 1.2; line(19, 30, 47, 24); circ(35, 29, 2.6); break;
      case 'tri': poly([32, 8, 57, 51, 7, 51]); dark(0.3); poly([32, 8, 32, 51, 7, 51]); hot(); circ(32, 37, 3.6); circ(16, 47.5, 1.8); circ(48, 47.5, 1.8); break;
      case 'tictac': x.lineWidth = 18; line(18, 38, 46, 26); x.strokeStyle = 'rgba(255,255,255,.4)'; x.shadowBlur = 0; x.lineWidth = 3; line(19, 32, 43, 22); hot(); x.lineWidth = 1.6; x.globalAlpha = 0.8; ell(32, 32, 27, 6, false); break;
      case 'manta': x.beginPath(); x.moveTo(32, 12); x.quadraticCurveTo(44, 24, 60, 30); x.quadraticCurveTo(44, 36, 36, 50); x.lineTo(32, 58); x.lineTo(28, 50); x.quadraticCurveTo(20, 36, 4, 30); x.quadraticCurveTo(20, 24, 32, 12); x.fill(); dark(0.3); for (i = 0; i < 3; i++) ell(32, 24 + i * 8, 4, 2.6); hot(); circ(27, 18, 1.5); circ(37, 18, 1.5); break;
      case 'freighter': poly([8, 25, 44, 21, 57, 30, 57, 38, 44, 45, 8, 43]); dark(0.34); for (i = 0; i < 3; i++) x.fillRect(14 + i * 10, 27, 7, 12); hot(); x.fillRect(3, 28, 5, 3.6); x.fillRect(3, 36, 5, 3.6); circ(51, 33, 2); break;
      case 'needle': poly([61, 32, 40, 27, 8, 29, 8, 35, 40, 37]); poly([18, 29, 10, 17, 24, 29]); poly([18, 35, 10, 47, 24, 35]); hot(); x.shadowBlur = 13; poly([8, 29.5, 1, 32, 8, 34.5]); circ(46, 32, 1.6); break;
      case 'dart': poly([59, 32, 13, 11, 23, 32, 13, 53]); dark(0.3); poly([59, 32, 23, 32, 13, 53]); hot(); poly([14, 28, 4, 32, 14, 36]); circ(39, 30.5, 2.2); break;
      case 'orb': circ(32, 32, 15); x.shadowBlur = 0; x.fillStyle = 'rgba(255,255,255,.35)'; circ(27, 26, 5); hot(); x.lineWidth = 1.6; ell(32, 33, 25, 7, false); circ(34, 34, 4); break;
      case 'cube': poly([32, 8, 54, 20, 32, 32, 10, 20]); x.globalAlpha = 0.72; poly([10, 20, 32, 32, 32, 58, 10, 45]); x.globalAlpha = 0.46; poly([54, 20, 32, 32, 32, 58, 54, 45]); hot(); x.lineWidth = 1.4; line(32, 32, 32, 58); circ(32, 20, 2.6); break;
      default: p = []; for (i = 0; i < 6; i++) { a = i / 6 * 6.2832 + 0.5236; p.push(32 + Math.cos(a) * 22, 32 + Math.sin(a) * 22); } x.lineWidth = 3; poly(p, false); x.globalAlpha = 0.5; circ(32, 32, 10); hot(); circ(32, 32, 3.6);
    }
    x.shadowBlur = 0; x.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ panelen
  var panel = null, tab = null, ui = {}, uiFlags = 0, uiT = 0, progT = 0, armed = null, armedT = 0, openDet = {}, renaming = null;
  function uiDirty(bits) { uiFlags |= bits; }     // 1 = resurser, 2 = ritningskort, 4 = enheter
  function alertDock() { try { if (panel && !panel.isOpen) panel.button.classList.add('alert'); } catch (e) {} }
  var STAT_LABEL = { cargo: 'Last', speed: 'Fart', mineRate: 'Bryter/min', range: 'Räckvidd (ljusår)', scanRange: 'Skanning', hull: 'Skrov', firepower: 'Försvar', swarmSize: 'Svärm', crew: 'Besättning',
    tunerBonus: 'Mottagare', hyperBonus: 'Hypersyn', growPerMin: 'Växer/min', maxSize: 'Maxstorlek', relayRange: 'Relä', repairRate: 'Lagar', buildSpeed: 'Byggfart', jumpBoost: 'Hopp', fuel: 'Bränsle',
    languages: 'Språk', learnRate: 'Inlärning', cut: 'Skärkraft', reachM: 'Längd (m)', light: 'Lampa', talk: 'Pratar', climb: 'Klättrar', hangar: 'Hangarplatser', fleetSize: 'Flotta', formations: 'Formationer',
    speedBonus: 'Marschfart', boostBonus: 'Boost', mapRange: 'Karta', fleetView: 'Flottvy', radShield: 'Strålskydd', hyperRecharge: 'Laddning', rangeBonus: 'Räckvidd', stealth: 'Smyg', swarmBonus: 'Svärmar',
    timeBonus: 'Tidsresa', repBonus: 'Anseende' };
  var PCT = /Bonus$|^radShield$|^stealth$|^hyperRecharge$/, MULT = /^buildSpeed$|^jumpBoost$/, FLAGS = /^(light|talk|climb|fleetView)$/;
  function statText(k, v) {
    if (typeof v !== 'number') return v === true ? 'ja' : String(v);
    if (FLAGS.test(k)) return 'ja'; if (PCT.test(k)) return '+' + Math.round(v * 100) + ' %'; if (MULT.test(k)) return '×' + U.fmtNum(v, 2);
    return v >= 10000 ? U.fmtNum(v / 1000, 0) + 'k' : U.fmtNum(v, 1);
  }
  function statLabel(k) { return STAT_LABEL[k] || cap(k.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()); }
  function realTag(b) {
    var r = b.real, cls = r === true ? 'real' : r === 'theory' ? 'theory' : 'fiction';
    return el('span', { class: 'tag ' + cls, text: r === true ? 'verklig' : r === 'theory' ? 'teori' : 'fiktion' });
  }
  function chip(id, n, cls, title) { return el('span', { class: 'inventory-chip ' + (cls || ''), title: title || resName(id) }, [el('i', { style: { background: resColor(id) } }), el('span', { text: resShort(id) }), el('b', { class: 'mono', text: num(n) })]); }

  function buildPanel(body) {
    var style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
    ui.chips = el('div', { class: 'inventory-chips', help: 'Dina råvaror. Du får dem genom att bryta, handla och utforska, och betalar byggen med dem.' });
    ui.cargoFill = el('i'); ui.cargoTxt = el('span', { class: 'mono' });
    ui.cargo = el('div', { class: 'inventory-cargo', help: 'Lastrummet i kilo. När det är fullt får nya råvaror inte plats; lastmoduler och fraktenheter höjer gränsen.' }, [el('div', { class: 'inventory-bar' }, [ui.cargoFill]), ui.cargoTxt]);
    ui.tabs = el('div', { class: 'inventory-tabs', role: 'tablist' });
    ui.jobs = el('div', { class: 'inventory-jobs' });
    ui.note = el('div', { class: 'inventory-note dim' });
    ui.list = el('div', { class: 'inventory-list' });
    body.appendChild(el('div', { class: 'inventory-wrap' }, [ui.chips, ui.cargo, ui.tabs, ui.jobs, ui.note, ui.list]));
    if (!tab) { tab = CATS[0] ? CATS[0].id : 'units'; for (var i = 0; i < CATS.length; i++) if (BP.some(function (b) { return b.category === CATS[i].id && isUnitBp(b) && available(b.id).ok; })) { tab = CATS[i].id; break; } }
    uiFlags = 7;
  }
  function renderRes() {
    var ids = RES.map(function (r) { return r.id; }), k; for (k in S.res) if (ids.indexOf(k) < 0) ids.push(k);
    ids = ids.filter(function (id) { var r = RESI[id]; return count(id) > 0 || !r || (r.rarity || 1) <= 2; });
    ui.chips.textContent = '';
    ids.forEach(function (id) { var r = RESI[id]; ui.chips.appendChild(chip(id, count(id), count(id) > 0 ? '' : 'zero', r ? (r.name || id) + (r.desc ? ': ' + r.desc : '') : id)); });
    if (!ids.length) ui.chips.appendChild(el('span', { class: 'dim', text: 'Inga råvaror än.' }));
    var c = capacity(), u = used(), f = c > 0 ? Math.min(1, u / c) : 0;
    ui.cargoFill.style.width = (f * 100).toFixed(1) + '%'; ui.cargo.classList.toggle('full', f >= 0.999); ui.cargo.classList.toggle('high', f >= 0.85 && f < 0.999);
    var inc = incomePerMin(), tot = 0; for (k in inc) tot += inc[k];
    ui.cargoTxt.textContent = 'Last ' + num(u) + ' / ' + num(c) + ' kg' + (tot > 0 ? ' · bryter ' + U.fmtNum(tot, 0) + '/min' : '');
  }
  function renderTabs() {
    ui.tabs.textContent = '';
    function t(id, label, n, helpTxt) {
      ui.tabs.appendChild(el('button', { class: 'inventory-tab' + (tab === id ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': tab === id ? 'true' : 'false', help: helpTxt,
        onclick: function () { if (tab === id) return; tab = id; armed = null; renaming = null; uiFlags |= 6; uiT = 1; } }, [label, n ? el('b', { class: 'mono', text: String(n) }) : null]));
    }
    t('units', 'Mina enheter', units.length, 'Allt du har byggt som kan ta emot order: drönare, robotar, svärmar och skepp.');
    CATS.forEach(function (c) { var n = 0; BP.forEach(function (b) { if (b.category === c.id && available(b.id).ok) n++; }); t(c.id, c.name || CAT_NAMES[c.id] || cap(c.id), n, (c.desc || 'Ritningar i kategorin ' + (c.name || c.id) + '.') + ' Siffran visar hur många du har råd att bygga just nu.'); });
    var on = ui.tabs.querySelector('.on'); if (on) ui.tabs.scrollLeft = Math.max(0, on.offsetLeft - 60);
  }
  function renderJobs() {
    ui.jobs.textContent = ''; ui.jobBars = [];
    S.jobs.forEach(function (j, i) {
      var b = BPI[j.id], fill = el('i'), left = el('span', { class: 'mono dim' });
      ui.jobBars.push({ fill: fill, left: left });
      ui.jobs.appendChild(el('div', { class: 'inventory-job' + (i ? ' wait' : '') }, [
        el('span', { class: 'inventory-ico sm', style: { backgroundImage: 'url(' + iconUrl(b, 28) + ')' } }),
        el('div', { class: 'inventory-jobmid' }, [el('div', { class: 'inventory-jobname' }, [el('span', { text: b.name }), left]), el('div', { class: 'inventory-bar' }, [fill])]),
        el('button', { class: 'btn sm inventory-x', type: 'button', text: 'Avbryt', help: 'Avbryter bygget och ger tillbaka alla råvaror.', onclick: function () { cancel(i); uiT = 1; } })]));
    });
    var bs = buildSpeed();
    ui.note.textContent = (HR.build.atWorkbench ? 'Du står vid verkstadsbänken: byggen går dubbelt så fort.' : 'Du kan bygga var som helst. Vid verkstadsbänken ombord går det dubbelt så fort.') + (bs > 1 ? ' Dina byggverktyg ger ×' + U.fmtNum(bs, 2) + '.' : '');
    ui.note.classList.toggle('on', !!HR.build.atWorkbench);
    updateJobBars();
  }
  function updateJobBars() {
    if (!ui.jobBars) return;
    for (var i = 0; i < S.jobs.length && i < ui.jobBars.length; i++) {
      var j = S.jobs[i], t = j.dur > 0 ? Math.min(1, j.done / j.dur) : 1;
      ui.jobBars[i].fill.style.width = (t * 100).toFixed(1) + '%';
      ui.jobBars[i].left.textContent = i ? 'i kö' : secs((j.dur - j.done) / rate());
    }
  }
  function statRow(st) {
    var out = [], k; if (!st) return null;
    for (k in st) { var v = st[k]; if (v == null || typeof v === 'object' || v === false || v === 0) continue; out.push(el('span', { class: 'inventory-stat' }, [el('span', { class: 'dim', text: statLabel(k) }), el('b', { class: 'mono', text: statText(k, v) })])); if (out.length >= 6) break; }
    return out.length ? el('div', { class: 'inventory-stats' }, out) : null;
  }
  function card(b) {
    var a = available(b.id), c = costOf(b), n = have(b), mx = maxOf(b), locked = a.missingReq.length > 0, done = n + queued(b.id) >= mx, k;
    if (locked && !S.seen[b.id]) { S.seen[b.id] = 1; dirty = true; }
    var pips = []; for (k = 1; k <= 5; k++) pips.push(el('i', { class: k <= (+b.tier || 1) ? 'on' : '' }));
    var cost = el('div', { class: 'inventory-cost' }), any = false;
    for (k in c) { any = true; cost.appendChild(chip(k, c[k], done ? '' : a.missingCost[k] ? 'short' : 'okc', resName(k) + ': du har ' + num(count(k)))); }
    if (!any) cost.appendChild(el('span', { class: 'dim', text: 'Kostar inget' }));
    var t = bpSeconds(b) / rate();
    var btn = el('button', { class: 'btn sm pri inventory-make', type: 'button', disabled: a.ok ? null : 'disabled',
      help: a.ok ? 'Bygger ' + b.name + '. Råvarorna dras direkt och bygget läggs i kön.' : 'Går inte att bygga nu: ' + a.reason + '.',
      onclick: function () { var r = make(b.id); if (!r.ok) HR.ui.toast(r.reason, 'warn'); uiT = 1; } }, [done ? (queued(b.id) ? 'Byggs' : isTool(b) ? 'Ägs' : isModule(b) ? 'Installerad' : 'Max') : 'Bygg', !done && t > 0 ? el('span', { class: 'mono', text: secs(t) }) : null]);
    var det = null;
    if (b.basis) {
      det = el('details', { class: 'inventory-basis' }, [el('summary', { help: 'Visar vad i ritningen som bygger på verklig teknik och vad som är påhitt.' }, [realTag(b), el('span', { text: b.real === false ? 'Bakgrund' : 'Verklig bakgrund' })]), el('p', { text: b.basis })]);
      if (openDet[b.id]) det.open = true;
      det.addEventListener('toggle', function () { openDet[b.id] = det.open; });
    }
    return el('article', { class: 'inventory-card' + (locked ? ' locked' : '') + (done ? ' done' : '') }, [
      el('div', { class: 'inventory-top' }, [
        el('span', { class: 'inventory-ico', style: { backgroundImage: 'url(' + iconUrl(b, 52) + ')' } }),
        el('div', { class: 'inventory-head' }, [
          el('div', { class: 'inventory-name' }, [el('h3', { text: b.name || b.id }), el('span', { class: 'inventory-pips', title: 'Nivå ' + (b.tier || 1) + ' av 5' }, pips), n > 0 ? el('span', { class: 'inventory-own mono', text: isUnitBp(b) ? 'har ' + n : 'ägs' }) : null, det ? null : realTag(b)]),
          el('p', { class: 'inventory-desc', text: b.desc || '' })])]),
      statRow(b.stats),
      locked ? el('ul', { class: 'inventory-req' }, a.missingReq.map(function (s) { return el('li', { text: s }); })) : null,
      el('div', { class: 'inventory-buy' }, [cost, btn]),
      !a.ok && !locked && !done ? el('div', { class: 'inventory-why', text: a.reason }) : null,
      det]);
  }
  function selTarget() { var e = HR.state.target; return e ? { id: e.id, name: e.name } : null; }
  function cmdBtn(c, on, fn, who) {
    return HR.ui.help(el('button', { class: 'btn sm inventory-cmd' + (on ? ' on' : ''), type: 'button', text: c.short || c.name || cap(c.id), onclick: function () { fn(); uiT = 1; } }), (c.desc || 'Ger ordern ' + (c.name || c.id) + '.') + (who ? ' Gäller ' + who + '.' : ''));
  }
  function unitRow(u) {
    var b = BPI[u.bp], cd = CMDI[u.command], nameEl;
    if (renaming === u.uid) {
      var inp = el('input', { class: 'inventory-input', type: 'text', maxlength: '24', value: u.name, 'aria-label': 'Nytt namn' });
      var ok = function () { HR.units.rename(u.uid, inp.value); renaming = null; uiFlags |= 4; uiT = 1; };
      ['keydown', 'keyup', 'keypress'].forEach(function (t) { inp.addEventListener(t, function (ev) { ev.stopPropagation(); if (t === 'keydown') { if (ev.key === 'Enter') ok(); else if (ev.key === 'Escape') { renaming = null; uiFlags |= 4; } } }); });
      nameEl = el('span', { class: 'inventory-rename' }, [inp, HR.ui.help(el('button', { class: 'btn sm', type: 'button', text: 'OK', onclick: ok }), 'Sparar det nya namnet.')]);
      setTimeout(function () { try { inp.focus(); inp.select(); } catch (e) {} }, 30);
    } else nameEl = el('button', { class: 'inventory-uname', type: 'button', help: 'Tryck för att döpa om enheten.', onclick: function () { renaming = u.uid; uiFlags |= 4; uiT = 1; } }, [el('b', { text: u.name }), el('span', { class: 'dim', text: ' ✎' })]);
    var cmds = el('div', { class: 'inventory-cmds' });
    if (u.alive) commandsFor(u).forEach(function (c) { cmds.appendChild(cmdBtn(c, u.command === c.id, function () { command(u, c.id, selTarget()); }, u.name)); });
    var isArmed = armed === u.uid;
    cmds.appendChild(HR.ui.help(el('button', { class: 'btn sm inventory-scrap' + (isArmed ? ' armed' : ''), type: 'button', text: isArmed ? 'Säker? Skrota' : 'Skrota',
      onclick: function () { if (armed === u.uid) { armed = null; scrap(u.uid); } else { armed = u.uid; armedT = 4; uiFlags |= 4; } uiT = 1; } }), 'Skrotar enheten och ger tillbaka hälften av råvarorna. Tryck två gånger.'));
    var state = !u.alive ? 'ur funktion' : (cd ? (cd.name || u.command) : u.command) + (u.target && u.target.name ? ' → ' + u.target.name : '') + (u.command === 'mine' && isMiner(u) ? ' · ' + U.fmtNum(+u.stats.mineRate, 0) + '/min' : '');
    return el('div', { class: 'inventory-unit' + (u.alive ? '' : ' dead') }, [
      el('div', { class: 'inventory-urow' }, [el('span', { class: 'inventory-ico sm', style: { backgroundImage: 'url(' + (b ? iconUrl(b, 28) : '') + ')' } }), nameEl, el('span', { class: 'inventory-ustate mono', text: state })]), cmds]);
  }
  function renderUnits() {
    var L = ui.list; L.textContent = '';
    if (!units.length) {
      var first = null; BP.forEach(function (b) { if (!first && isUnitBp(b) && available(b.id).ok) first = b; });
      L.appendChild(el('div', { class: 'inventory-empty' }, [el('p', { text: 'Du har inga enheter än. Bygg en drönare eller robot under en av flikarna, så dyker den upp här och kan ta emot order.' }),
        first ? HR.ui.help(el('button', { class: 'btn sm inventory-cmd', type: 'button', text: 'Visa ' + first.name, onclick: function () { tab = first.category; uiFlags |= 6; uiT = 1; } }), 'Hoppar till ritningen för ' + first.name + '.') : null]));
      return;
    }
    if (FORMS.length) {
      var fr = el('div', { class: 'inventory-form' }, [el('span', { class: 'dim', text: 'Formation' })]);
      FORMS.forEach(function (f) { fr.appendChild(HR.ui.help(el('button', { class: 'btn sm inventory-cmd' + (S.form === f.id ? ' on' : ''), type: 'button', text: f.name || cap(f.id), onclick: function () { HR.units.formation(f.id); uiT = 1; } }), f.desc || 'Ställer upp dina enheter i formationen ' + (f.name || f.id) + '.')); });
      L.appendChild(fr);
    }
    var groups = {}, order = []; units.forEach(function (u) { if (!groups[u.category]) { groups[u.category] = []; order.push(u.category); } groups[u.category].push(u); });
    order.forEach(function (cid) {
      var g = groups[cid], cat = null; CATS.forEach(function (c) { if (c.id === cid) cat = c; });
      var all = el('div', { class: 'inventory-cmds' }), seen = {};
      g.forEach(function (u) { if (u.alive) commandsFor(u).forEach(function (c) { if (seen[c.id]) return; seen[c.id] = 1; all.appendChild(cmdBtn(c, false, function () { command(g, c.id, selTarget()); }, 'alla i gruppen som kan utföra den')); }); });
      L.appendChild(el('section', { class: 'inventory-group' }, [
        el('div', { class: 'inventory-ghead' }, [el('h3', { text: (cat && cat.name) || CAT_NAMES[cid] || cap(cid) }), el('span', { class: 'mono dim', text: g.length + ' st' })]),
        g.length > 1 ? el('div', { class: 'inventory-all' }, [el('span', { class: 'dim', text: 'Alla:' }), all]) : null].concat(g.map(unitRow))));
    });
  }
  function renderList() {
    if (tab === 'units') { renderUnits(); return; }
    var L = ui.list; L.textContent = '';
    if (!BP.length) { L.appendChild(el('div', { class: 'inventory-empty' }, [el('p', { text: 'Verkstadens ritningar är inte inlästa.' })])); return; }
    var list = BP.filter(function (b) { return b.category === tab; }), lk = {};
    list.forEach(function (b) { lk[b.id] = available(b.id).missingReq.length ? 1 : 0; });
    list.sort(function (a, b) { return lk[a.id] - lk[b.id] || (a.tier || 1) - (b.tier || 1); });
    var cat = null; CATS.forEach(function (c) { if (c.id === tab) cat = c; });
    if (cat && cat.desc) L.appendChild(el('p', { class: 'inventory-catdesc dim', text: cat.desc }));
    list.forEach(function (b) { try { L.appendChild(card(b)); } catch (e) { fail('card:' + b.id, e); } });
    if (!list.length) L.appendChild(el('div', { class: 'inventory-empty' }, [el('p', { text: 'Inga ritningar här än.' })]));
  }
  function render() {
    if (!panel || !panel.isOpen || !ui.list) return;
    var f = uiFlags; uiFlags = 0;
    if (f & 1) { renderRes(); f |= 2; }        // kostnadsmarkeringar beror på resurserna
    if (f & 6) { renderTabs(); renderJobs(); if (tab === 'units' ? (f & 4) : (f & 2)) { if (renaming != null && !(f & 4)) return; renderList(); } }
  }

  // ------------------------------------------------------------------ krav som blir uppfyllda
  var unlockT = 0, lastUnlockSay = 0;
  function scanUnlocks(first) {
    var fresh = [], seenNew = [];
    for (var i = 0; i < BP.length; i++) {
      var b = BP[i]; if (!reqsOf(b).length || S.met[b.id]) continue;
      if (reqMissing(b).length) continue;
      S.met[b.id] = 1; dirty = true; fresh.push(b); if (S.seen[b.id]) seenNew.push(b);
    }
    if (!fresh.length || first) return;
    uiDirty(6); alertDock();
    var now = Date.now(), say = seenNew.length ? seenNew : fresh;
    if (now - lastUnlockSay > 30000) {
      lastUnlockSay = now;
      HR.say('Ny ritning möjlig: ' + say.slice(0, 2).map(function (b) { return b.name; }).join(' och ') + (say.length > 2 ? ' med flera' : '') + '. Öppna Bygg för att se vad den kostar.', { tone: 'ok' });
    } else HR.ui.toast('Ny ritning möjlig: ' + say[0].name, 'ok');
  }
  function visit(tag) { if (tag == null || tag === '') return; var k = 'visit:' + String(tag); if (!S.flags[k]) { S.flags[k] = 1; touch(); unlockT = 0; } }

  // ------------------------------------------------------------------ CSS
  var CSS = [
    '.inventory-wrap{display:flex;flex-direction:column;gap:8px;min-width:0}',
    '.inventory-chips{display:flex;flex-wrap:wrap;gap:5px}',
    '.inventory-chip{display:inline-flex;align-items:center;gap:5px;padding:4px 8px 4px 7px;border:1px solid var(--line);border-radius:999px;font:500 12px/1.15 var(--f-body);color:var(--text);background:rgba(255,255,255,.04);white-space:nowrap}',
    '.inventory-chip i{width:8px;height:8px;border-radius:50%;flex:none;border:1px solid rgba(255,255,255,.35)}',
    '.inventory-chip b{font-weight:600;font-size:12px}',
    '.inventory-chip.zero{opacity:.45}',
    '.inventory-chip.short{border-color:rgba(255,107,94,.75);color:var(--warn);background:rgba(255,107,94,.08)}',
    '.inventory-chip.okc b{color:var(--ok)}',
    '.inventory-cargo{display:flex;align-items:center;gap:8px;font-size:11px;color:var(--dim)}',
    '.inventory-cargo>span{flex:none;white-space:nowrap}',
    '.inventory-bar{flex:1 1 60px;min-width:40px;height:6px;border-radius:3px;background:rgba(255,255,255,.09);overflow:hidden}',
    '.inventory-bar i{display:block;height:100%;width:0;background:var(--cold);border-radius:3px;transition:width .25s linear}',
    '.inventory-cargo.high .inventory-bar i{background:var(--signal)}.inventory-cargo.full .inventory-bar i{background:var(--warn)}',
    '.inventory-tabs{display:flex;gap:6px;overflow-x:auto;overflow-y:hidden;touch-action:pan-x;scrollbar-width:none;position:sticky;top:-12px;z-index:2;margin:0 -14px;padding:8px 14px;background:var(--glass-solid);border-top:1px solid var(--line);border-bottom:1px solid var(--line)}',
    '.inventory-tabs::-webkit-scrollbar{display:none}',
    '.inventory-tab{flex:none;min-height:40px;padding:0 12px;border-radius:10px;border:1px solid var(--line);background:rgba(255,255,255,.04);color:var(--dim);font:600 12.5px/1 var(--f-display);letter-spacing:.04em;cursor:pointer;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}',
    '.inventory-tab.on{color:#1a1206;background:var(--signal);border-color:var(--signal)}',
    '.inventory-tab b{font-size:11px;padding:2px 5px;border-radius:6px;background:rgba(255,255,255,.12);color:var(--text)}',
    '.inventory-tab.on b{background:rgba(0,0,0,.22);color:#1a1206}',
    '.inventory-jobs{display:flex;flex-direction:column;gap:6px}.inventory-jobs:empty{display:none}',
    '.inventory-job{display:flex;align-items:center;gap:8px;padding:6px 6px 6px 8px;border:1px solid rgba(255,179,71,.45);border-radius:10px;background:rgba(255,179,71,.07)}',
    '.inventory-job.wait{border-color:var(--line);background:transparent}',
    '.inventory-job .inventory-bar{flex:none}.inventory-job .inventory-bar i{background:var(--signal)}',
    '.inventory-jobmid{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:5px}',
    '.inventory-jobname{display:flex;justify-content:space-between;gap:8px;font:600 12.5px/1.2 var(--f-display)}',
    '.inventory-jobname>span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.inventory-jobname .mono{font-size:11px;flex:none}',
    '.btn.sm.inventory-x{min-height:40px;flex:none}',
    '.inventory-note{font-size:11.5px;line-height:1.35}.inventory-note.on{color:var(--ok)}',
    '.inventory-list{display:flex;flex-direction:column;gap:8px}',
    '.inventory-catdesc{margin:0;font-size:12px;line-height:1.4}',
    '.inventory-card{border:1px solid var(--line);border-radius:var(--r);padding:10px;background:rgba(255,255,255,.035);display:flex;flex-direction:column;gap:7px;min-width:0}',
    '.inventory-card.locked{background:transparent;border-style:dashed}',
    '.inventory-card.locked .inventory-ico,.inventory-card.locked h3,.inventory-card.locked .inventory-desc,.inventory-card.locked .inventory-stats,.inventory-card.locked .inventory-cost{opacity:.5;filter:saturate(.3)}',
    '.inventory-top{display:flex;gap:10px;align-items:flex-start}',
    '.inventory-ico{width:52px;height:52px;flex:none;border-radius:10px;border:1px solid var(--line);background:rgba(0,0,0,.4) center/contain no-repeat}',
    '.inventory-ico.sm{width:28px;height:28px;border-radius:7px}',
    '.inventory-head{min-width:0;flex:1 1 auto}',
    '.inventory-name{display:flex;align-items:center;gap:7px;flex-wrap:wrap}',
    '.inventory-name h3{margin:0;font:700 14.5px/1.2 var(--f-display);letter-spacing:.03em;color:var(--text)}',
    '.inventory-pips{display:inline-flex;gap:2px}.inventory-pips i{width:5px;height:9px;border-radius:1.5px;background:rgba(255,255,255,.14)}.inventory-pips i.on{background:var(--signal)}',
    '.inventory-own{font-size:10.5px;color:var(--ok);border:1px solid rgba(143,227,162,.5);border-radius:5px;padding:2px 5px}',
    '.inventory-desc{margin:3px 0 0;font-size:12.5px;line-height:1.4;color:var(--dim)}',
    '.inventory-stats{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:11px}',
    '.inventory-stat{display:inline-flex;gap:5px;align-items:baseline}.inventory-stat b{font-weight:600;color:var(--cold)}',
    '.inventory-req{margin:0;padding:0;list-style:none;font-size:12px;line-height:1.4;color:var(--signal)}',
    '.inventory-req li{padding-left:16px;position:relative}.inventory-req li::before{content:"";position:absolute;left:2px;top:.42em;width:7px;height:7px;border:1.5px solid var(--signal);border-radius:2px}',
    '.inventory-buy{display:flex;align-items:center;gap:8px;justify-content:space-between}',
    '.inventory-cost{display:flex;flex-wrap:wrap;gap:4px;min-width:0}',
    '.btn.sm.inventory-make{flex:none;min-height:40px;display:inline-flex;align-items:center;gap:7px}.inventory-make .mono{font-size:11px;font-weight:500;opacity:.8}',
    '.inventory-why{font-size:11.5px;color:var(--warn);line-height:1.3}',
    '.inventory-basis summary{cursor:pointer;display:flex;align-items:center;gap:7px;font-size:12px;color:var(--dim);min-height:40px;list-style:none;border-top:1px solid var(--line)}',
    '.inventory-basis summary::-webkit-details-marker{display:none}',
    '.inventory-basis summary::after{content:"+";margin-left:auto;font:600 14px/1 var(--f-mono)}.inventory-basis[open] summary::after{content:"–"}',
    '.inventory-basis p{margin:0 0 2px;font-size:12px;line-height:1.45;color:var(--text);opacity:.85}',
    '.inventory-empty{padding:14px 10px;border:1px dashed var(--line);border-radius:var(--r);text-align:center}.inventory-empty p{margin:0 0 8px;font-size:13px;line-height:1.45;color:var(--dim)}',
    '.inventory-group{display:flex;flex-direction:column;gap:6px}',
    '.inventory-ghead{display:flex;align-items:baseline;gap:8px;border-bottom:1px solid var(--line);padding-bottom:4px}',
    '.inventory-ghead h3{margin:0;font:700 12px/1.2 var(--f-display);letter-spacing:.1em;text-transform:uppercase;color:var(--cold)}',
    '.inventory-all,.inventory-form{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:11.5px}',
    '.inventory-unit{border:1px solid var(--line);border-radius:10px;padding:7px 8px;display:flex;flex-direction:column;gap:6px;background:rgba(255,255,255,.03)}',
    '.inventory-unit.dead{opacity:.55}',
    '.inventory-urow{display:flex;align-items:center;gap:8px;min-width:0}',
    '.inventory-uname{background:none;border:0;padding:0;min-height:40px;color:var(--text);font:600 13.5px/1.2 var(--f-display);cursor:pointer;text-align:left;white-space:nowrap}',
    '.inventory-ustate{margin-left:auto;font-size:11px;color:var(--ok);text-align:right;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.inventory-rename{display:flex;gap:6px;flex:1 1 auto;min-width:0}',
    '.inventory-input{flex:1 1 auto;min-width:0;width:60px;min-height:40px;border-radius:8px;border:1px solid var(--signal);background:rgba(0,0,0,.4);color:var(--text);font:500 16px/1 var(--f-body);padding:0 9px}',
    '.inventory-cmds{display:flex;flex-wrap:wrap;gap:5px;flex:1 1 auto}',
    '.btn.sm.inventory-cmd,.btn.sm.inventory-scrap,.inventory-rename .btn.sm{min-height:40px;padding:7px 10px}',
    '.btn.sm.inventory-cmd.on{border-color:var(--ok);color:var(--ok);background:rgba(143,227,162,.1)}',
    '.btn.sm.inventory-scrap{margin-left:auto;color:var(--dim)}.btn.sm.inventory-scrap.armed{color:var(--warn);border-color:var(--warn)}',
    '.inventory-gains{position:absolute;left:calc(12px + var(--sal));bottom:16px;display:flex;flex-direction:column-reverse;gap:4px;align-items:flex-start;pointer-events:none}',
    '.inventory-gain{display:inline-flex;align-items:center;gap:6px;padding:5px 10px 5px 8px;border-radius:999px;background:rgba(10,14,24,.72);border:1px solid var(--line);font:500 12px/1 var(--f-body);color:var(--text);transition:opacity .45s, transform .45s;animation:inventory-in .25s ease-out}',
    '.inventory-gain i{width:8px;height:8px;border-radius:50%}.inventory-gain b{color:var(--ok);font-weight:600}',
    '.inventory-gain.out{opacity:0;transform:translateY(-6px)}',
    '@keyframes inventory-in{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:none}}',
    'body.touch .inventory-gains{flex-direction:column}',
    '@media (prefers-reduced-motion: reduce){.inventory-gain{animation:none;transition:none}.inventory-bar i{transition:none}}'
  ].join('\n');

  // ------------------------------------------------------------------ registrering
  var lastNow = 0, tickAcc = 0, saveT = 0;
  HR.register({
    id: 'inventory',
    init: function () {
      gainBox = el('div', { class: 'inventory-gains', 'aria-hidden': 'true' }); if (HR.ui.fx) HR.ui.fx.appendChild(gainBox);
      panel = HR.ui.addPanel({
        id: 'build', label: 'Bygg', title: 'Verkstad', icon: '⚒', help: 'Verkstaden: se dina råvaror, bygg verktyg, moduler, drönare, robotar och skepp, och ge order till det du har byggt.',
        build: buildPanel,
        onOpen: function () {
          uiFlags = 7; render();
          if (!S.said.open) { S.said.open = 1; dirty = true; HR.say('Det här är verkstaden. Samla råvaror, bygg det ritningarna visar och ge sedan order till dina enheter under Mina enheter. Streckade kort är låsta och visar vad som krävs.', { tone: 'info', key: 'inv-open' }); }
        },
        onClose: function () { armed = null; renaming = null; }
      });
      applyShip(false);
      if (awayNote && awayNote.made.length) { awayNote.made.forEach(function (b) { try { if (b) complete(b); } catch (e) { fail('away', e); } }); awayNote.made = []; }
      HR.bus.on('ready', function () { try { applyShip(true); scanUnlocks(true); } catch (e) { fail('ready', e); } });
      HR.bus.on('start', function () {
        lastNow = performance.now();
        if (awayNote && awayNote.got) {
          var n = awayNote; awayNote = null;
          setTimeout(function () {
            var parts = []; for (var k in n.got) parts.push(num(n.got[k]) + ' ' + resName(k).toLowerCase());
            if (parts.length) HR.say('Medan du var borta i ' + Math.max(1, n.mins) + ' min bröt dina enheter ' + parts.slice(0, 4).join(', ') + '. Allt ligger i lastrummet.', { tone: 'ok', key: 'inv-away' });
          }, 9000);
        }
      });
      HR.bus.on('place:enter', function (p) {
        var pl = p && p.place; if (!pl) return;
        if (typeof pl === 'string') { visit(pl); return; }
        visit(pl.id); var tg = pl.tags; if (typeof tg === 'string') tg = [tg]; if (Array.isArray(tg)) tg.forEach(visit);
      });
      ['contact', 'rep', 'flag', 'quest:done', 'hyper'].forEach(function (e) { HR.bus.on(e, function () { unlockT = Math.min(unlockT, 0.3); }); });
      HR.bus.on('discover', function () { unlockT = Math.min(unlockT, 1); });
      var flush = function () { try { persist(); } catch (e) {} };
      window.addEventListener('pagehide', flush); document.addEventListener('visibilitychange', function () { if (document.hidden) flush(); });
    },
    update: function (dt) {
      var now = performance.now(), real = lastNow ? Math.min(AWAY_MAX, Math.max(0, (now - lastNow) / 1000)) : dt; lastNow = now;
      if (S.jobs.length) {      // byggkö: bara första jobbet byggs
        var j = S.jobs[0]; j.done += real * rate();
        if (j.done >= j.dur) { S.jobs.shift(); var b = BPI[j.id]; emit('build:progress', { id: j.id, t: 1, index: 0 }); if (b) complete(b); uiFlags |= 7; uiT = 1; }
      }
      progT += real;
      if (progT >= 0.2) {
        progT = 0;
        if (S.jobs.length) { var j0 = S.jobs[0]; emit('build:progress', { id: j0.id, t: j0.dur > 0 ? Math.min(1, j0.done / j0.dur) : 1, index: 0 }); if (panel && panel.isOpen) updateJobBars(); }
        if (ui.note && panel && panel.isOpen && ui.note.classList.contains('on') !== !!HR.build.atWorkbench) uiFlags |= 6;
      }
      tickAcc += real;
      if (tickAcc >= 1) { mineTick(tickAcc, false); tickAcc = 0; }
      unlockT -= real; if (unlockT <= 0) { unlockT = 2; scanUnlocks(false); }
      if (armed != null) { armedT -= real; if (armedT <= 0) { armed = null; uiFlags |= 4; } }
      uiT += real; if (uiFlags && uiT >= 0.25) { uiT = 0; if (panel && panel.isOpen) render(); }
      updateGains(real);
      saveT += real; if (saveT >= 3) { saveT = 0; if (dirty || S.jobs.length) persist(); }
    }
  });
})();
