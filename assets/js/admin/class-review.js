/* ============================================
   CLASS REVIEW — class-review.js
   ============================================
   Used by the Class Teacher after Subject Teachers have submitted
   scores. Three jobs per pupil:
   1. Show a read-only academic summary (from the real scores table,
      via RCA_API.getStudentResults())
   2. Let the teacher rate each of the 13 behaviour traits 1-5
   3. Let the teacher write a free-text comment
   Both save straight to the real behavior_ratings/class_comments
   tables via RCA_API.saveClassReview(). The real result_approvals
   table only tracks draft/submitted/approved/returned — there's no
   separate "reviewed" stage, so this page doesn't advance approval
   status; that happens on the Approvals page once a Head Teacher
   approves a class that's been submitted.
*/

document.addEventListener('DOMContentLoaded', async () => {

  let allStudents    = await window.RCA_API.getStudents();
  const allClasses  = window.SCHOOL_CLASSES   || [];
  const traits         = window.BEHAVIOR_TRAITS || [];
  const ratingScale     = window.RATING_SCALE || [];
  const scoreToGrade      = window.scoreToGrade;
  const isNurseryClass    = window.isNurseryClass || (c => !!c && c.includes('Nursery'));

  const NURSERY_FIELDS = [
    ['breakfast_lunch', 'Breakfast/Lunch'],
    ['dressing', 'Dressing'],
    ['siesta', 'Siesta'],
    ['learning_ability', 'Learning Ability'],
    ['positive_traits', 'Positive Personality Traits'],
    ['negative_traits', 'Negative Traits']
  ];

  // Cache of admission_no -> results for the current term, populated
  // on demand so the pupil list and the open pupil panel don't refetch.
  let reviewCache = {};
  async function getReview(admissionNo, term) {
    const key = `${admissionNo}|${term}`;
    if (!reviewCache[key]) {
      reviewCache[key] = await window.RCA_API.getStudentResults(admissionNo, term);
    }
    return reviewCache[key];
  }

  // A pupil's total (sum of subject totals), subject count and average —
  // the figures form teachers copy onto the manual result sheet.
  function pupilTotals(data) {
    const scores = data?.scores || [];
    const total = scores.reduce((a, r) => a + Number(r.final_score || 0), 0);
    return { subjects: scores.length, total, average: scores.length ? total / scores.length : 0 };
  }
  const fmtNum = n => (Math.round(n * 10) / 10).toLocaleString('en-GB', { maximumFractionDigits: 1 });

  // Loads the whole class in ONE request (GET /students/class-results)
  // and fills the cache, instead of one request per pupil. If that fails
  // (e.g. the backend hasn't been updated yet) pupils are loaded one by
  // one as before.
  async function prefetchClass(className, term) {
    try {
      const data = await window.RCA_API.getClassResults(className, term);
      Object.entries(data.results || {}).forEach(([adm, r]) => { reviewCache[`${adm}|${term}`] = r; });
    } catch (e) {
      console.warn('Class results load failed, loading pupils individually:', e.message);
    }
  }

  const classSelect  = document.getElementById('classSelect');
  const termSelect    = document.getElementById('termSelect');
  const pupilList      = document.getElementById('pupilList');
  const reviewPanel     = document.getElementById('reviewPanel');
  const saveStatus       = document.getElementById('saveStatus');
  const reviewProgress    = document.getElementById('reviewProgress');
  const submitToHTBtn      = document.getElementById('submitToHeadTeacherBtn');
  const approvalBanner      = document.getElementById('approvalBanner');

  let currentPupilAdmNo = null;

  /* ---- Dropdowns — RBAC filtered ---- */
  // Determine which classes this user can review:
  // - ict_admin / head_teacher: all classes
  // - class_teacher: ONLY their own form class — linked_classes[0], the same
  //   convention used everywhere else (Students roster, Attendance). There is
  //   no separate form_class column in the real schema, and a class_teacher's
  //   linked_classes can also include classes they merely subject-teach —
  //   those must NOT grant class-review rights, only the form class does.
  // - subject_teacher only: BLOCKED (page guard already redirected them)
  function getReviewableClasses() {
    const user = window.CURRENT_USER;
    if (!user) return allClasses;
    const roles = user.roles || [user.role];

    if (roles.includes('ict_admin') || roles.includes('head_teacher')) {
      return allClasses; // full access
    }

    if (roles.includes('class_teacher')) {
      const formClass = (user.linked_classes || [])[0];
      return formClass && allClasses.includes(formClass) ? [formClass] : [];
    }

    return []; // no access
  }

  const reviewableClasses = getReviewableClasses();

  if (reviewableClasses.length === 0) {
    // Should not happen (page guard handles it), but just in case
    classSelect.innerHTML = '<option>No classes assigned</option>';
  } else {
    reviewableClasses.forEach(c => {
      const opt = document.createElement('option');
      opt.value = c; opt.textContent = c;
      classSelect.appendChild(opt);
    });
  }

  // Show a "view only" notice for head teacher / ict admin
  const curUser = window.CURRENT_USER;
  const curRoles = curUser ? (curUser.roles || [curUser.role]) : [];
  if ((curRoles.includes('head_teacher') || curRoles.includes('ict_admin')) && !curRoles.includes('class_teacher')) {
    const notice = document.createElement('div');
    notice.style.cssText = 'background:#fbf6ef;border:1px solid #efe2cc;color:#5b4636;border-radius:12px;padding:10px 16px;margin-bottom:12px;font-size:0.82rem';
    notice.textContent = '👁 Viewing as ' + (window.CURRENT_ROLE_LABEL || (curRoles.includes('ict_admin') ? 'ICT Administrator' : 'Head Teacher')) + ' — you can view all class reviews. Only Form Teachers can enter comments.';
    document.querySelector('.admin-main').insertBefore(notice, document.querySelector('.approval-banner'));
  }

  const crEsc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function saveStatus_set(msg, cls) {
    saveStatus.textContent = msg;
    saveStatus.className = 'save-status ' + (cls || '');
  }

  /* ---- Approval banner + "Submit class" ----
     The whole class is submitted at once by its own form teacher (or an
     admin) — never by a subject teacher. The server refuses until every
     pupil has a comment and Times Present, and all exam scores (GET /scores/readiness). */
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function canSubmitThisClass(className) {
    const u = window.CURRENT_USER; if (!u) return false;
    const roles = u.roles || [u.role];
    if (roles.includes('ict_admin') || roles.includes('head_teacher')) return true;
    return roles.includes('class_teacher') && (u.linked_classes || [])[0] === className;
  }
  async function renderApprovalBanner() {
    if (!window.loadApprovals || !window.getApprovalRecord) return;
    await window.loadApprovals(termSelect.value);
    const record = window.getApprovalRecord(classSelect.value, termSelect.value);
    const info = window.APPROVAL_STATUS_INFO[record.status] || { tone: 'gray', label: record.status };
    approvalBanner.className = `approval-banner tone-${info.tone}`;
    const messages = {
      draft:     'Not submitted yet. When every pupil has a comment and Times Present, and all exam scores are in, press "Submit Class for Approval" below.',
      submitted: 'Submitted — waiting for the Head Teacher / ICT Admin to approve. Scores are locked.',
      approved:  'Approved — visible to parents.',
      returned:  'This class was returned and is NOT submitted. Make the corrections, then press "Submit Class for Approval" again.'
    };
    let html = `<strong>Status: ${esc(info.label)}.</strong> ${messages[record.status] || ''}`;
    if (record.status === 'returned' && record.return_reason) {
      html += `<div style="margin-top:6px;padding:8px 12px;border-radius:8px;background:#fef2f2;border:1px solid #fca5a5;color:#991b1b"><strong>Why it was returned:</strong> ${esc(record.return_reason)}</div>`;
    }
    approvalBanner.innerHTML = html;
    if (submitToHTBtn) {
      const open = ['draft', 'returned'].includes(record.status);
      const allowed = canSubmitThisClass(classSelect.value);
      submitToHTBtn.style.display = allowed && open ? '' : 'none';
      submitToHTBtn.textContent = record.status === 'returned' ? 'Submit Class Again' : 'Submit Class for Approval';
      submitToHTBtn.disabled = false;
      // Say why the button is missing instead of leaving a blank space.
      let why = document.getElementById('submitWhy');
      if (!why) {
        why = document.createElement('span');
        why.id = 'submitWhy';
        why.style.cssText = 'font-size:0.8rem;color:#92400e;background:#fef3c7;border:1px solid #fcd34d;border-radius:8px;padding:6px 10px';
        submitToHTBtn.insertAdjacentElement('afterend', why);
      }
      let reason = '';
      if (!open) reason = record.status === 'approved' ? 'Already approved — nothing to submit.' : 'Already submitted — waiting for approval.';
      else if (!allowed) {
        const u = window.CURRENT_USER || {};
        const fc = (u.linked_classes || [])[0];
        reason = `Only the form teacher of ${classSelect.value} can submit. ` +
          (fc ? `This account is set as form teacher of ${fc}.` : 'This account has no form class set.') +
          ' Ask the ICT Admin to set the form class in User Management.';
      }
      why.textContent = reason;
      why.style.display = reason ? '' : 'none';
    }
  }

  function isAdminUser() {
    const u = window.CURRENT_USER || {}; const r = u.roles || [u.role];
    return r.includes('ict_admin') || r.includes('head_teacher');
  }
  function showMissing(check, className) {
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.55);z-index:3000;display:flex;align-items:center;justify-content:center;padding:12px';
    const rows = (check.problems || []).map(p => `<li style="margin:0 0 8px"><strong>${esc(p.name)}</strong><br><span style="color:#b91c1c;font-size:.85rem">Missing: ${p.missing.map(esc).join('; ')}</span></li>`).join('');
    const gaps = check.score_gaps || [];
    const gapRows = gaps.map(g => `<li style="margin:0 0 8px"><strong>${esc(g.subject)}</strong> — ${g.count === check.pupils ? 'no exam scores yet (all pupils)' : `exam score missing for ${g.count} pupil${g.count === 1 ? '' : 's'}<br><span style="color:#b91c1c;font-size:.85rem">${g.pupils.slice(0, 8).map(esc).join(', ')}${g.count > 8 ? ', …' : ''}</span>`}</li>`).join('');
    const gapBlock = gaps.length ? `<div style="padding:10px 18px 0;font-size:.85rem;color:#475569">These subjects are not finished. Ask the subject teacher to enter the exam scores in Score Entry, then submit again:</div><ol style="padding:8px 18px 6px 36px;margin:0">${gapRows}</ol>` : '';
    const forceBtn = gaps.length && !(check.problems || []).length && isAdminUser() ? '<button class="btn btn-outline" type="button" data-force style="margin-right:8px">Submit anyway</button>' : '';
    ov.innerHTML = `<div style="background:#fff;border-radius:12px;max-width:560px;width:100%;max-height:85vh;display:flex;flex-direction:column;box-shadow:0 20px 50px rgba(0,0,0,.3)">
        <div style="padding:16px 18px;border-bottom:1px solid #e5e7eb"><h3 style="margin:0;font-size:1.05rem">${esc(className)} can't be submitted yet</h3>
          <p style="margin:6px 0 0;font-size:.85rem;color:#475569">${check.error ? esc(check.error) : (check.problems || []).length ? `${check.problems.length} of ${check.pupils} pupil${check.pupils === 1 ? '' : 's'} still need the items below. Complete them, then submit again.` : 'Every pupil has a comment and Times Present — only scores are missing.'}</p></div>
        <div style="overflow:auto">${rows ? `<ol style="padding:14px 18px 6px 36px;margin:0">${rows}</ol>` : ''}${gapBlock}</div>
        <div style="padding:12px 18px;border-top:1px solid #e5e7eb;text-align:right">${forceBtn}<button class="btn btn-primary" type="button" data-ok>OK</button></div>
      </div>`;
    ov.querySelector('[data-ok]').addEventListener('click', () => ov.remove());
    ov.querySelector('[data-force]')?.addEventListener('click', async () => {
      if (!confirm(`Submit ${className} even though some exam scores are missing?

Only do this if the pupils were truly absent for those exams.`)) return;
      ov.remove();
      try {
        await window.RCA_API.call('/scores/submit', { method: 'POST', body: { class_name: className, term: termSelect.value, force: true } });
        alert(`${className} results submitted for approval.`);
      } catch (e) { alert('Could not submit: ' + e.message); }
      await renderApprovalBanner();
    });
    ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
    document.body.appendChild(ov);
  }

  submitToHTBtn?.addEventListener('click', async () => {
    const className = classSelect.value, term = termSelect.value;
    submitToHTBtn.disabled = true;
    try {
      const check = await window.RCA_API.call(`/scores/readiness?class_name=${encodeURIComponent(className)}&term=${term}`);
      if (!check.ready) { showMissing(check, className); return; }
      const warn = (check.warnings || []).length ? '\n\n⚠ Please check:\n• ' + check.warnings.slice(0, 12).join('\n• ') : '';
      if (!confirm(`Submit ${className} results (${check.pupils} pupils) for approval?\n\nAll comments and exam scores are done.${warn}\n\nAfter submitting, scores are locked until the Head Teacher / ICT Admin approves or returns them.`)) return;
      await window.RCA_API.call('/scores/submit', { method: 'POST', body: { class_name: className, term } });
      alert(`${className} results submitted for approval.`);
    } catch (e) {
      alert('Could not submit: ' + e.message);
    } finally {
      submitToHTBtn.disabled = false;
      await renderApprovalBanner();
    }
  });

  /* ---- Pupil list ---- */
  async function renderPupilList() {
    const className = classSelect.value;
    const term = termSelect.value;
    const studentsInClass = allStudents
      .filter(s => s.class_name === className)
      .sort((a, b) => a.full_name.localeCompare(b.full_name));

    pupilList.innerHTML = '<p style="padding:16px;color:#9ca3af;font-size:0.85rem">Loading pupils…</p>';
    if (studentsInClass.some(s => !reviewCache[`${s.admission_no}|${term}`])) {
      await prefetchClass(className, term);
    }

    let flags;
    try {
      flags = await Promise.all(studentsInClass.map(async s => {
        const data = await getReview(s.admission_no, term);
        return { admissionNo: s.admission_no, hasComment: !!(data?.comment && data.comment.length > 0) && data?.nursery_record?.times_present != null, totals: pupilTotals(data) };
      }));
    } catch (e) {
      pupilList.innerHTML = `<p style="padding:16px;color:#dc2626;font-size:0.85rem">Could not load this class's results: ${crEsc(e.message)}<br>Please wait a moment and refresh the page.</p>`;
      return;
    }
    const reviewed = new Set(flags.filter(f => f.hasComment).map(f => f.admissionNo));
    const totalsOf = Object.fromEntries(flags.map(f => [f.admissionNo, f.totals]));

    const total = studentsInClass.length;
    const doneCount = reviewed.size;
    reviewProgress.textContent = `${doneCount} / ${total} pupils reviewed`;

    pupilList.innerHTML = studentsInClass.map(s => `
      <div class="pupil-list-item ${s.admission_no === currentPupilAdmNo ? 'active' : ''} ${reviewed.has(s.admission_no) ? 'reviewed' : ''}"
           data-admission="${crEsc(s.admission_no)}">
        <div class="pupil-list-avatar">${crEsc(s.full_name.split(' ').map(p=>p[0]).join('').substring(0,2).toUpperCase())}</div>
        <div class="pupil-list-info">
          <div class="pupil-list-name">${crEsc(s.full_name)}</div>
          <div class="pupil-list-meta">${crEsc(s.admission_no)}</div>
          ${totalsOf[s.admission_no]?.subjects ? `<div class="pupil-list-totals">Total ${fmtNum(totalsOf[s.admission_no].total)} · Avg ${fmtNum(totalsOf[s.admission_no].average)}</div>` : ''}
        </div>
        ${reviewed.has(s.admission_no) ? '<span class="reviewed-tick">&#10003;</span>' : ''}
      </div>
    `).join('');

    pupilList.querySelectorAll('.pupil-list-item').forEach(item => {
      item.addEventListener('click', () => openPupilReview(item.getAttribute('data-admission')));
    });
  }

  /* ---- Class totals & averages: every pupil's total, average and
     position on one table, for copying onto the manual result sheets ---- */
  async function classTotalsRows() {
    const className = classSelect.value;
    const term = termSelect.value;
    const pupils = allStudents.filter(s => s.class_name === className);
    if (pupils.some(s => !reviewCache[`${s.admission_no}|${term}`])) await prefetchClass(className, term);
    const rows = await Promise.all(pupils.map(async s => ({ s, t: pupilTotals(await getReview(s.admission_no, term)) })));
    // Position by average, the same rule as the report card (ties share a place)
    rows.forEach(r => { r.position = r.t.subjects ? 1 + rows.filter(o => o.t.subjects && o.t.average > r.t.average).length : null; });
    return rows.sort((a, b) => a.s.full_name.localeCompare(b.s.full_name));
  }
  const ordinalOf = n => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
  const escHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Top three, class figures, then every pupil (A–Z, for copying onto sheets).
  function classTotalsTop(rows) {
    const ranked = rows.filter(r => r.position).sort((a, b) => a.position - b.position);
    if (!ranked.length) return '';
    const avg = ranked.reduce((a, r) => a + r.t.average, 0) / ranked.length;
    const pod = ranked.slice(0, 3).map(r => `<div class="ct-pod p${r.position}"><div class="ct-medal m${Math.min(r.position, 3)}">${ordinalOf(r.position)}</div>
        <div class="ct-pname">${escHtml(r.s.full_name)}</div><div class="ct-pavg">${r.t.average.toFixed(1)}<small>average</small></div></div>`).join('');
    return `<div class="ct-top">${pod}</div>
      <div class="ct-stats"><div class="ct-stat"><b>${avg.toFixed(1)}</b><span>Class average</span></div>
        <div class="ct-stat"><b>${ranked[0].t.average.toFixed(1)}</b><span>Highest</span></div>
        <div class="ct-stat"><b>${ranked.length} / ${rows.length}</b><span>Pupils ranked</span></div></div>`;
  }
  function classTotalsTable(rows) {
    // Four simple columns so it fits a phone without sideways scrolling;
    // the number and subject count sit small with the pupil's name.
    return `<table class="totals-table">
      <thead><tr><th class="tt-name">Pupil</th><th>Total</th><th>Average</th><th>Position</th></tr></thead>
      <tbody>${rows.map((r, i) => `<tr>
        <td class="tt-name"><span class="tt-sn">${i + 1}.</span> <span class="ct-nm">${escHtml(r.s.full_name)}</span>
          <small>${escHtml(r.s.admission_no)} · ${r.t.subjects} subject${r.t.subjects !== 1 ? 's' : ''}</small></td>
        <td class="tt-num"><strong>${r.t.subjects ? fmtNum(r.t.total) : '—'}</strong></td>
        <td class="tt-num">${r.t.subjects ? `<span class="ct-avg">${r.t.average.toFixed(1)}<span class="ct-bar"><i style="width:${Math.max(0, Math.min(100, r.t.average)).toFixed(0)}%"></i></span></span>` : '—'}</td>
        <td class="tt-num">${r.position ? `<span class="ct-pos${r.position <= 3 ? ' m' + r.position : ''}">${ordinalOf(r.position)}</span>` : '—'}</td>
      </tr>`).join('')}</tbody>
    </table>`;
  }
  const TOTALS_CSS = `
    .totals-table { width:100%; border-collapse:separate; border-spacing:0; font-size:0.85rem; table-layout:auto; border:1px solid #efe2cc; border-radius:12px; overflow:hidden; }
    .totals-table th, .totals-table td { border-bottom:1px solid #f1e8dc; padding:9px 8px; text-align:center; vertical-align:middle; }
    .totals-table th { background:#6B0F1A; color:#fff; font-size:0.7rem; text-transform:uppercase; letter-spacing:.05em; position:sticky; top:0; z-index:1; }
    .totals-table tbody tr:nth-child(even) td { background:#fdfaf6; }
    .totals-table tbody tr:last-child td { border-bottom:0; }
    .totals-table .tt-name { text-align:left; overflow-wrap:break-word; }
    .totals-table td.tt-name small { display:block; color:#8a7a6c; font-size:0.72rem; margin-top:2px; }
    .totals-table .tt-sn { color:#b8a998; font-size:0.75rem; }
    .totals-table .tt-num { white-space:nowrap; width:1%; font-size:0.95rem; }
    .totals-table .tt-num strong { color:#1f1410; }
    ${".ct-top{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:0 0 12px}\n.ct-pod{position:relative;background:linear-gradient(180deg,#fffaf0,#fff);border:1px solid #efe2cc;border-radius:14px;padding:12px 10px;text-align:center;min-width:0}\n.ct-pod.p1{border-color:#E8B02A;box-shadow:0 6px 16px rgba(232,176,42,.18)}\n.ct-medal{width:34px;height:34px;margin:0 auto 6px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:700 .8rem/1 Georgia,serif;color:#3b0710;box-shadow:0 0 0 2px #fff,0 0 0 3px rgba(0,0,0,.08)}\n.m1{background:radial-gradient(circle at 30% 25%,#fde68a,#E8B02A 70%)}.m2{background:radial-gradient(circle at 30% 25%,#f8fafc,#b8c2cf 70%)}.m3{background:radial-gradient(circle at 30% 25%,#f6d1b0,#c27c4a 70%)}\n.ct-pname{font:700 .78rem/1.25 Georgia,'Times New Roman',serif;letter-spacing:.04em;text-transform:uppercase;color:#3b0710;overflow-wrap:anywhere}\n.ct-pavg{margin-top:4px;font-size:1.05rem;font-weight:800;color:#6B0F1A}.ct-pavg small{display:block;font-size:.62rem;font-weight:600;color:#8a7a6c;letter-spacing:.05em;text-transform:uppercase}\n.ct-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:0 0 12px}\n.ct-stat{background:#6B0F1A;color:#fff;border-radius:12px;padding:9px 10px;text-align:center}.ct-stat b{display:block;font-size:1.1rem;color:#F4D58A}.ct-stat span{font-size:.66rem;letter-spacing:.05em;text-transform:uppercase;opacity:.9}\n.ct-pos{display:inline-flex;align-items:center;justify-content:center;min-width:34px;height:26px;padding:0 8px;border-radius:999px;font-weight:800;font-size:.76rem;background:#f5efe7;color:#5b4636}\n.ct-pos.m1,.ct-pos.m2,.ct-pos.m3{color:#3b0710}.ct-pos.m1{background:radial-gradient(circle at 30% 25%,#fde68a,#E8B02A 70%)}.ct-pos.m2{background:radial-gradient(circle at 30% 25%,#f8fafc,#b8c2cf 70%)}.ct-pos.m3{background:radial-gradient(circle at 30% 25%,#f6d1b0,#c27c4a 70%)}\n.ct-avg{display:inline-flex;flex-direction:column;align-items:center;gap:3px;min-width:54px}.ct-bar{display:block;width:54px;height:5px;border-radius:99px;background:#f1e8dc;overflow:hidden}.ct-bar i{display:block;height:100%;background:linear-gradient(90deg,#E8B02A,#6B0F1A);border-radius:99px}\n.ct-nm{font:700 .82rem/1.3 Georgia,'Times New Roman',serif;letter-spacing:.04em;text-transform:uppercase;color:#3b0710}\n@media (max-width:480px){.ct-top,.ct-stats{gap:6px}.ct-pod{padding:10px 6px}.ct-pname{font-size:.68rem}.ct-stat b{font-size:.95rem}.ct-stat span{font-size:.58rem}}"}
    @media (max-width: 480px) {
      .totals-table { font-size:0.78rem; }
      .totals-table th, .totals-table td { padding:7px 5px; }
      .totals-table th { font-size:0.6rem; letter-spacing:0; }
      .totals-table .tt-num { font-size:0.85rem; }
      .ct-bar { width:40px; } .ct-avg { min-width:40px; }
      .ct-nm { font-size:0.72rem; }
    }`;

  document.getElementById('classTotalsBtn')?.addEventListener('click', async () => {
    const className = classSelect.value, term = termSelect.value;
    const termLabel = termSelect.options[termSelect.selectedIndex]?.text || term;
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:center;justify-content:center;padding:' + (window.innerWidth < 480 ? '8px' : '16px');
    modal.innerHTML = `<div style="background:#fff;border-radius:14px;width:100%;max-width:720px;max-height:94vh;display:flex;flex-direction:column;overflow:hidden">
        <div style="padding:14px 18px;border-bottom:1px solid #eee;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <strong style="font-family:Georgia,serif;color:#3b0710;font-size:1.02rem">${escHtml(className)} — ${escHtml(termLabel)}<span style="display:block;font-family:inherit;font-size:.72rem;letter-spacing:.06em;text-transform:uppercase;color:#a07a08">Class totals &amp; averages</span></strong>
          <div style="display:flex;gap:8px">
            <button class="btn btn-primary btn-sm" id="totalsPrint">🖨 Print</button>
            <button class="btn btn-outline btn-sm" id="totalsClose">Close</button>
          </div>
        </div>
        <div id="totalsBody" style="overflow-y:auto;overflow-x:hidden;padding:${window.innerWidth < 480 ? '8px' : '14px 18px'}"><p style="color:#9ca3af">Loading…</p></div>
      </div><style>${TOTALS_CSS}</style>`;
    document.body.appendChild(modal);
    const close = () => modal.remove();
    modal.addEventListener('click', e => { if (e.target === modal) close(); });
    modal.querySelector('#totalsClose').addEventListener('click', close);
    let rows;
    try { rows = await classTotalsRows(); }
    catch (e) { modal.querySelector('#totalsBody').innerHTML = `<p style="color:#dc2626">Could not load the class results: ${escHtml(e.message)}</p>`; return; }
    modal.querySelector('#totalsBody').innerHTML = rows.length ? classTotalsTop(rows) + classTotalsTable(rows) : '<p style="color:#9ca3af">No pupils in this class.</p>';
    modal.querySelector('#totalsPrint').addEventListener('click', () => {
      const win = window.RCA_PWA?.openDocWindow ? window.RCA_PWA.openDocWindow() : window.open('', '_blank');
      if (!win) { alert('Please allow pop-ups for this site to print.'); return; }
      win.document.open();
      win.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
        <title>${escHtml(className)} totals — ${escHtml(termLabel)}</title>
        <style>body{font-family:Arial,sans-serif;margin:16px;color:#111827} h1{font-size:18px;margin:0 0 4px;color:#6B0F1A} p{margin:0 0 12px;font-size:12px;color:#374151}
        ${TOTALS_CSS} .totals-table{font-size:12px} *{-webkit-print-color-adjust:exact;print-color-adjust:exact} @page{size:A4;margin:12mm}
        .bar{margin-bottom:12px} @media print{.bar{display:none}}</style></head><body>
        <div class="bar"><button onclick="window.print()">🖨 Print</button> <button onclick="window.close()">Close</button></div>
        <h1>Royal Crystal Academy</h1><p><strong>${escHtml(className)}</strong> — ${escHtml(termLabel)} · Totals &amp; averages</p>
        ${classTotalsTop(rows)}${classTotalsTable(rows)}
        <script>window.addEventListener('load',function(){setTimeout(function(){window.print()},300)})<\/script>
        </body></html>`);
      win.document.close();
    });
  });

  /* ---- Open one pupil's review ---- */
  /* ---- AUTO-SAVE. Every change (rating, attendance, comment) is kept on
     this device at once, then sent to the school a few seconds later.
     With no network it waits and sends when the network is back — even
     after the page is closed and opened again. Save This Pupil still
     works. Saving never submits the class. ---- */
  const DRAFT_PREFIX = 'rca_review_draft|' + ((window.CURRENT_USER && window.CURRENT_USER.id) || 'me') + '|';
  let autoTimer = null, retryTimer = null, sending = null, sendAgain = false;
  const refused = {};   // key -> payload json the school refused (not retried until changed)
  const draftKey = (adm, term) => DRAFT_PREFIX + adm + '|' + term;
  function allDrafts() {
    const out = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith(DRAFT_PREFIX)) continue;
        try {
          const d = JSON.parse(localStorage.getItem(k));
          if (!d || Date.now() - (d.t || 0) > 45 * 864e5) { localStorage.removeItem(k); i--; continue; }
          out.push([k, d]);
        } catch (e) { /* skip a broken entry */ }
      }
    } catch (e) { /* storage blocked */ }
    return out;
  }
  function readDraft(adm, term) { try { return JSON.parse(localStorage.getItem(draftKey(adm, term)) || 'null'); } catch (e) { return null; } }
  const bodyOf = d => JSON.stringify({ r: d.ratings, c: d.comment, n: d.nursery });
  function keepDraft(d) {
    try { localStorage.setItem(draftKey(d.adm, d.term), JSON.stringify({ ...d, t: Date.now() })); } catch (e) { /* the school copy still saves */ }
    saveStatus_set('Typing… will save by itself', 'unsaved');
    clearTimeout(autoTimer);
    autoTimer = setTimeout(() => sendDrafts(false), 2500);
  }
  async function sendDrafts(manual) {
    clearTimeout(autoTimer);
    if (sending) { sendAgain = true; return sending; }
    sending = (async () => {
      let offline = 0, sent = 0;
      const failed = [];
      for (const [k, d] of allDrafts()) {
        if (!manual && refused[k] === bodyOf(d)) continue;
        sent++;
        try {
          await window.RCA_API.saveClassReview(d.adm, d.term, d.ratings, d.comment, d.nursery);
          const now = readDraft(d.adm, d.term);
          if (now && bodyOf(now) === bodyOf(d)) { try { localStorage.removeItem(k); } catch (e) {} }
          delete refused[k];
          // Keep the page's copy in step, so the list ticks are right.
          const cached = reviewCache[d.adm + '|' + d.term];
          if (cached) {
            cached.comment = d.comment;
            cached.nursery_record = { ...(cached.nursery_record || {}), ...d.nursery };
            cached.behavior = Object.entries(d.ratings).filter(([, v]) => Number(v) > 0).map(([trait_code, rating]) => ({ trait_code, rating }));
          }
        } catch (e) {
          if (!e || !e.status || navigator.onLine === false) offline++;
          else {
            // The school said no (e.g. results locked): retrying won't help, so
            // drop the device copy — but a signed-out session is kept for later.
            if (e.status !== 401 && e.status !== 408 && e.status !== 429 && e.status < 500) { try { localStorage.removeItem(k); } catch (x) {} }
            else refused[k] = bodyOf(d);
            failed.push((d.name || d.adm) + ': ' + e.message);
          }
        }
      }
      return { sent, offline, failed };
    })();
    let out;
    try { out = await sending; } finally { sending = null; }
    const left = allDrafts().length;
    clearTimeout(retryTimer);
    if (out.offline) {
      saveStatus_set(`No network — ${left === 1 ? "this pupil's changes are" : left + " pupils' changes are"} kept safe on this device. They will save by themselves when the network is back.`, 'unsaved');
      retryTimer = setTimeout(() => sendDrafts(false), 20000);
      if (manual) alert('No network right now.\n\nYour changes are kept safe on this device and will save by themselves when the network comes back. Please don\'t clear this browser\'s data.');
    } else if (out.failed.length) {
      saveStatus_set('Not saved — ' + out.failed[0], 'unsaved');
      if (manual && out.failed.length > 1) alert('These were NOT saved:\n\n' + out.failed.slice(0, 10).join('\n'));
    } else if (left) {
      saveStatus_set('Typing… will save by itself', 'unsaved');
    } else if (out.sent || manual) {
      saveStatus_set('All saved ✓ ' + new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }), 'saved');
      if (out.sent) renderPupilList(); /* refresh tick marks */
    }
    if (sendAgain) { sendAgain = false; return sendDrafts(manual); }
    return out;
  }
  window.addEventListener('online', () => { clearTimeout(retryTimer); sendDrafts(false); });
  // Safe for the app to refresh itself after an update: nothing waiting to be sent.
  window.RCA_SAFE_TO_RELOAD = () => !sending && !allDrafts().length;
  window.addEventListener('beforeunload', e => { if (allDrafts().length) { e.preventDefault(); e.returnValue = ''; } });

  async function openPupilReview(admissionNo) {
    // Leaving a pupil: send what is waiting straight away.
    if (autoTimer) sendDrafts(false);
    currentPupilAdmNo = admissionNo;
    const term = termSelect.value;
    const student = allStudents.find(s => s.admission_no === admissionNo);
    let data;
    try {
      data = await getReview(admissionNo, term);
    } catch (e) {
      reviewPanel.innerHTML = `<p class="review-empty-state" style="color:#dc2626">Could not load ${crEsc(student?.full_name || 'this pupil')}'s results: ${crEsc(e.message)}<br>Nothing has been lost — please wait a moment and click the pupil again.</p>`;
      return;
    }
    const scores = data?.scores || [];
    const isNursery = isNurseryClass(student.class_name);
    const nurseryRecord = data?.nursery_record || {};
    // Attendance is typed here (daily marking was removed, Dec 2026).
    // Times School Opened can come from the School Calendar if left empty;
    // Times Present is typed by the form teacher.
    const regAtt = data?.attendance || {};
    const autoOpened  = regAtt.calendar_opened ?? null;
    const regHint = n => (n != null ? `Auto: ${n} (leave empty to use this)` : 'Type the number');

    const ratingsMap = {};
    // Number(): the database may return the rating as text ("4"), which
    // never === the circle's numeric value, so saved ratings looked unset.
    (data?.behavior || []).forEach(b => { ratingsMap[b.trait_code] = Number(b.rating); });
    const ratingRecord = { ratings: ratingsMap, comment: data?.comment || '' };

    // Approved results: the comment is locked (the server refuses changes
    // too) until the Head Teacher returns the results.
    if (window.loadApprovals && !window.RESULT_APPROVALS?.[`${student.class_name}|${term}`]) await window.loadApprovals(term);
    const commentLocked = window.getApprovalRecord?.(student.class_name, term)?.status === 'approved';

    /* --- Academic summary --- */
    const subjectRows = scores.map(r => `<tr>
        <td>${crEsc(r.subject_name || r.subject_id)}</td>
        <td>${Number(r.ca_total)}</td>
        <td>${Number(r.exam)}</td>
        <td><strong>${Number(r.final_score)}</strong></td>
        <td class="rc-grade-cell ${crEsc(r.grade)}">${crEsc(r.grade)}</td>
      </tr>`).join('');

    const avg = scores.length ? (scores.reduce((a, r) => a + Number(r.final_score || 0), 0) / scores.length) : 0;

    /* --- Behaviour traits grid --- */
    const traitsHTML = (window.traitsForTerm ? window.traitsForTerm(termSelect.value) : traits).map(trait => {
      const current = ratingRecord.ratings[trait.id] || 0;
      const circles = [1, 2, 3, 4, 5].map(val => `
        <button class="rating-circle ${current === val ? 'active' : ''}"
                data-trait="${trait.id}" data-val="${val}"
                aria-label="${val} — ${ratingScale.find(r=>r.value===val)?.label || ''}">
          ${val}
        </button>
      `).join('');
      return `
        <div class="trait-row">
          <span class="trait-label">${trait.label}</span>
          <div class="trait-circles">${circles}</div>
          <span class="trait-value-label" id="traitLabel-${trait.id}">${current ? ratingScale.find(r=>r.value===current)?.label || '' : '—'}</span>
        </div>
      `;
    }).join('');

    reviewPanel.innerHTML = `
      <div class="review-panel-header">
        <div class="review-pupil-avatar">${crEsc(student.full_name.split(' ').map(p=>p[0]).join('').substring(0,2).toUpperCase())}</div>
        <div>
          <h3>${crEsc(student.full_name)}</h3>
          <p class="review-pupil-meta">${crEsc(student.class_name)} &middot; ${crEsc(student.admission_no)}</p>
        </div>
      </div>

      <div class="academic-mini-summary">
        <div class="mini-summary-stat">
          <span class="mini-num">${fmtNum(pupilTotals(data).total)}</span>
          <span class="mini-label">Total</span>
        </div>
        <div class="mini-summary-stat">
          <span class="mini-num">${avg.toFixed(1)}</span>
          <span class="mini-label">Average</span>
        </div>
        <div class="mini-summary-stat">
          <span class="mini-num">${scoreToGrade ? scoreToGrade(avg) : '—'}</span>
          <span class="mini-label">Overall Grade</span>
        </div>
        <div class="mini-summary-stat">
          <span class="mini-num">${scores.length}</span>
          <span class="mini-label">Subjects</span>
        </div>
      </div>

      <details class="subject-details">
        <summary>View full subject breakdown</summary>
        <table class="mini-subject-table">
          <thead><tr><th>Subject</th><th>CA</th><th>Exam</th><th>Total</th><th>Grade</th></tr></thead>
          <tbody>${subjectRows}</tbody>
        </table>
      </details>

      <div class="traits-section">
        <h4>Attendance</h4>
        <p style="font-size:0.78rem;color:#6b7280;margin-bottom:12px">Type how many times this pupil was present in school this term.</p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px">
          <div class="form-group">
            <label class="form-label" style="font-size:0.8rem">Number of Times School Opened</label>
            <input type="number" class="form-control nursery-field-input" data-field="times_school_opened" value="${crEsc(nurseryRecord.times_school_opened ?? '')}" placeholder="${crEsc(regHint(autoOpened))}">
          </div>
          <div class="form-group">
            <label class="form-label" style="font-size:0.8rem">Number of Times Present</label>
            <input type="number" class="form-control nursery-field-input" data-field="times_present" value="${crEsc(nurseryRecord.times_present ?? '')}" placeholder="e.g. 58">
          </div>
        </div>
      </div>

      <div class="comment-section">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:8px">
          <h4 style="margin:0">Class Teacher's Comment</h4>
          ${commentLocked ? '' : '<button type="button" class="btn btn-outline btn-sm" id="chooseCommentBtn" style="font-size:0.78rem">&#128221; Choose Comment</button>'}
        </div>
        ${commentLocked ? '<p style="font-size:0.78rem;color:#92400e;background:#fffbeb;border:1px solid #fcd34d;border-radius:8px;padding:8px 12px;margin:0 0 8px">&#128274; Results are approved, so this comment is locked. Ask the Head Teacher to return the results if it must change.</p>' : ''}
        <textarea id="teacherComment" class="form-control comment-textarea" ${commentLocked ? 'readonly' : ''}
          placeholder="Choose a comment or write a remark about this pupil's attitude to learning and progress this term...">${crEsc(ratingRecord.comment || '')}</textarea>
      </div>

      <button class="btn btn-primary save-pupil-btn" id="savePupilBtn">Save This Pupil</button>
    `;

    /* Wire up rating circles */
    reviewPanel.querySelectorAll('.rating-circle').forEach(btn => {
      btn.addEventListener('click', () => {
        const traitId = btn.getAttribute('data-trait');
        // Clicking the already-selected number clears that trait (0 =
        // cleared; the server deletes it on save).
        const val = btn.classList.contains('active') ? 0 : parseInt(btn.getAttribute('data-val'));

        /* Clear active state for this trait */
        reviewPanel.querySelectorAll(`[data-trait="${traitId}"]`).forEach(b => b.classList.remove('active'));
        if (val) btn.classList.add('active');

        const labelEl = document.getElementById(`traitLabel-${traitId}`);
        if (labelEl) labelEl.textContent = val ? (ratingScale.find(r => r.value === val)?.label || '') : '—';

        ratingRecord.ratings[traitId] = val;
        keep();
      });
    });

    // Clears every trait for this pupil (each set to 0, which the server
    // deletes on save) — for ratings entered by mistake or while testing.
    document.getElementById('clearRatingsBtn')?.addEventListener('click', () => {
      if (!confirm(`Clear all behaviour ratings for ${student.full_name}? They will be removed when saved.`)) return;
      traits.forEach(t => {
        ratingRecord.ratings[t.id] = 0;
        const labelEl = document.getElementById(`traitLabel-${t.id}`);
        if (labelEl) labelEl.textContent = '—';
      });
      // Also clear any rating stored under a code not in the current list.
      Object.keys(ratingRecord.ratings).forEach(k => { ratingRecord.ratings[k] = 0; });
      reviewPanel.querySelectorAll('.rating-circle.active').forEach(b => b.classList.remove('active'));
      keep();
    });

    reviewPanel.querySelectorAll('.nursery-field-input').forEach(el => {
      el.addEventListener('input', keep);
    });

    const commentBox = document.getElementById('teacherComment');
    commentBox.addEventListener('input', keep);
    document.getElementById('chooseCommentBtn')?.addEventListener('click', () => {
      window.RCA_COMMENTS.open({
        role: 'form_teacher',
        pupil: student,
        currentText: commentBox.value,
        onInsert: text => {
          commentBox.value = text;
          keep();
          commentBox.focus();
        }
      });
    });

    /* What is on screen for this pupil, ready to send. */
    function collect() {
      const nursery = {};
      reviewPanel.querySelectorAll('.nursery-field-input').forEach(el => {
        const field = el.getAttribute('data-field');
        if (field === 'times_school_opened' || field === 'times_present') nursery[field] = el.value === '' ? null : Number(el.value);
        else nursery[field] = el.value.trim();
      });
      return { adm: admissionNo, term, name: student.full_name, ratings: { ...ratingRecord.ratings }, comment: commentBox.value.trim(), nursery };
    }
    function keep() { if (currentPupilAdmNo === admissionNo) keepDraft(collect()); }

    /* Put back changes typed earlier on this device that never reached the school. */
    const earlier = readDraft(admissionNo, term);
    if (earlier) {
      Object.entries(earlier.ratings || {}).forEach(([traitId, val]) => {
        ratingRecord.ratings[traitId] = Number(val) || 0;
        reviewPanel.querySelectorAll(`[data-trait="${CSS.escape(traitId)}"]`).forEach(b => b.classList.toggle('active', Number(b.getAttribute('data-val')) === Number(val)));
        const labelEl = document.getElementById(`traitLabel-${traitId}`);
        if (labelEl) labelEl.textContent = val ? (ratingScale.find(r => r.value === Number(val))?.label || '') : '—';
      });
      reviewPanel.querySelectorAll('.nursery-field-input').forEach(el => {
        const v = (earlier.nursery || {})[el.getAttribute('data-field')];
        if (v !== undefined) el.value = v == null ? '' : v;
      });
      if (!commentBox.readOnly) commentBox.value = earlier.comment || '';
      saveStatus_set('Changes typed earlier put back — saving now…', 'unsaved');
      clearTimeout(autoTimer);
      autoTimer = setTimeout(() => sendDrafts(false), 800);
    } else if (!allDrafts().length) {
      saveStatus_set('Changes save by themselves', 'saved');
    }

    /* Save this pupil button: sends now (auto-save also does this by itself). */
    document.getElementById('savePupilBtn').addEventListener('click', async () => {
      const saveBtn = document.getElementById('savePupilBtn');
      saveBtn.disabled = true;
      const d = collect();
      try { localStorage.setItem(draftKey(d.adm, d.term), JSON.stringify({ ...d, t: Date.now() })); } catch (e) { /* sent below anyway */ }
      saveStatus_set('Saving…', 'unsaved');
      try {
        const out = await sendDrafts(true);
        // Storage blocked: send this pupil directly.
        if (out && !out.sent) {
          await window.RCA_API.saveClassReview(d.adm, d.term, d.ratings, d.comment, d.nursery);
          saveStatus_set('All saved ✓', 'saved');
        }
      } catch (e) {
        saveStatus_set('Save failed: ' + e.message, 'unsaved');
      } finally { saveBtn.disabled = false; }
    });

    /* Highlight active pupil in list */
    pupilList.querySelectorAll('.pupil-list-item').forEach(item => {
      item.classList.toggle('active', item.getAttribute('data-admission') === admissionNo);
    });

    /* Go straight to this pupil's review — no scrolling down needed. */
    const top = reviewPanel.getBoundingClientRect().top;
    if (top < 60 || top > window.innerHeight * 0.4) {
      reviewPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    // On phones the list is above: a quick way back to it.
    if (window.innerWidth <= 900 && !reviewPanel.querySelector('.cr-back-list')) {
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'cr-back-list';
      back.textContent = '↑ Back to pupil list';
      back.addEventListener('click', () => {
        const item = pupilList.querySelector('.pupil-list-item.active') || pupilList;
        item.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      reviewPanel.insertBefore(back, reviewPanel.firstChild);
    }
  }

  /* ---- Event listeners ---- */
  classSelect.addEventListener('change', () => {
    currentPupilAdmNo = null;
    reviewPanel.innerHTML = '<p class="review-empty-state">Select a pupil from the list to begin their review.</p>';
    renderPupilList();
    renderApprovalBanner();
  });

  termSelect.addEventListener('change', () => {
    renderApprovalBanner();
    renderPupilList();
  });

  /* ---- Init ---- */
  renderApprovalBanner();
  renderPupilList();
  if (allDrafts().length) sendDrafts(false);
});
