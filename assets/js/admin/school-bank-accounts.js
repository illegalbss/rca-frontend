/* SCHOOL BANK ACCOUNT — Payment Settings page
   Type the account(s) parents should pay into; they appear on every
   parent's dashboard. Saved on the server (ICT Admin / accountant). */
document.addEventListener('DOMContentLoaded', () => {
  const rowsEl = document.getElementById('bankAccRows');
  if (!rowsEl || !window.RCA_API) return;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const msg = (t, ok) => { const m = document.getElementById('bankAccMsg'); m.textContent = t; m.style.color = ok ? '#16a34a' : '#b91c1c'; };

  function row(a) {
    a = a || {};
    const d = document.createElement('div');
    d.className = 'bank-acc-row';
    d.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;padding:12px;border:1px solid #e5e7eb;border-radius:10px;margin-bottom:10px;position:relative';
    d.innerHTML = `
      <label class="ps-form-group"><span class="ps-form-label">Bank name</span><input class="ps-form-input" data-k="bank" maxlength="60" placeholder="e.g. the bank's name" value="${esc(a.bank)}"></label>
      <label class="ps-form-group"><span class="ps-form-label">Account name</span><input class="ps-form-input" data-k="name" maxlength="100" placeholder="Name on the account" value="${esc(a.name)}"></label>
      <label class="ps-form-group"><span class="ps-form-label">Account number</span><input class="ps-form-input" data-k="number" inputmode="numeric" maxlength="10" placeholder="10 digits" value="${esc(a.number)}"></label>
      <label class="ps-form-group"><span class="ps-form-label">What it is for <small style="font-weight:400;color:#9ca3af">(optional)</small></span><input class="ps-form-input" data-k="note" maxlength="80" placeholder="e.g. School fees" value="${esc(a.note)}"></label>
      <button type="button" class="btn btn-outline btn-sm" data-remove style="justify-self:start;align-self:end;color:#b91c1c;border-color:#fca5a5">Remove</button>`;
    d.querySelector('[data-k="number"]').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 10); });
    d.querySelector('[data-remove]').addEventListener('click', () => { d.remove(); if (!rowsEl.children.length) rowsEl.appendChild(row()); addBtn(); });
    return d;
  }
  const addBtn = () => { document.getElementById('bankAccAdd').hidden = rowsEl.children.length >= 3; };

  document.getElementById('bankAccAdd').addEventListener('click', () => { if (rowsEl.children.length < 3) rowsEl.appendChild(row()); addBtn(); });
  document.getElementById('bankAccSave').addEventListener('click', async () => {
    const btn = document.getElementById('bankAccSave');
    const accounts = [...rowsEl.querySelectorAll('.bank-acc-row')].map(r => {
      const o = {}; r.querySelectorAll('[data-k]').forEach(i => { o[i.dataset.k] = i.value.trim(); }); return o;
    });
    btn.disabled = true; msg('Saving…', true);
    try {
      const d = await window.RCA_API.call('/settings/bank-accounts', { method: 'PUT', body: { accounts } });
      msg(d.accounts.length ? '✔ Saved. Parents will see it on their dashboard.' : '✔ Removed from the parent dashboard.', true);
    } catch (e) { msg(e.message || 'Could not save.', false); }
    finally { btn.disabled = false; }
  });

  (async () => {
    let list = [];
    try { list = (await window.RCA_API.call('/settings/bank-accounts')).accounts || []; } catch (e) { msg('Could not load the saved account.', false); }
    rowsEl.innerHTML = '';
    (list.length ? list : [null]).forEach(a => rowsEl.appendChild(row(a)));
    addBtn();
  })();
});
