/* Crest loading look for every "Loading…" message (assets/js/rca-loader.js). */
(function(){if(!window.__rcaBusyWrap&&window.fetch){window.__rcaBusyWrap=1;window.__rcaBusy=0;var f=window.fetch,ping=function(){try{document.dispatchEvent(new Event('rca-busy'));}catch(e){}};window.fetch=function(u){var s=String(u&&u.url||u||'');if(s.indexOf('/api/')<0||/\/(notifications|push)\b/.test(s))return f.apply(this,arguments);window.__rcaBusy++;ping();var p=f.apply(this,arguments);p.then(function(){window.__rcaBusy--;ping();},function(){window.__rcaBusy--;ping();});return p;};}if(window.__rcaLoader||document.querySelector('script[src*="rca-loader.js"]'))return;var s=document.createElement('script');s.src='/assets/js/rca-loader.js';(document.head||document.documentElement).appendChild(s);})();
/* PARENT PORTAL — gentle animation (Dec 2026)
   Loaded after parent-portal.js. Only adds looks; changes no data.
   - "Good morning / afternoon / evening" greeting with today's date
   - floating bubbles in the banner and a waving hand
   - icons on the box titles
   - cards slide in one after another (also when changing page)
   - money and numbers count up when they arrive
   Motion is skipped for people who turn it off on their phone. */
(function () {
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function greeting() {
    const h = new Date().getHours();
    const word = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    const h2 = document.querySelector('#page-dashboard .pp-hero h2');
    const name = document.getElementById('dashWelcomeName');
    if (h2 && name && !h2.dataset.done) {
      h2.dataset.done = '1';
      // Keep the name element (parent-portal.js fills it in) and swap the words around it.
      h2.textContent = '';
      h2.append(word + ', ', name, '! ');
      const wave = document.createElement('span');
      wave.className = 'pp-wave';
      wave.setAttribute('aria-hidden', 'true');
      wave.textContent = '👋';
      h2.appendChild(wave);
    }
    const text = document.querySelector('#page-dashboard .pp-hero-text');
    if (text && !text.querySelector('.pp-hero-date')) {
      const d = document.createElement('div');
      d.className = 'pp-hero-date';
      d.textContent = '📅 ' + new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      text.appendChild(d);
    }
    const hero = document.querySelector('#page-dashboard .pp-hero');
    if (hero && !calm && !hero.querySelector('.pp-hero-bubbles')) {
      const b = document.createElement('div');
      b.className = 'pp-hero-bubbles';
      b.setAttribute('aria-hidden', 'true');
      b.innerHTML = Array.from({ length: 9 }, (_, i) => {
        const size = 6 + (i * 7) % 16;
        return `<i style="left:${8 + i * 10}%;width:${size}px;height:${size}px;animation-duration:${6 + (i % 4) * 2}s;animation-delay:${(i * 1.3) % 7}s"></i>`;
      }).join('');
      hero.insertBefore(b, hero.firstChild);
    }
  }

  const ICONS = { dashAnnouncements: '📢', dashEvents: '📅', dashProgramme: '🗓️', dashNewsletter: '📰' };
  function cardIcons() {
    Object.entries(ICONS).forEach(([id, ico]) => {
      const title = document.getElementById(id)?.closest('.pp-card')?.querySelector('.pp-card-title');
      if (title && !title.querySelector('.pp-card-ico')) title.insertAdjacentHTML('afterbegin', `<span class="pp-card-ico" aria-hidden="true">${ico}</span>`);
    });
    const ql = document.querySelector('.pp-quick-links')?.closest('.pp-card')?.querySelector('.pp-card-title');
    if (ql && !ql.querySelector('.pp-card-ico')) ql.insertAdjacentHTML('afterbegin', '<span class="pp-card-ico" aria-hidden="true">⚡</span>');
  }

  // Slide the blocks of a page in, one after another.
  function slideIn(page) {
    if (calm || !page) return;
    const blocks = page.querySelectorAll(':scope > *, .pp-stats > *, .pp-dash-grid > *, .pp-children-row > *, .pp-quick-link');
    let i = 0;
    blocks.forEach(el => {
      el.classList.remove('pp-in');
      void el.offsetWidth;            // restart the animation
      el.style.setProperty('--i', Math.min(i++, 14));
      el.classList.add('pp-in');
      el.addEventListener('animationend', () => el.classList.remove('pp-in'), { once: true });
    });
  }

  // Count numbers up from zero when they first appear (₦70,000, 2, …).
  function countUp(el) {
    if (calm || el.dataset.counting) return;
    const txt = el.textContent.trim();
    const m = txt.match(/^(₦?)([\d,]+(?:\.\d+)?)$/);
    if (!m) return;
    const target = Number(m[2].replace(/,/g, ''));
    if (!target || el.dataset.counted === txt) return;
    el.dataset.counting = '1';
    const start = performance.now(), dur = 900;
    const fmt = n => m[1] + Math.round(n).toLocaleString('en-NG');
    const step = t => {
      const p = Math.min(1, (t - start) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt(target * e);
      if (p < 1) requestAnimationFrame(step);
      else { el.textContent = txt; el.dataset.counted = txt; delete el.dataset.counting; }
    };
    requestAnimationFrame(step);
  }
  function watchNumbers() {
    const box = document.getElementById('dashStats');
    if (!box) return;
    const scan = () => box.querySelectorAll('.pp-stat-value').forEach(countUp);
    new MutationObserver(() => { if (!box.querySelector('[data-counting]')) scan(); })
      .observe(box, { childList: true, subtree: true, characterData: true });
    scan();
  }

  function start() {
    greeting();
    cardIcons();
    watchNumbers();
    slideIn(document.getElementById('page-dashboard'));
    // Animate every page change too.
    const orig = window.showPage;
    if (typeof orig === 'function' && !orig.__glow) {
      const wrapped = function (pageId) {
        const r = orig.apply(this, arguments);
        slideIn(document.getElementById('page-' + pageId));
        return r;
      };
      wrapped.__glow = true;
      window.showPage = wrapped;
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

/* SIDEBAR ICONS + phone-menu slide-in (Dec 2026) */
document.addEventListener('DOMContentLoaded', () => {
  const ICONS = { dashboard: '🏠', children: '👨‍👩‍👧', payments: '💳', results: '📄', announcements: '📢',
    newsletter: '📰', 'school-info': '🏫', 'contact-admin': '✉️', profile: '🔑' };
  const sidebar = document.querySelector('.pp-sidebar');
  if (!sidebar) return;
  sidebar.querySelectorAll('.pp-nav-link').forEach(a => {
    const ico = a.querySelector('.pp-nav-icon');
    if (!ico) return;
    const href = a.getAttribute('href') || '';
    const pic = a.hasAttribute('data-goto-evidence') ? '📤' : a.id === 'ppLogout' ? '🚪'
      : href === '../index.html' ? '🌐' : href === 'dashboard.html' ? '⬅️' : ICONS[a.dataset.page];
    if (pic) ico.textContent = pic;
  });
  let wasOpen = false;   // run only when the menu changes from closed to open
  new MutationObserver(() => {
    const isOpen = sidebar.classList.contains('open');
    if (!isOpen || wasOpen) { wasOpen = isOpen; return; }
    wasOpen = true;
    let i = 0;
    sidebar.querySelectorAll('.pp-nav-link').forEach(a => { if (a.offsetParent) a.style.setProperty('--sb-i', Math.min(i++, 20)); });
    sidebar.classList.add('sb-drop');
    setTimeout(() => sidebar.classList.remove('sb-drop'), 1200);
  }).observe(sidebar, { attributes: true, attributeFilter: ['class'] });
});
