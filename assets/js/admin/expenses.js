/* ============================================
   EXPENSES — expenses.js
   Royal Crystal Academy
   ============================================
   Money spent from the school account: salaries, money borrowed/lent,
   items bought, repairs, utilities and so on. ICT Admin and the
   accountant only (the server enforces it too). Entries are never
   deleted: a wrong one is cancelled with a reason and stays in the list.
   The top cards compare money in (school fees collected this term) with
   money out (expenses this term).
*/
document.addEventListener('DOMContentLoaded', () => {
  const user = window.CURRENT_USER;
  const roles = user ? (user.roles || [user.primary_role || user.role]) : [];
  if (!roles.some(r => r === 'ict_admin' || r === 'accountant')) return; // dashboard-shell sends others away

  const main = document.getElementById('exMain');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const naira = n => (Number(n) < 0 ? '−' : '') + '₦' + Math.abs(Number(n || 0)).toLocaleString('en-NG', { maximumFractionDigits: 2 });
  const day = d => d ? new Date(String(d).slice(0, 10) + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
  const TERMS = { term1: 'First Term', term2: 'Second Term', term3: 'Third Term' };
  const CATS = {
    salary:    { label: 'Salaries & Wages',          icon: '👥', color: '#2563eb' },
    borrowed:  { label: 'Borrowed / Lent Out',       icon: '🤝', color: '#9333ea' },
    items:     { label: 'Items Bought',              icon: '🛒', color: '#059669' },
    repairs:   { label: 'Repairs & Maintenance',     icon: '🔧', color: '#d97706' },
    utilities: { label: 'Light, Water & Fuel',       icon: '💡', color: '#0891b2' },
    transport: { label: 'Transport',                 icon: '🚌', color: '#4f46e5' },
    feeding:   { label: 'Feeding & Entertainment',   icon: '🍽️', color: '#db2777' },
    other:     { label: 'Other',                     icon: '📦', color: '#6b7280' }
  };
  const METHODS = ['Cash', 'Bank Transfer', 'POS', 'Cheque', 'Other'];
  const today = new Date(Date.now() + 3600000).toISOString().slice(0, 10); // Lagos

  let term = window.RCA_CONFIG?.PAYMENT_TERM || window.RCA_CONFIG?.CURRENT_TERM || 'term1';
  let catFilter = '';
  let data = null, feesIn = null;

  main.innerHTML = `
    <p class="ex-intro">Record every payment made <strong>out</strong> of the school account — salaries, money borrowed or lent out,
      items bought, repairs, light and fuel, and so on. Only the ICT Administrator and the accountant can see this page.
      A wrong entry can be <strong>cancelled</strong> with a reason; it stays in the list (crossed out) so nothing disappears.</p>

    <div class="finance-toolbar ex-toolbar">
      <div class="form-group" style="margin:0"><label>Term</label>
        <select id="exTerm" class="form-control">${Object.entries(TERMS).map(([k, v]) => `<option value="${k}"${k === term ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="form-group" style="margin:0"><label>Show</label>
        <select id="exCat" class="form-control"><option value="">All expenses</option>${Object.entries(CATS).map(([k, c]) => `<option value="${k}">${c.label}</option>`).join('')}</select></div>
      <div style="flex:1"></div>
      <button class="btn btn-outline" id="exPrint" type="button">🖨 Print list</button>
      <button class="btn btn-primary" id="exAddBtn" type="button">＋ Record an expense</button>
    </div>

    <div id="exStats" class="ex-stats"></div>

    <form id="exForm" class="ex-card ex-form" style="display:none" autocomplete="off">
      <h3>Record money spent</h3>
      <div class="ex-grid">
        <label>Date spent<input type="date" name="expense_date" class="form-control" value="${today}" max="${today}" required></label>
        <label>Term<select name="term" class="form-control">${Object.entries(TERMS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <label>What was it for?<select name="category" class="form-control" required>
          <option value="">Choose…</option>${Object.entries(CATS).map(([k, c]) => `<option value="${k}">${c.icon} ${c.label}</option>`).join('')}</select></label>
        <label class="ex-wide">Description<input name="description" class="form-control" maxlength="300" required placeholder="e.g. November salary · 2 cartons of chalk · Generator repair"></label>
        <label>Amount (₦)<input type="number" name="amount" class="form-control" min="1" step="0.01" required placeholder="e.g. 45000"></label>
        <label><span>Paid to <small>(optional)</small></span><input name="paid_to" class="form-control" maxlength="120" placeholder="Person or shop"></label>
        <label>How it was paid<select name="payment_method" class="form-control">${METHODS.map(m => `<option>${m}</option>`).join('')}</select></label>
        <label><span>Reference / receipt no. <small>(optional)</small></span><input name="reference" class="form-control" maxlength="80"></label>
      </div>
      <p class="ex-err" id="exErr"></p>
      <div class="ex-actions">
        <button type="button" class="btn btn-outline" id="exCancelForm">Cancel</button>
        <button type="submit" class="btn btn-primary" id="exSave">Save expense</button>
      </div>
    </form>

    <div class="ex-two">
      <div class="ex-card"><h3>Spent by type</h3><div id="exByCat"></div></div>
      <div class="ex-card ex-list-card"><h3 id="exListTitle">Expenses</h3><div id="exList"></div></div>
    </div>`;

  const $ = id => document.getElementById(id);
  const form = $('exForm');

  $('exAddBtn').onclick = () => {
    form.style.display = '';
    form.term.value = term;
    $('exErr').textContent = '';
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    form.description.focus();
  };
  $('exCancelForm').onclick = () => { form.reset(); form.expense_date.value = today; form.style.display = 'none'; };
  $('exTerm').onchange = e => { term = e.target.value; load(); };
  $('exCat').onchange = e => { catFilter = e.target.value; render(); };

  form.onsubmit = async e => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form).entries());
    const amt = Number(body.amount);
    if (!confirm(`Record ${naira(amt)} spent on ${CATS[body.category]?.label || body.category}?\n\n"${body.description}"`)) return;
    $('exSave').disabled = true; $('exErr').textContent = '';
    try {
      await window.RCA_API.call('/expenses', { method: 'POST', body });
      form.reset(); form.expense_date.value = today; form.style.display = 'none';
      if (body.term !== term) { term = body.term; $('exTerm').value = term; }
      await load();
    } catch (err) {
      $('exErr').textContent = err.message || 'Could not save. Please try again.';
    }
    $('exSave').disabled = false;
  };

  async function load() {
    $('exStats').innerHTML = '<p style="color:var(--color-text-muted)">Loading…</p>';
    const [ex, rep] = await Promise.all([
      window.RCA_API.call('/expenses?term=' + term).catch(err => ({ error: err.message })),
      window.RCA_API.call('/payments/report?term=' + term).catch(() => null)
    ]);
    data = ex; feesIn = rep ? Number(rep.total_paid || 0) : null;
    render();
  }

  function visible() {
    return (data.expenses || []).filter(r => !catFilter || r.category === catFilter);
  }

  function render() {
    if (!data || data.error) {
      $('exStats').innerHTML = `<div class="ex-card ex-warn">${esc(data?.error || 'Could not load expenses.')}</div>`;
      $('exByCat').innerHTML = ''; $('exList').innerHTML = '';
      return;
    }
    const spent = Number(data.total || 0);
    const bal = feesIn == null ? null : feesIn - spent;
    $('exStats').innerHTML = `
      <div class="finance-stat-card stat-paid"><span class="finance-stat-label">Money In — School Fees Collected</span>
        <span class="finance-stat-value">${feesIn == null ? '—' : naira(feesIn)}</span><span class="finance-stat-sub">${TERMS[term]} · from Finance Reports</span></div>
      <div class="finance-stat-card stat-unpaid"><span class="finance-stat-label">Money Out — Expenses</span>
        <span class="finance-stat-value">${naira(spent)}</span><span class="finance-stat-sub">${(data.expenses || []).filter(r => !r.voided).length} entries this term</span></div>
      <div class="finance-stat-card" style="border-left-color:${bal == null || bal >= 0 ? 'var(--color-info)' : '#dc2626'}"><span class="finance-stat-label">Balance (In − Out)</span>
        <span class="finance-stat-value" style="color:${bal != null && bal < 0 ? '#dc2626' : 'inherit'}">${bal == null ? '—' : naira(bal)}</span><span class="finance-stat-sub">${TERMS[term]}</span></div>`;

    const by = data.by_category || {};
    const max = Math.max(1, ...Object.values(by));
    const cats = Object.keys(CATS).filter(k => by[k]);
    $('exByCat').innerHTML = cats.length ? cats.sort((a, b) => by[b] - by[a]).map(k => `
      <div class="ex-bar-row"><span class="ex-bar-label">${CATS[k].icon} ${CATS[k].label}</span>
        <div class="ex-bar-track"><div class="ex-bar-fill" style="width:${Math.round(by[k] / max * 100)}%;background:${CATS[k].color}"></div></div>
        <span class="ex-bar-amt">${naira(by[k])}</span></div>`).join('') + `<div class="ex-bar-total"><span>Total</span><strong>${naira(spent)}</strong></div>`
      : '<p class="ex-empty">Nothing spent recorded for this term yet.</p>';

    const rows = visible();
    $('exListTitle').textContent = catFilter ? CATS[catFilter].label : 'All expenses';
    $('exList').innerHTML = rows.length ? `<div class="ex-table-wrap"><table class="data-table ex-table">
      <thead><tr><th>Date</th><th>For</th><th>Description</th><th style="text-align:right">Amount</th><th>Paid to / how</th><th>Recorded by</th><th></th></tr></thead>
      <tbody>${rows.map(r => `<tr class="${r.voided ? 'ex-void' : ''}">
        <td style="white-space:nowrap">${day(r.expense_date)}</td>
        <td><span class="ex-tag" style="--c:${(CATS[r.category] || CATS.other).color}">${(CATS[r.category] || CATS.other).label}</span></td>
        <td><span class="ex-desc">${esc(r.description)}</span>${r.voided ? `<div class="ex-void-note">Cancelled by ${esc(r.voided_by_name || '')}: ${esc(r.void_reason || '')}</div>` : ''}</td>
        <td style="text-align:right;font-weight:700;white-space:nowrap">${naira(r.amount)}</td>
        <td>${esc(r.paid_to || '—')}<div class="ex-sub">${esc(r.payment_method || '')}${r.reference ? ' · ' + esc(r.reference) : ''}</div>${r.voided || !data.bank_checked ? '' : r.seen_in_bank ? `<div class="ex-bank ok">✔ Seen in bank · ${day(r.seen_in_bank.date)}</div>` : /cash/i.test(r.payment_method || '') ? '' : '<div class="ex-bank">Not seen in bank yet</div>'}</td>
        <td class="ex-sub">${esc(r.recorded_by_name || '')}</td>
        <td>${r.voided ? '' : `<button class="btn btn-sm btn-outline ex-void-btn" data-id="${r.id}" type="button">Cancel</button>`}</td>
      </tr>`).join('')}</tbody></table></div>`
      : '<p class="ex-empty">No expenses to show.</p>';

    document.querySelectorAll('.ex-void-btn').forEach(b => b.onclick = async () => {
      const r = rows.find(x => String(x.id) === b.dataset.id);
      const reason = prompt(`Cancel this entry?\n\n${naira(r.amount)} — ${r.description}\n\nIt stays in the list, crossed out, and is no longer counted. Why is it being cancelled?`);
      if (reason === null) return;
      if (!reason.trim()) { alert('Please give a reason.'); return; }
      b.disabled = true;
      try { await window.RCA_API.call(`/expenses/${r.id}/void`, { method: 'POST', body: { reason } }); await load(); }
      catch (err) { alert(err.message); b.disabled = false; }
    });
  }

  $('exPrint').onclick = () => {
    if (!data || data.error) return;
    const rows = visible().filter(r => !r.voided);
    const total = rows.reduce((s, r) => s + Number(r.amount), 0);
    const w = window.RCA_PWA?.openDocWindow ? window.RCA_PWA.openDocWindow() : window.open('', '_blank');
    if (!w) { alert('Please allow pop-ups for this site to print.'); return; }
    const title = (catFilter ? CATS[catFilter].label : 'Expenses') + ' — ' + TERMS[term] + ' ' + (data.session || '');
    w.document.open();
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
      <style>@page{size:A4 portrait;margin:12mm}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-family:Arial,sans-serif;color:#111827;margin:10px}
      .top{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #c9960c;padding-bottom:6px;margin-bottom:10px}.school{font-family:Georgia,serif;font-weight:700;color:#6B0F1A;font-size:17px;text-transform:uppercase}
      .small{font-size:10px;color:#6b7280}h2{font-size:14px;margin:0 0 8px}table{border-collapse:collapse;width:100%;font-size:11px}th,td{border:1px solid #9ca3af;padding:4px 6px;text-align:left}
      th{background:#6B0F1A;color:#fff}td.r,th.r{text-align:right}tfoot td{font-weight:700;background:#f3f4f6}.sign{margin-top:28px;display:flex;justify-content:space-between;font-size:11px}
      .sign div{border-top:1px solid #111827;padding-top:3px;width:220px}.bar{margin-bottom:8px}@media print{.bar{display:none}}</style></head><body>
      <div class="bar"><button onclick="window.print()">🖨 Print / Save as PDF</button> <button onclick="window.close()">Close</button></div>
      <div class="top"><div><div class="school">Royal Crystal Academy</div><div class="small">Expenses record</div></div><div class="small">Printed ${new Date().toLocaleDateString('en-GB')}</div></div>
      <h2>${esc(title)}</h2>
      <table><thead><tr><th>S/N</th><th>Date</th><th>For</th><th>Description</th><th>Paid to</th><th>How</th><th class="r">Amount (₦)</th></tr></thead>
      <tbody>${rows.map((r, i) => `<tr><td>${i + 1}</td><td>${day(r.expense_date)}</td><td>${esc((CATS[r.category] || CATS.other).label)}</td><td>${esc(r.description)}</td><td>${esc(r.paid_to || '')}</td><td>${esc(r.payment_method || '')}${r.reference ? ' · ' + esc(r.reference) : ''}</td><td class="r">${Number(r.amount).toLocaleString('en-NG')}</td></tr>`).join('') || '<tr><td colspan="7">No expenses.</td></tr>'}</tbody>
      <tfoot><tr><td colspan="6">Total</td><td class="r">${naira(total)}</td></tr></tfoot></table>
      <div class="sign"><div>Accountant</div><div>Proprietor / Approved by</div></div>
      <script>window.addEventListener('load',function(){setTimeout(function(){window.print()},300)})<\/script></body></html>`);
    w.document.close();
  };

  load();
});
