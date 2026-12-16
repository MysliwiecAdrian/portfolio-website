// Procedural planet textures. Every field is sampled in 3D on the unit sphere, so maps
// have no seam at the left/right edge and no pinching at the poles.
// Broad shapes are computed on a 384px grid and upsampled; only fine detail runs at full size.
window.SolarTextures = (function () {
  "use strict";

  var TAU = Math.PI * 2;

  function rng(seed) {
    var a = (seed * 2654435761) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }
  function mix(a, b, t) { return a + (b - a) * t; }

  // ---------- gradient noise ----------
  var P = new Uint8Array(1024), GX = new Float32Array(256), GY = new Float32Array(256), GZ = new Float32Array(256);
  (function () {
    var r = rng(7), i, j, t;
    for (i = 0; i < 256; i++) {
      P[i] = i;
      var z = r() * 2 - 1, a = r() * TAU, s = Math.sqrt(1 - z * z);
      GX[i] = Math.cos(a) * s * 1.5; GY[i] = Math.sin(a) * s * 1.5; GZ[i] = z * 1.5;
    }
    for (i = 255; i > 0; i--) { j = (r() * (i + 1)) | 0; t = P[i]; P[i] = P[j]; P[j] = t; }
    for (i = 256; i < 1024; i++) P[i] = P[i & 255];
  })();

  function noise(x, y, z) {
    var xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    x -= xi; y -= yi; z -= zi;
    xi &= 255; yi &= 255; zi &= 255;
    var u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10);
    var A = P[xi] + yi, B = P[xi + 1] + yi;
    var AA = P[A] + zi, AB = P[A + 1] + zi, BA = P[B] + zi, BB = P[B + 1] + zi;
    var x1 = x - 1, y1 = y - 1, z1 = z - 1, g;
    g = P[AA]; var a = GX[g] * x + GY[g] * y + GZ[g] * z;
    g = P[BA]; var b = GX[g] * x1 + GY[g] * y + GZ[g] * z;
    g = P[AB]; var c = GX[g] * x + GY[g] * y1 + GZ[g] * z;
    g = P[BB]; var d = GX[g] * x1 + GY[g] * y1 + GZ[g] * z;
    g = P[AA + 1]; var e = GX[g] * x + GY[g] * y + GZ[g] * z1;
    g = P[BA + 1]; var f = GX[g] * x1 + GY[g] * y + GZ[g] * z1;
    g = P[AB + 1]; var h = GX[g] * x + GY[g] * y1 + GZ[g] * z1;
    g = P[BB + 1]; var k = GX[g] * x1 + GY[g] * y1 + GZ[g] * z1;
    a += (b - a) * u; c += (d - c) * u; e += (f - e) * u; h += (k - h) * u;
    a += (c - a) * v; e += (h - e) * v;
    return a + (e - a) * w;
  }
  function fbm(x, y, z, oct) {
    var s = 0, a = 0.5;
    for (var i = 0; i < oct; i++) { s += a * noise(x, y, z); a *= 0.5; x = x * 2.03 + 11.7; y = y * 2.03 + 5.3; z = z * 2.03 + 8.1; }
    return s;
  }
  function ridged(x, y, z, oct) {
    var s = 0, a = 0.5, n;
    for (var i = 0; i < oct; i++) { n = 1 - Math.abs(noise(x, y, z)) * 1.7; s += a * n * n; a *= 0.5; x = x * 2.07 + 3.1; y = y * 2.07 + 9.2; z = z * 2.07 + 4.4; }
    return s;
  }
  // Distance-based cells (granules). Returns f2 - f1: 0 on the lanes, larger inside a cell.
  function cells(x, y, z) {
    var xi = Math.floor(x - 0.5), yi = Math.floor(y - 0.5), zi = Math.floor(z - 0.5), f1 = 9, f2 = 9;
    for (var k = 0; k < 2; k++) for (var j = 0; j < 2; j++) for (var i = 0; i < 2; i++) {
      var cx = xi + i, cy = yi + j, cz = zi + k;
      var h = P[P[P[cx & 255] + (cy & 255)] + (cz & 255)];
      var dx = cx + 0.5 + GX[h] * 0.3 - x, dy = cy + 0.5 + GY[h] * 0.3 - y, dz = cz + 0.5 + GZ[h] * 0.3 - z;
      var d = dx * dx + dy * dy + dz * dz;
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    }
    return Math.sqrt(f2) - Math.sqrt(f1);
  }

  // ---------- sphere sampling ----------
  var grids = {};
  function grid(W) {
    if (grids[W]) return grids[W];
    var H = W >> 1, g = { W: W, H: H, c: new Float32Array(W), s: new Float32Array(W), y: new Float32Array(H), r: new Float32Array(H) };
    for (var i = 0; i < W; i++) { var p = (i + 0.5) / W * TAU; g.c[i] = -Math.cos(p); g.s[i] = Math.sin(p); }
    for (var j = 0; j < H; j++) { var t = (j + 0.5) / H * Math.PI; g.y[j] = Math.cos(t); g.r[j] = Math.sin(t); }
    return (grids[W] = g);
  }
  function field(W, fn) {
    var g = grid(W), out = new Float32Array(W * g.H), o = 0;
    for (var j = 0; j < g.H; j++) {
      var y = g.y[j], r = g.r[j];
      // rows near the poles are oversampled: evaluate every 2nd or 4th texel and interpolate
      var st = r < 0.25 ? 4 : r < 0.55 ? 2 : 1, i, k;
      if (W & 3) st = 1;
      for (i = 0; i < W; i += st) out[o + i] = fn(g.c[i] * r, y, g.s[i] * r, o + i);
      if (st > 1) for (i = 0; i < W; i += st) {
        var a = out[o + i], b = (out[o + (i + st) % W] - a) / st;
        for (k = 1; k < st; k++) out[o + i + k] = a + b * k;
      }
      o += W;
    }
    return out;
  }
  function upsample(f, w, W) {
    if (w === W) return f;
    var h = w >> 1, H = W >> 1, out = new Float32Array(W * H), k = w / W, o = 0;
    var i0 = new Int32Array(W), i1 = new Int32Array(W), fx = new Float32Array(W);
    for (var i = 0; i < W; i++) { var x = (i + 0.5) * k - 0.5, xf = Math.floor(x); fx[i] = x - xf; i0[i] = (xf + w) % w; i1[i] = (xf + 1) % w; }
    for (var j = 0; j < H; j++) {
      var y = (j + 0.5) * k - 0.5, yf = Math.floor(y), fy = y - yf;
      var a = Math.max(0, yf) * w, b = Math.min(h - 1, yf + 1) * w;
      for (i = 0; i < W; i++, o++) {
        var p = f[a + i0[i]], q = f[b + i0[i]];
        p += (f[a + i1[i]] - p) * fx[i]; q += (f[b + i1[i]] - q) * fx[i];
        out[o] = p + (q - p) * fy;
      }
    }
    return out;
  }
  // Broad field: evaluated at up to 384px, returned at W. fn must not depend on other W-sized fields.
  function broad(W, fn) { var w = Math.min(W, 384); return upsample(field(w, fn), w, W); }

  // ---------- canvas ----------
  function canvas(w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
  // shade(i, px, x, y, z) writes r, g, b (and a) in 0..255 to px.
  function paint(W, shade) {
    var g = grid(W), c = canvas(W, g.H), ctx = c.getContext("2d"), im = ctx.createImageData(W, g.H), d = im.data, px = new Float32Array(4), o = 0;
    for (var j = 0; j < g.H; j++) {
      var y = g.y[j], r = g.r[j];
      for (var i = 0; i < W; i++, o++) {
        px[3] = 255;
        shade(o, px, g.c[i] * r, y, g.s[i] * r);
        var q = o * 4; d[q] = px[0]; d[q + 1] = px[1]; d[q + 2] = px[2]; d[q + 3] = px[3];
      }
    }
    ctx.putImageData(im, 0, 0);
    return c;
  }
  // Height field to greyscale; lo..hi maps to 0..255.
  function bumpCanvas(W, h, lo, hi) {
    var c = canvas(W, W >> 1), ctx = c.getContext("2d"), im = ctx.createImageData(W, W >> 1), d = im.data, k = 255 / (hi - lo);
    for (var i = 0; i < h.length; i++) { var v = (h[i] - lo) * k; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
    ctx.putImageData(im, 0, 0);
    return c;
  }
  // Colour ramp: stops [t, r, g, b] to a 1024-entry table.
  function ramp(stops) {
    var t = new Float32Array(1024 * 3), k = 0;
    for (var i = 0; i < 1024; i++) {
      var x = i / 1023;
      while (k < stops.length - 2 && x > stops[k + 1][0]) k++;
      var a = stops[k], b = stops[k + 1], f = clamp((x - a[0]) / (b[0] - a[0]));
      for (var c = 0; c < 3; c++) t[i * 3 + c] = mix(a[c + 1], b[c + 1], f);
    }
    return t;
  }
  function look(t, x, px) {
    var i = (clamp(x) * 1023 | 0) * 3;
    px[0] = t[i]; px[1] = t[i + 1]; px[2] = t[i + 2];
  }
  function tintTo(px, r, g, b, f) { px[0] += (r - px[0]) * f; px[1] += (g - px[1]) * f; px[2] += (b - px[2]) * f; }
  function scale(px, f) { px[0] *= f; px[1] *= f; px[2] *= f; }
  // Local relief: height minus the mean of its neighbours. Brightens crests, darkens hollows.
  function relief(W, h) {
    var H = W >> 1, out = new Float32Array(h.length), s = Math.max(1, Math.round(W / 512));
    for (var j = 0; j < H; j++) {
      var up = Math.max(0, j - s) * W, dn = Math.min(H - 1, j + s) * W, ro = j * W;
      for (var i = 0; i < W; i++) out[ro + i] = h[ro + i] - 0.25 * (h[up + i] + h[dn + i] + h[ro + (i + s) % W] + h[ro + (i - s + W) % W]);
    }
    return out;
  }

  // ---------- craters ----------
  // Stamps craters into height h and albedo al. wob is a small noise field that makes outlines irregular.
  function craters(W, h, al, wob, o) {
    var g = grid(W), H = g.H, r = rng(o.seed), list = [], n, rad;
    for (n = 0; n < o.count; n++) list.push(Math.min(o.max, o.min * Math.pow(1 - r() * 0.9995, -1 / o.power)));
    list.sort(function (a, b) { return b - a; });
    for (n = 0; n < list.length; n++) {
      rad = list[n];
      var cy = (r() * 2 - 1) * 0.9999, la = r() * TAU, cr = Math.sqrt(1 - cy * cy), cx = -Math.cos(la) * cr, cz = Math.sin(la) * cr;
      var fresh = r(), rays = rad > o.min * 2 && rad < 0.1 && fresh > 1 - (o.rays || 0), age = 0.35 + 0.65 * r(), ph = r() * 50;
      if (rad * W / TAU < 0.8) continue;
      var reach = rad * (rays ? 6 : 2.1), th = Math.acos(cy);
      var j0 = Math.max(0, Math.floor((th - reach) / Math.PI * H)), j1 = Math.min(H - 1, Math.ceil((th + reach) / Math.PI * H));
      var polar = th - reach <= 0.02 || th + reach >= Math.PI - 0.02;
      var half = polar ? W >> 1 : Math.min(W >> 1, Math.ceil(Math.asin(Math.min(1, Math.sin(Math.min(reach, 1.5)) / cr)) / TAU * W) + 1);
      var ic = Math.floor(la / TAU * W), i1 = half * 2 >= W ? ic + half - 1 : ic + half;
      var floor = rad > 0.06 ? -0.62 : -0.95, dep = o.depth * Math.pow(rad, 0.75) * age, peak = rad > 0.07 && fresh > 0.3;
      // tangent frame at the centre, for ray azimuths
      var ex = -cz / cr, ez = cx / cr, nx = cy * ez, ny = cz * ex - cx * ez, nz = -cy * ex;
      for (var j = j0; j <= j1; j++) {
        var y = g.y[j], rr = g.r[j], row = j * W;
        for (var ii = ic - half; ii <= i1; ii++) {
          var i = ii < 0 ? ii + W : ii >= W ? ii - W : ii;
          var dx = g.c[i] * rr - cx, dy = y - cy, dz = g.s[i] * rr - cz, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > reach * reach) continue;
          var k = row + i, t = Math.sqrt(d2) / rad * (1 + wob[k] * 0.22);
          if (t < 1) {
            var bowl = Math.max(floor, t * t * 1.25 - 1.1), e = smooth(1, 0.75, t);
            if (peak && t < 0.22) bowl += 0.45 * (1 - t / 0.22);
            h[k] = h[k] * (1 - 0.55 * e) + dep * (bowl * e + 0.42 * (1 - e));
            al[k] += (-0.07 * e + 0.1 * (1 - e)) * age;
          } else if (t < 2.1) {
            var f = (2.1 - t) / 1.1; f = f * f * f;
            h[k] += dep * 0.42 * f; al[k] += 0.1 * f * age;
          }
          if (rays && t > 0.8) {
            var az = Math.atan2(dx * nx + dy * ny + dz * nz, dx * ex + dz * ez), ca = Math.cos(az), sa = Math.sin(az);
            var s = noise(ca * 4.5 + ph, sa * 4.5, ph) + 0.6 * noise(ca * 11, sa * 11 + ph, 3 + t * 0.35);
            var fall = 1 - Math.sqrt(d2) / reach;
            al[k] += fall * fall * (0.12 + 0.75 * smooth(0, 0.75, s)) * (0.65 + wob[k]) * 0.75;
          }
        }
      }
    }
  }
  // Fine full-resolution noise and the crater-outline wobble are shared by all looks (the costliest fields).
  var shared = {};
  function fineField(W) {
    var oct = W > 1024 ? 4 : W > 512 ? 3 : 2;
    return shared["f" + W] || (shared["f" + W] = field(W, function (x, y, z) { return fbm(x * 22 + 17, y * 22 + 12, z * 22 - 17, oct); }));
  }
  function wobble(W) {
    return shared["w" + W] || (shared["w" + W] = broad(W, function (x, y, z) { return 1.3 * fbm(x * 9 + 3, y * 9 + 14, z * 9, 3); }));
  }

  // ---------- looks ----------
  function sun(W) {
    var wx = broad(W, function (x, y, z) { return fbm(x * 2.4 + 5, y * 2.4, z * 2.4, 4); });
    var wy = broad(W, function (x, y, z) { return fbm(x * 2.4, y * 2.4 + 31, z * 2.4 + 9, 4); });
    var big = broad(W, function (x, y, z) { return fbm(x * 2.1 + 1.7, y * 2.6, z * 2.1 + 4, 5); });
    // broken bright network
    var net = broad(W, function (x, y, z) {
      var a = 1.3 * fbm(x * 2.4 + 5, y * 2.4, z * 2.4, 3), b = 1.3 * fbm(x * 2.4, y * 2.4 + 31, z * 2.4 + 9, 3);
      return ridged(x * 5 + a, y * 5 + b, z * 5 + a - b, 4);
    });
    var fine = fineField(W), f = 34, r = rng(12), spots = [];
    for (var i = 0; i < 9; i++) {
      var la = r() * TAU, y0 = (r() < 0.5 ? -1 : 1) * (0.14 + r() * 0.34), c = Math.sqrt(1 - y0 * y0), q = 0.016 + 0.03 * r() * r();
      spots.push([-Math.cos(la) * c, y0, Math.sin(la) * c, q]);
      spots.push([-Math.cos(la + q * 3.2) * c, y0 + q * 0.5, Math.sin(la + q * 3.2) * c, q * 0.55]);
    }
    var t = ramp([[0, 84, 34, 10], [0.2, 186, 100, 34], [0.4, 238, 168, 78], [0.56, 253, 208, 126], [0.74, 255, 234, 182], [1, 255, 252, 240]]);
    return { map: paint(W, function (o, px, x, y, z) {
      var a = wx[o] * 0.9, b = wy[o] * 0.9;
      var gran = Math.sqrt(Math.min(1, cells(x * f + a * 6, y * f + b * 6, z * f + (a - b) * 5) * 1.9));
      var act = smooth(0.62, 0.2, Math.abs(Math.abs(y) - 0.34)), n = smooth(0.48, 0.86, net[o]);
      var v = 0.52 + big[o] * 0.36 + fine[o] * 0.12 + (gran - 0.6) * 0.2 + n * (0.1 + 0.24 * act * clamp(0.5 + big[o] * 2.4)) - 0.16 * smooth(0.42, 0.2, net[o]);
      for (var s = 0; s < spots.length; s++) {
        var p = spots[s], dx = x - p[0], dy = y - p[1], dz = z - p[2], d = dx * dx + dy * dy + dz * dz, R = p[3];
        if (d < R * R * 12) {
          d = Math.sqrt(d) / R * (1 + (wx[o] + net[o] - 0.5) * 0.35);
          v += 0.16 * smooth(3.4, 1.4, d);
          v -= (v - 0.36 - gran * 0.06) * smooth(1.15, 0.85, d) + 0.3 * smooth(0.62, 0.42, d);
        }
      }
      look(t, v, px);
    }) };
  }

  function rocky(W) {
    var base = broad(W, function (x, y, z) {
      var a = fbm(x * 1.7 + 4, y * 1.7, z * 1.7, 3) * 1.1;
      return fbm(x * 1.9 + a + 2, y * 1.9 - a, z * 1.9 + 7, 5);
    });
    var hue = broad(W, function (x, y, z) { return fbm(x * 2.6 + 40, y * 2.6, z * 2.6, 4); });
    var wob = wobble(W);
    var fine = fineField(W);
    var h = new Float32Array(base.length), al = new Float32Array(base.length);
    for (var i = 0; i < h.length; i++) h[i] = base[i] * 0.34 + fine[i] * 0.075;
    craters(W, h, al, wob, { seed: 5, count: 2600, min: 0.0075, max: 0.21, power: 1.75, depth: 1.15, rays: 0.05 });
    var rel = relief(W, h);
    var t = ramp([[0, 58, 52, 47], [0.3, 94, 84, 75], [0.55, 134, 121, 107], [0.8, 174, 161, 144], [1, 224, 214, 198]]);
    return { map: paint(W, function (o, px) {
      var v = 0.47 + base[o] * 0.42 - smooth(-0.02, -0.2, base[o]) * 0.13 + fine[o] * 0.28 + al[o] * 0.85 + Math.max(-0.22, Math.min(0.22, rel[o] * 2.2));
      look(t, v, px);
      var q = hue[o] * 1.5;
      px[0] *= 1 + q * 0.11; px[2] *= 1 - q * 0.15;
    }), bump: bumpCanvas(W, h, -0.34, 0.34) };
  }

  function moon(W, opt) {
    var seed = (opt.seed === undefined ? 1 : Math.abs(+opt.seed) || hash(opt.seed)) % 997, tint = colour(opt.tint), k = seed * 3.17;
    var base = broad(W, function (x, y, z) { return fbm(x * 1.8 + k, y * 1.8 - k, z * 1.8 + 2 * k, 5); });
    var wob = wobble(W);
    var fine = fineField(W);
    var h = new Float32Array(base.length), al = new Float32Array(base.length);
    for (var i = 0; i < h.length; i++) h[i] = base[i] * 0.3 + fine[i] * 0.08;
    craters(W, h, al, wob, { seed: 100 + seed, count: 700, min: 0.014, max: 0.3, power: 1.5, depth: 1.1, rays: 0.06 });
    var rel = relief(W, h);
    return { map: paint(W, function (o, px) {
      var v = 0.6 + base[o] * 0.42 - 0.09 * smooth(-0.04, -0.2, base[o]) + fine[o] * 0.26 + al[o] * 0.75 + Math.max(-0.2, Math.min(0.2, rel[o] * 2));
      v = clamp(v) * 0.92 + 0.1;
      // tint the mid tones, let the bright ejecta go neutral
      var w = smooth(0.6, 1.05, v) * 0.6;
      px[0] = v * mix(tint[0], 205, w); px[1] = v * mix(tint[1], 203, w); px[2] = v * mix(tint[2], 198, w);
    }), bump: bumpCanvas(W, h, -0.36, 0.36) };
  }
  function hash(s) { s = String(s); var h = 7; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 99991; return h; }
  // "#rrggbb", "#rgb", 0xrrggbb, [r,g,b] or a THREE.Color; brought to one brightness so a tint only shifts hue.
  function colour(c) {
    var r = 186, g = 180, b = 172;
    if (typeof c === "string" && c[0] === "#") { if (c.length === 4) c = "#" + c[1] + c[1] + c[2] + c[2] + c[3] + c[3]; c = parseInt(c.slice(1), 16); }
    if (typeof c === "number" && c === c) { r = c >> 16 & 255; g = c >> 8 & 255; b = c & 255; }
    else if (c && c.length >= 3 && typeof c !== "string") { r = c[0]; g = c[1]; b = c[2]; }
    else if (c && c.r !== undefined) { r = c.r * 255; g = c.g * 255; b = c.b * 255; }
    var k = 190 / Math.max(1, 0.3 * r + 0.59 * g + 0.11 * b);
    return [mix(190, r * k, 0.75), mix(190, g * k, 0.75), mix(190, b * k, 0.75)];
  }

  function ocean(W) {
    var land = broad(W, function (x, y, z) {
      var a = fbm(x * 1.6 + 20, y * 1.6, z * 1.6, 3), b = fbm(x * 1.6, y * 1.6 + 13, z * 1.6, 3);
      return fbm(x * 1.35 + a * 1.1 + 3.2, y * 1.35 + b * 1.1 + 1.1, z * 1.35 + a - b, 5);
    });
    var wet = broad(W, function (x, y, z) { return fbm(x * 2.8 + 9, y * 3.4, z * 2.8 + 2, 4); });
    var mount = broad(W, function (x, y, z) { return ridged(x * 6 + 2, y * 6, z * 6 + 5, 4); });
    var fine = fineField(W);
    var h = new Float32Array(land.length), sea = 0.125, i;
    for (i = 0; i < h.length; i++) h[i] = land[i] + fine[i] * 0.07 - sea;
    var map = paint(W, function (o, px, x, y) {
      var e = h[o], lat = Math.abs(y + wet[o] * 0.12), f = fine[o];
      if (e < 0) {
        var d = clamp(-e / 0.34);
        px[0] = mix(17, 5, d) + wet[o] * 6; px[1] = mix(62, 24, d) + wet[o] * 14; px[2] = mix(104, 62, d) + wet[o] * 20;
        tintTo(px, 52, 124, 138, 0.75 * smooth(-0.045, 0, e));
      } else {
        // dry belt near 25 degrees, green elsewhere, tundra towards the poles
        var dry = clamp(smooth(0.3, 0.06, Math.abs(lat - 0.4)) * 0.95 - wet[o] * 1.6 + 0.06);
        var m = smooth(0.55, 0.85, mount[o]) * smooth(0.02, 0.12, e);
        px[0] = 58 + f * 60; px[1] = 76 + f * 55; px[2] = 44 + f * 40;
        tintTo(px, 164, 138, 98, dry);
        tintTo(px, 112, 106, 88, smooth(0.6, 0.8, lat) * 0.8);
        tintTo(px, 118, 102, 82, m * 0.65);
        scale(px, 0.86 + 0.3 * mount[o] + f * 0.5);
        tintTo(px, 120, 122, 96, 0.35 * smooth(0.014, 0, e));
      }
      var ice = smooth(0.93, 0.955, Math.abs(y) + wet[o] * 0.1 + f * 0.08 + (e > 0 ? 0.04 : 0));
      tintTo(px, 226, 232, 235, ice * (0.9 + f * 0.4));
    });
    for (i = 0; i < h.length; i++) h[i] = h[i] < 0 ? 0 : Math.min(0.06, h[i] * 2) + h[i] * mount[i] * 1.6;
    return { map: map, bump: bumpCanvas(W, h, 0, 0.42), clouds: clouds(W) };
  }

  function clouds(W) {
    // Cyclones twist the sampling position around their centres, so the cloud field winds into spirals.
    var r = rng(21), st = [], i;
    for (i = 0; i < 13; i++) {
      var hem = i % 2 ? -1 : 1, y0 = hem * (0.22 + 0.55 * r()), la = r() * TAU, c = Math.sqrt(1 - y0 * y0);
      st.push([-Math.cos(la) * c, y0, Math.sin(la) * c, 0.1 + 0.13 * r() * r() * 1.6, hem * (2.6 + 2.2 * r())]);
    }
    var w = Math.min(W, 1024), eye = new Float32Array(w * (w >> 1));
    var wa = broad(w, function (x, y, z) { return fbm(x * 2 + 8, y * 2.4, z * 2, 4); });
    var wb = broad(w, function (x, y, z) { return fbm(x * 2, y * 2.4 + 17, z * 2 + 5, 4); });
    var dens = field(w, function (x, y, z, o) {
      var ey = 0;
      for (var s = 0; s < st.length; s++) {
        var p = st[s], d = x * p[0] + y * p[1] + z * p[2], R = p[3], q = 2 - 2 * d;
        if (q > R * R * 2.6) continue;
        q = q < 0 ? 0 : Math.sqrt(q) / R;
        var a = p[4] * Math.exp(-q * q * 2.4), ca = Math.cos(a), sa = Math.sin(a), k = d * (1 - ca);
        var nx = x * ca + (p[1] * z - p[2] * y) * sa + p[0] * k, ny = y * ca + (p[2] * x - p[0] * z) * sa + p[1] * k;
        z = z * ca + (p[0] * y - p[1] * x) * sa + p[2] * k; x = nx; y = ny;
        ey += 0.3 * Math.exp(-q * q * 5) - 0.75 * Math.exp(-q * q * 900);
      }
      var lat = Math.abs(y), m = wa[o], n = wb[o];
      var v = fbm((x + m * 0.5) * 3 + 6, (y + n * 0.26) * 5.6, (z + (m - n) * 0.35) * 3, 5) * 1.2 + ey;
      // moist tropics and mid latitudes, clear subtropics
      return v + 0.1 * Math.exp(-lat * lat * 60) - 0.1 * Math.exp(-(lat - 0.38) * (lat - 0.38) * 40) + 0.09 * smooth(0.5, 0.8, lat);
    });
    dens = upsample(dens, w, W);
    var puff = fineField(W);
    return paint(W, function (o, px) {
      var v = dens[o] + puff[o] * 0.34 - 0.025, b = 222 + 29 * smooth(0.05, 0.45, v);
      px[0] = b; px[1] = b + 1; px[2] = b + 4;
      px[3] = 240 * smooth(-0.03, 0.46, v);
    });
  }

  function desert(W) {
    var a = broad(W, function (x, y, z) { return fbm(x * 1.8 + 13, y * 1.8, z * 1.8, 4); });
    var dark = broad(W, function (x, y, z) {
      var q = fbm(x * 2 + 3, y * 2 + 8, z * 2, 3) * 1.2;
      return fbm(x * 1.7 + q + 8, y * 2.6 + q, z * 1.7 - q, 5);
    });
    var wob = wobble(W);
    var fine = fineField(W);
    // One long rift with side branches: the near-zero set of warped fields, limited to a belt.
    var rift = field(W, function (x, y, z, o) {
      var s = Math.abs(y + 0.1 + a[o] * 0.22 + wob[o] * 0.035 - x * 0.08), belt = smooth(0.42, 0.05, s);
      if (belt <= 0) return 0;
      var lon = smooth(-0.35, 0.25, x * 0.8 + z * 0.6);
      if (lon <= 0) return 0;
      var main = smooth(0.05 + a[o] * 0.07, 0.006, s);
      var b = Math.abs(noise(x * 4.5 + wob[o] * 0.5, y * 4.5 + a[o], z * 4.5 + 3)), c = Math.abs(noise(x * 9 + 7, y * 9 + wob[o] * 0.6, z * 9 + a[o]));
      return lon * Math.max(main, 0.75 * belt * Math.max(smooth(0.06, 0, b), 0.6 * smooth(0.07, 0, c)));
    });
    var h = new Float32Array(a.length), al = new Float32Array(a.length), i;
    for (i = 0; i < h.length; i++) h[i] = a[i] * 0.4 + fine[i] * 0.06;
    craters(W, h, al, wob, { seed: 44, count: 900, min: 0.008, max: 0.12, power: 1.7, depth: 0.85, rays: 0 });
    for (i = 0; i < h.length; i++) h[i] -= rift[i] * 0.16;
    var rel = relief(W, h);
    var t = ramp([[0, 62, 36, 27], [0.25, 108, 62, 43], [0.5, 156, 94, 64], [0.72, 188, 128, 91], [1, 222, 178, 140]]);
    return { map: paint(W, function (o, px, x, y, z) {
      var dk = smooth(0.02, 0.24, dark[o] + fine[o] * 0.05) * smooth(0.9, 0.55, Math.abs(y));
      var v = 0.56 + a[o] * 0.5 - dark[o] * 0.22 + fine[o] * 0.22 + al[o] * 0.5 + Math.max(-0.2, Math.min(0.2, rel[o] * 2.4)) - rift[o] * 0.2;
      look(t, v, px);
      tintTo(px, 62, 46, 40, dk * 0.66);
      if (rift[o] > 0) tintTo(px, 92, 44, 28, rift[o] * 0.45);
      var n = y > 0, cap = smooth(n ? 0.945 : 0.968, n ? 0.965 : 0.982, Math.abs(y) + wob[o] * 0.02 + a[o] * 0.03 + fine[o] * 0.012);
      tintTo(px, 206, 160, 124, 0.3 * smooth(0.75, 0.97, Math.abs(y)) * (1 - cap));
      if (cap > 0) {
        // spiral troughs in the ice
        var rr = Math.sqrt(x * x + z * z), tr = Math.sin(Math.atan2(z, x) * 2 + rr * 95 + wob[o] * 9 + a[o] * 12);
        tintTo(px, 233, 226, 214, 0.95 * cap * (1 - 0.3 * smooth(0.3, 1, tr) * smooth(0.03, 0.14, rr) * clamp(0.6 + wob[o] * 2.5)));
      }
    }), bump: bumpCanvas(W, h, -0.36, 0.3) };
  }

  function ringed(W) {
    // Band profile by latitude: tone, warmth and how sharp (turbulent) each boundary is.
    var N = 2048, tone = new Float32Array(N), warm = new Float32Array(N), edge = new Float32Array(N), i;
    for (i = 0; i < N; i++) {
      var l = (i / (N - 1) - 0.5) * Math.PI, pol = smooth(1.5, 0.75, Math.abs(l));
      tone[i] = 0.6 + 0.8 * pol * (0.62 * noise(l * 4.3 + 10, 2.2, 0.5) + 0.36 * noise(l * 11 + 3, 7.7, 0.5) + 0.2 * noise(l * 27, 4.4, 0.5) + 0.1 * noise(l * 64, 9.4, 0.5))
        - 0.2 * smooth(1.0, 1.5, Math.abs(l)) + 0.07 * Math.exp(-l * l * 45);
      warm[i] = noise(l * 5 + 30, 1.5, 0.5);
    }
    for (i = 8; i < N - 8; i++) edge[i] = Math.min(1, Math.abs(tone[i + 8] - tone[i - 8]) * 9);
    var slow = broad(W, function (x, y, z) { return fbm(x * 2.2 + 3, y * 9, z * 2.2, 4); });
    var w0 = Math.min(W, 1024);
    var wq = broad(w0, function (x, y, z) { return 1.1 * noise(x * 5 + 9, y * 15, z * 5); }), wp = broad(w0, function (x, y, z) { return 1.45 * noise(x * 5, y * 15 + 4, z * 5 + 8); });
    var turb = upsample(field(w0, function (x, y, z, o) {
      var q = wq[o], p = wp[o];
      return fbm(x * 7 + q, y * 21 + p, z * 7 - q, 3);
    }), w0, W);
    var streak = field(W, function (x, y, z, o) { var s = slow[o]; return fbm(x * 4 + s * 2, y * 62 + s * 5 + turb[o] * 3, z * 4, W > 1024 ? 3 : 2); });
    // ovals: lon, lat, half width, half height, kind (1 rust, below 1 pale), spin
    var st = [[3.95, 0.33, 0.235, 0.105, 1, 5.5], [1.2, 0.5, 0.075, 0.036, 0.6, 4], [5.5, -0.34, 0.07, 0.034, 0.6, 4], [0.4, -0.62, 0.05, 0.03, 0.7, 4], [2.3, -0.62, 0.045, 0.028, 0.7, 4], [4.9, -0.62, 0.05, 0.03, 0.7, 4]];
    var t = ramp([[0, 112, 82, 58], [0.22, 152, 116, 82], [0.42, 186, 155, 117], [0.62, 208, 184, 149], [0.82, 224, 207, 176], [1, 238, 226, 202]]);
    var H = W >> 1;
    return { map: paint(W, function (o, px) {
      var ro = (o / W) | 0, lon = (o - ro * W + 0.5) / W * TAU, lat = Math.PI / 2 - (ro + 0.5) / H * Math.PI, la = lat;
      var e = edge[((lat / Math.PI + 0.5) * (N - 1)) | 0], tu = turb[o], core = 0, rim = 0, kind = 0, sw = 0, calm = smooth(1.45, 1.0, Math.abs(lat));
      for (var s = 0; s < st.length; s++) {
        var p = st[s], dy = (lat - p[1]) / p[3];
        if (dy > 3 || dy < -3) continue;
        var dx = lon - p[0]; if (dx > Math.PI) dx -= TAU; else if (dx < -Math.PI) dx += TAU;
        dx /= p[2];
        if (dx > 4 || dx < -4) continue;
        var d = Math.sqrt(dx * dx + dy * dy);
        // bands part around the oval
        la -= p[3] * 0.9 * Math.max(-1, Math.min(1, dy * 1.5)) * Math.exp(-d * d * 0.5);
        if (d < 1.5) {
          var c = smooth(1.06, 0.86, d + tu * 0.22);
          if (c > core) {
            core = c; kind = p[4];
            var an = Math.atan2(dy, dx) + d * p[5];
            sw = noise(Math.cos(an) * d * 2.2 + 5, Math.sin(an) * d * 2.2, d * 5 + s) * 0.9 + 0.35 * noise(d * 11, s, 0.5);
          }
          rim = Math.max(rim, smooth(0.36, 0.06, Math.abs(d + tu * 0.2 - 1.1)));
        }
      }
      la += (tu * (0.03 + 0.085 * e) + slow[o] * 0.022) * calm;
      var k = Math.max(0, Math.min(N - 1, (la / Math.PI + 0.5) * (N - 1) | 0));
      look(t, tone[k] + streak[o] * 0.13 * (0.5 + calm) + tu * (0.06 + 0.16 * e) + slow[o] * 0.1 + rim * 0.17, px);
      var w = warm[k] + slow[o] * 0.4;
      px[0] *= 1 + w * 0.05; px[2] *= 1 - w * 0.17;
      if (lat > 1) tintTo(px, 150, 150, 134, smooth(1, 1.4, lat) * 0.3);
      if (core > 0) {
        var m = 0.94 + sw * 0.2;
        if (kind > 0.9) tintTo(px, 188 * m, 130 * m, 94 * m, core * 0.8);
        else tintTo(px, 236 * m, 222 * m, 194 * m, core * 0.75);
      }
    }) };
  }

  function ice(W) {
    var a = broad(W, function (x, y, z) { return fbm(x * 1.6 + 6, y * 1.6, z * 1.6 + 2, 5); });
    var b = broad(W, function (x, y, z) { return fbm(x * 3.2, y * 3.2 + 12, z * 3.2, 4); });
    var band = broad(W, function (x, y, z) { var l = Math.asin(y) + 0.12 * fbm(x * 2 + 1, y * 5, z * 2, 3); return 0.7 * noise(l * 3.4, 3.3, 0.5) + 0.35 * noise(l * 9, 1.3, 0.5); });
    var fine = fineField(W);
    // Long fractures: warped circles, each present along only part of its length.
    var r = rng(33), ln = [];
    for (var i = 0; i < 30; i++) {
      var z0 = r() * 2 - 1, p0 = r() * TAU, s0 = Math.sqrt(1 - z0 * z0), q = r();
      ln.push([Math.cos(p0) * s0, z0, Math.sin(p0) * s0, (r() - 0.5) * 1.1, 0.0035 + 0.012 * q * q * q, r() * 40, 0.35 + 0.65 * r(), 0.05 + r() * 0.12]);
    }
    var h = new Float32Array(a.length);
    var crack = field(W, function (x, y, z, o) {
      var m = 0, wa = a[o], wb = b[o], f = fine[o] * 0.012, crest = 0;
      for (var k = 0; k < 30; k++) {
        var p = ln[k], d = Math.abs(x * p[0] + y * p[1] + z * p[2] - p[3] + (k & 1 ? wa : wb) * p[7] + f), w = p[4];
        if (d > w * 4) continue;
        var on = smooth(-0.12, 0.16, noise(x * 1.3 + p[5], y * 1.3, z * 1.3)) * p[6];
        m = Math.max(m, on * Math.max(smooth(w, w * 0.25, d), 0.28 * smooth(w * 4, w, d)));
        crest += on * (smooth(w * 2.6, w * 1.5, d) - 1.6 * smooth(w * 1.3, 0, d));
      }
      // hairline network
      var n1 = Math.abs(noise(x * 7 + wb * 1.6, y * 7 + wa * 1.6, z * 7 + 3)), n2 = Math.abs(noise(x * 15 + wa, y * 15 + wb * 2, z * 15 + 9));
      var hair = Math.max(smooth(0.032, 0.004, n1) * 0.5, smooth(0.045, 0.008, n2) * 0.34) * smooth(-0.2, 0.22, wb + wa * 0.5);
      for (k = 0; k < 4; k++) h[o + k] = crest * 0.05 - hair * 0.05 + wa * 0.16 + fine[o] * 0.05; // covers skipped polar texels
      return Math.max(m, hair);
    });
    var t = ramp([[0, 108, 146, 158], [0.3, 146, 182, 190], [0.55, 178, 206, 210], [0.78, 205, 224, 225], [1, 234, 242, 240]]);
    return { map: paint(W, function (o, px, x, y) {
      look(t, 0.55 + band[o] * 0.34 + a[o] * 0.62 + b[o] * 0.22 + fine[o] * 0.16 + 0.2 * smooth(0.72, 0.98, Math.abs(y)), px);
      tintTo(px, 172, 176, 168, 0.35 * smooth(0, 0.3, b[o] - a[o] * 0.5));
      tintTo(px, 84, 118, 132, crack[o] * 0.72);
    }), bump: bumpCanvas(W, h, -0.2, 0.2) };
  }

  // ---------- rings and glow ----------
  function ring(opt) {
    var W = (opt && opt.size) || 1024, H = 8, c = canvas(W, H), ctx = c.getContext("2d"), im = ctx.createImageData(W, H), d = im.data;
    for (var i = 0; i < W; i++) {
      var x = (i + 0.5) / W;
      var fine = 0.55 * noise(x * 38, 0.5, 1.5) + 0.5 * noise(x * 95, 3.5, 0.5) + 0.42 * noise(x * 210, 6.5, 0.5) + (W >= 1024 ? 0.3 * noise(x * 400, 8.5, 0.5) : 0);
      var C = smooth(0.02, 0.05, x) * smooth(0.255, 0.24, x), B = smooth(0.24, 0.265, x) * smooth(0.645, 0.635, x);
      var A = smooth(0.712, 0.722, x) * smooth(0.962, 0.952, x), F = smooth(0.006, 0.001, Math.abs(x - 0.985));
      var a = C * (0.13 + 0.64 * x + fine * 0.2) + B * (0.74 + 0.16 * smooth(0.3, 0.5, x) + fine * 0.42)
        + A * (0.58 - 0.12 * smooth(0.74, 0.95, x) + fine * 0.2) + F * 0.22;
      // faint dust keeps the main division from looking cut out
      a += 0.045 * smooth(0.64, 0.65, x) * smooth(0.72, 0.71, x) * (1 + fine);
      a *= (1 - 0.95 * smooth(0.0065, 0.004, Math.abs(x - 0.893))) * (1 - 0.7 * smooth(0.004, 0.002, Math.abs(x - 0.2)));
      a = Math.max(0, Math.min(0.97, a)) * smooth(0, 0.03, x) * smooth(1, 0.995, x);
      var l = 0.8 + fine * 0.3 + 0.12 * B - 0.16 * C, w = noise(x * 14, 1.5, 4.5);
      for (var j = 0; j < H; j++) {
        var q = (j * W + i) * 4;
        d[q] = 226 * l + w * 8; d[q + 1] = 206 * l; d[q + 2] = 174 * l - w * 14; d[q + 3] = a * 255;
      }
    }
    ctx.putImageData(im, 0, 0);
    return c;
  }

  function glow(opt) {
    var S = (opt && opt.size) || 512, c = canvas(S, S), ctx = c.getContext("2d"), im = ctx.createImageData(S, S), d = im.data, r = rng(3);
    for (var y = 0, q = 0; y < S; y++) for (var x = 0; x < S; x++, q += 4) {
      var dx = (x + 0.5) / S * 2 - 1, dy = (y + 0.5) / S * 2 - 1, t = Math.sqrt(dx * dx + dy * dy);
      if (t >= 1) continue;
      var e = 1 - t, a = e * e * (0.1 * e + 0.9 / (1 + 8 * t * t)) * 255, w = Math.exp(-t * 5);
      d[q] = 255; d[q + 1] = mix(196, 246, w); d[q + 2] = mix(118, 222, w);
      d[q + 3] = a + (r() - 0.5) * Math.min(1, a); // dithered against banding
    }
    ctx.putImageData(im, 0, 0);
    return c;
  }

  var looks = { sun: sun, rocky: rocky, ocean: ocean, desert: desert, ringed: ringed, ice: ice, moon: moon };
  return {
    make: function (name, opt) {
      opt = opt || {};
      var W = Math.max(64, (opt.size || 1024) & ~1);
      return (looks[name] || moon)(W, opt);
    },
    ring: ring,
    glow: glow
  };
})();
