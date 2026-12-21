/* ============================================
   BANK STATEMENT READER — bank-statement-reader.js
   Royal Crystal Academy
   ============================================
   Turns a bank statement (CSV text, Excel sheet or copied table, as rows
   of cells) into a list of money that came IN. No page code here:
     RCA_STATEMENT.parseText(text)      -> rows of cells
     RCA_STATEMENT.detect(rows)         -> { header, columns } (best guess)
     RCA_STATEMENT.read(rows, guess)    -> { items, skipped, money_out, unsure }
   Dates are read day first (Nigerian banks), unless the file itself shows
   that the month comes first.
*/
(function () {
  const COLS = {
    date:        [/^(trans(action)?|txn|tran|posting|posted|entry)?\s*date/, /value\s*date/],
    credit:      [/credit|deposit|money\s*in|paid\s*in|lodg|inflow|^cr$/],
    debit:       [/debit|withdraw|money\s*out|paid\s*out|outflow|^dr$/],
    amount:      [/amount/],
    type:        [/^(type|dr\s*\/\s*cr|cr\s*\/\s*dr|d\s*\/\s*c|c\s*\/\s*d|indicator|direction)|(transaction|trans|txn)\s*type/],
    description: [/narration|narrative/, /description/, /remark|details|particular/, /sender|from|beneficiary/],
    reference:   [/ref|session\s*id|instrument|cheque\s*no/]
  };
  const text = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const head = v => text(v).toLowerCase().replace(/[₦().:*]/g, ' ').replace(/\s+/g, ' ').trim();

  function parseText(src) {
    src = String(src || '').replace(/^\uFEFF/, '');
    const first = src.split(/\r?\n/).filter(l => l.trim()).slice(0, 30).join('\n');
    const count = c => first.split(c).length - 1;
    // A copied table uses tabs even when its amounts are full of commas.
    const sep = count('\t') ? '\t' : [',', ';', '|'].sort((a, b) => count(b) - count(a))[0];
    const rows = [];
    let row = [], cell = '', quoted = false;
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (quoted) {
        if (c !== '"') cell += c;
        else if (src[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      }
      else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(c => text(c)));
  }

  // The heading row is the one that names a date and a money column.
  function detect(rows) {
    for (let i = 0; i < Math.min(rows.length, 60); i++) {
      const h = Array.from(rows[i] || [], head), columns = {}, taken = new Set();
      if (h.some(c => c.length > 60)) continue;
      // "type" before credit/debit, so a "Credit/Debit" or "Type" column is not taken for money
      const both = h.findIndex(c => /credit/.test(c) && /debit/.test(c));
      if (both >= 0) { columns.type = both; taken.add(both); }
      for (const key of ['credit', 'debit', 'type', 'amount', 'date', 'description', 'reference']) {
        if (columns[key] !== undefined) continue;
        for (const re of COLS[key]) {
          const at = h.findIndex((c, n) => c && !taken.has(n) && !/balance/.test(c) && re.test(c));
          if (at >= 0) { columns[key] = at; taken.add(at); break; }
        }
      }
      if (columns.date !== undefined && (columns.credit !== undefined || columns.amount !== undefined)) {
        if (columns.description === undefined && columns.reference !== undefined) {
          columns.description = columns.reference;
          delete columns.reference;
        }
        return { header: i, columns };
      }
    }
    return { header: -1, columns: {} };
  }

  // "₦45,500.00", "5,000.00 CR", "(2,000.00)", 45500
  function money(v) {
    if (typeof v === 'number') return { value: v, mark: '' };
    const s = text(v).toUpperCase().replace(/\s/g, ''), m = s.match(/\d[\d,]*(\.\d+)?/);
    if (!m) return null;
    const minus = /^\(.*\)$/.test(s) || /^(₦|NGN|N)?-/.test(s) || /-$/.test(s);
    return { value: Number(m[0].replace(/,/g, '')) * (minus ? -1 : 1), mark: /CR$/.test(s) ? 'CR' : /DR$/.test(s) ? 'DR' : '' };
  }

  const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
  function iso(y, m, d) {
    y = Number(y); m = Number(m); d = Number(d);
    if (y < 100) y += 2000;
    const t = new Date(Date.UTC(y, m - 1, d));
    return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
  }
  function day(v, monthFirst) {
    // Excel keeps real dates as a count of days
    if (typeof v === 'number') return v > 30000 && v < 80000 ? new Date((Math.floor(v) - 25569) * 864e5).toISOString().slice(0, 10) : null;
    const s = text(v);
    let m;
    if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))) return iso(m[1], m[2], m[3]);
    if ((m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4}|\d{2})(?!\d)/))) return monthFirst ? iso(m[3], m[1], m[2]) : iso(m[3], m[2], m[1]);
    if ((m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?[-\/ .,]*([a-z]{3})[a-z]*[-\/ .,]*(\d{4}|\d{2})(?!\d)/i))) return iso(m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, m[1]);
    if ((m = s.match(/^([a-z]{3})[a-z]*[-\/ .]*(\d{1,2})(?:st|nd|rd|th)?[, ]+(\d{4})/i))) return iso(m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, m[2]);
    return null;
  }

  function read(rows, guess) {
    const c = guess.columns, body = rows.slice(guess.header + 1), items = [];
    const parts = body.map(r => text(r[c.date]).match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.]\d{2,4}/)).filter(Boolean);
    const monthFirst = parts.some(p => Number(p[2]) > 12) && !parts.some(p => Number(p[1]) > 12);
    const minusSigns = c.amount !== undefined && body.some(r => (money(r[c.amount]) || { value: 0 }).value < 0);
    let skipped = 0, moneyOut = 0, unsure = false, last = null;
    for (const r of body) {
      const date = day(r[c.date], monthFirst);
      const desc = c.description === undefined ? '' : text(r[c.description]);
      if (!date) {
        // A long description can run on to the next line of the statement.
        const noMoney = ['credit', 'debit', 'amount'].every(k => c[k] === undefined || !text(r[c[k]]));
        if (!text(r[c.date]) && noMoney && desc) { if (last) last.description += ' ' + desc; }
        else { if (text(r[c.date])) skipped++; last = null; }
        continue;
      }
      let amount = 0;
      if (c.credit !== undefined) {
        const m = money(r[c.credit]);
        amount = m ? Math.abs(m.value) : 0;
      } else {
        const m = money(r[c.amount]);
        if (m) {
          const kind = c.type === undefined ? '' : text(r[c.type]).toUpperCase();
          const out = m.value < 0 || m.mark === 'DR' || /^(D|DR|DEBIT)\b|WITHDRAW|\bOUT\b/.test(kind);
          const isIn = m.mark === 'CR' || /^(C|CR|CREDIT)\b|DEPOSIT|\bIN\b/.test(kind);
          if (!out && !isIn && !minusSigns) unsure = true;
          amount = out ? 0 : m.value;
        }
      }
      // Balance lines are not payments
      if (/^(opening|closing)\s+balance|(brought|carried)\s+forward|^b\/f\b/i.test(desc)) { last = null; continue; }
      if (!(amount > 0)) { moneyOut++; last = null; continue; }
      last = { date, amount: Math.round(amount * 100) / 100, description: desc, reference: c.reference === undefined ? '' : text(r[c.reference]) };
      items.push(last);
    }
    return { items, skipped, money_out: moneyOut, unsure };
  }

  window.RCA_STATEMENT = { parseText, detect, read };
})();
