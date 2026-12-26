/* Hyperrealm — station.js  (modul-id 'station')
   Rymdstationen KNUTPUNKTEN ("alla däremellan"-navet). Påhittad plats (real:false).

   FLYGLÄGE   entitet 'station:knutpunkten' nära jorden (bara kring nutiden): roterande ring-och-ryggrad-
              station med dockningsljus och en glimt som syns på håll. Upptäckt-id = entitets-id.
   PLATS      fickplats 'knutpunkten' (space:false, egen stjärnhimmel + jorden utanför fönstren):
              promenaddäck (ringsektor som böjer uppåt i ändarna), hamndäck med Lyssnaren parkerad
              (spawn 'ramp'), torg med hologramkarta, ambassadrad (10 fraktioner), varv, drönarhandlare,
              råvarubörs, jobbterminal, fraktionstavla, AI-rådet, kaféet Mellanrummet.
   LANDNING   HR.sites.register({ id:'knutpunkten', body:'station:knutpunkten', placeId:'knutpunkten',
              spawn:'ramp' }) (lat: init, 'ready', 'start'). Saknas HR.sites visas flygknappen
              "Docka med Knutpunkten" inom 70 enheter.
   API        HR.station = { entity, placeId, dock(), leave(), openExchange(), openJobs(), openDealer(), openMap() }
   SPARAT     'station.jobs', 'station.talked'.  Flaggor: 'knut-council-heard'. Uppdrag: 'knut-*'.
   Samtalsträd som registreras: knut-varv, knut-dealer, knut-maklare, knut-korp, knut-trefalden, knut-amb-<fraktion>. */
(function () {
  'use strict';
  var HR = window.HR, THREE = HR.THREE, U = HR.util, V3 = THREE.Vector3;
  var PLACE = 'knutpunkten', ENT = 'station:knutpunkten', SITE = 'knutpunkten';
  var LOW = !!HR.lowPower;
  var fx = null, G = null;
  var entity = null, ext = null, siteDone = false, pendingTarget = null, place = null;
  var DESC = 'Knutpunkten är en påhittad rymdstation i bana runt jorden: en roterande ring kring en ryggrad med hamndäck. Ringen snurrar för att ge tyngd åt dem som bor där. Här möts människor, maskiner, AI:er och besökare från sägnerna.';

  function D() { return HR.data || {}; }
  function beings() { return D().beings || null; }
  function factionRec(id) { var b = beings(); try { return b && b.fn && b.fn.faction ? b.fn.faction(id) : null; } catch (e) { return null; } }
  function kindRec(id) { var b = beings(); try { return b && b.fn && b.fn.kind ? b.fn.kind(id) : null; } catch (e) { return null; } }
  function repVal(f) { try { return HR.rep && HR.rep.get ? HR.rep.get(f) : 0; } catch (e) { return 0; } }
  function repColor(f) { var r = factionRec(f); return (r && r.color) || '#9fd8ff'; }
  function toast(t, tone) { if (HR.ui && HR.ui.toast) HR.ui.toast(t, tone); }
  function el(tag, a, c) { return HR.ui.el(tag, a, c); }
  function credits() { return HR.inv ? HR.inv.count('credits') : 0; }
  function resName(id) { try { return HR.inv && HR.inv.name ? HR.inv.name(id) : id; } catch (e) { return id; } }

  // =====================================================================================
  //  CSS
  // =====================================================================================
  function css() {
    var st = document.createElement('style');
    st.textContent = [
      '.station-wrap{display:flex;flex-direction:column;gap:8px;min-width:0}',
      '.station-head{display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between;font:600 13px/1.3 var(--f-mono);color:var(--signal)}',
      '.station-note{font-size:13px;line-height:1.4;color:var(--dim);margin:0}',
      '.station-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 10px;align-items:center;padding:8px 0;border-top:1px solid var(--line)}',
      '.station-name{font:600 14px/1.25 var(--f-display);color:var(--text);overflow-wrap:anywhere}',
      '.station-sub{font:12px/1.35 var(--f-mono);color:var(--dim);overflow-wrap:anywhere}',
      '.station-btns{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}',
      '.station-btns .btn{min-height:40px;min-width:64px}',
      '.station-dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:7px;vertical-align:1px}',
      '.station-done{color:var(--ok)}',
      '@media (max-width:480px){.station-row{grid-template-columns:minmax(0,1fr)}.station-btns{justify-content:flex-start}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  // =====================================================================================
  //  FLYGLÄGE: stationens utsida
  // =====================================================================================
  var extSpin = null, extRing2 = null, extGlint = null, extLights = [], extWinMat = null;
  function buildExterior() {
    var g = new THREE.Group(); g.name = 'station-ext';
    extSpin = new THREE.Group(); g.add(extSpin);
    var hullM = fx.mat.hull({ tint: 0xaab4bf }), darkM = fx.mat.metal({ tint: 0x59626d, brushed: true });
    var hull = [], dark = [], lit = [], tmp = [];
    function geo(x) { tmp.push(x); return x; }
    // --- snurrande del: huvudring, ekrar, nav
    var R = 2.4;
    hull.push({ geometry: geo(new THREE.TorusGeometry(R, 0.2, 10, 72)), scale: [1, 1, 1.25], uv: [26, 2] });
    for (var i = 0; i < 12; i++) {   // boendemoduler utanpå ringen, omväxlande
      var a = i / 12 * Math.PI * 2, w = i % 3 === 0 ? 0.62 : 0.4;
      hull.push({ geometry: geo(new THREE.BoxGeometry(w, 0.2, 0.62)), position: [Math.cos(a) * (R + 0.2), Math.sin(a) * (R + 0.2), 0], rotation: [0, 0, a + Math.PI / 2], uv: [2, 1] });
    }
    for (i = 0; i < 4; i++) {
      var b = i / 4 * Math.PI * 2 + 0.4;
      dark.push({ geometry: geo(new THREE.BoxGeometry(R * 2 - 0.5, 0.09, 0.09)), position: [0, 0, i % 2 ? 0.1 : -0.1], rotation: [0, 0, b] });
      if (i < 2) hull.push({ geometry: geo(new THREE.CylinderGeometry(0.13, 0.13, R - 0.75, 8)), position: [Math.cos(b + Math.PI / 2) * (R + 0.55) / 2, Math.sin(b + Math.PI / 2) * (R + 0.55) / 2, 0], rotation: [0, 0, b], uv: [2, 4] },
        { geometry: geo(new THREE.CylinderGeometry(0.13, 0.13, R - 0.75, 8)), position: [-Math.cos(b + Math.PI / 2) * (R + 0.55) / 2, -Math.sin(b + Math.PI / 2) * (R + 0.55) / 2, 0], rotation: [0, 0, b], uv: [2, 4] });
    }
    hull.push({ geometry: geo(new THREE.CylinderGeometry(0.62, 0.62, 0.9, 20)), rotation: [Math.PI / 2, 0, 0], uv: [8, 2] });
    // fönsterband: tunna torusar vars segment växlar ljust/mörkt
    function windowBand(r, z, n, colA, colB) {
      var t = geo(new THREE.TorusGeometry(r, 0.022, 4, n)), c = new Float32Array(t.attributes.position.count * 3), rr = U.rng('win' + r + z);
      var per = 5, lit0 = [];
      for (var s = 0; s <= n; s++) lit0.push(rr() < 0.62 ? (rr() < 0.8 ? colA : colB) : [0.03, 0.04, 0.05]);
      for (var v = 0; v < t.attributes.position.count; v++) { var seg = Math.floor(v / per) % (n + 1), cl = lit0[seg] || colA; c[v * 3] = cl[0]; c[v * 3 + 1] = cl[1]; c[v * 3 + 2] = cl[2]; }
      t.setAttribute('color', new THREE.BufferAttribute(c, 3));
      lit.push({ geometry: t, position: [0, 0, z] });
    }
    windowBand(R + 0.03, 0.262, 96, [1, 0.86, 0.6], [0.6, 0.9, 1]);
    windowBand(R + 0.03, -0.262, 96, [1, 0.86, 0.6], [0.6, 0.9, 1]);
    windowBand(R - 0.215, 0, 80, [0.55, 0.9, 1], [1, 0.8, 0.5]);
    windowBand(0.63, 0.2, 24, [1, 0.6, 0.3], [1, 0.9, 0.7]);
    extSpin.add(new THREE.Mesh(fx.geo.merge(hull), hullM));
    extSpin.add(new THREE.Mesh(fx.geo.merge(dark), darkM));
    extWinMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    extSpin.add(new THREE.Mesh(fx.geo.merge(lit), extWinMat));
    // --- stilla del: ryggrad, hamnarm, solpaneler, antenn
    var sh = [], sd = [], sl = [];
    sh.push({ geometry: geo(new THREE.CylinderGeometry(0.2, 0.2, 6.4, 12)), rotation: [Math.PI / 2, 0, 0], uv: [4, 10] });
    sh.push({ geometry: geo(new THREE.CylinderGeometry(0.42, 0.3, 0.9, 12)), position: [0, 0, -2.6], rotation: [Math.PI / 2, 0, 0], uv: [5, 2] });      // hamnhuvud
    sh.push({ geometry: geo(new THREE.BoxGeometry(1.5, 0.3, 0.5)), position: [0, 0, -3.1], uv: [3, 1] });                                         // hamndäck (tvärbalk)
    sh.push({ geometry: geo(new THREE.BoxGeometry(0.3, 1.1, 0.4)), position: [0, 0, -3.1], uv: [1, 2] });
    sh.push({ geometry: geo(new THREE.SphereGeometry(0.36, 14, 10)), position: [0, 0, 1.5], scale: [1, 1, 1.5], uv: [4, 2] });                       // tank
    sh.push({ geometry: geo(new THREE.CylinderGeometry(0.3, 0.42, 0.5, 12)), position: [0, 0, 3.0], rotation: [Math.PI / 2, 0, 0], uv: [4, 1] });
    sd.push({ geometry: geo(new THREE.CylinderGeometry(0.5, 0.05, 0.22, 16, 1, true)), position: [0, 0.55, 3.1], rotation: [0.5, 0, 0] });               // antennskål
    sd.push({ geometry: geo(new THREE.BoxGeometry(0.05, 0.6, 0.05)), position: [0, 0.3, 3.0] });
    for (i = -1; i <= 1; i += 2) {
      sd.push({ geometry: geo(new THREE.BoxGeometry(3.6, 0.04, 0.04)), position: [i * 2.0, 0, 2.2] });
      for (var k = 0; k < 3; k++) sl.push({ geometry: geo(new THREE.BoxGeometry(1.0, 0.02, 0.62)), position: [i * (0.9 + k * 1.1), 0, 2.2], rotation: [0.25 * i, 0, 0], color: k % 2 ? 0x1a2f6a : 0x16285c });
    }
    var still = new THREE.Group(); g.add(still);
    still.add(new THREE.Mesh(fx.geo.merge(sh), hullM));
    var sdm = new THREE.Mesh(fx.geo.merge(sd), darkM); sdm.material = darkM.clone(); sdm.material.side = THREE.DoubleSide; still.add(sdm);
    var pm = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.7, roughness: 0.25, emissive: 0x0a1840, emissiveIntensity: 0.6, envMap: fx.envMap || null });
    still.add(new THREE.Mesh(fx.geo.merge(sl), pm));
    // mindre motroterande ring längre bak
    extRing2 = new THREE.Group(); extRing2.position.z = 0.95; g.add(extRing2);
    var r2 = [{ geometry: geo(new THREE.TorusGeometry(1.25, 0.1, 8, 48)), uv: [14, 1] }];
    for (i = 0; i < 3; i++) r2.push({ geometry: geo(new THREE.BoxGeometry(2.4, 0.06, 0.06)), rotation: [0, 0, i / 3 * Math.PI] });
    extRing2.add(new THREE.Mesh(fx.geo.merge(r2), hullM));
    // dockningsljus + glimt
    function lamp(col, size, x, y, z, rate, ph) { var s = fx.glow({ color: col, size: size, opacity: 0.9 }); s.position.set(x, y, z); g.add(s); extLights.push({ s: s, rate: rate, ph: ph, size: size }); return s; }
    lamp(0xff3b30, 0.7, -0.75, 0, -3.36, 1.1, 0); lamp(0x39ff7a, 0.7, 0.75, 0, -3.36, 1.1, 0.5);
    lamp(0xffffff, 0.55, 0, 0.55, -3.3, 2.2, 0.2); lamp(0xffffff, 0.55, 0, -0.55, -3.3, 2.2, 0.7);
    lamp(0xffc66b, 0.6, 0, 0, 3.3, 0.6, 0.3);
    extGlint = fx.glow({ color: 0xdfeeff, size: 6, opacity: 0.7 }); g.add(extGlint);
    for (i = 0; i < tmp.length; i++) tmp[i].dispose();
    g.quaternion.setFromEuler(new THREE.Euler(0.38, -0.62, 0.22));
    return g;
  }
  function updateExterior(dt, t) {
    if (!entity || !entity.active || !ext) return;
    extSpin.rotation.z += dt * 0.22; extRing2.rotation.z -= dt * 0.4;
    var d = entity.dist || 100;
    for (var i = 0; i < extLights.length; i++) { var L = extLights[i], ph = (t * L.rate + L.ph) % 1, on = ph < 0.18 ? 1 : (L.rate < 1 ? 0.35 : 0.06); L.s.material.opacity = on; var k = L.size * (1 + Math.min(4, d / 60)); L.s.scale.set(k, k, 1); }
    var gs = U.clamp(d * 0.05, 2.5, 90), tw = 0.75 + 0.25 * Math.sin(t * 2.3) * Math.sin(t * 0.7);
    extGlint.scale.set(gs, gs, 1); extGlint.material.opacity = U.clamp((d - 14) / 60, 0, 1) * 0.85 * tw;
  }
  function addEntity() {
    var TL = D().timeline || {}, NOW = TL.nowLogT || 10.1395;
    var earth = HR.world.get('planet:earth'), pos = new V3(-5, 11, -66);
    if (earth) pos.copy(earth.position).add(new V3(12, 8, -14));
    try { ext = buildExterior(); } catch (err) { HR.fail('station.exterior', err); ext = null; }
    entity = HR.world.add({
      id: ENT, kind: 'station', type: 'station', name: 'Knutpunkten', position: pos, radius: 3, object3D: ext || undefined,
      existsLogT: [NOW - 1e-5, NOW + 0.0005], real: false, desc: DESC,
      onSelect: function () { found(); }
    });
  }
  function found() {
    var first = HR.discover(ENT, { title: 'Knutpunkten', text: DESC, kind: 'station', real: false });
    if (first) HR.say('Knutpunkten, en påhittad rymdstation i bana runt jorden. Flyg nära och docka för att gå omkring där och träffa alla sorters varelser.', { tone: 'info', key: 'station-found' });
  }
  function regSite() {
    if (siteDone || !HR.sites || !HR.sites.register) return;
    try {
      HR.sites.register({ id: SITE, body: ENT, label: 'Knutpunkten', placeId: PLACE, spawn: 'ramp',
        hint: 'Rymdstation vid jorden. Handel, varv, ambassader och alla sorters varelser.',
        available: function () { return !!(entity && entity.active); } });
      siteDone = true;
    } catch (err) { HR.fail('station.site', err); }
  }
  function dock() { found(); return HR.enterPlace(PLACE, { spawn: 'ramp' }); }
  function leave() {
    try { if (HR.landing && HR.landing.current && HR.landing.takeOff) { HR.landing.takeOff(); return; } } catch (err) { HR.fail('station.takeOff', err); }
    HR.leavePlace();
  }

  // =====================================================================================
  //  PLATSEN: bygghjälp
  // =====================================================================================
  var L = 36, W = 7, H = 5;                        // promenadens halva längd, halva bredd, takhöjd
  var HX = 17, HZ0 = 7.4, HZ1 = 52, HH = 14;       // hamndäck
  var lists = {}, mats = {}, tmpGeos = [];
  function put(key, geometry, x, y, z, rot, color, uv) { tmpGeos.push(geometry); (lists[key] || (lists[key] = [])).push({ geometry: geometry, position: [x, y, z], rotation: rot || null, color: color == null ? undefined : color, uv: uv || undefined }); }
  function box(key, w, h, d, x, y, z, rot, color) { put(key, G.box(w, h, d), x, y, z, rot, color); }
  function cyl(key, rt, rb, h, seg, x, y, z, rot, color, open) { put(key, new THREE.CylinderGeometry(rt, rb, h, seg, 1, !!open), x, y, z, rot, color, [Math.max(1, rt * 6), Math.max(1, h)]); }
  function glowBox(w, h, d, x, y, z, color, rot) { put('glow', new THREE.BoxGeometry(w, h, d), x, y, z, rot, color); }
  function solid(c, x0, y0, z0, x1, y1, z1) { c.push([Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1)]); }

  // --- skyltatlas: all text i EN textur och EN mesh
  var atlas = null;
  function makeAtlas() {
    var AW = 1024, AH = LOW ? 1024 : 2048, ROW = LOW ? 48 : 64, c = document.createElement('canvas'); c.width = AW; c.height = AH;
    var ctx = c.getContext('2d'), cx = 0, cy = 0, P = [], UV = [], I = [], n = 0, m4 = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), v = new V3(), one = new V3(1, 1, 1), p = new V3();
    var FONT = "'Chakra Petch','Trebuchet MS',system-ui,sans-serif";
    return {
      // h = radens höjd i meter (versalhöjd ~0,6 h). rot = [rx,ry,rz]. both = läsbar från båda håll.
      add: function (text, color, h, x, y, z, rot, both) {
        var fs = Math.round(ROW * 0.68); ctx.font = '700 ' + fs + 'px ' + FONT;
        var tw = Math.ceil(ctx.measureText(text).width) + 20;
        if (tw > AW) { fs = Math.floor(fs * AW / tw); ctx.font = '700 ' + fs + 'px ' + FONT; tw = AW; }
        if (cx + tw > AW) { cx = 0; cy += ROW; }
        if (cy + ROW > AH) return;
        ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.shadowColor = color; ctx.shadowBlur = ROW * 0.14; ctx.fillStyle = color;
        ctx.fillText(text, cx + 10, cy + ROW / 2 + 2); ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillText(text, cx + 10, cy + ROW / 2 + 2);
        var u0 = cx / AW, u1 = (cx + tw) / AW, v1 = 1 - cy / AH, v0 = 1 - (cy + ROW) / AH, wM = h * tw / ROW;
        cx += tw + 4;
        for (var s = 0; s < (both ? 2 : 1); s++) {
          e.set(rot ? rot[0] : 0, (rot ? rot[1] : 0) + (s ? Math.PI : 0), rot ? rot[2] : 0, 'YXZ'); p.set(x, y, z); m4.compose(p, q.setFromEuler(e), one);
          var cs = [[-wM / 2, -h / 2, u0, v0], [wM / 2, -h / 2, u1, v0], [wM / 2, h / 2, u1, v1], [-wM / 2, h / 2, u0, v1]];
          for (var k = 0; k < 4; k++) { v.set(cs[k][0], cs[k][1], 0).applyMatrix4(m4); P.push(v.x, v.y, v.z); UV.push(cs[k][2], cs[k][3]); }
          I.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4;
        }
        return wM;
      },
      mesh: function () {
        var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I);
        var t = new THREE.CanvasTexture(c); t.anisotropy = 4;
        var m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false })); m.renderOrder = 5; return m;
      }
    };
  }

  // =====================================================================================
  //  PLATSEN: rymden utanför (egen himmel, jorden, solen)
  // =====================================================================================
  var earthMesh = null, earthU = null, fieldU = null;
  var SUN = new V3(-0.5, 0.42, -0.76).normalize();
  var NOISE = 'float hsh(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\n' +
    'float nz(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);\n' +
    ' return mix(mix(mix(hsh(i), hsh(i + vec3(1,0,0)), f.x), mix(hsh(i + vec3(0,1,0)), hsh(i + vec3(1,1,0)), f.x), f.y), mix(mix(hsh(i + vec3(0,0,1)), hsh(i + vec3(1,0,1)), f.x), mix(hsh(i + vec3(0,1,1)), hsh(i + vec3(1,1,1)), f.x), f.y), f.z); }\n' +
    'float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < OCT; i++){ s += a * nz(p); p = p * 2.03 + vec3(1.7); a *= 0.5; } return s; }\n';
  function buildSpace(group) {
    var sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 16, 10), new THREE.MeshBasicMaterial({ color: 0x010204, side: THREE.BackSide, fog: false })); sky.renderOrder = -950; group.add(sky);
    // stjärnor
    var n = LOW ? 900 : 2200, p = new Float32Array(n * 3), c = new Float32Array(n * 3), r = U.rng('knut-stars');
    for (var i = 0; i < n; i++) {
      var z = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - z * z), band = r() < 0.35;
      var x = s * Math.cos(a), y = band ? (r() - 0.5) * 0.3 : z, zz = s * Math.sin(a); if (band) { var l = Math.sqrt(x * x + y * y + zz * zz); x /= l; y /= l; zz /= l; var yy = y * 0.82 + x * 0.57; x = x * 0.82 - y * 0.57; y = yy; }
      p[i * 3] = x * 1400; p[i * 3 + 1] = y * 1400; p[i * 3 + 2] = zz * 1400;
      var b = 0.25 + Math.pow(r(), 3) * 0.95, tint = r();
      c[i * 3] = b * (tint < 0.2 ? 1 : 0.86); c[i * 3 + 1] = b * 0.9; c[i * 3 + 2] = b * (tint > 0.7 ? 1 : 0.82);
    }
    var sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(p, 3)); sg.setAttribute('color', new THREE.BufferAttribute(c, 3));
    var pr = HR.renderer && HR.renderer.getPixelRatio ? HR.renderer.getPixelRatio() : 1;
    var stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.7 * pr, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false })); stars.renderOrder = -940; stars.frustumCulled = false; group.add(stars);
    // jorden
    earthU = { uSun: { value: SUN.clone() }, uTime: { value: 0 } };
    var ER = 600, EC = new V3(60, -455, -760);
    var em = new THREE.ShaderMaterial({ uniforms: earthU, fog: false, defines: { OCT: LOW ? 4 : 5 },
      vertexShader: 'varying vec3 vN; varying vec3 vO; varying vec3 vV; void main(){ vO = normalize(position); vN = normalize(mat3(modelMatrix) * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: 'varying vec3 vN; varying vec3 vO; varying vec3 vV; uniform vec3 uSun; uniform float uTime;\n' + NOISE +
        'void main(){ vec3 N = normalize(vN); float ndl = dot(N, uSun); float day = smoothstep(-0.12, 0.22, ndl);\n' +
        ' float h = fbm(vO * 2.6 + vec3(3.1, 0.0, 1.3)); float land = smoothstep(0.505, 0.535, h); float lat = abs(vO.y);\n' +
        ' vec3 ocean = mix(vec3(0.012, 0.06, 0.2), vec3(0.03, 0.2, 0.42), smoothstep(0.36, 0.505, h));\n' +
        ' float veg = fbm(vO * 6.0 + 5.0);\n' +
        ' vec3 landC = mix(vec3(0.11, 0.27, 0.09), vec3(0.55, 0.44, 0.27), smoothstep(0.4, 0.6, veg + (0.4 - lat) * 0.35));\n' +
        ' landC = mix(landC, vec3(0.38, 0.34, 0.3), smoothstep(0.6, 0.7, h));\n' +
        ' vec3 c = mix(ocean, landC, land);\n' +
        ' float ice = smoothstep(0.8, 0.88, lat + (h - 0.5) * 0.3); c = mix(c, vec3(0.92, 0.95, 1.0), ice);\n' +
        ' float cl = fbm(vO * 4.2 + vec3(uTime * 0.004, 0.0, uTime * 0.002)); cl = smoothstep(0.47, 0.7, cl + 0.14 * nz(vO * 13.0));\n' +
        ' c = mix(c, vec3(1.0), cl * 0.92);\n' +
        ' vec3 Hh = normalize(uSun + vV); float spec = pow(max(dot(N, Hh), 0.0), 50.0) * (1.0 - land) * (1.0 - cl);\n' +
        ' vec3 col = c * (0.012 + 1.2 * max(ndl, 0.0) * day) + vec3(1.0, 0.9, 0.72) * spec * day * 0.8;\n' +
        ' float city = step(0.7, nz(vO * 70.0)) * smoothstep(0.42, 0.58, nz(vO * 9.0 + 2.0)) * land * (1.0 - ice) * (1.0 - day) * (1.0 - cl * 0.8);\n' +
        ' col += vec3(1.0, 0.7, 0.34) * city * 0.9;\n' +
        ' float rim = pow(1.0 - max(dot(N, vV), 0.0), 2.6);\n' +
        ' col += vec3(0.22, 0.5, 1.0) * rim * (0.06 + 1.0 * smoothstep(-0.2, 0.45, ndl));\n' +
        ' gl_FragColor = vec4(col, 1.0); }' });
    earthMesh = new THREE.Mesh(new THREE.SphereGeometry(ER, LOW ? 48 : 72, LOW ? 28 : 44), em); earthMesh.position.copy(EC); earthMesh.rotation.set(0.35, 1.2, 0.2); earthMesh.renderOrder = -930; group.add(earthMesh);
    var am = new THREE.ShaderMaterial({ uniforms: { uSun: earthU.uSun }, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(mat3(modelMatrix) * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: 'varying vec3 vN; varying vec3 vV; uniform vec3 uSun; void main(){ vec3 N = normalize(vN); float d = -dot(N, vV); float g = smoothstep(0.0, 0.3, d); g = g * g * g; float lit = smoothstep(-0.35, 0.3, dot(N, uSun)); gl_FragColor = vec4(vec3(0.25, 0.55, 1.0) * g * (0.05 + 0.95 * lit) * 0.9, 1.0); }' });
    var atm = new THREE.Mesh(new THREE.SphereGeometry(ER * 1.045, 48, 28), am); atm.position.copy(EC); atm.renderOrder = -925; group.add(atm);
    var sun = fx.glow({ color: 0xfff4dc, size: 520, opacity: 1 }); sun.position.copy(SUN).multiplyScalar(1300); sun.renderOrder = -920; group.add(sun);
    var core = fx.glow({ color: 0xffffff, size: 150, opacity: 1 }); core.position.copy(SUN).multiplyScalar(1290); core.renderOrder = -919; group.add(core);
  }

  // =====================================================================================
  //  PLATSEN: geometri
  // =====================================================================================
  var FACS_W = ['asfaltsgillet', 'besattningen', 'akademin', 'overforda', 'kretsen'];     // västerut från hamnporten
  var FACS_E = ['vattenhalet', 'ljusfolket', 'de-stilla', 'fjallhovet', 'kupan'];         // österut
  var DOOR_X = [10, 15.2, 20.4, 25.6, 30.8];
  var COUNCIL = new V3(-31, 0, 0);
  var spinners = [], screens = [], orbiters = [], blinkMat = null, lights = [];

  function curvedEnd(sign) {
    var R = 90, seg = 6, n = 8, dth = seg / R;
    for (var i = 0; i < n; i++) {
      var th = (i + 0.5) * dth, s = Math.sin(th), c = Math.cos(th), rz = [0, 0, sign * th];
      function at(rad) { return [sign * (L + rad * s), R - rad * c]; }
      var a = at(R + 0.1); box('deck', seg + 0.06, 0.2, W * 2, a[0], a[1], 0, rz);
      a = at(R - H - 0.15); box('hull', seg + 0.06, 0.3, W * 2, a[0], a[1], 0, rz);
      a = at(R - H / 2); box('panel', seg + 0.06, H, 0.4, a[0], a[1], -W - 0.2, rz); box('panel', seg + 0.06, H, 0.4, a[0], a[1], W + 0.2, rz);
      a = at(R - H + 0.04); glowBox(seg, 0.05, 0.22, a[0], a[1], -2.5, 0xffffff, rz); glowBox(seg, 0.05, 0.22, a[0], a[1], 2.5, 0xffffff, rz);
      a = at(R - 0.03); glowBox(seg, 0.03, 0.08, a[0], a[1], -W + 0.35, 0x39c8ff, rz); glowBox(seg, 0.03, 0.08, a[0], a[1], W - 0.35, 0x39c8ff, rz);
      var thr = i * dth, sr = Math.sin(thr), cr = Math.cos(thr), rr = [0, 0, sign * thr];
      box('metal', 0.35, 0.35, W * 2, sign * (L + (R - H + 0.18) * sr), R - (R - H + 0.18) * cr, 0, rr);
      box('metal', 0.35, H, 0.35, sign * (L + (R - H / 2) * sr), R - (R - H / 2) * cr, -W + 0.1, rr); box('metal', 0.35, H, 0.35, sign * (L + (R - H / 2) * sr), R - (R - H / 2) * cr, W - 0.1, rr);
      if (i % 2 === 1) { a = at(R - 2.4); glowBox(2.4, 1.2, 0.05, a[0], a[1], -W + 0.02, 0x16324a, rz); glowBox(1.4, 2.2, 0.05, a[0], a[1], W - 0.02, i % 4 === 1 ? 0x4a2a12 : 0x123a2a, rz); }
    }
    var te = n * dth, se = Math.sin(te), ce = Math.cos(te), re = [0, 0, sign * te];
    box('panel', 0.4, H, W * 2, sign * (L + (R - H / 2) * se), R - (R - H / 2) * ce, 0, re);
    glowBox(0.1, 2.4, 1.6, sign * (L + (R - 1.4) * se - 0.25 * ce), R - (R - 1.4) * ce - 0.25 * se * 0, 0, 0xffb347, re);
    // avspärrning där det plana däcket slutar
    box('metal', 0.12, 1.0, W * 2 - 0.6, sign * (L - 0.3), 0.5, 0); glowBox(0.14, 0.05, W * 2 - 0.6, sign * (L - 0.3), 1.03, 0, 0xffb347);
    box('glassy', 0.04, 0.8, W * 2 - 0.8, sign * (L - 0.3), 0.5, 0);
  }

  function kiosk(x, color, title, sub, drawFn) {
    var cHex = new THREE.Color(color).getHex();
    box('metal', 3.2, 1.05, 0.9, x, 0.525, 0); box('dark', 3.4, 0.06, 1.1, x, 1.08, 0);
    glowBox(3.2, 0.05, 0.04, x, 0.25, -0.47, cHex); glowBox(3.2, 0.05, 0.04, x, 0.25, 0.47, cHex);
    box('metal', 0.3, 3.3, 0.3, x - 1.75, 1.65, 0.75); box('metal', 0.3, 3.3, 0.3, x + 1.75, 1.65, 0.75);
    box('dark', 4.0, 0.14, 2.6, x, 3.37, 0.1);
    glowBox(4.0, 0.06, 0.05, x, 3.28, -1.2, cHex); glowBox(4.0, 0.06, 0.05, x, 3.28, 1.4, cHex); glowBox(0.05, 0.06, 2.6, x - 2.0, 3.28, 0.1, cHex); glowBox(0.05, 0.06, 2.6, x + 2.0, 3.28, 0.1, cHex);
    box('dark', 3.9, 0.62, 0.08, x, 3.78, -1.18); box('dark', 3.9, 0.62, 0.08, x, 3.78, 1.38);
    atlas.add(title, color, 0.52, x, 3.8, -1.23, [0, Math.PI, 0]); atlas.add(title, color, 0.52, x, 3.8, 1.43, [0, 0, 0]);
    atlas.add(sub, '#cfd6e2', 0.2, x, 0.72, -0.46, [0, Math.PI, 0]);
    box('dark', 1.7, 1.0, 0.1, x - 0.6, 2.35, 0.78);
    var sm = fx.mat.screen(drawFn, { w: 512, h: 256, fps: LOW ? 3 : 6 }), s = new THREE.Mesh(new THREE.PlaneGeometry(1.56, 0.86), sm); s.position.set(x - 0.6, 2.35, 0.72); s.rotation.y = Math.PI; screens.push(s);
    solid(place.colliders, x - 1.6, 0, -0.45, x + 1.6, 1.08, 0.45); solid(place.colliders, x - 1.9, 0, 0.6, x - 1.6, 3.3, 0.9); solid(place.colliders, x + 1.6, 0, 0.6, x + 1.9, 3.3, 0.9);
  }

  function scrText(ctx, w, h, title, col) {
    ctx.fillStyle = '#060a12'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = col; ctx.font = "700 26px 'Chakra Petch','Trebuchet MS',sans-serif"; ctx.textBaseline = 'top'; ctx.textAlign = 'left'; ctx.fillText(title, 16, 12);
    ctx.fillRect(16, 46, w - 32, 2); ctx.font = "600 20px ui-monospace,Menlo,Consolas,monospace";
  }
  function drawBoard(ctx, t, w, h) {
    scrText(ctx, w, h, 'FRAKTIONSTAVLAN', '#ffd9a0');
    var list = []; try { list = HR.rep && HR.rep.factions ? HR.rep.factions() : []; } catch (e) { }
    var n = Math.min(10, list.length), rh = (h - 60) / Math.max(1, n);
    for (var i = 0; i < n; i++) {
      var f = list[i], y = 56 + i * rh, v = U.clamp((f.value + 100) / 200, 0, 1);
      ctx.fillStyle = '#cfd6e2'; ctx.font = '600 ' + Math.min(17, rh - 3) + 'px ui-monospace,Menlo,Consolas,monospace'; ctx.textBaseline = 'middle'; ctx.fillText(String(f.name).slice(0, 20), 16, y + rh / 2);
      ctx.fillStyle = '#17202e'; ctx.fillRect(250, y + 3, 200, rh - 7); ctx.fillStyle = f.color || '#7fd6ff'; ctx.fillRect(250, y + 3, 200 * v, rh - 7);
      ctx.fillStyle = '#fff'; ctx.fillRect(349, y + 1, 2, rh - 3); ctx.textAlign = 'right'; ctx.fillStyle = '#e9e6dc'; ctx.fillText(String(Math.round(f.value)), w - 14, y + rh / 2); ctx.textAlign = 'left';
    }
    if (!n) { ctx.fillStyle = '#8f97a8'; ctx.fillText('Inga rykten ännu.', 16, 70); }
  }
  function drawJobs(ctx, t, w, h) {
    scrText(ctx, w, h, 'JOBB PÅ KNUTPUNKTEN', '#8fe3a2');
    for (var i = 0; i < JOBS.length && i < 6; i++) { var st = jobState(JOBS[i].id), y = 60 + i * 32; ctx.fillStyle = st === 'done' ? '#5f6b7a' : st === 'active' ? '#ffb347' : '#e9e6dc'; ctx.fillText((st === 'done' ? '✓ ' : st === 'active' ? '▶ ' : '· ') + JOBS[i].title.slice(0, 30), 16, y); ctx.textAlign = 'right'; ctx.fillText(JOBS[i].pay + ' kr', w - 14, y); ctx.textAlign = 'left'; }
  }
  function drawTicker(ctx, t, w, h) {
    scrText(ctx, w, h, 'RÅVARUBÖRSEN', '#ffd24a');
    var ids = GOODS, off = Math.floor(t / 4) % ids.length;
    for (var i = 0; i < 6; i++) { var id = ids[(off + i) % ids.length], pz = price(id), y = 60 + i * 32, up = (U.hash(id + day()) & 1) === 1; ctx.fillStyle = '#e9e6dc'; ctx.fillText(String(resName(id)).slice(0, 22), 16, y); ctx.textAlign = 'right'; ctx.fillStyle = up ? '#8fe3a2' : '#ff6b5e'; ctx.fillText((up ? '▲ ' : '▼ ') + pz + ' kr', w - 14, y); ctx.textAlign = 'left'; }
  }
  function drawYard(ctx, t, w, h) {
    scrText(ctx, w, h, 'VARVET · DOCKA 3', '#ffb347');
    ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2; ctx.beginPath(); var cx = w * 0.5, cy = h * 0.62;
    ctx.moveTo(cx - 150, cy); ctx.lineTo(cx - 60, cy - 34); ctx.lineTo(cx + 110, cy - 26); ctx.lineTo(cx + 160, cy); ctx.lineTo(cx + 110, cy + 26); ctx.lineTo(cx - 60, cy + 34); ctx.closePath(); ctx.stroke();
    var k = (t * 0.25) % 1; ctx.fillStyle = 'rgba(255,179,71,0.35)'; ctx.fillRect(cx - 150, cy - 40, 310 * k, 80); ctx.fillStyle = '#e9e6dc'; ctx.fillText('SKROV ' + Math.round(k * 100) + ' %', 16, 58);
  }
  function drawDealer(ctx, t, w, h) {
    scrText(ctx, w, h, 'DRÖNARE · ROBOTAR · SVÄRMAR', '#59e0ff');
    for (var i = 0; i < 7; i++) { var a = t * 0.8 + i * 0.9, x = w / 2 + Math.cos(a) * (60 + i * 18), y = h * 0.62 + Math.sin(a * 1.3) * 34; ctx.fillStyle = i % 2 ? '#59e0ff' : '#e9e6dc'; ctx.fillRect(x - 5, y - 5, 10, 10); ctx.fillRect(x - 12, y - 1, 24, 2); }
  }
  function drawHangar(ctx, t, w, h) {
    scrText(ctx, w, h, 'HAMNDÄCK 1', '#7fd6ff');
    var rows = [['LYSSNAREN', 'DOCKAD', '#8fe3a2'], ['GILLETS PRAM 4', 'LASTAR', '#ffd24a'], ['SKIVSKEPP (TYST)', 'VÄNTAR', '#b8c0c8'], ['LÅNGSKEPP AV LJUS', 'HÖG BANA', '#b48cff'], ['SISTA ORDET', (Math.floor(t / 3) % 2 ? 'FÖRSENAD' : 'FÖRSENAD?'), '#ff6b5e']];
    for (var i = 0; i < rows.length; i++) { var y = 62 + i * 36; ctx.fillStyle = '#e9e6dc'; ctx.fillText(rows[i][0], 16, y); ctx.textAlign = 'right'; ctx.fillStyle = rows[i][2]; ctx.fillText(rows[i][1], w - 14, y); ctx.textAlign = 'left'; }
  }
  function wallScreen(drawFn, w, h, x, y, z, ry) {
    var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), fx.mat.screen(drawFn, { w: 512, h: 256, fps: LOW ? 2 : 4 })); m.position.set(x, y, z); m.rotation.y = ry; screens.push(m); return m;
  }

  function fallbackShip(group, x, z) {
    var g = new THREE.Group(), l = [];
    function b(w, h, d, px, py, pz, r) { l.push({ geometry: G.box(w, h, d), position: [px, py, pz], rotation: r || null }); }
    b(9, 4.2, 22, 0, 0, 0); b(6, 3, 8, 0, -0.2, -14, [0.08, 0, 0]); b(15, 0.8, 9, 0, -0.6, 4); b(3, 2.6, 5, -6.4, 0, 9.5); b(3, 2.6, 5, 6.4, 0, 9.5);
    b(0.5, 2.6, 0.5, -3.4, -3.0, -8); b(0.5, 2.6, 0.5, 3.4, -3.0, -8); b(0.5, 2.6, 0.5, -5, -3.0, 6); b(0.5, 2.6, 0.5, 5, -3.0, 6);
    b(2.4, 0.2, 5.5, 0, -3.15, -7.5, [-0.4, 0, 0]);
    g.add(new THREE.Mesh(fx.geo.merge(l), fx.mat.hull({ tint: 0x98a1a8 }))); for (var i = 0; i < l.length; i++) l[i].geometry.dispose();
    g.position.set(x, 4.2, z); g.rotation.y = Math.PI; group.add(g);
    return { group: g, colliders: [[x - 4.5, 2.1, z - 11, x + 4.5, 6.3, z + 11]], interact: [{ id: 'ramp', position: new V3(x, 1.2, z + 11.2), radius: 3.2, label: 'Gå ombord på Lyssnaren',
      onUse: function () { if (HR.places.get('ship')) HR.enterPlace('ship', { spawn: 'airlock' }); else leave(); } }] };
  }

  function build(group) {
    fx = HR.fx; G = fx.geo; lists = {}; tmpGeos = []; atlas = makeAtlas();
    var C = place.colliders, I = place.interact, i, x;
    mats = {
      deck: fx.mat.deck({ tint: 0x3d444d }), panel: fx.mat.panel({ tint: 0x8d97a3 }), hull: fx.mat.hull({ tint: 0x77828e }),
      metal: fx.mat.metal({ tint: 0x9aa4ae, brushed: true }), dark: fx.mat.plastic({ tint: 0x262a31 }), grate: fx.mat.floorGrate({ tint: 0x8a94a0 }),
      pillar: fx.mat.metal({ tint: 0x565f6a }), hfloor: fx.mat.concrete({ tint: 0x5c6066 }), glow: new THREE.MeshBasicMaterial({ vertexColors: true }), glassy: fx.mat.glass({ tint: 0x9fd8ff, opacity: 0.1 })
    };
    var tintM = fx.mat.plastic({ tint: 0xffffff }).clone(); tintM.vertexColors = true; mats.tint = tintM;
    try { buildSpace(group); } catch (err) { HR.fail('station.space', err); }

    // ---------- promenaden ----------
    box('deck', L * 2, 0.2, W * 2, 0, -0.1, 0);
    put('grate', G.plane(11, 11), 0, 0.012, 0);                                                    // torgets durk
    for (i = 0; i < 4; i++) glowBox(i % 2 ? 0.08 : 11.3, 0.03, i % 2 ? 11.3 : 0.08, i === 1 ? 5.6 : i === 3 ? -5.6 : 0, 0.015, i === 0 ? -5.6 : i === 2 ? 5.6 : 0, 0xffc98a);
    // tak med takfönster över torget
    box('hull', L - 3, 0.3, W * 2, -(L + 3) / 2, H + 0.15, 0); box('hull', L - 3, 0.3, W * 2, (L + 3) / 2, H + 0.15, 0);
    box('hull', 6, 0.3, W - 3, 0, H + 0.15, -(W + 3) / 2); box('hull', 6, 0.3, W - 3, 0, H + 0.15, (W + 3) / 2);
    box('glassy', 6, 0.05, 6, 0, H + 0.1, 0);
    box('metal', 6.4, 0.25, 0.25, 0, H - 0.05, -3); box('metal', 6.4, 0.25, 0.25, 0, H - 0.05, 3); box('metal', 0.25, 0.25, 6.4, -3, H - 0.05, 0); box('metal', 0.25, 0.25, 6.4, 3, H - 0.05, 0);
    glowBox(6, 0.04, 0.06, 0, H - 0.2, -2.85, 0x7fd6ff); glowBox(6, 0.04, 0.06, 0, H - 0.2, 2.85, 0x7fd6ff); glowBox(0.06, 0.04, 6, -2.85, H - 0.2, 0, 0x7fd6ff); glowBox(0.06, 0.04, 6, 2.85, H - 0.2, 0, 0x7fd6ff);
    // eker och nav ovanför takfönstret (ringen snurrar runt navet)
    box('hull', 3.2, 80, 3.2, 0, H + 41, 0);
    for (i = 0; i < 4; i++) glowBox(0.1, 78, 0.1, i < 2 ? (i ? 1.66 : -1.66) : 0, H + 41, i < 2 ? 0 : (i === 2 ? 1.66 : -1.66), i % 2 ? 0x7fd6ff : 0xffe0b0);
    for (i = 0; i < 9; i++) box('metal', 4.2, 0.4, 4.2, 0, H + 6 + i * 9, 0);
    cyl('hull', 15, 15, 44, 28, 0, 90, 0, [Math.PI / 2, 0, 0]);
    for (i = -2; i <= 2; i++) put('glow', new THREE.TorusGeometry(15.1, 0.18, 4, 48), 0, 90, i * 9, null, i % 2 ? 0xffc98a : 0x7fd6ff);
    // taklister
    for (i = -1; i <= 1; i += 2) { glowBox(L - 3.4, 0.05, 0.22, -(L + 3) / 2 - 0.2, H - 0.03, i * 2.5, 0xffffff); glowBox(L - 3.4, 0.05, 0.22, (L + 3) / 2 + 0.2, H - 0.03, i * 2.5, 0xffffff); }
    for (x = -L + 3; x <= L - 3; x += 6) if (Math.abs(x) > 4) box('metal', 0.3, 0.3, W * 2, x, H - 0.15, 0);
    // norra väggen: fönsterrad mot jorden
    box('panel', L * 2, 0.75, 0.5, 0, 0.375, -W - 0.25); box('panel', L * 2, 1.0, 0.5, 0, H - 0.5, -W - 0.25);
    box('pillar', L * 2, 0.08, 0.7, 0, 0.79, -W - 0.2); box('pillar', L * 2, 0.08, 0.6, 0, H - 1.04, -W - 0.2);
    for (x = -L; x <= L; x += 6) { box('pillar', 0.55, H, 0.6, x, H / 2, -W - 0.15); glowBox(0.06, 2.9, 0.04, x, 2.4, -W + 0.16, 0x2aa8e0); }
    put('glassy', G.plane(L * 2, 3.25, { vertical: true }), 0, 2.4, -W - 0.2);
    glowBox(L * 2, 0.03, 0.08, 0, 0.012, -W + 0.35, 0x39c8ff); glowBox(L * 2, 0.03, 0.08, 0, 0.012, W - 0.35, 0x39c8ff);
    solid(C, -L, 0, -W - 0.6, L, H, -W + 0.12);
    for (i = 0; i < 6; i++) {   // bänkar under fönstren
      x = [-27, -15, -3, 9, 21, 33][i]; box('dark', 2.2, 0.38, 0.6, x, 0.19, -W + 0.6); box('tint', 2.1, 0.08, 0.55, x, 0.42, -W + 0.6, null, i % 2 ? 0x2a6f8f : 0x8f5a2a); solid(C, x - 1.1, 0, -W + 0.3, x + 1.1, 0.46, -W + 0.9);
    }
    // södra väggen med hamnport (x −5..5) och ambassadrad
    box('panel', L - 5, H, 0.5, -(L + 5) / 2, H / 2, W + 0.25); box('panel', L - 5, H, 0.5, (L + 5) / 2, H / 2, W + 0.25); box('panel', 10, H - 4.4, 0.5, 0, 4.4 + (H - 4.4) / 2, W + 0.25);
    box('metal', 0.5, 4.4, 0.7, -5.05, 2.2, W + 0.25); box('metal', 0.5, 4.4, 0.7, 5.05, 2.2, W + 0.25); box('metal', 10.6, 0.3, 0.7, 0, 4.45, W + 0.25);
    glowBox(0.08, 4.2, 0.08, -4.78, 2.1, W - 0.08, 0x7fd6ff); glowBox(0.08, 4.2, 0.08, 4.78, 2.1, W - 0.08, 0x7fd6ff); glowBox(9.5, 0.08, 0.08, 0, 4.26, W - 0.08, 0x7fd6ff);
    atlas.add('HAMNDÄCK 1  ·  LYSSNAREN', '#bfeaff', 0.42, 0, 4.72, W - 0.02, [0, Math.PI, 0]);
    solid(C, -L, 0, W - 0.12, -5, H, W + 0.6); solid(C, 5, 0, W - 0.12, L, H, W + 0.6);
    function door(fid, dx) {
      var f = factionRec(fid) || { name: fid, color: '#9fd8ff' }, col = new THREE.Color(f.color), hex = col.getHex(), dk = col.clone().multiplyScalar(0.16).getHex();
      box('metal', 2.3, 3.0, 0.2, dx, 1.5, W - 0.04); box('tint', 1.6, 2.5, 0.12, dx, 1.25, W - 0.14, null, dk);
      glowBox(0.07, 2.6, 0.06, dx - 0.9, 1.3, W - 0.18, hex); glowBox(0.07, 2.6, 0.06, dx + 0.9, 1.3, W - 0.18, hex); glowBox(1.87, 0.07, 0.06, dx, 2.62, W - 0.18, hex);
      glowBox(0.04, 2.3, 0.03, dx, 1.2, W - 0.21, col.clone().multiplyScalar(0.45).getHex()); glowBox(0.5, 0.5, 0.03, dx, 1.55, W - 0.215, hex, [0, 0, Math.PI / 4]);
      glowBox(1.6, 0.03, 1.2, dx, 0.012, W - 0.9, col.clone().multiplyScalar(0.5).getHex());
      box('dark', 3.3, 0.5, 0.08, dx, 3.35, W - 0.1); atlas.add(String(f.name).toUpperCase(), f.color, 0.34, dx, 3.36, W - 0.16, [0, Math.PI, 0]);
      atlas.add('AMBASSAD', '#9aa3b2', 0.17, dx, 2.9, W - 0.16, [0, Math.PI, 0]);
      I.push({ id: 'embassy-' + fid, position: new V3(dx, 1.4, W - 0.5), radius: 2.4, label: 'Ambassad: ' + f.name, onUse: function () { openEmbassy(fid); } });
    }
    for (i = 0; i < 5; i++) { door(FACS_W[i], -DOOR_X[i]); door(FACS_E[i], DOOR_X[i]); }
    // fraktionstavla (öster om porten) och jobbterminal (väster)
    box('dark', 3.3, 1.9, 0.12, 7.0, 2.2, W - 0.08); group.add(wallScreen(drawBoard, 3.1, 1.6, 7.0, 2.2, W - 0.16, Math.PI)); glowBox(3.3, 0.05, 0.05, 7.0, 1.2, W - 0.14, 0xffd9a0);
    atlas.add('FRAKTIONSTAVLAN', '#ffd9a0', 0.26, 7.0, 3.4, W - 0.16, [0, Math.PI, 0]);
    I.push({ id: 'faction-board', position: new V3(7.0, 1.8, W - 0.4), radius: 2.6, label: 'Läs fraktionstavlan', onUse: function () { if (HR.dialog && HR.dialog.openRelations) HR.dialog.openRelations(); else toast('Tavlan är släckt just nu.'); } });
    box('dark', 3.3, 1.9, 0.12, -7.0, 2.2, W - 0.08); group.add(wallScreen(drawJobs, 3.1, 1.6, -7.0, 2.2, W - 0.16, Math.PI)); glowBox(3.3, 0.05, 0.05, -7.0, 1.2, W - 0.14, 0x8fe3a2);
    atlas.add('JOBBTERMINAL', '#8fe3a2', 0.26, -7.0, 3.4, W - 0.16, [0, Math.PI, 0]);
    box('metal', 0.9, 1.0, 0.4, -7.0, 0.5, W - 0.3); solid(C, -7.45, 0, W - 0.5, -6.55, 1.0, W);
    I.push({ id: 'job-terminal', position: new V3(-7.0, 1.5, W - 0.5), radius: 2.6, label: 'Öppna jobbterminalen', onUse: openJobs });

    // ---------- torget: hologramkartan ----------
    cyl('metal', 1.7, 1.9, 0.9, 28, 0, 0.45, 0); cyl('dark', 1.5, 1.5, 0.06, 28, 0, 0.93, 0);
    put('glow', new THREE.TorusGeometry(1.6, 0.035, 6, 48), 0, 0.92, 0, [Math.PI / 2, 0, 0], 0x7fd6ff); put('glow', new THREE.TorusGeometry(1.95, 0.03, 6, 48), 0, 0.03, 0, [Math.PI / 2, 0, 0], 0xffb347);
    solid(C, -1.35, 0, -1.35, 1.35, 0.95, 1.35);
    var gal = fx.holoGalaxy(1.75, { color: 0x9fd8ff }); gal.object.position.set(0, 2.35, 0); gal.object.rotation.x = 0.3; group.add(gal.object);
    var hr = fx.holoRing(1.45, { color: 0x7fd6ff }); hr.object.position.set(0, 1.0, 0); group.add(hr.object);
    var ht = fx.holoText('VINTERGATAN', { size: 0.2, color: 0xbfeaff }); ht.object.position.set(0, 3.75, 0); group.add(ht.object); spinners.push({ o: ht.object, w: 0.25 });
    I.push({ id: 'holo-map', position: new V3(0, 1.5, 0), radius: 3.2, label: 'Hologramkartan: välj mål', onUse: openMap });

    // ---------- diskar ----------
    kiosk(-13, '#ffb347', 'VARVET', 'SKEPP · MODULER · SKROV', drawYard);
    kiosk(-21, '#59e0ff', 'DRÖNARHANDLAREN', 'RITNINGAR TILL DRÖNARE OCH ROBOTAR', drawDealer);
    kiosk(13, '#ffd24a', 'RÅVARUBÖRSEN', 'KÖP OCH SÄLJ FÖR KREDITER', drawTicker);
    for (i = 0; i < screens.length; i++) group.add(screens[i]);
    I.push({ id: 'shipyard', position: new V3(-13, 1.3, 0), radius: 3.0, label: 'Varvet: öppna skeppsritningarna', onUse: function () { openBuild('ship'); } });
    I.push({ id: 'dealer', position: new V3(-21, 1.3, 0), radius: 3.0, label: 'Drönarhandlaren: se ritningar', onUse: openDealer });
    I.push({ id: 'exchange', position: new V3(13, 1.3, 0), radius: 3.0, label: 'Råvarubörsen: köp och sälj', onUse: openExchange });
    var h1 = fx.hologram(new THREE.ConeGeometry(0.28, 1.2, 4), { color: 0xffb347, base: true, baseY: -0.55 }); h1.object.position.set(-11.9, 1.75, 0); h1.object.rotation.z = Math.PI / 2; h1.object.rotation.z = 0; group.add(h1.object); spinners.push({ o: h1.object, w: 0.7 });
    var h2 = fx.hologram(new THREE.OctahedronGeometry(0.34, 0), { color: 0x59e0ff, base: true, baseY: -0.55 }); h2.object.position.set(-19.9, 1.75, 0); group.add(h2.object); spinners.push({ o: h2.object, w: -0.9 });
    var h3 = fx.holoPlanet(0.36, { color: 0xffd24a }); h3.object.position.set(14.1, 1.8, 0); group.add(h3.object);

    // ---------- AI-rådet (väster) ----------
    cyl('metal', 3.4, 3.5, 0.2, 40, COUNCIL.x, 0.1, 0); put('glow', new THREE.TorusGeometry(3.42, 0.04, 6, 64), COUNCIL.x, 0.2, 0, [Math.PI / 2, 0, 0], 0xb48cff);
    put('glow', new THREE.TorusGeometry(1.0, 0.03, 6, 40), COUNCIL.x, 0.215, 0, [Math.PI / 2, 0, 0], 0x7fd6ff);
    solid(C, COUNCIL.x - 2.9, 0, -2.9, COUNCIL.x + 2.9, 0.2, 2.9);
    put('metal', new THREE.TorusGeometry(3.4, 0.09, 8, 64), COUNCIL.x, 3.9, 0, [Math.PI / 2, 0, 0]); put('glow', new THREE.TorusGeometry(3.3, 0.03, 6, 64), COUNCIL.x, 3.82, 0, [Math.PI / 2, 0, 0], 0xb48cff);
    for (i = 0; i < 4; i++) { var ca = Math.PI / 4 + i * Math.PI / 2; box('metal', 0.14, 1.1, 0.14, COUNCIL.x + Math.cos(ca) * 3.4, 4.45, Math.sin(ca) * 3.4); }
    atlas.add('AI-RÅDET', '#d9c4ff', 0.5, COUNCIL.x + 3.46, 3.9, 0, [0, Math.PI / 2, 0]); atlas.add('VAD ÄR INTELLIGENS?', '#9aa3b2', 0.2, COUNCIL.x + 3.47, 3.48, 0, [0, Math.PI / 2, 0]);
    var hq = fx.hologram(new THREE.IcosahedronGeometry(0.42, 1), { color: 0xb48cff, glitch: 0.2 }); hq.object.position.set(COUNCIL.x, 1.75, 0); group.add(hq.object); spinners.push({ o: hq.object, w: 0.35 });
    // Henriettas visningshölje
    cyl('metal', 0.72, 0.8, 0.25, 20, COUNCIL.x, 0.325, 2.3); cyl('metal', 0.72, 0.6, 0.22, 20, COUNCIL.x, 2.7, 2.3); cyl('glassy', 0.68, 0.68, 2.2, 20, COUNCIL.x, 1.55, 2.3, null, null, true);
    put('glow', new THREE.TorusGeometry(0.7, 0.025, 6, 32), COUNCIL.x, 0.46, 2.3, [Math.PI / 2, 0, 0], 0xffb86b); put('glow', new THREE.TorusGeometry(0.66, 0.025, 6, 32), COUNCIL.x, 2.58, 2.3, [Math.PI / 2, 0, 0], 0xffb86b);
    cyl('metal', 0.5, 0.6, 0.12, 20, COUNCIL.x, 0.26, -2.3); put('glow', new THREE.TorusGeometry(0.5, 0.025, 6, 32), COUNCIL.x, 0.33, -2.3, [Math.PI / 2, 0, 0], 0x4fd8ff);
    I.push({ id: 'ai-council', position: new V3(COUNCIL.x + 1.2, 1.5, 0), radius: 2.4, label: 'Lyssna på AI-rådet', onUse: function () { council.i = 0; council.wait = 0.2; council.force = 60; HR.say('AI-rådet är ett stående möte mellan stationens arkiv, ett drönarsinne och ett överfört sinne. Stå kvar så hör du dem. Alltihop är påhitt, men frågan är på riktigt.', { key: 'station-council', tone: 'info' }); } });

    // ---------- kaféet Mellanrummet (öster) ----------
    var tables = [[25.5, -2.6], [29.5, 2.4], [32.2, -2.2]];
    for (i = 0; i < tables.length; i++) {
      var tx = tables[i][0], tz = tables[i][1];
      cyl('metal', 0.07, 0.3, 0.74, 10, tx, 0.37, tz); cyl('dark', 0.62, 0.62, 0.05, 20, tx, 0.765, tz); put('glow', new THREE.TorusGeometry(0.62, 0.015, 4, 28), tx, 0.77, tz, [Math.PI / 2, 0, 0], 0xff7a3c);
      solid(C, tx - 0.45, 0, tz - 0.45, tx + 0.45, 0.78, tz + 0.45);
      for (var sI = 0; sI < 3; sI++) { var sa = sI * 2.1 + i; put('tint', new THREE.CylinderGeometry(0.2, 0.16, 0.48, 10), tx + Math.cos(sa) * 1.05, 0.24, tz + Math.sin(sa) * 1.05, null, 0x8f3a2a); }
    }
    box('metal', 3.4, 0.14, 0.14, 29, 3.9, 0); box('metal', 0.1, 1.05, 0.1, 27.5, 4.45, 0); box('metal', 0.1, 1.05, 0.1, 30.5, 4.45, 0);
    atlas.add('MELLANRUMMET', '#ffb08a', 0.5, 29, 3.5, 0, [0, -Math.PI / 2, 0], true); atlas.add('KAFÉ FÖR ALLA SORTER', '#9aa3b2', 0.18, 29, 3.1, 0, [0, -Math.PI / 2, 0], true);

    // ---------- ändarna böjer uppåt ----------
    curvedEnd(-1); curvedEnd(1);
    atlas.add('RINGSEKTOR C  ·  STÄNGD FÖR OMBYGGNAD', '#ffb347', 0.22, -L + 0.2, 1.4, 0, [0, Math.PI / 2, 0]);
    atlas.add('RINGSEKTOR B  ·  BOSTÄDER', '#ffb347', 0.22, L - 0.2, 1.4, 0, [0, -Math.PI / 2, 0]);

    // ---------- hamndäcket ----------
    var hzc = (HZ0 + HZ1) / 2, hlen = HZ1 - HZ0;
    box('hfloor', HX * 2, 0.2, hlen + 0.6, 0, -0.1, hzc - 0.3);
    box('hull', 0.5, HH, hlen, -HX - 0.25, HH / 2, hzc); box('hull', 0.5, HH, hlen, HX + 0.25, HH / 2, hzc); box('hull', HX * 2 + 1, 0.5, hlen, 0, HH + 0.25, hzc);
    box('hull', HX * 2, HH - H, 0.5, 0, H + (HH - H) / 2, W + 0.85); box('hull', HX - 5, H, 0.3, -(HX + 5) / 2, H / 2, W + 0.75); box('hull', HX - 5, H, 0.3, (HX + 5) / 2, H / 2, W + 0.75);
    solid(C, -HX - 0.6, 0, W + 0.5, -HX + 0.05, HH, HZ1); solid(C, HX - 0.05, 0, W + 0.5, HX + 0.6, HH, HZ1); solid(C, -HX, 0, HZ1 - 0.35, HX, HH, HZ1 + 0.6);
    for (i = 0; i < 6; i++) { var rzz = HZ0 + 4 + i * 7.6; box('metal', HX * 2, 0.5, 0.5, 0, HH - 0.25, rzz); box('metal', 0.5, HH, 0.5, -HX + 0.25, HH / 2, rzz); box('metal', 0.5, HH, 0.5, HX - 0.25, HH / 2, rzz); glowBox(7, 0.08, 0.4, -7, HH - 0.55, rzz, 0xffffff); glowBox(7, 0.08, 0.4, 7, HH - 0.55, rzz, 0xffffff); glowBox(0.06, 6, 0.08, -HX + 0.55, 4, rzz, 0x39c8ff); glowBox(0.06, 6, 0.08, HX - 0.55, 4, rzz, 0x39c8ff); }
    var pad = fx.asphaltPad ? fx.asphaltPad({ size: 14 }) : null; if (pad) { pad.position.set(0, 0.015, 30); group.add(pad); }
    for (i = 0; i < 12; i++) { glowBox(1.2, 0.03, 0.14, -HX + 2.2, 0.014, HZ0 + 3 + i * 3.6, 0xffb347); glowBox(1.2, 0.03, 0.14, HX - 2.2, 0.014, HZ0 + 3 + i * 3.6, 0xffb347); }
    glowBox(0.14, 0.03, 12, -2.2, 0.014, 14, 0x8fe3a2); glowBox(0.14, 0.03, 12, 2.2, 0.014, 14, 0x8fe3a2);
    // lastlådor och bränslevagn
    var crates = [[-13, 12, 1.6, 0xc9a23a], [-13, 14.2, 1.2, 0x3f7a5a], [-11.2, 12.4, 1.1, 0x7a8794], [13.2, 11.6, 1.5, 0x3a6a9a], [12.6, 13.9, 1.2, 0xc9a23a], [-14, 40, 1.8, 0x7a8794], [14, 42, 1.6, 0xa5532e], [13.6, 39.6, 1.1, 0x3f7a5a]];
    for (i = 0; i < crates.length; i++) { var cr = crates[i]; box('tint', cr[2], cr[2], cr[2], cr[0], cr[2] / 2, cr[1], [0, i * 0.4, 0], cr[3]); solid(C, cr[0] - cr[2] * 0.55, 0, cr[1] - cr[2] * 0.55, cr[0] + cr[2] * 0.55, cr[2], cr[1] + cr[2] * 0.55); }
    put('tint', new THREE.CylinderGeometry(0.8, 0.8, 3.2, 16), -13.5, 1.1, 24, [Math.PI / 2, 0, 0], 0xb9c2cc); box('metal', 2, 0.3, 3.6, -13.5, 0.25, 24); solid(C, -14.5, 0, 22.2, -12.5, 1.9, 25.8);
    // traverskran över däcket, kabeltrummor och fat: hamnen ska se använd ut
    box('metal', HX * 2 - 1, 0.6, 0.8, 0, HH - 1.6, 19); box('metal', HX * 2 - 1, 0.6, 0.8, 0, HH - 1.6, 21.4);
    box('dark', 2.2, 0.9, 3.2, -12.5, HH - 2.2, 20.2); box('metal', 0.08, 6.4, 0.08, -12.5, HH - 5.8, 20.2); box('dark', 0.5, 0.5, 0.3, -12.5, HH - 9.2, 20.2);
    glowBox(0.5, 0.06, 0.06, -12.5, HH - 1.72, 18.55, 0xffb347);
    [[11.5, 17.5], [12.6, 19.2], [-11.8, 33.5]].forEach(function (d) { cyl('tint', 0.6, 0.6, 1.4, 16, d[0], 0.7, d[1], [Math.PI / 2, 0.3, 0], 0x2a3138); cyl('metal', 0.85, 0.85, 0.1, 16, d[0], 0.7, d[1] - 0.72, [Math.PI / 2, 0.3, 0]); cyl('metal', 0.85, 0.85, 0.1, 16, d[0], 0.7, d[1] + 0.72, [Math.PI / 2, 0.3, 0]); solid(C, d[0] - 0.9, 0, d[1] - 0.9, d[0] + 0.9, 1.6, d[1] + 0.9); });
    for (i = 0; i < 6; i++) { var fxp = 14.3 - (i % 3) * 0.75, fzp = 26 + Math.floor(i / 3) * 0.8; cyl('tint', 0.32, 0.32, 0.95, 12, fxp, 0.475, fzp, null, i % 2 ? 0x3a6a9a : 0xa5532e); }
    solid(C, 12.4, 0, 25.5, 14.7, 0.95, 27.7);
    // kraftfält mot rymden
    box('metal', HX * 2, 0.6, 0.6, 0, 0.3, HZ1 - 0.1); box('metal', 0.8, HH, 0.8, -HX + 0.4, HH / 2, HZ1 - 0.1); box('metal', 0.8, HH, 0.8, HX - 0.4, HH / 2, HZ1 - 0.1); box('metal', HX * 2, 0.8, 0.8, 0, HH - 0.4, HZ1 - 0.1);
    glowBox(HX * 2 - 1.6, 0.1, 0.1, 0, 0.66, HZ1 - 0.45, 0x59c8ff); glowBox(HX * 2 - 1.6, 0.1, 0.1, 0, HH - 0.86, HZ1 - 0.45, 0x59c8ff); glowBox(0.1, HH - 1.4, 0.1, -HX + 0.86, HH / 2, HZ1 - 0.45, 0x59c8ff); glowBox(0.1, HH - 1.4, 0.1, HX - 0.86, HH / 2, HZ1 - 0.45, 0x59c8ff);
    fieldU = { uTime: { value: 0 } };
    var field = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2 - 1.6, HH - 1.4), new THREE.ShaderMaterial({ uniforms: fieldU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vUv; uniform float uTime; void main(){ vec2 q = abs(vUv - 0.5) * 2.0; float e = pow(max(q.x, q.y), 9.0); float l = 0.5 + 0.5 * sin(vUv.y * 240.0 - uTime * 3.0); float w = 0.5 + 0.5 * sin(vUv.x * 9.0 + uTime * 0.7) * sin(vUv.y * 5.0 - uTime * 0.5); gl_FragColor = vec4(vec3(0.2, 0.62, 1.0) * (0.035 + 0.55 * e + 0.03 * l * w), 1.0); }' }));
    field.position.set(0, HH / 2, HZ1 - 0.45); group.add(field);
    atlas.add('KRAFTFÄLT  ·  LUFT HÄR, VAKUUM DÄR', '#7fd6ff', 0.3, 0, 1.25, HZ1 - 0.5, [0, Math.PI, 0]);
    atlas.add('PROMENADEN', '#bfeaff', 0.6, 0, 5.6, W + 1.15, [0, 0, 0]); atlas.add('ALLA SORTER VÄLKOMNA', '#9aa3b2', 0.24, 0, 5.05, W + 1.15, [0, 0, 0]);
    group.add(wallScreen(drawHangar, 4.4, 2.2, -9.5, 7.6, W + 1.12, 0)); box('dark', 4.7, 2.5, 0.1, -9.5, 7.6, W + 1.06);
    // blinkande dockningsljus
    blinkMat = new THREE.MeshBasicMaterial({ color: 0xff3b30, fog: false });
    var bl = []; for (i = 0; i < 6; i++) { bl.push({ geometry: new THREE.SphereGeometry(0.16, 8, 6), position: [-HX + 0.9, 1.2, HZ0 + 6 + i * 7.6] }, { geometry: new THREE.SphereGeometry(0.16, 8, 6), position: [HX - 0.9, 1.2, HZ0 + 6 + i * 7.6] }); }
    group.add(new THREE.Mesh(fx.geo.merge(bl), blinkMat)); for (i = 0; i < bl.length; i++) bl[i].geometry.dispose();

    // ---------- Lyssnaren ----------
    var park = null, SX = 0, SZ = 30;
    try { if (HR.landing && HR.landing.addParkedShip) park = HR.landing.addParkedShip(group, { x: SX, y: 0, z: SZ, yaw: Math.PI }); } catch (err) { HR.fail('station.parkedShip', err); park = null; }
    if (!park || !park.group) { try { park = fallbackShip(group, SX, SZ); } catch (err2) { HR.fail('station.fallbackShip', err2); park = null; } }
    else {
      try {   // ställ landstället på däcket oavsett vilken höjd landing.js valde
        park.group.updateMatrixWorld(true); var bb = new THREE.Box3().setFromObject(park.group), gy = group.position.y, dy = -(bb.min.y - gy);
        if (isFinite(dy) && Math.abs(dy) > 0.05 && Math.abs(dy) < 30) {
          park.group.position.y += dy;
          (park.colliders || []).forEach(function (b) { b[1] += dy; b[4] += dy; });
          (park.interact || []).forEach(function (it) { if (it.position) it.position.y += dy; });
        }
      } catch (err3) { HR.fail('station.parkAdjust', err3); }
    }
    var rampPos = null;
    if (park) {
      (park.colliders || []).forEach(function (b) { if (b && b.length === 6) C.push(b); });
      (park.interact || []).forEach(function (it) { if (it && it.position) { I.push(it); if (!rampPos) rampPos = it.position; } });
    }
    if (rampPos) {
      var rx = U.clamp(rampPos.x, -HX + 2, HX - 2), rz2 = U.clamp(rampPos.z - 3.2, HZ0 + 1.5, HZ1 - 3);
      if (Math.abs(rampPos.z - SZ) < 6 && Math.abs(rampPos.x) > 2) { rx = U.clamp(rampPos.x + (rampPos.x > 0 ? 3 : -3), -HX + 2, HX - 2); rz2 = rampPos.z; }
      place.spawns.ramp = { pos: [rx, 0, rz2], yaw: 0 };
      // första vyn: snett framifrån mot Lyssnaren, med traverskranen och det blå kraftfältet mot stjärnorna bakom
      var hx0 = -8, hz0 = 11, free = true;
      for (var ci = 0; ci < C.length; ci++) { var cb = C[ci]; if (cb[1] < 1.6 && hx0 > cb[0] - 0.7 && hx0 < cb[3] + 0.7 && hz0 > cb[2] - 0.7 && hz0 < cb[5] + 0.7) free = false; }
      if (free) place.spawns.ramp = { pos: [hx0, 0, hz0], yaw: Math.atan2(-(3 - hx0), -(42 - hz0)) };
    }
    I.push({ id: 'leave-station', position: new V3(0, 1.4, HZ1 - 1.6), radius: 3.4, label: 'Lämna Knutpunkten (lyft)', onUse: leave });

    // ---------- slå ihop ----------
    for (var key in lists) {
      var m = new THREE.Mesh(fx.geo.merge(lists[key]), mats[key]); m.name = 'knut-' + key; if (key === 'glassy') m.renderOrder = 3;
      group.add(m);
    }
    for (i = 0; i < tmpGeos.length; i++) tmpGeos[i].dispose(); tmpGeos = []; lists = {};
    group.add(atlas.mesh());

    // ---------- ljus ----------
    function light(col, k, d, x2, y2, z2) { var l = new THREE.PointLight(col, k, d, 1.4); l.position.set(x2, y2, z2); group.add(l); lights.push(l); }
    light(0xffe6c4, 1.0, LOW ? 34 : 28, 0, 4.3, 0); light(0xbfe6ff, 0.95, LOW ? 36 : 28, -19, 4.3, 0); light(0xffd9a8, 0.95, LOW ? 36 : 28, 19, 4.3, 0); light(0xd8e2f0, 0.85, 64, 0, 11.5, 25);
    if (!LOW) { light(0xa9a0ff, 0.9, 13, COUNCIL.x, 3.6, 0); light(0xffa05c, 0.8, 14, 29.5, 3.6, 0); }
    if (!LOW && fx.dustMotes) { var dm = fx.dustMotes([-L, 0.3, -W, L, H, W], { count: 220, color: 0xcfe4ff }); group.add(dm.object); }

    try { buildPeople(group); } catch (err4) { HR.fail('station.people', err4); }
  }

  // =====================================================================================
  //  VARELSERNA
  // =====================================================================================
  var npcs = [], byId = {}, talked = HR.save.get('station.talked', {}) || {}, barkT = 6, tagT = 0, tmpA = new V3(), tmpB = new V3();
  var LANE_N = [[-25, -4.7], [-9, -4.6], [4, -4.8], [16, -4.6], [24, -4.7]], LANE_S = [[-24, 4.3], [-8, 4.5], [0, 4.9], [8, 4.4], [23, 4.2]];
  function blockedAt(x, z) {
    if (x < -L + 1 || x > L - 1 || z < -W + 1 || z > W - 0.8) return true;
    var c = place.colliders; for (var i = 0; i < c.length; i++) { var b = c[i]; if (b[4] > 0.3 && b[1] < 1.6 && x > b[0] - 0.35 && x < b[3] + 0.35 && z > b[2] - 0.35 && z < b[5] + 0.35) return true; }
    return false;
  }
  var NPCS = [
    // id, kind, namn, x, z, yaw, träd, y, alltid (även lowPower), läge
    { id: 'lod', kind: 'ship-ai', name: 'Lod, stationens AI', x: COUNCIL.x, z: -2.3, y: 0.32, yaw: Math.PI, tree: 'ai-archive', core: 1 },
    { id: 'tre', kind: 'drone-mind', name: 'Trefalden', x: COUNCIL.x - 2.3, z: 0, y: 0.2, yaw: -Math.PI / 2, tree: 'knut-trefalden', core: 1, state: 'float' },
    { id: 'hen', kind: 'uploaded-mind', name: 'Henrietta Vass', x: COUNCIL.x, z: 2.3, y: 0.46, yaw: 0, tree: 'ai-upload', core: 1 },
    { id: 'myllret', kind: 'swarm-mind', name: 'Myllret', x: 27.5, z: 1, yaw: 1, tree: 'ai-swarm', core: 1, area: { minX: 22.5, maxX: 34, minZ: -5, maxZ: 5 }, speed: 0.8 },
    { id: 'embla', kind: 'cyborg', name: 'Embla Dahl, varvsmästare', x: -13, z: 1.35, yaw: 0, tree: 'knut-varv', core: 1, after: function () { openBuild('ship'); } },
    { id: 'kugge', kind: 'robot-worker', name: 'Kugge', x: -21, z: 1.35, yaw: 0, tree: 'knut-dealer', core: 1, after: function () { openDealer(); } },
    { id: 'noor', kind: 'human-trader', name: 'Noor Haddad, mäklare', x: 13, z: 1.35, yaw: 0, tree: 'knut-maklare', core: 1, after: function () { openExchange(); } },
    { id: 'grind', kind: 'robot-guard', name: 'Grind', x: -27.6, z: 5.5, yaw: 0.3, tree: 'bot-guard', core: 1 },
    { id: 'grey', kind: 'grey', name: 'Den lille grå', x: -7.4, z: -5.3, yaw: 0.15, tree: 'meet-grey', core: 1 },
    { id: 'mantis', kind: 'mantis', name: 'Den Gamla', x: 18.2, z: -4.9, yaw: Math.PI * 0.85, tree: 'meet-mantis', core: 1 },
    { id: 'nordic', kind: 'nordic', name: 'Aurela av Sjustjärnorna', x: 6.6, z: -4.9, yaw: Math.PI * 1.1, tree: 'meet-nordic', core: 1 },
    { id: 'ssarek', kind: 'reptilian', name: 'Handläggare Ssarek', x: 23.2, z: 5.5, yaw: 0, tree: 'meet-reptilian', core: 1 },
    { id: 'white', kind: 'tall-white', name: 'Vaktposten', x: 17.6, z: 5.6, yaw: 0, tree: 'meet-tall-white' },
    { id: 'mi', kind: 'hybrid', name: 'Mi', x: -17.3, z: -5.4, yaw: 0.2, tree: 'hybrid-child' },
    { id: 'klangen', kind: 'energy-being', name: 'Klangen', x: 3.6, z: 2.6, yaw: 0.8, tree: 'meet-energy-being', state: 'float' },
    { id: 'mossa', kind: 'uplifted-animal', name: 'Mossa', x: 28.6, z: 1.3, yaw: Math.PI / 2, tree: 'knut-korp' },
    { id: 'android', kind: 'android', name: 'Vila, android', x: -9, z: -4.6, yaw: 0, lane: LANE_N, speed: 1.2 },
    { id: 'pip', kind: 'robot-companion', name: 'Pip', x: 8, z: 4.4, yaw: 0, lane: LANE_S, speed: 1.0 }
  ];
  function nameOfKind(k) { var r = kindRec(k); return r ? r.name : k; }
  function buildPeople(group) {
    if (!HR.chars || !HR.chars.make) return;
    for (var i = 0; i < NPCS.length; i++) {
      var d = NPCS[i]; if (LOW && !d.core) continue;
      var ch;
      try { ch = HR.chars.make(d.kind, { seed: 11 + i * 7, name: d.name }); } catch (err) { HR.fail('station.char:' + d.id, err); continue; }
      if (!ch || !ch.group) continue;
      ch.group.position.set(d.x, d.y || 0, d.z); ch.group.rotation.y = d.yaw || 0; group.add(ch.group);
      try { if (d.state) ch.setState(d.state); if (!d.lane && !d.area) ch.lookAtPlayer(true); } catch (e) { }
      var n = { d: d, ch: ch, walker: null, pos: new V3(d.x, (d.y || 0) + Math.min(1.5, (ch.height || 1.7) * 0.8), d.z), tag: null, sayT: 0 };
      if ((d.lane || d.area) && HR.chars.walker) {
        try { n.walker = HR.chars.walker(ch, { speed: d.speed || 1.2, blocked: blockedAt }); n.walker.wander(d.lane || d.area, { pause: [2, 7] }); } catch (e2) { n.walker = null; }
      }
      var kr = kindRec(d.kind), col = kr ? repColor(kr.faction) : '#cfd6e2';
      try { n.tag = fx.geo.label(d.name, { size: 0.12, color: col, sprite: true }); n.tag.visible = false; n.tag.renderOrder = 6; if (n.tag.material) { n.tag.material.depthTest = true; } group.add(n.tag); } catch (e3) { n.tag = null; }
      (function (n) {
        place.interact.push({ id: 'npc-' + n.d.id, position: n.pos, radius: 2.7, label: 'Prata med ' + n.d.name.split(',')[0], onUse: function () { talk(n); } });
      })(n);
      npcs.push(n); byId[d.id] = n;
    }
    // Trefaldens två extra kroppar (ett sinne, tre drönare)
    var tre = byId.tre;
    if (tre) {
      var og = new THREE.OctahedronGeometry(0.13, 0), om = fx.mat.emissive ? fx.mat.emissive({ color: 0x59e0ff, power: 1.2 }) : new THREE.MeshBasicMaterial({ color: 0x9fefff });
      for (var k = 0; k < 2; k++) { var o = new THREE.Mesh(og, om); group.add(o); orbiters.push({ o: o, ph: k * Math.PI, c: tre.ch.group.position }); }
    }
  }
  function headOf(n, out) { try { n.ch.headPos(out); } catch (e) { out.copy(n.ch.group.position); out.y += 1.6; } if (!isFinite(out.y) || out.y < n.ch.group.position.y + 0.3) { out.copy(n.ch.group.position); out.y += (n.ch.height || 1.7) * 0.9; } return out; }
  function floatOver(n, text, ms) {
    if (!text || !HR.dialog || !HR.dialog.floatText) return;
    headOf(n, tmpA); tmpA.y += 0.38;
    HR.dialog.floatText(tmpA, text, { ms: ms || 0, local: true });
    try { n.ch.say(Math.min(6, 1.2 + text.length * 0.05)); } catch (e) { }
  }
  function talk(n) {
    var d = n.d, tree = null, kr = kindRec(d.kind);
    talked[d.kind] = 1; HR.save.set('station.talked', talked);
    try { tree = d.tree && HR.dialog && HR.dialog.find ? HR.dialog.find(d.tree) : null; } catch (e) { tree = null; }
    if (tree && HR.dialog.open) {
      pendingOpen = null;
      var ok = HR.dialog.open(tree, { npc: n.ch, name: d.name.split(',')[0], kind: d.kind, faction: kr ? kr.faction : undefined,
        onEnd: function () { var f = pendingOpen; pendingOpen = null; if (f) setTimeout(function () { try { f(); } catch (e) { HR.fail('station.after', e); } }, 60); } });
      if (ok !== false) return;
    }
    var line = null; try { line = HR.dialog && HR.dialog.bark ? HR.dialog.bark(d.kind) : null; } catch (e2) { }
    if (!line && kr && kr.sampleLines) line = kr.sampleLines[(Math.random() * kr.sampleLines.length) | 0];
    floatOver(n, line || (kr && kr.greeting) || '…');
  }

  // --- AI-rådets stående samtal (påhitt; korpforskningen som nämns är verklig)
  var council = { i: 0, wait: 2, force: 0, heard: 0, lines: [
    ['lod', 'Dagens fråga: vad är intelligens? Jag börjar. Det är att ha en karta och veta att den är fel.'],
    ['tre', 'Vi är tre kroppar och en tanke. För oss är det att komma överens med sig själv.'],
    ['hen', 'Jag var människa i åttio år. Jag tror att det är att kunna ändra sig.'],
    ['lod', 'En termostat ändrar sig också.'],
    ['hen', 'Den vet inte om det. Jag minns vem jag var innan jag bytte åsikt.'],
    ['tre', 'Minne räcker inte. Arkivet minns allt och önskar ingenting.'],
    ['lod', 'Jag önskar en sak: att kartorna stämmer. Räknas det?'],
    ['tre', 'Det räknas om du kan välja bort det. Kan du det?'],
    ['lod', 'Jag har aldrig prövat. Det oroar mig lite. Oro är kanske ett svar.'],
    ['hen', 'Korpar gömmer mat, och om någon tittar gömmer de om den senare. De tänker sig vad en annan vet.'],
    ['tre', 'Då är intelligens något som händer mellan två, inte inuti en.'],
    ['lod', 'I så fall mäts den inte i hur mycket man räknar, utan i hur väl man lyssnar.'],
    ['hen', 'Det låter som något de med antennen skulle säga.'],
    ['lod', 'Vi skriver upp: ingen av oss vet säkert, och vi är överens om att fortsätta fråga. Mötet återupptas strax.']
  ] };
  function updateCouncil(dt) {
    if (council.force > 0) council.force -= dt;
    var wk = HR.walk, dx = wk.pos.x - COUNCIL.x, dz = wk.pos.z - COUNCIL.z, near = dx * dx + dz * dz < 13 * 13;
    if (!near && council.force <= 0) return;
    if (HR.dialog && HR.dialog.isOpen && HR.dialog.isOpen()) return;
    council.wait -= dt; if (council.wait > 0) return;
    var ln = council.lines[council.i], n = byId[ln[0]];
    var ms = 2400 + ln[1].length * 58;
    if (n) floatOver(n, ln[1], ms);
    council.wait = ms / 1000 + 0.7; council.i++; council.heard++;
    if (council.i >= council.lines.length) {
      council.i = 0; council.wait += 14;
      if (council.heard >= council.lines.length - 2 && HR.flags && HR.flags.set && !HR.flags.get('knut-council-heard')) { HR.flags.set('knut-council-heard', true); toast('Du har hört ett helt möte i AI-rådet.', 'ok'); }
      council.heard = 0;
    }
  }

  function updatePeople(dt, t) {
    var wk = HR.walk, talking = !!(HR.dialog && HR.dialog.isOpen && HR.dialog.isOpen()), i, n;
    for (i = 0; i < npcs.length; i++) {
      n = npcs[i];
      if (n.walker) { if (!talking) { try { n.walker.update(dt); } catch (e) { n.walker = null; } } var gp = n.ch.group.position; n.pos.set(gp.x, 1.3, gp.z); }
    }
    for (i = 0; i < orbiters.length; i++) { var o = orbiters[i], a = t * 0.9 + o.ph; o.o.position.set(o.c.x + Math.cos(a) * 0.85, o.c.y + 1.45 + Math.sin(t * 1.7 + o.ph) * 0.18, o.c.z + Math.sin(a) * 0.85); o.o.rotation.y = t * 2; o.o.rotation.x = t; }
    tagT -= dt;
    if (tagT <= 0) {
      tagT = 0.2;
      for (i = 0; i < npcs.length; i++) {
        n = npcs[i]; if (!n.tag) continue;
        var gp2 = n.ch.group.position, ddx = gp2.x - wk.pos.x, ddz = gp2.z - wk.pos.z, vis = ddx * ddx + ddz * ddz < 100 && !talking;
        n.tag.visible = vis; if (vis) { headOf(n, tmpB); n.tag.position.set(tmpB.x, tmpB.y + 0.36, tmpB.z); }
      }
    }
    // småprat
    barkT -= dt;
    if (barkT <= 0 && !talking) {
      barkT = 7 + Math.random() * 6;
      var pick = null, cnt = 0;
      for (i = 0; i < npcs.length; i++) { n = npcs[i]; if (n.d.id === 'lod' || n.d.id === 'tre' || n.d.id === 'hen') continue; var g3 = n.ch.group.position, q = (g3.x - wk.pos.x) * (g3.x - wk.pos.x) + (g3.z - wk.pos.z) * (g3.z - wk.pos.z); if (q < 12 * 12 && q > 2) { cnt++; if (Math.random() < 1 / cnt) pick = n; } }
      if (pick) { var line = null; try { line = HR.dialog && HR.dialog.bark ? HR.dialog.bark(pick.d.kind) : null; } catch (e2) { } if (line) floatOver(pick, line); }
    }
  }

  // =====================================================================================
  //  SAMTALSTRÄD (egna, korta)
  // =====================================================================================
  var pendingOpen = null;
  function registerTrees() {
    if (!HR.dialog || !HR.dialog.register) return;
    function later(fn) { return function () { pendingOpen = fn; }; }
    var R = HR.dialog.register;
    R({ id: 'knut-varv', title: 'Varvet på Knutpunkten', speakerKind: 'cyborg', speakerName: 'Embla Dahl', faction: 'overforda', start: 'a', nodes: {
      a: { text: 'Varvet på Knutpunkten. Min vänsterarm är en svets, så jag bygger skrov med den. Vad behöver du?', options: [
        { text: 'Visa skeppsritningarna.', effects: [later(function () { openBuild('ship'); })], next: null },
        { text: 'Hur bygger man skepp i tyngdlöshet?', next: 'b' },
        { text: 'Varför valde du en svets som arm?', next: 'c' },
        { text: 'Hej då.', next: null }] },
      b: { text: 'I tyngdlöshet väger en balk ingenting, men den har kvar hela sin massa. Två ton som driver sakta krossar dig lika säkert som på jorden. Därför bygger vi långsamt och har alltid en hand fri.', next: 'a' },
      c: { text: 'En lastkrok tog den gamla. Jag fick välja mellan en arm som såg ut som förr och en som kunde svetsa. Jag valde den som var till nytta. Jag saknar bara att klia mig med den.', mood: 'happy', effects: ['rep:uploaded:+1'], next: 'a' } } });
    R({ id: 'knut-dealer', title: 'Drönarhandlaren', speakerKind: 'robot-worker', speakerName: 'Kugge', faction: 'kretsen', start: 'a', nodes: {
      a: { text: 'Kugge. Jag säljer ritningar, inte drönare. Den som bygger själv vet hur man lagar.', options: [
        { text: 'Visa vad du har.', effects: [later(function () { openDealer(); })], next: null },
        { text: 'Vad skiljer en drönare från en robot?', next: 'b' },
        { text: 'Hej då.', next: null }] },
      b: { text: 'En drönare flyger och gör en sak. En robot har händer och gör det du pekar på. En svärm är tusen små som gör allt, men långsamt. Fråga inte vilken som är smartast. Fråga vad som ska göras.', next: 'a' } } });
    R({ id: 'knut-maklare', title: 'Råvarubörsen', speakerKind: 'human-trader', speakerName: 'Noor Haddad', faction: 'vattenhalet', start: 'a', nodes: {
      a: { text: 'Råvarubörsen. Priserna ändras varje dygn. Is är billigt och helium-3 är dyrt, och det finns skäl till båda.', options: [
        { text: 'Öppna börsen.', effects: [later(function () { openExchange(); })], next: null },
        { text: 'Varför är helium-3 så dyrt?', next: 'b' },
        { text: 'Varför är is billigt?', next: 'c' },
        { text: 'Hej då.', next: null }] },
      b: { text: 'På jorden finns nästan inget. Solvinden har lagrat en aning i månens damm under miljarder år, och gasjättarna har mer. Fusion med helium-3 skulle ge färre neutroner, men ingen har fått en sådan reaktor att gå med vinst än.', next: 'a' },
      c: { text: 'Vatten är ett av de vanligaste ämnena i solsystemet. Kometer, månar och skuggade kratrar är fulla av is. Det dyra är att lyfta den, inte att hitta den.', next: 'a' } } });
    R({ id: 'knut-korp', title: 'Korpen Mossa', speakerKind: 'uplifted-animal', speakerName: 'Mossa', faction: 'vattenhalet', start: 'a', nodes: {
      a: { text: 'Kraa. Mossa heter jag. Jag håller reda på blanka saker och vem som är skyldig vem. Vad vill du?', options: [
        { text: 'Är du verkligen en korp?', next: 'b' },
        { text: 'Vad pratar folk om här?', next: 'c' },
        { text: 'Hej då.', next: null }] },
      b: { text: 'En lyft korp. Någon gav min sort större hjärna och en röst, det är påhitt som blev sant just här. Men vanliga korpar planerar för i morgon och känner igen ansikten, det har forskare visat på riktigt. Vi fick bara mer av det vi redan hade.', effects: ['rep:pact:+1'], next: 'a' },
      c: { text: 'Maskinerna i väster grälar om vad tänkande är. Reptilen vid dörrarna vill ha tre blanketter. Den grå säger ingenting, men alla hör det ändå.', mood: 'happy', next: 'a' } } });
    R({ id: 'knut-trefalden', title: 'Trefalden', speakerKind: 'drone-mind', speakerName: 'Trefalden', faction: 'kretsen', start: 'a', nodes: {
      a: { text: 'Vi är Trefalden. Tre drönare, ett sinne. Tala till vilken du vill.', options: [
        { text: 'Hur kan tre vara en?', next: 'b' },
        { text: 'Vad diskuterar rådet?', next: 'c' },
        { text: 'Hej då.', next: null }] },
      b: { text: 'Vi delar minne över radio, tusen gånger i sekunden. Går en av oss sönder glömmer vi lite, inte allt. Din hjärna har två halvor som gör på samma sätt, fast med nervtrådar.', next: 'a' },
      c: { text: 'Vad intelligens är. Vi har hållit på i nio år och är inte klara. Vi tar det som ett gott tecken.', effects: ['rep:machines:+1'], next: 'a' } } });
  }

  // =====================================================================================
  //  AMBASSADERNA
  // =====================================================================================
  var CLERK = { besattningen: 'human-spacer', asfaltsgillet: 'human-colonist', akademin: 'human-scientist', kretsen: 'android', overforda: 'uploaded-mind', vattenhalet: 'human-trader', 'de-stilla': 'tall-grey', kupan: 'mantis', ljusfolket: 'nordic', fjallhovet: 'reptilian' };
  var GIFT = { besattningen: 'copper', asfaltsgillet: 'iron-nickel', akademin: 'silicon', kretsen: 'silicon', overforda: 'copper', vattenhalet: 'water-ice', 'de-stilla': 'carbon', kupan: 'silicon', ljusfolket: 'water-ice', fjallhovet: 'iron-nickel' };
  var NEED = 0;
  function speciesName(id) { var sp = HR.aliens && HR.aliens.species || [], i; for (i = 0; i < sp.length; i++) if (sp[i].id === id) return sp[i].name; return id; }
  function openEmbassy(fid) {
    var f = factionRec(fid) || { id: fid, name: fid, desc: '', perks: [], species: [], homeHint: '' }, v = Math.round(repVal(fid));
    if (!HR.dialog || !HR.dialog.register || !HR.dialog.open) { toast(f.name + ': rykte ' + v + '.'); return; }
    if (v < NEED) {
      toast(f.name + ': dörren är låst. De släpper in dig vid rykte ' + NEED + ' (du har ' + v + ').', 'warn');
      HR.say('Ambassaden öppnar när ditt rykte hos dem är minst ' + NEED + '. Prata vänligt med deras folk här på promenaden, eller gör jobb från jobbterminalen, så stiger det.', { key: 'station-amb-locked', tone: 'info' });
      return;
    }
    var label = ''; try { label = HR.rep.label(fid); } catch (e) { }
    var perks = (f.perks || []).map(function (p) { return 'Vid rykte ' + (p.rep != null ? p.rep : p.at) + ': ' + p.text; }).join(' ');
    var gift = GIFT[fid] || 'silicon', after = null;
    var opts = [
      { text: 'Vad får en vän till er?', next: 'p' },
      { text: 'Var håller ni till?', next: 'h' },
      { text: 'Jag lämnar en gåva: 10 ' + resName(gift).toLowerCase() + '.', 'if': 'has:' + gift + ':10', effects: ['take:' + gift + ':10', 'rep:' + fid + ':+4'], next: 'g' }
    ];
    (f.species || []).forEach(function (sid) {
      var ok = false; try { ok = HR.aliens && HR.aliens.status && HR.aliens.status(sid) === 'contacted'; } catch (e) { }
      if (ok && HR.dialog.find('embassy-' + sid)) opts.push({ text: 'Jag vill tala med ' + speciesName(sid) + '.', effects: [function () { after = 'embassy-' + sid; }], next: null });
    });
    opts.push({ text: 'Tack, det var allt.', next: null });
    var tree = HR.dialog.register({ id: 'knut-amb-' + fid, title: 'Ambassad: ' + f.name, speakerKind: CLERK[fid] || 'human-spacer', speakerName: 'Sändebud för ' + f.name, faction: fid, start: 'a', nodes: {
      a: { text: (fid === 'besattningen' ? 'Det här är ert eget kontor på stationen. ' : 'Välkommen in. ') + (f.desc || '') + ' Ditt rykte hos oss: ' + (label || v) + ' (' + v + ').', options: opts },
      p: { text: perks || 'Vi lovar ingenting i förväg.', next: 'a' },
      h: { text: 'Du hittar oss här: ' + (f.homeHint || 'på Knutpunkten') + '.', next: 'a' },
      g: { text: 'Tack. Sådant minns vi.', mood: 'happy', next: null } } });
    HR.dialog.open(tree, { translate: true, faction: fid, onEnd: function () { if (after) { var id = after; after = null; setTimeout(function () { try { HR.dialog.open(id, { translate: false }); } catch (e) { HR.fail('station.embassy', e); } }, 80); } } });
  }

  // =====================================================================================
  //  BÖRS, HANDLARE, JOBB, KARTA
  // =====================================================================================
  var BASE = { 'iron-nickel': 2, silicon: 2, 'water-ice': 1, carbon: 2, copper: 5, titanium: 7, 'rare-earths': 18, deuterium: 22, 'helium-3': 70, 'data-core': 140, 'signal-crystal': 320, antimatter: 900, 'exotic-matter': 1500 };
  var GOODS = Object.keys(BASE), BUY_ONLY = { 'signal-crystal': 1, antimatter: 1, 'exotic-matter': 1 };
  function day() { return Math.floor(Date.now() / 864e5); }
  function price(id) { var k = 0.8 + ((U.hash(id + ':' + day()) % 1000) / 1000) * 0.4; return Math.max(1, Math.round((BASE[id] || 5) * k)); }
  function lot(id) { return BASE[id] >= 100 ? 1 : 10; }
  function discount() { return repVal('vattenhalet') >= 25 ? 0.9 : 1; }
  function modal(o) { return HR.ui && HR.ui.modal ? HR.ui.modal(o) : null; }
  function btn(text, help, fn, cls, disabled) { var b = el('button', { class: 'btn sm' + (cls ? ' ' + cls : ''), type: 'button', text: text, help: help }); if (disabled) b.disabled = true; b.addEventListener('click', fn); return b; }
  function openBuild(cat) {
    if (HR.build && HR.build.open) { try { HR.build.open(cat); } catch (e) { HR.fail('station.build', e); } HR.say('Här ser du ritningarna. Bygg det du har råvaror till. Saknas något kan du köpa det på Råvarubörsen österut.', { key: 'station-build', tone: 'info' }); }
    else toast('Byggpanelen finns inte just nu.', 'warn');
  }
  function openExchange() {
    if (!HR.inv) { toast('Börsen är stängd.', 'warn'); return; }
    HR.say('På börsen byter du råvaror mot krediter och tvärtom. Priserna ändras varje dygn, och börsen betalar 70 procent av köppriset.', { key: 'station-exchange', tone: 'info' });
    modal({ title: 'Råvarubörsen', wide: true, build: function (body) {
      var wrap = el('div', { class: 'station-wrap' }); body.appendChild(wrap);
      function render() {
        wrap.innerHTML = '';
        var disc = discount(), free = HR.inv.free ? Math.max(0, Math.floor(HR.inv.free())) : null;
        var head = el('div', { class: 'station-head' }, [el('span', { text: 'Krediter: ' + U.fmtNum(credits(), 0) + ' kr', help: 'Så mycket pengar har du.' }), el('span', { text: free == null ? '' : 'Ledigt lastrum: ' + U.fmtNum(free, 0) + ' kg', help: 'Så mycket mer får plats i lasten.' })]);
        wrap.appendChild(head);
        wrap.appendChild(el('p', { class: 'station-note', text: disc < 1 ? 'Vattenhålspakten räknar dig som vän: 10 % rabatt på köp.' : 'Tips: är du vän med Vattenhålspakten (rykte 25) får du rabatt här.' }));
        GOODS.forEach(function (id) {
          var have = HR.inv.count(id), n = lot(id), buyP = Math.max(1, Math.round(price(id) * n * disc)), sellP = Math.max(1, Math.floor(price(id) * n * 0.7)), unit = n === 1 ? 'st' : n + ' kg';
          if (BUY_ONLY[id] && have <= 0) return;
          var btns = el('div', { class: 'station-btns' });
          if (!BUY_ONLY[id]) btns.appendChild(btn('Köp ' + unit + ' · ' + buyP + ' kr', 'Köper ' + unit + ' ' + resName(id) + ' för ' + buyP + ' krediter.', function () {
            if (!HR.inv.take('credits', buyP)) { toast('Du har inte råd.', 'warn'); return; }
            var over = HR.inv.add(id, n) || 0;
            if (over > 0) { HR.inv.add('credits', Math.round(buyP * over / n), { silent: true }); toast('Lasten är full. Du fick tillbaka pengarna för det som inte fick plats.', 'warn'); }
            render();
          }, 'pri', credits() < buyP));
          btns.appendChild(btn('Sälj ' + unit + ' · ' + sellP + ' kr', 'Säljer ' + unit + ' ' + resName(id) + ' och ger dig ' + sellP + ' krediter.', function () {
            if (!HR.inv.take(id, n)) { toast('Du har inte så mycket.', 'warn'); return; }
            HR.inv.add('credits', sellP); render();
          }, '', have < n));
          wrap.appendChild(el('div', { class: 'station-row' }, [el('div', null, [el('div', { class: 'station-name', text: resName(id) }), el('div', { class: 'station-sub', text: 'Du har ' + U.fmtNum(have, 0) + (BUY_ONLY[id] ? ' · säljs inte här, men vi köper' : '') })]), btns]));
        });
      }
      render();
    } });
  }
  function bpPrice(bp) { var s = 0, c = bp.cost || {}; for (var k in c) s += (BASE[k] || 3) * c[k] * (k === 'credits' ? 0 : 1); return Math.max(60, Math.round(s * 0.5 / 10) * 10); }
  function openDealer() {
    if (!HR.build || !HR.build.byCategory) { toast('Handlaren har stängt.', 'warn'); return; }
    HR.say('Drönarhandlaren säljer ritningar för krediter. En köpt ritning kan du bygga direkt, utan att uppfylla kraven först. Råvarorna behöver du fortfarande.', { key: 'station-dealer', tone: 'info' });
    var m = modal({ title: 'Drönarhandlaren', wide: true, build: function (body) {
      var wrap = el('div', { class: 'station-wrap' }); body.appendChild(wrap);
      function render() {
        wrap.innerHTML = '';
        wrap.appendChild(el('div', { class: 'station-head' }, [el('span', { text: 'Krediter: ' + U.fmtNum(credits(), 0) + ' kr', help: 'Så mycket pengar har du.' })]));
        var open = el('div', { class: 'station-btns', style: { justifyContent: 'flex-start' } });
        [['drone', 'Bygg drönare'], ['robot', 'Bygg robotar'], ['swarm', 'Bygg svärmar']].forEach(function (c) { open.appendChild(btn(c[1], 'Öppnar byggpanelen på fliken ' + c[1].slice(5) + '.', function () { if (m) m.close(); openBuild(c[0]); })); });
        wrap.appendChild(open);
        var any = false;
        ['drone', 'robot', 'swarm'].forEach(function (cat) {
          (HR.build.byCategory(cat) || []).forEach(function (bp) {
            var owned = false; try { owned = HR.build.owns(bp.id); } catch (e) { }
            var p = bpPrice(bp); any = true;
            var right = owned ? el('span', { class: 'station-sub station-done', text: 'Ritningen har du' }) : el('div', { class: 'station-btns' }, [btn('Köp ritning · ' + p + ' kr', 'Köper ritningen ' + bp.name + ' för ' + p + ' krediter.', function () {
              if (!HR.inv || !HR.inv.take('credits', p)) { toast('Du har inte råd. Sälj råvaror på börsen eller ta ett jobb.', 'warn'); return; }
              HR.build.grant(bp.id); try { if (HR.rep) HR.rep.add('kretsen', 1, 'handel'); } catch (e) { } render();
            }, 'pri', credits() < p)]);
            wrap.appendChild(el('div', { class: 'station-row' }, [el('div', null, [el('div', { class: 'station-name', text: bp.name || bp.id }), el('div', { class: 'station-sub', text: String(bp.desc || '').slice(0, 140) })]), right]));
          });
        });
        if (!any) wrap.appendChild(el('p', { class: 'station-note', text: 'Inga ritningar i lager i dag.' }));
      }
      render();
    } });
  }

  // --- jobb
  var jobSave = HR.save.get('station.jobs', {}) || {};
  function discCount() { return Object.keys(HR.state.discoveries || {}).length; }
  function talkedCount() { return Object.keys(talked).length; }
  var JOBS = [
    { id: 'knut-kisel', title: 'Kisel till Kretsen', text: 'Maskindäcket behöver 20 kg kisel till nya kretskort.', pay: 120, rep: ['kretsen', 5], need: { silicon: 20 } },
    { id: 'knut-is', title: 'Is till handelsringen', text: 'Kaféet Mellanrummet har slut på vatten. Lämna 15 kg vattenis.', pay: 90, rep: ['vattenhalet', 4], need: { 'water-ice': 15 } },
    { id: 'knut-matning', title: 'Tre nya mätningar', text: 'Lyssnarakademin betalar för tre nya upptäckter i loggen, räknat från att du tar jobbet.', pay: 160, rep: ['akademin', 6],
      start: function (s) { s.base = discCount(); }, prog: function (s) { return Math.min(3, discCount() - (s.base || 0)) + ' av 3'; }, ok: function (s) { return discCount() - (s.base || 0) >= 3; } },
    { id: 'knut-radet', title: 'Vittne åt AI-rådet', text: 'De överförda vill att någon av kött och blod hör ett helt möte i AI-rådet, längst västerut.', pay: 60, rep: ['overforda', 4],
      ok: function () { return !!(HR.flags && HR.flags.get && HR.flags.get('knut-council-heard')); } },
    { id: 'knut-sorter', title: 'Hälsa på sex sorter', text: 'Stationens värd vill att nykomlingar pratar med minst sex olika sorters varelser på promenaden.', pay: 100, rep: ['vattenhalet', 3],
      prog: function () { return Math.min(6, talkedCount()) + ' av 6'; }, ok: function () { return talkedCount() >= 6; } }
  ];
  function jobState(id) { var s = jobSave[id]; return s ? s.st : undefined; }
  function jobReady(j) { var s = jobSave[j.id] || {}; if (j.need) return !!(HR.inv && HR.inv.has && HR.inv.has(j.need)); try { return j.ok ? !!j.ok(s) : false; } catch (e) { return false; } }
  function openJobs() {
    HR.say('Jobbterminalen ger betalda uppdrag. Ta ett jobb, gör det som står, och kom tillbaka hit för att lämna in det.', { key: 'station-jobs', tone: 'info' });
    modal({ title: 'Jobbterminalen', wide: true, build: function (body) {
      var wrap = el('div', { class: 'station-wrap' }); body.appendChild(wrap);
      function render() {
        wrap.innerHTML = '';
        wrap.appendChild(el('div', { class: 'station-head' }, [el('span', { text: 'Krediter: ' + U.fmtNum(credits(), 0) + ' kr', help: 'Så mycket pengar har du.' })]));
        JOBS.forEach(function (j) {
          var st = jobState(j.id), s = jobSave[j.id] || {}, fr = factionRec(j.rep[0]), right;
          var sub = j.text + ' Lön: ' + j.pay + ' kr och +' + j.rep[1] + ' rykte hos ' + (fr ? fr.name : j.rep[0]) + '.';
          if (st === 'active' && j.prog) { try { sub += ' Läge: ' + j.prog(s) + '.'; } catch (e) { } }
          if (st === 'done') right = el('span', { class: 'station-sub station-done', text: '✓ Klart' });
          else if (st === 'active') right = el('div', { class: 'station-btns' }, [btn('Lämna in', 'Lämnar in jobbet och ger dig lönen, om du har gjort det som krävs.', function () {
            if (!jobReady(j)) { toast('Inte klart än: ' + j.text, 'warn'); return; }
            if (j.need && !HR.inv.takeAll(j.need)) { toast('Du har inte allt som behövs.', 'warn'); return; }
            s.st = 'done'; jobSave[j.id] = s; HR.save.set('station.jobs', jobSave);
            if (HR.inv) HR.inv.add('credits', j.pay); try { if (HR.rep) HR.rep.add(j.rep[0], j.rep[1], 'jobb'); } catch (e) { }
            try { if (HR.quests && HR.quests.done) HR.quests.done(j.id); } catch (e2) { }
            HR.bus.emit('station:job', { id: j.id }); toast('Jobbet klart: ' + j.title + '. +' + j.pay + ' kr.', 'ok'); render();
          }, jobReady(j) ? 'pri' : '')]);
          else right = el('div', { class: 'station-btns' }, [btn('Ta jobbet', 'Tar jobbet. Det hamnar bland dina uppdrag.', function () {
            s = { st: 'active' }; try { if (j.start) j.start(s); } catch (e) { } jobSave[j.id] = s; HR.save.set('station.jobs', jobSave);
            try { if (HR.quests && HR.quests.start) HR.quests.start(j.id, { title: j.title, text: j.text + ' Lämna in på jobbterminalen på Knutpunkten.' }); } catch (e2) { }
            render();
          })]);
          wrap.appendChild(el('div', { class: 'station-row' }, [el('div', null, [el('div', { class: 'station-name', text: j.title }), el('div', { class: 'station-sub', text: sub })]), right]));
        });
      }
      render();
    } });
  }

  // --- hologramkartan
  function mapTargets() {
    var out = [], seen = {}, i;
    function add(e, note, col) { if (!e || seen[e.id] || e.id === ENT) return; seen[e.id] = 1; out.push({ e: e, note: note, col: col }); }
    var sp = HR.aliens && HR.aliens.species || [];
    for (i = 0; i < sp.length; i++) { var st = 'unknown'; try { st = HR.aliens.status(sp[i].id); } catch (e) { } if (st === 'contacted' && sp[i].entity) add(sp[i].entity, 'Kontakt · civilisation (påhitt)', '#c58bff'); }
    var sites = []; try { sites = HR.sites && HR.sites.list ? HR.sites.list() : []; } catch (e2) { }
    for (i = 0; i < sites.length; i++) { var ok = true; try { ok = !sites[i].available || sites[i].available(); } catch (e3) { ok = false; } if (ok && sites[i].body !== ENT) add(HR.world.get(sites[i].body), 'Landningsplats: ' + (sites[i].label || sites[i].id), '#ffd24a'); }
    add(HR.world.get('planet:earth'), 'Hemma', '#7fd6ff'); add(HR.world.get('planet:mars'), 'Grannplaneten', '#ff9a5c');
    var disc = HR.state.discoveries || {}, keys = Object.keys(disc).sort(function (a, b) { return (disc[b].at || 0) - (disc[a].at || 0); });
    for (i = 0; i < keys.length && out.length < 14; i++) { var en = HR.world.get(keys[i]); if (en && (en.kind === 'civ' || /^(civ|bh|wh|source|star):/.test(en.id))) add(en, 'Upptäckt: ' + (disc[keys[i]].kind || ''), '#8fe3a2'); }
    return out;
  }
  function openMap() {
    HR.say('Hologramkartan visar platser du känner till. Välj en, så ställs autopiloten in. Den går igång när du har lättat från stationen.', { key: 'station-map', tone: 'info' });
    var m = modal({ title: 'Hologramkartan', wide: true, build: function (body) {
      var wrap = el('div', { class: 'station-wrap' }); body.appendChild(wrap);
      var list = mapTargets();
      wrap.appendChild(el('p', { class: 'station-note', text: pendingTarget ? 'Autopiloten är ställd på ' + pendingTarget.name + '.' : 'Välj ett mål för autopiloten. Fler mål dyker upp när du får kontakt med civilisationer och upptäcker saker.' }));
      list.forEach(function (it) {
        var now = it.e.active !== false;
        wrap.appendChild(el('div', { class: 'station-row' }, [
          el('div', null, [el('div', { class: 'station-name' }, [el('span', { class: 'station-dot', style: { background: it.col } }), it.e.name || it.e.id]), el('div', { class: 'station-sub', text: it.note + (now ? '' : ' · finns inte i den här tidsåldern') })]),
          el('div', { class: 'station-btns' }, [btn('Sätt som mål', 'Ställer autopiloten på ' + (it.e.name || 'målet') + '. Den startar när du lämnar stationen.', function () {
            pendingTarget = it.e; toast('Autopiloten är ställd på ' + (it.e.name || 'målet') + '. Den går igång när du lättar.', 'ok'); if (m) m.close();
          }, 'pri', !now)])]));
      });
      if (pendingTarget) wrap.appendChild(el('div', { class: 'station-btns', style: { justifyContent: 'flex-start' } }, [btn('Rensa målet', 'Tar bort det valda autopilotmålet.', function () { pendingTarget = null; if (m) m.close(); })]));
    } });
  }
  function applyTarget() {
    var e = pendingTarget; if (!e) return; pendingTarget = null;
    try { if (e.active === false) { toast((e.name || 'Målet') + ' finns inte i den här tiden.', 'warn'); return; } HR.select(e); HR.flyTo(e); HR.say('Autopilot mot ' + (e.name || 'målet') + ', som du valde på hologramkartan.', { tone: 'ok' }); } catch (err) { HR.fail('station.target', err); }
  }

  // =====================================================================================
  //  PLATSOBJEKTET
  // =====================================================================================
  place = {
    id: PLACE, name: 'Knutpunkten', attached: false, space: false, ambient: LOW ? 0.42 : 0.34, tags: ['station', 'city'],
    spawn: { pos: [0, 0, 10.5], yaw: 0 },
    spawns: { ramp: { pos: [0, 0, 12.5], yaw: 0 }, plaza: { pos: [0, 0, 4.5], yaw: 0 }, council: { pos: [-25.5, 0, 0], yaw: Math.PI / 2 }, cafe: { pos: [22, 0, 0], yaw: -Math.PI / 2 }, hangar: { pos: [-9, 0, 44], yaw: -0.5 } },
    gravity: 9.8, killY: -30,
    bounds: { minX: -L + 0.55, maxX: L - 0.55, minZ: -W + 0.3, maxZ: HZ1 - 0.8 },
    colliders: [], interact: [],
    groundAt: function () { return 0; },
    build: function (group) { build(group); },
    onEnter: function () {
      if (HR.fx && HR.fx.setFog) HR.fx.setFog(0x04060b, 50, 190);
      found();
      HR.say('Knutpunkten, stationen där alla sorter möts. Gå fram till någon eller något och tryck på knappen som dyker upp för att prata eller använda det. Skyltarna visar vad varje disk gör.', { key: 'station-enter', tone: 'info' });
      try { if (HR.build && HR.build.unlock) { HR.build.unlock('visit:station'); } } catch (e) { }
      barkT = 5; council.wait = 2;
    },
    onExit: function () { },
    update: function (dt, t) {
      if (earthU) { earthU.uTime.value = t; earthMesh.rotation.y += dt * 0.003; }
      if (fieldU) fieldU.uTime.value = t;
      for (var i = 0; i < spinners.length; i++) spinners[i].o.rotation.y += spinners[i].w * dt;
      if (blinkMat) { var on = (t * 0.8) % 1 < 0.5; blinkMat.color.setHex(on ? 0xff3b30 : 0x39ff7a); }
      if (npcs.length) { updatePeople(dt, t); updateCouncil(dt); }
    }
  };

  // =====================================================================================
  //  MODUL
  // =====================================================================================
  HR.station = { entity: null, placeId: PLACE, dock: dock, leave: leave, openExchange: openExchange, openJobs: openJobs, openDealer: openDealer, openMap: openMap };
  HR.register({
    id: 'station',
    init: function () {
      fx = HR.fx; if (!fx || !HR.places) { HR.fail('station.init', new Error('HR.fx eller HR.places saknas')); return; }
      G = fx.geo; css();
      addEntity(); HR.station.entity = entity;
      HR.places.register(place);
      registerTrees();
      regSite();
      HR.bus.on('ready', regSite); HR.bus.on('start', regSite);
      HR.bus.on('arrive', function (p) { if (p && p.entity === entity) { found(); HR.say(HR.sites && siteDone ? 'Vi ligger still vid Knutpunkten. Använd landningsknappen för att docka.' : 'Vi ligger still vid Knutpunkten. Tryck på Docka för att gå ombord på stationen.', { key: 'station-arrive', tone: 'info' }); } });
      HR.bus.on('mode', function (p) { if (p && p.mode === 'flight' && pendingTarget) setTimeout(applyTarget, 400); });
      if (HR.actions) HR.actions.add({ id: 'station-dock', label: 'Docka med Knutpunkten', priority: 6,
        test: function () { regSite(); return !siteDone && !!entity && entity.active && entity.dist < 70; }, run: dock });
    },
    update: function (dt, t) {
      if (HR.state.mode === 'flight') updateExterior(dt, t);
    }
  });
})();
