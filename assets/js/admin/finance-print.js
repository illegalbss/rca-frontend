/* ============================================
   FINANCE PRINTOUTS — finance-print.js
   Royal Crystal Academy
   ============================================
   Branded, print-ready A4 documents for finance, each opened in a new
   tab and sent to the printer (or "Save as PDF"):

     RCA_PRINT.outstanding({ termLabel, session, rows })  — who is owing
     RCA_PRINT.paid({ title, subtitle, termLabel, session, rows }) — who has paid
     RCA_PRINT.newPupils({ termLabel, session, rows, byTerm }) — new pupils + fees
     RCA_PRINT.statement({ pupil, termLabel, session, lines, adjustments,
                           totalDue, totalPaid, balance, status, payments })

   Callers pass plain data they already have; this file only lays it
   out. All styles are inline in the generated document so the printout
   never depends on (or is disturbed by) the dashboard's own CSS.
*/
(function () {

  const SCHOOL = {
    name: 'Royal Crystal Academy',
    tagline: 'Nursery & Primary School',
    motto: 'Moral, Excellence & Greatness',
    address: '20/22 Amaigbo Lane, Uwani, Enugu State',
    email: 'royalcrystalacademy12@gmail.com',
    phones: '08036721390 / 09080061094',
    website: 'www.royalcrystalacademy.com.ng'
  };

  const LOGO_FILE = new URL('../assets/images/logo.png', location.href).href;
  // The badge is copied into the printout itself (a data: picture), so it
  // shows even in a print window that cannot load files on its own.
  let LOGO_URL = LOGO_FILE;
  try {
    fetch(LOGO_FILE).then(r => r.ok ? r.blob() : null).then(b => {
      if (!b) return;
      const fr = new FileReader();
      fr.onload = () => { if (typeof fr.result === 'string') LOGO_URL = fr.result; };
      fr.readAsDataURL(b);
    }).catch(() => {});
  } catch (e) { /* keep the file address */ }

  const esc = s => String(s ?? '').replace(/[&<>"']/g, ch =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const money = n => Number(n || 0).toLocaleString('en-NG', { maximumFractionDigits: 2 });
  const naira = n => '₦' + money(n);
  const dateStr = d => {
    if (!d) return '—';
    const dt = new Date(d);
    return isNaN(dt) ? esc(d) : dt.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
  };
  const today = () => new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

  const STATUS = {
    paid:    { label: 'Paid',    bg: '#dcfce7', color: '#166534', border: '#86efac' },
    partial: { label: 'Partial', bg: '#fef3c7', color: '#92400e', border: '#fcd34d' },
    unpaid:  { label: 'Unpaid',  bg: '#fee2e2', color: '#991b1b', border: '#fca5a5' }
  };
  const pill = s => {
    const st = STATUS[s] || STATUS.unpaid;
    return `<span class="pill" style="background:${st.bg};color:${st.color};border-color:${st.border}">${st.label}</span>`;
  };

  /* --- Small line icons (inline SVG, print crisply at any size) --- */
  const ICON = {
    pin:   '<path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
    mail:  '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    cal:   '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    print: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5a5 5 0 0 1 5.5 5.5"/>',
    coins: '<ellipse cx="9" cy="7" rx="6" ry="3"/><path d="M3 7v4c0 1.7 2.7 3 6 3s6-1.3 6-3V7"/><path d="M9 14v4c0 1.7 2.7 3 6 3s6-1.3 6-3v-4c0-1.7-2.7-3-6-3"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
    alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/>',
    user:  '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'
  };
  const icon = (name, size = 16, color = 'currentColor') =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`;

  /* --- Shared document chrome --- */
  const CSS = `
    :root { --navy:#6B0F1A; --navy-2:#8f1d2c; --gold:#c9960c; --ink:#1f2937; --muted:#6b7280; --line:#ece4da; --soft:#fbf6ef; }
    * { box-sizing:border-box; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    html, body { margin:0; background:#e5e7eb; }
    body { font-family: Arial, Helvetica, sans-serif; color:var(--ink); font-size:12px; line-height:1.4; }
    .sheet { width:210mm; min-height:297mm; margin:12px auto; background:#fff; padding:12mm 12mm 0; display:flex; flex-direction:column; box-shadow:0 2px 12px rgba(0,0,0,.15); }
    .grow { flex:1; }
    @page { size:A4 portrait; margin:0; }
    @media screen { .sheet { zoom: var(--fit, 1); } }
    @media print { html, body { background:#fff; } .sheet { margin:0; box-shadow:none; } .toolbar { display:none !important; } }

    .toolbar { position:sticky; top:0; z-index:5; display:flex; gap:8px; justify-content:center; padding:10px; background:#111827; }
    .toolbar button { font:600 13px Arial; padding:8px 18px; border-radius:6px; border:0; cursor:pointer; background:var(--gold); color:#fff; }
    .toolbar button.alt { background:#374151; }

    .head { display:flex; justify-content:space-between; align-items:center; gap:16px; padding-bottom:10px; border-bottom:3px solid var(--gold); }
    .brand { display:flex; align-items:center; gap:12px; }
    .brand img { width:78px; height:78px; object-fit:contain; }
    .brand-name { font-family:Georgia,'Times New Roman',serif; font-size:24px; font-weight:700; color:var(--navy); letter-spacing:.02em; text-transform:uppercase; line-height:1.1; }
    .brand-sub { margin-top:3px; font-size:10.5px; font-weight:700; color:var(--gold); letter-spacing:.12em; text-transform:uppercase; }
    .brand-motto { font-family:Georgia,'Times New Roman',serif; font-style:italic; font-size:13px; color:var(--navy); margin-top:3px; }
    .contact { font-size:10.5px; color:var(--ink); display:grid; gap:4px; }
    .contact div { display:flex; align-items:center; gap:6px; }
    .contact svg { color:var(--navy); flex:none; }

    .banner { margin-top:12px; background:linear-gradient(90deg,var(--navy),var(--navy-2)); color:#fff; text-align:center; padding:11px 10px 10px; border-radius:4px; }
    .banner h1 { margin:0; font-size:19px; letter-spacing:.04em; text-transform:uppercase; }
    .banner p { margin:3px 0 0; font-size:12px; opacity:.92; }

    .meta { margin-top:10px; display:grid; grid-template-columns:repeat(3,1fr); border:1px solid var(--line); border-radius:6px; }
    .meta > div { display:flex; align-items:center; gap:10px; padding:9px 14px; }
    .meta > div + div { border-left:1px solid var(--line); }
    .meta svg { color:var(--navy); flex:none; }
    .meta small { display:block; color:var(--muted); font-size:10.5px; }
    .meta b { font-size:13px; color:var(--navy); }

    .kpis { margin-top:10px; display:grid; gap:8px; }
    .kpi { border-radius:6px; padding:9px 12px; display:flex; align-items:center; gap:10px; border:1px solid; }
    .kpi .ic { width:32px; height:32px; border-radius:50%; display:grid; place-items:center; color:#fff; flex:none; }
    .kpi small { display:block; font-size:10.5px; font-weight:700; color:var(--ink); }
    .kpi b { font-size:17px; }
    .k-red    { background:#fef2f2; border-color:#fecaca; } .k-red .ic { background:#dc2626; } .k-red b { color:#b91c1c; }
    .k-blue   { background:#eff6ff; border-color:#bfdbfe; } .k-blue .ic { background:var(--navy-2); } .k-blue b { color:var(--navy); }
    .k-green  { background:#f0fdf4; border-color:#bbf7d0; } .k-green .ic { background:#16a34a; } .k-green b { color:#15803d; }
    .k-amber  { background:#fffbeb; border-color:#fde68a; } .k-amber .ic { background:#d97706; } .k-amber b { color:#b45309; }

    table { width:100%; border-collapse:collapse; }
    .grid { margin-top:10px; font-size:11px; }
    .grid th { background:var(--navy); color:#fff; font-weight:700; font-size:10.5px; padding:7px 5px; text-align:center; border:1px solid var(--navy); }
    .grid td { padding:5px; border:1px solid var(--line); text-align:center; }
    .grid tbody tr:nth-child(even) td { background:var(--soft); }
    .grid td.l, .grid th.l { text-align:left; }
    .grid td.r, .grid th.r { text-align:right; }
    .grid tr { page-break-inside:avoid; }
    .grid thead { display:table-header-group; }
    .pill { display:inline-block; min-width:52px; padding:2px 8px; border-radius:4px; border:1px solid; font-size:10px; font-weight:700; }

    .lower { margin-top:12px; display:grid; grid-template-columns:1.15fr 1fr; gap:16px; align-items:end; page-break-inside:avoid; }
    .box { border:1px solid var(--line); border-radius:6px; overflow:hidden; }
    .box-title { background:var(--soft); color:var(--navy); font-weight:700; font-size:12px; padding:7px 10px; border-bottom:1px solid var(--line); }
    .mini td, .mini th { padding:5px 8px; border-bottom:1px solid var(--line); font-size:11px; }
    .mini th { color:var(--navy); text-align:left; font-size:10.5px; }
    .mini td.r, .mini th.r { text-align:right; }
    .mini tr.total td { font-weight:700; background:var(--soft); color:var(--navy); border-bottom:0; }

    .sign { display:flex; justify-content:space-between; align-items:flex-end; gap:12px; }
    .sign-line { width:170px; border-top:1.5px solid var(--ink); padding-top:4px; font-size:11px; font-weight:700; }
    .sign-line span { display:block; font-weight:400; color:var(--muted); }

    .note { margin-top:10px; font-size:10.5px; color:var(--muted); }
    .footer { margin:14px -12mm 0; height:26px; position:relative; }
    .footer svg { position:absolute; inset:0; width:100%; height:100%; }
    .empty { padding:22px; text-align:center; color:var(--muted); font-style:italic; }

    /* Maroon & gold (parent Fee Statement) */
    .maroon { --navy:#6B0F1A; --navy-2:#8f1d2c; --gold:#c9960c; --line:#ece4da; --soft:#fbf6ef; }
    .maroon .banner { background:linear-gradient(90deg,#4a0a13,#6B0F1A 55%,#8f1d2c); border-bottom:3px solid var(--gold); }
    .maroon .banner h1 { font-family:Georgia,'Times New Roman',serif; letter-spacing:.06em; }
    .maroon .box { border-radius:10px; }
    .maroon .box-title { font-family:Georgia,'Times New Roman',serif; border-top:3px solid var(--gold); }
    .maroon .k-blue { background:#fbf6ef; border-color:#efe2cc; } .maroon .k-blue .ic { background:#6B0F1A; } .maroon .k-blue b { color:#3b0710; }
    .maroon .pupil-mono { width:62px; height:62px; border-radius:50%; display:grid; place-items:center; flex:none; background:radial-gradient(circle at 30% 25%,#8f1d2c,#4a0a13 75%); color:#F4D58A; font:700 20px/1 Georgia,serif; box-shadow:0 0 0 2px #fff,0 0 0 3px #ead9b8; }
    .maroon .pupil-name { text-transform:uppercase; letter-spacing:.04em; font-family:Georgia,'Times New Roman',serif; }
  `;

  function header() {
    return `
      <div class="head">
        <div class="brand">
          <img src="${LOGO_URL}" alt="Royal Crystal Academy badge">
          <div>
            <div class="brand-name">${SCHOOL.name}</div>
            <div class="brand-motto">${SCHOOL.motto}</div>
            <div class="brand-sub">${SCHOOL.tagline}</div>
          </div>
        </div>
        <div class="contact">
          <div>${icon('pin', 13)}${SCHOOL.address}</div>
          <div>${icon('mail', 13)}${SCHOOL.email}</div>
          <div>${icon('phone', 13)}${SCHOOL.phones}</div>
          <div>${icon('globe', 13)}${SCHOOL.website}</div>
        </div>
      </div>`;
  }

  const banner = (title, sub) => `<div class="banner"><h1>${esc(title)}</h1>${sub ? `<p>${esc(sub)}</p>` : ''}</div>`;

  const meta = (session, termLabel) => `
    <div class="meta">
      <div>${icon('cal', 22)}<div><small>Academic Session</small><b>${esc(session || '—')}</b></div></div>
      <div>${icon('cal', 22)}<div><small>Term</small><b>${esc(termLabel || '—')}</b></div></div>
      <div>${icon('print', 22)}<div><small>Date Printed</small><b>${today()}</b></div></div>
    </div>`;

  const kpi = (cls, ic, label, value) =>
    `<div class="kpi ${cls}"><span class="ic">${icon(ic, 17, '#fff')}</span><div><small>${label}</small><b>${value}</b></div></div>`;

  // An empty seal ring with the badge in the middle — the real stamp is
  // pressed on top of it by hand. Circular text via an SVG textPath.
  function seal(c = '#6B0F1A') {
    return `
      <svg width="104" height="104" viewBox="0 0 120 120" aria-label="School seal">
        <defs><path id="sealArc" d="M60,60 m-44,0 a44,44 0 1,1 88,0 a44,44 0 1,1 -88,0"/></defs>
        <circle cx="60" cy="60" r="57" fill="none" stroke="${c}" stroke-width="2.5"/>
        <circle cx="60" cy="60" r="34" fill="none" stroke="${c}" stroke-width="1.2"/>
        <text font-family="Arial" font-size="10" font-weight="700" fill="${c}">
          <textPath href="#sealArc" startOffset="0" textLength="268" lengthAdjust="spacing">ROYAL CRYSTAL ACADEMY • SCHOOL SEAL •</textPath>
        </text>
        <image href="${LOGO_URL}" x="35" y="35" width="50" height="50"/>
      </svg>`;
  }

  function signBlock(role) {
    return `
      <div class="sign">
        <div class="sign-line">${esc(role)}<span>${SCHOOL.name}</span></div>
        ${seal()}
      </div>`;
  }

  const footer = (c = '#6B0F1A') => `
    <div class="footer">
      <svg viewBox="0 0 800 26" preserveAspectRatio="none">
        <path d="M0,10 C200,30 420,-6 800,12 L800,26 L0,26 Z" fill="${c}"/>
        <path d="M0,10 C200,30 420,-6 800,12" fill="none" stroke="#c9960c" stroke-width="3"/>
      </svg>
    </div>`;

  // Groups rows by class_name in the school's class order where possible.
  function byClass(rows, valueFn) {
    const order = window.SCHOOL_CLASSES || [];
    const map = {};
    rows.forEach(r => {
      const k = r.class_name || '—';
      (map[k] = map[k] || { count: 0, value: 0 });
      map[k].count++;
      map[k].value += valueFn(r);
    });
    return Object.entries(map).sort((a, b) => {
      const ia = order.indexOf(a[0]), ib = order.indexOf(b[0]);
      return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a[0].localeCompare(b[0]);
    });
  }

  // On phones / the installed app this is an in-page viewer (pwa.js),
  // because pop-up windows there open blank or not at all.
  const openWin = () => (window.RCA_PWA?.openDocWindow ? window.RCA_PWA.openDocWindow() : window.open('', '_blank'));

  // Call prepare() synchronously inside the click handler, BEFORE any
  // await, and pass the result as { win } — browsers block pop-ups that
  // open after an async wait, but allow one opened straight from a click.
  function prepare() {
    const w = openWin();
    if (!w) { alert('Please allow pop-ups for this site to print the report.'); return null; }
    w.document.write('<p style="font:14px Arial;padding:24px;color:#6b7280">Preparing document…</p>');
    return w;
  }

  function open(title, bodyHtml, win) {
    const w = win || openWin();
    if (!w) { alert('Please allow pop-ups for this site to print the report.'); return; }
    w.document.open();
    w.document.write(`<!doctype html><html><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>${esc(title)}</title><style>${CSS}</style></head><body>
      <div class="toolbar"><button onclick="window.print()">🖨 Print / Save as PDF</button><button class="alt" onclick="window.close()">Close</button></div>
      ${bodyHtml}
      <!-- On a phone the A4 page is shrunk to fit the screen (screen only; printing stays full size). -->
      <script>(function(){function fit(){document.documentElement.style.setProperty('--fit',String(Math.min(1,(window.innerWidth-12)/794)));}fit();window.addEventListener('resize',fit);})();</script>
      <script>
        // Print once the badge (used in the header and the seal) has loaded.
        window.addEventListener('load', function () {
          var imgs = Array.prototype.slice.call(document.images);
          var wait = imgs.map(function (i) { return i.complete && i.naturalWidth ? null : new Promise(function (r) { i.addEventListener('load', r); i.addEventListener('error', r); }); }).filter(Boolean);
          Promise.race([Promise.all(wait), new Promise(function (r) { setTimeout(r, 4000); })]).then(function () { setTimeout(function () { window.print(); }, 300); });
        });
      <\/script></body></html>`);
    w.document.close();
  }

  /* ================= OUTSTANDING PAYMENT REPORT ================= */
  function outstanding({ title, subtitle, termLabel, session, rows, win }) {
    title = title || 'Outstanding Payment Report';
    subtitle = subtitle || 'Pupils Yet to Fully Pay Their Fees';
    rows = rows || [];
    const due = rows.reduce((s, r) => s + Number(r.grand_total || 0), 0);
    const paid = rows.reduce((s, r) => s + Number(r.amount_paid || 0), 0);
    const owing = rows.reduce((s, r) => s + Number(r.balance || 0), 0);
    const classes = byClass(rows, r => Number(r.balance || 0));

    open(title, `
      <div class="sheet">
        ${header()}
        ${banner(title, subtitle)}
        ${meta(session, termLabel)}
        <div class="kpis" style="grid-template-columns:repeat(4,1fr)">
          ${kpi('k-red', 'users', 'Total Pupils Owing', rows.length)}
          ${kpi('k-blue', 'coins', 'Total Amount Due', naira(due))}
          ${kpi('k-green', 'check', 'Total Amount Paid', naira(paid))}
          ${kpi('k-red', 'alert', 'Total Outstanding', naira(owing))}
        </div>
        <table class="grid">
          <thead><tr><th>S/N</th><th>Admission No.</th><th class="l">Pupil Name</th><th>Class</th><th class="r">Fee Due (₦)</th><th class="r">Paid (₦)</th><th class="r">Outstanding (₦)</th><th>Status</th></tr></thead>
          <tbody>
            ${rows.length ? rows.map((r, i) => `
              <tr><td>${i + 1}</td><td>${esc(r.admission_no)}</td><td class="l">${esc(r.full_name)}</td><td>${esc(r.class_name)}</td>
                <td class="r">${money(r.grand_total)}</td><td class="r">${money(r.amount_paid)}</td><td class="r"><b>${money(r.balance)}</b></td><td>${pill(r.status)}</td></tr>`).join('')
              : '<tr><td colspan="8" class="empty">No outstanding balances for this selection.</td></tr>'}
          </tbody>
        </table>
        <div class="grow"></div>
        <div class="lower">
          <div class="box">
            <div class="box-title">Summary by Class (Owing)</div>
            <table class="mini">
              <thead><tr><th>Class</th><th class="r">Pupils Owing</th><th class="r">Amount Outstanding</th></tr></thead>
              <tbody>
                ${classes.map(([c, v]) => `<tr><td>${esc(c)}</td><td class="r">${v.count}</td><td class="r">${naira(v.value)}</td></tr>`).join('')}
                <tr class="total"><td>Total</td><td class="r">${rows.length}</td><td class="r">${naira(owing)}</td></tr>
              </tbody>
            </table>
          </div>
          ${signBlock('Finance Department')}
        </div>
        ${footer()}
      </div>`, win);
  }

  /* ================= PAID FEES REPORT ================= */
  function paid({ title, subtitle, termLabel, session, rows, win }) {
    rows = rows || [];
    const collected = rows.reduce((s, r) => s + Number(r.amount_paid || 0), 0);
    const classes = byClass(rows, r => Number(r.amount_paid || 0));

    open(title || 'Paid School Fees Report', `
      <div class="sheet">
        ${header()}
        ${banner(title || 'Paid School Fees Report', subtitle || 'Pupils Who Have Completely Paid Their School Fees')}
        ${meta(session, termLabel)}
        <div class="kpis" style="grid-template-columns:1fr 1.4fr 1.6fr">
          ${kpi('k-green', 'users', 'Total Pupils Listed', rows.length)}
          ${kpi('k-blue', 'coins', 'Total Amount Collected', naira(collected))}
          <div></div>
        </div>
        <table class="grid">
          <thead><tr><th>S/N</th><th>Admission No.</th><th class="l">Pupil Name</th><th>Class</th><th class="r">Amount Due (₦)</th><th class="r">Amount Paid (₦)</th><th>Payment Date</th><th>Status</th></tr></thead>
          <tbody>
            ${rows.length ? rows.map((r, i) => `
              <tr><td>${i + 1}</td><td>${esc(r.admission_no)}</td><td class="l">${esc(r.full_name)}</td><td>${esc(r.class_name)}</td>
                <td class="r">${money(r.grand_total)}</td><td class="r"><b>${money(r.amount_paid)}</b></td><td>${dateStr(r.last_payment_date)}</td><td>${pill(r.status)}</td></tr>`).join('')
              : '<tr><td colspan="8" class="empty">No pupils match this selection.</td></tr>'}
          </tbody>
        </table>
        <div class="grow"></div>
        <div class="lower">
          <div class="box">
            <div class="box-title">Payment Summary</div>
            <table class="mini">
              <thead><tr><th>Class</th><th class="r">Pupils</th><th class="r">Amount Collected (₦)</th></tr></thead>
              <tbody>
                ${classes.map(([c, v]) => `<tr><td>${esc(c)}</td><td class="r">${v.count}</td><td class="r">${money(v.value)}</td></tr>`).join('')}
                <tr class="total"><td>Total</td><td class="r">${rows.length}</td><td class="r">${money(collected)}</td></tr>
              </tbody>
            </table>
          </div>
          ${signBlock('Finance Department')}
        </div>
        ${footer()}
      </div>`, win);
  }

  /* ================= NEW PUPILS (ADMISSIONS) REPORT ================= */
  // rows: { admission_no, full_name, class_name, parent_name, parent_phone,
  //         date_of_admission, term, grand_total, amount_paid, balance, status }
  // byTerm: [{ term, count, expected, paid }] for the summary box.
  function newPupils({ termLabel, session, rows, byTerm, win }) {
    rows = rows || [];
    const TERM = { term1: 'First Term', term2: 'Second Term', term3: 'Third Term' };
    const due = rows.reduce((s, r) => s + Number(r.grand_total || 0), 0);
    const paidSum = rows.reduce((s, r) => s + Number(r.amount_paid || 0), 0);
    const owing = rows.reduce((s, r) => s + Number(r.balance || 0), 0);
    const title = 'New Pupils Report';

    open(title, `
      <div class="sheet">
        ${header()}
        ${banner(title, 'Pupils Admitted and Their School Fees for the Term They Joined')}
        ${meta(session, termLabel)}
        <div class="kpis" style="grid-template-columns:repeat(4,1fr)">
          ${kpi('k-blue', 'users', 'New Pupils', rows.length)}
          ${kpi('k-blue', 'coins', 'Fees Due', naira(due))}
          ${kpi('k-green', 'check', 'Fees Paid', naira(paidSum))}
          ${kpi('k-red', 'alert', 'Outstanding', naira(owing))}
        </div>
        <table class="grid">
          <thead><tr><th>S/N</th><th>Admission No.</th><th class="l">Pupil Name</th><th>Class</th><th>Joined</th><th class="l">Parent / Phone</th><th class="r">Fee Due (₦)</th><th class="r">Paid (₦)</th><th>Status</th></tr></thead>
          <tbody>
            ${rows.length ? rows.map((r, i) => `
              <tr><td>${i + 1}</td><td>${esc(r.admission_no)}</td><td class="l">${esc(r.full_name)}</td><td>${esc(r.class_name)}</td>
                <td>${esc(TERM[r.term] || '')}${r.date_of_admission ? '<br><small>' + dateStr(r.date_of_admission) + '</small>' : ''}</td>
                <td class="l">${esc(r.parent_name || '')}${r.parent_phone ? '<br><small>' + esc(r.parent_phone) + '</small>' : ''}</td>
                <td class="r">${r.grand_total == null ? '—' : money(r.grand_total)}</td><td class="r"><b>${money(r.amount_paid)}</b></td>
                <td>${r.status ? pill(r.status) : '—'}</td></tr>`).join('')
              : '<tr><td colspan="9" class="empty">No new pupils for this selection.</td></tr>'}
          </tbody>
        </table>
        <div class="grow"></div>
        <div class="lower">
          <div class="box">
            <div class="box-title">Summary by Term</div>
            <table class="mini">
              <thead><tr><th>Term</th><th class="r">New Pupils</th><th class="r">Fees Due (₦)</th><th class="r">Paid (₦)</th></tr></thead>
              <tbody>
                ${(byTerm || []).map(t => `<tr><td>${esc(TERM[t.term])}</td><td class="r">${t.count}</td><td class="r">${money(t.expected)}</td><td class="r">${money(t.paid)}</td></tr>`).join('')}
                <tr class="total"><td>Total</td><td class="r">${(byTerm || []).reduce((s, t) => s + t.count, 0)}</td><td class="r">${money((byTerm || []).reduce((s, t) => s + t.expected, 0))}</td><td class="r">${money((byTerm || []).reduce((s, t) => s + t.paid, 0))}</td></tr>
              </tbody>
            </table>
          </div>
          ${signBlock('Admissions & Finance')}
        </div>
        ${footer()}
      </div>`, win);
  }

  /* ================= INDIVIDUAL PAYMENT STATEMENT ================= */
  function statement({ pupil, termLabel, session, lines, adjustments, totalDue, totalPaid, balance, status, payments, win }) {
    pupil = pupil || {};
    lines = lines || [];
    adjustments = adjustments || [];
    payments = payments || [];
    const st = STATUS[status] || STATUS.unpaid;
    const statusText = status === 'paid' ? 'PAID' : status === 'partial' ? 'PART PAID' : 'NOT PAID';

    const paidSchool = payments.filter(p => p.category !== 'ICT Fee').reduce((s, p) => s + Number(p.amount || 0), 0);
    const paidIct    = payments.filter(p => p.category === 'ICT Fee').reduce((s, p) => s + Number(p.amount || 0), 0);

    const infoRow = (k, v, cls) => `<tr><td style="color:#6b7280;width:42%">${k}:</td><td><b${cls ? ` class="${cls}"` : ''}>${esc(v || '—')}</b></td></tr>`;
    const initials = String(pupil.full_name || '').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join('').toUpperCase();

    open(`Payment Statement — ${pupil.full_name || ''}`, `
      <div class="sheet maroon">
        ${header()}
        ${banner('Individual Payment Statement', 'Student Payment Record and Fee Breakdown')}

        <div style="margin-top:12px;display:grid;grid-template-columns:1fr 1fr;gap:12px">
          <div class="box">
            <div class="box-title">Pupil Information</div>
            <div style="display:flex;gap:12px;padding:10px">
              <div class="pupil-mono">${esc(initials) || icon('user', 32, '#F4D58A')}</div>
              <table class="mini" style="font-size:11px">
                ${infoRow('Name', pupil.full_name, 'pupil-name')}
                ${infoRow('Admission No.', pupil.admission_no)}
                ${infoRow('Class', pupil.class_name)}
                ${infoRow('Parent/Guardian', pupil.parent_name)}
                ${infoRow('Academic Session', session)}
                ${infoRow('Term', termLabel)}
              </table>
            </div>
          </div>
          <div class="box">
            <div class="box-title">Fee Breakdown</div>
            <table class="mini">
              <thead><tr><th>Fee Category</th><th class="r">Amount (₦)</th></tr></thead>
              <tbody>
                ${lines.map(l => `<tr><td>${esc(l.label)}</td><td class="r">${money(l.amount)}</td></tr>`).join('')}
                ${adjustments.map(a => `<tr><td style="color:${a.isCharge ? '#b91c1c' : '#15803d'}">${esc(a.label)}</td><td class="r" style="color:${a.isCharge ? '#b91c1c' : '#15803d'}">${a.isCharge ? '+' : '−'}${money(a.amount)}</td></tr>`).join('')}
                <tr class="total"><td>Total Assigned</td><td class="r">${money(totalDue)}</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="kpis" style="grid-template-columns:repeat(3,1fr) 1.2fr">
          ${kpi('k-blue', 'coins', 'Total Due', naira(totalDue))}
          ${kpi('k-green', 'check', 'Total Paid', naira(totalPaid))}
          ${kpi(balance > 0 ? 'k-red' : 'k-green', balance > 0 ? 'alert' : 'check', 'Outstanding', naira(balance))}
          <div class="kpi" style="background:${st.bg};border-color:${st.border}">
            <span class="ic" style="background:${st.color}">${icon(status === 'paid' ? 'check' : 'alert', 17, '#fff')}</span>
            <div><small>Payment Status</small><b style="color:${st.color}">${statusText}</b></div>
          </div>
        </div>

        <div class="box" style="margin-top:12px">
          <div class="box-title">Payment History</div>
          <table class="grid" style="margin:0">
            <thead><tr><th>Date</th><th class="l">Description</th><th>Category</th><th class="r">Amount (₦)</th><th>Method</th><th>Receipt No.</th></tr></thead>
            <tbody>
              ${payments.length ? payments.map(p => `
                <tr><td>${dateStr(p.date)}</td><td class="l">${esc(p.description)}</td><td>${esc(p.category)}</td>
                  <td class="r">${money(p.amount)}</td><td>${esc(p.method || '—')}</td><td>${esc(p.reference || '—')}</td></tr>`).join('')
                : '<tr><td colspan="6" class="empty">No payments recorded for this term.</td></tr>'}
            </tbody>
          </table>
        </div>

        <div style="margin-top:12px;display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:start">
          <div class="box">
            <div class="box-title">Payment Summary</div>
            <table class="mini">
              <tr><td>School Fees</td><td class="r">${money(paidSchool)}</td></tr>
              <tr><td>ICT / Portal Fee</td><td class="r">${money(paidIct)}</td></tr>
              <tr class="total"><td>Total Paid</td><td class="r">${money(totalPaid)}</td></tr>
            </table>
          </div>
          <div class="note" style="margin-top:0">
            <b style="color:#1f2937">Note:</b><br>
            This statement is generated from the school's payment records and is valid only for the stated academic session and term.
            Voided payments are not included.
          </div>
        </div>

        <div class="grow"></div>
        <div style="margin-top:14px;display:flex;justify-content:space-between;align-items:flex-end;page-break-inside:avoid">
          <div class="sign-line">Accountant<span>${SCHOOL.name}</span></div>
          <div style="font-size:11px"><b>Date Printed</b><br>${today()}</div>
          ${seal('#6B0F1A')}
        </div>
        ${footer('#6B0F1A')}
      </div>`, win);
  }

  /* ================= TERM ACCOUNT SUMMARY =================
     The whole term on one A4 page: totals, how many pupils have paid,
     and a class-by-class table (expected, collected, outstanding).
     classes: [{ class_name, pupils, expected, paid, outstanding,
                 paid_count, partial_count, unpaid_count }]            */
  function termSummary({ termLabel, session, classFilter, totals, classes, win, showStatus = true }) {
    const S = showStatus; // paid / part / not-paid counts only make sense for one term
    const order = window.SCHOOL_CLASSES || [];
    const lvl = c => (window.classLevel ? window.classLevel(c) : c);
    const pos = c => { const i = order.findIndex(o => o === c || lvl(o) === c); return i < 0 ? 999 : i; };
    const rows = [...classes].sort((a, b) => pos(a.class_name) - pos(b.class_name) || a.class_name.localeCompare(b.class_name));
    const t = totals;
    const pct = (a, b) => (b > 0 ? Math.round(a / b * 100) : 0);
    const pupils = t.paid_count + t.partial_count + t.unpaid_count;
    const rate = pct(t.paid, t.expected);
    const bar = p => `<div style="height:6px;background:#e5e7eb;border-radius:3px;overflow:hidden;margin-top:3px"><div style="height:100%;width:${Math.min(100, p)}%;background:${p >= 80 ? '#16a34a' : p >= 50 ? '#d97706' : '#dc2626'}"></div></div>`;

    const table = rows.length ? `
      <table class="grid">
        <thead><tr>
          <th style="width:26px">S/N</th><th class="l">Class</th><th>Pupils</th>
          <th class="r">Expected (₦)</th><th class="r">Collected (₦)</th><th class="r">Outstanding (₦)</th>
          <th style="width:70px">Collected</th>${S ? '<th>Fully paid</th><th>Part paid</th><th>Not paid</th>' : ''}
        </tr></thead>
        <tbody>${rows.map((c, i) => { const p = pct(c.paid, c.expected); return `<tr>
          <td>${i + 1}</td><td class="l"><b>${esc(c.class_name)}</b></td><td>${c.pupils}</td>
          <td class="r">${money(c.expected)}</td><td class="r">${money(c.paid)}</td>
          <td class="r" style="color:${c.outstanding > 0 ? '#b91c1c' : 'inherit'};font-weight:700">${money(Math.max(c.outstanding, 0))}</td>
          <td><b>${p}%</b>${bar(p)}</td>
          ${S ? `<td>${c.paid_count}</td><td>${c.partial_count}</td><td>${c.unpaid_count}</td>` : ''}</tr>`; }).join('')}
        </tbody>
        <tfoot><tr style="font-weight:700;background:#fbf6ef;color:#6B0F1A">
          <td colspan="2" class="l" style="padding:7px 5px;border:1px solid #d6deeb">TOTAL</td>
          <td style="border:1px solid #d6deeb">${S ? pupils : rows.reduce((a, c) => a + c.pupils, 0)}</td>
          <td class="r" style="border:1px solid #d6deeb">${money(t.expected)}</td>
          <td class="r" style="border:1px solid #d6deeb">${money(t.paid)}</td>
          <td class="r" style="border:1px solid #d6deeb;color:#b91c1c">${money(Math.max(t.outstanding, 0))}</td>
          <td style="border:1px solid #d6deeb">${rate}%</td>
          ${S ? `<td style="border:1px solid #d6deeb">${t.paid_count}</td><td style="border:1px solid #d6deeb">${t.partial_count}</td><td style="border:1px solid #d6deeb">${t.unpaid_count}</td>` : ''}
        </tr></tfoot>
      </table>` : '<div class="empty">No fee records for this term yet.</div>';

    open(`Term Account Summary — ${termLabel}`, `
      <div class="sheet">
        ${header()}
        ${banner('Term Account Summary', classFilter ? `${classFilter} · fees expected, collected and outstanding` : 'Fees expected, collected and outstanding — all classes')}
        ${meta(session, termLabel)}
        <div class="kpis" style="grid-template-columns:repeat(4,1fr)">
          ${kpi('k-blue', 'coins', 'Total Expected', naira(t.expected))}
          ${kpi('k-green', 'check', 'Total Collected', naira(t.paid))}
          ${kpi('k-red', 'alert', 'Outstanding', naira(Math.max(t.outstanding, 0)))}
          ${kpi('k-amber', 'users', 'Collection Rate', rate + '%')}
        </div>
        ${table}
        <div class="grow"></div>
        <div class="lower">
          ${S ? `<div class="box">
            <div class="box-title">Payment Status of Pupils</div>
            <table class="mini">
              <tr><th>Status</th><th class="r">Pupils</th><th class="r">Share</th></tr>
              <tr><td>${pill('paid')} Fully paid</td><td class="r">${t.paid_count}</td><td class="r">${pct(t.paid_count, pupils)}%</td></tr>
              <tr><td>${pill('partial')} Part payment</td><td class="r">${t.partial_count}</td><td class="r">${pct(t.partial_count, pupils)}%</td></tr>
              <tr><td>${pill('unpaid')} Not paid</td><td class="r">${t.unpaid_count}</td><td class="r">${pct(t.unpaid_count, pupils)}%</td></tr>
              <tr class="total"><td>Total pupils</td><td class="r">${pupils}</td><td class="r">100%</td></tr>
            </table>
          </div>` : '<div></div>'}
          ${signBlock('Accountant / Bursar')}
        </div>
        <p class="note">Amounts are this term's fees after any discounts, and payments recorded on the school system up to the date printed.</p>
        ${footer()}
      </div>`, win);
  }

  /* ================= DAILY / WEEKLY ACCOUNT ================= */
  // { from, to, opening, closing, days, payments, expenses, preparedBy, seal:{stamp,image}, win }
  function account({ from, to, opening, closing, days, payments, expenses, preparedBy, seal, win }) {
    payments = payments || []; expenses = expenses || []; days = days || []; seal = seal || {};
    const one = from === to;
    const mon = d => { const t = new Date(d + 'T00:00:00Z'); return new Date(t.getTime() - ((t.getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10); };
    const week = !one && from === mon(from) && new Date(to + 'T00:00:00Z') - new Date(from + 'T00:00:00Z') <= 6 * 864e5;
    const title = one ? 'Daily Account' : week ? 'Weekly Account' : 'Account Statement';
    const long = d => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const short = d => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
    const period = one ? long(from) : `${dateStr(from)} – ${dateStr(to)}`;
    const now = new Date();
    const printed = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ', ' + now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const signedN = n => (n < 0 ? '−₦' : '₦') + money(Math.abs(n));
    const sum = l => l.reduce((s, x) => s + Number(x.amount), 0);
    const inn = sum(payments), out = sum(expenses);
    const groupBy = (l, k) => Object.entries(l.reduce((o, x) => { o[x[k]] = (o[x[k]] || 0) + Number(x.amount); return o; }, {})).sort((a, b) => b[1] - a[1]);
    const miniTable = (name, rows) => `<div class="box"><div class="box-title">${name}</div><table class="mini"><tbody>
      ${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r">${naira(v)}</td></tr>`).join('') || '<tr><td colspan="2">—</td></tr>'}</tbody></table></div>`;

    let run = opening;
    const dayRows = days.map(d => { const b = run; run = b + d.in - d.out; return { ...d, b, e: run }; });
    const date = one ? '' : '<th>Date</th>';

    open(`${title} — ${period}`, `
      <style>
        .acct h2 { margin:14px 0 4px; font-size:13px; color:var(--navy); text-transform:uppercase; letter-spacing:.04em; }
        .acct .two { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-top:8px; }
        .acct .sum { margin-top:12px; border:1.5px solid var(--navy); border-radius:6px; padding:9px 12px; font-size:12.5px; text-align:center; background:var(--soft); }
        .acct .signs { margin-top:16px; display:grid; grid-template-columns:1fr 1.3fr 1fr; gap:14px; align-items:end; page-break-inside:avoid; }
        .acct .sg { font-size:11px; }
        .acct .sg .ln { border-top:1.5px solid var(--ink); padding-top:4px; font-weight:700; }
        .acct .sg span { display:block; color:var(--muted); font-weight:400; }
        .acct .seal { position:relative; width:210px; height:140px; margin:0 auto 4px; }
        .acct .seal img { position:absolute; object-fit:contain; }
        .acct .seal .st { inset:0; width:100%; height:100%; }
        .acct .seal .sig { left:40%; width:40%; top:22%; height:27%; }
        .acct .seal .dt { position:absolute; left:43%; width:36%; top:48%; text-align:center; white-space:nowrap; font-family:'Segoe Script','Brush Script MT',cursive; font-size:11px; font-weight:700; color:#1e28be; transform:rotate(-3deg); }
      </style>
      <div class="sheet acct">
        ${header()}
        ${banner(title, period)}
        <div class="meta"><div>${icon('cal', 22)}<div><small>${one ? 'Date' : 'Period'}</small><b>${esc(period)}</b></div></div>
          <div>${icon('user', 22)}<div><small>Prepared by</small><b>${esc(preparedBy || '—')}</b></div></div>
          <div>${icon('print', 22)}<div><small>Printed</small><b>${esc(printed)}</b></div></div></div>
        <div class="kpis" style="grid-template-columns:repeat(4,1fr)">
          ${kpi('k-blue', 'coins', 'Balance Brought Forward', signedN(opening))}
          ${kpi('k-green', 'check', `Money In (${payments.length})`, naira(inn))}
          ${kpi('k-amber', 'alert', `Money Out (${expenses.length})`, naira(out))}
          ${kpi(closing < 0 ? 'k-red' : 'k-blue', 'coins', 'Balance Carried Forward', signedN(closing))}
        </div>

        <h2>A. Money Received</h2>
        <table class="grid"><thead><tr><th>S/N</th>${date}<th class="l">Student</th><th>Adm. No.</th><th>Class</th><th>Payment For</th><th>Paid By</th><th>Ref.</th><th class="r">Amount (₦)</th></tr></thead>
          <tbody>${payments.map((p, i) => `<tr><td>${i + 1}</td>${one ? '' : `<td>${short(p.date)}</td>`}<td class="l">${esc(p.full_name)}</td><td>${esc(p.admission_no)}</td><td>${esc(p.class_name)}</td><td>${esc(p.purpose)}</td><td>${esc(p.method)}</td><td>${esc(p.reference)}</td><td class="r">${money(p.amount)}</td></tr>`).join('')
            || `<tr><td colspan="${one ? 8 : 9}" class="empty">No money received.</td></tr>`}
            <tr class="total"><td colspan="${one ? 7 : 8}" class="r"><b>Total received</b></td><td class="r"><b>${money(inn)}</b></td></tr></tbody></table>
        ${payments.length ? `<div class="two">${miniTable('By purpose', groupBy(payments, 'purpose'))}${miniTable('By method of payment', groupBy(payments, 'method'))}</div>` : ''}

        <h2>B. Money Spent</h2>
        <table class="grid"><thead><tr><th>S/N</th>${date}<th>Type</th><th class="l">Details</th><th>Paid To</th><th>Account / How Paid</th><th class="r">Amount (₦)</th></tr></thead>
          <tbody>${expenses.map((e, i) => `<tr><td>${i + 1}</td>${one ? '' : `<td>${short(e.date)}</td>`}<td>${esc(e.type)}</td><td class="l">${esc(e.details)}</td><td>${esc(e.paid_to)}</td><td>${esc(e.account)}</td><td class="r">${money(e.amount)}</td></tr>`).join('')
            || `<tr><td colspan="${one ? 6 : 7}" class="empty">No money spent.</td></tr>`}
            <tr class="total"><td colspan="${one ? 5 : 6}" class="r"><b>Total spent</b></td><td class="r"><b>${money(out)}</b></td></tr></tbody></table>
        ${expenses.length ? `<div class="two">${miniTable('By type', groupBy(expenses, 'type'))}<div></div></div>` : ''}

        ${one ? '' : `<h2>C. Day by Day</h2>
        <table class="grid"><thead><tr><th class="l">Date</th><th class="r">Brought Forward (₦)</th><th class="r">Money In (₦)</th><th class="r">Money Out (₦)</th><th class="r">Balance (₦)</th></tr></thead>
          <tbody>${dayRows.map(d => `<tr><td class="l">${new Date(d.date + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}</td><td class="r">${signedN(d.b).replace('₦', '')}</td><td class="r">${money(d.in)}</td><td class="r">${money(d.out)}</td><td class="r"><b>${signedN(d.e).replace('₦', '')}</b></td></tr>`).join('')}</tbody></table>`}

        <div class="sum">Balance brought forward <b>${signedN(opening)}</b> + money received <b>${naira(inn)}</b> − money spent <b>${naira(out)}</b> = balance carried forward <b>${signedN(closing)}</b></div>
        <p class="note">Money received is every payment recorded on the school website for these dates (cancelled payments are left out). Money spent is every entry on the website's Expenses page for these dates. The balance starts from zero on the first day the website has records.</p>
        <div class="grow"></div>
        <div class="signs">
          <div class="sg"><div style="height:34px"></div><div class="ln">Prepared by<span>${esc(preparedBy || '')}</span></div></div>
          <div class="sg">${seal.stamp ? `<div class="seal"><img class="st" src="${seal.stamp}" alt="School stamp">${seal.image ? `<img class="sig" src="${seal.image}" alt="Head Teacher's signature">` : ''}<span class="dt">${now.toLocaleDateString('en-GB')}</span></div>` : '<div style="height:34px"></div>'}<div class="ln">Checked by<span>Head Teacher</span></div></div>
          <div class="sg"><div style="height:34px"></div><div class="ln">Approved by<span>Proprietor</span></div></div>
        </div>
        ${footer()}
      </div>`, win);
  }

  /* Session Account (A4): the whole year of one session — terms, months,
     breakdowns, the sum line and the three signatures. */
  function sessionAccount({ session, opening, closing, totals, terms, months, preparedBy, seal, win }) {
    seal = seal || {}; totals = totals || {}; terms = terms || {}; months = months || [];
    const now = new Date();
    const printed = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ', ' + now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const signedN = n => (n < 0 ? '−₦' : '₦') + money(Math.abs(n));
    const plain = n => (n < 0 ? '−' : '') + money(Math.abs(n));
    const sorted = o => Object.entries(o || {}).sort((a, b) => b[1] - a[1]);
    const miniTable = (name, rows) => `<div class="box"><div class="box-title">${name}</div><table class="mini"><tbody>
      ${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r">${naira(v)}</td></tr>`).join('') || '<tr><td colspan="2">—</td></tr>'}</tbody></table></div>`;
    const TERMS = [['term1', 'First Term'], ['term2', 'Second Term'], ['term3', 'Third Term']];
    const inn = totals.in || 0, out = totals.out || 0;
    const title = 'Session Account';
    const sub = `${session} Academic Session`;

    open(`${title} — ${session}`, `
      <style>
        .acct h2 { margin:14px 0 4px; font-size:13px; color:var(--navy); text-transform:uppercase; letter-spacing:.04em; }
        .acct .two { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-top:8px; }
        .acct .sum { margin-top:12px; border:1.5px solid var(--navy); border-radius:6px; padding:9px 12px; font-size:12.5px; text-align:center; background:var(--soft); }
        .acct .signs { margin-top:16px; display:grid; grid-template-columns:1fr 1.3fr 1fr; gap:14px; align-items:end; page-break-inside:avoid; }
        .acct .sg { font-size:11px; }
        .acct .sg .ln { border-top:1.5px solid var(--ink); padding-top:4px; font-weight:700; }
        .acct .sg span { display:block; color:var(--muted); font-weight:400; }
        .acct .seal { position:relative; width:210px; height:140px; margin:0 auto 4px; }
        .acct .seal img { position:absolute; object-fit:contain; }
        .acct .seal .st { inset:0; width:100%; height:100%; }
        .acct .seal .sig { left:40%; width:40%; top:22%; height:27%; }
        .acct .seal .dt { position:absolute; left:43%; width:36%; top:48%; text-align:center; white-space:nowrap; font-family:'Segoe Script','Brush Script MT',cursive; font-size:11px; font-weight:700; color:#1e28be; transform:rotate(-3deg); }
      </style>
      <div class="sheet acct">
        ${header()}
        ${banner(title, sub)}
        <div class="meta"><div>${icon('cal', 22)}<div><small>Session</small><b>${esc(session)}</b></div></div>
          <div>${icon('user', 22)}<div><small>Prepared by</small><b>${esc(preparedBy || '—')}</b></div></div>
          <div>${icon('print', 22)}<div><small>Printed</small><b>${esc(printed)}</b></div></div></div>
        <div class="kpis" style="grid-template-columns:repeat(4,1fr)">
          ${kpi('k-blue', 'coins', 'Balance Brought Forward', signedN(opening))}
          ${kpi('k-green', 'check', `Money In (${totals.count || 0})`, naira(inn))}
          ${kpi('k-amber', 'alert', `Money Out (${totals.out_count || 0})`, naira(out))}
          ${kpi(closing < 0 ? 'k-red' : 'k-blue', 'coins', 'Balance Carried Forward', signedN(closing))}
        </div>

        <h2>A. Term by Term</h2>
        <table class="grid"><thead><tr><th class="l">Term</th><th>Payments</th><th class="r">Money In (₦)</th><th>Expenses</th><th class="r">Money Out (₦)</th><th class="r">Left Over (₦)</th></tr></thead>
          <tbody>${TERMS.map(([k, name]) => { const t = terms[k] || { in: 0, out: 0, count: 0, out_count: 0 }; return `<tr><td class="l">${name}</td><td>${t.count}</td><td class="r">${money(t.in)}</td><td>${t.out_count}</td><td class="r">${money(t.out)}</td><td class="r"><b>${plain(t.in - t.out)}</b></td></tr>`; }).join('')}
            <tr class="total"><td class="l"><b>Whole session</b></td><td><b>${totals.count || 0}</b></td><td class="r"><b>${money(inn)}</b></td><td><b>${totals.out_count || 0}</b></td><td class="r"><b>${money(out)}</b></td><td class="r"><b>${plain(inn - out)}</b></td></tr></tbody></table>

        <h2>B. Money Received</h2>
        <div class="two">${miniTable('By purpose', sorted(totals.by_purpose))}${miniTable('By method of payment', sorted(totals.by_method))}</div>
        <div class="two">${miniTable('By class', sorted(totals.by_class))}<div></div></div>

        <h2>C. Money Spent</h2>
        <div class="two">${miniTable('By type', sorted(totals.out_by_type))}<div></div></div>

        <h2>D. Month by Month</h2>
        <table class="grid"><thead><tr><th class="l">Month</th><th class="r">Money In (₦)</th><th class="r">Money Out (₦)</th><th class="r">Left Over (₦)</th></tr></thead>
          <tbody>${months.map(m => `<tr><td class="l">${new Date(m.month + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</td><td class="r">${money(m.in)}</td><td class="r">${money(m.out)}</td><td class="r">${plain(m.in - m.out)}</td></tr>`).join('')
            || '<tr><td colspan="4" class="empty">Nothing recorded for this session.</td></tr>'}</tbody></table>

        <div class="sum">Balance brought forward <b>${signedN(opening)}</b> + money received <b>${naira(inn)}</b> − money spent <b>${naira(out)}</b> = balance carried forward <b>${signedN(closing)}</b></div>
        <p class="note">Money received is every payment recorded on the school website for the ${esc(session)} session (cancelled payments are left out). Money spent is every entry on the website's Expenses page for the session. The balance brought forward is what was left from earlier sessions on the website, starting from zero.</p>
        <div class="grow"></div>
        <div class="signs">
          <div class="sg"><div style="height:34px"></div><div class="ln">Prepared by<span>${esc(preparedBy || '')}</span></div></div>
          <div class="sg">${seal.stamp ? `<div class="seal"><img class="st" src="${seal.stamp}" alt="School stamp">${seal.image ? `<img class="sig" src="${seal.image}" alt="Head Teacher's signature">` : ''}<span class="dt">${now.toLocaleDateString('en-GB')}</span></div>` : '<div style="height:34px"></div>'}<div class="ln">Checked by<span>Head Teacher</span></div></div>
          <div class="sg"><div style="height:34px"></div><div class="ln">Approved by<span>Proprietor</span></div></div>
        </div>
        ${footer()}
      </div>`, win);
  }

  window.RCA_PRINT = { prepare, outstanding, paid, statement, newPupils, termSummary, account, sessionAccount };
})();
