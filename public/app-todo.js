/* ===== My to do: the tasks assigned to the person signed in, on their Overview and Employee pages ===== */
function todoItems() {
  let list;
  if (S && Array.isArray(S.tasks) && S.tasks.length) list = S.tasks.filter(k => k.assignee === ME.username && k.status !== 'done').map(k => ({ id: k.id, title: k.title, due: k.due || '', status: k.status, priority: k.priority, project: ((S.projects || []).find(p => p.id === k.projectId) || {}).name || '' }));
  else list = (HRME && HRME.todo) || [];
  const rank = k => (k.due && k.due < today ? 0 : k.due ? 1 : 2);
  return list.slice().sort((a, b) => rank(a) - rank(b) || (a.due || '9').localeCompare(b.due || '9') || (b.priority === 'high') - (a.priority === 'high') || a.title.localeCompare(b.title));
}
function todoCard() {
  const items = todoItems(); if (!items.length && !(S && S.tasks && S.tasks.length)) return '';
  if (!items.length) return `<section class="panel stack todo" aria-label="My to do"><h2>My to do</h2><p class="muted">Nothing is assigned to you right now.</p></section>`;
  const late = items.filter(k => k.due && k.due < today).length;
  const dueChip = k => !k.due ? '' : k.due < today ? `<span class="chip bad">Overdue ${esc(fmtDate(k.due))}</span>` : k.due === today ? '<span class="chip warn">Due today</span>' : `<span class="chip">Due ${esc(fmtDate(k.due))}</span>`;
  return `<section class="panel stack todo" aria-label="My to do"><div class="row" style="justify-content:space-between;align-items:baseline"><h2>My to do</h2><span class="muted small">${items.length} open${late ? ', ' + late + ' overdue' : ''}</span></div>
    ${items.slice(0, 12).map(k => `<div class="todorow"><button type="button" class="todobox" data-act="todoStatus" data-id="${esc(k.id)}" data-s="done" aria-label="Mark done: ${esc(k.title)}" title="Mark done"></button>
      <div class="grow"><div class="todotitle">${esc(k.title)}</div><div class="small muted">${esc(k.project || '')}${k.status === 'doing' ? ' · In progress' : k.status === 'review' ? ' · In review' : ''}</div></div>
      <div class="row" style="gap:6px;flex-wrap:nowrap">${k.priority === 'high' ? '<span class="chip acc">High</span>' : ''}${dueChip(k)}${k.status === 'todo' ? `<button type="button" class="btn ghost sm" data-act="todoStatus" data-id="${esc(k.id)}" data-s="doing">Start</button>` : ''}</div></div>`).join('')}
    ${items.length > 12 ? `<p class="small muted">And ${items.length - 12} more.</p>` : ''}</section>`;
}
const TODO_ACTIONS = {
  todoStatus: async b => { const ok = await op('myTaskStatus', { id: b.dataset.id, status: b.dataset.s }, b.dataset.s === 'done' ? 'Marked done' : 'Started'); if (ok && ME.hr && ME.empId) { await loadHrMe(); render(); } },
};
