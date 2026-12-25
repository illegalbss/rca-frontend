/* ============================================
   USER MANAGEMENT — user-management.js
   Royal Crystal Academy
   ============================================
   Single source of truth for both the main staff/parent account table
   (create/edit/reset-password/deactivate — all via the real users API)
   and the parent-account-linking section below it.
*/

document.addEventListener('DOMContentLoaded', async () => {

  const allClasses  = window.SCHOOL_CLASSES  || [];
  // Combined + deduplicated so a teacher assigned to both a Basic and a
  // Nursery class can be given subjects from either curriculum here.
  const allSubjects = window.ALL_SUBJECTS_COMBINED || window.SCHOOL_SUBJECTS || [];

  const cu       = window.CURRENT_USER;
  const cuRoles  = cu ? (cu.roles || [cu.role || cu.primary_role || '']) : [];
  const isIctAdmin = cuRoles.includes('ict_admin');
  // Head Teacher can add new staff accounts and deactivate/reactivate
  // ("remove") them, matching POST/DELETE /api/users on the backend —
  // but editing details or resetting a password stays ICT Admin-only.
  const canManageAccounts = isIctAdmin || cuRoles.includes('head_teacher');

  const ROLE_LABELS = {
    proprietor: 'School Proprietor', ict_admin: 'ICT Administrator', head_teacher: 'Head Teacher',
    class_teacher: 'Form Teacher', subject_teacher: 'Subject Teacher',
    accountant: 'Accountant', parent: 'Parent'
  };

  let allUsers        = [];
  let allRealStudents  = [];
  let allRealParents   = [];
  let editingUserId    = null; // null while creating
  let addParentSelected = new Set(); // child admission_nos checked in the Add Parent modal, kept alive across search filtering
  let linkChildSelected = new Set(); // same, for the Link Child modal

  /* ============================================================
     MAIN USER TABLE (staff + parents)
     ============================================================ */
  async function loadUsers() {
    allUsers = (await window.RCA_API.getUsers({ status: 'all' })) || [];
  }

  // A parent who hasn't used their activation code yet is switched off only
  // until they activate — that is "Not activated yet", not "Deactivated".
  const shownStatus = u => (u.primary_role === 'parent' && u.status !== 'active' && ['prepared', 'pending'].includes(u.parent_status)) ? 'notactivated' : u.status;
  const STATUS_TEXT = { active: 'active', deactivated: 'deactivated', notactivated: 'not activated yet' };

  function getFilteredUsers() {
    const term   = (document.getElementById('umSearch')?.value || '').trim().toLowerCase();
    const role   = document.getElementById('umRoleFilter')?.value || 'all';
    const status = document.getElementById('umStatusFilter')?.value || 'all';
    return allUsers.filter(u => {
      if (role !== 'all' && u.primary_role !== role) return false;
      if (status !== 'all' && shownStatus(u) !== status) return false;
      if (term) {
        const hay = `${u.full_name} ${u.email} ${u.staff_id || ''}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }

  function renderStats() {
    const el = document.getElementById('umStats');
    if (!el) return;
    const counts = { ict: 0, head: 0, teacher: 0, parent: 0, total: allUsers.length };
    allUsers.forEach(u => {
      if (u.primary_role === 'ict_admin' || u.primary_role === 'proprietor') counts.ict++;
      else if (u.primary_role === 'head_teacher') counts.head++;
      else if (u.primary_role === 'class_teacher' || u.primary_role === 'subject_teacher') counts.teacher++;
      else if (u.primary_role === 'parent') counts.parent++;
    });
    el.innerHTML = `
      <div class="um-stat s-ict"><span class="um-stat-num">${counts.ict}</span><span class="um-stat-label">ICT Admins</span></div>
      <div class="um-stat s-head"><span class="um-stat-num">${counts.head}</span><span class="um-stat-label">Head Teachers</span></div>
      <div class="um-stat s-teacher"><span class="um-stat-num">${counts.teacher}</span><span class="um-stat-label">Teachers</span></div>
      <div class="um-stat s-parent"><span class="um-stat-num">${counts.parent}</span><span class="um-stat-label">Parents</span></div>
      <div class="um-stat s-total"><span class="um-stat-num">${counts.total}</span><span class="um-stat-label">Total Accounts</span></div>
      <div class="um-stat" role="button" tabindex="0" title="Show deactivated accounts" style="cursor:pointer;border-left:4px solid #dc2626"
           onclick="var s=document.getElementById('umStatusFilter'); s.value='deactivated'; s.dispatchEvent(new Event('change'));">
        <span class="um-stat-num" style="color:#dc2626">${allUsers.filter(u => shownStatus(u) === 'deactivated').length}</span><span class="um-stat-label">Deactivated</span></div>
    `;
  }

  function renderUserTable() {
    const tbody     = document.getElementById('umTableBody');
    const noResults = document.getElementById('umNoResults');
    const pill      = document.getElementById('umTotalPill');
    if (!tbody) return;

    const filtered = getFilteredUsers();
    if (pill) pill.textContent = `${filtered.length} account${filtered.length !== 1 ? 's' : ''}`;

    if (filtered.length === 0) {
      tbody.innerHTML = '';
      if (noResults) noResults.style.display = 'block';
      return;
    }
    if (noResults) noResults.style.display = 'none';

    tbody.innerHTML = filtered.map(u => `
      <tr>
        <td><strong>${u.full_name}</strong><div style="font-size:0.75rem;color:#6b7280">${u.email}</div></td>
        <td>${ROLE_LABELS[u.primary_role] || u.primary_role}</td>
        <td>${u.staff_id || '—'}</td>
        <td>—</td>
        <td><span class="um-status ${shownStatus(u)}">${STATUS_TEXT[shownStatus(u)] || u.status}</span></td>
        <td><div class="um-actions">
          <button class="um-action-btn um-btn-view" onclick="UM.view(${u.id})">View</button>
          ${isIctAdmin ? `<button class="um-action-btn um-btn-edit" onclick="UM.edit(${u.id})">Edit</button>` : ''}
          ${isIctAdmin && u.primary_role !== 'parent' ? `<button class="um-action-btn um-btn-reset" onclick="UM.resetPassword(${u.id})">Reset PW</button>` : ''}
          ${isIctAdmin && u.primary_role === 'parent' ? `<button class="um-action-btn um-btn-reset" onclick="UM.resetParentLogin(${u.id})" title="Unlock and give a new one-time code">Reset parent login</button>` : ''}
          ${isIctAdmin ? `<button class="um-action-btn" onclick="linkChildModal(${u.id})" title="Link one of their children — e.g. a teacher who is also a parent, viewable from their own login">+ Link Child</button>` : ''}
          ${canManageAccounts && shownStatus(u) === 'notactivated' ? `<a class="um-action-btn" href="parent-accounts.html" title="This parent hasn't used their login code yet — manage it on Parent Accounts">Parent Accounts</a>` : ''}
          ${canManageAccounts && shownStatus(u) !== 'notactivated' ? `<button class="um-action-btn ${u.status === 'active' ? 'um-btn-deact' : 'um-btn-react'}" onclick="UM.toggleStatus(${u.id})">${u.status === 'active' ? 'Deactivate' : 'Activate'}</button>` : ''}
        </div></td>
      </tr>
    `).join('');
  }

  // Both credential lists can run to 100+ rows, sorted alphabetically by
  // whatever's literally stored in full_name — a name typed as "Mr Umeh
  // Godwin" sorts under M, not U, so scanning by eye for a specific
  // person is unreliable. A search box that matches name/email/child
  // (not just how the list happens to be sorted) is the fix.
  function renderCredentials() {
    const body = document.getElementById('credentialsBody');
    if (!body) return;
    const q = (document.getElementById('credSearch')?.value || '').trim().toLowerCase();
    const staff = allUsers
      .filter(u => u.primary_role !== 'parent')
      .filter(u => !q || u.full_name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
    body.innerHTML = staff.length ? staff.map(u => `
      <tr>
        <td>${u.staff_id || '—'}</td>
        <td>${u.full_name}</td>
        <td>${u.job_title || ROLE_LABELS[u.primary_role] || ''}</td>
        <td>${u.email}</td>
        <td>${u.status}</td>
      </tr>
    `).join('') : '<tr><td colspan="5" style="text-align:center;color:#9ca3af;padding:20px">No staff match this search.</td></tr>';
  }

  function renderParentCredentials() {
    const body = document.getElementById('parentCredentialsBody');
    if (!body) return;
    const q = (document.getElementById('parentCredSearch')?.value || '').trim().toLowerCase();
    const rows = allRealParents.filter(p => {
      if (!q) return true;
      const children = p.children || [];
      return p.full_name.toLowerCase().includes(q)
        || p.email.toLowerCase().includes(q)
        || children.some(c => c.full_name.toLowerCase().includes(q));
    });
    body.innerHTML = rows.length ? rows.map(p => {
      const children = p.children || [];
      const childrenText = children.length
        ? children.map(c => `${c.full_name} (${c.class_name})`).join(', ')
        : '—';
      return `
        <tr>
          <td>${p.full_name}</td>
          <td>${p.email}</td>
          <td>${p.phone || '—'}</td>
          <td>${childrenText}</td>
          <td>${p.status}</td>
        </tr>`;
    }).join('') : '<tr><td colspan="5" style="text-align:center;color:#9ca3af;padding:20px">No parents match this search.</td></tr>';
  }

  async function refreshAll() {
    await loadUsers();
    renderStats();
    renderUserTable();
    renderCredentials();
  }

  ['umSearch', 'umRoleFilter', 'umStatusFilter'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener(id === 'umSearch' ? 'input' : 'change', renderUserTable);
  });

  document.getElementById('credSearch')?.addEventListener('input', renderCredentials);
  document.getElementById('parentCredSearch')?.addEventListener('input', renderParentCredentials);

  const credToggle = document.getElementById('umCredentialsToggleBtn');
  if (credToggle) {
    credToggle.addEventListener('click', () => {
      const section = document.getElementById('credentialsSection');
      if (section) section.style.display = section.style.display === 'none' ? 'block' : 'none';
    });
  }

  const parentCredToggle = document.getElementById('umParentCredentialsToggleBtn');
  if (parentCredToggle) {
    parentCredToggle.addEventListener('click', () => {
      const section = document.getElementById('parentCredentialsSection');
      if (section) section.style.display = section.style.display === 'none' ? 'block' : 'none';
    });
  }

  // Credentials print as their own A4 document (not a print of this page):
  // printing the page cut columns off on phones and in the app, so parents'
  // names and their children went missing. Every column fits and wraps here.
  // Prints whatever the list's search box is filtering to (all if empty).
  window.printCredSection = function (sectionId) {
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const isParents = sectionId === 'parentCredentialsSection';
    const q = (document.getElementById(isParents ? 'parentCredSearch' : 'credSearch')?.value || '').trim().toLowerCase();
    let head, rows, title, count;

    if (isParents) {
      const list = allRealParents
        .filter(p => !q || p.full_name.toLowerCase().includes(q) || (p.email || '').toLowerCase().includes(q)
          || (p.children || []).some(c => c.full_name.toLowerCase().includes(q)))
        .sort((a, b) => a.full_name.localeCompare(b.full_name));
      title = 'Parent Login Credentials';
      count = `${list.length} parent account${list.length === 1 ? '' : 's'}`;
      head = '<th style="width:4%">S/N</th><th style="width:22%">Parent / Guardian</th><th style="width:14%">Phone</th><th style="width:24%">Login Email</th><th>Children (Class · Adm. No.)</th><th style="width:9%">Status</th>';
      rows = list.map((p, i) => `<tr><td>${i + 1}</td><td><b>${esc(p.full_name)}</b></td><td>${esc(p.phone || '—')}</td><td class="mail">${esc(p.email || '—')}</td>
        <td>${(p.children || []).length ? p.children.map(c => `<div>${esc(c.full_name)} <small>${esc(c.class_name || '')}${c.admission_no ? ' · ' + esc(c.admission_no) : ''}</small></div>`).join('') : '—'}</td>
        <td>${esc(p.status)}</td></tr>`).join('');
    } else {
      const list = allUsers.filter(u => u.primary_role !== 'parent')
        .filter(u => !q || u.full_name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
        .sort((a, b) => a.full_name.localeCompare(b.full_name));
      title = 'Staff Login Credentials';
      count = `${list.length} staff account${list.length === 1 ? '' : 's'}`;
      head = '<th style="width:5%">S/N</th><th style="width:13%">Staff ID</th><th style="width:25%">Full Name</th><th style="width:22%">Job Title</th><th>Login Email</th><th style="width:10%">Status</th>';
      rows = list.map((u, i) => `<tr><td>${i + 1}</td><td>${esc(u.staff_id || '—')}</td><td><b>${esc(u.full_name)}</b></td>
        <td>${esc(u.job_title || ROLE_LABELS[u.primary_role] || '')}</td><td class="mail">${esc(u.email)}</td><td>${esc(u.status)}</td></tr>`).join('');
    }

    const w = window.RCA_PWA?.openDocWindow ? window.RCA_PWA.openDocWindow() : window.open('', '_blank');
    if (!w) { alert('Please allow pop-ups for this site to print the list.'); return; }
    const logo = new URL('../assets/images/logo.png', location.href).href;
    const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    w.document.open();
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>${title} — Royal Crystal Academy</title><style>
        * { box-sizing:border-box; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
        html, body { margin:0; background:#e5e7eb; font-family:Arial, Helvetica, sans-serif; color:#1f2937; font-size:11px; }
        @page { size:A4 portrait; margin:12mm 10mm; }
        .toolbar { position:sticky; top:0; z-index:5; display:flex; gap:8px; justify-content:center; padding:8px; background:#111827; }
        .toolbar button { font:700 13px Arial; padding:8px 16px; border:0; border-radius:8px; cursor:pointer; background:#c9960c; color:#fff; }
        .toolbar button.alt { background:#374151; }
        .sheet { width:210mm; margin:12px auto; background:#fff; padding:12mm 10mm; box-shadow:0 2px 12px rgba(0,0,0,.15); }
        @media screen { .sheet { zoom: var(--fit, 1); } }
        @media print { html, body { background:#fff; } .toolbar { display:none; } .sheet { width:auto; margin:0; padding:0; box-shadow:none; } }
        .hd { display:flex; align-items:center; gap:12px; border-bottom:3px solid #c9960c; padding-bottom:8px; margin-bottom:10px; }
        .hd img { width:52px; height:52px; object-fit:contain; }
        .hd .n { font-family:Georgia, serif; font-weight:700; color:#6B0F1A; font-size:20px; text-transform:uppercase; }
        .hd .m { font-style:italic; color:#9a7a10; font-size:12px; }
        h1 { font-size:16px; color:#13306b; margin:0 0 2px; }
        .meta { color:#6b7280; margin-bottom:10px; }
        table { width:100%; border-collapse:collapse; table-layout:fixed; }
        thead { display:table-header-group; }      /* header repeats on every page */
        th { background:#13306b; color:#fff; text-align:left; padding:6px; font-size:10px; text-transform:uppercase; }
        td { padding:6px; border-bottom:1px solid #d6deeb; vertical-align:top; word-wrap:break-word; overflow-wrap:anywhere; }
        tr:nth-child(even) td { background:#f5f8fd; }
        tr { page-break-inside:avoid; break-inside:avoid; }
        td.mail { font-family:Consolas, monospace; font-size:10px; }
        td small { color:#6b7280; }
        .note { margin-top:10px; color:#6b7280; font-size:10px; }
      </style></head><body>
      <div class="toolbar"><button onclick="window.print()">🖨 Print / Save as PDF</button><button class="alt" onclick="window.close()">Close</button></div>
      <div class="sheet">
        <div class="hd"><img src="${logo}" alt=""><div><div class="n">Royal Crystal Academy</div><div class="m">Moral, Excellence &amp; Greatness</div></div></div>
        <h1>${title}</h1>
        <div class="meta">${count}${q ? ` · search: “${esc(q)}”` : ''} · printed ${today}</div>
        <table><thead><tr>${head}</tr></thead><tbody>${rows || '<tr><td colspan="6" style="text-align:center;padding:16px">Nothing to print.</td></tr>'}</tbody></table>
        <div class="note">${isParents
          ? 'Parents log in at royalcrystalacademy.com.ng/parent-login.html with their email or phone number. First-time parents use the activation code from the school.'
          : 'Staff log in at royalcrystalacademy.com.ng/admin/login.html. Passwords are not shown — use Reset PW in User Management to set a new one.'}
          Keep this list private.</div>
      </div>
      <script>(function(){function fit(){document.documentElement.style.setProperty('--fit',String(Math.min(1,(window.innerWidth-12)/794)));}fit();window.addEventListener('resize',fit);
        window.addEventListener('load',function(){setTimeout(function(){window.print();},300);});})();<\/script>
      </body></html>`);
    w.document.close();
  };

  /* ============================================================
     CREATE / EDIT MODAL
     ============================================================ */
  function randomPassword() {
    const chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#!';
    let pwd = '';
    for (let i = 0; i < 10; i++) pwd += chars[Math.floor(Math.random() * chars.length)];
    return pwd;
  }

  function populateClassCheckboxes(containerId, checked) {
    const box = document.getElementById(containerId);
    if (!box) return;
    box.innerHTML = allClasses.map(c => `
      <label style="display:flex;align-items:center;gap:6px;font-size:0.8rem;cursor:pointer">
        <input type="checkbox" value="${c}" ${checked.includes(c) ? 'checked' : ''}> ${c}
      </label>`).join('');
  }

  /* ---- Subjects follow the teacher's classes ----
     The list shows exactly the subjects of the classes chosen above, with
     each class's own names (e.g. Nursery 3: English Studies, Numeracy
     Thinking, …; Basic 1–6: the Basic list). A subject taught in two class
     groups is one tick (same subject). Subjects already on the account but
     not taught in the chosen classes are listed separately so they can be
     unticked. Nothing is saved until "Save". */
  function chosenClasses() {
    const role = document.getElementById('fPrimaryRole')?.value;
    const alsoFT = document.getElementById('fAlsoFormTeacher')?.checked;
    const fc = (role === 'class_teacher' || (role === 'subject_teacher' && alsoFT)) ? (document.getElementById('fFormClass')?.value || '') : '';
    const others = [...document.querySelectorAll('#fClassesCheckboxes input:checked')].map(i => i.value);
    return [...new Set([fc, ...others].filter(Boolean))];
  }
  // One heading per curriculum: Pre-Nursery, Nursery 1, 2, 3, Basic 1–6.
  function subjectGroupsFor(classes) {
    const groups = new Map();
    classes.forEach(c => {
      let key, label, list;
      if (window.isNurseryClass && window.isNurseryClass(c)) {
        const lvl = window.nurseryLevel ? window.nurseryLevel(c) : null;
        key = 'n:' + (lvl || c);
        label = ({ pre: 'Pre-Nursery', n1: 'Nursery 1', n2: 'Nursery 2', n3: 'Nursery 3' })[lvl] || c;
        list = (window.getSubjectsForClass ? window.getSubjectsForClass(c) : []) || [];
      } else {
        key = 'basic'; label = 'Basic 1–6';
        // Basic: every subject, including the ones that start/stop at a term.
        list = (window.SCHOOL_SUBJECTS || []).map(s => ({ id: s.id, name: s.name + (s.until ? ' (until 1st Term 2026/27)' : s.from ? ' (from 2nd Term 2026/27)' : '') }));
      }
      const g = groups.get(key) || { label, classes: [], list };
      g.classes.push(c);
      groups.set(key, g);
    });
    return [...groups.values()];
  }
  function populateSubjectCheckboxes(containerId, checked) {
    const box = document.getElementById(containerId);
    if (!box) return;
    const ticked = new Set(checked || []);
    const classes = chosenClasses();
    const cb = (s, on) => `
      <label style="display:flex;align-items:center;gap:6px;font-size:0.8rem;cursor:pointer">
        <input type="checkbox" value="${s.id}" ${on ? 'checked' : ''}> ${s.name}
      </label>`;
    const grid = inner => `<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px;margin:4px 0 10px">${inner}</div>`;
    box.style.display = 'block';
    if (!classes.length) {
      box.innerHTML = `<p style="font-size:0.78rem;color:#92400e;margin:0 0 6px">Choose the class(es) above first — the subjects of those classes will appear here.</p>` +
        (ticked.size ? grid(allSubjects.filter(s => ticked.has(s.id)).map(s => cb(s, true)).join('')) : '');
      return;
    }
    const groups = subjectGroupsFor(classes);
    const shown = new Set();
    let html = groups.map((g, gi) => {
      g.list.forEach(s => shown.add(s.id));
      return `<div style="display:flex;justify-content:space-between;align-items:baseline;margin-top:${gi ? 6 : 0}px">
          <strong style="font-size:0.8rem;color:var(--color-primary)">${g.label} subjects <span style="color:#6b7280;font-weight:400">(${g.classes.join(', ')})</span></strong>
          <a href="#" data-tick-group="${gi}" style="font-size:0.74rem">Tick all</a></div>` +
        grid(g.list.map(s => cb(s, ticked.has(s.id))).join(''));
    }).join('');
    const leftovers = [...ticked].filter(id => !shown.has(id));
    if (leftovers.length) {
      const name = id => (allSubjects.find(s => s.id === id) || {}).name || id;
      html += `<strong style="font-size:0.78rem;color:#92400e">Other subjects on this account (not taught in the classes above — untick to remove)</strong>` +
        grid(leftovers.map(id => cb({ id, name: name(id) }, true)).join(''));
    }
    box.innerHTML = html;
    box.querySelectorAll('[data-tick-group]').forEach(a => a.addEventListener('click', e => {
      e.preventDefault();
      const g = groups[+a.dataset.tickGroup];
      g.list.forEach(s => box.querySelectorAll(`input[value="${s.id}"]`).forEach(i => { i.checked = true; }));
    }));
    // The same subject in two groups is one tick: keep copies in step.
    box.addEventListener('change', e => {
      const i = e.target;
      if (i && i.type === 'checkbox') box.querySelectorAll(`input[value="${i.value}"]`).forEach(o => { o.checked = i.checked; });
    });
  }
  // Re-draw the subjects when the classes change, keeping what is ticked.
  function refreshSubjectsForClasses() {
    const now = [...new Set([...document.querySelectorAll('#fSubjectsCheckboxes input:checked')].map(i => i.value))];
    populateSubjectCheckboxes('fSubjectsCheckboxes', now);
  }
  document.getElementById('fFormClass')?.addEventListener('change', refreshSubjectsForClasses);
  document.getElementById('fClassesCheckboxes')?.addEventListener('change', refreshSubjectsForClasses);
  document.getElementById('fAlsoFormTeacher')?.addEventListener('change', refreshSubjectsForClasses);
  document.getElementById('fPrimaryRole')?.addEventListener('change', refreshSubjectsForClasses);

  function populateFormClassSelect(selected) {
    const sel = document.getElementById('fFormClass');
    if (!sel) return;
    sel.innerHTML = '<option value="">— Select form class —</option>' +
      allClasses.map(c => `<option value="${c}" ${c === selected ? 'selected' : ''}>${c}</option>`).join('');
  }

  function updateRoleFieldVisibility(role, alsoFormTeacher) {
    const classesGroup   = document.getElementById('fClassesGroup');
    const subjectsGroup  = document.getElementById('fSubjectsGroup');
    const formClassGroup = document.getElementById('fFormClassGroup');
    const alsoFTGroup    = document.getElementById('alsoFormTeacherGroup');

    const isClassTeacher   = role === 'class_teacher';
    const isSubjectTeacher = role === 'subject_teacher';

    // Form teachers can also teach subjects in other classes (e.g. both
    // Basic 3A and 3B), so they get the class list too.
    if (classesGroup)  classesGroup.style.display  = (isClassTeacher || isSubjectTeacher) ? 'block' : 'none';
    const lbl = classesGroup && classesGroup.querySelector('.um-form-label');
    const hint = classesGroup && classesGroup.querySelector('.um-form-hint');
    if (lbl) lbl.textContent = isClassTeacher ? 'Other Classes They Teach (as subject teacher)' : 'Assigned Classes';
    if (hint) hint.textContent = isClassTeacher
      ? 'Optional. Tick any other class where this form teacher records scores for the subjects ticked below (e.g. Basic 3B as well as 3A).'
      : 'Select all classes this teacher teaches in';
    if (subjectsGroup) subjectsGroup.style.display = (isClassTeacher || isSubjectTeacher) ? 'block' : 'none';
    if (alsoFTGroup)   alsoFTGroup.style.display    = isSubjectTeacher ? 'block' : 'none';
    if (formClassGroup) formClassGroup.style.display =
      (isClassTeacher || (isSubjectTeacher && alsoFormTeacher)) ? 'block' : 'none';
  }

  function autoGenerateEmail(fullName) {
    const parts = fullName.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '';
    const first = parts[0].replace(/[^a-z]/g, '');
    const last  = parts[parts.length - 1].replace(/[^a-z]/g, '');
    return `${first}.${last}@${window.RCA_CONFIG?.SCHOOL_DOMAIN || 'royalcrystalacademy.com.ng'}`;
  }

  function openCreateModal() {
    editingUserId = null;
    document.getElementById('modalTitle').textContent = 'Create New Account';
    document.getElementById('modalSaveBtn').textContent = 'Create Account';
    document.getElementById('modalAlert').style.display = 'none';

    document.getElementById('fFullName').value  = '';
    document.getElementById('fPrimaryRole').value = '';
    document.getElementById('fEmail').value     = '';
    document.getElementById('fEmail').dataset.dirty = '';
    document.getElementById('fJobTitle').value  = '';
    document.getElementById('fPhone').value     = '';
    document.getElementById('fAlsoFormTeacher').checked = false;
    // Default to the same shared default every parent account gets
    // (RCA@2026!) rather than a random string — a random password that
    // isn't reliably written down/relayed leaves the account stuck with
    // a password nobody actually knows. Admins can still hit "Generate"
    // for a random one if they specifically want that instead.
    document.getElementById('fPassword').value  = 'RCA@2026!';
    document.getElementById('fPasswordGroup').style.display = 'block';

    populateClassCheckboxes('fClassesCheckboxes', []);
    populateFormClassSelect('');
    populateSubjectCheckboxes('fSubjectsCheckboxes', []);
    updateRoleFieldVisibility('', false);

    document.getElementById('createEditModal').classList.add('open');
  }

  function openEditModal(userId) {
    const u = allUsers.find(x => x.id === userId);
    if (!u) return;
    editingUserId = userId;

    document.getElementById('modalTitle').textContent = 'Edit Account';
    document.getElementById('modalSaveBtn').textContent = 'Save Changes';
    document.getElementById('modalAlert').style.display = 'none';

    document.getElementById('fFullName').value    = u.full_name || '';
    document.getElementById('fPrimaryRole').value = u.primary_role || '';
    document.getElementById('fEmail').value       = u.email || '';
    document.getElementById('fEmail').dataset.dirty = '1';
    document.getElementById('fJobTitle').value    = u.job_title || '';
    document.getElementById('fPhone').value       = u.phone || '';
    document.getElementById('fPasswordGroup').style.display = 'none'; // reset via its own flow

    const linkedClasses  = u.linked_classes  || [];
    const linkedSubjects = u.linked_subjects || [];
    const formClass = linkedClasses[0] || '';
    const alsoFT = u.primary_role === 'subject_teacher' && !!formClass;
    document.getElementById('fAlsoFormTeacher').checked = alsoFT;

    populateClassCheckboxes('fClassesCheckboxes', u.primary_role === 'class_teacher' ? linkedClasses.slice(1) : linkedClasses);
    populateFormClassSelect(formClass);
    populateSubjectCheckboxes('fSubjectsCheckboxes', linkedSubjects);
    updateRoleFieldVisibility(u.primary_role, alsoFT);

    document.getElementById('createEditModal').classList.add('open');
  }

  document.getElementById('fPrimaryRole')?.addEventListener('change', e => {
    updateRoleFieldVisibility(e.target.value, document.getElementById('fAlsoFormTeacher').checked);
  });
  document.getElementById('fAlsoFormTeacher')?.addEventListener('change', e => {
    updateRoleFieldVisibility(document.getElementById('fPrimaryRole').value, e.target.checked);
  });
  document.getElementById('fFullName')?.addEventListener('input', e => {
    const emailEl = document.getElementById('fEmail');
    if (emailEl && !emailEl.dataset.dirty) emailEl.value = autoGenerateEmail(e.target.value);
  });
  document.getElementById('fEmail')?.addEventListener('input', e => { e.target.dataset.dirty = '1'; });
  document.getElementById('generatePwdBtn')?.addEventListener('click', () => {
    document.getElementById('fPassword').value = randomPassword();
  });

  function closeCreateEditModal() {
    document.getElementById('createEditModal').classList.remove('open');
  }
  document.getElementById('modalClose')?.addEventListener('click', closeCreateEditModal);
  document.getElementById('modalCancelBtn')?.addEventListener('click', closeCreateEditModal);
  document.getElementById('createEditModal')?.addEventListener('click', e => {
    if (e.target.id === 'createEditModal') closeCreateEditModal();
  });

  document.getElementById('modalSaveBtn')?.addEventListener('click', async () => {
    const fullName = document.getElementById('fFullName').value.trim();
    const role     = document.getElementById('fPrimaryRole').value;
    const email    = document.getElementById('fEmail').value.trim();
    const jobTitle = document.getElementById('fJobTitle').value.trim();
    const phone    = document.getElementById('fPhone').value.trim();
    const password = document.getElementById('fPassword').value.trim();
    const alertEl  = document.getElementById('modalAlert');

    if (!fullName || !role || !email || (!editingUserId && !password)) {
      alertEl.textContent = 'Please fill in full name, role, email' + (!editingUserId ? ' and password' : '') + '.';
      alertEl.style.cssText = 'display:block;background:#fee2e2;border:1px solid #fca5a5;color:#991b1b;border-radius:8px;padding:10px 14px;margin-bottom:14px;font-size:0.82rem';
      return;
    }

    let linkedClasses = [];
    let linkedSubjects = [];
    if (role === 'class_teacher') {
      const formClass = document.getElementById('fFormClass').value;
      const others = [...document.querySelectorAll('#fClassesCheckboxes input:checked')].map(i => i.value);
      // The form class always comes first (linked_classes[0] = form class).
      if (formClass) linkedClasses = [formClass, ...others.filter(c => c !== formClass)];
      linkedSubjects = [...document.querySelectorAll('#fSubjectsCheckboxes input:checked')].map(i => i.value).filter((v, i, a) => a.indexOf(v) === i);
    } else if (role === 'subject_teacher') {
      linkedClasses  = [...document.querySelectorAll('#fClassesCheckboxes input:checked')].map(i => i.value);
      linkedSubjects = [...document.querySelectorAll('#fSubjectsCheckboxes input:checked')].map(i => i.value).filter((v, i, a) => a.indexOf(v) === i);
      if (document.getElementById('fAlsoFormTeacher').checked) {
        const formClass = document.getElementById('fFormClass').value;
        if (formClass) linkedClasses = [formClass, ...linkedClasses.filter(c => c !== formClass)];
      }
    }

    const saveBtn = document.getElementById('modalSaveBtn');
    saveBtn.disabled = true;

    try {
      if (editingUserId) {
        await window.RCA_API.updateUser(editingUserId, {
          full_name: fullName, email, job_title: jobTitle, phone, primary_role: role,
          linked_classes: linkedClasses, linked_subjects: linkedSubjects
        });
      } else {
        await window.RCA_API.createUser({
          full_name: fullName, email, job_title: jobTitle, phone, primary_role: role, password,
          linked_classes: linkedClasses, linked_subjects: linkedSubjects
        });
      }
    } catch (e) {
      saveBtn.disabled = false;
      alertEl.textContent = 'Could not save: ' + e.message;
      alertEl.style.cssText = 'display:block;background:#fee2e2;border:1px solid #fca5a5;color:#991b1b;border-radius:8px;padding:10px 14px;margin-bottom:14px;font-size:0.82rem';
      return;
    }

    saveBtn.disabled = false;
    const wasCreating = !editingUserId;
    closeCreateEditModal();
    await refreshAll();

    // Surface the login credentials on creation (same as the Add Parent
    // flow) so the password actually gets relayed instead of silently
    // vanishing once the modal closes — this is exactly what left several
    // teacher accounts unreachable (a random password shown once, never
    // written down, with no confirmation to catch it).
    if (wasCreating) {
      const toast = document.createElement('div');
      toast.textContent = `✅ Account created for ${fullName}. Login: ${email} / ${password}. They will be asked to choose their own password at first login.`;
      toast.style.cssText = 'position:fixed;bottom:24px;right:24px;background:#059669;color:#fff;padding:14px 20px;border-radius:10px;z-index:9999;font-size:0.85rem;font-weight:600;max-width:400px;box-shadow:0 4px 12px rgba(0,0,0,0.2)';
      document.body.appendChild(toast);
      setTimeout(() => toast.remove(), 8000);
    }
  });

  document.getElementById('createUserBtn')?.addEventListener('click', openCreateModal);

  /* ============================================================
     VIEW MODAL
     ============================================================ */
  function openViewModal(userId) {
    const u = allUsers.find(x => x.id === userId);
    if (!u) return;
    const body = document.getElementById('viewModalBody');
    const rows = [
      ['Full Name', u.full_name], ['Email', u.email], ['Phone', u.phone || '—'],
      ['Role', ROLE_LABELS[u.primary_role] || u.primary_role], ['Job Title', u.job_title || '—'],
      ['Staff ID', u.staff_id || '—'], ['Status', u.status],
      ['Assigned Classes', (u.linked_classes || []).join(', ') || '—'],
      ['Assigned Subjects', (u.linked_subjects || []).join(', ') || '—'],
    ];
    body.innerHTML = `<div style="display:flex;flex-direction:column;gap:2px">${rows.map(([l, v]) =>
      `<div style="display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid #f3f4f6;font-size:0.85rem">
         <span style="color:#6b7280">${l}</span><span style="color:#111827;font-weight:600;text-align:right">${v}</span>
       </div>`
    ).join('')}</div>`;

    document.getElementById('viewModalEditBtn').style.display = isIctAdmin ? 'inline-flex' : 'none';
    document.getElementById('viewModalEditBtn').onclick = () => {
      closeViewModal();
      openEditModal(userId);
    };
    document.getElementById('viewModal').classList.add('open');
  }
  function closeViewModal() { document.getElementById('viewModal').classList.remove('open'); }
  document.getElementById('viewModalClose')?.addEventListener('click', closeViewModal);
  document.getElementById('viewModalCloseBtn')?.addEventListener('click', closeViewModal);
  document.getElementById('viewModal')?.addEventListener('click', e => {
    if (e.target.id === 'viewModal') closeViewModal();
  });

  /* ============================================================
     RESET PASSWORD MODAL
     ============================================================ */
  let resetUserId = null;
  // Every time it opens the window starts fresh (button visible, empty box),
  // however it was closed last time — the button used to stay hidden after
  // one reset, so the next Reset PW looked like it wouldn't load.
  function openResetModal(userId) {
    resetUserId = userId;
    const u = allUsers.find(x => x.id === userId);
    document.getElementById('resetModalBody').innerHTML = `
      <p style="font-size:0.85rem;color:#374151;margin:0 0 10px">Set a new password for <strong>${u?.full_name || ''}</strong>. They log in with it and can then change it under <strong>Change Password</strong>.</p>
      <label style="font-size:0.78rem;font-weight:600;color:#374151;display:block;margin-bottom:4px">New password (optional)</label>
      <input type="text" id="resetNewPassword" class="form-control" autocomplete="off" placeholder="Leave empty to create one automatically">
      <small style="color:#6b7280;font-size:0.72rem">At least 8 characters, with a letter and a number.</small>
      <div id="resetResult" style="margin-top:10px"></div>`;
    const btn = document.getElementById('resetConfirmBtn');
    btn.style.display = '';
    btn.disabled = false;
    btn.textContent = 'Set New Password';
    document.getElementById('resetModalCancelBtn').textContent = 'Cancel';
    document.getElementById('resetModal').classList.add('open');
  }
  function closeResetModal() { document.getElementById('resetModal').classList.remove('open'); }
  document.getElementById('resetModalClose')?.addEventListener('click', closeResetModal);
  document.getElementById('resetModalCancelBtn')?.addEventListener('click', closeResetModal);

  document.getElementById('resetConfirmBtn')?.addEventListener('click', async () => {
    if (!resetUserId) return;
    const btn = document.getElementById('resetConfirmBtn');
    const typed = (document.getElementById('resetNewPassword')?.value || '').trim();
    const out = document.getElementById('resetResult');
    if (typed && (typed.length < 8 || !/[A-Za-z]/.test(typed) || !/\d/.test(typed))) {
      out.innerHTML = '<p style="color:#dc2626;font-size:0.8rem;margin:0">The password needs at least 8 characters, with a letter and a number.</p>';
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Saving…';
    out.innerHTML = '';
    try {
      const result = await window.RCA_API.resetPassword(resetUserId, typed);
      out.innerHTML =
        `<p style="font-size:0.85rem;color:#065f46;background:#d1fae5;border:1px solid #6ee7b7;border-radius:8px;padding:12px;margin:0">
           ✅ New password: <strong style="font-size:1rem;letter-spacing:0.03em">${result.temp_password}</strong><br>
           <span style="font-size:0.78rem">Give it to ${result.email} in person or by private message. They will be asked to choose their own password when they first log in with it.</span>
         </p>`;
      btn.style.display = 'none';
      document.getElementById('resetModalCancelBtn').textContent = 'Close';
    } catch (e) {
      out.innerHTML = `<p style="color:#dc2626;font-size:0.85rem;margin:0">Could not reset password: ${e.message}</p>`;
      btn.disabled = false;
      btn.textContent = 'Set New Password';
    }
  });
  document.getElementById('resetModal')?.addEventListener('click', e => {
    if (e.target.id === 'resetModal') closeResetModal();
  });

  /* ============================================================
     DEACTIVATE / ACTIVATE MODAL
     ============================================================ */
  let deactUserId = null;
  function openDeactModal(userId) {
    deactUserId = userId;
    const u = allUsers.find(x => x.id === userId);
    if (!u) return;
    const activating = u.status !== 'active';
    document.getElementById('deactModalTitle').textContent = activating ? 'Activate Account' : 'Deactivate Account';
    document.getElementById('deactModalBody').innerHTML =
      `<p style="font-size:0.85rem;color:#374151">${activating ? 'Reactivate' : 'Deactivate'} <strong>${u.full_name}</strong>'s account? ${activating ? 'They will be able to log in again.' : 'They will not be able to log in until reactivated.'}</p>`;
    document.getElementById('deactConfirmBtn').textContent = activating ? 'Activate' : 'Deactivate';
    document.getElementById('deactModal').classList.add('open');
  }
  function closeDeactModal() { document.getElementById('deactModal').classList.remove('open'); }
  document.getElementById('deactModalClose')?.addEventListener('click', closeDeactModal);
  document.getElementById('deactCancelBtn')?.addEventListener('click', closeDeactModal);
  document.getElementById('deactModal')?.addEventListener('click', e => {
    if (e.target.id === 'deactModal') closeDeactModal();
  });

  document.getElementById('deactConfirmBtn')?.addEventListener('click', async () => {
    if (!deactUserId) return;
    const u = allUsers.find(x => x.id === deactUserId);
    if (!u) return;
    const newStatus = u.status === 'active' ? 'deactivated' : 'active';
    const btn = document.getElementById('deactConfirmBtn');
    btn.disabled = true;
    try {
      await window.RCA_API.updateUser(deactUserId, { status: newStatus });
    } catch (e) {
      alert('Could not update status: ' + e.message);
      btn.disabled = false;
      return;
    }
    btn.disabled = false;
    closeDeactModal();
    await refreshAll();
  });

  /* ---- Reset parent login: clears the lockout and gives the parent a
     fresh one-time code (shown once, printable). Never a shared password. ---- */
  const escH = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  async function resetParentLogin(userId) {
    const u = allUsers.find(x => x.id === userId);
    if (!confirm(`Reset ${u ? u.full_name : 'this parent'}'s login?\n\nThis unlocks the account and gives a new one-time code to print. The parent taps "Use my code" on the Parent Login page and chooses their own password. Any older code stops working.`)) return;
    let r;
    try { r = await window.RCA_API.call(`/parent-accounts/${userId}/reset-login`, { method: 'POST', body: {} }); }
    catch (e) { alert(e.message); return; }
    const when = d => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    const m = document.createElement('div');
    m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:center;justify-content:center;padding:16px';
    m.innerHTML = `
      <div style="background:#fff;border-radius:16px;width:100%;max-width:420px;padding:24px;box-shadow:0 20px 60px rgba(0,0,0,0.3)">
        <h3 style="margin:0 0 4px;color:var(--color-primary);font-size:1rem">Parent login reset</h3>
        <p style="font-size:0.82rem;color:#6b7280;margin:0 0 12px">For <strong>${escH(r.full_name)}</strong> · phone ${escH(r.phone_display)}</p>
        <div style="font-family:monospace;font-size:1.8rem;font-weight:700;letter-spacing:0.12em;text-align:center;background:#f3f4f6;border-radius:10px;padding:12px">${escH(r.code)}</div>
        <p style="font-size:0.78rem;color:#92400e;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:8px 10px;margin:12px 0">
          ⚠ This code is shown <strong>only now</strong>. Print it or write it down and give it to the parent. It works until <strong>${when(r.expires_at)}</strong>.</p>
        <div style="display:flex;gap:10px">
          <button class="btn btn-outline" style="flex:1" id="rplClose">Close</button>
          <button class="btn btn-primary" style="flex:1" id="rplPrint">🖨 Print Slip</button>
        </div>
      </div>`;
    document.body.appendChild(m);
    m.querySelector('#rplClose').onclick = () => m.remove();
    m.querySelector('#rplPrint').onclick = () => {
      const w = window.RCA_PWA?.openDocWindow ? window.RCA_PWA.openDocWindow() : window.open('', '_blank');
      if (!w) { alert('Please allow pop-ups to print the slip.'); return; }
      const logo = new URL('../assets/images/logo.png', location.href).href;
      w.document.open();
      w.document.write(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Parent Portal Login</title>
        <style>body{font-family:Arial,sans-serif;margin:0;padding:24px;color:#111827}.slip{border:2px dashed #13306b;border-radius:10px;padding:20px;max-width:480px;margin:auto}
        .h{display:flex;align-items:center;gap:10px;border-bottom:2px solid #c9960c;padding-bottom:8px;margin-bottom:12px}.h img{width:48px;height:48px}
        .n{font-family:Georgia,serif;font-weight:700;color:#13306b;font-size:18px;text-transform:uppercase}.code{font-family:monospace;font-size:28px;font-weight:700;letter-spacing:.15em;text-align:center;background:#eef3fb;border-radius:8px;padding:10px;margin:10px 0}
        ol{font-size:13px;padding-left:18px;line-height:1.6}small{color:#6b7280;font-size:11px}</style></head><body>
        <div class="slip"><div class="h"><img src="${logo}" alt=""><div><div class="n">Royal Crystal Academy</div><small>Parent Portal Login</small></div></div>
        <p style="font-size:13px;margin:0">Dear <strong>${escH(r.full_name)}</strong>, your one-time code is:</p>
        <div class="code">${escH(r.code)}</div>
        <ol><li>Go to <strong>www.royalcrystalacademy.com.ng/parent-login.html</strong></li><li>Tap the <strong>Use my code</strong> tab at the top (not the password box)</li>
        <li>Type your phone number (<strong>${escH(r.phone_display)}</strong>) and this code</li><li>Choose your own password, then log in</li></ol>
        <small>Code works until ${when(r.expires_at)}. Keep it private. Help: 08036721390 / 09080061094</small></div>
        <script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script></body></html>`);
      w.document.close();
    };
  }

  /* ---- Second Term 2026/2027 subject change: preview which teachers get
     Prevocational Studies / Social and Citizenship Studies, then confirm.
     Nothing changes until "Give new subjects" is pressed; old subjects are kept. ---- */
  const newSubjBtn = document.getElementById('umNewSubjectsBtn');
  if (newSubjBtn && isIctAdmin) {
    newSubjBtn.style.display = '';
    newSubjBtn.addEventListener('click', showNewSubjects);
  }
  async function showNewSubjects() {
    let r;
    try { r = await window.RCA_API.call('/users/new-subjects'); } catch (e) { alert(e.message); return; }
    const list = r.teachers || [];
    const m = document.createElement('div');
    m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:3000;display:flex;align-items:center;justify-content:center;padding:16px';
    m.innerHTML = `
      <div style="background:#fff;border-radius:16px;width:100%;max-width:600px;max-height:90vh;overflow:auto;padding:22px;box-shadow:0 20px 60px rgba(0,0,0,0.3)">
        <h3 style="margin:0 0 6px;color:var(--color-primary);font-size:1rem">New subjects from Second Term 2026/2027 (Basic 1–6)</h3>
        <p style="font-size:0.8rem;color:#4b5563;margin:0 0 12px;line-height:1.5">
          Agric Science + Home Economics → <strong>Prevocational Studies</strong><br>
          Social Studies + Civic Education → <strong>Social and Citizenship Studies</strong><br>
          Teachers keep their old subjects for First Term records. Form teachers don't need this when "Who records scores" is set to Form teachers — they get every subject automatically.
          Untick anyone who won't teach the new subject; you can also tick subjects for any teacher with <em>Edit</em>.</p>
        ${list.length ? `
          <div style="border:1px solid #e5e7eb;border-radius:10px;max-height:320px;overflow:auto">
            ${list.map(t => `<label style="display:flex;gap:10px;padding:9px 12px;border-bottom:1px solid #f3f4f6;cursor:pointer;font-size:0.82rem">
              <input type="checkbox" data-nst="${t.id}" checked style="margin-top:3px">
              <span><strong>${escH(t.full_name)}</strong> <span style="color:#6b7280">(now teaches ${escH(t.old_subjects.map(c => ({ agric: 'Agric Science', hec: 'Home Economics', soc: 'Social Studies', civ: 'Civic Education' })[c] || c).join(', ') || 'these subjects in some classes')})</span><br>
              Gets: <strong style="color:#065f46">${escH([...new Set([...t.add_subjects.map(s => s.name), ...t.add_pairs.map(p => p.name)])].join(', '))}</strong>
              ${t.add_pairs.length ? `<span style="color:#6b7280"> · in ${escH([...new Set(t.add_pairs.map(p => p.class_name))].join(', '))}</span>` : ''}</span></label>`).join('')}
          </div>
          <div style="display:flex;gap:10px;margin-top:14px">
            <button class="btn btn-outline" style="flex:1" id="nsClose">Cancel</button>
            <button class="btn btn-primary" style="flex:1" id="nsApply">Give new subjects</button>
          </div>`
        : `<p style="font-size:0.85rem;color:#065f46;background:#ecfdf5;border-radius:8px;padding:12px">✓ Nothing to do — no teacher with the old subjects is missing the new ones.</p>
           <div style="text-align:right;margin-top:12px"><button class="btn btn-outline" id="nsClose">Close</button></div>`}
      </div>`;
    document.body.appendChild(m);
    m.querySelector('#nsClose').onclick = () => m.remove();
    const apply = m.querySelector('#nsApply');
    if (apply) apply.onclick = async () => {
      const ids = [...m.querySelectorAll('[data-nst]')].filter(c => c.checked).map(c => c.dataset.nst);
      if (!ids.length) { alert('Tick at least one teacher.'); return; }
      if (!confirm(`Give the new subjects to ${ids.length} teacher${ids.length !== 1 ? 's' : ''}?`)) return;
      apply.disabled = true;
      try { const res = await window.RCA_API.call('/users/new-subjects', { method: 'POST', body: { ids } }); alert(res.message); }
      catch (e) { alert(e.message); apply.disabled = false; return; }
      m.remove();
      await refreshAll();
    };
  }

  /* Exposed for row-button onclick handlers */
  window.UM = {
    resetParentLogin,
    view: openViewModal,
    edit: openEditModal,
    resetPassword: openResetModal,
    toggleStatus: openDeactModal,
    unlockDetails: async (userId) => {
      if (!confirm('Unlock this account so they can edit their name/phone again?')) return;
      try {
        await window.RCA_API.updateUser(userId, { details_locked: false });
      } catch (e) {
        alert('Could not unlock: ' + e.message);
        return;
      }
      await renderParents();
    }
  };

  /* ============================================================
     PARENT ACCOUNTS SECTION
     ============================================================ */
  async function renderParents() {
    const list = document.getElementById('parentsList');
    if (!list || !window.RCA_API) return;

    list.innerHTML = '<p style="color:#9ca3af;font-size:0.85rem;text-align:center;padding:20px">Loading…</p>';

    try {
      const data = await window.RCA_API.call('/users/parents');
      allRealParents = data.parents || [];
    } catch (e) {
      list.innerHTML = `<p style="color:#dc2626;font-size:0.85rem;text-align:center;padding:20px">Could not load parents: ${e.message}</p>`;
      return;
    }

    renderParentCredentials();

    if (allRealParents.length === 0) {
      list.innerHTML = '<p style="color:#9ca3af;font-size:0.85rem;text-align:center;padding:20px">No parent accounts yet. Click + Add Parent Account to create one.</p>';
      return;
    }

    list.innerHTML = allRealParents.map(p => {
      const children = p.children || [];
      return `<div style="border:1px solid #e5e7eb;border-radius:10px;padding:14px 16px;margin-bottom:10px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">
        <div>
          <strong style="font-size:0.9rem;color:#111">${p.full_name}</strong>
          ${p.details_locked ? '<span style="font-size:0.68rem;color:#92400e;background:#fef3c7;padding:2px 8px;border-radius:20px;margin-left:6px" title="This parent saved their own details — locked from further self-edits">🔒 Locked</span>' : ''}
          <span style="display:block;font-size:0.78rem;color:#6b7280">${p.email} • ${p.phone || 'No phone'}</span>
          <span style="display:block;font-size:0.75rem;color:#1d4ed8;margin-top:4px">
            ${children.length > 0 ? '👦 ' + children.map(c => c.full_name + ' (' + c.class_name + ')').join(', ') : '⚠ No children linked yet'}
          </span>
        </div>
        <div style="display:flex;gap:8px">
          <button onclick="UM.edit(${p.id})" style="padding:6px 12px;background:#f3f4f6;color:#374151;border:none;border-radius:6px;font-size:0.75rem;font-weight:600;cursor:pointer">Edit</button>
          ${p.details_locked ? `<button onclick="UM.unlockDetails(${p.id})" style="padding:6px 12px;background:#fef3c7;color:#92400e;border:none;border-radius:6px;font-size:0.75rem;font-weight:600;cursor:pointer">🔓 Unlock</button>` : ''}
          <button onclick="linkChildModal(${p.id})" style="padding:6px 12px;background:#dbeafe;color:#1d4ed8;border:none;border-radius:6px;font-size:0.75rem;font-weight:600;cursor:pointer">+ Link Child</button>
          <button onclick="deleteParent(${p.id})" style="padding:6px 12px;background:#fef2f2;color:#dc2626;border:none;border-radius:6px;font-size:0.75rem;font-weight:600;cursor:pointer">Delete</button>
        </div>
      </div>`;
    }).join('');
  }

  async function loadRealStudents() {
    if (!window.RCA_API) return [];
    try {
      const data = await window.RCA_API.call('/students');
      return data.students || [];
    } catch (e) {
      console.warn('Could not load students:', e.message);
      return [];
    }
  }

  // checkedAdmNos is a Set, kept alive across re-renders (e.g. as the
  // search box filters the list) so a selection made while searching
  // "Chidi" isn't lost the moment the box is cleared and "Amaka" is
  // typed instead — a parent can pay for/be linked to children who
  // don't share their surname or search visibility.
  function renderStudentCheckboxes(containerId, students, checkedAdmNos) {
    const active = students.filter(s => s.status !== 'archived' && s.status !== 'inactive');
    const box = document.getElementById(containerId);
    box.innerHTML = active.length
      ? active.map(s => `
          <label style="display:flex;align-items:center;gap:8px;padding:6px 4px;cursor:pointer;font-size:0.82rem">
            <input type="checkbox" value="${s.admission_no}" ${checkedAdmNos.has(s.admission_no) ? 'checked' : ''} style="width:16px;height:16px">
            ${s.full_name} — ${s.class_name}
          </label>`).join('')
      : '<p style="color:#9ca3af;font-size:0.82rem;padding:4px">No matching students</p>';
  }

  window.showAddParentModal = async function() {
    const modal = document.getElementById('addParentModal');
    modal.classList.add('open');
    ['par_name', 'par_email', 'par_phone'].forEach(id => document.getElementById(id).value = '');
    document.getElementById('par_password').value = 'RCA@2026!';
    document.getElementById('parentModalAlert').style.display = 'none';

    allRealStudents = await loadRealStudents();
    addParentSelected = new Set();
    renderStudentCheckboxes('studentCheckboxes', allRealStudents, addParentSelected);

    const checkboxBox = document.getElementById('studentCheckboxes');
    checkboxBox.onchange = (e) => {
      if (!e.target.matches('input[type="checkbox"]')) return;
      if (e.target.checked) addParentSelected.add(e.target.value);
      else addParentSelected.delete(e.target.value);
    };

    const searchBox = document.getElementById('parentStudentSearch');
    if (searchBox) {
      searchBox.value = '';
      searchBox.oninput = () => {
        const q = searchBox.value.trim().toLowerCase();
        const filtered = allRealStudents.filter(s => s.full_name.toLowerCase().includes(q));
        renderStudentCheckboxes('studentCheckboxes', filtered, addParentSelected);
      };
    }
  };

  window.closeParentModal = function() {
    document.getElementById('addParentModal').classList.remove('open');
  };

  window.submitAddParent = async function() {
    const name  = document.getElementById('par_name').value.trim();
    const email = document.getElementById('par_email').value.trim();
    const phone = document.getElementById('par_phone').value.trim();
    const pass  = document.getElementById('par_password').value.trim();
    const alertEl = document.getElementById('parentModalAlert');

    if (!name || !email || !phone) {
      alertEl.textContent = 'Please fill in name, email and phone.';
      alertEl.style.display = 'block';
      return;
    }

    const checked = [...addParentSelected];

    try {
      await window.RCA_API.call('/users', {
        method: 'POST',
        body: { full_name: name, email, phone, password: pass, primary_role: 'parent', linked_children: checked }
      });
    } catch (e) {
      alertEl.textContent = 'Could not create account: ' + e.message;
      alertEl.style.display = 'block';
      return;
    }

    window.closeParentModal();
    renderParents();
    await refreshAll();

    const toast = document.createElement('div');
    toast.textContent = `✅ Parent account created for ${name}. Login: ${email} / ${pass}. They will be asked to choose their own password at first login.`;
    toast.style.cssText = 'position:fixed;bottom:24px;right:24px;background:#059669;color:#fff;padding:14px 20px;border-radius:10px;z-index:9999;font-size:0.85rem;font-weight:600;max-width:400px;box-shadow:0 4px 12px rgba(0,0,0,0.2)';
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 5000);
  };

  window.linkChildModal = async function(parentId) {
    if (allRealStudents.length === 0) allRealStudents = await loadRealStudents();
    // Works for any account, not just parent-role ones — a teacher who
    // is also a parent gets their child linked to their EXISTING staff
    // login (one account, both roles) rather than a second account
    // sharing the same email, which login can't reliably tell apart.
    const p = allRealParents.find(p => p.id === parentId) || allUsers.find(u => u.id === parentId);
    const linkedAdmNos = (p?.children || p?.linked_children || []).map(c => c.admission_no || c);

    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px';
    modal.innerHTML = `
      <div style="background:#fff;border-radius:16px;width:100%;max-width:400px;padding:24px;box-shadow:0 20px 60px rgba(0,0,0,0.3)">
        <h3 style="margin-bottom:12px;color:var(--color-primary);font-size:1rem">Link Child to ${p?.full_name}</h3>
        <input type="text" id="linkChildSearch" class="form-control" placeholder="Search by name…" style="margin-bottom:10px">
        <div id="linkChildCheckboxes" style="max-height:250px;overflow-y:auto;border:1px solid #e5e7eb;border-radius:8px;padding:10px;margin-bottom:16px"></div>
        <div style="display:flex;gap:10px">
          <button onclick="this.closest('[style*=fixed]').remove()" class="btn btn-outline" style="flex:1">Cancel</button>
          <button onclick="saveLinkedChildren(${parentId}, this)" class="btn btn-primary" style="flex:1">Save</button>
        </div>
      </div>`;
    document.body.appendChild(modal);

    linkChildSelected = new Set(linkedAdmNos);
    renderStudentCheckboxes('linkChildCheckboxes', allRealStudents, linkChildSelected);

    const checkboxBox = modal.querySelector('#linkChildCheckboxes');
    checkboxBox.onchange = (e) => {
      if (!e.target.matches('input[type="checkbox"]')) return;
      if (e.target.checked) linkChildSelected.add(e.target.value);
      else linkChildSelected.delete(e.target.value);
    };

    const searchBox = modal.querySelector('#linkChildSearch');
    searchBox.oninput = () => {
      const q = searchBox.value.trim().toLowerCase();
      const filtered = allRealStudents.filter(s => s.full_name.toLowerCase().includes(q));
      renderStudentCheckboxes('linkChildCheckboxes', filtered, linkChildSelected);
    };
  };

  window.saveLinkedChildren = async function(parentId, btn) {
    const modal = btn.closest('[style*="fixed"]');
    const checked = [...linkChildSelected];

    try {
      await window.RCA_API.call(`/users/${parentId}`, { method: 'PUT', body: { linked_children: checked } });
    } catch (e) {
      alert('Could not save: ' + e.message);
      return;
    }

    modal.remove();
    renderParents();
    await refreshAll();
  };

  window.deleteParent = async function(parentId) {
    if (!confirm('Delete this parent account?')) return;
    try {
      await window.RCA_API.call(`/users/${parentId}`, { method: 'DELETE' });
    } catch (e) {
      alert('Could not delete: ' + e.message);
      return;
    }
    renderParents();
    await refreshAll();
  };

  document.getElementById('addParentModal')?.addEventListener('click', function(e) {
    if (e.target === this) window.closeParentModal();
  });

  /* ============================================================
     INIT
     ============================================================ */
  if (!canManageAccounts) {
    const createBtn = document.getElementById('createUserBtn');
    if (createBtn) createBtn.style.display = 'none';
    const addParentBtn = document.querySelector('[onclick="showAddParentModal()"]');
    if (addParentBtn) addParentBtn.style.display = 'none';
  }

  // user-management.html?status=deactivated (linked from the Dashboard) opens
  // the list showing only deactivated accounts, each with a Reactivate button.
  const wantStatus = new URLSearchParams(location.search).get('status');
  const statusSel = document.getElementById('umStatusFilter');
  if (wantStatus && statusSel && [...statusSel.options].some(o => o.value === wantStatus)) statusSel.value = wantStatus;

  await refreshAll();
  renderParents();
});
