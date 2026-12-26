/* Hyperrealm — race.js  (modul-id 'race')
   RINGLOPP: tidslopp i flygläge genom holografiska portar.

   BANOR (4)  saturnus   Saturnus ringar        – slalom runt Saturnus, strax utanför ringarna
              asteroider Asteroidslalom         – egna stenar (InstancedMesh) mellan Mars och Jupiter, krock = +2 s
              maskhal    Maskhålssprinten       – portar in i wh:morris-thorne-a, ut ur B-mynningen, portar efter
                                                  (utan genomfarbart maskhål: en bana runt mynningen)
              slangen    Gravitationsslangen    – slangbåge runt bh:sagittarius-a-star. HUD visar skeppsklocka och
                                                  fjärran klocka (fn.timeDilation ur HR.data.blackholes), rekordet räknas
                                                  i skeppstid (egentid).
   NÅS VIA    startbojar i världen (entiteter race:<bana>, kind 'race', markör + tryck = välj/autopilot),
              HR.actions "Starta lopp: <bana>" nära en boj, HR.menu-raden "Ringlopp" och tangent L (listan:
              Sätt kurs = HR.flyTo(boj), Hoppa dit = varp till bojen).
   UNDER LOPP HR.actions "Starta om" och "Avbryt loppet". Missad port +5 s, stenkrock +2 s.
   HÄNDELSER  'race:start' {track}  'race:gate' {track, index, time, missed}  'race:finish' {track, time, best,
              medal, newBest, shipTime, farTime}  'race:abort' {track, reason}
   SPARAT     HR.save 'race' = { v, best:{id:{time, splits, medal, far}}, medal:{id:0..3}, runs }
              HR.save 'race.ghost.<id>' = { h (banans hash), d:[x,y,z,...] 10 Hz }
   BELÖNING   krediter (HR.inv.add('credits')) första gången du når en ny medaljnivå på en bana.
   API        HR.race = { tracks(), start(id), abort(), open(), jumpTo(id), active() -> {track, idx, t}|null } */
(function () {
  'use strict';
  var HR = window.HR; if (!HR) return;
  var THREE = HR.THREE, U = HR.util, V3 = THREE.Vector3;

  var PEN_MISS = 5, PEN_ROCK = 2, MAXG = 26, GHOST_HZ = 10;
  var MEDAL_NAMES = ['Ingen medalj', 'Brons', 'Silver', 'Guld'];
  var MEDAL_CR = [0, 60, 120, 250];

  function fail(w, e) { try { HR.fail('race:' + w, e); } catch (x) {} }
  function say(t, o) { try { HR.say(t, o || {}); } catch (e) {} }
  function toast(t, tone) { try { HR.ui.toast(t, tone); } catch (e) {} }
  function blip(k) { try { if (HR.audio && HR.audio.blip) HR.audio.blip(k); } catch (e) {} }
  function emit(e, p) { try { HR.bus.emit(e, p); } catch (x) {} }
  function el(t, a, c) { return HR.ui.el(t, a, c); }
  function help(n, t) { try { HR.ui.help(n, t); } catch (e) {} return n; }
  function punch(d) { try { if (HR.feel && HR.feel.punch) HR.feel.punch(d); } catch (e) {} }
  function shake(x) { var p = HR.post && HR.post.params; if (p) p.shake = Math.max(p.shake || 0, x); }

  function fmt(t, cent) {
    if (!isFinite(t)) return '–';
    var neg = t < 0; t = Math.abs(t);
    var m = Math.floor(t / 60), s = t - m * 60;
    var ss = cent ? s.toFixed(2) : s.toFixed(1);
    if (m > 0 && s < 10) ss = '0' + ss;
    return (neg ? '−' : '') + (m > 0 ? m + ':' : '') + ss.replace('.', ',');
  }
  function fmtD(d) { return (d < 0 ? '−' : '+') + Math.abs(d).toFixed(2).replace('.', ','); }

  // ------------------------------------------------------------------ banor
  var V = {}; ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].forEach(function (k) { V[k] = new V3(); });
  function basis(n) {
    var e1 = Math.abs(n.y) < 0.9 ? new V3(0, 1, 0).cross(n).normalize() : new V3(1, 0, 0).cross(n).normalize();
    var e2 = new V3().crossVectors(n, e1).normalize();
    return { n: n.clone().normalize(), e1: e1, e2: e2 };
  }
  // portar ur en lista med punkter: normal = färdriktningen genom porten
  function gatesFrom(pts, radii) {
    var g = [];
    for (var i = 0; i < pts.length; i++) {
      var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      var n = new V3().subVectors(b, a); if (n.lengthSq() < 1e-6) n.set(0, 0, -1); n.normalize();
      g.push({ p: pts[i].clone(), n: n, r: typeof radii === 'number' ? radii : radii[i], state: 1 });
    }
    return g;
  }
  function finishTrack(T, gates, startBack) {
    var g0 = gates[0];
    T.start = g0.p.clone().addScaledVector(g0.n, -(startBack || 130));
    T.startDir = g0.p.clone().sub(T.start).normalize();
    T.gates = gates;
    var L = T.start.distanceTo(g0.p);
    for (var i = 1; i < gates.length; i++) L += gates[i].p.distanceTo(gates[i - 1].p);
    T.length = L;
    T.hash = Math.round(g0.p.x) + ',' + Math.round(g0.p.y) + ',' + Math.round(g0.p.z) + ':' + gates.length;
    return T;
  }
  function medalTargets(T, k) {
    k = k || 1; var L = T.extraLen || T.length;
    T.medals = [Math.ceil(L / 150 * k + 4), Math.ceil(L / 215 * k + 2), Math.ceil(L / 300 * k + 1)];   // brons, silver, guld (s)
  }

  var DEFS = [
    {
      id: 'saturnus', name: 'Saturnus ringar', where: 'vid Saturnus', real: true,
      desc: 'Väv mellan portarna strax utanför ringarna, ovanför och under ringplanet, två varv runt planeten.',
      fact: 'Ringarna är verkliga: is och sten, upp till 280 000 km breda men oftast bara tiotals meter tjocka. Portarna är spelets påhitt.',
      build: function () {
        var S = HR.world.get('planet:saturn'); if (!S) return null;
        var n = new V3(0, 0, 1);
        var o = S.object3D;
        if (o && o.quaternion) n.applyQuaternion(o.quaternion);
        else { var e = new THREE.Euler(-Math.PI / 2 + 0.466, 0, 0.3); n.applyEuler(e); }
        var B = basis(n), pts = [], N = 20, c = S.position, R = S.radius || 25;
        for (var i = 0; i < N; i++) {
          var th = 0.4 + i * (Math.PI * 4 / N);
          var r = R * (4.6 + 1.8 * Math.sin(th * 1.5)), h = R * Math.sin(th * 2.5);
          pts.push(c.clone().addScaledVector(B.e1, Math.cos(th) * r).addScaledVector(B.e2, Math.sin(th) * r).addScaledVector(B.n, h));
        }
        var T = finishTrack({ anchor: S }, gatesFrom(pts, 11), 140);
        medalTargets(T, 1.2);
        return T;
      }
    },
    {
      id: 'asteroider', name: 'Asteroidslalom', where: 'mellan Mars och Jupiter', real: true,
      desc: 'Slalom mellan stenblock i huvudbältet. Krockar du med en sten kostar det 2 sekunder.',
      fact: 'Huvudbältet finns på riktigt, men det är nästan tomt: i snitt hundratusentals kilometer mellan större stenar. Här är de tätt packade för loppets skull.',
      build: function () {
        var sun = HR.world.get('star:sun'), sp = sun ? sun.position : new V3(120, -20, -380);
        var radial = new V3(-0.92, 0.02, 0.39).normalize();
        var C = sp.clone().addScaledVector(radial, 520);
        var ax = new V3().crossVectors(radial, new V3(0, 1, 0)).normalize(), up = new V3().crossVectors(ax, radial).normalize();
        var pts = [], N = 18, i;
        for (i = 0; i < N; i++) {
          var s = (i - (N - 1) / 2) * 150, side = (i % 2 ? 1 : -1) * 46;
          pts.push(C.clone().addScaledVector(ax, s).addScaledVector(radial, side).addScaledVector(up, 18 * Math.sin(i * 1.3)));
        }
        var gates = gatesFrom(pts, 13);
        var T = finishTrack({ anchor: null }, gates, 140);
        // stenar: ett hinder mitt på rakan mellan varje portpar, plus spridda block runt banan
        var rnd = U.rng('race:asteroider'), rocks = [];
        for (i = 0; i < N - 1; i++) {
          var m = pts[i].clone().lerp(pts[i + 1], 0.5);
          rocks.push({ p: m, r: 11 + rnd() * 6 });
        }
        var tries = 0;
        while (rocks.length < 90 && tries++ < 1400) {
          var p = C.clone().addScaledVector(ax, (rnd() - 0.5) * 2900).addScaledVector(radial, (rnd() - 0.5) * 420).addScaledVector(up, (rnd() - 0.5) * 300);
          var r = 3 + Math.pow(rnd(), 2.2) * 26, ok = true;
          for (var j = 0; j < pts.length && ok; j++) if (p.distanceTo(pts[j]) < r + 13 + 26) ok = false;
          if (ok && p.distanceTo(T.start) < r + 40) ok = false;
          for (var k = 0; k < rocks.length && ok; k++) if (p.distanceTo(rocks[k].p) < r + rocks[k].r + 4) ok = false;
          if (ok) rocks.push({ p: p, r: r });
        }
        T.rocks = rocks; T.center = C;
        medalTargets(T, 1.3);
        return T;
      }
    },
    {
      id: 'maskhal', name: 'Maskhålssprinten', where: 'vid Morris–Thorne-maskhålet', real: 'theory',
      desc: 'Portar leder in i maskhålets mynning. Du kommer ut ur den andra mynningen långt bort – där väntar resten av banan.',
      fact: 'Genomfarbara maskhål är teori: de skulle kräva exotisk materia med negativ energi, och inget maskhål har någonsin observerats.',
      build: function () {
        var M = HR.world.get('wh:morris-thorne-a'); if (!M) return null;
        var R = M.radius || 40, c = M.position;
        var d = c.clone().negate(); if (d.lengthSq() < 1) d.set(0, 0, 1); d.normalize();     // banan börjar på hemsidan
        var B = basis(d), pts = [], N = 8, i;
        var through = !!(M.traversable && M.partner && HR.wormhole && HR.wormhole.travel);
        if (through) {
          for (i = 0; i < N; i++) {
            var k = i / (N - 1), dist = 1250 - k * (1250 - (R * 2.6 + 34));
            pts.push(c.clone().addScaledVector(d, dist).addScaledVector(B.e1, 90 * Math.sin(k * 6.2) * (1 - k)).addScaledVector(B.e2, 60 * Math.sin(k * 4.7 + 1) * (1 - k)));
          }
          var gates = gatesFrom(pts, 14);
          gates[N - 1].n.copy(d).negate();
          var mouth = { p: c.clone(), n: d.clone().negate(), r: R, state: 1, mouth: true };
          gates.push(mouth);
          var T = finishTrack({ anchor: M, through: true, mouthEnt: M }, gates, 150);
          T.exitN = 6; T.extraLen = T.length + 6 * 140;
          medalTargets(T, 1.05);
          T.medals = T.medals.map(function (x) { return x + 4; });   // tunneln tar några sekunder
          return T;
        }
        // reserv: bana runt mynningen
        for (i = 0; i < 12; i++) {
          var th = i / 12 * Math.PI * 2.2;
          pts.push(c.clone().addScaledVector(B.e1, Math.cos(th) * R * 4.5).addScaledVector(B.e2, Math.sin(th) * R * 4.5).addScaledVector(d, R * 1.5 * Math.sin(th * 2)));
        }
        var T2 = finishTrack({ anchor: M, through: false }, gatesFrom(pts, 14), 140);
        medalTargets(T2, 1.2);
        return T2;
      }
    },
    {
      id: 'slangen', name: 'Gravitationsslangen', where: 'vid Sagittarius A*', real: true,
      desc: 'Slangbåge runt det svarta hålet. Gravitationen drar dig fortare och fortare. HUD:en visar två klockor: din egen och en långt borta.',
      fact: 'Tidsdilatationen är riktig fysik: nära hålet går skeppets klocka långsammare än en klocka långt borta, med faktorn √(1 − rs/r). Rekordet räknas i skeppstid. Förenkling: spelets gravitation är förenklad, och vi räknar bara läget, inte extra dilatation från din egen fart. Riktiga Sgr A* har rs på ungefär 12 miljoner km.',
      build: function () {
        var H = null, L = HR.blackholes && HR.blackholes.list;
        if (L) for (var q = 0; q < L.length; q++) if (L[q].id === 'bh:sagittarius-a-star') H = L[q];
        if (!H || !H.entity) return null;
        var rs = H.rs * (H.scale || 1), c = H.entity.position;
        var dn = H.normal ? H.normal.clone() : new V3(0, 1, 0);
        var B0 = basis(dn);
        var m = dn.clone().multiplyScalar(Math.cos(1.0)).addScaledVector(B0.e1, Math.sin(1.0)).normalize();   // banplanet lutar mot skivan
        var B = basis(m);
        var e = 0.92, rp = 2.75 * rs, p = rp * (1 + e), samp = [], i;
        for (i = 0; i <= 300; i++) {
          var th = -2.78 + 5.56 * i / 300, r = p / (1 + e * Math.cos(th));
          samp.push(c.clone().addScaledVector(B.e1, Math.cos(th) * r).addScaledVector(B.e2, Math.sin(th) * r));
        }
        var acc = [0]; for (i = 1; i < samp.length; i++) acc.push(acc[i - 1] + samp[i].distanceTo(samp[i - 1]));
        var tot = acc[acc.length - 1], NG = 16, pts = [], radii = [], j = 0;
        for (i = 0; i < NG; i++) {
          var s = tot * (0.04 + 0.96 * i / (NG - 1));
          while (j < acc.length - 2 && acc[j + 1] < s) j++;
          var f = (s - acc[j]) / Math.max(1e-6, acc[j + 1] - acc[j]);
          var pt = samp[j].clone().lerp(samp[j + 1], f); pts.push(pt);
          radii.push(U.clamp(pt.distanceTo(c) * 0.09, 12, 24));
        }
        var T = finishTrack({ anchor: H.entity, hole: H, rs: rs }, gatesFrom(pts, radii), 160);
        medalTargets(T, 1.0);
        return T;
      }
    }
  ];
  var tracks = {}, order = [];

  // ------------------------------------------------------------------ shaders
  var uTime = { value: 0 };
  var GATE_VS = [
    'attribute vec2 aState; varying vec2 vUv; varying float vS; varying float vPh; varying vec3 vN; varying vec3 vV;',
    'void main(){',
    '  vUv = uv; vS = aState.x; vPh = aState.y;',
    '  vec4 lp = vec4(position, 1.0);',
    '#ifdef USE_INSTANCING',
    '  lp = instanceMatrix * lp;',
    '#endif',
    '  vec4 wp = modelMatrix * lp;',
    '  vV = normalize(cameraPosition - wp.xyz);',
    '#ifdef USE_INSTANCING',
    '  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);',
    '#else',
    '  vN = normalize(mat3(modelMatrix) * normal);',
    '#endif',
    '  gl_Position = projectionMatrix * viewMatrix * wp;',
    '}'].join('\n');
  var COLS = [
    'vec3 stateCol(float s){',
    '  if (s < 1.5) return vec3(0.25, 0.55, 1.0) * 0.55;',      // kommande
    '  if (s < 2.5) return vec3(0.55, 1.0, 1.25);',              // nästa
    '  if (s < 3.5) return vec3(0.35, 1.0, 0.55) * 0.18;',       // passerad
    '  if (s < 4.5) return vec3(1.0, 0.3, 0.25) * 0.45;',        // missad
    '  if (s < 5.5) return vec3(1.0, 0.75, 0.3) * 0.6;',         // mål, kommande
    '  return vec3(1.3, 0.95, 0.4);',                            // mål, nästa
    '}'].join('\n');
  var GATE_FS = [
    'uniform float uTime; varying vec2 vUv; varying float vS; varying float vPh; varying vec3 vN; varying vec3 vV;',
    COLS,
    'void main(){',
    '  if (vS < 0.5) discard;',
    '  vec3 col = stateCol(vS);',
    '  bool hot = (vS > 1.5 && vS < 2.5) || vS > 5.5;',
    '  float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.6);',
    '  float dash = 0.55 + 0.45 * step(0.5, fract(vUv.x * 18.0 - uTime * (hot ? 1.6 : 0.4) + vPh));',
    '  float scan = 0.8 + 0.2 * sin(vUv.x * 300.0 + uTime * 4.0);',
    '  float pulse = hot ? 0.75 + 0.45 * sin(uTime * 7.0) : 1.0;',
    '  float a = (0.35 + 0.9 * fres) * dash * scan * pulse;',
    '  gl_FragColor = vec4(col * a, 1.0);',
    '}'].join('\n');
  var MEM_FS = [
    'uniform float uTime; varying vec2 vUv; varying float vS; varying float vPh; varying vec3 vN; varying vec3 vV;',
    COLS,
    'void main(){',
    '  if (vS < 0.5 || (vS > 2.5 && vS < 4.5)) discard;',
    '  vec2 q = vUv * 2.0 - 1.0; float r = length(q);',
    '  bool hot = (vS > 1.5 && vS < 2.5) || vS > 5.5;',
    '  vec3 col = stateCol(vS);',
    '  float hex = abs(sin(q.x * 40.0) * sin((q.y + q.x * 0.5) * 40.0));',
    '  float rings = 0.5 + 0.5 * sin(r * 26.0 - uTime * (hot ? 6.0 : 2.0));',
    '  float a = smoothstep(1.0, 0.82, r) * (0.05 + 0.12 * pow(r, 3.0) + 0.05 * rings + 0.03 * step(0.92, hex));',
    '  a *= hot ? 1.6 : 0.6;',
    '  gl_FragColor = vec4(col * a, 1.0);',
    '}'].join('\n');
  var GHOST_FS = [
    'uniform float uTime; uniform float uFade; varying vec3 vN; varying vec3 vV; varying vec2 vUv;',
    'void main(){',
    '  float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);',
    '  float scan = 0.75 + 0.25 * sin(gl_FragCoord.y * 0.9 - uTime * 8.0);',
    '  float a = (0.03 + 0.45 * f) * scan * uFade;',
    '  gl_FragColor = vec4(vec3(0.45, 0.85, 1.2) * a, 1.0);',
    '}'].join('\n');
  var GHOST_VS = [
    'varying vec3 vN; varying vec3 vV; varying vec2 vUv;',
    'void main(){ vUv = vec2(0.0); vec4 wp = modelMatrix * vec4(position, 1.0); vV = normalize(cameraPosition - wp.xyz);',
    '  vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * wp; }'].join('\n');
  var BUOY_FS = [
    'uniform float uTime; varying vec2 vUv; varying float vS; varying float vPh; varying vec3 vN; varying vec3 vV;',
    'void main(){',
    '  float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.4);',
    '  float dash = 0.5 + 0.5 * step(0.5, fract(vUv.x * 10.0 + uTime * 0.5));',
    '  float a = (0.3 + 0.9 * f) * dash * (0.8 + 0.2 * sin(uTime * 3.0));',
    '  gl_FragColor = vec4(vec3(1.2, 0.85, 0.35) * a, 1.0);',
    '}'].join('\n');
  function addMat(vs, fs, extra) {
    var u = { uTime: uTime }; if (extra) for (var k in extra) u[k] = extra[k];
    return new THREE.ShaderMaterial({ uniforms: u, vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  }

  // ------------------------------------------------------------------ 3D-objekt
  var gateMesh = null, memMesh = null, aState = null, rockMesh = null, rockGeo = null, rockMat = null;
  var ghost = null, ghostTex = null, ghostU = { value: 0 }, buoyGeo = null, buoyMat = null;
  var M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), SC = new V3(), ZAX = new V3(0, 0, 1);
  function buildGates() {
    var tg = new THREE.TorusGeometry(1, 0.075, 6, HR.lowPower ? 40 : 64);
    gateMesh = new THREE.InstancedMesh(tg, addMat(GATE_VS, GATE_FS), MAXG);
    var cg = new THREE.CircleGeometry(1, 40);
    memMesh = new THREE.InstancedMesh(cg, addMat(GATE_VS, MEM_FS), MAXG);
    var arr = new Float32Array(MAXG * 2);
    aState = new THREE.InstancedBufferAttribute(arr, 2); aState.setUsage(THREE.DynamicDrawUsage);
    tg.setAttribute('aState', aState); cg.setAttribute('aState', aState);
    [gateMesh, memMesh].forEach(function (m) { m.frustumCulled = false; m.count = 0; m.visible = false; m.renderOrder = 6; HR.scene.add(m); });
  }
  function layoutGates(T) {
    var G = T.gates, n = Math.min(G.length, MAXG);
    for (var i = 0; i < n; i++) {
      var g = G[i];
      Q.setFromUnitVectors(ZAX, g.n); SC.set(g.r, g.r, g.r);
      M4.compose(g.p, Q, SC);
      gateMesh.setMatrixAt(i, M4); memMesh.setMatrixAt(i, M4);
      aState.array[i * 2 + 1] = (i * 0.37) % 1;
    }
    gateMesh.count = memMesh.count = n;
    gateMesh.instanceMatrix.needsUpdate = memMesh.instanceMatrix.needsUpdate = true;
    paintGates(T);
  }
  function paintGates(T) {
    var G = T.gates, n = Math.min(G.length, MAXG), fin = T.through && !T.exitBuilt ? -1 : n - 1;
    for (var i = 0; i < n; i++) {
      var g = G[i], s;
      if (g.mouth) s = 0;                                       // mynningen själv ritas inte som ring
      else if (g.state === 3) s = 3; else if (g.state === 4) s = 4;
      else if (race && i === race.idx) s = i === fin ? 6 : 2;
      else s = i === fin ? 5 : 1;
      aState.array[i * 2] = s;
    }
    aState.needsUpdate = true;
  }
  function makeRockGeo() {
    var g = new THREE.IcosahedronGeometry(1, HR.lowPower ? 1 : 2), p = g.attributes.position, v = new V3();
    for (var i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      var k = 1 + 0.22 * Math.sin(v.x * 3.1 + v.y * 1.7) * Math.cos(v.z * 2.3 - v.x) + 0.1 * Math.sin(v.y * 7.0 + v.z * 5.0);
      v.multiplyScalar(k); p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals(); return g;
  }
  function buildRocks(T) {
    disposeRocks();
    if (!T.rocks) return;
    rockGeo = makeRockGeo();
    rockMat = new THREE.MeshStandardMaterial({ color: 0x8a7b6c, roughness: 0.95, metalness: 0.05, flatShading: true, emissive: 0x1a1612 });
    rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, T.rocks.length);
    var rnd = U.rng('race:rockrot'), e = new THREE.Euler();
    T.rocks.forEach(function (r, i) {
      e.set(rnd() * 6.3, rnd() * 6.3, rnd() * 6.3); Q.setFromEuler(e);
      SC.set(r.r * (0.85 + rnd() * 0.3), r.r * (0.7 + rnd() * 0.3), r.r * (0.85 + rnd() * 0.3));
      M4.compose(r.p, Q, SC); rockMesh.setMatrixAt(i, M4);
    });
    rockMesh.instanceMatrix.needsUpdate = true; rockMesh.frustumCulled = false;
    HR.scene.add(rockMesh);
  }
  function disposeRocks() {
    if (rockMesh) { HR.scene.remove(rockMesh); rockMesh.dispose && rockMesh.dispose(); }
    if (rockGeo) rockGeo.dispose(); if (rockMat) rockMat.dispose();
    rockMesh = rockGeo = rockMat = null;
  }
  function buildGhost() {
    if (ghost) return ghost;
    var gm = addMat(GHOST_VS, GHOST_FS, { uFade: ghostU });
    var g = null;
    try {
      if (HR.shipModel && HR.shipModel.create) {
        g = HR.shipModel.create({ gear: false, lights: false, name: false, engines: false });
        var kill = [];
        g.traverse(function (o) { if (o.isMesh) o.material = gm; else if (o.isPoints || o.isSprite) kill.push(o); });
        kill.forEach(function (o) { if (o.parent) o.parent.remove(o); });
        var inner = g; g = new THREE.Group(); inner.scale.setScalar(7 / (HR.shipModel.length || 34)); g.add(inner);
      }
    } catch (e) { fail('ghost', e); g = null; }
    if (!g) {
      g = new THREE.Group();
      var c = new THREE.Mesh(new THREE.ConeGeometry(1.1, 4.2, 8), gm); c.rotation.x = -Math.PI / 2; g.add(c);
      var w = new THREE.Mesh(new THREE.BoxGeometry(4, 0.2, 1.4), gm); w.position.z = 0.9; g.add(w);
    }
    try {
      var cv = document.createElement('canvas'); cv.width = cv.height = 64; var cx = cv.getContext('2d');
      var gr = cx.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(200,240,255,1)'); gr.addColorStop(0.25, 'rgba(110,200,255,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      cx.fillStyle = gr; cx.fillRect(0, 0, 64, 64);
      ghostTex = new THREE.CanvasTexture(cv);
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: ghostTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 }));
      sp.scale.setScalar(9); g.add(sp); g.userData.glow = sp;
    } catch (e) { fail('ghostglow', e); }
    g.traverse(function (o) { o.renderOrder = 7; o.frustumCulled = false; });
    g.visible = false; HR.scene.add(g);
    ghost = g; return g;
  }

  // ------------------------------------------------------------------ startbojar
  var buoys = {};
  function buildBuoy(T, def) {
    if (!buoyGeo) { buoyGeo = new THREE.TorusGeometry(1, 0.08, 6, 40); buoyMat = addMat(GATE_VS, BUOY_FS); }
    var g = new THREE.Group();
    var r1 = new THREE.Mesh(buoyGeo, buoyMat); r1.scale.setScalar(7); g.add(r1);
    var r2 = new THREE.Mesh(buoyGeo, buoyMat); r2.scale.setScalar(4.5); r2.rotation.y = Math.PI / 2; g.add(r2);
    g.position.copy(T.start); g.quaternion.setFromUnitVectors(ZAX, T.startDir);
    g.userData.spin = r2;
    var ent = {
      id: 'race:' + def.id, kind: 'race', name: 'Ringlopp · ' + def.name, position: T.start.clone(), radius: 6,
      object3D: g, real: false, desc: def.desc + ' Startboj för ett tidslopp (spelets påhitt). Flyg hit och tryck "Starta lopp".',
      onSelect: function () { say('Startboj för ' + def.name + '. Flyg fram till bojen och tryck "Starta lopp", eller öppna listan Ringlopp i menyn.', { key: 'race:buoy:' + def.id, cooldown: 60 }); }
    };
    if (T.anchor && T.anchor.existsLogT) ent.existsLogT = T.anchor.existsLogT;
    HR.world.add(ent);
    buoys[def.id] = ent;
  }

  // ------------------------------------------------------------------ spara
  var SV = null;
  function sv() { if (!SV) { SV = HR.save.get('race', null); if (!SV || SV.v !== 1) SV = { v: 1, best: {}, medal: {}, runs: 0 }; } return SV; }
  function save() { HR.save.set('race', sv()); }
  function loadGhost(T) { var g = HR.save.get('race.ghost.' + T.id, null); return g && g.h === T.hash && g.d && g.d.length > 6 ? g.d : null; }

  // ------------------------------------------------------------------ lopp
  var race = null;
  var prevPos = new V3(), tmp = new V3(), tmp2 = new V3(), tmp3 = new V3();
  function available(id) {
    var T = tracks[id]; if (!T) return { ok: false, why: 'Banan finns inte.' };
    if (T.anchor && !T.anchor.active) return { ok: false, why: 'Banan finns inte i den här tiden. Res tillbaka till nutiden.' };
    if (T.id === 'maskhal' && T.through && HR.wormhole && HR.wormhole.busy) return { ok: false, why: 'Vänta tills du är ute ur maskhålet.' };
    return { ok: true };
  }
  function blocked() {
    var S = HR.state;
    if (S.mode !== 'flight') return 'Sätt dig i pilotstolen först.';
    if (HR.encounters && HR.encounters.active) return 'Inte mitt under ett möte.';
    if (HR.combat && HR.combat.active) return 'Inte mitt under en strid.';
    if (HR.wormhole && HR.wormhole.busy) return 'Vänta tills du är ute ur maskhålet.';
    return null;
  }
  function resetGates(T) {
    if (T.through && T.exitBuilt) { T.gates.length = T.gates.length - T.exitN; T.exitBuilt = false; }
    T.gates.forEach(function (g) { g.state = 1; g.split = null; });
  }
  function start(id) {
    var T = tracks[id], a = available(id);
    if (!T || !a.ok) { toast(a.why || 'Banan går inte att köra nu.', 'warn'); return false; }
    var b = blocked(); if (b) { toast(b, 'warn'); return false; }
    if (race) stopRace('restart');
    resetGates(T);
    if (buoys[id]) { buoys[id].hidden = true; try { HR.world.refresh(); } catch (e) {} }
    var best = sv().best[id];
    race = {
      T: T, idx: 0, phase: 'count', cd: 3.4, t: 0, pen: 0, far: 0, splits: [], rec: [], recT: 0,
      ghost: loadGhost(T), bestSplits: best && best.splits || null, rockCd: 0, lastSec: 4, hudT: 0,
      deltaTxt: '', deltaT: 0, missed: 0, rate: 1
    };
    try { HR.flyTo(null); } catch (e) {}
    HR.teleport(T.start);
    tmp.copy(T.start).add(T.startDir); M4.lookAt(T.start, tmp, new V3(0, 1, 0)); HR.player.quaternion.setFromRotationMatrix(M4);
    prevPos.copy(T.start);
    if (T.rocks) buildRocks(T);
    layoutGates(T);
    gateMesh.visible = memMesh.visible = true;
    if (race.ghost) buildGhost();
    showHud(true);
    blip('open');
    var first = !sv().runs;
    if (first) say('Ringlopp: flyg genom de lysande portarna i ordning. Pilen visar nästa port. Missar du en kostar det 5 sekunder. Boost ger fart men svårare svängar.', { key: 'race:intro', tone: 'info' });
    else if (T.id === 'slangen') say('Två klockor: skeppsklockan räknar din tid, den fjärran klockan visar hur mycket tid som går långt från hålet. Rekordet räknas i skeppstid.', { key: 'race:bh-intro', tone: 'science' });
    else if (T.id === 'asteroider') say(tracks.asteroider.def.fact, { key: 'race:belt-fact', tone: 'science' });
    else if (T.id === 'maskhal') say('Flyg rakt in i mynningen efter sista porten. Tiden i tunneln räknas också.', { key: 'race:wh-intro', tone: 'info' });
    emit('race:start', { track: id });
    return true;
  }
  function stopRace(reason) {
    if (!race) return;
    var T = race.T;
    if (reason !== 'finish') emit('race:abort', { track: T.id, reason: reason });
    race = null;
    if (buoys[T.id]) { buoys[T.id].hidden = false; try { HR.world.refresh(); } catch (e) {} }
    if (gateMesh) gateMesh.visible = memMesh.visible = false;
    if (ghost) ghost.visible = false;
    disposeRocks();
    if (T.through && T.exitBuilt) { T.gates.length = T.gates.length - T.exitN; T.exitBuilt = false; }
    showHud(false);
  }
  function abort(why) {
    if (!race) return;
    var n = race.T.def.name;
    stopRace(why || 'abort');
    toast('Loppet avbrutet' + (why && why !== 'abort' ? ': ' + whyText(why) : '') + ' · ' + n, 'warn');
  }
  function whyText(w) {
    return { lost: 'du är för långt från banan', mode: 'du lämnade pilotstolen', death: 'skeppet förlorades', time: 'banan finns inte i den här tiden', travel: 'snabbresa' }[w] || w;
  }
  function addPenalty(s, why) {
    race.pen += s; race.penShow = 1.6; race.penTxt = '+' + s + ' s ' + why;
    shake(0.8); blip('warn');
  }
  function passGate(i, missed) {
    var T = race.T, g = T.gates[i], time = race.t + race.pen;
    g.state = missed ? 4 : 3; g.split = time;
    race.splits[i] = time;
    if (missed) { race.missed++; addPenalty(PEN_MISS, 'missad port'); }
    else {
      blip('tick'); punch(4); shake(0.25);
      var bs = race.bestSplits && race.bestSplits[i];
      if (bs != null) { race.deltaTxt = fmtD(time - bs); race.deltaGood = time <= bs; race.deltaT = 2.2; }
    }
    emit('race:gate', { track: T.id, index: i, time: time, missed: !!missed });
    race.idx = i + 1;
    if (T.through && g.mouth) { g.pending = true; }   // vänta på 'wormhole:exit'
    if (race.idx >= T.gates.length && !(T.through && !T.exitBuilt)) finish();
    else paintGates(T);
  }
  // korsar segmentet a->b portens plan innanför ringen? 1 = träff, -1 = förbi utanför, 0 = inte
  function cross(g, a, b) {
    tmp.subVectors(a, g.p); var da = tmp.dot(g.n);
    tmp.subVectors(b, g.p); var db = tmp.dot(g.n);
    if (!(da < 0 && db >= 0)) return 0;
    var k = da / (da - db);
    tmp2.copy(a).lerp(b, k).sub(g.p);
    var rr = tmp2.length();
    return rr <= g.r * 1.1 ? 1 : (rr < g.r * 6 ? -1 : 0);
  }
  function buildExitGates() {
    var T = race.T, P = HR.player, base = P.position, f = tmp3.copy(P.velocity.lengthSq() > 1 ? P.velocity : P.forward).normalize();
    var B = basis(f), pts = [];
    for (var i = 1; i <= T.exitN; i++) pts.push(base.clone().addScaledVector(f, 140 * i).addScaledVector(B.e1, 48 * Math.sin(i * 1.25) * Math.min(1, (i - 1) / 2)).addScaledVector(B.e2, 30 * Math.sin(i * 0.8) * Math.min(1, (i - 1) / 2)));
    var gs = gatesFrom(pts, 14);
    gs[0].n.copy(f);
    for (var j = 0; j < gs.length; j++) T.gates.push(gs[j]);
    T.exitBuilt = true;
    var mouth = T.gates[T.gates.length - 1 - T.exitN]; mouth.pending = false;
    layoutGates(T);
    prevPos.copy(base);
  }
  function finish() {
    var T = race.T, total = race.t + race.pen, S = sv(), id = T.id, prev = S.best[id];
    var medal = total <= T.medals[2] ? 3 : total <= T.medals[1] ? 2 : total <= T.medals[0] ? 1 : 0;
    var newBest = !prev || total < prev.time;
    var oldMedal = S.medal[id] || 0, reward = 0;
    if (medal > oldMedal) { reward = MEDAL_CR[medal] - MEDAL_CR[oldMedal]; S.medal[id] = medal; }
    if (newBest) {
      S.best[id] = { time: total, splits: race.splits.slice(), medal: medal, far: T.id === 'slangen' ? race.far + race.pen : undefined };
      if (race.rec.length > 6) HR.save.set('race.ghost.' + id, { h: T.hash, d: race.rec });
    }
    S.runs = (S.runs || 0) + 1; save();
    if (reward > 0 && HR.inv && HR.inv.add) { try { HR.inv.add('credits', reward, { silent: true }); } catch (e) { fail('reward', e); reward = 0; } }
    var res = { T: T, total: total, raw: race.t, pen: race.pen, far: race.far, medal: medal, newBest: newBest, prev: prev, reward: reward, splits: race.splits.slice(), missed: race.missed, gates: T.gates.map(function (g) { return { mouth: !!g.mouth, state: g.state }; }) };
    emit('race:finish', { track: id, time: total, best: newBest ? total : prev.time, medal: MEDAL_NAMES[medal], newBest: newBest, shipTime: total, farTime: T.id === 'slangen' ? race.far + race.pen : undefined });
    try { emit('ui', { kind: 'reward' }); } catch (e) {}
    blip(medal ? 'ok' : 'info'); punch(-6);
    stopRace('finish');
    showResult(res);
  }

  function updateRace(dt) {
    var T = race.T, P = HR.player, S = HR.state;
    if (S.mode !== 'flight') { abort('mode'); return; }
    if (T.anchor && !T.anchor.active) { abort('time'); return; }
    if (race.phase === 'count') {
      race.cd -= dt;
      P.position.copy(T.start); P.velocity.set(0, 0, 0);
      var sec = Math.ceil(race.cd - 0.4);
      if (sec !== race.lastSec) {
        race.lastSec = sec;
        if (sec > 0) { setCount(String(sec)); blip('tick'); }
        else { setCount('KÖR!'); blip('ok'); punch(5); race.phase = 'run'; prevPos.copy(P.position); }
      }
      return;
    }
    race.t += dt;
    if (T.hole) {
      var e = T.hole.entity, rs = T.hole.rs * (T.hole.scale || 1), FN = HR.data.blackholes && HR.data.blackholes.fn;
      var rate = FN && FN.timeDilation ? FN.timeDilation(e.dist, rs) : 1;
      if (!(rate > 1e-4)) rate = 1e-4;
      race.rate = rate; race.far += dt / rate;
    }
    // spöke: spela in 10 Hz
    race.recT += dt;
    if (race.recT >= 1 / GHOST_HZ) {
      race.recT -= 1 / GHOST_HZ;
      if (race.rec.length < 3 * 1800) race.rec.push(Math.round(P.position.x * 10) / 10, Math.round(P.position.y * 10) / 10, Math.round(P.position.z * 10) / 10);
    }
    // portar
    var seg = prevPos.distanceTo(P.position);
    if (seg < 450 && race.idx < T.gates.length) {
      var g = T.gates[race.idx];
      if (!g.mouth) {
        var c = cross(g, prevPos, P.position);
        if (c === 1) passGate(race.idx, false);
        else if (c === -1) passGate(race.idx, true);
        else if (race && race.idx + 1 < T.gates.length && !T.gates[race.idx + 1].mouth && cross(T.gates[race.idx + 1], prevPos, P.position) === 1) {
          passGate(race.idx, true); if (race) passGate(race.idx, false);
        }
      }
    }
    if (!race) return;
    prevPos.copy(P.position);
    // stenar
    if (T.rocks && rockMesh) {
      race.rockCd -= dt;
      for (var i = 0; i < T.rocks.length; i++) {
        var r = T.rocks[i], d = r.p.distanceTo(P.position);
        if (d < r.r * 0.95 + 2) {
          tmp.subVectors(P.position, r.p).normalize();
          var vn = P.velocity.dot(tmp); if (vn < 0) P.velocity.addScaledVector(tmp, -vn * 1.6);
          P.position.copy(r.p).addScaledVector(tmp, r.r * 0.95 + 2.05);
          if (race.rockCd <= 0) { race.rockCd = 1; addPenalty(PEN_ROCK, 'krock'); say('Aj! Stenkrock, 2 sekunder extra.', { key: 'race:rock', cooldown: 30, tone: 'warn' }); }
          break;
        }
      }
    }
    // vilse?
    var ng = T.gates[Math.min(race.idx, T.gates.length - 1)];
    if (ng && ng.p.distanceTo(P.position) > 2600 && !(HR.wormhole && HR.wormhole.busy)) { abort('lost'); return; }
    if (race.t > 600) { abort('lost'); return; }
    // spöke
    if (ghost && race.ghost) updateGhost(race.t);
  }
  function updateGhost(t) {
    var d = race.ghost, n = d.length / 3, f = t * GHOST_HZ, i = Math.floor(f);
    if (i >= n - 1) { ghostU.value = Math.max(0, ghostU.value - 0.03); ghost.visible = ghostU.value > 0.01; return; }
    var k = f - i, a = i * 3, b = a + 3;
    tmp.set(d[a], d[a + 1], d[a + 2]); tmp2.set(d[b], d[b + 1], d[b + 2]);
    var jump = tmp.distanceToSquared(tmp2) > 160 * 160;
    ghost.position.copy(tmp).lerp(tmp2, jump ? 0 : k);
    var c = Math.min(n - 1, i + 3) * 3; tmp3.set(d[c], d[c + 1], d[c + 2]);
    if (!jump && tmp3.distanceToSquared(ghost.position) > 0.5) { M4.lookAt(ghost.position, tmp3, HR.camera.up); ghost.quaternion.setFromRotationMatrix(M4); }
    var near = ghost.position.distanceTo(HR.player.position);
    ghostU.value = U.clamp((near - 3) / 10, 0, 0.9);
    if (ghost.userData.glow) ghost.userData.glow.material.opacity = ghostU.value * 0.5;
    ghost.visible = ghostU.value > 0.01;
  }

  // ------------------------------------------------------------------ HUD
  var hud = null, css = null, arrowEl = null, tgtEl = null, tgtLbl = null, countEl = null, lines = null, lctx = null;
  var CSS = [
    '.race-hud{position:fixed;z-index:5;right:calc(14px + var(--sar));top:calc(108px + var(--sat));display:flex;flex-direction:column;align-items:center;gap:2px;pointer-events:none;',
    '  padding:6px 18px 7px;border-radius:14px;background:rgba(6,10,20,.55);border:1px solid var(--line);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);min-width:180px;max-width:calc(100vw - 20px)}',
    '.race-hud.hide{display:none}',
    'body.race-on #prompt{display:none !important}',
    '.race-ctl{position:absolute;top:4px;right:4px;display:flex;flex-direction:column;gap:4px}',
    '.race-ctl button{pointer-events:auto;width:40px;height:40px;border-radius:10px;border:1px solid var(--line);background:rgba(10,14,24,.7);color:var(--text);font:700 17px/1 var(--f-display);cursor:pointer;padding:0}',
    '.race-ctl button:hover{border-color:var(--signal)}',
    '.race-hud{padding-right:56px !important}',
    '.race-name{font:600 10px/1.3 var(--f-mono);letter-spacing:.12em;text-transform:uppercase;color:var(--dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}',
    '.race-time{font:700 40px/1.05 var(--f-display);color:#fff;font-variant-numeric:tabular-nums;letter-spacing:.02em;text-shadow:0 0 14px rgba(127,214,255,.55)}',
    '.race-row{display:flex;gap:12px;align-items:baseline;font:600 13px/1.3 var(--f-mono);color:var(--cold);white-space:nowrap}',
    '.race-delta.good{color:var(--ok)} .race-delta.bad{color:var(--warn)}',
    '.race-pen{color:var(--warn);font-weight:700}',
    '.race-far{display:none;font:600 12px/1.35 var(--f-mono);color:var(--hyper);text-align:center}',
    '.race-far b{font:700 20px/1.1 var(--f-display);color:#e8d4ff;font-variant-numeric:tabular-nums}',
    '.race-hud.bh .race-far{display:block}',
    '.race-cap{font:600 9px/1.2 var(--f-mono);letter-spacing:.1em;text-transform:uppercase;color:var(--dim)}',
    '.race-arrow{position:fixed;z-index:4;left:0;top:0;width:54px;height:54px;margin:-27px 0 0 -27px;pointer-events:none;will-change:transform;display:none}',
    '.race-arrow svg{width:100%;height:100%;filter:drop-shadow(0 0 6px rgba(127,214,255,.9))}',
    '.race-tgt{position:fixed;z-index:4;left:0;top:0;width:70px;height:70px;margin:-35px 0 0 -35px;pointer-events:none;will-change:transform;display:none}',
    '.race-tgt i{position:absolute;width:16px;height:16px;border:3px solid #bff4ff;filter:drop-shadow(0 0 4px #7fd6ff)}',
    '.race-tgt i:nth-child(1){left:0;top:0;border-right:0;border-bottom:0}.race-tgt i:nth-child(2){right:0;top:0;border-left:0;border-bottom:0}',
    '.race-tgt i:nth-child(3){left:0;bottom:0;border-right:0;border-top:0}.race-tgt i:nth-child(4){right:0;bottom:0;border-left:0;border-top:0}',
    '.race-tgt span{position:absolute;left:50%;top:100%;transform:translateX(-50%);margin-top:4px;font:700 12px/1 var(--f-mono);color:#bff4ff;white-space:nowrap;text-shadow:0 0 4px #000}',
    '.race-count{position:fixed;z-index:6;left:50%;top:40%;transform:translate(-50%,-50%);font:700 120px/1 var(--f-display);color:#fff;pointer-events:none;',
    '  text-shadow:0 0 30px rgba(127,214,255,.9),0 0 4px #000;opacity:0}',
    '.race-count.go{animation:race-pop .9s ease-out forwards}',
    '@keyframes race-pop{0%{opacity:0;transform:translate(-50%,-50%) scale(1.8)}15%{opacity:1;transform:translate(-50%,-50%) scale(1)}75%{opacity:1}100%{opacity:0;transform:translate(-50%,-50%) scale(.85)}}',
    '.race-lines{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:3}',
    'body.touch .race-hud{left:50%;right:auto;transform:translateX(-50%);top:calc(204px + var(--sat))}',
    '@media (max-width:560px){.race-hud{padding:4px 14px 5px;min-width:0}.race-hud:not(.bh) .race-cap{display:none}.race-time{font-size:40px}.race-count{font-size:96px}',
    '  .race-far{display:none !important}.race-hud.bh .race-farm{display:block}}',
    '.race-farm{display:none;font:600 12px/1.3 var(--f-mono);color:#e8d4ff;white-space:nowrap}',
    '@media (max-height:480px){.race-hud,body.touch .race-hud{left:auto;right:calc(66px + var(--sar));transform:none;top:calc(54px + var(--sat));padding:3px 12px 4px;min-width:150px}.race-time{font-size:32px}.race-count{font-size:80px}}',
    /* lista och resultat */
    '.race-list{display:flex;flex-direction:column;gap:10px}',
    '.race-card{border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:rgba(255,255,255,.03)}',
    '.race-card h3{margin:0 0 2px;font:600 16px/1.3 var(--f-display);display:flex;gap:8px;align-items:center;flex-wrap:wrap}',
    '.race-card p{margin:4px 0;font-size:13px;color:var(--dim)}',
    '.race-meta{display:flex;flex-wrap:wrap;gap:6px 14px;font:500 12px/1.4 var(--f-mono);color:var(--text);margin:6px 0}',
    '.race-btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}',
    '.race-btns .btn{min-height:40px}',
    '.race-medal{display:inline-flex;align-items:center;gap:5px;font:700 11px/1 var(--f-mono);letter-spacing:.06em;text-transform:uppercase;padding:4px 8px;border-radius:999px;border:1px solid currentColor}',
    '.race-m0{color:var(--dim)}.race-m1{color:#e3a06a}.race-m2{color:#d8e2ee}.race-m3{color:#ffd45e}',
    '.race-why{font-size:12px;color:var(--warn)}',
    '.race-res{text-align:center}',
    '.race-big{font:700 52px/1.1 var(--f-display);font-variant-numeric:tabular-nums;color:#fff;text-shadow:0 0 18px rgba(127,214,255,.5)}',
    '.race-res .race-medal{font-size:14px;padding:7px 14px;margin:6px 0}',
    '.race-splits{display:flex;flex-wrap:wrap;gap:4px;justify-content:center;margin:10px 0;font:500 11px/1.2 var(--f-mono)}',
    '.race-splits span{padding:3px 6px;border-radius:6px;background:rgba(255,255,255,.05)}',
    '.race-splits .miss{color:var(--warn)}',
    '.race-note{font-size:13px;color:var(--dim);margin:8px 0;text-align:left}',
    '.race-clocks{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0}',
    '.race-clocks div{border:1px solid var(--line);border-radius:10px;padding:6px}',
    '.race-clocks b{display:block;font:700 22px/1.2 var(--f-display);font-variant-numeric:tabular-nums}'
  ].join('\n');
  var ARROW_SVG = '<svg viewBox="0 0 54 54"><path d="M27 4 L48 40 L27 31 L6 40 Z" fill="rgba(160,235,255,.95)" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>';
  var H = {};
  function buildHud() {
    css = document.createElement('style'); css.textContent = CSS; document.head.appendChild(css);
    H.name = el('div', { class: 'race-name' });
    H.time = el('div', { class: 'race-time', text: '0,0' });
    H.gate = el('span'); H.delta = el('span', { class: 'race-delta' }); H.pen = el('span', { class: 'race-pen' });
    H.farV = el('b', { text: '0,0' }); H.rate = el('span');
    H.far = el('div', { class: 'race-far' }, [el('div', { class: 'race-cap', text: 'Fjärran klocka' }), H.farV, el('div', null, [H.rate])]);
    H.cap = el('div', { class: 'race-cap', text: 'Tid' });
    H.farm = el('div', { class: 'race-farm' });
    hud = el('div', { class: 'race-hud hide' }, [H.name, H.cap, H.time, el('div', { class: 'race-row' }, [H.gate, H.delta, H.pen]), H.far, H.farm]);
    H.restart = el('button', { type: 'button', 'aria-label': 'Starta om loppet', text: '↻' });
    H.stop = el('button', { type: 'button', 'aria-label': 'Avbryt loppet', text: '✕' });
    H.restart.addEventListener('click', function () { if (race) jumpTo(race.T.id, true); });
    H.stop.addEventListener('click', function () { abort('abort'); });
    help(H.restart, 'Starta om loppet från startbojen.'); help(H.stop, 'Avbryt loppet.');
    hud.appendChild(el('div', { class: 'race-ctl' }, [H.restart, H.stop]));
    help(hud, 'Ringloppets tidtagning: tid, port du är på och skillnaden mot ditt rekord.');
    document.body.appendChild(hud);
    arrowEl = el('div', { class: 'race-arrow', html: ARROW_SVG }); document.body.appendChild(arrowEl);
    tgtEl = el('div', { class: 'race-tgt' }, [el('i'), el('i'), el('i'), el('i'), tgtLbl = el('span')]); document.body.appendChild(tgtEl);
    countEl = el('div', { class: 'race-count' }); document.body.appendChild(countEl);
    lines = el('canvas', { class: 'race-lines' }); (HR.ui.fx || document.body).appendChild(lines);
    lctx = lines.getContext('2d'); lines.style.display = 'none';
  }
  function showHud(on) {
    if (!hud) return;
    hud.classList.toggle('hide', !on);
    document.body.classList.toggle('race-on', !!on);
    if (on && race) {
      H.name.textContent = race.T.def.name + (race.ghost ? ' · spöke: ditt rekord' : '');
      hud.classList.toggle('bh', race.T.id === 'slangen');
      H.cap.textContent = race.T.id === 'slangen' ? 'Skeppsklocka · rekordet' : 'Tid';
      H.time.textContent = '0,0'; H.delta.textContent = ''; H.pen.textContent = '';
      H.gate.textContent = 'Port 1/' + countGates(race.T);
    }
    if (!on) { arrowEl.style.display = 'none'; tgtEl.style.display = 'none'; lines.style.display = 'none'; lineOn = false; }
  }
  function countGates(T) { return T.gates.filter(function (g) { return !g.mouth; }).length + (T.through && !T.exitBuilt ? T.exitN : 0); }
  function gateNo(T, idx) { var n = 0; for (var i = 0; i < idx && i < T.gates.length; i++) if (!T.gates[i].mouth) n++; return n + 1; }
  function setCount(txt) { countEl.textContent = txt; countEl.classList.remove('go'); void countEl.offsetWidth; countEl.classList.add('go'); }
  var hudSlow = 0;
  function updateHud(dt) {
    if (!race) return;
    hudSlow += dt;
    if (race.penShow > 0) race.penShow -= dt;
    if (race.deltaT > 0) race.deltaT -= dt;
    if (hudSlow > 0.1) {
      hudSlow = 0;
      var T = race.T;
      H.time.textContent = race.phase === 'count' ? '0,0' : fmt(race.t + race.pen);
      var g = T.gates[race.idx];
      H.gate.textContent = !g && T.through && !T.exitBuilt ? 'I maskhålet' : g && g.mouth ? (g.pending ? 'I maskhålet' : 'In i mynningen!') : 'Port ' + Math.min(gateNo(T, race.idx), countGates(T)) + '/' + countGates(T);
      H.delta.textContent = race.deltaT > 0 ? race.deltaTxt : '';
      H.delta.className = 'race-delta ' + (race.deltaGood ? 'good' : 'bad');
      H.pen.textContent = race.penShow > 0 ? race.penTxt : (race.pen > 0 ? '+' + race.pen + ' s' : '');
      if (T.id === 'slangen') {
        H.farV.textContent = fmt(race.far + race.pen);
        H.rate.textContent = '1 s här = ' + (1 / race.rate).toFixed(2).replace('.', ',') + ' s där ute';
        H.farm.textContent = 'Fjärran ' + fmt(race.far + race.pen) + ' · 1 s = ' + (1 / race.rate).toFixed(2).replace('.', ',') + ' s';
      }
    }
    pointer();
  }
  var camV = new V3(), ndc = new V3();
  function pointer() {
    var T = race.T, g = T.gates[race.idx];
    if (!g || (g.mouth && g.pending) || !HR.view) { arrowEl.style.display = 'none'; tgtEl.style.display = 'none'; return; }
    var cam = HR.camera, w = HR.view.w, h = HR.view.h;
    camV.copy(g.p).applyMatrix4(cam.matrixWorldInverse);
    var front = camV.z < 0, dist = g.p.distanceTo(HR.player.position);
    if (front) {
      ndc.copy(g.p).project(cam);
      if (Math.abs(ndc.x) < 0.88 && Math.abs(ndc.y) < 0.82) {
        var x = (ndc.x * 0.5 + 0.5) * w, y = (-ndc.y * 0.5 + 0.5) * h;
        tgtEl.style.display = 'block'; arrowEl.style.display = 'none';
        tgtEl.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
        var lbl = String(Math.round(dist));
        if (tgtLbl.textContent !== lbl && (hudSlow === 0)) tgtLbl.textContent = lbl;
        return;
      }
    }
    var ax = camV.x, ay = camV.y;
    if (!front && Math.abs(ax) + Math.abs(ay) < 1e-3) ay = -1;
    var ang = Math.atan2(-ay, ax), R = Math.min(w, h) * 0.36;
    var px = w / 2 + Math.cos(ang) * R, py = h / 2 + Math.sin(ang) * R;
    arrowEl.style.display = 'block'; tgtEl.style.display = 'none';
    arrowEl.style.transform = 'translate(' + px.toFixed(1) + 'px,' + py.toFixed(1) + 'px) rotate(' + (ang + Math.PI / 2).toFixed(3) + 'rad)';
  }
  // fartstrimmor
  var LN = 46, la = new Float32Array(LN), lr = new Float32Array(LN), ls = new Float32Array(LN), lineOn = false, lw = 0, lh = 0;
  function updateLines(dt) {
    var sp = HR.player.speed || 0, k = race && race.phase === 'run' ? U.clamp((sp - 170) / 420, 0, 1) : 0;
    try { if (HR.settings && HR.settings.get && HR.settings.get('reduceMotion')) k = 0; } catch (e) {}
    if (k <= 0.01) { if (lineOn) { lctx.clearRect(0, 0, lw, lh); lines.style.display = 'none'; lineOn = false; } return; }
    if (!lineOn) {
      lineOn = true; lines.style.display = 'block';
      var W = Math.round(window.innerWidth * 0.6), Hh = Math.round(window.innerHeight * 0.6);
      if (W !== lw || Hh !== lh) { lw = lines.width = W; lh = lines.height = Hh; }
      for (var j = 0; j < LN; j++) { la[j] = Math.random() * 6.283; lr[j] = 0.2 + Math.random(); ls[j] = 0.6 + Math.random() * 0.8; }
    }
    var cx = lw / 2, cy = lh / 2, D = Math.hypot(cx, cy);
    lctx.clearRect(0, 0, lw, lh);
    lctx.strokeStyle = 'rgba(200,240,255,' + (0.35 * k).toFixed(3) + ')'; lctx.lineWidth = 1.5;
    lctx.beginPath();
    for (var i = 0; i < LN; i++) {
      lr[i] += dt * ls[i] * (0.8 + 2.6 * k) * (0.35 + lr[i]);
      if (lr[i] > 1.25) { lr[i] = 0.25 + Math.random() * 0.2; la[i] = Math.random() * 6.283; }
      var c = Math.cos(la[i]), s = Math.sin(la[i]), r0 = lr[i] * D, r1 = r0 + D * (0.05 + 0.16 * k) * lr[i];
      lctx.moveTo(cx + c * r0, cy + s * r0); lctx.lineTo(cx + c * r1, cy + s * r1);
    }
    lctx.stroke();
  }

  // ------------------------------------------------------------------ lista och resultat
  function medalTag(m) { return el('span', { class: 'race-medal race-m' + m, text: (m ? '● ' : '') + MEDAL_NAMES[m] }); }
  function nearestBuoy(max) {
    var best = null, bd = max || 160, P = HR.player.position;
    for (var id in buoys) { var b = buoys[id]; if (!b.active) continue; var d = b.position.distanceTo(P); if (d < bd) { bd = d; best = id; } }
    return best;
  }
  var listApi = null;
  function openList() {
    if (listApi) { try { listApi.close(); } catch (e) {} listApi = null; }
    try { if (HR.ui.closePanels) HR.ui.closePanels(); } catch (e) {}
    listApi = HR.ui.modal({
      title: 'Ringlopp', wide: true, onClose: function () { listApi = null; },
      build: function (body) {
        body.appendChild(el('p', { class: 'race-note', text: 'Tidslopp genom holografiska portar. Flyg till en startboj och tryck "Starta lopp". Missad port +5 s. Medaljer ger krediter första gången.' }));
        var list = el('div', { class: 'race-list' }); body.appendChild(list);
        var b = blocked(), here = nearestBuoy();
        order.forEach(function (id) {
          var T = tracks[id], d = T.def, best = sv().best[id], m = sv().medal[id] || 0, av = available(id);
          var tag = d.real === true ? el('span', { class: 'tag real', text: 'verklig plats' }) : d.real === 'theory' ? el('span', { class: 'tag theory', text: 'teori' }) : el('span', { class: 'tag fiction', text: 'fiktion' });
          var card = el('div', { class: 'race-card' }, [
            el('h3', null, [d.name, tag, medalTag(m)]),
            el('p', { text: d.desc + ' Startbojen ligger ' + d.where + '.' }),
            el('div', { class: 'race-meta' }, [
              el('span', { text: 'Rekord: ' + (best ? fmt(best.time, true) + ' s' : '–') }),
              el('span', { text: 'Guld ' + T.medals[2] + ' s · Silver ' + T.medals[1] + ' s · Brons ' + T.medals[0] + ' s' }),
              el('span', { text: 'Avstånd: ' + Math.round(HR.player.position.distanceTo(T.start)) + ' enh' })
            ])
          ]);
          if (!av.ok || b) card.appendChild(el('div', { class: 'race-why', text: av.ok ? b : av.why }));
          var btns = el('div', { class: 'race-btns' });
          var dis = !av.ok || !!b;
          var bS = el('button', { class: 'btn primary', type: 'button', text: 'Starta här', disabled: here === id && !dis ? null : 'disabled' });
          bS.addEventListener('click', function () { if (listApi) listApi.close(); start(id); });
          var bC = el('button', { class: 'btn', type: 'button', text: 'Sätt kurs', disabled: dis ? 'disabled' : null });
          bC.addEventListener('click', function () { if (listApi) listApi.close(); try { HR.select(buoys[id]); HR.flyTo(buoys[id]); } catch (e) { fail('flyTo', e); } toast('Autopilot mot startbojen: ' + d.name, 'ok'); });
          var bJ = el('button', { class: 'btn', type: 'button', text: 'Hoppa dit', disabled: dis ? 'disabled' : null });
          bJ.addEventListener('click', function () { if (listApi) listApi.close(); jumpTo(id); });
          help(bS, 'Startar loppet. Går bara när du är vid banans startboj.');
          help(bC, 'Autopiloten flyger dig till banans startboj.');
          help(bJ, 'Snabbhopp direkt till startbojen.');
          if (here === id) btns.appendChild(bS);
          btns.appendChild(bC); btns.appendChild(bJ); if (here !== id) btns.appendChild(bS);
          card.appendChild(btns);
          list.appendChild(card);
        });
      }
    });
  }
  function jumpTo(id, then) {
    var T = tracks[id], a = available(id), b = blocked();
    if (!T || !a.ok || b) { toast((a.ok ? b : a.why) || 'Går inte nu.', 'warn'); return false; }
    if (race) stopRace('jump');
    try { HR.flyTo(null); } catch (e) {}
    var pl = { kind: 'warp', in: false, from: 'race', duration: 0.9 };
    emit('transition', pl);
    if (!pl.handled) { try { if (HR.feel && HR.feel.fade) HR.feel.fade('warp', 900); } catch (e) {} }
    setTimeout(function () {
      try {
        var p = T.start.clone().addScaledVector(T.startDir, -30);
        HR.teleport(p);
        tmp.copy(p).add(T.startDir); M4.lookAt(p, tmp, new V3(0, 1, 0)); HR.player.quaternion.setFromRotationMatrix(M4);
        emit('transition', { kind: 'warp', in: true, from: 'race' });
        if (then) start(id);
        else say('Framme vid startbojen för ' + T.def.name + '. Tryck "Starta lopp" när du är redo.', { key: 'race:arrive', cooldown: 30 });
      } catch (e) { fail('jump', e); }
    }, 420);
    return true;
  }
  function showResult(R) {
    var T = R.T, d = T.def;
    HR.ui.modal({
      title: 'Mål · ' + d.name,
      build: function (body, api) {
        var box = el('div', { class: 'race-res' }); body.appendChild(box);
        box.appendChild(el('div', { class: 'race-cap', text: T.id === 'slangen' ? 'Skeppstid (rekordet räknas så)' : 'Din tid' }));
        box.appendChild(el('div', { class: 'race-big', text: fmt(R.total, true) + ' s' }));
        box.appendChild(medalTag(R.medal));
        var line = R.newBest ? (R.prev ? 'Nytt personligt rekord! Förra: ' + fmt(R.prev.time, true) + ' s.' : 'Första gången i mål – det är ditt rekord.') : 'Rekord: ' + fmt(R.prev.time, true) + ' s (' + fmtD(R.total - R.prev.time) + ' s).';
        box.appendChild(el('p', { text: line }));
        if (R.pen) box.appendChild(el('p', { class: 'race-why', text: 'Varav straff: ' + R.pen + ' s' + (R.missed ? ' (' + R.missed + (R.missed === 1 ? ' missad port)' : ' missade portar)') : '') + '.' }));
        if (R.reward) box.appendChild(el('p', { text: '+' + R.reward + ' kr för ny medaljnivå.' }));
        var nxt = R.medal < 3 ? 'Nästa medalj: ' + MEDAL_NAMES[R.medal + 1] + ' under ' + T.medals[R.medal] + ' s.' : 'Guld! Bästa möjliga medalj.';
        box.appendChild(el('p', { class: 'race-note', text: nxt }));
        if (T.id === 'slangen') {
          box.appendChild(el('div', { class: 'race-clocks' }, [
            el('div', null, [el('span', { class: 'race-cap', text: 'Skeppsklocka' }), el('b', { text: fmt(R.total, true) + ' s' })]),
            el('div', null, [el('span', { class: 'race-cap', text: 'Fjärran klocka' }), el('b', { text: fmt(R.far + R.pen, true) + ' s' })])
          ]));
          box.appendChild(el('p', { class: 'race-note', text: 'Långt från hålet gick ' + fmt(R.far + R.pen - R.total, true) + ' s mer än i skeppet. ' + d.fact }));
        } else box.appendChild(el('p', { class: 'race-note', text: d.fact }));
        var sp = el('div', { class: 'race-splits' });
        var no = 0;
        R.gates.forEach(function (g, i) { if (g.mouth) return; no++; var s = R.splits[i]; if (s == null) return; sp.appendChild(el('span', { class: g.state === 4 ? 'miss' : '', text: no + ': ' + fmt(s, true) + (g.state === 4 ? ' ✕' : '') })); });
        box.appendChild(sp);
        var btns = el('div', { class: 'race-btns', style: { justifyContent: 'center' } });
        var again = el('button', { class: 'btn primary', type: 'button', text: 'Kör igen' });
        again.addEventListener('click', function () { api.close(); jumpTo(T.id, true); });
        var lst = el('button', { class: 'btn', type: 'button', text: 'Alla banor' });
        lst.addEventListener('click', function () { api.close(); openList(); });
        var cl = el('button', { class: 'btn', type: 'button', text: 'Stäng' });
        cl.addEventListener('click', function () { api.close(); });
        help(again, 'Hoppa tillbaka till startbojen och kör banan en gång till.');
        help(lst, 'Visa alla fyra banorna.');
        btns.appendChild(again); btns.appendChild(lst); btns.appendChild(cl); box.appendChild(btns);
      }
    });
  }

  // ------------------------------------------------------------------ init / update
  function init() {
    buildHud();
    buildGates();
    DEFS.forEach(function (def) {
      try {
        var T = def.build(); if (!T) return;
        T.id = def.id; T.def = def; tracks[def.id] = T; order.push(def.id);
        buildBuoy(T, def);
      } catch (e) { fail('build:' + def.id, e); }
    });
    try { HR.world.refresh && HR.world.refresh(); } catch (e) {}

    HR.actions.add({
      id: 'race-start', priority: 3,
      label: function () { var id = nearestBuoy(); return 'Starta lopp: ' + (id ? tracks[id].def.name : ''); },
      test: function () { if (race || HR.state.mode !== 'flight') return false; var id = nearestBuoy(); return !!id && available(id).ok && !blocked(); },
      run: function () { var id = nearestBuoy(); if (id) start(id); }
    });
    HR.actions.add({ id: 'race-restart', priority: 0.7, label: 'Starta om loppet', test: function () { return !!race && race.phase === 'run'; }, run: function () { if (race) jumpTo(race.T.id, true); } });
    HR.actions.add({ id: 'race-abort', priority: 0.6, label: 'Avbryt loppet', test: function () { return !!race; }, run: function () { abort('abort'); } });

    try {
      if (HR.menu && HR.menu.add) HR.menu.add({
        id: 'race', label: 'Ringlopp', sub: 'Tidslopp genom portar · tangent L',
        icon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="12" rx="9" ry="4"/><ellipse cx="12" cy="12" rx="4" ry="9"/></svg>',
        help: 'Lista över ringloppsbanorna: rekord, medaljer, autopilot eller hopp till starten.',
        onClick: function () { openList(); }
      });
    } catch (e) { fail('menu', e); }
    window.addEventListener('keydown', function (ev) {
      if (ev.code !== 'KeyL' || ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      var t = ev.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (!HR.state.started) return;
      if (listApi) { listApi.close(); return; }
      if (HR.state.modal) return;
      openList();
    });
    HR.bus.on('death', function () { if (race) abort('death'); });
    HR.bus.on('travel:jump', function () { if (race) abort('travel'); });
    HR.bus.on('wormhole:enter', function (ev) {
      if (!race || !race.T.through) return;
      var T = race.T, g = T.gates[race.idx];
      if (ev.entity === T.mouthEnt) {
        if (!g || !g.mouth) {   // hoppade över portar: räkna dem som missade
          while (race && race.idx < T.gates.length && !T.gates[race.idx].mouth) passGate(race.idx, true);
        }
        if (race && T.gates[race.idx] && T.gates[race.idx].mouth) passGate(race.idx, false);
      } else abort('lost');
    });
    HR.bus.on('wormhole:exit', function (ev) {
      if (!race || !race.T.through || race.T.exitBuilt) return;
      try { buildExitGates(); paintGates(race.T); } catch (e) { fail('exit', e); }
    });
    HR.race = {
      tracks: function () { return order.map(function (id) { var T = tracks[id]; return { id: id, name: T.def.name, start: T.start.clone(), gates: T.gates.length, medals: T.medals.slice(), best: sv().best[id] ? sv().best[id].time : null }; }); },
      start: start, abort: function () { abort('abort'); }, open: openList, jumpTo: jumpTo,
      active: function () { return race ? { track: race.T.id, idx: race.idx, t: race.t, pen: race.pen, phase: race.phase, far: race.far, ghost: !!race.ghost, gates: race.T.gates.length } : null; },
      _track: function (id) { return tracks[id] || null; },
      _ghost: function () { return ghost; }
    };
  }

  var spin = 0;
  function update(dt, t) {
    uTime.value = t % 3600;
    spin += dt;
    for (var id in buoys) { var o = buoys[id].object3D; if (o && o.visible && o.userData.spin) o.userData.spin.rotation.x = spin * 0.8; }
    if (race) {
      try { updateRace(dt); } catch (e) { fail('update', e); abort('fel'); }
      if (race) updateHud(dt);
    }
    updateLines(dt);
  }

  HR.register({ id: 'race', init: init, update: update });
})();
