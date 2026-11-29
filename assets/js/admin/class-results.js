/* ============================================
   CLASS RESULTS — class-results.js
   Royal Crystal Academy
   ============================================
   VIEW ONLY. A broadsheet of every subject's scores for one class and
   term, exactly as the subject teachers entered them (CA, exam, total),
   so form teachers can copy them onto the manual report cards.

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
  const fmt = v => (v === null ? '' : (Math.round(v * 10) / 10).toString());
  const ord = k => k + (k % 10 === 1 && k % 100 !== 11 ? 'st' : k % 10 === 2 && k % 100 !== 12 ? 'nd' : k % 10 === 3 && k % 100 !== 13 ? 'rd' : 'th');
  const levelOf = window.classLevel || (c => c);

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
  const sessions = [0, 1, 2].map(i => `${y - i}/${y - i + 1}`);
  $('crSession').innerHTML = sessions.map(s => `<option>${s}</option>`).join('');
  $('crTerm').value = window.RCA_CONFIG?.CURRENT_TERM || 'term1';

  let view = null; // last loaded broadsheet, ready for printing

  async function load() {
    const className = $('crClass').value, session = $('crSession').value, term = $('crTerm').value;
    $('crSheet').innerHTML = '<p class="cr-muted">Loading…</p>';
    $('crMissing').innerHTML = ''; $('crStatus').innerHTML = '';
    $('crPrintSheet').disabled = true;
    let d;
    try {
      d = await window.RCA_API.call(`/students/broadsheet?class_name=${encodeURIComponent(className)}&term=${term}&session=${encodeURIComponent(session)}`);
    } catch (e) {
      $('crSheet').innerHTML = `<p class="cr-error">${esc(e.message)}</p>`;
      return;
    }
    view = build(d);
    render(view);
  }

  /* ---- Turn the server data into rows and columns ---- */
  function build(d) {
    const expected = (window.getSubjectsForClass ? window.getSubjectsForClass(d.class_name, d.term, d.session) : []) || [];
    const byPupil = {};
    d.scores.forEach(s => { (byPupil[s.admission_no] = byPupil[s.admission_no] || {})[s.subject_id] = s; });
    // Subjects with scores that aren't on today's list (older records) still show, at the end.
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
    pupils.forEach(p => { p.position = p.average === null ? null : 1 + pupils.filter(o => o.average !== null && o.average > p.average).length; });

    const missing = subjects.filter(s => !s.extra).map(s => {
      const without = pupils.filter(p => !p.sc[s.id]);
      const who = d.teachers.filter(t => t.codes.includes('*') || t.codes.includes(s.id)).map(t => t.name);
      return { ...s, missing: without.length, who };
    }).filter(s => s.missing > 0);

    return { ...d, subjects, pupils, missing };
  }

  function render(v) {
    $('crTitle').textContent = `${v.class_name} — ${TERM_LABELS[v.term]} ${v.session}${v.form_teacher ? ' · Form teacher: ' + v.form_teacher : ''}`;
    if (!v.pupils.length) { $('crSheet').innerHTML = '<p class="cr-muted">No pupils in this class.</p>'; return; }

    // Who still has to enter
    const anyScores = v.pupils.some(p => p.count);
    $('crMissing').innerHTML = !v.missing.length
      ? `<div class="cr-banner cr-ok">✓ Every subject has a score for every pupil.</div>`
      : (() => {
          // One line per teacher: which of their subjects still have missing scores.
          const groups = {};
          v.missing.forEach(m => { const k = m.who.length ? m.who.join(', ') : ''; (groups[k] = groups[k] || []).push(m); });
          return `<div class="cr-banner cr-warn"><strong>Still to be entered${anyScores ? '' : ' (no scores yet this term)'} — ${v.pupils.length} pupil${v.pupils.length !== 1 ? 's' : ''} in class:</strong>
            <ul>${Object.entries(groups).map(([who, subs]) => `<li><span class="cr-who"><strong>${who ? esc(who) : 'No teacher assigned (set one in User Management)'}</strong></span>:
              ${subs.map(m => `${esc(m.name)} <span class="cr-count">(${m.missing} missing)</span>`).join(', ')}</li>`).join('')}</ul></div>`;
        })();

    const head1 = v.subjects.map(s => `<th colspan="3" class="cr-subj${s.extra ? ' cr-extra' : ''}" title="${esc(s.name)}">${esc(s.name)}</th>`).join('');
    const head2 = v.subjects.map(() => '<th>CA</th><th>Ex</th><th class="cr-tot">Tot</th>').join('');
    const rows = v.pupils.map((p, i) => `<tr>
        <td class="cr-sn">${i + 1}</td>
        <td class="cr-name"><button type="button" class="cr-pupil" data-adm="${esc(p.admission_no)}">${esc(p.full_name)}</button><small>${esc(p.admission_no)}</small></td>
        ${v.subjects.map(s => {
          const sc = p.sc[s.id];
          if (!sc) return '<td class="cr-miss" colspan="3" title="Not entered yet">—</td>';
          const by = sc.entered_by_name ? `Entered by ${sc.entered_by_name}` : '';
          return `<td title="${esc(by)}">${fmt(num(sc.ca_total))}</td><td title="${esc(by)}">${fmt(num(sc.exam))}</td><td class="cr-tot" title="${esc(by)}">${fmt(num(sc.final_score))}</td>`;
        }).join('')}
        <td class="cr-sum">${p.count ? fmt(p.total) : '—'}</td>
        <td class="cr-sum">${p.average === null ? '—' : p.average.toFixed(1)}</td>
        <td class="cr-sum">${p.position ? ord(p.position) : '—'}</td>
      </tr>`).join('');
    $('crSheet').innerHTML = `
      <table class="cr-table" id="crTable">
        <thead>
          <tr><th rowspan="2" class="cr-sn">S/N</th><th rowspan="2" class="cr-name">Pupil</th>${head1}
              <th rowspan="2" class="cr-sum">Total</th><th rowspan="2" class="cr-sum">Average</th><th rowspan="2" class="cr-sum">Position</th></tr>
          <tr>${head2}</tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="cr-key">CA = continuous assessment (out of 40) · Ex = exam (out of 60) · Tot = total (out of 100) · <span class="cr-miss-key">—</span> = not entered yet. Hover a score to see who entered it.</p>`;
    $('crSheet').querySelectorAll('.cr-pupil').forEach(b => b.addEventListener('click', () => showPupil(b.dataset.adm)));
    $('crPrintSheet').disabled = false;
  }

  /* ---- One pupil: all subjects on one page, like a report card ---- */
  function pupilHtml(v, p) {
    const rows = v.subjects.map(s => {
      const sc = p.sc[s.id];
      if (!sc) return `<tr><td class="l">${esc(s.name)}</td><td colspan="4" class="miss">Not entered yet</td></tr>`;
      return `<tr><td class="l">${esc(s.name)}</td><td>${fmt(num(sc.ca_total))}</td><td>${fmt(num(sc.exam))}</td><td><b>${fmt(num(sc.final_score))}</b></td><td>${esc(sc.grade || (window.scoreToGrade ? window.scoreToGrade(num(sc.final_score)) : ''))}</td></tr>`;
    }).join('');
    return `
      <div class="ps-head"><div><div class="ps-name">${esc(p.full_name)}</div><div class="ps-meta">${esc(p.admission_no)} · ${esc(v.class_name)} · ${TERM_LABELS[v.term]} ${esc(v.session)}</div></div></div>
      <table class="ps-table"><thead><tr><th class="l">Subject</th><th>CA (40)</th><th>Exam (60)</th><th>Total (100)</th><th>Grade</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="ps-sum">
        <span>Subjects: <b>${p.count}</b></span><span>Total: <b>${p.count ? fmt(p.total) : '—'}</b></span>
        <span>Average: <b>${p.average === null ? '—' : p.average.toFixed(1)}</b></span>
        <span>Position: <b>${p.position ? ord(p.position) + ' of ' + v.pupils.filter(o => o.average !== null).length : '—'}</b></span>
      </div>`;
  }
  const PS_CSS = `
    .ps-head{display:flex;justify-content:space-between;margin-bottom:10px}.ps-name{font-size:18px;font-weight:700;color:#6B0F1A}.ps-meta{font-size:12px;color:#6b7280}
    .ps-table{width:100%;border-collapse:collapse;font-size:13px}.ps-table th,.ps-table td{border:1px solid #d1d5db;padding:6px 8px;text-align:center}
    .ps-table th{background:#6B0F1A;color:#fff;font-size:11px;text-transform:uppercase}.ps-table .l{text-align:left}.ps-table .miss{color:#b91c1c;font-style:italic}
    .ps-table tbody tr:nth-child(even) td{background:#f9fafb}.ps-sum{display:flex;gap:10px;flex-wrap:wrap;margin-top:10px;font-size:13px}.ps-sum span{background:#f3f4f6;border-radius:8px;padding:6px 10px}`;

  function showPupil(adm) {
    const p = view.pupils.find(x => x.admission_no === adm);
    if (!p) return;
    const m = document.createElement('div');
    m.className = 'cr-modal';
    m.innerHTML = `<div class="cr-modal-box"><style>${PS_CSS}</style>${pupilHtml(view, p)}
      <div class="cr-modal-actions"><button class="btn btn-outline" id="psClose">Close</button><button class="btn btn-primary" id="psPrint">🖨 Print / PDF</button></div></div>`;
    document.body.appendChild(m);
    m.addEventListener('click', e => { if (e.target === m) m.remove(); });
    m.querySelector('#psClose').onclick = () => m.remove();
    m.querySelector('#psPrint').onclick = () => printDoc(`${p.full_name} — ${TERM_LABELS[view.term]}`, `<style>${PS_CSS}</style>${pupilHtml(view, p)}`, 'portrait');
  }

  /* ---- Printing (opens a print-ready page; "Save as PDF" in the print box) ---- */
  function printDoc(title, body, orientation) {
    const w = window.RCA_PWA?.openDocWindow ? window.RCA_PWA.openDocWindow() : window.open('', '_blank');
    if (!w) { alert('Please allow pop-ups for this site to print.'); return; }
    const printed = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    w.document.open();
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
      <style>@page{size:A4 ${orientation};margin:8mm}*{-webkit-print-color-adjust:exact;print-color-adjust:exact;box-sizing:border-box}
      body{font-family:Arial,sans-serif;color:#111827;margin:10px}.top{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #c9960c;padding-bottom:6px;margin-bottom:8px}
      .school{font-family:Georgia,serif;font-weight:700;color:#6B0F1A;font-size:16px;text-transform:uppercase}.small{font-size:10px;color:#6b7280}
      .bar{margin-bottom:8px}@media print{.bar{display:none}}</style></head><body>
      <div class="bar"><button onclick="window.print()">🖨 Print / Save as PDF</button> <button onclick="window.close()">Close</button></div>
      <div class="top"><div><div class="school">Royal Crystal Academy</div><div class="small">Scores as entered by the subject teachers · view-only copy</div></div><div class="small">Printed ${printed}</div></div>
      <div id="fit">${body}</div>
      <script>
        // Shrink a wide broadsheet to the page width (screen and print).
        window.addEventListener('load', function () {
          var el = document.getElementById('fit'), t = el.querySelector('table');
          var avail = ${orientation === 'landscape' ? 1060 : 740};
          if (t && t.scrollWidth > avail) el.style.zoom = String(avail / t.scrollWidth);
          setTimeout(function () { window.print(); }, 300);
        });
      <\/script></body></html>`);
    w.document.close();
  }

  $('crPrintSheet').addEventListener('click', () => {
    if (!view) return;
    const t = document.getElementById('crTable');
    const css = `
      table{border-collapse:collapse;font-size:9px}th,td{border:1px solid #9ca3af;padding:2px 3px;text-align:center;white-space:nowrap}
      th{background:#6B0F1A;color:#fff;font-size:8px}th.cr-subj{white-space:normal;max-width:70px}td.cr-name{text-align:left}td.cr-name small{display:block;color:#6b7280;font-size:7px}
      .cr-pupil{border:0;background:none;padding:0;font:inherit;font-weight:700;color:#111827}.cr-tot{font-weight:700}.cr-miss{color:#b91c1c;background:#fef2f2}
      .cr-sum{font-weight:700;background:#eef3fb}tbody tr:nth-child(even) td{background:#f9fafb}.cr-key{font-size:8px;color:#6b7280;margin-top:4px}`;
    const head = `<div style="font-size:13px;font-weight:700;margin-bottom:6px">${esc(view.class_name)} — ${TERM_LABELS[view.term]} ${esc(view.session)}${view.form_teacher ? ' · Form teacher: ' + esc(view.form_teacher) : ''}</div>`;
    printDoc(`${view.class_name} broadsheet — ${TERM_LABELS[view.term]}`,
      `<style>${css}</style>${head}${t.outerHTML}<p class="cr-key">CA = out of 40 · Ex = exam out of 60 · Tot = out of 100 · — = not entered yet</p>`, 'landscape');
  });

  ['crClass', 'crSession', 'crTerm'].forEach(id => $(id).addEventListener('change', load));
  load();
});
