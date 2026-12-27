/* Hyperrealm — mouselook.js (modul-id 'mouselook')
   Dator: ett klick fångar musen och sedan tittar/siktar man genom att bara röra den. Esc eller Tab släpper.
   Musen släpps av sig själv när något behöver en pekare (meny, fönster, samtal, Ronnys val, rymdfisket)
   och tas tillbaka när det stängs. Om webbläsaren vägrar fånga musen (t.ex. i en inbäddad ram) räcker det
   att röra musen över bilden, och vid kanten fortsätter man att vrida sig.
   API: HR.mouselook = { locked(), active(), enabled(), set(on), sens() } */
(function () {
  'use strict';
  var HR = window.HR; if (!HR) return;
  var cv = null, on = true, sens = 1, denied = false, wasNeed = true, userFreed = false, hint = null, hintKey = '', edge = { x: 0, y: 0 }, over = false, lastReq = 0;
  var SENS = [0.6, 1, 1.5, 2.2], SENS_NAME = ['Låg', 'Normal', 'Hög', 'Mycket hög'];
  function usable() { return on && !HR.isTouch && !(HR.xr && HR.xr.active && HR.xr.active()); }
  function locked() { return !!cv && document.pointerLockElement === cv; }
  function needCursor() {
    var S = HR.state, b = document.body.classList;
    if (!S.started || S.modal || S.paused || !S.control) return true;
    if (b.contains('panel-open') || b.contains('helpmode') || b.contains('settings-menu') || b.contains('settings-photo') || b.contains('dialog-open')) return true;
    if (HR.dialog && HR.dialog.isOpen && HR.dialog.isOpen()) return true;
    if (document.querySelector('.ronnyeva-choice.on')) return true;
    var rv = HR.ronnyeva && HR.ronnyeva.state ? HR.ronnyeva.state() : null, ph = rv && rv.phase;
    return ph === 'aim' || ph === 'cast' || ph === 'reel';
  }
  function request() {
    if (!usable() || locked() || !cv.requestPointerLock) return;
    lastReq = performance.now();
    try { var p = cv.requestPointerLock(); if (p && p.catch) p.catch(function (e) { if (e && e.name !== 'NotAllowedError' && e.name !== 'SecurityError') return; if (e.name === 'SecurityError' && /exited/i.test(e.message || '')) return; denied = true; }); } catch (e) { denied = true; }
  }
  function release() { if (locked()) { try { document.exitPointerLock(); } catch (e) {} } }
  function feed(dx, dy) {
    if (!HR.addLook) return;
    var k = 0.0022 * sens * ((HR.camera ? HR.camera.fov : 65) / 65);
    HR.addLook(U(dx) * k, U(dy) * k);
  }
  function U(v) { return Math.max(-250, Math.min(250, v || 0)); }   // vissa webbläsare skickar enstaka jättehopp
  function setHint(text) {
    if (text === hintKey) return; hintKey = text;
    if (!hint) { hint = document.createElement('div'); hint.className = 'ml-hint'; document.body.appendChild(hint); }
    hint.textContent = text; hint.classList.toggle('on', !!text);
  }
  function set(v) { on = !!v; HR.save.set('mouselook', on); if (!on) release(); userFreed = false; }
  function init() {
    cv = HR.canvas || document.getElementById('gl'); if (!cv) return;
    on = HR.save.get('mouselook', true) !== false; sens = +HR.save.get('mouselook.sens', 1) || 1;
    var st = document.createElement('style');
    st.textContent = '.ml-hint{position:fixed;left:50%;top:calc(50% + 34px);transform:translateX(-50%);z-index:6;pointer-events:none;font:600 11px/1.3 var(--f-mono);color:var(--text);background:rgba(4,6,12,.6);border:1px solid var(--line);border-radius:999px;padding:5px 12px;opacity:0;transition:opacity .3s;white-space:nowrap}.ml-hint.on{opacity:.9}';
    document.head.appendChild(st);
    // Första klicket fångar bara musen: det ska varken skjuta eller välja något.
    window.addEventListener('pointerdown', function (e) {
      if (e.target !== cv || e.pointerType !== 'mouse' || e.button !== 0 || !usable() || denied || locked() || needCursor()) return;
      userFreed = false; request(); e.stopImmediatePropagation(); e.preventDefault();
    }, true);
    document.addEventListener('mousemove', function (e) {
      if (!usable() || needCursor()) return;
      if (locked()) { feed(e.movementX, e.movementY); return; }
      if (denied && !userFreed && e.target === cv && !e.buttons) {
        over = true; feed(e.movementX, e.movementY);
        var w = window.innerWidth, h = window.innerHeight, m = 0.07;
        edge.x = e.clientX < w * m ? -1 : e.clientX > w * (1 - m) ? 1 : 0; edge.y = e.clientY < h * m ? -1 : e.clientY > h * (1 - m) ? 1 : 0;
      } else { over = false; edge.x = edge.y = 0; }
    });
    document.addEventListener('mouseleave', function () { over = false; edge.x = edge.y = 0; });
    document.addEventListener('pointerlockerror', function () { if (performance.now() - lastReq < 1500 && !document.pointerLockElement) denied = true; });
    document.addEventListener('pointerlockchange', function () {
      // släppt medan inget fönster behöver pekaren = spelaren tryckte Esc: vänta på ett nytt klick
      if (!locked() && !needCursor()) userFreed = true;
    });
    window.addEventListener('keydown', function (e) {
      if (e.code !== 'Tab' || !usable() || needCursor()) return;
      e.preventDefault(); if (e.repeat) return;
      if (locked()) { userFreed = true; release(); } else { userFreed = false; request(); }
    });
    HR.bus.on('xr:start', release);
  }
  function update(dt) {
    if (!cv) return;
    var need = needCursor(), use = usable();
    if (need) { if (locked()) release(); edge.x = edge.y = 0; }
    else if (wasNeed && use && !denied && !userFreed && HR.state.started) request();
    wasNeed = need;
    if (denied && use && !need && over && (edge.x || edge.y)) feed(edge.x * 700 * dt, edge.y * 500 * dt);
    setHint(!use || need || locked() || !HR.state.started ? '' : denied ? '' : 'Klicka för att styra med musen');
  }
  HR.mouselook = { locked: locked, active: function () { return usable() && (locked() || denied); }, enabled: function () { return on; }, set: set, sens: function () { return sens; } };
  HR.register({ id: 'mouselook', init: function () {
    init();
    function addMenu() {
      if (!HR.menu || !HR.menu.add) return;
      HR.menu.add({ id: 'mouselook', label: 'Musstyrning av/på', icon: '✛', help: 'Titta och sikta genom att bara röra musen. Klicka i bilden för att fånga musen, Esc eller Tab släpper.', onClick: function () { set(!on); HR.ui.toast('Musstyrning ' + (on ? 'på' : 'av'), 'ok'); } });
      HR.menu.add({ id: 'mousesens', label: 'Muskänslighet', icon: '↔', help: 'Byt mellan låg, normal, hög och mycket hög.', onClick: function () { var i = (SENS.indexOf(sens) + 1) % SENS.length; sens = SENS[i]; HR.save.set('mouselook.sens', sens); HR.ui.toast('Muskänslighet: ' + SENS_NAME[i], 'ok'); } });
    }
    if (!HR.isTouch) HR.bus.on('ready', addMenu);
  }, update: update });
})();
