/* Shows saved text as plain text on the page. */
function esc(v) { return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
/* ============================================
   ICT ENROLLMENT APPLICATIONS — ict-enrollment.js
   Royal Crystal Academy
   ============================================
   Reviews applications submitted through the public ICT Department
   page's "Enroll Now" form (POST /api/ict-enrollments, no auth needed
   there) — plus lets staff add a pupil directly (e.g. a parent who
   asked in person rather than through the website).

   Each application renders as its own card (name/class/status header,
   parent contact line, action row) instead of one wide table, since a
   9-column table of mostly-short values read as visually noisy.
*/

document.addEventListener('DOMContentLoaded', async () => {

  const cu = window.CURRENT_USER;
  const isIctAdmin = cu && (cu.roles || [cu.role]).includes('ict_admin');
  const fmt = window.formatNaira || (n => '₦' + Number(n || 0).toLocaleString());

  const ENROLL_COLORS = {
    pending_approval: { bg: '#fef3c7', color: '#92400e', label: 'Pending Approval' },
    approved:         { bg: '#d1fae5', color: '#065f46', label: 'Approved' },
    rejected:         { bg: '#fee2e2', color: '#991b1b', label: 'Rejected' }
  };
  const PAY_COLORS = {
    pending: { bg: '#fef3c7', color: '#92400e', label: 'Pending' },
    paid:    { bg: '#d1fae5', color: '#065f46', label: 'Paid' }
  };

  let applications = [];
  let filterStatus = '';
  let fee = 0;
  let allStudents = [];
  let feeSchedule = [];
  const TERM_LABELS = { term1: 'First Term', term2: 'Second Term', term3: 'Third Term' };
  const CUR_TERM = window.RCA_CONFIG?.CURRENT_TERM || 'term1';
  const NEXT_TERM = { term1: 'term2', term2: 'term3' };
  // The programme is paid termly: each term has its own applications,
  // payments and report. The buttons at the top switch between them.
  let viewTerm = CUR_TERM;
  let termsReady = true;
  let termCounts = {};

  async function loadAll() {
    const [appsData, feeData, studentsData, scheduleData] = await Promise.all([
      window.RCA_API.call('/ict-enrollments?' + new URLSearchParams({ term: viewTerm })),
      window.RCA_API.call('/settings/payment'),
      window.RCA_API.getStudents(),
      window.RCA_API.call('/payments/fee-schedule')
    ]);
    applications = appsData.applications || [];
    termsReady = appsData.terms_ready !== false;
    termCounts = appsData.term_counts || {};
    fee = feeData.ict_practical_fee || 0;
    allStudents = studentsData || [];
    feeSchedule = scheduleData.terms || [];
    updateBadge(appsData.pending_count || 0);
  }

  function updateBadge(count) {
    const badge = document.getElementById('ictEnrollBadge');
    if (!badge) return;
    if (count > 0) { badge.textContent = count; badge.style.display = ''; }
    else badge.style.display = 'none';
  }

  // A pupil's own Practical Programme price (custom_fee) if one is set,
  // otherwise the standard fee — mirrors feeFor() in the backend.
  const pupilFee = a => (a && a.custom_fee != null ? Number(a.custom_fee) : fee);

  // Linking an application to the pupil's school record (admission_no) is
  // what lets the ICT Lab score them and their parents see the scores.
  // Same matching as the server: same words in any order, same class level.
  const levelKey = c => String(c || '').trim().replace(/^(.*\d)\s*[A-Z]$/i, '$1').toLowerCase();
  const nameKey  = n => String(n || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).sort().join(' ');
  const escHtml  = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function suggestedPupil(a) {
    const hits = allStudents.filter(s => nameKey(s.full_name) === nameKey(a.pupil_full_name) && levelKey(s.class_name) === levelKey(a.class_name));
    return hits.length === 1 ? hits[0] : null;
  }
  function pupilLinkHtml(a) {
    const btn = (label, extra = '') => `<button class="btn btn-sm btn-outline" style="font-size:0.7rem;padding:2px 10px" onclick="window._ictChoosePupil(${Number(a.id)})"${extra}>${label}</button>`;
    if (a.admission_no) {
      const s = allStudents.find(x => x.admission_no === a.admission_no);
      return `<div style="margin-top:6px;font-size:0.78rem;color:#065f46">🔗 Pupil record: <strong>${escHtml(s ? s.full_name : a.admission_no)}</strong>${s ? ` (${escHtml(s.class_name)} · ${escHtml(s.admission_no)})` : ''} ${btn('Change')}</div>`;
    }
    // A clear match is linked automatically by the server; nothing to do.
    const sug = suggestedPupil(a);
    if (sug) {
      return `<div style="margin-top:6px;font-size:0.78rem;color:#065f46">🔗 Pupil record: <strong>${escHtml(sug.full_name)}</strong> (${escHtml(sug.class_name)} · ${escHtml(sug.admission_no)}) <span style="color:#6b7280">— matched automatically</span> ${btn('Change')}</div>`;
    }
    return `<div style="margin-top:6px;font-size:0.78rem;color:#92400e">⚠ Could not find this pupil in the school records (the name or class may be spelt differently). Click "Choose pupil" and pick the right one so you can record their ICT scores. ${btn('Choose pupil')}</div>`;
  }

  window._ictLinkPupil = async function (id, admissionNo) {
    try {
      await window.RCA_API.call(`/ict-enrollments/${id}`, { method: 'PUT', body: { admission_no: admissionNo || null } });
    } catch (e) { alert('Could not link pupil: ' + e.message); return; }
    await loadAll();
    render();
  };

  window._ictChoosePupil = function (id) {
    const a = applications.find(x => x.id === id);
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:2000;display:flex;align-items:center;justify-content:center;padding:16px';
    modal.innerHTML = `
      <div style="background:#fff;border-radius:14px;width:100%;max-width:480px;max-height:85vh;display:flex;flex-direction:column;overflow:hidden">
        <div style="padding:16px 18px;border-bottom:1px solid #f3f4f6">
          <div style="font-weight:700;color:var(--color-primary);font-size:0.95rem">Link ${escHtml(a.pupil_full_name)} to a pupil record</div>
          <div style="font-size:0.75rem;color:#6b7280;margin-top:2px">Applied as: ${escHtml(a.pupil_full_name)} · ${escHtml(a.class_name)}</div>
          <input type="search" id="ictLinkSearch" class="form-control" placeholder="Search pupil name or admission no…" style="margin-top:10px" value="${escHtml(a.pupil_full_name.split(' ')[0])}">
        </div>
        <div id="ictLinkResults" style="overflow-y:auto;flex:1;padding:6px 0"></div>
        <div style="padding:12px 18px;border-top:1px solid #f3f4f6;display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap">
          <button class="btn btn-outline btn-sm" id="ictLinkCancel">Cancel</button>
        </div>
      </div>`;
    document.body.appendChild(modal);
    const close = () => modal.remove();
    modal.addEventListener('click', e => { if (e.target === modal) close(); });
    modal.querySelector('#ictLinkCancel').addEventListener('click', close);
    const search = modal.querySelector('#ictLinkSearch');
    const results = modal.querySelector('#ictLinkResults');
    const show = () => {
      const q = search.value.trim().toLowerCase();
      const list = allStudents
        .filter(s => !q || s.full_name.toLowerCase().includes(q) || s.admission_no.toLowerCase().includes(q))
        .sort((x, y) => (levelKey(y.class_name) === levelKey(a.class_name)) - (levelKey(x.class_name) === levelKey(a.class_name)) || x.full_name.localeCompare(y.full_name))
        .slice(0, 30);
      results.innerHTML = list.length ? list.map(s => `
        <div class="ict-link-row" data-adm="${escHtml(s.admission_no)}" style="padding:9px 18px;cursor:pointer;font-size:0.84rem;border-bottom:1px solid #f9fafb">
          <strong>${escHtml(s.full_name)}</strong> <span style="color:#9ca3af">— ${escHtml(s.class_name)} · ${escHtml(s.admission_no)}</span>
        </div>`).join('') : '<p style="padding:14px 18px;color:#9ca3af;font-size:0.82rem">No pupils found.</p>';
      results.querySelectorAll('.ict-link-row').forEach(row => row.addEventListener('click', () => { close(); window._ictLinkPupil(id, row.dataset.adm); }));
    };
    search.addEventListener('input', show);
    show();
    search.focus();
  };

  // Applications come from a public form, so every typed value is escaped.
  function applicationCardHtml(app) {
    const a = { ...app };
    ['pupil_full_name', 'class_name', 'parent_name', 'parent_phone', 'parent_email', 'notes'].forEach(k => { a[k] = a[k] ? escHtml(a[k]) : a[k]; });
    const ec = ENROLL_COLORS[a.enrollment_status] || ENROLL_COLORS.pending_approval;
    const pc = PAY_COLORS[a.payment_status] || PAY_COLORS.pending;
    const submitted = new Date(a.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

    return `
      <div style="border:1px solid #eef0f3;border-radius:12px;padding:16px 18px;margin-bottom:12px">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:10px">
          <div>
            <div style="font-weight:700;font-size:0.92rem;color:#111827">${esc(a.pupil_full_name)}</div>
            <div style="font-size:0.75rem;color:#6b7280">${esc(a.class_name)} · Submitted ${submitted}</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <span style="background:${ec.bg};color:${ec.color};padding:3px 10px;border-radius:20px;font-size:0.7rem;font-weight:700;white-space:nowrap">${ec.label}</span>
            <span style="background:${pc.bg};color:${pc.color};padding:3px 10px;border-radius:20px;font-size:0.7rem;font-weight:700;white-space:nowrap">${pc.label}</span>
          </div>
        </div>

        <div style="font-size:0.8rem;color:#374151;margin-bottom:14px;line-height:1.6">
          <strong>${esc(a.parent_name || 'Parent/Guardian')}</strong> · ${esc(a.parent_phone)}${a.parent_email ? ' · ' + esc(a.parent_email) : ''}
          ${a.notes ? `<div style="color:#9ca3af;font-size:0.75rem;margin-top:4px">"${esc(a.notes)}"</div>` : ''}
          <div style="margin-top:6px;font-size:0.78rem">Price: <strong>${fmt(pupilFee(a))}</strong>${a.custom_fee != null ? ' <span style="background:#ede9fe;color:#6d28d9;padding:1px 8px;border-radius:20px;font-size:0.68rem;font-weight:700">CUSTOM</span>' : ' <span style="color:#9ca3af">(standard)</span>'}</div>
          ${a.enrollment_status !== 'rejected' ? pupilLinkHtml(app) : ''}
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;border-top:1px solid #f3f4f6;padding-top:12px">
          ${a.enrollment_status === 'pending_approval' ? `
            <button class="btn btn-sm btn-primary" style="font-size:0.72rem" onclick="window._ictEnrollUpdate(${Number(a.id)},{enrollment_status:'approved'})">Approve</button>
            <button class="btn btn-sm btn-outline" style="font-size:0.72rem;color:#dc2626" onclick="window._ictEnrollUpdate(${Number(a.id)},{enrollment_status:'rejected'})">Reject</button>
          ` : ''}
          ${a.enrollment_status === 'approved' && a.payment_status !== 'paid' ? `
            <button class="btn btn-sm btn-outline" style="font-size:0.72rem" onclick="window._ictPracticalOpenPayModal(${Number(a.id)})">Record Payment</button>
          ` : ''}
          <button class="btn btn-sm btn-outline" style="font-size:0.72rem" onclick="window._ictSetPrice(${Number(a.id)})">✏️ Set Price</button>
          ${termsReady ? `<button class="btn btn-sm btn-outline" style="font-size:0.72rem" onclick="window._ictMoveTerm(${Number(a.id)})">Change Term</button>` : ''}
          ${termsReady && a.enrollment_status === 'approved' && NEXT_TERM[viewTerm] ? `<button class="btn btn-sm btn-outline" style="font-size:0.72rem" onclick="window._ictCarryOver([${Number(a.id)}])">+ Add to ${TERM_LABELS[NEXT_TERM[viewTerm]]}</button>` : ''}
          <button class="btn btn-sm btn-outline" style="font-size:0.72rem;color:#dc2626;margin-left:auto" onclick="window._ictEnrollDelete(${Number(a.id)})">Delete</button>
        </div>
      </div>`;
  }

  function render() {
    const pendingCount  = applications.filter(a => a.enrollment_status === 'pending_approval').length;
    const approvedCount = applications.filter(a => a.enrollment_status === 'approved').length;
    const paidCount     = applications.filter(a => a.payment_status === 'paid').length;

    const shownApps = filterStatus ? applications.filter(a => a.enrollment_status === filterStatus) : applications;
    const nextTerm = NEXT_TERM[viewTerm];

    const main = document.getElementById('ictEnrollMain');
    main.innerHTML = `
      <div id="ictTermTabs" role="tablist" style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:16px">
        ${Object.entries(TERM_LABELS).map(([t, label]) => `
          <button type="button" role="tab" aria-selected="${t === viewTerm}" data-term="${t}" style="cursor:pointer;border-radius:12px;padding:12px 6px;text-align:center;font-family:var(--font-heading);border:2px solid ${t === viewTerm ? 'var(--color-primary,#6b0f1a)' : '#e5e7eb'};background:${t === viewTerm ? 'var(--color-primary,#6b0f1a)' : '#fff'};color:${t === viewTerm ? '#fff' : '#374151'}">
            <span style="display:block;font-weight:700;font-size:0.9rem">${label}</span>
            <span style="display:block;font-size:0.72rem;opacity:0.85">${termCounts[t] ?? 0} application${termCounts[t] === 1 ? '' : 's'}${t === CUR_TERM ? ' · now' : ''}</span>
          </button>`).join('')}
      </div>
      ${termsReady ? '' : '<div style="background:#fef3c7;border:1px solid #fcd34d;color:#92400e;border-radius:10px;padding:12px 14px;font-size:0.82rem;margin-bottom:16px">The three terms are not separated yet. Run the one-time "ICT terms" SQL in Supabase, then refresh this page. Until then every application counts as First Term.</div>'}
      ${termsReady && nextTerm && approvedCount ? `
        <div style="background:#fff;border-radius:12px;box-shadow:0 1px 4px rgba(0,0,0,0.07);padding:12px 16px;margin-bottom:16px;display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:0.82rem;color:#374151">
          <span style="flex:1;min-width:200px">Pupils continuing in <strong>${TERM_LABELS[nextTerm]}</strong>? Copy them across so you can record their new payment.</span>
          <button class="btn btn-primary btn-sm" id="ictCarryAllBtn">Copy all ${approvedCount} approved to ${TERM_LABELS[nextTerm]}</button>
        </div>` : ''}
      <div style="overflow-x:auto;margin-bottom:20px;-webkit-overflow-scrolling:touch">
        <div style="display:grid;grid-template-columns:repeat(4,minmax(150px,1fr));gap:14px;min-width:600px">
          ${[
            { num: applications.length, label: 'Total Applications', color: '#1d4ed8', icon: '📋' },
            { num: pendingCount, label: 'Pending Approval', color: '#d97706', icon: '⏳' },
            { num: approvedCount, label: 'Approved', color: '#059669', icon: '✅' },
            { num: paidCount, label: 'Fee Paid', color: '#7c3aed', icon: '💳' }
          ].map(s => `
            <div style="background:#fff;border-radius:12px;padding:16px 18px;box-shadow:0 1px 4px rgba(0,0,0,0.07);border-left:4px solid ${s.color}">
              <div style="font-size:1.3rem;margin-bottom:6px">${s.icon}</div>
              <div style="font-family:var(--font-heading);font-size:1.6rem;font-weight:700;color:#111827">${esc(s.num)}</div>
              <div style="font-size:0.75rem;color:#6b7280">${s.label}</div>
            </div>`).join('')}
        </div>
      </div>

      <div style="background:#fff;border-radius:12px;box-shadow:0 1px 4px rgba(0,0,0,0.07);padding:18px 20px;margin-bottom:20px">
        <div style="font-size:0.75rem;color:#6b7280;margin-bottom:4px">ICT Practical Programme Fee (per term) — the after-school coding/ICT club</div>
        <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap">
          <div style="font-family:var(--font-heading);font-size:1.4rem;font-weight:700;color:#111827" id="ictFeeDisplay">${fmt(fee)}</div>
          ${isIctAdmin ? `
            <div style="display:flex;gap:8px;align-items:center;margin-left:auto">
              <input type="number" id="ictFeeInput" class="form-control" style="width:140px" value="${fee}" min="0" step="500">
              <button class="btn btn-primary btn-sm" id="ictFeeSaveBtn">Save Fee</button>
            </div>` : ''}
        </div>
      </div>

      <div style="background:#fff;border-radius:12px;box-shadow:0 1px 4px rgba(0,0,0,0.07);padding:18px 20px;margin-bottom:20px">
        <div style="font-family:var(--font-heading);font-weight:700;font-size:0.95rem;color:#111827;margin-bottom:4px">Practical Programme Fee Report — ${TERM_LABELS[viewTerm]}</div>
        <p style="font-size:0.78rem;color:#6b7280;margin-bottom:14px">Who has paid the ICT Practical Programme fee (the after-school club — click "Record Payment" on an application below to add one). This is separate from the ICT/Portal Fee report further down.</p>
        <div id="ictPracticalReportStats" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-bottom:14px"></div>
        <input type="text" id="ictPracticalReportSearch" class="form-control" placeholder="Search name or class…" style="margin-bottom:12px">
        <div id="ictPracticalReportList" style="max-height:240px;overflow-y:auto;margin-bottom:16px"></div>
        <div style="font-size:0.82rem;font-weight:700;color:#111827;margin-bottom:8px;padding-top:8px;border-top:1px solid #f3f4f6">Recorded Payments <span style="font-weight:400;color:#9ca3af">(edit or delete a wrongly-recorded one here)</span></div>
        <div id="ictPracticalReportTransactions" style="max-height:240px;overflow-y:auto"></div>
      </div>

      <div style="background:#fff;border-radius:12px;box-shadow:0 1px 4px rgba(0,0,0,0.07);padding:18px 20px;margin-bottom:20px">
        <div style="font-family:var(--font-heading);font-weight:700;font-size:0.95rem;color:#111827;margin-bottom:4px">Record ICT / Portal Fee Payment</div>
        <p style="font-size:0.78rem;color:#6b7280;margin-bottom:16px">This is the separate termly website/results-portal fee every pupil pays (not the Practical Programme fee above) — required, along with the rest of a pupil's fees, before their results unlock for parents. Edit the amount on the <a href="fees.html" style="color:var(--color-primary,#6b0f1a)">Fee Schedule</a> page.</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:12px">
          <div class="form-group" style="position:relative">
            <label>Pupil</label>
            <input type="text" id="ictPayPupilSearch" class="form-control" placeholder="Search name or admission no…" autocomplete="off">
            <div id="ictPayPupilResults" style="display:none;position:absolute;top:100%;left:0;right:0;background:#fff;border:1px solid #e5e7eb;border-radius:8px;box-shadow:0 4px 12px rgba(0,0,0,0.1);max-height:220px;overflow-y:auto;z-index:10"></div>
          </div>
          <div class="form-group">
            <label>Term</label>
            <select id="ictPayTerm" class="form-control">
              <option value="term1" ${viewTerm === 'term1' ? 'selected' : ''}>First Term</option>
              <option value="term2" ${viewTerm === 'term2' ? 'selected' : ''}>Second Term</option>
              <option value="term3" ${viewTerm === 'term3' ? 'selected' : ''}>Third Term</option>
            </select>
          </div>
          <div class="form-group">
            <label>Amount (₦)</label>
            <input type="number" id="ictPayAmount" class="form-control" min="0">
          </div>
          <div class="form-group">
            <label>Payment Method</label>
            <select id="ictPayMethod" class="form-control">
              <option value="Cash">Cash</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="POS">POS</option>
              <option value="Online">Online</option>
            </select>
          </div>
        </div>
        <div id="ictPaySelectedPupil" style="font-size:0.8rem;color:#374151;margin-bottom:12px"></div>
        <div id="ictPayError" style="display:none;background:#fef2f2;border:1px solid #fca5a5;color:#dc2626;border-radius:8px;padding:8px 12px;font-size:0.8rem;margin-bottom:12px"></div>
        <button class="btn btn-primary btn-sm" id="ictPaySubmitBtn">Record Payment</button>
      </div>

      <div style="background:#fff;border-radius:12px;box-shadow:0 1px 4px rgba(0,0,0,0.07);padding:18px 20px;margin-bottom:20px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:4px">
          <span style="font-family:var(--font-heading);font-weight:700;font-size:0.95rem;color:#111827">ICT / Portal Fee Report</span>
          <span style="display:flex;gap:8px;align-items:center">
          <button type="button" class="btn btn-outline btn-sm" id="ictPrintOwingBtn" style="font-size:0.75rem">&#128424; Print Owing List</button>
          <select id="ictReportTerm" class="form-control" style="width:auto">
            <option value="term1" ${viewTerm === 'term1' ? 'selected' : ''}>First Term</option>
            <option value="term2" ${viewTerm === 'term2' ? 'selected' : ''}>Second Term</option>
            <option value="term3" ${viewTerm === 'term3' ? 'selected' : ''}>Third Term</option>
          </select>
          </span>
        </div>
        <p style="font-size:0.78rem;color:#6b7280;margin-bottom:14px">Who has and hasn't paid the ICT/Portal Fee this term — this money doesn't go through the school account, so it's kept separate from Finance Reports.</p>
        <div id="ictReportStats" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-bottom:14px"></div>
        <input type="text" id="ictReportSearch" class="form-control" placeholder="Search name or admission no…" style="margin-bottom:12px">
        <div id="ictReportList" style="max-height:280px;overflow-y:auto;margin-bottom:16px"></div>
        <div style="font-size:0.82rem;font-weight:700;color:#111827;margin-bottom:8px;padding-top:8px;border-top:1px solid #f3f4f6">Recorded Payments <span style="font-weight:400;color:#9ca3af">(delete a wrongly-recorded one here)</span></div>
        <div id="ictReportTransactions" style="max-height:280px;overflow-y:auto"></div>
      </div>

      <div style="background:#fff;border-radius:12px;box-shadow:0 1px 4px rgba(0,0,0,0.07);padding:18px 20px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:6px">
          <span style="font-family:var(--font-heading);font-weight:700;font-size:0.95rem;color:#111827">Applications — ${TERM_LABELS[viewTerm]}</span>
          <button class="btn btn-primary btn-sm" id="ictAddApplicationBtn">+ Add Application</button>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:16px" id="ictFilterTabs">
          ${['', 'pending_approval', 'approved', 'rejected'].map(s => `
            <button data-status="${s}" class="btn btn-sm ${filterStatus === s ? 'btn-primary' : 'btn-outline'}" style="font-size:0.72rem">
              ${s === '' ? 'All' : ENROLL_COLORS[s].label}
            </button>`).join('')}
        </div>

        <div>
          ${shownApps.length
            ? shownApps.map(applicationCardHtml).join('')
            : `<p style="text-align:center;color:#9ca3af;padding:24px;font-size:0.85rem">No ${filterStatus ? ENROLL_COLORS[filterStatus].label.toLowerCase() + ' ' : ''}applications for ${TERM_LABELS[viewTerm]} yet.</p>`}
        </div>
      </div>
    `;

    document.querySelectorAll('#ictFilterTabs [data-status]').forEach(btn => {
      btn.addEventListener('click', async () => {
        filterStatus = btn.dataset.status;
        render();
      });
    });

    document.querySelectorAll('#ictTermTabs [data-term]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (btn.dataset.term === viewTerm) return;
        const before = viewTerm;
        viewTerm = ictReportTerm = btn.dataset.term;
        try { await loadAll(); } catch (e) { viewTerm = ictReportTerm = before; alert('Could not load that term: ' + e.message); return; }
        render();
      });
    });
    document.getElementById('ictCarryAllBtn')?.addEventListener('click', () => window._ictCarryOver(null));

    document.getElementById('ictFeeSaveBtn')?.addEventListener('click', async () => {
      const input = document.getElementById('ictFeeInput');
      const newFee = Number(input.value);
      try {
        await window.RCA_API.call('/settings/payment', { method: 'PUT', body: { ict_practical_fee: newFee } });
        fee = newFee;
        document.getElementById('ictFeeDisplay').textContent = fmt(fee);
      } catch (e) {
        alert('Could not save fee: ' + e.message);
      }
    });

    document.getElementById('ictAddApplicationBtn')?.addEventListener('click', openAddApplicationModal);

    wireIctFeePaymentForm();
    wireIctFeeReport();
    wireIctPracticalReport();
  }

  /* ============================================
     PRACTICAL PROGRAMME FEE REPORT — who's paid, who hasn't, plus the
     raw transaction list for deleting a wrongly-recorded payment.
     ============================================ */
  let ictPracticalReportSearch = '';
  let practicalTransactions = [];

  /* ---- Copy pupils into the next term / move one to another term ---- */
  window._ictCarryOver = async function (ids) {
    const to = NEXT_TERM[viewTerm];
    if (!to) return;
    const one = ids && applications.find(a => a.id === ids[0]);
    if (!confirm(`Add ${one ? one.pupil_full_name : 'all approved pupils'} to ${TERM_LABELS[to]}? They will show there as not yet paid. ${TERM_LABELS[viewTerm]} stays as it is.`)) return;
    let r;
    try {
      r = await window.RCA_API.call('/ict-enrollments/carry-over', { method: 'POST', body: { from: viewTerm, to, ...(ids ? { ids } : {}) } });
      await loadAll();
    } catch (e) { alert('Could not add to ' + TERM_LABELS[to] + ': ' + e.message); return; }
    render();
    alert(`${r.added} pupil${r.added === 1 ? '' : 's'} added to ${TERM_LABELS[to]}.${r.skipped ? ` ${r.skipped} skipped (already there, or no longer in school).` : ''}`);
  };

  window._ictMoveTerm = function (id) {
    const a = applications.find(x => x.id === id);
    if (!a) return;
    const modal = openSmallModal(`
      <h3 style="margin-bottom:4px;color:var(--color-primary);font-size:1rem">Change Term</h3>
      <p style="font-size:0.8rem;color:#6b7280;margin-bottom:16px">Use this if ${escHtml(a.pupil_full_name)}'s application is under the wrong term. Any payment recorded on it moves too.</p>
      <div class="form-group"><label>Term</label>
        <select id="ictMoveTermSel" class="form-control">${Object.entries(TERM_LABELS).map(([t, l]) => `<option value="${t}" ${t === viewTerm ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div style="display:flex;gap:10px">
        <button class="btn btn-outline" style="flex:1" data-cancel>Cancel</button>
        <button class="btn btn-primary" style="flex:1" id="ictMoveTermSave">Save</button>
      </div>`);
    modal.querySelector('#ictMoveTermSave').addEventListener('click', async () => {
      const term = modal.querySelector('#ictMoveTermSel').value;
      if (term !== viewTerm) {
        try { await window.RCA_API.call(`/ict-enrollments/${id}`, { method: 'PUT', body: { term } }); await loadAll(); }
        catch (e) { alert('Could not change the term: ' + e.message); return; }
      }
      modal.remove();
      render();
    });
  };

  // Small shared modal shell for the Set Price / Edit Payment dialogs.
  function openSmallModal(innerHtml) {
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;top:0;right:0;bottom:0;left:0;background:rgba(0,0,0,0.5);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px';
    modal.innerHTML = `<div style="background:#fff;border-radius:16px;width:100%;max-width:420px;padding:26px;box-shadow:0 20px 60px rgba(0,0,0,0.3)">${innerHtml}</div>`;
    document.body.appendChild(modal);
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
    modal.querySelector('[data-cancel]')?.addEventListener('click', () => modal.remove());
    return modal;
  }

  /* ---- Set a pupil's own Practical Programme price ---- */
  window._ictSetPrice = function(enrollmentId) {
    const a = applications.find(x => x.id === enrollmentId);
    if (!a) return;
    const modal = openSmallModal(`
      <h3 style="margin-bottom:4px;color:var(--color-primary);font-size:1rem">Set Practical Programme Price</h3>
      <p style="font-size:0.8rem;color:#6b7280;margin-bottom:16px">${escHtml(a.pupil_full_name)} — standard fee is ${fmt(fee)}</p>
      <div class="form-group">
        <label>Custom price for this pupil (₦)</label>
        <input type="number" id="ictCustomFeeInput" class="form-control" min="0" step="500" value="${a.custom_fee != null ? Number(a.custom_fee) : ''}" placeholder="e.g. 15000">
      </div>
      <div id="ictCustomFeeError" style="display:none;background:#fef2f2;border:1px solid #fca5a5;color:#dc2626;border-radius:8px;padding:8px 12px;font-size:0.8rem;margin-bottom:12px"></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-outline" style="flex:1" data-cancel>Cancel</button>
        ${a.custom_fee != null ? '<button class="btn btn-outline" style="flex:1" id="ictCustomFeeReset">Use Standard Fee</button>' : ''}
        <button class="btn btn-primary" style="flex:1" id="ictCustomFeeSave">Save Price</button>
      </div>`);

    async function save(value) {
      const errorBox = modal.querySelector('#ictCustomFeeError');
      try {
        await window.RCA_API.call(`/ict-enrollments/${enrollmentId}/fee`, { method: 'PATCH', body: { custom_fee: value } });
      } catch (e) {
        errorBox.textContent = e.message;
        errorBox.style.display = 'block';
        return;
      }
      modal.remove();
      await loadAll();
      render();
    }
    modal.querySelector('#ictCustomFeeSave').addEventListener('click', () => {
      const v = modal.querySelector('#ictCustomFeeInput').value.trim();
      if (v === '' || Number(v) < 0) {
        const errorBox = modal.querySelector('#ictCustomFeeError');
        errorBox.textContent = 'Enter a price, or use "Use Standard Fee" to remove a custom price.';
        errorBox.style.display = 'block';
        return;
      }
      save(Number(v));
    });
    modal.querySelector('#ictCustomFeeReset')?.addEventListener('click', () => save(null));
  };

  /* ---- Edit a recorded Practical Programme payment ---- */
  window._ictPracticalPaymentEdit = function(paymentId) {
    const t = practicalTransactions.find(x => x.id === paymentId);
    if (!t) return;
    const methods = ['Cash', 'Bank Transfer', 'POS', 'Online'];
    const modal = openSmallModal(`
      <h3 style="margin-bottom:4px;color:var(--color-primary);font-size:1rem">Edit Payment</h3>
      <p style="font-size:0.8rem;color:#6b7280;margin-bottom:16px">${escHtml(t.pupil_full_name)} — Practical Programme</p>
      <div class="form-group"><label>Amount (₦)</label>
        <input type="number" id="ictEditPayAmount" class="form-control" min="0" value="${Number(t.amount)}"></div>
      <div class="form-group"><label>Payment Date</label>
        <input type="date" id="ictEditPayDate" class="form-control" value="${String(t.payment_date || '').slice(0, 10)}"></div>
      <div class="form-group"><label>Payment Method</label>
        <select id="ictEditPayMethod" class="form-control">
          ${methods.map(m => `<option value="${m}" ${t.payment_method === m ? 'selected' : ''}>${m}</option>`).join('')}
        </select></div>
      <div class="form-group"><label>Reference (optional)</label>
        <input type="text" id="ictEditPayRef" class="form-control" value="${escHtml(t.reference || '')}"></div>
      <div id="ictEditPayError" style="display:none;background:#fef2f2;border:1px solid #fca5a5;color:#dc2626;border-radius:8px;padding:8px 12px;font-size:0.8rem;margin-bottom:12px"></div>
      <div style="display:flex;gap:10px">
        <button class="btn btn-outline" style="flex:1" data-cancel>Cancel</button>
        <button class="btn btn-primary" style="flex:1" id="ictEditPaySave">Save Changes</button>
      </div>`);

    modal.querySelector('#ictEditPaySave').addEventListener('click', async () => {
      const errorBox = modal.querySelector('#ictEditPayError');
      const amount = Number(modal.querySelector('#ictEditPayAmount').value);
      if (!amount || amount <= 0) {
        errorBox.textContent = 'Please enter a valid amount.';
        errorBox.style.display = 'block';
        return;
      }
      try {
        await window.RCA_API.call(`/ict-enrollments/payments/${paymentId}`, {
          method: 'PUT',
          body: {
            amount,
            payment_date: modal.querySelector('#ictEditPayDate').value || undefined,
            payment_method: modal.querySelector('#ictEditPayMethod').value,
            reference: modal.querySelector('#ictEditPayRef').value.trim()
          }
        });
      } catch (e) {
        errorBox.textContent = 'Could not save: ' + e.message;
        errorBox.style.display = 'block';
        return;
      }
      modal.remove();
      await loadAll();
      render();
    });
  };

  async function loadAndRenderIctPracticalReport() {
    const statsBox = document.getElementById('ictPracticalReportStats');
    const listBox  = document.getElementById('ictPracticalReportList');
    const txBox    = document.getElementById('ictPracticalReportTransactions');
    if (!statsBox || !listBox) return;

    listBox.innerHTML = '<p style="text-align:center;color:#9ca3af;padding:20px;font-size:0.85rem">Loading…</p>';

    let data;
    try {
      data = await window.RCA_API.call('/ict-enrollments/payments-report?' + new URLSearchParams({ term: viewTerm }));
    } catch (e) {
      listBox.innerHTML = `<p style="text-align:center;color:#dc2626;padding:20px;font-size:0.85rem">Could not load report: ${escHtml(e.message)}</p>`;
      return;
    }

    statsBox.innerHTML = [
      { num: data.paid_count, label: 'Paid', color: '#059669' },
      { num: data.unpaid_count, label: 'Unpaid / Partial', color: '#dc2626' },
      { num: fmt(data.total_collected), label: 'Collected', color: '#7c3aed' }
    ].map(s => `
      <div style="background:#f9fafb;border-radius:10px;padding:12px 14px;border-left:4px solid ${s.color}">
        <div style="font-family:var(--font-heading);font-size:1.2rem;font-weight:700;color:#111827">${esc(s.num)}</div>
        <div style="font-size:0.72rem;color:#6b7280">${s.label}</div>
      </div>`).join('');

    const q = ictPracticalReportSearch.toLowerCase();
    const pupils = q
      ? data.pupils.filter(p => p.pupil_full_name.toLowerCase().includes(q) || p.class_name.toLowerCase().includes(q))
      : data.pupils;

    listBox.innerHTML = pupils.length
      ? pupils.map(p => {
          const c = p.status === 'paid' ? { bg: '#d1fae5', color: '#065f46', label: 'Paid' }
                  : p.status === 'partial' ? { bg: '#fef3c7', color: '#92400e', label: 'Partial' }
                  : { bg: '#fee2e2', color: '#991b1b', label: 'Unpaid' };
          return `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid #f3f4f6">
              <div style="min-width:0">
                <div style="font-size:0.82rem;font-weight:600;color:#111827;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escHtml(p.pupil_full_name)}</div>
                <div style="font-size:0.72rem;color:#9ca3af">${escHtml(p.class_name)} · ${fmt(p.amount_paid)} of ${fmt(p.fee_amount ?? data.fee_amount)}${p.custom_fee ? ' <span style="color:#6d28d9;font-weight:700">(custom price)</span>' : ''}</div>
              </div>
              <span style="background:${c.bg};color:${c.color};padding:3px 10px;border-radius:20px;font-size:0.7rem;font-weight:700;white-space:nowrap">${c.label}</span>
            </div>`;
        }).join('')
      : '<p style="text-align:center;color:#9ca3af;padding:20px;font-size:0.85rem">No applications found.</p>';

    practicalTransactions = data.transactions || [];
    if (txBox) {
      txBox.innerHTML = data.transactions.length
        ? data.transactions.map(t => `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid #f3f4f6">
              <div style="min-width:0">
                <div style="font-size:0.82rem;font-weight:600;color:#111827;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escHtml(t.pupil_full_name)} — ${fmt(t.amount)}</div>
                <div style="font-size:0.72rem;color:#9ca3af">${escHtml(t.class_name)} · ${new Date(t.payment_date).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}${t.payment_method ? ' · ' + escHtml(t.payment_method) : ''}</div>
              </div>
              <span style="display:flex;gap:6px;flex-shrink:0">
                <button class="btn btn-sm btn-outline" style="font-size:0.7rem" onclick="window._ictPracticalPaymentEdit(${Number(t.id)})">Edit</button>
                <button class="btn btn-sm btn-outline" style="font-size:0.7rem;color:#dc2626" onclick="window._ictPracticalPaymentDelete(${Number(t.id)})">Delete</button>
              </span>
            </div>`).join('')
        : '<p style="text-align:center;color:#9ca3af;padding:20px;font-size:0.85rem">No payments recorded yet.</p>';
    }
  }

  window._ictPracticalPaymentDelete = async function(paymentId) {
    const pupilName = practicalTransactions.find(t => t.id === paymentId)?.pupil_full_name || 'this pupil';
    if (!confirm(`Delete this Practical Programme payment for ${pupilName}? This cannot be undone.`)) return;
    try {
      await window.RCA_API.call(`/ict-enrollments/payments/${paymentId}`, { method: 'DELETE' });
    } catch (e) {
      alert('Could not delete payment: ' + e.message);
      return;
    }
    await loadAll();
    render();
  };

  function wireIctPracticalReport() {
    const searchInput = document.getElementById('ictPracticalReportSearch');
    if (!searchInput) return;
    searchInput.value = ictPracticalReportSearch;

    let searchTimer;
    searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        ictPracticalReportSearch = searchInput.value.trim();
        loadAndRenderIctPracticalReport();
      }, 300);
    });

    loadAndRenderIctPracticalReport();
  }

  /* ============================================
     RECORD PRACTICAL PROGRAMME PAYMENT — opened from an application
     card's "Record Payment" button.
     ============================================ */
  window._ictPracticalOpenPayModal = function(enrollmentId) {
    const enrollment = applications.find(x => x.id === enrollmentId);
    if (!enrollment) return;
    const pupilName = escHtml(enrollment.pupil_full_name);
    const fee = pupilFee(enrollment); // this pupil's price (custom or standard)
    const modal = document.createElement('div');
    modal.className = 'ft-ov';
    const initials = String(enrollment.pupil_full_name || '').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join('').toUpperCase();
    modal.innerHTML = `
      <div class="ft-box" role="dialog" aria-modal="true" aria-label="Record Practical Programme payment">
        <div class="ft-head">
          <div class="ft-mono" aria-hidden="true">${escHtml(initials)}</div>
          <div style="min-width:0"><div class="ft-title">Practical Programme fee</div>
            <div class="ft-who">${pupilName} · ${escHtml(TERM_LABELS[viewTerm])}</div></div>
          <button type="button" class="ft-x" id="ictPracticalPayX" aria-label="Close">&#10005;</button>
        </div>
        <div class="ft-body">
          <div class="ft-note">Fee for this pupil: <b>${escHtml(fmt(fee))}</b>. This is the after-school club fee, not the ICT / Portal Fee.</div>
          <div class="ft-step"><span class="ft-n">1</span> How much was paid?</div>
          <label for="ictPracticalPayAmount">Amount (₦)</label>
          <input type="number" id="ictPracticalPayAmount" class="form-control" value="${Number(fee) || 0}" min="0">
          <div class="ft-step"><span class="ft-n">2</span> How was it paid?</div>
          <label for="ictPracticalPayMethod">Payment method</label>
          <select id="ictPracticalPayMethod" class="form-control">
            <option value="Cash">Cash</option>
            <option value="Bank Transfer">Bank Transfer</option>
            <option value="POS">POS</option>
            <option value="Online">Online</option>
          </select>
          <div id="ictPracticalPayError" class="ft-err"></div>
          <div class="ft-acts">
            <button type="button" class="btn btn-outline" id="ictPracticalPayCancelBtn">Cancel</button>
            <button type="button" class="btn btn-primary" id="ictPracticalPaySaveBtn">Record</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(modal);

    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
    document.getElementById('ictPracticalPayCancelBtn').addEventListener('click', () => modal.remove());
    document.getElementById('ictPracticalPayX').addEventListener('click', () => modal.remove());
    document.getElementById('ictPracticalPaySaveBtn').addEventListener('click', async () => {
      const errorBox = document.getElementById('ictPracticalPayError');
      const amount = Number(document.getElementById('ictPracticalPayAmount').value);
      if (!amount || amount <= 0) {
        errorBox.textContent = 'Please enter a valid amount.';
        errorBox.style.display = 'block';
        return;
      }

      try {
        await window.RCA_API.call(`/ict-enrollments/${enrollmentId}/payments`, {
          method: 'POST',
          body: { amount, payment_method: document.getElementById('ictPracticalPayMethod').value }
        });
      } catch (e) {
        errorBox.textContent = 'Could not record payment: ' + e.message;
        errorBox.style.display = 'block';
        return;
      }

      modal.remove();
      await loadAll();
      render();
    });
  };

  /* ============================================
     ICT / PORTAL FEE REPORT — who's paid, who hasn't
     ============================================ */
  let ictReportTerm = viewTerm;
  let ictReportSearch = '';

  async function loadAndRenderIctFeeReport() {
    const statsBox = document.getElementById('ictReportStats');
    const listBox  = document.getElementById('ictReportList');
    if (!statsBox || !listBox) return;

    listBox.innerHTML = '<p style="text-align:center;color:#9ca3af;padding:20px;font-size:0.85rem">Loading…</p>';

    let data;
    try {
      const qs = new URLSearchParams({ term: ictReportTerm });
      if (ictReportSearch) qs.set('search', ictReportSearch);
      data = await window.RCA_API.call('/payments/ict-fee-report?' + qs.toString());
    } catch (e) {
      listBox.innerHTML = `<p style="text-align:center;color:#dc2626;padding:20px;font-size:0.85rem">Could not load report: ${escHtml(e.message)}</p>`;
      return;
    }

    statsBox.innerHTML = [
      { num: data.paid_count, label: 'Paid', color: '#059669' },
      { num: data.unpaid_count, label: 'Unpaid', color: '#dc2626' },
      { num: fmt(data.total_collected), label: 'Collected', color: '#7c3aed' }
    ].map(s => `
      <div style="background:#f9fafb;border-radius:10px;padding:12px 14px;border-left:4px solid ${s.color}">
        <div style="font-family:var(--font-heading);font-size:1.2rem;font-weight:700;color:#111827">${esc(s.num)}</div>
        <div style="font-size:0.72rem;color:#6b7280">${s.label}</div>
      </div>`).join('');

    listBox.innerHTML = data.pupils.length
      ? data.pupils.map(p => {
          const c = p.status === 'paid' ? { bg: '#d1fae5', color: '#065f46', label: 'Paid' }
                  : p.status === 'partial' ? { bg: '#fef3c7', color: '#92400e', label: 'Partial' }
                  : { bg: '#fee2e2', color: '#991b1b', label: 'Unpaid' };
          return `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid #f3f4f6">
              <div style="min-width:0">
                <div style="font-size:0.82rem;font-weight:600;color:#111827;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.full_name)}</div>
                <div style="font-size:0.72rem;color:#9ca3af">${esc(p.class_name)} · ${esc(p.admission_no)}</div>
              </div>
              <span style="background:${c.bg};color:${c.color};padding:3px 10px;border-radius:20px;font-size:0.7rem;font-weight:700;white-space:nowrap">${c.label}</span>
            </div>`;
        }).join('')
      : '<p style="text-align:center;color:#9ca3af;padding:20px;font-size:0.85rem">No pupils found.</p>';

    const txBox = document.getElementById('ictReportTransactions');
    if (txBox) {
      txBox.innerHTML = data.transactions.length
        ? data.transactions.map(t => `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid #f3f4f6">
              <div style="min-width:0">
                <div style="font-size:0.82rem;font-weight:600;color:#111827;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(t.full_name)} — ${fmt(t.amount)}</div>
                <div style="font-size:0.72rem;color:#9ca3af">${esc(t.class_name)} · ${esc(t.admission_no)} · ${new Date(t.payment_date).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})} · ${esc(t.payment_method)}</div>
              </div>
              <button class="btn btn-sm btn-outline" style="font-size:0.7rem;color:#dc2626;flex-shrink:0" data-name="${esc(t.full_name)}" onclick="window._ictFeePaymentDelete(${Number(t.id)}, this.dataset.name)">Delete</button>
            </div>`).join('')
        : '<p style="text-align:center;color:#9ca3af;padding:20px;font-size:0.85rem">No payments recorded yet.</p>';
    }
  }

  window._ictFeePaymentDelete = async function(id, pupilName) {
    const reason = prompt(`Reason for voiding this ICT fee payment for ${pupilName}? (required — the record stays in the audit history, it just stops counting toward what they've paid)`);
    if (!reason || !reason.trim()) return;
    try {
      await window.RCA_API.call(`/payments/${id}`, { method: 'DELETE', body: { reason: reason.trim() } });
    } catch (e) {
      alert('Could not void payment: ' + e.message);
      return;
    }
    loadAndRenderIctFeeReport();
  };

  function wireIctFeeReport() {
    const termSelect = document.getElementById('ictReportTerm');
    const searchInput = document.getElementById('ictReportSearch');
    if (!termSelect) return;

    // Branded "Outstanding ICT / Portal Fee Report" (finance-print.js) of
    // everyone who hasn't fully paid this term — the whole school, not
    // just the current search, grouped by class.
    document.getElementById('ictPrintOwingBtn')?.addEventListener('click', async () => {
      const win = window.RCA_PRINT.prepare();
      if (!win) return;
      try {
        const data = await window.RCA_API.call('/payments/ict-fee-report?' + new URLSearchParams({ term: ictReportTerm }));
        const rows = (data.pupils || [])
          .filter(p => p.status !== 'paid')
          .map(p => ({
            ...p,
            grand_total: p.ict_fee_amount,
            balance: Math.max(Number(p.ict_fee_amount || 0) - Number(p.amount_paid || 0), 0)
          }))
          .sort((a, b) => a.class_name.localeCompare(b.class_name) || a.full_name.localeCompare(b.full_name));
        window.RCA_PRINT.outstanding({
          title: 'Outstanding ICT / Portal Fee Report',
          subtitle: 'Pupils Yet to Fully Pay the ICT / Portal Fee',
          termLabel: TERM_LABELS[ictReportTerm],
          session: feeSchedule[0]?.session_label || window.RCA_CONFIG?.SESSION,
          rows,
          win
        });
      } catch (e) {
        win.close();
        alert('Could not load the ICT fee report: ' + e.message);
      }
    });

    termSelect.value = ictReportTerm;
    searchInput.value = ictReportSearch;

    termSelect.addEventListener('change', () => {
      ictReportTerm = termSelect.value;
      loadAndRenderIctFeeReport();
    });

    let searchTimer;
    searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        ictReportSearch = searchInput.value.trim();
        loadAndRenderIctFeeReport();
      }, 300);
    });

    loadAndRenderIctFeeReport();
  }

  /* ============================================
     RECORD ICT / PORTAL FEE PAYMENT
     ============================================ */
  let selectedPupil = null;

  function ictFeeAmountForTerm(term) {
    const sched = feeSchedule.find(t => t.term === term);
    return sched ? Number(sched.ict_fee || 0) : 0;
  }

  function wireIctFeePaymentForm() {
    const searchInput  = document.getElementById('ictPayPupilSearch');
    const resultsBox   = document.getElementById('ictPayPupilResults');
    const termSelect   = document.getElementById('ictPayTerm');
    const amountInput  = document.getElementById('ictPayAmount');
    const selectedInfo = document.getElementById('ictPaySelectedPupil');
    const errorBox     = document.getElementById('ictPayError');
    const submitBtn    = document.getElementById('ictPaySubmitBtn');
    if (!searchInput) return;

    selectedPupil = null;
    amountInput.value = ictFeeAmountForTerm(termSelect.value);
    const attemptTracker = window.RCA_PAYMENT.createAttempt();

    searchInput.addEventListener('input', () => {
      const q = searchInput.value.trim().toLowerCase();
      selectedPupil = null;
      selectedInfo.textContent = '';
      if (!q) { resultsBox.style.display = 'none'; return; }

      const matches = allStudents.filter(s =>
        s.full_name.toLowerCase().includes(q) || s.admission_no.toLowerCase().includes(q)
      ).slice(0, 8);

      if (!matches.length) {
        resultsBox.innerHTML = '<div style="padding:10px 12px;font-size:0.8rem;color:#9ca3af">No pupils found.</div>';
        resultsBox.style.display = 'block';
        return;
      }

      resultsBox.innerHTML = matches.map(s => `
        <div class="ict-pay-result" data-adm="${esc(s.admission_no)}" style="padding:8px 12px;font-size:0.82rem;cursor:pointer;border-bottom:1px solid #f3f4f6">
          <strong>${esc(s.full_name)}</strong> <span style="color:#9ca3af">— ${esc(s.class_name)} · ${esc(s.admission_no)}</span>
        </div>`).join('');
      resultsBox.style.display = 'block';

      resultsBox.querySelectorAll('.ict-pay-result').forEach(row => {
        row.addEventListener('click', () => {
          const s = allStudents.find(x => x.admission_no === row.dataset.adm);
          selectedPupil = s;
          searchInput.value = `${esc(s.full_name)} (${esc(s.admission_no)})`;
          selectedInfo.textContent = `Selected: ${esc(s.full_name)} — ${esc(s.class_name)}`;
          resultsBox.style.display = 'none';
        });
      });
    });

    document.addEventListener('click', (e) => {
      if (!resultsBox.contains(e.target) && e.target !== searchInput) resultsBox.style.display = 'none';
    });

    termSelect.addEventListener('change', () => {
      amountInput.value = ictFeeAmountForTerm(termSelect.value);
    });

    submitBtn.addEventListener('click', async () => {
      errorBox.style.display = 'none';

      if (!selectedPupil) {
        errorBox.textContent = 'Please search for and select a pupil first.';
        errorBox.style.display = 'block';
        return;
      }
      const amount = Number(amountInput.value);
      if (!amount || amount <= 0) {
        errorBox.textContent = 'Please enter a valid amount.';
        errorBox.style.display = 'block';
        return;
      }

      const pupil = selectedPupil;
      const term = termSelect.value;
      const method = document.getElementById('ictPayMethod').value;
      const attempt = attemptTracker.begin([pupil.admission_no, term, amount, method]);

      window.RCA_PAYMENT.setBusy(submitBtn, true);
      try {
        await window.RCA_PAYMENT.savePayment({
          admission_no: pupil.admission_no,
          amount,
          fee_type: 'ict_fee',
          term,
          payment_method: method,
          reference: attempt.receiptNo
        }, attempt.isRetry);
      } catch (e) {
        window.RCA_PAYMENT.setBusy(submitBtn, false);
        window.RCA_PAYMENT.showSaveError(errorBox, e.message, () => submitBtn.click());
        return;
      }
      attemptTracker.done();

      // The save is confirmed; only the status chip depends on this lookup.
      let balance = Math.max(ictFeeAmountForTerm(term) - amount, 0);
      try {
        const qs = new URLSearchParams({ admission_no: pupil.admission_no, term });
        balance = (await window.RCA_API.call('/payments/lookup?' + qs.toString())).ict_fee_balance;
      } catch (e) { /* keep the estimate from this payment alone */ }

      selectedPupil = null;
      searchInput.value = '';
      selectedInfo.textContent = '✅ Payment recorded.';
      window.RCA_PAYMENT.setBusy(submitBtn, false);
      loadAndRenderIctFeeReport();
      sessionStorage.setItem('rca_last_receipt', JSON.stringify({ admission_no: pupil.admission_no, term, receipt_no: attempt.receiptNo }));
      window.showPaymentSuccess({
        amount,
        studentName: pupil.full_name,
        className: pupil.class_name,
        receiptNo: attempt.receiptNo,
        term,
        status: balance > 0 ? 'partial' : 'paid',
        balance
      });
    });
  }

  /* ============================================
     ADD APPLICATION — for pupils who ask to join in person/by phone
     rather than through the public website form. Same backend route
     (POST /ict-enrollments) — it doesn't require login either way.
     ============================================ */
  function openAddApplicationModal() {
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;top:0;right:0;bottom:0;left:0;background:rgba(0,0,0,0.5);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px';
    modal.innerHTML = `
      <div style="background:#fff;border-radius:16px;width:100%;max-width:560px;max-height:90vh;overflow-y:auto;padding:28px 32px;box-shadow:0 20px 60px rgba(0,0,0,0.3)">
        <h3 style="margin-bottom:16px;color:var(--color-primary);font-size:1rem">Add ICT Enrollment Application — ${TERM_LABELS[viewTerm]}</h3>
        <div class="form-group">
          <label>Pupil's Full Name *</label>
          <input type="text" id="ictAddPupilName" class="form-control">
        </div>
        <div class="form-group">
          <label>Class *</label>
          <select id="ictAddClass" class="form-control">
            <option value="">Select class…</option>
            <option value="Basic 1">Basic 1</option>
            <option value="Basic 2">Basic 2</option>
            <option value="Basic 3">Basic 3</option>
            <option value="Basic 4">Basic 4</option>
            <option value="Basic 5">Basic 5</option>
            <option value="Basic 6">Basic 6</option>
          </select>
        </div>
        <div class="form-group">
          <label>Parent/Guardian Name</label>
          <input type="text" id="ictAddParentName" class="form-control">
        </div>
        <div class="form-group">
          <label>Parent/Guardian Phone *</label>
          <input type="tel" id="ictAddParentPhone" class="form-control">
        </div>
        <div class="form-group">
          <label>Parent/Guardian Email</label>
          <input type="email" id="ictAddParentEmail" class="form-control">
        </div>
        <div class="form-group">
          <label>Notes</label>
          <textarea id="ictAddNotes" class="form-control" rows="2"></textarea>
        </div>
        <div id="ictAddError" style="display:none;background:#fef2f2;border:1px solid #fca5a5;color:#dc2626;border-radius:8px;padding:8px 12px;font-size:0.8rem;margin-bottom:12px"></div>
        <div style="display:flex;gap:10px">
          <button class="btn btn-outline" style="flex:1" id="ictAddCancelBtn">Cancel</button>
          <button class="btn btn-primary" style="flex:1" id="ictAddSaveBtn">Add Application</button>
        </div>
      </div>`;
    document.body.appendChild(modal);

    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
    document.getElementById('ictAddCancelBtn').addEventListener('click', () => modal.remove());
    document.getElementById('ictAddSaveBtn').addEventListener('click', async () => {
      const payload = {
        pupil_full_name: document.getElementById('ictAddPupilName').value.trim(),
        class_name:      document.getElementById('ictAddClass').value,
        parent_name:     document.getElementById('ictAddParentName').value.trim(),
        parent_phone:    document.getElementById('ictAddParentPhone').value.trim(),
        parent_email:    document.getElementById('ictAddParentEmail').value.trim(),
        notes:           document.getElementById('ictAddNotes').value.trim(),
        term:            viewTerm
      };
      const errorBox = document.getElementById('ictAddError');

      if (!payload.pupil_full_name || !payload.class_name || !payload.parent_phone) {
        errorBox.textContent = 'Pupil name, class and parent/guardian phone are required.';
        errorBox.style.display = 'block';
        return;
      }

      try {
        await window.RCA_API.call('/ict-enrollments', { method: 'POST', body: payload });
      } catch (e) {
        errorBox.textContent = 'Could not add application: ' + e.message;
        errorBox.style.display = 'block';
        return;
      }

      modal.remove();
      await loadAll();
      render();
    });
  }

  window._ictEnrollUpdate = async function(id, patch) {
    try {
      await window.RCA_API.call(`/ict-enrollments/${id}`, { method: 'PUT', body: patch });
    } catch (e) {
      alert('Could not update application: ' + e.message);
      return;
    }
    await loadAll();
    render();
  };

  window._ictEnrollDelete = async function(id) {
    const pupilName = applications.find(a => a.id === id)?.pupil_full_name || 'this pupil';
    if (!confirm(`Delete the ${TERM_LABELS[viewTerm]} application for ${pupilName}? This cannot be undone.`)) return;
    try {
      await window.RCA_API.call(`/ict-enrollments/${id}`, { method: 'DELETE' });
    } catch (e) {
      alert('Could not delete application: ' + e.message);
      return;
    }
    await loadAll();
    render();
  };

  try {
    await loadAll();
  } catch (e) {
    console.warn('Could not load ICT enrollment applications:', e.message);
  }
  render();
});
