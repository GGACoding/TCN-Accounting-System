/* ===== Accrued expenses: book now, reverse later, get reminded to pay ===== */
ui.ac = null; ui.acPay = null;
function newAC() { return { desc: '', party: '', amount: '', date: today, exp: '', liab: (acctByCode(S, '2010') || {}).id || '', reverseOn: addDaysIso(today, 1), due: '', remindDays: '7', project: '', cc: '', revTouched: false }; }
function yearEndAccrual() { const y = Number(today.slice(0, 4)); return { date: (today.slice(5) === '12-31' ? y : y - 1) + '-12-31' }; }
function accrualForm() {
  const f = ui.ac, exps = S.accounts.filter(a => a.type === 'expense' && a.active !== false), liabs = S.accounts.filter(a => a.type === 'liability' && a.active !== false && !controlIds(S).includes(a.id));
  return `<form class="panel stack" data-form="accrual" novalidate><h2>New accrued expense</h2>
    <p class="muted" style="margin:0">Use this for costs that belong to a period but have no bill yet, such as December electricity or an audit fee. It records the expense and the amount owed on the accrual date, then reverses on the date you choose so the real bill or payment later does not count twice.</p>
    <div class="grid2">
      <label class="f" for="ac-desc">What is being accrued<input id="ac-desc" value="${esc(f.desc)}" data-bind="ac.desc" placeholder="Electricity for December" maxlength="120"></label>
      <label class="f" for="ac-party">Payee (optional)<input id="ac-party" list="dl-parties" value="${esc(f.party)}" data-bind="ac.party" autocomplete="off"></label>
      <label class="f" for="ac-amt">Amount<input id="ac-amt" class="mono" inputmode="decimal" value="${esc(f.amount)}" data-bind="ac.amount"></label>
      <label class="f" for="ac-date">Accrual date (end of the period)<input id="ac-date" type="date" value="${f.date}" max="${today}" data-bind="ac.date" data-change="acDate"></label>
      <label class="f" for="ac-exp">Expense account<select id="ac-exp" data-bind="ac.exp"><option value="">Choose account</option>${exps.map(a => `<option value="${a.id}" ${f.exp === a.id ? 'selected' : ''}>${esc(a.code + ' · ' + a.name)}</option>`).join('')}</select></label>
      <label class="f" for="ac-liab">Accrued liability account<select id="ac-liab" data-bind="ac.liab">${liabs.map(a => `<option value="${a.id}" ${f.liab === a.id ? 'selected' : ''}>${esc(a.code + ' · ' + a.name)}</option>`).join('')}</select></label>
      <label class="f" for="ac-rev">Reverse on<input id="ac-rev" type="date" value="${f.reverseOn}" data-bind="ac.reverseOn" data-change="acRev"></label>
      <label class="f" for="ac-due">Payment expected on (optional)<input id="ac-due" type="date" value="${f.due}" data-bind="ac.due"></label>
      <label class="f" for="ac-rem">Remind me this many days before<input id="ac-rem" class="mono" inputmode="numeric" value="${esc(f.remindDays)}" data-bind="ac.remindDays"></label>
      <label class="f" for="ac-proj">Project (optional)<input id="ac-proj" list="dl-ac-proj" value="${esc(f.project)}" data-bind="ac.project"></label>${dl('dl-ac-proj', projectNames(S))}
      ${ccSel('ac-cc', 'ac.cc', f.cc)}
    </div>
    <div class="row"><button type="button" class="btn ghost sm" data-act="acYearEnd">Year-end: accrue on 31 Dec, reverse on 1 Jan</button></div>
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
    <div class="row"><button class="btn" type="submit">Post accrual</button><button type="button" class="btn ghost" data-act="closeAccrual">Cancel</button></div></form>`;
}
const acChip = r => r.status === 'cancelled' ? '<span class="chip">Cancelled</span>' : r.settled ? '<span class="chip good">Paid</span>' : r.reversalId ? '<span class="chip">Reversed</span>' : r.reverseOn <= today ? '<span class="chip warn">Reverse now</span>' : '<span class="chip acc">Accrued</span>';
function viewAccruals() {
  const list = (S.accruals || []).slice().sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no)), due = accrualsDueForReversal(S, today), rem = accrualReminders(S, today), pay = ui.acPay;
  const nm = id => { const a = acctById(S, id); return a ? a.code + ' · ' + a.name : ''; };
  return `<div class="pagehead"><div><h1>Accruals</h1><p>Expenses that belong to a period before the bill arrives. Each one reverses on a date you set, and reminds you when the payment is coming up.</p></div>${can('staff') && !ui.ac ? '<div class="row"><button class="btn" data-act="newAccrual">New accrual</button></div>' : ''}</div>
  ${due.length ? `<div class="banner"><p><b>${due.length} ${due.length === 1 ? 'accrual is' : 'accruals are'} ready to reverse.</b> Reversing posts the opposite entry on its reversal date, so the real bill can be recorded normally.</p>${can('staff') ? '<button class="btn sm" data-act="acReverseAll">Reverse all due</button>' : ''}</div>` : ''}
  ${rem.length ? `<div class="note"><b>Payments to prepare:</b> ${rem.map(x => esc(x.accrual.no) + ' ' + esc(x.accrual.desc) + ' ' + (x.overdue ? '(overdue since ' + fmtDate(x.accrual.due) + ')' : '(due ' + fmtDate(x.accrual.due) + ')')).join('; ')}</div>` : ''}
  ${ui.ac ? accrualForm() : ''}
  <section class="panel" style="padding:8px 0"><div class="tblbox"><table style="min-width:760px"><thead><tr><th>No.</th><th>Accrued</th><th>Reverses</th><th>Payment due</th><th class="r">Amount</th><th>Status</th><th></th></tr></thead><tbody>
  ${list.map(r => `<tr><td class="acct"><b>${esc(r.no)}</b></td><td><div>${esc(r.desc)}</div><div class="muted small">${fmtDate(r.date)} · ${esc(nm(r.exp))}${r.party ? ' · ' + esc(r.party) : ''}${r.project ? ' · ' + esc(r.project) : ''}</div></td><td>${fmtDate(r.reverseOn)}</td><td>${r.due ? fmtDate(r.due) : ''}${r.settled ? `<div class="muted small">paid ${fmtDate(r.settled.date)}${r.settled.ref ? ' · ' + esc(r.settled.ref) : ''}</div>` : ''}</td><td class="num">${num(r.amount)}</td><td>${acChip(r)}</td>
    <td><div class="row" style="flex-wrap:wrap;justify-content:flex-end">${can('staff') && r.status === 'open' && !r.reversalId && r.reverseOn <= today ? `<button class="btn sm" data-act="acReverse" data-id="${r.id}">Reverse</button>` : ''}${can('staff') && r.status !== 'cancelled' && !r.settled ? `<button class="btn ghost sm" data-act="acPayAsk" data-id="${r.id}">Mark paid</button>` : ''}${can('admin') && r.status !== 'cancelled' && !r.reversalId ? `<button class="btn ghost sm" data-act="acCancel" data-id="${r.id}">Cancel</button>` : ''}</div>
    ${pay && pay.id === r.id ? `<form class="row" data-form="accrualPaid" novalidate style="margin-top:.5rem"><input type="date" aria-label="Date paid" value="${pay.date}" data-bind="acPay.date"><input aria-label="Bill or check number" placeholder="Bill or check no. (optional)" value="${esc(pay.ref)}" data-bind="acPay.ref"><button class="btn sm" type="submit">Save</button><button type="button" class="btn ghost sm" data-act="acPayClose">Cancel</button></form>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">No accruals yet. Use New accrual for year-end expenses with no bill yet.</td></tr>'}
  </tbody></table></div></section>
  <p class="muted small">When the real bill arrives, record it on Purchases as usual and then mark the accrual paid. The reversal keeps the expense from being counted twice. Reminders show here and on the Overview.</p>`;
}
const ACR_ACTIONS = {
  newAccrual: () => { ui.err = ''; ui.ac = newAC(); render(); },
  closeAccrual: () => { ui.ac = null; ui.err = ''; render(); },
  acYearEnd: () => { const y = Number(yearEndAccrual().date.slice(0, 4)); ui.ac.date = y + '-12-31'; ui.ac.reverseOn = (y + 1) + '-01-01'; ui.ac.revTouched = true; render(); },
  acReverse: b => op('reverseAccrual', { id: b.dataset.id, today }, 'Accrual reversed'),
  acReverseAll: async () => { for (const r of accrualsDueForReversal(S, today)) { if (!(await op('reverseAccrual', { id: r.id, today }, 'Accrual reversed'))) break; } },
  acPayAsk: b => { ui.err = ''; ui.acPay = { id: b.dataset.id, date: today, ref: '' }; render(); },
  acPayClose: () => { ui.acPay = null; render(); },
  acCancel: b => op('cancelAccrual', { id: b.dataset.id, today }, 'Accrual cancelled'),
};
const ACR_CHANGES = {
  acDate: el => { if (!ui.ac.revTouched) ui.ac.reverseOn = addDaysIso(el.value || today, 1); render(); },
  acRev: () => { ui.ac.revTouched = true; },
};
const ACR_FORMS = {
  accrual: async () => { const f = ui.ac; if (await op('saveAccrual', { desc: f.desc, party: f.party, amount: toCents(f.amount), date: f.date, exp: f.exp, liab: f.liab, reverseOn: f.reverseOn, due: f.due, remindDays: f.remindDays, project: f.project, cc: f.cc, today }, 'Accrual posted')) { ui.ac = null; render(); } },
  accrualPaid: async () => { const f = ui.acPay; if (await op('settleAccrual', { id: f.id, date: f.date, ref: f.ref }, 'Marked as paid')) { ui.acPay = null; render(); } },
};
