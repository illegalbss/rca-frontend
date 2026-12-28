/* ============================================
   RECORD PAYMENT — Fee Structure & Discount pop-ups
   Royal Crystal Academy
   ============================================
   The "Fee Structure" and "Discount" buttons under a looked-up pupil used to
   open Finance Reports, so the accountant had to come back and search for
   the pupil again. They now open right here; after saving, the pupil's
   totals are looked up again so the new balance shows straight away.
   Same server routes as Finance Reports (ICT Admin + accountant only —
   checked on the server). Every value from the database is shown as text.
*/
document.addEventListener('DOMContentLoaded', () => {
  const catLink = document.getElementById('lookupFeeCatLink');
  const adjLink = document.getElementById('lookupFeeAdjLink');
  if (!catLink || !adjLink || !window.RCA_API) return;

  const TERMS = { term1: 'First Term', term2: 'Second Term', term3: 'Third Term' };
  const KINDS = { discount: 'Discount', deduction: 'Deduction', waiver: 'Waiver', additional_charge: 'Additional Charge' };
  const fmt = n => '₦' + Number(n || 0).toLocaleString('en-NG', { maximumFractionDigits: 2 });
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Pop-up styles (.ft-*) live in rca-look.css so other staff pages can use them.

  const pupil = () => {
    const d = window._rpCurrent && window._rpCurrent();
    return d && d.admission_no ? d : null;
  };
  const initials = name => String(name || '').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join('').toUpperCase();
  const refresh = () => { if (window._rpRelookup) window._rpRelookup(); };

  function shell(title, p, bodyHtml) {
    const ov = document.createElement('div');
    ov.className = 'ft-ov';
    ov.innerHTML = `<div class="ft-box" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="ft-head">
        <div class="ft-mono" aria-hidden="true">${esc(initials(p.full_name))}</div>
        <div style="min-width:0"><div class="ft-title">${esc(title)}</div>
          <div class="ft-who">${esc(p.full_name)} · ${esc(p.class_name)} · ${esc(p.admission_no)}</div></div>
        <button type="button" class="ft-x" data-close aria-label="Close">✕</button>
      </div>
      <div class="ft-body">${bodyHtml}</div></div>`;
    const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('[data-close]')) close(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(ov);
    return { ov, close, $: sel => ov.querySelector(sel) };
  }
  const showErr = (m, el) => { el.textContent = m; el.style.display = 'block'; };

  /* ---------- Fee Structure ---------- */
  function openFeeStructure(p) {
    const cur = p.fee_category || 'standard';
    const m = shell('Fee Structure', p, `
      <div class="ft-step"><span class="ft-n">1</span> Choose the fee structure</div>
      <label for="ftCat">Fee structure</label>
      <select id="ftCat" class="form-control">
        <option value="standard">Standard</option>
        <option value="new_intake">New Intake</option>
        <option value="custom">Custom Amount</option>
        <option value="scholarship">Scholarship (no school fees)</option>
      </select>
      <div id="ftCustom" hidden>
        <label for="ftCustomAmt">Custom total fee for the term (₦)</label>
        <input type="number" id="ftCustomAmt" class="form-control" min="1" placeholder="e.g. 60000">
        <div class="ft-note">This is the pupil's whole fee for the term. It replaces School Fees, Utility Bill, Lesson Fee and Levy. The ICT / Portal Fee stays separate.</div>
      </div>
      <div id="ftNew" hidden>
        <label for="ftNewTerm">Which term is this admission for?</label>
        <select id="ftNewTerm" class="form-control">
          <option value="term1">First Term</option><option value="term2">Second Term</option><option value="term3">Third Term</option>
        </select>
        <div class="ft-note">The New Intake amount applies to this one term only. Every other term the pupil pays the normal fee automatically.</div>
      </div>
      <div id="ftSch" class="ft-note" hidden>This pupil will owe ₦0 in school fees every term until this is changed back. The ICT / Portal Fee still applies unless waived.</div>
      <div class="ft-err" id="ftErr"></div>
      <div class="ft-acts"><button type="button" class="btn btn-outline" data-close>Cancel</button>
        <button type="button" class="btn btn-primary" id="ftSave">Save</button></div>`);
    const sel = m.$('#ftCat');
    sel.value = cur;
    if (p.custom_fee_amount) m.$('#ftCustomAmt').value = p.custom_fee_amount;
    if (p.new_intake_term) m.$('#ftNewTerm').value = p.new_intake_term;
    const show = () => {
      m.$('#ftCustom').hidden = sel.value !== 'custom';
      m.$('#ftNew').hidden = sel.value !== 'new_intake';
      m.$('#ftSch').hidden = sel.value !== 'scholarship';
    };
    sel.addEventListener('change', show); show();
    m.$('#ftSave').addEventListener('click', async () => {
      const err = m.$('#ftErr'); err.style.display = 'none';
      const fee_category = sel.value;
      const amt = m.$('#ftCustomAmt').value;
      if (fee_category === 'custom' && !(Number(amt) > 0)) return showErr('Please type the custom fee amount.', err);
      const btn = m.$('#ftSave'); btn.disabled = true; btn.textContent = 'Saving…';
      try {
        await window.RCA_API.call(`/payments/fee-category/${encodeURIComponent(p.admission_no)}`, {
          method: 'PUT', body: {
            fee_category,
            custom_fee_amount: fee_category === 'custom' ? Number(amt) : undefined,
            new_intake_term: fee_category === 'new_intake' ? m.$('#ftNewTerm').value : undefined
          }
        });
        m.close(); refresh();
      } catch (e) {
        showErr(e.message || 'Could not save. Please try again.', err);
        btn.disabled = false; btn.textContent = 'Save';
      }
    });
  }

  /* ---------- Discount / deduction / charge ---------- */
  function openDiscount(p) {
    const m = shell('Discount or extra charge', p, `
      <div class="ft-have" id="ftHave"><p style="font-size:.8rem;color:#8a7a6a;margin:0">Loading…</p></div>
      <div class="ft-step"><span class="ft-n">1</span> What is it?</div>
      <div class="ft-two">
        <div><label for="ftType">Type</label>
          <select id="ftType" class="form-control">
            <option value="discount">Discount</option><option value="deduction">Deduction</option>
            <option value="waiver">Waiver</option><option value="additional_charge">Additional Charge</option>
          </select></div>
        <div><label for="ftDesc">Name <span style="text-transform:none;font-weight:400">(optional)</span></label>
          <input id="ftDesc" class="form-control" maxlength="120" placeholder="e.g. Sibling Discount"></div>
      </div>
      <div class="ft-step"><span class="ft-n">2</span> How much?</div>
      <div class="ft-two">
        <div><label for="ftAmt">Amount (₦)</label><input type="number" id="ftAmt" class="form-control" min="1" placeholder="e.g. 5000"></div>
        <div><label for="ftPct">or Percentage (%)</label><input type="number" id="ftPct" class="form-control" min="1" max="100" placeholder="e.g. 10"></div>
      </div>
      <div class="ft-step"><span class="ft-n">3</span> Which terms, and why?</div>
      <div class="ft-terms">
        <label><input type="checkbox" value="term1" checked> First Term</label>
        <label><input type="checkbox" value="term2" checked> Second Term</label>
        <label><input type="checkbox" value="term3" checked> Third Term</label>
      </div>
      <label for="ftReason">Reason (required)</label>
      <textarea id="ftReason" class="form-control" rows="2" maxlength="300" placeholder="e.g. 3 children in the school — approved by the Head Teacher"></textarea>
      <div class="ft-err" id="ftErr"></div>
      <div class="ft-acts"><button type="button" class="btn btn-outline" data-close>Done</button>
        <button type="button" class="btn btn-primary" id="ftSave">Approve &amp; Save</button></div>`);

    async function loadHave() {
      const box = m.$('#ftHave');
      try {
        const d = await window.RCA_API.call(`/payments/fee-adjustments?admission_no=${encodeURIComponent(p.admission_no)}`);
        const list = (d.adjustments || []).filter(a => a.active);
        box.innerHTML = list.length
          ? '<label>Already on this pupil</label>' + list.map(a => `<div class="ft-adj"><span><b>${esc(KINDS[a.adjustment_type] || a.adjustment_type)}</b> — ${a.percentage != null ? esc(a.percentage) + '%' : esc(fmt(a.amount))} · ${esc(TERMS[a.term] || a.term)}${a.description ? ' · ' + esc(a.description) : ''}</span><button type="button" data-remove="${Number(a.id)}">Remove</button></div>`).join('')
          : '<p style="font-size:.8rem;color:#8a7a6a;margin:0">No discounts or extra charges on this pupil yet.</p>';
      } catch (e) {
        box.innerHTML = '';
        const pEl = document.createElement('p'); pEl.style.cssText = 'font-size:.8rem;color:#b91c1c;margin:0';
        pEl.textContent = 'Could not load: ' + (e.message || 'please try again.'); box.appendChild(pEl);
      }
    }
    loadHave();
    m.$('#ftHave').addEventListener('click', async e => {
      const b = e.target.closest('[data-remove]'); if (!b) return;
      if (!confirm('Remove this from the pupil?')) return;
      b.disabled = true;
      try { await window.RCA_API.call(`/payments/fee-adjustments/${Number(b.dataset.remove)}`, { method: 'DELETE' }); await loadHave(); refresh(); }
      catch (err) { alert('Could not remove: ' + (err.message || 'please try again.')); b.disabled = false; }
    });
    m.$('#ftSave').addEventListener('click', async () => {
      const err = m.$('#ftErr'); err.style.display = 'none';
      const amount = m.$('#ftAmt').value, percentage = m.$('#ftPct').value;
      const reason = m.$('#ftReason').value.trim();
      const terms = [...m.ov.querySelectorAll('.ft-terms input:checked')].map(i => i.value);
      if (!amount && !percentage) return showErr('Type an amount or a percentage.', err);
      if (amount && percentage) return showErr('Type an amount OR a percentage, not both.', err);
      if (!terms.length) return showErr('Tick at least one term.', err);
      if (!reason) return showErr('Please give a reason.', err);
      const btn = m.$('#ftSave'); btn.disabled = true; btn.textContent = 'Saving…';
      try {
        for (const term of terms) {
          await window.RCA_API.call('/payments/fee-adjustments', {
            method: 'POST', body: {
              admission_no: p.admission_no, term, adjustment_type: m.$('#ftType').value,
              description: m.$('#ftDesc').value.trim() || null,
              amount: amount ? Number(amount) : undefined,
              percentage: percentage ? Number(percentage) : undefined,
              reason
            }
          });
        }
        ['#ftAmt', '#ftPct', '#ftDesc', '#ftReason'].forEach(s => { m.$(s).value = ''; });
        await loadHave(); refresh();
      } catch (e) { showErr(e.message || 'Could not save. Please try again.', err); }
      btn.disabled = false; btn.textContent = 'Approve & Save';
    });
  }

  catLink.addEventListener('click', e => { const p = pupil(); if (!p) return; e.preventDefault(); openFeeStructure(p); });
  adjLink.addEventListener('click', e => { const p = pupil(); if (!p) return; e.preventDefault(); openDiscount(p); });
});
