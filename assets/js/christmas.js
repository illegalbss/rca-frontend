/* CHRISTMAS LOOK — public website only.
   Switches itself on from 1 December to 6 January (Nigeria time) and
   off the rest of the year, so nothing has to be removed by hand.
   - gentle snow (stops for people who turn off motion on their device,
     and pauses while the tab is hidden)
   - a Santa hat on the school badge in the menu
   - a row of twinkling lights under the menu
   - a small "Merry Christmas" greeting that can be closed */
(function () {
  const now = new Date(Date.now() + 3600e3);           // Lagos is UTC+1
  const m = now.getUTCMonth(), d = now.getUTCDate();
  const on = m === 11 || (m === 0 && d <= 6) || /[?&]xmas=1/.test(location.search);
  if (!on || /[?&]xmas=0/.test(location.search)) return;

  const season = m === 11 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const css = `
    .xmas-snow{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9990}
    .site-header .logo,.nav-drawer .logo{position:relative}
    .xmas-hat{position:absolute;left:-8px;top:-5px;width:34px;height:29px;pointer-events:none;transform:rotate(-18deg);z-index:2;filter:drop-shadow(0 1px 1px rgba(0,0,0,.25))}
    .xmas-lights{position:absolute;left:0;right:0;bottom:-9px;height:14px;pointer-events:none;overflow:hidden;
      display:flex;justify-content:space-around;align-items:flex-start}
    .xmas-lights::before{content:"";position:absolute;left:0;right:0;top:2px;height:2px;background:#2f4f2f;border-radius:2px}
    .xmas-lights i{position:relative;top:3px;width:7px;height:10px;border-radius:50% 50% 50% 50%/60% 60% 40% 40%;
      background:var(--c);box-shadow:0 0 6px 1px var(--c);animation:xmas-twinkle 2.4s ease-in-out infinite;animation-delay:var(--t)}
    @keyframes xmas-twinkle{0%,100%{opacity:1}50%{opacity:.35;box-shadow:none}}
    .xmas-card{position:fixed;left:14px;bottom:calc(14px + env(safe-area-inset-bottom));z-index:8999;
      max-width:min(340px,calc(100vw - 190px));min-width:200px;display:flex;gap:10px;align-items:flex-start;
      background:linear-gradient(135deg,#6B0F1A,#8B1A28);color:#fff;border:2px solid #C9960C;border-radius:14px;
      padding:10px 34px 10px 12px;box-shadow:0 8px 24px rgba(0,0,0,.25);font:14px/1.4 Inter,Arial,sans-serif;
      animation:xmas-in .5s ease-out}
    .xmas-card b{display:block;color:#F5D57A;font-family:Poppins,Arial,sans-serif;font-size:15px}
    .xmas-card .xmas-tree{font-size:26px;line-height:1}
    .xmas-card button{position:absolute;top:4px;right:6px;background:none;border:0;color:#fff;font-size:18px;line-height:1;cursor:pointer;padding:4px;opacity:.8}
    .xmas-card button:hover,.xmas-card button:focus-visible{opacity:1}
    @keyframes xmas-in{from{transform:translateY(20px);opacity:0}to{transform:none;opacity:1}}
    @media (max-width:600px){.xmas-card{max-width:calc(100vw - 28px);bottom:calc(74px + env(safe-area-inset-bottom));font-size:13px}}
    @media (prefers-reduced-motion:reduce){.xmas-lights i,.xmas-card{animation:none}}
    @media print{.xmas-snow,.xmas-hat,.xmas-lights,.xmas-card{display:none!important}}`;

  function start() {
    const st = document.createElement('style');
    st.textContent = css;
    document.head.appendChild(st);

    // Santa hat on the badge in the top menu (not the footer one).
    document.querySelectorAll('.site-header .logo, .nav-drawer .logo').forEach(logo => {
      if (logo.querySelector('.xmas-hat')) return;
      logo.insertAdjacentHTML('afterbegin',
        '<svg class="xmas-hat" viewBox="0 0 40 34" aria-hidden="true">' +
        '<path d="M6 26 C9 12 19 3 31 6 C27 10 26 17 30 24 Z" fill="#d61f2c"/>' +
        '<path d="M31 6 C27 10 26 17 30 24 L27 25 C23 18 24 11 31 6Z" fill="#a8121d"/>' +
        '<rect x="3" y="23" width="30" height="8" rx="4" fill="#fff"/>' +
        '<circle cx="32" cy="6" r="4.5" fill="#fff"/></svg>');
    });

    // Twinkling lights along the bottom of the menu bar.
    const nav = document.querySelector('.site-header .navbar-wrap') || document.querySelector('.site-header');
    if (nav && !nav.querySelector('.xmas-lights')) {
      if (getComputedStyle(nav).position === 'static') nav.style.position = 'relative';
      const colours = ['#e53935', '#fdd835', '#43a047', '#1e88e5', '#fb8c00'];
      const n = Math.max(10, Math.min(36, Math.round(innerWidth / 42)));
      nav.insertAdjacentHTML('beforeend', '<div class="xmas-lights" aria-hidden="true">' +
        Array.from({ length: n }, (_, i) => `<i style="--c:${colours[i % 5]};--t:${(i % 4) * 0.6}s"></i>`).join('') + '</div>');
    }

    greeting();
    if (!calm) snow();
  }

  function greeting() {
    const key = 'rca_xmas_closed_' + season;
    try { if (localStorage.getItem(key)) return; } catch (e) { /* private mode */ }
    const card = document.createElement('div');
    card.className = 'xmas-card';
    card.setAttribute('role', 'note');
    card.innerHTML = '<span class="xmas-tree" aria-hidden="true">🎄</span>' +
      '<span><b>Merry Christmas!</b>and a happy New Year from all of us at Royal Crystal Academy.</span>' +
      '<button type="button" aria-label="Close the Christmas greeting">&times;</button>';
    card.querySelector('button').addEventListener('click', () => {
      card.remove();
      try { localStorage.setItem(key, '1'); } catch (e) { /* ignore */ }
    });
    document.body.appendChild(card);
  }

  function snow() {
    const cv = document.createElement('canvas');
    cv.className = 'xmas-snow';
    cv.setAttribute('aria-hidden', 'true');
    document.body.appendChild(cv);
    const cx = cv.getContext('2d');
    let W, H, flakes = [], raf = 0, last = 0;
    const make = top => ({
      x: Math.random() * W, y: top ? -10 : Math.random() * H,
      r: 1.2 + Math.random() * 2.6, s: 0.35 + Math.random() * 0.9,
      w: Math.random() * Math.PI * 2, o: 0.55 + Math.random() * 0.4
    });
    function size() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = innerWidth; H = innerHeight;
      cv.width = W * dpr; cv.height = H * dpr;
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const want = Math.round(Math.min(70, W / 18));
      while (flakes.length < want) flakes.push(make(false));
      flakes.length = want;
    }
    function frame(t) {
      const dt = Math.min(3, (t - last) / 16.7 || 1); last = t;
      cx.clearRect(0, 0, W, H);
      for (const f of flakes) {
        f.y += f.s * dt; f.w += 0.012 * dt; f.x += Math.sin(f.w) * 0.35 * dt;
        if (f.y > H + 6) Object.assign(f, make(true));
        cx.beginPath();
        cx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        cx.fillStyle = `rgba(255,255,255,${f.o})`;
        cx.shadowColor = 'rgba(90,110,140,.55)';
        cx.shadowBlur = 2;
        cx.fill();
      }
      raf = requestAnimationFrame(frame);
    }
    size();
    addEventListener('resize', size);
    document.addEventListener('visibilitychange', () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) { last = 0; raf = requestAnimationFrame(frame); }
    });
    raf = requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
