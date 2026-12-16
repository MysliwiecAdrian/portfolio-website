// window.SolarScene: the 3D solar system (three.js r128).
(function () {
  "use strict";
  var TAU = Math.PI * 2, RAD = Math.PI / 180;
  var FOV = 45, TAN = Math.tan(FOV / 2 * RAD), FLIGHT = 1.6;
  var RING_IN = 1.28, RING_OUT = 1.88; // in planet radii

  // Per look: start = angle on the orbit at load (0 right, 90 back, 270 front as seen in the overview),
  // period = seconds per orbit, spin = seconds per turn, grow = extra size in the overview [side, top],
  // open/roll = how far the equator/moon plane tips toward the focused camera, and its slant on screen.
  // near = true size when focused: the innermost planet is small so the camera can stay clear of the sun.
  // mo = how far the moon orbits shrink in the overview (1 = full size), chosen so moons clear the planet and rings.
  var LOOKS = {
    sun:    { start: 0,   period: 1,    spin: 260, grow: [1, 1.1],     open: 12, roll: -8 },
    rocky:  { start: 205, period: 48,   spin: 130, near: 0.55, grow: [3.4, 3.4],   open: 45, roll: -10, atmo: null },
    ocean:  { start: 318, period: 75,   face: 1.9, spin: 170, grow: [1.8, 1.8],     open: 18, roll: -16, atmo: [0x7db4ff, 1.0] },
    desert: { start: 62,  period: 105,  spin: 120, grow: [1.6, 1.6],   open: 45, roll: 9,   atmo: [0xe2a27a, 0.35] },
    ringed: { start: 346, period: 160,  face: -3.0, spin: 160,  grow: [1.15, 1.15], open: 37, roll: -14, mo: 0.95, atmo: [0xf2dcb4, 0.5] },
    ice:    { start: 247, period: 220,  spin: 100, grow: [2.25, 2.25],     open: 20, roll: 20,  atmo: [0xb4f0ff, 0.9] }
  };
  var SAMPLES = 36, COS_T = [], SIN_T = [];
  for (var q = 0; q < SAMPLES; q++) { COS_T.push(Math.cos(q / SAMPLES * 2 * Math.PI)); SIN_T.push(Math.sin(q / SAMPLES * 2 * Math.PI)); }
  var FALLBACK = { sun: 0xffe2a8, rocky: 0x8d857b, ocean: 0x2a5d92, desert: 0xb4623a, ringed: 0xd9c19a, ice: 0xb5dbe2, moon: 0x9c978f };
  var MOON_TINTS = ["#b9b2a6", "#a39a8e", "#c2a88a", "#9aa3a8", "#c7c0b4", "#a88d78"];

  var BODY_V = [
    "varying vec3 vN; varying vec3 vW; varying vec2 vUv;",
    "void main(){ vUv=uv; vN=normalize(mat3(modelMatrix)*normal);",
    "vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }"
  ].join("\n");

  var SUN_F = [
    "uniform sampler2D map; uniform float time; uniform float hasMap; varying vec3 vN; varying vec3 vW; varying vec2 vUv;",
    "void main(){",
    " vec2 warp=0.004*vec2(sin(vUv.y*38.0+time*0.22),sin(vUv.x*50.265+time*0.17));",
    " vec3 t=mix(vec3(0.95,0.72,0.4), texture2D(map,vUv+warp).rgb, hasMap);",
    " float mu=clamp(dot(normalize(vN),normalize(cameraPosition-vW)),0.0,1.0);",
    " float l=dot(t,vec3(0.3,0.59,0.11));",
    // keep granulation, lift toward white-gold, darken and warm the limb
    " vec3 c=mix(t,vec3(1.0,0.93,0.77)*(0.74+0.46*l),0.7);",
    " c*=mix(vec3(0.98,0.66,0.34),vec3(1.07,1.04,0.98),pow(mu,0.55));",
    " c+=vec3(1.0,0.72,0.36)*0.22*pow(1.0-mu,3.0);",
    " gl_FragColor=vec4(min(c,vec3(1.0)),1.0); }"
  ].join("\n");

  // Shell slightly larger than the planet: brightest at the planet's limb, fading outward to nothing.
  var ATMO_F = [
    "uniform vec3 color; uniform float power; uniform float edge; varying vec3 vN; varying vec3 vW;",
    "void main(){ vec3 n=normalize(vN); float mu=clamp(dot(n,normalize(cameraPosition-vW)),0.0,1.0);",
    " float a=mu<edge ? pow(mu/edge,2.2) : pow(1.0-(mu-edge)/(1.0-edge),5.0);",
    " float day=smoothstep(-0.28,0.65,dot(n,normalize(-vW)));",
    " gl_FragColor=vec4(color*a*day*power,1.0); }"
  ].join("\n");

  var RING_V = "varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }";
  var RING_F = [
    "uniform sampler2D map; uniform vec3 sun; uniform float fill; varying vec3 vP;",
    "void main(){ float r=length(vP.xz);",
    " vec4 t=texture2D(map,vec2((r-" + RING_IN.toFixed(3) + ")/" + (RING_OUT - RING_IN).toFixed(3) + ",0.5));",
    // soft shadow of the planet (unit sphere at the origin) across the rings
    " float along=dot(vP,sun); float miss=length(vP-sun*along);",
    " float lit=along<0.0 ? smoothstep(0.965,1.035,miss) : 1.0;",
    " gl_FragColor=vec4(t.rgb*(0.10+fill*0.25+0.95*lit),t.a); if(gl_FragColor.a<0.004) discard; }"
  ].join("\n");

  var STAR_V = [
    "attribute float size; attribute vec3 tint; uniform float dpr; varying vec3 vC; varying float vS;",
    "void main(){ vC=tint; vS=size*dpr; gl_PointSize=max(vS,1.0); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }"
  ].join("\n");
  var STAR_F = [
    "varying vec3 vC; varying float vS;",
    "void main(){ float d=length(gl_PointCoord-0.5)*2.0; float a=vS<2.2 ? 1.0 : smoothstep(1.0,0.15,d);",
    " gl_FragColor=vec4(vC*a,1.0); }"
  ].join("\n");

  function rng(s) { return function () { s = (s + 0x6D2B79F5) | 0; var t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function mix(a, b, t) { return a + (b - a) * t; }
  function wrap(a) { return a - TAU * Math.round(a / TAU); }

  function hasWebGL() {
    try {
      var c = document.createElement("canvas");
      var gl = c.getContext("webgl") || c.getContext("experimental-webgl");
      if (!gl) return false;
      var ext = gl.getExtension("WEBGL_lose_context");
      if (ext) ext.loseContext();
      return true;
    } catch (e) { return false; }
  }

  function create(opts) {
    var T = window.THREE;
    if (!T || !opts || !opts.canvas || !opts.data || !hasWebGL()) return null;
    var canvas = opts.canvas, reduced = !!opts.reduced, src = opts.textures || window.SolarTextures;
    var renderer;
    try { renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: "high-performance" }); }
    catch (e) { return null; }
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.setClearColor(0x08090c, 1);

    var scene = new T.Scene();
    var camera = new T.PerspectiveCamera(FOV, 1, 0.1, 1500);
    var trash = []; // everything with a dispose()
    function keep(o) { trash.push(o); return o; }

    // ---------- textures ----------
    var aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    function tex(cv, colour) {
      if (!cv) return null;
      var t = keep(new T.CanvasTexture(cv));
      t.wrapS = T.RepeatWrapping; t.anisotropy = aniso;
      if (colour) t.encoding = T.sRGBEncoding;
      return t;
    }
    function flat(look) { return new T.Color(FALLBACK[look] || FALLBACK.moon).convertSRGBToLinear(); }
    function make(look, o) { try { return (src && src.make(look, o)) || {}; } catch (e) { return {}; } }
    var small = Math.min(window.innerWidth || 1024, window.innerHeight || 1024) < 600;
    var texSize = small ? 768 : 1024; // phones draw planets smaller and have slower processors

    // ---------- light ----------
    // No decay, so the outer planets are lit as well as the inner ones.
    var sunLight = new T.PointLight(0xfff3e0, 1.2, 0, 0);
    scene.add(sunLight, new T.AmbientLight(0x8b97ad, 0.014));
    // Weak light from the viewer: keeps planets on the near side legible in the overview, off when focused.
    var fill = new T.DirectionalLight(0xdfe6f2, 0);
    scene.add(fill, fill.target);

    // ---------- stars ----------
    var sky = new T.Group(); scene.add(sky);
    var dpr = { value: 1 };
    (function () {
      var r = rng(90210), count = small ? 2600 : 4200, pos = [], tint = [], size = [];
      var pole = new T.Vector3(0.42, 0.78, -0.46).normalize(), v = new T.Vector3();
      while (size.length < count) {
        var z = r() * 2 - 1, a = r() * TAU, q = Math.sqrt(1 - z * z);
        v.set(q * Math.cos(a), z, q * Math.sin(a));
        var band = Math.exp(-Math.pow(v.dot(pole) / 0.2, 2));
        if (r() > 0.34 + 0.66 * band) continue; // denser toward a faint galactic band
        var m = r(), b, s;
        if (m < 0.8) { b = 0.12 + 0.26 * r(); s = 1; }
        else if (m < 0.965) { b = 0.4 + 0.36 * r(); s = 1.35; }
        else if (m < 0.994) { b = 0.72 + 0.28 * r(); s = 2.4; }
        else { b = 1; s = 3.6; }
        var k = r(), warm = k < 0.3 ? [1, 0.88, 0.74] : k > 0.75 ? [0.8, 0.89, 1] : [1, 0.98, 0.95];
        pos.push(v.x * 700, v.y * 700, v.z * 700); tint.push(b * warm[0], b * warm[1], b * warm[2]); size.push(s);
      }
      var g = keep(new T.BufferGeometry());
      g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      g.setAttribute("tint", new T.Float32BufferAttribute(tint, 3));
      g.setAttribute("size", new T.Float32BufferAttribute(size, 1));
      var p = new T.Points(g, keep(new T.ShaderMaterial({ uniforms: { dpr: dpr }, vertexShader: STAR_V, fragmentShader: STAR_F, depthWrite: false, blending: T.AdditiveBlending, transparent: true })));
      p.frustumCulled = false; p.renderOrder = -10; sky.add(p);
    })();

    // ---------- bodies ----------
    var sphere = keep(new T.SphereGeometry(1, 96, 64)), moonSphere = keep(new T.SphereGeometry(1, 32, 22));
    var jobs = [], bodies = [], byId = {}, sunUniforms, moonSerial = 0;
    var Y = new T.Vector3(0, 1, 0);

    // Focused camera direction from the planet, in the planet's own rotating frame (the sun lies along -X).
    // Everything is fixed in that frame, so the framing and the terminator stay the same all along the orbit.
    function viewDir(phase, el) {
      return new T.Vector3(-Math.cos(phase * RAD) * Math.cos(el * RAD), Math.sin(el * RAD), Math.sin(phase * RAD) * Math.cos(el * RAD));
    }
    // Orientation whose +Y axis tips toward the camera by `open` and slants by `roll` on screen.
    function tiltFor(dir, open, roll) {
      var right = new T.Vector3().crossVectors(Y, dir).normalize(), up = new T.Vector3().crossVectors(dir, right);
      var o = open * RAD, r = roll * RAD;
      var n = new T.Vector3().addScaledVector(right, Math.sin(r) * Math.cos(o)).addScaledVector(up, Math.cos(r) * Math.cos(o)).addScaledVector(dir, Math.sin(o));
      return new T.Quaternion().setFromUnitVectors(Y, n.normalize());
    }

    opts.data.bodies.forEach(function (d) {
      var L = LOOKS[d.look] || LOOKS.rocky, isSun = d.look === "sun";
      var b = { id: d.id, look: d.look, L: L, R: d.size * (L.near || 1), orbit: d.orbit, isSun: isSun, angle: L.start * RAD, moons: [], byMoon: {}, scale: 1, world: new T.Vector3(), hover: 0 };
      b.dir = isSun ? new T.Vector3(-0.2, 0.46, 0.87).normalize() : viewDir(d.orbit < 12 ? 60 : 66, 13);
      b.pivot = new T.Group(); scene.add(b.pivot);
      b.system = new T.Group(); b.system.position.x = d.orbit; b.pivot.add(b.system);
      b.tilt = new T.Group(); b.tilt.quaternion.copy(tiltFor(b.dir, L.open, L.roll)); b.system.add(b.tilt);

      // plain colour until the texture has been drawn
      var plain = new T.Mesh(sphere, keep(new T.MeshStandardMaterial({ color: flat(d.look), roughness: 0.95, metalness: 0 })));
      b.tilt.add(plain);
      function build() {
        var t = isSun ? {} : make(d.look, { size: texSize });
        var map = tex(t.map, !isSun), mat;
        if (isSun) {
          // sampled raw and written raw, so it stays in display space
          sunUniforms = { map: { value: map }, time: { value: 0 }, hasMap: { value: map ? 1 : 0 } };
          mat = keep(new T.ShaderMaterial({ uniforms: sunUniforms, vertexShader: BODY_V, fragmentShader: SUN_F }));
        } else {
          mat = keep(new T.MeshStandardMaterial({ map: map, color: map ? 0xffffff : flat(d.look), roughness: d.look === "ice" ? 0.62 : 0.94, metalness: 0 }));
          if (t.bump) { mat.bumpMap = tex(t.bump, false); mat.bumpScale = 0.014 * b.R; }
        }
        b.mesh = new T.Mesh(sphere, mat); b.tilt.add(b.mesh);

        if (d.look === "ocean") mat.onBeforeCompile = function (s) { // sun glint on water only
          s.fragmentShader = s.fragmentShader.replace("#include <roughnessmap_fragment>",
            "#include <roughnessmap_fragment>\nroughnessFactor=mix(0.95,0.46,smoothstep(0.02,0.12,diffuseColor.b-diffuseColor.r));");
        };

        if (t.clouds) {
          b.clouds = new T.Mesh(sphere, keep(new T.MeshLambertMaterial({ map: tex(t.clouds, true), transparent: true, depthWrite: false })));
          b.clouds.scale.setScalar(1.012); b.tilt.add(b.clouds);
        }
        if (L.atmo) {
          var shell = 1.045;
          b.atmo = new T.Mesh(sphere, keep(new T.ShaderMaterial({
            uniforms: { color: { value: new T.Color(L.atmo[0]) }, power: { value: L.atmo[1] }, edge: { value: Math.sqrt(1 - 1 / (shell * shell)) } },
            vertexShader: BODY_V, fragmentShader: ATMO_F, transparent: true, depthWrite: false, blending: T.AdditiveBlending })));
          b.atmo.scale.setScalar(shell); b.atmo.renderOrder = 3; b.tilt.add(b.atmo);
        }

        if (d.look === "ringed") {
          var strip = null; try { strip = src.ring({ size: 1024 }); } catch (e) {}
          var rt = tex(strip, false);
          if (rt) {
            rt.wrapS = T.ClampToEdgeWrapping; rt.anisotropy = 1; // anisotropic sampling shimmers on a strip
            var g = keep(new T.RingGeometry(RING_IN, RING_OUT, 144, 1)); g.rotateX(-Math.PI / 2);
            b.ringU = { map: { value: rt }, sun: { value: new T.Vector3() }, fill: { value: 0 } };
            b.rings = new T.Mesh(g, keep(new T.ShaderMaterial({ uniforms: b.ringU, vertexShader: RING_V, fragmentShader: RING_F, side: T.DoubleSide, transparent: true, depthWrite: false })));
            b.rings.renderOrder = 2; b.tilt.add(b.rings);
            // and the rings' shadow across the planet
            b.shadowU = { ringMap: { value: rt }, ringSun: { value: new T.Vector3() } };
            mat.onBeforeCompile = function (s) {
              s.uniforms.ringMap = b.shadowU.ringMap; s.uniforms.ringSun = b.shadowU.ringSun;
              s.vertexShader = "varying vec3 vObj;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvObj=position;");
              s.fragmentShader = "varying vec3 vObj; uniform sampler2D ringMap; uniform vec3 ringSun;\n" + s.fragmentShader.replace("#include <lights_fragment_end>",
                "#include <lights_fragment_end>\n{ float k=-vObj.y/ringSun.y; if(k>0.0){ float rr=(length((vObj+ringSun*k).xz)-" + RING_IN.toFixed(3) + ")/" + (RING_OUT - RING_IN).toFixed(3) +
                "; float a=rr>0.0&&rr<1.0 ? texture2D(ringMap,vec2(rr,0.5)).a : 0.0; reflectedLight.directDiffuse*=1.0-0.72*a; } }");
            };
          }
        }

        b.tilt.remove(plain);
      }
      if (isSun) {
        build();
        jobs.push({ body: b, run: function () {
          var m = tex(make("sun", { size: texSize }).map, false);
          if (m) { sunUniforms.map.value = m; sunUniforms.hasMap.value = 1; }
        } });
      } else jobs.push({ body: b, run: build });

      // Moons share one angular speed per planet, so they keep their spacing and never meet. The plane is
      // tipped toward the camera enough that no moon goes behind the planet, and it clears the rings.
      var n = d.moons.length, giant = d.look === "ringed";
      d.moons.forEach(function (id, i) {
        var r = giant ? 2.2 + 0.4 * ((i * 2) % 5) / 4 : 1.94 + (n > 1 ? 0.14 * i / (n - 1) : 0);
        var size = (giant ? [0.15, 0.125, 0.14, 0.12, 0.135][i % 5] : [0.2, 0.17, 0.185][i % 3]);
        var look = { size: 256, seed: 11 + moonSerial * 7, tint: MOON_TINTS[moonSerial % MOON_TINTS.length] };
        moonSerial++;
        var mm = keep(new T.MeshStandardMaterial({ color: flat("moon"), roughness: 0.96, metalness: 0 }));
        var o = { id: id, r: r, size: size, phase: (i / n) * TAU + (giant ? 0.35 : 0.7), mesh: new T.Mesh(moonSphere, mm), on: 0, pos: new T.Vector3() };
        o.mesh.rotation.y = i * 1.7; b.tilt.add(o.mesh); b.moons.push(o); b.byMoon[id] = o;
        jobs.push({ body: b, moon: true, run: function () {
          var mt = make("moon", look);
          if (mt.map) { mm.map = tex(mt.map, true); mm.color.set(0xffffff); }
          if (mt.bump) { mm.bumpMap = tex(mt.bump, false); mm.bumpScale = 0.014 * b.R * o.size; }
          mm.needsUpdate = true;
        } });
      });
      b.moonPeriod = giant ? 210 : 170;
      // overview reach in scene units, per layout [side, top]: planet radius x outermost of (1, rings, moon orbits)
      b.mo = L.mo || 0.72;
      var outer = giant ? RING_OUT : 1;
      b.moons.forEach(function (m) { outer = Math.max(outer, m.r * b.mo + m.size); });
      b.ovReach = [L.grow[0] * b.R * outer, L.grow[1] * b.R * outer];
      // half-width of everything that should fit the column, in planet radii
      b.extent = giant ? [2.65, 2.75] : n ? [2.25, 2.5] : [1.15, 1.15];

      if (!isSun) { // orbit line in the rotating frame: brightest just behind the planet, fading round the loop
        // with a gap around the planet itself, so the line never crosses its face
        var pts = [], cols = [], N = 320, gap = b.R * L.grow[0] * (giant ? RING_OUT : 1) / d.orbit;
        for (var i = 0; i <= N; i++) {
          var a = -i / N * TAU, f = 0.3 + 0.7 * Math.pow(1 - i / N, 2.2), near = Math.min(i, N - i) / N * TAU;
          f *= Math.min(1, Math.max(0, (near - gap * 0.9) / (gap * 0.6)));
          pts.push(Math.cos(a) * d.orbit, 0, -Math.sin(a) * d.orbit); cols.push(f, f, f);
        }
        var og = keep(new T.BufferGeometry());
        og.setAttribute("position", new T.Float32BufferAttribute(pts, 3)); og.setAttribute("color", new T.Float32BufferAttribute(cols, 3));
        b.line = new T.Line(og, keep(new T.LineBasicMaterial({ color: 0xc9c2b4, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending })));
        b.line.renderOrder = -1; b.pivot.add(b.line);
      }
      bodies.push(b); byId[d.id] = b;
    });
    var sun = bodies.filter(function (b) { return b.isSun; })[0] || null;

    if (sun) {
      var gc = null; try { gc = src.glow({ size: 512 }); } catch (e) {}
      if (gc) {
        sun.glow = new T.Sprite(keep(new T.SpriteMaterial({ map: tex(gc, true), transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 1 })));
        sun.glow.renderOrder = -2; scene.add(sun.glow);
      }
    }

    // Highlight ring around the moon being read.
    var haloWide = keep(new T.RingGeometry(0.95, 1, 96)), haloFine = keep(new T.RingGeometry(0.972, 1, 96));
    var halo = new T.Mesh(haloFine, keep(new T.MeshBasicMaterial({ color: 0xfff6e2, transparent: true, depthWrite: false, depthTest: false, side: T.DoubleSide })));
    halo.renderOrder = 5; halo.visible = false; scene.add(halo);

    // ---------- state ----------
    var W = 1, H = 1, layout = "side", time = 0;
    var orbitTime = 0, orbitRate = 1, held = false; // orbit clock: drives planet orbits only; time drives spin and moons
    var focusId = null, moonId = null, hoverId = null, hoverMoon = null;
    var mouse = null; // last mouse position in canvas px, and whether it is over page UI
    var lean = new T.Vector3(), zoom = 0;  // easing toward the highlighted moon, in the planet's frame
    var view = { x: 0.5, y: 0.5, ov: 1 };  // subject centre as a fraction of the viewport, and "overview-ness"
    var flight = null, dead = false, lost = false, raf = 0, last = 0, started = false;
    var vel = new T.Vector3(), spinVel = new T.Vector3(), prevPos = new T.Vector3(), prevQ = new T.Quaternion();
    var v1 = new T.Vector3(), v2 = new T.Vector3(), q1 = new T.Quaternion(), m1 = new T.Matrix4();
    var end = { pos: new T.Vector3(), q: new T.Quaternion(), x: 0.5, y: 0.5, ov: 1 };

    function moonTarget(out) {
      var b = focusId && byId[focusId], m = b && moonId && b.byMoon[moonId];
      if (!m) { out.set(0, 0, 0); return 0; }
      out.copy(m.pos).applyQuaternion(b.tilt.quaternion).multiplyScalar(b.R * (b.look === "ringed" ? 0.2 : 0.16));
      return 1;
    }

    // Overview framing. Every body's disc is sampled all round its orbit (so every orbital angle is covered),
    // as px from the sun with y down. Result in ovB.
    var ovB = { x0: 0, x1: 0, y0: 0, y1: 0 };
    function ovBounds(d, s, c, li) {
      var F = H / 2 / TAN;
      ovB.x0 = ovB.x1 = ovB.y0 = ovB.y1 = 0;
      for (var i = 0; i < bodies.length; i++) {
        var b = bodies[i], rw = b.ovReach[li], n = b.isSun ? 1 : SAMPLES;
        for (var q = 0; q < n; q++) {
          var x = b.isSun ? 0 : b.orbit * COS_T[q], z = b.isSun ? 0 : b.orbit * SIN_T[q];
          var dep = d - z * c, cx = F * x / dep, cy = F * z * s / dep, rho = F * rw / dep;
          ovB.x0 = Math.min(ovB.x0, cx - rho); ovB.x1 = Math.max(ovB.x1, cx + rho);
          ovB.y0 = Math.min(ovB.y0, cy - rho); ovB.y1 = Math.max(ovB.y1, cy + rho);
        }
      }
    }
    // Band for the overview: under the 72px header, above the 60px bottom strip. The bottom keeps 34px
    // more for the name under the nearest planet. Sides keep 46px for names at the ends of the orbits.
    var OV_TOP = 80, OV_BOTTOM = 94, OV_SIDE = 46, OV_RISE = 0.06; // the sun may sit this far (of H) above the middle
    // Smallest camera distance at which the whole system fits that band (bisection; it only changes with the viewport).
    var fitKey = "", fitVal = null;
    function ovFit(el, li, reach) {
      var key = W + "x" + H + "/" + li;
      if (key === fitKey) return fitVal;
      var s = Math.sin(el), c = Math.cos(el), availY = H - OV_BOTTOM - OV_TOP, halfX = W / 2 - (W < 560 ? 10 : OV_SIDE), rise = 0;
      var lo = reach * c * 1.2 + 2, hi = 1200; // lo: too close to the sun to fit; hi: well inside the far plane
      for (var it = 0; it < 40; it++) {
        var mid = Math.sqrt(lo * hi);
        ovBounds(mid, s, c, li);
        rise = Math.max(0, Math.min(OV_RISE * H, (ovB.y1 + ovB.y0) / 2)); // the near half of the orbits is drawn larger
        if (Math.max(-ovB.x0, ovB.x1) <= halfX && -ovB.y0 <= availY / 2 - rise && ovB.y1 <= availY / 2 + rise) hi = mid; else lo = mid;
      }
      fitKey = key; fitVal = { d: hi, y: (OV_TOP + availY / 2 - rise) / H };
      return fitVal;
    }

    // Where the camera should be right now for the current focus (moves with the planet).
    function solveEnd() {
      var f = H / 2 / TAN, b = focusId && byId[focusId], tgt = v1.set(0, 0, 0), d;
      if (b) {
        // no moons: 0.27 of the height; with moons: as large as fits the right half (planet centre at 0.70)
        var px = layout === "top" ? Math.min((b.look === "ringed" ? 0.09 : 0.115) * H, 0.5 * W / b.extent[1]) : b.moons.length ? 0.19 * W / b.extent[0] : 0.27 * H;
        d = Math.sqrt(Math.pow(f * b.R / Math.max(px, 8), 2) + b.R * b.R) * (1 - 0.1 * zoom);
        if (!b.isSun) tgt.set(b.orbit, 0, 0).add(lean);
        end.pos.copy(b.dir).multiplyScalar(d).add(tgt);
        if (!b.isSun) { tgt.applyAxisAngle(Y, b.angle); end.pos.applyAxisAngle(Y, b.angle); }
        end.x = layout === "top" ? 0.5 : 0.70; end.y = layout === "top" ? 0.21 : 0.5; end.ov = 0;
      } else {
        var top = layout === "top", el = (top ? 72 : 36) * RAD, li = top ? 1 : 0, reach = 48;
        var fit = ovFit(el, li, reach);
        d = fit.d;
        end.pos.set(0, Math.sin(el) * d, Math.cos(el) * d);
        end.x = 0.5; end.y = fit.y; end.ov = 1;
      }
      m1.lookAt(end.pos, tgt, Y); end.q.setFromRotationMatrix(m1);
    }

    function startFlight() {
      solveEnd();
      if (reduced || !started) { flight = null; return; }
      var p = camera.position;
      flight = {
        t: 0, pos: p.clone(), q: camera.quaternion.clone(), vel: vel.clone(), spin: spinVel.clone(),
        x: view.x, y: view.y, ov: view.ov,
        r: Math.hypot(p.x, p.z), a: Math.atan2(p.x, p.z),
        da: wrap(Math.atan2(end.pos.x, end.pos.z) - Math.atan2(p.x, p.z)),
        lift: 0.14 * p.distanceTo(end.pos)
      };
    }

    function placeCamera(dt) {
      solveEnd();
      var p = camera.position;
      if (!flight) {
        p.copy(end.pos); camera.quaternion.copy(end.q); view.x = end.x; view.y = end.y; view.ov = end.ov;
      } else {
        flight.t = Math.min(1, flight.t + dt / FLIGHT);
        var t = flight.t, e = ease(t), carry = t * (1 - t) * (1 - t) * FLIGHT;
        // Swing round the sun in cylindrical coordinates (radius never dips below either end), slightly lifted.
        var da = flight.a + flight.da; da = flight.da = flight.da + wrap(Math.atan2(end.pos.x, end.pos.z) - da);
        var r = mix(flight.r, Math.hypot(end.pos.x, end.pos.z), e), a = flight.a + da * e;
        p.set(Math.sin(a) * r, mix(flight.pos.y, end.pos.y, e) + flight.lift * Math.sin(Math.PI * e), Math.cos(a) * r);
        p.addScaledVector(flight.vel, carry); // keep momentum when a flight is interrupted
        for (var i = 0; i < bodies.length; i++) { // never closer than this to anything
          var b = bodies[i], min = b.R * b.scale * (b.look === "ringed" ? 2.9 : b.isSun ? 1.7 : 2.4);
          v2.subVectors(p, b.world); var dist = v2.length();
          if (dist < min) p.addScaledVector(v2.multiplyScalar(1 / Math.max(dist, 1e-4)), (min - dist));
        }
        camera.quaternion.copy(flight.q).slerp(end.q, e);
        var w = flight.spin.length();
        if (w > 1e-4) camera.quaternion.premultiply(q1.setFromAxisAngle(v2.copy(flight.spin).multiplyScalar(1 / w), w * carry));
        view.x = mix(flight.x, end.x, e); view.y = mix(flight.y, end.y, e); view.ov = mix(flight.ov, end.ov, e);
        if (t >= 1) flight = null;
      }
      if (dt > 0) {
        vel.subVectors(p, prevPos).multiplyScalar(1 / dt);
        q1.copy(prevQ).invert().premultiply(camera.quaternion); if (q1.w < 0) q1.set(-q1.x, -q1.y, -q1.z, -q1.w);
        spinVel.set(q1.x, q1.y, q1.z).multiplyScalar(2 / dt);
      } else { vel.set(0, 0, 0); spinVel.set(0, 0, 0); }
      prevPos.copy(p); prevQ.copy(camera.quaternion);
      camera.setViewOffset(W, H, Math.round((0.5 - view.x) * W * 8) / 8, Math.round((0.5 - view.y) * H * 8) / 8, W, H);
      camera.updateMatrixWorld();
    }

    function animate(dt) {
      var moving = reduced ? 0 : dt, k = reduced ? 1 : 1 - Math.exp(-dt * 3.2);
      // orbits slow to a stop when held, and nearly stop while a planet is focused
      orbitRate = mix(orbitRate, held ? 0 : focusId ? 0.04 : 1, reduced ? 1 : 1 - Math.exp(-dt * 3));
      time += moving; orbitTime += moving * orbitRate;
      for (var i = 0; i < bodies.length; i++) {
        var b = bodies[i];
        b.scale = mix(1, b.L.grow[layout === "top" ? 1 : 0], view.ov);
        if (b.mesh) b.mesh.rotation.y = (time / b.L.spin) * TAU + (b.L.face === undefined ? 1.2 : b.L.face);
        if (b.clouds) b.clouds.rotation.y = (time / b.L.spin) * TAU * 1.25 + 0.4;
        b.tilt.scale.setScalar(b.R * b.scale);
        if (!b.isSun) { b.angle = (b.L.start * RAD + orbitTime / b.L.period * TAU) % TAU; b.pivot.rotation.y = b.angle; }
        b.world.set(b.orbit, 0, 0).applyAxisAngle(Y, b.angle);
        for (var j = 0; j < b.moons.length; j++) {
          var m = b.moons[j], a = m.phase + time / b.moonPeriod * TAU, want = (b.id === focusId && m.id === moonId) ? 1 : 0;
          m.on = Math.abs(want - m.on) < 0.002 ? want : mix(m.on, want, reduced ? 1 : 1 - Math.exp(-dt * 6));
          var mr = m.r * mix(1, b.mo, view.ov); // moon orbits pull in toward the planet in the overview
          m.pos.set(Math.cos(a) * mr, 0, -Math.sin(a) * mr);
          m.mesh.position.copy(m.pos); 
          m.mesh.scale.setScalar(m.size * (1 + 0.22 * m.on));
        }
        if (b.line) {
          b.hover = mix(b.hover, hoverId === b.id ? 1 : 0, reduced ? 1 : 1 - Math.exp(-dt * 9));
          b.line.material.opacity = mix(0.13, 0.42, view.ov) + 0.5 * b.hover * view.ov;
          if (b.id === focusId) b.line.material.opacity *= mix(0.45, 1, view.ov);
        }
      }
      var z = moonTarget(v1); lean.lerp(v1, k); zoom = mix(zoom, z, k);
      if (sunUniforms) sunUniforms.time.value = time;
      if (sun && sun.glow) sun.glow.scale.setScalar(sun.R * sun.scale * mix(5.6, 8, view.ov));
    }

    function dress() { // everything that depends on the final camera
      sky.position.copy(camera.position);
      fill.position.copy(camera.position); fill.intensity = 0.42 * view.ov + 0.005;
      // close to the sun the camera is inside the glow card, so take it away there
      if (sun && sun.glow) sun.glow.material.opacity = Math.min(1, Math.max(0, (camera.position.length() - 14) / 8)) * (focusId && focusId !== sun.id ? view.ov : 1);
      scene.updateMatrixWorld();
      halo.visible = false;
      for (var i = 0; i < bodies.length; i++) {
        var b = bodies[i];
        if (b.rings) {
          b.ringU.sun.value.copy(b.rings.worldToLocal(v1.set(0, 0, 0))).normalize(); b.ringU.fill.value = view.ov;
          b.shadowU.ringSun.value.copy(b.mesh.worldToLocal(v1.set(0, 0, 0))).normalize();
        }
        for (var j = 0; j < b.moons.length; j++) {
          var m = b.moons[j];
          if (m.on > 0.01 && (!halo.visible || m.on > halo.material.opacity)) {
            halo.visible = true; halo.geometry = b.rings ? haloWide : haloFine; halo.material.opacity = m.on;
            m.mesh.getWorldPosition(halo.position); halo.quaternion.copy(camera.quaternion);
            halo.scale.setScalar(b.R * b.scale * m.size * (2.6 - 0.75 * m.on));
            halo.updateMatrixWorld();
          }
        }
      }
    }

    // Projected centre and radius in CSS px.
    function project(b, out) {
      v1.copy(b.world).applyMatrix4(camera.matrixWorldInverse);
      var depth = -v1.z;
      v1.applyMatrix4(camera.projectionMatrix);
      out.id = b.id; out.depth = depth;
      out.x = (v1.x + 1) / 2 * W; out.y = (1 - v1.y) / 2 * H;
      out.r = depth > 0.1 ? b.R * b.scale * (H / 2 / TAN) / depth : 0;
      return out;
    }
    // Points for onPoints: one entry per body (sun included, moon null), then one per moon. Allocated once, refilled each frame.
    var spot = {}, points = [];
    bodies.forEach(function (b) { points.push({ id: b.id, moon: null, x: 0, y: 0, r: 0, visible: false, depth: 0 }); });
    bodies.forEach(function (b) { b.moons.forEach(function (m) { points.push({ id: b.id, moon: m.id, x: 0, y: 0, r: 0, visible: false, depth: 0 }); }); });
    function setPoint(e, x, y, r, depth, on) {
      e.x = x; e.y = y; e.r = r; e.depth = depth;
      e.visible = on && depth > 0 && x > 0 && x < W && y > 0 && y < H;
    }
    // world-space point to css px, with depth
    function projectPoint(p, out) {
      v1.copy(p).applyMatrix4(camera.matrixWorldInverse);
      out.depth = -v1.z;
      v1.applyMatrix4(camera.projectionMatrix);
      out.x = (v1.x + 1) / 2 * W; out.y = (1 - v1.y) / 2 * H;
      return out;
    }
    function emitPoints() {
      var show = !focusId && view.ov > 0.82, sx = 0, sy = 0, sr = 0, sd = 0, i, k;
      if (sun) { project(sun, spot); sx = spot.x; sy = spot.y; sr = spot.r; sd = spot.depth; }
      for (i = 0; i < bodies.length; i++) {
        var b = bodies[i];
        project(b, spot);
        var r = spot.r * (b.rings ? 1.3 : 1); // clear the rings
        var hidden = spot.depth > sd && Math.hypot(spot.x - sx, spot.y - sy) < sr * 0.95;
        setPoint(points[i], spot.x, spot.y, r, spot.depth, show && !hidden);
      }
      k = bodies.length;
      var F = H / 2 / TAN;
      for (i = 0; i < bodies.length; i++) {
        var bb = bodies[i];
        for (var j = 0; j < bb.moons.length; j++, k++) {
          var m = bb.moons[j];
          m.mesh.getWorldPosition(v2);
          projectPoint(v2, spot);
          var mr = bb.R * bb.scale * m.size * (1 + 0.22 * m.on) * F / Math.max(spot.depth, 0.1);
          m.sx = spot.x; m.sy = spot.y; m.sr = mr;
          var on = bb.id === focusId && !flight; // moons show only on the focused body, once the flight is done
          m.vis = on && spot.depth > 0;
          setPoint(points[k], spot.x, spot.y, mr, spot.depth, on);
        }
      }
      if (opts.onPoints) opts.onPoints(points);
    }

    function draw(dt) {
      if (dead || lost) return;
      if (!flight) view.ov = focusId ? 0 : 1; // sizes depend on it, so settle it before they are applied
      animate(dt); placeCamera(dt); dress();
      renderer.render(scene, camera);
      started = true;
      emitPoints();
      if (mouse) hoverAt(); // planets move under a still cursor, so re-pick every frame
    }

    // ---------- loop ----------
    var slow = 0, seen = 0;
    function tick(now) {
      raf = 0;
      if (dead || lost || document.hidden) return;
      var raw = last ? (now - last) / 1000 : 1 / 60; last = now;
      // If frames stay slow, lower the resolution a step (never below 1x).
      if (raw < 0.5) { seen++; if (raw > 0.036) slow++; } // a steady 30 fps (battery saver) is fine as it is
      if (flight) seen = slow = 0; // judge speed in calm frames only, and never resize mid-flight
      if (seen >= 50) {
        if (slow > 35 && ratio > 1) { ratio = Math.max(1, ratio - 0.5); applySize(); }
        seen = slow = 0;
      }
      draw(Math.min(Math.max(raw, 0.001), 0.1));
      raf = requestAnimationFrame(tick);
    }
    function wake() { // continuous when animated, a single frame when motion is reduced
      if (dead || lost) return;
      if (reduced) { if (!raf) raf = requestAnimationFrame(function () { raf = 0; draw(0); }); return; }
      if (!raf && !document.hidden) { last = 0; raf = requestAnimationFrame(tick); }
    }
    function rest() { if (raf) cancelAnimationFrame(raf); raf = 0; }

    // ---------- size ----------
    var maxRatio = small ? 1.5 : 2, ratio = Math.min(window.devicePixelRatio || 1, maxRatio), screenRatio = window.devicePixelRatio;
    function applySize() {
      renderer.setPixelRatio(ratio); renderer.setSize(W, H, false); dpr.value = ratio;
      camera.aspect = W / H; camera.updateProjectionMatrix();
    }
    function resize() {
      if (dead) return;
      var w = canvas.clientWidth || window.innerWidth || 1, h = canvas.clientHeight || window.innerHeight || 1;
      if (w === W && h === H && screenRatio === window.devicePixelRatio) return;
      if (screenRatio !== window.devicePixelRatio) { screenRatio = window.devicePixelRatio; ratio = Math.min(screenRatio || 1, maxRatio); }
      W = w; H = h; applySize();
      if (started) draw(0); // resizing clears the canvas, so repaint at once
    }

    // ---------- pointer ----------
    // Overview: the nearest planet or the sun under (x, y) canvas px.
    function pickBody(x, y) {
      var best = null, score = Infinity;
      bodies.forEach(function (b) {
        project(b, spot);
        var reach = b.isSun ? spot.r : Math.max(22, spot.r * (b.look === "ringed" ? 1.7 : 1.25));
        var d = Math.hypot(spot.x - x, spot.y - y) / reach + (b.isSun ? 0.5 : 0); // planets win over the sun
        if (d < (b.isSun ? 1.5 : 1) && d < score) { score = d; best = b.id; }
      });
      return best;
    }
    // Focused, no flight: the nearest moon of the focused body under (x, y) canvas px.
    function pickMoon(x, y) {
      var b = focusId && byId[focusId], best = null, score = Infinity;
      if (!b || flight) return null;
      for (var j = 0; j < b.moons.length; j++) {
        var m = b.moons[j], d = Math.hypot(m.sx - x, m.sy - y) / Math.max(24, m.sr * 1.6);
        if (d < 1 && d < score) { score = d; best = m.id; }
      }
      return best;
    }
    // What is under (x, y) canvas px: [bodyId, moonId] or null.
    function hitAt(x, y) {
      if (x < 0 || y < 0 || x > W || y > H) return null;
      if (focusId) { var mid = pickMoon(x, y); return mid ? [focusId, mid] : null; }
      if (view.ov < 0.82) return null;
      var id = pickBody(x, y);
      return id ? [id, null] : null;
    }
    function onPage(e) { var t = e.target; return !!(t && t.closest && t.closest("a, button, [data-text]")); }
    function setHover(id, mId) {
      if (id === hoverId && mId === hoverMoon) return;
      hoverId = id; hoverMoon = mId;
      if (opts.onHover) opts.onHover(id, mId);
      if (reduced) wake();
    }
    function hoverAt() {
      var h = mouse && !mouse.block ? hitAt(mouse.x, mouse.y) : null;
      setHover(h ? h[0] : null, h ? h[1] : null);
    }
    function canvasXY(e) { var box = canvas.getBoundingClientRect(); return { x: e.clientX - box.left, y: e.clientY - box.top }; }
    function onMove(e) {
      if (e.pointerType === "touch") return;
      var p = canvasXY(e);
      mouse = { x: p.x, y: p.y, block: onPage(e) };
      hoverAt();
    }
    function onOut(e) { if (!e.relatedTarget) { mouse = null; setHover(null, null); } }
    function onClick(e) {
      if (e.defaultPrevented || e.button || onPage(e)) return;
      var sel = window.getSelection && window.getSelection();
      if (sel && !sel.isCollapsed) return;
      var p = canvasXY(e), hit = hitAt(p.x, p.y);
      if (hit) { if (opts.onPick) opts.onPick(hit[0], hit[1]); return; }
      if (!focusId || e.target !== canvas) return; // panel and UI clicks never count as empty space
      var own = byId[focusId];
      project(own, spot);
      if (Math.hypot(spot.x - p.x, spot.y - p.y) < spot.r * (own.rings ? 1.3 : 1)) return; // on the focused planet itself
      if (opts.onPick) opts.onPick(null, null);
    }
    function onVisible() { if (document.hidden) rest(); else wake(); }
    function onLost(e) { e.preventDefault(); lost = true; rest(); }
    function onRestored() { lost = false; renderer.setClearColor(0x08090c, 1); applySize(); wake(); }

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerout", onOut, { passive: true });
    window.addEventListener("click", onClick);
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisible);
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);

    // Textures take a moment to draw, so draw one per task after the first paint:
    // whatever is in focus first, then planets outward from the sun, then moons.
    function nextJob() {
      if (dead || !jobs.length) return;
      if (flight) { setTimeout(nextJob, 60); return; } // drawing a texture blocks, so never during a camera move
      var best = 0, score = Infinity;
      jobs.forEach(function (j, i) {
        var s = i + (j.moon ? 100 : 0) + (j.body.id === focusId ? -1000 : 0);
        if (s < score) { score = s; best = i; }
      });
      jobs.splice(best, 1)[0].run();
      last = 0; wake();
      setTimeout(nextJob, 24);
    }

    resize(); wake(); setTimeout(nextJob, 60);

    return {
      focus: function (bodyId, mId) {
        if (dead) return;
        bodyId = bodyId && byId[bodyId] ? bodyId : null;
        mId = bodyId && mId && byId[bodyId].byMoon[mId] ? mId : null;
        if (bodyId === focusId && mId === moonId) return;
        var moved = bodyId !== focusId;
        focusId = bodyId; moonId = mId;
        if (moved) { setHover(null, null); zoom = moonTarget(lean); startFlight(); }
        wake();
      },
      hold: function (v) { held = !!v; wake(); },
      setLayout: function (l) {
        l = l === "top" ? "top" : "side";
        if (dead || l === layout) return;
        layout = l; flight = null;
        if (started) draw(0); else wake();
      },
      resize: resize,
      destroy: function () {
        if (dead) return;
        setHover(null, null); rest(); dead = true;
        window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerout", onOut);
        window.removeEventListener("click", onClick); window.removeEventListener("resize", resize);
        document.removeEventListener("visibilitychange", onVisible);
        canvas.removeEventListener("webglcontextlost", onLost); canvas.removeEventListener("webglcontextrestored", onRestored);
        trash.forEach(function (o) { o.dispose(); });
        renderer.dispose();
      }
    };
  }

  window.SolarScene = { create: create };
})();
