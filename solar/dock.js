// Dock: a line of the six planets at the bottom, shown only while a body is focused.
// init() returns {set(bodyId|null)}. Navigation goes through go(); the dock never changes state itself.
(function () {
  'use strict';
  const Solar = window.Solar = window.Solar || {};
  const esc = Solar.esc || (s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FADE = reduced ? 0 : 250;

  Solar.dock = {
    init({ root, data, go }) {
      const bodies = data.bodies.map(b => ({
        id: b.id,
        label: b.label,
        tint: (data.tint && data.tint[b.id]) || '#f1eee8',
        d: Math.round(6 + Math.sqrt(b.size) * 5)
      }));

      root.innerHTML = '<div class="dock-planets">' + bodies.map(b =>
        `<button type="button" class="dock-planet" data-id="${esc(b.id)}" aria-label="${esc(b.label)}"` +
        ` style="--c:${esc(b.tint)};--d:${b.d}px"><i class="dock-disc" aria-hidden="true"></i>` +
        `<span class="dock-name" aria-hidden="true">${esc(b.label)}</span></button>`).join('') +
        '</div>';

      const buttons = [...root.querySelectorAll('.dock-planet')];
      let current = null, timer = 0;

      root.addEventListener('click', e => {
        const b = e.target.closest('button[data-id]');
        if (b && root.contains(b)) go(b.dataset.id, null);
      });

      function mark(id) {
        for (const b of buttons) {
          if (b.dataset.id === id) b.setAttribute('aria-current', 'true');
          else b.removeAttribute('aria-current');
        }
      }

      function set(id) {
        clearTimeout(timer);
        const next = id && bodies.some(b => b.id === id) ? id : null;
        current = next;
        mark(next);
        if (next) {
          root.hidden = false;
          void root.offsetWidth; // make sure the hidden state is computed before fading in
          root.classList.add('on');
        } else {
          root.classList.remove('on');
          timer = setTimeout(() => { if (!current) root.hidden = true; }, FADE);
        }
      }

      root.hidden = true;
      return { set };
    }
  };
})();
