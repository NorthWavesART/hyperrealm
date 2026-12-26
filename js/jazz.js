/* Hyperrealm — jazz.js  (modul-id 'jazz')
   "Jazz ombord": ett procedurellt rymdjazzband i Web Audio. Inga ljudfiler, inga lånade melodier:
   allt (låtformer, teman, solon) genereras av koden här, med vanlig jazzharmonik (ii-V-I, blues, modala vamps).

   Bandet: tenorsax (såg/puls -> formantfilter, andning, vibrato som växer på långa toner, scoops, fall, growl),
   kontrabas (knäppt, gående), trummor med visp/ride (förrenderade procedurella AudioBuffers -> billigt),
   Rhodes-piano (FM, tremolo/autopan), en svag rymdmatta + eko och små "stjärnglitter" i rymdfusion.

   API (B äger)  HR.jazz = {
     playing(), start(), stop(), toggle(), styles() -> [{id,name}], style(id?) -> id, bpm(), beat() -> float takter*4 sedan start,
     bar() -> int, level() -> 0..1 saxens intensitet just nu, saxOn() -> bool (saxen låter just nu),
     setSource(THREE.Vector3 världsposition | null)  (C anropar varje bildruta medan musikern står på plats),
     volume(v?) -> 0..1,
     extra: section() -> 'intro'|'head'|'sax'|'piano'|'trade'|'end'|null, soloist() -> 'sax'|'piano'|null,
            _render(styleId, secs) -> Promise<AudioBuffer> (OfflineAudioContext, för test), _stats() }
   Händelser: 'jazz:start' {style}  'jazz:stop'  'jazz:style' {id}  'jazz:beat' {n, bar}  (varje slag, i ljudets tid)
              'jazz:solo' {on, who}  on = true medan SAXEN improviserar; who = 'sax'|'piano'|'head'|null (vem som leder)

   Rumsljud: gångläge på 'ship' -> PannerNode vid setSource (eller HR.ship.brig som reserv) relativt kameran,
   avståndsdämpning + lågpass (stängd glasdörr dämpar mer). Flygläge (i pilotstolen) -> mjukt "bakifrån".
   Alla andra platser och EVA -> tonar ut. Följer HR.audio.muted(), inställningen volMusic och egen volym.
   Tangent N (J är redan Uppdragstavlan i jobs.js) slår av/på. Pausmenyn: "Jazz ombord" (av/på, stil, volym).
   Startar av sig själv ~10 s efter att spelaren är ombord (en gång per session, om spelaren inte stängt av den).
   Ronnys rymdpromenad (ronnyeva.js): radio(on) = bandet hörs framifrån genom en smal radiokanal (hans dräktradio).
   Är han borta (HR.ronnyeva.gone()) startar inget: ingen autostart, N och menyn säger "Ingen spelar längre".
   Schemaläggning: setInterval väcker bara; allt läggs på AudioContext-tiden med framförhållning.            */
(function () {
  'use strict';
  var HR = window.HR; if (!HR || !HR.bus) return;
  var THREE = HR.THREE, U = HR.util;
  var AC = window.AudioContext || window.webkitAudioContext;
  var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;

  function fail(where, err) { if (HR.fail) HR.fail('jazz:' + where, err); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function mod12(x) { return ((x % 12) + 12) % 12; }

  // =========================================================================== musikteori
  // ct = ackordtoner (för starka slag), sc = skala, v = rotlös voicing för pianot, pad = mattans toner
  var Q = {
    maj7: { ct: [0, 4, 7, 11], sc: [0, 2, 4, 5, 7, 9, 11], v: [4, 7, 11, 14], pad: [4, 11, 14, 19], bb: [8] },
    lyd: { ct: [0, 4, 7, 11], sc: [0, 2, 4, 6, 7, 9, 11], v: [4, 6, 11, 14], pad: [4, 11, 14, 18], bb: [] },
    m7: { ct: [0, 3, 7, 10], sc: [0, 2, 3, 5, 7, 9, 10], v: [3, 7, 10, 14], pad: [3, 10, 14, 17], bb: [4] },
    m6: { ct: [0, 3, 7, 9], sc: [0, 2, 3, 5, 7, 9, 11], v: [3, 7, 9, 14], pad: [3, 9, 14, 19], bb: [] },
    d7: { ct: [0, 4, 7, 10], sc: [0, 2, 4, 5, 7, 9, 10], v: [4, 9, 10, 14], pad: [4, 10, 14, 21], bb: [11] },
    alt: { ct: [0, 4, 10, 3, 8], sc: [0, 1, 3, 4, 6, 8, 10], v: [4, 10, 15, 20], pad: [4, 10, 15, 20], bb: [] },
    hd: { ct: [0, 3, 6, 10], sc: [0, 2, 3, 5, 6, 8, 10], v: [3, 6, 10, 14], pad: [3, 6, 10, 14], bb: [] },
    sus: { ct: [0, 5, 7, 10], sc: [0, 2, 5, 7, 9, 10], v: [5, 10, 14, 19], pad: [5, 10, 14, 19], bb: [] }
  };
  // former: [grad i halvtoner från tonarten, kvalitet, slag]
  var FORMS = {
    twofive: { tonic: [0, 'maj7'], ch: [[2, 'm7', 4], [7, 'd7', 4], [0, 'maj7', 8], [7, 'm7', 4], [0, 'd7', 4], [5, 'maj7', 8], [5, 'm7', 4], [10, 'd7', 4], [4, 'm7', 4], [9, 'd7', 4], [2, 'm7', 4], [7, 'd7', 4], [4, 'm7', 2], [9, 'alt', 2], [2, 'm7', 2], [7, 'd7', 2]] },
    blues: { tonic: [0, 'd7'], ch: [[0, 'd7', 4], [5, 'd7', 4], [0, 'd7', 4], [7, 'm7', 2], [0, 'd7', 2], [5, 'd7', 8], [0, 'd7', 4], [4, 'm7', 2], [9, 'alt', 2], [2, 'm7', 4], [7, 'd7', 4], [0, 'd7', 2], [9, 'alt', 2], [2, 'm7', 2], [7, 'd7', 2]] },
    minor: { tonic: [0, 'm6'], ch: [[2, 'hd', 4], [7, 'alt', 4], [0, 'm6', 8], [5, 'm7', 4], [10, 'd7', 4], [3, 'maj7', 4], [8, 'maj7', 4], [2, 'hd', 4], [7, 'alt', 4], [0, 'm6', 4], [5, 'm7', 2], [10, 'd7', 2], [3, 'maj7', 4], [8, 'lyd', 4], [0, 'm6', 4], [2, 'hd', 2], [7, 'alt', 2]] },
    modal: { tonic: [0, 'm7'], ch: [[0, 'm7', 32], [5, 'd7', 16], [0, 'm7', 16]] },
    chain: { tonic: [0, 'maj7'], ch: [[0, 'maj7', 2], [9, 'alt', 2], [2, 'm7', 2], [7, 'd7', 2], [4, 'm7', 2], [9, 'd7', 2], [2, 'm7', 2], [7, 'd7', 2], [7, 'm7', 2], [0, 'd7', 2], [5, 'maj7', 4], [5, 'm7', 2], [10, 'd7', 2], [4, 'm7', 2], [9, 'alt', 2], [2, 'm7', 4], [7, 'alt', 4], [0, 'maj7', 2], [9, 'alt', 2], [2, 'm7', 2], [7, 'd7', 2]] },
    ballad: { tonic: [0, 'maj7'], ch: [[0, 'maj7', 4], [9, 'm7', 4], [2, 'm7', 4], [7, 'd7', 4], [4, 'm7', 2], [9, 'alt', 2], [2, 'm7', 2], [7, 'd7', 2], [0, 'maj7', 2], [5, 'maj7', 2], [11, 'hd', 2], [4, 'alt', 2], [9, 'm7', 4], [2, 'd7', 4], [2, 'm7', 4], [7, 'sus', 2], [7, 'd7', 2], [4, 'm7', 2], [9, 'alt', 2], [2, 'm7', 2], [7, 'alt', 2], [0, 'maj7', 4], [2, 'm7', 2], [7, 'd7', 2]] },
    ballad2: { tonic: [0, 'm6'], ch: [[0, 'm6', 4], [2, 'hd', 2], [7, 'alt', 2], [0, 'm6', 4], [5, 'm7', 2], [10, 'd7', 2], [3, 'maj7', 4], [8, 'lyd', 4], [2, 'hd', 4], [7, 'alt', 4]] },
    vampA: { tonic: [0, 'm7'], ch: [[0, 'm7', 16], [8, 'lyd', 8], [10, 'sus', 8]] },
    vampB: { tonic: [0, 'm7'], ch: [[0, 'm7', 8], [5, 'd7', 8], [0, 'm7', 8], [3, 'lyd', 4], [2, 'sus', 4]] }
  };
  var MINOR_FORMS = { minor: 1, modal: 1, ballad2: 1, vampA: 1, vampB: 1 };

  // rytmceller för improvisationen (i slag). st = rak (ingen swing), span = slag cellen tar
  var CELLS = {
    q: { span: 1, n: [[0, 1]] }, e: { span: 1, n: [[0, 0.5], [0.5, 0.5]] }, re: { span: 1, n: [[0.5, 0.5]] },
    trip: { span: 1, n: [[0, 1 / 3], [1 / 3, 1 / 3], [2 / 3, 1 / 3]], st: 1 }, h: { span: 2, n: [[0, 2]] },
    dq: { span: 2, n: [[0, 1.5], [1.5, 0.5]] }, s16: { span: 1, n: [[0, 0.25], [0.25, 0.25], [0.5, 0.25], [0.75, 0.25]], st: 1 },
    syn: { span: 2, n: [[0, 0.5], [0.5, 1.5]] }, qs: { span: 1, n: [[0, 0.5]] }
  };

  var STY = {
    cool: { id: 'cool', name: 'Cool – lugn swing', bpm: [112, 128], sw: 0.64, feel: 'swing', forms: ['twofive', 'blues', 'minor', 'modal'],
      keys: [5, 10, 3, 0], mkeys: [0, 2, 7, 5], phr: [4, 10], rest: [1.5, 4.5], cells: { q: 2.5, e: 7, re: 2, trip: 1.5, h: 1, dq: 1, syn: 1, qs: 0.8, s16: 0.15 },
      theme: { q: 3, e: 3.5, re: 2, h: 1.5, dq: 2, syn: 2.5, qs: 1, trip: 0.5 }, pad: 0.25, rev: 0.24, echo: 0.05, fall: 0.2, growl: 0.12, ghost: 0.05, vib: [14, 26], att: 0.022, range: [50, 74] },
    bebop: { id: 'bebop', name: 'Bebop – snabbt', bpm: [190, 212], sw: 0.58, feel: 'swing', forms: ['chain', 'blues', 'twofive'],
      keys: [10, 5, 3, 8], mkeys: [0, 5], phr: [6, 15], rest: [1, 3], cells: { q: 1, e: 9, re: 1, trip: 2, h: 0.4, dq: 0.3, syn: 0.4, qs: 0.6, s16: 0.35 },
      theme: { q: 2, e: 5, re: 2, trip: 1, syn: 1.5, qs: 1.5 }, pad: 0, rev: 0.18, echo: 0.03, fall: 0.14, growl: 0.1, ghost: 0.13, vib: [10, 18], att: 0.012, range: [49, 76], bebop: true },
    ballad: { id: 'ballad', name: 'Ballad – långsamt', bpm: [62, 70], sw: 0.66, feel: 'ballad', forms: ['ballad', 'ballad2'],
      keys: [3, 8, 10, 5], mkeys: [0, 7, 2], phr: [3, 8], rest: [1, 3], cells: { q: 4, e: 4, re: 2, trip: 1.6, h: 2.5, dq: 2, syn: 1.5, qs: 0.5, s16: 0.5 },
      theme: { q: 3, h: 2.5, dq: 2.5, e: 2.5, syn: 2, trip: 0.8 }, pad: 0.6, rev: 0.36, echo: 0.07, fall: 0.08, growl: 0.04, ghost: 0.02, vib: [22, 34], att: 0.04, range: [52, 74] },
    rymdfusion: { id: 'rymdfusion', name: 'Rymdfusion – eko och rak puls', bpm: [96, 104], sw: 0.5, feel: 'straight', forms: ['vampA', 'vampB', 'modal'],
      keys: [4, 2, 9], mkeys: [4, 2, 9, 7], phr: [3, 8], rest: [1.5, 4], cells: { q: 3, e: 5, re: 3, trip: 0.5, h: 2, dq: 1.6, syn: 1.6, qs: 1, s16: 0.6 },
      theme: { q: 2, h: 2, dq: 2, syn: 2.5, re: 1.5, e: 3 }, pad: 0.6, rev: 0.3, echo: 0.34, fall: 0.15, growl: 0.14, ghost: 0.04, vib: [12, 22], att: 0.025, range: [50, 74] }
  };
  var STYLE_IDS = ['cool', 'bebop', 'ballad', 'rymdfusion'];

  function wpick(r, w) { var s = 0, k; for (k in w) s += w[k]; var x = r() * s; for (k in w) { x -= w[k]; if (x <= 0) return k; } return k; }
  function pick(r, a) { return a[Math.floor(r() * a.length) % a.length]; }
  function rr(r, a, b) { return a + (b - a) * r(); }

  function nearestIn(pcs, root, m) {           // närmaste ton (midi) vars tonklass finns i pcs (relativ root)
    var best = m, bd = 99;
    for (var d = 0; d <= 6; d++) {
      for (var s = -1; s <= 1; s += 2) {
        var x = m + d * s, pc = mod12(x - root);
        if (pcs.indexOf(pc) >= 0) { if (d < bd) { bd = d; best = x; } }
        if (d === 0) break;
      }
      if (bd < 99) return best;
    }
    return best;
  }
  function stepIn(pcs, root, m, dir) {         // nästa skalton uppåt/nedåt
    for (var i = 1; i <= 4; i++) { var x = m + i * dir; if (pcs.indexOf(mod12(x - root)) >= 0) return x; }
    return m + dir * 2;
  }

  // =========================================================================== ljudmotorn (fungerar i AudioContext och OfflineAudioContext)
  function makeEngine(ctx, opt) {
    var E = { ctx: ctx, sr: ctx.sampleRate, off: !!opt.offline, low: !!opt.low, q: [], uiq: [], live: 0, made: 0, dropped: 0,
      segs: [], saxH: [], beatBase: 0, styleId: opt.style || 'cool', rng: U.rng(opt.seed || ('jazz' + Date.now())), lastPitch: 62, lastPno: 72,
      motifs: [], prevVoicing: null, curSection: null, curLead: null, soloOn: null };
    E.cap = E.low ? 60 : 130;
    buildGraph(E); buildSax(E); buildKit(E);
    return E;
  }
  function gainN(c, v) { var g = c.createGain(); g.gain.value = v; return g; }
  function filt(c, type, f, q) { var b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q == null ? 0.7 : q; return b; }
  function track(E, node) { E.live++; E.made++; node.onended = function () { E.live--; }; }

  function buildGraph(E) {
    var c = E.ctx, sr = E.sr, i;
    // brus (delas av andning och glitter)
    var nb = c.createBuffer(1, Math.floor(sr * 2), sr), nd = nb.getChannelData(0), rn = U.rng('jazz-noise');
    for (i = 0; i < nd.length; i++) nd[i] = rn() * 2 - 1;
    E.noise = nb;
    // utgång: dry -> glue(kompressor) -> tone(lågpass) -> pan -> fade -> högtalare
    E.dry = gainN(c, 1);
    E.glue = c.createDynamicsCompressor();
    E.glue.threshold.value = -16; E.glue.knee.value = 10; E.glue.ratio.value = 3; E.glue.attack.value = 0.012; E.glue.release.value = 0.22;
    E.trim = gainN(c, 0.85);
    E.tone = filt(c, 'lowpass', 18000, 0.5);
    E.pan = c.createPanner();
    E.pan.panningModel = (E.low || E.off) ? 'equalpower' : 'HRTF';
    E.pan.distanceModel = 'inverse'; E.pan.refDistance = 1; E.pan.maxDistance = 10000; E.pan.rolloffFactor = 0;
    setPanPos(E, 0, 0, -1, true);
    E.fade = gainN(c, E.off ? 1 : 0);
    E.dry.connect(E.glue); E.glue.connect(E.trim); E.trim.connect(E.tone); E.tone.connect(E.pan); E.pan.connect(E.fade); E.fade.connect(c.destination);
    // rumsklang: procedurell impulssvar (briggen har "skeppets bästa akustik")
    var len = E.low ? 1.3 : 2.1, n = Math.floor(sr * len), ir = c.createBuffer(2, n, sr), ri = U.rng('jazz-ir');
    for (var ch = 0; ch < 2; ch++) {
      var d = ir.getChannelData(ch), lp = 0;
      for (i = 0; i < n; i++) {
        var tt = i / sr, env = Math.exp(-tt / (len * 0.24)) * (tt < 0.012 ? tt / 0.012 : 1);
        var w = ri() * 2 - 1; lp += (w - lp) * (0.55 - 0.4 * (tt / len));      // mörknar med tiden
        d[i] = lp * env * 0.5;
      }
    }
    E.revIn = gainN(c, 1); E.conv = c.createConvolver(); E.conv.buffer = ir; E.revOut = gainN(c, 0.5);
    E.revIn.connect(E.conv); E.conv.connect(E.revOut); E.revOut.connect(E.dry);
    // rymdeko: två fördröjningar (punkterad åttondel / fjärdedel) med lågpass i återkopplingen, panorerade isär
    E.echoIn = gainN(c, 1); E.echoOut = gainN(c, 0.8); E.echoOut.connect(E.dry);
    E.dl = []; var pans = [-0.65, 0.65];
    for (i = 0; i < 2; i++) {
      var dl = c.createDelay(3), fb = gainN(c, 0.36), lpf = filt(c, 'lowpass', 2300, 0.4), hpf = filt(c, 'highpass', 220, 0.5), p = mkPan(c, pans[i]);
      E.echoIn.connect(dl); dl.connect(lpf); lpf.connect(hpf); hpf.connect(fb); fb.connect(dl); hpf.connect(p); p.connect(E.echoOut);
      E.dl.push(dl);
    }
    // instrumentbussar med sändningar
    function bus(level, rev, echo, panv) {
      var b = gainN(c, level), out = panv ? mkPan(c, panv) : null;
      if (out) { b.connect(out); out.connect(E.dry); } else b.connect(E.dry);
      var rs = gainN(c, rev), es = gainN(c, echo); b.connect(rs); rs.connect(E.revIn); b.connect(es); es.connect(E.echoIn);
      return { g: b, rev: rs, echo: es, baseRev: rev, baseEcho: echo };
    }
    E.bus = {
      sax: bus(0.45, 0.3, 0.1, 0.08), bass: bus(0.18, 0.08, 0, -0.05), drum: bus(1.2, 0.18, 0.02, 0),
      pno: bus(0.9, 0.25, 0.08, 0), pad: bus(2.2, 0.5, 0.3, 0), shim: bus(1, 0.6, 1, 0)
    };
    // Rhodes: tremolo/autopan som i ett gammalt förstärkarskåp
    E.pnoIn = gainN(c, 1); var trem = mkPan(c, 0);
    E.pnoIn.connect(trem); trem.connect(E.bus.pno.g);
    if (trem.pan) { E.tremO = c.createOscillator(); E.tremO.frequency.value = 4.3; var td = gainN(c, 0.32); E.tremO.connect(td); td.connect(trem.pan); E.tremO.start(); }
    // matta: gemensamt lågpass med långsam svepning
    E.padIn = filt(c, 'lowpass', 1100, 0.9); E.padIn.connect(E.bus.pad.g);
    E.padLfo = c.createOscillator(); E.padLfo.frequency.value = 0.07; var pdg = gainN(c, 500); E.padLfo.connect(pdg); pdg.connect(E.padIn.frequency); E.padLfo.start();
  }
  function mkPan(c, v) { if (!c.createStereoPanner) return gainN(c, 1); var p = c.createStereoPanner(); p.pan.value = v; return p; }
  function setPanPos(E, x, y, z, instant) {
    var p = E.pan, t = E.ctx.currentTime;
    if (p.positionX) {
      if (instant) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; }
      else { p.positionX.setTargetAtTime(x, t, 0.06); p.positionY.setTargetAtTime(y, t, 0.06); p.positionZ.setTargetAtTime(z, t, 0.06); }
    } else if (p.setPosition) p.setPosition(x, y, z);
  }

  // ---------------------------------------------------------------- tenorsaxen (en fast monofon röst, automation per ton)
  function buildSax(E) {
    var c = E.ctx, s = E.sv = {}, i;
    s.o1 = c.createOscillator(); s.o1.type = 'sawtooth';
    s.o2 = c.createOscillator();
    var N = 40, re = new Float32Array(N), im = new Float32Array(N), duty = 0.36;
    for (i = 1; i < N; i++) im[i] = (2 / (i * Math.PI)) * Math.sin(i * Math.PI * duty) * (1 - i / N * 0.3);
    s.o2.setPeriodicWave(c.createPeriodicWave(re, im));
    s.o1.frequency.value = s.o2.frequency.value = 220; s.o2.detune.value = 6;
    var m1 = gainN(c, 0.5), m2 = gainN(c, 0.42);
    s.drive = gainN(c, 1.1);
    s.sh = c.createWaveShaper(); var cv = new Float32Array(1024);
    for (i = 0; i < 1024; i++) { var x = i / 511.5 - 1; cv[i] = Math.tanh(1.7 * x) / Math.tanh(1.7); }
    s.sh.curve = cv; s.sh.oversample = E.low ? 'none' : '2x';
    s.o1.connect(m1); s.o2.connect(m2); m1.connect(s.drive); m2.connect(s.drive); s.drive.connect(s.sh);
    // formanter (tenorsaxens kropp) parallellt + en mörk kroppsväg
    s.sum = gainN(c, 1);
    var fm = [[480, 1.4, 1.0], [1350, 2.6, 0.55], [2550, 3.6, 0.26], [3700, 5, 0.1]];
    for (i = 0; i < fm.length; i++) { var bp = filt(c, 'bandpass', fm[i][0], fm[i][1]), g = gainN(c, fm[i][2] * 2.2); s.sh.connect(bp); bp.connect(g); g.connect(s.sum); }
    var body = filt(c, 'lowpass', 750, 0.6), bg = gainN(c, 0.55); s.sh.connect(body); body.connect(bg); bg.connect(s.sum);
    s.tone = filt(c, 'lowpass', 1800, 0.6);
    var hp = filt(c, 'highpass', 105, 0.6);
    s.amp = gainN(c, 0); s.grl = gainN(c, 1);
    s.sum.connect(s.tone); s.tone.connect(hp); hp.connect(s.amp); s.amp.connect(s.grl); s.grl.connect(E.bus.sax.g);
    // andning
    s.nz = c.createBufferSource(); s.nz.buffer = E.noise; s.nz.loop = true;
    var nbp = filt(c, 'bandpass', 2300, 0.8), nhp = filt(c, 'highpass', 900, 0.5); s.br = gainN(c, 0);
    s.nz.connect(nbp); nbp.connect(nhp); nhp.connect(s.br); s.br.connect(E.bus.sax.g);
    // vibrato
    s.vib = c.createOscillator(); s.vib.frequency.value = 5.2; s.vibA = gainN(c, 0);
    s.vib.connect(s.vibA); s.vibA.connect(s.o1.detune); s.vibA.connect(s.o2.detune);
    // growl: snabb amplitudmodulation + mer överstyrning
    s.gO = c.createOscillator(); s.gO.type = 'triangle'; s.gO.frequency.value = 31; s.gD = gainN(c, 0);
    s.gO.connect(s.gD); s.gD.connect(s.grl.gain);
    var t0 = c.currentTime;
    s.o1.start(t0); s.o2.start(t0); s.nz.start(t0); s.vib.start(t0); s.gO.start(t0);
  }
  function saxReset(E, t) {
    var s = E.sv, ps = [s.amp.gain, s.br.gain, s.vibA.gain, s.gD.gain];
    for (var i = 0; i < ps.length; i++) { ps[i].cancelScheduledValues(t); ps[i].setTargetAtTime(0, t, 0.03); }
    s.o1.frequency.cancelScheduledValues(t); s.o2.frequency.cancelScheduledValues(t);
    E.saxH.length = 0;
  }
  function saxNote(E, n) {
    var s = E.sv, t = n.t, t1 = n.t1, f = mtof(n.m), v = n.v, dur = t1 - t;
    var F1 = s.o1.frequency, F2 = s.o2.frequency;
    if (n.scoop) { var f0 = f * Math.pow(2, -n.scoop / 1200); F1.setValueAtTime(f0, t); F2.setValueAtTime(f0, t); F1.setTargetAtTime(f, t + 0.004, n.scoopT); F2.setTargetAtTime(f, t + 0.004, n.scoopT); }
    else if (n.lin) { F1.setTargetAtTime(f, t, 0.011); F2.setTargetAtTime(f, t, 0.011); }
    else { F1.setValueAtTime(f, t); F2.setValueAtTime(f, t); }
    var pk = 0.3 * v, A = s.amp.gain;
    if (n.lin) { A.setTargetAtTime(pk * (n.slur ? 0.92 : 0.7), t, 0.006); A.setTargetAtTime(pk, t + 0.022, 0.02); }
    else A.setTargetAtTime(pk, t, n.att);
    if (dur > 0.38) A.setTargetAtTime(pk * (n.swell ? 1.15 : 0.84), t + 0.12, dur * 0.55);
    var br = Math.min(5200, (650 + 3700 * Math.pow(v, 1.7)) * (n.growl ? 1.25 : 1) * (0.85 + 0.3 * clamp((n.m - 50) / 26, 0, 1)));
    s.tone.frequency.setTargetAtTime(br, t, 0.014); s.tone.frequency.setTargetAtTime(br * 0.64, t + 0.06, 0.2);
    s.br.gain.setTargetAtTime((n.lin ? 0.035 : 0.11) * v, t, 0.006); s.br.gain.setTargetAtTime(0.02 * v, t + 0.035, 0.05);
    s.vibA.gain.setTargetAtTime(0, t, 0.03);
    if (dur > 0.3) s.vibA.gain.setTargetAtTime(n.vib, t + Math.min(0.2, dur * 0.3), Math.max(0.08, dur * 0.28));
    s.gD.gain.setTargetAtTime(n.growl ? 0.5 : 0, t, 0.025); s.drive.gain.setTargetAtTime(n.growl ? 2.6 : 1.1, t, 0.025);
    if (!n.lout) {
      if (n.fall) { var ff = f * Math.pow(2, -n.fall / 12); F1.setTargetAtTime(ff, t1 - 0.05, 0.09); F2.setTargetAtTime(ff, t1 - 0.05, 0.09); A.setTargetAtTime(0, t1 - 0.02, 0.07); }
      else A.setTargetAtTime(0, t1, 0.03);
      s.br.gain.setTargetAtTime(0, t1, 0.03);
      s.vibA.gain.setTargetAtTime(0, t1 + 0.1, 0.05);
    }
    var h = E.saxH; h.push({ t: t, t1: t1 + (n.lout ? 0 : 0.07), v: v });
    if (h.length > 48) h.splice(0, h.length - 48);
  }

  // ---------------------------------------------------------------- trummor: procedurella engångsbuffertar
  function buildKit(E) {
    var c = E.ctx, sr = E.sr, rn = U.rng('jazz-kit');
    function mk(secs, fn, peak) {
      var n = Math.floor(secs * sr), b = c.createBuffer(1, n, sr), d = b.getChannelData(0), mx = 0, i;
      fn(d, n); for (i = 0; i < n; i++) if (Math.abs(d[i]) > mx) mx = Math.abs(d[i]);
      if (mx > 0) for (i = 0; i < n; i++) d[i] *= (peak || 0.9) / mx;
      return b;
    }
    function partials(cnt, lo, hi, tau0) { var p = []; for (var k = 0; k < cnt; k++) { var f = lo * Math.pow(hi / lo, rn()); p.push({ w: 2 * Math.PI * f / sr, a: 0.4 + 0.6 * rn(), tau: tau0 * (0.5 + rn()) * Math.min(1.6, 4000 / f + 0.4), ph: rn() * 6.28 }); } return p; }
    function addPartials(d, n, P, g) {
      for (var k = 0; k < P.length; k++) {
        var q = P[k], env = q.a * g, dec = Math.exp(-1 / (q.tau * sr));
        for (var i = 0; i < n; i++) { d[i] += Math.sin(q.w * i + q.ph) * env; env *= dec; if (env < 1e-5) break; }
      }
    }
    var K = E.kit = {};
    K.ride = mk(1.7, function (d, n) {
      var P = partials(E.low ? 16 : 28, 2600, 9800, 0.9), B = [{ w: 2 * Math.PI * 612 / sr, a: 0.5, tau: 0.35, ph: 0 }, { w: 2 * Math.PI * 1247 / sr, a: 0.35, tau: 0.28, ph: 1 }, { w: 2 * Math.PI * 1873 / sr, a: 0.25, tau: 0.2, ph: 2 }];
      P = P.concat(B); var hp = 0, prev = 0, i;
      addPartials(d, n, P, 0.06);
      for (i = 0; i < n; i++) {
        var t = i / sr, w = rn() * 2 - 1; hp = 0.82 * (hp + w - prev); prev = w;
        d[i] = (d[i] + hp * (0.32 * Math.exp(-t / 0.5) + 1.2 * Math.exp(-t / 0.004))) * (t < 0.0015 ? t / 0.0015 : 1);
      }
    }, 0.8);
    K.chick = mk(0.16, function (d, n) {
      var P = partials(6, 5500, 11000, 0.03), hp = 0, prev = 0, lp = 0;
      for (var k = 0; k < P.length; k++) P[k].tau = 1e9;
      addPartials(d, n, P, 0.08);
      for (var i = 0; i < n; i++) {
        var t = i / sr, w = rn() * 2 - 1; hp = 0.7 * (hp + w - prev); prev = w; lp += (w - lp) * 0.08;
        d[i] = (d[i] + hp * 0.8) * Math.exp(-t / 0.028) * Math.min(1, t / 0.003) + lp * 0.5 * Math.exp(-t / 0.012);
      }
    });
    K.hat = mk(0.12, function (d, n) {
      var P = partials(6, 6500, 12500, 0.03), hp = 0, prev = 0;
      for (var k = 0; k < P.length; k++) P[k].tau = 1e9;
      addPartials(d, n, P, 0.07);
      for (var i = 0; i < n; i++) {
        var t = i / sr, w = rn() * 2 - 1; hp = 0.6 * (hp + w - prev); prev = w;
        d[i] = (d[i] + hp) * Math.exp(-t / 0.03) * Math.min(1, t / 0.001);
      }
    });
    K.tap = mk(0.3, function (d, n) {
      var lp = 0, lp2 = 0, ph = 0;
      for (var i = 0; i < n; i++) {
        var t = i / sr, w = rn() * 2 - 1; lp += (w - lp) * 0.35; lp2 += (lp - lp2) * 0.5;
        ph += 2 * Math.PI * (175 + 40 * Math.exp(-t / 0.01)) / sr;
        d[i] = (lp - lp2 * 0.6) * (Math.exp(-t / 0.045) + 0.18 * Math.exp(-t / 0.16)) * Math.min(1, t / 0.0025) + Math.sin(ph) * 0.35 * Math.exp(-t / 0.05);
      }
    });
    K.snare = mk(0.4, function (d, n) {
      var hp = 0, prev = 0, ph = 0;
      for (var i = 0; i < n; i++) {
        var t = i / sr, w = rn() * 2 - 1; hp = 0.5 * (hp + w - prev); prev = w;
        ph += 2 * Math.PI * (190 + 60 * Math.exp(-t / 0.008)) / sr;
        d[i] = hp * Math.exp(-t / 0.11) * 0.9 + Math.sin(ph) * 0.6 * Math.exp(-t / 0.06);
      }
    });
    K.sweep = mk(1.4, function (d, n) {
      var lp = 0, bp = 0, T = 1.4;
      for (var i = 0; i < n; i++) {
        var t = i / sr, w = rn() * 2 - 1, fc = 0.05 + 0.12 * Math.sin(Math.PI * t / T);
        lp += (w - lp) * fc; bp += (lp - bp) * 0.25;
        var e = Math.sin(Math.PI * t / T); d[i] = (lp - bp) * e * e;
      }
    }, 0.5);
    K.kick = mk(0.45, function (d, n) {
      var ph = 0, lp = 0;
      for (var i = 0; i < n; i++) {
        var t = i / sr; ph += 2 * Math.PI * (48 + 55 * Math.exp(-t / 0.028)) / sr; var w = rn() * 2 - 1; lp += (w - lp) * 0.2;
        d[i] = Math.sin(ph) * Math.exp(-t / 0.2) * Math.min(1, t / 0.002) + lp * 0.25 * Math.exp(-t / 0.004);
      }
    });
    K.rim = mk(0.12, function (d, n) {
      for (var i = 0; i < n; i++) { var t = i / sr; d[i] = Math.sin(2 * Math.PI * 1720 * t) * Math.exp(-t / 0.011) + 0.6 * Math.sin(2 * Math.PI * 510 * t) * Math.exp(-t / 0.028) + 0.4 * (rn() * 2 - 1) * Math.exp(-t / 0.005); }
    });
    K.thump = mk(0.05, function (d, n) { var lp = 0; for (var i = 0; i < n; i++) { var t = i / sr; lp += ((rn() * 2 - 1) - lp) * 0.12; d[i] = lp * Math.exp(-t / 0.008); } });
    // mixnivåer + panorering (sett från publiken)
    K.lvl = { ride: 0.15, chick: 0.2, hat: 0.13, tap: 0.22, snare: 0.32, sweep: 0.11, kick: 0.52, rim: 0.2 };
    var pans = { ride: 0.35, chick: -0.3, hat: -0.3, tap: -0.05, snare: -0.05, sweep: -0.05, kick: 0, rim: -0.05 };
    K.out = {}; for (var k in pans) { var p = mkPan(c, pans[k]); p.connect(E.bus.drum.g); K.out[k] = p; }
  }
  function hit(E, name, t, v, rate) {
    var K = E.kit, c = E.ctx, s = c.createBufferSource(), g = c.createGain();
    s.buffer = K[name]; if (rate) s.playbackRate.value = rate;
    g.gain.value = v * K.lvl[name]; s.connect(g); g.connect(K.out[name]); s.start(Math.max(t, 0)); track(E, s);
  }

  // ---------------------------------------------------------------- kontrabas
  function bassNote(E, n) {
    var c = E.ctx, t = n.t, f = mtof(n.m), d = Math.max(0.08, n.d), v = n.v;
    var o = c.createOscillator(), o2 = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain(), g2 = c.createGain();
    o.type = 'sawtooth'; o2.type = 'sine';
    o.frequency.setValueAtTime(f * 1.022, t); o.frequency.setTargetAtTime(f, t, 0.011);
    o2.frequency.setValueAtTime(f * 1.022, t); o2.frequency.setTargetAtTime(f, t, 0.011);
    lp.type = 'lowpass'; lp.Q.value = 1.4; lp.frequency.setValueAtTime(500 + 1300 * v, t); lp.frequency.setTargetAtTime(190 + f * 1.6, t, n.long ? 0.18 : 0.08);
    g2.gain.value = 0.75;
    var G = g.gain; G.setValueAtTime(0, t); G.linearRampToValueAtTime(0.5 * v, t + 0.005);
    G.setTargetAtTime(0.25 * v, t + 0.006, n.long ? 0.6 : 0.2); G.setTargetAtTime(0, t + d, 0.03);
    o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(E.bus.bass.g);
    o.start(t); o2.start(t); o.stop(t + d + 0.25); o2.stop(t + d + 0.25); track(E, o);
    var s = c.createBufferSource(), sg = c.createGain(); s.buffer = E.kit.thump; sg.gain.value = 0.18 * v; s.connect(sg); sg.connect(E.bus.bass.g); s.start(t);
  }

  // ---------------------------------------------------------------- Rhodes (FM: bärare + modulator 1:1 med avklingande index, plus "tine"-ping)
  function rhodes(E, t, m, v, d, out) {
    var c = E.ctx, f = mtof(m), keyd = clamp(1.7 - (m - 48) / 40, 0.6, 1.8);
    var car = c.createOscillator(), mo = c.createOscillator(), mg = c.createGain(), a = c.createGain();
    car.frequency.value = f; mo.frequency.value = f;
    var I0 = (0.8 + 2.2 * v) * f * clamp(1.2 - (m - 60) / 50, 0.5, 1.3);
    mg.gain.setValueAtTime(I0, t); mg.gain.setTargetAtTime(0.22 * f, t, 0.14 * keyd);
    var A = a.gain; A.setValueAtTime(0, t); A.linearRampToValueAtTime(0.16 * v, t + 0.003);
    A.setTargetAtTime(0.055 * v, t + 0.004, 0.25 * keyd); A.setTargetAtTime(0, t + d, 0.1);
    mo.connect(mg); mg.connect(car.frequency); car.connect(a); a.connect(out || E.pnoIn);
    var end = t + d + 0.6; car.start(t); mo.start(t); car.stop(end); mo.stop(end); track(E, car);
    if (!E.low) {
      var tn = c.createOscillator(), tg = c.createGain(); tn.frequency.value = f * 7.03;
      tg.gain.setValueAtTime(0.035 * v * v, t); tg.gain.setTargetAtTime(0, t + 0.002, 0.03);
      tn.connect(tg); tg.connect(out || E.pnoIn); tn.start(t); tn.stop(t + 0.25);
    }
  }
  function padVoice(E, t, m, d, lvl) {
    var c = E.ctx, f = mtof(m), g = c.createGain(), n = E.low ? 1 : 2, os = [];
    var A = g.gain; A.setValueAtTime(0, t); A.setTargetAtTime(lvl, t, 0.5); A.setTargetAtTime(0, t + d, 0.6);
    for (var i = 0; i < n; i++) { var o = c.createOscillator(); o.type = E.low ? 'triangle' : 'sawtooth'; o.frequency.value = f; o.detune.value = n > 1 ? (i ? 7 : -7) : 0; o.connect(g); o.start(t); o.stop(t + d + 3.2); os.push(o); }
    g.connect(E.padIn); track(E, os[0]);
  }
  function shimmer(E, t, m, v) {
    var c = E.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.value = mtof(m); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05 * v, t + 0.01); g.gain.setTargetAtTime(0, t + 0.015, 0.35);
    o.connect(g); g.connect(E.bus.shim.g); o.start(t); o.stop(t + 2); track(E, o);
  }

  // =========================================================================== kompositören
  function chordAt(T, b) {
    var tl = T.tl, i = T.ci || 0;
    if (i >= tl.length || tl[i].s > b) i = 0;
    while (i < tl.length - 1 && tl[i].e <= b) i++;
    T.ci = i; return tl[i];
  }
  function sectionAt(T, b) { for (var i = 0; i < T.secs.length; i++) if (b < T.secs[i].e) return T.secs[i]; return T.secs[T.secs.length - 1]; }
  function leadAt(T, sec, b) {
    if (sec.type === 'head' || sec.type === 'sax') return 'sax';
    if (sec.type === 'piano') return 'piano';
    if (sec.type === 'trade') return (Math.floor((b - sec.s) / 16) % 2 === 0) ? 'sax' : 'piano';
    if (sec.type === 'end') return 'sax';
    return null;
  }
  function leadSegEnd(sec, b) { if (sec.type === 'trade') return Math.min(sec.e, sec.s + (Math.floor((b - sec.s) / 16) + 1) * 16); return sec.e; }

  function newTune(E, T0) {
    var S = STY[E.styleId] || STY.cool, r = E.rng;
    var fid = pick(r, S.forms), F = FORMS[fid], minor = !!MINOR_FORMS[fid];
    var key = pick(r, minor ? S.mkeys : S.keys), bpm = Math.round(rr(r, S.bpm[0], S.bpm[1]));
    var T = { S: S, fid: fid, F: F, key: key, bpm: bpm, spb: 60 / bpm, sw: S.sw, T0: T0, base: E.beatBase, ci: 0, tl: [], secs: [] };
    var formBeats = 0, i; for (i = 0; i < F.ch.length; i++) formBeats += F.ch[i][2];
    T.formBeats = formBeats;
    // plan
    var plan = E.noIntro ? [{ type: 'head' }] : [{ type: 'intro' }, { type: 'head' }];
    var nsax = S.id === 'ballad' ? 1 : (formBeats <= 32 ? 2 + (r() < 0.5 ? 1 : 0) : 1 + (r() < 0.6 ? 1 : 0));
    for (i = 0; i < nsax; i++) plan.push({ type: 'sax' });
    plan.push({ type: 'piano' });
    if (formBeats <= 32) plan.push({ type: 'piano' });
    if (S.id !== 'ballad' && r() < 0.65) plan.push({ type: 'trade' });
    if (S.id === 'rymdfusion' || (S.id !== 'ballad' && r() < 0.3)) plan.push({ type: 'sax' });
    plan.push({ type: 'head' }); plan.push({ type: 'end', beats: 8 });
    var b = 0;
    function addForm(from, to) {   // formens ackord mellan slag from..to (i formen) med offset b
      var fb = 0;
      for (var k = 0; k < F.ch.length; k++) {
        var cs = fb, ce = fb + F.ch[k][2]; fb = ce;
        var s = Math.max(cs, from), e = Math.min(ce, to); if (e <= s) continue;
        T.tl.push({ s: b + s - from, e: b + e - from, root: mod12(key + F.ch[k][0]), q: F.ch[k][1] });
      }
    }
    for (i = 0; i < plan.length; i++) {
      var p = plan[i], sec = { type: p.type, s: b };
      if (p.type === 'intro') { var from = Math.max(0, formBeats - (S.id === 'ballad' ? 8 : 16)); addForm(from, formBeats); b += formBeats - from; }
      else if (p.type === 'end') { T.tl.push({ s: b, e: b + 8, root: mod12(key + F.tonic[0]), q: F.tonic[1] }); b += 8; }
      else { addForm(0, formBeats); b += formBeats; }
      sec.e = b; T.secs.push(sec);
    }
    T.beats = b; T.bars = b / 4;
    E.tune = T; E.bar = 0; E.leadB = 0; E.motifs.length = 0; E.walk = false;
    E.segs.push({ T0: T0, spb: T.spb, base: T.base, sw: T.sw }); if (E.segs.length > 3) E.segs.shift();
    // tema (huvudmotivet) — spelas i head in och head out, och citeras ibland i solona
    var hs = T.secs[E.noIntro ? 0 : 1].s; T.head = genHead(E, T, hs); E.noIntro = false;
    // eko i takt
    var et = T.spb * (S.id === 'rymdfusion' ? 0.75 : 1.5), et2 = T.spb * (S.id === 'rymdfusion' ? 1 : 2.25);
    if (E.dl) { E.dl[0].delayTime.setValueAtTime(et, T0); E.dl[1].delayTime.setValueAtTime(et2, T0); }
    var bs = E.bus; bs.sax.echo.gain.setValueAtTime(S.echo, T0); bs.sax.rev.gain.setValueAtTime(S.rev * 1.2, T0); bs.pno.echo.gain.setValueAtTime(S.echo * 0.5, T0);
    bs.pad.g.gain.setValueAtTime(S.pad > 0 ? 2.2 : 0, T0); bs.sax.g.gain.setValueAtTime(S.id === 'rymdfusion' ? 0.3 : 0.45, T0); bs.drum.rev.gain.setValueAtTime(S.rev * 0.8, T0);
    E.revOut.gain.setValueAtTime(0.45 + S.rev, T0);
    return T;
  }

  function beatTime(T, b, straight) {
    var fl = Math.floor(b), f = b - fl, x;
    if (straight || T.sw <= 0.5) x = b;
    else x = fl + (f <= 0.5 ? f / 0.5 * T.sw : T.sw + (f - 0.5) / 0.5 * (1 - T.sw));
    return T.T0 + x * T.spb;
  }

  // --- frasgeneratorn: rytm först, sedan målttoner på starka slag, sedan fyllnad (genomgångstoner, närmanden, omringningar)
  function genPhrase(E, T, startB, maxLen, who, cellsW, lenR) {
    var S = T.S, r = E.rng, rng = who === 'piano' ? [60, 86] : S.range, lo = rng[0], hi = rng[1];
    lenR = lenR || S.phr;
    var len = Math.min(maxLen, rr(r, lenR[0], lenR[1])); if (len < 1) return [];
    var end = startB + len, notes = [], b = startB, w = cellsW || S.cells, i;
    if (b - Math.floor(b) > 0.01) { notes.push({ b: b, d: Math.ceil(b) - b, st: false }); b = Math.ceil(b); }
    while (b < end - 0.01) {
      var cn = wpick(r, w), C = CELLS[cn];
      if (b + C.span > end + 0.6 && C.span > 1) { cn = 'q'; C = CELLS.q; }
      for (i = 0; i < C.n.length; i++) if (b + C.n[i][0] < end) notes.push({ b: b + C.n[i][0], d: C.n[i][1], st: !!C.st });
      b += C.span;
    }
    if (!notes.length) return [];
    // starka positioner
    var n = notes.length, strong = [];
    for (i = 0; i < n; i++) { var fr = notes[i].b - Math.floor(notes[i].b); notes[i].strong = fr < 0.01 && (Math.floor(notes[i].b) % 2 === 0 || notes[i].d >= 1 || r() < 0.5); }
    notes[0].strong = true; notes[n - 1].strong = true;
    // kontur (båge)
    var p0 = clamp(who === 'piano' ? E.lastPno : E.lastPitch, lo + 3, hi - 3), up = (p0 < (lo + hi) / 2 + 2) ? r() < 0.75 : r() < 0.35;
    var peak = clamp(p0 + (up ? 1 : -1) * rr(r, 4, 11), lo + 2, hi), pend = clamp(p0 + rr(r, -6, 4), lo + 2, hi - 2), px = rr(r, 0.35, 0.7);
    var bebop = !!S.bebop, lastT = null;
    for (i = 0; i < n; i++) {
      if (!notes[i].strong) continue;
      var x = n > 1 ? i / (n - 1) : 0, cv = x < px ? p0 + (peak - p0) * (x / px) : peak + (pend - peak) * ((x - px) / (1 - px));
      var c = chordAt(T, notes[i].b), qd = Q[c.q];
      var target = nearestIn(qd.ct, c.root, Math.round(cv + rr(r, -1.5, 1.5)));
      if (i === n - 1 && r() < 0.6) target = nearestIn([qd.ct[1], qd.ct[2] != null ? qd.ct[2] : qd.ct[1], 2], c.root, target);  // slut på 3, 5 eller 9
      if (lastT != null && target === lastT && r() < 0.8) target = stepIn(qd.ct, c.root, target, (peak > p0) === (x < px) ? 1 : -1);   // undvik upprepning
      notes[i].m = target; lastT = target;
    }
    // fyllnad mellan målen
    var prevS = -1;
    for (i = 0; i < n; i++) {
      if (!notes[i].strong) continue;
      var k = i - prevS - 1;
      if (k > 0) fillBetween(E, T, notes, prevS, i, bebop);
      prevS = i;
    }
    // registret
    for (i = 0; i < n; i++) { var m = notes[i].m; while (m > hi) m -= 12; while (m < lo) m += 12; notes[i].m = m; }
    // dynamik och fraseringens längder
    for (i = 0; i < n; i++) {
      var nt = notes[i], nx = notes[i + 1];
      nt.v = clamp(0.6 + 0.3 * (nt.m - lo) / (hi - lo) + rr(r, -0.06, 0.06), 0.35, 1);
      var off = nt.b - Math.floor(nt.b) > 0.4 && nt.b - Math.floor(nt.b) < 0.6;
      if (off && T.sw > 0.5 && nt.d <= 0.5) nt.v = Math.min(1, nt.v + 0.05);
      if (!nt.strong && !off && r() < S.ghost) nt.v *= 0.5;
      if (nx && Math.abs(nx.b - (nt.b + nt.d)) < 0.02) { var legP = bebop ? 0.85 : who === 'piano' ? 0.3 : 0.6; if (r() < legP) nt.leg = true; else nt.d *= bebop ? 0.8 : 0.72; }
      else if (!nx) { if (nt.d < 0.75 && !bebop && r() < 0.7) nt.d = Math.min(nt.d + rr(r, 0.5, 1.5), 2.5); }
      else nt.d *= 0.9;
    }
    if (who === 'piano') E.lastPno = notes[n - 1].m; else E.lastPitch = notes[n - 1].m;
    return notes;
  }
  function fillBetween(E, T, notes, a, z, bebop) {
    var r = E.rng, A = a >= 0 ? notes[a].m : null, Z = notes[z].m, k = z - a - 1, i, c, qd;
    if (A == null) A = Z + (r() < 0.5 ? 3 : -3);
    var startI = a + 1;
    // omringning (två toner före målet): skalton ovanför, kromatiskt under
    if (k >= 2 && r() < (bebop ? 0.45 : 0.3)) {
      c = chordAt(T, notes[z - 2].b); qd = Q[c.q];
      notes[z - 2].m = stepIn(qd.sc, c.root, Z, 1); notes[z - 1].m = Z - 1; k -= 2;
      if (k <= 0) return;
      Z = notes[z - 2].m; z = z - 2;
    }
    var dir = Z > A ? 1 : Z < A ? -1 : (r() < 0.5 ? 1 : -1), cur = A;
    for (i = startI; i < z; i++) {
      c = chordAt(T, notes[i].b); qd = Q[c.q];
      var last = i === z - 1;
      if (last && r() < (bebop ? 0.6 : 0.45)) { notes[i].m = Z + (r() < 0.65 ? -1 : 1); continue; }  // kromatiskt närmande
      var sc = bebop ? qd.sc.concat(qd.bb) : qd.sc;
      var remaining = z - i, dist = Z - cur;
      if (Math.abs(dist) > remaining * 2 + 1) { cur = stepIn(sc, c.root, cur, dir); if (Math.abs(Z - cur) > remaining * 2 + 2) cur = nearestIn(qd.ct, c.root, cur + dir * 3); }
      else if (dist === 0 || Math.abs(dist) <= 1) { cur = stepIn(sc, c.root, cur, -dir || 1); dir = Z >= cur ? 1 : -1; }
      else cur = stepIn(sc, c.root, cur, dist > 0 ? 1 : -1);
      notes[i].m = cur;
    }
  }
  // motiv: spara och återanvänd (fråga/svar, sekvens, citat)
  function storeMotif(E, T, notes, startB) {
    if (!notes.length) return null;
    var c = chordAt(T, startB), mo = { root: c.root, len: notes[notes.length - 1].b + notes[notes.length - 1].d - startB, n: [] };
    for (var i = 0; i < notes.length; i++) { var x = notes[i]; mo.n.push({ ob: x.b - startB, d: x.d, m: x.m, st: x.st, strong: x.strong, v: x.v, leg: x.leg }); }
    return mo;
  }
  function realize(E, T, mo, startB, variant, who) {
    var r = E.rng, rng = who === 'piano' ? [60, 86] : T.S.range, c0 = chordAt(T, startB);
    var delta = mod12(c0.root - mo.root); if (delta > 6) delta -= 12;
    var out = [], half = mo.len / 2, pivot = mo.n[0].m + delta, i;
    for (i = 0; i < mo.n.length; i++) {
      var s = mo.n[i], b = startB + s.ob, c = chordAt(T, b), qd = Q[c.q], m = s.m + delta;
      if (variant === 'answer' && s.ob >= half) m = Math.round(pivot - (m - pivot) * 0.8);
      if (s.strong || i === mo.n.length - 1) m = nearestIn(qd.ct, c.root, m);
      else { var nx = mo.n[i + 1]; var approach = nx && Math.abs(nx.m - s.m) === 1; if (!approach && qd.sc.indexOf(mod12(m - c.root)) < 0) m = nearestIn(qd.sc, c.root, m); }
      while (m > rng[1]) m -= 12; while (m < rng[0]) m += 12;
      out.push({ b: b, d: s.d, m: m, st: s.st, strong: s.strong, v: clamp(s.v + rr(r, -0.04, 0.04), 0.3, 1), leg: s.leg });
    }
    for (i = 0; i < out.length - 1; i++) if (out[i].leg && Math.abs(out[i + 1].m - out[i].m) > 9) out[i].leg = false;
    if (out.length) { if (who === 'piano') E.lastPno = out[out.length - 1].m; else E.lastPitch = out[out.length - 1].m; }
    return out;
  }
  function genHead(E, T, hs) {
    var S = T.S, r = E.rng, seg = 16, nseg = Math.max(1, Math.floor(T.formBeats / seg)), out = [], i;
    var themeLen = S.id === 'ballad' ? [7, 10] : S.id === 'bebop' ? [10, 13] : [7, 10];
    E.lastPitch = Math.round((S.range[0] + S.range[1]) / 2);
    var M = null, B = null;
    for (i = 0; i < nseg; i++) {
      var sb = hs + i * seg, st = sb, notes;
      if (i === 0) { notes = genPhrase(E, T, st, seg - 3, 'sax', S.theme, themeLen); M = storeMotif(E, T, notes, st); }
      else if (i === nseg - 1 && nseg > 2) { notes = realize(E, T, M, st, 'answer', 'sax'); }
      else if (i % 2 === 1) { notes = realize(E, T, M, st, 'seq', 'sax'); }
      else { notes = genPhrase(E, T, st, seg - 3, 'sax', S.theme, themeLen); if (!B) B = storeMotif(E, T, notes, st); }
      // svarsfras i samma segment om det finns plats (call & response inom 4 takter)
      var used = notes.length ? notes[notes.length - 1].b + notes[notes.length - 1].d - sb : 0;
      if (seg - used >= 4.5) {
        var rs = sb + Math.ceil(used + 1) + (r() < 0.5 ? 0.5 : 0);
        var resp = (B && r() < 0.5) ? realize(E, T, B, rs, 'answer', 'sax') : genPhrase(E, T, rs, sb + seg - 1 - rs, 'sax', S.theme, [2, 4]);
        notes = notes.concat(resp.filter(function (x) { return x.b + x.d <= sb + seg - 0.5; }));
      }
      out = out.concat(notes);
    }
    T.motif = M;
    return { s: hs, notes: out };
  }

  function queueLead(E, T, notes, who, tag) {
    var S = T.S, r = E.rng, n = notes.length, i;
    for (i = 0; i < n; i++) {
      var x = notes[i], nx = notes[i + 1], pv = notes[i - 1];
      var t = beatTime(T, x.b, x.st) + (who === 'sax' ? 0.012 : 0.004) + rr(r, -0.005, 0.005);
      var tEndNom = beatTime(T, x.b + x.d, x.st);
      var lin = !!(pv && pv.leg), lout = !!(x.leg && nx);
      var ev = { k: who === 'sax' ? 'sax' : 'plead', t: t, m: x.m, v: x.v, lin: lin, lout: lout };
      ev.t1 = Math.max(t + 0.05, tEndNom + (who === 'sax' ? 0.012 : 0));
      if (lout) ev.t1 = beatTime(T, nx.b, nx.st) + 0.012;      // nästa ton tar över exakt
      if (who === 'sax') {
        var dur = ev.t1 - t, longN = dur > T.spb * 0.9;
        ev.att = S.att * (x.v < 0.55 ? 1.6 : 1);
        if (!lin && (i === 0 ? r() < 0.55 : longN && r() < 0.45)) { ev.scoop = rr(r, 50, 160); ev.scoopT = rr(r, 0.025, 0.06); }
        else if (lin && longN && r() < 0.25) { ev.scoop = rr(r, 30, 70); ev.scoopT = 0.03; }
        ev.vib = rr(r, S.vib[0], S.vib[1]) * (longN ? 1 : 0.6);
        ev.swell = longN && r() < 0.4;
        ev.slur = lin && r() < 0.5;
        if (i === n - 1 && !lout && dur > T.spb * 0.45 && r() < S.fall && tag !== 'end') ev.fall = rr(r, 3, 7);
        if (longN && x.m > S.range[1] - 4 && r() < S.growl * 2) ev.growl = true;
        // saxen är monofon: krocka aldrig med föregående ton
        if (!lin && t < E.saxEnd + 0.015) { ev.t = t = E.saxEnd + 0.015; if (ev.t1 < t + 0.06) continue; }
        E.saxEnd = lout ? ev.t1 : ev.t1 + 0.06;
      }
      push(E, ev);
    }
  }

  function push(E, ev) {
    var q = E.q, lo = 0, hi = q.length;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (q[mid].t <= ev.t) lo = mid + 1; else hi = mid; }
    q.splice(lo, 0, ev);
  }
  function uiPush(E, ev) {
    var q = E.uiq, lo = 0, hi = q.length;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (q[mid].t <= ev.t) lo = mid + 1; else hi = mid; }
    q.splice(lo, 0, ev);
  }

  function composeLead(E, T, untilB) {
    var r = E.rng;
    while (E.leadB < untilB && E.leadB < T.beats) {
      var sec = sectionAt(T, E.leadB), who = leadAt(T, sec, E.leadB), segEnd = leadSegEnd(sec, E.leadB);
      if (E.lastLeadMark !== sec.s + ':' + segEnd) {
        E.lastLeadMark = sec.s + ':' + segEnd;
        uiPush(E, { t: beatTime(T, E.leadB, true), k: 'sec', type: sec.type, who: who });
        if (sec.type !== 'head' && sec.type !== 'end' && who) E.walk = T.S.feel !== 'ballad' || r() < 0.55;
        if (sec.type === 'head') E.walk = T.S.feel !== 'ballad';
      }
      if (!who) { E.leadB = segEnd; continue; }
      if (sec.type === 'head') {
        var H = T.head, off = sec.s - H.s, list = [];
        for (var i = 0; i < H.notes.length; i++) { var h = H.notes[i]; list.push({ b: h.b + off, d: h.d, m: h.m, st: h.st, strong: h.strong, v: h.v, leg: h.leg }); }
        queueLead(E, T, list, 'sax', 'head'); E.leadB = sec.e; continue;
      }
      if (sec.type === 'end') {
        var c = chordAt(T, sec.s), qd = Q[c.q], tgt = nearestIn([qd.ct[1], 2, 7], c.root, E.lastPitch + 2);
        queueLead(E, T, [{ b: sec.s, d: 6, m: tgt, st: false, strong: true, v: 0.78 }], 'sax', 'end');
        E.leadB = sec.e; continue;
      }
      // improvisation
      var gapR = T.S.rest, startB = E.leadB;
      if (segEnd - startB < 2.5) { E.leadB = segEnd; continue; }
      var notes, roll = r(), maxLen = segEnd - startB - 1;
      var m0 = who === 'sax' ? T.motif : null;
      if (m0 && roll < 0.1 && m0.len <= maxLen) notes = realize(E, T, m0, Math.floor(startB), 'quote', who);               // citat ur eget tema
      else if (E.motifs.length && roll < 0.38 && E.motifs[E.motifs.length - 1].len <= maxLen) notes = realize(E, T, E.motifs[E.motifs.length - 1], Math.floor(startB) + (r() < 0.4 ? 0.5 : 0), r() < 0.5 ? 'seq' : 'answer', who);
      else {
        var sb = Math.floor(startB) + (r() < 0.35 ? 0.5 : 0);
        var intensity = (startB - sec.s) / Math.max(1, sec.e - sec.s);              // längre fraser mot slutet av solot
        var lr = [T.S.phr[0], T.S.phr[1] * (0.7 + 0.5 * intensity)];
        notes = genPhrase(E, T, sb, maxLen, who, null, lr);
        var mo = storeMotif(E, T, notes, sb); if (mo) { E.motifs.push(mo); if (E.motifs.length > 6) E.motifs.shift(); }
      }
      notes = notes.filter(function (x) { return x.b + x.d <= segEnd + 0.25; });
      if (notes.length) { queueLead(E, T, notes, who, 'solo'); var last = notes[notes.length - 1]; E.leadB = last.b + last.d + rr(r, gapR[0], gapR[1]); }
      else E.leadB = startB + 2;
      if (E.leadB > segEnd - 1) E.leadB = Math.max(E.leadB, segEnd);
    }
  }

  function voicing(E, c, nNotes) {
    var qd = Q[c.q], v = qd.v.slice(0, nNotes), prev = E.prevVoicing, best = null, bs = 1e9;
    for (var inv = 0; inv < v.length; inv++) {
      var arr = []; for (var k = 0; k < v.length; k++) arr.push(v[(k + inv) % v.length] + (k + inv >= v.length ? 12 : 0));
      for (var oct = 36; oct <= 60; oct += 12) {
        var notes = arr.map(function (x) { return c.root + oct + x; }), lo = notes[0], mean = 0;
        for (k = 0; k < notes.length; k++) mean += notes[k]; mean /= notes.length;
        if (lo < 50 || notes[notes.length - 1] > 76) continue;
        var sc = Math.abs(mean - 61) * 0.7;
        if (prev) for (k = 0; k < Math.min(prev.length, notes.length); k++) sc += Math.abs(notes[k] - prev[k]);
        if (sc < bs) { bs = sc; best = notes; }
      }
    }
    if (!best) best = v.map(function (x) { return c.root + 48 + x; });
    E.prevVoicing = best; return best;
  }

  function composeBar(E, T, bar) {
    var S = T.S, r = E.rng, b0 = bar * 4, sec = sectionAt(T, b0), who = leadAt(T, sec, b0), feel = S.feel, k, c;
    var lowCpu = E.live > E.cap;
    var isEnd = sec.type === 'end', isIntro = sec.type === 'intro', barInSec = (b0 - sec.s) / 4;
    var lastOfChorus = !isEnd && (b0 + 4 === sec.e), firstOfChorus = b0 === sec.s;
    function tm(b, st) { return beatTime(T, b, st) + (E.off ? 0 : 0); }
    if (isEnd) {
      if (b0 === sec.s) {
        c = chordAt(T, b0);
        push(E, { k: 'drum', n: 'ride', t: tm(b0), v: 1.2 }); push(E, { k: 'drum', n: 'kick', t: tm(b0), v: 0.8 });
        push(E, { k: 'bass', t: tm(b0), m: bassOct(E, c.root, 36), d: T.spb * 6, v: 0.9, long: true });
        var vv = voicing(E, c, E.low ? 3 : 4); for (k = 0; k < vv.length; k++) push(E, { k: 'pno', t: tm(b0) + k * 0.035, m: vv[k], v: 0.6, d: T.spb * 6 });
        if (S.pad > 0) push(E, { k: 'pad', t: tm(b0), c: c, d: T.spb * 7, lvl: S.pad });
        push(E, { k: 'drum', n: 'sweep', t: tm(b0 + 2), v: 0.7 });
      }
      return;
    }
    // ---- trummor
    var dv = sec.type === 'head' ? 0.9 : who === 'piano' ? 0.8 : 1;
    if (feel === 'swing') {
      var skip = [[0, 0.72], [1, 0.95], [1.5, 0.55], [2, 0.75], [3, 0.95], [3.5, 0.55]];
      for (k = 0; k < skip.length; k++) push(E, { k: 'drum', n: 'ride', t: tm(b0 + skip[k][0]) + rr(r, -0.004, 0.004), v: dv * skip[k][1] * (k === 0 && firstOfChorus ? 1.3 : 1) * rr(r, 0.9, 1.05) });
      if (S.bebop && r() < 0.3) push(E, { k: 'drum', n: 'ride', t: tm(b0 + 2.5), v: 0.5 * dv });
      push(E, { k: 'drum', n: 'chick', t: tm(b0 + 1), v: 0.8 }); push(E, { k: 'drum', n: 'chick', t: tm(b0 + 3), v: 0.85 });
      for (k = 0; k < 4; k++) push(E, { k: 'drum', n: 'kick', t: tm(b0 + k), v: 0.16 + (k === 0 && firstOfChorus ? 0.5 : 0) });
      if (!S.bebop && !lowCpu && r() < 0.7) { push(E, { k: 'drum', n: 'sweep', t: tm(b0), v: 0.45, rate: clamp(T.bpm / 120, 0.8, 1.3) }); push(E, { k: 'drum', n: 'sweep', t: tm(b0 + 2), v: 0.4, rate: clamp(T.bpm / 120, 0.8, 1.3) }); }
      var compP = S.bebop ? 0.28 : 0.16;
      for (k = 0; k < 4; k++) { if (r() < compP) push(E, { k: 'drum', n: 'tap', t: tm(b0 + k + 0.5), v: rr(r, 0.35, 0.8) }); if (r() < compP * 0.4) push(E, { k: 'drum', n: 'tap', t: tm(b0 + k + 2 / 3, true), v: rr(r, 0.3, 0.6) }); }
      if (r() < 0.08) push(E, { k: 'drum', n: 'kick', t: tm(b0 + 2.5 + (r() < 0.5 ? 1 : 0)), v: 0.6 });
      if (lastOfChorus && r() < 0.8) for (k = 0; k < 6; k++) push(E, { k: 'drum', n: 'tap', t: tm(b0 + 2 + k / 3, true), v: 0.35 + k * 0.1 });
    } else if (feel === 'ballad') {
      push(E, { k: 'drum', n: 'sweep', t: tm(b0), v: 0.75, rate: 0.85 }); push(E, { k: 'drum', n: 'sweep', t: tm(b0 + 2), v: 0.7, rate: 0.85 });
      push(E, { k: 'drum', n: 'tap', t: tm(b0 + 1), v: 0.45 }); push(E, { k: 'drum', n: 'tap', t: tm(b0 + 3), v: 0.5 });
      push(E, { k: 'drum', n: 'chick', t: tm(b0 + 1), v: 0.5 }); push(E, { k: 'drum', n: 'chick', t: tm(b0 + 3), v: 0.55 });
      push(E, { k: 'drum', n: 'kick', t: tm(b0), v: 0.18 + (firstOfChorus ? 0.25 : 0) });
      if (sec.type !== 'head' && sec.type !== 'intro') { push(E, { k: 'drum', n: 'ride', t: tm(b0), v: 0.45 }); push(E, { k: 'drum', n: 'ride', t: tm(b0 + 2), v: 0.4 }); if (r() < 0.5) push(E, { k: 'drum', n: 'ride', t: tm(b0 + 3.5), v: 0.3 }); }
      if (r() < 0.2) push(E, { k: 'drum', n: 'tap', t: tm(b0 + 2.5), v: 0.3 });
      if (firstOfChorus) push(E, { k: 'drum', n: 'ride', t: tm(b0), v: 0.9 });
    } else {   // rak fusion
      for (k = 0; k < 8; k++) push(E, { k: 'drum', n: 'hat', t: tm(b0 + k / 2, true) + (k % 2 ? 0.006 : 0), v: (k % 2 ? 0.5 : 0.85) * rr(r, 0.85, 1.05) });
      push(E, { k: 'drum', n: 'kick', t: tm(b0, true), v: 0.6 }); push(E, { k: 'drum', n: 'kick', t: tm(b0 + 1.5, true), v: 0.42 });
      if (r() < 0.6) push(E, { k: 'drum', n: 'kick', t: tm(b0 + 2.5, true), v: 0.4 });
      if (isIntro && barInSec < 2) { push(E, { k: 'drum', n: 'rim', t: tm(b0 + 1, true), v: 0.8 }); push(E, { k: 'drum', n: 'rim', t: tm(b0 + 3, true), v: 0.8 }); }
      else { push(E, { k: 'drum', n: 'snare', t: tm(b0 + 1, true), v: 0.6 }); push(E, { k: 'drum', n: 'snare', t: tm(b0 + 3, true), v: 0.65 }); }
      if (r() < 0.25) push(E, { k: 'drum', n: 'snare', t: tm(b0 + 3.75, true), v: 0.25 });
      if (firstOfChorus) push(E, { k: 'drum', n: 'ride', t: tm(b0, true), v: 1.0 });
      if (lastOfChorus) for (k = 0; k < 4; k++) push(E, { k: 'drum', n: 'snare', t: tm(b0 + 3 + k / 4, true), v: 0.3 + k * 0.12 });
    }
    // ---- bas
    if (feel === 'straight') {
      var pats = [[[0, 0, 0.7], [0.75, 0, 0.25], [1.5, 2, 0.4], [2, 3, 0.45], [2.5, 'o', 0.4], [3.5, 2, 0.4]],
        [[0, 0, 1.3], [1.5, 0, 0.3], [2, 2, 0.45], [2.75, 3, 0.2], [3, 'o', 0.45], [3.5, 2, 0.4]],
        [[0, 0, 0.45], [0.5, 'o', 0.25], [1, 0, 0.45], [1.75, 2, 0.6], [2.5, 3, 0.45], [3, 2, 0.45], [3.5, 0, 0.4]]];
      var P = pats[(bar + (r() < 0.25 ? 1 : 0)) % pats.length];
      for (k = 0; k < P.length; k++) {
        var bb = b0 + P[k][0]; c = chordAt(T, bb); var qd = Q[c.q], deg = P[k][1], semi = deg === 'o' ? 12 : qd.ct[Math.min(deg, qd.ct.length - 1)];
        var nc = chordAt(T, b0 + 4);
        if (k === P.length - 1 && nc.s === b0 + 4 && nc !== c) { push(E, { k: 'bass', t: tm(bb, true), m: bassOct(E, nc.root, 38) - 1, d: P[k][2] * T.spb, v: 0.75 }); continue; }
        var root = bassOct(E, c.root, 38);
        push(E, { k: 'bass', t: tm(bb, true), m: root + semi, d: P[k][2] * T.spb * 0.95, v: (P[k][0] === 0 ? 0.95 : 0.75) * rr(r, 0.9, 1.05), long: P[k][2] > 1 });
      }
    } else if (feel === 'ballad' && !E.walk) {
      for (k = 0; k < 4; k += 2) {
        var B2 = b0 + k; c = chordAt(T, B2); var cn2 = chordAt(T, B2 + 2), m2;
        if (B2 === c.s || k === 0) m2 = bassNear(E, c.root, E.lastBass || 40);
        else if (cn2 !== c && r() < 0.6) m2 = bassNear(E, cn2.root, E.lastBass) + (r() < 0.5 ? -1 : 1);
        else m2 = bassNear(E, c.root + Q[c.q].ct[2], E.lastBass);
        E.lastBass = m2;
        push(E, { k: 'bass', t: tm(B2), m: m2, d: T.spb * 1.9, v: 0.85, long: true });
        if (r() < 0.25) { var pk = cn2 ? bassNear(E, cn2.root, m2) - 1 : m2; push(E, { k: 'bass', t: tm(B2 + 1.5), m: pk, d: T.spb * 0.4, v: 0.55 }); }
      }
    } else {
      for (k = 0; k < 4; k++) {
        var B = b0 + k; c = chordAt(T, B); var cn = chordAt(T, B + 1), qd2 = Q[c.q], m, prev = E.lastBass || 40;
        if (B === c.s) m = bassNear(E, c.root, prev);
        else if (cn !== c && cn.s === B + 1) {
          var nr = bassNear(E, cn.root, prev), x = r();
          m = x < 0.6 ? nr + (r() < 0.6 ? -1 : 1) : x < 0.85 ? nr + (r() < 0.5 ? 7 : -5) : stepIn(qd2.sc, c.root, prev, nr > prev ? 1 : -1);
        } else if ((B - c.s) % 4 === 0) m = bassNear(E, c.root + (r() < 0.5 ? 0 : qd2.ct[r() < 0.5 ? 1 : 2]), prev);
        else { var dirb = prev > 46 ? -1 : prev < 34 ? 1 : (r() < 0.5 ? 1 : -1); m = r() < 0.55 ? nearestIn(qd2.ct, c.root, prev + dirb * 3) : stepIn(qd2.sc, c.root, prev, dirb); }
        while (m > 52) m -= 12; while (m < 28) m += 12;
        E.lastBass = m;
        push(E, { k: 'bass', t: tm(B) - 0.004, m: m, d: T.spb * 0.9, v: (k % 2 ? 0.78 : 0.88) * rr(r, 0.92, 1.05) });
        if (r() < 0.05 && k < 3) push(E, { k: 'bass', t: tm(B + 2 / 3, true), m: m + (r() < 0.5 ? 12 : -1), d: T.spb * 0.25, v: 0.4 });
      }
    }
    // ---- piano (komp) + matta
    var segs = [];
    for (k = 0; k < 4;) { c = chordAt(T, b0 + k); var e = Math.min(c.e, b0 + 4); segs.push({ c: c, s: b0 + k, e: e }); k = e - b0; }
    var shells = who === 'piano';
    for (var si = 0; si < segs.length; si++) {
      var sg = segs[si], L = sg.e - sg.s, ch = sg.c, fresh = sg.s === ch.s, hits = [];
      if (feel === 'swing') {
        var pool = L >= 4 ? [[[0, 0.6], [1.5, 0.4]], [[1.5, 0.5], [3.5, 0.35]], [[0, 1.5]], [[2.5, 0.4]], [[1, 0.4], [2.5, 0.6]], [[0.5, 0.5], [2, 0.4]], []] : [[[0, 0.5]], [[0.5, 0.6]], [[1.5, 0.4]], [[0, 0.9]], []];
        hits = pick(r, pool); if (shells && r() < 0.4) hits = [];
      } else if (feel === 'ballad') {
        hits = fresh ? [[0, L * 0.97, 'roll']] : (r() < 0.4 ? [[0, L * 0.9, 'roll']] : []);
        if (shells) hits = fresh ? [[0, L * 0.9]] : [];
        if (r() < 0.3 && L >= 4 && !shells) hits.push([2.5, 1.2]);
      } else {
        hits = (fresh || barInSec % 2 === 0) ? [[0, L * 0.95]] : [];
        if (r() < 0.45) hits.push([pick(r, [1.5, 2.5, 3.5].filter(function (x) { return x < L; })) || 0.5, 0.35]);
      }
      var nn = shells ? 2 : (E.low || lowCpu ? 3 : 4);
      var vc = shells ? voicing(E, ch, 4).slice(0, 2) : voicing(E, ch, nn);
      for (k = 0; k < hits.length; k++) {
        var hb = sg.s + hits[k][0]; if (hb >= sg.e) continue;
        var roll = hits[k][2] === 'roll', base = tm(hb, feel === 'straight') + 0.006;
        for (var j = 0; j < vc.length; j++) push(E, { k: 'pno', t: base + (roll ? j * 0.04 : rr(r, 0, 0.008)), m: vc[j], v: (shells ? 0.42 : 0.55) * rr(r, 0.85, 1.1), d: hits[k][1] * T.spb });
      }
      if (S.pad > 0 && fresh && !lowCpu) push(E, { k: 'pad', t: tm(ch.s, true), c: ch, d: (ch.e - ch.s) * T.spb, lvl: S.pad * (sec.type === 'intro' ? 1.2 : 1) });
    }
    // ---- rymdglitter (stjärnor i ekot)
    var shP = S.id === 'rymdfusion' ? 0.6 : S.id === 'cool' ? 0.25 : S.id === 'ballad' ? 0.3 : 0;
    if (!lowCpu && r() < shP) { c = chordAt(T, b0); var sbx = b0 + Math.floor(r() * 8) / 2, sm = nearestIn(Q[c.q].pad.map(function (x) { return x % 12; }).concat([0]), c.root, 86 + Math.floor(r() * 8)); push(E, { k: 'shim', t: tm(sbx), m: sm, v: rr(r, 0.5, 1) }); }
    // ---- slag-händelser
    for (k = 0; k < 4; k++) uiPush(E, { t: tm(b0 + k, true), k: 'beat' });
  }
  function bassOct(E, pc, lo) { var m = lo + mod12(pc - lo); return m; }
  function bassNear(E, pc, prev) { var m = prev + ((mod12(pc - prev) + 6) % 12) - 6; while (m > 50) m -= 12; while (m < 28) m += 12; return m; }

  function dispatch(E, ev) {
    try {
      if (E.log && (ev.k === 'sax' || ev.k === 'bass' || ev.k === 'plead')) E.log.push([ev.k, +ev.t.toFixed(3), ev.m, ev.t1 ? +(ev.t1 - ev.t).toFixed(3) : +(ev.d || 0).toFixed(3), ev.scoop ? 1 : 0, ev.fall ? 1 : 0, ev.growl ? 1 : 0]);
      var lowCpu = E.live > E.cap * 1.3;
      switch (ev.k) {
        case 'sax': saxNote(E, ev); break;
        case 'plead': if (!lowCpu || ev.v > 0.5) rhodes(E, ev.t, ev.m, ev.v * 0.9, ev.t1 - ev.t, null); break;
        case 'pno': if (!lowCpu) rhodes(E, ev.t, ev.m, ev.v, ev.d, null); else E.dropped++; break;
        case 'bass': bassNote(E, ev); break;
        case 'drum': if (!lowCpu || ev.n === 'ride' || ev.n === 'chick' || ev.n === 'hat') hit(E, ev.n, ev.t, ev.v, ev.rate); else E.dropped++; break;
        case 'pad': if (!lowCpu) { var c = ev.c, pd = Q[c.q].pad, lv = 0.012 * ev.lvl; for (var i = 0; i < pd.length; i++) { var m = c.root + 48 + pd[i]; while (m < 55) m += 12; while (m > 81) m -= 12; padVoice(E, ev.t, m, ev.d, lv); } } break;
        case 'shim': shimmer(E, ev.t, ev.m, ev.v); break;
      }
    } catch (err) { fail('dispatch:' + ev.k, err); }
  }

  // fyll på kön till horisonten och skicka allt som ska låta före den
  function pump(E, horizon, maxBars) {
    var guard = 0;
    while (guard++ < (maxBars || 64)) {
      var T = E.tune; if (!T) return;
      if (E.bar >= T.bars) { E.beatBase += T.beats; newTune(E, T.T0 + T.beats * T.spb); continue; }
      var barT = beatTime(T, E.bar * 4, true);
      if (barT > horizon + T.spb * 0.5) break;
      composeLead(E, T, E.bar * 4 + 8);
      composeBar(E, T, E.bar);
      E.bar++;
    }
    var q = E.q, n = 0;
    while (n < q.length && q[n].t < horizon) { dispatch(E, q[n]); n++; }
    if (n) q.splice(0, n);
  }

  function startTransport(E, t0) {
    E.q.length = 0; E.uiq.length = 0; E.motifs.length = 0; E.prevVoicing = null; E.lastLeadMark = null; E.segs.length = 0;
    saxReset(E, Math.max(E.ctx.currentTime, t0 - 0.05)); E.saxEnd = 0;
    E.beatBase = 0; newTune(E, t0);
  }
  function engineBeat(E, t) {
    var sg = null; for (var i = E.segs.length - 1; i >= 0; i--) if (E.segs[i].T0 <= t) { sg = E.segs[i]; break; }
    if (!sg) return 0;
    return sg.base + (t - sg.T0) / sg.spb;
  }
  function engineLevel(E, t) {
    var h = E.saxH, best = 0;
    for (var i = h.length - 1; i >= 0; i--) {
      var x = h[i]; if (x.t > t) continue;
      if (t <= x.t1) { best = Math.max(best, x.v * Math.min(1, (t - x.t) / 0.05)); break; }
      if (t - x.t1 < 0.2) best = Math.max(best, x.v * (1 - (t - x.t1) / 0.2));
      break;
    }
    return best;
  }

  // =========================================================================== offline-rendering (test och mätning)
  function renderOffline(styleId, secs, opt) {
    var seed = opt && opt.seed;
    if (!OAC) return Promise.reject(new Error('ingen OfflineAudioContext'));
    secs = secs || 30;
    var sr = 44100, ctx = new OAC(2, Math.ceil(sr * secs), sr);
    var E = makeEngine(ctx, { offline: true, style: STY[styleId] ? styleId : 'cool', seed: seed || ('offline-' + styleId), low: false });
    E.noIntro = !(opt && opt.intro); if (opt && opt.log) E.log = [];
    startTransport(E, 0.05);
    pump(E, secs, 4000);
    if (opt && opt.only) for (var bk in E.bus) if (bk !== opt.only) { E.bus[bk].g.gain.cancelScheduledValues(0); E.bus[bk].g.gain.value = 0; E.bus[bk].rev.gain.cancelScheduledValues(0); E.bus[bk].rev.gain.value = 0; E.bus[bk].echo.gain.cancelScheduledValues(0); E.bus[bk].echo.gain.value = 0; }
    var stats = { made: E.made, bpm: E.tune.bpm, form: E.tune.fid, key: E.tune.key, tl: E.log ? E.tune.tl : null, secs: E.log ? E.tune.secs : null, log: E.log || null, T0: E.tune.T0, spb: E.tune.spb };
    return ctx.startRendering().then(function (buf) { buf._jazzStats = stats; return buf; });
  }

  // =========================================================================== realtidsstyrning (modulen)
  var J = {
    ctx: null, E: null, playing: false, style: HR.save.get('jazz.style', 'cool'), vol: HR.save.get('jazz.vol', 0.8), on: HR.save.get('jazz.on', true),
    timer: null, src: new THREE.Vector3(), srcSet: -1e9, unlocked: false, wantStart: false, auto: false, shipT: 0, lastWall: 0,
    fadeTarget: -1, lpNow: -1, pp: [9, 9, 9], silentSince: 0, susp: false, stopAt: 0, suspendT: null, beatN: -1, gainNow: 0, sec: null, who: null, restyleUntil: 0, said: false, hidden: false
  };
  if (!STY[J.style]) J.style = 'cool';
  J.vol = clamp(+J.vol || 0.8, 0, 1);
  var tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpL = new THREE.Vector3();

  function ensureCtx() {
    if (J.ctx || !AC) return J.ctx;
    try {
      J.ctx = new AC({ latencyHint: HR.lowPower ? 'playback' : 'interactive' });
    } catch (e) { try { J.ctx = new AC(); } catch (e2) { fail('ctx', e2); return null; } }
    try { J.E = makeEngine(J.ctx, { style: J.style, low: !!HR.lowPower }); }
    catch (err) { fail('engine', err); J.E = null; }
    if (J.ctx.state === 'running' && !J.playing) J.ctx.suspend().catch(function () {});
    return J.ctx;
  }
  function unlock() {
    if (!HR.state.started) return;
    J.unlocked = true;
    if (J.wantStart) { J.wantStart = false; doStart(); }
    else if (J.playing && J.ctx && J.ctx.state !== 'running' && !J.hidden) J.ctx.resume().catch(function () {});
  }
  function muted() { try { return !!(HR.audio && HR.audio.muted && HR.audio.muted()); } catch (e) { return false; } }
  function gone() { try { return !!(HR.ronnyeva && HR.ronnyeva.gone && HR.ronnyeva.gone()); } catch (e) { return false; } }
  var NOBODY = 'Ingen spelar längre.';

  function doStart() {
    if (!J.unlocked) { J.wantStart = true; J.playing = true; return; }
    if (!ensureCtx() || !J.E) return;
    clearTimeout(J.suspendT);
    var wasPlaying = !!(J.playing && J.E.tune && J.stopAt === 0);
    if (wasPlaying) { ensureTimer(); return; }
    J.playing = true; J.stopAt = 0;
    var go = function () {
      if (!J.playing) return;
      if (!wasPlaying || !J.E.tune) { J.E.styleId = J.style; startTransport(J.E, J.ctx.currentTime + 0.12); J.beatN = -1; }
      ensureTimer();
    };
    if (J.ctx.state !== 'running') J.ctx.resume().then(go, go); else go();
    HR.bus.emit('jazz:start', { style: J.style });
  }
  function doStop() {
    if (!J.playing) return;
    J.playing = false; J.wantStart = false;
    if (J.ctx) J.stopAt = J.ctx.currentTime;
    HR.bus.emit('jazz:stop', {});
    if (J.who !== null) { J.who = null; J.sec = null; HR.bus.emit('jazz:solo', { on: false, who: null }); }
  }
  function ensureTimer() { if (!J.timer) J.timer = setInterval(tick, HR.lowPower ? 60 : 40); }

  // var spelaren befinner sig -> mål för volym/rumsplacering
  function placeInfo() {
    var st = HR.state, W = HR.walk, pid = W && W.place ? W.place.id : null;
    if (st.mode === 'walk') return pid === 'ship' ? 'walk' : 'away';
    if (pid && pid !== 'ship') return 'away';
    if (HR.landing && HR.landing.current && st.mode !== 'flight') return 'away';
    return 'cockpit';
  }
  function brigWorld(out) {
    var b = HR.ship && HR.ship.brig;
    tmpL.set(b && isFinite(b.x) ? b.x : 1.7, (b && isFinite(b.y) ? b.y : 0) + 1.25, b && isFinite(b.z) ? b.z : -10.9);
    if (HR.walk && HR.walk.localToWorld) return HR.walk.localToWorld(tmpL, out);
    return out.copy(tmpL);
  }
  function doorOpen() { try { var b = HR.ship && HR.ship.brig; return b && typeof b.door === 'function' ? !!b.door() : true; } catch (e) { return true; } }

  function tick() {
    try {
      var E = J.E, ctx = J.ctx; if (!E || !ctx) return;
      var now = ctx.currentTime, wall = performance.now();
      // målgain
      var where = placeInfo(), tgt = 0, lp = 18000, px = 0, py = 0.25, pz = 1.6;
      if (J.playing && !muted() && !J.hidden) {
        var setv = 1; try { if (HR.settings && HR.settings.get) { var vm = HR.settings.get('volMusic'); if (typeof vm === 'number') setv = vm; } } catch (e) { /* ignorera */ }
        var base = J.vol * J.vol * setv;
        if (J.radio) { tgt = base * 0.62; lp = 2300; px = 0; py = 0.1; pz = -1.2; }
        else if (where === 'cockpit') { tgt = base * 0.5; lp = 3000; px = 0.25; py = 0.3; pz = 1.4; }
        else if (where === 'walk') {
          var cam = HR.camera; cam.updateMatrixWorld(); cam.matrixWorld.decompose(tmpA, tmpQ, tmpS);
          if (wall - J.srcSet < 1000) tmpB.copy(J.src); else brigWorld(tmpB);
          tmpB.sub(tmpA); var d = tmpB.length();
          tmpQ.invert ? tmpQ.invert() : tmpQ.inverse(); tmpB.applyQuaternion(tmpQ);
          if (d > 0.001) { px = tmpB.x / d; py = tmpB.y / d; pz = tmpB.z / d; } else { px = 0; py = 0; pz = -1; }
          var att = clamp(1.7 / (1 + d * 0.42), 0.05, 1), open = doorOpen();
          tgt = base * att * (open ? 1 : 0.62); lp = clamp(16000 / (1 + d * 0.35), 1800, 16000) * (open ? 1 : 0.3);
        }
      }
      if (now < J.restyleUntil) tgt = 0;
      var fadeTau = where === 'away' ? 0.6 : 0.25;
      if (Math.abs(tgt - J.fadeTarget) > 0.002) { E.fade.gain.setTargetAtTime(tgt, now, J.playing ? fadeTau : 0.35); J.fadeTarget = tgt; }
      if (Math.abs(lp - J.lpNow) > 40) { E.tone.frequency.setTargetAtTime(lp, now, 0.12); J.lpNow = lp; }
      if (Math.abs(px - J.pp[0]) + Math.abs(py - J.pp[1]) + Math.abs(pz - J.pp[2]) > 0.01) { setPanPos(E, px, py, pz, false); J.pp[0] = px; J.pp[1] = py; J.pp[2] = pz; }
      J.gainNow = tgt;
      // tyst en stund (annan plats, ljud av, volym 0): vila kontexten för att spara CPU; väck när det ska höras igen
      if (J.playing && !J.hidden) {
        if (tgt <= 0.0001) { if (!J.silentSince) J.silentSince = wall; else if (wall - J.silentSince > 2500 && ctx.state === 'running' && !J.susp) { J.susp = true; ctx.suspend().then(function () { J.susp = false; }, function () { J.susp = false; }); } }
        else { J.silentSince = 0; if (ctx.state === 'suspended' && J.unlocked) ctx.resume().catch(function () {}); }
      }
      // stoppad: töm kön efter uttoning och vila kontexten
      if (!J.playing) {
        if (J.stopAt && now - J.stopAt > 0.9) {
          E.q.length = 0; E.uiq.length = 0; E.tune = null; saxReset(E, now); J.stopAt = 0;
          clearInterval(J.timer); J.timer = null;
          clearTimeout(J.suspendT); J.suspendT = setTimeout(function () { if (!J.playing && J.ctx && J.ctx.state === 'running') J.ctx.suspend().catch(function () {}); }, 700);
        }
        return;
      }
      if (!E.tune) return;
      // utanför skeppet: håll klockan men vila CPU genom att fortsätta (kort framförhållning är billig); i bakgrundsflik: suspend
      var look = HR.lowPower ? 0.3 : 0.2;
      pump(E, now + look);
      // UI-händelser (slag, solo) i ljudets tid
      var uq = E.uiq, n = 0, outLat = (ctx.outputLatency || ctx.baseLatency || 0);
      while (n < uq.length && uq[n].t <= now - outLat) {
        var u = uq[n++];
        if (u.k === 'beat') { J.beatN++; HR.bus.emit('jazz:beat', { n: J.beatN, bar: Math.floor(J.beatN / 4) }); }
        else if (u.k === 'sec') {
          J.sec = u.type; var whoN = u.type === 'head' ? 'head' : u.who;
          if (whoN !== J.who) { J.who = whoN; HR.bus.emit('jazz:solo', { on: whoN === 'sax' && u.type !== 'end', who: whoN }); }
        }
      }
      if (n) uq.splice(0, n);
      if (uq.length > 400) uq.splice(0, uq.length - 400);
    } catch (err) { fail('tick', err); }
  }

  function setStyle(id) {
    if (!STY[id] || id === J.style) return J.style;
    J.style = id; HR.save.set('jazz.style', id);
    if (J.E && J.playing && J.E.tune && J.ctx) {
      var ctx = J.ctx, E = J.E;
      J.restyleUntil = ctx.currentTime + 0.45;
      E.fade.gain.cancelScheduledValues(ctx.currentTime); E.fade.gain.setTargetAtTime(0, ctx.currentTime, 0.08); J.fadeTarget = 0;
      setTimeout(function () {
        if (!J.playing || !J.E) return;
        E.styleId = J.style; startTransport(E, J.ctx.currentTime + 0.1); J.beatN = -1; J.restyleUntil = 0; J.fadeTarget = -1;
      }, 480);
    } else if (J.E) J.E.styleId = id;
    HR.bus.emit('jazz:style', { id: id });
    return J.style;
  }

  HR.jazz = {
    playing: function () { return J.playing; },
    start: function () { if (gone()) { if (HR.ui && HR.ui.toast) HR.ui.toast(NOBODY); return; } if (!J.on) { J.on = true; HR.save.set('jazz.on', true); } doStart(); },
    stop: function () { J.on = false; HR.save.set('jazz.on', false); doStop(); },
    toggle: function () { if (J.playing) HR.jazz.stop(); else HR.jazz.start(); return J.playing; },
    radio: function (on) { if (on != null) { J.radio = !!on; J.fadeTarget = -1; } return !!J.radio; },
    nobody: function () { return gone(); },
    styles: function () { return STYLE_IDS.map(function (id) { return { id: id, name: STY[id].name }; }); },
    style: function (id) { if (id != null) setStyle(String(id)); return J.style; },
    bpm: function () { return J.E && J.E.tune ? J.E.tune.bpm : Math.round((STY[J.style].bpm[0] + STY[J.style].bpm[1]) / 2); },
    beat: function () { return J.E && J.ctx && J.playing ? Math.max(0, engineBeat(J.E, J.ctx.currentTime)) : 0; },
    bar: function () { return Math.floor(HR.jazz.beat() / 4); },
    level: function () { return J.E && J.ctx && J.playing ? engineLevel(J.E, J.ctx.currentTime) : 0; },
    saxOn: function () { return HR.jazz.level() > 0.04; },
    setSource: function (v) { if (v && isFinite(v.x)) { J.src.set(v.x, v.y, v.z); J.srcSet = performance.now(); } else J.srcSet = -1e9; },
    volume: function (v) { if (v != null && isFinite(+v)) { J.vol = clamp(+v, 0, 1); HR.save.set('jazz.vol', J.vol); J.fadeTarget = -1; } return J.vol; },
    section: function () { return J.playing ? J.sec : null; },
    soloist: function () { return J.playing ? (J.who === 'head' ? 'sax' : J.who) : null; },
    _render: renderOffline,
    _stats: function () { var E = J.E; return { ctx: J.ctx && J.ctx.state, playing: J.playing, style: J.style, live: E ? E.live : 0, made: E ? E.made : 0, dropped: E ? E.dropped : 0, queue: E ? E.q.length : 0, gain: +J.gainNow.toFixed(3), where: placeInfo(), sec: J.sec, who: J.who, bpm: HR.jazz.bpm(), form: E && E.tune && E.tune.fid }; }
  };

  // ---------------------------------------------------------------- meny (av/på, stil, volym)
  var css = null;
  function addCss() {
    if (css) return; css = document.createElement('style');
    css.textContent = [
      '.jazz-box{display:flex;flex-direction:column;gap:12px;min-width:min(340px,82vw)}',
      '.jazz-row{display:flex;flex-wrap:wrap;gap:8px}',
      '.jazz-row .btn{min-height:44px;flex:1 1 140px}',
      '.jazz-row .btn.on{border-color:var(--accent,#7fd3ff);box-shadow:0 0 0 1px var(--accent,#7fd3ff) inset}',
      '.jazz-vol{display:flex;flex-direction:column;gap:4px}',
      '.jazz-vol input{width:100%;min-height:40px}',
      '.jazz-note{opacity:.75;font-size:.9em;line-height:1.35}'
    ].join('\n');
    document.head.appendChild(css);
  }
  function openMenu() {
    if (!HR.ui || !HR.ui.modal) return;
    addCss();
    HR.ui.modal({ title: 'Jazz ombord', build: function (body) {
      var el = HR.ui.el, help = HR.ui.help || function (x) { return x; };
      var box = el('div', { class: 'jazz-box' });
      var onBtn = el('button', { type: 'button', class: 'btn' });
      function paintOn() { if (gone() && !J.playing) { onBtn.textContent = NOBODY; onBtn.disabled = true; return; } onBtn.textContent = J.playing ? '■ Stäng av musiken' : '▶ Spela'; onBtn.classList.toggle('on', J.playing); }
      onBtn.addEventListener('click', function () { HR.jazz.toggle(); paintOn(); });
      paintOn(); help(onBtn, 'Startar eller stoppar jazzbandet ombord.');
      box.appendChild(el('div', { class: 'jazz-row' }, [onBtn]));
      box.appendChild(el('div', { class: 'jazz-note', text: 'Stil' }));
      var row = el('div', { class: 'jazz-row' }), btns = [];
      HR.jazz.styles().forEach(function (s) {
        var b = el('button', { type: 'button', class: 'btn' + (s.id === J.style ? ' on' : ''), text: s.name });
        b.addEventListener('click', function () { HR.jazz.style(s.id); if (!J.playing) HR.jazz.start(); paintOn(); btns.forEach(function (x) { x.b.classList.toggle('on', x.id === J.style); }); });
        help(b, 'Byter musikstil till ' + s.name.toLowerCase() + '.');
        btns.push({ b: b, id: s.id }); row.appendChild(b);
      });
      box.appendChild(row);
      var val = el('b', { class: 'mono', text: Math.round(J.vol * 100) + ' %' });
      var inp = el('input', { type: 'range', min: 0, max: 1, step: 0.01, 'aria-label': 'Volym för jazzen' }); inp.value = J.vol;
      inp.addEventListener('input', function () { HR.jazz.volume(+inp.value); val.textContent = Math.round(J.vol * 100) + ' %'; });
      var vb = el('label', { class: 'jazz-vol' }, [el('span', {}, [el('span', { text: 'Volym ' }), val]), inp]); help(vb, 'Hur högt bandet spelar.');
      box.appendChild(vb);
      if (gone()) box.appendChild(el('div', { class: 'jazz-note', text: 'Briggen är tom. Saxofonen ligger i sin låda på kojen.' }));
      box.appendChild(el('div', { class: 'jazz-note', text: (HR.isTouch ? '' : 'Tangent N slår av och på. ') + 'Musiken hörs bäst nära briggen längst bak i cockpit, och tystnar när du lämnar skeppet.' }));
      body.appendChild(box);
    } });
  }
  var menuDone = false;
  function tryMenu() {
    if (menuDone || !HR.menu || typeof HR.menu.add !== 'function') return;
    menuDone = true;
    try { HR.menu.add({ id: 'jazz', label: 'Jazz ombord', icon: '♪', sub: HR.isTouch ? 'Bandet i briggen' : 'Bandet i briggen · tangent N', help: 'Slå på eller av jazzbandet, välj stil och volym.' + (HR.isTouch ? '' : ' Tangent N.'), onClick: openMenu }); }
    catch (e) { fail('menu', e); }
  }
  function onKey(ev) {
    if (ev.code !== 'KeyN' || ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    var t = ev.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (!HR.state.started || HR.state.modal) return;
    try { if (HR.dialog && HR.dialog.isOpen && HR.dialog.isOpen()) return; } catch (e) { /* ignorera */ }
    unlock();
    if (gone() && !J.playing) { if (HR.ui && HR.ui.toast) HR.ui.toast('Jazz ombord: ' + NOBODY.toLowerCase()); return; }
    HR.jazz.toggle();
    if (HR.ui && HR.ui.toast) HR.ui.toast(J.playing ? 'Jazz ombord: på (' + STY[J.style].name + ')' : 'Jazz ombord: av');
  }

  HR.register({
    id: 'jazz',
    init: function () {
      tryMenu();
      HR.bus.on('ready', tryMenu);
      HR.bus.on('start', function () { tryMenu(); J.lastWall = performance.now(); });
      var gest = function () { unlock(); };
      ['pointerdown', 'keydown', 'touchend', 'click'].forEach(function (ev) { window.addEventListener(ev, gest, true); });
      window.addEventListener('keydown', onKey);
      document.addEventListener('visibilitychange', function () {
        J.hidden = !!document.hidden;
        if (!J.ctx) return;
        if (J.hidden) J.ctx.suspend().catch(function () {});
        else if (J.playing && J.unlocked) J.ctx.resume().catch(function () {});
      });
    },
    update: function () {
      if (!HR.state.started) return;
      // autostart: ~10 s ombord (cockpit eller gående i skeppet), en gång per session
      var wall = performance.now(), dt = Math.min(0.25, (wall - (J.lastWall || wall)) / 1000); J.lastWall = wall;
      if (J.auto || !J.on || gone()) return;
      var w = placeInfo();
      if (w === 'away') return;
      J.shipT += dt;
      if (J.shipT >= 10) {
        J.auto = true;
        if (!J.playing) {
          if (!J.said) { J.said = true; HR.say('Hör du? Vår fripassagerare i briggen har stämt saxofonen. ' + (HR.isTouch ? 'Menyn → Jazz ombord styr musiken.' : 'N slår av och på, mer i menyn under Jazz ombord.'), { tone: 'ok', key: 'jazz:intro' }); }
          doStart();
        }
      }
    }
  });
})();
