/* Loading look: wherever a page shows a plain "Loading…" message in a box,
   table cell or paragraph, the RCA crest appears above it, gently growing and
   shrinking, with a gold ring turning round it. The words stay the same, so
   nothing else on the page changes; when the real content arrives it simply
   replaces the box's contents as before. Small labels (names, pills,
   buttons, drop-down options) are left as plain text. */
(function () {
  'use strict';
  if (window.__rcaLoader) return;
  window.__rcaLoader = true;

  const RE = /^\s*Loading\b[^<>]{0,60}?(\.\.\.|…)\s*$/i;
  const TAGS = { DIV: 1, P: 1, TD: 1, LI: 1 };

  const css = document.createElement('style');
  css.textContent = `
  .rca-ld{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:14px 8px;text-align:center}
  .rca-ld-crest{position:relative;width:58px;height:58px;flex:none}
  .rca-ld-crest::before{content:"";position:absolute;inset:-5px;border-radius:50%;
    background:conic-gradient(from 0deg,#d4a017 0 28%,transparent 28% 50%,#7a1020 50% 66%,transparent 66% 100%);
    -webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 3px),#000 calc(100% - 3px));
            mask:radial-gradient(farthest-side,transparent calc(100% - 3px),#000 calc(100% - 3px));
    animation:rcaLdSpin 1.1s linear infinite}
  .rca-ld-crest img{position:absolute;inset:3px;width:calc(100% - 6px);height:calc(100% - 6px);object-fit:contain;
    background:#fff;border-radius:50%;padding:5px;box-sizing:border-box;box-shadow:0 4px 14px rgba(122,16,32,.22);
    animation:rcaLdBreathe 1.6s ease-in-out infinite}
  .rca-ld-text{font-size:.85rem;font-weight:600;letter-spacing:.02em;opacity:.85}
  .rca-ld-text::after{content:"";display:inline-block;width:0}
  .rca-ld-chip{position:fixed;left:50%;top:74px;transform:translate(-50%,-14px);opacity:0;pointer-events:none;z-index:9990;
    display:flex;align-items:center;gap:10px;background:#fff;color:#7a1020;font-weight:700;font-size:.82rem;
    padding:7px 16px 7px 8px;border-radius:999px;box-shadow:0 8px 28px rgba(122,16,32,.22);border:1px solid rgba(212,160,23,.45);
    transition:opacity .25s,transform .25s}
  .rca-ld-chip.on{opacity:1;transform:translate(-50%,0)}
  .rca-ld-chip .rca-ld-crest{width:34px;height:34px}
  .rca-ld-chip .rca-ld-crest::before{inset:-3px}
  .rca-ld-chip .rca-ld-crest img{padding:3px}
  @media print{.rca-ld-chip{display:none}}
  @keyframes rcaLdSpin{to{transform:rotate(360deg)}}
  @keyframes rcaLdBreathe{0%,100%{transform:scale(.86)}50%{transform:scale(1.06)}}
  @media (prefers-reduced-motion:reduce){.rca-ld-crest::before,.rca-ld-crest img{animation-duration:4s}}
  `;
  (document.head || document.documentElement).appendChild(css);

  function fit(el) {
    if (el.dataset.rcaLd || el.children.length || !TAGS[el.tagName]) return false;
    if (!RE.test(el.textContent || '')) return false;
    if (el.closest('button, select, a, label, .sidebar-profile, [class*="pill"], [class*="sidebar-profile"], [data-no-loader]')) return false;
    if (el.offsetWidth < 150) return false;
    const fs = parseFloat(getComputedStyle(el).fontSize) || 16;
    if (fs > 22) return false; // big number boxes (e.g. a fee amount)
    return true;
  }

  function dress(el) {
    const text = el.textContent.trim();
    el.dataset.rcaLd = '1';
    el.textContent = '';
    const box = document.createElement('div');
    box.className = 'rca-ld';
    box.setAttribute('role', 'status');
    const crest = document.createElement('span');
    crest.className = 'rca-ld-crest';
    const img = document.createElement('img');
    img.src = '/assets/images/logo.png';
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    crest.appendChild(img);
    const t = document.createElement('span');
    t.className = 'rca-ld-text';
    t.textContent = text;
    box.append(crest, t);
    el.appendChild(box);
  }

  function scan(root) {
    if (!root || root.nodeType !== 1) return;
    if (TAGS[root.tagName] && fit(root)) { dress(root); return; }
    root.querySelectorAll('div, p, td, li').forEach(el => { if (fit(el)) dress(el); });
  }

  let pending = new Set(), queued = false;
  function flush() {
    queued = false;
    const list = [...pending]; pending = new Set();
    list.forEach(n => { if (n && n.isConnected) scan(n); });
  }
  function start() {
    scan(document.body);
    new MutationObserver(muts => {
      muts.forEach(m => {
        if (m.type === 'characterData') { if (m.target.parentElement) pending.add(m.target.parentElement); return; }
        m.addedNodes.forEach(n => pending.add(n.nodeType === 1 ? n : n.parentElement));
        if (m.target.nodeType === 1 && m.target.dataset && m.target.dataset.rcaLd && !m.target.querySelector('.rca-ld')) delete m.target.dataset.rcaLd;
      });
      if (!queued && pending.size) { queued = true; requestAnimationFrame(flush); }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  /* Small crest badge near the top while the portal waits on the server
     (pages that show empty boxes instead of "Loading…"). The portal scripts
     count server requests in window.__rcaBusy; quick ones never show it. */
  let chip = null, showT = null, shownAt = 0, hideT = null;
  function inlineVisible() {
    return [...document.querySelectorAll('.rca-ld')].some(el => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width; });
  }
  function show() {
    showT = null;
    if (!(window.__rcaBusy > 0) || inlineVisible()) return;
    if (!chip) {
      chip = document.createElement('div');
      chip.className = 'rca-ld-chip';
      chip.setAttribute('role', 'status');
      chip.innerHTML = '<span class="rca-ld-crest"><img src="/assets/images/logo.png" alt="" aria-hidden="true"></span><span>Loading…</span>';
      document.body.appendChild(chip);
    }
    clearTimeout(hideT);
    chip.classList.add('on'); shownAt = Date.now();
  }
  function hide() {
    if (!chip || !chip.classList.contains('on')) return;
    clearTimeout(hideT);
    hideT = setTimeout(() => chip.classList.remove('on'), Math.max(0, 450 - (Date.now() - shownAt)));
  }
  function busyChanged() {
    if (window.__rcaBusy > 0) { if (!showT && !(chip && chip.classList.contains('on'))) showT = setTimeout(show, 450); }
    else { clearTimeout(showT); showT = null; hide(); }
  }
  document.addEventListener('rca-busy', busyChanged);

  function begin() { start(); busyChanged(); }
  if (document.body) begin(); else document.addEventListener('DOMContentLoaded', begin);
})();
