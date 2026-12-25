/* RCA new look — page helper (pairs with assets/css/admin/rca-look.css).
   1. Banner: <main class="admin-main rca-look" data-hero-title="…" data-hero-text="…"
      data-hero-tag="…" data-hero-icon="…"> gets a maroon & gold banner as its
      first child, put back if the page redraws its content.
   2. Phone cards: every table with a heading row inside .rca-look gets each cell
      labelled with its column name, so on phones each row shows as a tidy card
      instead of a table cut off at the side. Add class "no-cards" to opt out.
   Text in the banner comes from the page's own attributes (set as plain text). */
(function () {
  'use strict';

  function heroFor(main) {
    const title = main.getAttribute('data-hero-title');
    if (!title) return null;
    const box = document.createElement('section');
    box.className = 'rca-hero';
    const txt = document.createElement('div');
    txt.className = 'rca-hero-txt';
    const tag = main.getAttribute('data-hero-tag');
    if (tag) { const t = document.createElement('span'); t.className = 'rca-hero-tag'; t.textContent = tag; txt.appendChild(t); }
    const h = document.createElement('h2'); h.textContent = title; txt.appendChild(h);
    const p = main.getAttribute('data-hero-text');
    if (p) { const e = document.createElement('p'); e.textContent = p; txt.appendChild(e); }
    box.appendChild(txt);
    const icon = main.getAttribute('data-hero-icon');
    if (icon) { const i = document.createElement('span'); i.className = 'rca-hero-icon'; i.setAttribute('aria-hidden', 'true'); i.textContent = icon; box.appendChild(i); }
    return box;
  }

  function ensureHero(main) {
    const first = main.firstElementChild;
    if (first && first.classList.contains('rca-hero')) return;
    const old = main.querySelector(':scope > .rca-hero');
    if (old) { main.insertBefore(old, main.firstChild); return; }
    const hero = heroFor(main);
    if (hero) main.insertBefore(hero, main.firstChild);
  }

  function labelTable(table) {
    if (table.classList.contains('no-cards') || table.closest('.no-cards')) return;
    const head = table.tHead && table.tHead.rows[0];
    if (!head) return;
    const names = [];
    [...head.cells].forEach(th => {
      const span = th.colSpan || 1;
      const name = (th.textContent || '').replace(/\s+/g, ' ').trim();
      for (let k = 0; k < span; k++) names.push(name);
    });
    if (names.length < 3) return; // small two-column tables read fine as they are
    table.classList.add('rca-cards');
    [...table.tBodies].forEach(tb => [...tb.rows].forEach(tr => {
      let col = 0;
      [...tr.cells].forEach(td => {
        const span = td.colSpan || 1;
        if (span >= names.length - 1) td.classList.add('rca-full');
        else if (!td.hasAttribute('data-label')) td.setAttribute('data-label', names[col] || '');
        col += span;
      });
    }));
  }

  function scan(root) {
    (root.matches && root.matches('table') ? [root] : [...root.querySelectorAll('table')]).forEach(labelTable);
  }

  function start() {
    document.querySelectorAll('main.rca-look').forEach(main => {
      ensureHero(main);
      scan(main);
      let queued = false;
      new MutationObserver(() => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; ensureHero(main); scan(main); });
      }).observe(main, { childList: true, subtree: true });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
