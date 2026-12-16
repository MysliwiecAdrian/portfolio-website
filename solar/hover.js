// Planet names under each planet, and one shared box that explains a hovered planet or moon.
window.Solar = window.Solar || {};
(function () {
  'use strict';
  const NAME_GAP = 4, BOX_GAP = 18, EDGE = 12, FADED = 0, HOLD_DELAY = 150, OVERLAP_PAD = 6;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

  function init(opt) {
    const root = opt.root, D = opt.data, go = opt.go, hold = opt.hold || function () {};
    const body = document.body;
    const labelOf = {};
    D.bodies.forEach(b => { labelOf[b.id] = b.label; });

    // Touch devices (no hover) never get the box from hover or tap.
    const hoverMq = window.matchMedia ? window.matchMedia('(hover: hover)') : null;
    let canHover = hoverMq ? hoverMq.matches : true;

    root.style.position = 'fixed';
    root.style.inset = '0';
    root.style.overflow = 'hidden';
    root.style.pointerEvents = 'none';
    root.style.zIndex = '3';

    // Names
    const names = [], nameById = {};
    D.bodies.forEach(b => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'hn';
      el.textContent = b.label;
      el.setAttribute('aria-describedby', 'hover-box');
      el.tabIndex = -1;
      const n = { id: b.id, el: el, w: 0, h: 0, x: 0, y: 0, depth: 0, vis: false, shown: false, faded: false, next: false, op: '' };
      el.addEventListener('click', () => go(b.id, null));
      el.addEventListener('mouseenter', () => { if (canHover) { nameHover = b.id; update(); } });
      el.addEventListener('mouseleave', () => { if (nameHover === b.id) { nameHover = null; update(); } });
      el.addEventListener('focus', () => {
        if (el.matches(':focus-visible')) { focusName = b.id; update(); }
      });
      el.addEventListener('blur', () => { if (focusName === b.id) { focusName = null; update(); } });
      root.appendChild(el);
      names.push(n); nameById[b.id] = n;
    });

    // Shared box and its line
    const box = document.createElement('div');
    box.id = 'hover-box';
    box.className = 'hb';
    box.setAttribute('role', 'tooltip');
    box.innerHTML = '<div class="hb-in"><p class="hb-t"><i class="hb-dot"></i><span class="hb-name"></span></p><p class="hb-s"></p></div>';
    const line = document.createElement('div');
    line.className = 'hl';
    line.setAttribute('aria-hidden', 'true');
    const dot = box.querySelector('.hb-dot'), nameEl = box.querySelector('.hb-name'), subEl = box.querySelector('.hb-s');
    root.appendChild(line);
    root.appendChild(box);

    // Latest positions from the scene, updated by points()
    const bodyRec = {}, moonRec = {};
    let view = null;                      // body id when focused, else null
    let sceneId = null, sceneMoon = null; // from hot()
    let nameHover = null, focusName = null;
    let boxKey = null, boxOn = false, boxW = 0, boxH = 0;
    let W = 0, H = 0;

    // Holding the orbits while something is hot
    let holding = false, holdTimer = 0;
    function updateHold() {
      const hot = view === null && ((canHover && sceneId !== null) || nameHover !== null || focusName !== null);
      if (hot) {
        clearTimeout(holdTimer); holdTimer = 0;
        if (!holding) { holding = true; hold(true); }
      } else if (holding && !holdTimer) {
        holdTimer = setTimeout(() => { holdTimer = 0; holding = false; hold(false); }, HOLD_DELAY);
      }
    }

    // Sizes: measured only when content changes, on resize and when fonts load
    function measureBox() { boxW = box.offsetWidth; boxH = box.offsetHeight; }
    function measure() {
      W = root.clientWidth; H = root.clientHeight;
      names.forEach(n => { n.w = n.el.offsetWidth; n.h = n.el.offsetHeight; });
      measureBox();
    }

    function setContent(id, moon) {
      const key = id + '|' + (moon || '');
      if (key === boxKey) return;
      boxKey = key;
      if (moon) {
        nameEl.textContent = D.short[moon];
        subEl.textContent = '';
        subEl.hidden = true;
      } else {
        nameEl.textContent = labelOf[id];
        subEl.textContent = D.blurbs[id];
        subEl.hidden = false;
      }
      dot.style.background = D.tint[id];
      measureBox();
    }

    function setBoxOn(on) {
      if (on === boxOn) return;
      boxOn = on;
      box.classList.toggle('on', on);
      line.classList.toggle('on', on);
    }

    function setNameShown(n, on) {
      if (n.shown === on) return;
      n.shown = on;
      n.el.classList.toggle('on', on);
      n.el.tabIndex = on ? 0 : -1;
    }

    function layoutNames() {
      for (const n of names) {
        const p = bodyRec[n.id];
        if (!p || !p.visible) { setNameShown(n, false); n.vis = false; n.faded = false; continue; }
        setNameShown(n, true);
        n.vis = true; n.depth = p.depth;
        // Centred under the planet, kept inside the viewport at the edges.
        n.x = clamp(p.x - n.w / 2, 8, W - n.w - 8);
        // The sun's name sits on its disc when it fits there, clear of the planets passing in front.
        const onDisc = n.id === 'about' && p.r * 1.75 > n.w - (W < 560 ? 8 : 16);
        if (onDisc !== n.disc) { n.disc = onDisc; n.el.classList.toggle('disc', onDisc); }
        n.y = onDisc ? p.y - n.h / 2 : p.y + p.r + NAME_GAP;
        n.el.style.transform = 'translate3d(' + n.x + 'px,' + n.y + 'px,0)';
      }
      // Overlaps: the farther name (larger depth) fades. Once faded it stays faded until clear by OVERLAP_PAD.
      const vis = names.filter(n => n.vis).sort((a, b) => a.depth - b.depth);
      for (const n of vis) n.next = false;
      for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
        const a = vis[i], b = vis[j];
        const far = a.depth > b.depth ? a : b, near = far === a ? b : a;
        if (far.next || near.next) continue;
        const pad = far.faded ? OVERLAP_PAD : 0;
        if (far.x < near.x + near.w + pad && near.x < far.x + far.w + pad &&
            far.y < near.y + near.h + pad && near.y < far.y + far.h + pad) far.next = true;
      }
      for (const n of names) {
        const faded = n.vis && n.next;
        n.faded = faded;
        const op = faded ? String(FADED) : '1';
        if (n.op !== op) { n.op = op; n.el.style.opacity = op; }
      }
    }

    function hideNames() {
      for (const n of names) { setNameShown(n, false); n.vis = false; n.faded = false; }
    }

    // What the box is for right now
    function target() {
      if (view !== null) return (canHover && sceneId !== null && sceneMoon !== null) ? { id: sceneId, moon: sceneMoon } : null;
      if (focusName !== null) return { id: focusName, moon: null };
      if (nameHover !== null) return { id: nameHover, moon: null };
      if (canHover && sceneId !== null) return { id: sceneId, moon: sceneMoon };
      return null;
    }

    // The box keeps clear of the planet's own name, which sits under it.
    function placeBox(p, nameRect) {
      const w = boxW, h = boxH, cx = p.x, cy = p.y, r = p.r;
      const rx = cx + r + BOX_GAP, lx = cx - r - BOX_GAP - w;
      let x, y, side;
      const clear = (sx, sy) => {
        if (!nameRect || sx >= nameRect.x + nameRect.w || sx + w <= nameRect.x) return sy;
        if (sy + h <= nameRect.y || sy >= nameRect.y + nameRect.h) return sy;
        const up = nameRect.y - h - 4;
        return up >= EDGE ? up : clamp(nameRect.y + nameRect.h + 4, EDGE, H - EDGE - h);
      };
      if (rx + w <= W - EDGE) { side = 'r'; x = rx; y = clear(x, clamp(cy - h / 2, EDGE, H - EDGE - h)); }
      else if (lx >= EDGE) { side = 'l'; x = lx; y = clear(x, clamp(cy - h / 2, EDGE, H - EDGE - h)); }
      else if (cy + r + BOX_GAP + h <= H - EDGE) { side = 'b'; x = clamp(cx - w / 2, EDGE, W - EDGE - w); y = cy + r + BOX_GAP; }
      else if (cy - r - BOX_GAP - h >= EDGE) { side = 't'; x = clamp(cx - w / 2, EDGE, W - EDGE - w); y = cy - r - BOX_GAP - h; }
      else {
        side = (W - cx) >= cx ? 'r' : 'l';
        x = clamp(side === 'r' ? rx : lx, EDGE, W - EDGE - w);
        y = clamp(cy - h / 2, EDGE, H - EDGE - h);
      }
      box.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';

      // Line from the planet edge to the nearest point on the box edge
      let ax, ay;
      if (side === 'r') { ax = x; ay = clamp(cy, y + 8, y + h - 8); }
      else if (side === 'l') { ax = x + w; ay = clamp(cy, y + 8, y + h - 8); }
      else if (side === 'b') { ax = clamp(cx, x + 8, x + w - 8); ay = y; }
      else { ax = clamp(cx, x + 8, x + w - 8); ay = y + h; }
      const dx = ax - cx, dy = ay - cy, d = Math.hypot(dx, dy), start = r + 3;
      if (d - start < 4) { line.style.transform = 'translate3d(-10px,-10px,0) scaleX(0)'; return; }
      const sx = cx + dx / d * start, sy = cy + dy / d * start, len = d - start;
      line.style.transform = 'translate3d(' + sx + 'px,' + sy + 'px,0) rotate(' + Math.atan2(dy, dx) + 'rad) scaleX(' + len + ')';
    }

    function renderBox() {
      const t = target();
      if (!t) { setBoxOn(false); return; }
      const rec = t.moon ? moonRec[t.moon] : bodyRec[t.id];
      if (!rec || !rec.visible) { setBoxOn(false); return; }
      setContent(t.id, t.moon);
      const nm = !t.moon && view === null ? nameById[t.id] : null;
      placeBox(rec, nm && nm.vis ? { x: nm.x, y: nm.y, w: nm.w, h: nm.h } : null);
      setBoxOn(true);
    }

    function update() {
      if (view === null) layoutNames(); else hideNames();
      renderBox();
      updateHold();
    }

    // Called by the scene every frame. The list and its entries are reused by the scene, so copy values only.
    function points(list) {
      for (const k in bodyRec) bodyRec[k].visible = false;
      for (const k in moonRec) moonRec[k].visible = false;
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        const table = e.moon ? moonRec : bodyRec, key = e.moon ? e.moon : e.id;
        let r = table[key];
        if (!r) r = table[key] = {};
        r.id = e.id; r.x = e.x; r.y = e.y; r.r = e.r; r.visible = !!e.visible; r.depth = e.depth || 0;
      }
      if (view === null) layoutNames(); else hideNames();
      renderBox();
    }

    function hot(id, moonId) {
      sceneId = id || null;
      sceneMoon = id ? (moonId || null) : null;
      body.style.cursor = id ? 'pointer' : '';
      update();
    }

    function setView(bodyId) {
      view = bodyId || null;
      if (view !== null) {
        nameHover = null; focusName = null;
        clearTimeout(holdTimer); holdTimer = 0; holding = false;
        hold(false);
      }
      update();
    }

    function onResize() { measure(); update(); }
    window.addEventListener('resize', onResize);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { measure(); update(); });
    if (hoverMq) {
      const onHoverChange = e => {
        canHover = e.matches;
        if (!canHover) { nameHover = null; sceneId = null; sceneMoon = null; }
        update();
      };
      if (hoverMq.addEventListener) hoverMq.addEventListener('change', onHoverChange);
      else if (hoverMq.addListener) hoverMq.addListener(onHoverChange);
    }

    measure();
    return { points, hot, setView };
  }

  Solar.hover = { init: init };
})();
