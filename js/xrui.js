/* Hyperrealm — xrui.js  (modul-id 'xrui', agent B, runda 6)
   VR-gränssnitt: allt som annars är DOM ritas i VR som paneler i rummet (canvas-texturer på plan),
   klickbara med kontrollerns stråle. Aktivt BARA medan HR.xr.active() är sant; utanför VR skapas
   ingenting (ingen DOM, inga meshar, ingen kostnad utöver en tidig return i update()).

   API (finns direkt när filen laddats)
   HR.xrui = {
     panel(opts) -> panel   egen panel. opts { id, width (m, std 0.8), px (canvasbredd, std 1024), maxH (m),
                            blocks() -> [block]   ELLER   draw(ctx, w, h) -> använd höjd i px, onClick(x, y)
                            place: { yaw (grader), y (m, panelens överkant relativt ögat), dist (m) }  eller parent: Object3D }
                            panel = { mesh, redraw(), show(bool), dispose() }
                            block = { t:'h'|'p'|'small'|'btn'|'chk'|'range'|'bar', text, label, on, value, frac, onClick, minus, plus }
     toast(text)            kort rad i VR (utanför VR: HR.ui.toast)
     card({ title, text, buttons:[{label, onClick}] }) -> { close, update({title?,text?,buttons?}), isOpen() }
                          kort mitt framför spelaren. Kortet stängs efter ett knapptryck om inte onClick returnerar false.
     menu.add({ id, label, onClick }) / menu.remove(id)   egna rader i handledsmenyn
     visible                true medan VR-panelerna visas
     over(hand) -> bool     strålen från handen pekar på en panel just nu (A: hoppa över interact då)
     hover { left, right }  { panel, dist } eller null (A kan korta strålen till dist)
     recenter()             flytta panelerna rakt framför blicken
   }
   Speglar i VR: ADA:s bubbla (#bubble), knapparna (#prompt), samtal (dialog.js), toaster (#toasts, kodex),
   målkortet (.story-obj), och GENERISKT det översta öppna fönstret: pausmenyn, HR.ui.modal, alla
   helskärmsark med role="dialog" (spektrometern, kodex, resor, berättarläget …), öppen dockpanel och
   ronnyeva-valet. Rubriker, text, knappar, reglage (− / +), brytare och rullistor blir rader; ett klick på en
   rad gör ett riktigt klick på DOM-elementet. Canvas-ytor (kartor, spektrum) visas som bild och kan tryckas på.
   Handledsmenyn sitter på vänster kontroll (B/Y öppnar/stänger, eller tryck på fliken "MENY").
   Rymdfisket (ronnyeva): medan fångstlagret är aktivt siktar strålen och avtryckaren håller/släpper.     */
(function () {
  'use strict';
  var HR = window.HR; if (!HR || !HR.bus) return;
  var THREE = HR.THREE, U = HR.util;

  // ======================================================================= konstanter / stil
  var FONT = "'IBM Plex Sans', 'Segoe UI', system-ui, sans-serif", FONT_D = "'Chakra Petch', 'IBM Plex Sans', system-ui, sans-serif";
  var COL = { bg: 'rgba(6,9,16,0.95)', bg2: 'rgba(12,17,28,0.96)', line: 'rgba(255,179,71,0.6)', text: '#f7f4ec', dim: '#c3c9d4',
    amber: '#ffb347', cold: '#6fe6ff', ok: '#62e08a', warn: '#ff8a6a', btn: 'rgba(255,179,71,0.13)', btnHi: '#ffb347', btnHiText: '#1a1206' };
  var RO = 20000;
  var ST = { uploads: 0, px: 0, t0: 0 };   // renderOrder: alltid ovanpå scenen (depthTest av -> aldrig inne i geometri)

  // ======================================================================= tillstånd
  var X = {
    on: false, built: false, root: null, space: null, panels: [], dummy: null, cursor: { left: null, right: null },
    headPos: new THREE.Vector3(), headQ: new THREE.Quaternion(), headYaw: 0, yaw: 0, follow: false, lastTick: 0, t: 0,
    hover: { left: null, right: null }, btnPrev: {}, trigPrev: {}, wrist: { open: false, page: 'home' },
    toasts: [], card: null, extraMenu: [], sheetEl: null, sheetObs: null, sheetDirty: true, sheetT: 0, scroll: {}, recenterReq: true,
    readT: 0, bridge: { on: false, down: false, dist: 30 }, hideHud: !!(HR.save && HR.save.get('xrui.hide', false)), kbd: null
  };
  var tmpM = new THREE.Matrix4(), tmpM2 = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3();
  var tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), rayO = new THREE.Vector3(), rayD = new THREE.Vector3(), fwd = new THREE.Vector3();
  function fail(w, e) { if (HR.fail) HR.fail('xrui:' + w, e); }
  function xrActive() { try { return !!(HR.xr && HR.xr.active && HR.xr.active()); } catch (e) { return false; } }

  // ======================================================================= VR-ordval
  // Texterna i spelet (story.js, ronnyeva.js m.fl.) beskriver mus och tangentbord. I VR översätts de när de RITAS
  // på panelerna, så DOM-texterna för dator och mobil förblir exakt som de är. Ordningen spelar roll: hela fraser först.
  var VR_RULES = [
    [/Dra med musen i rymden, eller använd piltangenterna\./g, 'Titta dig omkring, eller vrid skeppet med höger spak.'],
    [/dra med musen i rymden och se dig omkring/g, 'titta dig omkring, eller vrid skeppet med höger spak'],
    [/Håll W för att flyga\. Shift ger boost, mellanslag bromsar\./g, 'Vänster spak framåt flyger. Höger avtryckare ger boost, vänster avtryckare bromsar.'],
    [/håll W för att flyga/g, 'tryck vänster spak framåt för att flyga'],
    [/Shift ger fyra gånger farten/g, 'Höger avtryckare ger fyra gånger farten'],
    [/Klicka på en stjärna eller en markör i rymden\./g, 'Peka med strålen på en stjärna eller markör och tryck på avtryckaren.'],
    [/klicka på en markör i rymden/g, 'peka med strålen på en markör och tryck på avtryckaren'],
    [/Gå med WASD och dra med musen för att se dig om\./g, 'Gå med vänster spak och vrid dig med höger spak.'],
    [/WASD går, musen tittar, E använder saken framför dig\./g, 'vänster spak går, höger spak vrider, A/X använder saken framför dig.'],
    [/Sikta med musen \(eller piltangenterna\), håll nere och släpp/g, 'Sikta med strålen, håll avtryckaren och släpp'],
    [/Sikta på Ronny med musen, håll nere \(eller Mellanslag\) och släpp/g, 'Sikta på Ronny med strålen, håll avtryckaren och släpp'],
    [/Håll nere musknappen eller Mellanslag för att rulla in\./g, 'Håll avtryckaren för att rulla in.'],
    [/Sikta med musen eller fingret\. Håll nere/g, 'Sikta med strålen. Håll avtryckaren'],
    [/F eller vänster musknapp/g, 'avtryckaren'],
    [/Shift springer/g, 'vänster avtryckare springer'], [/mellanslag hoppar/gi, 'höger spak-klick hoppar'],
    [/Shift ger boost/g, 'höger avtryckare ger boost'], [/mellanslag bromsar/gi, 'vänster avtryckare bromsar'],
    [/W A S D|WASD/g, 'vänster spak'],
    [/Klicka i bilden och rör musen för att se dig om\./g, 'Titta dig omkring, eller vrid skeppet med höger spak.'],
    [/klicka i bilden, rör musen och se dig omkring/g, 'titta dig omkring, eller vrid skeppet med höger spak'],
    [/Gå med WASD och rör musen för att se dig om\./g, 'Gå med vänster spak och vrid dig med höger spak.'],
    [/rör musen för att vrida skeppet \(Esc släpper musen\)/g, 'vrid skeppet med höger spak'],
    [/rör musen för att se dig om/g, 'vrid dig med höger spak'],
    [/dra med musen/gi, function (m) { return m.charAt(0) === 'D' ? 'Vrid med höger spak' : 'vrid med höger spak'; }],
    [/med musen/g, 'med strålen'], [/\(eller piltangenterna\)/g, ''], [/piltangenterna/g, 'höger spak'],
    [/\beller tryck E\b/g, 'eller tryck A/X'], [/\btryck E\b/g, 'tryck A/X'], [/\bTryck E\b/g, 'Tryck A/X'], [/\(E\)/g, '(A/X)'],
    [/Klicka på/g, 'Peka och tryck på'], [/klicka på/g, 'peka och tryck på'],
    [/ i knappraden uppe/g, ' i handledsmenyn (Y), under Instrument'],
    [/(knappen [^.]{1,30}?) uppe\b/g, '$1 i handledsmenyn (Y)'],
    [/(Tryck på [^.]{1,30}?) uppe\./g, '$1 i handledsmenyn (Y), under Instrument.'],
    [/mitt i bild/g, 'framför dig'],
    [/\s*·\s*tangent [A-ZÅÄÖ0-9]\b/g, ''], [/\s*\(tangent [A-ZÅÄÖ0-9]\)/g, ''],
    [/\s{2,}/g, ' ']
  ];
  var vrCache = new Map();
  function vrText(t) {
    if (!t || !X.on) return t;
    var c = vrCache.get(t); if (c != null) return c;
    var o = String(t); for (var i = 0; i < VR_RULES.length; i++) o = o.replace(VR_RULES[i][0], VR_RULES[i][1]);
    if (vrCache.size > 800) vrCache.clear(); vrCache.set(t, o); return o;
  }
  // hela repliker från 'say' (DOM-bubblan skriver ut tecken för tecken; i VR visas hela repliken direkt)
  var sayFull = [];
  HR.bus.on('say', function (p) { if (p && p.text) { sayFull.push(String(p.text)); if (sayFull.length > 8) sayFull.shift(); } });
  function fullSay(part) {
    for (var i = sayFull.length - 1; i >= 0; i--) if (sayFull[i].indexOf(part) === 0) return sayFull[i];
    return part;
  }

  // ======================================================================= textlayout
  var mctx = document.createElement('canvas').getContext('2d'), wrapCache = new Map();
  function wrap(text, font, maxW) {
    var key = font + '|' + maxW + '|' + text, c = wrapCache.get(key); if (c) return c;
    mctx.font = font; var out = [], paras = String(text).split('\n');
    for (var p = 0; p < paras.length; p++) {
      var words = paras[p].split(/\s+/), line = '';
      for (var i = 0; i < words.length; i++) {
        var w = words[i]; if (!w) continue;
        var test = line ? line + ' ' + w : w;
        if (mctx.measureText(test).width <= maxW || !line) {
          if (!line && mctx.measureText(w).width > maxW) {   // ett för långt ord: hacka det
            var part = ''; for (var k = 0; k < w.length; k++) { if (mctx.measureText(part + w[k]).width > maxW) { out.push(part); part = ''; } part += w[k]; } line = part;
          } else line = test;
        } else { out.push(line); line = w; }
      }
      out.push(line);
    }
    if (wrapCache.size > 600) wrapCache.clear();
    wrapCache.set(key, out); return out;
  }
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function clip(s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  // ======================================================================= panel
  // En panel = plan + canvas (W x H px). Innehållet ritas uppifrån; planets höjd och texturens utsnitt följer
  // använd höjd (ingen omallokering). Ritas bara om när signaturen (innehåll + hovring + scroll) ändras.
  function Panel(o) {
    var p = this; p.o = o; p.id = o.id || ('p' + X.panels.length);
    p.W = o.px || 1024; p.H = o.pxH || p.W; p.wm = o.width || 0.8; p.ppm = p.W / p.wm;   // pixlar per meter
    p.maxPx = Math.min(p.H, Math.round((o.maxH || p.H / p.ppm) * p.ppm));
    p.canvas = document.createElement('canvas'); p.canvas.width = p.W; p.canvas.height = p.H; p.ctx = p.canvas.getContext('2d');
    p.tex = new THREE.CanvasTexture(p.canvas); p.tex.minFilter = THREE.LinearFilter; p.tex.magFilter = THREE.LinearFilter; p.tex.generateMipmaps = false;
    try { if (HR.renderer && HR.renderer.capabilities) p.tex.anisotropy = Math.min(4, HR.renderer.capabilities.getMaxAnisotropy()); } catch (e) {}
    var mat = new THREE.MeshBasicMaterial({ map: p.tex, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false });
    mat.toneMapped = false;
    p.geoH = p.wm * p.H / p.W;
    p.mesh = new THREE.Mesh(new THREE.PlaneGeometry(p.wm, p.geoH), mat);
    p.mesh.renderOrder = RO + (o.order || 0); p.mesh.frustumCulled = false; p.mesh.visible = false; p.mesh.rotation.order = 'YXZ';
    p.mesh.userData.xrui = p;
    p.used = 0; p.hits = []; p.sig = ''; p.hoverKey = null; p.shown = false; p.dirty = true; p.data = null;
    if (HR.xr && HR.xr.LAYER != null) p.mesh.layers.set(HR.xr.LAYER);
    (o.parent || X.root).add(p.mesh);
    X.panels.push(p);
  }
  Panel.prototype.setUsed = function (px) {
    px = Math.max(8, Math.min(this.H, Math.ceil(px))); this.used = px;
    var f = px / this.H; this.tex.repeat.set(1, f); this.tex.offset.set(0, 1 - f);
    this.mesh.scale.set(1, f, 1); this.hm = this.geoH * f;
  };
  Panel.prototype.show = function (on) { on = !!on; this.shown = on; this.mesh.visible = on && X.on; };
  Panel.prototype.redraw = function () { this.dirty = true; };
  Panel.prototype.dispose = function () {
    var i = X.panels.indexOf(this); if (i >= 0) X.panels.splice(i, 1);
    if (this.mesh.parent) this.mesh.parent.remove(this.mesh);
    this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.tex.dispose();
  };
  // placering i huvudgruppen: yaw (grader, + = höger), y = överkant relativt ögat, dist
  Panel.prototype.place = function (yawDeg, yTop, dist) {
    var a = yawDeg * Math.PI / 180, hm = this.hm || 0.3, yc = yTop - hm / 2, m = this.mesh;
    m.position.set(Math.sin(a) * dist, yc, -Math.cos(a) * dist);
    m.rotation.set(Math.atan2(yc, dist) * 0.9, -a, 0);
  };
  // rendera block -> canvas. Returnerar signatur-jämförelse internt.
  Panel.prototype.render = function (blocks, opt) {
    opt = opt || {};
    var sig = blocksSig(blocks) + '|' + (this.hoverKey || '') + '|' + (opt.sig || '') + '|' + (X.scroll[this.id] || 0);
    if (!this.dirty && sig === this.sig) return false;
    this.sig = sig; this.dirty = false;
    drawBlocks(this, blocks, opt);
    this.tex.needsUpdate = true; ST.uploads++; ST.px += this.W * this.used;
    return true;
  };

  // ----------------------------------------------------------------------- block-renderare
  function blocksSig(bl) {
    var s = '';
    for (var i = 0; i < bl.length; i++) { var b = bl[i]; s += b.t + ':' + (b.text || b.label || '') + ':' + (b.on ? 1 : 0) + ':' + (b.value == null ? '' : b.value) + ':' + (b.frac == null ? '' : Math.round(b.frac * 50)) + (b.dis ? 'd' : '') + ';'; }
    return s;
  }
  // skala: alla mått i px för en 1024 px bred panel, skalas med panelens bredd
  function drawBlocks(p, blocks, opt) {
    var ctx = p.ctx, W = p.W, k = W / 1024 * (opt.scale || 1), pad = Math.round(30 * k), gap = Math.round(14 * k);
    var F = { h: '700 ' + Math.round(46 * k) + 'px ' + FONT_D, p: '500 ' + Math.round(38 * k) + 'px ' + FONT, small: '500 ' + Math.round(34 * k) + 'px ' + FONT,
      btn: '600 ' + Math.round(36 * k) + 'px ' + FONT, who: '700 ' + Math.round(30 * k) + 'px ' + FONT_D };
    var LH = { h: Math.round(56 * k), p: Math.round(48 * k), small: Math.round(43 * k), btn: Math.round(44 * k) };
    var accent = opt.accent || COL.amber;
    // 1) mät layout (med plats för rullknappar om det behövs)
    var maxPx = p.maxPx, hasHead = !!opt.title || !!opt.close;
    var headH = hasHead ? Math.round(84 * k) : 0;
    function layout(contentW) {
      var items = [], y = 0, x = 0, rowH = 0;
      function newline() { if (x > 0) { y += rowH + gap; x = 0; rowH = 0; } }
      for (var i = 0; i < blocks.length; i++) {
        var b = blocks[i], it = { b: b };
        if (b.t === 'h' || b.t === 'p' || b.t === 'small' || b.t === 'who') {
          newline(); var f = b.t === 'who' ? F.who : (F[b.t] || F.p), lh = b.t === 'who' ? LH.small : (LH[b.t] || LH.p);
          it.lines = wrap(vrText(b.text || ''), f, contentW); if (it.lines.length > 40) it.lines = it.lines.slice(0, 40);
          it.font = f; it.lh = lh; it.x = 0; it.y = y; it.w = contentW; it.h = it.lines.length * lh; y += it.h + gap;
        } else if (b.t === 'btn') {
          var label = b.label || b.text || '…', bw;
          mctx.font = F.btn; var tw = mctx.measureText(label).width + 56 * k;
          if (b.cell) {
            bw = contentW * b.cell - gap; if (x > 0 && x + bw > contentW + 1) newline();
            it.lines = [label]; it.x = x; it.y = y; it.w = bw; it.h = Math.round(80 * k); x += bw + gap; rowH = Math.max(rowH, it.h);
          } else if (b.inline && tw < contentW * 0.48) {
            bw = Math.max(tw, 120 * k); if (x > 0 && x + bw > contentW) newline();
            it.lines = [label]; it.x = x; it.y = y; it.w = bw; it.h = Math.round(74 * k); x += bw + gap; rowH = Math.max(rowH, it.h);
          } else {
            newline(); it.lines = wrap(vrText(label), F.btn, contentW - 56 * k); if (it.lines.length > 4) it.lines = it.lines.slice(0, 4);
            it.x = 0; it.y = y; it.w = contentW; it.h = Math.max(Math.round(74 * k), it.lines.length * LH.btn + 26 * k); y += it.h + gap;
          }
        } else if (b.t === 'chk' || b.t === 'range' || b.t === 'sel') {
          newline(); var ctlW = b.t === 'chk' ? 190 * k : 300 * k;
          it.lines = wrap(vrText(b.label || ''), F.p, contentW - ctlW - 20 * k).slice(0, 3);
          it.x = 0; it.y = y; it.w = contentW; it.h = Math.max(Math.round(78 * k), it.lines.length * LH.p + 20 * k); it.ctlW = ctlW; y += it.h + gap;
        } else if (b.t === 'bar') {
          newline(); it.x = 0; it.y = y; it.w = contentW; it.h = Math.round((b.label ? 80 : 34) * k); y += it.h + gap;
        } else if (b.t === 'img') {
          newline(); var src = b.src, sw = src && src.width || 1, sh = src && src.height || 1, iw = contentW, ih = iw * sh / sw;
          var lim = maxPx * 0.42; if (ih > lim) { ih = lim; iw = ih * sw / sh; }
          it.x = (contentW - iw) / 2; it.y = y; it.w = iw; it.h = ih; y += ih + gap;
        } else if (b.t === 'sep') { newline(); it.x = 0; it.y = y + 4 * k; it.w = contentW; it.h = 2; y += 18 * k; }
        else continue;
        items.push(it);
      }
      newline();
      return { items: items, h: Math.max(0, y - gap) };
    }
    var cw = W - pad * 2, L = layout(cw), avail = maxPx - headH - pad * 2, scrolling = false;
    if (L.h > avail && !opt.noScroll) { scrolling = true; cw = W - pad * 2 - Math.round(110 * k); L = layout(cw); }
    var used = scrolling ? maxPx : Math.min(maxPx, headH + pad * 2 + L.h);
    var sMax = scrolling ? Math.max(0, L.h - avail) : 0, sc = U.clamp(X.scroll[p.id] || 0, 0, sMax); X.scroll[p.id] = sc;
    // 2) rita
    ctx.clearRect(0, 0, W, p.H);
    var bw = Math.max(3, Math.round(4 * k));
    rr(ctx, bw / 2, bw / 2, W - bw, used - bw, 26 * k); ctx.fillStyle = opt.bg || COL.bg; ctx.fill(); ctx.lineWidth = bw; ctx.strokeStyle = opt.border || COL.line; ctx.stroke();
    if (opt.stripe) { ctx.fillStyle = opt.stripe; rr(ctx, bw, bw + 18 * k, 10 * k, used - bw * 2 - 36 * k, 5 * k); ctx.fill(); }
    var hits = []; p.hits = hits;
    if (hasHead) {
      if (opt.title) { ctx.font = F.h; ctx.fillStyle = accent; ctx.textBaseline = 'middle'; ctx.fillText(clip(opt.title, 40), pad, headH / 2 + 8 * k, W - pad * 2 - (opt.close ? 220 * k : 0)); }
      if (opt.close) {
        var cwid = 200 * k, cx = W - pad - cwid, cy = 14 * k, ch = headH - 18 * k, hk = 'close';
        drawBtn(ctx, cx, cy, cwid, ch, ['✕ Stäng'], p.hoverKey === hk, F.btn, LH.btn, k, false, false);
        hits.push({ x: cx, y: cy, w: cwid, h: ch, key: hk, fn: opt.close });
      }
      ctx.fillStyle = 'rgba(255,179,71,0.25)'; ctx.fillRect(pad, headH, W - pad * 2, Math.max(1, 2 * k));
    }
    var top = headH + pad, viewB = used - pad;
    ctx.save(); ctx.beginPath(); ctx.rect(0, top - 4, W, viewB - top + 8); ctx.clip();
    for (var i = 0; i < L.items.length; i++) {
      var it = L.items[i], b = it.b, x0 = pad + it.x, y0 = top + it.y - sc;
      if (y0 + it.h < top - 2 || y0 > viewB + 2) continue;
      var key = 'b' + i, hov = p.hoverKey === key;
      ctx.textBaseline = 'alphabetic';
      if (it.lines && (b.t === 'h' || b.t === 'p' || b.t === 'small' || b.t === 'who')) {
        ctx.font = it.font; ctx.fillStyle = b.color || (b.t === 'h' ? COL.text : b.t === 'small' ? COL.dim : b.t === 'who' ? accent : COL.text);
        for (var j = 0; j < it.lines.length; j++) ctx.fillText(it.lines[j], x0, y0 + (j + 0.78) * it.lh);
        if (b.onClick) hits.push({ x: x0, y: y0, w: it.w, h: it.h, key: key, fn: b.onClick, label: b.text });
      } else if (b.t === 'btn') {
        drawBtn(ctx, x0, y0, it.w, it.h, it.lines, hov, F.btn, LH.btn, k, b.on, b.dis, b.kbd);
        if (!b.dis && b.onClick) hits.push({ x: x0, y: y0, w: it.w, h: it.h, key: key, fn: b.onClick, label: it.lines.join(' ') });
      } else if (b.t === 'chk' || b.t === 'range' || b.t === 'sel') {
        ctx.fillStyle = 'rgba(255,255,255,0.045)'; rr(ctx, x0, y0, it.w, it.h, 14 * k); ctx.fill();
        ctx.font = F.p; ctx.fillStyle = COL.text;
        var ty = y0 + it.h / 2 - (it.lines.length - 1) * LH.p / 2 + 13 * k;
        for (var q = 0; q < it.lines.length; q++) ctx.fillText(it.lines[q], x0 + 18 * k, ty + q * LH.p);
        var cx2 = x0 + it.w - it.ctlW - 10 * k, cy2 = y0 + 10 * k, ch2 = it.h - 20 * k;
        if (b.t === 'chk') {
          var hk2 = key + 't', h2 = p.hoverKey === hk2;
          rr(ctx, cx2, cy2, it.ctlW, ch2, ch2 / 2); ctx.fillStyle = b.on ? (h2 ? '#9cf7b8' : COL.ok) : (h2 ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.16)'); ctx.fill();
          ctx.beginPath(); ctx.arc(b.on ? cx2 + it.ctlW - ch2 / 2 : cx2 + ch2 / 2, cy2 + ch2 / 2, ch2 / 2 - 6 * k, 0, 7); ctx.fillStyle = '#fff'; ctx.fill();
          ctx.font = F.small; ctx.fillStyle = b.on ? '#0b2414' : COL.text; ctx.textAlign = 'center'; ctx.fillText(b.on ? 'PÅ' : 'AV', b.on ? cx2 + it.ctlW * 0.36 : cx2 + it.ctlW * 0.64, cy2 + ch2 / 2 + 11 * k); ctx.textAlign = 'left';
          hits.push({ x: x0, y: y0, w: it.w, h: it.h, key: hk2, fn: b.onClick, label: b.label });
        } else {
          var bwid = 72 * k, mid = it.ctlW - bwid * 2, hkm = key + 'm', hkp = key + 'p';
          drawBtn(ctx, cx2, cy2, bwid, ch2, [b.t === 'sel' ? '◀' : '−'], p.hoverKey === hkm, F.h, LH.h, k, false, false);
          drawBtn(ctx, cx2 + it.ctlW - bwid, cy2, bwid, ch2, [b.t === 'sel' ? '▶' : '+'], p.hoverKey === hkp, F.h, LH.h, k, false, false);
          ctx.font = F.btn; ctx.fillStyle = COL.amber; ctx.textAlign = 'center';
          ctx.fillText(clip(b.value == null ? '' : b.value, 14), cx2 + bwid + mid / 2, cy2 + ch2 / 2 + 11 * k, mid - 6 * k); ctx.textAlign = 'left';
          if (b.minus) hits.push({ x: cx2 - 6 * k, y: y0, w: bwid + 12 * k, h: it.h, key: hkm, fn: b.minus });
          if (b.plus) hits.push({ x: cx2 + it.ctlW - bwid - 6 * k, y: y0, w: bwid + 16 * k, h: it.h, key: hkp, fn: b.plus });
        }
      } else if (b.t === 'bar') {
        var by = y0;
        if (b.label) { ctx.font = F.small; ctx.fillStyle = COL.dim; ctx.fillText(b.label, x0, y0 + 32 * k); by = y0 + 46 * k; }
        ctx.fillStyle = 'rgba(255,255,255,0.12)'; rr(ctx, x0, by, it.w, 26 * k, 13 * k); ctx.fill();
        ctx.fillStyle = b.color || COL.cold; rr(ctx, x0, by, Math.max(26 * k, it.w * U.clamp(b.frac || 0, 0, 1)), 26 * k, 13 * k); ctx.fill();
        if (b.mark != null) { ctx.fillStyle = COL.amber; ctx.fillRect(x0 + it.w * U.clamp(b.mark, 0, 1) - 3 * k, by - 6 * k, 6 * k, 38 * k); }
      } else if (b.t === 'img') {
        try { ctx.drawImage(b.src, x0, y0, it.w, it.h); } catch (e) {}
        ctx.lineWidth = Math.max(2, 3 * k); ctx.strokeStyle = hov ? COL.btnHi : 'rgba(255,255,255,0.2)'; ctx.strokeRect(x0, y0, it.w, it.h);
        if (b.onPoint) hits.push({ x: x0, y: y0, w: it.w, h: it.h, key: key, img: true, fn: b.onPoint });
      } else if (b.t === 'sep') { ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fillRect(x0, y0, it.w, it.h); }
    }
    ctx.restore();
    if (scrolling) {
      var sx = W - pad - 96 * k, bh = (viewB - top - 20 * k) / 2;
      drawBtn(ctx, sx, top, 96 * k, bh, ['▲'], p.hoverKey === 'su', F.h, LH.h, k, false, sc <= 0);
      drawBtn(ctx, sx, top + bh + 20 * k, 96 * k, bh, ['▼'], p.hoverKey === 'sd', F.h, LH.h, k, false, sc >= sMax);
      var step = avail * 0.7, pid = p.id;
      if (sc > 0) hits.push({ x: sx, y: top, w: 96 * k, h: bh, key: 'su', fn: function () { X.scroll[pid] = Math.max(0, (X.scroll[pid] || 0) - step); p.dirty = true; } });
      if (sc < sMax) hits.push({ x: sx, y: top + bh + 20 * k, w: 96 * k, h: bh, key: 'sd', fn: function () { X.scroll[pid] = Math.min(sMax, (X.scroll[pid] || 0) + step); p.dirty = true; } });
      // läge
      var trackH = viewB - top, f0 = sc / (L.h || 1), f1 = Math.min(1, (sc + avail) / (L.h || 1));
      ctx.fillStyle = 'rgba(255,179,71,0.5)'; ctx.fillRect(sx - 16 * k, top + trackH * f0, 6 * k, Math.max(10, trackH * (f1 - f0)));
    }
    // klipp träffytor till synligt område (utom huvud och rullknappar)
    for (var h = hits.length - 1; h >= 0; h--) { var r = hits[h]; if (r.key === 'close' || r.key === 'su' || r.key === 'sd') continue; if (r.y + r.h < top || r.y > viewB) hits.splice(h, 1); }
    p.setUsed(used);
  }
  function drawBtn(ctx, x, y, w, h, lines, hov, font, lh, k, on, dis, kbd) {
    var r = Math.min(18 * k, h / 2);
    rr(ctx, x, y, w, h, r);
    ctx.fillStyle = dis ? 'rgba(255,255,255,0.04)' : hov ? COL.btnHi : on ? 'rgba(111,230,255,0.22)' : COL.btn; ctx.fill();
    ctx.lineWidth = Math.max(2, 3 * k); ctx.strokeStyle = dis ? 'rgba(255,255,255,0.15)' : hov ? '#ffe2b0' : on ? COL.cold : 'rgba(255,179,71,0.6)'; ctx.stroke();
    ctx.font = font; ctx.fillStyle = dis ? 'rgba(255,255,255,0.35)' : hov ? COL.btnHiText : COL.text; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var x0 = x + w / 2;
    if (kbd) {
      ctx.font = '700 ' + Math.round(26 * k) + 'px ' + FONT_D; var kw = Math.max(54 * k, ctx.measureText(kbd).width + 22 * k);
      rr(ctx, x + 16 * k, y + h / 2 - 22 * k, kw, 44 * k, 8 * k); ctx.fillStyle = hov ? 'rgba(0,0,0,0.25)' : 'rgba(255,179,71,0.85)'; ctx.fill();
      ctx.fillStyle = hov ? COL.btnHiText : '#1a1206'; ctx.fillText(kbd, x + 16 * k + kw / 2, y + h / 2 + 1);
      ctx.font = font; ctx.fillStyle = dis ? 'rgba(255,255,255,0.35)' : hov ? COL.btnHiText : COL.text; x0 = x + 16 * k + kw + (w - 16 * k - kw) / 2;
    }
    var n = lines.length, y0 = y + h / 2 - (n - 1) * lh / 2;
    for (var i = 0; i < n; i++) ctx.fillText(lines[i], x0, y0 + i * lh + 2, w - 24 * k);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  // ======================================================================= DOM-läsning (generisk spegel)
  function visibleEl(e) { return !!(e && e.isConnected && e.getClientRects().length && !e.classList.contains('hide')); }
  function txt(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
  // text med mellanrum mellan element (textContent klistrar ihop "Saturnus ringar" + "verklig plats")
  function deepText(e) {
    if (!e) return ''; var out = [];
    (function w(n, d) { for (var c = n.firstChild; c; c = c.nextSibling) { if (c.nodeType === 3) out.push(c.nodeValue); else if (c.nodeType === 1 && d < 12 && c.tagName !== 'STYLE' && c.tagName !== 'SCRIPT' && !c.classList.contains('hide')) w(c, d + 1); } })(e, 0);
    return txt(out.join(' '));
  }
  var BLOCK_TAGS = /^(P|DIV|LI|UL|OL|SECTION|ARTICLE|HEADER|FOOTER|DL|DT|DD|TABLE|TR|TD|TH|FIGURE|FIGCAPTION|BLOCKQUOTE|NAV|ASIDE|MAIN|FORM|FIELDSET|DETAILS|PRE|HR|LABEL)$/;
  function isClickable(e, tag, cs, pcur) {
    if (tag === 'BUTTON' || tag === 'SUMMARY' || (tag === 'A' && e.hasAttribute('href'))) return true;
    var role = e.getAttribute('role');
    if (role === 'button' || role === 'tab' || role === 'menuitem' || role === 'option' || role === 'switch' || role === 'link') return true;
    if (typeof e.onclick === 'function') return true;
    var c = cs.cursor; return (c === 'pointer' || c === 'grab') && c !== pcur && tag !== 'LABEL';
  }
  function labelOf(e) {
    var t = deepText(e);
    if (!t || t === '×' || t === '✕') { var al = e.getAttribute('aria-label') || e.getAttribute('title') || ''; if (al) t = al; else if (t) t = 'Stäng'; }
    return t;
  }
  // klick på riktigt DOM-element. Knappar: el.click(). Övrigt: pekarsekvens med koordinater (val-sedan-tryck-mönster).
  var pid = 47;
  function tap(e, fx, fy) {
    if (!e || !e.isConnected) return;
    var tag = e.tagName;
    if (tag === 'INPUT' && fx == null) { e.click(); return; }
    if (e.disabled) return;
    var r = e.getBoundingClientRect(), x = r.left + r.width * (fx == null ? 0.5 : fx), y = r.top + r.height * (fy == null ? 0.5 : fy);
    var base = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: pid, pointerType: 'mouse', isPrimary: true, button: 0, view: window };
    function fire(type, C, extra) { var ev; try { ev = new C(type, Object.assign({}, base, extra || {})); } catch (x2) { ev = new MouseEvent(type, Object.assign({}, base, extra || {})); } e.dispatchEvent(ev); }
    var PE = window.PointerEvent || MouseEvent;
    fire('pointerdown', PE, { buttons: 1 }); fire('mousedown', MouseEvent, { buttons: 1 });
    fire('pointerup', PE, { buttons: 0 }); fire('mouseup', MouseEvent, { buttons: 0 }); fire('click', MouseEvent, { buttons: 0 });
  }
  function fireInput(e) { try { e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); } catch (x) {} }

  // DOM -> block. Begränsat (max ~160 block, djup 30) och bara när roten ändrats (MutationObserver) eller 1 gång/s.
  function readDom(root) {
    var out = [], cur = '', curDim = false, closeFn = null, n = 0;
    function flush() { var t = txt(cur); if (t) out.push({ t: curDim ? 'small' : 'p', text: t }); cur = ''; curDim = false; }
    function popLabel(max) { var l = out[out.length - 1]; if (cur) { flush(); l = out[out.length - 1]; } if (l && (l.t === 'p' || l.t === 'small') && l.text.length <= (max || 60)) { out.pop(); return l.text; } return ''; }
    function walk(node, depth, dim, pcur) {
      if (depth > 30 || n > 520) return;
      for (var c = node.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) { var v = c.nodeValue; if (v && /\S/.test(v)) { if (dim && !curDim && !txt(cur)) curDim = true; cur += ' ' + v; } continue; }
        if (c.nodeType !== 1) continue;
        var tag = c.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEMPLATE' || tag === 'svg' || tag === 'SVG' || tag === 'NOSCRIPT') continue;
        if (c.getAttribute('aria-hidden') === 'true' || c.classList.contains('hide')) continue;
        var cs = getComputedStyle(c);
        if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) continue;
        n++;
        if (tag === 'CANVAS') { if (c.width >= 80 && c.height >= 40 && c.getClientRects().length) { flush(); out.push(imgBlock(c)); } continue; }
        if (tag === 'INPUT') { flush(); inputBlock(c, out, popLabel); continue; }
        if (tag === 'SELECT') { flush(); selectBlock(c, out, popLabel); continue; }
        if (tag === 'TEXTAREA') continue;
        if (isClickable(c, tag, cs, pcur)) {
          var role = c.getAttribute('role'), lab = labelOf(c);
          var raw = txt(c.textContent), al0 = c.getAttribute('aria-label') || '';
          if (raw === '×' || raw === '✕' || (raw.length <= 1 && /^stäng|^avsluta samtalet/i.test(al0))) { if (!closeFn) closeFn = (function (e) { return function () { tap(e); }; })(c); continue; }
          flush();
          if (role === 'switch' || c.hasAttribute('aria-pressed') && !txt(c.textContent)) {
            var on = c.getAttribute('aria-checked') === 'true' || c.getAttribute('aria-pressed') === 'true';
            var al = c.getAttribute('aria-label') || ''; var pl = popLabel(80); out.push({ t: 'chk', label: pl || al || 'Av/på', on: on, onClick: (function (e) { return function () { tap(e); }; })(c) }); continue;
          }
          if (!lab) continue;
          var sel = c.getAttribute('aria-selected') === 'true' || c.getAttribute('aria-checked') === 'true' || c.getAttribute('aria-pressed') === 'true' || /(^|\s)(on|active|sel|selected|cur|current)(\s|$)/.test(c.className);
          var dis = c.disabled || c.getAttribute('aria-disabled') === 'true';
          var inl = role === 'tab' || lab.length < 22;
          out.push({ t: 'btn', label: clip(lab, 140), on: sel, dis: dis, inline: inl, onClick: (function (e) { return function () { tap(e); }; })(c) });
          continue;
        }
        if (/^H[1-4]$/.test(tag)) { flush(); var ht = deepText(c); if (ht) out.push({ t: 'h', text: clip(ht, 120) }); continue; }
        var blk = BLOCK_TAGS.test(tag) || /^(block|flex|grid|list-item|table|table-row|flow-root)$/.test(cs.display);
        var dimHere = dim || tag === 'SMALL' || /(^|\s)(dim|small|sub|note|fine|hint)(\s|$)/.test(c.className || '');
        if (blk) flush();
        if (tag === 'BR') { cur += '\n'; continue; }
        walk(c, depth + 1, dimHere, cs.cursor);
        if (blk) flush();
      }
    }
    walk(root, 0, false, getComputedStyle(root).cursor); flush();
    // korta textbitar i följd (statistikrutor: "1", "Kadett", "Pilotnivå") slås ihop till en rad
    var merged = [];
    for (var i = 0; i < out.length; i++) {
      var b = out[i], prev = merged[merged.length - 1];
      if (prev && (b.t === 'p' || b.t === 'small') && (prev.t === 'p' || prev.t === 'small') && !b.onClick && !prev.onClick && b.text.length <= 28 && prev._short && prev.text.length < 70) {
        prev.text += '  ·  ' + b.text; if (b.t === 'p') prev.t = 'p'; continue;
      }
      if ((b.t === 'p' || b.t === 'small') && b.text.length <= 28) b._short = true;
      merged.push(b);
    }
    out = merged;
    // slå ihop rubrik-dubbletter och tomma rader
    return { blocks: out.slice(0, 320), close: closeFn };
  }
  function imgBlock(c) {
    return { t: 'img', src: c, text: 'img' + c.width + 'x' + c.height, onPoint: function (fx, fy) { tap(c, fx, fy); } };
  }
  function inputBlock(c, out, popLabel) {
    var ty = (c.type || 'text').toLowerCase(), al = c.getAttribute('aria-label') || '';
    if (ty === 'range') {
      var pl = popLabel(80), lab = al || pl || 'Reglage', val = pl && al && pl.indexOf(al) === 0 ? txt(pl.slice(al.length)) : '';
      var min = +c.min || 0, max = c.max === '' ? 100 : +c.max, st = c.step && c.step !== 'any' ? +c.step : (max - min) / 20;
      var stepN = Math.max(st, (max - min) / 50);   // grova steg: ett tryck ska märkas
      stepN = Math.round(stepN / st) * st || st;
      if (!val) val = String(Math.round(+c.value * 100) / 100);
      out.push({ t: 'range', label: lab, value: val, minus: function () { c.value = Math.max(min, +c.value - stepN); fireInput(c); }, plus: function () { c.value = Math.min(max, +c.value + stepN); fireInput(c); } });
    } else if (ty === 'checkbox' || ty === 'radio') {
      var pl2 = popLabel(80); out.push({ t: 'chk', label: al || pl2 || txt(c.parentNode && c.parentNode.textContent) || 'Val', on: !!c.checked, onClick: function () { c.click(); } });
    } else if (ty === 'button' || ty === 'submit') {
      out.push({ t: 'btn', label: c.value || al || 'OK', onClick: function () { c.click(); } });
    } else if (ty !== 'hidden') {
      out.push({ t: 'btn', label: '⌨  ' + (al || c.placeholder || 'Skriv') + (c.value ? ': ' + c.value : ''), onClick: function () { X.kbd = { el: c }; X.scroll.sheet = 0; } });
    }
  }
  function selectBlock(c, out, popLabel) {
    var pl = popLabel(80), opts = c.options, i = c.selectedIndex;
    function go(d) { var n2 = opts.length; if (!n2) return; c.selectedIndex = (c.selectedIndex + d + n2) % n2; fireInput(c); }
    out.push({ t: 'sel', label: c.getAttribute('aria-label') || pl || 'Välj', value: i >= 0 && opts[i] ? txt(opts[i].text) : '', minus: function () { go(-1); }, plus: function () { go(1); } });
  }

  // vilket DOM-fönster ska speglas? Högst prioritet först.
  function findSheet() {
    var e = document.querySelector('.settings-ov:not(.hide) .settings-card'); if (e && visibleEl(e)) return e;
    var m = document.getElementById('modal'); if (m && !m.classList.contains('hide')) { e = m.querySelector('.mcard') || m.firstElementChild; if (e && visibleEl(e)) return e; }
    var dl = document.querySelectorAll('[role=dialog]'), best = null, bz = -1e9;
    for (var i = 0; i < dl.length; i++) {
      var d = dl[i]; if (!visibleEl(d) || d.closest('#modal') || d.closest('.settings-ov')) continue;
      var cs = getComputedStyle(d); if (cs.visibility === 'hidden' || +cs.opacity < 0.05) continue;
      var z = parseInt(getComputedStyle(d.closest('body > *') || d).zIndex, 10) || 0; if (z >= bz) { bz = z; best = d; }
    }
    if (best) return best;
    e = document.querySelector('.ronnyeva-choice.on'); if (e && visibleEl(e)) return e;
    e = document.querySelector('#panels > .panel:not(.hide)'); if (e && visibleEl(e)) return e;
    e = document.querySelector('.ronnyeva-obj.on'); if (e && visibleEl(e)) return e;
    return null;
  }
  // samtal (dialog.js): kompakt — namn, taggar, replik, ledtråd, svarsalternativ (porträttet hoppas över)
  function readDialog(el) {
    var out = [], q = function (s2) { return el.querySelector(s2); };
    var tags = el.querySelectorAll('.dialog-tag'), tl = [];
    for (var i = 0; i < tags.length; i++) { var t = deepText(tags[i]); if (t) tl.push(t); }
    if (tl.length) out.push({ t: 'small', text: tl.join(' · ') });
    var te = q('.dialog-text'), tt = deepText(te);
    if (tt) out.push({ t: 'p', text: tt, onClick: function () { tap(te); } });
    var hi = q('.dialog-hint'); if (hi && visibleEl(hi)) { var ht = deepText(hi); if (ht) out.push({ t: 'small', text: ht }); }
    var ops = el.querySelectorAll('.dialog-opts button'), n = 0;
    for (var j = 0; j < ops.length; j++) {
      var b = ops[j]; if (!visibleEl(b)) continue; n++;
      var lab = deepText(b);
      out.push({ t: 'btn', label: clip(lab, 160), on: b.classList.contains('cont'), onClick: (function (e) { return function () { tap(e); }; })(b) });
    }
    var rel = el.querySelector('.dialog-rel'); if (rel && visibleEl(rel)) { var r2 = readDom(rel); out = out.concat(r2.blocks); }
    var x = q('.dialog-x');
    return { blocks: out, close: x && visibleEl(x) ? function () { tap(x); } : null, title: deepText(q('.dialog-name')) || 'Samtal' };
  }
  function sheetTitle(el) {
    var h = el.querySelector('.phead h2, .settings-head h2, h2, h3, .dialog-name');
    var t = h ? txt(h.textContent) : ''; if (!t) t = el.getAttribute('aria-label') || '';
    return t;
  }

  // ======================================================================= paneler som byggs vid första VR-start
  var P = {};
  function build() {
    if (X.built) return; X.built = true;
    X.root = new THREE.Group(); X.root.name = 'xrui-root';
    X.head = new THREE.Group(); X.root.add(X.head);   // följer blicken lättjefullt
    P.sheet = new Panel({ id: 'sheet', width: 1.3, px: 1024, pxH: 1024, maxH: 1.12, parent: X.head, order: 5 });
    P.bubble = new Panel({ id: 'bubble', width: 0.78, px: 768, pxH: 768, parent: X.head, order: 3 });
    P.toast = new Panel({ id: 'toast', width: 0.72, px: 768, pxH: 512, maxH: 0.42, parent: X.head, order: 3 });
    P.goal = new Panel({ id: 'goal', width: 0.7, px: 768, pxH: 512, parent: X.head, order: 3 });
    P.info = new Panel({ id: 'info', width: 0.9, px: 1024, pxH: 512, parent: X.head, order: 4 });
    P.prompt = new Panel({ id: 'prompt', width: 0.9, px: 1024, pxH: 512, parent: X.head, order: 6 });
    P.wrist = new Panel({ id: 'wrist', width: 0.30, px: 640, pxH: 1024, maxH: 0.42, parent: X.root, order: 20 });
    P.wtab = new Panel({ id: 'wtab', width: 0.16, px: 384, pxH: 128, parent: X.root, order: 19 });
    // markör där strålen träffar en panel
    var cc = document.createElement('canvas'); cc.width = cc.height = 64; var g = cc.getContext('2d');
    var gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,220,160,0.95)'); gr.addColorStop(0.6, 'rgba(255,179,71,0.35)'); gr.addColorStop(1, 'rgba(255,179,71,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    var ctex = new THREE.CanvasTexture(cc);
    ['left', 'right'].forEach(function (h) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: ctex, transparent: true, depthTest: false, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
      m.material.toneMapped = false; m.renderOrder = RO + 50; m.frustumCulled = false; m.visible = false; X.root.add(m); X.cursor[h] = m;
    });
    // osynlig tick-krok: körs även när pausmenyn plockat bort modulernas update()
    var dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
    var dm = new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false }); dm.colorWrite = false;
    X.dummy = new THREE.Mesh(dg, dm); X.dummy.frustumCulled = false; X.dummy.name = 'xrui-tick';
    X.dummy.onBeforeRender = function () { tick(); };
    // egna paneler som skapats innan VR
    pending.forEach(function (f) { try { f(); } catch (e) { fail('panel', e); } }); pending.length = 0;
  }
  var pending = [];

  // ======================================================================= start / stopp
  function vrCam() { return (HR.xr && HR.xr.camera) || HR.camera; }
  function spaceOf() { var c = vrCam(); return (c && c.parent) || (HR.xr && HR.xr.rig) || HR.scene; }
  function layerAll() {   // xr.js ritar lager 5 sist, efter rensat djup
    var L = HR.xr && HR.xr.LAYER; if (L == null || !X.root) return;
    X.root.traverse(function (o) { o.layers.set(L); });
  }
  function start() {
    if (X.on) return;
    try {
      build();
      var space = spaceOf();   // betraktarens pose är relativ VR-kamerans förälder (riggen)
      X.space = space; space.add(X.root); layerAll();
      if (X.dummy.parent !== HR.scene) HR.scene.add(X.dummy);
      X.on = true; X.recenterReq = true; X.sheetEl = null; X.lastTick = 0;
      X.panels.forEach(function (p) { p.mesh.visible = p.shown; p.dirty = true; });
      HR.bus.emit('xrui:visible', { on: true });
    } catch (e) { fail('start', e); }
  }
  function stop() {
    if (!X.on) return;
    X.on = false;
    try {
      if (X.root && X.root.parent) X.root.parent.remove(X.root);
      if (X.dummy && X.dummy.parent) X.dummy.parent.remove(X.dummy);
      X.panels.forEach(function (p) { p.mesh.visible = false; });
      if (X.sheetObs) { X.sheetObs.disconnect(); X.sheetObs = null; }
      X.sheetEl = null; X.wrist.open = false; X.hover.left = X.hover.right = null;
      bridgeEnd();
      HR.bus.emit('xrui:visible', { on: false });
    } catch (e) { fail('stop', e); }
  }

  // ======================================================================= huvud / kontroller i rymdens lokala koordinater
  var headM = new THREE.Matrix4();
  function readHead() {
    var xr = HR.renderer && HR.renderer.xr, got = false;
    try {
      if (xr && xr.isPresenting && xr.getFrame && xr.getReferenceSpace) {
        var fr = xr.getFrame(), rs = xr.getReferenceSpace();
        if (fr && rs) { var pose = fr.getViewerPose(rs); if (pose) { headM.fromArray(pose.transform.matrix); got = true; } }
      }
    } catch (e) { got = false; }
    if (!got) {
      var cam = vrCam(); if (!cam) return false;
      if (cam.parent === X.space) { if (cam.matrixAutoUpdate) cam.updateMatrix(); headM.copy(cam.matrix); }
      else { X.space.updateMatrixWorld(); cam.updateMatrixWorld(); tmpM.copy(X.space.matrixWorld).invert(); headM.multiplyMatrices(tmpM, cam.matrixWorld); }
    }
    headM.decompose(X.headPos, tmpQ, tmpS);
    fwd.set(0, 0, -1).applyQuaternion(tmpQ);
    X.headYaw = Math.atan2(-fwd.x, -fwd.z);
    X.headQ.copy(tmpQ);
    return true;
  }
  // matris från obj till X.space (via .matrix-kedjan). false om obj inte ligger under space.
  function relMatrix(obj, out) {
    out.identity(); var o = obj;
    while (o && o !== X.space) { if (o.matrixAutoUpdate) o.updateMatrix(); out.premultiply(o.matrix); o = o.parent; }
    return o === X.space;
  }
  function controller(hand) {
    var cs = HR.xr && HR.xr.controllers; if (!cs) return null;
    for (var i = 0; i < cs.length; i++) if (cs[i] && cs[i].hand === hand) return cs[i];
    return null;
  }
  function localRay(hand, given) {
    var c = controller(hand);
    if (!given && c && c.ray && relMatrix(c.ray, tmpM)) {
      rayO.setFromMatrixPosition(tmpM); rayD.set(0, 0, -1).transformDirection(tmpM); return true;
    }
    var r = given; if (!r) { try { r = HR.xr && HR.xr.ray ? HR.xr.ray(hand) : null; } catch (e) { r = null; } }
    if (!r || !r.origin || !r.dir) return false;
    X.space.updateMatrixWorld(); tmpM.copy(X.space.matrixWorld).invert();
    rayO.copy(r.origin).applyMatrix4(tmpM); rayD.copy(r.dir).transformDirection(tmpM);
    return true;
  }
  // träff mot paneler: plan z=0 i panelens lokala rum
  var inv = new THREE.Matrix4(), lo = new THREE.Vector3(), ld = new THREE.Vector3();
  function hitTest() {
    var best = null;
    for (var i = 0; i < X.panels.length; i++) {
      var p = X.panels[i]; if (!p.mesh.visible || !p.used) continue;
      if (!relMatrix(p.mesh, tmpM2)) continue;
      inv.copy(tmpM2).invert();
      lo.copy(rayO).applyMatrix4(inv); ld.copy(rayD).transformDirection(inv);
      if (Math.abs(ld.z) < 1e-6) continue;
      var t = -lo.z / ld.z; if (t <= 0) continue;
      var hx = lo.x + ld.x * t, hy = lo.y + ld.y * t, hw = p.wm / 2, hh = p.geoH / 2;
      if (hx < -hw || hx > hw || hy < -hh || hy > hh) continue;
      // avstånd i space-enheter
      var pt = tmpV2.set(hx, hy, 0).applyMatrix4(tmpM2), dist = pt.distanceTo(rayO);
      var pri = p.mesh.renderOrder;
      if (!best || pri > best.pri || (pri === best.pri && dist < best.dist)) {
        best = { p: p, x: (hx / p.wm + 0.5) * p.W, y: (0.5 - hy / p.geoH) * p.used, dist: dist, pri: pri, point: pt.clone() };
      }
    }
    if (best) {   // radträff
      var hs = best.p.hits; best.hit = null;
      for (var j = hs.length - 1; j >= 0; j--) { var r = hs[j]; if (best.x >= r.x && best.x <= r.x + r.w && best.y >= r.y && best.y <= r.y + r.h) { best.hit = r; break; } }
    }
    return best;
  }
  function haptic(hand, s, ms) { try { if (HR.xr && HR.xr.haptic) HR.xr.haptic(hand, s, ms); } catch (e) {} }

  // ======================================================================= tick (en gång per bildruta i VR)
  function tick() {
    var now = performance.now();
    if (now - X.lastTick < 4) return;
    var dt = X.lastTick ? Math.min(0.1, (now - X.lastTick) / 1000) : 0.016; X.lastTick = now; X.t += dt;
    if (!xrActive()) { if (X.on) stop(); return; }
    if (!X.on) start();
    if (!X.space) return;
    try { if (X.root.parent !== X.space) { var sp = spaceOf(); X.space = sp; sp.add(X.root); } } catch (e) {}
    if (!readHead()) return;
    follow(dt);
    X.readT -= dt;
    if (X.readT <= 0) { X.readT = 0.14; try { readAll(); } catch (e) { fail('read', e); } }
    try { updateSheet(dt); } catch (e) { fail('sheet', e); }
    try { layoutPanels(); } catch (e) { fail('layout', e); }
    try { pointers(); } catch (e) { fail('pointer', e); }
    try { bridgeTick(); } catch (e) { fail('bridge', e); }
  }
  function follow(dt) {
    var h = X.head;
    if (X.recenterReq) { X.recenterReq = false; X.yaw = X.headYaw; h.position.copy(X.headPos); }
    h.position.x = U.damp(h.position.x, X.headPos.x, 8, dt); h.position.y = U.damp(h.position.y, X.headPos.y, 5, dt); h.position.z = U.damp(h.position.z, X.headPos.z, 8, dt);
    var d = X.headYaw - X.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    if (Math.abs(d) > 0.6) X.follow = true;            // ~35°: börja följa
    if (X.follow) { X.yaw += d * (1 - Math.exp(-3.2 * dt)); if (Math.abs(d) < 0.05) X.follow = false; }
    h.rotation.set(0, X.yaw, 0);
  }

  // ----------------------------------------------------------------------- läsning av DOM-regioner (~7 ggr/s)
  var R = { bubble: null, prompt: null, goal: null, toastSig: '' };
  function readAll() {
    // ADA
    var bub = document.getElementById('bubble'), bl = null;
    if (bub && !bub.classList.contains('hide')) {
      var who = txt((document.getElementById('bubbleWho') || {}).textContent), t = txt((document.getElementById('bubbleTxt') || {}).textContent);
      if (t) { var tone = (bub.className.match(/tone-(\w+)/) || [])[1] || 'info'; bl = { who: who || 'ADA', text: fullSay(t), tone: tone }; }
    }
    R.bubble = bl;
    // knappar
    var pr = document.getElementById('prompt'), list = [];
    if (pr) { var bs = pr.querySelectorAll('.pbtn'); for (var i = 0; i < bs.length && i < 3; i++) { var sp = bs[i].querySelector('span'); list.push({ label: txt(sp ? sp.textContent : bs[i].textContent), el: bs[i] }); } }
    R.prompt = list;
    // mål
    var g = document.querySelector('.story-obj'); R.goal = null;
    if (g && !g.classList.contains('hide') && g.isConnected) {
      var k = txt((g.querySelector('.story-obj-k') || {}).textContent), gt = txt((g.querySelector('.story-obj-t') || {}).textContent),
        gn = txt((g.querySelector('.story-obj-n') || {}).textContent), gh = g.classList.contains('hint') ? txt((g.querySelector('.story-obj-h') || {}).textContent) : '';
      if (gt) R.goal = { k: k || 'MÅL', t: gt, n: gn, h: gh, el: g, done: g.classList.contains('done') };
    }
    // toaster: core (#toasts), kodex, egna
    var tl = [], th = document.getElementById('toasts');
    if (th) for (var c = th.firstElementChild; c; c = c.nextElementSibling) { var tt = deepText(c); if (tt) tl.push({ text: tt, tone: /\b(ok|warn|alien|science)\b/.exec(c.className) ? RegExp.$1 : '' }); }
    var ct = document.querySelector('.codex-toast.in:not(.hide)');
    if (ct && visibleEl(ct)) {
      var cs0 = ct.querySelector('small'), cb = ct.querySelector('b'), csp = ct.querySelector('.codex-ttxt span');
      var head = deepText(cs0), ttl = deepText(cb), sub = deepText(csp);
      if (ttl || head) tl.push({ text: (head ? head.toUpperCase() + ': ' : '') + ttl, sub: sub, tone: 'ok', el: ct });
    }
    var nowT = X.t; X.toasts = X.toasts.filter(function (o) { return o.until > nowT; });
    X.toasts.forEach(function (o) { tl.push({ text: o.text, tone: o.tone || '' }); });
    R.toasts = tl.slice(-3);
    // infotext (Ronnys radio, fiske, lopp, strid, autopilot)
    R.info = readInfo();
  }
  var INFO_SEL = ['.ronnyeva-radio.on', '.ronnyeva-msg.on', '.ronnyeva-lost.on', '.ronnyeva-hud.on', '.race-count', '.race-hud', '.combat-hud.combat-hot', '.hud-banner:not(.hide)', '.hud-death', '.travel-cmp'];
  function readInfo() {
    var out = [];
    for (var i = 0; i < INFO_SEL.length; i++) {
      var e = document.querySelector(INFO_SEL[i]); if (!e || !visibleEl(e)) continue;
      var cs = getComputedStyle(e); if (cs.visibility === 'hidden' || +cs.opacity < 0.08 || cs.display === 'none') continue;
      var t = deepText(e); if (!t) continue;
      out.push({ t: i < 3 ? 'p' : 'small', text: clip(t, 220), color: i === 0 ? COL.text : i < 3 ? COL.amber : COL.text });
      if (INFO_SEL[i] === '.ronnyeva-hud.on') {   // kastkraft
        var pi = e.querySelector('.pw i'), pu = e.querySelector('.pw u');
        if (pi) out.push({ t: 'bar', frac: (parseFloat(pi.style.width) || 0) / 100, mark: pu ? (parseFloat(pu.style.left) || 0) / 100 : null, label: 'Kraft' });
      }
    }
    var ten = document.querySelector('.ronnyeva-ten.on .m');
    if (ten) out.push({ t: 'bar', frac: 1 - (parseFloat(ten.style.top) || 0) / 100, color: COL.ok, label: 'Linans spänning (håll i det gröna)' });
    return out;
  }

  // ----------------------------------------------------------------------- huvudarket (spegel / kort)
  function setSheetEl(e) {
    if (X.sheetObs) { X.sheetObs.disconnect(); X.sheetObs = null; }
    X.sheetEl = e; X.sheetDirty = true; X.scroll.sheet = 0; X.imgSig = '';
    if (e && window.MutationObserver) {
      try { X.sheetObs = new MutationObserver(function () { X.sheetDirty = true; }); X.sheetObs.observe(e, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'aria-checked', 'aria-selected', 'aria-pressed', 'disabled', 'value'] }); } catch (x) {}
    }
    if (e) X.recenterReq = !X.wrist.open && !X.sheetWasOpen;   // ett nytt fönster hamnar rakt framför
    X.sheetWasOpen = !!e;
  }
  var sheetData = null, imgT = 0;
  function updateSheet(dt) {
    X.sheetT -= dt; imgT -= dt;
    if (X.card) { if (X.sheetEl) setSheetEl(null); renderCard(); return; }
    if (X.sheetT <= 0) {
      X.sheetT = 0.25;
      var e = findSheet(); if (e !== X.sheetEl) { setSheetEl(e); X.kbd = null; }
      if (e && (X.sheetDirty || !sheetData || X.t - (sheetData.at || 0) > 1)) { if (X.sheetDirty && sheetData && sheetData.el === e) X.imgSig = ''; X.sheetDirty = false; var r; if (e.classList.contains('dialog-sheet')) r = readDialog(e); else { r = readDom(e); r.title = sheetTitle(e); } r.at = X.t; r.el = e; sheetData = r; }
    }
    if (!X.sheetEl || !sheetData || sheetData.el !== X.sheetEl) { P.sheet.show(false); return; }
    if (X.kbd) {
      if (!X.kbd.el.isConnected || !X.sheetEl || !X.sheetEl.contains(X.kbd.el)) X.kbd = null;
      else { P.sheet.render(kbdBlocks(), { title: 'Skriv: ' + (X.kbd.el.value || '…'), close: function () { X.kbd = null; }, noScroll: true, sig: 'kbd' }); P.sheet.show(true); return; }
    }
    var bl = sheetData.blocks;
    // ta bort rubrik som redan står i titelraden
    if (bl.length && bl[0].t === 'h' && bl[0].text === sheetData.title) bl = bl.slice(1);
    var hasImg = false; for (var i = 0; i < bl.length; i++) if (bl[i].t === 'img') { hasImg = true; break; }
    if (hasImg && imgT <= 0) {   // canvas-innehåll kan ändras utan DOM-ändring: jämför en 24x16-miniatyr, rita bara om vid skillnad
      imgT = 0.33; var sig = '';
      for (var q = 0; q < bl.length; q++) if (bl[q].t === 'img') sig += thumbSig(bl[q].src) + ';';
      if (sig !== X.imgSig) { X.imgSig = sig; P.sheet.dirty = true; }
    }
    if (!bl.length) bl = [{ t: 'small', text: '…' }];
    P.sheet.render(bl, { title: sheetData.title || ' ', close: sheetData.close });
    P.sheet.show(true);
  }
  // tangentbord på panelen för textfält (sök i kodex, fritt spels teleportlista …)
  var KROWS = ['1234567890', 'QWERTYUIOPÅ', 'ASDFGHJKLÖÄ', 'ZXCVBNM-.'];
  function kbdBlocks() {
    var e = X.kbd.el, bl = [];
    function type(f) { return function () { try { f(); fireInput(e); } catch (x) {} X.sheetDirty = true; }; }
    KROWS.forEach(function (row) {
      for (var i = 0; i < row.length; i++) { var ch = row[i]; bl.push({ t: 'btn', label: ch, cell: 1 / 11, onClick: type((function (c) { return function () { e.value += c.toLowerCase(); }; })(ch)) }); }
      bl.push({ t: 'sep' });
    });
    bl.push({ t: 'btn', label: 'Mellanslag', cell: 0.4, onClick: type(function () { e.value += ' '; }) });
    bl.push({ t: 'btn', label: '⌫', cell: 0.2, onClick: type(function () { e.value = e.value.slice(0, -1); }) });
    bl.push({ t: 'btn', label: 'Rensa', cell: 0.2, onClick: type(function () { e.value = ''; }) });
    bl.push({ t: 'btn', label: 'Klar', cell: 0.2, on: true, onClick: function () { X.kbd = null; fireInput(e); } });
    return bl;
  }
  var thC = null, thX = null;
  function thumbSig(src) {
    try {
      if (!thC) { thC = document.createElement('canvas'); thC.width = 24; thC.height = 16; thX = thC.getContext('2d', { willReadFrequently: true }); }
      thX.clearRect(0, 0, 24, 16); thX.drawImage(src, 0, 0, 24, 16);
      var d = thX.getImageData(0, 0, 24, 16).data, h = 0;
      for (var i = 0; i < d.length; i += 4) h = (h * 31 + (d[i] >> 3) * 7 + (d[i + 1] >> 3) * 3 + (d[i + 2] >> 3) + (d[i + 3] >> 4)) | 0;
      return h;
    } catch (e) { return Math.random(); }
  }
  function renderCard() {
    var c = X.card, bl = [];
    if (c.text) bl.push({ t: 'p', text: c.text });
    (c.buttons || []).forEach(function (b, i) {
      bl.push({ t: 'btn', label: b.label || 'OK', on: i === 0, onClick: function () { var keep = false; try { if (b.onClick) keep = b.onClick() === false; } catch (e) { fail('card', e); } if (!keep && X.card === c) closeCard(c); } });
    });
    if (!(c.buttons || []).length) bl.push({ t: 'btn', label: 'OK', onClick: function () { closeCard(c); } });
    P.sheet.render(bl, { title: c.title || ' ', close: function () { closeCard(c); }, sig: 'card' + c.n });
    P.sheet.show(true);
  }
  var cardN = 0;
  function closeCard(c) { if (X.card === c) { X.card = null; X.sheetEl = null; X.sheetT = 0; P.sheet.dirty = true; P.sheet.show(false); } }

  // ----------------------------------------------------------------------- övriga paneler + placering
  var TONE = { info: COL.amber, warn: COL.warn, alien: '#c79bff', science: COL.cold, ok: COL.ok };
  function layoutPanels() {
    var sheetOn = P.sheet.shown, hid = X.hideHud;
    // ADA
    if (R.bubble && !hid) {
      P.bubble.render([{ t: 'who', text: R.bubble.who.toUpperCase() }, { t: 'p', text: clip(R.bubble.text, 400), onClick: function () { var b = document.getElementById('bubble'); if (b) b.click(); } }],
        { stripe: TONE[R.bubble.tone] || COL.amber, accent: TONE[R.bubble.tone] || COL.amber, border: 'rgba(255,255,255,0.18)', scale: 1.3 });
      P.bubble.show(true);
    } else P.bubble.show(false);
    // toaster
    if (R.toasts && R.toasts.length && !hid) {
      var tb = [];
      R.toasts.forEach(function (t, i) {
        if (i) tb.push({ t: 'sep' });
        tb.push({ t: 'p', text: clip(t.text, 160), color: TONE[t.tone] || COL.text, onClick: t.el ? (function (e) { return function () { tap(e); }; })(t.el) : null });
        if (t.sub) tb.push({ t: 'small', text: clip(t.sub, 160) });
      });
      P.toast.render(tb, { bg: COL.bg2, border: 'rgba(111,230,255,0.45)', scale: 1.25 });
      P.toast.show(true);
    } else P.toast.show(false);
    // mål
    if (R.goal && !sheetOn && !hid) {
      var g = R.goal, gb = [{ t: 'who', text: g.k + (g.n ? '  ·  ' + g.n : '') }, { t: 'p', text: clip(g.t, 160), onClick: function () { tap(g.el); } }];
      if (g.h) gb.push({ t: 'small', text: clip(g.h, 200) });
      P.goal.render(gb, { stripe: g.done ? COL.ok : COL.amber, accent: COL.amber, border: 'rgba(255,255,255,0.18)', scale: 1.3 });
      P.goal.show(true);
    } else P.goal.show(false);
    // info
    if (R.info && R.info.length && (!hid || X.bridge.on)) { P.info.render(R.info, { border: 'rgba(111,230,255,0.55)', scale: 1.1 }); P.info.show(true); } else P.info.show(false);
    // knappar (inte medan ett fönster är öppet)
    if (R.prompt && R.prompt.length && !sheetOn) {
      var KB = ['A / X', 'Tryck', 'Tryck'];
      P.prompt.render(R.prompt.map(function (it, i) { return { t: 'btn', label: it.label, kbd: i === 0 ? KB[0] : null, onClick: function () { if (it.el && it.el.isConnected) it.el.click(); } }; }), { bg: 'rgba(7,10,18,0.82)' });
      P.prompt.show(true);
    } else P.prompt.show(false);
    // placering (rotation och läge i huvudgruppen)
    P.sheet.place(0, 0.46, 1.5);
    P.bubble.place(-43, 0.36, 1.5);
    P.toast.place(-43, 0.36 - (P.bubble.shown ? (P.bubble.hm || 0) + 0.04 : 0), 1.5);
    P.goal.place(43, 0.36, 1.5);
    P.info.place(sheetOn ? 43 : 0, sheetOn ? 0.36 - (P.goal.shown ? P.goal.hm + 0.04 : 0) : 0.5, 1.5);
    P.prompt.place(0, -0.36, 1.25);
    custom.forEach(function (c) { try { c.tick(); } catch (e) { fail('custom', e); } });
    wristLayout();
  }

  // ======================================================================= handledsmeny
  var CHK = function (on) { return on ? '  ✓' : ''; };
  function wristBlocks() {
    var W = X.wrist, bl = [], comfort = (HR.xr && HR.xr.comfort) || {};
    function back() { bl.push({ t: 'btn', label: '‹ Tillbaka', onClick: function () { W.page = 'home'; } }); }
    if (W.page === 'home') {
      var S = HR.state || {}, line = [];
      if (S.epoch && S.epoch.name) line.push(S.epoch.name);
      if (S.score != null) line.push(U.fmtNum(S.score, 0) + ' p');
      if (line.length) bl.push({ t: 'small', text: line.join(' · ') });
      var gm = HR.gameMode || 'kampanj';
      bl.push({ t: 'btn', label: 'Kampanj' + CHK(gm === 'kampanj'), on: gm === 'kampanj', inline: true, onClick: function () { askMode('kampanj'); } });
      bl.push({ t: 'btn', label: 'Fritt spel' + CHK(gm === 'fritt'), on: gm === 'fritt', inline: true, onClick: function () { askMode('fritt'); } });
      if (HR.narrator && HR.narrator.open) bl.push({ t: 'btn', label: 'Berättarläge', onClick: function () { closeWrist(); try { HR.narrator.open(); } catch (e) { fail('narrator', e); } } });
      if (HR.jazz) bl.push({ t: 'btn', label: 'Jazz ›', onClick: function () { W.page = 'jazz'; } });
      bl.push({ t: 'btn', label: 'Komfort ›', onClick: function () { W.page = 'comfort'; } });
      bl.push({ t: 'btn', label: 'Instrument ›', onClick: function () { W.page = 'dock'; } });
      if (HR.menu && HR.menu.open) bl.push({ t: 'btn', label: 'Paus och inställningar', onClick: function () { closeWrist(); try { HR.menu.open(); } catch (e) { fail('menu', e); } } });
      X.extraMenu.forEach(function (m) { bl.push({ t: 'btn', label: m.label, onClick: function () { closeWrist(); try { m.onClick && m.onClick(); } catch (e) { fail('menu:' + m.id, e); } } }); });
      bl.push({ t: 'chk', label: 'Dölj paneler', on: !!X.hideHud, onClick: function () { X.hideHud = !X.hideHud; try { HR.save.set('xrui.hide', X.hideHud); } catch (e) {} } });
      bl.push({ t: 'btn', label: 'Flytta panelerna hit', onClick: function () { X.recenterReq = true; } });
      bl.push({ t: 'btn', label: 'Lämna VR', onClick: function () { closeWrist(); try { if (HR.xr && HR.xr.exit) HR.xr.exit(); } catch (e) { fail('exit', e); } } });
    } else if (W.page === 'jazz') {
      var J = HR.jazz, playing = false, gone = false; try { playing = J.playing(); gone = !!(HR.ronnyeva && HR.ronnyeva.gone && HR.ronnyeva.gone()); } catch (e) {}
      if (gone) bl.push({ t: 'small', text: 'Ingen spelar längre.' });
      else {
        bl.push({ t: 'chk', label: 'Jazz ombord', on: playing, onClick: function () { try { J.toggle(); } catch (e) { fail('jazz', e); } } });
        var styles = []; try { styles = J.styles() || []; } catch (e) {}
        var cur = ''; try { cur = J.style(); } catch (e) {}
        var ci = 0; for (var i = 0; i < styles.length; i++) if (styles[i].id === cur) ci = i;
        if (styles.length) bl.push({ t: 'sel', label: 'Stil', value: styles[ci] ? styles[ci].name : '', minus: function () { try { J.style(styles[(ci - 1 + styles.length) % styles.length].id); } catch (e) {} }, plus: function () { try { J.style(styles[(ci + 1) % styles.length].id); } catch (e) {} } });
        var vol = 0.8; try { vol = J.volume(); } catch (e) {}
        bl.push({ t: 'range', label: 'Volym', value: Math.round(vol * 100) + ' %', minus: function () { try { J.volume(Math.max(0, vol - 0.1)); } catch (e) {} }, plus: function () { try { J.volume(Math.min(1, vol + 0.1)); } catch (e) {} } });
      }
      back();
    } else if (W.page === 'comfort') {
      bl.push({ t: 'chk', label: 'Tunnelseende i fart', on: !!comfort.vignette, onClick: function () { setComfort('vignette', !comfort.vignette); } });
      var turnTxt = comfort.smooth ? 'Mjuk' : 'Steg ' + (comfort.snapTurn || 30) + '°';
      bl.push({ t: 'sel', label: 'Vridning', value: turnTxt, minus: function () { cycleTurn(-1); }, plus: function () { cycleTurn(1); } });
      back();
    } else if (W.page === 'dock') {
      var db = document.querySelectorAll('#dock .dockbtn');
      for (var d = 0; d < db.length; d++) {
        var b = db[d]; if (!visibleEl(b)) continue;
        var lab = txt((b.querySelector('.lbl') || b).textContent) || b.getAttribute('aria-label'); if (!lab) continue;
        bl.push({ t: 'btn', label: lab, on: b.classList.contains('on'), inline: true, onClick: (function (e) { return function () { closeWrist(); e.click(); }; })(b) });
      }
      if (!bl.length) bl.push({ t: 'small', text: 'Inga instrument här.' });
      back();
    }
    return bl;
  }
  var TITLE = { home: 'Meny', jazz: 'Jazz ombord', comfort: 'Komfort', dock: 'Instrument' };
  var TURNS = [{ smooth: false, snap: 30 }, { smooth: false, snap: 45 }, { smooth: true, snap: 30 }];
  function cycleTurn(d) {
    var c = (HR.xr && HR.xr.comfort) || {}, i = c.smooth ? 2 : c.snapTurn === 45 ? 1 : 0;
    var n = TURNS[(i + d + TURNS.length) % TURNS.length]; setComfort('smooth', n.smooth); setComfort('snapTurn', n.snap);
  }
  function setComfort(k, v) {
    var c = HR.xr && HR.xr.comfort; if (!c) return;
    try { if (HR.xr.setComfort) HR.xr.setComfort(k, v); else c[k] = v; } catch (e) { c[k] = v; }
    try { HR.save.set('xr.comfort', { vignette: c.vignette, snapTurn: c.snapTurn, smooth: c.smooth }); } catch (e) {}
    HR.bus.emit('xr:comfort', { key: k, value: v });
  }
  function askMode(m) {
    var cur = HR.gameMode || 'kampanj'; if (m === cur || !HR.setGameMode) return;
    closeWrist();
    api.card({ title: m === 'fritt' ? 'Byt till Fritt spel?' : 'Byt till Kampanj?', text: 'Spelet laddas om i det nya läget och du lämnar VR en stund. ' + (m === 'fritt' ? 'Kampanjen sparas som den är.' : 'Fritt spel sparas separat.'),
      buttons: [{ label: 'Byt läge', onClick: function () { try { HR.setGameMode(m); } catch (e) { fail('mode', e); } } }, { label: 'Avbryt' }] });
  }
  function closeWrist() { X.wrist.open = false; X.wrist.page = 'home'; }
  function wristLayout() {
    var left = controller('left'), grip = left && (left.grip || left.ray), onGrip = grip && relMatrix(grip, tmpM);
    var W = X.wrist;
    if (W.open) {
      P.wrist.render(wristBlocks(), { title: TITLE[W.page] || 'Meny', close: closeWrist, scale: 1.3, sig: W.page + (HR.gameMode || '') });
      P.wrist.show(true);
    } else P.wrist.show(false);
    P.wtab.render([{ t: 'btn', label: 'MENY  (Y)', onClick: function () { W.open = true; W.page = 'home'; } }], { scale: 1.55, noScroll: true, bg: 'rgba(7,10,18,0.85)' });
    P.wtab.show(!W.open && !!onGrip);
    var wm = P.wrist.mesh, tm = P.wtab.mesh;
    if (onGrip) {
      // panelen ovanför vänster kontroll, vänd mot ansiktet (oberoende av hur handen vrids -> alltid läsbar)
      tmpM.decompose(tmpV, tmpQ, tmpS);
      var hm = P.wrist.hm || 0.3;
      wm.position.set(tmpV.x, tmpV.y + 0.07 + hm / 2, tmpV.z);
      faceHead(wm);
      tm.position.set(tmpV.x, tmpV.y + 0.075, tmpV.z);
      faceHead(tm);
    } else {
      // ingen vänsterkontroll: framför bröstet
      var a = X.yaw; wm.position.set(X.head.position.x - Math.sin(a) * 0.55, X.head.position.y - 0.25, X.head.position.z - Math.cos(a) * 0.55);
      wm.rotation.set(-0.5, a, 0, 'YXZ');
    }
  }
  var tmpQ2 = new THREE.Quaternion(), AX = new THREE.Vector3(1, 0, 0);
  function faceHead(m) {
    var dx = X.headPos.x - m.position.x, dy = X.headPos.y - m.position.y, dz = X.headPos.z - m.position.z;
    var yaw = Math.atan2(dx, dz), pitch = Math.atan2(-dy, Math.sqrt(dx * dx + dz * dz));
    m.rotation.set(-pitch, yaw, 0, 'YXZ');
  }

  // ======================================================================= pekare: hovring + klick
  function pointers() {
    ['left', 'right'].forEach(function (hand) {
      var cur = X.cursor[hand], prev = X.hover[hand];
      var c = controller(hand);
      if (!c || !localRay(hand)) { X.hover[hand] = null; cur.visible = false; clearHover(prev); return; }
      var h = hitTest();
      if (!h) { X.hover[hand] = null; cur.visible = false; clearHover(prev); setRay(hand, 0); return; }
      setRay(hand, h.dist);
      X.hover[hand] = { panel: h.p.id, dist: h.dist, p: h.p, hit: h.hit, x: h.x, y: h.y };
      cur.position.copy(h.point); X.root.updateMatrixWorld();
      // markören ligger i space; root kan ha transform 0 (root sitter direkt i space)
      var s = 0.012 + h.dist * 0.008; cur.scale.set(s, s, s);
      if (X.headQ) cur.quaternion.copy(X.headQ);
      cur.visible = true;
      var key = h.hit ? h.hit.key : null;
      if (prev && prev.p && prev.p !== h.p) clearHover(prev);
      if (h.p.hoverKey !== key) { h.p.hoverKey = key; if (key) haptic(hand, 0.12, 10); }
    });
  }
  var rayLenSet = {};
  function setRay(hand, d) {
    if (!HR.xr || !HR.xr.setRayLength) return;
    if (d > 0) { HR.xr.setRayLength(hand, d); rayLenSet[hand] = true; }
    else if (rayLenSet[hand]) { HR.xr.setRayLength(hand, 6); rayLenSet[hand] = false; }
  }
  function clearHover(prev) {
    if (!prev || !prev.p) return;
    var other = prev === X.hover.left ? X.hover.right : X.hover.left;
    if (other && other.p === prev.p) return;
    prev.p.hoverKey = null;
  }
  function select(hand, ray) {
    if (!X.on) return false;
    if (!localRay(hand)) return false;
    var h = hitTest(); if (!h) return false;
    if (h.hit && h.hit.fn) {
      haptic(hand, 0.45, 25);
      if (HR.audio && HR.audio.blip) { try { HR.audio.blip('click'); } catch (e) {} }
      try {
        if (h.hit.img) h.hit.fn((h.x - h.hit.x) / h.hit.w, (h.y - h.hit.y) / h.hit.h); else h.hit.fn();
      } catch (e) { fail('click:' + h.p.id, e); }
      h.p.dirty = true; X.sheetDirty = true; X.sheetT = Math.min(X.sheetT, 0.05); X.readT = Math.min(X.readT, 0.05);
    }
    return true;
  }
  // ======================================================================= rymdfiske-brygga (ronnyeva)
  // Fångstlagret tar emot pekarhändelser i skärmkoordinater. I VR: siktpunkten = 30 m ut längs höger stråle,
  // projicerad med HR.project; avtryckaren (knapp 0) = håll/släpp.
  function bridgeTick() {
    var cat = document.querySelector('.ronnyeva-catch.on');
    var hand = controller('right') ? 'right' : 'left';
    if (!cat || !visibleEl(cat) || P.sheet.shown || !HR.project) { bridgeEnd(); return; }
    var c = controller(hand); if (!c) { bridgeEnd(); return; }
    var r = null; try { r = HR.xr.ray ? HR.xr.ray(hand) : null; } catch (e) { r = null; }
    if (!r || !r.origin || !r.dir) return;
    var bd = X.bridge.dist; try { var rst = HR.ronnyeva && HR.ronnyeva.state && HR.ronnyeva.state(); if (rst && isFinite(rst.dist)) bd = U.clamp(rst.dist, 1.5, 60); } catch (e) {}
    tmpV.copy(r.dir).multiplyScalar(bd).add(r.origin);
    // sikte i rummet (markören, i riggens koordinater)
    var cur = X.cursor[hand];
    if (cur && !X.hover[hand]) { X.space.updateMatrixWorld(); tmpM.copy(X.space.matrixWorld).invert(); cur.position.copy(tmpV).applyMatrix4(tmpM); var cs2 = 0.05 + bd * 0.02; cur.scale.set(cs2, cs2, cs2); cur.quaternion.copy(X.headQ); cur.visible = true; }
    var pr = HR.project(tmpV); if (!pr || pr.behind) return;
    if (!X.bridge.on) X.bridge.armed = false;   // nytt fångstlager: vänta tills avtryckaren släppts en gång
    X.bridge.on = true; X.bridge.el = cat;
    var gp = c.gamepad, held = !!(gp && gp.buttons && gp.buttons[0] && gp.buttons[0].pressed);
    if (!held) X.bridge.armed = true;
    var down = held && X.bridge.armed && !X.hover[hand];
    var PE = window.PointerEvent || MouseEvent, base = { bubbles: true, cancelable: true, clientX: pr.x, clientY: pr.y, pointerId: 48, pointerType: 'mouse', isPrimary: true, button: 0, view: window };
    function fire(t, b) { try { cat.dispatchEvent(new PE(t, Object.assign({}, base, { buttons: b }))); } catch (e) {} }
    fire('pointermove', down ? 1 : 0);
    if (down && !X.bridge.down) fire('pointerdown', 1);
    if (!down && X.bridge.down) fire('pointerup', 0);
    X.bridge.down = down;
  }
  function bridgeEnd() {
    if (X.bridge.down && X.bridge.el) { try { X.bridge.el.dispatchEvent(new (window.PointerEvent || MouseEvent)('pointerup', { bubbles: true, pointerId: 48, pointerType: 'mouse' })); } catch (e) {} }
    X.bridge.on = false; X.bridge.down = false; X.bridge.el = null; X.bridge.armed = false;
  }

  // ======================================================================= egna paneler (API)
  var custom = [];
  function makeCustom(o) {
    o = o || {};
    var h = { o: o, panel: null, visible: true };
    h.mesh = null;
    h.redraw = function () { if (h.panel) h.panel.dirty = true; };
    h.show = function (on) { h.visible = on !== false; };
    h.dispose = function () { var i = custom.indexOf(h); if (i >= 0) custom.splice(i, 1); if (h.panel) h.panel.dispose(); h.panel = null; };
    h.tick = function () {
      var p = h.panel; if (!p) return;
      if (!h.visible) { p.show(false); return; }
      if (o.blocks) { p.render(o.blocks() || [], { title: o.title, scale: o.scale }); }
      else if (o.draw && p.dirty) {
        p.dirty = false; p.ctx.clearRect(0, 0, p.W, p.H);
        var used = 0; try { used = o.draw(p.ctx, p.W, p.H) || p.H; } catch (e) { fail('draw:' + p.id, e); used = p.H; }
        p.hits = o.onClick ? [{ x: 0, y: 0, w: p.W, h: used, key: 'all', fn: function () { var hv = X.hover.right && X.hover.right.p === p ? X.hover.right : X.hover.left; o.onClick(hv ? hv.x : 0, hv ? hv.y : 0); } }] : [];
        p.setUsed(used); p.tex.needsUpdate = true; ST.uploads++; ST.px += p.W * used;
      }
      if (!o.parent) { var pl = o.place || {}; p.place(pl.yaw || 0, pl.y == null ? 0.2 : pl.y, pl.dist || 1.4); }
      p.show(true);
    };
    function create() {
      h.panel = new Panel({ id: o.id || ('c' + custom.length), width: o.width || 0.8, px: o.px || 1024, pxH: o.pxH || o.px || 1024, maxH: o.maxH, parent: o.parent || X.head, order: o.order || 8 });
      h.mesh = h.panel.mesh; h.panel.dirty = true;
    }
    if (X.built) create(); else pending.push(create);
    custom.push(h);
    return h;
  }

  var api = HR.xrui = {
    panel: function (o) { return makeCustom(o); },
    toast: function (text, tone) {
      if (!text) return;
      if (!X.on) { if (HR.ui && HR.ui.toast) HR.ui.toast(text, tone); return; }
      X.toasts.push({ text: String(text), tone: tone || '', until: X.t + 4.5 }); if (X.toasts.length > 3) X.toasts.shift(); X.readT = 0;
    },
    card: function (o) {
      o = o || {}; var c = { title: o.title, text: o.text, buttons: o.buttons || [], n: ++cardN };
      c.close = function () { closeCard(c); };
      c.update = function (u) { u = u || {}; if (u.title != null) c.title = u.title; if (u.text != null) c.text = u.text; if (u.buttons) c.buttons = u.buttons; if (P.sheet && X.card === c) P.sheet.dirty = true; };
      c.isOpen = function () { return X.card === c; };
      X.card = c; X.recenterReq = true; if (P.sheet) P.sheet.dirty = true;
      return { close: c.close, update: c.update, isOpen: c.isOpen };
    },
    menu: {
      add: function (o) { if (!o || !o.id) return null; api.menu.remove(o.id); var e = { id: String(o.id), label: String(o.label || o.id), onClick: o.onClick }; X.extraMenu.push(e); return e; },
      remove: function (id) { for (var i = X.extraMenu.length - 1; i >= 0; i--) if (X.extraMenu[i].id === id) X.extraMenu.splice(i, 1); },
      open: function () { X.wrist.open = true; X.wrist.page = 'home'; },
      close: function () { closeWrist(); },
      list: function () { return X.extraMenu.slice(); }
    },
    over: function (hand) {
      if (!X.on) return false;
      try { if (!localRay(hand)) return false; return !!hitTest(); } catch (e) { return false; }
    },
    hover: X.hover,
    recenter: function () { X.recenterReq = true; },
    select: function (hand) { return select(hand || 'right'); },
    _state: function () {   // för test
      return { on: X.on, wrist: X.wrist.open, page: X.wrist.page, sheet: X.sheetEl ? (X.sheetEl.className || X.sheetEl.id) : null, card: X.card ? (X.card.text || '').slice(0, 60) + ' [' + (X.card.buttons || []).map(function (b) { return b.label; }).join(',') + ']' : false,
        shown: X.panels.filter(function (p) { return p.mesh.visible; }).map(function (p) { return p.id; }),
        hover: { left: X.hover.left && { panel: X.hover.left.panel, key: X.hover.left.hit && X.hover.left.hit.key }, right: X.hover.right && { panel: X.hover.right.panel, key: X.hover.right.hit && X.hover.right.hit.key } },
        rows: P.sheet ? P.sheet.hits.length : 0 };
    },
    _panels: function () { return X.panels; },
    vrText: function (t) { return vrText(t); },
    stats: function (reset) {   // UI-kostnad: ritanrop (synliga plan + markörer + tick-krok) och texturuppladdningar
      var vis = X.panels.filter(function (p) { return p.mesh.visible; }).length + (X.cursor.left && X.cursor.left.visible ? 1 : 0) + (X.cursor.right && X.cursor.right.visible ? 1 : 0) + (X.dummy && X.dummy.parent ? 1 : 0);
      var secs = Math.max(0.001, (performance.now() - ST.t0) / 1000), r = { drawCalls: vis, uploads: ST.uploads, uploadsPerSec: +(ST.uploads / secs).toFixed(2), mpixPerSec: +(ST.px / secs / 1e6).toFixed(3), secs: +secs.toFixed(1) };
      if (reset) { ST.uploads = 0; ST.px = 0; ST.t0 = performance.now(); }
      return r;
    },
    _rowPoint: function (pid, match) {   // för test: riggkoordinat för mitten av en rad (key eller etikett-del)
      var p = null; for (var i = 0; i < X.panels.length; i++) if (X.panels[i].id === pid) p = X.panels[i];
      if (!p || !p.used || !relMatrix(p.mesh, tmpM2)) return null;
      var r = null; for (var j = 0; j < p.hits.length; j++) { var h = p.hits[j]; if (h.key === match || (h.label && h.label.indexOf(match) >= 0)) { r = h; break; } }
      if (!r) return null;
      var u = (r.x + r.w / 2) / p.W, v = (r.y + r.h / 2) / p.used;
      return new THREE.Vector3((u - 0.5) * p.wm, (0.5 - v) * p.geoH, 0).applyMatrix4(tmpM2).toArray();
    }
  };
  Object.defineProperty(api, 'visible', { get: function () { return X.on; }, enumerable: true });

  // ======================================================================= koppling
  HR.bus.on('xr:start', function () { start(); });
  HR.bus.on('xr:end', function () { stop(); });
  HR.bus.on('xr:menu', function (p) {
    if (!X.on) return;
    if (X.wrist.open) closeWrist(); else { X.wrist.open = true; X.wrist.page = 'home'; }
    haptic(p && p.hand || 'left', 0.3, 20);
  });
  HR.bus.on('xr:select', function (p) {
    p = p || {};
    try { if (select(p.hand || 'right', p.ray)) p.handled = true; } catch (e) { fail('select', e); }
  });
  HR.register({
    id: 'xrui',
    init: function () {},
    update: function () { if (X.on || (HR.xr && HR.xr.active && xrActive())) tick(); }
  });
})();
