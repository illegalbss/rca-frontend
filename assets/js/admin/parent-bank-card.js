/* PARENT DASHBOARD — "Pay into the school account" card.
   Shows the bank account(s) the school typed on Payment Settings, with a
   Copy button for the account number and a link to Send Payment Evidence.
   Hidden when no account has been added. */
document.addEventListener('DOMContentLoaded', async () => {
  const stats = document.getElementById('dashStats');
  if (!stats || !window.RCA_API) return;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let accounts = [];
  try { accounts = (await window.RCA_API.call('/settings/bank-accounts')).accounts || []; } catch (e) { return; }
  if (!accounts.length || document.getElementById('ppBankCard')) return;

  const spaced = n => String(n).replace(/(\d{3})(\d{3})(\d{4})/, '$1 $2 $3');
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
      <p class="pp-bank-tip">After paying, tap <button type="button" class="pp-bank-ev">📤 Send Payment Evidence</button> so the school can confirm it quickly. Tip: putting your child's name in the transfer description makes it easier to match.</p>
    </div>`;
  stats.insertAdjacentElement('afterend', card);

  card.querySelectorAll('.pp-bank-copy').forEach(b => b.addEventListener('click', async () => {
    const num = accounts[b.dataset.i].number;
    try { await navigator.clipboard.writeText(num); }
    catch (e) { window.prompt('Copy this account number:', num); return; }
    const was = b.textContent; b.textContent = '✅ Copied'; b.classList.add('done');
    setTimeout(() => { b.textContent = was; b.classList.remove('done'); }, 2000);
  }));
  card.querySelector('.pp-bank-ev').addEventListener('click', () => window._ppOpenEvidence && window._ppOpenEvidence());
});
