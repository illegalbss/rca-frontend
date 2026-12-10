/* ============================================
   PASTE BROADSHEET — broadsheet-paste.js (Score Entry)
   Royal Crystal Academy
   ============================================
   Paste a whole class broadsheet (every pupil, every subject) copied from
   Word/Excel, in this shape:

     1. OCHIK AKACHUKWU
     Subject  Kick-off(10)  Mid-term(10)  Project(10)  Assess.(10)  Exam(60)  Total(100)
     English Studies  8  7  8  7  40  70
     Mathematics      7  7  7  6  47  74
     ...
     Total: 1,168  Average: 77.9  Position: 5th
     2. AGUEMEKA SOVEREIGNTY C.
     ...

   Numbers per subject line, in order: Kick-off (= Test), Mid-term,
   Project, Assessment, Exam, then Total (optional, only used to check).
   Nothing is saved until the preview is checked and "Save all" pressed.
   The server still applies every rule (who may record, locked results,
   subjects allowed for the class).
*/
(function () {
  const btnHost = document.getElementById('printScoreSheetBtn');
  const classSelect = document.getElementById('classSelect');
  const termSelect = document.getElementById('termSelect');
  if (!btnHost || !classSelect || !termSelect) return;

  const user = window.CURRENT_USER || {};
  const roles = user.roles || [user.role || user.primary_role];
  const isAdmin = roles.includes('ict_admin') || roles.includes('head_teacher');
  const formClass = (user.linked_classes || [])[0];
  const levelOf = window.classLevel || (c => String(c).replace(/^(.*\d)[A-Z]$/, '$1'));
  // "level:Basic 3" is Score Entry's combined 3A + 3B sheet.
  const armsOf = v => {
    v = String(v || '');
    if (!v.startsWith('level:')) return v ? [v] : [];
    const level = v.slice(6);
    return (window.SCHOOL_CLASSES || []).filter(c => levelOf(c) === level && c !== level);
  };
  const allowedHere = () => roles.includes('ict_admin');   // ICT Admin only (school's choice)

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn btn-outline';
  btn.id = 'pasteBroadsheetBtn';
  btn.textContent = '📋 Paste broadsheet';
  btn.title = 'Paste a whole class broadsheet (all pupils, all subjects) and save it in one go';
  btnHost.parentNode.insertBefore(btn, btnHost.nextSibling);
  const sync = () => { btn.style.display = allowedHere() ? '' : 'none'; };
  sync(); setTimeout(sync, 2500); setTimeout(sync, 6000);
  classSelect.addEventListener('change', sync);

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();

  // Common names/short forms on paper → subject code
  const ALIASES = {
    'english': 'engst', 'english studies': 'engst', 'english language': 'engst', 'eng': 'engst',
    'maths': 'mth', 'mathematics': 'mth', 'math': 'mth',
    'asusu igbo': 'igbo', 'igbo language': 'igbo', 'igbo': 'igbo',
    'bible knowl': 'bible', 'bible knowledge': 'bible', 'bible': 'bible', 'crk': 'bible', 'crs': 'bible',
    'social habit': 'schab', 'fine art': 'finart', 'fine arts': 'finart',
    'writing': 'writ', 'handwriting': 'writ', 'hand writing': 'writ',
    'rhymes': 'rhyme', 'rhyme': 'rhyme', 'health habit': 'hhab', 'nursery science': 'nsci',
    'phonics': 'phon', 'reading skills': 'read', 'reading skill': 'read', 'reading': 'read',
    'verbal reasoning': 'vr', 'verbal': 'vr', 'quant reasoning': 'qr', 'quantitative reasoning': 'qr', 'quantitative': 'qr',
    'spelling': 'spell', 'numeracy thinking': 'numth', 'literacy thinking': 'litth', 'moral instruction': 'moral',
    'civic education': 'civ', 'civic': 'civ', 'physical and health education': 'phe', 'phe': 'phe'
  };
  function subjectFor(name, classSubjects) {
    const n = norm(name);
    if (ALIASES[n] && classSubjects.some(s => s.id === ALIASES[n])) return ALIASES[n];
    // Where the class takes Social and Citizenship Studies (e.g. Basic 3–6
    // this First Term), a pasted "Social Studies" column goes there.
    if (/^social( studies)?$/.test(n) && classSubjects.some(s => s.id === 'scs')) return 'scs';
    // Same name, or each pasted word starts the subject's word ("Quant." → "Quantitative")
    const pw = n.split(' ').map(w => w.replace(/s$/, ''));
    for (const s of classSubjects) {
      const sw = norm(s.name).split(' ').map(w => w.replace(/s$/, ''));
      if (sw.length === pw.length && pw.every((w, i) => sw[i].startsWith(w))) return s.id;
    }
    return ALIASES[n] || null;
  }

  function parse(text) {
    const pupils = [];
    let cur = null;
    for (const raw of String(text).split(/\r?\n/)) {
      const line = raw.replace(/ /g, ' ').trim();
      if (!line) continue;
      const head = line.match(/^(\d{1,3})\s*[.)]\s*([A-Za-z][A-Za-z .,'-]+)$/);
      if (head) { cur = { no: head[1], name: head[2].trim(), rows: [], skipped: [] }; pupils.push(cur); continue; }
      if (!cur) continue;
      const m = line.match(/^([A-Za-z][A-Za-z .&'/-]*?)[\s\t]+((?:\d+(?:\.\d+)?[\s\t]+){4}\d+(?:\.\d+)?)(?:[\s\t]+(\d+(?:\.\d+)?))?$/);
      if (m) {
        const nums = m[2].trim().split(/[\s\t]+/).map(Number);
        cur.rows.push({ subject: m[1].trim(), test: nums[0], midterm: nums[1], project: nums[2], assessment: nums[3], exam: nums[4], total: m[3] != null ? Number(m[3]) : null });
      } else if (/^(subject|total|\(|average|position)/i.test(line) || /^\(\d+\)$/.test(line)) {
        /* header / summary line */
      } else if (/\d/.test(line) && /[A-Za-z]/.test(line)) {
        cur.skipped.push(line);
      }
    }
    return pupils;
  }

  function matchPupil(name, roster) {
    const words = norm(name).split(' ').filter(Boolean);
    let best = null, bestScore = 0, tie = false;
    for (const s of roster) {
      const rw = norm(s.full_name).split(' ');
      let score = 0;
      words.forEach(w => {
        if (w.length >= 2 && rw.includes(w)) score += 2;
        else if (w.length === 1 && rw.some(r => r.startsWith(w))) score += 0.5;
      });
      if (score > bestScore) { best = s; bestScore = score; tie = false; } else if (score === bestScore && score > 0) tie = true;
    }
    return bestScore >= 2 && !tie ? best : null;
  }

  btn.addEventListener('click', async () => {
    const arms = armsOf(classSelect.value);
    const term = termSelect.value;
    const termText = termSelect.options[termSelect.selectedIndex]?.text || term;
    const classSubjects = window.getSubjectsForClass(arms[0], term);
    let roster = [];
    try { roster = (await window.RCA_API.getStudents()).filter(s => arms.includes(s.class_name) && !['left', 'graduated', 'withdrawn'].includes(s.status)); } catch (e) { alert('Could not load pupils: ' + e.message); return; }

    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.55);z-index:3000;display:flex;align-items:center;justify-content:center;padding:10px';
    ov.innerHTML = `<div style="background:#fff;border-radius:12px;width:100%;max-width:900px;max-height:94vh;display:flex;flex-direction:column;box-shadow:0 20px 50px rgba(0,0,0,.3)">
      <div style="padding:14px 18px;border-bottom:1px solid #e5e7eb;display:flex;justify-content:space-between;gap:10px;align-items:flex-start">
        <div><h3 style="margin:0;font-size:1.05rem">📋 Paste broadsheet — ${esc(arms.join(' + '))}, ${esc(termText)}</h3>
        <p style="margin:4px 0 0;font-size:.8rem;color:#64748b">Copy the whole broadsheet from Word or Excel and paste it below. Each pupil starts with a number and name (e.g. <b>1. OCHIK AKACHUKWU</b>), then one line per subject with: <b>Kick-off, Mid-term, Project, Assessment, Exam</b> (and Total).</p></div>
        <button type="button" data-x style="border:0;background:none;font-size:1.4rem;cursor:pointer">×</button></div>
      <div style="padding:12px 18px;overflow:auto;flex:1">
        <textarea id="bsText" rows="10" style="width:100%;font-family:monospace;font-size:.8rem;border:1px solid #cbd5e1;border-radius:8px;padding:8px" placeholder="1. OCHIK AKACHUKWU&#10;English Studies	8	7	8	7	40	70&#10;Mathematics	7	7	7	6	47	74&#10;...&#10;2. AGUEMEKA SOVEREIGNTY C.&#10;..."></textarea>
        <div style="margin:8px 0"><button type="button" class="btn btn-primary btn-sm" id="bsCheck">Check</button></div>
        <div id="bsPreview"></div>
      </div>
      <div style="padding:12px 18px;border-top:1px solid #e5e7eb;display:flex;gap:10px;justify-content:flex-end;align-items:center;flex-wrap:wrap">
        <span id="bsStatus" style="font-size:.85rem;color:#475569;margin-right:auto"></span>
        <button type="button" class="btn btn-outline" data-x>Cancel</button>
        <button type="button" class="btn btn-primary" id="bsSave" disabled>Save all</button></div></div>`;
    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.querySelectorAll('[data-x]').forEach(b => b.addEventListener('click', close));
    const $ = id => ov.querySelector('#' + id);
    let plan = [];

    $('bsCheck').addEventListener('click', () => {
      const pupils = parse($('bsText').value);
      if (!pupils.length) { $('bsPreview').innerHTML = '<p style="color:#b91c1c">No pupils found. Each pupil must start with a number and the name, e.g. "1. OCHIK AKACHUKWU".</p>'; $('bsSave').disabled = true; return; }
      const opts = sel => '<option value="">— choose pupil —</option>' + roster.slice().sort((a, b) => a.full_name.localeCompare(b.full_name))
        .map(s => `<option value="${esc(s.admission_no)}" ${sel && sel.admission_no === s.admission_no ? 'selected' : ''}>${esc(s.full_name)} (${esc(s.admission_no)})</option>`).join('');
      plan = pupils.map(p => {
        const rows = p.rows.map(r => {
          const code = subjectFor(r.subject, classSubjects);
          const problems = [];
          if (!code) problems.push('subject not recognised');
          else if (!classSubjects.some(s => s.id === code)) problems.push('not a subject of this class');
          ['test', 'midterm', 'project', 'assessment'].forEach(k => { if (r[k] > 10) problems.push(`${k} over 10`); });
          if (r.exam > 60) problems.push('exam over 60');
          const sum = r.test + r.midterm + r.project + r.assessment + r.exam;
          const warn = r.total != null && Math.abs(sum - r.total) > 0.5 ? `paper total ${r.total}, adds up to ${sum}` : '';
          return { ...r, code, problems, warn, sum };
        });
        return { ...p, rows, pupil: matchPupil(p.name, roster) };
      });
      // the same pupil twice?
      const seen = {};
      plan.forEach(p => { if (p.pupil) seen[p.pupil.admission_no] = (seen[p.pupil.admission_no] || 0) + 1; });

      $('bsPreview').innerHTML = `<table style="width:100%;border-collapse:collapse;font-size:.82rem">
        <thead><tr style="background:#f1f5f9;text-align:left"><th style="padding:6px">#</th><th style="padding:6px">Name on paper</th><th style="padding:6px">Pupil in the system</th><th style="padding:6px">Subjects</th><th style="padding:6px">Check</th></tr></thead>
        <tbody>${plan.map((p, i) => {
          const good = p.rows.filter(r => !r.problems.length).length;
          const issues = [...p.rows.filter(r => r.problems.length).map(r => `<b>${esc(r.subject)}</b>: ${r.problems.join(', ')} (skipped)`),
            ...p.rows.filter(r => r.warn).map(r => `${esc(r.subject)}: ${esc(r.warn)}`),
            ...p.skipped.map(l => `Line not understood: ${esc(l)}`)];
          return `<tr style="border-bottom:1px solid #e5e7eb;vertical-align:top">
            <td style="padding:6px">${esc(p.no)}</td><td style="padding:6px">${esc(p.name)}</td>
            <td style="padding:6px"><select data-i="${i}" class="bsPupil" style="max-width:260px;padding:4px;border-radius:6px;border:1px solid ${p.pupil ? '#cbd5e1' : '#ef4444'}">${opts(p.pupil)}</select></td>
            <td style="padding:6px">${good} of ${p.rows.length}</td>
            <td style="padding:6px;color:${issues.length ? '#b45309' : '#15803d'}">${issues.length ? issues.join('<br>') : '✓ OK'}</td></tr>`;
        }).join('')}</tbody></table>`;
      ov.querySelectorAll('.bsPupil').forEach(sel => sel.addEventListener('change', () => {
        plan[sel.dataset.i].pupil = roster.find(s => s.admission_no === sel.value) || null;
        sel.style.borderColor = sel.value ? '#cbd5e1' : '#ef4444';
        refresh();
      }));
      function refresh() {
        const ids = plan.filter(p => p.pupil).map(p => p.pupil.admission_no);
        const dup = ids.length !== new Set(ids).size;
        const unmatched = plan.filter(p => !p.pupil).length;
        const n = plan.filter(p => p.pupil).reduce((t, p) => t + p.rows.filter(r => !r.problems.length).length, 0);
        $('bsStatus').innerHTML = dup ? '<span style="color:#b91c1c">The same pupil is chosen twice — please fix.</span>'
          : `${plan.length} pupils found${unmatched ? `, <b style="color:#b91c1c">${unmatched} not matched</b> (choose them or they will be skipped)` : ''} · ${n} scores ready to save.`;
        $('bsSave').disabled = dup || !n;
      }
      window._bsRefresh = refresh;
      refresh();
    });

    $('bsSave').addEventListener('click', async () => {
      const jobs = [];
      plan.filter(p => p.pupil).forEach(p => p.rows.filter(r => !r.problems.length).forEach(r => jobs.push({ p, r })));
      if (!confirm(`Save ${jobs.length} scores for ${plan.filter(p => p.pupil).length} pupils (${termText})?\n\nExisting scores for these subjects will be replaced.`)) return;
      $('bsSave').disabled = true; $('bsCheck').disabled = true;
      // Saved in a few big batches (one request per ~45 scores), not one by one.
      let done = 0; const failed = [];
      const nameOf = (adm, code) => { const j = jobs.find(x => x.p.pupil.admission_no === adm && x.r.code === code); return j ? `${j.p.pupil.full_name} — ${j.r.subject}` : `${adm} — ${code}`; };
      $('bsStatus').textContent = `Saving… 0 of ${jobs.length}`;
      for (let i = 0; i < jobs.length; i += 45) {
        const chunk = jobs.slice(i, i + 45);
        try {
          const out = await window.RCA_API.call('/scores/bulk', { method: 'POST', body: { term, items: chunk.map(({ p, r }) => ({
            admission_no: p.pupil.admission_no, subject_code: r.code,
            test: r.test, assessment: r.assessment, project: r.project, midterm: r.midterm, exam: r.exam })) } });
          (out.failed || []).forEach(f => failed.push(`${nameOf(f.admission_no, f.subject_code)}: ${f.error}`));
        } catch (e) {
          chunk.forEach(({ p, r }) => failed.push(`${p.pupil.full_name} — ${r.subject}: ${e.message}`));
        }
        done += chunk.length; $('bsStatus').textContent = `Saving… ${done} of ${jobs.length}`;
      }
      $('bsSave').disabled = false;   // pressing again simply saves the same scores again
      $('bsStatus').innerHTML = failed.length
        ? `<span style="color:#b91c1c">Saved ${jobs.length - failed.length} of ${jobs.length}. Not saved:</span><br>${failed.slice(0, 15).map(esc).join('<br>')}`
        : `<span style="color:#15803d">✓ All ${jobs.length} scores saved.</span>`;
      $('bsCheck').disabled = false;
      classSelect.dispatchEvent(new Event('change'));   // show the saved scores on the page
    });
  });
})();
