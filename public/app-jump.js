/* Quick jump (Ctrl+K or Cmd+K, or "/" outside a field): type part of a page name to open it, or press Enter on a search to look through invoices, bills, contacts, items and projects. */
(function () {
  let box = null;
  const close = () => { if (box) { box.remove(); box = null; } };
  const pages = () => {
    const out = []; try { (TABS || []).forEach(t => out.push({ k: t[0], l: t[1] })); } catch (e) { /* not signed in */ }
    return out;
  };
  function open() {
    if (!ME || ui.area === null || box) return;
    box = document.createElement('div'); box.className = 'jump-scrim'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Quick jump');
    box.innerHTML = '<div class="jump panel"><input class="jump-in" type="search" autocomplete="off" aria-label="Go to a page or search" placeholder="Go to a page, or search for a name, number or project"><ul class="jump-list" role="listbox"></ul><div class="small muted jump-hint">Up and down to choose, Enter to open, Esc to close</div></div>';
    document.body.appendChild(box);
    const inp = box.querySelector('input'), ul = box.querySelector('ul'); let sel = 0, items = [];
    const draw = () => {
      const q = inp.value.trim().toLowerCase(), all = pages();
      items = (q ? all.filter(p => p.l.toLowerCase().includes(q)) : all).slice(0, 8).map(p => ({ t: 'page', k: p.k, l: p.l }));
      if (q.length >= 2 && all.some(p => p.k === 'find')) items.push({ t: 'find', l: 'Search everything for “' + inp.value.trim() + '”' });
      if (sel >= items.length) sel = Math.max(0, items.length - 1);
      ul.innerHTML = items.length ? items.map((it, i) => '<li role="option" aria-selected="' + (i === sel) + '" class="' + (i === sel ? 'on' : '') + '" data-i="' + i + '">' + esc(it.l) + (it.t === 'page' ? '<span class="small muted"> page</span>' : '') + '</li>').join('') : '<li class="muted">Nothing matches.</li>';
    };
    const run = it => {
      if (!it) return; const v = inp.value.trim(); close();
      if (it.t === 'page') { location.hash = it.k; go(it.k); } else { ui.fq = v; location.hash = 'find'; go('find'); render(); }
    };
    inp.addEventListener('input', () => { sel = 0; draw(); });
    inp.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); draw(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); }
      else if (e.key === 'Enter') { e.preventDefault(); run(items[sel]); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
    });
    ul.addEventListener('click', e => { const li = e.target.closest('li[data-i]'); if (li) run(items[Number(li.dataset.i)]); });
    box.addEventListener('mousedown', e => { if (e.target === box) close(); });
    draw(); inp.focus();
  }
  document.addEventListener('keydown', e => {
    const k = (e.key || '').toLowerCase(), t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    if ((e.ctrlKey || e.metaKey) && k === 'k') { e.preventDefault(); box ? close() : open(); }
    else if (k === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); open(); }
  });
})();
