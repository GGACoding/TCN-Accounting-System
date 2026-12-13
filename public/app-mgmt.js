/* ===== Management: a one-page summary of the books, and a per-client log of what the team has done =====
   For administrators and for owners or auditors (viewer logins with accounting access). Read only. */
const mgOverviewOn = () => !!ME && (ME.role === 'admin' || (modOn('mgmt', 'mgmt') && !(ME.mods && Array.isArray(ME.mods.acct)))); // the overview sums the whole books, so it needs every Accounting module
const mgActivityOn = () => !!ME && (ME.role === 'admin' || modOn('mgmt', 'mgact'));
const canManage = () => !!ME && (ME.role === 'admin' || (ME.role === 'management' && !!ME.acct && (mgOverviewOn() || mgActivityOn())));
const NAV_MGMT = [['', [['mgmt', 'Overview', 'chart'], ['mgact', 'Client activity', 'list']]]];
ui.mg = { layout: null, edit: false, q: '', party: '', kinds: '', user: '', rows: [], more: false, busy: false, meta: null, recent: null, err: '', tok: 0 };

const MG_KINDS = [['', 'Everything'], ['invoice,bill,payment,journal', 'Money'], ['order', 'Orders'], ['task', 'Tasks'], ['project,contact', 'Projects and contacts']];
const MG_ICON = { invoice: 'sales', bill: 'inbox', payment: 'cash', order: 'tool', task: 'list', project: 'flag', contact: 'people', journal: 'book' };
const MG_NAME = { invoice: 'Invoice', bill: 'Bill', payment: 'Payment', order: 'Order', task: 'Task', project: 'Project', contact: 'Contact', journal: 'Journal' };

/* ---- Overview ---- */
const mgStat = (l, v, s, cls) => `<div class="stat"><div class="label">${esc(l)}</div><div class="v ${cls || ''}">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
function mgPnl() {
  const ym = today.slice(0, 7), pm = ymAdd(ym, -1), cols = [['This month', ym + '-01', today], ['Last month', pm + '-01', monthEnd(pm)], ['Year to date', today.slice(0, 4) + '-01-01', today]];
  const r = cols.map(c => incomeStatement(S, c[1], c[2]));
  const line = (l, f, strong) => `<tr${strong ? ' class="tot"' : ''}><td>${l}</td>${r.map(x => `<td class="num">${strong ? '<b>' + num(f(x)) + '</b>' : num(f(x))}</td>`).join('')}</tr>`;
  return `<div class="tblbox"><table style="min-width:420px"><thead><tr><th>Profit and loss</th>${cols.map(c => `<th class="r">${c[0]}</th>`).join('')}</tr></thead><tbody>
    ${line('Revenue', x => x.totalRevenue)}${line('Cost of sales', x => x.totalCost)}${line('Gross profit', x => x.gross, true)}${line('Operating expenses', x => x.totalExpenses - x.totalCost)}${line('Net income', x => x.net, true)}</tbody></table></div>`;
}
function mgBudget() {
  const B = budgetReport(S).filter(r => r.budgetCost || r.budgetRevenue);
  if (!B.length) return '<p class="muted" style="margin:0">No project budgets yet. Open a project and choose Budget to add one, and it will show here against the actual figures.</p>';
  const tot = k => B.reduce((n, r) => n + r[k], 0);
  return `<div class="tblbox"><table style="min-width:760px"><thead><tr><th>Project</th><th class="r">Cost budget</th><th class="r">Actual cost</th><th>Used</th><th class="r">Revenue budget</th><th class="r">Actual revenue</th><th class="r">Margin</th></tr></thead><tbody>
    ${B.map(r => { const u = r.costUsed, cls = u === null ? '' : u > 100 ? 'bad' : u >= 90 ? 'warn' : '';
      return `<tr><td>${esc(r.project)}${cls === 'bad' ? ' <span class="chip bad">Over budget</span>' : ''}</td><td class="num">${r.budgetCost ? num(r.budgetCost) : ''}</td><td class="num">${num(r.cost)}</td>
        <td>${u === null ? '' : `<span class="mg-bar ${cls}" role="img" aria-label="${u}% of the cost budget used"><i style="width:${Math.min(100, u)}%"></i></span> <span class="small">${u}%</span>`}</td>
        <td class="num">${r.budgetRevenue ? num(r.budgetRevenue) : ''}</td><td class="num">${num(r.revenue)}</td><td class="num">${num(r.margin)}</td></tr>`; }).join('')}
    <tr class="tot"><td><b>All budgeted projects</b></td><td class="num"><b>${num(tot('budgetCost'))}</b></td><td class="num"><b>${num(tot('cost'))}</b></td><td></td><td class="num"><b>${num(tot('budgetRevenue'))}</b></td><td class="num"><b>${num(tot('revenue'))}</b></td><td class="num"><b>${num(tot('margin'))}</b></td></tr></tbody></table></div>`;
}
function mgForecast() {
  const F = cashForecast(S, today), w0 = F.weeks[0], fd = iso => fmtDate(iso).replace(/,? \d{4}$/, '');
  const head = F.goesNegative ? `<p class="err" style="margin:0" role="status">On what is due and set to repeat, cash would run short in the week of <b>${fd(F.goesNegative.from)}</b>. Lowest point: <b>${money(F.lowest.balance)}</b>.</p>`
    : `<p class="muted" style="margin:0" role="status">On what is due and set to repeat, cash stays above zero. Lowest point: <b>${money(F.lowest.balance)}</b> in the week of ${fd(F.lowest.from)}.</p>`;
  return head + `<div class="tblbox"><table style="min-width:520px"><thead><tr><th>Week of</th><th class="r">Expected in</th><th class="r">Expected out</th><th class="r">Cash at week end</th></tr></thead><tbody>
    <tr><td><b>Today</b> <span class="small muted">cash and bank</span></td><td></td><td></td><td class="num"><b>${num(F.cash)}</b></td></tr>
    ${F.weeks.map((w, i) => `<tr><td>${fd(w.from)}${i === 0 && (F.overdueIn || F.overdueOut) ? ' <span class="small muted">includes overdue</span>' : ''}</td><td class="num">${w.in + w.repeatIn ? num(w.in + w.repeatIn) : ''}</td><td class="num">${w.out + w.repeatOut ? num(w.out + w.repeatOut) : ''}</td><td class="num ${w.balance < 0 ? 'bad' : ''}">${num(w.balance)}</td></tr>`).join('')}
    <tr class="tot"><td><b>13 weeks</b></td><td class="num"><b>${num(F.totalIn)}</b></td><td class="num"><b>${num(F.totalOut)}</b></td><td></td></tr></tbody></table></div>
    <p class="small muted" style="margin:0">Uses unpaid invoices and bills by due date (overdue ones are placed in the first week), and repeating invoices and bills that are set up. Payroll, tax payments and anything not yet entered are not included.${F.laterIn || F.laterOut ? ' Due after 13 weeks: ' + money(F.laterIn) + ' to collect, ' + money(F.laterOut) + ' to pay.' : ''}</p>`;
}
function mgAging(D) {
  const row = (l, a) => `<tr><td>${l}</td><td class="num">${num(a.current)}</td><td class="num">${num(a.d30)}</td><td class="num">${num(a.d60)}</td><td class="num">${num(a.d90)}</td><td class="num">${num(a.over)}</td><td class="num"><b>${num(a.all)}</b></td></tr>`;
  return `<div class="tblbox"><table style="min-width:560px"><thead><tr><th>Who owes what</th><th class="r">Not yet due</th><th class="r">1 to 30 late</th><th class="r">31 to 60</th><th class="r">61 to 90</th><th class="r">Over 90</th><th class="r">Total</th></tr></thead><tbody>${row('Customers owe us', D.arAge)}${row('We owe suppliers', D.apAge)}</tbody></table></div>`;
}
function mgTeam() {
  const tasks = S.tasks || [], open = tasks.filter(t => t.status !== 'done'), late = open.filter(t => t.due && t.due < today), by = new Map();
  open.forEach(t => { const k = t.assignee || '', r = by.get(k) || { n: 0, late: 0 }; r.n++; if (t.due && t.due < today) r.late++; by.set(k, r); });
  const people = Array.from(by.entries()).sort((a, b) => b[1].n - a[1].n).slice(0, 7);
  const ps = Object.keys(PROJECT_STATUS).map(k => [PROJECT_STATUS[k], (S.projects || []).filter(p => (p.status || 'active') === k).length]).filter(x => x[1]);
  return `<section class="panel stack"><h2>Team and projects</h2>
    <p style="margin:0"><b>${open.length}</b> open task${open.length === 1 ? '' : 's'}${late.length ? `, <span class="chip bad">${late.length} overdue</span>` : ''}${ps.length ? ' · ' + ps.map(x => x[1] + ' ' + x[0].toLowerCase()).join(', ') : ''}</p>
    ${people.length ? `<div class="stack" style="gap:6px">${people.map(([u, r]) => `<div class="row" style="justify-content:space-between"><span>${esc(u ? tkPerson(u) : 'Not assigned')}</span><span class="small muted">${r.n} open${r.late ? ` · <b style="color:var(--bad)">${r.late} overdue</b>` : ''}</span></div>`).join('')}</div>` : '<p class="muted" style="margin:0">No open tasks.</p>'}</section>`;
}
function mgPipeline() {
  const O = S.orders || [], pick = k => O.filter(o => o.kind === k && o.status === 'open'), sum = l => l.reduce((n, o) => n + (o.total || 0), 0);
  const row = (l, k) => { const a = pick(k); return `<div class="row" style="justify-content:space-between"><span>${l}</span><span class="small muted">${a.length} open${a.length ? ' · <b>' + money(sum(a)) + '</b>' : ''}</span></div>`; };
  return `<section class="panel stack"><h2>Open orders</h2><div class="stack" style="gap:6px">${row('Quotations', 'quote')}${row('Sales orders', 'so')}${row('Job orders', 'jo')}${row('Purchase orders', 'po')}</div></section>`;
}
function mgEvent(r, showClient) {
  const t = new Date(r.at), time = r.seed ? 'earlier record' : t.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });
  return `<li class="mg-ev k-${esc(r.kind)}"><span class="mg-ic" aria-hidden="true" title="${esc(MG_NAME[r.kind] || '')}">${icon(MG_ICON[r.kind] || 'list')}</span>
    <div class="mg-body"><p class="mg-t">${esc(r.text)}</p><p class="mg-m">${r.user_name ? 'by <b>' + esc(r.user_name) + '</b> · ' : ''}${esc(time)}${showClient && r.party ? ' · ' + esc(r.party) : ''}${r.project ? ' · ' + esc(r.project) : ''}</p></div>${r.amount ? `<b class="mg-amt">${money(r.amount)}</b>` : ''}</li>`;
}
/* The overview is a set of cards. Each person chooses which ones to show and in what order; the choice is saved on the server for that login. */
const MG_WIDGETS = [
  ['cash', 'Cash and bank', 'stat'], ['ar', 'Customers owe us', 'stat'], ['ap', 'We owe suppliers', 'stat'], ['net', 'Net income, year to date', 'stat'],
  ['alerts', 'Alerts: overdue and due soon', 'card'], ['budget', 'Budget against actual', 'card'], ['pnl', 'Profit and loss', 'card'], ['trend', 'Money in and out', 'card'],
  ['aging', 'Who owes what', 'card'], ['forecast', 'Cash forecast, next 13 weeks', 'card'], ['team', 'Team and projects', 'card'], ['orders', 'Open orders', 'card'], ['activity', 'Latest team activity', 'card'],
];
const MG_IDS = MG_WIDGETS.map(w => w[0]);
const mgLayout = () => (Array.isArray(ui.mg.layout) ? ui.mg.layout.filter(id => MG_IDS.includes(id)) : MG_IDS);
function mgRender(id, D, ytd) {
  const rc = ui.mg.recent;
  switch (id) {
    case 'cash': return mgStat('Cash and bank', money(D.cash), '', D.cash < 0 ? 'bad' : '');
    case 'ar': return mgStat('Customers owe us', money(D.ar), D.overdueTotal ? money(D.overdueTotal) + ' overdue' : 'Nothing overdue');
    case 'ap': return mgStat('We owe suppliers', money(D.ap), D.billsDue.length ? D.billsDue.length + ' due within 7 days' : 'Nothing due this week');
    case 'net': return mgStat('Net income, year to date', money(ytd.net), 'Revenue ' + money(ytd.totalRevenue));
    case 'alerts': return dashAlerts(D);
    case 'budget': return `<section class="panel stack"><div class="row" style="justify-content:space-between"><h2>Budget against actual</h2><a class="btn ghost sm" href="#reports">Open reports</a></div>${mgBudget()}</section>`;
    case 'pnl': return `<section class="panel stack"><h2>Profit and loss</h2>${mgPnl()}</section>`;
    case 'trend': return `<section class="panel stack"><h2>Money in and out</h2>${trendChart(D)}</section>`;
    case 'forecast': return `<section class="panel stack"><h2>Cash forecast, next 13 weeks</h2>${mgForecast()}</section>`;
    case 'aging': return `<section class="panel stack"><h2>Who owes what</h2>${mgAging(D)}</section>`;
    case 'team': return mgTeam();
    case 'orders': return mgPipeline();
    case 'activity': return `<section class="panel stack"><div class="row" style="justify-content:space-between"><h2>Latest team activity</h2><a class="btn ghost sm" href="#mgact">All client activity</a></div>
      ${rc === null ? '<p class="muted" style="margin:0">Loading…</p>' : rc.length ? `<ul class="mg-list">${rc.map(r => mgEvent(r, true)).join('')}</ul>` : '<p class="muted" style="margin:0">Nothing recorded yet. New work from now on appears here with who did it.</p>'}</section>`;
  }
  return '';
}
function mgCustomize() {
  const on = mgLayout(), order = on.concat(MG_IDS.filter(id => !on.includes(id))), kind = id => MG_WIDGETS.find(w => w[0] === id);
  return `<section class="panel stack mg-custom" aria-label="Customize the overview"><div class="row" style="justify-content:space-between"><h2>Choose what to show</h2><button class="btn sm" data-act="mgDone">Done</button></div>
    <p class="muted small" style="margin:0">Tick the cards you want on your overview and use the arrows to put them in order. This is saved for your login only.</p>
    <ul class="mg-pick">${order.map(id => { const w = kind(id), i = on.indexOf(id), shown = i >= 0; return `<li><label class="chk"><input type="checkbox" data-act="mgToggle" data-v="${id}" ${shown ? 'checked' : ''}> <span>${esc(w[1])}</span> <span class="chip">${w[2] === 'stat' ? 'Figure' : 'Card'}</span></label>
      <span class="row" style="gap:4px"><button class="btn ghost sm" data-act="mgMove" data-v="${id}" data-d="-1" aria-label="Move ${esc(w[1])} up" ${i <= 0 ? 'disabled' : ''}>↑</button><button class="btn ghost sm" data-act="mgMove" data-v="${id}" data-d="1" aria-label="Move ${esc(w[1])} down" ${!shown || i === on.length - 1 ? 'disabled' : ''}>↓</button></span></li>`; }).join('')}</ul>
    <div class="row"><button class="btn ghost sm" data-act="mgReset">Show everything again</button></div></section>`;
}
function viewMgmt() {
  if (!canManage() || !mgOverviewOn()) return '<div class="empty">This page is for administrators and for owners or auditors.</div>';
  if (!S) return '<div class="empty">Loading…</div>';
  const D = dashboard(S, today), ytd = incomeStatement(S, today.slice(0, 4) + '-01-01', today), ids = mgLayout(), out = [], isStat = id => MG_WIDGETS.find(w => w[0] === id)[2] === 'stat';
  for (let i = 0; i < ids.length;) {
    if (isStat(ids[i])) { let h = ''; while (i < ids.length && isStat(ids[i])) h += mgRender(ids[i++], D, ytd); out.push(`<div class="panel"><div class="stats">${h}</div></div>`); }
    else { const id = ids[i++]; if ((id === 'team' || id === 'orders') && i < ids.length && (ids[i] === 'team' || ids[i] === 'orders')) { out.push(`<div class="mg-two">${mgRender(id, D, ytd)}${mgRender(ids[i++], D, ytd)}</div>`); } else out.push(mgRender(id, D, ytd)); }
  }
  return `<div class="row" style="justify-content:space-between;align-items:flex-end"><h1>Management overview</h1><button class="btn ghost sm" data-act="mgEdit" aria-expanded="${!!ui.mg.edit}">${ui.mg.edit ? 'Close' : 'Customize'}</button></div>
    <p class="muted help" style="margin-top:-4px">A summary of the books as of ${esc(fmtDate(today))}. Choose Customize to show only the cards you want. Read only.</p>
    ${ui.mg.edit ? mgCustomize() : ''}
    ${out.length ? out.join('') : '<div class="empty">No cards are showing. Choose Customize and tick the ones you want.</div>'}`;
}
async function mgSave(layout) {
  ui.mg.layout = layout; render();
  try { await api('PUT', '/api/mgmt/layout', { layout }); } catch (e) { toast(e.message); }
}

/* ---- Client activity ---- */
function mgDay(iso) { return new Date(iso).toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }); }
function viewMgAct() {
  if (!canManage() || !mgActivityOn()) return '<div class="empty">This page is for administrators and for owners or auditors.</div>';
  const g = ui.mg, m = g.meta, key = c => c.party_id || 'n:' + c.party;
  const days = []; g.rows.forEach(r => { const d = mgDay(r.at), last = days[days.length - 1]; if (last && last.d === d) last.rows.push(r); else days.push({ d, rows: [r] }); });
  const cur = m && g.party ? m.clients.find(c => key(c) === g.party) : null;
  return `<h1>Client activity</h1><p class="muted help" style="margin-top:-4px">Every movement the team has made, by client: tasks assigned, orders created, invoices and payments. New work is recorded with who did it and when. Work from before this log existed shows as "earlier record" without a person.</p>
    <section class="panel stack"><div class="mg-filters">
      <label class="f" for="mg-client" style="margin:0">Client<select id="mg-client" data-bind="mg.party" data-change="mgFilter"><option value="">All clients</option>${m ? m.clients.map(c => `<option value="${esc(key(c))}" ${g.party === key(c) ? 'selected' : ''}>${esc(c.party)} (${c.n})</option>`).join('') : ''}</select></label>
      <label class="f" for="mg-user" style="margin:0">Done by<select id="mg-user" data-bind="mg.user" data-change="mgFilter"><option value="">Anyone</option>${m ? m.people.map(p => `<option value="${esc(p)}" ${g.user === p ? 'selected' : ''}>${esc(p)}</option>`).join('') : ''}</select></label>
      <label class="f" for="mg-find" style="margin:0">Find in this list<input id="mg-find" type="search" placeholder="Words in the activity" data-bind="mg.q" data-update="mgFind" value="${esc(g.q)}" autocomplete="off"></label></div>
      <div class="row" role="group" aria-label="Type of activity">${MG_KINDS.map(([k, l]) => `<button class="btn ${g.kinds === k ? '' : 'ghost'} sm" data-act="mgKinds" data-v="${esc(k)}" aria-pressed="${g.kinds === k}">${esc(l)}</button>`).join('')}<button class="btn ghost sm" data-act="mgXlsx" ${g.rows.length ? '' : 'disabled'}>Download Excel</button><button class="btn ghost sm" data-act="mgCsv" ${g.rows.length ? '' : 'disabled'}>Download CSV</button></div>
      ${g.err ? `<div class="err" role="alert">${esc(g.err)}</div>` : ''}</section>
    <section class="panel stack" id="mg-list">${cur ? `<div class="row" style="justify-content:space-between"><h2>${esc(cur.party)}</h2><span class="small muted">${cur.n} recorded movement${cur.n === 1 ? '' : 's'}</span></div>` : '<h2>All clients</h2>'}
      ${days.length ? days.map(d => `<div class="mg-day"><h3>${esc(d.d)}</h3><ul class="mg-list">${d.rows.map(r => mgEvent(r, !g.party)).join('')}</ul></div>`).join('') : g.busy ? '<p class="muted" style="margin:0">Loading…</p>' : '<p class="muted" style="margin:0">Nothing recorded for this selection.</p>'}
      ${g.more ? `<div><button class="btn ghost" data-act="mgMore" ${g.busy ? 'disabled' : ''}>${g.busy ? 'Loading…' : 'Show older activity'}</button></div>` : ''}</section>`;
}
async function mgLoad(reset) {
  const g = ui.mg, tok = ++g.tok; g.busy = true; g.err = ''; if (reset) { g.rows = []; g.more = false; g.q = ''; } render();
  const q = new URLSearchParams({ limit: '50' });
  if (g.party.startsWith('n:')) q.set('party', g.party.slice(2)); else if (g.party) q.set('party_id', g.party);
  if (g.kinds) q.set('kinds', g.kinds); if (g.user) q.set('user', g.user);
  if (!reset && g.rows.length) q.set('before', String(g.rows[g.rows.length - 1].id));
  try { const j = await api('GET', '/api/activity?' + q); if (tok !== g.tok) return; g.rows = reset ? j.rows : g.rows.concat(j.rows); g.more = j.more; }
  catch (e) { if (tok === g.tok) g.err = e.message; }
  if (tok === g.tok) { g.busy = false; render(); }
}
async function mgEnter(tab) {
  if (!canManage()) return; const g = ui.mg;
  if (!(ui.people || []).length) loadPeople();
  try {
    if (tab === 'mgmt') { if (!mgOverviewOn()) return; g.recent = null; if (!g.layoutLoaded) { try { g.layout = (await api('GET', '/api/mgmt/layout')).layout; g.layoutLoaded = true; } catch (x) { /* default layout */ } } render(); const j = await api('GET', '/api/activity?limit=8'); g.recent = j.rows; render(); }
    if (tab === 'mgact') { g.meta = null; render(); g.meta = await api('GET', '/api/activity/meta'); await mgLoad(true); }
  } catch (e) { g.err = e.message; g.recent = g.recent || []; render(); }
}
const MG_ACTIONS = {
  openMgmt: () => { if (!canManage()) return; ui.area = 'mgmt'; ui.tab = ''; ui.menu = false; resetUi(); go(mgOverviewOn() ? 'mgmt' : 'mgact'); },
  mgEdit: () => { ui.mg.edit = !ui.mg.edit; render(); },
  mgDone: () => { ui.mg.edit = false; render(); },
  mgToggle: b => { const on = mgLayout(), id = b.dataset.v; mgSave(on.includes(id) ? on.filter(x => x !== id) : on.concat(id)); },
  mgMove: b => { const on = mgLayout().slice(), i = on.indexOf(b.dataset.v), j = i + Number(b.dataset.d); if (i < 0 || j < 0 || j >= on.length) return; [on[i], on[j]] = [on[j], on[i]]; mgSave(on); },
  mgReset: () => mgSave(null),
  mgKinds: b => { ui.mg.kinds = b.dataset.v; mgLoad(true); },
  mgMore: () => mgLoad(false),
  mgXlsx: () => {
    const g = ui.mg; if (!g.rows.length) return;
    saveSheet({ file: 'client-activity-' + today + '.xlsx', name: 'Client activity', title: 'Client activity', head: ['When', 'Done by', 'Client', 'Project', 'Type', 'What happened', 'Reference', 'Amount'],
      rows: g.rows.map(r => [r.seed ? r.at.slice(0, 10) + ' (earlier record)' : r.at.replace('T', ' ').slice(0, 16), r.user_name, r.party, r.project, MG_NAME[r.kind] || r.kind, r.text, r.ref, r.amount ? (r.amount / 100).toFixed(2) : '']), money: [7] });
  },
  mgCsv: () => {
    const g = ui.mg; if (!g.rows.length) return;
    const head = ['When', 'Done by', 'Client', 'Project', 'Type', 'What happened', 'Reference', 'Amount'];
    const body = g.rows.map(r => [r.seed ? r.at.slice(0, 10) + ' (earlier record)' : r.at.replace('T', ' ').slice(0, 16), r.user_name, r.party, r.project, MG_NAME[r.kind] || r.kind, r.text, r.ref, r.amount ? (r.amount / 100).toFixed(2) : '']);
    saveFile('client-activity-' + today + '.csv', '\uFEFF' + [head].concat(body).map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n');
  },
};
const MG_CHANGES = { mgFilter: () => mgLoad(true) };
const MG_UPDATES = { mgFind: el => { const q = el.value.trim().toLowerCase(); document.querySelectorAll('#mg-list .mg-ev').forEach(li => { li.hidden = !!q && !li.textContent.toLowerCase().includes(q); }); } };
