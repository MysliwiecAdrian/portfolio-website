// Skills view. render() returns the body HTML only (no section heading, no tabs). Skills have no moons, so moonId is ignored.
(function () {
  'use strict';
  const Solar = window.Solar = window.Solar || {};
  Solar.content = Solar.content || {};
  Solar.esc = Solar.esc || (s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'));
  const esc = Solar.esc;
  const C = Solar.content;

  // Accepts the shared data object (data.skills) or a bare list of groups.
  const groupsOf = data => Array.isArray(data) ? data : ((data && data.skills) || []);
  const level = v => Math.max(0, Math.min(100, Math.round(+v || 0)));

  C.skills = {
    render(data) {
      const groups = groupsOf(data);
      return `<div class="c-skills">` + groups.map(g =>
        `<section class="c-skills-group"><h3>${esc(g.title)}</h3><ul>` +
        g.items.map(([name, value]) => {
          const v = level(value);
          return `<li><span class="c-skills-name">${esc(name)}</span><b>${v}%</b>` +
            `<i class="c-skills-bar" style="--v:${v}%" role="presentation"></i></li>`;
        }).join('') +
        `</ul></section>`).join('') +
      `</div>`;
    }
  };
})();
