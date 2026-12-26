/* Hyperrealm — combat.js  (modul-id 'combat')
   Utmaning och insats i flygläget, utan blod och lätt att läsa:
   - SKEPPSSYSTEM: sköld och skrov för spelarskeppet (bas + HR.build.shipStats() / HR.fleet.playerShip()).
     Liten mätare uppe i mitten (dator) / under dockan till höger (telefon). Skölden laddar långsamt.
     Skrovet lagas vid Knutpunkten och Port Asfalt ('place:enter') och av enheter med stats.repairRate.
   - HOT: Skrotvargarna (påhittade pirater, real:false) i små kantiga farkoster. Dyker upp sällan i yttre
     områden och när lastrummet är fullt (HR.inv.used()), alltid med förvarning. Faror: stenfält i
     ringplanet runt Jupiter och Saturnus, strålning nära svarta hål och neutronstjärnor, solutbrott nära stjärnor.
   - VAPEN: pulskanon med siktstöd (förhåller sikte mot närmaste fiende framför). Tangent X eller håll höger
     musknapp; pekskärm: knappen SKJUT (syns bara när fiender är nära). Flygkontextknappar: "Anropa
     Skrotvargarna" (liten dialog: betala, hänvisa till Asfaltsgillet, bluffa) och "Fly – full fart".
     Egna enheter med firepower eller rollen guard/flagship skjuter synliga strålar mot fienden.
   - UTFALL: vinst = bärgning (HR.inv) + rykte hos Asfaltsgillet. Skrov 0 = nödhopp till jordbana, en
     fjärdedel av lasten (kg) går förlorad. Inget slut på spelet.
   - Fridfullt läge (inga pirater): HR.settings om den finns (nyckel 'peaceful'), annars HR.menu-knapp / egen
     sparning. Aldrig pirater under guiden, sällsynta de första tio minuterna.

   API  HR.combat = { active (bool), kind, start(kind, opts), stop(), hull, shield, hullMax, shieldMax,
                      hostiles() -> [{pos, hp, hpMax, state}], fire(on?), hail(), flee(), damage(n, opts),
                      repair(frac), peaceful(), setPeaceful(b), hazard() -> {kind, level} | null }
        start: 'raiders' (std) | 'flare' | 'debris' | 'radiation'.  opts { warn:false (hoppa över förvarningen),
               n (antal pirater), hardline:true (låter sig inte övertalas) }
   Händelser: 'combat:start' {kind}  'combat:end' {kind, won, outcome:'won'|'hail'|'fled'|'lost'|'stopped'}
              'combat:hit' {target:'player'|'raider', amount, part:'shield'|'hull', source}
              'combat:warn' {kind, seconds}   'combat:lost' {cause}
   Sparat: HR.save 'combat' = { hull, shield, wins, fights, flightT, last, peaceful, told{} }
   Ritanrop: pirat 3 st/farkost (högst 4), skott 1, allierade strålar ≤ 4, stenfält 1, explosion 2 (kort). */
(function () {
  'use strict';
  var HR = window.HR; if (!HR || !HR.THREE) return;
  var THREE = HR.THREE, U = HR.util, LOW = !!HR.lowPower, TAU = Math.PI * 2;
  var FACTION = 'Skrotvargarna', LAWFUL = 'asfaltsgillet';
  function fail(w, e) { try { HR.fail('combat:' + w, e); } catch (x) {} }
  function el(t, a, c) { return HR.ui.el(t, a, c); }
  function say(text, o) { try { HR.say(text, o || {}); } catch (e) {} }
  function toast(text, tone) { try { HR.ui.toast(text, tone); } catch (e) {} }
  function blip(k) { try { if (HR.audio && HR.audio.blip) HR.audio.blip(k); } catch (e) {} }
  function emit(e, p) { try { HR.bus.emit(e, p); } catch (x) {} }

  // ------------------------------------------------------------------ sparat läge
  var SV = HR.save.get('combat', null); if (!SV || typeof SV !== 'object') SV = {};
  SV.wins = SV.wins | 0; SV.fights = SV.fights | 0; SV.flightT = +SV.flightT || 0; SV.told = SV.told || {};
  var saveT = 0, dirty = false;
  function persist() { SV.hull = sys.hull; SV.shield = sys.shield; HR.save.set('combat', SV); dirty = false; }

  // ------------------------------------------------------------------ skeppssystem
  var sys = { hull: 100, shield: 60, hullMax: 100, shieldMax: 60, armor: 1, radK: 1, dmg: 10, regen: 2.2, lastHit: -99, repairRate: 0 };
  function recalcStats() {
    var hm = 100, sm = 60, armor = 1, radK = 1, dmg = 10, rr = 0;
    try {
      var ss = (HR.build && HR.build.shipStats && HR.build.shipStats()) || {};
      hm += (+ss.hull || 0) / 3; sm += (+ss.shield || 0) + (+ss.radShield || 0) * 60;
      radK = 1 - Math.min(0.7, (+ss.radShield || 0) * 0.8);
      dmg += (+ss.firepower || 0) * 0.6;
    } catch (e) {}
    try {
      var ps = HR.fleet && HR.fleet.playerShip && HR.fleet.playerShip();
      if (ps && ps.stats) { hm += Math.min(400, (+ps.stats.hull || 0) / 4); dmg += (+ps.stats.firepower || 0) * 0.8; sm += Math.min(120, (+ps.stats.hull || 0) / 12); }
    } catch (e) {}
    try {
      var L = (HR.units && HR.units.list && HR.units.list()) || [];
      for (var i = 0; i < L.length; i++) { var u = L[i]; if (u && u.alive !== false && u.stats && +u.stats.repairRate > 0) rr += +u.stats.repairRate; }
    } catch (e) {}
    var fh = sys.hullMax ? sys.hull / sys.hullMax : 1, fs = sys.shieldMax ? sys.shield / sys.shieldMax : 1;
    sys.hullMax = Math.round(hm); sys.shieldMax = Math.round(sm); sys.armor = armor; sys.radK = radK; sys.dmg = dmg; sys.repairRate = rr;
    if (!statsInit) { statsInit = true; sys.hull = SV.hull != null ? U.clamp(+SV.hull, 1, sys.hullMax) : sys.hullMax; sys.shield = SV.shield != null ? U.clamp(+SV.shield, 0, sys.shieldMax) : sys.shieldMax; }
    else { sys.hull = U.clamp(fh * sys.hullMax, 0, sys.hullMax); sys.shield = U.clamp(fs * sys.shieldMax, 0, sys.shieldMax); }
  }
  var statsInit = false;

  // ------------------------------------------------------------------ hjälpare: läge i spelet
  function S() { return HR.state; }
  function inTutorial() { try { var c = HR.story && HR.story.current && HR.story.current(); return !!(c && c.kind === 'tutorial'); } catch (e) { return false; } }
  function peaceful() {
    try {
      if (HR.settings && typeof HR.settings.get === 'function') {
        var v = HR.settings.get('peaceful'); if (v == null) v = HR.settings.get('fridfullt'); if (v == null) v = HR.settings.get('combat.peaceful');
        if (v != null) return !!v;
      }
    } catch (e) {}
    return !!SV.peaceful;
  }
  function setPeaceful(b) {
    SV.peaceful = !!b; persist();
    if (b && combat.active && combat.kind === 'raiders') endCombat('stopped', false);
    toast(b ? 'Fridfullt läge på: inga pirater.' : 'Fridfullt läge av: Skrotvargarna kan dyka upp.', 'ok');
  }
  function motion() { try { if (HR.settings && HR.settings.get && HR.settings.get('reduceMotion')) return 0.3; } catch (e) {} return 1; }
  // efterbehandlingens flash ägs av tidslinjen och tonas inte av core: vi lägger vår egen topp ovanpå och
  // tonar själva ner den, men rör den bara så länge ingen annan har skrivit ett högre värde.
  var myFlash = 0, wroteFlash = -1;
  function flashBump(x) { if (x > myFlash) myFlash = Math.min(0.8, x); }
  function flashTick(dt) {
    var p = HR.post && HR.post.params; if (!p) return;
    var cur = p.flash || 0, ours = wroteFlash >= 0 && Math.abs(cur - wroteFlash) < 1e-4;
    if (myFlash > 0.002) {
      if (ours || cur < myFlash) { p.flash = myFlash; wroteFlash = myFlash; } else wroteFlash = -1;
      myFlash *= Math.exp(-5 * dt);
    } else if (wroteFlash >= 0) { if (ours) p.flash = 0; wroteFlash = -1; myFlash = 0; }
  }
  function flightOK() { var s = S(); return s.started && s.mode === 'flight' && s.control && !s.modal; }
  var V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3(), V4 = new THREE.Vector3(), Q1 = new THREE.Quaternion(), M1 = new THREE.Matrix4();
  var ZF = new THREE.Vector3(0, 0, -1), YUP = new THREE.Vector3(0, 1, 0), C1 = new THREE.Color();

  // ------------------------------------------------------------------ CSS + HUD
  var css = [
    '.combat-hud{position:fixed;z-index:6;top:calc(10px + var(--sat));left:50%;transform:translateX(-50%);width:232px;padding:6px 9px 7px;border-radius:10px;',
    ' background:var(--glass);border:1px solid var(--line);font:600 10px/1 var(--f-mono);letter-spacing:.08em;color:var(--dim);pointer-events:auto;',
    ' transition:opacity .5s, border-color .3s;opacity:0}',
    '.combat-hud.combat-on{opacity:1}',
    '.combat-hud.combat-hot{border-color:var(--warn);box-shadow:0 0 14px rgba(255,107,94,.25)}',
    '.combat-row{display:flex;align-items:center;gap:6px;height:13px}',
    '.combat-row+.combat-row{margin-top:3px}',
    '.combat-lbl{width:44px;flex:none}',
    '.combat-bar{flex:1;height:6px;border-radius:3px;background:rgba(255,255,255,.08);overflow:hidden;position:relative}',
    '.combat-bar i{position:absolute;left:0;top:0;bottom:0;width:100%;transform-origin:0 50%;border-radius:3px;transition:transform .2s}',
    '.combat-sh i{background:linear-gradient(90deg,#3d8cff,#7fd6ff)}',
    '.combat-hu i{background:linear-gradient(90deg,#ff7a3a,#ffb347)}',
    '.combat-hu.combat-low i{background:linear-gradient(90deg,#ff3b2f,#ff6b5e)}',
    '.combat-val{width:28px;text-align:right;color:var(--text);flex:none}',
    '.combat-alert{margin-top:5px;color:var(--warn);font:700 10px/1.25 var(--f-display);letter-spacing:.1em;text-transform:uppercase;display:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.combat-alert.combat-show{display:block}',
    '.combat-alert.combat-rad{color:#c8ff5a}',
    '.combat-alert.combat-sun{color:#ffb347}',
    '.combat-keys{margin-top:4px;color:var(--dim);font:500 9px/1.2 var(--f-mono);display:none}',
    '.combat-keys.combat-show{display:block}',
    'body.touch .combat-keys{display:none!important}',
    '.combat-hud.combat-narrow{left:auto;right:calc(10px + var(--sar));transform:none;width:150px;padding:5px 7px 6px}',
    '.combat-hud.combat-narrow .combat-lbl{width:38px;font-size:9px}',
    'body.walk .combat-hud{display:none}',
    '#combatFire{right:calc(178px + var(--sar));bottom:calc(22px + var(--sab));width:70px;height:70px;font-size:11px;border-color:rgba(255,107,94,.85);color:#ffd9d4;background:rgba(60,10,8,.45)}',
    '@media (max-height:500px) and (orientation:landscape){#combatFire{right:calc(108px + var(--sar));bottom:calc(96px + var(--sab));width:64px;height:64px}}',
    '#combatFire.on{background:rgba(255,107,94,.75);color:#1a0604}',
    'body.touch #combatFire:not(.combat-show){display:none}',
    'body.walk #combatFire{display:none!important}',
    '.combat-hit{position:fixed;inset:0;pointer-events:none;opacity:0;transition:opacity .45s ease-out;z-index:2}',
    '.combat-mk{position:absolute;left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;pointer-events:none;display:none;will-change:transform}',
    '.combat-mk b{position:absolute;inset:0;border:1.5px solid rgba(255,107,94,.9);border-radius:4px;clip-path:polygon(0 0,32% 0,32% 12%,12% 12%,12% 32%,0 32%,0 68%,12% 68%,12% 88%,32% 88%,32% 100%,68% 100%,68% 88%,88% 88%,88% 68%,100% 68%,100% 32%,88% 32%,88% 12%,68% 12%,68% 0,100% 0,100% 100%,0 100%)}',
    '.combat-mk.combat-tg b{border-color:#fff;box-shadow:0 0 8px rgba(255,107,94,.8)}',
    '.combat-mk em{position:absolute;left:3px;right:3px;bottom:-7px;height:3px;background:rgba(255,255,255,.12);border-radius:2px;overflow:hidden}',
    '.combat-mk em i{position:absolute;left:0;top:0;bottom:0;width:100%;background:#ff6b5e;transform-origin:0 50%}',
    '.combat-mk span{position:absolute;left:50%;top:-15px;transform:translateX(-50%);font:600 9px/1 var(--f-mono);color:#ffb3aa;white-space:nowrap;letter-spacing:.06em}',
    '.combat-mk.combat-off b{border-radius:50%;clip-path:none;border-width:2px;transform:scale(.6)}',
    '.combat-mk.combat-off span{top:auto;bottom:-16px}',
    '.combat-pip{position:absolute;left:0;top:0;width:12px;height:12px;margin:-6px 0 0 -6px;border:1.5px solid #ffd9a0;border-radius:50%;display:none;pointer-events:none;will-change:transform}',
    '.combat-pip::after{content:"";position:absolute;left:50%;top:50%;width:2px;height:2px;margin:-1px;background:#fff}',
    '.combat-hail p{margin:0 0 10px;line-height:1.45}',
    '.combat-hail .combat-opts{display:flex;flex-direction:column;gap:8px}',
    '.combat-hail .btn{text-align:left;min-height:44px}',
    '.combat-hail .combat-who{font:700 11px/1 var(--f-display);letter-spacing:.14em;color:var(--warn);margin-bottom:6px;text-transform:uppercase}',
    '.combat-hail .tag{margin-left:6px}'
  ].join('\n');

  var ui = { hud: null, sh: null, hu: null, shv: null, huv: null, huRow: null, alert: null, keys: null, fire: null, hit: null, mks: [], pip: null, lay: 0, txt: '' };
  function buildUI() {
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    var shBar = el('i'), huBar = el('i');
    ui.shv = el('span', { class: 'combat-val', text: '60' }); ui.huv = el('span', { class: 'combat-val', text: '100' });
    var r1 = el('div', { class: 'combat-row' }, [el('span', { class: 'combat-lbl', text: 'SKÖLD' }), el('div', { class: 'combat-bar combat-sh' }, [shBar]), ui.shv]);
    ui.huRow = el('div', { class: 'combat-bar combat-hu' }, [huBar]);
    var r2 = el('div', { class: 'combat-row' }, [el('span', { class: 'combat-lbl', text: 'SKROV' }), ui.huRow, ui.huv]);
    ui.alert = el('div', { class: 'combat-alert' }); ui.keys = el('div', { class: 'combat-keys', text: 'X / högerklick: skjut · Shift: fly' });
    ui.hud = el('div', { class: 'combat-hud' }, [r1, r2, ui.alert, ui.keys]);
    ui.sh = shBar; ui.hu = huBar;
    HR.ui.help(ui.hud, 'Skeppets sköld (blå) och skrov (orange). Skölden laddar själv; skrovet lagas vid Knutpunkten, i Port Asfalt eller av reparationsdrönare.');
    document.body.appendChild(ui.hud);
    // träffblink över hela skärmen
    ui.hit = el('div', { class: 'combat-hit' }); HR.ui.fx.appendChild(ui.hit);
    // markörer på fienderna
    var host = HR.ui.fx;
    for (var i = 0; i < 4; i++) {
      var hp = el('i'), lab = el('span', { text: 'SKROTVARG' }), mk = el('div', { class: 'combat-mk' }, [el('b'), el('em', null, [hp]), lab]);
      mk._hp = hp; mk._lab = lab; mk._k = ''; host.appendChild(mk); ui.mks.push(mk);
    }
    ui.pip = el('div', { class: 'combat-pip' }); host.appendChild(ui.pip);
    // SKJUT-knappen (pekskärm)
    ui.fire = el('div', { class: 'tbtn', id: 'combatFire', text: 'SKJUT' });
    HR.ui.help(ui.fire, 'Håll in för att skjuta med pulskanonen. Siktet hjälper till mot närmaste fiende framför dig.');
    ui.fire.addEventListener('pointerdown', function (e) { e.preventDefault(); input.btn = true; ui.fire.classList.add('on'); try { ui.fire.setPointerCapture(e.pointerId); } catch (x) {} });
    var up = function () { input.btn = false; ui.fire.classList.remove('on'); };
    ui.fire.addEventListener('pointerup', up); ui.fire.addEventListener('pointercancel', up); ui.fire.addEventListener('lostpointercapture', up);
    (HR.ui.touch || document.body).appendChild(ui.fire);
  }
  var layT = 0;
  function layoutHUD() {
    if (!ui.hud) return;
    var w = window.innerWidth, narrow = HR.isTouch || w < 980;
    ui.hud.classList.toggle('combat-narrow', narrow);
    if (narrow) {
      var d = document.getElementById('dock'), s = document.getElementById('status'), top = 60;
      try {
        var rd = d && d.getBoundingClientRect(), rs = s && s.getBoundingClientRect();
        top = Math.max(rd ? rd.bottom : 0, rs && rs.right > w - 170 ? rs.bottom : 0) + 6;
      } catch (e) {}
      ui.hud.style.top = Math.round(top) + 'px';
    } else ui.hud.style.top = '';
  }
  var hudShowT = 8, lastShTxt = '', lastHuTxt = '';
  function updateHUD(dt) {
    if (!ui.hud) return;
    layT -= dt; if (layT <= 0) { layT = 1; layoutHUD(); }
    var hostiles = combat.active && combat.kind === 'raiders';
    var hz = hazard.kind && hazard.level > 0.02;
    var hurt = sys.hull < sys.hullMax - 0.5 || sys.shield < sys.shieldMax - 0.5;
    if (hostiles || hz || combat.warnT > 0 || flare.warnT > 0 || hurt) hudShowT = 6;
    var show = S().started && S().mode === 'flight' && hudShowT > 0;
    ui.hud.classList.toggle('combat-on', show);
    var fs = sys.shieldMax ? sys.shield / sys.shieldMax : 0, fh = sys.hullMax ? sys.hull / sys.hullMax : 0;
    ui.sh.style.transform = 'scaleX(' + fs.toFixed(3) + ')'; ui.hu.style.transform = 'scaleX(' + fh.toFixed(3) + ')';
    var a = String(Math.round(sys.shield)), b = String(Math.round(sys.hull));
    if (a !== lastShTxt) { ui.shv.textContent = a; lastShTxt = a; }
    if (b !== lastHuTxt) { ui.huv.textContent = b; lastHuTxt = b; }
    ui.huRow.classList.toggle('combat-low', fh < 0.3);
    var txt = '', cls = '';
    if (combat.warnT > 0) txt = 'Kontakt om ' + Math.ceil(combat.warnT) + ' s · ' + FACTION;
    else if (hostiles) { var n = aliveCount(); txt = n ? FACTION + ' · ' + n : ''; }
    else if (flare.warnT > 0) { txt = 'Solutbrott om ' + Math.ceil(flare.warnT) + ' s'; cls = 'combat-sun'; }
    else if (flare.t > 0) { txt = 'Solutbrott · flyg bort'; cls = 'combat-sun'; }
    else if (hazard.kind === 'radiation' && hazard.level > 0.02) { txt = 'Strålning ' + Math.round(hazard.level * 100) + ' %'; cls = 'combat-rad'; }
    else if (hazard.kind === 'debris' && hazard.level > 0.02) { txt = 'Stenfält · sakta ner'; cls = 'combat-sun'; }
    if (txt + cls !== ui.txt) { ui.txt = txt + cls; ui.alert.textContent = txt; ui.alert.className = 'combat-alert' + (txt ? ' combat-show' : '') + (cls ? ' ' + cls : ''); }
    ui.hud.classList.toggle('combat-hot', !!(hostiles || combat.warnT > 0));
    ui.keys.classList.toggle('combat-show', !!hostiles);
    var near = hostiles && S().mode === 'flight' && nearestDist() < 700;
    ui.fire.classList.toggle('combat-show', near);
    if (!near && input.btn) { input.btn = false; ui.fire.classList.remove('on'); }
  }
  var hitTimer = 0;
  function hitFlash(kind, sx, sy, strength) {
    if (!ui.hit) return;
    var col = kind === 'shield' ? '80,170,255' : kind === 'rad' ? '170,255,80' : kind === 'sun' ? '255,170,70' : '255,90,60';
    var x = sx == null ? 50 : U.clamp(sx, 0, 100), y = sy == null ? 50 : U.clamp(sy, 0, 100);
    ui.hit.style.transition = 'none';
    ui.hit.style.background = 'radial-gradient(ellipse at ' + (100 - x).toFixed(0) + '% ' + (100 - y).toFixed(0) + '%, rgba(0,0,0,0) 45%, rgba(' + col + ',' + (0.25 + 0.45 * strength).toFixed(2) + ') 100%)';
    ui.hit.style.opacity = '1'; hitTimer = 0.06;
  }

  // ------------------------------------------------------------------ inmatning
  var input = { key: false, mouse: false, btn: false, script: 0 };
  function initInput() {
    window.addEventListener('keydown', function (e) {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.code === 'KeyX') input.key = true;
    });
    window.addEventListener('keyup', function (e) { if (e.code === 'KeyX') input.key = false; });
    window.addEventListener('blur', function () { input.key = input.mouse = input.btn = false; });
    var cv = HR.canvas || (HR.renderer && HR.renderer.domElement);
    if (cv) {
      cv.addEventListener('pointerdown', function (e) { if (e.pointerType === 'mouse' && e.button === 2) input.mouse = true; });
      var up = function (e) { if (e.pointerType === 'mouse' && (e.button === 2 || e.type === 'pointercancel')) input.mouse = false; };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      window.addEventListener('pointerup', function (e) { if (e.button === 2) input.mouse = false; });
    }
  }
  function firing() { return input.key || input.mouse || input.btn || input.script > 0; }

  // ------------------------------------------------------------------ grafik: pirater
  var root = null, raiderGeo = null, raiderLightGeo = null, matHull = null, matLight = null;
  function buildRaiderGeo() {
    var parts = [], lights = [];
    function P(g, pos, rot, sc) { parts.push({ geometry: g, position: pos, rotation: rot || [0, 0, 0], scale: sc || [1, 1, 1] }); }
    function L(g, pos, rot, sc) { lights.push({ geometry: g, position: pos, rotation: rot || [0, 0, 0], scale: sc || [1, 1, 1] }); }
    var oct = new THREE.OctahedronGeometry(1, 0), box = new THREE.BoxGeometry(1, 1, 1);
    P(oct, [0, 0, -0.2], [0, 0, 0], [0.85, 0.5, 2.3]);                  // kantig kropp
    P(box, [0.42, -0.12, -2.25], [0, 0.1, 0], [0.18, 0.2, 1.5]);         // käkar framåt
    P(box, [-0.42, -0.12, -2.25], [0, -0.1, 0], [0.18, 0.2, 1.5]);
    P(box, [1.35, -0.06, 0.55], [0, 0.38, -0.22], [2.4, 0.08, 1.0]);     // svepta vingar
    P(box, [-1.35, -0.06, 0.55], [0, -0.38, 0.22], [2.4, 0.08, 1.0]);
    P(box, [1.05, 0.08, 0.3], [0.1, 0.5, -0.15], [0.8, 0.12, 0.6]);      // hopsvetsad lappplåt
    P(box, [0, 0.5, 1.2], [-0.45, 0, 0], [0.08, 0.85, 1.0]);             // fena
    P(box, [0.75, -0.42, 1.3], [0.2, 0, 0.6], [0.06, 0.6, 0.7]);         // sned undre fena
    P(box, [0, -0.02, 1.85], [0, 0, 0], [1.05, 0.48, 0.6]);              // motorblock
    L(box, [0, 0.2, -1.45], [0.25, 0, 0], [0.62, 0.09, 0.06]);           // röd ögonspringa
    L(box, [1.3, 0.0, 0.3], [0, 0.38, -0.22], [1.9, 0.05, 0.06]);        // varselränder längs vingarnas framkant
    L(box, [-1.3, 0.0, 0.3], [0, -0.38, 0.22], [1.9, 0.05, 0.06]);
    L(box, [0, -0.02, 2.17], [0, 0, 0], [0.82, 0.3, 0.04]);              // motormunstycke
    L(box, [2.48, -0.32, 0.95], [0, 0, 0], [0.28, 0.1, 0.28]);           // vingspetsar
    L(box, [-2.48, -0.32, 0.95], [0, 0, 0], [0.28, 0.1, 0.28]);
    if (HR.fx && HR.fx.geo && HR.fx.geo.merge) { raiderGeo = HR.fx.geo.merge(parts); raiderLightGeo = HR.fx.geo.merge(lights); }
    else { raiderGeo = new THREE.BoxGeometry(1.6, 0.6, 4.4); raiderLightGeo = new THREE.BoxGeometry(0.8, 0.3, 0.1); raiderLightGeo.translate(0, 0, 2.2); }
    oct.dispose(); box.dispose();
    raiderGeo.computeBoundingSphere(); raiderLightGeo.computeBoundingSphere();
    matHull = (HR.fx && HR.fx.mat && HR.fx.mat.hull) ? HR.fx.mat.hull({ tint: 0x9a8270 }).clone() : new THREE.MeshStandardMaterial({ color: 0x8a7464, metalness: 0.6, roughness: 0.5 });
    if (matHull.emissive) matHull.emissive.setRGB(0.16, 0.11, 0.08);   // lite egenglöd: syns även i motljus
    matLight = (HR.fx && HR.fx.mat && HR.fx.mat.emissive) ? HR.fx.mat.emissive({ color: 0xff3a1c, power: 2 }) : new THREE.MeshBasicMaterial({ color: 0xff4a2a });
  }
  function makeRaiderBody() {
    var g = new THREE.Group();
    var hullMesh = new THREE.Mesh(raiderGeo, matHull), lightMesh = new THREE.Mesh(raiderLightGeo, matLight);
    g.add(hullMesh); g.add(lightMesh);
    var glow = HR.fx && HR.fx.glow ? HR.fx.glow({ color: 0xff7a3a, size: 2.6, opacity: 0.95 }) : null;
    if (glow) { glow.position.set(0, 0, 2.45); g.add(glow); }
    g.scale.setScalar(1.15);
    return { group: g, glow: glow };
  }

  // ------------------------------------------------------------------ skott (en InstancedMesh)
  var NB = 48, bolts = [], boltMesh = null, boltMat = null, DUMMY = new THREE.Object3D();
  var COL_P = new THREE.Color(2.2, 1.4, 0.45), COL_E = new THREE.Color(2.4, 0.42, 0.28);
  function buildBolts() {
    var g = new THREE.CylinderGeometry(0.2, 0.2, 1, 6, 1, false);
    boltMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    boltMesh = new THREE.InstancedMesh(g, boltMat, NB); boltMesh.frustumCulled = false; boltMesh.count = 0;
    for (var i = 0; i < NB; i++) { bolts.push({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, enemy: false, dmg: 0, len: 5 }); boltMesh.setColorAt(i, COL_P); }
    root.add(boltMesh);
  }
  function spawnBolt(pos, vel, enemy, dmg) {
    for (var i = 0; i < NB; i++) { var b = bolts[i]; if (b.on) continue; b.on = true; b.p.copy(pos); b.v.copy(vel); b.life = enemy ? 1.6 : 1.0; b.enemy = enemy; b.dmg = dmg; b.len = enemy ? 4 : 6; return b; }
    return null;
  }
  var segA = new THREE.Vector3(), segD = new THREE.Vector3();
  function segHit(p0, d, c, r) {   // segment p0 -> p0 + d mot sfär (c, r)
    segA.copy(c).sub(p0); var L2 = d.lengthSq(), t = L2 > 1e-9 ? U.clamp(segA.dot(d) / L2, 0, 1) : 0;
    V4.copy(d).multiplyScalar(t).add(p0); return V4.distanceToSquared(c) <= r * r;
  }
  function updateBolts(dt) {
    var n = 0, P = HR.player;
    for (var i = 0; i < NB; i++) {
      var b = bolts[i]; if (!b.on) continue;
      b.life -= dt; if (b.life <= 0) { b.on = false; continue; }
      segD.copy(b.v).multiplyScalar(dt);
      if (b.enemy) {
        if (S().mode === 'flight' && segHit(b.p, segD, P.position, 2.8)) { b.on = false; V1.copy(b.p).sub(P.position); damage(b.dmg, { dir: V1, source: 'raider' }); continue; }
      } else {
        var hit = null;
        for (var j = 0; j < raiders.length; j++) { var r = raiders[j]; if (r.state === 'dead' || r.state === 'gone') continue; if (segHit(b.p, segD, r.pos, 3.2)) { hit = r; break; } }
        if (hit) { b.on = false; hitRaider(hit, b.dmg, 'player'); continue; }
      }
      b.p.add(segD);
      DUMMY.position.copy(b.p); V1.copy(b.v).normalize(); DUMMY.quaternion.setFromUnitVectors(YUP, V1); DUMMY.scale.set(b.enemy ? 1.2 : 1, b.len, b.enemy ? 1.2 : 1); DUMMY.updateMatrix();
      boltMesh.setMatrixAt(n, DUMMY.matrix); boltMesh.setColorAt(n, b.enemy ? COL_E : COL_P); n++;
    }
    boltMesh.count = n; boltMesh.instanceMatrix.needsUpdate = true; if (boltMesh.instanceColor) boltMesh.instanceColor.needsUpdate = true;
  }

  // ------------------------------------------------------------------ explosioner och bärgning
  var booms = [], loot = [];
  var BOOM_VS = 'attribute vec4 aS; uniform float uAge; varying float vA; varying vec3 vC;\n' +
    'void main(){ float k = clamp(uAge / (0.6 + aS.w), 0.0, 1.0); vec3 p = position * (1.0 - pow(1.0 - k, 3.0)) * (6.0 + 10.0 * aS.x); vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;' +
    ' gl_PointSize = clamp((0.25 + aS.y * 0.5) * (1.0 - k * 0.7) * 380.0 / max(1.0, -mv.z), 1.5, 16.0); vA = 1.0 - k; vC = mix(vec3(1.8, 1.5, 1.0), vec3(1.4, 0.45, 0.15), smoothstep(0.0, 0.5, k + aS.z * 0.3)); }';
  var BOOM_FS = 'varying float vA; varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(vC * a * vA, 1.0); }';
  function spawnBoom(pos, vel, big) {
    var n = big ? (LOW ? 60 : 110) : 24, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), s = new Float32Array(n * 4), rnd = U.rng((Math.random() * 1e9) | 0);
    for (var i = 0; i < n; i++) { var z = rnd() * 2 - 1, a = rnd() * TAU, q = Math.sqrt(1 - z * z); p[i * 3] = q * Math.cos(a); p[i * 3 + 1] = z; p[i * 3 + 2] = q * Math.sin(a); s[i * 4] = rnd() * (big ? 1 : 0.25); s[i * 4 + 1] = rnd(); s[i * 4 + 2] = rnd(); s[i * 4 + 3] = rnd() * 0.8; }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 4));
    var m = new THREE.ShaderMaterial({ vertexShader: BOOM_VS, fragmentShader: BOOM_FS, uniforms: { uAge: { value: 0 } }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    var pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.position.copy(pos); root.add(pts);
    var glow = HR.fx && HR.fx.glow ? HR.fx.glow({ color: big ? 0xffc078 : 0xffe0b0, size: 1, opacity: 1 }) : null;
    if (glow) { glow.position.copy(pos); root.add(glow); }
    booms.push({ pts: pts, g: g, m: m, glow: glow, vel: vel.clone(), age: 0, life: big ? 1.8 : 0.7, big: big });
  }
  function updateBooms(dt) {
    for (var i = booms.length - 1; i >= 0; i--) {
      var b = booms[i]; b.age += dt; b.m.uniforms.uAge.value = b.age;
      b.pts.position.addScaledVector(b.vel, dt);
      if (b.glow) { b.glow.position.copy(b.pts.position); var k = b.age / (b.big ? 0.7 : 0.3); b.glow.scale.setScalar((b.big ? 18 : 5) * Math.min(1, k * 2) + 1); b.glow.material.opacity = Math.max(0, 1 - k); }
      if (b.age > b.life) { root.remove(b.pts); b.g.dispose(); b.m.dispose(); if (b.glow) { root.remove(b.glow); b.glow.material.dispose(); } booms.splice(i, 1); }
    }
    for (var j = loot.length - 1; j >= 0; j--) {
      var l = loot[j]; l.t += dt;
      var k2 = U.clamp((l.t - 0.5) / 1.1, 0, 1), P = HR.player.position;
      l.p.addScaledVector(l.v, dt); l.v.multiplyScalar(Math.exp(-2 * dt)); l.v.addScaledVector(HR.player.velocity, 1 - Math.exp(-3 * dt));
      V1.copy(l.p).lerp(P, k2 * k2); l.s.position.copy(V1); l.s.material.opacity = 0.9 * (1 - k2 * 0.6);
      if (k2 >= 1) { root.remove(l.s); l.s.material.dispose(); loot.splice(j, 1); if (l.give) l.give(); }
    }
  }

  // ------------------------------------------------------------------ pirater (logik)
  var raiders = [];
  var combat = { active: false, kind: null, warnT: 0, t: 0, hardline: false, n: 0, outcomeSaid: false, hailTried: false, lastFire: 0, side: 1, fleeT: 0, target: null, lead: new THREE.Vector3(), leadOk: false, noAlly: 0 };
  function difficulty() { var sc = +S().score || 0; return U.clamp(sc / 5000, 0, 1) * 0.7 + Math.min(0.3, SV.wins * 0.03); }
  function aliveCount() { var n = 0; for (var i = 0; i < raiders.length; i++) if (raiders[i].state !== 'dead' && raiders[i].state !== 'gone' && raiders[i].state !== 'leave') n++; return n; }
  function nearestDist() { var d = 1e9, P = HR.player.position; for (var i = 0; i < raiders.length; i++) { var r = raiders[i]; if (r.state === 'dead' || r.state === 'gone') continue; d = Math.min(d, r.pos.distanceTo(P)); } return d; }
  function spawnRaiders(n) {
    var d = difficulty(), P = HR.player, rnd = Math.random;
    V2.set(rnd() - 0.5, (rnd() - 0.5) * 0.4, -1).normalize().applyQuaternion(P.quaternion);   // framifrån så att de syns komma
    for (var i = 0; i < n; i++) {
      var b = makeRaiderBody(), r = {
        body: b, group: b.group, pos: new THREE.Vector3(), vel: new THREE.Vector3(), q: new THREE.Quaternion(), state: 'in', st: 0,
        hp: Math.round(28 + 34 * d), hpMax: 0, cd: 1.5 + rnd() * 1.5, seed: rnd() * 100, aim: new THREE.Vector3(), flash: 0, id: i
      };
      r.hpMax = r.hp;
      V1.set((rnd() - 0.5) * 60, (rnd() - 0.5) * 30, (rnd() - 0.5) * 60);
      r.pos.copy(P.position).addScaledVector(V2, 520 + i * 25).add(V1);
      r.vel.copy(P.velocity);
      M1.lookAt(r.pos, P.position, YUP); r.q.setFromRotationMatrix(M1); r.group.quaternion.copy(r.q);
      r.group.position.copy(r.pos); root.add(r.group);
      raiders.push(r);
    }
  }
  function clearRaiders() {
    for (var i = 0; i < raiders.length; i++) { var r = raiders[i]; if (r.group.parent) r.group.parent.remove(r.group); if (r.body.glow) r.body.glow.material.dispose(); }
    raiders.length = 0;
  }
  var tmpHit = new THREE.Vector3();
  function hitRaider(r, dmg, src) {
    if (r.state === 'dead' || r.state === 'gone') return;
    r.hp -= dmg; r.flash = 0.15; if (r.state === 'run' || r.state === 'in') { r.state = 'break'; r.st = 0.6 + Math.random() * 0.8; }
    emit('combat:hit', { target: 'raider', amount: dmg, part: 'hull', source: src || 'player' });
    if (HR.fx && HR.fx.sparks && Math.random() < 0.7) {
      try { tmpHit.copy(r.pos); var sp = HR.fx.sparks(null, { count: 10, color: 0xffb060, speed: 2.5, life: 0.5 }); sp.object.position.set((Math.random() - 0.5) * 1.5, 0.4, (Math.random() - 0.5) * 2); r.group.add(sp.object); } catch (e) {}
    }
    if (r.hp <= 0) killRaider(r);
  }
  function killRaider(r) {
    r.state = 'dead'; r.group.visible = false; if (r.group.parent) r.group.parent.remove(r.group);
    spawnBoom(r.pos, r.vel, true); blip('ok');
    var P = HR.player.position, dd = r.pos.distanceTo(P);
    try { var pp = HR.post.params; pp.shake = Math.max(pp.shake, motion() * U.clamp(40 / Math.max(10, dd), 0, 1.2)); if (dd < 70) flashBump(0.1 * (1 - dd / 70)); } catch (e) {}
    // bärgning: tre glödande lådor som dras in till lastrummet
    var res = salvageFor(), parts = 3;
    for (var i = 0; i < parts; i++) {
      var s = HR.fx && HR.fx.glow ? HR.fx.glow({ color: 0x5cffc8, size: 1.6, opacity: 0.9 }) : null; if (!s) break;
      s.position.copy(r.pos); root.add(s);
      loot.push({ s: s, p: r.pos.clone(), v: V1.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(14).add(r.vel).clone(), t: 0, give: i === 0 ? function () { giveSalvage(res); } : null });
    }
    if (!s) giveSalvage(res);
    if (aliveCount() === 0) endCombat('won', true);
  }
  function salvageFor() {
    var rnd = Math.random, d = difficulty(), o = { 'iron-nickel': 8 + Math.round(rnd() * 10), 'titanium': 2 + Math.round(rnd() * 4 * (1 + d)), 'copper': 2 + Math.round(rnd() * 4), credits: 30 + Math.round(rnd() * 50 * (1 + d)) };
    if (rnd() < 0.12 + d * 0.15) o['data-core'] = 1;
    return o;
  }
  function giveSalvage(o) {
    if (!HR.inv || !HR.inv.add) return;
    var bits = [];
    for (var k in o) { try { HR.inv.add(k, o[k], { silent: true }); bits.push(o[k] + ' ' + (HR.inv.name ? HR.inv.name(k) : k).toLowerCase()); } catch (e) {} }
    toast('Bärgat: ' + bits.join(', '), 'ok');
  }

  var desired = new THREE.Vector3(), rel = new THREE.Vector3(), fwdR = new THREE.Vector3();
  function updateRaiders(dt, t) {
    var P = HR.player, d = difficulty(), maxSp = 320 + d * 40, accel = 1.7;
    for (var i = 0; i < raiders.length; i++) {
      var r = raiders[i]; if (r.state === 'dead' || r.state === 'gone') continue;
      rel.copy(P.position).sub(r.pos); var dist = rel.length();
      r.st -= dt; r.cd -= dt;
      if (r.state === 'in') {
        desired.copy(rel).multiplyScalar(1 / Math.max(1, dist)).multiplyScalar(260).add(P.velocity);
        if (dist < 160) { r.state = 'run'; r.st = 3 + Math.random() * 2; }
      } else if (r.state === 'run') {
        // anfallsvåg: mot en punkt strax vid sidan av spelaren, skjuter när nosen pekar rätt
        V1.set(Math.sin(r.seed + t * 0.7) * 14, Math.cos(r.seed * 1.7 + t * 0.5) * 8, 0).applyQuaternion(P.quaternion);
        desired.copy(rel).add(V1); var dl = desired.length();
        desired.multiplyScalar((dist > 60 ? 150 : 90) / Math.max(1, dl)).add(P.velocity);
        if (dist < 26 || r.st <= 0) { r.state = 'break'; r.st = 1.4 + Math.random() * 1.2; r.aim.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(); }
      } else if (r.state === 'break') {
        // bryt av: svep ut åt sidan och vänd tillbaka
        desired.copy(r.aim).multiplyScalar(130).addScaledVector(rel, -0.3 / Math.max(1, dist) * 100).add(P.velocity);
        if (r.st <= 0) { r.state = dist > 260 ? 'in' : 'run'; r.st = 3 + Math.random() * 2; }
      } else if (r.state === 'hold') {
        desired.copy(P.velocity);
      } else if (r.state === 'leave') {
        desired.copy(rel).multiplyScalar(-1 / Math.max(1, dist)).multiplyScalar(420).add(P.velocity);
        if (r.st <= 0) { r.state = 'gone'; if (r.group.parent) r.group.parent.remove(r.group); continue; }
      }
      var sp = desired.length(); if (sp > maxSp) desired.multiplyScalar(maxSp / sp);
      r.vel.x = U.damp(r.vel.x, desired.x, accel, dt); r.vel.y = U.damp(r.vel.y, desired.y, accel, dt); r.vel.z = U.damp(r.vel.z, desired.z, accel, dt);
      r.pos.addScaledVector(r.vel, dt);
      // nosen följer den relativa rörelsen (läsbart för spelaren), i anfall mot spelaren
      if (r.state === 'run' && dist < 240) V2.copy(P.position); else V2.copy(r.vel).sub(P.velocity).normalize().multiplyScalar(10).add(r.pos);
      if (V2.distanceToSquared(r.pos) > 0.01) { M1.lookAt(r.pos, V2, YUP); Q1.setFromRotationMatrix(M1); r.q.slerp(Q1, 1 - Math.exp(-4 * dt)); }
      r.group.position.copy(r.pos); r.group.quaternion.copy(r.q);
      if (r.body.glow) r.body.glow.material.opacity = 0.75 + 0.25 * Math.sin(t * 30 + r.seed);
      // eld: bara i anfall, inom räckhåll, med nosen mot spelaren
      if (r.state === 'run' && r.cd <= 0 && dist < 230 && S().mode === 'flight') {
        fwdR.copy(ZF).applyQuaternion(r.q);
        if (fwdR.dot(rel) / Math.max(1, dist) > 0.96) {
          r.cd = (1.25 - d * 0.45) * (0.8 + Math.random() * 0.5);
          V3.copy(r.vel).sub(P.velocity); V1.copy(rel).addScaledVector(V3, -dist / 460 * 0.6).normalize();   // halvt förhåll: går att väja
          V1.x += (Math.random() - 0.5) * 0.04; V1.y += (Math.random() - 0.5) * 0.04; V1.normalize();
          V3.copy(V1).multiplyScalar(460).add(r.vel); V2.copy(r.pos).addScaledVector(fwdR, 3);
          spawnBolt(V2, V3, true, Math.round(6 + 6 * d));
        }
      }
    }
  }

  // ------------------------------------------------------------------ spelarens kanon
  var aimDir = new THREE.Vector3(), muzzle = new THREE.Vector3(), camR = new THREE.Vector3(), camU = new THREE.Vector3();
  var BOLT_SP = 1100;
  function pickTarget() {
    var P = HR.player, best = null, bs = HR.isTouch ? 0.86 : 0.91;   // cos ca 30° / 24°
    for (var i = 0; i < raiders.length; i++) {
      var r = raiders[i]; if (r.state === 'dead' || r.state === 'gone') continue;
      V1.copy(r.pos).sub(P.position); var dist = V1.length(); if (dist > 900) continue;
      var c = V1.dot(P.forward) / Math.max(1, dist); if (c > bs) { bs = c; best = r; }
    }
    return best;
  }
  function leadFor(r, out) {
    var P = HR.player; rel.copy(r.pos).sub(P.position); V3.copy(r.vel).sub(P.velocity);
    var a = V3.lengthSq() - BOLT_SP * BOLT_SP, b = 2 * rel.dot(V3), c = rel.lengthSq(), tt = 0;
    var disc = b * b - 4 * a * c;
    if (disc >= 0 && Math.abs(a) > 1e-6) { var s = Math.sqrt(disc), t1 = (-b - s) / (2 * a), t2 = (-b + s) / (2 * a); tt = Math.max(t1, t2); if (tt < 0) tt = Math.min(t1, t2); }
    if (!(tt > 0)) tt = rel.length() / BOLT_SP;
    out.copy(r.pos).addScaledVector(V3, tt); return out;
  }
  function updateGun(dt, t) {
    var P = HR.player;
    combat.target = (combat.active && combat.kind === 'raiders') ? pickTarget() : null;
    combat.leadOk = false;
    if (combat.target) { leadFor(combat.target, combat.lead); combat.leadOk = true; }
    if (input.script > 0) input.script -= dt;
    if (!firing() || !flightOK()) return;
    if (t - combat.lastFire < 0.14) return;
    combat.lastFire = t; combat.side = -combat.side;
    if (combat.leadOk) aimDir.copy(combat.lead).sub(P.position).normalize(); else aimDir.copy(P.forward);
    camR.set(1, 0, 0).applyQuaternion(P.quaternion); camU.set(0, 1, 0).applyQuaternion(P.quaternion);
    muzzle.copy(P.position).addScaledVector(camR, combat.side * 1.1).addScaledVector(camU, -0.7).addScaledVector(P.forward, 2.5);
    V1.copy(aimDir).multiplyScalar(BOLT_SP).add(P.velocity);
    spawnBolt(muzzle, V1, false, sys.dmg);
    try { var pp = HR.post.params; pp.shake = Math.max(pp.shake, 0.06 * motion()); } catch (e) {}
    if (!SV.told.fire) { SV.told.fire = 1; dirty = true; }
  }

  // ------------------------------------------------------------------ egna enheter hjälper till
  var BEAMS = 4, beams = [], allyT = 0, allies = [];
  function buildBeams() {
    if (!HR.fx || !HR.fx.beam) return;
    for (var i = 0; i < BEAMS; i++) { var b = HR.fx.beam({ color: 0x66d9ff, width: 0.7 }); b.object.visible = false; root.add(b.object); beams.push({ fx: b, t: 0, a: new THREE.Vector3(), r: null }); }
  }
  function gatherAllies() {
    allies.length = 0;
    try {
      if (HR.fleet && HR.fleet.ships) {
        var sh = HR.fleet.ships() || [];
        for (var i = 0; i < sh.length; i++) { var s = sh[i], u = s.unit || {}, st = u.stats || {}; if (!s.position || s.visible === false || u.alive === false) continue; if (+st.firepower > 0 || u.role === 'guard' || u.role === 'flagship') allies.push({ pos: s.position, fp: +st.firepower || 4, name: u.name || 'Skepp' }); }
      }
    } catch (e) {}
    try {
      if (HR.drones && HR.drones.visible) {
        var dv = HR.drones.visible() || [];
        for (var j = 0; j < dv.length; j++) {
          var d = dv[j]; if (d.mode !== 'flight' || !d.position) continue;
          var uu = HR.units && HR.units.get ? HR.units.get(d.uid) : null; var st2 = (uu && uu.stats) || {};
          if (+st2.firepower > 0 || (uu && uu.role === 'guard')) allies.push({ pos: d.position, fp: +st2.firepower || 3, name: d.name || 'Drönare' });
        }
      }
    } catch (e) {}
  }
  function updateAllies(dt, t) {
    for (var i = 0; i < beams.length; i++) {
      var b = beams[i]; if (b.t <= 0) continue; b.t -= dt;
      if (!b.r || b.r.state === 'dead' || b.r.state === 'gone' || b.t <= 0) { b.t = 0; b.fx.setPower(0); continue; }
      b.fx.set(b.a, b.r.pos); b.fx.setPower(Math.min(1, b.t * 5));
    }
    allyT -= dt; if (allyT > 0) return; allyT = 0.9 + Math.random() * 0.5;
    gatherAllies(); if (!allies.length) return;
    if (!SV.told.allies) { SV.told.allies = 1; dirty = true; say('Dina egna skepp och vaktenheter besvarar elden. De skjuter bara mot den som anfaller dig.', { tone: 'ok', key: 'combat:allies' }); }
    for (var k = 0; k < allies.length && k < BEAMS; k++) {
      var a = allies[k], best = null, bd = 420 * 420;
      for (var j = 0; j < raiders.length; j++) { var r = raiders[j]; if (r.state === 'dead' || r.state === 'gone' || r.state === 'leave') continue; var dd = r.pos.distanceToSquared(a.pos); if (dd < bd) { bd = dd; best = r; } }
      if (!best || Math.random() < 0.3) continue;
      var bm = beams[k]; bm.a.copy(a.pos); bm.r = best; bm.t = 0.45; bm.fx.set(bm.a, best.pos); bm.fx.setPower(1);
      hitRaider(best, Math.round(3 + a.fp * 0.6), 'ally');
    }
  }

  // ------------------------------------------------------------------ skada på spelaren
  var lostSeq = { t: 0, cause: '' }, projV = new THREE.Vector3();
  function damage(amount, o) {
    o = o || {}; if (!(amount > 0) || lostSeq.t > 0) return;
    var s = Math.min(sys.shield, amount), rest = (amount - s) * sys.armor; sys.shield -= s; sys.hull = Math.max(0, sys.hull - rest);
    sys.lastHit = elapsed; dirty = true; hudShowT = 6;
    var part = rest > 0 ? 'hull' : 'shield';
    emit('combat:hit', { target: 'player', amount: amount, part: part, source: o.source || 'raider' });
    if (!o.quiet) {
      var sx = null, sy = null;
      if (o.dir) { projV.copy(o.dir).applyQuaternion(Q1.copy(HR.player.quaternion).invert()); var L = Math.max(0.001, Math.hypot(projV.x, projV.y)); sx = 50 - projV.x / L * 50 * (projV.z < 0 ? 0.6 : 1); sy = 50 + projV.y / L * 50 * (projV.z < 0 ? 0.6 : 1); }
      hitFlash(o.flash || (part === 'hull' ? 'hull' : 'shield'), sx, sy, part === 'hull' ? 1 : 0.5);
      try { var pp = HR.post.params; pp.shake = Math.max(pp.shake, (part === 'hull' ? 0.9 : 0.35) * motion()); } catch (e) {}
      blip(part === 'hull' ? 'warn' : 'tick');
      if (part === 'hull' && !SV.told.hull) { SV.told.hull = 1; say('Skölden är nere och skrovet tar träffar. Fly med BOOST eller anropa dem – skrovet lagas vid Knutpunkten.', { tone: 'warn', key: 'combat:hull' }); }
    }
    if (sys.hull <= 0) lose(o.source || 'raider');
  }
  function drain(amount, kind, dt) {   // jämn dränering från faror (strålning, utbrott)
    if (!(amount > 0) || lostSeq.t > 0) return;
    var s = Math.min(sys.shield, amount), rest = (amount - s) * sys.armor; sys.shield -= s; sys.hull = Math.max(0, sys.hull - rest);
    sys.lastHit = elapsed; dirty = true;
    drainFx -= dt || 0.016; if (drainFx <= 0) { drainFx = 0.7; hitFlash(kind === 'sun' ? 'sun' : 'rad', 50, 50, rest > 0 ? 0.8 : 0.35); emit('combat:hit', { target: 'player', amount: amount, part: rest > 0 ? 'hull' : 'shield', source: kind }); }
    if (sys.hull <= 0) lose(kind);
  }
  var drainFx = 0;
  function lose(cause) {
    if (lostSeq.t > 0) return;
    lostSeq.t = 1.4; lostSeq.cause = cause;
    say('Skrovet ger vika! Nödhopp till jordbanan – håll i dig.', { tone: 'warn', key: 'combat:lost:' + Math.floor(elapsed), priority: 3 });
    emit('transition', { kind: 'warp', in: true, duration: 1.4, from: 'combat' });
    try { var pp = HR.post.params; pp.shake = Math.max(pp.shake, 1.4 * motion()); } catch (e) {}
    hitFlash('hull', 50, 50, 1);
  }
  function finishLose() {
    var lostKg = 0;
    try {
      var all = HR.inv && HR.inv.all ? HR.inv.all() : {}, res = HR.inv.resources ? HR.inv.resources() : [], unit = {};
      for (var i = 0; i < res.length; i++) unit[res[i].id] = res[i].unit;
      for (var k in all) { if (unit[k] !== 'kg') continue; var n = Math.floor((all[k] || 0) * 0.25); if (n > 0 && HR.inv.take(k, n)) lostKg += n; }
    } catch (e) { fail('loseCargo', e); }
    if (combat.active) endCombat('lost', false);
    try { if (HR.state.mode === 'walk' && HR.leavePlace) HR.leavePlace(); } catch (e) {}
    try {
      var earth = HR.world.get('planet:earth'), P = HR.player;
      var at = earth ? earth.position : V1.set(0, 0, 0), R = earth ? earth.radius : 10;
      V2.copy(at).add(V3.set(0, R * 0.6, R * 3.4)); HR.flyTo(null); HR.teleport(V2);
      M1.lookAt(V2, at, YUP); P.quaternion.setFromRotationMatrix(M1);
    } catch (e) { fail('jump', e); }
    clearHazardFx();
    sys.hull = Math.round(sys.hullMax * 0.35); sys.shield = 0; sys.lastHit = elapsed; dirty = true; persist();
    flashBump(0.6);
    emit('transition', { kind: 'warp', in: false, from: 'combat' });
    emit('combat:lost', { cause: lostSeq.cause });
    say('Nödhoppet tog oss hem till jordbanan. ' + (lostKg > 0 ? 'Vi tappade ' + lostKg + ' kg last på vägen. ' : '') + 'Skrovet håller, men laga det vid Knutpunkten.', { tone: 'warn', key: 'combat:home:' + Math.floor(elapsed), priority: 2 });
  }

  // ------------------------------------------------------------------ strid: start, slut, anrop, flykt
  function startCombat(kind, o) {
    o = o || {}; kind = kind || 'raiders';
    if (kind === 'flare') { startFlare(true); return true; }
    if (kind === 'debris') { forceDebris = 40; return true; }
    if (kind === 'radiation') { forceRad = 30; return true; }
    if (kind !== 'raiders') return false;
    if (combat.active) return false;
    var d = difficulty(), n = o.n || (1 + (Math.random() < 0.35 + d * 0.4 ? 1 : 0) + (d > 0.5 && Math.random() < d - 0.3 ? 1 : 0));
    combat.active = true; combat.kind = 'raiders'; combat.t = 0; combat.n = Math.min(4, n); combat.hardline = o.hardline != null ? !!o.hardline : Math.random() < 0.25 + d * 0.15;
    combat.hailTried = false; combat.fleeT = 0; combat.warnT = o.warn === false ? 0 : 7;
    SV.fights++; SV.last = SV.flightT; dirty = true; hudShowT = 6;
    try { if (HR.flyTo) HR.flyTo(null); } catch (e) {}
    if (combat.warnT > 0) {
      blip('warn');
      emit('combat:warn', { kind: 'raiders', seconds: combat.warnT });
      say(SV.told.raiders ? 'Skrotvargar på väg, ' + combat.n + ' farkost' + (combat.n > 1 ? 'er' : '') + '. Fly, anropa dem eller gör dig redo.' :
        'Varning: ' + combat.n + ' okänd' + (combat.n > 1 ? 'a' : '') + ' farkost' + (combat.n > 1 ? 'er' : '') + ' på väg – Skrotvargarna, ett gäng skrotsamlare som plundrar ensamma fraktare. Påhitt i spelet. Fly med BOOST, anropa dem eller gör dig redo att skjuta.',
        { tone: 'warn', key: 'combat:warn:' + SV.fights, priority: 2 });
      SV.told.raiders = 1;
    } else spawnRaiders(combat.n);
    emit('combat:start', { kind: 'raiders' });
    return true;
  }
  function endCombat(outcome, won) {
    if (!combat.active) return;
    var kind = combat.kind; combat.active = false; combat.kind = null; combat.warnT = 0; combat.target = null; input.script = 0;
    var gone = outcome === 'hail' || outcome === 'fled' || outcome === 'stopped';
    for (var i = 0; i < raiders.length; i++) { var r = raiders[i]; if (r.state !== 'dead' && r.state !== 'gone') { if (gone && outcome !== 'stopped') { r.state = 'leave'; r.st = 4; } else { r.state = 'gone'; if (r.group.parent) r.group.parent.remove(r.group); } } }
    for (var j = 0; j < NB; j++) if (bolts[j].enemy) bolts[j].on = false;
    if (won) {
      SV.wins++; var rep = 3 + combat.n * 2;
      try { if (HR.rep && HR.rep.add) HR.rep.add(LAWFUL, rep, 'Skrotvargar nedkämpade'); } catch (e) {}
      try { HR.discover('combat:skrotvargarna', { title: 'Skrotvargarna', text: 'Ett påhittat piratgäng i spelet som flyger hopsvetsade, kantiga farkoster och plundrar ensamma fraktare i yttre områden. Asfaltsgillet belönar den som stoppar dem.', kind: 'event', real: false, points: 40 }); } catch (e) {}
      say('Alla Skrotvargar är borta. Bärgningen går till lastrummet, och Asfaltsgillet hör om det: +' + rep + ' rykte.', { tone: 'ok', key: 'combat:won:' + SV.fights });
    } else if (outcome === 'fled') say('Vi kom undan. Skrotvargarna orkar inte hålla vår boostfart.', { tone: 'ok', key: 'combat:fled:' + SV.fights });
    SV.last = SV.flightT; dirty = true; persist();
    emit('combat:end', { kind: kind, won: !!won, outcome: outcome });
  }
  function flee() {
    if (!combat.active) return;
    combat.fleeT = 4;
    if (!SV.told.flee) { SV.told.flee = 1; say('Full fart framåt. Skrotvargarnas motorer klarar inte boostfart – håll kursen tills de tappar oss.', { tone: 'info', key: 'combat:flee' }); }
  }
  var hailBox = null;
  function hail() {
    if (!combat.active || combat.kind !== 'raiders' || hailBox) return;
    var d = difficulty(), price = Math.round((120 + 90 * combat.n) * (1 + d)) * (combat.hardline ? 2 : 1), cr = HR.inv && HR.inv.count ? HR.inv.count('credits') : 0;
    var repV = 0; try { repV = HR.rep && HR.rep.get ? HR.rep.get(LAWFUL) : 0; } catch (e) {}
    var boss = ['Rostkäften', 'Plåt-Ingrid', 'Bultbett', 'Svetsulven', 'Grådraken Moss'][(SV.fights + combat.n) % 5];
    var lines = combat.hardline ? 'Ni ser ut att ha ett fullt lastrum. Vi tar det, eller så betalar ni dubbelt. Inga tal om gillen.' : 'Fraktare! Stäng av motorn och öppna lastluckan, så går ni hem hela. Eller betala vägtull.';
    hailBox = HR.ui.modal({
      title: 'Anrop: ' + FACTION, onClose: function () { hailBox = null; },
      build: function (body, api) {
        var wrap = el('div', { class: 'combat-hail' });
        wrap.appendChild(el('div', { class: 'combat-who', html: boss + ' <span class="tag fiction">påhitt</span>' }));
        var msg = el('p', { text: '”' + lines + '”' }); wrap.appendChild(msg);
        var opts = el('div', { class: 'combat-opts' }); wrap.appendChild(opts);
        function done(text, ok) {
          opts.innerHTML = ''; msg.textContent = text;
          var b = el('button', { class: 'btn pri', type: 'button', text: ok ? 'Bra' : 'Gör dig redo' }); b.addEventListener('click', api.close); opts.appendChild(b);
          HR.ui.help(b, 'Stänger anropet.');
          if (ok) endCombat('hail', false);
        }
        function opt(text, help, fn, dis) { var b = el('button', { class: 'btn', type: 'button', text: text }); if (dis) { b.disabled = true; b.style.opacity = 0.45; } b.addEventListener('click', fn); HR.ui.help(b, help); opts.appendChild(b); }
        opt('Betala ' + price + ' krediter i vägtull' + (cr < price ? ' (du har ' + cr + ')' : ''), 'Du betalar och de låter dig flyga vidare.', function () {
          if (HR.inv && HR.inv.take && HR.inv.take('credits', price)) { blip('ok'); done('”Affär. Flyg försiktigt, fraktare.” Skrotvargarna vänder och försvinner.', true); }
          else done('”Det där räcker inte.” De laddar vapnen.', false);
        }, cr < price);
        opt('Hänvisa till Asfaltsgillet (rykte ' + Math.round(repV) + ')', 'Fungerar om Asfaltsgillet känner dig väl (rykte 25 eller mer) och piraterna inte är hårdföra.', function () {
          if (!combat.hardline && repV >= 25) { blip('ok'); done('”Gillets vän? Vi vill inte ha gillets jaktskepp efter oss.” De drar sig undan.', true); }
          else done(combat.hardline ? '”Gillet är långt härifrån.” De bryr sig inte.' : '”Gillet? Aldrig hört talas om dig.” (Asfaltsgillet behöver känna dig bättre.)', false);
        });
        opt(combat.hailTried ? 'Bluffa igen (de tror dig inte nu)' : 'Bluffa: ”Min eskort är strax här”', 'Chansning. Lyckas ibland – men bara en gång per möte.', function () {
          var ok = !combat.hailTried && !combat.hardline && Math.random() < 0.45; combat.hailTried = true;
          if (ok) { blip('ok'); done('Det blir tyst i radion. Sedan: ”…inte värt det.” Skrotvargarna vänder.', true); }
          else done('”Snyggt försök.” De tror dig inte.', false);
        }, combat.hailTried);
        opt('Avsluta anropet', 'Stänger radion. Du kan fortfarande fly eller slåss.', function () { api.close(); });
        body.appendChild(wrap);
      }
    });
  }

  // ------------------------------------------------------------------ faror: strålning, solutbrott, stenfält
  var hazard = { kind: null, level: 0, src: null }, hzT = 0, forceRad = 0, forceDebris = 0;
  var flare = { warnT: 0, t: 0, star: null, next: 40, near: null };
  function scanHazards() {
    var P = HR.player.position, L = HR.world.list, rad = 0, rsrc = null, star = null, sd = 1e9, ring = 0, rb = null;
    for (var i = 0; i < L.length; i++) {
      var e = L[i]; if (!e || !e.active || !e.position) continue;
      var k = e.kind, dist;
      if (k === 'blackhole') {
        var R0 = Math.max((e.radius || 10) * 10, (e.discOuter || 0) * 2.6, 60); dist = e.position.distanceTo(P);
        if (dist < R0) { var lv = Math.pow(1 - dist / R0, 1.4); if (lv > rad) { rad = lv; rsrc = e; } }
      } else if (k === 'source' && /pulsar|magnetar/.test(e.type || '')) {
        var R1 = Math.max((e.radius || 10) * 8, 110) * (/magnetar/.test(e.type) ? 1.4 : 1); dist = e.position.distanceTo(P);
        if (dist < R1) { var lv2 = Math.pow(1 - dist / R1, 1.3) * 0.8; if (lv2 > rad) { rad = lv2; rsrc = e; } }
      } else if (k === 'star' && e.type !== 'remnant') {
        dist = e.position.distanceTo(P) - (e.radius || 10);
        if (dist < (e.radius || 10) * 5 && dist < sd) { sd = dist; star = e; }
      } else if (k === 'planet' && (e.radius || 0) >= 20 && (e.type === 'planet')) {
        V1.copy(P).sub(e.position); dist = V1.length(); var R2 = e.radius;
        if (dist > R2 * 1.25 && dist < R2 * 3 && Math.abs(V1.y) < R2 * 0.45) { var lv3 = 1 - Math.abs(V1.y) / (R2 * 0.45); if (lv3 > ring) { ring = lv3; rb = e; } }
      }
    }
    if (forceRad > 0) { rad = Math.max(rad, 0.6); rsrc = rsrc || { name: 'strålkällan', kind: 'blackhole', forced: true }; }
    if (forceDebris > 0) { ring = Math.max(ring, 0.8); }
    flare.near = star;
    if (rad > 0.02) { hazard.kind = 'radiation'; hazard.level = rad; hazard.src = rsrc; }
    else if (ring > 0.02) { hazard.kind = 'debris'; hazard.level = ring; hazard.src = rb; }
    else { hazard.kind = null; hazard.level = 0; hazard.src = null; }
  }
  function explainRadiation(src) {
    if (!src) return;
    if (src.kind === 'blackhole') {
      if (!SV.told.radBH) { SV.told.radBH = 1; dirty = true; say('Strålning! Gasen som virvlar in mot hålet hettas upp till miljontals grader och lyser i röntgen. Skölden tar emot den men laddas ur – flyg bort när mätaren blir grön.', { tone: 'science', key: 'combat:radbh', priority: 2 }); }
    } else if (!SV.told.radNS) { SV.told.radNS = 1; dirty = true; say('Strålning från neutronstjärnan. Dess magnetfält är miljarder gånger starkare än jordens och slungar ut partiklar i nästan ljusets fart. Håll avstånd.', { tone: 'science', key: 'combat:radns', priority: 2 }); }
  }
  function startFlare(force) {
    if (flare.warnT > 0 || flare.t > 0) return;
    flare.star = flare.near || null; flare.warnT = 5; flare.forced = !!force;
    blip('warn');
    say(SV.told.flare ? 'Nytt solutbrott på väg – flyg bort från stjärnan.' : 'Solutbrott på väg om fem sekunder! Magnetfält i stjärnans yta slår ihop och slungar ut röntgen och laddade partiklar. Flyg bort från stjärnan, skölden tar resten.', { tone: 'warn', key: 'combat:flare:' + Math.floor(elapsed), priority: 2 });
    SV.told.flare = 1; dirty = true;
  }
  var rocks = null, rockData = [], ROCKS = LOW ? 28 : 56, debrisVis = 0;
  function buildRocks() {
    var g = new THREE.IcosahedronGeometry(1, 0);
    var m = (HR.fx && HR.fx.mat && HR.fx.mat.rock) ? HR.fx.mat.rock({ tint: 0xe6e2da }) : new THREE.MeshStandardMaterial({ color: 0x8a8278, roughness: 0.95 });
    rocks = new THREE.InstancedMesh(g, m, ROCKS); rocks.frustumCulled = false; rocks.visible = false; rocks.count = ROCKS;
    for (var i = 0; i < ROCKS; i++) rockData.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), s: 0.5 + Math.pow(Math.random(), 2) * 2.6, q: new THREE.Quaternion(), w: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), spin: Math.random() * 1.5, a: 0, live: false });
    root.add(rocks);
  }
  function placeRock(r, P, ahead) {
    var fwd = HR.player.forward;
    if (ahead && HR.player.speed > 5) { V1.copy(HR.player.velocity).normalize(); r.p.copy(P).addScaledVector(V1, 70 + Math.random() * 40); }
    else r.p.copy(P).addScaledVector(fwd, 20 + Math.random() * 60);
    r.p.x += (Math.random() - 0.5) * 90; r.p.y += (Math.random() - 0.5) * 50; r.p.z += (Math.random() - 0.5) * 90;
    r.v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(3); r.live = true;
  }
  var rockHitCd = 0;
  function updateDebris(dt) {
    var on = hazard.kind === 'debris' && S().mode === 'flight';
    debrisVis = U.damp(debrisVis, on ? 1 : 0, 2, dt);
    if (!rocks) return;
    if (debrisVis < 0.02) { if (rocks.visible) { rocks.visible = false; for (var z = 0; z < ROCKS; z++) rockData[z].live = false; } return; }
    rocks.visible = true; rockHitCd -= dt;
    var P = HR.player.position, sp = HR.player.speed, n = Math.round(ROCKS * U.clamp(hazard.level * 1.4, 0.3, 1) * debrisVis);
    for (var i = 0; i < ROCKS; i++) {
      var r = rockData[i];
      if (i >= n) { DUMMY.position.set(0, -1e6, 0); DUMMY.scale.setScalar(0.0001); DUMMY.updateMatrix(); rocks.setMatrixAt(i, DUMMY.matrix); continue; }
      if (!r.live || r.p.distanceToSquared(P) > 130 * 130) placeRock(r, P, r.live);
      r.p.addScaledVector(r.v, dt); r.a += r.spin * dt; Q1.setFromAxisAngle(r.w, r.a);
      DUMMY.position.copy(r.p); DUMMY.quaternion.copy(Q1); DUMMY.scale.setScalar(r.s * (0.3 + 0.7 * debrisVis)); DUMMY.updateMatrix(); rocks.setMatrixAt(i, DUMMY.matrix);
      if (on && rockHitCd <= 0 && r.p.distanceToSquared(P) < (r.s + 2.2) * (r.s + 2.2)) {
        var dmg = sp > 40 ? Math.round(3 + (sp - 40) * 0.05 * r.s) : 0;
        rockHitCd = 0.5; V1.copy(r.p).sub(P); placeRock(r, P, true);
        if (dmg > 0) { damage(dmg, { dir: V1, source: 'debris', flash: 'hull' }); if (!SV.told.debris2) { SV.told.debris2 = 1; dirty = true; say('Smäll! I det här tempot gör även små stenar skada. Sakta ner så glider vi igenom.', { tone: 'warn', key: 'combat:debris2' }); } }
      }
    }
    rocks.instanceMatrix.needsUpdate = true;
  }
  function clearHazardFx() { flare.warnT = 0; flare.t = 0; forceRad = 0; forceDebris = 0; }
  var radSaid = 0;
  function updateHazards(dt) {
    hzT -= dt; if (hzT <= 0) { hzT = 0.25; scanHazards(); }
    if (forceRad > 0) forceRad -= dt; if (forceDebris > 0) forceDebris -= dt;
    var live = flightOK() && lostSeq.t <= 0;
    if (hazard.kind === 'radiation' && live) {
      if (hazard.level > 0.08) explainRadiation(hazard.src);
      var lv = hazard.level; drain((1.2 + 9 * lv * lv) * sys.radK * dt, 'rad', dt);
      if (!radSaid && sys.shield < sys.shieldMax * 0.25) { radSaid = 1; say('Skölden är nästan tom. Strålningen börjar nå skrovet – öka avståndet!', { tone: 'warn', key: 'combat:radlow' }); }
    } else radSaid = 0;
    if (hazard.kind === 'debris' && hazard.level > 0.1 && live && !SV.told.debris) {
      SV.told.debris = 1; dirty = true;
      say('Vi är i ringplanet. Ringar består av is- och stenbitar, från damm till husstora block. Sakta ner, så glider vi igenom utan skador.', { tone: 'science', key: 'combat:debris' });
    }
    updateDebris(dt);
    // solutbrott
    if (live && flare.near && !inTutorial() && SV.flightT > 180 && flare.warnT <= 0 && flare.t <= 0) {
      flare.next -= dt; if (flare.next <= 0) { flare.next = 70 + Math.random() * 80; startFlare(false); }
    }
    if (flare.warnT > 0) { flare.warnT -= dt; if (flare.warnT <= 0) { flare.t = 3.2; flare.star = flare.near || flare.star; flashBump(0.3); try { var pp = HR.post.params; pp.shake = Math.max(pp.shake, 0.5 * motion()); } catch (e) {} } }
    if (flare.t > 0) {
      flare.t -= dt;
      var k = 0.6, st = flare.near || flare.star;
      if (st && st.position) { var dd = st.position.distanceTo(HR.player.position) - (st.radius || 10); k = U.clamp(1 - dd / ((st.radius || 10) * 6), 0, 1); }
      else if (!flare.forced) k = 0;
      if (live && k > 0) drain((3 + 9 * k) * dt, 'sun', dt);
      flashBump(0.12 * k * Math.max(0, flare.t / 3.2));
      if (flare.t <= 0) flare.forced = false;
    }
  }

  // ------------------------------------------------------------------ spontana möten
  var spawnT = 12;
  function checkSpawn(dt) {
    spawnT -= dt; if (spawnT > 0) return; spawnT = 5;
    if (combat.active || !flightOK() || peaceful() || inTutorial() || lostSeq.t > 0) return;
    try { if (HR.encounters && HR.encounters.active) return; } catch (e) {}
    if (S().hyperOn) return;
    var ft = SV.flightT, since = ft - (SV.last || 0);
    if (ft < 240) return;                                  // aldrig de första fyra minuterna
    var early = ft < 600, cool = early ? 420 : 210;
    if (since < cool && SV.fights > 0) return;
    var P = HR.player.position, earth = HR.world.get('planet:earth'), home = earth ? earth.position.distanceTo(P) : P.length();
    var cargo = 0; try { var cap = HR.inv.capacity ? HR.inv.capacity() : 0; cargo = cap > 0 ? HR.inv.used() / cap : 0; } catch (e) {}
    var p = 0;
    if (home > 1400) p += 0.012 + U.clamp((home - 1400) / 6000, 0, 1) * 0.012;
    if (cargo > 0.5) p += 0.006 + (cargo - 0.5) * 0.03;
    if (home < 260) p *= 0.2;                              // hemma vid jorden är det lugnt
    if (early) p *= 0.3;
    p *= 1 + difficulty() * 0.6;
    if (Math.random() < p) startCombat('raiders');
  }

  // ------------------------------------------------------------------ markörer
  var mkP = new THREE.Vector3();
  function proj(v, out) { mkP.copy(v).project(HR.camera); var behind = mkP.z > 1; out.x = (mkP.x * 0.5 + 0.5) * HR.view.w; out.y = (-mkP.y * 0.5 + 0.5) * HR.view.h; out.behind = behind; if (behind) { out.x = HR.view.w - out.x; out.y = HR.view.h - out.y; } return out; }
  var pr = { x: 0, y: 0, behind: false };
  function updateMarkers() {
    var show = combat.active && combat.kind === 'raiders' && S().mode === 'flight' && HR.view, k = 0;
    if (show) {
      var W = HR.view.w, H = HR.view.h, cx = W / 2, cy = H / 2, P = HR.player.position;
      for (var i = 0; i < raiders.length && k < ui.mks.length; i++) {
        var r = raiders[i]; if (r.state === 'dead' || r.state === 'gone' || r.state === 'leave') continue;
        var mk = ui.mks[k++]; proj(r.pos, pr);
        var off = pr.behind || pr.x < 24 || pr.x > W - 24 || pr.y < 70 || pr.y > H - 40;
        var x = pr.x, y = pr.y;
        if (off) { var dx = x - cx, dy = y - cy, s = Math.min((W / 2 - 30) / Math.max(1, Math.abs(dx)), (H / 2 - 80) / Math.max(1, Math.abs(dy))); x = cx + dx * s; y = cy + dy * s; }
        mk.style.display = 'block'; mk.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
        var key = (off ? 'o' : '') + (r === combat.target ? 't' : '');
        if (mk._k !== key) { mk._k = key; mk.classList.toggle('combat-off', off); mk.classList.toggle('combat-tg', r === combat.target); }
        mk._hp.style.transform = 'scaleX(' + U.clamp(r.hp / r.hpMax, 0, 1).toFixed(2) + ')';
        var dtxt = Math.round(r.pos.distanceTo(P)) + '';
        if (mk._d !== dtxt) { mk._d = dtxt; mk._lab.textContent = dtxt; }
      }
      if (combat.leadOk && combat.target) { proj(combat.lead, pr); if (!pr.behind) { ui.pip.style.display = 'block'; ui.pip.style.transform = 'translate(' + pr.x.toFixed(1) + 'px,' + pr.y.toFixed(1) + 'px)'; } else ui.pip.style.display = 'none'; }
      else ui.pip.style.display = 'none';
    } else ui.pip.style.display = 'none';
    for (; k < ui.mks.length; k++) if (ui.mks[k].style.display !== 'none') ui.mks[k].style.display = 'none';
  }

  // ------------------------------------------------------------------ reparation
  function repair(frac, why) {
    var before = sys.hull; sys.hull = Math.min(sys.hullMax, sys.hull + sys.hullMax * (frac == null ? 1 : frac)); sys.shield = sys.shieldMax; dirty = true;
    if (sys.hull - before > 1 && why) toast(why, 'ok');
  }
  function onPlaceEnter(p) {
    var pl = p && p.place, id = pl && pl.id || '';
    if (/knutpunkten|port-asfalt/.test(id)) {
      var dmg = sys.hull < sys.hullMax - 1;
      repair(1, dmg ? (id.indexOf('knutpunkten') >= 0 ? 'Varvet på Knutpunkten lagade skrovet.' : 'Mekanikerna i Port Asfalt lagade skrovet.') : null);
      if (dmg && !SV.told.repair) { SV.told.repair = 1; dirty = true; say('Skrovet är lagat och skölden fulladdad. Här kan du alltid laga skeppet gratis.', { tone: 'ok', key: 'combat:repair' }); }
    }
    // landning eller annan fickplats mitt i striden: piraterna tappar bort oss
    if (combat.active && pl && !pl.attached) endCombat('fled', false);
  }

  // ------------------------------------------------------------------ init + update
  var elapsed = 0, inited = false;
  function setupMenu() {
    try {
      if (!HR.menu || typeof HR.menu.add !== 'function') return;
      var on = peaceful();
      HR.menu.add({ id: 'combat-peace', label: 'Fridfullt läge', icon: on ? '☮' : '⚔', sub: on ? 'På: inga pirater' : 'Av: Skrotvargarna kan dyka upp',
        help: 'Slår av eller på Skrotvargarna (pirater). Faror som strålning, stenfält och solutbrott finns kvar.',
        onClick: function () { setPeaceful(!peaceful()); setupMenu(); } });
    } catch (e) { fail('menu', e); }
  }
  function init() {
    root = new THREE.Group(); root.name = 'combat'; HR.scene.add(root);
    buildRaiderGeo(); buildBolts(); buildBeams(); buildRocks();
    buildUI(); initInput();
    recalcStats();
    HR.actions.add({
      id: 'combat-hail', priority: 90,
      label: function () { return 'Anropa ' + FACTION; },
      test: function () { return combat.active && combat.kind === 'raiders' && !hailBox && aliveCount() > 0 && lostSeq.t <= 0; },
      run: hail
    });
    HR.actions.add({
      id: 'combat-flee', priority: 85,
      label: function () { return combat.fleeT > 0 ? 'Flyr …' : 'Fly – full fart'; },
      test: function () { return combat.active && combat.kind === 'raiders' && lostSeq.t <= 0; },
      run: flee
    });
    HR.bus.on('build:ship', recalcStats); HR.bus.on('fleet:playership', recalcStats);
    HR.bus.on('unit:added', recalcStats); HR.bus.on('unit:removed', recalcStats); HR.bus.on('ready', function () { recalcStats(); setupMenu(); });
    setupMenu();
    HR.bus.on('place:enter', onPlaceEnter);
    HR.bus.on('wormhole:enter', function () { if (combat.active) endCombat('fled', false); });
    HR.bus.on('death', function () { if (combat.active) endCombat('stopped', false); });
    HR.bus.on('story:reset', function () { SV = { wins: 0, fights: 0, flightT: 0, told: {} }; });
    HR.bus.on('settings', function (p) { if (p && /peace|fridful/i.test(String(p.key)) ) { SV.peaceful = !!p.value; dirty = true; if (p.value && combat.active) endCombat('stopped', false); } });
    window.addEventListener('pagehide', function () { persist(); });
    inited = true;
  }
  function update(dt, t) {
    if (!inited) return;
    elapsed = t;
    var s = S(); if (!s.started) return;
    var flying = s.mode === 'flight';
    if (flying && s.control) SV.flightT += dt;
    hudShowT -= dt;
    if (hitTimer > 0) { hitTimer -= dt; if (hitTimer <= 0 && ui.hit) { ui.hit.style.transition = 'opacity .5s ease-out'; ui.hit.style.opacity = '0'; } }
    // laddning och reparation
    if (lostSeq.t <= 0) {
      if (elapsed - sys.lastHit > 4 && sys.shield < sys.shieldMax) sys.shield = Math.min(sys.shieldMax, sys.shield + (sys.regen + sys.shieldMax * 0.012) * dt);
      var rr = sys.repairRate > 0 ? sys.repairRate * 0.12 : 0;
      try { if (HR.rep && HR.rep.get && HR.rep.get('besattningen') >= 40) rr += 0.25; } catch (e) {}
      if (rr > 0 && sys.hull < sys.hullMax && elapsed - sys.lastHit > 3) {
        sys.hull = Math.min(sys.hullMax, sys.hull + rr * dt);
        if (sys.repairRate > 0 && !SV.told.drones && sys.hull < sys.hullMax * 0.9) { SV.told.drones = 1; dirty = true; say('Reparationsdrönarna svetsar på skrovet medan vi flyger. Det går långsamt men gratis.', { tone: 'ok', key: 'combat:drones' }); }
      }
    }
    if (lostSeq.t > 0) { lostSeq.t -= dt; flashBump(0.5 * (1 - lostSeq.t / 1.4)); if (lostSeq.t <= 0) finishLose(); }
    updateHazards(dt); flashTick(dt);
    // strid
    if (combat.active && combat.kind === 'raiders') {
      var paused = !flying || s.modal || !s.control;
      if (!paused) {
        combat.t += dt;
        if (combat.warnT > 0) { combat.warnT -= dt; if (combat.warnT <= 0) { combat.warnT = 0; spawnRaiders(combat.n); blip('alien'); } }
        updateRaiders(dt, t);
        if (combat.fleeT > 0) {
          combat.fleeT -= dt; var P = HR.player, top = P.cruise * (P.speedMul || 1) * P.boostMul * 1.05;
          V1.copy(P.forward).multiplyScalar(top); P.velocity.lerp(V1, 1 - Math.exp(-3 * dt)); P.boosting = true;
        }
        if (combat.warnT <= 0 && raiders.length && aliveCount() > 0 && nearestDist() > 850) endCombat('fled', false);
        updateAllies(dt, t);
      }
    } else {
      // pirater som flyger iväg efter anrop/flykt
      if (raiders.length) { updateRaiders(dt, t); var any = false; for (var i = 0; i < raiders.length; i++) if (raiders[i].state === 'leave') any = true; if (!any) clearRaiders(); }
      for (var b = 0; b < beams.length; b++) if (beams[b].t > 0) { beams[b].t = 0; beams[b].fx.setPower(0); }
    }
    if (combat.active || input.script > 0 || firing()) updateGun(dt, t); else combat.target = null;
    updateBolts(dt); updateBooms(dt);
    if (flying) checkSpawn(dt);
    updateHUD(dt); updateMarkers();
    root.visible = flying || !!(HR.walk && HR.walk.place && HR.walk.place.attached);
    saveT += dt; if (saveT > 4) { saveT = 0; if (dirty || Math.abs((SV.hull || 0) - sys.hull) > 0.5 || Math.abs((SV.shield || 0) - sys.shield) > 0.5 || (flying && Math.random() < 0.3)) persist(); }
  }

  HR.combat = {
    get active() { return combat.active; }, get kind() { return combat.kind; },
    get hull() { return sys.hull; }, set hull(v) { sys.hull = U.clamp(+v || 0, 0, sys.hullMax); dirty = true; if (sys.hull <= 0) lose('script'); },
    get shield() { return sys.shield; }, set shield(v) { sys.shield = U.clamp(+v || 0, 0, sys.shieldMax); dirty = true; },
    get hullMax() { return sys.hullMax; }, get shieldMax() { return sys.shieldMax; },
    start: function (kind, o) { try { return startCombat(kind || 'raiders', o); } catch (e) { fail('start', e); return false; } },
    stop: function () { endCombat('stopped', false); clearRaiders(); clearHazardFx(); },
    hostiles: function () { return raiders.filter(function (r) { return r.state !== 'dead' && r.state !== 'gone'; }).map(function (r) { return { pos: r.pos.clone(), hp: r.hp, hpMax: r.hpMax, state: r.state }; }); },
    fire: function (secs) { input.script = secs == null ? 0.5 : +secs; },
    hail: hail, flee: flee, damage: function (n, o) { damage(n, o); }, repair: function (f) { repair(f == null ? 1 : f, null); },
    peaceful: peaceful, setPeaceful: setPeaceful,
    hazard: function () { return hazard.kind ? { kind: hazard.kind, level: hazard.level, source: hazard.src && hazard.src.id } : (flare.t > 0 || flare.warnT > 0 ? { kind: 'flare', level: 1 } : null); },
    _raiders: function () { return raiders; }, _debug: function () { return { beams: beams, allies: allies }; },
    stats: function () { return { hull: sys.hull, shield: sys.shield, hullMax: sys.hullMax, shieldMax: sys.shieldMax, dmg: sys.dmg, repairRate: sys.repairRate, wins: SV.wins, fights: SV.fights, flightT: Math.round(SV.flightT) }; }
  };
  HR.register({ id: 'combat', init: init, update: update });
})();
