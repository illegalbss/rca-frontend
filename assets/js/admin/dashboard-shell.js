/* Crest loading look for every "Loading…" message (assets/js/rca-loader.js). */
(function(){if(!window.__rcaBusyWrap&&window.fetch){window.__rcaBusyWrap=1;window.__rcaBusy=0;var f=window.fetch,ping=function(){try{document.dispatchEvent(new Event('rca-busy'));}catch(e){}};window.fetch=function(u){var s=String(u&&u.url||u||'');if(s.indexOf('/api/')<0||/\/(notifications|push)\b/.test(s))return f.apply(this,arguments);window.__rcaBusy++;ping();var p=f.apply(this,arguments);p.then(function(){window.__rcaBusy--;ping();},function(){window.__rcaBusy--;ping();});return p;};}if(window.__rcaLoader||document.querySelector('script[src*="rca-loader.js"]'))return;var s=document.createElement('script');s.src='/assets/js/rca-loader.js';(document.head||document.documentElement).appendChild(s);})();
// Number on the installed app's icon (0 clears it). Safe everywhere.
window.RCA_appBadge = window.RCA_appBadge || function (n) {
  try {
    n = Number(n) || 0;
    if (n > 0 && navigator.setAppBadge) navigator.setAppBadge(n).catch(() => {});
    else if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {});
  } catch (e) { /* not supported */ }
};
/* ============================================
   EARLY CURRENT_USER — set synchronously so other scripts
   (score-entry.js, attendance.js etc.) can read it on load
   ============================================ */
(function setCurrentUserEarly() {
  try {
    const stored = sessionStorage.getItem('rca_user_data');
    if (stored) {
      const u = JSON.parse(stored);
      if (!u.roles) u.roles = [u.role || u.primary_role];
      if (!u.primary_role) u.primary_role = u.role;
      window.CURRENT_USER = u;
    }
  } catch(e) {}
})();

/* ============================================
   EVERY TERM PICKER STARTS ON THE CURRENT TERM
   ============================================
   Pages had a fixed term pre-selected in their HTML (Score Entry opened on
   Third Term, Report Cards / Class Review on Second Term), so a teacher who
   didn't touch the dropdown saved First Term scores under the wrong term.
   Runs as soon as this script loads (pages load it after their HTML), before
   the page's own script reads the dropdown. */
(function currentTermEverywhere() {
  // Money pages open on the term fees are being paid for (from 1 January:
  // Second Term); every other page on the school term.
  const moneyPage = /\/(payments|receipts|finance-reports|bank-payments|expenses|payment-evidence|daily-account|session-account)\.html/.test(location.pathname);
  const term = window.RCA_CONFIG && (moneyPage ? (window.RCA_CONFIG.PAYMENT_TERM || window.RCA_CONFIG.CURRENT_TERM) : window.RCA_CONFIG.CURRENT_TERM);
  if (!term) return;
  document.querySelectorAll('select').forEach(sel => {
    const values = [...sel.options].map(o => o.value);
    if (values.includes('term1') && values.includes('term2') && values.includes('term3')) sel.value = term;
  });
})();

/* ============================================
   DASHBOARD SHELL — dashboard-shell.js
   ============================================
   Runs on EVERY admin page. Five jobs:
   1. Require a logged-in session - redirect to login if missing
   2. Toggle the mobile sidebar open/closed
   3. Hide sidebar links the logged-in role shouldn't see
   4. Hide section labels with no visible links underneath
   5. Display the logged-in user's name, role badge, and avatar

   This file is shared identically across every admin page - exactly
   like main.js is shared across every public page. Depends on
   window.SAMPLE_USERS (from sample-users.js) being loaded first,
   since we look up the FULL user record (not just the role) so
   pages like Score Entry can filter by linked_classes/linked_subjects.
*/

document.addEventListener('DOMContentLoaded', () => {

  /* --------------------------------------------
     1. REQUIRE LOGIN (DEMO ROUTE GUARD)
     -------------------------------------------- 
     If nobody is logged in (no role saved in sessionStorage),
     send them to the login page instead of showing a broken
     dashboard with no data. This is the SAME idea a real backend
     route guard implements server-side in Phase 4 - here it's
     just a client-side redirect, which is NOT real security (a
     person could still open dev tools and fake the sessionStorage
     value), but it gives every page correct DEMO behaviour.
  */
  const currentRole = sessionStorage.getItem('rca_demo_role');

  // A session only counts if the school server issued it (a token). Old
  // offline "demo" sessions had no token and are sent back to log in.
  if (!currentRole || !sessionStorage.getItem('rca_token')) {
    window.location.href = 'login.html';
    return; // stop running the rest of this script
  }

  // window.CURRENT_USER is set by the early IIFE above from sessionStorage's
  // rca_user_data (the real login payload).
  const currentUser = window.CURRENT_USER || {
    roles: [currentRole],
    primary_role: currentRole,
    role: currentRole,
    full_name: sessionStorage.getItem('rca_demo_name') || 'User',
    email: sessionStorage.getItem('rca_demo_email') || ''
  };

  // Normalise: always ensure roles array exists (handles old sessionStorage shape)
  if (!currentUser.roles) {
    currentUser.roles = [currentUser.role || currentRole];
  }
  if (!currentUser.primary_role) {
    currentUser.primary_role = currentUser.role || currentRole;
  }

  // Expose the current user globally so OTHER scripts on this page
  // (e.g. score-entry.js) can read window.CURRENT_USER without each
  // one re-implementing this sessionStorage lookup themselves.
  window.CURRENT_USER = currentUser;

  // Auto-log login once per session (flag set by login.js before redirect)
  if (sessionStorage.getItem('rca_log_login') === '1') {
    sessionStorage.removeItem('rca_log_login');
    if (window.logActivity) {
      window.logActivity('login', 'Admin portal', 'login');
    }
  }

  /* --------------------------------------------
     2. MOBILE SIDEBAR TOGGLE
     -------------------------------------------- */
  const sidebar = document.getElementById('adminSidebar');
  const toggleBtn = document.getElementById('sidebarToggle');
  const overlay = document.getElementById('sidebarOverlay');

  function openSidebar() {
    sidebar.classList.add('open');
    overlay.classList.add('open');
  }

  function closeSidebar() {
    sidebar.classList.remove('open');
    overlay.classList.remove('open');
  }

  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      sidebar.classList.contains('open') ? closeSidebar() : openSidebar();
    });
  }

  if (overlay) {
    overlay.addEventListener('click', closeSidebar);
  }

  /* --------------------------------------------
     3. ROLE-BASED SIDEBAR VISIBILITY
     -------------------------------------------- 
     Each sidebar link has a data-roles attribute, e.g.
     data-roles="ict_admin,head_teacher" or data-roles="all".
     The SIX RBAC roles from the spec: ict_admin, head_teacher,
     class_teacher, subject_teacher, parent, student - plus
     accountant, kept for the Finance module.
  */
  const roleLabels = window.RBAC_ROLE_LABELS || {
    proprietor: 'School Proprietor',
    ict_admin: 'ICT Administrator',
    head_teacher: 'Head Teacher',
    class_teacher: 'Form Teacher',
    subject_teacher: 'Subject Teacher',
    accountant: 'Accountant',
    parent: 'Parent'
  };

  // userRoles: the array of roles this user has (e.g. ['class_teacher','subject_teacher'])
  const userRoles = currentUser.roles || [currentRole];

  // The ICT department pages (ICT Lab, ICT Clubs, ICT Enrollment) belong to
  // the ICT Admin alone; anyone else opening one is sent to the dashboard.
  // The server refuses their requests as well.
  if (/\/ict-(lab|clubs|enrollment)\.html$/.test(window.location.pathname) && !userRoles.includes('ict_admin')) {
    window.location.replace('dashboard.html');
    return;
  }

  // School money (fees, payments, receipts, finance reports, payment
  // settings) is for the ICT Admin and the accountant only — the Head
  // Teacher and teachers are sent to the dashboard. Parents, and staff with
  // their own child in the school, keep their own children's receipts. The server refuses these requests as well.
  const MONEY_PAGE = /\/(fees|payments|finance-reports|payment-settings|receipts|payment-evidence|expenses|bank-payments|daily-account|session-account)\.html$/;
  if (MONEY_PAGE.test(window.location.pathname)
      && !userRoles.some(r => r === 'ict_admin' || r === 'accountant')
      && !(/\/receipts\.html$/.test(window.location.pathname) && (userRoles.includes('parent') || (currentUser.linked_children || []).length > 0))) {
    window.location.replace(userRoles.includes('parent') && userRoles.length === 1 ? 'parent-portal.html' : 'dashboard.html');
    return;
  }

  // ICT & Coding Clubs is not in use yet: pupils who pay are recorded on
  // the ICT Practical Programme page instead. The menu link is hidden and
  // the page sends you there. Its data is kept — delete these lines to
  // bring the Clubs page back.
  const ICT_CLUBS_HIDDEN = true;
  if (ICT_CLUBS_HIDDEN) {
    if (/\/ict-clubs\.html$/.test(window.location.pathname)) {
      window.location.replace('ict-enrollment.html');
      return;
    }
    document.querySelectorAll('a[href="ict-clubs.html"]').forEach(a => a.remove());
  }

  // The side menu must never slide sideways (it cut off the start of every
  // item). Long items now wrap (CSS); this snaps it back if anything — a
  // click, key press or find-in-page — ever scrolls it left.
  document.querySelectorAll('.admin-sidebar, .admin-sidebar .sidebar-nav').forEach(el => {
    el.scrollLeft = 0;
    el.addEventListener('scroll', () => { if (el.scrollLeft) el.scrollLeft = 0; }, { passive: true });
  });

  // "Class Results" (view-only broadsheet) sits under Class Review on every
  // page's menu — added here once instead of in each page's HTML. Subject
  // teachers never get it (the server refuses them results anyway).
  document.querySelectorAll('.sidebar-link[href="class-review.html"]').forEach(cr => {
    if (cr.parentNode.querySelector('.sidebar-link[href="class-results.html"]')) return;
    const a = document.createElement('a');
    a.href = 'class-results.html';
    a.className = 'sidebar-link' + (/class-results\.html$/.test(location.pathname) ? ' active' : '');
    a.setAttribute('data-roles', 'ict_admin,head_teacher,class_teacher,proprietor');
    a.innerHTML = '<i class="icon">&#9675;</i> Class Results';
    cr.insertAdjacentElement('afterend', a);
    if (/class-results\.html$/.test(location.pathname)) cr.classList.remove('active');
  });

  // "Payment Evidence" (photos of payments sent by parents) sits under
  // Record Payment for ICT Admin and the accountant only (money rule).
  document.querySelectorAll('.sidebar-link[href="payments.html"]').forEach(pay => {
    if (pay.parentNode.querySelector('.sidebar-link[href="payment-evidence.html"]')) return;
    const here = /payment-evidence\.html$/.test(location.pathname);
    const a = document.createElement('a');
    a.href = 'payment-evidence.html';
    a.className = 'sidebar-link' + (here ? ' active' : '');
    a.setAttribute('data-roles', 'ict_admin,accountant');
    a.innerHTML = '<i class="icon">&#9675;</i> Payment Evidence <span class="pe-badge" style="display:none;margin-left:6px;background:#dc2626;color:#fff;border-radius:10px;padding:0 7px;font-size:0.7rem;font-weight:700"></span>';
    pay.insertAdjacentElement('afterend', a);
    if (here) pay.classList.remove('active');
  });
  // "Bank Payments" (money that entered the bank account, matched to
  // pupils) under Record Payment — ICT Admin and the accountant only.
  document.querySelectorAll('.sidebar-link[href="payments.html"]').forEach(pay => {
    if (pay.parentNode.querySelector('.sidebar-link[href="bank-payments.html"]')) return;
    const here = /bank-payments\.html$/.test(location.pathname);
    const a = document.createElement('a');
    a.href = 'bank-payments.html';
    a.className = 'sidebar-link' + (here ? ' active' : '');
    a.setAttribute('data-roles', 'ict_admin,accountant');
    a.innerHTML = '<i class="icon">&#9675;</i> Bank Payments';
    pay.insertAdjacentElement('afterend', a);
  });
  // "Daily Account" (money in and out each day, printed account) under
  // Finance Reports — ICT Admin and the accountant only.
  document.querySelectorAll('.sidebar-link[href="finance-reports.html"]').forEach(fr => {
    if (fr.parentNode.querySelector('.sidebar-link[href="daily-account.html"]')) return;
    const here = /daily-account\.html$/.test(location.pathname);
    const a = document.createElement('a');
    a.href = 'daily-account.html';
    a.className = 'sidebar-link' + (here ? ' active' : '');
    a.setAttribute('data-roles', 'ict_admin,accountant');
    a.innerHTML = '<i class="icon">&#9675;</i> Daily Account';
    fr.insertAdjacentElement('afterend', a);
    // "Session Account" (the whole year of any session) right after it.
    const s = document.createElement('a');
    s.href = 'session-account.html';
    s.className = 'sidebar-link' + (/session-account\.html$/.test(location.pathname) ? ' active' : '');
    s.setAttribute('data-roles', 'ict_admin,accountant');
    s.innerHTML = '<i class="icon">&#9675;</i> Session Account';
    a.insertAdjacentElement('afterend', s);
  });
  // "Expenses" (money spent from the school account) under Finance
  // Reports — ICT Admin and the accountant only (money rule).
  document.querySelectorAll('.sidebar-link[href="finance-reports.html"]').forEach(fr => {
    if (fr.parentNode.querySelector('.sidebar-link[href="expenses.html"]')) return;
    const a = document.createElement('a');
    a.href = 'expenses.html';
    a.className = 'sidebar-link';
    a.setAttribute('data-roles', 'ict_admin,accountant');
    a.innerHTML = '<i class="icon">&#9675;</i> Expenses';
    fr.insertAdjacentElement('afterend', a);
  });
  if (userRoles.some(r => r === 'ict_admin' || r === 'accountant') && window.RCA_API) {
    window.RCA_API.call('/payment-evidence?status=pending').then(r => {
      const n = (r && r.counts && r.counts.pending) || 0;
      document.querySelectorAll('.pe-badge').forEach(b => { b.textContent = n; b.style.display = n ? 'inline-block' : 'none'; });
    }).catch(() => {});
  }

  document.querySelectorAll('.sidebar-link[data-roles]').forEach(link => {
    const allowedRoles = link.getAttribute('data-roles').split(',');
    if (allowedRoles.includes('all')) return;
    // Link is visible if ANY of the user's roles is in the allowed list
    const hasAccess = userRoles.some(r => allowedRoles.includes(r));
    if (!hasAccess) {
      link.classList.add('role-hidden');
    }
  });

  /* --------------------------------------------
     3b. "MY CHILD" LINK FOR STAFF WHO ARE ALSO PARENTS
     --------------------------------------------
     A teacher (or any staff member) with a child at the school gets
     their child linked directly to this SAME account (via User
     Management's "+ Link Child", any role) rather than a second
     account sharing their email — which the login page couldn't tell
     apart from their staff account anyway. This link is how they
     actually reach that child's info from their normal staff login.
     Inserted dynamically (not static per-page HTML) since it only
     applies to the subset of accounts with linked_children set.
  */
  if ((currentUser.linked_children || []).length > 0 && !window.location.pathname.endsWith('parent-portal.html')) {
    const nav = document.querySelector('.sidebar-nav');
    const dashboardLink = nav?.querySelector('.sidebar-link');
    if (dashboardLink) {
      dashboardLink.insertAdjacentHTML('afterend',
        '<a href="parent-portal.html" class="sidebar-link"><i class="icon">👨‍👩‍👧</i> My Child\'s Portal</a>'
      );
    }
  }

  /* --------------------------------------------
     4. HIDE SECTION LABELS WITH NO VISIBLE LINKS
     -------------------------------------------- */
  const sectionLabels = document.querySelectorAll('.sidebar-section-label');

  sectionLabels.forEach(label => {
    let sibling = label.nextElementSibling;
    let hasVisibleLink = false;

    while (sibling && !sibling.classList.contains('sidebar-section-label')) {
      if (sibling.classList.contains('sidebar-link') && !sibling.classList.contains('role-hidden')) {
        hasVisibleLink = true;
      }
      sibling = sibling.nextElementSibling;
    }

    label.style.display = hasVisibleLink ? '' : 'none';
  });

  /* --------------------------------------------
     5. DISPLAY USER NAME + ROLE BADGE + AVATAR
     -------------------------------------------- */
  const roleBadge  = document.getElementById('userRoleBadge');
  const avatar      = document.getElementById('userAvatar');
  const welcomeMsg  = document.getElementById('welcomeMessage');

  // A staff member's job_title (e.g. "Proprietor", "Form Teacher — Basic 3")
  // is who they ARE to the school; primary_role (e.g. ict_admin) is only
  // the permission level the system grants them — those two intentionally
  // don't have to match (a Proprietor runs the system as an ICT
  // Administrator, permission-wise, but should see their own title, not
  // "ICT Administrator", when greeted). Fall back to the role label when
  // no job_title has been set.
  let roleLabel;
  if (/proprietor/i.test(currentUser.job_title || '')) {
    roleLabel = 'School Proprietor';
  } else if (currentUser.job_title && currentUser.job_title.trim()) {
    roleLabel = currentUser.job_title.trim();
  } else if (userRoles.includes('class_teacher') && userRoles.includes('subject_teacher')) {
    roleLabel = 'Form & Subject Teacher';
  } else {
    roleLabel = roleLabels[currentUser.primary_role || currentRole] || currentRole;
  }

  const initials = currentUser.full_name
    .split(' ').map(p => p.charAt(0)).join('').substring(0, 2).toUpperCase();

  // Pages greet people by this title too (e.g. "School Proprietor Dashboard").
  window.CURRENT_ROLE_LABEL = roleLabel;
  if (roleBadge) roleBadge.textContent = roleLabel;

  if (avatar) {
    // Show school badge logo instead of initials
    avatar.innerHTML = '<img src="../assets/images/logo.png" alt="RCA" style="width:40px;height:40px;object-fit:contain;border-radius:6px;background:#fff;padding:2px;">';
    avatar.title = currentUser.full_name;
    avatar.style.background = 'transparent';
    avatar.style.padding = '0';
  }

  if (welcomeMsg) {
    welcomeMsg.textContent = `Welcome back, ${currentUser.full_name}!`;
  }

  // Populate sidebar profile block
  const sidebarAvatar = document.getElementById('sidebarAvatar');
  const sidebarName   = document.getElementById('sidebarName');
  const sidebarRole   = document.getElementById('sidebarRole');

  if (sidebarAvatar) {
    // Sidebar shows initials in color circle
    sidebarAvatar.textContent = initials;
  }
  if (sidebarName)   sidebarName.textContent   = currentUser.full_name;
  if (sidebarRole)   sidebarRole.textContent   = roleLabel;

  /* --------------------------------------------
     5b. CURRENT SCHOOL YEAR in the top bar ("Academic Session: …")
     --------------------------------------------
     Pages used to have the year typed into their HTML, which went stale
     every September. Shown from the server's current school year instead. */
  document.querySelectorAll('.topbar-session').forEach(el => { el.textContent = 'Academic Session: ' + (window.RCA_CONFIG?.SESSION || ''); });
  window.RCA_API?.call('/settings/session').then(s => {
    if (!s || !s.current) return;
    if (window.RCA_CONFIG) window.RCA_CONFIG.SESSION = s.current;
    document.querySelectorAll('.topbar-session').forEach(el => { el.textContent = 'Academic Session: ' + s.current; });
  }).catch(() => {});

  /* --------------------------------------------
     6. ICT ENROLLMENT PENDING-APPLICATIONS BADGE
     --------------------------------------------
     In-app notification for new "Enroll Now" submissions from the
     public ICT Department page — no email/SMS provider is configured,
     so a badge next to the sidebar link (visible on every admin page)
     plus the Activity Logs entry (see ictEnrollments.js) are it.
  */
  if (window.RCA_API && userRoles.includes('ict_admin')) {
    window.RCA_API.call('/ict-enrollments')
      .then(data => {
        const badge = document.getElementById('ictEnrollBadge');
        if (!badge) return;
        const count = data.pending_count || 0;
        if (count > 0) { badge.textContent = count; badge.style.display = ''; }
        else badge.style.display = 'none';
      })
      .catch(() => {});

    window.RCA_API.call('/applications')
      .then(data => {
        const badge = document.getElementById('applicationsBadge');
        if (!badge) return;
        const count = data.pending_count || 0;
        if (count > 0) { badge.textContent = count; badge.style.display = ''; }
        else badge.style.display = 'none';
      })
      .catch(() => {});

    window.RCA_API.call('/contact')
      .then(data => {
        const badge = document.getElementById('contactBadge');
        if (!badge) return;
        const count = data.unread_count || 0;
        if (count > 0) { badge.textContent = count; badge.style.display = ''; }
        else badge.style.display = 'none';
      })
      .catch(() => {});
  }

  /* --------------------------------------------
     6b. TOPBAR NOTIFICATIONS BELL
     --------------------------------------------
     Every admin page has a static bell icon (.topbar-bell) with a
     hardcoded "4" badge and no click behaviour — wire it to the real
     /notifications endpoint here since this file is the one thing
     shared identically across all 27 admin pages. The dropdown panel
     is built and positioned via JS (fixed, anchored to the bell's own
     bounding rect) rather than relying on page-specific topbar markup.
  */
  (function setupNotificationBell() {
    const bellBtn = document.querySelector('.topbar-bell');
    if (!bellBtn || !window.RCA_API) return;

    let badge = bellBtn.querySelector('.topbar-bell-badge');
    let panel = null;
    let items = [];

    function timeAgo(dateStr) {
      const diffMs = Date.now() - new Date(dateStr).getTime();
      const mins = Math.floor(diffMs / 60000);
      if (mins < 1) return 'just now';
      if (mins < 60) return `${mins}m ago`;
      const hrs = Math.floor(mins / 60);
      if (hrs < 24) return `${hrs}h ago`;
      const days = Math.floor(hrs / 24);
      return `${days}d ago`;
    }

    function setBadge(count) {
      window.RCA_appBadge(count);
      if (!badge) return;
      if (count > 0) { badge.textContent = count > 9 ? '9+' : count; badge.style.display = 'flex'; }
      else badge.style.display = 'none';
    }

    const nEsc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    // Only links inside the site are followed.
    const safeLink = l => (/^\/(?!\/)/.test(String(l || '')) || /^[a-z0-9-]+\.html/i.test(String(l || ''))) ? String(l) : '';
    function renderPanel() {
      if (!panel) return;
      const list = panel.querySelector('#notifBellList');
      list.innerHTML = items.length
        ? items.map(n => `
            <div class="notif-bell-item${n.is_read ? '' : ' unread'}" data-id="${Number(n.id)}" data-link="${nEsc(safeLink(n.link))}" style="padding:10px 14px;border-bottom:1px solid #f1f5f9;cursor:pointer;${n.is_read ? '' : 'background:#fbf6ef;'}">
              <div style="font-size:0.82rem;font-weight:700;color:#111">${nEsc(n.title)}</div>
              ${n.message ? `<div style="font-size:0.78rem;color:#4b5563;margin-top:2px">${nEsc(n.message)}</div>` : ''}
              <div style="font-size:0.7rem;color:#9ca3af;margin-top:4px">${timeAgo(n.created_at)}</div>
            </div>`).join('')
        : '<p style="padding:20px;text-align:center;color:#9ca3af;font-size:0.82rem">No notifications yet.</p>';
    }

    function openPanel() {
      if (!panel) {
        panel = document.createElement('div');
        panel.id = 'notifBellPanel';
        panel.style.cssText = 'position:fixed;width:320px;max-width:90vw;max-height:420px;overflow-y:auto;background:#fff;border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,0.18);z-index:3500;border:1px solid #e5e7eb';
        panel.innerHTML = `
          <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid #f1f5f9">
            <strong style="font-size:0.85rem;color:#111">Notifications</strong>
            <button id="notifBellMarkAll" style="background:none;border:none;color:#1d4ed8;font-size:0.75rem;font-weight:600;cursor:pointer">Mark all read</button>
          </div>
          <div id="notifBellList"></div>
          <div id="notifBellPush" style="border-top:1px solid #efe2cc;background:#fbf6ef;padding:10px 14px"></div>`;
        document.body.appendChild(panel);

        panel.querySelector('#notifBellMarkAll').addEventListener('click', async () => {
          try {
            await window.RCA_API.markAllNotificationsRead();
            items = items.map(n => ({ ...n, is_read: true }));
            renderPanel();
            setBadge(0);
          } catch (e) {}
        });

        panel.addEventListener('click', async (e) => {
          const item = e.target.closest('.notif-bell-item');
          if (!item) return;
          const id = item.getAttribute('data-id');
          const link = item.getAttribute('data-link');
          const notifItem = items.find(n => String(n.id) === id);
          if (notifItem && !notifItem.is_read) {
            try {
              await window.RCA_API.markNotificationRead(id);
              notifItem.is_read = true;
              renderPanel();
              setBadge(items.filter(n => !n.is_read).length);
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
      let left = rect.right - 320;
      if (left < 8) left = 8;
      panel.style.left = `${left}px`;
      panel.style.display = panel.style.display === 'none' || !panel.style.display ? 'block' : 'none';
      if (panel.style.display === 'block') {
        renderPanel();
        if (window.RCA_pushUI) window.RCA_pushUI(panel.querySelector('#notifBellPush'));
        // Fetch again so new notifications show without reloading the page.
        window.RCA_API.getNotifications().then(data => { items = data.notifications || []; setBadge(data.unread_count || 0); renderPanel(); }).catch(() => {});
      }
    }

    bellBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openPanel();
    });

    window.RCA_API.getNotifications()
      .then(data => {
        items = data.notifications || [];
        setBadge(data.unread_count || 0);
      })
      .catch(() => setBadge(0));
  })();

  /* --------------------------------------------
     APP ICON BADGE — the installed app's icon shows the number of unread
     messages / notifications (like WhatsApp). Checked when the app opens,
     every minute while it is open, and whenever it comes back to the front.
     Phones and computers that don't support badges simply ignore this.
     -------------------------------------------- */
  (function () {
    async function refreshAppBadge() {
      if (!sessionStorage.getItem('rca_token') || !window.RCA_API?.getNotifications) return;
      try { const d = await window.RCA_API.getNotifications(); window.RCA_appBadge(d.unread_count || 0); } catch (e) { /* offline */ }
    }
    setInterval(() => { if (document.visibilityState === 'visible') refreshAppBadge(); }, 60000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshAppBadge(); });
  })();

  /* --------------------------------------------
     PHONE NOTIFICATIONS (Web Push) — alerts + the app icon number even
     when the app is closed. Asked for with a button (phones only allow
     the question after a tap). Once allowed, this device is linked to
     whoever is logged in; logging out unlinks it.
     -------------------------------------------- */
  (function () {
    const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    const api = p => (window.RCA_CONFIG ? window.RCA_CONFIG.API_URL : '/api') + p;
    const toKey = b64 => { const p = '='.repeat((4 - b64.length % 4) % 4); const raw = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...raw].map(c => c.charCodeAt(0))); };

    async function linkDevice() {
      const key = (await window.RCA_API.call('/notifications/push/key')).publicKey;
      if (!key) return false;
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(key) });
      await window.RCA_API.call('/notifications/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON() } });
      localStorage.setItem('rca_push_ep', sub.endpoint);
      return true;
    }

    window.RCA_pushOff = function (token) {
      const ep = localStorage.getItem('rca_push_ep');
      if (!ep || !token) return;
      fetch(api('/notifications/push/unsubscribe'), { method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ endpoint: ep }) }).catch(() => {});
    };

    function showCard() {
      if (document.getElementById('rcaPushCard')) return;
      const until = Number(localStorage.getItem('rca_push_later') || 0);
      if (until > Date.now()) return;
      const host = document.querySelector('.pp-main') || document.querySelector('.admin-main');
      if (!host) return;
      const card = document.createElement('div');
      card.id = 'rcaPushCard';
      card.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;background:linear-gradient(135deg,#fff7ed,#fef3c7);border:1px solid #fcd34d;border-radius:12px;padding:12px 16px;margin:0 0 16px;font-size:.9rem;color:#78350f';
      card.innerHTML = '<span style="font-size:1.5rem">🔔</span>'
        + '<span style="flex:1 1 220px"><strong>Get alerts on this phone</strong><br>Be told straight away when results are released or the school sends you a message, with a number on the app icon — even when the app is closed.</span>'
        + '<span style="display:flex;gap:8px"><button type="button" class="btn btn-primary btn-sm" id="rcaPushOn">Turn on</button>'
        + '<button type="button" class="btn btn-outline btn-sm" id="rcaPushLater">Later</button></span>';
      host.insertBefore(card, host.firstChild);
      card.querySelector('#rcaPushLater').addEventListener('click', () => {
        localStorage.setItem('rca_push_later', String(Date.now() + 3 * 24 * 3600 * 1000));
        card.remove();
      });
      card.querySelector('#rcaPushOn').addEventListener('click', async () => {
        const btn = card.querySelector('#rcaPushOn');
        btn.disabled = true; btn.textContent = 'Please wait…';
        try {
          const perm = await Notification.requestPermission();
          if (perm !== 'granted') {
            card.innerHTML = '<span>🔕 Alerts were not allowed. To turn them on later, allow notifications for this app in your phone settings.</span>';
            setTimeout(() => card.remove(), 8000);
            return;
          }
          if (!(await linkDevice())) throw new Error('not set up');
          await window.RCA_API.call('/notifications/push/test', { method: 'POST' }).catch(() => {});
          card.innerHTML = '<span>✅ Alerts are on for this phone.</span>';
          setTimeout(() => card.remove(), 5000);
        } catch (e) {
          card.innerHTML = '<span>Alerts could not be turned on right now. Please try again later.</span>';
          setTimeout(() => card.remove(), 6000);
        }
      });
    }

    // The "Phone alerts" row at the bottom of the bell: always shows whether
    // alerts work on this device and why not, with Turn on / Send a test.
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
    const within = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
    async function pushStatus() {
      if (!supported) return isIOS && !standalone ? 'ios-home' : 'unsupported';
      if (Notification.permission === 'denied') return 'blocked';
      let key;
      try { key = (await window.RCA_API.call('/notifications/push/key')).publicKey; } catch (e) { return 'offline'; }
      if (!key) return 'server';
      if (Notification.permission !== 'granted') return 'off';
      try {
        const reg = await within(navigator.serviceWorker.ready, 5000);
        return (await reg.pushManager.getSubscription()) ? 'on' : 'off';
      } catch (e) { return 'off'; }
    }
    const PUSH_TEXT = {
      'ios-home': '📱 On iPhone/iPad, alerts only work from the app icon: in Safari tap <b>Share</b> → <b>Add to Home Screen</b>, then open the school app from that icon and tap the bell again.',
      unsupported: 'This browser can\'t show phone alerts. Please open the site in <b>Chrome</b>.',
      blocked: '🔕 Alerts are <b>blocked</b> for this site on this device. Allow notifications for this site/app in your phone or browser settings, then come back.',
      server: 'Phone alerts are not switched on at the school yet (the ICT Administrator needs to run the phone-alerts update).',
      offline: 'Can\'t check phone alerts right now. Please try again.',
      off: 'Get a buzz on this device when something new comes in.',
      on: '✅ Alerts are <b>on</b> for this device.'
    };
    window.RCA_pushUI = async function (box) {
      if (!box) return;
      box.innerHTML = '<div style="font-size:.78rem;color:#8a7a6a">Checking phone alerts…</div>';
      const st = await pushStatus();
      const btn = (id, label) => `<button type="button" id="${id}" style="margin-top:6px;border:0;border-radius:999px;padding:6px 14px;font-weight:700;font-size:.76rem;cursor:pointer;background:linear-gradient(135deg,#6B0F1A,#4a0a13);color:#F4D58A">${label}</button>`;
      box.innerHTML = `<div style="font-size:.72rem;font-weight:700;color:#6B0F1A;text-transform:uppercase;letter-spacing:.04em;margin-bottom:3px">Phone alerts</div>
        <div style="font-size:.78rem;color:#5b4636;line-height:1.45" data-push-msg>${PUSH_TEXT[st] || ''}</div>
        ${st === 'off' ? btn('rcaPushTurnOn', '🔔 Turn on alerts') : ''}${st === 'on' ? btn('rcaPushTest', 'Send a test alert') : ''}`;
      const msg = box.querySelector('[data-push-msg]');
      box.querySelector('#rcaPushTurnOn')?.addEventListener('click', async e => {
        e.stopPropagation(); e.target.disabled = true; e.target.textContent = 'Please wait…';
        try {
          const perm = await Notification.requestPermission();
          if (perm !== 'granted') { msg.innerHTML = PUSH_TEXT.blocked; e.target.remove(); return; }
          if (!(await linkDevice())) { msg.innerHTML = PUSH_TEXT.server; e.target.remove(); return; }
          await window.RCA_API.call('/notifications/push/test', { method: 'POST' }).catch(() => {});
          window.RCA_pushUI(box);
        } catch (err) { msg.textContent = 'Alerts could not be turned on right now. Please try again.'; e.target.disabled = false; e.target.textContent = '🔔 Turn on alerts'; }
      });
      box.querySelector('#rcaPushTest')?.addEventListener('click', async e => {
        e.stopPropagation(); e.target.disabled = true;
        try { await linkDevice(); await window.RCA_API.call('/notifications/push/test', { method: 'POST' }); e.target.textContent = 'Sent — check your phone'; }
        catch (err) { e.target.textContent = 'Could not send'; }
      });
    };

    async function start() {
      if (!supported || !sessionStorage.getItem('rca_token') || !window.RCA_API?.call) return;
      try {
        if (Notification.permission === 'granted') { await linkDevice(); return; }
        if (Notification.permission === 'denied') return;
        const key = (await window.RCA_API.call('/notifications/push/key')).publicKey;
        if (key) showCard();   // only once the server side is ready
      } catch (e) { /* offline or not set up yet */ }
    }
    if (document.readyState === 'complete') setTimeout(start, 1500);
    else window.addEventListener('load', () => setTimeout(start, 1500));
  })();

  /* --------------------------------------------
     LOGOUT
     -------------------------------------------- */
  const logoutBtn = document.getElementById('logoutBtn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      // Tell the server first — the token used to be removed before it
      // was read here, so this call never actually happened.
      const token = sessionStorage.getItem('rca_token');
      if (token && window.RCA_CONFIG) {
        fetch(window.RCA_CONFIG.API_URL + '/auth/logout', {
          method: 'POST',
          keepalive: true,
          headers: { 'Authorization': 'Bearer ' + token }
        }).catch(() => {});
      }
      window.RCA_appBadge(0);
      window.RCA_pushOff(token);
      if (window.RCA_CONFIG?.clearSession) window.RCA_CONFIG.clearSession();
      else ['rca_user_id', 'rca_demo_role', 'rca_demo_email', 'rca_demo_name', 'rca_user_data', 'rca_token']
        .forEach(k => sessionStorage.removeItem(k));
    });
  }

  /* --------------------------------------------
     7. CHANGE PASSWORD
     --------------------------------------------
     Every account is created (or reset) with the same shared
     password, RCA@2026! — this gives every logged-in user a way
     to set their own, from any admin page, without needing the
     ICT admin to do it for them. Injected as a sidebar link (right
     before Log out) plus a self-contained modal, since there's no
     shared page/partial to add a real settings page to without
     editing all 27 admin HTML files individually.
  */
  if (logoutBtn && !document.getElementById('changePasswordBtn')) {
    logoutBtn.insertAdjacentHTML('beforebegin',
      '<a href="#" class="sidebar-link" id="changePasswordBtn"><i class="icon">🔑</i> Change Password</a>'
    );

    const modalHtml = `
      <div id="changePasswordModal" style="position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:3000;display:none;align-items:center;justify-content:center;padding:20px">
        <div style="background:#fff;border-radius:16px;width:100%;max-width:380px;padding:24px;box-shadow:0 20px 60px rgba(0,0,0,0.3)">
          <h3 id="cpwTitle" style="margin:0 0 14px;color:var(--color-primary,#1e3a5f);font-size:1rem">Change Password</h3>
          <p id="cpwForcedNote" style="display:none;margin:-6px 0 14px;font-size:0.8rem;color:#374151">Your password was set by the school. Please choose your own password to continue.</p>
          <div id="cpwAlert" style="display:none;background:#fef2f2;color:#dc2626;padding:8px 12px;border-radius:8px;font-size:0.8rem;margin-bottom:12px"></div>
          <label style="display:block;font-size:0.78rem;font-weight:600;color:#374151;margin-bottom:4px">Current Password</label>
          <input type="password" id="cpwCurrent" class="form-control" style="margin-bottom:12px;width:100%;box-sizing:border-box">
          <label style="display:block;font-size:0.78rem;font-weight:600;color:#374151;margin-bottom:4px">New Password</label>
          <input type="password" id="cpwNew" class="form-control" style="margin-bottom:4px;width:100%;box-sizing:border-box">
          <p style="font-size:0.72rem;color:#9ca3af;margin:0 0 12px">At least 8 characters, with at least one letter and one number.</p>
          <label style="display:block;font-size:0.78rem;font-weight:600;color:#374151;margin-bottom:4px">Confirm New Password</label>
          <input type="password" id="cpwConfirm" class="form-control" style="margin-bottom:16px;width:100%;box-sizing:border-box">
          <div style="display:flex;gap:10px">
            <button id="cpwCancelBtn" class="btn btn-outline" style="flex:1">Cancel</button>
            <button id="cpwSaveBtn" class="btn btn-primary" style="flex:1">Save</button>
          </div>
        </div>
      </div>`;
    document.body.insertAdjacentHTML('beforeend', modalHtml);

    const cpwModal   = document.getElementById('changePasswordModal');
    const cpwAlert   = document.getElementById('cpwAlert');
    const cpwSaveBtn = document.getElementById('cpwSaveBtn');

    // Forced mode: a password given by an admin must be replaced; the box
    // can't be closed and the page behind it isn't usable until then.
    let cpwForced = false;
    window.RCA_forcePasswordChange = function () {
      cpwForced = true;
      document.getElementById('cpwTitle').textContent = 'Choose your new password';
      document.getElementById('cpwForcedNote').style.display = 'block';
      document.getElementById('cpwCancelBtn').style.display = 'none';
      cpwModal.style.zIndex = '10000';
      cpwModal.style.display = 'flex';
      document.getElementById('cpwCurrent').focus();
    };

    function closeCpwModal() {
      if (cpwForced) return;
      cpwModal.style.display = 'none';
      cpwAlert.style.display = 'none';
      document.getElementById('cpwCurrent').value = '';
      document.getElementById('cpwNew').value = '';
      document.getElementById('cpwConfirm').value = '';
    }

    document.getElementById('changePasswordBtn').addEventListener('click', (e) => {
      e.preventDefault();
      cpwModal.style.display = 'flex';
    });
    document.getElementById('cpwCancelBtn').addEventListener('click', closeCpwModal);
    cpwModal.addEventListener('click', (e) => { if (e.target === cpwModal) closeCpwModal(); });

    cpwSaveBtn.addEventListener('click', async () => {
      const current = document.getElementById('cpwCurrent').value;
      const next    = document.getElementById('cpwNew').value;
      const confirm = document.getElementById('cpwConfirm').value;

      if (!current || !next || !confirm) {
        cpwAlert.textContent = 'Please fill in all fields.';
        cpwAlert.style.display = 'block';
        return;
      }
      if (next.length < 8 || !/[A-Za-z]/.test(next) || !/\d/.test(next)) {
        cpwAlert.textContent = 'New password must be at least 8 characters, with at least one letter and one number.';
        cpwAlert.style.display = 'block';
        return;
      }
      if (next !== confirm) {
        cpwAlert.textContent = 'New password and confirmation do not match.';
        cpwAlert.style.display = 'block';
        return;
      }

      cpwSaveBtn.disabled = true;
      cpwSaveBtn.textContent = 'Saving…';
      try {
        await window.RCA_API.changePassword(current, next);
        if (cpwForced) {
          // Done: clear the flag and reload so the page loads its data.
          try {
            const u = JSON.parse(sessionStorage.getItem('rca_user_data') || '{}');
            u.must_change_password = false;
            sessionStorage.setItem('rca_user_data', JSON.stringify(u));
          } catch (err) { /* the server has already cleared it */ }
          alert('Password changed. Use your new password next time you log in.');
          window.location.reload();
          return;
        }
        closeCpwModal();
        alert('Password changed successfully. Use it next time you log in.');
      } catch (e) {
        cpwAlert.textContent = e.message || 'Could not change password.';
        cpwAlert.style.display = 'block';
      } finally {
        cpwSaveBtn.disabled = false;
        cpwSaveBtn.textContent = 'Save';
      }
    });

    // Signed in with a password set by an admin: change it before anything else.
    // (Parents are sent to the parent login's own screen by api.js instead.)
    try {
      const u = JSON.parse(sessionStorage.getItem('rca_user_data') || '{}');
      const r = u.roles || [u.primary_role];
      if (u.must_change_password && !r.every(x => x === 'parent')) window.RCA_forcePasswordChange();
    } catch (e) { /* the server still refuses other requests until it is changed */ }
  }

});

/* SIDEBAR ICONS + phone-menu slide-in (Dec 2026) — a picture for every
   link instead of the plain ○, and the links slide in when the phone
   menu opens. Runs after the menu has been built above. */
document.addEventListener('DOMContentLoaded', () => {
  const ICONS = {
    'dashboard.html': '🏠', 'students.html': '🎒', 'admission-form.html': '📝', 'admission-register.html': '📒',
    'applications.html': '📥', 'teachers.html': '👩‍🏫', 'classes.html': '🏫', 'discipline.html': '⚖️',
    'promotion.html': '🎓', 'attendance.html': '✔️', 'score-entry.html': '✏️', 'class-review.html': '📋',
    'class-results.html': '📊', 'approvals.html': '✅', 'report-card.html': '📄', 'fees.html': '💰',
    'payments.html': '💳', 'receipts.html': '🧾', 'finance-reports.html': '📈', 'daily-account.html': '📅',
    'session-account.html': '🗂️', 'expenses.html': '💸', 'bank-payments.html': '🏦', 'payment-evidence.html': '📤',
    'payment-settings.html': '⚙️', 'announcements.html': '📢', 'announcements.html?tab=newsletter': '📰',
    'school-programme.html': '🗓️', 'school-calendar.html': '📆', 'contact-messages.html': '✉️',
    'ict-lab.html': '💻', 'ict-clubs.html': '🤖', 'ict-enrollment.html': '🧑‍💻', 'parent-accounts.html': '👪',
    'user-management.html': '👥', 'activity-logs.html': '📜', 'parent-portal.html': '👪', '../index.html': '🌐',
    'login.html': '🚪'
  };
  const sidebar = document.querySelector('.admin-sidebar');
  if (!sidebar) return;
  const paint = () => sidebar.querySelectorAll('.sidebar-link').forEach(a => {
    const ico = a.querySelector('.icon');
    if (!ico || ico.dataset.pic) return;
    const pic = a.id === 'changePasswordBtn' ? '🔑' : ICONS[a.getAttribute('href')];
    if (pic) { ico.textContent = pic; ico.dataset.pic = '1'; }
  });
  paint();
  setTimeout(paint, 800);   // links added a little later (e.g. Change Password)
  let wasOpen = false;   // run only when the menu changes from closed to open
  new MutationObserver(() => {
    const isOpen = sidebar.classList.contains('open');
    if (!isOpen || wasOpen) { wasOpen = isOpen; return; }
    wasOpen = true;
    let i = 0;
    sidebar.querySelectorAll('.sidebar-link').forEach(a => { if (a.offsetParent) a.style.setProperty('--sb-i', Math.min(i++, 20)); });
    sidebar.classList.add('sb-drop');
    setTimeout(() => sidebar.classList.remove('sb-drop'), 1200);
  }).observe(sidebar, { attributes: true, attributeFilter: ['class'] });
});
