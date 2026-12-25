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
  /* ---- Printout: school letterhead, what was chosen, then each day as a table.
     Built in a hidden frame so the page's own look never spoils the paper.
     Every piece of saved text goes through esc(). ---- */
  const LOGO_URL = new URL('../assets/images/logo.png', location.href).href;
  const PRINT_SCHOOL = {
    name: 'Royal Crystal Academy',
    tagline: 'Nursery & Primary School',
    address: '20/22 Amaigbo Lane, Uwani, Enugu State',
    phones: '08036721390 / 09080061094',
    website: 'www.royalcrystalacademy.com.ng'
  };
  const RANGE_LABELS = { today: 'Today', week: 'Last 7 days', all: 'Everything' };
  const longDay = day => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); };

  function printHtml(logs) {
    const timeOf = ts => { const d = new Date(ts); return isNaN(d) ? '' : d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' }); };
    const days = logs.map(l => dayOf(l.created_at)).filter(Boolean).sort();
    const period = range === 'today' ? longDay(todayStr())
      : range === 'week' ? `${longDay(daysAgo(6))} – ${longDay(todayStr())}`
      : days.length ? `${longDay(days[0])} – ${longDay(days[days.length - 1])}` : '—';
    const filters = [];
    if (categoryEl.value && categoryEl.value !== 'all') filters.push('Area: ' + nice(categoryEl.value));
    if (roleFilterEl.value && roleFilterEl.value !== 'all') filters.push('Role: ' + (ROLE_LABELS[roleFilterEl.value] || roleFilterEl.value));
    if ((searchEl.value || '').trim()) filters.push('Search: “' + searchEl.value.trim() + '”');
    const people = new Set(logs.map(l => l.user_id || l.user_name).filter(Boolean)).size;
    const failed = logs.filter(l => l.action === 'login_failed' || l.action === 'login_blocked').length;
    const printedBy = (user && (user.full_name || user.name)) || '';
    const printedAt = new Date().toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' });

    const groups = [];
    logs.forEach(l => {
      const d = dayOf(l.created_at) || 'unknown';
      const g = groups[groups.length - 1];
      if (g && g.day === d) g.items.push(l); else groups.push({ day: d, items: [l] });
    });
    const body = groups.map(g => `
      <section class="day">
        <div class="day-head"><span>${esc(g.day === 'unknown' ? 'Date not known' : new Date(g.day + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</span><em>${g.items.length} event${g.items.length !== 1 ? 's' : ''}</em></div>
        <table>
          <thead><tr><th class="t">Time</th><th class="a">What</th><th class="c">Area</th><th>Details</th><th class="w">Done by</th></tr></thead>
          <tbody>${g.items.map(l => {
            const a = ACTIONS[l.action] || ['•', l.action ? nice(l.action) : 'Activity', 'grey'];
            return `<tr class="${a[2]}"><td class="t">${esc(timeOf(l.created_at))}</td><td class="a"><span class="tag">${esc(a[1])}</span></td><td class="c">${esc(nice(l.category))}</td><td class="d">${esc(l.target || '—')}</td><td class="w"><b>${esc(l.user_name || 'System')}</b><small>${esc(ROLE_LABELS[l.role] || l.role || '')}</small></td></tr>`;
          }).join('')}</tbody>
        </table>
      </section>`).join('') || '<p class="none">No activity for this choice.</p>';

    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Activity Log — ${esc(PRINT_SCHOOL.name)}</title>
<style>
  @page { size: A4 portrait; margin: 12mm 11mm 14mm;
    @bottom-left { content: "Royal Crystal Academy · Activity Log · Confidential"; font: 8px Arial, sans-serif; color: #888; }
    @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 8px Arial, sans-serif; color: #888; } }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; font: 11px/1.4 Arial, Helvetica, sans-serif; color: #1f2937; }
  .head { display: flex; align-items: center; gap: 12px; padding-bottom: 8px; border-bottom: 3px solid #6B0F1A; }
  .head img { width: 58px; height: 58px; object-fit: contain; }
  .head .nm { font: 700 19px Georgia, 'Times New Roman', serif; color: #6B0F1A; text-transform: uppercase; letter-spacing: .03em; }
  .head .sub { font-size: 10px; color: #444; }
  .gold { height: 3px; background: #E8B02A; margin: 2px 0 12px; }
  .title { display: flex; justify-content: space-between; align-items: flex-end; gap: 10px; margin-bottom: 10px; }
  .title h1 { margin: 0; font-size: 17px; color: #111; letter-spacing: .02em; }
  .title .meta { text-align: right; font-size: 9.5px; color: #555; }
  .strip { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 8px; }
  .box { border: 1px solid #e5d3b0; border-left: 4px solid #E8B02A; background: #fffaf0; border-radius: 6px; padding: 6px 8px; }
  .box span { display: block; font-size: 8.5px; text-transform: uppercase; letter-spacing: .05em; color: #6b7280; font-weight: 700; }
  .box b { font-size: 12.5px; color: #111; }
  .box.red { border-left-color: #b91c1c; background: #fef2f2; border-color: #fecaca; }
  .filters { font-size: 9.5px; color: #555; margin: 0 0 10px; }
  .day { margin-top: 12px; }
  .day-head { display: flex; justify-content: space-between; align-items: center; background: #6B0F1A; color: #fff; padding: 5px 9px; border-radius: 5px 5px 0 0; font-weight: 700; font-size: 11px; break-after: avoid; page-break-after: avoid; }
  .day-head em { font-style: normal; font-weight: 600; font-size: 9.5px; background: rgba(255,255,255,.18); padding: 1px 8px; border-radius: 10px; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  thead { display: table-header-group; }
  th { text-align: left; font-size: 8.5px; text-transform: uppercase; letter-spacing: .04em; color: #6b7280; background: #f8f4ec; padding: 4px 6px; border-bottom: 1px solid #e5d3b0; }
  td { padding: 5px 6px; border-bottom: 1px solid #eee; vertical-align: top; overflow-wrap: anywhere; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  tbody tr:nth-child(even) td { background: #fcfcfd; }
  .t { width: 44px; white-space: nowrap; color: #374151; font-weight: 700; }
  .a { width: 104px; } .c { width: 92px; color: #4b5563; } .w { width: 128px; }
  .w b { display: block; } .w small { color: #6b7280; font-size: 9px; }
  .tag { display: inline-block; white-space: nowrap; font-size: 9px; font-weight: 700; padding: 1px 7px; border-radius: 10px; border: 1px solid; }
  .blue .tag { color: #1d4ed8; background: #eff6ff; border-color: #bfdbfe; }
  .green .tag { color: #166534; background: #f0fdf4; border-color: #bbf7d0; }
  .amber .tag { color: #92400e; background: #fffbeb; border-color: #fde68a; }
  .red .tag { color: #b91c1c; background: #fef2f2; border-color: #fecaca; }
  .purple .tag { color: #6d28d9; background: #f5f3ff; border-color: #ddd6fe; }
  .teal .tag { color: #0f766e; background: #f0fdfa; border-color: #99f6e4; }
  .grey .tag { color: #4b5563; background: #f3f4f6; border-color: #e5e7eb; }
  .none { text-align: center; color: #6b7280; padding: 30px 0; }
  .sign { display: flex; justify-content: space-between; gap: 30px; margin-top: 28px; break-inside: avoid; }
  .sign div { flex: 1; border-top: 1px solid #555; padding-top: 4px; font-size: 9.5px; color: #555; }
</style></head><body>
  <div class="head">
    <img src="${LOGO_URL}" alt="">
    <div><div class="nm">${esc(PRINT_SCHOOL.name)}</div>
    <div class="sub">${esc(PRINT_SCHOOL.tagline)} · ${esc(PRINT_SCHOOL.address)}<br>Tel: ${esc(PRINT_SCHOOL.phones)} · ${esc(PRINT_SCHOOL.website)}</div></div>
  </div>
  <div class="gold"></div>
  <div class="title">
    <h1>Staff Activity Log</h1>
    <div class="meta">Printed ${esc(printedAt)}${printedBy ? '<br>by ' + esc(printedBy) : ''}</div>
  </div>
  <div class="strip">
    <div class="box"><span>Period</span><b>${esc(RANGE_LABELS[range] || '')}</b><div style="font-size:9px;color:#555">${esc(period)}</div></div>
    <div class="box"><span>Events</span><b>${logs.length}</b></div>
    <div class="box"><span>People</span><b>${people}</b></div>
    <div class="box${failed ? ' red' : ''}"><span>Wrong passwords</span><b>${failed}</b></div>
  </div>
  ${filters.length ? `<p class="filters">Showing only — ${filters.map(esc).join(' · ')}</p>` : ''}
  ${body}
  <div class="sign"><div>Checked by (name &amp; signature)</div><div>Date</div></div>
</body></html>`;
  }

  async function printLog() {
    const btn = $('logPrint');
    btn.disabled = true;
    try {
      document.getElementById('logPrintFrame')?.remove();
      const frame = document.createElement('iframe');
      frame.id = 'logPrintFrame';
      frame.setAttribute('aria-hidden', 'true');
      frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
      document.body.appendChild(frame);
      const doc = frame.contentDocument;
      doc.open(); doc.write(printHtml(getFiltered())); doc.close();
      await Promise.all([...doc.images].map(img => img.complete ? null : new Promise(r => { img.onload = img.onerror = r; setTimeout(r, 4000); })));
      frame.dataset.ready = '1';
      frame.contentWindow.focus();
      frame.contentWindow.print();
    } finally {
      btn.disabled = false;
    }
  }
  $('logPrint').addEventListener('click', printLog);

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
