/* ============================================
   APPROVALS — approvals.js
   ============================================
   Used by Head Teacher (approve/return) and reads real data from the
   backend via GET /api/approvals?term=. The real result_approvals table
   only tracks draft -> submitted -> approved -> returned — there's no
   separate "reviewed" stage and no ICT Admin "publish" step (once
   approved, results are considered final).
*/

document.addEventListener('DOMContentLoaded', () => {

  const statusInfo  = window.APPROVAL_STATUS_INFO || {};

  const termSelect = document.getElementById('termSelect');
  const statsEl    = document.getElementById('approvalStats');
  const listEl     = document.getElementById('approvalList');

  const returnOverlay = document.getElementById('returnModalOverlay');
  const returnClose    = document.getElementById('returnModalClose');
  const returnCancel   = document.getElementById('returnCancelBtn');
  const returnConfirm  = document.getElementById('returnConfirmBtn');
  const returnReason   = document.getElementById('returnReason');

  let pendingReturnId = null;
  let records = [];

  const currentRole = sessionStorage.getItem('rca_demo_role') || '';
  const userRoles = (window.CURRENT_USER && window.CURRENT_USER.roles) || [currentRole];
  const currentUser = window.CURRENT_USER || {};

  /* ---- Load + render ---- */
  async function render() {
    const term = termSelect.value;
    listEl.innerHTML = '<p style="color:#9ca3af">Loading…</p>';

    records = (await window.RCA_API.getApprovals(term)) || [];

    const counts = { draft: 0, submitted: 0, approved: 0, returned: 0 };
    records.forEach(r => counts[r.status] = (counts[r.status] || 0) + 1);

    statsEl.innerHTML = [
      { label: 'Pending Approval', key: 'submitted', tone: 'blue' },
      { label: 'Approved',         key: 'approved',  tone: 'teal' },
      { label: 'Returned',         key: 'returned',  tone: 'red'  },
      { label: 'Not Yet Submitted', key: 'draft',    tone: 'gray' }
    ].map(s => `
      <div class="card approval-stat-card tone-${s.tone}">
        <span class="approval-stat-num">${counts[s.key]}</span>
        <span class="approval-stat-label">${s.label}</span>
      </div>
    `).join('');

    listEl.innerHTML = '';
    records.forEach(record => {
      const info = statusInfo[record.status] || { label: record.status, tone: 'gray' };

      const canApprove = (userRoles.includes('head_teacher') || userRoles.includes('ict_admin')) && record.status === 'submitted';
      // An approved class can be returned too (e.g. exam scores found missing after approval).
      const canReturn   = (userRoles.includes('head_teacher') || userRoles.includes('ict_admin')) && ['submitted', 'approved'].includes(record.status);

      const card = document.createElement('div');
      card.className = 'card approval-card';
      card.innerHTML = `
        <div class="approval-card-header">
          <div>
            <h3>${record.class_name}</h3>
            <p class="approval-card-meta">${record.pupil_count} ${Number(record.pupil_count) === 1 ? "pupil" : "pupils"} &middot; ${termLabel(term)}</p>
          </div>
          <span class="badge-status tone-${info.tone}">${info.label}</span>
        </div>
        ${record.pupil_count && (record.missing_ft_comments || record.missing_ht_comments) ? `
        <p style="margin:8px 0 0;padding:8px 12px;border-radius:8px;background:#fffbeb;border:1px solid #fcd34d;color:#92400e;font-size:0.8rem">
          &#9888; Comments still missing:
          ${record.missing_ft_comments ? `${record.missing_ft_comments} pupil${record.missing_ft_comments !== 1 ? 's' : ''} without a Form Teacher comment` : ''}${record.missing_ft_comments && record.missing_ht_comments ? ' &middot; ' : ''}${record.missing_ht_comments ? `${record.missing_ht_comments} without a Head Teacher comment` : ''}.
          These lines print blank on the report card.
        </p>` : ''}
        ${(record.exam_gaps || []).length ? `<p style="margin:8px 0 0;padding:8px 12px;border-radius:8px;background:#fef2f2;border:1px solid #fca5a5;color:#991b1b;font-size:0.8rem">&#9888; <strong>Missing exam scores</strong> in ${record.exam_gaps.length} subject${record.exam_gaps.length === 1 ? '' : 's'}: ${record.exam_gaps.map(g => `${String(g.subject).replace(/</g, '&lt;')} (${g.all ? 'all pupils' : g.count + ' pupil' + (g.count === 1 ? '' : 's')})`).join(', ')}.<br>Press <strong>Return for Correction</strong> so the teachers can add them${record.status === 'approved' ? ' — returning also hides these results from parents until approved again' : ''}.</p>` : ''}
        ${record.status === 'returned' ? `<p style="margin:8px 0 0;padding:8px 12px;border-radius:8px;background:#fef2f2;border:1px solid #fca5a5;color:#991b1b;font-size:0.8rem">&#8617; Returned${record.returned_at ? ' on ' + new Date(record.returned_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : ''} — waiting for the form teacher to correct and submit again.${record.return_reason ? `<br><strong>Reason:</strong> ${String(record.return_reason).replace(/</g, "&lt;").replace(/>/g, "&gt;")}` : ''}</p>` : ''}
        <div class="approval-timeline">
          ${timelineItem('Submitted', record.status === 'returned' ? null : record.submitted_by_name, record.submitted_at)}
          ${timelineItem('Approved', record.approved_by_name, record.approved_at)}
        </div>
        <div class="approval-card-actions">
          ${record.pupil_count ? `<button class="btn btn-outline view-btn" data-id="${record.id}">👁 View results &amp; comments</button>` : ''}
          ${canReturn  ? `<button class="btn btn-outline return-btn" data-id="${record.id}">Return for Correction</button>` : ''}
          ${canApprove ? `<button class="btn btn-primary approve-btn" data-id="${record.id}">Review &amp; Approve</button>` : ''}
          ${!canApprove && !canReturn && !record.pupil_count ? `<span class="no-action-label">No action required</span>` : ''}
        </div>
      `;
      listEl.appendChild(card);
    });

    // Approving always goes through the review first: the Head Teacher sees
    // every pupil's results and comments, then approves from the bottom of it.
    listEl.querySelectorAll('.approve-btn, .view-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const record = records.find(r => String(r.id) === btn.dataset.id);
        if (record) openReview(record, term);
      });
    });

    listEl.querySelectorAll('.return-btn').forEach(btn => {
      btn.addEventListener('click', () => openReturn(btn.dataset.id));
    });
  }

  function openReturn(id) {
    pendingReturnId = id;
    returnReason.value = '';
    returnOverlay.classList.add('open');
  }

  async function approve(id, term) {
    try {
      await window.RCA_API.updateApproval(id, 'approve');
    } catch (e) {
      const d = e.data || {};
      if (e.status === 422 && d.incomplete) {
        // Missing exam scores: show them, and only approve if the approver
        // is sure (e.g. a pupil was absent). Otherwise Return the class.
        const lines = (d.score_gaps || []).map(g => `• ${g.subject}: ` + (g.count === d.pupils ? 'no exam scores yet (all pupils)' : `${g.count} pupil${g.count === 1 ? '' : 's'} without an exam score`) +
          (g.count <= 4 ? ` (${g.pupils.join(', ')})` : '')).join('\n');
        const ok = confirm(`${d.error}\n\n${lines}\n\nBest: press Cancel, then "Return" the class so the teachers can add the missing scores.\n\nApprove anyway and show these results to parents?`);
        if (!ok) return false;
        try {
          await window.RCA_API.call(`/approvals/${id}`, { method: 'PATCH', body: { action: 'approve', force: true } });
        } catch (e2) {
          alert('Could not approve: ' + e2.message);
          return false;
        }
      } else {
        alert('Could not approve: ' + e.message);
        return false;
      }
    }
    const record = records.find(r => String(r.id) === String(id));
    if (window.logActivity) window.logActivity('approve', `Results approved: ${record?.class_name} — ${term}`, 'approvals');
    render();
    return true;
  }

  /* ---- Review: every pupil's results and comments before approving ---- */
  const escR = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ord = k => k + (k % 10 === 1 && k % 100 !== 11 ? 'st' : k % 10 === 2 && k % 100 !== 12 ? 'nd' : k % 10 === 3 && k % 100 !== 13 ? 'rd' : 'th');
  const fmt1 = v => (Math.round(v * 10) / 10).toString();

  async function openReview(record, term) {
    const canDecide = (userRoles.includes('head_teacher') || userRoles.includes('ict_admin')) && record.status === 'submitted';
    const ov = document.createElement('div');
    ov.className = 'rv-overlay';
    ov.innerHTML = `<div class="rv-box">
        <div class="rv-head">
          <div><h3>${escR(record.class_name)} — ${termLabel(term)}</h3>
            <p class="rv-sub">Check every pupil's results and comments${canDecide ? ' before approving' : ''}. Tap a pupil to see their subjects.</p></div>
          <button class="modal-close" id="rvClose" aria-label="Close">&times;</button>
        </div>
        <div class="rv-links">
          <a class="btn btn-outline btn-sm" href="class-results.html?class=${encodeURIComponent(record.class_name)}&term=${term}">📊 Scores subject by subject (CA breakdown)</a>
          <a class="btn btn-outline btn-sm" href="report-card.html?class=${encodeURIComponent(record.class_name)}&term=${term}">✏️ Report cards — write Head Teacher comments</a>
        </div>
        <div id="rvBody" class="rv-body"><p style="color:#9ca3af">Loading results…</p></div>
        <div class="rv-foot">
          <button class="btn btn-outline" id="rvCancel">Close</button>
          ${canDecide ? `<button class="btn btn-outline" id="rvReturn">Return for Correction</button>
                         <button class="btn btn-primary" id="rvApprove">✓ Approve Results</button>` : ''}
        </div>
      </div>`;
    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.querySelector('#rvClose').onclick = close;
    ov.querySelector('#rvCancel').onclick = close;
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    if (canDecide) {
      ov.querySelector('#rvReturn').onclick = () => { close(); openReturn(record.id); };
      ov.querySelector('#rvApprove').onclick = async () => {
        const missing = (record.missing_ft_comments || 0) + (record.missing_ht_comments || 0);
        if (!confirm(`Approve ${record.class_name} results for ${termLabel(term)}?${missing ? `\n\n⚠ Some comments are still missing (${record.missing_ft_comments || 0} Form Teacher, ${record.missing_ht_comments || 0} Head Teacher). Those lines will print blank.` : ''}\n\nAfter approval, scores and comments are locked.`)) return;
        const b = ov.querySelector('#rvApprove'); b.disabled = true;
        if (await approve(record.id, term)) close(); else b.disabled = false;
      };
    }

    let data, pupils;
    try {
      const [res, students] = await Promise.all([
        window.RCA_API.getClassResults(record.class_name, term),
        window.RCA_API.getStudents()
      ]);
      data = res.results || {};
      pupils = (students || []).filter(s => s.class_name === record.class_name && (!s.status || s.status === 'active'));
    } catch (e) {
      ov.querySelector('#rvBody').innerHTML = `<p style="color:#dc2626">Could not load the results: ${escR(e.message)}</p>`;
      return;
    }
    const rows = pupils.map(p => {
      const r = data[p.admission_no] || { scores: [] };
      const finals = (r.scores || []).map(s => Number(s.final_score)).filter(v => !isNaN(v));
      const total = finals.reduce((a, b) => a + b, 0);
      return { p, r, n: finals.length, total, avg: finals.length ? total / finals.length : null };
    }).sort((a, b) => a.p.full_name.localeCompare(b.p.full_name));
    rows.forEach(x => { x.pos = x.avg === null ? null : 1 + rows.filter(o => o.avg !== null && o.avg > x.avg).length; });
    const missingTag = '<span class="rv-missing">— missing</span>';
    ov.querySelector('#rvBody').innerHTML = rows.length ? `
      <div class="rv-table-wrap"><table class="rv-table">
        <thead><tr><th>#</th><th class="l">Pupil</th><th>Subjects</th><th>Total</th><th>Average</th><th>Position</th><th class="l">Form Teacher's comment</th><th class="l">Head Teacher's comment</th></tr></thead>
        <tbody>${rows.map((x, i) => `
          <tr class="rv-row" data-i="${i}">
            <td class="rv-sn">${i + 1}</td>
            <td class="l rv-name"><strong>${escR(x.p.full_name)}</strong><small>${escR(x.p.admission_no)}</small></td>
            <td class="rv-stat" data-label="Subjects">${x.n}</td><td class="rv-stat" data-label="Total"><strong>${x.n ? fmt1(x.total) : '—'}</strong></td>
            <td class="rv-stat" data-label="Average">${x.avg === null ? '—' : x.avg.toFixed(1)}</td><td class="rv-stat" data-label="Position">${x.pos ? ord(x.pos) : '—'}</td>
            <td class="l rv-comment" data-label="Form Teacher's comment">${x.r.comment ? escR(x.r.comment) : missingTag}</td>
            <td class="l rv-comment" data-label="Head Teacher's comment">${x.r.ht_comment ? escR(x.r.ht_comment) : missingTag}</td>
          </tr>
          <tr class="rv-detail" id="rvd${i}" hidden><td colspan="8">
            ${(x.r.scores || []).length ? `<table class="rv-sub-table"><thead><tr><th class="l">Subject</th><th>CA (40)</th><th>Exam (60)</th><th>Total</th><th>Grade</th></tr></thead><tbody>
              ${x.r.scores.map(s => `<tr><td class="l">${escR(s.subject_name || s.subject_id)}</td><td>${s.ca_total ?? ''}</td><td>${s.exam ?? ''}</td><td><strong>${s.final_score ?? ''}</strong></td><td>${escR(s.grade || '')}</td></tr>`).join('')}
            </tbody></table>` : '<em style="color:#9ca3af">No scores entered.</em>'}
          </td></tr>`).join('')}
        </tbody></table></div>` : '<p style="color:#9ca3af">No pupils in this class.</p>';
    ov.querySelectorAll('.rv-row').forEach(tr => tr.addEventListener('click', () => {
      const d = ov.querySelector('#rvd' + tr.dataset.i); d.hidden = !d.hidden; tr.classList.toggle('open', !d.hidden);
    }));
  }

  /* ---- Return modal ---- */
  function closeReturnModal() {
    returnOverlay.classList.remove('open');
    pendingReturnId = null;
  }

  returnClose.addEventListener('click', closeReturnModal);
  returnCancel.addEventListener('click', closeReturnModal);
  returnOverlay.addEventListener('click', e => { if (e.target === returnOverlay) closeReturnModal(); });

  returnConfirm.addEventListener('click', async () => {
    if (!pendingReturnId) return;
    const reason = returnReason.value.trim() || 'Please review and resubmit.';
    const id = pendingReturnId;

    try {
      await window.RCA_API.updateApproval(id, 'return', reason);
    } catch (e) {
      alert('Could not return: ' + e.message);
      return;
    }

    const record = records.find(r => String(r.id) === id);
    closeReturnModal();
    render();
  });

  /* ---- Helpers ---- */
  function timelineItem(label, by, at) {
    if (!by) return `<div class="timeline-step pending"><span class="step-dot"></span><span class="step-label">${label}: pending</span></div>`;
    const date = at ? new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';
    return `<div class="timeline-step done"><span class="step-dot filled"></span><span class="step-label">${label}: ${by} ${date ? '— ' + date : ''}</span></div>`;
  }

  function termLabel(val) {
    return { term1: 'First Term', term2: 'Second Term', term3: 'Third Term' }[val] || val;
  }

  termSelect.addEventListener('change', render);
  render();

});
