/* =============================================
   ADMISSION REGISTER — admission-register.js
   Royal Crystal Academy
   =============================================
   Reads/writes the real `students` table via RCA_API — this page and
   the Students page now share the exact same records (the register
   just shows admission-specific fields the Students page doesn't:
   previous_school, class_passed_previous, date_of_admission/completion,
   parent_address, docs on file). admission_no is the identifier used
   throughout (there's no separate register-only id).

   Class history / audit log aren't separately tracked columns — both
   tabs are reconstructed from activity_logs entries that mention this
   pupil's admission number.
*/

document.addEventListener('DOMContentLoaded', async function () {

  /* ── DATA ─────────────────────────────────── */
  var REGISTER = [];

  async function loadRegister() {
    REGISTER = await window.RCA_API.getStudents({ status: 'all' });
  }

  // The server can take several seconds to answer, so a pressed Confirm/Save
  // button says "Saving…" (and can't be pressed twice) until it does.
  function busy(btn, on) {
    if (!btn) return;
    if (on) { btn.dataset.label = btn.textContent; btn.textContent = 'Saving…'; }
    else if (btn.dataset.label) { btn.textContent = btn.dataset.label; }
    btn.disabled = on;
  }

  // After a save the window closes straight away; the list refreshes behind it.
  async function refreshRegister() {
    if (tableBody) tableBody.style.opacity = '0.5';
    await loadRegister();
    if (tableBody) tableBody.style.opacity = '';
    renderTable();
  }

  /* ── DOM REFS ─────────────────────────────── */
  var searchInput    = document.getElementById('arSearch');
  var classFilter    = document.getElementById('arClassFilter');
  var statusFilter   = document.getElementById('arStatusFilter');
  var tableBody      = document.getElementById('arTableBody');
  var totalCountEl   = document.getElementById('arTotalCount');
  var noResultsEl    = document.getElementById('arNoResults');
  var statTotal      = document.getElementById('statTotal');
  var statActive     = document.getElementById('statActive');
  var statGraduated  = document.getElementById('statGraduated');
  var statTransferred = document.getElementById('statTransferred');
  var statWithdrawn  = document.getElementById('statWithdrawn');
  var statNew        = document.getElementById('statNew');

  /* ── HELPERS ──────────────────────────────── */

  function getUser() {
    return window.CURRENT_USER || { full_name: 'Admin', primary_role: 'ict_admin' };
  }

  function fmtDate(d) {
    if (!d) return '—';
    var m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return '—';
    var dt = new Date(+m[1], +m[2] - 1, +m[3]);
    if (isNaN(dt)) return '—';
    return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  // Everything from the database is shown as plain text.
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function getInitials(name) {
    if (!name) return '?';
    return name.trim().split(/\s+/).map(function (p) { return p[0] || ''; })
      .join('').substring(0, 2).toUpperCase();
  }

  // Serial numbers aren't stored — they're just this record's rank in
  // admission-number order, computed fresh each render.
  function serialOf(r) {
    var sorted = REGISTER.slice().sort(function (a, b) {
      return (a.admission_no || '').localeCompare(b.admission_no || '');
    });
    return sorted.findIndex(function (x) { return x.admission_no === r.admission_no; }) + 1;
  }

  function getStatusBadge(status) {
    var map = {
      active:      '<span class="ar-badge ar-badge-active">Active</span>',
      graduated:   '<span class="ar-badge ar-badge-graduated">Graduated</span>',
      transferred: '<span class="ar-badge ar-badge-transferred">Transferred</span>',
      withdrawn:   '<span class="ar-badge ar-badge-withdrawn">Withdrawn</span>',
      deceased:    '<span class="ar-badge ar-badge-deceased">Deceased</span>',
      archived:    '<span class="ar-badge ar-badge-deceased">Removed</span>'
    };
    return map[status] || ('<span class="ar-badge ar-badge-active">' + esc(status || 'Active') + '</span>');
  }

  function closeModal(id) {
    var el = document.getElementById(id);
    if (el) el.classList.remove('open');
  }

  /* ── STATS ────────────────────────────────── */

  function renderStats() {
    var now = new Date();
    var thisMonth = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
    var counts = { total: 0, active: 0, graduated: 0, transferred: 0, withdrawn: 0, newThisMonth: 0 };
    REGISTER.forEach(function (r) {
      if (r.status === 'archived') return;
      counts.total++;
      if (r.status === 'active')      counts.active++;
      if (r.status === 'graduated')   counts.graduated++;
      if (r.status === 'transferred') counts.transferred++;
      if (r.status === 'withdrawn')   counts.withdrawn++;
      if (r.date_of_admission && r.date_of_admission.startsWith(thisMonth)) counts.newThisMonth++;
    });
    if (statTotal)       statTotal.textContent       = counts.total;
    if (statActive)      statActive.textContent      = counts.active;
    if (statGraduated)   statGraduated.textContent   = counts.graduated;
    if (statTransferred) statTransferred.textContent = counts.transferred;
    if (statWithdrawn)   statWithdrawn.textContent   = counts.withdrawn;
    if (statNew)         statNew.textContent         = counts.newThisMonth;
  }

  /* ── FILTER ───────────────────────────────── */

  function getFiltered() {
    var term   = (searchInput ? searchInput.value : '').trim().toLowerCase();
    var cls    = classFilter   ? classFilter.value   : '';
    var status = statusFilter  ? statusFilter.value  : '';
    return REGISTER.filter(function (r) {
      if (term) {
        var hit = (r.full_name        || '').toLowerCase().includes(term) ||
                  (r.admission_no     || '').toLowerCase().includes(term) ||
                  (r.parent_name      || '').toLowerCase().includes(term) ||
                  (r.parent_phone     || '').toLowerCase().includes(term) ||
                  (r.previous_school  || '').toLowerCase().includes(term) ||
                  (r.class_name       || '').toLowerCase().includes(term);
        if (!hit) return false;
      }
      if (cls    && r.class_name !== cls)    return false;
      // Removed records (duplicates/mistakes) only show under their own filter.
      if (r.status === 'archived' && status !== 'archived') return false;
      if (status === 'repeating') { if (!repeatingNow(r) || (r.status || 'active') !== 'active') return false; }
      else if (status && r.status !== status) return false;
      return true;
    });
  }

  /* ── TABLE RENDER ─────────────────────────── */

  function renderTable() {
    var filtered = getFiltered();
    renderStats();
    if (totalCountEl)
      totalCountEl.textContent = filtered.length + ' record' + (filtered.length !== 1 ? 's' : '');

    if (!filtered.length) {
      tableBody.innerHTML = '';
      if (noResultsEl) noResultsEl.style.display = 'block';
      return;
    }
    if (noResultsEl) noResultsEl.style.display = 'none';

    var sorted = filtered.slice().sort(function (a, b) {
      return (a.admission_no || '').localeCompare(b.admission_no || '');
    });

    tableBody.innerHTML = sorted.map(function (r, i) {
      var female = (r.gender || '').toLowerCase() === 'female';
      var rep = repeatingNow(r);
      var id = esc(r.admission_no || '');
      var sub = [female ? 'Girl' : 'Boy'];
      if (r.date_of_birth && fmtDate(r.date_of_birth) !== '—') sub.push('Born ' + fmtDate(r.date_of_birth));
      return '<tr class="ar-row ar-st-' + esc(r.status || 'active') + '">' +
        '<td class="col-serial" data-label="S/N">' + (i + 1) + '</td>' +
        '<td class="col-name"><div class="ar-pupil">' +
          '<div class="row-avatar ' + (female ? 'ar-avatar-female' : 'ar-avatar-male') + '">' + esc(getInitials(r.full_name)) + '</div>' +
          '<div class="ar-pupil-txt"><button type="button" class="ar-name ar-name-btn" data-ar="view" data-id="' + id + '">' + esc(r.full_name || '—') + '</button>' +
          '<div class="ar-sub"><span class="ar-admno">' + esc(r.admission_no || '—') + '</span> ' + esc(sub.join(' · ')) + '</div></div>' +
        '</div></td>' +
        '<td class="col-class" data-label="Class"><span class="ar-class-chip">' + esc(r.class_name || '—') + '</span>' +
          (rep ? '<div class="ar-sub ar-repeat">&#8634; Repeating' + (rep.session ? ' · ' + esc(rep.session) : '') + '</div>' : '') +
        '</td>' +
        '<td class="col-admission" data-label="Admitted">' + fmtDate(r.date_of_admission) + '</td>' +
        '<td class="col-parent" data-label="Parent"><div class="ar-parent-name">' + esc(r.parent_name || '—') + '</div>' +
          (r.parent_phone ? '<a class="ar-sub ar-phone" href="tel:' + esc(String(r.parent_phone).replace(/[^\d+]/g, '')) + '">&#128222; ' + esc(r.parent_phone) + '</a>' : '') + '</td>' +
        '<td class="col-status" data-label="Status">' + getStatusBadge(r.status) + '</td>' +
        '<td class="col-actions"><div class="ar-acts">' +
          '<button type="button" class="ar-act" data-ar="view" data-id="' + id + '">View</button>' +
          '<button type="button" class="ar-act" data-ar="edit" data-id="' + id + '">Edit</button>' +
          '<button type="button" class="ar-act ar-act-more" data-ar="more" data-id="' + id + '" aria-label="More actions for ' + esc(r.full_name || '') + '" aria-haspopup="menu">&#8943;</button>' +
        '</div></td>' +
      '</tr>';
    }).join('');
    renderClassChips();
    renderStatActive();
  }

  /* Class buttons above the list: tap one to see only that class. */
  function renderClassChips() {
    var box = document.getElementById('arClassChips');
    if (!box) return;
    var counts = {};
    REGISTER.forEach(function (r) {
      if (r.status === 'archived' || (r.status || 'active') !== 'active') return;
      var c = r.class_name || '—'; counts[c] = (counts[c] || 0) + 1;
    });
    var order = (window.SCHOOL_CLASSES || []).slice();
    Object.keys(counts).forEach(function (c) { if (order.indexOf(c) < 0) order.push(c); });
    var cur = classFilter ? classFilter.value : '';
    var active = Object.keys(counts).reduce(function (n, c) { return n + counts[c]; }, 0);
    box.innerHTML = '<button type="button" class="ar-chip' + (cur ? '' : ' on') + '" data-cls="">All classes <b>' + active + '</b></button>' +
      order.filter(function (c) { return counts[c]; }).map(function (c) {
        return '<button type="button" class="ar-chip' + (cur === c ? ' on' : '') + '" data-cls="' + esc(c) + '">' + esc(c) + ' <b>' + counts[c] + '</b></button>';
      }).join('');
  }

  function renderStatActive() {
    var st = statusFilter ? statusFilter.value : '';
    document.querySelectorAll('.ar-stat-card[data-status]').forEach(function (c) {
      c.classList.toggle('on', c.getAttribute('data-status') === st);
    });
  }

  /* The "⋯" menu: the less-used actions, so each row stays one line. */
  var menuBtn = null;
  function closeMenu() { var m = document.getElementById('arMenu'); if (m) m.remove(); menuBtn = null; }
  function placeMenu() {
    var m = document.getElementById('arMenu');
    if (!m || !menuBtn) return;
    var b = menuBtn.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;
    if (b.bottom < 0 || b.top > innerHeight) { closeMenu(); return; }
    var left = Math.min(Math.max(8, b.right - mw), innerWidth - mw - 8);
    var top = b.bottom + 6; if (top + mh > innerHeight - 8) top = Math.max(8, b.top - mh - 6);
    m.style.left = left + 'px'; m.style.top = top + 'px';
  }
  function openMenu(btn, admNo) {
    closeMenu();
    var r = REGISTER.find(function (x) { return x.admission_no === admNo; });
    if (!r) return;
    var items = (r.status || 'active') === 'active'
      ? [['promote', '&#8593;', 'Promote to next class', 'g'], ['repeat', '&#8634;', 'Repeat this class', 'p'], ['withdraw', '&#128682;', 'Left the school', 'o']]
      : [['reinstate', '&#8634;', 'Back in school (reinstate)', 'g']];
    items.push(['remove', '&#128465;', 'Remove (duplicate or mistake)', 'r']);
    var m = document.createElement('div');
    m.id = 'arMenu'; m.className = 'ar-menu'; m.setAttribute('role', 'menu');
    m.innerHTML = '<div class="ar-menu-head">' + esc(r.full_name || '') + '</div>' + items.map(function (it) {
      return '<button type="button" role="menuitem" class="ar-menu-item ar-mi-' + it[3] + '" data-ar="' + it[0] + '" data-id="' + esc(admNo) + '"><span>' + it[1] + '</span>' + it[2] + '</button>';
    }).join('');
    document.body.appendChild(m);
    menuBtn = btn;
    placeMenu();
    var first = m.querySelector('.ar-menu-item'); if (first) first.focus();
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-ar]');
    if (!t) { if (!e.target.closest('#arMenu')) closeMenu(); return; }
    var act = t.getAttribute('data-ar'), id = t.getAttribute('data-id');
    if (act === 'more') { e.stopPropagation(); if (document.getElementById('arMenu') && document.getElementById('arMenu').dataset.for === id) { closeMenu(); return; } openMenu(t, id); var mm = document.getElementById('arMenu'); if (mm) mm.dataset.for = id; return; }
    closeMenu();
    var fn = { view: 'view', edit: 'edit', promote: 'promote', repeat: 'repeat', withdraw: 'withdraw', reinstate: 'reinstate', remove: 'remove' }[act];
    if (fn && window.AR && typeof window.AR[fn] === 'function') window.AR[fn](id);
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenu(); });
  window.addEventListener('resize', closeMenu);
  window.addEventListener('scroll', placeMenu, true);

  /* ── FORM MODAL (Add / Edit) ──────────────── */

  function buildClassOptions(selected) {
    var classes = window.SCHOOL_CLASSES || [
      'Pre-Nursery 1','Pre-Nursery 2','Nursery 1A','Nursery 1B','Nursery 2','Nursery 3',
      'Basic 1A','Basic 1B','Basic 2','Basic 3A','Basic 3B','Basic 4','Basic 5','Basic 6'
    ];
    return '<option value="">— Select Class —</option>' +
      classes.map(function (c) {
        return '<option value="' + c + '"' + (selected === c ? ' selected' : '') + '>' + c + '</option>';
      }).join('');
  }

  function buildStatusOptions(selected) {
    return ['active','graduated','transferred','withdrawn','deceased'].map(function (s) {
      var label = s.charAt(0).toUpperCase() + s.slice(1);
      return '<option value="' + s + '"' + (selected === s ? ' selected' : '') + '>' + label + '</option>';
    }).join('');
  }

  function showFormModal(record) {
    var isEdit = !!record;
    var r = record || {
      admission_no:      null,
      date_of_admission: new Date().toISOString().split('T')[0],
      status:            'active',
      gender:            'male',
      docs:              {}
    };
    var docs = r.docs || {};
    var nameParts = (r.full_name || '').split(' ');
    var firstName = isEdit ? nameParts[0] || '' : '';
    var lastName  = isEdit ? nameParts.slice(1).join(' ') : '';

    var modal = document.getElementById('arFormModal');
    modal.innerHTML =
      '<div class="ar-modal">' +
        '<div class="ar-modal-header">' +
          '<span class="ar-modal-title">' + (isEdit ? 'Edit Student Record' : 'Add Student to Register') + '</span>' +
          '<button class="ar-modal-close" onclick="AR.closeModal(\'arFormModal\')">&#10005;</button>' +
        '</div>' +
        '<div class="ar-modal-body">' +

          '<div class="ar-form-row">' +
            '<div class="ar-form-group">' +
              '<label class="ar-form-label">Admission Number</label>' +
              '<input id="fAdmNo" class="ar-form-input" value="' + esc(r.admission_no || 'Assigned automatically on save') + '" readonly>' +
            '</div>' +
          '</div>' +

          '<div class="ar-section-divider">Pupil Information</div>' +

          '<div class="ar-form-row">' +
            '<div class="ar-form-group ar-form-group-wide">' +
              '<label class="ar-form-label">First Name *</label>' +
              '<input id="fFirstName" class="ar-form-input" placeholder="First name" value="' + esc(firstName) + '">' +
            '</div>' +
            '<div class="ar-form-group ar-form-group-wide">' +
              '<label class="ar-form-label">Last Name / Surname *</label>' +
              '<input id="fLastName" class="ar-form-input" placeholder="Surname / family name" value="' + esc(lastName) + '">' +
            '</div>' +
          '</div>' +

          '<div class="ar-form-row">' +
            '<div class="ar-form-group">' +
              '<label class="ar-form-label">Gender *</label>' +
              '<select id="fGender" class="ar-form-select">' +
                '<option value="male"'   + ((r.gender || 'male').toLowerCase() !== 'female' ? ' selected' : '') + '>Male</option>' +
                '<option value="female"' + ((r.gender || '').toLowerCase() === 'female' ? ' selected' : '') + '>Female</option>' +
              '</select>' +
            '</div>' +
            '<div class="ar-form-group">' +
              '<label class="ar-form-label">Date of Birth</label>' +
              '<input id="fDOB" type="date" class="ar-form-input" value="' + esc(r.date_of_birth || '') + '">' +
            '</div>' +
            '<div class="ar-form-group">' +
              '<label class="ar-form-label">Date of Admission <span style="font-weight:400;color:#9ca3af">(if known)</span></label>' +
              '<input id="fDOA" type="date" class="ar-form-input" value="' + esc(r.date_of_admission || '') + '">' +
            '</div>' +
          '</div>' +

          '<div class="ar-form-row">' +
            '<div class="ar-form-group ar-form-group-wide">' +
              '<label class="ar-form-label">Current Class *</label>' +
              '<select id="fClass" class="ar-form-select">' + buildClassOptions(r.class_name) + '</select>' +
            '</div>' +
            '<div class="ar-form-group">' +
              '<label class="ar-form-label">Status</label>' +
              '<select id="fStatus" class="ar-form-select">' + buildStatusOptions(r.status) + '</select>' +
            '</div>' +
            '<div class="ar-form-group">' +
              '<label class="ar-form-label">Date Left / Completed</label>' +
              '<input id="fDOC" type="date" class="ar-form-input" value="' + esc(r.date_of_completion || '') + '">' +
            '</div>' +
          '</div>' +

          '<div class="ar-section-divider">Parent / Guardian Information</div>' +

          '<div class="ar-form-row">' +
            '<div class="ar-form-group ar-form-group-full">' +
              '<label class="ar-form-label">Parent / Guardian Full Name</label>' +
              '<input id="fParentName" class="ar-form-input" placeholder="Full name of parent or guardian" value="' + esc(r.parent_name || '') + '">' +
            '</div>' +
          '</div>' +
          '<div class="ar-form-row">' +
            '<div class="ar-form-group ar-form-group-wide">' +
              '<label class="ar-form-label">Phone Number</label>' +
              '<input id="fParentPhone" class="ar-form-input" placeholder="e.g. 08012345678" value="' + esc(r.parent_phone || '') + '">' +
            '</div>' +
            '<div class="ar-form-group ar-form-group-wide">' +
              '<label class="ar-form-label">Home Address</label>' +
              '<input id="fParentAddress" class="ar-form-input" placeholder="Street, Town / City" value="' + esc(r.parent_address || '') + '">' +
            '</div>' +
          '</div>' +

          '<div class="ar-section-divider">Previous School Information</div>' +

          '<div class="ar-form-row">' +
            '<div class="ar-form-group ar-form-group-wide">' +
              '<label class="ar-form-label">Previous School</label>' +
              '<input id="fPrevSchool" class="ar-form-input" placeholder="Name of previous school (leave blank if first school)" value="' + esc(r.previous_school || '') + '">' +
            '</div>' +
            '<div class="ar-form-group">' +
              '<label class="ar-form-label">Class Passed</label>' +
              '<input id="fPrevClass" class="ar-form-input" placeholder="e.g. Nursery 2" value="' + esc(r.class_passed_previous || '') + '">' +
            '</div>' +
          '</div>' +

          '<div class="ar-section-divider">Supporting Documents on File</div>' +

          '<div class="ar-docs-row">' +
            '<label class="ar-doc-check"><input type="checkbox" id="fDocPassport"'  + (docs.passport      ? ' checked' : '') + '> Passport Photograph</label>' +
            '<label class="ar-doc-check"><input type="checkbox" id="fDocBirth"'     + (docs.birth_cert    ? ' checked' : '') + '> Birth Certificate</label>' +
            '<label class="ar-doc-check"><input type="checkbox" id="fDocTransfer"'  + (docs.transfer_letter ? ' checked' : '') + '> Transfer Letter</label>' +
          '</div>' +
          '<div class="ar-form-row" style="margin-top:6px">' +
            '<div class="ar-form-group ar-form-group-full">' +
              '<label class="ar-form-label">Other Documents</label>' +
              '<input id="fDocOthers" class="ar-form-input" placeholder="List any other documents submitted (comma separated)" value="' + esc(docs.others || '') + '">' +
            '</div>' +
          '</div>' +

        '</div>' + /* end modal-body */
        '<div class="ar-modal-footer">' +
          '<button class="btn btn-outline" onclick="AR.closeModal(\'arFormModal\')">Cancel</button>' +
          '<button class="btn btn-primary" id="arFormSaveBtn">' + (isEdit ? 'Save Changes' : 'Add to Register') + '</button>' +
        '</div>' +
      '</div>';

    modal.classList.add('open');

    document.getElementById('arFormSaveBtn').addEventListener('click', async function () {
      var firstName    = (document.getElementById('fFirstName').value || '').trim().toUpperCase();
      var lastName     = (document.getElementById('fLastName').value  || '').trim().toUpperCase();
      var gender       = document.getElementById('fGender').value;
      var dob          = document.getElementById('fDOB').value;
      var doa          = document.getElementById('fDOA').value;
      var cls          = document.getElementById('fClass').value;
      var status       = document.getElementById('fStatus').value;
      var docDate      = document.getElementById('fDOC').value;
      var parentName   = (document.getElementById('fParentName').value    || '').trim();
      var parentPhone  = (document.getElementById('fParentPhone').value   || '').trim();
      var parentAddr   = (document.getElementById('fParentAddress').value || '').trim();
      var prevSchool   = (document.getElementById('fPrevSchool').value    || '').trim();
      var prevClass    = (document.getElementById('fPrevClass').value     || '').trim();
      var docPassport  = document.getElementById('fDocPassport').checked;
      var docBirth     = document.getElementById('fDocBirth').checked;
      var docTransfer  = document.getElementById('fDocTransfer').checked;
      var docOthers    = (document.getElementById('fDocOthers').value     || '').trim();

      if (!firstName || !lastName) { alert('Please enter the student\'s first name and last name.'); return; }
      // Admission date is optional: many pupils who started in Nursery have no date on file.
      if (!cls)  { alert('Please select the current class.'); return; }

      var saveBtn = document.getElementById('arFormSaveBtn');
      busy(saveBtn, true);

      var payload = {
        first_name: firstName, last_name: lastName, gender,
        date_of_birth: dob || null, date_of_admission: doa,
        class_name: cls, status,
        date_of_completion: docDate || null,
        parent_name: parentName, parent_phone: parentPhone, parent_address: parentAddr,
        previous_school: prevSchool, class_passed_previous: prevClass,
        docs: { passport: docPassport, birth_cert: docBirth, transfer_letter: docTransfer, others: docOthers }
      };

      try {
        if (isEdit) {
          await window.RCA_API.call('/students/' + encodeURIComponent(r.admission_no), { method: 'PUT', body: payload });
          if (window.logActivity) window.logActivity('edit', 'Updated register record: ' + firstName + ' ' + lastName, 'students');
        } else {
          await window.RCA_API.call('/students', { method: 'POST', body: payload });
          if (window.logActivity) window.logActivity('create', 'Added to register: ' + firstName + ' ' + lastName, 'students');
        }
      } catch (e) {
        busy(saveBtn, false);
        alert('Could not save: ' + e.message);
        return;
      }

      closeModal('arFormModal');
      await refreshRegister();
    });
  }

  /* ── VIEW MODAL ───────────────────────────── */

  function arInfoRow(label, value) {
    return '<div class="ar-info-row"><span class="ar-info-label">' + label +
      '</span><span class="ar-info-value">' + (label === 'Status' ? value : esc(value || '—')) + '</span></div>';
  }

  // Reconstruct class-history / audit entries from activity_logs, since
  // neither is a separately tracked column — every log whose target
  // mentions this pupil's admission number is treated as relevant.
  async function getPupilActivity(admissionNo) {
    var logs = await window.RCA_API.getActivityLogs({ category: 'students', limit: 500 });
    return (logs || []).filter(function (l) {
      return (l.target || '').includes(admissionNo);
    });
  }

  async function showViewModal(admissionNo) {
    var r = REGISTER.find(function (x) { return x.admission_no === admissionNo; });
    if (!r) return;

    var docs = r.docs || {};
    var activity = await getPupilActivity(admissionNo);

    var promotions = activity.filter(function (a) { return a.action === 'promote' || a.action === 'repeat'; });
    var histHTML = promotions.length
      ? promotions.map(function (a) {
          return '<tr><td>' + new Date(a.created_at).toLocaleDateString('en-GB') + '</td>' +
            '<td>' + esc(a.target || '—') + '</td><td>' + esc(a.user_name || '—') + '</td></tr>';
        }).join('') +
        '<tr><td>' + fmtDate(r.date_of_admission) + '</td><td>Admitted to ' + esc(r.class_name || '—') + '</td><td>' + esc(r.created_by || '—') + '</td></tr>'
      : '<tr><td colspan="3" style="text-align:center;padding:20px;color:#9ca3af">No promotion history recorded</td></tr>';

    var auditHTML = activity.length
      ? activity.slice().reverse().map(function (a) {
          return '<tr><td>' + ((a.action || '').charAt(0).toUpperCase() + esc(a.action || '').slice(1)) + '</td>' +
            '<td>' + esc(a.user_name || '—') + '</td>' +
            '<td>' + (a.created_at ? new Date(a.created_at).toLocaleString('en-GB') : '—') + '</td>' +
            '<td style="font-size:0.73rem;color:#6b7280">' + esc(a.target || '—') + '</td></tr>';
        }).join('')
      : '<tr><td colspan="4" style="text-align:center;padding:20px;color:#9ca3af">No audit records</td></tr>';

    var docsHTML = [
      { label: 'Passport Photograph', has: docs.passport },
      { label: 'Birth Certificate',   has: docs.birth_cert },
      { label: 'Transfer Letter',     has: docs.transfer_letter }
    ].map(function (d) {
      return '<div class="ar-doc-status ' + (d.has ? 'ar-doc-have' : 'ar-doc-missing') + '">' +
        (d.has ? '&#10003;' : '&#10007;') + ' ' + d.label + '</div>';
    }).join('');
    if (docs.others) {
      docsHTML += '<div class="ar-doc-status ar-doc-have">&#10003; Others: ' + docs.others + '</div>';
    }
    if (!docs.passport && !docs.birth_cert && !docs.transfer_letter && !docs.others) {
      docsHTML = '<div style="padding:20px;text-align:center;color:#9ca3af">No documents marked as received</div>';
    }

    var gClass = (r.gender || '').toLowerCase() === 'female' ? 'ar-avatar-female' : 'ar-avatar-male';
    var modal = document.getElementById('arViewModal');

    modal.innerHTML =
      '<div class="ar-modal ar-modal-wide">' +
        '<div class="ar-modal-header">' +
          '<div style="display:flex;align-items:center;gap:14px">' +
            '<div class="ar-avatar-lg ' + gClass + '">' + esc(getInitials(r.full_name)) + '</div>' +
            '<div>' +
              '<div class="ar-modal-title">' + esc(r.full_name || '—') + '</div>' +
              '<div style="font-size:0.8rem;color:#6b7280;margin-top:3px">' +
                esc(r.admission_no || '') + ' &nbsp;&#183;&nbsp; ' + esc(r.class_name || '—') +
                ' &nbsp;&#183;&nbsp; ' + getStatusBadge(r.status) +
              '</div>' +
            '</div>' +
          '</div>' +
          '<button class="ar-modal-close" onclick="AR.closeModal(\'arViewModal\')">&#10005;</button>' +
        '</div>' +

        '<div class="ar-view-tabs">' +
          '<button class="ar-tab active"   onclick="AR.switchTab(this,\'vTab-info\')"   >Profile</button>' +
          '<button class="ar-tab"          onclick="AR.switchTab(this,\'vTab-history\')">Class History</button>' +
          '<button class="ar-tab"          onclick="AR.switchTab(this,\'vTab-docs\')"   >Documents</button>' +
          '<button class="ar-tab"          onclick="AR.switchTab(this,\'vTab-audit\')"  >Audit Log</button>' +
        '</div>' +

        '<div class="ar-modal-body">' +

          '<div id="vTab-info" class="ar-tab-panel">' +
            '<div style="font-weight:700;font-size:0.78rem;color:#6b7280;text-transform:uppercase;letter-spacing:.05em;margin-bottom:8px">Pupil Details</div>' +
            '<div class="ar-view-grid">' +
              arInfoRow('Admission Number', r.admission_no) +
              arInfoRow('Full Name', r.full_name) +
              arInfoRow('Gender', (r.gender || '').toLowerCase() === 'female' ? 'Female' : 'Male') +
              arInfoRow('Date of Birth', fmtDate(r.date_of_birth)) +
              arInfoRow('Date of Admission', fmtDate(r.date_of_admission)) +
              arInfoRow('Current Class', r.class_name) +
              arInfoRow('Status', getStatusBadge(r.status)) +
              arInfoRow('Date of Completion', fmtDate(r.date_of_completion)) +
            '</div>' +
            '<div style="margin-top:20px;padding-top:14px;border-top:1px solid #f3f4f6">' +
              '<div style="font-weight:700;font-size:0.78rem;color:#6b7280;text-transform:uppercase;letter-spacing:.05em;margin-bottom:8px">Parent / Guardian</div>' +
              '<div class="ar-view-grid">' +
                arInfoRow('Name', r.parent_name) +
                arInfoRow('Phone Number', r.parent_phone) +
                arInfoRow('Home Address', r.parent_address) +
              '</div>' +
            '</div>' +
            '<div style="margin-top:20px;padding-top:14px;border-top:1px solid #f3f4f6">' +
              '<div style="font-weight:700;font-size:0.78rem;color:#6b7280;text-transform:uppercase;letter-spacing:.05em;margin-bottom:8px">Previous School</div>' +
              '<div class="ar-view-grid">' +
                arInfoRow('School Name', r.previous_school) +
                arInfoRow('Class Passed', r.class_passed_previous) +
              '</div>' +
            '</div>' +
          '</div>' +

          '<div id="vTab-history" class="ar-tab-panel" style="display:none">' +
            '<div class="table-scroll">' +
              '<table class="data-table">' +
                '<thead><tr><th>Date</th><th>Event</th><th>By</th></tr></thead>' +
                '<tbody>' + histHTML + '</tbody>' +
              '</table>' +
            '</div>' +
          '</div>' +

          '<div id="vTab-docs" class="ar-tab-panel" style="display:none">' +
            '<div style="padding:10px 0">' + docsHTML + '</div>' +
          '</div>' +

          '<div id="vTab-audit" class="ar-tab-panel" style="display:none">' +
            '<div class="table-scroll">' +
              '<table class="data-table">' +
                '<thead><tr><th>Action</th><th>By</th><th>Date &amp; Time</th><th>Details</th></tr></thead>' +
                '<tbody>' + auditHTML + '</tbody>' +
              '</table>' +
            '</div>' +
          '</div>' +

        '</div>' + /* end modal-body */
        '<div class="ar-modal-footer">' +
          '<button class="btn btn-outline" onclick="AR.printProfile(\'' + r.admission_no + '\')">&#128424; Print Profile</button>' +
          '<button class="btn btn-primary" onclick="AR.closeModal(\'arViewModal\');AR.edit(\'' + r.admission_no + '\')">Edit Record</button>' +
        '</div>' +
      '</div>';

    modal.classList.add('open');
  }

  /* ── PROMOTE MODAL ────────────────────────── */

  function showPromoteModal(admissionNo) {
    var r = REGISTER.find(function (x) { return x.admission_no === admissionNo; });
    if (!r) return;

    var allClasses = window.SCHOOL_CLASSES || [
      'Pre-Nursery 1','Pre-Nursery 2','Nursery 1A','Nursery 1B','Nursery 2','Nursery 3',
      'Basic 1A','Basic 1B','Basic 2','Basic 3A','Basic 3B','Basic 4','Basic 5','Basic 6'
    ];
    var suggestedNext = window.nextSchoolClass ? window.nextSchoolClass(r.class_name) : null;

    var classOpts = '<option value="">— Select Class —</option>' +
      allClasses.map(function (c) {
        return '<option value="' + c + '"' + (c === suggestedNext ? ' selected' : '') + '>' + c + '</option>';
      }).join('');

    var modal = document.getElementById('arFormModal');
    modal.innerHTML =
      '<div class="ar-modal" style="max-width:440px">' +
        '<div class="ar-modal-header">' +
          '<span class="ar-modal-title">Promote Student</span>' +
          '<button class="ar-modal-close" onclick="AR.closeModal(\'arFormModal\')">&#10005;</button>' +
        '</div>' +
        '<div class="ar-modal-body">' +
          '<div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:14px 16px;margin-bottom:20px">' +
            '<div style="font-weight:700;color:#166534;font-size:0.92rem">' + esc(r.full_name || 'Student') + '</div>' +
            '<div style="font-size:0.82rem;color:#16a34a;margin-top:4px">Current Class: <strong>' + esc(r.class_name || '—') + '</strong></div>' +
          '</div>' +
          '<div class="ar-form-group">' +
            '<label class="ar-form-label">Promote to Class *</label>' +
            '<select id="fPromoteClass" class="ar-form-select">' + classOpts + '</select>' +
          '</div>' +
        '</div>' +
        '<div class="ar-modal-footer">' +
          '<button class="btn btn-outline" onclick="AR.closeModal(\'arFormModal\')">Cancel</button>' +
          '<button class="btn btn-primary" id="arPromoteConfirmBtn">Promote</button>' +
        '</div>' +
      '</div>';

    modal.classList.add('open');

    document.getElementById('arPromoteConfirmBtn').addEventListener('click', async function () {
      var newClass = document.getElementById('fPromoteClass').value;
      if (!newClass) { alert('Please select the class to promote to.'); return; }

      var btn = document.getElementById('arPromoteConfirmBtn');
      busy(btn, true);

      try {
        await window.RCA_API.call('/students/' + encodeURIComponent(admissionNo) + '/promote', {
          method: 'POST', body: { class_name: newClass }
        });
      } catch (e) {
        busy(btn, false);
        alert('Could not promote: ' + e.message);
        return;
      }

      if (window.logActivity) window.logActivity('promote', 'Promoted ' + r.full_name + ' to ' + newClass, 'students');
      closeModal('arFormModal');
      await refreshRegister();
    });
  }

  /* ── REPEAT A CLASS ───────────────────────────
     The pupil stays in their class for another session. Recorded in the
     pupil's class history (docs.class_history) and the activity log. */
  function classHistory(r) {
    var d = r.docs;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { d = {}; } }
    return (d && d.class_history) || [];
  }
  // The latest class-history entry, if it says they're repeating the
  // class they're in now (a later promotion replaces it).
  function repeatingNow(r) {
    var h = classHistory(r);
    var last = h[h.length - 1];
    return last && last.type === 'repeated' && last.to === r.class_name ? last : null;
  }

  function showRepeatModal(admissionNo) {
    var r = REGISTER.find(function (x) { return x.admission_no === admissionNo; });
    if (!r) return;

    // Default class to repeat: if their last recorded move was a promotion,
    // the class they were promoted out of; otherwise their current class.
    var hist = classHistory(r);
    var last = hist[hist.length - 1];
    var defaultClass = (last && last.type === 'promoted' && last.to === r.class_name && last.from) ? last.from : r.class_name;
    var classes = window.SCHOOL_CLASSES || [];
    if (r.class_name && classes.indexOf(r.class_name) < 0) classes = classes.concat([r.class_name]);
    var classOpts = classes.map(function (c) {
      return '<option value="' + c + '"' + (c === defaultClass ? ' selected' : '') + '>' + c + (c === r.class_name ? '  (current class)' : '') + '</option>';
    }).join('');

    var modal = document.getElementById('arFormModal');
    modal.innerHTML =
      '<div class="ar-modal" style="max-width:440px">' +
        '<div class="ar-modal-header">' +
          '<span class="ar-modal-title">Repeat Class</span>' +
          '<button class="ar-modal-close" onclick="AR.closeModal(\'arFormModal\')">&#10005;</button>' +
        '</div>' +
        '<div class="ar-modal-body">' +
          '<div style="background:#f5f3ff;border:1px solid #ddd6fe;border-radius:10px;padding:14px 16px;margin-bottom:20px">' +
            '<div style="font-weight:700;color:#5b21b6;font-size:0.92rem">' + esc(r.full_name || 'Student') + '</div>' +
            '<div style="font-size:0.82rem;color:#6d28d9;margin-top:4px">Currently in <strong>' + esc(r.class_name || '—') + '</strong></div>' +
          '</div>' +
          '<div class="ar-form-group">' +
            '<label class="ar-form-label">Class they are repeating *</label>' +
            '<select id="fRepeatClass" class="ar-form-select">' + classOpts + '</select>' +
            '<div id="fRepeatMoveNote" style="font-size:0.78rem;margin-top:6px;color:#b45309"></div>' +
          '</div>' +
          '<div class="ar-form-group">' +
            '<label class="ar-form-label">Session they repeat in</label>' +
            '<input id="fRepeatSession" class="ar-form-input" placeholder="e.g. 2026/2027 (leave blank for the current session)">' +
          '</div>' +
          '<div class="ar-form-group">' +
            '<label class="ar-form-label">Reason / note (optional)</label>' +
            '<input id="fRepeatNote" class="ar-form-input" maxlength="300" placeholder="e.g. Parent request, needs more time with reading">' +
          '</div>' +
          '<p style="font-size:0.78rem;color:#6b7280;margin:4px 0 0;line-height:1.5">The repeat is recorded in the pupil\'s Class History and shows in the register. If you pick a different class, the pupil is moved into it and appears on that class\'s list instead.</p>' +
        '</div>' +
        '<div class="ar-modal-footer">' +
          '<button class="btn btn-outline" onclick="AR.closeModal(\'arFormModal\')">Cancel</button>' +
          '<button class="btn btn-primary" id="arRepeatConfirmBtn">Confirm Repeat</button>' +
        '</div>' +
      '</div>';
    modal.classList.add('open');

    var classSel = document.getElementById('fRepeatClass');
    function updateMoveNote() {
      document.getElementById('fRepeatMoveNote').innerHTML = classSel.value && classSel.value !== r.class_name
        ? '&#9888; ' + esc(r.full_name || 'The pupil') + ' will be moved from <strong>' + esc(r.class_name) + '</strong> to <strong>' + esc(classSel.value) + '</strong>.'
        : '';
    }
    classSel.addEventListener('change', updateMoveNote);
    updateMoveNote();

    document.getElementById('arRepeatConfirmBtn').addEventListener('click', async function () {
      var repeatClass = classSel.value;
      if (!repeatClass) { alert('Please choose the class the pupil is repeating.'); return; }
      var btn = document.getElementById('arRepeatConfirmBtn');
      busy(btn, true);
      try {
        await window.RCA_API.call('/students/' + encodeURIComponent(admissionNo) + '/repeat', {
          method: 'POST',
          body: {
            class_name: repeatClass,
            session: document.getElementById('fRepeatSession').value.trim(),
            note: document.getElementById('fRepeatNote').value.trim()
          }
        });
      } catch (e) {
        busy(btn, false);
        alert('Could not record the repeat: ' + e.message);
        return;
      }
      closeModal('arFormModal');
      await refreshRegister();
    });
  }

  /* ── WITHDRAW (pupil has left) ────────────────
     One quick step: why they left + the date. Unlike Edit, nothing else
     is required — old records often have no admission date on file. */
  function showWithdrawModal(admissionNo) {
    var r = REGISTER.find(function (x) { return x.admission_no === admissionNo; });
    if (!r) return;
    var today = new Date().toISOString().split('T')[0];

    var modal = document.getElementById('arFormModal');
    modal.innerHTML =
      '<div class="ar-modal" style="max-width:440px">' +
        '<div class="ar-modal-header">' +
          '<span class="ar-modal-title">Pupil Has Left</span>' +
          '<button class="ar-modal-close" onclick="AR.closeModal(\'arFormModal\')">&#10005;</button>' +
        '</div>' +
        '<div class="ar-modal-body">' +
          '<div style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:14px 16px;margin-bottom:20px">' +
            '<div style="font-weight:700;color:#991b1b;font-size:0.92rem">' + esc(r.full_name || 'Student') + '</div>' +
            '<div style="font-size:0.82rem;color:#b91c1c;margin-top:4px">' + esc(r.admission_no || '') + ' · ' + esc(r.class_name || '—') + '</div>' +
          '</div>' +
          '<div class="ar-form-group">' +
            '<label class="ar-form-label">Reason *</label>' +
            '<select id="fWithdrawStatus" class="ar-form-select">' +
              '<option value="withdrawn">Withdrawn (left the school)</option>' +
              '<option value="transferred">Transferred to another school</option>' +
              '<option value="graduated">Graduated (completed Basic 6)</option>' +
            '</select>' +
          '</div>' +
          '<div class="ar-form-group">' +
            '<label class="ar-form-label">Date Left *</label>' +
            '<input id="fWithdrawDate" type="date" class="ar-form-input" value="' + today + '" max="' + today + '">' +
          '</div>' +
          '<p style="font-size:0.78rem;color:#6b7280;margin:4px 0 0;line-height:1.5">The pupil stays in the register for the record, but is removed from current class lists, score entry, report cards and fee lists. Past results and payments are kept. You can reinstate them later.</p>' +
        '</div>' +
        '<div class="ar-modal-footer">' +
          '<button class="btn btn-outline" onclick="AR.closeModal(\'arFormModal\')">Cancel</button>' +
          '<button class="btn btn-primary" id="arWithdrawConfirmBtn">Confirm</button>' +
        '</div>' +
      '</div>';

    modal.classList.add('open');

    document.getElementById('arWithdrawConfirmBtn').addEventListener('click', async function () {
      var status = document.getElementById('fWithdrawStatus').value;
      var date = document.getElementById('fWithdrawDate').value;
      if (!date) { alert('Please enter the date the pupil left.'); return; }

      var btn = document.getElementById('arWithdrawConfirmBtn');
      busy(btn, true);
      try {
        await window.RCA_API.call('/students/' + encodeURIComponent(admissionNo), {
          method: 'PUT', body: { status: status, date_of_completion: date }
        });
      } catch (e) {
        busy(btn, false);
        alert('Could not update: ' + e.message);
        return;
      }

      if (window.logActivity) window.logActivity('update', 'Marked ' + status + ': ' + (r.full_name || admissionNo) + ' (left ' + date + ')', 'students');
      closeModal('arFormModal');
      await refreshRegister();
    });
  }

  async function reinstate(admissionNo) {
    var r = REGISTER.find(function (x) { return x.admission_no === admissionNo; });
    if (!r) return;
    if (!confirm('Reinstate ' + (r.full_name || 'this pupil') + ' as an active pupil in ' + (r.class_name || 'their last class') + '?\n\nYou can change the class with Promote or Edit afterwards.')) return;
    try {
      await window.RCA_API.call('/students/' + encodeURIComponent(admissionNo), { method: 'PUT', body: { status: 'active' } });
    } catch (e) {
      alert('Could not reinstate: ' + e.message);
      return;
    }
    if (window.logActivity) window.logActivity('update', 'Reinstated: ' + (r.full_name || admissionNo), 'students');
    await loadRegister();
    renderTable();
  }

  /* ── PRINT / EXPORT MODAL ─────────────────── */

  function showPrintModal() {
    var filtered = getFiltered();
    var modal = document.getElementById('arPrintModal');
    modal.innerHTML =
      '<div class="ar-modal" style="max-width:460px">' +
        '<div class="ar-modal-header">' +
          '<span class="ar-modal-title">Print &amp; Export</span>' +
          '<button class="ar-modal-close" onclick="AR.closeModal(\'arPrintModal\')">&#10005;</button>' +
        '</div>' +
        '<div class="ar-modal-body">' +
          '<div style="font-size:0.82rem;color:#6b7280;margin-bottom:14px">' +
            filtered.length + ' record' + (filtered.length !== 1 ? 's' : '') + ' match current filters and will be included.' +
          '</div>' +
          '<div class="ar-print-options">' +
            '<div class="ar-print-option" onclick="AR.doPrint(\'admission_register\')">' +
              '<div class="ar-print-icon">&#128203;</div>' +
              '<div><div class="ar-print-label">Full Admission Register</div>' +
              '<div class="ar-print-desc">Complete register with all student details</div></div>' +
            '</div>' +
            '<div class="ar-print-option" onclick="AR.doPrint(\'ministry_register\')">' +
              '<div class="ar-print-icon">&#127981;</div>' +
              '<div><div class="ar-print-label">Ministry of Education Register</div>' +
              '<div class="ar-print-desc">Official format for regulatory submission</div></div>' +
            '</div>' +
            '<div class="ar-print-option" onclick="AR.doPrint(\'class_register\')">' +
              '<div class="ar-print-icon">&#128218;</div>' +
              '<div><div class="ar-print-label">Class Register</div>' +
              '<div class="ar-print-desc">Students listed and grouped by class</div></div>' +
            '</div>' +
            '<div class="ar-print-option" onclick="AR.doPrint(\'completion_report\')">' +
              '<div class="ar-print-icon">&#127891;</div>' +
              '<div><div class="ar-print-label">Completion Report</div>' +
              '<div class="ar-print-desc">Graduated / completed students only</div></div>' +
            '</div>' +
          '</div>' +
          '<div style="margin-top:20px;padding-top:14px;border-top:1px solid #f3f4f6">' +
            '<div style="font-weight:700;font-size:0.78rem;color:#374151;margin-bottom:10px;text-transform:uppercase;letter-spacing:.05em">Export Data</div>' +
            '<div style="display:flex;flex-wrap:wrap;gap:10px">' +
              '<button style="flex:1 1 140px;padding:10px 12px;border-radius:8px;border:1.5px solid #e5e7eb;background:#f9fafb;font-family:var(--font-heading);font-size:0.82rem;font-weight:700;cursor:pointer;color:#374151" onclick="AR.exportCSV()">&#128202; Export CSV</button>' +
              '<button style="flex:1 1 140px;padding:10px 12px;border-radius:8px;border:1.5px solid #e5e7eb;background:#f9fafb;font-family:var(--font-heading);font-size:0.82rem;font-weight:700;cursor:pointer;color:#374151" onclick="AR.exportExcel()">&#128200; Export Excel</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    modal.classList.add('open');
  }

  /* ── PRINT LOGIC ──────────────────────────── */

  function doPrint(type) {
    var filtered  = getFiltered().slice().sort(function (a, b) { return (a.admission_no || '').localeCompare(b.admission_no || ''); });
    var printArea = document.getElementById('arPrintArea');
    var school    = 'ROYAL CRYSTAL ACADEMY';
    var printed   = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
    var html = '';

    if (type === 'admission_register') {
      html = '<h2>' + school + '</h2><h3>STUDENT ADMISSION REGISTER</h3>' +
        '<p>Printed: ' + printed + '&nbsp;&nbsp;|&nbsp;&nbsp;Total Records: ' + filtered.length + '</p>' +
        '<table class="ar-print-table"><thead><tr>' +
        '<th>S/N</th><th>Adm. No</th><th>Full Name</th><th>Sex</th><th>Date of Birth</th>' +
        '<th>Date Admitted</th><th>Parent/Guardian</th><th>Phone</th>' +
        '<th>Prev. School</th><th>Class Passed</th><th>Current Class</th><th>Status</th>' +
        '</tr></thead><tbody>' +
        filtered.map(function (r, i) {
          return '<tr><td>' + (i + 1) + '</td><td>' + esc(r.admission_no || '') + '</td>' +
            '<td>' + esc(r.full_name || '') + '</td><td>' + ((r.gender || '').toLowerCase() === 'female' ? 'F' : 'M') + '</td>' +
            '<td>' + esc(r.date_of_birth || '') + '</td><td>' + esc(r.date_of_admission || '') + '</td>' +
            '<td>' + esc(r.parent_name || '') + '</td><td>' + esc(r.parent_phone || '') + '</td>' +
            '<td>' + esc(r.previous_school || '') + '</td><td>' + esc(r.class_passed_previous || '') + '</td>' +
            '<td>' + esc(r.class_name || '') + '</td>' +
            '<td>' + esc(r.status || 'active').charAt(0).toUpperCase() + esc(r.status || 'active').slice(1) + '</td></tr>';
        }).join('') + '</tbody></table>';

    } else if (type === 'ministry_register') {
      html = '<h2>' + school + '</h2><h3>MINISTRY OF EDUCATION — STUDENT REGISTER</h3>' +
        '<p>Printed: ' + printed + '</p>' +
        '<table class="ar-print-table"><thead><tr>' +
        '<th>S/N</th><th>Adm. No</th><th>Full Name</th><th>Sex</th><th>Date of Birth</th>' +
        '<th>Date Admitted</th><th>Parent/Guardian</th><th>Address</th>' +
        '<th>Prev. School</th><th>Class Passed</th><th>Class</th><th>Date of Completion</th><th>Status</th>' +
        '</tr></thead><tbody>' +
        filtered.map(function (r, i) {
          return '<tr><td>' + (i + 1) + '</td><td>' + esc(r.admission_no || '') + '</td>' +
            '<td>' + esc(r.full_name || '') + '</td><td>' + ((r.gender || '').toLowerCase() === 'female' ? 'F' : 'M') + '</td>' +
            '<td>' + esc(r.date_of_birth || '') + '</td><td>' + esc(r.date_of_admission || '') + '</td>' +
            '<td>' + esc(r.parent_name || '') + '</td><td>' + esc(r.parent_address || '') + '</td>' +
            '<td>' + esc(r.previous_school || '') + '</td><td>' + esc(r.class_passed_previous || '') + '</td>' +
            '<td>' + esc(r.class_name || '') + '</td><td>' + esc(r.date_of_completion || '') + '</td>' +
            '<td>' + esc(r.status || 'active').charAt(0).toUpperCase() + esc(r.status || 'active').slice(1) + '</td></tr>';
        }).join('') + '</tbody></table>';

    } else if (type === 'class_register') {
      var byClass = {};
      filtered.forEach(function (r) {
        var c = r.class_name || 'Unassigned';
        if (!byClass[c]) byClass[c] = [];
        byClass[c].push(r);
      });
      html = '<h2>' + school + '</h2><h3>CLASS REGISTER</h3><p>Printed: ' + printed + '</p>';
      var classOrder = window.SCHOOL_CLASSES || Object.keys(byClass);
      classOrder.forEach(function (cls) {
        if (!byClass[cls] || !byClass[cls].length) return;
        html += '<h4>Class: ' + esc(cls) + ' &mdash; ' + byClass[cls].length + ' pupil' + (byClass[cls].length !== 1 ? 's' : '') + '</h4>';
        html += '<table class="ar-print-table"><thead><tr><th>#</th><th>Adm. No</th><th>Full Name</th>' +
          '<th>Sex</th><th>Date of Birth</th><th>Parent/Guardian</th><th>Phone</th></tr></thead><tbody>';
        byClass[cls].forEach(function (r, i) {
          html += '<tr><td>' + (i + 1) + '</td><td>' + esc(r.admission_no || '') + '</td><td>' + esc(r.full_name || '') + '</td>' +
            '<td>' + ((r.gender || '').toLowerCase() === 'female' ? 'F' : 'M') + '</td><td>' + esc(r.date_of_birth || '') + '</td>' +
            '<td>' + esc(r.parent_name || '') + '</td><td>' + esc(r.parent_phone || '') + '</td></tr>';
        });
        html += '</tbody></table>';
      });

    } else if (type === 'completion_report') {
      var completed = filtered.filter(function (r) { return r.status === 'graduated' || r.date_of_completion; });
      html = '<h2>' + school + '</h2><h3>STUDENT COMPLETION REPORT</h3><p>Printed: ' + printed + '</p>' +
        '<table class="ar-print-table"><thead><tr>' +
        '<th>S/N</th><th>Adm. No</th><th>Full Name</th><th>Sex</th><th>Class</th>' +
        '<th>Date Admitted</th><th>Date of Completion</th><th>Status</th>' +
        '</tr></thead><tbody>' +
        completed.map(function (r, i) {
          return '<tr><td>' + (i + 1) + '</td><td>' + esc(r.admission_no || '') + '</td>' +
            '<td>' + esc(r.full_name || '') + '</td><td>' + ((r.gender || '').toLowerCase() === 'female' ? 'F' : 'M') + '</td>' +
            '<td>' + esc(r.class_name || '') + '</td><td>' + esc(r.date_of_admission || '') + '</td>' +
            '<td>' + esc(r.date_of_completion || '') + '</td>' +
            '<td>' + esc(r.status || '').charAt(0).toUpperCase() + esc(r.status || '').slice(1) + '</td></tr>';
        }).join('') + '</tbody></table>';
    }

    printArea.innerHTML = html;
    closeModal('arPrintModal');
    window.print();
  }

  /* ── PRINT STUDENT PROFILE ────────────────── */

  function printProfile(admissionNo) {
    var r = REGISTER.find(function (x) { return x.admission_no === admissionNo; });
    if (!r) return;
    var printArea = document.getElementById('arPrintArea');
    var printed   = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });

    printArea.innerHTML =
      '<h2>ROYAL CRYSTAL ACADEMY</h2><h3>STUDENT PROFILE</h3><p>Printed: ' + printed + '</p>' +
      '<table class="ar-print-table" style="width:100%">' +
        '<tr><th style="width:35%">Admission Number</th><td>' + esc(r.admission_no || '—') + '</td></tr>' +
        '<tr><th>Full Name</th><td>' + esc(r.full_name || '—') + '</td></tr>' +
        '<tr><th>Gender</th><td>' + ((r.gender || '').toLowerCase() === 'female' ? 'Female' : 'Male') + '</td></tr>' +
        '<tr><th>Date of Birth</th><td>' + esc(r.date_of_birth || '—') + '</td></tr>' +
        '<tr><th>Date of Admission</th><td>' + esc(r.date_of_admission || '—') + '</td></tr>' +
        '<tr><th>Current Class</th><td>' + esc(r.class_name || '—') + '</td></tr>' +
        '<tr><th>Status</th><td>' + esc(r.status || 'active').charAt(0).toUpperCase() + esc(r.status || 'active').slice(1) + '</td></tr>' +
        '<tr><th>Date of Completion</th><td>' + esc(r.date_of_completion || '—') + '</td></tr>' +
        '<tr><th>Parent / Guardian</th><td>' + esc(r.parent_name || '—') + '</td></tr>' +
        '<tr><th>Parent Phone</th><td>' + esc(r.parent_phone || '—') + '</td></tr>' +
        '<tr><th>Home Address</th><td>' + esc(r.parent_address || '—') + '</td></tr>' +
        '<tr><th>Previous School</th><td>' + esc(r.previous_school || '—') + '</td></tr>' +
        '<tr><th>Class Passed</th><td>' + esc(r.class_passed_previous || '—') + '</td></tr>' +
      '</table>';

    closeModal('arViewModal');
    window.print();
  }

  /* ── CSV / EXCEL EXPORT ───────────────────── */

  function makeCSVRow(values) {
    return values.map(function (v) {
      return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    }).join(',');
  }

  function exportCSV() {
    var filtered = getFiltered().slice().sort(function (a, b) { return (a.admission_no || '').localeCompare(b.admission_no || ''); });
    var headers  = ['S/N','Admission No','Full Name','Gender','Date of Birth','Date of Admission',
                    'Parent Name','Parent Phone','Parent Address','Previous School','Class Passed',
                    'Current Class','Date of Completion','Status'];
    var rows = filtered.map(function (r, i) {
      return makeCSVRow([
        i + 1, r.admission_no || '', r.full_name || '',
        (r.gender || '').toLowerCase() === 'female' ? 'Female' : 'Male',
        r.date_of_birth || '', r.date_of_admission || '',
        r.parent_name || '', r.parent_phone || '', r.parent_address || '',
        r.previous_school || '', r.class_passed_previous || '',
        r.class_name || '', r.date_of_completion || '',
        (r.status || 'active').charAt(0).toUpperCase() + esc(r.status || 'active').slice(1)
      ]);
    });
    var csv  = [makeCSVRow(headers)].concat(rows).join('\r\n');
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    var url  = URL.createObjectURL(blob);
    var a    = document.createElement('a');
    a.href = url; a.download = 'rca-admission-register.csv'; a.click();
    URL.revokeObjectURL(url);
    closeModal('arPrintModal');
  }

  function exportExcel() {
    var filtered = getFiltered().slice().sort(function (a, b) { return (a.admission_no || '').localeCompare(b.admission_no || ''); });
    var headers  = ['S/N','Admission No','Full Name','Gender','Date of Birth','Date of Admission',
                    'Parent Name','Parent Phone','Parent Address','Previous School','Class Passed',
                    'Current Class','Date of Completion','Status'];
    function esc(v) { return String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
    var tbl = '<table border="1"><thead><tr>' + headers.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>';
    filtered.forEach(function (r, i) {
      tbl += '<tr>' + [
        i + 1, r.admission_no || '', r.full_name || '',
        (r.gender || '').toLowerCase() === 'female' ? 'Female' : 'Male',
        r.date_of_birth || '', r.date_of_admission || '',
        r.parent_name || '', r.parent_phone || '', r.parent_address || '',
        r.previous_school || '', r.class_passed_previous || '',
        r.class_name || '', r.date_of_completion || '',
        (r.status || 'active').charAt(0).toUpperCase() + esc(r.status || 'active').slice(1)
      ].map(function (v) { return '<td>' + esc(v) + '</td>'; }).join('') + '</tr>';
    });
    tbl += '</tbody></table>';
    var blob = new Blob(['﻿' + tbl], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    var url  = URL.createObjectURL(blob);
    var a    = document.createElement('a');
    a.href = url; a.download = 'rca-admission-register.xls'; a.click();
    URL.revokeObjectURL(url);
    closeModal('arPrintModal');
  }

  /* ── PUBLIC API ───────────────────────────── */

  window.AR = {
    view:    showViewModal,
    withdraw:  showWithdrawModal,
    repeat:    showRepeatModal,
    reinstate: reinstate,
    edit:    function (admissionNo) {
      var r = REGISTER.find(function (x) { return x.admission_no === admissionNo; });
      if (r) showFormModal(r);
    },
    remove:  async function (admissionNo) {
      var r = REGISTER.find(function (x) { return x.admission_no === admissionNo; });
      if (!r) return;
      if (!confirm('Remove "' + (r.full_name || 'this student') + '" (' + admissionNo + ')?\n\nUse this for a duplicate or a mistake. Nothing is deleted: the record is hidden from classes and the register, and can be brought back from the status filter "Removed (duplicates)" → Reinstate.')) return;

      try {
        await window.RCA_API.call('/students/' + encodeURIComponent(admissionNo), { method: 'PUT', body: { status: 'archived' } });
      } catch (e) {
        alert('Could not remove: ' + e.message);
        return;
      }

      if (window.logActivity) window.logActivity('delete', 'Removed from register: ' + (r.full_name || admissionNo), 'students');
      await loadRegister();
      renderTable();
    },
    promote: showPromoteModal,
    closeModal: closeModal,
    switchTab: function (btn, tabId) {
      var modal  = btn.closest('.ar-modal');
      var tabs   = modal.querySelectorAll('.ar-tab');
      var panels = modal.querySelectorAll('.ar-tab-panel');
      tabs.forEach(function (t)   { t.classList.remove('active'); });
      panels.forEach(function (p) { p.style.display = 'none'; });
      btn.classList.add('active');
      var panel = document.getElementById(tabId);
      if (panel) panel.style.display = 'block';
    },
    doPrint:    doPrint,
    printProfile: printProfile,
    exportCSV:  exportCSV,
    exportExcel: exportExcel
  };

  /* ── INIT ─────────────────────────────────── */

  /* Mark this page active in the sidebar */
  var activeLink = document.querySelector('a[href="admission-register.html"]');
  if (activeLink) activeLink.classList.add('active');

  /* Populate class filter dropdown */
  if (classFilter) {
    (window.SCHOOL_CLASSES || []).forEach(function (c) {
      var opt = document.createElement('option');
      opt.value = c; opt.textContent = c;
      classFilter.appendChild(opt);
    });
  }

  /* Wire search & filters */
  if (searchInput)   searchInput.addEventListener('input',   renderTable);
  if (classFilter)   classFilter.addEventListener('change',  renderTable);
  if (statusFilter)  statusFilter.addEventListener('change', renderTable);
  var chipsBox = document.getElementById('arClassChips');
  if (chipsBox) chipsBox.addEventListener('click', function (e) {
    var c = e.target.closest('[data-cls]'); if (!c || !classFilter) return;
    classFilter.value = c.getAttribute('data-cls'); renderTable();
  });
  document.querySelectorAll('.ar-stat-card[data-status]').forEach(function (card) {
    card.addEventListener('click', function () {
      if (!statusFilter) return;
      var st = card.getAttribute('data-status');
      statusFilter.value = statusFilter.value === st ? '' : st; renderTable();
    });
  });

  /* Buttons */
  var addBtn    = document.getElementById('arAddBtn');
  var printBtn  = document.getElementById('arPrintBtn');
  var importBtn = document.getElementById('arImportBtn');
  if (addBtn)    addBtn.addEventListener('click',    function () { showFormModal(null); });
  if (printBtn)  printBtn.addEventListener('click',  showPrintModal);
  // Admission Register and Students now share the same underlying
  // records — there's no separate roster left to import from.
  if (importBtn) importBtn.style.display = 'none';

  /* Close modals on overlay click */
  ['arFormModal', 'arViewModal', 'arPrintModal'].forEach(function (mid) {
    var el = document.getElementById(mid);
    if (el) el.addEventListener('click', function (e) {
      if (e.target === el) closeModal(mid);
    });
  });

  /* RBAC: restrict Add for non-admins — matches the backend's own
     requireRole('ict_admin') on POST /students (creating a pupil is
     ict_admin only, not even Head Teacher). */
  var cu     = window.CURRENT_USER;
  var cuRoles = cu ? (cu.roles || [cu.role || cu.primary_role || '']) : [];
  var canEdit = cuRoles.includes('ict_admin');
  if (!canEdit) {
    if (addBtn) addBtn.style.display = 'none';
  }

  /* Initial load + render */
  await loadRegister();
  renderTable();
});
