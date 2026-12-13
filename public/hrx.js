/* ===== HR extras (v3.11): people file, history, reminders, separation and final pay, certificate of employment,
   checklists, policies and sign-offs, HR figures, and payroll outputs (bank file, remittance lists, 1601-C and alphalist data).
   Pure functions over the payroll data P (the same object payroll.js and timekeeping.js work on). No dependencies. ===== */
'use strict';
const HXP = (typeof require === 'function' && typeof module !== 'undefined') ? require('./payroll.js') : { annualize, computeThirteenth, ytdBasic, dailyRate, leaveBalances, PAY_DEFAULTS, THIRTEENTH_EXEMPT, EMP_TYPES, LEAVE_BENEFITS, benefitPolicy, LOAN_KINDS };
const HXT = (typeof require === 'function' && typeof module !== 'undefined') ? require('./timekeeping.js') : { dtrSummary, shiftFor, addDay, dowOf, hm };
const HXC = (typeof require === 'function' && typeof module !== 'undefined') ? require('./core.js') : globalThis;
const hxIso = d => d.toISOString().slice(0, 10);
const hxAdd = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return hxIso(d); };
const hxDays = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
const hxMonthsAdd = (iso, n) => { const [y, m, d] = iso.split('-').map(Number), t = new Date(Date.UTC(y, m - 1 + n, 1)), last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(d, last)); return hxIso(t); };
const hxPr = x => Math.round(x);
const hxTxt = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

/* ---- People file ---- */
const SEP_KINDS = { resignation: 'Resignation', termination: 'Termination', endofcontract: 'End of contract', retirement: 'Retirement', awol: 'Abandonment (AWOL)', other: 'Other' };
const CHECK_DEFAULTS = {
  onboarding: ['Signed employment contract', 'Government ID copies and TIN, SSS, PhilHealth and Pag-IBIG numbers', 'Pre-employment requirements (NBI, medical, 2x2 photos)', 'Company ID and e-mail issued', 'Employee handbook and policies given', 'Login created and linked to the employee record', 'Orientation done'],
  offboarding: ['Resignation letter or notice on file', 'Company ID and keys returned', 'Laptop, tools and uniforms returned', 'Cash advances and loans settled', 'Exit interview done', 'Login switched off', 'Final pay computed and released', 'Certificate of employment issued'],
};
const checkList = (P, kind) => { const c = ((P.settings || {}).checklists || {})[kind]; return Array.isArray(c) && c.length ? c : CHECK_DEFAULTS[kind] || []; };
function saveChecklists(P, a) {
  const out = {}; ['onboarding', 'offboarding'].forEach(k => { const l = (Array.isArray(a[k]) ? a[k] : String(a[k] || '').split('\n')).map(x => hxTxt(x, 120)).filter(Boolean); if (l.length > 40) throw new Error('Keep each checklist to 40 items or fewer.'); out[k] = l.length ? l : CHECK_DEFAULTS[k]; });
  P.settings.checklists = out; return out;
}
function toggleCheck(P, empId, kind, label, done, by, today) {
  const e = P.employees.find(x => x.id === empId); if (!e) throw new Error('Employee not found.'); if (!['onboarding', 'offboarding'].includes(kind)) throw new Error('Choose onboarding or offboarding.');
  if (!checkList(P, kind).includes(label)) throw new Error('That checklist item no longer exists.');
  e.checks = e.checks || {}; e.checks[kind] = e.checks[kind] || {};
  if (done) e.checks[kind][label] = { at: today, by: by || '' }; else delete e.checks[kind][label];
  return e;
}
const checkProgress = (P, e, kind) => { const l = checkList(P, kind), d = (e.checks && e.checks[kind]) || {}; return { done: l.filter(x => d[x]).length, total: l.length }; };

const SNAP_LABELS = { position: 'Position', type: 'Employment type', status: 'Status', rate: 'Pay rate', allowance: 'Allowance', dept: 'Department', branch: 'Branch', managerId: 'Reports to', regDate: 'Regularization date', contractEnd: 'Contract end', shiftId: 'Shift' };
function hxSnap(e) { return { position: e.position || '', type: e.type || 'fulltime', status: e.status || 'active', rate: e.rateType === 'daily' ? 'D' + (e.daily || 0) : 'M' + (e.monthly || 0), allowance: e.allowance || 0, dept: e.dept || '', branch: e.branch || '', managerId: e.managerId || '', regDate: e.regDate || '', contractEnd: e.contractEnd || '', shiftId: e.shiftId || '' }; }
/* Take a snapshot before saving, then pass it to logChanges afterwards: every change to pay, position, department, boss, type, status or dates is kept on the employee's file. */
function logChanges(P, e, before, by, today) {
  const now = hxSnap(e); e.history = Array.isArray(e.history) ? e.history : [];
  Object.keys(SNAP_LABELS).forEach(k => { if (String(before[k]) !== String(now[k])) e.history.push({ date: today, by: by || '', field: k, from: before[k], to: now[k] }); });
  if (e.history.length > 300) e.history = e.history.slice(-300);
  return e;
}
const isoOk = v => !v || (HXC.validDate && HXC.validDate(v));
/* The fields that make up the rest of the people file (the pay and identity fields stay in saveEmployee). */
function saveProfile(P, id, a) {
  const e = P.employees.find(x => x.id === id); if (!e) throw new Error('Employee not found.');
  const rec = { dept: hxTxt(a.dept, 60), branch: hxTxt(a.branch, 60), regDate: hxTxt(a.regDate, 10), contractEnd: hxTxt(a.contractEnd, 10), bankName: hxTxt(a.bankName, 40), bankAcct: hxTxt(a.bankAcct, 30).replace(/[^0-9A-Za-z -]/g, '') };
  if (!isoOk(rec.regDate) || !isoOk(rec.contractEnd)) throw new Error('Enter valid dates.');
  if (rec.regDate && e.hired && rec.regDate < e.hired) throw new Error('The regularization date cannot be before the date hired.');
  if (rec.contractEnd && e.hired && rec.contractEnd < e.hired) throw new Error('The contract cannot end before the date hired.');
  const mid = hxTxt(a.managerId, 20); if (mid) { if (mid === e.id) throw new Error('A person cannot report to themselves.'); const m = P.employees.find(x => x.id === mid); if (!m) throw new Error('Choose the person this employee reports to from the list.');
    let c = m, guard = 0; while (c && guard++ < 50) { if (c.managerId === e.id) throw new Error('That would make a loop: ' + m.name + ' already reports to ' + e.name + '.'); c = P.employees.find(x => x.id === c.managerId); } }
  rec.managerId = mid;
  if (a.shiftId !== undefined) { const sid = hxTxt(a.shiftId, 20); if (sid && !((P.settings || {}).shifts || []).some(x => x.id === sid)) throw new Error('Choose a shift from the list.'); rec.shiftId = sid; }
  if (a.nd !== undefined) rec.nd = a.nd !== false;
  Object.keys(rec).forEach(k => { if (rec[k] === '' || rec[k] === undefined) delete e[k]; else e[k] = rec[k]; });
  if (rec.nd === undefined) { /* keep */ }
  return e;
}
const tenure = (e, today) => { if (!e.hired) return null; const a = e.hired, b = (e.sep && e.sep.date && e.sep.date < today) ? e.sep.date : today; let m = (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7)); if (b.slice(8) < a.slice(8)) m--; m = Math.max(0, m); return { months: m, text: m >= 12 ? Math.floor(m / 12) + ' yr' + (m % 12 ? ' ' + (m % 12) + ' mo' : '') : m + ' mo' }; };
const reportsTo = (P, e) => P.employees.find(x => x.id === e.managerId) || null;

/* ---- Reminders: what is coming up in the next `ahead` days (and what was missed in the last 30) ---- */
function reminders(P, today, ahead) {
  ahead = ahead || 30; const out = [], to = hxAdd(today, ahead), from = hxAdd(today, -30), y = +today.slice(0, 4);
  const add = (date, kind, e, text, extra) => out.push(Object.assign({ date, kind, empId: e.id, name: e.name, text, days: hxDays(today, date) }, extra || {}));
  P.employees.filter(e => e.status === 'active').forEach(e => {
    if ((e.type === 'probationary') && e.hired && !e.regDate) { const d = hxMonthsAdd(e.hired, 6); if (d >= from && d <= to) add(d, 'probation', e, 'Probation reaches 6 months. Regularize or end employment.'); }
    if (e.contractEnd && e.contractEnd >= from && e.contractEnd <= to) add(e.contractEnd, 'contract', e, 'Contract ends. Renew, convert or end it.');
    if (e.sep && e.sep.date && !e.sep.done && e.sep.date >= from && e.sep.date <= to) add(e.sep.date, 'separation', e, 'Last day of work (' + (SEP_KINDS[e.sep.kind] || 'Separation') + ').');
    const bd = e.contact && e.contact.birthdate; if (bd && /^\d{4}-\d{2}-\d{2}$/.test(bd)) { [y, y + 1].forEach(yy => { const d = yy + bd.slice(4); if (d >= today && d <= to) add(d, 'birthday', e, 'Birthday', { age: yy - +bd.slice(0, 4) }); }); }
    if (e.hired) [y, y + 1].forEach(yy => { const d = yy + e.hired.slice(4), n = yy - +e.hired.slice(0, 4); if (n >= 1 && d >= today && d <= to) add(d, 'anniversary', e, n + (n === 1 ? ' year' : ' years') + ' with the company', { years: n }); });
  });
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

/* ---- Separation, final pay, certificate of employment ---- */
function startSeparation(P, id, a, by, today) {
  const e = P.employees.find(x => x.id === id); if (!e) throw new Error('Employee not found.'); if (e.sep && e.sep.done) throw new Error(e.name + ' has already separated.');
  const date = hxTxt(a.date, 10); if (!HXC.validDate(date)) throw new Error('Enter the last day of work.'); if (e.hired && date < e.hired) throw new Error('The last day cannot be before the date hired.');
  const kind = SEP_KINDS[a.kind] ? a.kind : null; if (!kind) throw new Error('Choose the reason for separation.');
  e.sep = Object.assign(e.sep || {}, { date, kind, reason: hxTxt(a.reason, 300), noticeDate: hxTxt(a.noticeDate, 10), at: (e.sep && e.sep.at) || today, by: (e.sep && e.sep.by) || by || '', done: false });
  if (e.sep.noticeDate && !HXC.validDate(e.sep.noticeDate)) throw new Error('Enter a valid notice date.');
  return e;
}
function cancelSeparation(P, id) { const e = P.employees.find(x => x.id === id); if (!e || !e.sep) throw new Error('There is no separation to cancel.'); if (e.sep.done) throw new Error('Separation is already completed. Set the person Active again from the employee form if they were rehired.'); delete e.sep; return e; }
/* Close the file: the person becomes Inactive (no more pay runs or time in), and the history keeps the date. */
function finishSeparation(P, id, by, today) {
  const e = P.employees.find(x => x.id === id); if (!e || !e.sep) throw new Error('Record the separation first.');
  const before = hxSnap(e); e.status = 'inactive'; e.sep.done = true; e.sep.doneAt = today; e.sep.doneBy = by || ''; logChanges(P, e, before, by, today); return e;
}
function workDaysIn(P, e, from, to) { const sh = HXT.shiftFor(P, e); let n = 0; for (let d = from; d <= to; d = hxAdd(d, 1)) if (!sh.restDays.includes(HXT.dowOf(d))) n++; return n; }
/* Worksheet: what the person is still owed, and what is to be taken back. Amounts in centavos. Tax is not worked out here: settle it through the year-end adjustment. */
function finalPay(P, id, today, opt) {
  opt = opt || {}; const e = P.employees.find(x => x.id === id); if (!e) throw new Error('Employee not found.');
  const last = hxTxt(opt.last || (e.sep && e.sep.date) || today, 10); if (!HXC.validDate(last)) throw new Error('Enter the last day of work.');
  const st = Object.assign({}, HXP.PAY_DEFAULTS, P.settings), year = last.slice(0, 4), daily = HXP.dailyRate(e, st), hourly = daily / st.hoursPerDay;
  const paidTo = P.runs.filter(r => r.status === 'posted' && r.type === 'regular' && r.slips.some(s => s.empId === id)).reduce((m, r) => (r.to > m ? r.to : m), '');
  const from = paidTo ? hxAdd(paidTo, 1) : (e.hired || hxAdd(last, -30)), lines = [], note = [];
  let salary = 0;
  if (from <= last) {
    const sum = HXT.dtrSummary(P, id, from, last, last), t = sum.totals, i = sum.inputs, isDaily = e.rateType === 'daily';
    const days = isDaily ? i.daysWorked + i.regHolUnworked : workDaysIn(P, e, from, last) - i.daysAbsent;
    salary = hxPr(daily * Math.max(0, days));
    lines.push({ k: 'salary', label: 'Salary from ' + from + ' to ' + last + ' (' + Math.max(0, Math.round(days * 100) / 100) + ' days)', amount: salary, taxable: true });
    const late = hxPr(daily / (st.hoursPerDay * 60) * i.lateMin); if (late) lines.push({ k: 'late', label: 'Less: late and undertime (' + i.lateMin + ' min)', amount: -late, taxable: true });
    const ot = hxPr(hourly * st.otMultiplier * i.otHours); if (ot) lines.push({ k: 'ot', label: 'Approved overtime (' + i.otHours + ' h)', amount: ot, taxable: true });
    const ndp = Number(((P.settings || {}).nd || {}).pct), nd = hxPr(hourly * (Number.isFinite(ndp) ? ndp : 10) / 100 * (i.ndHours || 0)); if (nd) lines.push({ k: 'nd', label: 'Night differential (' + i.ndHours + ' h)', amount: nd, taxable: true });
    if (t.incomplete.length || t.pendingOt.length) note.push('Some days in this period have no time out or overtime still waiting for approval. Clear them on Time records first.');
  } else note.push('Pay is already complete up to ' + paidTo + '.');
  const basic13 = HXP.ytdBasic(P, id, year) + Math.max(0, salary), paid13 = P.runs.filter(r => r.status === 'posted' && r.type === '13th' && r.to.slice(0, 4) === year).reduce((n, r) => { const s = r.slips.find(x => x.empId === id); return n + (s ? s.amount || 0 : 0); }, 0);
  const from13 = e.hired && e.hired.slice(0, 4) === year && e.hired > year + '-01-01';
  const th = hxPr(basic13 / 12) - paid13; if (th > 0) lines.push({ k: '13th', label: 'Pro-rated 13th month pay (basic pay earned this year ' + (basic13 / 100).toFixed(2) + ' / 12' + (paid13 ? ', less ' + (paid13 / 100).toFixed(2) + ' already paid' : '') + ')', amount: th, taxable: false, exemptCap: HXP.THIRTEENTH_EXEMPT });
  const bal = HXP.leaveBalances(P, year).find(r => r.emp.id === id), conv = opt.convertLeave === false ? 0 : Math.max(0, bal ? bal.left : 0);
  if (conv > 0) lines.push({ k: 'leave', label: 'Unused leave credits converted to cash (' + conv + ' days)', amount: hxPr(daily * conv), taxable: false });
  (P.loans || []).filter(l => l.empId === id && l.status === 'active' && l.balance > 0).forEach(l => lines.push({ k: 'loan', label: 'Less: ' + (l.label || (HXP.LOAN_KINDS || {})[l.kind] || 'Loan') + ' balance', amount: -l.balance, loanId: l.id }));
  (Array.isArray(opt.extra) ? opt.extra : []).slice(0, 20).forEach(x => { const amt = Math.round(Number(x.amount)); if (hxTxt(x.label, 80) && Number.isFinite(amt) && amt !== 0) lines.push({ k: 'extra', label: hxTxt(x.label, 80), amount: amt }); });
  const total = lines.reduce((n, l) => n + l.amount, 0);
  note.push('Withholding tax and the last month\'s SSS, PhilHealth and Pag-IBIG are not deducted in this worksheet. Add them as extra lines if they apply, and settle the tax through the year-end adjustment.');
  return { empId: id, name: e.name, no: e.no, last, from, daily, lines, total, note, convertLeave: conv > 0 };
}
function saveFinalPay(P, id, fp, by, today) { const e = P.employees.find(x => x.id === id); if (!e || !e.sep) throw new Error('Record the separation first.'); e.sep.final = { at: today, by: by || '', last: fp.last, total: fp.total, lines: fp.lines.map(l => ({ label: l.label, amount: l.amount })) }; return e; }
function saveClearance(P, id, label, done, by, today) { return toggleCheck(P, id, 'offboarding', label, done, by, today); }
/* Certificate of employment: facts only, taken from the file. */
function coeData(P, id, today, opt) {
  opt = opt || {}; const e = P.employees.find(x => x.id === id); if (!e) throw new Error('Employee not found.');
  const end = e.sep && e.sep.date ? e.sep.date : '', gone = e.status === 'inactive' || (end && end < today);
  return { name: e.name, no: e.no, position: e.position || '', dept: e.dept || '', hired: e.hired || '', end: gone ? end : '', present: !gone, type: (HXP.EMP_TYPES || {})[e.type || 'fulltime'] || 'Full-time', purpose: hxTxt(opt.purpose, 120), includePay: !!opt.includePay, monthly: e.rateType === 'daily' ? hxPr(e.daily * (P.settings.factor || 261) / 12) : e.monthly, allowance: e.allowance || 0, issuedOn: today };
}
function logCoe(P, id, by, today, purpose) { const e = P.employees.find(x => x.id === id); if (!e) throw new Error('Employee not found.'); e.coes = (e.coes || []).concat({ at: today, by: by || '', purpose: hxTxt(purpose, 120) }).slice(-20); return e; }

/* ---- Leave policy (company wide) ---- */
function saveLeavePolicy(P, a) {
  const cm = Number(a.carryMax); if (!(cm >= 0 && cm <= 30) || Math.abs(cm * 2 - Math.round(cm * 2)) > 1e-9) throw new Error('Carry-over must be 0 to 30 days, in halves.');
  P.settings.carryMax = cm; const bl = {};
  Object.keys(HXP.LEAVE_BENEFITS || {}).forEach(k => { const x = (a.benefit || {})[k] || {}, d = Number(x.days); if (!(d >= 0 && d <= 120) || Math.abs(d * 2 - Math.round(d * 2)) > 1e-9) throw new Error('Allowed days for ' + k + ' must be 0 to 120, in halves.'); bl[k] = { days: d, paid: !!x.paid }; });
  P.settings.benefitLeave = bl; return P.settings;
}

/* ---- Policies and sign-offs ---- */
function savePolicy(P, a, by, today) {
  P.policies = P.policies || []; P.seq.policy = P.seq.policy || 0;
  const title = hxTxt(a.title, 120), body = String(a.body || '').trim().slice(0, 20000); if (!title) throw new Error('Enter the policy title.'); if (!body) throw new Error('Enter the policy text.');
  if (a.id) { const p = P.policies.find(x => x.id === a.id); if (!p) throw new Error('Policy not found.'); const changed = p.body !== body || p.title !== title; Object.assign(p, { title, body }); if (changed || a.newVersion) { p.v = (p.v || 1) + 1; p.date = today; } return p; }
  P.seq.policy++; const p = { id: 'pol' + P.seq.policy, title, body, v: 1, date: today, by: by || '' }; P.policies.push(p); return p;
}
function deletePolicy(P, id) { const i = (P.policies || []).findIndex(x => x.id === id); if (i < 0) throw new Error('Policy not found.'); const [p] = P.policies.splice(i, 1); (P.employees || []).forEach(e => { if (e.acks) delete e.acks[id]; }); return p; }
function ackPolicy(P, e, id, today) { const p = (P.policies || []).find(x => x.id === id); if (!p) throw new Error('Policy not found.'); e.acks = e.acks || {}; e.acks[id] = { v: p.v || 1, at: today }; return p; }
const policyStatus = (P, e) => (P.policies || []).map(p => { const a = e.acks && e.acks[p.id]; return { id: p.id, title: p.title, v: p.v || 1, date: p.date, signed: !!(a && a.v === (p.v || 1)), at: a ? a.at : '', old: !!(a && a.v !== (p.v || 1)) }; });
const policyReport = P => (P.policies || []).map(p => { const act = P.employees.filter(e => e.status === 'active'), signed = act.filter(e => e.acks && e.acks[p.id] && e.acks[p.id].v === (p.v || 1)); return { policy: p, signed: signed.length, total: act.length, missing: act.filter(e => !signed.includes(e)) }; });

/* ---- HR figures ---- */
function fileGaps(P) {
  const checks = [['tin', 'TIN', e => e.tin], ['sss', 'SSS no.', e => e.sssNo], ['phic', 'PhilHealth no.', e => e.phicNo], ['hdmf', 'Pag-IBIG no.', e => e.hdmfNo], ['bank', 'Bank account', e => e.bankAcct], ['birth', 'Birth date', e => e.contact && e.contact.birthdate], ['emer', 'Emergency contact', e => e.contact && e.contact.emName], ['hired', 'Date hired', e => e.hired], ['dept', 'Department', e => e.dept]];
  const act = P.employees.filter(e => e.status === 'active'), rows = act.map(e => ({ emp: e, missing: checks.filter(c => !c[2](e)).map(c => c[1]) })).filter(r => r.missing.length);
  return { rows, complete: act.length - rows.length, total: act.length, byField: checks.map(c => [c[1], act.filter(e => !c[2](e)).length]) };
}
function hrStats(P, today) {
  const act = P.employees.filter(e => e.status === 'active'), by = (list, f) => { const m = new Map(); list.forEach(e => { const k = f(e) || 'None'; m.set(k, (m.get(k) || 0) + 1); }); return [...m].sort((a, b) => b[1] - a[1]); };
  const months = []; for (let i = 11; i >= 0; i--) months.push(hxMonthsAdd(today.slice(0, 7) + '-01', -i).slice(0, 7));
  const hires = months.map(m => P.employees.filter(e => e.hired && e.hired.slice(0, 7) === m).length), exits = months.map(m => P.employees.filter(e => e.sep && e.sep.date && e.sep.date.slice(0, 7) === m).length);
  const sepYear = P.employees.filter(e => e.sep && e.sep.date && e.sep.date > hxAdd(today, -365) && e.sep.date <= today).length, avgHead = Math.max(1, (act.length + (act.length + sepYear - hires.reduce((a, b) => a + b, 0))) / 2);
  const ten = act.map(e => tenure(e, today)).filter(Boolean), avgMonths = ten.length ? Math.round(ten.reduce((n, t) => n + t.months, 0) / ten.length) : 0;
  const costBy = new Map(), projBy = new Map(); const since = hxAdd(today, -365);
  P.runs.filter(r => r.status === 'posted' && r.payDate > since).forEach(r => r.slips.forEach(s => { const e = P.employees.find(x => x.id === s.empId) || {}, d = e.dept || 'None', c = (s.gross || s.amount || 0) + (s.erTotal || 0); costBy.set(d, (costBy.get(d) || 0) + c); if (r.project) projBy.set(r.project, (projBy.get(r.project) || 0) + c); }));
  const absence = months.slice(-6).map(m => { const from = m + '-01', to = hxAdd(hxMonthsAdd(from, 1), -1), end = to > today ? today : to; let ab = 0, late = 0; act.forEach(e => { if (e.hired && e.hired > end) return; const s = HXT.dtrSummary(P, e.id, from, end, today).totals; ab += s.absent; late += s.lateMin; }); return { month: m, absent: ab, lateMin: late }; });
  return { headcount: act.length, inactive: P.employees.length - act.length, byDept: by(act, e => e.dept), byType: by(act, e => (HXP.EMP_TYPES || {})[e.type || 'fulltime']), byBranch: by(act, e => e.branch), months, hires, exits, turnover: Math.round(sepYear / avgHead * 1000) / 10, avgTenureMonths: avgMonths, costByDept: [...costBy].sort((a, b) => b[1] - a[1]), costByProject: [...projBy].sort((a, b) => b[1] - a[1]), absence, gaps: fileGaps(P) };
}
/* Who is on leave on each day of a month (approved leave only): { 'YYYY-MM-DD': [{emp, type, days}] } */
function leaveCalendar(P, ym) {
  const from = ym + '-01', to = hxAdd(hxMonthsAdd(from, 1), -1), out = {};
  P.employees.filter(e => e.status === 'active').forEach(e => { const sh = HXT.shiftFor(P, e); (P.leaves || []).filter(l => l.emp === e.id && l.date <= to).forEach(l => {
    const ben = (HXP.LEAVE_BENEFITS || {})[l.type] ? HXP.benefitPolicy(P, l.type) : null, cal = !!(ben && ben.cal); let cur = l.date, left = l.days, guard = 0;
    while (left > 1e-9 && guard++ < 400 && cur <= to) { const off = sh.restDays.includes(HXT.dowOf(cur)) || !!(P.holidays || []).find(h => h.date === cur); if (!off) { if (cur >= from) (out[cur] = out[cur] || []).push({ empId: e.id, name: e.name, type: l.type, days: Math.min(1, left) }); } if (cal || !off) left -= Math.min(1, left); cur = hxAdd(cur, 1); } }); });
  return out;
}

/* ---- Payroll outputs ---- */
/* One line per person for a posted run: the bank pays net pay to the account. People without an account are listed so they can be fixed. */
function bankFile(P, runId) {
  const r = P.runs.find(x => x.id === runId); if (!r || r.status !== 'posted') throw new Error('Choose a posted pay run.');
  const rows = [], missing = [];
  r.slips.forEach(s => { const e = P.employees.find(x => x.id === s.empId) || {}, net = s.net !== undefined ? s.net : s.amount || 0; if (net <= 0) return; if (!e.bankAcct) { missing.push(s.name || e.name); return; } rows.push({ acct: e.bankAcct, bank: e.bankName || '', name: s.name || e.name, no: s.no || e.no || '', net, ref: r.label || ('Payroll ' + r.from + ' to ' + r.to) }); });
  return { run: r, rows, missing, total: rows.reduce((n, x) => n + x.net, 0) };
}
/* SSS, PhilHealth and Pag-IBIG: one line per person for the pay dates in the month (add up the two semi-monthly runs). */
function remitList(P, agency, ym) {
  const from = ym + '-01', to = ym + '-31', by = new Map();
  P.runs.filter(r => r.status === 'posted' && r.type === 'regular' && r.payDate >= from && r.payDate <= to).forEach(r => r.slips.forEach(s => { const e = P.employees.find(x => x.id === s.empId) || {}, x = by.get(s.empId) || { name: e.name || s.name, no: e.no || s.no || '', idNo: agency === 'sss' ? e.sssNo : agency === 'phic' ? e.phicNo : e.hdmfNo, tin: e.tin || '', ee: 0, er: 0, ec: 0, base: 0 }; const k = agency; x.ee += s[k + 'EE'] || 0; x.er += s[k + 'ER'] || 0; if (agency === 'sss') x.ec += s.sssEC || 0; x.base += s.basicNet || 0; by.set(s.empId, x); }));
  const rows = [...by.values()].filter(x => x.ee || x.er || x.ec).sort((a, b) => a.name.localeCompare(b.name));
  return { agency, ym, rows, totals: { ee: rows.reduce((n, x) => n + x.ee, 0), er: rows.reduce((n, x) => n + x.er, 0), ec: rows.reduce((n, x) => n + x.ec, 0) } };
}
/* BIR 1601-C working figures for one month, from runs paid in that month (13th month pay is shown separately). */
function form1601c(P, ym) {
  const t = { employees: new Set(), gross: 0, deminimis: 0, gov: 0, mwe: 0, thirteenthExempt: 0, thirteenthExcess: 0, taxable: 0, wht: 0 };
  P.runs.filter(r => r.status === 'posted' && r.payDate.slice(0, 7) === ym).forEach(r => r.slips.forEach(s => {
    t.employees.add(s.empId);
    if (r.type === '13th') { t.thirteenthExempt += s.exempt || 0; t.thirteenthExcess += s.excess || 0; t.taxable += s.excess || 0; return; }
    const e = P.employees.find(x => x.id === s.empId) || {}; t.gross += s.gross || 0; t.deminimis += (s.deminimis || 0) + (s.otherNon || 0); t.gov += (s.sssEE || 0) + (s.phicEE || 0) + (s.hdmfEE || 0); if (e.mwe) t.mwe += s.gross || 0; t.taxable += s.taxable || 0; t.wht += s.wht || 0;
  }));
  const due = ym.slice(0, 4) + '-' + String(+ym.slice(5, 7) % 12 + 1).padStart(2, '0') + '-10', dueDate = +ym.slice(5, 7) === 12 ? (+ym.slice(0, 4) + 1) + '-01-10' : due;
  return { ym, employees: t.employees.size, gross: t.gross, deminimis: t.deminimis, gov: t.gov, mwe: t.mwe, thirteenthExempt: t.thirteenthExempt, thirteenthExcess: t.thirteenthExcess, taxable: t.taxable, wht: t.wht, due: dueDate };
}
if (typeof module !== 'undefined') module.exports = { SEP_KINDS, CHECK_DEFAULTS, checkList, saveChecklists, toggleCheck, checkProgress, SNAP_LABELS, hxSnap, logChanges, saveProfile, tenure, reportsTo, reminders, startSeparation, cancelSeparation, finishSeparation, finalPay, saveFinalPay, saveClearance, coeData, logCoe, saveLeavePolicy, savePolicy, deletePolicy, ackPolicy, policyStatus, policyReport, fileGaps, hrStats, leaveCalendar, bankFile, remitList, form1601c };
