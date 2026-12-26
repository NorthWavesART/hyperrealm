/* Hyperrealm — dialog.js  (modul-id 'dialog')
   Samtal, rykte, flaggor och uppdrag. Allt nedan finns direkt när filen har laddats (inte först i
   init), så senare moduler kan använda det i sin egen init.

   ============================== API ==============================
   HR.dialog.open(treeOrId, { npc, name, kind, faction, start, onEnd, translate }) -> true/false
        npc      en HR.chars-figur eller null. Får npc.say(sekunder) per replik och npc.setMood(mood).
        name/kind/faction  skriver över trädets speakerName/speakerKind/faction.
        start    nod-id att börja på (annars tree.start).
        onEnd(info)  anropas alltid när samtalet stängs. info = { tree, node, reason, lastChoice }
                     reason: 'end' | 'closed' (krysset/Esc) | 'replaced' | 'place' | 'error'
        translate:true  visa texten även utan översättare.
   HR.dialog.isOpen()   HR.dialog.close()   HR.dialog.current() -> { tree, nodeId, npc } | null
   HR.dialog.find(id) -> tree | null     letar i register(), talk.trees, talkAliens.speciesTrees /
                                         archetypeTrees / councils (objekt, listor, en nivå nästling).
                                         Går även på art/arketyp: find('grey'), find('species:<id>'), find('<art-id>')
   HR.dialog.register(tree) -> tree      lägg till/ersätt ett träd (kräver tree.id och tree.nodes)
   HR.dialog.test(cond, ctx?) -> bool    HR.dialog.run(effects, ctx?)     (fria att använda av alla)
   HR.dialog.bark(kindOrCrewId, context?) -> sträng | null
   HR.dialog.floatText(vec3, text, ms | { ms, local, tone }) -> true/false   liten pratetikett över
        en punkt. vec3 är världskoordinater; { local:true } = platsens lokala koordinater (HR.walk).
   HR.dialog.needsTranslator(kind) -> bool     HR.dialog.openRelations()

   HR.flags.get(name) / set(name, val=true) / all()
   HR.quests.start(id, { title, text }) / done(id) / state(id) -> undefined|'active'|'done' /
             get(id) -> { id, state, title, text, tree, node } / list()
   HR.rep.get(faction) / add(faction, delta, reason) -> nytt värde / set(faction, value) /
          label(faction) / stance(faction) -> 'hostile'|'wary'|'neutral'|'friendly'|'allied' /
          info(faction) -> { id, name, color, value, label, stance, nextPerk, perks[] } /
          factions() -> [info, ...] / hasPerk(faction, perkId) / color(faction) -> css-färg
          Fraktion = id ur HR_DATA.beings.factions eller 'species:<id>' (skapas vid behov). Kort-id:n går först
          genom HR_DATA.beings.aliases; reserv: crew/humans/traders/scientists/machines/greys/mantis/nordics/reptilians är alias för
          besattningen/asfaltsgillet/asfaltsgillet/akademin/kretsen/de-stilla/kupan/ljusfolket/fjallhovet.
          Stance-gränser: < -50 hostile, < -15 wary, < 25 neutral, < 60 friendly, annars allied.

   Träd: { id, title, speakerKind, speakerName, faction?, start,
           nodes: { id: { text, speaker?, mood?, options?:[{ text, next, if?, effects? }], next?, effects? } } }
     Nodens effects körs när noden visas, valets effects när det väljs. Val vars `if` är falskt göms.
     node.speaker: 'ada', 'player'/'du', ett besättnings-id, ett kind-id eller ett fritt namn.

   VILLKOR (sträng; '!' framför vänder; ' && ' och ' || ' och listor (alla sanna) går också bra):
     flag:<namn>            rep:<fraktion>:>=40   (även > < <= = ; utan operator = >=)
     has:<resurs>[:n]       built:<ritnings-id>   blueprint:<id> (äger ritningen)   item:<id>
     disc:<prefix>          contact:<art-id>      mode:walk|flight      place:<plats-id>
     quest:<id>[:done|:active|:none]              perk:<fraktion>:<perk-id>     score:>=100
   EFFEKTER (sträng eller lista):
     flag:<namn>  unflag:<namn>  rep:<fraktion>:+5  give:<resurs>[:n]  take:<resurs>[:n]
     blueprint:<id>  say:<ADA-rad>  toast:<text>  quest:<id>  questdone:<id>  event:<bussnamn>
     open:<panel-id> (efter samtalet)  place:<plats-id>[:<spawn>] (stänger samtalet)  tour:<steg>
     score:<n>  close
   Okända eller trasiga strängar kastar aldrig: de loggas en gång, villkor blir falskt, effekt ingenting.
   Funktioner godtas också som villkor/effekt (anropas med ctx { tree, node, npc }).

   HÄNDELSER: 'dialog:open'{tree,npc} 'dialog:line'{tree,node,nodeId,npc} 'dialog:choice'{tree,node,option}
     'dialog:close'{tree,reason} 'flag'{name,value} 'quest:start'{id,quest} 'quest:done'{id,quest}
     'rep'{faction,value,delta,reason} 'rep:perk'{faction,perk} 'tour'{step}
   SPARAT (HR.save): 'dialog.flags' 'dialog.quests' 'dialog.rep' 'dialog.perks' 'dialog.store'
   Medan ett samtal är öppet: HR.state.control = false och body har klassen 'dialog-open'
   (pekreglage och #side göms). Båda återställs alltid vid stängning.
   ================================================================= */
(function () {
  'use strict';
  var HR = window.HR; if (!HR) return;
  var U = HR.util, el = HR.ui.el;
  var D = function () { return HR.data || {}; };

  // ---------- småsaker ----------
  var warned = {};
  function warn1(msg) { if (warned[msg]) return; warned[msg] = 1; if (window.console) console.warn('[dialog] ' + msg); }
  function emit(e, p) { try { HR.bus.emit(e, p); } catch (x) {} }
  function say(text, o) { try { HR.say(text, o); } catch (x) {} }
  function values(c) { if (!c) return []; if (Array.isArray(c)) return c; var a = []; for (var k in c) a.push(c[k]); return a; }
  function pick(arr, key) {
    if (!arr || !arr.length) return null;
    var i = Math.floor(Math.random() * arr.length);
    if (arr.length > 1 && lastPick[key] === i) i = (i + 1) % arr.length;
    lastPick[key] = i; var v = arr[i];
    return v == null ? null : (typeof v === 'string' ? v : (v.text || null));
  }
  var lastPick = {};
  function cssColor(c, def) {
    if (c == null) return def;
    if (typeof c === 'number') return '#' + ('000000' + (c >>> 0).toString(16)).slice(-6);
    if (Array.isArray(c)) return 'rgb(' + c.slice(0, 3).map(function (v) { return Math.round(U.clamp(v <= 1 ? v * 255 : v, 0, 255)); }).join(',') + ')';
    if (typeof c === 'string') return /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\)|[a-z]+)$/i.test(c) ? c : def;
    if (c.isColor) return '#' + c.getHexString();
    return def;
  }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : NaN; }

  // ---------- flaggor ----------
  var flags = HR.save.get('dialog.flags', {}) || {};
  HR.flags = {
    get: function (name) { return flags[name]; },
    set: function (name, val) {
      if (!name) return; if (val === undefined) val = true;
      if (flags[name] === val) return;
      if (val === false || val == null) delete flags[name]; else flags[name] = val;
      HR.save.set('dialog.flags', flags); emit('flag', { name: name, value: flags[name] });
    },
    all: function () { var o = {}; for (var k in flags) o[k] = flags[k]; return o; }
  };

  // ---------- reservlager när inventory-modulen saknas ----------
  var store = HR.save.get('dialog.store', null) || { res: {}, bp: {} };
  store.res = store.res || {}; store.bp = store.bp || {};
  function saveStore() { HR.save.set('dialog.store', store); }
  var inv = {
    count: function (id) { if (HR.inv && HR.inv.count) return +HR.inv.count(id) || 0; return store.res[id] || 0; },
    add: function (id, n) { if (HR.inv && HR.inv.add) { HR.inv.add(id, n); return; } store.res[id] = (store.res[id] || 0) + n; saveStore(); },
    take: function (id, n) {
      if (HR.inv && HR.inv.take) return !!HR.inv.take(id, n);
      if ((store.res[id] || 0) < n) return false; store.res[id] -= n; saveStore(); return true;
    },
    grant: function (id) { if (HR.build && HR.build.grant) { HR.build.grant(id); return; } store.bp[id] = 1; saveStore(); },
    owns: function (id) { if (HR.build && HR.build.owns) return !!HR.build.owns(id); return !!store.bp[id]; },
    built: function (id) { if (HR.units && HR.units.count) return HR.units.count(id) > 0; return false; },
    item: function (id) { if (HR.inv && HR.inv.hasItem) return !!HR.inv.hasItem(id); return inv.count(id) > 0; }
  };

  // ---------- fraktioner och rykte ----------
  var repVals = HR.save.get('dialog.rep', {}) || {}, perkGot = HR.save.get('dialog.perks', {}) || {};
  var DEF_MEANING = [{ min: -100, label: 'Fiende' }, { min: -50, label: 'Misstrodd' }, { min: -15, label: 'Främling' }, { min: 25, label: 'Vän' }, { min: 60, label: 'Allierad' }];
  var facCache = null;
  function normMeaning(m) {
    var out = [];
    if (Array.isArray(m)) m.forEach(function (e) {
      if (Array.isArray(e)) { if (isFinite(num(e[0]))) out.push({ min: num(e[0]), label: String(e[1]) }); else if (isFinite(num(e[1]))) out.push({ min: num(e[1]), label: String(e[0]) }); }
      else if (e && typeof e === 'object') {
        var a = [e.min, e.at, e.from, e.threshold, e.rep, e.value].filter(function (v) { return v != null; })[0];
        var l = e.label || e.name || e.text || e.title;
        if (isFinite(num(a)) && l) out.push({ min: num(a), label: String(l) });
      }
    });
    else if (m && typeof m === 'object') for (var k in m) {
      if (isFinite(num(k)) && typeof m[k] === 'string') out.push({ min: num(k), label: m[k] });
      else if (isFinite(num(m[k]))) out.push({ min: num(m[k]), label: k });
      else if (m[k] && typeof m[k] === 'object' && isFinite(num(k))) out.push({ min: num(k), label: String(m[k].label || m[k].name || m[k].text || k) });
    }
    out.sort(function (a, b) { return a.min - b.min; });
    return out.length ? out : DEF_MEANING;
  }
  function normPerks(p) {
    var out = [];
    function one(e, key) {
      if (e == null) return;
      if (typeof e === 'string') { if (isFinite(num(key))) out.push({ at: num(key), id: 'perk' + key, name: e, text: '' }); return; }
      if (typeof e !== 'object') return;
      var a = [e.at, e.rep, e.min, e.threshold, e.value, key].filter(function (v) { return v != null && isFinite(num(v)); })[0];
      if (a == null) return;
      var name = e.name || e.title || e.label || e.text || e.desc || String(e.id || 'Förmån');
      out.push({ at: num(a), id: String(e.id || 'perk' + num(a)), name: String(name), text: String((e.name || e.title || e.label) ? (e.text || e.desc || '') : ''), data: e });
    }
    if (Array.isArray(p)) p.forEach(function (e) { one(e, null); }); else if (p && typeof p === 'object') for (var k in p) one(p[k], k);
    out.sort(function (a, b) { return a.at - b.at; });
    return out;
  }
  function buildFactions() {
    facCache = {};
    var src = D().beings && D().beings.factions, isArr = Array.isArray(src);
    if (src) for (var k in src) {
      var f = src[k]; if (!f || typeof f !== 'object') continue;
      var id = String(f.id || (isArr ? '' : k)); if (!id) continue;
      facCache[id] = { id: id, name: String(f.name || f.title || id), color: cssColor(f.color || f.colour, '#7fd6ff'), repStart: isFinite(num(f.repStart)) ? U.clamp(num(f.repStart), -100, 100) : 0,
        meaning: normMeaning(f.repMeaning), perks: normPerks(f.perks), data: f };
    }
  }
  function speciesRec(sid) {
    var c = D().civs && D().civs.species, i;
    if (c) for (i = 0; i < c.length; i++) if (c[i].id === sid) return c[i];
    var k = D().beings && D().beings.kinds, a = values(k);
    for (i = 0; i < a.length; i++) if (a[i] && (a[i].id === sid || a[i].id === 'species:' + sid)) return a[i];
    if (k && !Array.isArray(k)) return k[sid] || k['species:' + sid] || null;
    return null;
  }
  // Engelska kort-id:n (används i data/talk*.js) pekar på samma fraktion som beings-datans id.
  var ALIAS = { crew: 'besattningen', humans: 'asfaltsgillet', traders: 'asfaltsgillet', scientists: 'akademin', machines: 'kretsen', uploaded: 'overforda',
    greys: 'de-stilla', mantis: 'kupan', nordics: 'ljusfolket', reptilians: 'fjallhovet' };
  function fac(id) {
    if (!facCache) buildFactions();
    id = String(id);
    if (facCache[id]) return facCache[id];
    var B = D().beings, al = (B && B.aliases && typeof B.aliases[id] === 'string' && B.aliases[id]) || (B && B.factionAlias && B.factionAlias[id]) || ALIAS[id];
    if (al && facCache[al]) return facCache[al];
    var name = id, color = '#c58bff';
    if (id.indexOf('species:') === 0) {
      var sp = speciesRec(id.slice(8));
      if (sp) { name = sp.name || name; color = cssColor(sp.craft && (sp.craft.glow || sp.craft.color) || sp.color, color); } else name = id.slice(8);
    }
    return (facCache[id] = { id: id, name: name, color: color, repStart: 0, meaning: DEF_MEANING, perks: [], auto: true });
  }
  function repGet(id) { var f = fac(id), v = repVals[f.id]; return typeof v === 'number' ? v : f.repStart; }
  function labelAt(f, v) { var m = f.meaning, l = m[0].label; for (var i = 0; i < m.length; i++) if (v >= m[i].min) l = m[i].label; return l; }
  function stanceAt(v) { return v < -50 ? 'hostile' : v < -15 ? 'wary' : v < 25 ? 'neutral' : v < 60 ? 'friendly' : 'allied'; }
  function nextPerk(f, v) { for (var i = 0; i < f.perks.length; i++) if (f.perks[i].at > v && f.perks[i].at > 0) return f.perks[i]; return null; }
  function hasPerkRec(f, p) { return !!(perkGot[f.id] && perkGot[f.id][p.id]); }
  function repSet(id, v1, reason, quiet) {
    var f = fac(id), v0 = repGet(id);
    v1 = U.clamp(Math.round(num(v1)), -100, 100); if (!isFinite(v1) || v1 === v0) return v0;
    repVals[f.id] = v1; HR.save.set('dialog.rep', repVals);
    var delta = v1 - v0, l0 = labelAt(f, v0), l1 = labelAt(f, v1), lines = [], got = [];
    if (l0 !== l1) lines.push(f.name + ' ser dig nu som: ' + l1 + '.');
    f.perks.forEach(function (p) {
      var crossed = p.at >= 0 ? (v0 < p.at && v1 >= p.at) : (v0 > p.at && v1 <= p.at);
      if (!crossed || hasPerkRec(f, p)) return;
      (perkGot[f.id] = perkGot[f.id] || {})[p.id] = 1; got.push(p);
      lines.push((p.at >= 0 ? 'Ny förmån: ' : 'Följd: ') + p.name + (p.text ? ' – ' + p.text : '') + (/[.!?]$/.test(p.text || p.name) ? '' : '.'));
    });
    if (got.length) HR.save.set('dialog.perks', perkGot);
    emit('rep', { faction: f.id, value: v1, delta: delta, reason: reason || null });
    got.forEach(function (p) { emit('rep:perk', { faction: f.id, perk: p }); });
    if (!quiet) {
      if (lines.length) say(lines.join(' '), { tone: delta > 0 ? 'ok' : 'warn', key: 'rep:' + f.id + ':' + l1 + ':' + got.length, cooldown: 30 });
      else { try { HR.ui.toast(f.name + ': rykte ' + (delta > 0 ? '+' : '−') + Math.abs(delta), delta > 0 ? 'ok' : 'warn'); } catch (x) {} }
    }
    return v1;
  }
  function repInfo(id) {
    var f = fac(id), v = repGet(id);
    return { id: f.id, name: f.name, color: f.color, value: v, label: labelAt(f, v), stance: stanceAt(v), nextPerk: nextPerk(f, v),
      perks: f.perks.map(function (p) { return { at: p.at, id: p.id, name: p.name, text: p.text, owned: hasPerkRec(f, p) }; }) };
  }
  HR.rep = {
    get: repGet,
    add: function (id, delta, reason) { delta = num(delta); if (!isFinite(delta) || !id) return id ? repGet(id) : 0; return repSet(id, repGet(id) + delta, reason); },
    set: function (id, v, reason) { return repSet(id, v, reason, true); },
    label: function (id) { return labelAt(fac(id), repGet(id)); },
    stance: function (id) { return stanceAt(repGet(id)); },
    color: function (id) { return fac(id).color; },
    info: repInfo,
    hasPerk: function (id, perkId) { return !!(perkGot[fac(id).id] && perkGot[fac(id).id][perkId]); },
    factions: function () {
      if (!facCache) buildFactions();
      var ids = Object.keys(facCache).filter(function (k) { return !facCache[k].auto; });
      for (var k in repVals) if (ids.indexOf(k) < 0) ids.push(k);
      return ids.map(repInfo);
    }
  };

  // ---------- uppdrag ----------
  var quests = HR.save.get('dialog.quests', {}) || {};
  function saveQuests() { HR.save.set('dialog.quests', quests); }
  function shortTitle(text) {
    var s = String(text || '').replace(/\s+/g, ' ').trim(), m = s.match(/^.{8,70}?[.!?](\s|$)/);
    s = m ? m[0].trim() : s; return s.length > 72 ? s.slice(0, 69).replace(/\s+\S*$/, '') + '…' : s;
  }
  function questView(id) { var q = quests[id]; return q ? { id: id, state: q.state, title: q.title, text: q.text, tree: q.tree, node: q.node } : null; }
  HR.quests = {
    start: function (id, o, ctx) {
      if (!id) return false; id = String(id); if (quests[id]) return false;
      o = o || {}; ctx = ctx || {};
      var meta = (D().talk && D().talk.quests && (Array.isArray(D().talk.quests) ? D().talk.quests.filter(function (q) { return q && q.id === id; })[0] : D().talk.quests[id])) || {};
      var nodeText = ctx.node && ctx.node.text;
      quests[id] = { state: 'active', title: String(o.title || meta.title || meta.name || shortTitle(nodeText) || id), text: String(o.text || meta.text || meta.desc || nodeText || ''),
        tree: ctx.tree && ctx.tree.id || null, node: ctx.nodeId || null, t: Date.now() };
      saveQuests(); emit('quest:start', { id: id, quest: questView(id) });
      say('Nytt uppdrag: ' + quests[id].title, { tone: 'info', key: 'quest:start:' + id });
      return true;
    },
    done: function (id) {
      id = String(id); var q = quests[id];
      if (q && q.state === 'done') return false;
      if (!q) q = quests[id] = { state: 'active', title: id, text: '', tree: null, node: null, t: Date.now() };
      q.state = 'done'; q.tDone = Date.now(); saveQuests(); emit('quest:done', { id: id, quest: questView(id) });
      say('Uppdrag klart: ' + q.title, { tone: 'ok', key: 'quest:done:' + id });
      return true;
    },
    state: function (id) { return quests[id] ? quests[id].state : undefined; },
    get: questView,
    list: function () { return Object.keys(quests).map(questView); }
  };

  // ---------- villkor ----------
  function cmp(a, op, b) { return op === '>' ? a > b : op === '<' ? a < b : op === '<=' ? a <= b : (op === '=' || op === '==') ? a === b : a >= b; }
  function splitLast(rest) { var i = rest.lastIndexOf(':'); return i < 0 ? [rest, ''] : [rest.slice(0, i), rest.slice(i + 1)]; }
  function idCount(rest) { var p = splitLast(rest), n = num(p[1]); return (p[1] !== '' && isFinite(n) && /^[+-]?\d+(\.\d+)?$/.test(p[1].trim()) && p[0]) ? [p[0], Math.abs(n)] : [rest, 1]; }
  function ctxNow(ctx) { return ctx || (cur ? { tree: cur.tree, node: cur.node, nodeId: cur.nodeId, npc: cur.npc } : {}); }
  function test1(c, ctx) {
    c = c.trim(); if (!c) return true;
    if (c.charAt(0) === '!') return !test1(c.slice(1), ctx);
    var i = c.indexOf(':'), type = i < 0 ? c : c.slice(0, i), rest = i < 0 ? '' : c.slice(i + 1), m, p;
    switch (type) {
      case 'flag': return !!flags[rest];
      case 'rep': m = rest.match(/^(.+):\s*(>=|<=|==|=|>|<)?\s*([+-]?\d+)$/); if (!m) break; return cmp(repGet(m[1]), m[2] || '>=', +m[3]);
      case 'has': p = idCount(rest); return inv.count(p[0]) >= p[1];
      case 'item': return inv.item(rest);
      case 'built': return inv.built(rest);
      case 'blueprint': case 'owns': return inv.owns(rest);
      case 'disc': if (!rest) break; var ds = HR.state.discoveries || {}; for (var k in ds) if (k.indexOf(rest) === 0) return true; return false;
      case 'contact': return !!(HR.aliens && HR.aliens.status && HR.aliens.status(rest) === 'contacted');
      case 'mode': return (HR.state.mode || 'flight') === rest;
      case 'place': var pl = HR.walk && HR.walk.place; return !!pl && (pl === rest || pl.id === rest);
      case 'quest': p = splitLast(rest); if (p[1] === 'done' || p[1] === 'active') return HR.quests.state(p[0]) === p[1]; if (p[1] === 'none') return !quests[p[0]]; return !!quests[rest];
      case 'perk': p = splitLast(rest); if (!p[1]) break; return HR.rep.hasPerk(p[0], p[1]);
      case 'score': m = rest.match(/^\s*(>=|<=|==|=|>|<)?\s*(\d+)$/); if (!m) break; return cmp(HR.state.score || 0, m[1] || '>=', +m[2]);
      case 'true': return true;
      case 'false': return false;
    }
    warn1('okänt villkor: ' + c); return false;
  }
  function test(cond, ctx) {
    try {
      if (cond == null || cond === '') return true;
      if (typeof cond === 'function') return !!cond(ctxNow(ctx));
      if (Array.isArray(cond)) { for (var i = 0; i < cond.length; i++) if (!test(cond[i], ctx)) return false; return true; }
      if (typeof cond !== 'string') { warn1('villkor av fel typ: ' + typeof cond); return false; }
      if (cond.indexOf(' || ') >= 0) return cond.split(' || ').some(function (c) { return test(c, ctx); });
      if (cond.indexOf(' && ') >= 0) return cond.split(' && ').every(function (c) { return test1(c, ctx); });
      return test1(cond, ctx);
    } catch (err) { warn1('villkor kastade (' + String(cond).slice(0, 60) + '): ' + (err && err.message)); return false; }
  }

  // ---------- effekter ----------
  var afterClose = [];
  function effect1(e, ctx) {
    if (typeof e === 'function') { e(ctx); return; }
    if (typeof e !== 'string') { warn1('effekt av fel typ: ' + typeof e); return; }
    e = e.trim(); if (!e) return;
    var i = e.indexOf(':'), type = i < 0 ? e : e.slice(0, i), rest = i < 0 ? '' : e.slice(i + 1), p, m;
    if (!rest && type !== 'close') { warn1('effekt utan värde: ' + e); return; }
    switch (type) {
      case 'flag': HR.flags.set(rest, true); return;
      case 'unflag': HR.flags.set(rest, false); return;
      case 'rep': m = rest.match(/^(.+):\s*([+-]?\d+)$/); if (!m) break; HR.rep.add(m[1], +m[2], ctx.tree && ctx.tree.id); return;
      case 'give': p = idCount(rest); inv.add(p[0], p[1]); return;
      case 'take': p = idCount(rest); if (!inv.take(p[0], p[1])) warn1('take misslyckades (för lite ' + p[0] + ') – lägg ett has-villkor på valet'); return;
      case 'blueprint': inv.grant(rest); return;
      case 'say': say(rest, { tone: 'info' }); return;
      case 'toast': HR.ui.toast(rest); return;
      case 'quest': HR.quests.start(rest, null, ctx); return;
      case 'questdone': HR.quests.done(rest); return;
      case 'event': HR.bus.emit(rest, { tree: ctx.tree || null, node: ctx.node || null, npc: ctx.npc || null }); return;
      case 'tour': HR.bus.emit('tour', { step: rest }); return;
      case 'score': if (!isFinite(num(rest))) break; if (HR.addScore) HR.addScore(Math.round(num(rest))); return;
      case 'close': if (cur) cur.wantClose = 'end'; return;
      case 'open':
        var doOpen = function () { var pn = HR.ui.panel && HR.ui.panel(rest); if (pn && pn.open) pn.open(); else warn1('open: panelen finns inte: ' + rest); };
        if (cur) afterClose.push(doOpen); else doOpen(); return;
      case 'place':
        p = rest.split(':');
        var doPlace = function () { if (HR.enterPlace) HR.enterPlace(p[0], p[1] ? { spawn: p[1] } : undefined); else warn1('place: HR.enterPlace saknas'); };
        if (cur) { afterClose.push(doPlace); cur.wantClose = 'place'; } else doPlace(); return;
    }
    warn1('okänd effekt: ' + e);
  }
  function run(effects, ctx) {
    if (effects == null) return;
    ctx = ctxNow(ctx);
    var list = Array.isArray(effects) ? effects : [effects];
    for (var i = 0; i < list.length; i++) {
      try { effect1(list[i], ctx); } catch (err) { warn1('effekt kastade (' + String(list[i]).slice(0, 60) + '): ' + (err && err.message)); }
    }
  }

  // ---------- träd ----------
  var registry = {}, index = null;
  function normTree(t, key) {
    if (!t || typeof t !== 'object' || !t.nodes) return null;
    if (!t.id && key != null) t.id = String(key);
    if (Array.isArray(t.nodes)) { var m = {}; t.nodes.forEach(function (n, i) { if (n) m[n.id != null ? n.id : i] = n; }); t.nodes = m; }
    return t.id ? t : null;
  }
  function buildIndex() {
    index = {};
    var T = D().talk || {}, A = D().talkAliens || {};
    var byKind = {};
    [A.speciesTrees, A.archetypeTrees].forEach(function (c) { values(c).forEach(function (t) { if (t && t.nodes && t.speakerKind && !byKind[t.speakerKind]) byKind[t.speakerKind] = t; }); });
    [T.trees, A.speciesTrees, A.archetypeTrees, A.councils].forEach(function (c) {
      if (!c || typeof c !== 'object') return;
      var arr = Array.isArray(c);
      for (var k in c) {
        var v = c[k], t = normTree(v, arr ? null : k);
        if (t) { index[t.id] = t; if (!arr && !index[k]) index[k] = t; continue; }
        if (v && typeof v === 'object') for (var k2 in v) { var t2 = normTree(v[k2], Array.isArray(v) ? null : k + ':' + k2); if (t2) { index[t2.id] = t2; if (!index[k]) index[k] = t2; } }
      }
    });
    for (var bk in byKind) if (!index[bk]) index[bk] = byKind[bk];   // find('grey') / find('species:<id>') / find('<art-id>')
  }
  function find(id) {
    if (id == null) return null; if (typeof id === 'object') return normTree(id);
    id = String(id); if (registry[id]) return registry[id];
    if (!index) { try { buildIndex(); } catch (err) { index = {}; warn1('kunde inte läsa samtalsdata: ' + err.message); } }
    return index[id] || index['species:' + id] || null;
  }

  // ---------- talare, art och översättare ----------
  var ALIEN = { grey: 1, 'tall-grey': 1, mantis: 1, nordic: 1, reptilian: 1, 'tall-white': 1, 'energy-being': 1, hybrid: 1 };
  function isAlienKind(k) { return !!k && (String(k).indexOf('species:') === 0 || ALIEN[k] === 1); }
  function hasTranslator() {
    if (flags.translator) return true;
    try { if (HR.inv && HR.inv.hasItem) return !!HR.inv.hasItem('translator'); } catch (x) {}
    return true;
  }
  function needsTranslator(kind) { return isAlienKind(kind) && !hasTranslator(); }
  function kindRec(kind) {
    var k = D().beings && D().beings.kinds; if (!k || !kind) return null;
    if (!Array.isArray(k) && k[kind]) return k[kind];
    var a = values(k); for (var i = 0; i < a.length; i++) if (a[i] && a[i].id === kind) return a[i];
    return null;
  }
  var KIND_SV = { human: 'Människa', robot: 'Robot', android: 'Android', ai: 'AI', drone: 'Drönare', grey: 'Grey', 'tall-grey': 'Lång Grey', mantis: 'Mantis', nordic: 'Nordic',
    reptilian: 'Reptilian', 'tall-white': 'Tall White', 'energy-being': 'Energivarelse', hybrid: 'Hybrid', cyborg: 'Cyborg', hologram: 'Hologram' };
  function kindLabel(kind) {
    if (!kind) return '';
    var r = kindRec(kind); if (r && (r.name || r.label)) return String(r.name || r.label);
    if (kind.indexOf('species:') === 0) { var sp = speciesRec(kind.slice(8)); return sp && sp.name ? sp.name : kind.slice(8); }
    return KIND_SV[kind] || kind.charAt(0).toUpperCase() + kind.slice(1);
  }
  function crewRec(id) {
    var c = D().talk && D().talk.crew; if (!c || !id) return null;
    if (!Array.isArray(c) && c[id] && typeof c[id] === 'object') return c[id];
    var a = values(c); for (var i = 0; i < a.length; i++) if (a[i] && a[i].id === id) return a[i];
    return null;
  }
  function speakerOf(c, node) {
    var o = c.opts, t = c.tree, npc = c.npc;
    var base = { name: o.name || (npc && npc.name) || t.speakerName || kindLabel(o.kind || t.speakerKind) || '…', kind: o.kind || t.speakerKind || (npc && npc.kind) || '', faction: o.faction || t.faction || null, self: false };
    var s = node && node.speaker;
    if (s && typeof s === 'string' && s !== base.name && s !== base.kind) {
      var low = s.toLowerCase(), cr;
      if (low === 'ada' && !crewRec('ada')) base = { name: 'ADA', kind: 'ai', faction: null };
      else if (low === 'player' || low === 'du' || low === 'you' || low === 'spelare') base = { name: 'Du', kind: 'human', faction: null, self: true };
      else if ((cr = crewRec(s) || crewRec(low))) base = { name: cr.name || s, kind: cr.kind || 'human', faction: cr.faction || null };
      else if (isAlienKind(s) || kindRec(s) || KIND_SV[s]) base = { name: kindLabel(s), kind: s, faction: null };
      else base = { name: s, kind: '', faction: base.faction };
    }
    if (!base.faction) {
      var kr = kindRec(base.kind), sl = base.kind.indexOf('species:') === 0 && D().beings && D().beings.speciesLink && D().beings.speciesLink[base.kind.slice(8)];
      base.faction = (kr && kr.faction) || (sl && sl.faction) || (base.kind.indexOf('species:') === 0 ? base.kind : null);
    }
    return base;
  }
  var SYL = ['kh', 'zr', 'aa', 'ii', "'", 'th', 'xo', 'mm', 'ul', 'qe', 'ss', 'rr', 'oo', 'ny', 'tk', 'eh'];
  function scramble(text, kind) {
    var tr = D().talkAliens && D().talkAliens.translator, un = tr && tr.untranslated, tex = null;
    if (un) tex = un[kind] || un[String(kind).replace(/^species:/, '')] || un['default'] || null;
    if (typeof tex === 'string') tex = [tex];
    if (tex && !Array.isArray(tex) && typeof tex === 'object') tex = tex.glyphs || tex.samples || tex.lines || tex.words || tex.text || null;
    if (typeof tex === 'string') tex = [tex];
    var pool = [], words = false;
    if (Array.isArray(tex) && tex.length > 1) { tex.forEach(function (s) { if (typeof s === 'string' && s) pool.push(s); }); words = pool.join('').length / (pool.length || 1) > 3; }
    else if (Array.isArray(tex)) tex.forEach(function (s) { if (typeof s !== 'string' || !s) return; if (/\s/.test(s)) { words = true; s.split(/\s+/).forEach(function (w) { if (w) pool.push(w); }); } else pool.push(s); });
    var rnd = U.rng('scr:' + kind + ':' + text), out = '', target = Math.max(12, Math.min(160, Math.round(String(text).length * 0.8))), guard = 0;
    if (pool.length === 1 && !words) { pool = Array.from(pool[0]); }
    if (!pool.length) pool = SYL;
    var longish = words || pool.join('').length / pool.length > 3;
    while (out.length < target && guard++ < 400) {
      var w = '';
      if (longish) w = pool[Math.floor(rnd() * pool.length)];
      else { var n = 2 + Math.floor(rnd() * 4); for (var j = 0; j < n; j++) w += pool[Math.floor(rnd() * pool.length)]; }
      out += (out ? (words ? '   ' : rnd() < 0.14 ? ' · ' : ' ') : '') + w;
    }
    return out;
  }
  var GUESS = ['(Nicka)', '(Visa öppna händer)', '(Stå stilla och lyssna)', '(Peka mot stjärnorna)', '(Härma ljudet)', '(Buga)'];
  function guessText(i, n) {
    var tr = D().talkAliens && D().talkAliens.translator, g = tr && Array.isArray(tr.guesses) && tr.guesses.length ? tr.guesses : GUESS;
    if (n > 1 && i === n - 1) return '(Backa undan)';
    var s = g[i % g.length]; return typeof s === 'string' ? s : (s && s.text) || GUESS[i % GUESS.length];
  }
  function translatorHint() {
    var tr = D().talkAliens && D().talkAliens.translator, h = tr && (tr.hint || tr.howToGet || tr.note);
    return typeof h === 'string' && h ? h : 'Du förstår inte språket och får gissa. Skaffa en översättare – titta efter den i Bygg-panelen eller hos en handlare.';
  }

  // ---------- gränssnitt ----------
  var css = [
    '#dialog-layer{position:fixed;inset:0;z-index:7;pointer-events:none;}',
    '#dialog-float{position:fixed;inset:0;z-index:2;pointer-events:none;overflow:hidden;}',
    '.dialog-sheet{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(10px + var(--sab));width:min(720px,calc(100% - 16px));max-height:60%;display:flex;flex-direction:column;pointer-events:auto;',
    ' background:linear-gradient(180deg,rgba(12,17,30,.9),rgba(6,9,17,.95));border:1px solid var(--line);border-top:2px solid var(--dialog-c,var(--cold));border-radius:14px;',
    ' -webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);box-shadow:0 18px 50px rgba(0,0,0,.6);animation:dialog-in .22s ease-out;touch-action:pan-y;}',
    '@keyframes dialog-in{from{opacity:0;transform:translateX(-50%) translateY(18px);}to{opacity:1;transform:translateX(-50%) translateY(0);}}',
    '.dialog-head{display:flex;align-items:center;gap:12px;padding:10px 12px 6px;flex:none;}',
    '.dialog-port{flex:none;width:72px;height:72px;border-radius:12px;overflow:hidden;border:1px solid var(--dialog-c,var(--line));background:#070a12;display:flex;align-items:center;justify-content:center;',
    ' box-shadow:0 0 18px -6px var(--dialog-c,transparent);}',
    '.dialog-port canvas,.dialog-port img{width:100%;height:100%;display:block;object-fit:cover;}',
    '.dialog-ini{font:700 34px/1 var(--f-display);color:var(--dialog-c,var(--cold));text-shadow:0 0 14px var(--dialog-c,transparent);}',
    '.dialog-who{min-width:0;flex:1;}',
    '.dialog-name{font:700 19px/1.15 var(--f-display);letter-spacing:.04em;color:var(--text);overflow-wrap:anywhere;}',
    '.dialog-tags{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px;}',
    '.dialog-tag{font:600 10px/1 var(--f-mono);letter-spacing:.08em;text-transform:uppercase;padding:4px 6px;border-radius:5px;border:1px solid var(--dialog-c,var(--line));color:var(--dialog-c,var(--dim));}',
    '.dialog-tag.rep{border-color:var(--line);color:var(--dim);}',
    '.dialog-x{flex:none;align-self:flex-start;width:44px;height:44px;border-radius:10px;border:1px solid var(--line);background:transparent;color:var(--dim);font:600 20px/1 var(--f-body);cursor:pointer;}',
    '.dialog-x:hover{color:var(--text);border-color:var(--text);}',
    '.dialog-scroll{overflow:hidden auto;-webkit-overflow-scrolling:touch;padding:2px 12px 12px;min-height:0;}',
    '.dialog-text{font:400 16px/1.5 var(--f-body);color:var(--text);min-height:3em;cursor:pointer;overflow-wrap:anywhere;white-space:pre-wrap;padding:4px 2px 8px;}',
    '.dialog-text.alien{font-family:var(--f-mono);color:var(--hyper);letter-spacing:.06em;}',
    '.dialog-text.self{color:var(--dim);font-style:italic;}',
    '.dialog-text .dialog-caret{display:inline-block;width:.5em;height:1em;vertical-align:-.15em;margin-left:2px;background:var(--dialog-c,var(--cold));opacity:.8;animation:dialog-blink .7s steps(2) infinite;}',
    '@keyframes dialog-blink{50%{opacity:0;}}',
    '.dialog-hint{font:400 13px/1.4 var(--f-body);color:var(--signal);border:1px dashed rgba(255,179,71,.45);border-radius:9px;padding:7px 9px;margin:0 0 8px;}',
    '.dialog-opts{display:flex;flex-direction:column;gap:6px;}',
    '.dialog-opt{display:flex;align-items:center;gap:10px;width:100%;min-height:44px;padding:9px 12px;text-align:left;font:500 15px/1.3 var(--f-body);color:var(--text);',
    ' background:rgba(255,255,255,.055);border:1px solid var(--line);border-radius:10px;cursor:pointer;overflow-wrap:anywhere;}',
    '.dialog-opt:hover,.dialog-opt:focus-visible{border-color:var(--signal);background:rgba(255,179,71,.1);outline:none;}',
    '.dialog-opt:active{background:rgba(255,179,71,.2);}',
    '.dialog-opt .n{flex:none;width:24px;height:24px;border-radius:6px;display:flex;align-items:center;justify-content:center;font:600 12px/1 var(--f-mono);color:#1a1206;background:var(--signal);}',
    '.dialog-opt.cont{justify-content:center;font-family:var(--f-display);font-weight:600;letter-spacing:.06em;border-color:rgba(255,179,71,.5);color:var(--signal);}',
    'body.dialog-open #touch{display:none!important;}',
    'body.dialog-open #side{visibility:hidden!important;}',
    'body.dialog-open #prompt{display:none!important;}',
    'body.dialog-open #bubble{bottom:calc(var(--dialog-h,300px) + 20px + var(--sab))!important;}',
    '@media (max-width:640px){.dialog-sheet{max-height:66%;}.dialog-port{width:56px;height:56px;border-radius:10px;}.dialog-ini{font-size:26px;}.dialog-name{font-size:17px;}.dialog-tags{margin-top:5px;}',
    ' .dialog-tag.kind{display:none;}.dialog-head{padding:9px 10px 4px;gap:10px;}.dialog-scroll{padding:2px 10px 10px;}.dialog-text{font-size:15px;line-height:1.42;min-height:2.84em;padding-bottom:6px;}',
    ' .dialog-opt{font-size:14.5px;padding:7px 10px;gap:9px;}',
    ' body.dialog-open #bubble{padding:7px 12px 8px!important;}body.dialog-open #bubble .txt{font-size:13px;line-height:1.35;max-height:2.7em;overflow:hidden;}body.dialog-open #bubble .more{display:none;}}',
    '@media (orientation:landscape) and (max-height:520px){',
    ' .dialog-sheet{left:auto;right:calc(8px + var(--sar));bottom:calc(8px + var(--sab));transform:none;width:calc(50% - 12px);max-height:calc(100% - 16px - var(--sab));animation-name:dialog-in-l;}',
    ' .dialog-port{width:48px;height:48px;border-radius:9px;}.dialog-ini{font-size:24px;}.dialog-head{padding:8px 10px 4px;gap:10px;}.dialog-name{font-size:16px;}.dialog-tags{margin-top:4px;}',
    ' .dialog-text{font-size:14px;line-height:1.4;min-height:2.8em;padding-bottom:6px;}.dialog-opt{font-size:14px;padding:7px 10px;}.dialog-scroll{padding:2px 10px 10px;}',
    ' body.dialog-open #bubble{left:calc(25% + var(--sal))!important;bottom:calc(10px + var(--sab))!important;width:min(380px,calc(50% - 24px))!important;min-width:0!important;}',
    '}',
    '@keyframes dialog-in-l{from{opacity:0;transform:translateX(18px);}to{opacity:1;transform:none;}}',
    '.dialog-float{position:absolute;left:0;top:0;max-width:220px;padding:5px 9px;border-radius:10px 10px 10px 2px;background:rgba(8,12,22,.84);border:1px solid var(--line);color:var(--text);',
    ' font:500 12.5px/1.3 var(--f-body);opacity:0;transition:opacity .25s;will-change:transform;white-space:normal;overflow-wrap:anywhere;}',
    '.dialog-float.on{opacity:1;}.dialog-float.alien{color:var(--hyper);border-color:rgba(197,139,255,.45);}.dialog-float.warn{color:var(--warn);}',
    '.dialog-rel{display:flex;flex-direction:column;gap:10px;}',
    '.dialog-rel-row{border:1px solid var(--line);border-left:3px solid var(--c,var(--cold));border-radius:10px;padding:9px 11px;background:rgba(255,255,255,.03);}',
    '.dialog-rel-top{display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap;}',
    '.dialog-rel-name{font:600 15px/1.2 var(--f-display);letter-spacing:.03em;color:var(--text);}',
    '.dialog-rel-lab{font:600 11px/1 var(--f-mono);letter-spacing:.06em;text-transform:uppercase;color:var(--c,var(--cold));}',
    '.dialog-rel-bar{position:relative;height:8px;border-radius:4px;background:rgba(255,255,255,.08);margin:8px 0 6px;overflow:hidden;}',
    '.dialog-rel-bar i{position:absolute;top:0;bottom:0;background:var(--c,var(--cold));border-radius:4px;}',
    '.dialog-rel-bar b{position:absolute;left:50%;top:0;bottom:0;width:1px;background:rgba(255,255,255,.45);}',
    '.dialog-rel-sub{font:400 12.5px/1.4 var(--f-body);color:var(--dim);}',
    '.dialog-rel-sub .mono{color:var(--text);}',
    '.dialog-logfoot{margin-top:10px;padding-top:10px;border-top:1px solid var(--line);display:flex;justify-content:flex-end;}'
  ].join('\n');
  var styleEl = document.createElement('style'); styleEl.textContent = css; document.head.appendChild(styleEl);

  var ui = null, cur = null, raf = 0;
  function buildUI() {
    if (ui) return ui;
    ui = {};
    ui.layer = el('div', { id: 'dialog-layer' });
    ui.port = el('div', { class: 'dialog-port' });
    ui.name = el('div', { class: 'dialog-name' });
    ui.tags = el('div', { class: 'dialog-tags' });
    ui.x = el('button', { class: 'dialog-x', type: 'button', 'aria-label': 'Avsluta samtalet', text: '×', help: 'Avslutar samtalet och ger dig styrningen tillbaka.' });
    ui.text = el('div', { class: 'dialog-text', help: 'Det den du pratar med säger. Tryck för att visa hela repliken direkt.' });
    ui.hint = el('div', { class: 'dialog-hint' });
    ui.opts = el('div', { class: 'dialog-opts' });
    ui.scroll = el('div', { class: 'dialog-scroll' }, [ui.text, ui.hint, ui.opts]);
    ui.sheet = el('div', { class: 'dialog-sheet', role: 'dialog', 'aria-label': 'Samtal' }, [el('div', { class: 'dialog-head' }, [ui.port, el('div', { class: 'dialog-who' }, [ui.name, ui.tags]), ui.x]), ui.scroll]);
    ui.x.addEventListener('click', function () { close('closed'); });
    ui.text.addEventListener('click', function () { guard(function () { if (cur && !cur.done) finishTyping(); }); });
    document.body.appendChild(ui.layer);
    if (window.ResizeObserver) { try { new ResizeObserver(function () { setH(); }).observe(ui.sheet); } catch (x) {} }
    return ui;
  }
  function setH() { if (ui && cur) document.body.style.setProperty('--dialog-h', Math.round(ui.sheet.offsetHeight) + 'px'); }
  function guard(fn) {   // allt som körs ur ett samtal: ett fel får aldrig lämna spelaren låst
    try { fn(); } catch (err) {
      if (HR.fail) HR.fail('dialog', err);
      try { close('error'); } catch (x) { hardRestore(); }
    }
  }
  function hardRestore() {
    document.body.classList.remove('dialog-open');
    if (cur && cur.tookControl) HR.state.control = true;
    if (ui && ui.sheet.parentNode) ui.sheet.parentNode.removeChild(ui.sheet);
    cur = null; afterClose.length = 0;
  }
  var portCache = {};
  function setPortrait(sp, color) {
    var key = sp.kind + '|' + sp.name; if (ui.portKey === key) return; ui.portKey = key;
    ui.port.innerHTML = '';
    var p = null;
    if (!sp.self && sp.kind && HR.chars && HR.chars.portrait) {
      try { p = portCache[sp.kind] || HR.chars.portrait(sp.kind, 96); if (p) portCache[sp.kind] = p; } catch (err) { warn1('porträtt misslyckades för ' + sp.kind + ': ' + (err && err.message)); p = null; }
    }
    if (typeof p === 'string') ui.port.appendChild(el('img', { src: p, alt: '' }));
    else if (p && p.nodeType === 1) {
      if (p.tagName === 'CANVAS' && p.parentNode && p.parentNode !== ui.port) { try { ui.port.appendChild(el('img', { src: p.toDataURL(), alt: '' })); } catch (x) { ui.port.appendChild(p); } }
      else ui.port.appendChild(p);
    }
    else ui.port.appendChild(el('span', { class: 'dialog-ini', text: (sp.name || '?').replace(/[^A-Za-zÅÄÖåäö0-9]/g, '').charAt(0).toUpperCase() || '?' }));
  }

  function open(treeOrId, opts) {
    var tree = find(treeOrId);
    if (!tree) { warn1('samtalsträdet finns inte: ' + (typeof treeOrId === 'string' ? treeOrId : '(objekt utan id/nodes)')); return false; }
    opts = opts || {};
    if (cur) close('replaced');
    buildUI();
    var ok = false;
    cur = { tree: tree, opts: opts, npc: opts.npc || null, node: null, nodeId: null, full: '', shown: 0, done: true, tookControl: false, wantClose: null, lastChoice: null, hops: 0 };
    try {
      if (HR.state.control !== false) { HR.state.control = false; cur.tookControl = true; }
      document.body.classList.add('dialog-open');
      ui.portKey = null; ui.layer.appendChild(ui.sheet);
      emit('dialog:open', { tree: tree, npc: cur.npc });
      var start = opts.start || tree.start || Object.keys(tree.nodes)[0];
      show(start);
      ok = true;
    } catch (err) { if (HR.fail) HR.fail('dialog.open', err); }
    finally { if (!ok && cur) { try { close('error'); } catch (x) { hardRestore(); } } }
    return ok && !!cur;
  }

  function close(reason) {
    if (!cur) return;
    var c = cur, after = afterClose.splice(0);
    try {
      cancelAnimationFrame(raf); raf = 0;
      if (c.npc && c.npc.setMood && c.moodSet) { try { c.npc.setMood('neutral'); } catch (x) {} }
    } finally {
      cur = null;
      document.body.classList.remove('dialog-open');
      document.body.style.removeProperty('--dialog-h');
      if (c.tookControl) HR.state.control = true;
      if (ui && ui.sheet.parentNode) ui.sheet.parentNode.removeChild(ui.sheet);
    }
    var info = { tree: c.tree, node: c.nodeId, reason: reason || 'end', lastChoice: c.lastChoice };
    emit('dialog:close', info);
    if (c.opts.onEnd) { try { c.opts.onEnd(info); } catch (err) { warn1('onEnd kastade: ' + (err && err.message)); } }
    for (var i = 0; i < after.length; i++) { try { after[i](); } catch (err) { warn1('uppskjuten effekt kastade: ' + (err && err.message)); } }
  }

  function show(nodeId) {
    var c = cur; if (!c) return;
    if (nodeId == null) { close('end'); return; }
    var node = c.tree.nodes[nodeId];
    if (!node) { warn1('noden finns inte: ' + c.tree.id + ' → ' + nodeId); close('end'); return; }
    c.node = node; c.nodeId = nodeId;
    if (node.effects) run(node.effects, { tree: c.tree, node: node, nodeId: nodeId, npc: c.npc });
    if (cur !== c) return;
    if (c.wantClose) { close(c.wantClose); return; }
    if ((node.text == null || node.text === '') && !(node.options && node.options.length)) {   // ren effektnod
      if (++c.hops > 30) { warn1('ändlös kedja av tomma noder i ' + c.tree.id); close('end'); return; }
      show(node.next); return;
    }
    c.hops = 0;
    var sp = speakerOf(c, node), color = sp.self ? 'var(--dim)' : (sp.faction ? HR.rep.color(sp.faction) : (isAlienKind(sp.kind) ? 'var(--hyper)' : 'var(--cold)'));
    ui.sheet.style.setProperty('--dialog-c', color);
    setPortrait(sp, color);
    ui.name.textContent = sp.name;
    ui.tags.innerHTML = '';
    var kl = sp.self ? '' : kindLabel(sp.kind);
    if (kl && kl !== sp.name) ui.tags.appendChild(el('span', { class: 'dialog-tag' + (sp.faction ? ' kind' : ''), text: kl }));
    if (sp.faction && !sp.self) {
      var fi = repInfo(sp.faction);
      if (fi.name !== kl && fi.name !== sp.name) ui.tags.appendChild(el('span', { class: 'dialog-tag', text: fi.name }));
      ui.tags.appendChild(el('span', { class: 'dialog-tag rep', text: fi.label, help: 'Så ser den här gruppen på dig just nu. Se alla under Relationer i loggboken.' }));
    }
    c.scrambled = !sp.self && !c.opts.translate && !c.tree.noTranslator && needsTranslator(sp.kind);
    var text = String(node.text == null ? '' : node.text);
    c.full = c.scrambled ? scramble(text, sp.kind) : text;
    ui.text.className = 'dialog-text' + (c.scrambled ? ' alien' : '') + (sp.self ? ' self' : '');
    ui.hint.style.display = c.scrambled ? '' : 'none';
    if (c.scrambled) ui.hint.textContent = translatorHint();
    ui.opts.innerHTML = ''; ui.scroll.scrollTop = 0;
    c.shown = 0; c.done = false; c.acc = 0; c.last = 0;
    if (c.npc && !sp.self) {
      try { if (c.npc.say) c.npc.say(Math.max(0.8, c.full.length / 48 + 0.3)); } catch (x) {}
      if (node.mood && c.npc.setMood) { try { c.npc.setMood(node.mood); c.moodSet = true; } catch (x) {} }
    }
    emit('dialog:line', { tree: c.tree, node: node, nodeId: nodeId, npc: c.npc });
    if (cur !== c) return;
    if (!c.full) finishTyping(); else { paint(); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); c.timer = setTimeout(function () { if (cur === c && c.node === node && !c.done) guard(finishTyping); }, 400 + c.full.length * 40); }
    setH();
  }
  function paint() {
    var c = cur; ui.text.textContent = c.full.slice(0, c.shown);
    if (!c.done) ui.text.appendChild(el('span', { class: 'dialog-caret' }));
  }
  function tick(now) {
    raf = 0; var c = cur; if (!c || c.done) return;
    var dt = c.last ? Math.min(0.1, (now - c.last) / 1000) : 0.016; c.last = now;
    c.acc += dt * 62;
    if (c.acc >= 1) {
      var n = Math.floor(c.acc); c.acc -= n; c.shown = Math.min(c.full.length, c.shown + n);
      if (c.shown >= c.full.length) { guard(finishTyping); return; }
      paint();
    }
    raf = requestAnimationFrame(tick);
  }
  function finishTyping() {
    var c = cur; if (!c || c.done) return;
    clearTimeout(c.timer); cancelAnimationFrame(raf); raf = 0;
    c.shown = c.full.length; c.done = true; paint();
    var node = c.node, ctx = { tree: c.tree, node: node, nodeId: c.nodeId, npc: c.npc };
    var list = (Array.isArray(node.options) ? node.options : []).filter(function (o) { return o && test(o['if'], ctx); });
    c.visible = list;
    ui.opts.innerHTML = '';
    if (list.length) list.forEach(function (o, i) {
      var b = el('button', { class: 'dialog-opt', type: 'button', help: 'Ditt svar. Välj med tryck eller siffertangenten.' }, [el('span', { class: 'n', text: String(i + 1) }), el('span', { text: c.scrambled ? guessText(i, list.length) : String(o.text == null ? '…' : o.text) })]);
      b.addEventListener('click', function () { choose(i); });
      ui.opts.appendChild(b);
    });
    else {
      var end = node.next == null;
      var b = el('button', { class: 'dialog-opt cont', type: 'button', text: end ? 'Avsluta' : 'Fortsätt', help: end ? 'Avslutar samtalet.' : 'Går vidare till nästa replik. Enter eller mellanslag gör samma sak.' });
      b.addEventListener('click', function () { choose(-1); });
      ui.opts.appendChild(b);
    }
    setH();
  }
  function choose(i) {
    guard(function () {
      var c = cur; if (!c) return;
      if (document.body.classList.contains('helpmode')) return;
      if (!c.done) { finishTyping(); return; }
      var node = c.node;
      if (i < 0 || !c.visible || !c.visible.length) { if (c.visible && c.visible.length) return; show(node.next); return; }
      var o = c.visible[i]; if (!o) return;
      c.lastChoice = o; c.visible = null;
      emit('dialog:choice', { tree: c.tree, node: node, nodeId: c.nodeId, option: o, index: i });
      if (cur !== c) return;
      if (o.effects) run(o.effects, { tree: c.tree, node: node, nodeId: c.nodeId, npc: c.npc, option: o });
      if (cur !== c) return;
      if (c.wantClose) { close(c.wantClose); return; }
      show(o.next);
    });
  }
  window.addEventListener('keydown', function (e) {
    if (!cur) return;
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    var code = e.code, n = /^(Digit|Numpad)([1-9])$/.exec(code);
    var handled = true;
    if (code === 'Escape') close('closed');
    else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') { if (!cur.done) guard(finishTyping); else if (!cur.visible || !cur.visible.length) choose(-1); else if (cur.visible.length === 1) choose(0); }
    else if (n) { if (!cur.done) guard(finishTyping); else choose(+n[2] - 1); }
    else handled = /^(Key[WASDEQRF]|Arrow|Shift|Tab)/.test(code);   // inget styrs medan man pratar
    if (handled) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  // ---------- relationer ----------
  function openRelations() {
    var list = HR.rep.factions();
    return HR.ui.modal({
      title: 'Relationer', build: function (body) {
        var wrap = el('div', { class: 'dialog-rel' });
        if (!list.length) wrap.appendChild(el('p', { class: 'dim', text: 'Du har inte träffat någon grupp ännu. Prata med folk och varelser du möter, så dyker de upp här.' }));
        list.sort(function (a, b) { return b.value - a.value; }).forEach(function (f) {
          var v = f.value, lo = Math.min(0, v), w = Math.abs(v);
          var bar = el('div', { class: 'dialog-rel-bar' }, [el('i', { style: { left: (50 + lo / 2) + '%', width: Math.max(1, w / 2) + '%' } }), el('b')]);
          var sub = el('div', { class: 'dialog-rel-sub' });
          sub.appendChild(el('span', { class: 'mono', text: (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v) }));
          sub.appendChild(document.createTextNode(' av 100. ' + (f.nextPerk ? 'Nästa förmån vid ' + f.nextPerk.at + ': ' + f.nextPerk.name.replace(/[.!?]+$/, '') + '.' : (f.perks.length ? 'Alla förmåner är upplåsta.' : ''))));
          var owned = f.perks.filter(function (p) { return p.owned; }).map(function (p) { return p.name; });
          if (owned.length) sub.appendChild(el('div', { text: 'Du har: ' + owned.map(function (n) { return n.replace(/[.!?]+$/, ''); }).join(' · ') + '.' }));
          var row = el('div', { class: 'dialog-rel-row', style: { '--c': f.color } }, [el('div', { class: 'dialog-rel-top' }, [el('span', { class: 'dialog-rel-name', text: f.name }), el('span', { class: 'dialog-rel-lab', text: f.label })]), bar, sub]);
          row.style.setProperty('--c', f.color);
          HR.ui.help(row, 'Ditt rykte hos ' + f.name + ', från −100 till +100. Det ändras av vad du säger och gör.');
          wrap.appendChild(row);
        });
        body.appendChild(wrap);
      }
    });
  }

  // ---------- barks och svävande text ----------
  function barkFrom(src, context, key) {
    if (!src) return null;
    if (Array.isArray(src)) return pick(src, key);
    if (typeof src === 'string') return src;
    if (typeof src === 'object') {
      if (context && src[context]) return barkFrom(src[context], null, key + ':' + context);
      if (context) return barkFrom(src.any || src.idle || src['default'], null, key + ':any');
      var all = []; for (var k in src) { var v = src[k]; if (Array.isArray(v)) all = all.concat(v); else if (typeof v === 'string') all.push(v); }
      return pick(all, key);
    }
    return null;
  }
  function bark(id, context) {
    try {
      if (!id) return null; id = String(id);
      var T = D().talk || {}, A = D().talkAliens || {}, bare = id.replace(/^species:/, '');
      return barkFrom(T.crewBarks && T.crewBarks[id], context, 'c:' + id) || barkFrom(T.barks && (T.barks[id] || T.barks[bare]), context, 't:' + id) ||
        barkFrom(A.barks && (A.barks[id] || A.barks[bare]), context, 'a:' + id) || null;
    } catch (err) { warn1('bark kastade: ' + (err && err.message)); return null; }
  }
  var floats = [], floatHost = null, tmpV = HR.THREE ? new HR.THREE.Vector3() : null, FLOAT_MAX = 8;
  function floatText(pos, text, o) {
    if (!pos || !text || !tmpV) return false;
    if (typeof o === 'number') o = { ms: o }; o = o || {};
    if (!floatHost) { floatHost = el('div', { id: 'dialog-float', 'aria-hidden': 'true' }); document.body.appendChild(floatHost); }
    var f = null, now = performance.now(), i;
    for (i = 0; i < floats.length; i++) if (!floats[i].on) { f = floats[i]; break; }
    if (!f && floats.length < FLOAT_MAX) { f = { el: el('div', { class: 'dialog-float' }), pos: new HR.THREE.Vector3(), on: false }; floatHost.appendChild(f.el); floats.push(f); }
    if (!f) { f = floats[0]; for (i = 1; i < floats.length; i++) if (floats[i].until < f.until) f = floats[i]; }
    f.pos.copy(pos); f.local = !!o.local; f.on = true; f.until = now + (o.ms || Math.max(1800, 1200 + String(text).length * 55)); f.vis = false;
    f.el.textContent = String(text); f.el.className = 'dialog-float' + (o.tone ? ' ' + o.tone : '');
    return true;
  }
  function updateFloats() {
    if (!floats.length) return;
    var now = performance.now();
    for (var i = 0; i < floats.length; i++) {
      var f = floats[i]; if (!f.on) continue;
      if (now > f.until) { f.on = false; f.el.classList.remove('on'); continue; }
      var w = f.pos;
      if (f.local) { if (HR.walk && HR.walk.localToWorld) w = HR.walk.localToWorld(f.pos, tmpV) || tmpV; }
      var p = HR.project(w), vis = !p.behind && p.x > -100 && p.y > -60 && p.x < window.innerWidth + 100 && p.y < window.innerHeight + 60;
      if (vis) f.el.style.transform = 'translate(' + Math.round(p.x) + 'px,' + Math.round(p.y) + 'px) translate(-12px,-100%)';
      if (vis !== f.vis) { f.vis = vis; f.el.classList.toggle('on', vis); }
    }
  }

  HR.dialog = {
    open: open, close: function () { close('closed'); }, isOpen: function () { return !!cur; },
    current: function () { return cur ? { tree: cur.tree, nodeId: cur.nodeId, npc: cur.npc } : null; },
    find: find,
    register: function (tree) { var t = normTree(tree); if (!t) { warn1('register: trädet saknar id eller nodes'); return null; } registry[t.id] = t; return t; },
    test: test, run: run, bark: bark, floatText: floatText, needsTranslator: needsTranslator, openRelations: openRelations,
    _choose: choose, _skip: function () { guard(finishTyping); }
  };

  HR.register({
    id: 'dialog',
    init: function () {
      HR.bus.on('ready', function () {
        var p = HR.ui.panel && HR.ui.panel('log'); if (!p || !p.body) return;
        var b = el('button', { class: 'btn sm', type: 'button', text: 'Relationer' });
        HR.ui.help(b, 'Visar hur varje grupp och art ser på dig, och vilken förmån som väntar härnäst.');
        b.addEventListener('click', function () { if (document.body.classList.contains('helpmode')) return; openRelations(); });
        p.body.appendChild(el('div', { class: 'dialog-logfoot' }, [b]));
      });
      HR.bus.on('death', function () { if (cur) close('closed'); });
    },
    update: function () { updateFloats(); }
  });
})();
