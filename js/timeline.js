/* Hyperrealm — timeline.js  (modul 'timeline')
   TIDSRESAN: den fjärde dimensionen. Spelaren drar en spelmarkör längs hela universums liv, från
   Planckepoken till värmedöden, och reser dit med en animerad tidsresa.

   Skapar:   panelen 'time' (Tid), en liten räknare i #fx under själva resan.
   API:      HR.timeline = { jumpTo(logT, {instant, force}), isJumping(), unlockAll(), isUnlocked(), range() }
   Sänder:   'timejump' {from, to}  ·  'timejump:done' {from, to, epoch}  ·  'timeline:unlock' {}
   Lyssnar:  'gift' {kind:'time-range'} (även {gift:{kind}}) -> hela tidsaxeln låses upp
   Upptäckter: epoch:<epok-id>  och  epoch:ms-<milstolps-id>
   Efterbehandling (ägs här): chroma, flash, flashColor. Lägger bara till lite shake.
   Svarta hål: när HR.state.clockRate < 0.98 driver den kosmiska tiden framåt (tidsdilatation). */
(function () {
  'use strict';
  var HR = window.HR; if (!HR) return;
  var U = HR.util, el = HR.ui.el;
  var TL = HR.data && HR.data.timeline;
  if (!TL || !TL.epochs || !TL.epochs.length) {   // utan data: ett ofarligt skal så att andra moduler inte kraschar
    HR.timeline = { jumpTo: function (l, o) { HR.setTime(l, o); return true; }, isJumping: function () { return false; }, unlockAll: function () {}, isUnlocked: function () { return true; }, range: function () { return [-51, 106]; } };
    HR.register({ id: 'timeline' });
    return;
  }
  var EPS = TL.epochs, MS = TL.milestones || [];
  var NOW = TL.nowLogT, MINL = TL.minLogT, MAXL = TL.maxLogT;
  var NOW_Y = TL.nowYears || 13.787e9, L0 = Math.log10(NOW_Y), NOW10 = Math.pow(10, NOW);
  var OUR_A = 1e8, OUR_B = 3e10;                 // "Vår tid": linjär skala i år
  var DRIFT_K = 5e5;                             // år per sekund och enhet (1/clockRate - 1)
  var HOT_K = 3000;
  var LOCK_NOTE = 'kräver kontakt med en äldre civilisation';

  function epochById(id) { for (var i = 0; i < EPS.length; i++) if (EPS[i].id === id) return EPS[i]; return null; }
  var photon = epochById('photon');
  var LOCK_MIN = photon ? photon.logTStart : MINL, LOCK_MAX = Math.min(14 - 1e-4, MAXL);   // strax före 10^14 år, så att gränsen hör till den sena stjärneran
  var unlocked = false;
  function rMin() { return unlocked ? MINL : LOCK_MIN; }
  function rMax() { return unlocked ? MAXL : LOCK_MAX; }

  // ---------- text ----------
  var SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' };
  function sup(n) { return String(n).replace(/[0-9-]/g, function (c) { return SUP[c]; }); }
  function sci(x) {
    var e = Math.floor(Math.log10(x)), m = Math.round(x / Math.pow(10, e) * 10) / 10;
    if (m >= 10) { m = 1; e++; }
    return (m === 1 ? '' : U.fmtNum(m, 1) + '·') + '10' + sup(e);
  }
  function lab(logT) { try { return TL.fn.logTToLabel(logT, true); } catch (e) { return '10^' + logT.toFixed(1) + ' år'; } }
  function fmtK(T) {
    if (!isFinite(T)) return '–';
    if (T >= 1e5 || T < 0.01) return sci(T) + ' K';
    if (T >= 100) return U.fmtNum(Number(T.toPrecision(3)), 0) + ' K';
    return U.fmtNum(Number(T.toPrecision(4)), 3) + ' K';
  }
  function fmtZ(z) {
    if (z == null || !isFinite(z)) return '–';
    if (z >= 1e4) return sci(z);
    if (z >= 10) return U.fmtNum(Number(z.toPrecision(3)), 0);
    if (z >= 0.005) return U.fmtNum(z, 2);
    return '0';
  }
  function shortName(ep) { return ep.name.split(' – ')[0].split(' och ')[0]; }
  function realKind(r) { return r === true ? true : 'theory'; }   // datans real:false = spekulativ fysik, inte fiktion
  function setTag(node, r) { node.className = 'tag ' + (r === true ? 'real' : 'theory'); node.textContent = r === true ? 'verkligt' : 'teori'; }

  // ---------- fysik ----------
  var zFn = HR.data.waves && HR.data.waves.fn && HR.data.waves.fn.zAtLogT, hiFn = HR.data.waves && HR.data.waves.fn && HR.data.waves.fn.hiFreqAtLogT;
  var Z_VALID = 5.5;   // waves.fn.zAtLogT gäller från rekombinationen till nu
  function zAt(logT, ep) {
    if (logT > NOW) return null;
    if (logT >= L0) return 0;
    if (zFn && logT >= Z_VALID) { try { return zFn(logT); } catch (e) {} }
    return ep ? ep.z : null;
  }
  function tempAt(logT, ep) {
    if (zFn && logT >= Z_VALID && logT <= NOW) { try { return TL.fn.tempAtZ(logT >= L0 ? 0 : zFn(logT)); } catch (e) {} }
    return ep ? ep.tempK : NaN;
  }
  function deltaYears(logT) {   // år relativt nu (negativt = dåtid). Sammanhängande och monotont.
    if (logT < L0) return Math.pow(10, logT) - NOW_Y;
    if (logT <= NOW) return 0;
    return Math.pow(10, logT) - NOW10;
  }
  function msExact(logT) { for (var i = 0; i < MS.length; i++) if (Math.abs(MS[i].logT - logT) < 1e-12) return MS[i]; return null; }
  function relLabel(logT) {
    var m = msExact(logT), d = m && m.agoYears != null ? -m.agoYears : deltaYears(logT), a = Math.abs(d);
    if (a < 1) return 'nu';
    var t = lab(Math.log10(a));
    return d < 0 ? t + ' sedan' : 'om ' + t;
  }
  function epochTarget(ep) {
    if (NOW >= ep.logTStart && NOW < ep.logTEnd) return NOW;
    if (ep.id === 'dark-ages' && ep.logTStart < 7.5 && ep.logTEnd > 7.5) return 7.5;   // z ≈ 65: mitt i epokens 21 cm-fönster
    return (ep.logTStart + ep.logTEnd) / 2;
  }
  function epochLocked(ep) { var t = epochTarget(ep); return t < rMin() || t > rMax(); }

  // ---------- färger ----------
  function epochRGB(ep) {
    var v = ep.visual || {}, bg = v.bg || [0, 0, 0], tint = v.starTint || [1, 1, 1], sd = v.starDensity || 0, out = [0, 0, 0], i;
    var m = Math.max(bg[0], bg[1], bg[2]);
    for (i = 0; i < 3; i++) out[i] = m > 0.5 ? bg[i] * 0.86 : Math.min(0.9, bg[i] * 5 + tint[i] * (0.16 + 0.34 * sd));
    return out;
  }
  function css(c, k) { k = k == null ? 1 : k; return 'rgb(' + Math.round(Math.min(1, c[0] * k) * 255) + ',' + Math.round(Math.min(1, c[1] * k) * 255) + ',' + Math.round(Math.min(1, c[2] * k) * 255) + ')'; }
  EPS.forEach(function (ep) { ep._tlRGB = ep._tlRGB || epochRGB(ep); });

  // ---------- ADA: vad kan man göra i varje epok ----------
  var TODO = {
    'planck': 'Ingen känd fysik gäller här och inget kan sända. Titta dig omkring och res vidare.',
    'grand-unification': 'Det här är teori, inte mätt. Inget sänder än – res framåt och se krafterna skiljas åt.',
    'inflation': 'Rymden sväller runt skeppet. Det finns inga källor att fånga än.',
    'electroweak': 'Allt är strålning och partiklar. Mottagaren hör bara brus.',
    'quark': 'Runt dig finns en soppa av kvarkar och gluoner. Inga atomer, inga signaler.',
    'hadron': 'Protoner och neutroner bildas just nu. Mottagaren är bländad av strålningen.',
    'lepton': 'Elektroner och positroner förintar varandra. Inget att låsa mottagaren på än.',
    'nucleosynthesis': 'Helium bildas runt dig under några få minuter. Rymden är fortfarande ogenomskinlig.',
    'photon': 'Rymden är en lysande dimma där ljuset inte kommer någonstans. Res till rekombinationen och se den klarna.',
    'recombination': 'Bakgrundsstrålningen släpps fri just nu. Ställ in mottagaren och lyssna på den.',
    'dark-ages': 'Inga stjärnor har tänts än. Mottagaren fångar bara vätets 21 cm{hi}.',
    'cosmic-dawn': 'De första stjärnorna tänds. Leta upp dem, och lyssna på vätet{hi}.',
    'reionization': 'Unga galaxer bränner bort vätedimman. De första galaxerna och svarta hålen går att söka upp.',
    'cosmic-noon': 'Stjärnor föds snabbare än någonsin. Himlen är full av källor att ställa in.',
    'present': 'Hemma i tiden. Alla kända källor sänder, och civilisationerna går att nå.',
    'near-future': 'Solen sväller och Andromeda krockar med Vintergatan. Stega mellan händelserna med pilarna i Tid-panelen.',
    'late-stelliferous': 'Bara röda dvärgar lyser kvar, och avlägsna galaxer har försvunnit bortom horisonten.',
    'degenerate': 'Stjärnorna har slocknat. Kvar finns vita dvärgar, neutronstjärnor och svarta hål att leta efter.',
    'black-hole': 'Bara svarta hål finns kvar, och de avdunstar långsamt som Hawkingstrålning.',
    'dark-era': 'Ingenting sänder längre. Det här är slutet – res tillbaka när du har sett nog.'
  };
  function todoLine(ep, logT) {
    var s = TODO[ep.id] || 'Öppna mottagaren och se vad som går att fånga här.', hi = '';
    if (s.indexOf('{hi}') >= 0 && hiFn && logT >= Z_VALID) { try { hi = ', just nu nedskiftat till ' + U.fmtFreq(hiFn(logT)); } catch (e) {} }
    return s.replace('{hi}', hi);
  }

  // ---------- tillstånd ----------
  var P = HR.post.params, S = HR.state;
  var jump = null, glowT = 0, glowPeak = 0, instantBusy = false, drawT = 0;
  var panel = null, D = {}, cv = null, g = null, dirty = true, forceRefresh = true, refreshT = 0;
  var view = { id: 'cosmos', mode: 'log', a: MINL, b: MAXL };
  var preview = null, armed = null, dragging = false, lockFlash = 0;
  var factIdx = 0, factT = 0, lastEpochId = null;
  var driftRate = 0, driftShown = false, hullSaid = false;
  var fxCv = null, fxG = null, fxOn = false;
  var fonts = { mono: 'monospace', disp: 'sans-serif' };

  // ---------- låsning ----------
  function unlockAll(silent) {
    if (unlocked) return;
    unlocked = true; lockFlash = 0; HR.save.set('timeline.unlocked', true);
    dirty = true; forceRefresh = true; buildChips(); if (D.scaleBtns) setView('cosmos');
    HR.bus.emit('timeline:unlock', {});
    if (!silent) {
      HR.say('Tidsväljaren når nu hela kosmos, från Planckepoken till värmedöden. Öppna Tid och dra markören vart du vill.', { tone: 'ok', key: 'timeline:unlock' });
      if (panel && !panel.isOpen) panel.button.classList.add('alert');
    }
  }
  function lockedNotice() {
    lockFlash = 1.2; forceRefresh = true;
    HR.say('Den delen av tiden är låst. Tidsväljaren ' + LOCK_NOTE + '.', { tone: 'warn', key: 'timeline:locked', cooldown: 25 });
  }

  // ---------- resan ----------
  function jumpTo(logT, o) {
    o = o || {};
    if (typeof logT !== 'number' || !isFinite(logT)) return false;
    if (jump) return false;
    var lo = o.force ? MINL : rMin(), hi = o.force ? MAXL : rMax();
    if (logT < lo || logT > hi) { if (!o.force) lockedNotice(); logT = U.clamp(logT, lo, hi); }
    var from = S.logT;
    armed = null; preview = null; dirty = true; forceRefresh = true;
    if (o.instant || !S.started) {
      HR.bus.emit('timejump', { from: from, to: logT });
      instantBusy = true;
      try { HR.setTime(logT, { instant: true }); arrive(from, logT, !!S.started); }
      catch (err) { HR.fail('timeline.jump', err); }
      finally { instantBusy = false; HR.bus.emit('timejump:done', { from: from, to: logT, epoch: S.epoch }); }
      return true;
    }
    if (Math.abs(logT - from) < 1e-13) { arrive(from, logT, true); return true; }
    var d = Math.abs(logT - from), dest = HR.epochAt(logT), c = dest ? dest._tlRGB : [1, 1, 1], m = Math.max(c[0], c[1], c[2], 0.01);
    jump = {
      from: from, to: logT, t: 0, dur: 1.5 + 2 * (1 - Math.exp(-d / 8)), dir: logT > from ? 1 : -1,
      chroma: 1.3 + 1.5 * (1 - Math.exp(-d / 6)), peak: 0.3 + 0.28 * ((dest && dest.visual && dest.visual.glow) || 0),
      tookControl: S.control === true, timer: 0
    };
    P.flashColor[0] = Math.min(1, c[0] / m * 0.95); P.flashColor[1] = Math.min(1, c[1] / m * 0.95); P.flashColor[2] = Math.min(1, c[2] / m * 0.95);
    if (jump.tookControl) S.control = false;
    if (HR.flyTo && HR.autopilot) HR.flyTo(null);
    jump.timer = setTimeout(function () { if (jump) finishJump(); }, (jump.dur + 1.5) * 1000);   // nödbroms om bildrutorna står still
    showFx(true);
    HR.bus.emit('timejump', { from: from, to: logT });
    return true;
  }
  function stepJump(dt) {
    var J = jump; J.t += dt;
    var k = Math.min(1, J.t / J.dur), e = k * k * k * (k * (k * 6 - 15) + 10);
    if (k >= 1) { finishJump(); return; }
    HR.setTime(J.from + (J.to - J.from) * e);
    var s = Math.sin(Math.PI * k);
    P.chroma = s * J.chroma;
    var f = k > 0.78 ? (k - 0.78) / 0.22 : 0; P.flash = f * f * J.peak;
    P.shake = Math.max(P.shake, s * 1.2);
    drawFx(J, k);
  }
  function finishJump() {
    var J = jump; if (!J) return;
    jump = null; clearTimeout(J.timer);
    instantBusy = true;
    try { HR.setTime(J.to, { instant: true }); arrive(J.from, J.to, true); }
    catch (err) { HR.fail('timeline.finish', err); }
    finally {
      instantBusy = false;
      if (J.tookControl) S.control = true;
      P.chroma = 0; glowPeak = J.peak; glowT = 0.0001; P.flash = J.peak;
      showFx(false); dirty = true; forceRefresh = true;
      HR.bus.emit('timejump:done', { from: J.from, to: J.to, epoch: S.epoch });
    }
  }

  function discoverEpoch(ep) {
    return HR.discover('epoch:' + ep.id, { title: ep.name, text: ep.desc + ' (' + ep.timeLabel + ' efter Big Bang)', kind: 'epoch', real: realKind(ep.real) });
  }
  function discoverMs(m, points) {
    return HR.discover('epoch:ms-' + m.id, { title: m.name, text: m.desc + ' (' + lab(m.logT) + ' efter Big Bang)', kind: 'epoch', real: realKind(m.real), points: points });
  }
  function arrive(from, to, narrate) {
    var ep = S.epoch; if (!ep) return;
    factIdx = 0; factT = 0; dirty = true; forceRefresh = true;
    if (!S.started) { if (D.scaleBtns) fitView(to); return; }   // före start: bara flytta tiden, inga upptäckter
    var first = discoverEpoch(ep), i, m;
    // milstolpe vi landade på (exakt, annars närmaste inom en hårsmån)
    var land = msExact(to), best = 0.02;
    if (!land) for (i = 0; i < MS.length; i++) { var dd = Math.abs(MS[i].logT - to); if (dd < best) { best = dd; land = MS[i]; } }
    if (land) discoverMs(land, 150);
    // milstolpe vi for förbi: högst en per resa (den närmast målet), så att loggen inte svämmar över
    var lo = Math.min(from, to), hi = Math.max(from, to), passed = 0;
    for (i = 0; i < MS.length && passed < 1; i++) {
      m = MS[to >= from ? MS.length - 1 - i : i];
      if (m === land || m.logT <= lo || m.logT >= hi) continue;
      if (discoverMs(m, 30)) passed++;
    }
    factIdx = 0; factT = 0; dirty = true; forceRefresh = true;
    fitView(to);
    if (!narrate) return;
    var T = tempAt(to, ep), hot = T > HOT_K;
    if (land && land.id === 'today') {
      HR.say('Tillbaka i nutiden, ' + lab(NOW) + ' efter Big Bang. Alla kända källor sänder igen.', { tone: 'ok', key: 'timeline:today', cooldown: 20 });
    } else if (land && !first) {
      HR.say(land.name + ' – ' + relLabel(land.logT) + '. ' + land.desc, { tone: 'science', key: 'timeline:ms:' + land.id, cooldown: 60 });
    } else {
      var txt = (first && ep.facts && ep.facts[0] ? shortName(ep) + '. ' + ep.facts[0] + ' ' : shortName(ep) + ', ' + lab(to) + ' efter Big Bang. ') + todoLine(ep, to);
      HR.say(txt, { tone: ep.real === true ? 'science' : 'info', key: 'timeline:arr:' + ep.id, cooldown: 45 });
    }
    if (hot && !hullSaid) {
      hullSaid = true;
      HR.say('Utanför är det ' + fmtK(T) + '. Temperaturen är riktig fysik, men inget verkligt skepp skulle klara den – hyperskrovet som skyddar oss är påhittat.', { tone: 'warn', key: 'timeline:hull' });
    }
  }

  // ---------- skala ----------
  var VIEWS = {
    cosmos: { mode: 'log', a: MINL, b: MAXL },
    early: { mode: 'log', a: -5.4, b: 9.3 },
    our: { mode: 'lin', a: OUR_A, b: OUR_B }
  };
  function setView(id) {
    var v = VIEWS[id]; if (!v) return;
    view.id = id; view.mode = v.mode; view.a = v.a; view.b = v.b; dirty = true;
    if (D.scaleBtns) for (var k in D.scaleBtns) D.scaleBtns[k].classList.toggle('on', k === id);
  }
  function frac(logT) {
    if (view.mode === 'log') return (logT - view.a) / (view.b - view.a);
    return (Math.pow(10, logT) - view.a) / (view.b - view.a);
  }
  function inView(logT) { var f = frac(logT); return f >= 0 && f <= 1; }
  function fitView(logT) {
    if (inView(logT)) return;
    if (view.id !== 'cosmos' && logT >= VIEWS.early.a && logT <= VIEWS.early.b && view.id !== 'early') setView('early');
    else setView('cosmos');
  }
  function logTAtFrac(f) {
    f = U.clamp(f, 0, 1);
    if (view.mode === 'log') return view.a + f * (view.b - view.a);
    return Math.log10(view.a + f * (view.b - view.a));
  }

  // ---------- remsan (canvas) ----------
  var PADX = 10, BAR_Y = 18, BAR_H = 30, CV_H = 74;
  var ANCH = [[-50.5, '10⁻⁴³ s'], [-39.5, '10⁻³² s'], [-19.5, '10⁻¹² s'], [-7.5, '1 s'], [-5.24, '3 min'], [0, '1 år'], [3, '1 000 år'], [5.58, '380 000 år'],
    [8, '100 milj. år'], [9, '1 mdr år'], [14, '10¹⁴ år'], [40, '10⁴⁰ år'], [70, '10⁷⁰ år'], [100, '10¹⁰⁰ år']];
  function X(logT, w) { var f = frac(logT); if (!(f > -1)) f = -1; if (f > 2) f = 2; return PADX + f * (w - 2 * PADX); }
  function rrect(x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function hatch(xa, xb) {
    if (xb - xa < 0.5) return;
    g.save(); g.beginPath(); g.rect(xa, BAR_Y, xb - xa, BAR_H); g.clip();
    g.fillStyle = 'rgba(4,6,12,0.74)'; g.fillRect(xa, BAR_Y, xb - xa, BAR_H);
    g.strokeStyle = 'rgba(160,190,230,0.22)'; g.lineWidth = 1; g.beginPath();
    for (var x = xa - BAR_H; x < xb; x += 7) { g.moveTo(x, BAR_Y + BAR_H); g.lineTo(x + BAR_H, BAR_Y); }
    g.stroke(); g.restore();
  }
  function head(x, col, dashed, w) {
    var x0 = PADX, x1 = w - PADX, out = x < x0 - 0.5 ? -1 : x > x1 + 0.5 ? 1 : 0;
    x = U.clamp(x, x0, x1);
    g.save(); g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 2; g.shadowColor = col; g.shadowBlur = 8;
    if (out) {   // utanför skalan: pil i kanten
      g.beginPath(); g.moveTo(x + out * 7, BAR_Y + BAR_H / 2); g.lineTo(x - out * 1, BAR_Y + BAR_H / 2 - 7); g.lineTo(x - out * 1, BAR_Y + BAR_H / 2 + 7); g.closePath(); g.fill();
    } else {
      if (dashed) g.setLineDash([4, 3]);
      g.beginPath(); g.moveTo(x, BAR_Y - 5); g.lineTo(x, BAR_Y + BAR_H + 5); g.stroke(); g.setLineDash([]);
      g.beginPath();
      if (dashed) g.arc(x, BAR_Y + BAR_H + 7, 4.5, 0, 6.2832);
      else { g.moveTo(x - 6, BAR_Y - 11); g.lineTo(x + 6, BAR_Y - 11); g.lineTo(x, BAR_Y - 2); g.closePath(); }
      g.fill();
    }
    g.restore();
  }
  function draw() {
    dirty = false;
    if (!cv || !panel || !panel.isOpen) return;
    var w = cv.clientWidth; if (!w) { dirty = true; return; }
    var dpr = Math.min(window.devicePixelRatio || 1, 2), pw = Math.round(w * dpr), ph = Math.round(CV_H * dpr), i, ep, xa, xb;
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, CV_H);
    var x0 = PADX, x1 = w - PADX;
    // epoker
    g.save(); rrect(x0, BAR_Y, x1 - x0, BAR_H, 7); g.clip();
    g.fillStyle = '#04060c'; g.fillRect(x0, BAR_Y, x1 - x0, BAR_H);
    g.textBaseline = 'middle'; g.textAlign = 'center'; g.font = '600 10px ' + fonts.disp;
    for (i = 0; i < EPS.length; i++) {
      ep = EPS[i]; xa = Math.max(x0, X(ep.logTStart, w)); xb = Math.min(x1, X(ep.logTEnd, w));
      if (xb < x0 || xa > x1 || xb < xa) continue;
      var sw = Math.max(1, xb - xa), c = ep._tlRGB, grd = g.createLinearGradient(0, BAR_Y, 0, BAR_Y + BAR_H);
      grd.addColorStop(0, css(c, 1.18)); grd.addColorStop(0.55, css(c, 0.92)); grd.addColorStop(1, css(c, 0.62));
      g.fillStyle = grd; g.fillRect(xa, BAR_Y, sw, BAR_H);
      if (sw > 3) { g.fillStyle = 'rgba(4,6,12,0.55)'; g.fillRect(xa, BAR_Y, 1, BAR_H); }
      if (ep === S.epoch) { g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillRect(xa, BAR_Y, sw, 3); }
      var nm = shortName(ep);
      if (sw > 30 && g.measureText(nm).width + 8 < sw) {
        g.fillStyle = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) > 0.45 ? 'rgba(20,14,6,0.85)' : 'rgba(233,230,220,0.9)';
        g.fillText(nm, xa + sw / 2, BAR_Y + BAR_H / 2 + 1);
      }
    }
    g.restore();
    // låsta delar
    if (!unlocked) { hatch(x0, U.clamp(X(LOCK_MIN, w), x0, x1)); hatch(U.clamp(X(LOCK_MAX, w), x0, x1), x1); }
    g.strokeStyle = 'rgba(160,190,230,0.35)'; g.lineWidth = 1; rrect(x0 + 0.5, BAR_Y + 0.5, x1 - x0 - 1, BAR_H - 1, 7); g.stroke();
    // milstolpar
    for (i = 0; i < MS.length; i++) {
      var mx = X(MS[i].logT, w); if (mx < x0 - 0.5 || mx > x1 + 0.5) continue;
      var known = !!S.discoveries['epoch:ms-' + MS[i].id];
      g.fillStyle = MS[i].real === true ? (known ? '#7fd6ff' : 'rgba(127,214,255,0.5)') : (known ? '#ffb347' : 'rgba(255,179,71,0.5)');
      g.fillRect(mx - 0.75, BAR_Y - 5, 1.5, 7);
      if (known) { g.beginPath(); g.arc(mx, BAR_Y - 6, 2.2, 0, 6.2832); g.fill(); }
    }
    // skalstreck
    g.font = '500 10px ' + fonts.disp; g.textBaseline = 'alphabetic'; g.fillStyle = '#a3abbb'; g.strokeStyle = 'rgba(160,190,230,0.4)';
    var ly = BAR_Y + BAR_H + 19, lastR = -1e9, tx, tw, txt;
    if (view.mode === 'log') {
      for (i = 0; i < ANCH.length; i++) {
        if (ANCH[i][0] < view.a || ANCH[i][0] > view.b) continue;
        txt = ANCH[i][1]; tw = g.measureText(txt).width; tx = X(ANCH[i][0], w);
        var cx = U.clamp(tx, x0 + tw / 2, x1 - tw / 2);
        if (cx - tw / 2 < lastR + 8) continue;
        g.beginPath(); g.moveTo(tx, BAR_Y + BAR_H + 1); g.lineTo(tx, BAR_Y + BAR_H + 6); g.stroke();
        g.textAlign = 'center'; g.fillText(txt, cx, ly); lastR = cx + tw / 2;
      }
    } else {
      for (i = 5; i <= 25; i += 5) {
        tx = x0 + (i * 1e9 - view.a) / (view.b - view.a) * (x1 - x0); txt = i === 25 ? '25 mdr år' : String(i); tw = g.measureText(txt).width;
        g.beginPath(); g.moveTo(tx, BAR_Y + BAR_H + 1); g.lineTo(tx, BAR_Y + BAR_H + 6); g.stroke();
        g.textAlign = 'center'; g.fillText(txt, U.clamp(tx, x0 + tw / 2, x1 - tw / 2), ly);
      }
    }
    // NU
    var nx = X(NOW, w);
    if (nx >= x0 - 0.5 && nx <= x1 + 0.5) {
      g.strokeStyle = '#8fe3a2'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(nx, BAR_Y - 2); g.lineTo(nx, BAR_Y + BAR_H + 2); g.stroke();
      g.font = '700 9.5px ' + fonts.disp; g.fillStyle = '#8fe3a2'; g.textAlign = 'center'; tw = g.measureText('NU').width;
      var nlx = U.clamp(nx, x0 + tw / 2, x1 - tw / 2);
      // flytta undan etiketten om spelmarkörens triangel ligger på samma ställe
      g.fillText('NU', Math.abs(X(S.logT, w) - nx) < 12 ? U.clamp(nx + (nx > w / 2 ? -16 : 16), x0 + tw / 2, x1 - tw / 2) : nlx, 9);
    }
    // markörer
    var tgt = preview != null ? preview : armed;
    if (tgt != null) head(X(tgt, w), '#ffb347', true, w);
    head(X(S.logT, w), '#ffffff', false, w);
  }

  // ---------- dra i remsan ----------
  function pick(ev) {
    var r = cv.getBoundingClientRect(), w = r.width, px = ev.clientX - r.left, i, best = 8, snap = null;
    var nx = X(NOW, w);
    if (Math.abs(nx - px) < 8 && inView(NOW)) snap = NOW;
    else for (i = 0; i < MS.length; i++) { var d = Math.abs(X(MS[i].logT, w) - px); if (d < best && inView(MS[i].logT)) { best = d; snap = MS[i].logT; } }
    var l = snap != null ? snap : logTAtFrac((px - PADX) / (w - 2 * PADX));
    if (l < rMin() - 1e-9 || l > rMax() + 1e-9) { lockFlash = 1.2; l = U.clamp(l, rMin(), rMax()); } else lockFlash = 0;
    preview = l; dirty = true; forceRefresh = true;
  }
  function bindStrip() {
    cv.addEventListener('pointerdown', function (e) {
      if (document.body.classList.contains('helpmode') || jump) return;
      e.preventDefault(); dragging = true; try { cv.setPointerCapture(e.pointerId); } catch (x) {}
      pick(e);
    });
    cv.addEventListener('pointermove', function (e) { if (dragging) pick(e); });
    var up = function (e) {
      if (!dragging) return; dragging = false;
      if (e.type === 'pointerup' && preview != null && Math.abs(preview - S.logT) > 1e-13) armed = preview;
      preview = null; dirty = true; forceRefresh = true;
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', function (e) {   // zooma den logaritmiska skalan runt pekaren
      e.preventDefault(); if (view.mode !== 'log') return;
      var r = cv.getBoundingClientRect(), f = U.clamp((e.clientX - r.left - PADX) / (r.width - 2 * PADX), 0, 1);
      var c = view.a + f * (view.b - view.a), span = U.clamp((view.b - view.a) * (e.deltaY > 0 ? 1.25 : 0.8), 0.5, MAXL - MINL);
      var a = c - f * span, b = a + span;
      if (a < MINL) { a = MINL; b = a + span; } if (b > MAXL) { b = MAXL; a = b - span; }
      view.a = a; view.b = b; view.id = 'custom'; dirty = true;
      for (var k in D.scaleBtns) D.scaleBtns[k].classList.remove('on');
    }, { passive: false });
  }

  // ---------- panelen ----------
  function addCss() {
    var s = document.createElement('style');
    s.textContent = [
      '.timeline-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px}',
      '.timeline-now{font:700 21px/1.1 var(--f-display);color:var(--text);letter-spacing:.01em;overflow-wrap:anywhere}',
      '.timeline-sub{font:500 11.5px/1.35 var(--f-mono);color:var(--dim)}',
      '.timeline-sub b{color:var(--signal);font-weight:600}',
      '.timeline-ep{display:flex;align-items:center;gap:8px;margin:5px 0 6px;font:600 13.5px/1.25 var(--f-display);letter-spacing:.03em}',
      '.timeline-ep i{flex:none;width:12px;height:12px;border-radius:50%;border:1px solid rgba(255,255,255,.5)}',
      '.timeline-ep span:first-of-type{flex:1 1 auto;min-width:0}',
      '.timeline-pills{display:flex;flex-wrap:wrap;gap:5px}',
      '.timeline-pill{font:600 11.5px/1.3 var(--f-mono);color:var(--cold);border:1px solid var(--line);border-radius:6px;padding:4px 8px;white-space:nowrap;background:rgba(255,255,255,.025)}',
      '.timeline-pill b{font-weight:500;color:var(--dim);margin-right:6px}',
      '.timeline-pill.cool{color:var(--dim)}',
      '.timeline-pill.hot{border-color:var(--warn);color:var(--warn)} .timeline-pill.hot b{color:var(--warn)}',
      '.timeline-pill.drift{flex:1 1 100%;white-space:normal;border-color:var(--hyper);color:var(--text)} .timeline-pill.drift b{color:var(--hyper)}',
      '.timeline-strip{display:block;width:100%;height:74px;margin-top:4px;touch-action:none;cursor:ew-resize;-webkit-tap-highlight-color:transparent}',
      '.timeline-go{display:block;width:100%;min-height:50px;padding:7px 10px;white-space:normal;text-align:center}',
      '.timeline-go span{display:block;font:700 14.5px/1.2 var(--f-display);letter-spacing:.05em}',
      '.timeline-go small{display:block;font:500 11.5px/1.3 var(--f-mono);letter-spacing:0;margin-top:2px;opacity:.85}',
      '.btn.pri.timeline-go:disabled{opacity:1;background:rgba(255,255,255,.05);border-color:var(--line);color:var(--dim)}',
      '.btn.pri.timeline-go.lock:disabled{border-color:var(--warn);color:var(--warn)}',
      '.timeline-scales{display:flex;gap:4px;margin:8px 0 0}',
      '.timeline-scales button{flex:1 1 0;min-width:0;min-height:40px;font:600 11.5px/1.1 var(--f-display);letter-spacing:.04em;color:var(--dim);background:transparent;border:1px solid var(--line);border-radius:8px;cursor:pointer;padding:4px 2px}',
      '.timeline-scales button.on{color:#1a1206;background:var(--signal);border-color:var(--signal)}',
      '.timeline-note{font:500 11px/1.4 var(--f-mono);color:var(--warn);margin-top:6px}',
      '.timeline-nav{display:grid;grid-template-columns:1fr auto 1fr;gap:6px;margin-top:6px}',
      '.timeline-nav .btn{min-height:42px;padding:8px 6px;font-size:12px;min-width:0}',
      '.timeline-nav .btn.now{padding:8px 18px;border-color:var(--ok);color:var(--ok)}',
      '.timeline-chips{display:flex;gap:6px;overflow-x:auto;overflow-y:hidden;margin:10px -14px 0;padding:2px 14px 8px;touch-action:pan-x;scrollbar-width:thin;-webkit-overflow-scrolling:touch}',
      '.timeline-chip{flex:none;display:flex;align-items:center;gap:6px;min-height:40px;padding:6px 11px;font:600 11.5px/1 var(--f-display);letter-spacing:.03em;color:var(--text);background:rgba(255,255,255,.05);border:1px solid var(--line);border-radius:20px;cursor:pointer;white-space:nowrap}',
      '.timeline-chip i{width:9px;height:9px;border-radius:50%;flex:none;border:1px solid rgba(255,255,255,.35)}',
      '.timeline-chip.on{border-color:var(--signal);background:rgba(255,179,71,.16)}',
      '.timeline-chip.locked{opacity:.45;border-style:dashed}',
      '.timeline-info{margin-top:6px;border-top:1px solid var(--line);padding-top:9px}',
      '.timeline-desc{font-size:13.5px;line-height:1.45;margin:0 0 8px}',
      '.timeline-fact{display:block;width:100%;text-align:left;min-height:44px;font:400 12.5px/1.4 var(--f-body);color:var(--text);background:rgba(127,214,255,.06);border:1px solid rgba(127,214,255,.25);border-radius:8px;padding:8px 10px;cursor:pointer}',
      '.timeline-fact em{display:block;font:500 9.5px/1 var(--f-mono);font-style:normal;letter-spacing:.09em;text-transform:uppercase;color:var(--cold);margin-bottom:5px}',
      '.timeline-fx{position:fixed;left:50%;top:70%;width:320px;height:84px;margin:-42px 0 0 -160px;pointer-events:none;display:none}',
      '@media (max-width:560px){.timeline-fx{top:40%}}',
      '@media (max-height:480px){.timeline-fx{top:24%;left:25%}}'
    ].join('\n');
    document.head.appendChild(s);
  }
  function setText(node, txt) { if (node && node._t !== txt) { node._t = txt; node.textContent = txt; } }
  function setHtml(node, html) { if (node && node._t !== html) { node._t = html; node.innerHTML = html; } }
  function esc(s) { return String(s).replace(/[&<>]/g, function (c) { return c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'; }); }

  function build(body) {
    var h = HR.ui.help;
    D.now = h(el('div', { class: 'timeline-now' }), 'Den kosmiska tid skeppet befinner sig i, räknat från Big Bang.');
    D.sub = h(el('div', { class: 'timeline-sub' }), 'Hur långt från vår egen nutid du är.');
    D.epTag = el('span', { class: 'tag' });
    D.epDot = el('i'); D.epName = el('span');
    D.ep = h(el('div', { class: 'timeline-ep' }, [D.epDot, D.epName, D.epTag]), 'Epoken du är i, och om den är uppmätt fysik eller teori.');
    D.temp = el('span'); D.z = el('span'); D.shield = el('span'); D.drift = el('span');
    D.shieldBox = h(el('div', { class: 'timeline-pill cool' }, [el('b', { text: 'Sköld' }), D.shield]), 'Skeppets sköld. Över 3 000 K visar den temperaturen som det påhittade hyperskrovet står emot.');
    D.driftBox = h(el('div', { class: 'timeline-pill drift hide' }, [el('b', { text: 'Tidsdilatation' }), D.drift]), 'Nära ett svart hål går din klocka långsammare, så omvärldens tid rusar framåt.');
    body.appendChild(el('div', { class: 'timeline-head' }, [D.now, D.sub]));
    body.appendChild(D.ep);
    body.appendChild(el('div', { class: 'timeline-pills' }, [
      h(el('div', { class: 'timeline-pill' }, [el('b', { text: 'Temp' }), D.temp]), 'Universums strålningstemperatur just nu, i kelvin.'),
      h(el('div', { class: 'timeline-pill' }, [el('b', { text: 'z' }), D.z]), 'Rödförskjutningen: våglängder sträcks 1+z gånger på vägen fram till i dag.'),
      D.shieldBox, D.driftBox
    ]));
    cv = h(el('canvas', { class: 'timeline-strip', 'aria-label': 'Tidslinje' }), 'Tidslinjen. Dra den gula markören till en tid och släpp – sedan trycker du på Res hit.');
    g = cv.getContext('2d'); body.appendChild(cv);
    D.goA = el('span'); D.goB = el('small');
    D.go = h(el('button', { class: 'btn pri timeline-go', type: 'button', disabled: 'disabled', onclick: function () { if (!helpMode() && armed != null) jumpTo(armed); } }, [D.goA, D.goB]), 'Reser till tiden du har valt på tidslinjen.');
    body.appendChild(D.go);
    D.scaleBtns = {
      cosmos: h(el('button', { type: 'button', text: 'Hela kosmos', onclick: function () { if (!helpMode()) setView('cosmos'); } }), 'Visar hela tidsaxeln logaritmiskt, från Big Bang till värmedöden.'),
      early: h(el('button', { type: 'button', text: 'Unga kosmos', onclick: function () { if (!helpMode()) setView('early'); } }), 'Zoomar in på tiden från de första minuterna till den första miljarden år.'),
      our: h(el('button', { type: 'button', text: 'Vår tid', onclick: function () { if (!helpMode()) setView('our'); } }), 'Visar stjärnornas tid i jämna år, från 100 miljoner till 30 miljarder år.')
    };
    body.appendChild(el('div', { class: 'timeline-scales', role: 'group', 'aria-label': 'Skala' }, [D.scaleBtns.cosmos, D.scaleBtns.early, D.scaleBtns.our]));
    D.note = h(el('div', { class: 'timeline-note', text: 'Skuggade delar av tidslinjen är låsta: tidsväljaren ' + LOCK_NOTE + '.' }), 'Förklarar varför delar av tidslinjen är låsta.');
    body.appendChild(D.note);
    D.prev = h(el('button', { class: 'btn', type: 'button', text: '◀ Händelse', onclick: function () { if (!helpMode()) stepMs(-1); } }), 'Reser till föregående stora händelse i universums historia.');
    D.nowBtn = h(el('button', { class: 'btn now', type: 'button', text: 'Nu', onclick: function () { if (!helpMode()) jumpTo(NOW); } }), 'Reser hem till nutiden, 13,8 miljarder år efter Big Bang.');
    D.next = h(el('button', { class: 'btn', type: 'button', text: 'Händelse ▶', onclick: function () { if (!helpMode()) stepMs(1); } }), 'Reser till nästa stora händelse i universums historia.');
    body.appendChild(el('div', { class: 'timeline-nav' }, [D.prev, D.nowBtn, D.next]));
    D.chips = el('div', { class: 'timeline-chips', role: 'group', 'aria-label': 'Epoker' });
    body.appendChild(D.chips);
    D.desc = el('p', { class: 'timeline-desc' });
    D.factLbl = el('em'); D.factTxt = el('span');
    D.fact = h(el('button', { class: 'timeline-fact', type: 'button', onclick: function () { if (!helpMode()) { factIdx++; factT = 0; forceRefresh = true; } } }, [D.factLbl, D.factTxt]), 'Ett faktum om epoken. Tryck för att se nästa.');
    body.appendChild(el('div', { class: 'timeline-info' }, [D.desc, D.fact]));
    bindStrip(); buildChips(); setView(unlocked ? 'cosmos' : 'our');
  }
  function helpMode() { return document.body.classList.contains('helpmode'); }
  function buildChips() {
    if (!D.chips) return;
    D.chips.innerHTML = ''; D.chipEls = {};
    EPS.forEach(function (ep) {
      var lk = epochLocked(ep);
      var b = el('button', { class: 'timeline-chip' + (lk ? ' locked' : ''), type: 'button', onclick: function () {
        if (helpMode()) return;
        if (epochLocked(ep)) { lockedNotice(); return; }
        jumpTo(epochTarget(ep));
      } }, [el('i', { style: { background: css(ep._tlRGB) } }), shortName(ep)]);
      HR.ui.help(b, lk ? 'Låst epok: ' + LOCK_NOTE + '.' : 'Reser till ' + shortName(ep) + ' (' + ep.timeLabel + ' efter Big Bang).');
      D.chipEls[ep.id] = b; D.chips.appendChild(b);
    });
    lastEpochId = null;
  }
  function stepMs(dir) {
    var cur = S.logT, i, m;
    if (dir > 0) { for (i = 0; i < MS.length; i++) { m = MS[i]; if (m.logT > cur + 1e-12 && m.logT <= rMax()) { jumpTo(m.logT); return; } } }
    else { for (i = MS.length - 1; i >= 0; i--) { m = MS[i]; if (m.logT < cur - 1e-12 && m.logT >= rMin()) { jumpTo(m.logT); return; } } }
    HR.ui.toast(dir > 0 ? 'Ingen senare händelse inom räckhåll.' : 'Ingen tidigare händelse inom räckhåll.');
  }
  function hasMs(dir) {
    var cur = S.logT, i;
    for (i = 0; i < MS.length; i++) { if (dir > 0 ? (MS[i].logT > cur + 1e-12 && MS[i].logT <= rMax()) : (MS[i].logT < cur - 1e-12 && MS[i].logT >= rMin())) return true; }
    return false;
  }
  function refresh() {
    if (!panel || !panel.isOpen || !D.now) return;
    var logT = S.logT, ep = S.epoch || EPS[0], ms = jump ? null : msExact(logT);
    setText(D.now, lab(logT));
    setHtml(D.sub, 'efter Big Bang · <b>' + esc(relLabel(logT)) + '</b>');
    setText(D.epName, ep.name);
    if (D.epTag._r !== ep.real) { D.epTag._r = ep.real; setTag(D.epTag, ep.real); }
    if (D.epDot._c !== ep.id) { D.epDot._c = ep.id; D.epDot.style.background = css(ep._tlRGB); }
    var T = tempAt(logT, ep), z = zAt(logT, ep), approx = !(zFn && logT >= Z_VALID && logT <= NOW);
    setText(D.temp, (approx ? '≈ ' : '') + fmtK(T));
    setText(D.z, z == null ? '–' : (approx && z > 0 ? '≈ ' : '') + fmtZ(z));
    var hot = T > HOT_K;
    if (D.shieldBox._h !== hot) { D.shieldBox._h = hot; D.shieldBox.classList.toggle('hot', hot); D.shieldBox.classList.toggle('cool', !hot); }
    setText(D.shield, hot ? 'bär ' + fmtK(T) : 'vilar');
    var dr = driftRate > 1;
    if (D.driftBox._d !== dr) { D.driftBox._d = dr; D.driftBox.classList.toggle('hide', !dr); }
    if (dr) setText(D.drift, 'Din klocka går på ' + U.fmtNum(S.clockRate * 100, 0) + ' %. Omvärlden åldras ' + lab(Math.log10(driftRate)) + ' per sekund.');
    // knappen "Res hit": förhandsvisning medan man drar, skarp först när man släppt
    var tgt = preview != null ? preview : armed, canGo = armed != null && !jump && !dragging, lk = lockFlash > 0 && !canGo;
    if (D.go.disabled !== !canGo) D.go.disabled = !canGo;
    if (D.go._lk !== lk) { D.go._lk = lk; D.go.classList.toggle('lock', lk); }
    if (jump) { setText(D.goA, 'Reser genom tiden …'); setText(D.goB, lab(jump.to) + ' efter Big Bang'); }
    else if (tgt != null) {
      var te = HR.epochAt(tgt), tm = msExact(tgt);
      setText(D.goA, lockFlash > 0 ? 'Låst längre bort' : preview != null ? 'Släpp för att välja' : 'Res hit');
      setText(D.goB, lockFlash > 0 && preview != null ? LOCK_NOTE : (tgt > 9.6 && tgt < 11 ? relLabel(tgt) : lab(tgt)) + ' · ' + (tm ? tm.name : te ? shortName(te) : ''));
    } else if (lk) { setText(D.goA, 'Låst'); setText(D.goB, LOCK_NOTE); }
    else { setText(D.goA, 'Dra i tidslinjen'); setText(D.goB, 'välj en tid, släpp och tryck här'); }
    if (D.note._u !== unlocked) { D.note._u = unlocked; D.note.classList.toggle('hide', unlocked); }
    var pv = !jump && hasMs(-1), nx = !jump && hasMs(1);
    if (D.prev.disabled !== !pv) D.prev.disabled = !pv;
    if (D.next.disabled !== !nx) D.next.disabled = !nx;
    if (D.nowBtn.disabled !== !!jump) D.nowBtn.disabled = !!jump;
    // epokchips
    if (lastEpochId !== ep.id && D.chipEls) {
      if (lastEpochId && D.chipEls[lastEpochId]) D.chipEls[lastEpochId].classList.remove('on');
      lastEpochId = ep.id; var chip = D.chipEls[ep.id];
      if (chip) { chip.classList.add('on'); D.chips.scrollLeft = Math.max(0, chip.offsetLeft - D.chips.clientWidth / 2 + chip.offsetWidth / 2); }
    }
    // beskrivning och fakta
    if (ms && ms.id !== 'today') {
      setText(D.desc, ms.desc);
      setText(D.factLbl, 'Händelse · ' + (ms.real === true ? 'verkligt' : 'teori')); setText(D.factTxt, ms.name + (ms.source ? ' — källa: ' + ms.source : ''));
    } else {
      setText(D.desc, ep.desc);
      var facts = ep.facts || [], n = facts.length;
      setText(D.factLbl, n ? 'Fakta ' + (factIdx % n + 1) + '/' + n + ' · ' + (ep.real === true ? 'verkligt' : 'teori') : 'Fakta');
      setText(D.factTxt, n ? facts[factIdx % n] : (ep.source || ''));
    }
  }

  // ---------- räknare under resan (#fx) ----------
  function showFx(on) {
    if (on && panel && panel.isOpen && window.innerWidth <= 560) on = false;   // på smal skärm visar panelen redan räknaren
    if (!fxCv || fxOn === on) return; fxOn = on; fxCv.style.display = on ? 'block' : 'none';
    if (on && fxCv._dpr !== (fxCv._dpr = Math.min(window.devicePixelRatio || 1, 2))) { fxCv.width = 320 * fxCv._dpr; fxCv.height = 84 * fxCv._dpr; }
  }
  function drawFx(J, k) {
    if (!fxG || !fxOn) return;
    var d = fxCv._dpr || 1, ep = S.epoch, a = Math.min(1, k * 8, (1 - k) * 6);
    fxG.setTransform(d, 0, 0, d, 0, 0); fxG.clearRect(0, 0, 320, 84);
    fxG.globalAlpha = Math.max(0, a); fxG.textAlign = 'center'; fxG.textBaseline = 'alphabetic';
    fxG.shadowColor = 'rgba(0,0,0,0.9)'; fxG.shadowBlur = 8;
    fxG.font = '600 11px ' + fonts.disp; fxG.fillStyle = '#ffb347';
    fxG.fillText(J.dir > 0 ? 'FRAMÅT I TIDEN  ▶▶' : '◀◀  BAKÅT I TIDEN', 160, 16);
    fxG.font = '700 26px ' + fonts.disp; fxG.fillStyle = '#ffffff';
    fxG.fillText(lab(S.logT), 160, 48);
    fxG.font = '500 12px ' + fonts.mono; fxG.fillStyle = '#e9e6dc';
    if (ep) fxG.fillText(shortName(ep), 160, 70);
    fxG.globalAlpha = 1;
  }

  // ---------- modul ----------
  HR.timeline = {
    jumpTo: jumpTo,
    isJumping: function () { return !!jump; },
    unlockAll: function () { unlockAll(false); },
    isUnlocked: function () { return unlocked; },
    range: function () { return [rMin(), rMax()]; }
  };

  HR.register({
    id: 'timeline',
    init: function () {
      addCss();
      try {
        var cs = getComputedStyle(document.documentElement);
        fonts.mono = cs.getPropertyValue('--f-mono').trim() || fonts.mono; fonts.disp = cs.getPropertyValue('--f-display').trim() || fonts.disp;
      } catch (e) {}
      unlocked = !!HR.save.get('timeline.unlocked', false);
      panel = HR.ui.addPanel({
        id: 'time', label: 'Tid', title: 'Tidsresa',
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v4h4"/><path d="M12 7v5l3 2"/></svg>',
        help: 'Tidsresa: välj en tid mellan Big Bang och universums slut och res dit.',
        build: build,
        onOpen: function () { dirty = true; forceRefresh = true; lastEpochId = null; }
      });
      if (HR.ui.fx) {
        fxCv = el('canvas', { class: 'timeline-fx', 'aria-hidden': 'true' }); fxG = fxCv.getContext('2d'); HR.ui.fx.appendChild(fxCv);
      }
      HR.bus.on('time', function () { dirty = true; });
      HR.bus.on('resize', function () { dirty = true; });
      HR.bus.on('discover', function (p) { if (p && p.id && p.id.indexOf('epoch:') === 0) dirty = true; });
      HR.bus.on('epoch', function (p) {   // någon annan (eller tidsdriften) bytte epok
        forceRefresh = true; factIdx = 0;
        if (jump || instantBusy || !S.started || !p || !p.epoch) return;
        if (discoverEpoch(p.epoch)) HR.say(shortName(p.epoch) + ', ' + lab(S.logT) + ' efter Big Bang. ' + todoLine(p.epoch, S.logT), { tone: 'science', key: 'timeline:arr:' + p.epoch.id, cooldown: 45 });
      });
      var onGift = function (p) {
        var k = p && (p.kind || (p.gift && p.gift.kind));
        if (k === 'time-range') unlockAll(!!(p && p.restored));   // restored = gåvan lästes in från ett sparat spel
      };
      HR.bus.on('gift', onGift); HR.bus.on('aliens:gift', onGift);
      HR.bus.on('ready', function () {   // utan aliens-modul kan ingen ge gåvan: lås upp allt
        var has = !!HR.aliens;
        for (var i = 0; i < HR.systems.length; i++) if (HR.systems[i].id === 'aliens' && !HR.systems[i]._dead) has = true;
        if (!has) unlockAll(true);
      });
    },
    update: function (dt) {
      if (jump) stepJump(dt);
      else if (glowT > 0) {   // mjuk efterglöd i målepokens färg
        glowT += dt; P.flash = glowPeak * Math.exp(-glowT * 4.5);
        if (P.flash < 0.004) { P.flash = 0; glowT = 0; }
      }
      // tidsdilatation vid svarta hål: omvärldens tid rusar
      var cr = S.clockRate, was = driftRate;
      driftRate = 0;
      if (!jump && S.started && cr < 0.98 && cr > 0 && S.logT < rMax()) {
        var y = Math.pow(10, S.logT), rate = (1 / Math.max(cr, 0.02) - 1) * DRIFT_K;
        var nl = Math.min(rMax(), Math.log10(y + Math.min(rate * dt, y * dt)));
        if (nl > S.logT) {
          driftRate = rate; HR.setTime(nl);
          if (!driftShown) {
            driftShown = true;
            HR.say('Tidsdilatation: så här nära det svarta hålet går din klocka långsammare än universums. Utanför rusar årmiljonerna förbi – följ räknaren under Tid.', { tone: 'science', key: 'timeline:dilate' });
            if (panel && !panel.isOpen) panel.button.classList.add('alert');
          }
        }
      }
      if ((driftRate > 0) !== (was > 0)) forceRefresh = true;
      if (lockFlash > 0) { lockFlash -= dt; if (lockFlash <= 0) forceRefresh = true; }
      if (!panel || !panel.isOpen) return;
      factT += dt; if (factT > 9) { factT = 0; factIdx++; forceRefresh = true; }
      refreshT += dt;
      if (forceRefresh || ((jump || driftRate > 0) && refreshT > 0.2)) { forceRefresh = false; refreshT = 0; refresh(); }
      drawT += dt;
      if (dirty && (jump || driftRate === 0 || drawT > 0.2)) { drawT = 0; draw(); }
    }
  });
})();
