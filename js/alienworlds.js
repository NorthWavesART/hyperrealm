/* Hyperrealm — alienworlds.js  (modul-id 'alienworlds')
   Besökbara bosättningar hos spelets påhittade civilisationer och ufo-folklorens arketyper, som
   fickplatser 'world:<id>'. ALLT HÄR ÄR FIKTION (real:false); ADA säger det vid första besöket.

   PLATSER (alla har spawn 'ramp', spelarens parkerade skepp, ett sändebud med samtalsträd, 6–10
   invånare, ett under att upptäcka, en parkerad farkost att gå ombord på, en ryktesspärrad inre
   sal med en gåva, och en offerskål där råvaror blir rykte):
     world:samlarna         Tidvattensbiblioteket   (civ:samlarna)        kontakt + art-eran
     world:pulsvaktarna     Taktstaden              (civ:pulsvaktarna)    kontakt + art-eran
     world:kvillrarna       Sångdjupet              (civ:kvillrarna)      kontakt + art-eran
     world:raknarna         Valv 61                 (civ:raknarna)        kontakt + art-eran
     world:sistaljusfolket  Sista härden            (civ:sistaljusfolket) kontakt + art-eran
     world:gryningsvavarna  Väven                   (civ:gryningsvavarna) kontakt + art-eran
     world:greys            Station Tystnad         (planet:proxima-b)    flagga met-grey/met-tall-grey/
                                                     aboard-saucer-done, rykte greys >= 0, eller unlock
     world:mantis           Kupans hov              (star:kic-8462852)    flagga met-mantis, rykte mantis >= -10, eller unlock
     world:nordics          Ljushallen              (star:vega)           flagga met-nordic, rykte nordics >= 15, eller unlock
   Site-id = plats-id. Upptäckter: 'world:<id>' (platsen), 'world:<id>:<under>' (undret),
   'world:<id>:farkost' (farkosten). Händelser: 'alienworlds:unlock'{id}, 'alienworlds:gift'{id, gift},
   'alienworlds:wonder'{id}.

   API  HR.alienworlds = {
     list() -> [{ id, placeId, name, species|null, folk|null, body, open }]
     unlock(id) -> bool     öppnar en enklav/värld oavsett kontakt ('greys'|'grey'|'mantis'|'nordics'|'nordic'|
                            art-id|'world:<id>'); sparas. Eran gäller fortfarande för arterna.
     isOpen(id) -> bool     kan man landa där just nu?
     enter(id, opts)        HR.enterPlace('world:<id>', {spawn:'ramp'})
     bodyOf(id) -> entitets-id }
   Sparat: HR.save 'alienworlds' { unlock, seen, wonder, gift, craft }.
   Saknas HR.sites (landing.js) lägger modulen själv ut en flygknapp "Landa i <namn>" nära kroppen. */
(function () {
  'use strict';
  var HR = window.HR; if (!HR) return;
  var THREE = HR.THREE || window.THREE, U = HR.util, PI = Math.PI, LOW = !!HR.lowPower;
  var V3 = THREE.Vector3;
  var saved = { unlock: {}, seen: {}, wonder: {}, gift: {}, craft: {} };
  var uT = { value: 0 }, registered = {}, placeOf = {}, byId = {};
  function M() { return HR.fx.mat; }
  function persist() { try { HR.save.set('alienworlds', saved); } catch (e) {} }
  function warn(where, e) { try { if (HR.fail) HR.fail('alienworlds.' + where, e); else console.warn('alienworlds.' + where, e); } catch (x) {} }
  function say(text, o) { try { HR.say(text, o || {}); } catch (e) {} }
  function toast(text, tone) { try { HR.ui.toast(text, tone); } catch (e) {} }
  function rep(f) { try { return HR.rep && HR.rep.get ? HR.rep.get(f) : 0; } catch (e) { return 0; } }
  function repAdd(f, n, why) { try { if (HR.rep && HR.rep.add) HR.rep.add(f, n, why); } catch (e) {} }
  function flag(n) { try { return !!(HR.flags && HR.flags.get && HR.flags.get(n)); } catch (e) { return false; } }
  function flat(g) { var n = g.index ? g.toNonIndexed() : g; n.computeVertexNormals(); return n; }
  function css(hex) { return '#' + ('000000' + (hex >>> 0).toString(16)).slice(-6); }

  // ------------------------------------------------------------------ egna små material
  var glowTexC = null;
  function beamTex() {
    if (glowTexC) return glowTexC;
    var c = document.createElement('canvas'); c.width = 256; c.height = 32; var x = c.getContext('2d'), i;
    var g = x.createLinearGradient(0, 0, 256, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 256, 32);
    var d = x.getImageData(0, 0, 256, 32);
    for (var yy = 0; yy < 32; yy++) { var k = Math.exp(-Math.pow((yy - 15.5) / 5.5, 2)); for (i = 0; i < 256; i++) d.data[(yy * 256 + i) * 4 + 3] *= k; }
    x.putImageData(d, 0, 0); glowTexC = new THREE.CanvasTexture(c); return glowTexC;
  }
  function addMat(color, op, tex) {
    return new THREE.MeshBasicMaterial({ color: color, map: tex || null, transparent: true, opacity: op == null ? 1 : op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  }
  function waterMat(a, b, sun) {
    return new THREE.ShaderMaterial({ uniforms: { uTime: uT, uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uSun: { value: new THREE.Color(sun) } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform vec3 uSun; varying vec3 vW;\n' +
        'void main(){ vec2 p = vW.xz * 0.16; float w = sin(p.x * 1.7 + uTime * 0.8) + sin(p.y * 2.3 - uTime * 0.6) + sin((p.x + p.y) * 3.1 + uTime * 1.1) + sin((p.x - p.y) * 5.3 - uTime * 1.6) * 0.6; w *= 0.28;\n' +
        ' vec3 v = normalize(cameraPosition - vW); float fr = pow(1.0 - clamp(v.y, 0.0, 1.0), 4.0); float d = length(cameraPosition.xz - vW.xz);\n' +
        ' vec3 c = mix(uA, uB, clamp(fr + smoothstep(120.0, 900.0, d) * 0.6, 0.0, 1.0)); c += uSun * pow(max(w, 0.0), 2.0) * (0.25 + fr * 1.6) * smoothstep(1400.0, 100.0, d); gl_FragColor = vec4(c, 1.0); }' });
  }
  // ridå av ljus (norrsken, plasmaslöjor): uv.x längs, uv.y uppåt
  function curtainMat(c1, c2, power) {
    return new THREE.ShaderMaterial({ uniforms: { uTime: uT, uA: { value: new THREE.Color(c1) }, uB: { value: new THREE.Color(c2) }, uP: { value: power || 1 } },
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
      vertexShader: 'varying vec2 vU; uniform float uTime; void main(){ vU = uv; vec3 p = position; p.x += sin(uv.x * 9.0 + uTime * 0.35) * uv.y * 0.04 * length(position.xz); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
      fragmentShader: 'varying vec2 vU; uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform float uP;\n' +
        'void main(){ float rays = 0.55 + 0.45 * sin(vU.x * 90.0 + sin(vU.x * 17.0 - uTime * 0.4) * 3.0 + uTime * 0.6); float band = 0.6 + 0.4 * sin(vU.x * 7.0 - uTime * 0.23);\n' +
        ' float a = smoothstep(0.0, 0.07, vU.y) * pow(1.0 - vU.y, 1.7) * rays * band * smoothstep(0.0, 0.06, vU.x) * smoothstep(1.0, 0.94, vU.x);\n' +
        ' gl_FragColor = vec4(mix(uA, uB, pow(vU.y, 0.7)) * a * uP, 1.0); }' });
  }
  function ribbonGeo(pts, y0, h) {      // pts = [[x,z],...]
    var n = pts.length, P = new Float32Array(n * 6), UVa = new Float32Array(n * 4), I = [], i;
    for (i = 0; i < n; i++) { P[i * 6] = pts[i][0]; P[i * 6 + 1] = y0; P[i * 6 + 2] = pts[i][1]; P[i * 6 + 3] = pts[i][0]; P[i * 6 + 4] = y0 + h; P[i * 6 + 5] = pts[i][1]; UVa[i * 4] = i / (n - 1); UVa[i * 4 + 1] = 0; UVa[i * 4 + 2] = i / (n - 1); UVa[i * 4 + 3] = 1; if (i < n - 1) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(UVa, 2)); g.setIndex(I); return g;
  }
  function weaveMat(col, base) {
    return new THREE.ShaderMaterial({ uniforms: { uTime: uT, uC: { value: new THREE.Color(col) }, uBase: { value: new THREE.Color(base) } }, transparent: true,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 vP; uniform float uTime; uniform vec3 uC; uniform vec3 uBase;\n' +
        'void main(){ float a = abs(sin(vP.x * 0.55 + sin(vP.z * 0.17 + uTime * 0.3) * 1.6)); float b = abs(sin(vP.z * 0.55 + sin(vP.x * 0.15 - uTime * 0.25) * 1.6)); float c = abs(sin((vP.x + vP.z) * 0.21 + uTime * 0.1));\n' +
        ' float g = pow(1.0 - a, 18.0) + pow(1.0 - b, 18.0) + pow(1.0 - c, 30.0) * 0.6; float pulse = 0.65 + 0.35 * sin(uTime * 0.9 - length(vP.xz) * 0.22); float r = length(vP.xz);\n' +
        ' float edge = smoothstep(63.0, 55.0, r); vec3 col = uBase * (0.8 + 0.2 * pulse) + uC * g * pulse * 1.5 + uC * smoothstep(58.0, 62.5, r) * 0.8; gl_FragColor = vec4(col, (0.72 + g * 0.28) * smoothstep(64.0, 62.5, r) + 0.0 * edge); }' });
  }
  function crackTex(bg, line, n, seed) {
    var c = document.createElement('canvas'); c.width = c.height = 256; var x = c.getContext('2d'), r = U.rng(seed), i, j;
    x.fillStyle = bg; x.fillRect(0, 0, 256, 256); x.strokeStyle = line; x.lineCap = 'round';
    for (i = 0; i < n; i++) { var px = r() * 256, py = r() * 256, a = r() * 6.28; x.lineWidth = 0.6 + r() * 2.2; x.globalAlpha = 0.35 + r() * 0.65; x.beginPath(); x.moveTo(px, py); for (j = 0; j < 7; j++) { a += (r() - 0.5) * 1.3; px += Math.cos(a) * 16; py += Math.sin(a) * 16; x.lineTo(px, py); } x.stroke(); }
    var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  function saucerGeo(r, h) {
    var p = [], V2 = THREE.Vector2;
    p.push(new V2(0.001, -h * 0.32), new V2(r * 0.28, -h * 0.34), new V2(r * 0.7, -h * 0.16), new V2(r, 0), new V2(r * 0.72, h * 0.16), new V2(r * 0.42, h * 0.3), new V2(r * 0.3, h * 0.62), new V2(r * 0.16, h * 0.8), new V2(0.001, h * 0.84));
    var g = new THREE.LatheGeometry(p, 40); g.computeVertexNormals(); return g;
  }
  // Marken med relief: helt plan där man går (r < 64), sedan kullar, åsar och berg mot horisonten så att
  // världen inte slutar i en skarp linje. Bara positiva höjder: inget i bosättningen hamnar i luften.
  function reliefGeo(w, R) {
    var rad = [0, 30, 55, 64, 68, 74, 82, 92, 105, 120, 140, 165, 195, 230, 275, 330, 400, 480, 580, 700, 850, 1000, 1200, R], S = LOW ? 96 : 144, nR = rad.length, i, j;
    var r0 = U.rng('relief:' + w.id), ph = [r0() * 6.28, r0() * 6.28, r0() * 6.28, r0() * 6.28], amp = w.relief || 1;
    function nz(a, r) { return Math.sin(a * 3 + ph[0] + r * 0.004) * 0.5 + Math.sin(a * 7 + ph[1] - r * 0.007) * 0.3 + Math.sin(a * 17 + ph[2] + r * 0.02) * 0.14 + Math.sin(a * 41 + ph[3] + r * 0.05) * 0.06; }
    var P = new Float32Array(nR * (S + 1) * 3), UVs = new Float32Array(nR * (S + 1) * 2), I = [];
    for (i = 0; i < nR; i++) for (j = 0; j <= S; j++) {
      var a = j / S * 2 * PI, r = rad[i], x = Math.sin(a) * r, z = Math.cos(a) * r, n = nz(a, r);
      var h = U.clamp((r - 66) / 90, 0, 1) * (3 + 7 * (0.5 + 0.5 * n)) + U.clamp((r - 220) / 700, 0, 1) * (40 + 120 * Math.pow(Math.max(0, 0.5 + 0.6 * n), 1.6));
      h *= amp; var o = (i * (S + 1) + j); P[o * 3] = x; P[o * 3 + 1] = h; P[o * 3 + 2] = z; UVs[o * 2] = x; UVs[o * 2 + 1] = -z;
      if (i < nR - 1 && j < S) { var A = o, Bv = o + 1, C = o + S + 1, D = C + 1; I.push(A, C, Bv, Bv, C, D); }
    }
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(UVs, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
  }
  function moundGeo(r, h) {
    var p = [], V2 = THREE.Vector2, n = 12, i;
    for (i = 0; i <= n; i++) { var t = i / n, rr = r * (1 - t * t * 0.86) * (1 + 0.16 * Math.sin(t * 13) * (1 - t)); p.push(new V2(Math.max(0.01, rr), t * h)); }
    p.push(new V2(0.001, h * 1.02)); var g = new THREE.LatheGeometry(p, 14); g.computeVertexNormals(); return g;
  }

  // ------------------------------------------------------------------ figurer
  function bodyFor(w) {
    var B = HR.data && HR.data.beings;
    if (w.kind) return w.kind;
    var l = B && B.speciesLink && B.speciesLink[w.species];
    return (l && l.kind) || 'grey';
  }
  function makeChar(body, o) { try { return HR.chars && HR.chars.make ? HR.chars.make(body, o) : null; } catch (e) { warn('char', e); return null; } }
  function untranslated(w) {
    try {
      var k = w.species || w.kindId, need = HR.dialog && HR.dialog.needsTranslator && HR.dialog.needsTranslator(w.species ? 'species:' + w.species : w.kindId);
      if (!need) return null;
      var t = HR.data.talkAliens && HR.data.talkAliens.translator && HR.data.talkAliens.translator.untranslated; var a = t && (t[k] || t[w.kindId]);
      return a && a.length ? a[Math.floor(Math.random() * a.length)] : '…';
    } catch (e) { return null; }
  }

  // ------------------------------------------------------------------ byggaren (delas av alla världar)
  function Builder(w, place, group) {
    var B = { w: w, place: place, g: group, walkers: [], chars: [], anims: [], batches: new Map(), R: 62, rnd: U.rng('aw:' + w.id), gate: null, lights: 0, san: null };
    B.add = function (mat, geo, x, y, z, o) { var l = B.batches.get(mat); if (!l) { l = []; B.batches.set(mat, l); } o = o || {}; l.push({ geometry: geo, position: [x, y, z], rotation: o.rot, scale: o.scale, uv: o.uv }); };
    B.flush = function () { B.batches.forEach(function (list, mat) { try { B.g.add(new THREE.Mesh(HR.fx.geo.merge(list), mat)); } catch (e) { warn('merge:' + w.id, e); } }); B.batches.clear(); };
    B.mesh = function (geo, mat, x, y, z, o) {
      var m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
      if (o) { if (o.rot) m.rotation.set(o.rot[0], o.rot[1], o.rot[2]); if (o.scale != null) { if (typeof o.scale === 'number') m.scale.setScalar(o.scale); else m.scale.set(o.scale[0], o.scale[1], o.scale[2]); } if (o.order != null) m.renderOrder = o.order; }
      B.g.add(m); return m;
    };
    B.box = function (x0, y0, z0, x1, y1, z1) { var c = [x0, y0, z0, x1, y1, z1]; place.colliders.push(c); return c; };
    B.solid = function (x, z, r, h, y0) { return B.box(x - r, y0 || 0, z - r, x + r, h || 8, z + r); };
    B.point = function (color, inten, dist, x, y, z) { var l = new THREE.PointLight(color, inten, dist, 1.6); l.position.set(x, y, z); B.g.add(l); B.lights++; return l; };
    B.dir = function (color, inten, d) { var l = new THREE.DirectionalLight(color, inten); l.position.set(d[0], d[1], d[2]).normalize().multiplyScalar(200); B.g.add(l); B.g.add(l.target); return l; };
    B.fx = function (e, x, y, z) { if (!e || !e.object) return null; e.object.position.set(x, y, z); B.g.add(e.object); return e; };
    B.glow = function (color, size, x, y, z, op) { var s = HR.fx.glow({ color: color, size: size, opacity: op == null ? 1 : op }); s.position.set(x, y, z); B.g.add(s); return s; };
    B.label = function (text, x, y, z, o) { var l = HR.fx.geo.label(text, o || {}); l.position.set(x, y, z); if (o && o.ry) l.rotation.y = o.ry; B.g.add(l); return l; };
    B.anim = function (fn) { B.anims.push(fn); };
    B.sky = function (o) { var s = HR.fx.skyDome(o); B.g.add(s.object); return s; };
    B.ground = function (mat, R) {
      if (R >= 1000 && !w.flatGround) { B.add(mat, reliefGeo(w, R), 0, 0, 0); return; }
      var g = new THREE.CircleGeometry(R, 64); g.rotateX(-PI / 2); B.add(mat, g, 0, 0, 0, { uv: [2 * R, 2 * R] });
    };
    B.blocked = function (x, z) {
      if (x * x + z * z > (B.R - 5) * (B.R - 5)) return true;
      var s = B.san; if (s && (x - s.x) * (x - s.x) + (z - s.z) * (z - s.z) < (s.r + 3) * (s.r + 3)) return true;
      if (z > 20 && Math.abs(x) < 16) return true;                         // håll invånarna borta från skeppet
      var c = place.colliders; for (var i = 0; i < c.length; i++) { var b = c[i]; if (b[1] < 1.6 && x > b[0] - 0.7 && x < b[3] + 0.7 && z > b[2] - 0.7 && z < b[5] + 0.7) return true; }
      return false;
    };

    // spelarens skepp
    B.ship = function (x, z, yaw) {
      var res = null;
      try { if (HR.landing && HR.landing.addParkedShip) res = HR.landing.addParkedShip(B.g, { x: x, y: 0, z: z, yaw: yaw || 0 }); } catch (e) { warn('addParkedShip', e); res = null; }
      if (res) {
        (res.colliders || []).forEach(function (c) { if (place.colliders.indexOf(c) < 0) place.colliders.push(c); });
        (res.interact || []).forEach(function (it) { if (place.interact.indexOf(it) < 0) place.interact.push(it); });
        var it0 = res.interact && res.interact[0], p = it0 && it0.position;
        if (p && isFinite(p.x) && isFinite(p.z)) {
          var dx = -p.x, dz = -10 - p.z, d = Math.hypot(dx, dz) || 1, sx = p.x + dx / d * 3, sz = p.z + dz / d * 3;
          var sp = { pos: [sx, 0, sz], yaw: Math.atan2(-dx, -dz) }; place.spawn = sp; place.spawns.ramp = sp;
          // första vyn: ställ spelaren snett ut från rampen så att skrovet inte skymmer staden och kännetecknet
          B.spawnFix = function () {
            var side = p.x <= x ? -1 : 1, cand = [[x + side * 15, z - 14], [x + side * 13, z - 12], [x + side * 11, z - 10], [sx, sz]], c = place.colliders;
            for (var i = 0; i < cand.length; i++) {
              var cx = cand[i][0], cz = cand[i][1], hit = false;
              for (var k = 0; k < c.length && !hit; k++) { var b = c[k]; if (b[1] < 1.6 && cx > b[0] - 0.8 && cx < b[3] + 0.8 && cz > b[2] - 0.8 && cz < b[5] + 0.8) hit = true; }
              if (!hit) { var tx = (w.view && w.view[0]) || 0, tz = (w.view && w.view[1]) || -14, s2 = { pos: [cx, 0, cz], yaw: Math.atan2(-(tx - cx), -(tz - cz)) }; place.spawn = s2; place.spawns.ramp = s2; return; }
            }
          };
        }
        return;
      }
      // reserv om landing.js saknas: ett enkelt blockskepp med ramp
      var m = M(), hull = m.hull({ tint: 0x8a939c });
      B.add(hull, HR.fx.geo.box(8, 4.4, 26), x, 4.6, z); B.add(hull, HR.fx.geo.box(5, 2.6, 8), x, 5.2, z - 16); B.add(hull, HR.fx.geo.box(16, 0.8, 9), x, 4.2, z + 6);
      B.add(m.metal({ tint: 0x555a60 }), HR.fx.geo.box(0.5, 2.6, 0.5), x - 3, 1.3, z - 8); B.add(m.metal({ tint: 0x555a60 }), HR.fx.geo.box(0.5, 2.6, 0.5), x + 3, 1.3, z - 8);
      B.add(m.metal({ tint: 0x555a60 }), HR.fx.geo.box(0.5, 2.6, 0.5), x - 3, 1.3, z + 9); B.add(m.metal({ tint: 0x555a60 }), HR.fx.geo.box(0.5, 2.6, 0.5), x + 3, 1.3, z + 9);
      B.add(m.floorGrate(), HR.fx.geo.box(2.4, 0.15, 6), x, 1.2, z - 14.6, { rot: [0.42, 0, 0] });
      B.add(m.lightStrip({ color: 0xffb347 }), HR.fx.geo.box(0.1, 0.1, 6), x - 1.25, 1.3, z - 14.6, { rot: [0.42, 0, 0] }); B.add(m.lightStrip({ color: 0xffb347 }), HR.fx.geo.box(0.1, 0.1, 6), x + 1.25, 1.3, z - 14.6, { rot: [0.42, 0, 0] });
      B.box(x - 4, 2.3, z - 13, x + 4, 7, z + 13);
      place.interact.push({ id: 'ramp', position: new V3(x, 1.2, z - 16.5), radius: 4, label: 'Gå ombord på Lyssnaren',
        onUse: function () { if (HR.places && HR.places.get('ship')) HR.enterPlace('ship', { spawn: 'airlock' }); else HR.leavePlace(); } });
      var sp2 = { pos: [x, 0, z - 20], yaw: 0 }; place.spawn = sp2; place.spawns.ramp = sp2;
    };

    // sändebudet
    B.envoy = function (x, z, yaw, y) {
      y = y || 0;
      var c = makeChar(w.envoyBody || bodyFor(w), { seed: 7, name: w.envoyName, scale: w.envoyScale || 1.12, lod: 'off' });
      var hgt = c ? c.height : 2;
      if (c) { c.group.position.set(x, y, z); c.group.rotation.y = yaw; try { c.lookAtPlayer(true); if (w.envoyState) c.setState(w.envoyState); } catch (e) {} B.g.add(c.group); B.envoyChar = c; }
      B.label(w.envoyName, x, y + hgt + 0.5, z, { size: 0.24, color: css(w.accent), sprite: true });
      place.interact.push({ id: 'envoy', position: new V3(x, y + 1.4, z), radius: 4.2, label: 'Prata med ' + w.envoyName, onUse: function () { talk(w, c); } });
      // offerskål
      var bx = x + 3.4, bz = z + 1.2, bowl = new THREE.LatheGeometry([new THREE.Vector2(0.01, 0), new THREE.Vector2(0.35, 0.02), new THREE.Vector2(0.2, 0.5), new THREE.Vector2(0.62, 0.95), new THREE.Vector2(0.56, 0.95), new THREE.Vector2(0.01, 0.6)], 18);
      B.add(w.bowlMat || M().alienAlloy({ tint: 0x9aa6b0 }), bowl, bx, y, bz); B.glow(w.accent, 0.9, bx, y + 1.0, bz, 0.5);
      place.interact.push({ id: 'tribute', position: new V3(bx, y + 1.0, bz), radius: 2.4, label: 'Lägg 5 ' + resName(w.tribute).toLowerCase() + ' i gåvoskålen',
        enabled: function () { return !!(HR.inv && HR.inv.count && HR.inv.count(w.tribute) >= 5) && rep(w.faction) < 45; },
        onUse: function () {
          if (!HR.inv.take(w.tribute, 5)) return;
          repAdd(w.faction, 3, 'gåva'); toast('Gåvan togs emot. Rykte hos ' + w.people + ': ' + Math.round(rep(w.faction)), 'ok');
          say('Gåvor höjer ditt rykte här. Med högre rykte öppnas den inre salen och du får en gåva tillbaka.', { key: 'alienworlds:tribute' });
        } });
    };

    // invånare
    B.crowd = function (n, area, o) {
      o = o || {}; if (LOW) n = Math.min(n, 6);
      if (!HR.chars || !HR.chars.walker) return;
      for (var i = 0; i < n; i++) {
        var c = makeChar(o.body || bodyFor(w), { seed: 11 + i * 7 + (o.seed || 0), scale: o.scale || 1 }); if (!c) continue;
        var x = 0, z = 0, k; for (k = 0; k < 30; k++) { x = U.lerp(area.minX, area.maxX, B.rnd()); z = U.lerp(area.minZ, area.maxZ, B.rnd()); if (!B.blocked(x, z)) break; }
        c.group.position.set(x, 0, z); c.group.rotation.y = B.rnd() * 6.28; B.g.add(c.group);
        var wk = HR.chars.walker(c, { speed: o.speed || 1.0, blocked: B.blocked, groundAt: o.groundAt ? (function (ph) { return function (gx, gz) { return o.groundAt(gx, gz, ph); }; })(i * 1.7) : null });
        try { wk.wander(area, { pause: [2, 8] }); } catch (e) {}
        B.walkers.push(wk); B.chars.push(c);
      }
    };

    // den inre salen: en ring av stolpar med en sköldport mot +Z
    B.sanctum = function (cx, cz, r, post) {
      var n = 14, half = PI * r / n + 0.25, i;
      for (i = 1; i < n; i++) { var a = i / n * 2 * PI, x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r; B.solid(x, z, half, 9); if (post) post(x, z, a, i); }
      var gz = cz + r, sh = null;
      try { sh = HR.fx.shieldBubble(half * 1.25, { color: w.accent }); sh.object.scale.set(1, 1.5, 0.05); sh.object.position.set(cx, 2.6, gz); B.g.add(sh.object); } catch (e) { warn('shield', e); }
      B.gate = { box: B.box(cx - half, 0, gz - 0.5, cx + half, 9, gz + 0.5), fx: sh, open: false, t: 0 };
      B.san = { x: cx, z: cz, r: r };
      place.interact.push({ id: 'gate', position: new V3(cx, 1.5, gz + 1.0), radius: 3.2, label: 'Sköldport: kräver rykte ' + w.gateRep,
        enabled: function () { return !B.gate.open; },
        onUse: function () {
          if (sh && sh.hit) sh.hit(new V3(0, 0, 1));
          say('Porten släpper bara in vänner. Ditt rykte hos ' + w.people + ' är ' + Math.round(rep(w.faction)) + ' och du behöver ' + w.gateRep + '. Prata med ' + w.envoyName + ', besök undret eller lägg råvaror i gåvoskålen.', { tone: 'info' });
        } });
      // gåvan
      var gx = cx, gzz = cz - r * 0.35;
      B.add(M().alienAlloy({ tint: 0x30363c }), new THREE.CylinderGeometry(0.9, 1.2, 0.9, 20), gx, 0.45, gzz);
      try { var hg = HR.fx.hologram(w.giftGeo ? w.giftGeo() : new THREE.OctahedronGeometry(0.5, 0), { color: w.accent, base: true, baseY: -0.75 }); hg.object.position.set(gx, 1.85, gzz); B.g.add(hg.object); B.giftHolo = hg.object; B.anim(function (dt) { hg.object.rotation.y += dt * 0.6; }); if (saved.gift[w.id]) hg.object.visible = false; } catch (e) { warn('giftholo', e); }
      B.solid(gx, gzz, 0.9, 0.9);
      place.interact.push({ id: 'gift', position: new V3(gx, 1.4, gzz), radius: 3.2, label: 'Ta emot gåvan: ' + giftName(w),
        enabled: function () { return !saved.gift[w.id]; }, onUse: function () { takeGift(w, B); } });
    };

    // undret
    B.wonder = function (x, y, z, radius) {
      var wo = w.wonder;
      place.interact.push({ id: 'wonder', position: new V3(x, y, z), radius: radius || 4.5, label: wo.label, onUse: function () { useWonder(w, B); } });
      B.wonderPos = new V3(x, y, z);
    };
    // farkosten
    B.craft = function (x, y, z, radius) {
      place.interact.push({ id: 'craft', position: new V3(x, y, z), radius: radius || 5, label: 'Gå ombord på ' + w.craft.name, onUse: function () { boardCraft(w); } });
    };
    return B;
  }

  function resName(id) { try { var n = HR.inv && HR.inv.name && HR.inv.name(id); if (n) return n; } catch (e) {} return id; }
  function bpName(id) { try { var b = HR.build && HR.build.get && HR.build.get(id); if (b && b.name) return b.name; } catch (e) {} return id; }
  function giftName(w) { return w.gift.bp ? 'ritningen ' + bpName(w.gift.bp) : w.gift.name; }

  function talk(w, c) {
    var ok = false;
    try { if (HR.dialog && HR.dialog.open) ok = HR.dialog.open(w.tree, { npc: c || null, name: w.treeName ? undefined : w.envoyName, faction: w.faction }); } catch (e) { warn('dialog', e); }
    if (!ok) { var g = untranslated(w) || w.greeting; say(w.envoyName + ': ' + g, { tone: 'alien' }); }
    if (!saved.seen[w.id + ':talk']) { saved.seen[w.id + ':talk'] = 1; persist(); }
  }
  function takeGift(w, B) {
    var r = rep(w.faction);
    if (r < w.giftRep) { say(w.people + ' ger inte bort detta ännu. Ditt rykte är ' + Math.round(r) + ' och du behöver ' + w.giftRep + '.', { tone: 'info' }); return; }
    try {
      if (w.gift.bp && HR.build && HR.build.grant) HR.build.grant(w.gift.bp);
      if (w.gift.res && HR.inv && HR.inv.add) for (var k in w.gift.res) HR.inv.add(k, w.gift.res[k], { force: true });
    } catch (e) { warn('gift', e); }
    saved.gift[w.id] = 1; persist(); if (B.giftHolo) B.giftHolo.visible = false;
    say(w.gift.say, { tone: 'ok' }); toast('Gåva från ' + w.people + ': ' + giftName(w), 'ok');
    HR.bus.emit('alienworlds:gift', { id: w.id, gift: w.gift });
  }
  function useWonder(w, B) {
    var wo = w.wonder, id = 'world:' + w.id + ':' + wo.id, first = false;
    try { first = HR.discover(id, { title: wo.title, text: wo.text + ' (Påhittat för spelet.)', kind: 'wonder', real: false, points: wo.points }); } catch (e) { warn('discover', e); }
    if (wo.fx) { try { wo.fx(B); } catch (e) {} }
    if (first || !saved.wonder[w.id]) { saved.wonder[w.id] = 1; persist(); repAdd(w.faction, 4, 'undret'); HR.bus.emit('alienworlds:wonder', { id: w.id }); }
    say(wo.say, { tone: 'alien' });
  }
  function boardCraft(w) {
    var cr = w.craft, first = false;
    try { first = HR.discover('world:' + w.id + ':farkost', { title: cr.name, text: cr.text + ' (Påhittat för spelet.)', kind: 'craft', real: false, points: 10 }); } catch (e) {}
    if (!HR.ui || !HR.ui.modal) { say(cr.text); return; }
    HR.ui.modal({ title: 'Ombord: ' + cr.name, build: function (body) {
      var el = HR.ui.el;
      body.appendChild(el('p', { text: cr.text }));
      body.appendChild(el('p', { class: 'dim', text: cr.inside }));
      var hint;
      if (w.gift.bp) {
        var own = false; try { own = HR.build && HR.build.owns && HR.build.owns(w.gift.bp); } catch (e) {}
        hint = own ? 'Du har redan ritningen ' + bpName(w.gift.bp) + '. Bygg den i verkstaden.' : 'Ritningen ' + bpName(w.gift.bp) + ' får du i den inre salen när ditt rykte hos ' + w.people + ' är ' + w.giftRep + ' (nu ' + Math.round(rep(w.faction)) + ').';
      } else hint = 'Den här farkosten går inte att bygga själv. I den inre salen väntar en annan gåva vid rykte ' + w.giftRep + '.';
      body.appendChild(el('p', { text: hint }));
      var tag = el('span', { class: 'tag fiction', text: 'Påhittat' }); HR.ui.help(tag, 'Farkosten och arten är påhittade för spelet.'); body.appendChild(tag);
    } });
  }

  // ------------------------------------------------------------------ världarna
  var ENV = { x: 0, z: -8 }, WON = { x: -21, z: -7 }, CRA = { x: 21, z: 1 }, SAN = { x: 0, z: -43, r: 9 };
  var AREA = { minX: -34, maxX: 34, minZ: -30, maxZ: 16 };

  var WORLDS = [
    // ================================================================ Samlarna: tidvattensbibliotek
    { id: 'samlarna', species: 'samlarna', name: 'Tidvattensbiblioteket', people: 'Samlarna', envoyName: 'Hyllvakten', tree: 'embassy-samlarna', accent: 0x2ad4a0,
      hint: 'Samlarnas bibliotek i tidvattnet på en varm havsplanet.', intro: 'Det här är Tidvattensbiblioteket hos Samlarna. En hylla för varje art de hoppas höra av, nästan alla tomma.',
      ambient: 0.4, fog: [0xb9805c, 70, 620], charLight: [[0.5, 0.42, 0.36], [1.0, 0.72, 0.5], [0.2, 0.7, 0.6]], tribute: 'water-ice', gateRep: 8, giftRep: 15,
      gift: { bp: 'samlarskiva', say: 'Du fick ritningen till en samlarskiva. Bygg den i verkstaden, så suger den upp lösa resurser åt dig.' },
      wonder: { id: 'hyllan', title: 'Människornas hylla', label: 'Ställ en hälsning på människornas hylla', points: 40,
        text: 'Samlarna byggde en hylla för varje art de trodde fanns, långt innan någon svarade. Människornas hylla stod tom i fyra tusen år.',
        say: 'Du ställde en hälsning på hyllan. Den är inte tom längre. Huden på alla i närheten slår om till gult.' },
      craft: { name: 'samlarskivan', text: 'En låg skiva i grönskimrande metall som svävar en dryg meter över sanden utan ett ljud.',
        inside: 'Inuti finns ett enda runt rum, fuktigt och varmt. Väggarna är täckta av små fack med stenar, snäckor och skrot från hundra världar, alla med en lapp.' },
      scene: function (B) {
        var m = M(), org = m.alienOrganic({ tint: 0x3fb89c }), org2 = m.alienOrganic({ tint: 0x1c6a6e }), strip = m.lightStrip({ color: 0x7affdc }), gold = m.lightStrip({ color: 0xffd27a }), i, a, x, z;
        B.sky({ top: 0x1a5f78, horizon: 0xffa25a, ground: 0x0f4650, sunDir: [-0.45, 0.14, -1], sunColor: 0xffb070, sunSize: 0.085, clouds: 0.5, stars: 0.12 });
        var sea = new THREE.Mesh(new THREE.PlaneGeometry(3600, 3600), waterMat(0x0d5560, 0xffa868, 0xffe0b0)); sea.rotation.x = -PI / 2; sea.position.y = -0.4; B.g.add(sea);
        B.ground(m.sand({ tint: 0xb08a64 }), 64);
        // kännetecknet: en stor måne lågt över havet (den som driver tidvattnet), upplyst från solsidan
        try { var mm = m.regolith({ tint: 0xd8ccbc }).clone(); mm.fog = false; var md = new V3(0.62, 0.36, -1).normalize().multiplyScalar(3200), moon = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 32), mm); moon.position.copy(md); moon.rotation.set(0.4, 1.2, 0); B.g.add(moon); B.glow(0xffd8b0, 1500, md.x, md.y, md.z, 0.14); } catch (e) { warn('moon', e); }
        B.dir(0xffb27a, 1.25, [-0.45, 0.3, -1]); B.point(0x2ad4a0, 1.3, 50, 0, 7, -14); B.point(0xffc078, 1.0, 36, 0, 5, -43); B.point(0x7affdc, 0.9, 30, WON.x, 5, WON.z);
        // hyllbågar runt torget
        var cx = 0, cz = -14, r = 14, n = 17, shelf = HR.fx.geo.box(4.7, 5, 0.9), niche = HR.fx.geo.box(1.0, 0.9, 0.12), cap = HR.fx.geo.box(5.0, 0.3, 1.3);
        for (i = 0; i < n; i++) {
          a = i / n * 2 * PI; var da = Math.abs(((a + PI) % (2 * PI)) - PI); if (da < 0.62 || da > PI - 0.4) continue;
          x = cx + Math.sin(a) * r; z = cz + Math.cos(a) * r;
          B.add(org2, shelf, x, 2.5, z, { rot: [0, a, 0] }); B.add(org, cap, x, 5.1, z, { rot: [0, a, 0] }); B.solid(x, z, 2.3, 6);
          for (var row = 0; row < 3; row++) for (var c = -1; c <= 1; c++) B.add((i * 7 + row * 3 + c) % 11 === 0 ? gold : strip, niche, x - Math.sin(a) * 0.44 + Math.cos(a) * c * 1.45, 1.1 + row * 1.5, z - Math.cos(a) * 0.44 - Math.sin(a) * c * 1.45, { rot: [0, a, 0] });
        }
        // snäcktorn
        var ring = new THREE.TorusGeometry(1, 0.2, 10, 28), top = new THREE.SphereGeometry(1, 16, 12);
        [[-36, -30, 1.2], [36, -26, 1.0], [-42, 12, 0.8], [40, 22, 0.9], [-14, -58, 1.5], [18, -57, 1.3]].forEach(function (t) {
          for (var k = 0; k < 11; k++) { var rr = (6.2 - k * 0.5) * t[2]; B.add(k % 2 ? org2 : org, ring, t[0] + Math.sin(k * 0.9) * 0.5, (0.8 + k * 1.7) * t[2], t[1] + Math.cos(k * 0.9) * 0.5, { rot: [PI / 2, 0, 0], scale: [rr, rr, 5 * t[2]] }); }
          B.add(gold, top, t[0], 20.2 * t[2], t[1], { scale: 0.9 * t[2] }); B.glow(0xffd27a, 9 * t[2], t[0], 20.2 * t[2], t[1], 0.7); B.solid(t[0], t[1], 6 * t[2], 20);
        });
        // tidvattenpölar
        var pool = new THREE.CircleGeometry(1, 24), pm = m.emissive({ color: 0x2ad4a0, power: 0.75 });
        for (i = 0; i < 26; i++) { a = B.rnd() * 6.28; var d = 10 + B.rnd() * 50, s = 0.8 + B.rnd() * 2.6; B.add(pm, pool, Math.sin(a) * d, 0.05, Math.cos(a) * d, { rot: [-PI / 2, 0, 0], scale: [s, s * (0.6 + B.rnd() * 0.5), 1] }); }
        // undret: människornas hylla
        B.add(org, new THREE.TorusGeometry(3.2, 0.55, 10, 26, PI), WON.x, 0, WON.z - 1.2); B.add(org2, HR.fx.geo.box(5.4, 4.2, 0.7), WON.x, 2.1, WON.z - 1.5);
        B.add(gold, HR.fx.geo.box(1.5, 1.3, 0.12), WON.x, 2.2, WON.z - 1.12); B.glow(0xffd27a, 4, WON.x, 2.2, WON.z - 0.8, 0.6);
        B.label('HYLLA 12 · MÄNNISKOR', WON.x, 3.6, WON.z - 1.1, { size: 0.26, color: '#ffe6a8' }); B.solid(WON.x, WON.z - 1.5, 2.7, 5); B.wonder(WON.x, 1.6, WON.z + 0.4);
        // farkosten
        var sc = B.mesh(saucerGeo(4.2, 2.2), m.alienAlloy({ tint: 0x8fe8cc }), CRA.x, 2.6, CRA.z); var gl = B.glow(0x2ad4a0, 7, CRA.x, 1.7, CRA.z, 0.8);
        B.add(m.emissive({ color: 0x2ad4a0, power: 0.6 }), new THREE.CircleGeometry(3.4, 32), CRA.x, 0.06, CRA.z, { rot: [-PI / 2, 0, 0] });
        B.anim(function (dt, t) { sc.position.y = 2.6 + Math.sin(t * 0.8) * 0.18; sc.rotation.y += dt * 0.25; gl.position.y = sc.position.y - 0.9; }); B.craft(CRA.x, 1.5, CRA.z);
        // inre salen
        var col = new THREE.CylinderGeometry(1.6, 2.3, 8, 12), capG = new THREE.SphereGeometry(0.7, 12, 10);
        B.sanctum(SAN.x, SAN.z, SAN.r, function (px, pz) { B.add(org, col, px, 4, pz); B.add(gold, capG, px, 8.5, pz); });
        B.add(strip, new THREE.TorusGeometry(SAN.r - 2.6, 0.08, 6, 48), SAN.x, 0.08, SAN.z, { rot: [PI / 2, 0, 0] });
        B.envoy(ENV.x, ENV.z, PI); B.flush(); B.crowd(8, AREA);
      } },

    // ================================================================ Pulsväktarna: kristallstad
    { id: 'pulsvaktarna', species: 'pulsvaktarna', name: 'Taktstaden', people: 'Pulsväktarna', envoyName: 'Taktmästaren', tree: 'embassy-pulsvaktarna', accent: 0x4fb3ff,
      hint: 'Pulsväktarnas kristallstad under en millisekundpulsar.', intro: 'Det här är Taktstaden hos Pulsväktarna. Hela staden blinkar i takt med pulsaren ovanför, nedväxlat så att du hinner se det.',
      ambient: 0.42, fog: [0x04060e, 70, 900], charLight: [[0.3, 0.38, 0.55], [0.7, 0.85, 1.0], [0.3, 0.6, 1.0]], tribute: 'iron-nickel', gateRep: 8, giftRep: 15,
      gift: { bp: 'pulskapsel', say: 'Du fick ritningen till en pulskapsel. Den blinkar i takt med en pulsar och vässar din mottagare.' },
      wonder: { id: 'taktkristallen', title: 'Taktkristallen', label: 'Ställ skeppsklockan efter Taktkristallen', points: 40,
        text: 'En svävande kristall som slår 641 gånger i sekunden, exakt som pulsaren. Pulsväktarna har räknat varje slag sedan deras sol dog.',
        say: 'Skeppsklockan går nu efter Taktkristallen. ADA noterar: vi låg elva nanosekunder fel.', fx: function (B) { HR.post.params.shake = Math.max(HR.post.params.shake, 0.5); } },
      craft: { name: 'pulskapseln', text: 'En slät vit kapsel utan vingar, fönster eller synliga motorer. Den blinkar svagt i takt med staden.',
        inside: 'Inuti finns inga reglage. Väggen framför dig visar en enda sak: pulsarens slag som en rak rad av ljuspunkter, och bredvid den din egen puls, ojämn och långsam.' },
      scene: function (B) {
        var m = M(), cry = m.alienCrystal({ tint: 0x9fd0ff }), cry2 = m.alienCrystal({ tint: 0x5f8fe0 }), strip = m.lightStrip({ color: 0x8fd0ff }), i, a, x, z;
        var sd = new V3(0.3, 0.52, -1).normalize();
        B.sky({ top: 0x010208, horizon: 0x1a1238, ground: 0x040408, sunDir: [sd.x, sd.y, sd.z], sunColor: 0xcfe6ff, sunSize: 0.012, stars: 1 });
        B.ground(m.rock({ tint: 0x3a3440 }), 1400);
        var pulse = B.point(0x4fb3ff, 1.6, 90, 0, 12, -14), l2 = B.point(0x9fd0ff, 1.2, 40, WON.x, 6, WON.z); B.point(0x6f9fff, 1.0, 40, 0, 6, -43); B.dir(0xbfd8ff, 0.5, [0.3, 0.52, -1]);
        // pulsarens strålar
        var bg = new THREE.Group(); bg.position.copy(sd).multiplyScalar(3200); bg.lookAt(0, 0, 0); B.g.add(bg);
        var beam = new THREE.Mesh(new THREE.PlaneGeometry(5200, 70), addMat(0x9fd0ff, 0.9, beamTex())); bg.add(beam); var core = HR.fx.glow({ color: 0xcfe6ff, size: 260 }); bg.add(core);
        B.anim(function (dt, t) { beam.rotation.z = t * 0.9; var k = 0.5 + 0.5 * Math.pow(Math.abs(Math.sin(t * 2.82)), 6); pulse.intensity = 1.0 + k * 1.5; l2.intensity = 0.7 + k * 1.0; });
        // spiror
        var hexG = flat(new THREE.CylinderGeometry(0.55, 1, 1, 6)), tipG = flat(new THREE.ConeGeometry(0.55, 0.35, 6));
        function spire(px, pz, r, h, tx, tz, mat) { B.add(mat, hexG, px, h / 2 - 0.3, pz, { rot: [tx, B.rnd() * 3, tz], scale: [r, h, r] }); B.add(mat, tipG, px - tz * h * 0.5 * 1.0 + 0, h - 0.3 + h * 0.17, pz + tx * h * 0.5, { rot: [tx, 0, tz], scale: [r, h, r] }); }
        for (i = 0; i < (LOW ? 26 : 38); i++) {
          a = B.rnd() * 6.28; var d = 24 + B.rnd() * 34; x = Math.sin(a) * d; z = -14 + Math.cos(a) * d;
          if (z > 14 && Math.abs(x) < 20) continue; if (Math.hypot(x - WON.x, z - WON.z) < 8 || Math.hypot(x - CRA.x, z - CRA.z) < 8 || Math.hypot(x - SAN.x, z - SAN.z) < 14 || (Math.abs(x) < 6 && z > -36)) continue;
          var r = 1.2 + B.rnd() * 2.2, h = 9 + B.rnd() * 30 * (d / 50);
          spire(x, z, r, h, 0, 0, i % 3 ? cry : cry2); B.solid(x, z, r * 0.9, h);
          for (var k = 0; k < 3; k++) { var aa = B.rnd() * 6.28, rr = r * (0.3 + B.rnd() * 0.4); B.add(i % 2 ? cry2 : cry, hexG, x + Math.sin(aa) * r * 1.2, 1.2, z + Math.cos(aa) * r * 1.2, { rot: [Math.cos(aa) * 0.5, 0, -Math.sin(aa) * 0.5], scale: [rr, 2.5 + B.rnd() * 4, rr] }); }
        }
        // fjärran jättespiror
        for (i = 0; i < 16; i++) { a = i / 16 * 6.28 + B.rnd() * 0.3; var dd = 110 + B.rnd() * 160; B.add(cry2, hexG, Math.sin(a) * dd, 30, Math.cos(a) * dd, { rot: [(B.rnd() - 0.5) * 0.3, 0, (B.rnd() - 0.5) * 0.3], scale: [8 + B.rnd() * 9, 70 + B.rnd() * 90, 8 + B.rnd() * 9] }); }
        // torget
        B.add(m.alienAlloy({ tint: 0x39414e }), flat(new THREE.CylinderGeometry(10, 10.4, 0.24, 6)), 0, 0.12, -10); B.add(strip, new THREE.TorusGeometry(9.2, 0.07, 6, 6), 0, 0.27, -10, { rot: [PI / 2, 0, PI / 6] });
        B.add(strip, HR.fx.geo.box(0.16, 0.05, 24), 0, 0.03, 6); B.box(-10, 0, -19, 10, 0.24, -1);
        // undret
        var tk = B.mesh(flat(new THREE.OctahedronGeometry(2.2, 0)), m.alienCrystal({ tint: 0xdff0ff }), WON.x, 5, WON.z, { scale: [1, 1.7, 1] });
        var r1 = B.fx(HR.fx.holoRing(3.4, { color: 0x4fb3ff }), WON.x, 5, WON.z), r2 = B.fx(HR.fx.holoRing(4.2, { color: 0x9fd0ff }), WON.x, 5, WON.z); if (r2) r2.object.rotation.x = 1.1; if (r1) r1.object.rotation.z = 0.5;
        var tg = B.glow(0x9fd0ff, 10, WON.x, 5, WON.z, 0.8); B.add(cry2, hexG, WON.x, 0.4, WON.z, { scale: [3.2, 0.8, 3.2] }); B.solid(WON.x, WON.z, 2.4, 0.8);
        B.anim(function (dt, t) { tk.rotation.y += dt * 0.5; tk.position.y = 5 + Math.sin(t * 0.7) * 0.25; tg.material.opacity = 0.5 + 0.5 * Math.pow(Math.abs(Math.sin(t * 2.82)), 6); });
        B.wonder(WON.x, 2.2, WON.z, 5.5);
        // farkosten
        var tt = B.mesh(new THREE.SphereGeometry(1, 32, 20), m.alienAlloy({ tint: 0xf2f6ff }), CRA.x, 2.3, CRA.z, { scale: [1.5, 1.5, 4.4], rot: [0, 0.5, 0] }); var cg = B.glow(0x4fb3ff, 6, CRA.x, 1.2, CRA.z, 0.7);
        B.anim(function (dt, t) { tt.position.y = 2.3 + Math.sin(t * 1.1) * 0.12; cg.material.opacity = 0.35 + 0.5 * Math.pow(Math.abs(Math.sin(t * 2.82)), 6); }); B.craft(CRA.x, 1.5, CRA.z);
        B.sanctum(SAN.x, SAN.z, SAN.r, function (px, pz, an, k) { B.add(k % 2 ? cry : cry2, hexG, px, 5, pz, { rot: [0, an, 0], scale: [2.6, 11 + (k % 3) * 2, 2.6] }); B.add(k % 2 ? cry : cry2, tipG, px, 12.2 + (k % 3) * 2.34, pz, { rot: [0, an, 0], scale: [2.6, 11 + (k % 3) * 2, 2.6] }); });
        B.envoy(ENV.x, ENV.z, PI, 0.24); B.flush(); B.crowd(8, AREA);
      } },

    // ================================================================ Kvillrarna: havsbotten under is
    { id: 'kvillrarna', species: 'kvillrarna', name: 'Sångdjupet', people: 'Kvillrarna', envoyName: 'Försångaren', tree: 'embassy-kvillrarna', accent: 0xff4fc8,
      hint: 'Kvillrarnas stad på havsbottnen under en ismånes skal.', intro: 'Det här är Sångdjupet hos Kvillrarna, på havsbottnen under en ismåne. Dräkten håller trycket; du väger nästan ingenting här.',
      ambient: 0.36, gravity: 3.0, fog: [0x04252f, 2, 78], charLight: [[0.25, 0.45, 0.5], [0.5, 0.9, 0.9], [1.0, 0.4, 0.8]], tribute: 'silicon', gateRep: 8, giftRep: 15,
      gift: { bp: 'kvillerring', say: 'Du fick ritningen till en kvillerring. Den sicksackar före skeppet som spanare och flyger aldrig rakt.' },
      wonder: { id: 'stjarnbrunnen', title: 'Stjärnbrunnen', label: 'Titta upp genom Stjärnbrunnen', points: 40,
        text: 'Hålet som Kvillrarna borrade genom tjugo kilometer is för två hundra år sedan. Genom det såg de stjärnor för första gången.',
        say: 'Långt där uppe, genom isen, syns en enda ljus prick. För Kvillrarna var det beviset på att det finns något utanför taket.' },
      craft: { name: 'kvillerringen', text: 'En stående ring av rosa ljus med en virvlande yta i mitten. Kvillrarna simmar rakt igenom den och kommer ut någon annanstans.',
        inside: 'Du kliver in i ringen. Under ett ögonblick hör du hela havet sjunga samma glidton, och sedan står du på andra sidan med vått visir.' },
      scene: function (B) {
        var m = M(), rock = m.rock({ tint: 0x2a3a42 }), org = m.alienOrganic({ tint: 0xc0508a }), pink = m.emissive({ color: 0xff6ad0, power: 1.1 }), teal = m.emissive({ color: 0x3affd8, power: 1.0 }), i, a, x, z, d;
        B.sky({ top: 0x031a22, horizon: 0x01080c, ground: 0x010608, sunDir: [0, -1, 0], sunColor: 0x000000, stars: 0 });
        B.ground(m.sand({ tint: 0x587078 }), 180);
        var ice = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), new THREE.MeshBasicMaterial({ map: crackTex('#052a36', '#7ff0ff', 46, 'kv-ice') })); ice.material.map.repeat.set(7, 7); ice.rotation.x = PI / 2; ice.position.y = 30; B.g.add(ice);
        B.point(0xff4fc8, 1.5, 46, 0, 6, -12); B.point(0x3affd8, 1.3, 44, WON.x, 8, WON.z); B.point(0xff7a2a, 1.6, 34, 26, 7, -28); B.point(0xff6ad0, 1.1, 34, 0, 5, -43);
        // skorstenar (svarta rökare)
        var chim = moundGeo(1, 1);
        [[26, -28, 2.6, 9], [31, -22, 1.8, 6], [-34, -30, 2.2, 8], [-30, 14, 1.6, 5.5], [36, 16, 2, 7], [-12, -58, 2.4, 9]].forEach(function (c, k) {
          B.add(rock, chim, c[0], 0, c[1], { scale: [c[2], c[3], c[2]] }); B.solid(c[0], c[1], c[2] * 0.75, c[3]);
          B.glow(0xff7a2a, 3.5, c[0], c[3] + 0.3, c[1], 0.8); if (k < (LOW ? 2 : 4)) { try { B.fx(HR.fx.steamVent({ height: 9, color: 0x1a2226, rate: 1 }), c[0], c[3], c[1]); } catch (e) {} }
        });
        // bubbelhus
        var bub = new THREE.SphereGeometry(1, 28, 18), glass = m.glass({ tint: 0xff9de1, opacity: 0.16 }), ringG = new THREE.TorusGeometry(1, 0.035, 6, 40);
        [[-14, -16, 4.2], [14, -20, 4.8], [-24, 4, 3.6], [12, 12, 3.2], [-6, -28, 3.4], [30, -4, 3.8], [-38, -8, 4.4]].forEach(function (b, k) {
          B.mesh(bub, glass, b[0], b[2] * 0.55, b[1], { scale: b[2] }); B.add(k % 2 ? pink : teal, ringG, b[0], 0.1, b[1], { rot: [PI / 2, 0, 0], scale: [b[2] * 0.84, b[2] * 0.84, 1] });
          B.add(k % 2 ? pink : teal, ringG, b[0], b[2] * 0.55, b[1], { rot: [PI / 2, 0, 0], scale: [b[2] * 1.0, b[2] * 1.0, 1] }); B.add(org, new THREE.SphereGeometry(0.8, 12, 10), b[0], 0.3, b[1], { scale: [1.4, 0.6, 1.4] });
          B.glow(k % 2 ? 0xff4fc8 : 0x3affd8, b[2] * 1.6, b[0], b[2] * 0.5, b[1], 0.45); B.solid(b[0], b[1], b[2] * 0.72, b[2] * 1.5);
        });
        // lysande tång
        var kelp = new THREE.CylinderGeometry(0.03, 0.12, 1, 5), bulb = new THREE.SphereGeometry(0.16, 8, 6);
        for (i = 0; i < (LOW ? 70 : 130); i++) { a = B.rnd() * 6.28; d = 9 + B.rnd() * 62; x = Math.sin(a) * d; z = Math.cos(a) * d; if (z > 16 && Math.abs(x) < 14) continue; var h = 2.5 + B.rnd() * 8, mt = B.rnd() < 0.5 ? pink : teal, tx = (B.rnd() - 0.5) * 0.3, tz = (B.rnd() - 0.5) * 0.3; B.add(mt, kelp, x - tz * h / 2, h / 2, z + tx * h / 2, { rot: [tx, 0, tz], scale: [1, h, 1] }); B.add(mt, bulb, x - tz * h, h, z + tx * h); }
        try { B.g.add(HR.fx.snow([-70, 0, -70, 70, 29, 70], { count: LOW ? 300 : 700, speed: 0.35, wind: [0.25, 0.1] }).object); } catch (e) {}
        // undret: stjärnbrunnen
        try { B.fx(HR.fx.tractorCone(30, 4.5, { color: 0xbff4ff }), WON.x, 30, WON.z); } catch (e) {}
        B.mesh(new THREE.CircleGeometry(2.2, 24), m.emissive({ color: 0xdffaff, power: 2 }), WON.x, 29.9, WON.z, { rot: [PI / 2, 0, 0] }); B.glow(0xbff4ff, 14, WON.x, 29, WON.z, 0.9);
        for (i = 0; i < 9; i++) { a = i / 9 * 6.28; B.add(rock, new THREE.DodecahedronGeometry(0.9, 0), WON.x + Math.sin(a) * 5, 0.4, WON.z + Math.cos(a) * 5, { rot: [a, a * 2, 0], scale: [1, 0.8 + (i % 3) * 0.3, 1] }); }
        B.add(teal, new THREE.TorusGeometry(4.4, 0.06, 6, 40), WON.x, 0.08, WON.z, { rot: [PI / 2, 0, 0] }); B.wonder(WON.x, 1.6, WON.z, 4.6);
        // farkosten
        B.add(pink, new THREE.TorusGeometry(2.5, 0.2, 12, 48), CRA.x, 3.1, CRA.z, { rot: [0, -0.6, 0] }); B.add(org, new THREE.TorusGeometry(2.5, 0.42, 10, 40, PI * 0.5), CRA.x, 3.1, CRA.z, { rot: [0, -0.6, PI * 1.25] });
        try { var pr = B.fx(HR.fx.portalRing(2.3, { color: 0xff4fc8 }), CRA.x, 3.1, CRA.z); pr.object.rotation.y = -0.6; } catch (e) {}
        B.craft(CRA.x, 1.6, CRA.z);
        // inre salen: körsalens rör
        var pipe = new THREE.CylinderGeometry(1.5, 2.2, 1, 12, 1, true), lip = new THREE.TorusGeometry(1.5, 0.25, 8, 20);
        B.sanctum(SAN.x, SAN.z, SAN.r, function (px, pz, an, k) { var hh = 7 + (k * 5 % 4) * 1.6; B.add(org, pipe, px, hh / 2, pz, { scale: [1, hh, 1] }); B.add(k % 2 ? pink : teal, lip, px, hh, pz, { rot: [PI / 2, 0, 0] }); });
        B.envoy(ENV.x, ENV.z, PI, 0.3); B.flush();
        B.crowd(9, AREA, { speed: 1.5, groundAt: function (gx, gz, ph) { return 1.1 + Math.sin(uT.value * 0.5 + ph) * 0.8 + Math.sin(gx * 0.2 + gz * 0.17) * 0.5; } });
      } },

    // ================================================================ Räknarna: datavalv i matrjosjkahjärnan
    { id: 'raknarna', species: 'raknarna', name: 'Valv 61', people: 'Räknarna', envoyName: 'Gränssnitt 7', tree: 'embassy-raknarna', accent: 0x00e5ff,
      hint: 'Ett datavalv i ett av matrjosjkahjärnans skal.', intro: 'Det här är Valv 61 i Räknarnas matrjosjkahjärna: ett skal av tänkande maskiner runt en röd dvärg. Här räknar de långsamt, med flit.',
      ambient: 0.36, flatGround: true, fog: [0x020a0e, 30, 300], charLight: [[0.2, 0.3, 0.34], [0.4, 0.9, 1.0], [1.0, 0.25, 0.15]], tribute: 'copper', gateRep: 8, giftRep: 15,
      gift: { bp: 'raknarmoln', say: 'Du fick ritningen till ett räknarmoln: tänkande korn som räknar ihop sig till lins, antenn eller sköld.' },
      wonder: { id: 'langsamma-tanken', title: 'Den långsamma tanken', label: 'Läs av Den långsamma tanken', points: 45,
        text: 'En enda beräkning som Räknarna påbörjade för tiotusen år sedan och tänker klart först när universum har svalnat. Kallare kretsar räknar billigare.',
        say: 'Tanken är till 61 procent klar. Räknarna säger inte vad frågan var. De säger bara att svaret blir billigare för varje grad universum svalnar.' },
      craft: { name: 'räknarmolnet', text: 'Ett moln av grå korn som håller formen av ett skepp så länge någon tittar på det.',
        inside: 'Du kliver in och molnet sluter sig. Kornen bildar ett säte, sedan en ruta, sedan en karta över var du har varit i dag. Ingenting här är byggt i förväg.' },
      scene: function (B) {
        var m = M(), dark = m.alienAlloy({ tint: 0x1c2228 }), stack = m.metal({ tint: 0x20262e, brushed: true }), cy = m.lightStrip({ color: 0x00e5ff }), red = m.lightStrip({ color: 0xff3a20 }), i, j, x, z;
        B.sky({ top: 0x000000, horizon: 0x2a0606, ground: 0x000000, sunDir: [0, 0.8, -1], sunColor: 0xff3a1c, sunSize: 0.2, stars: 0 });
        B.ground(dark, 900);
        B.dir(0xff4a30, 0.55, [0, 0.8, -1]); B.point(0x00e5ff, 1.5, 60, 0, 9, -12); B.point(0x00e5ff, 1.2, 40, WON.x, 7, WON.z); B.point(0x00e5ff, 1.1, 40, 0, 6, -43); B.point(0x40f0ff, 0.9, 40, CRA.x, 6, CRA.z);
        // ljusraster i golvet
        var ln = HR.fx.geo.box(0.1, 0.04, 400), ln2 = HR.fx.geo.box(400, 0.04, 0.1);
        for (i = -12; i <= 12; i++) { B.add(cy, ln, i * 8 + 4, 0.02, -40); B.add(cy, ln2, 0, 0.02, i * 8 + 4); }
        // datastaplar i gångar
        var bx = HR.fx.geo.box(1, 1, 1), n = 0;
        for (i = -5; i <= 5; i++) for (j = -8; j <= 4; j++) {
          x = i * 16 + (j % 2 ? 0 : 8) * 0 + (i < 0 ? -4 : i > 0 ? 4 : 0); z = j * 8; if (i === 0) continue; if (Math.abs(x) < 9 && z > -34) continue;
          if (Math.hypot(x - WON.x, z - WON.z) < 9 || Math.hypot(x - CRA.x, z - CRA.z) < 9 || Math.hypot(x - SAN.x, z - SAN.z) < 14 || (z > 16 && Math.abs(x) < 22)) continue;
          var h = 9 + ((i * 31 + j * 17 + 400) % 7) * 2.6; B.add(stack, bx, x, h / 2, z, { scale: [3.4, h, 3.4], uv: [3.4, h] }); B.solid(x, z, 1.7, h);
          B.add(cy, bx, x, h / 2, z + 1.72, { scale: [0.1, h - 1.2, 0.04] }); B.add(cy, bx, x + 1.0, h / 2, z + 1.72, { scale: [0.05, h - 3, 0.04] }); B.add(cy, bx, x - 1.72, h / 2, z, { scale: [0.04, h - 1.2, 0.1] }); B.add(cy, bx, x + 1.72, h / 2, z, { scale: [0.04, h - 1.2, 0.1] });
          B.add((n++ % 5) ? cy : red, bx, x, h + 0.06, z, { scale: [3.0, 0.08, 0.14] });
        }
        // fjärran torn
        for (i = 0; i < 40; i++) { var a = i / 40 * 6.28, d = 130 + B.rnd() * 300, hh = 40 + B.rnd() * 160; B.add(stack, bx, Math.sin(a) * d, hh / 2, Math.cos(a) * d, { scale: [14, hh, 14], uv: [14, hh] }); B.add(cy, bx, Math.sin(a) * d, hh / 2, Math.cos(a) * d, { scale: [14.3, 0.5, 14.3] }); }
        // skalbågar över himlen
        var arc = new THREE.TorusGeometry(1500, 5, 5, 90, PI);
        B.add(m.emissive({ color: 0x00a8c8, power: 0.9 }), arc, 0, -40, -200, { rot: [0, 0.5, 0] }); B.add(m.emissive({ color: 0x00a8c8, power: 0.9 }), arc, 0, -40, 300, { rot: [0.2, -0.4, 0], scale: 1.3 }); B.add(m.emissive({ color: 0x8a2416, power: 0.9 }), arc, 300, -40, 0, { rot: [-0.25, 1.4, 0], scale: 1.6 });
        // skärmar
        var primes = ['2 3 5 7 11 13 17 19', '23 29 31 37 41 43', '47 53 59 61 67 71', '2^61 - 1 = PRIMTAL', 'TANKE 1 AV 1', 'KLAR: 61 %', 'TEMP 2,7 K', 'VÄNTAR PÅ KYLA'];
        try { [[-8.2, -22, PI / 2], [8.2, -22, -PI / 2]].forEach(function (s) { var sm = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), M().screen(HR.fx.screens.textScroll(primes, { color: '#00e5ff' }))); sm.position.set(s[0], 3.4, s[1]); sm.rotation.y = s[2]; B.g.add(sm); }); } catch (e) {}
        // undret
        try {
          var th = HR.fx.hologram(new THREE.IcosahedronGeometry(2.4, 1), { color: 0x00e5ff, base: true, baseY: -4.4, baseRadius: 3 }); th.object.position.set(WON.x, 5, WON.z); B.g.add(th.object);
          var th2 = HR.fx.hologram(new THREE.TorusKnotGeometry(1.1, 0.16, 90, 8, 2, 5), { color: 0xff5a3a }); th2.object.position.set(WON.x, 5, WON.z); B.g.add(th2.object);
          B.anim(function (dt) { th.object.rotation.y += dt * 0.08; th2.object.rotation.y -= dt * 0.03; th2.object.rotation.x += dt * 0.02; });
          var ht = HR.fx.holoText('TANKE 1 AV 1\n61 % KLAR', { size: 0.5, color: 0x00e5ff }); ht.object.position.set(WON.x, 9, WON.z); B.g.add(ht.object);
        } catch (e) { warn('raknar-wonder', e); }
        B.add(cy, new THREE.TorusGeometry(3.6, 0.08, 6, 48), WON.x, 0.1, WON.z, { rot: [PI / 2, 0, 0] }); B.wonder(WON.x, 1.8, WON.z, 5.5);
        // farkosten: ett moln
        try {
          B.g.add(HR.fx.dustMotes([CRA.x - 3.5, 0.8, CRA.z - 5, CRA.x + 3.5, 4.6, CRA.z + 5], { count: LOW ? 500 : 1400, color: 0xc8e8f0 }).object);
          var ch = HR.fx.hologram(new THREE.SphereGeometry(1, 20, 14), { color: 0x00e5ff, opacity: 0.5 }); ch.object.position.set(CRA.x, 2.7, CRA.z); ch.object.scale.set(2.6, 1.5, 4.4); B.g.add(ch.object);
        } catch (e) { warn('raknar-craft', e); }
        B.add(cy, new THREE.TorusGeometry(4.6, 0.08, 6, 48), CRA.x, 0.1, CRA.z, { rot: [PI / 2, 0, 0] }); B.craft(CRA.x, 1.6, CRA.z);
        B.sanctum(SAN.x, SAN.z, SAN.r, function (px, pz, an) { B.add(stack, bx, px, 5.5, pz, { rot: [0, an, 0], scale: [3.6, 11, 2.4], uv: [3.6, 11] }); B.add(cy, bx, px - Math.sin(an) * 1.22, 5.5, pz - Math.cos(an) * 1.22, { rot: [0, an, 0], scale: [0.12, 9.5, 0.05] }); B.add(red, bx, px, 11.1, pz, { rot: [0, an, 0], scale: [3.2, 0.1, 0.2] }); });
        B.envoy(ENV.x, ENV.z, PI); B.flush(); B.crowd(6, AREA, { speed: 0.8 });
      } },

    // ================================================================ Sistaljusfolket: sista ljusets tillflykt
    { id: 'sistaljusfolket', species: 'sistaljusfolket', name: 'Sista härden', people: 'Sistaljusfolket', envoyName: 'Härdvaktaren', tree: 'embassy-sistaljusfolket', accent: 0xff6a3d,
      hint: 'Sistaljusfolkets tillflykt intill en av de sista röda dvärgarna.', intro: 'Det här är Sista härden hos Sistaljusfolket, biljoner år fram i tiden. Himlen är svart: alla andra galaxer har försvunnit bortom horisonten.',
      ambient: 0.34, fog: [0x0a0302, 25, 700], charLight: [[0.3, 0.2, 0.17], [1.0, 0.5, 0.3], [0.5, 0.15, 0.1]], tribute: 'carbon', gateRep: 8, giftRep: 15,
      gift: { res: { 'exotic-matter': 2, 'signal-crystal': 4 }, name: 'exotisk materia och signalkristaller', say: 'Du fick exotisk materia och signalkristaller ur härdens förråd. De säger att de ändå inte hinner använda dem.' },
      wonder: { id: 'galaxminnet', title: 'Galaxminnet', label: 'Berätta att himlen var full av galaxer', points: 45,
        text: 'En sal med bilder av en himmel ingen levande har sett. Sistaljusfolket har slutat tro på dem. Rymdens expansion har fört allt utom deras egen galax ur sikte.',
        say: 'Du berättar om din himmel: hundratals miljarder galaxer. Det blir tyst. Sedan tänder någon de gamla bilderna igen.', fx: function (B) { if (B.galaxies) B.galaxies.forEach(function (g) { g.visible = true; }); } },
      craft: { name: 'glödklotet', text: 'Ett mörkrött klot som håller sig svävande med minsta möjliga energi. Det är varmt att stå bredvid.',
        inside: 'Inuti är allt lågt och trångt, byggt för att spara värme. Ett enda instrument lyser: en mätare som visar hur mycket bränsle stjärnan har kvar. Den står på 4 biljoner år.' },
      scene: function (B) {
        var m = M(), stone = m.concrete({ tint: 0x7a5a50 }), dark = m.hull({ tint: 0x241a18 }), ember = m.lightStrip({ color: 0xff7a3a }), i, a, x, z;
        B.sky({ top: 0x000000, horizon: 0x1c0603, ground: 0x040201, sunDir: [0.12, 0.085, -1], sunColor: 0xff4416, sunSize: 0.19, stars: 0 });
        B.ground(m.regolith({ tint: 0x6a4a40 }), 1400);
        B.dir(0xff4a20, 0.95, [0.12, 0.2, -1]); var fire = B.point(0xff8a40, 1.8, 60, 0, 4, 2); B.point(0xff6a3d, 1.0, 36, 0, 5, -43); B.point(0x7fb0ff, 0.9, 30, WON.x, 5, WON.z);
        // härden
        B.add(stone, new THREE.CylinderGeometry(3.2, 3.8, 0.5, 24), 0, 0.25, 2); B.add(dark, new THREE.LatheGeometry([new THREE.Vector2(0.4, 0), new THREE.Vector2(0.5, 0.8), new THREE.Vector2(1.6, 1.5), new THREE.Vector2(1.45, 1.5), new THREE.Vector2(0.01, 1.0)], 20), 0, 0.5, 2);
        B.mesh(new THREE.SphereGeometry(0.55, 16, 12), m.emissive({ color: 0xffb060, power: 2 }), 0, 2.5, 2); var fg = B.glow(0xff7a3a, 9, 0, 2.6, 2, 0.9);
        try { var sb = HR.fx.shieldBubble(1.9, { color: 0xff6a3d }); sb.object.position.set(0, 2.5, 2); B.g.add(sb.object); } catch (e) {}
        B.solid(0, 2, 2.6, 2.2); B.anim(function (dt, t) { var k = 0.8 + 0.2 * Math.sin(t * 7.3) * Math.sin(t * 3.1); fire.intensity = 1.8 * k; fg.material.opacity = 0.7 + 0.3 * k; });
        // kupolbunkrar
        var dome = new THREE.SphereGeometry(1, 24, 12, 0, 2 * PI, 0, PI / 2), door = HR.fx.geo.box(1.2, 2.2, 0.2);
        [[-15, -16, 6], [15, -18, 6.5], [-27, -30, 5], [28, -32, 5.5], [-32, 8, 6], [34, 12, 5], [-16, 14, 4], [-48, -20, 8], [50, -10, 7]].forEach(function (d) {
          B.add(stone, dome, d[0], 0, d[1], { scale: [d[2], d[2] * 0.62, d[2]], uv: [d[2] * 4, d[2] * 2] }); B.solid(d[0], d[1], d[2] * 0.74, d[2] * 0.6);
          a = Math.atan2(-d[0], 2 - d[1]); B.add(ember, door, d[0] + Math.sin(a) * d[2] * 0.97, 1.0, d[1] + Math.cos(a) * d[2] * 0.97, { rot: [0, a, 0] }); B.add(ember, new THREE.SphereGeometry(0.25, 8, 6), d[0], d[2] * 0.62 + 0.1, d[1]);
        });
        // värmefångare: mörka blad vända mot stjärnan
        var mast = new THREE.CylinderGeometry(0.25, 0.4, 1, 8), leaf = HR.fx.geo.box(1, 1, 0.2);
        for (i = 0; i < 22; i++) { a = (i / 21 - 0.5) * 2.5; var d2 = 86 + (i % 3) * 26; x = Math.sin(a) * d2; z = -30 - Math.cos(a) * d2; var hh = 22 + (i % 4) * 7; B.add(dark, mast, x, hh / 2, z, { scale: [1.6, hh, 1.6] }); B.add(dark, leaf, x, hh + 5, z, { rot: [-0.25, 0, 0], scale: [15, 19, 1], uv: [4, 5] }); B.add(ember, leaf, x, hh - 4.6, z + 0.5, { rot: [-0.25, 0, 0], scale: [15, 0.12, 0.6] }); }
        // undret: galaxminnet
        B.add(stone, new THREE.CylinderGeometry(6, 6.4, 0.3, 28), WON.x, 0.15, WON.z); B.galaxies = [];
        try {
          [[0, 3.4, 0, 1.7, 0xbfd6ff], [-3, 5.2, -2, 1.0, 0xffd9a0], [3.2, 5.6, -1, 0.9, 0xcfc0ff], [1.5, 7, 2, 0.7, 0x9fe8ff], [-2.4, 6.6, 2.4, 0.8, 0xffffff]].forEach(function (q, k) {
            var hg = HR.fx.holoGalaxy(q[3], { color: q[4], count: LOW ? 500 : 1100 }); hg.object.position.set(WON.x + q[0], q[1], WON.z + q[2]); hg.object.rotation.set(0.5 + k, 0, k * 0.7); B.g.add(hg.object); if (k > 0 && !saved.wonder.sistaljusfolket) hg.object.visible = false; if (k > 0) B.galaxies.push(hg.object);
          });
        } catch (e) { warn('galaxminnet', e); }
        for (i = 0; i < 7; i++) { a = i / 7 * 6.28 + 0.4; B.add(stone, HR.fx.geo.box(1.1, 4.5, 0.5), WON.x + Math.sin(a) * 6.6, 2.25, WON.z + Math.cos(a) * 6.6, { rot: [0, a, 0.04 * (i % 3 - 1)] }); }
        B.wonder(WON.x, 1.8, WON.z, 5.5);
        // farkosten
        var orb = B.mesh(new THREE.SphereGeometry(2.2, 32, 20), m.alienAlloy({ tint: 0x8a342c }), CRA.x, 3, CRA.z); B.mesh(new THREE.TorusGeometry(2.25, 0.07, 6, 48), ember, CRA.x, 3, CRA.z, { rot: [PI / 2, 0, 0] }); var og = B.glow(0xff5a2a, 9, CRA.x, 2.6, CRA.z, 0.55);
        B.anim(function (dt, t) { orb.position.y = 3 + Math.sin(t * 0.5) * 0.1; og.material.opacity = 0.45 + 0.15 * Math.sin(t * 0.26); }); B.craft(CRA.x, 1.6, CRA.z);
        B.sanctum(SAN.x, SAN.z, SAN.r, function (px, pz, an, k) { B.add(stone, HR.fx.geo.box(4.3, 8 + (k % 3), 1.6), px, 4 + (k % 3) / 2, pz, { rot: [0, an, 0] }); B.add(ember, HR.fx.geo.box(0.12, 5, 0.1), px - Math.sin(an) * 0.84, 4, pz - Math.cos(an) * 0.84, { rot: [0, an, 0] }); });
        B.envoy(ENV.x, ENV.z, PI); B.flush(); B.crowd(8, AREA, { speed: 0.45 });
      } },

    // ================================================================ Gryningsvävarna: väv av plasma
    { id: 'gryningsvavarna', species: 'gryningsvavarna', name: 'Väven', people: 'Gryningsvävarna', envoyName: 'Första tråden', tree: 'embassy-gryningsvavarna', accent: 0xffb060,
      hint: 'Gryningsvävarnas väv av magnetfält intill en av de första stjärnorna.', intro: 'Det här är Väven hos Gryningsvävarna, 400 miljoner år efter Big Bang. Golvet är magnetfält och ljus. Stjärnan där borta är en av de allra första.',
      ambient: 0.7, gravity: 6.5, fog: null, charLight: [[0.55, 0.4, 0.5], [1.0, 0.8, 0.6], [0.7, 0.5, 1.0]], tribute: 'deuterium', gateRep: 8, giftRep: 15,
      gift: { bp: 'gryningsskarva', say: 'Du fick ritningen till en gryningsskärva: en kristall som minns ljus och låter tidsväljaren se längre.' },
      wonder: { id: 'vaggan', title: 'Grundämnenas vagga', label: 'Bevittna hur det första kolet föds', points: 50,
        text: 'En modell av stjärnans inre som Gryningsvävarna håller vid liv. I deras tid fanns nästan bara väte och helium. Allt tyngre, också kolet i dig, smiddes senare i stjärnor som den här.',
        say: 'Tre heliumkärnor slår ihop och blir kol. Vävarna vet att de själva aldrig får se vad kolet blir till. De ber dig hälsa.', fx: function () { HR.post.params.shake = Math.max(HR.post.params.shake, 0.4); } },
      craft: { name: 'gryningsskärvan', text: 'En avlång kristallskärva som svävar stilla och sakta vrider sig. Ljuset som går in i den kommer ut en stund senare.',
        inside: 'Det finns ingen insida att gå i. När du lägger handen mot ytan ser du i stället hur den här platsen såg ut för en timme sedan, och dig själv komma gående.' },
      scene: function (B) {
        var m = M(), gold = m.lightStrip({ color: 0xffc070 }), hot = m.lightStrip({ color: 0xff8c3a }), vio = m.lightStrip({ color: 0xc8a0ff }), cry = m.alienCrystal({ tint: 0xffd9a0 }), i, a, x, z;
        B.sky({ top: 0x1c0a40, horizon: 0xd0609a, ground: 0x3a1040, sunDir: [0.25, 0.3, -1], sunColor: 0xd8e6ff, sunSize: 0.12, clouds: 0.8, stars: 0.6 });
        var floor = new THREE.Mesh(new THREE.CircleGeometry(64, 72), weaveMat(0xffb060, 0x1a0a2a)); floor.geometry.rotateX(-PI / 2); B.g.add(floor);
        B.dir(0xd8e6ff, 1.0, [0.25, 0.45, -1]); B.point(0xffb060, 1.4, 60, 0, 8, -12); B.point(0xc8a0ff, 1.1, 40, 0, 6, -43); B.point(0xffffff, 1.2, 34, WON.x, 5, WON.z);
        // fältlinjer: bågar som bildar ett valv
        var arcG = new THREE.TorusGeometry(1, 0.004, 5, 48, PI);
        for (i = 0; i < 26; i++) { a = i / 26 * PI * 2; var r = 30 + (i % 4) * 9, off = (i % 3 - 1) * 12; B.add(i % 3 === 0 ? vio : i % 3 === 1 ? gold : hot, arcG, Math.cos(a) * off, 0, -6 + Math.sin(a) * off, { rot: [0, a, 0], scale: [r, r * (0.7 + (i % 5) * 0.12), r * 0.6] }); }
        for (i = 0; i < 9; i++) { a = i / 9 * 2 * PI; B.add(gold, arcG, Math.sin(a) * 120, -10, Math.cos(a) * 120, { rot: [0, a + 1.2, 0.3], scale: [160, 220, 90] }); }
        // plasmaslöjor
        var cm = curtainMat(0xff8c3a, 0xffe0b0, 0.9), cm2 = curtainMat(0xc070ff, 0xffb0e0, 0.8);
        for (i = 0; i < 9; i++) { a = i / 9 * 2 * PI + 0.35; var d = 34 + (i % 3) * 10, pts = [], k; for (k = 0; k <= 24; k++) { var u = k / 24 - 0.5; pts.push([Math.sin(a) * d + Math.cos(a) * u * 26 + Math.sin(k * 0.7 + i) * 1.5, Math.cos(a) * d - 6 - Math.sin(a) * u * 26 + Math.cos(k * 0.9 + i) * 1.5]); } B.g.add(new THREE.Mesh(ribbonGeo(pts, 0, 26 + (i % 3) * 8), i % 2 ? cm : cm2)); }
        // knutar
        for (i = 0; i < 16; i++) { a = B.rnd() * 6.28; var dd = 14 + B.rnd() * 44; x = Math.sin(a) * dd; z = Math.cos(a) * dd - 4; if (z > 16 && Math.abs(x) < 16) continue; var hh = 3 + B.rnd() * 9; B.add(gold, new THREE.CylinderGeometry(0.03, 0.03, hh, 5), x, hh / 2, z); B.add(cry, flat(new THREE.OctahedronGeometry(0.6, 0)), x, hh + 0.5, z, { scale: [1, 1.6, 1] }); B.glow(i % 2 ? 0xffb060 : 0xc8a0ff, 3.2, x, hh + 0.5, z, 0.7); }
        // undret: vaggan
        var corem = B.mesh(new THREE.SphereGeometry(1.1, 24, 16), m.emissive({ color: 0xeaf2ff, power: 2 }), WON.x, 3.6, WON.z); var cg = B.glow(0xbfd8ff, 14, WON.x, 3.6, WON.z, 1);
        var q1 = B.fx(HR.fx.holoRing(2.6, { color: 0xffb060 }), WON.x, 3.6, WON.z), q2 = B.fx(HR.fx.holoRing(3.4, { color: 0xc8a0ff }), WON.x, 3.6, WON.z), q3 = B.fx(HR.fx.holoRing(4.2, { color: 0xffe0b0 }), WON.x, 3.6, WON.z);
        if (q2) q2.object.rotation.x = 1.0; if (q3) q3.object.rotation.z = 0.9;
        B.anim(function (dt, t) { var s = 1 + 0.06 * Math.sin(t * 2.2); corem.scale.setScalar(s); cg.material.opacity = 0.8 + 0.2 * Math.sin(t * 2.2); });
        B.add(gold, new THREE.TorusGeometry(4.8, 0.07, 6, 48), WON.x, 0.08, WON.z, { rot: [PI / 2, 0, 0] }); B.solid(WON.x, WON.z, 1.2, 5, 2.4); B.wonder(WON.x, 2, WON.z, 5.5);
        // farkosten: skärvan
        var sh = B.mesh(flat(new THREE.OctahedronGeometry(1.5, 0)), m.alienCrystal({ tint: 0xffd9a0 }), CRA.x, 4, CRA.z, { scale: [1, 3.2, 0.7] }); B.glow(0xff8c3a, 9, CRA.x, 4, CRA.z, 0.6);
        B.add(hot, new THREE.TorusGeometry(2.4, 0.06, 6, 40), CRA.x, 0.08, CRA.z, { rot: [PI / 2, 0, 0] }); B.anim(function (dt, t) { sh.rotation.y += dt * 0.3; sh.position.y = 4.2 + Math.sin(t * 0.6) * 0.3; }); B.craft(CRA.x, 1.8, CRA.z);
        B.sanctum(SAN.x, SAN.z, SAN.r, function (px, pz, an, k) { B.add(k % 2 ? gold : vio, new THREE.CylinderGeometry(0.1, 0.1, 14, 6), px - 1.3, 7, pz); B.add(k % 2 ? vio : gold, new THREE.CylinderGeometry(0.1, 0.1, 14, 6), px + 1.3, 7, pz); B.add(cry, flat(new THREE.CylinderGeometry(1.2, 2.2, 3.4, 6)), px, 1.7, pz, { rot: [0, an, 0] }); B.add(cry, flat(new THREE.OctahedronGeometry(1.2, 0)), px, 10 + (k % 3), pz, { scale: [1, 2, 1] }); });
        B.envoy(ENV.x, ENV.z, PI, 0); B.flush();
        B.crowd(8, AREA, { speed: 0.9, groundAt: function (gx, gz, ph) { return 0.3 + Math.sin(uT.value * 0.4 + ph) * 0.3; } });
      } },

    // ================================================================ De stilla (Greys): forskningsenklav
    { id: 'greys', folk: 'greys', kind: 'grey', kindId: 'grey', envoyBody: 'tall-grey', envoyScale: 1, name: 'Station Tystnad', people: 'De stilla', envoyName: 'Den långa', tree: 'meet-tall-grey', treeName: true, accent: 0xb8c8d8,
      bodies: ['planet:proxima-b', 'star:proxima-centauri', 'star:barnards-star', 'planet:mars'], flags: ['met-grey', 'met-tall-grey', 'aboard-saucer-done', 'friend-grey'], openRep: 0,
      hint: 'De stillas forskningsenklav på nattsidan av en bunden planet.', intro: 'Det här är Station Tystnad, De stillas forskningsenklav. De grå hör hemma i ufo-folkloren. Här finns de bara som en del av spelet.',
      ambient: 0.4, fog: [0x05060a, 60, 900], charLight: [[0.36, 0.4, 0.46], [0.85, 0.92, 1.0], [0.9, 0.3, 0.2]], tribute: 'carbon', gateRep: 5, giftRep: 20,
      gift: { bp: 'gra-spanarskiva', say: 'Du fick ritningen till en grå spanarskiva: liten, tyst och med ett svagt ljus undertill.' },
      wonder: { id: 'strumparkivet', title: 'Arkivet över udda strumpor', label: 'Granska arkivet över udda strumpor', points: 40,
        text: 'De stilla har katalogiserat jordiska föremål i generationer. Den största samlingen är strumpor, alltid en ur varje par. De förstår fortfarande inte vart den andra tar vägen.',
        say: 'Tolv tusen strumpor, alla udda. De stilla frågar artigt om du vet var de andra finns. ADA föreslår att vi inte svarar.' },
      craft: { name: 'skivskeppet', text: 'En blank skiva som hänger sex meter upp utan ett ljud. Ljuskäglan under den lyfter dig lugnt från marken.',
        inside: 'Ett runt, vitt rum utan hörn och utan skuggor. Tre små grå står vid en bänk och tittar på en gaffel. En av dem antecknar. Ingen säger något på en lång stund.' },
      scene: function (B) {
        var m = M(), alloy = m.alienAlloy({ tint: 0xaab4c0 }), alloy2 = m.alienAlloy({ tint: 0x5a6470 }), white = m.lightStrip({ color: 0xe8f4ff }), glass = m.glass({ tint: 0xbfe8ff, opacity: 0.14 }), i, a, x, z;
        B.sky({ top: 0x000003, horizon: 0x160a0c, ground: 0x060607, sunDir: [-0.7, 0.045, -1], sunColor: 0xff5a36, sunSize: 0.06, stars: 1 });
        B.ground(m.regolith({ tint: 0x8a8f98 }), 1400);
        B.dir(0xff6a48, 0.5, [-0.7, 0.12, -1]); B.point(0xe8f4ff, 1.5, 56, 0, 10, -10); B.point(0xbfe8ff, 1.2, 36, WON.x, 5, WON.z); B.point(0xe8f4ff, 1.1, 36, 0, 6, -43); B.point(0xdfffe8, 1.3, 30, CRA.x, 3, CRA.z);
        // nedsänkta skivkupoler
        var sg = saucerGeo(1, 0.5);
        [[-34, -28, 12], [35, -30, 13], [-40, 10, 9], [42, 16, 8], [0, -70, 16]].forEach(function (d) { B.add(alloy, sg, d[0], d[2] * 0.12, d[1], { scale: d[2] }); B.add(white, new THREE.TorusGeometry(d[2] * 0.985, 0.07, 6, 64), d[0], d[2] * 0.12, d[1], { rot: [PI / 2, 0, 0] }); B.solid(d[0], d[1], d[2] * 0.7, d[2] * 0.5); B.glow(0xe8f4ff, d[2] * 0.6, d[0], d[2] * 0.55, d[1], 0.5); });
        // observationsring: ljuspyloner
        var pyl = new THREE.CylinderGeometry(0.07, 0.07, 9, 6), foot = new THREE.CylinderGeometry(0.3, 0.5, 0.4, 10);
        for (i = 0; i < 16; i++) { a = i / 16 * 6.28 + 0.2; if (Math.abs(Math.sin(a)) < 0.3) continue; x = Math.sin(a) * 15; z = -10 + Math.cos(a) * 15; B.add(white, pyl, x, 4.5, z); B.add(alloy2, foot, x, 0.2, z); B.solid(x, z, 0.3, 9); }
        B.add(alloy2, new THREE.CylinderGeometry(15.6, 15.6, 0.08, 64), 0, 0.04, -10); B.add(white, new THREE.TorusGeometry(15, 0.05, 6, 80), 0, 0.1, -10, { rot: [PI / 2, 0, 0] });
        // undersökningsbänkar med föremål i hologram
        var slab = HR.fx.geo.box(2.4, 0.16, 1.0), leg = new THREE.CylinderGeometry(0.16, 0.3, 0.9, 10);
        var things = [[-7, -2, 'FÖREMÅL 0007 · TESKED', new THREE.CylinderGeometry(0.03, 0.06, 0.6, 8)], [7, -3, 'FÖREMÅL 0412 · GUMMIANKA', new THREE.SphereGeometry(0.26, 12, 10)], [-9, -15, 'FÖREMÅL 1961 · VÄGKARTA', new THREE.BoxGeometry(0.6, 0.02, 0.45)], [9, -16, 'FÖREMÅL 2210 · VISPGRÄDDE?', new THREE.ConeGeometry(0.25, 0.5, 14)]];
        things.forEach(function (t, k) {
          B.add(alloy, slab, t[0], 0.98, t[1]); B.add(alloy2, leg, t[0], 0.45, t[1]); B.solid(t[0], t[1], 0.7, 1.05);
          try { var h = HR.fx.hologram(t[3], { color: 0xbfe8ff }); h.object.position.set(t[0], 1.75, t[1]); B.g.add(h.object); B.anim(function (dt) { h.object.rotation.y += dt * 0.8; h.object.rotation.x += dt * 0.3; }); } catch (e) {}
          B.label(t[2], t[0], 2.5, t[1], { size: 0.13, color: '#cfe8ff', sprite: true });
        });
        // undret: strumparkivet (glascylindrar)
        var tube = new THREE.CylinderGeometry(0.55, 0.55, 3, 18, 1, true), capG = new THREE.CylinderGeometry(0.62, 0.62, 0.14, 18), sock = new THREE.BoxGeometry(0.16, 0.5, 0.12), sockF = new THREE.BoxGeometry(0.16, 0.14, 0.38);
        var sm = [m.emissive({ color: 0xff6a6a, power: 0.9 }), m.emissive({ color: 0x6affa0, power: 0.9 }), m.emissive({ color: 0xffd86a, power: 0.9 }), m.emissive({ color: 0x8ab8ff, power: 0.9 })], tubes = [];
        for (i = 0; i < 10; i++) { a = (i / 9 - 0.5) * 2.4 + PI; x = WON.x + Math.sin(a) * 5; z = WON.z + 2 + Math.cos(a) * 5; tubes.push([x, z]); B.add(alloy2, capG, x, 0.07, z); B.add(alloy2, capG, x, 3.2, z); B.add(white, new THREE.TorusGeometry(0.58, 0.03, 6, 24), x, 0.16, z, { rot: [PI / 2, 0, 0] }); B.add(sm[i % 4], sock, x, 1.75, z, { rot: [0, a, 0.1] }); B.add(sm[i % 4], sockF, x + Math.sin(a) * 0.12, 1.5, z + Math.cos(a) * 0.12, { rot: [0, a, 0] }); B.solid(x, z, 0.5, 3.2); }
        B.flush(); tubes.forEach(function (t) { B.mesh(tube, glass, t[0], 1.65, t[1]); });
        B.label('ARKIV 12 · STRUMPOR (UDDA)', WON.x, 4.1, WON.z - 3, { size: 0.24, color: '#e8f4ff' }); B.wonder(WON.x, 1.6, WON.z + 0.5, 5);
        // farkosten: svävande skiva med ljuskägla
        var ship = B.mesh(saucerGeo(5.2, 2.4), m.alienAlloy({ tint: 0xc8d2dc }), CRA.x, 8.2, CRA.z);
        try { B.fx(HR.fx.tractorCone(7.2, 2.6, { color: 0xdfffe8 }), CRA.x, 7.4, CRA.z); } catch (e) {}
        var rimL = B.mesh(new THREE.TorusGeometry(5.1, 0.07, 6, 64), white, CRA.x, 8.2, CRA.z, { rot: [PI / 2, 0, 0] });
        B.add(m.emissive({ color: 0xdfffe8, power: 0.8 }), new THREE.CircleGeometry(2.6, 32), CRA.x, 0.06, CRA.z, { rot: [-PI / 2, 0, 0] });
        B.anim(function (dt, t) { ship.rotation.y += dt * 0.4; ship.position.y = rimL.position.y = 8.2 + Math.sin(t * 0.6) * 0.12; }); B.craft(CRA.x, 1.6, CRA.z, 4);
        B.sanctum(SAN.x, SAN.z, SAN.r, function (px, pz, an) { B.add(alloy, new THREE.SphereGeometry(1, 20, 14), px, 3.6, pz, { scale: [2.3, 4.6, 2.3] }); B.add(white, new THREE.TorusGeometry(2.24, 0.05, 6, 32), px, 3.6, pz, { rot: [PI / 2, 0, 0] }); });
        B.envoy(ENV.x, ENV.z - 2, PI); B.flush(); B.crowd(7, AREA, { speed: 0.7 });
        B.crowd(2, AREA, { body: 'hybrid', speed: 0.9, seed: 50 });
      } },

    // ================================================================ Kupan (Mantis): kupans hov
    { id: 'mantis', folk: 'mantis', kind: 'mantis', kindId: 'mantis', envoyScale: 1.15, name: 'Kupans hov', people: 'Kupan', envoyName: 'Den Gamla', tree: 'meet-mantis', treeName: true, accent: 0xd9ff3a,
      bodies: ['star:kic-8462852', 'star:epsilon-eridani', 'star:tau-ceti', 'planet:jupiter'], flags: ['met-mantis', 'friend-mantis'], openRep: -10,
      hint: 'Kupans hov: hartsvalv och kuptorn under en bärnstensgul himmel.', intro: 'Det här är Kupans hov. Mantisvarelserna kommer ur ufo-folkloren och finns här bara som en del av spelet. Den Gamla tar emot längst fram under valvet.',
      ambient: 0.44, fog: [0x8a5a1c, 30, 520], charLight: [[0.5, 0.4, 0.22], [1.0, 0.85, 0.5], [0.7, 1.0, 0.25]], tribute: 'water-ice', gateRep: -5, giftRep: 12,
      gift: { bp: 'mantis-kupskepp', say: 'Du fick ritningen till ett kupskepp. Det växer snarare än byggs, och dina svärmar kan vila i cellerna.' },
      wonder: { id: 'barnstensminnet', title: 'Bärnstensminnet', label: 'Lägg handen på Bärnstensminnet', points: 45,
        text: 'Ett block av harts, stort som ett hus. Kupan gjuter in det den vill minnas: verktyg, vingar, den första drottningens skal. Inget skrivs ner. Allt bevaras.',
        say: 'Hartset är varmt. Långt där inne syns en skepnad med hopfällda armar. Kupan säger att hon lyssnar fortfarande.' },
      craft: { name: 'kupskeppet', text: 'Ett skepp som ser ut att ha vuxit fram: en avlång kokong av harts i en vagga av krökta ribbor, täckt av sexkantiga celler.',
        inside: 'Gångarna är runda och varma och luktar honung och ozon. I varje cell sover en liten drönare. Väggarna surrar svagt, som om hela skeppet andas.' },
      scene: function (B) {
        var m = M(), res = m.alienOrganic({ tint: 0x9a6a24 }), dark = m.alienOrganic({ tint: 0x4a3212 }), lum = m.emissive({ color: 0xd9ff3a, power: 1.3 }), amber = m.alienCrystal({ tint: 0xffa020 }), i, a, x, z;
        B.sky({ top: 0x3a2a0a, horizon: 0xffb43a, ground: 0x3a2408, sunDir: [0.4, 0.2, -1], sunColor: 0xfff0a8, sunSize: 0.06, clouds: 0.35, stars: 0 });
        B.ground(m.alienOrganic({ tint: 0x7a5420 }), 1200);
        B.dir(0xffd27a, 1.0, [0.4, 0.4, -1]); B.point(0xd9ff3a, 1.4, 44, 0, 8, -6); B.point(0xffa020, 1.5, 36, WON.x, 5, WON.z); B.point(0xd9ff3a, 1.0, 36, 0, 6, -43);
        // kuptorn
        var mg = moundGeo(1, 1), dot = new THREE.SphereGeometry(0.5, 8, 6);
        [[-34, -32, 9, 34], [36, -30, 10, 42], [-46, 6, 8, 28], [46, 12, 7, 24], [-20, -66, 12, 50], [22, -68, 11, 44], [-80, -50, 16, 70], [84, -40, 15, 62], [0, -120, 22, 95]].forEach(function (t) {
          B.add(res, mg, t[0], 0, t[1], { scale: [t[2], t[3], t[2]] }); if (Math.hypot(t[0], t[1]) < 70) B.solid(t[0], t[1], t[2] * 0.72, t[3]);
          for (var k = 0; k < 22; k++) { var hh = 0.12 + B.rnd() * 0.7, ang = B.rnd() * 6.28, rr = t[2] * (1 - hh * hh * 0.86) * 0.97; B.add(lum, dot, t[0] + Math.sin(ang) * rr, hh * t[3], t[1] + Math.cos(ang) * rr, { scale: 0.5 + B.rnd() * 0.9 }); }
        });
        // ribbvalvet längs mittgången
        var rib = new THREE.TorusGeometry(1, 0.075, 8, 30, PI), sac = new THREE.SphereGeometry(0.42, 12, 10);
        for (i = 0; i < 8; i++) { z = 14 - i * 5.2; var rr2 = 9.5 - Math.abs(i - 4.5) * 0.25; B.add(i % 2 ? dark : res, rib, 0, 0, z, { scale: [rr2, rr2 * 1.25, rr2 * 1.3], rot: [0, 0, 0] }); B.solid(-rr2, z, 0.75, 6); B.solid(rr2, z, 0.75, 6);
          B.add(lum, sac, -rr2 * 0.55, rr2 * 1.04 - 1.6, z); B.add(lum, sac, rr2 * 0.55, rr2 * 1.04 - 1.6, z); B.add(dark, new THREE.CylinderGeometry(0.03, 0.03, 1.4, 4), -rr2 * 0.55, rr2 * 1.04 - 0.7, z); B.add(dark, new THREE.CylinderGeometry(0.03, 0.03, 1.4, 4), rr2 * 0.55, rr2 * 1.04 - 0.7, z); }
        B.add(dark, new THREE.CylinderGeometry(0.5, 0.5, 44, 8), 0, 11.4, -4, { rot: [PI / 2, 0, 0] });
        // tronpodiet
        [[6.5, 0.3], [5.2, 0.6], [4, 0.9]].forEach(function (s) { B.add(res, new THREE.CylinderGeometry(s[0], s[0] + 0.3, 0.3, 28), 0, s[1] - 0.15, -12); B.box(-s[0] * 0.8, 0, -12 - s[0] * 0.8, s[0] * 0.8, s[1], -12 + s[0] * 0.8); });
        for (i = 0; i < 7; i++) { a = (i / 6 - 0.5) * 2.2 + PI; B.add(dark, new THREE.ConeGeometry(0.5, 7 + (3 - Math.abs(i - 3)) * 1.6, 7), Math.sin(a) * 4.2, 3.5 + (3 - Math.abs(i - 3)) * 0.8, -12 + Math.cos(a) * 4.2, { rot: [-Math.cos(a) * 0.25, 0, Math.sin(a) * 0.25] }); }
        // äggkluster
        var egg = new THREE.SphereGeometry(0.5, 10, 8);
        for (i = 0; i < 14; i++) { a = B.rnd() * 6.28; var d = 16 + B.rnd() * 40; x = Math.sin(a) * d; z = Math.cos(a) * d - 6; if (Math.abs(x) < 11 && z > -30) continue; for (var k = 0; k < 6; k++) B.add(k % 3 ? res : lum, egg, x + (B.rnd() - 0.5) * 2.4, 0.3 + B.rnd() * 0.5, z + (B.rnd() - 0.5) * 2.4, { scale: [0.7 + B.rnd() * 0.6, 1 + B.rnd() * 0.8, 0.7 + B.rnd() * 0.6] }); B.solid(x, z, 1.1, 1.2); }
        // undret: bärnstensblocket
        B.mesh(flat(new THREE.IcosahedronGeometry(3.4, 0)), amber, WON.x, 3.2, WON.z, { scale: [1, 1.25, 0.9], rot: [0.2, 0.4, 0] }); B.glow(0xffa020, 12, WON.x, 3.4, WON.z, 0.75);
        B.add(dark, new THREE.SphereGeometry(0.5, 10, 8), WON.x, 3.6, WON.z, { scale: [0.8, 2.6, 0.7] }); B.add(res, new THREE.TorusGeometry(4.4, 0.4, 8, 28), WON.x, 0.1, WON.z, { rot: [PI / 2, 0, 0] });
        B.solid(WON.x, WON.z, 2.6, 7); B.wonder(WON.x, 1.6, WON.z + 3.2, 4.2);
        // farkosten: kupskeppet i sin vagga
        B.add(res, new THREE.SphereGeometry(1, 24, 16), CRA.x + 3, 5, CRA.z, { scale: [3.4, 3.0, 8], rot: [0, 0.3, 0] }); B.add(dark, new THREE.SphereGeometry(1, 16, 12), CRA.x + 2.2, 5.8, CRA.z - 6.5, { scale: [2, 1.8, 3.4], rot: [0, 0.3, 0] });
        for (i = 0; i < 26; i++) { a = B.rnd() * 6.28; var v = (B.rnd() - 0.5) * 1.6; B.add(lum, dot, CRA.x + 3 + Math.cos(a) * 3.3 * Math.cos(v * 0.9), 5 + Math.sin(a) * 2.9 * Math.cos(v * 0.9), CRA.z + v * 6.6, { scale: 0.5 }); }
        for (i = 0; i < 4; i++) B.add(dark, new THREE.TorusGeometry(4.2, 0.4, 8, 20, PI * 1.1), CRA.x + 3 + (i - 1.5) * 0.9, 4.6, CRA.z - 4.5 + i * 3.2, { rot: [0, 0.3 + PI / 2, PI * 0.95] });
        B.solid(CRA.x + 3, CRA.z, 3.2, 2.2); B.craft(CRA.x - 1, 1.6, CRA.z, 5);
        B.sanctum(SAN.x, SAN.z, SAN.r, function (px, pz, an, k) { B.add(k % 2 ? res : dark, mg, px, 0, pz, { scale: [2.5, 9 + (k % 3) * 1.5, 2.5] }); B.add(lum, dot, px - Math.sin(an) * 1.9, 3, pz - Math.cos(an) * 1.9); });
        B.envoy(0, -12, PI, 0.9); B.flush(); B.crowd(7, AREA, { speed: 1.2 });
      } },

    // ================================================================ Ljusfolket (Nordics): fjällhall
    { id: 'nordics', folk: 'nordics', kind: 'nordic', kindId: 'nordic', envoyScale: 1.05, name: 'Ljushallen', people: 'Ljusfolket', envoyName: 'Aurela av Sjustjärnorna', tree: 'meet-nordic', treeName: true, accent: 0xb48cff,
      bodies: ['deep:pleiades', 'star:vega', 'star:sirius', 'star:tau-ceti', 'star:alpha-centauri-a'], flags: ['met-nordic', 'friend-nordic', 'nordic-gava'], openRep: 15,
      hint: 'Ljusfolkets pelarhall högt i ett snöfjäll under norrsken.', intro: 'Det här är Ljushallen, Ljusfolkets fjällhall. "Nordiska" besökare är en sägen ur 1950-talets ufo-berättelser. Här finns de bara som en del av spelet.',
      ambient: 0.32, fog: [0x1a3452, 60, 900], charLight: [[0.4, 0.46, 0.6], [0.9, 0.92, 1.0], [0.6, 0.45, 1.0]], tribute: 'helium-3', gateRep: 15, giftRep: 30,
      gift: { bp: 'nordiskt-langskepp', say: 'Du fick ritningen till ett nordiskt långskepp med ljussegel: det snabbaste skeppet i en flotta.' },
      wonder: { id: 'stamgaffeln', title: 'Stämgaffeln', label: 'Slå an Stämgaffeln', points: 45,
        text: 'En tolv meter hög gaffel av kristall. Ljusfolket slår an den en gång per besökare och lyssnar på hur tonen klingar av. De säger att de hör vad man är för en på det.',
        say: 'Tonen går genom hela berget och klingar länge. Ljusfolket nickar åt varandra. ADA mäter den till 1420 hertz, vätelinjen delad med en miljon.', fx: function (B) { HR.post.params.shake = Math.max(HR.post.params.shake, 1.2); B.ringT = 4; } },
      craft: { name: 'långskeppet', text: 'Ett långt, vitt skepp med mjuka linjer. Över det står ett segel av ljus som fångar trycket från stjärnan.',
        inside: 'Ett enda långt rum med bänkar längs sidorna och tak som är genomskinligt inifrån. Ingen styr. Skeppet följer ljuset, säger de, och ljuset vet vägen.' },
      scene: function (B) {
        var m = M(), white = m.alienAlloy({ tint: 0xf2f2ff }), vio = m.lightStrip({ color: 0xb48cff }), goldL = m.lightStrip({ color: 0xffd9a0 }), cry = m.alienCrystal({ tint: 0xd8c8ff }), rock = m.rock({ tint: 0x5a6680, strata: true }), snow = m.regolith({ tint: 0xd2dae8 }), i, a, x, z;
        B.sky({ top: 0x030820, horizon: 0x2a6078, ground: 0x0a1424, sunDir: [0.55, 0.07, -1], sunColor: 0xcfe4ff, sunSize: 0.028, stars: 1 });
        B.ground(snow, 1400);
        B.dir(0xbcd4ff, 0.9, [0.55, 0.3, -1]); B.point(0xffd9a0, 1.5, 50, 0, 6, -4); B.point(0xb48cff, 1.3, 50, 0, 10, -22); B.point(0xb48cff, 1.1, 36, WON.x, 6, WON.z); B.point(0xffd9a0, 1.0, 36, 0, 6, -43);
        // fjäll
        var cone = flat(new THREE.ConeGeometry(1, 1, 7, 3)), capc = flat(new THREE.ConeGeometry(1, 1, 7, 1));
        for (i = 0; i < 13; i++) { a = i / 13 * 6.28 + 0.2; var d = 190 + B.rnd() * 160, r = 70 + B.rnd() * 70, h = 110 + B.rnd() * 170; x = Math.sin(a) * d; z = Math.cos(a) * d; var ry = B.rnd() * 3; B.add(rock, cone, x, h / 2 - 4, z, { rot: [0, ry, 0], scale: [r, h, r], uv: [r / 3, h / 3] }); B.add(snow, capc, x, h * 0.78 - 4 + 0.6, z, { rot: [0, ry, 0], scale: [r * 0.47, h * 0.46, r * 0.47], uv: [20, 20] }); }
        // norrsken
        var au = curtainMat(0x3affa0, 0xb060ff, 0.75), au2 = curtainMat(0x40e0ff, 0xff70d0, 0.55);
        for (i = 0; i < 5; i++) { var pts = [], k; for (k = 0; k <= 40; k++) { var u = k / 40; pts.push([-900 + u * 1800, -500 - i * 170 + Math.sin(u * 7 + i * 2) * 120 + Math.sin(u * 19 + i) * 30]); } var rb = new THREE.Mesh(ribbonGeo(pts, 170 + i * 30, 300), i % 2 ? au2 : au); rb.frustumCulled = false; B.g.add(rb); }
        // pelarhallen
        var col = new THREE.CylinderGeometry(0.8, 1.0, 15, 16), base = new THREE.CylinderGeometry(1.4, 1.6, 0.6, 16), arch = new THREE.TorusGeometry(1, 0.035, 6, 30, PI), ban = HR.fx.geo.box(0.06, 7, 1.6);
        B.add(m.ice(), HR.fx.geo.box(20, 0.2, 48), 0, 0.0, -9);
        for (i = 0; i < 7; i++) { z = 12 - i * 7; [-9, 9].forEach(function (cx) { B.add(white, col, cx, 7.5, z); B.add(white, base, cx, 0.3, z); B.add(white, base, cx, 14.8, z, { scale: [1, 1, 1] }); B.solid(cx, z, 1.05, 15); B.add(vio, ban, cx * 1.0 + (cx < 0 ? 1.15 : -1.15), 9, z); });
          B.add(i % 2 ? vio : goldL, arch, 0, 15, z, { scale: [9, 7, 9] }); B.add(white, arch, 0, 15, z, { scale: [9.3, 7.3, 14] }); }
        B.add(goldL, HR.fx.geo.box(0.12, 0.05, 44), -6, 0.12, -9); B.add(goldL, HR.fx.geo.box(0.12, 0.05, 44), 6, 0.12, -9);
        // eldskålar
        [[-5, 6], [5, 6], [-5, -20], [5, -20]].forEach(function (f) { B.add(white, new THREE.CylinderGeometry(0.7, 0.25, 1.2, 14), f[0], 0.7, f[1]); B.mesh(new THREE.SphereGeometry(0.34, 10, 8), m.emissive({ color: 0xffe0a0, power: 2 }), f[0], 1.5, f[1]); B.glow(0xffc070, 3.6, f[0], 1.6, f[1], 0.8); B.solid(f[0], f[1], 0.6, 1.3); });
        try { B.g.add(HR.fx.snow([-70, 0, -70, 70, 40, 70], { count: LOW ? 300 : 800 }).object); } catch (e) {}
        // undret: stämgaffeln
        var prG = flat(HR.fx.geo.box(0.8, 9, 0.8));
        var p1 = B.mesh(prG, cry, WON.x - 1.3, 8, WON.z), p2 = B.mesh(prG, cry, WON.x + 1.3, 8, WON.z); B.add(cry, flat(HR.fx.geo.box(3.4, 0.9, 0.8)), WON.x, 3.3, WON.z); B.add(cry, flat(new THREE.CylinderGeometry(0.45, 0.8, 3, 6)), WON.x, 1.5, WON.z);
        B.add(white, new THREE.CylinderGeometry(2.4, 2.8, 0.4, 20), WON.x, 0.2, WON.z); var fg = B.glow(0xb48cff, 10, WON.x, 8, WON.z, 0.5);
        var hr1 = B.fx(HR.fx.holoRing(2.6, { color: 0xb48cff }), WON.x, 9, WON.z), hr2 = B.fx(HR.fx.holoRing(3.3, { color: 0xffd9a0 }), WON.x, 6, WON.z);
        B.ringT = 0; B.anim(function (dt, t) { if (B.ringT > 0) B.ringT -= dt; var k = Math.max(0, B.ringT) / 4, s = Math.sin(t * 60) * 0.07 * k; p1.position.x = WON.x - 1.3 - s; p2.position.x = WON.x + 1.3 + s; fg.material.opacity = 0.45 + k * 0.55; if (hr1) hr1.object.scale.setScalar(1 + k * 0.6); if (hr2) hr2.object.scale.setScalar(1 + k * 0.9); });
        B.solid(WON.x, WON.z, 2.0, 12); B.wonder(WON.x, 1.8, WON.z + 2.6, 4.4);
        // farkosten: långskeppet med ljussegel
        var cx2 = CRA.x + 5, cz2 = CRA.z - 2;
        B.add(white, new THREE.SphereGeometry(1, 28, 16), cx2, 3.4, cz2, { scale: [2.3, 1.5, 13], rot: [0, 0.25, 0] }); B.add(white, new THREE.CylinderGeometry(0.12, 0.18, 14, 8), cx2, 10, cz2); B.add(goldL, new THREE.TorusGeometry(2.36, 0.05, 6, 40), cx2, 3.4, cz2, { rot: [PI / 2, 0, 0], scale: [1, 5.6, 1] });
        var sailPts = [], kk; for (kk = 0; kk <= 16; kk++) { var uu = kk / 16 - 0.5; sailPts.push([cx2 + uu * 5 + Math.cos(uu * 3) * 2.2 - 1.6, cz2 + uu * 17]); }
        B.g.add(new THREE.Mesh(ribbonGeo(sailPts, 5.5, 15), curtainMat(0xffd9a0, 0xb48cff, 1.3)));
        [[-1.6, -6], [1.6, -6], [-1.6, 6], [1.6, 6]].forEach(function (l) { B.add(white, new THREE.CylinderGeometry(0.1, 0.16, 2.4, 8), cx2 + l[0], 1.2, cz2 + l[1]); });
        B.solid(cx2, cz2, 1.9, 5, 1.9); B.craft(CRA.x + 1.5, 1.6, CRA.z, 5);
        B.sanctum(SAN.x, SAN.z, SAN.r, function (px, pz, an, k) { B.add(white, new THREE.CylinderGeometry(1.9, 2.3, 12, 16), px, 6, pz); B.add(k % 2 ? vio : goldL, new THREE.TorusGeometry(2.05, 0.06, 6, 32), px, 9, pz, { rot: [PI / 2, 0, 0] }); B.add(cry, flat(new THREE.OctahedronGeometry(1.1, 0)), px, 13.6, pz, { scale: [1, 1.7, 1] }); });
        B.envoy(ENV.x, -16, PI); B.flush(); B.crowd(6, AREA, { speed: 0.9 });
        // vakter vid porten
        [-5.2, 5.2].forEach(function (gx, k) { var g = makeChar('tall-white', { seed: 3 + k }); if (g) { g.group.position.set(gx, 0, SAN.z + SAN.r + 2.5); g.group.rotation.y = PI; try { g.lookAtPlayer(true); } catch (e) {} B.g.add(g.group); } });
      } }
  ];

  // ------------------------------------------------------------------ tillgänglighet
  function species(id) { var s = HR.data && HR.data.civs && HR.data.civs.species; if (s) for (var i = 0; i < s.length; i++) if (s[i].id === id) return s[i]; return null; }
  function norm(id) {
    id = String(id || '').replace(/^world:/, '');
    if (byId[id]) return id;
    var al = { grey: 'greys', 'de-stilla': 'greys', 'tall-grey': 'greys', nordic: 'nordics', ljusfolket: 'nordics', 'tall-white': 'nordics', kupan: 'mantis' };
    return al[id] || id;
  }
  function inEra(w) {
    if (!w.species) return true;
    var sp = species(w.species), win = sp && sp.existsLogT, t = HR.state && HR.state.logT;
    if (!win || t == null) return true;
    return t >= win[0] - 1e-6 && t <= win[1] + 1e-6;
  }
  function contactOk(w) {
    if (saved.unlock[w.id]) return true;
    if (w.species) { try { return !!(HR.aliens && HR.aliens.status && HR.aliens.status(w.species) === 'contacted'); } catch (e) { return false; } }
    for (var i = 0; i < w.flags.length; i++) if (flag(w.flags[i])) return true;
    return !!(HR.rep && HR.rep.get) && rep(w.faction) >= w.openRep;
  }
  function isOpen(id) { var w = byId[norm(id)]; return !!w && contactOk(w) && inEra(w); }
  function bodyOf(w) {
    if (w.species) { if (HR.world.get('civ:' + w.species)) return 'civ:' + w.species; return null; }
    for (var i = 0; i < w.bodies.length; i++) if (HR.world.get(w.bodies[i])) return w.bodies[i];
    return null;
  }
  function unlock(id) {
    var w = byId[norm(id)]; if (!w) return false;
    if (saved.unlock[w.id]) return true;
    saved.unlock[w.id] = 1; persist(); tryRegister();
    var e = w.body && HR.world.get(w.body);
    say('En ny plats att landa på: ' + w.name + (e ? ' vid ' + e.name : '') + '. ' + w.hint, { tone: 'alien', key: 'alienworlds:unlock:' + w.id });
    HR.bus.emit('alienworlds:unlock', { id: w.id });
    return true;
  }

  // ------------------------------------------------------------------ platser
  function makePlace(w) {
    var B = null, clampSaid = false, npcIt = null, pollT = 0, tmp = new V3();
    var place = {
      id: 'world:' + w.id, name: w.name, attached: false, space: false, ambient: w.ambient, gravity: w.gravity == null ? 9.8 : w.gravity, killY: -30,
      tags: ['alien', 'world', 'settlement', 'alienworld', w.id], real: false,
      spawn: { pos: [0, 0, 16], yaw: 0 }, spawns: { ramp: { pos: [0, 0, 16], yaw: 0 } }, colliders: [], interact: [],
      groundAt: function () { return 0; },
      build: function (group) {
        B = Builder(w, place, group); place._B = B;
        B.ship(0, 38, 0);
        try { w.scene(B); } catch (e) { warn('scene:' + w.id, e); }
        B.flush();
        try { if (B.spawnFix) B.spawnFix(); } catch (e) { warn('spawn', e); }
        npcIt = { id: 'npc', position: new V3(0, -100, 0), radius: 3, label: 'Hälsa på en av ' + w.people, char: null, onUse: function () { greet(w, npcIt.char); } };
        place.interact.push(npcIt);
      },
      onEnter: function () {
        try { if (w.fog) HR.fx.setFog(w.fog[0], w.fog[1], w.fog[2]); else HR.fx.clearFog(); } catch (e) {}
        try { var cl = w.charLight && w.charLight[0]; if (HR.landingEnv && cl) HR.landingEnv.enter([new THREE.Color(Math.min(1, cl[0] * 1.6), Math.min(1, cl[1] * 1.6), Math.min(1, cl[2] * 1.6)).getHex(), new THREE.Color(cl[0] * 0.35, cl[1] * 0.35, cl[2] * 0.35).getHex()]); } catch (e) {}
        try { var L = HR.chars && HR.chars.light, c = w.charLight; if (L && c) { L.ambient.setRGB(c[0][0], c[0][1], c[0][2]); L.key.setRGB(c[1][0], c[1][1], c[1][2]); L.rim.setRGB(c[2][0], c[2][1], c[2][2]); } } catch (e) {}
        var first = false;
        try { first = HR.discover('world:' + w.id, { title: w.name, text: w.hint + ' Platsen och dess invånare är påhittade för spelet: ingen har hittat liv utanför jorden.', kind: 'world', real: false, points: 25 }); } catch (e) {}
        if (!saved.seen[w.id]) {
          saved.seen[w.id] = 1; persist(); repAdd(w.faction, 3, 'besök');
          say(w.intro + ' Allt här är påhittat för spelet.', { tone: 'alien', key: 'alienworlds:intro:' + w.id, priority: 2 });
        } else say('Tillbaka i ' + w.name + '. Prata med ' + w.envoyName + ' eller gå tillbaka till skeppet bakom dig.', { key: 'alienworlds:back:' + w.id });
        pollT = 0;
      },
      onExit: function () { try { if (HR.landingEnv) HR.landingEnv.exit(); } catch (e) {} try { if (HR.chars && HR.chars.resetLight) HR.chars.resetLight(); } catch (e) {} },
      update: function (dt, t) {
        if (!B) return;
        var i, p = HR.walk.pos, R = B.R - 1.5, d2 = p.x * p.x + p.z * p.z;
        if (d2 > R * R) { var k = R / Math.sqrt(d2); p.x *= k; p.z *= k; if (!clampSaid) { clampSaid = true; say('Längre ut än så här går vi inte. Skeppet ska vara inom synhåll.', { key: 'alienworlds:edge' }); } }
        for (i = 0; i < B.walkers.length; i++) { try { B.walkers[i].update(dt); } catch (e) {} }
        for (i = 0; i < B.anims.length; i++) B.anims[i](dt, t);
        pollT -= dt;
        if (pollT <= 0) {
          pollT = 0.4;
          var g = B.gate;
          if (g && !g.open && rep(w.faction) >= w.gateRep) {
            g.open = true; var ix = place.colliders.indexOf(g.box); if (ix >= 0) place.colliders.splice(ix, 1); if (g.fx && g.fx.object) g.fx.object.visible = false;
            if (HR.walk.pos.distanceTo(tmp.set(B.san.x, 0, B.san.z + B.san.r)) < 30) toast('Sköldporten till den inre salen öppnas för dig.', 'ok');
          }
          var best = null, bd = 16; for (i = 0; i < B.chars.length; i++) { var c = B.chars[i], dd = c.group.position.distanceToSquared(p); if (dd < bd) { bd = dd; best = c; } }
          if (best) { npcIt.position.set(best.group.position.x, best.group.position.y + Math.min(1.5, best.height * 0.8), best.group.position.z); npcIt.char = best; } else { npcIt.position.set(0, -100, 0); npcIt.char = null; }
        }
      }
    };
    return place;
  }
  function greet(w, c) {
    if (!c) return;
    var line = untranslated(w), src = null;
    if (!line) { try { line = HR.dialog && HR.dialog.bark ? HR.dialog.bark(w.species || w.kindId) : null; } catch (e) {} }
    if (!line) { var sp = w.species && species(w.species); line = (sp && sp.greeting) || '…'; }
    try { c.say(2.5); c.lookAtPlayer(true); } catch (e) {}
    var ok = false; try { tmpV.copy(c.group.position); tmpV.y += c.height + 0.3; ok = HR.dialog && HR.dialog.floatText && HR.dialog.floatText(tmpV, line, { local: true, ms: 3800, tone: 'alien' }); } catch (e) {}
    if (!ok) toast(line);
  }
  var tmpV = new V3();

  // ------------------------------------------------------------------ landningsplatser
  function tryRegister() {
    WORLDS.forEach(function (w) {
      if (!w.body) w.body = bodyOf(w);
      if (!w.body || registered[w.id]) return;
      if (!(HR.sites && HR.sites.register)) return;
      try {
        HR.sites.register({ id: 'world:' + w.id, body: w.body, label: w.name, placeId: 'world:' + w.id, spawn: 'ramp', hint: w.hint + ' (påhittat)', fiction: true, real: false,
          available: function () { return contactOk(w) && inEra(w); } });
        registered[w.id] = true;
      } catch (e) { warn('sites.register', e); }
    });
  }
  // reserv när landing.js saknas: egen flygknapp nära kroppen
  var nearW = null;
  function nearest() {
    var best = null, bd = 1e12;
    for (var i = 0; i < WORLDS.length; i++) {
      var w = WORLDS[i]; if (!w.body) continue; var e = HR.world.get(w.body); if (!e || e.active === false) continue;
      var lim = (e.radius || 10) * 8 + 220, d = e.position.distanceTo(HR.player.position); if (d < lim && d < bd && contactOk(w) && inEra(w)) { bd = d; best = w; }
    }
    return best;
  }

  HR.alienworlds = {
    list: function () { return WORLDS.map(function (w) { return { id: w.id, placeId: 'world:' + w.id, name: w.name, species: w.species || null, folk: w.folk || null, body: w.body || null, open: contactOk(w) && inEra(w) }; }); },
    unlock: unlock, isOpen: isOpen,
    enter: function (id, opts) { var w = byId[norm(id)]; return w ? HR.enterPlace('world:' + w.id, opts || { spawn: 'ramp' }) : false; },
    bodyOf: function (id) { var w = byId[norm(id)]; return w ? (w.body || (w.body = bodyOf(w))) : null; }
  };
  WORLDS.forEach(function (w) { byId[w.id] = w; w.faction = w.species ? 'species:' + w.species : w.folk; });

  HR.register({
    id: 'alienworlds',
    init: function () {
      var s = HR.save.get('alienworlds', null);
      if (s && typeof s === 'object') for (var k in saved) if (s[k] && typeof s[k] === 'object') saved[k] = s[k];
      WORLDS.forEach(function (w) { var sp = w.species && species(w.species); if (sp && sp.greeting) w.greeting = sp.greeting; else if (!w.greeting) w.greeting = '…'; placeOf[w.id] = HR.places.register(makePlace(w)); });
      tryRegister();
      HR.bus.on('ready', tryRegister); HR.bus.on('start', tryRegister);
      HR.bus.on('contact', function (p) {
        tryRegister();
        var sid = p && ((p.species && p.species.id) || (p.entity && p.entity.id && String(p.entity.id).replace(/^civ:/, ''))), w = sid && byId[sid];
        if (w && w.species) say('Kanalen till ' + w.people + ' är öppen. Nu kan du landa i ' + w.name + ' när du är nära deras hem.', { tone: 'alien', key: 'alienworlds:open:' + w.id });
      });
      HR.bus.on('flag', function (p) {
        if (!p || !p.value) return;
        WORLDS.forEach(function (w) { if (w.flags && w.flags.indexOf(p.name) >= 0 && w.body && !saved.seen['open:' + w.id]) { saved.seen['open:' + w.id] = 1; persist(); var e = HR.world.get(w.body); say(w.people + ' har en plats du kan besöka: ' + w.name + (e ? ' vid ' + e.name : '') + '.', { tone: 'alien', key: 'alienworlds:flag:' + w.id }); } });
      });
      if (HR.actions && HR.actions.add) HR.actions.add({ id: 'alienworlds:land', priority: 4,
        label: function () { return nearW ? 'Landa i ' + nearW.name : 'Landa'; },
        test: function () { if (HR.sites && HR.landing) return false; nearW = nearest(); return !!nearW; },
        run: function () { if (nearW) HR.enterPlace('world:' + nearW.id, { spawn: 'ramp' }); } });
    },
    update: function (dt, t) { uT.value = t; }
  });
})();
