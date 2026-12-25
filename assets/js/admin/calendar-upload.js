/* School Calendar — "Upload many" (ICT Admin, Head Teacher, Proprietor).
   Pick an Excel / CSV file, or paste a list such as
     11/01/2027 – Second Term Begins
     08/04/2027 - 10/04/2027  Easter break
   Every row is shown to check (and change its type) before anything is
   saved. Saved with one call to POST /api/calendar/bulk; entries already
   on the calendar (same title and date) are skipped by the server too. */
(function () {
  'use strict';

  const TYPES = [
    ['academic', '📘 Academic'], ['exam', '📝 Exam / Test'], ['holiday', '🌴 School Holiday'],
    ['holiday_public', '🇳🇬 Public Holiday'], ['event', '🎉 School Event'],
    ['meeting', '👪 Meeting'], ['fee', '💰 Fee Deadline']
  ];
  const TYPE_KEYS = TYPES.map(t => t[0]);
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  // Same rule the server uses to find each term's first day.
  const TERM_RE = /first|1st|second|2nd|third|3rd/i;
  const BEGIN_RE = /begin|resum|start|re-?open|commence|first day/i;

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');

  function iso(y, m, d) {
    y = Number(y); m = Number(m); d = Number(d);
    if (y < 100) y += 2000;
    if (!(y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCMonth() !== m - 1) return null; // e.g. 31/02
    return `${y}-${pad(m)}-${pad(d)}`;
  }
  function monthNo(word) {
    const i = MONTHS.indexOf(String(word || '').slice(0, 3).toLowerCase());
    return i < 0 ? null : i + 1;
  }

  /* One date, written any common way. Nigerian order: day first. */
  function parseDate(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date && !isNaN(v)) return iso(v.getFullYear(), v.getMonth() + 1, v.getDate());
    if (typeof v === 'number' || /^\d{5}(\.\d+)?$/.test(String(v).trim())) {
      const n = Number(v); // Excel day number
      if (n > 36000 && n < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 864e5); return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); }
      return null;
    }
    let s = String(v).trim().replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+/i, '');
    let m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return iso(m[1], m[2], m[3]);
    if ((m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/))) return iso(m[3], m[2], m[1]);
    if ((m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]{3,})\.?,?\s+(\d{4})$/i)) && monthNo(m[2])) return iso(m[3], monthNo(m[2]), m[1]);
    if ((m = s.match(/^([a-z]{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/i)) && monthNo(m[1])) return iso(m[3], monthNo(m[1]), m[2]);
    return null;
  }

  /* Pieces of text that look like one date, for pasted lines. */
  const WD = '(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\\.?,?\\s+)?';
  const DATE_SRC = WD + '(?:\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}[\\/.\\-]\\d{1,2}[\\/.\\-]\\d{2,4}|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?[a-z]{3,}\\.?,?\\s+\\d{4}|[a-z]{3,}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4})';
  const SEP = '\\s*(?:-|–|—|to|till|until)\\s*';
  const LEAD = new RegExp('^\\s*(' + DATE_SRC + ')(?:' + SEP + '(' + DATE_SRC + '))?\\s*[-–—:,|]*\\s*(.+)$', 'i');
  const TAIL = new RegExp('^(.+?)\\s*[-–—:,|(]*\\s*(' + DATE_SRC + ')(?:' + SEP + '(' + DATE_SRC + '))?\\s*\\)?\\s*$', 'i');
  // "8th – 10th April 2027 Easter break" (one month and year for both days)
  const SHORT = /^\s*(\d{1,2})(?:st|nd|rd|th)?\s*(?:-|–|—|to)\s*(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,})\.?,?\s+(\d{4})\s*[-–—:,|]*\s*(.+)$/i;

  function guessType(title) {
    const t = String(title || '').toLowerCase();
    if (/christmas|boxing|new year|good friday|easter monday|independence|democracy|workers|labour day|eid|sallah|maulud|id-el|public holiday/.test(t)) return 'holiday_public';
    if (/holiday|break|vacation|closes|closing|mid-?term/.test(t)) return 'holiday';
    if (/exam|test|assessment/.test(t)) return 'exam';
    if (/meeting|pta|p\.t\.a/.test(t)) return 'meeting';
    if (/fee|payment|levy/.test(t)) return 'fee';
    if (/begin|resum|ends|end of|report|term|register/.test(t)) return 'academic';
    return 'event';
  }
  function typeFrom(word, title) {
    const w = String(word || '').toLowerCase().trim();
    if (!w) return guessType(title);
    if (TYPE_KEYS.includes(w)) return w;
    if (/public/.test(w)) return 'holiday_public';
    if (/holiday|closure|break/.test(w)) return 'holiday';
    if (/exam|test/.test(w)) return 'exam';
    if (/meet|pta/.test(w)) return 'meeting';
    if (/fee|pay/.test(w)) return 'fee';
    if (/acad|term/.test(w)) return 'academic';
    if (/event/.test(w)) return 'event';
    return guessType(title);
  }

  function row(date, end, title, type, note, raw) {
    title = String(title || '').trim().replace(/\s+/g, ' ').replace(/^[-–—:,|]+\s*|\s*[-–—:,|]+$/g, '');
    return { date, end: end && end !== date ? end : '', title, type: typeFrom(type, title), note: String(note || '').trim(), raw: raw || '' };
  }

  /* Pasted text: one entry per line; tab-separated rows (copied from Excel)
     are read as cells. */
  function parseText(text) {
    const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.some(l => l.includes('\t'))) return parseCells(lines.map(l => l.split('\t')));
    return lines.map(line => {
      let m;
      if ((m = line.match(SHORT)) && monthNo(m[3])) {
        const mo = monthNo(m[3]);
        return row(iso(m[4], mo, m[1]), iso(m[4], mo, m[2]), m[5], '', '', line);
      }
      if ((m = line.match(LEAD))) return row(parseDate(m[1]), m[2] ? parseDate(m[2]) : '', m[3], '', '', line);
      if ((m = line.match(TAIL))) return row(parseDate(m[2]), m[3] ? parseDate(m[3]) : '', m[1], '', '', line);
      return row(null, '', line, '', '', line);
    }).filter(r => !/^(date|s\/?n)\b/i.test(r.raw) || r.date);
  }

  /* Rows of cells (file or pasted from Excel). A heading row is used when
     there is one; otherwise the first date cell is the date, the second the
     end date, and the longest other cell the title. */
  function parseCells(rows) {
    rows = rows.map(r => (r || []).map(c => (c == null ? '' : c))).filter(r => r.some(c => String(c).trim() !== ''));
    if (!rows.length) return [];
    const head = rows[0].map(c => String(c).toLowerCase().trim());
    const find = re => head.findIndex(h => re.test(h));
    const hasHead = head.some(h => /date|title|event|activit/.test(h)) && !rows[0].some(c => parseDate(c));
    if (hasHead) {
      const ci = {
        date: find(/^(start|date|from|start date|begins?)$|^date/),
        end: find(/end|to$|till|until|finish/),
        title: find(/title|event|activit|descri|programme|item|what/),
        type: find(/type|categor|kind/),
        note: find(/note|remark|comment|detail/)
      };
      if (ci.end === ci.date) ci.end = -1;
      if (ci.note === ci.title) ci.note = -1;
      return rows.slice(1).map(r => {
        const g = i => (i >= 0 ? r[i] : '');
        return row(parseDate(g(ci.date)), parseDate(g(ci.end)) || '', g(ci.title), g(ci.type), g(ci.note), r.join(' | '));
      });
    }
    return rows.map(r => {
      const dates = [], other = [];
      r.forEach(c => { const d = parseDate(c); if (d) dates.push(d); else if (String(c).trim()) other.push(String(c).trim()); });
      other.sort((a, b) => b.length - a.length);
      const title = other.find(o => !/^\d+$/.test(o)) || '';
      if (!dates.length && other.length === 1) return parseText(other[0])[0]; // "date – title" in one cell
      return row(dates[0] || null, dates[1] || '', title, '', '', r.join(' | '));
    });
  }

  let xlsxLoading = null;
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!xlsxLoading) xlsxLoading = new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = '../assets/js/vendor/xlsx-0.20.3.full.min.js';
      s.onload = () => ok(window.XLSX);
      s.onerror = () => { xlsxLoading = null; fail(new Error('Could not load the Excel reader. Check the internet and try again.')); };
      document.head.appendChild(s);
    });
    return xlsxLoading;
  }

  async function readFile(file) {
    const name = file.name.toLowerCase();
    if (/\.(csv|txt|tsv)$/.test(name)) {
      const text = await file.text();
      if (/\.txt$/.test(name) && !/[,\t]/.test(text)) return parseText(text);
      const XLSX = await loadXlsx();
      const wb = XLSX.read(text, { type: 'string', raw: true });
      return parseCells(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' }));
    }
    const XLSX = await loadXlsx();
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    return parseCells(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' }));
  }

  function nice(d) {
    if (!d) return '';
    const [y, m, day] = d.split('-').map(Number);
    return new Date(y, m - 1, day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  }

  function existingKeys() {
    return new Set((window.SCHOOL_EVENTS || []).map(e =>
      String(e.title || '').trim().replace(/\s+/g, ' ').toLowerCase() + '|' + String(e.date || '').slice(0, 10)));
  }

  function downloadTemplate() {
    const csv = 'Date,End date,Title,Type,Note\r\n' +
      '11/01/2027,,Second Term Begins,Academic,\r\n' +
      '15/02/2027,19/02/2027,Mid-Term Break,School Holiday,\r\n' +
      '01/04/2027,,Second Term Ends,Academic,\r\n';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'school-calendar-template.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function open() {
    document.getElementById('calUpModal')?.remove();
    let rows = [];
    const m = document.createElement('div');
    m.id = 'calUpModal';
    m.className = 'calup';
    m.innerHTML = `
      <div class="calup-box" role="dialog" aria-modal="true" aria-labelledby="calUpTitle">
        <div class="calup-head">
          <span id="calUpTitle">⬆ Upload many calendar entries</span>
          <button type="button" class="calup-x" data-close aria-label="Close">✕</button>
        </div>
        <div class="calup-body">
          <div id="calUpStep1">
            <p class="calup-help">Pick an Excel or CSV file, <b>or</b> paste your list below — one entry per line, the date first. You will see every entry before anything is saved.</p>
            <div class="calup-row">
              <label class="btn btn-primary btn-sm calup-file">📂 Choose Excel / CSV file
                <input type="file" id="calUpFile" accept=".xlsx,.xls,.csv,.txt" hidden>
              </label>
              <button type="button" class="btn btn-outline btn-sm" id="calUpTpl">⬇ Download a blank form</button>
            </div>
            <label for="calUpText" class="calup-lbl">Or paste here:</label>
            <textarea id="calUpText" rows="7" class="form-control" placeholder="11/01/2027 – Second Term Begins&#10;15/02/2027 - 19/02/2027 Mid-Term Break&#10;1st April 2027 – Second Term Ends"></textarea>
            <p class="calup-tip">Keep the words <b>“First Term Begins”</b>, <b>“Second Term Begins”</b> and <b>“Third Term Begins”</b> — the website uses them to switch terms by itself.</p>
            <div class="calup-msg" id="calUpMsg" role="alert"></div>
            <div class="calup-foot"><button type="button" class="btn btn-primary" id="calUpCheck">Check my list →</button></div>
          </div>
          <div id="calUpStep2" hidden>
            <div class="calup-sum" id="calUpSum"></div>
            <div class="calup-wrap"><table class="calup-table"><thead><tr><th>Date</th><th>Title</th><th>Type</th><th></th></tr></thead><tbody id="calUpRows"></tbody></table></div>
            <div class="calup-msg" id="calUpMsg2" role="alert"></div>
            <div class="calup-foot">
              <button type="button" class="btn btn-outline" id="calUpBack">← Back</button>
              <button type="button" class="btn btn-primary" id="calUpSave">Save</button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(m);
    const $ = id => m.querySelector('#' + id);
    const close = () => m.remove();
    m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) close(); });
    document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', k); } });
    $('calUpTpl').onclick = downloadTemplate;

    function status(r, keys, seenNow) {
      if (!r.date) return { cls: 'bad', text: 'No date found' };
      if (!r.title) return { cls: 'bad', text: 'No title' };
      if (r.title.length > 150) return { cls: 'bad', text: 'Title too long' };
      if (r.end && r.end < r.date) return { cls: 'bad', text: 'Ends before it starts' };
      const k = r.title.toLowerCase() + '|' + r.date;
      if (keys.has(k)) return { cls: 'skip', text: 'Already on the calendar' };
      if (seenNow.has(k)) return { cls: 'skip', text: 'Listed twice' };
      seenNow.add(k);
      if (TERM_RE.test(r.title) && BEGIN_RE.test(r.title)) return { cls: 'ok', text: '✓ Term start' };
      if (/resum|begin|re-?open/i.test(r.title)) return { cls: 'warn', text: 'Say which term, e.g. “Second Term Begins”' };
      return { cls: 'ok', text: '✓ Ready' };
    }

    function draw() {
      const keys = existingKeys(), seenNow = new Set();
      let ready = 0, bad = 0, skip = 0;
      $('calUpRows').innerHTML = rows.map((r, i) => {
        const st = status(r, keys, seenNow);
        r._ok = st.cls === 'ok' || st.cls === 'warn';
        if (r._ok) ready++; else if (st.cls === 'bad') bad++; else skip++;
        const when = r.date ? esc(nice(r.date)) + (r.end ? ' – ' + esc(nice(r.end)) : '') : `<span class="calup-raw">${esc(r.raw)}</span>`;
        return `<tr class="calup-${st.cls}">
          <td class="calup-d">${when}</td>
          <td>${esc(r.title) || '—'}<div class="calup-st">${esc(st.text)}</div></td>
          <td><select data-i="${i}" class="calup-type" aria-label="Type">${TYPES.map(([k, l]) => `<option value="${k}"${k === r.type ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></td>
          <td><button type="button" class="calup-rm" data-rm="${i}" aria-label="Remove this row" title="Remove">✕</button></td>
        </tr>`;
      }).join('') || '<tr><td colspan="4" class="calup-empty">Nothing left in the list.</td></tr>';
      $('calUpSum').innerHTML = `<b>${ready}</b> ready to save` +
        (skip ? ` · <b>${skip}</b> already there (will be left out)` : '') +
        (bad ? ` · <b class="calup-red">${bad}</b> with a problem (will be left out — fix them in your list, or remove them)` : '');
      $('calUpSave').disabled = !ready;
      $('calUpSave').textContent = ready ? `Save ${ready} ${ready === 1 ? 'entry' : 'entries'}` : 'Nothing to save';
    }

    $('calUpRows').addEventListener('change', e => { const s = e.target.closest('select[data-i]'); if (s) rows[+s.dataset.i].type = s.value; });
    $('calUpRows').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { rows.splice(+b.dataset.rm, 1); draw(); } });

    function show(list) {
      rows = (list || []).filter(r => r && (r.date || r.title));
      if (!rows.length) { $('calUpMsg').textContent = 'No entries found. Put one entry on each line, starting with the date (for example 11/01/2027 – Second Term Begins).'; return; }
      if (rows.length > 200) { $('calUpMsg').textContent = `That is ${rows.length} rows. Please upload 200 or fewer at a time.`; return; }
      $('calUpMsg').textContent = ''; $('calUpMsg2').textContent = '';
      $('calUpStep1').hidden = true; $('calUpStep2').hidden = false;
      draw();
    }

    $('calUpFile').onchange = async e => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!f) return;
      $('calUpMsg').textContent = 'Reading the file…';
      try { show(await readFile(f)); } catch (err) { $('calUpMsg').textContent = 'Could not read that file: ' + (err.message || err); }
    };
    $('calUpCheck').onclick = () => show(parseText($('calUpText').value));
    $('calUpBack').onclick = () => { $('calUpStep2').hidden = true; $('calUpStep1').hidden = false; };

    $('calUpSave').onclick = async () => {
      const send = rows.filter(r => r._ok).map(r => ({ title: r.title, date: r.date, end_date: r.end || null, category: r.type, note: r.note || null }));
      if (!send.length) return;
      const btn = $('calUpSave');
      btn.disabled = true; btn.textContent = 'Saving…';
      try {
        const res = await window.RCA_API.call('/calendar/bulk', { method: 'POST', body: { events: send } });
        m.querySelector('.calup-body').innerHTML = `<div class="calup-done">
          <div class="calup-big">✅</div>
          <p><b>${Number(res.added) || 0}</b> ${res.added === 1 ? 'entry' : 'entries'} added to the School Calendar.${res.skipped ? ` ${Number(res.skipped)} already there were left out.` : ''}</p>
          <button type="button" class="btn btn-primary" id="calUpDone">Done</button></div>`;
        m.querySelector('#calUpDone').onclick = () => location.reload();
      } catch (err) {
        btn.disabled = false; draw();
        $('calUpMsg2').textContent = 'Could not save: ' + (err.message || 'please try again.');
      }
    };
    setTimeout(() => $('calUpText').focus(), 50);
  }

  window.RCA_CAL_UPLOAD = { open, parseText, parseCells, parseDate };

  document.addEventListener('DOMContentLoaded', () => {
    const u = window.CURRENT_USER;
    const r = u ? (u.roles || [u.role]) : [];
    if (!(r.includes('ict_admin') || r.includes('head_teacher') || r.includes('proprietor'))) return;
    const btn = document.getElementById('calUploadBtn');
    if (btn) { btn.style.display = 'inline-flex'; btn.onclick = open; }
  });

  const css = document.createElement('style');
  css.textContent = `
  .calup{position:fixed;inset:0;background:rgba(15,23,42,.55);z-index:10000;display:flex;align-items:center;justify-content:center;padding:14px}
  .calup-box{background:#fff;border-radius:16px;width:100%;max-width:760px;max-height:92vh;display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(0,0,0,.3);overflow:hidden}
  .calup-head{background:var(--color-primary,#1e3a8a);color:#fff;font-weight:700;padding:14px 18px;display:flex;justify-content:space-between;align-items:center}
  .calup-x{background:rgba(255,255,255,.2);border:none;color:#fff;width:30px;height:30px;border-radius:50%;cursor:pointer}
  .calup-body{padding:16px 18px;overflow-y:auto}
  .calup-help{margin:0 0 12px;font-size:.9rem;color:#334155}
  .calup-row{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px}
  .calup-file{cursor:pointer}
  .calup-lbl{font-weight:600;font-size:.85rem;display:block;margin-bottom:4px}
  .calup textarea{width:100%;font-family:inherit;font-size:.9rem;box-sizing:border-box}
  .calup-tip{background:#eff6ff;border-left:4px solid #1d4ed8;padding:8px 10px;border-radius:6px;font-size:.82rem;margin:10px 0 0;color:#1e3a8a}
  .calup-msg{color:#b91c1c;font-size:.85rem;margin-top:8px;min-height:1em}
  .calup-foot{display:flex;justify-content:flex-end;gap:8px;margin-top:12px;flex-wrap:wrap}
  .calup-sum{font-size:.88rem;margin-bottom:10px;color:#334155}
  .calup-red{color:#b91c1c}
  .calup-wrap{border:1px solid #e2e8f0;border-radius:10px;overflow:auto;max-height:52vh}
  .calup-table{width:100%;border-collapse:collapse;font-size:.85rem}
  .calup-table th{background:#f8fafc;text-align:left;padding:8px;position:sticky;top:0;font-size:.78rem;color:#475569}
  .calup-table td{padding:7px 8px;border-top:1px solid #f1f5f9;vertical-align:top}
  .calup-d{white-space:nowrap;font-weight:600;color:#0f172a}
  .calup-st{font-size:.74rem;margin-top:2px;color:#15803d}
  .calup-bad td{background:#fef2f2}.calup-bad .calup-st{color:#b91c1c;font-weight:600}
  .calup-skip td{background:#f8fafc;color:#94a3b8}.calup-skip .calup-st{color:#64748b}
  .calup-warn .calup-st{color:#b45309;font-weight:600}
  .calup-raw{color:#b91c1c;font-weight:400;white-space:normal}
  .calup-type{font-size:.8rem;padding:4px;border:1px solid #cbd5e1;border-radius:6px;max-width:150px}
  .calup-rm{background:none;border:none;color:#94a3b8;cursor:pointer;font-size:1rem;padding:2px 6px}.calup-rm:hover{color:#b91c1c}
  .calup-empty{text-align:center;color:#94a3b8;padding:20px}
  .calup-done{text-align:center;padding:20px 8px}.calup-big{font-size:2.6rem}
  @media(max-width:560px){
    .calup{padding:0;align-items:stretch}.calup-box{max-height:100vh;border-radius:0}
    .calup-table thead{display:none}.calup-table tr{display:grid;grid-template-columns:1fr auto;padding:6px 0;border-top:1px solid #e2e8f0}
    .calup-table td{border:none;padding:3px 8px}.calup-table td.calup-d{grid-column:1/-1}
    .calup-table td:nth-child(2){grid-column:1/-1}.calup-type{max-width:none}
  }`;
  document.head.appendChild(css);
})();
