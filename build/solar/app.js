// App: state, hash, keys and start-up. go(body, moon) is the one place state changes.
(function () {
  'use strict';
  const Solar = window.Solar = window.Solar || {};
  const D = window.SOLAR;
  const P = D.person;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const reduced = document.documentElement.classList.contains('still');
  const layoutName = () => (innerWidth >= 900 ? 'side' : 'top');

  let scene = null, held = false;
  let state = { body: null, moon: null };
  let hoverApi = {}, panelApi = {}, dockApi = {};

  // Calls a method on a module, if it has one. A failure is logged and does not stop the rest.
  function use(api, method, ...args) {
    try { if (api && typeof api[method] === 'function') return api[method](...args); }
    catch (e) { console.warn('Solar: ' + method + ' failed', e); }
    return undefined;
  }
  function initModule(name, opts) {
    try {
      const m = Solar[name];
      if (!m || typeof m.init !== 'function') throw new Error(name + ' module missing');
      return m.init(opts) || {};
    } catch (e) { console.warn('Solar: ' + name + ' unavailable', e); return {}; }
  }

  /* ---- Page text ---- */
  function fillPage() {
    const h1 = $('h1'); if (h1) h1.textContent = P.name;
    const role = $('.who p') || $('.role'); if (role) role.textContent = P.role;
    const links = $('#links');
    if (links) links.innerHTML = P.links.map(l =>
      `<a href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join('');
    if (links && (reduced || matchMedia('(prefers-reduced-motion: reduce)').matches)) addMotionSwitch(links);
  }

  // Shown only to visitors whose device asks for reduced motion (or who already turned it off here).
  function addMotionSwitch(links) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'motion';
    btn.textContent = reduced ? 'Motion on' : 'Motion off';
    btn.addEventListener('click', () => {
      try { localStorage.setItem('solar-motion', reduced ? 'on' : 'off'); } catch (e) { return; }
      location.reload();
    });
    links.appendChild(btn);
  }

  /* ---- State ---- */
  const findBody = id => D.bodies.find(b => b.id === id) || null;

  // Turns a request into a valid state, or null when the body id is unknown.
  function resolve(bodyId, moonId) {
    if (!bodyId) return { body: null, moon: null };
    const b = findBody(bodyId);
    if (!b) return null;
    let m = b.moons.indexOf(moonId) >= 0 ? moonId : null;
    if (!m && b.moons.length) m = b.moons[0];
    return { body: b.id, moon: m };
  }

  // Hash: overview = none, body = #projects, moon = #projects-campus. The first moon is the body's default, so it uses the body hash.
  function hashOf(s) {
    if (!s.body) return '';
    const b = findBody(s.body);
    return s.moon && s.moon !== b.moons[0] ? s.body + '-' + s.moon : s.body;
  }
  function readHash() {
    let s = '';
    try { s = decodeURIComponent(location.hash.slice(1)); } catch (e) { return { body: null, moon: null }; }
    for (const b of D.bodies) {
      if (s === b.id) return { body: b.id, moon: null };
      for (const m of b.moons) if (s === b.id + '-' + m) return { body: b.id, moon: m };
    }
    return { body: null, moon: null };
  }

  // bodyChanged: a new body means a new history entry, so Back returns to the previous one.
  // fromHash: the URL already shows the state, so only a non-canonical hash is tidied up.
  function syncHash(bodyChanged, fromHash) {
    const h = hashOf(state);
    const want = h ? '#' + h : '';
    if (location.hash === want) return;
    const url = location.pathname + location.search;
    try {
      if (fromHash || !bodyChanged) {
        history.replaceState(null, '', url + want);
      } else if (want) {
        location.hash = want;
      } else {
        history.pushState(null, '', url);
      }
    } catch (e) {
      if (!fromHash && bodyChanged) { try { location.hash = want; } catch (err) { /* sandboxed */ } }
    }
  }

  function setState(bodyId, moonId, fromHash) {
    const next = resolve(bodyId, moonId);
    if (!next) return;
    const prev = state;
    if (next.body === prev.body && next.moon === prev.moon) return;
    state = next;
    document.body.dataset.view = next.body || 'overview';
    use(scene, 'focus', next.body, next.moon);
    use(panelApi, 'show', next.body, next.moon);
    use(dockApi, 'set', next.body);
    use(hoverApi, 'setView', next.body);
    syncHash(prev.body !== next.body, fromHash);
  }

  function go(bodyId, moonId) { setState(bodyId, moonId, false); }

  function hold(on) { held = !!on; use(scene, 'hold', held); }

  /* ---- Planet buttons (drawn by hover.js inside #hover) ---- */
  function planetButton(id) {
    const root = $('#hover'), b = findBody(id);
    if (!root || !b) return null;
    const list = [...root.querySelectorAll('button.hn, button, a, [role="button"]')];
    return list.find(el => el.dataset.body === id || el.dataset.id === id)
      || list.find(el => el.textContent.trim() === b.label) || null;
  }
  function planetFromFocus() {
    return D.bodies.find(b => planetButton(b.id) === document.activeElement) || null;
  }

  /* ---- Keys ---- */
  function scrollable(node) {
    for (let n = node; n && n !== document.body && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (/(auto|scroll)/.test(cs.overflowX + cs.overflowY) && (n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1)) return true;
    }
    return false;
  }
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape') {
      if (!state.body) return;
      const panel = $('#panel');
      const hadFocus = !!panel && panel.contains(document.activeElement);
      const id = state.body;
      go(null, null);
      if (hadFocus) { const btn = planetButton(id); if (btn) btn.focus(); }
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const cur = state.body ? findBody(state.body) : planetFromFocus();
      if (!cur) return;
      const t = e.target;
      if (t && t.closest && t.closest('[role="tablist"], input, textarea, select, [contenteditable]')) return;
      if (t && t.nodeType === 1 && scrollable(t)) return;
      e.preventDefault();
      const n = D.bodies.length, i = D.bodies.indexOf(cur);
      const next = D.bodies[(i + (e.key === 'ArrowRight' ? 1 : n - 1) + n) % n];
      const onButton = !state.body;
      go(next.id, null);
      if (onButton) { const btn = planetButton(next.id); if (btn) btn.focus(); }
    }
  });

  /* ---- Hash and history ---- */
  function onHash() { const h = readHash(); setState(h.body, h.moon, true); }
  addEventListener('hashchange', onHash);
  addEventListener('popstate', onHash);

  /* ---- Resize ---- */
  addEventListener('resize', () => {
    if (!scene) return;
    use(scene, 'setLayout', layoutName());
    use(scene, 'resize');
  });

  /* ---- Start ---- */
  function startScene() {
    const opts = {
      canvas: $('#space'), data: D, textures: window.SolarTextures, reduced,
      onPick: (b, m) => go(b, m),
      onHover: (b, m) => use(hoverApi, 'hot', b, m),
      onPoints: list => use(hoverApi, 'points', list)
    };
    let made = null;
    try { made = window.SolarScene ? window.SolarScene.create(opts) : null; }
    catch (e) { console.warn('Solar: WebGL scene failed, using the SVG fallback', e); made = null; }
    if (!made) {
      try { made = Solar.fallback ? Solar.fallback.create(opts) : null; }
      catch (e) { console.warn('Solar: fallback failed', e); made = null; }
    }
    if (!made) { console.warn('Solar: no scene available'); return; }
    scene = made;
    use(scene, 'setLayout', layoutName());
    use(scene, 'resize');
    if (held) use(scene, 'hold', true);
    use(scene, 'focus', state.body, state.moon);
    document.body.classList.add('lit');
  }

  fillPage();
  panelApi = initModule('panel', { root: $('#panel'), data: D, go });
  dockApi = initModule('dock', { root: $('#dock'), data: D, go });
  hoverApi = initModule('hover', { root: $('#hover'), data: D, go, hold });

  const h = readHash();
  setState(h.body, h.moon, true);
  if (!state.body && location.hash) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* sandboxed */ } }

  requestAnimationFrame(() => requestAnimationFrame(startScene));
})();
