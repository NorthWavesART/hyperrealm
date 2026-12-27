/* Hyperrealm — ship.js  (modul-id 'ship')
   Insidan av spelarens fraktare "Lyssnaren" som plats 'ship' (attached, space:false) + cockpitramen
   som syns i flygläge + flygknappen "Res dig ur stolen".

   PLAN (lokala meter, +Y upp, nosen mot −Z, golv y = 0, ca 30 m lång):
     cockpit   x −2,5..2,5   z −15..−10      korridor  x −1..1      z −9,6..−3,6
     hytt      x −5,4..−1,4  z −8,85..−4,35  verkstad  x 1,4..5,9   z −8,85..−4,35
     mäss      x −3,5..3,5   z −3,2..3,2     lastrum   x −4,5..4,5  z 3,6..11,6
     luftsluss x −1,5..1,5   z 12..14,8      brigg     x 2,7..4,7   z −12,1..−9,3 (styrbord bakom cockpit, runda 5)
     Systemkonsolen står mot cockpits bakvägg (x 1..2,45, z −10,6..−10). Cockpits östvägg har en glasad
     skjutdörr (z −12,05..−11,05) och ett fönster (z −10,9..−10,15, y 1,3..2) in i briggen; matlucka under fönstret.
   SPAWNS  'seat' (förval, bakom pilotstolen, tittar ut genom rutan), 'airlock' (i slussen, tittar inåt).
   INTERACT-ID  seat, radio-console, corridor-door, holotable, workbench, bunk, airlock-inner
                (+ airlock-outer: samma sak som airlock-inner, sitter på ytterluckan; + ship-lights, alarm-test,
                galley, window-seat, brig).
   API  HR.ship = { sit(), standUp(), crewSpots{tove,idris,nit,ada:{x,y,z,yaw}}, points{<interact-id>:{x,y,z}},
                    stand{<interact-id>:{x,y,z,yaw}} (golvpunkt framför saken), rooms{<id>:{name,minX,maxX,minZ,maxZ}},
                    roomAt(x,z) -> rum-id|null, room (aktuellt rum-id), frame(bool) (cockpitram av/på),
                    brig{x,y,z,yaw,door(open?)->bool,bounds{minX,maxX,minZ,maxZ}} (musikerns plats i briggen),
                    refreshCargo(), zoneAt(pos) -> 'Cockpit'|'Korridor'|'Hytt'|'Verkstad'|'Mäss'|'Lastrum'|'Luftsluss'|null
                    (pos = {x,z} eller Vector3, platslokalt), day() -> skeppsdag, sleep(), lights(on?) -> bool, alarmTest() }
   OMBONAT (runda 3)  personliga saker i hytten (mugg, böcker, foto, affisch, lappar, filt, gosedjur, matta),
                pentry med gryta som ångar, odling under rosa växtljus i mässen, lappar/dekaler (EN atlas, 1 ritanrop),
                fönsterplats vid styrbords ruta ('window-seat'), flimrande lysrör i korridoren, brytare
                ('ship-lights' släck/tänd, 'alarm-test' larmtest), kaffe ('galley'), kojen sover en natt (tonar ut,
                "Dag N · 07:00", ADA:s morgonrad, sparar 'ship.day'), lådor faller på plats i lastrummet när HR.inv växer.
        yaw som i spawn: 0 = tittar mot −Z.
   HÄNDELSER  'ship:room' {room, prev}   'ship:rest' {}   'ship:mail' {id}   'ship:door' {id, open}   'ship:brig' {open}
   SPARAT  'ship.mail' (lästa brev)  'ship.frame' (ram av/på)  'ship.rests'  'ship.stands' (antal gånger spelaren rest sig;
           tipset "Res dig ur stolen" längst ner i flygläge visas tills det är 3)
   Sätter HR.build.atWorkbench = true medan spelaren står inom 2,5 m från byggbänken.           */
(function () {
  'use strict';
  var HR = window.HR, THREE = HR.THREE, U = HR.util;
  var PI = Math.PI, TAU = PI * 2;

  // ------------------------------------------------------------------ plan och fasta punkter
  var ROOMS = {
    cockpit:  { name: 'Cockpit',   c: [0, -12.5],   w: 5,   d: 5,   h: 2.7 },
    corridor: { name: 'Korridor',  c: [0, -6.6],    w: 2,   d: 6,   h: 2.5 },
    quarters: { name: 'Hytt',      c: [-3.4, -6.6], w: 4,   d: 4.5, h: 2.5 },
    workshop: { name: 'Verkstad',  c: [3.65, -6.6], w: 4.5, d: 4.5, h: 2.7 },
    common:   { name: 'Mäss',      c: [0, 0],       w: 7,   d: 6.4, h: 2.9 },
    cargo:    { name: 'Lastrum',   c: [0, 7.6],     w: 9,   d: 8,   h: 3.6 },
    airlock:  { name: 'Luftsluss', c: [0, 13.4],    w: 3,   d: 2.8, h: 2.5 }
  };
  var DOORS = {
    cockpit:  [{ wall: 's', x: 0, w: 1.2, h: 2.1 }, { wall: 'n', x: 0, w: 4.2, h: 2.3 }, { wall: 'e', x: -0.9, w: 2.4, h: 2.3 }, { wall: 'w', x: -0.9, w: 2.4, h: 2.3 },
               { wall: 'e', x: 0.95, w: 1.0, h: 2.1 }, { wall: 'e', x: 1.975, w: 0.75, h: 2.0 }],      // briggens skjutdörr + fönster
    corridor: [{ wall: 'n', x: 0, w: 1.2, h: 2.1 }, { wall: 's', x: 0, w: 1.2, h: 2.1 }, { wall: 'w', x: 0, w: 1.2, h: 2.1 }, { wall: 'e', x: 0, w: 1.2, h: 2.1 }],
    quarters: [{ wall: 'e', x: 0, w: 1.2, h: 2.1 }],
    workshop: [{ wall: 'w', x: 0, w: 1.2, h: 2.1 }],
    common:   [{ wall: 'n', x: 0, w: 1.2, h: 2.1 }, { wall: 's', x: 0, w: 1.2, h: 2.1 }],
    cargo:    [{ wall: 'n', x: 0, w: 1.2, h: 2.1 }, { wall: 's', x: 0, w: 1.2, h: 2.1 }],
    airlock:  [{ wall: 'n', x: 0, w: 1.2, h: 2.1 }]
  };
  var rooms = {};
  Object.keys(ROOMS).forEach(function (k) { var r = ROOMS[k]; rooms[k] = { name: r.name, minX: r.c[0] - r.w / 2, maxX: r.c[0] + r.w / 2, minZ: r.c[1] - r.d / 2, maxZ: r.c[1] + r.d / 2, h: r.h }; });
  var BRIG = { x: 3.35, y: 0, z: -10.75, yaw: 1.3, bounds: { minX: 2.7, maxX: 4.7, minZ: -12.1, maxZ: -9.3 } };
  rooms.brig = { name: 'Brigg', minX: 2.7, maxX: 4.7, minZ: -12.1, maxZ: -9.3, h: 2.5 };
  function roomAt(x, z) {
    for (var k in rooms) { var r = rooms[k]; if (x >= r.minX - 0.2 && x <= r.maxX + 0.2 && z >= r.minZ - 0.2 && z <= r.maxZ + 0.2) return k; }
    return null;
  }
  var POINTS = {
    'seat': { x: 0, y: 0.9, z: -13.1 }, 'radio-console': { x: -2.05, y: 1.2, z: -11.15 }, 'corridor-door': { x: 0, y: 1.2, z: -9.8 },
    'holotable': { x: 0, y: 1.0, z: 0 }, 'workbench': { x: 5.0, y: 1.0, z: -6.6 }, 'bunk': { x: -4.7, y: 0.8, z: -7.6 },
    'airlock-inner': { x: 0, y: 1.2, z: 11.8 }, 'airlock-outer': { x: 0, y: 1.2, z: 14.7 }, 'brig': { x: 2.55, y: 1.3, z: -11.55 }
  };
  var STAND = {
    'seat': { x: 0.85, y: 0, z: -12.9, yaw: 0.12 }, 'radio-console': { x: -1.2, y: 0, z: -11.15, yaw: PI / 2 }, 'corridor-door': { x: 0, y: 0, z: -10.9, yaw: PI },
    'holotable': { x: 0, y: 0, z: -1.6, yaw: PI }, 'workbench': { x: 4.4, y: 0, z: -6.6, yaw: -PI / 2 }, 'bunk': { x: -3.9, y: 0, z: -7.6, yaw: PI / 2 },
    'airlock-inner': { x: 0, y: 0, z: 10.7, yaw: PI }, 'airlock-outer': { x: 0, y: 0, z: 13.9, yaw: PI }, 'brig': { x: 1.7, y: 0, z: -11.55, yaw: -PI / 2 }
  };
  var CREW = {
    tove:  { x: 4.3, y: 0, z: -5.5, yaw: -PI / 2 },
    idris: { x: -1.45, y: 0, z: -10.75, yaw: PI / 2 },
    nit:   { x: 1.3, y: 0, z: 10.6, yaw: 0 },
    ada:   { x: -1.45, y: 0, z: 0.6, yaw: -0.38 }
  };
  var BENCH = { x: 4.9, z: -6.6 };

  // ------------------------------------------------------------------ tillstånd
  var place = null, built = false;
  var door = { k: 0, want: 0, mesh: null, col: [-0.6, 0, -9.87, 0.6, 2.1, -9.73] };
  var brig = { k: 0, want: 0, mesh: null, col: [2.5, 0, -12.05, 2.84, 2.1, -11.05] };
  var lock = { k: 0, a: null, b: null, col: [-0.6, 0, 11.73, 0.6, 2.1, 11.87], cycle: 0, dest: null, lamp: null };
  var holo = { galaxy: null, planet: null, text: null, target: undefined, group: null, spin: null };
  var cargo = { mesh: null, n: -1, cols: [], slots: [], frac: 0 };
  var live = { lights: [], strips: [], flick: null, corr: null, lightsOn: true, dim: 1, alarm: 0, alarmGlow: [], seat: null, eye0: 1.65, sleeping: false, flk: 1, flkT: 0, drops: [] };
  var iLights = null;
  var slowT = 0, curRoom = null, iSeat = null, iLock = null, iLock2 = null, iDoor = null;
  var mailRead = HR.save.get('ship.mail', {}) || {};
  var _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _c = new THREE.Color();

  function landed() { var L = HR.landing; return (L && L.current) || null; }
  function tryCall(fn) { try { return fn(); } catch (e) { HR.fail('ship', e); return null; } }
  function hide(arr, on) { arr[1] = on ? -100 : 0; arr[4] = on ? -100 : 2.1; }

  // ------------------------------------------------------------------ levande skärmar (cockpit)
  var KIND_COL = { star: '#ffd9a0', planet: '#8fc7ff', bh: '#ff8a5c', wh: '#7fe0d0', civ: '#c58bff', station: '#8fe3a2', hyper: '#c58bff' };
  var KIND_SV = { star: 'stjärna', planet: 'planet', bh: 'svart hål', wh: 'maskhål', civ: 'civilisation', deep: 'djuprymdsobjekt', source: 'radiokälla', echo: 'eko', station: 'station', hyper: 'hyperrealm', line: 'spektrallinje' };
  function kindOf(e) { var id = String(e.id || ''), i = id.indexOf(':'); return i > 0 ? id.slice(0, i) : (e.kind || ''); }
  function colOf(e) { return KIND_COL[kindOf(e)] || '#9fb0c8'; }
  function scan(c, w, h) { c.fillStyle = 'rgba(0,0,0,0.16)'; for (var y = 0; y < h; y += 4) c.fillRect(0, y, w, 1); }
  // ------------------------------------------------------------------ lappar, bilder och dekaler: EN atlas (1024 px)
  var ATLAS = { poster: [0, 0, 512, 716], photo1: [512, 0, 256, 180], photo2: [768, 0, 256, 180], noteY: [512, 180, 170, 170], noteP: [682, 180, 170, 170], noteB: [852, 180, 170, 170],
    drawing: [512, 350, 300, 220], calendar: [812, 350, 212, 265], sticker1: [512, 570, 150, 150], sticker2: [662, 620, 150, 150], menu: [812, 615, 212, 276],
    noteG: [0, 720, 240, 160], switchLbl: [240, 720, 560, 90], rug: [0, 880, 224, 144], brigNote: [240, 822, 236, 176], drip: [486, 830, 150, 70] };
  var paperM = null;
  function paperMat() {
    if (paperM) return paperM;
    var S = HR.lowPower ? 512 : 1024, cvs = document.createElement('canvas'); cvs.width = cvs.height = S;
    var c = cvs.getContext('2d'); c.scale(S / 1024, S / 1024);
    tryCall(function () { drawAtlas(c); });
    var tex = new THREE.CanvasTexture(cvs); tex.anisotropy = 4;
    paperM = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, metalness: 0, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.16, side: THREE.DoubleSide });
    paperM.polygonOffset = true; paperM.polygonOffsetFactor = -2; paperM.polygonOffsetUnits = -2;
    return paperM;
  }
  function drawAtlas(c) {
    var A = ATLAS, i, r = U.rng('ship-atlas');
    function box(k, bg) { var a = A[k]; c.fillStyle = bg; c.fillRect(a[0], a[1], a[2], a[3]); return a; }
    function txt(s, x, y, size, col, font, al) { c.fillStyle = col; c.font = (font || '600 ') + size + 'px "Chakra Petch", "IBM Plex Sans", sans-serif'; c.textAlign = al || 'left'; c.textBaseline = 'top'; c.fillText(s, x, y); }
    function hand(s, x, y, size, col) { c.save(); c.translate(x, y); c.rotate((r() - 0.5) * 0.06); txt(s, 0, 0, size, col, 'italic 600 '); c.restore(); }
    // affisch: ringplanet över en dimma
    var a = box('poster', '#0b1022'), g = c.createLinearGradient(0, 0, 0, a[3]); g.addColorStop(0, '#1b1440'); g.addColorStop(0.6, '#0b1a33'); g.addColorStop(1, '#05070c'); c.fillStyle = g; c.fillRect(a[0], a[1], a[2], a[3]);
    for (i = 0; i < 160; i++) { c.fillStyle = 'rgba(255,255,255,' + (0.3 + r() * 0.7) + ')'; c.fillRect(a[0] + r() * a[2], a[1] + r() * a[3] * 0.7, 1.5, 1.5); }
    var pg = c.createRadialGradient(220, 300, 10, 256, 330, 140); pg.addColorStop(0, '#ffd9a0'); pg.addColorStop(0.6, '#c87a3a'); pg.addColorStop(1, '#3a1c10'); c.fillStyle = pg; c.beginPath(); c.arc(256, 330, 140, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(255,220,170,0.8)'; c.lineWidth = 10; c.beginPath(); c.ellipse(256, 340, 230, 52, -0.2, 0, TAU); c.stroke();
    txt('LYSSNA', 256, 520, 84, '#ffb347', '700 ', 'center'); txt('PÅ UNIVERSUM', 256, 612, 40, '#e9e6dc', '600 ', 'center'); txt('RADIOKLUBBEN · KIRUNA', 256, 668, 22, '#7fd6ff', '500 ', 'center');
    // foton
    a = box('photo1', '#f2efe6'); c.fillStyle = '#6a8fb0'; c.fillRect(a[0] + 12, a[1] + 12, a[2] - 24, a[3] - 40); c.fillStyle = '#5a7a3a'; c.fillRect(a[0] + 12, a[1] + 100, a[2] - 24, 40);
    for (i = 0; i < 3; i++) { var fx0 = a[0] + 70 + i * 55; c.fillStyle = ['#c0301e', '#2a4a7a', '#e0a030'][i]; c.fillRect(fx0 - 14, a[1] + 70, 28, 50); c.fillStyle = '#e8b48e'; c.beginPath(); c.arc(fx0, a[1] + 58, 13, 0, TAU); c.fill(); }
    hand('Sommaren -71', a[0] + 18, a[1] + 148, 20, '#333');
    a = box('photo2', '#f2efe6'); c.fillStyle = '#2a2018'; c.fillRect(a[0] + 12, a[1] + 12, a[2] - 24, a[3] - 40); c.fillStyle = '#b08a5a'; c.beginPath(); c.ellipse(a[0] + 128, a[1] + 100, 60, 34, 0, 0, TAU); c.fill(); c.beginPath(); c.arc(a[0] + 180, a[1] + 72, 26, 0, TAU); c.fill();
    hand('Kanel ♥', a[0] + 18, a[1] + 148, 20, '#333');
    // lappar
    a = box('noteY', '#f6e36a'); hand('Filter byts', a[0] + 12, a[1] + 20, 26, '#1a1a1a'); hand('tisdag!  /T', a[0] + 12, a[1] + 56, 26, '#1a1a1a'); hand('→ lastrum', a[0] + 12, a[1] + 100, 22, '#7a2a2a');
    a = box('noteP', '#f6a6c8'); hand('Ring mamma', a[0] + 10, a[1] + 24, 26, '#1a1a1a'); hand('när vi har', a[0] + 10, a[1] + 64, 24, '#1a1a1a'); hand('täckning', a[0] + 10, a[1] + 98, 24, '#1a1a1a');
    a = box('noteB', '#9fd8ff'); hand('NIT: sluta', a[0] + 10, a[1] + 22, 25, '#1a1a1a'); hand('äta mina', a[0] + 10, a[1] + 60, 25, '#1a1a1a'); hand('kex. /Idris', a[0] + 10, a[1] + 98, 25, '#1a1a1a');
    a = box('noteG', '#b8e6a0'); hand('Vattna basilikan', a[0] + 12, a[1] + 26, 26, '#1a1a1a'); hand('INTE tomaterna', a[0] + 12, a[1] + 72, 26, '#7a2a2a'); hand('(de klagar)', a[0] + 12, a[1] + 112, 22, '#333');
    // barnteckning av skeppet
    a = box('drawing', '#fbfaf4'); c.lineWidth = 6; c.strokeStyle = '#2a6ad8'; c.beginPath(); c.moveTo(a[0] + 40, a[1] + 120); c.lineTo(a[0] + 220, a[1] + 100); c.lineTo(a[0] + 260, a[1] + 130); c.lineTo(a[0] + 210, a[1] + 160); c.lineTo(a[0] + 40, a[1] + 150); c.closePath(); c.stroke();
    c.strokeStyle = '#ff7a1f'; c.beginPath(); c.moveTo(a[0] + 40, a[1] + 125); c.lineTo(a[0] + 8, a[1] + 120); c.moveTo(a[0] + 40, a[1] + 145); c.lineTo(a[0] + 4, a[1] + 152); c.stroke();
    c.fillStyle = '#f2c230'; for (i = 0; i < 6; i++) { c.beginPath(); c.arc(a[0] + 30 + r() * 240, a[1] + 20 + r() * 60, 6, 0, TAU); c.fill(); }
    hand('PAPPAS SKEPP', a[0] + 60, a[1] + 176, 24, '#c0301e');
    // kalender
    a = box('calendar', '#f4f1ea'); c.fillStyle = '#c0301e'; c.fillRect(a[0], a[1], a[2], 46); txt('DECEMBER', a[0] + a[2] / 2, a[1] + 10, 26, '#fff', '700 ', 'center');
    c.fillStyle = '#555'; for (i = 0; i < 31; i++) { var cx = a[0] + 14 + (i % 7) * 28, cy = a[1] + 60 + ((i / 7) | 0) * 38; c.font = '500 16px sans-serif'; c.textAlign = 'left'; c.fillText(String(i + 1), cx, cy); if (i < 18) { c.strokeStyle = '#c0301e'; c.lineWidth = 2; c.beginPath(); c.moveTo(cx - 2, cy); c.lineTo(cx + 16, cy + 16); c.stroke(); } }
    // dekaler
    a = A.sticker1; c.fillStyle = '#ffb347'; c.beginPath(); c.arc(a[0] + 75, a[1] + 75, 70, 0, TAU); c.fill(); c.fillStyle = '#0b101b'; c.beginPath(); c.arc(a[0] + 75, a[1] + 75, 58, 0, TAU); c.fill();
    c.strokeStyle = '#ffb347'; c.lineWidth = 5; for (i = 1; i <= 3; i++) { c.beginPath(); c.arc(a[0] + 50, a[1] + 92, i * 14, -1.1, 0.2); c.stroke(); } txt('21 cm', a[0] + 75, a[1] + 36, 24, '#ffb347', '700 ', 'center');
    a = A.sticker2; c.fillStyle = '#2a9a6a'; c.beginPath(); for (i = 0; i < 12; i++) { var ang = i / 12 * TAU, rad = i % 2 ? 50 : 72; c.lineTo(a[0] + 75 + Math.cos(ang) * rad, a[1] + 75 + Math.sin(ang) * rad); } c.closePath(); c.fill(); txt('JA!', a[0] + 75, a[1] + 52, 40, '#fff', '700 ', 'center');
    // matsedel
    a = box('menu', '#f4f1ea'); txt('VECKANS MAT', a[0] + 16, a[1] + 14, 24, '#1a1a1a', '700 ');
    ['Mån  algsoppa', 'Tis  algbiff', 'Ons  pannkakor!', 'Tor  rester', 'Fre  pizza (frys)', 'Lör  Nit lagar', 'Sön  kaffe'].forEach(function (l, j) { txt(l, a[0] + 16, a[1] + 54 + j * 30, 19, j === 2 ? '#c0301e' : '#333', '500 '); });
    // brytaretikett
    a = box('switchLbl', '#0b101b'); c.strokeStyle = '#ffb347'; c.lineWidth = 3; c.strokeRect(a[0] + 3, a[1] + 3, a[2] - 6, a[3] - 6);
    txt('BELYSNING', a[0] + 70, a[1] + 26, 34, '#ffb347', '700 '); txt('LARMTEST', a[0] + 330, a[1] + 26, 34, '#ff6b5e', '700 ');
    // briggen: handskriven lapp på glasdörren + etikett på droppflaskan
    a = box('brigNote', '#f4efdc'); c.fillStyle = 'rgba(120,150,200,0.35)'; for (i = 1; i < 6; i++) c.fillRect(a[0] + 8, a[1] + i * 28 + 8, a[2] - 16, 1.5);
    hand('Ej låst.', a[0] + 18, a[1] + 16, 34, '#1a1a1a'); hand('Bara bra', a[0] + 18, a[1] + 64, 32, '#1a1a1a'); hand('akustik.', a[0] + 30, a[1] + 104, 32, '#1a1a1a'); hand('♪ /S', a[0] + 150, a[1] + 140, 24, '#7a2a2a');
    a = box('drip', '#e9f6ff'); c.strokeStyle = '#2a6ad8'; c.lineWidth = 3; c.strokeRect(a[0] + 4, a[1] + 4, a[2] - 8, a[3] - 8); txt('DROPP', a[0] + a[2] / 2, a[1] + 12, 30, '#2a6ad8', '700 ', 'center'); hand('(vatten)', a[0] + 36, a[1] + 44, 16, '#333');
    // matta
    a = box('rug', '#6a2a2a'); c.strokeStyle = '#d8b030'; c.lineWidth = 6; c.strokeRect(a[0] + 10, a[1] + 10, a[2] - 20, a[3] - 20);
    c.fillStyle = '#2a4a7a'; for (i = 0; i < 5; i++) { c.beginPath(); c.moveTo(a[0] + 30 + i * 40, a[1] + 72); c.lineTo(a[0] + 50 + i * 40, a[1] + 40); c.lineTo(a[0] + 70 + i * 40, a[1] + 72); c.lineTo(a[0] + 50 + i * 40, a[1] + 104); c.closePath(); c.fill(); }
  }
  function fmtDist(d) { return d >= 1000 ? U.fmtNum(d / 1000, 1) + ' k' : String(Math.round(d)); }

  function drawTuner(c, t, w, h) {
    var sigs = HR.signals || [], top = sigs[0], s = top ? Math.min(1, top.strength * 1.5) : 0, lk = HR.state.locked, i, x, y;
    c.fillStyle = '#060a11'; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(127,214,255,0.10)'; c.lineWidth = 1; c.beginPath();
    for (i = 1; i < 8; i++) { c.moveTo(i * w / 8, 0); c.lineTo(i * w / 8, h); } for (i = 1; i < 4; i++) { c.moveTo(0, i * h / 4); c.lineTo(w, i * h / 4); } c.stroke();
    var rate = (top && top.entity.signal && top.entity.signal.rateHz) || 1.3, mid = h * 0.46, amp = h * (0.035 + 0.25 * s);
    c.beginPath();
    for (x = 0; x <= w; x += 3) {
      var ph = x * 0.045 - t * 7, env = 0.55 + 0.45 * Math.sin(x * 0.012 + t * rate * 2.1);
      var noise = (Math.sin(x * 0.71 + t * 13.1) + Math.sin(x * 0.37 - t * 9.3) + Math.sin(x * 1.37 + t * 21.7)) * h * 0.016;
      y = mid + Math.sin(ph) * amp * env + noise; if (x) c.lineTo(x, y); else c.moveTo(x, y);
    }
    c.strokeStyle = lk ? 'rgba(143,227,162,0.35)' : 'rgba(255,179,71,0.35)'; c.lineWidth = 6; c.stroke();
    c.strokeStyle = lk ? '#d8ffe2' : '#ffe0b0'; c.lineWidth = 1.8; c.stroke();
    var n = Math.min(18, sigs.length), bw = (w - 16) / 18;
    for (i = 0; i < 18; i++) {
      var p = i < n ? Math.min(1, sigs[i].presence * 1.3) : 0.03 + 0.03 * Math.sin(t * 3 + i), on = i < n && sigs[i].freqMatch > 0.5;
      c.fillStyle = on ? '#8fe3a2' : 'rgba(127,214,255,0.75)'; c.fillRect(8 + i * bw, h - 6 - p * h * 0.2, bw - 3, p * h * 0.2 + 1);
    }
    c.textBaseline = 'top'; c.font = '700 ' + Math.round(h * 0.12) + 'px "IBM Plex Mono", ui-monospace, monospace';
    c.fillStyle = '#ffb347'; c.fillText(U.fmtFreq(HR.state.freq), 10, 8, w * 0.62);
    c.font = '600 ' + Math.round(h * 0.075) + 'px "IBM Plex Mono", ui-monospace, monospace'; c.textAlign = 'right';
    c.fillStyle = lk ? '#8fe3a2' : '#8f97a8'; c.fillText(lk ? 'LÅST: ' + String(lk.name || lk.id).toUpperCase().slice(0, 18) : (s > 0.25 ? 'SIGNAL ' + Math.round(s * 100) + ' %' : 'BRUS'), w - 10, 12, w * 0.4);
    c.textAlign = 'left'; scan(c, w, h);
  }
  function drawRadar(c, t, w, h) {
    var cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.45, i, a = t * 1.4, P = HR.player, list = HR.world.list, tg = HR.state.target;
    c.fillStyle = '#03100a'; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(143,227,162,0.38)'; c.lineWidth = 1.5;
    for (i = 1; i <= 3; i++) { c.beginPath(); c.arc(cx, cy, R * i / 3, 0, TAU); c.stroke(); }
    c.beginPath(); c.moveTo(cx - R, cy); c.lineTo(cx + R, cy); c.moveTo(cx, cy - R); c.lineTo(cx, cy + R); c.stroke();
    var gr = c.createLinearGradient(cx, cy, cx + Math.cos(a) * R, cy + Math.sin(a) * R); gr.addColorStop(0, 'rgba(216,255,226,0.9)'); gr.addColorStop(1, 'rgba(216,255,226,0.15)');
    c.strokeStyle = gr; c.lineWidth = 2; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); c.stroke();
    _q.copy(P.quaternion).invert();
    for (i = 0; i < list.length; i++) {
      var e = list[i]; if (!e.active || e.marker === false) continue;
      _v.copy(e.position).sub(P.position); var d = _v.length(); if (d > 9000 || d < 0.5) continue;
      _v.applyQuaternion(_q); var hd = Math.hypot(_v.x, _v.z) || 1, rr = R * Math.min(1, Math.log(1 + d / 60) / Math.log(1 + 9000 / 60));
      var bx = cx + _v.x / hd * rr, by = cy + _v.z / hd * rr, ang = Math.atan2(_v.z, _v.x), age = ((a - ang) % TAU + TAU) % TAU, k = 0.35 + 0.65 * Math.max(0, 1 - age / 4);
      c.globalAlpha = k; c.fillStyle = e === tg ? '#ffb347' : '#d8ffe2'; c.beginPath(); c.arc(bx, by, e === tg ? 5 : 3, 0, TAU); c.fill();
      if (e === tg) { c.strokeStyle = '#ffb347'; c.lineWidth = 1.5; c.beginPath(); c.arc(bx, by, 9, 0, TAU); c.stroke(); }
    }
    c.globalAlpha = 1; c.fillStyle = '#8fe3a2'; c.font = '600 ' + Math.round(h * 0.06) + 'px "IBM Plex Mono", ui-monospace, monospace'; c.textBaseline = 'top'; c.fillText('RADAR', 8, 6);
    scan(c, w, h);
  }
  var mapHits = [];
  function drawMap(c, t, w, h, big) {
    var R = 9600, cx = w / 2, cy = h / 2, s = Math.min(w, h) * 0.47 / R, i, P = HR.player, list = HR.world.list, tg = HR.state.target;
    c.fillStyle = '#04070f'; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(127,214,255,0.16)'; c.lineWidth = 1;
    for (i = 1; i <= 3; i++) { c.beginPath(); c.arc(cx, cy, 3000 * i * s, 0, TAU); c.stroke(); }
    c.beginPath(); c.moveTo(cx - R * s, cy); c.lineTo(cx + R * s, cy); c.moveTo(cx, cy - R * s); c.lineTo(cx, cy + R * s); c.stroke();
    if (big) mapHits.length = 0;
    for (i = 0; i < list.length; i++) {
      var e = list[i]; if (!e.active || e.marker === false) continue;
      var x = cx + e.position.x * s, y = cy + e.position.z * s, kd = kindOf(e), r = kd === 'bh' || kd === 'civ' || kd === 'station' ? 3.2 : kd === 'star' ? 2.4 : 1.8; if (big) r *= 1.5;
      c.fillStyle = colOf(e); c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
      if (big) mapHits.push(e, x, y);
    }
    var px = cx + P.position.x * s, py = cy + P.position.z * s;
    if (tg && tg.position) {
      var tx = cx + tg.position.x * s, ty = cy + tg.position.z * s, k = (t * 0.7) % 1;
      c.strokeStyle = 'rgba(255,179,71,0.75)'; c.lineWidth = 1.3; c.setLineDash([5, 4]); c.lineDashOffset = -t * 12; c.beginPath(); c.moveTo(px, py); c.lineTo(tx, ty); c.stroke(); c.setLineDash([]);
      c.strokeStyle = 'rgba(255,217,160,' + (1 - k) + ')'; c.lineWidth = 2; c.beginPath(); c.arc(tx, ty, 5 + k * 14, 0, TAU); c.stroke();
      c.strokeStyle = '#ffb347'; c.beginPath(); c.arc(tx, ty, 6, 0, TAU); c.stroke();
    }
    var fa = Math.atan2(P.forward.z, P.forward.x), q = big ? 11 : 8;
    c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(px + Math.cos(fa) * q, py + Math.sin(fa) * q); c.lineTo(px + Math.cos(fa + 2.5) * q * 0.7, py + Math.sin(fa + 2.5) * q * 0.7); c.lineTo(px + Math.cos(fa - 2.5) * q * 0.7, py + Math.sin(fa - 2.5) * q * 0.7); c.closePath(); c.fill();
    c.textBaseline = 'top'; c.fillStyle = '#ffb347'; c.font = '600 ' + Math.round(h * (big ? 0.036 : 0.058)) + 'px "IBM Plex Mono", ui-monospace, monospace';
    c.fillText(tg ? 'MÅL: ' + String(tg.name || tg.id).toUpperCase().slice(0, 22) : 'KARTA · INGET MÅL', 8, 6, w - 16);
    if (!big) scan(c, w, h);
  }
  function drawStarmap(c, t, w, h) { drawMap(c, t, w, h, false); }
  function mailList() {
    var all = (HR.data.talk && HR.data.talk.mail) || [], out = [];
    for (var i = 0; i < all.length; i++) { var m = all[i]; if (m.if && HR.dialog && HR.dialog.test) { var ok = false; try { ok = HR.dialog.test(m.if); } catch (e) {} if (!ok) continue; } out.push(m); }
    return out;
  }
  function unread() { var l = mailList(), n = 0; for (var i = 0; i < l.length; i++) if (!mailRead[l[i].id]) n++; return n; }
  function drawMail(c, t, w, h) {
    var n = unread();
    c.fillStyle = '#070b12'; c.fillRect(0, 0, w, h);
    c.strokeStyle = n ? '#ffb347' : 'rgba(127,214,255,0.7)'; c.lineWidth = 4; var ex = w * 0.3, ey = h * 0.26, ew = w * 0.4, eh = h * 0.28;
    c.strokeRect(ex, ey, ew, eh); c.beginPath(); c.moveTo(ex, ey); c.lineTo(ex + ew / 2, ey + eh * 0.55); c.lineTo(ex + ew, ey); c.stroke();
    c.textAlign = 'center'; c.textBaseline = 'top'; c.fillStyle = n ? '#ffb347' : '#8f97a8'; c.font = '700 ' + Math.round(h * 0.13) + 'px "Chakra Petch", sans-serif';
    c.fillText(n ? n + (n === 1 ? ' OLÄST' : ' OLÄSTA') : 'INGEN NY POST', w / 2, h * 0.64, w - 16);
    if (n && (t * 1.5 | 0) % 2) { c.fillStyle = '#ffb347'; c.beginPath(); c.arc(ex + ew + 10, ey - 6, 9, 0, TAU); c.fill(); }
    c.textAlign = 'left'; scan(c, w, h);
  }

  // ------------------------------------------------------------------ bygg platsen
  function build(group) {
    var fx = HR.fx;
    if (!fx || !fx.geo || !fx.geo.roomShell || !fx.mat) { buildFallback(group); return; }
    var M = fx.mat, G = fx.geo, cols = place.colliders, meshes = {};
    var B = {};                                         // hinkar: material-nyckel -> lista för merge
    function put(key, geometry, x, y, z, rx, ry, rz, sc) { (B[key] = B[key] || []).push({ geometry: geometry, position: [x, y, z], rotation: (rx || ry || rz) ? [rx || 0, ry || 0, rz || 0] : null, scale: sc }); }
    function block(key, x0, y0, z0, x1, y1, z1, solid) {
      put(key, G.box(x1 - x0, y1 - y0, z1 - z0), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      if (solid) cols.push([x0, y0, z0, x1, y1, z1]);
    }
    function col(x0, y0, z0, x1, y1, z1) { cols.push([x0, y0, z0, x1, y1, z1]); }
    function cyl(key, r, len, x, y, z, rx, rz, seg) { put(key, new THREE.CylinderGeometry(r, r, len, seg || 10), x, y, z, rx || 0, 0, rz || 0); }

    // ---- skal: sju rum, sammanslagna per material
    var deckRooms = { cockpit: 1, common: 1, quarters: 1 };
    Object.keys(ROOMS).forEach(function (k) {
      var r = ROOMS[k], sh = G.roomShell({ w: r.w, h: r.h, d: r.d, origin: [r.c[0], 0, r.c[1]], doors: DOORS[k] });
      (B.walls = B.walls || []).push({ geometry: sh.walls }); (B.trim = B.trim || []).push({ geometry: sh.trim });
      var fk = deckRooms[k] ? 'floorA' : 'floorB'; (B[fk] = B[fk] || []).push({ geometry: sh.floor }); (B.ceil = B.ceil || []).push({ geometry: sh.ceiling });
      for (var i = 0; i < sh.colliders.length; i++) cols.push(sh.colliders[i]);
    });

    // ---- cockpit: rutor (bröstning + glas + osynlig vägg), nos utanför
    block('walls', -2.1, 0, -15.2, 2.1, 1.0, -15.0); col(-2.1, 0, -15.2, 2.1, 2.7, -15.0);
    block('walls', 2.5, 0, -14.6, 2.7, 1.05, -12.2); col(2.5, 0, -14.6, 2.7, 2.7, -12.2);
    block('walls', -2.7, 0, -14.6, -2.5, 1.05, -12.2); col(-2.7, 0, -14.6, -2.5, 2.7, -12.2);
    put('glass', new THREE.PlaneGeometry(4.2, 1.3), 0, 1.65, -15.1);
    put('glass', new THREE.PlaneGeometry(2.4, 1.25), 2.6, 1.675, -13.4, 0, PI / 2);
    put('glass', new THREE.PlaneGeometry(2.4, 1.25), -2.6, 1.675, -13.4, 0, PI / 2);
    block('trim', -1.08, 1.0, -15.16, -1.0, 2.3, -15.04); block('trim', 1.0, 1.0, -15.16, 1.08, 2.3, -15.04);
    block('trim', 2.54, 1.05, -13.44, 2.66, 2.3, -13.36); block('trim', -2.66, 1.05, -13.44, -2.54, 2.3, -13.36);
    var bow = G.box(5.4, 1.5, 5.2), bp = bow.attributes.position, i;
    for (i = 0; i < bp.count; i++) if (bp.getZ(i) < 0) { bp.setX(i, bp.getX(i) * 0.26); bp.setY(i, bp.getY(i) > 0 ? bp.getY(i) - 0.8 : bp.getY(i) + 0.15); }
    bow.computeVertexNormals(); put('hull', bow, 0, 0.2, -17.8);
    block('hull', -1.1, 0.9, -16.6, 1.1, 0.99, -15.2); block('hull', -0.5, 0.86, -18.4, 0.5, 0.93, -16.6);
    block('hull', 2.75, -0.5, -9.22, 6.3, 3.1, -9.06); block('hull', -5.8, -0.5, -9.22, -2.75, 3.1, -9.06);
    block('hull', -2.9, 2.7, -15.4, 2.9, 2.95, -9.8);                    // tak utanpå cockpit (syns inte inifrån, täcker skarven)

    // pilotstol
    function seat(x, z, key) {
      block('metal', x - 0.13, 0, z - 0.15, x + 0.13, 0.4, z + 0.15); block('dark', x - 0.34, 0.36, z - 0.34, x + 0.34, 0.42, z + 0.34);
      block(key, x - 0.3, 0.42, z - 0.32, x + 0.3, 0.54, z + 0.3);
      put(key, G.box(0.6, 0.9, 0.1), x, 0.97, z + 0.33, 0.13); put(key, G.box(0.3, 0.2, 0.1), x, 1.52, z + 0.4, 0.13);
      block('dark', x - 0.42, 0.62, z - 0.28, x - 0.33, 0.68, z + 0.28); block('dark', x + 0.33, 0.62, z - 0.28, x + 0.42, 0.68, z + 0.28);
      block('metal', x - 0.41, 0.42, z + 0.18, x - 0.35, 0.62, z + 0.26); block('metal', x + 0.35, 0.42, z + 0.18, x + 0.41, 0.62, z + 0.26);
      col(x - 0.42, 0, z - 0.36, x + 0.42, 1.3, z + 0.42);
    }
    seat(0, -13.1, 'fabric');
    cyl('pipe', 0.018, 0.22, 0.375, 0.79, -13.3, 0.25); put('stripAmber', new THREE.SphereGeometry(0.03, 10, 8), 0.375, 0.91, -13.33);
    // instrumentbräda under rutan
    block('metal', -2.3, 0, -15, 2.3, 0.95, -14.3); col(-2.3, 0, -15, 2.3, 1.3, -14.25);
    put('dark', G.box(4.6, 0.05, 0.6), 0, 1.17, -14.55, 0.95); block('dark', -2.3, 0.95, -15, 2.3, 1.0, -14.3);
    block('stripCyan', -2.2, 0.93, -14.29, 2.2, 0.95, -14.27);
    for (i = 0; i < 14; i++) if (i !== 4 && i !== 9) block(i % 3 ? 'stripAmber' : 'stripCyan', -1.9 + i * 0.29, 0.99, -14.37, -1.9 + i * 0.29 + 0.12, 1.012, -14.33);
    block('dark', -0.7, 2.5, -14.3, 0.7, 2.7, -13.3); block('stripCyan', -0.6, 2.49, -14.2, 0.6, 2.5, -14.17);
    for (i = 0; i < 8; i++) block(i % 2 ? 'stripAmber' : 'stripCyan', -0.52 + i * 0.14, 2.488, -13.9, -0.46 + i * 0.14, 2.5, -13.5 + (i % 3) * 0.05);
    // radiokonsol (väst) och systemkonsol (öst)
    block('metal', -2.5, 0, -12.0, -1.9, 0.9, -10.3, true); block('dark', -2.5, 0.9, -12.0, -1.86, 0.94, -10.3); block('dark', -2.5, 0.94, -12.0, -2.24, 2.05, -10.3);
    // systemkonsolen står mot bakväggen (styrbord) så att briggens dörr får plats i östväggen
    block('metal', 1.0, 0, -10.62, 2.45, 0.9, -10.0, true); block('dark', 0.96, 0.9, -10.66, 2.45, 0.94, -10.0); block('dark', 1.0, 0.94, -10.26, 2.45, 2.05, -10.0);
    for (i = 0; i < 9; i++) { block(i % 4 === 1 ? 'stripCyan' : 'stripAmber', -2.16, 0.94, -11.85 + i * 0.18, -2.06, 0.955, -11.78 + i * 0.18); block(i % 3 === 1 ? 'stripAmber' : 'stripCyan', 1.1 + i * 0.15, 0.94, -10.56, 1.17 + i * 0.15, 0.955, -10.46); }
    cyl('pipe', 0.05, 0.1, -2.0, 0.99, -10.55, 0, 0, 14); cyl('pipe', 0.035, 0.08, -2.0, 0.98, -10.75, 0, 0, 14);
    // antennmodell på radiokonsolen
    cyl('pipe', 0.012, 0.3, -2.02, 1.09, -11.95 + 1.0, 0, 0, 6);

    // ---- korridor: rör, lister
    cyl('pipe', 0.05, 5.9, -0.86, 2.36, -6.6, PI / 2); cyl('pipe', 0.035, 5.9, -0.74, 2.42, -6.6, PI / 2); cyl('pipe', 0.06, 5.9, 0.84, 2.36, -6.6, PI / 2);
    for (i = 0; i < 4; i++) { block('metal', -0.93, 2.28, -9.2 + i * 1.75, -0.66, 2.5, -9.12 + i * 1.75); block('metal', 0.74, 2.28, -9.2 + i * 1.75, 0.94, 2.5, -9.12 + i * 1.75); }
    block('stripWarm', -0.2, 2.47, -9.1, 0.2, 2.5, -7.6); block('stripFlicker', -0.2, 2.47, -5.6, 0.2, 2.5, -4.1);
    block('stripAmber', -0.99, 0.12, -9.5, -0.97, 0.15, -7.3); block('stripAmber', 0.97, 0.12, -9.5, 0.99, 0.15, -7.3);
    block('stripAmber', -0.99, 0.12, -5.9, -0.97, 0.15, -3.7); block('stripAmber', 0.97, 0.12, -5.9, 0.99, 0.15, -3.7);
    block('dark', 0.9, 0.9, -4.6, 1.0, 1.5, -4.2); block('stripCyan', 0.89, 1.3, -4.5, 0.9, 1.42, -4.3);

    // ---- hytt
    block('metal', -5.4, 0, -8.75, -4.45, 0.4, -6.55); block('fabric2', -5.36, 0.4, -8.7, -4.5, 0.55, -6.6); block('fabricLight', -5.3, 0.55, -8.65, -4.6, 0.66, -8.2);
    block('metal', -5.4, 1.5, -8.75, -4.45, 1.58, -6.55); block('fabric', -5.36, 1.58, -8.7, -4.5, 1.7, -6.6);
    block('metal', -4.52, 0, -8.75, -4.45, 2.5, -8.68); block('metal', -4.52, 0, -6.62, -4.45, 2.5, -6.55);
    for (i = 0; i < 4; i++) block('metal', -4.5, 0.75 + i * 0.22, -6.62, -4.46, 0.78 + i * 0.22, -6.3 - 0.0);
    col(-5.4, 0, -8.75, -4.45, 1.75, -6.55);
    block('metal', -5.4, 0, -5.3, -4.8, 2.05, -4.35, true); block('dark', -4.8, 0.1, -4.84, -4.78, 1.95, -4.81); block('stripAmber', -4.79, 1.0, -5.2, -4.78, 1.1, -5.16);
    block('metal', -3.7, 0.7, -8.85, -2.0, 0.76, -8.3); block('metal', -3.66, 0, -8.82, -3.6, 0.7, -8.34); block('metal', -2.1, 0, -8.82, -2.04, 0.7, -8.34); col(-3.7, 0, -8.85, -2.0, 0.76, -8.3);
    block('dark', -3.25, 0.76, -8.7, -2.95, 0.79, -8.5); block('fabric2', -2.6, 0.76, -8.72, -2.3, 0.86, -8.5);
    block('stripWarm', -4.2, 2.47, -6.9, -2.6, 2.5, -6.78);
    block('stripAmber', -5.39, 1.05, -8.3, -5.38, 1.2, -7.0);                                         // läslampa i kojen

    // ---- verkstad
    block('metal', 5.1, 0, -8.5, 5.9, 0.88, -4.7); block('dark', 5.05, 0.88, -8.55, 5.9, 0.93, -4.65); col(5.05, 0, -8.55, 5.9, 0.93, -4.65);
    block('dark', 5.86, 1.15, -8.3, 5.9, 2.25, -6.1);
    for (i = 0; i < 7; i++) { var tz = -8.15 + i * 0.3, th = 0.25 + ((i * 7) % 5) * 0.09; block('metal', 5.83, 1.95 - th, tz, 5.86, 1.95, tz + 0.06 + (i % 2) * 0.05); block('fabric2', 5.82, 1.95, tz - 0.01, 5.86, 2.07, tz + 0.08 + (i % 2) * 0.05); }
    block('metal', 5.25, 0.93, -8.3, 5.82, 1.5, -7.6); block('dark', 5.24, 1.0, -8.22, 5.25, 1.42, -7.68); block('stripCyan', 5.235, 1.44, -8.25, 5.24, 1.46, -7.65);
    block('metal', 5.3, 0.93, -5.25, 5.75, 1.05, -4.85); cyl('pipe', 0.03, 0.5, 5.52, 1.3, -5.05); put('metal', G.box(0.06, 0.06, 0.5), 5.4, 1.56, -5.2, 0.5, 0.4);   // svetsarm
    block('stripAmber', 5.05, 0.9, -8.5, 5.06, 0.92, -4.7);
    block('metal', 1.7, 0, -8.85, 4.4, 2.1, -8.4, true);
    for (i = 0; i < 3; i++) block('dark', 1.78, 0.25 + i * 0.63, -8.4, 4.32, 0.75 + i * 0.63, -8.385);
    for (i = 0; i < 9; i++) block(i % 3 === 0 ? 'crate' : (i % 3 === 1 ? 'fabric' : 'fabric2'), 1.9 + (i % 3) * 0.85, 0.27 + ((i / 3) | 0) * 0.63, -8.39, 2.5 + (i % 3) * 0.85, 0.6 + ((i / 3) | 0) * 0.63 - (i % 2) * 0.08, -8.33);
    block('dark', 1.6, 0, -5.3, 2.8, 0.1, -4.4); block('stripAmber', 1.6, 0.1, -5.3, 2.8, 0.11, -5.27); block('stripAmber', 1.6, 0.1, -4.43, 2.8, 0.11, -4.4);
    cyl('pipe', 0.05, 0.75, 2.2, 0.47, -4.85); put('metal', new THREE.SphereGeometry(0.24, 16, 12), 2.2, 1.0, -4.85, 0, 0, 0, [1, 0.6, 1]);
    for (i = 0; i < 4; i++) { var aa = i * PI / 2 + 0.6; put('metal', G.box(0.42, 0.04, 0.06), 2.2 + Math.cos(aa) * 0.36, 1.02, -4.85 + Math.sin(aa) * 0.36, 0, -aa, 0); cyl('dark', 0.11, 0.025, 2.2 + Math.cos(aa) * 0.58, 1.05, -4.85 + Math.sin(aa) * 0.58, 0, 0, 14); }
    put('stripCyan', new THREE.SphereGeometry(0.05, 10, 8), 2.2, 1.0, -4.62);
    col(1.85, 0, -5.2, 2.55, 1.2, -4.5);
    block('stripWarm', 2.4, 2.67, -6.7, 4.9, 2.7, -6.58);

    // ---- mäss: holobord, soffa, pentry
    put('metal', new THREE.CylinderGeometry(0.72, 0.95, 0.78, 28), 0, 0.39, 0); put('dark', new THREE.CylinderGeometry(1.0, 1.0, 0.07, 36), 0, 0.815, 0);
    put('stripCyan', new THREE.TorusGeometry(0.93, 0.012, 6, 56), 0, 0.855, 0, PI / 2); put('stripCyan', new THREE.TorusGeometry(0.97, 0.012, 6, 48), 0, 0.12, 0, PI / 2);
    col(-0.86, 0, -0.86, 0.86, 0.85, 0.86);
    block('metal', -3.5, 0, -2.3, -2.7, 0.3, 2.3); block('fabric', -3.46, 0.3, -2.25, -2.72, 0.46, 2.25); block('fabric', -3.5, 0.46, -2.25, -3.26, 1.0, 2.25);
    block('fabric2', -3.26, 0.46, -2.2, -3.0, 0.7, -1.7); block('fabric2', -3.26, 0.46, 1.4, -3.02, 0.72, 1.9); col(-3.5, 0, -2.3, -2.7, 1.0, 2.3);
    block('metal', 2.8, 0, -2.5, 3.5, 0.92, 1.3); block('dark', 2.76, 0.92, -2.54, 3.5, 0.96, 1.34); col(2.76, 0, -2.54, 3.5, 0.96, 1.34);
    block('metal', 3.05, 1.65, -2.5, 3.5, 2.35, 1.3); block('stripWarm', 3.06, 1.63, -2.4, 3.1, 1.65, 1.2);
    block('dark', 3.0, 0.96, -2.2, 3.36, 1.32, -1.8); block('stripAmber', 2.995, 1.2, -2.1, 3.0, 1.24, -2.04);   // kaffemaskinen
    cyl('fabricLight', 0.045, 0.1, 3.05, 1.01, -1.45, 0, 0, 12); cyl('fabricLight', 0.045, 0.1, 3.2, 1.01, -1.25, 0, 0, 12);
    for (i = 0; i < 3; i++) block('dark', 2.795, 0.1, -2.35 + i * 1.25, 2.8, 0.82, -1.25 + i * 1.25);
    block('metal', 2.7, 0, 2.1, 3.5, 1.2, 3.2, true); block('stripCyan', 2.69, 0.95, 2.3, 2.7, 1.0, 3.0);                // förråd
    block('stripWarm', -3.45, 2.86, -3.0, -3.35, 2.9, 3.0); block('stripWarm', 3.35, 2.86, -3.0, 3.45, 2.9, 3.0);
    put('dark', new THREE.CylinderGeometry(0.5, 0.62, 0.14, 28), 0, 2.83, 0); put('stripCyan', new THREE.TorusGeometry(0.5, 0.012, 6, 40), 0, 2.755, 0, PI / 2);

    // ---- lastrum
    for (i = 0; i < 4; i++) { var bz = 4.5 + i * 2.1; block('metal', -4.5, 3.3, bz - 0.09, 4.5, 3.6, bz + 0.09); block('stripWarm', -1.6, 3.275, bz - 0.05, 1.6, 3.3, bz + 0.05); }
    for (i = 0; i < 5; i++) { var rz = 3.75 + i * 1.95; block('metal', -4.5, 0, rz - 0.07, -4.38, 3.6, rz + 0.07); block('metal', 4.38, 0, rz - 0.07, 4.5, 3.6, rz + 0.07); }
    block('stripAmber', -2.17, 0.004, 4.0, -2.13, 0.012, 11.3); block('stripAmber', 2.13, 0.004, 4.0, 2.17, 0.012, 11.3);
    block('crate', -4.3, 0, 3.75, -3.4, 0.9, 4.6); block('fabric2', -4.2, 0.9, 3.85, -3.6, 1.4, 4.45); col(-4.3, 0, 3.75, -3.4, 1.4, 4.6);
    block('crate', -3.3, 0, 3.75, -2.55, 0.7, 4.5, true);
    cyl('fabric', 0.3, 0.95, 3.9, 0.475, 4.15, 0, 0, 18); cyl('fabric2', 0.3, 0.95, 3.2, 0.475, 4.1, 0, 0, 18); cyl('dark', 0.31, 0.05, 3.9, 0.3, 4.15, 0, 0, 18); cyl('dark', 0.31, 0.05, 3.2, 0.7, 4.1, 0, 0, 18);
    col(2.9, 0, 3.8, 4.2, 0.95, 4.45);
    block('dark', 2.2, 1.0, 3.6, 2.9, 2.2, 3.66);                                                     // lasttavlans ram
    cyl('pipe', 0.07, 8.0, -4.2, 3.15, 7.6, PI / 2); cyl('pipe', 0.05, 8.0, 4.25, 2.9, 7.6, PI / 2);

    // ---- luftsluss
    block('metal', 1.1, 0, 12.3, 1.5, 0.45, 14.4); block('dark', 1.08, 0.45, 12.28, 1.5, 0.49, 14.42);
    for (i = 0; i < 2; i++) {
      var sz = 12.4 + i * 0.75;
      block('fabric2', -1.47, 0.75, sz, -1.2, 1.45, sz + 0.5); block('fabric2', -1.45, 0.05, sz + 0.04, -1.25, 0.75, sz + 0.22); block('fabric2', -1.45, 0.05, sz + 0.28, -1.25, 0.75, sz + 0.46);
      put('fabricLight', new THREE.SphereGeometry(0.17, 16, 12), -1.32, 1.64, sz + 0.25); put('dark', new THREE.SphereGeometry(0.13, 12, 10), -1.24, 1.64, sz + 0.25, 0, 0, 0, [0.7, 0.8, 1]);
      block('dark', -1.5, 0.9, sz + 0.12, -1.42, 1.4, sz + 0.38);
    }
    block('metal', -1.5, 1.9, 12.3, -1.2, 1.94, 13.75); col(-1.5, 0, 12.3, -1.18, 1.95, 13.75);
    put('hull', new THREE.CylinderGeometry(0.85, 0.85, 0.1, 32), 0, 1.15, 14.77, PI / 2); put('metal', new THREE.TorusGeometry(0.28, 0.03, 8, 28), 0, 1.15, 14.69);
    for (i = 0; i < 3; i++) put('metal', G.box(0.56, 0.035, 0.03), 0, 1.15, 14.69, 0, 0, i * PI / 3);
    cyl('pipe', 0.04, 0.08, 0, 1.15, 14.7, PI / 2); put('stripRed', new THREE.TorusGeometry(0.9, 0.022, 6, 48), 0, 1.15, 14.74);
    block('stripRed', -1.3, 2.46, 12.1, -1.22, 2.5, 14.7); block('stripRed', 1.22, 2.46, 12.1, 1.3, 2.5, 14.7);
    for (i = 0; i < 6; i++) block('stripAmber', -1.0 + i * 0.36, 0.004, 14.3, -0.82 + i * 0.36, 0.01, 14.6);

    // ---- ombonat: personliga saker, pentry, odling, lappar, fönsterplats, strömbrytare
    var rr = U.rng('ship-lived'), LEAF = new THREE.SphereGeometry(0.5, 8, 6);
    function paper(cell, w, h, x, y, z, ry, rz) {            // lapp/bild ur atlasen (en enda ritning för alla)
      var c = ATLAS[cell]; (B.paper = B.paper || []).push({ geometry: new THREE.PlaneGeometry(w, h), position: [x, y, z], rotation: [0, ry || 0, rz || 0], uv: [c[2] / 1024, c[3] / 1024, c[0] / 1024, 1 - (c[1] + c[3]) / 1024] });
    }
    function paperFlat(cell, w, d, x, y, z, ry) { var c = ATLAS[cell]; (B.paper = B.paper || []).push({ geometry: new THREE.PlaneGeometry(w, d), position: [x, y, z], rotation: [-PI / 2, 0, ry || 0], uv: [c[2] / 1024, c[3] / 1024, c[0] / 1024, 1 - (c[1] + c[3]) / 1024] }); }
    function sph(key, r, x, y, z, sx, sy, sz) { put(key, new THREE.SphereGeometry(r, 10, 8), x, y, z, 0, 0, 0, [sx || 1, sy || 1, sz || 1]); }
    // hytten: skrivbord med mugg, böcker, bild, lampa; affisch och lappar; filt, gosedjur, tofflor, matta, jacka
    cyl('ceramic', 0.042, 0.1, -3.45, 0.81, -8.6, 0, 0, 14); put('ceramic', new THREE.TorusGeometry(0.03, 0.008, 6, 12), -3.4, 0.815, -8.6, 0, 0, 0);
    cyl('coffee', 0.036, 0.004, -3.45, 0.855, -8.6, 0, 0, 14);
    block('book1', -2.95, 0.76, -8.75, -2.7, 0.8, -8.56); block('book2', -2.93, 0.8, -8.74, -2.72, 0.835, -8.57); block('book3', -2.96, 0.835, -8.73, -2.74, 0.865, -8.58);
    put('dark', G.box(0.2, 0.15, 0.015), -2.5, 0.84, -8.74, -0.2, 0.25); paper('photo1', 0.17, 0.12, -2.5, 0.84, -8.73, 0.25);
    cyl('metal', 0.05, 0.02, -2.2, 0.77, -8.72, 0, 0, 12); cyl('pipe', 0.01, 0.36, -2.2, 0.95, -8.72, 0.18, 0, 6);
    put('metal', new THREE.ConeGeometry(0.07, 0.09, 12, 1, true), -2.2, 1.12, -8.65, -0.5, 0, 0); put('lamp', new THREE.SphereGeometry(0.025, 8, 6), -2.2, 1.1, -8.64);
    paper('poster', 0.5, 0.7, -3.95, 1.55, -8.84, 0); paper('noteY', 0.12, 0.12, -2.38, 1.9, -8.84, 0, 0.12); paper('photo2', 0.14, 0.1, -2.36, 1.62, -8.84, 0, -0.08);
    paper('drawing', 0.22, 0.16, -3.38, 1.82, -8.84, 0, -0.05); paper('calendar', 0.24, 0.3, -3.4, 1.42, -8.84, 0, 0.03);
    for (i = 0; i < 6; i++) sph('blanket', 0.16 + rr() * 0.05, -5.15 + rr() * 0.4, 0.6, -7.9 + i * 0.22, 1.25, 0.28, 1.1);
    sph('plush', 0.07, -4.75, 1.76, -8.45, 1, 0.95, 0.9); sph('plush', 0.05, -4.75, 1.86, -8.47, 1, 1, 1); sph('plush', 0.022, -4.79, 1.9, -8.47); sph('plush', 0.022, -4.71, 1.9, -8.47);
    sph('dark', 0.008, -4.77, 1.87, -8.515); sph('dark', 0.008, -4.73, 1.87, -8.515);
    block('fabric2', -4.3, 0, -6.4, -4.2, 0.05, -6.15); block('fabric2', -4.16, 0, -6.38, -4.06, 0.05, -6.13);
    paperFlat('rug', 1.4, 0.9, -3.3, 0.006, -6.6, 0);
    block('fabric', -4.82, 0.95, -5.05, -4.76, 1.6, -4.6); put('fabric', G.box(0.04, 0.12, 0.5), -4.79, 1.56, -4.83, 0, 0, 0.25);
    // pentry: spis med gryta och ånga, vattenkokare, skärbräda, redskap, magnetlappar på skåpen
    cyl('dark', 0.17, 0.01, 3.15, 0.965, 0.2, 0, 0, 20); put('hob', new THREE.TorusGeometry(0.11, 0.012, 6, 24), 3.15, 0.972, 0.2, PI / 2);
    cyl('metal', 0.13, 0.16, 3.15, 1.05, 0.2, 0, 0, 18); put('metal', new THREE.TorusGeometry(0.13, 0.008, 6, 20), 3.15, 1.13, 0.2, PI / 2); cyl('dark', 0.012, 0.2, 2.97, 1.1, 0.2, 0, PI / 2, 6);
    cyl('ceramic', 0.07, 0.18, 3.2, 1.05, -0.45, 0, 0, 14); cyl('dark', 0.03, 0.04, 3.2, 1.16, -0.45, 0, 0, 10); put('dark', G.box(0.03, 0.12, 0.03), 3.2, 1.08, -0.36);
    block('board', 3.0, 0.96, 0.6, 3.35, 0.98, 0.98); sph('veg1', 0.035, 3.1, 1.0, 0.7); sph('veg1', 0.03, 3.16, 1.0, 0.68); sph('veg2', 0.04, 3.22, 1.0, 0.86, 1.3, 0.8, 1); block('metal', 3.05, 0.98, 0.84, 3.07, 0.99, 0.96);
    cyl('pipe', 0.008, 2.8, 3.0, 1.58, -0.9, PI / 2, 0, 6);
    for (i = 0; i < 6; i++) { var uz = -2.0 + i * 0.32; block(i % 2 ? 'metal' : 'dark', 2.99, 1.36, uz - 0.012, 3.01, 1.58, uz + 0.012); if (i % 3 === 0) cyl('metal', 0.03, 0.01, 3.0, 1.35, uz, PI / 2, 0, 10); }
    paper('noteP', 0.1, 0.1, 2.79, 0.7, -1.9, -PI / 2, 0.08); paper('noteB', 0.11, 0.11, 2.79, 0.52, -1.7, -PI / 2, -0.1); paper('sticker1', 0.09, 0.09, 2.79, 0.66, 0.45, -PI / 2);
    paper('menu', 0.2, 0.26, 3.045, 1.95, -1.7, -PI / 2); paper('sticker2', 0.12, 0.12, 2.79, 0.35, -0.8, -PI / 2, 0.2);
    // odling under växtljus mot mässens norra vägg
    block('metal', -3.3, 0, -3.2, -3.25, 1.55, -2.8); block('metal', -1.35, 0, -3.2, -1.3, 1.55, -2.8);
    for (i = 0; i < 2; i++) { var sy = 0.45 + i * 0.62;
      block('metal', -3.3, sy - 0.03, -3.2, -1.3, sy, -2.8); block('soil', -3.22, sy, -3.14, -1.38, sy + 0.1, -2.86);
      block('grow', -3.2, sy + 0.55, -3.1, -1.4, sy + 0.565, -2.95);
      for (var pk = 0; pk < 7; pk++) { var px = -3.1 + pk * 0.27 + (rr() - 0.5) * 0.05, pz = -3.0 + (rr() - 0.5) * 0.08, ph = 0.12 + rr() * 0.16;
        cyl('plant', 0.006, ph, px, sy + 0.1 + ph / 2, pz, 0, 0, 5);
        for (var lf = 0; lf < 7; lf++) { var la = lf * 2.4 + rr(), lh = sy + 0.1 + ph * (0.35 + lf * 0.1), ll = 0.05 + rr() * 0.04;
          (B[lf % 2 ? 'plant' : 'plant2'] = B[lf % 2 ? 'plant' : 'plant2'] || []).push({ geometry: LEAF, matrix: new THREE.Matrix4().compose(new THREE.Vector3(px + Math.sin(la) * ll * 0.8, lh + ll * 0.3, pz + Math.cos(la) * ll * 0.8), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.9 + rr() * 0.4, la, 0, 'YXZ')), new THREE.Vector3(ll * 0.55, ll * 1.6, ll * 0.12)) }); }
        if (i === 1 && pk % 3 === 1) sph('veg1', 0.024, px + 0.04, sy + 0.17, pz - 0.05); } }
    paper('noteG', 0.12, 0.08, -2.3, 1.38, -2.79, 0, 0.05);
    col(-3.3, 0, -3.2, -1.3, 1.55, -2.78);
    // fönsterplats vid styrbords sidoruta i cockpit
    block('metal', 2.12, 0, -14.1, 2.48, 0.38, -12.75); block('fabric', 2.1, 0.38, -14.1, 2.5, 0.48, -12.75);     sph('fabricLight', 0.14, 2.3, 0.56, -13.95, 0.9, 0.55, 1.2); col(2.1, 0, -14.1, 2.5, 0.48, -12.75);
    paper('sticker1', 0.08, 0.08, 2.495, 0.8, -13.1, -PI / 2);
    // strömbrytarpanel i mässen (ljus + larmtest)
    block('dark', 0.85, 1.05, -3.19, 1.55, 1.55, -3.15); block('metal', 0.95, 1.17, -3.155, 1.13, 1.43, -3.13); block('stripRed', 1.28, 1.2, -3.155, 1.46, 1.4, -3.135);
    paper('switchLbl', 0.62, 0.1, 1.2, 1.62, -3.17, 0);
    // ---- briggen (styrbord bakom cockpit): mysig cell med glasdörr, koj, matlucka, pall, droppflaska, lampa
    block('floorA', 2.5, -0.04, -12.1, 4.7, 0, -9.3); block('ceil', 2.5, 2.5, -12.1, 4.7, 2.56, -9.3);
    block('brigWall', 2.7, 0, -12.3, 4.9, 2.56, -12.1, true); block('brigWall', 4.7, 0, -12.3, 4.9, 2.56, -9.1, true); block('brigWall', 2.7, 0, -9.3, 4.9, 2.56, -9.1, true);
    block('brigWall', 2.5, 0, -10.0, 2.7, 2.56, -9.1, true);                                                  // hörnet bakom cockpits östvägg
    block('trim', 2.7, 0, -12.1, 4.7, 0.08, -12.07); block('trim', 4.67, 0, -12.1, 4.7, 0.08, -9.3); block('trim', 2.7, 0, -9.33, 4.7, 0.08, -9.3);
    // fönstret i skiljeväggen: bröstning + glas (genomsiktligt, men massivt för den som går)
    block('walls', 2.5, 0, -10.9, 2.7, 1.3, -10.15); col(2.5, 0, -10.9, 2.7, 2.1, -10.15);
    put('glass', new THREE.PlaneGeometry(0.75, 0.7), 2.6, 1.65, -10.525, 0, PI / 2);
    block('trim', 2.48, 1.28, -10.92, 2.72, 1.32, -10.13); block('trim', 2.48, 1.62, -10.92, 2.72, 1.66, -10.13);
    for (i = 0; i < 3; i++) cyl('pipe', 0.012, 0.7, 2.6, 1.65, -10.75 + i * 0.225, 0, 0, 6);          // gallerstänger (mest för syns skull)
    // matluckan under fönstret: lucka, handtag, bricka med mat, vatten och kaffe på insidan
    block('metal', 2.46, 1.02, -10.82, 2.74, 1.24, -10.23); block('dark', 2.45, 1.05, -10.79, 2.46, 1.21, -10.26); block('pipe', 2.425, 1.2, -10.62, 2.45, 1.215, -10.43);
    block('metal', 2.74, 1.0, -10.8, 2.98, 1.02, -10.25); block('dark', 2.98, 1.02, -10.8, 2.99, 1.05, -10.25);
    cyl('ceramic', 0.08, 0.012, 2.86, 1.027, -10.63, 0, 0, 16); block('board', 2.81, 1.033, -10.68, 2.91, 1.06, -10.58); sph('veg1', 0.02, 2.88, 1.07, -10.62);
    cyl('ceramic', 0.035, 0.08, 2.86, 1.06, -10.36, 0, 0, 12); cyl('coffee', 0.03, 0.004, 2.86, 1.1, -10.36, 0, 0, 12);
    // koj längs östväggen
    block('metal', 3.95, 0, -12.05, 4.68, 0.36, -10.15); block('fabricLight', 3.98, 0.36, -12.02, 4.66, 0.48, -10.18);
    block('blanket', 3.97, 0.48, -11.35, 4.67, 0.54, -10.17); block('blanket', 3.96, 0.3, -11.35, 3.98, 0.54, -10.17);
    sph('fabricLight', 0.2, 4.32, 0.58, -11.78, 1.4, 0.4, 0.8); col(3.95, 0, -12.05, 4.7, 0.6, -10.15);
    block('metal', 4.2, 1.45, -12.08, 4.68, 1.48, -11.2); block('book2', 4.3, 1.48, -12.05, 4.34, 1.7, -11.85); block('book1', 4.35, 1.48, -12.05, 4.38, 1.66, -11.88);
    block('fabricLight', 4.4, 1.48, -11.7, 4.62, 1.53, -11.4);                                        // notblad i en hög
    // pall och notställ
    cyl('pipe', 0.035, 0.44, 3.3, 0.22, -9.72, 0, 0, 8); cyl('fabric2', 0.17, 0.06, 3.3, 0.47, -9.72, 0, 0, 16); cyl('dark', 0.2, 0.02, 3.3, 0.01, -9.72, 0, 0, 16);
    col(3.12, 0, -9.9, 3.48, 0.5, -9.54);
    cyl('pipe', 0.012, 1.1, 3.05, 0.55, -11.7, 0, 0, 6); put('dark', G.box(0.4, 0.28, 0.02), 3.05, 1.18, -11.66, -0.5, 0.5, 0); block('dark', 2.9, 0, -11.85, 3.2, 0.02, -11.55);
    // droppflaska på krok vid sydväggen
    block('metal', 3.86, 1.78, -9.3, 3.9, 1.81, -9.16); block('metal', 3.86, 1.72, -9.18, 3.9, 1.81, -9.16);
    cyl('water', 0.065, 0.26, 3.88, 1.55, -9.42, 0, 0, 14); cyl('dark', 0.03, 0.05, 3.88, 1.395, -9.42, 0, 0, 10); cyl('pipe', 0.005, 0.18, 3.88, 1.28, -9.42, 0, 0, 5);
    block('metal', 3.85, 1.67, -9.45, 3.91, 1.69, -9.39);
    paper('drip', 0.1, 0.047, 3.88, 1.55, -9.487, PI);
    // lampa i taket
    cyl('dark', 0.11, 0.05, 3.7, 2.475, -10.7, 0, 0, 14); put('lampWarm', new THREE.SphereGeometry(0.07, 12, 8), 3.7, 2.38, -10.7);
    for (i = 0; i < 4; i++) put('pipe', G.box(0.008, 0.12, 0.008), 3.7 + Math.cos(i * PI / 2) * 0.08, 2.39, -10.7 + Math.sin(i * PI / 2) * 0.08);
    // varmt flimrande lysrör: armatur
    block('dark', -0.26, 2.44, -5.68, 0.26, 2.47, -4.02);
    var mats = {
      walls: M.panel({ tint: 0x9aa3aa, grime: 1 }), trim: M.plastic({ tint: 0x4c535b }), ceil: M.metal({ tint: 0x565d66 }),
      floorA: M.deck({ tint: 0x3a4048 }), floorB: M.floorGrate({ tint: 0x7c848c }),
      metal: M.hull({ tint: 0x6c747d }), pipe: M.metal({ tint: 0x7d858d }), dark: M.plastic({ tint: 0x262a31 }), hull: M.hull({ tint: 0x8a9299 }), crate: M.hull({ tint: 0xc9a23a }),
      fabric: M.fabric({ tint: 0x2f6470 }), fabric2: M.fabric({ tint: 0xb5622a }), fabricLight: M.fabric({ tint: 0xd8d4c8 }),
      glass: M.glass({ tint: 0x9fd8ff, opacity: 0.07 }),
      ceramic: M.plastic({ tint: 0xe9e4da }), coffee: M.plastic({ tint: 0x2a1408 }), book1: M.fabric({ tint: 0x7a2a2a }), book2: M.fabric({ tint: 0x2a4a7a }), book3: M.fabric({ tint: 0xc9a23a }),
      blanket: M.fabric({ tint: 0x6a5a8a }), plush: M.fabric({ tint: 0xb08a5a }), board: M.plastic({ tint: 0x9a6a3a }), veg1: M.plastic({ tint: 0xc0301e }), veg2: M.plastic({ tint: 0xd8b030 }),
      soil: M.fabric({ tint: 0x3a2618 }), plant: M.plastic({ tint: 0x3f8a3a }), plant2: M.plastic({ tint: 0x6aa84a }),
      brigWall: M.panel({ tint: 0x8c7c6c, grime: 1 }), water: M.plastic({ tint: 0x8fd0ff }), lampWarm: M.emissive({ color: 0xffb060, power: 1.2 }),
      grow: M.emissive({ color: 0xff5ae0, power: 1.25 }), hob: M.emissive({ color: 0xff5a1a, power: 1.1 }), lamp: M.emissive({ color: 0xffd9a0, power: 1.3 }),
      paper: paperMat(),
      stripFlicker: M.lightStrip({ color: 0xffe2b8 }).clone(),
      stripWarm: M.lightStrip({ color: 0xffe2b8 }).clone(), stripCyan: M.lightStrip({ color: 0x59d8ff }).clone(), stripAmber: M.emissive({ color: 0xffa030, power: 1.05 }), stripRed: M.emissive({ color: 0xff4030, power: 1.05 })
    };
    Object.keys(B).forEach(function (k) {
      var mesh = new THREE.Mesh(G.merge(B[k]), mats[k] || mats.metal); mesh.name = 'ship:' + k;
      if (k === 'glass') mesh.renderOrder = 5;
      group.add(mesh); meshes[k] = mesh;
    });

    // ---- skärmar
    function screen(draw, w, h, x, y, z, rx, ry, o) { var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), M.screen(draw, o)); m.position.set(x, y, z); m.rotation.order = 'YXZ'; m.rotation.set(rx || 0, ry || 0, 0); group.add(m); return m; }
    var S = fx.screens;
    screen(drawTuner, 1.15, 0.5, 0, 1.19, -14.525, -0.62, 0, { w: 512, h: 256, fps: 12 });
    screen(drawRadar, 0.5, 0.5, -1.05, 1.19, -14.525, -0.62, 0, { fps: 10 });
    screen(drawStarmap, 0.5, 0.5, 1.05, 1.19, -14.525, -0.62, 0, { fps: 6 });
    screen(drawTuner, 1.3, 0.62, -2.235, 1.5, -11.15, 0, PI / 2, { w: 512, h: 256, fps: 12 });
    screen(S.textScroll(['REAKTOR 71 %', 'KYLNING OK', 'SYRE 98 %', 'TRYCK 101 kPa', 'SKROV HELT', 'TYNGD 1,0 g', 'BRÄNSLE 72 %', 'LIVSUPPEHÅLL OK', 'ANTENN UTFÄLLD', 'BRIGG: OLÅST', 'JAZZ: JA']), 0.62, 0.62, 1.38, 1.5, -10.265, 0, PI, { fps: 8 });
    screen(S.status('Fart', function () { return Math.round(HR.player.speed) + ' e/s'; }, { color: '#7fd6ff' }), 0.62, 0.62, 2.08, 1.5, -10.265, 0, PI, { fps: 4 });
    screen(drawMail, 0.6, 0.6, -2.85, 1.5, -8.83, 0, 0, { fps: 3 });
    screen(S.status('Byggkö', function () { var j = HR.build && HR.build.jobs ? HR.build.jobs() : []; return j && j.length ? Math.max(0.02, j[0].t || 0) : 'LEDIG'; }), 0.62, 0.62, 5.85, 1.72, -5.6, 0, -PI / 2, { fps: 4 });
    screen(S.textScroll(['DAGENS LUNCH:', 'ALGGRYTA', 'KAFFE: JA', 'MJÖLK: NEJ', 'DISK: NITS TUR', 'FILMKVÄLL 20.00', 'TVÄTT: FREDAG'], { color: '#ffb347' }), 0.6, 0.6, 3.04, 2.0, -0.6, 0, -PI / 2, { fps: 8 });
    screen(S.status('Last', function () { return cargo.frac; }, { color: '#8fe3a2' }), 0.6, 0.6, 2.55, 1.6, 3.67, 0, 0, { fps: 2 });
    screen(S.status('Slusstryck', function () { return lock.cycle > 0 ? 'SÄNKS' : '101 kPa'; }, { color: '#ff6b5e' }), 0.5, 0.5, 1.49, 1.6, 13.4, 0, -PI / 2, { fps: 3 });

    // ---- skyltar
    function sign(text, x, y, z, ry, o) { var m = G.label(text, o || { size: 0.13, color: '#ffb347', bg: '#0b101b', border: true }); m.position.set(x, y, z); m.rotation.y = ry || 0; group.add(m); return m; }
    sign('KORRIDOR', 0, 2.32, -10.015, PI); sign('COCKPIT', 0, 2.3, -9.585, 0); sign('HYTT', -0.985, 2.3, -6.6, PI / 2); sign('VERKSTAD', 0.985, 2.3, -6.6, -PI / 2);
    sign('MÄSS', 0, 2.3, -3.615, PI); sign('KORRIDOR', 0, 2.36, -3.185, 0); sign('LASTRUM', 0, 2.36, 3.185, PI); sign('MÄSS', 0, 2.42, 3.615, 0);
    sign('LUFTSLUSS', 0, 2.42, 11.585, PI); sign('LASTRUM', 0, 2.3, 12.015, 0); sign('KORRIDOR', -1.415, 2.3, -6.6, -PI / 2); sign('KORRIDOR', 1.415, 2.3, -6.6, PI / 2);
    sign('YTTERLUCKA', 0, 2.22, 14.785, PI, { size: 0.11, color: '#ff8a7a', bg: '#1a0b0b', border: true });
    sign('MOTTAGARE', -2.235, 1.93, -11.15, PI / 2, { size: 0.08, color: '#7fd6ff' });
    sign('FRAKTARE LYSSNAREN\nREG. SE-4462', -1.9, 1.75, -3.185, 0, { size: 0.12, color: '#e9e6dc', bg: '#0b101b', border: true });
    sign('BYGGBÄNK', 5.855, 2.36, -7.2, -PI / 2, { size: 0.09, color: '#ffb347' });
    sign('POST', -2.85, 1.9, -8.83, 0, { size: 0.08, color: '#7fd6ff' });
    sign('BRIGG', 2.485, 2.3, -11.55, -PI / 2, { size: 0.12, color: '#ffb347', bg: '#0b101b', border: true });
    sign('MATLUCKA', 2.435, 1.3, -10.52, -PI / 2, { size: 0.045, color: '#e9e6dc' });

    // ---- dörrar (skjutdörrar i väggskarven)
    var doorMat = M.hull({ tint: 0xa9b0b6 });
    door.mesh = new THREE.Mesh(G.merge([{ geometry: G.box(1.24, 2.12, 0.08) }, { geometry: G.box(0.5, 0.5, 0.1), position: [0, 0.45, 0] }]), doorMat); door.mesh.position.set(0, 1.06, -9.8); group.add(door.mesh);
    var dl = new THREE.Mesh(G.merge([{ geometry: G.box(0.9, 0.04, 0.1), position: [0, 0.2, 0] }, { geometry: G.box(0.9, 0.04, 0.1), position: [0, -0.5, 0] }]), mats.stripAmber); door.mesh.add(dl);
    lock.a = new THREE.Mesh(G.box(0.62, 2.12, 0.08), doorMat); lock.a.position.set(-0.31, 1.06, 11.8); group.add(lock.a);
    lock.b = new THREE.Mesh(G.box(0.62, 2.12, 0.08), doorMat); lock.b.position.set(0.31, 1.06, 11.8); group.add(lock.b);
    var ls = new THREE.Mesh(G.merge([{ geometry: G.box(0.03, 1.5, 0.1), position: [0.27, 0, 0] }]), mats.stripRed); lock.a.add(ls);
    var ls2 = new THREE.Mesh(ls.geometry, mats.stripRed); ls2.position.x = -0.54; lock.b.add(ls2);
    // briggens skjutdörr: glas i ram + handskriven lapp (glider söderut på cellsidan)
    brig.mesh = new THREE.Group(); brig.mesh.position.set(2.78, 0, -11.55); group.add(brig.mesh);
    var bf = new THREE.Mesh(G.merge([{ geometry: G.box(0.05, 2.08, 0.05), position: [0, 1.04, -0.5] }, { geometry: G.box(0.05, 2.08, 0.05), position: [0, 1.04, 0.5] },
      { geometry: G.box(0.05, 0.05, 1.05), position: [0, 2.06, 0] }, { geometry: G.box(0.05, 0.12, 1.05), position: [0, 0.06, 0] }, { geometry: G.box(0.03, 0.03, 1.0), position: [0, 1.05, 0] },
      { geometry: G.box(0.1, 0.22, 0.03), position: [-0.03, 1.05, -0.4] }]), M.metal({ tint: 0xb08850, brushed: true }));
    var bg = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.95), M.glass({ tint: 0xffd9a0, opacity: 0.1, side: THREE.DoubleSide })); bg.position.set(0, 1.07, 0); bg.rotation.y = PI / 2; bg.renderOrder = 5;
    var nc = ATLAS.brigNote, bn = new THREE.Mesh(G.merge([{ geometry: new THREE.PlaneGeometry(0.2, 0.15), uv: [nc[2] / 1024, nc[3] / 1024, nc[0] / 1024, 1 - (nc[1] + nc[3]) / 1024] }]), mats.paper);
    bn.position.set(-0.032, 1.45, 0.12); bn.rotation.set(0, -PI / 2, 0.06);
    brig.mesh.add(bf); brig.mesh.add(bg); brig.mesh.add(bn);
    cols.push(door.col, lock.col, brig.col);

    // ---- holobord
    holo.group = new THREE.Group(); holo.group.position.set(0, 0.86, 0); group.add(holo.group);
    tryCall(function () {
      holo.galaxy = fx.holoGalaxy(0.62, { color: 0x7fd6ff }); holo.galaxy.object.position.y = 0.62; holo.galaxy.object.rotation.x = 0.32; holo.group.add(holo.galaxy.object);
      var ring = fx.holoRing(0.86, { color: 0x59d8ff }); ring.object.position.y = 0.03; holo.group.add(ring.object);
      holo.planet = fx.holoPlanet(0.3, { color: 0xffb347 }); holo.planet.object.position.y = 0.72; holo.planet.object.visible = false; holo.group.add(holo.planet.object);
    });
    tryCall(function () {
      var h2 = fx.hologram(new THREE.TorusKnotGeometry(0.11, 0.035, 72, 8), { color: 0xffb347 }); h2.object.position.set(5.45, 1.38, -6.6); group.add(h2.object); holo.spin = h2.object;
    });

    // ---- lådor i lastrummet (speglar HR.inv.used()/capacity())
    var cg = G.box(0.96, 0.96, 0.96), cm = M.hull({ tint: 0xffffff }), N = 48, r = U.rng('ship-cargo');
    cargo.mesh = new THREE.InstancedMesh(cg, cm, N); cargo.mesh.name = 'ship:cargo'; cargo.mesh.frustumCulled = false;
    var pal = [0xc9a23a, 0x3f7a5a, 0x8a5a3a, 0x4a6a8a, 0x9a9a92, 0xb5622a];
    for (i = 0; i < N; i++) {
      var ci = (i / 2) | 0, side = ci % 2 ? 1 : -1, cc = (ci / 2) | 0, row = 5 - (cc % 6), cx2 = (cc / 6) | 0, lvl = i % 2;
      var x = side * (3.85 - cx2 * 1.06), z = 5.3 + row * 1.06, rot = (r() - 0.5) * 0.12;
      cargo.slots.push({ x: x + (r() - 0.5) * 0.04, y: 0.48 + lvl * 0.96, z: z + (r() - 0.5) * 0.04, rot: rot });
      cargo.mesh.setColorAt(i, _c.setHex(pal[(r() * pal.length) | 0]).multiplyScalar(0.8 + r() * 0.3));
      if (!lvl) { var cl = [x - 0.5, -100, z - 0.5, x + 0.5, -100, z + 0.5]; cargo.cols.push(cl); cols.push(cl); }
    }
    cargo.mesh.count = 0; group.add(cargo.mesh);

    // ---- ljus (6 punktljus) och stämning
    function light(c, k, dist, x, y, z) { var l = new THREE.PointLight(c, k, dist, 1.5); l.position.set(x, y, z); group.add(l); live.lights.push({ l: l, k: k, c: l.color.clone() }); return l; }
    light(0x9fc4ff, 0.6, 8, 0, 2.3, -12.3); live.corr = light(0xffd9a8, 0.75, 8.5, 0, 2.2, -5.2); light(0xffb070, 0.55, 6.5, -3.5, 2.1, -6.8);
    light(0xffe6c0, 0.85, 7.5, 3.9, 2.3, -6.6); light(0xa9e2ff, 0.85, 9.5, 0, 2.3, 0); lock.lamp = light(0xe6ecff, 0.95, 14, 0, 3.1, 8.6);
    if (!HR.lowPower) light(0xffa860, 0.38, 3.4, 3.7, 2.2, -10.7);                     // briggens dunkla varma lampa
    tryCall(function () {
      var sv = fx.steamVent({ height: 1.3, rate: 0.5 }); sv.object.position.set(-0.8, 0.05, -4.0); group.add(sv.object);
      var sv2 = fx.steamVent({ height: 1.8, rate: 0.4 }); sv2.object.position.set(4.1, 0.05, 11.2); group.add(sv2.object);
      var sv3 = fx.steamVent({ height: 1.5, rate: 0.9 }); sv3.object.position.set(1.0, 0.5, 14.3); group.add(sv3.object); lock.steam = sv3.object; sv3.object.visible = false;
      var dm = fx.dustMotes([-4.3, 0.2, 3.8, 4.3, 3.4, 11.4], { count: HR.lowPower ? 70 : 150 }); group.add(dm.object);
      var dm2 = fx.dustMotes([-3.3, 0.3, -3.0, 3.3, 2.7, 3.0], { count: HR.lowPower ? 40 : 90, color: 0x9fdcff }); group.add(dm2.object);
      var g1 = fx.glow({ color: 0x59d8ff, size: 2.2, opacity: 0.35 }); g1.position.set(0, 1.5, 0); group.add(g1);
      var g2 = fx.glow({ color: 0xff3020, size: 0.5, opacity: 0.8 }); g2.position.set(-0.6, 0.7, -20.3); group.add(g2);
      var g3 = fx.glow({ color: 0x30ff60, size: 0.5, opacity: 0.8 }); g3.position.set(0.6, 0.7, -20.3); group.add(g3);
    });
    tryCall(function () {
      var gl = fx.glow({ color: 0xff5ae0, size: 1.6, opacity: 0.32 }); gl.position.set(-2.3, 1.2, -2.95); group.add(gl);
      var gl2 = fx.glow({ color: 0xffd9a0, size: 0.6, opacity: 0.5 }); gl2.position.set(-2.2, 1.08, -8.62); group.add(gl2);
      var gl3 = fx.glow({ color: 0xffa860, size: 1.1, opacity: 0.45 }); gl3.position.set(3.7, 2.36, -10.7); group.add(gl3);
      var pot = fx.steamVent({ height: 0.7, rate: 0.55 }); pot.object.position.set(3.15, 1.14, 0.2); group.add(pot.object);
      var cof = fx.steamVent({ height: 0.6, rate: 1.4 }); cof.object.position.set(3.0, 1.2, -2.0); cof.object.visible = false; group.add(cof.object); live.coffeeSteam = cof.object;
      live.alarmGlow = []; for (var ai = 0; ai < 3; ai++) { var ag = fx.glow({ color: 0xff2a1a, size: 2.6, opacity: 0 }); ag.position.set([0, 0, 0][ai], 2.3, [-12.3, -0.2, 8][ai]); ag.visible = false; group.add(ag); live.alarmGlow.push(ag); }
    });
    live.strips = ['stripWarm', 'stripCyan', 'stripFlicker'].map(function (k) { return mats[k] && { m: mats[k], c: mats[k].color.clone() }; }).filter(Boolean);
    live.flick = mats.stripFlicker;
    built = true;
    refreshCargo(true);
  }
  function buildFallback(group) {                       // om fxkit saknas: ett enkelt upplyst golv så att inget kastar
    var m = new THREE.Mesh(new THREE.BoxGeometry(11, 0.2, 31), new THREE.MeshStandardMaterial({ color: 0x3a4048 })); m.position.set(0, -0.1, 0); group.add(m);
    var l = new THREE.PointLight(0xffe2b8, 1, 40, 1); l.position.set(0, 2.4, 0); group.add(l); place.ambient = 0.6; built = true;
  }

  // ------------------------------------------------------------------ lastrummets lådor
  function refreshCargo(force) {
    if (!cargo.mesh) return;
    var inv = HR.inv, used = 0, cap = 0;
    try { if (inv && inv.used) { used = inv.used() || 0; cap = inv.capacity() || 0; } } catch (e) {}
    var f = cap > 0 ? U.clamp(used / cap, 0, 1) : 0, N = cargo.slots.length, n = used > 0 ? Math.max(1, Math.round(f * N)) : 0;
    cargo.frac = f;
    if (n === cargo.n && !force) return;
    if (!force && cargo.n >= 0 && n > cargo.n) { for (var di = cargo.n; di < n; di++) live.drops.push({ i: di, t: -(di - cargo.n) * 0.18 }); if (curRoom === 'cargo' && HR.audio && HR.audio.blip) tryCall(function () { HR.audio.blip('tick'); }); }
    cargo.n = n;
    for (var i = 0; i < n; i++) { var s = cargo.slots[i], dropping = false; for (var dj = 0; dj < live.drops.length; dj++) if (live.drops[dj].i === i) dropping = true; _q.setFromAxisAngle(_v.set(0, 1, 0), s.rot); _m.compose(_v.set(s.x, s.y + (dropping ? 1.6 : 0), s.z), _q, _vOne); cargo.mesh.setMatrixAt(i, _m); }
    cargo.mesh.count = n; cargo.mesh.instanceMatrix.needsUpdate = true; if (cargo.mesh.instanceColor) cargo.mesh.instanceColor.needsUpdate = true;
    for (var c = 0; c < cargo.cols.length; c++) { var lv = Math.min(2, Math.max(0, n - c * 2)), b = cargo.cols[c]; if (lv) { b[1] = 0; b[4] = lv * 0.96; } else { b[1] = -100; b[4] = -100; } }
  }
  var _vOne = new THREE.Vector3(1, 1, 1);

  // ------------------------------------------------------------------ handlingar
  function sit() {
    if (!HR.walk || !HR.walk.place || HR.walk.place.id !== 'ship') return false;
    var L = landed();
    if (L && HR.landing && HR.landing.takeOff) { tryCall(function () { HR.landing.takeOff(); }); return true; }
    HR.leavePlace(); return true;
  }
  var stands = +HR.save.get('ship.stands', 0) || 0;
  function standUp() {
    var ok = HR.enterPlace('ship', { spawn: 'seat' });
    if (ok !== false && stands < 99) { stands++; HR.save.set('ship.stands', stands); }
    return ok;
  }
  function brigDoor(open) {
    if (open == null) return brig.want > 0.5;
    var w = open ? 1 : 0;
    if (!w && brig.want > 0.5 && HR.walk && HR.walk.active && HR.walk.place === place) {     // stäng inte på någon som står i öppningen
      var p = HR.walk.pos; if (p.x > 2.2 && p.x < 3.1 && p.z > -12.1 && p.z < -11.0) return true;
    }
    if (w !== brig.want) {
      brig.want = w;
      if (HR.audio && HR.audio.blip) tryCall(function () { HR.audio.blip(w ? 'open' : 'close'); });
      HR.bus.emit('ship:brig', { open: !!w });
    }
    return w > 0.5;
  }
  function useBrig() {                                  // brig.js (HR.brig) sköter samtalet via 'interact'; utan den: dörren
    if (HR.brig) return;
    brigDoor(!(brig.want > 0.5));
  }
  function useRadio() {
    var p = HR.ui.panel && HR.ui.panel('tuner');
    if (p) { p.open(); HR.say('Det här är mottagaren. Dra i ratten för att byta frekvens. Idris hör skillnaden innan mätaren gör det.', { key: 'ship:radio' }); }
    else HR.ui.toast('Mottagaren svarar inte just nu.', 'warn');
  }
  function useDoor() {
    var w = HR.walk.pos;
    if (door.want > 0.5 && Math.abs(w.x) < 0.95 && Math.abs(w.z + 9.8) < 0.6) { HR.ui.toast('Du står i dörröppningen.'); return; }
    door.want = door.want > 0.5 ? 0 : 1;
    HR.bus.emit('ship:door', { id: 'corridor-door', open: door.want > 0.5 });
  }
  function useBench() {
    if (HR.build) HR.build.atWorkbench = true;
    if (HR.workbench) tryCall(function () { HR.workbench.open(); });
    else if (HR.build && HR.build.open) tryCall(function () { HR.build.open(); });
    else HR.ui.toast('Byggbänken är inte inkopplad än.', 'warn');
  }
  function lockDest() {
    var L = landed();
    if (L) { var pid = L.placeId || (L.site && L.site.placeId), sp = (L.site && L.site.spawn) || 'ramp'; if (pid && HR.places.get(pid)) return { id: pid, spawn: sp, name: (L.site && L.site.label) || 'ytan' }; return null; }
    return HR.places.get('hull') ? { id: 'hull', spawn: 'airlock', name: 'skrovet' } : null;
  }
  function useAirlock() {
    if (lock.cycle > 0) return;
    var d = lockDest();
    if (!d) { HR.ui.toast(landed() ? 'Ytterluckan är spärrad: ingen landningsplats utanför.' : 'Ytterluckan är spärrad just nu.', 'warn'); return; }
    lock.dest = d; lock.cycle = 1.5;
    HR.ui.toast(landed() ? 'Luftslussen öppnar mot ' + d.name + ' …' : 'Luftslussen tömmer luften …');
    if (!landed()) HR.say('Utanför är det vakuum. Magnetstövlarna håller dig kvar på skrovet, och luckan tar dig in igen.', { key: 'ship:eva', tone: 'warn' });
  }

  // ------------------------------------------------------------------ holobordet: stjärnkarta
  function openHolo() {
    HR.say('Holobordet visar allt vi har kartlagt. Välj en prick och sätt kurs, eller öppna relationerna.', { key: 'ship:holo' });
    var el = HR.ui.el, sel = HR.state.target || null, timer = null, t0 = performance.now(), api;
    api = HR.ui.modal({ title: 'Holobordet: stjärnkarta', wide: true, onClose: function () { if (timer) clearInterval(timer); timer = null; }, build: function (body) {
      var cv = el('canvas', { class: 'ship-map', width: 720, height: 440 }), ctx = cv.getContext('2d');
      HR.ui.help(cv, 'Stjärnkartan sedd uppifrån. Tryck på en prick för att välja den som mål.');
      var info = el('div', { class: 'ship-info' }), chips = el('div', { class: 'ship-chips' });
      var go = el('button', { class: 'btn pri', type: 'button', text: 'Sätt dig och flyg dit' }), mark = el('button', { class: 'btn', type: 'button', text: 'Markera som mål' });
      var rel = el('button', { class: 'btn', type: 'button', text: 'Relationer' }), log = el('button', { class: 'btn', type: 'button', text: 'Loggbok' });
      HR.ui.help(go, 'Sätter dig i pilotstolen och låter autopiloten flyga till det valda målet.');
      HR.ui.help(mark, 'Gör det valda objektet till ditt mål. Det syns på kartan och i cockpit.');
      HR.ui.help(rel, 'Visar hur varje folk och fraktion ser på dig.'); HR.ui.help(log, 'Öppnar loggboken med upptäckter och uppdrag.');
      function show() {
        if (!sel) { info.textContent = 'Inget valt. Tryck på en prick på kartan eller på ett namn nedan.'; go.disabled = mark.disabled = true; return; }
        var d = sel.position.distanceTo(HR.player.position);
        info.innerHTML = ''; info.appendChild(el('b', { text: sel.name || sel.id })); info.appendChild(document.createTextNode(' · ' + (KIND_SV[kindOf(sel)] || 'objekt') + ' · ' + fmtDist(d) + ' enheter bort' + (sel.real === false ? ' · fiktion' : '')));
        go.disabled = mark.disabled = false;
      }
      function pick(e) { sel = e; HR.select(e); show(); }
      cv.addEventListener('click', function (ev) {
        var r = cv.getBoundingClientRect(), x = (ev.clientX - r.left) * cv.width / r.width, y = (ev.clientY - r.top) * cv.height / r.height, best = null, bd = 34 * 34;
        for (var i = 0; i < mapHits.length; i += 3) { var dx = mapHits[i + 1] - x, dy = mapHits[i + 2] - y, d2 = dx * dx + dy * dy; if (d2 < bd) { bd = d2; best = mapHits[i]; } }
        if (best) pick(best);
      });
      go.addEventListener('click', function () {
        if (!sel) return; var e = sel; api.close(); HR.select(e);
        if (landed()) { HR.ui.toast('Vi står på marken. Lyft först, så tar autopiloten över.'); return; }
        if (sit()) HR.flyTo(e);
      });
      mark.addEventListener('click', function () { if (sel) { HR.select(sel); HR.ui.toast('Mål: ' + (sel.name || sel.id), 'ok'); } });
      rel.addEventListener('click', function () { api.close(); if (HR.dialog && HR.dialog.openRelations) tryCall(function () { HR.dialog.openRelations(); }); else HR.ui.toast('Relationerna är inte tillgängliga.', 'warn'); });
      log.addEventListener('click', function () { api.close(); var p = HR.ui.panel('log'); if (p) p.open(); else HR.ui.toast('Loggboken är inte tillgänglig.', 'warn'); });
      var near = HR.world.list.filter(function (e) { return e.active && e.marker !== false && e.name; }).sort(function (a, b) { return a.position.distanceTo(HR.player.position) - b.position.distanceTo(HR.player.position); }).slice(0, 10);
      near.forEach(function (e) {
        var b = el('button', { class: 'ship-chip', type: 'button' }, [el('i', { style: { background: colOf(e) } }), el('span', { text: e.name })]);
        HR.ui.help(b, 'Väljer ' + e.name + ' som mål.'); b.addEventListener('click', function () { pick(e); }); chips.appendChild(b);
      });
      body.appendChild(cv); body.appendChild(info); body.appendChild(el('div', { class: 'ship-row' }, [go, mark]));
      body.appendChild(el('div', { class: 'ship-h', text: 'Närmast' })); body.appendChild(chips); body.appendChild(el('div', { class: 'ship-row' }, [rel, log]));
      function draw() { try { drawMap(ctx, (performance.now() - t0) / 1000, cv.width, cv.height, true); } catch (e) {} }
      draw(); show(); timer = setInterval(draw, 160);
    } });
  }

  // ------------------------------------------------------------------ kojen: vila, spara, post
  var fadeEl = null;
  function fade() {
    if (!fadeEl) { fadeEl = HR.ui.el('div', { class: 'ship-fade' }); (HR.ui.fx || document.body).appendChild(fadeEl); }
    fadeEl.classList.remove('on'); void fadeEl.offsetWidth; fadeEl.classList.add('on');
  }
  function rest(quiet) {
    var P = HR.player;
    HR.save.set('pos', { p: P.position.toArray(), q: P.quaternion.toArray() });
    HR.save.set('ship.rests', (HR.save.get('ship.rests', 0) || 0) + 1);
    if (!quiet) fade(); HR.bus.emit('ship:rest', {});
    HR.ui.toast('Du har sovit. Läget är sparat.', 'ok');
  }
  function openBunk() {
    var el = HR.ui.el, api;
    api = HR.ui.modal({ title: 'Hytten', build: function (body) {
      var sleep = el('button', { class: 'btn pri', type: 'button', text: 'Sov till morgonen' });
      HR.ui.help(sleep, 'Du sover en natt i kojen. Tiden går fram till nästa morgon, och läget och dina framsteg sparas.');
      sleep.addEventListener('click', function () { api.close(); sleepNow(); });
      var log = el('button', { class: 'btn', type: 'button', text: 'Läs loggboken' }); HR.ui.help(log, 'Öppnar loggboken med upptäckter och uppdrag.');
      log.addEventListener('click', function () { api.close(); var p = HR.ui.panel('log'); if (p) p.open(); else HR.ui.toast('Loggboken är inte tillgänglig.', 'warn'); });
      body.appendChild(el('p', { class: 'ship-p', text: 'Din koj. Här kan du sova, spara och läsa posten. Ombord är det dag ' + (HR.save.get('ship.day', 1) || 1) + '.' }));
      body.appendChild(el('div', { class: 'ship-row' }, [sleep, log]));
      body.appendChild(el('div', { class: 'ship-h', text: 'Post' }));
      var list = mailList(), box = el('div', { class: 'ship-mail' });
      if (!list.length) box.appendChild(el('p', { class: 'ship-p dim', text: 'Ingen post.' }));
      list.forEach(function (m) {
        var txt = el('div', { class: 'ship-mtxt hide', text: m.text || '' });
        var head = el('button', { class: 'ship-mhead' + (mailRead[m.id] ? '' : ' new'), type: 'button' }, [el('b', { text: m.subject || '(utan ämne)' }), el('span', { text: m.from || '' })]);
        HR.ui.help(head, 'Öppnar brevet från ' + (m.from || 'okänd avsändare') + '.');
        head.addEventListener('click', function () {
          txt.classList.toggle('hide');
          if (!mailRead[m.id]) { mailRead[m.id] = 1; HR.save.set('ship.mail', mailRead); head.classList.remove('new'); HR.bus.emit('ship:mail', { id: m.id }); }
        });
        box.appendChild(head); box.appendChild(txt);
      });
      body.appendChild(box);
    } });
  }

  // ------------------------------------------------------------------ sömn: tona ut, tiden går, ADA:s morgonrad
  var MORNING = ['God morgon. Dag %d ombord. Kaffet är på, och inget larm gick i natt.', 'God morgon. Reaktorn har gått jämnt hela natten. Tove är redan i verkstaden.',
    'Dag %d. Jag har hållit kursen och sparat läget medan du sov.', 'God morgon. Mottagaren lyssnade hela natten. Inget nytt än, men vi fortsätter.',
    'Dag %d. Nit har ätit upp kexen igen. Annars lugnt ombord.', 'God morgon. Växterna i mässen har fått sitt ljus. Det har du också nu.'];
  var sleepEl = null;
  function sleepNow() {
    if (live.sleeping) return; live.sleeping = true;
    var day = (HR.save.get('ship.day', 1) || 1) + 1;
    if (!sleepEl) { sleepEl = HR.ui.el('div', { class: 'ship-sleep' }, [HR.ui.el('div', { class: 'ship-sleep-t' }), HR.ui.el('div', { class: 'ship-sleep-s' })]); (HR.ui.fx || document.body).appendChild(sleepEl); }
    var t1 = sleepEl.firstChild, t2 = sleepEl.lastChild;
    t1.textContent = 'Du sover …'; t2.textContent = ''; sleepEl.classList.remove('out'); sleepEl.classList.add('on');
    if (HR.audio && HR.audio.blip) tryCall(function () { HR.audio.blip('close'); });
    setTimeout(function () {
      tryCall(function () {
        HR.save.set('ship.day', day); rest(true);
        if (HR.walk && HR.walk.active && HR.walk.place === place) { HR.walk.teleport(new THREE.Vector3(-3.2, 0, -6.4), -PI / 2 - 0.3); HR.walk.pitch = 0; }
      });
      t1.textContent = 'Dag ' + day; t2.textContent = '07:00 · skeppstid';
    }, 1900);
    setTimeout(function () { sleepEl.classList.add('out'); if (HR.audio && HR.audio.blip) tryCall(function () { HR.audio.blip('open'); }); }, 4300);
    setTimeout(function () {
      sleepEl.classList.remove('on'); sleepEl.classList.remove('out'); live.sleeping = false;
      HR.say(MORNING[day % MORNING.length].replace('%d', day), { key: 'ship:morning:' + day });
    }, 5600);
  }

  // ------------------------------------------------------------------ brytare, larmtest, pentry, fönsterplats
  function toggleLights() {
    live.lightsOn = !live.lightsOn;
    if (HR.audio && HR.audio.blip) tryCall(function () { HR.audio.blip('click'); });
    if (!live.lightsOn) HR.say('Lamporna är släckta. Nödlisterna vid golvet lyser kvar.', { key: 'ship:lightsoff' });
  }
  function alarmTest() {
    if (live.alarm > 0) return;
    live.alarm = 5.2; live.alarmBeep = 0;
    HR.ui.toast('Larmtest pågår …', 'warn');
  }
  var COFFEE = ['Kaffet är klart. Det luktar lite bränt, som vanligt.', 'En kopp till. Maskinen gurglar nöjt.', 'Kaffet är klart. Någon har gömt mjölken igen.'];
  var coffeeN = 0;
  function brewCoffee() {
    if (live.coffee > 0) return;
    live.coffee = 5;
    if (live.coffeeSteam) live.coffeeSteam.visible = true;
    if (HR.audio && HR.audio.blip) tryCall(function () { HR.audio.blip('ok'); });
    HR.ui.toast(COFFEE[coffeeN++ % COFFEE.length], 'ok');
  }
  function sitWindow() {
    var W = HR.walk; if (!W || !W.active) return;
    if (!live.seat) live.eye0 = W.eye;
    live.seat = { x: 1.95, z: -13.42 };
    W.teleport(new THREE.Vector3(live.seat.x, 0, live.seat.z), -PI / 2); W.pitch = 0.04; W.eye = 1.15;
    var L = landed(), tg = HR.state.target;
    HR.say(L ? 'Utsikten från styrbord. Vi står på marken, så det är ytan du ser.' : tg ? 'Utsikten från styrbord. Någonstans där ute ligger ' + (tg.name || tg.id) + '.' : 'Utsikten från styrbord. Ingen kurs satt, bara stjärnorna. Gå för att resa dig.', { key: 'ship:window:' + (tg ? tg.id : L ? 'land' : 'none') });
  }
  function standFromWindow() { if (!live.seat) return; live.seat = null; if (HR.walk) HR.walk.eye = live.eye0 || 1.65; }
  function liveUpdate(dt, t) {
    var W = HR.walk, i;
    if (live.seat && W) { var dx = W.pos.x - live.seat.x, dz = W.pos.z - live.seat.z; if (dx * dx + dz * dz > 0.06) standFromWindow(); }
    if (live.coffee > 0) { live.coffee -= dt; if (live.coffee <= 0 && live.coffeeSteam) live.coffeeSteam.visible = false; }
    // flimrande lysrör i korridoren: oftast stadigt, ibland ett ryck
    live.flkT -= dt;
    if (live.flkT <= 0) { if (live.flkB > 0) { live.flkB--; live.flkT = 0.03 + Math.random() * 0.09; live.flk = live.flk < 0.5 ? 1 : 0.12 + Math.random() * 0.2; } else { live.flk = 1; live.flkT = 2.5 + Math.random() * 6; live.flkB = 3 + (Math.random() * 9 | 0); } }
    var hum = live.flk * (0.96 + 0.04 * Math.sin(t * 50));
    live.dim = U.damp(live.dim, live.lightsOn ? 1 : 0.06, 5, dt);
    if (HR.hemiLight && place) HR.hemiLight.intensity = (place.ambient || 0.2) * (0.25 + 0.75 * live.dim);
    var al = 0;
    if (live.alarm > 0) {
      live.alarm -= dt; al = 0.5 + 0.5 * Math.sin(t * 9); live.alarmBeep -= dt;
      if (live.alarmBeep <= 0) { live.alarmBeep = 0.75; if (HR.audio && HR.audio.blip) tryCall(function () { HR.audio.blip('warn'); }); }
      if (live.alarm <= 0) { al = 0; HR.say('Larmtestet är klart. Sirener och nödljus fungerar.', { key: 'ship:alarmdone' }); HR.ui.toast('Larmtest godkänt.', 'ok'); }
    }
    var on = live.alarm > 0;
    for (i = 0; i < live.lights.length; i++) { var L = live.lights[i], k = L.k * live.dim * (L.l === live.corr ? 0.45 + 0.55 * hum : 1);
      if (on) { L.l.color.copy(L.c).lerp(_c.setRGB(1, 0.12, 0.06), 0.85); k = L.k * (0.35 + 0.9 * al); } else L.l.color.copy(L.c);
      L.l.intensity = k; }
    for (i = 0; i < live.strips.length; i++) { var st = live.strips[i], f = (on ? 0.25 : 0.12 + 0.88 * live.dim) * (st.m === live.flick ? hum : 1); st.m.color.copy(st.c).multiplyScalar(f); }
    for (i = 0; i < live.alarmGlow.length; i++) { var g = live.alarmGlow[i]; g.visible = on; if (on) g.material.opacity = 0.15 + 0.75 * al; }
    // nya lådor i lastrummet faller på plats
    for (i = live.drops.length - 1; i >= 0; i--) { var d = live.drops[i], sl = cargo.slots[d.i]; d.t += dt; if (!sl || d.i >= cargo.mesh.count) { live.drops.splice(i, 1); continue; }
      var T = 0.45, yo = d.t < T ? 1.6 * (1 - (d.t / T) * (d.t / T)) : Math.max(0, 0.06 * Math.sin((d.t - T) * 14) * Math.exp(-(d.t - T) * 7));
      _q.setFromAxisAngle(_v.set(0, 1, 0), sl.rot + (d.t < T ? (1 - d.t / T) * 0.4 : 0)); _m.compose(_v.set(sl.x, sl.y + yo, sl.z), _q, _vOne); cargo.mesh.setMatrixAt(d.i, _m); cargo.mesh.instanceMatrix.needsUpdate = true;
      if (d.t > 1.1) live.drops.splice(i, 1); }
  }

  // ------------------------------------------------------------------ platsens uppdatering
  function placeUpdate(dt, t) {
    if (!built) return;
    var w = HR.walk.pos, k;
    // korridordörren
    if (door.mesh) {
      door.k = U.damp(door.k, door.want, 7, dt); door.mesh.position.x = door.k * 1.22;
      hide(door.col, door.k > 0.5);
    }
    // briggens glasdörr
    if (brig.mesh) {
      brig.k = U.damp(brig.k, brig.want, 5, dt); brig.mesh.position.z = -11.55 + brig.k * 1.02;
      hide(brig.col, brig.k > 0.5);
    }
    // slussens innerdörr: öppnar av sig själv när man kommer nära
    if (lock.a) {
      var near = Math.abs(w.x) < 1.7 && Math.abs(w.z - 11.8) < 2.3 ? 1 : 0;
      lock.k = U.damp(lock.k, near, 6, dt); lock.a.position.x = -0.31 - lock.k * 0.62; lock.b.position.x = 0.31 + lock.k * 0.62;
      hide(lock.col, lock.k > 0.45);
    }
    if (lock.cycle > 0) {
      lock.cycle -= dt; if (lock.steam) lock.steam.visible = true;
      if (lock.cycle <= 0) {
        lock.cycle = 0; if (lock.steam) lock.steam.visible = false;
        var d = lock.dest; lock.dest = null;
        if (d && HR.places.get(d.id)) { HR.enterPlace(d.id, { spawn: d.spawn }); return; }
      }
    }
    if (holo.spin) holo.spin.rotation.y += dt * 0.7;
    liveUpdate(dt, t);
    slowT -= dt; if (slowT > 0) return; slowT = 0.25;
    if (iLights) iLights.label = live.lightsOn ? 'Släck lamporna' : 'Tänd lamporna';
    // byggbänken
    var dx = w.x - BENCH.x, dz = w.z - BENCH.z;
    if (HR.build) HR.build.atWorkbench = dx * dx + dz * dz < 6.25;
    // rum
    var r = roomAt(w.x, w.z);
    if (r !== curRoom) { var prev = curRoom; curRoom = r; api.room = r; HR.bus.emit('ship:room', { room: r, prev: prev }); }
    // etiketter
    var L = landed();
    if (iSeat) iSeat.label = L ? 'Lyft' : 'Sätt dig i pilotstolen';
    if (iDoor) iDoor.label = door.want > 0.5 ? 'Stäng dörren' : 'Öppna dörren till korridoren';
    var dest = lockDest(), lab = L ? (dest ? 'Gå ut: ' + dest.name : 'Luftslussen (spärrad)') : 'Gå ut på skrovet';
    if (iLock) iLock.label = lab; if (iLock2) iLock2.label = lab;
    // holobordet visar målet
    var tg = HR.state.target || null;
    if (tg !== holo.target && holo.galaxy) {
      holo.target = tg;
      if (holo.text) { tryCall(function () { holo.text.dispose(); }); holo.text = null; }
      holo.planet.object.visible = !!tg; holo.galaxy.object.position.y = tg ? 0.42 : 0.62; holo.galaxy.object.scale.setScalar(tg ? 0.8 : 1);
      if (tg) tryCall(function () {
        holo.text = HR.fx.holoText(String(tg.name || tg.id).toUpperCase().slice(0, 24) + '\n' + (KIND_SV[kindOf(tg)] || 'mål'), { size: 0.085, color: 0xffd9a0 });
        holo.text.object.position.y = 1.22; holo.group.add(holo.text.object);
      });
    }
    if (holo.text) holo.text.object.rotation.y = HR.walk.yaw;
    refreshCargo(false);
  }

  // ------------------------------------------------------------------ cockpitramen i flygläge (lager 1, skärmrymd)
  var frame = { mesh: null, on: HR.save.get('ship.frame', true) !== false, ox: 0, oy: 0, pq: new THREE.Quaternion(), has: false, w: 0, h: 0 };
  var CN = 36;
  function buildFrame() {
    var nV = (CN + 1) * 2 + 6 + 6 + 4, pos = new Float32Array(nV * 3), aE = new Float32Array(nV), aW = new Float32Array(nV), aK = new Float32Array(nV), aU = new Float32Array(nV), idx = [], i, o;
    for (i = 0; i < CN; i++) { o = i * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    o = (CN + 1) * 2; for (i = 0; i < 2; i++) { var b = o + i * 6; idx.push(b, b + 1, b + 3, b + 1, b + 4, b + 3, b + 1, b + 2, b + 4, b + 2, b + 5, b + 4); }
    o += 12; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aE', new THREE.BufferAttribute(aE, 1)); g.setAttribute('aW', new THREE.BufferAttribute(aW, 1));
    g.setAttribute('aK', new THREE.BufferAttribute(aK, 1)); g.setAttribute('aU', new THREE.BufferAttribute(aU, 1)); g.setIndex(idx);
    var mat = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uOff: { value: new THREE.Vector2() }, uTime: { value: 0 }, uGlow: { value: new THREE.Vector3(0.02, 0.03, 0.05) }, uBoost: { value: 0 } },
      vertexShader: 'attribute float aE; attribute float aW; attribute float aK; attribute float aU; uniform vec2 uOff; varying float vE; varying float vW; varying float vK; varying float vU; varying vec2 vP;\n' +
        'void main(){ vE = aE; vW = aW; vK = aK; vU = aU; vP = position.xy; gl_Position = vec4(position.xy + uOff, 0.0, 1.0); }',
      fragmentShader: 'precision mediump float; uniform float uTime; uniform vec3 uGlow; uniform float uBoost; varying float vE; varying float vW; varying float vK; varying float vU; varying vec2 vP;\n' +
        'float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }\n' +
        'void main(){ float d = vE * vW;' +                                              // px från glaskanten
        ' float a = clamp(d / 1.4, 0.0, 1.0);' +
        ' float grain = h1(floor(vP.x * 380.0) + floor(vP.y * 260.0) * 57.0) * 0.012;' +
        ' vec3 base = mix(vec3(0.050, 0.056, 0.068), vec3(0.016, 0.018, 0.024), clamp(d / 70.0, 0.0, 1.0)) + grain;' +
        ' vec3 c = base + (vec3(0.30, 0.38, 0.50) + uGlow * 3.0) * exp(-d / 2.2) * 0.55 + vec3(0.05, 0.065, 0.09) * exp(-d / 16.0);' +
        ' c -= 0.03 * smoothstep(5.0, 7.0, d) * (1.0 - smoothstep(8.0, 10.0, d));' +     // fals
        ' if (vK < 0.5) {' +                                                             // instrumentbrädans överkant
        '   float row = smoothstep(15.0, 17.0, d) * (1.0 - smoothstep(22.0, 24.0, d)); float cell = vU * 16.0; float id = floor(cell); float f = fract(cell);' +
        '   float on = step(0.42, h1(id + 3.0)) * step(abs(vU), 1.05); float bl = 0.65 + 0.35 * step(0.5, fract(uTime * (0.3 + h1(id) * 0.9) + h1(id + 9.0)));' +
        '   vec3 lc = h1(id + 5.0) > 0.62 ? vec3(0.35, 0.85, 1.0) : vec3(1.0, 0.66, 0.22); if (h1(id + 7.0) > 0.93) lc = vec3(1.0, 0.3, 0.22);' +
        '   c += lc * row * on * bl * smoothstep(0.18, 0.26, f) * (1.0 - smoothstep(0.74, 0.82, f)) * (0.85 + 0.4 * uBoost);' +
        '   c += vec3(1.0, 0.62, 0.2) * 0.05 * exp(-abs(d - 19.0) / 14.0) * step(abs(vU), 1.1);' +
        ' }' +
        ' gl_FragColor = vec4(c, a); }'
    });
    var m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 9000; m.layers.set(HR.OVERLAY_LAYER); m.visible = false; m.name = 'ship:frame';
    HR.scene.add(m); frame.mesh = m; layoutFrame();
  }
  function layoutFrame() {
    var m = frame.mesh; if (!m) return;
    var w = window.innerWidth || 1280, h = window.innerHeight || 760, a = w / h, g = m.geometry, P = g.attributes.position, E = g.attributes.aE, W = g.attributes.aW, K = g.attributes.aK, UU = g.attributes.aU, i, v = 0;
    frame.w = w; frame.h = h;
    var portrait = a < 0.8, yb = portrait ? -0.87 : -0.8, hump = portrait ? 0.035 : 0.075, hw = portrait ? 0.34 : 0.62;
    function set(x, y, e, wpx, k, u) { P.setXYZ(v, x, y, 0); E.setX(v, e); W.setX(v, wpx); K.setX(v, k); UU.setX(v, u); v++; }
    for (i = 0; i <= CN; i++) {                                                    // brädan: (kant, botten)-par
      var x = -1.12 + 2.24 * i / CN, xh = x * a, top = yb + hump * Math.exp(-(xh / hw) * (xh / hw)) - 0.012 * Math.abs(x);
      set(x, top, 0, 0, 0, xh); set(x, -1.2, 1, (top + 1.2) * h / 2, 0, xh);
    }
    var pw = Math.min(0.055 * h, 0.085 * w), lean = Math.min(0.2 * h, 0.2 * w), inset = Math.min(0.02 * h, 0.03 * w);     // stolpar i px
    for (i = 0; i < 2; i++) {
      var s = i ? 1 : -1, xb = s * (1 - 2 * inset / w), xt = s * (1 - 2 * (inset + lean) / w), dxp = s * 2 * pw / w, y0 = yb - 0.1, y1 = 1.2;
      // nedre raden (ytter, mitt, inner) och övre raden
      set(xb + dxp * 0.5, y0, 0, pw / 2, 1, 0); set(xb, y0, 1, pw / 2, 1, 0); set(xb - dxp * 0.5, y0, 0, pw / 2, 1, 0);
      set(xt + dxp * 0.5 * 0.8, y1, 0, pw * 0.4, 1, 0); set(xt, y1, 1, pw * 0.4, 1, 0); set(xt - dxp * 0.5 * 0.8, y1, 0, pw * 0.4, 1, 0);
    }
    var hh = Math.min(0.03 * h, 26);                                               // takbalken
    set(-1.2, 1 - 2 * hh / h, 0, 0, 2, 0); set(-1.2, 1.2, 1, hh + 0.1 * h, 2, 0); set(1.2, 1 - 2 * hh / h, 0, 0, 2, 0); set(1.2, 1.2, 1, hh + 0.1 * h, 2, 0);
    // för brädan och takbalken är aW = hela bredden i px (aE går 0..1 över den)
    for (i = 0; i <= CN; i++) W.setX(i * 2, W.getX(i * 2 + 1));
    var o = (CN + 1) * 2 + 12; W.setX(o, W.getX(o + 1)); W.setX(o + 2, W.getX(o + 3));
    P.needsUpdate = E.needsUpdate = W.needsUpdate = K.needsUpdate = UU.needsUpdate = true;
  }
  function updateFrame(dt, t) {
    var m = frame.mesh; if (!m) return;
    var S = HR.state, vis = frame.on && S.started && S.mode === 'flight';
    if (m.visible !== vis) { m.visible = vis; frame.has = false; }
    if (!vis) return;
    if ((window.innerWidth || 0) !== frame.w || (window.innerHeight || 0) !== frame.h) layoutFrame();
    var P = HR.player, u = m.material.uniforms, tx = 0, ty = 0;
    if (frame.has && dt > 0) {
      _q.copy(frame.pq).invert().multiply(P.quaternion);                           // vridning sedan förra bildrutan, i skeppets ram
      var sgn = _q.w < 0 ? -1 : 1; tx = U.clamp(_q.y * sgn * 2 / dt * 0.022, -0.035, 0.035); ty = U.clamp(-_q.x * sgn * 2 / dt * 0.022, -0.03, 0.03);
    }
    frame.pq.copy(P.quaternion); frame.has = true;
    frame.ox = U.damp(frame.ox, tx, 6, dt); frame.oy = U.damp(frame.oy, ty, 6, dt);
    var sh = Math.min(0.02, HR.post.params.shake * 0.004), bo = P.boosting ? 1 : 0;
    u.uBoost.value = U.damp(u.uBoost.value, bo, 3, dt);
    u.uOff.value.set(frame.ox + (Math.random() - 0.5) * (sh + u.uBoost.value * 0.0012), frame.oy + (Math.random() - 0.5) * (sh + u.uBoost.value * 0.0012) - u.uBoost.value * 0.006);
    u.uTime.value = t; var bg = HR.env.bg; u.uGlow.value.set(bg[0], bg[1], bg[2]);
  }

  // ------------------------------------------------------------------ tipset "Res dig ur stolen" i flygläge
  var hint = { el: null, key: null, txt: null, t: 0, on: false };
  function buildHint() {
    var b = HR.ui.el('button', { class: 'ship-hint hide', type: 'button', help: 'Ställer dig upp ur pilotstolen så att du kan gå runt i skeppet, till exempel till pentryt och ta en kopp kaffe.' },
      [HR.ui.el('kbd', { text: 'E' }), HR.ui.el('span', { text: 'Res dig ur stolen' })]);
    b.addEventListener('click', function (e) { e.preventDefault(); if (hint.on && HR.state.control && !HR.state.modal) tryCall(standUp); });
    document.body.appendChild(b); hint.el = b; hint.key = b.firstChild;
  }
  function raceOn() { try { return !!(HR.race && HR.race.active && HR.race.active()); } catch (e) { return false; } }
  function updateHint(dt) {
    if (!hint.el) return;
    hint.t -= dt; if (hint.t > 0) return; hint.t = 0.2;
    var S = HR.state, show = !!place && stands < 3 && S.started && S.mode === 'flight' && S.control && !S.modal && !raceOn() && !document.body.classList.contains('talking');
    if (show) {                                          // tangenten: samma som knappen i #prompt (E, G eller V)
      var k = '', bs = document.querySelectorAll('#prompt .pbtn');
      for (var i = 0; i < bs.length; i++) { var sp = bs[i].querySelector('span'); if (sp && sp.textContent === 'Res dig ur stolen') { var kb = bs[i].querySelector('kbd'); k = kb ? kb.textContent : ''; } }
      if (hint.key.textContent !== k) hint.key.textContent = k;
      hint.el.classList.toggle('nokey', !k);
    }
    if (show !== hint.on) { hint.on = show; hint.el.classList.toggle('hide', !show); }
  }

  // ------------------------------------------------------------------ registrering
  var api = HR.ship = {
    sit: sit, standUp: standUp, crewSpots: CREW, points: POINTS, stand: STAND, rooms: rooms, roomAt: roomAt, room: null,
    zoneAt: function (pos) { if (!pos) return null; var z = pos.z != null ? pos.z : pos.y, r = roomAt(+pos.x || 0, +z || 0); return r ? rooms[r].name : null; },
    day: function () { return HR.save.get('ship.day', 1) || 1; },
    sleep: function () { sleepNow(); }, lights: function (on) { if (on != null && !!on !== live.lightsOn) toggleLights(); return live.lightsOn; }, alarmTest: function () { alarmTest(); },
    refreshCargo: function () { refreshCargo(true); },
    brig: { x: BRIG.x, y: BRIG.y, z: BRIG.z, yaw: BRIG.yaw, bounds: BRIG.bounds, door: brigDoor, doorPos: { x: 2.6, y: 0, z: -11.55 } },
    frame: function (on) { if (on != null) { frame.on = !!on; HR.save.set('ship.frame', frame.on); } return frame.on; }
  };
  function V(p) { return new THREE.Vector3(p.x, p.y, p.z); }

  place = HR.places && HR.places.register ? HR.places.register({
    id: 'ship', name: 'Lyssnaren', attached: true, space: false, hideMarkers: true, ambient: 0.2, gravity: 9.8, tags: ['ship'],
    spawn: { pos: [0.85, 0, -12.9], yaw: 0.12 },
    spawns: { seat: { pos: [0.85, 0, -12.9], yaw: 0.12 }, airlock: { pos: [0, 0, 13.6], yaw: 0 } },
    bounds: { minX: -6.3, maxX: 6.6, minZ: -15.4, maxZ: 15.2, minY: 0 }, killY: -20,
    colliders: [],
    groundAt: function () { return 0; },
    build: function (group) { build(group); },
    interact: [],
    onEnter: function (opts) {
      curRoom = null; slowT = 0; lock.cycle = 0; lock.dest = null; if (lock.steam) lock.steam.visible = false;
      if (frame.mesh) frame.mesh.visible = false;
      refreshCargo(true);
      var sp = opts && opts.spawn;
      if (sp === 'airlock') HR.say('Du är inne igen. Innerdörren öppnar sig när du går mot den.', { key: 'ship:back' });
      else HR.say('Du står i cockpit på Lyssnaren. Gå runt och tryck på knappen som dyker upp när du tittar på något du kan använda.', { key: 'ship:first' });
    },
    onExit: function () { if (HR.build) HR.build.atWorkbench = false; lock.cycle = 0; curRoom = null; api.room = null; standFromWindow(); live.alarm = 0; },
    update: placeUpdate
  }) : null;

  if (place) {
    iSeat = { id: 'seat', position: V(POINTS.seat), radius: 2.1, label: 'Sätt dig i pilotstolen', onUse: sit };
    iDoor = { id: 'corridor-door', position: V(POINTS['corridor-door']), radius: 2.3, label: 'Öppna dörren till korridoren', onUse: useDoor };
    iLock = { id: 'airlock-inner', position: V(POINTS['airlock-inner']), radius: 2.3, label: 'Gå ut på skrovet', onUse: useAirlock };
    iLock2 = { id: 'airlock-outer', position: V(POINTS['airlock-outer']), radius: 2.2, label: 'Gå ut på skrovet', onUse: useAirlock };
    place.interact.push(iSeat,
      { id: 'radio-console', position: V(POINTS['radio-console']), radius: 2.2, label: 'Använd mottagaren', onUse: useRadio },
      iDoor,
      { id: 'holotable', position: V(POINTS.holotable), radius: 2.5, label: 'Använd holobordet', onUse: openHolo },
      { id: 'workbench', position: V(POINTS.workbench), radius: 2.4, label: 'Använd verktygsbänken', onUse: useBench },
      { id: 'bunk', position: V(POINTS.bunk), radius: 2.4, label: 'Vila i kojen och läs posten', onUse: openBunk },
      iLock, iLock2);
    iLights = { id: 'ship-lights', position: new THREE.Vector3(1.04, 1.3, -3.15), radius: 1.9, label: 'Släck lamporna', onUse: toggleLights };
    place.interact.push(iLights,
      { id: 'alarm-test', position: new THREE.Vector3(1.37, 1.3, -3.15), radius: 1.9, label: 'Testa larmet', onUse: alarmTest },
      { id: 'galley', position: new THREE.Vector3(3.05, 1.15, -2.0), radius: 2.0, label: 'Ta en kopp kaffe', onUse: brewCoffee },
      { id: 'brig', position: V(POINTS.brig), radius: 2.3, label: 'Prata med saxofonisten', onUse: useBrig },
      { id: 'window-seat', position: new THREE.Vector3(2.3, 0.7, -13.42), radius: 2.0, label: 'Sätt dig vid fönstret', onUse: sitWindow, enabled: function () { return !live.seat; } });
  }

  HR.register({
    id: 'ship',
    init: function () {
      var st = document.createElement('style');
      st.textContent =
        '.ship-map{display:block;width:100%;height:auto;border:1px solid var(--line);border-radius:10px;background:#04070f;touch-action:manipulation;cursor:crosshair}' +
        '.ship-info{margin:10px 0 8px;font-size:14px;line-height:1.4;min-height:2.8em;color:var(--text)}.ship-info b{color:var(--signal);font-family:var(--f-display)}' +
        '.ship-row{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.ship-row .btn{min-height:42px;flex:1 1 140px}.ship-row .btn:disabled{opacity:.45}' +
        '.ship-h{font:600 11px/1 var(--f-display);letter-spacing:.14em;text-transform:uppercase;color:var(--dim);margin:14px 0 8px}' +
        '.ship-chips{display:flex;flex-wrap:wrap;gap:6px}' +
        '.ship-chip{display:inline-flex;align-items:center;gap:7px;min-height:40px;padding:6px 12px;border-radius:20px;border:1px solid var(--line);background:rgba(255,255,255,.04);color:var(--text);font:500 13px/1.2 var(--f-body);cursor:pointer;max-width:100%}' +
        '.ship-chip i{width:9px;height:9px;border-radius:50%;flex:none}.ship-chip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ship-chip:hover{border-color:var(--signal)}' +
        '.ship-p{margin:0 0 6px;font-size:14px;line-height:1.45}.ship-p.dim{color:var(--dim)}' +
        '.ship-mail{display:flex;flex-direction:column;gap:6px}' +
        '.ship-mhead{display:flex;flex-direction:column;align-items:flex-start;gap:3px;width:100%;min-height:46px;padding:8px 12px;text-align:left;border-radius:10px;border:1px solid var(--line);background:rgba(255,255,255,.04);color:var(--text);cursor:pointer;font:500 14px/1.25 var(--f-body)}' +
        '.ship-mhead b{font-weight:600}.ship-mhead span{font-size:12px;color:var(--dim)}.ship-mhead.new{border-color:var(--signal)}.ship-mhead.new b::before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--signal);margin-right:8px}' +
        '.ship-mtxt{padding:4px 12px 10px;font-size:14px;line-height:1.5;color:var(--text);white-space:pre-wrap}' +
        '.ship-fade{position:absolute;inset:0;background:#000;opacity:0;pointer-events:none}.ship-fade.on{animation:ship-fade 2.2s ease-in-out}' +
        '@keyframes ship-fade{0%{opacity:0}30%{opacity:1}55%{opacity:1}100%{opacity:0}}' +
        '.ship-sleep{position:absolute;inset:0;background:#000;opacity:0;pointer-events:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;transition:opacity 1.4s ease}' +
        '.ship-sleep.on{opacity:1}.ship-sleep.out{opacity:0;transition-duration:1.3s}' +
        '.ship-sleep-t{font:600 clamp(26px,6vw,44px)/1.1 var(--f-display);letter-spacing:.12em;color:var(--signal);text-transform:uppercase;text-align:center;padding:0 16px}' +
        '.ship-hint{position:fixed;z-index:5;right:calc(14px + var(--sar, 0px));bottom:calc(74px + var(--sab, 0px));display:flex;align-items:center;gap:9px;min-height:40px;padding:7px 16px 7px 8px;border-radius:22px;border:1px solid rgba(255,179,71,.55);background:rgba(11,16,27,.78);color:var(--text, #e9e6dc);font:600 14px/1.2 var(--f-body, sans-serif);letter-spacing:.02em;cursor:pointer;pointer-events:auto;white-space:nowrap;box-shadow:0 0 18px rgba(255,179,71,.18);transition:opacity .35s ease;-webkit-tap-highlight-color:transparent}' +
        '.ship-hint.hide{opacity:0;pointer-events:none}.ship-hint:hover{background:rgba(255,179,71,.18)}' +
        '.ship-hint kbd{min-width:24px;height:24px;border-radius:6px;display:inline-flex;align-items:center;justify-content:center;background:var(--signal, #ffb347);color:#1a1206;font:700 13px/1 var(--f-mono, monospace)}' +
        '.ship-hint.nokey{padding-left:16px}.ship-hint.nokey kbd{display:none}' +
        'body.touch .ship-hint{bottom:auto;top:calc(206px + var(--sat, 0px));right:calc(10px + var(--sar, 0px));min-height:44px;padding-left:16px}body.touch .ship-hint kbd{display:none}body.talking .ship-hint{display:none}' +
        '.ship-sleep-s{font:500 14px/1.3 var(--f-mono, monospace);letter-spacing:.14em;color:var(--dim);text-align:center}';
      document.head.appendChild(st);
      tryCall(buildFrame);
      tryCall(buildHint);
      if (HR.actions && HR.actions.add) HR.actions.add({
        id: 'ship:stand', label: 'Res dig ur stolen', priority: 70,
        test: function () { return HR.state.mode === 'flight' && HR.state.control && !!place; },
        run: standUp
      });
      HR.bus.on('inv', function () { if (HR.walk && HR.walk.place === place) slowT = 0; });
      HR.bus.on('resize', layoutFrame);
      HR.bus.on('place:exit', function (e) { if (e.place === place && HR.build) HR.build.atWorkbench = false; });
    },
    update: function (dt, t) { updateFrame(dt, t); updateHint(dt); }
  });
})();
