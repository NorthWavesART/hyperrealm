/* Hyperrealm — audio.js
   Allt ljud, syntetiserat med Web Audio (inga filer).

   Signalväg:  [bädd, motor, mottagare, effekter] -> dry -> world (lågpass = "rödförskjutning" nära svarta hål)
               -> master -> kompressor -> out (mute) -> högtalare.   Eko: rev = två korskopplade fördröjningar.
               Det svarta hålets mullrande och UI-klick går förbi world-filtret.
   Nivåer (mätta med OfflineAudioContext, se HR.audio._offline): bädd ca -24 dBFS RMS, mottagarens starkaste
   signal ca -12 dBFS topp, största ögonblicket (kontakt) ca -6 dBFS topp före kompressorn.

   Allt som låter länge är ett fast litet antal noder som skapas en gång. En schemaläggare (setInterval 50 ms,
   ~250 ms framförhållning mot ctx.currentTime) lägger pulser som automation på befintliga noder.
   Bara sällsynta händelser (upptäckt, kontakt, tidshopp ...) skapar kortlivade noder.

   Runda 5: bädden har inga fasta toner (spelaren hörde ett ihållande "ehhhh"). Den är mjukt rörligt rosa brus,
   ca 12 dB tystare än förut; motorn är nästan tyst på tomgång. Bädden följer reglaget "Musik och miljöljud"
   (volMusic), hörs svagare i gåläget och duckas när jazzen spelar ombord ('jazz:start'/'jazz:stop').

   HR.audio = { muted(), setMuted(b), blip(kind), duck(amount 0..1, secs, key?), duckLevel() }
     blip(kind): 'click' 'tick' 'ok' 'warn' 'error' 'alien' 'science' 'lock' 'lost' 'open' 'close' 'ping'            */
(function () {
  'use strict';
  var HR = window.HR, U = HR.util;
  var AC = window.AudioContext || window.webkitAudioContext;
  var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;

  var G = null;                                   // det levande ljudträdet (null tills 'start')
  var muted = !!HR.save.get('audio.muted', false);
  var btn = null, timer = null, suspendTimer = null;
  var LOOKAHEAD = 0.25, TICK_MS = 50, MAX_SHOTS = 30, NVOICE = 3;

  var ICON_ON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18 6.5a7.8 7.8 0 0 1 0 11"/></svg>';
  var ICON_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';

  // ---------- epokernas klangfärg ----------
  // pad = djup matta, roar = plasmabrus, rumble = dovt muller, shim = skimmer, hum = lågt brum, lone = ensam ton
  var PROFILES = {
    'planck':            { pad: 0.25, roar: 1.00, rumble: 1.0, shim: 0.00, hum: 0.0, lone: 0.0, f0: 55.0 },
    'grand-unification': { pad: 0.25, roar: 0.95, rumble: 1.0, shim: 0.00, hum: 0.0, lone: 0.0, f0: 55.0 },
    'inflation':         { pad: 0.30, roar: 1.00, rumble: 0.9, shim: 0.10, hum: 0.0, lone: 0.0, f0: 61.7 },
    'electroweak':       { pad: 0.30, roar: 0.90, rumble: 0.9, shim: 0.05, hum: 0.0, lone: 0.0, f0: 55.0 },
    'quark':             { pad: 0.30, roar: 0.85, rumble: 0.8, shim: 0.05, hum: 0.0, lone: 0.0, f0: 55.0 },
    'hadron':            { pad: 0.35, roar: 0.78, rumble: 0.8, shim: 0.05, hum: 0.0, lone: 0.0, f0: 55.0 },
    'lepton':            { pad: 0.35, roar: 0.70, rumble: 0.7, shim: 0.05, hum: 0.0, lone: 0.0, f0: 58.3 },
    'nucleosynthesis':   { pad: 0.40, roar: 0.62, rumble: 0.7, shim: 0.08, hum: 0.0, lone: 0.0, f0: 58.3 },
    'photon':            { pad: 0.45, roar: 0.50, rumble: 0.6, shim: 0.10, hum: 0.1, lone: 0.0, f0: 61.7 },
    'recombination':     { pad: 0.55, roar: 0.26, rumble: 0.4, shim: 0.35, hum: 0.1, lone: 0.0, f0: 65.4 },
    'dark-ages':         { pad: 0.05, roar: 0.02, rumble: 0.1, shim: 0.00, hum: 0.6, lone: 0.0, f0: 49.0 },
    'cosmic-dawn':       { pad: 0.45, roar: 0.04, rumble: 0.1, shim: 1.00, hum: 0.1, lone: 0.0, f0: 73.4 },
    'reionization':      { pad: 0.65, roar: 0.06, rumble: 0.15, shim: 0.70, hum: 0.0, lone: 0.0, f0: 73.4 },
    'cosmic-noon':       { pad: 0.95, roar: 0.05, rumble: 0.2, shim: 0.30, hum: 0.0, lone: 0.0, f0: 73.4 },
    'present':           { pad: 1.00, roar: 0.02, rumble: 0.15, shim: 0.16, hum: 0.0, lone: 0.0, f0: 73.4 },
    'near-future':       { pad: 0.90, roar: 0.02, rumble: 0.15, shim: 0.10, hum: 0.0, lone: 0.05, f0: 69.3 },
    'late-stelliferous': { pad: 0.45, roar: 0.01, rumble: 0.1, shim: 0.04, hum: 0.0, lone: 0.30, f0: 65.4 },
    'degenerate':        { pad: 0.08, roar: 0.00, rumble: 0.05, shim: 0.00, hum: 0.05, lone: 0.60, f0: 61.7 },
    'black-hole':        { pad: 0.03, roar: 0.00, rumble: 0.12, shim: 0.00, hum: 0.08, lone: 0.28, f0: 55.0 },
    'dark-era':          { pad: 0.00, roar: 0.00, rumble: 0.02, shim: 0.00, hum: 0.02, lone: 0.05, f0: 55.0 }
  };
  var tmpProf = { pad: 0, roar: 0, rumble: 0, shim: 0, hum: 0, lone: 0, f0: 65 };
  function profileNow() {
    var ep = HR.state.epoch, E = HR.env || {};
    var p = ep && PROFILES[ep.id];
    if (p) return p;
    var ch = E.chaos || 0, sd = E.starDensity == null ? 1 : E.starDensity;       // okänd epok: härled ur miljön
    tmpProf.pad = 0.1 + 0.8 * sd * (1 - ch); tmpProf.roar = ch; tmpProf.rumble = 0.15 + 0.8 * ch;
    tmpProf.shim = 0.15 * sd; tmpProf.hum = sd < 0.05 && ch < 0.1 ? 0.4 : 0; tmpProf.lone = 0; tmpProf.f0 = 65.4;
    return tmpProf;
  }

  // ---------- små hjälpare ----------
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  /* Mjuk måländring. Hoppar över om målet inte ändrats (håller automationslistan kort). */
  function sp(g, param, v, tau) {
    if (!isFinite(v)) return;
    var last = param._hr;
    if (last !== undefined && Math.abs(v - last) <= 1e-4 * Math.max(1, Math.abs(v))) return;
    param._hr = v;
    if (g.offline) param.setValueAtTime(v, g.ctx.currentTime);
    else param.setTargetAtTime(v, g.ctx.currentTime, tau || 0.08);
  }
  function mkGain(ctx, v) { var n = ctx.createGain(); n.gain.value = v; return n; }
  function mkOsc(ctx, type, f, det) { var o = ctx.createOscillator(); o.type = type; o.frequency.value = f; if (det) o.detune.value = det; o.start(); return o; }
  function mkFilter(ctx, type, f, q) { var b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q == null ? 0.7 : q; return b; }
  function mkPan(ctx, v) { if (!ctx.createStereoPanner) return mkGain(ctx, 1); var p = ctx.createStereoPanner(); p.pan.value = v; return p; }
  function chain() { for (var i = 0; i < arguments.length - 1; i++) arguments[i].connect(arguments[i + 1]); return arguments[arguments.length - 1]; }
  function noiseSrc(ctx, buf, rate) { var s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate || 1; s.start(); return s; }

  // ---------- bygg ljudträdet (fungerar även i en OfflineAudioContext, för mätning) ----------
  function buildGraph(ctx, offline) {
    var g = { ctx: ctx, offline: !!offline, shots: 0, lastTick: 0, n: 0 };
    var sr = ctx.sampleRate, i;

    // utgång
    g.out = mkGain(ctx, offline ? 1 : (muted ? 0 : 1));
    g.comp = ctx.createDynamicsCompressor();
    g.comp.threshold.value = -15; g.comp.knee.value = 12; g.comp.ratio.value = 3; g.comp.attack.value = 0.012; g.comp.release.value = 0.28;
    g.master = mkGain(ctx, 0.64);
    chain(g.master, g.comp, g.out, ctx.destination);
    g.world = mkFilter(ctx, 'lowpass', 20000, 0.5); g.world.connect(g.master);
    g.dry = mkGain(ctx, 1); g.dry.connect(g.world);
    g.ui = mkGain(ctx, 1); g.ui.connect(g.master);

    // "reverb": två korskopplade fördröjningar med dämpning – lång, mörk svans (RT60 ca 6 s)
    g.rev = mkGain(ctx, 1);
    var dA = ctx.createDelay(1.5), dB = ctx.createDelay(1.5); dA.delayTime.value = 0.311; dB.delayTime.value = 0.473;
    var lA = mkFilter(ctx, 'lowpass', 2600, 0.5), lB = mkFilter(ctx, 'lowpass', 2100, 0.5), fA = mkGain(ctx, 0.66), fB = mkGain(ctx, 0.66);
    g.rev.connect(dA); g.rev.connect(dB);
    chain(dA, lA, fA, dB); chain(dB, lB, fB, dA);
    g.revOut = mkGain(ctx, 0.55); g.revOut.connect(g.world);
    chain(lA, mkPan(ctx, -0.6), g.revOut); chain(lB, mkPan(ctx, 0.6), g.revOut);

    // effekter
    g.sfx = mkGain(ctx, 1); g.sfx.connect(g.dry);
    g.sfxSend = mkGain(ctx, 0.4); chain(g.sfx, g.sfxSend, g.rev);

    // brus (2 s vitt, loopas). Två källor med olika fart så att lagren inte är identiska.
    var buf = ctx.createBuffer(1, Math.floor(sr * 2), sr), d = buf.getChannelData(0), rnd = U.rng('hr-noise');
    for (i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
    g.noiseBuf = buf; g.nzA = noiseSrc(ctx, buf, 1); g.nzB = noiseSrc(ctx, buf, 0.83);

    // pulsvåg: smal puls per period, som en riktig pulsar som snurrar snabbare än örat hinner räkna
    var H = 40, re = new Float32Array(H), im = new Float32Array(H);
    for (i = 1; i < H; i++) re[i] = Math.exp(-i / 13);
    g.pulseWave = ctx.createPeriodicWave(re, im);

    // --- 1. bädd ---
    /* Ingen fast ton längre (spelaren hörde ett ihållande "ehhhh"): bädden är mjukt, långsamt rörligt rosa brus
       i tre lager med egna andningar och vandrande filter. Tonade inslag (glimtar, ensam ton, brum) kommer och går. */
    var pb = ctx.createBuffer(1, Math.floor(sr * 5), sr), pd = pb.getChannelData(0), prn = U.rng('hr-pink'), p0 = 0, p1 = 0, p2 = 0, pw;
    for (i = 0; i < pd.length; i++) { pw = prn() * 2 - 1; p0 = 0.99765 * p0 + pw * 0.099; p1 = 0.963 * p1 + pw * 0.2965; p2 = 0.57 * p2 + pw * 1.0527; pd[i] = (p0 + p1 + p2 + pw * 0.1848) * 0.2; }
    var xf = Math.floor(sr * 0.05); for (i = 0; i < xf; i++) { var xa = i / xf; pd[i] = pd[i] * xa + pd[pd.length - xf + i] * (1 - xa); }
    g.pinkBuf = pb;
    var a = g.amb = { k: 0, glintT: 0, rnd: U.rng('hr-glint') };
    a.out = mkGain(ctx, 1);
    a.vol = mkGain(ctx, 1); a.out.connect(a.vol); a.vol.connect(g.dry);               // a.vol: volym, läge och duckning
    a.send = mkGain(ctx, 0.5); chain(a.vol, a.send, g.rev);
    a.xsend = mkGain(ctx, 1); a.xsend.connect(g.rev);                                // extra eko för glimtar/ensam ton, följer a.vol
    a.pad = mkGain(ctx, 0); a.pad.connect(a.out);
    a.padLP = mkFilter(ctx, 'lowpass', 700, 0.3); a.padLP.connect(a.pad);
    function lfoTo(f, depth, param) { var o = mkOsc(ctx, 'sine', f), lg = mkGain(ctx, depth); chain(o, lg); lg.connect(param); return o; }
    // djupt lager: mörkt, långsamt andande
    var w1 = noiseSrc(ctx, pb, 1), w1f = mkFilter(ctx, 'lowpass', 170, 0.3), w1g = mkGain(ctx, 0.34);
    chain(w1, w1f, w1g, a.padLP); lfoTo(0.031, 0.16, w1g.gain); lfoTo(0.017, 45, w1f.frequency);
    // luftlager: filtret vandrar sakta upp och ned, ingen resonans
    var w2 = noiseSrc(ctx, pb, 0.913), w2h = mkFilter(ctx, 'highpass', 160, 0.3), w2f = mkFilter(ctx, 'lowpass', 600, 0.25), w2g = mkGain(ctx, 0.14);
    chain(w2, w2h, w2f, w2g, a.padLP); lfoTo(0.023, 260, w2f.frequency); lfoTo(0.047, 0.09, w2g.gain);
    // andetag: ljusare sus som kommer och går (amplituden går ned till noll)
    var w3 = noiseSrc(ctx, pb, 1.127), w3h = mkFilter(ctx, 'highpass', 500, 0.3), w3f = mkFilter(ctx, 'lowpass', 1500, 0.2), w3g = mkGain(ctx, 0.025);
    chain(w3, w3h, w3f, w3g, a.padLP); lfoTo(0.071, 0.025, w3g.gain); lfoTo(0.013, 400, w3f.frequency);
    a.roarBP = mkFilter(ctx, 'bandpass', 500, 0.5); a.roar = mkGain(ctx, 0);
    chain(g.nzA, a.roarBP, a.roar, a.out);
    a.turbDepth = mkGain(ctx, 0);                                                   // turbulens: två LFO:er river i brusnivån
    var t1 = mkOsc(ctx, 'sine', 0.83), t2 = mkOsc(ctx, 'triangle', 2.9), t2g = mkGain(ctx, 0.45);
    t1.connect(a.turbDepth); chain(t2, t2g, a.turbDepth); a.turbDepth.connect(a.roar.gain);
    a.rumLP = mkFilter(ctx, 'lowpass', 85, 0.5); a.rum = mkGain(ctx, 0); chain(g.nzA, a.rumLP, a.rum, a.out);
    // skimmer: glesa, mjuka glimtar (schemaläggs i tick) i stället för fasta höga toner
    a.shim = mkGain(ctx, 0); a.shim.connect(a.out); a.shimSend = mkGain(ctx, 1.2); chain(a.shim, a.shimSend, a.xsend);
    a.f0 = 73.4;
    // brum (mörkertiden): djupt, men andas helt ut och in (period ca 22 s)
    a.hum = mkGain(ctx, 0); a.hum.connect(a.out);
    a.humB = mkGain(ctx, 0.5); a.humB.connect(a.hum); lfoTo(0.045, 0.5, a.humB.gain);
    a.humOsc = mkOsc(ctx, 'sine', 49); a.humOsc2 = mkOsc(ctx, 'sine', 98.3);
    chain(a.humOsc, mkGain(ctx, 0.05), a.humB); chain(a.humOsc2, mkGain(ctx, 0.008), a.humB);
    // ensam ton (sena eror, svarta hål): kommer och går, period ca 13 s
    a.lone = mkGain(ctx, 0); a.lone.connect(a.out); a.loneSend = mkGain(ctx, 1.5); chain(a.lone, a.loneSend, a.xsend);
    a.loneOsc = mkOsc(ctx, 'sine', 293.7); var lng = mkGain(ctx, 0.016); lfoTo(0.077, 0.016, lng.gain);
    chain(a.loneOsc, lng, a.lone);

    // --- 2. motor ---
    var e = g.eng = {};
    e.out = mkGain(ctx, 1); e.out.connect(g.dry);
    e.bp = mkFilter(ctx, 'bandpass', 160, 0.9); e.n = mkGain(ctx, 0); chain(g.nzA, e.bp, e.n, e.out);
    e.osc = mkOsc(ctx, 'sawtooth', 38); e.osc2 = mkOsc(ctx, 'sawtooth', 57.3);
    e.lp = mkFilter(ctx, 'lowpass', 150, 0.8); e.o = mkGain(ctx, 0);
    e.osc.connect(e.lp); chain(e.osc2, mkGain(ctx, 0.5), e.lp); chain(e.lp, e.o, e.out);
    e.hp = mkFilter(ctx, 'highpass', 2600, 0.5); e.air = mkGain(ctx, 0); chain(g.nzA, e.hp, e.air, e.out);

    // --- 3. mottagare ---
    var r = g.rx = { voices: [], level: 0, kick: 0 };
    r.out = mkGain(ctx, 0); r.out.connect(g.dry);
    r.send = mkGain(ctx, 0.12); chain(r.out, r.send, g.rev);
    r.hp = mkFilter(ctx, 'highpass', 320, 0.5); r.lp = mkFilter(ctx, 'lowpass', 3500, 0.5); r.hiss = mkGain(ctx, 0);
    chain(g.nzB, r.hp, r.lp, r.hiss, r.out);
    var pans = [0, -0.35, 0.35];
    for (i = 0; i < NVOICE; i++) {
      var v = { i: i, e: null, kind: '', freeAt: 0, next: 0, step: 0, cnt: 0, grp: 0, on: false, base: 440, rate: 1, rnd: U.rng('voice' + i) };
      v.pan = mkPan(ctx, pans[i % pans.length]); v.pan.connect(r.out);
      v.g = mkGain(ctx, 0); v.g.connect(v.pan);
      v.vf = mkFilter(ctx, 'lowpass', 4200, 0.5); v.vf.connect(v.g);
      v.osc = mkOsc(ctx, 'sine', 440); v.tg = mkGain(ctx, 0); chain(v.osc, v.tg, v.vf);
      v.lfo = mkOsc(ctx, 'sine', 5); v.lfoG = mkGain(ctx, 0); chain(v.lfo, v.lfoG); v.lfoG.connect(v.osc.frequency);
      v.nbp = mkFilter(ctx, 'bandpass', 1400, 0.8); v.ng = mkGain(ctx, 0); chain(g.nzB, v.nbp, v.ng, v.g);
      v.wh = mkOsc(ctx, 'sine', 800); v.whG = mkGain(ctx, 0); chain(v.wh, v.whG, v.pan);     // heterodynvissling
      r.voices.push(v);
    }

    // --- 4. fasta effektnoder: tidssvep och svart hål ---
    g.sw = { bp: mkFilter(ctx, 'bandpass', 800, 1.3), g: mkGain(ctx, 0), until: 0, on: false };
    chain(g.nzA, g.sw.bp, g.sw.g, g.sfx);
    var b = g.bh = { prox: 0, dil: 1, cents: 0 };
    b.out = mkGain(ctx, 0); b.out.connect(g.master);
    b.o1 = mkOsc(ctx, 'sine', 36); b.o2 = mkOsc(ctx, 'sine', 54.6); b.o3 = mkOsc(ctx, 'sawtooth', 72.4);
    b.o1.connect(b.out); chain(b.o2, mkGain(ctx, 0.5), b.out);
    chain(b.o3, mkFilter(ctx, 'lowpass', 190, 0.7), mkGain(ctx, 0.22), b.out);             // övertoner så att små högtalare hör mullret
    b.trem = mkOsc(ctx, 'sine', 5.3); b.tremG = mkGain(ctx, 0); chain(b.trem, b.tremG); b.tremG.connect(b.out.gain);
    chain(g.nzA, mkFilter(ctx, 'lowpass', 70, 0.8), mkGain(ctx, 2.2), b.out);
    return g;
  }

  // ---------- engångsljud (kortlivade noder, bara vid händelser) ----------
  /* o: { f, f2?, glide?, t?, a?, hold?, d?, vol?, type?, det?, dest?, wave? }  d = avklingningens tidskonstant */
  function tone(g, o) {
    if (!g || g.shots >= MAX_SHOTS) return null;
    var ctx = g.ctx, t = (o.t == null ? ctx.currentTime + 0.01 : o.t), a = o.a == null ? 0.005 : o.a, hold = o.hold || 0, dd = o.d == null ? 0.12 : o.d;
    var osc = ctx.createOscillator(), gn = ctx.createGain();
    if (o.wave) osc.setPeriodicWave(o.wave); else osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(Math.max(1, o.f), t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f2), t + (o.glide || (a + hold + dd * 2)));
    if (o.det) osc.detune.value = o.det;
    gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(o.vol == null ? 0.1 : o.vol, t + a);
    gn.gain.setTargetAtTime(0, t + a + hold, dd);
    osc.connect(gn); gn.connect(o.dest || g.sfx);
    g.shots++; osc.onended = function () { g.shots--; try { osc.disconnect(); gn.disconnect(); } catch (x) {} };
    osc.start(t); osc.stop(t + a + hold + dd * 7 + 0.05);
    return osc;
  }
  /* o: { type?, f, f2?, glide?, q?, t?, a?, hold?, d?, vol?, dest? } */
  function noise(g, o) {
    if (!g || g.shots >= MAX_SHOTS) return null;
    var ctx = g.ctx, t = (o.t == null ? ctx.currentTime + 0.01 : o.t), a = o.a == null ? 0.005 : o.a, hold = o.hold || 0, dd = o.d == null ? 0.12 : o.d;
    var src = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), gn = ctx.createGain();
    src.buffer = g.noiseBuf; src.loop = true;
    fl.type = o.type || 'bandpass'; fl.Q.value = o.q == null ? 1 : o.q; fl.frequency.setValueAtTime(o.f, t);
    if (o.f2) fl.frequency.exponentialRampToValueAtTime(o.f2, t + (o.glide || (a + hold + dd * 2)));
    gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(o.vol == null ? 0.1 : o.vol, t + a);
    gn.gain.setTargetAtTime(0, t + a + hold, dd);
    src.connect(fl); fl.connect(gn); gn.connect(o.dest || g.sfx);
    g.shots++; src.onended = function () { g.shots--; try { src.disconnect(); fl.disconnect(); gn.disconnect(); } catch (x) {} };
    src.start(t, (t * 0.37) % 1.5); src.stop(t + a + hold + dd * 7 + 0.05);
    return src;
  }
  function T(g) { return g.ctx.currentTime + 0.015; }

  var BLIPS = {
    click: function (g, t) { tone(g, { f: 1500, t: t, d: 0.012, vol: 0.05, dest: g.ui }); },
    tick: function (g, t) { tone(g, { f: 1046, t: t, d: 0.02, vol: 0.045, type: 'triangle', dest: g.ui }); },
    open: function (g, t) { tone(g, { f: 880, t: t, d: 0.018, vol: 0.05, dest: g.ui }); tone(g, { f: 1320, t: t + 0.045, d: 0.03, vol: 0.05, dest: g.ui }); },
    close: function (g, t) { tone(g, { f: 1100, t: t, d: 0.018, vol: 0.045, dest: g.ui }); tone(g, { f: 740, t: t + 0.045, d: 0.03, vol: 0.045, dest: g.ui }); },
    ok: function (g, t) { tone(g, { f: 784, t: t, d: 0.05, vol: 0.06, type: 'triangle' }); tone(g, { f: 1175, t: t + 0.08, d: 0.09, vol: 0.06, type: 'triangle' }); },
    warn: function (g, t) { tone(g, { f: 466, t: t, d: 0.05, vol: 0.07, type: 'triangle', dest: g.ui }); tone(g, { f: 392, t: t + 0.11, d: 0.08, vol: 0.07, type: 'triangle', dest: g.ui }); },
    error: function (g, t) { tone(g, { f: 196, t: t, d: 0.07, vol: 0.09, type: 'square', dest: g.ui }); tone(g, { f: 185, t: t, d: 0.07, vol: 0.06, type: 'sawtooth', dest: g.ui }); },
    info: function (g, t) { tone(g, { f: 1318, t: t, d: 0.022, vol: 0.035, dest: g.ui }); },
    science: function (g, t) { tone(g, { f: 988, t: t, d: 0.022, vol: 0.035, dest: g.ui }); tone(g, { f: 1480, t: t + 0.05, d: 0.03, vol: 0.03, dest: g.ui }); },
    alien: function (g, t) {
      tone(g, { f: 311, f2: 370, glide: 0.16, t: t, a: 0.02, hold: 0.08, d: 0.1, vol: 0.06, type: 'triangle' });
      tone(g, { f: 466.2, f2: 440, glide: 0.2, t: t + 0.03, a: 0.02, hold: 0.08, d: 0.14, vol: 0.045, type: 'sine', det: 19 });
      tone(g, { f: 1245, t: t + 0.12, d: 0.12, vol: 0.018 });
    },
    lock: function (g, t) {
      tone(g, { f: 659.3, t: t, d: 0.16, vol: 0.11 }); tone(g, { f: 1318.5, t: t, d: 0.08, vol: 0.025, type: 'triangle' });
      tone(g, { f: 987.8, t: t + 0.13, d: 0.32, vol: 0.12 }); tone(g, { f: 1975.5, t: t + 0.13, d: 0.14, vol: 0.025, type: 'triangle' });
    },
    lost: function (g, t) { tone(g, { f: 494, f2: 311, glide: 0.3, t: t, a: 0.01, hold: 0.1, d: 0.14, vol: 0.09, type: 'triangle' }); },
    ping: function (g, t) { tone(g, { f: 1568, t: t, d: 0.25, vol: 0.05 }); tone(g, { f: 2349, t: t, d: 0.12, vol: 0.02 }); }
  };
  function blip(kind, g) {
    g = g || G; if (!g || (!g.offline && g.ctx.state !== 'running')) return;
    var f = BLIPS[kind] || BLIPS.click;
    try { f(g, T(g)); } catch (err) {}
  }

  // ---------- händelseljud ----------
  var PENT = [587.3, 740, 880, 1174.7, 1480, 1760, 2349.3];
  function sndDiscover(g, kind) {
    var t = T(g), i;
    if (kind === 'civ') {                                         // större: bas, lång arpeggio, kvarhängande ackord
      tone(g, { f: 73.4, t: t, a: 0.25, hold: 1.2, d: 0.6, vol: 0.11 });
      tone(g, { f: 146.8, t: t, a: 0.3, hold: 1.0, d: 0.6, vol: 0.06, type: 'triangle' });
      for (i = 0; i < 7; i++) tone(g, { f: PENT[i], t: t + 0.08 + i * 0.085, d: 0.22, vol: 0.055, type: 'triangle' });
      var ch = [587.3, 880, 1480];
      for (i = 0; i < 3; i++) tone(g, { f: ch[i], t: t + 0.75, a: 0.2, hold: 0.7, d: 0.5, vol: 0.04, det: i * 4 - 4 });
      noise(g, { type: 'highpass', f: 6000, t: t + 0.7, a: 0.3, d: 0.5, vol: 0.02, q: 0.5 });
    } else {
      var n = kind === 'epoch' ? [293.7, 440, 587.3, 880] : [587.3, 740, 880, 1174.7];
      for (i = 0; i < 4; i++) tone(g, { f: n[i], t: t + i * 0.07, d: 0.16, vol: 0.075, type: 'triangle' });
      tone(g, { f: n[3] * 2, t: t + 0.21, d: 0.3, vol: 0.018 });
    }
  }
  /* Kontakt: mörkt ackord (h-moll add9) som öppnar sig och landar i ljus D-dur. Spelets största ögonblick. */
  function sndContact(g) {
    if (g.shots > MAX_SHOTS - 14) return;
    var ctx = g.ctx, t = T(g), i, dur = 9.5, move = 3.6;
    var c1 = [61.7, 123.5, 185, 293.7, 440, 554.4], c2 = [73.4, 146.8, 220, 370, 440, 587.3];
    var lp = mkFilter(ctx, 'lowpass', 220, 0.8), vg = mkGain(ctx, 0), nodes = [];
    lp.frequency.setValueAtTime(220, t); lp.frequency.exponentialRampToValueAtTime(900, t + move); lp.frequency.exponentialRampToValueAtTime(3800, t + move + 1.6);
    lp.frequency.setTargetAtTime(700, t + 6.5, 1.2);
    vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(0.45, t + move); vg.gain.linearRampToValueAtTime(0.72, t + move + 1.2);
    vg.gain.setTargetAtTime(0, t + 6.2, 1.0);
    chain(lp, vg, g.sfx); var send = mkGain(ctx, 0.6); chain(vg, send, g.rev);
    for (i = 0; i < c1.length; i++) for (var k = 0; k < 2; k++) {
      var o = ctx.createOscillator(), og = mkGain(ctx, i === 0 ? 0.075 : 0.036);
      o.type = i === 0 ? 'triangle' : 'sawtooth'; o.detune.value = (k ? 7 : -7) + i;
      o.frequency.setValueAtTime(c1[i], t); o.frequency.setValueAtTime(c1[i], t + move - 0.25); o.frequency.exponentialRampToValueAtTime(c2[i], t + move + 0.35);
      chain(o, og, lp); o.start(t); o.stop(t + dur); nodes.push(o, og);
    }
    g.shots += 12;
    nodes[0].onended = function () { g.shots -= 12; try { for (var j = 0; j < nodes.length; j++) nodes[j].disconnect(); lp.disconnect(); vg.disconnect(); send.disconnect(); } catch (x) {} };
    tone(g, { f: 36.7, t: t + move, a: 0.5, hold: 1.5, d: 0.9, vol: 0.15 });                     // djupet öppnar sig
    noise(g, { type: 'highpass', f: 5000, t: t + move - 0.6, a: 0.9, hold: 0.5, d: 0.8, vol: 0.035, q: 0.5 });
    var sp2 = [1174.7, 1480, 1760, 2349.3, 1760, 2960];
    for (i = 0; i < sp2.length; i++) tone(g, { f: sp2[i], t: t + move + 0.5 + i * 0.16, d: 0.35, vol: 0.03, type: 'triangle' });
    // duka undan bädden så att ackordet får plats
    var p = g.amb.out.gain; p.cancelScheduledValues(t); p._hr = undefined;
    p.setTargetAtTime(0.45, t, 0.5); p.setTargetAtTime(1, t + 7, 1.5);
  }
  function sndJumpStart(g, up) {
    var t = T(g), s = g.sw, f = s.bp.frequency, gg = s.g.gain;
    f.cancelScheduledValues(t); gg.cancelScheduledValues(t);
    f.setValueAtTime(up ? 220 : 5200, t); f.exponentialRampToValueAtTime(up ? 6500 : 160, t + 1.8);
    gg.setTargetAtTime(0.2, t, 0.45);                                  // omvänd cymbal: växer tills hoppet är klart
    s.on = true; s.until = t + 6;
    tone(g, { f: up ? 98 : 784, f2: up ? 784 : 98, glide: 1.6, t: t, a: 0.6, hold: 0.8, d: 0.12, vol: 0.05, type: 'sawtooth' });
  }
  function sndJumpEnd(g) {
    var t = T(g), s = g.sw;
    s.g.gain.cancelScheduledValues(t); s.g.gain.setTargetAtTime(0, t, 0.035); s.on = false;
    tone(g, { f: 120, f2: 34, glide: 0.5, t: t, a: 0.004, hold: 0.08, d: 0.42, vol: 0.34 });
    noise(g, { type: 'lowpass', f: 900, f2: 120, glide: 0.8, t: t, a: 0.004, d: 0.4, vol: 0.2, q: 0.6 });
    noise(g, { type: 'highpass', f: 4500, t: t, a: 0.01, d: 0.7, vol: 0.022, q: 0.5 });
    tone(g, { f: 1174.7, t: t + 0.06, d: 0.5, vol: 0.022 }); tone(g, { f: 1760, t: t + 0.12, d: 0.6, vol: 0.016 });
  }
  function sndWormEnter(g) {
    sndWormStop(g, 0.1);
    if (g.shots > MAX_SHOTS - 6) return;
    var ctx = g.ctx, t = T(g), lp = mkFilter(ctx, 'lowpass', 1400, 1.2), vg = mkGain(ctx, 0), os = [], i;
    lp.frequency.setValueAtTime(1400, t); lp.frequency.exponentialRampToValueAtTime(190, t + 2.0);
    vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(0.14, t + 0.18); vg.gain.setTargetAtTime(0.075, t + 0.5, 0.7);
    chain(lp, vg, g.sfx);
    var fs = [220, 221.6, 110.4];
    for (i = 0; i < 3; i++) {
      var o = ctx.createOscillator(); o.type = i === 2 ? 'square' : 'sawtooth';
      o.frequency.setValueAtTime(fs[i], t); o.frequency.exponentialRampToValueAtTime(fs[i] * 0.145, t + 1.9);
      chain(o, mkGain(ctx, i === 2 ? 0.25 : 0.5), lp); o.start(t); os.push(o);
    }
    g.shots += 3;
    g.wh = { os: os, vg: vg, lp: lp, stopAt: t + 25 };
    noise(g, { type: 'lowpass', f: 5000, f2: 250, glide: 1.6, t: t, a: 0.15, hold: 0.8, d: 0.5, vol: 0.10, q: 0.7 });
    tone(g, { f: 60, f2: 27, glide: 1.5, t: t, a: 0.05, hold: 0.8, d: 0.6, vol: 0.15 });
  }
  function sndWormStop(g, tau) {
    var w = g.wh; if (!w) return; g.wh = null;
    var t = g.ctx.currentTime;
    w.vg.gain.cancelScheduledValues(t); w.vg.gain.setTargetAtTime(0, t, tau);
    w.os[0].onended = function () { g.shots -= 3; try { w.lp.disconnect(); w.vg.disconnect(); } catch (x) {} };
    for (var i = 0; i < w.os.length; i++) { try { w.os[i].stop(t + tau * 7 + 0.1); } catch (x) {} }
  }
  function sndWormExit(g) {
    sndWormStop(g, 0.22);
    var t = T(g);
    noise(g, { f: 260, f2: 6500, glide: 0.45, t: t, a: 0.3, hold: 0.1, d: 0.25, vol: 0.2, q: 1.1 });
    tone(g, { f: 55, f2: 220, glide: 0.4, t: t, a: 0.25, hold: 0.1, d: 0.25, vol: 0.14, type: 'triangle' });
    tone(g, { f: 880, t: t + 0.4, d: 0.5, vol: 0.035 }); tone(g, { f: 1318.5, t: t + 0.46, d: 0.6, vol: 0.025 });
  }
  function sndDeath(g) {
    var t = T(g);
    tone(g, { f: 720, f2: 30, glide: 1.6, t: t, a: 0.01, hold: 1.1, d: 0.25, vol: 0.085, type: 'sawtooth' });
    tone(g, { f: 741, f2: 28, glide: 1.75, t: t, a: 0.01, hold: 1.2, d: 0.25, vol: 0.07, type: 'sawtooth' });
    tone(g, { f: 360, f2: 20, glide: 1.4, t: t, a: 0.01, hold: 1.0, d: 0.2, vol: 0.06, type: 'square' });
    noise(g, { f: 4200, f2: 110, glide: 1.5, t: t, a: 0.01, hold: 1.0, d: 0.3, vol: 0.24, q: 2.5 });
    tone(g, { f: 48, f2: 24, glide: 1.2, t: t + 1.3, a: 0.02, hold: 0.2, d: 0.7, vol: 0.26 });
  }
  function sndJam(g) {
    if (g.shots > MAX_SHOTS - 4) return;
    var ctx = g.ctx, t = T(g), i, k, rnd = Math.random;
    for (k = 0; k < 2; k++) {
      var o = ctx.createOscillator(), og = mkGain(ctx, 0); o.type = k ? 'sawtooth' : 'square';
      for (i = 0; i < 24; i++) o.frequency.setValueAtTime(180 + rnd() * rnd() * 3400, t + i * 0.03);
      og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(0.055, t + 0.01); og.gain.setTargetAtTime(0, t + 0.6, 0.05);
      chain(o, og, g.sfx); o.start(t); o.stop(t + 1.0);
      g.shots++; o.onended = (function (o, og) { return function () { g.shots--; try { o.disconnect(); og.disconnect(); } catch (x) {} }; })(o, og);
    }
    noise(g, { f: 2600, q: 0.6, t: t, a: 0.005, hold: 0.55, d: 0.06, vol: 0.14 });
    noise(g, { f: 600, f2: 3000, glide: 0.5, q: 6, t: t, a: 0.005, hold: 0.5, d: 0.05, vol: 0.2 });
  }
  /* Hyperrealm: skimrande, "bitkrossad" körmatta. Staplade kvinter -> formantfilter -> trappstegskurva -> tremolo. */
  function sndHyper(g, on) {
    var ctx = g.ctx, t = T(g), i;
    noise(g, { f: on ? 300 : 7000, f2: on ? 7000 : 250, glide: 0.6, q: 1.4, t: t, a: 0.25, hold: 0.25, d: 0.2, vol: 0.14 });
    tone(g, { f: on ? 220 : 1760, f2: on ? 1760 : 220, glide: 0.55, t: t, a: 0.2, hold: 0.3, d: 0.12, vol: 0.035, type: 'triangle' });
    if (g.hy) {
      var h = g.hy; g.hy = null;
      h.out.gain.cancelScheduledValues(t); h.out.gain.setTargetAtTime(0, t, 0.3);
      h.os[0].onended = function () { g.shots -= 2; try { for (var j = 0; j < h.all.length; j++) h.all[j].disconnect(); } catch (x) {} };
      for (i = 0; i < h.os.length; i++) { try { h.os[i].stop(t + 2.4); } catch (x) {} }
    }
    if (!on || g.shots > MAX_SHOTS - 4) return;
    var pre = mkGain(ctx, 1), f1 = mkFilter(ctx, 'bandpass', 640, 3.5), f2 = mkFilter(ctx, 'bandpass', 1090, 4.5), f3 = mkFilter(ctx, 'bandpass', 2450, 6);
    var drive = mkGain(ctx, 14), ws = ctx.createWaveShaper(), post = mkGain(ctx, 0.5), out = mkGain(ctx, 0), send = mkGain(ctx, 0.8);
    var curve = new Float32Array(1024), steps = 7;
    for (i = 0; i < 1024; i++) { var x = i / 511.5 - 1; curve[i] = Math.round(x * steps) / steps; }
    ws.curve = curve;
    pre.connect(f1); pre.connect(f2); chain(pre, f3, mkGain(ctx, 0.5), drive); f1.connect(drive); f2.connect(drive);
    chain(drive, ws, post, out, g.sfx); chain(out, send, g.rev);
    var trem = mkOsc(ctx, 'sine', 6.1), tg = mkGain(ctx, 0.2); chain(trem, tg); tg.connect(post.gain);
    var vib = mkOsc(ctx, 'sine', 0.37), vg = mkGain(ctx, 60); chain(vib, vg); vg.connect(f1.frequency); vg.connect(f2.frequency);
    var fs = [110, 164.8, 246.9, 293.7, 440, 659.3], os = [trem, vib], all = [pre, f1, f2, f3, drive, ws, post, out, send, tg, vg];
    for (i = 0; i < fs.length; i++) {
      var o = mkOsc(ctx, 'sawtooth', fs[i], (i % 2 ? 9 : -9) + i * 2), og = mkGain(ctx, 0.05);
      chain(o, og, pre); os.push(o); all.push(og);
    }
    out.gain.setValueAtTime(0, t); out.gain.setTargetAtTime(0.15, t + 0.2, 0.6);
    g.shots += 2; g.hy = { out: out, os: os, all: all };
  }
  /* Gravitationsvågskvitter. Formen är den verkliga: f(τ) ∝ τ^(-3/8) (τ = tid kvar till sammansmältning),
     från fStartHz till fPeakHz på durationS ur data/waves.js, sedan ringdown. Saktas ner och höjs för att höras. */
  function gwCurves(ev, n, pitch) {
    var f0 = ev.fStartHz, f1 = ev.fPeakHz, x = Math.pow(f0 / f1, 8 / 3), tau0 = x / (1 - x);   // i enheter av durationS
    var fr = new Float32Array(n), am = new Float32Array(n), insp = Math.floor(n * 0.86), i;
    for (i = 0; i < n; i++) {
      if (i < insp) {
        var u = i / (insp - 1), f = f1 * Math.pow(tau0 / (1 - u + tau0), 0.375);
        fr[i] = f * pitch; am[i] = Math.pow(f / f1, 2 / 3) * Math.min(1, u * 12);          // töjningen växer som f^(2/3)
      } else { var w = (i - insp) / (n - 1 - insp); fr[i] = f1 * pitch * (1 + 0.06 * w); am[i] = Math.exp(-w * 6) * (1 - w); }
    }
    am[n - 1] = 0;
    return { f: fr, a: am };
  }
  function sndGW(g, ev, t0) {
    if (!ev || g.shots > MAX_SHOTS - 3) return 0;
    var ctx = g.ctx, t = t0 == null ? T(g) : t0, slow = clamp(1.1 / Math.max(0.02, ev.durationS), 1, 8), pitch = ev.fPeakHz < 120 ? 5 : 3;
    var dur = clamp(ev.durationS * slow, 0.5, 2.5), c = gwCurves(ev, 160, pitch), k;
    for (k = 0; k < 2; k++) {
      var o = ctx.createOscillator(), og = mkGain(ctx, 0); o.type = k ? 'triangle' : 'sine';
      try {
        o.frequency.setValueCurveAtTime(c.f, t, dur);
        var a2 = new Float32Array(c.a.length); for (var i = 0; i < a2.length; i++) a2[i] = c.a[i] * (k ? 0.05 : 0.2);
        og.gain.setValueCurveAtTime(a2, t, dur);
      } catch (err) {
        o.frequency.setValueAtTime(ev.fStartHz * pitch, t); o.frequency.exponentialRampToValueAtTime(ev.fPeakHz * pitch, t + dur * 0.86);
        og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(k ? 0.05 : 0.2, t + dur * 0.86); og.gain.linearRampToValueAtTime(0, t + dur);
      }
      chain(o, og, g.sfx); o.start(t); o.stop(t + dur + 0.05);
      g.shots++; o.onended = (function (o, og) { return function () { g.shots--; try { o.disconnect(); og.disconnect(); } catch (x) {} }; })(o, og);
    }
    tone(g, { f: 30, t: t + dur * 0.86, a: 0.01, d: 0.35, vol: 0.2 });                        // dunsen i rumtiden
    return dur;
  }

  // ---------- 3. mottagarens röster ----------
  var SCALE = [220, 261.6, 293.7, 329.6, 392, 440, 523.3, 587.3, 659.3, 784];
  function pitchFor(e) { return SCALE[U.hash(e.id || 'x') % SCALE.length]; }
  function kindOf(e) {
    var s = e.signal;
    if (s && s.kind) return s.kind;
    if (e.data && e.data.sound && e.data.sound.kind) return e.data.sound.kind;
    if (e.data && e.data.modulation) return e.data.modulation;
    return 'tone';
  }
  function rateOf(e) {
    var s = e.signal;
    if (s && s.rateHz) return s.rateHz;
    if (e.data && e.data.sound && e.data.sound.rateHz) return e.data.sound.rateHz;
    if (e.data && e.data.periodS) return 1 / e.data.periodS;
    return 0;
  }
  var PRIMES = [2, 3, 5, 7, 11];
  /* Ställ in en röst för en källa. Rösten ska vara tyst (v.g ~ 0) när detta anropas. */
  function configure(g, v, e, now) {
    var kind = kindOf(e), rate = rateOf(e), base = pitchFor(e), p;
    v.e = e; v.kind = kind; v.rate = rate; v.next = now + 0.03; v.step = 0; v.cnt = 0; v.grp = 0; v.on = false; v.tWob = 0;
    v.rnd = U.rng('v:' + (e.id || ''));
    p = [v.tg.gain, v.ng.gain, v.osc.frequency, v.nbp.frequency, v.lfoG.gain, v.lfo.frequency, v.vf.frequency];
    for (var i = 0; i < p.length; i++) { p[i].cancelScheduledValues(now); p[i]._hr = undefined; }
    var tone0 = 0, nz0 = 0, lfoD = 0, lfoF = 5, type = 'sine', vf = 4200, nbp = 1400, nq = 0.8, mode = 'steady';
    if (kind === 'pulse' && rate >= 28) kind = 'buzz';
    if (kind === 'hum' && rate >= 28) kind = 'buzz';
    switch (kind) {
      case 'buzz': type = 'pulse'; base = clamp(rate, 28, 3000); tone0 = 0.8; vf = 6000; break;         // pulsar som ton
      case 'pulse': mode = 'pulse'; base = 92; nbp = 1500; nq = 0.7; break;
      case 'burst': mode = 'burst'; base = 3000; nbp = 3000; nq = 2.5; v.next = now + 0.5; break;
      case 'hiss': mode = 'hiss'; nbp = 700 + (U.hash(e.id || '') % 1400); nq = 0.45; nz0 = 0.5; break;
      case 'hum': tone0 = 0.22; nz0 = 0.03; nbp = base * 2; nq = 4; break;
      case 'chirp': mode = 'chirp'; base = 300; break;
      case 'crackle': mode = 'crackle'; nq = 3.2; break;
      case 'primes': mode = 'primes'; base = 520 + (U.hash(e.id || '') % 5) * 65; break;
      case 'fm': tone0 = 0.26; base = Math.max(base, 392); lfoD = base * 0.16; lfoF = clamp(rate || 5.5, 2, 12); mode = 'fm'; break;
      case 'silence-gaps': mode = 'gaps'; type = 'triangle'; break;
      case 'drift': mode = 'drift'; tone0 = 0.26; break;
      default: tone0 = 0.2;
    }
    v.mode = mode; v.base = base;
    if (type === 'pulse') v.osc.setPeriodicWave(g.pulseWave); else v.osc.type = type;
    v.osc.frequency.setValueAtTime(base, now); v.nbp.frequency.setValueAtTime(nbp, now); v.nbp.Q.setValueAtTime(nq, now);
    v.vf.frequency.setValueAtTime(vf, now); v.lfo.frequency.setValueAtTime(lfoF, now); v.lfoG.gain.setValueAtTime(lfoD, now);
    v.tg.gain.setValueAtTime(tone0, now); v.ng.gain.setValueAtTime(nz0, now);
  }
  function hit(p, t, a, peak, tau) { p.setTargetAtTime(peak, t, a / 3); p.setTargetAtTime(0, t + a, tau); }
  /* Lägg ut röstens händelser fram till `until`. Bara automation på befintliga noder. */
  function schedVoice(g, v, now, until) {
    var mode = v.mode, t, r = v.rnd, iv, n = 0;
    if (mode === 'steady') return;
    if (v.next < now) v.next = now + 0.005;
    if (mode === 'fm') {                                                 // sladdrande: vibratots fart vandrar
      while (v.next < until && n++ < 4) { v.lfo.frequency.setTargetAtTime(3 + r() * 8, v.next, 0.3); v.next += 0.9 + r() * 1.2; }
      return;
    }
    if (mode === 'drift') {                                              // tonen glider långsamt upp och ner över en kvint
      while (v.next < until && n++ < 8) { v.osc.frequency.setTargetAtTime(v.base * Math.pow(2, 0.55 * Math.sin(v.next * 0.42 + v.i)), v.next, 0.12); v.next += 0.1; }
      return;
    }
    if (mode === 'hiss') {
      while (v.next < until && n++ < 4) { v.ng.gain.setTargetAtTime(0.3 + r() * 0.3, v.next, 0.25); v.next += 0.35 + r() * 0.5; }
      return;
    }
    while (v.next < until && n++ < 40) {
      t = v.next;
      if (mode === 'pulse') {
        iv = clamp(1 / Math.max(v.rate, 1e-4), 0.036, 3.5);              // mycket långsamma källor (magnetarer) spelas snabbare än i verkligheten
        var tau = clamp(iv * 0.12, 0.006, 0.045);
        hit(v.ng.gain, t, 0.003, 0.72, tau); hit(v.tg.gain, t, 0.003, 0.38, tau * 1.6);
        v.next = t + iv;
      } else if (mode === 'burst') {
        // dispersion: fördröjningen går som f^-2, så de höga frekvenserna kommer först. f(t) = (f0^-2 + k t)^-1/2
        var f0 = 5200, f1 = 240, dur = 0.42, k = (1 / (f1 * f1) - 1 / (f0 * f0)) / dur, s, f;
        v.osc.frequency.setValueAtTime(f0, t); v.nbp.frequency.setValueAtTime(f0, t);
        for (s = 1; s <= 8; s++) {
          f = 1 / Math.sqrt(1 / (f0 * f0) + k * dur * s / 8);
          v.osc.frequency.linearRampToValueAtTime(f, t + dur * s / 8); v.nbp.frequency.linearRampToValueAtTime(f, t + dur * s / 8);
        }
        v.tg.gain.setTargetAtTime(0.4, t, 0.002); v.tg.gain.setTargetAtTime(0, t + dur * 0.75, 0.035);
        v.ng.gain.setTargetAtTime(0.9, t, 0.002); v.ng.gain.setTargetAtTime(0, t + dur * 0.8, 0.03);
        iv = clamp(1 / Math.max(v.rate, 0.05), 2.2, 6);
        v.next = t + iv * (0.6 + r() * 0.8);
      } else if (mode === 'chirp') {
        iv = clamp(1 / Math.max(v.rate, 0.2), 0.25, 3);
        v.osc.frequency.setValueAtTime(v.base, t); v.osc.frequency.exponentialRampToValueAtTime(v.base * 5.5, t + iv * 0.8);
        v.tg.gain.setTargetAtTime(0.3, t, 0.01); v.tg.gain.setTargetAtTime(0, t + iv * 0.74, 0.012);
        v.next = t + iv;
      } else if (mode === 'crackle') {
        // L-skurar: knaster i stormar på någon sekund, med tystare luckor emellan
        var storm = 0.5 + 0.5 * Math.sin(t * 0.9 + 1.3 * Math.sin(t * 0.23));
        if (r() < 0.15 + storm * 0.85) {
          v.nbp.frequency.setValueAtTime(350 + r() * r() * 2600, t);
          hit(v.ng.gain, t, 0.002, 0.5 + r() * 1.3, 0.006 + r() * r() * 0.05);
        }
        v.next = t + (0.02 + -Math.log(1 - r() * 0.98) * clamp(1.4 / Math.max(v.rate, 4), 0.03, 0.2));
      } else if (mode === 'primes') {
        var unit = 0.085, grp = PRIMES[v.grp % PRIMES.length];
        v.tg.gain.setTargetAtTime(0.32, t, 0.004); v.tg.gain.setTargetAtTime(0, t + unit, 0.006);
        v.cnt++; v.next = t + unit * 2.1;
        if (v.cnt >= grp) { v.cnt = 0; v.grp++; v.next += (v.grp % PRIMES.length === 0 ? 1.5 : 0.48); }
      } else if (mode === 'gaps') {
        v.on = !v.on;
        if (v.on) { v.tg.gain.setTargetAtTime(0.28, t, 0.012); v.next = t + 0.5 + r() * 1.1; }
        else { v.tg.gain.setTargetAtTime(0, t, 0.012); v.next = t + (v.step++ % 4 === 3 ? 1.6 : 0.22 + r() * 0.55); }
      } else { v.next = until; }
    }
  }
  /* Nivå, avstämning och heterodynvissling för en röst.
     dl = avstånd från källans frekvens i enheter av dess bandbredd (0 = mitt på).  pres = källans närvaro 0..1. */
  function driveVoice(g, v, pres, dl, cents) {
    var ad = Math.abs(dl), fm = Math.exp(-dl * dl), broad = Math.max(fm, 0.42 * Math.exp(-dl * dl / 7));
    var lvl = Math.pow(clamp(pres, 0, 1), 0.6) * broad * 0.52;
    sp(g, v.g.gain, lvl, 0.06);
    sp(g, v.osc.detune, clamp(dl * 95, -700, 700) + cents, 0.05);           // lite fel = tonen finns men är falsk
    var beat = clamp(ad * 760, 0, 5200);                                      // visslingen glider mot nollsvävning
    sp(g, v.wh.frequency, Math.max(beat, 8), 0.04);
    sp(g, v.whG.gain, Math.pow(clamp(pres, 0, 1), 0.6) * 0.15 * Math.min(1, beat / 110) * Math.exp(-dl * dl / 11), 0.05);
    return clamp(pres, 0, 1) * fm;
  }
  function releaseVoice(g, v, now) {
    sp(g, v.g.gain, 0, 0.04); sp(g, v.whG.gain, 0, 0.04); v.e = null; v.freeAt = now + 0.22;
  }
  var topE = [null, null, null], topS = [0, 0, 0], topDl = [0, 0, 0], topP = [0, 0, 0];
  function rxTick(g, now, dt) {
    var r = g.rx, S = HR.state, tp = null, i, j, k, v;
    try { tp = HR.ui.panel && HR.ui.panel('tuner'); } catch (err) {}
    var open = !!(tp && tp.isOpen), on = open || !!S.locked;
    r.level = on ? (open ? 1 : 0.55) : 0;
    sp(g, r.out.gain, r.level, 0.12);
    for (i = 0; i < NVOICE; i++) { topE[i] = null; topS[i] = 0; }
    if (on) {
      var sigs = HR.signals || [], f = S.freq, n = Math.min(sigs.length, 80);
      for (i = 0; i < n; i++) {
        var s = sigs[i], e = s.entity; if (!e || !e.freq || !e.active) continue;
        var dl = Math.log(f / e.freq) / Math.LN10 / (s.tol || 0.0025);
        var sc = s.presence * Math.max(s.freqMatch, 0.42 * Math.exp(-dl * dl / 7));
        if (e === S.locked) sc = Math.max(sc, 0.05) * 2;
        if (sc < 0.012) continue;
        for (j = 0; j < NVOICE; j++) if (sc > topS[j]) {
          for (k = NVOICE - 1; k > j; k--) { topE[k] = topE[k - 1]; topS[k] = topS[k - 1]; topDl[k] = topDl[k - 1]; topP[k] = topP[k - 1]; }
          topE[j] = e; topS[j] = sc; topDl[j] = dl; topP[j] = e === S.locked ? Math.max(s.presence, 0.3) : s.presence; break;
        }
      }
    }
    var best = 0;
    for (i = 0; i < NVOICE; i++) {                                  // släpp röster vars källa fallit ur topplistan
      v = r.voices[i]; if (!v.e) continue;
      for (j = 0; j < NVOICE; j++) if (topE[j] === v.e) break;
      if (j === NVOICE) releaseVoice(g, v, now);
    }
    for (j = 0; j < NVOICE; j++) {                                  // ge nya källor en ledig röst
      if (!topE[j]) continue;
      for (i = 0; i < NVOICE; i++) if (r.voices[i].e === topE[j]) break;
      if (i < NVOICE) continue;
      for (i = 0; i < NVOICE; i++) { v = r.voices[i]; if (!v.e && now >= v.freeAt) { configure(g, v, topE[j], now); break; } }
    }
    for (i = 0; i < NVOICE; i++) {
      v = r.voices[i]; if (!v.e) continue;
      for (j = 0; j < NVOICE; j++) if (topE[j] === v.e) break;
      if (j === NVOICE) continue;
      best = Math.max(best, driveVoice(g, v, topP[j], topDl[j], g.bh.cents));
      schedVoice(g, v, now, now + LOOKAHEAD);
    }
    // brus: starkt och ljust mellan stationer, tystnar när en signal ligger rent ("FM-quieting"); raspar när man vrider
    r.kick = Math.max(0, r.kick - dt * 3.5);
    var lf = clamp((Math.log(Math.max(S.freq, 1)) / Math.LN10 - 7) / 4, 0, 1);
    sp(g, r.hiss.gain, on ? 0.065 * (1 - 0.8 * best) * (1 + 0.7 * r.kick) : 0, 0.07);
    sp(g, r.lp.frequency, (1700 + 5200 * lf) * (1 + 0.5 * r.kick) * (0.75 + 0.25 * (1 - best)), 0.1);
    sp(g, r.hp.frequency, 180 + 500 * lf, 0.15);
  }

  // ---------- 1. bädd, 2. motor, svart hål ----------
  var BED_LVL = 0.12;                                                     // bäddens totalnivå (var 1 före runda 5)
  function setAmbient(g, p, E, cents) {
    var a = g.amb, ch = E.chaos || 0, gl = E.glow || 0;
    var roar = p.roar * (0.7 + 0.3 * ch) + 0.06 * ch;                       // miljöns kaos driver bruset
    sp(g, a.pad.gain, p.pad * BED_LVL, 1.6); sp(g, a.padLP.frequency, 380 + 650 * p.pad + 700 * gl, 1.5);
    sp(g, a.roar.gain, roar * 0.13, 1.2); sp(g, a.turbDepth.gain, roar * 0.055 * (0.4 + 0.6 * ch), 1.2);
    sp(g, a.roarBP.frequency, 240 + 1100 * gl * (0.5 + 0.5 * ch), 1.5);
    sp(g, a.rum.gain, p.rumble * 0.55, 1.4);
    sp(g, a.shim.gain, p.shim, 1.8); sp(g, a.hum.gain, p.hum * 0.8, 1.6); sp(g, a.lone.gain, p.lone * 0.8, 2.2);
    a.shimLvl = p.shim; a.f0 = p.f0; a.cents = cents;
    sp(g, a.loneOsc.frequency, p.f0 * 4, 3); sp(g, a.loneOsc.detune, cents, 0.3);
    sp(g, a.humOsc.detune, cents, 0.3); sp(g, a.humOsc2.detune, cents, 0.3);
  }
  /* skimmer: enstaka mjuka glimtar ur en pentatonisk skala högt över grundtonen; tätare ju mer skimmer epoken har */
  var GLINT = [8, 9, 10, 12, 13.5, 16, 18];
  function glints(g, now, until) {
    var a = g.amb, lv = a.shimLvl || 0;
    if (lv < 0.01) { a.glintT = Math.max(a.glintT, now); return; }
    if (a.glintT < now) a.glintT = now + 0.5 + a.rnd() * 3;
    while (a.glintT < until) {
      var f = a.f0 * GLINT[Math.floor(a.rnd() * GLINT.length)];
      tone(g, { f: f, det: a.cents || 0, t: a.glintT, a: 0.6 + a.rnd() * 0.8, hold: 0.2, d: 0.9 + a.rnd(), vol: 0.005 + 0.004 * a.rnd(), dest: a.shim });
      a.glintT += (2.5 + a.rnd() * 6) / Math.max(0.15, lv);
    }
  }
  /* motorn: nästan tyst på tomgång, tonen kommer först med farten */
  function setEngine(g, speed, boosting, cents) {
    var e = g.eng, s = clamp(speed / 600, 0, 1.6), q = Math.sqrt(s);
    sp(g, e.n.gain, 0.003 + 0.06 * q, 0.15); sp(g, e.bp.frequency, 110 + 560 * q, 0.2);
    sp(g, e.o.gain, 0.055 * s / (0.25 + s), 0.15); sp(g, e.osc.frequency, 34 + 52 * q, 0.2); sp(g, e.osc2.frequency, (34 + 52 * q) * 1.507, 0.2);
    sp(g, e.lp.frequency, 110 + 240 * q, 0.2); sp(g, e.osc.detune, cents, 0.3); sp(g, e.osc2.detune, cents, 0.3);
    sp(g, e.air.gain, boosting ? 0.03 + 0.02 * s : 0.003 * s, boosting ? 0.12 : 0.4);
  }
  /* bäddens volym: musik-reglaget, var man är (inne i skeppet hörs rymden svagt genom skrovet) och duckning */
  var ducks = {}, volMusic = 1;
  function readVolMusic() { try { var v = HR.settings && HR.settings.get && HR.settings.get('volMusic'); if (v != null && isFinite(+v)) volMusic = clamp(+v > 1.001 ? +v / 100 : +v, 0, 1); } catch (x) {} }
  function onShip() {
    var st = HR.state || {}; if (st.mode === 'flight') return true;
    var W = HR.walk; return !!(st.mode === 'walk' && W && W.active && W.place && W.place.id === 'ship');
  }
  var jazzFlag = false;                                                    // från 'jazz:start'/'jazz:stop' om HR.jazz saknar playing()
  function jazzOn() { try { if (HR.jazz && typeof HR.jazz.playing === 'function') return !!HR.jazz.playing(); } catch (x) {} return jazzFlag; }
  function duckLevel() {
    var d = 0, k; for (k in ducks) if (ducks[k].amt > d) d = ducks[k].amt;
    if (jazzOn() && onShip()) d = Math.max(d, 0.6);                       // jazz ombord: bädden viker undan
    return d;
  }
  function placeLevel() {
    var st = HR.state || {}; if (st.mode !== 'walk') return 1;
    return onShip() ? 0.6 : 0.3;
  }
  function setBedVol(g) {
    var d = duckLevel(), tau = 0.6, k; for (k in ducks) if (ducks[k].amt === d) tau = ducks[k].tau;
    var v = volMusic * volMusic * placeLevel() * (1 - d);
    sp(g, g.amb.vol.gain, v, tau); sp(g, g.amb.xsend.gain, v, tau);
    sp(g, g.eng.out.gain, 1 - 0.4 * d, tau);
  }
  var bhEvt = { t: -1e9, r: 1, rs: 1, dil: 1 };
  function setBlackHole(g, prox, dil) {
    var b = g.bh;
    b.cents = 1200 * Math.log(0.3 + 0.7 * dil) / Math.LN2;                  // ljudet självt rödförskjuts
    sp(g, b.out.gain, prox * prox * 0.19, 0.2); sp(g, b.tremG.gain, prox * prox * 0.045, 0.3);
    sp(g, b.o1.frequency, 36 - 9 * prox, 0.4); sp(g, b.o2.frequency, 54.6 - 13 * prox, 0.4); sp(g, b.o3.frequency, 72.4 - 17 * prox, 0.4);
    sp(g, g.world.frequency, clamp(20000 * Math.pow(dil, 2.6), 160, 20000), 0.2);
  }
  function tick() {
    var g = G; if (!g || g.ctx.state !== 'running') return;
    var now = g.ctx.currentTime, dt = clamp(now - g.lastTick, 0, 0.3); g.lastTick = now; g.n++;
    try {
      // svart hål: händelsen kommer så länge man är nära; utan den tonar allt tillbaka
      var b = g.bh, near = (performance.now() - bhEvt.t) < 700, tp = 0, td = 1;
      if (near) { tp = clamp(1 - (bhEvt.r / Math.max(bhEvt.rs, 1e-6) - 1.1) / 22, 0, 1); td = clamp(bhEvt.dil, 0.03, 1); }
      b.prox += (tp - b.prox) * Math.min(1, dt * 4); b.dil += (td - b.dil) * Math.min(1, dt * 4);
      setBlackHole(g, b.prox, b.dil);
      var P = HR.player;
      setEngine(g, HR.state.started ? P.speed : 0, P.boosting, b.cents);
      if (g.n % 4 === 1) { setAmbient(g, profileNow(), HR.env || {}, b.cents); setBedVol(g); }
      glints(g, now, now + LOOKAHEAD);
      rxTick(g, now, dt);
      if (g.sw.on && now > g.sw.until) { g.sw.on = false; g.sw.g.gain.setTargetAtTime(0, now, 0.3); }      // tidshopp utan 'done'
      if (g.wh && now > g.wh.stopAt) sndWormStop(g, 0.5);
    } catch (err) { if (!g.failed) { g.failed = true; HR.fail('audio.tick', err); } }
  }

  // ---------- livscykel ----------
  function ensure() {
    if (G || !AC) return G;
    try {
      var ctx = new AC({ latencyHint: 'interactive' });
      G = buildGraph(ctx, false);
      if (!timer) timer = setInterval(tick, TICK_MS);
      if (HR.state.hyperOn) sndHyper(G, true);
    } catch (err) { G = null; }                                   // nekat eller trasigt: var tyst
    return G;
  }
  function wake() {
    if (!HR.state.started) return;
    if (!G) ensure();
    if (!G || muted || document.hidden) return;
    if (G.ctx.state === 'suspended') { try { var p = G.ctx.resume(); if (p && p.catch) p.catch(function () {}); } catch (err) {} }
  }
  function sleep() { if (G && G.ctx.state === 'running') { try { var p = G.ctx.suspend(); if (p && p.catch) p.catch(function () {}); } catch (err) {} } }
  function paintBtn() {
    if (!btn) return;
    var ico = btn.querySelector('.ico'); if (ico) ico.innerHTML = muted ? ICON_OFF : ICON_ON;
    btn.setAttribute('aria-pressed', muted ? 'false' : 'true');
    btn.setAttribute('aria-label', muted ? 'Ljud av' : 'Ljud på');
    btn.classList.toggle('audio-off', muted);
  }
  function setMuted(b) {
    b = !!b; muted = b; HR.save.set('audio.muted', b); paintBtn();
    clearTimeout(suspendTimer);
    if (!G) { if (!b) wake(); return; }
    var now = G.ctx.currentTime;
    G.out.gain.cancelScheduledValues(now);
    if (b) { G.out.gain.setTargetAtTime(0, now, 0.05); suspendTimer = setTimeout(function () { if (muted) sleep(); }, 400); }
    else { wake(); G.out.gain.setTargetAtTime(1, G.ctx.currentTime, 0.08); }
  }

  // ---------- gravitationsvågsägget ----------
  var gwLast = -1e9, bhFirst = false;
  function gwEventFor(e) {
    var W = HR.data.waves, evs = W && W.gw && W.gw.events; if (!evs || !evs.length) return null;
    var id = e && ((e.data && e.data.id) || String(e.id || '').replace(/^bh:/, ''));
    for (var i = 0; i < evs.length; i++) if (evs[i].id === id) return evs[i];
    for (i = 0; i < evs.length; i++) if (evs[i].id === 'gw150914') return evs[i];
    return evs[0];
  }
  function hasGW(e) {
    if (!e) return false;
    if (e.data && e.data.gwFreqHz) return true;
    var m = /^bh:(.+)$/.exec(String(e.id || '')), cat = HR.data.blackholes && HR.data.blackholes.catalog;
    if (!m || !cat) return false;
    for (var i = 0; i < cat.length; i++) if (cat[i].id === m[1]) return !!cat[i].gwFreqHz;
    return false;
  }
  function playGW(e) {
    var now = performance.now(); if (now - gwLast < 12000) return;
    var ev = gwEventFor(e); if (!ev) return;
    gwLast = now;
    if (G && G.ctx.state === 'running') { try { sndGW(G, ev, G.ctx.currentTime + 0.6); } catch (err) {} }
    var text = ev.desc + ' Det du hör är vågens verkliga form – frekvensen stiger från ' + ev.fStartHz + ' till ' + ev.fPeakHz +
      ' Hz på ' + U.fmtNum(ev.durationS) + ' sekunder – men nedsaktad och upplyft i tonhöjd för att örat ska hinna med.';
    var first = HR.discover('line:gw-chirp', { title: 'Gravitationsvågskvitter – ' + ev.name, text: text, kind: 'line', real: ev.real !== false });
    if (first) HR.say('Hör du kvittret? Det är ' + ev.name + ': två svarta hål som smälter ihop och får själva rumtiden att dallra. Inte radio – jag har gjort om vågen till ljud.', { tone: 'science', key: 'audio-gw' });
  }

  // ---------- modul ----------
  var lastDisc = 0, lastSay = 0, lastSel = 0, hadAuto = false, lastJump = 0;
  function live() { return G && G.ctx.state === 'running' ? G : null; }
  function on(evt, fn) { HR.bus.on(evt, function (p) { try { fn(p || {}); } catch (err) { if (!on.failed) { on.failed = true; HR.fail('audio:' + evt, err); } } }); }

  HR.audio = {
    muted: function () { return muted; },
    setMuted: setMuted,
    blip: function (kind) { blip(kind); },
    /* duck(amount 0..1, secs): sänk rymdbädden (och skeppsbädden i audio2) med amount, tona under ca secs.
       duck(0) släpper. Valfri nyckel så att flera ducknings-skäl kan leva samtidigt (det starkaste gäller). */
    duck: function (amount, secs, key) {
      var amt = clamp(+amount || 0, 0, 1), k = key || 'api', tau = Math.max(0.02, (secs == null ? 1 : +secs || 0) / 3);
      if (amt <= 0) delete ducks[k]; else ducks[k] = { amt: amt, tau: tau };
      if (!ducks[k]) ducks['_rel'] = { amt: 0, tau: tau };
      if (G) setBedVol(G);
      delete ducks['_rel'];
      return amt;
    },
    duckLevel: function () { return duckLevel(); },
    /* Felsökning och mätning (används av testerna). */
    _state: function () {
      if (!G) return { ctx: null, muted: muted, duck: duckLevel() };
      var vs = G.rx.voices.map(function (v) { return v.e ? (v.e.id + ':' + v.kind + '/' + v.mode + '@' + Math.round(v.base)) : '-'; });
      return { ctx: G.ctx.state, sr: G.ctx.sampleRate, muted: muted, shots: G.shots, rx: G.rx.level, voices: vs, bh: +G.bh.prox.toFixed(3), dil: +G.bh.dil.toFixed(3),
        hyper: !!G.hy, worm: !!G.wh, epoch: HR.state.epoch && HR.state.epoch.id, ticks: G.n, failed: !!G.failed,
        duck: duckLevel(), bedVol: +G.amb.vol.gain.value.toFixed(3), volMusic: volMusic, jazz: jazzOn() };
    },
    /* Rendera en del av ljudet i en OfflineAudioContext och mät topp/RMS.
       spec: { what:'voice'|'ambient'|'engine'|'event'|'mix', dur, kind, rateHz, dl, pres, epoch, event, speed } */
    _offline: function (spec) {
      spec = spec || {};
      if (!OAC) return Promise.reject(new Error('ingen OfflineAudioContext'));
      var dur = spec.dur || 3, sr = 44100, ctx = new OAC(2, Math.floor(sr * dur), sr), g = buildGraph(ctx, true), what = spec.what || 'voice';
      if (what === 'ambient' || what === 'mix') {
        var ep = PROFILES[spec.epoch || 'present'], vis = null, eps = (HR.data.timeline && HR.data.timeline.epochs) || [];
        for (var i = 0; i < eps.length; i++) if (eps[i].id === (spec.epoch || 'present')) vis = eps[i].visual;
        setAmbient(g, ep, vis || { chaos: 0, glow: 0 }, 0); glints(g, 0, dur);
        if (spec.duck) { g.amb.vol.gain.setValueAtTime(1 - spec.duck, 0); g.amb.xsend.gain.setValueAtTime(1 - spec.duck, 0); }
      }
      if (what === 'engine' || what === 'mix') setEngine(g, spec.speed == null ? 600 : spec.speed, !!spec.boost, 0);
      if (what === 'voice' || what === 'mix') {
        var v = g.rx.voices[0], e = { id: spec.id || 'test:' + spec.kind, freq: 1e9, signal: { kind: spec.kind || 'pulse', rateHz: spec.rateHz || 0 } };
        g.rx.out.gain.setValueAtTime(1, 0);
        configure(g, v, e, 0);
        var best = driveVoice(g, v, spec.pres == null ? 1 : spec.pres, spec.dl || 0, 0);
        g.rx.hiss.gain.setValueAtTime(0.065 * (1 - 0.8 * best), 0);
        schedVoice(g, v, 0, dur);
        for (var k = 0; k < 400 && v.next < dur && v.mode !== 'steady'; k++) schedVoice(g, v, 0, dur);
      }
      if (what === 'event' || spec.event) {
        var E = spec.event;
        if (E === 'contact') sndContact(g); else if (E === 'discover') sndDiscover(g, spec.kind); else if (E === 'jump') { sndJumpStart(g, true); g.sw.g.gain.setValueAtTime(0.2, 0.02); }
        else if (E === 'jumpdone') sndJumpEnd(g); else if (E === 'wormhole') sndWormEnter(g); else if (E === 'wormexit') sndWormExit(g);
        else if (E === 'death') sndDeath(g); else if (E === 'jam') sndJam(g); else if (E === 'hyper') { sndHyper(g, true); g.hy.out.gain.setValueAtTime(0.15, 0.03); }
        else if (E === 'gw') sndGW(g, gwEventFor(null), 0.05); else if (E === 'blackhole') setBlackHole(g, 1, 0.2);
        else if (BLIPS[E]) blip(E, g);
      }
      return ctx.startRendering().then(function (buf) {
        var peak = 0, sum = 0, n = 0, skip = Math.floor(sr * 0.05);
        for (var c = 0; c < buf.numberOfChannels; c++) {
          var d = buf.getChannelData(c);
          for (var j = skip; j < d.length; j++) { var x = d[j]; if (x < 0) x = -x; if (x > peak) peak = x; sum += x * x; n++; }
        }
        var rms = Math.sqrt(sum / Math.max(1, n));
        return { peak: +peak.toFixed(4), rms: +rms.toFixed(4), peakDb: +(20 * Math.log(peak + 1e-9) / Math.LN10).toFixed(1), rmsDb: +(20 * Math.log(rms + 1e-9) / Math.LN10).toFixed(1) };
      });
    }
  };

  HR.register({
    id: 'audio',
    init: function () {
      btn = HR.ui.addButton({
        id: 'sound', label: 'Ljud', icon: muted ? ICON_OFF : ICON_ON,
        help: 'Slår av eller på allt ljud: rymdens bakgrund, motorn, mottagarens brus och signaler.',
        onClick: function () {
          setMuted(!muted);
          if (!muted) setTimeout(function () { blip('ok'); }, 140);
          HR.ui.toast(muted ? 'Ljud av' : (G || !HR.state.started ? 'Ljud på' : 'Ljudet kunde inte startas i den här webbläsaren'));
        }
      });
      var st = document.createElement('style');
      st.textContent = '.dockbtn.audio-off .ico{opacity:.55}';
      document.head.appendChild(st);
      paintBtn();

      on('start', function () {                                    // sänds ur Start-knappens klick = användargest
        ensure(); if (!G) return;
        if (muted) { sleep(); return; }
        wake();
        var t = G.ctx.currentTime + 0.05;                          // skeppet vaknar
        tone(G, { f: 55, f2: 73.4, glide: 1.4, t: t, a: 0.9, hold: 0.6, d: 0.7, vol: 0.12 });
        tone(G, { f: 587.3, t: t + 0.5, d: 0.5, vol: 0.035, type: 'triangle' }); tone(G, { f: 880, t: t + 0.68, d: 0.7, vol: 0.03, type: 'triangle' });
      });
      // iOS och strikta webbläsare: väck ljudet på första riktiga tryck/tangent om det somnat
      window.addEventListener('pointerdown', wake, true);
      window.addEventListener('touchend', wake, true);
      window.addEventListener('keydown', wake, true);
      document.addEventListener('visibilitychange', function () { if (document.hidden) sleep(); else wake(); });

      readVolMusic();
      on('settings', function (p) { if (!p.key || p.key === 'volMusic') { readVolMusic(); if (G) setBedVol(G); } });
      on('jazz:start', function () { jazzFlag = true; if (G) setBedVol(G); });
      on('jazz:stop', function () { jazzFlag = false; if (G) setBedVol(G); });
      on('mode', function () { if (G) setBedVol(G); });
      on('place:enter', function () { if (G) setBedVol(G); });
      on('signal:lock', function (p) { if (live()) blip('lock'); if (hasGW(p.entity)) playGW(p.entity); });
      on('signal:lost', function () { if (live()) blip('lost'); });
      on('freq', function () { if (G) G.rx.kick = 1; });
      on('discover', function (p) {
        var g = live(); if (!g || p.id === 'line:gw-chirp') return;
        var now = g.ctx.currentTime, civ = p.info && p.info.kind === 'civ';
        if (now - lastDisc < (civ ? 0.05 : 0.45)) return; lastDisc = now;
        sndDiscover(g, p.info && p.info.kind);
      });
      on('contact', function () { var g = live(); if (g) { sndContact(g); lastDisc = g.ctx.currentTime + 1.5; } });
      on('timejump', function (p) {
        var g = live(); if (!g) return;
        var up = p.to != null && p.from != null ? p.to > p.from : (p.dir != null ? p.dir > 0 : true);
        lastJump = g.ctx.currentTime; sndJumpStart(g, up);
      });
      on('timejump:done', function () { var g = live(); if (g) { lastJump = g.ctx.currentTime; sndJumpEnd(g); } });
      on('epoch', function () {                                    // epokbyte utan tidshopp (t.ex. reglaget dras): mjuk svallvåg
        var g = live(); if (!g || g.sw.on || g.ctx.currentTime - lastJump < 2.5) return;
        lastJump = g.ctx.currentTime;
        noise(g, { type: 'lowpass', f: 300, f2: 1800, glide: 0.9, t: T(g), a: 0.5, hold: 0.2, d: 0.5, vol: 0.07, q: 0.7 });
        tone(g, { f: 73.4, t: T(g), a: 0.4, hold: 0.3, d: 0.6, vol: 0.07 });
      });
      on('wormhole:enter', function () { var g = live(); if (g) sndWormEnter(g); });
      on('wormhole:exit', function () { var g = live(); if (g) sndWormExit(g); });
      on('blackhole:near', function (p) {
        var r = +p.r, rs = +p.rs; if (!(r > 0) || !(rs > 0)) { r = 6; rs = 1; }
        bhEvt.t = performance.now(); bhEvt.r = r; bhEvt.rs = rs;
        bhEvt.dil = p.dilation != null && isFinite(p.dilation) ? +p.dilation : Math.sqrt(Math.max(0.001, 1 - rs / Math.max(r, rs * 1.001)));
        if (!bhFirst || hasGW(p.entity)) { if (HR.state.started) { bhFirst = true; playGW(hasGW(p.entity) ? p.entity : null); } }
      });
      on('death', function () { var g = live(); if (g) { sndWormStop(g, 0.1); sndDeath(g); } });
      on('hyper', function (p) { var g = live(); if (g) sndHyper(g, !!p.on); });
      on('jam', function () { var g = live(); if (g) sndJam(g); });
      on('say', function (p) {
        var g = live(); if (!g) return;
        var now = g.ctx.currentTime; if (now - lastSay < 0.25) return; lastSay = now;
        var tn = p.tone;
        blip(tn === 'alien' || (p.who && p.who !== 'ADA') ? 'alien' : tn === 'warn' ? 'warn' : tn === 'science' ? 'science' : tn === 'ok' ? 'ok' : 'info');
      });
      on('panel', function (p) { if (live()) blip(p.open ? 'open' : 'close'); });
      on('select', function (p) {
        var g = live(); if (!g || !p.entity) return;
        if (g.ctx.currentTime - lastSel > 0.08) { lastSel = g.ctx.currentTime; blip('tick'); }
        if (hasGW(p.entity)) playGW(p.entity);
      });
      on('autopilot', function (p) {
        var g = live(), has = !!p.entity; if (has === hadAuto) return; hadAuto = has; if (!g) return;
        var t = T(g);
        tone(g, { f: has ? 523.3 : 784, t: t, d: 0.06, vol: 0.06, type: 'triangle' });
        tone(g, { f: has ? 784 : 523.3, t: t + 0.09, d: 0.1, vol: 0.06, type: 'triangle' });
      });
      on('arrive', function () { if (live()) blip('ping'); });
      // andra modulers egna händelser (ofarligt om de aldrig sänds)
      on('wormhole:bounce', function () { if (live()) blip('error'); });
      on('gift', function (p) { if (live() && !p.restored) blip('ok'); });
      on('decode:done', function (p) { if (live()) blip(p.ok ? 'ok' : 'warn'); });
      on('story:rank', function () { var g = live(); if (g && g.ctx.currentTime - lastDisc > 0.5) { lastDisc = g.ctx.currentTime; sndDiscover(g, 'epoch'); } });
      on('blackhole:evaporate', function () {
        var g = live(); if (!g) return; var t = T(g);
        noise(g, { type: 'highpass', f: 3000, t: t, a: 0.004, d: 0.5, vol: 0.12, q: 0.5 }); tone(g, { f: 2093, f2: 130, glide: 0.7, t: t, a: 0.004, hold: 0.1, d: 0.3, vol: 0.09 });
      });
    },
    update: function () { /* allt löper i ljudklockans schemaläggare (tick), inget arbete per bildruta */ }
  });
})();
