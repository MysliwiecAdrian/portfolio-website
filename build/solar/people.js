// About, education and contact views. Each render() returns the body HTML only (no section heading, no tabs).
(function () {
  'use strict';
  const Solar = window.Solar = window.Solar || {};
  Solar.content = Solar.content || {};
  Solar.esc = Solar.esc || (s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'));
  const esc = Solar.esc;
  const C = Solar.content;

  /* ---- About ---- */
  C.about = {
    render(data) {
      const p = data.person;
      return `<div class="c-about">` +
        `<img class="c-about-photo" src="${esc(p.photo)}" alt="Portrait of ${esc(p.name)}" width="200" height="200" decoding="async">` +
        `<div class="c-about-text">` +
          `<p class="c-about-intro">${esc(p.intro)}</p>` +
          `<p class="c-about-location">${esc(p.location)}</p>` +
        `</div>` +
      `</div>`;
    }
  };

  /* ---- Education: one degree, chosen by moonId ---- */
  C.education = {
    render(data, moonId) {
      const list = data.education || [];
      const d = list.find(e => e.id === moonId) || list[0];
      if (!d) return '<div class="c-education"></div>';
      return `<div class="c-education">` +
        `<article class="c-education-degree">` +
          `<h3 class="c-education-title">${esc(d.title)}</h3>` +
          `<p class="c-education-meta"><span class="c-education-place">${esc(d.place)}</span><span class="c-education-period">${esc(d.period)}</span></p>` +
          (d.text ? `<p class="c-education-text">${esc(d.text)}</p>` : '') +
        `</article>` +
        (d.text && data.educationNote ? `<p class="c-education-note">${esc(data.educationNote)}</p>` : '') +
      `</div>`;
    }
  };

  /* ---- Contact ---- */
  C.contact = {
    render(data) {
      const p = data.person;
      const links = p.links.map(l =>
        `<li><a href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)}</a></li>`).join('');
      return `<div class="c-contact">` +
        `<p class="c-contact-mail"><a href="mailto:${esc(p.email)}">${esc(p.email)}</a></p>` +
        `<div class="c-contact-copy"><button type="button" class="c-contact-button">Copy address</button>` +
          `<span class="c-contact-status" role="status"></span></div>` +
        `<ul class="c-contact-links">${links}</ul>` +
      `</div>`;
    },
    mount(el, data) {
      if (!el) return;
      const root = el.matches && el.matches('.c-contact') ? el : el.querySelector('.c-contact');
      if (!root) return;
      const btn = root.querySelector('.c-contact-button');
      const out = root.querySelector('.c-contact-status');
      const mail = root.querySelector('.c-contact-mail a');
      if (!btn || !out || btn.dataset.wired) return;
      btn.dataset.wired = '1';
      const address = data.person.email;
      let timer = 0;

      const say = text => {
        out.textContent = text;
        clearTimeout(timer);
        timer = setTimeout(() => { out.textContent = ''; }, 6000);
      };

      btn.addEventListener('click', async () => {
        let copied = false;
        try {
          await navigator.clipboard.writeText(address);
          copied = true;
        } catch (err) {
          copied = false;
        }
        // The panel may have been replaced while the copy was pending.
        if (!root.isConnected) return;
        if (copied) {
          say('Copied');
          return;
        }
        try {
          if (mail) {
            const r = document.createRange();
            r.selectNodeContents(mail);
            const s = window.getSelection();
            s.removeAllRanges();
            s.addRange(r);
          }
        } catch (err) { /* selection is a nicety */ }
        say('Could not copy. The address is selected, copy it from there.');
      });
    }
  };
})();
