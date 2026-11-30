/* ===== Payroll: leave ledger, holiday calendar, year-end tax (BIR 2316 data) ===== */
ui.pay.lvYear = String(new Date().getFullYear()); ui.pay.lv = null; ui.pay.hf = null; ui.pay.yr = String(new Date().getFullYear());
const newLeave = () => ({ emp: (PAYR.employees.find(e => e.status === 'active') || {}).id || '', date: today, days: '1', type: 'vacation', note: '' });

function leaveNote(e, f) {
  const p = runPeriod(f), un = unpaidLeaveDays(PAYR, e.id, p.from, p.to), hol = holidaysIn(PAYR, p.from, p.to);
  const bits = [];
  if (un) bits.push(`<span class="chip warn">Unpaid leave in this period: ${un} day(s). ${e.rateType === 'daily' ? 'Leave them out of days worked.' : 'Enter them as days absent.'}</span>`);
  if (hol.length) bits.push(`<span class="muted small">Holidays: ${hol.map(h => esc(h.name) + ' ' + fmtDate(h.date).replace(/ \d{4}$/, '') + (h.type === 'regular' ? ' (regular)' : ' (special)')).join(', ')}</span>`);
  return bits.length ? `<div class="slip-note">${bits.join(' ')}</div>` : '';
}

function viewLeave() {
  const y = ui.pay.lvYear, bal = leaveBalances(PAYR, y), f = ui.pay.lv, h = ui.pay.hf;
  const leaves = (PAYR.leaves || []).filter(l => l.date.slice(0, 4) === y).sort((a, b) => b.date.localeCompare(a.date));
  const hol = (PAYR.holidays || []).filter(x => x.date.slice(0, 4) === y);
  const nm = id => (PAYR.employees.find(e => e.id === id) || {}).name || '—';
  return `<div class="row" style="align-items:flex-end"><label class="f" for="lv-year" style="max-width:140px">Year<input id="lv-year" class="mono" value="${esc(y)}" data-bind="pay.lvYear" data-rerender="1" inputmode="numeric"></label>
      ${f ? '' : '<button class="btn" data-act="newLeave">Record leave</button>'}</div>
    ${f ? `<form class="panel stack" data-form="leave" novalidate><h2>Record leave</h2><div class="grid2">
      <label class="f" for="lf-emp">Employee<select id="lf-emp" data-bind="pay.lv.emp">${PAYR.employees.filter(e => e.status === 'active').map(e => `<option value="${e.id}" ${f.emp === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></label>
      <label class="f" for="lf-type">Type<select id="lf-type" data-bind="pay.lv.type">${Object.entries(LEAVE_TYPES).map(([k, l]) => `<option value="${k}" ${f.type === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="f" for="lf-date">Date<input id="lf-date" type="date" value="${esc(f.date)}" data-bind="pay.lv.date"></label>
      <label class="f" for="lf-days">Days (halves allowed)<input id="lf-days" class="mono" inputmode="decimal" value="${esc(f.days)}" data-bind="pay.lv.days"></label>
      <label class="f" for="lf-note">Note (optional)<input id="lf-note" value="${esc(f.note)}" data-bind="pay.lv.note"></label></div>
      <div class="small muted">Paid leave uses the employee's yearly credit. Leave without pay does not, and should be entered as absent days in that period's payroll.</div>
      ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}<div class="row"><button class="btn" type="submit">Save leave</button><button type="button" class="btn ghost" data-act="cancelLeave">Cancel</button></div></form>` : ''}
    <section class="panel stack"><h2>Leave credits in ${esc(y)}</h2>
      <p class="muted small" style="margin:0">Every employee who has worked a year is entitled to at least 5 days of paid service incentive leave. Set each employee's yearly credit on the Employees tab. Unused days can be converted to cash at the daily rate (shown below).</p>
      <div class="tblbox"><table style="min-width:640px"><thead><tr><th>Employee</th><th class="r">Credit</th><th class="r">Paid leave taken</th><th class="r">Without pay</th><th class="r">Left</th><th class="r">Cash value of days left</th></tr></thead><tbody>
      ${bal.map(r => `<tr><td class="acct"><b>${esc(r.emp.name)}</b></td><td class="num">${r.credit}</td><td class="num">${r.paid}</td><td class="num">${r.unpaid}</td><td class="num"><b>${r.left}</b></td><td class="num">${num(r.cash)}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">No employees yet.</td></tr>'}</tbody></table></div></section>
    <section class="panel stack"><h2>Leave taken in ${esc(y)}</h2><div class="tblbox"><table style="min-width:560px"><thead><tr><th>Date</th><th>Employee</th><th>Type</th><th class="r">Days</th><th>Note</th><th></th></tr></thead><tbody>
      ${leaves.map(l => `<tr><td style="white-space:nowrap">${fmtDate(l.date)}</td><td class="acct">${esc(nm(l.emp))}</td><td class="small">${esc(LEAVE_TYPES[l.type])}</td><td class="num">${l.days}</td><td class="small">${esc(l.note)}</td><td><button class="btn ghost sm" data-act="delLeave" data-id="${l.id}">Remove</button></td></tr>`).join('') || '<tr><td colspan="6" class="empty">No leave recorded.</td></tr>'}</tbody></table></div></section>
    <section class="panel stack"><h2>Holiday calendar ${esc(y)}</h2>
      <p class="muted small" style="margin:0">Regular holidays pay double when worked (an extra 100% of the daily rate) and daily-paid staff are paid even if they do not work. Special non-working days pay an extra 30% when worked. Enter the days in each pay run. The starter list has the usual holidays; add Eid al-Fitr, Eid al-Adha, Chinese New Year and any special proclamations yourself, and check the list against the official proclamation.</p>
      <div class="row"><button class="btn ghost sm" data-act="starterHol">Add the usual ${esc(y)} holidays</button>${h ? '' : '<button class="btn ghost sm" data-act="newHol">Add a holiday</button>'}</div>
      ${h ? `<form class="row" data-form="holiday" novalidate style="align-items:flex-end"><label class="f" for="hf-date">Date<input id="hf-date" type="date" value="${esc(h.date)}" data-bind="pay.hf.date"></label><label class="f" for="hf-name" style="min-width:200px">Name<input id="hf-name" value="${esc(h.name)}" data-bind="pay.hf.name"></label>
        <label class="f" for="hf-type">Type<select id="hf-type" data-bind="pay.hf.type"><option value="regular" ${h.type === 'regular' ? 'selected' : ''}>Regular holiday</option><option value="special" ${h.type === 'special' ? 'selected' : ''}>Special non-working day</option></select></label>
        <button class="btn sm" type="submit">Save</button><button type="button" class="btn ghost sm" data-act="cancelHol">Cancel</button></form>${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}` : ''}
      <div class="tblbox"><table style="min-width:480px"><thead><tr><th>Date</th><th>Holiday</th><th>Type</th><th></th></tr></thead><tbody>
      ${hol.map(x => `<tr><td style="white-space:nowrap">${fmtDate(x.date)}</td><td class="acct">${esc(x.name)}</td><td class="small">${esc(HOLIDAY_TYPES[x.type])}</td><td><div class="row" style="flex-wrap:nowrap"><button class="btn ghost sm" data-act="editHol" data-id="${x.id}">Edit</button><button class="btn ghost sm" data-act="delHol" data-id="${x.id}">Remove</button></div></td></tr>`).join('') || '<tr><td colspan="4" class="empty">No holidays for this year yet.</td></tr>'}</tbody></table></div></section>`;
}

function viewYear() {
  const y = ui.pay.yr, a = annualize(PAYR, y), T = a.totals;
  return `<div class="row" style="align-items:flex-end"><label class="f" for="yr-year" style="max-width:140px">Tax year<input id="yr-year" class="mono" value="${esc(y)}" data-bind="pay.yr" data-rerender="1" inputmode="numeric"></label></div>
    <section class="panel stack"><h2>Year-end tax adjustment for ${esc(y)}</h2>
      <p class="muted small" style="margin:0">Adds up each employee's pay for the year from posted runs, works out the tax due for the whole year using the annual rates, and compares it with the tax already withheld. A positive difference is tax still to withhold; a negative one is an over-withholding to refund. 13th month pay and other benefits are exempt up to ₱90,000. Work from the pay dates in ${esc(y)}.</p>
      <div class="tblbox"><table style="min-width:900px"><thead><tr><th>Employee</th><th class="r">Gross pay</th><th class="r">Non-taxable and contributions</th><th class="r">13th month</th><th class="r">Taxable income</th><th class="r">Tax due</th><th class="r">Tax withheld</th><th class="r">To withhold / (refund)</th><th></th></tr></thead><tbody>
      ${a.rows.map((r, i) => `<tr><td class="acct"><b>${esc(r.name)}</b>${r.mwe ? ' <span class="chip">Minimum wage</span>' : ''}<div class="muted small">${r.tin ? 'TIN ' + esc(r.tin) : 'No TIN on file'}</div></td><td class="num">${num(r.gross)}</td><td class="num">${num(r.nonTaxable + r.gov)}</td><td class="num">${num(r.thirteenth)}</td><td class="num">${num(r.taxable)}</td><td class="num">${num(r.due)}</td><td class="num">${num(r.wht)}</td><td class="num"><b>${r.diff < 0 ? '(' + num(-r.diff) + ')' : num(r.diff)}</b></td><td><button class="btn ghost sm" data-act="print2316" data-i="${i}">Print 2316 data</button></td></tr>`).join('') || '<tr><td colspan="9" class="empty">No posted payroll with a pay date in this year.</td></tr>'}
      ${a.rows.length ? `<tr class="grand"><td>Total</td><td class="num">${num(T.gross)}</td><td class="num">${num(T.nonTaxable + T.gov)}</td><td class="num">${num(T.thirteenth)}</td><td class="num">${num(T.taxable)}</td><td class="num">${num(T.due)}</td><td class="num">${num(T.wht)}</td><td class="num">${T.diff < 0 ? '(' + num(-T.diff) + ')' : num(T.diff)}</td><td></td></tr>` : ''}</tbody></table></div>
      <div class="note">This is the data for BIR Form 2316 and the annual alphalist. It does not post the adjustment or file anything. Settle any difference in the last payroll of the year or with your accountant, then use the official forms. Employees who joined mid-year with pay from a previous employer need that employer's figures added by hand.</div></section>`;
}
function f2316HTML(r, y) {
  const s = S.settings, row = (l, v, b) => `<tr${b ? ' class="sub"' : ''}><td>${l}</td><td class="num">${num(v)}</td></tr>`;
  return `<div class="payslip"><h2 style="text-align:center">Certificate of Compensation Payment and Tax Withheld</h2><p style="text-align:center;margin-top:-6px">Working data for BIR Form 2316 · for the year ${esc(y)}</p>
    <p><b>Employee:</b> ${esc(r.name)}${r.tin ? ' · TIN ' + esc(r.tin) : ''}${r.position ? ' · ' + esc(r.position) : ''}</p><p><b>Employer:</b> ${esc(s.name)}${s.tin ? ' · TIN ' + esc(s.tin) : ''}${s.address ? '<br>' + esc(s.address) : ''}</p>
    <table><thead><tr><th>Item</th><th class="r">Amount</th></tr></thead><tbody>
    ${row('Gross compensation income (regular pay)', r.gross)}${row('13th month pay and other benefits', r.thirteenth)}
    ${row('Less: 13th month pay and other benefits, tax-exempt part', -r.thirteenthExempt)}${row('Less: de minimis benefits and other non-taxable pay', -r.nonTaxable)}${row('Less: SSS, PhilHealth and Pag-IBIG (employee share)', -r.gov)}
    ${row('Taxable compensation income', r.taxable, true)}${row('Tax due for the year', r.due, true)}${row('Tax withheld (January to December)', r.wht)}
    ${row(r.diff > 0 ? 'Still to withhold' : 'Over-withheld, to refund', Math.abs(r.diff), true)}</tbody></table>
    <p style="margin-top:34px">Employer signature: ______________________________ &nbsp; Employee signature: ______________________________</p><p style="font-size:12px">Figures come from the posted payroll runs. The official BIR Form 2316 is what is signed and filed.</p></div>`;
}

ui.pay.ln = null;
const newLoan = () => ({ empId: (PAYR.employees.find(e => e.status === 'active') || {}).id || '', kind: 'sss', label: '', principal: '', amort: '', start: today, ref: '', account: '', date: today });
function viewLoans() {
  const f = ui.pay.ln, nm = id => (PAYR.employees.find(e => e.id === id) || { name: '(removed)' }).name, loans = (PAYR.loans || []).slice().reverse();
  const act = loans.filter(l => l.status === 'active').reduce((n, l) => n + l.balance, 0);
  return `<div class="row"><button class="btn" data-act="newLoan">Add loan or advance</button></div>
    ${f ? `<form class="panel stack" data-form="loan" novalidate><h2>New loan or cash advance</h2><div class="grid2">
      <label class="f" for="ln-emp">Employee<select id="ln-emp" data-bind="pay.ln.empId">${PAYR.employees.filter(e => e.status === 'active').map(e => `<option value="${e.id}" ${f.empId === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></label>
      <label class="f" for="ln-kind">Type<select id="ln-kind" data-bind="pay.ln.kind" data-rerender="1">${Object.entries(LOAN_KINDS).map(([k, l]) => `<option value="${k}" ${f.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="f" for="ln-amt">${f.kind === 'advance' ? 'Amount advanced' : 'Loan amount to be repaid through payroll'}<input id="ln-amt" class="mono" inputmode="decimal" value="${esc(f.principal)}" data-bind="pay.ln.principal"></label>
      <label class="f" for="ln-am">Deduction each pay<input id="ln-am" class="mono" inputmode="decimal" value="${esc(f.amort)}" data-bind="pay.ln.amort"></label>
      <label class="f" for="ln-st">Start deducting from pay dated<input id="ln-st" type="date" value="${esc(f.start)}" data-bind="pay.ln.start"></label>
      <label class="f" for="ln-ref">Loan or reference no. (optional)<input id="ln-ref" value="${esc(f.ref)}" data-bind="pay.ln.ref"></label>
      <label class="f" for="ln-lb">Note (optional)<input id="ln-lb" value="${esc(f.label)}" data-bind="pay.ln.label"></label>
      ${f.kind === 'advance' ? `<label class="f" for="ln-ac">Paid from<select id="ln-ac" data-bind="pay.ln.account">${acctOptions(cashAccounts(), f.account, 'Already recorded in the books')}</select></label>${f.account ? `<label class="f" for="ln-dt">Date given<input id="ln-dt" type="date" value="${esc(f.date)}" data-bind="pay.ln.date"></label>` : ''}` : ''}</div>
      <div class="small muted">${f.kind === 'advance' ? 'Choosing an account records the cash going out against Employee advances. Each pay run then deducts the amount automatically and clears the advance.' : 'The deduction is taken from pay automatically on every run from the start date, and credited to the loan liability account until you remit it.'} The last deduction is only whatever is left. You can switch off automatic deductions for one employee in a run.</div>
      ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}<div class="row"><button class="btn" type="submit">Save</button><button type="button" class="btn ghost" data-act="cancelLoan">Cancel</button></div></form>` : ''}
    <section class="panel stack"><h2>Loans and advances</h2><p class="muted small" style="margin:0">Still to be deducted: <b>${num(act)}</b></p>
      <div class="tblbox"><table style="min-width:720px"><thead><tr><th>Employee</th><th>Type</th><th class="r">Amount</th><th class="r">Each pay</th><th class="r">Balance</th><th>Status</th><th></th></tr></thead><tbody>
      ${loans.map(l => `<tr><td class="acct"><b>${esc(nm(l.empId))}</b><div class="small muted">${esc(l.label || '')}${l.ref ? ' · ' + esc(l.ref) : ''}</div></td><td class="small">${esc(LOAN_KINDS[l.kind])}</td><td class="num">${num(l.principal)}</td><td class="num">${num(l.amort)}</td><td class="num"><b>${num(l.balance)}</b></td><td><span class="chip ${l.status === 'active' ? 'warn' : l.status === 'done' ? 'good' : ''}">${l.status === 'active' ? 'Deducting' : l.status === 'done' ? 'Fully paid' : 'Closed'}</span><div class="small muted">${l.history.length} deduction(s)</div></td><td>${l.status === 'active' ? `<button class="btn ghost sm" data-act="closeLoan" data-id="${l.id}">Stop deducting</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">No loans or advances yet.</td></tr>'}</tbody></table></div></section>`;
}
const PAY2_ACTIONS = {
  newLoan: () => { ui.err = ''; ui.pay.ln = newLoan(); render(); }, cancelLoan: () => { ui.pay.ln = null; ui.err = ''; render(); },
  closeLoan: b => op('payroll.cancelLoan', { id: b.dataset.id }, 'Stopped').then(ok => { if (ok) render(); }),
  newLeave: () => { ui.err = ''; ui.pay.lv = newLeave(); render(); }, cancelLeave: () => { ui.pay.lv = null; ui.err = ''; render(); },
  delLeave: b => op('payroll.deleteLeave', { id: b.dataset.id }, 'Leave removed').then(ok => { if (ok) render(); }),
  newHol: () => { ui.err = ''; ui.pay.hf = { id: '', date: ui.pay.lvYear + '-01-01', name: '', type: 'regular' }; render(); },
  editHol: b => { const h = PAYR.holidays.find(x => x.id === b.dataset.id); ui.err = ''; ui.pay.hf = Object.assign({}, h); render(); },
  cancelHol: () => { ui.pay.hf = null; ui.err = ''; render(); },
  delHol: b => op('payroll.deleteHoliday', { id: b.dataset.id }, 'Holiday removed').then(ok => { if (ok) render(); }),
  starterHol: () => op('payroll.starterHolidays', { year: Number(ui.pay.lvYear) }, 'Holidays added').then(ok => { if (ok) render(); }),
  print2316: b => { const a = annualize(PAYR, ui.pay.yr), r = a.rows[Number(b.dataset.i)]; if (r) printHTML(f2316HTML(r, ui.pay.yr)); },
};
const PAY2_FORMS = {
  loan: async () => { const f = ui.pay.ln; if (await op('payroll.saveLoan', { empId: f.empId, kind: f.kind, label: f.label, principal: toCents(f.principal), amort: toCents(f.amort), start: f.start, ref: f.ref, account: f.kind === 'advance' ? f.account : '', date: f.date }, 'Saved')) { ui.pay.ln = null; render(); } },
  leave: async () => { const f = ui.pay.lv; if (await op('payroll.saveLeave', { emp: f.emp, date: f.date, days: Number(f.days), type: f.type, note: f.note }, 'Leave saved')) { ui.pay.lv = null; render(); } },
  holiday: async () => { const f = ui.pay.hf; if (await op('payroll.saveHoliday', { id: f.id, date: f.date, name: f.name, type: f.type }, 'Holiday saved')) { ui.pay.hf = null; render(); } },
};
