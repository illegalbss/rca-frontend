/* ============================================
   SCHOOL APP (PWA) — pwa.js
   Royal Crystal Academy — loaded on every page
   ============================================
   • Registers the service worker (/sw.js — public files only, never
     API data; see that file).
   • "📱 Install School App" button on the start screen, homepage, parent
     login, parent portal and staff login:
       - Android/Chrome/Edge: opens the browser's own install prompt
       - iPhone/iPad Safari: shows Share → "Add to Home Screen" steps
       - other browsers: shows where to find "Install / Add to Home screen"
     Shown on every public page; hidden when already running as the
     installed app or after install. "Not now" hides it only until the
     next page opens. Nothing is stored on the phone.
   • Phones: a full-screen "Get the school app" screen (Install button,
     "Open in Chrome" from WhatsApp/Facebook, Safari steps on iPhone).
   • A bar while offline ("live information needs internet").
   • When a new version is deployed, a small "Refresh" bar — never a
     forced reload, so nobody loses what they're doing.
*/
(function () {
  // Every public page of the website, plus the app start screen, parent
  // portal and logins.
  const INSTALL_PAGES = ['/', '/index.html', '/app.html', '/parent-login.html', '/admin/parent-portal.html', '/admin/login.html',
    '/about.html', '/admissions.html', '/news-events.html', '/gallery.html', '/ict-department.html',
    '/academic-calendar.html', '/contact.html'];
  const DISMISS_KEY = 'rca_pwa_install_dismissed_until';  // old 3-day hide; cleared below
  const COLOR = '#6B0F1A';

  const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const ua = navigator.userAgent;
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isMobile = isIOS || isAndroid;
  const path = location.pathname.replace(/\/+$/, '') || '/';

  /* ---------- service worker ---------- */
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => {
      const hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then(reg => {
        // Look for a newer version on every page load and every 30 minutes.
        reg.update().catch(() => {});
        setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
      }).catch(() => {});
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (hadController) showBar('update', '🔄 A new version of the school app is ready.', 'Refresh', () => location.reload());
      });
    });
  }

  /* ---------- styles (injected once) ---------- */
  function css() {
    if (document.getElementById('rcaPwaCss')) return;
    const s = document.createElement('style');
    s.id = 'rcaPwaCss';
    s.textContent = `
      .rca-pwa-btn{position:fixed;right:14px;bottom:calc(14px + env(safe-area-inset-bottom));z-index:9000;display:flex;align-items:center;gap:8px;
        background:${COLOR};color:#fff;border:0;border-radius:999px;padding:12px 16px 12px 14px;font:700 15px Arial,sans-serif;
        box-shadow:0 6px 20px rgba(0,0,0,.25);cursor:pointer;min-height:48px}
      .rca-pwa-btn .x{margin-left:4px;width:26px;height:26px;border-radius:50%;background:rgba(255,255,255,.2);display:inline-flex;align-items:center;justify-content:center;font-size:14px}
      .rca-pwa-bar{position:fixed;left:0;right:0;top:0;z-index:9500;display:flex;align-items:center;justify-content:center;gap:12px;flex-wrap:wrap;
        padding:10px 14px;padding-top:calc(10px + env(safe-area-inset-top));font:600 14px Arial,sans-serif;text-align:center}
      .rca-pwa-bar.offline{background:#92400e;color:#fff}
      .rca-pwa-bar.update{background:#065f46;color:#fff;top:auto;bottom:0;padding-bottom:calc(10px + env(safe-area-inset-bottom))}
      .rca-pwa-bar button{background:#fff;color:#111827;border:0;border-radius:8px;padding:8px 14px;font:700 14px Arial,sans-serif;min-height:40px;cursor:pointer}
      .rca-pwa-modal{position:fixed;inset:0;z-index:9800;background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center;padding:12px}
      @media(min-width:600px){.rca-pwa-modal{align-items:center}}
      .rca-pwa-sheet{background:#fff;color:#1f2937;border-radius:18px;max-width:440px;width:100%;padding:22px 20px calc(20px + env(safe-area-inset-bottom));font:16px/1.5 Arial,sans-serif;max-height:90vh;overflow:auto}
      .rca-pwa-sheet h3{margin:0 0 6px;color:${COLOR};font-size:19px;display:flex;align-items:center;gap:10px}
      .rca-pwa-sheet h3 img{width:40px;height:40px;object-fit:contain}
      .rca-pwa-sheet ol{padding-left:22px;margin:12px 0}.rca-pwa-sheet li{margin-bottom:10px}
      .rca-pwa-sheet .ok{width:100%;min-height:50px;border:0;border-radius:12px;background:${COLOR};color:#fff;font:700 16px Arial,sans-serif;cursor:pointer;margin-top:6px}
      .rca-pwa-sheet .soft{width:100%;min-height:44px;border:0;background:none;color:#6b7280;font:600 15px Arial,sans-serif;cursor:pointer}
      .rca-pwa-sheet .why{background:#f5eef0;border-radius:10px;padding:10px 12px;font-size:14px;color:#4b5563}
      .rca-pwa-ico{display:inline-flex;vertical-align:middle;background:#eef2ff;border-radius:6px;padding:2px 6px;font-weight:700}`;
    document.head.appendChild(s);
  }

  function showBar(kind, text, actionLabel, action) {
    css();
    let bar = document.querySelector(`.rca-pwa-bar.${kind}`);
    if (!bar) { bar = document.createElement('div'); bar.className = `rca-pwa-bar ${kind}`; document.body.appendChild(bar); }
    bar.innerHTML = `<span>${text}</span>`;
    if (actionLabel) { const b = document.createElement('button'); b.textContent = actionLabel; b.onclick = action; bar.appendChild(b); }
  }
  const hideBar = kind => document.querySelector(`.rca-pwa-bar.${kind}`)?.remove();

  /* ---------- automatic refresh after an update ----------
     Each file on the website has a fingerprint (ETag) that changes when
     we update it. The app remembers the fingerprints of this page and its
     scripts/styles, and checks again when it is opened or brought back,
     and every 10 minutes. If something changed:
       • coming back to the app with nothing unsaved → it refreshes itself
       • otherwise → the green "Refresh" bar, so no typing is ever lost.
     Pages with their own auto-save (Score Entry, Class Review) say when
     they are safe via window.RCA_SAFE_TO_RELOAD. Only public files are
     checked; nothing personal is sent. */
  (function autoRefresh() {
    if (!/^https?:$/.test(location.protocol) || !window.fetch) return;
    const files = () => {
      const set = new Set([location.pathname]);
      document.querySelectorAll('script[src], link[rel="stylesheet"][href]').forEach(el => {
        try { const u = new URL(el.src || el.href, location.href); if (u.origin === location.origin && !u.pathname.startsWith('/api/')) set.add(u.pathname); } catch (e) { /* skip */ }
      });
      return [...set].slice(0, 40);
    };
    async function fingerprints(list) {
      const out = {};
      await Promise.all(list.map(async p => {
        try {
          const r = await fetch(p, { method: 'HEAD', cache: 'no-store' });
          if (r.ok) out[p] = r.headers.get('etag') || r.headers.get('last-modified') || '';
        } catch (e) { /* offline: try later */ }
      }));
      return out;
    }
    function unsavedWork() {
      const f = document.activeElement;
      if (f && f.matches && f.matches('input:not([type=search]), textarea, [contenteditable="true"]')) return true;
      if (typeof window.RCA_SAFE_TO_RELOAD === 'function') return !window.RCA_SAFE_TO_RELOAD();
      return [...document.querySelectorAll('input, textarea')].some(el => {
        if (el.disabled || ['search', 'hidden', 'button', 'submit', 'file'].includes(el.type)) return false;
        if (el.type === 'checkbox' || el.type === 'radio') return el.checked !== el.defaultChecked;
        return el.value !== el.defaultValue;
      });
    }
    let base = null, busy = false, told = false;
    async function check(cameBack) {
      if (busy || told || document.hidden || navigator.onLine === false) return;
      busy = true;
      try {
        const now = await fingerprints(files());
        if (!base) { base = now; return; }
        const changed = Object.keys(now).some(p => base[p] && now[p] && base[p] !== now[p]);
        if (!changed) return;
        let last = 0;
        try { last = Number(sessionStorage.getItem('rca_auto_refresh_at')) || 0; } catch (e) { /* ignore */ }
        if (cameBack && !unsavedWork() && Date.now() - last > 120000) {
          try { sessionStorage.setItem('rca_auto_refresh_at', String(Date.now())); } catch (e) { /* ignore */ }
          location.reload();
          return;
        }
        told = true;
        showBar('update', '🔄 The school app has been updated.', 'Refresh', () => location.reload());
      } finally { busy = false; }
    }
    window.addEventListener('load', () => setTimeout(() => check(false), 3000));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(true); });
    setInterval(() => check(false), 10 * 60 * 1000);
    window.RCA_CHECK_UPDATE = check;   // for testing
  })();

  /* ---------- offline / online ---------- */
  function offlineBar() {
    showBar('offline', "📡 You're offline. Results, fees and signing in need an internet connection.");
  }
  window.addEventListener('offline', offlineBar);
  window.addEventListener('online', () => hideBar('offline'));
  document.addEventListener('DOMContentLoaded', () => { if (!navigator.onLine) offlineBar(); });

  /* ---------- install button ---------- */
  let deferredPrompt = null;
  // "Not now" / ✕ only hides the button until the next page opens, so it is
  // never lost on a phone where someone closed it by mistake.
  let dismissedThisPage = false;
  try { localStorage.removeItem(DISMISS_KEY); } catch (e) {}
  const canShowHere = () => INSTALL_PAGES.includes(path) && !isStandalone() && !dismissedThisPage;

  function sheet(html) {
    css();
    const m = document.createElement('div');
    m.className = 'rca-pwa-modal';
    m.innerHTML = `<div class="rca-pwa-sheet">${html}</div>`;
    m.addEventListener('click', e => { if (e.target === m) m.remove(); });
    document.body.appendChild(m);
    return m;
  }
  const header = `<h3><img src="/assets/icons/icon-192.png" alt="">Install the School App</h3>`;
  const why = `<p class="why">📱 Put Royal Crystal Academy on your phone's home screen and open it like any other app.
     It's free, uses very little space, and <strong>doesn't need the Play Store or App Store</strong>.</p>`;

  function showInstructions() {
    const steps = isIOS
      ? `<ol><li>Tap the <span class="rca-pwa-ico">Share ⬆</span> button at the bottom of Safari (on iPad it's at the top).</li>
           <li>Scroll down and tap <strong>“Add to Home Screen”</strong> <span class="rca-pwa-ico">＋</span>.</li>
           <li>Tap <strong>Add</strong>. The school badge appears on your home screen.</li></ol>
         <p style="font-size:14px;color:#6b7280">Use <strong>Safari</strong> — on iPhone other browsers can't add apps to the home screen.</p>`
      : `<ol><li>Tap the browser menu <span class="rca-pwa-ico">⋮</span> (top-right corner).</li>
           <li>Tap <strong>“Install app”</strong> or <strong>“Add to Home screen”</strong>.</li>
           <li>Tap <strong>Install</strong> / <strong>Add</strong>. The school badge appears on your home screen.</li></ol>`;
    const m = sheet(`${header}${why}${steps}<button class="ok">OK, got it</button><button class="soft">Not now</button>`);
    m.querySelector('.ok').onclick = () => m.remove();
    m.querySelector('.soft').onclick = () => { dismiss(); m.remove(); };
  }

  function dismiss() {
    dismissedThisPage = true;
    document.querySelector('.rca-pwa-btn')?.remove();
  }

  async function onInstallClick() {
    // iPhone/iPad have no install prompt — always show the Safari steps.
    if (deferredPrompt && !isIOS) {
      const m = sheet(`${header}${why}<button class="ok">Install now</button><button class="soft">Not now</button>`);
      m.querySelector('.soft').onclick = () => { dismiss(); m.remove(); };
      m.querySelector('.ok').onclick = async () => {
        m.remove();
        const p = deferredPrompt; deferredPrompt = null;
        p.prompt();
        const choice = await p.userChoice.catch(() => null);
        if (choice && choice.outcome === 'accepted') document.querySelector('.rca-pwa-btn')?.remove();
      };
      return;
    }
    showInstructions();
  }

  function showButton() {
    if (!canShowHere() || document.querySelector('.rca-pwa-btn')) return;
    css();
    const b = document.createElement('button');
    b.className = 'rca-pwa-btn';
    b.type = 'button';
    b.setAttribute('aria-label', 'Install the school app');
    b.innerHTML = `<span>📱 Install School App</span><span class="x" role="button" aria-label="Not now" title="Not now">✕</span>`;
    b.addEventListener('click', e => {
      if (e.target.classList.contains('x')) { e.stopPropagation(); dismiss(); return; }
      onInstallClick();
    });
    document.body.appendChild(b);
  }

  // Chrome/Edge/Samsung Internet: the browser says the site is installable.
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredPrompt = e;
    if (document.body) showButton(); else document.addEventListener('DOMContentLoaded', showButton);
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    document.querySelector('.rca-pwa-btn')?.remove();
    // (No long "dismissed" timer here: if the app is later removed, the
    // browser offers it again and so do we.)
  });
  // iPhone/iPad (no install prompt exists) and other mobile browsers:
  // offer the step-by-step instructions instead.
  document.addEventListener('DOMContentLoaded', () => {
    if (isIOS) showButton();
    else if (isMobile) setTimeout(() => { if (!deferredPrompt) showButton(); }, 3000);
  });

  /* ---------- full-screen "Get the school app" screen (phones) ----------
     Shown when a phone opens the website in a browser (not the installed
     app). Browsers never allow a website to install itself without the
     person tapping, so this makes it as easy as possible:
       - Chrome / Samsung Internet that can install → one "Install" button
       - inside WhatsApp, Facebook, Instagram… or another browser on
         Android → "Open in Chrome" (then install there)
       - iPhone → the Safari "Add to Home Screen" steps
     "Continue in the browser" hides it until the browser is closed. */
  const LATER_KEY = 'rca_install_later';
  const inApp = /FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\/|Snapchat|TikTok|musical_ly|Telegram|; wv\)/i.test(ua);
  const isChromeAndroid = isAndroid && /Chrome\/\d/.test(ua) && !/EdgA|SamsungBrowser|OPR|Opera|UCBrowser|Firefox|MiuiBrowser|HeyTap|YaBrowser|Vivo|Edg\//.test(ua) && !inApp;
  const isSafariIOS = isIOS && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua) && !inApp;
  let screenEl = null;

  function chromeIntent() {
    const fallback = encodeURIComponent(location.href);
    return `intent://${location.host}${location.pathname}${location.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${fallback};end`;
  }

  function screenCss() {
    if (document.getElementById('rcaInstallCss')) return;
    const s = document.createElement('style');
    s.id = 'rcaInstallCss';
    s.textContent = `
      .rca-inst{position:fixed;inset:0;z-index:9900;background:linear-gradient(160deg,#4A0A12 0%,${COLOR} 55%,#8B1A28 100%);color:#fff;
        display:flex;flex-direction:column;align-items:center;overflow-y:auto;padding:calc(28px + env(safe-area-inset-top)) 22px calc(22px + env(safe-area-inset-bottom));
        font:16px/1.5 Arial,sans-serif;text-align:center}
      .rca-inst .logo{width:96px;height:96px;border-radius:22px;background:#fff;padding:8px;box-shadow:0 10px 30px rgba(0,0,0,.3);object-fit:contain}
      .rca-inst h2{margin:16px 0 6px;font:800 24px/1.25 Arial,sans-serif;color:#fff !important}
      .rca-inst .card b{color:${COLOR}}
      .rca-inst .lead{margin:0 0 16px;color:#f5e6c8;font-size:15.5px;max-width:420px}
      .rca-inst ul{list-style:none;padding:0;margin:0 0 20px;text-align:left;max-width:380px;width:100%}
      .rca-inst li{display:flex;gap:10px;align-items:flex-start;margin:0 0 9px;font-size:15px}
      .rca-inst li b{color:#F5D57A}
      .rca-inst .card{background:#fff;color:#1f2937;border-radius:18px;padding:18px;max-width:420px;width:100%;text-align:left;box-shadow:0 10px 30px rgba(0,0,0,.25)}
      .rca-inst .card h3{margin:0 0 8px;color:${COLOR};font-size:17px}
      .rca-inst .card ol{margin:6px 0 4px;padding-left:22px}.rca-inst .card li{display:list-item;margin-bottom:8px;font-size:15px}
      .rca-inst .big{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:56px;border:0;border-radius:14px;background:#C9960C;color:#2b0a0f;
        font:800 18px Arial,sans-serif;cursor:pointer;text-decoration:none;box-shadow:0 6px 18px rgba(0,0,0,.25)}
      .rca-inst .card .big{background:${COLOR};color:#fff}
      .rca-inst .sec{display:block;width:100%;margin-top:10px;min-height:46px;border:2px solid ${COLOR};border-radius:12px;background:#fff;color:${COLOR};font:700 15px Arial,sans-serif;cursor:pointer;text-decoration:none;line-height:42px;text-align:center}
      .rca-inst .ico{display:inline-flex;vertical-align:middle;background:#eef2ff;border-radius:6px;padding:1px 7px;font-weight:700}
      .rca-inst .later{margin-top:18px;background:none;border:0;color:#f5e6c8;text-decoration:underline;font:600 14px Arial,sans-serif;cursor:pointer;padding:10px}
      .rca-inst .note{font-size:13px;color:#6b7280;margin:8px 0 0}
      .rca-inst .done{font-size:17px;font-weight:700;color:#15803d}`;
    document.head.appendChild(s);
  }

  function screenBody() {
    if (deferredPrompt) {
      return `<button type="button" class="big" data-act="install">📲 Install the app</button>
        <p class="note" style="color:#f5e6c8;text-align:center">Free · no Play Store needed · takes 5 seconds</p>`;
    }
    if (isAndroid && !isChromeAndroid) {
      return `<div class="card"><h3>Open this page in Chrome to install</h3>
        <p style="margin:0 0 12px;font-size:15px">You opened the link ${inApp ? 'inside another app' : 'in a browser that cannot install the app'}. Tap below to open it in <b>Chrome</b>, then tap <b>Install</b>.</p>
        <a class="big" href="${chromeIntent()}">Open in Chrome</a>
        <p class="note">No Chrome? Install “Google Chrome” from the Play Store first.</p></div>`;
    }
    if (isAndroid) {
      return `<div class="card"><h3>Install in 3 taps</h3>
        <ol><li>Tap the menu <span class="ico">⋮</span> at the top-right of Chrome.</li>
          <li>Tap <b>“Install app”</b> or <b>“Add to Home screen”</b>.</li>
          <li>Tap <b>Install</b>. The school badge appears on your home screen.</li></ol>
        <a class="sec" href="${chromeIntent()}">Don't see it? Open in Chrome</a></div>`;
    }
    if (isSafariIOS) {
      return `<div class="card"><h3>Add it to your Home Screen</h3>
        <ol><li>Tap the <span class="ico">Share ⬆</span> button at the bottom of Safari.</li>
          <li>Scroll down and tap <b>“Add to Home Screen”</b> <span class="ico">＋</span>.</li>
          <li>Tap <b>Add</b>. The school badge appears on your home screen.</li></ol>
        <p class="note">Then open the app from the badge. Alerts for results only work from the installed app.</p></div>`;
    }
    return `<div class="card"><h3>Open this page in Safari</h3>
      <ol><li>Tap <b>Copy link</b> below.</li><li>Open <b>Safari</b>, paste the link and open it.</li>
        <li>Tap <span class="ico">Share ⬆</span> → <b>“Add to Home Screen”</b> → <b>Add</b>.</li></ol>
      <button type="button" class="big" data-act="copy">Copy link</button></div>`;
  }

  function drawScreen() {
    if (!screenEl) return;
    screenEl.querySelector('.rca-inst-body').innerHTML = screenBody();
    const ins = screenEl.querySelector('[data-act="install"]');
    if (ins) ins.onclick = async () => {
      const p = deferredPrompt; if (!p) return;
      deferredPrompt = null;
      p.prompt();
      const choice = await p.userChoice.catch(() => null);
      if (choice && choice.outcome === 'accepted') {
        screenEl.querySelector('.rca-inst-body').innerHTML = '<div class="card"><p class="done">✅ Installed!</p><p style="margin:0">Open <b>Royal Crystal Academy</b> from your home screen. You can close this page.</p></div>';
      } else drawScreen();
    };
    const cp = screenEl.querySelector('[data-act="copy"]');
    if (cp) cp.onclick = async () => {
      try { await navigator.clipboard.writeText(location.href); cp.textContent = '✅ Link copied'; }
      catch (e) { window.prompt('Copy this link:', location.href); }
    };
  }

  function showInstallScreen() {
    if (screenEl || !isMobile || !canShowHere()) return;
    try { if (sessionStorage.getItem(LATER_KEY)) return; } catch (e) { /* ignore */ }
    screenCss();
    screenEl = document.createElement('div');
    screenEl.className = 'rca-inst';
    screenEl.setAttribute('role', 'dialog');
    screenEl.setAttribute('aria-modal', 'true');
    screenEl.setAttribute('aria-label', 'Get the school app');
    screenEl.innerHTML = `
      <img class="logo" src="/assets/icons/icon-192.png" alt="Royal Crystal Academy">
      <h2>Get the Royal Crystal Academy app</h2>
      <p class="lead">Parents: install the school app on your phone. It opens like any other app.</p>
      <ul><li>📄 <span>See your child's <b>results</b> and report card</span></li>
        <li>🔔 <span>Get an <b>alert</b> the moment results are released</span></li>
        <li>💳 <span>Check <b>fees</b>, payments and receipts</span></li>
        <li>📢 <span>School news, calendar and messages</span></li></ul>
      <div class="rca-inst-body" style="max-width:420px;width:100%"></div>
      <button type="button" class="later">Continue in the browser for now</button>`;
    screenEl.querySelector('.later').onclick = () => {
      try { sessionStorage.setItem(LATER_KEY, '1'); } catch (e) { /* ignore */ }
      screenEl.remove(); screenEl = null;
      showButton();
    };
    document.body.appendChild(screenEl);
    drawScreen();
  }
  // The install prompt can arrive after the screen is up: switch to the button.
  window.addEventListener('beforeinstallprompt', () => setTimeout(drawScreen, 0));
  window.addEventListener('appinstalled', () => { if (screenEl) { screenEl.remove(); screenEl = null; } });
  document.addEventListener('DOMContentLoaded', () => { if (isMobile) setTimeout(showInstallScreen, 1200); });

  /* ---------- printable documents inside the app ----------
     Statements, reports and the school calendar are built by writing a
     full HTML document into a new window. Installed apps and phone
     browsers handle pop-up windows badly (blank page, or nothing at all),
     so there the document opens in a full-screen viewer (an iframe) on
     top of the page instead. Returns an object with the same shape the
     print modules use — .document, .print(), .close() — or a real
     window on desktop browsers. */
  function openDocWindow() {
    if (!(isStandalone() || isMobile)) return window.open('', '_blank');
    css();
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:9900;background:#e5e7eb;display:flex;flex-direction:column';
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '✕';
    close.setAttribute('aria-label', 'Close');
    close.style.cssText = 'position:absolute;top:calc(8px + env(safe-area-inset-top));right:10px;z-index:2;width:44px;height:44px;border-radius:50%;border:0;background:rgba(17,24,39,.8);color:#fff;font:700 18px Arial;cursor:pointer';
    const frame = document.createElement('iframe');
    frame.title = 'Document';
    frame.style.cssText = 'flex:1;width:100%;border:0;background:#fff;padding-top:env(safe-area-inset-top)';
    ov.appendChild(frame); ov.appendChild(close);
    document.body.appendChild(ov);
    document.documentElement.style.overflow = 'hidden';
    const handle = {
      get document() { return frame.contentDocument; },
      get closed() { return !ov.isConnected; },
      print() { try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch (e) { window.print(); } },
      close() { ov.remove(); document.documentElement.style.overflow = ''; },
      focus() {}
    };
    close.onclick = () => handle.close();
    // The document's own Close / Print buttons call window.close()/print()
    // inside the frame — point them at the viewer each time it's rewritten.
    const patch = () => { try { frame.contentWindow.close = handle.close; } catch (e) {} };
    frame.addEventListener('load', patch);
    patch();
    return handle;
  }

  /* ---------- Refresh button inside the installed app ----------
     An installed app has no browser refresh button, so add one to the
     top bar. It checks for a new version first, then reloads. */
  async function refreshApp(btn) {
    if (btn) { btn.disabled = true; btn.style.opacity = '0.6'; }
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update();
    } catch (e) { /* offline or no worker — just reload */ }
    location.reload();
  }
  function addRefreshButton() {
    if (!isStandalone() || document.getElementById('rcaRefreshBtn')) return;
    const b = document.createElement('button');
    b.id = 'rcaRefreshBtn';
    b.type = 'button';
    b.title = 'Refresh — get the latest information and app update';
    b.setAttribute('aria-label', 'Refresh');
    b.innerHTML = '&#x21bb;';
    b.style.cssText = `width:40px;height:40px;border-radius:50%;border:1px solid #e5e7eb;background:#fff;color:${COLOR};font:700 22px Arial,sans-serif;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;line-height:1`;
    b.onclick = () => refreshApp(b);
    const bar = document.querySelector('.pp-topbar-right, .topbar-user, .admin-topbar');
    if (bar) {
      bar.insertBefore(b, bar.firstChild);
    } else {
      b.style.cssText += `;position:fixed;left:14px;bottom:calc(14px + env(safe-area-inset-bottom));z-index:9000;box-shadow:0 4px 14px rgba(0,0,0,.2)`;
      document.body.appendChild(b);
    }
  }
  document.addEventListener('DOMContentLoaded', addRefreshButton);

  // Permanent "Install the School App" links (class rca-install-link) on
  // the parent login and start screen: always work, even after "Not now",
  // and are hidden only when already running as the installed app.
  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll(".rca-install-link").forEach(a => {
      if (isStandalone()) { a.style.display = "none"; return; }
      a.addEventListener("click", e => { e.preventDefault(); onInstallClick(); });
    });
  });

  window.RCA_PWA = { showInstructions, isStandalone, openDocWindow, refreshApp, install: onInstallClick };
})();
