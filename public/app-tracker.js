/* ===== Project tracker: tasks per project as a list, a board and a Gantt timeline ===== */
ui.tk = { proj: '', view: 'list', form: null, askDel: false, done: true }; ui.people = [];
const tkCan = () => isSales() || can('staff') || (!!ME.teams && !ME.acct);
const TK_ORDER = ['todo', 'doing', 'review', 'done'];
const TK_CLASS = { todo: '', doing: 'acc', review: 'warn', done: 'good' };
const TK_PRI_CLASS = { low: '', normal: '', high: 'bad' };
const tkPerson = u => { if (!u) return ''; const p = (ui.people || []).find(x => x.username === u); return p ? p.name : u; };
const tkInitials = u => { const n = tkPerson(u).trim(); if (!n) return ''; const w = n.split(/\s+/); return (w[0][0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase(); };
const tkOverdue = t => !!t.due && t.status !== 'done' && t.due < today;
const tkChip = st => `<span class="chip ${TK_CLASS[st] || ''}">${esc(TASK_STATUS[st] || st)}</span>`;
const tkProject = id => (S.projects || []).find(p => p.id === id);
const tkTasksOf = id => (S.tasks || []).filter(t => t.projectId === id);
function tkWho(u) { return u ? `<span class="tk-who" title="${esc(tkPerson(u))}">${esc(tkInitials(u) || '?')}</span>` : '<span class="muted small">Unassigned</span>'; }
function tkProgress(pct) { return `<div class="tk-prog" role="img" aria-label="${pct}% done"><i style="width:${pct}%"></i></div>`; }
function newTF(projectId, parentId) { return { id: '', projectId, parentId: parentId || '', title: '', assignee: '', status: 'todo', priority: 'normal', start: '', due: '', after: '', notes: '' }; }

/* ---- Task form ---- */
function tkForm() {
  const f = ui.tk.form, all = tkTasksOf(f.projectId), tops = all.filter(t => !t.parentId && t.id !== f.id && !all.some(c => c.parentId === f.id && c.id === t.id));
  const hasKids = f.id && all.some(c => c.parentId === f.id);
  const people = (ui.people || []).slice(); if (f.assignee && !people.some(p => p.username === f.assignee)) people.push({ username: f.assignee, name: f.assignee });
  const opts = (list, val) => list.map(([k, l]) => `<option value="${esc(k)}" ${val === k ? 'selected' : ''}>${esc(l)}</option>`).join('');
  return `<form class="panel stack" data-form="task" novalidate><h2>${f.id ? 'Edit task' : f.parentId ? 'New subtask' : 'New task'}</h2>
    <label class="f" for="tk-title">Task<input id="tk-title" value="${esc(f.title)}" data-bind="tk.form.title" placeholder="Send revised quotation" autocomplete="off"></label>
    <div class="grid2">
      <label class="f" for="tk-owner">Owner<select id="tk-owner" data-bind="tk.form.assignee"><option value="">Unassigned</option>${opts(people.map(p => [p.username, p.name]), f.assignee)}</select></label>
      <label class="f" for="tk-status">Status<select id="tk-status" data-bind="tk.form.status">${opts(Object.entries(TASK_STATUS), f.status)}</select></label>
      <label class="f" for="tk-start">Start date<input id="tk-start" type="date" value="${esc(f.start)}" data-bind="tk.form.start"></label>
      <label class="f" for="tk-due">Due date<input id="tk-due" type="date" value="${esc(f.due)}" data-bind="tk.form.due"></label>
      <label class="f" for="tk-pri">Priority<select id="tk-pri" data-bind="tk.form.priority">${opts(Object.entries(TASK_PRIORITY), f.priority)}</select></label>
      <label class="f" for="tk-after">Starts after<select id="tk-after" data-bind="tk.form.after"><option value="">Nothing, it can start any time</option>${opts(all.filter(t => t.id !== f.id).map(t => [t.id, (t.parentId ? '   ' : '') + t.title]), f.after)}</select></label>
      ${hasKids ? '' : `<label class="f" for="tk-parent">Part of<select id="tk-parent" data-bind="tk.form.parentId"><option value="">Main task</option>${opts(tops.map(t => [t.id, t.title]), f.parentId)}</select></label>`}</div>
    <label class="f" for="tk-notes">Notes<input id="tk-notes" value="${esc(f.notes)}" data-bind="tk.form.notes" placeholder="Optional"></label>
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
    <div class="row"><button class="btn" type="submit">Save task</button><button type="button" class="btn ghost" data-act="tkClose">Cancel</button>
      ${f.id && f.assignee && f.assignee !== ME.username ? `<button type="button" class="btn ghost" data-act="chatRemind" data-id="${f.id}">Remind ${esc(tkPerson(f.assignee).split(' ')[0])}</button>` : ''}
      ${f.id ? (ui.tk.askDel ? `<span class="small">Delete this task${hasKids ? ' and its subtasks' : ''}?</span><button type="button" class="btn danger sm" data-act="tkDoDelete" data-id="${f.id}">Delete</button><button type="button" class="btn ghost sm" data-act="tkNoDelete">Keep</button>` : '<button type="button" class="btn ghost sm" data-act="tkAskDelete">Delete</button>') : ''}</div></form>`;
}

/* ---- List ---- */
function tkListView(pid) {
  const r = projectTasks(S, pid), edit = tkCan(); let list = r.list; if (!ui.tk.done) list = list.filter(t => t.status !== 'done');
  if (!r.total) return '<div class="panel"><p class="muted" style="margin:0">No tasks yet. Add the first one to start planning this project.</p></div>';
  return `<div class="tblbox"><table style="min-width:760px"><thead><tr><th style="width:36px"></th><th>Task</th><th>Owner</th><th>Start</th><th>Due</th><th>Status</th><th></th></tr></thead><tbody>
    ${list.map(t => `<tr class="${t.status === 'done' ? 'tk-done' : ''}"><td>${edit ? `<button class="tk-check ${t.status === 'done' ? 'on' : ''}" data-act="tkToggle" data-id="${t.id}" aria-label="${t.status === 'done' ? 'Mark as not done' : 'Mark as done'}: ${esc(t.title)}">${t.status === 'done' ? '✓' : ''}</button>` : ''}</td>
      <td class="acct ${t.parentId ? 'ind' : ''}"><b>${esc(t.title)}</b> ${t.priority === 'high' ? '<span class="chip bad">High</span>' : ''}${t.notes ? `<div class="muted small">${esc(t.notes)}</div>` : ''}</td>
      <td>${tkWho(t.assignee)} <span class="small hide-s">${esc(tkPerson(t.assignee))}</span></td><td class="small">${t.start ? fmtDate(t.start) : '—'}</td>
      <td class="small ${tkOverdue(t) ? 'tk-late' : ''}">${t.due ? fmtDate(t.due) : '—'}${tkOverdue(t) ? ' · overdue' : ''}</td><td>${tkChip(t.status)}</td>
      <td class="r" style="white-space:nowrap">${edit ? `${t.parentId ? '' : `<button class="btn ghost sm" data-act="tkSub" data-id="${t.id}" aria-label="Add subtask to ${esc(t.title)}">+ Subtask</button> `}<button class="btn ghost sm" data-act="tkEdit" data-id="${t.id}">Edit</button>` : ''}</td></tr>`).join('')}
    </tbody></table></div>`;
}

/* ---- Board ---- */
function tkBoardView(pid) {
  const all = projectTasks(S, pid).list, edit = tkCan();
  if (!all.length) return '<div class="panel"><p class="muted" style="margin:0">No tasks yet. Add the first one to start planning this project.</p></div>';
  return `<div class="tk-board">${TK_ORDER.map((st, i) => { const col = all.filter(t => t.status === st);
    return `<section class="tk-col" aria-label="${TASK_STATUS[st]}"><h3>${TASK_STATUS[st]} <span class="chip">${col.length}</span></h3>
      ${col.map(t => { const par = t.parentId ? (all.find(x => x.id === t.parentId) || {}).title : '';
        return `<article class="tk-card ${tkOverdue(t) ? 'late' : ''}"><div class="tk-ct">${esc(t.title)}</div>${par ? `<div class="muted small">Part of ${esc(par)}</div>` : ''}
          <div class="tk-cm">${tkWho(t.assignee)}${t.due ? `<span class="small ${tkOverdue(t) ? 'tk-late' : 'muted'}">Due ${fmtDate(t.due)}</span>` : ''}${t.priority === 'high' ? '<span class="chip bad">High</span>' : ''}</div>
          ${edit ? `<div class="tk-ca"><button class="btn ghost sm" data-act="tkMove" data-id="${t.id}" data-to="${TK_ORDER[i - 1] || ''}" ${i === 0 ? 'disabled' : ''} aria-label="Move ${esc(t.title)} to ${i ? TASK_STATUS[TK_ORDER[i - 1]] : ''}">←</button><button class="btn ghost sm" data-act="tkEdit" data-id="${t.id}">Edit</button><button class="btn ghost sm" data-act="tkMove" data-id="${t.id}" data-to="${TK_ORDER[i + 1] || ''}" ${i === 3 ? 'disabled' : ''} aria-label="Move ${esc(t.title)} to ${i < 3 ? TASK_STATUS[TK_ORDER[i + 1]] : ''}">→</button></div>` : ''}</article>`; }).join('') || '<p class="muted small" style="margin:0">Nothing here</p>'}</section>`; }).join('')}</div>`;
}

/* ---- Gantt ---- */
const TK_BAR = { todo: 'var(--muted)', doing: 'var(--info)', review: 'var(--warn)', done: 'var(--good)' };
function tkGanttView(pid) {
  const list = projectTasks(S, pid).list;
  if (!list.length) return '<div class="panel"><p class="muted" style="margin:0">No tasks yet. Add the first one to start planning this project.</p></div>';
  const span = t => ({ a: t.start || t.due || '', b: t.due || t.start || '' }), dated = list.filter(t => t.start || t.due);
  if (!dated.length) return '<div class="panel"><p class="muted" style="margin:0">Give your tasks start and due dates to see them on the timeline.</p></div>' + tkListView(pid);
  let lo = dated.map(t => span(t).a).sort()[0], hi = dated.map(t => span(t).b).sort().pop();
  lo = addDays(lo, -2); hi = addDays(hi, 6);
  const n = daysBetween(lo, hi) + 1, dw = n > 150 ? 12 : n > 80 ? 20 : 28, lw = 230, rh = 38, hh = 50, W = n * dw;
  const idx = d => daysBetween(lo, d), parseD = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
  const dow0 = (parseD(lo).getDay() + 6) % 7;
  const months = []; for (let i = 0; i < n; i++) { const d = parseD(addDays(lo, i)), k = d.getFullYear() + '-' + d.getMonth(); if (!months.length || months[months.length - 1].k !== k) months.push({ k, from: i, label: d.toLocaleDateString('en-PH', { month: 'short', year: 'numeric' }), n: 0 }); months[months.length - 1].n++; }
  const step = dw >= 28 ? 1 : dw >= 20 ? 2 : 7;
  const days = []; for (let i = 0; i < n; i += step) { const d = parseD(addDays(lo, i)); days.push(`<span style="left:${i * dw}px;width:${dw * step}px">${d.getDate()}</span>`); }
  const grid = `background-image:linear-gradient(90deg,transparent 71.4286%,var(--rule) 71.4286%);background-size:${7 * dw}px 100%;background-position:${-dow0 * dw}px 0`;
  const pos = {}; list.forEach((t, r) => { if (t.start || t.due) { const s = span(t), x = idx(s.a) * dw, w = (idx(s.b) - idx(s.a) + 1) * dw; pos[t.id] = { x, w, y: r * rh + rh / 2 }; } });
  const rows = list.map((t, r) => { const p = pos[t.id];
    return `<div class="g-row ${t.parentId ? 'sub' : ''}" style="height:${rh}px"><div class="g-lab" style="width:${lw}px"><button class="g-name" data-act="tkEdit" data-id="${t.id}" title="${esc(t.title)}"${tkCan() ? '' : ' disabled'}>${esc(t.title)}</button>${tkWho(t.assignee)}</div>
      <div class="g-track" style="width:${W}px;${grid}">${p ? `<span class="g-bar ${tkOverdue(t) ? 'late' : ''}" style="left:${p.x + 1}px;width:${Math.max(p.w - 2, 6)}px;background:${TK_BAR[t.status]}" title="${esc(t.title)}: ${t.start ? fmtDate(t.start) : ''}${t.start && t.due ? ' to ' : ''}${t.due ? fmtDate(t.due) : ''} (${TASK_STATUS[t.status]})"></span>` : '<span class="g-none">No dates</span>'}</div></div>`; }).join('');
  let paths = ''; list.forEach(t => { const a = pos[t.after], b = pos[t.id]; if (!t.after || !a || !b) return; const x1 = a.x + a.w, y1 = a.y, x2 = b.x, y2 = b.y;
    paths += `<path d="${x2 >= x1 + 14 ? `M${x1} ${y1}H${x1 + 7}V${y2}H${x2 - 2}` : `M${x1} ${y1}H${x1 + 7}V${y1 + (y2 > y1 ? rh / 2 : -rh / 2)}H${x2 - 8}V${y2}H${x2 - 2}`}" fill="none" stroke="var(--info)" stroke-width="1.5"/><path d="M${x2} ${y2}l-6 -4v8z" fill="var(--info)"/>`; });
  const ti = idx(today), tline = ti >= 0 && ti < n ? `<div class="g-today" style="left:${lw + ti * dw + dw / 2}px;top:${hh}px"></div>` : '';
  return `<div class="gantt" role="region" aria-label="Timeline" tabindex="0"><div class="g-in" style="width:${lw + W}px">
    <div class="g-head" style="height:${hh}px"><div class="g-lab g-lh" style="width:${lw}px">Task</div><div class="g-hd" style="width:${W}px">${months.map(m => `<span class="g-m" style="left:${m.from * dw}px;width:${m.n * dw}px">${esc(m.label)}</span>`).join('')}<div class="g-days">${days.join('')}</div></div></div>
    ${rows}${tline}<svg class="g-dep" style="left:${lw}px;top:${hh}px" width="${W}" height="${list.length * rh}" aria-hidden="true">${paths}</svg></div></div>
    <p class="muted small" style="margin:0">Bars follow each task’s start and due dates. Blue arrows show which task must finish first. Select a task name to edit it.</p>`;
}

/* ---- Page ---- */
function trackerOverview() {
  const projects = (S.projects || []).filter(p => p.status === 'active' || p.status === 'hold'), me = ME.username;
  const mine = (S.tasks || []).filter(t => t.assignee === me && t.status !== 'done').sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  return `<section class="panel stack"><h2>My open tasks</h2>${mine.length ? `<div class="tblbox"><table style="min-width:560px"><thead><tr><th>Task</th><th>Project</th><th>Due</th><th>Status</th></tr></thead><tbody>${mine.map(t => { const p = tkProject(t.projectId);
      return `<tr><td class="acct"><a href="#tracker" data-act="tkOpen" data-id="${esc(t.projectId)}"><b>${esc(t.title)}</b></a></td><td>${esc(p ? p.name : '')}</td><td class="small ${tkOverdue(t) ? 'tk-late' : ''}">${t.due ? fmtDate(t.due) : '—'}${tkOverdue(t) ? ' · overdue' : ''}</td><td>${tkChip(t.status)}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="muted" style="margin:0">Nothing is assigned to you right now.</p>'}</section>
    <section class="stack"><h2 style="margin:0">Projects in progress</h2>${projects.length ? `<div class="tk-cards">${projects.map(p => { const r = projectTasks(S, p.id), nextDue = tkTasksOf(p.id).filter(t => t.status !== 'done' && t.due).map(t => t.due).sort()[0];
      return `<a class="tk-pcard" href="#tracker" data-act="tkOpen" data-id="${p.id}"><b>${esc(p.name)}</b><span class="muted small">${esc(p.customer || 'No customer')}</span>${tkProgress(r.pct)}<span class="small">${r.total ? `${r.done} of ${r.total} done` : 'No tasks yet'}${nextDue ? ` · next due ${fmtDate(nextDue)}` : ''}</span></a>`; }).join('')}</div>` : '<div class="panel"><p class="muted" style="margin:0">There are no projects in progress. Create one under Projects, then plan its tasks here.</p></div>'}</section>`;
}
function viewTracker() {
  const k = ui.tk, projects = (S.projects || []).slice().sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1) || a.name.localeCompare(b.name));
  if (k.proj && !tkProject(k.proj)) k.proj = '';
  const p = k.proj ? tkProject(k.proj) : null, r = p ? projectTasks(S, p.id) : null, edit = tkCan();
  const head = `<div class="pagehead"><div><h1>Project tracker</h1><p class="help">Tasks, owners, due dates and timeline for each job.</p></div></div>
    <div class="row"><label class="f" for="tk-proj" style="min-width:240px;max-width:420px;flex:1"><select id="tk-proj" aria-label="Project" data-bind="tk.proj" data-change="tkProj"><option value="">All projects and my tasks</option>${projects.map(x => `<option value="${x.id}" ${k.proj === x.id ? 'selected' : ''}>${esc(x.name)}${x.status !== 'active' ? ' (' + esc(PROJECT_STATUS[x.status] || x.status) + ')' : ''}</option>`).join('')}</select></label></div>`;
  if (!p) return head + trackerOverview();
  return head + `<section class="panel stack"><div class="row" style="justify-content:space-between"><div><b>${esc(p.name)}</b> ${pStatusChip(p.status)}<div class="muted small">${[p.customer && 'Customer: ' + esc(p.customer), p.manager && 'Lead: ' + esc(p.manager)].filter(Boolean).join(' · ') || 'No customer set'}</div></div>
      <div style="min-width:180px;flex:0 1 260px">${tkProgress(r.pct)}<div class="small muted">${r.total ? `${r.done} of ${r.total} tasks done (${r.pct}%)` : 'No tasks yet'}</div></div></div>
    <div class="row">${edit && !k.form ? '<button class="btn" data-act="tkNew">Add task</button>' : ''}
      <div class="seg" role="group" aria-label="View">${[['list', 'List'], ['board', 'Board'], ['gantt', 'Timeline']].map(([v, l]) => `<button type="button" data-act="tkView" data-v="${v}" aria-pressed="${k.view === v}">${l}</button>`).join('')}</div>
      ${k.view === 'list' ? `<label class="chk" for="tk-done"><input id="tk-done" type="checkbox" ${k.done ? 'checked' : ''} data-bind="tk.done" data-rerender="1"> Show finished tasks</label>` : ''}</div></section>
    ${k.form ? tkForm() : ''}${k.view === 'board' ? tkBoardView(p.id) : k.view === 'gantt' ? tkGanttView(p.id) : tkListView(p.id)}`;
}
async function loadPeople() { try { const j = await api('GET', '/api/people'); ui.people = j.people || []; render(); } catch (e) { /* the owner list is a convenience; owners can still be shown by username */ } }

const TK_ACTIONS = {
  tkOpen: (b, ev) => { if (ev && ev.preventDefault) ev.preventDefault(); ui.tk.proj = b.dataset.id; ui.tk.form = null; render(); window.scrollTo(0, 0); },
  tkView: b => { ui.tk.view = b.dataset.v; render(); },
  tkNew: () => { ui.err = ''; ui.tk.askDel = false; ui.tk.form = newTF(ui.tk.proj, ''); render(); },
  tkSub: b => { ui.err = ''; ui.tk.askDel = false; ui.tk.form = newTF(ui.tk.proj, b.dataset.id); render(); window.scrollTo(0, 0); },
  tkEdit: b => { const t = (S.tasks || []).find(x => x.id === b.dataset.id); if (!t) return; ui.err = ''; ui.tk.askDel = false; ui.tk.form = Object.assign({}, t); render(); window.scrollTo(0, 0); },
  tkClose: () => { ui.tk.form = null; ui.err = ''; ui.tk.askDel = false; render(); },
  tkAskDelete: () => { ui.tk.askDel = true; render(); },
  tkNoDelete: () => { ui.tk.askDel = false; render(); },
  tkDoDelete: async b => { if (await op('deleteTask', { id: b.dataset.id }, 'Task deleted')) { ui.tk.form = null; ui.tk.askDel = false; render(); } },
  tkToggle: b => { const t = (S.tasks || []).find(x => x.id === b.dataset.id); return t ? op('setTaskStatus', { id: t.id, status: t.status === 'done' ? 'todo' : 'done' }, t.status === 'done' ? 'Reopened' : 'Task done') : null; },
  tkMove: b => { if (!b.dataset.to) return; return op('setTaskStatus', { id: b.dataset.id, status: b.dataset.to }, 'Moved to ' + TASK_STATUS[b.dataset.to]); },
};
const TK_FORMS = {
  task: async () => { const f = ui.tk.form; if (await op('saveTask', { id: f.id, projectId: f.projectId, parentId: f.parentId, title: f.title, notes: f.notes, assignee: f.assignee, status: f.status, priority: f.priority, start: f.start, due: f.due, after: f.after }, 'Task saved')) { ui.tk.form = null; render(); } },
};

const TK_CHANGES = { tkProj: () => { ui.tk.form = null; ui.tk.askDel = false; ui.err = ''; render(); } };
