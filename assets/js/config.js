/* ============================================
   CONFIG — config.js
   Royal Crystal Academy
   ============================================ */

(function () {

  const isLocalhost = (
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname === ''
  );

  window.RCA_CONFIG = {

    // The server is reached through the website's own address: vercel.json
    // forwards /api/* to rca-backend-five.vercel.app from inside Vercel.
    // (Some internet providers stopped reaching *.vercel.app directly, which
    // left the app unable to load.)
    API_URL: isLocalhost
      ? 'http://localhost:3000/api'
      : '/api',

    SCHOOL_NAME:   'Royal Crystal Academy',
    // WhatsApp number parents message when they can't log in (country code, no +).
    SCHOOL_WHATSAPP: '2349150695713',
    // Head Mistress — second WhatsApp button for payment evidence.
    HEAD_MISTRESS_WHATSAPP: '2348036721390',
    SCHOOL_DOMAIN: 'royalcrystalacademy.com.ng',
    // A starting guess from today's date (a school year runs Sept–July);
    // staff pages replace it with the server's current school year
    // (dashboard-shell.js, GET /api/settings/session).
    SESSION:       (() => { const d = new Date(), y = d.getFullYear(); return d.getMonth() >= 8 ? `${y}/${y + 1}` : `${y - 1}/${y}`; })(),
    // Worked out from today's date (Sept–Dec = First, Jan–Apr = Second,
    // May–Aug = Third) instead of a hardcoded 'term2', which left every
    // term picker on Second Term all year — e.g. the Report Card showing
    // an empty Second Term card while First Term results were entered.
    // The school's dates decide it: GET /api/public/current-term reads the
    // School Calendar ("Second Term Begins"…) and the Programme of Events.
    // The last answer is kept on this device so pages know it straight
    // away; the months are only a first guess on a brand-new device.
    CURRENT_TERM:  (() => {
      try { const c = JSON.parse(localStorage.getItem('rca_current_term') || 'null'); if (c && /^term[123]$/.test(c.term) && Date.now() - c.at < 7 * 864e5) return c.term; } catch (e) { /* ignore */ }
      const m = new Date().getMonth(); return m >= 8 ? 'term1' : m <= 3 ? 'term2' : 'term3';
    })(),

    // The term fees are being paid for. From the 1st of the month a new
    // term begins (e.g. 1 January for Second Term) payments are for that
    // new term, even before school resumes. Money pages use this.
    PAYMENT_TERM: (() => {
      try { const c = JSON.parse(localStorage.getItem('rca_current_term') || 'null'); if (c && /^term[123]$/.test(c.payment_term) && Date.now() - c.at < 7 * 864e5) return c.payment_term; } catch (e) { /* ignore */ }
      const m = new Date().getMonth(); return m >= 8 ? 'term1' : m <= 3 ? 'term2' : 'term3';
    })(),

    async fetch(endpoint, options = {}) {
      const token = sessionStorage.getItem('rca_token');
      const url   = this.API_URL + endpoint;
      const response = await window.fetch(url, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
          ...(options.headers || {})
        },
        body: options.body ? JSON.stringify(options.body) : undefined
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Request failed: ${response.status}`);
      return data;
    },

    // Everything a logout must remove from this device: the login session
    // (sessionStorage) plus any pupil data older "offline fallback" code
    // left in localStorage (rca_v1_* results/payments/attendance copies,
    // rca_parents). The install-reminder preference is kept — it isn't
    // personal. Also asks the service worker to drop its (public-only) cache.
    clearSession() {
      try {
        Object.keys(sessionStorage).filter(k => k.startsWith('rca_')).forEach(k => sessionStorage.removeItem(k));
        Object.keys(localStorage)
          .filter(k => k.startsWith('rca_v1_') || k === 'rca_parents' || k === 'rca_user_data' || k === 'rca_token')
          .forEach(k => localStorage.removeItem(k));
      } catch (e) {}
      try { navigator.serviceWorker?.controller?.postMessage('clear-cache'); } catch (e) {}
    },

    setToken(token)  { sessionStorage.setItem('rca_token', token); },
    getToken()       { return sessionStorage.getItem('rca_token'); },
    clearToken()     { sessionStorage.removeItem('rca_token'); },
    isLoggedIn()     { return !!sessionStorage.getItem('rca_token'); }
  };

  // Every term picker that was written with Second Term pre-selected now
  // opens on the current term instead. config.js loads before each
  // page's own script, so this listener runs first and those scripts
  // read the corrected value. "All Terms" pickers are left alone.
  document.addEventListener('DOMContentLoaded', () => {
    // Money pages open on the term fees are being paid for.
    const moneyPage = /\/(payments|receipts|finance-reports|bank-payments|expenses|payment-evidence|daily-account|session-account)\.html/.test(location.pathname);
    const term = moneyPage ? window.RCA_CONFIG.PAYMENT_TERM : window.RCA_CONFIG.CURRENT_TERM;
    document.querySelectorAll('select').forEach(sel => {
      const opt = sel.querySelector('option[value="term2"]');
      if (opt && opt.defaultSelected && sel.querySelector(`option[value="${term}"]`)) sel.value = term;
    });
  });

  console.log('RCA Config loaded');


  // Check the term with the server. If it has changed (a new term started),
  // remember it and reload once so every page uses the right term.
  try {
    window.fetch(window.RCA_CONFIG.API_URL + '/public/current-term').then(r => r.ok ? r.json() : null).then(d => {
      if (!d || !/^term[123]$/.test(d.term)) return;
      const pay = /^term[123]$/.test(d.payment_term) ? d.payment_term : d.term;
      try { localStorage.setItem('rca_current_term', JSON.stringify({ term: d.term, payment_term: pay, at: Date.now() })); } catch (e) { return; }
      const changed = d.term !== window.RCA_CONFIG.CURRENT_TERM || pay !== window.RCA_CONFIG.PAYMENT_TERM;
      if (changed && sessionStorage.getItem('rca_term_reloaded') !== d.term + '|' + pay) {
        sessionStorage.setItem('rca_term_reloaded', d.term + '|' + pay);
        window.location.reload();
      }
    }).catch(() => {});
  } catch (e) { /* offline */ }
})();
