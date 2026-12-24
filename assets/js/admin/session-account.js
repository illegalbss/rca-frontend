/* ============================================
   SESSION ACCOUNT — session-account.js
   Royal Crystal Academy
   ============================================
   The whole year of one session (pick any session, old or current):
   money in and out term by term and month by month, with what was
   brought forward from earlier sessions and carried forward, the
   breakdowns, and a printed session account.
   ICT Admin and the accountant only (the server checks it too).
*/
document.addEventListener('DOMContentLoaded', () => {
  const user = window.CURRENT_USER;
  const roles = user ? (user.roles || [user.primary_role || user.role]) : [];
  if (!roles.some(r => r === 'ict_admin' || r === 'accountant')) return;

  const main = document.getElementById('saMain');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const naira = n => '₦' + Number(n || 0).toLocaleString('en-NG', { maximumFractionDigits: 2 });
  const signed = n => (n < 0 ? '−' : '') + naira(Math.abs(n));
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const TERMS = [['term1', 'First Term'], ['term2', 'Second Term'], ['term3', 'Third Term']];
  const monthName = m => new Date(m + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const monthShort = m => new Date(m + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'short' });
  const $ = id => document.getElementById(id);
  let data = null, loads = 0;

  main.innerHTML = `
    <p class="da-intro">The whole year of a session: money that came <strong>in</strong> (payments recorded on the site) and went
      <strong>out</strong> (the Expenses page), term by term and month by month. Pick any session to go back to it.
      For day-by-day figures, use the <a href="daily-account.html">Daily Account</a>.</p>
    <div class="da-card da-toolbar">
      <div class="form-group"><label for="saSession">Session</label><select id="saSession" class="form-control"><option>Loading…</option></select></div>
      <div class="da-buttons"><button type="button" class="btn btn-primary" id="saPrint">🖨 Print session account</button></div>
    </div>
    <div id="saBody"><p class="da-muted">Loading…</p></div>`;

  async function load(session) {
    const n = ++loads;
    $('saBody').innerHTML = '<p class="da-muted">Loading…</p>';
    try {
      const d = await window.RCA_API.call('/payments/session-account' + (session ? '?session=' + encodeURIComponent(session) : ''));
      if (n !== loads) return;
      data = d;
      $('saSession').innerHTML = d.sessions.map(s => `<option value="${esc(s)}"${s === d.session ? ' selected' : ''}>${esc(s)}${s === d.current ? ' (current)' : ''}</option>`).join('');
      render();
    } catch (e) {
      if (n !== loads) return;
      data = null;
      if (e.data && e.data.sessions) $('saSession').innerHTML = e.data.sessions.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
      $('saBody').innerHTML = `<p class="da-card da-err">${esc(e.status === 403 ? 'Only the ICT Administrator and the accountant can see this.' : (e.message || 'Could not load the session account.'))}</p>`;
    }
  }

  function box(title, obj, cls) {
    const list = Object.entries(obj).sort((a, b) => b[1] - a[1]), sum = list.reduce((s, [, v]) => s + v, 0);
    return `<div class="da-card da-mini"><h4>${title}</h4>${list.length ? list.map(([k, v]) => `
      <div class="da-mini-row"><span>${esc(k)}</span><strong>${naira(v)}</strong></div>
      <div class="da-bar ${cls}" style="--w:${sum ? Math.max(2, v / sum * 100) : 0}%"></div>`).join('') : '<p class="da-muted">Nothing.</p>'}</div>`;
  }

  function render() {
    const T = data.totals, left = T.in - T.out;
    $('saBody').innerHTML = `
      ${data.spending_on ? '' : '<p class="da-card da-warn">Money out is not counted: the Expenses page has not been switched on in the database.</p>'}
      <div class="da-cards">
        <div class="da-stat today"><span>Brought forward</span><b class="${data.opening < 0 ? 'neg' : ''}">${signed(data.opening)}</b><small>From earlier sessions on the website</small></div>
        <div class="da-stat in"><span>Money in</span><b>${naira(T.in)}</b><small>${plural(T.count, 'payment')}</small></div>
        <div class="da-stat out"><span>Money out</span><b>${naira(T.out)}</b><small>${plural(T.out_count, 'expense')}</small></div>
        <div class="da-stat left"><span>Carried forward</span><b class="${data.closing < 0 ? 'neg' : ''}">${signed(data.closing)}</b><small>Left over this session: ${signed(left)}</small></div>
      </div>
      <div class="da-card"><h3 class="da-h">Term by term</h3>
        <div class="sa-table-wrap"><table class="da-table sa-static"><thead><tr><th>Term</th><th class="r">Money in</th><th class="r">Money out</th><th class="r">Left over</th></tr></thead>
          <tbody>${TERMS.map(([k, name]) => { const t = data.terms[k]; return `<tr class="${t.in || t.out ? '' : 'empty'}"><td>${name}<br><small class="da-muted">${plural(t.count, 'payment')} · ${plural(t.out_count, 'expense')}</small></td>
            <td class="r in">${naira(t.in)}</td><td class="r out">${naira(t.out)}</td><td class="r"><b>${signed(t.in - t.out)}</b></td></tr>`; }).join('')}
            <tr class="sa-total"><td><b>Whole session</b></td><td class="r in">${naira(T.in)}</td><td class="r out">${naira(T.out)}</td><td class="r"><b>${signed(left)}</b></td></tr></tbody></table></div></div>
      <div class="da-break sa-break">${box('Money in by purpose', T.by_purpose, 'in')}${box('Money in by method', T.by_method, 'in')}${box('Money in by class', T.by_class, 'in')}${box('Money out by type', T.out_by_type, 'out')}</div>
      <div class="da-card"><h3 class="da-h">Month by month</h3><div id="saChart" class="da-chart"></div>
        <div class="sa-table-wrap" style="margin-top:10px"><table class="da-table sa-static"><thead><tr><th>Month</th><th class="r">Money in</th><th class="r">Money out</th><th class="r">Left over</th></tr></thead>
          <tbody>${data.months.length ? data.months.map(m => `<tr><td>${esc(monthName(m.month))}</td><td class="r in">${naira(m.in)}</td><td class="r out">${naira(m.out)}</td><td class="r">${signed(m.in - m.out)}</td></tr>`).join('')
            : '<tr class="empty"><td colspan="4">Nothing recorded for this session yet.</td></tr>'}</tbody></table></div></div>`;
    chart();
  }

  /* blue in, orange out, one pair of bars per month */
  function chart() {
    const g = data.months, el = $('saChart');
    if (!el) return;
    if (!g.length) { el.innerHTML = ''; return; }
    const max = Math.max(...g.map(x => Math.max(x.in, x.out)), 1);
    const step = (() => { const raw = max / 4, p = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= raw); })();
    const top = step * Math.ceil(max / step), W = Math.max(320, Math.round(el.clientWidth || 0), g.length * 40), H = 200, L = 52, B = 22;
    const cw = (W - L) / g.length, bw = Math.max(4, Math.min(22, (cw - 8) / 2));
    const y = v => H - B - (v / top) * (H - B - 8);
    const short = v => v >= 1e6 ? '₦' + +(v / 1e6).toFixed(1) + 'm' : v >= 1e3 ? '₦' + +(v / 1e3).toFixed(0) + 'k' : '₦' + v;
    const bar = (x, v, c) => v > 0 ? `<rect x="${x}" y="${y(v)}" width="${bw}" height="${H - B - y(v)}" rx="${Math.min(3, bw / 2)}" fill="${c}"/>` : '';
    el.innerHTML = `<div class="da-legend"><span><i style="background:#2563eb"></i>Money in</span><span><i style="background:#e8730c"></i>Money out</span></div>
      <div class="da-chart-scroll"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Money in and out each month">
        ${Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map(v => `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#eef0f3"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="10" fill="#6b7280">${short(v)}</text>`).join('')}
        ${g.map((x, i) => { const cx = L + i * cw + cw / 2; return `${bar(cx - bw - 1, x.in, '#2563eb')}${bar(cx + 1, x.out, '#e8730c')}
          <text x="${cx}" y="${H - 6}" text-anchor="middle" font-size="10" fill="#6b7280">${esc(monthShort(x.month))}</text>
          <rect x="${L + i * cw}" y="0" width="${cw}" height="${H - B}" fill="transparent" data-i="${i}" class="sa-hit"/>`; }).join('')}
      </svg></div><div class="da-tip" hidden></div>`;
    const tip = el.querySelector('.da-tip');
    el.querySelectorAll('.sa-hit').forEach(r => {
      const show = e => {
        const x = g[r.dataset.i];
        tip.innerHTML = `<strong>${esc(monthName(x.month))}</strong><div><i style="background:#2563eb"></i>In ${naira(x.in)}</div><div><i style="background:#e8730c"></i>Out ${naira(x.out)}</div>`;
        tip.hidden = false;
        const b = el.getBoundingClientRect(), p = e.touches ? e.touches[0] : e;
        tip.style.left = Math.min(b.width - 150, Math.max(0, p.clientX - b.left + 12)) + 'px';
        tip.style.top = Math.max(0, p.clientY - b.top - 60) + 'px';
      };
      r.addEventListener('mousemove', show); r.addEventListener('touchstart', show, { passive: true });
      r.addEventListener('mouseleave', () => { tip.hidden = true; });
    });
  }

  $('saSession').addEventListener('change', e => load(e.target.value));
  $('saPrint').addEventListener('click', async () => {
    if (!data || !window.RCA_PRINT) return;
    const win = window.RCA_PRINT.prepare();
    let seal = {};
    try { seal = window.RCA_reportSeal ? await window.RCA_reportSeal() : {}; } catch (e) { /* print without the stamp */ }
    window.RCA_PRINT.sessionAccount({ ...data, preparedBy: user.full_name || user.name || '', seal, win });
  });
  let lastW = 0, rt;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { const el = $('saChart'); if (data && el && Math.abs(el.clientWidth - lastW) > 40) { lastW = el.clientWidth; chart(); } }, 200); });

  load('');
});
