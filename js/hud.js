/* Hyperrealm — hud.js
   Det som gör rymden klickbar och läsbar: statusrad, världsmarkörer, kantpilar, målkort,
   text under siktet, hjälpläge, autopilotbanderoll, upptäcktsnotiser och dödsblink.
   Skapar inga entiteter och inga egna upptäckter. Lyssnar på: select, autopilot, arrive, death,
   discover, score, time, freq, resize, panel. */
(function () {
  'use strict';
  var HR = window.HR, THREE = HR.THREE, U = HR.util;

  var MAXM = 14, MAXLBL = 6, RET_ANG = 4 * Math.PI / 180;
  var SECRET = { civ: 1, echo: 1, source: 1 };

  // ---------- CSS ----------
  var CSS = [
    '.hud-strip{display:flex;align-items:stretch;height:40px;width:fit-content;max-width:100%;background:var(--glass);border:1px solid var(--line);border-radius:10px;overflow:hidden;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}',
    '.hud-cell{appearance:none;-webkit-appearance:none;background:none;border:0;border-left:1px solid var(--line);margin:0;padding:0 9px;color:var(--text);display:flex;flex-direction:column;justify-content:center;gap:2px;text-align:left;min-width:0;flex:0 0 auto;font:inherit}',
    '.hud-cell:first-child{border-left:0}',
    'button.hud-cell{cursor:pointer}',
    'button.hud-cell:hover{background:rgba(255,255,255,.05)}',
    '.hud-cap{font:600 9px/1.35 var(--f-mono);letter-spacing:.06em;text-transform:uppercase;color:var(--dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:5px}',
    '.hud-val{font:600 12.5px/1.25 var(--f-display);letter-spacing:.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.hud-val.mono{font:500 12px/1.25 var(--f-mono);letter-spacing:0}',
    '.hud-epoch{flex:1 1 60px}',
    '.hud-score .hud-val{color:var(--signal);transition:transform .25s,color .25s;transform-origin:left center}',
    '.hud-score.hud-bump .hud-val{transform:scale(1.25);color:#fff}',
    '.hud-dot{width:7px;height:7px;border-radius:50%;background:var(--dim);flex:none;transition:background .2s,box-shadow .2s}',
    '.hud-dot.on{background:var(--ok);box-shadow:0 0 8px var(--ok)}',
    '.hud-bar{width:44px;height:6px;border-radius:3px;background:rgba(255,255,255,.12);overflow:hidden;margin:3px 0}',
    '.hud-bar i{display:block;width:100%;height:100%;background:var(--cold);transform-origin:left center;transform:scaleX(0)}',
    '.hud-thrust.hud-boost .hud-bar i{background:var(--signal)}',
    '.hud-thrust.hud-boost .hud-cap{color:var(--signal)}',
    '.hud-clock .hud-val{color:var(--signal)}',
    '@media (max-width:560px){.hud-strip{width:100%}.hud-cell{padding:0 7px}.hud-bar{width:34px}}',
    '@media (max-height:480px){.hud-cell{padding:0 7px}.hud-bar{width:34px}}',
    '.hud-strip.hud-tight .hud-thrust{display:none}',

    /* markörer */
    '.hud-mk{position:absolute;left:0;top:0;width:40px;height:40px;margin:-20px 0 0 -20px;pointer-events:none;will-change:transform;--c:#dfe6f5;--d:18px;transition:opacity .25s}',
    '.hud-mk.hud-off{opacity:0 !important;pointer-events:none;visibility:hidden}',
    '.hud-ring{position:absolute;left:50%;top:50%;width:var(--d);height:var(--d);margin:calc(var(--d) / -2) 0 0 calc(var(--d) / -2);border:1.5px solid var(--c);border-radius:50%;box-shadow:0 0 8px rgba(0,0,0,.6),inset 0 0 6px rgba(0,0,0,.35);pointer-events:none}',
    '.hud-mk.hud-big .hud-ring{display:none}',
    '.hud-lbl{position:absolute;top:50%;left:calc(50% + var(--d) / 2 + 6px);transform:translateY(-50%);font:600 11px/1.1 var(--f-display);letter-spacing:.05em;color:var(--c);white-space:nowrap;text-shadow:0 1px 3px #000,0 0 8px #000;pointer-events:none;display:none}',
    '.hud-mk.hud-haslbl .hud-lbl{display:block}',
    '.hud-mk.hud-flip .hud-lbl{left:auto;right:calc(50% + var(--d) / 2 + 6px)}',
    '.hud-mk.hud-big .hud-lbl{left:50%;right:auto;top:calc(50% + 26px);transform:translateX(-50%)}',
    '.hud-k-star{--c:#fff1d6}.hud-k-planet{--c:#b9dcc4}.hud-k-deep{--c:#f3bccb}.hud-k-source{--c:#7fd6ff}.hud-k-bh{--c:#ffb347}.hud-k-wh{--c:#5fe0c8}.hud-k-civ{--c:#c58bff}.hud-k-echo{--c:#9ec9e6}.hud-k-hyper{--c:#e2a8ff}',
    '.hud-k-wh .hud-ring{border-color:#5fe0c8 #b58bff #5fe0c8 #b58bff}',
    '.hud-k-echo .hud-ring{border-style:dashed}',
    '.hud-mk.hud-unk{--c:#97a2b8}',
    '.hud-mk.hud-unk .hud-ring{border-radius:2px;transform:rotate(45deg);border-width:1px;width:12px;height:12px;margin:-6px 0 0 -6px}',
    '.hud-mk.hud-unk .hud-lbl{left:calc(50% + 14px)}',
    '.hud-mk.hud-unk.hud-flip .hud-lbl{left:auto;right:calc(50% + 14px)}',
    '.hud-mk.hud-sel .hud-ring{border-width:2px;box-shadow:0 0 0 3px rgba(0,0,0,.35),0 0 14px var(--c)}',
    '.hud-mk.hud-sel .hud-ring::after{content:"";position:absolute;inset:-7px;border:1px dashed var(--c);border-radius:50%;opacity:.7;animation:hudspin 9s linear infinite}',
    '.hud-mk.hud-unk.hud-sel .hud-ring::after{border-radius:2px}',
    '.hud-mk.hud-lock .hud-ring{box-shadow:0 0 0 2px var(--ok),0 0 12px var(--ok)}',
    '.hud-mk.hud-sel .hud-lbl{color:#fff}',
    '@keyframes hudspin{to{transform:rotate(360deg)}}',

    /* kantpilar */
    '.hud-ptr{position:absolute;left:0;top:0;width:44px;height:44px;margin:-22px 0 0 -22px;pointer-events:auto;cursor:pointer;will-change:transform;--c:var(--signal)}',
    '.hud-ptr.hud-off{visibility:hidden;pointer-events:none}',
    '.hud-ptr.hud-ap{--c:var(--cold)}',
    '.hud-arw{position:absolute;left:50%;top:50%;width:0;height:0;margin:-8px 0 0 -6px;border-left:14px solid var(--c);border-top:8px solid transparent;border-bottom:8px solid transparent;filter:drop-shadow(0 0 4px rgba(0,0,0,.9))}',
    '.hud-pd{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font:600 10px/1.15 var(--f-mono);color:var(--c);white-space:nowrap;text-shadow:0 1px 3px #000,0 0 6px #000;text-align:center;pointer-events:none}',

    /* MÅL-pil: var det aktuella målet finns (från HR.story.target) */
    '.hud-obj{position:absolute;left:0;top:0;width:44px;height:44px;margin:-22px 0 0 -22px;pointer-events:none;will-change:transform;--c:#8fe3a2}',
    '.hud-obj.hud-off{visibility:hidden}',
    '.hud-obj.hud-tap{pointer-events:auto;cursor:pointer}',
    '.hud-obj i{position:absolute;left:50%;top:50%;width:0;height:0;margin:-8px 0 0 -6px;border-left:14px solid var(--c);border-top:8px solid transparent;border-bottom:8px solid transparent;filter:drop-shadow(0 0 5px rgba(0,0,0,.9))}',
    '.hud-obj b{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font:700 9.5px/1.15 var(--f-mono);letter-spacing:.08em;color:var(--c);white-space:nowrap;text-shadow:0 1px 3px #000,0 0 6px #000;text-align:center}',
    '.hud-obj.hud-on i{border:2px dashed var(--c);border-radius:50%;width:26px;height:26px;margin:-15px 0 0 -15px;transform:none !important;animation:hudspin 7s linear infinite}',
    '.hud-obj.hud-on b{transform:translate(-50%,-44px) !important}',
    '@media (prefers-reduced-motion:reduce){.hud-obj.hud-on i{animation:none}}',
    /* stående mobil: kontextknapparna ligger över ADA:s pratbubbla i stället för bakom den */
    '@media (max-width:560px){body.touch #prompt{z-index:8}}',
    '.hud-strip .hud-hidden{display:none}',

    /* autopilotbanderoll */
    '.hud-banner{position:absolute;left:50%;top:calc(50% + 66px);transform:translateX(-50%);max-width:calc(100% - 24px);display:flex;align-items:center;gap:8px;padding:0 4px 0 12px;height:28px;border-radius:14px;border:1px solid rgba(127,214,255,.55);background:var(--glass);color:var(--cold);font:600 11px/1 var(--f-display);letter-spacing:.08em;pointer-events:auto;cursor:pointer;white-space:nowrap}',
    '.hud-banner::before{content:"";position:absolute;inset:-7px 0}',
    '@media (max-height:480px){.hud-banner{top:calc(50% - 64px)}}',
    '.hud-banner b{font:500 11px/1 var(--f-mono);color:var(--text);letter-spacing:0;overflow:hidden;text-overflow:ellipsis}',
    '.hud-banner i{font-style:normal;width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.08);color:var(--text);font-size:13px;flex:none}',

    /* under siktet */
    '.hud-ret{position:fixed;left:50%;top:calc(50% + 20px);transform:translateX(-50%);width:min(280px,calc(100% - 24px));text-align:center;pointer-events:none}',
    '.hud-retname{font:600 11px/1.2 var(--f-display);letter-spacing:.08em;color:var(--text);text-shadow:0 1px 3px #000,0 0 8px #000;min-height:13px;opacity:0;transition:opacity .15s}',
    '.hud-retname.on{opacity:.95}',
    '.hud-rethint{margin-top:4px;font:500 11px/1.25 var(--f-mono);color:var(--signal);text-shadow:0 1px 3px #000,0 0 8px #000;opacity:0;transition:opacity .3s}',
    '.hud-rethint.on{opacity:1;animation:hudblink 1.6s ease-in-out infinite}',
    '@keyframes hudblink{50%{opacity:.55}}',

    /* dödsblink */
    '.hud-death{position:fixed;inset:0;background:radial-gradient(ellipse at 50% 50%,rgba(40,4,2,.75),#000);opacity:0;pointer-events:none}',
    '.hud-death.on{animation:huddeath 1.7s ease-out}',
    '@keyframes huddeath{0%{opacity:0}12%{opacity:1}55%{opacity:.9}100%{opacity:0}}',

    /* målkort */
    '.hud-card{width:300px;max-width:100%;background:var(--glass);border:1px solid var(--line);border-left:3px solid var(--c,var(--line));border-radius:var(--r);padding:6px 8px 9px 11px;-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);box-shadow:0 10px 30px rgba(0,0,0,.5);--c:#dfe6f5;touch-action:pan-y}',
    '.hud-chead{display:flex;align-items:center;gap:2px}',
    '.hud-cname{flex:1 1 auto;min-width:0;font:700 14.5px/1.2 var(--f-display);letter-spacing:.04em;color:var(--text);overflow-wrap:anywhere;padding:4px 0}',
    '.hud-ibtn{flex:none;width:40px;height:40px;margin:-2px -2px -2px 0;border:0;background:none;color:var(--dim);font:600 17px/1 var(--f-body);cursor:pointer;border-radius:8px}',
    '.hud-ibtn:hover{color:var(--text);background:rgba(255,255,255,.06)}',
    '.hud-cmeta{display:flex;align-items:center;gap:7px;flex-wrap:wrap;font:600 10.5px/1 var(--f-mono);letter-spacing:.08em;text-transform:uppercase;color:var(--c)}',
    '.hud-cdist{margin-top:7px;font:500 12px/1.3 var(--f-mono);color:var(--text)}',
    '.hud-cdist span{color:var(--dim)}',
    '.hud-cdesc{margin-top:7px;font-size:13px;line-height:1.4;color:#cdd1da;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:4;overflow:hidden;cursor:pointer}',
    '.hud-cdesc.hud-open{display:block;max-height:34vh;overflow:auto;-webkit-line-clamp:unset}',
    '.hud-cnote{margin-top:7px;font-size:12.5px;line-height:1.35;color:var(--dim)}',
    '.hud-cbtns{display:flex;gap:6px;margin-top:9px;flex-wrap:wrap}',
    '.hud-cbtns .btn{min-height:40px;padding:8px 10px;font-size:12.5px;flex:1 1 auto}',
    '.hud-card.hud-min{width:auto;padding:0 2px 0 10px;border-radius:22px;border-left-width:1px}',
    '.hud-card.hud-min .hud-cmeta,.hud-card.hud-min .hud-cdesc,.hud-card.hud-min .hud-cnote,.hud-card.hud-min .hud-cbtns,.hud-card.hud-min .hud-cdist{display:none}',
    '.hud-card.hud-min .hud-cname{font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:130px;cursor:pointer}',
    '.hud-pilld{display:none;font:500 11px/1 var(--f-mono);color:var(--dim);white-space:nowrap;margin:0 2px 0 6px}',
    '.hud-card.hud-min .hud-pilld{display:block}',
    '.hud-card.hud-min .hud-cdot{display:block}',
    '.hud-cdot{display:none;width:9px;height:9px;border-radius:50%;border:1.5px solid var(--c);margin-right:7px;flex:none}',
    'body.touch .hud-card{width:230px}',
    'body.touch .hud-card.hud-min{width:auto;max-width:230px}',
    'body.touch .hud-cdesc{-webkit-line-clamp:3;font-size:12.5px}',
    'body.touch .hud-card.hud-float{position:absolute;left:0;bottom:var(--hud-b,60px);max-height:var(--hud-mh,260px);overflow-y:auto;width:230px;max-width:calc(100vw - 20px)}',
    'body.touch .hud-card.hud-float.hud-min{width:max-content;max-width:230px}',
    '.hud-card.hud-float .hud-cdesc{-webkit-line-clamp:1}',
    'body.touch .hud-cname{font-size:13.5px}',
    '@media (max-height:480px){body.touch .hud-card{width:204px;max-height:calc(100vh - 116px);overflow-y:auto}.hud-cbtns{gap:4px}.hud-cbtns .btn{padding:8px 3px;font-size:12px}body.touch .hud-cdesc{-webkit-line-clamp:2}.hud-cdesc.hud-open{max-height:22vh}}',

    /* hjälpläge */
    'body.helpmode [data-help]{outline:1.5px dotted var(--cold);outline-offset:2px;cursor:help}',
    'body.helpmode .hud-mk[data-help]{outline:none}',
    'body.helpmode .hud-mk .hud-ring{outline:1.5px dotted var(--cold);outline-offset:3px}',
    '@media (prefers-reduced-motion:reduce){.hud-mk.hud-sel .hud-ring::after,.hud-rethint.on{animation:none}}'
  ].join('\n');

  // ---------- hjälpare ----------
  var KIND = {
    star: ['star', 'Stjärna', '✦'], planet: ['planet', 'Planet', '●'], deep: ['deep', 'Djuprymdsobjekt', '◎'],
    galaxy: ['deep', 'Galax', '◎'], nebula: ['deep', 'Nebulosa', '◎'], source: ['source', 'Radiokälla', '≈'],
    pulsar: ['source', 'Pulsar', '≈'], echo: ['echo', 'Eko', '≋'], blackhole: ['bh', 'Svart hål', '◉'], bh: ['bh', 'Svart hål', '◉'],
    wormhole: ['wh', 'Maskhål', '◍'], wh: ['wh', 'Maskhål', '◍'], civ: ['civ', 'Civilisation', '▲'], hyper: ['hyper', 'Hyperrealm-fenomen', '◆']
  };
  var KIND_DEF = ['star', 'Objekt', '○'];
  function kindOf(e) {
    var k = KIND[e.kind]; if (k) return k;
    var pre = String(e.id || '').split(':')[0];
    return KIND[pre] || KIND_DEF;
  }
  function secretKind(e) { return !!SECRET[e.kind] || !!SECRET[String(e.id || '').split(':')[0]]; }
  function known(e) { return !!HR.state.discoveries[e.id]; }
  function shownName(e) { return (!known(e) && secretKind(e)) ? 'Okänt objekt' : (e.name || 'Objekt'); }
  function fmtDist(d) { return isFinite(d) ? U.fmtNum(Math.round(d), 0) : '–'; }
  function sv(n, d) { return Number(n).toLocaleString('sv-SE', { minimumFractionDigits: 0, maximumFractionDigits: d }); }
  function fmtLy(ly) {
    if (!(ly > 0) || !isFinite(ly)) return '';
    var v, one;
    if (ly >= 1e9) { v = sv(ly / 1e9, 1); one = v === '1'; return v + (one ? ' miljard' : ' miljarder') + ' ljusår'; }
    if (ly >= 1e6) { v = sv(ly / 1e6, 1); one = v === '1'; return v + (one ? ' miljon' : ' miljoner') + ' ljusår'; }
    if (ly >= 100) return sv(Math.round(ly), 0) + ' ljusår';
    if (ly >= 0.1) return sv(ly, 1) + ' ljusår';
    return sv(ly, 4) + ' ljusår';
  }
  function shortEpoch(name) {
    if (!name) return '–';
    var s = String(name).split(' – ')[0];
    if (s.length > 24) s = s.split(' och ')[0];
    return s;
  }
  function openPanel(ids) {
    for (var i = 0; i < ids.length; i++) { var p = HR.ui.panel(ids[i]); if (p) { p.open(); return true; } }
    return false;
  }

  // ---------- tillstånd ----------
  var el, cam, vw = 1, vh = 1, tanH = 1, aspect = 1;
  var tv = new THREE.Vector3(), pX = 0, pY = 0, pCx = 0, pCy = 0, pBehind = false, pAng = 0, pDist = 0;
  var sTop = 60, sBot = 700, sL = 12, sR = 1200, barBottom = 56, panelBottom = 0;
  var nodes = [], ptrs = [], stamp = 0;
  var topE = new Array(MAXM), topS = new Float32Array(MAXM), topX = new Float32Array(MAXM), topY = new Float32Array(MAXM), topD = new Float32Array(MAXM), topN = 0;
  var lblX = new Float32Array(MAXM), lblY = new Float32Array(MAXM), lblN = 0;
  var retEnt = null, retShown = null, hintOn = false, hintHit = 0, hintMiss = 0;
  var S = {}, sc = { shown: 0, target: 0, from: 0, t: 1, bumpT: 0 }, lastDelta = null;
  var st = { dirtyEpoch: true, dirtyFreq: true, thrust: -1, boost: null, lock: null, clock: null, scoreTxt: '', tight: false }, stripW = 0;
  var cardFloat = false, floatB = null, floatMh = null;
  var card = {}, cardEnt = null, cardMin = false, userMin = null, cardDescOpen = false, cardDistTxt = '';
  var banner = null, bannerName = null, bannerTxt = '';
  var aim = null, aimT = 0, mtx = new THREE.Matrix4(), qT = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  var helpOn = false, helpBtn = null, deathEl = null, retName = null, retHint = null;
  var tick5 = 0, tick4 = 0, tick1 = 9, tick10 = 0, objTick = 0;
  var objP = null, objT = null, objW = new THREE.Vector3(), objTxt = '', objOn = null, objX = -1e5, objY = -1e5, objA = 99;

  function proj(pos) {
    tv.copy(pos).applyMatrix4(cam.matrixWorldInverse);
    pDist = tv.length(); pBehind = tv.z > -0.01; pCx = tv.x; pCy = tv.y;
    var iz = 1 / Math.max(0.01, -tv.z);
    pX = (tv.x * iz / (tanH * aspect) * 0.5 + 0.5) * vw; pY = (-tv.y * iz / tanH * 0.5 + 0.5) * vh;
    pAng = Math.atan2(Math.sqrt(tv.x * tv.x + tv.y * tv.y), -tv.z);
  }
  function inSafe(x, y) {
    if (x < sL || x > sR || y < sTop || y > sBot) return false;
    if (HR.isTouch && y > vh - 140 && (x < 150 || x > vw - 190)) return false;
    return true;
  }
  function measure() {
    var v = HR.view || { w: window.innerWidth, h: window.innerHeight }; vw = v.w; vh = v.h;
    var bar = document.getElementById('bar');
    if (bar) { var r = bar.getBoundingClientRect(); if (r.bottom > 0) barBottom = r.bottom; }
    sTop = barBottom + 14; sBot = vh - (HR.isTouch ? 24 : 16); sL = 14; sR = vw - 14;
    // smal skärm med en öppen panel: pilar och markörer hålls under panelen, annars göms MÅL-pilen bakom den
    panelBottom = 0;
    if (vw <= 560 && document.body.classList.contains('panel-open')) {
      var pn = document.querySelector('#panels .panel:not(.hide)');
      if (pn) { var pr = pn.getBoundingClientRect(); if (pr.bottom > sTop && pr.bottom < vh - 220) { panelBottom = pr.bottom; sTop = pr.bottom + 12; } }
    }
    if (S.strip) stripW = S.strip.clientWidth;
    floatCard();
  }
  // Stående mobil: kortet lyfts ur flödet och ställs ovanför siktet så att mitten av bilden är fri.
  function floatCard() {
    if (!card.el) return;
    var want = false;      // (stående mobil: kortet ligger i #side-kolumnen under målkortet; att lyfta ut det klipptes av #side)
    if (want !== cardFloat) { cardFloat = want; card.el.classList.toggle('hud-float', want); }
    if (!want || !cardEnt) return;
    var r = HR.ui.side.getBoundingClientRect(), line = vh / 2 - 30;
    var b = Math.round(r.bottom - line), mh = Math.max(120, Math.round(line - barBottom - 8));
    if (b !== floatB) { floatB = b; card.el.style.setProperty('--hud-b', b + 'px'); }
    if (mh !== floatMh) { floatMh = mh; card.el.style.setProperty('--hud-mh', mh + 'px'); }
  }

  // ---------- statusrad ----------
  function buildStatus() {
    var strip = S.strip = el('div', { class: 'hud-strip' });
    S.score = el('div', { class: 'hud-cell hud-score' }, [el('span', { class: 'hud-cap', text: 'Poäng' }), S.scoreVal = el('span', { class: 'hud-val mono', text: '0' })]);
    HR.ui.help(S.score, 'Dina poäng. Du får poäng för varje ny sak du upptäcker.');
    S.epochCap = el('span', { class: 'hud-cap', text: '' }); S.epochVal = el('span', { class: 'hud-val', text: '' });
    S.epoch = el('button', { class: 'hud-cell hud-epoch', type: 'button', 'aria-label': 'Tid och epok' }, [S.epochCap, S.epochVal]);
    HR.ui.help(S.epoch, 'Vilken tid i universums historia du befinner dig i. Tryck för att öppna tidsresan.');
    S.epoch.addEventListener('click', function () { if (!openPanel(['time', 'timeline'])) HR.say('Tidsmaskinen är inte igång just nu.', { key: 'hud:notime', cooldown: 20 }); });
    S.dot = el('i', { class: 'hud-dot' });
    S.freqVal = el('span', { class: 'hud-val mono', text: '' });
    S.freq = el('button', { class: 'hud-cell hud-freq', type: 'button', 'aria-label': 'Mottagarens frekvens' }, [el('span', { class: 'hud-cap' }, [S.dot, 'Mottagare']), S.freqVal]);
    HR.ui.help(S.freq, 'Frekvensen som mottagaren lyssnar på. Pricken blir grön när en signal är låst. Tryck för att öppna mottagaren.');
    S.freq.addEventListener('click', function () { if (!openPanel(['tuner'])) HR.say('Mottagaren är inte igång just nu.', { key: 'hud:notuner', cooldown: 20 }); });
    S.thrustCap = el('span', { class: 'hud-cap', text: 'Fart' }); S.thrustBar = el('i');
    S.thrust = el('div', { class: 'hud-cell hud-thrust' }, [S.thrustCap, el('span', { class: 'hud-bar' }, [S.thrustBar])]);
    HR.ui.help(S.thrust, 'Hur mycket av motorns dragkraft du använder. Stapeln blir gul när du boostar.');
    S.clockVal = el('span', { class: 'hud-val mono', text: '' });
    S.clock = el('div', { class: 'hud-cell hud-clock hide' }, [el('span', { class: 'hud-cap', text: 'Tid' }), S.clockVal]);
    HR.ui.help(S.clock, 'Nära ett svart hål går din klocka långsammare än resten av universums. Talet visar hur mycket.');
    [S.score, S.epoch, S.freq, S.thrust, S.clock].forEach(function (c) { strip.appendChild(c); });
    HR.ui.status.appendChild(strip);
    sc.shown = sc.target = sc.from = HR.state.score || 0;
    setScoreText();
  }
  function setScoreText() {
    var s = U.fmtNum(Math.round(sc.shown), 0);
    if (s !== st.scoreTxt) { st.scoreTxt = s; S.scoreVal.textContent = s; }
  }
  function updateStatus10() {
    var P = HR.player, state = HR.state;
    var top = (P.cruise || 150) * (P.speedMul || 1), boost = !!P.boosting || P.speed > top * 1.15;
    var pct = Math.round(U.clamp(P.speed / top, 0, 1) * 20) / 20;
    if (pct !== st.thrust) { st.thrust = pct; S.thrustBar.style.transform = 'scaleX(' + pct + ')'; }
    if (boost !== st.boost) { st.boost = boost; S.thrust.classList.toggle('hud-boost', boost); S.thrustCap.textContent = boost ? 'Boost' : 'Fart'; }
    var lk = !!state.locked;
    if (lk !== st.lock) { st.lock = lk; S.dot.classList.toggle('on', lk); }
  }
  function updateStatus5() {
    var state = HR.state;
    if (st.dirtyEpoch) {
      st.dirtyEpoch = false;
      var nm = shortEpoch(state.epoch && state.epoch.name), tl = U.fmtTime(state.logT);
      if (S.epochVal.textContent !== nm) S.epochVal.textContent = nm;
      if (S.epochCap.textContent !== tl) S.epochCap.textContent = tl;
    }
    if (st.dirtyFreq) { st.dirtyFreq = false; var f = U.fmtFreq(state.freq); if (S.freqVal.textContent !== f) S.freqVal.textContent = f; }
    var cr = state.clockRate, ct = (cr < 0.99) ? '×' + sv(Math.max(0, cr), 2) : null;
    if (ct !== st.clock) {
      var was = st.clock; st.clock = ct;
      if (ct) S.clockVal.textContent = ct;
      if ((ct === null) !== (was === null) || was === undefined) S.clock.classList.toggle('hide', !ct);
    }
    // visa bara det som har presenterats: frekvens efter guidens mottagarsteg, epok (på mobil) efter tidssteget,
    // farten bara i flygläge
    var sh = HR.story && HR.story.shown, walk = state.mode === 'walk';
    var hf = !!sh && !sh('tuner'), he = !!sh && HR.isTouch && !sh('time');
    if (hf !== st.hideF) { st.hideF = hf; S.freq.classList.toggle('hud-hidden', hf); stripW = 0; tick1 = 9; }
    if (he !== st.hideE) { st.hideE = he; S.epoch.classList.toggle('hud-hidden', he); stripW = 0; tick1 = 9; }
    if (walk !== st.walkM) { st.walkM = walk; S.thrust.classList.toggle('hud-hidden', walk); }
    var tight = !!ct && stripW > 0 && stripW < 400;
    if (tight !== st.tight) { st.tight = tight; S.strip.classList.toggle('hud-tight', tight); }
  }

  // ---------- markörer ----------
  function buildMarkers() {
    var host = HR.ui.markers, i;
    for (i = 0; i < MAXM; i++) (function () {
      var ring = el('i', { class: 'hud-ring' }), lbl = el('span', { class: 'hud-lbl' });
      var n = { el: el('div', { class: 'hud-mk hud-off' }, [ring, lbl]), lbl: lbl, ent: null, x: -1e5, y: -1e5, off: true, cls: '', txt: '', d: 0, op: -1, z: -1 };
      HR.ui.help(n.el, 'En markör för ett objekt i rymden. Tryck på den för att markera objektet och se vad du kan göra med det.');
      n.el.addEventListener('click', function () { if (n.ent && !n.off) HR.select(n.ent); });
      host.appendChild(n.el); nodes.push(n);
    })();
    for (i = 0; i < 2; i++) (function (isAp) {
      var arw = el('i', { class: 'hud-arw' }), pd = el('span', { class: 'hud-pd' });
      var p = { el: el('div', { class: 'hud-ptr hud-off' + (isAp ? ' hud-ap' : '') }, [arw, pd]), arw: arw, pd: pd, ent: null, x: -1e5, y: -1e5, a: 99, off: true, txt: '' };
      HR.ui.help(p.el, isAp ? 'Pilen visar åt vilket håll autopiloten flyger. Tryck för att vrida skeppet dit.' : 'Pilen visar var ditt markerade mål finns utanför bilden, med avståndet. Tryck för att vrida skeppet dit.');
      p.el.addEventListener('click', function () { if (p.ent) startAim(p.ent); });
      host.appendChild(p.el); ptrs.push(p);
    })(i === 1);
    objP = { el: el('div', { class: 'hud-obj hud-off' }, [el('i'), el('b')]) };
    objP.lbl = objP.el.lastChild; objP.arw = objP.el.firstChild; objP.off = true;
    HR.ui.help(objP.el, 'MÅL: pilen visar var ditt aktuella mål finns, med avståndet. Tryck på den för att vrida skeppet dit.');
    objP.el.addEventListener('click', function () { if (objT && objT.entity) startAim(objT.entity); });
    (HR.ui.fx || host).appendChild(objP.el);          // i #fx: syns även ombord, där #markers göms
    bannerName = el('b');
    banner = el('div', { class: 'hud-banner hide', role: 'button' }, [el('span', { text: 'AUTOPILOT' }), bannerName, el('i', { text: '×' })]);
    HR.ui.help(banner, 'Autopiloten flyger dig till målet. Tryck här eller styr själv för att avbryta.');
    banner.addEventListener('click', function () { HR.flyTo(null); });
    host.appendChild(banner);
  }

  function reassign() {
    var list = HR.world.list, state = HR.state, sel = state.target, lk = state.locked, ap = HR.autopilot, D = state.discoveries;
    var i, j, e, s, best = null, bestA = RET_ANG;
    topN = 0; stamp++;
    for (i = 0; i < list.length; i++) {
      e = list[i];
      if (!e.active || e.marker === false || !e.position) continue;
      proj(e.position);
      if (pBehind || !inSafe(pX, pY)) continue;
      var d = pDist, disc = !!D[e.id];
      var ae = pAng - Math.atan2(e.radius || 0, Math.max(d, 1));
      if (ae < bestA) { bestA = ae; best = e; }
      s = 70 / (1 + d / 1500) + 60 * (1 - Math.min(1, pAng / 0.9));
      if (e === sel) s += 1000; if (e === ap) s += 900; if (e === lk) s += 800;
      if (ae < RET_ANG) s += 300;
      if (disc) s += 40; else if (d > 2500) s -= 90;
      var sg = HR.signalOf(e); if (sg && sg.presence > 0.3) s += 50;
      // in i topplistan (sorterad, störst först)
      if (topN < MAXM || s > topS[topN - 1]) {
        j = topN < MAXM ? topN++ : MAXM - 1;
        while (j > 0 && topS[j - 1] < s) { topS[j] = topS[j - 1]; topE[j] = topE[j - 1]; topX[j] = topX[j - 1]; topY[j] = topY[j - 1]; topD[j] = topD[j - 1]; j--; }
        topS[j] = s; topE[j] = e; topX[j] = pX; topY[j] = pY; topD[j] = d;
      }
    }
    for (i = topN; i < MAXM; i++) topE[i] = null;
    retEnt = best;
    for (i = 0; i < topN; i++) { topE[i]._hudStamp = stamp; topE[i]._hudNode = null; }
    for (i = 0; i < MAXM; i++) { var n = nodes[i]; if (n.ent) { if (n.ent._hudStamp === stamp && n.ent.active) n.ent._hudNode = n; else n.ent = null; } }
    var free = 0;
    for (i = 0; i < topN; i++) {
      e = topE[i];
      if (!e._hudNode) { while (free < MAXM && nodes[free].ent) free++; if (free >= MAXM) break; nodes[free].ent = e; e._hudNode = nodes[free]; nodes[free].x = -1e5; }
    }
    // utseende
    var focal = vh / (2 * tanH); lblN = 0;
    for (i = 0; i < topN; i++) {
      e = topE[i]; var nd = e._hudNode; if (!nd) continue;
      var k = kindOf(e), isSel = e === sel, dsc = !!D[e.id], dist = topD[i], near = dist < 2500;
      var appD = 2 * (e.radius || 0) / Math.max(dist, 1) * focal;
      var big = appD > 150, dia = dsc || isSel ? Math.round(U.clamp(appD + 14, 18, 132) / 4) * 4 : 18;
      var wantL = isSel || e === retEnt || i < MAXLBL;
      // håll textraderna under siktet fria
      if (wantL && !isSel && topY[i] > vh / 2 + 10 && topY[i] < vh / 2 + 54 && topX[i] > vw / 2 - 200 && topX[i] < vw / 2 + 130) wantL = false;
      if (wantL && !isSel) for (j = 0; j < lblN; j++) if (Math.abs(lblX[j] - topX[i]) < 120 && Math.abs(lblY[j] - topY[i]) < 17) { wantL = false; break; }
      if (wantL && lblN < MAXM) { lblX[lblN] = topX[i]; lblY[lblN] = topY[i]; lblN++; }
      var txt = '';
      if (wantL) {
        if (dsc) txt = k[2] + ' ' + (e.name || '');
        else if (secretKind(e)) txt = near ? '? ' + k[2] : '?';
        else txt = (near || isSel) ? k[2] + ' ' + (e.name || '') : '?';
        if (isSel) txt += ' · ' + fmtDist(dist);
      }
      var cls = 'hud-mk hud-k-' + k[0] + (dsc ? '' : ' hud-unk') + (isSel ? ' hud-sel' : '') + (e === lk ? ' hud-lock' : '') +
        (wantL ? ' hud-haslbl' : '') + (big && dsc ? ' hud-big' : '') + (topX[i] > vw - 170 ? ' hud-flip' : '') + (nd.off ? ' hud-off' : '');
      if (cls !== nd.cls) { nd.cls = cls; nd.el.className = cls; }
      if (txt !== nd.txt) { nd.txt = txt; nd.lbl.textContent = txt; }
      if (dia !== nd.d) { nd.d = dia; nd.el.style.setProperty('--d', dia + 'px'); }
      var op = isSel ? 1 : Math.round(U.clamp(1.15 - dist / 7000, 0.4, 1) * (dsc ? 1 : 0.72) * 20) / 20;
      if (op !== nd.op) { nd.op = op; nd.el.style.opacity = op; }
      var z = MAXM - i; if (z !== nd.z) { nd.z = z; nd.el.style.zIndex = z; }
    }
    for (i = 0; i < MAXM; i++) { var m = nodes[i]; if (!m.ent && !m.off) { m.off = true; m.cls = 'hud-mk hud-off'; m.el.className = m.cls; } }
  }

  function placeMarkers() {
    for (var i = 0; i < MAXM; i++) {
      var n = nodes[i]; if (!n.ent) continue;
      proj(n.ent.position);
      var vis = !pBehind && inSafe(pX, pY) && n.ent.active;
      if (vis) {
        var x = Math.round(pX * 2) / 2, y = Math.round(pY * 2) / 2;
        if (x !== n.x || y !== n.y) { n.x = x; n.y = y; n.el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)'; }
      }
      if (vis === n.off) { n.off = !vis; n.el.classList.toggle('hud-off', !vis); n.cls = n.el.className; }
    }
  }

  function placePointer(p, e) {
    var show = false;
    if (e && e.active && e.marker !== false) {
      proj(e.position);
      show = pBehind || !inSafe(pX, pY);
    }
    if (show) {
      var dx = pCx, dy = -pCy, m = Math.sqrt(dx * dx + dy * dy);
      if (m < 1e-4) { dx = 0; dy = 1; } else { dx /= m; dy /= m; }
      var L = 34, R = vw - 34, T = sTop + 26, B = vh - (HR.isTouch ? (vh > 480 ? 250 : 150) : 115);
      if (B < T + 40) B = T + 40;
      var cx = (L + R) / 2, cy = (T + B) / 2, hw = (R - L) / 2, hh = (B - T) / 2;
      var k = Math.min(hw / Math.max(Math.abs(dx), 1e-4), hh / Math.max(Math.abs(dy), 1e-4));
      var x = Math.round(cx + dx * k), y = Math.round(cy + dy * k), a = Math.round(Math.atan2(dy, dx) * 180 / Math.PI / 2) * 2;
      if (x !== p.x || y !== p.y) { p.x = x; p.y = y; p.el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)'; }
      if (a !== p.a) {
        p.a = a; var r = a * Math.PI / 180;
        p.arw.style.transform = 'translate(' + (Math.cos(r) * 15).toFixed(1) + 'px,' + (Math.sin(r) * 15).toFixed(1) + 'px) rotate(' + a + 'deg)';
        p.pd.style.transform = 'translate(-50%,-50%) translate(' + (-Math.cos(r) * 14).toFixed(1) + 'px,' + (-Math.sin(r) * 12).toFixed(1) + 'px)';
      }
      p.ent = e;
    }
    if (show === p.off) { p.off = !show; p.el.classList.toggle('hud-off', !show); }
  }
  function pointerText() {
    for (var i = 0; i < 2; i++) { var p = ptrs[i]; if (p.off || !p.ent) continue; var t = fmtDist(p.ent.dist); if (t !== p.txt) { p.txt = t; p.pd.textContent = t; } }
  }

  // ---------- MÅL-pilen ----------
  function objPick() {
    var t = null;
    try { t = HR.story && HR.story.target ? HR.story.target() : null; } catch (e) { t = null; }
    var S0 = HR.state;
    if (t && t.entity && (S0.mode !== 'flight' || !t.entity.active || t.entity === S0.target || t.entity === HR.autopilot)) t = null;
    if (t && t.pos && !(S0.mode === 'walk' && HR.walk.place && HR.walk.place.id === t.place)) t = null;
    if (S0.modal || (HR.dialog && HR.dialog.isOpen && HR.dialog.isOpen())) t = null;
    objT = t;
    var txt = '';
    if (t) {
      var d = t.entity ? t.entity.dist : Math.sqrt(Math.pow(HR.walk.pos.x - t.pos.x, 2) + Math.pow(HR.walk.pos.z - t.pos.z, 2));
      txt = t.entity ? 'MÅL\n' + fmtDist(d) : (d < 2.2 ? '' : 'MÅL\n' + U.fmtNum(Math.round(d), 0) + ' m');
      if (t.pos && d < 2.2) objT = null;
    }
    if (txt !== objTxt) { objTxt = txt; objP.lbl.textContent = ''; var a = txt.split('\n'); if (a[0]) { objP.lbl.appendChild(document.createTextNode(a[0])); if (a[1]) { objP.lbl.appendChild(document.createElement('br')); objP.lbl.appendChild(document.createTextNode(a[1])); } } }
  }
  function placeObj() {
    if (!objP) return;
    var t = objT, show = false, on = false;
    if (t) {
      if (t.entity) proj(t.entity.position);
      else { objW.set(t.pos.x, (t.pos.y || 0) + 1.0, t.pos.z); HR.walk.localToWorld(objW, objW); proj(objW); }
      show = true; on = !pBehind && inSafe(pX, pY);
    }
    if (show && on) {
      var x = Math.round(pX), y = Math.round(pY);
      if (x !== objX || y !== objY) { objX = x; objY = y; objP.el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)'; }
    } else if (show) {
      var dx = pCx, dy = -pCy, m = Math.sqrt(dx * dx + dy * dy);
      if (m < 1e-4) { dx = 0; dy = 1; } else { dx /= m; dy /= m; }
      if (pBehind && Math.abs(dx) < 0.2) { dx = dx < 0 ? -1 : 1; dy = 0.3; }          // rakt bakom: peka åt sidan
      // ramen hålls ovanför ADA:s pratbubbla och tumreglagen, annars göms pilen bakom dem
      var L = 34, R = vw - 34, T = sTop + 30, B = HR.isTouch ? (vh > 480 ? Math.round(vh * 0.57) : vh - 150) : vh - 125; if (B < T + 40) B = T + 40;
      var cx = (L + R) / 2, cy = (T + B) / 2, hw = (R - L) / 2, hh = (B - T) / 2;
      var k = Math.min(hw / Math.max(Math.abs(dx), 1e-4), hh / Math.max(Math.abs(dy), 1e-4));
      var x2 = Math.round(cx + dx * k), y2 = Math.round(cy + dy * k), a = Math.round(Math.atan2(dy, dx) * 180 / Math.PI / 2) * 2;
      if (x2 !== objX || y2 !== objY) { objX = x2; objY = y2; objP.el.style.transform = 'translate3d(' + x2 + 'px,' + y2 + 'px,0)'; }
      if (a !== objA || objOn !== false) {
        objA = a; var r = a * Math.PI / 180;
        objP.arw.style.transform = 'translate(' + (Math.cos(r) * 15).toFixed(1) + 'px,' + (Math.sin(r) * 15).toFixed(1) + 'px) rotate(' + a + 'deg)';
        objP.lbl.style.transform = 'translate(-50%,-50%) translate(' + (-Math.cos(r) * 16).toFixed(1) + 'px,' + (-Math.sin(r) * 14).toFixed(1) + 'px)';
      }
    }
    if (show !== !objP.off) { objP.off = !show; objP.el.classList.toggle('hud-off', !show); }
    var tap = show && !on && !!(t && t.entity);
    if (tap !== objP.tap) { objP.tap = tap; objP.el.classList.toggle('hud-tap', tap); }
    var o2 = show && on;
    if (o2 !== objOn) { objOn = o2; objP.el.classList.toggle('hud-on', o2); if (o2) { objP.arw.style.transform = ''; objP.lbl.style.transform = ''; } objA = 99; }
  }

  // ---------- under siktet ----------
  function buildReticle() {
    retName = el('div', { class: 'hud-retname' }); retHint = el('div', { class: 'hud-rethint', text: 'signal i strålen – ställ in mottagaren' });
    HR.ui.fx.appendChild(el('div', { class: 'hud-ret' }, [retName, retHint]));
    deathEl = el('div', { class: 'hud-death' }); HR.ui.fx.appendChild(deathEl);
  }
  function updateReticle5() {
    var e = retEnt && retEnt.active ? retEnt : null;
    var key = e ? e.id + (known(e) ? '+' : '-') : null;
    if (key !== retShown) {
      retShown = key;
      if (e) retName.textContent = shownName(e);
      retName.classList.toggle('on', !!e);
    }
    // signal i strålen men fel frekvens
    var sig = HR.signals, want = false, state = HR.state;
    // under guiden: bara i låssteget (där är tipset precis rätt); annars tar guiden ett system i taget
    var stg = HR.story && HR.story.stage ? HR.story.stage() : 'free', busy = !!(HR.story && HR.story.busy && HR.story.busy());
    var shown = !busy || stg === 'lock';
    if (shown && state.started && state.mode !== 'walk' && !state.locked && sig && sig.length && !(sig[0].strength > 0.25)) {
      for (var i = 0; i < sig.length; i++) if (sig[i].presence > 0.3 && sig[i].freqMatch < 0.3) { want = true; break; }
    }
    if (want) { hintHit++; hintMiss = 0; } else { hintMiss++; hintHit = 0; }
    if (!hintOn && hintHit >= 4) {
      hintOn = true; retHint.classList.add('on');
      if (!busy) HR.say('Antennen fångar en signal i den här riktningen, men mottagaren står på fel frekvens. Öppna Mottagaren och sök tills pricken blir grön.', { key: 'hud:beamhint', tone: 'science' });
    } else if (hintOn && hintMiss >= 3) { hintOn = false; retHint.classList.remove('on'); }
  }

  // ---------- målkort ----------
  function buildCard() {
    card.dot = el('i', { class: 'hud-cdot' });
    card.name = el('div', { class: 'hud-cname' });
    card.pilld = el('span', { class: 'hud-pilld' });
    card.min = el('button', { class: 'hud-ibtn', type: 'button', 'aria-label': 'Fäll ihop', text: '▾' });
    card.x = el('button', { class: 'hud-ibtn', type: 'button', 'aria-label': 'Avmarkera', text: '×' });
    card.kind = el('span'); card.tag = el('span', { class: 'tag' });
    card.dist = el('div', { class: 'hud-cdist' });
    card.desc = el('div', { class: 'hud-cdesc' });
    card.note = el('div', { class: 'hud-cnote' });
    card.fly = el('button', { class: 'btn pri sm', type: 'button', text: 'Flyg dit' });
    card.tune = el('button', { class: 'btn sm', type: 'button', text: 'Ställ in' });
    card.aim = el('button', { class: 'btn sm', type: 'button', text: 'Rikta' });
    card.el = el('div', { class: 'hud-card hide' }, [
      el('div', { class: 'hud-chead' }, [card.dot, card.name, card.pilld, card.min, card.x]),
      el('div', { class: 'hud-cmeta' }, [card.kind, card.tag]),
      card.dist, card.desc, card.note,
      el('div', { class: 'hud-cbtns' }, [card.fly, card.tune, card.aim])
    ]);
    HR.ui.help(card.name, 'Namnet på objektet du har markerat. Okända källor får sitt namn först när du har upptäckt dem.');
    HR.ui.help(card.min, 'Fäller ihop kortet till en liten rad så att du ser mer av rymden, eller fäller ut det igen.');
    HR.ui.help(card.x, 'Avmarkerar objektet och stänger kortet.');
    HR.ui.help(card.tag, 'Visar om objektet är verkligt, en vetenskaplig teori eller påhittat för spelet.');
    HR.ui.help(card.dist, 'Avståndet till objektet i spelets enheter, och det verkliga avståndet från jorden när det är känt.');
    HR.ui.help(card.desc, 'Beskrivning av objektet. Tryck för att läsa hela texten.');
    HR.ui.help(card.fly, 'Autopiloten flyger skeppet till objektet. Tryck igen för att avbryta.');
    HR.ui.help(card.tune, 'Ställer in mottagaren på objektets frekvens och öppnar mottagaren.');
    HR.ui.help(card.aim, 'Vrider skeppet så att antennen pekar på objektet, utan att flyga dit.');
    card.min.addEventListener('click', function () { userMin = !cardMin; setMin(userMin); });
    card.name.addEventListener('click', function () { if (cardMin) { userMin = false; setMin(false); } });
    card.x.addEventListener('click', function () { HR.select(null); });
    card.desc.addEventListener('click', function () { cardDescOpen = !cardDescOpen; card.desc.classList.toggle('hud-open', cardDescOpen); });
    card.fly.addEventListener('click', function () { if (!cardEnt) return; if (HR.autopilot === cardEnt) HR.flyTo(null); else { aim = null; HR.flyTo(cardEnt); } });
    card.tune.addEventListener('click', function () { if (!cardEnt || !cardEnt.freq) return; HR.setFreq(cardEnt.freq); openPanel(['tuner']); });
    card.aim.addEventListener('click', function () { if (cardEnt) startAim(cardEnt); });
    HR.ui.side.appendChild(card.el);
  }
  // mobil: kortet börjar hopfällt (en rad), utom när guiden just lär ut Flyg dit; liggande mobil alltid hopfällt
  function phoneMin() {
    if (!HR.isTouch) return false;
    if (vh <= 480) return true;
    if (vw > 560) return false;
    var stg = ''; try { stg = HR.story && HR.story.stage ? HR.story.stage() : ''; } catch (e) { }
    return !(stg === 'select' || stg === 'arrive');
  }
  function setMin(v) {
    cardMin = v; card.el.classList.toggle('hud-min', v); card.min.textContent = v ? '▸' : '▾';
    card.min.setAttribute('aria-label', v ? 'Fäll ut' : 'Fäll ihop'); cardDistTxt = ''; cardDist();
  }
  function fillCard() {
    var e = cardEnt;
    if (!e) { card.el.classList.add('hide'); return; }
    var k = kindOf(e), disc = known(e), secret = secretKind(e) && !disc;
    card.el.className = 'hud-card hud-k-' + (secret ? 'echo' : k[0]) + (cardMin ? ' hud-min' : '') + (cardFloat ? ' hud-float' : '');
    card.name.textContent = shownName(e);
    card.kind.textContent = secret ? 'Oidentifierat' : k[1];
    var r = e.real, showTag = disc && r !== undefined && r !== null;
    card.tag.className = 'tag ' + (r === true ? 'real' : r === false ? 'fiction' : 'theory') + (showTag ? '' : ' hide');
    card.tag.textContent = r === true ? 'Verklig' : r === false ? 'Fiktion' : 'Teori';
    var hasDesc = disc && !!e.desc;
    card.desc.textContent = hasDesc ? e.desc : ''; card.desc.classList.toggle('hide', !hasDesc);
    card.desc.classList.toggle('hud-open', cardDescOpen);
    var note = '';
    if (!disc) note = e.freq ? 'Inte utforskat ännu. Det sänder radio: rikta skeppet mot det och sök med mottagaren, eller flyg dit.' : 'Inte utforskat ännu. Flyg dit för att ta reda på mer.';
    card.note.textContent = note; card.note.classList.toggle('hide', !note);
    card.tune.classList.toggle('hide', !(e.freq && disc));
    card.fly.textContent = HR.autopilot === e ? 'Avbryt' : 'Flyg dit';
    card.fly.classList.toggle('pri', HR.autopilot !== e);
    cardDistTxt = ''; cardDist(); floatCard();
  }
  function cardDist() {
    var e = cardEnt; if (!e) return;
    var d = fmtDist(e.dist), ly = e.data && typeof e.data.distanceLy === 'number' ? fmtLy(e.data.distanceLy) : '';
    var key = d + '|' + ly + '|' + cardMin;
    if (key === cardDistTxt) return; cardDistTxt = key;
    if (cardMin) card.pilld.textContent = d;
    else { card.dist.textContent = ''; card.dist.appendChild(el('span', { text: 'avstånd ' })); card.dist.appendChild(document.createTextNode(d + (ly ? ' · ' + ly : ''))); }
  }

  // ---------- rikta ----------
  function startAim(e) { if (!e || !e.active) return; aim = e; aimT = 0; }
  function updateAim(dt) {
    if (!aim) return;
    var P = HR.player;
    if (!aim.active || HR.autopilot || !HR.state.control || HR.state.modal) { aim = null; return; }
    aimT += dt;
    mtx.lookAt(P.position, aim.position, UP); qT.setFromRotationMatrix(mtx);
    P.quaternion.slerp(qT, 1 - Math.exp(-5 * dt));
    if (P.quaternion.angleTo(qT) < 0.006 || aimT > 3) { aim = null; }
  }

  // ---------- hjälpläge ----------
  function setHelp(on) {
    helpOn = on; document.body.classList.toggle('helpmode', on);
    if (helpBtn) helpBtn.classList.toggle('on', on);
    if (on) HR.say('Tryck på vad som helst så förklarar jag vad det gör. Tryck på Hjälp igen för att sluta.', { priority: true });
    else HR.say('Hjälpläget är av.', { priority: true, ms: 1800 });
  }
  function helpTarget(ev) {
    if (!helpOn) return null;
    var t = ev.target; if (!t || !t.closest) return null;
    if (helpBtn && helpBtn.contains(t)) return null;
    return t.closest('[data-help]');
  }
  function buildHelp() {
    helpBtn = HR.ui.addButton({ id: 'help', label: 'Hjälp', icon: '?', help: 'Hjälpläget: tryck på vad som helst så förklarar skeppsdatorn vad det gör. Tryck här igen för att sluta.' });
    helpBtn.addEventListener('click', function () { setHelp(!helpOn); });
    document.addEventListener('click', function (ev) {
      var h = helpTarget(ev); if (!h) return;
      ev.preventDefault(); ev.stopPropagation();
      HR.say(h.dataset.help, { priority: true });
    }, true);
    document.addEventListener('pointerdown', function (ev) {
      var h = helpTarget(ev); if (!h) return;
      ev.stopPropagation();
      if (ev.target && /INPUT|SELECT/.test(ev.target.tagName)) ev.preventDefault();
    }, true);
  }

  // ---------- händelser ----------
  function bind() {
    var B = HR.bus;
    B.on('select', function (p) {
      cardEnt = p.entity || null; cardDescOpen = false;
      // liggande mobil har ont om höjd: börja som en liten rad tills spelaren fäller ut kortet
      var m = userMin !== null ? userMin : phoneMin();
      if (m !== cardMin) setMin(m);
      if (aim && aim !== cardEnt) aim = null;
      fillCard(); tick5 = 1;
    });
    B.on('autopilot', function (p) {
      var e = p.entity || null;
      if (e) { aim = null; bannerTxt = ''; banner.classList.remove('hide'); bannerText(); } else banner.classList.add('hide');
      if (cardEnt) { card.fly.textContent = HR.autopilot === cardEnt ? 'Avbryt' : 'Flyg dit'; card.fly.classList.toggle('pri', HR.autopilot !== cardEnt); }
      tick5 = 1;
    });
    B.on('arrive', function (p) {
      var e = p.entity; if (!e) return;
      if (userMin === null && HR.isTouch && vw <= 560 && cardEnt === e && !cardMin) setMin(true);      // framme: kortet blir en rad igen
      if (HR.story && HR.story.busy && HR.story.busy()) return;        // under guiden säger guiden det själv
      HR.say((!known(e) && secretKind(e)) ? 'Framme vid det okända objektet.' : 'Framme vid ' + (e.name || 'målet') + '.', { key: 'hud:arrive:' + e.id, tone: 'ok', cooldown: 60 });
    });
    B.on('death', function () {
      deathEl.classList.remove('on'); void deathEl.offsetWidth; deathEl.classList.add('on');
      aim = null;
    });
    B.on('score', function (p) {
      var now = p.score == null ? HR.state.score : p.score;
      lastDelta = now - sc.target;
      sc.from = sc.shown; sc.target = now; sc.t = 0; sc.bumpT = 0.5; S.score.classList.add('hud-bump');
    });
    B.on('discover', function (p) {
      var info = p.info || {}, pts = lastDelta; lastDelta = null;
      // flera upptäckter på en gång blir en enda notis
      dq.push({ t: info.title || p.id, p: pts > 0 ? pts : 0, tone: info.real === true ? 'science' : info.real === false ? 'hyper' : undefined });
      if (dqT <= 0) dqT = 1.1;
      if (cardEnt && cardEnt.id === p.id) fillCard();
      retShown = undefined; tick5 = 1;
    });
    B.on('time', function () { st.dirtyEpoch = true; });
    B.on('epoch', function () { st.dirtyEpoch = true; });
    B.on('freq', function () { st.dirtyFreq = true; });
    B.on('resize', function () { tick1 = 9; });
    B.on('panel', function () { tick1 = 0.95; });
    B.on('start', function () { tick1 = 9; });
    if (HR.canvas) HR.canvas.addEventListener('pointerdown', function () { aim = null; });
  }
  var dq = [], dqT = 0;
  function flushDisc() {
    if (!dq.length) return;
    var n = dq.length, pts = 0; for (var i = 0; i < n; i++) pts += dq[i].p;
    var txt = n === 1 ? dq[0].t : n === 2 ? dq[0].t + ' och ' + dq[1].t : dq[0].t + ' och ' + (n - 1) + ' till';
    HR.ui.toast('Upptäckt: ' + txt + (pts > 0 ? ' +' + U.fmtNum(pts, 0) : ''), dq[0].tone);
    dq.length = 0;
  }
  function bannerText() {
    var e = HR.autopilot; if (!e) return;
    var t = shownName(e) + ' · ' + fmtDist(e.dist);
    if (t !== bannerTxt) { bannerTxt = t; bannerName.textContent = t; }
  }

  // ---------- modul ----------
  // Liten publik yta: andra moduler (guiden) kan be HUD:en vrida skeppet mot något, samma som knappen Rikta.
  HR.hud = { aim: function (e) { if (e && e.position) startAim(e); }, aiming: function () { return !!aim; } };
  HR.register({
    id: 'hud',
    init: function () {
      el = HR.ui.el; cam = HR.camera;
      var style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
      buildStatus(); buildMarkers(); buildReticle(); buildCard(); buildHelp(); bind();
      measure();
      if (HR.state.target) { cardEnt = HR.state.target; fillCard(); }
    },
    update: function (dt) {
      if (!cam) return;
      lastDelta = null;
      vw = HR.view.w; vh = HR.view.h; aspect = vw / vh; tanH = Math.tan(cam.fov * Math.PI / 360);
      tick1 += dt; if (tick1 > 1) { tick1 = 0; measure(); }
      updateAim(dt);
      // poängräknare
      if (sc.t < 1) { sc.t = Math.min(1, sc.t + dt / 0.6); sc.shown = sc.from + (sc.target - sc.from) * (1 - (1 - sc.t) * (1 - sc.t)); setScoreText(); }
      if (sc.bumpT > 0) { sc.bumpT -= dt; if (sc.bumpT <= 0) S.score.classList.remove('hud-bump'); }
      tick10 += dt; if (tick10 > 0.1) { tick10 = 0; updateStatus10(); }
      var started = HR.state.started;
      tick5 += dt;
      if (tick5 > 0.2) {
        tick5 = 0; updateStatus5();
        if (started) { reassign(); updateReticle5(); pointerText(); if (HR.autopilot) bannerText(); }
      }
      tick4 += dt; if (tick4 > 0.25) { tick4 = 0; if (cardEnt) cardDist(); }
      if (dqT > 0) { dqT -= dt; if (dqT <= 0) flushDisc(); }
      objTick += dt; if (objTick > 0.2) { objTick = 0; objPick(); }
      if (started) placeObj();
      if (started) {
        placeMarkers();
        var sel = HR.state.target, ap = HR.autopilot;
        placePointer(ptrs[0], sel);
        placePointer(ptrs[1], ap && ap !== sel ? ap : null);
      }
    }
  });
})();
