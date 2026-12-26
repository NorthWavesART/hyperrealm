/* Hyperrealm — feel.js  (modul-id 'feel')
   SPELKÄNSLA: övergångar, landnings-/startsekvenser, kamerarörelse till fots och i flygning, återkoppling.
   Rör inga andra filer: lyssnar på händelser, läser HR.walk / HR.player / HR.landing och lägger små
   förskjutningar på kameran EFTER att core har ställt den (moduler uppdateras efter core varje bildruta).

   API  HR.feel = {
          fade(kind?, ms?)        svart (eller 'warp'-strimmor) som tonar bort – döljer hopp
          title(text, sub?, small?) platskort i spelets typsnitt
          surface() -> 'metal'|'grate'|'asphalt'|'sand'|'regolith'|'ice'|'organic'|'crystal'   underlaget nu
          punch(deg)              snabb FOV-stöt (negativ = zoom in)
          skip()                  hoppa över pågående landning/start (samma som tryck/tangent)
          enabled                 false stänger av allt utom övergångarna
        }
   HÄNDELSER (sänds)
     'transition' {kind:'fade'|'warp'|'land'|'dock', in:bool, place, from:'feel'}
                  in:false = en avfärd/sekvens BÖRJAR (landning/dockning/start inleds -> muller; lämnar en plats),
                  in:true  = man är FRAMME (nedslag, klämmorna låser, ny plats syns).
                  'fade' = vanligt platsbyte (skeppet, skrovet ...), 'warp' = ut i rymden från en fickplats.
     Tar emot 'transition' {kind:'warp', in, duration?} från andra (travel.js, combat.js): sätter payload.handled = true
                  och ritar hyperhoppstunneln (fartstrimmor + strålkrans + FOV) åt dem.
     'step'       {surface, run, land?}   ett fotsteg (i takt med steglängden), land:true vid nedslag efter hopp/fall
     'ui'         {kind:'confirm'|'reward'|'alert'}   interaktion / belöning (toast, upptäckt, uppdrag) / varning
     'feel:rumble'{kind:'land'|'takeoff'|'dock', seconds}   mullret under landning/start (för ljudmodulen)
     'dock:clamp' {}                       dockningsklämmorna låser (ljudsignal)
   INSTÄLLNINGAR  HR.settings.get('headBob') (förval på), 'reduceMotion' (stänger av gungning, FOV-stötar, strimmor),
                  'shake' (false = ingen extra skakning). Läses om vid 'settings'.
   Skippa landning/start: tryck på skärmen, klick, Mellanslag, Enter eller Esc. Ingen inmatning blockeras. */
(function () {
  'use strict';
  var HR = window.HR; if (!HR) return;
  var THREE = HR.THREE, U = HR.util;
  var V3 = THREE.Vector3;

  // ------------------------------------------------------------------ inställningar
  var opt = { bob: true, reduce: false, shake: true };
  function readSettings() {
    var S = HR.settings;
    function g(k, def) { try { if (S && S.get) { var v = S.get(k); return v == null ? def : v; } } catch (e) {} return def; }
    opt.bob = g('headBob', true) !== false;
    opt.reduce = !!g('reduceMotion', false);
    opt.shake = g('shake', true) !== false;
  }
  function on(k) { return F.enabled && !opt.reduce && (k !== 'bob' || opt.bob); }

  // ------------------------------------------------------------------ DOM
  var css =
    '.feel-veil{position:absolute;inset:0;background:#000;opacity:0;display:none;}' +
    '.feel-warp{position:absolute;inset:-10%;opacity:0;display:none;mix-blend-mode:screen;' +
      'background:repeating-conic-gradient(from 3deg at 50% 50%,rgba(170,210,255,0) 0deg,rgba(190,220,255,.42) .25deg,rgba(170,210,255,0) .7deg,rgba(170,210,255,0) 4.1deg),' +
      'repeating-conic-gradient(from 0deg at 50% 50%,rgba(170,210,255,0) 0deg,rgba(220,235,255,.3) .18deg,rgba(170,210,255,0) .5deg,rgba(170,210,255,0) 6.7deg),' +
      'radial-gradient(circle at 50% 50%,rgba(230,240,255,.8) 0%,rgba(120,170,255,.25) 16%,rgba(0,0,0,0) 40%);' +
      '-webkit-mask-image:radial-gradient(circle at 50% 50%,transparent 0%,rgba(0,0,0,.2) 16%,#000 62%);mask-image:radial-gradient(circle at 50% 50%,transparent 0%,rgba(0,0,0,.2) 16%,#000 62%);}' +
    '.feel-flash{position:absolute;inset:0;opacity:0;display:none;background:radial-gradient(circle at 50% 50%,rgba(255,244,220,.75) 0%,rgba(255,200,120,.25) 40%,rgba(255,180,80,0) 75%);}' +
    '.feel-card{position:absolute;left:50%;top:29%;transform:translateX(-50%);text-align:center;width:min(92vw,760px);opacity:0;display:none;color:var(--text,#e9e6dc);}' +
    '.feel-card .fe{font:600 11px/1 var(--f-mono,monospace);letter-spacing:.32em;color:var(--signal,#ffb347);opacity:.9;margin-bottom:10px;}' +
    '.feel-card .ft{font:700 clamp(24px,5.4vw,46px)/1.1 var(--f-display,sans-serif);letter-spacing:var(--feel-ls,.24em);text-wrap:balance;text-transform:uppercase;text-shadow:0 0 18px rgba(0,0,0,.75),0 0 36px rgba(0,0,0,.4);padding-left:.2em;}' +
    '.feel-card .ft i{font-style:normal;color:var(--signal,#ffb347);padding:0 .35em;}' +
    '.feel-card .fs{font:500 12px/1.3 var(--f-mono,monospace);letter-spacing:.22em;text-transform:uppercase;opacity:.78;margin-top:10px;text-shadow:0 0 10px #000;}' +
    '.feel-card .fl{height:1px;margin:12px auto 0;width:0;background:linear-gradient(90deg,transparent,var(--signal,#ffb347),transparent);}' +
    '.feel-card.show{display:block;animation:feelCard 3.2s ease-out forwards;}' +
    '.feel-card.show .ft{animation:feelTrack 3.2s cubic-bezier(.2,.7,.2,1) forwards;}' +
    '.feel-card.show .fl{animation:feelLine 3.2s cubic-bezier(.2,.7,.2,1) forwards;}' +
    '.feel-card.small{top:24%;}.feel-card.small .ft{font-size:clamp(16px,3.4vw,26px);}.feel-card.small .fe{font-size:10px;margin-bottom:6px;}' +
    '@keyframes feelCard{0%{opacity:0}12%{opacity:1}75%{opacity:1}100%{opacity:0}}' +
    '@keyframes feelTrack{0%{letter-spacing:.05em;filter:blur(3px)}22%{filter:blur(0)}100%{letter-spacing:var(--feel-ls,.24em)}}' +
    '@keyframes feelLine{0%{width:0}35%{width:62%}100%{width:70%}}' +
    '.feel-seq{position:absolute;inset:0;display:none;opacity:0;overflow:hidden;}' +
    '.feel-seq .heat{position:absolute;inset:-20% -10%;opacity:0;background:' +
      'repeating-linear-gradient(100deg,rgba(255,170,80,0) 0px,rgba(255,170,80,0) 37px,rgba(255,214,160,.16) 39px,rgba(255,170,80,0) 44px,rgba(255,170,80,0) 83px,rgba(255,230,190,.10) 84px,rgba(255,170,80,0) 87px),' +
      'radial-gradient(120% 70% at 50% 118%,rgba(255,120,40,.6),rgba(255,80,20,0) 62%),radial-gradient(90% 60% at 50% -15%,rgba(255,90,30,.25),rgba(255,80,20,0) 60%);background-size:100% 320px,100% 100%,100% 100%;' +
      '-webkit-mask-image:radial-gradient(70% 60% at 50% 50%,rgba(0,0,0,.15) 30%,#000 100%);mask-image:radial-gradient(70% 60% at 50% 50%,rgba(0,0,0,.15) 30%,#000 100%);' +
      'animation:feelHeat .3s linear infinite;}' +
    '.feel-seq.cold .heat{background:repeating-linear-gradient(98deg,rgba(150,200,255,0) 0px,rgba(150,200,255,0) 41px,rgba(200,230,255,.13) 43px,rgba(150,200,255,0) 47px),' +
      'radial-gradient(120% 70% at 50% 118%,rgba(110,170,255,.35),rgba(80,120,255,0) 62%);background-size:100% 320px,100% 100%;}' +
    '.feel-seq.up .heat{animation-direction:reverse;}' +
    '@keyframes feelHeat{from{background-position:0 0,0 0,0 0}to{background-position:0 320px,0 0,0 0}}' +
    '.feel-seq .hud{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:92%;text-align:center;font:600 12px/1.3 var(--f-mono,monospace);letter-spacing:.18em;color:var(--text,#e9e6dc);text-shadow:0 0 10px #000;}' +
    '.feel-seq .alt{font:700 clamp(30px,8vw,58px)/1 var(--f-display,sans-serif);letter-spacing:.08em;font-variant-numeric:tabular-nums;margin:8px 0 4px;}' +
    '.feel-seq .alt small{font-size:.38em;letter-spacing:.2em;margin-left:.35em;opacity:.8;}' +
    '.feel-seq .bar{width:min(60vw,320px);height:3px;margin:10px auto 0;background:rgba(255,255,255,.14);border-radius:2px;overflow:hidden;}' +
    '.feel-seq .bar i{display:block;height:100%;width:0;background:var(--signal,#ffb347);}' +
    '.feel-seq .lbl{color:var(--signal,#ffb347);}' +
    '.feel-seq .skip{margin-top:16px;font:500 10px/1 var(--f-mono,monospace);letter-spacing:.2em;opacity:.55;color:var(--text,#e9e6dc);white-space:nowrap;}' +
    '.feel-seq .ret{position:absolute;left:50%;top:50%;width:0;height:0;display:none;}' +
    '.feel-seq.dock .ret{display:block;}.feel-seq.dock .heat{display:none;}' +
    '.feel-seq .ret b{position:absolute;border:1.5px solid rgba(120,220,255,.75);border-radius:50%;left:0;top:0;transform:translate(-50%,-50%);box-shadow:0 0 12px rgba(80,200,255,.45);}' +
    '.feel-seq .ret b.r1{width:220px;height:220px;}.feel-seq .ret b.r2{width:120px;height:120px;border-style:dashed;}' +
    '.feel-seq .ret s{position:absolute;left:0;top:0;width:44px;height:44px;transform:translate(-50%,-50%);}' +
    '.feel-seq .ret s:before,.feel-seq .ret s:after{content:"";position:absolute;background:rgba(255,190,90,.95);box-shadow:0 0 8px rgba(255,170,60,.8);}' +
    '.feel-seq .ret s:before{left:50%;top:0;width:2px;height:100%;margin-left:-1px;}.feel-seq .ret s:after{top:50%;left:0;height:2px;width:100%;margin-top:-1px;}' +
    '.feel-seq.dock .hud{top:calc(50% + 124px);transform:translateX(-50%);}' +
    '.feel-seq.dock .alt{font-size:clamp(22px,6vw,40px);}' +
    '.feel-seq.locked .ret b{border-color:rgba(140,255,170,.95);box-shadow:0 0 16px rgba(120,255,160,.6);}' +
    'body.touch .feel-card{top:39%;--feel-ls:.12em;}body.touch .feel-card .fe{display:none !important;}body.touch .feel-card .fl{margin-top:8px;}body.touch .feel-card .ft{font-size:clamp(19px,5.6vw,28px);}body.touch .feel-card .fs{font-size:10px;letter-spacing:.16em;}' +
    'body.touch .feel-card.small{top:39%;}body.touch .feel-card.small .ft{font-size:15px;}' +
    'body.feel-seqon .landing-veil b,body.feel-seqon .landing-veil span{visibility:hidden;}' +
    'body.touch .feel-seq .hud{top:auto;bottom:calc(50% + 8px);transform:translateX(-50%);}body.touch .feel-seq.dock .hud{bottom:calc(50% + 86px);}' +
    'body.touch .feel-seq .ret b.r1{width:150px;height:150px;}body.touch .feel-seq .ret b.r2{width:84px;height:84px;}' +
    '@media (max-height:440px){.feel-card{top:10%;}.feel-card .ft{font-size:22px;}.feel-seq .alt{font-size:30px;}.feel-seq .ret b.r1{width:150px;height:150px;}}';
  var D = {};
  function mkDom() {
    if (D.root) return;
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    var host = (HR.ui && HR.ui.fx) || document.body, el = HR.ui.el;
    D.root = host;
    D.warp = el('div', { class: 'feel-warp' });
    D.flash = el('div', { class: 'feel-flash' });
    D.seq = el('div', { class: 'feel-seq' }, [
      D.heat = el('div', { class: 'heat' }),
      el('div', { class: 'ret' }, [el('b', { class: 'r1' }), D.r2 = el('b', { class: 'r2' }), D.cross = el('s')]),
      el('div', { class: 'hud' }, [D.sLbl = el('div', { class: 'lbl', text: '' }), D.sAlt = el('div', { class: 'alt', text: '' }), D.sSub = el('div', { text: '' }), el('div', { class: 'bar' }, [D.sBar = el('i')]),
        D.sSkip = el('div', { class: 'skip', text: HR.isTouch ? 'TRYCK FÖR ATT HOPPA ÖVER' : 'KLICK / MELLANSLAG: HOPPA ÖVER' })])
    ]);
    D.veil = el('div', { class: 'feel-veil' });
    D.card = el('div', { class: 'feel-card' }, [D.cE = el('div', { class: 'fe' }), D.cT = el('div', { class: 'ft' }), D.cS = el('div', { class: 'fs' }), el('div', { class: 'fl' })]);
    host.appendChild(D.warp); host.appendChild(D.flash); host.appendChild(D.seq); host.appendChild(D.veil); host.appendChild(D.card);
  }
  // sätt opacitet bara när den ändrats (kvantiserat) — ingen layout
  function op(node, o) {
    if (!node) return; o = Math.round(U.clamp(o, 0, 1) * 40) / 40;
    if (node._o === o) return; node._o = o;
    if (o <= 0) { node.style.display = 'none'; node.style.opacity = '0'; }
    else { if (node.style.display !== 'block') node.style.display = 'block'; node.style.opacity = String(o); }
  }
  function txt(node, s) { if (node && node._t !== s) { node._t = s; node.textContent = s; } }

  // ------------------------------------------------------------------ övergångar
  var fadeT = 0, fadeDur = 0, fadeHold = 0, warpT = 0, warpDur = 0, flashT = 0, flashDur = 0, punchV = 0;
  function fade(kind, ms) {
    mkDom();
    fadeDur = (ms || 520) / 1000; fadeHold = 0.08; fadeT = 0;
    if (kind === 'warp') { warpDur = 0.7; warpT = 0; if (on('fov')) punchV = Math.max(punchV, 11); }
  }
  function updFades(dt) {
    if (fadeDur > 0) {
      fadeT += dt; var k = fadeT < fadeHold ? 1 : 1 - (fadeT - fadeHold) / fadeDur;
      if (k <= 0) { fadeDur = 0; k = 0; }
      op(D.veil, k * k * (3 - 2 * k));
    }
    if (warpDur > 0) {
      warpT += dt; var w = 1 - warpT / warpDur; if (w <= 0) { warpDur = 0; w = 0; }
      op(D.warp, w * 0.95);
    }
    if (flashDur > 0) {
      flashT += dt; var f = 1 - flashT / flashDur; if (f <= 0) { flashDur = 0; f = 0; }
      op(D.flash, f * f);
    }
  }

  // ------------------------------------------------------------------ platskort
  var lastCard = {}, visit = { id: null, rooms: {}, at: 0 }, clock = 0, cardTimer = null;
  function title(t, sub, small, eyebrow) {
    mkDom(); if (!t) return;
    D.card.className = 'feel-card' + (small ? ' small' : '');
    D.cE.textContent = eyebrow || '';
    D.cE.style.display = eyebrow ? '' : 'none';
    // "PORT ASFALT · MARS": del två i accentfärg
    D.cT.innerHTML = '';
    var parts = String(t).split(' · ');
    D.cT.appendChild(document.createTextNode(parts[0]));
    for (var i = 1; i < parts.length; i++) { var s = document.createElement('i'); s.textContent = '·'; D.cT.appendChild(s); D.cT.appendChild(document.createTextNode(parts[i])); }
    D.cS.textContent = sub || ''; D.cS.style.display = sub ? '' : 'none';
    void D.card.offsetWidth;       // starta om animationen (bara när ett kort visas)
    D.card.classList.add('show');
    if (cardTimer) clearTimeout(cardTimer);
    cardTimer = setTimeout(function () { cardTimer = null; if (D.card) D.card.classList.remove('show'); }, 3300);
  }
  function upper(s) { return String(s || '').toLocaleUpperCase('sv-SE'); }
  function bodyName(place) {
    var L = HR.landing, c = L && L.current;
    if (c && c.placeId === place.id) {
      if (c.body && c.body.name) return c.body.name;
      try { var e = HR.world.get(c.site && c.site.body); if (e && e.name) return e.name; } catch (e2) {}
    }
    return '';
  }
  var ROOM_NAMES = { cockpit: 'Cockpit', corridor: 'Korridor', quarters: 'Hytt', workshop: 'Verkstad', common: 'Mäss', cargo: 'Lastrum', airlock: 'Luftsluss' };
  function roomName(id) {
    try { var r = HR.ship && HR.ship.rooms && HR.ship.rooms[id]; if (r && r.name) return r.name; } catch (e) {}
    return ROOM_NAMES[id] || '';
  }
  function cardFor(place) {
    var id = place.id || '', name = place.name || id, b = bodyName(place);
    if (id === 'ship') {
      var r = null; try { r = HR.ship && HR.ship.roomAt ? HR.ship.roomAt(HR.walk.pos.x, HR.walk.pos.z) : null; } catch (e) {}
      if (r) visit.rooms[r] = 1;
      var L = HR.landing && HR.landing.current;
      return { t: 'LYSSNAREN' + (r ? ' · ' + upper(roomName(r)) : ''), s: L ? 'Parkerad' + (bodyName({ id: L.placeId }) ? ' · ' + bodyName({ id: L.placeId }) : '') : 'Fraktare · ombord', e: '' };
    }
    if (id === 'hull') return { t: 'LYSSNAREN · SKROVET', s: 'Magnetstövlar på · vakuum', e: 'RYMDPROMENAD' };
    if (id === 'knutpunkten') return { t: 'KNUTPUNKTEN · JORDBANA', s: 'Hamndäck · alla däremellan', e: 'DOCKAD' };
    if (id === 'port-asfalt') return { t: 'PORT ASFALT · ' + upper(b || 'Mars'), s: 'Rymdhamn', e: 'LANDAD' };
    if (id === 'saucer') return { t: upper(name), s: 'Folklore · påhitt i spelet', e: 'OMBORD' };
    if (id.indexOf('surface:') === 0) {
      var sp = String(name).split(' – ');
      var main = sp.length > 1 ? sp[1] : sp[0], bod = b || (sp.length > 1 ? sp[0] : '');
      return { t: upper(main) + (bod ? ' · ' + upper(bod) : ''), s: (place.tags && place.tags.indexOf('exoplanet') >= 0) ? 'Påhittad yta på en verklig exoplanet' : 'Yta', e: 'LANDAD' };
    }
    if (id.indexOf('world:') === 0) return { t: upper(name) + (b ? ' · ' + upper(b) : ''), s: 'Främmande bosättning · påhitt', e: 'LANDAD' };
    return { t: upper(name) + (b ? ' · ' + upper(b) : ''), s: '', e: '' };
  }

  // ------------------------------------------------------------------ händelser: platser
  var lastEnterAt = -9, pendingCard = null;
  function updCard() {
    var pc = pendingCard; if (!pc || clock < pc.at || seq.kind || dockFade > 0.4) return;
    pendingCard = null;
    if (HR.walk.place === pc.p && HR.state.mode === 'walk') { try { if (pc.p.id === 'ship') pc.c = cardFor(pc.p); } catch (e) {} title(pc.c.t, pc.c.s, false, pc.c.e); }
  }
  function onPlaceEnter(ev) {
    var p = ev && ev.place; if (!p) return;
    var L = HR.landing, inSeq = !!(seq.kind);
    var rapid = clock - lastEnterAt < 0.25; lastEnterAt = clock;
    var kind = p.id === 'knutpunkten' ? 'dock' : (inSeq ? 'land' : 'fade');
    if (!inSeq) fade('fade', p.attached ? 380 : 560);
    if (inSeq) seq.arrived = true;
    // stationen utan landningssekvens: visa dockningsreticeln kort
    if (p.id === 'knutpunkten' && !inSeq && !rapid) dockFlash();
    // nytt besök?
    var sameVisit = visit.id === p.id && clock - visit.at < 2;
    if (!sameVisit) { visit.id = p.id; visit.rooms = {}; }
    visit.at = clock;
    var c = null; try { c = cardFor(p); } catch (e) { HR.fail('feel.card', e); }
    var last = lastCard[p.id];
    var quiet = p.id === 'ship' && last != null && clock - last < 90;   // stå upp ur stolen om och om igen: inget kort
    if (c && !quiet) { lastCard[p.id] = clock; pendingCard = { p: p, c: c, at: clock + 0.22 }; } else pendingCard = null;
    if (!inSeq && kind !== 'dock') HR.bus.emit('transition', { kind: 'fade', in: true, place: p.id, from: 'feel' });
  }
  function onMode(ev) {
    if (!ev || ev.mode !== 'flight') return;
    var inSeq = !!seq.kind;
    if (!inSeq && !tunnel.on) {
      var att = !!(lastExit && lastExit.attached);
      fade(att ? 'fade' : 'warp', att ? 340 : 420);
      HR.bus.emit('transition', { kind: att ? 'fade' : 'warp', in: false, place: lastExit ? lastExit.id : null, from: 'feel' });
    }
    visit.id = null; pendingCard = null;
    if (D.card) D.card.classList.remove('show');
  }
  var lastExit = null;
  function onPlaceExit(ev) { lastExit = ev && ev.place || null; }
  // hyperhopp åt andra moduler (travel.js, combat.js)
  var tunnel = { on: false, t: 0, dur: 1, out: false };
  function onTransition(ev) {
    if (!ev || ev.from === 'feel' || ev.kind !== 'warp') return;
    if (ev.in) { ev.handled = true; tunnel.on = true; tunnel.out = false; tunnel.t = 0; tunnel.dur = ev.duration || 0.85; mkDom(); if (on('fov')) punchV = Math.max(punchV, 6); }
    else if (tunnel.on) { tunnel.out = true; tunnel.t = 0; tunnel.dur = ev.duration || 0.9; flashT = 0; flashDur = 0.3; if (on('fov')) punchV = Math.max(punchV, 14); }
  }
  function updTunnel(dt) {
    if (!tunnel.on) return 0;
    tunnel.t += dt;
    var k;
    if (!tunnel.out) { k = U.clamp(tunnel.t / tunnel.dur, 0, 1); if (tunnel.t > tunnel.dur + 4) tunnel.on = false; }   // säkerhetsventil
    else { k = 1 - U.clamp(tunnel.t / tunnel.dur, 0, 1); if (k <= 0) tunnel.on = false; }
    if (warpDur <= 0) op(D.warp, k * 0.85);
    if (!tunnel.on) op(D.warp, 0);
    return k;
  }
  function onShipRoom(ev) {
    if (!ev || !ev.room || HR.state.mode !== 'walk' || !HR.walk.place || HR.walk.place.id !== 'ship') return;
    if (visit.rooms[ev.room]) return; visit.rooms[ev.room] = 1;
    if (clock - visit.at < 1.2) return;     // precis inkommen: platskortet räcker
    title('LYSSNAREN · ' + upper(roomName(ev.room)), '', true);
  }

  // ------------------------------------------------------------------ landning / start / dockning
  var seq = { kind: null, t: 0, mult: 1, site: null, body: null, dock: false, airy: false, arrived: false, clamped: false, upd: 0 };
  var lastLand = null;
  function seqStart(kind) {
    mkDom();
    var L = HR.landing, s = null, body = null;
    if (kind === 'land') {
      s = lastLand && clock - lastLand.at < 1 ? lastLand.site : null;
      if (!s) { try { var n = L.nearest(); if (n && n.sites && n.sites.length) s = n.sites[0]; } catch (e) {} }
    } else if (L.current) s = L.current.site;
    try { body = s && HR.world.get(s.body); } catch (e) {}
    var pl = null; try { pl = s && HR.places.get(s.placeId); } catch (e) {}
    seq.kind = kind; seq.t = 0; seq.mult = 1; seq.site = s; seq.body = body; seq.arrived = false; seq.clamped = false; seq.upd = 0;
    seq.dock = !!(s && (String(s.body || '').indexOf('station:') === 0 || s.placeId === 'knutpunkten'));
    seq.airy = !!(pl && pl.airy) || !!(s && s.placeId === 'port-asfalt');
    seq.top = seq.dock ? 260 : (seq.airy ? 18400 : 7200);
    D.seq.className = 'feel-seq' + (seq.dock ? ' dock' : '') + (seq.airy ? '' : ' cold') + (kind === 'takeoff' ? ' up' : '');
    txt(D.sLbl, seq.dock ? (kind === 'land' ? 'DOCKNING · LINJERAR' : 'LOSSAR KLÄMMOR') : (kind === 'land' ? 'NEDSTIGNING' : 'UPPSTIGNING') + (body && body.name ? ' · ' + upper(body.name) : ''));
    document.body.classList.add('feel-seqon');
    txt(D.sSub, seq.dock ? 'Knutpunkten · hamndäck 3' : ((s && s.label ? s.label + ' · ' : '') + (seq.airy ? (kind === 'land' ? 'värmesköld' : 'genom atmosfären') : 'bromsraketer')));
    var rk = seq.dock ? 'dock' : kind;
    HR.bus.emit('feel:rumble', { kind: rk, seconds: kind === 'land' ? 3.1 : 1.9 });
    HR.bus.emit('transition', { kind: seq.dock ? 'dock' : 'land', in: false, place: s ? s.placeId : null, from: 'feel', takeoff: kind === 'takeoff' });
    if (kind === 'land' && !seq.dock && on('fov')) punchV = Math.max(punchV, 4);
  }
  function fmtAlt(m) {
    if (seq.dock) return Math.max(0, Math.round(m)) + '';
    if (m >= 1000) return U.fmtNum(m / 1000, 1);
    return String(Math.max(0, Math.round(m / 10) * 10));
  }
  function seqUpdate(dt) {
    var L = HR.landing, busy = !!(L && L.busy);
    if (!seq.kind) return;
    if (!busy && seq.t > 0.05) { seqEnd(); return; }
    seq.t += dt * seq.mult;
    var t = seq.t, p = HR.post.params, a, prog, alt;
    if (seq.kind === 'land') {
      // landing.js: slöjan täcker vid 1,5 s (platsen byggs bakom), nedslag 1,95 s, slöjan borta 3,1 s
      if (seq.arrived && t < 1.5) t = seq.t = 1.5;
      prog = U.clamp(t / 1.95, 0, 1);
      var e = 1 - Math.pow(1 - prog, 2.2);
      alt = seq.top * (1 - e);
      a = t < 0.25 ? t / 0.25 : (t < 1.95 ? 1 : 1 - (t - 1.95) / 0.7);
      op(D.seq, a);
      op(D.heat, seq.dock ? 0 : (0.25 + 0.75 * Math.sin(Math.min(1, prog) * Math.PI)) * (t < 1.95 ? 1 : 0.3));
      if (opt.shake && !seq.dock) p.shake = Math.max(p.shake, 0.15 + 0.5 * prog);
      if (seq.dock) {
        var off = (1 - prog), wob = Math.sin(t * 5.3) * off;
        if (D.cross) D.cross.style.transform = 'translate(' + (-50 + off * 160 + wob * 40).toFixed(1) + '%,' + (-50 - off * 120 + wob * 30).toFixed(1) + '%)';
        if (D.r2) D.r2.style.transform = 'translate(-50%,-50%) rotate(' + (t * 70).toFixed(0) + 'deg) scale(' + (1 + off * 0.6).toFixed(3) + ')';
        if (prog >= 1 && !seq.clamped) {
          seq.clamped = true; D.seq.classList.add('locked'); txt(D.sLbl, 'KLÄMMOR LÅSTA');
          HR.bus.emit('dock:clamp', {}); HR.bus.emit('transition', { kind: 'dock', in: true, place: 'knutpunkten', from: 'feel' }); if (opt.shake) p.shake = Math.max(p.shake, 0.6);
        }
      } else if (prog >= 1 && !seq.clamped) { seq.clamped = true; txt(D.sLbl, 'NEDSLAG'); flashT = 0; flashDur = 0.25; HR.bus.emit('transition', { kind: 'land', in: true, place: seq.site ? seq.site.placeId : null, from: 'feel' }); }
    } else {
      // landing.js: start 0..0.7 s (slöja upp), depart 0.7, slöjan borta 1.9 s
      prog = U.clamp(t / 1.2, 0, 1);
      alt = seq.top * 3 * prog * prog;
      a = t < 0.2 ? t / 0.2 : (t < 1.0 ? 1 : 1 - (t - 1.0) / 0.8);
      op(D.seq, a);
      op(D.heat, (seq.dock ? 0 : 1) * Math.sin(Math.min(1, prog) * Math.PI) * 0.9);
      if (opt.shake) p.shake = Math.max(p.shake, t < 0.7 ? 0.2 + 0.7 * t / 0.7 : 0.2);
      if (t > 0.7 && !seq.clamped) { seq.clamped = true; txt(D.sLbl, seq.dock ? 'LOSSAD' : 'I OMLOPP'); warpT = 0; warpDur = 0.8; if (on('fov')) punchV = Math.max(punchV, 10); }
    }
    seq.upd -= dt;
    if (seq.upd <= 0) {          // text max ~12 gånger/s
      seq.upd = 0.08;
      var h = fmtAlt(alt) + '<small>' + (seq.dock ? 'm' : (alt >= 1000 ? 'km' : 'm')) + '</small>';
      if (D.sAlt && D.sAlt._h !== h) { D.sAlt._h = h; D.sAlt.innerHTML = h; }
      if (D.sBar) D.sBar.style.width = (prog * 100).toFixed(0) + '%';
      op(D.sSkip, seq.mult > 1 ? 0 : 0.55);
    }
    if (seq.t > 8) seqEnd();      // säkerhetsventil
  }
  function seqEnd() {
    seq.kind = null; seq.mult = 1; document.body.classList.remove('feel-seqon');
    op(D.seq, 0); op(D.heat, 0);
    if (D.seq) D.seq.classList.remove('locked');
  }
  function skip() {
    if (!seq.kind || !(HR.landing && HR.landing.busy)) return false;
    seq.mult = 5; return true;
  }
  function wrapLanding() {
    var L = HR.landing; if (!L || L._feelWrapped) return;
    L._feelWrapped = true;
    ['land', 'takeOff'].forEach(function (name) {
      var orig = L[name]; if (typeof orig !== 'function') return;
      L[name] = function (a, b) {
        try { if (name === 'land') { var s = typeof a === 'string' ? (HR.sites && HR.sites.get(a)) : a; lastLand = { site: s || null, at: clock }; } } catch (e) {}
        return orig.apply(this, arguments);
      };
    });
    // skippa: landing.js sekvens går på dt; låt den gå 5x fortare medan spelaren skippar
    for (var i = 0; i < HR.systems.length; i++) {
      var s = HR.systems[i];
      if (s.id === 'landing' && typeof s.update === 'function' && !s._feelWrapped) {
        s._feelWrapped = true;
        var ou = s.update;
        s.update = function (dt, t) { var m = (seq.kind && seq.mult > 1 && HR.landing && HR.landing.busy) ? seq.mult : 1; return ou.call(this, dt * m, t); };
      }
    }
  }
  function dockFlash() {
    // dockning utan landningssekvens (station.js reserv): reticeln låser snabbt
    mkDom();
    seq.kind = null;
    D.seq.className = 'feel-seq dock locked'; txt(D.sLbl, 'KLÄMMOR LÅSTA'); txt(D.sSub, 'Knutpunkten · hamndäck 3');
    if (D.sAlt) { D.sAlt._h = null; D.sAlt.innerHTML = '0<small>m</small>'; } if (D.sBar) D.sBar.style.width = '100%';
    if (D.cross) D.cross.style.transform = 'translate(-50%,-50%)';
    op(D.sSkip, 0); op(D.seq, 1); op(D.heat, 0);
    dockFade = 0.9;
    HR.bus.emit('dock:clamp', {}); HR.bus.emit('transition', { kind: 'dock', in: true, place: 'knutpunkten', from: 'feel' });
  }
  var dockFade = 0;

  // ------------------------------------------------------------------ underlag
  var SURF_WORLD = { raknarna: 'metal', pulsvaktarna: 'crystal', samlarna: 'organic', kvillrarna: 'organic', sistaljusfolket: 'regolith', gryningsvavarna: 'organic', greys: 'metal', mantis: 'organic', nordics: 'crystal' };
  var surfCache = { place: null, val: 'metal' };
  function baseSurface(p) {
    if (!p) return 'metal';
    if (typeof p.surface === 'string') return p.surface;
    var id = p.id || '', tags = p.tags || [];
    function has(x) { return tags.indexOf(x) >= 0; }
    if (id === 'ship') return 'metal';
    if (id === 'hull' || has('hull')) return 'metal';
    if (id === 'knutpunkten' || has('station')) return 'metal';
    if (id === 'port-asfalt' || has('port')) return 'asphalt';
    if (id === 'saucer' || has('saucer')) return 'metal';
    if (id.indexOf('world:') === 0) return SURF_WORLD[id.slice(6)] || 'organic';
    if (id.indexOf('surface:') === 0) {
      var b = id.slice(8);
      if (has('ice') || /europa|enceladus|titan|pluto|ganymed|callisto/.test(b)) return 'ice';
      if (has('gas') || /jupiter|saturn|uranus|neptun/.test(b)) return 'grate';
      if (b === 'earth') return 'sand';
      if (has('desert') || b === 'mars') return 'sand';
      if (p.airy && has('exoplanet')) return 'organic';
      return 'regolith';
    }
    if (has('alien')) return 'organic';
    return 'metal';
  }
  function surfaceNow() {
    var W = HR.walk, p = W && W.place; if (!p) return 'metal';
    if (surfCache.place !== p) { surfCache.place = p; surfCache.val = baseSurface(p); }
    var s = surfCache.val;
    if (p.id === 'ship') {
      var r = null; try { r = HR.ship && HR.ship.room; } catch (e) {}
      if (r === 'cargo' || r === 'corridor' || r === 'workshop') return 'grate';
      return 'metal';
    }
    // står på en låda/ramp ovanför marken på en yta -> metall
    if (s !== 'metal' && s !== 'grate' && p.groundAt) {
      try { var g = p.groundAt(W.pos.x, W.pos.z, W.pos.y); if (g != null && isFinite(g) && W.pos.y - g > 0.12) return 'metal'; } catch (e) {}
    }
    return s;
  }

  // ------------------------------------------------------------------ kamera till fots
  var wk = { prevGround: true, prevVy: 0, dip: 0, dipV: 0, roll: 0, step: null, fallFrom: 0, sway: 0, airT: 0 };
  var _up = new V3(), _right = new V3(), _q = new THREE.Quaternion(), _zAxis = new V3(0, 0, 1), _xAxis = new V3(1, 0, 0);
  function walkCam(dt) {
    var W = HR.walk, p = W.place, cam = HR.camera; if (!p || !p.group) return 0;
    var g = p.gravity == null ? 9.8 : p.gravity, v = W.vel, hs = Math.hypot(v.x, v.z);
    var top = W.speed * (W.speedMul || 1), run = hs > top * 1.3;
    var grp = p.group;
    _up.set(0, 1, 0).applyQuaternion(grp.quaternion);
    var sy = Math.sin(W.yaw), cy = Math.cos(W.yaw);
    _right.set(cy, 0, -sy).applyQuaternion(grp.quaternion);
    var dy = 0, dx = 0, roll = 0, pitch = 0;
    // core lägger redan en lodrät gungning; med headBob av tar vi bort den
    var coreBob = g !== 0 && W.grounded ? Math.sin(W.bob * 2) * 0.035 * Math.min(1, hs / 4) : 0;
    var bobOK = on('bob') && g !== 0;
    if (!bobOK) { if (!(HR.settings && HR.settings.baseFov) || opt.bob) dy -= coreBob; }   // settings.js tar själv bort core:s gungning när headBob är av
    else if (W.grounded) {
      var k = Math.min(1, hs / 4) * (run ? 1.25 : 1);
      dx += Math.sin(W.bob) * 0.022 * k;            // sidled: ett varv per två steg
      dy += coreBob * (run ? 0.35 : 0);             // lite mer studs när man springer
      roll += Math.sin(W.bob) * 0.0045 * k;
    }
    // strafe-roll (lokal sidhastighet)
    if (on('roll')) {
      var lat = (v.x * cy - v.z * sy) / Math.max(1, top);   // höger = +
      wk.roll = U.damp(wk.roll, -U.clamp(lat, -1.6, 1.6) * 0.016, 7, dt);
      roll += wk.roll;
    } else wk.roll = 0;
    // nedslag efter hopp/fall
    if (g !== 0) {
      if (!W.grounded) { wk.airT += dt; wk.prevVy = Math.min(wk.prevVy, v.y); }
      if (W.grounded && !wk.prevGround) {
        var imp = -wk.prevVy;
        if (imp > 2.2 && wk.airT > 0.12) {
          if (on('dip')) wk.dipV -= Math.min(2.4, imp * 0.22);
          if (opt.shake && imp > 9) HR.post.params.shake = Math.max(HR.post.params.shake, Math.min(2, imp * 0.08));
          HR.bus.emit('step', { surface: surfaceNow(), run: imp > 6, land: true });
        }
        wk.prevVy = 0; wk.airT = 0;
      }
      if (W.grounded) wk.prevVy = 0;
    }
    wk.prevGround = W.grounded;
    // fjäder för dippen
    var acc = -90 * wk.dip - 13 * wk.dipV; wk.dipV += acc * dt; wk.dip += wk.dipV * dt;
    if (Math.abs(wk.dip) < 1e-4 && Math.abs(wk.dipV) < 1e-3) { wk.dip = 0; wk.dipV = 0; }
    wk.dip = U.clamp(wk.dip, -0.3, 0.1);
    dy += wk.dip; pitch += wk.dip * 0.12;
    // fotsteg: ett nedslag per lägsta punkt i gungningen (core: bobY = sin(bob*2))
    if (g !== 0 && W.grounded && hs > 0.6) {
      var idx = Math.floor((W.bob * 2 - 1.5 * Math.PI) / (2 * Math.PI));
      if (wk.step === null) wk.step = idx;
      else if (idx !== wk.step) { wk.step = idx; HR.bus.emit('step', { surface: surfaceNow(), run: run }); }
    } else if (!W.grounded) wk.step = null;
    // använd
    if (dx || dy) { cam.position.addScaledVector(_right, dx).addScaledVector(_up, dy); }
    if (roll || pitch) {
      if (pitch) { _q.setFromAxisAngle(_xAxis, pitch); cam.quaternion.multiply(_q); }
      if (roll) { _q.setFromAxisAngle(_zAxis, roll); cam.quaternion.multiply(_q); }
    }
    if (dx || dy || roll || pitch) cam.updateMatrixWorld(true);
    return run && on('fov') ? 5 : 0;
  }

  // ------------------------------------------------------------------ FOV (respekterar core:s resize)
  var fovSet = null, fovKick = 0, fovCur = 0;
  function applyFov(kick) {
    var cam = HR.camera; if (!cam) return;
    var base = (fovSet !== null && Math.abs(cam.fov - fovSet) < 1e-4) ? fovSet - fovKick : cam.fov;
    if (Math.abs(kick) < 0.01) kick = 0;
    if (kick === fovKick && fovSet !== null && Math.abs(cam.fov - fovSet) < 1e-4) return;
    fovKick = kick; fovSet = base + kick;
    cam.fov = fovSet; cam.updateProjectionMatrix();
  }

  // ------------------------------------------------------------------ fartstrimmor i flygning
  var streak = null, SN = 0, sPos = null, sDir = new V3(), sI = 0, _t = new V3(), _p = new V3(), _n1 = new V3(), _n2 = new V3();
  function mkStreaks() {
    SN = HR.lowPower ? 70 : 140;
    sPos = new Float32Array(SN * 3);
    var geo = new THREE.BufferGeometry();
    var pos = new Float32Array(SN * 6), col = new Float32Array(SN * 6);
    for (var i = 0; i < SN; i++) {
      col[i * 6] = 0.75; col[i * 6 + 1] = 0.85; col[i * 6 + 2] = 1.0;    // huvud ljust
      col[i * 6 + 3] = 0; col[i * 6 + 4] = 0; col[i * 6 + 5] = 0;        // svans svart (additivt = osynlig)
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    var mat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, fog: false });
    streak = new THREE.LineSegments(geo, mat); streak.frustumCulled = false; streak.visible = false; streak.name = 'feel:streaks'; streak.renderOrder = 5;
    HR.scene.add(streak);
    sDir.set(0, 0, -1);
    for (var j = 0; j < SN; j++) respawn(j, true);
  }
  function respawn(i, anywhere) {
    // slumpad punkt i en cylinder runt färdriktningen, framför (eller var som helst första gången)
    _n1.set(1, 0, 0); if (Math.abs(sDir.x) > 0.9) _n1.set(0, 1, 0);
    _n2.crossVectors(sDir, _n1).normalize(); _n1.crossVectors(_n2, sDir).normalize();
    var a = Math.random() * Math.PI * 2, r = 5 + Math.pow(Math.random(), 0.6) * 38, along = anywhere ? (Math.random() * 2 - 1) * 90 : 70 + Math.random() * 25;
    _p.copy(sDir).multiplyScalar(along).addScaledVector(_n1, Math.cos(a) * r).addScaledVector(_n2, Math.sin(a) * r);
    sPos[i * 3] = _p.x; sPos[i * 3 + 1] = _p.y; sPos[i * 3 + 2] = _p.z;
  }
  var tunnelK = 0;
  function streaks(dt) {
    if (!HR.scene) return;
    if (!streak) { try { mkStreaks(); } catch (e) { HR.fail('feel.streaks', e); streak = false; } }
    if (!streak) return;
    var P = HR.player, S = HR.state, pp = HR.post.params;
    var flying = S.started && S.mode === 'flight';
    var sp = P.speed || 0, cruise = (P.cruise || 150) * (P.speedMul || 1);
    var target = 0;
    if (flying && on('streaks')) {
      target = U.clamp((sp - cruise * 1.15) / (cruise * 2.4), 0, 1) * (P.boosting ? 1 : 0.55) + Math.min(0.6, (pp.warp || 0) * 0.8) + tunnelK;
    }
    sI = U.damp(sI, U.clamp(target, 0, 1), target > sI ? 3 : 5, dt);
    if (sI < 0.01) { if (streak.visible) streak.visible = false; return; }
    streak.visible = true;
    if (sp > 1) { _t.copy(P.velocity).multiplyScalar(1 / sp); sDir.lerp(_t, 1 - Math.exp(-8 * dt)).normalize(); }
    var vis = 40 + Math.min(sp, 2000) * 0.32 + tunnelK * 260, len = U.clamp(sp * 0.022, 1.5, 22) * (0.4 + sI * 0.8);
    var arr = streak.geometry.attributes.position.array;
    for (var i = 0; i < SN; i++) {
      var o = i * 3;
      sPos[o] -= sDir.x * vis * dt; sPos[o + 1] -= sDir.y * vis * dt; sPos[o + 2] -= sDir.z * vis * dt;
      var al = sPos[o] * sDir.x + sPos[o + 1] * sDir.y + sPos[o + 2] * sDir.z;
      var r2 = sPos[o] * sPos[o] + sPos[o + 1] * sPos[o + 1] + sPos[o + 2] * sPos[o + 2] - al * al;
      if (al < -40 || r2 > 2200 || r2 < 9 || al > 100) respawn(i, false);
      var q = i * 6;
      arr[q] = sPos[o]; arr[q + 1] = sPos[o + 1]; arr[q + 2] = sPos[o + 2];
      arr[q + 3] = sPos[o] + sDir.x * len; arr[q + 4] = sPos[o + 1] + sDir.y * len; arr[q + 5] = sPos[o + 2] + sDir.z * len;
    }
    streak.geometry.attributes.position.needsUpdate = true;
    streak.position.copy(HR.camera.position);
    streak.material.opacity = sI * 0.85;
  }

  // ------------------------------------------------------------------ återkoppling
  var uiLast = { confirm: -9, reward: -9, alert: -9 };
  function ui(kind) {
    if (clock - uiLast[kind] < (kind === 'confirm' ? 0.12 : 0.4)) return;
    uiLast[kind] = clock; HR.bus.emit('ui', { kind: kind });
  }
  function pulse(color) {
    var r = document.getElementById('reticle'); if (!r || !r.animate) return;
    try {
      r.animate([
        { transform: 'scale(1)', borderColor: color || 'rgba(255,179,71,1)', boxShadow: '0 0 0 0 rgba(255,179,71,.7)' },
        { transform: 'scale(1.9)', borderColor: color || 'rgba(255,179,71,.9)', boxShadow: '0 0 14px 4px rgba(255,179,71,.35)', offset: 0.35 },
        { transform: 'scale(1)', boxShadow: '0 0 0 0 rgba(255,179,71,0)' }
      ], { duration: 300, easing: 'ease-out' });
    } catch (e) {}
  }
  function onInteract() { pulse(); ui('confirm'); }
  function onDiscover(ev) {
    ui('reward');
    if (!F.enabled) return;
    mkDom(); flashT = 0; flashDur = opt.reduce ? 0.25 : 0.45;
    if (on('fov')) punchV = Math.min(punchV, -4);    // "hit-stop": kort zoom in som fjädrar tillbaka
    if (opt.shake && !opt.reduce) HR.post.params.shake = Math.max(HR.post.params.shake, 0.35);
    pulse('rgba(255,230,160,1)');
  }
  function wrapToast() {
    var UI = HR.ui; if (!UI || typeof UI.toast !== 'function' || UI.toast._feel) return;
    var orig = UI.toast;
    var w = function (text, tone) {
      var r = orig.apply(this, arguments);
      try { ui(tone === 'warn' || tone === 'bad' || tone === 'alert' ? 'alert' : 'reward'); } catch (e) {}
      return r;
    };
    w._feel = true; UI.toast = w;
  }

  // ------------------------------------------------------------------ inmatning (bara lyssna, blockera aldrig)
  function onPointer(e) {
    if (seq.kind) skip();
    // flygknapparna i #prompt sänder inte 'interact'
    try {
      if (HR.state.mode === 'flight' && e.target && e.target.closest && e.target.closest('#prompt .pbtn')) { pulse(); ui('confirm'); }
    } catch (x) {}
  }
  function onKey(e) {
    if (e.repeat) return;
    if (seq.kind && (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape')) skip();
    if (HR.state.mode === 'flight' && (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'KeyG') && !HR.state.modal) {
      var pe = document.getElementById('prompt');
      if (pe && pe.children.length && !(e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))) { pulse(); ui('confirm'); }
    }
  }

  // ------------------------------------------------------------------ modul
  var F = HR.feel = {
    enabled: true,
    fade: function (kind, ms) { fade(kind || 'fade', ms); HR.bus.emit('transition', { kind: kind === 'warp' ? 'warp' : 'fade', in: true, place: HR.walk && HR.walk.place ? HR.walk.place.id : null, from: 'feel' }); },
    title: function (t, sub, small) { title(t, sub, small); },
    surface: function () { return surfaceNow(); },
    punch: function (deg) { if (on('fov')) punchV = deg > 0 ? Math.max(punchV, deg) : Math.min(punchV, deg); },
    skip: skip
  };
  var wasBusy = false;
  HR.register({
    id: 'feel',
    init: function () {
      readSettings();
      try { mkDom(); } catch (e) { HR.fail('feel.dom', e); }
      HR.bus.on('place:enter', onPlaceEnter);
      HR.bus.on('mode', onMode);
      HR.bus.on('place:exit', onPlaceExit);
      HR.bus.on('transition', onTransition);
      HR.bus.on('ship:room', onShipRoom);
      HR.bus.on('interact', onInteract);
      HR.bus.on('discover', onDiscover);
      HR.bus.on('quest:done', function () { ui('reward'); });
      HR.bus.on('settings', readSettings);
      HR.bus.on('ready', function () { readSettings(); wrapLanding(); wrapToast(); });
      wrapToast();
      window.addEventListener('pointerdown', onPointer, { capture: true, passive: true });
      window.addEventListener('keydown', onKey, true);
    },
    update: function (dt, t) {
      clock += dt;
      // landningssekvens: följ landing.busy
      var L = HR.landing, busy = !!(L && L.busy);
      if (busy && !wasBusy) { if (!L._feelWrapped) wrapLanding(); seqStart(HR.state.mode === 'walk' ? 'takeoff' : 'land'); }
      wasBusy = busy;
      seqUpdate(dt);
      if (dockFade > 0) { dockFade -= dt; op(D.seq, U.clamp(dockFade / 0.5, 0, 1)); if (dockFade <= 0 && !seq.kind) op(D.seq, 0); }
      updFades(dt); updCard();
      tunnelK = updTunnel(dt);
      // kamera
      var kick = 0;
      if (HR.state.mode === 'walk' && HR.walk && HR.walk.active) { if (F.enabled) kick = walkCam(dt); }
      else if (HR.state.mode === 'flight' && on('fov')) {
        var P = HR.player, cruise = (P.cruise || 150) * (P.speedMul || 1);
        if (P.boosting) kick = 7 * U.clamp(P.speed / (cruise * 2.5), 0, 1);
        kick += tunnelK * 10;
      }
      if (F.enabled) streaks(dt); else if (streak) streak.visible = false;
      punchV = U.damp(punchV, 0, 4.5, dt);
      fovCur = U.damp(fovCur, kick, kick > fovCur ? 3.5 : 2.5, dt);
      applyFov(opt.reduce ? 0 : fovCur + punchV);
    }
  });
})();
