/* Hyperrealm — fxkit.js  (modul-id 'fxkit')  →  window.HR.fx
   Material- och effektlåda för alla platser (skeppsinteriör, städer, planetytor, stationer, alien-
   bosättningar). Allt är procedurellt (canvas 2D + shaders), cachat och delat. HR.fx finns direkt när
   filen laddats (inte först i init), så du kan använda det i din egen init()/build().

   ============================ KONVENTIONER (läs detta) ============================
   ENHETER   1 enhet = 1 meter, +Y upp. Färger anges som hex-tal (0xff8844), CSS-sträng, [r,g,b] 0..1
             eller THREE.Color. Färger är skärmrefererade (ingen sRGB-omvandling någonstans).
   UV        Alla kaklade material förutsätter UV I METER (1 UV-enhet = 1 m). HR.fx.geo.box/plane/
             roomShell ger sådana UV. Varje material har en egen rutstorlek (se listan) inbakad i
             texturens repeat, så samma geometri kan byta material utan att något sträcks.
             Egna geometrier: multiplicera UV så att de mäts i meter, eller ange geo.box(.., {uvScale}).
   CACHE     Varje fabrik cachar på sina alternativ: mat.hull({tint:0x8899aa}) två gånger ger SAMMA
             material. Ändra därför aldrig ett returnerat material på plats — använd .clone() om du
             måste. Texturer delas mellan alla nyanser av samma materialtyp. Kasta (dispose) aldrig
             material/texturer från HR.fx.mat.
   TEXTURER  512x512 px på dator, 256x256 när HR.lowPower (pekskärm; asfalt alltid 512). Per materialtyp: färg + normal
             (Sobel på en höjdkarta) + skrovlighet, alla med mipmaps och repeat. Byggs första gången
             typen efterfrågas (10–60 ms per typ).
   LJUS      mat.* (utom glass/screen/neon/lightStrip/emissive) är MeshStandardMaterial: de tar
             punktljus, har en liten inbyggd egenglöd (ca 6 %) så att de syns i nästan-mörker, och
             en delad procedurell miljökarta (HR.fx.envMap) så att metall inte blir svart.
   DIMMA     HR.fx.setFog(color, near, far) / HR.fx.clearFog() sätter scene.fog (rensas automatiskt
             vid 'place:exit'). Svarar på dimma: alla mat.* inklusive glass, screen, neon, lightStrip,
             emissive, label; effekterna hologram*, holoPlanet, holoText, holoRing, blade, beam,
             engineGlow, shieldBubble, tractorCone (konen), portalRing (additiva tonas mot svart,
             inte mot dimfärgen). Svarar INTE: skyDome (ska inte), glow-sprites och alla punkt-
             effekter (holoGalaxy, sparks, steamVent, dustMotes, rain, snow, kornen i tractorCone).
   EFFEKTER  Varje effekt returnerar { object, update?, dispose() }. Lägg object i din grupp. Du ska
             INTE anropa update själv: fxkit håller ett register och uppdaterar alla levande effekter
             varje bildruta (effekter utan förälder hoppas över). Anropa dispose() när du tar bort en.
             All shader-animation drivs av en delad tids-uniform, så de flesta effekter kostar ingen CPU.
   RITANROP  Anges per effekt nedan (dc = draw calls).

   ================================= MATERIAL  HR.fx.mat =================================
   Alla tar ett valfritt alternativ-objekt. tint = färgton som multipliceras på den grå texturen.
     hull({tint})            målad skrovplåt, paneler, nitar, skav, varselränder.  ruta 4 m
                             ex: new THREE.Mesh(HR.fx.geo.box(6,3,0.2), HR.fx.mat.hull({tint:0x98a1a8}))
     panel({tint, grime})    innervägg: infällda paneler, galler, list. grime 0|1 = smuts.  ruta 2 m
                             ex: HR.fx.mat.panel({tint:0x98a2a9, grime:1})
     floorGrate({tint})      gallerdurk (svarta hål mellan stängerna).  ruta 1 m
     deck({tint})            gummerat däck med halkskyddsknoppar.  ruta 1 m     ex: mat.deck({tint:0x3a4048})
     metal({tint, brushed})  gjuten eller borstad (brushed:true) metall.  ruta 1 m
     plastic({tint})         formsprutad plast, fin narv.  ruta 0,5 m
     fabric({tint})          vävt tyg för britsar/säten.  ruta 0,25 m
     asphalt({wet, lines, markings, size, paint})
                             mörk asfalt med sten, sprickor, lagningar, oljefläckar.  ruta 4 m
                             wet:true      -> pölar med låg skrovlighet (neon/lampor ger blänk)
                             markings:'pad'|'runway'|'parking'|'crosswalk'|'lane'  målade markeringar,
                             lines:true    = markings:'lane'
                             size          = markeringsrutans sida i meter (std: pad 12, runway 8,
                                             parking 5, crosswalk 4, lane 6)
                             paint         = färg på målningen (std gulvit)
                             UTLÄGGNING: markeringen ritas i UV-rutan [0..size] x [0..size] meter.
                               'pad'  ritas EN gång (ingen upprepning): lägg plattan som
                                      geo.plane(size,size) — dess UV börjar i ena hörnet — och resten av
                                      marken med vanlig asphalt().  HR.fx.asphaltPad({size,wet}) gör det åt dig.
                               'runway' upprepas längs V (planets djup/Z): mittstreck + kantlinjer, bredd = size
                               'lane'   upprepas längs V: streckad mittlinje
                               'parking' upprepas längs U (X): en ruta per size meter, djup = size
                               'crosswalk' upprepas längs U: ränder, djup = size
                             ex: new THREE.Mesh(HR.fx.geo.plane(12,12), HR.fx.mat.asphalt({wet:true, markings:'pad'}))
     concrete({tint})        gjuten betong med formfogar och hål.  ruta 3 m
     rock({tint, strata})    berg; strata:true ger lagerränder.  ruta 4 m
     sand({tint})            sand med vindribbor.  ruta 3 m
     ice()                   blåvit is med sprickor och frost.  ruta 4 m
     regolith({tint})        måndamm med småkratrar och grus.  ruta 4 m
     alienOrganic({tint})    kitin/harts (kupans arkitektur), blanka plattor med fåror.  ruta 2 m
     alienCrystal({tint})    fasetterad kristall med inre glöd (blommar svagt).  ruta 2 m
     alienAlloy({tint})      sömlös flytande-metall-yta för tefat (kräver släta normaler).  ruta 4 m
     glass({tint, opacity, side})   fresnel-glas med additiv kant (cockpitrutor, hjälmar). Transparent,
                             depthWrite av. ex: HR.fx.mat.glass({tint:0x9fd8ff, opacity:0.18})
     screen(drawFn | canvas, {fps, w, h})   lysande animerad skärm. drawFn(ctx, t, w, h) anropas högst
                             fps (std 12) gånger/s och BARA när skärmen faktiskt ritades förra bildrutan.
                             w/h = canvasstorlek i px, tvåpotenser (std 256x256; 512x256 för breda).
                             Cachas INTE (varje anrop = en ny skärm). mat.dispose() frigör den.
                             ex: new THREE.Mesh(new THREE.PlaneGeometry(0.8,0.8), HR.fx.mat.screen(HR.fx.screens.radar))
     neon({color, flicker})  neonrör (vit kärna, färgad kant; blommar). flicker 0..1.
                             ex: new THREE.Mesh(new THREE.CylinderGeometry(.02,.02,2,8), HR.fx.mat.neon({color:0xff3d9a, flicker:0.3}))
     lightStrip({color})     ljuslist (jämnt lysande, blommar).
     emissive({color, power})  enfärgad egenlysande yta, power 0..2 (>=1 blommar).

   Färdiga skärmritare  HR.fx.screens  (alla har signaturen (ctx, t, w, h)):
     .radar   .waveform   .starmap            ex: mat.screen(HR.fx.screens.waveform, {w:512, h:256})
     .textScroll(lines, {color})  -> ritare   ex: mat.screen(HR.fx.screens.textScroll(['REAKTOR OK','SYRE 98 %']))
     .status(label, valueFn, {color}) -> ritare; valueFn() ger text eller tal 0..1 (ritas som stapel)
                                              ex: mat.screen(HR.fx.screens.status('BRÄNSLE', function(){ return 0.72; }))
   HR.fx.updateScreens(dt, t)   körs av fxkit själv varje bildruta; behöver inte anropas.
   HR.fx.paintMarkings(ctx, kind, sizePx, {color})  målar samma markeringar på en egen canvas.
   HR.fx.asphaltPad({size, wet, markings}) -> THREE.Mesh  färdig platta, centrerad, y = 0.  1 dc

   ================================= EFFEKTER  HR.fx =================================
     hologram(objectOrGeometry, {color, scan, flicker, opacity, base, baseRadius, baseY, glitch})
            -> { object, material, dispose }   sveper in ett Mesh/Group/BufferGeometry i hologram-look
            (additivt fresnel-skal, scanlinjer i världs-Y, glitch-ryck). base:true lägger till
            projektorskiva + ljuskon under (baseY = skivans y, std objektets botten − 0,15).
            Ett inskickat Object3D får sina material utbytta (originalen återställs av dispose()).
            1 dc per mesh (+2 med base).   ex: grp.add(HR.fx.hologram(new THREE.IcosahedronGeometry(.3,1), {color:0x7fd6ff, base:true}).object)
     hologramMaterial({color, scan, flicker, opacity, glitch, grid}) -> ShaderMaterial (cachat)
     holoPlanet(radius, {color}) -> effekt   roterande glob med gradnät och "kontinenter".  1 dc
     holoGalaxy(radius, {color, count}) -> effekt   roterande spiral av punkter (3000 / 1200 lowPower).  1 dc
     holoText(text, {size, color, align}) -> effekt   textplan med scanlinjer, size = radhöjd i m.  1 dc
     holoRing(radius, {color, width}) -> effekt   roterande ring med skalstreck (ligger i XZ-planet).  1 dc
     blade({color, length, width}) -> { object, setExtended(k), extend(), retract(), hum, tip, update, dispose }
            PLASMAKLINGA: platt, lätt avsmalnande plasmaegg längs objektets +Y från origo (fäst object
            där greppet slutar). setExtended(0..1) direkt; extend()/retract() animerar tändningen.
            .hum = aktuell intensitet 0..1+ för ljudet (ökar när spetsen rör sig). .tip = spetsens
            världsposition (Vector3, uppdateras varje bildruta). Spåret (ett band efter spetsen)
            sköts automatiskt i världsrymden.  2 dc (klinga + spår).
            ex: var b = HR.fx.blade({color:0x59e0ff}); hand.add(b.object); b.extend();
     beam({color, width}) -> { object, set(a, b), setPower(k), dispose }   brusande stråle mellan två
            punkter i FÖRÄLDERNS lokala koordinater (gruv-/dragstråle).  1 dc
            ex: var bm = HR.fx.beam({color:0x8fe3a2, width:0.12}); grp.add(bm.object); bm.set(p0, p1);
     sparks(position, {count, color, speed, life, loop}) -> effekt   gnistskur från en punkt; tar bort
            sig själv efter life s om inte loop:true.  1 dc     ex: grp.add(HR.fx.sparks(new THREE.Vector3(1,1,0)).object)
     steamVent({height, color, rate}) -> effekt   ångpuffar uppåt (+Y) från origo.  1 dc
     dustMotes(box, {count, color}) -> effekt   svävande dammkorn i en låda. box = [minx,miny,minz,maxx,maxy,maxz]
            eller THREE.Box3 (lokala koordinater).  1 dc
     rain(box, {count, color, speed, wind:[x,z]}) / snow(box, {count})  -> effekt   nederbörd i en volym
            30x18x30 m som följer kameran, klippt till box (null = ingen gräns).  1 dc
     engineGlow({color, size}) -> { object, setThrottle(0..1), dispose }   motorflamma längs objektets +Z
            från origo (munstycksradie = size) + glödsprite.  2 dc
     shieldBubble(radius, {color}) -> { object, hit(dir), dispose }   hexmönstrad sköld; hit(dir) ger en
            ringvåg från riktningen dir (lokal vektor från centrum mot träffen).  1 dc
     tractorCone(height, radius, {color}) -> effekt   ljuskon med spetsen i origo som vidgas nedåt till
            radius vid y = -height, med drivande korn.  2 dc
     portalRing(radius, {color}) -> effekt   energiring (i XY-planet) med virvlande yta.  2 dc
     glow({color, size, opacity}) -> THREE.Sprite   mjuk additiv ljusgloria (lampor, lyktor).  1 dc
     skyDome({top, horizon, ground, sunDir, sunColor, sunSize, stars, clouds, radius})
            -> { object, set(opts), dispose }   himmelskupa för isolerade platser. Följer kameran
            (rotationen följer din grupp, så gruppens +Y är upp), ritar gradient, solskiva + glöd,
            moln (clouds 0..1) och stjärnor mot zenit (stars 0..1).
            DJUP: ogenomskinlig, depthTest + depthWrite PÅ, renderOrder −900, BackSide. Motorns
            rymdhimmel (renderOrder −1000, utan djup) ritas först och täcks helt; rymdens stjärnor
            (60 000 enh. bort, djuptestade) hamnar bakom kupans djup och syns inte. Allt i din plats
            måste ligga INNANFÖR radius (std 5000 m). Kameran ska ha far > radius (motorn: 150 000).
            1 dc.  ex: group.add(HR.fx.skyDome({top:0x1b2a55, horizon:0xff9a5c, sunDir:[0.3,0.2,-1], stars:0.4}).object)
     setFog(color, near, far) / clearFog()   se DIMMA ovan.   HR.fx.envMap = delad CubeTexture.

   ============================== GEOMETRI  HR.fx.geo ==============================
     merge(list) -> BufferGeometry     list = [{ geometry, matrix?, position?:[x,y,z], rotation?:[x,y,z],
            scale?:[x,y,z]|n, color?, uv?:[su,sv,ou,ov] }, ...]. Slår ihop position/normal/uv (och
            vertexfärg om någon post har color eller geometrin har 'color') till EN indexerad geometri.
            Källgeometrierna lämnas orörda.  Använd material.vertexColors = true (på en .clone()) för färgerna.
            ex: var g = HR.fx.geo.merge([{geometry:HR.fx.geo.box(1,1,1), position:[0,.5,0]}, {geometry:HR.fx.geo.box(1,1,1), position:[2,.5,0], color:0xff0000}]);
     box(w, h, d, {uvScale}) -> BoxGeometry med UV i meter (uvScale std 1), centrerad som vanligt.
     plane(w, d, {uvScale, vertical}) -> plan med UV i meter med början i ett hörn. Std liggande golv
            (normal +Y, centrerat, U längs +X, V längs −Z); vertical:true = stående vägg (normal +Z).
     roomShell({w, h, d, doors, thickness, origin, floor, ceiling}) -> shell
            Ett rum med INNERMÅTT w (X) x h (Y) x d (Z), centrerat i XZ kring origin (std [0,0,0]),
            golvyta på y = origin.y. Väggar: 'n' ligger vid z = −d/2, 's' vid z = +d/2, 'e' vid
            x = +w/2, 'w' vid x = −w/2. Väggarna byggs UTÅT med thickness (std 0,2).
            doors: [{ wall:'n'|'s'|'e'|'w', x, w, h }]  x = dörrmittens läge längs väggen räknat från
            väggens mitt (för n/s längs +X, för e/w längs +Z), w bredd (std 1,2), h höjd (std 2,1).
            shell = { floor, ceiling, walls, trim   (BufferGeometry, UV i meter; trim = dörrkarmar + golvlist),
                      colliders      [[minx,miny,minz,maxx,maxy,maxz], ...] väggbitar + överstycken, i
                                     platsens koordinater (origin inräknat) — lägg rakt i place.colliders,
                      floorCollider, ceilingCollider   samma format (golvplatta 0,2 tjock under y),
                      doors          [{ wall, position:Vector3 (golvnivå, mitt i öppningen), w, h, normal:Vector3 (utåt) }],
                      mesh(mats)     -> THREE.Group med upp till 4 Mesh; mats = { floor, walls, ceiling, trim } }
            ex: var sh = HR.fx.geo.roomShell({w:6,h:2.8,d:8, doors:[{wall:'n',x:0,w:1.2,h:2.1}]});
                group.add(sh.mesh({floor:HR.fx.mat.floorGrate(), walls:HR.fx.mat.panel(), ceiling:HR.fx.mat.metal(), trim:HR.fx.mat.metal({brushed:true})}));
                place.colliders = place.colliders.concat(sh.colliders);
     label(text, {size, color, bg, border, align, sprite, font, weight}) -> THREE.Mesh (eller Sprite om sprite:true)
            Skylt med text (svenska tecken går bra, \n = ny rad). size = radhöjd i meter (std 0,25).
            Planet är centrerat, vänt mot +Z, egenlysande (läsbart i mörker; ljusa färger blommar).
            bg = bakgrundsfärg (CSS) eller utelämnad = genomskinlig. Textur och material cachas per text+stil.
            ex: var s = HR.fx.geo.label('LUFTSLUSS 2', {size:0.18, color:'#ffb347', bg:'#0b101b', border:true});
     billboardSprite(drawFn, {w, h, size, additive}) -> THREE.Sprite   drawFn(ctx, w, h) ritar en gång
            på en canvas (std 128x128); size = höjd i meter.
   ================================================================================== */
(function () {
  'use strict';
  var HR = window.HR, THREE = HR.THREE, U = HR.util;
  var LOW = !!HR.lowPower;
  var S0 = LOW ? 256 : 512;           // texturstorlek för kaklade material
  var S = S0, K = S / 512;            // aktuell målarstorlek och pixelskala (asfalt målas alltid i 512)
  var uTime = { value: 0 };           // delad tid för alla shaders
  var uPx = { value: 800 };           // ritbuffertens höjd i px (punktstorlekar)
  var fx = HR.fx = { mat: {}, geo: {}, screens: {}, texSize: S0 };
  var effects = [], screens = [], frameNo = 0;
  var TAU = Math.PI * 2;

  // ------------------------------------------------------------------ små hjälpare
  var _c = new THREE.Color();
  function hex(c, def) {
    if (c == null) c = def;
    if (typeof c === 'number') return c;
    if (c && c.isColor) return c.getHex();
    if (Array.isArray(c)) return _c.setRGB(c[0], c[1], c[2]).getHex();
    try { return _c.set(c).getHex(); } catch (e) { return def; }
  }
  function col(c, def) { return new THREE.Color(hex(c, def)); }
  function css(c, def) { return '#' + ('000000' + hex(c, def).toString(16)).slice(-6); }
  function vec3(v, def) { if (!v) v = def; return v.isVector3 ? v.clone() : new THREE.Vector3(v[0], v[1], v[2]); }
  function cv(w, h, rf) { var c = document.createElement('canvas'); c.width = w; c.height = h || w; return rf ? c.getContext('2d', { willReadFrequently: true }) : c.getContext('2d'); }
  function G(v, a) { v = Math.round(v); return a == null ? 'rgb(' + v + ',' + v + ',' + v + ')' : 'rgba(' + v + ',' + v + ',' + v + ',' + a + ')'; }
  function sstep(a, b, x) { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }
  function pot(n) { var p = 16; while (p < n) p *= 2; return p; }
  var cache = {};
  function cached(key, make) { return cache[key] || (cache[key] = make()); }
  function reg(e) { effects.push(e); return e; }
  function unreg(e) { var i = effects.indexOf(e); if (i >= 0) effects.splice(i, 1); }
  function detach(o) { if (o && o.parent) o.parent.remove(o); }

  // ------------------------------------------------------------------ brusfält (kakelbara)
  var fields = {};
  function field(name) {
    var fkey = name + ':' + S; if (fields[fkey]) return fields[fkey];
    var def = { lo: [3, 5, 11], lo2: [2, 4, 23], mid: [12, 4, 37], hi: [48, 2, 53] }[name];
    var freq = def[0], oct = def[1], r = U.rng(def[2] * 7919), out = new Float32Array(S * S), amp = 1, tot = 0;
    for (var o = 0; o < oct; o++) {
      var f = freq << o; if (f > S / 2) break;
      var lat = new Float32Array(f * f), i; for (i = 0; i < lat.length; i++) lat[i] = r();
      var cell = S / f;
      for (var y = 0; y < S; y++) {
        var fy = y / cell, y0 = fy | 0, ty = fy - y0, y1 = (y0 + 1) % f; ty = ty * ty * (3 - 2 * ty);
        for (var x = 0; x < S; x++) {
          var fx_ = x / cell, x0 = fx_ | 0, tx = fx_ - x0, x1 = (x0 + 1) % f; tx = tx * tx * (3 - 2 * tx);
          var a = lat[y0 * f + x0], b = lat[y0 * f + x1], c = lat[y1 * f + x0], d = lat[y1 * f + x1];
          out[y * S + x] += (a + (b - a) * tx + (c + (d - c) * tx - a - (b - a) * tx) * ty) * amp;
        }
      }
      tot += amp; amp *= 0.5;
    }
    for (i = 0; i < out.length; i++) out[i] /= tot;
    return (fields[fkey] = out);
  }
  // lägg ett fält på en canvas: d += (f-0.5)*amp ; shift flyttar fältet så att lager inte korrelerar
  function addField(ctx, name, amp, shift) {
    var f = field(name), im = ctx.getImageData(0, 0, S, S), d = im.data, n = S * S, sh = (shift || 0) % n;
    for (var i = 0; i < n; i++) { var v = (f[(i + sh) % n] - 0.5) * amp, j = i * 4; d[j] += v; d[j + 1] += v; d[j + 2] += v; }
    ctx.putImageData(im, 0, 0);
  }
  function addWhite(ctx, amp, seed) {
    var r = U.rng(seed || 5), im = ctx.getImageData(0, 0, S, S), d = im.data, n = S * S;
    for (var i = 0; i < n; i++) { var v = (r() - 0.5) * amp, j = i * 4; d[j] += v; d[j + 1] += v; d[j + 2] += v; }
    ctx.putImageData(im, 0, 0);
  }
  function pixels(ctx, fn) { var im = ctx.getImageData(0, 0, S, S); fn(im.data); ctx.putImageData(im, 0, 0); }
  // rita något som kan sticka ut över kanten så att det kaklar (x,y,r i px)
  function wrap(ctx, x, y, r, fn) {
    for (var oy = -1; oy <= 1; oy++) for (var ox = -1; ox <= 1; ox++) {
      var X = x + ox * S, Y = y + oy * S;
      if (X + r < 0 || X - r > S || Y + r < 0 || Y - r > S) continue;
      fn(X, Y);
    }
  }
  function dot(ctx, x, y, r, style) { ctx.fillStyle = style; wrap(ctx, x, y, r, function (X, Y) { ctx.beginPath(); ctx.arc(X, Y, r, 0, TAU); ctx.fill(); }); }
  // slingrande spricka; ritas i flera canvasar samtidigt
  function crack(ctxs, styles, widths, r, x, y, len, wob) {
    var a = r() * TAU, pts = [[x, y]], i, k;
    for (i = 0; i < len; i++) { a += (r() - 0.5) * wob; x += Math.cos(a) * 6 * K; y += Math.sin(a) * 6 * K; pts.push([x, y]); }
    for (k = 0; k < ctxs.length; k++) {
      var c = ctxs[k]; c.strokeStyle = styles[k]; c.lineWidth = widths[k] * K; c.lineJoin = 'round';
      for (var oy = -1; oy <= 1; oy++) for (var ox = -1; ox <= 1; ox++) {
        c.beginPath(); for (i = 0; i < pts.length; i++) { if (i) c.lineTo(pts[i][0] + ox * S, pts[i][1] + oy * S); else c.moveTo(pts[i][0] + ox * S, pts[i][1] + oy * S); } c.stroke();
      }
    }
    return pts;
  }
  // höjdkarta -> normalkarta (Sobel, kaklande)
  function normalFromHeight(hctx, strength) {
    var src = hctx.getImageData(0, 0, S, S).data, out = cv(S), im = out.createImageData(S, S), d = im.data, k = strength / 255;
    for (var y = 0; y < S; y++) {
      var ym = ((y + S - 1) % S) * S, y0 = y * S, yp = ((y + 1) % S) * S;
      for (var x = 0; x < S; x++) {
        var xm = (x + S - 1) % S, xp = (x + 1) % S;
        var tl = src[(ym + xm) * 4], t = src[(ym + x) * 4], tr = src[(ym + xp) * 4], l = src[(y0 + xm) * 4], r = src[(y0 + xp) * 4],
            bl = src[(yp + xm) * 4], b = src[(yp + x) * 4], br = src[(yp + xp) * 4];
        var dx = (tr + 2 * r + br) - (tl + 2 * l + bl), dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
        var nx = -dx * k, ny = dy * k, inv = 1 / Math.sqrt(nx * nx + ny * ny + 1), j = (y0 + x) * 4;
        d[j] = (nx * inv * 0.5 + 0.5) * 255; d[j + 1] = (ny * inv * 0.5 + 0.5) * 255; d[j + 2] = (inv * 0.5 + 0.5) * 255; d[j + 3] = 255;
      }
    }
    out.putImageData(im, 0, 0); return out;
  }
  function tex(canvas, rep, clamp) {
    var t = new THREE.CanvasTexture(canvas);
    if (!clamp) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rep, rep); t.anisotropy = LOW ? 2 : 4; return t;
  }

  // ------------------------------------------------------------------ miljökarta (delad)
  function buildEnv() {
    var faces = [];
    for (var i = 0; i < 6; i++) {            // px nx py ny pz nz
      var c = cv(64), g;
      if (i === 2) { g = c.createRadialGradient(32, 32, 2, 32, 32, 46); g.addColorStop(0, '#dfe8f5'); g.addColorStop(0.3, '#46526a'); g.addColorStop(1, '#1b2230'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }
      else if (i === 3) { c.fillStyle = '#090807'; c.fillRect(0, 0, 64, 64); }
      else {
        g = c.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, '#1b2230'); g.addColorStop(0.45, '#121722'); g.addColorStop(0.55, '#0c0d10'); g.addColorStop(1, '#090807');
        c.fillStyle = g; c.fillRect(0, 0, 64, 64);
        c.fillStyle = 'rgba(255,244,225,0.9)'; c.fillRect(i < 2 ? 12 : 40, 9, 9, 16);
        c.fillStyle = 'rgba(190,220,255,0.55)'; c.fillRect(i < 2 ? 34 : 6, 6, 22, 4);
        c.fillStyle = 'rgba(255,170,90,0.35)'; c.fillRect(44, 30, 10, 3);
      }
      faces.push(c.canvas);
    }
    var t = new THREE.CubeTexture(faces); t.needsUpdate = true; return t;
  }
  fx.envMap = buildEnv();

  // ------------------------------------------------------------------ texturuppsättningar
  // painter(P) ritar i P.a (färg), P.h (höjd, 128 = plan), P.r (skrovlighet, grå 0..255) och ev. P.e (glöd)
  var painters = {}, sets = {};
  function texSet(kind, tile, nStrength, size) {
    if (sets[kind]) return sets[kind];
    S = size || S0; K = S / 512;
    var P = { a: cv(S, S, true), h: cv(S, S, true), r: cv(S, S, true), e: null, rnd: U.rng('fx-' + kind) };
    P.h.fillStyle = G(128); P.h.fillRect(0, 0, S, S);
    painters[kind.split(':')[0]](P, kind);
    var rep = 1 / tile, set = { map: tex(P.a.canvas, rep), normalMap: tex(normalFromHeight(P.h, nStrength || 2).canvas, rep), roughnessMap: tex(P.r.canvas, rep), emissiveMap: P.e ? tex(P.e.canvas, rep) : null };
    S = S0; K = S / 512;
    return (sets[kind] = set);
  }
  function fill(P, a, r, h) { P.a.fillStyle = typeof a === 'number' ? G(a) : a; P.a.fillRect(0, 0, S, S); P.r.fillStyle = G(r); P.r.fillRect(0, 0, S, S); if (h != null) { P.h.fillStyle = G(h); P.h.fillRect(0, 0, S, S); } }
  function rect(ctx, x, y, w, h, style) { ctx.fillStyle = style; ctx.fillRect(x * S, y * S, w * S, h * S); }
  function frame(ctx, x, y, w, h, style, lw) { ctx.strokeStyle = style; ctx.lineWidth = lw * K; ctx.strokeRect(x * S, y * S, w * S, h * S); }

  painters.hull = function (P) {
    var r = P.rnd, a = P.a, h = P.h, ro = P.r, i, p;
    fill(P, 200, 140);
    var plates = [];
    (function split(x, y, w, hh, d) {
      if (d > 0 && (w > 0.3 || hh > 0.3) && (d > 2 || r() < 0.8)) {
        if (w > hh * 0.9) { var c = Math.round((0.35 + r() * 0.3) * w * 16) / 16; split(x, y, c, hh, d - 1); split(x + c, y, w - c, hh, d - 1); }
        else { var c2 = Math.round((0.35 + r() * 0.3) * hh * 16) / 16; split(x, y, w, c2, d - 1); split(x, y + c2, w, hh - c2, d - 1); }
      } else plates.push([x, y, w, hh]);
    })(0, 0, 1, 1, 4);
    for (i = 0; i < plates.length; i++) { p = plates[i]; rect(a, p[0], p[1], p[2], p[3], G(186 + r() * 34)); rect(ro, p[0], p[1], p[2], p[3], G(120 + r() * 50)); rect(h, p[0], p[1], p[2], p[3], G(122 + r() * 12)); }
    // varselband + stencil på två plåtar
    var big = plates.slice().sort(function (A, B) { return B[2] * B[3] - A[2] * A[3]; });
    p = big[0]; a.save(); a.beginPath(); a.rect((p[0] + 0.02) * S, (p[1] + p[3] - 0.07) * S, (p[2] - 0.04) * S, 0.04 * S); a.clip();
    a.fillStyle = 'rgb(226,176,38)'; a.fillRect(0, 0, S, S); a.strokeStyle = 'rgb(28,28,30)'; a.lineWidth = 0.022 * S;
    for (i = -4; i < 40; i++) { a.beginPath(); a.moveTo(i * 0.05 * S, (p[1] + p[3]) * S); a.lineTo((i * 0.05 + 0.08) * S, (p[1] + p[3] - 0.12) * S); a.stroke(); }
    a.restore();
    a.fillStyle = 'rgba(40,44,50,0.85)'; a.font = '700 ' + Math.round(0.05 * S) + 'px "Chakra Petch","Trebuchet MS",sans-serif'; a.textBaseline = 'top';
    a.fillText('LYS-07', (p[0] + 0.03) * S, (p[1] + 0.03) * S);
    p = big[1]; a.font = '600 ' + Math.round(0.028 * S) + 'px "IBM Plex Mono",monospace'; a.fillText('EJ STEG', (p[0] + 0.03) * S, (p[1] + 0.03) * S);
    a.fillStyle = 'rgba(190,50,40,0.85)'; a.beginPath(); a.moveTo((p[0] + p[2] - 0.07) * S, (p[1] + 0.07) * S); a.lineTo((p[0] + p[2] - 0.03) * S, (p[1] + 0.07) * S); a.lineTo((p[0] + p[2] - 0.05) * S, (p[1] + 0.03) * S); a.fill();
    // skav och rinningar
    for (i = 0; i < 90; i++) {
      var x = r() * S, y = r() * S, l = (10 + r() * 60) * K, dark = r() < 0.55;
      a.strokeStyle = dark ? G(60, 0.05 + r() * 0.12) : G(245, 0.08 + r() * 0.15); a.lineWidth = (0.6 + r() * 2.2) * K;
      var ang = r() < 0.5 ? (r() - 0.5) * 0.5 : Math.PI / 2 + (r() - 0.5) * 0.2;
      a.beginPath(); a.moveTo(x, y); a.lineTo(x + Math.cos(ang) * l, y + Math.sin(ang) * l); a.stroke();
      if (!dark) { ro.strokeStyle = G(70, 0.5); ro.lineWidth = a.lineWidth; ro.beginPath(); ro.moveTo(x, y); ro.lineTo(x + Math.cos(ang) * l, y + Math.sin(ang) * l); ro.stroke(); }
    }
    for (i = 0; i < plates.length; i++) {
      p = plates[i];
      var g = a.createLinearGradient(0, p[1] * S, 0, (p[1] + Math.min(p[3], 0.16)) * S); g.addColorStop(0, G(30, 0.22)); g.addColorStop(1, G(30, 0));
      a.fillStyle = g; a.fillRect(p[0] * S, p[1] * S, p[2] * S, Math.min(p[3], 0.16) * S);
      frame(h, p[0], p[1], p[2], p[3], G(30), 5); frame(a, p[0], p[1], p[2], p[3], G(48), 2.4); frame(ro, p[0], p[1], p[2], p[3], G(235), 4);
      a.strokeStyle = G(245, 0.35); a.lineWidth = K; a.strokeRect(p[0] * S + 2.5 * K, p[1] * S + 2.5 * K, p[2] * S, p[3] * S);
      var nx = Math.max(2, Math.round(p[2] / 0.045)), ny = Math.max(2, Math.round(p[3] / 0.045)), q, e;
      for (q = 0; q < nx; q++) for (e = 0; e < 2; e++) rivet(P, (p[0] + (q + 0.5) / nx * p[2]) * S, (p[1] + (e ? p[3] - 0.014 : 0.014)) * S);
      for (q = 1; q < ny - 1; q++) for (e = 0; e < 2; e++) rivet(P, (p[0] + (e ? p[2] - 0.014 : 0.014)) * S, (p[1] + (q + 0.5) / ny * p[3]) * S);
    }
    addField(a, 'lo', 26, 0); addField(a, 'mid', 14, 999); addWhite(a, 7, 3); addField(ro, 'mid', 50, 4242); addField(h, 'hi', 6, 77);
  };
  function rivet(P, x, y) {
    var rr = 2.3 * K;
    P.h.fillStyle = G(215); P.h.beginPath(); P.h.arc(x, y, rr, 0, TAU); P.h.fill();
    P.a.fillStyle = G(70, 0.55); P.a.beginPath(); P.a.arc(x + 0.6 * K, y + 0.8 * K, rr * 1.15, 0, TAU); P.a.fill();
    P.a.fillStyle = G(226, 0.9); P.a.beginPath(); P.a.arc(x, y, rr * 0.8, 0, TAU); P.a.fill();
  }

  painters.panel = function (P, kind) {
    var r = P.rnd, a = P.a, h = P.h, ro = P.r, i, j, grime = kind.indexOf(':g') > 0;
    fill(P, 186, 150);
    // två kolumner (1 m), undre fält 0..0.9 m, list, övre fält
    var rows = [[0.0, 0.5], [0.56, 0.44]];     // canvas-y (0 = tak), rutan är 2 m hög
    rect(a, 0, 0.5, 1, 0.06, G(64)); rect(ro, 0, 0.5, 1, 0.06, G(90)); rect(h, 0, 0.5, 1, 0.06, G(96));
    rect(a, 0, 0.523, 1, 0.012, G(120)); rect(h, 0, 0.5, 1, 0.006, G(60)); rect(h, 0, 0.554, 1, 0.006, G(60));
    for (i = 0; i < 20; i++) rect(a, i / 20 + 0.02, 0.542, 0.004, 0.01, G(150));
    for (j = 0; j < 2; j++) for (i = 0; i < 2; i++) {
      var x = i * 0.5 + 0.012, y = rows[j][0] + 0.012, w = 0.5 - 0.024, hh = rows[j][1] - 0.024, sh = 178 + r() * 22;
      rect(a, x, y, w, hh, G(sh)); rect(h, x, y, w, hh, G(150)); rect(ro, x, y, w, hh, G(130 + r() * 30));
      frame(h, x, y, w, hh, G(40), 5); frame(a, x, y, w, hh, G(58), 2.2); frame(ro, x, y, w, hh, G(230), 4);
      a.strokeStyle = G(250, 0.4); a.lineWidth = K; a.strokeRect(x * S + 2.4 * K, y * S + 2.4 * K, w * S, hh * S);
      // infälld inre ram
      frame(h, x + 0.03, y + 0.03, w - 0.06, hh - 0.06, G(110), 3); frame(a, x + 0.03, y + 0.03, w - 0.06, hh - 0.06, G(120, 0.55), 1.4);
      var cx = [x + 0.016, x + w - 0.016], cy = [y + 0.016, y + hh - 0.016];
      for (var q = 0; q < 4; q++) { var px = cx[q & 1] * S, py = cy[q >> 1] * S; h.fillStyle = G(60); h.beginPath(); h.arc(px, py, 3 * K, 0, TAU); h.fill(); a.fillStyle = G(70); a.beginPath(); a.arc(px, py, 2.6 * K, 0, TAU); a.fill(); a.fillStyle = G(210); a.fillRect(px - 2 * K, py - 0.4 * K, 4 * K, 0.9 * K); }
    }
    // ventilationsgaller i nedre vänstra fältet
    var vx = 0.09, vy = 0.82, vw = 0.32, vh = 0.11;
    rect(a, vx, vy, vw, vh, G(40)); rect(h, vx, vy, vw, vh, G(50)); rect(ro, vx, vy, vw, vh, G(200));
    for (i = 0; i < 7; i++) { var sy = vy + 0.008 + i * (vh - 0.008) / 7; rect(a, vx + 0.008, sy, vw - 0.016, 0.007, G(150)); rect(a, vx + 0.008, sy + 0.007, vw - 0.016, 0.003, G(16)); rect(h, vx + 0.008, sy, vw - 0.016, 0.008, G(170)); rect(ro, vx + 0.008, sy, vw - 0.016, 0.008, G(110)); }
    frame(a, vx, vy, vw, vh, G(90), 2); frame(h, vx, vy, vw, vh, G(180), 3);
    // märkskylt + liten lucka i övre högra fältet
    rect(a, 0.56, 0.1, 0.12, 0.035, G(52)); a.fillStyle = G(215); a.font = '600 ' + Math.round(0.02 * S) + 'px "IBM Plex Mono",monospace'; a.textBaseline = 'middle'; a.fillText('SEKT. B-4', 0.565 * S, 0.118 * S);
    rect(a, 0.8, 0.3, 0.12, 0.12, G(168)); frame(a, 0.8, 0.3, 0.12, 0.12, G(70), 1.6); frame(h, 0.8, 0.3, 0.12, 0.12, G(60), 3); rect(a, 0.9, 0.35, 0.008, 0.02, G(40));
    rect(a, 0.56, 0.6, 0.03, 0.006, 'rgb(205,120,40)'); rect(a, 0.56, 0.612, 0.05, 0.004, G(90));
    if (grime) {
      for (i = 0; i < 46; i++) {
        var gx = r() * S, top = r() < 0.5 ? 0.56 * S : (r() < 0.5 ? 0 : 0.93 * S), len = (0.05 + r() * 0.3) * S, gw = (2 + r() * 9) * K;
        var g = a.createLinearGradient(0, top, 0, top + len); g.addColorStop(0, 'rgba(52,40,26,' + (0.1 + r() * 0.22) + ')'); g.addColorStop(1, 'rgba(52,40,26,0)');
        a.fillStyle = g; a.fillRect(gx, top, gw, len);
      }
      var g2 = a.createLinearGradient(0, 0.8 * S, 0, S); g2.addColorStop(0, 'rgba(40,32,22,0)'); g2.addColorStop(1, 'rgba(40,32,22,0.42)'); a.fillStyle = g2; a.fillRect(0, 0.8 * S, S, 0.2 * S);
      addField(a, 'lo2', 40, 0); addField(ro, 'lo', 60, 0);
    }
    addField(a, 'lo', 14, 3111); addField(a, 'mid', 9, 0); addWhite(a, 5, 9); addField(ro, 'mid', 30, 555); addField(h, 'hi', 5, 0);
  };

  painters.grate = function (P) {
    var a = P.a, h = P.h, ro = P.r, i, r = P.rnd;
    fill(P, 10, 235, 0);
    function bar(x, y, w, hh, vert) {
      rect(a, x, y, w, hh, G(150)); rect(h, x, y, w, hh, G(225)); rect(ro, x, y, w, hh, G(105));
      if (vert) { rect(a, x, y, w * 0.28, hh, G(205)); rect(a, x + w * 0.78, y, w * 0.22, hh, G(84)); }
      else { rect(a, x, y, w, hh * 0.28, G(205)); rect(a, x, y + hh * 0.78, w, hh * 0.22, G(84)); }
    }
    for (i = 0; i < 16; i++) bar(i / 16 + 0.012, 0, 0.024, 1, true);
    for (i = 0; i < 4; i++) bar(0, i / 4 + 0.105, 1, 0.04, false);
    bar(0, 0, 1, 0.024, false); bar(0, 0.976, 1, 0.024, false); bar(0, 0, 0.02, 1, true); bar(0.98, 0, 0.02, 1, true);
    for (i = 0; i < 4; i++) { dot(a, 0.5 * S, (i / 4 + 0.125) * S, 3 * K, G(60)); dot(h, 0.5 * S, (i / 4 + 0.125) * S, 3 * K, G(120)); }
    for (i = 0; i < 40; i++) { a.strokeStyle = G(r() < 0.5 ? 235 : 40, 0.12 + r() * 0.2); a.lineWidth = K; var x = r() * S, y = r() * S; a.beginPath(); a.moveTo(x, y); a.lineTo(x + (r() - 0.5) * 50 * K, y + (r() - 0.5) * 50 * K); a.stroke(); }
    pixels(a, function (d) { var f = field('mid'); for (var k = 0; k < S * S; k++) if (d[k * 4] > 40) { var v = (f[k] - 0.5) * 34; d[k * 4] += v; d[k * 4 + 1] += v; d[k * 4 + 2] += v; } });
    addField(ro, 'mid', 40, 100);
  };

  painters.deck = function (P) {
    var a = P.a, h = P.h, ro = P.r, r = P.rnd, i, j, n = 8;
    fill(P, 150, 214, 104);
    for (j = 0; j < n; j++) for (i = 0; i < n; i++) {
      var x = (i + 0.5 + (j & 1) * 0.5) / n * S, y = (j + 0.5) / n * S, rr = 0.036 * S;
      wrap(h, x, y, rr, function (X, Y) { var g = h.createRadialGradient(X, Y, rr * 0.5, X, Y, rr); g.addColorStop(0, G(215)); g.addColorStop(1, G(104)); h.fillStyle = g; h.beginPath(); h.arc(X, Y, rr, 0, TAU); h.fill(); });
      dot(a, x, y, rr, G(172)); dot(a, x + K, y + 1.5 * K, rr * 0.78, G(160)); dot(ro, x, y, rr * 0.8, G(170));
    }
    for (i = 0; i < 50; i++) { a.strokeStyle = G(r() < 0.6 ? 215 : 90, 0.08 + r() * 0.14); a.lineWidth = (1 + r() * 3) * K; var x2 = r() * S, y2 = r() * S, an = r() * TAU, l = (10 + r() * 50) * K; a.beginPath(); a.moveTo(x2, y2); a.lineTo(x2 + Math.cos(an) * l, y2 + Math.sin(an) * l); a.stroke(); }
    addField(a, 'lo', 40, 0); addField(a, 'mid', 16, 31); addWhite(a, 12, 4); addWhite(h, 10, 8); addField(ro, 'lo', 40, 77);
  };

  painters.metal = function (P, kind) {
    var a = P.a, h = P.h, ro = P.r, r = P.rnd, i;
    if (kind.indexOf(':b') > 0) {
      fill(P, 176, 96);
      for (i = 0; i < S; i++) { var v = r(); a.fillStyle = G(v < 0.5 ? 60 : 250, 0.05 + r() * 0.13); a.fillRect(0, i, S, 1); h.fillStyle = G(128 + (v - 0.5) * 60); h.fillRect(0, i, S, 1); ro.fillStyle = G(70 + v * 70); ro.fillRect(0, i, S, 1); }
      for (i = 0; i < 260; i++) { var y = r() * S, x = r() * S, l = (30 + r() * 200) * K, st = G(r() < 0.5 ? 255 : 40, 0.05 + r() * 0.12); a.fillStyle = st; a.fillRect(x, y, l, K); a.fillRect(x - S, y, l, K); }
      addField(a, 'lo', 16, 0);
    } else {
      fill(P, 170, 110);
      addField(a, 'lo', 30, 0); addField(a, 'mid', 14, 500); addWhite(a, 8, 2); addField(h, 'mid', 26, 0); addField(h, 'hi', 14, 0); addField(ro, 'mid', 70, 900); addField(ro, 'lo', 40, 0);
      for (i = 0; i < 70; i++) { a.strokeStyle = G(r() < 0.6 ? 245 : 50, 0.08 + r() * 0.16); a.lineWidth = (0.5 + r()) * K; var x2 = r() * S, y2 = r() * S, an = r() * TAU, l2 = (8 + r() * 60) * K; a.beginPath(); a.moveTo(x2, y2); a.lineTo(x2 + Math.cos(an) * l2, y2 + Math.sin(an) * l2); a.stroke(); }
    }
  };
  painters.plastic = function (P) {
    fill(P, 200, 132);
    addWhite(P.a, 6, 6); addField(P.a, 'lo', 10, 0); addField(P.h, 'hi', 70, 0); addWhite(P.h, 26, 12); addField(P.r, 'lo', 40, 0); addField(P.r, 'hi', 30, 0);
  };
  painters.fabric = function (P) {
    var n = 32, f = field('mid');
    fill(P, 160, 240);
    var ha = P.h.getImageData(0, 0, S, S), hd = ha.data;
    pixels(P.a, function (d) {
      for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
        var u = x * n / S, v = y * n / S, iu = u | 0, iv = v | 0, fu = u - iu, fv = v - iv, over = (iu + iv) & 1;
        var prof = over ? Math.sin(fu * Math.PI) * (0.6 + 0.4 * Math.sin(fv * Math.PI)) : Math.sin(fv * Math.PI) * (0.6 + 0.4 * Math.sin(fu * Math.PI));
        var k = (y * S + x), c = 104 + prof * 88 + (over ? 8 : -8) + (f[k] - 0.5) * 30, j = k * 4;
        d[j] = d[j + 1] = d[j + 2] = c; hd[j] = hd[j + 1] = hd[j + 2] = 60 + prof * 180;
      }
    });
    P.h.putImageData(ha, 0, 0); addWhite(P.a, 14, 21);
  };

  painters.asphalt = function (P, kind) {
    var a = P.a, h = P.h, ro = P.r, r = P.rnd, i, wet = kind.indexOf(':w') > 0;
    fill(P, 50, 226);
    addWhite(a, 30, 1); addField(a, 'mid', 20, 0); addField(a, 'lo', 22, 6000); addWhite(h, 70, 2); addField(h, 'hi', 40, 0);
    for (i = 0; i < 2600 * K * K; i++) {       // sten i ytan
      var x = r() * S, y = r() * S, rr = (0.6 + r() * r() * 1.9) * K, v = 54 + r() * 92;
      dot(a, x, y, rr, G(v, 0.85)); dot(h, x, y, rr, G(150 + r() * 80)); if (r() < 0.25) dot(ro, x, y, rr, G(150));
    }
    // lagningar: mörkare, slätare rutor med tjärkant
    var patches = [[0.08, 0.55, 0.3, 0.22], [0.6, 0.1, 0.24, 0.3]];
    for (i = 0; i < patches.length; i++) {
      var p = patches[i];
      rect(a, p[0], p[1], p[2], p[3], G(22, 0.62)); rect(ro, p[0], p[1], p[2], p[3], G(168, 0.85)); rect(h, p[0], p[1], p[2], p[3], G(140, 0.6));
      a.strokeStyle = G(8, 0.9); a.lineWidth = 4 * K; a.lineJoin = 'round'; a.beginPath();
      var pts = [[p[0], p[1]], [p[0] + p[2], p[1]], [p[0] + p[2], p[1] + p[3]], [p[0], p[1] + p[3]], [p[0], p[1]]];
      for (var e = 0; e < 4; e++) for (var s2 = 0; s2 <= 8; s2++) { var px = (pts[e][0] + (pts[e + 1][0] - pts[e][0]) * s2 / 8) * S + (r() - 0.5) * 4 * K, py = (pts[e][1] + (pts[e + 1][1] - pts[e][1]) * s2 / 8) * S + (r() - 0.5) * 4 * K; if (e + s2) a.lineTo(px, py); else a.moveTo(px, py); }
      a.stroke(); ro.strokeStyle = G(60); ro.lineWidth = 4 * K; ro.strokeRect(p[0] * S, p[1] * S, p[2] * S, p[3] * S);
    }
    for (i = 0; i < 7; i++) {                   // sprickor med grenar
      var pts2 = crack([a, h, ro], [G(6, 0.95), G(10), G(250)], [1.7 + r() * 1.6, 3.4, 2.5], r, r() * S, r() * S, 26 + r() * 40, 0.9);
      if (r() < 0.8) { var b = pts2[(pts2.length * (0.3 + r() * 0.4)) | 0]; crack([a, h], [G(6, 0.9), G(20)], [1.2, 2.4], r, b[0], b[1], 10 + r() * 18, 1.1); }
    }
    for (i = 0; i < 6; i++) {                   // oljefläckar
      var ox = r() * S, oy = r() * S, orr = (16 + r() * 34) * K;
      wrap(a, ox, oy, orr, function (X, Y) { var g = a.createRadialGradient(X, Y, 0, X, Y, orr); g.addColorStop(0, G(4, 0.62)); g.addColorStop(0.6, G(4, 0.3)); g.addColorStop(1, G(4, 0)); a.fillStyle = g; a.beginPath(); a.arc(X, Y, orr, 0, TAU); a.fill(); });
      wrap(ro, ox, oy, orr, function (X, Y) { var g = ro.createRadialGradient(X, Y, 0, X, Y, orr); g.addColorStop(0, G(70, 0.9)); g.addColorStop(1, G(70, 0)); ro.fillStyle = g; ro.beginPath(); ro.arc(X, Y, orr, 0, TAU); ro.fill(); });
    }
    addField(ro, 'mid', 30, 0);
    if (wet) {
      var f = field('lo2'), f2 = field('mid'), hd = h.getImageData(0, 0, S, S), rd = ro.getImageData(0, 0, S, S);
      pixels(a, function (d) {
        for (var k = 0; k < S * S; k++) {
          var m = sstep(0.5, 0.58, f[k] + (f2[k] - 0.5) * 0.12), j = k * 4, dk = 0.78 - 0.4 * m;
          d[j] *= dk; d[j + 1] *= dk; d[j + 2] *= dk * 1.04;
          rd.data[j] = rd.data[j + 1] = rd.data[j + 2] = rd.data[j] * 0.62 * (1 - m) + 8 * m;
          hd.data[j] = hd.data[j + 1] = hd.data[j + 2] = hd.data[j] * (1 - m) + 96 * m;
        }
      });
      h.putImageData(hd, 0, 0); ro.putImageData(rd, 0, 0);
    }
  };

  painters.concrete = function (P) {
    var a = P.a, h = P.h, ro = P.r, r = P.rnd, i, j;
    fill(P, 158, 216);
    addField(a, 'lo', 44, 0); addField(a, 'mid', 22, 1234); addWhite(a, 12, 5); addField(h, 'mid', 20, 0); addWhite(h, 22, 6);
    for (i = 0; i < 700 * K * K; i++) { var x = r() * S, y = r() * S, rr = (0.6 + r() * 1.6) * K; dot(a, x, y, rr, G(70, 0.7)); dot(h, x, y, rr * 1.2, G(40)); }
    for (i = 0; i < 2; i++) {
      rect(a, i * 0.5 - 0.003, 0, 0.006, 1, G(86, 0.75)); rect(h, i * 0.5 - 0.004, 0, 0.008, 1, G(70)); rect(a, 0, i * 0.5 - 0.003, 1, 0.006, G(86, 0.75)); rect(h, 0, i * 0.5 - 0.004, 1, 0.008, G(70));
      rect(a, i * 0.5 + 0.003, 0, 0.004, 1, G(230, 0.25)); rect(a, 0, i * 0.5 + 0.003, 1, 0.004, G(230, 0.25));
    }
    for (j = 0; j < 2; j++) for (i = 0; i < 2; i++) for (var q = 0; q < 4; q++) {
      var hx = (i * 0.5 + (q & 1 ? 0.42 : 0.08)) * S, hy = (j * 0.5 + (q >> 1 ? 0.42 : 0.08)) * S;
      dot(a, hx, hy, 6 * K, G(52)); dot(a, hx - K, hy - K, 3.4 * K, G(18)); dot(h, hx, hy, 6 * K, G(30));
    }
    for (i = 0; i < 26; i++) { var gx = r() * S, top = r() * S, len = (0.08 + r() * 0.3) * S, g = a.createLinearGradient(0, top, 0, top + len); g.addColorStop(0, G(40, 0.05 + r() * 0.16)); g.addColorStop(1, G(40, 0)); a.fillStyle = g; a.fillRect(gx, top, (3 + r() * 16) * K, len); }
    for (i = 0; i < 3; i++) crack([a, h], [G(40, 0.8), G(60)], [1.1, 2.2], r, r() * S, r() * S, 20 + r() * 30, 0.7);
    addField(ro, 'lo', 40, 0);
  };

  painters.rock = function (P, kind) {
    var strata = kind.indexOf(':s') > 0, lo = field('lo'), lo2 = field('lo2'), mid = field('mid'), hi = field('hi'), r = P.rnd;
    fill(P, 128, 222);
    var hd = P.h.getImageData(0, 0, S, S), rd = P.r.getImageData(0, 0, S, S);
    pixels(P.a, function (d) {
      for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
        var k = y * S + x, j = k * 4;
        var v = lo[k] * 0.55 + mid[k] * 0.32 + hi[k] * 0.13, rg = 1 - Math.abs(2 * mid[(k + 9173) % (S * S)] - 1), hh = v * 0.6 + rg * 0.4;
        var c = 82 + hh * 100 + (hi[k] - 0.5) * 30;
        if (strata) { var s = Math.sin((y / S * 9 + lo2[k] * 2.2) * TAU), s2 = Math.sin((y / S * 31 + lo[k] * 3) * TAU); c += s * 22 + s2 * 9; hh += s * 0.1; }
        d[j] = c * 1.03; d[j + 1] = c; d[j + 2] = c * 0.96;
        hd.data[j] = hd.data[j + 1] = hd.data[j + 2] = 40 + hh * 190;
        rd.data[j] = rd.data[j + 1] = rd.data[j + 2] = 190 + hh * 50;
      }
    });
    P.h.putImageData(hd, 0, 0); P.r.putImageData(rd, 0, 0);
    for (var i = 0; i < 9; i++) crack([P.a, P.h], [G(26, 0.8), G(10)], [1.4 + r() * 1.5, 3.5], r, r() * S, r() * S, 22 + r() * 40, 0.8);
    addWhite(P.a, 12, 8);
  };

  painters.sand = function (P) {
    var lo = field('lo'), lo2 = field('lo2'), mid = field('mid');
    fill(P, 200, 236);
    var hd = P.h.getImageData(0, 0, S, S);
    pixels(P.a, function (d) {
      for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
        var k = y * S + x, j = k * 4, ph = (y / S * 22 + lo[k] * 2.6 + x / S * 2) * TAU, rp = Math.sin(ph), rp2 = Math.sin(ph * 0.5 + lo2[k] * 6);
        var c = 196 + rp * 15 + rp2 * 6 + (mid[k] - 0.5) * 18 + (lo2[k] - 0.5) * 30;
        d[j] = d[j + 1] = d[j + 2] = c; hd.data[j] = hd.data[j + 1] = hd.data[j + 2] = 128 + rp * 62 + rp2 * 20 + (mid[k] - 0.5) * 20;
      }
    });
    P.h.putImageData(hd, 0, 0); addWhite(P.a, 22, 13); addWhite(P.h, 18, 14);
    var r = P.rnd; for (var i = 0; i < 160 * K * K; i++) { var x = r() * S, y = r() * S; dot(P.a, x, y, (0.8 + r() * 1.4) * K, G(r() < 0.5 ? 110 : 245, 0.6)); dot(P.h, x, y, (1 + r() * 1.4) * K, G(210)); }
  };

  painters.ice = function (P) {
    var a = P.a, h = P.h, ro = P.r, r = P.rnd, lo = field('lo'), lo2 = field('lo2'), mid = field('mid'), i;
    fill(P, 200, 40);
    var rd = ro.getImageData(0, 0, S, S), hd = h.getImageData(0, 0, S, S);
    pixels(a, function (d) {
      for (var k = 0; k < S * S; k++) {
        var j = k * 4, frost = sstep(0.5, 0.66, lo[k] + (mid[k] - 0.5) * 0.25), deep = lo2[k];
        d[j] = 120 + deep * 60 + frost * 80; d[j + 1] = 168 + deep * 44 + frost * 50; d[j + 2] = 205 + deep * 30 + frost * 22;
        rd.data[j] = rd.data[j + 1] = rd.data[j + 2] = 26 + frost * 170 + (mid[k] - 0.5) * 20;
        hd.data[j] = hd.data[j + 1] = hd.data[j + 2] = 120 + frost * 26 + (mid[k] - 0.5) * 22 + (lo2[k] - 0.5) * 60;
      }
    });
    ro.putImageData(rd, 0, 0); h.putImageData(hd, 0, 0);
    for (i = 0; i < 12; i++) {
      var pts = crack([a, h, ro], ['rgba(240,250,255,0.75)', G(40), G(140)], [1 + r() * 1.6, 2.6, 3], r, r() * S, r() * S, 30 + r() * 50, 0.6), n = 1 + (r() * 3 | 0);
      while (n--) { var b = pts[(r() * pts.length) | 0]; crack([a, h], ['rgba(235,248,255,0.5)', G(70)], [0.8, 1.8], r, b[0], b[1], 8 + r() * 22, 1.0); }
    }
    for (i = 0; i < 200 * K * K; i++) dot(a, r() * S, r() * S, (0.6 + r() * 1.8) * K, 'rgba(255,255,255,' + (0.2 + r() * 0.5) + ')');   // luftbubblor
    addWhite(a, 6, 3);
  };

  painters.regolith = function (P) {
    var a = P.a, h = P.h, ro = P.r, r = P.rnd, i;
    fill(P, 134, 242);
    addField(a, 'lo', 38, 0); addField(a, 'mid', 20, 321); addWhite(a, 26, 7); addField(h, 'lo', 60, 0); addField(h, 'mid', 34, 0); addWhite(h, 34, 9);
    for (i = 0; i < 26; i++) {
      var x = r() * S, y = r() * S, rr = (5 + r() * r() * 44) * K;
      wrap(h, x, y, rr, function (X, Y) { var g = h.createRadialGradient(X, Y, 0, X, Y, rr); g.addColorStop(0, G(52, 0.95)); g.addColorStop(0.62, G(84, 0.9)); g.addColorStop(0.82, G(206, 0.9)); g.addColorStop(1, G(128, 0)); h.fillStyle = g; h.beginPath(); h.arc(X, Y, rr, 0, TAU); h.fill(); });
      wrap(a, x, y, rr, function (X, Y) { var g = a.createRadialGradient(X, Y, 0, X, Y, rr); g.addColorStop(0, G(70, 0.4)); g.addColorStop(0.66, G(90, 0.25)); g.addColorStop(0.84, G(228, 0.4)); g.addColorStop(1, G(160, 0)); a.fillStyle = g; a.beginPath(); a.arc(X, Y, rr, 0, TAU); a.fill(); });
    }
    for (i = 0; i < 420 * K * K; i++) { var px = r() * S, py = r() * S, pr = (0.8 + r() * r() * 3.4) * K; dot(a, px + pr * 0.5, py + pr * 0.6, pr, G(40, 0.55)); dot(a, px, py, pr, G(110 + r() * 80)); dot(h, px, py, pr, G(235)); }
  };

  // jittrat Worley-rutnät: fyller F1, F2, cellindex per pixel
  function worley(n, seed, cb) {
    var r = U.rng(seed), pts = new Float32Array(n * n * 2), i;
    for (i = 0; i < n * n; i++) { pts[i * 2] = r(); pts[i * 2 + 1] = r(); }
    for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
      var u = x / S * n, v = y / S * n, cu = u | 0, cvv = v | 0, f1 = 9, f2 = 9, id = 0, bx = 0, by = 0;
      for (var oy = -1; oy <= 1; oy++) for (var ox = -1; ox <= 1; ox++) {
        var gx = cu + ox, gy = cvv + oy, ci = ((gy + n) % n) * n + ((gx + n) % n), dx = gx + pts[ci * 2] - u, dy = gy + pts[ci * 2 + 1] - v, dd = dx * dx + dy * dy;
        if (dd < f1) { f2 = f1; f1 = dd; id = ci; bx = dx; by = dy; } else if (dd < f2) f2 = dd;
      }
      cb(y * S + x, Math.sqrt(f1), Math.sqrt(f2), id, bx, by);
    }
  }
  painters.organic = function (P) {
    var mid = field('mid'), lo = field('lo');
    fill(P, 100, 120);
    var ad = P.a.getImageData(0, 0, S, S), hd = P.h.getImageData(0, 0, S, S), rd = P.r.getImageData(0, 0, S, S), A = ad.data, H = hd.data, R = rd.data;
    worley(7, 404, function (k, f1, f2, id, bx) {
      var j = k * 4, edge = sstep(0.0, 0.16, f2 - f1), dome = Math.max(0, 1 - f1 * 1.25), rib = 0.5 + 0.5 * Math.sin(f1 * 34 + (id % 7)), tone = ((id * 37) % 11) / 11;
      var hh = edge * (0.35 + 0.65 * Math.sqrt(dome)) + rib * 0.06 * edge, n = (mid[k] - 0.5) * 0.16 + (lo[k] - 0.5) * 0.2;
      var lum = 0.16 + edge * (0.42 + 0.3 * dome + tone * 0.16) + rib * 0.07 * edge + n;
      A[j] = 255 * Math.min(1, lum * 1.12); A[j + 1] = 255 * Math.min(1, lum * 0.86 + 0.01); A[j + 2] = 255 * Math.min(1, lum * 0.62);
      H[j] = H[j + 1] = H[j + 2] = 20 + hh * 225;
      R[j] = R[j + 1] = R[j + 2] = 215 - edge * 165 + rib * 26;
      A[j + 3] = 255;
    });
    P.a.putImageData(ad, 0, 0); P.h.putImageData(hd, 0, 0); P.r.putImageData(rd, 0, 0);
  };
  painters.crystal = function (P) {
    var r = U.rng(909), tilt = new Float32Array(81 * 3), i; for (i = 0; i < tilt.length; i++) tilt[i] = r();
    fill(P, 160, 50); P.e = cv(S);
    var ad = P.a.getImageData(0, 0, S, S), hd = P.h.getImageData(0, 0, S, S), ed = P.e.createImageData(S, S), rd = P.r.getImageData(0, 0, S, S), A = ad.data, H = hd.data, E = ed.data, R = rd.data;
    worley(5, 515, function (k, f1, f2, id, bx, by) {
      var j = k * 4, t = id % 81, gx = tilt[t * 3] - 0.5, gy = tilt[t * 3 + 1] - 0.5, lv = tilt[t * 3 + 2], edge = 1 - sstep(0.0, 0.05, f2 - f1);
      var plane = 0.5 + (bx * gx + by * gy) * 1.5 + (lv - 0.5) * 0.5, c = 120 + lv * 90 + (bx * gx + by * gy) * 150;
      c = c * (1 - edge) + 250 * edge;
      A[j] = c * 0.94; A[j + 1] = c; A[j + 2] = Math.min(255, c * 1.06); A[j + 3] = 255;
      H[j] = H[j + 1] = H[j + 2] = Math.max(0, Math.min(255, plane * 255 + edge * 40));
      var glow = Math.pow(Math.max(0, 1 - f1 * 1.5), 2.2) * (0.35 + lv * 0.65) + edge * 0.55;
      E[j] = E[j + 1] = E[j + 2] = Math.min(255, 70 + glow * 200); E[j + 3] = 255;
      R[j] = R[j + 1] = R[j + 2] = 30 + lv * 50 + edge * 60;
    });
    P.a.putImageData(ad, 0, 0); P.h.putImageData(hd, 0, 0); P.e.putImageData(ed, 0, 0); P.r.putImageData(rd, 0, 0);
  };
  painters.alloy = function (P) {
    fill(P, 206, 34);
    addField(P.a, 'lo', 22, 0); addField(P.h, 'lo', 110, 0); addField(P.h, 'lo2', 80, 0); addField(P.r, 'lo2', 26, 0);
  };

  // ------------------------------------------------------------------ standardmaterial
  function std(key, kind, tile, o) {
    return cached(key, function () {
      var s = texSet(kind, tile, o.n, o.size), c = new THREE.Color(o.tint);
      var m = new THREE.MeshStandardMaterial({ color: c, map: s.map, normalMap: s.normalMap, roughnessMap: s.roughnessMap, roughness: 1, metalness: o.metal || 0, envMap: fx.envMap, envMapIntensity: o.env == null ? 0.5 : o.env });
      if (o.ns) m.normalScale.set(o.ns, o.ns);
      if (s.emissiveMap && o.glow) { m.emissiveMap = s.emissiveMap; m.emissive.copy(c).multiplyScalar(o.glow); }
      else { m.emissiveMap = s.map; m.emissive.copy(c).multiplyScalar(o.amb == null ? 0.05 : o.amb); }
      m.name = 'fx:' + key; return m;
    });
  }
  function T(o, def) { return hex(o && o.tint, def); }
  var M = fx.mat;
  M.hull = function (o) { var t = T(o, 0x98a1a8); return std('hull' + t, 'hull', 4, { tint: t, metal: 0.35, env: 0.45, n: 2.2 }); };
  M.panel = function (o) { var t = T(o, 0x98a2a9), g = o && o.grime ? 1 : 0; return std('panel' + t + g, g ? 'panel:g' : 'panel', 2, { tint: t, metal: 0.2, env: 0.35, n: 2.2 }); };
  M.floorGrate = function (o) { var t = T(o, 0x9aa3ad); return std('grate' + t, 'grate', 1, { tint: t, metal: 0.7, env: 0.7, n: 2.5, amb: 0.04 }); };
  M.deck = function (o) { var t = T(o, 0x3a4048); return std('deck' + t, 'deck', 1, { tint: t, metal: 0, env: 0.15, n: 2.4, amb: 0.08 }); };
  M.metal = function (o) { var t = T(o, 0x9aa2ab), b = o && o.brushed ? 1 : 0; return std('metal' + t + b, b ? 'metal:b' : 'metal', 1, { tint: t, metal: b ? 0.8 : 0.65, env: b ? 1.0 : 0.8, n: b ? 0.8 : 1.4 }); };
  M.plastic = function (o) { var t = T(o, 0xb8b4a8); return std('plastic' + t, 'plastic', 0.5, { tint: t, metal: 0, env: 0.25, n: 0.3 }); };
  M.fabric = function (o) { var t = T(o, 0x6b7f9a); return std('fabric' + t, 'fabric', 0.25, { tint: t, metal: 0, env: 0, n: 2.2, amb: 0.08 }); };
  M.concrete = function (o) { var t = T(o, 0xa8a49c); return std('concrete' + t, 'concrete', 3, { tint: t, metal: 0, env: 0.1, n: 1.8 }); };
  M.rock = function (o) { var t = T(o, 0xa89684), s = o && o.strata ? 1 : 0; return std('rock' + t + s, s ? 'rock:s' : 'rock', 4, { tint: t, metal: 0, env: 0.05, n: 3.2 }); };
  M.sand = function (o) { var t = T(o, 0xdcbb8c); return std('sand' + t, 'sand', 3, { tint: t, metal: 0, env: 0.05, n: 1.6 }); };
  M.ice = function (o) { var t = T(o, 0xffffff); return std('ice' + t, 'ice', 4, { tint: t, metal: 0.05, env: 1.1, n: 1.6, amb: 0.1 }); };
  M.regolith = function (o) { var t = T(o, 0xb4b0aa); return std('regolith' + t, 'regolith', 4, { tint: t, metal: 0, env: 0.03, n: 2.6 }); };
  M.alienOrganic = function (o) { var t = T(o, 0xd9c3a0); return std('organic' + t, 'organic', 2, { tint: t, metal: 0.15, env: 0.9, n: 3.0, amb: 0.07 }); };
  M.alienCrystal = function (o) { var t = T(o, 0x7fe0ff); return std('crystal' + t, 'crystal', 2, { tint: t, metal: 0.1, env: 1.3, n: 2.4, glow: 0.85 }); };
  M.alienAlloy = function (o) { var t = T(o, 0xcfd8e2); return std('alloy' + t, 'alloy', 4, { tint: t, metal: 1, env: 2.2, n: 0.5, amb: 0.1 }); };

  // ---- asfalt + målade markeringar
  var MARK_SIZE = { pad: 12, runway: 8, parking: 5, crosswalk: 4, lane: 6 };
  fx.paintMarkings = function (ctx, kind, px, o) {
    var c = css(o && o.color, 0xe9dfae), r = U.rng('mark' + kind), i;
    ctx.save(); ctx.clearRect(0, 0, px, px); ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineCap = 'butt';
    function line(x0, y0, x1, y1, w) { ctx.lineWidth = w * px; ctx.beginPath(); ctx.moveTo(x0 * px, y0 * px); ctx.lineTo(x1 * px, y1 * px); ctx.stroke(); }
    if (kind === 'pad') {
      ctx.lineWidth = 0.022 * px; ctx.beginPath(); ctx.arc(px / 2, px / 2, 0.36 * px, 0, TAU); ctx.stroke();
      ctx.lineWidth = 0.01 * px; ctx.beginPath(); ctx.arc(px / 2, px / 2, 0.15 * px, 0, TAU); ctx.stroke();
      for (i = 0; i < 4; i++) { var a = i * Math.PI / 2 + Math.PI / 4; line(0.5 + Math.cos(a) * 0.19, 0.5 + Math.sin(a) * 0.19, 0.5 + Math.cos(a) * 0.33, 0.5 + Math.sin(a) * 0.33, 0.012); }
      for (i = 0; i < 24; i++) { var a2 = i / 24 * TAU; line(0.5 + Math.cos(a2) * 0.385, 0.5 + Math.sin(a2) * 0.385, 0.5 + Math.cos(a2) * 0.405, 0.5 + Math.sin(a2) * 0.405, 0.008); }
      ctx.beginPath(); ctx.moveTo(0.5 * px, 0.385 * px); ctx.lineTo(0.56 * px, 0.47 * px); ctx.lineTo(0.44 * px, 0.47 * px); ctx.fill();   // nordpil
      ctx.fillRect(0.47 * px, 0.5 * px, 0.06 * px, 0.11 * px);
      ctx.font = '700 ' + Math.round(0.075 * px) + 'px "Chakra Petch","Trebuchet MS",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText((o && o.text) || 'PLATTA 07', 0.5 * px, 0.925 * px);
      // varselram: gul/svart i hörnen
      ctx.fillStyle = 'rgb(226,176,38)';
      var b = 0.035, L = 0.2, corners = [[b, b, L, 0.03], [b, b, 0.03, L], [1 - b - L, b, L, 0.03], [1 - b - 0.03, b, 0.03, L], [b, 1 - b - 0.03 - 0.1, 0.03, 0.1], [1 - b - 0.03, 1 - b - 0.03 - 0.1, 0.03, 0.1]];
      for (i = 0; i < corners.length; i++) {
        var q = corners[i]; ctx.save(); ctx.beginPath(); ctx.rect(q[0] * px, q[1] * px, q[2] * px, q[3] * px); ctx.clip(); ctx.fillRect(0, 0, px, px);
        ctx.strokeStyle = 'rgb(20,20,22)'; ctx.lineWidth = 0.014 * px; for (var s = -20; s < 60; s++) { ctx.beginPath(); ctx.moveTo(s * 0.036 * px, 0); ctx.lineTo(s * 0.036 * px - px, px); ctx.stroke(); }
        ctx.restore();
      }
    } else if (kind === 'runway') {
      line(0.06, 0, 0.06, 1, 0.03); line(0.94, 0, 0.94, 1, 0.03); line(0.5, 0.2, 0.5, 0.8, 0.035);
      ctx.fillStyle = 'rgb(226,176,38)'; ctx.fillRect(0.015 * px, 0, 0.012 * px, px); ctx.fillRect(0.973 * px, 0, 0.012 * px, px);
    } else if (kind === 'lane') {
      line(0.5, 0.18, 0.5, 0.68, 0.03);
    } else if (kind === 'parking') {
      line(0, 0.1, 0, 0.9, 0.05); line(1, 0.1, 1, 0.9, 0.05); line(0, 0.1, 1, 0.1, 0.022);
      ctx.font = '700 ' + Math.round(0.13 * px) + 'px "Chakra Petch","Trebuchet MS",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('P', 0.5 * px, 0.78 * px);
    } else if (kind === 'crosswalk') {
      ctx.fillRect(0.125 * px, 0.1 * px, 0.25 * px, 0.8 * px); ctx.fillRect(0.625 * px, 0.1 * px, 0.25 * px, 0.8 * px);
    }
    // slitage: nötta fläckar och skrap
    ctx.globalCompositeOperation = 'destination-out';
    for (i = 0; i < px * px / 260; i++) { ctx.fillStyle = 'rgba(0,0,0,' + (0.25 + r() * 0.6) + ')'; var w = (1 + r() * r() * 9) * px / 512; ctx.fillRect(r() * px, r() * px, w, w * (0.4 + r())); }
    for (i = 0; i < 60; i++) { ctx.strokeStyle = 'rgba(0,0,0,' + (0.2 + r() * 0.5) + ')'; ctx.lineWidth = (1 + r() * 5) * px / 512; var x = r() * px, y = r() * px, an = r() * TAU, l = (0.02 + r() * 0.12) * px; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(an) * l, y + Math.sin(an) * l); ctx.stroke(); }
    for (i = 0; i < 14; i++) { var bx = r() * px, by = r() * px, br = (0.03 + r() * 0.09) * px, g = ctx.createRadialGradient(bx, by, 0, bx, by, br); g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(bx - br, by - br, br * 2, br * 2); }
    ctx.globalCompositeOperation = 'source-over'; ctx.restore();
  };
  function markTex(kind, paint) {
    return cached('marktex' + kind + paint, function () {
      var px = (kind === 'pad' ? 1024 : 512) * (LOW ? 0.5 : 1), c = cv(px);
      fx.paintMarkings(c, kind, px, { color: paint });
      if (kind === 'pad') { c.clearRect(0, 0, px, 2); c.clearRect(0, px - 2, px, 2); c.clearRect(0, 0, 2, px); c.clearRect(px - 2, 0, 2, px); }
      var t = new THREE.CanvasTexture(c.canvas); t.anisotropy = 4;
      var repU = kind === 'parking' || kind === 'crosswalk', repV = kind === 'runway' || kind === 'lane';
      t.wrapS = repU ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.wrapT = repV ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      return t;
    });
  }
  M.asphalt = function (o) {
    o = o || {};
    var wet = o.wet ? 1 : 0, t = T(o, 0xffffff), kind = o.markings || (o.lines ? 'lane' : ''), size = o.size || MARK_SIZE[kind] || 6, paint = hex(o.paint, 0xe9dfae);
    var base = std('asphalt' + t + wet, wet ? 'asphalt:w' : 'asphalt', 4, { tint: t, metal: 0, env: wet ? 1.2 : 0.1, n: wet ? 1.8 : 2.2, amb: 0.06, size: 512 });
    if (!kind || !MARK_SIZE[kind]) return base;
    return cached('asphaltM' + t + wet + kind + size + paint, function () {
      var m = base.clone(), mt = markTex(kind, paint), uni = { value: new THREE.Vector4(1 / size, 1 / size, 0, 0) }, clampV = (kind === 'parking' || kind === 'crosswalk' || kind === 'pad') ? 1 : 0, clampU = (kind === 'runway' || kind === 'lane' || kind === 'pad') ? 1 : 0;
      uni.value.z = clampU; uni.value.w = clampV;
      m.onBeforeCompile = function (sh) {
        sh.uniforms.uFxMarkTex = { value: mt }; sh.uniforms.uFxMark = uni;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFxMark; uniform vec4 uFxMark;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvFxMark = uv * uFxMark.xy;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFxMark; uniform vec4 uFxMark; uniform sampler2D uFxMarkTex;')
          .replace('#include <map_fragment>', '#include <map_fragment>\nvec4 fxm = texture2D(uFxMarkTex, vFxMark);\nfloat fxIn = 1.0 - max(uFxMark.z * step(0.5, abs(vFxMark.x - 0.5)), uFxMark.w * step(0.5, abs(vFxMark.y - 0.5)));\ndiffuseColor.rgb = mix(diffuseColor.rgb, fxm.rgb, fxm.a * fxIn * 0.92);');
      };
      m.customProgramCacheKey = function () { return 'fxmark'; };
      m.name = 'fx:asphalt+' + kind; return m;
    });
  };
  fx.asphaltPad = function (o) {
    o = o || {}; var size = o.size || 12;
    return new THREE.Mesh(fx.geo.plane(size, size), M.asphalt({ wet: o.wet, markings: o.markings || 'pad', size: size, paint: o.paint, tint: o.tint }));
  };

  // ------------------------------------------------------------------ shader-material
  var FOG_U = function () { return { fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 2000 }, fogDensity: { value: 0.00025 } }; };
  var FOG_F = '#ifdef USE_FOG\n #ifdef FOG_EXP2\n float fxF = 1.0 - exp(-fogDensity * fogDensity * fogDepth * fogDepth);\n #else\n float fxF = smoothstep(fogNear, fogFar, fogDepth);\n #endif\n';
  var FOG_ADD = FOG_F + ' gl_FragColor.rgb *= 1.0 - fxF;\n#endif\n';          // additiva: tona mot svart
  var FOG_ALPHA = FOG_F + ' gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fxF);\n#endif\n';
  var NOISE = 'float fxH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n' +
    'float fxN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(fxH(i), fxH(i + vec2(1.0, 0.0)), f.x), mix(fxH(i + vec2(0.0, 1.0)), fxH(i + vec2(1.0, 1.0)), f.x), f.y); }\n';
  // gemensam vertexshader: vN (vy), vV (vy), vUv, vWp (värld), vLp (lokal)
  var VS = 'varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying vec3 vWp; varying vec3 vLp;\n#include <fog_pars_vertex>\nvoid main(){ vUv = uv; vLp = position; vec4 wp = modelMatrix * vec4(position, 1.0); vWp = wp.xyz; vec4 mvPosition = viewMatrix * wp; vN = normalize(normalMatrix * normal); vV = normalize(-mvPosition.xyz); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}';
  var FS_HEAD = 'varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying vec3 vWp; varying vec3 vLp; uniform float uTime;\n#include <fog_pars_fragment>\n' + NOISE;
  function shader(o, uniforms, additive) {
    var u = FOG_U(), k; u.uTime = uTime; for (k in uniforms) u[k] = uniforms[k];
    var p = { uniforms: u, vertexShader: o.vs || VS, fragmentShader: FS_HEAD + o.fs, fog: true };
    if (additive) { p.transparent = true; p.blending = THREE.AdditiveBlending; p.depthWrite = false; p.side = THREE.DoubleSide; }
    for (k in o) if (k !== 'vs' && k !== 'fs') p[k] = o[k];
    return new THREE.ShaderMaterial(p);
  }
  var seedN = 0; function seed() { return { value: (seedN++ * 7.31) % 100 }; }

  M.glass = function (o) {
    o = o || {}; var t = T(o, 0x9fd8ff), op = o.opacity == null ? 0.16 : o.opacity, side = o.side == null ? THREE.DoubleSide : o.side;
    return cached('glass' + t + op + side, function () {
      return shader({ transparent: true, depthWrite: false, side: side, fs:
        'uniform vec3 uTint; uniform float uOp; void main(){ vec3 n = normalize(vN); float f = 1.0 - abs(dot(n, normalize(vV))); float fr = pow(f, 3.0);' +
        ' float st = smoothstep(0.55, 1.0, sin((vWp.x + vWp.y * 1.7 + vWp.z * 0.6) * 1.4) * 0.5 + 0.5) * 0.10;' +      // snedställda reflexstråk
        ' vec3 c = uTint * (0.22 + 0.55 * f) + vec3(1.0) * (fr * 0.85 + st); float a = clamp(uOp + (1.0 - uOp) * fr * 0.9 + st * 0.6, 0.0, 1.0);' +
        ' gl_FragColor = vec4(c, a);\n' + FOG_ALPHA + '}' }, { uTint: { value: col(t) }, uOp: { value: op } });
    });
  };
  M.neon = function (o) {
    o = o || {}; var c = hex(o.color, 0xff3d9a), fl = o.flicker || 0;
    return cached('neon' + c + fl, function () {
      return shader({ fs:
        'uniform vec3 uColor; uniform float uFl; uniform float uSeed; void main(){ float f = abs(dot(normalize(vN), normalize(vV))); float core = pow(f, 1.6);' +
        ' float t = floor(uTime * 22.0) + uSeed; float fl = 1.0 - uFl * (step(0.86, fxH(vec2(t, 1.0))) * 0.75 + step(0.97, fxH(vec2(floor(uTime * 3.0) + uSeed, 7.0))) * 0.25 * step(0.5, fxH(vec2(t, 3.0))));' +
        ' vec3 c = (mix(uColor * 1.25, vec3(1.0), core * 0.78) + uColor * 0.25) * (0.35 + 0.65 * fl); gl_FragColor = vec4(c, 1.0);\n' + FOG_ALPHA + '}' }, { uColor: { value: col(c) }, uFl: { value: fl }, uSeed: seed() });
    });
  };
  M.lightStrip = function (o) {
    var c = hex(o && o.color, 0xfff1dc);
    return cached('strip' + c, function () { var k = col(c).lerp(new THREE.Color(1, 1, 1), 0.55); return new THREE.MeshBasicMaterial({ color: k }); });
  };
  M.emissive = function (o) {
    o = o || {}; var c = hex(o.color, 0xffb347), p = o.power == null ? 1 : o.power;
    return cached('emis' + c + p, function () { var k = col(c); if (p > 1) k.lerp(new THREE.Color(1, 1, 1), Math.min(1, (p - 1) * 0.6)); else k.multiplyScalar(p); return new THREE.MeshBasicMaterial({ color: k }); });
  };

  // ---- skärmar
  M.screen = function (src, o) {
    o = o || {};
    var isFn = typeof src === 'function', w = o.w || 256, h = o.h || 256, ctx = isFn ? cv(w, h) : null, canvas = isFn ? ctx.canvas : src;
    var t = new THREE.CanvasTexture(canvas); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
    var m = new THREE.MeshBasicMaterial({ color: 0xffffff });
    var rec = { tex: t, ctx: ctx, draw: isFn ? src : null, w: canvas.width, h: canvas.height, dt: 1 / (o.fps || 12), last: -1e9, seen: 0, mat: m };
    Object.defineProperty(m, 'map', { get: function () { rec.seen = frameNo; return t; }, set: function () {}, enumerable: true, configurable: true });
    if (isFn) { try { src(ctx, 0, w, h); } catch (e) { HR.fail('fx.screen', e); rec.draw = null; } }
    m.addEventListener('dispose', function () { var i = screens.indexOf(rec); if (i >= 0) screens.splice(i, 1); t.dispose(); });
    m.name = 'fx:screen'; screens.push(rec); return m;
  };
  fx.updateScreens = function (dt, t) {
    for (var i = 0; i < screens.length; i++) {
      var s = screens[i]; if (s.seen < frameNo - 1 || t - s.last < s.dt) continue;
      s.last = t;
      if (s.draw) { try { s.draw(s.ctx, t, s.w, s.h); } catch (e) { HR.fail('fx.screen', e); s.draw = null; } }
      s.tex.needsUpdate = true;
    }
  };
  var SC = fx.screens, MONO = '"IBM Plex Mono",ui-monospace,Menlo,Consolas,monospace', DISP = '"Chakra Petch","Trebuchet MS",sans-serif';
  function scBg(c, w, h, tint) { c.fillStyle = tint || '#05090d'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(160,190,230,0.10)'; c.lineWidth = 1; c.beginPath(); for (var i = 1; i < 8; i++) { c.moveTo(i * w / 8, 0); c.lineTo(i * w / 8, h); c.moveTo(0, i * h / 8); c.lineTo(w, i * h / 8); } c.stroke(); }
  function scLines(c, w, h) { c.fillStyle = 'rgba(0,0,0,0.22)'; for (var y = 0; y < h; y += 4) c.fillRect(0, y, w, 1); }
  SC.radar = function (c, t, w, h) {
    var cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.45, i, a = t * 1.6;
    c.fillStyle = '#03100a'; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(143,227,162,0.4)'; c.lineWidth = 1.5; for (i = 1; i <= 3; i++) { c.beginPath(); c.arc(cx, cy, R * i / 3, 0, TAU); c.stroke(); }
    c.beginPath(); c.moveTo(cx - R, cy); c.lineTo(cx + R, cy); c.moveTo(cx, cy - R); c.lineTo(cx, cy + R); c.stroke();
    for (i = 0; i < 26; i++) { c.strokeStyle = 'rgba(143,227,162,' + (0.5 * (1 - i / 26)) + ')'; c.lineWidth = R * 0.06; c.beginPath(); c.arc(cx, cy, R * 0.5, a - i * 0.045 - 0.05, a - i * 0.045); c.lineWidth = R; c.stroke(); }
    c.strokeStyle = '#d8ffe2'; c.lineWidth = 2; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); c.stroke();
    for (i = 0; i < 6; i++) {
      var ba = i * 2.4 + 0.5, br = R * (0.25 + 0.6 * ((i * 0.37) % 1)), age = ((a - ba) % TAU + TAU) % TAU, k = Math.max(0, 1 - age / 4.5);
      c.fillStyle = 'rgba(216,255,226,' + k + ')'; c.beginPath(); c.arc(cx + Math.cos(ba) * br, cy + Math.sin(ba) * br, 2 + 3 * k, 0, TAU); c.fill();
    }
    scLines(c, w, h);
  };
  SC.waveform = function (c, t, w, h) {
    scBg(c, w, h); var i, y;
    c.strokeStyle = 'rgba(255,179,71,0.35)'; c.lineWidth = 5; c.beginPath();
    for (i = 0; i <= w; i += 4) { y = h / 2 + Math.sin(i * 0.035 + t * 3) * h * 0.2 * Math.sin(i * 0.008 + t * 0.7) + Math.sin(i * 0.11 - t * 5) * h * 0.06; if (i) c.lineTo(i, y); else c.moveTo(i, y); }
    c.stroke(); c.strokeStyle = '#ffd9a0'; c.lineWidth = 1.6; c.stroke();
    c.fillStyle = '#7fd6ff'; for (i = 0; i < 24; i++) { var b = (0.5 + 0.5 * Math.sin(i * 1.7 + t * (2 + i % 5))) * h * 0.16; c.fillRect(8 + i * (w - 16) / 24, h - 6 - b, (w - 16) / 24 - 2, b); }
    scLines(c, w, h);
  };
  SC.starmap = function (c, t, w, h) {
    var r = U.rng(77), i, pts = [];
    c.fillStyle = '#04070f'; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(127,214,255,0.14)'; c.lineWidth = 1; for (i = 1; i < 5; i++) { c.beginPath(); c.ellipse(w / 2, h / 2, w * 0.11 * i, h * 0.07 * i, -0.3, 0, TAU); c.stroke(); }
    for (i = 0; i < 70; i++) { var x = r() * w, y = r() * h, s = r(); c.fillStyle = s > 0.85 ? '#ffd9a0' : 'rgba(210,230,255,' + (0.35 + s * 0.6) + ')'; c.fillRect(x, y, s > 0.85 ? 2.5 : 1.5, s > 0.85 ? 2.5 : 1.5); if (i < 6) pts.push([x, y]); }
    c.strokeStyle = 'rgba(255,179,71,0.7)'; c.lineWidth = 1.2; c.setLineDash([4, 4]); c.lineDashOffset = -t * 10; c.beginPath(); for (i = 0; i < pts.length; i++) { if (i) c.lineTo(pts[i][0], pts[i][1]); else c.moveTo(pts[i][0], pts[i][1]); } c.stroke(); c.setLineDash([]);
    var p = pts[(t * 0.5 | 0) % pts.length], k = (t * 0.5) % 1;
    c.strokeStyle = 'rgba(255,217,160,' + (1 - k) + ')'; c.lineWidth = 2; c.beginPath(); c.arc(p[0], p[1], 4 + k * 16, 0, TAU); c.stroke();
    c.fillStyle = '#ffb347'; c.font = '600 ' + Math.round(h * 0.055) + 'px ' + MONO; c.textBaseline = 'top'; c.fillText('KARTA · SEKTOR ' + (1 + (t * 0.5 | 0) % pts.length), 8, 6);
    scLines(c, w, h);
  };
  SC.textScroll = function (lines, o) {
    var color = (o && o.color) || '#8fe3a2'; lines = lines && lines.length ? lines : ['—'];
    return function (c, t, w, h) {
      var fs = Math.round(h * 0.085), lh = fs * 1.35, off = (t * lh * 0.8) % (lines.length * lh), n = Math.ceil(h / lh) + 1, i;
      c.fillStyle = '#04080a'; c.fillRect(0, 0, w, h); c.font = '500 ' + fs + 'px ' + MONO; c.textBaseline = 'top'; c.fillStyle = color;
      for (i = 0; i < n + lines.length; i++) { var y = i * lh - off; if (y < -lh || y > h) continue; c.fillText(lines[i % lines.length], 8, y, w - 16); }
      c.fillStyle = color; if ((t * 2 | 0) % 2) c.fillRect(w - 16, h - fs - 4, 8, fs);
      scLines(c, w, h);
    };
  };
  SC.status = function (label, valueFn, o) {
    var color = (o && o.color) || '#ffb347';
    return function (c, t, w, h) {
      var v = null; try { v = valueFn ? valueFn(t) : ''; } catch (e) { v = '–'; }
      scBg(c, w, h); c.textBaseline = 'top'; c.fillStyle = 'rgba(233,230,220,0.75)'; c.font = '600 ' + Math.round(h * 0.11) + 'px ' + MONO; c.fillText(String(label).toUpperCase(), w * 0.07, h * 0.1, w * 0.86);
      c.fillStyle = color; c.font = '700 ' + Math.round(h * 0.3) + 'px ' + DISP;
      if (typeof v === 'number') {
        var k = U.clamp(v, 0, 1); c.fillText(Math.round(k * 100) + ' %', w * 0.07, h * 0.3, w * 0.86);
        c.strokeStyle = 'rgba(233,230,220,0.5)'; c.lineWidth = 2; c.strokeRect(w * 0.07, h * 0.72, w * 0.86, h * 0.14); c.fillStyle = k < 0.2 ? '#ff6b5e' : color; c.fillRect(w * 0.07 + 4, h * 0.72 + 4, (w * 0.86 - 8) * k, h * 0.14 - 8);
      } else c.fillText(String(v), w * 0.07, h * 0.36, w * 0.86);
      scLines(c, w, h);
    };
  };

  // ================================================================== EFFEKTER
  var _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q1 = new THREE.Quaternion(), AXZ = new THREE.Vector3(0, 0, 1);
  var PT_FS = 'varying vec4 vC; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.05, d); gl_FragColor = vec4(vC.rgb * a, vC.a * a); }';
  function points(o, uniforms, additive) {
    var u = { uTime: uTime, uPx: uPx }, k; for (k in uniforms) u[k] = uniforms[k];
    return new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'uniform float uTime; uniform float uPx; varying vec4 vC;\n' + NOISE + o.vs, fragmentShader: o.fs || PT_FS, transparent: true, depthWrite: false, blending: additive === false ? THREE.NormalBlending : THREE.AdditiveBlending });
  }
  function glowTex() {
    return cached('glowtex', function () {
      var c = cv(128), g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.12, 'rgba(255,255,255,0.75)'); g.addColorStop(0.35, 'rgba(255,255,255,0.22)'); g.addColorStop(0.7, 'rgba(255,255,255,0.05)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c.canvas);
    });
  }
  fx.glow = function (o) {
    o = o || {};
    var m = new THREE.SpriteMaterial({ map: glowTex(), color: col(o.color, 0xfff1dc), transparent: true, opacity: o.opacity == null ? 0.9 : o.opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    var s = new THREE.Sprite(m), k = o.size || 1; s.scale.set(k, k, 1); return s;
  };

  // ---- hologram
  var HOLO_VS = 'varying vec3 vN; varying vec3 vV; varying vec3 vWp; varying vec3 vLp; varying vec2 vUv; uniform float uTime; uniform float uGlitch; uniform float uSeed;\n#include <fog_pars_vertex>\n' +
    'float h1(float x){ return fract(sin(x * 127.1) * 43758.5453); }\n' +
    'void main(){ vUv = uv; vLp = position; vec4 wp = modelMatrix * vec4(position, 1.0); float slot = floor(uTime * 8.0) + uSeed; float on = step(0.88, h1(slot));' +
    ' float band = step(0.55, h1(floor(wp.y * 9.0 + slot * 3.0))); wp.xz += on * band * uGlitch * (vec2(h1(slot + 1.0), h1(slot + 2.0)) - 0.5) * 2.0;' +
    ' vWp = wp.xyz; vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}';
  var HOLO_FS = 'uniform vec3 uColor; uniform float uOp; uniform float uScan; uniform float uFl; uniform float uSeed;\n' +
    'void main(){ float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.8);' +
    ' float scan = sin(vWp.y * uScan * 6.2832 - uTime * 5.0) * 0.5 + 0.5; scan = 0.45 + 0.55 * smoothstep(0.15, 0.85, scan);' +
    ' float sweep = smoothstep(0.93, 1.0, sin(vWp.y * 2.2 - uTime * 1.6) * 0.5 + 0.5);' +
    ' float fl = 1.0 - uFl * (0.35 * step(0.8, fxH(vec2(floor(uTime * 14.0), uSeed))) + 0.12 * sin(uTime * 41.0 + uSeed));' +
    ' float a = (0.16 + 0.84 * fres) * scan + sweep * 0.45;\n' +
    '#ifdef GRID\n vec3 n = normalize(vLp); float lat = asin(n.y), lon = atan(n.z, n.x); float gl = max(smoothstep(0.92, 1.0, abs(fract(lat * 3.8197) * 2.0 - 1.0)), smoothstep(0.92, 1.0, abs(fract(lon * 3.8197) * 2.0 - 1.0)) * smoothstep(1.45, 1.2, abs(lat)));' +
    ' float land = smoothstep(0.52, 0.56, fxN(n.xy * 3.0 + n.z * 2.0) * 0.6 + fxN(n.zx * 6.0 + 4.0) * 0.4); a += gl * 0.55 + land * 0.3 * scan;\n#endif\n' +
    ' vec3 c = uColor * (0.55 + 0.9 * fres) + vec3(1.0) * (fres * fres * 0.4 + sweep * 0.3); gl_FragColor = vec4(c * a * uOp * fl, 1.0);\n' + FOG_ADD + '}';
  fx.hologramMaterial = function (o) {
    o = o || {};
    var c = hex(o.color, 0x7fd6ff), scan = o.scan == null ? 40 : o.scan, fl = o.flicker == null ? 0.5 : o.flicker, op = o.opacity == null ? 0.9 : o.opacity, gl = o.glitch == null ? 0.03 : o.glitch, grid = o.grid ? 1 : 0;
    return cached('holo' + [c, scan, fl, op, gl, grid].join(','), function () {
      var m = shader({ vs: HOLO_VS, fs: HOLO_FS, defines: grid ? { GRID: 1 } : {} }, { uColor: { value: col(c) }, uOp: { value: op }, uScan: { value: scan }, uFl: { value: fl }, uGlitch: { value: gl }, uSeed: seed() }, true);
      m.name = 'fx:hologram'; return m;
    });
  };
  var CONE_FS = 'uniform vec3 uColor; uniform float uOp; uniform float uFlip; uniform float uBands;\n' +
    'void main(){ float f = pow(abs(dot(normalize(vN), normalize(vV))), 0.8); float v = mix(1.0 - vUv.y, vUv.y, uFlip); float along = (0.22 + 0.78 * v * v) * smoothstep(0.0, 0.1, 1.0 - v + uFlip * 10.0) * smoothstep(0.0, 0.08, v + (1.0 - uFlip) * 10.0);' +
    ' float bands = 0.72 + 0.28 * sin(vUv.y * uBands + uTime * 3.0); float st = 0.75 + 0.25 * fxN(vec2(vUv.x * 60.0, uTime * 0.6 + vUv.y * 2.0));' +
    ' gl_FragColor = vec4(uColor * f * along * bands * st * uOp, 1.0);\n' + FOG_ADD + '}';
  function coneMat(c, op, flip, bands) { return shader({ fs: CONE_FS }, { uColor: { value: col(c) }, uOp: { value: op }, uFlip: { value: flip }, uBands: { value: bands } }, true); }
  fx.hologram = function (src, o) {
    o = o || {};
    var mat = fx.hologramMaterial(o), group = new THREE.Group(), own = [], restore = [], target;
    if (src && src.isBufferGeometry) { target = new THREE.Mesh(src, mat); }
    else if (src && src.isObject3D) {
      target = src;
      src.traverse(function (n) { if (n.isMesh || n.isPoints || n.isLine) { if (n.isMesh) { restore.push([n, n.material]); n.material = mat; } } });
    } else target = new THREE.Group();
    group.add(target);
    if (o.base) {
      var box = new THREE.Box3().setFromObject(target), sz = box.getSize(new THREE.Vector3()), cen = box.getCenter(new THREE.Vector3());
      if (!isFinite(sz.x)) { sz.set(0.5, 0.5, 0.5); cen.set(0, 0, 0); box.min.set(-0.25, -0.25, -0.25); }
      var R = o.baseRadius || Math.max(sz.x, sz.z) * 0.6 || 0.3, y0 = o.baseY == null ? box.min.y - 0.15 : o.baseY, hgt = Math.max(0.05, cen.y - y0);
      var cg = new THREE.CylinderGeometry(R, R * 0.18, hgt, 28, 1, true); cg.translate(cen.x, y0 + hgt / 2, cen.z);
      var cone = new THREE.Mesh(cg, coneMat(hex(o.color, 0x7fd6ff), 0.3, 0, 26)); own.push(cg, cone.material); group.add(cone);
      var dg = new THREE.CylinderGeometry(R * 0.24, R * 0.3, 0.025, 20); dg.translate(cen.x, y0, cen.z);
      var disc = new THREE.Mesh(dg, M.neon({ color: hex(o.color, 0x7fd6ff) })); own.push(dg); group.add(disc);
    }
    return { object: group, material: mat, dispose: function () { for (var i = 0; i < restore.length; i++) restore[i][0].material = restore[i][1]; for (i = 0; i < own.length; i++) own[i].dispose(); detach(group); } };
  };
  fx.holoPlanet = function (radius, o) {
    o = o || {}; radius = radius || 0.3;
    var g = new THREE.SphereGeometry(radius, 40, 26), m = new THREE.Mesh(g, fx.hologramMaterial({ color: o.color, grid: 1, scan: o.scan == null ? 60 : o.scan, glitch: 0.01, flicker: 0.3 }));
    m.rotation.z = 0.4;
    var e = reg({ object: m, update: function (dt) { m.rotation.y += dt * 0.25; }, dispose: function () { unreg(e); g.dispose(); detach(m); } });
    return e;
  };
  fx.holoGalaxy = function (radius, o) {
    o = o || {}; radius = radius || 0.5;
    var n = o.count || (LOW ? 1200 : 3000), r = U.rng('holoGalaxy'), p = new Float32Array(n * 3), s = new Float32Array(n), i;
    for (i = 0; i < n; i++) {
      var bulge = r() < 0.22, rad = bulge ? Math.pow(r(), 2) * 0.22 : 0.08 + Math.pow(r(), 0.7) * 0.92, arm = (r() * 2 | 0) * Math.PI;
      p[i * 3] = rad; p[i * 3 + 1] = bulge ? r() * TAU : arm + rad * 5.5 + (r() - 0.5) * (0.5 + 0.5 * r()) * (1.2 - rad); p[i * 3 + 2] = (r() - 0.5) * (bulge ? 0.16 : 0.05) * (1.2 - rad);
      s[i] = 0.5 + r() * r() * 1.6;
    }
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 1));
    var mat = points({ vs: 'attribute float aS; uniform float uR; uniform vec3 uColor;\nvoid main(){ float r = position.x; float a = position.y + uTime * 0.22 / (0.3 + r); vec3 p = vec3(cos(a) * r, position.z, sin(a) * r) * uR; vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;' +
      ' gl_PointSize = max(1.6, uR * 0.03 * aS * uPx / max(0.1, -mv.z)); float tw = 0.75 + 0.25 * sin(uTime * 3.0 + position.y * 40.0); vC = vec4(mix(vec3(1.0, 0.95, 0.85), uColor, smoothstep(0.02, 0.4, r)) * (1.15 - 0.6 * r) * tw, 1.0); }' },
      { uR: { value: radius }, uColor: { value: col(o.color, 0x7fd6ff) } });
    var pts = new THREE.Points(g, mat); pts.frustumCulled = false;
    return { object: pts, dispose: function () { g.dispose(); mat.dispose(); detach(pts); } };
  };
  function textCanvas(text, o) {
    var lines = String(text).split('\n'), px = LOW ? 48 : 64, font = (o.weight || 700) + ' ' + px + 'px ' + (o.font || DISP), m = cv(8, 8), wmax = 1, i;
    m.font = font; for (i = 0; i < lines.length; i++) wmax = Math.max(wmax, m.measureText(lines[i]).width);
    var pad = o.bg || o.border ? px * 0.45 : px * 0.12, w = wmax + pad * 2, h = lines.length * px * 1.2 + pad * 2, W = Math.min(2048, pot(w)), H = Math.min(1024, pot(h)), c = cv(W, H);
    c.scale(W / w, H / h);
    if (o.bg) { c.fillStyle = o.bg; c.fillRect(0, 0, w, h); }
    if (o.border) { c.strokeStyle = o.color; c.lineWidth = px * 0.07; c.strokeRect(px * 0.14, px * 0.14, w - px * 0.28, h - px * 0.28); }
    c.font = font; c.fillStyle = o.color; c.textBaseline = 'middle'; c.textAlign = o.align === 'left' ? 'left' : o.align === 'right' ? 'right' : 'center';
    var x = o.align === 'left' ? pad : o.align === 'right' ? w - pad : w / 2;
    for (i = 0; i < lines.length; i++) c.fillText(lines[i], x, pad + (i + 0.5) * px * 1.2 + px * 0.04);
    return { canvas: c.canvas, aspect: w / h, heightLines: h / px };
  }
  fx.holoText = function (text, o) {
    o = o || {};
    var tc = textCanvas(text, { color: '#ffffff', align: o.align, font: o.font, weight: o.weight }), t = new THREE.CanvasTexture(tc.canvas), hM = (o.size || 0.2) * tc.heightLines;
    var mat = shader({ fs: 'uniform sampler2D uMap; uniform vec3 uColor; void main(){ float a = texture2D(uMap, vUv).a; float scan = 0.6 + 0.4 * step(0.4, fract(vWp.y * 90.0 - uTime * 1.5)); float fl = 0.92 + 0.08 * sin(uTime * 31.0);' +
      ' gl_FragColor = vec4((uColor * 1.1 + vec3(0.25) * a) * a * scan * fl, 1.0);\n' + FOG_ADD + '}' }, { uMap: { value: t }, uColor: { value: col(o.color, 0x7fd6ff) } }, true);
    var g = new THREE.PlaneGeometry(hM * tc.aspect, hM), m = new THREE.Mesh(g, mat);
    return { object: m, dispose: function () { g.dispose(); mat.dispose(); t.dispose(); detach(m); } };
  };
  fx.holoRing = function (radius, o) {
    o = o || {}; radius = radius || 0.5; var w = o.width || radius * 0.12;
    var g = new THREE.RingGeometry(radius - w, radius, 72, 1); g.rotateX(-Math.PI / 2);
    var mat = shader({ fs: 'uniform vec3 uColor; uniform vec2 uR; void main(){ float r = (length(vLp.xz) - uR.x) / (uR.y - uR.x); float a = atan(vLp.z, vLp.x) + uTime * 0.35;' +
      ' float ticks = step(0.5, fract(a * 11.459)) * step(0.45, r) * step(r, 0.8); float big = step(0.86, fract(a * 1.9099)) * step(0.1, r);' +
      ' float rim = smoothstep(0.86, 0.93, r) + smoothstep(0.12, 0.05, r) * 0.7; float seg = step(0.3, fract((a - uTime * 0.9) * 0.4775));' +
      ' gl_FragColor = vec4(uColor * (rim * (0.5 + 0.5 * seg) + ticks * 0.55 + big * 0.5) * 1.2, 1.0);\n' + FOG_ADD + '}' }, { uColor: { value: col(o.color, 0x7fd6ff) }, uR: { value: new THREE.Vector2(radius - w, radius) } }, true);
    var m = new THREE.Mesh(g, mat);
    return { object: m, dispose: function () { g.dispose(); mat.dispose(); detach(m); } };
  };

  // ---- plasmaklinga
  var BLADE_FS = 'uniform vec3 uColor; uniform float uExt; uniform float uSeed; uniform float uSide;\n' +
    'void main(){ float v = vUv.y; float ext = max(uExt, 0.001); if (v > ext) discard; float vv = v / ext; float u = vUv.x * 2.0 - 1.0; float side = uSide;' +
    ' float n1 = fxN(vec2(v * 22.0 - uTime * 7.0, uSeed)); float n2 = fxN(vec2(v * 60.0 - uTime * 13.0, uSeed + 9.0));' +
    ' float taper = (1.0 - 0.32 * vv) * smoothstep(1.0, 0.84, vv); float hw = 0.30 * taper * (1.0 + (n1 - 0.5) * 0.25) + 0.004; float cc = 0.16 * (1.0 - taper); float uu = u - cc;' +
    ' float d = uu > 0.0 ? uu / hw : -uu / (hw * 1.6);' +                                   // egg-sidan skarp, ryggen mjukare
    ' float core = smoothstep(1.0, 0.4, d); float corona = exp(-d * d * 0.5) * (0.6 + 0.9 * n2 * n1);' +
    ' float wisps = smoothstep(0.7, 1.0, fxN(vec2(v * 38.0 - uTime * 11.0, u * 5.0 + uSeed))) * exp(-d * 0.7) * 0.55;' +
    ' float root = smoothstep(0.05, 0.0, v) * exp(-abs(u) * 3.0) * 1.5; float tipf = smoothstep(0.92, 1.0, vv) * (1.0 - step(0.995, uExt)) * 1.5;' +
    ' vec3 c = uColor * (corona * 1.15 + wisps + root) + vec3(1.0) * (core * 1.25 + tipf * core); c *= smoothstep(1.0, 0.8, abs(u)) * (0.93 + 0.07 * sin(uTime * 53.0 + uSeed));' +
    ' gl_FragColor = vec4(c * mix(1.0, 0.55, side), 1.0);\n' + FOG_ADD + '}';
  var TRAIL_N = 18;
  fx.blade = function (o) {
    o = o || {};
    var len = o.length || 1.1, wid = o.width || 0.07, c = col(o.color, 0x59e0ff), sd = seed(), uExt = { value: 0 };
    var g1 = new THREE.PlaneGeometry(wid * 3.4, len, 1, 24); g1.translate(0, len / 2, 0);
    var g2 = new THREE.PlaneGeometry(wid * 1.2, len, 1, 12); g2.rotateY(Math.PI / 2); g2.translate(0, len / 2, 0);
    var m1 = shader({ fs: BLADE_FS }, { uColor: { value: c }, uExt: uExt, uSeed: sd, uSide: { value: 0 } }, true);
    var m2 = shader({ fs: BLADE_FS }, { uColor: { value: c }, uExt: uExt, uSeed: sd, uSide: { value: 1 } }, true);
    var obj = new THREE.Group(), a = new THREE.Mesh(g1, m1), b = new THREE.Mesh(g2, m2); a.frustumCulled = b.frustumCulled = false; obj.add(a); obj.add(b);
    // spår i världsrymden
    var tp = new Float32Array(TRAIL_N * 6), tuv = new Float32Array(TRAIL_N * 4), idx = [], i;
    for (i = 0; i < TRAIL_N; i++) { tuv[i * 4] = tuv[i * 4 + 2] = i / (TRAIL_N - 1); tuv[i * 4 + 1] = 0; tuv[i * 4 + 3] = 1; if (i < TRAIL_N - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    var tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(tp, 3)); tg.setAttribute('uv', new THREE.BufferAttribute(tuv, 2)); tg.setIndex(idx);
    var tm = shader({ vs: 'varying vec2 vUv; \n#include <fog_pars_vertex>\nvoid main(){ vUv = uv; vec4 mvPosition = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
      fs: 'uniform vec3 uColor; uniform float uI; void main(){ float age = vUv.x; float a = pow(1.0 - age, 2.2) * smoothstep(0.0, 0.5, vUv.y) * (0.55 + 0.45 * smoothstep(0.75, 1.0, vUv.y)); gl_FragColor = vec4((uColor + vec3(0.35) * (1.0 - age) * vUv.y) * a * uI, 1.0);\n' + FOG_ADD + '}' }, { uColor: { value: c }, uI: { value: 0 } }, true);
    tm.fragmentShader = tm.fragmentShader.replace('varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying vec3 vWp; varying vec3 vLp;', 'varying vec2 vUv;');
    var trail = new THREE.Mesh(tg, tm); trail.frustumCulled = false; trail.matrixAutoUpdate = false; trail.visible = false;
    var ext = 0, want = 0, primed = false, lastT = -1, speedS = 0;
    var e = reg({
      object: obj, hum: 0, tip: new THREE.Vector3(), extended: 0,
      setExtended: function (k) { ext = want = U.clamp(k, 0, 1); },
      extend: function () { want = 1; }, retract: function () { want = 0; },
      update: function (dt, t) {
        if (t === lastT) return; lastT = t;
        if (ext !== want) { var step = dt / (want > ext ? 0.32 : 0.22); ext = want > ext ? Math.min(want, ext + step) : Math.max(want, ext - step); }
        uExt.value = ext; e.extended = ext; obj.visible = ext > 0.002;
        if (!trail.parent && HR.scene) HR.scene.add(trail);
        var vis = obj.visible, p = obj; while (vis && p) { vis = p.visible; if (p === HR.scene) break; p = p.parent; } if (p !== HR.scene) vis = false;
        if (!vis) { trail.visible = false; primed = false; e.hum = 0; return; }
        obj.updateWorldMatrix(true, false);
        _v1.set(0, len * ext, 0).applyMatrix4(obj.matrixWorld); _v2.set(0, len * ext * 0.3, 0).applyMatrix4(obj.matrixWorld);
        var sp = primed ? _v1.distanceTo(e.tip) / Math.max(dt, 0.001) : 0;
        if (sp > 80) { primed = false; sp = 0; }
        e.tip.copy(_v1);
        if (!primed) { for (i = 0; i < TRAIL_N; i++) { tp[i * 6] = _v2.x; tp[i * 6 + 1] = _v2.y; tp[i * 6 + 2] = _v2.z; tp[i * 6 + 3] = _v1.x; tp[i * 6 + 4] = _v1.y; tp[i * 6 + 5] = _v1.z; } primed = true; }
        else { tp.copyWithin(6, 0, (TRAIL_N - 1) * 6); tp[0] = _v2.x; tp[1] = _v2.y; tp[2] = _v2.z; tp[3] = _v1.x; tp[4] = _v1.y; tp[5] = _v1.z; }
        tg.attributes.position.needsUpdate = true;
        speedS = U.damp(speedS, sp, 10, dt);
        tm.uniforms.uI.value = ext * U.clamp((speedS - 0.6) / 5, 0, 1) * 0.9; trail.visible = tm.uniforms.uI.value > 0.01;
        e.hum = ext * (0.45 + 0.55 * U.clamp(speedS / 8, 0, 1.5));
      },
      dispose: function () { unreg(e); g1.dispose(); g2.dispose(); tg.dispose(); m1.dispose(); m2.dispose(); tm.dispose(); detach(trail); detach(obj); }
    });
    obj.visible = false;
    return e;
  };

  // ---- stråle
  fx.beam = function (o) {
    o = o || {};
    var w = o.width || 0.15, g1 = new THREE.PlaneGeometry(1, 1, 1, 1); g1.rotateX(-Math.PI / 2); g1.translate(0, 0, 0.5);
    var g2 = g1.clone(); g2.rotateZ(Math.PI / 2);
    var g = fx.geo.merge([{ geometry: g1 }, { geometry: g2 }]); g1.dispose(); g2.dispose();
    var mat = shader({ fs: 'uniform vec3 uColor; uniform float uPow; uniform float uLen; void main(){ float u = abs(vUv.x * 2.0 - 1.0); float v = vUv.y; float n = fxN(vec2(v * uLen * 6.0 - uTime * 9.0, uTime * 2.0)); float n2 = fxN(vec2(v * uLen * 22.0 + uTime * 15.0, 3.0));' +
      ' float wdt = 0.28 + 0.2 * n; float core = smoothstep(wdt * 0.5, 0.0, u); float halo = exp(-u * u * 9.0) * (0.45 + 0.75 * n2); float ends = smoothstep(0.0, 0.04, v) * smoothstep(1.0, 0.96, v);' +
      ' gl_FragColor = vec4((uColor * halo * 1.2 + vec3(1.0) * core) * ends * uPow, 1.0);\n' + FOG_ADD + '}' }, { uColor: { value: col(o.color, 0x8fe3a2) }, uPow: { value: 1 }, uLen: { value: 1 } }, true);
    var m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.scale.set(w, w, 1);
    return {
      object: m,
      set: function (a, b) { _v1.copy(b).sub(a); var L = _v1.length(); if (L < 1e-5) { m.visible = false; return; } m.visible = true; m.position.copy(a); m.quaternion.setFromUnitVectors(AXZ, _v1.multiplyScalar(1 / L)); m.scale.z = L; mat.uniforms.uLen.value = L; },
      setPower: function (k) { mat.uniforms.uPow.value = k; m.visible = k > 0.001; },
      dispose: function () { g.dispose(); mat.dispose(); detach(m); }
    };
  };

  // ---- partiklar
  function ptGeo(n, fill) {
    var g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), s = new Float32Array(n * 4), r = U.rng('pt' + n + seedN++);
    for (var i = 0; i < n; i++) { fill(p, i, r); s[i * 4] = r(); s[i * 4 + 1] = r(); s[i * 4 + 2] = r(); s[i * 4 + 3] = r(); }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 4)); return g;
  }
  fx.sparks = function (position, o) {
    o = o || {};
    var n = o.count || 36, speed = o.speed || 3.2, life = o.life || 0.9, loop = o.loop ? 1 : 0;
    var g = ptGeo(n, function (p, i, r) { var z = r() * 1.6 - 0.6, a = r() * TAU, s = Math.sqrt(Math.max(0, 1 - Math.min(1, z * z))), k = speed * (0.35 + r()); p[i * 3] = s * Math.cos(a) * k; p[i * 3 + 1] = Math.min(1, z) * k; p[i * 3 + 2] = s * Math.sin(a) * k; });
    var mat = points({ vs: 'attribute vec4 aS; uniform float uAge; uniform float uLife; uniform float uLoop; uniform vec3 uColor;\nvoid main(){ float life = uLife * (0.45 + 0.55 * aS.x); float t = uLoop > 0.5 ? mod(uAge + aS.y * uLife, life) : uAge; float k = clamp(t / life, 0.0, 1.0);' +
      ' vec3 p = position * t * (1.0 - 0.3 * k) + vec3(0.0, -4.9 * t * t, 0.0); vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = max(1.5, 0.035 * (1.0 - k * 0.6) * uPx / max(0.1, -mv.z));' +
      ' vC = vec4(mix(vec3(1.0), uColor, smoothstep(0.0, 0.45, k)) * (1.0 - k) * 1.6, 1.0); if (k >= 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }' },
      { uAge: { value: 0 }, uLife: { value: life }, uLoop: { value: loop }, uColor: { value: col(o.color, 0xffb347) } });
    var pts = new THREE.Points(g, mat); pts.frustumCulled = false; if (position) pts.position.copy(position);
    var e = reg({ object: pts, done: false, update: function (dt) { mat.uniforms.uAge.value += dt; if (!loop && mat.uniforms.uAge.value > life) e.dispose(); }, dispose: function () { if (e.done) return; e.done = true; unreg(e); g.dispose(); mat.dispose(); detach(pts); } });
    return e;
  };
  fx.steamVent = function (o) {
    o = o || {};
    var hgt = o.height || 1.6, n = LOW ? 16 : 26, g = ptGeo(n, function (p) {});
    var mat = points({ vs: 'attribute vec4 aS; uniform float uH; uniform float uRate; uniform vec3 uColor;\nvoid main(){ float t = fract(uTime * uRate * (0.7 + 0.6 * aS.x) + aS.y); vec3 p = vec3((aS.z - 0.5) * 0.7 * t * uH * 0.5 + sin(uTime + aS.y * 20.0) * 0.05 * t, t * uH, (aS.w - 0.5) * 0.7 * t * uH * 0.5);' +
      ' vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(220.0, (0.08 + 0.5 * t) * uH * 0.5 * uPx / max(0.1, -mv.z)); vC = vec4(uColor, sin(3.1416 * sqrt(t)) * (1.0 - t) * 0.3); }',
      fs: 'varying vec4 vC; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(vC.rgb, vC.a * a * a); }' },
      { uH: { value: hgt }, uRate: { value: o.rate || 0.45 }, uColor: { value: col(o.color, 0xc8d2dc) } }, false);
    var pts = new THREE.Points(g, mat); pts.frustumCulled = false;
    return { object: pts, dispose: function () { g.dispose(); mat.dispose(); detach(pts); } };
  };
  function boxArr(b) { if (!b) return null; if (b.isBox3) return [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]; return b; }
  fx.dustMotes = function (box, o) {
    o = o || {}; var b = boxArr(box) || [-3, 0, -3, 3, 3, 3], n = o.count || (LOW ? 90 : 200);
    var g = ptGeo(n, function (p, i, r) { p[i * 3] = b[0] + r() * (b[3] - b[0]); p[i * 3 + 1] = b[1] + r() * (b[4] - b[1]); p[i * 3 + 2] = b[2] + r() * (b[5] - b[2]); });
    var mat = points({ vs: 'attribute vec4 aS; uniform vec3 uColor;\nvoid main(){ vec3 p = position + vec3(sin(uTime * 0.21 + aS.x * 30.0), sin(uTime * 0.17 + aS.y * 30.0) * 0.6, cos(uTime * 0.19 + aS.z * 30.0)) * 0.35; vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;' +
      ' gl_PointSize = max(1.2, (0.008 + 0.014 * aS.w) * uPx / max(0.1, -mv.z)); float tw = 0.5 + 0.5 * sin(uTime * (0.6 + aS.x) + aS.y * 40.0); vC = vec4(uColor * (0.25 + 0.6 * tw) * smoothstep(0.3, 1.2, -mv.z), 1.0); }' }, { uColor: { value: col(o.color, 0xffe9c8) } });
    var pts = new THREE.Points(g, mat); pts.frustumCulled = false;
    return { object: pts, dispose: function () { g.dispose(); mat.dispose(); detach(pts); } };
  };
  var WRAP = [30, 18, 30];
  var PRECIP_VS = 'uniform vec3 uCam; uniform vec3 uSize; uniform vec3 uBMin; uniform vec3 uBMax; uniform vec3 uVel; uniform vec3 uColor;\n' +
    'vec3 fxWrap(vec3 p){ return mod(p - uCam + uSize * 0.5, uSize) - uSize * 0.5 + uCam; }\n' +
    'float fxClip(vec3 p){ vec3 a = step(uBMin, p) * step(p, uBMax); vec2 d = abs(p.xz - uCam.xz) / (uSize.xz * 0.5); return a.x * a.y * a.z * smoothstep(1.0, 0.75, max(d.x, d.y)); }\n';
  function precip(kind, box, o) {
    o = o || {};
    var b = boxArr(box) || [-1e6, -1e6, -1e6, 1e6, 1e6, 1e6], rainK = kind === 'rain', n = o.count || (rainK ? (LOW ? 500 : 1100) : (LOW ? 400 : 900)), speed = o.speed || (rainK ? 16 : 1.3), wind = o.wind || (rainK ? [1.5, 0.5] : [0.4, 0.2]);
    var r = U.rng('precip' + kind), g = new THREE.BufferGeometry(), per = rainK ? 2 : 1, p = new Float32Array(n * per * 3), s = new Float32Array(n * per * 4), i, j;
    for (i = 0; i < n; i++) { var x = r() * WRAP[0], y = r() * WRAP[1], z = r() * WRAP[2], s0 = r(), s1 = r(); for (j = 0; j < per; j++) { var k = (i * per + j); p[k * 3] = x; p[k * 3 + 1] = y; p[k * 3 + 2] = z; s[k * 4] = s0; s[k * 4 + 1] = s1; s[k * 4 + 2] = j; s[k * 4 + 3] = r(); } }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 4));
    var u = { uCam: { value: new THREE.Vector3() }, uSize: { value: new THREE.Vector3(WRAP[0], WRAP[1], WRAP[2]) }, uBMin: { value: new THREE.Vector3(b[0], b[1], b[2]) }, uBMax: { value: new THREE.Vector3(b[3], b[4], b[5]) }, uVel: { value: new THREE.Vector3(wind[0], -speed, wind[1]) }, uColor: { value: col(o.color, rainK ? 0xa8c4e0 : 0xffffff) } };
    var mat, obj;
    if (rainK) {
      mat = points({ vs: 'attribute vec4 aS;\n' + PRECIP_VS + 'void main(){ vec3 v = uVel * (0.8 + 0.4 * aS.x); vec3 p = fxWrap(position + v * uTime); float c = fxClip(p); p += v * 0.035 * aS.z; vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; vC = vec4(uColor * (0.25 + 0.3 * aS.y) * c * (1.0 - 0.6 * aS.z), 1.0); }',
        fs: 'varying vec4 vC; void main(){ gl_FragColor = vC; }' }, u);
      obj = new THREE.LineSegments(g, mat);
    } else {
      mat = points({ vs: 'attribute vec4 aS;\n' + PRECIP_VS + 'void main(){ vec3 v = uVel * (0.7 + 0.6 * aS.x); vec3 p = position + v * uTime; p.x += sin(uTime * 0.8 + aS.y * 40.0) * 0.4; p.z += cos(uTime * 0.6 + aS.x * 40.0) * 0.4; p = fxWrap(p); float c = fxClip(p); vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;' +
        ' gl_PointSize = max(1.5, (0.02 + 0.03 * aS.w) * uPx / max(0.1, -mv.z)); vC = vec4(uColor * (0.5 + 0.4 * aS.y) * c, 1.0); }' }, u);
      obj = new THREE.Points(g, mat);
    }
    obj.frustumCulled = false;
    var e = reg({ object: obj, update: function () { if (!HR.camera) return; _v1.setFromMatrixPosition(HR.camera.matrixWorld); obj.worldToLocal(_v1); u.uCam.value.copy(_v1); }, dispose: function () { unreg(e); g.dispose(); mat.dispose(); detach(obj); } });
    return e;
  }
  fx.rain = function (box, o) { return precip('rain', box, o); };
  fx.snow = function (box, o) { return precip('snow', box, o); };

  // ---- motorflamma
  fx.engineGlow = function (o) {
    o = o || {};
    var size = o.size || 0.5, c = col(o.color, 0x7fd6ff), L = size * 5, g = new THREE.CylinderGeometry(size, size * 0.05, L, 24, 8, true);
    g.rotateX(-Math.PI / 2); g.translate(0, 0, L / 2);      // munstycket i origo, flamman längs +Z;  uv.y = 1 vid munstycket
    var mat = shader({ fs: 'uniform vec3 uColor; uniform float uPow; void main(){ float v = 1.0 - vUv.y; float f = pow(abs(dot(normalize(vN), normalize(vV))), 1.4); float n = fxN(vec2(vUv.x * 18.0, v * 7.0 - uTime * 9.0)); float n2 = fxN(vec2(vUv.x * 5.0, v * 3.0 - uTime * 5.0));' +
      ' float len = 0.55 + 0.45 * uPow; float fade = pow(max(0.0, 1.0 - v / len), 1.6); float dia = 0.75 + 0.25 * sin(v * 26.0 - uTime * 20.0);' +
      ' vec3 c = mix(vec3(1.0), uColor, smoothstep(0.0, 0.35, v)) * (0.55 + 0.6 * n * n2 + 0.3 * dia); gl_FragColor = vec4(c * f * fade * (0.35 + 1.1 * uPow), 1.0);\n' + FOG_ADD + '}' }, { uColor: { value: c }, uPow: { value: 1 } }, true);
    var grp = new THREE.Group(), m = new THREE.Mesh(g, mat), gl = fx.glow({ color: c, size: size * 5 }); grp.add(m); grp.add(gl);
    return { object: grp, setThrottle: function (k) { k = U.clamp(k, 0, 1); mat.uniforms.uPow.value = k; gl.scale.setScalar(size * (2 + 3 * k)); gl.material.opacity = 0.25 + 0.65 * k; }, dispose: function () { g.dispose(); mat.dispose(); gl.material.dispose(); detach(grp); } };
  };

  // ---- sköld
  fx.shieldBubble = function (radius, o) {
    o = o || {}; radius = radius || 2;
    var hits = [new THREE.Vector4(0, 1, 0, -100), new THREE.Vector4(0, 1, 0, -100), new THREE.Vector4(0, 1, 0, -100), new THREE.Vector4(0, 1, 0, -100)], next = 0;
    var g = new THREE.SphereGeometry(radius, 48, 32);
    var mat = shader({ fs: 'uniform vec3 uColor; uniform vec4 uHit[4]; uniform float uDens;\n' +
      'float hexD(vec2 p){ p = abs(p); return max(dot(p, vec2(0.5, 0.8660254)), p.x); }\n' +
      'float hexEdge(vec2 uv){ vec2 r = vec2(1.0, 1.7320508), h = r * 0.5; vec2 a = mod(uv, r) - h, b = mod(uv - h, r) - h; vec2 gv = dot(a, a) < dot(b, b) ? a : b; return smoothstep(0.40, 0.49, hexD(gv)); }\n' +
      'void main(){ vec3 n = normalize(vLp); float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2); vec3 an = abs(n); vec2 uv = an.y > an.x && an.y > an.z ? n.xz / an.y : (an.x > an.z ? n.zy / an.x : n.xy / an.z);' +
      ' float edge = hexEdge(uv * uDens); float rip = 0.0; for (int i = 0; i < 4; i++){ float age = uTime - uHit[i].w; float ang = acos(clamp(dot(n, uHit[i].xyz), -1.0, 1.0)); rip += exp(-pow((ang - age * 1.8) * 7.0, 2.0)) * exp(-age * 2.2) * step(0.0, age) + exp(-ang * ang * 30.0) * exp(-age * 7.0) * step(0.0, age); }' +
      ' float shim = 0.5 + 0.5 * sin(n.y * 14.0 - uTime * 1.3); float a = fres * 0.55 + edge * (0.07 + 0.12 * shim * fres + rip * 1.1) + rip * 0.35;' +
      ' gl_FragColor = vec4((uColor + vec3(0.6) * rip) * a, 1.0);\n' + FOG_ADD + '}' }, { uColor: { value: col(o.color, 0x7fd6ff) }, uHit: { value: hits }, uDens: { value: o.density || 7 } }, true);
    var m = new THREE.Mesh(g, mat);
    return { object: m, hit: function (dir) { var h = hits[next++ % 4]; _v1.copy(dir || AXZ).normalize(); h.set(_v1.x, _v1.y, _v1.z, uTime.value); }, dispose: function () { g.dispose(); mat.dispose(); detach(m); } };
  };

  // ---- dragstråle-kon
  fx.tractorCone = function (height, radius, o) {
    o = o || {}; height = height || 8; radius = radius || 3;
    var c = hex(o.color, 0x9fffd8), g = new THREE.CylinderGeometry(radius * 0.08, radius, height, 36, 1, true); g.translate(0, -height / 2, 0);
    var cm = coneMat(c, o.opacity == null ? 0.2 : o.opacity, 1, 40), cone = new THREE.Mesh(g, cm), grp = new THREE.Group(); grp.add(cone);
    var n = LOW ? 70 : 150, pg = ptGeo(n, function (p) {});
    var pm = points({ vs: 'attribute vec4 aS; uniform float uH; uniform float uR; uniform vec3 uColor;\nvoid main(){ float t = fract(aS.x + uTime * (0.05 + 0.09 * aS.y)); float y = -uH * (1.0 - t); float rr = uR * (0.08 + 0.92 * (1.0 - t)) * sqrt(aS.z) * 0.95; float a = aS.w * 6.2832 + uTime * (0.3 + aS.y);' +
      ' vec4 mv = modelViewMatrix * vec4(cos(a) * rr, y, sin(a) * rr, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = max(1.5, (0.02 + 0.05 * aS.y) * uPx / max(0.1, -mv.z)); vC = vec4(mix(uColor, vec3(1.0), 0.4) * sin(3.1416 * t) * 0.9, 1.0); }' },
      { uH: { value: height }, uR: { value: radius }, uColor: { value: col(c) } });
    var pts = new THREE.Points(pg, pm); pts.frustumCulled = false; grp.add(pts);
    return { object: grp, dispose: function () { g.dispose(); cm.dispose(); pg.dispose(); pm.dispose(); detach(grp); } };
  };

  // ---- portalring
  fx.portalRing = function (radius, o) {
    o = o || {}; radius = radius || 1.5;
    var c = col(o.color, 0xc58bff), tg = new THREE.TorusGeometry(radius, radius * 0.05, 12, 64), dg = new THREE.CircleGeometry(radius * 0.97, 48);
    var rm = shader({ fs: 'uniform vec3 uColor; void main(){ float a = atan(vLp.y, vLp.x); float n = fxN(vec2(a * 6.0 + uTime * 2.0, uTime * 0.7)); float n2 = fxN(vec2(a * 22.0 - uTime * 5.0, 2.0)); float f = abs(dot(normalize(vN), normalize(vV)));' +
      ' vec3 c = mix(uColor * 1.2, vec3(1.0), pow(f, 2.0) * (0.45 + 0.5 * n)) * (0.55 + 0.6 * n + 0.4 * n2); gl_FragColor = vec4(c, 1.0);\n' + FOG_ALPHA + '}' }, { uColor: { value: c } });
    var dm = shader({ fs: 'uniform vec3 uColor; uniform float uR; void main(){ vec2 p = vLp.xy / uR; float r = length(p); float a = atan(p.y, p.x); float sw = fxN(vec2(a * 2.5 + r * 6.0 - uTime * 1.2, r * 5.0 - uTime * 0.8)); float sw2 = fxN(vec2(a * 5.0 - r * 9.0 + uTime * 1.7, r * 11.0));' +
      ' float rings = 0.5 + 0.5 * sin(r * 26.0 - uTime * 4.0 + sw * 5.0); float edge = smoothstep(0.55, 1.0, r); float a2 = (0.10 + 0.35 * sw * sw2 + 0.25 * rings * edge + 0.5 * edge * edge) * smoothstep(1.0, 0.96, r);' +
      ' gl_FragColor = vec4(mix(uColor, vec3(1.0), edge * edge * 0.4 * sw) * a2, 1.0);\n' + FOG_ADD + '}' }, { uColor: { value: c }, uR: { value: radius } }, true);
    var grp = new THREE.Group(); grp.add(new THREE.Mesh(tg, rm)); grp.add(new THREE.Mesh(dg, dm));
    return { object: grp, dispose: function () { tg.dispose(); dg.dispose(); rm.dispose(); dm.dispose(); detach(grp); } };
  };

  // ---- himmelskupa
  fx.skyDome = function (o) {
    o = o || {};
    var R = o.radius || 5000, clouds = o.clouds || 0;
    var u = { uTime: uTime, uTop: { value: col(o.top, 0x1d3f8a) }, uHor: { value: col(o.horizon, 0xa9c6e8) }, uGnd: { value: col(o.ground, 0x2a2620) }, uSun: { value: vec3(o.sunDir, [0.3, 0.5, -0.8]).normalize() },
      uSunC: { value: col(o.sunColor, 0xfff1dc) }, uSunS: { value: o.sunSize == null ? 0.03 : o.sunSize }, uStars: { value: o.stars || 0 }, uClouds: { value: clouds } };
    var mat = new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, depthTest: true, depthWrite: true, fog: false, defines: clouds > 0 || o.cloudsLater ? { CLOUDS: 1 } : {},
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec3 wp = mat3(modelMatrix) * position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * wp, 1.0); }',
      fragmentShader: 'varying vec3 vD; uniform float uTime; uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uGnd; uniform vec3 uSun; uniform vec3 uSunC; uniform float uSunS; uniform float uStars; uniform float uClouds;\n' + NOISE +
        'float fxH3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }\n' +
        'void main(){ vec3 d = normalize(vD); float h = d.y; vec3 c = mix(uHor, uTop, pow(clamp(h, 0.0, 1.0), 0.42)); c = mix(c, uGnd, smoothstep(0.0, -0.12, h)); c += uHor * 0.18 * exp(-abs(h) * 14.0);' +
        ' float sd = max(dot(d, uSun), 0.0); float up = smoothstep(-0.06, 0.02, h);\n' +
        '#ifdef CLOUDS\n vec2 cu = d.xz / (h + 0.18) * 0.9 + uTime * 0.004; float cn = fxN(cu) * 0.5 + fxN(cu * 2.1 + 3.0) * 0.28 + fxN(cu * 4.3 + 7.0) * 0.14 + fxN(cu * 9.0) * 0.08;' +
        ' float cl = smoothstep(1.0 - uClouds * 0.75, 1.15 - uClouds * 0.6, cn + 0.25) * smoothstep(0.0, 0.14, h) * smoothstep(0.0, 0.06, uClouds); vec3 cc = mix(uHor * 0.9 + 0.08, vec3(1.0), 0.45) * (0.55 + 0.45 * fxN(cu * 3.0 + 1.5)) + uSunC * pow(sd, 6.0) * 0.5; c = mix(c, cc, cl * 0.9);\n#else\n float cl = 0.0;\n#endif\n' +
        ' if (uStars > 0.0) { vec3 g = floor(d * 150.0), f = fract(d * 150.0) - 0.5; float s = fxH3(g); float st = step(0.985, s) * smoothstep(0.3, 0.0, length(f - (vec3(fxH3(g + 1.0), fxH3(g + 2.0), fxH3(g + 3.0)) - 0.5) * 0.4)); c += vec3(0.9, 0.95, 1.0) * st * (0.5 + 30.0 * (s - 0.985)) * uStars * smoothstep(-0.02, 0.45, h) * (1.0 - cl); }' +
        ' float disc = smoothstep(cos(uSunS) - 0.0004, cos(uSunS * 0.85) + 0.00005, sd); c += uSunC * (disc * 1.6 * (1.0 - cl * 0.8) + pow(sd, 200.0) * 0.3 + pow(sd, 12.0) * 0.1) * up;' +
        ' gl_FragColor = vec4(c, 1.0); }' });
    var g = new THREE.SphereGeometry(R, 32, 20), m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = -900; m.name = 'fx:skyDome';
    return {
      object: m, uniforms: u,
      set: function (s) {
        if (!s) return;
        if (s.top != null) u.uTop.value.set(hex(s.top)); if (s.horizon != null) u.uHor.value.set(hex(s.horizon)); if (s.ground != null) u.uGnd.value.set(hex(s.ground));
        if (s.sunDir) u.uSun.value.copy(vec3(s.sunDir)).normalize(); if (s.sunColor != null) u.uSunC.value.set(hex(s.sunColor)); if (s.sunSize != null) u.uSunS.value = s.sunSize;
        if (s.stars != null) u.uStars.value = s.stars; if (s.clouds != null) { u.uClouds.value = s.clouds; if (s.clouds > 0 && !mat.defines.CLOUDS) { mat.defines.CLOUDS = 1; mat.needsUpdate = true; } }
      },
      dispose: function () { g.dispose(); mat.dispose(); detach(m); }
    };
  };
  fx.setFog = function (color, near, far) {
    if (!HR.scene) return;
    var c = hex(color, 0x8899aa);
    if (HR.scene.fog && HR.scene.fog.isFog) { HR.scene.fog.color.set(c); HR.scene.fog.near = near == null ? 10 : near; HR.scene.fog.far = far == null ? 400 : far; }
    else HR.scene.fog = new THREE.Fog(c, near == null ? 10 : near, far == null ? 400 : far);
  };
  fx.clearFog = function () { if (HR.scene) HR.scene.fog = null; };

  // ================================================================== GEOMETRI
  var GEO = fx.geo, _m4 = new THREE.Matrix4(), _n3 = new THREE.Matrix3(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion();
  GEO.merge = function (list) {
    var nV = 0, nI = 0, hasC = false, i, it, g;
    for (i = 0; i < list.length; i++) { it = list[i]; g = it && it.geometry; if (!g || !g.attributes || !g.attributes.position) continue; var cnt = g.attributes.position.count; nV += cnt; nI += g.index ? g.index.count : cnt; if (it.color != null || g.attributes.color) hasC = true; }
    var P = new Float32Array(nV * 3), N = new Float32Array(nV * 3), UV = new Float32Array(nV * 2), C = hasC ? new Float32Array(nV * 3) : null, I = nV > 65535 ? new Uint32Array(nI) : new Uint16Array(nI), vo = 0, io = 0;
    for (i = 0; i < list.length; i++) {
      it = list[i]; g = it && it.geometry; if (!g || !g.attributes || !g.attributes.position) continue;
      var m = it.matrix;
      if (!m) {
        var ps = it.position, rt = it.rotation, sc = it.scale;
        _p.set(ps ? ps[0] || ps.x || 0 : 0, ps ? ps[1] || ps.y || 0 : 0, ps ? ps[2] || ps.z || 0 : 0);
        if (rt) _e.set(rt[0] || rt.x || 0, rt[1] || rt.y || 0, rt[2] || rt.z || 0); else _e.set(0, 0, 0);
        if (sc == null) _s.set(1, 1, 1); else if (typeof sc === 'number') _s.set(sc, sc, sc); else _s.set(sc[0] || sc.x || 1, sc[1] || sc.y || 1, sc[2] || sc.z || 1);
        m = _m4.compose(_p, _q.setFromEuler(_e), _s);
      }
      _n3.getNormalMatrix(m);
      var e = m.elements, ne = _n3.elements, pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv, ca = g.attributes.color, n = pa.count, v, uvT = it.uv, cr = 1, cg = 1, cb = 1;
      if (it.color != null) { _c.set(hex(it.color)); cr = _c.r; cg = _c.g; cb = _c.b; }
      for (v = 0; v < n; v++) {
        var x = pa.getX(v), y = pa.getY(v), z = pa.getZ(v), o3 = (vo + v) * 3, o2 = (vo + v) * 2;
        P[o3] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[o3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P[o3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        if (na) { x = na.getX(v); y = na.getY(v); z = na.getZ(v); var nx = ne[0] * x + ne[3] * y + ne[6] * z, ny = ne[1] * x + ne[4] * y + ne[7] * z, nz = ne[2] * x + ne[5] * y + ne[8] * z, il = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); N[o3] = nx * il; N[o3 + 1] = ny * il; N[o3 + 2] = nz * il; }
        else N[o3 + 1] = 1;
        if (ua) { var uu = ua.getX(v), vv = ua.getY(v); if (uvT) { uu = uu * uvT[0] + (uvT[2] || 0); vv = vv * uvT[1] + (uvT[3] || 0); } UV[o2] = uu; UV[o2 + 1] = vv; }
        if (C) { C[o3] = cr * (ca ? ca.getX(v) : 1); C[o3 + 1] = cg * (ca ? ca.getY(v) : 1); C[o3 + 2] = cb * (ca ? ca.getZ(v) : 1); }
      }
      if (g.index) { var ia = g.index.array, ni = g.index.count; for (v = 0; v < ni; v++) I[io + v] = ia[v] + vo; io += ni; }
      else { for (v = 0; v < n; v++) I[io + v] = vo + v; io += n; }
      vo += n;
    }
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3)); out.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
    if (C) out.setAttribute('color', new THREE.BufferAttribute(C, 3));
    out.setIndex(new THREE.BufferAttribute(I, 1)); out.computeBoundingSphere(); out.computeBoundingBox();
    return out;
  };
  GEO.box = function (w, h, d, o) {
    var g = new THREE.BoxGeometry(w, h, d), k = (o && o.uvScale) || 1, p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (var i = 0; i < p.count; i++) {
      var x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i), u, v;
      if (Math.abs(nx) > 0.5) { u = (nx > 0 ? -z : z) + d / 2; v = y + h / 2; }
      else if (Math.abs(ny) > 0.5) { u = x + w / 2; v = (ny > 0 ? -z : z) + d / 2; }
      else { u = (nz > 0 ? x : -x) + w / 2; v = y + h / 2; }
      uv.setXY(i, u * k, v * k);
    }
    return g;
  };
  GEO.plane = function (w, d, o) {
    var k = (o && o.uvScale) || 1, g = new THREE.BufferGeometry(), vert = o && o.vertical;
    var P = vert ? [-w / 2, 0, 0, w / 2, 0, 0, w / 2, d, 0, -w / 2, d, 0] : [-w / 2, 0, d / 2, w / 2, 0, d / 2, w / 2, 0, -d / 2, -w / 2, 0, -d / 2], nn = vert ? [0, 0, 1] : [0, 1, 0];
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn.concat(nn, nn, nn), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, w * k, 0, w * k, d * k, 0, d * k], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); g.computeBoundingSphere();
    return g;
  };
  GEO.roomShell = function (o) {
    o = o || {};
    var w = o.w || 6, h = o.h || 2.8, d = o.d || 6, t = o.thickness || 0.2, og = o.origin || [0, 0, 0], ox = og[0] || 0, oy = og[1] || 0, oz = og[2] || 0;
    var walls = [], trim = [], floor = [], cols = [], doorsOut = [], tmp = [], i;
    var defs = { n: { L: w + 2 * t, ax: 'x', c: -d / 2 - t / 2, sign: -1 }, s: { L: w + 2 * t, ax: 'x', c: d / 2 + t / 2, sign: 1 }, e: { L: d, ax: 'z', c: w / 2 + t / 2, sign: 1 }, w: { L: d, ax: 'z', c: -w / 2 - t / 2, sign: -1 } };
    function piece(key, a0, a1, y0, y1) {          // en väggbit längs väggens axel a0..a1, höjd y0..y1
      if (a1 - a0 < 0.005 || y1 - y0 < 0.005) return;
      var D = defs[key], len = a1 - a0, mid = (a0 + a1) / 2, g, px, pz, uo;
      if (D.ax === 'x') { g = GEO.box(len, y1 - y0, t); px = mid; pz = D.c; uo = key === 'n' ? a0 + D.L / 2 : D.L / 2 - a1; cols.push([ox + a0, oy + y0, oz + D.c - t / 2, ox + a1, oy + y1, oz + D.c + t / 2]); }
      else { g = GEO.box(t, y1 - y0, len); px = D.c; pz = mid; uo = key === 'e' ? a0 + D.L / 2 : D.L / 2 - a1; cols.push([ox + D.c - t / 2, oy + y0, oz + a0, ox + D.c + t / 2, oy + y1, oz + a1]); }
      tmp.push(g); walls.push({ geometry: g, position: [ox + px, oy + (y0 + y1) / 2, oz + pz], uv: [1, 1, uo, y0] });
    }
    function bar(key, a0, a1, y0, y1, depth) {     // list/karm på väggens insida
      var D = defs[key], len = a1 - a0, mid = (a0 + a1) / 2, inner = D.c - D.sign * (t / 2 + depth / 2), g;
      if (len < 0.005) return;
      if (D.ax === 'x') { g = GEO.box(len, y1 - y0, depth); trim.push({ geometry: g, position: [ox + mid, oy + (y0 + y1) / 2, oz + inner] }); }
      else { g = GEO.box(depth, y1 - y0, len); trim.push({ geometry: g, position: [ox + inner, oy + (y0 + y1) / 2, oz + mid] }); }
      tmp.push(g);
    }
    ['n', 's', 'e', 'w'].forEach(function (key) {
      var D = defs[key], half = D.L / 2, lim = (D.ax === 'x' ? w : d) / 2, ds = (o.doors || []).filter(function (q) { return q.wall === key; }).map(function (q) {
        var dw = q.w || 1.2, dh = Math.min(q.h || 2.1, h), x = U.clamp(q.x || 0, -lim + dw / 2, lim - dw / 2); return { a0: x - dw / 2, a1: x + dw / 2, h: dh, x: x, w: dw };
      }).sort(function (A, B) { return A.a0 - B.a0; });
      var cur = -half, sk = -lim;
      for (i = 0; i < ds.length; i++) {
        var q = ds[i]; if (q.a0 < cur) continue;
        piece(key, cur, q.a0, 0, h); piece(key, q.a0, q.a1, q.h, h); cur = q.a1;
        bar(key, sk, q.a0 - 0.07, 0, 0.1, 0.02); sk = q.a1 + 0.07;
        bar(key, q.a0 - 0.07, q.a0, 0, q.h + 0.07, 0.03); bar(key, q.a1, q.a1 + 0.07, 0, q.h + 0.07, 0.03); bar(key, q.a0, q.a1, q.h, q.h + 0.07, 0.03);
        var fg = D.ax === 'x' ? GEO.plane(q.w, t) : GEO.plane(t, q.w); tmp.push(fg);
        floor.push({ geometry: fg, position: D.ax === 'x' ? [ox + q.x, oy, oz + D.c] : [ox + D.c, oy, oz + q.x] });
        var pos = D.ax === 'x' ? new THREE.Vector3(ox + q.x, oy, oz + D.c) : new THREE.Vector3(ox + D.c, oy, oz + q.x);
        doorsOut.push({ wall: key, position: pos, w: q.w, h: q.h, normal: D.ax === 'x' ? new THREE.Vector3(0, 0, D.sign) : new THREE.Vector3(D.sign, 0, 0) });
      }
      piece(key, cur, half, 0, h); bar(key, sk, lim, 0, 0.1, 0.02);
    });
    var fg0 = GEO.plane(w, d), cg0 = GEO.plane(w, d); tmp.push(fg0, cg0);
    floor.push({ geometry: fg0, position: [ox, oy, oz], uv: [1, 1, 0, 0] });
    var shell = {
      floor: o.floor === false ? null : GEO.merge(floor),
      ceiling: o.ceiling === false ? null : GEO.merge([{ geometry: cg0, position: [ox, oy + h, oz], rotation: [Math.PI, 0, 0] }]),
      walls: GEO.merge(walls), trim: GEO.merge(trim), colliders: cols, doors: doorsOut,
      floorCollider: [ox - w / 2 - t, oy - 0.2, oz - d / 2 - t, ox + w / 2 + t, oy, oz + d / 2 + t],
      ceilingCollider: [ox - w / 2 - t, oy + h, oz - d / 2 - t, ox + w / 2 + t, oy + h + 0.2, oz + d / 2 + t],
      mesh: function (mats) {
        mats = mats || {}; var grp = new THREE.Group();
        if (shell.floor) grp.add(new THREE.Mesh(shell.floor, mats.floor || M.deck()));
        grp.add(new THREE.Mesh(shell.walls, mats.walls || M.panel()));
        if (shell.ceiling) grp.add(new THREE.Mesh(shell.ceiling, mats.ceiling || M.metal()));
        if (shell.trim.attributes.position.count) grp.add(new THREE.Mesh(shell.trim, mats.trim || M.metal({ brushed: true })));
        return grp;
      }
    };
    for (i = 0; i < tmp.length; i++) tmp[i].dispose();
    return shell;
  };
  GEO.label = function (text, o) {
    o = o || {};
    var color = typeof o.color === 'string' ? o.color : css(o.color, 0xe9e6dc), bg = o.bg == null ? null : (typeof o.bg === 'string' ? o.bg : css(o.bg)), size = o.size || 0.25;
    var key = 'label|' + text + '|' + color + '|' + bg + '|' + (o.border ? 1 : 0) + '|' + (o.align || '') + '|' + (o.font || '') + '|' + (o.weight || '') + '|' + (o.sprite ? 1 : 0);
    var rec = cached(key, function () {
      var tc = textCanvas(text, { color: color, bg: bg, border: o.border, align: o.align, font: o.font, weight: o.weight }), t = new THREE.CanvasTexture(tc.canvas); t.anisotropy = 4;
      var mat = o.sprite ? new THREE.SpriteMaterial({ map: t, transparent: !bg, depthWrite: !!bg }) : new THREE.MeshBasicMaterial({ map: t, transparent: !bg, depthWrite: !!bg, side: THREE.DoubleSide });
      return { mat: mat, tc: tc, geos: {} };
    });
    var hM = size * rec.tc.heightLines, wM = hM * rec.tc.aspect;
    if (o.sprite) { var sp = new THREE.Sprite(rec.mat); sp.scale.set(wM, hM, 1); return sp; }
    var g = rec.geos[size] || (rec.geos[size] = new THREE.PlaneGeometry(wM, hM)), m = new THREE.Mesh(g, rec.mat);
    m.userData.width = wM; m.userData.height = hM; return m;
  };
  GEO.billboardSprite = function (drawFn, o) {
    o = o || {};
    var w = o.w || 128, h = o.h || 128, c = cv(w, h); try { drawFn(c, w, h); } catch (e) { HR.fail('fx.billboardSprite', e); }
    var t = new THREE.CanvasTexture(c.canvas), m = new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    var s = new THREE.Sprite(m), k = o.size || 1; s.scale.set(k * w / h, k, 1); return s;
  };

  // ================================================================== modul
  HR.register({
    id: 'fxkit',
    init: function () {
      HR.bus.on('place:exit', function () { fx.clearFog(); });
    },
    update: function (dt, t) {
      frameNo++; uTime.value = t % 3600;
      if (HR.renderer && HR.camera) uPx.value = HR.renderer.domElement.height * 0.5 * HR.camera.projectionMatrix.elements[5];
      fx.updateScreens(dt, t);
      for (var i = effects.length - 1; i >= 0; i--) { var e = effects[i]; if (e && e.update && e.object.parent) e.update(dt, t); }
    }
  });
})();
