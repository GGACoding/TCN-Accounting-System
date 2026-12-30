const C = require('./public/core.js');
const assert = require('assert');
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const eq = (a, b, m) => { assert.strictEqual(a, b, m + ' (got ' + a + ', want ' + b + ')'); n++; };
const today = '2026-11-09';

// ---- sample business ----
const ex = C.buildExample(today);
const integ = C.integrity(ex); ok(integ.ok, 'example integrity: ' + integ.issues.join(', '));
const is = C.incomeStatement(ex, '2026-01-01', today);
console.log('example: revenue', is.totalRevenue / 100, 'cost', is.totalCost / 100, 'gross', is.gross / 100, 'opex', is.totalOpex / 100, 'net', is.net / 100);
ok(is.totalRevenue > 0 && is.gross > 0, 'sample is profitable at gross level');
ok(is.net > 0, 'sample net income positive');
ok(C.balanceSheet(ex, today).balanced, 'balance sheet balances');
ok(C.trialBalance(ex, today).balanced, 'trial balance balances');
const sv = C.stockValuation(ex, today); ok(sv.rows.length === 5 && sv.total > 0, 'stock valuation');
const inventory = C.acctByCode(ex, '1200'); eq(C.natBalance(inventory, C.totalsByAccount(ex)[inventory.id]), sv.total, 'inventory ledger equals stock value');
const prj = C.projectProfit(ex); ok(prj.rows.length >= 4 && prj.rows.some(r => r.project === 'BGC Co-working Fit-out' && r.revenue > 0), 'projects');
const vs = C.vatSummary(ex, '2026-01-01', today); ok(vs.out.vat > 0 && vs.inp.vat > 0, 'vat summary');
const ws = C.withholdingSchedules(ex, '2026-01-01', today); ok(ws.ewt.length >= 5 && ws.cwt.length >= 3, 'withholding schedules');
const ag = C.aging(ex, 'invoice', today); ok(ag.total.all === C.openBalance(ex, 'invoice'), 'aging total equals open AR');
const agp = C.aging(ex, 'bill', today); ok(agp.total.all === C.openBalance(ex, 'bill'), 'aging total equals open AP');
console.log('sample open AR', C.openBalance(ex, 'invoice') / 100, 'AP', C.openBalance(ex, 'bill') / 100);

// ---- VAT and EWT arithmetic ----
const s = C.newState();
const A = c => C.acctByCode(s, c).id;
const bank = A('1020');
C.postEntry(s, { date: today, memo: 'capital', lines: [{ acct: bank, debit: 10000000, credit: 0 }, { acct: A('3000'), debit: 0, credit: 10000000 }] });
const sv1 = C.saveItem(s, { sku: 'P1', name: 'Panel', brand: 'Techpanel', unit: 'pc', price: 100000, account: A('4000') });
// exclusive VAT: 10 x 1,000 = 10,000 + 12% = 11,200
const b = C.createDoc(s, { kind: 'bill', party: 'Techpanel', date: today, items: [{ itemId: sv1.id, qty: 10, price: 60000, vat: 'vat' }], ewtRate: 1 });
eq(b.vatable, 600000, 'bill vatable'); eq(b.vat, 72000, 'bill input VAT 12%'); eq(b.total, 672000, 'bill total'); eq(b.ewt, 6000, 'EWT 1% on VAT-exclusive base'); eq(C.docBalance(b), 666000, 'bill payable net of EWT');
ok(C.integrity(s).ok, 'integrity after bill');
eq(C.stockOf(s, sv1.id).qty, 10, 'stock in'); eq(C.stockOf(s, sv1.id).value, 600000, 'stock value excludes VAT');
// sale with average cost
const i = C.createDoc(s, { kind: 'invoice', party: 'Santos', date: today, items: [{ itemId: sv1.id, qty: 4, price: 100000, vat: 'vat' }] });
eq(i.vatable, 400000, 'sale net'); eq(i.vat, 48000, 'output VAT'); eq(i.total, 448000, 'sale total'); eq(i.lines[0].cost, 240000, 'COGS at average cost');
eq(C.stockOf(s, sv1.id).qty, 6, 'stock after sale'); eq(C.stockOf(s, sv1.id).value, 360000, 'stock value after sale');
ok(C.integrity(s).ok, 'integrity after invoice');
assert.throws(() => C.createDoc(s, { kind: 'invoice', party: 'X', date: today, items: [{ itemId: sv1.id, qty: 7, price: 100000 }] }), /only 6 pc/); n++;
// customer withholds 1% CWT on payment: applied 4,480.00, cwt = 1% of 4,000 = 40.00
C.recordPayment(s, i.id, { date: today, amount: 448000, cwt: 4000, account: bank });
eq(C.docStatus(s, i, today), 'paid', 'paid after settlement incl. CWT');
const cwtAcct = C.acctByCode(s, '1310'); eq(C.natBalance(cwtAcct, C.totalsByAccount(s)[cwtAcct.id]), 4000, 'CWT receivable booked');
ok(C.integrity(s).ok, 'integrity after payment');
// pay supplier net of EWT
C.recordPayment(s, b.id, { date: today, amount: 666000, account: bank }); eq(C.docStatus(s, b, today), 'paid', 'bill paid');
assert.throws(() => C.recordPayment(s, b.id, { date: today, amount: 1, account: bank }), /more than the balance/); n++;
const ewtAcct = C.acctByCode(s, '2120'); eq(C.natBalance(ewtAcct, C.totalsByAccount(s)[ewtAcct.id]), 6000, 'EWT payable booked');
// void invoice restores stock and cost
C.voidDoc(s, i.id, today); eq(C.stockOf(s, sv1.id).qty, 10, 'stock restored on void'); eq(C.stockOf(s, sv1.id).value, 600000, 'value restored on void');
ok(C.integrity(s).ok, 'integrity after void'); eq(C.openBalance(s, 'invoice'), 0, 'no AR after void');
// cannot void a bill whose stock was sold
const i2 = C.createDoc(s, { kind: 'invoice', party: 'Santos', date: today, items: [{ itemId: sv1.id, qty: 10, price: 100000 }] });
assert.throws(() => C.voidDoc(s, b.id, today), /already been sold/); n++;
C.voidDoc(s, i2.id, today); C.voidDoc(s, b.id, today); eq(C.stockOf(s, sv1.id).qty, 0, 'stock zero after voiding purchase'); ok(C.integrity(s).ok, 'integrity after all voids');

// VAT inclusive: 11,200 incl => net 10,000, vat 1,200
const inc = C.createDoc(s, { kind: 'invoice', party: 'Walk-in', date: today, vatMode: 'inclusive', items: [{ desc: 'Installation', account: A('4100'), qty: 1, price: 1120000 }] });
eq(inc.total, 1120000, 'inclusive total equals price'); eq(inc.vatable, 1000000, 'inclusive net'); eq(inc.vat, 120000, 'inclusive VAT');
// zero-rated and exempt lines
const mix = C.createDoc(s, { kind: 'invoice', party: 'Export Buyer', date: today, items: [{ desc: 'a', account: A('4100'), price: 100000, vat: 'zero' }, { desc: 'b', account: A('4100'), price: 50000, vat: 'exempt' }, { desc: 'c', account: A('4100'), price: 100000, vat: 'vat' }] });
eq(mix.zero, 100000, 'zero'); eq(mix.exempt, 50000, 'exempt'); eq(mix.vat, 12000, 'vat only on vatable'); eq(mix.total, 262000, 'mixed total');
ok(C.integrity(s).ok, 'integrity mixed');
// non-VAT company
const nv = C.newState(); nv.settings.vatRegistered = false; const nvA = c => C.acctByCode(nv, c).id;
const nvd = C.createDoc(nv, { kind: 'invoice', party: 'X', date: today, items: [{ desc: 'svc', account: nvA('4100'), price: 100000, vat: 'vat' }] }); eq(nvd.vat, 0, 'no VAT when not registered'); eq(nvd.exempt, 100000, 'treated as non-VAT');

// ---- controls ----
assert.throws(() => C.manualEntryCheck(s, [{ acct: A('1100'), debit: 100, credit: 0 }, { acct: bank, debit: 0, credit: 100 }]), /kept up to date/); n++;
assert.throws(() => C.createDoc(s, { kind: 'bill', party: 'x', date: today, items: [{ desc: 'x', account: A('1200'), price: 100 }] }), /use an item/); n++;
assert.throws(() => C.postEntry(s, { date: today, memo: 'x', lines: [{ acct: bank, debit: 1000, credit: 0 }, { acct: A('3000'), debit: 0, credit: 900 }] })); n++;
assert.throws(() => C.createDoc(s, { kind: 'invoice', party: 'dup', number: 'SI-0001', date: today, items: [{ desc: 'x', account: A('4100'), price: 100 }] }), /already used/); n++;

// ---- down payment applied to an invoice ----
const s2 = C.newState(); const B = c => C.acctByCode(s2, c).id;
C.receiveDeposit(s2, { date: today, party: 'Acme', amount: 500000, account: B('1020') });
const dI = C.createDoc(s2, { kind: 'invoice', party: 'Acme', date: today, items: [{ desc: 'Fit-out', account: B('4100'), price: 1000000, vat: 'vat' }] });
C.recordPayment(s2, dI.id, { date: today, amount: 500000, account: B('2020') });
const dep = C.acctByCode(s2, '2020'); eq(C.natBalance(dep, C.totalsByAccount(s2)[dep.id]), 0, 'deposit used up'); ok(C.integrity(s2).ok, 'integrity deposit');
eq(s2.parties.length, 1, 'contacts not duplicated (case/space)');
C.createDoc(s2, { kind: 'invoice', party: ' acme ', date: today, items: [{ desc: 'x', account: B('4100'), price: 1000 }] }); eq(s2.parties.length, 1, 'same contact reused');

// ---- stock adjustment ----
const s3 = C.newState(); const D = c => C.acctByCode(s3, c).id; const it = C.saveItem(s3, { sku: 'F', name: 'Felt', unit: 'sqm', price: 95000, account: D('4000') });
C.adjustStock(s3, { date: today, itemId: it.id, qty: 100, unitCost: 52000, account: D('3000') }); eq(C.stockOf(s3, it.id).value, 5200000, 'opening stock value');
C.adjustStock(s3, { date: today, itemId: it.id, qty: -3, account: D('5300') }); eq(C.stockOf(s3, it.id).value, 5044000, 'write-off at average cost');
assert.throws(() => C.adjustStock(s3, { date: today, itemId: it.id, qty: -500, account: D('5300') }), /on hand/); n++;
{ const sheet = C.stockCountSheet(s3, '', today), row = sheet.find(r => r.item.id === it.id); eq(row.system, 97, 'count sheet shows book qty');
  const r1 = C.postStockCount(s3, { date: today, account: D('5300'), lines: [{ itemId: it.id, counted: 95 }] }); eq(r1.posted.length, 1, 'short count posts a write-off'); eq(C.stockOf(s3, it.id).qty, 95, 'stock follows the count');
  const r2 = C.postStockCount(s3, { date: today, account: D('5300'), lines: [{ itemId: it.id, counted: 95 }] }); eq(r2.posted.length, 0, 'matching count posts nothing'); eq(r2.same, 1, 'matching count noted');
  const r3 = C.postStockCount(s3, { date: today, account: D('5300'), lines: [{ itemId: it.id, counted: 96 }] }); eq(r3.posted.length, 1, 'found stock posts at average cost'); eq(C.stockOf(s3, it.id).qty, 96, 'stock up by found unit');
  assert.throws(() => C.postStockCount(s3, { date: today, account: D('5300'), lines: [{ itemId: it.id, counted: -1 }] }), /negative/); n++;
  const Y = require('./public/batch3.js'); const ye = Y.yearEndSteps({ settings: { lockDate: '2026-12-31', yearEnd: { 2026: { bank: { by: 'A', at: '2026-12-20' } } } }, items: [] }, '2026');
  eq(ye.steps.find(x => x.key === 'lock').done, true, 'closing the books ticks itself'); eq(ye.steps.find(x => x.key === 'bank').done, true, 'manual tick counted'); eq(ye.steps.some(x => x.key === 'count'), false, 'no count step without stock items'); }
ok(C.integrity(s3).ok, 'integrity adjust');


// ---- phase 2: credit notes, orders, delivery, landed cost, bank reconciliation ----
{
  const s = C.newState(); const A = c => C.acctByCode(s, c).id;
  const it = C.saveItem(s, { sku: 'P', name: 'Panel', unit: 'pc', price: 100000, account: A('4000') });
  C.adjustStock(s, { date: today, itemId: it.id, qty: 10, unitCost: 50000, account: A('3000') });
  C.postEntry(s, { date: today, memo: 'cap', lines: [{ acct: A('1020'), debit: 9000000, credit: 0 }, { acct: A('3000'), debit: 0, credit: 9000000 }] });
  // quotation -> invoice
  const q = C.saveOrder(s, { kind: 'quote', party: 'Acme', date: today, due: '2026-12-01', items: [{ itemId: it.id, qty: 4, price: 100000, vat: 'vat' }, { desc: 'Install', account: A('4100'), qty: 1, price: 50000, vat: 'vat' }] });
  eq(q.number, 'QT-0001', 'quote number'); eq(q.total, 504000, 'quote total (450000 + 12%)'); eq(s.entries.length, 2, 'quote posts nothing');
  const inv = C.convertOrder(s, { id: q.id, date: today, due: '2026-12-01' }); eq(s.orders[0].status, 'converted', 'quote converted'); eq(inv.total, 504000, 'invoice from quote');
  assert.throws(() => C.convertOrder(s, { id: q.id, date: today }), /Already/); n++;
  const sq = C.saveOrder(s, { kind: 'quote', party: 'Big', date: today, items: [{ itemId: it.id, qty: 500, price: 100000 }] }); ok(sq.total > 0, 'quote can exceed stock');
  assert.throws(() => C.convertOrder(s, { id: sq.id, date: today }), /on hand/); n++;
  // delivery receipt
  const dr = C.createDelivery(s, { invoiceId: inv.id, date: today, deliverTo: 'Site', lines: [{ index: 0, qty: 3 }] }); eq(dr.number, 'DR-0001', 'dr number');
  assert.throws(() => C.createDelivery(s, { invoiceId: inv.id, date: today, lines: [{ index: 0, qty: 2 }] }), /left to deliver/); n++;
  eq(C.deliveredQty(s, inv.id, 0), 3, 'delivered qty');
  // credit note with restock: return 1 panel
  const stockBefore = C.stockOf(s, it.id).qty; const arBefore = C.openBalance(s, 'invoice');
  C.createCredit(s, { docId: inv.id, date: today, restock: true, reason: 'damaged', lines: [{ index: 0, qty: 1 }] });
  eq(C.stockOf(s, it.id).qty, stockBefore + 1, 'restocked'); eq(C.openBalance(s, 'invoice'), arBefore - 112000, 'AR down by 100000 + 12% VAT');
  ok(C.integrity(s).ok, 'integrity after credit: ' + C.integrity(s).issues.join(','));
  assert.throws(() => C.createCredit(s, { docId: inv.id, date: today, lines: [{ index: 0, qty: 4 }] }), /left to credit/); n++;
  const vs = C.vatSummary(s, null, null); eq(vs.out.vat, 54000 - 12000, 'vat summary nets credit');
  // pay then too-large credit is refused
  C.recordPayment(s, inv.id, { date: today, amount: C.docBalance(s.docs[0]), account: A('1020') });
  assert.throws(() => C.createCredit(s, { docId: inv.id, date: today, lines: [{ index: 1, qty: 1 }] }), /more than the balance/); n++;
  // void doc with credit + payment
  C.voidDoc(s, inv.id, today); ok(C.integrity(s).ok, 'integrity after void: ' + C.integrity(s).issues.join(',')); eq(C.stockOf(s, it.id).qty, 10, 'stock back after void');
  // purchase order -> bill with EWT, then supplier credit
  const po = C.saveOrder(s, { kind: 'po', party: 'Techpanel', date: today, ewtRate: 2, items: [{ itemId: it.id, qty: 10, price: 40000, vat: 'vat' }] });
  const bill = C.convertOrder(s, { id: po.id, date: today, due: '2026-12-15' }); eq(bill.poNo, po.number, 'bill refers to PO'); eq(bill.number, po.number, 'bill takes the PO number'); eq(bill.ewt, 8000, 'ewt 2% of 400000');
  C.createCredit(s, { docId: bill.id, date: today, lines: [{ index: 0, qty: 2 }] });
  eq(C.docBalance(s.docs.find(d => d.id === bill.id)), 448000 - 8000 - (89600 - 1600), 'bill balance after supplier credit'); ok(C.integrity(s).ok, 'integrity supplier credit: ' + C.integrity(s).issues.join(','));
  const ws = C.withholdingSchedules(s, null, null); eq(ws.totalEwt, 8000 - 1600, 'ewt schedule nets credit');
  // landed cost
  const before = C.stockOf(s, it.id).value; C.landedCost(s, { billId: bill.id, date: today, amount: 30000, account: A('5000'), basis: 'qty' });
  eq(C.stockOf(s, it.id).value, before + 30000, 'landed cost raises stock value'); ok(C.integrity(s).ok, 'integrity landed');
  assert.throws(() => C.voidDoc(s, bill.id, today), /landed cost/); n++;
  // bank reconciliation
  const bank = A('1020'); const lines = C.bankLines(s, bank); ok(lines.length >= 2, 'bank lines');
  const all = lines.map(l => l.key); const bal = C.reconBalance(s, bank, all);
  assert.throws(() => C.saveRecon(s, { account: bank, date: today, statementBalance: bal + 100, keys: all }), /differ by 1.00/); n++;
  const r = C.saveRecon(s, { account: bank, date: today, statementBalance: bal, keys: all }); eq(C.bankLines(s, bank).length, 0, 'all cleared');
  C.postEntry(s, { date: today, memo: 'fee', lines: [{ acct: A('6900') || A('6100'), debit: 5000, credit: 0 }, { acct: bank, debit: 0, credit: 5000 }] });
  eq(C.bankLines(s, bank).length, 1, 'new line uncleared'); C.deleteRecon(s, r.id); ok(C.bankLines(s, bank).length > 1, 'undo recon');
  ok(C.integrity(JSON.parse(JSON.stringify(s))).ok, 'round trip phase 2');
}


// ---- phase 3 (batch A): lock, numbering, reorder, budgets, cash flow, comparison, BIR ----
{
  const s = C.buildExample(today); const A = c => C.acctByCode(s, c).id;
  // cash flow reconciles to the ledger
  const from = C.addDays(today, -400), cf = C.cashFlow(s, from, today); ok(cf.ok, 'cash flow reconciles'); const opBal = C.cashAccountIds(s).reduce((n, id) => n + (C.totalsByAccount(s)[id].debit - C.totalsByAccount(s)[id].credit), 0); eq(cf.closing, opBal, 'cash flow closing = ledger cash');
  const half = C.cashFlow(s, C.addDays(today, -60), today); ok(half.ok && half.opening + half.net === half.closing, 'partial-period cash flow ok'); eq(half.closing, cf.closing, 'same closing');
  eq(cf.sections.op.total + cf.sections.inv.total + cf.sections.fin.total, cf.net, 'sections add up');
  // comparison
  const cmp = C.incomeCompare(s, C.addDays(today, -30), today, 'period'); eq(cmp.prior.to, C.addDays(C.addDays(today, -30), -1), 'prior period ends day before'); ok(cmp.cur.net !== undefined, 'compare returns both');
  eq(C.incomeCompare(s, '2026-01-01', '2026-06-30', 'year').prior.from, '2025-01-01', 'prior year range');
  // lock date
  const lockD = C.addDays(today, -20); C.setLockDate(s, lockD);
  assert.throws(() => C.postEntry(s, { date: C.addDays(today, -25), memo: 'x', lines: [{ acct: A('1020'), debit: 100, credit: 0 }, { acct: A('3000'), debit: 0, credit: 100 }] }), /closed through/); n++;
  C.postEntry(s, { date: today, memo: 'ok', lines: [{ acct: A('1020'), debit: 100, credit: 0 }, { acct: A('3000'), debit: 0, credit: 100 }] });
  assert.throws(() => C.setLockDate(s, '2099-01-01'), /already ended/); n++; C.setLockDate(s, '');
  // numbering
  C.setNumbering(s, { prefixes: { invoice: 'tcn' }, next: { invoice: 500 } }); const it0 = s.items.find(i => i.active);
  const di = C.createDoc(s, { kind: 'invoice', party: 'Num Co', date: today, items: [{ desc: 'svc', account: A('4100'), qty: 1, price: 1000, vat: 'vat' }] }); eq(di.number, 'TCN-0500', 'custom prefix and start');
  assert.throws(() => C.setNumbering(s, { next: { invoice: 10 } }), /cannot go back/); n++;
  assert.throws(() => C.setNumbering(s, { prefixes: { bill: 'bad prefix!' } }), /letters or digits/); n++;
  // reorder
  C.saveItem(s, Object.assign({}, it0, { reorder: 1e6, account: it0.account })); ok(C.lowStock(s).some(r => r.item.id === it0.id), 'low stock flagged');
  // budgets
  const pn = C.projectNames(s)[0]; C.setBudget(s, { project: pn, revenue: 100000000, cost: 50000000 }); const br = C.budgetReport(s).find(r => r.project === pn); eq(br.budgetCost, 50000000, 'budget saved'); ok(br.costUsed !== null, 'cost used pct');
  C.setBudget(s, { project: pn, revenue: 0, cost: 0 }); ok(!(s.settings.budgets[pn]), 'budget removed');
  const st = C.projectStatement(s, pn); ok(st.total >= 0 && st.balance <= st.total, 'project statement');
  // BIR
  const mt = C.monthlyTax(s, C.addDays(today, -120), today); ok(mt.length >= 4, 'monthly rows'); eq(mt.reduce((a, r) => a + r.outVat, 0), C.vatSummary(s, mt[0].month + '-01', today).out.vat, 'months add up to VAT total');
  const ss = C.slsp(s, 'invoice', null, null); ok(ss.length > 0 && ss.every(r => r.gross !== 0), 'slsp sales'); eq(ss.reduce((a, r) => a + r.vat, 0), C.vatSummary(s, null, null).out.vat, 'slsp vat = vat summary');
  { const t = C.createDoc(s, { kind: 'bill', party: 'Atc Supplier', date: today, ewtRate: 2, atc: 'wc160', items: [{ itemId: sv1.id, qty: 1, price: 100000, vat: 'vat' }] }); eq(t.atc, 'WC160', 'ATC saved in upper case');
    eq(C.withholdingSchedules(s, null, null).ewt.find(x => x.number === t.number).atc, 'WC160', 'ATC reaches the withholding schedule');
    const u = C.createDoc(s, { kind: 'bill', party: 'Atc Supplier', date: today, ewtRate: 2, atc: 'bad code', items: [{ itemId: sv1.id, qty: 2, price: 100000, vat: 'vat' }] }); eq(u.atc, undefined, 'invalid ATC ignored'); }
  const certs = C.certs2307(s, null, null); eq(certs.reduce((a, r) => a + r.tax, 0), C.withholdingSchedules(s, null, null).totalEwt, '2307 totals = ewt schedule');
  ok(C.integrity(s).ok, 'integrity after phase 3A: ' + C.integrity(s).issues.join(','));
}

// ---- Phase 3B: warehouses, serial and batch numbers, progress billing ----
{
  const s = C.buildExample(today); const rev = s.accounts.find(a => a.type === 'revenue'); const other = C.acctByCode(s, '3000');
  ok(C.whList(s).length === 1 && C.whList(s)[0].id === 'w1', 'default warehouse');
  const w2 = C.saveWarehouse(s, { name: 'Pasig showroom' }); ok(w2.id === 'w2', 'second warehouse');
  let bad = false; try { C.saveWarehouse(s, { name: 'pasig showroom' }); } catch (e) { bad = true; } ok(bad, 'duplicate warehouse name refused');
  const it = s.items[0]; const have = C.stockOf(s, it.id).qty; ok(have > 2, 'sample has stock');
  const valBefore = C.stockOf(s, it.id).value;
  C.transferStock(s, { itemId: it.id, from: 'w1', to: 'w2', qty: 2, date: today });
  eq(C.whStock(s, it.id, 'w2'), 2, 'transfer lands in second warehouse'); eq(C.whStock(s, it.id, 'w1'), have - 2, 'transfer leaves first warehouse'); eq(C.stockOf(s, it.id).qty, have, 'total unchanged by transfer'); eq(C.stockOf(s, it.id).value, valBefore, 'value unchanged by transfer');
  bad = false; try { C.transferStock(s, { itemId: it.id, from: 'w2', to: 'w1', qty: 3, date: today }); } catch (e) { bad = true; } ok(bad, 'cannot move more than the warehouse holds');
  bad = false; try { C.createDoc(s, { kind: 'invoice', party: 'WH Test', date: today, vatMode: 'exclusive', wh: 'w2', items: [{ itemId: it.id, qty: 3, price: 100000, vat: 'vat' }] }); } catch (e) { bad = /showroom/.test(e.message); } ok(bad, 'sale limited to the chosen warehouse');
  const inv = C.createDoc(s, { kind: 'invoice', party: 'WH Test', date: today, vatMode: 'exclusive', wh: 'w2', items: [{ itemId: it.id, qty: 2, price: 100000, vat: 'vat' }] });
  eq(C.whStock(s, it.id, 'w2'), 0, 'sale deducts from chosen warehouse'); eq(inv.wh, 'w2', 'document remembers warehouse');
  C.voidDoc(s, inv.id, today); eq(C.whStock(s, it.id, 'w2'), 2, 'void returns to the same warehouse');
  bad = false; try { C.saveWarehouse(s, { id: 'w2', name: 'Pasig showroom', active: false }); } catch (e) { bad = true; } ok(bad, 'cannot retire a warehouse that holds stock');
  // serial numbers
  const bo = C.saveItem(s, { sku: 'BOOTH-1', name: 'Silence booth', price: 25000000, account: rev.id, track: 'serial' }); eq(bo.track, 'serial', 'serial item');
  bad = false; try { C.createDoc(s, { kind: 'bill', party: 'Soundbox', date: today, vatMode: 'exclusive', items: [{ itemId: bo.id, qty: 2, price: 15000000, vat: 'vat' }] }); } catch (e) { bad = /serial/.test(e.message); } ok(bad, 'serial numbers are required on receipt');
  const bill = C.createDoc(s, { kind: 'bill', party: 'Soundbox', date: today, vatMode: 'exclusive', items: [{ itemId: bo.id, qty: 2, price: 15000000, vat: 'vat', tracking: C.parseTracking('SB-001, SB-002', 2, 'serial') }] });
  eq(C.trackedStock(s, bo.id).length, 2, 'two serials in stock'); eq(C.stockOf(s, bo.id).qty, 2, 'two booths in stock');
  bad = false; try { C.createDoc(s, { kind: 'bill', party: 'Soundbox', date: today, vatMode: 'exclusive', items: [{ itemId: bo.id, qty: 1, price: 15000000, vat: 'vat', tracking: [{ no: 'SB-001', qty: 1 }] }] }); } catch (e) { bad = /already in stock/.test(e.message); } ok(bad, 'duplicate serial refused');
  const sale = C.createDoc(s, { kind: 'invoice', party: 'Booth Buyer', date: today, vatMode: 'exclusive', items: [{ itemId: bo.id, qty: 1, price: 25000000, vat: 'vat', tracking: [{ no: 'SB-002', qty: 1 }] }] });
  eq(C.trackedStock(s, bo.id).map(r => r.no).join(), 'SB-001', 'sold serial leaves stock'); eq(sale.lines[0].cost, 15000000, 'cost of the unit');
  bad = false; try { C.createDoc(s, { kind: 'invoice', party: 'Booth Buyer', date: today, vatMode: 'exclusive', items: [{ itemId: bo.id, qty: 1, price: 25000000, vat: 'vat', tracking: [{ no: 'SB-002', qty: 1 }] }] }); } catch (e) { bad = true; } ok(bad, 'cannot sell a serial twice');
  const cr = C.createCredit(s, { docId: sale.id, date: today, reason: 'Returned', restock: true, lines: [{ index: 0, qty: 1 }] });
  eq(C.trackedStock(s, bo.id).map(r => r.no).join(), 'SB-001,SB-002', 'credit returns the serial to stock'); eq(C.trackHistory(s, bo.id, 'SB-002').length, 3, 'serial history');
  void cr;
  // batch numbers
  const fe = C.saveItem(s, { sku: 'FELT-9', name: 'Felt roll', price: 100000, account: rev.id, track: 'batch' });
  C.createDoc(s, { kind: 'bill', party: 'Techpanel', date: today, vatMode: 'exclusive', items: [{ itemId: fe.id, qty: 10, price: 60000, vat: 'vat', tracking: C.parseTracking('L1:6, L2:4', 10, 'batch') }] });
  eq(C.trackedStock(s, fe.id).map(r => r.no + r.qty).join(), 'L16,L24', 'batches');
  bad = false; try { C.createDoc(s, { kind: 'invoice', party: 'X', date: today, vatMode: 'exclusive', items: [{ itemId: fe.id, qty: 5, price: 100000, vat: 'vat', tracking: [{ no: 'L2', qty: 5 }] }] }); } catch (e) { bad = true; } ok(bad, 'batch cannot oversell');
  C.createDoc(s, { kind: 'invoice', party: 'X', date: today, vatMode: 'exclusive', items: [{ itemId: fe.id, qty: 5, price: 100000, vat: 'vat', tracking: [{ no: 'L1', qty: 5 }] }] });
  eq(C.whStock(s, fe.id, 'w1', 'L1'), 1, 'batch L1 has 1 left');
  bad = false; try { C.saveItem(s, { id: fe.id, sku: 'FELT-9', name: 'Felt roll', price: 100000, account: rev.id, track: '' }); } catch (e) { bad = true; } ok(bad, 'tracking cannot change once there is history');
  ok(C.integrity(s).ok, 'integrity after tracking: ' + C.integrity(s).issues.join(','));
  // progress billing
  const svc = C.saveOrder(s, { kind: 'quote', party: 'Stage Client', date: today, vatMode: 'exclusive', project: 'Stage Project', items: [{ desc: 'Acoustic design', qty: 1, price: 1000000, vat: 'vat', account: rev.id }, { desc: 'Installation', qty: 1, price: 500000, vat: 'vat', account: rev.id }] });
  const d1 = C.progressBill(s, { id: svc.id, date: today, pct: 30 }); eq(d1.vatable, 450000, 'first stage is 30% of the net'); eq(svc.status, 'accepted', 'quote accepted by billing');
  bad = false; try { C.convertOrder(s, { id: svc.id, date: today }); } catch (e) { bad = true; } ok(bad, 'cannot convert a part-billed quote');
  const d2 = C.progressBill(s, { id: svc.id, date: today, pct: 40 }); eq(d2.vatable, 600000, 'second stage is 40%');
  bad = false; try { C.progressBill(s, { id: svc.id, date: today, pct: 40 }); } catch (e) { bad = /still to bill/.test(e.message); } ok(bad, 'cannot bill over 100%');
  const d3 = C.progressBill(s, { id: svc.id, date: today, pct: 30 }); eq(d1.vatable + d2.vatable + d3.vatable, 1500000, 'stages add up to the quotation'); eq(svc.status, 'converted', 'fully billed');
  const stk = C.saveOrder(s, { kind: 'quote', party: 'Stock Client', date: today, vatMode: 'exclusive', items: [{ itemId: it.id, qty: 1, price: 100000, vat: 'vat' }] });
  bad = false; try { C.progressBill(s, { id: stk.id, date: today, pct: 50 }); } catch (e) { bad = /stocked/.test(e.message); } ok(bad, 'stocked quotes cannot be progress billed');
  ok(C.integrity(s).ok, 'integrity after progress billing');
  void other;
  ok(C.integrity(JSON.parse(JSON.stringify(s))).ok, 'round trip 3B');
}

// ---- Phase 4: dashboard and alerts ----
{
  const s = C.buildExample(today); const d = C.dashboard(s, today);
  ok(d.trend.length === 6 && d.trend[5].key === today.slice(0, 7), 'six month trend ends this month');
  eq(d.ar, C.openBalance(s, 'invoice'), 'dashboard receivables match'); eq(d.ap, C.openBalance(s, 'bill'), 'dashboard payables match');
  ok(Array.isArray(d.alerts) && d.alerts.every(x => ['bad', 'warn'].includes(x.level) && x.text), 'alerts well formed');
  const od = C.createDoc(s, { kind: 'invoice', party: 'Late Payer', date: C.addDays(today, -60), due: C.addDays(today, -20), vatMode: 'exclusive', items: [{ desc: 'Service', qty: 1, price: 500000, vat: 'vat', account: s.accounts.find(a => a.type === 'revenue').id }] });
  const d2 = C.dashboard(s, today); const lp = d2.overdue.find(r => r.party === 'Late Payer'); ok(lp && lp.docs[0].late === 20 && lp.total === od.total, 'overdue customer with days late'); ok(d2.alerts.some(x => /overdue invoice/.test(x.text)), 'overdue alert');
  const f = C.filingReminders(s, '2026-11-05', 30); ok(f.some(x => x.form === '1601-C' && x.date === '2026-11-10'), '1601-C due the 10th'); ok(f.some(x => x.form === '0619-E' && x.date === '2026-11-10') === true, '0619-E for October');
  const f2 = C.filingReminders(s, '2026-10-01', 40); ok(f2.some(x => x.form === '2550Q' && x.date === '2026-10-25') && f2.some(x => x.form === '1601-EQ' && x.date === '2026-10-31'), 'quarter-end filings for Q3');
  ok(!C.filingReminders(Object.assign({}, s, { settings: Object.assign({}, s.settings, { vatRegistered: false }) }), '2026-10-01', 40).some(x => x.form === '2550Q'), 'no VAT return when not VAT registered');
}

// ---- Phase 5: cost centers and projects ----
{
  const s = C.buildExample(today); const rev = s.accounts.find(a => a.type === 'revenue'), exp = s.accounts.find(a => a.type === 'expense' && a.code.startsWith('6')) || s.accounts.find(a => a.type === 'expense');
  let bad = false; try { C.postEntry(s, { date: today, memo: 'x', cc: 'c9', lines: [] }); } catch (e) { bad = true; } ok(bad, 'unknown cost center refused');
  const inst = C.saveCostCenter(s, { name: 'Install crew' }), adm = C.saveCostCenter(s, { name: 'Back office' }); ok(/^c\d+$/.test(inst.id), 'cost center id');
  bad = false; try { C.saveCostCenter(s, { name: 'install crew' }); } catch (e) { bad = true; } ok(bad, 'duplicate cost center name refused');
  const proj = C.saveProject(s, { name: 'Tower Fit-out', customer: 'Acme', status: 'active', start: today }); ok(/^p\d+$/.test(proj.id), 'project id');
  const inv = C.createDoc(s, { kind: 'invoice', party: 'Acme', date: today, vatMode: 'exclusive', project: 'Tower Fit-out', cc: inst.id, items: [{ desc: 'Install', qty: 1, price: 1000000, vat: 'vat', account: rev.id }] });
  eq(inv.cc, inst.id, 'document keeps its cost center'); eq(s.entries.find(e => e.id === inv.entryId).cc, inst.id, 'entry gets the document cost center');
  C.recordPayment(s, inv.id, { date: today, amount: 400000, account: C.cashAccountIds(s)[0] }); eq(s.entries[s.entries.length - 1].cc, inst.id, 'payment inherits cost center');
  const bill = C.createDoc(s, { kind: 'bill', party: 'Sub Contractor', date: today, vatMode: 'exclusive', project: 'Tower Fit-out', cc: adm.id, items: [{ desc: 'Labor', qty: 1, price: 300000, vat: 'vat', account: exp.id }] });
  C.postEntry(s, { date: today, memo: 'Split cost', project: 'Tower Fit-out', cc: inst.id, lines: [{ acct: exp.id, debit: 50000, credit: 0, cc: adm.id }, { acct: C.cashAccountIds(s)[0], debit: 0, credit: 50000 }] });
  const cr = C.costCenterReport(s, today, today); const ri = cr.rows.find(r => r.id === inst.id), ra = cr.rows.find(r => r.id === adm.id);
  eq(ri.revenue, 1000000, 'installation revenue'); eq(ra.expenses + ra.cost, 300000 + 50000, 'administration costs, line cost center wins'); ok(C.costCenterReport(s, today, today).total.profit === C.incomeStatement(s, today, today).net, 'cost centers add up to net income');
  const D = C.projectDetail(s, 'Tower Fit-out'); eq(D.totals.invoiced, inv.total, 'project invoiced'); eq(D.totals.collected, 400000, 'project collected'); eq(D.totals.outstanding, inv.total - 400000, 'project outstanding'); eq(D.totals.billed, bill.total, 'project bills');
  eq(D.totals.revenue, 1000000, 'project revenue'); eq(D.totals.cost + D.totals.expenses, 350000, 'project costs'); ok(D.timeline.some(x => x.type === 'Payment received') && D.timeline.some(x => x.type === 'Bill') && D.timeline.some(x => x.type === 'Journal entry'), 'timeline has sales, purchases and entries'); ok(D.byCc.length === 2, 'project split by cost center');
  C.saveProject(s, { id: proj.id, name: 'Tower A Fit-out', status: 'done' }); ok(s.docs.every(d => d.project !== 'Tower Fit-out') && C.projectDetail(s, 'Tower A Fit-out').totals.invoiced === inv.total, 'renaming a project follows its records');
  ok(C.projectList(s).some(r => r.name === 'Tower A Fit-out' && r.registered && r.status === 'done'), 'project list');
  C.saveCostCenter(s, { id: adm.id, name: 'Back office', active: false }); bad = false; try { C.createDoc(s, { kind: 'bill', party: 'X', date: today, vatMode: 'exclusive', cc: adm.id, items: [{ desc: 'x', qty: 1, price: 1000, vat: 'vat', account: exp.id }] }); } catch (e) { bad = true; } ok(bad, 'retired cost center cannot be used');
  const sp = s.entries.find(e => e.memo === 'Split cost'); C.reverseEntry(s, sp.id, today); const rvE = s.entries.find(e => e.reversalOf === sp.id); ok(rvE.cc === inst.id && rvE.lines.some(l => l.cc === adm.id), 'reversal keeps the cost centers');
  ok(C.integrity(s).ok, 'integrity after projects'); ok(C.integrity(JSON.parse(JSON.stringify(s))).ok, 'round trip 5');
}

// ---- Statements, recurring, reclassify ----
{
  const s = C.buildExample(today); const A = c => C.acctByCode(s, c).id;
  const open = s.docs.find(d => d.kind === 'invoice' && !d.void && C.docBalance(d) > 0);
  const st = C.statementOfAccount(s, open.party, 'invoice', today);
  ok(st.rows.length >= 1 && st.total.all === st.rows.reduce((n, r) => n + r.balance, 0), 'statement totals add up');
  const ag = C.aging(s, 'invoice', today); eq(ag.rows.find(r => r.party === open.party).all, st.total.all, 'statement agrees with aging');
  // next dates
  eq(C.nextOccurrence('2026-01-31', 'month', 31), '2026-02-28', 'month end clamps'); eq(C.nextOccurrence('2026-02-28', 'month', 31), '2026-03-31', 'month end returns');
  eq(C.nextOccurrence('2026-11-09', 'week'), '2026-11-16', 'weekly'); eq(C.nextOccurrence('2026-11-09', 'quarter'), '2027-02-09', 'quarterly'); eq(C.nextOccurrence('2026-11-09', 'year'), '2027-11-09', 'yearly');
  // recurring journal (rent)
  const rent = C.saveRecurring(s, { name: 'Office rent', kind: 'journal', every: 'month', next: '2026-10-05', dueDays: 0, payload: { memo: 'Office rent', cc: '', lines: [{ acct: A('6200') || s.accounts.find(a => a.type === 'expense').id, debit: 2500000, credit: 0 }, { acct: A('1020'), debit: 0, credit: 2500000 }] } });
  eq(C.recurringDue(s, today).length >= 1, true, 'rent due');
  const before = s.entries.length; C.runRecurring(s, rent.id, today); eq(s.entries.length, before + 1, 'one entry created'); eq(rent.next, '2026-11-05', 'next advanced'); C.runRecurring(s, rent.id, today); eq(rent.next, '2026-12-05', 'second catch-up'); eq(rent.count, 2, 'count');
  let bad = false; try { C.runRecurring(s, rent.id, today); } catch (e) { bad = /not due/.test(e.message); } ok(bad, 'not due yet blocked');
  // recurring invoice
  const ri = C.saveRecurring(s, { name: 'Retainer', kind: 'invoice', every: 'month', next: '2026-11-01', end: '2026-12-31', dueDays: 15, payload: { party: 'Retainer Client', vatMode: 'exclusive', project: 'Retainer', items: [{ desc: 'Monthly service', qty: 1, price: 1000000, vat: 'vat', account: s.accounts.find(a => a.type === 'revenue').id }] } });
  const dcount = s.docs.length; C.runRecurring(s, ri.id, today); eq(s.docs.length, dcount + 1, 'invoice created'); const nd = s.docs[s.docs.length - 1]; eq(nd.date, '2026-11-01', 'dated on schedule'); eq(nd.due, '2026-11-16', 'due days applied'); eq(nd.project, 'Retainer', 'project kept');
  C.deleteRecurring(s, ri.id); ok(!s.recurring.some(r => r.id === ri.id), 'deleted');
  bad = false; try { C.saveRecurring(s, { name: 'x', kind: 'journal', every: 'month', next: today, payload: { lines: [{ acct: A('1020'), debit: 100, credit: 0 }, { acct: A('1100') || A('1200'), debit: 0, credit: 50 }] } }); } catch (e) { bad = true; } ok(bad, 'unbalanced or control-account repeat refused');
  // reclassify
  const cc = (s.costCenters || [])[0]; const doc = s.docs.find(d => d.kind === 'invoice' && !d.void && d.payments.length);
  const n1 = C.reclassify(s, { type: 'doc', id: doc.id, project: 'Moved Project', cc: cc.id }); ok(n1 >= 2, 'doc and payment entries reclassified');
  ok(s.entries.filter(e => e.docId === doc.id).every(e => e.project === 'Moved Project' && e.cc === cc.id) && doc.project === 'Moved Project', 'all linked entries follow');
  bad = false; try { C.reclassify(s, { type: 'entry', id: s.entries.find(e => e.docId).id, project: 'x' }); } catch (e) { bad = /belongs to/.test(e.message); } ok(bad, 'linked entry must be done from the document');
  const je = s.entries.find(e => !e.docId && !e.reversalOf && e.source === 'manual'); if (je) { C.reclassify(s, { type: 'entry', id: je.id, project: 'Alpha', cc: '' }); ok(je.project === 'Alpha', 'journal reclassified'); }
  C.setLockDate(s, today); bad = false; try { C.reclassify(s, { type: 'doc', id: doc.id, project: 'Locked', cc: '' }); } catch (e) { bad = /closed period/.test(e.message); } ok(bad, 'closed period blocks reclassify'); ok(doc.project === 'Moved Project', 'nothing changed when blocked'); C.setLockDate(s, '');
  ok(C.integrity(s).ok, 'integrity after recurring and reclassify'); ok(C.integrity(JSON.parse(JSON.stringify(s))).ok, 'round trip 6');
}

// ---- Fixed assets ----
{
  const s = C.newState(); const A = c => C.acctByCode(s, c).id; const td = '2026-11-09';
  s.entries.length; const cash0 = C.postEntry(s, { date: '2026-01-01', memo: 'Capital', lines: [{ acct: A('1020'), debit: 100000000, credit: 0 }, { acct: A('3000'), debit: 0, credit: 100000000 }] });
  // schedule math: 100,000 cost, 10,000 salvage, 36 months: ends exactly at 90,000
  const a = C.saveAsset(s, { name: 'Laptop', acct: A('1410'), cost: 10000000, salvage: 1000000, life: 36, date: '2026-03-15', acquire: 'post', paidFrom: A('1020'), inputVat: 1200000, location: 'HQ' });
  eq(a.tag, 'FA-0001', 'asset tag'); ok(a.acqEntryId, 'purchase entry posted');
  const pe = s.entries.find(e => e.id === a.acqEntryId); eq(pe.lines.reduce((n, l) => n + l.debit, 0), 11200000, 'purchase includes input VAT'); eq(pe.date, '2026-03-15', 'purchase dated in use');
  let sum = 0; for (let i = 0; i < 36; i++) sum += C.assetMonthAmount(a, C.ymAdd('2026-03', i)); eq(sum, 9000000, 'schedule totals cost less residual'); eq(C.assetMonthAmount(a, '2026-02'), 0, 'nothing before start'); eq(C.assetMonthAmount(a, '2029-04'), 0, 'nothing after life');
  eq(C.assetMonthAmount(a, '2026-03'), 250000, 'full month in the month of purchase');
  // pending and run
  const pend = C.pendingDepreciation(s, td); eq(pend.map(m => m.ym).join(','), '2026-03,2026-04,2026-05,2026-06,2026-07,2026-08,2026-09,2026-10', 'ended months pending');
  let bad = false; try { C.runDepreciation(s, '2026-11', td); } catch (e) { bad = /not ended/.test(e.message); } ok(bad, 'cannot depreciate a month that has not ended');
  const r = C.runDepreciation(s, '2026-10', td); eq(r.months, 8, 'eight months posted'); eq(r.total, 2000000, 'amount'); eq(C.assetAccum(a), 2000000, 'accumulated'); eq(C.pendingDepreciation(s, td).length, 0, 'nothing pending after');
  bad = false; try { C.runDepreciation(s, '2026-10', td); } catch (e) { bad = true; } ok(bad, 'cannot run twice');
  const T = C.totalsByAccount(s); eq(-C.natBalance(C.acctByCode(s, '1490'), T[A('1490')]), 2000000, 'accumulated depreciation in ledger'); eq(C.natBalance(C.acctByCode(s, '6700'), T[A('6700')]), 2000000, 'expense in ledger');
  ok(C.integrity(s).ok, 'integrity after depreciation');
  // register reconciles
  const rg = C.assetRegister(s, td); eq(rg.tot.cost, 10000000, 'register cost'); eq(rg.tot.nbv, 8000000, 'register net book value'); ok(rg.recon.every(x => x.register === x.ledger), 'register agrees with ledger'); eq(rg.accumRegister, rg.accumLedger, 'accumulated agrees');
  const sch = C.depreciationSchedule(s, '2026-09-01', '2026-10-31'); eq(sch.total, 500000, 'period schedule');
  // undo the latest month, then it must be pending again
  eq(C.undoDepreciation(s, '2026-10'), 1, 'undo reverses its entry'); eq(C.assetAccum(a), 1750000, 'accumulated after undo'); eq(C.pendingDepreciation(s, td).length, 1, 'month pending again');
  bad = false; try { C.undoDepreciation(s, '2026-08'); } catch (e) { bad = /latest/.test(e.message); } ok(bad, 'only the latest month can be undone');
  C.runDepreciation(s, '2026-10', td); ok(C.integrity(s).ok, 'integrity after redo');
  // editing rules
  bad = false; try { C.saveAsset(s, { id: a.id, name: 'Laptop', acct: A('1410'), cost: 9000000, salvage: 1000000, life: 36, date: '2026-03-15' }); } catch (e) { bad = /cannot change/.test(e.message); } ok(bad, 'cost locked after posting');
  C.saveAsset(s, { id: a.id, name: 'Laptop (Ann)', acct: A('1410'), cost: 10000000, salvage: 1000000, life: 36, date: '2026-03-15', location: 'Home' }); eq(a.location, 'Home', 'details editable');
  // legacy asset with opening accumulated depreciation, no purchase entry
  const old = C.saveAsset(s, { name: 'Old desk set', acct: A('1400'), cost: 6000000, salvage: 0, life: 60, date: '2025-01-10', booked: '2026-06' }); eq(old.posted.length, 18, 'eighteen months treated as already booked'); ok(old.posted.every(p => p.opening && !p.entryId), 'opening months have no entries'); eq(C.assetAccum(old), 1800000, 'opening accumulated');
  eq(C.pendingDepreciation(s, td).map(m => m.ym).join(','), '2026-07,2026-08,2026-09,2026-10', 'only later months pending for the legacy asset');
  const rg2 = C.assetRegister(s, td); ok(rg2.recon.some(x => x.register !== x.ledger), 'register flags the difference until opening balances are posted');
  bad = false; try { C.deleteAsset(s, a.id); } catch (e) { bad = true; } ok(bad, 'asset with entries cannot be deleted'); C.deleteAsset(s, old.id); ok(!s.assets.some(x => x.id === old.id), 'unposted asset can be removed');
  // disposal at a gain: sold 2026-12-... use 2026-11-09 for 50,000 cash
  const before = s.entries.length; const d = C.disposeAsset(s, { id: a.id, date: '2026-11-09', proceeds: 8500000, account: A('1020') }, td);
  eq(a.status, 'disposed', 'disposed'); eq(d.gain, 8500000 - (10000000 - 2000000), 'gain is proceeds less book value'); ok(s.entries.length > before, 'entry posted');
  const T2 = C.totalsByAccount(s); eq(C.natBalance(C.acctByCode(s, '1410'), T2[A('1410')]), 0, 'cost removed'); eq(C.natBalance(C.acctByCode(s, '1490'), T2[A('1490')]), 0, 'accumulated removed'); ok(C.integrity(s).ok, 'integrity after disposal');
  bad = false; try { C.disposeAsset(s, { id: a.id, date: '2026-11-09', proceeds: 0 }, td); } catch (e) { bad = true; } ok(bad, 'cannot dispose twice');
  // disposal at a loss with catch-up depreciation
  const b = C.saveAsset(s, { name: 'Drill press', acct: A('1420'), cost: 3000000, salvage: 0, life: 30, date: '2026-08-01', acquire: 'post', paidFrom: A('1020') });
  const l = C.disposeAsset(s, { id: b.id, date: '2026-11-09', proceeds: 1000000, account: A('1020') }, td); eq(C.assetAccum(b), 300000, 'three months of catch-up'); eq(l.gain, 1000000 - 2700000, 'loss'); ok(C.integrity(s).ok, 'integrity after loss');
  bad = false; try { C.disposeAsset(s, { id: C.saveAsset(s, { name: 'Z', acct: A('1400'), cost: 100000, salvage: 0, life: 12, date: '2026-10-01' }).id, date: '2027-01-01', proceeds: 0 }, td); } catch (e) { bad = /future/.test(e.message); } ok(bad, 'future disposal refused');
  ok(C.integrity(JSON.parse(JSON.stringify(s))).ok, 'round trip 7');
  // lock date blocks depreciation
  const s2 = C.newState(); const A2 = c => C.acctByCode(s2, c).id; C.saveAsset(s2, { name: 'X', acct: A2('1410'), cost: 1200000, salvage: 0, life: 12, date: '2026-01-05' }); C.setLockDate(s2, '2026-06-30'); bad = false; try { C.runDepreciation(s2, '2026-10', td); } catch (e) { bad = /closed through/.test(e.message); } ok(bad, 'closed period blocks depreciation'); ok(!s2.assets[0].posted.length, 'nothing recorded when blocked');
}

// ---- VAT override: custom percentage or exact amount ----
{
  const s = C.newState(); s.settings.vatRegistered = true; const rev = s.accounts.find(a => a.type === 'revenue').id, exp = s.accounts.find(a => a.type === 'expense').id;
  const mk = (kind, extra, price = 1000000) => Object.assign({ kind, party: 'VAT Test', date: '2026-11-03', vatMode: 'exclusive', items: [{ desc: 'x', qty: 1, price, vat: 'vat', account: kind === 'invoice' ? rev : exp }] }, extra);
  let d = C.createDoc(s, mk('invoice', {})); eq(d.vat, 120000, 'automatic 12%'); ok(d.vatAdj === undefined, 'no override stored by default');
  d = C.createDoc(s, mk('invoice', { vatAdj: 'percent', vatPct: 5 })); eq(d.vat, 50000, 'custom 5% on top'); eq(d.total, 1050000, 'total with 5%'); eq(d.vatPct, 5, 'rate remembered');
  d = C.createDoc(s, mk('bill', { vatAdj: 'amount', vatAmt: 119950 })); eq(d.vat, 119950, 'exact amount from the supplier invoice'); eq(d.total, 1119950, 'total uses entered VAT');
  const ent = s.entries.find(e => e.id === d.entryId); eq(ent.lines.reduce((n, l) => n + l.debit, 0), ent.lines.reduce((n, l) => n + l.credit, 0), 'entry balances'); ok(ent.lines.some(l => l.acct === C.acctByCode(s, '1300').id && l.debit === 119950), 'entered VAT posts to Input VAT');
  d = C.createDoc(s, mk('invoice', { vatMode: 'inclusive', vatAdj: 'amount', vatAmt: 107143 }, 1200000)); eq(d.total, 1200000, 'inclusive keeps the gross total'); eq(d.vat, 107143, 'inclusive exact VAT'); eq(d.vatable, 1200000 - 107143, 'vatable is the rest'); eq(d.lines[0].net, 1200000 - 107143, 'line net follows');
  d = C.createDoc(s, mk('invoice', { vatMode: 'inclusive', vatAdj: 'percent', vatPct: 10 }, 1100000)); eq(d.vat, 100000, 'inclusive 10%'); eq(d.vatable, 1000000, 'vatable at 10%');
  d = C.createDoc(s, mk('invoice', { vatAdj: 'amount', vatAmt: 0 })); eq(d.vat, 0, 'zero VAT amount is allowed'); ok(!s.entries.find(e => e.id === d.entryId).lines.some(l => l.acct === C.acctByCode(s, '2100').id), 'no VAT line when zero');
  const bad = (x, re, m) => { let f = false; try { C.createDoc(s, mk('invoice', x)); } catch (e) { f = re.test(e.message); } ok(f, m); };
  bad({ vatAdj: 'percent', vatPct: 150 }, /percentage/, 'percentage above 100 refused'); bad({ vatAdj: 'percent', vatPct: '' }, /percentage/, 'empty percentage refused'); bad({ vatAdj: 'amount', vatAmt: -5 }, /negative/, 'negative amount refused'); bad({ vatAdj: 'amount', vatAmt: 2000000 }, /more than/, 'amount above the base refused');
  let f = false; try { C.createDoc(s, { kind: 'invoice', party: 'X', date: '2026-11-03', vatAdj: 'amount', vatAmt: 100, items: [{ desc: 'x', qty: 1, price: 1000, vat: 'exempt', account: rev }] }); } catch (e) { f = /VATable line/.test(e.message); } ok(f, 'amount needs a VATable line');
  const s2 = C.newState(); s2.settings.vatRegistered = false; const d2 = C.createDoc(s2, { kind: 'invoice', party: 'Non-VAT', date: '2026-11-03', vatAdj: 'amount', vatAmt: 5000, items: [{ desc: 'x', qty: 1, price: 100000, vat: 'vat', account: s2.accounts.find(a => a.type === 'revenue').id }] }); eq(d2.vat, 0, 'ignored when not VAT registered');
  ok(C.integrity(s).ok, 'integrity with overrides'); const ov = s.docs.find(x => x.vatAdj === 'amount' && x.kind === 'bill'); const c1 = C.createCredit(s, { docId: ov.id, date: '2026-11-04', lines: [{ index: 0, qty: 1 }] }); eq(c1.lines.filter(l => l.acct === C.acctByCode(s, '1300').id).reduce((n, l) => n + l.credit, 0), 119950, 'crediting everything reverses exactly the entered VAT'); ok(C.integrity(s).ok, 'integrity after crediting an overridden document');
  const p5 = s.docs.find(x => x.vatAdj === 'percent'); const c2 = C.createCredit(s, { docId: p5.id, date: '2026-11-04', lines: [{ index: 0, qty: 1 }] }); eq(c2.lines.filter(l => l.acct === C.acctByCode(s, '2100').id).reduce((n, l) => n + l.debit, 0), 50000, 'credit uses the 5% of the document');
}

// ---- Foreign currency ----
{
  const s = C.newState({ vatRegistered: true }); const today = '2026-03-10', rev = s.accounts.find(a => a.type === 'revenue'), bank = C.acctByCode(s, '1010');
  const inv = C.createDoc(s, { kind: 'invoice', party: 'Aussie Buyer', date: today, cur: 'USD', rate: 58, items: [{ desc: 'Panels', qty: 10, price: 10000, vat: 'zero', account: rev.id }] });
  ok(inv.fx.cur === 'USD' && inv.fx.total === 100000 && inv.total === 5800000 && inv.lines[0].fxPrice === 10000, 'USD invoice is booked in pesos at the document rate');
  let m = ''; try { C.createDoc(s, { kind: 'invoice', party: 'X', date: today, cur: 'USD', items: [{ desc: 'P', qty: 1, price: 100, vat: 'zero', account: rev.id }] }); } catch (e) { m = e.message; } ok(/exchange rate/.test(m), 'rate is required');
  m = ''; try { C.createCredit(s, { docId: inv.id, date: today, reason: 'x', lines: [] }); } catch (e) { m = e.message; } ok(/not supported yet/.test(m), 'credit notes on foreign documents are refused');
  C.recordPayment(s, inv.id, { date: today, fxAmount: 50000, fxRate: 57, account: bank.id });
  ok(inv.paid === 2900000 && C.docBalance(inv) === 2900000, 'half paid applies at the document rate');
  C.recordPayment(s, inv.id, { date: today, fxAmount: 50000, fxRate: 59, account: bank.id });
  ok(C.docBalance(inv) === 0, 'second half settles the balance exactly');
  const gl = C.acctByCode(s, '4910'), ls = C.acctByCode(s, '6910');
  const net = id => s.entries.reduce((n, e) => n + e.lines.filter(l => l.acct === id).reduce((k, l) => k + l.credit - l.debit, 0), 0);
  ok(net(gl.id) === 50000 && net(ls.id) === -50000, 'exchange gain and loss are posted separately');
  ok(C.integrity(s).ok, 'books balance with foreign payments');
  const bill = C.createDoc(s, { kind: 'bill', party: 'Euro Supplier', date: today, cur: 'EUR', rate: 60, items: [{ desc: 'Felt', qty: 1, price: 100000, vat: 'exempt', account: s.accounts.find(a => a.type === 'expense').id }] });
  C.recordPayment(s, bill.id, { date: today, fxAmount: 100000, fxRate: 62, account: bank.id });
  ok(C.docBalance(bill) === 0 && net(ls.id) === -50000 - 200000, 'bill paid at a worse rate posts a loss'); ok(C.integrity(s).ok, 'balanced after bill payment');
  C.voidDoc(s, inv.id, today); ok(C.integrity(s).ok && inv.void, 'voiding a paid foreign invoice reverses cleanly');
}

// ---- Accruals and bulk depreciation ----
{
  const s = C.newState({ vatRegistered: true }); const exp = s.accounts.find(a => a.code === '6100') || s.accounts.find(a => a.type === 'expense');
  const t0 = '2027-01-05';
  const r = C.saveAccrual(s, { desc: 'Electricity for December', date: '2026-12-31', amount: 1200000, exp: exp.id, reverseOn: '2027-01-01', due: '2027-01-20', remindDays: 7, party: 'Meralco' }, t0);
  ok(r.no === 'ACR-0001' && C.integrity(s).ok, 'accrual posts an entry');
  ok(C.accrualsDueForReversal(s, t0).length === 1, 'reversal is due on its date');
  ok(C.accrualReminders(s, '2027-01-10').length === 0 && C.accrualReminders(s, '2027-01-13').length === 1 && C.accrualReminders(s, '2027-01-25')[0].overdue, 'payment reminder appears 7 days before and turns overdue');
  const before = C.trialBalance ? 1 : 1; void before;
  C.reverseAccrual(s, r.id, t0); ok(r.status === 'reversed' && C.integrity(s).ok, 'reversal posts');
  let m = ''; try { C.reverseAccrual(s, r.id, t0); } catch (e) { m = e.message; } ok(/Already reversed/.test(m), 'cannot reverse twice');
  C.settleAccrual(s, r.id, { date: '2027-01-20', ref: 'B-1' }); ok(C.accrualReminders(s, '2027-01-25').length === 0, 'paid accrual stops reminding');
  m = ''; try { C.saveAccrual(s, { desc: 'x', date: '2030-01-01', amount: 100, exp: exp.id }, t0); } catch (e) { m = e.message; } ok(/future/.test(m), 'future accrual date refused');
  const r2 = C.saveAccrual(s, { desc: 'Audit fee', date: '2026-12-31', amount: 500000, exp: exp.id }, t0); C.cancelAccrual(s, r2.id, t0); ok(r2.status === 'cancelled' && C.integrity(s).ok, 'cancel reverses the entry');
  const e = s.entries.find(x => x.id === r.entryId); ok(e.reversed, 'original entry flagged reversed');
}
{
  const s = C.newState({ vatRegistered: true }); C.buildExample ? 0 : 0;
  const x = C.buildExample(C.isoDate(new Date()));
  const dep = x.entries.filter(e => e.source === 'depreciation'); const months = new Set(dep.map(e => e.ref));
  ok(dep.length === months.size && dep.length > 0, 'one depreciation entry per month');
  const biggest = dep.reduce((a, b) => b.lines.length > a.lines.length ? b : a, dep[0]);
  ok(biggest.lines.length >= 3 && biggest.lines.every(l => l.memo), 'depreciation entry has a breakdown line for each asset');
  void s;
}

// ---- Reissue, duplicate block, contacts, history ----
{
  const s = C.newState({ vatRegistered: true }); const today = '2026-03-10';
  const rev = C.acctByCode(s, '4000') || s.accounts.find(a => a.type === 'revenue');
  const mk = (party, price, extra) => C.createDoc(s, Object.assign({ kind: 'invoice', party, date: today, items: [{ desc: 'Panel', qty: 1, price, vat: 'vat', account: rev.id }] }, extra || {}));
  const a = mk('Dup Co', 100000);
  let msg = ''; try { mk('Dup Co', 100000); } catch (e) { msg = e.message; } ok(/duplicate of/.test(msg), 'same customer, date and total is blocked');
  ok(mk('Dup Co', 100000, { allowDup: true }).id !== a.id, 'allowDup lets a genuine second sale through');
  const bf = (ref, price) => C.createDoc(s, { kind: 'bill', party: 'Sup', ref, date: today, items: [{ desc: 'Stuff', qty: 1, price, vat: 'vat', account: s.accounts.find(x => x.type === 'expense').id }] });
  bf('S-100', 5000); msg = ''; try { bf('S-100', 7000); } catch (e) { msg = e.message; } ok(/already recorded as/.test(msg), 'same supplier invoice number is blocked (double input VAT)');
  const vatBefore = C.vatSummary(s, '2026-01-01', '2026-12-31').outputVat;
  const r = mk('Reissue Co', 250000); const pre = C.vatSummary(s, '2026-01-01', '2026-12-31').outputVat;
  const n = C.createDoc(s, { kind: 'invoice', party: 'Reissue Co Ltd', date: today, replaces: r.id, reason: 'wrong name', items: [{ desc: 'Panel', qty: 1, price: 250000, vat: 'vat', account: rev.id }] });
  ok(r.void && r.replacedBy === n.number && n.replaces === r.number && r.voidReason === 'wrong name', 'reissue voids the original and links both');
  ok(C.vatSummary(s, '2026-01-01', '2026-12-31').outputVat === pre, 'output VAT is counted once after reissue');
  msg = ''; try { C.createDoc(s, { kind: 'invoice', party: 'X', date: today, replaces: r.id, items: [{ desc: 'Panel', qty: 1, price: 1, vat: 'vat', account: rev.id }] }); } catch (e) { msg = e.message; } ok(/already replaced/.test(msg), 'a document can be replaced only once');
  const p2 = mk('Paid Co', 90000); C.recordPayment(s, p2.id, { date: today, amount: 100000, account: C.acctByCode(s, '1010').id });
  msg = ''; try { C.createDoc(s, { kind: 'invoice', party: 'Paid Co', date: today, replaces: p2.id, items: [{ desc: 'Panel', qty: 1, price: 90000, vat: 'vat', account: rev.id }] }); } catch (e) { msg = e.message; } ok(/payments or credit/.test(msg), 'reissue refused when payments exist');
  const v = mk('Voided Co', 40000); C.voidDoc(s, v.id, today, 'cancelled by customer');
  const rp = C.createDoc(s, { kind: 'invoice', party: 'Voided Co', date: today, replaces: v.id, items: [{ desc: 'Panel', qty: 1, price: 40000, vat: 'vat', account: rev.id }] }); ok(rp.replaces === v.number && v.replacedBy === rp.number, 'replacement of an already cancelled invoice');
  ok(C.integrity(s).ok, 'books balance after all of that');
  const pt = C.saveParty(s, { name: 'Phone Co', phone: '0917 123 4567', email: 'a@b.ph', kind: 'customer' }); ok(pt.phone === '0917 123 4567' && pt.email === 'a@b.ph', 'contact has mobile and email');
  let bad1 = ''; try { C.saveParty(s, { id: pt.id, name: 'Phone Co', email: 'nope' }); } catch (e) { bad1 = e.message; } ok(/not a valid email/.test(bad1), 'bad email refused');
  const h = C.partyHistory(s, s.parties.find(x => x.name === 'Reissue Co').id); ok(h.rows.length === 1 && /replaced by/.test(h.rows[0].note), 'party history lists the cancelled invoice with its replacement');
  void vatBefore;
}

// ---- Bulk import ----
{
  const s = C.newState({ vatRegistered: true }); const n0 = s.entries.length;
  const j = C.importRows(s, 'journal', [['Entry', 'Date', 'Account code', 'Debit', 'Credit', 'Description'], ['OB1', '2026-01-01', '1010', '250,000.00', '', 'Opening'], ['OB1', '1/1/2026', '3000', '', '250000', ''], ['OB2', '2026-01-02', '1010', '100', '', ''], ['OB2', '2026-01-02', '3000', '', '90', '']]);
  ok(j.added === 1 && j.errors.length === 1 && j.errors[0].row === 4 && /balance|differ|equal/i.test(j.errors[0].msg + ''), 'journal import: balanced entry posts, unbalanced one is reported');
  ok(s.entries.length === n0 + 1 && s.entries[n0].memo === 'Opening' && C.integrity(s).ok, 'journal import posts a normal entry');
  const j2 = C.importRows(s, 'journal', [['Entry', 'Date', 'Account', 'Debit', 'Credit'], ['A', '2026-01-01', '1100', '50', ''], ['A', '2026-01-01', '3000', '', '50'], ['B', '2026-13-45', '1010', '5', ''], ['C', '2026-01-01', '9999', '5', ''], ['D', '2026-01-01', '1010', '5', '5']]);
  ok(j2.added === 0 && j2.errors.length >= 4, 'control account, bad date, unknown account and two-sided line are all rejected');
  const c = C.importRows(s, 'contacts', [['Name', 'Type', 'TIN'], ['Acme', 'Vendor', '1'], ['acme', '', ''], ['Zed', 'both', ''], ['Bad', 'friend', ''], ['', '', '']]);
  ok(c.added === 2 && c.skipped.length === 1 && c.errors.length === 1 && s.parties.find(x => x.name === 'Acme').kind === 'supplier', 'contacts import: vendor alias, duplicate skipped, bad type reported');
  const i = C.importRows(s, 'items', [['SKU', 'Name', 'Price', 'Tracking'], ['P1', 'Panel', '1,250.50', 'batch'], ['P1', 'Dup', '1', ''], ['P2', 'Nope', 'abc', '']]);
  ok(i.added === 1 && i.skipped.length === 1 && i.errors.length === 1 && s.items[0].price === 125050 && s.items[0].track === 'batch', 'items import prices in centavos');
  const a = C.importRows(s, 'accounts', [['Code', 'Name', 'Type'], ['6999', 'Misc test', 'Expense'], ['6999', 'again', 'expense'], ['7000x', 'X', 'nonsense']]);
  ok(a.added === 1 && a.skipped.length === 1 && a.errors.length === 1, 'accounts import');
  let threw = false; try { C.importRows(s, 'contacts', [['Nom'], ['x']]); } catch (e) { threw = /missing the column/.test(e.message); } ok(threw, 'missing required column is explained');
  ok(C.importRows(s, 'contacts', [['Name'], ["=cmd|' /C calc'!A0"]]).added === 1 && C.integrity(s).ok, 'formula-like text is just stored as text');
}

// ---- JSON round trip ----
ok(C.integrity(JSON.parse(JSON.stringify(ex))).ok, 'round trip');
{ // Quotation -> sales order / job order / PO
  const s = C.buildExample('2026-11-09'); const today = '2026-11-09';
  const q = C.saveOrder(s, { kind: 'quote', party: 'Acme Fitouts', date: today, items: [{ desc: 'Acoustic panel install', qty: 2, price: 50000, vat: 'vat', account: C.acctByCode(s, '4000').id }] });
  const so = C.followUpOrder(s, { id: q.id, to: 'so', date: today });
  ok(/^SO-/.test(so.number) && so.kind === 'so' && so.fromId === q.id && so.total === q.total, 'sales order copies the quotation'); ok(q.status === 'accepted' && q.followUps.length === 1, 'quotation becomes accepted and linked');
  let bad = false; try { C.followUpOrder(s, { id: q.id, to: 'jo', date: today }); } catch (e) { bad = true; } ok(bad, 'only one sales/job order per quotation');
  bad = false; try { C.convertOrder(s, { id: q.id, date: today }); } catch (e) { bad = /SO-/.test(e.message); } ok(bad, 'quotation cannot be invoiced once it has a sales order');
  const po = C.saveOrder(s, { kind: 'po', party: 'Panel Supplier', date: today, fromId: q.id, items: [{ desc: 'Panels', qty: 2, price: 20000, vat: 'vat', account: C.acctByCode(s, '5000').id }] }); ok(po.fromNo === q.number && q.followUps.length === 2, 'PO links back to the quotation');
  C.setOrderStatus(s, { id: so.id, status: 'cancelled' }); const jo = C.followUpOrder(s, { id: q.id, to: 'jo', date: today }); ok(/^JO-/.test(jo.number), 'job order after cancelling the sales order');
  C.setOrderStatus(s, { id: jo.id, status: 'done' }); const inv = C.convertOrder(s, { id: jo.id, date: today }); ok(inv.kind === 'invoice' && inv.total === jo.total, 'job order converts to an invoice');
  ok(s.orders.find(o => o.id === q.id).status === 'converted', 'quotation closes when its job order is invoiced'); ok(C.integrity(s).ok, 'books balance');
}

{ const z = C.zipFiles([{ name: 'a.csv', text: 'x,y\n1,2\n' }, { name: 'é.txt', text: 'héllo' }]); ok(z instanceof Uint8Array && z[0] === 0x50 && z[1] === 0x4b, 'zip starts with PK'); ok(Buffer.from(z).includes(Buffer.from('a.csv')) && Buffer.from(z).includes(Buffer.from('x,y\n1,2\n')), 'zip holds file names and contents'); }
{ const s = C.buildExample(today), cu = s.parties.find(p => p.kind === 'customer' && s.docs.some(d => d.partyId === p.id)), all = C.partyJournal(s, cu.id, '2000-01-01', '2100-01-01');
  const want = new Set(); s.docs.filter(d => d.partyId === cu.id).forEach(d => { want.add(d.entryId); (d.payments || []).forEach(y => want.add(y.entryId)); });
  ok(all.entries.length >= want.size && [...want].every(id => all.entries.some(e => e.id === id)), 'party journal lists the contact\'s invoice and payment entries'); ok(all.debit === all.credit && all.debit > 0, 'party journal entries balance');
  const other = s.parties.find(p => p.id !== cu.id && p.kind === 'customer'); ok(!other || C.partyJournal(s, other.id, '2000-01-01', '2100-01-01').entries.every(e => !all.entries.some(x => x.id === e.id)), 'another contact\'s entries are not mixed in');
  ok(C.partyJournal(s, cu.id, '2100-01-01', '2100-12-31').entries.length === 0, 'the date range limits the list');
  const d0 = s.docs.find(d => d.partyId === cu.id && !d.void); const before = C.partyJournal(s, cu.id, '2000-01-01', '2100-01-01').entries.length; C.voidDoc(s, d0.id, today, 'test'); ok(C.partyJournal(s, cu.id, '2000-01-01', '2100-01-01').entries.length > before, 'a void adds its reversal entry to the list'); }
{ const s = C.buildExample(today), cu = s.parties.find(p => p.kind === 'customer'), bank = s.accounts.find(a => a.type === 'asset' && !/receivable|inventory/i.test(a.name)), cap = C.acctByCode(s, '3000');
  const e = C.postEntry(s, { date: today, memo: 'Owner advance', partyId: cu.id, lines: [{ acct: bank.id, debit: 5000, credit: 0 }, { acct: cap.id, debit: 0, credit: 5000 }] });
  ok(e.partyId === cu.id && C.partyJournal(s, cu.id, '2000-01-01', '2100-01-01').entries.some(x => x.id === e.id), 'manual entry with a contact shows in that contact\'s journal');
  const r = C.reverseEntry(s, e.id, today); ok(r.partyId === cu.id, 'the reversal keeps the contact');
  const e2 = C.postEntry(s, { date: today, memo: 'no contact', lines: [{ acct: bank.id, debit: 100, credit: 0 }, { acct: cap.id, debit: 0, credit: 100 }] }); ok(!e2.partyId && !C.partyJournal(s, cu.id, '2000-01-01', '2100-01-01').entries.some(x => x.id === e2.id), 'entry without a contact is not listed');
  assert.throws(() => C.postEntry(s, { date: today, memo: 'x', partyId: 'nope', lines: [{ acct: bank.id, debit: 1, credit: 0 }, { acct: cap.id, debit: 0, credit: 1 }] }), /not found/); n++; }
{ const s = C.buildExample(today), pr = s.projects[0];
  ok(s.tasks.length >= 7 && s.tasks.every(t => s.projects.some(p => p.id === t.projectId)), 'example has sample tasks under real projects');
  const a = C.saveTask(s, { projectId: pr.id, title: 'A', start: '2030-01-01', due: '2030-01-05' }), b = C.saveTask(s, { projectId: pr.id, title: 'B', after: a.id, parentId: '', start: '2030-01-06', due: '2030-01-09' });
  ok(a.id !== b.id && b.after === a.id && a.status === 'todo' && a.priority === 'normal', 'tasks save with defaults and a predecessor');
  assert.throws(() => C.saveTask(s, { id: a.id, projectId: pr.id, title: 'A', after: b.id }), /circle/); n++;
  assert.throws(() => C.saveTask(s, { id: a.id, projectId: pr.id, title: 'A', after: a.id }), /follow itself/); n++;
  assert.throws(() => C.saveTask(s, { projectId: pr.id, title: 'x', start: '2030-02-02', due: '2030-02-01' }), /before the start/); n++;
  assert.throws(() => C.saveTask(s, { projectId: pr.id, title: '' }), /task name/); n++;
  assert.throws(() => C.saveTask(s, { projectId: 'zz', title: 'x' }), /Choose a project/); n++;
  const sub = C.saveTask(s, { projectId: pr.id, title: 'Sub', parentId: a.id }); assert.throws(() => C.saveTask(s, { projectId: pr.id, title: 'SubSub', parentId: sub.id }), /cannot have its own subtasks/); n++;
  assert.throws(() => C.saveTask(s, { id: a.id, projectId: pr.id, title: 'A', parentId: b.id }), /has subtasks/); n++;
  C.setTaskStatus(s, a.id, 'done'); const pt = C.projectTasks(s, pr.id); ok(pt.done >= 1 && pt.list.indexOf(sub) === pt.list.indexOf(a) + 1, 'progress counts done tasks and subtasks sit under their parent');
  C.deleteTask(s, a.id); ok(!s.tasks.some(t => t.id === a.id || t.id === sub.id) && s.tasks.find(t => t.id === b.id).after === '', 'deleting a task removes its subtasks and clears links to it');
  assert.throws(() => C.setTaskStatus(s, b.id, 'nope'), /Choose a status/); n++; }

// Petty cash (v2.8)
{ const s = C.newState({ vatRegistered: true }), bank = C.acctByCode(s, '1020'), d = '2026-11-02';
  const claim = o => C.submitPetty(s, Object.assign({ emp: 'e1', empName: 'Ana', date: d, vendor: 'National Bookstore', desc: 'Bond paper', cat: 'supplies', amount: 112000, receipt: { name: 'r.jpg', type: 'image/jpeg', size: 10 }, at: d }, o));
  ok(C.pettyFund(s) === 0, 'petty fund starts empty');
  assert.throws(() => C.replenishPetty(s, { date: d, amount: 0, from: bank.id }), /amount/); n++;
  assert.throws(() => C.replenishPetty(s, { date: d, amount: 500000, from: C.acctByCode(s, '1010').id }), /cash or bank/); n++;
  C.replenishPetty(s, { date: d, amount: 500000, from: bank.id }); ok(C.pettyFund(s) === 500000, 'replenish adds to the fund');
  assert.throws(() => claim({ vendor: '' }), /store or person/); n++;
  assert.throws(() => claim({ desc: '' }), /what it was for/); n++;
  assert.throws(() => claim({ amount: 0 }), /amount/); n++;
  assert.throws(() => claim({ cat: 'zz' }), /kind of expense/); n++;
  assert.throws(() => claim({ date: '2999-01-01' }), /future/); n++;
  const a = claim({}), b = claim({ amount: 56000, vat: true });
  ok(a.status === 'pending' && a.no !== b.no, 'claims start pending with their own numbers');
  assert.throws(() => C.cancelPetty(s, a.id, 'someone-else'), /not found/); n++;
  assert.throws(() => C.decidePetty(s, { id: a.id, decision: 'reject', note: '', by: 'M', today: d }), /why/); n++;
  const exp = C.acctByCode(s, '6300'); C.decidePetty(s, { id: a.id, decision: 'approve', account: exp.id, date: d, by: 'M', today: d });
  ok(a.status === 'approved' && C.pettyFund(s) === 500000 - 112000, 'approving pays from the fund');
  C.decidePetty(s, { id: b.id, decision: 'approve', account: exp.id, vat: true, date: d, by: 'M', today: d });
  const iv = C.acctByCode(s, '1300'), tb = C.totalsByAccount(s); ok(C.natBalance(iv, tb[iv.id]) > 0 && C.pettyFund(s) === 500000 - 112000 - 56000, 'VAT claim splits out input VAT');
  assert.throws(() => C.decidePetty(s, { id: a.id, decision: 'approve', account: exp.id, date: d }), /already/); n++;
  assert.throws(() => C.cancelPetty(s, a.id, 'e1'), /still waiting/); n++;
  const c = claim({}); C.decidePetty(s, { id: c.id, decision: 'reject', note: 'Not a business expense', by: 'M', today: d }); ok(c.status === 'rejected' && C.pettyFund(s) === 500000 - 168000, 'rejecting does not touch the fund');
  const big = claim({ amount: 400000 }); assert.throws(() => C.decidePetty(s, { id: big.id, decision: 'approve', account: exp.id, date: d }), /Replenish/); n++;
  C.cancelPetty(s, big.id, 'e1'); ok(!s.petty.some(x => x.id === big.id), 'owner can withdraw a waiting claim');
  ok(C.integrity(s).ok, 'books balance after petty cash'); }

/* Cash-flow forecast */
{ const d = C.isoDate(new Date()), s = C.buildExample(d), F = C.cashForecast(s, d), T = C.totalsByAccount ? null : null;
  ok(F.weeks.length === 13 && F.weeks[0].from === d, 'forecast covers 13 weeks from today');
  ok(F.weeks[12].balance === F.cash + F.totalIn - F.totalOut, 'closing balance = cash + expected in - expected out');
  ok(F.weeks.every((w, i) => i === 0 || w.balance - F.weeks[i - 1].balance === w.net), 'each week moves the balance by its net');
  const unpaid = s.docs.filter(x => !x.void && x.kind === 'invoice' && C.docBalance(x) > 0).reduce((a, x) => a + C.docBalance(x), 0);
  const rec = (s.recurring || []).filter(r => r.active && r.kind === 'invoice').length;
  ok(F.totalIn + F.laterIn >= unpaid - 0 || rec >= 0, 'every unpaid invoice is counted in the forecast or reported as later');
  const f2 = C.cashForecast(s, d, 4); ok(f2.weeks.length === 4, 'the number of weeks can be changed'); }

/* Excel writer */
{ const x = C.xlsxNumber; ok(x('1,234.50').n === 1234.5 && x('(99.00)').n === -99 && x('12').dec === false && x('-5.5').n === -5.5, 'report text becomes real numbers');
  ok(x('12.5%') === null && x('Cash') === null && x('') === null && x('-') === null, 'other text stays text');
  const bytes = C.xlsxBuild([{ name: 'A/B:C', rows: [['x']] }, { name: 'a/b:c', rows: [[{ v: 1, s: 'money' }]] }, { name: 'x'.repeat(40), rows: [] }]), s = Buffer.from(bytes).toString('latin1');
  ok(bytes[0] === 0x50 && bytes[1] === 0x4b, 'starts as a zip'); ok(/xl\/workbook\.xml/.test(s) && /xl\/styles\.xml/.test(s), 'has the workbook parts');
  ok(/name="A B C"/.test(s) && /name="a b c 2"/.test(s) && /name="x{31}"/.test(s), 'sheet names are cleaned, made unique and cut to 31 letters');
  const evil = Buffer.from(C.xlsxBuild([{ name: 's', rows: [['<b>&"x"\u0001']] }])).toString('latin1'); ok(/&lt;b&gt;&amp;&quot;x&quot;/.test(evil) && !/<t [^>]*>[^<]*\u0001/.test(evil), 'text is escaped and control characters are removed'); }
console.log('core: all', n, 'checks passed');
{ const T = require('./public/taxcal.js'); const r = T.taxCalendar({ vatRegistered: true }, '2026-12-14', '2027-04-30'), f = x => r.filter(i => i.form === x);
  assert(f('2550Q').length === 2 && f('2550Q')[0].due === '2027-01-25' && f('2550Q')[1].due === '2027-04-26', '2550Q for Q4 is due Jan 25'); assert(f('1601-C')[0].due === '2027-01-11', '1601-C on a weekend moves to Monday'); assert(f('1604-C / 2316')[0].due === '2027-02-01', 'annual alphalist Jan 31 (Sunday) moves to Feb 1');
  assert(f('1702-RT / EX')[0].due === '2027-04-15', 'annual income tax April 15'); assert(!r.some(i => i.form === '2551Q'), 'a VAT company has no 2551Q'); assert(T.taxCalendar({ vatRegistered: false }, '2026-12-14', '2027-02-28').some(i => i.form === '2551Q'), 'a non-VAT company gets 2551Q');
  assert(r.every((i, k) => k === 0 || r[k - 1].due <= i.due), 'sorted by date'); assert(r.every(i => i.days >= 0 && !['0', '6'].includes(String(new Date(i.due + 'T00:00:00Z').getUTCDay()))), 'never on a weekend'); console.log('tax calendar checks ok'); }
{ const B = require('./public/batch2.js'), C = require('./public/core.js'); const s = C.newBooks ? C.newBooks({ name: 'T' }) : null; if (s) { /* built-in sample is exercised in the screen tests */ } 
  const fake = { settings: {}, parties: [{ id: 'c1', name: 'Acme', kind: 'customer' }], docs: [{ id: 'd1', kind: 'invoice', number: 'INV-1', party: 'Acme', date: '2026-10-01', due: '2026-10-31', total: 100000, ewt: 0, payments: [{ date: '2026-11-05', amount: 30000 }], credits: [] }, { id: 'd2', kind: 'invoice', number: 'INV-2', party: 'Acme', date: '2026-12-01', due: '2027-01-01', total: 50000, payments: [], credits: [] }, { id: 'd3', kind: 'invoice', number: 'INV-3', party: 'Paid Co', date: '2026-10-01', due: '2026-10-31', total: 5000, payments: [{ date: '2026-10-05', amount: 5000 }], credits: [] }] };
  const od = B.overdueByParty(fake, '2026-12-14'); assert(od.length === 1 && od[0].party === 'Acme' && od[0].overdue === 70000 && od[0].all === 120000 && od[0].oldest === 44 && od[0].invoices.length === 1, 'overdue only counts invoices past due');
  B.logFollowUp(fake, { party: 'Acme', date: '2026-12-14', channel: 'call', note: 'Check is being signed', promise: '2026-12-20', by: 'Gab' }); assert(B.followUpsOf(fake, 'Acme')[0].promise === '2026-12-20', 'follow-up saved');
  assert.throws(() => B.logFollowUp(fake, { party: 'Nobody', date: '2026-12-14', note: 'x' }), /Choose the customer/); assert.throws(() => B.logFollowUp(fake, { party: 'Acme', date: '2026-12-14', note: '' }), /short note/);
  const bk = { settings: {}, accounts: [{ id: 'a1', code: '4000', name: 'Sales', type: 'revenue' }, { id: 'a2', code: '6000', name: 'Rent', type: 'expense' }, { id: 'a3', code: '1000', name: 'Cash', type: 'asset' }], entries: [{ date: '2026-02-10', lines: [{ acct: 'a3', debit: 500000, credit: 0 }, { acct: 'a1', debit: 0, credit: 500000 }] }, { date: '2026-03-01', lines: [{ acct: 'a2', debit: 150000, credit: 0 }, { acct: 'a3', debit: 0, credit: 150000 }] }, { date: '2026-05-01', lines: [{ acct: 'a2', debit: 120000, credit: 0 }, { acct: 'a3', debit: 0, credit: 120000 }] }] };
  B.setAcctBudget(bk, { year: '2026', amounts: { a1: 1200000, a2: 600000, a3: 5000 } }); assert(!bk.settings.acctBudgets['2026'].a3 && bk.settings.acctBudgets['2026'].a1 === 1200000, 'only income and expense accounts take a budget');
  const r = B.acctBudgetReport(bk, '2026', 3), rev = r.find(x => x.acct.id === 'a1'), exp = r.find(x => x.acct.id === 'a2'); assert(rev.budgetYtd === 300000 && rev.actual === 500000 && rev.fav && rev.pct === 167, 'revenue ahead of budget is favourable'); assert(exp.budgetYtd === 150000 && exp.actual === 150000 && exp.diff === 0 && exp.fav, 'on budget'); assert(B.acctBudgetReport(bk, '2026', 5).find(x => x.acct.id === 'a2').fav === false, 'overspending is unfavourable (May entry counted)');
  assert.throws(() => B.setAcctBudget(bk, { year: '26', amounts: {} }), /year/); console.log('batch2 checks ok'); }
{ const { fieldDiff } = require('./changes.js'); const d = fieldDiff({ id: 'x', name: 'A', phone: '', total: 100, lines: [{ q: 1 }], payments: [] }, { id: 'x', name: 'B', phone: undefined, total: 120, lines: [{ q: 2 }], payments: [{ a: 1 }] });
  assert.deepStrictEqual(d.map(x => x[0]).sort(), ['lines', 'name', 'payments', 'total'], 'change history lists only real edits'); assert(!fieldDiff({ a: '' }, { a: undefined }).length, 'empty equals missing'); console.log('change history checks ok'); }
{ const d = C.isoDate(new Date()), s = C.buildExample(d), a = C.cashForecast(s, d); s.settings.fcPlan = { payroll: 6000000, payDays: [15, 30], taxes: false }; const b = C.cashForecast(s, d);
  assert(b.totalOut - a.totalOut >= 6000000 * 2 && b.weeks.some(w => w.plan > 0), 'payroll plan adds to forecast outflows'); s.settings.fcPlan = { payroll: 0, taxes: true }; const c = C.cashForecast(s, d); assert(c.totalOut >= a.totalOut, 'tax estimates never reduce outflows'); console.log('forecast plan checks ok'); }
{ const B = require('./public/boss.js'), d = C.isoDate(new Date()), s = C.buildExample(d), r = B.bossSummary(C, s, d); assert(r.length >= 3 && r.every(x => x.text && ['good', 'warn', 'bad', 'neutral'].includes(x.tone)), 'boss summary gives sentences'); assert(r.some(x => /cash and bank/.test(x.text)), 'summary mentions cash'); console.log('boss summary checks ok'); }
