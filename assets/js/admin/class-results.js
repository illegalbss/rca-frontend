/* ============================================
   CLASS RESULTS — class-results.js
   Royal Crystal Academy
   ============================================
   VIEW ONLY. Form teachers pick ONE subject at a time and see exactly how
   each pupil's CA was made up — Test + Assessment + Project + Mid-term =
   CA (40), then Exam (60) and Total (100) — as the subject teacher entered
   it, to copy onto the manual report cards. "Summary" shows each pupil's
   Total, Average and Position over all subjects.

   Who can open it (enforced by the server, GET /students/broadsheet):
     - a form teacher: their own form class only
     - ICT Admin, Head Teacher, Proprietor: any class
   Subject teachers never see results. Nothing on this page can change a
   score — scores are only changed on Score Entry by the teacher who
   records that subject (or the form teacher when the school has switched
   "Who records scores" to Form teachers).
*/
document.addEventListener('DOMContentLoaded', async () => {
  const user = window.CURRENT_USER;
  const roles = user ? (user.roles || [user.primary_role || user.role]) : [];
  const FULL = roles.some(r => ['ict_admin', 'head_teacher', 'proprietor'].includes(r));
  const formClass = roles.includes('class_teacher') ? ((user.linked_classes || [])[0] || '') : '';

  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const TERM_LABELS = { term1: 'First Term', term2: 'Second Term', term3: 'Third Term' };
  const num = v => (v === null || v === undefined || v === '') ? null : Number(v);
  const fmt = v => (v === null || v === undefined || isNaN(v) ? '' : (Math.round(v * 10) / 10).toString());
  const ord = k => k + (k % 10 === 1 && k % 100 !== 11 ? 'st' : k % 10 === 2 && k % 100 !== 12 ? 'nd' : k % 10 === 3 && k % 100 !== 13 ? 'rd' : 'th');
  const levelOf = window.classLevel || (c => c);
  const SUMMARY = '__summary';

  if (!FULL && !formClass) {
    $('crSheet').innerHTML = '<p class="cr-muted">Class Results is only for form teachers (your own class) and the school administration.</p>';
    return;
  }

  /* ---- Class picker: admins choose any class; a form teacher sees their
     own class (both arms if their form class is a whole level, e.g. Basic 3). ---- */
  const allClasses = window.SCHOOL_CLASSES || [];
  let classes;
  if (FULL) classes = allClasses;
  else {
    const arms = allClasses.filter(c => c !== formClass && levelOf(c) === formClass);
    classes = arms.length ? arms : [formClass];
  }
  $('crClass').innerHTML = classes.map(c => `<option>${esc(c)}</option>`).join('');
  if (classes.length > 1) $('crClassGroup').style.display = '';

  /* ---- Session (this year and the two before) and term ---- */
  let current = window.RCA_CONFIG?.SESSION || '';
  try { const s = await window.RCA_API.call('/settings/session'); if (s && s.current) current = s.current; } catch (e) { /* keep guess */ }
  const y = parseInt(current, 10) || new Date().getFullYear();
  $('crSession').innerHTML = [0, 1, 2].map(i => `<option>${y - i}/${y - i + 1}</option>`).join('');
  $('crTerm').value = window.RCA_CONFIG?.CURRENT_TERM || 'term1';
  // Opened from Approvals: ?class=…&term=…
  { const qs = new URLSearchParams(location.search);
    if (qs.get('class') && classes.includes(qs.get('class'))) $('crClass').value = qs.get('class');
    if (['term1', 'term2', 'term3'].includes(qs.get('term'))) $('crTerm').value = qs.get('term'); }

  let view = null;      // loaded class data
  let subjectId = null; // the subject being shown (or SUMMARY)

  async function load() {
    const className = $('crClass').value, session = $('crSession').value, term = $('crTerm').value;
    $('crSheet').innerHTML = '<p class="cr-muted">Loading…</p>';
    $('crMissing').innerHTML = '';
    $('crPrintSheet').disabled = true;
    $('crSubject').disabled = true;
    let d;
    try {
      d = await window.RCA_API.call(`/students/broadsheet?class_name=${encodeURIComponent(className)}&term=${term}&session=${encodeURIComponent(session)}`);
    } catch (e) {
      $('crSheet').innerHTML = `<p class="cr-error">${esc(e.message)}</p>`;
      return;
    }
    view = build(d);
    // Subject picker: this class's subjects for this term (+ any older ones with scores), then Summary.
    const prev = subjectId;
    $('crSubject').innerHTML = view.subjects.map(s => {
      const missing = view.pupils.filter(p => !p.sc[s.id]).length;
      return `<option value="${esc(s.id)}">${esc(s.name)}${missing && !s.extra ? ` — ${missing === view.pupils.length ? 'not started' : missing + ' missing'}` : ''}</option>`;
    }).join('') + `<option value="${SUMMARY}">★ Summary — Total, Average, Position</option>`;
    $('crSubject').value = view.subjects.some(s => s.id === prev) || prev === SUMMARY ? prev : (view.subjects[0] ? view.subjects[0].id : SUMMARY);
    $('crSubject').disabled = false;
    subjectId = $('crSubject').value;
    render();
  }

  /* ---- Turn the server data into rows ---- */
  function build(d) {
    const expected = (window.getSubjectsForClass ? window.getSubjectsForClass(d.class_name, d.term, d.session) : []) || [];
    const byPupil = {};
    d.scores.forEach(s => { (byPupil[s.admission_no] = byPupil[s.admission_no] || {})[s.subject_id] = s; });
    const extra = [];
    d.scores.forEach(s => {
      if (!expected.some(e => e.id === s.subject_id) && !extra.some(e => e.id === s.subject_id))
        extra.push({ id: s.subject_id, name: s.subject_name || s.subject_id, extra: true });
    });
    const subjects = [...expected.map(e => {
      const named = d.scores.find(s => s.subject_id === e.id && s.subject_name);
      return { id: e.id, name: named ? named.subject_name : e.name };
    }), ...extra];
    const pupils = d.pupils.map(p => {
      const sc = byPupil[p.admission_no] || {};
      const finals = Object.values(sc).map(s => num(s.final_score)).filter(v => v !== null);
      const total = finals.reduce((a, b) => a + b, 0);
      return { ...p, sc, count: finals.length, total, average: finals.length ? total / finals.length : null };
    });
    const ranked = pupils.filter(p => p.average !== null);
    pupils.forEach(p => { p.position = p.average === null ? null : 1 + ranked.filter(o => o.average > p.average).length; });
    const teachersFor = id => d.teachers.filter(t => t.codes.includes(id) || (t.codes.includes('*') && !(t.except || []).includes(id))).map(t => t.name);
    return { ...d, subjects, pupils, ranked: ranked.length, teachersFor };
  }

  const subjectOf = id => view.subjects.find(s => s.id === id);

  /* ---- One subject: how each pupil's CA was made up ---- */
  function subjectTable(v, s) {
    const rows = v.pupils.map((p, i) => {
      const sc = p.sc[s.id];
      if (!sc) return `<tr class="cr-row-miss"><td class="cr-sn">${i + 1}</td><td class="cr-name">${pupilCell(p)}</td><td colspan="5" class="cr-miss">Not entered yet</td></tr>`;
      const caShown = num(sc.ca_total);
      return `<tr>
        <td class="cr-sn">${i + 1}</td><td class="cr-name">${pupilCell(p)}</td>
        <td class="cr-ca">${fmt(caShown)}</td><td>${fmt(num(sc.exam))}</td>
        <td class="cr-tot">${fmt(num(sc.final_score))}</td>
        <td>${esc(sc.grade || '')}</td>
        <td class="cr-by">${esc(sc.entered_by_name || '')}</td>
      </tr>`;
    }).join('');
    return `
      <table class="cr-table cr-subject-table" id="crTable">
        <thead><tr>
          <th class="cr-sn">S/N</th><th class="cr-name">Pupil</th>
          <th class="cr-ca">CA<small>40</small></th><th>Exam<small>60</small></th><th class="cr-tot">Total<small>100</small></th><th>Grade</th><th>Entered by</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="cr-key">CA out of 40 + Exam out of 60 = Total out of 100.</p>`;
  }

  /* ---- Summary: each pupil's Total, Average and Position ---- */
  let summaryTop = '';
  function summaryTable(v) {
    const n = v.subjects.filter(s => !s.extra).length;
    const rows = v.pupils.map((p, i) => `<tr>
        <td class="cr-sn">${i + 1}</td><td class="cr-name">${pupilCell(p)}</td>
        <td>${p.count} of ${n}${p.count < n ? ' <span class="cr-warn-dot" title="Some subjects not entered yet">●</span>' : ''}</td>
        <td class="cr-tot">${p.count ? fmt(p.total) : '—'}</td>
        <td>${p.average === null ? '—' : `<span class="ct-avg">${p.average.toFixed(1)}<span class="ct-bar"><i style="width:${Math.max(0, Math.min(100, p.average)).toFixed(0)}%"></i></span></span>`}</td>
        <td class="cr-tot">${p.position ? `<span class="ct-pos${p.position <= 3 ? ' m' + p.position : ''}">${ord(p.position)}</span>` : '—'}</td>
      </tr>`).join('');
    const ranked = v.pupils.filter(p => p.position).sort((a, b) => a.position - b.position);
    const top = ranked.length ? `<div class="ct-top">${ranked.slice(0, 3).map(p => `<div class="ct-pod p${p.position}"><div class="ct-medal m${Math.min(p.position, 3)}">${ord(p.position)}</div><div class="ct-pname">${esc(p.full_name)}</div><div class="ct-pavg">${p.average.toFixed(1)}<small>average</small></div></div>`).join('')}</div>
      <div class="ct-stats"><div class="ct-stat"><b>${(ranked.reduce((a, p) => a + p.average, 0) / ranked.length).toFixed(1)}</b><span>Class average</span></div><div class="ct-stat"><b>${ranked[0].average.toFixed(1)}</b><span>Highest</span></div><div class="ct-stat"><b>${ranked.length} / ${v.pupils.length}</b><span>Pupils ranked</span></div></div>` : '';
    summaryTop = top;
    return `
      <table class="cr-table cr-summary-table" id="crTable">
        <thead><tr><th class="cr-sn">S/N</th><th class="cr-name">Pupil</th><th>Subjects entered</th><th class="cr-tot">Total</th><th>Average</th><th class="cr-tot">Position</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="cr-key">Total = all subject totals added up · Average = Total ÷ subjects entered · Position ranks the class by average (equal averages share a position). <span class="cr-warn-dot">●</span> = some subjects not entered yet, so the total may still change.</p>`;
  }

  const pupilCell = p => `<button type="button" class="cr-pupil" data-adm="${esc(p.admission_no)}">${esc(p.full_name)}</button><small>${esc(p.admission_no)}</small>`;

  function render() {
    const v = view;
    $('crTitle').textContent = `${v.class_name} — ${TERM_LABELS[v.term]} ${v.session}${v.form_teacher ? ' · Form teacher: ' + v.form_teacher : ''}`;
    if (!v.pupils.length) { $('crSheet').innerHTML = '<p class="cr-muted">No pupils in this class.</p>'; return; }

    if (subjectId === SUMMARY) {
      const incomplete = v.subjects.filter(s => !s.extra && v.pupils.some(p => !p.sc[s.id]));
      $('crMissing').innerHTML = incomplete.length
        ? `<div class="cr-banner cr-warn">Not finished yet: ${incomplete.map(s => `<strong>${esc(s.name)}</strong>`).join(', ')}. Totals and positions will change when these are entered.</div>`
        : `<div class="cr-banner cr-ok">✓ Every subject is entered for every pupil.</div>`;
      $('crSheet').innerHTML = summaryTable(v);
      $('crMissing').insertAdjacentHTML('beforeend', summaryTop);
    } else {
      const s = subjectOf(subjectId);
      const missing = v.pupils.filter(p => !p.sc[s.id]).length;
      const who = v.teachersFor(s.id);
      $('crMissing').innerHTML = `<div class="cr-banner ${missing ? 'cr-warn' : 'cr-ok'}">
          <strong>${esc(s.name)}</strong> · Teacher: ${who.length ? esc(who.join(', ')) : '<em>none assigned (set one in User Management)</em>'} ·
          ${missing ? `${missing} of ${v.pupils.length} pupil${v.pupils.length !== 1 ? 's' : ''} not entered yet` : '✓ entered for every pupil'}</div>`;
      $('crSheet').innerHTML = subjectTable(v, s);
    }
    $('crSheet').querySelectorAll('.cr-pupil').forEach(b => b.addEventListener('click', () => showPupil(b.dataset.adm)));
    $('crPrintSheet').disabled = false;
  }

  /* ---- One pupil: every subject with its CA breakdown, like a report card ---- */
  function pupilHtml(v, p) {
    const rows = v.subjects.map(s => {
      const sc = p.sc[s.id];
      if (!sc) return `<tr><td class="l">${esc(s.name)}</td><td colspan="4" class="miss">Not entered yet</td></tr>`;
      return `<tr><td class="l">${esc(s.name)}</td>
        <td><b>${fmt(num(sc.ca_total))}</b></td><td>${fmt(num(sc.exam))}</td><td><b>${fmt(num(sc.final_score))}</b></td><td>${esc(sc.grade || '')}</td></tr>`;
    }).join('');
    return `
      <div class="ps-head"><div><div class="ps-name">${esc(p.full_name)}</div><div class="ps-meta">${esc(p.admission_no)} · ${esc(v.class_name)} · ${TERM_LABELS[v.term]} ${esc(v.session)}</div></div></div>
      <table class="ps-table"><thead><tr><th class="l">Subject</th><th>CA (40)</th><th>Exam (60)</th><th>Total (100)</th><th>Grade</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="ps-sum">
        <span>Subjects: <b>${p.count}</b></span><span>Total: <b>${p.count ? fmt(p.total) : '—'}</b></span>
        <span>Average: <b>${p.average === null ? '—' : p.average.toFixed(1)}</b></span>
        <span>Position: <b>${p.position ? ord(p.position) + ' of ' + v.ranked : '—'}</b></span>
      </div>`;
  }
  const PS_CSS = `
    .ps-head{display:flex;justify-content:space-between;margin-bottom:10px}.ps-name{font-size:18px;font-weight:700;color:#6B0F1A}.ps-meta{font-size:12px;color:#6b7280}
    .ps-table{width:100%;border-collapse:collapse;font-size:12px}.ps-table th,.ps-table td{border:1px solid #d1d5db;padding:5px 6px;text-align:center}
    .ps-table th{background:#6B0F1A;color:#fff;font-size:10px;text-transform:uppercase}.ps-table .l{text-align:left}.ps-table .miss{color:#b91c1c;font-style:italic}
    .ps-table tbody tr:nth-child(even) td{background:#f9fafb}.ps-sum{display:flex;gap:10px;flex-wrap:wrap;margin-top:10px;font-size:13px}.ps-sum span{background:#f3f4f6;border-radius:8px;padding:6px 10px}`;

  function showPupil(adm) {
    const p = view.pupils.find(x => x.admission_no === adm);
    if (!p) return;
    const m = document.createElement('div');
    m.className = 'cr-modal';
    m.innerHTML = `<div class="cr-modal-box"><style>${PS_CSS}</style><div style="overflow-x:auto">${pupilHtml(view, p)}</div>
      <div class="cr-modal-actions"><button class="btn btn-outline" id="psClose">Close</button><button class="btn btn-primary" id="psPrint">🖨 Print / PDF</button></div></div>`;
    document.body.appendChild(m);
    m.addEventListener('click', e => { if (e.target === m) m.remove(); });
    m.querySelector('#psClose').onclick = () => m.remove();
    m.querySelector('#psPrint').onclick = () => printDoc(`${p.full_name} — ${TERM_LABELS[view.term]}`, `<style>${PS_CSS}</style>${pupilHtml(view, p)}`);
  }

  /* ---- Printing: the subject (or summary) on screen, A4 portrait ---- */
  function printDoc(title, body) {
    const w = window.RCA_PWA?.openDocWindow ? window.RCA_PWA.openDocWindow() : window.open('', '_blank');
    if (!w) { alert('Please allow pop-ups for this site to print.'); return; }
    const printed = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    w.document.open();
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
      <style>@page{size:A4 portrait;margin:10mm}*{-webkit-print-color-adjust:exact;print-color-adjust:exact;box-sizing:border-box}
      body{font-family:Arial,sans-serif;color:#111827;margin:10px}.top{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #c9960c;padding-bottom:6px;margin-bottom:10px}
      .school{font-family:Georgia,serif;font-weight:700;color:#6B0F1A;font-size:16px;text-transform:uppercase}.small{font-size:10px;color:#6b7280}
      .bar{margin-bottom:8px}@media print{.bar{display:none}}</style></head><body>
      <div class="bar"><button onclick="window.print()">🖨 Print / Save as PDF</button> <button onclick="window.close()">Close</button></div>
      <div class="top"><div><div class="school">Royal Crystal Academy</div><div class="small">Scores as entered by the subject teachers · view-only copy</div></div><div class="small">Printed ${printed}</div></div>
      <div id="fit">${body}</div>
      <script>window.addEventListener('load', function () {
        var el = document.getElementById('fit'), t = el.querySelector('table');
        if (t && t.scrollWidth > 720) el.style.zoom = String(720 / t.scrollWidth);
        setTimeout(function () { window.print(); }, 300);
      });<\/script></body></html>`);
    w.document.close();
  }

  $('crPrintSheet').addEventListener('click', () => {
    if (!view) return;
    const t = document.getElementById('crTable');
    const label = subjectId === SUMMARY ? 'Summary — Total, Average, Position' : subjectOf(subjectId).name;
    const css = `
      table{border-collapse:collapse;font-size:11px;width:100%}th,td{border:1px solid #9ca3af;padding:4px 5px;text-align:center}
      th{background:#6B0F1A;color:#fff;font-size:10px}th small{display:block;font-weight:400;opacity:.85}td.cr-name{text-align:left}td.cr-name small{display:block;color:#6b7280;font-size:9px}
      .cr-pupil{border:0;background:none;padding:0;font:inherit;font-weight:700;color:#111827}.cr-tot,.cr-ca{font-weight:700}.cr-miss{color:#b91c1c;background:#fef2f2;font-style:italic}
      .cr-by{font-size:9px;color:#6b7280}tbody tr:nth-child(even) td{background:#f9fafb}.cr-key{font-size:9px;color:#6b7280;margin-top:5px}.cr-warn-dot{color:#d97706}`;
    const head = `<div style="font-size:14px;font-weight:700;margin-bottom:2px">${esc(view.class_name)} — ${TERM_LABELS[view.term]} ${esc(view.session)}</div>
      <div style="font-size:13px;margin-bottom:8px">${esc(label)}${view.form_teacher ? ' · Form teacher: ' + esc(view.form_teacher) : ''}</div>`;
    printDoc(`${view.class_name} — ${label}`, `<style>${css}</style>${head}${t.outerHTML}${document.querySelector('#crSheet .cr-key')?.outerHTML || ''}`);
  });

  ['crClass', 'crSession', 'crTerm'].forEach(id => $(id).addEventListener('change', load));
  $('crSubject').addEventListener('change', () => { subjectId = $('crSubject').value; render(); });
  load();
});
