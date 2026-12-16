// Information panel: heading, moon tabs and the open body's content. Navigation goes through go(); this module only draws.
window.Solar = window.Solar || {};
Solar.panel = (function () {
  'use strict';

  var FADE = 180;   // content swap between bodies or tabs
  var HIDE = 350;   // panel fade-out, matches the CSS
  var ARROW = '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false"><path d="M16 10H4M9 5l-5 5 5 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function reduced() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }

  function init(opts) {
    var root = opts.root, data = opts.data, go = opts.go;
    root.hidden = true;
    root.innerHTML =
      '<div class="panel-inner">' +
        '<div class="panel-head">' +
          '<button type="button" class="panel-back">' + ARROW + '<span>Back</span></button>' +
          '<h2 tabindex="-1"></h2>' +
        '</div>' +
        '<div class="panel-tabs" role="tablist" hidden></div>' +
        '<div class="panel-body"></div>' +
      '</div>';

    var inner = root.querySelector('.panel-inner');
    var back = root.querySelector('.panel-back');
    var h2 = root.querySelector('h2');
    var tabs = root.querySelector('.panel-tabs');
    var bodyEl = root.querySelector('.panel-body');

    var shown = false;   // panel is visible or opening
    var token = 0;       // every call takes a new token; stale timers and frames check it
    var cur = null;      // {body, moon} currently rendered
    var tm = 0, hideTm = 0;
    var swapEl = null;   // element currently faded for a content swap

    function bodyOf(id) {
      var list = data.bodies || [];
      for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
      return null;
    }
    function content(id) {
      var c = Solar.content && Solar.content[id];
      return c && typeof c.render === 'function' ? c : null;
    }
    function pickMoon(body, moon) {
      var moons = body.moons || [];
      if (!moons.length) return null;
      return moons.indexOf(moon) >= 0 ? moon : moons[0];
    }
    function focusHead() { h2.focus({ preventScroll: true }); }

    function clearSwap() {
      clearTimeout(tm);
      if (swapEl) swapEl.classList.remove('is-swap');
      swapEl = null;
    }
    // Fade one element, run fn while it is invisible, then fade back in. Last call wins.
    function swapOut(el, fn) {
      clearSwap();
      if (reduced()) { fn(); return; }
      el.classList.add('is-swap');
      swapEl = el;
      tm = setTimeout(function () {
        fn();
        el.classList.remove('is-swap');
        swapEl = null;
      }, FADE);
    }

    function markTabs(moon) {
      var sel = null;
      var btns = tabs.querySelectorAll('[role=tab]');
      for (var i = 0; i < btns.length; i++) {
        var on = btns[i].getAttribute('data-moon') === moon;
        btns[i].setAttribute('aria-selected', on ? 'true' : 'false');
        btns[i].tabIndex = on ? 0 : -1;
        if (on) sel = btns[i];
      }
      if (!sel) return;
      bodyEl.setAttribute('aria-labelledby', sel.id);
      scrollTabIntoView(sel);
    }
    // Scrolls only the tab row sideways, never the document.
    function scrollTabIntoView(btn) {
      var max = tabs.scrollWidth - tabs.clientWidth;
      if (max <= 0) return;
      var want = btn.offsetLeft - (tabs.clientWidth - btn.offsetWidth) / 2;
      tabs.scrollLeft = Math.max(0, Math.min(max, want));
    }

    function updateScroll() {
      if (bodyEl.hidden) {
        bodyEl.classList.remove('more');
        bodyEl.removeAttribute('tabindex');
        return;
      }
      var over = bodyEl.scrollHeight - bodyEl.clientHeight > 1;
      var more = over && bodyEl.scrollTop + bodyEl.clientHeight < bodyEl.scrollHeight - 2;
      bodyEl.classList.toggle('more', more);
      if (over) bodyEl.setAttribute('tabindex', '0');
      else bodyEl.removeAttribute('tabindex');
    }

    function renderBody(body, moon) {
      var c = content(body.id);
      var hasTabs = !tabs.hidden;
      bodyEl.hidden = !c;
      bodyEl.innerHTML = c ? c.render(data, moon) : '';
      if (hasTabs) {
        bodyEl.setAttribute('role', 'tabpanel');
        markTabs(moon);
      } else {
        bodyEl.removeAttribute('role');
        bodyEl.removeAttribute('aria-labelledby');
      }
      bodyEl.scrollTop = 0;
      if (c && typeof c.mount === 'function') c.mount(bodyEl, data);
      updateScroll();
    }

    function renderFull(body, moon) {
      cur = { body: body.id, moon: moon };
      root.style.setProperty('--c', (data.tint && data.tint[body.id]) || 'var(--ink)');
      h2.textContent = body.label || body.id;
      var moons = body.moons || [];
      if (moons.length && content(body.id)) {
        var html = '';
        for (var i = 0; i < moons.length; i++) {
          var m = moons[i];
          html += '<button type="button" role="tab" id="panel-tab-' + esc(m) + '" data-moon="' + esc(m) + '" aria-controls="panel-body" aria-selected="false" tabindex="-1">' +
            esc((data.short && data.short[m]) || m) + '</button>';
        }
        tabs.innerHTML = html;
        tabs.hidden = false;
      } else {
        tabs.innerHTML = '';
        tabs.hidden = true;
      }
      bodyEl.id = 'panel-body';
      renderBody(body, moon);
    }

    function open(body, moon, my) {
      shown = true;
      root.hidden = false;
      root.classList.remove('open');
      void root.offsetWidth;
      renderFull(body, moon);
      focusHead();
      if (reduced()) root.classList.add('open');
      else requestAnimationFrame(function () {
        if (my === token && shown) root.classList.add('open');
      });
    }

    function hide() {
      if (!shown) return;
      shown = false;
      root.classList.remove('open');
      var done = function () {
        if (shown) return;
        root.hidden = true;
        bodyEl.innerHTML = '';
        tabs.innerHTML = '';
        cur = null;
      };
      if (reduced()) done();
      else hideTm = setTimeout(done, HIDE);
    }

    function show(id, moonId) {
      var my = ++token;
      clearTimeout(hideTm);
      clearSwap();
      if (id == null) { hide(); return; }
      var body = bodyOf(id);
      if (!body) { hide(); return; }
      var moon = pickMoon(body, moonId);
      if (!shown) { open(body, moon, my); return; }
      if (body.id !== cur.body) {
        swapOut(inner, function () { renderFull(body, moon); focusHead(); });
      } else if (moon !== cur.moon) {
        markTabs(moon);
        swapOut(bodyEl, function () { cur.moon = moon; renderBody(body, moon); });
      } else if (tabs.hidden === false) {
        markTabs(cur.moon);
      }
    }

    back.addEventListener('click', function () { go(null, null); });

    tabs.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[role=tab]') : null;
      if (!b || !cur) return;
      go(cur.body, b.getAttribute('data-moon'));
    });

    tabs.addEventListener('keydown', function (e) {
      var btns = tabs.querySelectorAll('[role=tab]');
      var n = btns.length, i = -1, j = -1;
      for (var k = 0; k < n; k++) if (btns[k] === document.activeElement) i = k;
      if (i < 0 || !cur) return;
      if (e.key === 'ArrowRight') j = (i + 1) % n;
      else if (e.key === 'ArrowLeft') j = (i - 1 + n) % n;
      else if (e.key === 'Home') j = 0;
      else if (e.key === 'End') j = n - 1;
      else return;
      e.preventDefault();
      var b = btns[j];
      b.focus({ preventScroll: true });
      go(cur.body, b.getAttribute('data-moon'));
    });

    bodyEl.addEventListener('scroll', updateScroll, { passive: true });
    window.addEventListener('resize', updateScroll);
    if (window.ResizeObserver) new ResizeObserver(updateScroll).observe(bodyEl);

    return { show: show };
  }

  return { init: init };
})();
