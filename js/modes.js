/* Hyperrealm — modes.js  (modul-id 'modes')
   SPELLÄGEN: startskärmens tre val och hela fria spelet.
   STARTSKÄRM  #modePick i index.html: Kampanj / Fritt spel / Berättarläge. Aktivt läge märks. Valet av det
               aktiva läget startar spelet (klickar #startBtn), valet av det andra byter läge (HR.setGameMode,
               reserv: localStorage 'hyperrealm:mode' + omladdning). Berättarläge startar spelet i det aktiva
               läget och öppnar HR.narrator.open() ovanpå (om modulen finns).
   FRITT SPEL  (HR.gameMode === 'fritt'): guiden hoppas över, alla epoker, ritningar och banor är öppna,
               resurserna fylls på (lastrummet räknas som obegränsat), dödsskydd (svarta hålets horisont och
               skrov 0 fångas upp innan de händer). Panelen "Fritt spel" (HR.menu, tangent I, på pekskärm dockknappen "Fritt" först i dockan):
               teleport till landningsplatser, platser och alla objekt, tidsresa med reglage, tidsflöde,
               spelfart, fiender av/på, väder av/på, gravitationsassist, dödsskydd och "Byt till Kampanj".
   SKYDD       I fritt spel spärras alla skrivningar/raderingar av kampanjens nycklar ('hyperrealm.v1.*') i
               localStorage som inte hör till fria spelets eget prefix (story.js nollställning raderar annars
               med hårdkodat prefix). Saknas HR.gameMode i core läggs ett eget prefix runt HR.save som reserv.
   API         HR.modes = { mode(), set(mode), open(), close(), teleport(entity|id), site(siteId), place(placeId),
                            opts() -> {enemies, weather, gravAssist, safe, flow, speed} }
   HÄNDELSER   'modes:teleport' {kind, id}   'modes:option' {key, value}                                      */
(function () {
  'use strict';
  var HR = window.HR; if (!HR || !HR.bus) return;
  var THREE = HR.THREE, U = HR.util;
  var MODE_KEY = 'hyperrealm:mode', CAMPAIGN_PREFIX = 'hyperrealm.v1.', FALLBACK_PREFIX = 'hyperrealm.fritt.v1.';
  function fail(w, e) { try { HR.fail('modes:' + w, e); } catch (x) {} }
  function say(t, o) { try { HR.say(t, o || {}); } catch (e) {} }
  function toast(t, tone) { try { HR.ui.toast(t, tone); } catch (e) {} }
  function help(n, t) { try { HR.ui.help(n, t); } catch (e) {} return n; }
  function emit(e, p) { try { HR.bus.emit(e, p); } catch (x) {} }
  function $(id) { return document.getElementById(id); }
  function el(t, a, c) {
    if (HR.ui && HR.ui.el) return HR.ui.el(t, a, c);
    var n = document.createElement(t); return n;
  }

  // ======================================================================= läge
  function storedMode() { try { return localStorage.getItem(MODE_KEY) === 'fritt' ? 'fritt' : 'kampanj'; } catch (e) { return 'kampanj'; } }
  function mode() { return (HR.gameMode === 'fritt' || HR.gameMode === 'kampanj') ? HR.gameMode : storedMode(); }
  var FREE = mode() === 'fritt';
  var switching = false;
  function setMode(m) {
    m = m === 'fritt' ? 'fritt' : 'kampanj';
    if (switching) return; switching = true;
    try { if (HR.save && HR.save.flush) HR.save.flush(); } catch (e) {}
    if (typeof HR.setGameMode === 'function') { try { HR.setGameMode(m); return; } catch (e) { fail('setGameMode', e); } }
    try { localStorage.setItem(MODE_KEY, m); } catch (e) {}
    try { window.location.reload(); } catch (e) { switching = false; }
  }
  var LABEL = { kampanj: 'Kampanj', fritt: 'Fritt spel' };

  // ======================================================================= sparskydd (bara fritt spel)
  var freePrefix = null;
  if (FREE) {
    try {
      // Reserv om core inte har eget prefix för fritt spel: lägg ett prefix runt HR.save (moduler som redan läst
      // sin sparning vid laddning skriver ändå hit från och med nu, så kampanjen rörs aldrig).
      if (HR.gameMode !== 'fritt' && HR.save) {
        HR.save.get = function (k, def) { try { var v = localStorage.getItem(FALLBACK_PREFIX + k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } };
        HR.save.set = function (k, v) { try { localStorage.setItem(FALLBACK_PREFIX + k, JSON.stringify(v)); } catch (e) {} };
        HR.save.prefix = FALLBACK_PREFIX;
      }
      // Ta reda på fria spelets verkliga prefix med en provnyckel.
      if (typeof HR.save.prefix === 'string') freePrefix = HR.save.prefix;
      else {
        var probe = '__modes_probe_' + Date.now();
        HR.save.set(probe, 1);
        for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.slice(-probe.length) === probe) { freePrefix = k.slice(0, k.length - probe.length); localStorage.removeItem(k); break; } }
      }
      if (freePrefix === CAMPAIGN_PREFIX) { // core sparar fritt spel i kampanjens nycklar: byt till eget prefix
        HR.save.get = function (k, def) { try { var v = localStorage.getItem(FALLBACK_PREFIX + k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } };
        HR.save.set = function (k, v) { try { localStorage.setItem(FALLBACK_PREFIX + k, JSON.stringify(v)); } catch (e) {} };
        freePrefix = FALLBACK_PREFIX;
        fail('save', new Error('fritt spel använde kampanjens prefix – reservprefix aktiverat'));
      }
      var guarded = function (key) {
        key = String(key);
        return key.lastIndexOf(CAMPAIGN_PREFIX, 0) === 0 && !(freePrefix && key.lastIndexOf(freePrefix, 0) === 0);
      };
      var SP = window.Storage && window.Storage.prototype;
      if (SP && !SP._modesGuard) {
        var rm = SP.removeItem, st = SP.setItem;
        SP.removeItem = function (k) { if (this === window.localStorage && guarded(k)) return; return rm.call(this, k); };
        SP.setItem = function (k, v) { if (this === window.localStorage && guarded(k)) return; return st.call(this, k, v); };
        SP._modesGuard = true;
      }
    } catch (e) { fail('guard', e); }
  }

  // ======================================================================= startskärm
  function wireStart() {
    var pick = $('modePick'); if (!pick) return;
    var cur = mode(), cards = pick.querySelectorAll('.modecard'), note = $('modeNote'), sb = $('startBtn');
    try { if (/OculusBrowser|Quest|Pico/i.test(navigator.userAgent || '')) { var st0 = $('start'); if (st0) st0.classList.add('modes-vr'); } } catch (e) {}
    for (var i = 0; i < cards.length; i++) {
      (function (c) {
        var m = c.getAttribute('data-mode');
        c.classList.toggle('on', m === cur);
        c.setAttribute('aria-pressed', m === cur ? 'true' : 'false');
        help(c, m === 'narr' ? 'Startar spelet och öppnar berättarläget, där du lyssnar på berättarrösten kapitel för kapitel.'
          : m === cur ? 'Det här läget är aktivt. Tryck för att starta.' : 'Byter till ' + LABEL[m] + '. Sidan laddas om, och ' + (m === 'fritt' ? 'kampanjen sparas orörd.' : 'du fortsätter kampanjen där du var.'));
        c.addEventListener('click', function () {
          if (HR.state && HR.state.started) return;
          if (m === 'narr') { startGame(); openNarrator(); return; }
          if (m === cur) { startGame(); return; }
          c.classList.add('busy');
          if (note) note.textContent = 'Byter till ' + LABEL[m] + ' …';
          setMode(m);
        });
      })(cards[i]);
    }
    if (note) {
      note.innerHTML = '';
      note.appendChild(document.createTextNode('Aktivt läge: '));
      var b = document.createElement('b'); b.textContent = LABEL[cur]; note.appendChild(b);
      note.appendChild(document.createTextNode(cur === 'fritt' ? '. Kampanjen sparas separat och påverkas inte.' : '. Tryck Kampanj eller Starta för att spela.'));
    }
    if (sb && !sb.disabled) sb.textContent = cur === 'fritt' ? 'Starta fritt spel' : 'Starta kampanj';
  }
  function startGame() { var b = $('startBtn'); if (b && !b.disabled) b.click(); }
  function openNarrator() {
    setTimeout(function () {
      try {
        if (HR.narrator && typeof HR.narrator.open === 'function') HR.narrator.open();
        else toast('Berättarläget är inte tillgängligt i den här versionen.', 'warn');
      } catch (e) { fail('narrator', e); }
    }, 60);
  }
  try { wireStart(); } catch (e) { fail('wireStart', e); }

  // ======================================================================= inställningar för fritt spel
  var OPT = { enemies: true, weather: true, gravAssist: false, safe: true, flow: 0, speed: 1 };
  if (FREE) { try { var so = HR.save.get('modes.opts', null); if (so) for (var ok in OPT) if (so[ok] !== undefined) OPT[ok] = so[ok]; } catch (e) {} OPT.flow = 0; }
  function saveOpts() { if (FREE) try { HR.save.set('modes.opts', OPT); } catch (e) {} }
  function setOpt(k, v) {
    OPT[k] = v; saveOpts(); emit('modes:option', { key: k, value: v });
    if (k === 'enemies') applyEnemies();
    if (k === 'weather' && !v) calmWeather(true);
    if (k === 'speed') setSpeed(v);
  }
  function applyEnemies() {
    try {
      var c = HR.combat; if (!c || !c.setPeaceful) return;
      var peace = !OPT.enemies;
      if (c.peaceful && !!c.peaceful() !== peace) c.setPeaceful(peace);
      if (peace && c.active && c.stop) c.stop();
    } catch (e) { fail('enemies', e); }
  }
  function calmWeather(now) {
    try {
      var W = HR.weather; if (!W) return;
      var w = W._w ? W._w() : null;
      if (w && w.p && w.p.states && w.p.states.length) {
        var best = null, bs = 1e9;
        w.p.states.forEach(function (s) {
          var sc = (s.wind || 0) * 0.2 + (s.bolts || 0) * 3 + (s.dark || 0) * 4 + (s.fogK && s.fogK < 1 ? (1 - s.fogK) * 3 : 0) + (s.devils || 0) + (s.clouds || 0) * 2;
          if (s.L) for (var k in s.L) sc += (+s.L[k] || 0) * 2;
          if (s.night) sc += 50;
          if (sc < bs) { bs = sc; best = s; }
        });
        if (best && w.st !== best) W.set(best.id, { instant: !!now });
        if (best && w.st === best) w.stT = 9999;
      }
    } catch (e) { fail('weather', e); }
  }
  var storming = false;
  HR.bus.on('weather:solarstorm', function (p) {
    storming = !!(p && p.on);
    if (FREE && !OPT.weather && storming) setTimeout(function () { try { if (HR.weather && HR.weather.solarStorm) HR.weather.solarStorm(false); } catch (e) {} }, 0);
  });

  // ---------------------------------------------------------------- spelfart (tidsskala) via requestAnimationFrame
  var raf = null, vT = 0, rT = -1, spd = 1;
  function vnow(ts) { if (rT < 0) { rT = ts; vT = ts; } return vT + (ts - rT) * spd; }
  function setSpeed(s) {
    s = U.clamp(+s || 1, 0.25, 1.5);
    if (!raf) {
      if (s === 1) { spd = 1; return; }
      raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = function (cb) { return raf(function (ts) { cb(vnow(ts)); }); };
    }
    var now = performance.now(); if (rT >= 0) { vT = vT + (now - rT) * spd; rT = now; }
    spd = s;
  }

  // ======================================================================= resurser och upplåsning
  var invPatched = false, unitOf = {};
  function patchInv() {
    if (invPatched || !HR.inv || !HR.inv.add) return; invPatched = true;
    try { (HR.inv.resources ? HR.inv.resources() : []).forEach(function (r) { unitOf[r.id] = r.unit; }); } catch (e) {}
    var add0 = HR.inv.add, used0 = HR.inv.used, cap0 = HR.inv.capacity;
    HR.inv.add = function (id, n, o) {         // lastrummet räknas som obegränsat i fritt spel
      var oo = {}; if (o) for (var k in o) oo[k] = o[k];
      if (unitOf[id] === 'kg') oo.force = true;
      return add0.call(HR.inv, id, n, oo);
    };
    if (used0 && cap0) {
      HR.inv.used = function () { var c = cap0.call(HR.inv) || 0; return Math.min(used0.call(HR.inv) || 0, Math.round(c * 0.3)); };
      HR.inv.free = function () { return Math.max(0, (cap0.call(HR.inv) || 0) - HR.inv.used()); };
    }
    HR.inv._modesAdd0 = add0;
  }
  function target(r) { return r.unit === 'kg' ? 6000 : r.id === 'credits' ? 250000 : 500; }
  function topUp() {
    try {
      if (!HR.inv || !HR.inv.resources) return;
      var add = HR.inv._modesAdd0 || HR.inv.add;
      HR.inv.resources().forEach(function (r) {
        var t = target(r), c = HR.inv.count(r.id) || 0;
        if (c < t * 0.6) add.call(HR.inv, r.id, t - c, { silent: true, force: true });
      });
    } catch (e) { fail('topUp', e); }
  }
  function unlockAll() {
    try { if (HR.timeline && HR.timeline.unlockAll && !(HR.timeline.isUnlocked && HR.timeline.isUnlocked())) HR.timeline.unlockAll(); } catch (e) { fail('unlock.time', e); }
    try { if (HR.build && HR.build.blueprints && HR.build.grant) HR.build.blueprints().forEach(function (b) { if (b && b.id && !(HR.build.owns && HR.build.owns(b.id))) HR.build.grant(b.id, { silent: true }); }); } catch (e) { fail('unlock.bp', e); }
  }
  function skipTutorial() { try { if (HR.story && HR.story.skipTutorial) HR.story.skipTutorial(); } catch (e) { fail('skip', e); } }

  // ======================================================================= dödsskydd och gravitationsassist
  var bh = { e: null, rs: 0, t: 0 }, tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  HR.bus.on('blackhole:near', function (p) { if (p && p.entity && p.rs > 0) { bh.e = p.entity; bh.rs = p.rs; bh.t = 0; } });
  HR.bus.on('combat:hit', function (p) {
    if (!FREE || !OPT.safe || !p || p.target !== 'player') return;
    try { var c = HR.combat; if (c && c.repair && c.hullMax > 0 && c.hull < c.hullMax * 0.6) c.repair(1); } catch (e) { fail('safe.combat', e); }
  });
  var savedSay = false;
  function guardBlackHole(dt) {
    var e = bh.e, S = HR.state, P = HR.player; if (!e || !P) return;
    bh.t += dt;
    if (!e.active || bh.t > 2.5) { if (bh.t > 2.5) bh.e = null; return; }
    var rs = bh.rs, r = e.dist; if (!(rs > 0) || !(r >= 0)) return;
    var x = r / rs;
    if (OPT.safe && S.control && x < 2.2) {
      // framåtblick: vart kommer skeppet nästa bildruta?
      tmp.copy(P.position).addScaledVector(P.velocity, 0.08);
      var xn = tmp.distanceTo(e.position) / rs;
      if (x < 1.35 || xn < 1.35) {
        tmp2.copy(P.position).sub(e.position); var L = tmp2.length();
        if (L < 1e-3) tmp2.set(0, 0, 1); else tmp2.multiplyScalar(1 / L);
        P.position.copy(e.position).addScaledVector(tmp2, rs * 1.5 + 35);
        var vr = P.velocity.dot(tmp2); if (vr < 0) P.velocity.addScaledVector(tmp2, -vr * 1.3);
        if (!savedSay) { savedSay = true; say('Dödsskyddet i fritt spel knuffade ut oss från horisonten. Stäng av det i panelen Fritt spel om du vill falla in.', { tone: 'ok', key: 'modes:bh-save' }); }
      }
    }
    if (OPT.gravAssist && S.control && !S.paused) {
      var range = Math.min(25 * rs, 1800); if (r > range || r < 1e-3) return;
      var xx = Math.max(x, 1.02), g = 900 / (xx * xx) / Math.pow(1 - 1 / xx, 1.2); if (g > 3500) g = 3500;
      g *= U.clamp((range - r) / (range * 0.4), 0, 1);
      tmp.copy(e.position).sub(P.position).multiplyScalar(1 / r);
      P.accel.addScaledVector(tmp, -g);
    }
  }

  // ======================================================================= teleport
  var KIND_SV = { star: 'Stjärnor', planet: 'Planeter och månar', bh: 'Svarta hål', wh: 'Maskhål', civ: 'Civilisationer', deep: 'Djuprymd',
    source: 'Radiokällor', echo: 'Ekon', station: 'Stationer', race: 'Ringlopp', hyper: 'Hyperrealmen', line: 'Spektrallinjer' };
  function toFlight() {
    try {
      if (HR.state.mode === 'walk') {
        if (HR.landing && HR.landing.current && HR.landing.takeOff) HR.landing.takeOff({ instant: true });
        if (HR.state.mode === 'walk' && HR.leavePlace) HR.leavePlace();
      }
    } catch (e) { fail('toFlight', e); }
  }
  function busy() {
    if (HR.landing && HR.landing.busy) return 'Vänta tills landningen är klar.';
    if (HR.wormhole && HR.wormhole.busy) return 'Vänta tills du är ute ur maskhålet.';
    if (HR.timeline && HR.timeline.isJumping && HR.timeline.isJumping()) return 'Vänta tills tidsresan är klar.';
    return null;
  }
  function fitTime(e) {
    var r = e && e.existsLogT; if (!r) return;
    var l = HR.state.logT;
    if (l < r[0] || l > r[1]) {
      var now = HR.data.timeline && HR.data.timeline.nowLogT, t = (now >= r[0] && now <= r[1]) ? now : (r[0] + Math.min(r[1], r[0] + 3)) / 2;
      try { HR.setTime(t, { instant: true }); } catch (x) { fail('fitTime', x); }
    }
  }
  var m4 = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
  function placeShipAt(e, mul) {
    var P = HR.player, R = Math.max((e.radius || 10) * (mul || 5), 40);
    if (e.kind === 'bh') R = Math.max((e.radius || 10) * 9, 160);
    tmp.copy(P.position).sub(e.position); if (tmp.lengthSq() < 1) tmp.set(0.3, 0.2, 1);
    tmp.normalize(); tmp.y = U.clamp(tmp.y, -0.35, 0.35); tmp.normalize();
    tmp2.copy(e.position).addScaledVector(tmp, R);
    try { if (HR.flyTo) HR.flyTo(null); } catch (x) {}
    HR.teleport(tmp2);
    m4.lookAt(tmp2, e.position, UP); P.quaternion.setFromRotationMatrix(m4);
  }
  function teleport(x) {
    try {
      var e = typeof x === 'string' ? HR.world.get(x) : x; if (!e) { toast('Hittar inte målet.', 'warn'); return false; }
      var b = busy(); if (b) { toast(b, 'warn'); return false; }
      toFlight(); fitTime(e);
      if (e.hyperOnly && !HR.state.hyperOn && HR.setHyper) HR.setHyper(true);
      placeShipAt(e);
      try { if (HR.select) HR.select(e); } catch (x2) {}
      toast('Teleporterad till ' + (e.name || e.id) + '.', 'ok');
      emit('modes:teleport', { kind: 'entity', id: e.id });
      return true;
    } catch (err) { fail('teleport', err); return false; }
  }
  function siteTo(id) {
    try {
      var s = HR.sites && HR.sites.get ? HR.sites.get(id) : null; if (!s) { toast('Okänd landningsplats.', 'warn'); return false; }
      var b = busy(); if (b) { toast(b, 'warn'); return false; }
      if (!HR.places || !HR.places.get(s.placeId)) { toast('Den platsen går inte att besöka ännu.', 'warn'); return false; }
      var body = HR.world.get(s.body);
      toFlight();
      if (body) { fitTime(body); placeShipAt(body, 3); }
      var av = s.available, ok = false;
      s.available = function () { return true; };        // fritt spel: alla platser är öppna
      try { ok = HR.landing && HR.landing.land ? HR.landing.land(s.id, { instant: true }) : false; } finally { if (av === undefined) delete s.available; else s.available = av; }
      if (!ok) { ok = HR.enterPlace(s.placeId, { spawn: s.spawn || 'ramp' }); }
      if (ok) { toast('Landad: ' + (s.label || s.id) + '.', 'ok'); emit('modes:teleport', { kind: 'site', id: s.id }); }
      return !!ok;
    } catch (err) { fail('site', err); return false; }
  }
  function placeTo(id) {
    try {
      var b = busy(); if (b) { toast(b, 'warn'); return false; }
      var p = HR.places && HR.places.get(id); if (!p) { toast('Okänd plats.', 'warn'); return false; }
      var ok = HR.enterPlace(id, {});
      if (ok) { toast('Du är nu i ' + placeName(p) + '. Gå till skeppet eller tryck "Tillbaka till rymden" i panelen.', 'ok'); emit('modes:teleport', { kind: 'place', id: id }); }
      return ok;
    } catch (err) { fail('place', err); return false; }
  }
  function placeName(p) { return p.name || p.label || p.title || p.id; }
  function backToSpace() { toFlight(); toast('Tillbaka i pilotstolen.', 'ok'); }

  // ======================================================================= panelen
  var css = [
    '.modes-dock{border-color:rgba(255,179,71,.6)!important;color:var(--signal)!important}',
    '.modes-p{display:flex;flex-direction:column;gap:14px}',
    '.modes-sec h3{margin:0 0 8px;font:600 11px/1 var(--f-mono);letter-spacing:.18em;text-transform:uppercase;color:var(--cold)}',
    '.modes-lead{margin:0;color:#c4c9d4;font-size:13.5px}',
    '.modes-switch{display:flex;gap:10px;flex-wrap:wrap;align-items:center}',
    '.modes-switch .btn{min-height:48px;padding:12px 18px;font-size:15px}',
    '.modes-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}',
    '.modes-seg{display:flex;flex-wrap:wrap;gap:6px}',
    '.modes-seg button{min-height:42px;min-width:56px;padding:8px 12px;border-radius:9px;border:1px solid var(--line);background:rgba(255,255,255,.05);color:var(--text);font:600 13px/1 var(--f-display);cursor:pointer}',
    '.modes-seg button.on{border-color:var(--signal);background:rgba(255,179,71,.18);color:var(--signal)}',
    '.modes-tg{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:8px}',
    '.modes-tg button{display:flex;flex-direction:column;align-items:flex-start;gap:4px;min-height:58px;padding:10px 12px;border-radius:10px;border:1px solid var(--line);background:rgba(255,255,255,.04);color:var(--text);text-align:left;cursor:pointer;font:400 12px/1.3 var(--f-body)}',
    '.modes-tg button b{font:700 14px/1.1 var(--f-display);letter-spacing:.03em}',
    '.modes-tg button i{font-style:normal;font:600 11px/1 var(--f-mono);letter-spacing:.1em;color:var(--dim)}',
    '.modes-tg button.on{border-color:var(--ok)}.modes-tg button.on i{color:var(--ok)}',
    '.modes-time{display:flex;flex-direction:column;gap:8px}',
    '.modes-time input[type=range]{width:100%;height:40px;accent-color:var(--signal)}',
    '.modes-tlab{font:600 14px/1.3 var(--f-display);color:var(--signal)}',
    '.modes-sel,.modes-q{min-height:42px;padding:8px 10px;border-radius:9px;border:1px solid var(--line);background:#0b101b;color:var(--text);font:400 14px/1.2 var(--f-body);max-width:100%}',
    '.modes-q{flex:1 1 180px;-webkit-user-select:text;user-select:text}',
    '.modes-list{display:flex;flex-direction:column;gap:4px;max-height:min(34vh,300px);overflow:auto;padding-right:2px;overscroll-behavior:contain}',
    '.modes-item{display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:44px;padding:8px 12px;border-radius:9px;border:1px solid var(--line);background:rgba(255,255,255,.03);color:var(--text);text-align:left;cursor:pointer;font:400 14px/1.25 var(--f-body)}',
    '.modes-item:hover{border-color:var(--text)}',
    '.modes-item small{color:var(--dim);font:500 11px/1.2 var(--f-mono);white-space:nowrap}',
    '.modes-item.off{opacity:.7}',
    '.modes-dim{color:var(--dim);font-size:12.5px;margin:0}'
  ].join('\n');
  var styled = false;
  function style() { if (styled) return; styled = true; var s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); }

  var modal = null, tab = 'sites', query = '';
  function seg(items, cur, onPick, helpText) {
    var box = el('div', { class: 'modes-seg' });
    items.forEach(function (it) {
      var b = el('button', { type: 'button', text: it[1], class: it[0] === cur ? 'on' : '' });
      b.addEventListener('click', function () { onPick(it[0]); [].forEach.call(box.children, function (c) { c.classList.remove('on'); }); b.classList.add('on'); });
      if (helpText) help(b, helpText + ' ' + it[1] + '.');
      box.appendChild(b);
    });
    return box;
  }
  function toggle(key, title, desc, onText, offText) {
    var b = el('button', { type: 'button' });
    function paint() { b.innerHTML = ''; b.classList.toggle('on', !!OPT[key]); b.appendChild(el('b', { text: title })); b.appendChild(el('span', { text: desc })); b.appendChild(el('i', { text: OPT[key] ? onText : offText })); }
    b.addEventListener('click', function () { setOpt(key, !OPT[key]); paint(); });
    help(b, title + ': ' + desc);
    paint(); return b;
  }
  function stopKeys(inp) { ['keydown', 'keyup', 'keypress'].forEach(function (t) { inp.addEventListener(t, function (ev) { ev.stopPropagation(); if (t === 'keydown' && ev.key === 'Escape') inp.blur(); }); }); }

  function buildList(host) {
    host.innerHTML = '';
    var q = query.trim().toLowerCase(), rows = [];
    function match(s) { return !q || String(s || '').toLowerCase().indexOf(q) >= 0; }
    try {
      if (tab === 'sites') {
        var sites = HR.sites && HR.sites.list ? HR.sites.list() : [];
        sites.forEach(function (s) {
          if (!s || !s.id) return; var body = HR.world.get(s.body);
          var name = (s.label || s.id), sub = body ? body.name : '';
          if (!match(name + ' ' + sub)) return;
          rows.push({ name: name, sub: sub, off: !HR.places || !HR.places.get(s.placeId), d: body && body.dist != null ? body.dist : 1e9, go: function () { if (siteTo(s.id)) close(); } });
        });
        rows.sort(function (a, b) { return a.d - b.d || a.name.localeCompare(b.name, 'sv'); });
      } else if (tab === 'places') {
        var used = {}; (HR.sites && HR.sites.list ? HR.sites.list() : []).forEach(function (s) { if (s) used[s.placeId] = 1; });
        var reg = HR.places && HR.places.list || {};
        Object.keys(reg).forEach(function (id) {
          var p = reg[id]; if (!p || used[id]) return; var n = placeName(p);
          if (!match(n + ' ' + id)) return;
          rows.push({ name: n, sub: id === n ? '' : id, go: function () { if (placeTo(id)) close(); } });
        });
        rows.sort(function (a, b) { return a.name.localeCompare(b.name, 'sv'); });
      } else {
        var list = HR.world.list || [];
        for (var i = 0; i < list.length; i++) {
          var e = list[i]; if (!e || !e.name || !e.position || e.kind !== tab) continue;
          if (!match(e.name + ' ' + e.id)) continue;
          var inTime = !e.existsLogT || (HR.state.logT >= e.existsLogT[0] && HR.state.logT <= e.existsLogT[1]);
          rows.push({ name: e.name, sub: (inTime ? '' : 'annan tid · ') + (e.dist != null ? U.fmtNum(Math.round(e.dist), 0) + ' enh' : ''), off: !inTime, e: e });
        }
        rows.sort(function (a, b) { return (a.e.dist || 0) - (b.e.dist || 0); });
        rows.forEach(function (r) { var ent = r.e; r.go = function () { if (teleport(ent)) close(); }; });
      }
    } catch (err) { fail('list', err); }
    if (!rows.length) { host.appendChild(el('p', { class: 'modes-dim', text: q ? 'Inget matchar sökningen.' : 'Inget här ännu.' })); return; }
    rows.slice(0, 120).forEach(function (r) {
      var b = el('button', { type: 'button', class: 'modes-item' + (r.off ? ' off' : '') }, [el('span', { text: r.name }), el('small', { text: r.sub || '' })]);
      b.addEventListener('click', r.go);
      host.appendChild(b);
    });
    if (rows.length > 120) host.appendChild(el('p', { class: 'modes-dim', text: 'Visar 120 av ' + rows.length + '. Sök för att hitta fler.' }));
  }

  function open() {
    if (!FREE) { offerSwitch(); return; }
    style();
    try { if (HR.menu && HR.menu.isOpen && HR.menu.isOpen()) HR.menu.close(); } catch (e) {}
    if (modal) { try { modal.close(); } catch (e) {} }
    modal = HR.ui.modal({ title: 'Fritt spel', wide: true, onClose: function () { modal = null; }, build: function (body) {
      var p = el('div', { class: 'modes-p' }); body.appendChild(p);

      // --- läge
      var sw = el('div', { class: 'modes-sec' });
      sw.appendChild(el('p', { class: 'modes-lead', text: 'Allt är upplåst, resurserna fylls på av sig själva och du kan inte dö. Kampanjen sparas separat och påverkas inte.' }));
      var row = el('div', { class: 'modes-switch' });
      var bk = el('button', { type: 'button', class: 'btn pri', text: 'Byt till Kampanj' });
      help(bk, 'Laddar om spelet i kampanjläget. Ditt fria spel sparas och finns kvar till nästa gång.');
      bk.addEventListener('click', function () { bk.disabled = true; bk.textContent = 'Byter …'; setMode('kampanj'); });
      row.appendChild(bk);
      if (HR.state.mode === 'walk') {
        var bs = el('button', { type: 'button', class: 'btn', text: 'Tillbaka till rymden' });
        help(bs, 'Lämnar platsen du står på och sätter dig i pilotstolen i rymden.');
        bs.addEventListener('click', function () { backToSpace(); close(); });
        row.appendChild(bs);
      }
      sw.appendChild(row); p.appendChild(sw);

      // --- teleport
      var tp = el('div', { class: 'modes-sec' });
      tp.appendChild(el('h3', { text: 'Teleport' }));
      var kinds = {}; (HR.world.list || []).forEach(function (e) { if (e && e.name && e.kind) kinds[e.kind] = (kinds[e.kind] || 0) + 1; });
      var tabs = [['sites', 'Landa på'], ['places', 'Platser']];
      ['planet', 'star', 'bh', 'wh', 'civ', 'deep', 'source', 'station', 'race', 'hyper', 'echo', 'line'].forEach(function (k) { if (kinds[k]) tabs.push([k, KIND_SV[k] || k]); });
      Object.keys(kinds).forEach(function (k) { if (!tabs.some(function (t) { return t[0] === k; })) tabs.push([k, KIND_SV[k] || k]); });
      var listHost = el('div', { class: 'modes-list' });
      var sel = el('select', { class: 'modes-sel', 'aria-label': 'Typ av mål' });
      tabs.forEach(function (t) { var o = document.createElement('option'); o.value = t[0]; o.textContent = t[1] + (kinds[t[0]] ? ' (' + kinds[t[0]] + ')' : ''); if (t[0] === tab) o.selected = true; sel.appendChild(o); });
      sel.addEventListener('change', function () { tab = sel.value; buildList(listHost); });
      help(sel, 'Välj vad du vill teleportera till: landningsplatser, platser att gå på eller objekt i rymden.');
      var q = el('input', { class: 'modes-q', type: 'search', placeholder: 'Sök …', 'aria-label': 'Sök mål' });
      q.value = query; stopKeys(q);
      q.addEventListener('input', function () { query = q.value; buildList(listHost); });
      help(q, 'Skriv en del av namnet för att filtrera listan.');
      tp.appendChild(el('div', { class: 'modes-row' }, [sel, q]));
      tp.appendChild(el('div', { style: 'height:8px' }));
      tp.appendChild(listHost); buildList(listHost);
      p.appendChild(tp);

      // --- tid
      var tm = el('div', { class: 'modes-sec modes-time' });
      tm.appendChild(el('h3', { text: 'Tidsresa' }));
      var TL = HR.data.timeline || {}, rng = [TL.minLogT != null ? TL.minLogT : -51, TL.maxLogT != null ? TL.maxLogT : 106];
      var lab = el('div', { class: 'modes-tlab' });
      var sl = el('input', { type: 'range', min: String(rng[0]), max: String(rng[1]), step: 'any', 'aria-label': 'Tidpunkt' });
      sl.value = String(HR.state.logT);
      function paintT() { lab.textContent = U.fmtTime(+sl.value) + ' efter Big Bang'; }
      sl.addEventListener('input', paintT); paintT();
      help(sl, 'Dra till en tidpunkt i universums historia och tryck Res dit.');
      var go = el('button', { type: 'button', class: 'btn pri', text: 'Res dit' });
      help(go, 'Reser till tidpunkten på reglaget med en tidsresa.');
      go.addEventListener('click', function () { timeTo(+sl.value, false); close(); });
      var now = el('button', { type: 'button', class: 'btn', text: 'Nutiden' });
      help(now, 'Reser tillbaka till vår tid.');
      now.addEventListener('click', function () { timeTo(TL.nowLogT != null ? TL.nowLogT : 10.14, false); close(); });
      var ep = el('select', { class: 'modes-sel', 'aria-label': 'Epok' });
      var o0 = document.createElement('option'); o0.value = ''; o0.textContent = 'Hoppa till epok …'; ep.appendChild(o0);
      (TL.epochs || []).forEach(function (e) { var o = document.createElement('option'); o.value = e.id; o.textContent = e.name; ep.appendChild(o); });
      ep.addEventListener('change', function () {
        var e = (TL.epochs || []).filter(function (x) { return x.id === ep.value; })[0]; if (!e) return;
        var a = Math.max(rng[0], e.logTStart != null ? e.logTStart : rng[0]), b = Math.min(rng[1], e.logTEnd != null ? e.logTEnd : rng[1]);
        sl.value = String(e.id === 'present' && TL.nowLogT != null ? TL.nowLogT : (a + b) / 2); paintT();
      });
      help(ep, 'Ställer reglaget mitt i en av universums epoker.');
      tm.appendChild(lab); tm.appendChild(sl);
      tm.appendChild(el('div', { class: 'modes-row' }, [go, now, ep]));
      tm.appendChild(el('h3', { text: 'Tidsflöde', style: 'margin-top:6px' }));
      tm.appendChild(seg([[-0.5, 'Bakåt'], [0, 'Stilla'], [0.05, 'Framåt'], [0.5, 'Snabbt fram']], OPT.flow, function (v) { OPT.flow = v; emit('modes:option', { key: 'flow', value: v }); }, 'Kosmisk tid flyter:'));
      tm.appendChild(el('h3', { text: 'Spelfart', style: 'margin-top:6px' }));
      tm.appendChild(seg([[0.25, '0,25×'], [0.5, '0,5×'], [1, '1×'], [1.5, '1,5×']], OPT.speed, function (v) { setOpt('speed', v); }, 'Spelets fart:'));
      p.appendChild(tm);

      // --- regler
      var rg = el('div', { class: 'modes-sec' });
      rg.appendChild(el('h3', { text: 'Regler' }));
      var g = el('div', { class: 'modes-tg' });
      g.appendChild(toggle('enemies', 'Fiender', 'Pirater och strider i rymden.', 'PÅ', 'AV'));
      g.appendChild(toggle('weather', 'Väder', 'Stormar, regn och solstormar.', 'PÅ', 'AV · alltid lugnt'));
      g.appendChild(toggle('gravAssist', 'Gravitationsassist', 'Skeppet tar ut svarta håls drag, så du kan sväva nära horisonten.', 'PÅ', 'AV'));
      g.appendChild(toggle('safe', 'Dödsskydd', 'Du faller aldrig in i ett svart hål och skrovet håller.', 'PÅ', 'AV'));
      rg.appendChild(g);
      p.appendChild(rg);
      p.appendChild(el('p', { class: 'modes-dim', text: (HR.isTouch ? 'Panelen nås från knappen Fritt uppe och från menyn.' : 'Tangent I öppnar och stänger panelen. Den finns också i menyn (Esc).') }));
    } });
  }
  function close() { if (modal) { try { modal.close(); } catch (e) {} modal = null; } }
  function timeTo(l, instant) {
    try {
      var b = busy(); if (b) { toast(b, 'warn'); return; }
      if (HR.timeline && HR.timeline.jumpTo && !instant) { if (!HR.timeline.jumpTo(l, { force: true })) HR.setTime(l, { instant: true }); }
      else HR.setTime(l, { instant: true });
    } catch (e) { fail('time', e); }
  }
  function offerSwitch() {
    style();
    try { if (HR.menu && HR.menu.isOpen && HR.menu.isOpen()) HR.menu.close(); } catch (e) {}
    HR.ui.modal({ title: 'Fritt spel', build: function (body, api) {
      body.appendChild(el('p', { class: 'modes-lead', text: 'I fritt spel är allt upplåst, resurserna tar aldrig slut och du kan inte dö. Fritt spel sparas för sig, så kampanjen påverkas inte. Sidan laddas om när du byter.' }));
      var row = el('div', { class: 'modes-switch', style: 'margin-top:14px' });
      var b = el('button', { type: 'button', class: 'btn pri', text: 'Byt till Fritt spel' });
      help(b, 'Laddar om spelet i fritt spel. Kampanjen sparas och väntar.');
      b.addEventListener('click', function () { b.disabled = true; b.textContent = 'Byter …'; setMode('fritt'); });
      var c = el('button', { type: 'button', class: 'btn', text: 'Stanna i kampanjen' });
      c.addEventListener('click', function () { api.close(); });
      row.appendChild(b); row.appendChild(c); body.appendChild(row);
    } });
  }

  // ======================================================================= meny, tangent, chip
  var menuDone = false, chip = null;
  function tryMenu() {
    if (menuDone || !HR.menu || !HR.menu.add) return; menuDone = true;
    try {
      if (FREE) HR.menu.add({ id: 'modes-free', label: 'Fritt spel', icon: '✦', sub: 'Teleport, tid, regler · byt till Kampanj', help: 'Öppnar panelen för fritt spel: teleport, tidsresa, spelfart och regler.', onClick: function () { open(); } });
      else HR.menu.add({ id: 'modes-free', label: 'Fritt spel', icon: '✦', sub: 'Allt upplåst, sparas separat', help: 'Byt till fritt spel. Kampanjen sparas och påverkas inte.', onClick: function () { offerSwitch(); } });
    } catch (e) { fail('menu', e); menuDone = false; }
  }
  function makeChip() {
    if (!FREE || chip || !HR.ui || !HR.isTouch) return;   // dator: tangent I + menyn (dockan är full där, stridsmätaren ligger intill)
    style();
    try {
      if (HR.ui.addButton) chip = HR.ui.addButton({ id: 'modes', label: 'Fritt', icon: '✦', help: 'Du spelar fritt spel. Öppnar panelen med teleport, tidsresa, spelfart och regler.', onClick: function () { open(); } });
      if (chip && chip.classList) { chip.classList.add('modes-dock'); var par = chip.parentNode; if (par && par.firstChild !== chip) par.insertBefore(chip, par.firstChild); }
    } catch (e) { fail('chip', e); }
  }
  window.addEventListener('keydown', function (e) {
    if (e.code !== 'KeyI' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (!HR.state || !HR.state.started || !FREE) return;
    if (modal) { close(); return; }
    if (HR.state.modal || HR.state.paused) return;
    open();
  });

  // ======================================================================= modul
  var topT = 0, flowT = 0, flowAcc = 0, weatherT = 0, started = false;
  HR.modes = {
    mode: mode, set: setMode, open: open, close: close, teleport: teleport, site: siteTo, place: placeTo,
    opts: function () { var o = {}; for (var k in OPT) o[k] = OPT[k]; return o; }, setOpt: setOpt, free: FREE
  };
  HR.register({
    id: 'modes',
    init: function () {
      HR.bus.on('ready', tryMenu); HR.bus.on('start', tryMenu); tryMenu();
      if (!FREE) return;
      document.body.classList.add('modes-fritt'); makeChip();
      patchInv(); unlockAll(); topUp(); applyEnemies();
      if (OPT.speed !== 1) setSpeed(OPT.speed);
      HR.bus.on('ready', function () { patchInv(); unlockAll(); topUp(); applyEnemies(); });
      HR.bus.on('start', function () {
        started = true;
        setTimeout(function () {
          skipTutorial(); unlockAll(); topUp(); applyEnemies();
          say('Fritt spel: allt är upplåst, resurserna fylls på och du kan inte dö. ' + (HR.isTouch ? 'Tryck på Fritt uppe' : 'Tryck I') + ' för teleport, tidsresa och regler.', { tone: 'ok', key: 'modes:free-hello' });
        }, 600);
      });
    },
    update: function (dt) {
      if (!FREE) return;
      var S = HR.state; if (!S || !S.started) return;
      try { guardBlackHole(dt); } catch (e) { fail('guard.bh', e); }
      topT += dt; if (topT > 2) { topT = 0; topUp(); if (OPT.safe) { try { var c = HR.combat; if (c && c.repair && c.hullMax > 0 && c.hull < c.hullMax * 0.5) c.repair(1); } catch (e) {} } }
      if (!OPT.weather) { weatherT += dt; if (weatherT > 1) { weatherT = 0; calmWeather(false); if (storming) try { HR.weather.solarStorm(false); } catch (e) {} } }
      if (OPT.flow && !S.paused) {
        var jumping = HR.timeline && HR.timeline.isJumping && HR.timeline.isJumping();
        if (!jumping) {
          flowAcc += OPT.flow * dt; flowT += dt;
          if (flowT > 0.2 && flowAcc !== 0) {
            var TL = HR.data.timeline || {}, lo = TL.minLogT != null ? TL.minLogT : -51, hi = TL.maxLogT != null ? TL.maxLogT : 106;
            var nl = U.clamp(S.logT + flowAcc, lo, hi); flowT = 0; flowAcc = 0;
            if (nl !== S.logT) HR.setTime(nl);
            else if (OPT.flow) { OPT.flow = 0; toast(nl >= hi ? 'Tidens ände. Tidsflödet stannar.' : 'Big Bang. Tidsflödet stannar.', 'info'); }
          }
        }
      }
    }
  });
})();
