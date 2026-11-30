/* ===== Quotations, purchase orders, credit notes, delivery receipts, landed cost, bank reconciliation ===== */
function subBar(page) {
  if (isSales()) return '';
  const tabs = page === 'sales' ? [['invoices', 'Invoices'], ['orders', 'Quotations'], ['sorders', 'Sales orders'], ['jorders', 'Job orders'], ['credits', 'Credit notes'], ['deliveries', 'Delivery receipts']] : [['bills', 'Bills'], ['orders', 'Purchase orders'], ['credits', 'Supplier credits']];
  return `<div class="seg" role="group" aria-label="${page} section" style="margin-bottom:14px">${tabs.map(([k, l]) => `<button data-act="sub" data-p="${page}" data-k="${k}" aria-pressed="${ui.sub[page] === k}">${l}</button>`).join('')}</div>`;
}
const ORDER_CHIP = { open: ['', 'Open'], accepted: ['good', 'Accepted'], declined: ['bad', 'Declined'], converted: ['good', 'Converted'], cancelled: ['', 'Cancelled'], out: ['warn', 'Out for delivery'], delivered: ['good', 'Delivered'], done: ['good', 'Completed'] };
const orderChip = o => { const [c, l] = ORDER_CHIP[o.status] || ['', o.status]; return `<span class="chip ${c}">${l}</span>`; };

/* ---- Printing ---- */
function drImages(o) { return S.attach.filter(a => a.ref === 'order' && a.rid === o.id && /^image\//.test(a.type)); }
function orderPrintHTML(o) {
  const st = S.settings, dr = o.kind === 'dr', title = { quote: 'Quotation', so: 'Sales order', jo: 'Job order', po: 'Purchase order', dr: 'Delivery receipt' }[o.kind];
  const lines = o.lines.map(l => dr ? `<tr><td>${esc(l.desc)}</td><td class="num">${qtyFmt(l.qty)} ${esc(l.unit || '')}</td></tr>` : `<tr><td>${esc(l.desc)}</td><td class="num">${qtyFmt(l.qty)}${l.unit ? ' ' + esc(l.unit) : ''}</td><td class="num">${num(l.price)}</td><td class="num">${num(l.net)}</td></tr>`).join('');
  return `<div class="payslip"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><div><h2>${esc(st.name)}</h2><div>${esc(st.address || '')}${st.tin ? '<br>TIN ' + esc(st.tin) : ''}</div></div>
    <div style="text-align:right"><h2>${title}</h2><div><b>${esc(o.number)}</b></div><div>Date ${fmtDate(o.date)}</div>${o.due ? `<div>${o.kind === 'quote' ? 'Valid until' : o.kind === 'jo' ? 'Target completion' : o.kind === 'so' ? 'Delivery' : 'Expected'} ${fmtDate(o.due)}</div>` : ''}${dr ? `<div>Invoice ${esc(o.invoiceNo)}</div>` : ''}</div></div>
    <p><b>${o.kind === 'po' ? 'Supplier' : dr ? 'Delivered to' : 'Customer'}:</b> ${esc(o.party)}${o.tin ? ' · TIN ' + esc(o.tin) : ''}${dr && o.deliverTo ? '<br>' + esc(o.deliverTo) : ''}${o.project ? '<br>Project: ' + esc(o.project) : ''}</p>
    <table><thead><tr><th>Description</th><th class="r">Qty</th>${dr ? '' : '<th class="r">Unit price</th><th class="r">Amount</th>'}</tr></thead><tbody>${lines}
    ${dr ? '' : `${st.vatRegistered ? `<tr class="sub"><td colspan="3">VAT ${st.vatRate}%</td><td class="num">${num(o.vat)}</td></tr>` : ''}<tr class="grand"><td colspan="3">Total${o.vatMode === 'inclusive' ? ' (VAT included)' : ''}</td><td class="num">${num(o.total)}</td></tr>`}</tbody></table>
    ${o.notes ? `<p style="margin-top:14px">${esc(o.notes)}</p>` : ''}
    ${dr ? `<p style="margin-top:14px">${o.driver ? 'Driver / crew: ' + esc(o.driver) + '<br>' : ''}${o.notes ? '' : ''}Received the above in good order and condition.</p>${drImages(o).length ? '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px">' + drImages(o).slice(0, 3).map(a => `<img alt="Delivery photo" src="/api/attachment/${esc(a.id)}" style="max-height:210px;max-width:48%;object-fit:contain;border:1px solid #999">`).join('') + '</div>' : ''}<div style="display:flex;gap:40px;margin-top:46px"><div style="flex:1;border-top:1px solid #000;padding-top:4px">Received by (name and signature)</div><div style="flex:1;border-top:1px solid #000;padding-top:4px">Date</div></div>`
      : '<p style="margin-top:26px;font-size:12px">This document is not an official receipt or a VAT invoice.</p>'}</div>`;
}

/* ---- Quotations and purchase orders ---- */
function orderRow(o) {
  const q = o.kind === 'quote', cust = o.kind !== 'po', conv = ui.conv && ui.conv.id === o.id, open = !!ui.expand[o.id];
  const canConv = can('staff') && ['open', 'accepted', 'done'].includes(o.status);
  return `<div class="doc"><div class="doc-top"><div><b>${esc(o.number)}</b> ${orderChip(o)} ${o.project ? `<span class="chip acc">${esc(o.project)}</span>` : ''}${ccChip(o.cc)}
    <div class="muted small">${esc(o.party)} · ${fmtDate(o.date)}${o.due ? ' · ' + (q ? 'valid until ' : 'expected ') + fmtDate(o.due) : ''}${o.by ? ' · by ' + esc(o.by) : ''}${o.docId ? ' · ' + esc((S.docs.find(d => d.id === o.docId) || {}).number || '') : ''}${o.fromNo ? ' · from ' + esc(o.fromNo) : ''}${(o.followUps || []).length ? ' · ' + o.followUps.map(x => esc(x.number)).join(', ') : ''}</div></div>
    <div class="amts"><span>Total</span><b>${num(o.total)}</b></div></div>
    <div class="row">
      ${canConv ? `<button class="btn sm" data-act="askConvert" data-id="${o.id}">${cust ? 'Convert to invoice' : 'Receive as bill'}</button>` : ''}
      ${can('staff') && q && ['open', 'accepted'].includes(o.status) && !(o.progress && o.progress.length) ? `<button class="btn ghost sm" data-act="followUp" data-id="${o.id}" data-k="so">Create sales order</button><button class="btn ghost sm" data-act="followUp" data-id="${o.id}" data-k="jo">Create job order</button><button class="btn ghost sm" data-act="followUp" data-id="${o.id}" data-k="po">Create PO</button>` : ''}
      ${can('staff') && o.kind === 'jo' && o.status === 'open' ? `<button class="btn ghost sm" data-act="ordStatus" data-id="${o.id}" data-k="done">Mark completed</button>` : ''}
      ${canQuote() && q && o.status === 'open' ? `<button class="btn ghost sm" data-act="ordStatus" data-id="${o.id}" data-k="accepted">Mark accepted</button><button class="btn ghost sm" data-act="ordStatus" data-id="${o.id}" data-k="declined">Declined</button>` : ''}
      ${(q ? canQuote() : can('staff')) && ['open', 'accepted'].includes(o.status) ? `<button class="btn ghost sm" data-act="editOrder" data-id="${o.id}">Edit</button>` : ''}
      ${can('staff') && !q && o.status === 'open' ? `<button class="btn ghost sm" data-act="ordStatus" data-id="${o.id}" data-k="cancelled">Cancel order</button>` : ''}
      <button class="btn ghost sm" data-act="printOrder" data-id="${o.id}">Print</button>${attachBtn('order', o.id)}
      <button class="btn ghost sm" data-act="toggleDoc" data-id="${o.id}" aria-expanded="${open}">${open ? 'Hide details' : 'Details'}</button></div>
    ${open ? moreBtns('order', o, false) : ''}${reclassForm('order', o.id)}
    ${attachPanel('order', o.id)}${progressInfo(o)}
    ${conv ? `<form class="panel stack" data-form="convert" novalidate><div class="grid2"><label class="f" for="cv-date">Date<input id="cv-date" type="date" value="${esc(ui.conv.date)}" data-bind="conv.date"></label>
      <label class="f" for="cv-due">Due date<input id="cv-due" type="date" value="${esc(ui.conv.due)}" data-bind="conv.due"></label>${multiWh() && o.lines.some(l => l.itemId) ? whSel('cv-wh', 'conv.wh', ui.conv.wh, { label: q ? 'Take stock from' : 'Receive stock into' }) : ''}</div>
      ${o.lines.map((l, i) => { const it = l.itemId && S.items.find(x => x.id === l.itemId); return it && it.track ? trackBox('cv-tn' + i, 'conv.tn.' + i, (ui.conv.tn || {})[i], it, ui.conv.wh, q).replace('<label class="f wide"', '<label class="f wide" title="' + esc(l.desc) + '"').replace(trackWord(it), trackWord(it) + ' for ' + esc(l.desc)) : ''; }).join('')}
      <div class="small muted">${cust ? 'This posts a sales invoice with VAT and the cost of goods sold, and takes the items out of stock.' : 'This posts a supplier bill with input VAT and withholding tax, and adds the items to stock.'}</div>
      ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}<div class="row"><button class="btn sm" type="submit">${cust ? 'Create invoice' : 'Create bill'}</button><button type="button" class="btn ghost sm" data-act="cancel">Cancel</button></div></form>` : ''}
    ${open ? `<div class="tblbox"><table style="min-width:520px"><thead><tr><th>Description</th><th class="r">Qty</th><th class="r">Unit price</th><th class="r">Amount</th></tr></thead><tbody>${o.lines.map(l => `<tr><td class="acct">${esc(l.desc)}</td><td class="num">${qtyFmt(l.qty)}${l.unit ? ' ' + esc(l.unit) : ''}</td><td class="num">${num(l.price)}</td><td class="num">${num(l.net)}</td></tr>`).join('')}
      <tr class="grand"><td colspan="3">Total</td><td class="num">${num(o.total)}</td></tr></tbody></table></div>${o.notes ? `<div class="small muted">${esc(o.notes)}</div>` : ''}` : ''}</div>`;
}
function viewOrders(kind) {
  const q = kind === 'quote'; const list = S.orders.filter(o => o.kind === kind).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id, undefined, { numeric: true }));
  const openTot = list.filter(o => ['open', 'accepted'].includes(o.status)).reduce((n, o) => n + o.total, 0);
  const T = { quote: ['Quotations', 'Offers to customers. Nothing is posted to the books until you convert one into an invoice. An accepted quotation can also become a sales order, a job order or a purchase order.', 'New quotation', 'Open quotations'],
    so: ['Sales orders', 'A customer\'s confirmed order. Nothing is posted until you convert it into an invoice. Create one from an accepted quotation, or start a new one here.', 'New sales order', 'Open sales orders'],
    jo: ['Job orders', 'Work to be done for a customer, such as an installation. Mark it completed when the job is done, then convert it into an invoice. Nothing is posted before that.', 'New job order', 'Open job orders'],
    po: ['Purchase orders', 'Orders to suppliers. Nothing is posted until the goods arrive and you receive the order as a bill.', 'New purchase order', 'Open orders'] }[kind];
  return `<div class="pagehead"><div><h1>${T[0]}</h1><p>${T[1]}</p></div>
    ${(kind === 'quote' ? canQuote() : can('staff')) && !ui.dOpen ? `<div class="row"><button class="btn" data-act="toggleD" data-kind="${kind}">${T[2]}</button></div>` : ''}</div>
    ${ui.dOpen === kind ? docForm(kind) : ''}
    <div class="totals"><span>${T[3]} <b>${money(openTot)}</b></span><span>Count <b>${list.filter(o => ['open', 'accepted'].includes(o.status)).length}</b></span></div>
    <section class="panel" style="padding-block:4px">${list.length ? list.map(orderRow).join('') : '<div class="empty">Nothing here yet.</div>'}</section>`;
}

/* ---- Credit notes ---- */
function creditForm(d) {
  const f = ui.cf, inv = d.kind === 'invoice';
  const left = (l, i) => q3(l.qty - (d.credits || []).reduce((n, k) => n + ((k.lines.find(y => y.i === i) || {}).qty || 0), 0));
  return `<form class="panel stack" data-form="credit" novalidate><h2>${inv ? 'Credit note' : 'Supplier credit'} for ${esc(d.number)}</h2>
    <div class="small muted">${inv ? 'Use this for returns, price corrections or discounts given after invoicing. It reduces what the customer owes.' : 'Use this when the supplier credits you for returns or price corrections. It reduces what you owe.'} Enter the quantity to credit on each line.</div>
    <div class="grid2"><label class="f" for="cr-date">Date<input id="cr-date" type="date" value="${esc(f.date)}" data-bind="cf.date"></label><label class="f" for="cr-reason">Reason<input id="cr-reason" value="${esc(f.reason)}" data-bind="cf.reason" placeholder="Returned, damaged, price adjustment…"></label></div>
    <div class="tblbox"><table style="min-width:480px"><thead><tr><th>Line</th><th class="r">Left to credit</th><th class="r">Credit qty</th></tr></thead><tbody>
      ${d.lines.map((l, i) => `<tr><td class="acct">${esc(l.desc)}</td><td class="num">${qtyFmt(left(l, i))}</td><td class="r"><input class="mono" style="width:90px;text-align:right" aria-label="Credit quantity, line ${i + 1}" id="cr-q${i}" inputmode="decimal" value="${esc(f.q[i] || '')}" data-bind="cf.q.${i}" ${left(l, i) <= 0 ? 'disabled' : ''}></td></tr>`).join('')}</tbody></table></div>
    ${inv && d.lines.some(l => l.itemId) ? `<label class="chk" for="cr-restock"><input id="cr-restock" type="checkbox" ${f.restock ? 'checked' : ''} data-bind="cf.restock"> Goods came back: return them to stock at their original cost</label>` : ''}
    ${!inv && d.lines.some(l => l.itemId) ? '<div class="small muted">Returned stock items leave your inventory at the credited value.</div>' : ''}
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}<div class="row"><button class="btn sm" type="submit">Save credit</button><button type="button" class="btn ghost sm" data-act="cancel">Cancel</button></div></form>`;
}
function viewCredits(kind) {
  const inv = kind === 'invoice'; const rows = [];
  S.docs.filter(d => d.kind === kind && !d.void).forEach(d => (d.credits || []).forEach(k => rows.push({ d, k })));
  rows.sort((a, b) => b.k.date.localeCompare(a.k.date));
  const tot = rows.reduce((n, r) => n + r.k.amount, 0);
  return `<div class="pagehead"><div><h1>${inv ? 'Credit notes' : 'Supplier credits'}</h1><p>${inv ? 'Reductions to invoices already issued. Create one from an invoice on the Invoices tab.' : 'Reductions to bills already recorded. Create one from a bill on the Bills tab.'}</p></div></div>
    <div class="totals"><span>Total credited <b>${money(tot)}</b></span><span>Count <b>${rows.length}</b></span></div>
    <section class="panel"><div class="tblbox"><table style="min-width:560px"><thead><tr><th>Number</th><th>Date</th><th>${inv ? 'Customer' : 'Supplier'}</th><th>Against</th><th>Reason</th><th class="r">Amount</th></tr></thead><tbody>
    ${rows.map(({ d, k }) => `<tr><td><b>${esc(k.no)}</b></td><td>${fmtDate(k.date)}</td><td class="acct">${esc(d.party)}</td><td>${esc(d.number)}</td><td class="small">${esc(k.reason || '')}</td><td class="num">${num(k.amount)}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">None yet.</td></tr>'}</tbody></table></div></section>`;
}

/* ---- Delivery receipts ---- */
function deliveryForm(d) {
  const f = ui.drf;
  return `<form class="panel stack" data-form="delivery" novalidate><h2>Delivery receipt for ${esc(d.number)}</h2>
    <div class="small muted">Records what you deliver and prints a receipt for the customer to sign. Stock already left your inventory when you issued the invoice.</div>
    <div class="grid2"><label class="f" for="dr-date">Delivery date<input id="dr-date" type="date" value="${esc(f.date)}" data-bind="drf.date"></label><label class="f" for="dr-to">Deliver to<input id="dr-to" value="${esc(f.deliverTo)}" data-bind="drf.deliverTo" placeholder="Site address"></label>
      <label class="f" for="dr-driver">Driver or crew<input id="dr-driver" value="${esc(f.driver)}" data-bind="drf.driver"></label><label class="f" for="dr-notes">Notes<input id="dr-notes" value="${esc(f.notes)}" data-bind="drf.notes"></label></div>
    <div class="tblbox"><table style="min-width:480px"><thead><tr><th>Line</th><th class="r">Not yet delivered</th><th class="r">Deliver now</th></tr></thead><tbody>
    ${d.lines.map((l, i) => { const left = q3(l.qty - deliveredQty(S, d.id, i)); return `<tr><td class="acct">${esc(l.desc)}</td><td class="num">${qtyFmt(left)}</td><td class="r"><input class="mono" style="width:90px;text-align:right" aria-label="Deliver quantity, line ${i + 1}" id="dr-q${i}" inputmode="decimal" value="${esc(f.q[i] || '')}" data-bind="drf.q.${i}" ${left <= 0 ? 'disabled' : ''}></td></tr>`; }).join('')}</tbody></table></div>
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}<div class="row"><button class="btn sm" type="submit">Save delivery receipt</button><button type="button" class="btn ghost sm" data-act="cancel">Cancel</button></div></form>`;
}
function viewDeliveries() {
  const list = S.orders.filter(o => o.kind === 'dr').sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id, undefined, { numeric: true }));
  const rcv = ui.rcv;
  return `<div class="pagehead"><div><h1>Delivery receipts</h1><p>What has gone out to customers, and who signed for it. Create one from an invoice on the Invoices tab.</p></div></div>
    <section class="panel" style="padding-block:4px">${list.length ? list.map(o => `<div class="doc"><div class="doc-top"><div><b>${esc(o.number)}</b> ${orderChip(o)}
      <div class="muted small">${esc(o.party)} · invoice ${esc(o.invoiceNo)} · ${fmtDate(o.date)}${o.deliverTo ? ' · ' + esc(o.deliverTo) : ''}${o.status === 'delivered' && o.receivedBy ? ' · received by ' + esc(o.receivedBy) : ''}</div>
      <div class="small">${o.lines.map(l => esc(l.desc) + ' × ' + qtyFmt(l.qty)).join(', ')}</div>
      ${drImages(o).length ? `<div class="row" style="margin-top:.5rem">${drImages(o).map(a => `<a href="/api/attachment/${esc(a.id)}" target="_blank" rel="noopener"><img alt="Delivery photo ${esc(a.name)}" src="/api/attachment/${esc(a.id)}" style="height:72px;width:auto;max-width:140px;object-fit:cover;border-radius:8px;border:1px solid var(--line,#ddd)"></a>`).join('')}</div>` : ''}</div></div>
      <div class="row">${can('staff') ? `<label class="btn ghost sm" for="drph-${o.id}" style="cursor:pointer">Add photo</label><input id="drph-${o.id}" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" hidden data-attfile="1" data-ref="order" data-rid="${o.id}">` : ''}${can('staff') && o.status === 'out' ? `<button class="btn sm" data-act="askReceived" data-id="${o.id}">Mark delivered</button><button class="btn ghost sm" data-act="ordStatus" data-id="${o.id}" data-k="cancelled">Cancel</button>` : ''}<button class="btn ghost sm" data-act="printOrder" data-id="${o.id}">Print</button></div>
      ${rcv && rcv.id === o.id ? `<form class="row" data-form="received" novalidate><input id="rc-by" aria-label="Received by" placeholder="Received by" value="${esc(rcv.by)}" data-bind="rcv.by" style="flex:1 1 200px"><input type="date" aria-label="Date received" value="${esc(rcv.date)}" data-bind="rcv.date"><button class="btn sm" type="submit">Save</button><button type="button" class="btn ghost sm" data-act="cancel">Cancel</button></form>${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}` : ''}</div>`).join('') : '<div class="empty">No delivery receipts yet.</div>'}</section>`;
}

/* ---- Landed cost ---- */
function landedForm(d) {
  const f = ui.lcf, accts = S.accounts.filter(a => a.type === 'expense');
  return `<form class="panel stack" data-form="landed" novalidate><h2>Landed cost for ${esc(d.number)}</h2>
    <div class="small muted">Freight, duties and brokerage for imported stock belong in the cost of the items. First record the charge (for example on a freight bill) to an expense account, then move it into inventory here. It is shared over the items on this bill and raises their average cost.</div>
    <div class="grid2"><label class="f" for="lc-date">Date<input id="lc-date" type="date" value="${esc(f.date)}" data-bind="lcf.date"></label><label class="f" for="lc-amt">Amount to add (₱)<input id="lc-amt" class="mono" inputmode="decimal" value="${esc(f.amount)}" data-bind="lcf.amount" placeholder="0.00"></label>
      <label class="f" for="lc-acct">Move it out of<select id="lc-acct" data-bind="lcf.account">${acctOptions(accts, f.account)}</select></label>
      <label class="f" for="lc-basis">Share it by<select id="lc-basis" data-bind="lcf.basis"><option value="net" ${f.basis === 'net' ? 'selected' : ''}>Value of each item</option><option value="qty" ${f.basis === 'qty' ? 'selected' : ''}>Quantity of each item</option></select></label></div>
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}<div class="row"><button class="btn sm" type="submit">Add to stock cost</button><button type="button" class="btn ghost sm" data-act="cancel">Cancel</button></div></form>`;
}

/* ---- Bank reconciliation ---- */
function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(x => x.trim())) rows.push(row); row = []; } else cur += c; }
  row.push(cur); if (row.some(x => x.trim())) rows.push(row); return rows;
}
function parseDateLoose(s) {
  s = String(s).trim(); let m;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) return m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
  if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s))) return m[3] + '-' + m[1].padStart(2, '0') + '-' + m[2].padStart(2, '0');
  const d = new Date(s); return isNaN(d) ? '' : isoDate(d);
}
function statementRows(text) {
  const rows = parseCsv(text); if (rows.length < 2) return [];
  const head = rows[0].map(h => h.trim().toLowerCase()); const idx = re => head.findIndex(h => re.test(h));
  const di = idx(/date/), ai = idx(/^(amount|amt)/), wi = idx(/withdraw|debit|money out|paid out/), ci = idx(/deposit|credit|money in|paid in/);
  if (di < 0 || (ai < 0 && wi < 0 && ci < 0)) throw new Error('The file needs a Date column and an Amount column (or separate Debit and Credit columns).');
  const n = v => { const x = parseFloat(String(v || '').replace(/[^0-9.\-()]/g, '').replace(/^\((.*)\)$/, '-$1')); return Number.isFinite(x) ? Math.round(x * 100) : 0; };
  return rows.slice(1).map(r => ({ date: parseDateLoose(r[di]), amount: ai >= 0 ? n(r[ai]) : n(r[ci]) - Math.abs(n(r[wi])) })).filter(r => r.date && r.amount);
}
function bankAcct() { const list = cashAccounts(); if (!ui.bank.acct || !list.some(a => a.id === ui.bank.acct)) ui.bank.acct = list[0] ? list[0].id : ''; return ui.bank.acct; }
function viewBank() {
  const b = ui.bank, acct = bankAcct(), a = acctById(S, acct), lines = acct ? bankLines(S, acct) : [];
  const ticked = Object.keys(b.keys).filter(k => b.keys[k] && lines.some(l => l.key === k));
  const cleared = acct ? reconBalance(S, acct, ticked) : 0, stmt = toCents(b.balance), diff = stmt - cleared;
  const hist = S.recons.filter(r => r.account === acct).sort((x, y) => y.date.localeCompare(x.date) || y.id.localeCompare(x.id, undefined, { numeric: true }));
  const book = a ? natBalance(a, totalsByAccount(S)[a.id]) : 0;
  return `<div class="pagehead"><div><h1>Bank reconciliation</h1><p>Match your books to the bank statement. Tick the lines that appear on the statement; when the difference is zero, save. Ticked lines are then locked as cleared.</p></div></div>
    <section class="panel stack"><div class="grid2"><label class="f" for="bk-acct">Account<select id="bk-acct" data-bind="bank.acct" data-rerender="1">${cashAccounts().map(x => `<option value="${x.id}" ${x.id === acct ? 'selected' : ''}>${esc(x.code + ' · ' + x.name)}</option>`).join('')}</select></label>
      <label class="f" for="bk-date">Statement date<input id="bk-date" type="date" value="${esc(b.date)}" data-bind="bank.date"></label>
      <label class="f" for="bk-bal">Ending balance on the statement (₱)<input id="bk-bal" class="mono" inputmode="decimal" value="${esc(b.balance)}" data-bind="bank.balance" data-rerender="1" placeholder="0.00"></label></div>
      <div class="row"><button class="btn ghost sm" data-act="bankTickAll">Tick all up to the statement date</button><button class="btn ghost sm" data-act="bankClear">Clear ticks</button>
        <label class="btn ghost sm" for="bk-file" style="cursor:pointer">Match from statement CSV</label><input id="bk-file" type="file" accept=".csv,text/csv" hidden></div>
      ${b.note ? `<div class="note">${esc(b.note)}</div>` : ''}
      <div class="totals"><span>Book balance <b>${money(book)}</b></span><span>Ticked as cleared <b>${money(cleared)}</b></span><span>Statement <b>${money(stmt)}</b></span><span>Difference <b style="color:var(${diff === 0 && b.balance !== '' ? '--good' : '--bad'})">${money(diff)}</b></span></div>
      <div class="tblbox"><table style="min-width:620px"><thead><tr><th style="width:44px">Clear</th><th>Date</th><th>Entry</th><th class="r">Money in</th><th class="r">Money out</th></tr></thead><tbody>
      ${lines.map((l, i) => `<tr><td><input type="checkbox" id="bk-c${i}" aria-label="Clear ${esc(l.entry.memo)}" ${b.keys[l.key] ? 'checked' : ''} data-change="bankTick" data-k="${l.key}"></td><td style="white-space:nowrap">${fmtDate(l.date)}</td><td class="acct">${esc(l.entry.no)} · ${esc(l.entry.memo)}</td><td class="num">${cell(l.debit)}</td><td class="num">${cell(l.credit)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Everything is cleared.</td></tr>'}</tbody></table></div>
      ${ui.err && ui.tab === 'bank' ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
      ${can('staff') ? `<div class="row"><button class="btn" data-act="bankSave" ${ticked.length ? '' : 'disabled'}>Save reconciliation</button><span class="small muted">${ticked.length} line${ticked.length === 1 ? '' : 's'} ticked. The difference must be zero.</span></div>` : ''}</section>
    <section class="panel stack"><h2>Past reconciliations</h2>${hist.length ? `<div class="tblbox"><table style="min-width:480px"><thead><tr><th>Statement date</th><th class="r">Ending balance</th><th class="r">Lines</th><th></th></tr></thead><tbody>${hist.map((r, i) => `<tr><td>${fmtDate(r.date)}${r.by ? ' <span class="muted small">· ' + esc(r.by) + '</span>' : ''}</td><td class="num">${num(r.statementBalance)}</td><td class="num">${r.keys.length}</td><td>${i === 0 && can('admin') ? `<button class="btn ghost sm" data-act="undoRecon" data-id="${r.id}">Undo</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">None yet for this account.</div>'}</section>`;
}

/* ---- Handlers (merged into the main tables by app-main.js) ---- */
const ORD_ACTIONS = {
  followUp: b => {
    const q = S.orders.find(x => x.id === b.dataset.id), to = b.dataset.k; ui.err = '';
    if (to === 'po') { // open a purchase order form with the same lines; the user picks the supplier and the buying prices
      go('purchases'); ui.dOpen = 'po'; ui.sub.purchases = 'orders'; ui.df = Object.assign(newDF('po'), { project: q.project || '', cc: q.cc || '', fromId: q.id, notes: 'For quotation ' + q.number, vatMode: q.vatMode, items: q.lines.map(l => ({ itemId: l.itemId || '', desc: l.desc, qty: String(l.qty), price: '', vat: l.vat, account: l.itemId ? '' : l.account })) });
      render(); window.scrollTo(0, 0); return;
    }
    op('followUpOrder', { id: q.id, to, date: today }, to === 'so' ? 'Sales order created' : 'Job order created').then(ok => { if (ok) { go('sales'); ui.sub.sales = to === 'so' ? 'sorders' : 'jorders'; render(); } });
  },
  sub: b => { ui.sub[b.dataset.p] = b.dataset.k; ui.dOpen = null; ui.df = null; ui.conv = null; ui.cf = null; ui.drf = null; ui.lcf = null; ui.err = ''; ui.rcv = null; render(); },
  askConvert: b => { ui.err = ''; ui.conv = { id: b.dataset.id, date: today, due: addDays(today, 30), wh: '', tn: {} }; render(); },
  ordStatus: b => op('setOrderStatus', { id: b.dataset.id, status: b.dataset.k }, 'Updated'),
  editOrder: b => {
    const o = S.orders.find(x => x.id === b.dataset.id); ui.err = ''; ui.dOpen = o.kind;
    ui.df = { kind: o.kind, id: o.id, notes: o.notes || '', party: o.party, tin: o.tin || '', number: o.number, ref: '', date: o.date, due: o.due || '', project: o.project || '', cc: o.cc || '', vatMode: o.vatMode, ewtRate: String(o.ewtRate || 0),
      items: o.lines.map(l => ({ itemId: l.itemId || '', desc: l.desc, qty: String(l.qty), price: inputVal(l.price), vat: l.vat, account: l.itemId ? '' : l.account })) };
    ui.sub[o.kind === 'po' ? 'purchases' : 'sales'] = { quote: 'orders', so: 'sorders', jo: 'jorders', po: 'orders' }[o.kind]; render(); window.scrollTo(0, 0);
  },
  printOrder: b => { const o = S.orders.find(x => x.id === b.dataset.id); if (o) printHTML(orderPrintHTML(o)); },
  askCredit: b => { ui.err = ''; ui.pf = null; ui.cf = { docId: b.dataset.id, date: today, reason: '', restock: false, q: {} }; render(); },
  askDelivery: b => { const d = S.docs.find(x => x.id === b.dataset.id); ui.err = ''; ui.drf = { invoiceId: d.id, date: today, deliverTo: '', driver: '', notes: '', q: {} }; d.lines.forEach((l, i) => { const left = q3(l.qty - deliveredQty(S, d.id, i)); if (left > 0) ui.drf.q[i] = String(left); }); render(); },
  askLanded: b => { ui.err = ''; const fr = acctByCode(S, '5100') || S.accounts.find(a => a.type === 'expense'); ui.lcf = { billId: b.dataset.id, date: today, amount: '', account: fr ? fr.id : '', basis: 'net' }; render(); },
  askReceived: b => { ui.err = ''; ui.rcv = { id: b.dataset.id, by: '', date: today }; render(); },
  bankTickAll: () => { const lines = bankLines(S, bankAcct()); lines.forEach(l => { if (l.date <= ui.bank.date) ui.bank.keys[l.key] = true; }); render(); },
  bankClear: () => { ui.bank.keys = {}; ui.bank.note = ''; render(); },
  bankSave: () => { const b = ui.bank; const keys = Object.keys(b.keys).filter(k => b.keys[k]); op('saveRecon', { account: bankAcct(), date: b.date, statementBalance: toCents(b.balance), keys }, 'Reconciliation saved').then(ok => { if (ok) { ui.bank.keys = {}; ui.bank.balance = ''; ui.bank.note = ''; render(); } }); },
  undoRecon: b => op('deleteRecon', { id: b.dataset.id }, 'Reconciliation undone'),
};
const ORD_CHANGES = {
  bankTick: el => { ui.bank.keys[el.dataset.k] = el.checked; render(); },
};
function importStatement(el) {
  const file = el.files && el.files[0]; if (!file) return; const rd = new FileReader();
  rd.onload = () => {
    try {
      const rows = statementRows(String(rd.result)), lines = bankLines(S, bankAcct()), used = new Set(); let hit = 0, last = '';
      rows.forEach(r => { if (r.date > last) last = r.date; });
      rows.forEach(r => {
        let best = null, bd = 99; lines.forEach(l => { if (used.has(l.key) || (l.debit - l.credit) !== r.amount) return; const d = Math.abs(daysBetween(l.date, r.date)); if (d <= 5 && d < bd) { best = l; bd = d; } });
        if (best) { used.add(best.key); ui.bank.keys[best.key] = true; hit++; }
      });
      if (last) ui.bank.date = last;
      ui.bank.note = hit + ' of ' + rows.length + ' statement rows matched a line in your books and were ticked. Review the rest by hand: unmatched statement rows may be bank charges or interest you still need to record in the Journal.'; ui.err = '';
    } catch (x) { ui.err = x.message; }
    el.value = ''; render();
  };
  rd.readAsText(file);
}
const ORD_FORMS = {
  convert: async () => { const c = ui.conv, o = S.orders.find(x => x.id === c.id), tracking = {}; o.lines.forEach((l, i) => { const it = l.itemId && S.items.find(x => x.id === l.itemId); if (it && it.track) tracking[i] = parseTracking((c.tn || {})[i], l.qty, it.track); }); if (await op('convertOrder', { id: c.id, date: c.date, due: c.due, wh: c.wh || '', tracking }, 'Converted')) { ui.conv = null; render(); } },
  credit: async () => { const f = ui.cf; const lines = Object.keys(f.q).map(i => ({ index: Number(i), qty: Number(f.q[i]) || 0 })).filter(l => l.qty > 0); if (await op('createCredit', { docId: f.docId, date: f.date, reason: f.reason, restock: f.restock, lines }, 'Credit saved')) { ui.cf = null; render(); } },
  delivery: async () => { const f = ui.drf; const lines = Object.keys(f.q).map(i => ({ index: Number(i), qty: Number(f.q[i]) || 0 })).filter(l => l.qty > 0); if (await op('createDelivery', { invoiceId: f.invoiceId, date: f.date, deliverTo: f.deliverTo, driver: f.driver, notes: f.notes, lines }, 'Delivery receipt saved')) { ui.drf = null; ui.sub.sales = 'deliveries'; render(); } },
  landed: async () => { const f = ui.lcf; if (await op('landedCost', { billId: f.billId, date: f.date, amount: toCents(f.amount), account: f.account, basis: f.basis }, 'Landed cost added')) { ui.lcf = null; render(); } },
  received: async () => { const f = ui.rcv; if (await op('setOrderStatus', { id: f.id, status: 'delivered', receivedBy: f.by, date: f.date }, 'Marked delivered')) { ui.rcv = null; render(); } },
};
