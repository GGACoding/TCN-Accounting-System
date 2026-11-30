/* ===== Print invoices and bills, statements of account, recurring transactions, Find, and reclassifying ===== */
ui.fq = ''; ui.rp = null; ui.rc = null;

/* ---- Printing an invoice or bill ---- */
function docPrintHTML(d) {
  const st = S.settings, inv = d.kind === 'invoice', pt = S.parties.find(p => p.id === d.partyId) || {};
  const lines = d.lines.map(l => `<tr><td>${esc(l.desc || '')}</td><td class="num">${qtyFmt(l.qty)}${l.unit ? ' ' + esc(l.unit) : ''}</td><td class="num">${num(l.price)}</td><td>${l.vat === 'vat' ? 'VAT' : l.vat === 'zero' ? 'Zero-rated' : 'Exempt'}</td><td class="num">${num(l.net)}</td></tr>`).join('');
  const bal = docBalance(d);
  return `<div class="payslip"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><div><h2>${esc(st.name)}</h2><div>${esc(st.address || '')}${st.tin ? '<br>TIN ' + esc(st.tin) : ''}${st.vatRegistered ? '<br>VAT registered' : ''}</div></div>
    <div style="text-align:right"><h2>${inv ? 'Sales invoice' : 'Supplier bill'}</h2><div><b>${esc(d.number)}</b></div><div>Date ${fmtDate(d.date)}</div>${d.due ? `<div>Due ${fmtDate(d.due)}</div>` : ''}${d.ref ? `<div>Ref ${esc(d.ref)}</div>` : ''}</div></div>
    <p><b>${inv ? 'Sold to' : 'Supplier'}:</b> ${esc(d.party)}${d.tin ? ' · TIN ' + esc(d.tin) : ''}${pt.address ? '<br>' + esc(pt.address) : ''}${pt.phone || pt.email ? '<br>' + esc([pt.phone, pt.email].filter(Boolean).join(' · ')) : ''}${d.fx ? '<br>Currency ' + esc(d.fx.cur) + ' at ' + Number(d.fx.rate) + ' pesos. Document total ' + esc(d.fx.cur) + ' ' + num(d.fx.total) : ''}${d.replaces ? '<br>Replaces cancelled ' + esc(d.replaces) : ''}${d.poNo ? '<br>PO no. ' + esc(d.poNo) : ''}${d.project ? '<br>Project: ' + esc(d.project) : ''}</p>
    <table><thead><tr><th>Description</th><th class="r">Qty</th><th class="r">Unit price</th><th>Tax</th><th class="r">Amount</th></tr></thead><tbody>${lines}
    ${d.vatable ? `<tr class="sub"><td colspan="4">VATable ${inv ? 'sales' : 'purchases'}</td><td class="num">${num(d.vatable)}</td></tr>` : ''}
    ${d.zero ? `<tr><td colspan="4">Zero-rated</td><td class="num">${num(d.zero)}</td></tr>` : ''}${d.exempt ? `<tr><td colspan="4">VAT-exempt / non-VAT</td><td class="num">${num(d.exempt)}</td></tr>` : ''}
    ${st.vatRegistered ? `<tr><td colspan="4">VAT ${vatTag(d)}</td><td class="num">${num(d.vat)}</td></tr>` : ''}
    <tr class="grand"><td colspan="4">Total${d.vatMode === 'inclusive' ? ' (VAT included)' : ''}</td><td class="num">${num(d.total)}</td></tr>
    ${d.ewt ? `<tr><td colspan="4">Less tax withheld (${d.ewtRate}%)</td><td class="num">(${num(d.ewt)})</td></tr>` : ''}
    ${d.credited ? `<tr><td colspan="4">Less credits</td><td class="num">(${num(d.credited)})</td></tr>` : ''}
    ${d.paid ? `<tr><td colspan="4">Less payments</td><td class="num">(${num(d.paid)})</td></tr>` : ''}
    <tr class="sub"><td colspan="4">Balance due</td><td class="num">${num(bal)}</td></tr></tbody></table>
    <p style="margin-top:26px;font-size:12px">${inv ? 'This is a billing copy of the invoice. An official sales invoice must come from your BIR-registered invoicing system or authorized printer, so confirm with your accountant before giving this to a customer as your official invoice.' : 'Copy of the supplier bill as recorded in the books.'}</p></div>`;
}

/* ---- Statement of account for a customer (or what is owed to a supplier) ---- */
function statementAccountHTML(st) {
  const s = S.settings, inv = st.kind === 'invoice', B = [['current', 'Not yet due'], ['d30', '1 to 30 days'], ['d60', '31 to 60'], ['d90', '61 to 90'], ['over', 'Over 90']];
  return `<div class="payslip"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><div><h2>${esc(s.name)}</h2><div>${esc(s.address || '')}${s.tin ? '<br>TIN ' + esc(s.tin) : ''}</div></div>
    <div style="text-align:right"><h2>Statement of account</h2><div>As of ${fmtDate(st.asOf)}</div></div></div>
    <p><b>${inv ? 'Customer' : 'Supplier'}:</b> ${esc(st.party)}</p>
    ${st.rows.length ? `<table><thead><tr><th>${inv ? 'Invoice' : 'Bill'}</th><th>Date</th><th>Due</th><th>Project</th><th class="r">Amount</th><th class="r">Balance</th></tr></thead><tbody>
    ${st.rows.map(r => `<tr><td>${esc(r.number)}${r.ref ? ' <span style="color:#555">(' + esc(r.ref) + ')</span>' : ''}</td><td>${fmtDate(r.date)}</td><td>${fmtDate(r.due)}${r.late ? ' · ' + r.late + ' days late' : ''}</td><td>${esc(r.project)}</td><td class="num">${num(r.total)}</td><td class="num">${num(r.balance)}</td></tr>`).join('')}
    <tr class="grand"><td colspan="5">Total ${inv ? 'due from you' : 'we owe'}</td><td class="num">${num(st.total.all)}</td></tr></tbody></table>
    <table style="margin-top:14px"><thead><tr>${B.map(b => `<th class="r">${b[1]}</th>`).join('')}</tr></thead><tbody><tr>${B.map(b => `<td class="num">${num(st.total[b[0]])}</td>`).join('')}</tr></tbody></table>
    <p style="margin-top:18px;font-size:12px">${inv ? 'Please send us your payment details, or let us know if there is anything we should check. If you have already paid, please disregard this statement and send us the proof of payment.' : ''}</p>` : '<p>Nothing is outstanding. Thank you.</p>'}</div>`;
}

/* ---- Repeat (memorized) transactions ---- */
function payloadFromDoc(d) { return { party: d.party, tin: d.tin || '', ref: '', project: d.project || '', cc: d.cc || '', vatMode: d.vatMode, vatAdj: d.vatAdj || 'auto', vatPct: d.vatPct == null ? '' : d.vatPct, vatAmt: d.vatAmt || 0, ewtRate: d.ewtRate || 0, wh: d.wh || '', items: d.lines.map(l => ({ itemId: l.itemId, desc: l.desc, qty: l.qty, price: l.price, vat: l.vat, account: l.account })) }; }
function payloadFromEntry(e) { return { memo: e.memo, ref: e.ref || '', project: e.project || '', cc: e.cc || '', lines: e.lines.map(l => ({ acct: l.acct, debit: l.debit, credit: l.credit, cc: l.cc || '' })) }; }
function repeatForm(srcType, id) {
  const f = ui.rp; if (!f || f.src !== srcType || f.srcId !== id) return '';
  return `<form class="panel stack" data-form="repeat" novalidate style="box-shadow:none"><h3>Repeat this ${f.kind === 'journal' ? 'journal entry' : f.kind === 'invoice' ? 'invoice' : 'bill'}</h3>
    <p class="muted small" style="margin:0">It is created again on the dates below. Nothing posts by itself: when one is due you will see it on the Overview and on the Recurring page, and you create it with one click.</p>
    <div class="grid2"><label class="f" for="rp-name">Name<input id="rp-name" value="${esc(f.name)}" data-bind="rp.name"></label>
    <label class="f" for="rp-every">How often<select id="rp-every" data-bind="rp.every">${Object.entries(RECUR_EVERY).map(([k, v]) => `<option value="${k}" ${f.every === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="f" for="rp-next">Next one is dated<input id="rp-next" type="date" value="${f.next}" data-bind="rp.next"></label>
    <label class="f" for="rp-end">Stop after (optional)<input id="rp-end" type="date" value="${f.end}" data-bind="rp.end"></label>
    ${f.kind === 'journal' ? '' : `<label class="f" for="rp-due">Payment due after (days)<input id="rp-due" class="mono" inputmode="numeric" value="${esc(f.dueDays)}" data-bind="rp.dueDays"></label>`}</div>
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
    <div class="row"><button class="btn sm" type="submit">Save repeat</button><button type="button" class="btn ghost sm" data-act="closeRp">Cancel</button></div></form>`;
}
function viewRecurring() {
  const list = (S.recurring || []).slice().sort((a, b) => (b.active - a.active) || a.next.localeCompare(b.next)), due = recurringDue(S, today);
  const ed = ui.rp && ui.rp.src === 'edit';
  return `<div class="pagehead"><div><h1>Recurring</h1><p>Rent, retainers and other things that repeat. Make one from any invoice, bill or journal entry with its Repeat button, and create each one when it falls due.</p></div></div>
  ${due.length ? `<div class="banner"><p><b>${due.length} ${due.length === 1 ? 'repeat is' : 'repeats are'} due.</b> Creating them posts the invoices, bills and entries dated on their schedule.</p>${can('staff') ? `<button class="btn sm" data-act="runDue">Create all due</button>` : ''}</div>` : ''}
  ${ed ? repeatForm('edit', ui.rp.srcId) : ''}
  <section class="panel" style="padding:8px 0"><div class="tblbox"><table style="min-width:640px"><thead><tr><th>Name</th><th>Type</th><th>Repeats</th><th>Next</th><th class="r">Amount</th><th></th></tr></thead><tbody>
  ${list.map(r => { const amt = r.kind === 'journal' ? r.payload.lines.reduce((n, l) => n + l.debit, 0) : calcDoc(S, Object.assign({ kind: r.kind }, r.payload), 'nostock').total; const isDue = r.active && r.next <= today;
    return `<tr><td class="acct"><b>${esc(r.name)}</b>${r.payload.project ? ` <span class="chip acc">${esc(r.payload.project)}</span>` : ''}<div class="muted small">${r.last ? 'Last created ' + fmtDate(r.last) + ' · ' : ''}${r.count} created${r.end ? ' · stops ' + fmtDate(r.end) : ''}</div></td>
      <td>${{ invoice: 'Invoice', bill: 'Bill', journal: 'Journal entry' }[r.kind]}</td><td>${RECUR_EVERY[r.every]}</td><td>${fmtDate(r.next)} ${isDue ? '<span class="chip bad">Due</span>' : !r.active ? '<span class="chip">Paused</span>' : ''}</td><td class="num">${num(amt)}</td>
      <td>${can('staff') ? `<div class="row" style="flex-wrap:nowrap">${isDue ? `<button class="btn sm" data-act="runOne" data-id="${r.id}">Create now</button>` : ''}<button class="btn ghost sm" data-act="editRp" data-id="${r.id}">Edit</button><button class="btn ghost sm" data-act="pauseRp" data-id="${r.id}">${r.active ? 'Pause' : 'Resume'}</button><button class="btn ghost sm" data-act="delRp" data-id="${r.id}">Remove</button></div>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="6"><div class="empty">Nothing repeats yet. Open an invoice, bill or journal entry and choose Repeat.</div></td></tr>'}
  </tbody></table></div></section>`;
}

/* ---- Reclassify ---- */
function reclassForm(type, id) {
  const f = ui.rc; if (!f || f.type !== type || f.id !== id) return '';
  return `<form class="panel stack" data-form="reclass" novalidate style="box-shadow:none"><h3>Move to another project or cost center</h3>
    <p class="muted small" style="margin:0">Amounts and accounts do not change, so nothing is reversed. The project and cost center are updated on this record and its related entries, and the change is kept in the audit log. Closed periods cannot be changed.</p>
    <div class="grid2"><label class="f" for="rc-project">Project<input id="rc-project" list="dl-rc-projects" value="${esc(f.project)}" data-bind="rc.project" placeholder="Leave empty for none"></label>${dl('dl-rc-projects', projectNames(S))}
    ${ccSel('rc-cc', 'rc.cc', f.cc)}</div>
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
    <div class="row"><button class="btn sm" type="submit">Save change</button><button type="button" class="btn ghost sm" data-act="closeRc">Cancel</button></div></form>`;
}
const moreBtns = (srcType, r, canRepeat) => can('staff') ? `<div class="row">${canRepeat ? `<button class="btn ghost sm" data-act="openRp" data-t="${srcType}" data-id="${r.id}">Repeat…</button>` : ''}<button class="btn ghost sm" data-act="openRc" data-t="${srcType}" data-id="${r.id}">Change project or cost center…</button></div>` : '';

/* ---- Find ---- */
function findResults(q) {
  const has = (...v) => v.join(' ').toLowerCase().includes(q);
  const cap = (a) => a.slice(0, 12);
  return {
    docs: cap(S.docs.filter(d => has(d.number, d.party, d.ref, d.project, d.tin || '', d.lines.map(l => l.desc).join(' ')))),
    orders: cap(S.orders.filter(o => has(o.number, o.party, o.project, o.invoiceNo || '', o.lines.map(l => l.desc).join(' ')))),
    entries: cap(S.entries.filter(e => has(e.no, e.memo, e.ref, e.project))),
    parties: cap(S.parties.filter(p => has(p.name, p.tin || '', p.address || ''))),
    items: cap(S.items.filter(i => has(i.name, i.sku || '', i.brand || ''))),
    projects: cap(projectNames(S).filter(n => has(n))),
  };
}
function viewFind() {
  const q = ui.fq.trim().toLowerCase(), R = q.length >= 2 ? findResults(q) : null;
  const sec = (title, rows) => rows.length ? `<section class="panel stack"><h2>${title}</h2>${rows.join('')}</section>` : '';
  const row = (act, attrs, main, sub, right) => `<button class="link" style="text-decoration:none;color:inherit;display:flex;justify-content:space-between;gap:12px;width:100%;padding:6px 0;border-bottom:1px solid var(--rule)" data-act="${act}" ${attrs}><span style="min-width:0"><b>${main}</b><div class="muted small" style="overflow-wrap:anywhere">${sub}</div></span>${right ? `<span class="num">${right}</span>` : ''}</button>`;
  const total = R ? Object.values(R).reduce((n, a) => n + a.length, 0) : 0;
  return `<div class="pagehead"><div><h1>Find</h1><p>Search invoices, bills, quotations, journal entries, contacts, items and projects in one place.</p></div></div>
  <label class="f" for="fq">Search<input id="fq" type="search" autofocus placeholder="A name, number, TIN, project or description" value="${esc(ui.fq)}" data-bind="fq" data-rerender="1"></label>
  ${!R ? '<div class="empty">Type at least two letters.</div>' : !total ? '<div class="empty">Nothing found. Try a shorter word.</div>' : `
  ${sec('Invoices and bills', R.docs.map(d => row('findGo', `data-k="doc" data-v="${esc(d.number)}" data-kind="${d.kind}"`, esc(d.number) + ' ' + statusChip(d), esc(d.party) + ' · ' + fmtDate(d.date) + (d.project ? ' · ' + esc(d.project) : ''), num(d.total))))}
  ${sec('Quotations, orders and delivery receipts', R.orders.map(o => row('findGo', `data-k="order" data-v="${o.id}" data-kind="${o.kind}"`, esc(o.number), esc(o.party) + ' · ' + fmtDate(o.date) + (o.project ? ' · ' + esc(o.project) : ''), o.kind === 'dr' ? '' : num(o.total))))}
  ${sec('Journal entries', R.entries.map(e => row('findGo', `data-k="entry" data-v="${esc(e.no)}"`, esc(e.no) + ' ' + esc(e.memo || ''), fmtDate(e.date) + (e.project ? ' · ' + esc(e.project) : ''), num(e.lines.reduce((n, l) => n + l.debit, 0)))))}
  ${sec('Customers and suppliers', R.parties.map(p => row('findGo', `data-k="party" data-v="${esc(p.name)}"`, esc(p.name), (p.tin ? 'TIN ' + esc(p.tin) : 'No TIN') + ' · ' + p.kind, '')))}
  ${sec('Items', R.items.map(i => row('findGo', `data-k="item" data-v="${esc(i.name)}"`, esc(i.name), esc([i.sku, i.brand].filter(Boolean).join(' · ')), '')))}
  ${sec('Projects', R.projects.map(n => row('findGo', `data-k="project" data-v="${esc(n)}"`, esc(n), '', '')))}`}`;
}

const MORE_ACTIONS = {
  printDoc: b => { const d = S.docs.find(x => x.id === b.dataset.id); if (d) printHTML(docPrintHTML(d)); },
  stmt: b => { const p = S.parties.find(x => x.id === b.dataset.id); if (!p) return; const st = statementOfAccount(S, p.name, p.kind === 'supplier' ? 'bill' : 'invoice', today); printHTML(statementAccountHTML(st)); },
  openRp: b => {
    const t = b.dataset.t, id = b.dataset.id; ui.rc = null; ui.err = '';
    if (t === 'doc') { const d = S.docs.find(x => x.id === id); if (!d) return; ui.rp = { src: 'doc', srcId: id, kind: d.kind, name: d.party + ' · monthly', every: 'month', next: nextOccurrence(d.date, 'month'), end: '', dueDays: d.due ? Math.max(0, daysBetween(d.date, d.due)) : 0 }; }
    else { const e = S.entries.find(x => x.id === id); if (!e) return; ui.rp = { src: 'entry', srcId: id, kind: 'journal', name: (e.memo || 'Journal entry') + ' · monthly', every: 'month', next: nextOccurrence(e.date, 'month'), end: '', dueDays: 0 }; }
    ui.expand[id] = true; render();
  },
  closeRp: () => { ui.rp = null; ui.err = ''; render(); },
  editRp: b => { const r = S.recurring.find(x => x.id === b.dataset.id); if (!r) return; ui.err = ''; ui.rp = { src: 'edit', srcId: r.id, kind: r.kind, name: r.name, every: r.every, next: r.next, end: r.end || '', dueDays: r.dueDays || 0 }; render(); window.scrollTo(0, 0); },
  pauseRp: async b => { const r = S.recurring.find(x => x.id === b.dataset.id); if (r) await op('saveRecurring', { id: r.id, name: r.name, kind: r.kind, every: r.every, next: r.next, end: r.end, dueDays: r.dueDays, active: !r.active, payload: r.payload }, r.active ? 'Paused' : 'Resumed'); },
  delRp: async b => { await op('deleteRecurring', { id: b.dataset.id }, 'Removed'); },
  runOne: async b => { await op('runRecurring', { id: b.dataset.id, today }, 'Created'); },
  runDue: async () => {
    let n = 0;
    for (const t of recurringDue(S, today)) {
      for (let g = 0; g < 24; g++) {
        const cur = S.recurring.find(r => r.id === t.id); if (!cur || !cur.active || cur.next > today || (cur.end && cur.next > cur.end)) break;
        if (!(await op('runRecurring', { id: t.id, today }, 'Created'))) { if (n) toast(n + ' created before the problem'); return; }
        n++;
      }
    }
    toast(n + (n === 1 ? ' created' : ' created in total'));
  },
  openRc: b => {
    const t = b.dataset.t, id = b.dataset.id; ui.rp = null; ui.err = '';
    const r = t === 'doc' ? S.docs.find(x => x.id === id) : t === 'order' ? S.orders.find(x => x.id === id) : S.entries.find(x => x.id === id);
    if (!r) return; ui.rc = { type: t, id, project: r.project || '', cc: r.cc || '' }; ui.expand[id] = true; render();
  },
  closeRc: () => { ui.rc = null; ui.err = ''; render(); },
  findGo: b => {
    const k = b.dataset.k, v = b.dataset.v, kind = b.dataset.kind;
    if (k === 'doc') { const tab = kind === 'invoice' ? 'sales' : 'purchases'; go(tab); ui.sub[tab] = tab === 'sales' ? 'invoices' : 'bills'; ui.dSearch = v; }
    else if (k === 'order') { const tab = kind === 'po' ? 'purchases' : 'sales'; go(tab); ui.sub[tab] = kind === 'dr' ? 'delivery' : kind === 'so' ? 'sorders' : kind === 'jo' ? 'jorders' : 'orders'; }
    else if (k === 'entry') { go('journal'); ui.jSearch = v; }
    else if (k === 'party') { go('contacts'); ui.cSearch = v; }
    else if (k === 'item') { go('inventory'); ui.invSearch = v; }
    else if (k === 'project') { go('projects'); ui.proj = v; ui.pt = 'all'; }
    render(); window.scrollTo(0, 0);
  },
};
const MORE_FORMS = {
  repeat: async () => {
    const f = ui.rp; let payload;
    if (f.src === 'edit') { const r = S.recurring.find(x => x.id === f.srcId); payload = r.payload; }
    else if (f.src === 'doc') payload = payloadFromDoc(S.docs.find(x => x.id === f.srcId));
    else payload = payloadFromEntry(S.entries.find(x => x.id === f.srcId));
    const cur = f.src === 'edit' ? S.recurring.find(x => x.id === f.srcId) : null;
    if (await op('saveRecurring', { id: cur ? cur.id : '', active: cur ? cur.active : true, name: f.name, kind: f.kind, every: f.every, next: f.next, end: f.end, dueDays: Number(f.dueDays) || 0, payload }, 'Repeat saved')) { ui.rp = null; render(); }
  },
  reclass: async () => { const f = ui.rc; if (await op('reclassify', { type: f.type, id: f.id, project: f.project, cc: f.cc }, 'Project and cost center updated')) { ui.rc = null; render(); } },
};
