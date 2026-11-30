/* ===== More reports: cash flow, year comparison, tax schedules (VAT, SLSP, SAWT, 2307), project budgets and statements ===== */
REPORTS.push(['Cash and comparison', [['cf', 'Cash flow statement'], ['cmp', 'Income statement comparison']]]);
REPORTS.push(['BIR working schedules', [['mtax', 'Monthly VAT and withholding summary'], ['slsp_s', 'Summary list of sales (SLS)'], ['slsp_p', 'Summary list of purchases (SLP)'], ['sawt', 'Creditable tax withheld by customers (SAWT)'], ['cert', 'Certificates for tax we withheld (2307)']]]);
REPORTS.push(['Projects and cost centers', [['budget', 'Project budget vs actual'], ['ccr', 'Profit by cost center']]]);
['cf', 'cmp', 'mtax', 'slsp_s', 'slsp_p', 'sawt', 'cert', 'ccr'].forEach(k => RANGE_REPORTS.push(k));
ui.rep.cmp = 'year'; ui.bf = null;

const E = (() => {
  const L = 'l', R = 'r', pct = (a, b) => b ? (Math.round((a - b) * 1000 / Math.abs(b)) / 10).toFixed(1) + '%' : '';
  const sec = t => ({ k: 'sec', c: [t] }), row = (...c) => ({ k: 'row', c }), sub = (...c) => ({ k: 'sub', c }), grand = (...c) => ({ k: 'grand', c });
  const note = t => `<span class="muted small">${t}</span>`;
  const f = {
    cf(from, to) {
      const c = cashFlow(S, from, to); const rows = [row('Cash and bank at the start', num(c.opening))];
      ['op', 'inv', 'fin'].forEach(k => { const s = c.sections[k]; rows.push(sec(s.label)); s.groups.forEach(g => { rows.push(row('   ' + g.label, num(g.amount))); g.items.forEach(i => rows.push(row('        ' + acctLabel(i.acct), num(i.amount)))); }); rows.push(sub('Net cash from ' + s.label.toLowerCase(), num(s.total))); });
      rows.push(grand('Net change in cash', num(c.net)), grand('Cash and bank at the end', num(c.closing)));
      return { title: 'Cash flow statement, ' + fmtDate(from) + ' to ' + fmtDate(to), note: (c.ok ? '<span class="chip good">Agrees with the cash and bank accounts</span> ' : '<span class="chip bad">Does not agree with the cash and bank accounts</span> ') + note('Shows where cash came from and went, grouped by what each payment or receipt was for.'), tables: [{ head: ['', 'Amount'], align: [L, R], rows }] };
    },
    party(from, to) {
      const parties = S.parties.slice().sort((a, b) => a.name.localeCompare(b.name));
      const sel = `<label class="f" for="r-party" style="max-width:440px">Customer or supplier<select id="r-party" data-bind="rep.party" data-rerender="1"><option value="">Choose…</option>${parties.map(p => `<option value="${esc(p.id)}" ${ui.rep.party === p.id ? 'selected' : ''}>${esc(p.name)}${p.kind === 'customer' ? ' (customer)' : p.kind === 'supplier' ? ' (supplier)' : ''}</option>`).join('')}</select></label>`;
      if (!ui.rep.party || !parties.some(p => p.id === ui.rep.party)) return { title: 'Customer or supplier journal history', before: sel, note: note('Choose a customer or supplier to list every journal entry related to them, with the dates above.'), tables: [] };
      const r = partyJournal(S, ui.rep.party, from, to), src = { invoice: 'Invoice', bill: 'Bill', payment: 'Payment', credit: 'Credit note', accrual: 'Accrual', reversal: 'Reversal', manual: 'Journal', asset: 'Asset', depreciation: 'Depreciation' }, rows = [];
      r.entries.forEach(e => {
        rows.push(sub(fmtDate(e.date), e.no, src[e.source] || e.source, e.memo + (e.ref ? ' · ' + e.ref : '') + (e.reversed ? ' (reversed)' : ''), '', ''));
        e.lines.forEach(l => rows.push(row('', '', '', '   ' + acctLabel(S.accounts.find(a => a.id === l.acct)), l.debit ? num(l.debit) : '', l.credit ? num(l.credit) : '')));
      });
      rows.push(grand('Total', '', '', r.entries.length + (r.entries.length === 1 ? ' entry' : ' entries'), num(r.debit), num(r.credit)));
      return { title: 'Journal history: ' + r.party.name + ', ' + fmtDate(from) + ' to ' + fmtDate(to), before: sel, note: note('Every entry created from this contact’s invoices or bills, payments, credit notes and accruals, and their reversals. Entries typed by hand in the journal appear here only when you chose this contact in the optional Customer or supplier field.'),
        tables: [{ head: ['Date', 'Entry', 'Source', 'Memo and account', 'Debit', 'Credit'], align: [L, L, L, L, R, R], rows }] };
    },
    cmp(from, to) {
      const mode = ui.rep.cmp, r = incomeCompare(S, from, to, mode); const rows = [];
      const part = (title, list, tot) => { rows.push(sec(title)); list.forEach(x => rows.push(row('   ' + acctLabel(x.acct), num(x.cur), num(x.prev), num(x.cur - x.prev), pct(x.cur, x.prev)))); if (tot) rows.push(sub('Total ' + title.toLowerCase(), num(tot[0]), num(tot[1]), num(tot[0] - tot[1]), pct(tot[0], tot[1]))); };
      part('Revenue', r.revenue, [r.cur.totalRevenue, r.prev.totalRevenue]); part('Cost of sales', r.cost, [r.cur.totalCost, r.prev.totalCost]);
      rows.push(grand('Gross profit', num(r.cur.gross), num(r.prev.gross), num(r.cur.gross - r.prev.gross), pct(r.cur.gross, r.prev.gross)));
      part('Operating expenses', r.opex, [r.cur.totalOpex, r.prev.totalOpex]); if (r.other.length) part('Other expenses', r.other, [r.cur.totalOther, r.prev.totalOther]);
      rows.push(grand('Net income', num(r.cur.net), num(r.prev.net), num(r.cur.net - r.prev.net), pct(r.cur.net, r.prev.net)));
      const ctl = `<label class="f" for="r-cmp" style="max-width:320px">Compare with<select id="r-cmp" data-bind="rep.cmp" data-rerender="1"><option value="year" ${mode === 'year' ? 'selected' : ''}>Same dates last year</option><option value="period" ${mode === 'period' ? 'selected' : ''}>The period just before</option></select></label>`;
      return { title: 'Income statement comparison', extra: '', before: ctl, note: note('Current: ' + fmtDate(from) + ' to ' + fmtDate(to) + '. Compared with ' + fmtDate(r.prior.from) + ' to ' + fmtDate(r.prior.to) + '.'), tables: [{ head: ['Account', 'Current', 'Compared', 'Change', '%'], align: [L, R, R, R, R], rows }] };
    },
    mtax(from, to) {
      const m = monthlyTax(S, from, to); const T = k => m.reduce((n, r) => n + r[k], 0);
      return { title: 'Monthly VAT and withholding summary, ' + fmtDate(from) + ' to ' + fmtDate(to), note: note('Month by month figures to help prepare the monthly and quarterly returns (2550Q, 1601-EQ, 0619-E). For a quarter, use the three months. Always check against the official forms.'),
        tables: [{ head: ['Month', 'VATable sales', 'Zero-rated', 'VAT-exempt', 'Output VAT', 'Input VAT', 'VAT payable', 'Tax we withheld', 'Tax withheld from us'], align: [L, R, R, R, R, R, R, R, R],
          rows: m.map(r => row(r.month, num(r.vatable), num(r.zero), num(r.exempt), num(r.outVat), num(r.inVat), num(r.net), num(r.ewt), num(r.cwt))).concat([grand('Total', num(T('vatable')), num(T('zero')), num(T('exempt')), num(T('outVat')), num(T('inVat')), num(T('net')), num(T('ewt')), num(T('cwt')))]) }] };
    },
    slsp_s: (from, to) => slspModel('invoice', from, to), slsp_p: (from, to) => slspModel('bill', from, to),
    sawt(from, to) {
      const w = withholdingSchedules(S, from, to);
      return { title: 'Creditable tax withheld by customers, ' + fmtDate(from) + ' to ' + fmtDate(to), note: note('The list behind your SAWT and the quarterly income tax credit. Match each line to the 2307 certificate the customer gave you. Add the BIR ATC code when you prepare the file.'),
        tables: [{ head: ['Customer', 'TIN', 'Address', 'Date', 'Invoice', 'Income payment', 'Tax withheld'], align: [L, L, L, L, L, R, R], rows: w.cwt.map(x => { const p = S.parties.find(q => q.name === x.party) || {}; return row(x.party, x.tin || p.tin || '', p.address || '', fmtDate(x.date), x.number, num(x.applied), num(x.amount)); }).concat([grand('Total', '', '', '', '', '', num(w.totalCwt))]) }] };
    },
    cert(from, to) {
      const list = certs2307(S, from, to);
      return { title: 'Certificates for tax we withheld, ' + fmtDate(from) + ' to ' + fmtDate(to), note: note('One working certificate per supplier. Suppliers need the official BIR Form 2307 from you: copy these figures into it.'),
        tables: [{ head: ['Supplier', 'TIN', 'Income payments', 'Tax withheld'], align: [L, L, R, R], rows: list.map(r => row(r.party, r.tin || '', num(r.base), num(r.tax))).concat(list.length ? [grand('Total', '', num(list.reduce((n, r) => n + r.base, 0)), num(list.reduce((n, r) => n + r.tax, 0)))] : []) }],
        extra: list.length ? `<div class="row">${list.map((r, i) => `<button class="btn ghost sm" data-act="print2307" data-i="${i}">Print for ${esc(r.party)}</button>`).join('')}</div>` : '' };
    },
    ccr(from, to) {
      const r = costCenterReport(S, from, to), T = r.total;
      return { title: 'Profit by cost center, ' + fmtDate(from) + ' to ' + fmtDate(to), note: note('Each entry, and each journal line that has its own cost center, counts toward that cost center. Entries without one appear under "Not assigned", so the total matches the income statement.'),
        tables: [{ head: ['Cost center', 'Revenue', 'Cost of sales', 'Expenses', 'Profit'], align: [L, R, R, R, R], rows: r.rows.map(x => row(x.name, num(x.revenue), num(x.cost), num(x.expenses), num(x.profit))).concat([grand('Total', num(T.revenue), num(T.cost), num(T.expenses), num(T.profit))]) }] };
    },
    budget() {
      const rows = budgetReport(S); const T = k => rows.reduce((n, r) => n + r[k], 0);
      const bf = ui.bf;
      const form = bf ? `<form class="panel stack" data-form="budget" novalidate><h3>Budget for ${esc(bf.project)}</h3><div class="grid2"><label class="f" for="bf-rev">Expected revenue (₱)<input id="bf-rev" class="mono" inputmode="decimal" value="${esc(bf.revenue)}" data-bind="bf.revenue"></label><label class="f" for="bf-cost">Budgeted cost (₱)<input id="bf-cost" class="mono" inputmode="decimal" value="${esc(bf.cost)}" data-bind="bf.cost"></label></div>
        <label class="f" for="bf-note">Note<input id="bf-note" value="${esc(bf.note)}" data-bind="bf.note"></label>${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}<div class="row"><button class="btn sm" type="submit">Save budget</button><button type="button" class="btn ghost sm" data-act="cancel">Cancel</button></div></form>` : '';
      const acts = `<div class="tblbox"><table style="min-width:520px"><thead><tr><th>Project</th><th>Budget</th><th></th></tr></thead><tbody>${rows.map((r, i) => `<tr><td class="acct"><b>${esc(r.project)}</b></td><td class="small">${r.budgetRevenue || r.budgetCost ? 'Set' : '<span class="muted">Not set</span>'}</td><td><div class="row" style="flex-wrap:nowrap">${can('staff') ? `<button class="btn ghost sm" data-act="editBudget" data-i="${i}">Set budget</button>` : ''}<button class="btn ghost sm" data-act="printStatement" data-i="${i}">Client statement</button></div></td></tr>`).join('') || '<tr><td colspan="3" class="empty">No projects yet. Tag an invoice or bill with a project name.</td></tr>'}</tbody></table></div>`;
      return { title: 'Project budget vs actual', note: note('Actual figures come from entries tagged with the project, over its whole life. Cost includes cost of sales and expenses tagged to it.'),
        tables: [{ head: ['Project', 'Budget revenue', 'Actual revenue', 'Budget cost', 'Actual cost', 'Cost used', 'Margin'], align: [L, R, R, R, R, R, R],
          rows: rows.map(r => row(r.project, r.budgetRevenue ? num(r.budgetRevenue) : '', num(r.revenue), r.budgetCost ? num(r.budgetCost) : '', num(r.cost), r.costUsed === null ? '' : r.costUsed + '%', num(r.margin))).concat(rows.length ? [grand('Total', num(T('budgetRevenue')), num(T('revenue')), num(T('budgetCost')), num(T('cost')), '', num(T('margin')))] : []) }], extra: form + acts };
    },
  };
  function slspModel(kind, from, to) {
    const list = slsp(S, kind, from, to), T = k => list.reduce((n, r) => n + r[k], 0), s = kind === 'invoice';
    return { title: (s ? 'Summary list of sales' : 'Summary list of purchases') + ', ' + fmtDate(from) + ' to ' + fmtDate(to), note: note('Grouped by ' + (s ? 'customer' : 'supplier') + ' for the quarterly VAT listing (SLSP). Credit notes are netted off. Download the CSV for the data file.'),
      tables: [{ head: ['TIN', s ? 'Customer' : 'Supplier', 'Address', 'Gross', 'Exempt', 'Zero-rated', 'Taxable', 'VAT'], align: [L, L, L, R, R, R, R, R], rows: list.map(r => row(r.tin || '', r.party, r.address || '', num(r.gross), num(r.exempt), num(r.zero), num(r.taxable), num(r.vat))).concat([grand('Total', '', '', '', num(T('gross')), num(T('exempt')), num(T('zero')), num(T('taxable')), num(T('vat')))]) }] };
  }
  return f;
})();

/* ---- Printing: working 2307 and project statement ---- */
function print2307HTML(r, from, to) {
  const st = S.settings;
  return `<div class="payslip"><h2 style="text-align:center">Certificate of Creditable Tax Withheld at Source</h2><p style="text-align:center;margin-top:-6px">Working copy to prepare BIR Form 2307 · period ${fmtDate(from)} to ${fmtDate(to)}</p>
    <p><b>Payee (supplier):</b> ${esc(r.party)}${r.tin ? ' · TIN ' + esc(r.tin) : ''}${r.address ? '<br>' + esc(r.address) : ''}</p><p><b>Payor (withholding agent):</b> ${esc(st.name)}${st.tin ? ' · TIN ' + esc(st.tin) : ''}${st.address ? '<br>' + esc(st.address) : ''}</p>
    <table><thead><tr><th>Date</th><th>Bill</th><th class="r">Income payment</th><th class="r">Rate</th><th class="r">Tax withheld</th></tr></thead><tbody>
    ${r.rows.map(x => `<tr><td>${fmtDate(x.date)}</td><td>${esc(x.number)}</td><td class="num">${num(x.base)}</td><td class="num">${x.rate}%</td><td class="num">${num(x.amount)}</td></tr>`).join('')}
    <tr class="grand"><td colspan="2">Total</td><td class="num">${num(r.base)}</td><td></td><td class="num">${num(r.tax)}</td></tr></tbody></table>
    <p style="margin-top:34px">Authorized signatory: ______________________________</p><p style="font-size:12px">Figures are taken from the books. The official BIR Form 2307, with the ATC code, is what the supplier files.</p></div>`;
}
function statementHTML(project) {
  const st = projectStatement(S, project), s = S.settings;
  return `<div class="payslip"><div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px"><div><h2>${esc(s.name)}</h2><div>${esc(s.address || '')}${s.tin ? '<br>TIN ' + esc(s.tin) : ''}</div></div><div style="text-align:right"><h2>Project statement</h2><div><b>${esc(project)}</b></div><div>As of ${fmtDate(today)}</div></div></div>
    <table style="margin-top:14px"><thead><tr><th>Invoice</th><th>Date</th><th>Customer</th><th class="r">Amount</th><th class="r">Paid</th><th class="r">Credits</th><th class="r">Balance</th></tr></thead><tbody>
    ${st.invoices.map(r => `<tr><td>${esc(r.doc.number)}</td><td>${fmtDate(r.doc.date)}</td><td>${esc(r.doc.party)}</td><td class="num">${num(r.doc.total)}</td><td class="num">${num(r.paid)}</td><td class="num">${num(r.credited)}</td><td class="num">${num(r.balance)}</td></tr>`).join('') || '<tr><td colspan="7">No invoices.</td></tr>'}
    <tr class="grand"><td colspan="3">Total</td><td class="num">${num(st.total)}</td><td class="num">${num(st.paid)}</td><td class="num">${num(st.credited)}</td><td class="num">${num(st.balance)}</td></tr></tbody></table>
    ${st.depositsHeld ? `<p>Down payments held for this project, not yet applied: <b>${num(st.depositsHeld)}</b></p>` : ''}<p style="margin-top:20px"><b>Balance due: ${num(st.balance)}</b></p></div>`;
}

const REP2_ACTIONS = {
  print2307: b => { const list = certs2307(S, ui.rep.from, ui.rep.to), r = list[Number(b.dataset.i)]; if (r) printHTML(print2307HTML(r, ui.rep.from, ui.rep.to)); },
  printStatement: b => { const r = budgetReport(S)[Number(b.dataset.i)]; if (r) printHTML(statementHTML(r.project)); },
  editBudget: b => { const r = budgetReport(S)[Number(b.dataset.i)], bd = S.settings.budgets && S.settings.budgets[r.project] || {}; ui.err = ''; ui.bf = { project: r.project, revenue: bd.revenue ? inputVal(bd.revenue) : '', cost: bd.cost ? inputVal(bd.cost) : '', note: bd.note || '' }; render(); },
};
const REP2_FORMS = { budget: async () => { const f = ui.bf; if (await op('setBudget', { project: f.project, revenue: toCents(f.revenue), cost: toCents(f.cost), note: f.note }, 'Budget saved')) { ui.bf = null; render(); } } };
