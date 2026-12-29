/* ============================================
   SCORE ENTRY — score-entry.js
   ============================================
   Roster comes from RCA_API.getStudents(); scores for the selected
   class+subject+term come from RCA_API.getScores() and are cached in
   `results`, keyed by admission_no -> subjectId, using the same
   computeFinalScore() from subjects-and-grading.js so a freshly-typed
   score and one loaded from the database compute identically.

   CORE IDEA: pick a class + subject, see every pupil's scores in
   an editable grid. Typing in any score field immediately
   recalculates that row's CA Total, Final Score, and Grade -
   no "calculate" button needed, since computeFinalScore() is cheap
   to re-run on every keystroke for a class-sized list (~40 rows).
*/

document.addEventListener('DOMContentLoaded', async () => {

  let allStudents  = await window.RCA_API.getStudents();
  const allClasses  = window.SCHOOL_CLASSES || [];
  const allSubjects = window.SCHOOL_SUBJECTS || [];
  const caTotalMax   = window.CA_TOTAL_MAX || 40;
  const caMax        = window.CA_COMPONENT_MAX || { test: 10, assessment: 10, project: 10, midterm: 10 };
  const examMax       = window.EXAM_MAX || 60;
  const computeFinalScore = window.computeFinalScore;
  const results        = {}; // populated per class+subject+term by loadScores()

  let hasUnsavedChanges = false;
  const seEsc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* --------------------------------------------
     ELEMENT REFERENCES
     -------------------------------------------- */
  const classSelect    = document.getElementById('classSelect');
  const subjectSelect  = document.getElementById('subjectSelect');
  const termSelect      = document.getElementById('termSelect');
  const summaryContainer = document.getElementById('scoreSummary');
  const searchInput      = document.getElementById('scoreSearch');
  const tableBody         = document.getElementById('scoreTableBody');
  const noResultsMsg      = document.getElementById('noScoreResults');
  const saveStatus        = document.getElementById('saveStatus');
  const saveBtn            = document.getElementById('saveScoresBtn');
  const approvalBanner      = document.getElementById('approvalBanner');
  const submitForReviewBtn   = document.getElementById('submitForReviewBtn');
  // Results are submitted per CLASS by its form teacher from Class Review
  // (after comments + behaviour) — never from here by a subject teacher.
  if (submitForReviewBtn) submitForReviewBtn.style.display = 'none';

  function getInitials(fullName) {
    return fullName.split(' ').map(p => p.charAt(0)).join('').substring(0, 2).toUpperCase();
  }

  /* --------------------------------------------
     POPULATE DROPDOWNS
     -------------------------------------------- */
  /* --------------------------------------------
     RBAC-FILTERED DROPDOWNS
     -------------------------------------------- 
     Subject Teachers and Form Teachers only see the classes
     and subjects they are personally assigned to.
     Head Teacher and ICT Admin see everything (but Head Teacher
     cannot edit scores unless also assigned as a teacher).
     Accountants have no access to score entry.
  */
  function getPermittedClasses() {
    const user = window.CURRENT_USER;
    if (!user) return allClasses;
    const userRoles = user.roles || [user.role];
    // Full access roles see all classes
    if (userRoles.includes('ict_admin') || userRoles.includes('head_teacher')) return allClasses;
    // Teachers see only their assigned classes. Being linked to a whole
    // level ("Basic 3") covers each of its arms (Basic 3A, Basic 3B).
    const linked = (user.linked_classes || []).map(lc => lc.trim().toLowerCase());
    if (linked.length === 0) return allClasses;
    // Arms of a Basic class share subject teachers: linked to Basic 3A
    // means Basic 3B too (scores only; comments stay with the form class).
    const linkedLevels = (user.linked_classes || []).filter(isBasicArm).map(c => levelOf(c).trim().toLowerCase());
    return allClasses.filter(cls =>
      linked.includes(cls.trim().toLowerCase()) || linked.includes(levelOf(cls).trim().toLowerCase()) ||
      (isBasicArm(cls) && linkedLevels.includes(levelOf(cls).trim().toLowerCase()))
    );
  }

  /* --------------------------------------------
     COMBINED ARMS ("Basic 3 (3A + 3B together)")
     --------------------------------------------
     Where 3A and 3B are taught together, a teacher with both arms gets
     one extra choice that lists every pupil of the level on one sheet.
     Its value is "level:Basic 3"; each pupil's score is still saved under
     their own class, and submitting sends each arm for review.
  */
  const levelOf = window.classLevel || (c => c);
  const isBasicArm = name => /^Basic \d+[A-Z]$/.test(String(name || ''));
  const COMBINED = 'level:';
  function armsOf(value) {
    if (!value || !value.startsWith(COMBINED)) return value ? [value] : [];
    const level = value.slice(COMBINED.length);
    return getPermittedClasses().filter(c => levelOf(c) === level && c !== level);
  }
  function classOptionsHtml(permittedClasses) {
    const html = [];
    const done = new Set();
    permittedClasses.forEach(c => {
      const level = levelOf(c);
      const arms = permittedClasses.filter(x => levelOf(x) === level && x !== level);
      if (arms.length > 1 && !done.has(level)) {
        done.add(level);
        // "Basic 3A", "Basic 3B" -> "3A + 3B"
        const short = arms.map(a => a.replace(/^\D*/, '')).join(' + ');
        html.push(`<option value="${COMBINED}${level}">${level} (${short} together)</option>`);
      }
      html.push(`<option value="${c}">${c}</option>`);
    });
    return html.join('');
  }

  // className is optional — when a teacher has precise teacher_assignments
  // pairs (e.g. English/Phonics in Basic 3-6, but Igbo only in Basic 5 & 6),
  // passing the currently-selected class scopes the subject list to exactly
  // what's valid for THAT class instead of the union across all of them.
  // School rules on top of each teacher's own subjects (the server applies
  // the same — scores.js canRecord):
  //   - every form teacher records Writing for their own form class;
  //   - in Basic classes, Comprehension and Spelling/Dictation belong to
  //     whoever teaches English Language in that class.
  function getPermittedSubjects(className) {
    const list = basePermittedSubjects(className);
    const u = window.CURRENT_USER;
    const roles = u ? (u.roles || [u.role]) : [];
    if (!u || roles.includes('ict_admin') || roles.includes('head_teacher') || roles.includes('proprietor')) return list;
    let cls = className;
    if (cls && cls.startsWith('level:')) cls = armsOf(cls)[0];
    if (!cls) return list;
    const pool = window.getSubjectsForClass ? window.getSubjectsForClass(cls, termSelect.value) : allSubjects;
    let ids = new Set(list.map(x => x.id));
    if (/^Basic\s*\d/i.test(cls)) {
      if (ids.has('eng')) { ids.add('comp'); ids.add('spell'); }
      else if (!isFormTeacherOf(cls)) { ids.delete('comp'); ids.delete('spell'); }
    }
    const fc = (u.linked_classes || [])[0];
    if (roles.includes('class_teacher') && fc && (fc === cls || fc === levelOf(cls))) ids.add('writ');
    // Form-teacher terms: Mathematics in Basic 3-6 stays with the Mathematics
    // teacher, unless it is on this form teacher's own account (the server
    // checks the same — rca-backend utils/formTeacherRules.js).
    if (isFormTeacherOf(cls)) {
      keptForSubjectTeacher(cls).forEach(code => { if (!hasSubjectByName(u, cls, code)) ids.delete(code); });
    }
    return pool.filter(x => ids.has(x.id));
  }

  function keptForSubjectTeacher(cls) {
    return /^Basic\s*[3-6][A-Z]?$/i.test(String(cls || '').trim()) ? ['mth'] : [];
  }
  function hasSubjectByName(u, cls, code) {
    const fits = c => c === cls || c === levelOf(cls) || (isBasicArm(c) && isBasicArm(cls) && levelOf(c) === levelOf(cls));
    const pairs = (u.assignments || []).filter(a => fits(a.class_name));
    if (pairs.length) return pairs.some(a => a.subject_code === code);
    return (u.linked_subjects || []).includes(code);
  }

  function basePermittedSubjects(className) {
    // Nursery classes run a different curriculum from Basic 1-6 (see
    // subjects-and-grading.js) — scope the pool to whichever curriculum
    // the selected class actually belongs to before applying RBAC on
    // top of it, so a Nursery class never offers Basic-only subjects
    // (or vice versa) regardless of what the teacher is assigned to.
    if (className && className.startsWith('level:')) className = armsOf(className)[0];
    // The subject list depends on the term too (e.g. Prevocational Studies
    // from Second Term 2026/2027 — see subjects-and-grading.js).
    const subjectsPool = window.getSubjectsForClass ? window.getSubjectsForClass(className, termSelect.value) : allSubjects;

    const user = window.CURRENT_USER;
    if (!user) return subjectsPool;
    const userRoles = user.roles || [user.role];

    // Full access roles see all subjects
    if (userRoles.includes('ict_admin') || userRoles.includes('head_teacher') || userRoles.includes('proprietor')) {
      return subjectsPool;
    }

    // "Who records scores" set to form teachers: a form teacher records
    // every subject for their own form class (linked_classes[0]).
    if (isFormTeacherOf(className)) return subjectsPool;

    const assignments = user.assignments || [];
    // A class added later in User Management (e.g. Basic 3B for a Basic 3A
    // teacher) has no precise pairs yet — it follows linked subjects below.
    const pairFits = a => a.class_name === className || a.class_name === levelOf(className) ||
      (isBasicArm(a.class_name) && isBasicArm(className) && levelOf(a.class_name) === levelOf(className));
    const hasPairsHere = !className || assignments.some(pairFits);
    if (assignments.length > 0 && hasPairsHere) {
      const codes = className
        ? assignments.filter(pairFits).map(a => a.subject_code)
        : [...new Set(assignments.map(a => a.subject_code))];
      return subjectsPool.filter(s => codes.includes(s.id));
    }

    const linked = user.linked_subjects || [];

    // Empty or ALL means all subjects (form teachers)
    if (linked.length === 0) return subjectsPool;

    // linked_subjects now stores subject IDs (eng, mth, ict etc.)
    // Filter subjectsPool to only those whose ID is in linked_subjects
    return subjectsPool.filter(s => linked.includes(s.id));
  }

  /* Can this user EDIT scores? (read-only for Head Teacher unless assigned as teacher) */
  function canEditScores() {
    const user = window.CURRENT_USER;
    if (!user) return false;
    const userRoles = user.roles || [user.role];
    // ICT Admin and Head Teacher have full edit access per spec update
    if (userRoles.includes('ict_admin'))    return true;
    if (userRoles.includes('head_teacher')) return true;
    if (userRoles.includes('subject_teacher') || userRoles.includes('class_teacher')) return true;
    return false;
  }

  function populateDropdowns() {
    const permittedClasses  = getPermittedClasses();

    classSelect.innerHTML = permittedClasses.length > 0
      ? classOptionsHtml(permittedClasses)
      : '<option value="">No classes assigned</option>';

    // Scope the subject list to whichever class ends up selected by
    // default (the browser picks the first <option> without firing a
    // 'change' event) — otherwise a teacher with precise per-class
    // assignments (e.g. Igbo in Basic 5-6 only) would see the union of
    // every subject they teach anywhere until they manually touched the
    // class dropdown once, even though the same class's change handler
    // correctly re-scopes it from then on.
    const permittedSubjects = getPermittedSubjects(classSelect.value);

    subjectSelect.innerHTML = permittedSubjects.length > 0
      ? permittedSubjects.map(s => `<option value="${s.id}">${s.name}</option>`).join('')
      : '<option value="">No subjects assigned</option>';

    // Head Teacher and ICT Admin both have full edit access
    const user = window.CURRENT_USER;
    const userRoles = user ? (user.roles || [user.role]) : [];
    // No view-only restriction for head_teacher anymore
  }

  /* --------------------------------------------
     GET a pupil's result record for the current subject,
     creating a blank one if it doesn't exist yet
     -------------------------------------------- */
  function getResultRecord(admissionNo, subjectId) {
    if (!results[admissionNo]) results[admissionNo] = {};
    if (!results[admissionNo][subjectId]) {
      const blank = { ca: 0, exam: 0 };
      results[admissionNo][subjectId] = { ...blank, ...computeFinalScore(blank), entered: false, saved: false };
    }
    return results[admissionNo][subjectId];
  }

  /* --------------------------------------------
     LOAD real scores for the current class+subject+term from the API
     and populate the `results` cache that getResultRecord() reads from.
     -------------------------------------------- */
  // Returns false when the saved scores could not be loaded.
  async function loadScores(className, subjectId, term) {
    const rows = await window.RCA_API.getScores(className, subjectId, term);
    if (!rows) return false;
    rows.forEach(r => {
      if (!results[r.admission_no]) results[r.admission_no] = {};
      // CA is one box out of 40; a score saved earlier as four parts
      // shows its CA total here.
      const blank = {
        ca: Number(r.ca_total) || 0,
        exam: Number(r.exam) || 0
      };
      // No saved row means nothing has been entered: the boxes stay empty
      // rather than showing a 0 that a Save would record as a real score.
      const saved = r.final_score !== null && r.final_score !== undefined;
      results[r.admission_no][subjectId] = { ...blank, ...computeFinalScore(blank), entered: saved, saved };
    });
    return true;
  }

  /* --------------------------------------------
     CORE RENDER
     -------------------------------------------- */
  async function renderTable() {
    const className = classSelect.value;
    const subjectId = subjectSelect.value;
    if (!className || !subjectId) return;
    // Switching sheet: send anything still waiting from the one just left.
    const nowCtx = curCtx();
    if (lastCtx && draftKey(lastCtx) !== draftKey(nowCtx)) { clearTimeout(autoTimer); sendDraft(lastCtx, false); }
    lastCtx = nowCtx;

    // RBAC guard: verify the selected class AND subject are both permitted
    // for this user. This prevents manipulation of the dropdown HTML.
    const permitted = getPermittedClasses();
    const permittedSubs = getPermittedSubjects(className);
    const arms = armsOf(className);
    if (!arms.length || !arms.every(c => permitted.includes(c))) {
      tableBody.innerHTML = '<tr><td colspan="10" style="text-align:center;color:var(--color-danger);padding:2rem">&#128683; You are not assigned to this class.</td></tr>';
      return;
    }
    if (!permittedSubs.find(s => s.id === subjectId)) {
      tableBody.innerHTML = '<tr><td colspan="10" style="text-align:center;color:var(--color-danger);padding:2rem">&#128683; You are not assigned to this subject.</td></tr>';
      return;
    }

    let loaded = true;
    for (const arm of arms) loaded = (await loadScores(arm, subjectId, termSelect.value)) && loaded;
    if (!loaded) {
      // Showing blank boxes here would let a Save overwrite real scores with 0.
      tableBody.innerHTML = '<tr><td colspan="10" style="text-align:center;color:var(--color-danger);padding:2rem">' +
        'Could not load the saved scores from the school server. Please refresh the page before entering scores.</td></tr>';
      noResultsMsg.style.display = 'none';
      if (saveBtn) saveBtn.disabled = true;
      return;
    }

    const combined = arms.length > 1;
    let students = allStudents.filter(s => arms.includes(s.class_name));

    const searchTerm = searchInput.value.trim().toLowerCase();
    if (searchTerm) {
      students = students.filter(s =>
        s.full_name.toLowerCase().includes(searchTerm) ||
        s.admission_no.toLowerCase().includes(searchTerm)
      );
    }

    // Alphabetical order is the natural order for a marking sheet
    students = [...students].sort((a, b) => a.full_name.localeCompare(b.full_name));

    renderSummary(className, subjectId);

    if (students.length === 0) {
      tableBody.innerHTML = '';
      noResultsMsg.style.display = 'block';
      return;
    }
    noResultsMsg.style.display = 'none';

    tableBody.innerHTML = students.map(student => {
      const r = getResultRecord(student.admission_no, subjectId);
      const box = k => (r.entered ? r[k] : '');
      return `
        <tr class="score-row" data-admission="${seEsc(student.admission_no)}" data-class="${seEsc(student.class_name)}" data-saved="${r.saved ? '1' : ''}">
          <td class="col-avatar" data-label=""><div class="row-avatar">${seEsc(getInitials(student.full_name))}</div></td>
          <td class="pupil-name-cell" data-label="">${seEsc(student.full_name)}${combined ? ` <small style="color:#6b7280;font-weight:600">· ${seEsc(student.class_name.replace(/^\D*/, ''))}</small>` : ''}</td>
          <td data-label="CA /${caTotalMax}"><input type="number" class="score-input ca-input" data-component="ca" min="0" max="${caTotalMax}" value="${box('ca')}"></td>
          <td data-label="Exam /${examMax}"><input type="number" class="score-input exam-input ca-input" data-component="exam" min="0" max="${examMax}" value="${box('exam')}"></td>
          <td class="final-col" data-label="Final /100"><span class="computed-value final-score-display ${!r.entered ? '' : r.finalScore >= 40 ? 'above-pass' : 'below-pass'}">${r.entered ? r.finalScore : '—'}</span></td>
          <td data-label="Grade"><span class="grade-pill ${r.entered ? r.grade : ''} grade-display">${r.entered ? r.grade : '—'}</span></td>
        </tr>
      `;
    }).join('');

    wireUpInputs(subjectId);
    restoreDraft();
  }

  /* --------------------------------------------
     WIRE UP LIVE RECALCULATION
     -------------------------------------------- 
     Every score input gets an 'input' listener (fires on every
     keystroke, not just on blur). On each change we:
     1. Clamp/validate the typed value against that component's max
     2. Update the in-memory results object
     3. Recompute caTotal/finalScore/grade via computeFinalScore()
     4. Update just THIS row's computed cells (not a full re-render -
        re-rendering the whole table on every keystroke would steal
        focus from the input the person is actively typing in)
  */
  function lockTableIfNeeded() {
    /* Lock all inputs if:
       1. Approval status is submitted/reviewed/approved/published (score submitted)
       2. OR current user cannot edit (Head Teacher without teacher assignment)
    */
    const term = termSelect.value;
    const statusOf = cls => (window.getApprovalRecord ? window.getApprovalRecord(cls, term) : { status: 'draft' }).status;
    // ICT Admin and Head Teacher can always edit regardless of approval status
    const user = window.CURRENT_USER;
    const ur   = user ? (user.roles || [user.role]) : [];
    const isSuperUser = ur.includes('ict_admin') || ur.includes('head_teacher');
    // Per arm, so in a combined 3A + 3B sheet a submitted arm locks only its own rows.
    const armLocked = cls => !canEditScores() || (!isSuperUser && ['submitted','approved'].includes(statusOf(cls)));
    const arms = armsOf(classSelect.value);

    tableBody.querySelectorAll('.score-row').forEach(row => {
      const locked = armLocked(row.getAttribute('data-class'));
      row.querySelectorAll('.score-input').forEach(inp => {
        inp.disabled = locked;
        inp.style.background = locked ? '#f8fafc' : '';
        inp.style.color      = locked ? '#94a3b8' : '';
        inp.style.cursor     = locked ? 'not-allowed' : '';
      });
    });

    const allLocked = arms.every(armLocked);
    if (saveBtn) saveBtn.disabled = allLocked;
    if (submitForReviewBtn) {
      const canSubmit = canEditScores() && arms.some(c => ['draft', 'returned'].includes(statusOf(c)));
      submitForReviewBtn.disabled = !canSubmit;
    }
    const locked = allLocked;

    if (locked && canEditScores()) {
      // Scores are locked because submitted — show in banner (handled by renderApprovalBanner)
    }
  }

  function wireUpInputs(subjectId) {
    lockTableIfNeeded(); // apply locks before wiring
    tableBody.querySelectorAll('.ca-input').forEach(input => {
      input.addEventListener('input', () => {
        const row = input.closest('tr');
        const admissionNo = row.getAttribute('data-admission');
        const component = input.getAttribute('data-component');
        const max = parseInt(input.getAttribute('max'), 10);

        let value = parseInt(input.value, 10);
        if (isNaN(value)) value = 0;

        // Visual feedback for an out-of-range value, but we still
        // CLAMP the value used in the math - a teacher mistyping
        // "15" in a /10 field shouldn't silently break the final score
        const isInvalid = value > max || value < 0;
        input.classList.toggle('invalid', isInvalid);
        const clampedValue = Math.max(0, Math.min(max, value));

        const record = getResultRecord(admissionNo, subjectId);
        record[component] = clampedValue;

        const computed = computeFinalScore(record);
        Object.assign(record, computed);
        // A row counts as entered once any of its boxes holds a value (a typed 0 counts).
        record.entered = [...row.querySelectorAll('.ca-input')].some(i => i.value.trim() !== '');

        // Update just this row's read-only cells - not the whole table

        const finalDisplay = row.querySelector('.final-score-display');
        finalDisplay.textContent = record.entered ? record.finalScore : '—';
        finalDisplay.classList.toggle('above-pass', record.entered && record.finalScore >= 40);
        finalDisplay.classList.toggle('below-pass', record.entered && record.finalScore < 40);

        const gradeDisplay = row.querySelector('.grade-display');
        gradeDisplay.textContent = record.entered ? record.grade : '—';
        gradeDisplay.className = `grade-pill ${record.entered ? record.grade : ''} grade-display`;

        if (!restoring) keepRow(row);
        renderSummary(classSelect.value, subjectId);
      });
    });
  }

  /* --------------------------------------------
     SUMMARY CARDS: class average, pass rate, grade spread
     -------------------------------------------- */
  function renderSummary(className, subjectId) {
    const arms = armsOf(className);
    const studentsInClass = allStudents.filter(s => arms.includes(s.class_name));
    if (studentsInClass.length === 0) {
      summaryContainer.innerHTML = '';
      return;
    }

    // Only pupils with a score count: blanks must not pull the average down.
    const records = studentsInClass.map(s => getResultRecord(s.admission_no, subjectId)).filter(r => r.entered);
    const average = records.length ? records.reduce((sum, r) => sum + r.finalScore, 0) / records.length : 0;
    const passCount = records.filter(r => r.finalScore >= 40).length;
    const passRate = records.length ? Math.round((passCount / records.length) * 100) : 0;
    const topScore = records.length ? Math.max(...records.map(r => r.finalScore)) : 0;
    const gradeACounts = records.filter(r => r.grade === 'A').length;

    summaryContainer.innerHTML = `
      <div class="card">
        <span class="num">${average.toFixed(1)}</span>
        <span class="label">Class Average</span>
      </div>
      <div class="card">
        <span class="num">${passRate}%</span>
        <span class="label">Pass Rate (≥40)</span>
      </div>
      <div class="card">
        <span class="num">${topScore}</span>
        <span class="label">Top Score</span>
      </div>
      <div class="card">
        <span class="num grade-a">${gradeACounts}</span>
        <span class="label">Grade A Pupils</span>
      </div>
    `;
  }

  /* --------------------------------------------
     SAVE STATUS INDICATOR
     -------------------------------------------- */
  /* --------------------------------------------
     AUTO-SAVE. Every score typed is kept on this device straight away
     (so a network cut or a closed tab loses nothing), then sent to the
     school a few seconds after typing stops. If there is no network it
     waits and sends when the network comes back. Saving never submits
     or locks anything — only the form teacher's Submit does that.
     Save Scores still works and sends everything at once.
     -------------------------------------------- */
  let lastCtx = null, autoTimer = null, retryTimer = null, restoring = false;
  let sending = null;            // the save that is running now
  const rejected = {};           // pupil -> values the school refused (not retried until changed)
  const curCtx = () => ({ cls: classSelect.value, subj: subjectSelect.value, term: termSelect.value });
  const draftKey = c => ['rca_score_draft', (window.CURRENT_USER && window.CURRENT_USER.id) || 'me', c.cls, c.subj, c.term].join('|');
  function readDraft(c) {
    try {
      const d = JSON.parse(localStorage.getItem(draftKey(c)) || 'null');
      if (!d || !d.rows || Date.now() - (d.t || 0) > 45 * 864e5) return {};
      return d.rows;
    } catch (e) { return {}; }
  }
  function writeDraft(c, rows) {
    try {
      if (Object.keys(rows).length) localStorage.setItem(draftKey(c), JSON.stringify({ t: Date.now(), rows }));
      else localStorage.removeItem(draftKey(c));
    } catch (e) { /* storage full or blocked: the school copy still saves */ }
  }
  const sameVals = (a, b) => a && b && a.ca === b.ca && a.exam === b.exam;
  const timeNow = () => new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  function setStatus(text, kind) { saveStatus.textContent = text; saveStatus.className = 'save-status ' + kind; }

  function rowVals(row) {
    const inputs = row.querySelectorAll('input[type="number"]');
    return { ca: (inputs[0]?.value || '').trim(), exam: (inputs[1]?.value || '').trim(), saved: row.getAttribute('data-saved') === '1' };
  }
  // Keep one pupil's boxes on this device, then send soon.
  function keepRow(row) {
    const c = curCtx();
    const adm = row.getAttribute('data-admission');
    const rows = readDraft(c);
    const v = rowVals(row);
    if (v.ca === '' && v.exam === '' && !v.saved) delete rows[adm];
    else rows[adm] = { ca: v.ca, exam: v.exam, saved: v.saved, name: row.querySelector('.pupil-name-cell')?.childNodes[0]?.textContent.trim() || adm };
    writeDraft(c, rows);
    hasUnsavedChanges = Object.keys(rows).length > 0;
    setStatus('Typing… will save by itself', 'unsaved');
    clearTimeout(autoTimer);
    autoTimer = setTimeout(() => sendDraft(curCtx(), false), 2500);
  }

  // Put back scores typed earlier on this device that never reached the school.
  function restoreDraft() {
    const rows = readDraft(curCtx());
    let n = 0;
    restoring = true;
    tableBody.querySelectorAll('.score-row').forEach(row => {
      const d = rows[row.getAttribute('data-admission')];
      const inputs = row.querySelectorAll('input[type="number"]');
      if (!d || !inputs.length || inputs[0].disabled) return;
      inputs[0].value = d.ca; inputs[1].value = d.exam;
      inputs[0].dispatchEvent(new Event('input'));
      n++;
    });
    restoring = false;
    hasUnsavedChanges = Object.keys(rows).length > 0;
    if (n) {
      setStatus(n + (n === 1 ? ' score' : ' scores') + ' typed earlier put back — saving now…', 'unsaved');
      clearTimeout(autoTimer);
      autoTimer = setTimeout(() => sendDraft(curCtx(), false), 800);
    } else if (!hasUnsavedChanges) {
      setStatus('Scores save by themselves as you type', 'saved');
    }
  }

  // Send what is waiting for one sheet. manual = the Save Scores button.
  async function sendDraft(c, manual) {
    if (sending) { await sending.catch(() => {}); }
    const run = (async () => {
      const rows = readDraft(c);
      const entries = Object.entries(rows).filter(([adm, v]) => manual || !sameVals(rejected[adm], v));
      const isCurrent = () => draftKey(c) === draftKey(curCtx());
      if (!entries.length) return { sent: 0, offline: 0, refused: 0, failed: [] };
      if (isCurrent()) { saveBtn.disabled = true; setStatus('Saving…', 'unsaved'); }
      let offline = 0;
      const failed = [];
      await Promise.all(entries.map(([adm, v]) => {
        const empty = v.ca === '' && v.exam === '';
        const scores = empty ? { clear: true } : { entered: true, ca: parseInt(v.ca, 10) || 0, exam: parseInt(v.exam, 10) || 0 };
        return window.RCA_API.saveScore(adm, c.subj, c.term, scores).then(() => {
          const now = readDraft(c);
          if (sameVals(now[adm], v)) { delete now[adm]; writeDraft(c, now); }
          delete rejected[adm];
          if (isCurrent()) {
            const row = [...tableBody.querySelectorAll('.score-row')].find(r => r.getAttribute('data-admission') === adm);
            if (row) row.setAttribute('data-saved', empty ? '' : '1');
          }
          const rec = results[adm] && results[adm][c.subj];
          if (rec) rec.saved = !empty;
        }, e => {
          if (!e || !e.status || navigator.onLine === false) offline++;
          else {
            rejected[adm] = v;
            failed.push(`${v.name || adm}: ${e.message}`);
            // Locked or not allowed: retrying won't help, so drop the device copy.
            if ([403, 404, 409].includes(e.status)) { const now = readDraft(c); if (sameVals(now[adm], v)) { delete now[adm]; writeDraft(c, now); } }
          }
        });
      }));
      return { sent: entries.length, offline, refused: failed.length, failed };
    })();
    sending = run;
    let out;
    try { out = await run; } finally { if (sending === run) sending = null; }
    afterSend(c, out, manual);
    return out;
  }

  function afterSend(c, out, manual) {
    if (draftKey(c) !== draftKey(curCtx())) return;
    const left = Object.keys(readDraft(c)).length;
    hasUnsavedChanges = left > 0;
    if (saveBtn.disabled && tableBody.querySelector('.score-input:not([disabled])')) saveBtn.disabled = false;
    clearTimeout(retryTimer);
    if (out.offline) {
      setStatus(`No network — ${left} ${left === 1 ? 'score' : 'scores'} kept safe on this device. They will save by themselves when the network is back.`, 'unsaved');
      retryTimer = setTimeout(() => sendDraft(curCtx(), false), 20000);
      if (manual) alert('No network right now.\n\nYour scores are kept safe on this device and will save by themselves when the network comes back. Please don\'t clear this browser\'s data.');
      return;
    }
    if (out.refused) {
      setStatus(`${out.refused} not saved — press Save Scores to see why`, 'unsaved');
      if (manual) alert(`${out.refused} of ${out.sent} scores were NOT saved:\n\n` + out.failed.slice(0, 10).join('\n') +
        (out.failed.length > 10 ? `\n…and ${out.failed.length - 10} more` : '') + '\n\nPlease correct them and press Save Scores again.');
      return;
    }
    if (left) { setStatus('Typing… will save by itself', 'unsaved'); return; }
    if (out.sent || manual) setStatus(`All saved ✓ ${timeNow()}`, 'saved');
  }
  window.addEventListener('online', () => { clearTimeout(retryTimer); sendDraft(curCtx(), false); });
  // Safe for the app to refresh itself after an update: nothing waiting to be sent.
  window.RCA_SAFE_TO_RELOAD = () => !sending && !Object.keys(readDraft(curCtx())).length;

  // Save Scores: put every filled (or emptied) box on the list, then send now.
  saveBtn.addEventListener('click', async () => {
    clearTimeout(autoTimer);
    const c = curCtx();
    const rows = readDraft(c);
    tableBody.querySelectorAll('.score-row').forEach(row => {
      const adm = row.getAttribute('data-admission');
      const inputs = row.querySelectorAll('input[type="number"]');
      if (!adm || !inputs.length || inputs[0].disabled) return;
      const v = rowVals(row);
      if (v.ca === '' && v.exam === '' && !v.saved) return;
      rows[adm] = { ca: v.ca, exam: v.exam, saved: v.saved, name: row.querySelector('.pupil-name-cell')?.childNodes[0]?.textContent.trim() || adm };
    });
    if (!Object.keys(rows).length) { setStatus('No scores typed yet, so nothing was saved', 'unsaved'); return; }
    writeDraft(c, rows);
    const label = saveBtn.textContent;
    saveBtn.textContent = 'Saving…';
    try { await sendDraft(c, true); } finally { saveBtn.textContent = label; }
  });

  /* --------------------------------------------
     APPROVAL WORKFLOW: status banner + submit button
     -------------------------------------------- 
     Reads/writes window.RESULT_APPROVALS via the shared
     getApprovalRecord() helper from result-approvals.js, so this
     page, the Class Teacher review page, the Head Teacher approval
     page, and the ICT publish page all see the SAME status for a
     given class+term - one shared workflow state, not separate
     copies that could disagree with each other.
  */
  function renderApprovalBanner() {
    if (!window.getApprovalRecord) return; // safety check if script didn't load

    const term = termSelect.value;
    const arms = armsOf(classSelect.value);
    const records = arms.map(c => window.getApprovalRecord(c, term));
    // Combined 3A + 3B sheet with the arms at different stages: say so per arm.
    if (records.length > 1 && records.some(r => r.status !== records[0].status)) {
      approvalBanner.className = 'approval-banner tone-amber';
      approvalBanner.innerHTML = '<strong>Status:</strong> ' + records.map(r =>
        `${r.class_name}: ${(window.APPROVAL_STATUS_INFO[r.status] || {}).label || r.status}`).join(' &middot; ') +
        '. Submitted arms are locked; the others can still be edited and submitted.';
      submitForReviewBtn.disabled = !records.some(r => ['draft', 'returned'].includes(r.status));
      submitForReviewBtn.textContent = 'Submit for Review';
      return;
    }
    const record = records[0] || window.getApprovalRecord(classSelect.value, term);
    const statusInfo = window.APPROVAL_STATUS_INFO[record.status];

    let message = '';
    let canSubmit = true;

    switch (record.status) {
      case 'draft':
        message = 'Not submitted yet. Save your scores here — the form teacher submits the whole class from Class Review when comments and behaviour are done.';
        break;
      case 'submitted':
        message = 'Submitted and awaiting head teacher approval.';
        canSubmit = false;
        break;
      case 'approved':
        message = 'Approved by the head teacher — visible to parents and students.';
        canSubmit = false;
        break;
      case 'returned':
        message = 'Returned — NOT submitted. Correct what is needed and save; the form teacher will submit the class again from Class Review.' + (record.return_reason ? '<br><strong>Why it was returned:</strong> ' + String(record.return_reason).replace(/</g, '&lt;').replace(/>/g, '&gt;') : '');
        canSubmit = true;
        break;
    }

    approvalBanner.className = `approval-banner tone-${statusInfo.tone}`;
    approvalBanner.innerHTML = `<strong>Status: ${statusInfo.label}.</strong> ${message}`;

    submitForReviewBtn.disabled = !canSubmit;
    submitForReviewBtn.textContent = record.status === 'returned' ? 'Resubmit for Review' : 'Submit for Review';
  }

  submitForReviewBtn.addEventListener('click', async () => {
    const term = termSelect.value;
    // A combined 3A + 3B sheet submits each arm that is still open.
    const arms = armsOf(classSelect.value).filter(c =>
      ['draft', 'returned'].includes(window.getApprovalRecord(c, term).status));
    const className = arms.join(' + ');

    submitForReviewBtn.disabled = true;
    try {
      for (const arm of arms) await window.RCA_API.submitScores(arm, subjectSelect.value, term);
    } catch (e) {
      submitForReviewBtn.disabled = false;
      alert('Could not submit scores: ' + e.message);
      return;
    }

    if (window.logActivity) window.logActivity('create', `Scores submitted for review: ${className} — ${subjectSelect.options[subjectSelect.selectedIndex]?.text || subjectSelect.value} (${term})`, 'scores');

    await refreshApprovalAndRender();
  });

  /* --------------------------------------------
     EVENT LISTENERS
     -------------------------------------------- */
  async function refreshApprovalAndRender() {
    await window.loadApprovals(termSelect.value);
    renderTable();
    renderApprovalBanner();
  }

  // Re-scope the subject list to the selected class AND term: teachers with
  // precise per-class subject assignments (see getPermittedSubjects), and
  // subjects that start or stop at a term (Second Term 2026/2027 changes).
  function refreshSubjectOptions() {
    const prevSubject = subjectSelect.value;
    const subjectsForClass = getPermittedSubjects(classSelect.value);
    subjectSelect.innerHTML = subjectsForClass.length > 0
      ? subjectsForClass.map(s => `<option value="${s.id}">${s.name}</option>`).join('')
      : '<option value="">No subjects assigned</option>';
    if (subjectsForClass.some(s => s.id === prevSubject)) subjectSelect.value = prevSubject;
  }
  classSelect.addEventListener('change', () => {
    searchInput.value = '';
    refreshSubjectOptions();
    refreshApprovalAndRender();
  });
  subjectSelect.addEventListener('change', renderTable);

  /* ---- 🖨 Print score sheet: this class + subject + term, showing how each
     CA was made up (Test + Assessment + Project + Mid-term = CA), the Exam
     and the Total — exactly what is on screen. ---- */
  document.getElementById('printScoreSheetBtn')?.addEventListener('click', () => {
    const rows = [...tableBody.querySelectorAll('.score-row')].filter(r => r.style.display !== 'none');
    if (!rows.length) { alert('There are no pupils to print for this class and subject.'); return; }
    if (hasUnsavedChanges && !confirm('Some scores are not saved yet. The sheet will show what is on the screen now.\n\nPrint anyway? (Press Cancel, then Save Scores, to print saved scores.)')) return;
    const e = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const val = (row, comp) => { const i = row.querySelector(`[data-component="${comp}"]`); return i && i.value !== '' ? i.value : ''; };
    const body = rows.map((row, i) => {
      const exam = val(row, 'exam');
      const ca = val(row, 'ca');
      const fin = row.querySelector('.final-score-display')?.textContent.trim() || '';
      const grade = row.querySelector('.grade-display')?.textContent.trim() || '';
      const empty = ca === '' && exam === '';
      const name = row.querySelector('.pupil-name-cell')?.innerText.trim() || '';
      return empty
        ? `<tr><td>${i + 1}</td><td class="l">${e(name)}</td><td colspan="4" class="miss">Not entered yet</td></tr>`
        : `<tr><td>${i + 1}</td><td class="l">${e(name)}</td><td class="b">${e(ca)}</td><td>${e(exam)}</td><td class="b">${e(fin)}</td><td>${e(grade)}</td></tr>`;
    }).join('');
    const clsLabel = classSelect.options[classSelect.selectedIndex]?.text || classSelect.value;
    const subjLabel = subjectSelect.options[subjectSelect.selectedIndex]?.text || subjectSelect.value;
    const termLabel = termSelect.options[termSelect.selectedIndex]?.text || termSelect.value;
    const who = window.CURRENT_USER?.full_name || '';
    const printed = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    const w = window.RCA_PWA?.openDocWindow ? window.RCA_PWA.openDocWindow() : window.open('', '_blank');
    if (!w) { alert('Please allow pop-ups for this site to print.'); return; }
    w.document.open();
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Score sheet — ${e(clsLabel)} ${e(subjLabel)}</title>
      <style>@page{size:A4 portrait;margin:10mm}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-family:Arial,sans-serif;color:#111827;margin:10px}
      .top{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #c9960c;padding-bottom:6px;margin-bottom:8px}.school{font-family:Georgia,serif;font-weight:700;color:#6B0F1A;font-size:16px;text-transform:uppercase}
      .small{font-size:10px;color:#6b7280}h2{font-size:14px;margin:0 0 8px}table{border-collapse:collapse;width:100%;font-size:11px}th,td{border:1px solid #9ca3af;padding:4px 5px;text-align:center}
      th{background:#6B0F1A;color:#fff;font-size:10px}th small{display:block;font-weight:400;opacity:.85}.l{text-align:left}.b{font-weight:700}.miss{color:#b91c1c;font-style:italic;background:#fef2f2}
      tbody tr:nth-child(even) td{background:#f9fafb}.key{font-size:9px;color:#6b7280;margin-top:6px}.sign{margin-top:24px;display:flex;justify-content:space-between;font-size:11px}
      .sign div{border-top:1px solid #111827;padding-top:3px;width:220px}.bar{margin-bottom:8px}@media print{.bar{display:none}}</style></head><body>
      <div class="bar"><button onclick="window.print()">🖨 Print / Save as PDF</button> <button onclick="window.close()">Close</button></div>
      <div class="top"><div><div class="school">Royal Crystal Academy</div><div class="small">Score sheet</div></div><div class="small">Printed ${printed}</div></div>
      <h2>${e(clsLabel)} · ${e(subjLabel)} · ${e(termLabel)} ${e(window.RCA_CONFIG?.SESSION || '')}</h2>
      <table><thead><tr><th>S/N</th><th class="l">Pupil</th>
        <th>CA<small>40</small></th><th>Exam<small>60</small></th><th>Total<small>100</small></th><th>Grade</th></tr></thead><tbody>${body}</tbody></table>
      <p class="key">CA out of 40 + Exam out of 60 = Total out of 100.</p>
      <div class="sign"><div>Recorded by: ${e(who)}</div><div>Signature &amp; date</div></div>
      <script>window.addEventListener('load',function(){setTimeout(function(){window.print()},300)})<\/script></body></html>`);
    w.document.close();
  });
  termSelect.addEventListener('change', () => { refreshSubjectOptions(); refreshApprovalAndRender(); });
  searchInput.addEventListener('input', renderTable);

  window.addEventListener('beforeunload', (event) => {
    if (Object.keys(readDraft(curCtx())).length) {
      event.preventDefault();
      event.returnValue = '';
    }
  });

  /* --------------------------------------------
     WHO RECORDS SCORES — subject teachers, or form teachers (every
     subject for their own class). The server enforces the same rule.
     -------------------------------------------- */
  let scoreEntryMode = 'subject';
  try { scoreEntryMode = (await window.RCA_API.call('/settings/score-entry')).mode || 'subject'; } catch (e) { /* default */ }

  function isFormTeacherOf(className) {
    if (scoreEntryMode !== 'form' || !className) return false;
    const user = window.CURRENT_USER;
    const roles = user ? (user.roles || [user.role]) : [];
    const formClass = user && (user.linked_classes || [])[0];
    if (!roles.includes('class_teacher') || !formClass) return false;
    return armsOf(className).every(c => c === formClass || levelOf(c) === formClass);
  }

  (function renderScoreModeSwitch() {
    const user = window.CURRENT_USER;
    const roles = user ? (user.roles || [user.role]) : [];
    if (!roles.some(r => r === 'ict_admin' || r === 'head_teacher')) return;
    const anchor = document.getElementById('roleAccessNotice');
    if (!anchor) return;
    const box = document.createElement('div');
    box.id = 'scoreModeSwitch';
    box.style.cssText = 'background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:12px 16px;margin-bottom:12px;display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;font-size:0.85rem';
    const draw = () => {
      box.innerHTML = `
        <strong style="color:#111827">Who records scores this term:</strong>
        <label style="display:flex;gap:6px;align-items:center;cursor:pointer"><input type="radio" name="scoreMode" value="subject" ${scoreEntryMode === 'subject' ? 'checked' : ''}> Subject teachers</label>
        <label style="display:flex;gap:6px;align-items:center;cursor:pointer"><input type="radio" name="scoreMode" value="form" ${scoreEntryMode === 'form' ? 'checked' : ''}> Form teachers (every subject for their own class)</label>
        <span id="scoreModeStatus" style="color:#6b7280;font-size:0.78rem">${scoreEntryMode === 'form'
          ? 'Each form teacher can record all subjects for their class, except Mathematics in Basic 3–6, which stays with the Mathematics teacher. Subject teachers can still record their own subjects.'
          : 'Each subject teacher records the subjects and classes on their account.'}</span>`;
      box.querySelectorAll('input[name="scoreMode"]').forEach(inp => inp.addEventListener('change', async () => {
        const status = box.querySelector('#scoreModeStatus');
        status.textContent = 'Saving…';
        try {
          scoreEntryMode = (await window.RCA_API.call('/settings/score-entry', { method: 'PUT', body: { mode: inp.value } })).mode;
          draw();
        } catch (e) {
          draw();
          box.querySelector('#scoreModeStatus').textContent = 'Not saved: ' + e.message;
          box.querySelector('#scoreModeStatus').style.color = '#dc2626';
        }
      }));
    };
    draw();
    anchor.parentNode.insertBefore(box, anchor);
  })();

  /* --------------------------------------------
     INITIALIZE
     -------------------------------------------- */
  populateDropdowns();
  const permittedCls  = getPermittedClasses();
  const permittedSubs = getPermittedSubjects();

  /* ---- Role access notice ---- */
  const noticeEl = document.getElementById('roleAccessNotice');
  if (noticeEl && window.CURRENT_USER) {
    const u = window.CURRENT_USER;
    const ur = u.roles || [u.role];
    let noticeHTML = '';
    if (ur.includes('ict_admin') || ur.includes('head_teacher')) {
      noticeHTML = `<div style="background:#fbf6ef;border:1px solid #efe2cc;color:#5b4636;border-radius:12px;padding:10px 16px;margin-bottom:12px;font-size:0.82rem">
        <strong>Full Access:</strong> As ${window.CURRENT_ROLE_LABEL || (ur.includes('ict_admin') ? 'ICT Administrator' : 'Head Teacher')}, you can enter and edit scores for any class and subject.
      </div>`;
    } else if (ur.includes('subject_teacher') && !ur.includes('class_teacher')) {
      noticeHTML = `<div style="background:#fef9c3;border:1px solid #fde68a;color:#713f12;border-radius:8px;padding:10px 16px;margin-bottom:12px;font-size:0.82rem">
        <strong>⚠ Subject Teacher Access:</strong> You can only enter scores for: <strong>${(u.linked_subjects||[]).join(', ') || 'your assigned subjects'}</strong>
        in <strong>${(u.linked_classes||[]).join(', ') || 'your assigned classes'}</strong>.
        You cannot approve results, print report cards, or review classes.<br>
        <em>Once submitted, scores are locked. Contact the Head Teacher for corrections.</em>
        ${u.note ? `<br><span style="color:#b91c1c">Note: ${u.note}</span>` : ''}
      </div>`;
    } else if (ur.includes('class_teacher')) {
      const formCls = u.form_class || (u.linked_classes||[])[0] || 'your class';
      const canSubjects = (u.linked_subjects||[]).length > 0
        ? `<strong>${(u.linked_subjects||[]).join(', ')}</strong>` : 'all subjects for your class';
      noticeHTML = `<div style="background:#d1fae5;border:1px solid #6ee7b7;color:#064e3b;border-radius:8px;padding:10px 16px;margin-bottom:12px;font-size:0.82rem">
        <strong>Form Teacher Access:</strong> You can enter scores for ${canSubjects}
        in <strong>${(u.linked_classes||[]).join(', ')}</strong>.
        You can also rate behaviour and add comments for <strong>${formCls}</strong> in Class Review.
      </div>`;
    }
    noticeEl.innerHTML = noticeHTML;
  }
  const defaultClass  = permittedCls.find(c => c.startsWith('Basic')) || permittedCls[0] || '';
  classSelect.value   = defaultClass;
  subjectSelect.value = permittedSubs.length > 0 ? permittedSubs[0].id : '';
  refreshApprovalAndRender();
  // The status line is set by restoreDraft() once the sheet has loaded.

});
