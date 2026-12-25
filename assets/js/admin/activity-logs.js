/* ============================================
   ACTIVITY LOGS — activity-logs.js
   Royal Crystal Academy
   ============================================
   Who did what, and when (GET /api/activity-logs — ICT Admin only on the
   server). Shown as a timeline grouped by day: Today, Yesterday, then each
   date. Quick buttons for Today / Last 7 days / Everything, search, type
   and role filters, 60 entries at a time with "Show more".
   Every piece of text from the database is shown as plain text.
*/

document.addEventListener('DOMContentLoaded', async () => {

  /* Access restricted to ICT Admin (the server checks this too) */
  const user = window.CURRENT_USER;
  const role = user ? (user.primary_role || user.role) : sessionStorage.getItem('rca_demo_role');
  if (!['ict_admin', 'proprietor'].includes(role)) {
    document.querySelector('.admin-main').innerHTML = `
      <div style="text-align:center;padding:80px 24px;color:#6b7280">
        <div style="font-size:3rem;margin-bottom:16px">🔒</div>
        <h3 style="color:#374151;margin-bottom:8px">Access Restricted</h3>
        <p>Activity logs are visible to ICT Administrators only.</p>
      </div>`;
    return;
  }

  const $ = id => document.getElementById(id);
  const searchEl = $('logSearch'), categoryEl = $('logCategory'), roleFilterEl = $('logRoleFilter');
  const listEl = $('logList'), totalPill = $('logTotal'), statsEl = $('logStats'), moreBtn = $('logMore');
  const rangeBox = $('logRange');

  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let allLogs = [];
  let range = 'week';
  let shown = 60;
  let loadError = '';

  async function fetchLogs() {
    try {
      allLogs = (await window.RCA_API.getActivityLogs({ limit: 500 })) || [];
      loadError = '';
    } catch (e) {
      loadError = e.message || 'Could not load the activity log.';
    }
  }

  // What happened → icon and colour.
  const ACTIONS = {
    login:         ['🔑', 'Logged in',      'blue'],
    logout:        ['🚪', 'Logged out',     'grey'],
    login_failed:  ['⛔', 'Wrong password', 'red'],
    login_blocked: ['🛑', 'Login blocked',  'red'],
    create:        ['➕', 'Added',          'green'],
    update:        ['✏️', 'Changed',        'amber'],
    delete:        ['🗑️', 'Removed',        'red'],
    approve:       ['✅', 'Approved',       'green'],
    publish:       ['📣', 'Published',      'purple'],
    payment:       ['💳', 'Payment',        'teal'],
    promote:       ['⬆️', 'Promoted',       'green'],
    repeat:        ['🔁', 'Repeat class',   'purple'],
    password_help: ['🔐', 'Password help',  'amber'],
    parent:        ['👪', 'Parent',         'teal'],
    system:        ['⚙️', 'System',         'grey']
  };
  // Which part of the website.
  const CATEGORIES = {
    login: 'Logins', users: 'Staff accounts', students: 'Pupils', admissions: 'Admissions',
    scores: 'Score entry', approvals: 'Result approvals', results: 'Results', review: 'Class review',
    payments: 'Payments', expenses: 'Expenses', settings: 'Settings', calendar: 'School calendar',
    events: 'Events', announcements: 'Announcements', school_programme: 'School programme',
    attendance: 'Attendance', discipline: 'Discipline', parent: 'Parents', activation: 'Parent accounts',
    system: 'System'
  };
  const ROLE_LABELS = {
    proprietor: 'School Proprietor', ict_admin: 'ICT Administrator', head_teacher: 'Head Teacher',
    class_teacher: 'Form Teacher', subject_teacher: 'Subject Teacher', accountant: 'Accountant', parent: 'Parent'
  };
  const nice = k => CATEGORIES[k] || (k ? String(k).replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()) : 'Other');

  // Lagos day for a timestamp, as YYYY-MM-DD.
  const dayOf = ts => {
    const d = new Date(ts);
    if (isNaN(d)) return '';
    return d.toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' });
  };
  const todayStr = () => dayOf(Date.now());
  const daysAgo = n => dayOf(Date.now() - n * 864e5);

  function dayLabel(day) {
    if (day === todayStr()) return 'Today';
    if (day === daysAgo(1)) return 'Yesterday';
    const [y, m, d] = day.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }

  function fillCategoryOptions() {
    const cur = categoryEl.value;
    const cats = [...new Set(allLogs.map(l => l.category).filter(Boolean))].sort((a, b) => nice(a).localeCompare(nice(b)));
    categoryEl.innerHTML = '<option value="all">Everything</option>' +
      cats.map(c => `<option value="${esc(c)}">${esc(nice(c))}</option>`).join('');
    if ([...categoryEl.options].some(o => o.value === cur)) categoryEl.value = cur;
  }

  function getFiltered() {
    const search = (searchEl.value || '').trim().toLowerCase();
    const category = categoryEl.value || 'all';
    const roleF = roleFilterEl.value || 'all';
    const from = range === 'today' ? todayStr() : range === 'week' ? daysAgo(6) : '';
    return allLogs.filter(log => {
      if (category !== 'all' && log.category !== category) return false;
      if (roleF !== 'all' && log.role !== roleF) return false;
      if (from && dayOf(log.created_at) < from) return false;
      if (search) {
        const a = ACTIONS[log.action];
        const hay = `${log.user_name} ${log.target} ${log.action} ${a ? a[1] : ''} ${nice(log.category)} ${ROLE_LABELS[log.role] || ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });
  }

  function renderStats() {
    const t = todayStr(), w = daysAgo(6);
    const today = allLogs.filter(l => dayOf(l.created_at) === t);
    const week = allLogs.filter(l => dayOf(l.created_at) >= w);
    const staffToday = new Set(today.map(l => l.user_id || l.user_name).filter(Boolean)).size;
    const failed = week.filter(l => l.action === 'login_failed' || l.action === 'login_blocked').length;
    const tile = (icon, cls, num, label) => `<div class="lg-stat ${cls}"><span class="lg-stat-ico">${icon}</span><div><div class="lg-stat-num">${num}</div><div class="lg-stat-label">${label}</div></div></div>`;
    statsEl.innerHTML =
      tile('📅', 'blue', today.length, 'Things done today') +
      tile('👥', 'green', staffToday, 'People active today') +
      tile('🗓️', 'purple', week.length, 'In the last 7 days') +
      tile('⛔', failed ? 'red' : 'grey', failed, 'Wrong passwords (7 days)');
  }

  function entry(log) {
    const a = ACTIONS[log.action] || ['•', log.action ? nice(log.action) : 'Activity', 'grey'];
    const ts = new Date(log.created_at);
    const time = isNaN(ts) ? '' : ts.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' });
    const name = log.user_name || 'System';
    const initials = name.split(/\s+/).map(p => p[0] || '').join('').substring(0, 2).toUpperCase();
    return `<li class="lg-item lg-${a[2]}">
      <div class="lg-time">${esc(time)}</div>
      <div class="lg-dot" aria-hidden="true">${a[0]}</div>
      <div class="lg-card">
        <div class="lg-top">
          <span class="lg-badge">${esc(a[1])}</span>
          <span class="lg-cat">${esc(nice(log.category))}</span>
        </div>
        <div class="lg-what">${esc(log.target || '—')}</div>
        <div class="lg-who"><span class="lg-av">${esc(initials)}</span><b>${esc(name)}</b><span>${esc(ROLE_LABELS[log.role] || log.role || '')}</span></div>
      </div>
    </li>`;
  }

  function render() {
    rangeBox.querySelectorAll('[data-range]').forEach(b => b.classList.toggle('on', b.dataset.range === range));
    if (loadError && !allLogs.length) {
      totalPill.textContent = '—';
      listEl.innerHTML = `<div class="lg-empty"><div>⚠️</div><p>${esc(loadError)}</p></div>`;
      moreBtn.hidden = true;
      return;
    }
    const logs = getFiltered();
    totalPill.textContent = `${logs.length} event${logs.length !== 1 ? 's' : ''}`;
    if (!logs.length) {
      listEl.innerHTML = `<div class="lg-empty"><div>📋</div><p>${allLogs.length
        ? 'Nothing matches. Try “Everything” or clear the search.'
        : 'No activity yet. Events appear here as staff log in and work.'}</p></div>`;
      moreBtn.hidden = true;
      return;
    }
    const part = logs.slice(0, shown);
    const groups = [];
    part.forEach(l => {
      const d = dayOf(l.created_at) || 'unknown';
      const g = groups[groups.length - 1];
      if (g && g.day === d) g.items.push(l); else groups.push({ day: d, items: [l] });
    });
    listEl.innerHTML = groups.map(g => `
      <section class="lg-day">
        <h3 class="lg-day-head"><span>${esc(g.day === 'unknown' ? 'Date not known' : dayLabel(g.day))}</span><em>${g.items.length}</em></h3>
        <ul class="lg-list">${g.items.map(entry).join('')}</ul>
      </section>`).join('');
    moreBtn.hidden = logs.length <= shown;
    moreBtn.textContent = `Show more (${logs.length - shown} left)`;
  }

  const rerender = () => { shown = 60; render(); };
  searchEl.addEventListener('input', rerender);
  categoryEl.addEventListener('change', rerender);
  roleFilterEl.addEventListener('change', rerender);
  rangeBox.addEventListener('click', e => {
    const b = e.target.closest('[data-range]'); if (!b) return;
    range = b.dataset.range; rerender();
  });
  moreBtn.addEventListener('click', () => { shown += 60; render(); });
  $('logPrint').addEventListener('click', () => { const keep = shown; shown = 100000; render(); window.print(); shown = keep; render(); });

  /* Refresh every 30 seconds to pick up new entries */
  setInterval(async () => {
    if (document.hidden) return;
    await fetchLogs(); fillCategoryOptions(); renderStats(); render();
  }, 30000);

  await fetchLogs();
  fillCategoryOptions();
  renderStats();
  render();
});
