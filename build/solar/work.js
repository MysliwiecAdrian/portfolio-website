// Projects and Experience panels. Each view shows one entry: the one whose id is moonId, else the first.
window.Solar = window.Solar || {};
Solar.content = Solar.content || {};
Solar.esc = Solar.esc || (s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'));
(function () {
  const esc = Solar.esc;
  // data may be the whole SOLAR object or the list itself.
  const list = (data, key) => Array.isArray(data) ? data : (data && data[key]) || [];
  const pick = (items, moonId) => items.find(e => e.id === moonId) || items[0] || null;

  Solar.content.projects = {
    render(data, moonId) {
      const e = pick(list(data, 'projects'), moonId);
      if (!e) return '';
      return `<div class="c-projects">` +
        `<h3>${esc(e.title)}</h3>` +
        `<p class="sub">${esc(e.sub)}</p>` +
        `<p class="text">${esc(e.text)}</p>` +
        `<p class="tech">${e.tech.map(esc).join(', ')}</p>` +
        `<a class="src" href="${esc(e.href)}" target="_blank" rel="noopener">View on GitHub<span class="sr">: ${esc(e.title)}</span></a>` +
        `</div>`;
    }
  };

  Solar.content.experience = {
    render(data, moonId) {
      const e = pick(list(data, 'experience'), moonId);
      if (!e) return '';
      return `<div class="c-experience">` +
        `<h3>${esc(e.title)}</h3>` +
        `<p class="meta"><span class="place">${esc(e.place)}, ${esc(e.where)}</span><span class="period">${esc(e.period)}</span></p>` +
        `<p class="text">${esc(e.text)}</p>` +
        `<ul class="points">${e.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` +
        `<p class="tech">${e.tech.map(esc).join(', ')}</p>` +
        `</div>`;
    }
  };
})();
