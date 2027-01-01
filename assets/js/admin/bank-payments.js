/* ============================================
   BANK PAYMENTS — bank-payments.js
   Royal Crystal Academy
   ============================================
   Money that entered the school's bank account (from an uploaded bank
   statement), matched to the payments recorded on the site. ICT Admin
   and the accountant only (the server enforces it too).

   Nothing is ever recorded by itself: the page only SUGGESTS a pupil from
   the name in the bank's description, and a person confirms it.
*/
document.addEventListener('DOMContentLoaded', () => {
  const user = window.CURRENT_USER;
  const roles = user ? (user.roles || [user.primary_role || user.role]) : [];
  if (!roles.some(r => r === 'ict_admin' || r === 'accountant')) return; // dashboard-shell sends others away

  const api = (path, body) => window.RCA_API.call('/bank-payments' + path, body ? { method: 'POST', body } : undefined);
  const main = document.getElementById('bpMain');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const naira = n => '₦' + Number(n || 0).toLocaleString('en-NG', { maximumFractionDigits: 2 });
  const day = d => d ? new Date(String(d).slice(0, 10) + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
  const TERMS = { term1: 'First Term', term2: 'Second Term', term3: 'Third Term' };
  const termOptions = on => Object.entries(TERMS).map(([k, v]) => `<option value="${k}"${k === on ? ' selected' : ''}>${v}</option>`).join('');
  const kobo = n => Math.round(Number(n || 0) * 100);
  const feeName = t => t === 'ict_fee' ? 'Result Access Fee' : 'School fees';
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  let term = window.RCA_CONFIG?.PAYMENT_TERM || window.RCA_CONFIG?.CURRENT_TERM || 'term1';
  let tab = 'new', search = '', data = null, pupils = [], loads = 0, dir = 'in';
  const CATS = { salary: 'Salaries & Wages', borrowed: 'Borrowed / Lent Out', items: 'Items Bought', repairs: 'Repairs & Maintenance',
    utilities: 'Light, Water & Fuel', transport: 'Transport', feeding: 'Feeding & Entertainment', other: 'Other' };

  main.innerHTML = `
    <p class="ex-intro">Money that <strong>entered</strong> or <strong>left</strong> the school's bank account, from the bank's email alerts or an uploaded statement. What clearly matches the payments and expenses you recorded is matched automatically; check the rest.
      Only the ICT Administrator and the accountant can see this page.</p>
    <div id="bpAuto" class="ex-card bp-auto"></div>
    <div class="bp-dir" role="tablist" aria-label="Money in or out">
      <button type="button" role="tab" data-dir="in" aria-selected="true">⬇ Money in</button>
      <button type="button" role="tab" data-dir="out" aria-selected="false">⬆ Money out</button></div>
    <div class="finance-toolbar ex-toolbar">
      <div class="form-group" style="margin:0"><label for="bpTerm">Term</label>
        <select id="bpTerm" class="form-control">${termOptions(term)}</select></div>
      <div class="form-group" style="margin:0;flex:1;min-width:180px"><label for="bpSearch">Search</label>
        <input id="bpSearch" type="search" class="form-control" placeholder="Name, amount or description…" autocomplete="off"></div>
      <button class="btn btn-outline" id="bpManual" type="button">＋ Add one by hand</button>
      <button class="btn btn-primary" id="bpUpload" type="button">⬆ Upload bank statement</button>
    </div>
    <div id="bpStats" class="ex-stats bp-stats"></div>
    <div class="ex-card"><div id="bpTabs" class="bp-tabs" role="tablist"></div><div id="bpList"></div></div>`;
  const $ = id => document.getElementById(id);

  /* ---------- load ---------- */
  async function load() {
    const mine = ++loads;
    if (!data) $('bpStats').innerHTML = '<p style="color:var(--color-text-muted)">Loading…</p>';
    if (dir === 'out') {
      const d = await api(`?term=${term}&dir=out`).catch(err => ({ error: err.message }));
      if (mine !== loads) return;
      data = d;
      return render();
    }
    const [d, paid, students] = await Promise.all([
      api('?term=' + term).catch(err => ({ error: err.message })),
      window.RCA_API.call('/payments/paid?term=' + term).catch(() => null),
      window.RCA_API.getStudents().catch(() => [])
    ]);
    if (mine !== loads) return;
    data = d;
    const parent = Object.fromEntries((students || []).map(s => [s.admission_no, s.parent_name || '']));
    pupils = ((paid && paid.pupils) || []).map(p => ({
      admission_no: p.admission_no, full_name: p.full_name, class_name: p.class_name,
      balance: Number(p.balance || 0), words: words(p.full_name), parentWords: words(parent[p.admission_no])
    }));
    render();
  }

  /* ---------- suggestions: from names in the bank's description ---------- */
  const NOT_NAMES = new Set('mrs miss chief engr barr rev pastor master nil none transfer from for the and school fees fee payment royal crystal academy union bank enugu uwani term first second third'.split(' '));
  const plain = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const words = s => [...new Set(plain(s).split(/[^a-z]+/).filter(w => w.length > 2 && !NOT_NAMES.has(w)))];

  function suggestPupils(t) {
    const text = plain(`${t.description} ${t.reference || ''}`);
    const inText = new Set(text.split(/[^a-z]+/));
    const found = pupils.map(p => {
      const own = p.words.filter(w => inText.has(w)).length;
      const par = p.parentWords.filter(w => inText.has(w)).length;
      // RCA/041 can be typed "rca 041", "RCA-041", "rca041"
      const adm = plain(p.admission_no).split(/[^a-z0-9]+/).filter(Boolean).join('[^a-z0-9]*');
      if (adm.length > 4 && new RegExp('(^|[^a-z0-9])' + adm + '(?!\\d)').test(text)) return { p, score: 10, why: 'admission number' };
      if (own >= 2) return { p, score: 5 + own, why: "child's name" };
      if (par >= 2) return { p, score: 3 + par, why: "parent's name" };
      return null;
    }).filter(Boolean).sort((a, b) => b.score - a.score || (b.p.balance > 0) - (a.p.balance > 0));
    return found.filter(f => f.score === found[0].score).slice(0, 3);
  }

  // A payment already recorded on the site: same money, within a week.
  function suggestRecorded(t) {
    const near = data.unmatched_payments.filter(p => Math.abs(new Date(String(p.payment_date).slice(0, 10)) - new Date(String(t.tx_date).slice(0, 10))) <= 7 * 864e5);
    const names = new Set(suggestPupils(t).map(f => f.p.admission_no));
    const byPupil = {};
    near.forEach(p => { (byPupil[p.admission_no] = byPupil[p.admission_no] || []).push(p); });
    const sets = [...near.map(p => [p]), ...Object.values(byPupil).filter(l => l.length > 1)]   // fees + result fee, paid together
      .filter(l => l.reduce((s, p) => s + kobo(p.amount), 0) === kobo(t.left));
    // When the description names a pupil, only that pupil's payment is offered.
    const named = sets.filter(l => names.has(l[0].admission_no));
    return (named.length || names.size ? named : sets).slice(0, 3);
  }

  /* ---------- show ---------- */
  const isOpen = t => t.status === 'new' || t.status === 'part';
  // Only days the uploaded statements cover can be judged, and cash never shows by name.
  const notSeen = () => !data.from ? [] : data.unmatched_payments.filter(p => {
    const d = String(p.payment_date).slice(0, 10);
    return !/cash/i.test(p.payment_method || '') && d >= data.from && d <= data.to;
  });

  function render() {
    $('bpUpload').hidden = $('bpManual').hidden = dir === 'out';   // statements and hand entries are money in
    if (data.error) {
      $('bpStats').innerHTML = `<div class="ex-card ex-warn" style="grid-column:1/-1">${esc(data.error)}</div>`;
      $('bpTabs').innerHTML = $('bpList').innerHTML = '';
      return;
    }
    if (dir === 'out') return renderOut();
    const txs = data.transactions, real = txs.filter(t => t.status !== 'ignored');
    const sum = (l, k) => l.reduce((s, t) => s + kobo(t[k]), 0) / 100;
    const open = txs.filter(isOpen), missing = notSeen();
    $('bpStats').innerHTML = `
      <div class="finance-stat-card stat-total"><span class="finance-stat-label">Entered the Bank</span>
        <span class="finance-stat-value">${naira(sum(real, 'amount'))}</span><span class="finance-stat-sub">${plural(real.length, 'payment')}</span></div>
      <div class="finance-stat-card stat-paid"><span class="finance-stat-label">Recorded</span>
        <span class="finance-stat-value">${naira(sum(real, 'matched'))}</span><span class="finance-stat-sub">matched to pupils</span></div>
      <div class="finance-stat-card stat-unpaid"><span class="finance-stat-label">Not Yet Matched</span>
        <span class="finance-stat-value">${naira(sum(open, 'left'))}</span><span class="finance-stat-sub">${plural(open.length, 'payment')} to check</span></div>`;

    const n = s => txs.filter(t => t.status === s).length;
    $('bpTabs').innerHTML = [['new', `Not yet matched (${open.length})`], ['recorded', `Recorded (${n('recorded')})`],
      ['missing', `On the site, not in the bank (${missing.length})`], ['ignored', `Not school fees (${n('ignored')})`]]
      .map(([k, l]) => `<button type="button" role="tab" class="bp-tab" data-tab="${k}" aria-selected="${k === tab}">${l}</button>`).join('');
    $('bpTabs').querySelectorAll('button').forEach(b => { b.onclick = () => { tab = b.dataset.tab; render(); }; });
    renderList(open, missing);
  }

  function renderList(open, missing) {
    const q = search.toLowerCase(), num = q.replace(/[₦,\s]/g, '');
    const hit = (...parts) => !q || parts.join(' ').toLowerCase().includes(q) || (/^\d+$/.test(num) && parts.some(p => String(p).startsWith(num)));
    const list = $('bpList');
    const cover = data.from ? `<p class="bp-small" style="margin:0 0 12px">Bank money on this page: ${day(data.from)} to ${day(data.to)}.</p>` : '';

    if (tab === 'missing') {
      const rows = missing.filter(p => hit(p.full_name, p.class_name, p.amount, p.reference));
      list.innerHTML = cover + `<p class="bp-small" style="margin:0 0 12px">Recorded on the site as paid through the bank, but not matched to any money that entered the bank. Check the parent's proof of payment. Cash payments are not listed.</p>`
        + (rows.length ? rows.map(p => `<div class="bp-tx"><div class="bp-top"><span class="bp-amt">${naira(p.amount)}</span><span class="bp-date">${day(p.payment_date)}</span></div>
          <p class="bp-desc"><strong>${esc(p.full_name || p.admission_no)}</strong> · ${esc(p.class_name || '')} · ${feeName(p.fee_type)}</p>
          <div class="bp-small">${esc(p.payment_method || '')}${p.reference ? ' · Receipt ' + esc(p.reference) : ''}</div></div>`).join('')
          : `<p class="ex-empty">${q ? 'Nothing matches your search.' : data.from ? '✔ Every bank payment recorded for these dates was found in the bank.' : 'Upload a bank statement first.'}</p>`);
      return;
    }
    const rows = (tab === 'new' ? open : data.transactions.filter(t => t.status === tab))
      .filter(t => hit(t.description, t.reference, t.amount, ...t.payments.map(p => p.full_name)));
    list.innerHTML = cover + (rows.length ? rows.map(txHtml).join('') : `<p class="ex-empty">${
      !data.transactions.length ? `No bank money here yet for ${TERMS[term]}. Press <strong>Upload bank statement</strong> to start.`
      : q ? 'Nothing matches your search.' : tab === 'new' ? '✔ Every bank payment has been matched.' : 'Nothing here.'}</p>`);
    list.querySelectorAll('[data-do]').forEach(b => { b.onclick = () => act(b, rows.find(t => String(t.id) === b.closest('.bp-tx').dataset.id)); });
  }

  /* ---------- money out ---------- */
  const near = (a, b) => Math.abs(new Date(String(a).slice(0, 10)) - new Date(String(b).slice(0, 10))) <= 7 * 864e5;
  const expenseLine = e => `<strong>${esc(CATS[e.category] || e.category)}</strong>: ${esc(e.description)}${e.paid_to ? ' (to ' + esc(e.paid_to) + ')' : ''} · ${day(e.expense_date)}`;
  function renderOut() {
    const txs = data.transactions, real = txs.filter(t => t.status !== 'ignored'), open = txs.filter(t => t.status === 'new');
    const sum = l => l.reduce((s, t) => s + kobo(t.amount), 0) / 100;
    const missing = !data.from ? [] : data.unmatched_expenses.filter(e => { const d = String(e.expense_date).slice(0, 10); return !/cash/i.test(e.payment_method || '') && d >= data.from && d <= data.to; });
    $('bpStats').innerHTML = `
      <div class="finance-stat-card stat-total"><span class="finance-stat-label">Left the Bank</span>
        <span class="finance-stat-value">${naira(sum(real))}</span><span class="finance-stat-sub">${plural(real.length, 'debit')}</span></div>
      <div class="finance-stat-card stat-paid"><span class="finance-stat-label">Recorded</span>
        <span class="finance-stat-value">${naira(sum(txs.filter(t => t.status === 'recorded')))}</span><span class="finance-stat-sub">on the Expenses page</span></div>
      <div class="finance-stat-card stat-unpaid"><span class="finance-stat-label">Not Yet Recorded</span>
        <span class="finance-stat-value">${naira(sum(open))}</span><span class="finance-stat-sub">${plural(open.length, 'debit')} to check</span></div>`;
    const n = s => txs.filter(t => t.status === s).length;
    $('bpTabs').innerHTML = [['new', `Not yet recorded (${open.length})`], ['recorded', `Recorded (${n('recorded')})`],
      ['missing', `On Expenses, not in the bank (${missing.length})`], ['ignored', `Not an expense (${n('ignored')})`]]
      .map(([k, l]) => `<button type="button" role="tab" class="bp-tab" data-tab="${k}" aria-selected="${k === tab}">${l}</button>`).join('');
    $('bpTabs').querySelectorAll('button').forEach(b => { b.onclick = () => { tab = b.dataset.tab; render(); }; });

    const q = search.toLowerCase(), list = $('bpList');
    const hit = (...p) => !q || p.join(' ').toLowerCase().includes(q.replace(/[₦,]/g, ''));
    const cover = data.from ? `<p class="bp-small" style="margin:0 0 12px">Bank debits on this page: ${day(data.from)} to ${day(data.to)}.</p>` : '';
    if (tab === 'missing') {
      const rows = missing.filter(e => hit(e.description, e.paid_to, e.amount));
      list.innerHTML = cover + '<p class="bp-small" style="margin:0 0 12px">On the Expenses page as paid from the bank, but no matching money left the bank. Check it. Cash expenses are not listed.</p>'
        + (rows.length ? rows.map(e => `<div class="bp-tx"><div class="bp-top"><span class="bp-amt">${naira(e.amount)}</span></div><p class="bp-desc">${expenseLine(e)}</p></div>`).join('')
          : `<p class="ex-empty">${q ? 'Nothing matches your search.' : data.from ? '✔ Every bank expense for these dates was found in the bank.' : 'No bank debits yet.'}</p>`);
      return;
    }
    const rows = (tab === 'new' ? open : txs.filter(t => t.status === tab)).filter(t => hit(t.description, t.amount, t.expense ? t.expense.description : ''));
    list.innerHTML = cover + (rows.length ? rows.map(t => {
      const sug = t.status === 'new' ? data.unmatched_expenses.filter(e => kobo(e.amount) === kobo(t.amount) && near(e.expense_date, t.tx_date)).slice(0, 3) : [];
      return `<div class="bp-tx ${t.status}" data-id="${t.id}">
        <div class="bp-top"><span class="bp-amt">−${naira(t.amount)}</span><span class="bp-date">${day(t.tx_date)}${t.source === 'Email alert' ? ' · email alert' : ''}</span></div>
        <p class="bp-desc">${esc(t.description)}</p>
        ${t.expense ? `<div class="bp-done"><div><span>✔ ${expenseLine(t.expense)}${t.expense.linked_by === 'Automatic' ? ' <span class="bp-auto-tag">matched automatically</span>' : ''}</span>
          <button type="button" class="bp-link" data-do="unlink-expense">Wrong match?</button></div></div>` : ''}
        ${t.status === 'ignored' ? `<div class="bp-small">Marked as: ${esc(t.ignore_reason)}</div><div class="bp-actions"><button class="btn btn-sm btn-outline" type="button" data-do="restore">Put back</button></div>` : ''}
        ${sug.map(e => `<div class="bp-hint found"><span>Already on Expenses? ${expenseLine(e)}</span><button class="btn btn-sm btn-primary" type="button" data-do="link-expense" data-exp="${e.id}">Yes, match it</button></div>`).join('')}
        ${t.status === 'new' ? `<div class="bp-actions"><button class="btn btn-sm btn-primary" type="button" data-do="expense">Record as expense</button>
          <button class="btn btn-sm btn-outline" type="button" data-do="find-expense">Already on Expenses</button>
          <button class="btn btn-sm btn-outline" type="button" data-do="ignore">Not an expense</button></div>` : ''}
      </div>`;
    }).join('') : `<p class="ex-empty">${!txs.length ? `No money out here yet for ${TERMS[term]}. Debit alerts from the bank appear here by themselves.` : q ? 'Nothing matches your search.' : tab === 'new' ? '✔ Every bank debit is recorded.' : 'Nothing here.'}</p>`);
    list.querySelectorAll('[data-do]').forEach(b => { b.onclick = () => act(b, rows.find(t => String(t.id) === b.closest('.bp-tx').dataset.id)); });
  }

  function openExpense(t) {
    const m = modal('Record as expense', `<h3>Record ${naira(t.amount)} as an expense</h3>
      <p class="bp-small" style="margin:0 0 12px">${day(t.tx_date)} · ${esc(t.description)}<br>It goes on the Expenses page, dated the day it left the bank.</p>
      <label>What was it for?<select class="form-control" data-cat><option value="">Choose…</option>${Object.entries(CATS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label>Description<input class="form-control" data-desc maxlength="300" placeholder="e.g. December salary, Mrs Okafor"></label>
      <label>Paid to (optional)<input class="form-control" data-to maxlength="120"></label>`, 'Save');
    const f = s => m.querySelector(s);
    f('[data-save]').onclick = async () => {
      const body = { category: f('[data-cat]').value, description: f('[data-desc]').value.trim(), paid_to: f('[data-to]').value.trim() };
      if (!body.category || !body.description) { f('[data-err]').textContent = 'Choose what it was for and write a short description.'; return; }
      f('[data-save]').disabled = true;
      try { await api(`/${t.id}/expense`, body); m.close(); await load(); }
      catch (err) { f('[data-err]').textContent = err.message; f('[data-save]').disabled = false; }
    };
    f('[data-cat]').focus();
  }

  function openFindExpense(t) {
    const list = data.unmatched_expenses.filter(e => kobo(e.amount) === kobo(t.amount));
    const m = modal('Match to an expense', `<h3>Match ${naira(t.amount)} to an expense</h3>
      <p class="bp-small" style="margin:0 0 12px">${day(t.tx_date)} · ${esc(t.description)}<br>Expenses of the same amount for ${TERMS[term]} not yet matched:</p>
      <div class="bp-preview tall">${list.length ? `<table>${list.map(e => `<tr><td><input type="radio" name="bpExp" id="bpE${e.id}" value="${e.id}"></td><td><label for="bpE${e.id}">${expenseLine(e)}</label></td></tr>`).join('')}</table>`
        : '<p class="ex-empty">No expense of this amount is waiting. Use Record as expense instead.</p>'}</div>`, 'Match');
    const f = s => m.querySelector(s);
    f('[data-save]').disabled = true;
    m.querySelectorAll('[name="bpExp"]').forEach(x => { x.onchange = () => { f('[data-save]').disabled = false; }; });
    f('[data-save]').onclick = async () => {
      f('[data-save]').disabled = true;
      try { await api(`/${t.id}/link-expense`, { expense_id: Number(m.querySelector('[name="bpExp"]:checked').value) }); m.close(); await load(); }
      catch (err) { f('[data-err]').textContent = err.message; f('[data-save]').disabled = false; }
    };
  }

  function hints(t) {
    const recorded = suggestRecorded(t);
    if (recorded.length) return recorded.map(l => `<div class="bp-hint found"><span>Already recorded? <strong>${esc(l[0].full_name)}</strong> (${esc(l[0].class_name || '')}), ${l.map(p => feeName(p.fee_type) + ' ' + naira(p.amount)).join(' + ')} on ${day(l[0].payment_date)}</span>
      <button class="btn btn-sm btn-primary" type="button" data-do="link" data-ids="${l.map(p => p.payment_id).join(',')}">Yes, match it</button></div>`).join('');
    return suggestPupils(t).map(({ p, why }) => `<div class="bp-hint"><span>May be for <strong>${esc(p.full_name)}</strong> (${esc(p.class_name)}): ${why} is in the description. ${p.balance > 0 ? 'Owes ' + naira(p.balance) + ' school fees.' : 'School fees fully paid.'}</span>
      <button class="btn btn-sm btn-primary" type="button" data-do="record" data-adm="${esc(p.admission_no)}">Use this pupil</button></div>`).join('');
  }

  function txHtml(t) {
    return `<div class="bp-tx ${t.status}" data-id="${t.id}">
      <div class="bp-top"><span class="bp-amt">${naira(t.amount)}</span><span class="bp-date">${day(t.tx_date)}${t.source === 'Email alert' ? ' · email alert' : ''}</span></div>
      <p class="bp-desc">${esc(t.description)}</p>${t.reference ? `<div class="bp-small">Ref: ${esc(t.reference)}</div>` : ''}
      ${t.payments.length ? `<div class="bp-done">${t.payments.map(p => `<div><span>✔ <strong>${esc(p.full_name || p.admission_no)}</strong> (${esc(p.class_name || '')}): ${feeName(p.fee_type)} ${naira(p.amount)}${p.term && p.term !== term ? ', ' + TERMS[p.term] : ''}${p.linked_by_name === 'Automatic' ? ' <span class="bp-auto-tag">matched automatically</span>' : ''}</span>
        <button type="button" class="bp-link" data-do="unlink" data-pay="${p.payment_id}">Wrong match?</button></div>`).join('')}</div>` : ''}
      ${t.status === 'part' ? `<div class="bp-small" style="color:#b45309;font-weight:700">${naira(t.left)} of this money is still to be matched.</div>` : ''}
      ${t.status === 'ignored' ? `<div class="bp-small">Marked as: ${esc(t.ignore_reason)}</div><div class="bp-actions"><button class="btn btn-sm btn-outline" type="button" data-do="restore">Put back</button></div>` : ''}
      ${isOpen(t) ? `${hints(t)}<div class="bp-actions"><button class="btn btn-sm btn-outline" type="button" data-do="record">Choose pupil</button>
        <button class="btn btn-sm btn-outline" type="button" data-do="find">Already recorded</button>
        ${t.status === 'new' ? '<button class="btn btn-sm btn-outline" type="button" data-do="ignore">Not school fees</button>' : ''}</div>` : ''}
    </div>`;
  }

  async function act(b, t) {
    const what = b.dataset.do;
    if (what === 'record') return openRecord(t, b.dataset.adm);
    if (what === 'find') return openFind(t);
    if (what === 'expense') return openExpense(t);
    if (what === 'find-expense') return openFindExpense(t);
    if (what === 'unlink-expense' && !confirm('Undo this match? The expense itself stays on the Expenses page.')) return;
    let body = {};
    if (what === 'link-expense') body = { expense_id: Number(b.dataset.exp) };
    if (what === 'link') body = { payment_ids: b.dataset.ids.split(',').map(Number) };
    if (what === 'unlink') {
      if (!confirm('Undo this match?\n\nThe recorded payment itself stays. If it was recorded for the wrong pupil, also cancel that payment.')) return;
      body = { payment_id: Number(b.dataset.pay) };
    }
    if (what === 'ignore') {
      const reason = prompt(dir === 'out' ? `${naira(t.amount)} is not a school expense. What is it?\n\nFor example: transfer to another school account, bank charges` : `${naira(t.amount)} is not school fees. What is it?\n\nFor example: refund, uniform money, Proprietor's deposit`);
      if (reason === null) return;
      if (!reason.trim()) { alert('Please write what it is.'); return; }
      body = { reason: reason.trim() };
    }
    b.disabled = true;
    try { await api(`/${t.id}/${what}`, body); await load(); }
    catch (err) { alert(err.message); b.disabled = false; }
  }

  /* ---------- windows ---------- */
  function modal(label, html, saveLabel) {
    const m = document.createElement('div');
    m.className = 'bp-modal';
    m.innerHTML = `<div class="bp-box" role="dialog" aria-modal="true" aria-label="${esc(label)}">${html}
      <p class="ex-err" data-err role="alert"></p>
      <div class="bp-foot"><button class="btn btn-outline" type="button" data-close>Cancel</button><button class="btn btn-primary" type="button" data-save>${saveLabel}</button></div></div>`;
    const key = e => { if (e.key === 'Escape') m.close(); };
    m.close = () => { m.remove(); document.removeEventListener('keydown', key); };
    document.addEventListener('keydown', key);
    document.body.appendChild(m);
    m.querySelector('[data-close]').onclick = m.close;
    return m;
  }

  // Record this bank money for one or more pupils.
  function openRecord(t, adm) {
    const m = modal('Record bank payment', `<h3>Record ${naira(t.left)}</h3>
      <p class="bp-small" style="margin:0 0 12px">${day(t.tx_date)} · ${esc(t.description)}</p>
      <label>Payment for<select class="form-control" data-term>${termOptions(term)}</select></label>
      <div data-kids></div>
      <label><span data-find-label></span><input type="search" class="form-control" data-find placeholder="Type the pupil's name or admission number…" autocomplete="off"></label>
      <div class="bp-results" data-results hidden></div>
      <div class="bp-sum"><span>To record</span><strong data-total></strong></div>
      <p class="bp-small" data-left></p>`, 'Confirm');
    const f = s => m.querySelector(s), kids = [];
    let forTerm = term;
    // Each pupil has one line per term: money still owed from EARLIER terms
    // (e.g. First Term) first, then the chosen term. One bank payment can be
    // split between them.
    const total = () => kids.reduce((s, k) => s + k.lines.reduce((x, l) => x + kobo(l.school) + kobo(l.ict), 0), 0);

    function totals() {
      const left = kobo(t.left) - total();
      f('[data-total]').textContent = naira(total() / 100);
      f('[data-left]').textContent = left > 0 && kids.length ? `${naira(left / 100)} will stay on the list. If it is for a brother or sister, add them too.`
        : left < 0 ? `That is ${naira(-left / 100)} more than the bank payment.` : '';
      f('[data-save]').disabled = !total() || left < 0;
    }
    function drawKids() {
      const box = f('[data-kids]');
      box.innerHTML = kids.map((k, i) => {
        const fee = (j, key, label, owes) => `<label>${label} (₦)<input class="form-control" type="number" min="0" step="0.01" inputmode="decimal" data-i="${i}" data-l="${j}" data-k="${key}" value="${k.lines[j][key] || ''}"><span class="bp-small">owes ${naira(owes)}</span></label>`;
        const lines = k.lines.map((l, j) => `<div class="bp-term-line${l.term !== forTerm ? ' bp-old' : ''}">
            <div class="bp-term-h">${l.term !== forTerm ? '⚠ Still owing from ' : ''}<strong>${TERMS[l.term]}</strong></div>
            <div class="bp-kid-fees">${fee(j, 'school', 'School fees', l.school_balance)}${fee(j, 'ict', 'Result Access Fee', l.ict_balance)}</div></div>`).join('');
        return `<div class="bp-kid"><div class="bp-kid-head"><span><strong>${esc(k.full_name)}</strong><br><span class="bp-small">${esc(k.class_name)} · ${esc(k.admission_no)}</span></span>
          <button type="button" class="bp-link" data-remove="${i}">Remove</button></div>${lines}</div>`;
      }).join('');
      box.querySelectorAll('[data-remove]').forEach(b => { b.onclick = () => { kids.splice(Number(b.dataset.remove), 1); drawKids(); }; });
      box.querySelectorAll('input').forEach(x => { x.oninput = () => { kids[x.dataset.i].lines[x.dataset.l][x.dataset.k] = Number(x.value) || 0; totals(); }; });
      f('[data-find-label]').textContent = kids.length ? 'Add a brother or sister (if the money covers them too)' : 'Which pupil?';
      totals();
    }
    async function addKid(a) {
      f('[data-err]').textContent = '';
      // Earlier terms of this school year first (old debts), then the chosen term.
      const order = Object.keys(TERMS);
      const terms = order.slice(0, order.indexOf(forTerm) + 1);
      const lines = [];
      let first = null;
      for (const tm of terms) {
        let b;
        try { b = await api('/balance?' + new URLSearchParams({ admission_no: a, term: tm })); }
        catch (err) { if (tm === forTerm) { f('[data-err]').textContent = err.message; return; } continue; }
        first = first || b;
        if (tm !== forTerm && !(b.school_balance > 0) && !(b.ict_balance > 0)) continue; // nothing owed from that term
        lines.push({ term: tm, school_balance: b.school_balance, ict_balance: b.ict_balance, school: 0, ict: 0 });
      }
      if (!first || kids.some(k => k.admission_no === first.admission_no)) return;
      // Fill the oldest debt first: each term's school fees, then its Result Access Fee. The amounts can be changed.
      let left = Math.max(kobo(t.left) - total(), 0);
      for (const l of lines) {
        const sc = Math.min(left, kobo(l.school_balance)); left -= sc; l.school = sc / 100;
        const ic = Math.min(left, kobo(l.ict_balance)); left -= ic; l.ict = ic / 100;
      }
      kids.push({ admission_no: first.admission_no, full_name: first.full_name, class_name: first.class_name, lines });
      const owes = lines.some(l => l.school_balance > 0 || l.ict_balance > 0);
      if (!owes) f('[data-err]').textContent = `${first.full_name} owes nothing for ${TERMS[forTerm]}. If this money was recorded before, press Cancel, then "Already recorded".`;
      drawKids();
    }
    f('[data-find]').oninput = e => {
      const q = e.target.value.trim().toLowerCase(), box = f('[data-results]');
      box.hidden = q.length < 2;
      box.innerHTML = box.hidden ? '' : pupils.filter(p => `${p.full_name} ${p.admission_no} ${p.class_name}`.toLowerCase().includes(q) && !kids.some(k => k.admission_no === p.admission_no)).slice(0, 12)
        .map(p => `<button type="button" data-adm="${esc(p.admission_no)}"><strong>${esc(p.full_name)}</strong> <span class="bp-small">${esc(p.class_name)} · ${esc(p.admission_no)}</span></button>`).join('') || '<p class="bp-small" style="padding:10px 12px;margin:0">No pupil found.</p>';
      box.querySelectorAll('button').forEach(b => { b.onclick = () => { e.target.value = ''; box.hidden = true; addKid(b.dataset.adm); }; });
    };
    f('[data-term]').onchange = async e => {
      forTerm = e.target.value;
      const was = kids.splice(0).map(k => k.admission_no);
      drawKids();
      for (const a of was) await addKid(a);
    };
    f('[data-save]').onclick = async () => {
      const items = kids.flatMap(k => k.lines.flatMap(l => [
        { admission_no: k.admission_no, term: l.term, fee_type: 'school_fees', amount: l.school },
        { admission_no: k.admission_no, term: l.term, fee_type: 'ict_fee', amount: l.ict }])).filter(i => i.amount > 0);
      const save = again => api(`/${t.id}/record`, { term: forTerm, items, confirm: again });
      f('[data-save]').disabled = true;
      f('[data-err]').textContent = '';
      try {
        try { await save(false); }
        catch (err) {
          const r = err.data && err.data.maybe_recorded;
          if (!r) throw err;
          if (!confirm(`${err.message}\n\nIt was recorded on ${day(r.payment_date)} (${r.payment_method || ''}).\n\nIf this is the SAME money, press Cancel here and use "Already recorded".\nPress OK only if the parent paid again.`)) { totals(); return; }
          await save(true);
        }
        m.close();
        await load();
      } catch (err) { f('[data-err]').textContent = err.message; totals(); }
    };
    drawKids();
    if (adm) addKid(adm); else f('[data-find]').focus();
  }

  // Match to payments already on the site.
  function openFind(t) {
    const m = modal('Match to a recorded payment', `<h3>Match ${naira(t.left)} to a recorded payment</h3>
      <p class="bp-small" style="margin:0 0 12px">${day(t.tx_date)} · ${esc(t.description)}<br>Tick the payment that was already recorded on the site for this money. You can tick more than one.</p>
      <label>Search<input type="search" class="form-control" data-find placeholder="Pupil, amount or receipt number…" autocomplete="off"></label>
      <div class="bp-preview tall" data-rows></div>`, 'Match');
    const f = s => m.querySelector(s), picked = new Set(), exact = p => kobo(p.amount) === kobo(t.left);
    const all = data.unmatched_payments.filter(p => kobo(p.amount) <= kobo(t.left)).sort((a, b) => exact(b) - exact(a));
    const draw = () => {
      const q = f('[data-find]').value.trim().toLowerCase();
      const rows = all.filter(p => !q || `${p.full_name} ${p.class_name} ${p.amount} ${p.reference} ${p.admission_no}`.toLowerCase().includes(q)).slice(0, 60);
      f('[data-rows]').innerHTML = rows.length ? `<table>${rows.map(p => `<tr><td><input type="checkbox" id="bpP${p.payment_id}" value="${p.payment_id}"${picked.has(p.payment_id) ? ' checked' : ''}></td>
        <td><label for="bpP${p.payment_id}"><strong>${esc(p.full_name || p.admission_no)}</strong> (${esc(p.class_name || '')}) · <strong>${naira(p.amount)}</strong><br><span class="bp-small">${feeName(p.fee_type)} · ${day(p.payment_date)} · ${esc(p.payment_method || '')} · ${esc(p.reference || '')}</span></label></td></tr>`).join('')}</table>`
        : `<p class="ex-empty">No recorded ${TERMS[term]} payment of ${naira(t.left)} or less is waiting to be matched.</p>`;
      f('[data-rows]').querySelectorAll('input').forEach(x => { x.onchange = () => { picked[x.checked ? 'add' : 'delete'](Number(x.value)); f('[data-save]').disabled = !picked.size; }; });
    };
    f('[data-find]').oninput = draw;
    f('[data-save]').disabled = true;
    draw();
    f('[data-save]').onclick = async () => {
      f('[data-save]').disabled = true;
      try { await api(`/${t.id}/link`, { payment_ids: [...picked] }); m.close(); await load(); }
      catch (err) { f('[data-err]').textContent = err.message; f('[data-save]').disabled = false; }
    };
  }

  /* ---------- upload ---------- */
  let excel = null;
  const loadExcel = () => excel = excel || new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = '../assets/js/vendor/xlsx-0.20.3.full.min.js';
    s.onload = ok;
    s.onerror = () => { excel = null; s.remove(); no(new Error('Could not load the Excel reader. Check your connection and try again.')); };
    document.head.appendChild(s);
  });

  async function readFile(file) {
    if (/\.pdf$/i.test(file.name)) throw new Error('This is a PDF. This page cannot read PDF statements yet. Download the statement from Union Bank as Excel or CSV, or ask the bank for it that way.');
    if (/\.(png|jpe?g|heic|webp)$/i.test(file.name)) throw new Error('This is a picture. Choose the Excel or CSV statement from the bank.');
    if (file.size > 10e6) throw new Error('This file is too big. Use a statement with fewer days.');
    const buf = new Uint8Array(await file.arrayBuffer());
    // Some banks name a text file ".xls", so look inside: real Excel files start with PK or D0 CF.
    if (!((buf[0] === 0x50 && buf[1] === 0x4B) || (buf[0] === 0xD0 && buf[1] === 0xCF))) {
      const text = new TextDecoder(buf[0] === 0xFF && buf[1] === 0xFE ? 'utf-16le' : 'utf-8').decode(buf);
      if (!/^\s*</.test(text)) return RCA_STATEMENT.parseText(text);
      const doc = new DOMParser().parseFromString(text, 'text/html');   // a web table saved as .xls
      return [...doc.querySelectorAll('tr')].map(r => [...r.children].map(c => c.textContent));
    }
    await loadExcel();
    let book;
    try { book = XLSX.read(buf, { type: 'array' }); }
    catch (e) { throw new Error(/password|encrypt/i.test(e.message) ? 'This file has a password. Open it in Excel, save a copy without the password, and choose the copy.' : 'This Excel file could not be opened.'); }
    const sheets = book.SheetNames.map(n => XLSX.utils.sheet_to_json(book.Sheets[n], { header: 1, raw: true, defval: '' }));
    return sheets.find(r => RCA_STATEMENT.detect(r).header >= 0) || sheets.sort((a, b) => b.length - a.length)[0] || [];
  }

  function openUpload() {
    const m = modal('Upload bank statement', `<h3>Upload bank statement</h3>
      <p class="bp-small" style="margin:0">Choose the <strong>Excel</strong> or <strong>CSV</strong> statement from Union Bank. Only money that came in is kept. If you upload the same days again, nothing is added twice.</p>
      <div class="bp-drop"><strong>Choose the file</strong><br><input type="file" data-file aria-label="Bank statement file" accept=".csv,.xls,.xlsx,.txt,.tsv,.pdf"></div>
      <details><summary class="bp-small" style="cursor:pointer">Or copy the table from Excel and paste it here</summary><textarea class="form-control" data-paste aria-label="Pasted statement" rows="4" style="margin-top:8px" placeholder="Copy with the heading row included"></textarea></details>
      <div data-out></div>`, 'Save');
    const f = s => m.querySelector(s);
    let rows = [], guess = null, result = null, source = '';
    f('[data-save]').disabled = true;

    function show() {
      const c = guess.columns, ready = c.date !== undefined && (c.credit !== undefined || c.amount !== undefined);
      result = ready ? RCA_STATEMENT.read(rows, guess) : null;
      const items = result ? result.items : [];
      const width = Math.max(...rows.slice(0, 80).map(r => r.length));
      const headRow = rows[Math.max(guess.header, 0)] || [];
      const pick = (k, label) => `<label>${label}<select class="form-control" data-col="${k}"><option value="">—</option>${Array.from({ length: width }, (_, i) => `<option value="${i}"${c[k] === i ? ' selected' : ''}>${esc(String(headRow[i] || 'Column ' + (i + 1)).slice(0, 40))}</option>`).join('')}</select></label>`;
      const total = items.reduce((s, i) => s + kobo(i.amount), 0) / 100, ds = items.map(i => i.date).sort();
      const wasOpen = !!f('[data-out] details[open]'), toTerm = f('[data-to]')?.value || term;
      f('[data-out]').innerHTML = `
        ${items.length ? `<p style="font-size:0.9rem;margin:14px 0 0"><strong>${plural(items.length, 'payment')} in, ${naira(total)}</strong><br><span class="bp-small">${day(ds[0])} to ${day(ds[ds.length - 1])}. ${result.money_out ? plural(result.money_out, 'line') + ' of money out or charges left out. ' : ''}${result.skipped ? plural(result.skipped, 'line') + ' without a proper date left out.' : ''}</span></p>
        ${result.unsure ? '<p class="ex-warn bp-note">The file does not say which lines are money in and which are money out. Check the list before you save.</p>' : ''}
        <div class="bp-preview"><table><tr><th>Date</th><th>Amount</th><th>Description</th></tr>${items.slice(0, 100).map(i => `<tr><td class="nw">${day(i.date)}</td><td class="nw"><strong>${naira(i.amount)}</strong></td><td>${esc(i.description)}</td></tr>`).join('')}</table></div>
        ${items.length > 100 ? '<p class="bp-small">Showing the first 100.</p>' : ''}
        <label>These payments are for<select class="form-control" data-to>${termOptions(toTerm)}</select></label>`
        : '<p class="ex-warn bp-note">No money coming in was found. Choose the right columns below.</p>'}
        <details${!items.length || wasOpen ? ' open' : ''}><summary class="bp-small" style="cursor:pointer">Dates or amounts look wrong? Choose the columns</summary>
          <div class="bp-cols">${pick('date', 'Date')}${pick('credit', 'Money in (credit)')}${pick('amount', 'Amount (if there is only one)')}${pick('type', 'Credit or debit (CR/DR)')}${pick('description', 'Description')}${pick('reference', 'Reference')}</div></details>`;
      f('[data-out]').querySelectorAll('[data-col]').forEach(s => { s.onchange = () => { if (s.value === '') delete c[s.dataset.col]; else c[s.dataset.col] = Number(s.value); show(); }; });
      f('[data-save]').disabled = !items.length;
      f('[data-save]').textContent = items.length ? `Save ${plural(items.length, 'payment')}` : 'Save';
    }
    async function use(get, name) {
      f('[data-err]').textContent = '';
      f('[data-out]').innerHTML = '<p class="bp-small">Reading…</p>';
      f('[data-save]').disabled = true;
      try {
        rows = await get();
        source = name;
        if (rows.length < 2) throw new Error('This file has no payments in it.');
        guess = RCA_STATEMENT.detect(rows);
        show();
      } catch (err) { f('[data-out]').innerHTML = ''; f('[data-err]').textContent = err.message; }
    }
    f('[data-file]').onchange = e => { const file = e.target.files[0]; if (file) use(() => readFile(file), file.name); };
    let wait;
    f('[data-paste]').oninput = e => { clearTimeout(wait); const v = e.target.value; if (v.trim()) wait = setTimeout(() => use(async () => RCA_STATEMENT.parseText(v), 'Pasted'), 400); };
    f('[data-save]').onclick = async () => {
      const to = f('[data-to]').value;
      f('[data-save]').disabled = true;
      f('[data-err]').textContent = '';
      try {
        const r = await api('/upload', { term: to, source, rows: result.items });
        m.close();
        await openTerm(to);
        alert(`${plural(r.added, 'new payment')} added.${r.moved ? ` ${r.moved} moved here from another term.` : ''}${r.already_there ? ` ${r.already_there} already there, not added again.` : ''}${r.invalid ? ` ${r.invalid} left out because the date or amount was not right.` : ''}`);
      } catch (err) { f('[data-err]').textContent = err.message; f('[data-save]').disabled = false; }
    };
  }

  function openManual() {
    const today = new Date(Date.now() + 3600000).toISOString().slice(0, 10); // Lagos
    const m = modal('Add one bank payment', `<h3>Add one bank payment</h3>
      <p class="bp-small" style="margin:0 0 12px">For a payment you saw in a bank SMS. If a statement you upload later has the same payment, it can show twice: mark the extra one "Not school fees".</p>
      <label>Date it entered the bank<input type="date" class="form-control" data-date value="${today}" max="${today}"></label>
      <label>Amount (₦)<input type="number" class="form-control" data-amount min="1" step="0.01" inputmode="decimal"></label>
      <label>Description<input class="form-control" data-desc maxlength="400" placeholder="e.g. Transfer from Okafor Ngozi, fees for Chidi"></label>
      <label>Payment for<select class="form-control" data-to>${termOptions(term)}</select></label>`, 'Add');
    const f = s => m.querySelector(s);
    f('[data-save]').onclick = async () => {
      const row = { date: f('[data-date]').value, amount: Number(f('[data-amount]').value), description: f('[data-desc]').value.trim(), reference: '' };
      if (!row.date || !(row.amount > 0) || !row.description) { f('[data-err]').textContent = 'Fill in the date, amount and description.'; return; }
      f('[data-save]').disabled = true;
      try {
        const to = f('[data-to]').value, r = await api('/upload', { term: to, source: 'Added by hand', rows: [row] });
        if (!r.added && !r.moved) throw new Error(r.already_there ? 'This payment is already on the list.' : 'Check the date and amount.');
        m.close();
        await openTerm(to);
      } catch (err) { f('[data-err]').textContent = err.message; f('[data-save]').disabled = false; }
    };
  }

  /* ---------- automatic alerts from the school Gmail ---------- */
  const isIct = roles.includes('ict_admin');
  async function loadConnection() {
    const box = $('bpAuto');
    let c;
    try { c = await api('/connection'); }
    catch (e) { box.innerHTML = `<div class="bp-auto-row"><span class="bp-dot late" aria-hidden="true"></span><span><strong>Automatic bank alerts:</strong> could not check (${esc(e.status || '')} ${esc(e.message)}). Refresh the page.</span></div>`; return; }
    box.hidden = false;
    const ago = d => { const m = Math.round((Date.now() - new Date(d)) / 60000); return m < 2 ? 'just now' : m < 60 ? m + ' minutes ago' : m < 1440 ? Math.round(m / 60) + ' hours ago' : 'on ' + day(d); };
    const live = c.last_contact && Date.now() - new Date(c.last_contact) < 3 * 3600e3;
    box.innerHTML = `<div class="bp-auto-row"><span class="bp-dot ${live ? 'on' : c.last_contact ? 'late' : ''}" aria-hidden="true"></span>
      <div style="flex:1;min-width:200px"><strong>Automatic bank alerts: ${live ? 'working' : c.last_contact ? 'stopped' : 'not set up yet'}</strong><br>
      <span class="bp-small">${c.last_contact
        ? `School Gmail last checked ${ago(c.last_contact)}. ${plural(c.alerts, 'payment')} brought in from alerts so far.${live ? '' : ' Ask the ICT Administrator to press Set up again.'}`
        : 'Once set up, money from the Union Bank alerts in the school Gmail comes here by itself and is matched to the payments you record. You only check what does not match.'}</span></div>
      ${isIct ? `<button class="btn btn-sm ${c.key_made ? 'btn-outline' : 'btn-primary'}" type="button" id="bpSetup">${c.key_made ? 'Set up again' : 'Set up'}</button>` : ''}</div>`;
    if (isIct) $('bpSetup').onclick = () => openSetup(c.key_made);
  }

  async function openSetup(again) {
    if (again && !confirm('This makes a new key. The script now in the school Gmail stops working until you paste the new script there.\n\nContinue?')) return;
    let key;
    try { ({ key } = await api('/key', {})); } catch (err) { alert(err.message); return; }
    const url = new URL(window.RCA_CONFIG.API_URL + '/bank-alerts', location.href).href;
    const script = `// Royal Crystal Academy: sends Union Bank alerts from this Gmail to the school website.
// Keep it private: the key below lets it add bank money to the website.
var RCA_URL = ${JSON.stringify(url)};
var RCA_KEY = ${JSON.stringify(key)};

function setUp() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('checkBankAlerts').timeBased().everyMinutes(10).create();
  rcaSend_(30);   // the first time, bring in the last 30 days
}

function checkBankAlerts() { rcaSend_(2); }

function rcaSend_(days) {
  var since = new Date(Date.now() - days * 864e5), alerts = [];
  GmailApp.search('from:(unionbankng.com OR "union bank") newer_than:' + days + 'd', 0, 300).forEach(function (th) {
    th.getMessages().forEach(function (m) { if (m.getDate() > since) alerts.push({ id: m.getId(), body: rcaText_(m) }); });
  });
  for (var i = 0; i === 0 || i < alerts.length; i += 100) {
    var r = UrlFetchApp.fetch(RCA_URL, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'X-RCA-Key': RCA_KEY }, payload: JSON.stringify({ alerts: alerts.slice(i, i + 100) }) });
    Logger.log(r.getResponseCode() + ' ' + r.getContentText());
    if (r.getResponseCode() !== 200) throw new Error('The school website said: ' + r.getContentText());
  }
}

// Only the transaction part of the email is sent, and the account balance is removed.
function rcaText_(m) {
  var t = m.getPlainBody() || '', a = t.search(/Transaction Details|Transaction Type/i), e;
  if (a > 0) t = t.slice(a);
  e = t.search(/For enquiries/i);
  if (e > 0) t = t.slice(0, e);
  return t.replace(/Balance[\\s:]*(NGN|₦|N)?\\s*-?[\\d,]+(\\.\\d+)?/gi, 'Balance removed').slice(0, 3000);
}
`;
    const m = modal('Set up automatic bank alerts', `<h3>Set up automatic bank alerts</h3>
      <p class="bp-small" style="margin:0 0 10px">Do this once, on a computer. It takes about 5 minutes. Nobody needs the Gmail password; you just sign in yourself.</p>
      <ol class="bp-steps">
        <li>Sign in to the <strong>school Gmail</strong>, the one the Union Bank alerts come to.</li>
        <li>In the same browser, open <strong>script.google.com</strong> and press <strong>New project</strong>.</li>
        <li>Delete what is in the box, then press <strong>Copy script</strong> below and paste it there.</li>
        <li>Press the <strong>Save</strong> icon. At the top, choose <strong>setUp</strong>, then press <strong>Run</strong>.</li>
        <li>Google asks for permission: press <strong>Review permissions</strong>, choose the school Gmail, then <strong>Advanced</strong> → <strong>Go to … (unsafe)</strong> → <strong>Allow</strong>. It says "unsafe" only because the school wrote the script itself.</li>
        <li>Come back here and refresh this page. It should say <strong>working</strong>.</li>
      </ol>
      <textarea class="form-control" data-script rows="6" readonly aria-label="Script" style="font-family:monospace;font-size:0.72rem"></textarea>
      <p class="bp-small" style="margin:6px 0 0">This key is shown only now. If you lose it, press Set up again for a new one.</p>`, 'Done');
    const box = m.querySelector('[data-script]');
    box.value = script;
    const copy = document.createElement('button');
    copy.type = 'button'; copy.className = 'btn btn-outline'; copy.textContent = 'Copy script';
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(script); } catch (e) { box.select(); document.execCommand('copy'); }
      copy.textContent = 'Copied ✔';
    };
    m.querySelector('.bp-foot').prepend(copy);
    m.querySelector('[data-close]').remove();
    m.querySelector('[data-save]').onclick = () => { m.close(); loadConnection(); };
    loadConnection();
  }

  document.querySelectorAll('.bp-dir button').forEach(b => {
    b.onclick = () => {
      dir = b.dataset.dir; tab = 'new'; data = null;
      document.querySelectorAll('.bp-dir button').forEach(x => x.setAttribute('aria-selected', String(x === b)));
      load();
    };
  });

  function openTerm(t) { term = t; $('bpTerm').value = t; tab = 'new'; return load(); }
  $('bpUpload').onclick = openUpload;
  $('bpManual').onclick = openManual;
  $('bpTerm').onchange = e => { term = e.target.value; load(); };
  let typing;
  $('bpSearch').oninput = e => { clearTimeout(typing); typing = setTimeout(() => { search = e.target.value.trim(); if (data) render(); }, 250); };

  // Open on the term today falls in (bank money is filed by its date).
  // Bank money coming in is for the term fees are being paid for (from
  // 1 January: Second Term), not the school term.
  window.RCA_API.call('/public/current-term').then(d => (TERMS[d.payment_term] ? d.payment_term : TERMS[d.term] ? d.term : term), () => term).then(openTerm);
  loadConnection();
});
