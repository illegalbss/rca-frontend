/* ============================================
   PARENT PORTAL — parent-portal.js
   Royal Crystal Academy
   ============================================
   Fully rebuilt to use the real backend throughout:
     - Children: from user.linked_children, resolved via /students
     - Fees:     from /payments/lookup + /payments (history)
     - Attendance: from /attendance/summary/:admissionNo
     - Announcements/Events: from /announcements and /events
   No more window.SAMPLE_STUDENTS / PAYMENT_RECORDS / localStorage.
*/

document.addEventListener('DOMContentLoaded', async () => {

  const fmt = window.formatNaira || (n => '₦' + Number(n).toLocaleString());
  const TERM_LABELS = { term1: 'First Term', term2: 'Second Term', term3: 'Third Term' };
  const escText = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const SESSION = window.RCA_CONFIG?.SESSION || '';   // school year (updated from the server by dashboard-shell.js)
  // The term the school is in now (from the date — see config.js).
  const CURRENT_TERM = window.RCA_CONFIG?.CURRENT_TERM || 'term1';
  // Fees: the term being paid for (from 1 January it is Second Term, etc.).
  const PAY_TERM = window.RCA_CONFIG?.PAYMENT_TERM || CURRENT_TERM;

  /* ============================================
     PAGE NAVIGATION (switches between .pp-page sections)
     Defined FIRST, unconditionally — the sidebar's onclick
     handlers need this to exist even if the user data below
     is still loading.
     ============================================ */
  window.showPage = function(pageId, linkEl) {
    document.querySelectorAll('.pp-page').forEach(p => p.style.display = 'none');
    const target = document.getElementById('page-' + pageId);
    if (target) target.style.display = 'block';

    document.querySelectorAll('[data-page]').forEach(l => l.classList.remove('active'));
    const navLink = linkEl || document.querySelector(`[data-page="${pageId}"]`);
    if (navLink) navLink.classList.add('active');

    // Top bar shows where you are (it used to say "Dashboard" everywhere).
    const titleEl = document.getElementById('ppPageTitle');
    if (titleEl && navLink) {
      const label = navLink.cloneNode(true);
      label.querySelector('.pp-nav-icon')?.remove();   // words only, not the ○ icon
      titleEl.textContent = label.textContent.replace(/\s+/g, ' ').trim();
    }
    window.scrollTo(0, 0);
  };

  /* ============================================
     MOBILE SIDEBAR TOGGLE
     The sidebar is translated off-screen below 900px width (see
     parent-portal.css) and only slides back in via the .open class —
     nothing was ever wiring the hamburger button to add it, so on
     mobile the nav was completely unreachable beyond the Dashboard.
     ============================================ */
  /* ============================================
     LOGOUT — the link used to just open the login page, leaving the
     parent's login token in this window (in the installed app that's one
     long-lived window). Now: tell the server, clear the session and any
     locally kept pupil data, then go to the login page.
     ============================================ */
  document.getElementById('ppLogout')?.addEventListener('click', () => {
    const token = sessionStorage.getItem('rca_token');
    if (token && window.RCA_CONFIG) {
      fetch(window.RCA_CONFIG.API_URL + '/auth/logout', { method: 'POST', keepalive: true, headers: { 'Authorization': 'Bearer ' + token } }).catch(() => {});
    }
    if (window.RCA_pushOff) window.RCA_pushOff(token);
    if (window.RCA_appBadge) window.RCA_appBadge(0);
    if (window.RCA_CONFIG?.clearSession) window.RCA_CONFIG.clearSession(); else sessionStorage.clear();
  });

  const ppSidebar = document.getElementById('ppSidebar');
  const ppOverlay = document.getElementById('ppOverlay');
  function closeSidebar() {
    ppSidebar?.classList.remove('open');
    ppOverlay?.classList.remove('open');
  }
  document.getElementById('ppMenuToggle')?.addEventListener('click', () => {
    ppSidebar?.classList.toggle('open');
    ppOverlay?.classList.toggle('open');
  });
  ppOverlay?.addEventListener('click', closeSidebar);
  document.querySelectorAll('.pp-nav-link[data-page]').forEach(link => {
    link.addEventListener('click', closeSidebar);
  });

  const user = window.CURRENT_USER;
  if (!user) return;

  // A staff member (teacher, etc.) who also has a child at the school
  // reaches this page via "My Child's Portal" in their staff sidebar
  // (see dashboard-shell.js) rather than a separate parent login — give
  // them a way back to their own dashboard, since this page's own nav
  // has no such link otherwise.
  if ((user.roles || [user.primary_role]).some(r => r !== 'parent')) {
    const backLink = document.getElementById('ppBackToStaffLink');
    if (backLink) backLink.style.display = '';
  }

  let myChildren = [];
  let selectedChild = null;
  let selectedResultChild = null;

  /* ============================================
     NOTIFICATIONS BELL
     ============================================ */
  function setupNotificationBell() {
    const bellBtn = document.querySelector('.pp-notif-btn');
    if (!bellBtn || !window.RCA_API) return;

    const dot = bellBtn.querySelector('.pp-notif-dot');
    if (dot) dot.style.display = 'none';
    let panel = null;
    let items = [];

    function timeAgo(dateStr) {
      const mins = Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000);
      if (mins < 1) return 'just now';
      if (mins < 60) return `${mins}m ago`;
      const hrs = Math.floor(mins / 60);
      if (hrs < 24) return `${hrs}h ago`;
      return `${Math.floor(hrs / 24)}d ago`;
    }

    const nEsc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    // Only links inside the site are followed.
    const safeLink = l => (/^\/(?!\/)/.test(String(l || '')) || /^[a-z0-9-]+\.html/i.test(String(l || ''))) ? String(l) : '';
    function renderPanel() {
      const list = panel.querySelector('#ppNotifList');
      list.innerHTML = items.length
        ? items.map(n => `
            <div class="pp-notif-item" data-id="${Number(n.id)}" data-link="${nEsc(safeLink(n.link))}" style="padding:10px 14px;border-bottom:1px solid #f1f5f9;cursor:pointer;${n.is_read ? '' : 'background:#fbf6ef;'}">
              <div style="font-size:0.82rem;font-weight:700;color:#111">${nEsc(n.title)}</div>
              ${n.message ? `<div style="font-size:0.78rem;color:#4b5563;margin-top:2px">${nEsc(n.message)}</div>` : ''}
              <div style="font-size:0.7rem;color:#9ca3af;margin-top:4px">${timeAgo(n.created_at)}</div>
            </div>`).join('')
        : '<p style="padding:20px;text-align:center;color:#9ca3af;font-size:0.82rem">No notifications yet.</p>';
    }

    function openPanel() {
      if (!panel) {
        panel = document.createElement('div');
        panel.style.cssText = 'position:fixed;width:300px;max-width:90vw;max-height:400px;overflow-y:auto;background:#fff;border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,0.18);z-index:3500;border:1px solid #e5e7eb';
        panel.innerHTML = `
          <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid #f1f5f9">
            <strong style="font-size:0.85rem;color:#111">Notifications</strong>
            <button id="ppNotifMarkAll" style="background:none;border:none;color:#1d4ed8;font-size:0.75rem;font-weight:600;cursor:pointer">Mark all read</button>
          </div>
          <div id="ppNotifList"></div>
          <div id="ppNotifPush" style="border-top:1px solid #efe2cc;background:#fbf6ef;padding:10px 14px"></div>`;
        document.body.appendChild(panel);

        panel.querySelector('#ppNotifMarkAll').addEventListener('click', async () => {
          try {
            await window.RCA_API.markAllNotificationsRead();
            items = items.map(n => ({ ...n, is_read: true }));
            renderPanel();
            if (dot) dot.style.display = 'none'; window.RCA_appBadge && window.RCA_appBadge(0);
          } catch (e) {}
        });

        panel.addEventListener('click', async (e) => {
          const item = e.target.closest('.pp-notif-item');
          if (!item) return;
          const id = item.getAttribute('data-id');
          const link = item.getAttribute('data-link');
          const notifItem = items.find(n => String(n.id) === id);
          if (notifItem && !notifItem.is_read) {
            try {
              await window.RCA_API.markNotificationRead(id);
              notifItem.is_read = true;
              renderPanel();
              if (dot) dot.style.display = items.some(n => !n.is_read) ? 'block' : 'none'; window.RCA_appBadge && window.RCA_appBadge(items.filter(n => !n.is_read).length);
            } catch (e) {}
          }
          if (link) window.location.href = link;
        });

        document.addEventListener('click', (e) => {
          if (panel && panel.style.display !== 'none' && !panel.contains(e.target) && e.target !== bellBtn && !bellBtn.contains(e.target)) {
            panel.style.display = 'none';
          }
        });
      }

      const rect = bellBtn.getBoundingClientRect();
      panel.style.top = `${rect.bottom + 8}px`;
      let left = rect.right - 300;
      if (left < 8) left = 8;
      panel.style.left = `${left}px`;
      panel.style.display = panel.style.display === 'none' || !panel.style.display ? 'block' : 'none';
      if (panel.style.display === 'block') {
        renderPanel();
        if (window.RCA_pushUI) window.RCA_pushUI(panel.querySelector('#ppNotifPush'));
        window.RCA_API.getNotifications().then(data => { items = data.notifications || []; renderPanel(); }).catch(() => {});
      }
    }

    bellBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openPanel();
    });

    window.RCA_API.getNotifications()
      .then(data => {
        items = data.notifications || [];
        if (dot) dot.style.display = (data.unread_count || 0) > 0 ? 'block' : 'none'; window.RCA_appBadge && window.RCA_appBadge(data.unread_count || 0);
      })
      .catch(() => { if (dot) dot.style.display = 'none'; });
  }

  /* ============================================
     LOAD REAL CHILDREN
     ============================================ */
  async function loadMyChildren() {
    if (!window.RCA_API) return [];
    const admNos = user.linked_children || [];
    if (admNos.length === 0) return [];
    try {
      const data = await window.RCA_API.call('/students');
      return (data.students || []).filter(s => admNos.includes(s.admission_no));
    } catch (e) {
      console.warn('Could not load children:', e.message);
      return [];
    }
  }

  /* ============================================
     DASHBOARD HEADER — topbar name/avatar + welcome banner
     ============================================ */
  function renderDashboardHeader() {
    const nameEl = document.getElementById('ppUserName');
    const avatarEl = document.getElementById('ppAvatar');
    const welcomeEl = document.getElementById('dashWelcomeName');
    const initials = (user.full_name || '?').split(' ').filter(Boolean).map(p => p[0]).join('').substring(0, 2).toUpperCase();
    if (nameEl) nameEl.textContent = user.full_name || 'Parent';
    if (avatarEl) avatarEl.textContent = initials;
    if (welcomeEl) welcomeEl.textContent = (user.full_name || 'Parent').split(' ')[0];
    // Sidebar profile block (same design as the staff dashboard)
    const sideName = document.getElementById('ppSideName');
    const sideAvatar = document.getElementById('ppSideAvatar');
    if (sideName) sideName.textContent = user.full_name || 'Parent';
    if (sideAvatar) sideAvatar.textContent = initials;
  }

  /* ============================================
     DASHBOARD STAT CARDS — children count, outstanding balance
     (summed across all children, current term), most recent payment
     ============================================ */
  /* ---- This term's fees per child, split into school fees and the
     Result Access Fee (the ICT/Portal fee). Results unlock only when both
     are paid — when the school's "require full payment" setting is on. ---- */
  const termFeesCache = {};
  function getTermFees(child) {
    if (!termFeesCache[child.admission_no]) {
      const adm = encodeURIComponent(child.admission_no);
      // Fees still owed from earlier terms of this school year (e.g. First
      // Term while in Second Term), so they don't drop out of sight. If this
      // can't load, nothing is shown rather than a wrong figure.
      const arrearsP = window.RCA_API.call(`/payments/arrears?admission_no=${adm}`).catch(() => null);
      termFeesCache[child.admission_no] = Promise.all([
        window.RCA_API.call(`/payments/lookup?admission_no=${adm}&term=${PAY_TERM}`), arrearsP
      ]).then(([l, arrears]) => {
        const accessFee = Number(l.ict_fee_amount || 0), accessPaid = Number(l.ict_fee_paid || 0);
        const schoolTotal = Number(l.grand_total || 0) - accessFee, schoolPaid = Number(l.amount_paid || 0) - accessPaid;
        return {
          lookup: l,
          schoolBalance: Math.max(schoolTotal - schoolPaid, 0),
          accessFee,
          accessBalance: Math.max(accessFee - accessPaid, 0),
          arrears: (arrears && Array.isArray(arrears.terms) ? arrears.terms : []).filter(t => t.term !== PAY_TERM && Number(t.balance) > 0)
        };
      });
      termFeesCache[child.admission_no].catch(() => { delete termFeesCache[child.admission_no]; });
    }
    return termFeesCache[child.admission_no];
  }
  let resultLockSetting = null;
  function resultsNeedFees() {
    if (!resultLockSetting) {
      resultLockSetting = window.RCA_API.call('/settings/payment')
        .then(s => s?.enable_result_unlock !== false)
        .catch(() => true);
    }
    return resultLockSetting;
  }

  const CHECK_SVG = '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="8" fill="#15803d"/><path d="M4.5 8.3l2.3 2.3 4.7-4.9" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function feeStatusLines(f, needed) {
    const school = f.schoolBalance <= 0
      ? `<span class="pp-fee-line paid">${CHECK_SVG} Fees paid</span>`
      : `<span class="pp-fee-line owing">School fees: ${fmt(f.schoolBalance)} owing</span>`;
    const access = f.accessFee > 0
      ? (f.accessBalance <= 0
          ? `<span class="pp-fee-line paid">${CHECK_SVG} Result Access Fee paid</span>`
          : `<span class="pp-fee-line owing">Result Access Fee: not paid · ${fmt(f.accessBalance)}</span>`)
      : '';
    const earlier = (f.arrears || []).map(t =>
      `<span class="pp-fee-line owing">Owing from ${TERM_LABELS[t.term] || t.term}: ${fmt(t.balance)}</span>`).join('');
    const allPaid = f.schoolBalance <= 0 && f.accessBalance <= 0;
    const note = needed && !allPaid ? `<span class="pp-fee-note">Both must be paid to see ${TERM_LABELS[PAY_TERM]} results.</span>` : '';
    return school + access + earlier + note;
  }

  // Fills every "[data-fee-for]" spot for each child once its fees load.
  // On failure the spot stays empty rather than showing a wrong status.
  async function renderChildFeeStatus() {
    const needed = await resultsNeedFees();
    myChildren.forEach(c => {
      getTermFees(c).then(f => {
        document.querySelectorAll(`[data-fee-for="${CSS.escape(c.admission_no)}"]`).forEach(el => {
          el.innerHTML = feeStatusLines(f, needed);
          el.setAttribute('aria-label', `${TERM_LABELS[PAY_TERM]} fees`);
        });
      }).catch(() => {});
    });
  }

  async function renderDashStats() {
    const wrap = document.getElementById('dashStats');
    if (!wrap) return;

    const hero = document.getElementById('dashHeroLine');
    if (hero) hero.textContent = `${TERM_LABELS[CURRENT_TERM]} · ${myChildren.length} ${myChildren.length === 1 ? 'child' : 'children'} at Royal Crystal Academy`;

    wrap.innerHTML = `
      <div class="pp-stat" data-tone="purple">
        <div class="pp-stat-icon">👨‍👩‍👧</div>
        <span class="pp-stat-value">${myChildren.length}</span>
        <div class="pp-stat-label">My Children</div>
        <button class="pp-stat-link" onclick="showPage('children', document.querySelector('[data-page=children]'))">View details</button>
      </div>
      <div class="pp-stat" data-tone="rose">
        <div class="pp-stat-icon">💳</div>
        <span class="pp-stat-value" id="dashBalanceValue">…</span>
        <div class="pp-stat-label">Balance — ${TERM_LABELS[PAY_TERM]}</div>
        <span class="pp-stat-note" id="dashBalanceNote"></span>
        <span class="pp-stat-note pp-arrears-note" id="dashArrearsNote" hidden></span>
        <div class="pp-stat-links">
          <button class="pp-stat-link pp-paynow" onclick="window._ppShowPayModal ? window._ppShowPayModal() : showPage('payments', document.querySelector('[data-page=payments]'))">&#128179; Pay now</button>
          <button class="pp-stat-link" onclick="showPage('payments', document.querySelector('[data-page=payments]'))">Payments</button>
          <button class="pp-stat-link" onclick="window._ppPrintStatement(this)">&#128424; Statement</button>
        </div>
      </div>
      <div class="pp-stat" data-tone="green">
        <div class="pp-stat-icon">🧾</div>
        <span class="pp-stat-value" id="dashRecentValue">…</span>
        <div class="pp-stat-label">Last Payment</div>
        <span class="pp-stat-note" id="dashRecentDate"></span>
      </div>
    `;

    if (myChildren.length === 0) {
      document.getElementById('dashBalanceValue').textContent = fmt(0);
      document.getElementById('dashRecentValue').textContent = 'None yet';
      return;
    }

    // Current term's balance (it was hardcoded to Second Term, so during
    // First/Third Term the dashboard showed the wrong term's balance).
    let totalBalance = 0;
    let balanceFailed = false;
    let sessionLabel = '';
    let mostRecent = null;
    const arrearsByTerm = {};
    await Promise.all(myChildren.map(async (c) => {
      try {
        const { lookup, arrears } = await getTermFees(c);
        totalBalance += Number(lookup.balance || 0);
        (arrears || []).forEach(t => { arrearsByTerm[t.term] = (arrearsByTerm[t.term] || 0) + Number(t.balance); });
        sessionLabel = sessionLabel || lookup.session || '';
      } catch (e) { balanceFailed = true; }
      try {
        const hist = await window.RCA_API.call(`/payments?admission_no=${encodeURIComponent(c.admission_no)}`);
        (hist.payments || []).forEach(p => {
          if (!mostRecent || new Date(p.payment_date) > new Date(mostRecent.payment_date)) mostRecent = p;
        });
      } catch (e) { /* leave mostRecent as-is */ }
    }));

    const balanceEl = document.getElementById('dashBalanceValue');
    const noteEl = document.getElementById('dashBalanceNote');
    if (balanceEl) {
      if (balanceFailed) {
        // Never show a partial total as if it were the real balance.
        balanceEl.textContent = '—';
        if (noteEl) noteEl.textContent = "Couldn't load right now — check your connection and tap Refresh.";
      } else {
        balanceEl.textContent = fmt(totalBalance);
        balanceEl.classList.add(totalBalance > 0 ? 'red' : 'green');
        if (noteEl) noteEl.textContent = `${TERM_LABELS[PAY_TERM]}${sessionLabel ? ' · ' + sessionLabel + ' session' : ''}${myChildren.length > 1 ? ' · all children' : ''}`;
        const arrEl = document.getElementById('dashArrearsNote');
        const parts = Object.keys(arrearsByTerm).sort().map(t => `${fmt(arrearsByTerm[t])} still owing from ${TERM_LABELS[t] || t}`);
        if (arrEl && parts.length) { arrEl.textContent = '+ ' + parts.join(' · '); arrEl.hidden = false; }
      }
    }
    const recentEl = document.getElementById('dashRecentValue');
    const recentDateEl = document.getElementById('dashRecentDate');
    if (recentEl) recentEl.textContent = mostRecent ? fmt(mostRecent.amount) : 'None yet';
    if (recentDateEl && mostRecent?.payment_date) {
      recentDateEl.textContent = new Date(mostRecent.payment_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    }
  }

  /* ============================================
     DASHBOARD "MY CHILDREN" PREVIEW CARDS
     ============================================ */
  /* One card for a child, used on the Dashboard and on My Children.
     Every value is shown as plain text; the card opens by its data-adm. */
  function initialsOf(name) {
    return String(name || '').trim().split(/\s+/).filter(Boolean).map(p => p[0]).join('').substring(0, 2).toUpperCase() || '?';
  }
  function kidCardHtml(c, opts = {}) {
    const g = String(c.gender || '').toLowerCase();
    const gender = g === 'male' ? 'Boy' : g === 'female' ? 'Girl' : '';
    return `
      <article class="pp-kid${opts.wide ? ' pp-kid-wide' : ''}" data-adm="${escText(c.admission_no)}" role="button" tabindex="0" aria-label="Open ${escText(c.full_name)}'s profile">
        <div class="pp-kid-head">
          <div class="pp-kid-mono" aria-hidden="true">${escText(initialsOf(c.full_name))}</div>
          <div class="pp-kid-id">
            <div class="pp-kid-name">${escText(c.full_name)}</div>
            <div class="pp-kid-tags">
              <span class="pp-kid-class">${escText(c.class_name || '—')}</span>
              <span class="pp-kid-adm">${escText(c.admission_no)}</span>
              ${gender ? `<span class="pp-kid-sex">${gender}</span>` : ''}
            </div>
          </div>
          <span class="pp-kid-go" aria-hidden="true">›</span>
        </div>
        <div class="pp-fee-status left pp-kid-fees" data-fee-for="${escText(c.admission_no)}"></div>
        <div class="pp-kid-foot"><span>View profile</span><span aria-hidden="true">→</span></div>
      </article>`;
  }
  // Open a child's profile from any card (tap, Enter or Space).
  document.addEventListener('click', e => {
    const k = e.target.closest('.pp-kid[data-adm], .pp-kid-open[data-adm]');
    if (k) window._openChildDetail(k.dataset.adm);
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const k = e.target.closest && e.target.closest('.pp-kid[data-adm]');
    if (k) { e.preventDefault(); window._openChildDetail(k.dataset.adm); }
  });

  function renderDashChildCards() {
    const wrap = document.getElementById('dashChildCards');
    if (!wrap) return;
    wrap.innerHTML = myChildren.length
      ? myChildren.map(c => kidCardHtml(c)).join('')
      : '<p style="color:#9ca3af;font-size:0.82rem">No children linked to your account yet.</p>';
  }

  /* ============================================
     STUDENT PROFILE PAGE — full details for one child, with
     Profile / Academic / Attendance / Documents tabs
     ============================================ */
  function jumpToChildPage(pageId, child) {
    showPage(pageId, document.querySelector(`[data-page="${pageId}"]`));

    function highlightTab(tabsId) {
      document.getElementById(tabsId)?.querySelectorAll('.pp-child-tab').forEach(b => {
        const active = b.dataset.adm === child.admission_no;
        b.classList.toggle('on', active); b.setAttribute('aria-pressed', String(active));
      });
    }

    if (pageId === 'payments') { renderFeeSummary(child); highlightTab('payChildTabs'); }
    else if (pageId === 'results') { renderResults(child); highlightTab('resultChildTabs'); }
    else if (pageId === 'attendance') { renderAttendance(); }
  }

  function switchProfileTab(tabName) {
    document.querySelectorAll('.cp-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tabName));
    document.querySelectorAll('.cp-tab-panel').forEach(p => p.classList.toggle('active', p.id === `cpPanel-${tabName}`));
  }

  document.querySelectorAll('.cp-tab').forEach(tab => {
    tab.addEventListener('click', () => switchProfileTab(tab.dataset.tab));
  });

  function renderChildProfilePage(c) {
    const initials = c.full_name.split(' ').map(p => p[0]).join('').substring(0, 2).toUpperCase();
    document.getElementById('cpAvatar').textContent = initials;
    document.getElementById('cpName').textContent = c.full_name;
    document.getElementById('cpStudentId').textContent = `Student ID: ${c.admission_no}`;

    const dob = c.date_of_birth
      ? new Date(c.date_of_birth).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '—';
    const admissionDate = (c.date_of_admission || c.enrolled_at)
      ? new Date(c.date_of_admission || c.enrolled_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '—';
    const g = String(c.gender || '').toLowerCase();
    const gender = g === 'male' || g === 'm' || g === 'boy' ? 'Male' : g === 'female' || g === 'f' || g === 'girl' ? 'Female' : '—';
    const e = escText;

    document.getElementById('cpHeaderMeta').innerHTML = `
      <div><span class="cp-meta-label">Class</span><span class="cp-meta-value">${e(c.class_name)}</span></div>
      <div><span class="cp-meta-label">Gender</span><span class="cp-meta-value">${e(gender)}</span></div>
      <div><span class="cp-meta-label">Date of Birth</span><span class="cp-meta-value">${e(dob)}</span></div>
      <div><span class="cp-meta-label">Admission Date</span><span class="cp-meta-value">${e(admissionDate)}</span></div>
    `;

    // Profile tab — Parent/Guardian info (the real schema stores one
    // parent/guardian contact per pupil, not separate father/mother rows)
    document.getElementById('cpPanel-profile').innerHTML = `
      <div class="cp-info-card">
        <h3><span class="cp-n">1</span>Parent / Guardian</h3>
        <div class="cp-info-row"><span>Name</span><span>${e(c.parent_name || '—')}</span></div>
        <div class="cp-info-row"><span>Email</span><span>${e(c.parent_email || '—')}</span></div>
        <div class="cp-info-row"><span>Phone</span><span>${e(c.parent_phone || '—')}</span></div>
        <div class="cp-info-row"><span>Address</span><span>${e(c.parent_address || c.home_address || '—')}</span></div>
      </div>
      <div class="cp-info-card">
        <h3><span class="cp-n">2</span>Enrollment</h3>
        <div class="cp-info-row"><span>Status</span><span>${e((c.status || 'active').charAt(0).toUpperCase() + (c.status || 'active').slice(1))}</span></div>
      </div>
    `;

    // Academic tab
    document.getElementById('cpPanel-academic').innerHTML = `
      <div class="cp-info-card">
        <h3><span class="cp-n">1</span>Academic Background</h3>
        <div class="cp-info-row"><span>Previous School</span><span>${e(c.previous_school || '—')}</span></div>
        <div class="cp-info-row"><span>Class Passed (Previous)</span><span>${e(c.class_passed_previous || '—')}</span></div>
        <div class="cp-info-row"><span>Current Class</span><span>${e(c.class_name)}</span></div>
      </div>
      <button class="btn btn-primary" id="cpViewResultsBtn">📋 View Full Results</button>
    `;
    document.getElementById('cpViewResultsBtn')?.addEventListener('click', () => jumpToChildPage('results', c));

    // Attendance tab
    const attPanel = document.getElementById('cpPanel-attendance');
    attPanel.innerHTML = '<p style="color:#9ca3af;font-size:0.85rem">Loading…</p>';
    window.RCA_API.call(`/attendance/summary/${encodeURIComponent(c.admission_no)}`)
      .then(data => {
        const thisTerm = (data.summary || []).find(r => r.term === CURRENT_TERM);
        if (!thisTerm) { attPanel.innerHTML = '<p style="color:#9ca3af;font-size:0.85rem">No attendance recorded yet this term.</p>'; return; }
        attPanel.innerHTML = `
          <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:12px;text-align:center">
            <div class="pp-card" style="padding:16px"><div style="font-weight:700;color:#059669;font-size:1.3rem">${thisTerm.present}</div><div style="font-size:0.75rem;color:#6b7280">Present</div></div>
            <div class="pp-card" style="padding:16px"><div style="font-weight:700;color:#dc2626;font-size:1.3rem">${thisTerm.absent}</div><div style="font-size:0.75rem;color:#6b7280">Absent</div></div>
            <div class="pp-card" style="padding:16px"><div style="font-weight:700;color:#d97706;font-size:1.3rem">${thisTerm.late}</div><div style="font-size:0.75rem;color:#6b7280">Late</div></div>
            <div class="pp-card" style="padding:16px"><div style="font-weight:700;color:var(--color-primary);font-size:1.3rem">${thisTerm.pct}%</div><div style="font-size:0.75rem;color:#6b7280">Attendance Rate</div></div>
          </div>`;
      })
      .catch(() => { attPanel.innerHTML = '<p style="color:#9ca3af;font-size:0.85rem">Attendance data not available yet.</p>'; });

    // Documents tab — admission checklist (physical documents on file,
    // not uploaded scans; matches the same c.docs object the Admission
    // Register page reads/writes)
    const docs = c.docs || {};
    const docList = [
      ['Passport Photograph', docs.passport],
      ['Birth Certificate', docs.birth_cert],
      ['Transfer Letter', docs.transfer_letter],
      ['Other Documents', docs.others],
    ];
    document.getElementById('cpPanel-documents').innerHTML = `
      <div class="cp-info-card">
        <h3><span class="cp-n">1</span>Documents at the school office</h3>
        ${docList.map(([label, has]) => `
          <div class="cp-doc-row">
            <span class="cp-doc-status ${has ? 'yes' : 'no'}">${has ? '✓' : '—'}</span>
            <span>${label}</span>
          </div>`).join('')}
      </div>
    `;

    switchProfileTab('profile');
  }

  window._openChildDetail = function(admissionNo) {
    const c = myChildren.find(x => x.admission_no === admissionNo);
    if (!c) return;
    renderChildProfilePage(c);
    showPage('child-profile');
  };

  /* ============================================
     MY CHILDREN PAGE
     ============================================ */
  function renderChildrenList() {
    const list = document.getElementById('childrenList');
    if (!list) return;

    if (myChildren.length === 0) {
      list.innerHTML = `<div style="background:#fef3c7;border:1px solid #fde68a;border-radius:10px;padding:18px;text-align:center;color:#92400e;font-size:0.85rem">
        ⚠ No children are linked to your account yet. Please contact the school's ICT Administrator.
      </div>`;
      return;
    }

    list.innerHTML = '<div class="pp-kid-grid">' + myChildren.map(c => kidCardHtml(c, { wide: true })).join('') + '</div>';
  }

  /* ============================================
     GENERIC CHILD TAB BUILDER (used by Payments + Results pages)
     ============================================ */
  function buildChildTabs(containerId, selectorWrapId, onSelect) {
    const wrap = document.getElementById(selectorWrapId);
    const tabs = document.getElementById(containerId);
    if (!wrap || !tabs) return;

    if (myChildren.length <= 1) {
      wrap.style.display = 'none';
      if (myChildren.length === 1) onSelect(myChildren[0]);
      return;
    }

    wrap.style.display = 'block';
    tabs.innerHTML = myChildren.map((c, i) => `
      <button type="button" data-adm="${escText(c.admission_no)}" class="pp-child-tab${i === 0 ? ' on' : ''}" aria-pressed="${i === 0}">${escText(c.full_name)}</button>
    `).join('');

    tabs.querySelectorAll('.pp-child-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        tabs.querySelectorAll('.pp-child-tab').forEach(b => { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); });
        btn.classList.add('on'); btn.setAttribute('aria-pressed', 'true');
        onSelect(myChildren.find(c => c.admission_no === btn.dataset.adm));
      });
    });

    onSelect(myChildren[0]);
  }

  /* ============================================
     PAYMENTS PAGE — fee breakdown, recent payments, account summary
     ============================================
     Every term's fee schedule for a child comes from the same
     /payments/lookup endpoint the admin's own Record Payment page uses
     (term-by-term, no single "whole session" endpoint exists) — so a
     full picture for one child means fetching term1/term2/term3 in
     parallel and summing them client-side. Cached per admission_no so
     switching between the breakdown/overview doesn't refetch.
     ============================================ */
  const TERMS_ORDER = ['term1', 'term2', 'term3'];
  const childFeeDataCache = {};

  async function loadChildFullFeeData(child) {
    if (childFeeDataCache[child.admission_no]) return childFeeDataCache[child.admission_no];

    const results = await Promise.all(TERMS_ORDER.map(term =>
      window.RCA_API.call(`/payments/lookup?admission_no=${encodeURIComponent(child.admission_no)}&term=${term}&session=${SESSION}`)
        .catch(() => null)
    ));

    const terms = {};
    let totalFees = 0, totalPaid = 0;
    TERMS_ORDER.forEach((term, i) => {
      terms[term] = results[i];
      if (results[i]) {
        totalFees += Number(results[i].grand_total || 0);
        totalPaid += Number(results[i].amount_paid || 0);
      }
    });

    const data = { terms, totalFees, totalPaid, totalOutstanding: totalFees - totalPaid };
    childFeeDataCache[child.admission_no] = data;
    return data;
  }

  function statusBadgeHtml(status) {
    if (status === 'paid') return '<span class="pp-badge-paid">Paid</span>';
    if (status === 'partial') return '<span class="pp-badge-partial">Partially Paid</span>';
    return '<span class="pp-badge-unpaid">Unpaid</span>';
  }

  /* ---- 4 stat cards across ALL children, computed once ---- */
  /* ============================================
     SEND PAYMENT EVIDENCE — a photo/screenshot/PDF of a payment goes to
     the school (ICT Admin + accountant check it and record the payment).
     Photos are shrunk on the phone first so they upload quickly.
     ============================================ */
  const EV_STATUS = {
    pending:  { label: 'Waiting to be checked', bg: '#fef3c7', color: '#92400e' },
    recorded: { label: 'Checked & recorded',    bg: '#d1fae5', color: '#065f46' },
    rejected: { label: 'Not accepted',          bg: '#fee2e2', color: '#991b1b' }
  };
  let evFileData = null;

  function shrinkImage(file) {
    return new Promise((resolve, reject) => {
      if (file.type === 'application/pdf') {
        if (file.size > 1300000) { reject(new Error('That PDF is too large. Please send a screenshot instead.')); return; }
        const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(new Error('Could not read the file.')); r.readAsDataURL(file); return;
      }
      if (!/^image\//.test(file.type)) { reject(new Error('Please choose a photo, a screenshot or a PDF.')); return; }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const max = 1600, s = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        let q = 0.8, data = c.toDataURL('image/jpeg', q);
        while (data.length > 1400000 && q > 0.35) { q -= 0.15; data = c.toDataURL('image/jpeg', q); }
        if (data.length > 1800000) { reject(new Error('That photo is too large. Please send a screenshot instead.')); return; }
        resolve(data);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not open that photo. Please try a screenshot.')); };
      img.src = url;
    });
  }

  async function renderMyEvidence() {
    const box = document.getElementById('evMine');
    if (!box) return;
    let r;
    try { r = await window.RCA_API.call('/payment-evidence/mine'); }
    catch (e) { box.innerHTML = /switched on/.test(e.message) ? `<p class="pp-ev-note">${escText(e.message)}</p>` : ''; return; }
    const list = r.evidence || [];
    box.innerHTML = list.length ? `<div class="pp-ev-mine-title">What you have sent</div>` + list.map(x => {
      const st = EV_STATUS[x.status] || EV_STATUS.pending;
      return `<div class="pp-ev-item">
        <div><strong>${escText(x.pupil_name || x.admission_no)}</strong> · ${TERM_LABELS[x.term] || ''} · ${fmt(x.amount)}
          <div class="pp-ev-sub">Paid ${x.paid_on ? new Date(x.paid_on).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'} · sent ${new Date(x.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}${x.review_note ? ` · <em>${escText(x.review_note)}</em>` : ''}</div></div>
        <span class="pp-ev-pill" style="background:${st.bg};color:${st.color}">${st.label}</span>
      </div>`;
    }).join('') : '';
  }

  function setupPaymentEvidence() {
    const form = document.getElementById('evForm');
    if (!form) return;
    const sel = document.getElementById('evChild');
    sel.innerHTML = myChildren.length
      ? myChildren.map(c => `<option value="${escText(c.admission_no)}">${escText(c.full_name)} (${escText(c.class_name)})</option>`).join('')
      : '<option value="">No child linked to your account</option>';
    document.getElementById('evTerm').value = PAY_TERM;
    document.getElementById('evDate').value = new Date().toISOString().slice(0, 10);
    const msg = (t, good) => { const m = document.getElementById('evMsg'); m.textContent = t; m.style.color = good ? '#065f46' : '#b91c1c'; };

    // The form is open by default; "Hide" / "Show" folds it away.
    const toggle = document.getElementById('evShowForm');
    toggle.addEventListener('click', () => {
      form.style.display = form.style.display === 'none' ? '' : 'none';
      toggle.textContent = form.style.display === 'none' ? 'Show' : 'Hide';
    });
    // Menu item / Quick Link "Send Payment Evidence": open Fees & Payments,
    // make sure the form is showing and bring it into view.
    window._ppOpenEvidence = () => {
      showPage('payments', document.querySelector('[data-page="payments"]'));
      document.querySelectorAll('.pp-nav-link').forEach(l => l.classList.toggle('active', l.hasAttribute('data-goto-evidence')));
      form.style.display = ''; toggle.textContent = 'Hide';
      setTimeout(() => document.getElementById('evidenceCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
    };
    document.getElementById('evFile').addEventListener('change', async e => {
      const f = e.target.files && e.target.files[0];
      const prev = document.getElementById('evPreview');
      evFileData = null; prev.style.display = 'none'; msg('');
      if (!f) return;
      try {
        evFileData = await shrinkImage(f);
        if (evFileData.startsWith('data:image/')) { prev.src = evFileData; prev.style.display = 'block'; }
        else msg('PDF added ✓', true);
      } catch (err) { e.target.value = ''; msg(err.message); }
    });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const body = {
        admission_no: sel.value, term: document.getElementById('evTerm').value,
        amount: Number(document.getElementById('evAmount').value), paid_on: document.getElementById('evDate').value,
        method: document.getElementById('evMethod').value, reference: document.getElementById('evRef').value.trim(),
        note: document.getElementById('evNote').value.trim(), file: evFileData
      };
      if (!body.admission_no) { msg('No child is linked to your account yet. Please contact the school.'); return; }
      if (!body.amount || body.amount <= 0) { msg('Enter the amount you paid.'); return; }
      if (!body.paid_on) { msg('Enter the date you paid.'); return; }
      if (!body.file) { msg('Add a photo or screenshot of the payment.'); return; }
      const btn = document.getElementById('evSend');
      btn.disabled = true; btn.textContent = 'Sending…';
      try {
        const r = await window.RCA_API.call('/payment-evidence', { method: 'POST', body });
        msg('✓ ' + (r.message || 'Sent.'), true);
        form.reset(); evFileData = null; document.getElementById('evPreview').style.display = 'none';
        document.getElementById('evTerm').value = PAY_TERM;
        document.getElementById('evDate').value = new Date().toISOString().slice(0, 10);
        renderMyEvidence();
      } catch (err) {
        msg(err.message + ' You can also send it on WhatsApp with the buttons below.');
      } finally { btn.disabled = false; btn.textContent = '📤 Send to the school'; }
    });
    // WhatsApp: the details are written for the parent; they attach the photo in WhatsApp.
    // Two WhatsApp numbers: the school office (ICT) and the Head Mistress.
    const WA = {
      office: window.RCA_CONFIG?.SCHOOL_WHATSAPP || '2349150695713',
      head: window.RCA_CONFIG?.HEAD_MISTRESS_WHATSAPP || '2348036721390'
    };
    document.querySelectorAll('#evForm [data-wa]').forEach(b => b.addEventListener('click', () => {
      const child = myChildren.find(c => c.admission_no === sel.value);
      const amount = document.getElementById('evAmount').value;
      const date = document.getElementById('evDate').value;
      const lines = [
        'Hello Royal Crystal Academy 👋',
        'I am sending proof of payment (photo attached).',
        '',
        child ? `Child: ${child.full_name} (${child.class_name})` : '',
        `Term: ${TERM_LABELS[document.getElementById('evTerm').value] || ''}`,
        amount ? `Amount paid: ₦${Number(amount).toLocaleString('en-NG')}` : 'Amount paid: ',
        date ? `Date paid: ${new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : '',
        `How I paid: ${document.getElementById('evMethod').value}`,
        document.getElementById('evRef').value.trim() ? `Reference: ${document.getElementById('evRef').value.trim()}` : '',
        `Parent: ${user.full_name || ''}`
      ].filter((l, i) => l !== '' || i === 2);
      const num = WA[b.dataset.wa] || WA.office;
      window.open(`https://wa.me/${num}?text=${encodeURIComponent(lines.join('\n'))}`, '_blank', 'noopener');
    }));
    renderMyEvidence();
  }

  async function renderPaymentsOverviewStats() {
    const el = document.getElementById('payOverviewStats');
    if (!el) return;

    if (myChildren.length === 0) {
      el.innerHTML = '';
      return;
    }

    el.innerHTML = ['My Children', 'Total Paid', 'Total Outstanding', 'Total Fees']
      .map(label => `
        <div class="pp-stat">
          <div class="pp-stat-label">${label}</div>
          <span class="pp-stat-value">…</span>
        </div>`).join('');

    const allData = await Promise.all(myChildren.map(loadChildFullFeeData));
    const totalPaid = allData.reduce((s, d) => s + d.totalPaid, 0);
    const totalOutstanding = allData.reduce((s, d) => s + d.totalOutstanding, 0);
    const totalFees = allData.reduce((s, d) => s + d.totalFees, 0);

    el.innerHTML = `
      <div class="pp-stat">
        <div class="pp-stat-label">My Children</div>
        <span class="pp-stat-value">${myChildren.length}</span>
      </div>
      <div class="pp-stat">
        <div class="pp-stat-label">Total Paid</div>
        <span class="pp-stat-value green">${fmt(totalPaid)}</span>
      </div>
      <div class="pp-stat ppf-main">
        <div class="pp-stat-label">Still to pay</div>
        <span class="pp-stat-value">${fmt(totalOutstanding)}</span>
      </div>
      <div class="pp-stat">
        <div class="pp-stat-label">Total Fees (Session)</div>
        <span class="pp-stat-value">${fmt(totalFees)}</span>
      </div>`;
  }

  /* ---- Fees breakdown table: every term, for the selected child ---- */
  function renderFeeBreakdown(child, feeData) {
    const titleEl = document.getElementById('payBreakdownTitle');
    const box = document.getElementById('payBreakdownCards');
    if (!box) return;
    const ini = String(child.full_name || '').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join('').toUpperCase();
    if (titleEl) titleEl.innerHTML = `<span class="ppf-mono" aria-hidden="true">${escText(ini)}</span><span class="ppf-who"><b>${escText(child.full_name)}</b><small>${escText(child.class_name)} · fees for this school year</small></span>`;

    box.innerHTML = TERMS_ORDER.map((term, i) => {
      const t = feeData.terms[term];
      const head = `<div class="ppf-term-h"><span class="ppf-n">${i + 1}</span><span class="ppf-term-name">${escText(TERM_LABELS[term])}</span>`;
      if (!t) return `<div class="ppf-term ppf-none">${head}</div><p class="ppf-muted">Not available yet.</p></div>`;
      return `
        <div class="ppf-term${t.balance > 0 ? '' : ' ppf-done'}">
          ${head}<span class="ppf-badge">${statusBadgeHtml(t.status)}</span></div>
          <div class="ppf-boxes">
            <div class="ppf-box"><span>Total fees</span><b>${escText(fmt(t.grand_total))}</b></div>
            <div class="ppf-box"><span>Paid</span><b class="ppf-ok">${escText(fmt(t.amount_paid))}</b></div>
            <div class="ppf-box ppf-owe"><span>Still to pay</span><b>${escText(fmt(t.balance))}</b></div>
          </div>
        </div>`;
    }).join('') + `
      <div class="ppf-total">
        <span>Whole school year</span>
        <span>Fees <b>${escText(fmt(feeData.totalFees))}</b></span>
        <span>Paid <b>${escText(fmt(feeData.totalPaid))}</b></span>
        <span class="ppf-total-owe">Still to pay <b>${escText(fmt(feeData.totalOutstanding))}</b></span>
      </div>`;
  }

  /* ---- Recent payments list for the selected child ---- */
  async function renderRecentPayments(child) {
    const list = document.getElementById('payRecentList');
    if (!list) return;
    list.innerHTML = '<p style="color:#9ca3af;font-size:0.85rem;padding:16px 18px">Loading…</p>';

    try {
      const histData = await window.RCA_API.call(`/payments?admission_no=${encodeURIComponent(child.admission_no)}`);
      // Voided (cancelled) entries are not real payments, so they have no receipt.
      const rows = (histData.payments || []).filter(p => !p.voided);
      list.innerHTML = rows.length
        ? rows.slice(0, 8).map(p => {
            const d = p.payment_date ? new Date(p.payment_date) : null;
            const what = p.fee_type === 'ict_fee' ? 'ICT / Portal Fee' : 'School Fees';
            return `
              <div class="pp-recent-item pp-rcpt">
                <div class="pp-rcpt-top">
                  <div class="pp-recent-date">
                    <span class="day">${d ? d.getDate() : '—'}</span>
                    <span class="month">${d ? d.toLocaleString('en', { month: 'short' }) : ''}</span>
                  </div>
                  <div class="pp-recent-info">
                    <div class="pp-recent-title">${escText(TERM_LABELS[p.term] || p.term)} — ${what}</div>
                    <div class="pp-recent-sub">${escText(child.full_name)} · ${escText(child.class_name)} · ${escText(p.payment_method || '—')}</div>
                  </div>
                  <div class="pp-recent-amount">
                    <span class="amt">${fmt(p.amount)}</span>
                    ${statusBadgeHtml(p.status === 'paid' ? 'paid' : escText(p.status || ''))}
                  </div>
                </div>
                <div class="pp-rcpt-foot">
                  <span class="pp-rcpt-no">Receipt No. <b>${escText(p.reference || '—')}</b></span>
                  <a class="pp-receipt-btn" href="receipts.html?receipt=${Number(p.id)}">🧾 View &amp; print receipt</a>
                </div>
              </div>`;
          }).join('')
        : '<p style="color:#9ca3af;font-size:0.85rem;padding:16px 18px">No payment history yet.</p>';
    } catch (e) {
      list.innerHTML = `<p style="color:#dc2626;font-size:0.85rem;padding:16px 18px">${escText(e.message)}</p>`;
    }
  }

  /* ---- Sidebar: Account Summary + Fee Categories for the selected child ---- */
  function renderAccountSummary(feeData) {
    const el = document.getElementById('payAccountSummary');
    if (!el) return;
    el.innerHTML = `
      <div class="ppf-sum">
        <div class="ppf-box"><span>Total fees</span><b>${escText(fmt(feeData.totalFees))}</b></div>
        <div class="ppf-box"><span>Paid</span><b class="ppf-ok">${escText(fmt(feeData.totalPaid))}</b></div>
        <div class="ppf-box ppf-owe ppf-wide"><span>Still to pay</span><b>${escText(fmt(feeData.totalOutstanding))}</b></div>
      </div>
    `;
  }

  function renderFeeCategories(feeData) {
    const titleEl = document.getElementById('payFeeCategoriesTitle');
    const el = document.getElementById('payFeeCategories');
    if (!el) return;
    const current = feeData.terms[PAY_TERM] || feeData.terms.term1 || feeData.terms.term2 || feeData.terms.term3;
    if (titleEl) titleEl.textContent = `Fee Categories (${current ? TERM_LABELS[TERMS_ORDER.find(t => feeData.terms[t] === current)] : 'Current Term'})`;
    el.innerHTML = current && current.lines.length
      ? current.lines.map(l => `<div class="pp-fee-cat-row"><span>${escText(l.label)}</span><span>${escText(fmt(l.amount))}</span></div>`).join('')
      : '<p style="color:#9ca3af;font-size:0.8rem">No fee schedule available.</p>';
  }

  /* ---- Orchestrator — called on child-tab select / navigation ---- */
  async function renderFeeSummary(child) {
    selectedChild = child;
    if (!child) return;

    document.getElementById('payBreakdownCards').innerHTML = '<p class="ppf-muted" style="padding:16px">Loading…</p>';
    document.getElementById('payAccountSummary').innerHTML = '<p style="color:#9ca3af;font-size:0.85rem">Loading…</p>';

    try {
      const feeData = await loadChildFullFeeData(child);
      renderFeeBreakdown(child, feeData);
      renderAccountSummary(feeData);
      renderFeeCategories(feeData);
    } catch (e) {
      document.getElementById('payBreakdownCards').innerHTML = `<p style="color:#b91c1c;padding:16px;margin:0">${escText(e.message)}</p>`;
    }

    renderRecentPayments(child);
  }

  /* ---- Action buttons ---- */
  // Branded Individual Payment Statement (finance-print.js) for the
  // selected child and term — /payments/lookup already combines school
  // fees and the ICT/Portal fee, the same totals shown on this page.
  // One child's Individual Payment Statement for one term. Used by the
  // Payments page's Download Statement and the dashboard's Print Statement.
  // Must be called straight from a click (it opens the print window first).
  async function printStatement(child, term, btn) {
    if (!child) { alert('No child is linked to your account yet.'); return; }
    const win = window.RCA_PRINT.prepare();
    if (!win) return;
    if (btn) btn.disabled = true;
    try {
      const feeData = await loadChildFullFeeData(child);
      const t = feeData.terms[term];
      if (!t) { win.close(); alert(`No fee record is available for ${TERM_LABELS[term]} yet.`); return; }
      const hist = await window.RCA_API.call(`/payments?admission_no=${encodeURIComponent(child.admission_no)}&term=${term}`);
      window.RCA_PRINT.statement({
        pupil: { ...child, parent_name: child.parent_name || user.full_name },
        session: t.session || SESSION,
        termLabel: TERM_LABELS[term],
        lines: t.lines || [],
        adjustments: (t.adjustments || []).map(a => ({
          label: a.description || a.adjustment_type.replace('_', ' '),
          amount: a.amount,
          isCharge: a.adjustment_type === 'additional_charge'
        })),
        totalDue: t.grand_total, totalPaid: t.amount_paid, balance: t.balance, status: t.status,
        payments: (hist.payments || [])
          .filter(p => !p.voided)
          .sort((x, y) => new Date(x.payment_date) - new Date(y.payment_date))
          .map(p => ({
            date: p.payment_date,
            description: p.fee_type === 'ict_fee' ? 'ICT / Portal Fee Payment' : 'School Fee Payment',
            category: p.fee_type === 'ict_fee' ? 'ICT Fee' : 'School Fees',
            amount: p.amount, method: p.payment_method, reference: p.reference
          })),
        win
      });
    } catch (e) {
      win.close();
      alert('Could not prepare the statement: ' + e.message);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  document.getElementById('downloadStatementBtn')?.addEventListener('click', e => {
    printStatement(selectedChild || myChildren[0], document.getElementById('statementTerm')?.value || PAY_TERM, e.currentTarget);
  });

  // Dashboard "Print Statement": the current term's statement. With one
  // child it prints straight away; with several, the Payments page lets
  // the parent pick the child and term.
  window._ppPrintStatement = function (btn) {
    if (myChildren.length === 1) { printStatement(myChildren[0], PAY_TERM, btn); return; }
    showPage('payments');
    const sel = document.getElementById('statementTerm');
    if (sel) { sel.value = PAY_TERM; sel.scrollIntoView({ behavior: 'smooth', block: 'center' }); sel.focus(); }
  };

  window._ppMyChildren = () => myChildren.slice();
  document.getElementById('makePaymentBtn')?.addEventListener('click', () => {
    if (window._ppShowPayModal) { window._ppShowPayModal(selectedChild); return; }
    alert('Fees are currently paid at the school office or by bank transfer — the accountant will record your payment and it will appear here.\n\nFor payment details, please contact the school office.');
  });

  /* ============================================
     RESULTS PAGE
     ============================================ */
  async function renderResults(child) {
    selectedResultChild = child;
    const content = document.getElementById('resultContent');
    const termSelect = document.getElementById('resultTermSelect');
    if (!content || !child) return;

    const term = termSelect ? termSelect.value : CURRENT_TERM;
    content.innerHTML = '<p style="color:#9ca3af;font-size:0.85rem">Checking payment status…</p>';

    try {
      // Whether results require full payment at all is an admin-configured
      // setting (Payment Settings → "Require full payment before results
      // unlock"), not something hardcoded here — skip the check entirely
      // if the school has turned it off.
      let requirePayment = true;
      try {
        const settings = await window.RCA_API.call('/settings/payment');
        requirePayment = settings?.enable_result_unlock !== false;
      } catch (e) { /* default to requiring payment if settings can't be read */ }

      if (requirePayment) {
        const feeData = await window.RCA_API.call(
          `/payments/lookup?admission_no=${encodeURIComponent(child.admission_no)}&term=${term}&session=${SESSION}`
        );

        if (feeData.status !== 'paid') {
          // Both the term's school fees and the Result Access Fee (the
          // ICT/Portal fee) must be paid; show each so parents know which.
          const accessFee = Number(feeData.ict_fee_amount || 0);
          const accessBal = Math.max(accessFee - Number(feeData.ict_fee_paid || 0), 0);
          const schoolBal = Math.max(Number(feeData.balance || 0) - accessBal, 0);
          const row = (n, label, bal) => `<li class="ppr-need${bal > 0 ? '' : ' done'}">
              <span class="ppr-n">${bal > 0 ? n : '✓'}</span><span>${escText(label)}</span>
              <strong>${bal > 0 ? escText(fmt(bal)) + ' to pay' : 'Paid'}</strong></li>`;
          content.innerHTML = `
            <div class="ppr-note">
              <div class="ppr-note-ico" aria-hidden="true">🔒</div>
              <div class="ppr-note-h">${escText(TERM_LABELS[term])} results open once these are paid</div>
              <ul class="ppr-needs">
                ${row(1, `School fees — ${TERM_LABELS[term]}`, schoolBal)}
                ${accessFee > 0 ? row(2, 'Result Access Fee (ICT / Portal)', accessBal) : ''}
              </ul>
              <a class="btn btn-primary ppr-pay" href="#" onclick="showPage('payments', document.querySelector('.pp-nav-link[data-page=payments]')); return false;">💳 Go to Fees &amp; Payments</a>
            </div>`;
          return;
        }
      }

      // Results aren't released to parents until the Head Teacher has
      // approved this class's results for the term (result_approvals).
      const approvals = (await window.RCA_API.getApprovals(term)) || [];
      const approval = approvals.find(a => a.class_name === child.class_name);
      if (!approval || approval.status !== 'approved') {
        content.innerHTML = `
          <div class="ppr-note">
            <div class="ppr-note-ico" aria-hidden="true">📋</div>
            <div class="ppr-note-h">${escText(TERM_LABELS[term])} results are not out yet</div>
            <p class="ppr-note-p">The school is still checking them. Please look again soon.</p>
          </div>`;
        return;
      }

      const resultsData = await window.RCA_API.getStudentResults(child.admission_no, term);
      const scores = resultsData?.scores || [];

      if (scores.length === 0) {
        content.innerHTML = `<p style="color:#9ca3af;font-size:0.85rem">No scores recorded yet for ${escText(child.full_name)} — ${TERM_LABELS[term]}.</p>`;
        return;
      }

      const total = scores.reduce((sum, s) => sum + Number(s.final_score || 0), 0);
      const average = (total / scores.length).toFixed(1);

      content.innerHTML = `
        <div class="pp-rh">
          <div class="pp-rh-mono" aria-hidden="true">${escText(initialsOf(child.full_name))}</div>
          <div class="pp-rh-who">
            <div class="pp-rh-name">${escText(child.full_name)}</div>
            <div class="pp-rh-meta">${escText(child.class_name || '')} · ${escText(TERM_LABELS[term] || '')} ${escText(SESSION)}</div>
          </div>
        </div>
        <div style="margin-bottom:14px;text-align:center">
          <a class="btn btn-primary" id="ppFullReport" href="report-card.html?pupil=${encodeURIComponent(child.admission_no)}&term=${term}" style="display:inline-block;padding:10px 18px;font-weight:700">📄 View full report card (download / print)</a>
        </div>
        <div class="pp-result-wrap">
        <table class="pp-result-table">
          <thead><tr><th>Subject</th><th>CA<small>/40</small></th><th>Exam<small>/60</small></th><th>Total<small>/100</small></th><th>Grade</th></tr></thead>
          <tbody>
            ${scores.map(s => `<tr>
              <td class="pp-rt-subject">${escText(s.subject_name || s.subject_id)}</td>
              <td>${Number(s.ca_total)}</td>
              <td>${Number(s.exam)}</td>
              <td class="pp-rt-total">${Number(s.final_score)}</td>
              <td><span class="pp-rt-grade pp-rt-grade-${escText(s.grade)}">${escText(s.grade)}</span></td>
            </tr>`).join('')}
          </tbody>
        </table>
        <div class="pp-rt-summary pp-tb-row">
          <div class="pp-tb"><span>Subjects</span><strong>${scores.length}</strong></div>
          <div class="pp-tb"><span>Total Score</span><strong>${total} <small>/ ${scores.length * 100}</small></strong></div>
          <div class="pp-tb pp-tb-main"><span>Average</span><strong>${average}%</strong><i class="pp-tb-bar"><b style="width:${Math.max(0, Math.min(100, Number(average))).toFixed(0)}%"></b></i></div>
          ${/^pre-?\s*nursery/i.test(child.class_name || '') ? '' : `<div class="pp-tb"><span id="ppPosLabel">Position</span><strong id="ppPos">…</strong></div>`}
        </div>
        ${resultsData.comment || resultsData.ht_comment ? `<div class="pp-rt-remarks">
          ${resultsData.comment ? `<p><strong>Class Teacher's Remark:</strong> "${escText(resultsData.comment)}"</p>` : ''}
          ${resultsData.ht_comment ? `<p><strong>Head Teacher's Comment:</strong> "${escText(resultsData.ht_comment)}"</p>` : ''}
        </div>` : ''}
        <div id="ppHtSig" class="pp-rt-sig" style="display:none">
          <div style="display:inline-block;text-align:center;min-width:200px">
            <div class="pp-sig-img" style="position:relative;width:210px;height:140px;margin:0 auto"></div>
            <div style="font-size:0.72rem;font-weight:700;text-transform:uppercase;color:#374151;margin-top:3px">Head Teacher's Signature &amp; Date</div>
            <div style="font-size:0.72rem;font-style:italic;color:#6b7280">Mrs. Ada Nwankwo</div>
          </div>
        </div>
        </div>
        ${term === 'term3' ? `<div id="ppAnnual" style="margin-top:18px"><h4 style="margin:0 0 8px;font-family:var(--font-heading);color:var(--color-primary-dark)">End of Year Result</h4><p style="color:#9ca3af;font-size:0.82rem">Loading…</p></div>` : ''}
      `;
      // Class position, worked out by the server (no classmate's results are sent).
      if (document.getElementById('ppPos')) {
        window.RCA_API.call(`/students/${encodeURIComponent(child.admission_no)}/report-position?term=${term}`).then(pos => {
          const el = document.getElementById('ppPos'); if (!el) return;
          const n = Number(pos.position), sf = n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th';
          if (!n) { el.parentNode.remove(); return; }
          el.innerHTML = `<em class="pp-medal${n <= 3 ? ' m' + n : ''}">${n}<sup>${sf}</sup></em> <small>of ${Number(pos.class_size) || ''}</small>`;
        }).catch(() => { const el = document.getElementById('ppPos'); if (el) el.parentNode.remove(); });
      }
      // Approved results carry the school stamp: the Head Teacher's
      // signature on SIGN and the day the term closes on DATE.
      Promise.all([
        window.RCA_reportSeal ? window.RCA_reportSeal() : Promise.resolve({}),
        window.RCA_API.call(`/students/${encodeURIComponent(child.admission_no)}/report-position?term=${term}`).catch(() => ({}))
      ]).then(([d, pos]) => {
        const box = document.getElementById('ppHtSig');
        if (!box || !d || !d.stamp) return;
        const when = pos.closure_date ? new Date(pos.closure_date + 'T00:00:00').toLocaleDateString('en-GB') : '';
        box.querySelector('.pp-sig-img').innerHTML = `<img src="${d.stamp}" alt="Royal Crystal Academy stamp" style="position:absolute;inset:0;width:100%;height:100%;object-fit:contain">` +
          (d.image ? `<img src="${d.image}" alt="Head Teacher's signature" style="position:absolute;left:40%;width:40%;top:22%;height:27%;object-fit:contain">` : '') +
          (when ? `<span style="position:absolute;left:43%;width:36%;top:47%;white-space:nowrap;text-align:center;font-family:'Segoe Script','Brush Script MT',cursive;font-size:11px;font-weight:700;color:#1e28be;transform:rotate(-3deg)">${when}</span>` : '');
        box.style.display = '';
      });
      // Third Term: the End of Year (cumulative) result as well.
      if (term === 'term3') {
        const box = document.getElementById('ppAnnual');
        try {
          const a = await window.RCA_API.call(`/students/${encodeURIComponent(child.admission_no)}/annual`);
          if (box) box.innerHTML = `<h4 style="margin:0 0 8px;font-family:var(--font-heading);color:var(--color-primary-dark)">End of Year Result</h4><div style="overflow-x:auto">${window.annualResultHtml(a, { showPosition: !/pre-?\s*nursery/i.test(child.class_name || '') })}</div>`;
        } catch (err) {
          if (box) box.innerHTML = `<h4 style="margin:0 0 8px">End of Year Result</h4><p style="color:#9ca3af;font-size:0.82rem">${escText(err.message)}</p>`;
        }
      }
    } catch (e) {
      content.innerHTML = `<p style="color:#b91c1c;font-size:0.85rem">Could not check results access: ${escText(e.message)}</p>`;
    }
  }

  document.getElementById('resultTermSelect')?.addEventListener('change', () => {
    syncResultTermPills();
    if (selectedResultChild) renderResults(selectedResultChild);
  });

  // Term buttons (1 First Term · 2 Second Term · 3 Third Term) in place of the
  // plain drop-down; the drop-down stays underneath and still drives the page.
  function syncResultTermPills() {
    const sel = document.getElementById('resultTermSelect');
    document.querySelectorAll('.ppr-term').forEach(b => {
      const on = sel && b.dataset.term === sel.value;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    });
  }
  (function buildResultTermPills() {
    const sel = document.getElementById('resultTermSelect');
    const bar = sel && sel.closest('.pp-term-selector');
    if (!bar || bar.querySelector('.ppr-terms')) return;
    const wrap = document.createElement('div');
    wrap.className = 'ppr-terms';
    wrap.setAttribute('role', 'group'); wrap.setAttribute('aria-label', 'Choose the term');
    [...sel.options].forEach((o, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'ppr-term'; b.dataset.term = o.value;
      const n = document.createElement('span'); n.className = 'ppr-n'; n.textContent = String(i + 1);
      b.appendChild(n); b.appendChild(document.createTextNode(o.textContent));
      b.addEventListener('click', () => { if (sel.value !== o.value) { sel.value = o.value; sel.dispatchEvent(new Event('change')); } });
      wrap.appendChild(b);
    });
    bar.classList.add('ppr-bar');
    bar.appendChild(wrap);
    syncResultTermPills();
  })();

  /* ============================================
     ATTENDANCE PAGE
     ============================================ */
  // One request per child, shared by the dashboard tile, the child cards
  // and the Attendance page. "In school" = present or late (the child came).
  const attCache = {};
  function getAttendance(child) {
    if (!attCache[child.admission_no]) {
      attCache[child.admission_no] = window.RCA_API.call(`/attendance/summary/${encodeURIComponent(child.admission_no)}`)
        .then(d => {
          const t = (d.summary || []).find(r => r.term === CURRENT_TERM) || null;
          const days = (d.days || []).filter(x => !x.term || x.term === CURRENT_TERM);
          if (!t) return { term: null, days };
          const n = k => Number(t[k] || 0);
          const total = n('total_school_days') || (n('present') + n('absent') + n('late'));
          const came = n('present') + n('late');
          return { term: { present: n('present'), absent: n('absent'), late: n('late'), total, came, rate: total ? Math.round(came / total * 100) : 0 }, days };
        });
      attCache[child.admission_no].catch(() => { delete attCache[child.admission_no]; });
    }
    return attCache[child.admission_no];
  }
  const rateTone = r => r >= 90 ? 'good' : r >= 75 ? 'ok' : 'low';

  async function fillAttendanceTile() {
    const el = document.getElementById('dashAttValue');
    if (!el) return;
    if (!myChildren.length) { el.textContent = '—'; return; }
    const res = await Promise.all(myChildren.map(c => getAttendance(c).catch(() => null)));
    const terms = res.filter(r => r && r.term).map(r => r.term);
    if (!terms.length) { el.textContent = '—'; el.title = 'No attendance marked yet this term'; return; }
    const total = terms.reduce((s, t) => s + t.total, 0), came = terms.reduce((s, t) => s + t.came, 0);
    el.textContent = (total ? Math.round(came / total * 100) : 0) + '%';
  }

  function fillChildAttendance() {
    myChildren.forEach(c => {
      getAttendance(c).then(a => {
        document.querySelectorAll(`[data-att-for="${CSS.escape(c.admission_no)}"]`).forEach(el => {
          if (!a.term) { el.innerHTML = '<span class="pp-child-att-label">No attendance marked yet this term</span>'; return; }
          el.innerHTML = `<div class="pp-child-att-row"><span class="pp-child-att-label">In school ${a.term.came} of ${a.term.total} days</span><strong class="tone-${rateTone(a.term.rate)}">${a.term.rate}%</strong></div>
            <div class="pp-bar"><span class="tone-${rateTone(a.term.rate)}" style="width:${a.term.rate}%"></span></div>`;
        });
      }).catch(() => {});
    });
  }

  let attChild = null;
  async function renderAttendance() {
    const content = document.getElementById('attendanceContent');
    if (!content) return;
    if (myChildren.length === 0) { content.innerHTML = '<div class="pp-empty"><div class="pp-empty-icon">👨‍👩‍👧</div>No children are linked to your account yet.</div>'; return; }
    if (!attChild || !myChildren.includes(attChild)) attChild = myChildren[0];
    const child = attChild;

    const tabs = myChildren.length > 1 ? `<div class="pp-att-tabs">${myChildren.map(c =>
      `<button class="pp-att-tab ${c === child ? 'active' : ''}" data-att-tab="${escText(c.admission_no)}">${escText(c.full_name.split(' ')[0])}</button>`).join('')}</div>` : '';
    content.innerHTML = tabs + '<div class="pp-card" style="padding:28px;text-align:center;color:#9ca3af">Loading…</div>';
    const bindTabs = () => content.querySelectorAll('[data-att-tab]').forEach(b => b.addEventListener('click', () => {
      attChild = myChildren.find(c => c.admission_no === b.dataset.attTab); renderAttendance();
    }));
    bindTabs();

    let a;
    try { a = await getAttendance(child); }
    catch (e) { content.innerHTML = tabs + '<div class="pp-empty"><div class="pp-empty-icon">📡</div>Attendance could not load right now. Check your connection and tap Refresh.</div>'; bindTabs(); return; }
    if (attChild !== child) return; // another tab was chosen meanwhile

    if (!a.term) {
      content.innerHTML = tabs + `<div class="pp-empty"><div class="pp-empty-icon">📅</div><strong>${escText(child.full_name)}</strong><br>No attendance has been marked yet for ${TERM_LABELS[CURRENT_TERM]}.</div>`;
      bindTabs(); return;
    }
    const t = a.term, tone = rateTone(t.rate);
    const R = 52, C = 2 * Math.PI * R;
    const msg = tone === 'good' ? '🌟 Excellent attendance — well done!'
      : tone === 'ok' ? '👍 Good, but a few days were missed.'
      : '⚠️ Many days missed. Please talk to the class teacher if you need help.';
    const fmtDay = d => new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    const LABEL = { present: 'Present', absent: 'Absent', late: 'Late', excused: 'Excused' };

    content.innerHTML = tabs + `
      <div class="pp-att-hero">
        <div class="pp-ring tone-${tone}">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="${R}" class="pp-ring-track"/>
            <circle cx="60" cy="60" r="${R}" class="pp-ring-fill" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - t.rate / 100)}"/>
          </svg>
          <div class="pp-ring-text"><strong>${t.rate}%</strong><span>in school</span></div>
        </div>
        <div class="pp-att-hero-text">
          <div class="pp-att-child">${escText(child.full_name)}</div>
          <div class="pp-att-meta">${escText(child.class_name)} · ${TERM_LABELS[CURRENT_TERM]}</div>
          <div class="pp-att-big">In school <strong>${t.came}</strong> of <strong>${t.total}</strong> school days</div>
          <div class="pp-att-msg tone-${tone}">${msg}</div>
        </div>
      </div>
      <div class="pp-stats pp-att-stats">
        <div class="pp-stat" data-tone="green"><div class="pp-stat-icon">✅</div><span class="pp-stat-value">${t.present}</span><div class="pp-stat-label">Present</div></div>
        <div class="pp-stat" data-tone="rose"><div class="pp-stat-icon">❌</div><span class="pp-stat-value">${t.absent}</span><div class="pp-stat-label">Absent</div></div>
        <div class="pp-stat" data-tone="gold"><div class="pp-stat-icon">⏰</div><span class="pp-stat-value">${t.late}</span><div class="pp-stat-label">Late</div></div>
      </div>
      ${a.days.length ? `
      <div class="pp-card">
        <div class="pp-card-header"><span class="pp-card-title">Recent school days</span></div>
        <div class="pp-card-body pp-day-list">
          ${a.days.slice(0, 15).map(d => `<div class="pp-day"><span>${fmtDay(d.date)}</span><span class="pp-day-pill st-${escText(d.status)}">${LABEL[d.status] || escText(d.status)}</span></div>`).join('')}
        </div>
      </div>` : ''}`;
    bindTabs();
  }

  /* ============================================
     ANNOUNCEMENTS — both the dashboard widget and full page
     ============================================ */
  // Cached by id so the "Read More" modal can look up the full item
  // without re-fetching or stuffing raw HTML into an onclick attribute.
  let announcementCache = {};

  async function getParentAnnouncements() {
    if (!window.RCA_API) return [];
    try {
      const data = await window.RCA_API.call('/announcements');
      const items = (data.announcements || [])
        .filter(a => a.status === 'published' && (a.audience || []).includes('parents'))
        .sort((a,b) => new Date(b.created_at) - new Date(a.created_at));
      items.forEach(a => { announcementCache[a.id] = a; });
      return items;
    } catch (e) {
      console.warn('Could not load announcements:', e.message);
      return [];
    }
  }

  /* Some messages were saved with formatting codes (<p>, <strong> …). Turn them
     back into plain words and line breaks; DOMParser never runs any code. */
  function annPlain(v) {
    const s = String(v ?? '');
    if (!/<[a-z\/!]/i.test(s)) return s;
    const marked = s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '$&\n').replace(/<li[^>]*>/gi, '$&• ');
    let t = '';
    try { t = new DOMParser().parseFromString(marked, 'text/html').body.textContent || ''; }
    catch (e) { t = marked.replace(/<[^>]*>/g, ''); }
    return t.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  // Strips tags for a clean preview snippet regardless of whether body is
  // older plain text or rich HTML from the newsletter composer's toolbar.
  function plainTextPreview(html, maxLen) {
    // DOMParser never runs scripts; it only reads the words out.
    const raw = String(html || '').replace(/<(br|\/p|\/div|\/li)[^>]*>/gi, ' $&');
    let text = '';
    try { text = new DOMParser().parseFromString(raw, 'text/html').body.textContent || ''; }
    catch (e) { text = raw.replace(/<[^>]*>/g, ' '); }
    text = text.replace(/\s+/g, ' ').trim();
    return escText(text.length > maxLen ? text.slice(0, maxLen).replace(/\s+\S*$/, '') + '…' : text);
  }

  window.showAnnouncementModal = function (id) {
    const a = announcementCache[id];
    if (!a) return;
    const typeColors = {
      announcement: { color:'#1d4ed8', icon:'📢' },
      urgent:       { color:'#dc2626', icon:'⚠️' },
      newsletter:   { color:'#047857', icon:'📰' },
    };
    const tc = typeColors[a.type] || typeColors.announcement;

    document.getElementById('ppAnnModal')?.remove();
    const modal = document.createElement('div');
    modal.id = 'ppAnnModal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:3000;display:flex;align-items:center;justify-content:center;padding:20px';
    modal.innerHTML = `
      <div style="background:#fff;border-radius:16px;width:100%;max-width:640px;max-height:88vh;overflow-y:auto;box-shadow:0 20px 60px rgba(0,0,0,0.3)">
        <div style="background:${tc.color};padding:16px 22px;display:flex;align-items:center;justify-content:space-between;border-radius:16px 16px 0 0;position:sticky;top:0">
          <span style="color:#fff;font-weight:700;font-size:1rem">${tc.icon} ${escText(a.title)}</span>
          <button id="ppAnnModalClose" style="background:rgba(255,255,255,0.2);border:none;color:#fff;width:28px;height:28px;border-radius:50%;cursor:pointer;font-size:1rem">✕</button>
        </div>
        <div style="padding:24px 26px">
          <div style="font-size:0.75rem;color:#9ca3af;margin-bottom:16px">
            ${new Date(a.created_at).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'})}
            ${a.issue ? ' • ' + escText(a.issue) : ''}
          </div>
          ${a.type === 'newsletter'
            ? `<div class="pp-ann-body">${a.body}</div>`
            : `<div class="pp-ann-body" style="white-space:pre-wrap;line-height:1.65">${escText(annPlain(a.body))}</div>`}
          ${a.author ? `<div style="margin-top:18px;padding-top:14px;border-top:1px solid #f1f5f9;font-size:0.82rem;color:#6b7280">— ${escText(a.author)}</div>` : ''}
        </div>
      </div>`;
    document.body.appendChild(modal);
    document.getElementById('ppAnnModalClose').onclick = () => modal.remove();
    modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
  };

  async function getUpcomingEvents() {
    if (!window.RCA_API) return [];
    try {
      // Events added on the Events page, plus upcoming dates from the
      // School Calendar (same title on the same day shown once).
      const [data, cal] = await Promise.all([
        window.RCA_API.call('/events').catch(() => ({ events: [] })),
        window.RCA_API.call('/calendar').catch(() => ({ events: [] }))
      ]);
      const today = new Date().toISOString().slice(0, 10);
      const day = d => String(d || '').slice(0, 10);
      const open = e => (e.audience || 'all') === 'all' || e.audience === 'parents';
      const upcoming = e => day(e.end_date || e.event_date) >= today;
      const evs = (data.events || []).filter(e => open(e) && upcoming(e));
      const seen = new Set(evs.map(e => day(e.event_date) + '|' + String(e.title).trim().toLowerCase()));
      const calEvs = (cal.events || []).filter(e => open(e) && upcoming(e) && !seen.has(day(e.event_date) + '|' + String(e.title).trim().toLowerCase()));
      return [...evs, ...calEvs].sort((a, b) => day(a.event_date).localeCompare(day(b.event_date)));
    } catch (e) {
      console.warn('Could not load events:', e.message);
      return [];
    }
  }

  function announcementCardHtml(a) {
    const typeColors = {
      announcement: { bg:'#eff6ff', color:'#1d4ed8', icon:'📢' },
      urgent:       { bg:'#fef2f2', color:'#dc2626', icon:'⚠️' },
      newsletter:   { bg:'#f0fdf4', color:'#047857', icon:'📰' },
    };
    const tc = typeColors[a.type] || typeColors.announcement;
    const preview = plainTextPreview(a.body, 120);
    return `
      <div style="border-left:4px solid ${tc.color};background:${tc.bg};border-radius:8px;padding:12px 16px;margin-bottom:10px">
        <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:4px">
          <strong style="font-size:0.85rem;color:#111827">${tc.icon} ${escText(a.title)}</strong>
          <span style="font-size:0.7rem;color:#9ca3af;white-space:nowrap">${new Date(a.created_at).toLocaleDateString('en-GB',{day:'numeric',month:'short'})}</span>
        </div>
        <p style="font-size:0.8rem;color:#374151;line-height:1.5;margin-bottom:8px">${preview}</p>
        <button type="button" class="pp-ann-view" onclick="showAnnouncementModal(${Number(a.id)})" style="background:#fff;border:1px solid ${tc.color};color:${tc.color};border-radius:999px;padding:5px 14px;font-size:0.76rem;font-weight:700;cursor:pointer;font-family:inherit">👁 View</button>
      </div>`;
  }

  async function renderDashboardWidgets() {
    const dashAnn = document.getElementById('dashAnnouncements');
    const dashEvt = document.getElementById('dashEvents');

    if (dashAnn) {
      dashAnn.innerHTML = '<p style="color:#9ca3af;font-size:0.82rem">Loading…</p>';
      // Newsletters have their own small card (latest one only), so they
      // don't fill up the announcements box.
      const all = await getParentAnnouncements();
      const items = all.filter(a => a.type !== 'newsletter').slice(0, 3);
      dashAnn.innerHTML = items.length
        ? items.map(announcementCardHtml).join('')
        : '<p style="color:#9ca3af;font-size:0.82rem">No recent announcements.</p>';
      const nlBox = document.getElementById('dashNewsletter');
      if (nlBox) {
        const nl = all.find(a => a.type === 'newsletter');
        nlBox.innerHTML = nl
          ? `<div style="border-left:4px solid #047857;background:#f0fdf4;border-radius:8px;padding:12px 16px">
              <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:4px">
                <strong style="font-size:0.88rem;color:#111827">📰 ${escText(nl.title)}</strong>
                <span style="font-size:0.7rem;color:#9ca3af;white-space:nowrap">${new Date(nl.created_at).toLocaleDateString('en-GB',{day:'numeric',month:'short'})}</span>
              </div>
              <p style="font-size:0.8rem;color:#374151;line-height:1.5;margin:0 0 8px">${plainTextPreview(nl.body, 140)}</p>
              <button type="button" onclick="showAnnouncementModal(${Number(nl.id)})" style="background:none;border:0;padding:0;font-size:0.78rem;font-weight:700;color:#047857;cursor:pointer">Read full newsletter →</button>
            </div>`
          : '<p style="color:#9ca3af;font-size:0.82rem">No newsletter yet.</p>';
      }
    }
    window.RCA_programmeEvents?.(document.getElementById('dashProgramme'), { limit: 4 });

    if (dashEvt) {
      dashEvt.innerHTML = '<p style="color:#9ca3af;font-size:0.82rem">Loading…</p>';
      const items = (await getUpcomingEvents()).slice(0, 3);
      dashEvt.innerHTML = items.length
        ? items.map(ev => `
            <div style="display:flex;gap:10px;align-items:center;margin-bottom:10px">
              <div style="background:#4f46e5;color:#fff;border-radius:8px;padding:6px 10px;text-align:center;min-width:44px">
                <div style="font-weight:700;font-size:0.95rem">${new Date(ev.event_date).getDate()}</div>
                <div style="font-size:0.6rem;text-transform:uppercase">${new Date(ev.event_date).toLocaleString('en',{month:'short'})}</div>
              </div>
              <div>
                <div style="font-weight:600;font-size:0.85rem;color:#111827">${escText(ev.title)}</div>
                ${ev.location ? `<div style="font-size:0.72rem;color:#6b7280">📍 ${escText(ev.location)}</div>` : ''}
              </div>
            </div>`).join('')
        : '<p style="color:#9ca3af;font-size:0.82rem">No upcoming events.</p>';
    }
  }

  async function renderAnnouncementsPage() {
    const content = document.getElementById('announcementsContent');
    if (!content) return;
    content.innerHTML = '<p style="color:#9ca3af;font-size:0.85rem">Loading…</p>';
    const items = await getParentAnnouncements();
    content.innerHTML = items.length
      ? items.map(announcementCardHtml).join('')
      : '<p style="color:#9ca3af;font-size:0.85rem;text-align:center;padding:24px">No announcements at this time.</p>';
  }

  /* ============================================
     NEWSLETTER PAGE — published announcements of type 'newsletter'
     ============================================ */
  async function renderNewsletterPage() {
    const grid = document.getElementById('newsletterGrid');
    if (!grid) return;
    grid.innerHTML = '<p style="color:#9ca3af;font-size:0.85rem">Loading…</p>';

    let items = [];
    try {
      const data = await window.RCA_API.call('/announcements');
      items = (data.announcements || [])
        .filter(a => a.type === 'newsletter' && a.status === 'published')
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      items.forEach(n => { announcementCache[n.id] = n; });
    } catch (e) {
      grid.innerHTML = `<p style="color:#dc2626;font-size:0.85rem">Could not load newsletters: ${e.message}</p>`;
      return;
    }

    grid.innerHTML = items.length
      ? items.map(n => `
          <div class="pp-card" onclick="showAnnouncementModal(${Number(n.id)})" style="padding:18px;margin-bottom:14px;cursor:pointer">
            <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:8px">
              <strong style="font-size:0.95rem;color:#111827">📰 ${escText(n.title)}</strong>
              <span style="font-size:0.72rem;color:#9ca3af;white-space:nowrap">${new Date(n.created_at).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}</span>
            </div>
            <p style="font-size:0.85rem;color:#374151;line-height:1.6">${plainTextPreview(n.body, 180)}</p>
            <div style="margin-top:10px;display:flex;justify-content:space-between;align-items:center">
              <span style="font-size:0.75rem;color:#6b7280">— ${escText(n.author || 'Administration')}</span>
              <span style="font-size:0.78rem;font-weight:700;color:#047857">Read full newsletter →</span>
            </div>
          </div>`).join('')
      : '<p style="color:#9ca3af;font-size:0.85rem;text-align:center;padding:24px">No newsletters published yet.</p>';
  }

  /* ============================================
     SCHOOL INFORMATION PAGE
     ============================================
     Timings/uniform/requirements are fixed school policy (not stored
     anywhere in the DB); the fees section pulls live figures from
     GET /payments/fee-schedule so it never drifts from what the ICT
     Administrator has actually configured on the Fee Schedule page.
     ============================================ */
  async function renderSchoolInfoPage() {
    const el = document.getElementById('schoolInfoContent');
    if (!el) return;

    function siCard(icon, title, body) {
      return '<div style="background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:20px 22px;margin-bottom:16px;box-shadow:0 1px 4px rgba(0,0,0,0.05)">'
        + '<div style="display:flex;align-items:center;gap:10px;margin-bottom:14px">'
        + '<span style="font-size:1.4rem">' + icon + '</span>'
        + '<h3 style="font-family:var(--font-heading);font-size:0.95rem;font-weight:700;color:#6B0F1A;margin:0">' + title + '</h3>'
        + '</div>' + body + '</div>';
    }
    function siRow(label, value, color) {
      return '<div style="display:flex;justify-content:space-between;align-items:center;padding:9px 0;border-bottom:1px solid #f1f5f9">'
        + '<span style="font-size:0.82rem;color:#374151">' + label + '</span>'
        + '<span style="font-size:0.83rem;font-weight:700;color:' + (color || '#6B0F1A') + '">' + value + '</span>'
        + '</div>';
    }
    function siSec(txt) {
      return '<div style="font-size:0.72rem;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.06em;padding:12px 0 4px">' + txt + '</div>';
    }

    /* ---- 1. School Timings ---- */
    const timingBody = '<div style="border-top:1px solid #f1f5f9">'
      + siRow('Morning Assembly', '7:20 AM — All pupils must be seated', '#065f46')
      + siSec('Primary School (Basic 1 – Basic 6)')
      + siRow('Monday – Wednesday', 'Closing: 3:30 PM')
      + siRow('Thursday – Friday', 'Closing: 2:00 PM')
      + siSec('Nursery Section (Pre-Nursery – Nursery 3)')
      + siRow('Monday – Wednesday', 'Closing: 2:00 PM')
      + siRow('Thursday – Friday', 'Closing: 12:00 Noon')
      + '</div>'
      + '<div style="margin-top:14px;background:#fef3c7;border:1px solid #fde68a;border-radius:8px;padding:10px 14px;font-size:0.82rem;color:#92400e;display:flex;gap:8px;align-items:flex-start">'
      + '<span style="font-size:1rem;flex-shrink:0">&#9888;&#65039;</span>'
      + '<span><strong>Late Pickup Fee:</strong> Parents who arrive after closing time will be charged <strong>&#8358;500 per child, per occurrence.</strong> Please endeavour to pick up your wards promptly.</span>'
      + '</div>';
    const timingCard = siCard('🕐', 'School Timings', timingBody);

    /* ---- 2. Approved Uniform Schedule ---- */
    const uniformDays = [
      ['Monday &amp; Wednesday', 'Full School Uniform Day',
       'Full school uniform &nbsp;&middot;&nbsp; Black cover shoes &nbsp;&middot;&nbsp; Black stockings / socks'],
      ['Tuesday &amp; Thursday', 'Sportswear Day',
       'School sportswear &nbsp;&middot;&nbsp; White canvas shoes &nbsp;&middot;&nbsp; White socks'],
      ['Friday', 'Friday Wear',
       'Black jeans &nbsp;&middot;&nbsp; RCA white branded top &nbsp;&middot;&nbsp; White canvas shoes &nbsp;&middot;&nbsp; White stockings / socks'],
      ['1st &amp; Last Tuesday of Every Month', 'Inter-House Sports Wear Day',
       'Inter-house sports uniform &nbsp;&middot;&nbsp; White canvas shoes &nbsp;&middot;&nbsp; White socks'],
    ];
    let uniformBody = '<div style="border-top:1px solid #f1f5f9">';
    uniformDays.forEach((ud, ui) => {
      uniformBody += '<div style="padding:11px 0;border-bottom:1px solid #f1f5f9">'
        + '<div style="display:flex;align-items:flex-start;gap:10px">'
        + '<div style="min-width:24px;height:24px;border-radius:50%;background:#6B0F1A;color:#F4D58A;font-size:0.68rem;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0;margin-top:2px">' + (ui + 1) + '</div>'
        + '<div>'
        + '<div style="font-size:0.85rem;font-weight:700;color:#6B0F1A">' + ud[0]
        + ' <span style="font-weight:500;color:#64748b;font-size:0.78rem">— ' + ud[1] + '</span></div>'
        + '<div style="font-size:0.78rem;color:#374151;margin-top:3px;line-height:1.5">' + ud[2] + '</div>'
        + '</div></div></div>';
    });
    uniformBody += '</div>'
      + '<div style="margin-top:12px;font-size:0.78rem;color:#92400e;background:#fef3c7;border:1px solid #fde68a;border-radius:8px;padding:10px 14px;line-height:1.6">'
      + '&#9888;&#65039; Pupils in unapproved attire may be sent home to change. Hair must be plain black without accessories.'
      + '</div>';
    const uniformCard = siCard('👕', 'Approved School Uniform Schedule', uniformBody);

    /* ---- 3. Termly Requirements ---- */
    const termReqs = [
      ['2 Big Tissues',      'For classroom hygiene'],
      ['1 Dettol or Bleach', 'Disinfectant for cleaning'],
      ['2 Table Soap',       'For hand washing'],
      ['1 Detergent 280g',   'Cleaning supplies'],
    ];
    let reqBody = '<p style="font-size:0.82rem;color:#374151;margin:0 0 12px">Every pupil must bring the following items at the <strong>start of each term</strong>, no later than the second week of resumption.</p>'
      + '<div style="border-top:1px solid #f1f5f9">';
    termReqs.forEach((rq, ri) => {
      reqBody += '<div style="display:flex;align-items:center;gap:12px;padding:9px 0;border-bottom:1px solid #f1f5f9">'
        + '<div style="width:22px;height:22px;border-radius:50%;background:#6B0F1A;color:#F4D58A;font-size:0.68rem;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0">' + (ri + 1) + '</div>'
        + '<div>'
        + '<div style="font-size:0.85rem;font-weight:700;color:#6B0F1A">' + rq[0] + '</div>'
        + '<div style="font-size:0.75rem;color:#64748b">' + rq[1] + '</div>'
        + '</div></div>';
    });
    reqBody += '</div>';
    const reqCard = siCard('📦', 'Compulsory Termly Requirements', reqBody);

    /* ---- 4. School Fees — live from the real fee schedule ---- */
    let feesCard = '';
    try {
      const feeData = await window.RCA_API.call('/payments/fee-schedule');
      const terms = feeData.terms || [];
      const termLabels = { term1: 'First Term', term2: 'Second Term', term3: 'Third Term' };

      let feesBody = '<p style="font-size:0.82rem;color:#374151;margin:0 0 14px">The following charges apply to every child per term. All fees are payable at the start of each term.</p>';

      terms.forEach(t => {
        const ictFee = Number(t.ict_fee || 0);
        const total = Number(t.school_fees) + Number(t.utility_bill) + Number(t.lesson_fee) + Number(t.levy_amount || 0) + ictFee;
        const isBasic6Levy = t.levy_basic6_amount && Number(t.levy_basic6_amount) > 0;
        feesBody += '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px 16px;margin-bottom:12px">'
          + '<div style="font-size:0.8rem;font-weight:800;color:#6B0F1A;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid #e2e8f0">'
          + (termLabels[t.term] || t.term) + '</div>'
          + siRow('School Fees', fmt(t.school_fees))
          + siRow('Utility Bill', fmt(t.utility_bill))
          + siRow('Lesson Fee', fmt(t.lesson_fee))
          + (t.levy_amount > 0 ? siRow(t.levy_label || 'Levy', fmt(t.levy_amount), '#7c3aed') : '')
          + (ictFee > 0 ? siRow('ICT / Portal Fee', fmt(ictFee)) : '')
          + '<div style="display:flex;justify-content:space-between;align-items:center;padding:9px 0;margin-top:2px">'
          + '<span style="font-size:0.88rem;font-weight:700;color:#6B0F1A">Total (per child)</span>'
          + '<span style="font-size:1rem;font-weight:700;color:#065f46">' + fmt(total) + '</span>'
          + '</div>'
          + (isBasic6Levy
            ? '<div style="margin-top:8px;font-size:0.75rem;color:#7c3aed;background:#f5f3ff;border-radius:6px;padding:6px 10px">'
              + '&#127891; <strong>Basic 6 (graduating pupils)</strong> pay ' + fmt(t.levy_basic6_amount) + ' ' + (t.levy_basic6_label || 'graduation levy') + ' — total <strong>' + fmt(Number(t.school_fees) + Number(t.utility_bill) + Number(t.lesson_fee) + Number(t.levy_basic6_amount) + ictFee) + '</strong>.</div>'
            : '')
          + (ictFee > 0
            ? '<p style="margin-top:8px;font-size:0.72rem;color:#6b7280">The ICT / Portal Fee covers website and results-portal maintenance, and must be paid (along with the rest of the fees above) before results are available online.</p>'
            : '')
          + '</div>';
      });

      feesBody += '<div style="margin-top:4px;font-size:0.78rem;color:#64748b;background:#fef3c7;border:1px solid #fde68a;border-radius:8px;padding:10px 14px;line-height:1.6">'
        + '&#9432; Fees are payable at the <strong>beginning of each term</strong>. Please collect your official receipt from the school office after payment. '
        + 'Contact the school accountant for any fee enquiries.'
        + '</div>';
      feesCard = siCard('💳', 'School Fees — Per Term', feesBody);
    } catch (e) {
      feesCard = siCard('💳', 'School Fees — Per Term', `<p style="color:#dc2626;font-size:0.85rem">Could not load fee schedule: ${e.message}</p>`);
    }

    el.innerHTML = timingCard + uniformCard + reqCard + feesCard;
  }

  /* ============================================
     PROFILE PAGE — the logged-in parent's own account
     ============================================ */
  // Persist a self-service edit into sessionStorage's cached login payload
  // too, not just window.CURRENT_USER — otherwise a page refresh (which
  // re-reads sessionStorage before this script runs) would show the old
  // unlocked state until the next real login.
  function persistCurrentUser() {
    try {
      const stored = JSON.parse(sessionStorage.getItem('rca_user_data') || '{}');
      sessionStorage.setItem('rca_user_data', JSON.stringify({ ...stored, ...user }));
    } catch (e) {}
  }

  function renderProfilePage() {
    const content = document.getElementById('profileContent');
    if (!content) return;

    const st = String(user.status || 'active').toLowerCase();
    const statusTxt = st.charAt(0).toUpperCase() + st.slice(1);
    const idCard = `
      <div class="pf-id">
        <div class="pf-mono" aria-hidden="true">${escText(initialsOf(user.full_name))}</div>
        <div class="pf-who">
          <div class="pf-name">${escText(user.full_name || 'Parent')}</div>
          <div class="pf-tags"><span class="pf-role">Parent / Guardian</span><span class="pf-status ${st === 'active' ? 'on' : 'off'}">${escText(statusTxt)}</span>${user.details_locked ? '<span class="pf-lock">🔒 Details locked</span>' : ''}</div>
        </div>
      </div>`;
    const kids = myChildren.length
      ? '<div class="pf-kids">' + myChildren.map(c => `
          <button type="button" class="pf-kid pp-kid-open" data-adm="${escText(c.admission_no)}">
            <span class="pf-kid-mono" aria-hidden="true">${escText(initialsOf(c.full_name))}</span>
            <span class="pf-kid-txt"><b>${escText(c.full_name)}</b><small>${escText(c.class_name || '')}</small></span>
            <span class="pf-kid-go" aria-hidden="true">›</span>
          </button>`).join('') + '</div>'
      : '<span class="pf-muted">None linked yet</span>';
    const row = (label, val) => `<div class="pf-row"><span>${label}</span><b>${val}</b></div>`;
    const email = user.email ? escText(user.email) : '<span class="pf-muted">Not added</span>';

    if (user.details_locked) {
      content.innerHTML = `
        ${idCard}
        <div class="pf-rows">
          ${row('Phone', user.phone ? escText(user.phone) : '<span class="pf-muted">Not added</span>')}
          ${row('Email', email)}
        </div>
        <div class="pf-sub">My children</div>
        ${kids}
        <p class="pf-note">🔒 Your name and phone number are locked. Contact the school's ICT Administrator if you need to make changes.</p>
      `;
      return;
    }

    content.innerHTML = `
      ${idCard}
      <div id="profileEditAlert" style="display:none;background:#fef2f2;border:1px solid #fecaca;color:#dc2626;border-radius:10px;padding:10px 14px;margin:14px 0 0;font-size:0.82rem"></div>
      <div class="pf-edit">
        <label class="pf-field"><span>Full name</span><input type="text" id="profileFullName" class="form-control" value="${escText(user.full_name || '')}"></label>
        <label class="pf-field"><span>Phone</span><input type="text" id="profilePhone" class="form-control" value="${escText(user.phone || '')}"></label>
      </div>
      <div class="pf-rows">${row('Email', email)}</div>
      <div class="pf-sub">My children</div>
      ${kids}
      <p class="pf-note">You can edit and save your name and phone number once — after saving, they'll be locked and the ICT Administrator will need to make any further changes.</p>
      <button id="profileSaveLockBtn" class="btn btn-primary" style="margin-top:4px">Save &amp; Lock My Details</button>
    `;

    document.getElementById('profileSaveLockBtn').addEventListener('click', async () => {
      const fullName = document.getElementById('profileFullName').value.trim();
      const phone = document.getElementById('profilePhone').value.trim();
      const alertEl = document.getElementById('profileEditAlert');
      alertEl.style.display = 'none';

      if (!fullName) {
        alertEl.textContent = 'Full name is required.';
        alertEl.style.display = 'block';
        return;
      }
      if (!confirm('Save these details? Once saved, your name and phone number will be locked and only the ICT Administrator can change them again.')) return;

      const btn = document.getElementById('profileSaveLockBtn');
      btn.disabled = true;
      try {
        const updated = await window.RCA_API.updateMyDetails({ full_name: fullName, phone });
        user.full_name = updated.full_name;
        user.phone = updated.phone;
        user.details_locked = updated.details_locked;
        persistCurrentUser();
        renderDashboardHeader();
        renderProfilePage();
      } catch (e) {
        alertEl.textContent = e.message || 'Could not save details.';
        alertEl.style.display = 'block';
        btn.disabled = false;
      }
    });
  }

  const pcpSaveBtn = document.getElementById('pcpSaveBtn');
  if (pcpSaveBtn) {
    pcpSaveBtn.addEventListener('click', async () => {
      const alertEl = document.getElementById('pcpAlert');
      const current  = document.getElementById('pcpCurrent').value;
      const next     = document.getElementById('pcpNew').value;
      const confirm  = document.getElementById('pcpConfirm').value;

      alertEl.style.display = 'none';
      if (!current || !next || !confirm) {
        alertEl.textContent = 'Please fill in all fields.';
        alertEl.style.display = 'block';
        return;
      }
      if (next.length < 8) {
        alertEl.textContent = 'New password must be at least 8 characters.';
        alertEl.style.display = 'block';
        return;
      }
      if (next !== confirm) {
        alertEl.textContent = 'New password and confirmation do not match.';
        alertEl.style.display = 'block';
        return;
      }

      pcpSaveBtn.disabled = true;
      pcpSaveBtn.textContent = 'Saving…';
      try {
        await window.RCA_API.changePassword(current, next);
        document.getElementById('pcpCurrent').value = '';
        document.getElementById('pcpNew').value = '';
        document.getElementById('pcpConfirm').value = '';
        alert('Password changed successfully. Use it next time you log in.');
      } catch (e) {
        alertEl.textContent = e.message || 'Could not change password.';
        alertEl.style.display = 'block';
      } finally {
        pcpSaveBtn.disabled = false;
        pcpSaveBtn.textContent = 'Save New Password';
      }
    });
  }

  /* ============================================
     CONTACT ICT ADMIN — correction requests
     ============================================
     POST /contact/parent sends one; GET /contact/mine lists this
     parent's own requests with their status. The ICT Admin reads them
     in Contact Messages, and marking one "Replied" there means "done"
     (the parent also gets a bell notification).
  */
  const CA_CATEGORIES = {
    name: 'Name / Spelling Correction', result: 'Result / Score Correction',
    fees: 'Fees / Payment Correction', details: 'Personal Details Correction', other: 'Other'
  };
  const CA_STATUS = {
    unread:  { label: 'Sent',          bg: '#fef3c7', color: '#92400e' },
    read:    { label: 'Seen by Admin', bg: '#eff6ff', color: '#1d4ed8' },
    replied: { label: 'Resolved',      bg: '#d1fae5', color: '#065f46' }
  };
  const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, ch =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  async function renderContactHistory() {
    const box = document.getElementById('caHistory');
    if (!box) return;
    let messages = [];
    try {
      messages = (await window.RCA_API.call('/contact/mine')).messages || [];
    } catch (e) {
      box.innerHTML = '<p style="color:#9ca3af;font-size:0.85rem">Could not load your requests.</p>';
      return;
    }
    if (!messages.length) {
      box.innerHTML = '<p style="color:#9ca3af;font-size:0.85rem">You haven\'t sent any requests yet.</p>';
      return;
    }
    box.innerHTML = messages.map(m => {
      const st = CA_STATUS[m.status] || CA_STATUS.unread;
      const cat = CA_CATEGORIES[(m.subject || '').replace('parent:', '')] || 'Request';
      const sent = new Date(m.sent_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
      return `
        <div style="border:1px solid #eef0f3;border-radius:10px;padding:12px 14px;margin-bottom:10px">
          <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:6px">
            <div>
              <div style="font-weight:700;font-size:0.85rem;color:#111827">${cat}</div>
              <div style="font-size:0.72rem;color:#6b7280">Sent ${sent}</div>
            </div>
            <span style="background:${st.bg};color:${st.color};padding:3px 10px;border-radius:20px;font-size:0.7rem;font-weight:700;white-space:nowrap;align-self:flex-start">${st.label}</span>
          </div>
          <div style="font-size:0.8rem;color:#374151;white-space:pre-line;line-height:1.5">${escapeHtml(m.message)}</div>
          ${m.admin_reply ? `
          <div style="margin-top:10px;font-size:0.8rem;color:#065f46;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:8px 12px;white-space:pre-line;line-height:1.5"><strong>Reply from ICT Admin:</strong> ${escapeHtml(m.admin_reply)}</div>` : ''}
        </div>`;
    }).join('');
  }

  function renderContactAdminPage() {
    const childSel = document.getElementById('caChild');
    if (!childSel) return;
    childSel.innerHTML = myChildren.length
      ? myChildren.map(c => `<option value="${c.admission_no}">${escapeHtml(c.full_name)} — ${escapeHtml(c.class_name)}</option>`).join('')
        + '<option value="">Not about a specific child</option>'
      : '<option value="">No children linked to your account</option>';
    document.getElementById('caPhone').value = user.phone || '';
    renderContactHistory();
  }

  document.getElementById('caSendBtn')?.addEventListener('click', async () => {
    const alertEl  = document.getElementById('caAlert');
    const category = document.getElementById('caCategory').value;
    const message  = document.getElementById('caMessage').value.trim();
    const showAlert = (text, ok) => {
      alertEl.textContent = text;
      alertEl.style.background = ok ? '#f0fdf4' : '#fef2f2';
      alertEl.style.color = ok ? '#166534' : '#dc2626';
      alertEl.style.display = 'block';
    };

    if (!category) return showAlert('Please choose what needs correcting.');
    if (!message)  return showAlert('Please describe the correction needed.');

    const btn = document.getElementById('caSendBtn');
    btn.disabled = true;
    try {
      await window.RCA_API.call('/contact/parent', {
        method: 'POST',
        body: {
          category,
          message,
          admission_no: document.getElementById('caChild').value || undefined,
          phone: document.getElementById('caPhone').value.trim() || undefined
        }
      });
      document.getElementById('caCategory').value = '';
      document.getElementById('caMessage').value = '';
      showAlert('✔ Sent! The ICT Administrator will look into it. You can follow its status below.', true);
      renderContactHistory();
    } catch (e) {
      showAlert(e.message || 'Could not send your request. Please try again.');
    } finally {
      btn.disabled = false;
    }
  });

  /* ============================================
     INIT
     ============================================ */
  renderDashboardHeader();
  setupNotificationBell();
  myChildren = await loadMyChildren();
  renderChildrenList();
  renderDashStats();
  renderDashChildCards();
  renderChildFeeStatus();
  renderPaymentsOverviewStats();
  setupPaymentEvidence();
  buildChildTabs('payChildTabs', 'payChildSelector', renderFeeSummary);
  buildChildTabs('resultChildTabs', 'resultChildSelector', renderResults);
  renderAttendance();
  renderDashboardWidgets();
  renderAnnouncementsPage();
  renderNewsletterPage();
  renderSchoolInfoPage();
  renderProfilePage();
  renderContactAdminPage();
});
