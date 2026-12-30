const C = require('./public/core.js'), PR = require('./public/payroll.js');
const assert = require('assert'); let n = 0;
const eq = (a, b, m) => { assert.strictEqual(a, b, m + ' (got ' + a + ', want ' + b + ')'); n++; };
const ok = (c, m) => { assert(c, m); n++; };
const P$ = x => Math.round(x * 100);

// ---- SSS ----
let r = PR.sssMonthly(P$(5000)); eq(r.msc, 5000, 'SSS msc floor'); eq(r.ee, 25000, 'SSS EE at floor'); eq(r.er, 50000, 'SSS ER at floor'); eq(r.ec, 1000, 'EC 10 below 15k');
r = PR.sssMonthly(P$(5249.99)); eq(r.msc, 5000, 'below 5,250 -> 5,000'); r = PR.sssMonthly(P$(5250)); eq(r.msc, 5500, '5,250 -> 5,500');
r = PR.sssMonthly(P$(10200)); eq(r.msc, 10000, '10,200 -> 10,000 (matches published example)');
r = PR.sssMonthly(P$(14749.99)); eq(r.msc, 14500, '14,500 bracket'); eq(r.ec, 1000, 'EC 10 at 14,500'); r = PR.sssMonthly(P$(14750)); eq(r.msc, 15000, '15,000 bracket'); eq(r.ec, 3000, 'EC 30 from 15,000');
r = PR.sssMonthly(P$(20000)); eq(r.ee, 100000, 'SSS EE at 20,000 = 1,000'); eq(r.er, 200000, 'ER 2,000');
r = PR.sssMonthly(P$(34750)); eq(r.msc, 35000, 'ceiling bracket'); eq(r.ee, 175000, 'EE max 1,750'); eq(r.er, 350000, 'ER max 3,500');
r = PR.sssMonthly(P$(90000)); eq(r.msc, 35000, 'capped at 35,000');
// ---- PhilHealth ----
r = PR.phicMonthly(P$(8000)); eq(r.ee, 25000, 'PhilHealth floor EE 250'); eq(r.er, 25000, 'ER 250');
r = PR.phicMonthly(P$(30000)); eq(r.ee, 75000, '30,000 -> 750 each'); r = PR.phicMonthly(P$(250000)); eq(r.ee, 250000, 'ceiling 2,500 each');
// ---- Pag-IBIG ----
r = PR.hdmfMonthly(P$(52000)); eq(r.ee, 20000, 'Pag-IBIG EE capped 200'); eq(r.er, 20000, 'ER 200');
r = PR.hdmfMonthly(P$(1500)); eq(r.ee, 1500, 'EE 1% at <=1,500'); r = PR.hdmfMonthly(P$(5000)); eq(r.ee, 10000, '2% of 5,000');
// ---- Withholding tax tables ----
eq(PR.whtOn(P$(20833), true), 0, 'monthly: 20,833 pays nothing'); eq(PR.whtOn(P$(25000), true), P$((25000 - 20833) * 0.15), 'monthly 15% bracket');
eq(PR.whtOn(P$(33333), true), P$(1875), 'monthly 33,333 -> 1,875 (bracket boundary, 15% bracket)'); eq(PR.whtOn(P$(40000), true), P$(1875 + (40000 - 33333) * 0.20), 'monthly 20%');
eq(PR.whtOn(P$(10417), false), 0, 'semi: 10,417 pays nothing'); eq(PR.whtOn(P$(15000), false), P$((15000 - 10417) * 0.15), 'semi 15%');
eq(PR.whtOn(P$(20000), false), P$(937.5 + (20000 - 16667) * 0.20), 'semi 20%'); eq(PR.whtOn(P$(400000), false), P$(91770.7 + (400000 - 333333) * 0.35), 'semi 35%');

// ---- Slip: monthly-paid employee, semi-monthly schedule, split contributions ----
const st = Object.assign({}, PR.PAY_DEFAULTS);
const emp = { rateType: 'monthly', monthly: P$(30000), allowance: 0, deminimis: 0, mwe: false };
let sl = PR.computeSlip(emp, {}, { settings: st, periodIdx: 1 });
eq(sl.basic, P$(15000), 'half month basic'); eq(sl.sssEE, P$(750), 'SSS EE half = 750 (1,500 a month at MSC 30,000)'); eq(sl.phicEE, P$(375), 'PhilHealth EE half'); eq(sl.hdmfEE, P$(100), 'Pag-IBIG EE half');
eq(sl.taxable, P$(15000 - 750 - 375 - 100), 'taxable after contributions'); eq(sl.wht, PR.whtOn(sl.taxable, false), 'withholding uses semi table');
eq(sl.net, sl.gross - sl.deductions, 'net = gross - deductions'); eq(sl.sssEC, P$(30 / 2), 'EC half');
// absences and late (261 factor): daily = 30,000*12/261
const daily = 30000 * 12 / 261;
sl = PR.computeSlip(emp, { daysAbsent: 1, lateMin: 30, otHours: 2 }, { settings: st, periodIdx: 2 });
eq(sl.absence, P$(daily), 'absence deduction one day'); eq(sl.late, Math.round(daily / 480 * 30 * 100), 'late deduction'); eq(sl.ot, Math.round(daily / 8 * 1.25 * 2 * 100), 'overtime 125%');
// timing: second cutoff only
const st2 = Object.assign({}, st, { govTiming: 'second' });
eq(PR.computeSlip(emp, {}, { settings: st2, periodIdx: 1 }).sssEE, 0, 'no contributions in first cutoff'); eq(PR.computeSlip(emp, {}, { settings: st2, periodIdx: 2 }).sssEE, P$(1500), 'full SSS in second cutoff');
// monthly schedule
const stM = Object.assign({}, st, { schedule: 'monthly' }); sl = PR.computeSlip(emp, {}, { settings: stM, periodIdx: 1 });
eq(sl.basic, P$(30000), 'monthly basic'); eq(sl.wht, PR.whtOn(sl.taxable, true), 'monthly table'); eq(sl.sssEE, P$(1500), 'full SSS');
// minimum wage earner, de minimis not taxed, loans
sl = PR.computeSlip(Object.assign({}, emp, { mwe: true }), {}, { settings: st, periodIdx: 1 }); eq(sl.wht, 0, 'MWE no withholding');
sl = PR.computeSlip(Object.assign({}, emp, { deminimis: P$(2000) }), { loans: [{ kind: 'sss', amount: P$(500) }, { kind: 'advance', amount: P$(1000) }] }, { settings: st, periodIdx: 1 });
eq(sl.deminimis, P$(1000), 'de minimis per period'); eq(sl.taxable, sl.gross - P$(1000) - sl.sssEE - sl.phicEE - sl.hdmfEE, 'de minimis excluded from tax'); eq(sl.loanSss, P$(500), 'loan'); eq(sl.net, sl.gross - sl.deductions, 'net with loans');
// daily-paid
const dly = { rateType: 'daily', daily: P$(700), allowance: 0, deminimis: 0 };
sl = PR.computeSlip(dly, { daysWorked: 12 }, { settings: st, periodIdx: 1 }); eq(sl.basic, P$(8400), 'daily x days'); eq(PR.monthlyEq(dly, st), Math.round(700 * 261 / 12 * 100), 'daily monthly equivalent');
// 13th month
let t = PR.computeThirteenth(emp, P$(300000)); eq(t.amount, P$(25000), '13th = basic YTD / 12'); eq(t.excess, 0, 'under exemption');
t = PR.computeThirteenth(emp, P$(1200000)); eq(t.amount, P$(100000), '13th large'); eq(t.exempt, P$(90000), 'exempt capped 90k'); eq(t.excess, P$(10000), 'taxable excess');
eq(PR.computeThirteenth(emp, P$(300000), P$(12000)).amount, P$(12000), 'override');

// ---- Posting to the books ----
const s = C.buildExample('2026-11-09'); const P = PR.buildExamplePayroll(s, '2026-11-09');
ok(C.integrity(s).ok, 'books balance after sample payroll: ' + C.integrity(s).issues);
eq(P.runs.length, 2, 'two runs'); ok(P.runs.every(r => r.paid && r.status === 'posted'), 'runs paid');
const liab = c => { const a = C.acctByCode(s, c); return C.natBalance(a, C.totalsByAccount(s)[a.id]); };
eq(liab('2200'), 0, 'salaries payable cleared after payment');
const tot = P.runs.reduce((a, r) => ({ sss: a.sss + r.totals.sssEE + r.totals.sssER + r.totals.sssEC, phic: a.phic + r.totals.phicEE + r.totals.phicER, hdmf: a.hdmf + r.totals.hdmfEE + r.totals.hdmfER, wht: a.wht + r.totals.wht }), { sss: 0, phic: 0, hdmf: 0, wht: 0 });
eq(liab('2210'), tot.sss, 'SSS payable equals run totals'); eq(liab('2220'), tot.phic, 'PhilHealth payable'); eq(liab('2230'), tot.hdmf, 'Pag-IBIG payable'); eq(liab('2130'), tot.wht, 'WHT payable');
const mo = PR.remittances(P, '2000-01-01', '2100-01-01'); ok(mo.length >= 1 && mo[0].sssEE > 0, 'remittance summary');
console.log('sample payroll: gross', P.runs.map(r => r.totals.gross / 100), 'net', P.runs.map(r => r.totals.net / 100));
// duplicates and voids
assert.throws(() => PR.postRun(s, P, { type: 'regular', from: P.runs[0].from, to: P.runs[0].to, payDate: P.runs[0].payDate, idx: 1, inputs: {} }), /already posted/); n++;
const before = s.entries.length; PR.voidRun(s, P, { runId: P.runs[1].id, date: '2026-11-09' }); eq(P.runs[1].status, 'void', 'void run'); ok(s.entries.length === before + 2, 'void reverses accrual and payment');
ok(C.integrity(s).ok, 'books balance after void'); eq(liab('2200'), 0, 'salaries payable zero after void');
// 13th month run
const yr = '2026';
const r13 = PR.postRun(s, P, { type: '13th', from: yr + '-01-01', to: yr + '-12-31', payDate: yr + '-12-15', inputs: {} });
ok(r13.totals.gross > 0 && r13.slips.every(x => x.amount === Math.round(PR.ytdBasic(P, x.empId, yr) / 12)), '13th month run uses YTD basic'); ok(C.integrity(s).ok, 'books balance after 13th month');
eq(liab('2200'), r13.totals.net, '13th month payable booked');
// negative pay rejected
assert.throws(() => PR.postRun(s, P, { type: 'regular', from: '2026-12-01', to: '2026-12-15', payDate: '2026-12-15', idx: 1, inputs: { p5: { loans: [{ kind: 'other', amount: P$(99999) }] } } }), /negative/); n++;
// employee validation
const P2 = PR.newPayroll(); assert.throws(() => PR.saveEmployee(P2, { name: 'X', monthly: 0 }), /monthly salary/); n++;
const e1 = PR.saveEmployee(P2, { name: 'Ana', monthly: P$(20000) }); eq(e1.no, 'E-001', 'auto employee number');
assert.throws(() => PR.saveSettings(P2, { factor: 100, schedule: 'semi', govTiming: 'split' }), /factor/); n++;
// ---- Phase 3B: holidays, leave, annualization ----
{
  const { s, P } = (() => { const s = C.buildExample('2026-11-09'); const P = PR.buildExamplePayroll(s, '2026-11-09'); return { s, P }; })();
  const e = P.employees[0], d = P.employees.find(x => x.rateType === 'daily') || null;
  // holiday premiums
  const base = PR.computeSlip(e, { daysAbsent: 0 }, { settings: P.settings, periodIdx: 1 });
  const hp = PR.computeSlip(e, { regHolWorked: 1, specHolWorked: 1 }, { settings: P.settings, periodIdx: 1 }); const dr = PR.dailyRate(e, Object.assign({}, PR.PAY_DEFAULTS, P.settings));
  eq(hp.holiday, Math.round(dr * 100) / 100 * 0 + C.rnd(dr * 1.3), 'regular worked adds 100%, special worked adds 30% of the daily rate'); eq(hp.gross - base.gross, hp.holiday, 'holiday pay is added to gross');
  ok(PR.starterHolidays(2026).some(h => h.date === '2026-04-02' && h.name === 'Maundy Thursday'), 'Maundy Thursday 2026'); ok(PR.starterHolidays(2026).some(h => h.date === '2026-08-31'), 'National Heroes Day 2026 is the last Monday of August');
  const n = PR.loadStarterHolidays(P, 2026); ok(n >= 14 && PR.loadStarterHolidays(P, 2026) === 0, 'starter holidays load once'); ok(PR.holidaysIn(P, '2026-12-01', '2026-12-31').length >= 4, 'holidays in a period');
  let bad = false; try { PR.saveHoliday(P, { date: '2026-12-25', name: 'Dup', type: 'regular' }); } catch (x) { bad = true; } ok(bad, 'one holiday per date');
  // leave
  eq(PR.leaveBalances(P, 2026)[0].left, 5, 'five days of leave credit by default');
  PR.saveLeave(P, { emp: e.id, date: '2026-11-03', days: 1.5, type: 'vacation' }); eq(PR.leaveBalances(P, 2026)[0].left, 3.5, 'balance after leave');
  bad = false; try { PR.saveLeave(P, { emp: e.id, date: '2026-11-04', days: 4, type: 'sick' }); } catch (x) { bad = /credit left/.test(x.message); } ok(bad, 'paid leave cannot go over the credit');
  PR.saveLeave(P, { emp: e.id, date: '2026-11-05', days: 2, type: 'unpaid' }); eq(PR.unpaidLeaveDays(P, e.id, '2026-11-01', '2026-11-15'), 2, 'unpaid leave days in a period'); eq(PR.leaveBalances(P, 2026)[0].left, 3.5, 'unpaid leave uses no credit');
  bad = false; try { PR.saveLeave(P, { emp: e.id, date: '2026-11-06', days: 0.25, type: 'unpaid' }); } catch (x) { bad = true; } ok(bad, 'leave in half days');
  PR.deleteLeave(P, P.leaves[0].id); eq(PR.leaveBalances(P, 2026)[0].left, 5, 'removing leave restores credit');
  // annual tax table
  eq(PR.annualTax(25000000), 0, 'nothing up to 250,000'); eq(PR.annualTax(40000000), 2250000, '400,000 pays 22,500'); eq(PR.annualTax(80000000), 10250000, '800,000 pays 102,500'); eq(PR.annualTax(100000000), 15250000, '1,000,000 pays 152,500');
  // annualization from the sample runs
  const yr = PR.annualize(P, 2026); ok(yr.rows.length === 5, 'annualization covers the paid employees'); ok(yr.rows.every(r => r.wht >= 0 && r.taxable >= 0), 'annual figures');
  eq(yr.totals.wht, P.runs.filter(r => r.status === 'posted' && r.payDate.startsWith('2026')).reduce((a, r) => a + r.totals.wht, 0), 'annual withholding equals the runs');
  void d;
}

{ // Scheduled loans and cash advances
  const s = C.buildExample('2026-11-09'); const P = PR.buildExamplePayroll(s, '2026-11-09'); const e = P.employees.find(x => x.status === 'active');
  const bank = s.accounts.find(a => a.type === 'asset' && a.code.startsWith('10'));
  const adv = PR.saveLoan(s, P, { empId: e.id, kind: 'advance', principal: 500000, amort: 200000, start: '2026-12-01', account: bank.id, date: '2026-11-20' });
  ok(adv.entryId && C.integrity(s).ok, 'cash advance posts Dr advances Cr bank');
  const sl = PR.saveLoan(s, P, { empId: e.id, kind: 'sss', principal: 300000, amort: 100000, start: '2026-12-01' });
  eq(PR.loanDue(P, e.id, '2026-11-30').length, 0, 'nothing due before the start date');
  eq(PR.loanDue(P, e.id, '2026-12-15').reduce((n, l) => n + l.amount, 0), 300000, 'both loans due');
  const mk = (from, to, pd) => ({ type: 'regular', from, to, payDate: pd, idx: 1, inputs: Object.fromEntries(P.employees.filter(x => x.status === 'active').map(x => [x.id, { include: true, daysWorked: 13 }])) });
  const r1 = PR.postRun(s, P, mk('2026-12-01', '2026-12-15', '2026-12-15')); const sp = r1.slips.find(x => x.empId === e.id);
  eq(sp.advance, 200000, 'advance deducted'); eq(sp.loanSss, 100000, 'SSS loan deducted'); eq(adv.balance, 300000, 'advance balance falls'); eq(sl.balance, 200000, 'loan balance falls');
  ok(C.integrity(s).ok, 'run with loans balances');
  PR.voidRun(s, P, { runId: r1.id, date: '2026-12-16' }); eq(adv.balance, 500000, 'void restores advance'); eq(sl.balance, 300000, 'void restores loan'); eq(adv.history.length, 0, 'void clears history');
  const r2 = PR.postRun(s, P, mk('2026-12-16', '2026-12-31', '2026-12-31')); eq(r2.slips.find(x => x.empId === e.id).advance, 200000, 'deducted again after void');
  const inp = mk('2027-01-01', '2027-01-15', '2027-01-15'); inp.inputs[e.id].noAuto = true; const r3 = PR.postRun(s, P, inp); eq(r3.slips.find(x => x.empId === e.id).advance, 0, 'skip switch works'); eq(adv.balance, 300000, 'skipped run leaves balances');
  PR.postRun(s, P, mk('2027-01-16', '2027-01-31', '2027-01-31')); PR.postRun(s, P, mk('2027-02-01', '2027-02-15', '2027-02-15'));
  eq(adv.balance, 0, 'advance fully repaid'); eq(adv.status, 'done', 'advance closed'); eq(sl.balance, 0, 'sss loan paid off'); 
  let bad = false; try { PR.saveLoan(s, P, { empId: e.id, kind: 'sss', principal: 1000, amort: 5000, start: '2026-12-01' }); } catch (x) { bad = true; } ok(bad, 'deduction cannot exceed loan');
  const l3 = PR.saveLoan(s, P, { empId: e.id, kind: 'hdmf', principal: 100000, amort: 50000, start: '2027-03-01' }); PR.cancelLoan(P, l3.id); eq(PR.loanDue(P, e.id, '2027-03-15').length, 0, 'closed loan no longer deducts');
}

{ // Time records and cutoff computation
  const TK = require('./public/timekeeping.js');
  const s = C.buildExample('2026-11-09'); const P = PR.buildExamplePayroll(s, '2026-11-09'); TK.tkInit(P);
  P.settings.shift = undefined; P.holidays = []; P.leaves = [];
  const mo = PR.saveEmployee(P, { name: 'Monthly Mia', rateType: 'monthly', monthly: 2610000, hired: '2020-01-01' }), da = PR.saveEmployee(P, { name: 'Daily Dan', rateType: 'daily', daily: 100000, hired: '2020-01-01' });
  // Mon 2 Nov 2026 .. Sat 7 Nov (Sunday 8 Nov is the rest day)
  const day = (e, d, i, o) => TK.saveDtr(P, { emp: e.id, date: d, in: i, out: o });
  day(mo, '2026-11-02', '08:55', '18:00'); day(mo, '2026-11-03', '09:20', '18:00'); day(mo, '2026-11-04', '09:00', '17:30'); day(mo, '2026-11-05', '09:00', '19:30'); /* 6 Nov none: absent */ day(mo, '2026-11-07', '09:00', '18:00');
  let r = TK.dtrSummary(P, mo.id, '2026-11-02', '2026-11-08', '2026-11-08');
  eq(r.totals.present, 5, 'five days present'); eq(r.totals.absent, 1, 'one absence (Friday)'); eq(r.totals.lateMin, 20, 'late 20 min'); eq(r.totals.utMin, 30, 'undertime 30 min'); eq(r.inputs.lateMin, 50, 'pay run late box = late plus undertime'); eq(r.inputs.daysAbsent, 1, 'monthly: days absent');
  eq(r.totals.otPendingMin, 90, 'overtime waits for approval'); eq(r.inputs.otHours, 0, 'unapproved overtime is not paid');
  const rec = TK.findDtr(P, mo.id, '2026-11-05'); eq(rec.otStatus, 'pending', 'ot pending'); TK.decideOt(P, { id: rec.id, approve: true, minutes: 60 });
  r = TK.dtrSummary(P, mo.id, '2026-11-02', '2026-11-08', '2026-11-08'); eq(r.inputs.otHours, 1, 'approved overtime counts (60 min)'); eq(r.totals.otPendingMin, 0, 'nothing pending');
  let bad = false; try { TK.decideOt(P, { id: rec.id, approve: true, minutes: 200 }); } catch (x) { bad = true; } ok(bad, 'cannot approve more than worked');
  // grace period, holidays, rest day, leave
  P.settings.shift = { start: '09:00', end: '18:00', breakMin: 60, graceMin: 10, otMin: 30, restDays: [0] };
  r = TK.dtrSummary(P, mo.id, '2026-11-02', '2026-11-02'); eq(r.totals.lateMin, 0, 'early arrival, no late'); r = TK.dtrSummary(P, mo.id, '2026-11-03', '2026-11-03'); eq(r.totals.lateMin, 20, 'late counted from the start of the shift once past the grace period');
  P.holidays = [{ id: 'h1', date: '2026-11-30', name: 'Bonifacio Day', type: 'regular' }, { id: 'h2', date: '2026-12-08', name: 'Special', type: 'special' }];
  day(da, '2026-11-30', '09:00', '18:00'); day(da, '2026-12-01', '09:00', '18:00'); day(da, '2026-12-08', '09:00', '18:00'); day(da, '2026-12-06', '09:00', '18:00');
  PR.saveLeave(P, { emp: da.id, date: '2026-12-02', days: 1, type: 'vacation' }); PR.saveLeave(P, { emp: da.id, date: '2026-12-03', days: 1, type: 'unpaid' });
  r = TK.dtrSummary(P, da.id, '2026-11-30', '2026-12-08', '2026-12-08');
  eq(r.totals.regHolWorked, 1, 'regular holiday worked'); eq(r.totals.specHolWorked, 1, 'special holiday worked'); eq(r.totals.paidLeave, 1, 'paid leave'); eq(r.totals.unpaidLeave, 1, 'unpaid leave');
  eq(r.totals.restDaysWorked, 1, 'rest day worked (Sunday 6 Dec)'); eq(r.inputs.holidayPay, Math.round(100000 * 0.3), 'daily-paid rest day premium is 30%'); eq(r.inputs.daysWorked, 4 + 1 + 0, 'daily: days worked = present (4) + paid leave (1)');
  eq(r.totals.absent, 3, 'Dec 4, 5 and 7 are absent'); eq(r.inputs.daysAbsent, 0, 'daily-paid staff have no days-absent box');
  // incomplete record and future days
  day(mo, '2026-12-14', '09:00', ''); r = TK.dtrSummary(P, mo.id, '2026-12-14', '2026-12-16', '2026-12-15'); eq(r.totals.incomplete.length, 1, 'missing time out is flagged'); eq(r.totals.future, 1, 'days after today are left alone'); eq(r.totals.absent, 1, 'Dec 15 absent, Dec 16 not judged yet');
  // clocking uses the server clock in the company time zone
  const emp = mo; const at = Date.UTC(2026, 11, 20, 0, 30); // 08:30 in Manila on 20 Dec (Sunday, a rest day)
  const ci = TK.clockIn(P, emp, at, 'x'); eq(ci.in, '08:30', 'time in uses Manila time'); eq(ci.date, '2026-12-20', 'date in company time zone'); eq(ci.inSrc, 'self', 'marked self-recorded');
  bad = false; try { TK.clockIn(P, emp, at + 60000); } catch (x) { bad = true; } ok(bad, 'cannot time in twice');
  const co = TK.clockOut(P, emp, Date.UTC(2026, 11, 20, 11, 0)); eq(co.out, '19:00', 'time out'); eq(co.otReq, 90, 'rest day: 10h30m span less the 60 min break = 9h30m, 90 min beyond 8 hours');
}

{ // employee import
  const P = PR.newPayroll(); const r = PR.importEmployees(P, [['Name', 'Employee no', 'Pay type', 'Rate', 'Hire date', 'Pag-IBIG no'], ['Ana', 'E-1', 'monthly', '28,000', '2026-01-05', '1234'], ['Mark', '', 'daily', '650', '2026-03-02', ''], ['Ana', '', 'monthly', '1', '', '']]);
  eq(r.added, 2, 'two employees imported'); eq(r.skipped.length, 1, 'duplicate name skipped'); eq(P.employees[0].monthly, 2800000, 'monthly rate in cents'); eq(P.employees[1].daily, 65000, 'daily rate in cents'); eq(P.employees[0].hdmfNo, '1234', 'government number kept'); ok(/^E-/.test(P.employees[1].no), 'missing number is generated');
  const e = PR.importEmployees(P, [['Name', 'Rate', 'Hire date'], ['Bad', 'abc', ''], ['', '5', ''], ['X', '5', '13/45/2026']]); eq(e.errors.length, 3, 'three bad rows reported'); eq(e.added, 0, 'bad rows add nothing');
  let thrown = false; try { PR.importEmployees(P, [['Name'], ['a']]); } catch (x) { thrown = /Rate/.test(x.message); } ok(thrown, 'missing column refused');
}
{ const P2 = PR.newPayroll(), e = PR.saveEmployee(P2, { name: 'Contact Test', rateType: 'monthly', monthly: 2000000 });
  ok(!e.contact, 'a new employee has no contact details until they are saved');
  PR.saveMyInfo(P2, e.id, { mobile: ' 0917 1 ', email: 'a@b.ph', birthdate: '1995-05-05', address: 'x', emName: 'Mom' });
  eq(e.contact.mobile, '0917 1', 'contact is trimmed'); eq(e.contact.emName, 'Mom', 'emergency contact saved');
  PR.saveEmployee(P2, { id: e.id, name: 'Contact Test', rateType: 'monthly', monthly: 2100000 }); eq(e.contact.mobile, '0917 1', 'HR editing pay does not wipe the contact details');
  assert.throws(() => PR.saveMyInfo(P2, e.id, { email: 'nope' }), /valid email/); n++;
  assert.throws(() => PR.saveMyInfo(P2, e.id, { birthdate: '2999-01-01' }), /future/); n++;
  assert.throws(() => PR.saveMyInfo(P2, e.id, { birthdate: '1999-02-30' }), /valid birth date/); n++;
  assert.throws(() => PR.saveMyInfo(P2, 'zz', {}), /not found/); n++; }
{ const P3 = PR.newPayroll(); const e = PR.saveEmployee(P3, { name: 'Lia', rateType: 'monthly', monthly: 3000000, type: 'contractor', leaveCredits: { vacation: 5, sick: 2, service: 0, other: 0 } }); n++;
  assert.strictEqual(e.type, 'contractor'); assert.strictEqual(e.leaveDays, 7); assert.strictEqual(PR.empType({}), 'fulltime'); n += 3;
  assert.throws(() => PR.saveEmployee(P3, { name: 'Z', rateType: 'monthly', monthly: 100, type: 'x' }), /employment type/); n++;
  const b = PR.leaveBalances(P3, 2026)[0]; assert.strictEqual(b.byType.find(x => x.type === 'sick').left, 2); n++;
  PR.saveLeave(P3, { emp: e.id, date: '2026-03-02', days: 2, type: 'sick' }); n++;
  assert.throws(() => PR.saveLeave(P3, { emp: e.id, date: '2026-03-09', days: 1, type: 'sick' }), /sick leave left/); n++;
  PR.saveLeave(P3, { emp: e.id, date: '2026-03-10', days: 1, type: 'vacation' }); n++;
  assert.throws(() => PR.deleteEmployee(P3, e.id), /Inactive/); n++;
  P3.leaves = []; PR.deleteEmployee(P3, e.id); assert.strictEqual(P3.employees.length, 0); n += 2; }
// ---- Custom twice-a-month schedule ----
{ const st = { cutA: 10, cutB: 25, payA: 15, payB: 30 };
  assert.deepStrictEqual(PR.customPeriod(st, '2026-03', 1), { from: '2026-02-26', to: '2026-03-10', idx: 1 }); n++;
  assert.deepStrictEqual(PR.customPeriod(st, '2026-03', 2), { from: '2026-03-11', to: '2026-03-25', idx: 2 }); n++;
  assert.deepStrictEqual(PR.customPeriod(st, '2026-01', 1), { from: '2025-12-26', to: '2026-01-10', idx: 1 }); n++;
  assert.strictEqual(PR.customPayDate(st, '2026-03', 1), '2026-03-15'); assert.strictEqual(PR.customPayDate(st, '2026-02', 2), '2026-02-28'); n += 2;
  assert.strictEqual(PR.customPayDate({ cutA: 10, cutB: 25, payA: 5, payB: 5 }, '2026-12', 2), '2027-01-05'); n++;
  const def = { cutA: 15, cutB: 31 }; assert.deepStrictEqual(PR.customPeriod(def, '2026-02', 1), { from: '2026-02-01', to: '2026-02-15', idx: 1 }); assert.deepStrictEqual(PR.customPeriod(def, '2026-02', 2), { from: '2026-02-16', to: '2026-02-28', idx: 2 }); n += 2;
  for (const d of ['2026-02-26', '2026-03-01', '2026-03-10', '2026-03-11', '2026-03-25', '2026-03-26', '2026-12-31']) { const c = PR.customContaining(st, d); assert(c && d >= c.from && d <= c.to, d); } n += 7;
  const P4 = PR.newPayroll(); PR.saveSettings(P4, { factor: 261, schedule: 'custom', govTiming: 'split', cutA: 10, cutB: 25, payA: 15, payB: 30 }); assert.strictEqual(P4.settings.cutB, 25); n++;
  assert.throws(() => PR.saveSettings(P4, { factor: 261, schedule: 'custom', govTiming: 'split', cutA: 25, cutB: 10, payA: 1, payB: 2 }), /before the second/); assert.throws(() => PR.saveSettings(P4, { factor: 261, schedule: 'custom', govTiming: 'split', cutA: 0, cutB: 10, payA: 1, payB: 2 }), /1 to 31/); n += 2;
  const e0 = { rateType: 'monthly', monthly: 3000000, daily: 0, status: 'active' }, a = PR.computeSlip(e0, {}, { settings: Object.assign({}, P4.settings), periodIdx: 1 }), b = PR.computeSlip(e0, {}, { settings: { schedule: 'semi' }, periodIdx: 1 }); assert.strictEqual(a.gross, b.gross); n++; }
console.log('payroll: all', n, 'checks passed');
