/* ============================================
   DAILY ACCOUNT — daily-account.js
   Royal Crystal Academy
   ============================================
   Money in (payments recorded on the site) and money out (Expenses page)
   for each day or week, with the balance brought forward and carried
   forward, a chart, a printed account and a short text to send.
   ICT Admin and the accountant only (the server checks it too).
*/
document.addEventListener('DOMContentLoaded', () => {
  const user = window.CURRENT_USER;
  const roles = user ? (user.roles || [user.primary_role || user.role]) : [];
  if (!roles.some(r => r === 'ict_admin' || r === 'accountant')) return;

  const main = document.getElementById('daMain');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const naira = n => '₦' + Number(n || 0).toLocaleString('en-NG', { maximumFractionDigits: 2 });
  const signed = n => (n < 0 ? '−' : '') + naira(Math.abs(n));
  const iso = d => d.toISOString().slice(0, 10);
  const plus = (d, n) => iso(new Date(new Date(d + 'T00:00:00Z').getTime() + n * 864e5));
  const monday = d => plus(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7));
  const lagosToday = () => iso(new Date(Date.now() + 3600e3));
  const dd = (d, o) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', o || { day: 'numeric', month: 'short', year: 'numeric' });
  const longDay = d => dd(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const isPhone = () => window.matchMedia('(pointer: coarse)').matches;

  let data = null, todayData = null, by = 'day', loads = 0;

  main.innerHTML = `
    <p class="da-intro">Money that came <strong>in</strong> (payments recorded on the site) and went <strong>out</strong> (the Expenses page), day by day.
      The balance starts from zero on the first day the website has records. Only the ICT Administrator and the accountant can see this page.</p>
    <div class="da-card da-toolbar">
      <div class="form-group"><label for="daPeriod">Period</label>
        <select id="daPeriod" class="form-control">
          <option value="thisweek">This week</option><option value="lastweek">Last week</option>
          <option value="thismonth">This month</option><option value="lastmonth">Last month</option>
          <option value="last3">Last 3 months</option><option value="custom">Choose dates</option></select></div>
      <div class="form-group da-custom" hidden><label for="daFrom">From</label><input type="date" id="daFrom" class="form-control"></div>
      <div class="form-group da-custom" hidden><label for="daTo">To</label><input type="date" id="daTo" class="form-control"></div>
      <div class="da-switch" role="group" aria-label="Show by">
        <button type="button" data-by="day" aria-pressed="true">By day</button><button type="button" data-by="week" aria-pressed="false">By week</button></div>
      <div class="da-buttons">
        <button type="button" class="btn btn-outline" id="daPrintToday">🖨 Print today</button>
        <button type="button" class="btn btn-outline" id="daSend">📤 Send account</button>
        <button type="button" class="btn btn-primary" id="daPrint">🖨 Print account</button></div>
    </div>
    <div id="daWarn"></div>
    <div id="daCards" class="da-cards"></div>
    <div id="daBreak" class="da-break"></div>
    <div class="da-card"><h3 class="da-h">Money in and out</h3><div id="daChart" class="da-chart"></div></div>
    <div class="da-card"><h3 class="da-h" id="daListTitle">Day by day</h3><div id="daList"></div></div>`;
  const $ = id => document.getElementById(id);

  /* ---------- period ---------- */
  function range() {
    const t = lagosToday(), p = $('daPeriod').value;
    if (p === 'thisweek') return [monday(t), plus(monday(t), 6)];
    if (p === 'lastweek') return [plus(monday(t), -7), plus(monday(t), -1)];
    const m = t.slice(0, 8) + '01';
    if (p === 'thismonth') return [m, iso(new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7), 0)))];
    if (p === 'lastmonth') { const s = iso(new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 2, 1))); return [s, plus(m, -1)]; }
    if (p === 'last3') return [iso(new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 3, +t.slice(8, 10) + 1))), t];
    return [$('daFrom').value || plus(t, -6), $('daTo').value || t];
  }

  async function load() {
    const mine = ++loads, [from, to] = range(), t = lagosToday();
    $('daList').innerHTML = '<p class="da-muted">Loading…</p>';
    try {
      const q = (f, e) => window.RCA_API.call('/payments/income?' + new URLSearchParams({ from: f, to: e }));
      const [d, td] = await Promise.all([q(from, to), from <= t && t <= to ? null : q(t, t).catch(() => null)]);
      if (mine !== loads) return;
      data = d; todayData = td || d;
    } catch (err) {
      if (mine !== loads) return;
      data = null;
      $('daCards').innerHTML = $('daBreak').innerHTML = $('daChart').innerHTML = '';
      $('daList').innerHTML = `<p class="da-err">${esc(err.message)}</p>`;
      return;
    }
    render();
  }

  /* ---------- groups (days, or Monday–Sunday weeks), never in the future ---------- */
  function groups() {
    const past = data.days.filter(d => d.date <= data.today);
    if (by === 'day') return past.map(d => ({ ...d, start: d.date, end: d.date }));
    const w = {};
    past.forEach(d => {
      const k = monday(d.date);
      const g = w[k] = w[k] || { start: d.date, end: d.date, in: 0, count: 0, out: 0, out_count: 0, by_purpose: {} };
      g.start = g.start < d.date ? g.start : d.date; g.end = d.date;
      g.in += d.in; g.count += d.count; g.out += d.out; g.out_count += d.out_count;
      Object.entries(d.by_purpose).forEach(([k2, v]) => { g.by_purpose[k2] = (g.by_purpose[k2] || 0) + v; });
    });
    return Object.values(w);
  }
  const groupName = g => by === 'day' ? dd(g.start, { weekday: 'short', day: 'numeric', month: 'short' }) : `${dd(g.start, { day: 'numeric', month: 'short' })} – ${dd(g.end, { day: 'numeric', month: 'short' })}`;

  /* ---------- show ---------- */
  function box(title, obj, cls) {
    const list = Object.entries(obj).sort((a, b) => b[1] - a[1]), sum = list.reduce((s, [, v]) => s + v, 0);
    return `<div class="da-card da-mini"><h4>${title}</h4>${list.length ? list.map(([k, v]) => `
      <div class="da-mini-row"><span>${esc(k)}</span><strong>${naira(v)}</strong></div>
      <div class="da-bar ${cls}" style="--w:${sum ? Math.max(2, v / sum * 100) : 0}%"></div>`).join('') : '<p class="da-muted">Nothing.</p>'}</div>`;
  }

  function render() {
    const T = data.totals, td = (todayData.days || []).find(d => d.date === data.today) || { in: 0, out: 0, count: 0, out_count: 0 };
    $('daWarn').innerHTML = data.spending_on ? '' : '<p class="da-card da-warn">Money out is not counted yet: the Expenses page has not been switched on in the database.</p>';
    $('daCards').innerHTML = `
      <div class="da-stat in"><span>Money in</span><b>${naira(T.in)}</b><small>${plural(T.count, 'payment')}</small></div>
      <div class="da-stat out"><span>Money out</span><b>${naira(T.out)}</b><small>${plural(T.out_count, 'expense')}</small></div>
      <div class="da-stat left"><span>Left over</span><b class="${T.in - T.out < 0 ? 'neg' : ''}">${signed(T.in - T.out)}</b><small>Brought forward ${signed(data.opening)} · carried forward ${signed(data.closing)}</small></div>
      <div class="da-stat today"><span>Today</span><b>+${naira(td.in)}</b><small>−${naira(td.out)} spent · ${plural(td.count, 'payment')}</small></div>`;
    $('daBreak').innerHTML = box('Money in by purpose', T.by_purpose, 'in') + box('Money in by method', T.by_method, 'in') + box('Money out by type', T.out_by_type, 'out');
    chart();
    list();
  }

  /* ---------- chart: blue in, orange out, side by side ---------- */
  function chart() {
    const g = groups(), box = $('daChart');
    if (!g.length) { box.innerHTML = '<p class="da-muted">Nothing to show yet.</p>'; return; }
    const max = Math.max(...g.map(x => Math.max(x.in, x.out)), 1);
    const step = (() => { const raw = max / 4, p = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= raw); })();
    const top = step * Math.ceil(max / step), W = Math.max(320, Math.round(box.clientWidth || 0), g.length * 34), H = 200, L = 52, B = 22;
    const cw = (W - L) / g.length, bw = Math.max(3, Math.min(22, (cw - 8) / 2));
    const y = v => H - B - (v / top) * (H - B - 8);
    const short = v => v >= 1e6 ? '₦' + +(v / 1e6).toFixed(1) + 'm' : v >= 1e3 ? '₦' + +(v / 1e3).toFixed(0) + 'k' : '₦' + v;
    const bar = (x, v, c) => v > 0 ? `<rect x="${x}" y="${y(v)}" width="${bw}" height="${H - B - y(v)}" rx="${Math.min(3, bw / 2)}" fill="${c}"/>` : '';
    const every = Math.ceil(g.length / 12);
    box.innerHTML = `<div class="da-legend"><span><i style="background:#2563eb"></i>Money in</span><span><i style="background:#e8730c"></i>Money out</span></div>
      <div class="da-chart-scroll"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Money in and out, ${by === 'day' ? 'each day' : 'each week'}">
        ${Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map(v => `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#eef0f3"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="10" fill="#6b7280">${short(v)}</text>`).join('')}
        ${g.map((x, i) => { const cx = L + i * cw + cw / 2; return `${bar(cx - bw - 1, x.in, '#2563eb')}${bar(cx + 1, x.out, '#e8730c')}
          ${i % every === 0 ? `<text x="${cx}" y="${H - 6}" text-anchor="middle" font-size="10" fill="#6b7280">${esc(by === 'day' ? dd(x.start, { day: 'numeric', month: 'short' }) : dd(x.start, { day: 'numeric', month: 'short' }))}</text>` : ''}
          <rect x="${L + i * cw}" y="0" width="${cw}" height="${H - B}" fill="transparent" data-i="${i}" class="da-hit"/>`; }).join('')}
      </svg></div><div class="da-tip" hidden></div>`;
    const tip = box.querySelector('.da-tip');
    box.querySelectorAll('.da-hit').forEach(r => {
      const show = e => {
        const x = g[r.dataset.i];
        tip.innerHTML = `<strong>${esc(groupName(x))}</strong><div><i style="background:#2563eb"></i>In ${naira(x.in)}</div><div><i style="background:#e8730c"></i>Out ${naira(x.out)}</div>`;
        tip.hidden = false;
        const b = box.getBoundingClientRect(), p = e.touches ? e.touches[0] : e;
        tip.style.left = Math.min(b.width - 150, Math.max(0, p.clientX - b.left + 12)) + 'px';
        tip.style.top = Math.max(0, p.clientY - b.top - 60) + 'px';
      };
      r.addEventListener('mousemove', show); r.addEventListener('touchstart', show, { passive: true });
      r.addEventListener('mouseleave', () => { tip.hidden = true; });
      r.addEventListener('click', () => openGroup(g[r.dataset.i]));
    });
  }

  /* ---------- table (cards on phones), newest first ---------- */
  function list() {
    const g = groups().slice().reverse();
    const purposes = Object.keys(data.totals.by_purpose).sort((a, b) => data.totals.by_purpose[b] - data.totals.by_purpose[a]);
    $('daListTitle').textContent = by === 'day' ? 'Day by day' : 'Week by week (Monday – Sunday)';
    if (!g.length) { $('daList').innerHTML = '<p class="da-muted">These days have not come yet.</p>'; return; }
    const cell = v => v ? naira(v) : '<span class="da-dash">—</span>';
    $('daList').innerHTML = `
      <div class="da-table-wrap"><table class="da-table"><thead><tr><th>${by === 'day' ? 'Day' : 'Week'}</th>${purposes.map(p => `<th class="r">${esc(p)}</th>`).join('')}<th class="r">Money in</th><th class="r">Money out</th><th class="r">Left</th></tr></thead>
        <tbody>${g.map((x, i) => `<tr data-i="${i}" class="${x.in || x.out ? '' : 'empty'}${x.start === data.today ? ' today' : ''}" tabindex="0">
          <td>${esc(groupName(x))}${x.start === data.today ? ' <span class="da-tag">today</span>' : ''}</td>${purposes.map(p => `<td class="r">${cell(x.by_purpose[p])}</td>`).join('')}
          <td class="r in">${cell(x.in)}</td><td class="r out">${cell(x.out)}</td><td class="r">${x.in || x.out ? signed(x.in - x.out) : '<span class="da-dash">—</span>'}</td></tr>`).join('')}</tbody></table></div>
      <div class="da-cardlist">${g.map((x, i) => x.in || x.out ? `<button type="button" class="da-row" data-i="${i}">
          <span class="da-row-top"><strong>${esc(groupName(x))}</strong>${x.start === data.today ? '<span class="da-tag">today</span>' : ''}<span class="da-row-left ${x.in - x.out < 0 ? 'neg' : ''}">${signed(x.in - x.out)}</span></span>
          <span class="da-row-sub"><span class="in">+${naira(x.in)}</span><span class="out">−${naira(x.out)}</span><span>${plural(x.count, 'payment')} · ${plural(x.out_count, 'expense')}</span></span></button>`
        : `<div class="da-row-empty">${esc(groupName(x))} · nothing</div>`).join('')}</div>`;
    $('daList').querySelectorAll('[data-i]').forEach(el => {
      const open = () => openGroup(g[el.dataset.i]);
      el.addEventListener('click', open);
      if (el.tagName === 'TR') el.addEventListener('keydown', e => { if (e.key === 'Enter') open(); });
    });
  }

  /* ---------- one day / week in detail ---------- */
  function slice(start, end) {
    const days = data.days.filter(d => d.date >= start && d.date <= end);
    const before = data.days.filter(d => d.date < start).reduce((s, d) => s + d.in - d.out, 0);
    const opening = Math.round((data.opening + before) * 100) / 100;
    const inn = days.reduce((s, d) => s + d.in, 0), out = days.reduce((s, d) => s + d.out, 0);
    return { from: start, to: end, opening, closing: Math.round((opening + inn - out) * 100) / 100, days,
             payments: data.payments.filter(p => p.date >= start && p.date <= end), expenses: data.expenses.filter(e => e.date >= start && e.date <= end) };
  }

  function openGroup(g) {
    const s = slice(g.start, g.end), name = g.start === g.end ? longDay(g.start) : `${dd(g.start)} – ${dd(g.end)}`;
    const inn = s.payments.reduce((t, p) => t + p.amount, 0), out = s.expenses.reduce((t, e) => t + e.amount, 0);
    const m = document.createElement('div');
    m.className = 'da-modal';
    m.innerHTML = `<div class="da-box" role="dialog" aria-modal="true" aria-label="${esc(name)}">
      <h3>${esc(name)}</h3>
      <p class="da-muted">Brought forward ${signed(s.opening)} · in ${naira(inn)} · out ${naira(out)} · carried forward <strong>${signed(s.closing)}</strong></p>
      <h4>Money received (${s.payments.length})</h4>
      ${s.payments.length ? `<div class="da-items">${s.payments.map(p => `<div class="da-item"><div><strong>${esc(p.full_name || p.admission_no)}</strong> <span class="da-muted">${esc(p.class_name)} · ${esc(p.admission_no)}</span>
        <div class="da-muted">${g.start !== g.end ? esc(dd(p.date, { day: 'numeric', month: 'short' })) + ' · ' : ''}${esc(p.purpose)} · ${esc(p.method)}${p.reference ? ' · ' + esc(p.reference) : ''}${p.recorded_by ? ' · by ' + esc(p.recorded_by) : ''}</div></div><b class="in">${naira(p.amount)}</b></div>`).join('')}</div>` : '<p class="da-muted">No money received.</p>'}
      <h4>Money spent (${s.expenses.length})</h4>
      ${s.expenses.length ? `<div class="da-items">${s.expenses.map(e => `<div class="da-item"><div><strong>${esc(e.type)}</strong> <span class="da-muted">${esc(e.details)}</span>
        <div class="da-muted">${g.start !== g.end ? esc(dd(e.date, { day: 'numeric', month: 'short' })) + ' · ' : ''}${e.paid_to ? 'to ' + esc(e.paid_to) + ' · ' : ''}${esc(e.account)}${e.recorded_by ? ' · by ' + esc(e.recorded_by) : ''}</div></div><b class="out">${naira(e.amount)}</b></div>`).join('')}</div>` : '<p class="da-muted">No money spent.</p>'}
      <div class="da-foot"><button type="button" class="btn btn-outline" data-close>Close</button><button type="button" class="btn btn-outline" data-send>📤 Send</button>
        <button type="button" class="btn btn-primary" data-print>🖨 Print this ${g.start === g.end ? "day's" : "week's"} account</button></div></div>`;
    const key = e => { if (e.key === 'Escape') close(); };
    const close = () => { m.remove(); document.removeEventListener('keydown', key); };
    document.addEventListener('keydown', key);
    m.addEventListener('click', e => { if (e.target === m) close(); });
    m.querySelector('[data-close]').onclick = close;
    m.querySelector('[data-print]').onclick = () => printAccount(s);
    m.querySelector('[data-send]').onclick = () => send(s);
    document.body.appendChild(m);
    m.querySelector('[data-print]').focus();
  }

  /* ---------- print and send ---------- */
  async function printAccount(s) {
    const win = window.RCA_PRINT.prepare();     // opened straight from the click, so it isn't blocked
    if (!win) return;
    const seal = await (window.RCA_reportSeal ? window.RCA_reportSeal() : Promise.resolve({}));
    window.RCA_PRINT.account({ ...s, preparedBy: user.full_name || '', seal, win });
  }

  function titleOf(s) {
    if (s.from === s.to) return 'Daily Account';
    return s.from === monday(s.from) && s.to === plus(s.from, 6) ? 'Weekly Account' : 'Account Statement';
  }

  async function send(s) {
    const inn = s.payments.reduce((t, p) => t + p.amount, 0), out = s.expenses.reduce((t, e) => t + e.amount, 0);
    const group = (list, k) => list.reduce((o, x) => { o[x[k]] = (o[x[k]] || 0) + x.amount; return o; }, {});
    const lines = [
      'ROYAL CRYSTAL ACADEMY',
      `${titleOf(s)}: ${s.from === s.to ? longDay(s.from) : dd(s.from) + ' – ' + dd(s.to)}`,
      '',
      `Brought forward: ${signed(s.opening)}`,
      `Money in: ${naira(inn)} (${plural(s.payments.length, 'payment')})`,
      ...Object.entries(group(s.payments, 'purpose')).map(([k, v]) => `  • ${k}: ${naira(v)}`),
      ...Object.entries(group(s.payments, 'method')).map(([k, v]) => `  • ${k}: ${naira(v)}`),
      `Money out: ${naira(out)} (${plural(s.expenses.length, 'expense')})`,
      ...s.expenses.map(e => `  • ${e.type}: ${e.details}${e.paid_to ? ' (' + e.paid_to + ')' : ''} – ${naira(e.amount)}`),
      `Balance carried forward: ${signed(s.closing)}`,
      '',
      `Prepared by: ${user.full_name || ''}`
    ];
    const text = lines.join('\n');
    if (isPhone() && navigator.share) {
      try { await navigator.share({ title: titleOf(s), text }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(text); alert('The account has been copied. Paste it into WhatsApp, a text message or an email.'); }
    catch (e) { prompt('Copy this account:', text); }
  }

  const whole = () => slice(data.from, data.to < data.today ? data.to : data.today < data.from ? data.to : data.today);
  $('daPrint').onclick = () => { if (data) printAccount(whole()); };
  $('daSend').onclick = () => { if (data) send(whole()); };
  $('daPrintToday').onclick = async () => {
    const t = lagosToday();
    if (data && data.days.some(d => d.date === t)) return printAccount(slice(t, t));
    const win = window.RCA_PRINT.prepare();
    if (!win) return;
    try {
      const d = await window.RCA_API.call('/payments/income?' + new URLSearchParams({ from: t, to: t }));
      const seal = await (window.RCA_reportSeal ? window.RCA_reportSeal() : Promise.resolve({}));
      window.RCA_PRINT.account({ from: t, to: t, opening: d.opening, closing: d.closing, days: d.days, payments: d.payments, expenses: d.expenses, preparedBy: user.full_name || '', seal, win });
    } catch (err) { win.close(); alert(err.message); }
  };

  $('daPeriod').onchange = () => {
    const custom = $('daPeriod').value === 'custom';
    document.querySelectorAll('.da-custom').forEach(el => { el.hidden = !custom; });
    if (custom && !$('daFrom').value) { const [f, t] = [data ? data.from : plus(lagosToday(), -6), data ? data.to : lagosToday()]; $('daFrom').value = f; $('daTo').value = t; }
    load();
  };
  ['daFrom', 'daTo'].forEach(id => { $(id).onchange = load; });
  document.querySelectorAll('.da-switch button').forEach(b => {
    b.onclick = () => {
      by = b.dataset.by;
      document.querySelectorAll('.da-switch button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      if (data) { chart(); list(); }
    };
  });
  let lastW = 0, rt;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { const w = $('daChart').clientWidth; if (data && Math.abs(w - lastW) > 40) { lastW = w; chart(); } }, 200); });
  load();
});
