/* ===== TCN Accounting System: payroll engine (Philippines). Pure calculations plus posting to the books. Money is integer centavos. ===== */
/* Rates used (checked November 2026): SSS 15% of monthly salary credit (employee 5%, employer 10%, MSC 5,000 to 35,000, EC 10 or 30);
   PhilHealth 5% shared equally on basic pay between 10,000 and 100,000; Pag-IBIG 2% each on up to 10,000;
   BIR withholding on compensation per RR 11-2018 monthly and semi-monthly tables; 13th month pay exempt up to 90,000. Review these when the law changes. */
const PC = (typeof require === 'function' && typeof module !== 'undefined') ? require('./core.js') : globalThis;

const PAY_DEFAULTS = { factor: 261, schedule: 'semi', govTiming: 'split', otMultiplier: 1.25, hoursPerDay: 8 };
const THIRTEENTH_EXEMPT = 9000000;
const WHT_MONTHLY = [[0, 0, 0], [20833, 0, 0.15], [33333, 1875, 0.20], [66667, 8541.80, 0.25], [166667, 33541.80, 0.30], [666667, 183541.80, 0.35]];
const WHT_SEMI = [[0, 0, 0], [10417, 0, 0.15], [16667, 937.50, 0.20], [33333, 4270.70, 0.25], [83333, 16770.70, 0.30], [333333, 91770.70, 0.35]];

function newPayroll() { return { v: 1, settings: Object.assign({}, PAY_DEFAULTS), employees: [], runs: [], holidays: [], leaves: [], loans: [], dtr: [], lreq: [], seq: { emp: 0, run: 0, hol: 0, leave: 0, loan: 0, dtr: 0, lreq: 0 } }; }
const pr = x => PC.rnd(x);

function sssMonthly(compCents) {
  const comp = compCents / 100; let msc = Math.floor((comp + 250) / 500) * 500; msc = Math.max(5000, Math.min(35000, msc));
  return { msc, ee: pr(msc * 100 * 0.05), er: pr(msc * 100 * 0.10), ec: msc < 15000 ? 1000 : 3000 };
}
function phicMonthly(basicCents) { const base = Math.max(1000000, Math.min(10000000, basicCents)); const prem = pr(base * 0.05); const ee = pr(prem / 2); return { ee, er: prem - ee }; }
function hdmfMonthly(compCents) { const base = Math.min(1000000, compCents); const eeRate = compCents <= 150000 ? 0.01 : 0.02; return { ee: pr(base * eeRate), er: pr(base * 0.02) }; }
function whtOn(taxableCents, monthly) {
  const t = taxableCents / 100, tbl = monthly ? WHT_MONTHLY : WHT_SEMI; let row = tbl[0];
  for (const r of tbl) if (t > r[0]) row = r;
  return t <= tbl[1][0] ? 0 : pr((row[1] + (t - row[0]) * row[2]) * 100);
}

function monthlyEq(emp, st) { return emp.rateType === 'daily' ? pr(emp.daily * st.factor / 12) : emp.monthly; }
function dailyRate(emp, st) { return emp.rateType === 'daily' ? emp.daily : emp.monthly * 12 / st.factor; }

/* One employee, one pay period. inp: daysWorked, daysAbsent, lateMin, otHours, holidayPay, otherTaxable, otherNonTaxable, loans[{kind,label,amount}] */
function computeSlip(emp, inp, ctx) {
  const st = Object.assign({}, PAY_DEFAULTS, ctx.settings), idx = ctx.periodIdx || 1, monthly = st.schedule === 'monthly', ppm = monthly ? 1 : 2;
  inp = inp || {}; const num = v => Number(v) || 0;
  const daily = dailyRate(emp, st), hourly = daily / st.hoursPerDay, me = monthlyEq(emp, st);
  const basic = emp.rateType === 'daily' ? pr(emp.daily * num(inp.daysWorked)) : pr(emp.monthly / ppm);
  const absence = emp.rateType === 'daily' ? 0 : pr(daily * num(inp.daysAbsent));
  const late = pr(daily / (st.hoursPerDay * 60) * num(inp.lateMin));
  const ot = pr(hourly * st.otMultiplier * num(inp.otHours)), ndPct = Number(((ctx.settings || {}).nd || {}).pct), nd = pr(hourly * (Number.isFinite(ndPct) ? ndPct : 10) / 100 * num(inp.ndHours));
  const dailyPaid = emp.rateType === 'daily';
  const holidayAuto = pr(daily * (num(inp.regHolWorked) * 1 + (dailyPaid ? num(inp.regHolUnworked) : 0) + num(inp.specHolWorked) * 0.3));
  const holiday = Math.round(num(inp.holidayPay)) + holidayAuto, otherTaxable = Math.round(num(inp.otherTaxable)), otherNon = Math.round(num(inp.otherNonTaxable));
  const allowance = pr((emp.allowance || 0) / ppm), deminimis = pr((emp.deminimis || 0) / ppm);
  const basicNet = Math.max(0, basic - absence - late);
  const gross = basicNet + ot + nd + holiday + otherTaxable + allowance + deminimis + otherNon;
  const f = monthly ? 1 : st.govTiming === 'first' ? (idx === 1 ? 1 : 0) : st.govTiming === 'second' ? (idx === 2 ? 1 : 0) : 0.5;
  const sss = emp.sss !== false ? sssMonthly(me + (emp.allowance || 0)) : { ee: 0, er: 0, ec: 0, msc: 0 };
  const phic = emp.phic !== false ? phicMonthly(me) : { ee: 0, er: 0 };
  const hdmf = emp.hdmf !== false ? hdmfMonthly(me) : { ee: 0, er: 0 };
  const sssEE = pr(sss.ee * f), sssER = pr(sss.er * f), sssEC = pr(sss.ec * f), phicEE = pr(phic.ee * f), phicER = pr(phic.er * f), hdmfEE = pr(hdmf.ee * f), hdmfER = pr(hdmf.er * f);
  const gov = sssEE + phicEE + hdmfEE;
  const taxable = Math.max(0, gross - deminimis - otherNon - gov);
  const wht = emp.mwe ? 0 : whtOn(taxable, monthly);
  const loans = Array.isArray(inp.loans) ? inp.loans : [];
  const sumLoan = k => loans.filter(l => l.kind === k).reduce((n, l) => n + Math.round(num(l.amount)), 0);
  const loanSss = sumLoan('sss'), loanHdmf = sumLoan('hdmf'), advance = sumLoan('advance'), otherDed = sumLoan('other');
  const deductions = gov + wht + loanSss + loanHdmf + advance + otherDed;
  return { basic, absence, late, basicNet, ot, nd, holiday, otherTaxable, otherNon, allowance, deminimis, gross, sssEE, sssER, sssEC, phicEE, phicER, hdmfEE, hdmfER, taxable, wht, loanSss, loanHdmf, advance, otherDed, deductions, net: gross - deductions, erTotal: sssER + sssEC + phicER + hdmfER, msc: sss.msc };
}
/* 13th month: one twelfth of basic pay actually earned in the year (or an amount you type). */
function computeThirteenth(emp, ytdBasicNet, override) {
  const amount = override !== undefined && override !== null && override !== '' ? Math.round(Number(override) || 0) : pr(ytdBasicNet / 12);
  const exempt = Math.min(amount, THIRTEENTH_EXEMPT);
  return { basicYtd: ytdBasicNet, amount, exempt, excess: amount - exempt, gross: amount, net: amount, deductions: 0, wht: 0 };
}
function ytdBasic(P, empId, year) {
  return P.runs.filter(r => r.status === 'posted' && r.type === 'regular' && r.to.slice(0, 4) === String(year)).reduce((n, r) => { const s = r.slips.find(x => x.empId === empId); return n + (s ? s.basicNet : 0); }, 0);
}

/* ---- Employees ---- */
/* Contact details an employee can keep up to date themselves. */
function cleanContact(c) {
  c = c && typeof c === 'object' ? c : {}; const t = (v, n) => String(v || '').trim().slice(0, n);
  const out = { mobile: t(c.mobile, 30), email: t(c.email, 100), address: t(c.address, 250), birthdate: t(c.birthdate, 10), emName: t(c.emName, 100), emPhone: t(c.emPhone, 30), emRel: t(c.emRel, 40) };
  if (out.birthdate && !PC.validDate(out.birthdate)) throw new Error('Enter a valid birth date.');
  if (out.birthdate && out.birthdate > new Date().toISOString().slice(0, 10)) throw new Error('The birth date cannot be in the future.');
  if (out.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) throw new Error('Enter a valid email address.');
  return out;
}
function saveMyInfo(P, empId, a) { const e = P.employees.find(x => x.id === empId); if (!e) throw new Error('Employee not found.'); e.contact = cleanContact(a); return e; }
const EMP_TYPES = { fulltime: 'Full-time', parttime: 'Part-time', probationary: 'Probationary', contractual: 'Contractual', project: 'Project-based', casual: 'Casual / seasonal', contractor: 'Contractor / freelancer' };
const PAID_LEAVE = ['vacation', 'sick', 'service', 'other'];
function empType(e) { return EMP_TYPES[e.type] ? e.type : 'fulltime'; }
function employeeHistory(P, id) {
  const n = [];
  if ((P.runs || []).some(r => (r.slips || []).some(x => x.empId === id))) n.push('pay runs');
  if ((P.dtr || []).some(r => r.emp === id)) n.push('time records');
  if ((P.leaves || []).some(l => l.emp === id)) n.push('leave entries');
  if ((P.lreq || []).some(q => q.emp === id)) n.push('leave requests');
  if ((P.loans || []).some(l => l.emp === id)) n.push('loans');
  return n;
}
function deleteEmployee(P, id) {
  const i = P.employees.findIndex(x => x.id === id); if (i < 0) throw new Error('Employee not found.');
  const h = employeeHistory(P, id); if (h.length) throw new Error(P.employees[i].name + ' already has ' + h.join(', ') + ', so deleting would break those records. Set the status to Inactive instead.');
  return P.employees.splice(i, 1)[0];
}
function saveEmployee(P, a) {
  const name = (a.name || '').trim(); if (!name) throw new Error('Enter the employee name.');
  const rateType = a.rateType === 'daily' ? 'daily' : 'monthly';
  const monthly = Math.round(Number(a.monthly) || 0), daily = Math.round(Number(a.daily) || 0);
  if (rateType === 'monthly' && monthly <= 0) throw new Error('Enter the monthly salary.');
  if (rateType === 'daily' && daily <= 0) throw new Error('Enter the daily rate.');
  const rec = {
    name, no: (a.no || '').trim(), position: (a.position || '').trim(), rateType, monthly: rateType === 'monthly' ? monthly : 0, daily: rateType === 'daily' ? daily : 0,
    allowance: Math.max(0, Math.round(Number(a.allowance) || 0)), deminimis: Math.max(0, Math.round(Number(a.deminimis) || 0)),
    tin: (a.tin || '').trim(), sssNo: (a.sssNo || '').trim(), phicNo: (a.phicNo || '').trim(), hdmfNo: (a.hdmfNo || '').trim(), hired: (a.hired || '').trim(), leaveDays: a.leaveDays === undefined || a.leaveDays === '' ? 5 : Math.max(0, Math.min(60, Math.round(Number(a.leaveDays) * 2) / 2 || 0)),
    sss: a.sss !== false, phic: a.phic !== false, hdmf: a.hdmf !== false, mwe: !!a.mwe, status: a.status === 'inactive' ? 'inactive' : 'active',
    type: a.type === undefined || a.type === '' ? undefined : a.type,
  };
  if (rec.type === undefined) delete rec.type; else if (!EMP_TYPES[rec.type]) throw new Error('Choose the employment type.');
  if (a.leaveCredits && typeof a.leaveCredits === 'object') {
    const lc = {}; PAID_LEAVE.forEach(k => { const v = a.leaveCredits[k]; lc[k] = v === undefined || v === '' ? 0 : Math.max(0, Math.min(60, Math.round(Number(v) * 2) / 2 || 0)); });
    rec.leaveCredits = lc; rec.leaveDays = PAID_LEAVE.reduce((n, k) => n + lc[k], 0);
  }
  if (rec.hired && !PC.validDate(rec.hired)) throw new Error('Enter a valid hire date.');
  if (a.contact) rec.contact = cleanContact(a.contact);
  if (a.id) { const e = P.employees.find(x => x.id === a.id); if (!e) throw new Error('Employee not found.'); Object.assign(e, rec); return e; }
  P.seq.emp++; const e = Object.assign({ id: 'p' + P.seq.emp }, rec); if (!e.no) e.no = 'E-' + String(P.seq.emp).padStart(3, '0'); P.employees.push(e); return e;
}
/* Import employees from a table (first row = headings). Returns {added, skipped, errors}; errors mean nothing should be saved. */
function importEmployees(P, table) {
  if (!Array.isArray(table) || table.length < 2) throw new Error('The file has no data rows. The first row must be the column headings.');
  if (table.length > 1001) throw new Error('That file has more than 1,000 rows. Split it into smaller files.');
  const alias = { 'type': 'employment type', 'employee type': 'employment type', 'employment status': 'employment type', 'employee number': 'employee no', no: 'employee no', id: 'employee no', 'employee id': 'employee no', 'rate type': 'pay type', salary: 'rate', 'monthly salary': 'rate', 'daily rate': 'rate', 'monthly rate': 'rate', 'date hired': 'hire date', hired: 'hire date', 'start date': 'hire date', sss: 'sss no', 'sss number': 'sss no', philhealth: 'philhealth no', 'philhealth number': 'philhealth no', pagibig: 'pagibig no', 'pagibig number': 'pagibig no', hdmf: 'pagibig no', 'hdmf no': 'pagibig no', 'pag ibig no': 'pagibig no', 'position title': 'position', 'job title': 'position', 'employee name': 'name', 'full name': 'name', 'de minimis': 'deminimis' };
  const head = table[0].map(h => String(h || '').trim().toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' '));
  const idx = {}; head.forEach((h, i) => { const k = alias[h] || h; if (!(k in idx)) idx[k] = i; });
  const miss = ['name', 'rate'].filter(n => !(n in idx)); if (miss.length) throw new Error('The file is missing the column' + (miss.length > 1 ? 's' : '') + ': ' + miss.map(m => m[0].toUpperCase() + m.slice(1)).join(', ') + '. Use the template for the exact headings.');
  const get = (r, k) => k in idx ? String(r[idx[k]] == null ? '' : r[idx[k]]).trim().slice(0, 200) : '';
  const res = { added: 0, skipped: [], errors: [], kind: 'employees' }, err = (row, msg) => res.errors.push({ row, msg }), skip = (row, msg) => res.skipped.push({ row, msg });
  table.slice(1).map((r, i) => ({ r, line: i + 2 })).filter(x => x.r.some(c => String(c || '').trim())).forEach(({ r, line }) => {
    const name = get(r, 'name'); if (!name) return err(line, 'The name is empty.');
    const no = get(r, 'employee no');
    if (P.employees.some(e => (no && e.no && e.no.toLowerCase() === no.toLowerCase()) || e.name.toLowerCase() === name.toLowerCase())) return skip(line, name + ' already exists.');
    let ty = get(r, 'pay type').toLowerCase(); if (ty && !['monthly', 'daily'].includes(ty)) return err(line, 'Pay type "' + ty + '" is not monthly or daily.');
    const rate = PC.importMoney(get(r, 'rate')); if (isNaN(rate) || rate <= 0) return err(line, 'The rate is not a valid amount greater than zero.');
    const al = PC.importMoney(get(r, 'allowance')); if (isNaN(al) || al < 0) return err(line, 'The allowance is not a valid amount.');
    const hd = get(r, 'hire date'), hired = hd ? PC.importDate(hd) : ''; if (hd && !hired) return err(line, 'The hire date "' + hd + '" is not valid. Use YYYY-MM-DD.');
    ty = ty || 'monthly';
    const tyRaw = get(r, 'employment type').toLowerCase().replace(/[^a-z]/g, ''); let etype = '';
    if (tyRaw) { etype = Object.keys(EMP_TYPES).find(k => k === tyRaw || EMP_TYPES[k].toLowerCase().replace(/[^a-z]/g, '') === tyRaw || (tyRaw === 'regular' && k === 'fulltime') || (tyRaw === 'freelancer' && k === 'contractor') || (tyRaw === 'seasonal' && k === 'casual')); if (!etype) return err(line, 'Employment type "' + get(r, 'employment type') + '" is not one of: ' + Object.values(EMP_TYPES).join(', ') + '.'); }
    try { saveEmployee(P, { type: etype, name, no, position: get(r, 'position'), rateType: ty, monthly: ty === 'monthly' ? rate : 0, daily: ty === 'daily' ? rate : 0, allowance: al, hired, tin: get(r, 'tin'), sssNo: get(r, 'sss no'), phicNo: get(r, 'philhealth no'), hdmfNo: get(r, 'pagibig no') }); res.added++; } catch (e) { err(line, e.message); }
  });
  res.errors.sort((a, b) => a.row - b.row); return res;
}
function saveSettings(P, a) {
  const factor = Number(a.factor); if (![261, 313, 365].includes(factor)) throw new Error('Choose a days-per-year factor.');
  if (!['semi', 'monthly'].includes(a.schedule)) throw new Error('Choose a pay schedule.');
  if (!['split', 'first', 'second'].includes(a.govTiming)) throw new Error('Choose when contributions are deducted.');
  Object.assign(P.settings, { factor, schedule: a.schedule, govTiming: a.govTiming });
}

/* ---- Runs ---- */
function runTotals(slips) {
  const t = { gross: 0, net: 0, sssEE: 0, sssER: 0, sssEC: 0, phicEE: 0, phicER: 0, hdmfEE: 0, hdmfER: 0, wht: 0, loans: 0, deductions: 0, erTotal: 0 };
  slips.forEach(x => { t.gross += x.gross; t.net += x.net; t.sssEE += x.sssEE || 0; t.sssER += x.sssER || 0; t.sssEC += x.sssEC || 0; t.phicEE += x.phicEE || 0; t.phicER += x.phicER || 0; t.hdmfEE += x.hdmfEE || 0; t.hdmfER += x.hdmfER || 0; t.wht += x.wht || 0; t.loans += (x.loanSss || 0) + (x.loanHdmf || 0) + (x.advance || 0) + (x.otherDed || 0); t.deductions += x.deductions; t.erTotal += x.erTotal || 0; });
  return t;
}
function postRun(s, P, a) {
  const type = a.type === '13th' ? '13th' : 'regular';
  if (!PC.validDate(a.from) || !PC.validDate(a.to) || a.to < a.from) throw new Error('Enter a valid pay period.');
  if (!PC.validDate(a.payDate)) throw new Error('Enter a valid pay date.');
  if (P.runs.some(r => r.status === 'posted' && r.type === type && r.from === a.from && r.to === a.to)) throw new Error('A payroll run for this period is already posted.');
  const inputs = a.inputs || {};
  const emps = P.employees.filter(e => e.status === 'active' && (inputs[e.id] || {}).include !== false);
  if (!emps.length) throw new Error('There are no active employees to pay.');
  const ctx = { settings: P.settings, periodIdx: a.idx === 2 ? 2 : 1 };
  const year = a.to.slice(0, 4);
  const slips = emps.map(e => {
    const inp0 = inputs[e.id] || {};
    const auto = type === 'regular' && !inp0.noAuto ? loanDue(P, e.id, a.payDate) : [];
    const inp = auto.length ? Object.assign({}, inp0, { loans: (Array.isArray(inp0.loans) ? inp0.loans : []).concat(auto.map(l => ({ kind: l.kind, label: l.label, amount: l.amount }))) }) : inp0;
    const base = { empId: e.id, no: e.no, name: e.name, position: e.position, tin: e.tin };
    if (type === '13th') {
      const c = computeThirteenth(e, ytdBasic(P, e.id, year), inp.amount);
      return Object.assign(base, c, { basicNet: 0, erTotal: 0 });
    }
    return Object.assign(base, { autoLoans: auto.map(l => ({ loanId: l.loanId, amount: l.amount })) }, computeSlip(e, inp, ctx), { inputs: { daysWorked: inp.daysWorked, daysAbsent: inp.daysAbsent, lateMin: inp.lateMin, otHours: inp.otHours, ndHours: inp.ndHours, regHolWorked: inp.regHolWorked, regHolUnworked: inp.regHolUnworked, specHolWorked: inp.specHolWorked, holidayPay: inp.holidayPay, loans: inp.loans } });
  });
  const bad = slips.find(x => x.net < 0); if (bad) throw new Error(bad.name + "'s net pay would be negative. Reduce the deductions.");
  const zero = slips.find(x => x.gross <= 0); if (zero) throw new Error(zero.name + ' has no pay in this run. Remove them or enter days worked.');
  const T = runTotals(slips);
  const label = a.label && a.label.trim() ? a.label.trim() : (type === '13th' ? '13th month pay ' + year : 'Payroll ' + a.from + ' to ' + a.to);
  const D = k => PC.dAcct(s, k); const m = new Map();
  const add = (acct, d, c) => { if (!d && !c) return; const x = m.get(acct.id) || { acct: acct.id, debit: 0, credit: 0 }; x.debit += d; x.credit += c; m.set(acct.id, x); };
  if (type === '13th') { add(D('thirteenth'), T.gross, 0); add(D('salariesPayable'), 0, T.net); }
  else {
    const wages = slips.reduce((n, x) => n + x.basicNet + x.ot + (x.nd || 0) + x.holiday + x.otherTaxable + x.otherNon, 0), allow = slips.reduce((n, x) => n + x.allowance + x.deminimis, 0);
    add(D('salaries'), wages, 0); add(D('allowances'), allow, 0); add(D('erContrib'), T.erTotal, 0);
    add(D('sss'), 0, T.sssEE + T.sssER + T.sssEC); add(D('phic'), 0, T.phicEE + T.phicER); add(D('hdmf'), 0, T.hdmfEE + T.hdmfER);
    add(D('whtComp'), 0, T.wht);
    add(D('empLoans'), 0, slips.reduce((n, x) => n + x.loanSss + x.loanHdmf + x.otherDed, 0)); add(D('empAdvances'), 0, slips.reduce((n, x) => n + x.advance, 0));
    add(D('salariesPayable'), 0, T.net);
  }
  const e = PC.postEntry(s, { date: a.payDate, memo: label, ref: '', project: (a.project || '').trim(), cc: a.cc, lines: Array.from(m.values()), source: 'payroll' });
  P.seq.run++;
  const run = { id: 'r' + P.seq.run, type, label, from: a.from, to: a.to, payDate: a.payDate, idx: ctx.periodIdx, schedule: P.settings.schedule, status: 'posted', project: (a.project || '').trim(), cc: PC.checkCc(s, a.cc), paid: false, paidDate: '', paidAccount: '', entryId: e.id, payEntryId: null, slips, totals: T, excess13: type === '13th' ? slips.reduce((n, x) => n + x.excess, 0) : 0 };
  run.loanApplied = [];
  slips.forEach(x => (x.autoLoans || []).forEach(al => { const L = (P.loans || []).find(q => q.id === al.loanId); if (!L) return; L.balance -= al.amount; L.history.push({ runId: run.id, date: a.payDate, amount: al.amount }); if (L.balance <= 0) { L.balance = 0; L.status = 'done'; } run.loanApplied.push({ loanId: L.id, amount: al.amount }); }));
  P.runs.push(run); return run;
}
function payRun(s, P, a) {
  const r = P.runs.find(x => x.id === a.runId); if (!r) throw new Error('Payroll run not found.');
  if (r.status !== 'posted') throw new Error('This run is void.'); if (r.paid) throw new Error('This run is already marked as paid.');
  if (!PC.validDate(a.date)) throw new Error('Enter a valid payment date.');
  const bank = PC.acctById(s, a.account); if (!bank || bank.type !== 'asset' || PC.controlIds(s).includes(bank.id)) throw new Error('Choose the bank or cash account the salaries were paid from.');
  const e = PC.postEntry(s, { date: a.date, memo: 'Salaries paid: ' + r.label, project: r.project, cc: r.cc, lines: [{ acct: PC.dAcct(s, 'salariesPayable').id, debit: r.totals.net, credit: 0 }, { acct: bank.id, debit: 0, credit: r.totals.net }], source: 'payroll' });
  r.paid = true; r.paidDate = a.date; r.paidAccount = bank.id; r.payEntryId = e.id; return r;
}
function voidRun(s, P, a) {
  const r = P.runs.find(x => x.id === a.runId); if (!r) throw new Error('Payroll run not found.');
  if (r.status !== 'posted') throw new Error('Already void.');
  if (r.payEntryId) { const pe = s.entries.find(x => x.id === r.payEntryId); if (pe && !pe.reversed) PC.reverseEntry(s, pe.id, a.date); }
  const e = s.entries.find(x => x.id === r.entryId); if (e && !e.reversed) PC.reverseEntry(s, e.id, a.date);
  (r.loanApplied || []).forEach(al => { const L = (P.loans || []).find(q => q.id === al.loanId); if (!L) return; L.balance += al.amount; L.history = L.history.filter(h => h.runId !== r.id); if (L.status === 'done') L.status = 'active'; });
  r.loanApplied = [];
  r.status = 'void'; r.paid = false; return r;
}
/* ---- Employee loans (SSS, Pag-IBIG) and cash advances: scheduled deductions ---- */
const LOAN_KINDS = { sss: 'SSS loan', hdmf: 'Pag-IBIG loan', advance: 'Cash advance' };
function loanDue(P, empId, payDate) {
  return (P.loans || []).filter(l => l.empId === empId && l.status === 'active' && l.balance > 0 && l.start <= payDate)
    .map(l => ({ loanId: l.id, kind: l.kind, label: l.label || LOAN_KINDS[l.kind], amount: Math.min(l.amort, l.balance) }));
}
function saveLoan(s, P, a) {
  P.loans = P.loans || []; P.seq.loan = P.seq.loan || 0;
  const emp = P.employees.find(e => e.id === a.empId); if (!emp) throw new Error('Choose an employee.');
  const kind = LOAN_KINDS[a.kind] ? a.kind : null; if (!kind) throw new Error('Choose the loan type.');
  const principal = Math.round(Number(a.principal)), amort = Math.round(Number(a.amort));
  if (!(principal > 0)) throw new Error('Enter the loan amount.');
  if (!(amort > 0)) throw new Error('Enter the amount to deduct each pay.');
  if (amort > principal) throw new Error('The deduction each pay cannot be more than the loan.');
  if (!PC.validDate(a.start)) throw new Error('Enter the date deductions start.');
  const L = { id: 'ln' + (P.seq.loan + 1), empId: emp.id, kind, label: String(a.label || '').trim().slice(0, 80), principal, amort, balance: principal, start: a.start, ref: String(a.ref || '').trim().slice(0, 60), status: 'active', entryId: '', history: [] };
  if (kind === 'advance' && a.account) {
    const bank = PC.acctById(s, a.account); if (!bank || bank.type !== 'asset' || PC.controlIds(s).includes(bank.id)) throw new Error('Choose the bank or cash account the advance was paid from.');
    if (!PC.validDate(a.date)) throw new Error('Enter the date the advance was given.');
    const e = PC.postEntry(s, { date: a.date, memo: 'Cash advance: ' + emp.name + (L.label ? ' (' + L.label + ')' : ''), ref: L.ref, lines: [{ acct: PC.dAcct(s, 'empAdvances').id, debit: principal, credit: 0 }, { acct: bank.id, debit: 0, credit: principal }], source: 'payroll' });
    L.entryId = e.id;
  }
  P.seq.loan++; P.loans.push(L); return L;
}
function cancelLoan(P, id) {
  const L = (P.loans || []).find(x => x.id === id); if (!L) throw new Error('Loan not found.');
  if (L.status !== 'active') throw new Error('This loan is already closed.'); L.status = 'cancelled'; return L;
}

/* Monthly totals per remittance, from posted runs: used for SSS, PhilHealth, Pag-IBIG and withholding tax on compensation. */
function remittances(P, from, to) {
  const by = new Map();
  P.runs.filter(r => r.status === 'posted' && r.type === 'regular' && r.payDate >= from && r.payDate <= to).forEach(r => {
    const k = r.payDate.slice(0, 7); const x = by.get(k) || { month: k, sssEE: 0, sssER: 0, sssEC: 0, phicEE: 0, phicER: 0, hdmfEE: 0, hdmfER: 0, wht: 0, gross: 0, net: 0 };
    ['sssEE', 'sssER', 'sssEC', 'phicEE', 'phicER', 'hdmfEE', 'hdmfER', 'wht', 'gross', 'net'].forEach(f => { x[f] += r.totals[f]; }); by.set(k, x);
  });
  return Array.from(by.values()).sort((a, b) => a.month.localeCompare(b.month));
}


/* ---- Holiday calendar ---- */
const HOLIDAY_TYPES = { regular: 'Regular holiday', special: 'Special non-working day' };
function saveHoliday(P, a) {
  P.holidays = P.holidays || []; P.seq.hol = P.seq.hol || 0;
  const name = (a.name || '').trim(); if (!name) throw new Error('Enter the holiday name.');
  if (!PC.validDate(a.date)) throw new Error('Enter a valid date.'); const type = a.type === 'special' ? 'special' : 'regular';
  if (P.holidays.some(h => h.id !== a.id && h.date === a.date)) throw new Error('There is already a holiday on that date.');
  if (a.id) { const h = P.holidays.find(x => x.id === a.id); if (!h) throw new Error('Holiday not found.'); Object.assign(h, { date: a.date, name, type }); return h; }
  P.seq.hol++; const h = { id: 'h' + P.seq.hol, date: a.date, name, type }; P.holidays.push(h); P.holidays.sort((x, y) => x.date.localeCompare(y.date)); return h;
}
function deleteHoliday(P, id) { const i = (P.holidays || []).findIndex(h => h.id === id); if (i < 0) throw new Error('Holiday not found.'); return P.holidays.splice(i, 1)[0]; }
function easterSunday(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), dd = ((h + l - 7 * m + 114) % 31) + 1; return new Date(Date.UTC(y, mo - 1, dd)); }
/* A starting list of the usual holidays for a year. Movable and one-off days (Eid, special proclamations) must be added from the official proclamation. */
function starterHolidays(year) {
  const y = Number(year), iso = d => d.toISOString().slice(0, 10), plus = (d, n) => new Date(d.getTime() + n * 86400000), pad = n => String(n).padStart(2, '0');
  const fx = (m, d) => y + '-' + pad(m) + '-' + pad(d); const easter = easterSunday(y);
  let aug = new Date(Date.UTC(y, 7, 31)); while (aug.getUTCDay() !== 1) aug = plus(aug, -1);
  return [[fx(1, 1), "New Year's Day", 'regular'], [iso(plus(easter, -3)), 'Maundy Thursday', 'regular'], [iso(plus(easter, -2)), 'Good Friday', 'regular'], [fx(4, 9), 'Araw ng Kagitingan', 'regular'], [fx(5, 1), 'Labor Day', 'regular'], [fx(6, 12), 'Independence Day', 'regular'], [iso(aug), 'National Heroes Day', 'regular'], [fx(11, 30), 'Bonifacio Day', 'regular'], [fx(12, 25), 'Christmas Day', 'regular'], [fx(12, 30), 'Rizal Day', 'regular'],
    [iso(plus(easter, -1)), 'Black Saturday', 'special'], [fx(8, 21), 'Ninoy Aquino Day', 'special'], [fx(11, 1), "All Saints' Day", 'special'], [fx(12, 8), 'Feast of the Immaculate Conception', 'special'], [fx(12, 24), 'Christmas Eve', 'special'], [fx(12, 31), "New Year's Eve", 'special']].map(([date, name, type]) => ({ date, name, type }));
}
function loadStarterHolidays(P, year) { let n = 0; starterHolidays(year).forEach(h => { if (!(P.holidays || []).some(x => x.date === h.date)) { saveHoliday(P, h); n++; } }); return n; }
function holidaysIn(P, from, to) { return (P.holidays || []).filter(h => h.date >= from && h.date <= to); }

/* ---- Leave ledger ---- */
const LEAVE_TYPES = { vacation: 'Vacation leave', sick: 'Sick leave', service: 'Service incentive leave', other: 'Other paid leave', maternity: 'Maternity leave', paternity: 'Paternity leave', solo: 'Solo parent leave', bereavement: 'Bereavement leave', unpaid: 'Leave without pay' };
/* Leave that comes with its own allowance and does not use up the yearly paid leave credits. days = allowed a year (company can change), cal = counted in calendar days, paid = the company pays the days (maternity is normally paid by SSS, so it is not deducted or paid in payroll by default). */
const LEAVE_BENEFITS = { maternity: { days: 105, cal: true, paid: false }, paternity: { days: 7, cal: false, paid: true }, solo: { days: 7, cal: false, paid: true }, bereavement: { days: 3, cal: false, paid: true } };
function benefitPolicy(P, type) { const o = ((P.settings || {}).benefitLeave || {})[type] || {}, d = LEAVE_BENEFITS[type]; if (!d) return null; return { days: o.days === undefined ? d.days : o.days, paid: o.paid === undefined ? d.paid : !!o.paid, cal: d.cal }; }
/* True when a leave of this type is not paid by the company (deducted from pay). */
function leaveUnpaid(P, type) { if (type === 'unpaid') return true; const b = benefitPolicy(P, type); return !!b && !b.paid; }
function leaveEntitlement(emp) { return emp.leaveDays === undefined ? 5 : emp.leaveDays; }
function carryFor(P, e, year) {
  const max = Number((P.settings || {}).carryMax) || 0; if (max <= 0) return 0;
  const py = String(Number(year) - 1), used = (P.leaves || []).filter(l => l.emp === e.id && l.date.slice(0, 4) === py && PAID_LEAVE.includes(l.type)).reduce((n, l) => n + l.days, 0);
  if (e.hired && e.hired.slice(0, 4) > py) return 0;
  return Math.max(0, Math.min(max, leaveEntitlement(e) - used));
}
function leaveBalances(P, year) {
  return P.employees.map(e => {
    const mine = (P.leaves || []).filter(l => l.emp === e.id && l.date.slice(0, 4) === String(year));
    const paid = mine.filter(l => PAID_LEAVE.includes(l.type)).reduce((n, l) => n + l.days, 0), unpaid = mine.filter(l => l.type === 'unpaid').reduce((n, l) => n + l.days, 0);
    const carry = carryFor(P, e, year), credit = leaveEntitlement(e) + carry, left = credit - paid;
    const byType = PAID_LEAVE.map(k => { const u = mine.filter(l => l.type === k).reduce((n, l) => n + l.days, 0); if (!e.leaveCredits) return { type: k, credit: null, used: u, left: null }; const c = (e.leaveCredits[k] || 0) + (k === 'vacation' ? carry : 0); return { type: k, credit: c, used: u, left: c - u }; });
    const benefit = Object.keys(LEAVE_BENEFITS).map(k => { const b = benefitPolicy(P, k), u = mine.filter(l => l.type === k).reduce((n, l) => n + l.days, 0); return { type: k, allowed: b.days, used: u, left: b.days - u, paid: b.paid, cal: b.cal }; });
    return { emp: e, credit, carry, paid, unpaid, left, byType, benefit, cash: Math.max(0, pr(dailyRate(e, PAY_DEFAULTS) * left)) };
  });
}
function saveLeave(P, a) {
  P.leaves = P.leaves || []; P.seq.leave = P.seq.leave || 0;
  const e = P.employees.find(x => x.id === a.emp); if (!e) throw new Error('Choose an employee.');
  if (!PC.validDate(a.date)) throw new Error('Enter a valid date.'); if (!LEAVE_TYPES[a.type]) throw new Error('Choose the type of leave.');
  const days = Number(a.days), ben = LEAVE_BENEFITS[a.type] ? benefitPolicy(P, a.type) : null;
  if (!(days > 0) || days > (ben ? 120 : 30) || Math.abs(days * 2 - Math.round(days * 2)) > 1e-9) throw new Error('Days must be in halves, from 0.5 to ' + (ben ? 120 : 30) + '.');
  if (ben) { const used = (P.leaves || []).filter(l => l.emp === e.id && l.type === a.type && l.date.slice(0, 4) === a.date.slice(0, 4)).reduce((n, l) => n + l.days, 0); if (days > ben.days - used + 1e-9) throw new Error(e.name + ' has only ' + Math.max(0, ben.days - used) + ' day(s) of ' + LEAVE_TYPES[a.type].toLowerCase() + ' left in ' + a.date.slice(0, 4) + '.'); }
  else if (a.type !== 'unpaid') { const bal = leaveBalances(P, a.date.slice(0, 4)).find(r => r.emp.id === e.id); if (days > bal.left + 1e-9) throw new Error(e.name + ' has only ' + bal.left + ' day(s) of leave credit left in ' + a.date.slice(0, 4) + '.');
    const bt = bal.byType && bal.byType.find(x => x.type === a.type); if (bt && bt.left !== null && days > bt.left + 1e-9) throw new Error(e.name + ' has only ' + bt.left + ' day(s) of ' + LEAVE_TYPES[a.type].toLowerCase() + ' left in ' + a.date.slice(0, 4) + '.'); }
  P.seq.leave++; const l = { id: 'l' + P.seq.leave, emp: e.id, date: a.date, days, type: a.type, note: (a.note || '').trim().slice(0, 150) }; P.leaves.push(l); return l;
}
function deleteLeave(P, id) { const i = (P.leaves || []).findIndex(l => l.id === id); if (i < 0) throw new Error('Leave entry not found.'); return P.leaves.splice(i, 1)[0]; }
function unpaidLeaveDays(P, empId, from, to) { return (P.leaves || []).filter(l => l.emp === empId && leaveUnpaid(P, l.type) && l.date >= from && l.date <= to).reduce((n, l) => n + l.days, 0); }

/* ---- Year-end annualization (BIR Form 2316 data) ---- */
/* Annual income tax table for individuals (TRAIN, from 2023): up to 250,000 nil; 15%, 20%, 25%, 30%, 35% above the steps. */
const ANNUAL_TAX = [[0, 0, 0], [250000, 0, 0.15], [400000, 22500, 0.20], [800000, 102500, 0.25], [2000000, 402500, 0.30], [8000000, 2202500, 0.35]];
function annualTax(taxableCents) {
  const t = taxableCents / 100; let row = ANNUAL_TAX[0]; for (const r of ANNUAL_TAX) if (t > r[0]) row = r;
  return t <= 250000 ? 0 : pr((row[1] + (t - row[0]) * row[2]) * 100);
}
function annualize(P, year) {
  const y = String(year), by = new Map();
  P.runs.filter(r => r.status === 'posted' && r.payDate.slice(0, 4) === y).forEach(r => r.slips.forEach(sl => {
    const x = by.get(sl.empId) || { empId: sl.empId, name: sl.name, no: sl.no, tin: sl.tin || '', position: sl.position || '', gross: 0, nonTaxable: 0, gov: 0, taxableRegular: 0, wht: 0, thirteenth: 0, thirteenthExempt: 0, excess13: 0 };
    if (r.type === '13th') { x.thirteenth += sl.amount || 0; x.thirteenthExempt += sl.exempt || 0; x.excess13 += sl.excess || 0; }
    else { x.gross += sl.gross; x.nonTaxable += (sl.deminimis || 0) + (sl.otherNon || 0); x.gov += (sl.sssEE || 0) + (sl.phicEE || 0) + (sl.hdmfEE || 0); x.taxableRegular += sl.taxable; x.wht += sl.wht || 0; }
    by.set(sl.empId, x);
  }));
  const rows = Array.from(by.values()).map(x => {
    const emp = P.employees.find(e => e.id === x.empId) || {}; const taxable = x.taxableRegular + x.excess13, due = emp.mwe ? 0 : annualTax(taxable);
    return Object.assign(x, { name: emp.name || x.name, tin: emp.tin || x.tin, taxable, due, diff: due - x.wht, mwe: !!emp.mwe });
  }).sort((a, b) => a.name.localeCompare(b.name));
  const tot = {}; ['gross', 'nonTaxable', 'gov', 'taxableRegular', 'wht', 'thirteenth', 'excess13', 'taxable', 'due', 'diff'].forEach(k => { tot[k] = rows.reduce((n, r) => n + r[k], 0); });
  return { year: y, rows, totals: tot };
}

/* ---- Sample payroll: five made-up employees and two paid semi-monthly runs, posted to the sample books ---- */
function buildExamplePayroll(s, today) {
  const P = newPayroll(); const c = PC.toCents;
  [['Maria Santos', 'Operations Manager', 52000, 3000, 0], ['Jose Dela Cruz', 'Sales Engineer', 38000, 2000, 1000], ['Angela Reyes', 'Accountant', 34000, 0, 1000], ['Paolo Mendoza', 'Installation Lead', 29000, 1500, 1000], ['Liza Ramos', 'Admin Assistant', 21500, 0, 800]].forEach(([name, position, sal, allow, dm]) => saveEmployee(P, { name, position, rateType: 'monthly', monthly: c(sal), allowance: c(allow), deminimis: c(dm) }));
  const mk = PC.isoDate; const d = new Date(today + 'T00:00:00'); const y = d.getFullYear(), mo = d.getMonth();
  const last = new Date(y, mo, 0); const prevY = last.getFullYear(), prevM = last.getMonth(); const lastDay = last.getDate();
  const ds = (yy, mm, dd) => mk(new Date(yy, mm, dd));
  const bank = PC.acctByCode(s, '1030') || PC.acctByCode(s, '1020');
  PC.postEntry(s, { date: ds(prevY, prevM, 1), memo: 'Transfer to payroll account', lines: [{ acct: bank.id, debit: c(400000), credit: 0 }, { acct: PC.acctByCode(s, '1020').id, debit: 0, credit: c(400000) }] });
  const r1 = postRun(s, P, { type: 'regular', from: ds(prevY, prevM, 1), to: ds(prevY, prevM, 15), payDate: ds(prevY, prevM, 15), idx: 1, inputs: { p4: { otHours: 6 }, p5: { lateMin: 45 } } });
  payRun(s, P, { runId: r1.id, date: r1.payDate, account: bank.id });
  const r2 = postRun(s, P, { type: 'regular', from: ds(prevY, prevM, 16), to: ds(prevY, prevM, lastDay), payDate: ds(prevY, prevM, lastDay), idx: 2, inputs: { p2: { daysAbsent: 1 }, p3: { loans: [{ kind: 'hdmf', label: 'Pag-IBIG loan', amount: c(1200) }] } } });
  payRun(s, P, { runId: r2.id, date: r2.payDate, account: bank.id });
  return P;
}

if (typeof module !== 'undefined') module.exports = { LEAVE_BENEFITS, benefitPolicy, leaveUnpaid, carryFor, EMP_TYPES, PAID_LEAVE, empType, employeeHistory, deleteEmployee, saveMyInfo, cleanContact, importEmployees, PAY_DEFAULTS, THIRTEENTH_EXEMPT, newPayroll, sssMonthly, phicMonthly, hdmfMonthly, whtOn, monthlyEq, dailyRate, computeSlip, computeThirteenth, ytdBasic, saveEmployee, saveSettings, runTotals, postRun, payRun, voidRun, LOAN_KINDS, loanDue, saveLoan, cancelLoan, remittances, buildExamplePayroll, HOLIDAY_TYPES, saveHoliday, deleteHoliday, starterHolidays, loadStarterHolidays, holidaysIn, LEAVE_TYPES, leaveEntitlement, leaveBalances, saveLeave, deleteLeave, unpaidLeaveDays, ANNUAL_TAX, annualTax, annualize };
