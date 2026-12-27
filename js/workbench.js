/* Hyperrealm — workbench.js (modul-id 'workbench'): verktygsbänken i skeppets verkstad.
   Bygg verktyg du saknar och uppgradera dem du har (tre nivåer). HR.workbench.open() */
(function () {
  'use strict';
  var HR = window.HR; if (!HR) return;
  var modal = null;
  var CSS = '.wb-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px}' +
    '.wb-card{border:1px solid var(--line);border-radius:14px;padding:12px;background:linear-gradient(180deg,rgba(127,214,255,.07),rgba(255,255,255,.015));display:flex;flex-direction:column;gap:8px}' +
    '.wb-head{display:flex;align-items:center;gap:10px}.wb-ico{width:42px;height:42px;padding:7px;box-sizing:border-box;border-radius:11px;border:1px solid rgba(127,214,255,.4);color:var(--cold)}.wb-ico svg{width:100%;height:100%}' +
    '.wb-head h3{margin:0;font:700 14px/1.2 var(--f-display);letter-spacing:.04em}.wb-head small{color:var(--dim);font:600 11px/1.2 var(--f-mono)}' +
    '.wb-pips{display:flex;gap:4px}.wb-pips u{flex:1;height:5px;border-radius:3px;background:rgba(233,230,220,.15)}.wb-pips u.f{background:var(--cold)}' +
    '.wb-line{font-size:12.5px;line-height:1.35}.wb-line b{color:var(--signal)}' +
    '.wb-cost{display:flex;flex-wrap:wrap;gap:4px}.wb-cost span{font:600 11px/1 var(--f-mono);padding:4px 7px;border-radius:999px;border:1px solid var(--line)}.wb-cost span.no{border-color:var(--warn);color:var(--warn)}' +
    '.wb-card button{margin-top:auto;min-height:40px}.wb-card button[disabled]{opacity:.4;cursor:default}.wb-foot{margin-top:12px;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center;color:var(--dim);font-size:12px}';
  function resName(r) { try { return HR.inv.name(r) || r; } catch (e) { return r; } }
  function costRow(cost) {
    var el = HR.ui.el, out = [];
    for (var r in cost) { var have = Math.floor(+HR.inv.count(r) || 0); out.push(el('span', { class: have < cost[r] ? 'no' : '', text: resName(r) + ' ' + Math.min(have, cost[r]) + '/' + cost[r] })); }
    return el('div', { class: 'wb-cost' }, out);
  }
  function button(text, enabled, fn) {
    var b = HR.ui.el('button', { class: 'btn' + (enabled ? ' pri' : ''), type: 'button', text: text });
    if (!enabled) b.disabled = true; else b.addEventListener('click', fn);
    return b;
  }
  function card(id) {
    var el = HR.ui.el, T = HR.tools, owned = !!(HR.inv && HR.inv.hasItem(id)), s = T.upgradeInfo(id), kids = [];
    var ico = el('span', { class: 'wb-ico', html: T.icon(id) });
    kids.push(el('div', { class: 'wb-head' }, [ico, el('div', null, [el('h3', { text: T.names(id) }), el('small', { text: !owned ? 'Inte byggd' : s ? 'Nivå ' + s.level + ' av ' + s.max : 'Byggd' })])]));
    if (s) kids.push(el('div', { class: 'wb-pips', html: [1, 2, 3].map(function (n) { return '<u class="' + (n <= s.level ? 'f' : '') + '"></u>'; }).join('') }));
    if (!owned) {
      var bp = HR.build.get(id), a = HR.build.available(id) || { ok: false }, job = (HR.build.jobs() || []).some(function (j) { return j.id === id; });
      if (bp && bp.desc) kids.push(el('div', { class: 'wb-line', text: bp.desc }));
      if (bp && bp.cost) kids.push(costRow(bp.cost));
      if (!a.ok && a.missingReq && a.missingReq.length) kids.push(el('div', { class: 'wb-line', text: a.missingReq.join(', ') }));
      kids.push(button(job ? 'Byggs …' : 'Bygg', !job && a.ok, function () { var r = HR.build.make(id); if (!r.ok) HR.ui.toast(r.reason || 'Det går inte att bygga än.', 'warn'); render(); }));
    } else if (s) {
      kids.push(el('div', { class: 'wb-line', text: 'Nu: ' + s.now }));
      if (s.cost) {
        kids.push(el('div', { class: 'wb-line' }, [el('b', { text: 'Nästa: ' }), s.next]));
        kids.push(costRow(s.cost));
        kids.push(button('Uppgradera', s.ok, function () { if (T.upgrade(id)) HR.ui.toast(T.names(id) + ' är nu nivå ' + T.level(id), 'ok'); render(); }));
      } else kids.push(button('Fullt uppgraderad', false));
    } else kids.push(el('div', { class: 'wb-line', text: 'Fungerar alltid när du har den.' }));
    return el('div', { class: 'wb-card' }, kids);
  }
  function render() {
    if (!modal) return;
    var el = HR.ui.el, body = modal.body, sc = body.scrollTop; body.innerHTML = '';
    body.appendChild(el('div', { class: 'wb-grid' }, HR.tools.order.map(card)));
    var more = el('button', { class: 'btn', type: 'button', text: 'Drönare, moduler och skepp' });
    more.addEventListener('click', function () { var m = modal; modal = null; if (m) m.close(); HR.build.open(); });
    body.appendChild(el('div', { class: 'wb-foot' }, [el('span', { text: 'Råvaror får du genom att bryta malm med gruvlasern och från uppdrag.' }), more]));
    body.scrollTop = sc;
  }
  function open() {
    if (!HR.tools || !HR.inv || !HR.build) return false;
    modal = HR.ui.modal({ title: 'Verktygsbänken', wide: true, build: function () {}, onClose: function () { modal = null; } });
    render(); return true;
  }
  // ---- väggen ovanför bänken: skylt och spelarens egna verktyg
  var rack = null, rackKey = '', rackT = 0, sign = null;
  var SPOTS = { gruvlaser: [1.95, -7.7], skanner: [1.95, -6.65], fabrikatorn: [1.45, -7.15], plasmaklinga: [1.45, -6.4] };
  function makeSign() {
    var T = HR.THREE, c = document.createElement('canvas'); c.width = 512; c.height = 96;
    var g = c.getContext('2d'); g.fillStyle = '#0a1220'; g.fillRect(0, 0, 512, 96); g.strokeStyle = '#6fe6ff'; g.lineWidth = 5; g.strokeRect(5, 5, 502, 86);
    g.fillStyle = '#bdf4ff'; g.font = '700 46px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('VERKTYGSBÄNK', 256, 50);
    var m = new T.Mesh(new T.PlaneGeometry(1.5, 0.28), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), toneMapped: false }));
    m.position.set(5.82, 2.4, -7.2); m.rotation.y = -Math.PI / 2; return m;
  }
  function updateRack(dt) {
    rackT -= dt; if (rackT > 0) return; rackT = 0.7;
    var p = HR.places && HR.places.get('ship'); if (!p || !p.group || !HR.tools || !HR.tools.displayModel) return;
    var T = HR.THREE, have = Object.keys(SPOTS).filter(function (id) { return HR.inv && HR.inv.hasItem(id); });
    var key = have.map(function (id) { return id + HR.tools.level(id); }).join(',');
    if (rack && rack.parent === p.group && key === rackKey) return;
    if (rack && rack.parent) rack.parent.remove(rack);
    rack = new T.Group(); rack.name = 'ship:toolrack'; rackKey = key;
    if (!sign) sign = makeSign(); rack.add(sign);
    var pipOn = new T.MeshBasicMaterial({ color: 0x6fe6ff }), pipOff = new T.MeshBasicMaterial({ color: 0x26303f }), pip = new T.BoxGeometry(0.012, 0.025, 0.07);
    have.forEach(function (id) {
      var m = HR.tools.displayModel(id); if (!m) return;
      var box = new T.Box3().setFromObject(m), size = box.getSize(new T.Vector3()), mid = box.getCenter(new T.Vector3());
      var k = 0.55 / Math.max(size.x, size.y, size.z, 0.01), holder = new T.Group();
      m.position.copy(mid).multiplyScalar(-1); holder.add(m); holder.scale.setScalar(k);
      holder.position.set(5.74, SPOTS[id][0], SPOTS[id][1]); rack.add(holder);
      for (var i = 0; i < 3; i++) { var d = new T.Mesh(pip, i < HR.tools.level(id) ? pipOn : pipOff); d.position.set(5.84, SPOTS[id][0] - 0.21, SPOTS[id][1] - 0.09 + i * 0.09); rack.add(d); }
    });
    p.group.add(rack);
  }
  HR.workbench = { open: open, isOpen: function () { return !!modal; } };
  HR.register({ id: 'workbench', init: function () {
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    HR.bus.on('build:made', function () { if (modal) render(); });
    HR.bus.on('tool:upgrade', function () { rackT = 0; });
  }, update: function (dt) { if (HR.state.mode === 'walk') updateRack(dt); } });
})();
