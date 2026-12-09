/* "Preview parent dashboard" (ICT Admin, Parent Accounts page).
   Pick any pupil and the parent dashboard opens in a new tab exactly as
   that child's parent sees it — view only, for 30 minutes. No account or
   password is created (POST /api/parent-accounts/preview). */
(function () {
  const main = document.getElementById('paMain');
  const u = window.CURRENT_USER || {};
  if (!main || !(u.roles || [u.role]).includes('ict_admin')) return;

  const bar = document.createElement('div');
  bar.className = 'pa-preview-bar';
  bar.innerHTML = '<div class="pa-preview-text"><strong>👁 Parent view</strong><span>See exactly what a parent sees — view only, no account needed.</span></div>' +
    '<button type="button" class="pa-preview-btn" id="ppPreviewBtn">Preview</button>';
  if (!document.getElementById('paPreviewCss')) {
    const st = document.createElement('style'); st.id = 'paPreviewCss';
    st.textContent = '.pa-preview-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:16px 24px 0;padding:12px 16px;background:#fff;border:1px solid #eadcdd;border-left:4px solid var(--color-primary,#6B0F1A);border-radius:12px;box-shadow:0 1px 3px rgba(0,0,0,.04)}' +
      '.pa-preview-text{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1 1 220px}.pa-preview-text strong{font-size:.92rem;color:#1f2937}.pa-preview-text span{font-size:.78rem;color:#6b7280}' +
      '.pa-preview-btn{background:var(--color-primary,#6B0F1A);color:#fff;border:0;border-radius:8px;padding:9px 18px;font-weight:600;font-size:.85rem;cursor:pointer;white-space:nowrap}.pa-preview-btn:hover{filter:brightness(1.1)}' +
      '@media(max-width:600px){.pa-preview-bar{margin:12px 12px 0}.pa-preview-btn{width:100%}}';
    document.head.appendChild(st);
  }
  main.parentNode.insertBefore(bar, main);

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  document.getElementById('ppPreviewBtn').addEventListener('click', async () => {
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.55);z-index:3000;display:flex;align-items:center;justify-content:center;padding:12px';
    ov.innerHTML = `<div style="background:#fff;border-radius:12px;max-width:480px;width:100%;max-height:85vh;display:flex;flex-direction:column;box-shadow:0 20px 50px rgba(0,0,0,.3)">
        <div style="padding:14px 16px;border-bottom:1px solid #e5e7eb">
          <h3 style="margin:0;font-size:1rem">Preview the parent dashboard</h3>
          <p style="margin:4px 0 10px;font-size:0.8rem;color:#6b7280">Choose a pupil. Their parent's dashboard opens in a new tab (view only, 30 minutes).</p>
          <input type="search" class="form-control" id="ppvSearch" placeholder="Type a pupil's name or class…">
        </div>
        <div id="ppvList" style="overflow:auto;padding:6px 8px"><p style="color:#9ca3af;padding:10px">Loading pupils…</p></div>
        <div style="padding:10px 16px;border-top:1px solid #e5e7eb;text-align:right"><button type="button" class="btn btn-outline" id="ppvClose">Close</button></div>
      </div>`;
    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.querySelector('#ppvClose').onclick = close;
    ov.addEventListener('click', e => { if (e.target === ov) close(); });

    let pupils = [];
    try { pupils = (await window.RCA_API.getStudents()).filter(s => s.status === 'active' || !s.status); } catch (e) { pupils = []; }
    pupils.sort((a, b) => String(a.class_name).localeCompare(String(b.class_name)) || a.full_name.localeCompare(b.full_name));
    const list = ov.querySelector('#ppvList');
    const draw = q => {
      q = (q || '').trim().toLowerCase();
      const hits = pupils.filter(p => !q || p.full_name.toLowerCase().includes(q) || String(p.class_name).toLowerCase().includes(q)).slice(0, 80);
      list.innerHTML = hits.length ? hits.map(p => `<button type="button" data-adm="${esc(p.admission_no)}" style="display:block;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid #f3f4f6;padding:10px 8px;cursor:pointer;font-size:0.88rem"><strong>${esc(p.full_name)}</strong> <span style="color:#6b7280">· ${esc(p.class_name)}</span></button>`).join('')
        : '<p style="color:#9ca3af;padding:10px">No pupil found.</p>';
    };
    draw('');
    ov.querySelector('#ppvSearch').addEventListener('input', e => draw(e.target.value));
    list.addEventListener('click', async e => {
      const btn = e.target.closest('[data-adm]');
      if (!btn) return;
      const win = window.open('about:blank', '_blank');   // opened now so phones don't block it
      try {
        const d = await window.RCA_API.call('/parent-accounts/preview', { method: 'POST', body: { admission_no: btn.dataset.adm } });
        const url = 'parent-portal.html#preview=' + encodeURIComponent(JSON.stringify({ token: d.token, user: d.user }));
        if (win) win.location.href = url; else window.location.href = url;
        close();
      } catch (err) {
        if (win) win.close();
        alert('Could not open the preview: ' + err.message);
      }
    });
  });
})();
