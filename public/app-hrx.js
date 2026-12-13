/* ===== HR extras screens (v3.11): People file, HR overview, Leave calendar, Policies, HR settings, payroll downloads, printouts ===== */
ui.hx = { emp: '', q: '', prof: null, sep: null, fp: { convert: true, extra: [] }, coe: { purpose: '', pay: false }, pol: null, cal: today.slice(0, 7), shifts: null, ls: null, cl: null, rm: today.slice(0, 7), bk: '' };
const HX_KIND = { probation: ['Probation', 'warn'], contract: ['Contract', 'warn'], separation: ['Last day', 'warn'], birthday: ['Birthday', 'acc'], anniversary: ['Anniversary', 'acc'] };
const hxEmp = () => PAYR && PAYR.employees.find(e => e.id === ui.hx.emp);
const hxName = id => { const e = PAYR && PAYR.employees.find(x => x.id === id); return e ? e.name : ''; };
const hxDate = d => (d ? fmtDate(d) : '');
const hxGate = (title, fn) => {
  if (!canPayroll()) return `<div class="pagehead"><div><h1>${title}</h1><p>This page is for HR. Ask an administrator for access.</p></div></div>`;
  if (!PAYR) { refreshPayroll().then(render); return '<div class="empty">Loading…</div>'; }
  return fn();
};
const hxErr = () => (ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : '');
const hxIn = (id, label, path, val, extra) => `<label class="f" for="${id}">${label}<input id="${id}" value="${esc(val)}" data-bind="${path}" autocomplete="off" ${extra || ''}></label>`;
const hxSel = (id, label, path, val, opts) => `<label class="f" for="${id}">${label}<select id="${id}" data-bind="${path}">${opts.map(o => `<option value="${esc(o[0])}" ${String(val) === String(o[0]) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select></label>`;
const hxHead = (h, p) => `<div class="pagehead"><div><h1>${h}</h1><p class="help">${p}</p></div></div>`;
const hxBar = (label, n, max) => `<div style="display:grid;grid-template-columns:minmax(90px,160px) 1fr auto;gap:8px;align-items:center"><span class="small">${esc(label)}</span><span style="background:var(--tint);border-radius:4px;height:10px;display:block"><span style="display:block;height:10px;border-radius:4px;background:var(--accent);width:${max ? Math.max(2, Math.round(n / max * 100)) : 0}%"></span></span><b class="small num">${n}</b></div>`;
const hxMoney = c => num(c);

/* ---------- People ---------- */
function viewPeople() {
  return hxGate('People', () => {
    const e = hxEmp(); if (e) return hxFile(e);
    const rem = reminders(PAYR, today, 30), q = ui.hx.q.trim().toLowerCase();
    const list = PAYR.employees.filter(x => !q || (x.name + ' ' + x.no + ' ' + (x.dept || '') + ' ' + (x.position || '')).toLowerCase().includes(q)).sort((a, b) => (a.status === b.status ? 0 : a.status === 'active' ? -1 : 1) || a.name.localeCompare(b.name));
    return hxHead('People', 'Each person’s file: department, who they report to, history, checklists, and leaving the company.')
      + `<section class="panel stack"><h2>Coming up (next 30 days)</h2>${rem.length ? `<ul class="plain" style="margin:0;padding:0;list-style:none;display:grid;gap:6px">${rem.map(r => { const k = HX_KIND[r.kind]; return `<li class="row" style="align-items:baseline;gap:8px"><span class="chip ${k[1]}">${k[0]}</span><button class="linklike" data-act="hxOpen" data-id="${esc(r.empId)}"><b>${esc(r.name)}</b></button><span class="small">${esc(r.text)}${r.age ? ' (turns ' + r.age + ')' : ''}</span><span class="small muted">${hxDate(r.date)}${r.days < 0 ? ', ' + (-r.days) + ' days ago' : r.days === 0 ? ', today' : ', in ' + r.days + ' days'}</span></li>`; }).join('')}</ul>` : '<p class="muted" style="margin:0">Nothing coming up. Reminders appear for probation reaching 6 months, contract end dates, last days of work, birthdays and work anniversaries.</p>'}</section>`
      + `<div class="row"><label class="f" for="px-q" style="max-width:340px">Find a person<input id="px-q" type="search" value="${esc(ui.hx.q)}" data-bind="hx.q" data-rerender="1" placeholder="Name, number, department"></label></div>`
      + `<div class="tblbox"><table style="min-width:760px"><thead><tr><th>Person</th><th>Department</th><th>Reports to</th><th>Time with us</th><th>Onboarding</th><th></th></tr></thead><tbody>${list.map(p => { const pr = checkProgress(PAYR, p, 'onboarding'), t = tenure(p, today), b = reportsTo(PAYR, p); return `<tr><td class="acct"><div style="display:flex;gap:10px;align-items:center">${avatarHTML(p)}<div><b>${esc(p.name)}</b> ${p.status === 'active' ? '' : '<span class="chip">Inactive</span>'}${p.sep && !p.sep.done ? ' <span class="chip warn">Leaving ' + hxDate(p.sep.date) + '</span>' : ''}<div class="muted small">${esc(p.position || '')}</div></div></div></td><td class="small">${esc(p.dept || '')}${p.branch ? '<div class="muted">' + esc(p.branch) + '</div>' : ''}</td><td class="small">${esc(b ? b.name : '')}</td><td class="small">${t ? t.text : ''}</td><td class="small">${pr.done === pr.total ? '<span class="chip ok">Complete</span>' : pr.done + ' of ' + pr.total}</td><td><button class="btn ghost sm" data-act="hxOpen" data-id="${esc(p.id)}">Open file</button></td></tr>`; }).join('') || '<tr><td colspan="6" class="empty">No one found.</td></tr>'}</tbody></table></div>`;
  });
}
function hxFile(e) {
  const f = ui.hx.prof || (ui.hx.prof = { dept: e.dept || '', branch: e.branch || '', managerId: e.managerId || '', regDate: e.regDate || '', contractEnd: e.contractEnd || '', bankName: e.bankName || '', bankAcct: e.bankAcct || '', shiftId: e.shiftId || '', nd: e.nd !== false }), t = tenure(e, today), b = reportsTo(PAYR, e), shifts = (PAYR.settings.shifts || []);
  const others = PAYR.employees.filter(x => x.id !== e.id && x.status === 'active').sort((a, c) => a.name.localeCompare(c.name)), hist = (e.history || []).slice().reverse();
  const val = (k, v) => k === 'rate' ? (String(v)[0] === 'D' ? num(Number(String(v).slice(1))) + ' / day' : num(Number(String(v).slice(1))) + ' / month') : k === 'managerId' ? hxName(v) || 'None' : k === 'shiftId' ? ((shifts.find(s => s.id === v) || {}).name || 'Company hours') : k === 'allowance' ? num(v) : k === 'type' ? EMP_TYPES[v] || v : (v === '' || v === undefined ? 'None' : String(v));
  const onb = checkList(PAYR, 'onboarding'), onbDone = (e.checks && e.checks.onboarding) || {};
  return `<div class="pagehead"><div style="display:flex;gap:12px;align-items:center">${avatarHTML(e)}<div><h1 style="margin:0">${esc(e.name)}</h1><p class="help" style="margin:0">${esc(e.no)} · ${esc(e.position || 'No position')} · ${esc(EMP_TYPES[empType(e)])}${e.status === 'active' ? '' : ' · Inactive'}${t ? ' · ' + t.text + ' with us' : ''}${b ? ' · Reports to ' + esc(b.name) : ''}</p></div></div><div class="row"><button class="btn ghost" data-act="hxBack">All people</button></div></div>`
    + `<form class="panel stack" data-form="hxProf" novalidate><h2>Work details</h2><div class="grid2">${hxIn('hp-d', 'Department', 'hx.prof.dept', f.dept, 'list="hp-dl"')}<datalist id="hp-dl">${[...new Set(PAYR.employees.map(x => x.dept).filter(Boolean))].map(d => `<option value="${esc(d)}">`).join('')}</datalist>${hxIn('hp-b', 'Branch or site', 'hx.prof.branch', f.branch)}
      ${hxSel('hp-m', 'Reports to', 'hx.prof.managerId', f.managerId, [['', 'No one']].concat(others.map(x => [x.id, x.name])))}
      ${hxSel('hp-s', 'Shift', 'hx.prof.shiftId', f.shiftId, [['', 'Company hours']].concat(shifts.map(s => [s.id, s.name + ' (' + s.start + ' to ' + s.end + ')'])))}
      <label class="f" for="hp-r">Regularization date<input id="hp-r" type="date" value="${esc(f.regDate)}" data-bind="hx.prof.regDate"></label><label class="f" for="hp-c">Contract ends<input id="hp-c" type="date" value="${esc(f.contractEnd)}" data-bind="hx.prof.contractEnd"></label>
      ${hxIn('hp-bn', 'Bank', 'hx.prof.bankName', f.bankName, 'placeholder="BDO, BPI, Metrobank"')}${hxIn('hp-ba', 'Bank account number (for the payroll bank file)', 'hx.prof.bankAcct', f.bankAcct, 'inputmode="numeric"')}</div>
      ${(PAYR.settings.nd || {}).on ? `<label class="chk" for="hp-nd"><input id="hp-nd" type="checkbox" ${f.nd ? 'checked' : ''} data-bind="hx.prof.nd">Gets night differential (untick for managerial staff who are exempt)</label>` : ''}
      ${hxErr()}<div class="row"><button class="btn" type="submit">Save</button><button type="button" class="btn ghost" data-act="editEmp" data-id="${esc(e.id)}" title="Name, pay rate, numbers and other details">Pay and identity details</button></div></form>`
    + `<section class="panel stack"><h2>Onboarding checklist <span class="muted small">${checkProgress(PAYR, e, 'onboarding').done} of ${onb.length}</span></h2><div class="stack" style="gap:6px">${onb.map((l, i) => `<label class="chk" for="ob${i}"><input id="ob${i}" type="checkbox" ${onbDone[l] ? 'checked' : ''} data-act="hxCheck" data-k="onboarding" data-i="${i}">${esc(l)}${onbDone[l] ? ' <span class="muted small">' + hxDate(onbDone[l].at) + '</span>' : ''}</label>`).join('')}</div></section>`
    + hxSepPanel(e)
    + `<section class="panel stack"><h2>History</h2>${hist.length ? `<div class="tblbox"><table style="min-width:520px"><thead><tr><th>Date</th><th>What changed</th><th>From</th><th>To</th><th>By</th></tr></thead><tbody>${hist.map(h => `<tr><td>${hxDate(h.date)}</td><td>${esc(SNAP_LABELS[h.field] || h.field)}</td><td class="small">${esc(val(h.field, h.from))}</td><td class="small">${esc(val(h.field, h.to))}</td><td class="small muted">${esc(h.by)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted" style="margin:0">Changes to pay, position, department, boss, type, status and dates are recorded here from now on.</p>'}</section>`
    + hxPolicyRows(e);
}
function hxPolicyRows(e) {
  const st = policyStatus(PAYR, e); if (!st.length) return '';
  return `<section class="panel stack"><h2>Policies</h2><div class="tblbox"><table><tbody>${st.map(p => `<tr><td>${esc(p.title)} <span class="muted small">version ${p.v}</span></td><td>${p.signed ? '<span class="chip ok">Signed ' + hxDate(p.at) + '</span>' : p.old ? '<span class="chip warn">Signed an older version</span>' : '<span class="chip warn">Not signed</span>'}</td></tr>`).join('')}</tbody></table></div></section>`;
}
function hxSepPanel(e) {
  const sep = e.sep;
  if (!sep) {
    const f = ui.hx.sep || (ui.hx.sep = { date: today, kind: 'resignation', reason: '', notice: '' });
    return `<section class="panel stack"><h2>Leaving the company</h2><form class="stack" data-form="hxSep" novalidate><div class="grid2"><label class="f" for="sp-d">Last day of work<input id="sp-d" type="date" value="${esc(f.date)}" data-bind="hx.sep.date"></label>${hxSel('sp-k', 'Reason', 'hx.sep.kind', f.kind, Object.entries(SEP_KINDS))}<label class="f" for="sp-n">Date notice was given (optional)<input id="sp-n" type="date" value="${esc(f.notice)}" data-bind="hx.sep.notice"></label>${hxIn('sp-r', 'Details (optional)', 'hx.sep.reason', f.reason)}</div>${e.status === 'active' ? '<div class="row"><button class="btn ghost" type="submit">Record separation</button></div>' : '<p class="muted small" style="margin:0">This person is already inactive.</p>'}</form></section>`;
  }
  const off = checkList(PAYR, 'offboarding'), done = (e.checks && e.checks.offboarding) || {}, fp = finalPay(PAYR, e.id, today, { last: sep.date, convertLeave: ui.hx.fp.convert, extra: ui.hx.fp.extra.map(x => ({ label: x.label, amount: Math.round(Number(String(x.amount).replace(/,/g, '')) * 100) })) });
  const coe = ui.hx.coe;
  return `<section class="panel stack"><h2>Leaving the company</h2><p style="margin:0"><b>${esc(SEP_KINDS[sep.kind])}</b>, last day <b>${hxDate(sep.date)}</b>${sep.noticeDate ? ', notice given ' + hxDate(sep.noticeDate) : ''}${sep.reason ? '. ' + esc(sep.reason) : ''}${sep.done ? '. <span class="chip">Closed ' + hxDate(sep.doneAt) + '</span>' : ''}</p>
    <h3 style="margin:6px 0 0">Clearance <span class="muted small">${checkProgress(PAYR, e, 'offboarding').done} of ${off.length}</span></h3><div class="stack" style="gap:6px">${off.map((l, i) => `<label class="chk" for="of${i}"><input id="of${i}" type="checkbox" ${done[l] ? 'checked' : ''} data-act="hxCheck" data-k="offboarding" data-i="${i}">${esc(l)}${done[l] ? ' <span class="muted small">' + hxDate(done[l].at) + '</span>' : ''}</label>`).join('')}</div>
    <h3 style="margin:6px 0 0">Final pay worksheet</h3>
    <div class="tblbox"><table style="min-width:520px"><tbody>${fp.lines.map(l => `<tr><td class="small">${esc(l.label)}</td><td class="num ${l.amount < 0 ? 'bad' : ''}">${hxMoney(l.amount)}</td></tr>`).join('') || '<tr><td class="empty" colspan="2">Nothing is owed yet.</td></tr>'}<tr class="grand"><td>Final pay</td><td class="num">${hxMoney(fp.total)}</td></tr></tbody></table></div>
    <label class="chk" for="fp-c"><input id="fp-c" type="checkbox" ${ui.hx.fp.convert ? 'checked' : ''} data-bind="hx.fp.convert" data-rerender="1">Convert unused leave credits to cash</label>
    ${ui.hx.fp.extra.map((x, i) => `<div class="grid2" style="grid-template-columns:2fr 1fr auto;align-items:end"><label class="f" for="fe-l${i}">Extra line<input id="fe-l${i}" value="${esc(x.label)}" data-bind="hx.fp.extra.${i}.label" data-rerender="1" placeholder="Unreturned laptop"></label><label class="f" for="fe-a${i}">Amount (minus to deduct)<input id="fe-a${i}" class="mono" inputmode="decimal" value="${esc(x.amount)}" data-bind="hx.fp.extra.${i}.amount" data-rerender="1"></label><button type="button" class="btn ghost sm" data-act="hxFeDel" data-i="${i}" aria-label="Remove line">Remove</button></div>`).join('')}
    <div class="row"><button type="button" class="btn ghost sm" data-act="hxFeAdd">Add a line</button></div>
    ${fp.note.map(n => `<p class="small muted" style="margin:0">${esc(n)}</p>`).join('')}${sep.final ? `<p class="small muted" style="margin:0">Saved on ${hxDate(sep.final.at)} by ${esc(sep.final.by)}: ${hxMoney(sep.final.total)}.</p>` : ''}
    <div class="row"><button type="button" class="btn" data-act="hxSaveFinal">Save worksheet</button><button type="button" class="btn ghost" data-act="hxPrintFinal">Print</button>${sep.done ? '' : `<button type="button" class="btn ghost" data-act="hxFinish">Close the file (set inactive)</button><button type="button" class="btn ghost" data-act="hxCancelSep">Cancel separation</button>`}</div>
    <p class="small muted" style="margin:0">To pay it through payroll, enter the taxable lines in the person’s last pay run as other taxable pay and the 13th month and leave cash as non-taxable pay, or pay it separately and record it in the journal.</p>
    <h3 style="margin:6px 0 0">Certificate of employment</h3><div class="grid2">${hxIn('co-p', 'Purpose (optional)', 'hx.coe.purpose', coe.purpose, 'placeholder="Visa application, new employer"')}<label class="chk" for="co-s" style="align-self:end"><input id="co-s" type="checkbox" ${coe.pay ? 'checked' : ''} data-bind="hx.coe.pay">Include the monthly pay</label></div><div class="row"><button type="button" class="btn ghost" data-act="hxPrintCoe">Print certificate</button></div></section>`;
}

/* ---------- HR overview ---------- */
function viewHrDash() {
  return hxGate('HR overview', () => {
    const st = hrStats(PAYR, today), gaps = st.gaps, mx = Math.max(1, ...st.hires, ...st.exits), card = (v, l) => `<div class="panel" style="padding:12px"><div class="muted small">${l}</div><div style="font-size:1.6rem;font-weight:700">${v}</div></div>`;
    const bars = list => list.length ? `<div class="stack" style="gap:6px">${list.map(([k, n]) => hxBar(k, n, list[0][1])).join('')}</div>` : '<p class="muted" style="margin:0">No data yet.</p>';
    return hxHead('HR overview', 'Headcount, turnover, absences and cost, from the people files, time records and posted pay runs.')
      + `<div class="grid2" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">${card(st.headcount, 'People working here')}${card(st.turnover + '%', 'Turnover, last 12 months')}${card(st.avgTenureMonths >= 12 ? (st.avgTenureMonths / 12).toFixed(1) + ' years' : st.avgTenureMonths + ' months', 'Average time with us')}${card(gaps.complete + ' of ' + gaps.total, 'Files complete')}</div>`
      + `<div class="grid2" style="grid-template-columns:repeat(auto-fit,minmax(260px,1fr))"><section class="panel stack"><h2>By department</h2>${bars(st.byDept)}</section><section class="panel stack"><h2>By employment type</h2>${bars(st.byType)}</section>${st.byBranch.length && !(st.byBranch.length === 1 && st.byBranch[0][0] === 'None') ? `<section class="panel stack"><h2>By branch</h2>${bars(st.byBranch)}</section>` : ''}</div>`
      + `<section class="panel stack"><h2>Hires and exits, last 12 months</h2><div class="tblbox"><table style="min-width:560px"><thead><tr><th></th>${st.months.map(m => `<th class="r small">${m.slice(2)}</th>`).join('')}</tr></thead><tbody><tr><td>Hired</td>${st.hires.map(n => `<td class="num">${n || ''}</td>`).join('')}</tr><tr><td>Left</td>${st.exits.map(n => `<td class="num">${n || ''}</td>`).join('')}</tr></tbody></table></div></section>`
      + `<section class="panel stack"><h2>Absences and lateness, last 6 months</h2><div class="tblbox"><table style="min-width:420px"><thead><tr><th>Month</th><th class="r">Absent days</th><th class="r">Late and undertime (min)</th></tr></thead><tbody>${st.absence.map(r => `<tr><td>${r.month}</td><td class="num">${r.absent}</td><td class="num">${r.lateMin}</td></tr>`).join('')}</tbody></table></div><p class="small muted" style="margin:0">From time records. Days without a record count as absent unless on leave, a rest day or a holiday.</p></section>`
      + `<div class="grid2" style="grid-template-columns:repeat(auto-fit,minmax(260px,1fr))"><section class="panel stack"><h2>Payroll cost by department</h2>${st.costByDept.length ? `<div class="stack" style="gap:6px">${st.costByDept.map(([k, c]) => `<div class="row" style="justify-content:space-between"><span class="small">${esc(k)}</span><b class="num small">${hxMoney(c)}</b></div>`).join('')}</div>` : '<p class="muted" style="margin:0">No posted pay runs in the last 12 months.</p>'}<p class="small muted" style="margin:0">Gross pay plus employer contributions, last 12 months.</p></section>${st.costByProject.length ? `<section class="panel stack"><h2>Payroll cost by project</h2><div class="stack" style="gap:6px">${st.costByProject.map(([k, c]) => `<div class="row" style="justify-content:space-between"><span class="small">${esc(k)}</span><b class="num small">${hxMoney(c)}</b></div>`).join('')}</div></section>` : ''}</div>`
      + `<section class="panel stack"><h2>Missing in the files</h2>${gaps.rows.length ? `<div class="row" style="gap:6px">${gaps.byField.filter(x => x[1]).map(([l, n]) => `<span class="chip warn">${esc(l)}: ${n}</span>`).join('')}</div><div class="tblbox"><table style="min-width:520px"><tbody>${gaps.rows.map(r => `<tr><td><button class="linklike" data-act="hxOpen" data-id="${esc(r.emp.id)}"><b>${esc(r.emp.name)}</b></button></td><td class="small">${esc(r.missing.join(', '))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted" style="margin:0">Every active file has the key details.</p>'}</section>`
      + `<div class="row"><button class="btn ghost" data-act="hxDashXlsx">Download Excel</button></div>`;
  });
}

/* ---------- Leave calendar ---------- */
function viewLeaveCal() {
  return hxGate('Leave calendar', () => {
    const ym = ui.hx.cal, cal = leaveCalendar(PAYR, ym), first = ym + '-01', dow0 = new Date(first + 'T00:00:00Z').getUTCDay(), days = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate(), names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const cells = []; for (let i = 0; i < dow0; i++) cells.push('<div></div>');
    for (let d = 1; d <= days; d++) { const iso = ym + '-' + String(d).padStart(2, '0'), l = cal[iso] || [], hol = (PAYR.holidays || []).find(h => h.date === iso); cells.push(`<div style="border:1px solid var(--line);border-radius:6px;padding:4px;min-height:64px;min-width:0;${iso === today ? 'outline:2px solid var(--accent);' : ''}"><div class="small muted">${d}${hol ? ' <span class="chip">' + esc(hol.name) + '</span>' : ''}</div>${l.map(x => `<div class="small" style="overflow-wrap:anywhere" title="${esc(LEAVE_TYPES[x.type])}">${esc(x.name.split(' ')[0])}${x.days < 1 ? ' ½' : ''}</div>`).join('')}</div>`); }
    const total = Object.values(cal).reduce((n, l) => n + l.length, 0), people = [...new Set(Object.values(cal).flat().map(x => x.name))];
    return hxHead('Leave calendar', 'Who is out, from recorded leave. Rest days and holidays are skipped.')
      + `<div class="row" style="align-items:end"><label class="f" for="lc-m" style="max-width:200px">Month<input id="lc-m" type="month" value="${esc(ym)}" data-bind="hx.cal" data-rerender="1"></label><button class="btn ghost" data-act="hxCalNow">This month</button></div>`
      + `<div class="tblbox"><div style="display:grid;grid-template-columns:repeat(7,minmax(84px,1fr));gap:4px;min-width:620px">${names.map(n => `<div class="small muted" style="text-align:center">${n}</div>`).join('')}${cells.join('')}</div></div>`
      + `<section class="panel stack"><h2>${total ? total + ' leave day' + (total === 1 ? '' : 's') + ' this month' : 'No leave this month'}</h2>${people.length ? `<div class="tblbox"><table><tbody>${people.map(nm => { const mine = Object.entries(cal).filter(([, l]) => l.some(x => x.name === nm)); const types = [...new Set(mine.flatMap(([, l]) => l.filter(x => x.name === nm).map(x => LEAVE_TYPES[x.type])))]; return `<tr><td><b>${esc(nm)}</b></td><td class="small">${mine.reduce((n, [, l]) => n + l.filter(x => x.name === nm).reduce((a, x) => a + x.days, 0), 0)} day(s): ${esc(types.join(', '))}</td></tr>`; }).join('')}</tbody></table></div>` : ''}</section>`;
  });
}

/* ---------- Policies ---------- */
function viewPolicies() {
  return hxGate('Policies', () => {
    const rep = policyReport(PAYR), f = ui.hx.pol;
    return hxHead('Policies', 'Handbook rules and notices. Each person reads and signs off in My information. A change to the text asks everyone to sign off again.')
      + (f ? `<form class="panel stack" data-form="hxPol" novalidate><h2>${f.id ? 'Edit policy' : 'New policy'}</h2>${hxIn('pl-t', 'Title', 'hx.pol.title', f.title)}<label class="f" for="pl-b">Text<textarea id="pl-b" rows="10" data-bind="hx.pol.body">${esc(f.body)}</textarea></label>${f.id ? `<label class="chk" for="pl-n"><input id="pl-n" type="checkbox" ${f.newVersion ? 'checked' : ''} data-bind="hx.pol.newVersion">Ask everyone to sign again even though the text is the same</label>` : ''}${hxErr()}<div class="row"><button class="btn" type="submit">Save</button><button type="button" class="btn ghost" data-act="hxPolCancel">Cancel</button></div></form>`
        : `<div class="row"><button class="btn" data-act="hxPolNew">New policy</button></div>`)
      + (rep.map(r => `<section class="panel stack"><div class="row" style="justify-content:space-between;align-items:baseline"><h2 style="margin:0">${esc(r.policy.title)} <span class="muted small">version ${r.policy.v || 1}, ${hxDate(r.policy.date)}</span></h2><span class="chip ${r.signed === r.total ? 'ok' : 'warn'}">${r.signed} of ${r.total} signed</span></div>${r.missing.length ? `<p class="small" style="margin:0"><b>Not signed:</b> ${r.missing.map(m => esc(m.name)).join(', ')}</p>` : ''}<div class="row"><button class="btn ghost sm" data-act="hxPolEdit" data-id="${esc(r.policy.id)}">Edit</button><button class="btn ghost sm" data-act="hxPolDel" data-id="${esc(r.policy.id)}">Delete</button></div></section>`).join('') || '<div class="empty">No policies yet.</div>');
  });
}

/* ---------- HR settings (shown under Time settings) ---------- */
function hxSettingsHTML() {
  const st = PAYR.settings, nd = ndCfg(PAYR);
  const sh = ui.hx.shifts || (ui.hx.shifts = (st.shifts || []).map(s => ({ id: s.id, name: s.name, start: s.start, end: s.end, rest: s.restDays.join(',') })));
  const ls = ui.hx.ls || (ui.hx.ls = { carry: String(st.carryMax || 0), nd: nd.on, pct: String(nd.pct), ben: Object.keys(LEAVE_BENEFITS).map(k => { const b = benefitPolicy(PAYR, k); return { k, days: String(b.days), paid: b.paid }; }) });
  const cl = ui.hx.cl || (ui.hx.cl = { onboarding: checkList(PAYR, 'onboarding').join('\n'), offboarding: checkList(PAYR, 'offboarding').join('\n') });
  return `<form class="panel stack" data-form="hxShifts" novalidate><h2>Shifts</h2><p class="help muted small" style="margin:0">Name the hours (Day, Mid, Night). Give a shift to a person in their People file. A shift that ends the next morning, like 22:00 to 06:00, is a night shift: time out after midnight closes the same record. Rest days are numbers: 0 Sunday, 1 Monday … 6 Saturday.</p>
      ${sh.map((s, i) => `<div class="grid2" style="grid-template-columns:2fr 1fr 1fr 1fr auto;align-items:end"><label class="f" for="sh-n${i}">Name<input id="sh-n${i}" value="${esc(s.name)}" data-bind="hx.shifts.${i}.name"></label><label class="f" for="sh-s${i}">Starts<input id="sh-s${i}" class="mono" value="${esc(s.start)}" data-bind="hx.shifts.${i}.start" placeholder="22:00"></label><label class="f" for="sh-e${i}">Ends<input id="sh-e${i}" class="mono" value="${esc(s.end)}" data-bind="hx.shifts.${i}.end" placeholder="06:00"></label><label class="f" for="sh-r${i}">Rest days<input id="sh-r${i}" class="mono" value="${esc(s.rest)}" data-bind="hx.shifts.${i}.rest" placeholder="0"></label><button type="button" class="btn ghost sm" data-act="hxShDel" data-i="${i}">Remove</button></div>`).join('')}
      <div class="row"><button type="button" class="btn ghost sm" data-act="hxShAdd">Add a shift</button><button class="btn" type="submit">Save shifts</button></div></form>`
    + `<form class="panel stack" data-form="hxLeave" novalidate><h2>Night pay and leave rules</h2>
      <label class="chk" for="ls-nd"><input id="ls-nd" type="checkbox" ${ls.nd ? 'checked' : ''} data-bind="hx.ls.nd">Pay night differential for hours worked between 10pm and 6am</label>${hxIn('ls-p', 'Night differential (% of the hourly rate)', 'hx.ls.pct', ls.pct, 'inputmode="decimal" class="mono"')}
      ${hxIn('ls-c', 'Unused leave days that carry over to the next year (up to)', 'hx.ls.carry', ls.carry, 'inputmode="decimal"')}
      <div class="tblbox"><table style="min-width:480px"><thead><tr><th>Leave</th><th class="r">Days a year</th><th>Who pays</th></tr></thead><tbody>${ls.ben.map((b, i) => `<tr><td>${esc(LEAVE_TYPES[b.k])}${LEAVE_BENEFITS[b.k].cal ? ' <span class="muted small">calendar days</span>' : ''}</td><td class="r"><input class="mono" style="max-width:90px;text-align:right" aria-label="${esc(LEAVE_TYPES[b.k])} days" inputmode="decimal" value="${esc(b.days)}" data-bind="hx.ls.ben.${i}.days"></td><td><label class="chk" for="lb${i}"><input id="lb${i}" type="checkbox" ${b.paid ? 'checked' : ''} data-bind="hx.ls.ben.${i}.paid">The company pays the days</label></td></tr>`).join('')}</tbody></table></div>
      <p class="help muted small" style="margin:0">Maternity leave is normally paid by SSS, so it is not paid or deducted in payroll by default (the SSS benefit is claimed separately). These leaves use their own allowance and do not reduce the yearly leave credits.</p>${hxErr()}<div class="row"><button class="btn" type="submit">Save</button></div></form>`
    + `<form class="panel stack" data-form="hxChecks" novalidate><h2>Checklists</h2><p class="help muted small" style="margin:0">One item per line. They appear in each person’s People file.</p><div class="grid2"><label class="f" for="cl-o">When someone joins<textarea id="cl-o" rows="8" data-bind="hx.cl.onboarding">${esc(cl.onboarding)}</textarea></label><label class="f" for="cl-f">When someone leaves<textarea id="cl-f" rows="8" data-bind="hx.cl.offboarding">${esc(cl.offboarding)}</textarea></label></div><div class="row"><button class="btn" type="submit">Save checklists</button></div></form>`;
}

/* ---------- Employee side: policies ---------- */
function hxMyPolicies() {
  const list = (HRME && HRME.policies) || []; if (!list.length) return '';
  return `<section class="panel stack"><h2>Company policies</h2>${list.map(p => `<details ${p.signed ? '' : 'open'}><summary><b>${esc(p.title)}</b> ${p.signed ? '<span class="chip ok">Signed ' + hxDate(p.at) + '</span>' : '<span class="chip warn">Please read and sign</span>'}</summary><div style="white-space:pre-wrap;margin:8px 0">${esc(p.body)}</div>${p.signed ? '' : `<button class="btn" data-act="hxAck" data-id="${esc(p.id)}">I have read and agree</button>`}</details>`).join('')}</section>`;
}
function hxMyBenefits() {
  const b = HRME && HRME.balance && HRME.balance.benefit; if (!b) return '';
  const rows = b.filter(x => x.allowed > 0); if (!rows.length) return '';
  return `<section class="panel stack"><h2>Other leave this year</h2><div class="tblbox"><table style="min-width:360px"><thead><tr><th>Leave</th><th class="r">Allowed</th><th class="r">Used</th><th class="r">Left</th></tr></thead><tbody>${rows.map(x => `<tr><td>${esc(LEAVE_TYPES[x.type])}</td><td class="num">${x.allowed}</td><td class="num">${x.used}</td><td class="num">${x.left}</td></tr>`).join('')}</tbody></table></div>${HRME.balance.carry ? `<p class="small muted" style="margin:0">${HRME.balance.carry} unused day(s) from last year were carried over to your vacation leave.</p>` : ''}</section>`;
}

/* ---------- Printouts and downloads ---------- */
const hxDoc = (title, body) => `<div class="pdoc" style="font-family:system-ui,sans-serif;max-width:720px;margin:0 auto;color:#000"><h1 style="font-size:20px;margin:0">${esc(S.settings.name)}</h1><div style="color:#444;margin-bottom:18px">${esc(S.settings.address || '')}</div><h2 style="text-align:center;letter-spacing:.06em;margin:18px 0">${title}</h2>${body}</div>`;
function hxPrintCoe(e) {
  const c = coeData(PAYR, e.id, today, { purpose: ui.hx.coe.purpose, includePay: ui.hx.coe.pay }), he = c.name;
  const body = `<p style="line-height:1.7">This is to certify that <b>${esc(he)}</b> ${c.present ? 'is' : 'was'} employed by <b>${esc(S.settings.name)}</b> as <b>${esc(c.position || 'an employee')}</b>${c.dept ? ' in the ' + esc(c.dept) + ' department' : ''} on a ${esc(c.type.toLowerCase())} basis, from <b>${esc(hxDate(c.hired))}</b> ${c.present ? 'up to the present' : 'to <b>' + esc(hxDate(c.end)) + '</b>'}.</p>${c.includePay ? `<p style="line-height:1.7">${c.present ? 'The current' : 'The last'} monthly pay is ${esc(S.settings.currency)} ${esc(num(c.monthly))}${c.allowance ? ', plus an allowance of ' + esc(num(c.allowance)) : ''}.</p>` : ''}<p style="line-height:1.7">This certification is issued ${c.purpose ? 'for <b>' + esc(c.purpose) + '</b> ' : ''}on ${esc(hxDate(today))} upon the request of the employee.</p><div style="margin-top:56px"><div style="border-top:1px solid #000;width:260px;padding-top:4px">Authorized signatory</div></div>`;
  printHTML(hxDoc('CERTIFICATE OF EMPLOYMENT', body));
  op('hr.logCoe', { id: e.id, purpose: ui.hx.coe.purpose }, 'Certificate recorded on the file');
}
function hxPrintFinal(e) {
  const fp = hxFp(e), body = `<p><b>${esc(e.name)}</b> (${esc(e.no)}) · ${esc(e.position || '')}<br>Last day of work: ${esc(hxDate(fp.last))}</p><table style="width:100%;border-collapse:collapse">${fp.lines.map(l => `<tr><td style="padding:4px 0;border-bottom:1px solid #ccc">${esc(l.label)}</td><td style="text-align:right;padding:4px 0;border-bottom:1px solid #ccc">${esc(num(l.amount))}</td></tr>`).join('')}<tr><td style="padding:8px 0"><b>Final pay</b></td><td style="text-align:right"><b>${esc(S.settings.currency)} ${esc(num(fp.total))}</b></td></tr></table>${fp.note.map(n => `<p style="font-size:12px;color:#444">${esc(n)}</p>`).join('')}<p style="margin-top:28px;font-size:13px">I acknowledge receipt of the amount above as full payment of all wages and benefits due to me, and I have no further claim against the company.</p><div style="display:flex;justify-content:space-between;margin-top:52px"><div style="border-top:1px solid #000;width:240px;padding-top:4px">Employee signature and date</div><div style="border-top:1px solid #000;width:240px;padding-top:4px">Prepared by</div></div>`;
  printHTML(hxDoc('FINAL PAY AND CLEARANCE', body));
}
const hxFp = e => finalPay(PAYR, e.id, today, { last: e.sep && e.sep.date, convertLeave: ui.hx.fp.convert, extra: ui.hx.fp.extra.map(x => ({ label: x.label, amount: Math.round(Number(String(x.amount).replace(/,/g, '')) * 100) })) });
/* Printable daily time record for the employee and cutoff on screen. */
function hxPrintDtr() {
  const { cur } = hrPeriodSel(), e = PAYR.employees.find(x => x.id === ui.hr.emp); if (!e) return; const sum = dtrSummary(PAYR, e.id, cur.from, cur.to, today), sh = shiftFor(PAYR, e), t = sum.totals;
  const rows = sum.rows.map(r => { const rc = r.rec || {}, st = r.status === 'present' ? '' : r.status === 'rest' ? 'Rest day' : r.holiday ? esc(r.holiday) : r.status === 'leave' ? 'Leave' : r.status === 'unpaid leave' ? 'Leave without pay' : r.status === 'absent' ? 'Absent' : ''; return `<tr><td>${esc(r.date.slice(5))}</td><td>${DAY_NAMES[r.dow]}</td><td>${esc(rc.in || '')}</td><td>${esc(rc.out || '')}${rc.out && rc.in && hm(rc.out) <= hm(rc.in) ? ' (+1)' : ''}</td><td style="text-align:right">${r.lateMin || ''}</td><td style="text-align:right">${r.utMin || ''}</td><td style="text-align:right">${rc.otApproved ? r.otMin : ''}</td><td>${st}${rc.where && WHERE[rc.where] ? ' ' + esc(WHERE[rc.where]) : ''}</td></tr>`; }).join('');
  const body = `<p><b>${esc(e.name)}</b> (${esc(e.no)}) · ${esc(e.position || '')}<br>${esc(hxDate(cur.from))} to ${esc(hxDate(cur.to))} · Shift ${esc(sh.start)} to ${esc(sh.end)}</p><table style="width:100%;border-collapse:collapse;font-size:12px" border="1" cellpadding="3"><thead><tr><th>Date</th><th>Day</th><th>In</th><th>Out</th><th>Late (min)</th><th>Under (min)</th><th>OT (min)</th><th>Remarks</th></tr></thead><tbody>${rows}</tbody></table><p style="font-size:12px">Present ${t.present} · Absent ${t.absent} · Late ${t.lateMin} min · Undertime ${t.utMin} min · Overtime approved ${Math.round(t.otApprovedMin / 6) / 10} h${t.ndMin ? ' · Night ' + Math.round(t.ndMin / 6) / 10 + ' h' : ''}</p><div style="display:flex;justify-content:space-between;margin-top:40px"><div style="border-top:1px solid #000;width:240px;padding-top:4px">Employee signature</div><div style="border-top:1px solid #000;width:240px;padding-top:4px">Verified by</div></div>`;
  printHTML(hxDoc('DAILY TIME RECORD', body));
}
function hxDashXlsx() {
  const st = hrStats(PAYR, today), sheets = [], mk = (name, title, head, rows, money) => { const r = [[{ v: title, s: 'title' }], [], head.map((h, i) => ({ v: h, s: i && money ? 'headr' : 'head' }))].concat(rows.map(x => x.map((c, i) => (typeof c === 'number' && i ? { v: c, s: money ? 'money' : 'int' } : c)))); return { name, rows: r, widths: xlsxWidths(r) }; };
  sheets.push(mk('Summary', 'HR overview as of ' + fmtDate(today), ['Measure', 'Value'], [['People working here', st.headcount], ['Inactive', st.inactive], ['Turnover, last 12 months (%)', st.turnover], ['Average time with us (months)', st.avgTenureMonths]]));
  sheets.push(mk('By department', 'Headcount by department', ['Department', 'People'], st.byDept)); sheets.push(mk('By type', 'Headcount by employment type', ['Type', 'People'], st.byType));
  sheets.push(mk('Hires and exits', 'Last 12 months', ['Month', 'Hired', 'Left'], st.months.map((m, i) => [m, st.hires[i], st.exits[i]])));
  sheets.push(mk('Absences', 'Absences and lateness', ['Month', 'Absent days', 'Late and undertime (min)'], st.absence.map(r => [r.month, r.absent, r.lateMin])));
  sheets.push(mk('Payroll cost', 'Payroll cost by department, last 12 months', ['Department', 'Gross pay and employer contributions'], st.costByDept.map(([k, c]) => [k, c / 100]), true));
  sheets.push(mk('Missing details', 'Missing in the files', ['Person', 'Missing'], st.gaps.rows.map(r => [r.emp.name, r.missing.join(', ')])));
  saveFile('hr-overview-' + today + '.xlsx', xlsxBuild(sheets, xlsxProps('HR overview')), XLSX_MIME);
}
/* Payroll outputs */
function hxBankXlsx(runId) {
  const r = bankFile(PAYR, runId), rows = [[{ v: 'Payroll bank file', s: 'title' }], [{ v: r.run.label || (r.run.from + ' to ' + r.run.to) + ', pay date ' + r.run.payDate, s: 'note' }], [], ['Account number', 'Bank', 'Name', 'Employee no.', 'Net pay', 'Reference'].map((h, i) => ({ v: h, s: i === 4 ? 'headr' : 'head' }))];
  r.rows.forEach(x => rows.push([x.acct, x.bank, x.name, x.no, { v: x.net / 100, s: 'money' }, x.ref])); rows.push([null, null, null, { v: 'Total', s: 'b' }, { v: r.total / 100, s: 'moneyb' }]);
  if (r.missing.length) { rows.push([], [{ v: 'No bank account on file (not in the list above): ' + r.missing.join(', '), s: 'note' }]); }
  saveFile('payroll-bank-file-' + r.run.payDate + '.xlsx', xlsxBuild([{ name: 'Bank file', rows, widths: [20, 14, 28, 12, 16, 32], freeze: 4 }], xlsxProps('Payroll bank file')), XLSX_MIME);
  if (r.missing.length) toast('Downloaded. Missing account numbers: ' + r.missing.join(', '));
}
function hxRemitXlsx(ym) {
  const sheets = [['sss', 'SSS', 'SS number'], ['phic', 'PhilHealth', 'PhilHealth number'], ['hdmf', 'Pag-IBIG', 'Pag-IBIG MID number']].map(([k, nm, idl]) => {
    const L = remitList(PAYR, k, ym), head = ['Employee no.', 'Name', idl, 'TIN', 'Basic pay', 'Employee share', 'Employer share'].concat(k === 'sss' ? ['EC'] : []).concat(['Total']);
    const rows = [[{ v: nm + ' contributions for ' + ym, s: 'title' }], [{ v: S.settings.name, s: 'note' }], [], head.map((h, i) => ({ v: h, s: i > 3 ? 'headr' : 'head' }))];
    L.rows.forEach(x => rows.push([x.no, x.name, x.idNo || '', x.tin, { v: x.base / 100, s: 'money' }, { v: x.ee / 100, s: 'money' }, { v: x.er / 100, s: 'money' }].concat(k === 'sss' ? [{ v: x.ec / 100, s: 'money' }] : []).concat([{ v: (x.ee + x.er + x.ec) / 100, s: 'money' }])));
    const tt = L.totals; rows.push([null, { v: 'Total', s: 'b' }, null, null, null, { v: tt.ee / 100, s: 'moneyb' }, { v: tt.er / 100, s: 'moneyb' }].concat(k === 'sss' ? [{ v: tt.ec / 100, s: 'moneyb' }] : []).concat([{ v: (tt.ee + tt.er + tt.ec) / 100, s: 'moneyb' }]));
    return { name: nm, rows, widths: xlsxWidths(rows), freeze: 4 };
  });
  saveFile('remittance-lists-' + ym + '.xlsx', xlsxBuild(sheets, xlsxProps('Remittance lists ' + ym)), XLSX_MIME);
}
function hx1601Xlsx(ym) {
  const f = form1601c(PAYR, ym), c = v => ({ v: v / 100, s: 'money' }), rows = [[{ v: 'BIR 1601-C working figures for ' + ym, s: 'title' }], [{ v: S.settings.name + '. Taken from pay runs paid in this month. Your accountant confirms the figures before filing.', s: 'note' }], [], ['Line', 'Amount'].map((h, i) => ({ v: h, s: i ? 'headr' : 'head' })),
    ['Employees paid', { v: f.employees, s: 'int' }], ['Total compensation paid (regular runs)', c(f.gross)], ['Less: minimum wage earners', c(f.mwe)], ['Less: de minimis and other non-taxable pay', c(f.deminimis)], ['Less: SSS, PhilHealth and Pag-IBIG employee shares', c(f.gov)], ['13th month pay and other benefits within the exempt amount', c(f.thirteenthExempt)], ['13th month pay in excess of the exempt amount (taxable)', c(f.thirteenthExcess)], ['Taxable compensation', c(f.taxable)], [{ v: 'Tax withheld', s: 'b' }, { v: f.wht / 100, s: 'moneyb' }], [], [{ v: 'Due on ' + f.due + ' (file and pay by the 10th of the next month, or the next business day).', s: 'note' }]];
  saveFile('bir-1601c-' + ym + '.xlsx', xlsxBuild([{ name: '1601-C', rows, widths: [62, 18] }], xlsxProps('1601-C ' + ym)), XLSX_MIME);
}
function hxAlphalistXlsx(year) {
  const A = annualize(PAYR, year), c = v => ({ v: v / 100, s: 'money' }), head = ['Employee no.', 'Name', 'TIN', 'Gross compensation', 'Non-taxable (de minimis and others)', 'SSS, PhilHealth, Pag-IBIG', '13th month and other benefits', '13th month exempt', 'Taxable compensation', 'Tax due for the year', 'Tax withheld', 'Still to pay (refund if minus)', 'Minimum wage earner'];
  const rows = [[{ v: 'BIR 1604-C alphalist of employees, ' + year, s: 'title' }], [{ v: S.settings.name + '. Working figures for the alphalist schedules; your accountant prepares the final file.', s: 'note' }], [], head.map((h, i) => ({ v: h, s: i > 2 && i < 12 ? 'headr' : 'head' }))];
  A.rows.forEach(r => rows.push([r.no, r.name, r.tin, c(r.gross), c(r.nonTaxable), c(r.gov), c(r.thirteenth), c(r.thirteenthExempt), c(r.taxable), c(r.due), c(r.wht), c(r.diff), r.mwe ? 'Yes' : 'No']));
  const t = A.totals; rows.push([null, { v: 'Total', s: 'b' }, null, { v: t.gross / 100, s: 'moneyb' }, { v: t.nonTaxable / 100, s: 'moneyb' }, { v: t.gov / 100, s: 'moneyb' }, { v: t.thirteenth / 100, s: 'moneyb' }, null, { v: t.taxable / 100, s: 'moneyb' }, { v: t.due / 100, s: 'moneyb' }, { v: t.wht / 100, s: 'moneyb' }, { v: t.diff / 100, s: 'moneyb' }]);
  saveFile('bir-1604c-alphalist-' + year + '.xlsx', xlsxBuild([{ name: 'Alphalist ' + year, rows, widths: xlsxWidths(rows).map((w, i) => (i > 2 ? 18 : w)), freeze: 4 }], xlsxProps('Alphalist ' + year)), XLSX_MIME);
}
/* Panel with the downloads, shown under Remittances. */
function hxOutputsHTML() {
  const posted = PAYR.runs.filter(r => r.status === 'posted').sort((a, b) => b.payDate.localeCompare(a.payDate)), ym = ui.hx.rm, bk = ui.hx.bk || (posted[0] || {}).id || '', yr = ym.slice(0, 4);
  return `<section class="panel stack"><h2>Downloads for the bank and the BIR, SSS, PhilHealth and Pag-IBIG</h2><p class="help muted small" style="margin:0">Excel files with real numbers. The contribution lists and tax figures are working lists to key into each portal or give your accountant; they are not the agencies’ own upload formats.</p>
    <div class="grid2">${hxSel('ob-r', 'Pay run for the bank file', 'hx.bk', bk, posted.length ? posted.map(r => [r.id, (r.label || r.from + ' to ' + r.to) + ' (paid ' + r.payDate + ')']) : [['', 'No posted runs']])}<label class="f" for="ob-m" >Month for the lists<input id="ob-m" type="month" value="${esc(ym)}" data-bind="hx.rm" data-rerender="1"></label></div>
    <div class="row"><button class="btn ghost" data-act="hxBank" ${posted.length ? '' : 'disabled'}>Bank file (Excel)</button><button class="btn ghost" data-act="hxRemit">SSS, PhilHealth and Pag-IBIG lists (Excel)</button><button class="btn ghost" data-act="hx1601">1601-C figures (Excel)</button><button class="btn ghost" data-act="hxAlpha">1604-C alphalist for ${esc(yr)} (Excel)</button></div></section>`;
}

/* ---------- Actions and forms (merged into ACTIONS and FORMS in app-main.js) ---------- */
const HRX_ACTIONS = {
  hxOpen: b => { ui.hx.emp = b.dataset.id; ui.hx.prof = null; ui.hx.sep = null; ui.hx.fp = { convert: true, extra: [] }; ui.hx.coe = { purpose: '', pay: false }; ui.err = ''; if (ui.tab !== 'people') { go('people'); location.hash = 'people'; } render(); },
  hxBack: () => { ui.hx.emp = ''; ui.hx.prof = null; ui.err = ''; render(); },
  hxCheck: async b => { const e = hxEmp(), k = b.dataset.k, l = checkList(PAYR, k)[Number(b.dataset.i)]; if (e && l) await op('hr.toggleCheck', { id: e.id, kind: k, label: l, done: b.checked }, 'Saved'); },
  hxFeAdd: () => { ui.hx.fp.extra.push({ label: '', amount: '' }); render(); },
  hxFeDel: b => { ui.hx.fp.extra.splice(Number(b.dataset.i), 1); render(); },
  hxSaveFinal: async () => { const e = hxEmp(); if (e) await op('hr.saveFinal', { id: e.id, convertLeave: ui.hx.fp.convert, extra: ui.hx.fp.extra.map(x => ({ label: x.label, amount: Math.round(Number(String(x.amount).replace(/,/g, '')) * 100) || 0 })) }, 'Final pay worksheet saved'); },
  hxPrintFinal: () => { const e = hxEmp(); if (e) hxPrintFinal(e); },
  hxPrintCoe: () => { const e = hxEmp(); if (e) hxPrintCoe(e); },
  hxFinish: async () => { const e = hxEmp(); if (e && await op('hr.finishSep', { id: e.id }, e.name + ' is now inactive')) { ui.hx.prof = null; render(); } },
  hxCancelSep: async () => { const e = hxEmp(); if (e) await op('hr.cancelSep', { id: e.id }, 'Separation cancelled'); },
  hxPolNew: () => { ui.hx.pol = { id: '', title: '', body: '', newVersion: false }; ui.err = ''; render(); },
  hxPolEdit: b => { const p = (PAYR.policies || []).find(x => x.id === b.dataset.id); if (p) { ui.hx.pol = { id: p.id, title: p.title, body: p.body, newVersion: false }; ui.err = ''; render(); } },
  hxPolCancel: () => { ui.hx.pol = null; ui.err = ''; render(); },
  hxPolDel: b => { if (window.confirmDialog) return; ui.hx.delId = ui.hx.delId === b.dataset.id ? '' : b.dataset.id; if (ui.hx.delId) { render(); toast('Press Delete again to remove the policy and its sign-offs'); } else op('hr.deletePolicy', { id: b.dataset.id }, 'Policy deleted'); },
  hxAck: async b => { await hrOp('hr.ackPolicy', { id: b.dataset.id }, 'Thank you. Signed off.'); },
  hxCalNow: () => { ui.hx.cal = today.slice(0, 7); render(); },
  hxShAdd: () => { ui.hx.shifts.push({ id: '', name: '', start: '', end: '', rest: '0' }); render(); },
  hxShDel: b => { ui.hx.shifts.splice(Number(b.dataset.i), 1); render(); },
  hxDashXlsx: () => hxDashXlsx(),
  hxBank: () => hxBankXlsx(ui.hx.bk || (PAYR.runs.filter(r => r.status === 'posted').sort((a, b) => b.payDate.localeCompare(a.payDate))[0] || {}).id),
  hxRemit: () => hxRemitXlsx(ui.hx.rm), hx1601: () => hx1601Xlsx(ui.hx.rm), hxAlpha: () => hxAlphalistXlsx(ui.hx.rm.slice(0, 4)),
  printDtr: () => hxPrintDtr(),
};
const HRX_FORMS = {
  hxProf: async () => { const e = hxEmp(); if (e && await op('hr.saveProfile', Object.assign({ id: e.id }, ui.hx.prof), 'Saved')) ui.hx.prof = null; },
  hxSep: async () => { const e = hxEmp(), f = ui.hx.sep; if (e && await op('hr.startSep', { id: e.id, date: f.date, kind: f.kind, reason: f.reason, noticeDate: f.notice }, 'Separation recorded')) ui.hx.sep = null; },
  hxPol: async () => { const f = ui.hx.pol; if (await op('hr.savePolicy', { id: f.id, title: f.title, body: f.body, newVersion: !!f.newVersion }, 'Policy saved')) ui.hx.pol = null; },
  hxShifts: async () => { if (await op('hr.saveShifts', { shifts: ui.hx.shifts.map(s => ({ id: s.id, name: s.name, start: s.start, end: s.end, restDays: String(s.rest || '').split(',').map(x => x.trim()).filter(Boolean) })) }, 'Shifts saved')) ui.hx.shifts = null; },
  hxLeave: async () => { const f = ui.hx.ls, benefit = {}; f.ben.forEach(b => { benefit[b.k] = { days: Number(b.days), paid: !!b.paid }; }); const a = await op('hr.saveNd', { on: f.nd, pct: Number(f.pct) }, 'Saved'); if (a && await op('hr.saveLeavePolicy', { carryMax: Number(f.carry), benefit }, 'Saved')) ui.hx.ls = null; },
  hxChecks: async () => { if (await op('hr.saveChecklists', ui.hx.cl, 'Checklists saved')) ui.hx.cl = null; },
};

/* ---------- Registration ---------- */
(function () {
  const TABS = [['hrdash', 'HR overview', 'chart'], ['people', 'People', 'people'], ['leavecal', 'Leave calendar', 'flag'], ['policies', 'Policies', 'book']];
  TABS.forEach(t => { AREA_TABS.hr.push(t[0]); });
  NAV_HR[0][1].splice(0, 0, TABS[0], TABS[1]); NAV_HR[0][1].splice(4, 0, TABS[2], TABS[3]);
  Object.assign(VIEWS, { hrdash: viewHrDash, people: viewPeople, leavecal: viewLeaveCal, policies: viewPolicies });
  Object.assign(ACTIONS, HRX_ACTIONS); Object.assign(FORMS, HRX_FORMS);
  const wrap = (k, f) => { const o = VIEWS[k]; VIEWS[k] = () => o() + f(); };
  wrap('timeset', () => (canPayroll() && PAYR ? hxSettingsHTML() : ''));
  wrap('myinfo', () => hxMyPolicies() + hxMyBenefits());
  wrap('myleave', () => hxMyBenefits());
  wrap('payroll', () => (canPayroll() && PAYR && ui.pay.sub === 'remit' ? hxOutputsHTML() : ''));
  wrap('timerec', () => (canPayroll() && PAYR && PAYR.employees.some(e => e.id === ui.hr.emp) ? '<div class="row" style="margin-top:12px"><button class="btn ghost" data-act="printDtr">Print daily time record</button></div>' : ''));
  const g0 = go; go = function (tab) { g0(tab); if (['people', 'hrdash', 'leavecal', 'policies'].includes(tab) && canPayroll()) refreshPayroll().then(render).catch(fail); };
})();
