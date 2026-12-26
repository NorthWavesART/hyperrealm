/* Hyperrealm — audio2.js  (modul-id 'audio2')  →  window.HR.audio2
   Procedurellt ljud för allt som hör till gå-/byggläget (inga filer). Kompletterar audio.js, som äger
   rymdens bädd, motorn, mottagaren och blippar för paneler/ADA.

   Signalväg (egen AudioContext, skapas vid första användargesten efter 'start'; audio.js exponerar
   inte sin kontext. HR.audio.muted() följs: tyst + vilande när ljudet är av):
       platsbäddar -> amb ┐
       fotsteg (luft | tunn | vakuum) ┤
       verktyg, UI, möten -> fx ┴-> master -> kompressor -> out (mute/dölj) -> högtalare

   1. Bäddar per plats med mjuk övertoning på 'place:enter'/'place:exit': skeppet, skrovet (bara din
      andning i dräkten och dova stötar genom skrovet), Port Asfalt (regn, trafik, neon, sorl, musik ur
      baren nära dess dörr), Knutpunkten, ytor per kroppstyp, främmande världar per id, tefatet.
      Högst två bäddar lever samtidigt (den nya + den som tonar ut); en tystnad bädd rivs helt.
   2. Fotsteg på 'step' {surface, run}. Har inget 'step' kommit inom 2 s när man går skapas egna ur
      HR.walk (huvudgungningen), så att ljudet fungerar ensamt. Luftlösa platser: bara stomljud.
   3. Verktyg: plasmaklingan ('tools:hum', 'tools:duel'), gruvlaser/svets (strålen avläses genom att
      HR.fx.beam/HR.fx.sparks lindas in), skannerns ping ('tools:scan'), jetpacken ('tools:jet').
   4. UI: 'ui' {kind}, dialogens blippar, bygge klart, ny enhet, rykte upp/ned, uppdrag klart.
   5. Möten (HR.encounters.phase()): inflygningsdrön, dragstråle; landning/start/dockning
      ('transition', 'landing:land', 'landing:takeoff').

   HR.audio2 = { setVolume(group 'amb'|'music'|'fx'|'master', v 0..1), volume(group),
                 _state(), _offline(spec) -> Promise<{peak, rms, peakDb, rmsDb}> }
   Volym läses också ur HR.settings.get('volFx' | 'volAmb' | 'volMusic' | 'volMaster') och 'settings'.  */
(function () {
  'use strict';
  var HR = window.HR;
  var AC = window.AudioContext || window.webkitAudioContext;
  var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;

  var E = null;                                   // levande motor
  var MAX_VOICES = 40, LOOK = 0.3, TICK_MS = 60, FADE = 1.6;
  var vol = { amb: 1, fx: 1, master: 1 };            // 0..1 som reglaget; förstärkningen = v² (som settings.js)
  var timer = null, failed = false;
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

  // ====================================================================== motor
  function mkEngine(ctx, offline) {
    var e = { ctx: ctx, offline: !!offline, voices: 0, live: 0, beds: [], cur: null, made: 0 };
    e.out = ctx.createGain(); e.out.gain.value = 1;
    e.comp = ctx.createDynamicsCompressor();
    e.comp.threshold.value = -18; e.comp.knee.value = 10; e.comp.ratio.value = 4; e.comp.attack.value = 0.008; e.comp.release.value = 0.25;
    e.master = ctx.createGain(); e.master.gain.value = 0.8 * vol.master * vol.master;
    e.master.connect(e.comp); e.comp.connect(e.out); e.out.connect(ctx.destination);
    e.amb = ctx.createGain(); e.amb.gain.value = 0.85 * vol.amb * vol.amb; e.amb.connect(e.master);
    e.fx = ctx.createGain(); e.fx.gain.value = 0.9 * vol.fx * vol.fx; e.fx.connect(e.master);
    // fotstegens tre vägar: luft (rakt), tunn luft (Mars), vakuum (bara stomljud genom kängan och dräkten)
    e.stepAir = ctx.createGain(); e.stepAir.gain.value = 1; e.stepAir.connect(e.fx);
    e.stepThin = ctx.createBiquadFilter(); e.stepThin.type = 'lowpass'; e.stepThin.frequency.value = 2200; e.stepThin.Q.value = 0; e.stepThin.connect(e.fx);
    e.stepVac = ctx.createBiquadFilter(); e.stepVac.type = 'lowpass'; e.stepVac.frequency.value = 420; e.stepVac.Q.value = 0; e.stepVac.connect(e.fx);
    // brusbuffertar: skapas en gång, återanvänds av allt
    var sr = ctx.sampleRate, n = Math.floor(sr * 2.5), i, seed = 12345;
    function r() { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    var w = ctx.createBuffer(1, n, sr), p = ctx.createBuffer(1, n, sr), b = ctx.createBuffer(1, n, sr);
    var dw = w.getChannelData(0), dp = p.getChannelData(0), db = b.getChannelData(0);
    var b0 = 0, b1 = 0, b2 = 0, br = 0;
    for (i = 0; i < n; i++) {
      var x = r() * 2 - 1; dw[i] = x;
      b0 = 0.99765 * b0 + x * 0.099046; b1 = 0.963 * b1 + x * 0.2965164; b2 = 0.57 * b2 + x * 1.0526913;
      dp[i] = (b0 + b1 + b2 + x * 0.1848) * 0.2;
      br = (br + 0.02 * x) / 1.02; db[i] = br * 3.5;
    }
    // mjuk skarv i loopen
    var fade = Math.floor(sr * 0.05);
    [dw, dp, db].forEach(function (d) { for (var k = 0; k < fade; k++) { var a = k / fade; d[k] = d[k] * a + d[n - fade + k] * (1 - a); } });
    e.buf = { white: w, pink: p, brown: b };
    return e;
  }
  function now(e) { return e.ctx.currentTime; }
  /* mjuk måländring som hoppar över oförändrade mål */
  function sp(e, param, v, tau) {
    if (!isFinite(v)) return;
    if (param._a2 !== undefined && Math.abs(param._a2 - v) < 1e-4) return;
    param._a2 = v;
    if (e.offline) param.setValueAtTime(v, 0); else param.setTargetAtTime(v, e.ctx.currentTime, tau || 0.1);
  }

  // ---------- engångsljud ----------
  /* o: { f, f2?, glide?, t?, a?, hold?, d?, vol?, type?, det?, dest?, filt:[type,f,q,f2?]? } */
  function tone(e, o) {
    if (!e || e.voices >= (e.offline ? 4000 : MAX_VOICES)) return;
    var c = e.ctx, t = o.t == null ? c.currentTime + 0.01 : o.t, a = o.a == null ? 0.004 : o.a, hold = o.hold || 0, d = o.d == null ? 0.1 : o.d;
    var os = c.createOscillator(), g = c.createGain(), fl = null, end = t + a + hold + d * 6 + 0.05;
    os.type = o.type || 'sine';
    os.frequency.setValueAtTime(Math.max(1, o.f), t);
    if (o.f2) os.frequency.exponentialRampToValueAtTime(Math.max(1, o.f2), t + (o.glide || (a + hold + d * 2)));
    if (o.det) os.detune.value = o.det;
    g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.vol == null ? 0.05 : o.vol, t + a); g.gain.setTargetAtTime(0, t + a + hold, d);
    if (o.filt) {
      fl = c.createBiquadFilter(); fl.type = o.filt[0]; fl.frequency.setValueAtTime(o.filt[1], t); fl.Q.value = o.filt[2] == null ? 0.7 : o.filt[2];
      if (o.filt[3]) fl.frequency.exponentialRampToValueAtTime(o.filt[3], t + a + hold + d * 2);
      os.connect(fl); fl.connect(g);
    } else os.connect(g);
    g.connect(o.dest || e.fx);
    e.voices++; e.live += fl ? 3 : 2; e.made++;
    os.onended = function () { e.voices--; e.live -= fl ? 3 : 2; try { os.disconnect(); g.disconnect(); if (fl) fl.disconnect(); } catch (x) {} };
    os.start(t); os.stop(end);
  }
  /* o: { buf?, type?, f, f2?, glide?, q?, t?, a?, hold?, d?, vol?, dest?, rate? } */
  function nz(e, o) {
    if (!e || e.voices >= (e.offline ? 4000 : MAX_VOICES)) return;
    var c = e.ctx, t = o.t == null ? c.currentTime + 0.01 : o.t, a = o.a == null ? 0.003 : o.a, hold = o.hold || 0, d = o.d == null ? 0.08 : o.d;
    var s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = e.buf[o.buf || 'white']; s.loop = true; if (o.rate) s.playbackRate.value = o.rate;
    fl.type = o.type || 'bandpass'; fl.Q.value = o.q == null ? 1 : o.q; fl.frequency.value = o.f; fl.frequency.setValueAtTime(o.f, t);
    if (o.f2) fl.frequency.exponentialRampToValueAtTime(o.f2, t + (o.glide || (a + hold + d * 2)));
    g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.vol == null ? 0.05 : o.vol, t + a); g.gain.setTargetAtTime(0, t + a + hold, d);
    s.connect(fl); fl.connect(g); g.connect(o.dest || e.fx);
    e.voices++; e.live += 3; e.made++;
    s.onended = function () { e.voices--; e.live -= 3; try { s.disconnect(); fl.disconnect(); g.disconnect(); } catch (x) {} };
    s.start(t, Math.random() * 2); s.stop(t + a + hold + d * 6 + 0.05);
  }

  // ---------- långlivade nodgrupper (bäddar, loopar) ----------
  var GP = {
    add: function (n) { this.nodes.push(n); this.e.live++; return n; },
    g: function (v, dest) { var n = this.add(this.e.ctx.createGain()); n.gain.value = v; if (dest) n.connect(dest); return n; },
    f: function (type, f, q, dest) { var n = this.add(this.e.ctx.createBiquadFilter()); n.type = type; n.frequency.value = f; n.Q.value = q == null ? 0.7 : q; n.connect(dest || this.out); return n; },
    o: function (type, f, v, dest, det) {
      var o = this.add(this.e.ctx.createOscillator()); o.type = type; o.frequency.value = f; if (det) o.detune.value = det;
      var g = this.g(v, dest || this.out); o.connect(g); o.start(); this.srcs.push(o); return { o: o, g: g };
    },
    n: function (buf, type, f, q, v, dest, rate) {
      var s = this.add(this.e.ctx.createBufferSource()); s.buffer = this.e.buf[buf]; s.loop = true; if (rate) s.playbackRate.value = rate;
      var fl = this.f(type, f, q, null), g = this.g(v, dest || this.out);
      fl.disconnect(); fl.connect(g); s.connect(fl); s.start(0, Math.random() * 2); this.srcs.push(s); return { s: s, f: fl, g: g };
    },
    lfo: function (f, depth, param, type) { var o = this.add(this.e.ctx.createOscillator()); o.type = type || 'sine'; o.frequency.value = f; var g = this.g(depth); o.connect(g); g.connect(param); o.start(); this.srcs.push(o); return o; },
    kill: function () {
      if (this.dead) return; this.dead = true;
      for (var i = 0; i < this.srcs.length; i++) { try { this.srcs[i].stop(); } catch (x) {} }
      for (i = 0; i < this.nodes.length; i++) { try { this.nodes[i].disconnect(); } catch (x) {} }
      this.e.live -= this.nodes.length; this.nodes.length = 0; this.srcs.length = 0;
    }
  };
  function newGroup(e, dest, v) { var G = Object.create(GP); G.e = e; G.nodes = []; G.srcs = []; G.t = {}; G.st = {}; G.dead = false; G.out = G.g(v == null ? 1 : v); G.out.connect(dest); return G; }
  /* återkommande händelse inom schemaläggarens fönster */
  function every(b, key, t0, until, g0, g1, fn) {
    if (b.t[key] == null) b.t[key] = t0 + Math.random() * g1 * 0.6;
    var n = 0;
    while (b.t[key] < until && n++ < 24) { var t = Math.max(b.t[key], t0 + 0.01); var gap = fn(t); b.t[key] = t + (gap != null ? gap : rnd(g0, g1)); }
  }

  // ====================================================================== platsbäddar
  function suitLayers(b, o) {
    o = o || {};
    b.n('pink', 'lowpass', 320, 0.7, 0.028);                             // dräktens fläkt
    b.o('sine', 117, 0.004);
    var bf = b.f('bandpass', 900, 0.9), bg = b.g(0, b.out); bf.disconnect(); bf.connect(bg);
    var s = b.add(b.e.ctx.createBufferSource()); s.buffer = b.e.buf.pink; s.loop = true; s.connect(bf); s.start(0, Math.random()); b.srcs.push(s);
    b.st.breathG = bg; b.st.breathF = bf; b.st.exert = 0; b.st.vol = o.breath == null ? 1 : o.breath;
  }
  function suitEv(e, b, t0, until) {
    every(b, 'br', t0, until, 3, 4, function (t) {
      var x = b.st.exert, cyc = 4.3 - 2.1 * x, v = (0.05 + 0.05 * x) * b.st.vol, G = b.st.breathG.gain, F = b.st.breathF.frequency;
      var inD = cyc * 0.36, exAt = t + inD + cyc * 0.06, exD = cyc * 0.4;
      G.setTargetAtTime(v * 0.8, t, inD * 0.35); F.setTargetAtTime(1300, t, 0.3);
      G.setTargetAtTime(0.0005, t + inD, 0.12);
      G.setTargetAtTime(v, exAt, 0.15); F.setTargetAtTime(650, exAt, 0.2);
      G.setTargetAtTime(0.0005, exAt + exD * 0.55, exD * 0.3);
      return cyc;
    });
  }
  function suitUpd(e, b, dt) {
    var W = HR.walk, hs = W && W.vel ? Math.hypot(W.vel.x, W.vel.z) : 0, jet = !!(J.on);
    var want = clamp((hs - 3) / 4, 0, 1); if (jet) want = 1;
    b.st.exert += (want - b.st.exert) * Math.min(1, dt * (want > b.st.exert ? 0.6 : 0.15));
  }
  function windLayers(b, v, f, deep) {
    var w = b.n('pink', 'bandpass', f, 0.55, v);
    b.lfo(0.07, f * 0.35, w.f.frequency); b.lfo(0.11, v * 0.45, w.g.gain);
    if (deep) { var r = b.n('brown', 'lowpass', 160, 0.7, deep); b.lfo(0.043, deep * 0.5, r.g.gain); }
    return w;
  }
  function gustEv(b, t0, until, v, f) {
    every(b, 'gust', t0, until, 7, 18, function (t) { nz(b.e, { buf: 'pink', f: f, f2: f * 2.2, glide: 1.6, q: 0.7, t: t, a: 1.2, hold: 0.6, d: 0.9, vol: v, dest: b.out }); });
  }
  function crowdLayers(b, v) {
    var a = b.n('pink', 'bandpass', 480, 1.3, v), c = b.n('pink', 'bandpass', 1350, 1.6, v * 0.55, null, 0.9);
    b.lfo(2.3, v * 0.5, a.g.gain); b.lfo(3.4, v * 0.3, c.g.gain); b.lfo(0.21, 140, a.f.frequency);
  }
  function creak(e, b, t, v) {
    tone(e, { type: 'triangle', f: rnd(48, 62), f2: rnd(64, 80), glide: 0.9, t: t, a: 0.25, hold: rnd(0.2, 0.5), d: 0.18, vol: v * 0.8, filt: ['bandpass', rnd(500, 800), 2.5], dest: b.out });
  }
  function thud(e, b, t, v, f) { tone(e, { f: f || 62, f2: (f || 62) * 0.6, glide: 0.2, t: t, a: 0.006, d: 0.09, vol: v, filt: ['lowpass', 220, 0.7], dest: b.out }); }

  var BEDS = {
    ship: {
      /* runda 5: inga fasta toner längre (55 Hz-brummet och 520 Hz-bandpasset lät som ett ihållande "ehhhh").
         Nu: livsuppehållets mjuka andning i rosa/brunt brus, filtren vandrar långsamt, ingen resonans. */
      build: function (e, b) {
        var r = b.n('brown', 'lowpass', 140, 0.4, 0.042); b.lfo(0.037, 0.018, r.g.gain); b.lfo(0.019, 35, r.f.frequency);
        var v = b.n('pink', 'lowpass', 480, 0.3, 0.013, null, 0.93); b.lfo(0.021, 180, v.f.frequency); b.lfo(0.053, 0.0065, v.g.gain);
        b.n('white', 'highpass', 4500, 0.4, 0.0015);
        b.st.chat = 0;
      },
      ev: function (e, b, t0, until) {
        every(b, 'creak', t0, until, 7, 18, function (t) { creak(e, b, t, 0.016); });
        every(b, 'tick', t0, until, 4, 11, function (t) { tone(e, { f: rnd(1500, 2400), t: t, d: 0.02, vol: 0.008, dest: b.out }); });
        every(b, 'chat', t0, until, 3, 8, function (t) {
          var k = b.st.chat; if (k < 0.05) return;
          tone(e, { type: 'square', f: 1450, t: t, d: 0.015, vol: 0.012 * k, filt: ['bandpass', 1600, 2], dest: b.out });
          var n = 3 + Math.floor(Math.random() * 6), tt = t + 0.06;
          for (var i = 0; i < n; i++) { var dd = rnd(0.05, 0.13); nz(e, { f: rnd(900, 2100), q: 3, t: tt, a: 0.012, hold: dd, d: 0.02, vol: 0.05 * k, dest: b.out }); tt += dd + rnd(0.03, 0.1); }
          nz(e, { type: 'highpass', f: 2500, t: tt, a: 0.005, hold: 0.06, d: 0.02, vol: 0.02 * k, dest: b.out });
        });
      },
      upd: function (e, b) {
        var W = HR.walk, d = W && W.pos ? Math.hypot(W.pos.x - 0, W.pos.z + 12.5) : 99;
        b.st.chat = clamp(1 - (d - 2.5) / 6, 0, 1);
      }
    },
    hull: {                                                           // vakuum: ingen luft, bara stomljud och din andning
      build: function (e, b) { suitLayers(b); },
      ev: function (e, b, t0, until) {
        suitEv(e, b, t0, until);
        every(b, 'thump', t0, until, 6, 16, function (t) { thud(e, b, t, 0.05, rnd(48, 70)); });
        every(b, 'servo', t0, until, 12, 30, function (t) { tone(e, { type: 'triangle', f: 380, f2: 520, glide: 0.18, t: t, a: 0.02, hold: 0.12, d: 0.04, vol: 0.004, filt: ['lowpass', 900, 0.7], dest: b.out }); });
      },
      upd: suitUpd
    },
    suit: {                                                           // luftlös yta
      build: function (e, b) { suitLayers(b); },
      ev: function (e, b, t0, until) { suitEv(e, b, t0, until); },
      upd: suitUpd
    },
    icemoon: {
      build: function (e, b) { suitLayers(b); },
      ev: function (e, b, t0, until) {
        suitEv(e, b, t0, until);
        every(b, 'ice', t0, until, 5, 14, function (t) {                 // isen knakar, hörs genom kängorna
          tone(e, { f: rnd(70, 110), f2: rnd(38, 55), glide: rnd(0.6, 1.4), t: t, a: 0.05, hold: 0.3, d: 0.3, vol: 0.05, filt: ['lowpass', 260, 2], dest: b.out });
          if (Math.random() < 0.5) tone(e, { f: rnd(500, 900), f2: 200, glide: 0.1, t: t + rnd(0.05, 0.3), d: 0.03, vol: 0.006, filt: ['lowpass', 900, 1], dest: b.out });
        });
        every(b, 'geyser', t0, until, 18, 40, function (t) {             // gejser långt bort: muller och sus genom marken
          nz(e, { buf: 'brown', type: 'lowpass', f: 220, f2: 500, glide: 2, q: 0.8, t: t, a: 1.5, hold: 1.8, d: 1.4, vol: 0.07, dest: b.out });
          nz(e, { buf: 'pink', type: 'bandpass', f: 650, q: 0.6, t: t + 0.4, a: 1.6, hold: 1.4, d: 1.2, vol: 0.012, dest: b.out });
        });
      },
      upd: suitUpd
    },
    mars: {                                                           // tunn luft: tyst, ljus vind
      build: function (e, b) { windLayers(b, 0.022, 380); b.n('pink', 'lowpass', 300, 0.7, 0.009); },
      ev: function (e, b, t0, until) { gustEv(b, t0, until, 0.012, 450); }
    },
    titan: {
      build: function (e, b) { windLayers(b, 0.035, 220, 0.06); },
      ev: function (e, b, t0, until) { gustEv(b, t0, until, 0.02, 260); }
    },
    wind: {
      build: function (e, b) { windLayers(b, 0.04, 480, 0.03); },
      ev: function (e, b, t0, until) { gustEv(b, t0, until, 0.022, 500); }
    },
    icewind: {
      build: function (e, b) { windLayers(b, 0.035, 650, 0.02); },
      ev: function (e, b, t0, until) {
        gustEv(b, t0, until, 0.02, 700);
        every(b, 'ice', t0, until, 6, 15, function (t) { tone(e, { f: rnd(90, 140), f2: 50, glide: 1, t: t, a: 0.05, hold: 0.2, d: 0.3, vol: 0.03, filt: ['lowpass', 300, 2], dest: b.out }); });
      }
    },
    coast: {
      build: function (e, b) {
        var w = b.n('brown', 'lowpass', 520, 0.7, 0.07); b.lfo(0.085, 0.055, w.g.gain);
        var s = b.n('white', 'highpass', 2800, 0.5, 0.008); b.lfo(0.085, 0.006, s.g.gain);
        windLayers(b, 0.018, 600);
      },
    },
    volcanic: {
      build: function (e, b) { var r = b.n('brown', 'lowpass', 75, 0.8, 0.16); b.lfo(0.05, 0.06, r.g.gain); windLayers(b, 0.025, 380); },
      ev: function (e, b, t0, until) {
        every(b, 'pop', t0, until, 0.4, 2.5, function (t) { nz(e, { f: rnd(500, 1400), q: 4, t: t, d: 0.03, vol: rnd(0.008, 0.02), dest: b.out }); });
        every(b, 'rumble', t0, until, 12, 30, function (t) { nz(e, { buf: 'brown', type: 'lowpass', f: 120, q: 0.9, t: t, a: 0.8, hold: 1.2, d: 1.2, vol: 0.1, dest: b.out }); });
      }
    },
    gas: {                                                            // molnplattform: djup vind, plattformen knakar
      build: function (e, b) { windLayers(b, 0.05, 260, 0.1); var h = b.n('pink', 'bandpass', 900, 2, 0.006); b.lfo(0.09, 300, h.f.frequency); },
      ev: function (e, b, t0, until) {
        gustEv(b, t0, until, 0.035, 220);
        every(b, 'creak', t0, until, 6, 14, function (t) { creak(e, b, t, 0.02); });
        every(b, 'thunder', t0, until, 15, 35, function (t) { nz(e, { buf: 'brown', type: 'lowpass', f: 300, f2: 80, glide: 3, q: 0.7, t: t, a: 0.08, hold: 0.5, d: 1.4, vol: 0.13, dest: b.out }); });
      }
    },
    asfalt: {
      build: function (e, b) {
        b.n('white', 'highpass', 2600, 0.5, 0.026);                          // regn
        var pt = b.n('pink', 'bandpass', 1500, 0.8, 0.03); b.lfo(0.17, 0.01, pt.g.gain);
        var tr = b.n('brown', 'lowpass', 150, 0.7, 0.11); b.lfo(0.05, 0.04, tr.g.gain);     // trafik
        var nb = b.f('bandpass', 200, 2.5); var neon = b.o('square', 100, 0.006, nb); b.lfo(0.31, 0.002, neon.g.gain);
        crowdLayers(b, 0.016);
        b.st.mus = b.g(0); var mlp = b.f('lowpass', 520, 0.9); b.st.mus.connect(mlp);       // musik ur baren, dämpad genom väggen
        b.st.beat = 0; b.st.musLvl = 0;
        var door = null, pl = HR.places && HR.places.get && HR.places.get('port-asfalt');
        try { (pl && pl.interact || []).forEach(function (it) { if (it.id === 'bar-door' && it.position) door = { x: it.position.x, z: it.position.z }; }); } catch (x) {}
        b.st.door = door || { x: 41.6, z: 0 };
      },
      ev: function (e, b, t0, until) {
        every(b, 'drip', t0, until, 0.08, 0.3, function (t) { tone(e, { f: rnd(1700, 4300), t: t, d: 0.018, vol: rnd(0.004, 0.012), dest: b.out }); });
        every(b, 'pass', t0, until, 10, 26, function (t) { nz(e, { buf: 'pink', f: 260, f2: 700, glide: 2.2, q: 1.2, t: t, a: 2, hold: 0.3, d: 1, vol: 0.03, dest: b.out }); });
        every(b, 'zzt', t0, until, 9, 25, function (t) { nz(e, { type: 'highpass', f: 3200, t: t, a: 0.002, hold: rnd(0.04, 0.15), d: 0.01, vol: 0.006, dest: b.out }); });
        var BEAT = 60 / 92, BASS = [55, 55, 43.65, 43.65, 65.41, 65.41, 49, 49], CH = [[220, 261.6, 329.6], [174.6, 220, 261.6], [196, 261.6, 329.6], [196, 246.9, 293.7]];
        if (b.st.musLvl < 0.01) { b.t.beat = null; return; }
        every(b, 'beat', t0, until, BEAT, BEAT, function (t) {
          var i = b.st.beat++, bar = Math.floor(i / 4) % 8, m = b.st.mus;
          if (i % 2 === 0) tone(e, { f: 95, f2: 45, glide: 0.1, t: t, d: 0.07, vol: 0.32, dest: m });
          else nz(e, { f: 1900, q: 0.8, t: t, d: 0.05, vol: 0.12, dest: m });
          tone(e, { type: 'sawtooth', f: BASS[bar], t: t, a: 0.01, hold: BEAT * 0.5, d: 0.08, vol: 0.12, dest: m });
          if (i % 2 === 1) { var ch = CH[Math.floor(bar / 2) % 4]; for (var k = 0; k < 3; k++) tone(e, { type: 'triangle', f: ch[k], t: t + BEAT * 0.5, a: 0.01, hold: 0.08, d: 0.1, vol: 0.05, dest: m }); }
          return BEAT;
        });
      },
      upd: function (e, b) {
        var W = HR.walk, d = W && W.pos ? Math.hypot(W.pos.x - b.st.door.x, W.pos.z - b.st.door.z) : 99, k = clamp(1 - (d - 2) / 22, 0, 1);
        b.st.musLvl = k * k; sp(e, b.st.mus.gain, b.st.musLvl * 0.55, 0.4);
      }
    },
    station: {
      build: function (e, b) {
        b.o('sine', 60, 0.05); b.o('sine', 120, 0.022); b.o('sine', 180, 0.007);
        var v = b.n('pink', 'bandpass', 620, 0.6, 0.035); b.lfo(0.09, 0.01, v.g.gain);
        crowdLayers(b, 0.03);
      },
      ev: function (e, b, t0, until) {
        every(b, 'click', t0, until, 0.15, 0.7, function (t) { nz(e, { f: rnd(2000, 3200), q: 2, t: t, d: 0.012, vol: rnd(0.003, 0.008), dest: b.out }); });
        every(b, 'pa', t0, until, 26, 50, function (t) {
          var N = [784, 987.8, 1174.7]; for (var i = 0; i < 3; i++) { tone(e, { f: N[i], t: t + i * 0.32, d: 0.45, vol: 0.022, dest: b.out }); tone(e, { f: N[i] * 2, t: t + i * 0.32, d: 0.15, vol: 0.004, dest: b.out }); }
          var tt = t + 1.4, n = 10 + Math.floor(Math.random() * 10);                    // utrop, oläsligt i ekot
          for (var k = 0; k < n; k++) { var dd = rnd(0.08, 0.2); nz(e, { f: rnd(550, 1100), q: 2.5, t: tt, a: 0.02, hold: dd, d: 0.04, vol: 0.03, dest: b.out }); tt += dd + (k % 5 === 4 ? 0.35 : rnd(0.03, 0.09)); }
        });
      }
    },
    saucer: {                                                         // ren sinuston, ingenting annat
      build: function (e, b) { b.o('sine', 216, 0.05); b.o('sine', 216.5, 0.035); b.o('sine', 648, 0.004); }
    },
    room: { build: function (e, b) { b.n('pink', 'lowpass', 300, 0.7, 0.02); } },
    // ---- främmande världar
    'world:samlarna': {
      build: function (e, b) {
        var w = b.n('brown', 'lowpass', 420, 0.7, 0.06); b.lfo(0.075, 0.045, w.g.gain);
        var lp = b.f('lowpass', 650, 0.7); b.o('triangle', 110, 0.016, lp); b.o('triangle', 164.8, 0.011, lp, 4); b.o('sine', 220, 0.008, lp, -3);
      }
    },
    'world:pulsvaktarna': {
      build: function (e, b) { b.o('sine', 98, 0.03); b.o('sine', 146.8, 0.01); },
      ev: function (e, b, t0, until) {
        every(b, 'p', t0, until, 0.714, 0.714, function (t) { tone(e, { f: 880, t: t, d: 0.025, vol: 0.012, dest: b.out }); thud(e, b, t, 0.03, 60); return 0.714; });
      }
    },
    'world:kvillrarna': {
      build: function (e, b) { b.o('sine', 41.2, 0.06); var w = b.n('brown', 'lowpass', 200, 0.7, 0.04); b.lfo(0.05, 0.02, w.g.gain); },
      ev: function (e, b, t0, until) {
        every(b, 'song', t0, until, 5, 12, function (t) {
          var f = rnd(260, 360); tone(e, { f: f, f2: f * rnd(1.4, 1.9), glide: 1.4, t: t, a: 0.4, hold: 0.9, d: 0.4, vol: 0.02, filt: ['lowpass', 1200, 0.7], dest: b.out });
          tone(e, { f: f * 1.6, f2: f * 0.9, glide: 1.2, t: t + 1.6, a: 0.3, hold: 0.6, d: 0.5, vol: 0.014, filt: ['lowpass', 1200, 0.7], dest: b.out });
        });
      }
    },
    'world:raknarna': {
      build: function (e, b) { var lp = b.f('lowpass', 220, 0.8); b.o('square', 50, 0.03, lp); b.o('sine', 100, 0.015); },
      ev: function (e, b, t0, until) {
        var S = [1046.5, 1568, 2093, 2637, 3136];
        every(b, 'd', t0, until, 0.15, 1.1, function (t) { var n = 1 + Math.floor(Math.random() * 4); for (var i = 0; i < n; i++) tone(e, { type: 'square', f: pick(S), t: t + i * 0.06, d: 0.01, vol: 0.004, dest: b.out }); });
      }
    },
    'world:sistaljusfolket': {
      build: function (e, b) { var lp = b.f('lowpass', 260, 0.8); b.o('sawtooth', 55, 0.03, lp); b.o('sine', 82.4, 0.018); b.o('sine', 65.4, 0.012); },
      ev: function (e, b, t0, until) { every(b, 'fire', t0, until, 0.03, 0.25, function (t) { nz(e, { f: rnd(1400, 4200), q: 3, t: t, d: 0.004, vol: rnd(0.006, 0.026), dest: b.out }); }); }
    },
    'world:gryningsvavarna': {
      build: function (e, b) { var p = b.o('sine', 220, 0.012); b.o('sine', 330, 0.009, null, 3); b.lfo(0.4, 0.005, p.g.gain); },
      ev: function (e, b, t0, until) {
        var P = [1318.5, 1568, 1760, 2093, 2349.3];
        every(b, 'c', t0, until, 0.6, 2, function (t) { tone(e, { f: pick(P), t: t, d: 0.5, vol: 0.008, dest: b.out }); });
      }
    },
    'world:greys': {                                                  // kuslig kör: sågtänder genom formantfilter (”aah”), kluster
      build: function (e, b) {
        var pre = b.g(1, null), f1 = b.f('bandpass', 720, 6), f2 = b.f('bandpass', 1150, 7), f3 = b.f('bandpass', 2500, 9);
        pre.connect(f1); pre.connect(f2); pre.connect(f3);
        var N = [146.8, 155.6, 220, 233.1, 293.7];
        for (var i = 0; i < N.length; i++) { var o = b.o('sawtooth', N[i], 0.018, pre, (i % 2 ? 6 : -6)); b.lfo(0.07 + i * 0.023, 9, o.o.detune); }
        b.lfo(0.11, 90, f1.frequency);
        b.o('sine', 73.4, 0.02);
      }
    },
    'world:mantis': {                                                 // kvitter och surr
      build: function (e, b) {
        var lp = b.f('lowpass', 300, 0.8); b.o('sawtooth', 73.4, 0.022, lp);
        var bp = b.f('bandpass', 2300, 3), bz = b.o('square', 180, 0.005, bp); b.lfo(31, 0.004, bz.g.gain);
      },
      ev: function (e, b, t0, until) {
        every(b, 'ch', t0, until, 0.2, 1.1, function (t) {
          var n = 4 + Math.floor(Math.random() * 9), f = rnd(3000, 5200), sp2 = rnd(0.018, 0.035);
          for (var i = 0; i < n; i++) nz(e, { f: f * rnd(0.95, 1.05), q: 9, t: t + i * sp2, d: 0.005, vol: 0.03, dest: b.out });
          return rnd(0.2, 1.1) + n * sp2;
        });
      }
    },
    'world:nordics': {                                                // varma övertoner, långsam svävning
      build: function (e, b) {
        for (var k = 1; k <= 6; k++) { var o = b.o('sine', 130.8 * k, 0.03 / k, null, k === 3 ? 2 : 0); if (k % 2 === 0) b.lfo(0.13 * k, 0.01 / k, o.g.gain); }
        b.o('sine', 164.8, 0.01, null, -2); b.o('sine', 196, 0.009, null, 3);
        b.n('pink', 'highpass', 3000, 0.5, 0.004);
      }
    },
    world: { build: function (e, b) { b.o('sine', 110, 0.02); b.o('sine', 164.8, 0.012, null, 4); windLayers(b, 0.015, 500); } }
  };

  function bodyOf(pl) { return (pl && (pl._body || null)) || null; }
  function bedFor(pl) {
    if (!pl) return null;
    var id = pl.id || '';
    if (id === 'ship') return 'ship';
    if (id === 'hull') return 'hull';
    if (id === 'port-asfalt') return 'asfalt';
    if (id === 'knutpunkten') return 'station';
    if (id === 'saucer') return 'saucer';
    if (id.indexOf('world:') === 0) return BEDS[id] ? id : 'world';
    if (id.indexOf('surface:') === 0) {
      var b = bodyOf(pl), bid = id.slice(8), airy = pl.airy != null ? !!pl.airy : !!(pl._look && pl._look.airy), t = b && b.type;
      if (t === 'gas') return 'gas';
      if (bid === 'mars') return 'mars';
      if (t === 'icy') return airy ? 'icewind' : 'icemoon';
      if (!airy) return 'suit';
      if (b && b.titan) return 'titan';
      if (b && b.earth) return 'coast';
      if (t === 'volcanic') return 'volcanic';
      return 'wind';
    }
    var tags = pl.tags || [];
    if (tags.indexOf('alien') >= 0) return 'world';
    return 'room';
  }
  /* hur mycket luft bär ljudet: 1 = vanligt, 0 = vakuum (bara stomljud genom dräkten) */
  function airOf(pl) {
    if (!pl) return 1;
    var id = pl.id || '';
    if (id === 'hull') return 0;
    if (id === 'surface:mars') return 0.45;
    if (id.indexOf('surface:') === 0) { var airy = pl.airy != null ? !!pl.airy : !!(pl._look && pl._look.airy); return airy ? 1 : 0; }
    return 1;
  }
  function surfaceFor(pl) {
    if (!pl) return 'metal';
    var id = pl.id || '';
    if (id === 'ship') return HR.ship && HR.ship.room === 'corridor' ? 'grate' : 'metal';
    if (id === 'hull') return 'hull';
    if (id === 'port-asfalt') return 'asphalt-wet';
    if (id === 'knutpunkten') return 'tile';
    if (id === 'saucer' || id === 'world:greys') return 'saucer';
    if (id === 'world:raknarna') return 'metal';
    if (id === 'world:samlarna') return 'sand';
    if (id === 'world:nordics' || id === 'world:sistaljusfolket') return 'rock';
    if (id.indexOf('world:') === 0) return 'organic';
    if (id.indexOf('surface:') === 0) {
      var b = bodyOf(pl), t = b && b.type;
      if (t === 'gas') return 'grate';
      if (t === 'icy') return 'ice';
      if (t === 'volcanic') return 'rock';
      if (b && (b.earth || b.titan)) return 'sand';
      if (pl._look && pl._look.veg) return 'grass';
      return 'regolith';
    }
    return 'metal';
  }

  // ---------- bäddarnas livscykel ----------
  function startBed(e, id) {
    var spec = BEDS[id]; if (!spec) return null;
    var b = newGroup(e, e.amb, 0); b.id = id; b.spec = spec; b.want = 1; b.zeroAt = 0;
    try { spec.build(e, b); } catch (err) { b.kill(); throw err; }
    e.beds.push(b);
    return b;
  }
  function setBed(e, id) {
    var cur = e.cur;
    if (cur && cur.id === id && !cur.dead) { cur.want = 1; sp(e, cur.out.gain, 1, FADE / 3); return; }
    if (cur) { cur.want = 0; cur.zeroAt = now(e) + FADE * 2.2; sp(e, cur.out.gain, 0, FADE / 3); }
    e.cur = null;
    if (!id) return;
    for (var i = 0; i < e.beds.length; i++) if (e.beds[i].id === id && !e.beds[i].dead) { e.cur = e.beds[i]; break; }   // tonar fortfarande ut: ta tillbaka
    if (!e.cur) e.cur = startBed(e, id);
    if (e.cur) { e.cur.want = 1; sp(e, e.cur.out.gain, 1, FADE / 3); }
    // högst två bäddar: döda överskottet direkt
    while (e.beds.length > 2) { var old = e.beds.shift(); if (old === e.cur) { e.beds.push(old); continue; } old.kill(); }
  }
  function bedsTick(e, dt) {
    var t = now(e);
    for (var i = e.beds.length - 1; i >= 0; i--) {
      var b = e.beds[i];
      if (b.want === 0 && t > b.zeroAt) { b.kill(); e.beds.splice(i, 1); continue; }
      try { if (b.spec.upd) b.spec.upd(e, b, dt); if (b.spec.ev) b.spec.ev(e, b, t, t + LOOK); } catch (err) { fail('bed:' + b.id, err); }
    }
  }

  // ====================================================================== fotsteg
  var SURF_ALIAS = { crystal: 'crystal', steel: 'metal', deck: 'metal', floor: 'metal', ship: 'metal', grating: 'grate', grid: 'grate', catwalk: 'grate',
    dust: 'regolith', moon: 'regolith', rocky: 'regolith', gravel: 'regolith', dirt: 'regolith', desert: 'sand', beach: 'sand',
    snow: 'snow', icy: 'ice', frost: 'ice', stone: 'rock', concrete: 'asphalt', asfalt: 'asphalt', street: 'asphalt', wet: 'asphalt-wet',
    puddle: 'water', liquid: 'water', ocean: 'water', alien: 'organic', flesh: 'organic', moss: 'grass', veg: 'grass', plant: 'grass',
    glass: 'crystal', tiles: 'tile', station: 'tile', plastic: 'tile', wood: 'tile', carpet: 'tile', suit: 'hull', vacuum: 'hull' };
  var SURFS = { metal: 1, grate: 1, hull: 1, regolith: 1, sand: 1, ice: 1, snow: 1, rock: 1, asphalt: 1, 'asphalt-wet': 1, tile: 1, organic: 1, water: 1, saucer: 1, grass: 1, crystal: 1 };
  function normSurf(s) { s = String(s || '').toLowerCase(); if (SURFS[s]) return s; if (SURF_ALIAS[s]) return SURF_ALIAS[s]; return null; }
  var lastStepT = 0;
  function step(e, s, run, air, t) {
    if (!e) return;
    t = t == null ? now(e) + 0.01 : t;
    if (t - lastStepT < 0.12) return; lastStepT = t;
    var v = run ? 1.3 : 1, p = rnd(0.92, 1.08), D = air >= 0.95 ? e.stepAir : air > 0.2 ? e.stepThin : e.stepVac;
    if (air < 0.2) v *= 0.8;
    switch (s) {
      case 'grate':
        nz(e, { f: 3600 * p, q: 2, t: t + 0.018, d: 0.014, vol: 0.03 * v, dest: D });
        /* faller igenom */
      case 'metal':
        nz(e, { f: 2200 * p, q: 1.5, t: t, d: 0.022, vol: 0.05 * v, dest: D });
        tone(e, { f: 95 * p, f2: 60, glide: 0.06, t: t, d: 0.035, vol: 0.07 * v, dest: D });
        tone(e, { type: 'triangle', f: 520 * p, t: t, d: 0.045, vol: 0.01 * v, dest: D });
        break;
      case 'hull':
        tone(e, { f: 72 * p, f2: 44, glide: 0.08, t: t, d: 0.055, vol: 0.1 * v, dest: D });
        nz(e, { type: 'lowpass', f: 420, q: 0.7, t: t, d: 0.03, vol: 0.05 * v, dest: D });
        break;
      case 'regolith':
        nz(e, { type: 'lowpass', f: 950 * p, q: 0.7, t: t, a: 0.01, d: 0.05, vol: 0.06 * v, dest: D });
        nz(e, { f: 2600 * p, q: 1.2, t: t + 0.01, d: 0.02, vol: 0.014 * v, dest: D });
        tone(e, { f: 70, t: t, d: 0.03, vol: 0.035 * v, dest: D });
        break;
      case 'sand':
        nz(e, { type: 'lowpass', f: 1400 * p, q: 0.6, t: t, a: 0.02, hold: 0.03, d: 0.05, vol: 0.05 * v, dest: D });
        nz(e, { f: 3200 * p, q: 1, t: t + 0.015, d: 0.03, vol: 0.014 * v, dest: D });
        break;
      case 'ice':
        nz(e, { type: 'highpass', f: 2500 * p, q: 0.7, t: t, d: 0.03, vol: 0.04 * v, dest: D });
        tone(e, { f: 3200 * p, f2: 1800, glide: 0.03, t: t + 0.005, d: 0.014, vol: 0.01 * v, dest: D });
        tone(e, { f: 110 * p, t: t, d: 0.03, vol: 0.045 * v, dest: D });
        break;
      case 'snow':
        for (var i = 0; i < 3; i++) nz(e, { f: rnd(1700, 3100), q: 1.5, t: t + i * 0.014, d: 0.016, vol: 0.03 * v, dest: D });
        nz(e, { type: 'lowpass', f: 700, t: t, d: 0.05, vol: 0.03 * v, dest: D });
        break;
      case 'rock':
        tone(e, { f: 85 * p, t: t, d: 0.035, vol: 0.07 * v, dest: D });
        nz(e, { f: 1500 * p, q: 1.3, t: t, d: 0.015, vol: 0.035 * v, dest: D });
        break;
      case 'asphalt-wet':
        nz(e, { type: 'highpass', f: 3400 * p, q: 0.6, t: t + 0.008, a: 0.004, d: 0.055, vol: 0.022 * v, dest: D });
        /* faller igenom */
      case 'asphalt':
        nz(e, { f: 1700 * p, q: 1.2, t: t, d: 0.018, vol: 0.045 * v, dest: D });
        tone(e, { f: 100 * p, t: t, d: 0.03, vol: 0.05 * v, dest: D });
        break;
      case 'tile':
        nz(e, { f: 2800 * p, q: 2, t: t, d: 0.012, vol: 0.04 * v, dest: D });
        tone(e, { f: 140 * p, t: t, d: 0.025, vol: 0.05 * v, dest: D });
        tone(e, { f: 1100 * p, t: t, d: 0.02, vol: 0.007 * v, dest: D });
        break;
      case 'organic':
        nz(e, { type: 'lowpass', f: 750 * p, f2: 240, glide: 0.08, q: 2, t: t, a: 0.01, d: 0.06, vol: 0.06 * v, dest: D });
        tone(e, { f: 60, t: t, d: 0.04, vol: 0.04 * v, dest: D });
        break;
      case 'water':
        nz(e, { f: 900 * p, f2: 2100, glide: 0.08, q: 1.2, t: t, a: 0.01, d: 0.08, vol: 0.05 * v, dest: D });
        nz(e, { type: 'highpass', f: 3000, q: 0.6, t: t + 0.02, d: 0.07, vol: 0.02 * v, dest: D });
        break;
      case 'saucer':
        tone(e, { f: 330 * p, t: t, d: 0.05, vol: 0.02 * v, dest: D });
        nz(e, { f: 4200, q: 3, t: t, d: 0.008, vol: 0.014 * v, dest: D });
        break;
      case 'crystal':
        tone(e, { f: 1760 * p, t: t, d: 0.06, vol: 0.008 * v, dest: D }); tone(e, { f: 2637 * p, t: t + 0.004, d: 0.04, vol: 0.005 * v, dest: D });
        nz(e, { f: 3000, q: 2, t: t, d: 0.01, vol: 0.025 * v, dest: D }); tone(e, { f: 120, t: t, d: 0.025, vol: 0.04 * v, dest: D });
        break;
      case 'grass':
        nz(e, { type: 'highpass', f: 2000 * p, q: 0.6, t: t, a: 0.01, d: 0.05, vol: 0.022 * v, dest: D });
        nz(e, { type: 'lowpass', f: 600, q: 0.7, t: t, d: 0.03, vol: 0.03 * v, dest: D });
        break;
      default:
        nz(e, { f: 1500 * p, q: 1, t: t, d: 0.02, vol: 0.04 * v, dest: D });
        tone(e, { f: 90, t: t, d: 0.03, vol: 0.05 * v, dest: D });
    }
  }
  function landThud(e, air, hard) {
    var t = now(e) + 0.01, D = air >= 0.95 ? e.stepAir : air > 0.2 ? e.stepThin : e.stepVac;
    tone(e, { f: 80, f2: 42, glide: 0.1, t: t, d: 0.08, vol: 0.09 * hard, dest: D });
    nz(e, { type: 'lowpass', f: 900, t: t, d: 0.05, vol: 0.05 * hard, dest: D });
  }
  // egna steg ur HR.walk när feel.js inte sänder 'step'
  var W2 = { feelT: -1e9, selfMode: false, moveT: 0, bobStep: null, dist: 0, lastPos: null, wasGround: true, airT: 0 };
  function walkTick(e, dt) {
    var W = HR.walk, S = HR.state;
    if (!W || !W.active || S.mode !== 'walk' || !W.place) { W2.moveT = 0; W2.bobStep = null; return; }
    var hs = W.vel ? Math.hypot(W.vel.x, W.vel.z) : 0, moving = W.grounded && hs > 0.6, pl = W.place, nowMs = performance.now();
    var feelFresh = nowMs - W2.feelT < 2000;
    if (moving) W2.moveT += dt; else W2.moveT = 0;
    if (!feelFresh && W2.moveT > 2) W2.selfMode = true;
    if (feelFresh) W2.selfMode = false;
    var mine = W2.selfMode && !feelFresh, gz = (pl.gravity == null ? 9.8 : pl.gravity) > 0;
    // landning efter ett hopp
    if (!W.grounded) W2.airT += dt;
    else { if (!W2.wasGround && W2.airT > 0.35 && mine && gz) landThud(e, airOf(pl), clamp(W2.airT / 0.8, 0.4, 1.2)); W2.airT = 0; }
    W2.wasGround = !!W.grounded;
    if (!moving || !gz) { W2.bobStep = null; return; }
    var run = hs > (W.speed || 4.2) * 1.3, k;
    if (typeof W.bob === 'number') {
      k = Math.floor(W.bob / Math.PI);
      if (W2.bobStep === null) W2.bobStep = k;
      if (k !== W2.bobStep) { W2.bobStep = k; if (mine) step(e, surfaceFor(pl), run, airOf(pl)); }
    } else {
      W2.dist += hs * dt;
      if (W2.dist > (run ? 1.0 : 0.75)) { W2.dist = 0; if (mine) step(e, surfaceFor(pl), run, airOf(pl)); }
    }
  }

  // ====================================================================== verktyg
  var J = { on: false };                     // jetpack (läses av dräktbädden)
  var beamObjs = [], sparkObjs = [], lastLaserUse = -1e9;
  function wrapFx() {
    var fx = HR.fx; if (!fx) return;
    try {
      if (typeof fx.beam === 'function' && !fx.beam._a2) {
        var ob = fx.beam, nb = function (o) { var r = ob.apply(this, arguments); try { if (r && r.object) { beamObjs.push({ obj: r.object, w: o && o.width }); if (beamObjs.length > 8) beamObjs.shift(); } } catch (x) {} return r; };
        nb._a2 = true; fx.beam = nb;
      }
      if (typeof fx.sparks === 'function' && !fx.sparks._a2) {
        var os = fx.sparks, ns = function (p, o) { var r = os.apply(this, arguments); try { if (r && r.object && o && o.loop) { sparkObjs.push(r.object); if (sparkObjs.length > 6) sparkObjs.shift(); } } catch (x) {} return r; };
        ns._a2 = true; fx.sparks = ns;
      }
    } catch (x) {}
  }
  function visibleIn(o) { return !!(o && o.visible && o.parent); }
  /* 0 = av, 1 = strålen går, 2 = strålen träffar (gnistor) */
  function beamState() {
    var T = HR.tools, cur = T && T.current, S = HR.state;
    if (S.mode !== 'walk' || (cur !== 'gruvlaser' && cur !== 'fabrikatorn')) return 0;
    var on = false, hit = false, i;
    for (i = 0; i < beamObjs.length; i++) if (visibleIn(beamObjs[i].obj)) on = true;
    for (i = 0; i < sparkObjs.length; i++) if (visibleIn(sparkObjs[i])) hit = true;
    if (!on && performance.now() - lastLaserUse < 350) on = true;
    return on ? (hit ? 2 : 1) : 0;
  }
  function blade(e) {                                                // plasmaklingans surr (lat skapad, rivs när släckt)
    if (e.hum && !e.hum.dead) return e.hum;
    var b = e.hum = newGroup(e, e.fx, 0), inner = b.g(1, b.out), lp = b.f('lowpass', 700, 1.2, inner);
    b.st.o1 = b.o('sawtooth', 92, 0.05, lp); b.st.o2 = b.o('sawtooth', 92.7, 0.04, lp, 7); b.st.o3 = b.o('sine', 184, 0.035, inner);
    b.lfo(7.3, 0.12, inner.gain);
    b.st.lp = lp; b.st.on = false; b.st.offAt = 0;
    return b;
  }
  function bladeOn(e) {
    var b = blade(e), t = now(e) + 0.01;
    if (b.st.on) return;
    b.st.on = true; b.out.gain.cancelScheduledValues(t); b.out.gain.setValueAtTime(0, t); b.out.gain.setTargetAtTime(0.9, t + 0.05, 0.12);
    b.st.lp.frequency.setValueAtTime(200, t); b.st.lp.frequency.exponentialRampToValueAtTime(700, t + 0.35);
    tone(e, { type: 'sawtooth', f: 60, f2: 200, glide: 0.3, t: t, a: 0.02, hold: 0.18, d: 0.1, vol: 0.05, filt: ['lowpass', 1800, 2] });
    nz(e, { f: 600, f2: 5000, glide: 0.25, q: 1.2, t: t, a: 0.03, hold: 0.1, d: 0.08, vol: 0.05 });
    nz(e, { type: 'highpass', f: 5000, t: t, d: 0.03, vol: 0.03 });
  }
  function bladeOff(e) {
    var b = e.hum; if (!b || b.dead || !b.st.on) return;
    var t = now(e) + 0.01; b.st.on = false; b.st.offAt = t + 1.2;
    b.out.gain.cancelScheduledValues(t); b.out.gain.setTargetAtTime(0, t + 0.15, 0.08);
    b.st.lp.frequency.setTargetAtTime(150, t, 0.1);
    tone(e, { type: 'sawtooth', f: 200, f2: 50, glide: 0.3, t: t, a: 0.01, hold: 0.15, d: 0.08, vol: 0.04, filt: ['lowpass', 1500, 2] });
  }
  function swingWhoosh(e) {
    var t = now(e) + 0.01, b = e.hum;
    nz(e, { f: 500, f2: 2400, glide: 0.14, q: 1.6, t: t, a: 0.08, hold: 0.04, d: 0.08, vol: 0.09 });
    if (b && !b.dead && b.st.on) {                                    // dopplerböj i surret
      [b.st.o1.o, b.st.o2.o, b.st.o3.o].forEach(function (o, i) { var f = i === 2 ? 184 : (i ? 92.7 : 92); o.frequency.cancelScheduledValues(t); o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 1.35, t + 0.12); o.frequency.linearRampToValueAtTime(f, t + 0.32); });
      b.st.lp.frequency.cancelScheduledValues(t); b.st.lp.frequency.setValueAtTime(700, t); b.st.lp.frequency.linearRampToValueAtTime(1800, t + 0.12); b.st.lp.frequency.linearRampToValueAtTime(700, t + 0.35);
    }
  }
  function clash(e, strong) {
    var t = now(e) + 0.01, v = strong ? 1 : 0.7;
    nz(e, { f: 3000, q: 0.8, t: t, d: 0.07, vol: 0.12 * v });
    [523, 1187, 1873, 2711].forEach(function (f, i) { tone(e, { type: i ? 'sine' : 'triangle', f: f * rnd(0.98, 1.02), t: t, d: 0.12 - i * 0.02, vol: (0.04 - i * 0.007) * v }); });
    for (var i = 0; i < 5; i++) nz(e, { type: 'highpass', f: 4000, t: t + 0.05 + i * rnd(0.02, 0.05), d: 0.006, vol: 0.03 * v });
    tone(e, { f: 110, f2: 60, glide: 0.1, t: t, d: 0.06, vol: 0.06 * v });
  }
  function sizzle(e, t) { nz(e, { type: 'highpass', f: 2500, t: t, a: 0.005, hold: 0.06, d: 0.07, vol: 0.05 }); tone(e, { type: 'sawtooth', f: 140, t: t, d: 0.05, vol: 0.03, filt: ['lowpass', 900, 1] }); }
  function laserLoop(e) {
    if (e.las && !e.las.dead) return e.las;
    var b = e.las = newGroup(e, e.fx, 0), bp = b.f('bandpass', 1300, 3);
    b.st.saw = b.o('sawtooth', 220, 0.06, bp); b.st.sq = b.o('square', 331, 0.025, bp);
    b.lfo(13, 9, b.st.saw.o.frequency);
    b.st.hiss = b.n('white', 'highpass', 5000, 0.5, 0.018);
    b.st.crack = b.g(0); b.st.bp = bp; b.st.idle = 0;
    return b;
  }
  function laserTick(e, dt) {
    var st = beamState(), b = e.las, t = now(e);
    if (!st) { if (b && !b.dead) { sp(e, b.out.gain, 0, 0.05); b.st.idle += dt; if (b.st.idle > 2) { b.kill(); e.las = null; } } return; }
    b = laserLoop(e); b.st.idle = 0;
    var weld = HR.tools && HR.tools.current === 'fabrikatorn';
    sp(e, b.out.gain, weld ? 0.6 : 0.85, 0.03);
    sp(e, b.st.saw.o.frequency, weld ? 410 : 220, 0.05); sp(e, b.st.bp.frequency, weld ? 2400 : 1300, 0.05);
    if (st === 2) every(b, 'cr', t, t + LOOK, 0.015, 0.09, function (tt) { nz(e, { f: rnd(2000, 6000), q: 3, t: tt, d: rnd(0.003, 0.01), vol: rnd(0.02, 0.06) }); });
    else b.t.cr = null;
  }
  function jetLoop(e) {
    if (e.jet && !e.jet.dead) return e.jet;
    var b = e.jet = newGroup(e, e.fx, 0);
    b.st.lp = b.f('lowpass', 900, 0.7);
    var r = b.n('brown', 'lowpass', 420, 0.7, 0.3, b.st.lp), h = b.n('white', 'bandpass', 1500, 0.6, 0.05, b.st.lp);
    b.lfo(9, 0.04, r.g.gain); b.st.idle = 0;
    return b;
  }
  function jetTick(e, dt) {
    var b = e.jet;
    if (!J.on || HR.state.mode !== 'walk') { if (b && !b.dead) { sp(e, b.out.gain, 0, 0.12); b.st.idle += dt; if (b.st.idle > 2.5) { b.kill(); e.jet = null; } } return; }
    b = jetLoop(e); b.st.idle = 0;
    var air = airOf(HR.walk && HR.walk.place);
    sp(e, b.st.lp.frequency, air >= 0.95 ? 2200 : air > 0.2 ? 900 : 260, 0.1);       // i vakuum: bara vibrationen i ryggen
    sp(e, b.out.gain, air > 0.2 ? 0.55 : 0.4, 0.08);
  }
  function scanPing(e, found) {
    var t = now(e) + 0.01;
    tone(e, { f: 600, f2: 2400, glide: 0.35, t: t, a: 0.02, hold: 0.25, d: 0.06, vol: 0.025 });
    nz(e, { f: 900, f2: 4000, glide: 0.4, q: 4, t: t, a: 0.05, hold: 0.2, d: 0.1, vol: 0.012 });
    tone(e, { f: 1760, t: t + 0.45, d: 0.25, vol: 0.03 }); tone(e, { f: 1760, t: t + 0.75, d: 0.25, vol: 0.01 });
    if (found) { tone(e, { f: 1318.5, t: t + 0.6, d: 0.08, vol: 0.03, type: 'triangle' }); tone(e, { f: 1975.5, t: t + 0.7, d: 0.15, vol: 0.03, type: 'triangle' }); }
  }

  // ====================================================================== UI och berättelse
  var SFX = {
    confirm: function (e, t) { tone(e, { type: 'triangle', f: 880, t: t, d: 0.035, vol: 0.04 }); tone(e, { type: 'triangle', f: 1318.5, t: t + 0.06, d: 0.06, vol: 0.04 }); },
    reward: function (e, t) { [784, 987.8, 1174.7, 1568].forEach(function (f, i) { tone(e, { type: 'triangle', f: f, t: t + i * 0.06, d: 0.12, vol: 0.035 }); }); tone(e, { f: 3136, t: t + 0.24, d: 0.25, vol: 0.008 }); },
    alert: function (e, t) { tone(e, { type: 'triangle', f: 622.3, t: t, d: 0.06, vol: 0.035 }); tone(e, { type: 'triangle', f: 466.2, t: t + 0.12, d: 0.09, vol: 0.035 }); },
    error: function (e, t) { tone(e, { type: 'square', f: 220, t: t, d: 0.05, vol: 0.03, filt: ['lowpass', 1400, 0.7] }); tone(e, { type: 'square', f: 207.7, t: t + 0.1, d: 0.07, vol: 0.03, filt: ['lowpass', 1400, 0.7] }); },
    open: function (e, t) { tone(e, { f: 700, f2: 1050, glide: 0.06, t: t, d: 0.04, vol: 0.03 }); nz(e, { f: 1500, f2: 3500, glide: 0.08, q: 1, t: t, a: 0.03, d: 0.04, vol: 0.01 }); },
    close: function (e, t) { tone(e, { f: 1050, f2: 700, glide: 0.06, t: t, d: 0.04, vol: 0.028 }); },
    dlgOpen: function (e, t) { nz(e, { f: 800, f2: 2600, glide: 0.15, q: 0.8, t: t, a: 0.06, d: 0.06, vol: 0.012 }); tone(e, { f: 660, t: t + 0.04, d: 0.05, vol: 0.025 }); tone(e, { f: 990, t: t + 0.1, d: 0.08, vol: 0.025 }); },
    dlgLine: function (e, t) { tone(e, { f: rnd(1150, 1300), t: t, d: 0.012, vol: 0.018 }); },
    dlgChoice: function (e, t) { tone(e, { type: 'triangle', f: 880, t: t, d: 0.025, vol: 0.03 }); },
    dlgClose: function (e, t) { tone(e, { f: 990, t: t, d: 0.04, vol: 0.02 }); tone(e, { f: 660, t: t + 0.06, d: 0.06, vol: 0.02 }); },
    build: function (e, t) {                                           // klocka: inharmoniska delstoner
      [[880, 0.4, 0.03], [880 * 2.76, 0.18, 0.012], [880 * 5.4, 0.08, 0.006], [1318.5, 0.5, 0.03], [1318.5 * 2.76, 0.2, 0.01]].forEach(function (p, i) { tone(e, { f: p[0], t: t + (i >= 3 ? 0.16 : 0), d: p[1], vol: p[2] }); });
      tone(e, { f: 120, f2: 70, glide: 0.1, t: t, d: 0.06, vol: 0.05 });
    },
    unit: function (e, t) { tone(e, { type: 'square', f: 660, f2: 990, glide: 0.08, t: t, d: 0.04, vol: 0.02, filt: ['lowpass', 2500, 0.7] }); tone(e, { type: 'square', f: 1320, t: t + 0.13, d: 0.03, vol: 0.016, filt: ['lowpass', 3000, 0.7] }); tone(e, { f: 1760, t: t + 0.2, d: 0.06, vol: 0.012 }); },
    repUp: function (e, t) { tone(e, { type: 'triangle', f: 587.3, t: t, d: 0.07, vol: 0.035 }); tone(e, { type: 'triangle', f: 880, t: t + 0.1, d: 0.14, vol: 0.035 }); },
    repDown: function (e, t) { tone(e, { type: 'triangle', f: 440, t: t, d: 0.08, vol: 0.032 }); tone(e, { type: 'triangle', f: 329.6, t: t + 0.12, d: 0.16, vol: 0.032 }); },
    quest: function (e, t) {                                           // kort fanfar
      var N = [523.3, 659.3, 784, 1046.5], T2 = [0, 0.1, 0.2, 0.34];
      for (var i = 0; i < 4; i++) tone(e, { type: 'sawtooth', f: N[i], t: t + T2[i], a: 0.01, hold: i === 3 ? 0.3 : 0.05, d: i === 3 ? 0.25 : 0.06, vol: 0.03, filt: ['lowpass', 2400, 0.8] });
      [261.6, 329.6, 392].forEach(function (f) { tone(e, { type: 'triangle', f: f, t: t + 0.34, a: 0.05, hold: 0.4, d: 0.3, vol: 0.02 }); });
    },
    land: function (e, t, dur) {                                       // nedstigning: mullret sjunker och mörknar
      var D = clamp(dur || 2.8, 1, 6);
      nz(e, { buf: 'brown', type: 'lowpass', f: 900, f2: 120, glide: D * 0.9, q: 0.7, t: t, a: 0.5, hold: D - 0.9, d: 0.5, vol: 0.22 });
      tone(e, { f: 58, f2: 36, glide: D * 0.85, t: t, a: 0.5, hold: D - 1, d: 0.5, vol: 0.08 });
      nz(e, { type: 'highpass', f: 2500, q: 0.5, t: t, a: D * 0.4, hold: D * 0.3, d: 0.4, vol: 0.012 });
    },
    takeoff: function (e, t, dur) {                                    // start: mullret stiger och ljusnar
      var D = clamp(dur || 2.2, 1, 6);
      nz(e, { buf: 'brown', type: 'lowpass', f: 140, f2: 1300, glide: D * 0.9, q: 0.7, t: t, a: 0.6, hold: D - 0.9, d: 0.6, vol: 0.22 });
      tone(e, { f: 36, f2: 74, glide: D, t: t, a: 0.6, hold: D - 1, d: 0.6, vol: 0.08 });
    },
    touchdown: function (e, t) { tone(e, { f: 70, f2: 40, glide: 0.15, t: t, d: 0.18, vol: 0.12 }); nz(e, { type: 'highpass', f: 1800, t: t + 0.12, a: 0.05, d: 0.35, vol: 0.02 }); },
    dock: function (e, t) {
      tone(e, { f: 72, f2: 45, glide: 0.12, t: t, d: 0.15, vol: 0.12 });
      [410, 667, 1033].forEach(function (f, i) { tone(e, { f: f, t: t, d: 0.3 - i * 0.07, vol: 0.016 }); });
      nz(e, { type: 'highpass', f: 2000, t: t + 0.25, a: 0.05, d: 0.4, vol: 0.03 });
    },
    warp: function (e, t) { nz(e, { f: 200, f2: 5000, glide: 0.9, q: 1.2, t: t, a: 0.5, hold: 0.2, d: 0.3, vol: 0.06 }); },
    beamOn: function (e, t) { nz(e, { f: 300, f2: 2400, glide: 1.6, q: 3, t: t, a: 1.2, hold: 0.4, d: 0.5, vol: 0.04 }); tone(e, { f: 300, f2: 600, glide: 1.5, t: t, a: 1, hold: 0.5, d: 0.4, vol: 0.025 }); }
  };
  var lastSfx = {};
  function sfx(name, minGap, arg) {
    var e = live(); if (!e || !SFX[name]) return;
    var t = now(e); if (minGap && lastSfx[name] != null && t - lastSfx[name] < minGap) return;
    lastSfx[name] = t;
    try { SFX[name](e, t + 0.015, arg); } catch (err) { fail('sfx:' + name, err); }
  }

  // ====================================================================== möten
  var ENC_TONE = { grey: [110, 110.6, 'sine', 900], mantis: [82.4, 83.5, 'sawtooth', 600], nordic: [130.8, 196.2, 'triangle', 1200], reptilian: [55, 55.8, 'sawtooth', 350] };
  function encTick(e, dt) {
    var EN = HR.encounters, ph = null, kind = null;
    try { ph = EN && EN.phase ? EN.phase() : null; kind = EN && EN.active; } catch (x) { ph = null; }
    var b = e.enc, want = 0, beam = 0;
    if (ph && ph !== 'aboard') { want = ph === 'approach' ? 0.8 : ph === 'depart' ? 0 : 0.55; beam = (ph === 'offer' || ph === 'beam' || ph === 'held') ? (ph === 'beam' ? 1 : 0.6) : 0; }
    if (!want && !beam) { if (b && !b.dead) { sp(e, b.out.gain, 0, 0.8); b.st.idle += dt; if (b.st.idle > 5) { b.kill(); e.enc = null; } } return; }
    if (!b || b.dead || b.kind !== kind) {
      if (b && !b.dead) b.kill();
      var k = ENC_TONE[kind] || ENC_TONE.grey;
      b = e.enc = newGroup(e, e.fx, 0); b.kind = kind; b.st.idle = 0;
      b.st.droneG = b.g(0, b.out);
      var lp = b.f('lowpass', k[3], 1.5, b.st.droneG); b.o(k[2], k[0], 0.06, lp); b.o(k[2], k[1], 0.05, lp); b.o('sine', k[0] * 2, 0.015, b.st.droneG);
      b.lfo(0.3, k[3] * 0.4, lp.frequency);
      b.st.beamG = b.g(0); var bf = b.f('bandpass', 1200, 4, null); bf.disconnect(); bf.connect(b.st.beamG);
      var s = b.add(e.ctx.createBufferSource()); s.buffer = e.buf.pink; s.loop = true; s.connect(bf); s.start(); b.srcs.push(s);
      var sh = b.o('sine', 440, 0.04, b.st.beamG); b.lfo(5.5, 0.03, sh.g.gain); b.lfo(0.2, 400, bf.frequency);
      b.st.beamG.disconnect(); b.st.beamG.connect(b.out); b.st.droneLvl = 0;
    }
    b.st.idle = 0;
    sp(e, b.out.gain, 1, 0.6);
    // drönet sväller under inflygningen; dragstrålen ovanpå
    sp(e, b.st.droneG.gain, want ? 1 : 0, ph === 'approach' ? 1.5 : 0.6);
    sp(e, b.st.beamG.gain, beam * 0.9, 0.7);
  }

  // ====================================================================== livscykel
  function live() { return E && !E.offline && E.ctx.state === 'running' ? E : null; }
  function fail(where, err) { if (failed) return; failed = true; try { HR.fail('audio2.' + where, err); } catch (x) {} }
  function muted() { try { return !!(HR.audio && HR.audio.muted && HR.audio.muted()); } catch (x) { return false; } }
  function ensure() {
    if (E || !AC || !HR.state || !HR.state.started) return E;
    try {
      E = mkEngine(new AC({ latencyHint: 'interactive' }), false);
      wrapFx(); readSettings(); applyVol();
      E.lastTick = now(E);
      if (!timer) timer = setInterval(tick, TICK_MS);
      placeChanged();
    } catch (err) { E = null; }
    return E;
  }
  function wake() {
    if (!HR.state || !HR.state.started) return;
    if (!E) ensure();
    if (!E || muted() || document.hidden) return;
    if (E.ctx.state === 'suspended') { try { var p = E.ctx.resume(); if (p && p.catch) p.catch(function () {}); } catch (x) {} }
  }
  function sleep() { if (E && E.ctx.state === 'running') { try { var p = E.ctx.suspend(); if (p && p.catch) p.catch(function () {}); } catch (x) {} } }
  var wasMuted = null, muteT = 0;
  function tick() {
    var e = E; if (!e) return;
    var m = muted();
    if (m !== wasMuted) {
      wasMuted = m; var t0 = now(e); e.out.gain.cancelScheduledValues(t0);
      if (m) { e.out.gain.setTargetAtTime(0, t0, 0.05); muteT = performance.now(); } else { wake(); e.out.gain.setTargetAtTime(1, t0, 0.08); }
    }
    if (m && performance.now() - muteT > 450) sleep();
    if (e.ctx.state !== 'running' || document.hidden) return;
    var t = now(e), dt = clamp(t - e.lastTick, 0, 0.3); e.lastTick = t;
    try {
      bedsTick(e, dt);
      walkTick(e, dt);
      laserTick(e, dt);
      jetTick(e, dt);
      encTick(e, dt);
      duckTick();
      if (e.hum && !e.hum.dead && !e.hum.st.on && t > e.hum.st.offAt) { e.hum.kill(); e.hum = null; }
      if (e.hum && !e.hum.dead && e.hum.st.on && (HR.state.mode !== 'walk' || (HR.tools && HR.tools.current !== 'plasmaklinga'))) bladeOff(e);
    } catch (err) { fail('tick', err); }
  }
  function placeChanged() {
    var e = E; if (!e) return;
    var W = HR.walk, pl = W && W.active && HR.state.mode === 'walk' ? W.place : null;
    try { setBed(e, bedFor(pl)); } catch (err) { fail('bed', err); }
  }

  // ---------- volym ----------
  function norm(v) { v = +v; if (!isFinite(v)) return null; if (v > 1.001) v /= 100; return clamp(v, 0, 1); }
  var GROUP = { amb: 'amb', ambient: 'amb', music: 'amb', musik: 'amb', bg: 'amb', fx: 'fx', effects: 'fx', sfx: 'fx', effekter: 'fx', master: 'master', all: 'master' };
  function setVolume(group, v) {
    var g = GROUP[String(group || '').toLowerCase()], n = norm(v); if (!g || n == null) return false;
    vol[g] = n; applyVol(); return true;
  }
  /* duckning: HR.audio.duckLevel() (audio.js) säger hur mycket bädden ska vika undan, t.ex. när jazzen spelar
     ombord. Saknas den följer vi 'jazz:start'/'jazz:stop' själva (bara skeppsbädden). */
  var duckD = 0, jazzFlag = false;
  function duckNow() {
    try { if (HR.audio && typeof HR.audio.duckLevel === 'function') return clamp(+HR.audio.duckLevel() || 0, 0, 1); } catch (x) {}
    return jazzFlag && E && E.cur && E.cur.id === 'ship' ? 0.6 : 0;
  }
  function duckTick() { var d = duckNow(); if (Math.abs(d - duckD) > 1e-3) { duckD = d; applyVol(0.6); } }
  function applyVol(tau) { var e = E; if (!e) return; sp(e, e.amb.gain, 0.85 * vol.amb * vol.amb * (1 - duckD), tau || 0.1); sp(e, e.fx.gain, 0.9 * vol.fx * vol.fx, 0.1); sp(e, e.master.gain, 0.8 * vol.master * vol.master, 0.1); }
  // volMaster läses inte: settings.js lägger själv en huvudvolym före högtalarna i varje AudioContext (även vår)
  var SKEYS = { volFx: 'fx', volSfx: 'fx', volEffects: 'fx', volAmb: 'amb', volAmbient: 'amb', volMusic: 'amb' };
  function readSettings() {
    var S = HR.settings; if (!S || typeof S.get !== 'function') return;
    for (var k in SKEYS) { var v; try { v = S.get(k); } catch (x) { v = undefined; } if (v != null) { var n = norm(v); if (n != null) vol[SKEYS[k]] = n; } }
  }

  // ====================================================================== mätning (OfflineAudioContext)
  /* spec: { bed:'ship'|..., sfx:'quest'|..., step:'metal'|..., air, blade:true, laser:true, dur, music:0..1 } */
  function offline(spec) {
    spec = spec || {};
    if (!OAC) return Promise.reject(new Error('ingen OfflineAudioContext'));
    var dur = spec.dur || 4, sr = 44100, ctx = new OAC(2, Math.floor(sr * dur), sr), e = mkEngine(ctx, true), info = {};
    if (spec.duck) e.amb.gain.value *= 1 - clamp(+spec.duck, 0, 1);
    if (spec.bed) {
      var b = startBed(e, spec.bed); if (!b) return Promise.reject(new Error('okänd bädd ' + spec.bed));
      b.out.gain.value = 1;
      if (spec.music != null && b.st.mus) { b.st.musLvl = spec.music; b.st.mus.gain.value = spec.music * 0.55; }
      if (spec.chat != null) b.st.chat = spec.chat;
      for (var k = 0; k < 400; k++) { var before = e.made; if (b.spec.ev) b.spec.ev(e, b, 0, dur); if (e.made === before) break; }
      info.nodes = b.nodes.length;
    }
    if (spec.sfx && SFX[spec.sfx]) SFX[spec.sfx](e, 0.05);
    (spec.nz || []).forEach(function (o) { o.t = o.t || 0.05; o.dest = e.fx; nz(e, o); });
    if (spec.step) { for (var s = 0; s < 6; s++) { lastStepT = -1; step(e, spec.step, !!spec.run, spec.air == null ? 1 : spec.air, 0.05 + s * 0.45); } }
    if (spec.blade) { bladeOn(e); swingWhoosh(e); clash(e, true); }
    if (spec.laser) { var L = laserLoop(e); L.out.gain.value = 0.85; for (var c = 0; c < 200; c++) { if (L.t.cr != null && L.t.cr > dur) break; every(L, 'cr', 0, dur, 0.015, 0.09, function (tt) { nz(e, { f: rnd(2000, 6000), q: 3, t: tt, d: 0.006, vol: 0.04 }); }); } }
    info.voices = e.voices;
    return ctx.startRendering().then(function (buf) {
      var peak = 0, sum = 0, n = 0, skip = Math.floor(sr * 0.05);
      for (var ch = 0; ch < buf.numberOfChannels; ch++) { var d = buf.getChannelData(ch); for (var j = skip; j < d.length; j++) { var x = Math.abs(d[j]); if (x > peak) peak = x; sum += x * x; n++; } }
      var rms = Math.sqrt(sum / Math.max(1, n));
      info.peak = +peak.toFixed(4); info.rms = +rms.toFixed(4);
      info.peakDb = +(20 * Math.log(peak + 1e-9) / Math.LN10).toFixed(1); info.rmsDb = +(20 * Math.log(rms + 1e-9) / Math.LN10).toFixed(1);
      return info;
    });
  }

  HR.audio2 = {
    setVolume: setVolume,
    volume: function (group) { var g = GROUP[String(group || '').toLowerCase()]; return g ? vol[g] : null; },
    _state: function () {
      if (!E) return { ctx: null };
      return { ctx: E.ctx.state, muted: muted(), voices: E.voices, live: E.live, made: E.made, cur: E.cur && E.cur.id,
        beds: E.beds.map(function (b) { return b.id + ':' + (b.want ? 'in' : 'out') + ':' + b.out.gain.value.toFixed(3) + ':' + b.nodes.length; }),
        music: E.cur && E.cur.st.musLvl != null ? +E.cur.st.musLvl.toFixed(3) : null, chatter: E.cur && E.cur.st.chat != null ? +E.cur.st.chat.toFixed(3) : null,
        breath: E.cur && E.cur.st.exert != null ? +E.cur.st.exert.toFixed(3) : null,
        blade: !!(E.hum && !E.hum.dead && E.hum.st.on), laser: !!(E.las && !E.las.dead), jet: !!(E.jet && !E.jet.dead), enc: !!(E.enc && !E.enc.dead),
        selfSteps: W2.selfMode, duck: duckD, vol: { amb: vol.amb, fx: vol.fx, master: vol.master }, failed: failed };
    },
    _offline: offline,
    _bedFor: function (id) { return bedFor(HR.places && HR.places.get && HR.places.get(id)); },
    _surfaceFor: function (id) { return surfaceFor(HR.places && HR.places.get && HR.places.get(id)); },
    _step: function (s, run) { var e = live(); if (e) { lastStepT = -1; step(e, normSurf(s) || s, !!run, airOf(HR.walk && HR.walk.place)); } }
  };

  HR.register({
    id: 'audio2',
    init: function () {
      function on(evt, fn) { HR.bus.on(evt, function (p) { try { fn(p || {}); } catch (err) { fail('on:' + evt, err); } }); }
      wrapFx();
      on('start', function () { ensure(); wake(); });
      window.addEventListener('pointerdown', wake, true);
      window.addEventListener('touchend', wake, true);
      window.addEventListener('keydown', wake, true);
      document.addEventListener('visibilitychange', function () { if (document.hidden) sleep(); else wake(); });

      on('place:enter', placeChanged);
      on('place:exit', function () { setTimeout(placeChanged, 0); });     // vid byte plats->plats kommer 'place:enter' direkt efter
      on('mode', placeChanged);
      on('jazz:start', function () { jazzFlag = true; duckTick(); });
      on('jazz:stop', function () { jazzFlag = false; duckTick(); });
      on('settings', function (p) { if (p.key && SKEYS[p.key]) { var n = norm(p.value); if (n != null) { vol[SKEYS[p.key]] = n; applyVol(); } } });

      on('step', function (p) {
        W2.feelT = performance.now(); W2.selfMode = false;
        var e = live(); if (!e) return;
        var pl = HR.walk && HR.walk.place, mine = surfaceFor(pl), s = normSurf(p.surface) || mine;
        // feel.js säger 'metal' för skrov/station/tefat och 'asphalt' i hamnen: förfina med det vi vet om platsen
        if (mine === 'hull') s = 'hull';
        else if (s === 'metal' && (mine === 'tile' || mine === 'saucer')) s = mine;
        else if (s === 'asphalt' && mine === 'asphalt-wet') s = mine;
        if (p.land) { if (!pl || pl.gravity == null || pl.gravity > 0) landThud(e, airOf(pl), p.run ? 1.1 : 0.7); return; }
        step(e, s, !!p.run, airOf(pl));
      });

      // verktyg
      on('tools:hum', function (p) { var e = live(); if (!e) return; if (!p.on) { bladeOff(e); return; } if (!e.hum || e.hum.dead || !e.hum.st.on) bladeOn(e); else if (p.level >= 0.99) swingWhoosh(e); });
      on('tool:equip', function (p) { var e = live(); if (e && p.id !== 'plasmaklinga') bladeOff(e); });
      on('tool:use', function (p) {
        var e = live(); if (!e) return;
        if (p.id === 'gruvlaser' || p.id === 'fabrikatorn') lastLaserUse = performance.now();
        if (p.id === 'plasmaklinga' && p.target) sizzle(e, now(e) + 0.16);
      });
      on('tools:duel', function (p) { var e = live(); if (!e) return; if (p.state === 'block') clash(e, true); else if (p.state === 'hit' || p.state === 'struck') clash(e, false); else if (p.state === 'win') sfx('reward'); else if (p.state === 'lose') sfx('repDown'); });
      on('tools:scan', function (p) { var e = live(); if (e) scanPing(e, !!p.target); });
      on('tools:jet', function (p) { J.on = !!p.on; var e = live(); if (e && J.on) nz(e, { buf: 'brown', type: 'lowpass', f: 300, f2: 1200, glide: 0.2, t: now(e) + 0.01, a: 0.05, d: 0.15, vol: airOf(HR.walk && HR.walk.place) > 0.2 ? 0.12 : 0.05 }); });

      // UI och berättelse
      var UIK = { confirm: 'confirm', reward: 'reward', error: 'error', alert: 'alert', warn: 'alert', open: 'open', close: 'close' };
      on('ui', function (p) { var k = UIK[p.kind]; if (k) sfx(k, 0.05); });
      on('dialog:open', function () { sfx('dlgOpen', 0.2); });
      on('dialog:line', function () { sfx('dlgLine', 0.08); });
      on('dialog:choice', function () { sfx('dlgChoice', 0.06); });
      on('dialog:close', function () { sfx('dlgClose', 0.2); });
      on('dialog:end', function () { sfx('dlgClose', 0.2); });
      on('build:made', function () { sfx('build', 0.3); });
      on('unit:added', function () { sfx('unit', 0.25); });
      on('rep', function (p) { var d = +p.delta; if (!d) return; sfx(d > 0 ? 'repUp' : 'repDown', 0.4); });
      on('quest:done', function () { sfx('quest', 1); });

      // landning, start, dockning, övergångar
      var lastRumble = -1e9;
      function rumble(name, secs) { var t = performance.now(); if (t - lastRumble < 3000) return; lastRumble = t; sfx(name, 0, secs); }
      on('feel:rumble', function (p) { rumble(p.kind === 'takeoff' ? 'takeoff' : 'land', +p.seconds || 0); });
      on('dock:clamp', function () { sfx('dock', 2); });
      on('transition', function (p) {
        var k = p.kind;
        if (k === 'land') { if (!p.in) rumble(p.takeoff || (p.takeoff == null && HR.state.mode !== 'flight') ? 'takeoff' : 'land'); else if (!p.takeoff) sfx('touchdown', 2); }
        else if (k === 'dock') { if (p.in) sfx('dock', 2); else rumble('land'); }
        else if (k === 'warp') { if (!p.in) sfx('warp', 1); }
      });
      on('landing:land', function () { rumble('land'); });
      on('landing:takeoff', function () { rumble('takeoff'); });
      on('encounters:outcome', function (p) { if (p.outcome === 'board' || p.outcome === 'caught') sfx('beamOn', 2); });
    },
    update: function () { /* allt löper i ljudklockans schemaläggare (setInterval), inget per bildruta */ }
  });
})();
