// Solar.fallback: the scene interface of SolarScene, drawn in SVG for browsers without WebGL.
(function () {
  'use strict';
  const Solar = window.Solar = window.Solar || {};
  const NS = 'http://www.w3.org/2000/svg';
  const INK = '#f1eee8';
  const FONT = 'Jost, Futura, "Century Gothic", sans-serif';
  const TILT = -12;                        // degrees, same for every orbit
  const RAD = Math.PI / 180, TAU = Math.PI * 2;
  const START = [0, 200, 35, 290, 155, 300]; // starting angle in degrees, by body order
  const TC = Math.cos(TILT * RAD), TS = Math.sin(TILT * RAD);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  let uidN = 0;

  function el(name, attrs, parent) {
    const n = document.createElementNS(NS, name);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  // Point on a tilted ellipse centred on (cx, cy). depth > 0 is nearer the viewer.
  function orbitPoint(cx, cy, rx, ry, a) {
    const lx = rx * Math.cos(a), ly = ry * Math.sin(a);
    return { x: cx + lx * TC - ly * TS, y: cy + lx * TS + ly * TC, depth: Math.sin(a) };
  }

  // A ring around a planet: the back half is drawn before the disc, the front half after it.
  function ring(parent, r, colour, part) {
    const rx = r * 2.1, ry = r * .5, w = clamp(r * .08, 1.5, 6);
    const d = part === 'back' ? `M ${-rx} 0 A ${rx} ${ry} 0 0 1 ${rx} 0` : `M ${-rx} 0 A ${rx} ${ry} 0 0 0 ${rx} 0`;
    const g = el('g', { transform: 'rotate(-18)' }, parent);
    el('path', { d, fill: 'none', stroke: colour, 'stroke-width': w, 'stroke-opacity': part === 'back' ? .55 : .85 }, g);
    return g;
  }

  function create(opts) {
    const D = opts.data, reduced = !!opts.reduced, canvas = opts.canvas;
    const bodies = D.bodies, uid = 'fb' + (++uidN) + '-';

    const svg = el('svg', { id: 'still', 'aria-hidden': 'true' });
    svg.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;display:block;z-index:0';
    canvas.parentNode.insertBefore(svg, canvas.nextSibling);
    canvas.remove();

    // Inner planets turn faster (Kepler-like). Units: radians per second.
    const omega = bodies.map(b => b.orbit ? 0.45 * Math.pow(11 / b.orbit, 1.5) : 0);
    const angle = bodies.map((b, i) => START[i] * RAD);
    const pts = [];                          // reused every frame, see onPoints
    const bodyPt = bodies.map(b => { const e = { id: b.id, moon: null, x: 0, y: 0, r: 0, visible: false, depth: 0 }; pts.push(e); return e; });
    const moonPt = {};
    bodies.forEach(b => b.moons.forEach(m => { const e = { id: b.id, moon: m, x: 0, y: 0, r: 0, visible: false, depth: 0 }; moonPt[m] = e; pts.push(e); }));

    let layout = 'side', wantFocus = false, focusId = null, focusMoon = null, dom = null;
    let fade = 0, speed = reduced ? 0 : 1, mt = 0, held = false;
    let raf = 0, last = 0, destroyed = false, hot = { id: null, moon: null };

    // Geometry in CSS px. Overview: sun centred. Focus: planet right of centre (side) or in the top 38% (top).
    function geo() {
      const W = innerWidth, H = innerHeight, portrait = W < H;
      const rx = portrait ? Math.min(W * .36, H * .5) : Math.min(W * .46, H * 1.1);
      const ov = { cx: W / 2, cy: H / 2, rx, f: portrait ? .62 : .4, k: rx / 48, sun: clamp(rx * .09, 16, 56) };
      const fo = layout === 'top'
        ? { cx: W / 2, cy: H * .38 * .6, R: Math.min(H * .38 * .3, W * .22) }
        : { cx: W * .66, cy: H * .5, R: Math.min(H * .2, W * .14) };
      fo.rx = fo.R * 1.8; fo.ry = fo.R * 1.25; fo.mr = clamp(fo.R * .13, 4.5, 9);
      return { ov, fo };
    }

    function sortAppend(parent, items) {
      items.sort((a, b) => a.depth - b.depth);
      for (const it of items) parent.appendChild(it.node);
    }
    const setT = (node, x, y) => node.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);

    // Rebuilds all SVG nodes for the current size, layout and focused body. Angles are kept.
    function build() {
      const g = geo(), O = g.ov, F = g.fo;
      svg.textContent = '';
      const defs = el('defs', {}, svg);
      const grad = (id, stops) => {
        const gr = el('radialGradient', { id: uid + id, cx: '.34', cy: '.3', r: '.85' }, defs);
        stops.forEach(([o, c]) => el('stop', { offset: o, 'stop-color': c }, gr));
      };
      bodies.forEach(b => grad(b.id, b.look === 'sun'
        ? [[0, '#fff6df'], [.5, '#f4b553'], [1, '#8f4f1c']]
        : [[0, D.tint[b.id]], [1, '#17130f']]));
      grad('moon', [[0, '#e6e0d3'], [1, '#2a2722']]);

      dom = { ov: el('g', {}, svg), fc: el('g', {}, svg), overItems: [], focusItems: [], fb: null };
      const orbits = el('g', {}, dom.ov);
      const rot = `rotate(${TILT} ${O.cx} ${O.cy})`;
      bodies.forEach((b, i) => {
        if (b.orbit) {
          const rx = b.orbit * O.k;
          el('ellipse', { cx: O.cx, cy: O.cy, rx, ry: rx * O.f, transform: rot, fill: 'none', stroke: INK, 'stroke-opacity': '.2' }, orbits);
        }
      });
      const labelG = dom.labelG = el('g', { display: 'none' }, dom.ov); // hover.js draws the names
      bodies.forEach((b, i) => {
        const gb = el('g', {}, dom.ov);
        const r = b.look === 'sun' ? O.sun : clamp(b.size * O.k * .4, 5, 16);
        const tint = D.tint[b.id];
        if (b.look === 'ringed') ring(gb, r, tint, 'back');
        el('circle', { r, fill: `url(#${uid}${b.id})` }, gb);
        if (b.look === 'ringed') ring(gb, r, tint, 'front');
        const t = el('text', { x: 0, y: 0, 'text-anchor': 'middle', 'font-family': FONT, 'font-size': 15, fill: INK }, labelG);
        t.textContent = b.label;
        dom.overItems.push({ node: gb, label: t, i, r, b });
      });

      const fb = focusId ? bodies.find(b => b.id === focusId) : null;
      if (fb) {
        dom.fb = fb;
        el('ellipse', { cx: F.cx, cy: F.cy, rx: F.rx, ry: F.ry, transform: `rotate(${TILT} ${F.cx} ${F.cy})`, fill: 'none', stroke: INK, 'stroke-opacity': '.2' }, dom.fc);
        const pg = el('g', {}, dom.fc);
        const tint = D.tint[fb.id];
        if (fb.look === 'ringed') ring(pg, F.R, tint, 'back');
        el('circle', { r: F.R, fill: `url(#${uid}${fb.id})` }, pg);
        if (fb.look === 'ringed') ring(pg, F.R, tint, 'front');
        dom.focusItems.push({ node: pg, planet: true });
        fb.moons.forEach((m, j) => {
          const mg = el('g', {}, dom.fc);
          el('circle', { r: F.mr, fill: `url(#${uid}moon)` }, mg);
          const sel = el('circle', { r: F.mr + 4, fill: 'none', stroke: INK, 'stroke-width': 1.5 }, mg);
          dom.focusItems.push({ node: mg, moon: m, j, n: fb.moons.length, sel });
        });
      }
    }

    // Positions every node for the current time and writes the points list.
    function paint() {
      const g = geo(), O = g.ov, F = g.fo;
      const overOk = !wantFocus && fade < .01;   // planets clickable only once settled
      const focusOk = wantFocus && fade > .99;   // moons clickable only once the flight is done
      dom.ov.setAttribute('opacity', (1 - fade).toFixed(3));
      dom.fc.setAttribute('opacity', fade.toFixed(3));

      const order = [];
      for (const it of dom.overItems) {
        const b = it.b;
        let x = O.cx, y = O.cy, depth = 0;
        if (b.orbit) {
          const p = orbitPoint(O.cx, O.cy, b.orbit * O.k, b.orbit * O.k * O.f, angle[it.i]);
          x = p.x; y = p.y; depth = p.depth;
        }
        setT(it.node, x, y);
        setT(it.label, x, y + it.r + 20);
        const e = bodyPt[it.i];
        e.x = x; e.y = y; e.r = it.r; e.visible = overOk; e.depth = depth;
        order.push({ node: it.node, depth });
      }
      sortAppend(dom.ov, order);
      dom.ov.appendChild(dom.labelG);

      for (const e of pts) if (e.moon) e.visible = false;
      if (dom.fb) {
        const order2 = [];
        for (const it of dom.focusItems) {
          if (it.planet) { setT(it.node, F.cx, F.cy); order2.push({ node: it.node, depth: 0 }); continue; }
          const p = orbitPoint(F.cx, F.cy, F.rx, F.ry, it.j * TAU / it.n + mt * .12);
          setT(it.node, p.x, p.y);
          it.sel.setAttribute('display', it.moon === focusMoon ? 'inline' : 'none');
          const e = moonPt[it.moon];
          e.x = p.x; e.y = p.y; e.r = F.mr; e.visible = focusOk; e.depth = p.depth;
          order2.push({ node: it.node, depth: p.depth });
        }
        sortAppend(dom.fc, order2);
      }
      if (opts.onPoints) opts.onPoints(pts);
    }

    function frame(now) {
      raf = 0;
      if (destroyed) return;
      const dt = Math.min(.1, Math.max(0, (now - last) / 1000));
      last = now;
      const goal = held || reduced ? 0 : 1;
      speed += (goal - speed) * Math.min(1, dt * 5);
      if (Math.abs(goal - speed) < .005) speed = goal;
      const goalFade = wantFocus ? 1 : 0;
      fade = reduced ? goalFade : fade + (goalFade - fade) * Math.min(1, dt * 6);
      if (Math.abs(goalFade - fade) < .005) fade = goalFade;
      if (speed > 0) {
        mt += dt * speed;
        for (let i = 0; i < angle.length; i++) angle[i] += omega[i] * dt * speed;
      }
      paint();
      if (!raf && !document.hidden && (speed > 0 || speed !== goal || fade !== goalFade)) raf = requestAnimationFrame(frame);
    }

    function kick() {
      if (raf || destroyed || document.hidden) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }

    function setHover(id, moon) {
      moon = id ? (moon || null) : null;
      id = id || null;
      if (hot.id === id && hot.moon === moon) return;
      hot = { id, moon };
      svg.style.cursor = id ? 'pointer' : '';
      if (opts.onHover) opts.onHover(id, moon);
    }

    // Nearest visible point under the pointer. Moons and planets have generous touch reach.
    function hitAt(x, y) {
      let best = null, bd = Infinity;
      for (const p of pts) {
        if (!p.visible) continue;
        const d = Math.hypot(p.x - x, p.y - y);
        if (d <= Math.max(p.r + 6, 16) && d < bd) { best = p; bd = d; }
      }
      return best;
    }

    svg.addEventListener('pointermove', e => {
      const h = hitAt(e.clientX, e.clientY);
      setHover(h ? h.id : null, h ? h.moon : null);
    });
    svg.addEventListener('pointerleave', () => setHover(null, null));
    svg.addEventListener('click', e => {
      const h = hitAt(e.clientX, e.clientY);
      if (h) { if (opts.onPick) opts.onPick(h.id, h.moon); return; }
      if (!wantFocus) return;
      const F = geo().fo;
      if (fade > .9 && Math.hypot(e.clientX - F.cx, e.clientY - F.cy) <= F.R) return; // the planet itself
      if (opts.onPick) opts.onPick(null, null);     // empty space goes back to the overview
    });
    const onVis = () => { if (!document.hidden) kick(); };
    document.addEventListener('visibilitychange', onVis);

    build();
    kick();

    return {
      focus(bodyId, moonId) {
        const b = bodyId ? bodies.find(x => x.id === bodyId) : null;
        wantFocus = !!b;
        if (b) {
          focusMoon = b.moons.indexOf(moonId) >= 0 ? moonId : (b.moons[0] || null);
          if (focusId !== b.id) { focusId = b.id; build(); }
        } else {
          focusMoon = null;
        }
        setHover(null, null);
        kick();
      },
      setLayout(mode) { layout = mode === 'top' ? 'top' : 'side'; build(); kick(); },
      hold(on) { held = !!on; kick(); },
      resize() { build(); kick(); },
      destroy() {
        destroyed = true;
        cancelAnimationFrame(raf);
        document.removeEventListener('visibilitychange', onVis);
        svg.remove();
      }
    };
  }

  Solar.fallback = { create };
})();
