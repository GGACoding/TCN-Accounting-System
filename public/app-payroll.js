/* ===== Payroll, Team, Setup ===== */
const FACTOR_LABEL = { 261: '261 days a year (5-day work week)', 313: '313 days a year (6-day work week)', 365: '365 days a year (every day paid)' };
const TIMING_LABEL = { split: 'Half in each pay period', first: 'All in the first pay period of the month', second: 'All in the second pay period of the month' };
const pad2 = n => String(n).padStart(2, '0');

function defaultRunForm(type) {
  const d = new Date(); const day = d.getDate(); let y = d.getFullYear(), m = d.getMonth() + 1, half = 1;
  const monthly = PAYR.settings.schedule === 'monthly';
  if (monthly || day < 16) { if (!monthly) half = 2; m -= 1; if (m < 1) { m = 12; y -= 1; } } else half = 1;
  const f = { type, month: y + '-' + pad2(m), half, year: String(d.getFullYear()), payDate: '', project: '', cc: '', inputs: {}, label: '' };
  f.payDate = runPeriod(f).to; if (type === '13th') f.payDate = f.year + '-12-15';
  PAYR.employees.filter(e => e.status === 'active').forEach(e => { f.inputs[e.id] = { include: true, daysWorked: e.rateType === 'daily' ? (monthly ? '26' : '13') : '', daysAbsent: '', lateMin: '', otHours: '', ndHours: '', regHolWorked: '', regHolUnworked: '', specHolWorked: '', holidayPay: '', otherTaxable: '', sssLoan: '', hdmfLoan: '', advance: '', otherDed: '', amount: '' }; });
  return f;
}
function runPeriod(f) {
  if (f.type === '13th') return { from: f.year + '-01-01', to: f.year + '-12-31', idx: 1 };
  const [y, m] = f.month.split('-').map(Number); const last = new Date(y, m, 0).getDate();
  if (PAYR.settings.schedule === 'monthly') return { from: f.month + '-01', to: f.month + '-' + pad2(last), idx: 1 };
  return f.half === 1 ? { from: f.month + '-01', to: f.month + '-15', idx: 1 } : { from: f.month + '-16', to: f.month + '-' + pad2(last), idx: 2 };
}
function slipInput(i) {
  const c = x => toCents(x), n = x => Number(x) || 0;
  return { daysWorked: n(i.daysWorked), daysAbsent: n(i.daysAbsent), lateMin: n(i.lateMin), otHours: n(i.otHours), ndHours: n(i.ndHours), holidayPay: c(i.holidayPay), regHolWorked: n(i.regHolWorked), regHolUnworked: n(i.regHolUnworked), specHolWorked: n(i.specHolWorked), otherTaxable: c(i.otherTaxable),
    loans: [{ kind: 'sss', amount: c(i.sssLoan) }, { kind: 'hdmf', amount: c(i.hdmfLoan) }, { kind: 'advance', amount: c(i.advance) }, { kind: 'other', amount: c(i.otherDed) }].filter(l => l.amount) };
}
function runSlipPreview(e, f) {
  const i = f.inputs[e.id]; const p = runPeriod(f);
  if (f.type === '13th') return computeThirteenth(e, ytdBasic(PAYR, e.id, f.year), i.amount === '' ? undefined : toCents(i.amount));
  const inp = slipInput(i), auto = i.noAuto ? [] : loanDue(PAYR, e.id, f.payDate || p.to);
  if (auto.length) inp.loans = inp.loans.concat(auto.map(l => ({ kind: l.kind, label: l.label, amount: l.amount })));
  return computeSlip(e, inp, { settings: PAYR.settings, periodIdx: p.idx });
}
function slipSummaryHTML(e, f) {
  const s = runSlipPreview(e, f);
  if (f.type === '13th') return `<span>Basic pay earned this year <b>${num(s.basicYtd)}</b></span><span>13th month <b>${num(s.amount)}</b></span>${s.excess ? `<span class="chip warn">Taxable excess ${num(s.excess)}</span>` : '<span class="chip good">Tax-exempt</span>'}`;
  return `<span>Gross <b>${num(s.gross)}</b></span><span>SSS <b>${num(s.sssEE)}</b></span><span>PhilHealth <b>${num(s.phicEE)}</b></span><span>Pag-IBIG <b>${num(s.hdmfEE)}</b></span><span>Tax <b>${num(s.wht)}</b></span><span>Net pay <b>${num(s.net)}</b></span>${s.net < 0 ? '<span class="chip bad">Negative</span>' : ''}`;
}
function updateRunPreview() {
  const f = ui.pay.runForm; if (!f) return;
  let g = 0, n = 0;
  PAYR.employees.filter(e => e.status === 'active').forEach(e => {
    const i = f.inputs[e.id]; const el = document.getElementById('rs-' + e.id); const s = runSlipPreview(e, f);
    if (el) el.innerHTML = slipSummaryHTML(e, f);
    if (i.include) { g += s.gross; n += s.net; }
  });
  const t = document.getElementById('run-tot'); if (t) t.innerHTML = `<span>Total gross <b>${num(g)}</b></span><span>Total net pay <b>${num(n)}</b></span>`;
  const pl = document.getElementById('run-period'); if (pl) { const p = runPeriod(f); pl.textContent = fmtDate(p.from) + ' to ' + fmtDate(p.to); }
}
function loanNote(e, f) {
  const due = loanDue(PAYR, e.id, f.payDate || runPeriod(f).to); const skip = f.inputs[e.id].noAuto;
  if (!due.length && !(PAYR.loans || []).some(l => l.empId === e.id && l.status === 'active')) return '';
  return `<div class="small"><span class="muted">${skip ? 'Automatic loan deductions are off for this run.' : due.length ? 'Automatic deductions: ' + due.map(l => esc(l.label) + ' ' + num(l.amount)).join(', ') + '.' : 'No loan deduction is due on this pay date.'}</span> <label class="chk" for="ri-${e.id}-na"><input id="ri-${e.id}-na" type="checkbox" ${skip ? 'checked' : ''} data-bind="pay.runForm.inputs.${e.id}.noAuto" data-update="run">Skip them this run</label></div>`;
}
function runForm() {
  const f = ui.pay.runForm, st = PAYR.settings, nd = ndCfg(PAYR), p = runPeriod(f), emps = PAYR.employees.filter(e => e.status === 'active');
  const field = (e, key, label, ph) => `<label class="f" for="ri-${e.id}-${key}">${label}<input class="mono" id="ri-${e.id}-${key}" inputmode="decimal" placeholder="${ph || '0'}" value="${esc(f.inputs[e.id][key])}" data-bind="pay.runForm.inputs.${e.id}.${key}" data-update="run"></label>`;
  return `<form class="panel stack" data-form="run" novalidate><h2>New ${f.type === '13th' ? '13th month pay' : 'payroll'} run</h2>
    <div class="row"><div class="seg" role="group" aria-label="Run type"><button type="button" data-act="runType" data-k="regular" aria-pressed="${f.type === 'regular'}">Regular pay</button><button type="button" data-act="runType" data-k="13th" aria-pressed="${f.type === '13th'}">13th month pay</button></div></div>
    <div class="grid2">
      ${f.type === '13th' ? `<label class="f" for="rf-year">Year<input id="rf-year" class="mono" value="${esc(f.year)}" data-bind="pay.runForm.year" data-update="run"></label>`
        : `<label class="f" for="rf-month">Month<input id="rf-month" type="month" value="${esc(f.month)}" data-bind="pay.runForm.month" data-update="run"></label>
      ${st.schedule === 'semi' ? `<label class="f" for="rf-half">Pay period<select id="rf-half" data-bind="pay.runForm.half" data-update="run" data-num="1"><option value="1" ${f.half === 1 ? 'selected' : ''}>1st to 15th</option><option value="2" ${f.half === 2 ? 'selected' : ''}>16th to end of month</option></select></label>` : ''}`}
      <label class="f" for="rf-pay">Pay date<input id="rf-pay" type="date" value="${esc(f.payDate)}" data-bind="pay.runForm.payDate" data-update="run"></label>
      <label class="f" for="rf-project">Project (optional)<input id="rf-project" list="dl-projects" value="${esc(f.project || '')}" data-bind="pay.runForm.project" autocomplete="off"></label>${ccSel('rf-cc', 'pay.runForm.cc', f.cc)}</div>
    ${timeFillNote(f)}
    ${dl('dl-projects', projectNames(S))}
    <div class="small muted">Period: <b id="run-period">${fmtDate(p.from)} to ${fmtDate(p.to)}</b>. ${f.type === '13th' ? 'One twelfth of the basic pay each employee earned this year in posted runs. Type an amount to override it, for example for someone who joined mid-year before this system was used.' : 'Enter only what differs from a normal period: absences, late minutes, overtime and deductions.'}</div>
    <div class="stack">${emps.map(e => `<div class="slip">
      <div class="slip-h"><label class="chk" for="ri-${e.id}-inc"><input id="ri-${e.id}-inc" type="checkbox" ${f.inputs[e.id].include ? 'checked' : ''} data-bind="pay.runForm.inputs.${e.id}.include" data-update="run"><b>${esc(e.name)}</b></label><span class="muted small">${esc(e.position)} · ${e.rateType === 'daily' ? num(e.daily) + ' a day' : num(e.monthly) + ' a month'}</span></div>
      ${f.type === '13th' ? `<div class="slip-g">${field(e, 'amount', '13th month amount (optional override)', 'Automatic')}</div>`
        : `<div class="slip-g">${e.rateType === 'daily' ? field(e, 'daysWorked', 'Days worked') : field(e, 'daysAbsent', 'Days absent')}${field(e, 'lateMin', 'Late (minutes)')}${field(e, 'otHours', 'Overtime (hours)')}${nd.on ? field(e, 'ndHours', 'Night hours (10pm to 6am)') : ''}${field(e, 'regHolWorked', 'Regular holiday worked (days)')}${field(e, 'specHolWorked', 'Special day worked (days)')}${e.rateType === 'daily' ? field(e, 'regHolUnworked', 'Regular holiday not worked (days)') : ''}${field(e, 'holidayPay', 'Other holiday / rest-day premium', '0.00')}${field(e, 'otherTaxable', 'Other taxable pay', '0.00')}${field(e, 'sssLoan', 'SSS loan', '0.00')}${field(e, 'hdmfLoan', 'Pag-IBIG loan', '0.00')}${field(e, 'advance', 'Cash advance', '0.00')}${field(e, 'otherDed', 'Other deduction', '0.00')}</div>`}
      ${f.type === '13th' ? '' : leaveNote(e, f)}
      ${f.type === '13th' ? '' : loanNote(e, f)}
      <div class="slip-sum" id="rs-${e.id}">${slipSummaryHTML(e, f)}</div></div>`).join('') || '<div class="empty">Add employees first.</div>'}</div>
    <div class="totals" id="run-tot"></div>
    ${f.type === '13th' ? '<div class="note">Up to ₱90,000 of 13th month pay and other benefits a year is tax-exempt. Any excess is taxable and must be handled in the year-end tax adjustment, which this system does not compute.</div>' : ''}
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
    <div class="row"><button class="btn" type="submit" ${emps.length ? '' : 'disabled'}>Post payroll</button><button type="button" class="btn ghost" data-act="cancelRun">Cancel</button></div></form>`;
}
function runChips(r) { return r.status === 'void' ? '<span class="chip">Void</span>' : r.paid ? '<span class="chip good">Paid</span>' : '<span class="chip warn">Posted, not yet paid</span>'; }
function runCard(r) {
  return `<div class="doc"><div class="doc-top"><div><b>${esc(r.label)}</b> ${runChips(r)}${r.type === '13th' ? ' <span class="chip acc">13th month</span>' : ''}
    <div class="muted small">${fmtDate(r.from)} to ${fmtDate(r.to)} · paid on ${fmtDate(r.payDate)} · ${r.slips.length} employees${r.by ? ' · posted by ' + esc(r.by) : ''}</div></div>
    <div class="amts"><span>Gross</span><b>${num(r.totals.gross)}</b><span>Net pay</span><b>${num(r.totals.net)}</b></div></div>
    <div class="row"><button class="btn ghost sm" data-act="openRun" data-id="${r.id}">Open</button></div></div>`;
}
function runDetail(r) {
  const T = r.totals, pf = ui.pay.payForm && ui.pay.payForm.id === r.id ? ui.pay.payForm : null, voiding = ui.confirm && ui.confirm.t === 'voidRun';
  const is13 = r.type === '13th';
  return `<div class="row"><button class="btn ghost sm" data-act="closeRun">Back to runs</button></div>
  <section class="panel stack"><div class="doc-top"><div><h2>${esc(r.label)}</h2> ${runChips(r)}<div class="muted small">${fmtDate(r.from)} to ${fmtDate(r.to)} · pay date ${fmtDate(r.payDate)}${r.paid ? ' · paid ' + fmtDate(r.paidDate) : ''}</div></div></div>
    <div class="totals"><span>Gross <b>${num(T.gross)}</b></span><span>Deductions <b>${num(T.deductions)}</b></span><span>Net pay <b>${num(T.net)}</b></span>${is13 ? '' : `<span>Employer contributions <b>${num(T.erTotal)}</b></span>`}</div>
    ${is13 && r.excess13 ? `<div class="note">Taxable excess over ₱90,000: ${num(r.excess13)}. Handle it in the year-end tax adjustment.</div>` : ''}
    <div class="row">
      ${r.status === 'posted' && !r.paid ? `<button class="btn" data-act="askPayRun" data-id="${r.id}">Mark as paid</button>` : ''}
      <button class="btn ghost" data-act="printAll" data-id="${r.id}">Print all payslips</button>
      ${can('admin') && r.status === 'posted' && !voiding ? `<button class="btn ghost" data-act="askVoidRun" data-id="${r.id}">Void run</button>` : ''}</div>
    ${voiding ? `<div class="row"><span class="small">Void this run? This reverses the salary entry${r.paid ? ' and the payment' : ''}.</span><button class="btn danger sm" data-act="doVoidRun" data-id="${r.id}">Void it</button><button class="btn ghost sm" data-act="cancel">Keep</button></div>` : ''}
    ${pf ? `<form class="panel stack" data-form="payrun" novalidate><div class="grid2"><label class="f" for="pr-date">Date paid<input id="pr-date" type="date" value="${esc(pf.date)}" data-bind="pay.payForm.date"></label>
      <label class="f" for="pr-acct">Paid from<select id="pr-acct" data-bind="pay.payForm.account">${acctOptions(cashAccounts(), pf.account)}</select></label></div>
      ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}<div class="row"><button class="btn sm" type="submit">Save payment of ${num(T.net)}</button><button type="button" class="btn ghost sm" data-act="cancel">Cancel</button></div></form>` : ''}
  </section>
  <section class="panel"><div class="tblbox"><table style="min-width:${is13 ? 420 : 780}px"><thead><tr><th>Employee</th><th class="r">Gross</th>${is13 ? '' : '<th class="r">SSS</th><th class="r">PhilHealth</th><th class="r">Pag-IBIG</th><th class="r">Tax</th><th class="r">Other</th>'}<th class="r">Net pay</th><th></th></tr></thead><tbody>
    ${r.slips.map(x => `<tr><td class="acct"><b>${esc(x.name)}</b><div class="muted small">${esc(x.position || '')}</div></td><td class="num">${num(x.gross)}</td>${is13 ? '' : `<td class="num">${num(x.sssEE)}</td><td class="num">${num(x.phicEE)}</td><td class="num">${num(x.hdmfEE)}</td><td class="num">${num(x.wht)}</td><td class="num">${num(x.loanSss + x.loanHdmf + x.advance + x.otherDed)}</td>`}<td class="num">${num(x.net)}</td><td><button class="btn ghost sm" data-act="printSlip" data-id="${r.id}" data-emp="${x.empId}">Payslip</button></td></tr>`).join('')}
    <tr class="grand"><td>Total</td><td class="num">${num(T.gross)}</td>${is13 ? '' : `<td class="num">${num(T.sssEE)}</td><td class="num">${num(T.phicEE)}</td><td class="num">${num(T.hdmfEE)}</td><td class="num">${num(T.wht)}</td><td class="num">${num(T.loans)}</td>`}<td class="num">${num(T.net)}</td><td></td></tr></tbody></table></div></section>`;
}
function payslipHTML(r, x) {
  const row = (l, v) => v ? `<tr><td>${l}</td><td class="num">${num(v)}</td></tr>` : '';
  const is13 = r.type === '13th';
  return `<div class="payslip"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><div><h2>${esc(S.settings.name)}</h2><div>${esc(S.settings.address || '')}${S.settings.tin ? '<br>TIN ' + esc(S.settings.tin) : ''}</div></div><div style="text-align:right"><h2>Payslip</h2><div>${esc(r.label)}</div><div>${fmtDate(r.from)} to ${fmtDate(r.to)}</div><div>Pay date ${fmtDate(r.payDate)}</div></div></div>
    <p><b>${esc(x.name)}</b> · ${esc(x.no || '')} · ${esc(x.position || '')}${x.tin ? ' · TIN ' + esc(x.tin) : ''}</p>
    <table><thead><tr><th>Earnings</th><th class="r">Amount</th></tr></thead><tbody>
    ${is13 ? row('13th month pay', x.amount) : row('Basic pay', x.basic) + row('Less: absences', -x.absence) + row('Less: late and undertime', -x.late) + row('Overtime', x.ot) + row('Night differential', x.nd || 0) + row('Holiday and rest-day pay', x.holiday) + row('Allowances', x.allowance) + row('De minimis benefits', x.deminimis) + row('Other taxable pay', x.otherTaxable) + row('Other non-taxable pay', x.otherNon)}
    <tr class="sub"><td>Gross pay</td><td class="num">${num(x.gross)}</td></tr></tbody></table>
    ${is13 ? '' : `<table style="margin-top:10px"><thead><tr><th>Deductions</th><th class="r">Amount</th></tr></thead><tbody>${row('SSS', x.sssEE) + row('PhilHealth', x.phicEE) + row('Pag-IBIG', x.hdmfEE) + row('Withholding tax', x.wht) + row('SSS loan', x.loanSss) + row('Pag-IBIG loan', x.loanHdmf) + row('Cash advance', x.advance) + row('Other deductions', x.otherDed)}<tr class="sub"><td>Total deductions</td><td class="num">${num(x.deductions)}</td></tr></tbody></table>`}
    <table style="margin-top:10px"><tbody><tr class="grand"><td>Net pay</td><td class="num">${num(x.net)}</td></tr></tbody></table>
    <p style="margin-top:28px;font-size:12px">This payslip is a computer-generated statement of pay and does not need a signature.</p></div>`;
}
function printHTML(html) { document.getElementById('printarea').innerHTML = html; setTimeout(() => { window.print(); }, 50); }
window.addEventListener('afterprint', () => { const p = document.getElementById('printarea'); if (p) p.innerHTML = ''; });

/* ---- Employees ---- */
function newEmpForm(e) {
  e = e || {};
  return { contact: Object.assign({ mobile: '', email: '', address: '', birthdate: '', emName: '', emPhone: '', emRel: '' }, e.contact || {}), id: e.id || '', name: e.name || '', no: e.no || '', position: e.position || '', rateType: e.rateType || 'monthly', monthly: e.monthly ? inputVal(e.monthly) : '', daily: e.daily ? inputVal(e.daily) : '', allowance: e.allowance ? inputVal(e.allowance) : '', deminimis: e.deminimis ? inputVal(e.deminimis) : '',
    tin: e.tin || '', sssNo: e.sssNo || '', phicNo: e.phicNo || '', hdmfNo: e.hdmfNo || '', hired: e.hired || '', type: e.type || 'fulltime', lc: Object.fromEntries(PAID_LEAVE.map(k => [k, String(e.leaveCredits ? (e.leaveCredits[k] || 0) : (k === 'service' ? (e.leaveDays === undefined ? 5 : e.leaveDays) : 0))])), sss: e.sss !== false, phic: e.phic !== false, hdmf: e.hdmf !== false, mwe: !!e.mwe, status: e.status || 'active', shStart: (e.shift && e.shift.start) || '', shEnd: (e.shift && e.shift.end) || '', shRest: e.shift && e.shift.restDays && e.shift.restDays.length ? e.shift.restDays.join(',') : '', photoV: e.photoV || 0, photo: undefined };
}
function empFormHTML() {
  const f = ui.pay.empForm; const t = (id, label, key, ph, cls) => `<label class="f" for="${id}">${label}<input id="${id}" class="${cls || ''}" value="${esc(f[key])}" data-bind="pay.empForm.${key}" placeholder="${ph || ''}" autocomplete="off"></label>`;
  return `<form class="panel stack" data-form="employee" novalidate><h2>${f.id ? 'Edit employee' : 'New employee'}</h2><div class="grid2">
    ${t('em-name', 'Full name', 'name')}${t('em-no', 'ID number', 'no', 'Automatic')}${t('em-pos', 'Position', 'position')}
    <div class="f"><span>Photo (optional)</span><div class="row" style="align-items:center">${f.photo ? `<img class="avatar big" alt="New photo" src="${esc(f.photo)}">` : f.photoV && f.photo !== '' ? `<img class="avatar big" alt="Current photo" src="/api/pic/pe-${esc(f.id)}?v=${Number(f.photoV)}">` : '<span class="avatar big ph" aria-hidden="true">?</span>'}
      <label class="btn ghost" for="em-photo" style="cursor:pointer">${f.photo || f.photoV ? 'Change photo' : 'Choose photo'}</label><input id="em-photo" type="file" accept="image/*" hidden>${(f.photo || (f.photoV && f.photo !== '')) ? '<button type="button" class="btn ghost" data-act="empPhotoClear">Remove</button>' : ''}</div></div>
    <fieldset class="stack" style="border:1px solid var(--line);border-radius:8px;padding:10px"><legend class="small muted">Contact details (the employee can also update these under Employee > My information)</legend><div class="grid2">
      ${['mobile|Mobile number', 'email|Personal email', 'birthdate|Birth date', 'address|Home address', 'emName|Emergency contact', 'emPhone|Emergency number', 'emRel|Relationship'].map(x => { const [k, l] = x.split('|'); return `<label class="f" for="em-c-${k}">${l}<input id="em-c-${k}" ${k === 'birthdate' ? 'type="date"' : ''} value="${esc(f.contact[k] || '')}" data-bind="pay.empForm.contact.${k}" autocomplete="off"></label>`; }).join('')}</div></fieldset>
    ${f.id ? (() => { const ed = (PAYR.employees.find(x => x.id === f.id) || {}).docs || []; return `<div class="f"><span>Files from the employee (training certificates, BIR 2316, other)</span>${ed.length ? ed.map(d => `<div class="small" style="overflow-wrap:anywhere"><a href="/api/empfile/${esc(d.id)}" download="${esc(d.name)}">${esc(d.name)}</a> <span class="muted">${esc(({ training: 'Training certificate', bir2316: 'BIR 2316' })[d.kind] || 'Other file')}${d.at ? ', ' + fmtDate(d.at) : ''}</span></div>`).join('') : '<span class="muted small">None uploaded.</span>'}</div>`; })() : ''}
    <label class="f" for="em-rt">Paid by<select id="em-rt" data-bind="pay.empForm.rateType" data-update="emp"><option value="monthly" ${f.rateType === 'monthly' ? 'selected' : ''}>Monthly salary</option><option value="daily" ${f.rateType === 'daily' ? 'selected' : ''}>Daily rate</option></select></label>
    ${f.rateType === 'monthly' ? t('em-mo', 'Monthly salary (₱)', 'monthly', '0.00', 'mono') : t('em-da', 'Daily rate (₱)', 'daily', '0.00', 'mono')}
    ${t('em-al', 'Monthly allowance, taxable (₱)', 'allowance', '0.00', 'mono')}${t('em-dm', 'Monthly de minimis benefits, non-taxable (₱)', 'deminimis', '0.00', 'mono')}
    <label class="f" for="em-type">Employment type<select id="em-type" data-bind="pay.empForm.type">${Object.entries(EMP_TYPES).map(([k, l]) => `<option value="${k}" ${f.type === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <fieldset class="stack" style="border:1px solid var(--line);border-radius:8px;padding:10px"><legend class="small muted">Paid leave days a year, by type</legend><div class="grid2">${PAID_LEAVE.map(k => `<label class="f" for="em-lc-${k}">${LEAVE_TYPES[k]}<input id="em-lc-${k}" class="mono" inputmode="decimal" value="${esc(f.lc[k])}" data-bind="pay.empForm.lc.${k}" autocomplete="off"></label>`).join('')}</div></fieldset>${t('em-tin', 'TIN', 'tin')}${t('em-sss', 'SSS number', 'sssNo')}${t('em-phic', 'PhilHealth number', 'phicNo')}${t('em-hdmf', 'Pag-IBIG number', 'hdmfNo')}
    ${t('em-ss', 'Work starts (blank = company schedule)', 'shStart', '09:00', 'mono')}${t('em-se', 'Work ends (blank = company schedule)', 'shEnd', '18:00', 'mono')}
    <label class="f" for="em-sr">Rest days<select id="em-sr" data-bind="pay.empForm.shRest">${Object.entries(REST_PRESETS).map(([k, l]) => `<option value="${k}" ${f.shRest === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="f" for="em-hired">Date hired<input id="em-hired" type="date" value="${esc(f.hired)}" data-bind="pay.empForm.hired"></label>
    <label class="f" for="em-status">Status<select id="em-status" data-bind="pay.empForm.status"><option value="active" ${f.status === 'active' ? 'selected' : ''}>Active</option><option value="inactive" ${f.status === 'inactive' ? 'selected' : ''}>Inactive (no longer paid)</option></select></label></div>
    <div class="row" style="gap:18px"><label class="chk" for="em-c1"><input id="em-c1" type="checkbox" ${f.sss ? 'checked' : ''} data-bind="pay.empForm.sss"> SSS</label><label class="chk" for="em-c2"><input id="em-c2" type="checkbox" ${f.phic ? 'checked' : ''} data-bind="pay.empForm.phic"> PhilHealth</label><label class="chk" for="em-c3"><input id="em-c3" type="checkbox" ${f.hdmf ? 'checked' : ''} data-bind="pay.empForm.hdmf"> Pag-IBIG</label>
      <label class="chk" for="em-mwe"><input id="em-mwe" type="checkbox" ${f.mwe ? 'checked' : ''} data-bind="pay.empForm.mwe"> Minimum wage earner (no withholding tax)</label></div>
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
    <div class="row"><button class="btn" type="submit">${f.id ? 'Save employee' : 'Add employee'}</button><button type="button" class="btn ghost" data-act="closeEmp">Cancel</button>${f.id ? '<button type="button" class="btn ghost" style="margin-left:auto;color:var(--bad,#b3261e)" data-act="askDelEmp">Delete employee</button>' : ''}</div>
    ${f.id && ui.pay.empDel ? `<div class="err" role="alert"><b>Delete ${esc(f.name)}?</b> This removes the employee record, photo and uploaded files, and unlinks their login. It only works for people with no pay runs, time records, leave or loans; otherwise set them to Inactive.<div class="row" style="margin-top:8px"><button type="button" class="btn" data-act="doDelEmp">Yes, delete</button><button type="button" class="btn ghost" data-act="noDelEmp">Keep</button></div></div>` : ''}</form>`;
}

function viewPayroll() {
  if (!canPayroll()) return '<div class="pagehead"><div><h1>Payroll</h1><p>You do not have payroll access. Ask an administrator.</p></div></div>';
  if (!PAYR) return '<div class="pagehead"><div><h1>Payroll</h1></div></div><div class="empty">Loading payroll…</div>';
  const sub = ui.pay.sub, st = PAYR.settings;
  const head = `<div class="pagehead"><div><h1>Payroll</h1><p class="help">Employees, pay runs, contributions, withholding tax, 13th month and payslips.</p></div></div>
    <div class="seg" role="group" aria-label="Payroll section">${[['runs', 'Pay runs'], ['employees', 'Employees'], ['loans', 'Loans and advances'], ['leave', 'Leave and holidays'], ['remit', 'Remittances'], ['year', 'Year-end tax'], ['settings', 'Settings']].map(([k, l]) => `<button data-act="paySub" data-k="${k}" aria-pressed="${sub === k}">${l}</button>`).join('')}</div>`;
  if (sub === 'loans') return head + viewLoans();
  if (sub === 'leave') return head + viewLeave();
  if (sub === 'year') return head + viewYear();
  if (sub === 'runs') {
    if (ui.pay.runForm) return head + runForm();
    const r = ui.pay.viewRun && PAYR.runs.find(x => x.id === ui.pay.viewRun);
    if (r) return head + runDetail(r);
    const runs = PAYR.runs.slice().sort((a, b) => b.payDate.localeCompare(a.payDate) || b.id.localeCompare(a.id, undefined, { numeric: true }));
    return head + `<div class="row"><button class="btn" data-act="newRun" ${PAYR.employees.some(e => e.status === 'active') ? '' : 'disabled'}>New payroll run</button>${PAYR.employees.some(e => e.status === 'active') ? '' : '<span class="muted small">Add employees first.</span>'}</div>
      <section class="panel" style="padding-block:4px">${runs.length ? runs.map(runCard).join('') : '<div class="empty">No pay runs yet.</div>'}</section>`;
  }
  if (sub === 'employees') {
    const ef = ui.pay.empFilter || 'all', cnt = k => PAYR.employees.filter(e => empType(e) === k).length;
    const shown = PAYR.employees.filter(e => ef === 'all' || (ef === 'inactive' ? e.status !== 'active' : empType(e) === ef));
    return head + `${ui.pay.empForm ? empFormHTML() : '<div class="row"><button class="btn" data-act="newEmp">New employee</button></div>'}
      <div class="row" role="group" aria-label="Filter employees by type" style="gap:6px">${[['all', 'All', PAYR.employees.length]].concat(Object.entries(EMP_TYPES).map(([k, l]) => [k, l, cnt(k)]).filter(x => x[2]), [['inactive', 'Inactive', PAYR.employees.filter(e => e.status !== 'active').length]].filter(x => x[2])).map(([k, l, n]) => `<button class="btn ${ef === k ? '' : 'ghost'} sm" data-act="empFilter" data-k="${k}" aria-pressed="${ef === k}">${l} (${n})</button>`).join('')}</div>
      <section class="panel"><div class="tblbox"><table style="min-width:640px"><thead><tr><th>Employee</th><th>Position</th><th>Type</th><th class="r">Pay</th><th class="r">Allowances</th><th></th></tr></thead><tbody>
      ${shown.map(e => `<tr><td class="acct"><div style="display:flex;gap:10px;align-items:center">${avatarHTML(e)}<div><b>${esc(e.name)}</b> ${e.status === 'active' ? '' : '<span class="chip">Inactive</span>'}<div class="muted small">${esc(e.no)}${e.tin ? ' · TIN ' + esc(e.tin) : ''}</div></div></div></td><td class="small">${esc(e.position)}</td><td class="small">${esc(EMP_TYPES[empType(e)])}</td>
        <td class="num">${e.rateType === 'daily' ? num(e.daily) + ' / day' : num(e.monthly) + ' / mo'}</td><td class="num">${num((e.allowance || 0) + (e.deminimis || 0))}</td><td><button class="btn ghost sm" data-act="editEmp" data-id="${e.id}">Edit</button></td></tr>`).join('') || '<tr><td colspan="6" class="empty">No employees here.</td></tr>'}</tbody></table></div></section>`;
  }
  if (sub === 'remit') {
    const rows = remittances(PAYR, ui.pay.remFrom, ui.pay.remTo); const tot = rows.reduce((a, r) => { Object.keys(r).forEach(k => { if (k !== 'month') a[k] = (a[k] || 0) + r[k]; }); return a; }, {});
    const m = (r, k) => (r[k + 'EE'] || 0) + (r[k + 'ER'] || 0) + (r[k + 'EC'] || 0);
    return head + `<div class="grid2" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr))"><label class="f" for="rm-from">From<input id="rm-from" type="date" value="${esc(ui.pay.remFrom)}" data-bind="pay.remFrom" data-rerender="1"></label><label class="f" for="rm-to">To<input id="rm-to" type="date" value="${esc(ui.pay.remTo)}" data-bind="pay.remTo" data-rerender="1"></label></div>
      <section class="panel stack"><h2>Amounts to remit, by month of pay date</h2><p class="help muted small" style="margin:0">Employee plus employer shares per agency, and tax withheld. Remit through each agency, then record it in the journal (debit the payable, credit the bank).</p>
      <div class="tblbox"><table style="min-width:640px"><thead><tr><th>Month</th><th class="r">Gross pay</th><th class="r">SSS (incl. EC)</th><th class="r">PhilHealth</th><th class="r">Pag-IBIG</th><th class="r">Tax withheld</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td>${esc(r.month)}</td><td class="num">${num(r.gross)}</td><td class="num">${num(m(r, 'sss'))}</td><td class="num">${num(m(r, 'phic'))}</td><td class="num">${num(m(r, 'hdmf'))}</td><td class="num">${num(r.wht)}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">No posted regular runs in this range.</td></tr>'}
      ${rows.length ? `<tr class="grand"><td>Total</td><td class="num">${num(tot.gross)}</td><td class="num">${num(m(tot, 'sss'))}</td><td class="num">${num(m(tot, 'phic'))}</td><td class="num">${num(m(tot, 'hdmf'))}</td><td class="num">${num(tot.wht)}</td></tr>` : ''}</tbody></table></div></section>`;
  }
  return head + `<form class="panel stack" data-form="paysettings" novalidate><h2>Payroll settings</h2><div class="grid2">
    <label class="f" for="ps-sched">Pay schedule<select id="ps-sched" data-bind="pay.set.schedule"><option value="semi" ${ui.pay.set.schedule === 'semi' ? 'selected' : ''}>Twice a month (1st to 15th, 16th to end)</option><option value="monthly" ${ui.pay.set.schedule === 'monthly' ? 'selected' : ''}>Once a month</option></select></label>
    <label class="f" for="ps-time">SSS, PhilHealth and Pag-IBIG are deducted<select id="ps-time" data-bind="pay.set.govTiming">${Object.entries(TIMING_LABEL).map(([k, l]) => `<option value="${k}" ${ui.pay.set.govTiming === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="f" for="ps-fac">Days used to work out a daily rate<select id="ps-fac" data-bind="pay.set.factor">${Object.entries(FACTOR_LABEL).map(([k, l]) => `<option value="${k}" ${String(ui.pay.set.factor) === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <div class="note"><b>Rates in use (reviewed November 2026).</b> SSS: 15% of monthly salary credit between ₱5,000 and ₱35,000, employee 5% and employer 10%, plus employer EC of ₱10 or ₱30. PhilHealth: 5% of basic pay between ₱10,000 and ₱100,000, shared equally. Pag-IBIG: 2% each on pay up to ₱10,000. Withholding tax: the BIR monthly and semi-monthly tables. 13th month pay: tax-exempt up to ₱90,000. Contribution tables change, so confirm them with your accountant at the start of each year. Year-end tax annualization and BIR forms are not produced here.</div>
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
    <div class="row"><button class="btn" type="submit">Save settings</button></div></form>`;
}

/* ---- Team ---- */
function viewTeam() {
  const roles = [['accounting', 'Accounting'], ['admin', 'Admin'], ['hr', 'HR'], ['management', 'Management'], ['sales', 'Sales'], ['viewonly', 'View-only']];
  const MODLAB = { acct: Object.fromEntries(TABS_ALL.map(t => [t[0], t[1]])), teams: Object.fromEntries(NAV_TEAMS.flatMap(g => g[1]).map(t => [t[0], t[1]])), mgmt: { mgmt: 'Overview', mgact: 'Client activity' } };
  const MODTILE = { acct: 'Accounting', teams: 'Teams', mgmt: 'Management' };
  const modPicker = (u, tile) => {
    const all = tile === 'acct' ? ACCT_MODULES : Object.keys(MODLAB[tile]), lim = u.mods && Array.isArray(u.mods[tile]), on = lim ? u.mods[tile] : all, nm = esc(u.name) + ' ' + MODTILE[tile];
    return `<div class="mg-mods"><label class="f"><span class="small">${MODTILE[tile]} modules</span><select aria-label="${nm} modules" data-change="userModMode" data-id="${u.id}" data-tile="${tile}"><option value="all" ${lim ? '' : 'selected'}>All modules</option><option value="some" ${lim ? 'selected' : ''}>Only the ones I choose</option></select></label>
      ${lim ? `<div class="mg-modgrid" role="group" aria-label="${nm}">${all.map(m => `<label class="chk small"><input type="checkbox" aria-label="${esc(MODLAB[tile][m] || m)} for ${esc(u.name)}" ${on.includes(m) ? 'checked' : ''} data-change="userMod" data-id="${u.id}" data-tile="${tile}" data-m="${m}"> ${esc(MODLAB[tile][m] || m)}</label>`).join('')}</div>${tile === 'mgmt' && u.mods.acct ? '<p class="small muted" style="margin:0">The overview needs every Accounting module.</p>' : ''}` : ''}</div>`;
  };
  return `<div class="pagehead"><div><h1>Team</h1><p class="help">Each person has their own login. Entries show who posted them.</p></div></div>
    <section class="panel stack"><h2>People</h2><div class="tblbox"><table style="min-width:560px"><thead><tr><th>Name</th><th>Role</th><th>Access</th><th></th></tr></thead><tbody>
      ${ui.users.map(u => `<tr><td class="acct"><b>${esc(u.name)}</b>${u.id === ME.id ? ' <span class="chip acc">You</span>' : ''}${u.active ? '' : ' <span class="chip">Inactive</span>'}<div class="muted small">${esc(u.username)}</div></td>
        <td><select aria-label="Role for ${esc(u.name)}" data-change="userRole" data-id="${u.id}" ${u.id === ME.id ? 'disabled' : ''}>${roles.map(r => `<option value="${r[0]}" ${u.role === r[0] ? 'selected' : ''}>${r[1]}</option>`).join('')}</select></td>
        <td>${u.role === 'admin' ? '<span class="muted small">Everything</span>' : `<div class="stack" style="gap:4px"><label class="chk"><input type="checkbox" aria-label="Accounting access for ${esc(u.name)}" ${u.acctFlag ? 'checked' : ''} data-change="userAcct" data-id="${u.id}"> Accounting</label>${u.acctFlag ? modPicker(u, 'acct') : ''}
          <label class="chk"><input type="checkbox" aria-label="Teams access for ${esc(u.name)}" ${u.teamsFlag || u.acctFlag ? 'checked' : ''} ${u.acctFlag ? 'disabled' : ''} data-change="userTeams" data-id="${u.id}"> Teams (tracker, projects, quotations, job orders)</label>${(u.teamsFlag || u.acctFlag) ? modPicker(u, 'teams') : ''}
          <label class="chk"><input type="checkbox" aria-label="HR access for ${esc(u.name)}" ${u.hrFlag || u.payrollFlag ? 'checked' : ''} ${u.payrollFlag ? 'disabled' : ''} data-change="userHr" data-id="${u.id}"> HR (own time)</label>
          <label class="chk"><input type="checkbox" aria-label="HR manager access for ${esc(u.name)}" ${u.payrollFlag ? 'checked' : ''} data-change="userPayroll" data-id="${u.id}"> HR manager (payroll, all time records)</label></div>`}
          ${`${u.role === 'management' && u.acctFlag ? '<div class="stack" style="gap:4px;margin-top:6px"><span class="label">Management tile</span>' + modPicker(u, 'mgmt') + '</div>' : ''}<label class="f" style="margin-top:6px">Employee record<select aria-label="Employee record for ${esc(u.name)}" data-change="userEmp" data-id="${u.id}"><option value="">Not linked</option>${(PAYR ? PAYR.employees : []).filter(e => e.status === 'active').map(e => `<option value="${e.id}" ${u.empId === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></label>`}</td>
        <td><div class="row"><button class="btn ghost sm" data-act="askReset" data-id="${u.id}">Reset password</button>${u.twofa ? `<button class="btn ghost sm" data-act="reset2fa" data-id="${u.id}" title="Use when this person loses their phone">Turn off 2-step</button>` : ''}${u.id !== ME.id ? `<button class="btn ghost sm" data-act="toggleActive" data-id="${u.id}">${u.active ? 'Deactivate' : 'Reactivate'}</button>` : ''}</div>
          ${ui.reset && ui.reset.id === u.id ? `<form class="row" data-form="reset" style="margin-top:8px"><input id="rs-pw" type="text" autocomplete="off" aria-label="New password" placeholder="New password, 8+ characters" value="${esc(ui.reset.password)}" data-bind="reset.password" style="flex:1 1 180px"><button class="btn sm" type="submit">Set</button></form>` : ''}</td></tr>`).join('')}
    </tbody></table></div><div class="help small muted stack" style="gap:4px"><span>Choosing a role sets the person's tiles. You can then tick or untick tiles and narrow them to chosen modules below.</span><span><b>Accounting</b>: Accounting and Teams, can post. <b>Admin</b>: everything, including this page. <b>HR</b>: HR and payroll (salaries, time records, payroll). <b>Management</b>: Management and License tiles with read-only Accounting. <b>Sales</b>: the Teams tile only. <b>View-only</b>: read-only Accounting and Teams.</span><span>Everyone can also have <b>HR (own time)</b>: time in and out, payslips and leave, linked to an employee record.</span></div></section>
    <form class="panel stack" data-form="newuser" novalidate><h2>Add a person</h2><div class="grid2">
      <label class="f" for="nu-name">Full name<input id="nu-name" value="${esc(ui.uf.name)}" data-bind="uf.name" autocomplete="off"></label>
      <label class="f" for="nu-user">Username<input id="nu-user" value="${esc(ui.uf.username)}" data-bind="uf.username" autocomplete="off" autocapitalize="none" placeholder="maria or maria@example.com"></label>
      <label class="f" for="nu-role">Role<select id="nu-role" data-bind="uf.role">${roles.map(r => `<option value="${r[0]}" ${ui.uf.role === r[0] ? 'selected' : ''}>${r[1]}</option>`).join('')}</select></label>
      <label class="f" for="nu-pw">Temporary password<input id="nu-pw" type="text" value="${esc(ui.uf.password)}" data-bind="uf.password" autocomplete="off" placeholder="8+ characters"></label></div>
      <div class="row" style="gap:6px 18px">${['accounting', 'management', 'viewonly'].includes(ui.uf.role) ? `<label class="chk" for="nu-acct"><input id="nu-acct" type="checkbox" ${ui.uf.acct !== false ? 'checked' : ''} data-bind="uf.acct"> Give Accounting access (untick for employee-only time in and out)</label>` : ''}<label class="chk" for="nu-hr"><input id="nu-hr" type="checkbox" ${ui.uf.hr || ui.uf.role === 'hr' ? 'checked' : ''} ${ui.uf.role === 'hr' ? 'disabled' : ''} data-bind="uf.hr"> Also HR (own time): time in and out, payslips and leave</label></div>
      <label class="f" for="nu-emp">Employee record (so they can time in and out)<select id="nu-emp" data-bind="uf.empId"><option value="">Not linked</option>${(PAYR ? PAYR.employees : []).filter(e => e.status === 'active').map(e => `<option value="${e.id}" ${ui.uf.empId === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></label>
      ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
      <div class="row"><button class="btn" type="submit">Add person</button><span class="small muted">Give them the password yourself. They can change it under Setup.</span></div></form>
    <section class="panel stack"><h2>Recent activity</h2>
      ${ui.audit.length ? `<div class="tblbox"><table style="min-width:520px"><thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead><tbody>
      ${ui.audit.slice(0, 80).map(a => `<tr><td style="white-space:nowrap" class="small">${new Date(a.at).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })}</td><td class="acct">${esc(a.user_name)}</td><td class="acct">${esc(ACTION_LABEL[a.action] || a.action)}${a.detail ? ' · ' + esc(a.detail) : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No activity yet.</div>'}</section>`;
}
const ACTION_LABEL = { offlineCheckout: 'Took the books offline', offlineCheckin: 'Checked in the offline copy', offlineCancel: 'Cancelled the offline session', offlineLoad: 'Loaded the offline copy', offlineReturn: 'Returned the offline copy', offlineReopen: 'Reopened the offline copy', postEntry: 'Posted entry', createDoc: 'Created', recordPayment: 'Recorded payment', receiveDeposit: 'Down payment', saveParty: 'Saved contact', saveItem: 'Saved item', adjustStock: 'Adjusted stock', reverseEntry: 'Reversed entry', voidDoc: 'Voided', addAccount: 'Added account', updateSettings: 'Changed settings', clearBooks: 'Erased books', loadExample: 'Loaded sample data', restore: 'Restored backup', login: 'Signed in', password: 'Changed password', addUser: 'Added person', editUser: 'Edited person', setup: 'Set up business', 'payroll.saveEmployee': 'Saved employee', 'payroll.saveSettings': 'Changed payroll settings', 'payroll.postRun': 'Posted payroll', 'payroll.payRun': 'Paid payroll', 'payroll.voidRun': 'Voided payroll' };

/* ---- Setup ---- */
function viewSetup() {
  const adm = can('admin'); const restoring = ui.pending;
  if (!ui.sf) { const s = S.settings; ui.sf = { name: s.name, tin: s.tin || '', address: s.address || '', currency: s.currency, vatRegistered: !!s.vatRegistered, vatRate: String(s.vatRate) }; }
  const f = ui.sf, cur = ['PHP', 'USD', 'EUR', 'GBP', 'SGD', 'AUD', 'CAD'];
  return `<div class="pagehead"><div><h1>Setup</h1><p>Business details, your password${adm ? ', backups and starting over' : ''}.</p></div></div>
    ${adm ? goliveHTML() + offlineCard() : ''}
    ${adm ? ccPanel() : ''}
    <section class="panel stack"><h2>Business</h2>
      ${adm ? `<form class="stack" data-form="settings" novalidate><div class="grid2">
        <label class="f" for="s-name">Registered name<input id="s-name" value="${esc(f.name)}" data-bind="sf.name"></label>
        <label class="f" for="s-tin">TIN<input id="s-tin" value="${esc(f.tin)}" data-bind="sf.tin" placeholder="000-000-000-000"></label>
        <label class="f" for="s-addr">Address<input id="s-addr" value="${esc(f.address)}" data-bind="sf.address"></label>
        <label class="f" for="s-cur">Currency<select id="s-cur" data-bind="sf.currency">${cur.map(c => `<option ${c === f.currency ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
        <label class="f" for="s-vat">VAT rate (%)<input id="s-vat" class="mono" inputmode="decimal" value="${esc(f.vatRate)}" data-bind="sf.vatRate"></label></div>
        <label class="chk" for="s-vr"><input id="s-vr" type="checkbox" ${f.vatRegistered ? 'checked' : ''} data-bind="sf.vatRegistered"> VAT-registered. Invoices and bills carry VAT, and input VAT is tracked.</label>
        ${ui.err && ui.tab === 'setup' && !ui.restoreErr ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
        <div class="row"><button class="btn" type="submit">Save business details</button></div></form>`
      : `<p class="muted" style="margin:0">${esc(S.settings.name)} · ${esc(S.settings.currency)} · VAT ${S.settings.vatRegistered ? S.settings.vatRate + '%' : 'not registered'}. An administrator can change these.</p>`}</section>
    ${adm ? setupControls() : `<section class="panel stack"><h2>Closing and numbering</h2><p class="muted" style="margin:0">${S.settings.lockDate ? 'Books are closed through ' + fmtDate(S.settings.lockDate) + '. ' : 'The books are open. '}An administrator manages closing dates and document numbers.</p></section>`}
    <section class="panel stack"><h2>Your password</h2>
      <form class="stack" data-form="password" novalidate style="max-width:420px">
        <label class="f" for="pw-cur">Current password<input id="pw-cur" type="password" autocomplete="current-password" value="${esc(ui.pw.current)}" data-bind="pw.current"></label>
        <label class="f" for="pw-new">New password (8+ characters)<input id="pw-new" type="password" autocomplete="new-password" value="${esc(ui.pw.password)}" data-bind="pw.password"></label>
        ${ui.err && ui.tab === 'setup' && !adm ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
        <div class="row"><button class="btn" type="submit">Change password</button></div></form></section>
    <section class="panel stack"><h2>Two-step sign-in</h2>${twoStepPanel()}</section>
    ${adm ? `<section class="panel stack"><h2>Backup and restore</h2>
      <p class="help muted" style="margin:0">Data is backed up automatically every day. You can also download or restore a backup here. Keep backup files private: they contain salaries.</p>
      <div class="row"><a class="btn" href="/api/backup" download>Download backup</a>
        <label class="btn ghost" for="restore-file" style="cursor:pointer">Restore from file</label><input id="restore-file" type="file" accept=".json,application/json" hidden></div>
      ${restoring ? `<div class="banner"><p>Replace everything with the backup of <b>${esc(restoring.books.settings.name)}</b> (${restoring.books.entries.length} entries, ${restoring.payroll.employees.length} employees)? This cannot be undone.</p><div class="row"><button class="btn danger sm" data-act="doRestore">Replace</button><button class="btn ghost sm" data-act="cancel">Cancel</button></div></div>` : ''}
      ${ui.err && ui.restoreErr ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}</section>
    <section class="panel stack"><h2>Start over</h2>
      <div class="row">${ui.confirm && ui.confirm.t === 'fresh' ? `<span class="small">This erases all entries, invoices, bills, stock and payroll for everyone.</span><button class="btn danger sm" data-act="doClear">Erase and start fresh</button><button class="btn ghost sm" data-act="cancel">Cancel</button>`
      : ui.confirm && ui.confirm.t === 'example' ? `<span class="small">This replaces your books and payroll with the sample business.</span><button class="btn danger sm" data-act="doExample">Replace with sample</button><button class="btn ghost sm" data-act="cancel">Cancel</button>`
      : `<button class="btn ghost" data-act="askFresh">Erase and start fresh</button><button class="btn ghost" data-act="askExample">Load sample business</button>`}</div></section>` : ''}`;
}

const NUM_KINDS = [['invoice', 'Sales invoice', 'inv'], ['bill', 'Supplier bill', 'bill'], ['quote', 'Quotation', 'quote'], ['so', 'Sales order', 'so'], ['jo', 'Job order', 'jo'], ['po', 'Purchase order', 'po'], ['dr', 'Delivery receipt', 'dr'], ['cn', 'Customer credit note', 'cn'], ['scn', 'Supplier credit note', 'scn']];
function setupControls() {
  const st = S.settings;
  if (ui.lk === undefined || ui.lk === null) ui.lk = st.lockDate || '';
  const seqKey = JSON.stringify(S.seq) + JSON.stringify(st.prefixes);
  if (ui.nf && ui.nfKey !== seqKey && !ui.nfDirty) ui.nf = null;
  if (!ui.nf) { ui.nfKey = seqKey; ui.nf = { prefixes: {}, next: {} }; NUM_KINDS.forEach(([k, , sk]) => { ui.nf.prefixes[k] = prefixOf(S, k); ui.nf.next[k] = String((S.seq[sk] || 0) + 1); }); }
  const err = (w) => ui.err && ui.errWhere === w ? `<div class="err" role="alert">${esc(ui.err)}</div>` : '';
  return `<section class="panel stack"><h2>Close the books</h2>
    <p class="muted" style="margin:0"><span class="help">Closing a period blocks posting, voiding or reversing on or before that date. </span> ${st.lockDate ? '<b>Closed through ' + fmtDate(st.lockDate) + '.</b>' : 'Nothing is closed right now.'}</p>
    <form class="row" data-form="lock" novalidate style="align-items:flex-end"><label class="f" for="lk-date" style="max-width:220px">Closed through<input id="lk-date" type="date" value="${esc(ui.lk)}" data-bind="lk"></label>
      <button class="btn" type="submit">Save closing date</button>${st.lockDate ? '<button type="button" class="btn ghost" data-act="reopen">Reopen all periods</button>' : ''}</form>${err('lock')}</section>
    <section class="panel stack"><h2>Document numbers</h2>
    <p class="help muted" style="margin:0">Set each document's prefix and next number. Numbers can only go up, and existing documents keep theirs.</p>
    <form class="stack" data-form="numbering" novalidate><div class="tblbox"><table style="min-width:480px"><thead><tr><th>Document</th><th>Prefix</th><th>Next number</th></tr></thead><tbody>
    ${NUM_KINDS.map(([k, label]) => `<tr><td>${label}</td><td><input id="nf-p-${k}" aria-label="${label} prefix" style="width:90px" maxlength="8" value="${esc(ui.nf.prefixes[k])}" data-bind="nf.prefixes.${k}"></td><td><input id="nf-n-${k}" aria-label="${label} next number" class="mono" style="width:110px" inputmode="numeric" value="${esc(ui.nf.next[k])}" data-bind="nf.next.${k}"></td></tr>`).join('')}</tbody></table></div>
    ${err('numbering')}<div class="row"><button class="btn" type="submit">Save numbering</button></div></form></section>`;
}

/* Two-step sign-in: a 6-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator, Authy, 1Password) as well as the password. */
function twoStepPanel() {
  const err = ui.err && ui.tab === 'setup' ? `<div class="err" role="alert">${esc(ui.err)}</div>` : '';
  if (ME.twofa) return `<p class="help muted" style="margin:0">On. Signing in needs your password and the 6-digit code from your authenticator app. If you lose your phone, an administrator can turn it off for you under Team.</p>
    <form class="stack" data-form="tfoff" novalidate style="max-width:420px"><label class="f" for="tfo-pw">Password<input id="tfo-pw" type="password" autocomplete="current-password" value="${esc(ui.tfo.password)}" data-bind="tfo.password"></label>
      <label class="f" for="tfo-code">Code from your app<input id="tfo-code" class="mono" inputmode="numeric" autocomplete="one-time-code" maxlength="7" value="${esc(ui.tfo.code)}" data-bind="tfo.code"></label>${err}
      <div class="row"><button class="btn ghost" type="submit">Turn off two-step sign-in</button></div></form>`;
  if (ui.tf) return `<ol class="help" style="margin:0;padding-left:1.2em"><li>In your authenticator app, add an account by entering a key, and type this key: <b class="mono" style="user-select:all">${esc(ui.tf.secret)}</b>. Account name: ${esc(ME.username)}.</li><li>Type the 6-digit code the app shows, below, to finish.</li></ol>
    <form class="stack" data-form="tfon" novalidate style="max-width:420px"><label class="f" for="tf-code">6-digit code<input id="tf-code" class="mono" inputmode="numeric" autocomplete="one-time-code" maxlength="7" value="${esc(ui.tf.code)}" data-bind="tf.code"></label>${err}
      <div class="row"><button class="btn" type="submit">Turn on</button><button class="btn ghost" type="button" data-act="tfCancel">Cancel</button></div></form>`;
  return `<p class="help muted" style="margin:0">Off. Turn it on to protect your login with a code from your phone, so a stolen password alone is not enough. Recommended for administrators and anyone who can see salaries or the whole books.</p>${err}<div class="row"><button class="btn" data-act="tfStart">Set up two-step sign-in</button></div>`;
}
