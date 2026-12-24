/* SEASON LOOKS — public website only.
   Each celebration switches itself on and off by the date (Nigeria time),
   every year, so nothing has to be added or removed by hand:
     New Year          1 – 7 January        gold confetti, party hat
     Easter            Palm Sunday – Easter Monday + 2 days (worked out
                       for each year)       spring petals, Easter egg
     Children's Day    25 – 27 May          balloons rising
     Independence Day  29 Sept – 2 October  green & white confetti, flag
     Christmas         1 – 31 December      snow, Santa hat
   Each one has: a small picture on the school badge, a row of lights
   under the menu, something gently moving on the screen (left out for
   people who turn off motion on their phone), and a greeting that can
   be closed. Nothing shows on printouts.
   To preview any season: add ?season=easter (or newyear, children,
   independence, christmas) to the address. ?season=off hides them. */
(function () {
  const now = new Date(Date.now() + 3600e3);               // Lagos is UTC+1
  const Y = now.getUTCFullYear();
  const md = (m, d) => Date.UTC(Y, m - 1, d);
  const today = Date.UTC(Y, now.getUTCMonth(), now.getUTCDate());

  // Easter Sunday (Gregorian), Anonymous algorithm.
  function easter(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4,
      f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30,
      i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
      month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    return Date.UTC(y, month - 1, day);
  }
  const E = easter(Y), DAY = 864e5;

  const HATS = {
    santa: '<path d="M6 26 C9 12 19 3 31 6 C27 10 26 17 30 24 Z" fill="#d61f2c"/><path d="M31 6 C27 10 26 17 30 24 L27 25 C23 18 24 11 31 6Z" fill="#a8121d"/><rect x="3" y="23" width="30" height="8" rx="4" fill="#fff"/><circle cx="32" cy="6" r="4.5" fill="#fff"/>',
    party: '<path d="M8 30 L20 2 L32 30 Z" fill="#C9960C"/><path d="M11 23 L29 23 M14 16 L26 16 M17 9 L23 9" stroke="#6B0F1A" stroke-width="3"/><circle cx="20" cy="3" r="3.5" fill="#e53935"/><rect x="6" y="28" width="28" height="4" rx="2" fill="#6B0F1A"/>',
    egg: '<ellipse cx="20" cy="18" rx="12" ry="15" fill="#f8bbd0"/><path d="M8.5 14 Q14 10 20 14 T31.5 14" stroke="#7e57c2" stroke-width="3" fill="none"/><path d="M8.5 21 Q14 25 20 21 T31.5 21" stroke="#43a047" stroke-width="3" fill="none"/><circle cx="20" cy="27" r="2" fill="#fdd835"/>',
    balloon: '<ellipse cx="20" cy="13" rx="10" ry="12" fill="#e53935"/><ellipse cx="16" cy="9" rx="3" ry="4" fill="#fff" opacity=".45"/><path d="M18 25 L22 25 L20 28 Z" fill="#b71c1c"/><path d="M20 28 Q16 31 21 34" stroke="#555" stroke-width="1.3" fill="none"/>',
    flag: '<rect x="4" y="5" width="2.5" height="28" rx="1" fill="#6d4c41"/><rect x="6.5" y="6" width="9" height="14" fill="#008751"/><rect x="15.5" y="6" width="9" height="14" fill="#fff"/><rect x="24.5" y="6" width="9" height="14" fill="#008751"/>'
  };

  const SEASONS = {
    newyear: {
      on: today >= md(1, 1) && today <= md(1, 7),
      hat: 'party', lights: ['#C9960C', '#F5D57A', '#fff', '#e53935'], fall: 'confetti',
      colours: ['#C9960C', '#F5D57A', '#e53935', '#1e88e5', '#43a047', '#fff'],
      icon: '🎉', title: `Happy New Year ${Y}!`,
      text: 'Wishing every family at Royal Crystal Academy a happy and successful new year.'
    },
    easter: {
      on: today >= E - 7 * DAY && today <= E + 3 * DAY,
      hat: 'egg', lights: ['#f8bbd0', '#ce93d8', '#fff59d', '#a5d6a7', '#90caf9'], fall: 'petals',
      colours: ['#f8bbd0', '#ce93d8', '#fff59d', '#c5e1a5', '#ffffff'],
      icon: '🐣', title: 'Happy Easter!',
      text: 'Wishing you and your family joy and peace this Easter, from all of us at Royal Crystal Academy.'
    },
    children: {
      on: today >= md(5, 25) && today <= md(5, 27),
      hat: 'balloon', lights: ['#e53935', '#fdd835', '#43a047', '#1e88e5', '#fb8c00', '#8e24aa'], fall: 'balloons',
      colours: ['#e53935', '#fdd835', '#43a047', '#1e88e5', '#fb8c00', '#8e24aa'],
      icon: '🎈', title: "Happy Children's Day!",
      text: 'To every pupil of Royal Crystal Academy: you are our pride and our future.'
    },
    independence: {
      on: today >= md(9, 29) && today <= md(10, 2),
      hat: 'flag', lights: ['#008751', '#ffffff'], fall: 'confetti',
      colours: ['#008751', '#ffffff', '#008751', '#e8f5e9'],
      icon: '<svg viewBox="0 0 40 34" width="30" height="26">' + HATS.flag + '</svg>', title: 'Happy Independence Day, Nigeria!',
      text: 'Celebrating our nation with pride, from all of us at Royal Crystal Academy.'
    },
    christmas: {
      on: now.getUTCMonth() === 11,
      hat: 'santa', lights: ['#e53935', '#fdd835', '#43a047', '#1e88e5', '#fb8c00'], fall: 'snow',
      colours: ['#ffffff'],
      icon: '🎄', title: 'Merry Christmas!',
      text: 'And a happy New Year from all of us at Royal Crystal Academy.'
    }
  };

  const ask = (location.search.match(/[?&]season=([a-z]+)/) || [])[1];
  if (ask === 'off') return;
  const key = SEASONS[ask] ? ask : Object.keys(SEASONS).find(k => SEASONS[k].on);
  if (!key) return;
  const S = SEASONS[key];
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const css = `
    .ss-fall{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9990}
    .site-header .logo,.nav-drawer .logo{position:relative}
    .ss-hat{position:absolute;left:-8px;top:-5px;width:34px;height:29px;pointer-events:none;transform:rotate(-18deg);z-index:2;filter:drop-shadow(0 1px 1px rgba(0,0,0,.25))}
    .ss-lights{position:absolute;left:0;right:0;bottom:-9px;height:14px;pointer-events:none;overflow:hidden;display:flex;justify-content:space-around;align-items:flex-start}
    .ss-lights::before{content:"";position:absolute;left:0;right:0;top:2px;height:2px;background:#2f4f2f;border-radius:2px}
    .ss-lights i{position:relative;top:3px;width:7px;height:10px;border-radius:50% 50% 50% 50%/60% 60% 40% 40%;
      background:var(--c);box-shadow:0 0 6px 1px var(--c);animation:ss-twinkle 2.4s ease-in-out infinite;animation-delay:var(--t)}
    @keyframes ss-twinkle{0%,100%{opacity:1}50%{opacity:.35;box-shadow:none}}
    .ss-card{position:fixed;left:14px;bottom:calc(14px + env(safe-area-inset-bottom));z-index:8999;
      max-width:min(340px,calc(100vw - 190px));min-width:200px;display:flex;gap:10px;align-items:flex-start;
      background:linear-gradient(135deg,#6B0F1A,#8B1A28);color:#fff;border:2px solid #C9960C;border-radius:14px;
      padding:10px 34px 10px 12px;box-shadow:0 8px 24px rgba(0,0,0,.25);font:14px/1.4 Inter,Arial,sans-serif;animation:ss-in .5s ease-out}
    .ss-card b{display:block;color:#F5D57A;font-family:Poppins,Arial,sans-serif;font-size:15px}
    .ss-card .ss-ico{font-size:26px;line-height:1}
    .ss-card button{position:absolute;top:4px;right:6px;background:none;border:0;color:#fff;font-size:18px;line-height:1;cursor:pointer;padding:4px;opacity:.8}
    .ss-card button:hover,.ss-card button:focus-visible{opacity:1}
    @keyframes ss-in{from{transform:translateY(20px);opacity:0}to{transform:none;opacity:1}}
    @media (max-width:600px){.ss-card{max-width:calc(100vw - 28px);bottom:calc(74px + env(safe-area-inset-bottom));font-size:13px}}
    @media (prefers-reduced-motion:reduce){.ss-lights i,.ss-card{animation:none}}
    @media print{.ss-fall,.ss-hat,.ss-lights,.ss-card{display:none!important}}`;

  function start() {
    const st = document.createElement('style');
    st.textContent = css;
    document.head.appendChild(st);

    document.querySelectorAll('.site-header .logo, .nav-drawer .logo').forEach(logo => {
      if (logo.querySelector('.ss-hat')) return;
      logo.insertAdjacentHTML('afterbegin', `<svg class="ss-hat" viewBox="0 0 40 34" aria-hidden="true">${HATS[S.hat]}</svg>`);
    });

    const nav = document.querySelector('.site-header .navbar-wrap') || document.querySelector('.site-header');
    if (nav && !nav.querySelector('.ss-lights')) {
      if (getComputedStyle(nav).position === 'static') nav.style.position = 'relative';
      const n = Math.max(10, Math.min(36, Math.round(innerWidth / 42)));
      nav.insertAdjacentHTML('beforeend', '<div class="ss-lights" aria-hidden="true">' +
        Array.from({ length: n }, (_, i) => `<i style="--c:${S.lights[i % S.lights.length]};--t:${(i % 4) * 0.6}s"></i>`).join('') + '</div>');
    }

    greeting();
    if (!calm) fall();
  }

  function greeting() {
    const k = `rca_season_closed_${key}_${Y}`;
    try { if (localStorage.getItem(k)) return; } catch (e) { /* private mode */ }
    const card = document.createElement('div');
    card.className = 'ss-card';
    card.setAttribute('role', 'note');
    card.innerHTML = `<span class="ss-ico" aria-hidden="true">${S.icon}</span><span><b>${S.title}</b>${S.text}</span>` +
      '<button type="button" aria-label="Close the greeting">&times;</button>';
    card.querySelector('button').addEventListener('click', () => {
      card.remove();
      try { localStorage.setItem(k, '1'); } catch (e) { /* ignore */ }
    });
    document.body.appendChild(card);
  }

  /* Gently moving pieces: snow, confetti, petals or rising balloons. */
  function fall() {
    const cv = document.createElement('canvas');
    cv.className = 'ss-fall';
    cv.setAttribute('aria-hidden', 'true');
    document.body.appendChild(cv);
    const cx = cv.getContext('2d');
    const up = S.fall === 'balloons';
    let W, H, bits = [], raf = 0, last = 0;
    const pick = () => S.colours[Math.floor(Math.random() * S.colours.length)];
    const make = edge => ({
      x: Math.random() * W,
      y: edge ? (up ? H + 40 : -12) : Math.random() * H,
      r: up ? 9 + Math.random() * 7 : S.fall === 'snow' ? 1.2 + Math.random() * 2.6 : 3 + Math.random() * 3,
      s: up ? 0.5 + Math.random() * 0.6 : 0.35 + Math.random() * 0.9,
      w: Math.random() * Math.PI * 2, a: Math.random() * Math.PI, spin: (Math.random() - 0.5) * 0.08,
      o: 0.55 + Math.random() * 0.4, c: pick()
    });
    function size() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = innerWidth; H = innerHeight;
      cv.width = W * dpr; cv.height = H * dpr;
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const want = Math.round(Math.min(up ? 14 : 70, W / (up ? 90 : 18)));
      while (bits.length < want) bits.push(make(false));
      bits.length = want;
    }
    function draw(b) {
      cx.save();
      cx.globalAlpha = b.o;
      cx.translate(b.x, b.y);
      if (S.fall === 'snow') {
        cx.beginPath(); cx.arc(0, 0, b.r, 0, Math.PI * 2);
        cx.fillStyle = '#fff'; cx.shadowColor = 'rgba(90,110,140,.55)'; cx.shadowBlur = 2; cx.fill();
      } else if (S.fall === 'confetti') {
        cx.rotate(b.a); cx.fillStyle = b.c; cx.shadowColor = 'rgba(0,0,0,.25)'; cx.shadowBlur = 1.5;
        cx.fillRect(-b.r, -b.r / 2.4, b.r * 2, b.r / 1.2);
      } else if (S.fall === 'petals') {
        cx.rotate(b.a); cx.beginPath(); cx.ellipse(0, 0, b.r * 1.3, b.r * 0.7, 0, 0, Math.PI * 2);
        cx.fillStyle = b.c; cx.shadowColor = 'rgba(0,0,0,.2)'; cx.shadowBlur = 2; cx.fill();
      } else {
        cx.globalAlpha = Math.min(0.85, b.o);
        cx.beginPath(); cx.moveTo(0, b.r * 1.2); cx.quadraticCurveTo(-4, b.r * 2, 2, b.r * 2.9);
        cx.strokeStyle = 'rgba(80,80,80,.6)'; cx.lineWidth = 1; cx.stroke();
        cx.beginPath(); cx.ellipse(0, 0, b.r, b.r * 1.2, 0, 0, Math.PI * 2); cx.fillStyle = b.c; cx.fill();
        cx.beginPath(); cx.ellipse(-b.r * 0.35, -b.r * 0.4, b.r * 0.25, b.r * 0.35, 0, 0, Math.PI * 2); cx.fillStyle = 'rgba(255,255,255,.45)'; cx.fill();
      }
      cx.restore();
    }
    function frame(t) {
      const dt = Math.min(3, (t - last) / 16.7 || 1); last = t;
      cx.clearRect(0, 0, W, H);
      for (const b of bits) {
        b.y += (up ? -b.s : b.s) * dt; b.w += 0.012 * dt; b.x += Math.sin(b.w) * (up ? 0.25 : 0.35) * dt; b.a += b.spin * dt;
        if (up ? b.y < -60 : b.y > H + 12) Object.assign(b, make(true));
        draw(b);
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
