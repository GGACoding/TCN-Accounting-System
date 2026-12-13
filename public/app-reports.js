/* ===== Journal, Ledger, Accounts, Reports ===== */
function jTotalsHTML() {
  let d = 0, c = 0; ui.jf.lines.forEach(l => { d += toCents(l.debit); c += toCents(l.credit); });
  const diff = d - c;
  return `<span>Debits <b>${num(d)}</b></span><span>Credits <b>${num(c)}</b></span>` + (d === 0 && c === 0 ? '<span class="chip">Enter amounts</span>' : diff === 0 ? '<span class="chip good">Balanced</span>' : `<span class="chip warn">Off by ${num(Math.abs(diff))}</span>`);
}
function journalForm() {
  const f = ui.jf, ctl = controlIds(S);
  const list = S.accounts.filter(a => !ctl.includes(a.id));
  return `<form class="panel stack" data-form="journal" novalidate><h2>New journal entry</h2>
    <p class="help muted small" style="margin:0">For anything that is not an invoice, bill, stock change or payroll run, such as rent, bank charges, capital or depreciation.</p>
    <div class="grid2">
      <label class="f" for="jf-date">Date<input id="jf-date" type="date" value="${esc(f.date)}" data-bind="jf.date"></label>
      <label class="f" for="jf-ref">Reference (optional)<input id="jf-ref" value="${esc(f.ref)}" data-bind="jf.ref" placeholder="OR no., check no."></label>
      ${ccSel('jf-cc', 'jf.cc', f.cc, 'Cost center (whole entry)')}
      <label class="f" for="jf-project">Project (optional)<input id="jf-project" list="dl-projects" value="${esc(f.project)}" data-bind="jf.project" autocomplete="off"></label>
      <label class="f" for="jf-party">Customer or supplier (optional)<select id="jf-party" data-bind="jf.partyId"><option value="">None</option>${S.parties.map(p => `<option value="${p.id}" ${f.partyId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label></div>
    ${dl('dl-projects', projectNames(S))}
    <label class="f" for="jf-memo">Description<input id="jf-memo" value="${esc(f.memo)}" data-bind="jf.memo" placeholder="What happened?"></label>
    <div class="stack" style="gap:8px">
      <div class="jline label${hasCc() ? ' hascc' : ''}" aria-hidden="true"><span class="a">Account</span>${hasCc() ? '<span>Cost center</span>' : ''}<span>Debit</span><span>Credit</span><span></span></div>
      ${f.lines.map((l, i) => `<div class="jline${hasCc() ? ' hascc' : ''}">
        <select class="a" id="jf-a${i}" aria-label="Account, line ${i + 1}" data-bind="jf.lines.${i}.acct">${acctOptions(list, l.acct)}</select>
        ${hasCc() ? `<select class="cc" id="jf-cc${i}" aria-label="Cost center, line ${i + 1}" data-bind="jf.lines.${i}.cc"><option value="">Same as entry</option>${S.costCenters.filter(c => c.active !== false || c.id === l.cc).map(c => `<option value="${c.id}" ${l.cc === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>` : ''}
        <input class="mono" id="jf-d${i}" inputmode="decimal" aria-label="Debit, line ${i + 1}" placeholder="0.00" value="${esc(l.debit)}" data-bind="jf.lines.${i}.debit">
        <input class="mono" id="jf-c${i}" inputmode="decimal" aria-label="Credit, line ${i + 1}" placeholder="0.00" value="${esc(l.credit)}" data-bind="jf.lines.${i}.credit">
        <button type="button" class="btn ghost sm del" aria-label="Remove line ${i + 1}" data-act="delJLine" data-i="${i}" ${f.lines.length <= 2 ? 'disabled' : ''}>×</button></div>`).join('')}
    </div>
    <div class="row"><button type="button" class="btn ghost sm" data-act="addJLine">Add line</button></div>
    <div class="totals" id="jtot">${jTotalsHTML()}</div>
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
    <div class="row"><button class="btn" type="submit">Post entry</button><button type="button" class="btn ghost" data-act="toggleJ">Cancel</button></div></form>`;
}
function partyName(id) { const p = S.parties.find(x => x.id === id); return p ? p.name : ''; }
const SRC_LABEL = { manual: 'Manual', invoice: 'Invoice', bill: 'Bill', payment: 'Payment', deposit: 'Down payment', stock: 'Stock', payroll: 'Payroll', reversal: 'Reversal', credit: 'Credit note', depreciation: 'Depreciation', accrual: 'Accrual', asset: 'Fixed asset' };
function entryCard(e) {
  const dsum = e.lines.reduce((n, l) => n + l.debit, 0);
  const asking = ui.confirm && ui.confirm.t === 'rev' && ui.confirm.id === e.id;
  let action = '';
  if ((e.source === 'manual' || e.source === 'deposit') && !e.reversed && can('admin')) action = asking
    ? `<span class="row"><span class="small">Post a reversing entry dated today?</span><button class="btn danger sm" data-act="doReverse" data-id="${e.id}">Reverse</button><button class="btn ghost sm" data-act="cancel">Cancel</button></span>`
    : `<button class="btn ghost sm" data-act="askReverse" data-id="${e.id}">Reverse</button>`;
  else if (!e.reversed && can('admin') && ['invoice', 'bill', 'payment', 'credit'].includes(e.source)) action = '<span class="muted small">Void the ' + (e.source === 'bill' ? 'bill' : 'invoice') + ' to undo this</span>';
  else if (!e.reversed && can('admin') && e.source === 'payroll') action = '<span class="muted small">Void the payroll run to undo this</span>';
  else if (!e.reversed && can('admin') && e.source === 'accrual') action = '<span class="muted small">Manage it on the Accruals page</span>';
  else if (!e.reversed && can('staff') && e.source === 'stock') action = '<span class="muted small">Adjust the stock again to correct this</span>';
  return `<article class="entry ${e.reversed ? 'rev' : ''}">
    <div class="entry-h"><span class="no">${esc(e.no)}</span><span class="muted small">${fmtDate(e.date)}${e.by ? ' · ' + esc(e.by) : ''}</span><span class="memo">${esc(e.memo || '(no description)')}</span>
      <span class="chip acc">${SRC_LABEL[e.source] || e.source}</span>${e.project ? `<span class="chip">${esc(e.project)}</span>` : ''}${e.partyId && partyName(e.partyId) ? `<span class="chip">${esc(partyName(e.partyId))}</span>` : ''}${ccChip(e.cc)}${e.reversed ? '<span class="chip warn">Reversed</span>' : ''}</div>
    <div class="tblbox"><table><thead><tr><th>Account</th><th class="r">Debit</th><th class="r">Credit</th></tr></thead><tbody>
      ${e.lines.map(l => `<tr><td class="acct ${l.credit > 0 ? 'ind' : ''}">${esc(acctLabel(acctById(S, l.acct)))}${l.memo ? `<div class="muted small">${esc(l.memo)}${l.cc ? ' · ' + esc(ccName(S, l.cc)) : ''}</div>` : ''}</td><td class="num">${l.debit ? num(l.debit) : ''}</td><td class="num">${l.credit ? num(l.credit) : ''}</td></tr>`).join('')}
      <tr class="sub"><td>${e.ref ? 'Ref ' + esc(e.ref) : ''}</td><td class="num">${num(dsum)}</td><td class="num">${num(dsum)}</td></tr></tbody></table></div>
    ${action ? `<div class="row">${action}</div>` : ''}${!e.docId && !e.reversalOf && can('staff') ? moreBtns('entry', e, e.source === 'manual' && !e.reversed && !e.lines.some(l => !l.acct)) : ''}${repeatForm('entry', e.id)}${reclassForm('entry', e.id)}</article>`;
}
function viewJournal() {
  const q = ui.jSearch.trim().toLowerCase();
  let list = S.entries.slice().sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id, undefined, { numeric: true }));
  if (q) list = list.filter(e => (e.no + ' ' + e.memo + ' ' + e.ref + ' ' + e.project + ' ' + (e.partyId ? partyName(e.partyId) : '') + ' ' + e.lines.map(l => acctLabel(acctById(S, l.acct))).join(' ')).toLowerCase().includes(q));
  const shown = list.slice(0, ui.jLimit);
  return `<div class="pagehead"><div><h1>Journal</h1><p class="help">All entries as debits and credits. To correct one, reverse and repost.</p></div>
    ${ui.jOpen || !can('staff') ? '' : '<button class="btn" data-act="toggleJ">New entry</button>'}</div>
    ${ui.jOpen ? journalForm() : ''}
    <label class="f" for="jsearch">Search<input id="jsearch" type="search" placeholder="Description, account, project or entry number" value="${esc(ui.jSearch)}" data-bind="jSearch"></label>
    <div class="stack">${shown.length ? shown.map(entryCard).join('') : '<div class="empty">No entries match.</div>'}
    ${list.length > shown.length ? `<button class="btn ghost" data-act="moreJ">Show more (${list.length - shown.length} left)</button>` : ''}</div>`;
}

function viewAccounts() {
  const t = totalsByAccount(S);
  return `<div class="pagehead"><div><h1>Accounts</h1><p class="help">Chart of accounts. Open one to see its postings.</p></div>
    ${ui.aOpen || !can('admin') ? '' : '<button class="btn" data-act="toggleA">New account</button>'}</div>
    ${ui.aOpen ? `<form class="panel stack" data-form="acct" novalidate><h2>New account</h2><div class="grid2">
      <label class="f" for="af-code">Code<input id="af-code" class="mono" style="text-align:left" value="${esc(ui.af.code)}" data-bind="af.code" placeholder="6950"></label>
      <label class="f" for="af-name">Name<input id="af-name" value="${esc(ui.af.name)}" data-bind="af.name" placeholder="Repairs and maintenance"></label>
      <label class="f" for="af-type">Type<select id="af-type" data-bind="af.type">${TYPES.map(x => `<option value="${x}" ${ui.af.type === x ? 'selected' : ''}>${TYPE_LABEL[x]}</option>`).join('')}</select></label></div>
      <p class="help muted small" style="margin:0">Codes starting 5 are cost of sales, 6 operating expenses, 7 other expenses.</p>
      ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
      <div class="row"><button class="btn" type="submit">Add account</button><button type="button" class="btn ghost" data-act="toggleA">Cancel</button></div></form>` : ''}
    ${TYPES.map(ty => `<section class="panel stack"><h2>${TYPE_LABEL[ty]}</h2><div class="tblbox"><table><thead><tr><th>Code</th><th>Name</th><th class="r">Balance</th></tr></thead><tbody>
      ${S.accounts.filter(a => a.type === ty).map(a => `<tr><td class="num" style="text-align:left">${esc(a.code)}</td><td class="acct"><button class="link" data-act="openLedger" data-id="${a.id}">${esc(a.name)}</button></td><td class="num">${cell(natBalance(a, t[a.id]))}</td></tr>`).join('')}
      </tbody></table></div></section>`).join('')}`;
}

function viewLedger() {
  if (!ui.ledgerAcct || !acctById(S, ui.ledgerAcct)) { const c = cashAccounts()[0] || S.accounts[0]; ui.ledgerAcct = c ? c.id : null; }
  const L = ui.ledgerAcct ? ledgerFor(S, ui.ledgerAcct, ui.lFrom, ui.lTo) : null;
  return `<div class="pagehead"><div><h1>Ledger</h1><p class="help">Postings to one account, with running balance.</p></div></div>
    <div class="grid2"><label class="f" for="l-acct">Account<select id="l-acct" data-bind="ledgerAcct" data-rerender="1">${acctOptions(S.accounts, ui.ledgerAcct)}</select></label>
      <label class="f" for="l-from">From<input id="l-from" type="date" value="${esc(ui.lFrom)}" data-bind="lFrom" data-rerender="1"></label>
      <label class="f" for="l-to">To<input id="l-to" type="date" value="${esc(ui.lTo)}" data-bind="lTo" data-rerender="1"></label></div>
    ${L ? `<section class="panel"><div class="tblbox"><table style="min-width:580px"><thead><tr><th>Date</th><th>Entry</th><th>Description</th><th class="r">Debit</th><th class="r">Credit</th><th class="r">Balance</th></tr></thead><tbody>
      ${ui.lFrom ? `<tr><td colspan="5" class="muted">Opening balance</td><td class="num">${num(L.opening)}</td></tr>` : ''}
      ${L.rows.map(r => `<tr><td style="white-space:nowrap">${fmtDate(r.entry.date)}</td><td class="num" style="text-align:left">${esc(r.entry.no)}</td><td class="acct">${esc(r.entry.memo)}</td><td class="num">${r.debit ? num(r.debit) : ''}</td><td class="num">${r.credit ? num(r.credit) : ''}</td><td class="num">${num(r.balance)}</td></tr>`).join('')}
      <tr class="grand"><td colspan="5">Closing balance</td><td class="num">${num(L.closing)}</td></tr></tbody></table></div>
      ${L.rows.length ? '' : '<div class="empty">No postings in this period.</div>'}</section>` : ''}`;
}

/* ---- Reports: each report is a list of tables; the same tables feed the screen and the CSV download ---- */
const REPORTS = [
  ['Financial statements', [['tb', 'Trial balance'], ['is', 'Income statement'], ['bs', 'Balance sheet']]],
  ['Tax', [['vat', 'VAT summary and journals'], ['wht', 'Withholding tax schedules']]],
  ['Receivables and payables', [['ar', 'Receivables aging'], ['ap', 'Payables aging'], ['party', 'Customer or supplier journal history']]],
  ['Operations', [['stock', 'Stock valuation'], ['proj', 'Project profitability']]],
];
const RANGE_REPORTS = ['is', 'vat', 'wht', 'proj', 'party'];
function repTables() {
  const k = ui.rep.kind, from = ui.rep.from, to = ui.rep.to;
  if (typeof E !== 'undefined' && E[k]) return E[k](from, to);
  const sec = t => ({ k: 'sec', c: [t] }), row = (...c) => ({ k: 'row', c }), sub = (...c) => ({ k: 'sub', c }), grand = (...c) => ({ k: 'grand', c });
  const L = 'l', R = 'r';
  if (k === 'tb') {
    const t = trialBalance(S, to);
    return { title: 'Trial balance as of ' + fmtDate(to), note: t.balanced ? '<span class="chip good">Debits equal credits</span>' : '<span class="chip bad">Out of balance</span>', tables: [{ head: ['Account', 'Debit', 'Credit'], align: [L, R, R], rows: t.rows.map(r => row(acctLabel(r.acct), r.debit ? num(r.debit) : '', r.credit ? num(r.credit) : '')).concat([grand('Total', num(t.debit), num(t.credit))]) }] };
  }
  if (k === 'is') {
    const r = incomeStatement(S, from, to); const lines = l => l.map(x => row('   ' + acctLabel(x.acct), num(x.amount)));
    return { title: 'Income statement, ' + fmtDate(from) + ' to ' + fmtDate(to), tables: [{ head: ['Account', 'Amount'], align: [L, R], rows: [sec('Revenue')].concat(lines(r.revenue), [sub('Total revenue', num(r.totalRevenue)), sec('Cost of sales')], lines(r.cost), [sub('Total cost of sales', num(r.totalCost)), grand('Gross profit', num(r.gross)), sec('Operating expenses')], lines(r.opex), [sub('Total operating expenses', num(r.totalOpex))], r.other.length ? [sec('Other expenses')].concat(lines(r.other), [sub('Total other expenses', num(r.totalOther))]) : [], [grand('Net ' + (r.net < 0 ? 'loss' : 'income') + ' before income tax adjustments', num(r.net))]) }] };
  }
  if (k === 'bs') {
    const b = balanceSheet(S, to); const lines = l => l.map(x => row('   ' + acctLabel(x.acct), num(x.amount)));
    return { title: 'Balance sheet as of ' + fmtDate(to), note: b.balanced ? '<span class="chip good">Assets equal liabilities plus equity</span>' : '<span class="chip bad">Does not balance</span>', tables: [{ head: ['Account', 'Amount'], align: [L, R], rows: [sec('Assets')].concat(lines(b.assets), [sub('Total assets', num(b.totalAssets)), sec('Liabilities')], lines(b.liabilities), [sub('Total liabilities', num(b.totalLiabilities)), sec('Equity')], lines(b.equity), [row('   Earnings to date', num(b.earnings)), sub('Total equity', num(b.totalEquity)), grand('Liabilities plus equity', num(b.totalLiabilities + b.totalEquity))]) }] };
  }
  if (k === 'vat') {
    const v = swVat(from, to);
    const list = (docs, who) => ({ title: who === 'c' ? 'Sales journal' : 'Purchases journal', head: ['Date', who === 'c' ? 'Invoice' : 'Bill', who === 'c' ? 'Customer' : 'Supplier', 'TIN', 'VATable', 'Zero-rated', 'Exempt', 'VAT', 'Total'], align: [L, L, L, L, R, R, R, R, R],
      rows: docs.map(d => row(fmtDate(d.date), d.number, d.party, d.tin || '', num(d.vatable), d.zero ? num(d.zero) : '', d.exempt ? num(d.exempt) : '', num(d.vat), num(d.total))).concat(docs.length ? [grand('Total', '', '', '', num(docs.reduce((n, d) => n + d.vatable, 0)), num(docs.reduce((n, d) => n + d.zero, 0)), num(docs.reduce((n, d) => n + d.exempt, 0)), num(docs.reduce((n, d) => n + d.vat, 0)), num(docs.reduce((n, d) => n + d.total, 0)))] : []) });
    return { title: 'VAT, ' + fmtDate(from) + ' to ' + fmtDate(to), note: '<span class="muted small">A working summary from your invoices and bills, to help prepare the return. It is not the filed form.</span>',
      tables: [{ title: 'Summary', head: ['', 'Amount'], align: [L, R], rows: [sec('Output VAT (sales)'), row('   VATable sales', num(v.out.vatable)), row('   Zero-rated sales', num(v.out.zero)), row('   VAT-exempt sales', num(v.out.exempt)), sub('Output VAT', num(v.out.vat)), sec('Input VAT (purchases)'), row('   VATable purchases', num(v.inp.vatable)), sub('Input VAT', num(v.inp.vat)), grand(v.net >= 0 ? 'VAT payable' : 'Excess input VAT', num(Math.abs(v.net)))] }, list(v.sales, 'c'), list(v.purch, 's')] };
  }
  if (k === 'wht') {
    const w = withholdingSchedules(S, from, to);
    return { title: 'Withholding tax, ' + fmtDate(from) + ' to ' + fmtDate(to), note: '<span class="muted small">Use these lists for the monthly and quarterly withholding returns and to issue certificates to suppliers, and to match the certificates (2307) customers give you.</span>', tables: [
      { title: 'Tax we withheld from suppliers (payable to BIR)', head: ['Date', 'Bill', 'Supplier', 'TIN', 'Base', 'Rate', 'Withheld'], align: [L, L, L, L, R, R, R], rows: w.ewt.map(x => row(fmtDate(x.date), x.number, x.party, x.tin || '', num(x.base), x.rate + '%', num(x.amount))).concat([grand('Total', '', '', '', '', '', num(w.totalEwt))]) },
      { title: 'Tax customers withheld from us (creditable)', head: ['Date', 'Invoice', 'Customer', 'TIN', 'Applied', 'Withheld'], align: [L, L, L, L, R, R], rows: w.cwt.map(x => row(fmtDate(x.date), x.number, x.party, x.tin || '', num(x.applied), num(x.amount))).concat([grand('Total', '', '', '', '', num(w.totalCwt))]) }] };
  }
  if (k === 'ar' || k === 'ap') {
    const a = aging(S, k === 'ar' ? 'invoice' : 'bill', to); const t = a.total;
    return { title: (k === 'ar' ? 'Receivables' : 'Payables') + ' aging as of ' + fmtDate(to), tables: [{ head: [k === 'ar' ? 'Customer' : 'Supplier', 'Not yet due', '1 to 30 days', '31 to 60', '61 to 90', 'Over 90', 'Total'], align: [L, R, R, R, R, R, R],
      rows: a.rows.map(r => row(r.party, r.current ? num(r.current) : '', r.d30 ? num(r.d30) : '', r.d60 ? num(r.d60) : '', r.d90 ? num(r.d90) : '', r.over ? num(r.over) : '', num(r.all))).concat([grand('Total', num(t.current), num(t.d30), num(t.d60), num(t.d90), num(t.over), num(t.all))]) }] };
  }
  if (k === 'stock') {
    const sv = stockValuation(S, to); const inv = acctByCode(S, S.settings.defaults.inventory); const led = inv ? natBalance(inv, totalsByAccount(S, null, to)[inv.id]) : 0;
    return { title: 'Stock valuation as of ' + fmtDate(to), note: led === sv.total ? '<span class="chip good">Matches the inventory account</span>' : '<span class="chip bad">Differs from the inventory account</span>', tables: [{ head: ['Code', 'Item', 'Brand', 'On hand', 'Avg cost', 'Value'], align: [L, L, L, R, R, R],
      rows: sv.rows.map(r => row(r.item.sku, r.item.name, r.item.brand, qtyFmt(r.qty) + ' ' + r.item.unit, num(r.avg), num(r.value))).concat([grand('Total', '', '', '', '', num(sv.total))]) }] };
  }
  const p = projectProfit(S, from, to);
  return { title: 'Project profitability, ' + fmtDate(from) + ' to ' + fmtDate(to), note: '<span class="muted small">Based on entries tagged with a project. Untagged costs such as rent and salaries are not included.</span>', tables: [{ head: ['Project', 'Revenue', 'Cost of sales', 'Expenses', 'Profit'], align: [L, R, R, R, R],
    rows: p.rows.map(r => row(r.project, num(r.revenue), num(r.cost), num(r.expenses), num(r.profit))).concat([grand('Total', num(p.total.revenue), num(p.total.cost), num(p.total.expenses), num(p.total.profit))]) }] };
}
function swVat(from, to) { return vatSummary(S, from, to); }
function renderTable(t) {
  const n = t.head.length;
  return `${t.title ? `<h3 style="margin-top:6px">${esc(t.title)}</h3>` : ''}<div class="tblbox"><table style="min-width:${Math.max(360, n * 95)}px"><thead><tr>${t.head.map((h, i) => `<th class="${t.align[i] === 'r' ? 'r' : ''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>
    ${t.rows.map(r => r.k === 'sec' ? `<tr class="sec"><td colspan="${n}">${esc(r.c[0])}</td></tr>` : `<tr class="${r.k === 'row' ? '' : r.k}">${r.c.map((c, i) => `<td class="${t.align[i] === 'r' ? 'num' : 'acct'}">${esc(c).replace(/^( +)/, m => '&nbsp;'.repeat(m.length * 2))}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${n}" class="empty">Nothing in this period.</td></tr>`}</tbody></table></div>`;
}
function viewReports() {
  const R = repTables(), range = RANGE_REPORTS.includes(ui.rep.kind);
  return `<div class="pagehead"><div><h1>Reports</h1><p class="help">${esc(R.title)}</p></div><div class="row"><button class="btn" data-act="xlsx">Download Excel</button><button class="btn ghost" data-act="csv">Download CSV</button><button class="btn ghost" data-act="packx">Accountant pack (Excel)</button><button class="btn ghost" data-act="pack">Accountant pack (CSV files, ZIP)</button></div></div>
    <div class="grid2" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">
      <label class="f" for="r-kind">Report<select id="r-kind" data-bind="rep.kind" data-rerender="1">${REPORTS.map(([g, l]) => `<optgroup label="${g}">${l.map(([id, name]) => `<option value="${id}" ${ui.rep.kind === id ? 'selected' : ''}>${name}</option>`).join('')}</optgroup>`).join('')}</select></label>
      ${range ? `<label class="f" for="r-from">From<input id="r-from" type="date" value="${esc(ui.rep.from)}" data-bind="rep.from" data-rerender="1"></label>` : ''}
      <label class="f" for="r-to">${range ? 'To' : 'As of'}<input id="r-to" type="date" value="${esc(ui.rep.to)}" data-bind="rep.to" data-rerender="1"></label></div>
    <section class="panel stack">${R.before || ''}${R.note ? `<div>${R.note}</div>` : ''}${R.tables.map(renderTable).join('')}${R.extra || ''}</section>`;
}
function csvCell(v) { v = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(v) && !/^[-+]?[\d,]*\.?\d+$/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
function csvNumber(s) { const m = /^\(?-?[\d,]+\.\d{2}\)?$/.test(s); return m ? (s.startsWith('(') ? '-' : '') + s.replace(/[(),]/g, '') : s; }
function repCsvText() {
  const R = repTables(); const out = [[R.title]];
  R.tables.forEach(t => { out.push([]); if (t.title) out.push([t.title]); out.push(t.head); t.rows.forEach(r => out.push(r.k === 'sec' ? [r.c[0]] : r.c.map(c => csvNumber(String(c).trim())))); });
  return out.map(r => r.map(csvCell).join(',')).join('\n');
}
function exportCsv() { saveFile('tcn-' + ui.rep.kind + '-' + ui.rep.to + '.csv', repCsvText()); }
function accountantPack() {
  const keep = ui.rep.kind, files = [], from = ui.rep.from, to = ui.rep.to, bom = '\uFEFF', toCsv = rows => bom + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n', m2 = c => (c / 100).toFixed(2);
  let n = 0;
  try { REPORTS.forEach(([g, l]) => l.forEach(([id, name]) => { if (id === 'party') return; ui.rep.kind = id; files.push({ name: String(++n).padStart(2, '0') + '-' + id + '.csv', text: bom + repCsvText() + '\r\n' }); })); } finally { ui.rep.kind = keep; }
  const acc = new Map(S.accounts.map(a => [a.id, a])), jrows = [['Entry', 'Date', 'Source', 'Memo', 'Reference', 'Project', 'Customer or supplier', 'Account code', 'Account name', 'Debit', 'Credit']];
  S.entries.filter(e => e.date >= from && e.date <= to).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.no < b.no ? -1 : 1).forEach(e => e.lines.forEach(l => { const a = acc.get(l.acct) || {}; jrows.push([e.no, e.date, e.source, e.memo, e.ref, e.project || '', e.partyId ? partyName(e.partyId) : '', a.code || '', a.name || '', l.debit ? m2(l.debit) : '', l.credit ? m2(l.credit) : '']); }));
  files.push({ name: String(++n).padStart(2, '0') + '-journal-lines.csv', text: toCsv(jrows) });
  files.push({ name: String(++n).padStart(2, '0') + '-chart-of-accounts.csv', text: toCsv([['Code', 'Name', 'Type', 'Active']].concat(S.accounts.map(a => [a.code, a.name, a.type, a.active === false ? 'no' : 'yes']))) });
  files.unshift({ name: '00-read-me.txt', text: S.settings.name + '\r\nAccountant pack\r\nPeriod for range reports and the journal: ' + from + ' to ' + to + '\r\nAs-of reports (trial balance, balance sheet, aging, stock) are as of ' + to + '\r\nCreated ' + new Date().toISOString().slice(0, 10) + ' by ' + (ME && ME.name || '') + '\r\nAll files are CSV and open in Excel. Amounts are in ' + S.settings.currency + '. These are working figures to help prepare returns; your accountant confirms them.\r\n' });
  saveFile('accountant-pack-' + to + '.zip', zipFiles(files), 'application/zip');
}

/* ---- Excel (.xlsx) downloads ---- */
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const xlsxProps = title => ({ title, creator: (ME && ME.name) || '' });
function repSheet(name) { const R = repTables(), rows = xlsxTableRows(R, S.settings.name + ', amounts in ' + S.settings.currency); return { name, rows, widths: xlsxWidths(rows) }; }
function repName(id) { let n = id; REPORTS.forEach(([g, l]) => l.forEach(([i, nm]) => { if (i === id) n = nm; })); return n; }
function exportXlsx() { const R = repTables(); saveFile('tcn-' + ui.rep.kind + '-' + ui.rep.to + '.xlsx', xlsxBuild([repSheet(repName(ui.rep.kind))], xlsxProps(R.title)), XLSX_MIME); }
/* One simple list as a workbook: head = column titles; rows = arrays; money / int / date list the column numbers to store as real numbers or dates. */
function saveSheet(o) {
  const rows = [[{ v: o.title, s: 'title' }], [{ v: S.settings.name + ', amounts in ' + S.settings.currency, s: 'note' }], [], o.head.map((h, i) => ({ v: h, s: (o.money || []).concat(o.int || []).includes(i) ? 'headr' : 'head' }))];
  o.rows.forEach(r => rows.push(r.map((c, i) => {
    if (c === null || c === undefined || c === '') return null;
    if ((o.money || []).includes(i)) { const n = Number(String(c).replace(/,/g, '')); return isFinite(n) ? { v: n, s: 'money' } : String(c); }
    if ((o.int || []).includes(i)) { const n = Number(c); return isFinite(n) ? { v: n, s: 'int' } : String(c); }
    if ((o.date || []).includes(i) && /^\d{4}-\d{2}-\d{2}$/.test(c)) return { v: c, s: 'date' };
    return typeof c === 'number' ? c : String(c);
  })));
  const w = xlsxWidths(rows); o.head.forEach((h, i) => { w[i] = Math.max(w[i] || 8, Math.min(30, h.length + 2)); });
  saveFile(o.file, xlsxBuild([{ name: o.name || o.title, rows, widths: w, freeze: 4 }], xlsxProps(o.title)), XLSX_MIME);
}
function accountantPackXlsx() {
  const keep = ui.rep.kind, from = ui.rep.from, to = ui.rep.to, sheets = [], m2 = c => c / 100;
  try { REPORTS.forEach(([g, l]) => l.forEach(([id, name]) => { if (id === 'party') return; ui.rep.kind = id; sheets.push(repSheet(name)); })); } finally { ui.rep.kind = keep; }
  const acc = new Map(S.accounts.map(a => [a.id, a])), jr = [[{ v: 'Journal lines, ' + fmtDate(from) + ' to ' + fmtDate(to), s: 'title' }], [], ['Entry', 'Date', 'Source', 'Memo', 'Reference', 'Project', 'Customer or supplier', 'Account code', 'Account name', 'Debit', 'Credit'].map((h, i) => ({ v: h, s: i > 8 ? 'headr' : 'head' }))];
  S.entries.filter(e => e.date >= from && e.date <= to).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.no < b.no ? -1 : 1).forEach(e => e.lines.forEach(l => { const a = acc.get(l.acct) || {}; jr.push([e.no, { v: e.date, s: 'date' }, e.source, e.memo, e.ref, e.project || '', e.partyId ? partyName(e.partyId) : '', a.code || '', a.name || '', l.debit ? { v: m2(l.debit), s: 'money' } : null, l.credit ? { v: m2(l.credit), s: 'money' } : null]); }));
  const ca = [[{ v: 'Chart of accounts', s: 'title' }], [], ['Code', 'Name', 'Type', 'Active'].map(h => ({ v: h, s: 'head' }))].concat(S.accounts.map(a => [a.code, a.name, a.type, a.active === false ? 'no' : 'yes']));
  const info = [[{ v: S.settings.name, s: 'title' }], [{ v: 'Accountant pack', s: 'b' }], [], ['Period for range reports and the journal: ' + from + ' to ' + to], ['As-of reports (trial balance, balance sheet, aging, stock) are as of ' + to], ['Created ' + new Date().toISOString().slice(0, 10) + ' by ' + (ME && ME.name || '')], ['Amounts are in ' + S.settings.currency + '. These are working figures to help prepare returns; your accountant confirms them.'], [], [{ v: 'Sheets in this workbook', s: 'b' }]].concat(sheets.map(s => [s.name])).concat([['Journal lines'], ['Chart of accounts']]);
  sheets.unshift({ name: 'Read me', rows: info, widths: [90] });
  sheets.push({ name: 'Journal lines', rows: jr, widths: [10, 12, 12, 30, 14, 18, 22, 12, 28, 14, 14], freeze: 3 }, { name: 'Chart of accounts', rows: ca, widths: [10, 36, 16, 8], freeze: 3 });
  saveFile('accountant-pack-' + to + '.xlsx', xlsxBuild(sheets, xlsxProps('Accountant pack ' + to)), XLSX_MIME);
}
function saveFile(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type: type || 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
