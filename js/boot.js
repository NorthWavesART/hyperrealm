/* Sist av allt: starta motorn när alla moduler har registrerat sig. */
(function () {
  'use strict';
  if (!window.THREE) {
    var lead = document.querySelector('.startcard .lead');
    if (lead) lead.textContent = '3D-biblioteket kunde inte laddas. Kontrollera uppkopplingen och ladda om sidan.';
    var b = document.getElementById('startBtn'); if (b) b.disabled = true;
    return;
  }
  var HR = window.HR;
  HR.boot();
  // Galaxkärnor som ligger exakt på sitt svarta hål: låt hålet äga markören.
  [['deep:milky-way-centre', 'bh:sagittarius-a-star'], ['deep:m87-virgo-a', 'bh:m87-star']].forEach(function (p) {
    var d = HR.world.get(p[0]), b = HR.world.get(p[1]);
    if (d && b) { d.marker = false; d.pickable = false; }
  });
})();
// Klangen (energivarelsen) väntar på att spelaren håller vätelinjen, 1420,4 MHz.
(function () {
  var HR = window.HR; if (!HR || !HR.bus || !HR.flags) return;
  var held = 0;
  HR.register({ id: 'glue', update: function (dt) {
    if (HR.flags.get('energy-tuned') || !(HR.flags.get('q-energy-ton') || HR.flags.get('met-energy'))) { held = 0; return; }
    var f = HR.state && HR.state.freq;
    if (f && Math.abs(f - 1.4204058e9) < 2.5e6) { held += dt; if (held > 3) { HR.flags.set('energy-tuned', true); HR.say('Du håller vätelinjen. Klangen svarar: tonen ligger stilla nu.', { tone: 'science' }); } }
    else held = 0;
  } });
})();
