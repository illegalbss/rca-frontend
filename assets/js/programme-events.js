/* ============================================
   PROGRAMME OF EVENTS — programme-events.js
   Royal Crystal Academy
   ============================================
   Shows the special days from the term Programme of Events (tests,
   mid-term break, open day, sports, exams, closing…) from today on —
   GET /api/public/programme-events. Used on the homepage and on the
   staff and parent dashboards. The first few show; "See all" opens the rest.

   window.RCA_programmeEvents(element, { limit: 4, variant: 'home' | 'card' })
*/
(function () {
  const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const TYPE = {
    exam:    { label: 'Test / Exam', color: '#b45309', bg: '#fef3c7' },
    holiday: { label: 'Holiday',     color: '#047857', bg: '#d1fae5' },
    sports:  { label: 'Sports',      color: '#1d4ed8', bg: '#dbeafe' },
    special: { label: 'Special',     color: '#7c3aed', bg: '#ede9fe' },
    closing: { label: 'Closing',     color: '#b91c1c', bg: '#fee2e2' },
    meeting: { label: 'Meeting',     color: '#374151', bg: '#e5e7eb' },
    normal:  { label: 'Event',       color: '#6B0F1A', bg: '#f9e7e9' }
  };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const parts = iso => { const [y, m, d] = iso.split('-').map(Number); return { y, m: m - 1, d }; };
  function range(e) {
    const a = parts(e.start_date), b = parts(e.end_date);
    if (e.start_date === e.end_date) return `${a.d} ${MONTHS[a.m]}`;
    return a.m === b.m ? `${a.d}–${b.d} ${MONTHS[a.m]}` : `${a.d} ${MONTHS[a.m]} – ${b.d} ${MONTHS[b.m]}`;
  }

  function homeItem(e, today) {
    const a = parts(e.start_date), t = TYPE[e.type] || TYPE.normal;
    const now = e.start_date <= today && e.end_date >= today;
    return `<div class="event-item">
        <div class="event-date-badge"><span class="event-day">${a.d}</span><span class="event-month">${MONTHS[a.m].toUpperCase()}</span></div>
        <div class="event-info"><h4>${esc(e.title)}</h4><p>${esc(range(e))}${e.time ? ' · ' + esc(e.time) : ''}${now ? ' · <strong>Today</strong>' : ''}</p></div>
        <span class="event-tag">${t.label}</span>
      </div>`;
  }
  function cardItem(e, today) {
    const a = parts(e.start_date), t = TYPE[e.type] || TYPE.normal;
    const now = e.start_date <= today && e.end_date >= today;
    return `<div style="display:flex;gap:10px;align-items:center;padding:8px 0;border-top:1px solid #f3f4f6">
        <div style="background:${t.color};color:#fff;border-radius:8px;padding:5px 0;text-align:center;min-width:44px;flex:none">
          <div style="font-weight:700;font-size:0.95rem;line-height:1.1">${a.d}</div>
          <div style="font-size:0.6rem;text-transform:uppercase">${MONTHS[a.m]}</div>
        </div>
        <div style="min-width:0;flex:1">
          <div style="font-weight:600;font-size:0.86rem;color:#111827">${esc(e.title)}${now ? ' <span style="font-size:0.68rem;background:#dcfce7;color:#166534;border-radius:6px;padding:1px 6px;margin-left:4px">Today</span>' : ''}</div>
          <div style="font-size:0.74rem;color:#6b7280">${esc(range(e))}${e.time ? ' · ' + esc(e.time) : ''}</div>
        </div>
        <span style="font-size:0.66rem;font-weight:700;color:${t.color};background:${t.bg};border-radius:6px;padding:2px 7px;white-space:nowrap">${t.label}</span>
      </div>`;
  }

  window.RCA_programmeEvents = async function (el, opts) {
    if (!el) return;
    opts = opts || {};
    const limit = opts.limit || 4, home = opts.variant === 'home';
    const empty = msg => `<p style="${home ? 'color:rgba(255,255,255,0.6);text-align:center;padding:14px' : 'color:#9ca3af'};font-size:0.85rem;margin:0">${msg}</p>`;
    el.innerHTML = empty('Loading the programme…');
    let data;
    try {
      const apiUrl = window.RCA_CONFIG?.API_URL || '/api';
      const res = await fetch(`${apiUrl}/public/programme-events`);
      if (!res.ok) throw new Error('failed');
      data = await res.json();
    } catch (e) { el.innerHTML = empty('The programme of events could not be loaded right now.'); return; }
    const list = data.events || [], today = data.today || new Date().toISOString().slice(0, 10);
    if (!list.length) { el.innerHTML = empty('No upcoming programme events yet.'); return; }
    const item = home ? homeItem : cardItem;
    const first = list.slice(0, limit).map(e => item(e, today)).join('');
    const rest = list.slice(limit).map(e => item(e, today)).join('');
    const btnStyle = home
      ? 'background:transparent;border:1px solid rgba(255,255,255,0.5);color:#fff;border-radius:999px;padding:8px 18px;font-weight:600;cursor:pointer;font-size:0.85rem'
      : 'background:none;border:0;color:#6B0F1A;font-weight:700;cursor:pointer;font-size:0.8rem;padding:8px 0 0';
    el.innerHTML = first + (rest
      ? `<div class="rca-prog-rest" style="display:none">${rest}</div>
         <div style="text-align:${home ? 'center' : 'left'};margin-top:${home ? '14px' : '0'}"><button type="button" class="rca-prog-more" style="${btnStyle}">See all ${list.length} events ▾</button></div>`
      : '');
    const btn = el.querySelector('.rca-prog-more');
    if (btn) btn.addEventListener('click', () => {
      const r = el.querySelector('.rca-prog-rest'), open = r.style.display === 'none';
      r.style.display = open ? '' : 'none';
      btn.textContent = open ? 'Show less ▴' : `See all ${list.length} events ▾`;
    });
  };
})();
