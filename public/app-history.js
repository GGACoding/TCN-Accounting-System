/* ===== Transaction history (contacts and items) and invoice/bill reissue ===== */
ui.hist = null; ui.voidReason = ''; ui.q2307 = '';
function qRange(key) { const y = Number(key.slice(0, 4)), q = Number(key.slice(6)); return { from: y + '-' + String(q * 3 - 2).padStart(2, '0') + '-01', to: monthEnd(y + '-' + String(q * 3).padStart(2, '0')) }; }
function quarterKeys() { let y = Number(today.slice(0, 4)), q = Math.ceil(Number(today.slice(5, 7)) / 3); const out = []; for (let i = 0; i < 8; i++) { out.push(y + '-Q' + q); q--; if (q === 0) { q = 4; y--; } } return out; }
function quarterOf(date) { return date.slice(0, 4) + '-Q' + Math.ceil(Number(date.slice(5, 7)) / 3); }
function print2307For(name, key) {
  const r = qRange(key), cert = certs2307(S, r.from, r.to).find(x => x.party === name);
  if (!cert) { toast('No tax was withheld from ' + name + ' in ' + key.replace('-', ' ') + '.'); return; }
  printHTML(print2307HTML(cert, r.from, r.to));
}
function histPanel(type) {
  const h = ui.hist; if (!h || (type && h.type !== type)) return '';
  try {
    if (h.type === 'party') {
      const r = partyHistory(S, h.id), p = r.party;
      return `<section class="panel stack"><div class="row" style="justify-content:space-between"><h2>History: ${esc(p.name)}</h2><div class="row"><button class="btn ghost sm" data-act="histJournal" data-id="${esc(p.id)}">Journal entries</button><button class="btn ghost sm" data-act="histCsv">Download CSV</button><button class="btn ghost sm" data-act="closeHist">Close</button></div></div>
        ${p.kind !== 'customer' ? `<div class="row"><label class="f" for="q2307" style="margin:0">Certificate of tax we withheld (2307), quarter<select id="q2307" data-bind="q2307">${quarterKeys().map(k => `<option value="${k}" ${(ui.q2307 || quarterKeys()[1]) === k ? 'selected' : ''}>${k.replace('-', ' ')}</option>`).join('')}</select></label><button class="btn sm" data-act="print2307Party" data-name="${esc(p.name)}">Print 2307</button></div>` : ''}
        <div class="totals">${p.kind !== 'supplier' ? `<span>Invoiced <b>${money(r.invoiced)}</b></span><span>Still owed to us <b>${money(r.owed)}</b></span>` : ''}${p.kind !== 'customer' ? `<span>Billed by them <b>${money(r.billed)}</b></span><span>We still owe <b>${money(r.owing)}</b></span>` : ''}</div>
        <div class="tblbox"><table style="min-width:640px"><thead><tr><th>Date</th><th>Transaction</th><th>No.</th><th>Notes</th><th class="r">Amount</th><th class="r">Balance</th></tr></thead><tbody>
        ${r.rows.map(x => `<tr${x.void ? ' style="opacity:.6"' : ''}><td style="white-space:nowrap">${fmtDate(x.date)}</td><td>${esc(x.type)}</td><td class="acct">${esc(x.no)}</td><td class="small muted">${esc(x.note)}</td><td class="num">${num(x.debit || x.credit || x.paid || x.total || 0)}</td><td class="num">${x.balance !== undefined && !x.void && /^(Invoice|Bill)$/.test(x.type) ? num(x.balance) : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No transactions yet.</td></tr>'}
        </tbody></table></div></section>`;
    }
    const r = itemHistory(S, h.id), it = r.item;
    return `<section class="panel stack"><div class="row" style="justify-content:space-between"><h2>History: ${esc(it.sku)} · ${esc(it.name)}</h2><div class="row"><button class="btn ghost sm" data-act="histCsv">Download CSV</button><button class="btn ghost sm" data-act="closeHist">Close</button></div></div>
      <div class="totals"><span>On hand <b>${qtyFmt(r.onHand)} ${esc(it.unit)}</b></span><span>Bought <b>${qtyFmt(r.bought.qty)}</b> for ${money(r.bought.value)}</span><span>Sold <b>${qtyFmt(r.sold.qty)}</b> at cost ${money(r.sold.value)}</span></div>
      <div class="tblbox"><table style="min-width:640px"><thead><tr><th>Date</th><th>Transaction</th><th>No.</th><th>Supplier / customer</th><th class="r">Qty</th><th class="r">Unit cost</th><th class="r">Value</th></tr></thead><tbody>
      ${r.rows.map(x => `<tr><td style="white-space:nowrap">${fmtDate(x.date)}</td><td>${esc(x.type)}</td><td class="acct">${esc(x.no)}</td><td>${esc(x.party)}</td><td class="num">${qtyFmt(x.qty)}</td><td class="num">${num(x.unitCost)}</td><td class="num">${num(Math.abs(x.value))}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">No movements yet.</td></tr>'}
      </tbody></table></div></section>`;
  } catch (e) { ui.hist = null; return ''; }
}
function histCsvText() {
  const h = ui.hist; if (!h) return '';
  const rows = [];
  if (h.type === 'party') { const r = partyHistory(S, h.id); rows.push(['Date', 'Transaction', 'No.', 'Notes', 'Amount']); r.rows.forEach(x => rows.push([x.date, x.type, x.no, x.note, ((x.debit || x.credit || x.paid || x.total || 0) / 100).toFixed(2)])); }
  else { const r = itemHistory(S, h.id); rows.push(['Date', 'Transaction', 'No.', 'Supplier or customer', 'Qty', 'Unit cost', 'Value']); r.rows.forEach(x => rows.push([x.date, x.type, x.no, x.party, x.qty, (x.unitCost / 100).toFixed(2), (Math.abs(x.value) / 100).toFixed(2)])); }
  return '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
function startReplacement(d, reissue) {
  ui.err = ''; ui.dOpen = d.kind; const pl = payloadFromDoc(d);
  ui.df = Object.assign(newDF(d.kind), { party: pl.party, tin: pl.tin, project: pl.project, cc: pl.cc, vatMode: pl.vatMode, vatAdj: pl.vatAdj, vatPct: String(pl.vatPct), vatAmt: pl.vatAmt ? inputVal(d.fx ? Math.round(pl.vatAmt / d.fx.rate) : pl.vatAmt) : '', ewtRate: String(pl.ewtRate), atc: d.atc || '', wh: pl.wh, poNo: d.poNo || '', due: d.due || addDays(today, 30), replaces: d.id, replacesNo: d.number, reason: '', cur: d.fx ? d.fx.cur : 'PHP', rate: d.fx ? String(Number(d.fx.rate)) : '',
    items: d.lines.map(l => ({ itemId: l.itemId || '', desc: l.desc, qty: String(l.qty), price: inputVal(d.fx && l.fxPrice != null ? l.fxPrice : l.price), vat: l.vat, account: l.itemId ? '' : l.account, tn: '' })) });
  ui.sub[d.kind === 'invoice' ? 'sales' : 'purchases'] = d.kind === 'invoice' ? 'invoices' : 'bills'; render(); window.scrollTo(0, 0);
}
const HIST_ACTIONS = {
  histParty: b => { ui.hist = { type: 'party', id: b.dataset.id }; render(); window.scrollTo(0, 0); },
  histItem: b => { ui.hist = { type: 'item', id: b.dataset.id }; render(); window.scrollTo(0, 0); },
  print2307Party: b => print2307For(b.dataset.name, ui.q2307 || quarterKeys()[1]),
  print2307Bill: b => { const d = S.docs.find(x => x.id === b.dataset.id); if (d) print2307For(d.party, quarterOf(d.date)); },
  closeHist: () => { ui.hist = null; render(); },
  histJournal: b => { ui.rep.kind = 'party'; ui.rep.party = b.dataset.id; ui.rep.from = '2000-01-01'; location.hash = '#reports'; },
  histCsv: () => { saveFile('history.csv', histCsvText(), 'text/csv'); },
  reissue: b => { const d = S.docs.find(x => x.id === b.dataset.id); if (d) startReplacement(d, true); },
  replaceVoided: b => { const d = S.docs.find(x => x.id === b.dataset.id); if (d) startReplacement(d, false); },
};
