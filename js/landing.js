/* Hyperrealm — landing.js  (modul-id 'landing')
   Landning, start och vilda ytor att gå omkring på.

   ============================== API (finns redan när filen laddats) ==============================
   HR.sites   = { register(site) -> site, unregister(id), list() -> [site], forBody(entityId) -> [site], get(id) }
       site = { id, body:'planet:mars' (entitets-id), label:'Port Asfalt', placeId, spawn:'ramp', hint?,
                available?() -> bool, verb? ('Landa på' förval, t.ex. 'Docka vid'), range? (världsenheter) }
       Får registreras när som helst (i init eller senare). Samma id igen ersätter den gamla posten.
   HR.landing = {
       current            null | { site, body (entiteten eller null), siteId, placeId }  — står kvar medan
                          spelaren är inne i platsen 'ship'; nollas först vid start.
       land(siteId, {instant}) -> bool   kort nedstigning, sedan HR.enterPlace(site.placeId, {spawn: site.spawn||'ramp'})
       takeOff({instant}) -> bool        tillbaka till flygläge strax ovanför kroppen
       nearest() -> null | { body, sites:[tillgängliga], dist }   närmaste kropp inom räckhåll som har platser
       addParkedShip(group, {x,y,z,yaw}) -> { group, colliders, interact[], ramp:{x,y,z,yaw} }
                          y = markens höjd där landstället står. Lägger HR.shipModel.create() (reserv: ett enkelt
                          blockskepp) i group och ger en interact "Gå ombord" -> HR.enterPlace('ship',{spawn:'airlock'}).
                          Anroparen lägger själv colliders/interact i sin plats. ramp = lämplig spawn 'ramp'.
       busy               true under nedstigning/start
   }
   Händelser: 'landing:land' {site, body}   'landing:takeoff' {site, body}
   Flygknapp: "Landa på <namn>" (väljare om kroppen har flera platser).
   Lämnar någon annan modul gå-läget med HR.leavePlace() medan vi står landade räknas det som en start:
   spelaren flyttas upp ovanför kroppen och current nollas.

   ============================== VILDA YTOR ==============================
   En fickplats 'surface:<kropp>' och en landningsplats med samma id per kropp i objects.js:
     earth (kust) · mars (öken) · europa, enceladus (is, gejsrar) · titan (dis, metansjö) · jupiter, saturn
     (påhittad plattform i molntopparna) · alla exoplaneter (påhittade ytor, sägs av ADA och märks real:false).
   Varje yta: 300 m höjdfält med markkollision (groundAt), mjuk gräns, eget ljus, skeppet parkerat, malmådror
   (HR.tools-mål med kinds ['mine','scan'] + "Bryt"-interact som reserv), tre–fyra saker att undersöka som ger
   HR.discover('surface:<kropp>:<sak>').
   ================================================================================================= */
(function () {
  'use strict';
  var HR = window.HR; if (!HR) return;
  var THREE = HR.THREE, U = HR.util;
  var V3 = THREE.Vector3;
  function fail(w, e) { if (HR.fail) HR.fail('landing:' + w, e); }
  function say(t, o) { try { HR.say(t, o); } catch (e) {} }
  function toast(t, tone) { try { HR.ui.toast(t, tone); } catch (e) {} }

  // ============================================================================================
  //  HR.sites
  // ============================================================================================
  var sites = [], siteById = {};
  HR.sites = {
    register: function (s) {
      if (!s || !s.id || !s.placeId) { fail('sites.register', new Error('site saknar id eller placeId')); return null; }
      HR.sites.unregister(s.id);
      if (!s.spawn) s.spawn = 'ramp';
      if (!s.label) s.label = s.id;
      sites.push(s); siteById[s.id] = s; return s;
    },
    unregister: function (id) { var s = siteById[id]; if (!s) return; delete siteById[id]; sites.splice(sites.indexOf(s), 1); },
    list: function () { return sites.slice(); },
    forBody: function (bodyId) { var out = []; for (var i = 0; i < sites.length; i++) if (sites[i].body === bodyId) out.push(sites[i]); return out; },
    get: function (id) { return siteById[id] || null; }
  };
  function siteOpen(s) { try { return !s.available || s.available() !== false; } catch (e) { return false; } }

  // ============================================================================================
  //  HR.landing
  // ============================================================================================
  var seq = null;                 // pågående nedstigning/start
  var veil = null, veilTxt = null, veilSub = null;
  var nearRes = { body: null, sites: [], dist: 0 };
  var L = HR.landing = {
    current: null, busy: false,
    nearest: function () {
      var best = null, bd = Infinity, i, s, e, rng;
      for (i = 0; i < sites.length; i++) {
        s = sites[i]; e = HR.world.get(s.body); if (!e || !e.active || !siteOpen(s)) continue;
        rng = s.range || Math.max(e.radius * 5 + 50, 110);
        if (e.dist < rng && e.dist < bd) { bd = e.dist; best = e; }
      }
      if (!best) return null;
      nearRes.body = best; nearRes.dist = bd; nearRes.sites.length = 0;
      for (i = 0; i < sites.length; i++) if (sites[i].body === best.id && siteOpen(sites[i])) nearRes.sites.push(sites[i]);
      return nearRes;
    },
    land: function (siteId, opts) {
      var s = typeof siteId === 'string' ? siteById[siteId] : siteId; opts = opts || {};
      if (!s) { fail('land', new Error('okänd landningsplats: ' + siteId)); return false; }
      if (seq) return false;
      if (!HR.places.get(s.placeId)) { toast('Den platsen går inte att landa på ännu.', 'warn'); return false; }
      if (!siteOpen(s)) { toast(s.hint || 'Den platsen är inte öppen för dig ännu.', 'warn'); return false; }
      var body = HR.world.get(s.body);
      if (opts.instant || !HR.state.started) { arrive(s, body); return true; }
      seq = { kind: 'land', t: 0, site: s, body: body, done: false, thump: false };
      L.busy = true; HR.state.control = false;
      try { HR.flyTo(null); } catch (e) {}
      showVeil('LANDAR', (body ? body.name + ' · ' : '') + s.label, body && isAiry(s) ? 'hot' : 'cold');
      say('Nedstigning mot ' + s.label + '. Håll i dig, det skakar en stund.', { tone: 'info', key: 'landing:descent', cooldown: 60 });
      return true;
    },
    takeOff: function (opts) {
      var c = L.current; opts = opts || {};
      if (!c || seq) return false;
      if (opts.instant || HR.state.mode !== 'walk') { depart(); return true; }
      seq = { kind: 'takeoff', t: 0, site: c.site, body: c.body, done: false };
      L.busy = true; HR.state.control = false;
      showVeil('LYFTER', (c.body ? c.body.name : c.site.label), 'cold');
      return true;
    },
    addParkedShip: addParkedShip
  };
  function isAiry(s) { var p = HR.places.get(s.placeId); return !!(p && p.airy); }

  function setCurrent(s, body) { L.current = { site: s, body: body || HR.world.get(s.body) || null, siteId: s.id, placeId: s.placeId }; }
  function arrive(s, body) {
    setCurrent(s, body);
    var ok = false;
    try { ok = HR.enterPlace(s.placeId, { spawn: s.spawn || 'ramp', landing: true }); } catch (e) { fail('arrive', e); }
    if (!ok) { L.current = null; toast('Landningen avbröts.', 'warn'); return false; }
    HR.bus.emit('landing:land', { site: s, body: L.current && L.current.body });
    return true;
  }
  var _d = new V3(), _r = new V3(), _f = new V3(), _m = new THREE.Matrix4(), _up = new V3(0, 1, 0);
  function liftAbove(body) {      // ställ skeppet strax ovanför kroppen, med horisonten under sig
    if (!body || !body.position) return;
    var P = HR.player;
    _d.copy(P.position).sub(body.position); if (_d.lengthSq() < 1e-6) _d.set(0.3, 0.9, 0.3); _d.normalize();
    _r.crossVectors(_d, Math.abs(_d.y) > 0.92 ? _f.set(1, 0, 0) : _up).normalize();     // tangent
    _f.crossVectors(_r, _d).normalize();                                                 // framåt, också tangent
    _r.crossVectors(_f, _d).negate().normalize();
    HR.teleport(_f.copy(_d).multiplyScalar((body.radius || 10) * 1.9 + 14).add(body.position));
    _f.crossVectors(_d, _r).normalize();
    _m.makeBasis(_r, _d, _f.clone().negate()); P.quaternion.setFromRotationMatrix(_m).normalize();
  }
  function depart() {
    var c = L.current; if (!c) return;
    L.current = null;
    if (HR.state.mode === 'walk') { try { HR.leavePlace(); } catch (e) { fail('depart', e); } }
    try { liftAbove(c.body || HR.world.get(c.site.body)); } catch (e) { fail('liftAbove', e); }
    HR.post.params.shake = Math.max(HR.post.params.shake, 0.8);
    HR.bus.emit('landing:takeoff', { site: c.site, body: c.body });
    say('Vi är uppe igen' + (c.body ? ', strax ovanför ' + c.body.name : '') + '. Lasten ligger kvar i lastrummet.', { tone: 'ok', key: 'landing:up', cooldown: 90 });
  }

  // ---------- slöja (egen DOM i #fx; core äger flash) ----------
  function ensureVeil() {
    if (veil) return;
    var st = document.createElement('style');
    st.textContent =
      '.landing-veil{position:absolute;inset:0;opacity:0;display:none;align-items:center;justify-content:center;flex-direction:column;gap:8px;text-align:center;padding:24px;' +
      'background:radial-gradient(120% 90% at 50% 110%,#ffd9a0 0%,#c9642a 22%,#2a0d08 58%,#04060c 100%);}' +
      '.landing-veil.cold{background:radial-gradient(120% 90% at 50% 110%,#e9f4ff 0%,#5f86b8 20%,#0b1424 58%,#04060c 100%);}' +
      '.landing-veil b{font:700 clamp(22px,6vw,40px)/1 var(--f-display);letter-spacing:.22em;color:var(--text);text-shadow:0 0 24px rgba(0,0,0,.6);}' +
      '.landing-veil span{font:500 14px/1.3 var(--f-mono);letter-spacing:.08em;color:var(--text);opacity:.85;max-width:90%;}' +
      '.landing-pick{display:flex;flex-direction:column;gap:10px;}' +
      '.landing-pick .btn{min-height:48px;text-align:left;display:flex;flex-direction:column;gap:4px;align-items:flex-start;white-space:normal;line-height:1.25;}' +
      '.landing-pick .btn small{font:400 12px/1.35 var(--f-body);letter-spacing:0;color:var(--dim);}' +
      '.landing-pick .btn:disabled small{color:var(--dim);}';
    document.head.appendChild(st);
    veilTxt = HR.ui.el('b', { text: '' }); veilSub = HR.ui.el('span', { text: '' });
    veil = HR.ui.el('div', { class: 'landing-veil' }, [veilTxt, veilSub]);
    (HR.ui.fx || document.body).appendChild(veil);
  }
  function showVeil(title, sub, kind) {
    ensureVeil(); veilTxt.textContent = title; veilSub.textContent = sub || '';
    veil.className = 'landing-veil' + (kind === 'cold' ? ' cold' : ''); veil.style.display = 'flex'; veil.style.opacity = '0'; veil._o = 0;
  }
  function veilOpacity(o) {
    if (!veil) return; o = Math.round(U.clamp(o, 0, 1) * 50) / 50;
    if (veil._o !== o) { veil._o = o; veil.style.opacity = String(o); }
  }
  function hideVeil() { if (veil) { veil.style.display = 'none'; veil._o = 0; } }

  function updateSeq(dt) {
    var s = seq, p = HR.post.params; s.t += dt;
    if (s.kind === 'land') {
      var T1 = 1.5, T2 = 1.95, T3 = 3.1;
      if (s.t < T1) {
        veilOpacity(Math.pow(s.t / T1, 1.6)); p.shake = Math.max(p.shake, 0.25 + 0.8 * s.t / T1);
        if (s.body && s.body.position) { _d.copy(s.body.position).sub(HR.player.position); var d = _d.length(); if (d > (s.body.radius || 5) * 1.6) HR.player.accel.add(_d.multiplyScalar(60 / d)); }
      } else if (!s.done) {
        s.done = true; veilOpacity(1);
        HR.state.control = true;
        if (!arrive(s.site, s.body)) { seq = null; L.busy = false; hideVeil(); return; }
      } else if (s.t < T2) { veilOpacity(1); p.shake = Math.max(p.shake, 0.9); }
      else if (s.t < T3) {
        if (!s.thump) { s.thump = true; p.shake = Math.max(p.shake, 1.5); }
        veilOpacity(1 - (s.t - T2) / (T3 - T2));
      } else { seq = null; L.busy = false; hideVeil(); }
    } else {
      var A = 0.7, B = 0.95, C = 1.9;
      if (s.t < A) { veilOpacity(s.t / A); p.shake = Math.max(p.shake, 0.3 + 0.9 * s.t / A); }
      else if (!s.done) { s.done = true; veilOpacity(1); HR.state.control = true; depart(); }
      else if (s.t < B) veilOpacity(1);
      else if (s.t < C) { veilOpacity(1 - (s.t - B) / (C - B)); p.shake = Math.max(p.shake, 0.5 * (1 - (s.t - B) / (C - B))); }
      else { seq = null; L.busy = false; hideVeil(); }
    }
  }

  // ---------- väljare ----------
  function chooser(body, list) {
    ensureVeil();
    var all = HR.sites.forBody(body.id), m = null;
    m = HR.ui.modal({
      title: 'Landa på ' + body.name,
      build: function (el) {
        var wrap = HR.ui.el('div', { class: 'landing-pick' });
        el.appendChild(HR.ui.el('p', { class: 'dim', text: 'Välj var du vill sätta ner skeppet.' }));
        all.forEach(function (s) {
          var open = siteOpen(s);
          var b = HR.ui.el('button', { class: 'btn', type: 'button' }, [HR.ui.el('span', { text: s.label }), HR.ui.el('small', { text: open ? (s.hint || '') : (s.hint || 'Inte tillgänglig ännu.') })]);
          if (!open) b.disabled = true;
          HR.ui.help(b, 'Landar skeppet på ' + s.label + '.');
          b.addEventListener('click', function () { if (m) m.close(); L.land(s.id); });
          wrap.appendChild(b);
        });
        el.appendChild(wrap);
      }
    });
  }
  function landAction() {
    var n = L.nearest(); if (!n) return;
    if (n.sites.length === 1 && HR.sites.forBody(n.body.id).length === 1) L.land(n.sites[0].id);
    else chooser(n.body, n.sites);
  }

  // ============================================================================================
  //  Parkerat skepp
  // ============================================================================================
  function fxOK() { return !!(HR.fx && HR.fx.mat && HR.fx.geo); }
  function mat(kind, o, fallback) {
    try { if (fxOK() && HR.fx.mat[kind]) return HR.fx.mat[kind](o); } catch (e) {}
    return new THREE.MeshStandardMaterial({ color: fallback == null ? 0x8a8f96 : fallback, roughness: 0.85, metalness: 0.1 });
  }
  function emis(color, power) {
    try { if (fxOK() && HR.fx.mat.emissive) return HR.fx.mat.emissive({ color: color, power: power == null ? 1.3 : power }); } catch (e) {}
    return new THREE.MeshBasicMaterial({ color: color });
  }
  function merge(list) {
    if (fxOK() && HR.fx.geo.merge) return HR.fx.geo.merge(list);
    var g = list[0].geometry.clone(); return g;
  }
  function box(w, h, d) { return fxOK() && HR.fx.geo.box ? HR.fx.geo.box(w, h, d) : new THREE.BoxGeometry(w, h, d); }

  function blockShip(opts) {       // reserv när eva.js saknas: nos mot −Z, lägsta punkt y = −4,2
    var g = new THREE.Group(); g.name = 'landing:blockship';
    var nose = new THREE.CylinderGeometry(0.9, 3.1, 8, 6); nose.rotateX(-Math.PI / 2);
    var eng = new THREE.CylinderGeometry(1.5, 1.7, 6.5, 14); eng.rotateX(Math.PI / 2);
    var dish = new THREE.SphereGeometry(2.6, 20, 6, 0, Math.PI * 2, 0, 0.9); dish.rotateX(Math.PI);
    var hull = [
      { geometry: box(6.4, 3.6, 18), position: [0, 0.2, 1] },
      { geometry: nose, position: [0, 0.1, -12], scale: [1, 0.58, 1] },
      { geometry: box(4.2, 1.1, 7), position: [0, 2.3, -1.5] },
      { geometry: box(15, 0.45, 5.2), position: [0, 0.7, 7] },
      { geometry: box(0.5, 3.2, 4), position: [-6.6, 2.1, 8] }, { geometry: box(0.5, 3.2, 4), position: [6.6, 2.1, 8] },
      { geometry: eng, position: [-3.6, 0.3, 9.2] }, { geometry: eng, position: [3.6, 0.3, 9.2] },
      { geometry: box(2.4, 0.16, 6.3), position: [0, -2.92, 8.4], rotation: [0.43, 0, 0] }
    ];
    var metal = [
      { geometry: box(0.3, 1.7, 0.3), position: [0, 3.6, 2] }, { geometry: dish, position: [0, 6.9, 2] },
      { geometry: box(0.12, 2.6, 0.12), position: [0, 5.6, 2] }
    ];
    [[-2.7, -5.5], [2.7, -5.5], [-2.7, 5.2], [2.7, 5.2]].forEach(function (p) {
      metal.push({ geometry: box(0.36, 2.5, 0.36), position: [p[0], -2.85, p[1]] });
      metal.push({ geometry: box(1.3, 0.22, 1.3), position: [p[0], -4.09, p[1]] });
    });
    var glowG = [
      { geometry: box(3.0, 0.7, 0.1), position: [0, 2.35, -5.05] },
      { geometry: box(0.08, 0.08, 6.2), position: [-1.15, -2.82, 8.4], rotation: [0.43, 0, 0] }, { geometry: box(0.08, 0.08, 6.2), position: [1.15, -2.82, 8.4], rotation: [0.43, 0, 0] },
      { geometry: box(5.0, 0.08, 0.08), position: [0, -1.55, -7.9] }
    ];
    var engG = [{ geometry: new THREE.CircleGeometry(1.25, 18), position: [-3.6, 0.3, 12.47] }, { geometry: new THREE.CircleGeometry(1.25, 18), position: [3.6, 0.3, 12.47] }];
    g.add(new THREE.Mesh(merge(hull), mat('hull', { tint: 0x8f989f })));
    g.add(new THREE.Mesh(merge(metal), mat('metal', { tint: 0x7c848c })));
    g.add(new THREE.Mesh(merge(glowG), emis(0x9fe0ff, 1.4)));
    g.add(new THREE.Mesh(merge(engG), emis(0xff9a4a, 0.9)));
    if (!opts || opts.lights !== false) { var pl = new THREE.PointLight(0xffe0b8, 0.9, 22, 1.6); pl.position.set(0, -2.2, 9); g.add(pl); }
    return g;
  }
  // mjuk kontaktskugga under skeppet (motorn har inga skuggkartor): förankrar skeppet i marken
  var _shG = null, _shM = null;
  function shadowGeo() { if (!_shG) { _shG = new THREE.PlaneGeometry(15, 42); _shG.rotateX(-Math.PI / 2); } return _shG; }
  function shadowMat() {
    if (_shM) return _shM;
    var c = document.createElement('canvas'); c.width = 64; c.height = 128; var x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, 'rgba(0,0,0,0.78)'); g.addColorStop(0.45, 'rgba(0,0,0,0.5)'); g.addColorStop(0.8, 'rgba(0,0,0,0.14)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.save(); x.scale(1, 2); x.fillStyle = g; x.fillRect(0, 0, 64, 64); x.restore();
    var t = new THREE.CanvasTexture(c);
    _shM = new THREE.MeshBasicMaterial({ map: t, color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    return _shM;
  }
  function addParkedShip(group, at) {
    at = at || {}; var x = at.x || 0, y = at.y || 0, z = at.z || 0, yaw = at.yaw || 0;
    var SM = HR.shipModel, model = null, len = 34, rampL = { x: 0, y: -4.2, z: 11.8 }, fallback = true;
    try { if (SM && SM.create) { model = SM.create({ gear: true, lights: true }); if (model) { fallback = false; len = SM.length || 34; if (SM.ramp) rampL = SM.ramp; } } } catch (e) { fail('shipModel.create', e); model = null; fallback = true; rampL = { x: 0, y: -4.2, z: 11.8 }; }
    if (!model) model = blockShip({});
    var holder = new THREE.Group(); holder.name = 'landing:parked'; holder.position.set(x, y + 4.2, z); holder.rotation.y = yaw; holder.add(model);
    try { var sh = new THREE.Mesh(shadowGeo(), shadowMat()); sh.position.y = -4.2 + 0.05; sh.renderOrder = 1; sh.name = 'landing:contactShadow'; holder.add(sh); } catch (e) { fail('shadow', e); }
    if (group) group.add(holder);
    var c = Math.cos(yaw), s = Math.sin(yaw);
    function loc(lx, lz) { return [x + lx * c + lz * s, z - lx * s + lz * c]; }
    var colliders = [], n = 5, seg = len / n, hw = fallback ? 3.3 : 3.6, belly = y + 2.15, k, p, hx, hz;
    for (k = 0; k < n; k++) {
      var lz = -len / 2 + seg * (k + 0.5) + (fallback ? 1 : 0); if (fallback && k === 0) continue;      // blockskeppets nos är smal och hög
      p = loc(0, lz); hx = Math.abs(c) * hw + Math.abs(s) * seg / 2; hz = Math.abs(s) * hw + Math.abs(c) * seg / 2;
      colliders.push([p[0] - hx, belly, p[1] - hz, p[0] + hx, y + 8, p[1] + hz]);
    }
    var rp = loc(rampL.x || 0, rampL.z || 0);
    var out = Math.hypot(rampL.x || 0, rampL.z || 0) || 1, ox = (rampL.x || 0) / out, oz = (rampL.z || 0) / out, od = loc(ox, oz); od[0] -= x; od[1] -= z;
    var item = {
      id: 'ship-ramp', position: new V3(rp[0], y + 1.3, rp[1]), radius: 4.2, label: 'Gå ombord',
      onUse: function () {
        if (HR.places.get('ship')) { HR.enterPlace('ship', { spawn: 'airlock' }); return; }
        if (L.current) L.takeOff(); else HR.leavePlace();
      }
    };
    if (!HR.places.get('ship')) item.label = 'Gå ombord och lyft';
    return {
      group: holder, colliders: colliders, interact: [item],
      ramp: { x: rp[0] + od[0] * 3.2, y: y, z: rp[1] + od[1] * 3.2, yaw: Math.atan2(-od[0], -od[1]) }
    };
  }

  // ============================================================================================
  //  Brus och små hjälpare
  // ============================================================================================
  function sstep(a, b, x) { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }
  function mkNoise(seed) {
    var s = seed >>> 0;
    function h(ix, iz) { var n = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ s; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
    return function (x, z) {
      var ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz; fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
      var a = h(ix, iz), b = h(ix + 1, iz), c = h(ix, iz + 1), d = h(ix + 1, iz + 1);
      return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
    };
  }
  function fbm(n, x, z, oct) { var a = 0.5, f = 1, s = 0, tot = 0; for (var i = 0; i < oct; i++) { s += a * n(x * f + i * 17.3, z * f - i * 9.1); tot += a; a *= 0.5; f *= 2.03; } return s / tot; }
  function ridge(v) { return 1 - Math.abs(2 * v - 1); }
  function hexRGB(h) { return [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255]; }
  function cssHex(str, def) { var n = parseInt(String(str || '').replace('#', ''), 16); return isFinite(n) ? n : def; }
  function mixHex(a, b, t) { var A = hexRGB(a), B = hexRGB(b); return (Math.round((A[0] + (B[0] - A[0]) * t) * 255) << 16) | (Math.round((A[1] + (B[1] - A[1]) * t) * 255) << 8) | Math.round((A[2] + (B[2] - A[2]) * t) * 255); }
  function norm3(a) { var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function flatUV(g, k) { var p = g.attributes.position, uv = new Float32Array(p.count * 2); k = k || 1; for (var i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) * k; uv[i * 2 + 1] = -p.getZ(i) * k; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g; }

  var GLSL_N =
    'float lH(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }\n' +
    'float lN(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(lH(i), lH(i + vec3(1,0,0)), f.x), mix(lH(i + vec3(0,1,0)), lH(i + vec3(1,1,0)), f.x), f.y), mix(mix(lH(i + vec3(0,0,1)), lH(i + vec3(1,0,1)), f.x), mix(lH(i + vec3(0,1,1)), lH(i + vec3(1,1,1)), f.x), f.y), f.z); }\n' +
    'float lF(vec3 p){ return lN(p) * 0.5 + lN(p * 2.03 + 7.1) * 0.25 + lN(p * 4.1 + 3.3) * 0.15 + lN(p * 8.3 + 1.7) * 0.1; }\n';
  var uTime = { value: 0 };
  var noiseTex = null;
  function getNoiseTex() {       // bakat, kaklande brus: R/G = fbm (två frön), B = finare fbm. Billigt i shadrarna (mobil).
    if (noiseTex) return noiseTex;
    var S = 256, d = new Uint8Array(S * S * 4), seeds = [11, 77, 191], pers = [4, 4, 8], c, x, y;
    function tn(seed, per) {
      function h(ix, iz) { ix = ((ix % per) + per) % per; iz = ((iz % per) + per) % per; var n = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ seed; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
      return function (u, v) { var ix = Math.floor(u), iz = Math.floor(v), fx = u - ix, fz = v - iz; fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz); var a = h(ix, iz), b = h(ix + 1, iz), cc = h(ix, iz + 1), dd = h(ix + 1, iz + 1); return a + (b - a) * fx + (cc - a) * fz + (a - b - cc + dd) * fx * fz; };
    }
    for (c = 0; c < 3; c++) {
      var o1 = tn(seeds[c], pers[c]), o2 = tn(seeds[c] + 1, pers[c] * 2), o3 = tn(seeds[c] + 2, pers[c] * 4), o4 = tn(seeds[c] + 3, pers[c] * 8);
      for (y = 0; y < S; y++) for (x = 0; x < S; x++) {
        var u = x / S, v = y / S, n = o1(u * pers[c], v * pers[c]) * 0.5 + o2(u * pers[c] * 2, v * pers[c] * 2) * 0.25 + o3(u * pers[c] * 4, v * pers[c] * 4) * 0.15 + o4(u * pers[c] * 8, v * pers[c] * 8) * 0.1;
        d[(y * S + x) * 4 + c] = Math.max(0, Math.min(255, Math.round(n * 255)));
      }
    }
    for (x = 3; x < d.length; x += 4) d[x] = 255;
    noiseTex = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping; noiseTex.magFilter = THREE.LinearFilter; noiseTex.minFilter = THREE.LinearMipMapLinearFilter; noiseTex.generateMipmaps = true; noiseTex.needsUpdate = true;
    return noiseTex;
  }

  // ============================================================================================
  //  Kroppar: typ, fakta, resurser
  // ============================================================================================
  var G0 = 9.81;
  // thing = [id, visuell sort, namn, text, real]
  var BODIES = {
    earth: {
      type: 'ocean', earth: true, g: 9.81, real: true, label: 'Öde kust',
      hint: 'En strand långt från folk. Kisel, koppar och kol.',
      res: ['silicon', 'silicon', 'copper', 'carbon', 'copper', 'silicon', 'carbon'],
      arrive: 'Jorden. Jag satte ner oss på en kust långt från folk. Här behöver du ingen hjälm.',
      things: [
        ['tidvatten', 'pebbles', 'tidvattenzonen', 'Tidvatten: månens dragning lyfter havet två gånger per dygn. Solen bidrar med knappt hälften så mycket.', true],
        ['himlen', 'scope', 'himlens färg', 'Himlen är blå för att luftens molekyler sprider blått ljus mer än rött. Det kallas Rayleighspridning.', true],
        ['syret', 'outcrop', 'berggrunden', 'Luften är 21 procent syre. Nästan allt har gjorts av fotosyntes, först av cyanobakterier för över två miljarder år sedan. Det syns som rost i gamla berglager.', true]
      ]
    },
    mars: {
      type: 'desert', g: 3.71, real: true, label: 'Vild öken',
      hint: 'Obebodd slätt. Järn, kisel, titan och is under dammet.',
      res: ['iron-nickel', 'silicon', 'titanium', 'iron-nickel', 'rare-earths', 'water-ice', 'copper', 'silicon'],
      arrive: 'Mars. Tyngdkraften är 38 procent av jordens, så du hoppar högt. Himlen är gulbrun av damm, och solnedgångarna är blå.',
      things: [
        ['blabar', 'pebbles', 'de små kulorna', 'Hematitkulor, några millimeter stora. Rovern Opportunity hittade sådana 2004 och de fick smeknamnet blåbär. De bildas i vatten.', true],
        ['sediment', 'outcrop', 'den lagrade stenen', 'Lagrad sedimentsten. Sådana lager bildas på sjöbottnar. Rovern Curiosity har visat att Gale-kratern en gång var en sjö.', true],
        ['dammvirvel', 'devil', 'dammvirveln', 'En dammvirvel. Mars luft har under en procent av jordens tryck, men solvärmen räcker för att dra upp virvlar som blir flera kilometer höga.', true]
      ]
    },
    moon: {
      type: 'rocky', g: 1.62, real: true, label: 'Kraterslätten',
      hint: 'Grå regolit och kratrar. Kisel, järn, titan och is i skuggiga kratrar.',
      res: ['silicon', 'iron-nickel', 'titanium', 'silicon', 'iron-nickel', 'water-ice', 'titanium'],
      sky: [{ kind: 'rock', dir: [-0.35, 0.42, -0.84], deg: 1.9, A: 0x3f6fb0, B: 0xdfe8f2 }],
      arrive: 'Månen. Tyngdkraften är en sjättedel av jordens. Himlen är svart även mitt på dagen eftersom det inte finns någon luft, och Jorden hänger nästan stilla på samma plats.',
      things: [
        ['regolit', 'pebbles', 'det grå stoftet', 'Regolit: krossat berg från miljarder år av meteoritnedslag. Kornen är vassa eftersom ingen vind eller vatten har nött dem, och stoftet fastnade överallt på Apollo-dräkterna.', true],
        ['krater', 'outcrop', 'kraterkanten', 'Månen saknar luft och väder, så kratrarna ligger kvar i miljarder år. Det är därför ytan ser så ärrad ut jämfört med jorden.', true],
        ['jorden', 'scope', 'Jorden på himlen', 'Jorden är ungefär 2 grader bred härifrån, nästan fyra gånger så bred som fullmånen hemma. Eftersom Månen alltid vänder samma sida mot oss står Jorden nästan stilla på himlen.', true]
      ]
    },
    europa: {
      type: 'icy', g: 1.31, real: true, label: 'Isslätten',
      hint: 'Sprucken is över ett salt hav. Vattenis och deuterium.',
      res: ['water-ice', 'deuterium', 'water-ice', 'water-ice', 'deuterium', 'water-ice', 'deuterium'],
      sky: [{ kind: 'gas', dir: [-0.42, 0.27, -0.81], deg: 12.2, A: 0xdcc8a6, B: 0x9a6846 }],
      sunSize: 0.0045, geyserNote: 'theory', red: true,
      arrive: 'Europa. Is till horisonten och ett salt hav under den. Jupiter står stilla på himlen, för månen vänder alltid samma sida dit.',
      things: [
        ['linea', 'crack', 'den rödbruna sprickan', 'En spricka med rödbrunt material. Färgen tros komma från salter ur havet som strålningen har mörkat.', true],
        ['plym', 'vent', 'ångplymen', 'Ånga ur en spricka. Rymdteleskopet Hubble har sett tecken på vattenplymer från Europa, men de är inte säkert bekräftade. Just den här har jag hittat på.', 'theory'],
        ['jupiter', 'scope', 'Jupiter på himlen', 'Jupiter är ungefär 12 grader bred härifrån, över 20 gånger fullmånens bredd hemma. Strålningen i dess magnetfält skulle ge en oskyddad människa en dödlig dos på ungefär ett dygn.', true]
      ]
    },
    enceladus: {
      type: 'icy', g: 1.0, realG: 0.113, real: true, label: 'Tigerränderna',
      hint: 'Sydpolens sprickor och gejsrar. Vattenis, deuterium, kol.',
      res: ['water-ice', 'deuterium', 'water-ice', 'carbon', 'water-ice', 'deuterium', 'carbon'],
      sky: [{ kind: 'gas', dir: [0.36, 0.33, -0.86], deg: 29, A: 0xead9aa, B: 0xc9ae7c, rings: 'edge' }],
      sunSize: 0.0035, geysers: 5,
      arrive: 'Enceladus. Den verkliga tyngdkraften är bara en hundradel av jordens, så dräktens ballast håller dig nere. Gejsrarna är verkliga: de sprutar ut havet under isen.',
      things: [
        ['tigerrander', 'crack', 'tigerranden', 'En av tigerränderna: fyra varma sprickor vid sydpolen, var och en ungefär 130 kilometer lång. Det är härifrån gejsrarna kommer.', true],
        ['gejser', 'vent', 'gejsern', 'Iskorn och vattenånga ur havet under isen. Sonden Cassini flög genom plymerna och fann salt, organiska molekyler och vätgas. Materialet bygger upp Saturnus E-ring.', true],
        ['saturnus', 'scope', 'Saturnus på himlen', 'Saturnus är ungefär 30 grader bred härifrån. Ringarna syns bara som ett streck, eftersom Enceladus går i samma plan som ringarna.', true]
      ]
    },
    titan: {
      type: 'desert', titan: true, g: 1.35, real: true, label: 'Metanstranden',
      hint: 'Mörka dyner vid en sjö av metan. Kol och vattenis.',
      res: ['carbon', 'carbon', 'water-ice', 'carbon', 'water-ice', 'carbon', 'water-ice'],
      arrive: 'Titan. Luften är tätare än jordens och tyngdkraften en sjundedel. Det är ungefär minus 180 grader, och sjön där borta är flytande metan.',
      things: [
        ['huygens', 'probe', 'landaren Huygens', 'Landaren Huygens. Den satte ner på Titan den 14 januari 2005, den mest avlägsna landning människan har gjort, och sände i över en timme från ytan.', true],
        ['isstenar', 'pebbles', 'de runda stenarna', 'Rundade stenar av vattenis, hård som berg i den här kylan. Huygens fotograferade sådana. De har troligen slipats av rinnande metan.', true],
        ['dis', 'scope', 'diset', 'Diset är organiskt: solljus bryter ner metan till tyngre kolväten som sakta faller mot marken. Saturnus syns aldrig härifrån i vanligt ljus.', true],
        ['metansjo', 'shore', 'sjön', 'En sjö av flytande metan och etan. Titan är den enda platsen utom jorden där vi vet att det står vätska på ytan.', true]
      ]
    },
    jupiter: {
      type: 'gas', g: 24.8, real: false, label: 'Molnplattformen',
      hint: 'Påhittad plattform i molntopparna. Helium-3 och deuterium.',
      res: ['helium-3', 'deuterium', 'helium-3', 'deuterium', 'helium-3', 'deuterium'],
      pal: { top: 0x1f3c66, hor: 0xe9cda6, A: 0xead6b4, B: 0xa7663c, sun: 0xfff1dc }, sunSize: 0.0045,
      arrive: 'Jupiter har ingen fast yta. Plattformen är påhittad: den flyter i molntopparna, där trycket är ungefär som på jorden. Tyngdkraften är två och en halv gånger jordens.',
      things: [
        ['galileo', 'console', 'loggen om Galileo', 'År 1995 släppte sonden Galileo en kapsel ner i de här molnen. Den sände i 58 minuter innan tryck och värme tystade den, ungefär 150 kilometer ner.', true],
        ['blixtar', 'scope', 'blixtarna', 'Blixtarna i molnen är verkliga. Voyager 1 fotograferade dem 1979, och sonden Juno har sett dem ända uppe vid polerna.', true],
        ['roda-flacken', 'console', 'stormkartan', 'Stora röda fläcken är en storm som är större än jorden. Den har följts utan avbrott sedan 1800-talet.', true]
      ]
    },
    saturn: {
      type: 'gas', g: 10.4, real: false, label: 'Ringutsikten',
      hint: 'Påhittad plattform under ringarna. Helium-3 och deuterium.',
      res: ['helium-3', 'deuterium', 'helium-3', 'helium-3', 'deuterium', 'helium-3'],
      pal: { top: 0x263652, hor: 0xf1dfae, A: 0xf2e3b6, B: 0xc6a76c, sun: 0xfff1dc }, sunSize: 0.0035, ringArc: true,
      arrive: 'Saturnus har ingen fast yta, så plattformen är påhittad. Här i molntopparna är tyngdkraften nästan som hemma, trots att planeten väger 95 jordar.',
      things: [
        ['ringarna', 'scope', 'ringarna', 'Ringarna är mest vattenis, från dammkorn till husstora block. De är ungefär 280 000 kilometer breda men på de flesta ställen bara tiotals meter tjocka.', true],
        ['hexagonen', 'console', 'polkartan', 'Vid nordpolen har Saturnus en sexkantig jetström. Varje sida är längre än jordens diameter. Den upptäcktes i Voyagers bilder från början av 1980-talet.', true],
        ['tathet', 'console', 'mätdatan', 'Saturnus är den enda planeten med lägre täthet än vatten. Vindarna vid ekvatorn når ungefär 1 800 kilometer i timmen.', true]
      ]
    }
  };
  var EXO_TYPE = {
    'proxima-b': 'rocky', 'ross-128-b': 'ocean', 'tau-ceti-e': 'volcanic', 'tau-ceti-f': 'icy', 'teegarden-b': 'ocean',
    'trappist-1e': 'ocean', 'trappist-1f': 'icy', 'trappist-1g': 'rocky', 'lhs-1140-b': 'ocean', '51-pegasi-b': 'gas',
    'toi-700-d': 'desert', 'k2-18b': 'gas', 'kepler-186f': 'icy', 'kepler-22b': 'ocean', 'kepler-452b': 'volcanic'
  };
  var EXO_RES = {
    rocky: ['iron-nickel', 'titanium', 'rare-earths', 'silicon', 'iron-nickel', 'titanium', 'rare-earths'],
    ocean: ['carbon', 'copper', 'silicon', 'water-ice', 'carbon', 'copper', 'rare-earths'],
    icy: ['water-ice', 'deuterium', 'carbon', 'water-ice', 'deuterium', 'water-ice', 'carbon'],
    desert: ['silicon', 'iron-nickel', 'titanium', 'copper', 'silicon', 'iron-nickel', 'rare-earths'],
    volcanic: ['iron-nickel', 'titanium', 'rare-earths', 'copper', 'titanium', 'iron-nickel', 'rare-earths', 'copper'],
    gas: ['helium-3', 'deuterium', 'helium-3', 'deuterium', 'helium-3', 'deuterium']
  };
  var EXO_LABEL = { rocky: 'Stenslätten', ocean: 'Okänd kust', icy: 'Isfältet', desert: 'Röda slätten', volcanic: 'Lavafältet', gas: 'Molnplattformen' };
  var TYPE_TAG = { rocky: 'rocky', ocean: 'rocky', icy: 'ice', desert: 'desert', volcanic: 'rocky', gas: 'gas' };
  function exoThings(type, name) {
    var t = {
      rocky: [
        ['glasfalt', 'outcrop', 'det svarta glaset', 'Fiktion: svart glas i stenen, som om ytan har smälts av ett stjärnutbrott. Röda dvärgar har verkligen kraftiga utbrott, men ingen har sett den här ytan.', false],
        ['nedslag', 'pebbles', 'metallkulorna', 'Fiktion: metallrika kulor kring ett nedslag. Det är påhittat. Vi har inga bilder av någon exoplanets yta.', false]
      ],
      ocean: [
        ['glodstjalk', 'plant', 'den lysande växten', 'Fiktion: en växtlik organism med lysande kapslar. Inget liv är känt utanför jorden. Det här är en gissning om hur det kunde se ut.', false],
        ['strandmatta', 'outcrop', 'de lagrade mattorna', 'Fiktion: lager på lager som liknar jordens stromatoliter, mattor byggda av mikrober. På jorden är de äldsta ungefär 3,5 miljarder år gamla.', false]
      ],
      icy: [
        ['isspricka', 'crack', 'den mörka sprickan', 'Fiktion: en spricka där mörkt vatten har trängt upp och frusit. Tanken är lånad från Jupiters måne Europa.', false],
        ['frostkristall', 'pebbles', 'frostkristallerna', 'Fiktion: kristaller som växer i riktning mot stjärnan. Påhittat. Om ' + name + ' ens har is på ytan vet ingen.', false]
      ],
      desert: [
        ['flodfara', 'outcrop', 'lagren i berget', 'Fiktion: lager i berget som ser ut att ha avsatts av rinnande vätska. Påhittat här, men det var så vi hittade Mars forntida sjöar.', false],
        ['virvel', 'devil', 'dammvirveln', 'Fiktion: en virvel av damm. Den kräver en atmosfär, och om ' + name + ' har någon vet ingen.', false]
      ],
      volcanic: [
        ['fumarol', 'vent', 'fumarolen', 'Fiktion: en fumarol som blåser het gas. Verkligt: Jupiters måne Io är solsystemets mest vulkaniska kropp, med hundratals aktiva vulkaner.', false],
        ['basalt', 'outcrop', 'pelarna', 'Fiktion: stelnad lava i kantiga pelare. Sådana pelare finns på jorden, till exempel Giant\'s Causeway på Nordirland.', false]
      ],
      gas: [
        ['djupet', 'console', 'lodet', 'Fiktion: plattformens lod når aldrig någon botten. Hur djupt atmosfären går på ' + name + ' vet ingen.', false]
      ]
    };
    return t[type] || [];
  }
  function buildBodyTable() {
    var TG = (HR.data && HR.data.targets) || {}, stars = TG.stars || [], out = {}, k;
    for (k in BODIES) { out[k] = BODIES[k]; out[k].id = k; out[k].name = null; }
    (TG.exoplanets || []).forEach(function (p) {
      var type = EXO_TYPE[p.id]; if (!type) { type = (p.radiusEarth || 1) >= 1.9 ? 'gas' : (p.eqTempK || 250) < 205 ? 'icy' : 'rocky'; }
      var star = null; for (var i = 0; i < stars.length; i++) if (stars[i].id === p.star) star = stars[i];
      var g = (p.massEarth && p.radiusEarth) ? U.clamp(G0 * p.massEarth / (p.radiusEarth * p.radiusEarth), 3, 22) : 9.8;
      var sc = star ? cssHex(star.color, 0xffd0a0) : 0xffd0a0, cool = star ? (star.tempK || 5000) < 4200 : false;
      var things = exoThings(type, p.name).slice();
      if (star) things.push(['stjarnan', 'scope', 'stjärnan ' + star.name, 'Verkligt: ' + star.name + ' har spektralklass ' + star.spectral + ' och är ungefär ' + U.fmtNum(star.tempK, 0) + ' K på ytan. Solen är 5 772 K. Avstånd härifrån till jorden: ' + U.fmtNum(star.distanceLy, 1) + ' ljusår.', true]);
      if (type === 'gas') things.push(['fakta', 'console', 'mätdatan', 'Verkligt: ' + p.desc, true]);
      var b = {
        id: p.id, exo: true, type: type, g: g, real: false, label: EXO_LABEL[type], name: p.name, star: star, starColor: sc, cool: cool, data: p,
        hint: 'Påhittad yta – ingen vet hur ' + p.name + ' ser ut.',
        res: EXO_RES[type],
        arrive: p.name + '. Ingen vet hur ytan ser ut, så det här är en gissning och märkt som fiktion. Det vi vet: ' + String(p.desc || '').split('. ')[0].replace(/\.$/, '') + '.',
        things: things, sunSize: p.id === '51-pegasi-b' ? 0.105 : cool ? 0.028 : 0.012
      };
      if (p.id === 'proxima-b') b.sunSize = 0.03;
      if (p.id === 'trappist-1g') b.sky = [{ kind: 'rock', dir: [0.5, 0.5, -0.7], deg: 2.6, A: 0x8fa3b5, B: 0x55606e }, { kind: 'rock', dir: [0.25, 0.62, -0.74], deg: 1.5, A: 0x7c8f86, B: 0x3a4a5a }];
      if (type === 'gas') b.pal = p.id === '51-pegasi-b' ? { top: 0x1a0a16, hor: 0xff8a45, A: 0xffa860, B: 0x5a1a22, sun: sc } : { top: 0x0b2244, hor: 0x86b4d2, A: 0xb4d6ea, B: 0x3d6c9c, sun: sc };
      out[p.id] = b;
    });
    return out;
  }

  // ============================================================================================
  //  Utseende per typ
  // ============================================================================================
  // Ljussättning (konstpass): luftlösa kroppar = ett hårt nyckelljus och nästan ingen fyllning (svart himmel),
  // tät atmosfär = mjukt, färgat fyllnadsljus från himlen (hemi) och svagare sol. vb = markens ljushet (vertexfärg).
  // hemi = [himmelsfärg, markfärg] för motorns hemisfärljus medan man står här (återställs vid utgång).
  function lookFor(b) {
    var t = b.type, k = (U.hash('look:' + b.id) % 1000) / 1000, sc = b.starColor || 0xfff1dc, lk;
    if (t === 'rocky') {
      lk = { mat: 'regolith', tint: b.exo ? mixHex(0x8e8a84, sc, 0.22) : 0x96928b, rock: mixHex(0x77736d, sc, b.exo ? 0.2 : 0), top: 0x000000, hor: 0x020203, gnd: 0x070707, stars: 0.75, clouds: 0, fog: null,
        sunDir: [0.62, 0.2, -0.76], sunColor: sc, light: 2.1, lightColor: mixHex(0xffffff, sc, 0.65), ambient: 0.035, airy: false, vb: 0.74, hemi: [0x8a8f9a, 0x3a3836] };
    } else if (t === 'desert' && b.titan) {
      // Titan: tjockt orange dis, solen syns knappt, mörka organiska dyner, ljuset kommer från hela himlen
      lk = { mat: 'sand', tint: 0x5a4028, rock: 0x6a5642, top: 0x6a3c10, hor: 0xb87a30, gnd: 0x3a2410, stars: 0, clouds: 0.07, fog: [0xa46a26, 6, 420],
        sunDir: [0.3, 0.5, -0.81], sunColor: 0xffb060, sunSize: 0.05, sunDim: 0.16, light: 0.42, lightColor: 0xffc080, ambient: 0.62, airy: true, vb: 0.78, hemi: [0xe0a050, 0x3a2410],
        liquid: { y: -2.2, wade: 0.45, deep: 0x120a04, sky: 0xa46a26, lava: 0 } };
    } else if (t === 'desert') {
      var mars = !b.exo;
      // Mars: butterscotch-himmel om dagen, blå gloria kring solen (fint damm sprider blått framåt)
      lk = { mat: 'sand', tint: mars ? 0xb06a3e : mixHex(0x9e7a5a, sc, 0.3), rock: mars ? 0x6e4430 : 0x6a4e40, top: mars ? 0x6e4c34 : mixHex(0x5a6878, sc, 0.35), hor: mars ? 0xd2a070 : mixHex(0xc8b090, sc, 0.4), gnd: mars ? 0x5a3622 : 0x5a4436,
        stars: 0, clouds: mars ? 0.08 : 0.25, fog: [mars ? 0xc4946a : mixHex(0xb8a080, sc, 0.4), 140, 3400], sunDir: [-0.5, 0.36, -0.79], sunColor: mars ? 0xfff2e0 : sc, light: 1.15, lightColor: mars ? 0xffe4c4 : mixHex(0xffffff, sc, 0.5),
        ambient: 0.34, airy: true, vb: 0.8, hemi: mars ? [0xd8a878, 0x4a2a18] : [mixHex(0xc8b090, sc, 0.4), 0x40302a], halo: mars ? 0x7fa6d8 : 0, mesa: true };
    } else if (t === 'icy') {
      var air = !!b.exo;
      lk = { mat: 'ice', tint: air ? mixHex(0xc8d4e2, sc, 0.18) : 0xc6d2e0, rock: 0x7a8696, top: air ? 0x0a1632 : 0x000000, hor: air ? mixHex(0x6a8ab0, sc, 0.3) : 0x010204, gnd: air ? 0x4a5a70 : 0x06070a, stars: air ? 0.5 : 0.8, clouds: air ? 0.2 : 0,
        fog: air ? [mixHex(0x7f98b8, sc, 0.25), 90, 2600] : null, sunDir: [0.6, 0.24, -0.76], sunColor: sc, light: air ? 1.0 : 1.6, lightColor: mixHex(0xf2f6ff, sc, air ? 0.4 : 0.1), ambient: air ? 0.3 : 0.05, airy: air, snow: air,
        vb: air ? 0.6 : 0.66, hemi: air ? [mixHex(0x9fb8d8, sc, 0.2), 0x30384a] : [0x9fb0c8, 0x2a2e36] };
    } else if (t === 'volcanic') {
      lk = { mat: 'rock', tint: 0x4a4240, rock: 0x3c3634, top: 0x160a0a, hor: 0x8a3616, gnd: 0x1c0d08, stars: 0.25, clouds: 0.55, fog: [0x4a1c10, 40, 1400],
        sunDir: [0.5, 0.2, -0.84], sunColor: mixHex(0xff9a5a, sc, 0.3), light: 0.85, lightColor: 0xffb080, ambient: 0.5, airy: true, vb: 1.05, hemi: [0x9a5a40, 0xff6a2a], liquid: { y: -3.2, wade: -0.3, deep: 0x1a0a06, sky: 0xff6a1a, lava: 1 } };
    } else if (t === 'ocean') {
      if (b.earth) lk = { mat: 'sand', tint: 0xb8a47c, rock: 0x7a7874, top: 0x1d4f9a, hor: 0xb4cde8, gnd: 0x3a5a72, stars: 0, clouds: 0.45, fog: [0xa9c4e2, 120, 3000],
        sunDir: [0.5, 0.42, -0.75], sunColor: 0xfff4e0, light: 1.3, lightColor: 0xfff2dc, ambient: 0.42, airy: true, vb: 0.74, hemi: [0x9fc0ea, 0x4a4430], veg: [0.36, 0.46, 0.22], liquid: { y: 0, wade: 0.8, deep: 0x0d3550, sky: 0x9cc0e6, lava: 0 } };
      else if (b.cool) lk = { mat: 'sand', tint: 0x7e6a70, rock: 0x5a4a56, top: 0x241a3a, hor: 0xe8946a, gnd: 0x3a2a36, stars: 0.35, clouds: 0.4, fog: [0xc98468, 90, 2600],
        sunDir: [0.62, 0.22, -0.75], sunColor: sc, light: 1.15, lightColor: mixHex(0xffe0c8, sc, 0.6), ambient: 0.36, airy: true, vb: 0.74, hemi: [0xe8a088, 0x2a1e2a], veg: k < 0.5 ? [0.3, 0.62, 0.6] : [0.62, 0.36, 0.6], glow: k < 0.5 ? 0x6affd8 : 0xff7ad8, liquid: { y: 0, wade: 0.8, deep: 0x1a1030, sky: 0xe8946a, lava: 0 } };
      else lk = { mat: 'sand', tint: 0x968e80, rock: 0x60605c, top: 0x16506e, hor: 0xb4e0d4, gnd: 0x2a4a4a, stars: 0, clouds: 0.5, fog: [0xa4d2c8, 100, 2800],
        sunDir: [0.5, 0.4, -0.77], sunColor: sc, light: 1.2, lightColor: 0xfff4e4, ambient: 0.4, airy: true, vb: 0.74, hemi: [0xa4d2c8, 0x2a3a3a], veg: [0.5, 0.34, 0.66], glow: 0xc49aff, liquid: { y: 0, wade: 0.8, deep: 0x0a3a44, sky: 0xb4e0d4, lava: 0 } };
    } else {
      var P = b.pal || { top: 0x1f3c66, hor: 0xe9cda6, A: 0xead6b4, B: 0xa7663c, sun: 0xfff1dc };
      lk = { gas: true, top: P.top, hor: P.hor, gnd: mixHex(P.B, P.hor, 0.5), stars: 0.3, clouds: 0.22, fog: [P.hor, 120, 9000], A: P.A, B: P.B,
        sunDir: [0.5, 0.3, -0.81], sunColor: P.sun, light: 1.15, lightColor: mixHex(0xffffff, P.sun, 0.5), ambient: 0.42, airy: true, hemi: [P.hor, P.B] };
    }
    if (b.sunSize) lk.sunSize = lk.sunSize || b.sunSize;
    lk.sunDir = norm3(lk.sunDir);
    lk.hero = heroDir(b, lk);
    return lk;
  }
  // Åt vilket håll den första vyn ska titta: kroppens kännetecken (Jupiter på himlen, metansjön, vulkanen, havet …)
  var VOLC = [-430, 780];
  function heroDir(b, lk) {
    var v;
    if (b.sky && b.sky.length) v = [b.sky[0].dir[0], b.sky[0].dir[2]];
    else if (b.titan) v = [100, -35];
    else if (b.type === 'volcanic') v = [VOLC[0] * 0.55, VOLC[1]];        // lavafloden i förgrunden, vulkanen bakom, solen i ryggen
    else if (b.type === 'ocean') v = [1, -0.3];
    else {
      var a = Math.atan2(lk.sunDir[0], lk.sunDir[2]) + (b.type === 'desert' ? 1.15 : b.type === 'rocky' ? 0.55 : b.ringArc ? -1.35 : 0.75);
      v = [Math.sin(a), Math.cos(a)];
    }
    var l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l];
  }
  // Kvalitetsnivå från settings.js om den finns: 'low' | 'medium' | 'high'
  function qLevel() { try { var q = HR.quality && HR.quality.level; if (typeof q === 'function') q = q(); return q || (HR.lowPower ? 'low' : 'high'); } catch (e) { return HR.lowPower ? 'low' : 'high'; } }

  // ============================================================================================
  //  Höjdfunktioner
  // ============================================================================================
  function heightFn(b, lk) {
    var seed = U.hash('surface:' + b.id), n1 = mkNoise(seed), n2 = mkNoise(seed ^ 0x5bd1e995), t = b.type, craters = null, r0 = U.rng(seed + 7), hd = lk.hero || [0, -1], mesa = null;
    if (lk.mesa && !b.titan) mesa = [hd[0] * 760, hd[1] * 760, 230, b.exo ? 120 : 165];
    if (t === 'rocky') {
      craters = [];
      for (var i = 0; i < 34; i++) {
        var a = r0() * 6.283, d = 40 + Math.pow(r0(), 0.8) * 520, R = 5 + Math.pow(r0(), 2.2) * 42 + (d > 300 ? 30 * r0() : 0);
        if (d - R < 30) continue;
        var cx0 = Math.cos(a) * d, cz0 = Math.sin(a) * d; if (Math.hypot(cx0 - hd[0] * 330, cz0 - hd[1] * 330) < R + 140) continue;
        craters.push([cx0, cz0, R]);
      }
      craters.push([hd[0] * 330, hd[1] * 330, 125]);       // stor krater med vall rakt fram i första vyn
    }
    return function (x, z) {
      var r = Math.hypot(x, z), flat = sstep(15, 44, r), far = sstep(150, 1200, r), h = 0, i, m, dz;
      if (t === 'rocky') {
        h = flat * ((fbm(n1, x / 70, z / 70, 4) - 0.5) * 9 + (fbm(n2, x / 11, z / 11, 3) - 0.5) * 0.8 + (fbm(n2, x / 3.1, z / 3.1, 2) - 0.5) * 0.18) + far * ridge(fbm(n2, x / 700, z / 700, 4)) * 280;
        for (i = 0; i < craters.length; i++) {
          var c = craters[i], dd = Math.hypot(x - c[0], z - c[1]) / c[2]; if (dd > 2.2) continue;
          h += dd < 1 ? -c[2] * 0.26 * (1 - dd * dd) + c[2] * 0.07 * Math.exp(-Math.pow((dd - 1) / 0.22, 2)) : c[2] * 0.07 * Math.exp(-Math.pow((dd - 1) / 0.36, 2));
        }
      } else if (t === 'desert') {
        var dune = Math.pow(1 - Math.abs(Math.sin(x * (b.titan ? 0.03 : 0.045) + 2.4 * fbm(n1, x / 60, z / 60, 2) + z * 0.012)), 2);
        m = fbm(n2, x / 420, z / 420, 4);
        h = flat * ((fbm(n1, x / 90, z / 90, 4) - 0.5) * 6 + dune * (b.titan ? 2.6 : 1.5) + (fbm(n2, x / 9, z / 9, 2) - 0.5) * 0.35) + far * (sstep(0.5, 0.58, m) * (b.titan ? 30 : 150) + m * 70);
        if (b.titan) h -= 8 * sstep(92, 30, Math.hypot(x - 100, z + 35)) * flat;
        if (mesa) {      // kännetecknet: en lagrad platåbutte (som Mount Sharp i Gale-kratern, fast mindre) mitt i första vyn
          var md = Math.hypot(x - mesa[0], (z - mesa[1]) * 1.25) / mesa[2] + (fbm(n1, x / 55, z / 55, 4) - 0.5) * 0.42 + (fbm(n2, x / 14, z / 14, 2) - 0.5) * 0.06;
          h += mesa[3] * (sstep(1.05, 0.82, md) * 0.3 + sstep(0.86, 0.66, md) * 0.34 + sstep(0.62, 0.34, md) * 0.36) * (0.9 + 0.2 * fbm(n2, x / 90, z / 90, 2));
        }
      } else if (t === 'icy') {
        var rg = ridge(fbm(n2, x / 26, z / 26, 2));
        h = flat * ((fbm(n1, x / 120, z / 120, 4) - 0.5) * 5 + rg * rg * rg * 2.6 - Math.pow(ridge(n1(x / 9, z / 46)), 8) * 1.3) + far * (sstep(0.5, 0.57, fbm(n2, x / 380, z / 380, 4)) * 110 + ridge(fbm(n1, x / 300, z / 300, 3)) * 50);
      } else if (t === 'volcanic') {
        dz = Math.abs(z - (80 + 22 * Math.sin(x / 55)));
        var bank = sstep(8, 36, dz), rv = ridge(fbm(n2, x / 18, z / 18, 2)), dv = Math.hypot(x - VOLC[0], z - VOLC[1]);
        h = flat * bank * ((fbm(n1, x / 60, z / 60, 4) - 0.5) * 8 + rv * rv * 1.9) + (1 - bank) * 0.6 - 6.6 * sstep(13, 5, dz) + far * fbm(n1, x / 330, z / 330, 4) * 150
          + 430 * Math.pow(Math.max(0, 1 - dv / 720), 1.7) - 70 * sstep(80, 20, dv);
      } else if (t === 'ocean') {
        var xs = x + 44 * (fbm(n1, x / 90, z / 90, 3) - 0.5), shore = sstep(28, 125, xs), inl = sstep(40, 320, -x);
        h = 2.4 - 10.5 * shore + flat * (fbm(n2, x / 50, z / 50, 3) - 0.5) * 2.6 * (1 - shore) + inl * fbm(n1, x / 170, z / 170, 4) * 75 + far * inl * ridge(fbm(n2, x / 500, z / 500, 3)) * 120;
      }
      return h;
    };
  }
  function colorFn(b, lk, H) {
    var seed = U.hash('col:' + b.id), n = mkNoise(seed), t = b.type, liq = lk.liquid;
    return function (x, z, h, out) {
      var k = (lk.vb || 0.85) * (0.74 + 0.42 * fbm(n, x / 42, z / 42, 3)) * (0.9 + 0.2 * fbm(n, x / 260 + 7, z / 260, 2)), p = fbm(n, x / 13 + 40, z / 13, 2), r = k, g = k, bl = k, w;
      if (t === 'rocky') { r = k * 1.02; bl = k * 0.97; w = sstep(0.55, 0.75, p); r *= 1 - w * 0.2; g *= 1 - w * 0.2; bl *= 1 - w * 0.18; }
      else if (t === 'desert') {
        w = sstep(0.45, 0.72, p); r = k * (1 - w * 0.26); g = k * (1 - w * 0.36); bl = k * (1 - w * 0.4);
        if (liq) { w = sstep(liq.y + 1.6, liq.y + 0.1, h); r *= 1 - w * 0.5; g *= 1 - w * 0.5; bl *= 1 - w * 0.45; }
        if (h > 6) { w = sstep(6, 22, h) * (0.5 + 0.5 * Math.sin(h * 0.42 + 3 * fbm(n, x / 60, z / 60, 2))); r *= 1 - w * 0.2; g *= 1 - w * 0.26; bl *= 1 - w * 0.3; }      // lagerband i branterna
      } else if (t === 'icy') {
        w = sstep(0.4, 0.75, p); r = k * (1 - w * 0.24); g = k * (1 - w * 0.12); bl = k * 1.04;
        w = Math.pow(ridge(n(x / 5.5 + 3, z / 23)), 14) * 0.5 + Math.pow(ridge(n(x / 31, z / 7 - 5)), 18) * 0.4;     // fina frakturer i isen
        r *= 1 - w * 0.4; g *= 1 - w * 0.3; bl *= 1 - w * 0.16;
        if (b.red) { w = Math.pow(ridge(n(x / 9, z / 46)), 8); r = r * (1 - w * 0.25); g *= 1 - w * 0.5; bl *= 1 - w * 0.62; }
      } else if (t === 'volcanic') {
        w = sstep(0.45, 0.7, p); r = k * (1 - w * 0.35); g = k * (1 - w * 0.4); bl = k * (1 - w * 0.4);
        w = sstep(liq.y + 2.6, liq.y + 0.2, h); r += w * 1.5; g += w * 0.42; bl += w * 0.1;
      } else if (t === 'ocean') {
        var v = lk.veg || [0.5, 0.6, 0.4], gr = sstep(1.9, 3.2, h) * sstep(0.3, 0.62, fbm(n, x / 30 + 9, z / 30, 3) + sstep(10, 80, -x) * 0.35) * sstep(17, 30, Math.hypot(x, z));
        r = k * (1 + (v[0] - 1) * gr); g = k * (1 + (v[1] - 1) * gr); bl = k * (1 + (v[2] - 1) * gr);
        w = sstep(1.1, 0.0, h); r *= 1 - w * 0.42; g *= 1 - w * 0.4; bl *= 1 - w * 0.34;
      }
      out[0] = r; out[1] = g; out[2] = bl;
    };
  }

  // ============================================================================================
  //  Byggstenar
  // ============================================================================================
  var INNER = 150, EXT = 2600, DOME_R = 30000, SKY_D = 9000;
  function buildTerrain(pl, b, lk) {
    var N = qLevel() === 'low' ? 96 : qLevel() === 'medium' ? 112 : 128, nIn = Math.round(N * 0.72 / 2) * 2, nOut = (N - nIn) / 2, hf = heightFn(b, lk), M = N + 1;
    var xs = new Float32Array(M), k, t;
    for (k = 0; k <= N; k++) {
      if (k < nOut) { t = (nOut - k) / nOut; xs[k] = -(INNER + t * t * (EXT - INNER)); }
      else if (k > nOut + nIn) { t = (k - nOut - nIn) / nOut; xs[k] = INNER + t * t * (EXT - INNER); }
      else xs[k] = -INNER + (k - nOut) / nIn * INNER * 2;
    }
    var pos = new Float32Array(M * M * 3), uv = new Float32Array(M * M * 2), col = new Float32Array(M * M * 3), hgt = new Float32Array(M * M), i, j, o = 0, c3 = [1, 1, 1];
    for (j = 0; j <= N; j++) for (i = 0; i <= N; i++) { hgt[j * M + i] = hf(xs[i], xs[j]); }
    var cf = colorFn(b, lk, hf);
    for (j = 0; j <= N; j++) for (i = 0; i <= N; i++) {
      o = j * M + i; var x = xs[i], z = xs[j], h = hgt[o];
      pos[o * 3] = x; pos[o * 3 + 1] = h; pos[o * 3 + 2] = z; uv[o * 2] = x; uv[o * 2 + 1] = -z;
      cf(x, z, h, c3); col[o * 3] = c3[0]; col[o * 3 + 1] = c3[1]; col[o * 3 + 2] = c3[2];
    }
    if (!lk.gas) for (j = 1; j < N; j++) for (i = 1; i < N; i++) {      // branter: mörkare, bar sten
      o = j * M + i;
      var sx = (hgt[o + 1] - hgt[o - 1]) / (xs[i + 1] - xs[i - 1]), sz = (hgt[o + M] - hgt[o - M]) / (xs[j + 1] - xs[j - 1]), sl = sstep(0.32, 1.0, Math.sqrt(sx * sx + sz * sz)) * 0.34;
      col[o * 3] *= 1 - sl; col[o * 3 + 1] *= 1 - sl * 1.05; col[o * 3 + 2] *= 1 - sl * 1.08;
    }
    var idx = new Uint16Array(N * N * 6), q = 0;
    for (j = 0; j < N; j++) for (i = 0; i < N; i++) { var a = j * M + i, bb = a + 1, c = a + M, d = c + 1; idx[q++] = a; idx[q++] = c; idx[q++] = bb; idx[q++] = bb; idx[q++] = c; idx[q++] = d; }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals(); g.computeBoundingSphere();
    var m = mat(lk.mat, { tint: lk.tint }, lk.tint).clone(); m.vertexColors = true;
    var mesh = new THREE.Mesh(g, m); mesh.name = 'landing:terrain'; mesh.frustumCulled = false;
    // markhöjd: exakt samma trianglar som nätet i den inre rutan
    var cell = INNER * 2 / nIn, base = nOut;
    function H(x, z) {
      if (x <= -INNER || x >= INNER || z <= -INNER || z >= INNER) return hf(x, z);
      var gx = (x + INNER) / cell, gz = (z + INNER) / cell, ix = Math.floor(gx), iz = Math.floor(gz), fx = gx - ix, fz = gz - iz;
      var o0 = (iz + base) * M + ix + base, ha = hgt[o0], hb = hgt[o0 + 1], hc = hgt[o0 + M], hd = hgt[o0 + M + 1];
      return fx + fz <= 1 ? ha + fx * (hb - ha) + fz * (hc - ha) : hd + (1 - fx) * (hc - hd) + (1 - fz) * (hb - hd);
    }
    return { mesh: mesh, H: H, raw: hf };
  }

  function skyBodyMat(o, lk) {
    return new THREE.ShaderMaterial({
      fog: false,
      uniforms: { uA: { value: new THREE.Color(o.A) }, uB: { value: new THREE.Color(o.B) }, uSun: { value: new V3(lk.sunDir[0], lk.sunDir[1], lk.sunDir[2]) }, uGas: { value: o.kind === 'gas' ? 1 : 0 }, uSeed: { value: (U.hash('sb' + o.A) % 100) / 10 } },
      vertexShader: 'varying vec3 vN; varying vec3 vP; varying vec3 vW; void main(){ vP = normalize(position); vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'varying vec3 vN; varying vec3 vP; varying vec3 vW; uniform vec3 uA; uniform vec3 uB; uniform vec3 uSun; uniform float uGas; uniform float uSeed;\n' + GLSL_N +
        'void main(){ vec3 p = vP; float k; if (uGas > 0.5) { float w = lN(vec3(p.x * 2.2, p.y * 16.0, p.z * 2.2) + uSeed) * 0.22; k = lN(vec3(0.0, (p.y + w * 0.12) * 11.0, uSeed)) * 0.7 + lN(vec3(p.x * 5.0, p.y * 34.0, p.z * 5.0) + uSeed) * 0.3; k = smoothstep(0.25, 0.75, k); }' +
        ' else { k = smoothstep(0.3, 0.7, lF(p * 3.2 + uSeed)); }' +
        ' vec3 c = mix(uB, uA, k); float l = clamp(dot(vN, uSun) * 1.15 + 0.08, 0.0, 1.0); l = pow(l, 0.8); vec3 v = normalize(cameraPosition - vW); float rim = pow(max(dot(vN, v), 0.0), 0.35);' +
        ' gl_FragColor = vec4(c * (l * 1.05 + 0.012) * (0.45 + 0.55 * rim), 1.0); }'
    });
  }
  function ringMat(inner, outer, bright) {
    return new THREE.ShaderMaterial({
      fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uIn: { value: inner }, uOut: { value: outer }, uK: { value: bright == null ? 1 : bright } },
      vertexShader: 'varying float vR; void main(){ vR = length(position.xy); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying float vR; uniform float uIn; uniform float uOut; uniform float uK;\n' + GLSL_N +
        'void main(){ float t = (vR - uIn) / (uOut - uIn); float bands = 0.45 + 0.55 * lN(vec3(t * 46.0, 1.3, 0.0)) * (0.6 + 0.4 * lN(vec3(t * 170.0, 4.0, 0.0)));' +
        ' float gap = smoothstep(0.02, 0.0, abs(t - 0.62) - 0.022); float cring = smoothstep(0.0, 0.2, t) * 0.75 + 0.25; float a = bands * (1.0 - gap * 0.92) * cring * smoothstep(0.0, 0.015, t) * smoothstep(1.0, 0.985, t);' +
        ' gl_FragColor = vec4(mix(vec3(0.78, 0.68, 0.52), vec3(1.0, 0.95, 0.84), bands) * uK, a * 0.9); }'
    });
  }
  function addSkyBodies(group0, b, lk, yaw) {
    var group = new THREE.Group(); group.rotation.y = yaw || 0; group0.add(group);
    (b.sky || []).forEach(function (o) {
      var d = norm3(o.dir), R = SKY_D * Math.tan(o.deg * Math.PI / 360);
      var m = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 32), skyBodyMat(o, lk)); m.position.set(d[0] * SKY_D, d[1] * SKY_D, d[2] * SKY_D); m.frustumCulled = false;
      m.rotation.set(0.25, 0, 0.3); group.add(m);
      if (o.rings) {
        var rg = new THREE.Mesh(new THREE.RingGeometry(R * 1.24, R * 2.27, 128, 1), ringMat(R * 1.24, R * 2.27, 1));
        rg.position.copy(m.position); rg.frustumCulled = false; rg.rotation.set(Math.PI / 2 - 0.035, 0, 0.3, 'ZXY'); group.add(rg);
      }
    });
  }

  function liquidMesh(lk) {
    var q = lk.liquid, fog = lk.fog || [0x000000, 1e5, 1e6];
    var m = new THREE.ShaderMaterial({
      fog: false, transparent: !q.lava,
      uniforms: { uTime: uTime, uN: { value: getNoiseTex() }, uDeep: { value: new THREE.Color(q.deep) }, uSky: { value: new THREE.Color(q.sky) }, uSun: { value: new V3(lk.sunDir[0], lk.sunDir[1], lk.sunDir[2]) }, uSunC: { value: new THREE.Color(lk.sunColor) },
        uLava: { value: q.lava ? 1 : 0 }, uFogC: { value: new THREE.Color(fog[0]) }, uFogN: { value: fog[1] }, uFogF: { value: fog[2] }, uGlint: { value: lk.sunDim == null ? 1 : lk.sunDim } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'varying vec3 vW; uniform sampler2D uN; uniform float uTime; uniform vec3 uDeep; uniform vec3 uSky; uniform vec3 uSun; uniform vec3 uSunC; uniform float uLava; uniform vec3 uFogC; uniform float uFogN; uniform float uFogF; uniform float uGlint;\n' +
        'void main(){ vec3 v = cameraPosition - vW; float dist = length(v); v /= dist; vec2 p = vW.xz; vec3 c; float a = 1.0;\n' +
        ' if (uLava > 0.5) { float f = texture2D(uN, p * 0.011 + vec2(uTime * 0.004, 0.0)).r; float cr = texture2D(uN, p * 0.05 + f * 0.35 + vec2(0.0, uTime * 0.006)).g; float k = smoothstep(0.36, 0.66, cr * 0.6 + f * 0.55); float veins = pow(1.0 - abs(2.0 * texture2D(uN, p * 0.027 - vec2(uTime * 0.005)).b - 1.0), 5.0);' +
        '   c = mix(vec3(0.07, 0.03, 0.02), vec3(2.3, 0.72, 0.1), k * k) + vec3(1.6, 0.9, 0.3) * veins * 0.55; }\n' +
        ' else { float t = uTime * 0.02; float fade = 1.0 / (1.0 + dist * 0.01); vec3 n1 = texture2D(uN, p * 0.021 + vec2(t, t * 0.6)).rgb - 0.5; vec3 n2 = texture2D(uN, p * 0.06 - vec2(t * 1.4, -t)).rgb - 0.5;' +
        '   vec3 n = normalize(vec3((n1.r + n2.g * 0.7) * 1.1 * fade, 1.0, (n1.g + n2.r * 0.7) * 1.1 * fade)); float fr = pow(1.0 - max(dot(n, v), 0.0), 4.0); vec3 r = reflect(-v, n);' +
        '   c = mix(uDeep, uSky, clamp(fr * 0.9 + 0.06, 0.0, 1.0)); c += uSunC * (pow(max(dot(r, uSun), 0.0), 180.0) * 2.0 + pow(max(dot(r, uSun), 0.0), 20.0) * 0.14) * uGlint; a = 0.86 + 0.14 * fr; }\n' +
        ' float fg = smoothstep(uFogN, uFogF, dist); if (uLava > 0.5) fg *= 0.7; gl_FragColor = vec4(mix(c, uFogC, fg), a); }'
    });
    var g = new THREE.CircleGeometry(EXT, 48); g.rotateX(-Math.PI / 2);
    var mesh = new THREE.Mesh(g, m); mesh.position.y = q.y; mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.name = 'landing:liquid';
    return mesh;
  }

  function rockGeo(seed, detail) {
    var g = new THREE.IcosahedronGeometry(1, detail == null ? 1 : detail), p = g.attributes.position, n = mkNoise(seed), i, v = new V3();
    for (i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); var a = Math.round(v.x * 20), bq = Math.round(v.y * 20), c = Math.round(v.z * 20);
      var k = 0.72 + 0.5 * n(a * 0.37 + bq * 0.11, c * 0.37 - bq * 0.23); v.multiplyScalar(k); v.y *= 0.72; p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    var uv = g.attributes.uv; if (uv) for (i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 2);
    return g;
  }
  var _o3 = new THREE.Object3D();
  function scatterRocks(pl, group, b, lk, T, rnd) {
    var n = qLevel() === 'low' ? 90 : 190, liq = lk.liquid;
    var im = new THREE.InstancedMesh(rockGeo(U.hash('rock' + b.id)), mat('rock', { tint: lk.rock }, lk.rock), n), c = 0, tries = 0;
    while (c < n && tries++ < n * 14) {
      var far = c > n * 0.82, a = rnd() * 6.283, d = far ? 170 + rnd() * 420 : 19 + Math.pow(rnd(), 0.75) * 150, x = Math.cos(a) * d, z = Math.sin(a) * d, h = far ? T.raw(x, z) : T.H(x, z);
      if (liq && h < liq.y + 0.25) continue;
      if (!far) { var slp = Math.abs(T.H(x + 2, z) - T.H(x - 2, z)) + Math.abs(T.H(x, z + 2) - T.H(x, z - 2)); if (rnd() > 0.28 + slp * 0.9) continue; }     // sten samlas i sluttningar
      var big = far || rnd() < 0.07, s = far ? 3 + rnd() * 9 : big ? 1.3 + rnd() * 2.2 : 0.12 + Math.pow(rnd(), 2) * 0.75;
      if (big && !far && d < 30) continue;
      _o3.position.set(x, h + s * 0.22, z); _o3.rotation.set(rnd() * 0.5, rnd() * 6.283, rnd() * 0.5); _o3.scale.set(s * (0.8 + rnd() * 0.5), s * (0.7 + rnd() * 0.6), s * (0.8 + rnd() * 0.5)); _o3.updateMatrix();
      im.setMatrixAt(c++, _o3.matrix);
      if (big && !far) pl.colliders.push([x - s * 0.72, h - 2, z - s * 0.72, x + s * 0.72, h + s * 0.6, z + s * 0.72]);
    }
    im.count = c; im.instanceMatrix.needsUpdate = true; im.frustumCulled = false; group.add(im);
  }

  function scatterPlants(pl, group, b, lk, T, rnd) {
    var earth = !!b.earth, n = HR.lowPower ? 70 : 130, stalkG, capG, capM, stalkM;
    if (earth) {
      var tr = new THREE.CylinderGeometry(0.1, 0.16, 1.6, 6); tr.translate(0, 0.8, 0); stalkG = tr;
      var c1 = new THREE.ConeGeometry(1.15, 1.9, 8), c2 = new THREE.ConeGeometry(0.9, 1.7, 8), c3 = new THREE.ConeGeometry(0.6, 1.5, 8);
      capG = merge([{ geometry: c1, position: [0, 1.9, 0] }, { geometry: c2, position: [0, 2.9, 0] }, { geometry: c3, position: [0, 3.8, 0] }]);
      stalkM = new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 1 }); capM = new THREE.MeshStandardMaterial({ color: 0x2c5230, roughness: 0.95, flatShading: true });
    } else {
      var st = new THREE.CylinderGeometry(0.05, 0.12, 2.4, 6, 4); st.translate(0, 1.2, 0);
      var sp = st.attributes.position; for (var i = 0; i < sp.count; i++) { var yy = sp.getY(i) / 2.4; sp.setX(i, sp.getX(i) + Math.sin(yy * 2.6) * 0.22); }
      st.computeVertexNormals(); stalkG = st;
      var cap = new THREE.SphereGeometry(0.75, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5); cap.scale(1, 0.42, 1);
      var bulb = new THREE.SphereGeometry(0.17, 8, 6);
      capG = merge([{ geometry: cap, position: [0.16, 2.3, 0] }, { geometry: bulb, position: [0.16, 2.12, 0] }, { geometry: bulb, position: [-0.25, 1.5, 0.1], scale: 0.6 }, { geometry: bulb, position: [0.3, 1.0, -0.1], scale: 0.5 }]);
      stalkM = new THREE.MeshStandardMaterial({ color: mixHex(0x1c2a30, lk.glow, 0.18), roughness: 0.7 }); capM = new THREE.MeshBasicMaterial({ color: 0xffffff });
    }
    var s1 = new THREE.InstancedMesh(stalkG, stalkM, n), s2 = new THREE.InstancedMesh(capG, capM, n), c = 0, tries = 0, col = new THREE.Color(), gl = new THREE.Color(lk.glow || 0xffffff);
    while (c < n && tries++ < n * 12) {
      var far = c > n * 0.75, a = rnd() * 6.283, d = far ? 150 + rnd() * 330 : 22 + rnd() * 140, x = Math.cos(a) * d, z = Math.sin(a) * d, h = far ? T.raw(x, z) : T.H(x, z);
      if (h < (earth ? 2.3 : 1.2) || (far && x > 0)) continue;
      var s = (earth ? 1.1 : 0.6) + rnd() * rnd() * (earth ? 1.6 : 2.6) + (far ? 1.2 : 0);
      _o3.position.set(x, h - 0.05, z); _o3.rotation.set((rnd() - 0.5) * 0.16, rnd() * 6.283, (rnd() - 0.5) * 0.16); _o3.scale.set(s, s * (0.85 + rnd() * 0.4), s); _o3.updateMatrix();
      s1.setMatrixAt(c, _o3.matrix); s2.setMatrixAt(c, _o3.matrix);
      if (!earth) { var kk = 0.75 + rnd() * 0.6; col.copy(gl).multiplyScalar(kk); if (rnd() < 0.25) col.offsetHSL(0.08, 0, 0); s2.setColorAt(c, col); }
      c++;
    }
    s1.count = s2.count = c; s1.instanceMatrix.needsUpdate = s2.instanceMatrix.needsUpdate = true; if (s2.instanceColor) s2.instanceColor.needsUpdate = true;
    s1.frustumCulled = s2.frustumCulled = false; group.add(s1); group.add(s2);
  }

  // ---------- malmådror ----------
  var resMats = {};
  function resInfo(id) {
    var list = [], i; try { list = (HR.inv && HR.inv.resources) ? HR.inv.resources() : ((HR.data.tech && HR.data.tech.resources) || []); } catch (e) {}
    for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return { id: id, name: id, unit: 'kg', color: '#9aa3ad', rarity: 1 };
  }
  function resMat(id) {
    if (resMats[id]) return resMats[id];
    var c = new THREE.Color(cssHex(resInfo(id).color, 0x9aa3ad)), ice = id === 'water-ice' || id === 'deuterium';
    var m = new THREE.MeshStandardMaterial({ color: c.clone().multiplyScalar(0.9), emissive: c.clone().multiplyScalar(ice ? 0.5 : 0.38), roughness: ice ? 0.15 : 0.4, metalness: ice ? 0.05 : 0.55, flatShading: true });
    if (HR.fx && HR.fx.envMap) { m.envMap = HR.fx.envMap; m.envMapIntensity = 0.9; }
    return (resMats[id] = m);
  }
  var crystalG = null, tankG = null, tankRingG = null;
  function crystalGeo() {
    if (crystalG) return crystalG;
    var r = U.rng(4711), parts = [], i;
    for (i = 0; i < 7; i++) {
      var o = new THREE.OctahedronGeometry(1, 0), s = 0.22 + r() * 0.3, hh = 0.7 + r() * 1.1, a = r() * 6.283, d = i ? 0.25 + r() * 0.5 : 0;
      parts.push({ geometry: o, position: [Math.cos(a) * d, hh * 0.45, Math.sin(a) * d], rotation: [(r() - 0.5) * 0.9, r() * 3, (r() - 0.5) * 0.9], scale: [s, hh, s] });
    }
    crystalG = merge(parts); crystalG = crystalG.toNonIndexed ? crystalG.toNonIndexed() : crystalG; crystalG.computeVertexNormals(); return crystalG;
  }
  function makeNode(pl, group, b, i, res, x, y, z, gasNode) {
    var info = resInfo(res), g = new THREE.Group(), mesh;
    if (gasNode) {
      if (!tankG) { tankG = new THREE.CylinderGeometry(1.0, 1.15, 3.2, 18); tankG.translate(0, 1.6, 0); flatUV(tankG, 1); tankRingG = new THREE.TorusGeometry(1.08, 0.07, 6, 28); tankRingG.rotateX(Math.PI / 2); }
      g.add(new THREE.Mesh(tankG, mat('hull', { tint: 0x7f8890 }))); mesh = new THREE.Mesh(merge([{ geometry: tankRingG, position: [0, 1.1, 0] }, { geometry: tankRingG, position: [0, 2.3, 0] }, { geometry: new THREE.SphereGeometry(0.55, 12, 8), position: [0, 3.3, 0] }]), resMat(res));
      g.add(mesh); pl.colliders.push([x - 1.05, y, z - 1.05, x + 1.05, y + 3.3, z + 1.05]);
    } else {
      mesh = new THREE.Mesh(crystalGeo(), resMat(res)); mesh.rotation.y = i * 1.7; var sc = 0.85 + (i % 3) * 0.18; mesh.scale.setScalar(sc); g.add(mesh);
    }
    g.position.set(x, y - (gasNode ? 0 : 0.12), z); group.add(g);
    var nd = { i: i, res: res, name: info.name, unit: info.unit || 'kg', yield: Math.max(1, Math.round(6 / (info.rarity || 1))), left: 3, max: 3, prog: 0, regrow: 0, mesh: mesh, group: g, x: x, y: y, z: z, gas: gasNode, target: null, base: mesh.scale.x, fullT: 0 };
    var verb = gasNode ? 'Töm gasfällan' : 'Bryt för hand';
    nd.item = {
      id: 'node:' + i, position: new V3(x, y + (gasNode ? 1.5 : 0.8), z), radius: gasNode ? 3.4 : 2.8, label: verb + ': ' + info.name,
      enabled: function () { return nd.left > 0 && (gasNode || !laserReady()); },
      onUse: function () { giveChunk(pl, nd, gasNode ? 1 : 0.5); }
    };
    pl.interact.push(nd.item);
    nd.spec = {
      place: pl.id, pos: { x: x, y: y + (gasNode ? 1.6 : 0.7), z: z }, radius: gasNode ? 1.5 : 1.2, kinds: ['mine', 'scan'], label: (gasNode ? 'Gasfälla: ' : 'Malm: ') + info.name,
      onHit: function (inf) {
        inf = inf || {}; if (inf.kind && inf.kind !== 'mine') return;
        if (nd.left <= 0) return;
        nd.prog += (inf.dt != null ? inf.dt : 0.4) * (inf.power != null ? inf.power : 1);
        if (nd.prog >= 1.1) { nd.prog = 0; giveChunk(pl, nd, 1); }
      },
      onScan: function () {
        return info.name + (nd.left > 0 ? ': ungefär ' + nd.left * nd.yield + ' ' + nd.unit + ' kvar i ådran.' : ': ådran är tom just nu.') + (info.desc ? ' ' + info.desc : '') + (b.real === false ? ' (Fyndplatsen är påhittad.)' : '');
      }
    };
    pl._nodes.push(nd);
    return nd;
  }
  function laserReady() { try { return !!(HR.tools && HR.tools.addTarget && HR.inv && HR.inv.hasItem && HR.inv.hasItem('gruvlaser')); } catch (e) { return false; } }
  function giveChunk(pl, nd, mul) {
    if (nd.left <= 0) return;
    var n = Math.max(1, Math.round(nd.yield * mul)), over = 0, now = performance.now();
    try { if (HR.inv && HR.inv.add) over = HR.inv.add(nd.res, n) || 0; else toast('+' + n + ' ' + nd.unit + ' ' + nd.name, 'ok'); } catch (e) { fail('inv.add', e); }
    if (over >= n) { if (now - nd.fullT > 4000) { nd.fullT = now; toast('Lastrummet är fullt. ' + nd.name + ' ligger kvar i ådran.', 'warn'); } return; }
    nd.left--; nd.mesh.scale.setScalar(nd.base * (0.4 + 0.6 * nd.left / nd.max));
    try { if (HR.fx && HR.fx.sparks && pl.group) pl.group.add(HR.fx.sparks(new V3(nd.x, nd.y + (nd.gas ? 2.4 : 0.8), nd.z), { color: cssHex(resInfo(nd.res).color, 0xffb347), count: 24, speed: 2.6 }).object); } catch (e) {}
    HR.post.params.shake = Math.max(HR.post.params.shake, 0.18);
    if (nd.left <= 0) { nd.regrow = 150; nd.mesh.visible = !!nd.gas; toast(nd.gas ? 'Gasfällan är tom. Den fylls på igen om en stund.' : 'Ådran är tömd.', 'info'); }
  }
  function syncTargets(pl) {       // lägg in mål hos verktygsmodulen när den finns
    if (!pl._nodes || !(HR.tools && HR.tools.addTarget)) return;
    var i, x;
    for (i = 0; i < pl._nodes.length; i++) { x = pl._nodes[i]; if (!x.target) { try { x.target = HR.tools.addTarget(x.spec) || x.spec; } catch (e) { fail('tools.addTarget', e); x.target = x.spec; } } }
    for (i = 0; i < pl._things.length; i++) { x = pl._things[i]; if (!x.target) { try { x.target = HR.tools.addTarget(x.spec) || x.spec; } catch (e) { x.target = x.spec; } } }
  }

  // ---------- saker att undersöka ----------
  var _stratG = null;
  function thingVisual(kind, b, lk, pl) {
    var g = new THREE.Group(), i, r = U.rng('thing' + kind + b.id);
    if (kind === 'outcrop') {
      var parts = [];
      for (i = 0; i < 5; i++) parts.push({ geometry: box(2.6 - i * 0.32 + r() * 0.5, 0.34, 1.9 - i * 0.2 + r() * 0.4), position: [(r() - 0.5) * 0.5, 0.1 + i * 0.36, (r() - 0.5) * 0.4], rotation: [0.1, r() * 0.5, 0.06] });
      var m = new THREE.Mesh(merge(parts), mat('rock', { tint: mixHex(lk.rock, 0xb09070, 0.35), strata: true }, lk.rock)); m.rotation.z = 0.12; g.add(m);
    } else if (kind === 'pebbles' || kind === 'shore') {
      var sg = new THREE.SphereGeometry(1, 8, 6), ps = [];
      for (i = 0; i < 16; i++) { var s = 0.07 + r() * 0.16, a = r() * 6.283, d = Math.sqrt(r()) * 1.3; ps.push({ geometry: sg, position: [Math.cos(a) * d, s * 0.5, Math.sin(a) * d], scale: [s, s * 0.7, s] }); }
      var c = b.type === 'icy' || b.titan ? 0xcfe2f2 : b.id === 'mars' ? 0x4a5066 : 0x8a8f9a;
      g.add(new THREE.Mesh(merge(ps), new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: b.titan || b.type === 'icy' ? 0 : 0.5, envMap: (HR.fx && HR.fx.envMap) || null, emissive: new THREE.Color(c).multiplyScalar(0.12) })));
    } else if (kind === 'vent' || kind === 'devil') {
      var hot = b.type === 'volcanic', dust = kind === 'devil';
      if (!dust) { var mg = new THREE.ConeGeometry(1.3, 0.7, 10, 1, true); mg.translate(0, 0.3, 0); g.add(new THREE.Mesh(mg, mat(b.type === 'icy' ? 'ice' : 'rock', { tint: hot ? 0x5a3a2a : lk.tint }, 0x888888))); }
      try {
        if (HR.fx && HR.fx.steamVent) {
          var sv = HR.fx.steamVent({ height: dust ? 16 : 7, color: dust ? mixHex(lk.tint, 0xffffff, 0.25) : hot ? 0xb8a090 : 0xe4f0ff, rate: dust ? 0.5 : 0.4 }); sv.object.position.y = 0.3; g.add(sv.object);
          if (dust) { var sv2 = HR.fx.steamVent({ height: 9, color: mixHex(lk.tint, 0xffffff, 0.1), rate: 0.8 }); g.add(sv2.object); }
        }
      } catch (e) {}
    } else if (kind === 'crack') {
      var red = b.red, cc = red ? 0x7a3a26 : b.exo ? 0x0e1a2a : 0x7fd6ff;
      var cm = new THREE.Mesh(merge([{ geometry: box(0.5, 0.06, 9), position: [0, 0.04, 0], rotation: [0, 0.12, 0] }, { geometry: box(0.3, 0.06, 5), position: [0.9, 0.04, 1.5], rotation: [0, -0.5, 0] }]), red || b.exo ? new THREE.MeshStandardMaterial({ color: cc, roughness: 0.6 }) : emis(cc, 1.1));
      g.add(cm);
      var rim = new THREE.Mesh(merge([{ geometry: box(0.4, 0.3, 9), position: [-0.5, 0.1, 0], rotation: [0, 0.12, 0.3] }, { geometry: box(0.4, 0.26, 9), position: [0.5, 0.08, 0], rotation: [0, 0.12, -0.3] }]), mat('ice', { tint: lk.tint }, 0xddeeff)); g.add(rim);
    } else if (kind === 'probe') {
      var body = new THREE.CylinderGeometry(0.65, 0.5, 0.42, 20), lid = new THREE.CylinderGeometry(0.3, 0.65, 0.16, 20), ant = new THREE.CylinderGeometry(0.015, 0.015, 0.5, 5);
      var pm = new THREE.Mesh(merge([{ geometry: body, position: [0, 0.24, 0] }, { geometry: lid, position: [0, 0.53, 0] }, { geometry: ant, position: [0.3, 0.8, 0] }, { geometry: ant, position: [-0.3, 0.8, 0.1] }]), mat('metal', { tint: 0xc8b890, brushed: true }, 0xc8b890));
      pm.rotation.z = 0.06; g.add(pm);
    } else if (kind === 'plant') {
      var st = new THREE.CylinderGeometry(0.07, 0.16, 2.6, 7); st.translate(0, 1.3, 0); g.add(new THREE.Mesh(st, new THREE.MeshStandardMaterial({ color: 0x1c2a30, roughness: 0.7 })));
      var bl = new THREE.SphereGeometry(0.34, 12, 8), bp = [];
      for (i = 0; i < 5; i++) bp.push({ geometry: bl, position: [Math.cos(i * 1.4) * 0.35, 1.4 + i * 0.32, Math.sin(i * 1.4) * 0.35], scale: 0.5 + (i % 2) * 0.4 });
      g.add(new THREE.Mesh(merge(bp), new THREE.MeshBasicMaterial({ color: lk.glow || 0x9affd8 })));
    } else {       // scope / console
      var leg = box(0.05, 1.3, 0.05), parts2 = [{ geometry: leg, position: [0.28, 0.62, 0.2], rotation: [0.25, 0, -0.3] }, { geometry: leg, position: [-0.28, 0.62, 0.2], rotation: [0.25, 0, 0.3] }, { geometry: leg, position: [0, 0.62, -0.3], rotation: [-0.35, 0, 0] }, { geometry: box(0.3, 0.12, 0.3), position: [0, 1.28, 0] }];
      if (kind === 'scope') { var tube = new THREE.CylinderGeometry(0.11, 0.14, 1.0, 12); parts2.push({ geometry: tube, position: [0, 1.52, 0], rotation: [0.9, 0.5, 0] }); }
      else parts2.push({ geometry: box(0.9, 0.62, 0.08), position: [0, 1.66, 0], rotation: [-0.25, 0, 0] });
      g.add(new THREE.Mesh(merge(parts2), mat('metal', { tint: 0x8a929a }, 0x8a929a)));
      if (kind === 'console') {
        var scr = null; try { if (HR.fx && HR.fx.mat.screen && HR.fx.screens) scr = HR.fx.mat.screen(HR.fx.screens.waveform, { fps: 8 }); } catch (e) {}
        var sm = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.52), scr || emis(0x7fd6ff, 1)); sm.position.set(0, 1.67, 0.05); sm.rotation.x = -0.25; g.add(sm);
      } else { var lens = new THREE.Mesh(new THREE.CircleGeometry(0.1, 12), emis(0x7fd6ff, 1.2)); lens.position.set(-0.2, 1.84, -0.33); lens.rotation.set(0.9 - Math.PI / 2, 0.5, 0, 'YXZ'); g.add(lens); }
    }
    return g;
  }
  function makeThing(pl, group, b, lk, th, x, y, z) {
    var id = 'surface:' + b.id + ':' + th[0], kind = th[1], real = th[4], vis = thingVisual(kind, b, lk, pl);
    vis.position.set(x, y, z); vis.rotation.y = (U.hash(id) % 628) / 100; group.add(vis);
    var glint = null;
    try { if (HR.fx && HR.fx.glow) { glint = HR.fx.glow({ color: real === false ? 0xc58bff : 0x7fd6ff, size: 0.9, opacity: 0.85 }); glint.position.set(x, y + (kind === 'scope' || kind === 'console' ? 2.5 : 2.0), z); group.add(glint); } } catch (e) {}
    var T = { id: id, glint: glint, y0: glint ? glint.position.y : 0, target: null };
    function examine() {
      var text = th[3], first = false;
      try { first = HR.discover(id, { title: cap(th[2]) + ' · ' + (b.name || b.id), text: text, kind: 'surface', real: real, points: 60 }); } catch (e) { fail('discover', e); }
      if (glint) glint.visible = false;
      say(text, { tone: real === false ? 'alien' : 'science', ms: 9000 });
      return text;
    }
    if (glint && HR.state.discoveries[id]) glint.visible = false;
    pl.interact.push({ id: 'thing:' + th[0], position: new V3(x, y + 1.1, z), radius: kind === 'crack' || kind === 'shore' ? 4.5 : 3.2, label: 'Undersök ' + th[2], onUse: examine });
    T.spec = { place: pl.id, pos: { x: x, y: y + 1, z: z }, radius: 1.6, kinds: ['scan'], label: cap(th[2]), onHit: function (inf) { if (inf && inf.kind === 'scan' && !HR.state.discoveries[id]) examine(); }, onScan: function () { var s = th[3]; if (!HR.state.discoveries[id]) { try { HR.discover(id, { title: cap(th[2]) + ' · ' + (b.name || b.id), text: s, kind: 'surface', real: real, points: 60 }); } catch (e) {} if (glint) glint.visible = false; } return s; } };
    pl._things.push(T);
  }
  function cap(s) { s = String(s); return s.charAt(0).toUpperCase() + s.slice(1); }

  // ---------- lägret vid skeppet: lådor, lampmast, kabel, antenn (sammanslaget per material) ----------
  function addCamp(pl, group, b, lk, T, rp, hd) {
    var px = -hd[1], pz = hd[0], liq = lk.liquid, r = U.rng('camp' + b.id), crates = [], metal = [], glow = [], dark = [];
    function at(f, s) { var x = rp.x + hd[0] * f + px * s, z = rp.z + hd[1] * f + pz * s; return [x, T.H(x, z), z]; }
    function okAt(p) { return !liq || p[1] > liq.y + 0.5; }
    var c0 = at(-1.5, -7.5); if (!okAt(c0)) return;
    var ang = Math.atan2(hd[0], hd[1]);
    [[0, 0, 1.3], [1.5, 0.3, 1.1], [0.5, -1.4, 0.9], [0.4, 0.1, 0.8, 1.3]].forEach(function (q) {
      var x = c0[0] + hd[0] * q[0] + px * q[1], z = c0[2] + hd[1] * q[0] + pz * q[1], y = T.H(x, z) + (q[3] || 0), sz = q[2];
      crates.push({ geometry: box(sz, sz * 0.8, sz), position: [x, y + sz * 0.4 - 0.04, z], rotation: [0, ang + r() * 0.5, 0] });
      if (!q[3]) pl.colliders.push([x - sz * 0.5, y - 1, z - sz * 0.5, x + sz * 0.5, y + sz * 0.8, z + sz * 0.5]);
    });
    // lampmast med varm arbetslampa (praktiskt ljus = färgaccent och skalkänsla)
    var m0 = at(1.5, -10.5); if (okAt(m0)) {
      metal.push({ geometry: box(0.12, 4.6, 0.12), position: [m0[0], m0[1] + 2.3, m0[2]] });
      [0, 2.1, 4.2].forEach(function (a) { metal.push({ geometry: box(0.05, 1.5, 0.05), position: [m0[0] + Math.cos(a) * 0.35, m0[1] + 0.62, m0[2] + Math.sin(a) * 0.35], rotation: [Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5] }); });
      dark.push({ geometry: box(0.7, 0.22, 0.32), position: [m0[0], m0[1] + 4.66, m0[2]], rotation: [0.35, ang + 2.6, 0] });
      glow.push({ geometry: box(0.6, 0.05, 0.24), position: [m0[0], m0[1] + 4.54, m0[2]], rotation: [0.35, ang + 2.6, 0] });
      pl.colliders.push([m0[0] - 0.15, m0[1] - 1, m0[2] - 0.15, m0[0] + 0.15, m0[1] + 4.6, m0[2] + 0.15]);
      if (qLevel() !== 'low' || !lk.airy) { var pt = new THREE.PointLight(0xffc890, lk.airy ? 0.9 : 1.4, 26, 1.6); pt.position.set(m0[0] - px * 1.2, m0[1] + 4.3, m0[2] - pz * 1.2); group.add(pt); }
      try { if (HR.fx && HR.fx.glow) { var gs = HR.fx.glow({ color: 0xffd2a0, size: 1.6, opacity: 0.85 }); gs.position.set(m0[0], m0[1] + 4.5, m0[2]); group.add(gs); } } catch (e) {}
    }
    // kabel från skeppet till lådorna, i slingor över marken
    var k, prev = null, cab = box(0.07, 0.07, 1), s0 = at(-3, -1.2), s1 = c0;
    for (k = 0; k <= 10; k++) {
      var f = k / 10, x = s0[0] + (s1[0] - s0[0]) * f + px * Math.sin(f * 6.3) * 0.5, z = s0[2] + (s1[2] - s0[2]) * f + pz * Math.sin(f * 6.3) * 0.5, y = T.H(x, z) + 0.04;
      if (prev) { var dx = x - prev[0], dz = z - prev[2], dy = y - prev[1], L2 = Math.hypot(dx, dz) || 0.01; dark.push({ geometry: cab, position: [(x + prev[0]) / 2, (y + prev[1]) / 2, (z + prev[2]) / 2], rotation: [0, Math.atan2(dx, dz), 0], scale: [1, 1, Math.hypot(L2, dy) + 0.05] }); }
      prev = [x, y, z];
    }
    // liten antenn på stativ
    var a0 = at(-3.5, -11); if (okAt(a0)) {
      [0, 2.1, 4.2].forEach(function (a) { metal.push({ geometry: box(0.04, 1.3, 0.04), position: [a0[0] + Math.cos(a) * 0.3, a0[1] + 0.55, a0[2] + Math.sin(a) * 0.3], rotation: [Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45] }); });
      var dish = new THREE.SphereGeometry(0.55, 14, 5, 0, Math.PI * 2, 0, 0.75); dish.rotateX(-1.0);
      metal.push({ geometry: dish, position: [a0[0], a0[1] + 1.45, a0[2]], rotation: [0, Math.atan2(lk.sunDir[0], lk.sunDir[2]) + Math.PI, 0] });
      glow.push({ geometry: box(0.06, 0.06, 0.06), position: [a0[0], a0[1] + 1.25, a0[2]] });
    }
    if (crates.length) group.add(new THREE.Mesh(merge(crates), mat('hull', { tint: b.real === false ? 0x9a8a5a : 0xb07a36 }, 0xb07a36)));
    if (metal.length) group.add(new THREE.Mesh(merge(metal), mat('metal', { tint: 0x9aa2ab, brushed: true }, 0x9aa2ab)));
    if (dark.length) group.add(new THREE.Mesh(merge(dark), mat('plastic', { tint: 0x22262c }, 0x22262c)));
    if (glow.length) group.add(new THREE.Mesh(merge(glow), emis(0xffe2b8, 1.6)));
  }

  // ---------- himmel och ljus ----------
  function addSkyAndLight(pl, group, b, lk) {
    try {
      if (HR.fx && HR.fx.skyDome) {
        var sc = new THREE.Color(lk.sunColor); if (lk.sunDim != null) sc.multiplyScalar(lk.sunDim);
        var sky = HR.fx.skyDome({ top: lk.top, horizon: lk.hor, ground: lk.gnd, sunDir: lk.sunDir, sunColor: sc, sunSize: lk.sunSize || 0.012, stars: lk.stars, clouds: lk.clouds, radius: DOME_R });
        group.add(sky.object); pl._sky = sky;
      }
      if (lk.halo && HR.fx && HR.fx.glow) {      // Mars: blåaktig gloria närmast solen
        var hs = HR.fx.glow({ color: lk.halo, size: 2600, opacity: 0.32 }); hs.position.set(lk.sunDir[0] * 7000, lk.sunDir[1] * 7000, lk.sunDir[2] * 7000); group.add(hs);
      }
    } catch (e) { fail('skyDome', e); }
    var sun = new THREE.DirectionalLight(lk.lightColor, lk.light); sun.position.set(lk.sunDir[0] * 300, lk.sunDir[1] * 300, lk.sunDir[2] * 300); group.add(sun); group.add(sun.target);
    pl.ambient = lk.ambient;
  }

  // ============================================================================================
  //  Bygg en yta
  // ============================================================================================
  function buildSurface(pl, group, b) {
    var lk = pl._look, rnd = U.rng('surf:' + b.id), T = buildTerrain(pl, b, lk), liq = lk.liquid, i;
    pl._T = T; pl._nodes = []; pl._things = [];
    group.add(T.mesh);
    addSkyAndLight(pl, group, b, lk);
    addSkyBodies(group, b, lk);
    if (liq) group.add(liquidMesh(lk));
    scatterRocks(pl, group, b, lk, T, rnd);
    if (b.type === 'ocean') scatterPlants(pl, group, b, lk, T, rnd);

    // skeppet: rampen vänds snett mot kännetecknet, så att första vyn från rampen ser det utan att skrovet skymmer
    var hd = lk.hero, gy = T.H(0, 0), yaw = Math.atan2(hd[0], hd[1]) + 1.1;
    var park = addParkedShip(group, { x: 0, y: gy, z: 0, yaw: yaw });
    pl.colliders.push.apply(pl.colliders, park.colliders); pl.interact.push.apply(pl.interact, park.interact);
    var rp = park.ramp; pl.spawns.ramp = { pos: [rp.x, T.H(rp.x, rp.z) + 0.05, rp.z], yaw: Math.atan2(-hd[0], -hd[1]) }; pl.spawn = pl.spawns.ramp;
    try { addCamp(pl, group, b, lk, T, rp, hd); } catch (e) { fail('camp', e); }

    // platser för ådror och fynd
    function spot(minD, maxD, margin) {
      for (var k = 0; k < 60; k++) {
        var a = rnd() * 6.283, d = minD + rnd() * (maxD - minD), x = Math.cos(a) * d, z = Math.sin(a) * d, h = T.H(x, z);
        if (liq && h < liq.y + (margin == null ? 0.8 : margin)) continue;
        if (Math.abs(T.H(x + 1.5, z) - h) + Math.abs(T.H(x, z + 1.5) - h) > 1.6) continue;
        var ok = true; for (var q = 0; q < used.length; q++) if (Math.hypot(used[q][0] - x, used[q][1] - z) < 14) { ok = false; break; }
        if (!ok) continue; used.push([x, z]); return [x, h, z];
      }
      return null;
    }
    var used = [[rp.x, rp.z]], p, heroThing = false;
    for (i = 0; i < b.res.length; i++) { p = spot(26 + i * 4, 60 + i * 9); if (p) makeNode(pl, group, b, i, b.res[i], p[0], p[1], p[2], false); }
    for (i = 0; i < b.things.length; i++) {
      var th = b.things[i];
      if (th[1] === 'shore' && liq) {       // vid vätskans kant
        p = null; for (var a2 = 0; a2 < 80 && !p; a2++) { var ang = rnd() * 6.283, dd = 40 + rnd() * 80, xx = Math.cos(ang) * dd, zz = Math.sin(ang) * dd, hh = T.H(xx, zz); if (hh > liq.y + 0.1 && hh < liq.y + 0.7) p = [xx, hh, zz]; }
        if (!p) p = spot(40, 100);
      } else if ((th[1] === 'scope' || th[1] === 'console') && !heroThing) {     // första instrumentet står i blickfånget
        heroThing = true; var sxp = rp.x + hd[0] * 15 - hd[1] * 4.5, szp = rp.z + hd[1] * 15 + hd[0] * 4.5, shp = T.H(sxp, szp);
        if (liq && shp < liq.y + 0.8) p = spot(20, 30); else { p = [sxp, shp, szp]; used.push([sxp, szp]); }
      } else if (th[1] === 'scope' || th[1] === 'console') p = spot(20, 30);
      else p = spot(34 + i * 10, 70 + i * 14);
      if (p) makeThing(pl, group, b, lk, th, p[0], p[1], p[2]);
    }

    function spotToward(dir, d, spread) {
      for (var k = 0; k < 30; k++) {
        var a = Math.atan2(dir[1], dir[0]) + (rnd() - 0.5) * spread * 2, x = Math.cos(a) * d, z = Math.sin(a) * d, h = T.H(x, z);
        var ok = true; for (var q = 0; q < used.length; q++) if (Math.hypot(used[q][0] - x, used[q][1] - z) < 14) { ok = false; break; }
        if (ok) { used.push([x, z]); return [x, h, z]; }
      }
      return spot(50, 125);
    }
    // typens egna effekter
    var fx = HR.fx || {};
    if (b.type === 'icy' && fx.steamVent) {
      var ng = b.geysers || (b.exo ? 0 : 0);
      for (i = 0; i < ng; i++) {
        p = i < 3 ? spotToward(hd, 55 + i * 22, 0.55) : spot(50, 125); if (!p) continue;
        var mg = new THREE.ConeGeometry(2.4, 1.2, 10, 1, true); mg.translate(0, 0.5, 0); var mm = new THREE.Mesh(mg, mat('ice', { tint: lk.tint }, 0xddeeff)); mm.position.set(p[0], p[1], p[2]); group.add(mm);
        var v1 = fx.steamVent({ height: 26 + rnd() * 14, color: 0xeaf4ff, rate: 0.3 }); v1.object.position.set(p[0], p[1] + 0.6, p[2]); group.add(v1.object);
        var v2 = fx.steamVent({ height: 9, color: 0xffffff, rate: 0.7 }); v2.object.position.set(p[0], p[1] + 0.5, p[2]); group.add(v2.object);
      }
      if (b.geysers) for (i = 0; i < 4; i++) {       // stora plymer längre bort
        var ga = Math.atan2(hd[1], hd[0]) + (i - 1.5) * 0.42 + (rnd() - 0.5) * 0.2, gd = 300 + rnd() * 420, gx = Math.cos(ga) * gd, gz = Math.sin(ga) * gd;
        var v3 = fx.steamVent({ height: 200 + rnd() * 160, color: 0xdcecff, rate: 0.16 }); v3.object.position.set(gx, T.raw(gx, gz), gz); group.add(v3.object);
      }
    }
    if (lk.snow && fx.snow) { try { group.add(fx.snow(null, { count: HR.lowPower ? 250 : 600 }).object); } catch (e) {} }
    if (b.type === 'volcanic') {
      var l1 = new THREE.PointLight(0xff6a22, 1.5, 90, 1.4); l1.position.set(-10, liq.y + 4, 80); group.add(l1);
      var l2 = new THREE.PointLight(0xff5a18, 1.2, 80, 1.4); l2.position.set(70, liq.y + 4, 100); group.add(l2);
      if (fx.glow) { var vg = fx.glow({ color: 0xff5a1a, size: 420, opacity: 0.8 }); vg.position.set(VOLC[0], T.raw(VOLC[0], VOLC[1]) + 60, VOLC[1]); group.add(vg); }
      if (fx.steamVent) { var vs = fx.steamVent({ height: 520, color: 0x5a4038, rate: 0.1 }); vs.object.position.set(VOLC[0], T.raw(VOLC[0], VOLC[1]) + 20, VOLC[1]); group.add(vs.object); }
      if (fx.sparks) for (i = 0; i < 3; i++) { var ex = -60 + i * 60, ez = 80 + 22 * Math.sin(ex / 55); group.add(fx.sparks(new V3(ex, liq.y + 0.3, ez), { loop: true, count: 30, speed: 4.5, life: 2.2, color: 0xff7a2a }).object); }
    }
    if (b.type === 'desert' && !b.titan && fx.steamVent) {     // dammvirvlar i fjärran
      for (i = 0; i < 2; i++) { var da = rnd() * 6.283, dx = Math.cos(da) * 420, dzz = Math.sin(da) * 420; var dv = fx.steamVent({ height: 150, color: mixHex(lk.tint, 0xffffff, 0.3), rate: 0.22 }); dv.object.position.set(dx, T.raw(dx, dzz), dzz); group.add(dv.object); }
    }
    pl.groundAt = function (x, z) { var h = T.H(x, z); return liq && h < liq.y - liq.wade ? liq.y - liq.wade : h; };
  }

  // ---------- gasjätte: plattform i molntopparna ----------
  var PLAT_R = 44;
  function cloudDeck(lk, y, alpha, scale) {
    var m = new THREE.ShaderMaterial({
      fog: false, transparent: alpha < 1, depthWrite: alpha >= 1,
      uniforms: { uTime: uTime, uN: { value: getNoiseTex() }, uA: { value: new THREE.Color(lk.A) }, uB: { value: new THREE.Color(lk.B) }, uHor: { value: new THREE.Color(lk.hor) }, uSun: { value: new V3(lk.sunDir[0], lk.sunDir[1], lk.sunDir[2]) }, uSunC: { value: new THREE.Color(lk.sunColor) }, uAl: { value: alpha }, uS: { value: scale }, uFlash: { value: new THREE.Vector4(0, 0, 0, 0) } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'varying vec3 vW; uniform sampler2D uN; uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform vec3 uHor; uniform vec3 uSun; uniform vec3 uSunC; uniform float uAl; uniform float uS; uniform vec4 uFlash;\n' +
        'void main(){ vec3 v = cameraPosition - vW; float dist = length(v); vec2 p = vW.xz * uS; float t = uTime * 0.0016; vec2 q = p + vec2(t * 3.0, t);' +
        ' float w = texture2D(uN, q * 0.11 + vec2(0.0, t)).g; vec2 pp = vec2(q.x * 0.17 + w * 0.22, q.y * 0.46 + w * 0.1); float n = texture2D(uN, pp).r * 0.7 + texture2D(uN, pp * 3.7 - t).b * 0.3; float n2 = texture2D(uN, pp + uSun.xz * 0.02).r * 0.7 + 0.3 * 0.5;' +
        ' float billow = smoothstep(0.3, 0.7, n); float lit = clamp(0.7 + (n - n2) * 5.0, 0.2, 1.35); vec3 c = mix(uB, uA, billow) * lit; c += uSunC * pow(billow, 3.0) * 0.1;' +
        ' vec2 fd = vW.xz - uFlash.xy; c += vec3(0.75, 0.85, 1.4) * uFlash.w * exp(-dot(fd, fd) / 3.0e5) * (0.5 + billow);' +
        ' float fg = smoothstep(600.0, 21000.0, dist); c = mix(c, uHor, fg); float a = uAl >= 1.0 ? 1.0 : uAl * smoothstep(0.45, 0.72, n) * (1.0 - fg) * smoothstep(30.0, 260.0, dist);' +
        ' gl_FragColor = vec4(c, a); }'
    });
    var g = new THREE.CircleGeometry(27000, 40); g.rotateX(-Math.PI / 2);
    var mesh = new THREE.Mesh(g, m); mesh.position.y = y; mesh.frustumCulled = false; mesh.renderOrder = alpha < 1 ? 3 : 0; return mesh;
  }
  function buildGas(pl, group, b) {
    var lk = pl._look, rnd = U.rng('gas:' + b.id), i, fx = HR.fx || {};
    pl._nodes = []; pl._things = [];
    addSkyAndLight(pl, group, b, lk);
    var deck = cloudDeck(lk, -170, 1, 0.00042); group.add(deck); pl._deck = deck;
    group.add(cloudDeck(lk, -60, 0.55, 0.0011));
    if (b.ringArc) {
      var RR = 9000, rg = new THREE.Mesh(new THREE.RingGeometry(RR * 1.24, RR * 2.27, 160, 1), ringMat(RR * 1.24, RR * 2.27, 1.15));
      rg.position.set(0, -RR, 0); rg.rotation.set(Math.PI / 2 - 1.0, 0.5, 0, 'YXZ'); rg.frustumCulled = false; rg.renderOrder = 1; group.add(rg);
    }
    // molntorn i fjärran (en ritning): ger djup och skala ovanför molndäcket, mest åt det håll första vyn tittar
    try {
      var hd0 = lk.hero, puffs = [], ico = new THREE.IcosahedronGeometry(1, 3), ip = ico.attributes.position, nz = mkNoise(U.hash('cb' + b.id)), vv = new V3(), q;
      for (q = 0; q < ip.count; q++) { vv.fromBufferAttribute(ip, q); var kq = 0.78 + 0.4 * nz(vv.x * 2.1 + 5, vv.z * 2.1 + vv.y * 1.3); vv.multiplyScalar(kq); if (vv.y < -0.2) vv.y = -0.2 - (vv.y + 0.2) * 0.25; ip.setXYZ(q, vv.x, vv.y, vv.z); }
      ico.computeVertexNormals();
      for (i = 0; i < (qLevel() === 'low' ? 7 : 12); i++) {
        var ca = Math.atan2(hd0[1], hd0[0]) + (rnd() - 0.5) * (i < 6 ? 1.4 : 5.5), cd = 3600 + rnd() * 6500, cx = Math.cos(ca) * cd, cz = Math.sin(ca) * cd, ch = 500 + rnd() * 1300, cw = 260 + rnd() * 380;
        for (var pz2 = 0; pz2 < 9; pz2++) { var f = pz2 / 8, w2 = cw * (1 - f * 0.5) * (0.55 + rnd() * 0.5); puffs.push({ geometry: ico, position: [cx + (rnd() - 0.5) * cw * 1.1, -175 + f * ch, cz + (rnd() - 0.5) * cw * 1.1], scale: [w2, w2 * (0.7 + rnd() * 0.3), w2] }); }
        if (ch > 1300) puffs.push({ geometry: ico, position: [cx, -175 + ch * 1.04, cz], scale: [cw * 1.4, cw * 0.22, cw * 1.4] });      // städet på de högsta
      }
      var cbm = new THREE.MeshStandardMaterial({ color: mixHex(lk.A, 0xffffff, 0.25), roughness: 1, metalness: 0, emissive: new THREE.Color(lk.B).multiplyScalar(0.18) });
      var cbMesh = new THREE.Mesh(merge(puffs), cbm); cbMesh.frustumCulled = false; group.add(cbMesh);
    } catch (e) { fail('cumulus', e); }
    // däck
    var top = new THREE.CircleGeometry(PLAT_R, 64); top.rotateX(-Math.PI / 2); flatUV(top, 1);
    group.add(new THREE.Mesh(top, mat('deck', { tint: 0x3d444c }, 0x3d444c)));
    var side = new THREE.CylinderGeometry(PLAT_R, PLAT_R - 1.5, 1.6, 64, 1, true); side.translate(0, -0.8, 0);
    var keel = new THREE.CylinderGeometry(PLAT_R - 1.5, 7, 26, 32, 1, true); keel.translate(0, -14.6, 0);
    var hullParts = [{ geometry: side }, { geometry: keel }], metalParts = [], glowParts = [];
    var post = box(0.08, 1.1, 0.08), rail = new THREE.TorusGeometry(PLAT_R - 0.5, 0.045, 6, 96); rail.rotateX(Math.PI / 2);
    metalParts.push({ geometry: rail, position: [0, 1.1, 0] }, { geometry: rail, position: [0, 0.6, 0] });
    for (i = 0; i < 64; i++) { var pa = i / 64 * 6.283; metalParts.push({ geometry: post, position: [Math.cos(pa) * (PLAT_R - 0.5), 0.55, Math.sin(pa) * (PLAT_R - 0.5)] }); }
    var strip = new THREE.TorusGeometry(PLAT_R - 0.9, 0.05, 5, 96); strip.rotateX(Math.PI / 2); glowParts.push({ geometry: strip, position: [0, 0.06, 0] });
    var strip2 = new THREE.TorusGeometry(15, 0.05, 5, 64); strip2.rotateX(Math.PI / 2); glowParts.push({ geometry: strip2, position: [0, 0.05, 0] });
    // ballongpyloner
    var cable = new THREE.CylinderGeometry(0.05, 0.05, 46, 5), bal = new THREE.SphereGeometry(13, 24, 16), balParts = [];
    for (i = 0; i < 4; i++) {
      var ba = Math.PI / 4 + i * Math.PI / 2, bx = Math.cos(ba) * 37, bz = Math.sin(ba) * 37;
      hullParts.push({ geometry: box(2.2, 3.4, 2.2), position: [bx, 1.7, bz], rotation: [0, -ba, 0] });
      metalParts.push({ geometry: cable, position: [bx * 1.12, 26, bz * 1.12], rotation: [Math.sin(ba) * 0.19, 0, -Math.cos(ba) * 0.19] });
      balParts.push({ geometry: bal, position: [bx * 1.24, 60, bz * 1.24], scale: [1, 0.82, 1] });
      glowParts.push({ geometry: box(0.5, 0.12, 0.5), position: [bx, 3.46, bz] });
      pl.colliders.push([bx - 1.4, 0, bz - 1.4, bx + 1.4, 3.4, bz + 1.4]);
    }
    group.add(new THREE.Mesh(merge(hullParts), mat('hull', { tint: 0x858e96 }, 0x858e96)));
    group.add(new THREE.Mesh(merge(metalParts), mat('metal', { tint: 0x9aa2ab }, 0x9aa2ab)));
    group.add(new THREE.Mesh(merge(glowParts), emis(0xffb347, 1.3)));
    group.add(new THREE.Mesh(merge(balParts), mat('fabric', { tint: mixHex(0xd8d2c4, lk.hor, 0.3) }, 0xd8d2c4)));
    try { if (fx.asphaltPad) { var pad = fx.asphaltPad({ size: 24 }); pad.position.y = 0.02; group.add(pad); } } catch (e) {}
    var w1 = new THREE.PointLight(0xffc98a, 0.8, 40, 1.5); w1.position.set(0, 6, 22); group.add(w1);

    var hd = lk.hero, yaw = Math.atan2(hd[0], hd[1]) + 1.1, park = addParkedShip(group, { x: 0, y: 0.02, z: 0, yaw: yaw });
    pl.colliders.push.apply(pl.colliders, park.colliders); pl.interact.push.apply(pl.interact, park.interact);
    var rp = park.ramp; pl.spawns.ramp = { pos: [rp.x, 0.05, rp.z], yaw: Math.atan2(-hd[0], -hd[1]) }; pl.spawn = pl.spawns.ramp;
    var n = b.res.length, off = yaw + 0.9;
    for (i = 0; i < n; i++) { var na = off + i / n * 6.283, nr = 34 + (i % 2) * 5; makeNode(pl, group, b, i, b.res[i], Math.cos(na) * nr, 0, Math.sin(na) * nr, true); }
    for (i = 0; i < b.things.length; i++) { var ta = off + 0.52 + i / b.things.length * 6.283; makeThing(pl, group, b, lk, b.things[i], Math.cos(ta) * 40.5, 0, Math.sin(ta) * 40.5); }
    if (fx.steamVent) { var sv = fx.steamVent({ height: 14, color: mixHex(lk.A, 0xffffff, 0.4), rate: 0.25 }); sv.object.position.set(-20, 0, -30); group.add(sv.object); }
    pl.groundAt = function (x, z) { return x * x + z * z < PLAT_R * PLAT_R ? 0 : null; };
    void rnd;
  }

  // ============================================================================================
  //  Platsobjekt
  // ============================================================================================
  var _g = new V3();
  // Medan man står på en yta: hemisfärljuset får himlens färg (Mars varmt, Titan orange, isar kallt), och rymdens
  // stjärnlager (sky.js) göms – kupan ritar sin egen himmel, och genom en dagsljusatmosfär syns inga stjärnor.
  var _envSave = null, _skyHid = null;
  function envEnter(hemi) {
    try {
      var h = HR.hemiLight; if (h && hemi && h.color && h.groundColor) { if (!_envSave) _envSave = [h.color.getHex(), h.groundColor.getHex()]; h.color.setHex(hemi[0]); h.groundColor.setHex(hemi[1]); }
      var sk = HR.scene && HR.scene.getObjectByName && HR.scene.getObjectByName('sky'); if (sk && sk.visible) { sk.visible = false; _skyHid = sk; }
    } catch (e) {}
  }
  function envExit() {
    try {
      var h = HR.hemiLight; if (h && _envSave) { h.color.setHex(_envSave[0]); h.groundColor.setHex(_envSave[1]); } _envSave = null;
      if (_skyHid) { _skyHid.visible = true; _skyHid = null; }
    } catch (e) {}
  }
  HR.landingEnv = { enter: envEnter, exit: envExit };
  function makePlace(b) {
    var lk = lookFor(b), gas = !!lk.gas;
    var pl = {
      id: 'surface:' + b.id, name: (b.name || b.id) + ' – ' + b.label, attached: false, space: false, sun: 0, ambient: lk.ambient, airy: lk.airy,
      tags: ['surface', TYPE_TAG[b.type] || 'rocky', b.id].concat(b.exo ? ['exoplanet'] : []),
      gravity: b.g, killY: gas ? -40 : -200, spawn: { pos: [0, 0, 16], yaw: 0 }, spawns: { ramp: { pos: [0, 0, 16], yaw: 0 } },
      bounds: gas ? { minX: -PLAT_R, maxX: PLAT_R, minZ: -PLAT_R, maxZ: PLAT_R } : { minX: -146, maxX: 146, minZ: -146, maxZ: 146 },
      colliders: [], interact: [], _look: lk, _body: b, _t: 0, _warnT: 0, _hintT: 0,
      build: function (group) { if (gas) buildGas(pl, group, b); else buildSurface(pl, group, b); },
      onEnter: function () {
        var s = siteById[pl.id];
        if (s && (!L.current || L.current.siteId !== s.id)) setCurrent(s, HR.world.get(s.body));
        try { if (lk.fog && HR.fx && HR.fx.setFog) HR.fx.setFog(lk.fog[0], lk.fog[1], lk.fog[2]); else if (HR.fx && HR.fx.clearFog) HR.fx.clearFog(); } catch (e) {}
        syncTargets(pl); envEnter(lk.hemi);
        var it = pl.interact[0]; if (it && it.id === 'ship-ramp') it.label = HR.places.get('ship') ? 'Gå ombord' : 'Gå ombord och lyft';
        try { HR.discover('surface:' + b.id, { title: 'Landning: ' + (b.name || b.id), text: b.arrive, kind: 'surface', real: b.real, points: 80 }); } catch (e) {}
        say(b.arrive, { tone: b.real === false ? 'alien' : 'science', key: 'landing:arrive:' + b.id, ms: 9000 });
      },
      onExit: function () { envExit(); },
      update: function (dt, t) { updatePlace(pl, b, lk, gas, dt, t); }
    };
    return pl;
  }
  function updatePlace(pl, b, lk, gas, dt, t) {
    var W = HR.walk, pos = W.pos, r = Math.hypot(pos.x, pos.z), i, nd;
    uTime.value = t;
    if (gas) {
      var lim = PLAT_R - 0.95;
      if (r > lim) { pos.x *= lim / r; pos.z *= lim / r; }
      var dk = pl._deck; if (dk) {
        var f = dk.material.uniforms.uFlash.value; f.w *= Math.exp(-7 * dt);
        if (Math.random() < dt * 0.35) { var a = Math.random() * 6.283, d = 600 + Math.random() * 5000; f.x = Math.cos(a) * d; f.y = Math.sin(a) * d; f.w = 1.5 + Math.random() * 1.5; }
      }
    } else {
      var T = pl._T, SOFT = 126;
      if (r > SOFT) {      // mjuk gräns: skjut tillbaka och vrid mot skeppet
        var over = r - SOFT, k = Math.min(over * 1.3, 12) * dt / r;
        pos.x -= pos.x * k; pos.z -= pos.z * k;
        var want = Math.atan2(pos.x, pos.z), dy = want - W.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); W.yaw += dy * Math.min(1, dt * (0.6 + over * 0.25));
        if (t - pl._warnT > 25) { pl._warnT = t; say('Längre bort tappar jag kontakten med skeppet. Jag vänder dig tillbaka.', { tone: 'warn', key: 'landing:edge', cooldown: 25 }); }
      }
      var liq = lk.liquid;
      if (liq && T) {
        var h = T.H(pos.x, pos.z), lim2 = liq.y - liq.wade + 0.04;
        if (h < lim2) {
          _g.set(T.H(pos.x + 1.2, pos.z) - T.H(pos.x - 1.2, pos.z), 0, T.H(pos.x, pos.z + 1.2) - T.H(pos.x, pos.z - 1.2));
          var gl = _g.length(); if (gl > 1e-4) { pos.x += _g.x / gl * 9.5 * dt; pos.z += _g.z / gl * 9.5 * dt; }
          if (t - pl._warnT > 20) { pl._warnT = t; say(liq.lava ? 'Lavan är över tusen grader. Jag håller dig på avstånd.' : b.titan ? 'Metanet är minus 180 grader och bär dig sämre än vatten. Stanna vid kanten.' : 'Här blir det för djupt för dräkten. Håll dig på grunt vatten.', { tone: 'warn', key: 'landing:liquid:' + b.id, cooldown: 30 }); }
        }
      }
    }
    pl._t += dt;
    if (pl._t > 0.5) {
      var step = pl._t; pl._t = 0;
      if (HR.tools && HR.tools.addTarget && pl._nodes.length && !pl._nodes[0].target) syncTargets(pl);
      var nearNode = false;
      for (i = 0; i < pl._nodes.length; i++) {
        nd = pl._nodes[i];
        if (nd.left <= 0) { nd.regrow -= step; if (nd.regrow <= 0) { nd.left = nd.max; nd.mesh.visible = true; nd.mesh.scale.setScalar(nd.base); } }
        else if (!nearNode && Math.abs(nd.x - pos.x) < 7 && Math.abs(nd.z - pos.z) < 7) nearNode = true;
      }
      if (nearNode && !pl._hinted) {
        pl._hinted = true;
        say(gas ? 'Gasfällorna längs kanten samlar helium-3 och deuterium ur molnen. Gå fram och töm dem.' : laserReady() ? 'De lysande kristallerna är malm. Rikta gruvlasern mot dem och håll in ANVÄND.' : 'De lysande kristallerna är malm. Gå fram och bryt för hand, eller använd gruvlasern om du har den.', { tone: 'info', key: 'landing:minehint' + (gas ? ':gas' : ''), cooldown: 600 });
      }
    }
    for (i = 0; i < pl._things.length; i++) { var g = pl._things[i].glint; if (g && g.visible) g.position.y = pl._things[i].y0 + Math.sin(t * 2 + i * 1.7) * 0.12; }
  }

  // ============================================================================================
  //  Modul
  // ============================================================================================
  HR.register({
    id: 'landing',
    init: function () {
      ensureVeil();
      var table = buildBodyTable(), id;
      for (id in table) {
        (function (b) {
          var ent = HR.world.get('planet:' + b.id);
          if (!b.name) b.name = ent ? ent.name : cap(b.id);
          var pl = HR.places.register(makePlace(b)); if (!pl) return;
          HR.sites.register({ id: pl.id, body: 'planet:' + b.id, label: b.label, placeId: pl.id, spawn: 'ramp', hint: b.hint, wild: true, available: function () { return true; } });
        })(table[id]);
      }
      HR.actions.add({
        id: 'landing:land', priority: 60,
        label: function () { var n = L.nearest(); if (!n) return 'Landa'; var one = n.sites.length === 1 && HR.sites.forBody(n.body.id).length === 1; return ((one && n.sites[0].verb) || 'Landa på') + ' ' + n.body.name; },
        test: function () { return !seq && HR.state.mode === 'flight' && !L.current && !!L.nearest(); },
        run: landAction
      });
      // någon annan lämnade gå-läget medan vi stod landade: räkna det som en start
      HR.bus.on('mode', function (e) { if (e.mode === 'flight') envExit(); if (e.mode === 'flight' && L.current && !seq) depart(); });
      HR.bus.on('place:enter', function (e) {
        var p = e.place; if (!p || !L.current) return;
        if (p.id !== 'ship' && p.id !== L.current.placeId && !p.attached) { var s = null; for (var i = 0; i < sites.length; i++) if (sites[i].placeId === p.id) s = sites[i]; if (s) setCurrent(s, HR.world.get(s.body)); }
      });
    },
    update: function (dt, t) {
      if (seq) { try { updateSeq(dt); } catch (e) { fail('seq', e); seq = null; L.busy = false; HR.state.control = true; hideVeil(); } }
    }
  });
})();
