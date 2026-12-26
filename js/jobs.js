/* Hyperrealm — jobs.js  (modul-id 'jobs')
   Uppdragstavlan: en upprepbar kärnloop utanför berättelsen. Fraktioner (HR_DATA.beings.factions)
   lägger ut slumpade kontrakt på tavlor; spelaren tar dem, gör jobbet med spelets vanliga system och
   får krediter, rykte och ibland en ritning. Krediterna går till butiken (råvarupaket, skeppsmodul-
   ritningar, HUD-färg och skeppslack) och klarade jobb ger Frilansrang med förmåner.

   TAVLOR      'port-asfalt'  (tar över city.js interact 'noticeboard'; hamnens fasta anslag nås via en knapp)
               'knutpunkten'  (tar över station.js interact 'job-terminal'; stationens fasta jobb via en knapp)
               'world:<id>'   egen hologramkiosk "Uppdragstavlan" bredvid rampen (läggs in vid 'place:enter')
               Saknas interacten läggs en egen kiosk vid rampen. 3–5 erbjudanden per tavla, nya var 15:e spelminut.
   NÅS ÄVEN    tangent J (dator) · HR.menu.add({id:'jobs'}) om settings.js finns · kontraktschipet i #side.
               Utanför en tavla visas aktiva kontrakt, butiken och rangen (nya kontrakt tas vid en tavla).

   JOBBTYPER och exakt vad de lyssnar på
     frakt     lastar X kg av en råvara i lastrummet (HR.inv.add) · 'place:enter' på målplatsen lägger en
               interact "Lämna last" (id 'jobs-deliver') vid rampen; den tar godset (HR.inv.take) och klarar jobbet.
     gruv      lämna N kg av en råvara · lämnas in med knappen "Lämna in" när tavlan öppnas på en tavleplats.
     skan      läs av K olika mål på en yta · 'tool:use' {id:'skanner', target} med target.place === ytan,
               samt 'discover' {id} med prefixet '<ytans plats-id>:'.
     signal    flyg nära en stjärna och håll mottagaren på en spektrallinje i 4 s · update(): HR.player.position,
               HR.state.freq och HR.state.mode; även 'signal:lock' {entity} nära stjärnan på rätt frekvens.
     bygg      bygg en enhet åt en fraktion · 'build:made' {id}.
     forsvar   (bara om HR.combat finns) slå tillbaka en våg nära en kropp · 'combat:win' 'combat:victory'
               'combat:cleared' 'combat:wave:cleared' 'combat:end'/'combat:wave:end' {win|won|result:'win'}.
     diplo     lämna ett meddelande · 'dialog:open' {tree} med tree.id === kontraktets träd.

   API   HR.jobs = { open(tab?, boardId?), offers(boardId), active(), accept(jobId), complete(jobId),
                     abandon(jobId), pin(jobId), rank() -> {i, name, done, next}, credits(),
                     generate(boardId, force) (test), state (sparat läge, läs bara) }
   HÄNDELSER  'job:offers'{board} 'job:accept'{job} 'job:progress'{job} 'job:done'{job, reward}
              'job:fail'{job, reason:'time'|'abandon'} 'job:rank'{rank, name} 'job:buy'{id, kind}
              'cosmetic'{kind:'hud'|'paint', value, name, restored?}
   SPARAT     HR.save 'jobs' = { v, clock, seq, boards, active, done, completed, earned, pinned, owned, hud, paint }
   CSS        sätter --signal (HUD-accent) på :root när spelaren valt en HUD-färg. */
(function () {
  'use strict';
  var HR = window.HR; if (!HR) return;
  var THREE = HR.THREE, U = HR.util;
  var SAVE = 'jobs', REFRESH_MIN = 15;
  function fail(w, e) { if (HR.fail) HR.fail('jobs:' + w, e); }
  function el(t, a, c) { return HR.ui.el(t, a, c); }
  function say(t, o) { try { HR.say(t, o || {}); } catch (e) {} }
  function toast(t, tone) { try { HR.ui.toast(t, tone); } catch (e) {} }
  function blip(k) { try { if (HR.audio && HR.audio.blip) HR.audio.blip(k); } catch (e) {} }
  function emit(e, p) { try { HR.bus.emit(e, p); } catch (x) {} }
  function num(n) { return U.fmtNum(Math.round(n), 0); }
  function D() { return HR.data || window.HR_DATA || {}; }
  function beings() { return D().beings || null; }
  function lower(s) { s = String(s || ''); return s.charAt(0).toLowerCase() + s.slice(1); }

  // ================================================================ sparat läge
  function fresh() { return { v: 1, clock: 0, seq: 1, boards: {}, active: [], done: {}, completed: 0, earned: 0, pinned: null, owned: {}, hud: 'amber', paint: 'grafit', rankSeen: 0 }; }
  var S = fresh();
  (function () {
    var s = HR.save.get(SAVE, null);
    if (s && typeof s === 'object') for (var k in S) if (s[k] != null && typeof s[k] === typeof S[k]) S[k] = s[k];
    if (!Array.isArray(S.active)) S.active = [];
  })();
  var dirty = false, saveT = 0;
  function save(now) { dirty = true; if (now) flush(); }
  function flush() { dirty = false; saveT = 0; try { HR.save.set(SAVE, S); } catch (e) {} }

  // ================================================================ rang
  var RANKS = [
    { name: 'Frilansare', need: 0, perk: 'Grundnivå: 3 kontrakt per tavla, 3 aktiva åt gången.' },
    { name: 'Pålitlig', need: 3, perk: '+10 % lön och 4 kontrakt per tavla.' },
    { name: 'Erfaren', need: 7, perk: 'Fraktnät: fraktgods får plats även när lastrummet är fullt. 4 aktiva kontrakt. Ritningen Utökat lastrum.' },
    { name: 'Veteran', need: 12, perk: 'Verkstadsrabatt: 10 % av byggkostnaden tillbaka. +20 % lön.' },
    { name: 'Legend', need: 20, perk: '5 kontrakt per tavla, +30 % lön och ritningen Extra fusionsmotor.' }
  ];
  function rankIndex() { var i = 0; for (var k = 0; k < RANKS.length; k++) if (S.completed >= RANKS[k].need) i = k; return i; }
  function rankInfo() { var i = rankIndex(), nx = RANKS[i + 1] || null; return { i: i, name: RANKS[i].name, done: S.completed, next: nx ? nx.need : null, nextName: nx ? nx.name : null }; }
  function payMul() { var i = rankIndex(); return i >= 4 ? 1.3 : i >= 3 ? 1.2 : i >= 1 ? 1.1 : 1; }
  function offerCount() { var i = rankIndex(); return i >= 4 ? 5 : i >= 1 ? 4 : 3; }
  function maxActive() { return rankIndex() >= 2 ? 4 : 3; }
  function cargoForce() { return rankIndex() >= 2; }

  // ================================================================ hjälpare: data
  function faction(id) { var b = beings(); try { return b && b.fn && b.fn.faction ? b.fn.faction(id) : null; } catch (e) { return null; } }
  function facName(id) { var f = faction(id); if (f) return f.name; try { if (HR.rep && HR.rep.info) { var i = HR.rep.info(id); if (i && i.name) return i.name; } } catch (e) {} return id; }
  function facColor(id) { var f = faction(id); return (f && f.color) || '#9fd8ff'; }
  function kindRec(id) { var b = beings(); try { return b && b.fn && b.fn.kind ? b.fn.kind(id) : null; } catch (e) { return null; } }
  function nameGroup(kind) {
    var k = String(kind || ''), r = kindRec(k), c = r && r.category;
    if (/grey|hybrid/.test(k)) return 'grey'; if (/mantis/.test(k)) return 'mantis'; if (/nordic|tall-white/.test(k)) return 'nordic';
    if (/reptil/.test(k)) return 'reptilian'; if (c === 'human' || k === 'cyborg') return 'human'; if (c === 'ai' || k === 'uploaded-mind') return 'ai';
    if (c === 'machine') return 'robot'; return 'generic';
  }
  function giverName(kind, rnd) { var b = beings(); try { if (b && b.fn && b.fn.name) return b.fn.name(nameGroup(kind), rnd); } catch (e) {} return 'Okänd uppdragsgivare'; }
  function resName(id) { try { return HR.inv && HR.inv.name ? HR.inv.name(id) : id; } catch (e) { return id; } }
  function count(id) { try { return HR.inv ? HR.inv.count(id) : 0; } catch (e) { return 0; } }
  function credits() { return count('credits'); }
  function bpRec(id) { try { return HR.build && HR.build.get ? HR.build.get(id) : null; } catch (e) { return null; } }
  function bpName(id) { var b = bpRec(id); return b ? b.name : id; }
  function owns(id) { try { return !!(HR.build && HR.build.owns && HR.build.owns(id)); } catch (e) { return false; } }
  function pick(rnd, a) { return a[Math.min(a.length - 1, Math.floor(rnd() * a.length))]; }
  function ent(id) { try { return HR.world && HR.world.get ? HR.world.get(id) : null; } catch (e) { return null; } }
  function placeName(pid) {
    var p = HR.places && HR.places.get ? HR.places.get(pid) : null; if (p && p.name) return p.name;
    try { var s = HR.sites && HR.sites.get ? HR.sites.get(pid) : null; if (s && s.label) return s.label; } catch (e) {}
    return pid;
  }
  function siteFor(pid) {
    try { var l = HR.sites && HR.sites.list ? HR.sites.list() : []; for (var i = 0; i < l.length; i++) if (l[i].placeId === pid) return l[i]; } catch (e) {}
    return null;
  }
  function siteOpen(s) { if (!s) return false; try { return !s.available || !!s.available(); } catch (e) { return false; } }
  function bodyOfPlace(pid) { var s = siteFor(pid); return s ? s.body : null; }

  // ================================================================ tavlor
  var FOLK_FAC = { greys: 'de-stilla', mantis: 'kupan', nordics: 'ljusfolket' };
  var FOLK_KIND = { greys: 'grey', mantis: 'mantis', nordics: 'nordic' };
  var BOARD_DEF = {
    'port-asfalt': { name: 'Port Asfalt', factions: ['asfaltsgillet', 'asfaltsgillet', 'akademin', 'fjallhovet', 'besattningen'], wrap: 'noticeboard', legacy: 'Hamnens egna anslag', legacyFn: function () { return HR.city && HR.city.openBoard; } },
    'knutpunkten': { name: 'Knutpunkten', factions: ['akademin', 'kretsen', 'overforda', 'vattenhalet', 'ljusfolket', 'de-stilla'], wrap: 'job-terminal', legacy: 'Stationens fasta jobb', legacyFn: function () { return HR.station && HR.station.openJobs; } }
  };
  function boardDef(id) {
    if (BOARD_DEF[id]) return BOARD_DEF[id];
    if (!/^world:/.test(id)) return null;
    var w = id.slice(6), b = beings(), link = b && b.speciesLink && b.speciesLink[w];
    var fac = FOLK_FAC[w] || (link && link.faction) || null;
    if (!fac && b && b.factions) b.factions.forEach(function (f) { if (!fac && f.species && f.species.indexOf(w) >= 0) fac = f.id; });
    var kind = FOLK_KIND[w] || (link && link.kind) || null;
    return BOARD_DEF[id] = { name: placeName(id), factions: [fac || 'species:' + w], kind: kind, world: w };
  }
  function isBoardPlace(pid) { return !!pid && (pid === 'port-asfalt' || pid === 'knutpunkten' || /^world:/.test(pid)); }
  function boardList() {
    var out = ['port-asfalt', 'knutpunkten'];
    try { if (HR.alienworlds && HR.alienworlds.list) HR.alienworlds.list().forEach(function (w) { if (w.open) out.push(w.placeId || ('world:' + w.id)); }); } catch (e) {}
    return out;
  }

  // ================================================================ mål för jobb
  var COMMON = ['iron-nickel', 'silicon', 'carbon', 'water-ice', 'copper', 'titanium'];
  var VALUE = { 'iron-nickel': 2.4, silicon: 2.8, carbon: 2.4, 'water-ice': 2.2, copper: 3.6, titanium: 4.2 };
  var DIPLO = [
    { tree: 'port-harbour', npc: 'Bror Kvist', kind: 'human-colonist', place: 'port-asfalt' },
    { tree: 'port-teahouse', npc: 'Vendela', kind: 'human-colonist', place: 'port-asfalt' },
    { tree: 'port-scientist', npc: 'Naima Lindqvist', kind: 'human-scientist', place: 'port-asfalt' },
    { tree: 'port-veteran', npc: 'Maj Holmér', kind: 'human-spacer', place: 'port-asfalt' },
    { tree: 'port-trader', npc: 'Yrsa Kopparhand', kind: 'human-trader', place: 'port-asfalt' },
    { tree: 'knut-varv', npc: 'Embla Dahl', kind: 'cyborg', place: 'knutpunkten' },
    { tree: 'knut-maklare', npc: 'Noor Haddad', kind: 'human-trader', place: 'knutpunkten' },
    { tree: 'ai-archive', npc: 'Lod, stationens AI', kind: 'ship-ai', place: 'knutpunkten' },
    { tree: 'knut-korp', npc: 'Mossa', kind: 'uplifted-animal', place: 'knutpunkten' },
    { tree: 'meet-nordic', npc: 'Aurela av Sjustjärnorna', kind: 'nordic', place: 'knutpunkten' }
  ];
  var BYGG = ['spanardronare', 'foljeoga', 'gruvdronare', 'reladronare', 'reparationsdronare', 'arbetare', 'bandlastare', 'mikrosvarm', 'skanner', 'fabrikatorn'];
  var GRANTS = ['storantenn', 'lastrum', 'foljeoga', 'gruvdronare', 'reladronare', 'reparationsdronare', 'mikrosvarm', 'bandlastare', 'skold', 'extramotor'];

  function destCandidates(from) {
    var out = [];
    ['port-asfalt', 'knutpunkten'].forEach(function (p) { if (p !== from && HR.places && HR.places.get(p)) out.push({ id: p, bonus: 20, w: 6 }); });
    try {
      (HR.sites && HR.sites.list ? HR.sites.list() : []).forEach(function (s) {
        if (!s.placeId || s.placeId === from || !siteOpen(s)) return;
        var e = ent(s.body), d = e && e.position ? e.position.length() : 9e9;
        if (/^surface:/.test(s.placeId) && d < 3000) out.push({ id: s.placeId, bonus: 20 + Math.round(d / 40), w: d < 700 ? 1.2 : 0.4 });
        else if (/^world:/.test(s.placeId)) out.push({ id: s.placeId, bonus: 50 + Math.round(Math.min(d, 6000) / 60), w: 1.5 });
      });
    } catch (e) { fail('dest', e); }
    return out;
  }
  function wpick(rnd, list) { var t = 0, i; for (i = 0; i < list.length; i++) t += list[i].w; var r = rnd() * t; for (i = 0; i < list.length; i++) { r -= list[i].w; if (r <= 0) return list[i]; } return list[list.length - 1]; }
  function scanCandidates() {
    var out = [];
    try { (HR.sites && HR.sites.list ? HR.sites.list() : []).forEach(function (s) { if (s.placeId && /^surface:/.test(s.placeId) && siteOpen(s)) { var e = ent(s.body); if (e && e.position && e.position.length() < 1700) out.push(s.placeId); } }); } catch (e) {}
    return out;
  }
  function starCandidates() {
    var out = [], L = (HR.world && HR.world.list) || [];
    for (var i = 0; i < L.length; i++) { var e = L[i]; if (!e || e.kind !== 'star' || e.type === 'remnant' || !e.position) continue; if (e.existsLogT && !(HR.state.logT >= e.existsLogT[0] && HR.state.logT <= e.existsLogT[1])) continue; if (e.position.length() < 3200) out.push(e); }
    return out;
  }
  function lineCandidates() { var L = (D().spectrum && D().spectrum.lines) || []; return L.filter(function (l) { return l && (l.kind === 'line' || l.kind === 'maser') && l.freq > 1e8 && l.freq < 3e10; }); }

  // ================================================================ generering
  function newId(board) { return 'j' + (S.seq++) + '-' + U.hash(board + S.clock).toString(36).slice(0, 4); }
  function giverFor(def, rnd) {
    var fac = pick(rnd, def.factions), f = faction(fac), kind = def.kind || (f && f.kinds && f.kinds.length ? pick(rnd, f.kinds) : 'human-trader');
    return { faction: fac, kind: kind, name: giverName(kind, rnd), seed: Math.floor(rnd() * 9) };
  }
  var PITCH = {
    frakt: ['Lasten måste fram i tid. Ingen frågar vad som är i lådorna, men det är bara {res}.', 'Vi har ont om fraktare. Ta det här, så minns vi dig.', 'Varsamt med godset. Det är någons hela vecka.'],
    gruv: ['Verkstaden står still utan {res}. Vi betalar bra.', 'Bryt det själv eller köp det, mig kvittar det – bara det kommer.'],
    skan: ['Vi vill ha en karta över vad som ligger i marken där. Ingen har varit där med en skanner på länge.', 'Läs av fyndigheterna åt oss. Vi säljer kartan vidare.'],
    signal: ['Något svarar på den linjen vid {star}. Vi vill ha en ren inspelning.', 'Ställ in, håll kvar, kom tillbaka. Enklaste jobbet på tavlan.'],
    bygg: ['Vi behöver se en fungerande {bp}. Bygg en, så betalar vi för ritningsdatan.', 'Visa att din verkstad duger: bygg en {bp}.'],
    diplo: ['Ett meddelande till {npc}. Personligen, inte över radio.', 'Det här ska fram till {npc}. Läs det inte.'],
    forsvar: ['Något anfaller trafiken vid {body}. Håll dem borta en stund.']
  };
  function fill(s, p) { return String(s).replace(/\{(\w+)\}/g, function (_, k) { return p[k] != null ? p[k] : ''; }); }

  function genJob(board, rnd, type) {
    var def = boardDef(board); if (!def) return null;
    var g = giverFor(def, rnd), j = { id: newId(board), type: type, board: board, giver: g, state: 'offer', p: {}, made: S.clock };
    var p = j.p, credits = 0, mins = 45;
    if (type === 'frakt') {
      var ds = destCandidates(board); if (!ds.length) return null;
      var d = wpick(rnd, ds); p.res = pick(rnd, ['water-ice', 'carbon', 'silicon', 'iron-nickel', 'copper']); p.kg = 10 + Math.floor(rnd() * 6) * 5;
      p.dest = d.id; p.destName = placeName(d.id); p.body = bodyOfPlace(d.id);
      credits = 45 + p.kg * 1.2 + d.bonus; mins = 50;
      j.title = 'Frakt: ' + p.kg + ' kg ' + lower(resName(p.res)) + ' till ' + p.destName;
      j.how = 'Godset lastas i ditt lastrum när du tar jobbet. Landa i ' + p.destName + ' och använd «Lämna last» vid rampen.';
    } else if (type === 'gruv') {
      p.res = pick(rnd, COMMON); p.n = 12 + Math.floor(rnd() * 5) * 4;
      credits = 35 + p.n * (VALUE[p.res] || 3); mins = 60;
      j.title = 'Leverans: ' + p.n + ' kg ' + lower(resName(p.res));
      j.how = 'Bryt ' + lower(resName(p.res)) + ' med gruvlasern på en planetyta (eller köp i butiken) och lämna in vid en uppdragstavla.';
    } else if (type === 'skan') {
      var sc = scanCandidates(); if (!sc.length) return null;
      p.place = pick(rnd, sc); p.placeName = placeName(p.place); p.body = bodyOfPlace(p.place); p.need = 3; p.seen = {};
      credits = 85 + Math.floor(rnd() * 4) * 10; mins = 50;
      j.title = 'Kartläggning: ' + p.placeName;
      j.how = 'Landa på ' + p.placeName + ', ta fram handskannern och läs av ' + p.need + ' olika fyndigheter eller föremål.' + (hasScanner() ? '' : ' Du behöver bygga Handskannern först (Bygg → Verktyg).');
    } else if (type === 'signal') {
      var st = starCandidates(), ls = lineCandidates(); if (!st.length || !ls.length) return null;
      var e = pick(rnd, st), l = pick(rnd, ls.slice(0, 8));
      p.star = e.id; p.starName = e.name || e.id; p.body = e.id; p.line = l.id; p.lineName = l.name; p.freq = l.freq; p.range = Math.max(450, Math.round((e.radius || 0) * 8)); p.hold = 0; p.needHold = 4;
      credits = 100 + Math.round(Math.min(60, e.position.length() / 50)); mins = 45;
      j.title = 'Signaljakt vid ' + p.starName;
      j.how = 'Flyg inom ' + num(p.range) + ' enheter från ' + p.starName + ', ställ mottagaren på ' + l.name + ' (' + U.fmtFreq(l.freq) + ') och håll kvar i ' + p.needHold + ' sekunder.';
    } else if (type === 'bygg') {
      var opts = BYGG.filter(function (id) {
        var b = bpRec(id); if (!b || !owns(id)) return false;
        try { var a = HR.build.available(id); if (a && a.missingReq && a.missingReq.length) return false; } catch (x) {}
        if (b.category === 'tool' && HR.inv && HR.inv.hasItem(id)) return false;
        return true;
      });
      if (!opts.length) return null;
      p.bp = pick(rnd, opts); p.bpName = bpName(p.bp);
      var kg = 0, c = (bpRec(p.bp) || {}).cost || {}; for (var k in c) kg += +c[k] || 0;
      credits = Math.min(170, 45 + kg * 0.6); mins = 60;
      j.title = 'Beställning: ' + p.bpName;
      j.how = 'Bygg en ' + p.bpName + ' i panelen Bygg. När bygget är klart räknas kontraktet och lönen betalas ut.';
    } else if (type === 'diplo') {
      var dl = DIPLO.filter(function (x) { if (board === x.place) return false; try { return !!(HR.dialog && HR.dialog.find && HR.dialog.find(x.tree)); } catch (e2) { return false; } });
      if (!dl.length) return null;
      var t = pick(rnd, dl); p.tree = t.tree; p.npc = t.npc; p.place = t.place; p.placeName = placeName(t.place); p.body = bodyOfPlace(t.place);
      credits = 70 + Math.floor(rnd() * 4) * 8; mins = 45;
      j.title = 'Budbärare till ' + t.npc;
      j.how = 'Ta meddelandet till ' + t.npc + ' i ' + p.placeName + ' och prata med ' + t.npc.split(',')[0] + '. Det räknas när samtalet börjar.';
    } else if (type === 'forsvar') {
      if (!HR.combat) return null;
      try { if (HR.combat.peaceful && HR.combat.peaceful()) return null; } catch (e4) {}
      var bs = starCandidates().concat((HR.world.list || []).filter(function (e3) { return e3 && e3.kind === 'planet' && e3.position && e3.position.length() < 3000; }));
      if (!bs.length) return null;
      var b2 = pick(rnd, bs); p.body = b2.id; p.bodyName = b2.name || b2.id; p.range = 1500;
      credits = 160; mins = 35;
      j.title = 'Försvar vid ' + p.bodyName;
      j.how = 'Flyg till ' + p.bodyName + ' och slå tillbaka anfallsvågen som dyker upp där.';
    } else return null;
    var pl = PITCH[type] || ['']; j.pitch = fill(pick(rnd, pl), { res: lower(resName(p.res)), star: p.starName, bp: p.bpName, npc: p.npc, body: p.bodyName });
    j.reward = { credits: Math.round(credits / 5) * 5, rep: 3 + Math.floor(rnd() * 5), bp: null };
    if (rnd() < 0.22) { var gs = GRANTS.filter(function (id) { return bpRec(id) && !owns(id); }); if (gs.length) j.reward.bp = pick(rnd, gs); }
    j.minutes = mins;
    return j;
  }
  function hasScanner() { try { return !!(HR.inv && HR.inv.hasItem('skanner')); } catch (e) { return false; } }
  var TYPE_W = { frakt: 3, gruv: 2, skan: 2, signal: 2, bygg: 2, diplo: 2, forsvar: 2 };
  function generate(board, force) {
    var b = S.boards[board];
    if (!force && b && b.offers && S.clock - b.gen < REFRESH_MIN && b.offers.length) return b.offers;
    var rnd = U.rng(U.hash(board + ':' + S.seq + ':' + Math.floor(S.clock))), offers = [], used = {}, want = offerCount(), tries = 0;
    while (offers.length < want && tries++ < 40) {
      var pool = []; for (var t in TYPE_W) { var w = TYPE_W[t]; if (used[t]) w = w / 4; if (t === 'skan' && !hasScanner()) w *= 0.3; for (var i = 0; i < Math.ceil(w * 4); i++) pool.push(t); }
      var type = pick(rnd, pool), j = null;
      try { j = genJob(board, rnd, type); } catch (e) { fail('gen:' + type, e); }
      if (j) { used[type] = 1; offers.push(j); }
    }
    S.boards[board] = { gen: S.clock, offers: offers };
    save(); emit('job:offers', { board: board });
    return offers;
  }

  // ================================================================ livscykel
  function findActive(id) { for (var i = 0; i < S.active.length; i++) if (S.active[i].id === id) return S.active[i]; return null; }
  function accept(id) {
    var job = null, bd = null;
    for (var b in S.boards) { var o = S.boards[b].offers || []; for (var i = 0; i < o.length; i++) if (o[i].id === id) { job = o[i]; bd = S.boards[b]; } }
    if (!job || job.state !== 'offer') return false;
    if (S.active.length >= maxActive()) { toast('Du har redan ' + S.active.length + ' kontrakt. Gör klart eller släpp ett först.', 'warn'); return false; }
    if (job.type === 'frakt') {
      var over = 0; try { over = HR.inv.add(job.p.res, job.p.kg, { silent: true, force: cargoForce() }); } catch (e) { fail('frakt-add', e); return false; }
      if (over > 0) { try { HR.inv.take(job.p.res, job.p.kg - over); } catch (e2) {} toast('Godset får inte plats: frigör ' + num(over) + ' kg i lastrummet först.', 'warn'); blip('warn'); return false; }
      toast(job.p.kg + ' kg ' + lower(resName(job.p.res)) + ' lastat.', 'ok');
    }
    bd.offers.splice(bd.offers.indexOf(job), 1);
    job.state = 'active'; job.start = S.clock; job.due = S.clock + job.minutes; job.warned = false;
    S.active.push(job); if (!S.pinned || !findActive(S.pinned)) S.pinned = job.id;
    save(true); emit('job:accept', { job: job }); blip('ok');
    if (S.pinned === job.id) waypoint(job);
    say('Kontraktet är ditt: ' + job.title + '. ' + job.how, { tone: 'info', key: 'jobs-accept-' + job.type, cooldown: 600 });
    refreshChip(true);
    return true;
  }
  function payout(job) {
    var r = job.reward || {}, c = Math.round((r.credits || 0) * payMul() / 5) * 5, rep = r.rep || 0;
    try { if (HR.inv) HR.inv.add('credits', c, { silent: true }); } catch (e) { fail('pay', e); }
    try { if (HR.rep && rep) HR.rep.add(job.giver.faction, rep, 'kontrakt'); } catch (e) {}
    var bpTxt = '';
    if (r.bp) { try { if (HR.build && HR.build.grant && HR.build.grant(r.bp, { silent: true })) bpTxt = ' Ritning: ' + bpName(r.bp) + '.'; } catch (e) {} }
    S.earned += c;
    return { credits: c, rep: rep, bp: r.bp || null, text: '+' + num(c) + ' kr, +' + rep + ' rykte hos ' + facName(job.giver.faction) + '.' + bpTxt };
  }
  function complete(id) {
    var job = typeof id === 'object' ? id : findActive(id);
    if (!job || job.state !== 'active' || S.done[job.id]) return false;
    job.state = 'done'; S.done[job.id] = 1;
    var i = S.active.indexOf(job); if (i >= 0) S.active.splice(i, 1);
    var before = rankIndex(); S.completed++;
    var rw = payout(job);
    if (S.pinned === job.id) { S.pinned = S.active.length ? S.active[0].id : null; if (S.pinned) waypoint(findActive(S.pinned)); }
    // håll S.done litet
    var keys = Object.keys(S.done); if (keys.length > 200) keys.slice(0, keys.length - 200).forEach(function (k) { delete S.done[k]; });
    save(true);
    toast('Kontrakt klart: ' + job.title + '. ' + rw.text, 'ok'); blip('ok');
    emit('job:done', { job: job, reward: rw });
    var after = rankIndex();
    if (after > before) rankUp(after);
    else say(pick(Math.random, ['Snyggt. Lönen är överförd.', 'Klart och betalt. Tavlorna har fler jobb.', 'Kontraktet är uppfyllt. ' + facName(job.giver.faction) + ' kommer ihåg det.']), { tone: 'ok', key: 'jobs-done', cooldown: 90 });
    refreshChip(true); rerender();
    return true;
  }
  function rankUp(i) {
    var r = RANKS[i]; S.rankSeen = i;
    if (i >= 2) { try { HR.build.grant('lastrum', { silent: false }); } catch (e) {} }
    if (i >= 4) { try { HR.build.grant('extramotor', { silent: false }); } catch (e) {} }
    save(true);
    emit('job:rank', { rank: i, name: r.name });
    say('Ny frilansrang: ' + r.name + '. ' + r.perk, { tone: 'ok', priority: false });
    blip('lock');
  }
  function failJob(job, reason) {
    if (!job || job.state !== 'active') return;
    job.state = 'failed'; var i = S.active.indexOf(job); if (i >= 0) S.active.splice(i, 1);
    if (job.type === 'frakt') { var back = Math.min(count(job.p.res), job.p.kg); if (back > 0) try { HR.inv.take(job.p.res, back); } catch (e) {} }
    try { if (HR.rep) HR.rep.add(job.giver.faction, -1, reason === 'time' ? 'kontrakt försenat' : 'kontrakt släppt'); } catch (e) {}
    if (S.pinned === job.id) { S.pinned = S.active.length ? S.active[0].id : null; if (S.pinned) waypoint(findActive(S.pinned)); }
    save(true);
    toast(reason === 'time' ? 'Tiden för «' + job.title + '» gick ut. Ingen fara – tavlorna har fler jobb.' : 'Du släppte «' + job.title + '».' + (job.type === 'frakt' ? ' Godset går tillbaka.' : ''), 'warn');
    emit('job:fail', { job: job, reason: reason });
    refreshChip(true); rerender();
  }
  function progress(job) { emit('job:progress', { job: job }); save(); refreshChip(true); }

  // ================================================================ spårning per typ
  function progressText(j) {
    var p = j.p;
    switch (j.type) {
      case 'frakt': return 'Till ' + p.destName + ' · ' + num(Math.min(count(p.res), p.kg)) + '/' + p.kg + ' kg ombord';
      case 'gruv': return num(Math.min(count(p.res), p.n)) + '/' + p.n + ' kg ' + lower(resName(p.res));
      case 'skan': return Object.keys(p.seen || {}).length + '/' + p.need + ' avlästa på ' + p.placeName;
      case 'signal':
        var e = ent(p.star), d = e && HR.player ? HR.player.position.distanceTo(e.position) : null;
        if (p.hold > 0) return 'Håll ' + U.fmtFreq(p.freq) + ' · ' + p.hold.toFixed(1).replace('.', ',') + '/' + p.needHold + ' s';
        return (d != null && d > p.range ? num(d) + ' enh. kvar · ' : 'Ställ in ') + U.fmtFreq(p.freq);
      case 'bygg': return 'Bygg 1 ' + p.bpName;
      case 'diplo': return 'Prata med ' + p.npc.split(',')[0] + ' i ' + p.placeName;
      case 'forsvar': return 'Försvara vid ' + p.bodyName;
    }
    return '';
  }
  function canTurnIn(j, at) {
    if (j.type === 'gruv') return isBoardPlace(at) && count(j.p.res) >= j.p.n;
    if (j.type === 'frakt') return at === j.p.dest && count(j.p.res) >= j.p.kg;
    return false;
  }
  function turnIn(j, at) {
    if (!j || j.state !== 'active') return false;
    if (!canTurnIn(j, at)) {
      if (j.type === 'frakt' && at === j.p.dest) toast('Du saknar ' + num(j.p.kg - count(j.p.res)) + ' kg ' + lower(resName(j.p.res)) + ' av godset. Bryt eller köp mer.', 'warn');
      else if (j.type === 'gruv') toast('Du har ' + num(count(j.p.res)) + ' av ' + j.p.n + ' kg ' + lower(resName(j.p.res)) + '.', 'warn');
      blip('warn'); return false;
    }
    var need = j.type === 'gruv' ? j.p.n : j.p.kg;
    if (!HR.inv.take(j.p.res, need)) return false;
    return complete(j);
  }
  function hereId() { return HR.walk && HR.walk.active && HR.walk.place ? HR.walk.place.id : null; }

  function onToolUse(ev) {
    if (!ev || !/skanner/.test(String(ev.id || '')) || !ev.target) return;
    var t = ev.target, pid = t.place || hereId();
    S.active.forEach(function (j) {
      if (j.type !== 'skan' || j.p.place !== pid) return;
      var k = (t.label || 'mål') + '@' + (t.pos ? Math.round(t.pos.x) + ',' + Math.round(t.pos.z) : '');
      scanHit(j, k);
    });
  }
  function onDiscover(ev) {
    var id = ev && ev.id; if (!id) return;
    S.active.forEach(function (j) { if (j.type === 'skan' && id.indexOf(j.p.place + ':') === 0) scanHit(j, 'disc:' + id); });
  }
  function scanHit(j, key) {
    if (j.state !== 'active' || j.p.seen[key]) return;
    j.p.seen[key] = 1; var n = Object.keys(j.p.seen).length;
    if (n >= j.p.need) complete(j); else { toast('Avläst ' + n + '/' + j.p.need + ' för «' + j.title + '».', 'info'); progress(j); }
  }
  function onBuildMade(ev) {
    var id = ev && ev.id; if (!id) return;
    S.active.slice().forEach(function (j) { if (j.type === 'bygg' && j.p.bp === id) complete(j); });
  }
  function onBuildQueued(ev) {      // Veteran: verkstadsrabatt
    if (rankIndex() < 3 || !ev || !ev.id) return;
    var b = bpRec(ev.id); if (!b || !b.cost) return;
    var back = 0;
    for (var k in b.cost) { var n = Math.floor((+b.cost[k] || 0) * 0.1); if (n > 0) { try { HR.inv.add(k, n, { silent: true, force: true }); back += n; } catch (e) {} } }
    if (back > 0) toast('Verkstadsrabatt: 10 % av kostnaden tillbaka.', 'ok');
  }
  function onDialogOpen(ev) {
    var t = ev && ev.tree, id = t && (t.id || t); if (!id) return;
    S.active.slice().forEach(function (j) {
      if (j.type === 'diplo' && j.p.tree === id) { toast('Du lämnade meddelandet till ' + j.p.npc.split(',')[0] + '.', 'ok'); complete(j); }
    });
  }
  function onSignalLock(ev) {
    var e = ev && ev.entity; if (!e || !e.position) return;
    S.active.slice().forEach(function (j) {
      if (j.type !== 'signal') return; var star = ent(j.p.star); if (!star) return;
      var near = HR.player.position.distanceTo(star.position) < j.p.range;
      var fOk = e.freq && Math.abs(e.freq / j.p.freq - 1) < 0.004;
      if (near && (fOk || e.id === j.p.star)) complete(j);
    });
  }
  function onCombat(name) {
    return function (ev) {
      ev = ev || {};
      var win = /win|victory|cleared/.test(name) || ev.win === true || ev.won === true || ev.outcome === 'won' || ev.result === 'win' || ev.result === 'won' || ev.victory === true;
      if (!win) { if (/end/.test(name)) S.active.forEach(function (j) { if (j.type === 'forsvar' && j.p.started) { j.p.started = false; j.p.retryAt = S.clock + 1; save(); } }); return; }
      S.active.slice().forEach(function (j) {
        if (j.type !== 'forsvar') return; var b = ent(j.p.body);
        if (!b || !HR.player || HR.player.position.distanceTo(b.position) < j.p.range * 1.5 || j.p.started) complete(j);
      });
    };
  }
  var sigT = 0;
  function trackFlight(dt) {
    sigT += dt; if (sigT < 0.25) return; var step = sigT; sigT = 0;
    if (!HR.player || HR.state.mode !== 'flight') return;
    for (var i = 0; i < S.active.length; i++) {
      var j = S.active[i];
      if (j.type === 'signal') {
        var e = ent(j.p.star); if (!e) continue;
        var d = HR.player.position.distanceTo(e.position);
        if (d < j.p.range) {
          if (!j.p.near) { j.p.near = true; say('Du är framme vid ' + j.p.starName + '. Ställ mottagaren på ' + j.p.lineName + ' (' + U.fmtFreq(j.p.freq) + ') och håll kvar.', { tone: 'science', key: 'jobs-sig-' + j.id }); }
          if (Math.abs(HR.state.freq / j.p.freq - 1) < 0.004) { j.p.hold += step; if (j.p.hold >= j.p.needHold) { complete(j); return; } refreshChip(true); }
          else if (j.p.hold > 0) { j.p.hold = Math.max(0, j.p.hold - step * 0.5); }
        }
      } else if (j.type === 'forsvar' && !j.p.started && S.clock >= (j.p.retryAt || 0)) {
        var b = ent(j.p.body); if (!b || HR.player.position.distanceTo(b.position) > j.p.range) continue;
        j.p.started = true; save();
        var C = HR.combat;
        try {
          if (C && !C.active) {
            if (typeof C.start === 'function') C.start('raiders', { n: 2, hardline: true, source: 'jobs', near: b });
            else { var fn = C.startWave || C.spawnWave; if (typeof fn === 'function') fn.call(C, { near: b, source: 'jobs' }); }
          }
        } catch (er) { fail('combat-start', er); }
        say('Anfallsvågen vid ' + j.p.bodyName + ' är här. Slå tillbaka den.', { tone: 'warn', key: 'jobs-def-' + j.id });
      }
    }
  }
  function tickDeadlines() {
    for (var i = S.active.length - 1; i >= 0; i--) {
      var j = S.active[i]; if (!j || j.state !== 'active') continue;
      var left = j.due - S.clock;
      if (!j.warned && left < 5 && left > 0) { j.warned = true; toast('Fem minuter kvar på «' + j.title + '».', 'warn'); }
      if (left <= 0) failJob(j, 'time');
    }
  }

  // ================================================================ waypoint
  function targetOf(job) {
    if (!job) return null;
    var pid = job.p.dest || job.p.place || null, id = job.p.body || (pid && bodyOfPlace(pid)), e = id ? ent(id) : null;
    return e ? { ent: e, site: pid ? siteFor(pid) : null } : null;
  }
  function waypoint(job, engage) {
    var t = targetOf(job); if (!t) return false;
    try {
      if (HR.travel && typeof HR.travel.setTarget === 'function') { HR.travel.setTarget(t.ent, { label: job.title, source: 'jobs', site: t.site }); return true; }
      if (engage && HR.travel && typeof HR.travel.setCourse === 'function') return HR.travel.setCourse(t.ent, t.site || null) !== false;
      if (!engage) return false;
      if (HR.select) HR.select(t.ent);
      if (HR.state.mode === 'flight' && HR.flyTo) HR.flyTo(t.ent);
      return true;
    } catch (err) { fail('waypoint', err); return false; }
  }
  function pin(id) { var j = findActive(id); if (!j) return false; S.pinned = id; save(); waypoint(j); refreshChip(true); rerender(); return true; }

  // ================================================================ platser: tavlor och leverans
  var V3 = THREE.Vector3;
  function rampFrame(place) {
    var sp = (place.spawns && place.spawns.ramp) || place.spawn || { pos: [0, 0, 0], yaw: 0 }, a = sp.pos || [0, 0, 0];
    var pos = new V3(a.x != null ? a.x : a[0], a.y != null ? a.y : a[1], a.z != null ? a.z : a[2]), yaw = sp.yaw || 0;
    return { pos: pos, yaw: yaw, fwd: new V3(-Math.sin(yaw), 0, -Math.cos(yaw)), right: new V3(Math.cos(yaw), 0, -Math.sin(yaw)) };
  }
  function freeSpot(place, f, cands) {
    var C = place.colliders || [], best = null;
    for (var i = 0; i < cands.length; i++) {
      var p = f.pos.clone().addScaledVector(f.fwd, cands[i][0]).addScaledVector(f.right, cands[i][1]), ok = true;
      for (var k = 0; k < C.length; k++) { var b = C[k]; if (p.x > b[0] - 1.2 && p.x < b[3] + 1.2 && p.z > b[2] - 1.2 && p.z < b[5] + 1.2 && b[4] > f.pos.y + 0.3 && b[1] < f.pos.y + 2.5) { ok = false; break; } }
      if (place.bounds) { var B = place.bounds; if (p.x < B.minX + 1 || p.x > B.maxX - 1 || p.z < B.minZ + 1 || p.z > B.maxZ - 1) ok = false; }
      if (ok) { best = p; break; }
    }
    best = best || f.pos.clone().addScaledVector(f.fwd, cands[0][0]).addScaledVector(f.right, cands[0][1]);
    best.y = groundY(place, best.x, best.z, f.pos.y);
    return best;
  }
  function groundY(place, x, z, y) { try { if (place.groundAt) { var g = place.groundAt(x, z, y + 3); if (g != null && isFinite(g)) return g; } } catch (e) {} return y; }
  function addKiosk(place, pos, yaw, text, color) {
    if (!place.group || !HR.fx) return null;
    try {
      var g = new THREE.Group(); g.position.copy(pos); g.rotation.y = yaw; g.name = 'jobs-kiosk';
      var post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 1.1, 10), HR.fx.mat && HR.fx.mat.metal ? HR.fx.mat.metal() : new THREE.MeshStandardMaterial({ color: 0x2a3140, metalness: 0.8, roughness: 0.4 }));
      post.position.y = 0.55; g.add(post);
      if (HR.fx.hologram) { var h = HR.fx.hologram(new THREE.BoxGeometry(1.15, 0.72, 0.03), { color: color, flicker: 0.15, opacity: 0.85 }); h.object.position.y = 1.55; g.add(h.object); }
      if (HR.fx.holoText) { var t = HR.fx.holoText(text, { size: 0.22, color: color }); t.object.position.set(0, 2.12, 0); g.add(t.object); }
      if (HR.fx.glow) { var gl = HR.fx.glow({ color: color, size: 1.6, opacity: 0.5 }); gl.position.y = 1.55; g.add(gl); }
      place.group.add(g); return g;
    } catch (e) { fail('kiosk', e); return null; }
  }
  function setupBoard(place) {
    var id = place.id; if (!isBoardPlace(id)) return;
    var def = boardDef(id); if (!def) return;
    if (place._jobsBoard) return;
    var I = place.interact || (place.interact = []);
    if (def.wrap) {
      for (var i = 0; i < I.length; i++) if (I[i] && I[i].id === def.wrap) {
        var it = I[i], orig = it.onUse;
        it._jobsOrig = orig;
        it.onUse = function () { openBoard(id); };
        it.label = id === 'knutpunkten' ? 'Öppna jobbterminalen (Uppdragstavla)' : 'Läs anslagstavlan (Uppdragstavla)';
        def.legacyCall = orig;
        place._jobsBoard = true; return;
      }
    }
    var f = rampFrame(place), pos = freeSpot(place, f, [[6, 3.5], [6, -3.5], [8, 0], [4.5, 5], [4.5, -5], [10, 2.5], [3, 3]]);
    addKiosk(place, pos, f.yaw, 'UPPDRAG', 0xffc04a);
    I.push({ id: 'jobs-board', position: new V3(pos.x, pos.y + 1.4, pos.z), radius: 2.8, label: 'Uppdragstavlan: kontrakt', onUse: function () { openBoard(id); } });
    place._jobsBoard = true;
  }
  function setupDelivery(place) {
    var id = place.id, any = S.active.some(function (j) { return j.type === 'frakt' && j.p.dest === id; });
    if (!any || place._jobsDeliver) return;
    var f = rampFrame(place), pos = freeSpot(place, f, [[4, -2.8], [4, 2.8], [6, 0], [3, -4.5], [3, 4.5], [2, 0]]);
    if (place._jobsBoard && place.interact.some(function (it) { return it.id === 'jobs-board' && it.position.distanceTo(pos) < 2.5; })) pos = freeSpot(place, f, [[3, 6], [3, -6], [9, -3]]);
    addKiosk(place, pos, f.yaw, 'LAST', 0x7fd6ff);
    (place.interact || (place.interact = [])).push({
      id: 'jobs-deliver', position: new V3(pos.x, pos.y + 1.2, pos.z), radius: 3, label: 'Lämna last (kontrakt)',
      enabled: function () { return S.active.some(function (j) { return j.type === 'frakt' && j.p.dest === id; }); },
      onUse: function () { deliverHere(id); }
    });
    place._jobsDeliver = true;
  }
  function deliverHere(id) {
    var list = S.active.filter(function (j) { return j.type === 'frakt' && j.p.dest === id; });
    if (!list.length) { toast('Ingen last ska lämnas här.', 'info'); return 0; }
    var n = 0; list.forEach(function (j) { if (turnIn(j, id)) n++; });
    return n;
  }
  function onPlaceEnter(ev) {
    var place = ev && ev.place; if (!place || !place.id) return;
    try { setupBoard(place); } catch (e) { fail('board', e); }
    try { setupDelivery(place); } catch (e) { fail('deliver', e); }
    var here = S.active.filter(function (j) { return (j.type === 'frakt' && j.p.dest === place.id) || (j.type === 'skan' && j.p.place === place.id) || (j.type === 'diplo' && j.p.place === place.id); });
    if (here.length) {
      var j = here[0];
      say(j.type === 'frakt' ? 'Du är framme med godset. Gå till skylten LAST vid rampen och lämna lasten.' : j.type === 'skan' ? 'Här är ytan du ska kartlägga. Ta fram handskannern och läs av ' + j.p.need + ' saker.' : 'Leta upp ' + j.p.npc.split(',')[0] + ' här och starta ett samtal, så är meddelandet framme.', { tone: 'info', key: 'jobs-here-' + j.id });
    } else if (isBoardPlace(place.id) && !S.completed) say('Här finns en uppdragstavla med betalda kontrakt. Leta efter skylten UPPDRAG eller anslagstavlan.', { tone: 'info', key: 'jobs-intro' });
  }

  // ================================================================ butik
  var PACKS = [
    { id: 'pack-bas', name: 'Grundpaket', desc: '16 kg järn-nickel, 10 kg kisel, 8 kg kol, 6 kg koppar.', price: 90, give: { 'iron-nickel': 16, silicon: 10, carbon: 8, copper: 6 } },
    { id: 'pack-el', name: 'Elektronikpaket', desc: '16 kg kisel, 10 kg koppar, 4 kg sällsynta jordartsmetaller.', price: 140, give: { silicon: 16, copper: 10, 'rare-earths': 4 } },
    { id: 'pack-ti', name: 'Titanpaket', desc: '15 kg titan för skrov och jetpack.', price: 110, give: { titanium: 15 } },
    { id: 'pack-fuel', name: 'Bränslepaket', desc: '6 kg deuterium och 20 kg vattenis.', price: 150, give: { deuterium: 6, 'water-ice': 20 } }
  ];
  var MODS = [
    { id: 'lastrum', price: 220, rank: 0 }, { id: 'storantenn', price: 260, rank: 0 }, { id: 'holobord', price: 420, rank: 1 },
    { id: 'skold', price: 480, rank: 1 }, { id: 'extramotor', price: 520, rank: 2 }, { id: 'hyperkondensator', price: 950, rank: 3 }
  ];
  var HUD = [
    { id: 'amber', name: 'Bärnsten', color: '#ffb347', price: 0 }, { id: 'ice', name: 'Isblå', color: '#7fd6ff', price: 40 },
    { id: 'neon', name: 'Neongrön', color: '#7dff9a', price: 40 }, { id: 'magenta', name: 'Magenta', color: '#ff5cc8', price: 50 },
    { id: 'gold', name: 'Solguld', color: '#ffd84a', price: 50 }, { id: 'violet', name: 'Hyperviolett', color: '#c58bff', price: 60 }
  ];
  var PAINT = [
    { id: 'grafit', name: 'Grafit (fabrik)', color: '#3a3f48', price: 0 }, { id: 'rost', name: 'Rostrött', color: '#8a3b2a', price: 80 },
    { id: 'polar', name: 'Polarvit', color: '#e6eaef', price: 80 }, { id: 'djuphav', name: 'Djuphavsblå', color: '#1d3f66', price: 90 },
    { id: 'guldrand', name: 'Svart med guldrand', color: '#15161a', price: 120 }
  ];
  function spend(n) { if (credits() < n) { toast('För lite krediter: du har ' + num(credits()) + ' kr, det kostar ' + num(n) + ' kr.', 'warn'); blip('warn'); return false; } return HR.inv.take('credits', n); }
  function buyPack(pk) {
    if (!spend(pk.price)) return false;
    var over = 0; for (var k in pk.give) over += HR.inv.add(k, pk.give[k], { silent: true }) || 0;
    toast(pk.name + ' köpt.' + (over > 0 ? ' ' + num(over) + ' kg fick inte plats.' : ''), over > 0 ? 'warn' : 'ok'); blip('ok');
    emit('job:buy', { id: pk.id, kind: 'pack' }); save(true); return true;
  }
  function buyMod(m) {
    if (owns(m.id)) { toast('Du har redan ritningen.', 'info'); return false; }
    if (rankIndex() < m.rank) { toast('Kräver frilansrangen ' + RANKS[m.rank].name + '.', 'warn'); return false; }
    if (!spend(m.price)) return false;
    try { HR.build.grant(m.id, { silent: true }); } catch (e) { fail('grant', e); }
    S.owned['bp:' + m.id] = 1; save(true);
    toast('Ritning köpt: ' + bpName(m.id) + '. Bygg den i Bygg → Skeppsmoduler.', 'ok'); blip('ok');
    emit('job:buy', { id: m.id, kind: 'blueprint' }); return true;
  }
  function applyHud(restored) {
    var h = HUD.filter(function (x) { return x.id === S.hud; })[0] || HUD[0];
    try {
      var r = document.documentElement.style;
      if (h.id === 'amber') r.removeProperty('--signal'); else r.setProperty('--signal', h.color);
    } catch (e) {}
    emit('cosmetic', { kind: 'hud', value: h.color, name: h.name, id: h.id, restored: !!restored });
  }
  function applyPaint(restored) {
    var p = PAINT.filter(function (x) { return x.id === S.paint; })[0] || PAINT[0];
    emit('cosmetic', { kind: 'paint', value: p.color, name: p.name, id: p.id, restored: !!restored });
  }
  function chooseCos(kind, c) {
    var key = kind + ':' + c.id;
    if (c.price > 0 && !S.owned[key]) { if (!spend(c.price)) return false; S.owned[key] = 1; emit('job:buy', { id: c.id, kind: kind }); }
    if (kind === 'hud') { S.hud = c.id; applyHud(false); } else { S.paint = c.id; applyPaint(false); }
    save(true); blip('click'); toast((kind === 'hud' ? 'HUD-färg: ' : 'Skeppslack: ') + c.name, 'ok'); return true;
  }

  // ================================================================ UI: tavlan
  var CSS = [
    '.jobs-wrap{display:flex;flex-direction:column;gap:10px;min-width:0}',
    '.jobs-head{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;justify-content:space-between;font:600 12.5px/1.3 var(--f-mono);color:var(--dim)}',
    '.jobs-head b{color:var(--signal);font-weight:700}',
    '.jobs-rank{display:flex;align-items:center;gap:8px;min-width:0}',
    '.jobs-bar{width:90px;height:6px;border-radius:3px;background:rgba(255,255,255,.08);overflow:hidden;flex:none}',
    '.jobs-bar i{display:block;height:100%;background:var(--signal)}',
    '.jobs-tabs{display:flex;gap:6px;flex-wrap:wrap}',
    '.jobs-tabs .btn{min-height:40px;flex:1 1 auto;font-size:13px;padding:8px 10px}',
    '.jobs-tabs .btn.on{border-color:var(--signal);color:var(--signal);background:rgba(255,179,71,.1)}',
    '.jobs-note{margin:0;font-size:13px;line-height:1.4;color:var(--dim)}',
    '.jobs-card{display:grid;grid-template-columns:52px minmax(0,1fr);gap:8px 12px;padding:10px;border:1px solid var(--line);border-radius:10px;background:rgba(255,255,255,.025)}',
    '.jobs-card.pinned{border-color:var(--signal)}',
    '.jobs-por{width:52px;height:52px;border-radius:8px;overflow:hidden;background:#0a0f18;border:1px solid var(--line)}',
    '.jobs-por canvas{width:52px!important;height:52px!important;display:block}',
    '.jobs-main{min-width:0;display:flex;flex-direction:column;gap:4px}',
    '.jobs-t{font:700 14px/1.25 var(--f-display);color:var(--text);letter-spacing:.02em}',
    '.jobs-who{font-size:12px;color:var(--dim)} .jobs-who b{font-weight:600}',
    '.jobs-pitch{font-size:12.5px;color:#cdd2dc;font-style:italic}',
    '.jobs-how{font-size:12.5px;color:#d6dae2;line-height:1.4}',
    '.jobs-meta{display:flex;flex-wrap:wrap;gap:6px 12px;font:500 12px/1.3 var(--f-mono);color:var(--dim)}',
    '.jobs-meta .pay{color:var(--ok)} .jobs-meta .bp{color:var(--hyper)}',
    '.jobs-btns{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end}',
    '.jobs-btns .btn{min-height:40px}',
    '.jobs-sec{font:700 11px/1 var(--f-display);letter-spacing:.14em;color:var(--cold);margin:6px 0 0}',
    '.jobs-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 10px;align-items:center;padding:8px 0;border-top:1px solid var(--line)}',
    '.jobs-row .n{font-weight:600;font-size:14px} .jobs-row .d{font-size:12px;color:var(--dim)}',
    '.jobs-sw{display:inline-block;width:14px;height:14px;border-radius:50%;vertical-align:-2px;margin-right:6px;border:1px solid rgba(255,255,255,.4)}',
    '.jobs-ladder .jobs-row.cur .n{color:var(--signal)} .jobs-ladder .jobs-row.lock{opacity:.55}',
    '.jobs-chip{display:flex;align-items:center;gap:7px;min-height:40px;max-width:320px;padding:4px 10px;border:1px solid var(--line);border-left:3px solid var(--signal);border-radius:9px;background:var(--glass);color:var(--text);font:500 12px/1.25 var(--f-body);text-align:left;cursor:pointer}',
    '.jobs-chip .k{flex:none;font:700 9.5px/1 var(--f-display);letter-spacing:.14em;color:var(--signal)}',
    '.jobs-chip .tx{flex:1 1 auto;min-width:0;display:flex;flex-direction:column}',
    '.jobs-chip .t{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600}',
    '.jobs-chip .p{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--dim);font:500 10.5px/1.2 var(--f-mono)}',
    '.jobs-chip .m{flex:none;font:500 10px/1 var(--f-mono);color:var(--dim)}',
    '.jobs-chip.low .m{color:var(--warn)}',
    '.jobs-chip.flash{animation:jobsflash 1s ease-out}',
    '@keyframes jobsflash{0%{box-shadow:0 0 0 0 rgba(143,227,162,.8)}100%{box-shadow:0 0 0 14px rgba(143,227,162,0)}}',
    'body.dialog-open .jobs-chip{display:none}',
    '@media (max-width:560px){body.touch .jobs-chip{position:fixed;right:calc(10px + var(--sar));top:calc(222px + var(--sat));max-width:min(150px,37vw);border-left:1px solid var(--line);border-right:3px solid var(--signal)}body.touch .jobs-chip .k{display:none}body.touch.panel-open .jobs-chip{display:none}.jobs-chip{max-width:230px}.jobs-card{grid-template-columns:44px minmax(0,1fr);padding:9px}.jobs-por,.jobs-por canvas{width:44px!important;height:44px!important}.jobs-bar{width:64px}}',
    '@media (max-height:480px){.jobs-chip{max-width:230px}}'
  ].join('\n');
  var styled = false;
  function style() { if (styled) return; styled = true; var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); }

  var ui = { modal: null, body: null, tab: 'offers', board: null };
  function help(n, t) { try { HR.ui.help(n, t); } catch (e) {} return n; }
  function btn(text, h, fn, cls) { var b = el('button', { class: 'btn' + (cls ? ' ' + cls : ''), type: 'button', text: text }); help(b, h); b.addEventListener('click', function (ev) { ev.stopPropagation(); try { fn(); } catch (e) { fail('btn', e); } }); return b; }
  function portrait(g) {
    var box = el('div', { class: 'jobs-por' });
    try { if (HR.chars && HR.chars.portrait) box.appendChild(HR.chars.portrait(g.kind, 52, { seed: g.seed })); } catch (e) {}
    return box;
  }
  function timeTxt(mins) { mins = Math.max(0, mins); return mins >= 90 ? Math.floor(mins / 60) + ' h ' + Math.round(mins % 60) + ' min' : Math.ceil(mins) + ' min'; }
  function rewardMeta(j) {
    var r = j.reward || {}, c = Math.round((r.credits || 0) * payMul() / 5) * 5, out = [el('span', { class: 'pay', text: num(c) + ' kr' }), el('span', { text: '+' + r.rep + ' rykte' })];
    if (r.bp) out.push(el('span', { class: 'bp', text: 'Ritning: ' + bpName(r.bp) }));
    return out;
  }
  var TYPE_NAME = { frakt: 'Frakt', gruv: 'Gruvdrift', skan: 'Skanning', signal: 'Signaljakt', bygg: 'Bygg', diplo: 'Diplomati', forsvar: 'Försvar' };
  function jobCard(j, mode) {
    var g = j.giver, pinned = mode === 'active' && S.pinned === j.id;
    var main = el('div', { class: 'jobs-main' }, [
      el('div', { class: 'jobs-t', text: j.title }),
      el('div', { class: 'jobs-who' }, [el('b', { text: g.name, style: { color: facColor(g.faction) } }), ' · ' + facName(g.faction) + ' · ', el('span', { class: 'tag', text: TYPE_NAME[j.type] || j.type })]),
      mode === 'offer' && j.pitch ? el('div', { class: 'jobs-pitch', text: '”' + j.pitch + '”' }) : null,
      el('div', { class: 'jobs-how', text: mode === 'active' ? progressText(j) + '. ' + j.how : j.how }),
      el('div', { class: 'jobs-meta' }, rewardMeta(j).concat([el('span', { text: mode === 'active' ? 'Kvar: ' + timeTxt(j.due - S.clock) : 'Tid: ' + timeTxt(j.minutes) })]))
    ]);
    var btns = el('div', { class: 'jobs-btns' });
    if (mode === 'offer') {
      var b = btn('Ta kontraktet', 'Tar kontraktet. Det hamnar bland dina aktiva kontrakt och visas i chipet på skärmen.', function () { if (accept(j.id)) { ui.tab = 'active'; rerender(); } }, 'pri');
      if (S.active.length >= maxActive()) b.disabled = true;
      btns.appendChild(b);
    } else {
      var at = ui.board || hereId();
      if (j.type === 'gruv' || j.type === 'frakt') {
        var ok = canTurnIn(j, at), tb = btn(j.type === 'frakt' ? 'Lämna last' : 'Lämna in', j.type === 'frakt' ? 'Lämnar godset här och tar emot lönen. Fungerar bara på målplatsen.' : 'Lämnar in råvarorna och tar emot lönen. Fungerar vid en uppdragstavla.', function () { turnIn(j, at); }, ok ? 'pri' : '');
        if (!ok) tb.disabled = true; btns.appendChild(tb);
      }
      if (targetOf(j)) btns.appendChild(btn('Sätt kurs', 'Väljer målet för kontraktet och styr skeppet dit med autopiloten (i flygläge).', function () { if (waypoint(j, true)) { close(); } }));
      if (!pinned) btns.appendChild(btn('Fäst', 'Visar kontraktet i chipet på skärmen och sätter kursen dit om det går.', function () { pin(j.id); }));
      btns.appendChild(btn('Släpp', 'Lämnar tillbaka kontraktet. Uppdragsgivaren blir lite besviken (−1 rykte).', function () { failJob(j, 'abandon'); }));
    }
    return el('div', { class: 'jobs-card' + (pinned ? ' pinned' : '') }, [portrait(g), main, btns]);
  }
  function header() {
    var r = rankInfo(), f = r.next != null ? Math.min(1, (r.done - RANKS[r.i].need) / (r.next - RANKS[r.i].need)) : 1;
    return el('div', { class: 'jobs-head' }, [
      help(el('span', null, ['Krediter: ', el('b', { text: num(credits()) + ' kr' })]), 'Så mycket pengar du har. Du tjänar mer på kontrakt och spenderar dem i butiken.'),
      help(el('span', { class: 'jobs-rank' }, ['Frilansrang: ', el('b', { text: r.name }), el('span', { class: 'jobs-bar' }, [el('i', { style: { width: (f * 100).toFixed(0) + '%' } })]), el('span', { text: r.next != null ? r.done + '/' + r.next : r.done + ' klara' })]), 'Din rang bland frilansare. Den stiger med antalet klarade kontrakt och ger förmåner.')
    ]);
  }
  function tabs() {
    var t = el('div', { class: 'jobs-tabs' });
    [['offers', 'Kontrakt', 'Nya kontrakt från fraktionerna på den här tavlan.'], ['active', 'Aktiva (' + S.active.length + ')', 'Kontrakten du har tagit och hur långt du kommit.'], ['shop', 'Butik', 'Köp råvaror, skeppsmodul-ritningar och färger för krediter.'], ['rank', 'Rang', 'Frilansrangen och vad varje nivå ger.']].forEach(function (d) {
      var b = btn(d[1], d[2], function () { ui.tab = d[0]; rerender(); }); if (ui.tab === d[0]) b.classList.add('on'); t.appendChild(b);
    });
    return t;
  }
  function renderOffers(w) {
    var bid = ui.board;
    if (!bid) {
      w.appendChild(el('p', { class: 'jobs-note', text: 'Nya kontrakt tar du vid en uppdragstavla: anslagstavlan i Port Asfalt (Mars), jobbterminalen på Knutpunkten (nära jorden) och kioskerna UPPDRAG i främmande bosättningar.' }));
      var bl = boardList().map(placeName).join(' · '); w.appendChild(el('p', { class: 'jobs-note', text: 'Tavlor du kan nå: ' + bl + '.' }));
      return;
    }
    var def = boardDef(bid), offers = generate(bid);
    var left = Math.max(0, REFRESH_MIN - (S.clock - (S.boards[bid] ? S.boards[bid].gen : S.clock)));
    w.appendChild(el('p', { class: 'jobs-note', text: (def ? def.name : bid) + ' · ' + offers.length + ' lediga kontrakt · nya om ' + timeTxt(left) + '. Du kan ha ' + maxActive() + ' aktiva åt gången.' }));
    if (def && def.legacy) { var lf = def.legacyCall || (def.legacyFn && def.legacyFn()); if (lf) w.appendChild(el('div', { class: 'jobs-btns' }, [btn(def.legacy, 'Öppnar de fasta jobben som platsen själv har satt upp.', function () { close(); lf(); })])); }
    if (!offers.length) w.appendChild(el('p', { class: 'jobs-note', text: 'Tavlan är tom just nu. Kom tillbaka om en stund.' }));
    offers.forEach(function (j) { w.appendChild(jobCard(j, 'offer')); });
  }
  function renderActive(w) {
    if (!S.active.length) { w.appendChild(el('p', { class: 'jobs-note', text: 'Inga aktiva kontrakt. Ta ett vid en uppdragstavla.' })); return; }
    S.active.forEach(function (j) { w.appendChild(jobCard(j, 'active')); });
  }
  function shopRow(name, desc, price, owned, fn, sw) {
    var right = owned === 'on' ? el('span', { class: 'tag real', text: 'Vald' }) : btn(owned ? 'Välj' : num(price) + ' kr', owned ? 'Byter till det här.' : 'Köper för ' + num(price) + ' krediter.', fn, owned ? '' : 'pri');
    if (owned !== 'on' && !owned && credits() < price) right.disabled = true;
    return el('div', { class: 'jobs-row' }, [el('div', null, [el('div', { class: 'n' }, [sw ? el('span', { class: 'jobs-sw', style: { background: sw } }) : null, name]), desc ? el('div', { class: 'd', text: desc }) : null]), right]);
  }
  function renderShop(w) {
    w.appendChild(el('div', { class: 'jobs-sec', text: 'RÅVARUPAKET' }));
    PACKS.forEach(function (pk) { w.appendChild(shopRow(pk.name, pk.desc, pk.price, false, function () { if (buyPack(pk)) rerender(); })); });
    w.appendChild(el('div', { class: 'jobs-sec', text: 'SKEPPSMODULER (RITNINGAR)' }));
    MODS.forEach(function (m) {
      var b = bpRec(m.id); if (!b) return;
      var own = owns(m.id), locked = rankIndex() < m.rank;
      var row = shopRow(b.name, (locked ? 'Kräver rangen ' + RANKS[m.rank].name + '. ' : '') + (b.desc || ''), m.price, false, function () { if (buyMod(m)) rerender(); });
      if (own) { row.lastChild.replaceWith(el('span', { class: 'tag real', text: 'Ägs' })); }
      else if (locked) row.lastChild.disabled = true;
      w.appendChild(row);
    });
    w.appendChild(el('div', { class: 'jobs-sec', text: 'HUD-FÄRG' }));
    HUD.forEach(function (c) { var own = c.price === 0 || S.owned['hud:' + c.id]; w.appendChild(shopRow(c.name, null, c.price, S.hud === c.id ? 'on' : own, function () { if (chooseCos('hud', c)) rerender(); }, c.color)); });
    w.appendChild(el('div', { class: 'jobs-sec', text: 'SKEPPSLACK' }));
    PAINT.forEach(function (c) { var own = c.price === 0 || S.owned['paint:' + c.id]; w.appendChild(shopRow(c.name, null, c.price, S.paint === c.id ? 'on' : own, function () { if (chooseCos('paint', c)) rerender(); }, c.color)); });
  }
  function renderRank(w) {
    var cur = rankIndex();
    w.appendChild(el('p', { class: 'jobs-note', text: 'Klarade kontrakt: ' + S.completed + ' · intjänat: ' + num(S.earned) + ' kr.' }));
    var lad = el('div', { class: 'jobs-ladder' });
    RANKS.forEach(function (r, i) { lad.appendChild(el('div', { class: 'jobs-row' + (i === cur ? ' cur' : i > cur ? ' lock' : '') }, [el('div', null, [el('div', { class: 'n', text: (i + 1) + '. ' + r.name }), el('div', { class: 'd', text: r.perk })]), el('span', { class: 'tag' + (i <= cur ? ' real' : ''), text: i <= cur ? 'Uppnådd' : r.need + ' jobb' })])); });
    w.appendChild(lad);
  }
  function rerender() {
    if (!ui.modal || !ui.body) return;
    var w = ui.body; w.innerHTML = '';
    w.appendChild(header()); w.appendChild(tabs());
    try { ({ offers: renderOffers, active: renderActive, shop: renderShop, rank: renderRank }[ui.tab] || renderOffers)(w); } catch (e) { fail('render', e); }
  }
  function close() { if (ui.modal) { var m = ui.modal; ui.modal = null; ui.body = null; m.close(); } }
  function openBoard(boardId) { open('offers', boardId); }
  function open(tab, boardId) {
    if (!HR.ui || !HR.ui.modal) return;
    style();
    ui.board = boardId !== undefined ? boardId : (isBoardPlace(hereId()) ? hereId() : null);
    ui.tab = tab || (ui.board ? 'offers' : (S.active.length ? 'active' : 'offers'));
    if (ui.modal) close();
    ui.modal = HR.ui.modal({ title: 'Uppdragstavla', wide: true, build: function (body) { ui.body = el('div', { class: 'jobs-wrap' }); body.appendChild(ui.body); }, onClose: function () { ui.modal = null; ui.body = null; } });
    rerender(); blip('open');
    if (ui.board) say('Uppdragstavlan: välj ett kontrakt, gör jobbet och få betalt. Fliken Butik säljer råvaror, ritningar och färger.', { tone: 'info', key: 'jobs-board-first' });
  }

  // ================================================================ chip i #side
  var chip = null, chipT = 0, chipKey = '';
  function buildChip() {
    if (chip || !HR.ui.side) return;
    style();
    chip = el('button', { class: 'jobs-chip hide', type: 'button' }, [el('span', { class: 'k', text: 'KONTRAKT' }), el('span', { class: 'tx' }, [el('span', { class: 't' }), el('span', { class: 'p' })]), el('span', { class: 'm' })]);
    help(chip, 'Ditt fästa kontrakt: vad som återstår och hur lång tid du har. Tryck för att se alla aktiva kontrakt.');
    chip.addEventListener('click', function () { if (document.body.classList.contains('helpmode')) return; open('active'); });
    HR.ui.side.insertBefore(chip, HR.ui.side.firstChild);
  }
  function refreshChip(force) {
    if (!chip) return;
    var j = S.pinned ? findActive(S.pinned) : null;
    if (!j) { if (!chip.classList.contains('hide')) chip.classList.add('hide'); chipKey = ''; return; }
    var left = j.due - S.clock, p = progressText(j), key = j.id + '|' + p + '|' + Math.ceil(left);
    if (!force && key === chipKey) return;
    var flash = chipKey && chipKey.split('|')[1] !== p && chipKey.split('|')[0] === j.id;
    chipKey = key; chip.classList.remove('hide');
    chip.querySelector('.t').textContent = j.title; chip.querySelector('.p').textContent = p; chip.querySelector('.m').textContent = timeTxt(left);
    chip.classList.toggle('low', left < 5);
    if (flash) { chip.classList.remove('flash'); void chip.offsetWidth; chip.classList.add('flash'); }
  }

  // ================================================================ meny, tangent
  var menuDone = false;
  function tryMenu() {
    if (menuDone || !HR.menu || typeof HR.menu.add !== 'function') return;
    menuDone = true;
    try { HR.menu.add({ id: 'jobs', label: 'Uppdragstavla', icon: '◆', help: 'Dina kontrakt, butiken och frilansrangen. Tangent J.', onClick: function () { open(); } }); } catch (e) { fail('menu', e); }
  }
  function onKey(ev) {
    if (ev.code !== 'KeyJ' || ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    var t = ev.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (!HR.state.started) return;
    try { if (HR.dialog && HR.dialog.isOpen && HR.dialog.isOpen()) return; } catch (e) {}
    if (ui.modal) { close(); return; }
    if (HR.state.modal) return;
    open();
  }

  // ================================================================ API och registrering
  HR.jobs = {
    open: open, offers: function (b) { return generate(b); }, active: function () { return S.active.slice(); },
    accept: accept, complete: complete, abandon: function (id) { failJob(findActive(id), 'abandon'); }, pin: pin,
    rank: rankInfo, credits: credits, generate: generate,
    offer: function (board, type) {          // lägger ett kontrakt av en viss typ på en tavla (test/andra moduler)
      var j = genJob(board, U.rng(U.hash(board + type + S.seq)), type); if (!j) return null;
      generate(board); S.boards[board].offers.push(j); save(); return j;
    }, deliver: deliverHere, turnIn: function (id, at) { return turnIn(findActive(id), at || hereId()); },
    get state() { return S; }
  };

  var listened = false, clockAcc = 0, menuT = 0;
  HR.register({
    id: 'jobs',
    init: function () {
      if (listened) return; listened = true;
      var B = HR.bus;
      B.on('place:enter', onPlaceEnter);
      B.on('tool:use', onToolUse);
      B.on('discover', onDiscover);
      B.on('build:made', onBuildMade);
      B.on('build:queued', onBuildQueued);
      B.on('dialog:open', onDialogOpen);
      B.on('signal:lock', onSignalLock);
      ['combat:win', 'combat:victory', 'combat:cleared', 'combat:wave:cleared', 'combat:end', 'combat:wave:end', 'combat:waveEnd'].forEach(function (n) { B.on(n, onCombat(n)); });
      B.on('inv', function () { if (chip && S.pinned) { var j = findActive(S.pinned); if (j && (j.type === 'gruv' || j.type === 'frakt')) chipKey = ''; } });
      B.on('ready', function () { buildChip(); tryMenu(); applyHud(true); applyPaint(true); refreshChip(true); });
      window.addEventListener('keydown', onKey);
      try { buildChip(); } catch (e) { fail('chip', e); }
      if (S.hud !== 'amber') applyHud(true);
    },
    update: function (dt) {
      if (!HR.state.started) return;
      clockAcc += dt; if (clockAcc >= 1) { S.clock += clockAcc / 60; clockAcc = 0; tickDeadlines(); }
      trackFlight(dt);
      chipT += dt; if (chipT > 0.25) { chipT = 0; refreshChip(false); }
      if (!menuDone) { menuT += dt; if (menuT > 2) { menuT = 0; tryMenu(); } }
      if (dirty) { saveT += dt; if (saveT > 2) flush(); }
    }
  });
})();
