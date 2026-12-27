/* PARENT DASHBOARD — "Pay into the school account" card.
   Shows the bank account(s) the school typed on Payment Settings, with a
   Copy button for the account number and a link to Send Payment Evidence.
   Hidden when no account has been added. */
document.addEventListener('DOMContentLoaded', async () => {
  const stats = document.getElementById('dashStats');
  if (!window.RCA_API) return;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let accounts = [];
  try { accounts = (await window.RCA_API.call('/settings/bank-accounts')).accounts || []; } catch (e) { accounts = []; }

  const spaced = n => String(n).replace(/(\d{3})(\d{3})(\d{4})/, '$1 $2 $3');
  const kids = () => (window._ppMyChildren ? window._ppMyChildren() : []);
  const labelOf = c => `${String(c.full_name || '').toUpperCase()} – ${c.class_name || ''}`.replace(/ – $/, '');
  const kidLabel = () => (kids()[0] ? labelOf(kids()[0]) : "YOUR CHILD'S NAME – CLASS");
  // The dashboard card only when the school has added an account.
  if (stats && accounts.length && !document.getElementById('ppBankCard')) {
    const card = document.createElement('div');
    card.className = 'pp-card pp-bank-card';
    card.id = 'ppBankCard';
    card.innerHTML = `
      <div class="pp-card-header"><span class="pp-card-title"><span class="pp-card-ico" aria-hidden="true">🏦</span>Pay into the school account</span></div>
      <div class="pp-card-body">
        <div class="pp-bank-list">${accounts.map((a, i) => `
          <div class="pp-bank-acc">
            ${a.note ? `<div class="pp-bank-note">${esc(a.note)}</div>` : ''}
            <div class="pp-bank-name">${esc(a.bank)}</div>
            <div class="pp-bank-number" aria-label="Account number">${esc(spaced(a.number))}</div>
            <div class="pp-bank-holder">${esc(a.name)}</div>
            <button type="button" class="pp-bank-copy" data-i="${i}">📋 Copy account number</button>
          </div>`).join('')}
        </div>
        <div class="pp-name-remind">✍️ <b>Important:</b> write your <b>child's full name and class</b> in the transfer description (narration), e.g. <i class="pp-name-ex">${esc(kidLabel())}</i>. Without the name, the school may not know who the payment is for.</div>
        <p class="pp-bank-tip">After paying, tap <button type="button" class="pp-bank-ev">📤 Send Payment Evidence</button> so the school can confirm it quickly.</p>
      </div>`;
    stats.insertAdjacentElement('afterend', card);
    // The children load a moment later: show your own child's name in the example.
    let tries = 0;
    const fill = setInterval(() => {
      const ex = card.querySelector('.pp-name-ex');
      if (kids().length && ex) { ex.textContent = kidLabel(); clearInterval(fill); }
      else if (++tries > 40) clearInterval(fill);
    }, 250);
  
    card.querySelectorAll('.pp-bank-copy').forEach(b => b.addEventListener('click', async () => {
      const num = accounts[b.dataset.i].number;
      try { await navigator.clipboard.writeText(num); }
      catch (e) { window.prompt('Copy this account number:', num); return; }
      const was = b.textContent; b.textContent = '✅ Copied'; b.classList.add('done');
      setTimeout(() => { b.textContent = was; b.classList.remove('done'); }, 2000);
    }));
    card.querySelector('.pp-bank-ev').addEventListener('click', () => window._ppOpenEvidence && window._ppOpenEvidence());
    }

  /* ---- "Make a Payment": 1. the school account, 2. write the child's
     name in the description, 3. send the payment evidence. ---- */
  async function copyText(btn, text) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) { window.prompt('Copy this:', text); return; }
    const was = btn.textContent; btn.textContent = '✅ Copied'; btn.classList.add('done');
    setTimeout(() => { btn.textContent = was; btn.classList.remove('done'); }, 2000);
  }
  window._ppShowPayModal = function (selected) {
    document.getElementById('ppPayModal')?.remove();
    const list = kids();
    const forKids = selected ? [selected, ...list.filter(c => c.admission_no !== selected.admission_no)] : list;
    const ov = document.createElement('div');
    ov.id = 'ppPayModal';
    ov.className = 'pp-pay-ov';
    ov.innerHTML = `
      <div class="pp-pay-box" role="dialog" aria-modal="true" aria-labelledby="ppPayTitle">
        <div class="pp-pay-head"><h3 id="ppPayTitle">💳 Make a Payment</h3><button type="button" class="pp-pay-x" aria-label="Close">✕</button></div>
        <div class="pp-pay-step"><span class="pp-pay-n">1</span><div>
          <b>Pay into the school account</b>
          ${accounts.length ? '<div class="pp-bank-list">' + accounts.map((a, i) => `
            <div class="pp-bank-acc">
              ${a.note ? `<div class="pp-bank-note">${esc(a.note)}</div>` : ''}
              <div class="pp-bank-name">${esc(a.bank)}</div>
              <div class="pp-bank-number">${esc(spaced(a.number))}</div>
              <div class="pp-bank-holder">${esc(a.name)}</div>
              <button type="button" class="pp-bank-copy" data-num="${i}">📋 Copy account number</button>
            </div>`).join('') + '</div>'
            : '<p class="pp-pay-none">The school has not added its bank account here yet. Please pay at the school office, or ask the office for the account details.</p>'}
        </div></div>
        <div class="pp-pay-step pp-pay-warn"><span class="pp-pay-n">2</span><div>
          <b>Write your child's name in the transfer description (narration)</b>
          <p>So the school knows who the payment is for. Copy and paste it:</p>
          ${(forKids.length ? forKids : [{ full_name: 'Your child\'s full name', class_name: 'class' }]).map((c, i) => `
            <div class="pp-pay-kid"><span>${esc(labelOf(c))}</span>${forKids.length ? `<button type="button" class="pp-bank-copy" data-kid="${i}">📋 Copy</button>` : ''}</div>`).join('')}
          ${forKids.length > 1 ? '<p class="pp-pay-small">Paying for more than one child? Put all their names, or send one transfer for each child.</p>' : ''}
        </div></div>
        <div class="pp-pay-step"><span class="pp-pay-n">3</span><div>
          <b>Send the payment evidence</b>
          <p>A photo or screenshot of the transfer or teller. The school will check it and record your payment — your receipt then appears under Recent Payments.</p>
          <button type="button" class="btn btn-primary pp-pay-ev">📤 Send Payment Evidence</button>
        </div></div>
      </div>`;
    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    ov.querySelector('.pp-pay-x').addEventListener('click', close);
    document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', k); } });
    ov.querySelectorAll('[data-num]').forEach(b => b.addEventListener('click', () => copyText(b, accounts[b.dataset.num].number)));
    ov.querySelectorAll('[data-kid]').forEach(b => b.addEventListener('click', () => copyText(b, labelOf(forKids[b.dataset.kid]))));
    ov.querySelector('.pp-pay-ev').addEventListener('click', () => { close(); window._ppOpenEvidence && window._ppOpenEvidence(); });
    ov.querySelector('.pp-pay-x').focus();
  };
});
