/* ===== Projects module and cost centers ===== */
ui.proj = null; ui.pt = 'all'; ui.prf = null; ui.pbd = null; ui.ccf = null; ui.pq = ''; ui.pstat = 'live';
const hasCc = () => (S.costCenters || []).some(c => c.active !== false);
function ccSel(id, bind, value, label, extra) {
  if (!hasCc()) return '';
  return `<label class="f" for="${id}">${label || 'Cost center (optional)'}<select id="${id}" data-bind="${bind}"${extra || ''}><option value="">Not assigned</option>${S.costCenters.filter(c => c.active !== false || c.id === value).map(c => `<option value="${c.id}" ${value === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>`;
}
const ccChip = id => id ? `<span class="chip">${esc(ccName(S, id))}</span>` : '';
const STATUS_CHIP = { active: 'acc', hold: 'warn', done: 'good', cancelled: '' };
const pStatusChip = st => `<span class="chip ${STATUS_CHIP[st] || ''}">${esc(PROJECT_STATUS[st] || st)}</span>`;
const pct = (a, b) => b ? Math.round(a * 1000 / b) / 10 + '%' : '—';

/* ---- Setup: cost centers (administrators) ---- */
function ccPanel() {
  if (!ui.ccf) ui.ccf = { id: '', name: '', active: true }; const f = ui.ccf;
  return `<section class="panel stack"><h2>Cost centers</h2>
    <p class="help muted small" style="margin:0">A cost center is the part of the business an entry belongs to, like Sales or Installation. Tag it on entries, then see profit per cost center in Reports. Projects are separate.</p>
    <div class="tblbox"><table style="min-width:420px"><thead><tr><th>Name</th><th></th></tr></thead><tbody>
    ${(S.costCenters || []).map(c => `<tr><td class="acct"><b>${esc(c.name)}</b> ${c.active === false ? '<span class="chip">Not in use</span>' : ''}</td><td><button class="btn ghost sm" data-act="editCc" data-id="${c.id}">Rename or retire</button></td></tr>`).join('') || '<tr><td colspan="2" class="empty">No cost centers yet.</td></tr>'}</tbody></table></div>
    <form class="row" data-form="costcenter" novalidate style="align-items:flex-end"><label class="f" for="cc-name" style="min-width:220px">${f.id ? 'Name' : 'New cost center'}<input id="cc-name" value="${esc(f.name)}" data-bind="ccf.name" placeholder="Installation"></label>
      ${f.id ? `<label class="chk" for="cc-act"><input id="cc-act" type="checkbox" ${f.active ? 'checked' : ''} data-bind="ccf.active"> In use</label>` : ''}
      <button class="btn" type="submit">${f.id ? 'Save' : 'Add cost center'}</button>${f.id ? '<button type="button" class="btn ghost" data-act="newCc">Cancel</button>' : ''}</form>
    ${ui.err && ui.errWhere === 'cc' ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}</section>`;
}

/* ---- Project list ---- */
function newPF(name) { return { id: '', name: name || '', customer: '', status: 'active', start: '', end: '', manager: '', notes: '' }; }
function projForm() {
  const f = ui.prf;
  return `<form class="panel stack" data-form="project" novalidate><h2>${f.id ? 'Edit project' : 'New project'}</h2><div class="grid2">
    <label class="f" for="pf-name">Project name<input id="pf-name" value="${esc(f.name)}" data-bind="prf.name" placeholder="BGC Co-working Fit-out"></label>
    <label class="f" for="pf-cust">Customer<input id="pf-cust" list="dl-parties" value="${esc(f.customer)}" data-bind="prf.customer" autocomplete="off"></label>
    <label class="f" for="pf-status">Status<select id="pf-status" data-bind="prf.status">${Object.entries(PROJECT_STATUS).map(([k, l]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="f" for="pf-mgr">Project lead<input id="pf-mgr" value="${esc(f.manager)}" data-bind="prf.manager"></label>
    <label class="f" for="pf-start">Start date<input id="pf-start" type="date" value="${esc(f.start)}" data-bind="prf.start"></label>
    <label class="f" for="pf-end">Target end date<input id="pf-end" type="date" value="${esc(f.end)}" data-bind="prf.end"></label></div>
    <label class="f" for="pf-notes">Notes<input id="pf-notes" value="${esc(f.notes)}" data-bind="prf.notes"></label>
    ${f.id ? '<div class="small muted">Renaming a project also renames it on every invoice, bill, quotation and entry that uses it.</div>' : '<div class="small muted">Use the project name on invoices, bills, quotations and journal entries. Everything with that name shows up on the project.</div>'}
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}<div class="row"><button class="btn" type="submit">Save project</button><button type="button" class="btn ghost" data-act="closeProjForm">Cancel</button></div></form>
    ${dl('dl-parties', S.parties.filter(p => p.kind !== 'supplier').map(p => p.name))}`;
}
function salesProjList() {
  const q = ui.pq.trim().toLowerCase(); let list = (S.projects || []).slice();
  if (ui.pstat === 'live') list = list.filter(p => ['active', 'hold'].includes(p.status)); else if (ui.pstat !== 'all') list = list.filter(p => p.status === ui.pstat);
  if (q) list = list.filter(p => (p.name + ' ' + (p.customer || '')).toLowerCase().includes(q));
  const quotes = p => S.orders.filter(o => (o.kind === 'quote' || o.kind === 'jo') && o.project === p.name && o.status !== 'declined');
  return `<div class="pagehead"><div><h1>Projects</h1><p class="help">Jobs and their quotations.</p></div></div>
    ${!ui.prf ? '<div class="row"><button class="btn" data-act="newProj">New project</button></div>' : ''}${ui.prf ? projForm() : ''}
    <div class="row"><input id="pq" type="search" aria-label="Search projects" placeholder="Search projects or customers" value="${esc(ui.pq)}" data-bind="pq" data-rerender="1" style="max-width:320px">
      <label class="f" for="pstat" style="max-width:200px"><select id="pstat" aria-label="Show" data-bind="pstat" data-rerender="1"><option value="live" ${ui.pstat === 'live' ? 'selected' : ''}>In progress and on hold</option><option value="all" ${ui.pstat === 'all' ? 'selected' : ''}>All projects</option>${Object.entries(PROJECT_STATUS).map(([k, l]) => `<option value="${k}" ${ui.pstat === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <div class="tblbox"><table style="min-width:640px"><thead><tr><th>Project</th><th>Customer</th><th>Dates</th><th class="r">Quotes and jobs</th><th class="r">Quoted</th></tr></thead><tbody>
    ${list.map(p => { const qs = quotes(p); return `<tr><td class="acct"><a href="#projects" data-act="openProj" data-p="${esc(p.name)}"><b>${esc(p.name)}</b></a> ${pStatusChip(p.status)}</td><td>${esc(p.customer || '')}</td><td class="small">${p.start ? fmtDate(p.start) : ''}${p.end ? ' to ' + fmtDate(p.end) : ''}</td><td class="num">${qs.length}</td><td class="num">${num(qs.reduce((n, o) => n + o.total, 0))}</td></tr>`; }).join('') || '<tr><td colspan="5" class="empty">No projects here yet.</td></tr>'}</tbody></table></div>`;
}
function salesProjDetail() {
  const name = ui.proj, m = (S.projects || []).find(p => p.name === name), qs = S.orders.filter(o => o.kind === 'quote' && o.project === name), js = S.orders.filter(o => o.kind === 'jo' && o.project === name).sort((a, b) => b.date.localeCompare(a.date));
  return `<div class="pagehead"><div><button class="btn ghost sm" data-act="closeProj">← All projects</button><h1 style="margin-top:8px">${esc(name)} ${m ? pStatusChip(m.status) : ''}</h1>
    <p>${m ? [m.customer && 'Customer: ' + esc(m.customer), m.manager && 'Lead: ' + esc(m.manager), m.start && 'Started ' + fmtDate(m.start), m.end && 'Target end ' + fmtDate(m.end)].filter(Boolean).join(' · ') : 'This name is used on quotations but has no project record.'}</p></div></div>
    ${ui.prf ? projForm() : ''}
    <div class="row"><button class="btn" data-act="projNew" data-k="quote">New quotation</button>${canJob() ? '<button class="btn ghost" data-act="projNew" data-k="jo">New job order</button>' : ''}${m ? '<button class="btn ghost" data-act="editProj">Edit project</button>' : ''}</div>
    <section class="panel stack"><h2>Quotations</h2><div class="tblbox"><table style="min-width:520px"><thead><tr><th>Date</th><th>Number</th><th>Customer</th><th>Status</th><th class="r">Amount</th></tr></thead><tbody>
    ${qs.map(o => `<tr><td style="white-space:nowrap">${fmtDate(o.date)}</td><td>${esc(o.number)}</td><td>${esc(o.party)}</td><td>${orderChip(o)}</td><td class="num">${num(o.total)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">No quotations for this project yet.</td></tr>'}</tbody></table></div></section>
    <section class="panel stack"><h2>Job orders</h2><div class="tblbox"><table style="min-width:520px"><thead><tr><th>Date</th><th>Number</th><th>Customer</th><th>Status</th><th class="r">Amount</th></tr></thead><tbody>
    ${js.map(o => `<tr><td style="white-space:nowrap">${fmtDate(o.date)}</td><td>${esc(o.number)}</td><td>${esc(o.party)}</td><td>${orderChip(o)}</td><td class="num">${num(o.total)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">No job orders for this project yet.</td></tr>'}</tbody></table></div></section>`;
}
function projList() {
  if (isLite()) return salesProjList();
  const q = ui.pq.trim().toLowerCase(); let list = projectList(S);
  if (ui.pstat === 'live') list = list.filter(r => ['active', 'hold'].includes(r.status)); else if (ui.pstat !== 'all') list = list.filter(r => r.status === ui.pstat);
  if (q) list = list.filter(r => (r.name + ' ' + (r.meta ? r.meta.customer : '')).toLowerCase().includes(q));
  const T = k => list.reduce((n, r) => n + r[k], 0);
  return `<div class="pagehead"><div><h1>Projects</h1><p class="help">Quotations, invoices, bills, expenses, stock and payments for each job.</p></div></div>
    ${can('staff') && !ui.prf ? '<div class="row"><button class="btn" data-act="newProj">New project</button></div>' : ''}${ui.prf ? projForm() : ''}
    <div class="row"><input id="pq" type="search" aria-label="Search projects" placeholder="Search projects or customers" value="${esc(ui.pq)}" data-bind="pq" data-rerender="1" style="max-width:320px">
      <label class="f" for="pstat" style="max-width:200px"><select id="pstat" aria-label="Show" data-bind="pstat" data-rerender="1"><option value="live" ${ui.pstat === 'live' ? 'selected' : ''}>In progress and on hold</option><option value="all" ${ui.pstat === 'all' ? 'selected' : ''}>All projects</option>${Object.entries(PROJECT_STATUS).map(([k, l]) => `<option value="${k}" ${ui.pstat === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <div class="tblbox"><table style="min-width:860px"><thead><tr><th>Project</th><th class="r">Invoiced</th><th class="r">Still owed</th><th class="r">Revenue</th><th class="r">Costs</th><th class="r">Margin</th><th class="r">Cost budget used</th></tr></thead><tbody>
    ${list.map(r => `<tr><td class="acct"><a href="#projects" data-act="openProj" data-p="${esc(r.name)}"><b>${esc(r.name)}</b></a> ${pStatusChip(r.status)}${r.registered ? '' : ' <span class="chip">Not registered</span>'}<div class="muted small">${esc(r.meta && r.meta.customer || '')}</div></td>
      <td class="num">${num(r.billed)}</td><td class="num">${num(r.outstanding)}</td><td class="num">${num(r.revenue)}</td><td class="num">${num(r.cost)}</td><td class="num"><b>${num(r.margin)}</b></td><td class="num">${r.costUsed === null ? '<span class="muted">No budget</span>' : r.costUsed + '%'}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No projects here yet. Create one, then put its name on invoices, bills and entries.</td></tr>'}
    ${list.length ? `<tr class="grand"><td>Total</td><td class="num">${num(T('billed'))}</td><td class="num">${num(T('outstanding'))}</td><td class="num">${num(T('revenue'))}</td><td class="num">${num(T('cost'))}</td><td class="num">${num(T('margin'))}</td><td></td></tr>` : ''}</tbody></table></div>
    <p class="help muted small">Revenue and costs come from each entry's project tag. Names used on documents but not yet registered also appear here.</p>`;
}

/* ---- One project ---- */
const PT_TABS = [['all', 'Everything'], ['sales', 'Sales'], ['purchases', 'Purchases'], ['costs', 'Other costs'], ['stock', 'Stock issued'], ['cc', 'By cost center'], ['files', 'Files']];
const T_SALES = ['Quotation', 'Invoice', 'Delivery receipt', 'Credit note', 'Payment received', 'Down payment'], T_BUY = ['Purchase order', 'Bill', 'Supplier credit', 'Payment made'], T_COST = ['Journal entry', 'Payroll', 'Stock entry'];
function tlTable(rows) {
  const sign = r => ['Payment received', 'Down payment', 'Invoice', 'Quotation', 'Delivery receipt'].includes(r.type) ? '' : '';
  void sign;
  return `<div class="tblbox"><table style="min-width:680px"><thead><tr><th>Date</th><th>What</th><th>Number</th><th>Name or description</th><th class="r">Amount</th><th class="r">Still open</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td style="white-space:nowrap">${fmtDate(r.date)}</td><td><span class="chip ${T_SALES.includes(r.type) ? 'acc' : ''}">${esc(r.type)}</span>${r.status && !['', 'paid', 'open'].includes(r.status) ? ' <span class="chip warn">' + esc(r.status) + '</span>' : ''}</td><td class="small" style="white-space:nowrap">${esc(r.ref)}</td><td class="acct">${esc(r.party)}</td><td class="num">${r.amount ? num(r.amount) : ''}</td><td class="num">${r.balance ? num(r.balance) : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">Nothing here yet.</td></tr>'}</tbody></table></div>`;
}
function projDetail() {
  const name = ui.proj, D = projectDetail(S, name), T = D.totals, m = D.meta, b = D.budget;
  const tl = D.timeline; let body = '';
  if (ui.pt === 'all') body = tlTable(tl);
  else if (ui.pt === 'sales') body = tlTable(tl.filter(r => T_SALES.includes(r.type)));
  else if (ui.pt === 'purchases') body = tlTable(tl.filter(r => T_BUY.includes(r.type)));
  else if (ui.pt === 'costs') body = tlTable(tl.filter(r => T_COST.includes(r.type)));
  else if (ui.pt === 'stock') body = `<div class="tblbox"><table style="min-width:520px"><thead><tr><th>Date</th><th>Item</th><th>Invoice</th><th class="r">Qty</th><th class="r">Cost</th></tr></thead><tbody>${D.issued.map(r => `<tr><td>${fmtDate(r.date)}</td><td class="acct">${esc(r.item)}${r.tn ? ' <span class="muted small">· ' + esc(r.tn) + '</span>' : ''}</td><td class="small">${esc(r.doc)}</td><td class="num">${qtyFmt(r.qty)}</td><td class="num">${num(r.cost)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">No stock has been issued to this project.</td></tr>'}</tbody></table></div>`;
  else if (ui.pt === 'cc') body = `<div class="tblbox"><table style="min-width:520px"><thead><tr><th>Cost center</th><th class="r">Revenue</th><th class="r">Cost of sales</th><th class="r">Expenses</th><th class="r">Profit</th></tr></thead><tbody>${D.byCc.map(r => `<tr><td class="acct"><b>${esc(r.name)}</b></td><td class="num">${num(r.revenue)}</td><td class="num">${num(r.cost)}</td><td class="num">${num(r.expenses)}</td><td class="num"><b>${num(r.revenue - r.cost - r.expenses)}</b></td></tr>`).join('') || '<tr><td colspan="5" class="empty">No revenue or costs yet.</td></tr>'}</tbody></table></div>`;
  else body = `<div class="stack">${D.files.map(a => `<div class="row" style="justify-content:space-between"><span style="overflow-wrap:anywhere"><a href="/api/attachment/${a.id}" download="${esc(a.name)}">${esc(a.name)}</a> <span class="muted small">${esc(a.by || '')}</span></span></div>`).join('') || '<div class="empty">No files are attached to this project\'s documents. Add them with the Files button on an invoice, bill or quotation.</div>'}</div>`;
  const bf = ui.pbd ? `<form class="panel stack" data-form="projbudget" novalidate><h3>Budget</h3><div class="grid2"><label class="f" for="pbd-rev">Expected revenue (₱)<input id="pbd-rev" class="mono" inputmode="decimal" value="${esc(ui.pbd.revenue)}" data-bind="pbd.revenue"></label><label class="f" for="pbd-cost">Budgeted cost (₱)<input id="pbd-cost" class="mono" inputmode="decimal" value="${esc(ui.pbd.cost)}" data-bind="pbd.cost"></label></div>${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}<div class="row"><button class="btn sm" type="submit">Save budget</button><button type="button" class="btn ghost sm" data-act="closeProjBudget">Cancel</button></div></form>` : '';
  const stat = (l, v, s) => `<div class="stat"><div class="label">${l}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
  return `<div class="pagehead"><div><button class="btn ghost sm" data-act="closeProj">← All projects</button><h1 style="margin-top:8px">${esc(name)} ${m ? pStatusChip(m.status) : ''}</h1>
    <p>${m ? [m.customer && 'Customer: ' + esc(m.customer), m.manager && 'Lead: ' + esc(m.manager), m.start && 'Started ' + fmtDate(m.start), m.end && 'Target end ' + fmtDate(m.end)].filter(Boolean).join(' · ') : 'This name is used on documents but has no project record yet.'}</p>${m && m.notes ? `<p class="muted small">${esc(m.notes)}</p>` : ''}</div></div>
    ${ui.prf ? projForm() : ''}${bf}
    <div class="row">${can('staff') ? `<button class="btn" data-act="projNew" data-k="invoice">New invoice</button><button class="btn ghost" data-act="projNew" data-k="quote">New quotation</button><button class="btn ghost" data-act="projNew" data-k="bill">New bill</button><button class="btn ghost" data-act="projNew" data-k="journal">Journal entry</button><button class="btn ghost" data-act="editProj">${m ? 'Edit project' : 'Register project'}</button><button class="btn ghost" data-act="projBudget">Set budget</button>` : ''}<button class="btn ghost" data-act="projStatement">Client statement</button></div>
    <section class="stats" aria-label="Project figures">
      ${stat('Quoted', money(T.quoted), 'Open and accepted quotations')}${stat('Invoiced', money(T.invoiced), money(T.collected) + ' collected')}${stat('Still owed to you', money(T.outstanding), T.depositsHeld ? money(T.depositsHeld) + ' in down payments held' : 'After payments and credits')}
      ${stat('Supplier bills', money(T.billed), money(T.billsOutstanding) + ' still to pay')}${stat('Revenue', money(T.revenue), 'From the books')}${stat('Costs', money(T.cost + T.expenses), 'Cost of sales ' + money(T.cost) + ', expenses ' + money(T.expenses))}
      ${stat('Profit', money(T.profit), T.margin === null ? 'No revenue yet' : T.margin + '% margin')}${b.budgetCost || b.budgetRevenue ? stat('Budget', b.costUsed === null ? '—' : b.costUsed + '% used', 'Cost ' + money(b.budgetCost) + ' · revenue ' + money(b.budgetRevenue)) : ''}</section>
    <div class="seg" role="tablist" aria-label="Project sections" style="display:flex;gap:6px;flex-wrap:wrap">${PT_TABS.map(([k, l]) => `<button class="btn ${ui.pt === k ? '' : 'ghost'} sm" role="tab" aria-selected="${ui.pt === k}" data-act="ptTab" data-k="${k}">${l}</button>`).join('')}</div>
    <section class="panel stack">${body}</section>`;
}
function viewProjects() { return ui.proj ? (isLite() ? salesProjDetail() : projDetail()) : projList(); }

const PROJ_ACTIONS = {
  openProj: (b, ev) => { if (ev && ev.preventDefault) ev.preventDefault(); ui.proj = b.dataset.p; ui.pt = 'all'; ui.prf = null; ui.pbd = null; render(); window.scrollTo(0, 0); },
  closeProj: () => { ui.proj = null; ui.prf = null; ui.pbd = null; render(); },
  ptTab: b => { ui.pt = b.dataset.k; render(); },
  newProj: () => { ui.err = ''; ui.prf = newPF(); render(); },
  closeProjForm: () => { ui.prf = null; ui.err = ''; render(); },
  editProj: () => { const m = (S.projects || []).find(p => p.name === ui.proj); ui.err = ''; ui.prf = m ? Object.assign({}, m) : newPF(ui.proj); render(); },
  projBudget: () => { const bd = (S.settings.budgets || {})[ui.proj] || {}; ui.err = ''; ui.pbd = { revenue: bd.revenue ? inputVal(bd.revenue) : '', cost: bd.cost ? inputVal(bd.cost) : '' }; render(); },
  closeProjBudget: () => { ui.pbd = null; ui.err = ''; render(); },
  projStatement: () => printHTML(statementHTML(ui.proj)),
  projNew: b => {
    const k = b.dataset.k, name = ui.proj, m = (S.projects || []).find(x => x.name === name); ui.err = ''; ui.tab = ''; ui.menu = false;
    if (k === 'journal') { go('journal'); ACTIONS.toggleJ(); ui.jf.project = name; }
    else if (k === 'bill') { go('purchases'); ui.sub.purchases = 'bills'; ACTIONS.toggleD({ dataset: { kind: 'bill' } }); ui.df.project = name; }
    else { goSales(k === 'quote' ? 'orders' : k === 'jo' ? 'jorders' : 'invoices'); ACTIONS.toggleD({ dataset: { kind: k } }); ui.df.project = name; if (m && m.customer) ui.df.party = m.customer; }
    render();
  },
  editCc: b => { const c = S.costCenters.find(x => x.id === b.dataset.id); ui.err = ''; ui.ccf = { id: c.id, name: c.name, active: c.active !== false }; render(); },
  newCc: () => { ui.ccf = { id: '', name: '', active: true }; ui.err = ''; render(); },
};
const PROJ_FORMS = {
  project: async () => { const f = ui.prf, oldName = f.id ? (S.projects.find(p => p.id === f.id) || {}).name : ''; if (await op('saveProject', { id: f.id, name: f.name, customer: f.customer, status: f.status, start: f.start, end: f.end, manager: f.manager, notes: f.notes }, 'Project saved')) { if (ui.proj && (oldName === ui.proj || !oldName)) ui.proj = f.name.trim(); ui.prf = null; render(); } },
  projbudget: async () => { const f = ui.pbd; if (await op('setBudget', { project: ui.proj, revenue: toCents(f.revenue), cost: toCents(f.cost), note: '' }, 'Budget saved')) { ui.pbd = null; render(); } },
  costcenter: async () => { const f = ui.ccf; ui.errWhere = 'cc'; if (await op('saveCostCenter', { id: f.id, name: f.name, active: f.id ? !!f.active : true }, 'Cost center saved')) { ui.ccf = { id: '', name: '', active: true }; render(); } },
};
