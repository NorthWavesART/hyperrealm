/* Hyperrealm — tuner.js
   Radiomottagaren: frekvensavläsning, spektrum + vattenfall, avstämning, sökning, låsning,
   naturliga spektrallinjer (line:<id>), bakgrundsstrålningen (line:cmb) och rödförskjuten 21 cm.
   Skapar HR.tuner = { tuneTo(hz, {sweep}), isJammed() }. */
(function () {
  'use strict';
  var HR = window.HR, THREE = HR.THREE, U = HR.util;
  var D = HR.data || {}, SP = D.spectrum || {}, WV = D.waves || {}, TL = D.timeline || {};
  var C = 299792458;
  var FMIN = (SP.range && SP.range.fMin) || 1, FMAX = (SP.range && SP.range.fMax) || 1e12;
  var LMIN = Math.log10(FMIN), LMAX = Math.log10(FMAX);
  var HI = (WV.constants && WV.constants.HI) || 1420405751.768;
  var NOW = TL.nowLogT || 10.1395;
  var ZOOMS = [3, 0.5, 0.02], ZNAMES = ['Vid', 'Nära', 'Fin'];
  var LTOL = 0.002;            // dekader: så nära en naturlig linje måste man ligga
  var LOCK_T = 1.2, LOSE_T = 1.0, DWELL = 1.5;

  function log10(x) { return Math.log(x) / Math.LN10; }
  function frac(x) { return x - Math.floor(x); }
  function disc(id) { return !!(HR.state.discoveries && HR.state.discoveries[id]); }
  function helpMode() { return document.body.classList.contains('helpmode'); }

  // ---------- data: linjer, band, förval ----------
  var LINES = [], LINES_IMP, RES = [], HYP = [], MAG = [];
  (SP.lines || []).forEach(function (l) {
    if (!l || !(l.freq >= FMIN && l.freq <= FMAX) || l.id === 'cmb-peak') return;
    var early = l.id === 'hi-21cm' || l.id === 'deuterium' || l.id === 'he3-plus';
    LINES.push({ l: l, lf: log10(l.freq), label: l.name.length > 12 ? (l.species || l.name) : l.name, w: 0,
      earth: l.kind === 'atmospheric' || l.kind === 'terrestrial', minLogT: early ? 5.4 : 8, t: 0, on: false });
  });
  LINES_IMP = LINES.slice().sort(function (a, b) { return (b.l.importance || 0) - (a.l.importance || 0); });
  (WV.resonances || []).forEach(function (r) { if (r && r.freq >= FMIN && r.freq <= FMAX) RES.push({ name: r.name, lf: log10(r.freq) }); });
  (WV.hyper || []).forEach(function (r) { if (r && r.freq >= FMIN && r.freq <= FMAX) HYP.push({ name: r.name, lf: log10(r.freq) }); });
  (SP.magic || []).forEach(function (r) { if (r && r.freq >= FMIN && r.freq <= FMAX) MAG.push({ m: r, name: r.name, lf: log10(r.freq) }); });
  var BANDS_ITU = (SP.bands || []).filter(function (b) { return b.kind === 'itu'; });
  var BANDS_AST = (SP.bands || []).filter(function (b) { return b.kind === 'astro'; });
  var WH = SP.waterHole || null;

  function lineById(id) { for (var i = 0; i < LINES.length; i++) if (LINES[i].l.id === id) return LINES[i].l; return null; }
  function magicById(id) { for (var i = 0; i < MAG.length; i++) if (MAG[i].m.id === id) return MAG[i].m; return null; }

  function fmtWave(f) {
    var m = C / f, v, u;
    if (m >= 1e3) { v = m / 1e3; u = 'km'; } else if (m >= 1) { v = m; u = 'm'; } else if (m >= 0.01) { v = m * 100; u = 'cm'; }
    else if (m >= 1e-3) { v = m * 1e3; u = 'mm'; } else { v = m * 1e6; u = 'µm'; }
    return U.fmtNum(v, v >= 100 ? 0 : v >= 10 ? 1 : 2) + ' ' + u;
  }
  function fmtShort(f, dec) {
    var u = [['THz', 1e12], ['GHz', 1e9], ['MHz', 1e6], ['kHz', 1e3], ['Hz', 1]], i = 0;
    while (i < u.length - 1 && f < u[i][1] * 0.9995) i++;
    return U.fmtNum(f / u[i][1], dec == null ? 0 : dec) + ' ' + u[i][0];
  }
  function fmtBig(f) {       // för frekvenser bortom skalan
    if (f < 1e15) return fmtShort(f, 0);
    var e = Math.floor(log10(f)), sup = '⁰¹²³⁴⁵⁶⁷⁸⁹', s = String(e), o = '';
    for (var i = 0; i < s.length; i++) o += sup[+s[i]];
    return U.fmtNum(f / Math.pow(10, e), 1) + '·10' + o + ' Hz';
  }
  function bandName(f) {
    var a = '', b = '', i;
    for (i = 0; i < BANDS_ITU.length; i++) if (f >= BANDS_ITU[i].fMin && f < BANDS_ITU[i].fMax) { a = BANDS_ITU[i].name.split(' – ')[0]; break; }
    for (i = 0; i < BANDS_AST.length; i++) if (f >= BANDS_AST[i].fMin && f < BANDS_AST[i].fMax) { b = BANDS_AST[i].name; break; }
    if (!a) a = f < 3 ? 'under ELF' : 'radio';
    return b ? a + ' · ' + b : a;
  }
  function emName(f) {
    var em = WV.em || [];
    for (var i = 0; i < em.length; i++) if (f >= em[i].fMin && f < em[i].fMax) return em[i].name.toLowerCase();
    return 'bortom gammastrålning';
  }

  // ---------- tillstånd ----------
  var S = HR.state;
  var logF = log10(S.freq || 1e9), lastSet = S.freq;
  var zoomI = 1, hs = ZOOMS[1];
  var sweep = null;            // { from, to, t, dur }
  var scan = null;             // { l, best, bestP }
  var restT = 0, snapped = true, afcPx = 7;
  var jamT = 0, lockCand = null, lockT = 0, loseT = 0;
  var panel = null, ui = {}, tick5 = 0, tNow = 0;
  var cmbT = 2.725, cmbPeak = 1.6023e11, cmbLf = log10(1.6023e11), cmbAmp = 0.22, cmbDwell = 0, eraLf = NaN, eraZ = 0, eraDwell = 0;
  var hearLine = null, atHome = true;

  function setLog(l, keepRest) {
    l = U.clamp(l, LMIN, LMAX);
    wfShift += (l - logF) / (2 * hs) * cw * dpr;
    logF = l;
    HR.setFreq(Math.pow(10, l)); lastSet = S.freq;
    if (!keepRest) { restT = 0; }
  }
  function userTune(dlog) {
    if (scan) stopScan(false);
    sweep = null; snapped = false;
    setLog(logF + dlog);
  }
  function tuneTo(hz, o) {
    if (!(hz > 0)) return;
    var to = U.clamp(log10(hz), LMIN, LMAX);
    if (scan) stopScan(false);
    snapped = true;
    if (o && o.sweep === false) { sweep = null; setLog(to); return; }
    var d = Math.abs(to - logF);
    sweep = { from: logF, to: to, t: 0, dur: (o && o.dur) || U.clamp(0.25 + d * 0.22, 0.3, 1.1) };
  }
  function setZoom(i) {
    zoomI = U.clamp(i, 0, ZOOMS.length - 1); hs = ZOOMS[zoomI]; wfClear = true; viewKey = '';
    if (ui.zoom) for (var k = 0; k < ui.zoom.length; k++) ui.zoom[k].classList.toggle('tuner-on', k === zoomI);
  }
  function fineStep() { return 2 * hs / 300; }

  // ---------- kosmologi ----------
  function refreshCosmo() {
    var lt = S.logT, ep = S.epoch, T = 2.725;
    try {
      if (lt <= NOW && lt >= 5.5 && WV.fn && WV.fn.zAtLogT) T = 2.725 * (1 + WV.fn.zAtLogT(lt));
      else if (ep && ep.tempK != null) T = ep.tempK;
      cmbPeak = (TL.fn && TL.fn.cmbPeakHz) ? TL.fn.cmbPeakHz(T) : 5.879e10 * T;
      if (lt < NOW - 0.004 && lt >= 5.5 && WV.fn && WV.fn.hiFreqAtLogT) { eraZ = WV.fn.zAtLogT(lt); eraLf = log10(WV.fn.hiFreqAtLogT(lt)); }
      else eraLf = NaN;
    } catch (e) { cmbPeak = 5.879e10 * T; eraLf = NaN; }
    cmbT = T; cmbLf = cmbPeak > 0 ? log10(cmbPeak) : -99;
    cmbAmp = 0.22 * Math.pow(Math.max(T, 1e-40) / 2.725, 0.9);   // svartkroppens ljusstyrka växer med temperaturen
    var p = HR.player.position;
    atHome = (p.x * p.x + p.y * p.y + p.z * p.z) < 400 * 400 && lt > 9.96 && lt < 10.3;
    for (var i = 0; i < LINES.length; i++) { var L = LINES[i]; L.on = lt >= L.minLogT && lt <= 14 && (!L.earth || atHome); }
  }
  function cmbAt(lf) {       // Planckkurva i absolut skala (1 = dagens topp), hoptryckt för att synas
    if (cmbAmp <= 0.001) return 0;
    var x = 2.821 * Math.pow(10, lf - cmbLf); if (x > 40) return 0;
    var b = x < 1e-4 ? x * x : x * x * x / (Math.exp(x) - 1);
    var raw = cmbAmp * Math.pow(b / 1.4214, 0.3);
    return raw < 0.3 ? raw : 0.3 + 0.42 * (1 - Math.exp(-(raw - 0.3) / 0.42));
  }

  // ---------- signalkaraktär ----------
  var PRIMES = [2, 3, 5, 7, 11];
  function mod(e, t) {
    var sg = e.signal, k = sg && sg.kind, r = (sg && sg.rateHz) || 0;
    if (k === 'pulse') return r > 0 && r <= 6 ? (frac(t * r) < 0.35 ? 1 : 0.1) : 0.7 + 0.3 * Math.random();
    if (k === 'burst') return frac(t * (r || 0.3)) < 0.14 ? 1 : 0.05;
    if (k === 'crackle') return 0.35 + 0.65 * Math.random();
    if (k === 'primes') {
      var n = Math.floor(t * (r || 4)) % 76;
      for (var i = 0; i < 5; i++) { var len = PRIMES[i] * 2; if (n < len) return n % 2 === 0 ? 1 : 0.08; n -= len + 4; if (n < 0) return 0.08; }
      return 0.08;
    }
    return 0.92 + 0.08 * Math.sin(t * 3.1 + (e.freq || 0) % 7);
  }
  function character(e) {
    var parts = [];
    if (e.bandwidthHz != null) parts.push(e.bandwidthHz < 1e3 ? 'smalbandig – konstgjord?' : 'bredbandig – naturlig');
    if (e.signal && e.signal.kind === 'pulse' && e.signal.rateHz) parts.push('pulsad ' + U.fmtNum(e.signal.rateHz, e.signal.rateHz < 10 ? 2 : 0) + ' Hz');
    else if (e.signal && e.signal.kind === 'primes') parts.push('pulser i grupper');
    else if (e.signal && e.signal.kind === 'burst') parts.push('korta utbrott');
    return parts.join(' · ');
  }
  function sourceLabel(e) { return disc(e.id) ? (e.name || 'Källa') : 'Okänd källa'; }

  // ---------- canvas: spektrum + vattenfall ----------
  var cv = null, ctx = null, wf = null, wctx = null, rowImg = null;
  var cw = 0, chh = 0, dpr = 1, rowH = 1, specH = 0, axisH = 13, wfH = 0, wfShift = 0, wfClear = true, wfAcc = 0;
  var base = null, sig = null, disp = null, hold = null, LUT = null, lastDraw = 0;
  var needSize = true, offL = false, offR = false, viewKey = '', ticks = [], placed = new Float32Array(64), nPlaced = 0, drawFlip = false;

  function buildLUT() {
    LUT = new Uint8Array(256 * 3);
    var stops = [[0, 5, 8, 15], [0.22, 10, 28, 58], [0.45, 28, 110, 150], [0.7, 255, 179, 71], [1, 255, 248, 225]];
    for (var i = 0; i < 256; i++) {
      var v = i / 255, k = 0; while (k < stops.length - 2 && v > stops[k + 1][0]) k++;
      var a = stops[k], b = stops[k + 1], q = U.clamp((v - a[0]) / (b[0] - a[0]), 0, 1);
      for (var c = 0; c < 3; c++) LUT[i * 3 + c] = Math.round(a[c + 1] + (b[c + 1] - a[c + 1]) * q);
    }
  }
  function resizeCanvas() {
    if (!cv || !panel || !panel.isOpen) return;
    var w = Math.floor(cv.clientWidth), h = Math.floor(cv.clientHeight);
    if (w < 40 || h < 40) return;
    needSize = false;
    var d = Math.min(window.devicePixelRatio || 1, HR.lowPower ? 2 : 2.5);
    if (w === cw && h === chh && d === dpr) return;
    cw = w; chh = h; dpr = d; rowH = Math.max(1, Math.round(dpr));
    cv.width = Math.round(cw * dpr); cv.height = Math.round(chh * dpr);
    specH = Math.round((chh - axisH) * 0.6); wfH = chh - axisH - specH;
    wf.width = cv.width; wf.height = Math.max(rowH, Math.round(wfH * dpr));
    rowImg = wctx.createImageData(wf.width, rowH);
    base = new Float32Array(cw); sig = new Float32Array(cw); disp = new Float32Array(cw); hold = new Float32Array(cw);
    wfClear = true; viewKey = '';
  }
  function xOf(lf) { return (lf - logF) / (2 * hs) * cw + cw * 0.5; }

  function compute(t) {
    var n = cw, i, x, jam = jamT > 0, lt = S.logT, gal = lt >= 8 ? 1 : 0, plasma = 0;
    var l0 = logF - hs, dl = 2 * hs / n;
    for (i = 0; i < n; i++) {
      var lf = l0 + (i + 0.5) * dl, v;
      if (lf < LMIN || lf > LMAX) { base[i] = -1; sig[i] = 0; continue; }
      v = 0.07 + Math.random() * 0.05 + plasma + cmbAt(lf);
      if (gal && lf < 9) v += 0.05 * U.clamp((9 - lf) / 2, 0, 1) * U.clamp((lf - 6) / 1, 0, 1);
      if (jam) v += 0.15 + Math.random() * 0.55;
      base[i] = v; sig[i] = 0;
    }
    // naturliga linjer: små toppar
    for (i = 0; i < LINES.length; i++) {
      var L = LINES[i]; if (!L.on) continue;
      x = xOf(L.lf); if (x < -4 || x > n + 4) continue;
      bump(base, x, 1.3, 0.035 + 0.022 * (L.l.importance || 1));
    }
    if (eraLf === eraLf) { x = xOf(eraLf); if (x > -4 && x < n + 4) bump(base, x, 2.2, 0.07); }
    // allt som sänder i strålen
    offL = offR = false;
    var list = HR.signals;
    for (i = 0; i < list.length; i++) {
      var s = list[i], e = s.entity; if (s.presence < 0.015 || !(e.freq >= FMIN && e.freq <= FMAX)) continue;
      var elf = log10(e.freq);
      if (e.signal && e.signal.kind === 'chirp') elf += s.tol * 0.8 * (frac(t * (e.signal.rateHz || 0.5)) * 2 - 1);
      x = xOf(elf);
      if (x < 0) { if (s.presence > 0.2) offL = true; continue; }
      if (x > n) { if (s.presence > 0.2) offR = true; continue; }
      bump(sig, x, Math.max(1.6, s.tol / (2 * hs) * n * 0.7), Math.min(1, s.presence) * 0.86 * mod(e, t));
    }
  }
  function bump(arr, x, sd, amp) {
    var a = Math.max(0, Math.floor(x - sd * 3)), b = Math.min(arr.length - 1, Math.ceil(x + sd * 3));
    for (var i = a; i <= b; i++) { var d = (i + 0.5 - x) / sd; arr[i] += amp * Math.exp(-d * d * 0.5); }
  }
  function pushRow() {
    if (wfClear) { wctx.globalCompositeOperation = 'source-over'; wctx.clearRect(0, 0, wf.width, wf.height); wfClear = false; wfShift = 0; }
    var sh = Math.round(wfShift); wfShift -= sh;
    if (Math.abs(sh) >= wf.width) { wctx.clearRect(0, 0, wf.width, wf.height); sh = 0; }
    wctx.globalCompositeOperation = 'copy';
    wctx.drawImage(wf, -sh, rowH);
    wctx.globalCompositeOperation = 'source-over';
    var d = rowImg.data, W = rowImg.width, p = 0, y, i;
    for (i = 0; i < W; i++) {
      var c = Math.min(cw - 1, Math.floor(i / dpr)), v = base[c] < 0 ? -1 : base[c] + sig[c] * 1.15;
      var k = v < 0 ? 0 : Math.min(255, Math.floor(U.clamp((v - 0.035) * 1.5, 0, 1) * 255)) * 3;
      d[p] = LUT[k]; d[p + 1] = LUT[k + 1]; d[p + 2] = LUT[k + 2]; d[p + 3] = v < 0 ? 90 : 255; p += 4;
    }
    for (y = 1; y < rowH; y++) d.copyWithin(y * W * 4, 0, W * 4);
    wctx.putImageData(rowImg, 0, 0);
  }
  function rebuildTicks() {
    var key = logF.toFixed(5) + '|' + hs + '|' + cw; if (key === viewKey) return; viewKey = key;
    ticks.length = 0;
    var lo = Math.max(LMIN, logF - hs), hi = Math.min(LMAX, logF + hs), n, f;
    if (hs >= 1) { for (n = Math.ceil(lo - 1e-9); n <= Math.floor(hi + 1e-9); n++) ticks.push({ lf: n, s: fmtShort(Math.pow(10, n), 0) }); return; }
    var fLo = Math.pow(10, lo), fHi = Math.pow(10, hi), raw = (fHi - fLo) / 4, p = Math.pow(10, Math.floor(log10(raw))), m = raw / p;
    var step = (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
    var unit = fHi >= 1e12 ? 1e12 : fHi >= 1e9 ? 1e9 : fHi >= 1e6 ? 1e6 : fHi >= 1e3 ? 1e3 : 1;
    var dec = Math.max(0, Math.min(6, -Math.floor(log10(step / unit) + 1e-9)));
    for (f = Math.ceil(fLo / step) * step, n = 0; f <= fHi && n < 12; f += step, n++) ticks.push({ lf: log10(f), s: fmtShort(f, dec) });
  }
  function place(x0, x1) {
    for (var i = 0; i < nPlaced; i++) if (x0 < placed[i * 2 + 1] + 4 && x1 > placed[i * 2] - 4) return false;
    if (nPlaced < 32) { placed[nPlaced * 2] = x0; placed[nPlaced * 2 + 1] = x1; nPlaced++; }
    return true;
  }
  function draw(t) {
    var n = cw, i, x, y, yb = specH - 1, amp = specH - 17, jam = jamT > 0;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, chh);
    ctx.fillStyle = 'rgba(4,7,14,.9)'; ctx.fillRect(0, 0, cw, chh);
    // rutnät
    rebuildTicks();
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(160,190,230,.09)'; ctx.beginPath();
    for (i = 0; i < ticks.length; i++) { x = Math.round(xOf(ticks[i].lf)) + 0.5; ctx.moveTo(x, 0); ctx.lineTo(x, specH); }
    ctx.stroke();
    // vattenhålet
    if (WH && S.logT >= 5.4) {
      var wx0 = Math.max(0, xOf(log10(WH.fMin))), wx1 = Math.min(n, xOf(log10(WH.fMax)));
      if (wx1 > 0 && wx0 < n && wx1 - wx0 > 1) {
        ctx.fillStyle = 'rgba(127,214,255,.10)'; ctx.fillRect(wx0, 0, wx1 - wx0, specH);
        if (wx1 - wx0 > 64) { ctx.font = '600 9px "IBM Plex Mono",ui-monospace,monospace'; ctx.fillStyle = 'rgba(127,214,255,.75)'; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText('VATTENHÅLET', (wx0 + wx1) / 2, specH - 12); }
      }
    }
    // kurvan (utjämnad)
    var ddt = U.clamp(t - lastDraw, 0, 0.1), fall = 1 - Math.exp(-2.6 * ddt), kb = 1 - Math.exp(-22 * ddt); lastDraw = t;
    for (i = 0; i < n; i++) {
      if (sig[i] > hold[i]) hold[i] += (sig[i] - hold[i]) * 0.7; else hold[i] += (sig[i] - hold[i]) * fall;
      var bv = base[i] < 0 ? 0 : base[i]; disp[i] += (bv + hold[i] - disp[i]) * (bv + hold[i] > disp[i] ? 0.75 : kb);
    }
    var g = ctx.createLinearGradient(0, 0, 0, specH);
    g.addColorStop(0, jam ? 'rgba(255,107,94,.5)' : 'rgba(127,214,255,.42)'); g.addColorStop(1, 'rgba(127,214,255,.03)');
    ctx.beginPath(); ctx.moveTo(0, yb);
    for (i = 0; i < n; i++) ctx.lineTo(i + 0.5, yb - Math.min(1.08, disp[i]) * amp);
    ctx.lineTo(n, yb); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
    ctx.beginPath();
    for (i = 0; i < n; i++) { y = yb - Math.min(1.08, disp[i]) * amp; if (i) ctx.lineTo(i + 0.5, y); else ctx.moveTo(0.5, y); }
    ctx.strokeStyle = jam ? '#ff6b5e' : '#7fd6ff'; ctx.lineWidth = 1.2; ctx.stroke();
    // signaltoppar i bärnsten
    ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2; ctx.shadowColor = 'rgba(255,179,71,.8)'; ctx.shadowBlur = 6; ctx.beginPath();
    var pen = false;
    for (i = 0; i < n; i++) {
      if (hold[i] > 0.03) { y = yb - Math.min(1.08, disp[i]) * amp; if (pen) ctx.lineTo(i + 0.5, y); else { ctx.moveTo(i + 0.5, y); pen = true; } } else pen = false;
    }
    ctx.stroke(); ctx.shadowBlur = 0;
    // etiketter: signaler först, sedan linjer efter vikt
    nPlaced = 0; ctx.font = '500 10px "IBM Plex Mono",ui-monospace,monospace'; ctx.textBaseline = 'top';
    var list = HR.signals, tw, lastLy = -99, lastLx = -999;
    for (i = 0; i < list.length && i < 4; i++) {
      var s = list[i], e = s.entity; if (s.presence < 0.12 || !(e.freq >= FMIN)) continue;
      x = xOf(log10(e.freq)); if (x < 4 || x > n - 4) continue;
      var nm = disc(e.id) ? String(e.name || '').slice(0, 16) : '?';
      tw = ctx.measureText(nm).width; var lx = x + 6 + tw > n - 2 ? x - 6 - tw : x + 6;
      var ly = U.clamp(yb - Math.min(1.08, s.presence * 0.86 + 0.1) * amp - 2, 14, specH - 24);
      if (ly < lastLy + 11 && Math.abs(lx - lastLx) < 60) continue; lastLy = ly; lastLx = lx;
      ctx.fillStyle = '#ffb347'; ctx.textAlign = 'left'; ctx.fillText(nm, lx, ly);
    }
    var minImp = zoomI === 0 ? 5 : zoomI === 1 ? 3 : 1;
    for (i = 0; i < LINES_IMP.length; i++) {
      var L = LINES_IMP[i]; if (!L.on) continue;
      x = xOf(L.lf); if (x < 0 || x > n) continue;
      var known = disc('line:' + L.l.id);
      ctx.strokeStyle = known ? 'rgba(127,214,255,.55)' : 'rgba(233,230,220,.28)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, specH); ctx.lineTo(Math.round(x) + 0.5, specH - (known ? 9 : 6)); ctx.stroke();
      if ((L.l.importance || 0) < minImp) continue;
      if (!L.w) L.w = ctx.measureText(L.label).width;
      var ax = U.clamp(x - L.w / 2, 2, n - L.w - 2);
      if (!place(ax, ax + L.w)) continue;
      ctx.fillStyle = known ? 'rgba(127,214,255,.95)' : 'rgba(233,230,220,.62)'; ctx.textAlign = 'left';
      ctx.fillText(L.label, ax, 2);
    }
    // 21 cm från den här eran
    if (eraLf === eraLf) {
      x = xOf(eraLf);
      if (x > 0 && x < n) {
        ctx.setLineDash([3, 3]); ctx.strokeStyle = 'rgba(143,227,162,.8)'; ctx.beginPath(); ctx.moveTo(x, 13); ctx.lineTo(x, specH); ctx.stroke(); ctx.setLineDash([]);
        var es = n > 420 ? '21 cm från den här eran når oss här' : '21 cm härifrån når oss här';
        tw = ctx.measureText(es).width; var ex = U.clamp(x - tw / 2, 2, n - tw - 2);
        ctx.fillStyle = 'rgba(4,7,14,.75)'; ctx.fillRect(ex - 2, 13, tw + 4, 12);
        ctx.fillStyle = '#8fe3a2'; ctx.textAlign = 'left'; ctx.fillText(es, ex, 14);
      }
    }
    // CMB-etikett
    ctx.textAlign = 'left';
    if (cmbAmp > 0.02) {
      if (cmbPeak <= FMAX) {
        x = xOf(cmbLf);
        if (x > 0 && x < n) { tw = ctx.measureText('CMB').width; var bx = U.clamp(x - tw / 2, 2, n - tw - 2); if (place(bx, bx + tw)) { ctx.fillStyle = disc('line:cmb') ? 'rgba(127,214,255,.95)' : 'rgba(233,230,220,.62)'; ctx.fillText('CMB', bx, 2); } }
      } else if (logF + hs > LMAX - 1.5) {
        var cs = 'CMB-topp bortom skalan →'; tw = ctx.measureText(cs).width;
        ctx.fillStyle = 'rgba(4,7,14,.7)'; ctx.fillRect(n - tw - 6, specH - 26, tw + 6, 12);
        ctx.fillStyle = '#ffb347'; ctx.fillText(cs, n - tw - 3, specH - 25);
      }
    }
    // pilar mot signaler utanför bild
    ctx.fillStyle = '#ffb347'; ctx.font = '700 11px "IBM Plex Mono",ui-monospace,monospace';
    var blink = frac(t * 1.6) < 0.6, ay = Math.max(13, Math.min(27, specH - 28));
    if (offL && blink) { ctx.textAlign = 'left'; ctx.fillText('◀ signal', 3, ay); }
    if (offR && blink) { ctx.textAlign = 'right'; ctx.fillText('signal ▶', n - 3, ay); }
    if (jam) { ctx.textAlign = 'center'; ctx.fillStyle = '#ff6b5e'; ctx.fillText('STÖRNING', n / 2, 16); }
    // axel
    ctx.fillStyle = 'rgba(11,16,27,1)'; ctx.fillRect(0, specH, n, axisH);
    ctx.font = '500 9.5px "IBM Plex Mono",ui-monospace,monospace'; ctx.fillStyle = '#8f97a8'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    var lastX = -1e9;
    for (i = 0; i < ticks.length; i++) {
      x = xOf(ticks[i].lf); tw = ctx.measureText(ticks[i].s).width; var tx = U.clamp(x, tw / 2 + 2, n - tw / 2 - 2);
      if (tx - tw / 2 < lastX + 6 || Math.abs(tx - n / 2) < tw / 2 + 7) continue;
      ctx.fillText(ticks[i].s, tx, specH + axisH / 2 + 0.5); lastX = tx + tw / 2;
    }
    // vattenfall
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false;
    ctx.drawImage(wf, Math.round(-wfShift), Math.round((specH + axisH) * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // mittmarkör
    var mx = Math.round(n / 2) + 0.5, lockCol = S.locked ? '#8fe3a2' : '#ffb347';
    ctx.strokeStyle = lockCol; ctx.globalAlpha = 0.9; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(mx, 0); ctx.lineTo(mx, chh); ctx.stroke(); ctx.globalAlpha = 1;
    ctx.fillStyle = lockCol; ctx.beginPath(); ctx.moveTo(mx - 5, specH); ctx.lineTo(mx + 5, specH); ctx.lineTo(mx, specH + 6); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(mx - 4, specH + axisH); ctx.lineTo(mx + 4, specH + axisH); ctx.lineTo(mx, specH + axisH - 5); ctx.closePath(); ctx.fill();
  }

  // ---------- sökning ----------
  var SCAN_RATE = 3.0;   // dekader per sekund
  function startScan() {
    if (jamT > 0) { HR.ui.toast('Mottagaren är störd – sökningen går inte att starta.', 'warn'); return; }
    sweep = null; snapped = true;
    scan = { best: null, bestP: 0.12, zoomBack: zoomI, home: logF };
    setZoom(0); setLog(LMIN);
    if (ui.scan) { ui.scan.textContent = 'Avbryt'; ui.scan.classList.add('tuner-busy'); }
    HR.say('Jag sveper hela skalan från 1 Hz till 1 THz och stannar på det starkaste i strålen. Håll skeppet stilla.', { key: 'tuner-scan', tone: 'info' });
  }
  function stopScan(done) {
    var sc = scan; scan = null; if (!sc) return;
    if (ui.scan) { ui.scan.textContent = 'Sök i strålen'; ui.scan.classList.remove('tuner-busy'); }
    if (!done) { setZoom(sc.zoomBack); return; }
    setZoom(1);
    if (sc.best) {
      tuneTo(sc.best.freq, { dur: 0.9 });
      HR.ui.toast('Starkaste toppen i strålen: ' + U.fmtFreq(sc.best.freq), 'ok');
    } else {
      tuneTo(Math.pow(10, sc.home), { dur: 0.8 });
      HR.say('Inget sänder i strålen just nu. Vrid skeppet åt ett annat håll och sök igen.', { key: 'tuner-scan-none', cooldown: 20 });
    }
  }
  function stepScan(dt) {
    var a = logF, b = Math.min(LMAX, a + SCAN_RATE * dt), list = HR.signals;
    for (var i = 0; i < list.length; i++) {
      var s = list[i], e = s.entity; if (!(e.freq >= FMIN && e.freq <= FMAX)) continue;
      var lf = log10(e.freq);
      if (lf >= a && lf <= b && s.presence > scan.bestP) { scan.bestP = s.presence; scan.best = e; }
    }
    setLog(b, true);
    if (b >= LMAX) stopScan(true);
  }

  // ---------- AFC: automatisk finjustering ----------
  function afc() {
    var tolLog = afcPx / Math.max(cw, 200) * 2 * hs, best = null, bd = 1e9, i, d, list = HR.signals, bp = 0.12;
    for (i = 0; i < list.length; i++) {
      var s = list[i], e = s.entity; if (!(e.freq > 0) || s.presence < bp) continue;
      d = Math.abs(log10(e.freq) - logF);
      if (d < tolLog) { bp = s.presence; best = log10(e.freq); }
    }
    if (best == null) {
      var minImp = zoomI === 0 ? 5 : zoomI === 1 ? 3 : 1;
      for (i = 0; i < LINES.length; i++) {
        var L = LINES[i]; if (!L.on || (L.l.importance || 0) < minImp) continue;
        d = Math.abs(L.lf - logF); if (d < tolLog && d < bd) { bd = d; best = L.lf; }
      }
      if (eraLf === eraLf) { d = Math.abs(eraLf - logF); if (d < tolLog && d < bd) { bd = d; best = eraLf; } }
    }
    if (best != null && Math.abs(best - logF) > 1e-6) sweep = { from: logF, to: best, t: 0, dur: 0.22 };
  }

  // ---------- upptäckter: naturliga linjer ----------
  var HI_TEXT = 'Frekvens 1 420,405 751 768 MHz, våglängd 21,106 cm. En väteatom är en proton och en elektron som båda snurrar. ' +
    'När elektronens spinn slår om från parallellt till motriktat sänder atomen ut en radiofoton – alltid på exakt den här frekvensen. ' +
    'För en enskild atom händer det i snitt en gång på ungefär 11 miljoner år, men väte är universums vanligaste ämne, så hela himlen lyser svagt av det. ' +
    'Ewen och Purcell hörde linjen första gången 1951, och med den kartlades Vintergatans spiralarmar tvärs igenom stoftet som skymmer synligt ljus. ' +
    'Varje radioastronom i kosmos borde känna till den. Därför letar SETI här – och därför är det här man ropar om man vill bli hittad.';
  function discoverLine(L) {
    var l = L.l, id = 'line:' + l.id, isHI = l.id === 'hi-21cm';
    var text = isHI ? HI_TEXT : l.desc + ' Frekvens: ' + U.fmtFreq(l.freq) + ', våglängd ' + fmtWave(l.freq) + '.' + (l.species ? ' Ämne: ' + l.species + '.' : '') + (l.source ? ' Källa: ' + l.source + '.' : '');
    if (!HR.discover(id, { title: isHI ? 'Vätelinjen – 21 cm' : l.name, text: text, kind: 'line', real: l.real, points: 40 + 20 * (l.importance || 1) })) return;
    if (isHI) HR.say('Vätelinjen, 1420 MHz – universums vanligaste atom. Naturen sänder här av sig själv. Hittar du något smalt och starkt intill den kan det vara någon som vill bli hittad.', { tone: 'science', key: 'tuner-line-hi' });
    else HR.say(l.name + ', ' + U.fmtFreq(l.freq) + '. ' + l.desc, { tone: 'science', key: 'tuner-line-' + l.id });
  }
  function discoverCmb(beyond) {
    var txt = 'Big Bangs efterglöd: ljuset som släpptes fritt när universum var omkring 380 000 år gammalt och 3 000 K varmt. ' +
      'Rymdens utvidgning har sedan dess tänjt ut det drygt tusen gånger. Idag är det en nästan perfekt svartkropp på 2,725 K med toppen vid 160,2 GHz. ' +
      'Toppen ligger 58,79 GHz högre för varje kelvin: res bakåt i tiden så blir strålningen varmare och toppen vandrar uppåt, tills den lämnar radioskalan och blir infrarött och synligt ljus. ' +
      'Penzias och Wilson upptäckte bruset 1964.';
    if (!HR.discover('line:cmb', { title: 'Kosmiska bakgrundsstrålningen', text: txt, kind: 'line', real: true, points: 140 })) return;
    HR.say(beyond ? 'Det här bruset är bakgrundsstrålningens undre kant. I den här eran är universum ' + U.fmtNum(cmbT, 0) + ' K varmt och toppen ligger vid ' + fmtBig(cmbPeak) + ' – ' + emName(cmbPeak) + ', bortom skalan.'
      : 'Den breda puckeln är bakgrundsstrålningen – Big Bangs efterglöd. Just nu är den ' + U.fmtNum(cmbT, cmbT < 10 ? 3 : 0) + ' K och har toppen vid ' + U.fmtFreq(cmbPeak) + '.', { tone: 'science', key: 'tuner-cmb' });
  }
  function discoverEra() {
    var f = Math.pow(10, eraLf);
    if (!HR.discover('line:hi-rodforskjuten', { title: '21 cm från en annan tid', kind: 'line', real: true, points: 120,
      text: 'Väte sänder alltid på 1 420,4 MHz, men ljus från det unga universum tänjs ut av rymdens utvidgning på vägen hit. ' +
        'Från eran du befann dig i (rödförskjutning z ≈ ' + U.fmtNum(eraZ, eraZ < 10 ? 2 : 0) + ') når linjen dagens teleskop på ' + U.fmtFreq(f) + ' i stället. ' +
        'Varje frekvens under 1 420 MHz är alltså en egen tidpunkt i universums historia – så letar radioastronomer efter den kosmiska gryningen, mitt bland FM-radio och tv-sändare.' })) return;
    HR.say('Här, på ' + U.fmtFreq(f) + ', hamnar vätelinjen från den här eran när den når vår egen tid. Frekvensen visar hur mycket rymden har vuxit sedan dess.', { tone: 'science', key: 'tuner-era' });
  }
  function dwell(dt) {
    hearLine = null;
    if (sweep || scan || jamT > 0) { cmbDwell = eraDwell = 0; return; }
    var best = null, bd = LTOL, i, d;
    for (i = 0; i < LINES.length; i++) { d = Math.abs(LINES[i].lf - logF); if (d < bd) { bd = d; best = LINES[i]; } }
    for (i = 0; i < LINES.length; i++) if (LINES[i] !== best) LINES[i].t = 0;
    if (best) {
      hearLine = best;
      if (best.on) { best.t += dt; if (best.t >= DWELL && !disc('line:' + best.l.id)) discoverLine(best); } else best.t = 0;
    }
    // bakgrundsstrålningen
    var onCmb = cmbAmp > 0.05 && (cmbPeak <= FMAX ? Math.abs(logF - cmbLf) < 0.15 : (logF > LMAX - 0.3 && cmbAt(logF) > 0.12));
    if (onCmb) { cmbDwell += dt; if (cmbDwell >= DWELL && !disc('line:cmb')) discoverCmb(cmbPeak > FMAX); } else cmbDwell = 0;
    if (eraLf === eraLf && Math.abs(logF - eraLf) < LTOL * 1.5) { eraDwell += dt; if (eraDwell >= DWELL && !disc('line:hi-rodforskjuten')) discoverEra(); } else eraDwell = 0;
  }

  // ---------- text ----------
  function near(arr, tol) { var b = null, bd = tol; for (var i = 0; i < arr.length; i++) { var d = Math.abs(arr[i].lf - logF); if (d < bd) { bd = d; b = arr[i]; } } return b; }
  function refreshText() {
    if (!ui.freq) return;
    var f = S.freq, top = HR.signals[0], e, txt, cls = '', i;
    ui.freq.textContent = U.fmtFreq(f);
    ui.band.textContent = bandName(f) + ' · λ ' + fmtWave(f);
    if (jamT > 0) { txt = 'Störning – mottagaren blockerad (' + Math.ceil(jamT) + ' s)'; cls = 'tuner-warn'; }
    else if (scan) { txt = 'Sveper skalan …'; }
    else if (S.locked) { e = S.locked; var ch = character(e); txt = sourceLabel(e) + (disc(e.id) || !ch ? '' : ' · ' + ch); cls = 'tuner-ok'; }
    else if (top && top.strength > 0.25) { txt = 'Signal: ' + sourceLabel(top.entity) + (top.strength > 0.5 ? ' – låser …' : ' – finjustera eller sikta bättre'); }
    else if (hearLine) {
      txt = hearLine.on ? hearLine.l.name + (hearLine.l.kind === 'maser' ? ' (maser)' : '') : 'Referens: ' + hearLine.l.name + (hearLine.earth ? ' – hörs bara vid jorden' : ' – finns inte i den här eran');
      cls = hearLine.on ? 'tuner-sci' : '';
    }
    else if (eraLf === eraLf && Math.abs(logF - eraLf) < LTOL * 1.5) { txt = '21 cm från den här eran når oss här'; cls = 'tuner-sci'; }
    else {
      var m = near(MAG, LTOL), h = S.hyperOn ? near(HYP, LTOL) : null, r = near(RES, LTOL * 2), off = null;
      for (i = 0; i < HR.signals.length && i < 12; i++) if (HR.signals[i].presence > (off ? off.presence : 0.25) && HR.signals[i].freqMatch < 0.3) off = HR.signals[i];
      if (h) { txt = h.name + ' (hyperrealm, fiktion)'; cls = 'tuner-hyp'; }
      else if (m) { txt = 'Magisk frekvens: ' + m.name; cls = 'tuner-sci'; }
      else if (off) { txt = 'Något sänder i strålen – ' + (off.entity.freq > f ? 'högre upp ▶' : '◀ längre ner'); }
      else if (cmbAmp > 0.05 && cmbPeak <= FMAX && Math.abs(logF - cmbLf) < 0.15) { txt = 'Bakgrundsstrålningen, ' + U.fmtNum(cmbT, cmbT < 10 ? 3 : 0) + ' K'; cls = 'tuner-sci'; }
      else if (cmbPeak > FMAX && logF > LMAX - 0.3) { txt = 'CMB-toppen vid ' + fmtBig(cmbPeak) + ' – bortom skalan'; }
      else if (r) { txt = 'Referens: ' + r.name; }
      else if (WH && f > WH.fMin && f < WH.fMax && S.logT >= 5.4) { txt = 'Vattenhålet – brus, inget särskilt'; }
      else if (S.logT < 5.4) { txt = 'Urplasma – bara glöd och brus'; }
      else txt = 'Brus';
    }
    if (ui.hear.textContent !== txt) ui.hear.textContent = txt;
    ui.hear.className = 'tuner-hear ' + cls;
    // låsindikator
    var st, sc;
    if (jamT > 0) { st = 'STÖRD'; sc = 'tuner-warn'; }
    else if (S.locked) { st = 'LÅST'; sc = 'tuner-ok'; }
    else if (lockCand) { st = 'LÅSER ' + Math.round(U.clamp(lockT / LOCK_T, 0, 1) * 100) + ' %'; sc = 'tuner-sig'; }
    else { st = 'SÖKER'; sc = ''; }
    if (ui.lock.textContent !== st) ui.lock.textContent = st;
    ui.lock.className = 'tuner-lock mono ' + sc;
    if (ui.cmbChip) ui.cmbChip.disabled = cmbPeak > FMAX || cmbPeak < FMIN;
  }

  // ---------- UI ----------
  function css() {
    var s = document.createElement('style');
    s.textContent = [
      '.tuner-wrap{display:flex;flex-direction:column;gap:6px;min-width:0}',
      '.tuner-col{display:flex;flex-direction:column;gap:6px;min-width:0}',
      '.tuner-keys{min-width:0}.tuner-head{display:flex;gap:8px;align-items:center;justify-content:space-between;min-width:0}',
      '.tuner-freq{font:600 25px/1 var(--f-mono);font-variant-numeric:tabular-nums;color:var(--signal);white-space:nowrap;letter-spacing:-.01em;text-shadow:0 0 14px rgba(255,179,71,.45);min-width:0}',
      '.tuner-zoom{display:flex;flex:none;border:1px solid var(--line);border-radius:9px;overflow:hidden}',
      '.tuner-zoom button{font:600 11px/1 var(--f-display);letter-spacing:.04em;color:var(--dim);background:transparent;border:0;border-left:1px solid var(--line);width:44px;height:40px;cursor:pointer;padding:0}',
      '.tuner-zoom button:first-child{border-left:0}',
      '.tuner-zoom button.tuner-on{background:rgba(255,179,71,.18);color:var(--signal)}',
      '.tuner-band{font:500 11.5px/1.25 var(--f-mono);color:var(--dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.tuner-hear{font:600 12.5px/1.35 var(--f-body);color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-height:17px}',
      '.tuner-hear.tuner-sci{color:var(--cold)}.tuner-hear.tuner-ok{color:var(--ok)}.tuner-hear.tuner-warn{color:var(--warn)}.tuner-hear.tuner-hyp{color:var(--hyper)}',
      '.tuner-cv{display:block;width:100%;height:clamp(84px,calc(52vh - 284px),150px);border:1px solid var(--line);border-radius:8px;background:#04070e;touch-action:pan-y;cursor:ew-resize}',
      '.tuner-keys{display:flex;gap:4px}',
      '.tuner-keys button{flex:1 1 0;min-width:0;height:42px;padding:0;font:600 13px/1 var(--f-mono);color:var(--text);background:rgba(255,255,255,.06);border:1px solid var(--line);border-radius:9px;cursor:pointer;touch-action:none}',
      '.tuner-keys button:active,.tuner-keys button.tuner-held{background:rgba(255,179,71,.22);border-color:var(--signal)}',
      '.tuner-keys button.tuner-dec{font-size:11px;color:var(--signal)}',
      '.tuner-chips{display:flex;gap:5px;overflow-x:auto;overflow-y:hidden;touch-action:pan-x;scrollbar-width:none;-webkit-overflow-scrolling:touch;padding-bottom:1px}',
      '.tuner-chips::-webkit-scrollbar{display:none}',
      '.tuner-chip{flex:none;height:40px;padding:0 11px;font:600 12px/1 var(--f-mono);color:var(--cold);background:rgba(127,214,255,.07);border:1px solid rgba(127,214,255,.4);border-radius:20px;cursor:pointer;white-space:nowrap}',
      '.tuner-chip.tuner-spec{color:var(--signal);background:rgba(255,179,71,.07);border-color:rgba(255,179,71,.4)}',
      '.tuner-chip:disabled{opacity:.4}',
      '.tuner-foot{display:flex;gap:8px;align-items:center;min-width:0;height:24px}',
      '.tuner-meter{flex:1 1 60px;min-width:40px;height:14px;border:1px solid var(--line);border-radius:7px;background:rgba(0,0,0,.45);position:relative;overflow:hidden}',
      '.tuner-meter i{position:absolute;left:0;top:0;bottom:0;width:100%;transform-origin:0 50%;transform:scaleX(0);background:linear-gradient(90deg,#2a7896,#ffb347 55%,#8fe3a2)}',
      '.tuner-meter b{position:absolute;left:50%;top:0;bottom:0;width:1px;background:rgba(233,230,220,.7)}',
      '.tuner-lock{flex:none;font-size:11px;font-weight:600;letter-spacing:.06em;color:var(--dim);border:1px solid var(--line);border-radius:6px;padding:4px 7px;min-width:82px;text-align:center;white-space:nowrap}',
      '.tuner-lock.tuner-ok{color:#06140a;background:var(--ok);border-color:var(--ok)}.tuner-lock.tuner-sig{color:var(--signal);border-color:var(--signal)}.tuner-lock.tuner-warn{color:var(--warn);border-color:var(--warn)}',
      '.tuner-scan{flex:none;position:sticky;left:0;z-index:1;height:40px;padding:0 12px;font:700 12px/1 var(--f-display);letter-spacing:.04em;color:#1a1206;background:var(--signal);border:1px solid var(--signal);border-radius:20px;cursor:pointer;white-space:nowrap;box-shadow:6px 0 10px rgba(8,11,19,.9)}',
      '.tuner-scan.tuner-busy{background:#0b101b;color:var(--signal)}',
      '@media (min-width:561px){.tuner-cv{height:140px}}',
      '@media (max-width:560px) and (max-height:700px){.tuner-wrap,.tuner-col{gap:5px}.tuner-band{display:none}.tuner-cv{height:clamp(68px,calc(52vh - 264px),150px)}}',
      '@media (max-width:380px){.tuner-freq{font-size:21px}.tuner-zoom button{width:40px}.tuner-lock{min-width:70px;font-size:10px}}',
      '@media (max-height:480px) and (min-width:640px){#panel-tuner{width:min(690px,100%)}',
      '.tuner-wrap{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:5px 12px;align-items:center;grid-template-areas:"head keys" "cv chips" "cv band" "cv hear" "cv foot"}',
      '.tuner-col{display:contents}.tuner-head{grid-area:head}.tuner-keys{grid-area:keys}.tuner-chips{grid-area:chips}.tuner-band{grid-area:band}.tuner-hear{grid-area:hear}.tuner-foot{grid-area:foot}',
      '.tuner-cv{grid-area:cv;align-self:stretch;height:0;min-height:100%}.tuner-freq{font-size:22px}.tuner-hear{white-space:normal;min-height:34px;align-self:start}}'
    ].join('\n');
    document.head.appendChild(s);
  }
  function holdButton(b, fn) {
    var timer = null, n = 0;
    function stop() { if (timer) { clearTimeout(timer); timer = null; } b.classList.remove('tuner-held'); }
    function rep() { n++; fn(Math.min(6, 1 + n * 0.12)); timer = setTimeout(rep, Math.max(28, 130 * Math.pow(0.9, n))); }
    b.addEventListener('pointerdown', function (ev) {
      if (helpMode()) return;
      ev.preventDefault(); stop(); n = 0; b.classList.add('tuner-held');
      try { b.setPointerCapture(ev.pointerId); } catch (x) {}
      fn(1); timer = setTimeout(rep, 360);
    });
    b.addEventListener('pointerup', stop); b.addEventListener('pointercancel', stop); b.addEventListener('lostpointercapture', stop);
    b.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); if (!helpMode()) fn(1); } });
    b.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
  }
  function build(body) {
    var el = HR.ui.el, help = HR.ui.help;
    ui.freq = help(el('div', { class: 'tuner-freq', text: U.fmtFreq(S.freq) }), 'Frekvensen mottagaren lyssnar på just nu.');
    ui.zoom = ZNAMES.map(function (nm, i) {
      var b = el('button', { type: 'button', text: nm, class: i === zoomI ? 'tuner-on' : '', 'aria-label': 'Zoom ' + nm, onclick: function () { if (!helpMode()) setZoom(i); } });
      return help(b, ['Visar sex dekader av spektrumet på en gång – bra för att leta.', 'Visar en dekad runt din frekvens.', 'Förstorar kraftigt runt din frekvens så att du kan finjustera exakt.'][i]);
    });
    ui.band = help(el('div', { class: 'tuner-band' }), 'Vilket radioband frekvensen ligger i, och hur lång vågen är.');
    ui.hear = help(el('div', { class: 'tuner-hear', text: 'Brus' }), 'Vad mottagaren hör just nu: en känd spektrallinje, en låst källa eller bara brus.');
    cv = help(el('canvas', { class: 'tuner-cv', 'aria-label': 'Spektrum och vattenfall' }), 'Spektrum överst, vattenfall under: toppar är sådant som sänder dit skeppet pekar. Dra i sidled för att ställa in frekvensen.');
    ctx = cv.getContext('2d'); wf = document.createElement('canvas'); wctx = wf.getContext('2d'); buildLUT();
    var dragId = null, dragX = 0;
    cv.addEventListener('pointerdown', function (ev) { if (helpMode()) return; dragId = ev.pointerId; dragX = ev.clientX; try { cv.setPointerCapture(ev.pointerId); } catch (x) {} });
    cv.addEventListener('pointermove', function (ev) {
      if (dragId !== ev.pointerId || !cw) return;
      var dx = ev.clientX - dragX; if (!dx) return; dragX = ev.clientX;
      userTune(-dx / cw * 2 * hs);
    });
    var end = function (ev) { if (dragId === ev.pointerId) dragId = null; };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.addEventListener('wheel', function (ev) { ev.preventDefault(); wheel(ev.deltaY, ev.shiftKey); }, { passive: false });

    var keys = el('div', { class: 'tuner-keys' });
    [['−dek', -1, true, 'Hoppar en hel dekad nedåt i frekvens (tio gånger lägre).'], ['◀◀', -12, false, 'Stegar nedåt i frekvens. Håll in för att svepa snabbare.'],
      ['◀', -1, false, 'Finjusterar nedåt, ett litet steg i taget. Håll in för att upprepa.'], ['▶', 1, false, 'Finjusterar uppåt, ett litet steg i taget. Håll in för att upprepa.'],
      ['▶▶', 12, false, 'Stegar uppåt i frekvens. Håll in för att svepa snabbare.'], ['+dek', 1, true, 'Hoppar en hel dekad uppåt i frekvens (tio gånger högre).']
    ].forEach(function (k) {
      var b = el('button', { type: 'button', text: k[0], class: k[2] ? 'tuner-dec' : '', 'aria-label': k[3] });
      help(b, k[3]);
      if (k[2]) b.addEventListener('click', function () { if (!helpMode()) { tuneTo(Math.pow(10, U.clamp(logF + k[1], LMIN, LMAX)), { dur: 0.45 }); snapped = false; restT = -0.5; } });
      else holdButton(b, function (acc) { userTune(k[1] * fineStep() * acc); });
      keys.appendChild(b);
    });

    ui.bar = el('i');
    var meter = help(el('div', { class: 'tuner-meter', role: 'meter', 'aria-label': 'Signalstyrka' }, [ui.bar, el('b')]), 'Signalstyrka. Över mittstrecket i 1,2 sekunder låser mottagaren på källan.');
    ui.lock = help(el('div', { class: 'tuner-lock mono', text: 'SÖKER' }), 'Visar om mottagaren har låst på en källa.');
    ui.scan = help(el('button', { type: 'button', class: 'tuner-scan', text: 'Sök i strålen', onclick: function () { if (helpMode()) return; if (scan) stopScan(false); else startScan(); } }),
      'Sveper hela skalan och stannar på den starkaste signalen dit skeppet pekar. Tar några sekunder.');

    var chips = help(el('div', { class: 'tuner-chips' }), 'Förval för berömda frekvenser. Svep i sidled för fler.');
    function chip(label, hzFn, text, spec) {
      var b = el('button', { type: 'button', class: 'tuner-chip' + (spec ? ' tuner-spec' : ''), text: label, onclick: function () { if (helpMode()) return; var hz = hzFn(); if (hz >= FMIN && hz <= FMAX) { tuneTo(hz); if (zoomI === 0) setZoom(1); } } });
      help(b, text); chips.appendChild(b); return b;
    }
    chips.appendChild(ui.scan);
    var l;
    chip('H 21 cm', function () { return HI; }, 'Ställer in vätelinjen, 1420,40575 MHz – universums vanligaste atom.');
    l = lineById('oh-1667'); chip('OH 1667', function () { return l ? l.freq : 1667.359e6; }, 'Ställer in hydroxylens linje på 1667 MHz, vattenhålets övre kant.');
    var wm = magicById('vattenhalets-mitt');
    chip('Vattenhålet', function () { return wm ? wm.freq : 1543.882e6; }, 'Ställer in mitten av vattenhålet, det tysta bandet mellan väte och hydroxyl där SETI helst lyssnar.');
    l = lineById('h2o-22ghz'); chip('H₂O 22 GHz', function () { return l ? l.freq : 22.23508e9; }, 'Ställer in vattenmasern på 22,235 GHz.');
    ui.cmbChip = chip('CMB', function () { return cmbPeak; }, 'Ställer in bakgrundsstrålningens topp för den tid du befinner dig i (160,2 GHz idag).');
    var short = { 'hi-halv': '½·H', 'tritium': 'Tritium', 'hi-dubbel': '2·H', 'hi-e': 'H·e', 'hi-pi': 'H·π', 'hi-2pi': 'H·2π', 'positronium': 'Positronium' };
    MAG.forEach(function (m) {
      if (m.m.id === 'hi' || m.m.id === 'vattenhalets-mitt') return;
      chip(short[m.m.id] || m.name, function () { return m.m.freq; }, 'Magisk frekvens: ' + m.name + ', ' + U.fmtFreq(m.m.freq) + (m.m.real === false ? ' (spekulation).' : '.'), m.m.real === false);
    });

    body.appendChild(el('div', { class: 'tuner-wrap' }, [
      el('div', { class: 'tuner-col' }, [el('div', { class: 'tuner-head' }, [ui.freq, el('div', { class: 'tuner-zoom', role: 'group', 'aria-label': 'Zoom' }, ui.zoom)]), ui.band, ui.hear, cv]),
      el('div', { class: 'tuner-col' }, [keys, chips, el('div', { class: 'tuner-foot' }, [meter, ui.lock])])
    ]));
  }
  function wheel(dy, coarse) {
    if (!dy) return;
    userTune(-(dy > 0 ? 1 : -1) * fineStep() * (coarse ? 20 : 2) * U.clamp(Math.abs(dy) / 100, 0.3, 3));
  }

  // ---------- modul ----------
  HR.tuner = { tuneTo: tuneTo, isJammed: function () { return jamT > 0; } };

  HR.register({
    id: 'tuner',
    init: function () {
      css();
      panel = HR.ui.addPanel({
        id: 'tuner', label: 'Radio', title: 'Mottagare',
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 14h3l2-8 3 13 3-16 3 14 2-5h4"/></svg>',
        help: 'Öppnar radiomottagaren: ställ in frekvens och se vad som sänder dit skeppet pekar.',
        build: build,
        onOpen: function () {
          needSize = true; setTimeout(resizeCanvas, 0);
          HR.say('Det här är mottagaren. Antennen pekar dit skeppet pekar. Dra i spektrumet eller använd knapparna för att ställa in – en bärnstensfärgad topp är något som sänder.', { key: 'tuner-intro' });
        },
        onClose: function () { if (scan) stopScan(false); }
      });
      HR.tuner.panel = panel;
      function onJam(p) {
        var sec = +(p && p.seconds) || 4; jamT = Math.max(jamT, sec); lockCand = null; lockT = 0;
        if (scan) stopScan(false);
        HR.say('Någon stör mottagaren. Jag kan inte låsa förrän störningen har lagt sig.', { tone: 'warn', key: 'tuner-jam', cooldown: 40 });
      }
      HR.bus.on('jam', onJam); HR.bus.on('aliens:jam', onJam);
      HR.bus.on('wheel', function (p) { if (panel && panel.isOpen && !S.modal) wheel(p.dy, false); });
      HR.bus.on('resize', function () { needSize = true; });
      HR.bus.on('signal:lock', function (p) {
        var e = p.entity; if (!e) return; loseT = 0;
        var ch = character(e);
        if (!panel || !panel.isOpen) HR.ui.toast(disc(e.id) ? 'Låst: ' + (e.name || 'källa') : 'Låst på okänd källa' + (ch ? ' – ' + ch : ''), 'ok');
        HR.say('Mottagaren har låst. Håll skeppet riktat mot källan så tappar vi den inte.', { key: 'tuner-first-lock', tone: 'ok' });
      });
      HR.bus.on('gift', function (p) {
        if (!p || p.kind !== 'tuner-range') return;
        afcPx = 14; HR.ui.toast('Mottagaren uppgraderad: finjusteringen fångar toppar på längre håll.', 'ok');
      });
      window.addEventListener('keydown', function (ev) {
        if (!S.started || S.modal || ev.ctrlKey || ev.metaKey || ev.altKey) return;
        if (ev.target && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return;
        var dir = (ev.code === 'BracketLeft' || ev.key === '[') ? -1 : (ev.code === 'BracketRight' || ev.key === ']') ? 1 : 0;
        if (!dir) return;
        userTune(dir * fineStep() * (ev.shiftKey ? 25 : 1.5));
      });
      refreshCosmo();
    },
    update: function (dt, t) {
      tNow = t;
      if (!S.started) return;
      var open = panel && panel.isOpen, top, i;
      if (jamT > 0) jamT = Math.max(0, jamT - dt);
      // någon annan ändrade frekvensen
      if (S.freq !== lastSet) { var nl = U.clamp(log10(S.freq), LMIN, LMAX); wfShift += (nl - logF) / (2 * hs) * cw * dpr; logF = nl; lastSet = S.freq; sweep = null; if (scan) stopScan(false); snapped = true; }
      if (scan) stepScan(dt);
      else if (sweep) {
        sweep.t += dt; var q = Math.min(1, sweep.t / sweep.dur); q = q * q * (3 - 2 * q);
        var to = sweep.to; setLog(sweep.from + (to - sweep.from) * q, true);
        if (q >= 1) { sweep = null; setLog(to, true); }
      } else {
        restT += dt;
        if (!snapped && restT > 0.4) { snapped = true; afc(); }
      }
      // lås
      top = HR.signals[0];
      if (jamT > 0) { lockCand = null; lockT = 0; }
      else if (top && top.strength > 0.5 && top.entity !== S.locked) {
        if (lockCand === top.entity) lockT += dt; else { lockCand = top.entity; lockT = dt; }
        if (lockT >= LOCK_T) { var en = lockCand; lockCand = null; lockT = 0; loseT = 0; HR.lock(en); }
      } else { lockCand = null; lockT = 0; }
      if (S.locked) {
        var sg = HR.signalOf(S.locked);
        if (!sg || sg.strength < 0.2) { loseT += dt; if (loseT >= LOSE_T) { loseT = 0; HR.lock(null); } } else loseT = 0;
      }
      dwell(dt);
      // 5 gånger i sekunden: kosmologi, text, dockvarning
      tick5 += dt;
      if (tick5 >= 0.2) {
        tick5 = 0; refreshCosmo();
        if (open) refreshText();
        else if (panel) {
          var al = false;
          if (!S.locked) for (i = 0; i < HR.signals.length && i < 8; i++) if (HR.signals[i].presence > 0.45 && HR.signals[i].freqMatch < 0.5) { al = true; break; }
          panel.button.classList.toggle('alert', al);
          if (al) HR.say('Något sänder dit vi pekar, men mottagaren står på fel frekvens. Öppna Mottagaren och ställ in toppen.', { key: 'tuner-alert', tone: 'info' });
        }
      }
      if (!open) return;
      if (needSize || !cw) { resizeCanvas(); if (!cw) return; }
      if (ui.bar) ui.bar.style.transform = 'scaleX(' + (jamT > 0 ? 0.1 + Math.random() * 0.5 : top ? U.clamp(top.strength, 0, 1) : 0).toFixed(3) + ')';
      wfAcc += dt; drawFlip = !drawFlip;
      var row = wfAcc >= 0.075;
      if (!row && HR.lowPower && drawFlip) return;
      compute(t);
      if (row) { var nr = Math.min(3, Math.floor(wfAcc / 0.075)); wfAcc = Math.min(wfAcc - nr * 0.075, 0.075); while (nr-- > 0) pushRow(); }
      draw(t);
    }
  });
})();
