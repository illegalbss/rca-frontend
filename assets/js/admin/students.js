/* ============================================
   STUDENT MANAGEMENT — students.js
   ============================================
   Pupil data is loaded directly from the live database via
   window.RCA_API.getStudents() — NOT from window.SAMPLE_STUDENTS /
   localStorage. This page used to seed itself from a per-browser
   localStorage snapshot and patch it with fresher API data afterward;
   that meant a pupil promoted elsewhere (Admission Register) could
   still show under their old class card here until the async merge
   happened to run, and any stale/incomplete local snapshot could
   resurface on reload. Trusting the server as the only source of
   truth removes that whole class of staleness bug.

   window.SCHOOL_CLASSES still comes from sample-students.js — that
   part is just a static list of class names for dropdowns/cards, not
   pupil data.

   Two views on one page:
   1. #classPickerView - grid of 11 class cards with pupil counts
   2. #classDetailView - searchable/sortable table for ONE class

   JS shows/hides these by toggling their `display` style -
   we never reload the page or navigate to a new URL.
*/

function sEsc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

document.addEventListener('DOMContentLoaded', async () => {

  let allStudents = [];
  const allClasses = window.SCHOOL_CLASSES || [];

  // admission_no -> { full_name, email, phone } of the parent ACCOUNT
  // (a real portal login) linked to that pupil, not just the
  // parent_name/parent_phone contact fields recorded on the pupil's own
  // record. Populated from GET /users/parents (ict_admin only — this
  // silently stays empty for any other role, so the global search below
  // just won't show a "Parent:" line for them, no error shown).
  let parentByAdmNo = {};

  // Track which class is currently being viewed in detail (null = none)
  let currentClass = null;

  // Matches the backend's own role requirements: POST /students (add) and
  // PUT /students/:admissionNo (edit/remove) both allow ict_admin or
  // head_teacher. No form or subject teacher can add, edit, or remove
  // pupils either way.
  const _cuRoles = window.CURRENT_USER ? (window.CURRENT_USER.roles || [window.CURRENT_USER.role]) : [];
  const canAddStudents  = _cuRoles.includes('ict_admin') || _cuRoles.includes('head_teacher');
  const canEditStudents = _cuRoles.includes('ict_admin') || _cuRoles.includes('head_teacher');

  /* --------------------------------------------
     ELEMENT REFERENCES
     -------------------------------------------- */
  const classPickerView   = document.getElementById('classPickerView');
  const classDetailView   = document.getElementById('classDetailView');
  const nurseryCardsWrap  = document.getElementById('nurseryClassCards');
  const primaryCardsWrap  = document.getElementById('primaryClassCards');
  const totalPupilsPill   = document.getElementById('totalPupilsPill');
  const globalSearchInput = document.getElementById('globalSearch');
  const searchResultsCard = document.getElementById('searchResultsCard');
  const searchResultsList = document.getElementById('searchResultsList');

  const classDetailTitle  = document.getElementById('classDetailTitle');
  const classDetailCount  = document.getElementById('classDetailCount');
  const classSearchInput  = document.getElementById('classSearch');
  const sortSelect        = document.getElementById('sortSelect');
  const tableBody          = document.getElementById('studentsTableBody');
  const noResultsMsg       = document.getElementById('noResultsMsg');
  const backToClassesBtn   = document.getElementById('backToClasses');
  const topbarTitle        = document.getElementById('topbarTitle');

  /* --------------------------------------------
     HELPER: get a 2-letter initials string from a name
     -------------------------------------------- 
     "Adaeze Okonkwo" -> "AO" - used for the little
     circular avatar in the table, same idea as the
     topbar user avatar in dashboard-shell.js
  */
  // "AGUEMEKA GOODNEWS" -> "Aguemeka Goodnews" (display only; saved name unchanged)
  function niceName(n) {
    const s = String(n || ''); if (s !== s.toUpperCase() && s !== s.toLowerCase()) return s;
    return s.toLowerCase().replace(/(^|[\s\-'])([a-z])/g, (m, p, c) => p + c.toUpperCase());
  }
  function ageOf(d) {
    if (!d) return '';
    const b = new Date(String(d).slice(0, 10) + 'T12:00:00');
    if (isNaN(b)) return '';
    const n = new Date();
    let y = n.getFullYear() - b.getFullYear();
    if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) y--;
    if (y < 0 || y > 30) return '';
    if (y === 0) { const m = (n.getFullYear() - b.getFullYear()) * 12 + n.getMonth() - b.getMonth() - (n.getDate() < b.getDate() ? 1 : 0); return m + (m === 1 ? ' month' : ' months'); }
    return y + (y === 1 ? ' yr' : ' yrs');
  }
  // View / Edit / Remove buttons in the pupil list.
  document.addEventListener('click', e => {
    const b = e.target.closest('#studentsTableBody [data-act]');
    if (!b) return;
    const adm = b.dataset.adm;
    if (b.dataset.act === 'view') window._viewStudent(adm);
    else if (b.dataset.act === 'edit') window._editStudent(adm);
    else if (b.dataset.act === 'remove') window._deleteStudent(adm);
  });

  function getInitials(fullName) {
    return fullName
      .split(' ')
      .map(part => part.charAt(0))
      .join('')
      .substring(0, 2)
      .toUpperCase();
  }

  /* --------------------------------------------
     HELPER: split a full name into first/last for
     pre-filling the edit form. Our database only
     stores a single full_name field, so we derive
     these for display purposes only.
     -------------------------------------------- */
  function splitName(fullName) {
    const parts = (fullName || '').trim().split(/\s+/);
    return {
      first: parts[0] || '',
      last: parts.slice(1).join(' ') || ''
    };
  }

  /* --------------------------------------------
     HELPER: format a date string as DD/MM/YY
     -------------------------------------------- */
 function formatDOB(dateStr) {
    if (!dateStr) return null;
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return null;
    const day   = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year  = d.getFullYear();
    return `${day}/${month}/${year}`;
  }

  /* --------------------------------------------
     STEP 1: BUILD THE CLASS PICKER CARDS
     -------------------------------------------- 
     For each class name, we COUNT how many students in
     allStudents belong to it using .filter(), then build
     one card showing that count + a male/female breakdown.
  */
  function renderClassCards() {
    // Filter classes visible to this user. The student ROSTER is
    // pastoral data, not a teaching assignment — only the class
    // teacher (form teacher) responsible for a class gets to browse
    // its full pupil list here. A subject teacher who isn't also a
    // form teacher has no reason to see any class's roster at all
    // (they still get a class+subject picker on Score Entry, which
    // uses the broader linked_classes/linked_subjects assignment).
    const currentUser = window.CURRENT_USER;
    const currentRoles = currentUser ? (currentUser.roles || [currentUser.role]) : [];
    // Accountant needs to see every class's roster to look up a pupil
    // when recording a payment — view-only, not granted by this flag:
    // canAddStudents/canEditStudents (module scope, below) still exclude
    // accountant, so the Add/Edit/Remove buttons stay hidden for them.
    const isAdmin = currentRoles.includes('ict_admin') || currentRoles.includes('head_teacher') || currentRoles.includes('proprietor') || currentRoles.includes('accountant');
    const isFormTeacher = currentUser?.primary_role === 'class_teacher';
    const myFormClass = isFormTeacher ? (currentUser.form_class || (currentUser.linked_classes || [])[0]) : null;

    const visibleClasses = isAdmin ? allClasses
      : myFormClass ? allClasses.filter(cls => cls.trim().toLowerCase() === myFormClass.trim().toLowerCase())
      : [];

    if (visibleClasses.length === 0 && !isAdmin) {
      nurseryCardsWrap.innerHTML = '';
      primaryCardsWrap.innerHTML = `<p style="padding:24px;color:#6b7280;text-align:center;grid-column:1/-1">
        You don't have access to the student roster. Only form teachers (for their own class) and
        the ICT Administrator / Head Teacher can view pupil records. Contact the ICT Administrator if you believe this is an error.
      </p>`;
      totalPupilsPill.textContent = '';
      return;
    }

    totalPupilsPill.textContent = isAdmin
      ? `${allStudents.length} pupils total`
      : `${allStudents.filter(s => visibleClasses.includes(s.class_name)).length} pupils in your class`;

    // Clear existing cards to prevent duplicates on re-render
    nurseryCardsWrap.innerHTML = '';
    primaryCardsWrap.innerHTML = '';

    visibleClasses.forEach(className => {
      // .filter() returns a NEW array containing only students
      // whose class_name matches this one
      const studentsInClass = allStudents.filter(s =>
        s.class_name === className &&
        s.status !== 'archived' &&
        s.status !== 'inactive' &&
        s.status !== 'removed'
      );
      // Gender is normalized to lowercase when students are loaded
      // (see the Phase 4 API-load block at the bottom of this file)
      const maleCount = studentsInClass.filter(s => (s.gender || '').toLowerCase() === 'male').length;
      const femaleCount = studentsInClass.filter(s => (s.gender || '').toLowerCase() === 'female').length;

      const card = document.createElement('div');
      card.className = 'card class-card';
      card.innerHTML = `
        <span class="class-card-name">${sEsc(className)}</span>
        <span class="class-card-count">${studentsInClass.length} ${studentsInClass.length === 1 ? 'pupil' : 'pupils'}</span>
        <div class="class-card-genders">
          <span class="gender-pill male">${maleCount} M</span>
          <span class="gender-pill female">${femaleCount} F</span>
        </div>
      `;

      // Clicking a card opens that class in the detail view
      card.addEventListener('click', () => openClassDetail(className));

      // Decide which grid row this card belongs in
      const isNurseryGroup = className.includes('Nursery');
      (isNurseryGroup ? nurseryCardsWrap : primaryCardsWrap).appendChild(card);
    });
  }

  /* --------------------------------------------
     STEP 2: OPEN CLASS DETAIL VIEW
     -------------------------------------------- */
  function openClassDetail(className) {
    currentClass = className;

    classPickerView.style.display = 'none';
    classDetailView.style.display = 'block';

    classDetailTitle.textContent = className;
    topbarTitle.textContent = `Students — ${className}`;
    showFormTeacher(className);

    // Reset search/sort whenever we open a new class
    classSearchInput.value = '';
    sortSelect.value = 'name_asc';

    renderStudentTable();

    // Scroll to top so the user sees the class header, not where
    // they were scrolled to on the class picker grid
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function closeClassDetail() {
    currentClass = null;
    classDetailView.style.display = 'none';
    classPickerView.style.display = 'block';
    topbarTitle.textContent = 'Students';
  }

  backToClassesBtn.addEventListener('click', closeClassDetail);

  /* --------------------------------------------
     STEP 3: RENDER THE STUDENT TABLE FOR currentClass
     -------------------------------------------- 
     This function re-runs every time the user types in the
     class search box OR changes the sort dropdown - it always
     starts fresh from allStudents and re-applies filter + sort.
  */
  function renderStudentTable() {
    if (!currentClass) return;

    // 1. Get every student in this class
    // Only show active students — archived/inactive/removed are hidden
    let students = allStudents.filter(s =>
      s.class_name === currentClass &&
      s.status !== 'archived' &&
      s.status !== 'inactive' &&
      s.status !== 'removed'
    );

    // 2. Apply the search filter, if any text has been typed
    const searchTerm = classSearchInput.value.trim().toLowerCase();
    if (searchTerm) {
      students = students.filter(s =>
        s.full_name.toLowerCase().includes(searchTerm) ||
        s.admission_no.toLowerCase().includes(searchTerm)
      );
    }

    // 3. Apply sorting based on the dropdown's current value
    const sortBy = sortSelect.value;
    students = sortStudents(students, sortBy);

    // 4. Update the "X pupils" count to reflect the FILTERED total
    classDetailCount.textContent = searchTerm
      ? `${students.length} of ${allStudents.filter(s => s.class_name === currentClass && s.status !== 'archived' && s.status !== 'inactive').length} pupils shown`
      : `${students.length} pupils`;

    // 5. Build the table rows
    if (students.length === 0) {
      tableBody.innerHTML = '';
      noResultsMsg.style.display = 'block';
      return;
    }
    noResultsMsg.style.display = 'none';

    // .map() transforms each student object into an HTML string,
    // then .join('') glues all those strings into one block of HTML
    tableBody.innerHTML = students.map(student => {
      const g = String(student.gender || '').toLowerCase();
      const gender = g === 'male' ? 'Boy' : g === 'female' ? 'Girl' : '—';
      const dob = formatDOB(student.date_of_birth);
      const age = ageOf(student.date_of_birth);
      const digits = String(student.parent_phone || '').replace(/\D/g, '');
      const intl = digits.startsWith('0') && digits.length === 11 ? '234' + digits.slice(1) : digits;
      const active = student.status === 'active';
      const adm = sEsc(student.admission_no);
      return `
      <tr>
        <td class="st-pupil">
          <div class="st-pupil-in">
            <div class="row-avatar st-mono" aria-hidden="true">${sEsc(getInitials(student.full_name))}</div>
            <div class="st-who">
              <div class="st-name" title="${sEsc(student.full_name)}">${sEsc(niceName(student.full_name))}</div>
              <div class="st-adm">${adm}</div>
            </div>
          </div>
        </td>
        <td class="st-bio"><b>${gender}</b><small>${dob ? sEsc(dob) + (age ? ' · ' + age : '') : 'Birthday not recorded'}</small></td>
        <td class="st-phone">${digits
          ? `<a class="st-tel" href="tel:${digits}">${sEsc(student.parent_phone)}</a><a class="st-wa" href="https://wa.me/${intl}" target="_blank" rel="noopener" title="WhatsApp the parent" aria-label="WhatsApp the parent">💬</a>`
          : '<span class="st-none">Not recorded</span>'}</td>
        <td><span class="st-status ${active ? 'on' : 'off'}">${active ? 'Active' : 'Inactive'}</span></td>
        <td class="col-actions">
          <div class="st-acts">
            <button type="button" class="st-btn st-view" data-act="view" data-adm="${adm}">View</button>
            ${canEditStudents ? `<button type="button" class="st-btn" data-act="edit" data-adm="${adm}">Edit</button>` : ''}
            ${canEditStudents ? `<button type="button" class="st-btn st-del" data-act="remove" data-adm="${adm}" title="Remove pupil" aria-label="Remove pupil">🗑</button>` : ''}
          </div>
        </td>
      </tr>`;
    }).join('');
  }

  /* --------------------------------------------
     SORTING HELPER
     -------------------------------------------- 
     .sort() takes a comparison function: it should return
     a negative number if `a` comes first, positive if `b`
     comes first, or 0 if they're equal. localeCompare() is
     the correct way to compare names alphabetically (it
     handles capitalization and special characters properly -
     better than just using < or >).
  */
  function sortStudents(students, sortBy) {
    const sorted = [...students]; // copy the array so we don't mutate the original

    switch (sortBy) {
      case 'name_asc':
        sorted.sort((a, b) => a.full_name.localeCompare(b.full_name));
        break;
      case 'name_desc':
        sorted.sort((a, b) => b.full_name.localeCompare(a.full_name));
        break;
      case 'admission_asc':
        sorted.sort((a, b) => a.admission_no.localeCompare(b.admission_no));
        break;
    }

    return sorted;
  }

  // Re-render the table whenever search text or sort option changes
  classSearchInput.addEventListener('input', renderStudentTable);
  sortSelect.addEventListener('change', renderStudentTable);

  /* --------------------------------------------
     GLOBAL SEARCH (searches ALL 400 pupils, any class)
     -------------------------------------------- 
     This is separate from the class-detail search above.
     It lives on the class PICKER view, letting staff find
     a pupil without first knowing which class they're in.
  */
  globalSearchInput.addEventListener('input', () => {
    const term = globalSearchInput.value.trim().toLowerCase();

    if (!term) {
      searchResultsCard.style.display = 'none';
      return;
    }

    // Matches by the pupil's own name/admission number, OR by the name
    // of the parent account linked to them — so searching a parent's
    // name finds their children too, not just searching a pupil's name.
    const matches = allStudents.filter(s => {
      const parent = parentByAdmNo[s.admission_no];
      return s.full_name.toLowerCase().includes(term) ||
        s.admission_no.toLowerCase().includes(term) ||
        (parent && parent.full_name.toLowerCase().includes(term));
    });

    searchResultsCard.style.display = 'block';

    if (matches.length === 0) {
      searchResultsList.innerHTML = '<p class="no-results">No pupils found.</p>';
      return;
    }

    // Limit to the first 10 matches so the results don't overwhelm
    // the screen if someone searches a very common letter
    const limitedMatches = matches.slice(0, 10);

    searchResultsList.innerHTML = limitedMatches.map(student => {
      const parent = parentByAdmNo[student.admission_no];
      const parentLine = parent
        ? `<div class="search-result-parent">👤 Parent: <strong>${parent.full_name}</strong> &middot; ${parent.phone || parent.email || '—'}</div>`
        : `<div class="search-result-parent search-result-parent-none">No parent account linked yet</div>`;
      return `
      <div class="search-result-item">
        <div>
          <div class="search-result-name">${sEsc(student.full_name)}</div>
          <div class="search-result-meta">${sEsc(student.class_name)} &middot; ${sEsc(student.admission_no)}</div>
          ${parentLine}
        </div>
        <button class="row-action-btn" data-jump-class="${sEsc(student.class_name)}">Go to class</button>
      </div>`;
    }).join('');

    // Wire up "Go to class" buttons to jump straight into that class's detail view
    searchResultsList.querySelectorAll('[data-jump-class]').forEach(btn => {
      btn.addEventListener('click', () => {
        globalSearchInput.value = '';
        searchResultsCard.style.display = 'none';
        openClassDetail(btn.getAttribute('data-jump-class'));
      });
    });

    if (matches.length > 10) {
      searchResultsList.innerHTML += `<p class="search-result-meta" style="margin-top:8px;">+ ${matches.length - 10} more results. Try a more specific search.</p>`;
    }
  });

  /* --------------------------------------------
     ADD PUPIL BUTTON — ICT Admin / Head Teacher only. No teacher
     (form or subject) can add pupils to the roster, regardless of
     which class they can view.
     -------------------------------------------- */
  const addPupilBtn = document.getElementById('addPupilBtn');
  if (!canAddStudents && addPupilBtn) addPupilBtn.style.display = 'none';
  addPupilBtn?.addEventListener('click', () => {
    window._addStudent(currentClass);
  });

  /* --------------------------------------------
     INITIALIZE
     -------------------------------------------- 
     Concept: deep-linking via URL query parameters
     If this page was opened as "students.html?class=Basic%203"
     (e.g. from the "View Pupils" button on the Classes page),
     we skip straight to that class's detail view instead of
     showing the class picker first. URLSearchParams is the
     built-in browser tool for reading ?key=value pairs from
     the current URL.
  */
  /* ============================================
     STUDENT CRUD FUNCTIONS
     ============================================ */

  // Show modal
  function showStudentModal(title, student, onSave) {
    // Remove existing modal
    document.getElementById('studentModal')?.remove();

    const classes = window.SCHOOL_CLASSES || [];
    // Our database stores one full_name field — split it here just to
    // pre-fill these two boxes (this is display-only; on save we send
    // both parts back and the backend recombines them into full_name).
    const nameParts = splitName(student?.full_name);
    const firstName = student?.first_name || nameParts.first;
    const lastName  = student?.last_name  || nameParts.last;
    const genderLower = (student?.gender || '').toLowerCase();

    const modal = document.createElement('div');
    modal.id = 'studentModal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:1000;display:flex;align-items:center;justify-content:center;padding:20px';

    modal.innerHTML = `
      <div style="background:#fff;border-radius:16px;width:100%;max-width:480px;box-shadow:0 8px 40px rgba(0,0,0,0.2);overflow:hidden">
        <div style="padding:18px 22px;border-bottom:1px solid #f3f4f6;display:flex;align-items:center;justify-content:space-between">
          <span style="font-family:var(--font-heading);font-weight:700;font-size:1rem;color:#111827">${sEsc(title)}</span>
          <button onclick="document.getElementById('studentModal').remove()" style="background:#f3f4f6;border:none;border-radius:50%;width:30px;height:30px;cursor:pointer;font-size:1rem">✕</button>
        </div>
        <div style="padding:20px 22px">
          <div id="studentModalAlert" style="display:none;background:#fee2e2;border:1px solid #fca5a5;color:#991b1b;border-radius:8px;padding:10px 14px;margin-bottom:14px;font-size:0.82rem"></div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px">
            <div>
              <label style="font-size:0.78rem;font-weight:600;color:#374151;display:block;margin-bottom:4px">First Name *</label>
              <input id="sFirstName" type="text" value="${sEsc(firstName)}" class="form-control" placeholder="First name">
            </div>
            <div>
              <label style="font-size:0.78rem;font-weight:600;color:#374151;display:block;margin-bottom:4px">Last Name *</label>
              <input id="sLastName" type="text" value="${sEsc(lastName)}" class="form-control" placeholder="Last name">
            </div>
            <div>
              <label style="font-size:0.78rem;font-weight:600;color:#374151;display:block;margin-bottom:4px">Gender *</label>
              <select id="sGender" class="form-control">
                <option value="male"   ${genderLower === 'male'   ? 'selected' : ''}>Male</option>
                <option value="female" ${genderLower === 'female' ? 'selected' : ''}>Female</option>
              </select>
            </div>
            <div>
              <label style="font-size:0.78rem;font-weight:600;color:#374151;display:block;margin-bottom:4px">Class *</label>
              <select id="sClass" class="form-control">
                ${classes.map(cls => `<option value="${cls}" ${(student?.class_name || currentClass) === cls ? 'selected' : ''}>${cls}</option>`).join('')}
              </select>
            </div>
            <div>
              <label style="font-size:0.78rem;font-weight:600;color:#374151;display:block;margin-bottom:4px">Date of Birth</label>
              <input id="sDob" type="date" value="${student?.date_of_birth ? String(student.date_of_birth).substring(0, 10) : ''}" class="form-control">
            </div>
            <div>
              <label style="font-size:0.78rem;font-weight:600;color:#374151;display:block;margin-bottom:4px">Parent Phone</label>
              <input id="sPhone" type="text" value="${sEsc(student?.parent_phone || '')}" class="form-control" placeholder="08012345678">
            </div>
          </div>
        </div>
        <div style="padding:16px 22px;border-top:1px solid #f3f4f6;display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end">
          <button onclick="document.getElementById('studentModal').remove()" class="btn btn-outline">Cancel</button>
          <button id="studentSaveBtn" class="btn btn-primary">Save</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    // Close on overlay click
    modal.addEventListener('click', e => {
      if (e.target === modal) modal.remove();
    });

    // Save button — awaits onSave() so a failed backend write shows a
    // real error and leaves the modal open, instead of closing
    // immediately and letting a silently-failed save "vanish" back to
    // the old value the next time the page loads real data.
    document.getElementById('studentSaveBtn').addEventListener('click', async () => {
      const firstName = document.getElementById('sFirstName').value.trim();
      const lastName  = document.getElementById('sLastName').value.trim();
      const gender    = document.getElementById('sGender').value;
      const className = document.getElementById('sClass').value;
      const dob       = document.getElementById('sDob').value;
      const phone     = document.getElementById('sPhone').value.trim();
      const alertEl   = document.getElementById('studentModalAlert');
      const saveBtn   = document.getElementById('studentSaveBtn');

      if (!firstName || !lastName) {
        alertEl.textContent = 'Please enter both first name and last name.';
        alertEl.style.display = 'block';
        return;
      }

      alertEl.style.display = 'none';
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving…';
      try {
        await onSave({ firstName, lastName, gender, className, dob, phone });
      } catch (e) {
        alertEl.textContent = 'Could not save: ' + e.message;
        alertEl.style.display = 'block';
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save';
      }
    });
  }

  // VIEW student
  /* Pupil profile card (replaces the old plain pop-up). Every value is
     shown as plain text; phone links only ever contain digits. */
  window._viewStudent = function(admNo) {
    const st = allStudents.find(s => s.admission_no === admNo);
    if (!st) return;
    document.getElementById('pupilView')?.remove();
    const initials = String(st.full_name || '').trim().split(/\s+/).filter(Boolean).map(p => p[0]).join('').substring(0, 2).toUpperCase() || '?';
    const g = String(st.gender || '').toLowerCase();
    const gender = g === 'male' ? 'Male' : g === 'female' ? 'Female' : 'Not recorded';
    let dob = 'Not recorded', age = '';
    if (st.date_of_birth) {
      const d = new Date(String(st.date_of_birth).slice(0, 10) + 'T12:00:00');
      if (!isNaN(d)) {
        dob = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
        const now = new Date();
        let y = now.getFullYear() - d.getFullYear();
        if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) y--;
        if (y >= 0 && y < 30) age = y + (y === 1 ? ' year old' : ' years old');
      }
    }
    const STATUS = { active: ['Active', 'ok'], graduated: ['Graduated', 'gold'], transferred: ['Transferred', 'grey'], archived: ['Left school', 'grey'] };
    const stt = STATUS[String(st.status || '').toLowerCase()] || [st.status || 'Unknown', 'grey'];
    const digits = String(st.parent_phone || '').replace(/\D/g, '');
    const intl = digits.startsWith('0') && digits.length === 11 ? '234' + digits.slice(1) : digits;
    const phoneRow = digits
      ? `<div class="pv-row"><span>Parent's phone</span><b>${sEsc(st.parent_phone)}</b>
           <div class="pv-acts"><a class="pv-btn" href="tel:${digits}">📞 Call</a><a class="pv-btn pv-wa" href="https://wa.me/${intl}" target="_blank" rel="noopener">💬 WhatsApp</a></div></div>`
      : `<div class="pv-row"><span>Parent's phone</span><b class="pv-muted">Not recorded</b></div>`;

    const box = document.createElement('div');
    box.id = 'pupilView';
    box.className = 'pv-overlay';
    box.innerHTML = `
      <div class="pv-card" role="dialog" aria-modal="true" aria-labelledby="pvName">
        <button type="button" class="pv-close" aria-label="Close">✕</button>
        <div class="pv-head">
          <div class="pv-mono" aria-hidden="true">${sEsc(initials)}</div>
          <div class="pv-id">
            <div class="pv-name" id="pvName">${sEsc(niceName(st.full_name))}</div>
            <div class="pv-tags">
              <span class="pv-class">${sEsc(st.class_name || '—')}</span>
              <span class="pv-adm">${sEsc(st.admission_no)}</span>
            </div>
          </div>
          <span class="pv-status pv-${stt[1]}">${sEsc(stt[0])}</span>
        </div>
        <div class="pv-body">
          <div class="pv-row"><span>Gender</span><b>${gender}</b></div>
          <div class="pv-row"><span>Date of birth</span><b>${sEsc(dob)}${age ? ` <em>· ${age}</em>` : ''}</b></div>
          ${phoneRow}
        </div>
        <div class="pv-foot">
          ${canEditStudents ? '<button type="button" class="btn btn-outline pv-edit">✏️ Edit details</button>' : ''}
          <button type="button" class="btn btn-primary pv-done">Done</button>
        </div>
      </div>`;
    document.body.appendChild(box);
    const close = () => { box.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    box.addEventListener('click', e => { if (e.target === box) close(); });
    box.querySelector('.pv-close').onclick = close;
    box.querySelector('.pv-done').onclick = close;
    const ed = box.querySelector('.pv-edit');
    if (ed) ed.onclick = () => { close(); window._editStudent(st.admission_no); };
    box.querySelector('.pv-done').focus();
  };

  // ADD student — awaits the real POST before touching local state, so
  // a rejected save shows a real error instead of leaving a pupil in the
  // on-screen list who was never actually created server-side.
  window._addStudent = function(className) {
    showStudentModal('+ Add New Pupil', null, async ({ firstName, lastName, gender, className: cls, dob, phone }) => {
      if (!window.RCA_API) throw new Error('Cannot reach the server. Please check your connection.');

      const saved = await window.RCA_API.call('/students', {
        method: 'POST',
        body: {
          first_name:    firstName,
          last_name:     lastName,
          gender,
          class_name:    cls,
          date_of_birth: dob || null,
          parent_phone:  phone || null
        }
      });

      allStudents.push({
        id:            saved.admission_no,
        admission_no:  saved.admission_no,
        first_name:    firstName,
        last_name:     lastName,
        full_name:     saved.full_name || `${firstName} ${lastName}`,
        gender,
        class_name:    cls,
        date_of_birth: dob || null,
        parent_phone:  phone || null,
        status:        'active'
      });

      document.getElementById('studentModal').remove();

      // Refresh view
      if (currentClass !== cls) openClassDetail(cls);
      else renderStudentTable();
    });
  };

  // EDIT student — same awaited pattern: the on-screen name only changes
  // once the server confirms the write, instead of updating immediately
  // and silently reverting on the next real refresh if the save failed
  // (e.g. the PUT route only ever reading full_name while this form
  // sent first_name/last_name — since fixed on the backend too, but
  // this awaited flow is what makes any FUTURE save failure visible
  // instead of invisible).
  window._editStudent = function(admNo) {
    const student = allStudents.find(s => s.admission_no === admNo);
    if (!student) return;

    showStudentModal(`Edit — ${sEsc(student.full_name)}`, student, async ({ firstName, lastName, gender, className: cls, dob, phone }) => {
      if (!window.RCA_API) throw new Error('Cannot reach the server. Please check your connection.');

      // Admission numbers contain slashes (e.g. RCA/2026/016), so they
      // must be URL-encoded or the server sees them as multiple path
      // segments instead of one ID and returns a 404.
      const saved = await window.RCA_API.call(`/students/${encodeURIComponent(admNo)}`, {
        method: 'PUT',
        body: { first_name: firstName, last_name: lastName, gender, class_name: cls, date_of_birth: dob, parent_phone: phone }
      });

      student.first_name    = firstName;
      student.last_name     = lastName;
      student.full_name     = saved.full_name || `${firstName} ${lastName}`;
      student.gender        = gender;
      student.class_name    = cls;
      student.date_of_birth = dob || student.date_of_birth;
      student.parent_phone  = phone || student.parent_phone;

      document.getElementById('studentModal').remove();
      renderStudentTable();
    });
  };

  // REMOVE student (soft delete — marks as archived)
  window._deleteStudent = async function(admNo) {
    const student = allStudents.find(s => s.admission_no === admNo);
    if (!student) return;
    if (!confirm(`Remove ${sEsc(student.full_name)} (${admNo})?

Use this for a duplicate or a mistake. Nothing is deleted: the record is hidden, and can be brought back from Admission Register → status filter "Removed (duplicates)" → Reinstate.`)) return;

    try {
      await window.RCA_API.call(`/students/${encodeURIComponent(admNo)}`, {
        method: 'PUT',
        body: { status: 'archived' }
      });
    } catch (e) {
      alert('Could not remove: ' + e.message);
      return;
    }

    student.status = 'archived';
    renderStudentTable();
  };

  /* ============================================
     INIT
     ============================================ */

  // Loading state so the class cards don't briefly flash "0 pupils"
  // while the real roster is still in flight.
  totalPupilsPill.textContent = 'Loading…';

  if (window.RCA_API) {
    try {
      const apiStudents = await window.RCA_API.getStudents();
      // Normalize gender to lowercase so comparisons like
      // s.gender === 'male' elsewhere in this file work correctly —
      // the database stores "Male"/"Female" (capitalized).
      allStudents = (apiStudents || []).map(s => ({ ...s, gender: (s.gender || '').toLowerCase() }));
    } catch (e) {
      console.warn('Could not load students from API:', e.message);
      totalPupilsPill.textContent = 'Could not load pupils';
    }
  }
  // Kept in sync for any other script on this page that still reads
  // the shared global — this page itself no longer treats it as a
  // data source.
  window.SAMPLE_STUDENTS = allStudents;

  // Best-effort: lets the global search below show which parent
  // ACCOUNT (portal login) a pupil is linked to. ict_admin only on the
  // backend — any other role just gets an empty map here, silently, so
  // the search still works, it just won't show a "Parent:" line.
  if (window.RCA_API) {
    try {
      const parentsData = await window.RCA_API.call('/users/parents');
      (parentsData.parents || []).forEach(p => {
        (p.children || []).forEach(c => {
          parentByAdmNo[c.admission_no] = { full_name: p.full_name, email: p.email, phone: p.phone };
        });
      });
    } catch (e) { /* not ict_admin, or offline — search just omits parent info */ }
  }

  // "Form teacher: X · Change" under the class name. Changing it happens on
  // the Classes page (which this links straight into), for the roles that
  // may assign form teachers.
  let staffDirectory = null;
  async function showFormTeacher(className) {
    const el = document.getElementById('classFormTeacher');
    if (!el) return;
    el.textContent = '';
    if (!staffDirectory) staffDirectory = await window.RCA_API.getStaffDirectory();
    if (currentClass !== className) return;
    const t = (staffDirectory || []).find(u =>
      u.primary_role === 'class_teacher' && (u.linked_classes || [])[0] === className);
    const roles = window.CURRENT_USER ? (window.CURRENT_USER.roles || [window.CURRENT_USER.role]) : [];
    const canChange = ['ict_admin', 'head_teacher', 'proprietor'].some(r => roles.includes(r));
    el.innerHTML = `Form teacher: <strong>${t ? sEsc(t.full_name) : 'none assigned'}</strong>` +
      (canChange ? ` &middot; <a href="classes.html?class=${encodeURIComponent(className)}">${t ? 'Change' : 'Assign'}</a>` : '');
  }

  renderClassCards();

  const urlParams = new URLSearchParams(window.location.search);
  const requestedClass = urlParams.get('class');

  if (requestedClass && allClasses.includes(requestedClass)) {
    openClassDetail(requestedClass);
  }

});
