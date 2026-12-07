/* ============================================
   PAYMENT EVIDENCE — payment-evidence.js
   Royal Crystal Academy
   ============================================
   Photos/screenshots/PDFs of payments sent by parents from the parent
   portal. ICT Admin and the accountant only (money rule; the server
   enforces it too). Staff check each against the bank, record the payment
   on Record Payment as usual, then mark the evidence recorded — or reject
   it with a reason. The parent gets a notification either way.
*/
document.addEventListener('DOMContentLoaded', () => {
  const user = window.CURRENT_USER;
  const roles = user ? (user.roles || [user.primary_role || user.role]) : [];
  if (!roles.some(r => r === 'ict_admin' || r === 'accountant')) return; // dashboard-shell sends others away

  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const naira = n => '₦' + Number(n || 0).toLocaleString('en-NG');
  const day = d => d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
  const when = d => d ? new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  const TERMS = { term1: 'First Term', term2: 'Second Term', term3: 'Third Term' };
  const STATUS = {
    pending:  { label: 'Waiting', bg: '#fef3c7', color: '#92400e' },
    recorded: { label: 'Recorded', bg: '#d1fae5', color: '#065f46' },
    rejected: { label: 'Rejected', bg: '#fee2e2', color: '#991b1b' }
  };
  let status = 'pending';
  const blobs = [];

  // The photo needs the login token, so it is fetched and shown as a blob.
  async function fileUrl(id) {
    const base = window.RCA_CONFIG?.API_URL || '/api';
    const res = await fetch(`${base}/payment-evidence/${id}/file`, { headers: { Authorization: 'Bearer ' + (sessionStorage.getItem('rca_token') || '') } });
    if (!res.ok) throw new Error('Could not open the file.');
    const u = URL.createObjectURL(await res.blob());
    blobs.push(u);
    return { url: u, type: res.headers.get('Content-Type') || '' };
  }

  async function load() {
    blobs.splice(0).forEach(u => URL.revokeObjectURL(u));
    document.querySelectorAll('#peTabs [data-st]').forEach(b => { b.className = 'btn btn-sm ' + (b.dataset.st === status ? 'btn-primary' : 'btn-outline'); });
    $('peList').innerHTML = '<p style="color:var(--color-text-muted)">Loading…</p>';
    let r;
    try { r = await window.RCA_API.call('/payment-evidence?status=' + status); }
    catch (e) { $('peList').innerHTML = `<div class="pe-empty" style="color:#b91c1c">${esc(e.message)}</div>`; return; }
    const pend = (r.counts && r.counts.pending) || 0;
    $('peCountPending').textContent = pend ? `(${pend})` : '';
    const list = r.evidence || [];
    if (!list.length) {
      $('peList').innerHTML = `<div class="pe-empty">${status === 'pending' ? '✓ Nothing waiting. New evidence from parents will appear here, and you will get a notification.' : 'Nothing here yet.'}</div>`;
      return;
    }
    $('peList').innerHTML = list.map(x => {
      const st = STATUS[x.status] || STATUS.pending;
      return `<div class="pe-card" data-id="${x.id}">
        <div class="pe-thumb" data-open="${x.id}" title="Open the evidence">${x.file_type === 'application/pdf' ? '<span class="pe-pdf">PDF</span>' : '<span class="pe-loading">…</span>'}</div>
        <div class="pe-body">
          <div class="pe-top"><strong>${esc(x.pupil_name || x.admission_no)}</strong> <span class="pe-muted">${esc(x.class_name || '')} · ${esc(x.admission_no)}</span>
            <span class="pe-pill" style="background:${st.bg};color:${st.color}">${st.label}</span></div>
          <div class="pe-amount">${naira(x.amount)} <span class="pe-muted">· ${TERMS[x.term] || ''} ${esc(x.session_label || '')}</span></div>
          <div class="pe-muted">Paid ${day(x.paid_on)} · ${esc(x.method || '')}${x.reference ? ' · Ref: ' + esc(x.reference) : ''}</div>
          <div class="pe-muted">Sent by ${esc(x.submitted_by_name || 'parent')} · ${when(x.created_at)}</div>
          ${x.note ? `<div class="pe-note">“${esc(x.note)}”</div>` : ''}
          ${x.status !== 'pending' ? `<div class="pe-muted">${x.status === 'recorded' ? 'Recorded' : 'Rejected'} by ${esc(x.reviewed_by_name || '')} · ${when(x.reviewed_at)}${x.review_note ? ' — ' + esc(x.review_note) : ''}</div>` : ''}
          <div class="pe-actions">
            <button class="btn btn-sm btn-outline" data-open="${x.id}">🔍 View evidence</button>
            ${x.status === 'pending' ? `
              <a class="btn btn-sm btn-outline" href="payments.html">➕ Record Payment</a>
              <button class="btn btn-sm btn-primary" data-rec="${x.id}">✓ Mark as recorded</button>
              <button class="btn btn-sm btn-outline pe-reject" data-rej="${x.id}">✗ Reject</button>` : ''}
          </div>
        </div>
      </div>`;
    }).join('');
    // Thumbnails
    list.filter(x => x.file_type !== 'application/pdf').forEach(async x => {
      const t = document.querySelector(`.pe-card[data-id="${x.id}"] .pe-thumb`);
      try { const f = await fileUrl(x.id); if (t) t.innerHTML = `<img src="${f.url}" alt="Payment evidence">`; }
      catch (e) { if (t) t.innerHTML = '<span class="pe-pdf">?</span>'; }
    });
    document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => openFile(b.dataset.open)));
    document.querySelectorAll('[data-rec]').forEach(b => b.addEventListener('click', () => review(b.dataset.rec, 'recorded')));
    document.querySelectorAll('[data-rej]').forEach(b => b.addEventListener('click', () => review(b.dataset.rej, 'rejected')));
  }

  async function openFile(id) {
    let f;
    try { f = await fileUrl(id); } catch (e) { alert(e.message); return; }
    if (/pdf/.test(f.type)) { window.open(f.url, '_blank'); return; }
    const m = document.createElement('div');
    m.className = 'pe-viewer';
    m.innerHTML = `<div class="pe-viewer-box"><img src="${f.url}" alt="Payment evidence"><div class="pe-viewer-actions">
      <a class="btn btn-outline btn-sm" href="${f.url}" download="payment-evidence-${id}.jpg">⬇ Download</a>
      <button class="btn btn-primary btn-sm" id="peViewerClose">Close</button></div></div>`;
    document.body.appendChild(m);
    m.addEventListener('click', e => { if (e.target === m) m.remove(); });
    m.querySelector('#peViewerClose').onclick = () => m.remove();
  }

  async function review(id, decision) {
    let note = '';
    if (decision === 'rejected') {
      note = prompt('Why is this evidence not accepted? (The parent will see this.)\n\nFor example: "Amount not received in the school account" or "Photo is not clear — please send again".');
      if (note === null) return;
      if (!note.trim()) { alert('Please give a reason so the parent knows what to do.'); return; }
    } else if (!confirm('Mark this evidence as RECORDED?\n\nOnly do this after the payment has been checked and recorded on Record Payment. The parent will be told their payment is confirmed.')) return;
    try {
      const r = await window.RCA_API.call(`/payment-evidence/${id}/review`, { method: 'POST', body: { decision, note: note.trim() } });
      if (r && r.message) toast(r.message);
    } catch (e) { alert(e.message); return; }
    load();
  }

  function toast(msg) {
    const t = document.createElement('div');
    t.textContent = msg;
    t.style.cssText = 'position:fixed;bottom:24px;right:24px;background:#059669;color:#fff;padding:12px 18px;border-radius:10px;z-index:9999;font-size:0.85rem;font-weight:600;box-shadow:0 4px 12px rgba(0,0,0,0.2)';
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 3500);
  }

  document.querySelectorAll('#peTabs [data-st]').forEach(b => b.addEventListener('click', () => { status = b.dataset.st; load(); }));
  load();
});
