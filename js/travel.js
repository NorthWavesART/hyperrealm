/* Hyperrealm — travel.js  (modul-id 'travel')
   RESOR: överblick, kurs och snabbresa.

   SKÄRM "Resor" (helskärmsark, egen DOM, sätter HR.state.modal medan den är öppen):
     karta (Solsystemet med banor · Närområdet · Galaxen; dra = panorera, hjul/knappar = zooma, tryck = välj),
     flikarna Platser (aktuellt mål, landningsplatser ur HR.sites, kontakter, upptäckter) och Logbok (platser
     du besökt, första besök, vad du hittade där). Varje post: avstånd, om den finns i den här tiden,
     "Sätt kurs" (HR.flyTo) och för landningsplatser "Res dit" (snabbresa + landning).
   NÅS VIA  tangent T · flygknappen "Resor" (HR.actions 'travel:open', prioritet 1.9 = G-platsen bredvid
            "Res dig ur stolen") · HR.menu.add om settings.js finns · knappen "Resor och snabbresa" som
            läggs in i holobordets fönster i skeppet (ship.js behåller sitt eget innehåll).
   SNABBRESA  bara till upptäckta/öppna platser, inte under möte (HR.encounters.active) eller strid
            (HR.combat.active), inte under landning/maskhål/tidsresa. Kostar skeppstid (timmar efter avstånd,
            sparas). Sänder 'transition' {kind:'warp', in:true|false, from:'travel'} — sätter en lyssnare
            payload.handled = true (eller sänder 'transition:ack') inom 100 ms ritar vi ingen egen tunnel.
            Flyttar skeppet bredvid kroppen och landar sedan med HR.landing.land(siteId).
   MÅLMARKÖR  valt resmål syns i flygläge som markör med avstånd och ankomsttid (kantpil när det är bakom/utanför);
            till fots en kompassremsa överst med det parkerade skeppet och platsens intressepunkter.
   API   HR.travel = { open(tab?), close(), toggle(), isOpen(), fastTravel(siteId, {land}), setCourse(entity|id, site?),
                       setTarget(entity|id|null, {label, source, site}) (resmål + markör utan autopilot),
                       beacon() -> {ent, site}|null, clearBeacon(), canTravel(siteId) -> {ok, why}, visits() }
   HÄNDELSER  'travel:open' 'travel:close' 'travel:start' {site, entity} 'travel:jump' {site, entity, hours}
              'travel:arrive' {site, entity} 'travel:beacon' {entity, site} 'travel:visit' {place, first}
   SPARAT  HR.save 'travel' { visits:{placeId:{name, first, last, n, logT, found:[ids]}}, shipH, jumps, beacon }  */
(function () {
  'use strict';
  var HR = window.HR; if (!HR) return;
  var THREE = HR.THREE, U = HR.util, V3 = THREE.Vector3;
  var el = function (t, a, c) { return HR.ui.el(t, a, c); };
  function fail(w, e) { try { HR.fail('travel:' + w, e); } catch (x) {} }
  function say(t, o) { try { HR.say(t, o); } catch (e) {} }
  function toast(t, tone) {
    if (isOpen && ui.msg) {          // reseskärmen ligger över toast-lagret: visa meddelandet i skärmen i stället
      ui.msg.textContent = t; ui.msg.className = 'travel-msg' + (tone ? ' ' + tone : ''); clearTimeout(ui.msgT);
      ui.msgT = setTimeout(function () { if (ui.msg) ui.msg.className = 'travel-msg hide'; }, 3800);
      return;
    }
    try { HR.ui.toast(t, tone); } catch (e) {}
  }
  function help(n, t) { try { HR.ui.help(n, t); } catch (e) {} return n; }
  function emit(e, p) { try { HR.bus.emit(e, p); } catch (x) {} }

  // ------------------------------------------------------------------ sparat
  var ST = HR.save.get('travel', null) || {};
  if (!ST.visits || typeof ST.visits !== 'object') ST.visits = {};
  ST.shipH = +ST.shipH || 0; ST.jumps = +ST.jumps || 0;
  var saveT = 0, dirty = false;
  function persist() { dirty = true; saveT = 0.4; }
  function flush() { if (!dirty) return; dirty = false; HR.save.set('travel', ST); }

  // ------------------------------------------------------------------ hjälpare
  var P = HR.player;
  var SKIP_VISIT = { ship: 1, hull: 1 };
  function disc() { return HR.state.discoveries || {}; }
  function dist(e) { return e && e.position ? e.position.distanceTo(P.position) : Infinity; }
  function fmtD(d) {
    if (!isFinite(d)) return '–';
    if (d < 10) return 'här';
    return U.fmtNum(Math.round(d), 0) + ' enh';
  }
  function fmtS(s) {
    if (!isFinite(s) || s < 0) return '–';
    if (s < 60) return 'ca ' + Math.max(1, Math.round(s)) + ' s';
    if (s < 3600) return 'ca ' + Math.round(s / 60) + ' min';
    return 'över en timme';
  }
  function apSpeed() { return Math.max(150, (P.cruise || 150) * (P.speedMul || 1) * (P.boostMul || 4) * 1.6); }
  function etaAuto(d) { return d / apSpeed() + 4; }
  function hoursFor(d) { return Math.max(1, Math.round(1 + d / 450)); }
  function fmtH(h) { return h === 1 ? '1 timme' : U.fmtNum(h, 0) + ' timmar'; }
  function siteOpen(s) { try { return !s.available || s.available() !== false; } catch (e) { return false; } }
  function sites() { try { return HR.sites && HR.sites.list ? HR.sites.list() : []; } catch (e) { return []; } }
  function siteGet(id) { try { return HR.sites && HR.sites.get ? HR.sites.get(id) : null; } catch (e) { return null; } }
  function sitesFor(entId) { var o = [], l = sites(); for (var i = 0; i < l.length; i++) if (l[i].body === entId) o.push(l[i]); return o; }
  function sunEnt() { return HR.world.get('star:sun'); }
  function isHome(e) {
    if (!e || !e.position) return false;
    var s = sunEnt(); return e.position.length() < 900 || (!!s && e.position.distanceTo(s.position) < 900);
  }
  function prefix(id) { var i = String(id).indexOf(':'); return i < 0 ? String(id) : String(id).slice(0, i); }
  var KIND_SV = { star: 'Stjärna', planet: 'Planet', deep: 'Djuprymdsobjekt', source: 'Radiokälla', echo: 'SETI-eko', bh: 'Svart hål', wh: 'Maskhål',
    civ: 'Civilisation', station: 'Station', hyper: 'Hyperrealm', line: 'Spektrallinje' };
  var KIND_COL = { star: '#ffe2a6', planet: '#7fd6ff', deep: '#b9b4ff', source: '#9fc4ff', echo: '#8f97a8', bh: '#ff6b5e', wh: '#8fe3a2', civ: '#c58bff', station: '#ffb347', hyper: '#c58bff' };
  function kindOf(e) { return prefix(e.id); }
  function kindSv(e) { var k = kindOf(e); if (k === 'planet' && e.type === 'probe') return 'Rymdsond'; return KIND_SV[k] || 'Objekt'; }
  function colOf(e) { return KIND_COL[kindOf(e)] || '#c9d2e3'; }
  function siteTag(s, e) {
    if (!s) return realTag(e);
    if (s.real === false || s.fiction) return ['fiction', 'fiktion'];
    if (s.wild && !/påhitt/i.test(s.hint || '')) return realTag(e);
    return ['fiction', 'fiktion'];
  }
  function realTag(x) {
    if (!x) return null;
    if (x.real === false || x.fiction) return ['fiction', 'fiktion'];
    if (x.real === 'theory') return ['theory', 'teori'];
    return ['real', 'verkligt'];
  }
  function eraOf(e) {
    if (!e) return { ok: false, text: 'Okänd position' };
    if (e.hyperOnly && !HR.state.hyperOn) return { ok: false, text: 'Syns bara i hyperrealm' };
    if (!e.existsLogT) return { ok: e.active !== false, text: e.active === false ? 'Syns inte nu' : 'Finns i alla tider' };
    if (e.active) return { ok: true, text: 'Finns i den här tiden' };
    var a = e.existsLogT;
    return { ok: false, text: 'Inte i den här tiden (finns ' + U.fmtTime(a[0]) + ' – ' + U.fmtTime(a[1]) + ')' };
  }
  function known(site, ent) {
    if (!site) return false;
    var D = disc();
    if (ent && D[ent.id]) return true;
    if (ST.visits[site.placeId]) return true;
    if (/^world:/.test(site.id) && siteOpen(site)) return true;     // öppnade bosättningar: koordinaterna följer med kontakten
    return isHome(ent);
  }
  function blocker() {
    var S = HR.state;
    if (!S.started) return 'Spelet har inte startat.';
    if (travel) return 'Vi är redan på väg.';
    try { if (HR.encounters && HR.encounters.active) return 'Inte mitt i ett möte. Avsluta mötet först.'; } catch (e) {}
    try { if (HR.combat && HR.combat.active) return 'Inte under strid. Ta oss ur striden först.'; } catch (e) {}
    try { if (HR.landing && HR.landing.busy) return 'Vänta tills landningen eller starten är klar.'; } catch (e) {}
    try { if (HR.wormhole && HR.wormhole.busy) return 'Inte inne i ett maskhål.'; } catch (e) {}
    try { if (HR.timeline && HR.timeline.isJumping && HR.timeline.isJumping()) return 'Inte mitt i en tidsresa.'; } catch (e) {}
    if (S.mode === 'flight' && S.control === false) return 'Skeppet lyder inte styrningen just nu.';
    return null;
  }
  function canTravel(siteOrId) {
    var s = typeof siteOrId === 'string' ? siteGet(siteOrId) : siteOrId;
    if (!s) return { ok: false, why: 'Okänd plats.' };
    var e = HR.world.get(s.body);
    if (!e) return { ok: false, why: 'Kroppen finns inte på kartan.' };
    var era = eraOf(e); if (!era.ok) return { ok: false, why: era.text + '.' };
    if (!siteOpen(s)) return { ok: false, why: s.hint ? 'Inte öppen ännu. ' + s.hint : 'Inte öppen för dig ännu.' };
    if (!known(s, e)) return { ok: false, why: 'Okänd för navigationen. Flyg dit en gång själv först.' };
    if (HR.places && !HR.places.get(s.placeId)) return { ok: false, why: 'Platsen går inte att besöka än.' };
    var L = HR.landing && HR.landing.current;
    if (L && L.siteId === s.id) return { ok: false, why: 'Vi står redan här.' };
    return { ok: true, why: '' };
  }

  // ------------------------------------------------------------------ uppdragsmål
  var missionCache = { t: -9, ent: null, site: null };
  function missionTarget() {
    var now = performance.now() / 1000;
    if (now - missionCache.t < 2) return missionCache;
    missionCache.t = now; missionCache.ent = null; missionCache.site = null;
    var txt = '';
    try { var f = HR.story && HR.story.focus && HR.story.focus(); if (f) txt = [f.title, f.hint, f.why].join(' ').toLowerCase(); } catch (e) {}
    if (!txt) return missionCache;
    var l = sites(), i;
    for (i = 0; i < l.length; i++) {
      var lab = String(l[i].label || '').toLowerCase();
      if (lab.length >= 5 && txt.indexOf(lab) >= 0 && !l[i].wild) { missionCache.site = l[i]; missionCache.ent = HR.world.get(l[i].body); return missionCache; }
    }
    var best = null, bl = 0, W = HR.world.list;
    for (i = 0; i < W.length; i++) {
      var e = W[i], n = e.name && String(e.name).toLowerCase();
      if (!n || n.length < 4 || e.marker === false) continue;
      if (txt.indexOf(n) >= 0 && n.length > bl) { bl = n.length; best = e; }
    }
    missionCache.ent = best;
    return missionCache;
  }

  // ------------------------------------------------------------------ resmål (målmarkör)
  var beacon = null;              // { ent, site }
  var pendingCourse = false;      // kurs satt till fots: autopiloten tar över när vi flyger igen
  function setBeacon(ent, site, quiet, label) {
    if (!ent) { clearBeacon(); return; }
    if (typeof site === 'string') site = siteGet(site);
    beacon = { ent: ent, site: site || null, label: label || null };
    ST.beacon = { ent: ent.id, site: site ? site.id : null }; persist();
    if (wp.label) wp.label.textContent = wpText();
    emit('travel:beacon', { entity: ent, site: site || null });
    if (!quiet) refreshOpen();
  }
  function wpText() {
    if (!beacon) return '';
    return (beacon.label ? beacon.label + ' · ' : '') + (beacon.site ? beacon.site.label + ' · ' : '') + (beacon.ent.name || beacon.ent.id);
  }
  function setTarget(entOrId, o) {      // resmål utan autopilot (t.ex. från jobs.js)
    o = o || {};
    var e = typeof entOrId === 'string' ? HR.world.get(entOrId) : entOrId;
    if (!e) { if (beacon && o.source && beacon.source === o.source) clearBeacon(); return false; }
    setBeacon(e, o.site || null, false, o.label || null); beacon.source = o.source || null;
    return true;
  }
  function clearBeacon() {
    if (!beacon) return;
    beacon = null; pendingCourse = false; ST.beacon = null; persist();
    emit('travel:beacon', { entity: null, site: null });
    refreshOpen();
  }
  function setCourse(entOrId, site) {
    var e = typeof entOrId === 'string' ? HR.world.get(entOrId) : entOrId;
    if (!e) { toast('Okänt mål.', 'warn'); return false; }
    if (e.active === false) { toast((e.name || 'Målet') + ' finns inte i den här tiden.', 'warn'); return false; }
    setBeacon(e, site || null);
    try { HR.select(e); } catch (x) {}
    var S = HR.state;
    if (S.mode === 'flight') {
      if (S.control === false) { toast('Kursen är satt. Autopiloten tar över när skeppet lyder igen.', 'ok'); pendingCourse = true; return true; }
      HR.flyTo(e);
      say('Kurs mot ' + (site ? site.label + ' på ' : '') + (e.name || 'målet') + '. Ungefär ' + fmtS(etaAuto(dist(e))).replace('ca ', '') + ' med autopilot.', { tone: 'ok', key: 'travel:course:' + e.id, cooldown: 30 });
    } else {
      pendingCourse = true;
      toast('Kursen är satt mot ' + (e.name || 'målet') + '. ' + (HR.landing && HR.landing.current ? 'Lyft, så tar autopiloten över.' : 'Sätt dig i pilotstolen, så tar autopiloten över.'), 'ok');
    }
    return true;
  }

  // ------------------------------------------------------------------ snabbresa
  var travel = null;   // { t, site, ent, land, payloadIn, own, moved, done }
  var _d = new V3(), _m = new THREE.Matrix4(), _up = new V3(0, 1, 0), _q = new THREE.Quaternion();
  var ackT = -1;
  function fastTravel(siteId, opts) {
    opts = opts || {};
    var s = typeof siteId === 'string' ? siteGet(siteId) : siteId;
    var c = canTravel(s); if (!c.ok) { toast(c.why, 'warn'); return false; }
    var b = blocker(); if (b) { toast(b, 'warn'); return false; }
    var e = HR.world.get(s.body);
    close();
    try {
      if (HR.state.mode === 'walk') {
        if (HR.landing && HR.landing.current && HR.landing.takeOff) HR.landing.takeOff({ instant: true });
        if (HR.state.mode === 'walk') HR.leavePlace();
      }
    } catch (err) { fail('leave', err); }
    if (HR.state.mode !== 'flight') { toast('Kunde inte lämna platsen.', 'warn'); return false; }
    var payload = { kind: 'warp', in: true, from: 'travel', target: e.id, site: s.id, duration: 0.85 };
    travel = { t: 0, site: s, ent: e, land: opts.land !== false, payloadIn: payload, own: false, decided: false, moved: false, done: false, landT: -1, startD: dist(e) };
    pendingCourse = false;
    setBeacon(e, s, true);
    HR.state.control = false;
    try { HR.flyTo(null); } catch (x) {}
    ackT = -1;
    emit('transition', payload);
    emit('travel:start', { site: s, entity: e });
    say('Hoppar mot ' + s.label + '. Det tar ' + fmtH(hoursFor(dist(e))) + ' skeppstid.', { tone: 'info', key: 'travel:jump', cooldown: 20 });
    return true;
  }
  function placeNear(e) {
    var R = e.radius || 10;
    _d.copy(P.position).sub(e.position);
    if (_d.lengthSq() < 1e-4) _d.set(0.4, 0.35, 0.85);
    _d.normalize();
    var off = R * 2.3 + 22;
    var s = travel && travel.site; if (s && s.range) off = Math.min(off, s.range * 0.6);
    HR.teleport(_d.multiplyScalar(off).add(e.position));
    _m.lookAt(P.position, e.position, _up); _q.setFromRotationMatrix(_m); P.quaternion.copy(_q).normalize();
    P.forward.set(0, 0, -1).applyQuaternion(P.quaternion);
  }
  function updateTravel(dt) {
    var T = travel; T.t += dt;
    var p = HR.post.params, A = 0.85, B = 1.75;
    if (!T.decided && T.t >= 0.1) { T.decided = true; T.own = !(T.payloadIn.handled || T.payloadIn.ack || ackT >= 0); }
    if (T.t < A) {
      p.shake = Math.max(p.shake, 0.2 + T.t / A * 0.9);
      _d.copy(P.forward).multiplyScalar(900 * T.t); P.accel.add(_d);
      if (T.own) warpFx(Math.pow(Math.max(0, (T.t - 0.1) / (A - 0.1)), 1.3), T.t);
    } else if (!T.moved) {
      T.moved = true;
      try { if (T.ent && T.ent.position) placeNear(T.ent); } catch (err) { fail('place', err); }
      var h = hoursFor(T.startD || 0);
      ST.shipH += h; ST.jumps++; persist();
      try { if (HR.clock && HR.clock.advance) HR.clock.advance(h * 3600); } catch (x) {}
      emit('travel:jump', { site: T.site, entity: T.ent, hours: h });
      if (T.own) warpFx(1, T.t);
      var pOut = { kind: 'warp', in: false, from: 'travel', target: T.ent && T.ent.id, site: T.site && T.site.id, duration: B - A };
      emit('transition', pOut);
      p.shake = Math.max(p.shake, 1.2);
    } else if (T.t < B) {
      if (T.own) warpFx(1 - (T.t - A) / (B - A), T.t);
    } else if (!T.done) {
      T.done = true; warpFx(0, 0);
      HR.state.control = true;
      try { HR.select(T.ent); } catch (x) {}
      emit('travel:arrive', { site: T.site, entity: T.ent });
      if (T.land) T.landT = T.t + 0.45;
      else { say('Framme vid ' + (T.ent && T.ent.name || T.site.label) + '.', { tone: 'ok' }); travel = null; }
    } else if (T.landT >= 0 && T.t >= T.landT) {
      travel = null;
      var ok = false;
      try { ok = HR.landing && HR.landing.land ? HR.landing.land(T.site.id) : false; } catch (err) { fail('land', err); }
      if (!ok) toast('Framme vid ' + (T.ent && T.ent.name || '') + '. Tryck på landningsknappen för att landa.', 'ok');
    }
  }

  // ------------------------------------------------------------------ egen tunneleffekt (reserv)
  var warpEl = null, warpO = -1;
  function warpFx(o, t) {
    if (!warpEl) {
      warpEl = el('div', { class: 'travel-warp' }, [el('i'), el('b', { text: 'SNABBRESA' })]);
      (HR.ui.fx || document.body).appendChild(warpEl);
    }
    o = Math.round(U.clamp(o, 0, 1) * 40) / 40;
    if (o !== warpO) { warpO = o; warpEl.style.opacity = String(o); warpEl.style.display = o > 0 ? 'block' : 'none'; }
    if (o > 0) warpEl.firstChild.style.transform = 'scale(' + (1 + (t || 0) * 1.6).toFixed(3) + ') rotate(' + ((t || 0) * 40).toFixed(1) + 'deg)';
  }

  // ------------------------------------------------------------------ besök och logbok
  function placeName(p) {
    if (!p) return '';
    var l = sites(); for (var i = 0; i < l.length; i++) if (l[i].placeId === p.id) { var e = HR.world.get(l[i].body); return l[i].label + (e && e.name && l[i].label.indexOf(e.name) < 0 ? ', ' + e.name : ''); }
    return p.name || p.id;
  }
  function onEnter(ev) {
    var p = ev && ev.place; if (!p || SKIP_VISIT[p.id]) return;
    var v = ST.visits[p.id], first = !v;
    if (!v) v = ST.visits[p.id] = { name: placeName(p), first: Date.now(), n: 0, logT: HR.state.logT, found: [] };
    v.last = Date.now(); v.n++; if (!v.name) v.name = placeName(p);
    persist();
    emit('travel:visit', { place: p.id, first: first });
    if (beacon && beacon.site && beacon.site.placeId === p.id) clearBeacon();
  }
  function onDiscover(ev) {
    var p = HR.walk && HR.walk.place; if (!p || SKIP_VISIT[p.id] || !ev || !ev.id) return;
    if (SPACE_PRE[prefix(ev.id)] && ev.id.indexOf(p.id) !== 0) return;      // radiokällor o.d. som råkar upptäckas medan vi står här
    var v = ST.visits[p.id]; if (!v) return;
    if (v.found.indexOf(ev.id) < 0) { v.found.push(ev.id); if (v.found.length > 60) v.found.shift(); persist(); }
  }
  var SPACE_PRE = { star: 1, planet: 1, source: 1, deep: 1, echo: 1, bh: 1, wh: 1, civ: 1, line: 1, epoch: 1, hyper: 1 };
  var PREFIXES = { 'port-asfalt': ['city:'], knutpunkten: ['station:knutpunkten', 'knut'] };
  function foundAt(pid) {
    var v = ST.visits[pid], D = disc(), out = [], seen = {}, k;
    function add(id) { if (seen[id] || !D[id] || (SPACE_PRE[prefix(id)] && id.indexOf(pid) !== 0)) return; seen[id] = 1; out.push(id); }
    if (v) v.found.forEach(add);
    var pre = [pid + ':'].concat(PREFIXES[pid] || []);
    for (k in D) {
      if (k === pid) { add(k); continue; }
      for (var i = 0; i < pre.length; i++) if (k.indexOf(pre[i]) === 0) { add(k); break; }
    }
    return out;
  }
  function fmtDate(ms) {
    try { return new Date(ms).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return ''; }
  }

  // ------------------------------------------------------------------ stil
  var CSS = [
    '.travel-sheet{position:fixed;inset:0;z-index:9;display:flex;flex-direction:column;background:rgba(3,5,11,.94);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);',
    ' padding:calc(8px + var(--sat)) calc(10px + var(--sar)) calc(8px + var(--sab)) calc(10px + var(--sal));color:var(--text);touch-action:pan-y}',
    '.travel-head{display:flex;align-items:center;gap:10px;flex:none;min-height:48px;flex-wrap:nowrap}',
    '.travel-head h2{margin:0;font:700 18px/1 var(--f-display);letter-spacing:.14em;text-transform:uppercase;color:var(--signal);flex:none}',
    '.travel-tabs{display:flex;gap:6px;flex:1 1 auto;min-width:0;justify-content:center}',
    '.travel-tab{font:600 13px/1 var(--f-display);letter-spacing:.06em;color:var(--dim);background:rgba(255,255,255,.04);border:1px solid var(--line);border-radius:10px;min-height:44px;padding:0 14px;cursor:pointer;flex:0 1 auto}',
    '.travel-tab.on{color:#1a1206;background:var(--signal);border-color:var(--signal)}',
    '.travel-head .xbtn{width:44px;height:44px;font-size:22px}',
    '.travel-body{flex:1 1 auto;min-height:0;display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:12px;margin-top:8px}',
    '.travel-mapcol{display:flex;flex-direction:column;gap:8px;min-height:0;overflow:auto}',
    '.travel-cwrap{position:relative;flex:1 1 auto;min-height:190px;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:#03050b}',
    '.travel-cwrap canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:grab}',
    '.travel-zoom{position:absolute;left:8px;top:8px;display:flex;gap:6px;flex-wrap:wrap;right:8px}',
    '.travel-zbtn,.travel-pm button{font:600 12px/1 var(--f-display);letter-spacing:.04em;color:var(--text);background:rgba(8,12,22,.82);border:1px solid var(--line);border-radius:9px;min-height:40px;padding:0 10px;cursor:pointer}',
    '.travel-zbtn.on{border-color:var(--signal);color:var(--signal)}',
    '.travel-pm{position:absolute;right:8px;bottom:8px;display:flex;gap:6px}',
    '.travel-pm button{width:44px;font-size:20px;padding:0}',
    '.travel-legend{position:absolute;left:10px;right:110px;bottom:10px;font:500 10.5px/1.3 var(--f-mono);color:var(--dim);pointer-events:none}',
    '.travel-detail{flex:none;border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:rgba(255,255,255,.03);min-height:60px}',
    '.travel-side{min-height:0;overflow:auto;-webkit-overflow-scrolling:touch;padding-right:2px}',
    '.travel-h{font:700 11px/1 var(--f-display);letter-spacing:.16em;text-transform:uppercase;color:var(--dim);margin:14px 2px 8px}',
    '.travel-h:first-child{margin-top:2px}',
    '.travel-item{border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-bottom:8px;background:rgba(255,255,255,.03)}',
    '.travel-item.sel{border-color:var(--signal);background:rgba(255,179,71,.07)}',
    '.travel-item.mis{box-shadow:inset 3px 0 0 var(--ok)}',
    '.travel-it{display:flex;align-items:center;gap:8px;cursor:pointer;min-height:28px}',
    '.travel-it i{width:10px;height:10px;border-radius:50%;flex:none;box-shadow:0 0 8px currentColor}',
    '.travel-it b{font:600 15px/1.25 var(--f-body);min-width:0;overflow-wrap:anywhere}',
    '.travel-it .tag{margin-left:auto;flex:none}',
    '.travel-sub{font-size:12.5px;line-height:1.4;color:var(--dim);margin:4px 0 0 18px}',
    '.travel-sub .warn{color:var(--warn)}.travel-sub .ok{color:var(--ok)}',
    '.travel-btns{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0 0 18px}',
    '.travel-btns .btn{min-height:44px;padding:0 14px;flex:1 1 130px}',
    '.travel-why{font-size:12px;color:var(--dim);margin:6px 0 0 18px}',
    '.travel-empty{color:var(--dim);font-size:13.5px;padding:8px 2px}',
    '.travel-found{margin:6px 0 0 18px;padding:0;list-style:none;font-size:12.5px;color:var(--text)}',
    '.travel-found li{padding:2px 0}.travel-found li::before{content:"◆ ";color:var(--cold)}',
    '.travel-stat{font:500 12px/1.4 var(--f-mono);color:var(--dim);margin:2px 2px 10px}',
    '.travel-detail h3{margin:0 0 4px;font:600 16px/1.25 var(--f-body)}',
    '.travel-detail .travel-sub,.travel-detail .travel-btns,.travel-detail .travel-why{margin-left:0}',
    '@media (min-width:720px){.travel-tab[data-t=map]{display:none}}',
    '@media (max-width:719px){.travel-body{grid-template-columns:minmax(0,1fr)}',
    ' .travel-sheet[data-tab=map] .travel-side{display:none}.travel-sheet:not([data-tab=map]) .travel-mapcol{display:none}',
    ' .travel-head h2{font-size:15px;letter-spacing:.08em}.travel-tab{padding:0 10px}}',
    '@media (max-width:370px){.travel-head h2{display:none}}',
    '@media (max-height:500px){.travel-head{min-height:44px}.travel-cwrap{min-height:150px}.travel-body{margin-top:4px}}',
    '.travel-msg{position:absolute;z-index:3;left:50%;transform:translateX(-50%);top:calc(64px + var(--sat));width:min(440px,calc(100% - 24px));background:var(--glass-solid);border:1px solid var(--line);border-left:3px solid var(--signal);border-radius:8px;padding:10px 14px;font-size:14px;box-shadow:0 8px 24px rgba(0,0,0,.6);pointer-events:none}',
    '.travel-msg.warn{border-left-color:var(--warn)}.travel-msg.ok{border-left-color:var(--ok)}',
    // flyg: målmarkör
    '.travel-wp{position:absolute;left:0;top:0;pointer-events:none;display:none;will-change:transform}',
    '.travel-wp .travel-dia{position:absolute;left:-13px;top:-13px;width:26px;height:26px;border:2px solid var(--signal);transform:rotate(45deg);box-shadow:0 0 14px rgba(255,179,71,.65);border-radius:3px}',
    '.travel-wp .travel-dia::after{content:"";position:absolute;inset:7px;background:var(--signal);border-radius:1px}',
    '.travel-wp .travel-arrow{position:absolute;left:-12px;top:-12px;width:24px;height:24px;display:none}',
    '.travel-wp.edge .travel-dia{display:none}.travel-wp.edge .travel-arrow{display:block}',
    '.travel-wp .travel-arrow::before{content:"";position:absolute;left:4px;top:2px;border-left:10px solid transparent;border-right:10px solid transparent;border-bottom:20px solid var(--signal);filter:drop-shadow(0 0 6px rgba(255,179,71,.8))}',
    '.travel-wp .travel-wpl{position:absolute;left:20px;top:-18px;white-space:nowrap;font:600 11px/1.25 var(--f-display);letter-spacing:.06em;color:var(--signal);text-shadow:0 1px 4px #000,0 0 2px #000;background:rgba(4,6,12,.55);padding:3px 7px;border-radius:6px;border-left:2px solid var(--signal)}',
    '.travel-wp .travel-wpl span{display:block;font:500 11px/1.25 var(--f-mono);color:var(--text);letter-spacing:0}',
    '.travel-wp.edge.flip .travel-wpl{left:auto;right:20px;border-left:0;border-right:2px solid var(--signal);text-align:right}',
    '.travel-wp:not(.edge) .travel-wpl{left:0;top:auto;bottom:22px;transform:translateX(-50%);text-align:center;border-left:0;border-bottom:2px solid var(--signal)}',
    // gång: kompass
    '.travel-cmp{position:fixed;z-index:3;left:50%;top:calc(62px + var(--sat));transform:translateX(-50%);width:min(460px,calc(100% - 24px));height:50px;pointer-events:none;display:none}',
    '.travel-cmp canvas{width:100%;height:100%;display:block}',
    // reservtunnel
    '.travel-warp{position:absolute;inset:0;display:none;opacity:0;overflow:hidden;background:radial-gradient(circle at 50% 50%,rgba(235,245,255,.95) 0,rgba(120,170,255,.6) 14%,rgba(18,28,70,.9) 48%,#02040a 100%)}',
    '.travel-warp i{position:absolute;left:-50%;top:-50%;width:200%;height:200%;background:repeating-conic-gradient(from 0deg,rgba(190,220,255,.0) 0deg,rgba(190,220,255,.0) 5deg,rgba(200,230,255,.55) 5.6deg,rgba(190,220,255,.0) 6.4deg);',
    ' -webkit-mask:radial-gradient(circle,transparent 0,transparent 8%,#000 40%);mask:radial-gradient(circle,transparent 0,transparent 8%,#000 40%)}',
    '.travel-warp b{position:absolute;left:0;right:0;bottom:22%;text-align:center;font:700 clamp(18px,5vw,30px)/1 var(--f-display);letter-spacing:.3em;color:#fff;text-shadow:0 0 18px rgba(120,170,255,.9)}'
  ].join('\n');

  // ------------------------------------------------------------------ researket
  var sheet = null, ui = {}, isOpen = false, tab = 'map', sel = null, refreshT = 0, drawT = 0, liveSpans = [];
  var view = { zoom: 'sol', mul: 1, px: 0, pz: 0 }, hits = [];
  function narrow() { return (window.innerWidth || 800) < 720; }
  function buildSheet() {
    if (sheet) return;
    sheet = el('div', { class: 'travel-sheet hide', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Resor' });
    var x = el('button', { class: 'xbtn', type: 'button', 'aria-label': 'Stäng', text: '×' });
    help(x, 'Stänger reseskärmen.');
    x.addEventListener('click', close);
    var tabs = el('div', { class: 'travel-tabs' });
    ui.tabs = {};
    [['map', 'Karta', 'Visar kartan över rymden med dina mål.'], ['list', 'Platser', 'Listar landningsplatser, kontakter och upptäckter med avstånd.'], ['log', 'Logbok', 'Platser du har besökt och vad du hittade där.']].forEach(function (t) {
      var b = el('button', { class: 'travel-tab', type: 'button', 'data-t': t[0], text: t[1] });
      help(b, t[2]); b.addEventListener('click', function () { setTab(t[0]); });
      tabs.appendChild(b); ui.tabs[t[0]] = b;
    });
    var head = el('div', { class: 'travel-head' }, [el('h2', { text: 'Resor' }), tabs, x]);
    // karta
    var cv = ui.cv = el('canvas', { 'aria-label': 'Karta' });
    help(cv, 'Kartan sedd uppifrån. Dra för att flytta, zooma med knapparna och tryck på en prick för att välja den.');
    var zoom = el('div', { class: 'travel-zoom' }); ui.zb = {};
    [['sol', 'Solsystem', 'Visar solsystemet med planeternas banor.'], ['near', 'Närområde', 'Visar stjärnorna närmast skeppet.'], ['gal', 'Galax', 'Visar hela den kända rymden.']].forEach(function (z) {
      var b = el('button', { class: 'travel-zbtn', type: 'button', text: z[1] }); help(b, z[2]);
      b.addEventListener('click', function () { view.zoom = z[0]; view.mul = 1; view.px = view.pz = 0; markZoom(); drawMap(); });
      zoom.appendChild(b); ui.zb[z[0]] = b;
    });
    var plus = el('button', { type: 'button', 'aria-label': 'Zooma in', text: '+' }), minus = el('button', { type: 'button', 'aria-label': 'Zooma ut', text: '−' });
    help(plus, 'Zoomar in på kartan.'); help(minus, 'Zoomar ut på kartan.');
    plus.addEventListener('click', function () { view.mul = U.clamp(view.mul * 1.5, 0.25, 30); drawMap(); });
    minus.addEventListener('click', function () { view.mul = U.clamp(view.mul / 1.5, 0.25, 30); drawMap(); });
    ui.legend = el('div', { class: 'travel-legend', text: '' });
    var cwrap = ui.cwrap = el('div', { class: 'travel-cwrap' }, [cv, zoom, el('div', { class: 'travel-pm' }, [minus, plus]), ui.legend]);
    ui.detail = el('div', { class: 'travel-detail' });
    var mapcol = el('div', { class: 'travel-mapcol' }, [cwrap, ui.detail]);
    ui.side = el('div', { class: 'travel-side' });
    var body = el('div', { class: 'travel-body' }, [mapcol, ui.side]);
    ui.msg = el('div', { class: 'travel-msg hide', role: 'status' });
    sheet.appendChild(head); sheet.appendChild(body); sheet.appendChild(ui.msg);
    document.body.appendChild(sheet);
    mapInput(cv);
  }
  function markZoom() { for (var k in ui.zb) ui.zb[k].classList.toggle('on', k === view.zoom); }
  function setTab(t) {
    tab = t;
    if (!narrow() && t === 'map') tab = 'list';
    sheet.setAttribute('data-tab', tab);
    for (var k in ui.tabs) ui.tabs[k].classList.toggle('on', k === tab || (k === 'list' && tab === 'map' && !narrow()));
    renderSide();
    if (tab === 'map' || !narrow()) { sizeCanvas(); drawMap(); }
  }
  function open(t) {
    if (!HR.state.started) return;
    buildSheet();
    if (isOpen) { if (t) setTab(t); return; }
    isOpen = true; sheet.classList.remove('hide'); HR.state.modal = true;
    if (!sel) { sel = beacon ? beacon.ent : (HR.state.target || null); }
    if (HR.state.mode === 'walk' || view.zoom === 'sol') {
      var se = sunEnt(); view.zoom = se && P.position.distanceTo(se.position) < 1200 ? 'sol' : 'near';
    }
    markZoom();
    setTab(t || (narrow() ? 'map' : 'list'));
    renderDetail();
    emit('travel:open', {});
    say('Här ser du var allt finns. "Sätt kurs" låter autopiloten flyga, "Res dit" hoppar direkt till en plats du redan känner till och landar.', { key: 'travel:intro' });
  }
  function close() {
    if (!isOpen) return;
    isOpen = false; sheet.classList.add('hide');
    var m = document.getElementById('modal');
    if (!m || m.classList.contains('hide')) HR.state.modal = false;
    emit('travel:close', {});
  }
  function refreshOpen() { if (isOpen) { renderSide(); renderDetail(); drawMap(); } }

  // ---------- poster ----------
  function goBtn(ent, site) {
    var b = el('button', { class: 'btn', type: 'button', text: 'Sätt kurs' });
    help(b, 'Låter autopiloten flyga dit. Målet får en markör med avstånd och ankomsttid.');
    if (!ent || ent.active === false) b.disabled = true;
    b.addEventListener('click', function () { close(); setCourse(ent, site); });
    return b;
  }
  function jumpBtn(site, label) {
    var c = canTravel(site);
    var b = el('button', { class: 'btn pri', type: 'button', text: label || 'Res dit' });
    help(b, 'Snabbresa: skeppet hoppar till ' + site.label + ' och landar. Kostar lite skeppstid.');
    if (!c.ok) b.disabled = true;
    b.addEventListener('click', function () { fastTravel(site.id, { land: true }); });
    return { btn: b, why: c.ok ? '' : c.why };
  }
  function liveDist(ent, extra) {
    var s = el('span', { class: 'mono', text: fmtD(dist(ent)) });
    liveSpans.push({ el: s, ent: ent, extra: extra || '' });
    return s;
  }
  function itemCard(o) {
    // o: { ent, site, title, color, tag, sub:[nodes], btns:[nodes], why, mission, selKey }
    var c = el('div', { class: 'travel-item' + (o.selected ? ' sel' : '') + (o.mission ? ' mis' : '') });
    var tg = o.tag ? el('span', { class: 'tag ' + o.tag[0], text: o.tag[1] }) : null;
    var it = el('div', { class: 'travel-it' }, [el('i', { style: { background: o.color || '#ccc', color: o.color || '#ccc' } }), el('b', { text: o.title }), tg]);
    help(it, 'Väljer ' + o.title + ' och visar det på kartan.');
    it.addEventListener('click', function () { sel = o.ent || null; if (narrow()) setTab('map'); else { renderSide(); drawMap(); } renderDetail(); });
    c.appendChild(it);
    if (o.sub && o.sub.length) c.appendChild(el('div', { class: 'travel-sub' }, o.sub));
    if (o.btns && o.btns.length) c.appendChild(el('div', { class: 'travel-btns' }, o.btns));
    if (o.why) c.appendChild(el('div', { class: 'travel-why', text: o.why }));
    return c;
  }
  function eraSpan(e) { var r = eraOf(e); return el('span', { class: r.ok ? '' : 'warn', text: r.text }); }
  function siteCard(s, mis) {
    var e = HR.world.get(s.body), j = jumpBtn(s);
    var sub = [document.createTextNode((e ? e.name : s.body) + ' · '), e ? liveDist(e) : el('span', { text: '–' }), document.createTextNode(' · '), e ? eraSpan(e) : el('span', { class: 'warn', text: 'okänd' })];
    if (s.hint) sub.push(el('br')), sub.push(document.createTextNode(s.hint));
    return itemCard({ ent: e, site: s, title: s.label, color: e ? colOf(e) : '#ffb347', tag: siteTag(s, e),
      sub: sub, btns: [goBtn(e, s), j.btn], why: j.why, selected: !!(sel && e && sel === e), mission: mis });
  }
  function entCard(e, mis, extra) {
    var sub = [document.createTextNode(kindSv(e) + ' · '), liveDist(e), document.createTextNode(' · '), eraSpan(e)];
    if (extra) sub.push(el('br')), sub.push(document.createTextNode(extra));
    var btns = [goBtn(e, null)];
    var ss = sitesFor(e.id);
    ss.forEach(function (s) { var j = jumpBtn(s, 'Res dit: ' + s.label); btns.push(j.btn); });
    return itemCard({ ent: e, title: e.name || e.id, color: colOf(e), tag: realTag(e), sub: sub, btns: btns, selected: sel === e, mission: mis });
  }
  function renderSide() {
    if (!sheet) return;
    liveSpans.length = 0;
    var S = ui.side; S.innerHTML = '';
    var top = S.scrollTop;
    if (tab === 'log') { renderLog(S); return; }
    if (tab === 'map' && narrow()) return;
    var mt = missionTarget(), used = {};
    // aktuellt mål
    S.appendChild(el('div', { class: 'travel-h', text: 'Aktuellt mål' }));
    var any = false;
    if (beacon) { any = true; S.appendChild(beacon.site ? siteCard(beacon.site, false) : entCard(beacon.ent, false, 'Ditt resmål.')); used[beacon.site ? 's:' + beacon.site.id : 'e:' + beacon.ent.id] = 1; }
    if (mt.site && !used['s:' + mt.site.id]) { any = true; S.appendChild(siteCard(mt.site, true)); used['s:' + mt.site.id] = 1; }
    else if (mt.ent && !mt.site && !used['e:' + mt.ent.id]) { any = true; S.appendChild(entCard(mt.ent, true, 'Nämns i ditt nuvarande uppdrag.')); used['e:' + mt.ent.id] = 1; }
    var tgt = HR.state.target;
    if (tgt && !used['e:' + tgt.id] && !(beacon && beacon.ent === tgt) && !(mt.ent === tgt)) { any = true; S.appendChild(entCard(tgt, false, 'Markerat mål.')); used['e:' + tgt.id] = 1; }
    if (!any) S.appendChild(el('div', { class: 'travel-empty', text: 'Inget mål valt. Välj något på kartan eller nedan.' }));
    // landningsplatser
    var L = sites().slice();
    L.sort(function (a, b) {
      var ca = canTravel(a).ok ? 0 : 1, cb = canTravel(b).ok ? 0 : 1; if (ca !== cb) return ca - cb;
      return dist(HR.world.get(a.body)) - dist(HR.world.get(b.body));
    });
    S.appendChild(el('div', { class: 'travel-h', text: 'Landningsplatser (' + L.filter(function (s) { return canTravel(s).ok; }).length + ' av ' + L.length + ' går att resa till)' }));
    if (!L.length) S.appendChild(el('div', { class: 'travel-empty', text: 'Inga landningsplatser är kända än.' }));
    L.forEach(function (s) { if (used['s:' + s.id]) return; S.appendChild(siteCard(s, mt.site === s)); });
    // kontakter
    var contacts = [];
    try {
      var sp = (HR.data.civs && HR.data.civs.species) || [];
      sp.forEach(function (x) { if (HR.aliens && HR.aliens.status && HR.aliens.status(x.id) === 'contacted') { var e = HR.world.get('civ:' + x.id); if (e) contacts.push(e); } });
    } catch (err) {}
    S.appendChild(el('div', { class: 'travel-h', text: 'Kontakter' }));
    if (!contacts.length) S.appendChild(el('div', { class: 'travel-empty', text: 'Ingen kontakt än. Lås en signal med mottagaren och avkoda den.' }));
    contacts.forEach(function (e) { S.appendChild(entCard(e, mt.ent === e, 'Kontakt etablerad (påhittad civilisation).')); used['e:' + e.id] = 1; });
    // upptäckter
    var D = disc(), W = HR.world.list, found = [];
    for (var i = 0; i < W.length; i++) { var e = W[i]; if (D[e.id] && e.name && !used['e:' + e.id] && !(e.hyperOnly && !HR.state.hyperOn)) found.push(e); }
    found.sort(function (a, b) { return (b.active ? 1 : 0) - (a.active ? 1 : 0) || dist(a) - dist(b); });
    S.appendChild(el('div', { class: 'travel-h', text: 'Upptäckt i rymden (' + found.length + ')' }));
    if (!found.length) S.appendChild(el('div', { class: 'travel-empty', text: 'Inget upptäckt än. Flyg nära saker eller lås deras signaler.' }));
    var lim = Math.min(found.length, ui.more ? 200 : 25);
    for (i = 0; i < lim; i++) S.appendChild(entCard(found[i], mt.ent === found[i]));
    if (found.length > lim) {
      var mb = el('button', { class: 'btn', type: 'button', text: 'Visa alla ' + found.length });
      help(mb, 'Visar resten av upptäckterna.'); mb.addEventListener('click', function () { ui.more = true; renderSide(); });
      S.appendChild(mb);
    }
    S.scrollTop = top;
  }
  function renderLog(S) {
    var ids = Object.keys(ST.visits);
    ids.sort(function (a, b) { return ST.visits[b].first - ST.visits[a].first; });
    var total = sites().length;
    S.appendChild(el('div', { class: 'travel-h', text: 'Logbok över platser' }));
    S.appendChild(el('div', { class: 'travel-stat', text: ids.length + ' platser besökta' + (total ? ' · ' + total + ' kända landningsplatser' : '') + ' · ' + ST.jumps + ' snabbresor · ' + fmtH(ST.shipH) + ' skeppstid' }));
    if (!ids.length) { S.appendChild(el('div', { class: 'travel-empty', text: 'Du har inte besökt någon plats än. Landa någonstans, så skrivs den in här.' })); return; }
    ids.forEach(function (pid) {
      var v = ST.visits[pid], site = null, l = sites();
      for (var i = 0; i < l.length; i++) if (l[i].placeId === pid) { site = l[i]; break; }
      var ent = site ? HR.world.get(site.body) : null;
      var ep = HR.epochAt ? HR.epochAt(v.logT != null ? v.logT : HR.state.logT) : null;
      var sub = [document.createTextNode('Första besök ' + fmtDate(v.first) + (ep ? ' · ' + String(ep.name).split(' – ')[0] : '') + ' · ' + v.n + (v.n === 1 ? ' besök' : ' besök'))];
      var f = foundAt(pid), D = disc();
      var jb = site ? jumpBtn(site) : null;
      var c = itemCard({ ent: ent, title: v.name || pid, color: ent ? colOf(ent) : '#ffb347', tag: site ? siteTag(site, ent) : realTag(ent), sub: sub,
        btns: jb ? [jb.btn] : [], why: jb ? jb.why : '', selected: false });
      if (f.length) {
        var ul = el('ul', { class: 'travel-found' });
        f.slice(0, 12).forEach(function (id) { ul.appendChild(el('li', { text: (D[id] && D[id].title) || id })); });
        if (f.length > 12) ul.appendChild(el('li', { text: '… och ' + (f.length - 12) + ' till' }));
        c.appendChild(ul);
      } else c.appendChild(el('div', { class: 'travel-why', text: 'Inget hittat här än.' }));
      S.appendChild(c);
    });
  }
  function renderDetail() {
    if (!sheet) return;
    var D = ui.detail; D.innerHTML = '';
    var e = sel;
    if (!e) { D.appendChild(el('div', { class: 'travel-empty', text: 'Tryck på en prick på kartan för att se den här. Ringar = landningsplatser, romb = ditt resmål.' })); return; }
    var head = el('h3', { text: e.name || e.id });
    var rt = realTag(e); if (rt) { head.appendChild(document.createTextNode(' ')); head.appendChild(el('span', { class: 'tag ' + rt[0], text: rt[1] })); }
    D.appendChild(head);
    var d = dist(e);
    D.appendChild(el('div', { class: 'travel-sub' }, [document.createTextNode(kindSv(e) + ' · ' + fmtD(d) + ' · ' + fmtS(etaAuto(d)) + ' med autopilot · '), eraSpan(e)]));
    var btns = [goBtn(e, null)], why = '';
    sitesFor(e.id).forEach(function (s) { var j = jumpBtn(s, 'Res dit: ' + s.label); btns.push(j.btn); if (j.why && !why) why = s.label + ': ' + j.why; });
    D.appendChild(el('div', { class: 'travel-btns' }, btns));
    if (why) D.appendChild(el('div', { class: 'travel-why', text: why }));
  }

  // ---------- karta ----------
  var cw = 1, ch = 1, dpr = 1;
  function sizeCanvas() {
    if (!ui.cv) return;
    var r = ui.cwrap.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cw = Math.max(50, r.width); ch = Math.max(50, r.height);
    var W = Math.round(cw * dpr), H = Math.round(ch * dpr);
    if (ui.cv.width !== W || ui.cv.height !== H) { ui.cv.width = W; ui.cv.height = H; }
  }
  var ZR = { sol: 820, near: 2600, gal: 9800 };
  function viewCenter(out) {
    if (view.zoom === 'sol') { var s = sunEnt(); if (s) out.set(s.position.x, 0, s.position.z); else out.set(0, 0, 0); }
    else if (view.zoom === 'near') out.set(P.position.x, 0, P.position.z);
    else out.set(0, 0, 0);
    out.x += view.px; out.z += view.pz; return out;
  }
  var _c = new V3();
  function scaleK() { return Math.min(cw, ch) / 2 / (ZR[view.zoom] / view.mul); }
  function sx(x) { return cw / 2 + (x - _c.x) * scaleK(); }
  function sy(z) { return ch / 2 + (z - _c.z) * scaleK(); }
  function mapInput(cv) {
    var drag = null;
    cv.addEventListener('pointerdown', function (ev) { drag = { x: ev.clientX, y: ev.clientY, moved: false, id: ev.pointerId }; try { cv.setPointerCapture(ev.pointerId); } catch (x) {} });
    cv.addEventListener('pointermove', function (ev) {
      if (!drag || drag.id !== ev.pointerId) return;
      var dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 8) return;
      drag.moved = true; drag.x = ev.clientX; drag.y = ev.clientY;
      var k = scaleK(); view.px -= dx / k; view.pz -= dy / k; drawMap();
    });
    function up(ev) {
      if (!drag || drag.id !== ev.pointerId) return;
      var was = drag; drag = null;
      if (was.moved || ev.type !== 'pointerup') return;
      var r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top, best = null, bd = 26 * 26;
      for (var i = 0; i < hits.length; i++) { var h = hits[i], ddx = h.x - x, ddy = h.y - y, d2 = ddx * ddx + ddy * ddy - (h.pri || 0); if (d2 < bd) { bd = d2; best = h.e; } }
      sel = best; renderDetail(); drawMap(); if (!narrow()) renderSide();
    }
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', function (ev) { ev.preventDefault(); view.mul = U.clamp(view.mul * (ev.deltaY < 0 ? 1.2 : 1 / 1.2), 0.25, 30); drawMap(); }, { passive: false });
  }
  function visibleOnMap(e) {
    if (!e.name || !e.position) return false;
    if (e.hyperOnly && !HR.state.hyperOn) return false;
    if (e.marker === false && !disc()[e.id]) return false;
    return true;
  }
  var labelGrid = {};
  function freeLabel(x, y, w) {
    var gx0 = Math.floor(x / 40), gx1 = Math.floor((x + w) / 40), gy = Math.floor(y / 16);
    for (var gx = gx0; gx <= gx1; gx++) if (labelGrid[gx + ',' + gy]) return false;
    for (gx = gx0; gx <= gx1; gx++) labelGrid[gx + ',' + gy] = 1;
    return true;
  }
  function drawMap() {
    if (!isOpen || !ui.cv || (narrow() && tab !== 'map')) return;
    try { drawMapInner(); } catch (err) { fail('map', err); }
  }
  function drawMapInner() {
    sizeCanvas();
    var ctx = ui.cv.getContext('2d'); if (!ctx) return;
    var t = performance.now() / 1000, i, e, x, y;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    viewCenter(_c);
    var k = scaleK();
    // bakgrund
    var g = ctx.createRadialGradient(cw / 2, ch / 2, 0, cw / 2, ch / 2, Math.max(cw, ch) * 0.7);
    g.addColorStop(0, '#0b1222'); g.addColorStop(1, '#020309');
    ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch);
    if (view.zoom === 'gal') {         // stiliserad skiva: mjuka spiralarmar runt mitten
      ctx.save(); ctx.translate(sx(0), sy(0));
      for (var arm = 0; arm < 2; arm++) {
        ctx.beginPath();
        for (var a = 0; a < 7; a += 0.08) { var rr = 400 * Math.exp(a * 0.42) * k; var ang = a + arm * Math.PI; var px = Math.cos(ang) * rr, py = Math.sin(ang) * rr * 0.9; if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); }
        ctx.strokeStyle = 'rgba(150,140,220,0.10)'; ctx.lineWidth = Math.max(10, 900 * k); ctx.stroke();
      }
      ctx.restore();
    }
    // avståndsringar runt skeppet
    var step = view.zoom === 'sol' ? 200 : view.zoom === 'near' ? 1000 : 2500; step /= Math.max(1, Math.round(view.mul));
    ctx.strokeStyle = 'rgba(160,190,230,0.10)'; ctx.lineWidth = 1; ctx.fillStyle = 'rgba(160,190,230,0.38)'; ctx.font = '10px ' + 'ui-monospace, monospace';
    var pxs = sx(P.position.x), pys = sy(P.position.z);
    for (i = 1; i <= 4; i++) { var R = step * i * k; ctx.beginPath(); ctx.arc(pxs, pys, R, 0, Math.PI * 2); ctx.stroke(); if (R > 30) ctx.fillText(U.fmtNum(step * i, 0), pxs + R * 0.707 + 3, pys - R * 0.707 - 3); }
    // banor i solsystemet
    var sun = sunEnt(), W = HR.world.list;
    if (sun && view.zoom !== 'gal') {
      ctx.strokeStyle = 'rgba(127,214,255,0.22)'; ctx.setLineDash([3, 5]);
      for (i = 0; i < W.length; i++) {
        e = W[i]; if (kindOf(e) !== 'planet' || !e.active) continue;
        var dsun = Math.hypot(e.position.x - sun.position.x, e.position.z - sun.position.z);
        if (dsun > 900) continue;
        var parent = null;
        for (var j = 0; j < W.length; j++) { var o = W[j]; if (o !== e && kindOf(o) === 'planet' && o.radius > e.radius * 2 && o.position.distanceTo(e.position) < 130) { parent = o; break; } }
        ctx.beginPath();
        if (parent) ctx.arc(sx(parent.position.x), sy(parent.position.z), Math.hypot(e.position.x - parent.position.x, e.position.z - parent.position.z) * k, 0, Math.PI * 2);
        else ctx.arc(sx(sun.position.x), sy(sun.position.z), dsun * k, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    // föremål
    hits.length = 0; labelGrid = {};
    var D = disc(), mt = missionTarget(), bE = beacon && beacon.ent;
    var siteBodies = {}, L = sites();
    for (i = 0; i < L.length; i++) { if (canTravel(L[i]).ok) siteBodies[L[i].body] = 2; else if (!siteBodies[L[i].body]) siteBodies[L[i].body] = 1; }
    var labels = [];
    for (i = 0; i < W.length; i++) {
      e = W[i]; if (!visibleOnMap(e)) continue;
      x = sx(e.position.x); y = sy(e.position.z);
      if (x < -20 || y < -20 || x > cw + 20 || y > ch + 20) continue;
      var known = !!D[e.id], act = e.active !== false, sb = siteBodies[e.id];
      var r = U.clamp((e.radius || 5) * k, 1.6, 9); if (kindOf(e) === 'star') r = Math.max(r, 2.4);
      ctx.globalAlpha = act ? (known || sb ? 1 : 0.42) : 0.22;
      ctx.fillStyle = colOf(e); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      if (sb) { ctx.strokeStyle = sb === 2 ? 'rgba(255,179,71,0.95)' : 'rgba(143,151,168,0.7)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r + 4, 0, Math.PI * 2); ctx.stroke(); }
      ctx.globalAlpha = 1;
      hits.push({ e: e, x: x, y: y, pri: sb ? 120 : known ? 60 : 0 });
      if (e.id === 'star:sun') { ctx.fillStyle = 'rgba(255,220,150,0.25)'; ctx.beginPath(); ctx.arc(x, y, r + 6, 0, Math.PI * 2); ctx.fill(); }
      var showL = e.id === 'star:sun' || e === sel || e === bE || e === mt.ent || sb || (known && (view.zoom !== 'gal' || kindOf(e) !== 'star')) || (view.zoom === 'sol' && kindOf(e) === 'planet');
      if (showL) labels.push({ e: e, x: x, y: y, r: r, pri: e === sel ? 4 : e === bE ? 3 : e === mt.ent ? 2.5 : sb ? 2 : e.id === 'star:sun' ? 1.5 : 1 });
    }
    // resmål: linje och puls
    if (bE) {
      x = sx(bE.position.x); y = sy(bE.position.z);
      ctx.strokeStyle = 'rgba(255,179,71,0.7)'; ctx.setLineDash([6, 6]); ctx.lineDashOffset = -t * 20; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(pxs, pys); ctx.lineTo(x, y); ctx.stroke(); ctx.setLineDash([]);
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4); ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2; ctx.strokeRect(-8, -8, 16, 16); ctx.restore();
      var pr = 10 + ((t * 0.8) % 1) * 18; ctx.globalAlpha = 1 - ((t * 0.8) % 1); ctx.beginPath(); ctx.arc(x, y, pr, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (mt.ent && mt.ent !== bE) {
      x = sx(mt.ent.position.x); y = sy(mt.ent.position.z);
      ctx.strokeStyle = 'rgba(143,227,162,0.9)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 12 + Math.sin(t * 3) * 2, 0, Math.PI * 2); ctx.stroke();
    }
    if (sel) { x = sx(sel.position.x); y = sy(sel.position.z); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 15, 0, Math.PI * 2); ctx.stroke(); }
    // skeppet
    ctx.save(); ctx.translate(pxs, pys); ctx.rotate(Math.atan2(P.forward.x, -P.forward.z));
    ctx.fillStyle = '#ffffff'; ctx.shadowColor = '#7fd6ff'; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 4); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill(); ctx.restore();
    // etiketter, viktigast först
    labels.sort(function (a, b) { return b.pri - a.pri; });
    ctx.font = '600 11.5px ' + 'system-ui, sans-serif'; ctx.textBaseline = 'middle';
    for (i = 0; i < labels.length; i++) {
      var lb = labels[i], txt = lb.e.name, w = ctx.measureText(txt).width;
      var lx = lb.x + lb.r + 7, ly = lb.y; if (lx + w > cw - 4) lx = lb.x - lb.r - 7 - w;
      if (!freeLabel(lx, ly - 7, w) && lb.pri < 3) continue;
      ctx.fillStyle = 'rgba(2,4,9,0.7)'; ctx.fillRect(lx - 3, ly - 8, w + 6, 16);
      ctx.fillStyle = lb.pri >= 3 ? '#ffb347' : lb.pri >= 2 ? '#ffe2b8' : '#d9dde6'; ctx.fillText(txt, lx, ly);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.font = '600 10px system-ui, sans-serif'; ctx.fillText('DU', pxs + 10, pys + 10);
    var zl = view.zoom === 'sol' ? 'Solsystemet' : view.zoom === 'near' ? 'Närområdet' : 'Galaxen';
    ui.legend.textContent = zl + ' · ringar var ' + U.fmtNum(step, 0) + ' enh · ○ landningsplats  ◇ resmål';
    var lg = cw >= 520 && ch >= 300 ? '' : 'none'; if (ui.legend.style.display !== lg) ui.legend.style.display = lg;
  }

  // ------------------------------------------------------------------ målmarkör i flygläge
  var wp = { el: null, label: null, info: null, txtT: 0, shown: false, edge: false, flip: false };
  function ensureWp() {
    if (wp.el) return;
    wp.label = el('b', { text: '' }); wp.info = el('span', { text: '' });
    wp.el = el('div', { class: 'travel-wp' }, [el('div', { class: 'travel-dia' }), el('div', { class: 'travel-arrow' }), el('div', { class: 'travel-wpl' }, [wp.label, wp.info])]);
    help(wp.el, 'Ditt resmål med avstånd och ungefärlig ankomsttid.');
    (HR.ui.markers || document.body).appendChild(wp.el);
  }
  var _dir = new V3();
  function updateWp(dt) {
    var show = !!(beacon && beacon.ent && HR.state.mode === 'flight' && HR.state.started && !travel && beacon.ent.active !== false && HR.view);
    if (show !== wp.shown) { ensureWp(); wp.shown = show; wp.el.style.display = show ? 'block' : 'none'; if (show) wp.label.textContent = wpText(); }
    if (!show) return;
    var e = beacon.ent, pr = HR.project(e.position), w = HR.view.w, h = HR.view.h, m = 34;
    var hudArrow = HR.state.target === e;          // hud.js ritar redan en kantpil för markerat mål
    var hideEdge = hudArrow && w < 600;            // smal skärm: hud-pilen räcker, vår etikett skulle krocka med korten
    var x = pr.x, y = pr.y, edge = pr.behind || x < m || x > w - m || y < m || y > h - m, ang = 0;
    if (edge) {
      var cx = w / 2, cy = h / 2, dx = x - cx, dy = y - cy;
      if (pr.behind) { dx = -dx; dy = -dy; if (Math.abs(dx) + Math.abs(dy) < 1) dy = 1; }
      var mm = hudArrow ? 86 : m;
      var s = Math.min((cx - mm) / Math.max(1e-3, Math.abs(dx)), (cy - mm) / Math.max(1e-3, Math.abs(dy)));
      x = cx + dx * s; y = cy + dy * s; ang = Math.atan2(dy, dx) + Math.PI / 2;
    }
    if (edge !== wp.edge) { wp.edge = edge; wp.el.classList.toggle('edge', edge); }
    var vis = edge && hideEdge ? 'hidden' : ''; if (wp.vis !== vis) { wp.vis = vis; wp.el.style.visibility = vis; }
    if (hudArrow !== wp.hud) { wp.hud = hudArrow; wp.el.children[1].style.visibility = hudArrow ? 'hidden' : ''; }
    var flip = x > w - 190; if (flip !== wp.flip) { wp.flip = flip; wp.el.classList.toggle('flip', flip); }
    wp.el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
    if (edge) wp.el.children[1].style.transform = 'rotate(' + ang.toFixed(3) + 'rad)';
    wp.txtT -= dt;
    if (wp.txtT <= 0) {
      wp.txtT = 0.25;
      var d = e.position.distanceTo(P.position);
      _dir.copy(e.position).sub(P.position).normalize();
      var close = P.velocity.dot(_dir), eta;
      if (HR.autopilot === e) eta = 'ankomst ' + fmtS(Math.max(close > 40 ? d / close : etaAuto(d), 1));
      else if (close > 5) eta = 'ankomst ' + fmtS(d / close);
      else eta = 'ingen kurs';
      wp.info.textContent = fmtD(d) + ' · ' + eta;
    }
  }

  // ------------------------------------------------------------------ kompass till fots
  var cmp = { el: null, cv: null, ctx: null, t: 0, shown: false, w: 0, h: 0, pois: [], poiT: 0 };
  function ensureCmp() {
    if (cmp.el) return;
    cmp.cv = el('canvas', { width: 460, height: 50 });
    cmp.el = el('div', { class: 'travel-cmp travel-chip' }, [cmp.cv]);      // settings.js flyttar menyknappen förbi .travel-chip
    help(cmp.el, 'Kompass: visar åt vilket håll skeppet och platsens intressanta saker ligger.');
    document.body.appendChild(cmp.el);
    cmp.ctx = cmp.cv.getContext('2d');
  }
  function layoutCmp() {          // under topplisten; flytta åt sidan eller nedåt om korten i #side ligger i vägen
    try {
      var bar = document.getElementById('bar') || document.getElementById('top'), top = 58;
      if (bar) top = bar.getBoundingClientRect().bottom + 6;
      var vw = window.innerWidth || 400, vh = window.innerHeight || 800, w = Math.min(460, vw - 24), l = (vw - w) / 2;
      var side = document.getElementById('side');
      if (side && side.children.length) {
        var r = side.getBoundingClientRect();
        if (r.height > 4 && r.right > l && r.left < l + w && r.top < top + 50 && r.bottom > top - 4) {
          var l2 = r.right + 8, w2 = Math.min(460, vw - 12 - l2);
          if (w2 >= 120) { l = l2 + Math.max(0, (vw - 12 - l2 - w2) / 2); w = w2; }
          else if (r.bottom + 6 < vh * 0.42) top = r.bottom + 6;
        }
      }
      var key = Math.round(top) + ',' + Math.round(l) + ',' + Math.round(w);
      if (cmp.key !== key) { cmp.key = key; var st = cmp.el.style; st.top = Math.round(top) + 'px'; st.left = Math.round(l) + 'px'; st.width = Math.round(w) + 'px'; st.transform = 'none'; }
    } catch (e) {}
  }
  function shipItem(p) {
    var l = p.interact || [];
    for (var i = 0; i < l.length; i++) { var it = l[i]; if (it && it.position && (/ramp/.test(it.id || '') || /ombord/i.test(it.label || ''))) return it; }
    return null;
  }
  function collectPois(p) {
    cmp.pois.length = 0;
    var l = p.interact || [], ship = shipItem(p);
    if (ship) cmp.pois.push({ it: ship, ship: true });
    for (var i = 0; i < l.length && cmp.pois.length < 40; i++) {
      var it = l[i]; if (!it || !it.position || it === ship || it.position.y < -50) continue;
      try { if (it.enabled && !it.enabled()) continue; } catch (e) { continue; }
      cmp.pois.push({ it: it, ship: false });
    }
  }
  function wrapA(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
  var HEAD = [['N', 0], ['NV', Math.PI / 4], ['V', Math.PI / 2], ['SV', 3 * Math.PI / 4], ['S', Math.PI], ['SÖ', -3 * Math.PI / 4], ['Ö', -Math.PI / 2], ['NÖ', -Math.PI / 4]];
  function updateCmp(dt) {
    var WK = HR.walk, p = WK && WK.place;
    var show = !!(HR.state.mode === 'walk' && p && !SKIP_VISIT[p.id] && HR.state.started && !isOpen);
    if (show !== cmp.shown) { ensureCmp(); cmp.shown = show; cmp.el.style.display = show ? 'block' : 'none'; cmp.poiT = 0; cmp.layT = 0; }
    if (!show) return;
    cmp.layT -= dt; if (cmp.layT <= 0) { cmp.layT = 0.5; layoutCmp(); }
    cmp.t -= dt; if (cmp.t > 0) return; cmp.t = 1 / 15;
    cmp.poiT -= 1 / 15; if (cmp.poiT <= 0) { cmp.poiT = 1; collectPois(p); }
    var W = cmp.el.clientWidth || 400, H = 50, d2 = Math.min(2, window.devicePixelRatio || 1);
    if (cmp.w !== W) { cmp.w = W; cmp.cv.width = Math.round(W * d2); cmp.cv.height = Math.round(H * d2); }
    var c = cmp.ctx; if (!c) return;
    c.setTransform(d2, 0, 0, d2, 0, 0); c.clearRect(0, 0, W, H);
    var span = Math.PI * 0.55, cx = W / 2, kx = (W / 2 - 12) / span;
    var g = c.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, 'rgba(6,9,18,0)'); g.addColorStop(0.12, 'rgba(6,9,18,.72)'); g.addColorStop(0.88, 'rgba(6,9,18,.72)'); g.addColorStop(1, 'rgba(6,9,18,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(160,190,230,.35)'; c.lineWidth = 1;
    var yaw = WK.yaw, i, a, x;
    for (i = -12; i <= 12; i++) {            // streck var 15:e grad
      a = Math.round(yaw / (Math.PI / 12)) * (Math.PI / 12) + i * Math.PI / 12; var rel = wrapA(a - yaw);
      if (Math.abs(rel) > span) continue; x = cx - rel * kx;
      c.beginPath(); c.moveTo(x, 43); c.lineTo(x, 47); c.stroke();
    }
    c.font = '700 11px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (i = 0; i < HEAD.length; i++) { var rl = wrapA(HEAD[i][1] - yaw); if (Math.abs(rl) > span) continue; x = cx - rl * kx; c.fillStyle = HEAD[i][0] === 'N' ? '#ff8a7a' : 'rgba(233,230,220,.75)'; c.fillText(HEAD[i][0], x, 35); }
    // punkter
    var best = null, bestA = 0.35, pos = WK.pos, shipX = -1, shipTxt = '';
    for (i = 0; i < cmp.pois.length; i++) {
      var q = cmp.pois[i], ip = q.it.position, dx = ip.x - pos.x, dz = ip.z - pos.z, dd = Math.hypot(dx, dz);
      if (!q.ship && (dd > 140 || dd < 1.2)) continue;
      var rel2 = wrapA(Math.atan2(-dx, -dz) - yaw), off = Math.abs(rel2) > span;
      x = cx - U.clamp(rel2, -span, span) * kx;
      if (q.ship) {
        c.fillStyle = '#ffb347'; c.beginPath(); c.moveTo(x, 14); c.lineTo(x + 6, 25); c.lineTo(x - 6, 25); c.closePath(); c.fill();
        shipX = x; shipTxt = (off && rel2 > 0 ? '◂ ' : '') + (W < 250 ? '' : 'Skeppet ') + Math.round(dd) + ' m' + (off && rel2 < 0 ? ' ▸' : '');
      } else if (!off) {
        c.fillStyle = 'rgba(127,214,255,.9)'; c.beginPath(); c.arc(x, 20, 3, 0, Math.PI * 2); c.fill();
        if (Math.abs(rel2) < bestA) { bestA = Math.abs(rel2); best = { q: q, x: x, d: dd }; }
      }
    }
    var shipL = 0, shipR = 0;
    if (shipTxt) {
      c.font = '700 10px system-ui, sans-serif'; c.fillStyle = '#ffb347';
      var sw = c.measureText(shipTxt).width, sxp = U.clamp(shipX, sw / 2 + 8, W - sw / 2 - 8);
      c.fillText(shipTxt, sxp, 7); shipL = sxp - sw / 2 - 8; shipR = sxp + sw / 2 + 8;
    }
    if (best && best.q.it.label && W >= 250) {
      c.font = '600 10px system-ui, sans-serif'; c.fillStyle = 'rgba(200,235,255,.95)';
      var lt = best.q.it.label; if (lt.length > 26) lt = lt.slice(0, 25) + '…'; lt += ' · ' + Math.round(best.d) + ' m';
      var lw = c.measureText(lt).width, lx = U.clamp(best.x, lw / 2 + 8, W - lw / 2 - 8);
      if (!shipTxt || lx + lw / 2 < shipL || lx - lw / 2 > shipR) c.fillText(lt, lx, 7);
    }
    c.fillStyle = '#ffb347'; c.fillRect(cx - 1, 41, 2, 9);
  }

  // ------------------------------------------------------------------ holobordet, meny, tangent
  function hookHolo(ev) {
    var it = ev && ev.item; if (!it || it.id !== 'holotable') return;
    setTimeout(function () {
      try {
        var m = document.getElementById('modal'); if (!m || m.classList.contains('hide')) return;
        var body = m.querySelector('.mbody'); if (!body || body.querySelector('.travel-holo')) return;
        var b = el('button', { class: 'btn pri travel-holo', type: 'button', text: 'Resor och snabbresa' });
        help(b, 'Öppnar reseskärmen: alla platser, logboken och snabbresa.');
        b.style.marginTop = '10px'; b.style.width = '100%'; b.style.minHeight = '46px';
        b.addEventListener('click', function () { var x = m.querySelector('.mcard > .phead .xbtn'); if (x) x.click(); else { m.classList.add('hide'); m.innerHTML = ''; HR.state.modal = false; } setTimeout(function () { open(); }, 0); });
        body.insertBefore(b, body.children[1] || null);
      } catch (err) { fail('holo', err); }
    }, 30);
  }
  var menuDone = false;
  function tryMenu() {
    if (menuDone || !HR.menu || typeof HR.menu.add !== 'function') return;
    try { HR.menu.add({ id: 'travel', label: 'Resor', icon: '◇', help: 'Öppnar reseskärmen med karta, platser, logbok och snabbresa.', onClick: function () { if (HR.menu.close) try { HR.menu.close(); } catch (e) {} open(); } }); menuDone = true; }
    catch (err) { fail('menu', err); menuDone = true; }
  }
  function toggle() { if (isOpen) close(); else open(); }
  function onKey(e) {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.code === 'KeyT' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (isOpen) { close(); return; }
      if (HR.state.modal || !HR.state.started) return;
      open();
    } else if (e.code === 'Escape' && isOpen) close();
  }

  // ------------------------------------------------------------------ API
  HR.travel = {
    open: open, close: close, toggle: toggle, isOpen: function () { return isOpen; },
    fastTravel: fastTravel, setCourse: setCourse, setTarget: setTarget, canTravel: canTravel,
    beacon: function () { return beacon; }, clearBeacon: clearBeacon,
    visits: function () { return JSON.parse(JSON.stringify(ST.visits)); }
  };

  HR.register({
    id: 'travel',
    init: function () {
      var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
      window.addEventListener('keydown', onKey);
      HR.bus.on('interact', hookHolo);
      HR.bus.on('place:enter', onEnter);
      HR.bus.on('discover', onDiscover);
      HR.bus.on('transition:ack', function () { ackT = 1; });
      HR.bus.on('arrive', function (ev) {
        if (!beacon || !ev || ev.entity !== beacon.ent) return;
        var s = beacon.site;
        say('Framme vid ' + (beacon.ent.name || 'målet') + '.' + (s ? ' Tryck "' + (s.verb || 'Landa på') + '" för att gå ner.' : ''), { tone: 'ok', key: 'travel:arrive:' + beacon.ent.id, cooldown: 30 });
        if (!s) clearBeacon();
      });
      HR.bus.on('landing:land', function (ev) { if (beacon && ev && ev.site && beacon.site && ev.site.id === beacon.site.id) clearBeacon(); });
      HR.bus.on('mode', function (ev) {
        if (ev && ev.mode === 'flight' && pendingCourse && beacon && beacon.ent && !travel) {
          pendingCourse = false;
          setTimeout(function () { try { if (HR.state.mode === 'flight' && beacon && beacon.ent.active !== false) { HR.select(beacon.ent); HR.flyTo(beacon.ent); toast('Autopilot mot ' + (beacon.ent.name || 'målet') + '.', 'ok'); } } catch (e) { fail('pending', e); } }, 600);
        }
        if (isOpen) refreshOpen();
      });
      HR.bus.on('resize', function () { if (isOpen) { setTab(tab === 'list' && narrow() ? 'list' : tab); } });
      HR.bus.on('ready', function () {
        tryMenu();
        if (ST.beacon && ST.beacon.ent) { var e = HR.world.get(ST.beacon.ent); if (e) { beacon = { ent: e, site: ST.beacon.site ? siteGet(ST.beacon.site) : null }; } }
      });
      HR.bus.on('start', tryMenu);
      if (HR.actions && HR.actions.add) HR.actions.add({
        id: 'travel:open', label: 'Resor', priority: 1.9,
        test: function () { return HR.state.mode === 'flight' && HR.state.started && !travel && !(HR.landing && HR.landing.busy); },
        run: function () { open(); }
      });
      tryMenu();
    },
    update: function (dt) {
      if (travel) { try { updateTravel(dt); } catch (err) { fail('travel', err); travel = null; HR.state.control = true; warpFx(0, 0); } }
      if (!menuDone && HR.menu) tryMenu();
      updateWp(dt);
      updateCmp(dt);
      if (isOpen) {
        drawT -= dt; if (drawT <= 0) { drawT = 0.12; drawMap(); }
        refreshT -= dt;
        if (refreshT <= 0) {
          refreshT = 1;
          for (var i = 0; i < liveSpans.length; i++) { var s = liveSpans[i]; s.el.textContent = fmtD(dist(s.ent)); }
        }
      }
      if (dirty) { saveT -= dt; if (saveT <= 0) flush(); }
    }
  });
})();
