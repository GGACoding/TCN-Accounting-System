/* ===== Overview, Sales, Purchases, Inventory, Contacts ===== */
function greeting() {
  const h = new Date().getHours(), first = ME && ME.name ? String(ME.name).split(' ')[0] : '';
  return esc((h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening') + (first ? ', ' + first : ''));
}
function exampleBanner() {
  const c = ui.confirm && ui.confirm.t === 'clear';
  return `<div class="banner"><p><b>Sample data.</b> These figures belong to a made-up business so you can see how everything fits together, including payroll. ${can('admin') ? 'Clear them when you are ready to enter TCN\'s real books.' : 'An administrator will clear them before real use.'}</p>
  ${!can('admin') ? '' : c ? `<div class="row"><button class="btn danger sm" data-act="doClear">Yes, erase everything</button><button class="btn ghost sm" data-act="cancel">Keep it</button></div>` : `<button class="btn sm" data-act="askClear">Clear sample data</button>`}</div>`;
}

function moneyMonths() {
  const [y, m] = today.split('-').map(Number), out = [];
  for (let i = 4; i >= 0; i--) {
    const d = new Date(y, m - 1 - i, 1), ym = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'), last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const r = incomeStatement(S, ym + '-01', ym + '-' + String(last).padStart(2, '0'));
    out.push({ l: d.toLocaleString('en', { month: 'short' }), inn: r.totalRevenue, out: r.totalExpenses });
  }
  return out;
}
/* One bar-chart style for the whole app: red metal "in" bar beside a steel "out" bar per period. items: [{l, a, b, tip}] */
function pairBars(items, aria) {
  const mx = Math.max(1, ...items.map(x => Math.max(x.a, x.b))), h = v => Math.max(v ? 3 : 0, Math.round(Math.max(0, v) / mx * 100));
  return `<div class="bars" role="img" aria-label="${esc(aria)}">${items.map(x => `<div class="bcol" title="${esc(x.tip)}"><div class="bar in" style="height:${h(x.a)}%"></div><div class="bar out" style="height:${h(x.b)}%"></div></div>`).join('')}</div>
    <div class="blabels">${items.map(x => `<span>${esc(x.l)}</span>`).join('')}</div>`;
}
function moneyCard() {
  const ms = moneyMonths(), mx = Math.max(1, ...ms.map(x => Math.max(x.inn, x.out)));
  const any = ms.some(x => x.inn || x.out), h = v => Math.max(v ? 3 : 0, Math.round(v / mx * 100));
  return `<section class="panel stack moneycard" aria-label="Money in and out"><div class="row" style="justify-content:space-between;align-items:baseline"><h2>Money in and out</h2><span class="legend small muted"><i class="dot in"></i>In <i class="dot out"></i>Out</span></div>
    ${any ? `${pairBars(ms.map(x => ({ l: x.l, a: x.inn, b: x.out, tip: x.l + ': in ' + money(x.inn) + ', out ' + money(x.out) })), 'Revenue and expenses for the last five months')}<div class="small muted">Revenue in and expenses out, by month.</div>` : '<div class="empty">Nothing posted in the last five months.</div>'}</section>`;
}
function recentDocsPanel() {
  const rows = S.docs.filter(d => !d.void && (d.kind === 'invoice' || d.kind === 'bill')).sort((a, b) => b.date.localeCompare(a.date) || String(b.number).localeCompare(String(a.number), undefined, { numeric: true })).slice(0, 6);
  return `<section class="panel stack" aria-label="Recent documents"><div class="row" style="justify-content:space-between"><h2>Recent documents</h2>${can('staff') ? `<div class="row"><button class="btn ghost sm" data-act="quick" data-k="invoice">New invoice</button><button class="btn sm" data-act="quick" data-k="bill">New bill</button></div>` : ''}</div>
    ${rows.length ? `<div class="tblbox"><table style="min-width:520px"><thead><tr><th>No.</th><th>Customer or supplier</th><th>Status</th><th class="num">Total</th></tr></thead><tbody>${rows.map(d => `<tr><td><b>${esc(d.number)}</b></td><td style="overflow-wrap:anywhere">${esc(d.party)}<div class="muted small">${fmtDate(d.date)}</div></td><td>${statusChip(d)}</td><td class="num">${num(d.total)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No invoices or bills yet.</div>'}</section>`;
}
function viewOverview() {
  const D = dashboard(S, today); const T = totalsByAccount(S);
  const cash = cashAccounts().reduce((n, a) => n + natBalance(a, T[a.id]), 0);
  const ar = openBalance(S, 'invoice'), ap = openBalance(S, 'bill');
  const overdue = S.docs.filter(d => d.kind === 'invoice' && docStatus(S, d, today) === 'overdue').reduce((n, d) => n + docBalance(d), 0);
  const ytd = incomeStatement(S, yearStart, today);
  const qStart = today.slice(0, 5) + String(Math.floor((Number(today.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, '0') + '-01';
  const vs = vatSummary(S, qStart, today);
  const stock = stockValuation(S, today).total;
  const due = S.docs.filter(d => !d.void && docBalance(d) > 0).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')).slice(0, 6);
  const recent = S.entries.slice().sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id, undefined, { numeric: true })).slice(0, 6);
  const openBills = S.docs.filter(d => d.kind === 'bill' && !d.void && docBalance(d) > 0).length;
  return `<div class="pagehead"><div><h1>${greeting()}</h1><p>Here is where ${esc(S.settings.name)} stands as of ${fmtDate(today)}.</p></div></div>
  ${S.example ? exampleBanner() : ''}
  <section class="kpis kpis4" aria-label="Key figures">
    <div class="kpi hero"><div class="kbody"><div class="label">Cash and bank</div><div class="v">${money(cash)}</div><div class="s">Across all bank and cash accounts</div></div></div>
    <div class="kpi"><div class="kbody"><div class="label">Customers owe you</div><div class="v">${money(ar)}</div><div class="s ${overdue ? 'warnt' : ''}">${overdue ? money(overdue) + ' overdue' : 'Nothing overdue'}</div></div></div>
    <div class="kpi"><div class="kbody"><div class="label">You owe suppliers</div><div class="v">${money(ap)}</div><div class="s">${openBills} open bill${openBills === 1 ? '' : 's'}</div></div></div>
    <div class="kpi"><div class="kbody"><div class="label">${vs.net >= 0 ? 'VAT payable' : 'VAT excess'}, this quarter</div><div class="v">${money(Math.abs(vs.net))}</div><div class="s">Output ${money(vs.out.vat)} less input ${money(vs.inp.vat)}</div></div></div>
  </section>
  <section class="kpis kpis2" aria-label="More figures">
    <div class="kpi"><div class="kbody"><div class="label">Stock on hand</div><div class="v">${money(stock)}</div><div class="s">${S.items.filter(i => i.active).length} items at cost</div></div></div>
    <div class="kpi"><div class="kbody"><div class="label">Net income, year to date</div><div class="v">${money(ytd.net)}</div><div class="s">Revenue ${money(ytd.totalRevenue)}</div></div></div>
  </section>
  <div class="duo">${todoCard()}${moneyCard()}</div>
  ${can('staff') ? `<section class="quick" aria-label="Quick actions"><button class="btn" data-act="quick" data-k="invoice">New invoice</button><button class="btn ghost" data-act="quick" data-k="bill">New bill</button><button class="btn ghost" data-act="quick" data-k="dep">Receive down payment</button><button class="btn ghost" data-act="quick" data-k="item">New item</button><button class="btn ghost" data-act="quick" data-k="entry">Journal entry</button>${canPayroll() ? '<button class="btn ghost" data-act="quick" data-k="run">Run payroll</button>' : ''}</section>` : ''}
  ${dashAlerts(D)}
  ${S.settings.lockDate ? `<div class="small muted">Books are closed through ${fmtDate(S.settings.lockDate)}.</div>` : ''}
  ${dashPanels(D)}
  ${recentDocsPanel()}
  <div class="grid2" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr))">
    <section class="panel stack"><h2>Collect and pay next</h2>
      ${due.length ? due.map(d => `<div class="row" style="justify-content:space-between;flex-wrap:nowrap;border-bottom:1px solid var(--rule);padding-bottom:8px">
        <div style="min-width:0"><b>${esc(d.number)}</b> ${statusChip(d)}<div class="muted small" style="overflow-wrap:anywhere">${esc(d.party)} · due ${fmtDate(d.due)}</div></div>
        <div class="num">${d.kind === 'invoice' ? '+' : '−'}${num(docBalance(d))}</div></div>`).join('') : '<div class="empty">Nothing outstanding.</div>'}
      <div class="row"><a class="link" href="#sales">Sales</a><a class="link" href="#purchases">Purchases</a></div></section>
    <section class="panel stack"><h2>Latest entries</h2>
      ${recent.length ? recent.map(e => `<div class="row" style="justify-content:space-between;flex-wrap:nowrap;border-bottom:1px solid var(--rule);padding-bottom:8px">
        <div style="min-width:0"><span class="muted small">${fmtDate(e.date)} · ${esc(e.no)}</span><div style="overflow-wrap:anywhere">${esc(e.memo || '(no description)')}</div></div>
        <div class="num">${num(e.lines.reduce((n, l) => n + l.debit, 0))}</div></div>`).join('') : '<div class="empty">No entries yet. Post the first one in the journal.</div>'}
      <a class="link" href="#journal">Open the journal</a></section>
  </div>`;
}

/* ---- Invoices and bills ---- */
function newLine() { return { itemId: '', desc: '', qty: '1', price: '', vat: 'vat', account: '', tn: '' }; }
const ord2 = k => k === 'quote' || k === 'po' || k === 'so' || k === 'jo';
const vatTag = o => o.vatAdj === 'percent' ? o.vatPct + '% (as entered)' : o.vatAdj === 'amount' ? 'as entered' : S.settings.vatRate + '%';
function newDF(kind) { return { kind, id: '', vatAdj: 'auto', vatPct: '', vatAmt: '', notes: '', party: '', tin: '', number: '', ref: '', date: today, due: addDays(today, 30), project: '', vatMode: 'exclusive', ewtRate: '0', atc: '', wh: '', payNow: false, payAcct: '', payRef: '', cc: '', poNo: '', allowDup: false, cur: 'PHP', rate: '', items: [newLine()] }; }
function dfParams() {
  const f = ui.df;
  return { kind: f.kind, id: f.id || '', notes: f.notes || '', party: f.party, tin: f.tin, number: f.number, ref: f.ref, date: f.date, due: f.due, project: f.project, fromId: f.fromId || '', vatMode: f.vatMode, vatAdj: ord2(f.kind) ? 'auto' : f.vatAdj, vatPct: f.vatPct, vatAmt: toCents(f.vatAmt || 0), ewtRate: Number(f.ewtRate) || 0, atc: (f.atc || '').trim().toUpperCase(), wh: f.wh || '', cc: f.cc || '', poNo: f.poNo || '', cur: f.cur || 'PHP', rate: Number(f.rate) || 0, allowDup: !!f.allowDup, replaces: f.replaces || '', reason: f.reason || '', payAccount: f.payNow && (!f.cur || f.cur === 'PHP') && !f.id && (f.kind === 'invoice' || f.kind === 'bill') ? f.payAcct : '', payRef: f.payNow ? f.payRef : '',
    items: f.items.map(i => ({ itemId: i.itemId || null, desc: i.desc, qty: i.qty, price: toCents(i.price), vat: i.vat, account: i.account, tracking: ord2(f.kind) ? undefined : trackParseFor(i.itemId, i.tn, Number(i.qty) || 0) })) };
}
function lineAmount(l) { return rnd(q3(Number(l.qty) || 0) * toCents(l.price)); }
function docTotalsHTML() {
  const c = calcDoc(S, dfParams(), false), inv = isSale(ui.df.kind), on = S.settings.vatRegistered;
  const r = (a, b, cls) => `<span class="${cls || ''}">${a}</span><span class="num ${cls || ''}">${b}</span>`;
  let h = '';
  if (on) { h += r('VATable ' + (inv ? 'sales' : 'purchases'), num(c.vatable)); if (c.zero) h += r('Zero-rated', num(c.zero)); if (c.exempt) h += r('VAT-exempt', num(c.exempt)); h += r('VAT ' + vatTag(c), num(c.vat)); }
  h += r('Total' + (ui.df.cur && ui.df.cur !== 'PHP' ? ' (' + ui.df.cur + ')' : ''), num(c.total), 't');
  if (ui.df.cur && ui.df.cur !== 'PHP' && Number(ui.df.rate) > 0) h += r('Peso equivalent at ' + Number(ui.df.rate), num(rnd(c.total * Number(ui.df.rate))));
  if (!inv && c.ewt) { h += r('Less: tax withheld (' + c.ewtRate + '%)', '(' + num(c.ewt) + ')'); h += r('Net payable to supplier', num(c.due), 't'); }
  return h;
}
function updateDocPreview() {
  const el = document.getElementById('dtot'); if (el) el.innerHTML = docTotalsHTML();
  const inv = isSale(ui.df.kind);
  ui.df.items.forEach((l, i) => {
    const a = document.getElementById('df-amt-' + i); if (a) a.textContent = num(lineAmount(l));
    const h = document.getElementById('df-hint-' + i); if (h && inv) h.innerHTML = stockHint(l);
  });
}
function stockHint(l) {
  const it = S.items.find(x => x.id === l.itemId); if (!it) return '';
  const wh = ui.df && ui.df.wh || DEFAULT_WH, on = whStock(S, it.id, wh), q = Number(l.qty) || 0, where = multiWh() ? ' in ' + esc(whName(S, wh)) : '';
  return q > on + 1e-9 ? `<span style="color:var(--bad)">Only ${qtyFmt(on)} ${esc(it.unit)} on hand${where}. Record the purchase first${multiWh() ? ' or pick another warehouse' : ''}.</span>` : `On hand${where}: ${qtyFmt(on)} ${esc(it.unit)}`;
}
function billAccounts() { const ctl = controlIds(S); return S.accounts.filter(a => !ctl.includes(a.id) && (a.type === 'expense' || /^(14|15|132)/.test(a.code))); }
function docForm(kind) {
  const f = ui.df, inv = isSale(kind), on = S.settings.vatRegistered, ord = ord2(kind);
  const NAME = { invoice: 'sales invoice', bill: 'bill', quote: 'quotation', so: 'sales order', jo: 'job order', po: 'purchase order' }[kind];
  const parties = S.parties.filter(p => p.kind === (inv ? 'customer' : 'supplier') || p.kind === 'both').map(p => p.name);
  const items = S.items.filter(i => i.active);
  const accts = inv ? S.accounts.filter(a => a.type === 'revenue') : billAccounts();
  return `<form class="panel stack" data-form="doc" novalidate>
    <h2>${f.id ? 'Edit' : f.replaces ? 'Replacement for ' + esc(f.replacesNo) : 'New'} ${NAME}</h2>
    ${f.replaces ? `<div class="note">Saving this ${NAME} cancels <b>${esc(f.replacesNo)}</b> if it is still active and links the two. The cancelled number stays on record and is never reused. A new number is assigned.<label class="f" for="df-reason" style="margin-top:.5rem">Reason for the replacement<input id="df-reason" value="${esc(f.reason || '')}" data-bind="df.reason" placeholder="e.g. wrong customer name or TIN"></label></div>` : ''}
    <div class="grid2">
      <label class="f" for="df-party">${inv ? 'Customer' : 'Supplier'}<input id="df-party" list="dl-parties" value="${esc(f.party)}" data-bind="df.party" autocomplete="off"></label>
      <label class="f" for="df-tin">TIN (optional)<input id="df-tin" value="${esc(f.tin)}" data-bind="df.tin" placeholder="000-000-000-000" autocomplete="off"></label>
      <label class="f" for="df-number">${NAME[0].toUpperCase() + NAME.slice(1)} number (optional)<input id="df-number" value="${esc(f.number)}" data-bind="df.number" placeholder="Automatic" ${f.id ? 'disabled' : ''}></label>
      ${ord || f.id ? '' : `<label class="f" for="df-cur">Currency<select id="df-cur" data-bind="df.cur" data-rerender="1"><option value="PHP">PHP · Philippine peso</option>${Object.keys(CURRENCIES).map(k => `<option value="${k}" ${f.cur === k ? 'selected' : ''}>${k} · ${esc(CURRENCIES[k])}</option>`).join('')}</select></label>${f.cur && f.cur !== 'PHP' ? `<label class="f" for="df-rate">Exchange rate (pesos for 1 ${esc(f.cur)})<input id="df-rate" class="mono" inputmode="decimal" value="${esc(f.rate)}" data-bind="df.rate" placeholder="58.0000"></label>` : ''}`}
      ${kind !== 'bill' ? '' : `<label class="f" for="df-po">PO number (optional)<input id="df-po" list="dl-pos" value="${esc(f.poNo || '')}" data-bind="df.poNo" autocomplete="off"><datalist id="dl-pos">${S.orders.filter(o => o.kind === 'po').map(o => `<option value="${esc(o.number)}">`).join('')}</datalist></label>`}
      ${kind !== 'bill' ? '' : `<label class="f" for="df-ref">Supplier's invoice number<input id="df-ref" value="${esc(f.ref)}" data-bind="df.ref"></label>`}
      <label class="f" for="df-date">Date<input id="df-date" type="date" value="${esc(f.date)}" data-bind="df.date"></label>
      <label class="f" for="df-due">${kind === 'quote' ? 'Valid until' : kind === 'po' ? 'Expected delivery' : kind === 'so' ? 'Delivery date' : kind === 'jo' ? 'Target completion' : 'Due date'}<input id="df-due" type="date" value="${esc(f.due)}" data-bind="df.due"></label>
      <label class="f" for="df-project">Project (optional)<input id="df-project" list="dl-projects" value="${esc(f.project)}" data-bind="df.project" placeholder="Client or fit-out name" autocomplete="off"></label>
      ${ccSel('df-cc', 'df.cc', f.cc)}
      ${!ord && multiWh() ? whSel('df-wh', 'df.wh', f.wh, { label: inv ? 'Take stock from' : 'Receive stock into', change: 'dfWh' }) : ''}
      ${on ? `<label class="f" for="df-vatmode">Prices<select id="df-vatmode" data-bind="df.vatMode"><option value="exclusive" ${f.vatMode === 'exclusive' ? 'selected' : ''}>Exclude VAT (VAT added on top)</option><option value="inclusive" ${f.vatMode === 'inclusive' ? 'selected' : ''}>Include VAT</option></select></label>` : ''}
      ${on && !ord ? `<label class="f" for="df-vatadj">VAT amount<select id="df-vatadj" data-bind="df.vatAdj" data-rerender="1"><option value="auto" ${f.vatAdj === 'auto' ? 'selected' : ''}>Automatic (${S.settings.vatRate}%)</option><option value="percent" ${f.vatAdj === 'percent' ? 'selected' : ''}>Enter a percentage</option><option value="amount" ${f.vatAdj === 'amount' ? 'selected' : ''}>Enter the exact amount</option></select></label>${f.vatAdj === 'percent' ? `<label class="f" for="df-vatpct">VAT rate (%)<input id="df-vatpct" class="mono" inputmode="decimal" value="${esc(f.vatPct)}" data-bind="df.vatPct" data-rerender="1" placeholder="e.g. 5"></label>` : f.vatAdj === 'amount' ? `<label class="f" for="df-vatamt">VAT, exactly as on the ${inv ? 'invoice' : 'supplier invoice'}<input id="df-vatamt" class="mono" inputmode="decimal" value="${esc(f.vatAmt)}" data-bind="df.vatAmt" data-rerender="1" placeholder="0.00"></label>` : ''}` : ''}
      ${inv ? '' : `<label class="f" for="df-ewt">Tax withheld from supplier (EWT)<select id="df-ewt" data-bind="df.ewtRate" data-update="1">${EWT_PRESETS.map(([r, l]) => `<option value="${r}" ${String(f.ewtRate) === String(r) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>${Number(f.ewtRate) > 0 ? `<label class="f" for="df-atc">ATC code (for BIR Form 2307)<input id="df-atc" list="atc-list" value="${esc(f.atc || '')}" data-bind="df.atc" placeholder="e.g. WC158" autocomplete="off" maxlength="5"><datalist id="atc-list">${ATC_CODES.map(([c, l]) => `<option value="${c}">${esc(l)}</option>`).join('')}</datalist></label>` : ''}`}
    </div>
    ${ord ? `<label class="f" for="df-notes">Notes shown on the printed document<input id="df-notes" value="${esc(f.notes)}" data-bind="df.notes" placeholder="Terms, delivery, validity…"></label>` : ''}
    ${dl('dl-parties', parties)}${dl('dl-projects', projectNames(S))}
    <div class="stack" style="gap:8px">
      ${f.items.map((l, i) => `<div class="dline">
        <label class="f wide" for="df-it${i}">${inv ? 'Item sold' : 'Item bought'}<select id="df-it${i}" data-bind="df.items.${i}.itemId" data-change="pickItem" data-i="${i}"><option value="">${inv ? 'Service or other (no stock)' : 'Expense or asset (no stock)'}</option>${items.map(x => `<option value="${x.id}" ${l.itemId === x.id ? 'selected' : ''}>${esc(x.sku + ' · ' + x.name)}</option>`).join('')}</select></label>
        ${l.itemId ? '<span class="wide"></span>' : `<label class="f wide" for="df-ac${i}">Account<select id="df-ac${i}" data-bind="df.items.${i}.account">${acctOptions(accts, l.account)}</select></label>`}
        <label class="f wide" for="df-ds${i}">Description<input id="df-ds${i}" value="${esc(l.desc)}" data-bind="df.items.${i}.desc"></label>
        ${(() => { const it = S.items.find(x => x.id === l.itemId); return it && it.track && !ord ? trackBox('df-tn' + i, 'df.items.' + i + '.tn', l.tn, it, f.wh, inv) : ''; })()}
        <label class="f" for="df-q${i}">Qty<input class="mono" id="df-q${i}" inputmode="decimal" value="${esc(l.qty)}" data-bind="df.items.${i}.qty"></label>
        <label class="f" for="df-p${i}">Unit price${f.cur && f.cur !== 'PHP' ? ' (' + f.cur + ')' : ''}<input class="mono" id="df-p${i}" inputmode="decimal" placeholder="0.00" value="${esc(l.price)}" data-bind="df.items.${i}.price"></label>
        ${on ? `<label class="f" for="df-v${i}">VAT<select id="df-v${i}" data-bind="df.items.${i}.vat">${['vat', 'zero', 'exempt'].map(t => `<option value="${t}" ${l.vat === t ? 'selected' : ''}>${esc(vatLabel(t))}</option>`).join('')}</select></label>` : '<span></span>'}
        <div class="amt"><span class="label">Amount</span><div class="num" id="df-amt-${i}"><b>${num(lineAmount(l))}</b></div></div>
        <button type="button" class="btn ghost sm" aria-label="Remove line ${i + 1}" data-act="delDItem" data-i="${i}" ${f.items.length <= 1 ? 'disabled' : ''}>×</button>
        ${l.itemId ? `<div class="itemcell wide">${itemThumb(S.items.find(x => x.id === l.itemId))}<span class="hint" id="df-hint-${i}">${inv ? stockHint(l) : ''}</span></div>` : ''}
      </div>`).join('')}
    </div>
    <div class="row"><button type="button" class="btn ghost sm" data-act="addDItem">Add line</button></div>
    <div class="sumbox" id="dtot">${docTotalsHTML()}</div>
    ${!ord && !f.id && (!f.cur || f.cur === 'PHP') ? `<div class="panel stack" style="box-shadow:none;padding:12px"><label class="chk" for="df-paynow"><input id="df-paynow" type="checkbox" ${f.payNow ? 'checked' : ''} data-bind="df.payNow" data-rerender="1"> ${inv ? 'Paid on the spot (sales receipt)' : 'Paid on the spot (expense paid now)'}</label>${f.payNow ? `<div class="grid2"><label class="f" for="df-payacct">${inv ? 'Deposited to' : 'Paid from'}<select id="df-payacct" data-bind="df.payAcct">${acctOptions(cashAccounts(), f.payAcct)}</select></label><label class="f" for="df-payref">Reference (OR no., check no.)<input id="df-payref" value="${esc(f.payRef)}" data-bind="df.payRef"></label></div>` : ''}</div>` : ''}
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
    ${ui.err && /duplicate/i.test(ui.err) && !ord ? `<label class="chk" for="df-dup"><input id="df-dup" type="checkbox" ${f.allowDup ? 'checked' : ''} data-bind="df.allowDup"> This is not a duplicate. It is a separate ${NAME}.</label>` : ''}
    <div class="row"><button class="btn" type="submit">${f.payNow && !ord && !f.id ? (inv ? 'Save sales receipt' : 'Save and mark paid') : 'Save ' + NAME}</button><button type="button" class="btn ghost" data-act="toggleD" data-kind="${kind}">Cancel</button></div>
  </form>`;
}
const CWT_RATES = [[0, 'None'], [1, '1% goods'], [2, '2% services'], [5, '5%'], [10, '10%'], [15, '15%']];
function fxPayPreview(d, p) {
  const fa = toCents(p.fxAmount), fr = Number(p.fxRate) || 0, bal = docBalance(d), fxBal = Math.round(bal / d.fx.rate), inv = d.kind === 'invoice';
  if (!(fa > 0) || !(fr > 0)) return '<span class="muted">Enter the amount and the rate to see the pesos.</span>';
  const amt = fa >= fxBal - 1 ? bal : Math.round(fa * d.fx.rate), gross = Math.round(fa * fr), cwt = inv ? toCents(p.cwt) : 0, diff = gross - amt, gain = inv ? diff > 0 : diff < 0;
  return `<span>Applied to the document <b>${num(amt)}</b></span><span>${inv ? 'Cash received' : 'Cash paid'} <b>${num(gross - cwt)}</b></span><span>${diff === 0 ? 'No exchange difference' : (gain ? 'Exchange gain' : 'Exchange loss') + ' <b>' + num(Math.abs(diff)) + '</b>'}</span>`;
}
function payForm(d) {
  const p = ui.pf, inv = d.kind === 'invoice';
  const extra = acctByCode(S, S.settings.defaults[inv ? 'deposits' : 'ap'] === S.settings.defaults.ap && !inv ? '1120' : S.settings.defaults.deposits);
  const list = cashAccounts().concat(extra ? [extra] : []);
  const cash = toCents(p.amount) - (inv ? toCents(p.cwt) : 0);
  return `<form class="panel stack" data-form="pay" novalidate><div class="grid2">
    <label class="f" for="pf-date">Date<input id="pf-date" type="date" value="${esc(p.date)}" data-bind="pf.date"></label>
    ${d.fx ? `<label class="f" for="pf-fxa">Amount ${inv ? 'received' : 'paid'} in ${esc(d.fx.cur)}<input id="pf-fxa" class="mono" inputmode="decimal" value="${esc(p.fxAmount)}" data-bind="pf.fxAmount" data-update="pay"></label>
    <label class="f" for="pf-fxr">Exchange rate on this date (pesos for 1 ${esc(d.fx.cur)})<input id="pf-fxr" class="mono" inputmode="decimal" value="${esc(p.fxRate)}" data-bind="pf.fxRate" data-update="pay" placeholder="${Number(d.fx.rate)}"></label>`
    : `<label class="f" for="pf-amt">Amount applied to ${esc(d.number)}<input id="pf-amt" class="mono" inputmode="decimal" value="${esc(p.amount)}" data-bind="pf.amount" data-update="pay"></label>`}
    ${inv && !d.fx ? `<label class="f" for="pf-rate">Tax withheld by customer (2307)<select id="pf-rate" data-bind="pf.cwtRate" data-update="pay">${CWT_RATES.map(([r, l]) => `<option value="${r}" ${String(p.cwtRate) === String(r) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
    ` : ''}${inv ? `<label class="f" for="pf-cwt">Amount withheld${d.fx ? ' (in pesos)' : ''}<input id="pf-cwt" class="mono" inputmode="decimal" value="${esc(p.cwt)}" data-bind="pf.cwt" data-update="pay"></label>` : ''}
    <label class="f" for="pf-acct">${inv ? 'Deposited to' : 'Paid from'}<select id="pf-acct" data-bind="pf.account">${acctOptions(list, p.account)}</select></label>
    <label class="f" for="pf-ref">Reference (optional)<input id="pf-ref" value="${esc(p.ref)}" data-bind="pf.ref" placeholder="OR no., check no."></label></div>
    ${d.fx ? `<div class="totals" id="pf-fx">${fxPayPreview(d, p)}</div>` : `<div class="totals"><span>${inv ? 'Cash received' : 'Cash paid'} <b id="pf-cash">${num(cash)}</b></span></div>`}
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
    <div class="row"><button class="btn sm" type="submit">Save payment</button><button type="button" class="btn ghost sm" data-act="cancel">Cancel</button></div></form>`;
}
function docRow(d) {
  const inv = d.kind === 'invoice'; const bal = docBalance(d); const open = !!ui.expand[d.id];
  const paying = ui.pf && ui.pf.id === d.id; const voiding = ui.confirm && ui.confirm.t === 'void' && ui.confirm.id === d.id;
  return `<div class="doc">
    <div class="doc-top"><div><b>${esc(d.number)}</b> ${statusChip(d)}${d.replacedBy ? ` <span class="chip">Replaced by ${esc(d.replacedBy)}</span>` : ''}${d.replaces ? ` <span class="chip acc">Replaces ${esc(d.replaces)}</span>` : ''}${d.poNo ? ` <span class="chip">PO ${esc(d.poNo)}</span>` : ''} ${d.project ? `<span class="chip acc">${esc(d.project)}</span>` : ''}${ccChip(d.cc)}
      <div class="muted small" style="overflow-wrap:anywhere">${esc(d.party)}${d.tin ? ' · TIN ' + esc(d.tin) : ''} · ${fmtDate(d.date)}${d.due ? ' · due ' + fmtDate(d.due) : ''}${d.by ? ' · entered by ' + esc(d.by) : ''}</div></div>
      <div class="amts">${d.fx ? `<span>${esc(d.fx.cur)} total</span><b>${esc(d.fx.cur)} ${num(d.fx.total)}</b><span>Rate</span><b>${Number(d.fx.rate)}</b>` : ''}<span>${d.fx ? 'Total in pesos' : 'Total'}</span><b>${num(d.total)}</b>${d.credited ? `<span>Credits</span><b>(${num(d.credited)})</b>` : ''}${d.ewt ? `<span>Tax withheld</span><b>(${num(d.ewt)})</b>` : ''}${d.void ? '' : `<span>Balance</span><b>${num(bal)}</b>`}</div></div>
    <div class="row">
      ${can('staff') && !d.void && bal > 0 ? `<button class="btn ghost sm" data-act="askPay" data-id="${d.id}">${inv ? 'Record payment received' : 'Record payment made'}</button>` : ''}
      ${can('staff') && !d.void && bal > 0 ? `<button class="btn ghost sm" data-act="askCredit" data-id="${d.id}">${inv ? 'Credit note' : 'Supplier credit'}</button>` : ''}
      ${can('staff') && !d.void && inv ? `<button class="btn ghost sm" data-act="askDelivery" data-id="${d.id}">Delivery receipt</button>` : ''}
      ${can('staff') && !d.void && !inv && d.lines.some(l => l.itemId) ? `<button class="btn ghost sm" data-act="askLanded" data-id="${d.id}">Add landed cost</button>` : ''}
      ${attachBtn('doc', d.id)}
      <button class="btn ghost sm" data-act="printDoc" data-id="${d.id}">Print</button>
      <button class="btn ghost sm" data-act="toggleDoc" data-id="${d.id}" aria-expanded="${open}">${open ? 'Hide details' : 'Details'}</button>
      ${d.kind === 'bill' && !d.void && d.ewt > 0 ? `<button class="btn ghost sm" data-act="print2307Bill" data-id="${d.id}">Print 2307</button>` : ''}
      ${can('admin') && !d.void && !d.paid && !(d.credits || []).length && !voiding ? `<button class="btn ghost sm" data-act="reissue" data-id="${d.id}">Reissue</button>` : ''}
      ${can('admin') && d.void && !d.replacedBy ? `<button class="btn ghost sm" data-act="replaceVoided" data-id="${d.id}">Issue replacement</button>` : ''}
      ${can('admin') && !d.void && !voiding ? `<button class="btn ghost sm" data-act="askVoid" data-id="${d.id}">Void</button>` : ''}
    </div>
    ${voiding ? `<div class="row"><span class="small">Void ${esc(d.number)}? This reverses it, its payments and any stock movement. The number stays on record.</span><input aria-label="Reason (optional)" placeholder="Reason (optional)" value="${esc(ui.voidReason)}" data-bind="voidReason" style="max-width:260px"><button class="btn danger sm" data-act="doVoid" data-id="${d.id}">Void it</button><button class="btn ghost sm" data-act="cancel">Keep</button></div>` : ''}
    ${attachPanel('doc', d.id)}
    ${open && !d.void ? moreBtns('doc', d, true) : ''}${repeatForm('doc', d.id)}${reclassForm('doc', d.id)}
    ${paying ? payForm(d) : ''}${ui.cf && ui.cf.docId === d.id ? creditForm(d) : ''}${ui.drf && ui.drf.invoiceId === d.id ? deliveryForm(d) : ''}${ui.lcf && ui.lcf.billId === d.id ? landedForm(d) : ''}
    ${open ? `<div class="tblbox"><table style="min-width:560px"><thead><tr><th>Description</th><th class="r">Qty</th><th class="r">Unit price</th><th>VAT</th><th class="r">Amount</th></tr></thead><tbody>
      ${d.lines.map(l => `<tr><td class="acct">${esc(l.desc || '—')}${l.tracking && l.tracking.length ? ` <span class="muted small">· ${esc(l.tracking.map(t => t.no + (t.qty !== 1 ? ' ×' + qtyFmt(t.qty) : '')).join(', '))}</span>` : ''}${l.itemId ? '' : ` <span class="muted small">· ${esc(acctLabel(acctById(S, l.account)))}</span>`}</td><td class="num">${qtyFmt(l.qty)}${l.unit ? ' ' + esc(l.unit) : ''}</td><td class="num">${num(l.price)}</td><td class="small">${esc(vatLabel(l.vat))}</td><td class="num">${num(l.net)}</td></tr>`).join('')}
      ${S.settings.vatRegistered ? `<tr class="sub"><td colspan="4">VAT ${vatTag(d)} on ${num(d.vatable)}</td><td class="num">${num(d.vat)}</td></tr>` : ''}
      <tr class="grand"><td colspan="4">Total${d.vatMode === 'inclusive' ? ' (prices included VAT)' : ''}</td><td class="num">${num(d.total)}</td></tr>
      ${d.ewt ? `<tr><td colspan="4">Tax withheld (${d.ewtRate}% of ${num(d.vatable + d.zero + d.exempt)})</td><td class="num">(${num(d.ewt)})</td></tr>` : ''}</tbody></table></div>
      ${(d.credits || []).length ? `<div class="small muted">${inv ? 'Credit notes' : 'Supplier credits'}: ${d.credits.map(k => esc(k.no) + ' · ' + fmtDate(k.date) + ' · ' + num(k.amount) + (k.reason ? ' (' + esc(k.reason) + ')' : '')).join(' ; ')}</div>` : ''}
      ${d.payments.length && !d.void ? `<div class="small muted">Payments: ${d.payments.map(p => fmtDate(p.date) + ' · applied ' + num(p.amount) + (p.cwt ? ' (tax withheld ' + num(p.cwt) + ')' : '')).join(' ; ')}</div>` : ''}` : ''}
  </div>`;
}
function depositForm() {
  const f = ui.dep;
  return `<form class="panel stack" data-form="deposit" novalidate><h2>Receive a down payment</h2>
    <p class="help muted small" style="margin:0">Money received before invoicing. Apply it when you record payment, using Customer Deposits as the account.</p>
    <div class="grid2">
      <label class="f" for="dp-party">Customer<input id="dp-party" list="dl-parties" value="${esc(f.party)}" data-bind="dep.party" autocomplete="off"></label>
      <label class="f" for="dp-date">Date<input id="dp-date" type="date" value="${esc(f.date)}" data-bind="dep.date"></label>
      <label class="f" for="dp-amt">Amount<input id="dp-amt" class="mono" inputmode="decimal" placeholder="0.00" value="${esc(f.amount)}" data-bind="dep.amount"></label>
      <label class="f" for="dp-acct">Deposited to<select id="dp-acct" data-bind="dep.account">${acctOptions(cashAccounts(), f.account)}</select></label>
      <label class="f" for="dp-project">Project (optional)<input id="dp-project" list="dl-projects" value="${esc(f.project)}" data-bind="dep.project" autocomplete="off"></label>
      ${ccSel('dp-cc', 'dep.cc', f.cc)}
      <label class="f" for="dp-ref">Reference (optional)<input id="dp-ref" value="${esc(f.ref)}" data-bind="dep.ref"></label></div>
    ${dl('dl-parties', S.parties.filter(p => p.kind !== 'supplier').map(p => p.name))}${dl('dl-projects', projectNames(S))}
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
    <div class="row"><button class="btn" type="submit">Save down payment</button><button type="button" class="btn ghost" data-act="toggleDep">Cancel</button></div></form>`;
}
function viewDocs(kind) {
  if (isLite() && kind === 'invoice') return viewOrders('quote');
  const page = kind === 'invoice' ? 'sales' : 'purchases', sub = ui.sub[page];
  const body = sub === 'orders' ? viewOrders(kind === 'invoice' ? 'quote' : 'po') : sub === 'sorders' && kind === 'invoice' ? viewOrders('so') : sub === 'jorders' && kind === 'invoice' ? viewOrders('jo') : sub === 'credits' ? viewCredits(kind) : sub === 'deliveries' && kind === 'invoice' ? viewDeliveries() : viewDocsMain(kind);
  return subBar(page) + body;
}
function viewDocsMain(kind) {
  const inv = kind === 'invoice';
  let list = S.docs.filter(d => d.kind === kind).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id, undefined, { numeric: true }));
  const flt = { all: () => true, open: d => !d.void && docBalance(d) > 0, overdue: d => docStatus(S, d, today) === 'overdue', paid: d => docStatus(S, d, today) === 'paid' }[ui.dFilter];
  const q = ui.dSearch.trim().toLowerCase();
  list = list.filter(flt).filter(d => !q || (d.number + ' ' + d.party + ' ' + d.project + ' ' + d.ref).toLowerCase().includes(q));
  const overdue = S.docs.filter(d => d.kind === kind && docStatus(S, d, today) === 'overdue').reduce((n, d) => n + docBalance(d), 0);
  const dep = acctByCode(S, S.settings.defaults.deposits); const depBal = dep ? natBalance(dep, totalsByAccount(S)[dep.id]) : 0;
  return `<div class="pagehead"><div><h1>${inv ? 'Sales' : 'Purchases'}</h1><p class="help">${inv ? 'Invoices to customers. Saving posts the entry, VAT and cost of goods sold.' : 'Bills from suppliers. Saving posts the entry, input VAT and withholding tax, and adds stock.'}</p></div>
    ${can('staff') && !ui.dOpen && !ui.dep ? `<div class="row"><button class="btn" data-act="toggleD" data-kind="${kind}">${inv ? 'New invoice' : 'New bill'}</button>${inv ? '<button class="btn ghost" data-act="toggleDep">Receive down payment</button>' : ''}</div>` : ''}</div>
    ${ui.dOpen === kind ? docForm(kind) : ''}${inv && ui.dep ? depositForm() : ''}
    <div class="totals"><span>${inv ? 'Receivable' : 'Payable'} <b>${money(openBalance(S, kind))}</b></span><span>Overdue <b>${money(overdue)}</b></span>${inv ? `<span>Customer deposits held <b>${money(depBal)}</b></span>` : ''}</div>
    <div class="row"><div class="seg" role="group" aria-label="Filter">${[['all', 'All'], ['open', 'Open'], ['overdue', 'Overdue'], ['paid', 'Paid']].map(([k, l]) => `<button data-act="dFilter" data-k="${k}" aria-pressed="${ui.dFilter === k}">${l}</button>`).join('')}</div>
      <input id="dsearch" type="search" aria-label="Search" placeholder="Search number, name or project" value="${esc(ui.dSearch)}" data-bind="dSearch" style="max-width:300px"></div>
    <section class="panel" style="padding-block:4px">${list.length ? list.map(docRow).join('') : '<div class="empty">Nothing here yet.</div>'}</section>`;
}

/* ---- Inventory ---- */
window.itemImgUrl = window.itemImgUrl || (it => '/api/item-image/' + it.id + '?v=' + it.img);
function itemThumb(it, big) { return it && it.img ? `<img class="thumb${big ? ' big' : ''}" src="${esc(window.itemImgUrl(it))}" alt="${esc(it.name)}" loading="lazy">` : `<span class="thumb${big ? ' big' : ''} ph" aria-hidden="true">No photo</span>`; }
function resizeImage(file, max) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => { const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.82)); };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('That file could not be read as a picture.')); }; im.src = url;
  });
}
function itemForm() {
  const f = ui.itemForm;
  return `<form class="panel stack" data-form="item" novalidate><h2>${f.id ? 'Edit item' : 'New item'}</h2><div class="grid2">
    <label class="f" for="it-sku">Item code<input id="it-sku" value="${esc(f.sku)}" data-bind="itemForm.sku" placeholder="TP-PAN-12"></label>
    <label class="f" for="it-name">Name<input id="it-name" value="${esc(f.name)}" data-bind="itemForm.name"></label>
    <label class="f" for="it-brand">Brand<input id="it-brand" list="dl-brands" value="${esc(f.brand)}" data-bind="itemForm.brand" placeholder="Techpanel, BASWA acoustic, Soundbox"></label>
    <label class="f" for="it-unit">Unit<input id="it-unit" value="${esc(f.unit)}" data-bind="itemForm.unit" placeholder="pc, sqm, unit"></label>
    <label class="f" for="it-price">Selling price (before VAT)<input id="it-price" class="mono" inputmode="decimal" value="${esc(f.price)}" data-bind="itemForm.price" placeholder="0.00"></label>
    <label class="f" for="it-reorder">Reorder level (alert when stock falls to this)<input id="it-reorder" class="mono" inputmode="decimal" value="${esc(f.reorder || '')}" data-bind="itemForm.reorder" placeholder="0 = no alert"></label>
    <label class="f" for="it-track">Track numbers<select id="it-track" data-bind="itemForm.track" ${f.id && S.moves.some(m => m.item === f.id) ? 'disabled' : ''}><option value="" ${!f.track ? 'selected' : ''}>No, count by quantity</option><option value="serial" ${f.track === 'serial' ? 'selected' : ''}>Serial number for each unit (booths, pods)</option><option value="batch" ${f.track === 'batch' ? 'selected' : ''}>Batch or lot number (felts, panels)</option></select></label>
    <label class="f" for="it-acct">Sold under<select id="it-acct" data-bind="itemForm.account">${acctOptions(S.accounts.filter(a => a.type === 'revenue'), f.account)}</select></label></div>
    <div class="photo-edit"><div id="it-photo">${f.newImage ? `<img class="thumb big" src="${esc(f.newImage)}" alt="New photo">` : f.newImage === null ? '<span class="thumb big ph">No photo</span>' : itemThumb(f, true)}</div>
      <div class="stack" style="gap:8px"><b>Photo</b><span class="muted small">Shown in the item list and when choosing items. It is shrunk automatically.</span>
        <div class="row"><label class="btn ghost sm" for="it-file" style="cursor:pointer">Choose photo</label><input id="it-file" type="file" accept="image/*" hidden>${(f.newImage || (f.img && f.newImage !== null)) ? '<button type="button" class="btn ghost sm" data-act="removePhoto">Remove photo</button>' : ''}</div></div></div>
    ${dl('dl-brands', Array.from(new Set(['Techpanel', 'BASWA acoustic', 'Soundbox'].concat(S.items.map(i => i.brand).filter(Boolean)))))}
    ${f.id ? `<label class="chk" for="it-active"><input id="it-active" type="checkbox" ${f.active ? 'checked' : ''} data-bind="itemForm.active"> Active (can be sold and bought)</label>` : ''}
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
    <div class="row"><button class="btn" type="submit">${f.id ? 'Save item' : 'Add item'}</button><button type="button" class="btn ghost" data-act="closeItem">Cancel</button></div></form>`;
}
function adjForm() {
  const f = ui.adjForm; const ctl = controlIds(S);
  const it = S.items.find(x => x.id === f.itemId); const q = Number(f.qty) || 0;
  return `<form class="panel stack" data-form="adjust" novalidate><h2>Adjust stock</h2>
    <p class="help muted small" style="margin:0">For opening stock, count differences and damaged or lost goods. Normal buying and selling go through Bills and Invoices.</p>
    <div class="grid2">
      <label class="f" for="ad-item">Item<select id="ad-item" data-bind="adjForm.itemId" data-change="adjItem"><option value="">Choose item</option>${S.items.map(x => `<option value="${x.id}" ${f.itemId === x.id ? 'selected' : ''}>${esc(x.sku + ' · ' + x.name)}</option>`).join('')}</select></label>
      <label class="f" for="ad-date">Date<input id="ad-date" type="date" value="${esc(f.date)}" data-bind="adjForm.date"></label>
      <label class="f" for="ad-qty">Quantity (negative to remove)<input id="ad-qty" class="mono" inputmode="decimal" value="${esc(f.qty)}" data-bind="adjForm.qty" data-update="adj" placeholder="e.g. 20 or -2"></label>
      <label class="f" for="ad-cost" id="ad-costwrap" ${q > 0 ? '' : 'hidden'}>Cost per ${it ? esc(it.unit) : 'unit'} (before VAT)<input id="ad-cost" class="mono" inputmode="decimal" value="${esc(f.unitCost)}" data-bind="adjForm.unitCost" placeholder="0.00"></label>
      <label class="f" for="ad-acct">Other side of the entry<select id="ad-acct" data-bind="adjForm.account">${acctOptions(S.accounts.filter(a => !ctl.includes(a.id)), f.account)}</select></label>
      ${multiWh() ? whSel('ad-wh', 'adjForm.wh', f.wh) : ''}
      <label class="f" for="ad-project">Project (optional)<input id="ad-project" list="dl-projects" value="${esc(f.project)}" data-bind="adjForm.project" autocomplete="off"></label>${ccSel('ad-cc', 'adjForm.cc', f.cc)}
      <label class="f" for="ad-memo">Note (optional)<input id="ad-memo" value="${esc(f.memo)}" data-bind="adjForm.memo"></label></div>
    ${it && it.track ? trackBox('ad-tn', 'adjForm.tn', f.tn, it, f.wh, q < 0) : ''}
    <p class="help muted small" style="margin:0">Opening stock: Capital Stock or Retained Earnings. Losses: Inventory Adjustments &amp; Shrinkage.</p>
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
    <div class="row"><button class="btn" type="submit">Post adjustment</button><button type="button" class="btn ghost" data-act="closeAdj">Cancel</button></div></form>`;
}
function viewInventory() {
  const sv = stockValuation(S, today); const q = ui.invSearch.trim().toLowerCase();
  const rows = sv.rows.filter(r => !q || (r.item.sku + ' ' + r.item.name + ' ' + r.item.brand).toLowerCase().includes(q));
  let card = '';
  if (ui.cardItem) {
    const it = S.items.find(x => x.id === ui.cardItem), c = it && stockCard(S, it.id);
    if (c) card = `<section class="panel stack"><div class="row" style="justify-content:space-between"><h2>Stock card: ${esc(it.sku)} · ${esc(it.name)}</h2><button class="btn ghost sm" data-act="closeCard">Close</button></div>
      <div class="tblbox"><table style="min-width:600px"><thead><tr><th>Date</th><th>Movement</th><th class="r">Qty</th><th class="r">Value</th><th class="r">Qty balance</th><th class="r">Value balance</th></tr></thead><tbody>
      ${c.rows.map(r => { const m = r.move, d = m.docId ? S.docs.find(x => x.id === m.docId) : null; const label = { bill: 'Purchase', invoice: 'Sale', adjust: 'Adjustment', void: 'Void', credit: 'Credit note', transfer: 'Transfer', landed: 'Landed cost' }[m.kind]; return `<tr><td style="white-space:nowrap">${fmtDate(m.date)}</td><td class="acct">${label}${d ? ' · ' + esc(d.number) : ''}</td><td class="num">${qtyFmt(m.qty)}</td><td class="num">${num(m.value)}</td><td class="num">${qtyFmt(r.qty)}</td><td class="num">${num(r.value)}</td></tr>`; }).join('') || '<tr><td colspan="6" class="muted">No movements yet.</td></tr>'}
      </tbody></table></div></section>`;
  }
  return `<div class="pagehead"><div><h1>Inventory</h1><p class="help">Items with quantity on hand and average cost. Bills add stock; invoices remove it.</p></div>
    ${can('staff') && !ui.itemForm && !ui.adjForm && !ui.trf ? `<div class="row"><button class="btn" data-act="newItem">New item</button><button class="btn ghost" data-act="newAdj">Adjust stock</button>${multiWh() ? '<button class="btn ghost" data-act="newTr">Move between warehouses</button>' : ''}${can('admin') && !ui.whf ? '<button class="btn ghost" data-act="openWh">Warehouses</button>' : ''}</div>` : ''}</div>
  <div class="totals"><span>Items <b>${sv.rows.length}</b></span><span>Stock value at cost <b>${money(sv.total)}</b></span><span>To reorder <b>${lowStock(S).length}</b></span></div>
  ${lowStock(S).length ? `<div class="note"><b>Running low:</b> ${lowStock(S).slice(0, 8).map(r => esc(r.item.name) + ' (' + qtyFmt(r.qty) + ' left, reorder at ' + qtyFmt(r.item.reorder) + ')').join('; ')}</div>` : ''}
  ${histPanel('item')}${ui.itemForm ? itemForm() : ''}${ui.adjForm ? adjForm() : ''}${ui.trf ? transferForm() : ''}${ui.whf ? whPanel() : ''}${ui.trk ? numbersPanel() : ''}
  <input id="isearch" type="search" aria-label="Search items" placeholder="Search code, name or brand" value="${esc(ui.invSearch)}" data-bind="invSearch" style="max-width:340px">
  <section class="panel"><div class="tblbox"><table style="min-width:720px"><thead><tr><th>Item</th><th>Brand</th><th class="r">On hand</th><th class="r">Avg cost</th><th class="r">Value</th><th class="r">Price</th><th></th></tr></thead><tbody>
    ${rows.map(r => `<tr><td class="acct"><div class="itemcell">${itemThumb(r.item)}<div><b>${esc(r.item.sku)}</b> ${r.item.active ? '' : '<span class="chip">Inactive</span>'}${r.item.reorder > 0 && r.item.active && r.qty <= r.item.reorder ? ' <span class="chip bad">Reorder</span>' : ''}<div class="muted small">${esc(r.item.name)}</div></div></div></td><td class="small">${esc(r.item.brand)}</td>
      <td class="num">${qtyFmt(r.qty)} ${esc(r.item.unit)}${whBreak(r.item.id)}</td><td class="num">${num(r.avg)}</td><td class="num">${num(r.value)}</td><td class="num">${num(r.item.price)}</td>
      <td><div class="row" style="flex-wrap:nowrap"><button class="btn ghost sm" data-act="openCard" data-id="${r.item.id}">Stock card</button><button class="btn ghost sm" data-act="histItem" data-id="${r.item.id}">History</button>${r.item.track ? `<button class="btn ghost sm" data-act="openNums" data-id="${r.item.id}">${r.item.track === 'serial' ? 'Serials' : 'Batches'}</button>` : ''}${can('staff') ? `<button class="btn ghost sm" data-act="editItem" data-id="${r.item.id}">Edit</button>` : ''}</div></td></tr>`).join('') || '<tr><td colspan="7" class="empty">No items yet. Add your first item, then record opening stock or a purchase.</td></tr>'}
    <tr class="grand"><td colspan="4">Total stock value</td><td class="num">${num(sv.total)}</td><td colspan="2"></td></tr></tbody></table></div></section>${card}`;
}

/* ---- Contacts ---- */
function viewContacts() {
  const q = ui.cSearch.trim().toLowerCase(); const f = ui.partyForm;
  const list = S.parties.slice().sort((a, b) => a.name.localeCompare(b.name)).filter(p => !q || (p.name + ' ' + p.tin).toLowerCase().includes(q));
  return `<div class="pagehead"><div><h1>Contacts</h1><p class="help">Customers and suppliers. Added when you save an invoice or bill. Add the TIN and address for tax records.</p></div>
    ${can('staff') && !f ? '<button class="btn" data-act="newParty">New contact</button>' : ''}</div>
  ${f ? `<form class="panel stack" data-form="party" novalidate><h2>${f.id ? 'Edit contact' : 'New contact'}</h2><div class="grid2">
    <label class="f" for="pt-name">Name<input id="pt-name" value="${esc(f.name)}" data-bind="partyForm.name"></label>
    <label class="f" for="pt-tin">TIN<input id="pt-tin" value="${esc(f.tin)}" data-bind="partyForm.tin" placeholder="000-000-000-000"></label>
    <label class="f" for="pt-kind">Type<select id="pt-kind" data-bind="partyForm.kind">${[['customer', 'Customer'], ['supplier', 'Supplier'], ['both', 'Customer and supplier']].map(([v, l]) => `<option value="${v}" ${f.kind === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="f" for="pt-addr">Address<input id="pt-addr" value="${esc(f.address)}" data-bind="partyForm.address"></label>
    <label class="f" for="pt-phone">Mobile number<input id="pt-phone" type="tel" inputmode="tel" value="${esc(f.phone || '')}" data-bind="partyForm.phone" placeholder="0917 123 4567" autocomplete="off"></label>
    <label class="f" for="pt-email">Email address<input id="pt-email" type="email" value="${esc(f.email || '')}" data-bind="partyForm.email" placeholder="accounts@company.com" autocomplete="off"></label></div>
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
    <div class="row"><button class="btn" type="submit">${f.id ? 'Save contact' : 'Add contact'}</button><button type="button" class="btn ghost" data-act="closeParty">Cancel</button></div></form>` : ''}
  ${histPanel('party')}${S.parties.filter(p => ui.att['party' + p.id]).map(p => `<div><div class="muted small" style="margin:.25rem 0"><b>${esc(p.name)}</b>: save 2303, 2307 requests, contracts and other supporting documents here.</div>${attachPanel('party', p.id)}</div>`).join('')}
  <input id="csearch" type="search" aria-label="Search contacts" placeholder="Search name or TIN" value="${esc(ui.cSearch)}" data-bind="cSearch" style="max-width:340px">
  <section class="panel"><div class="tblbox"><table style="min-width:560px"><thead><tr><th>Name</th><th>Type</th><th>TIN</th><th>Address</th><th>Contact</th><th></th></tr></thead><tbody>
    ${list.map(p => `<tr><td class="acct"><b>${esc(p.name)}</b></td><td><span class="chip">${{ customer: 'Customer', supplier: 'Supplier', both: 'Both' }[p.kind]}</span></td><td class="num" style="text-align:left">${esc(p.tin) || '<span class="muted">missing</span>'}</td><td class="acct small">${esc(p.address)}</td><td class="small" style="overflow-wrap:anywhere">${esc(p.phone || '')}${p.phone && p.email ? '<br>' : ''}${esc(p.email || '')}</td>
      <td>${can('staff') ? `<button class="btn ghost sm" data-act="editParty" data-id="${p.id}">Edit</button> <button class="btn ghost sm" data-act="stmt" data-id="${p.id}">${p.kind === 'supplier' ? 'What we owe' : 'Statement'}</button> <button class="btn ghost sm" data-act="histParty" data-id="${p.id}">History</button> ${attachBtn('party', p.id)}` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">No contacts yet.</td></tr>'}
  </tbody></table></div></section>`;
}
