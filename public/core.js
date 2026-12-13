/* ===== TCN Accounting System: accounting engine. Pure logic, shared by server and browser. Money is integer centavos. ===== */
const TYPES = ['asset', 'liability', 'equity', 'revenue', 'expense'];
const TYPE_LABEL = { asset: 'Assets', liability: 'Liabilities', equity: 'Equity', revenue: 'Revenue', expense: 'Expenses' };
const NORMAL = { asset: 'debit', expense: 'debit', liability: 'credit', equity: 'credit', revenue: 'credit' };

function rnd(x) { return x < 0 ? -Math.round(-x + 1e-9) : Math.round(x + 1e-9); }
function q3(x) { return Math.round(x * 1000) / 1000; }
function toCents(v) {
  if (typeof v === 'number') return rnd(v * 100);
  const n = Number(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
  return isFinite(n) ? rnd(n * 100) : 0;
}
function isoDate(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function addDays(iso, n) { const [y, m, d] = iso.split('-').map(Number); return isoDate(new Date(y, m - 1, d + n)); }
function validDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false;
  const [y, m, d] = s.split('-').map(Number); const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}
function daysBetween(a, b) { const f = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((f(b) - f(a)) / 864e5); }

/* Philippine chart of accounts for an acoustic materials trader that also installs. */
const DEFAULT_PREFIXES = { invoice: 'SI', bill: 'BILL', quote: 'QT', so: 'SO', jo: 'JO', po: 'PO', dr: 'DR', cn: 'CN', scn: 'SCN' };
const DEFAULT_ACCOUNTS = [
  ['1000', 'Cash on Hand', 'asset'], ['1010', 'Petty Cash Fund', 'asset'], ['1020', 'Cash in Bank – Operating', 'asset'], ['1030', 'Cash in Bank – Payroll', 'asset'],
  ['1100', 'Accounts Receivable – Trade', 'asset'], ['1110', 'Advances to Employees', 'asset'], ['1120', 'Advances to Suppliers', 'asset'],
  ['1200', 'Merchandise Inventory', 'asset'], ['1300', 'Input VAT', 'asset'], ['1310', 'Creditable Withholding Tax (2307)', 'asset'], ['1320', 'Prepaid Expenses', 'asset'],
  ['1400', 'Furniture & Fixtures', 'asset'], ['1410', 'Office Equipment', 'asset'], ['1420', 'Tools & Installation Equipment', 'asset'], ['1430', 'Transportation Equipment', 'asset'],
  ['1490', 'Accumulated Depreciation', 'asset'], ['1500', 'Security Deposits', 'asset'],
  ['2000', 'Accounts Payable – Trade', 'liability'], ['2010', 'Accrued Expenses', 'liability'], ['2020', 'Customer Deposits (Down Payments)', 'liability'],
  ['2100', 'Output VAT Payable', 'liability'], ['2110', 'VAT Payable', 'liability'], ['2120', 'Expanded Withholding Tax Payable', 'liability'], ['2130', 'Withholding Tax on Compensation Payable', 'liability'],
  ['2200', 'Salaries & Wages Payable', 'liability'], ['2210', 'SSS Contributions Payable', 'liability'], ['2220', 'PhilHealth Contributions Payable', 'liability'], ['2230', 'Pag-IBIG Contributions Payable', 'liability'],
  ['2240', 'Employee Loans & Other Deductions Payable', 'liability'], ['2300', 'Income Tax Payable', 'liability'], ['2400', 'Loans Payable', 'liability'],
  ['3000', 'Capital Stock', 'equity'], ['3100', 'Additional Paid-in Capital', 'equity'], ['3200', 'Retained Earnings', 'equity'], ['3300', 'Dividends Declared', 'equity'],
  ['4000', 'Sales – Acoustic Panels & Materials', 'revenue'], ['4010', 'Sales – Silence Booths & Pods', 'revenue'], ['4100', 'Installation & Project Services', 'revenue'],
  ['4800', 'Sales Returns & Discounts', 'revenue'], ['4900', 'Other Income', 'revenue'],
  ['5000', 'Cost of Goods Sold', 'expense'], ['5100', 'Freight-in & Import Charges', 'expense'], ['5200', 'Installation Labor & Subcontractors', 'expense'], ['5300', 'Inventory Adjustments & Shrinkage', 'expense'],
  ['6000', 'Salaries & Wages', 'expense'], ['6010', 'Allowances & Other Benefits', 'expense'], ['6020', '13th Month Pay', 'expense'], ['6030', 'SSS, PhilHealth & Pag-IBIG (Employer Share)', 'expense'],
  ['6100', 'Rent', 'expense'], ['6200', 'Utilities & Communication', 'expense'], ['6300', 'Office Supplies', 'expense'], ['6400', 'Marketing & Events', 'expense'],
  ['6410', 'Meals & Representation', 'expense'], ['6500', 'Professional Fees', 'expense'], ['6600', 'Transportation & Delivery', 'expense'], ['6700', 'Depreciation', 'expense'],
  ['6800', 'Bank Charges', 'expense'], ['6810', 'Taxes & Licenses', 'expense'], ['6820', 'Repairs & Maintenance', 'expense'], ['6830', 'Insurance', 'expense'], ['6900', 'Miscellaneous', 'expense'],
  ['7000', 'Interest Expense', 'expense'], ['7100', 'Income Tax Expense', 'expense'],
];
const DEFAULT_CODES = {
  bank: '1020', ar: '1100', ap: '2000', inventory: '1200', inputVat: '1300', cwt: '1310', outputVat: '2100', ewt: '2120', deposits: '2020',
  cogs: '5000', adjust: '5300', empAdvances: '1110', whtComp: '2130', salariesPayable: '2200', sss: '2210', phic: '2220', hdmf: '2230', empLoans: '2240',
  pettyCash: '1010', salaries: '6000', allowances: '6010', thirteenth: '6020', erContrib: '6030', capital: '3000',
};
const ATC_CODES = [['WC158', 'Goods by top withholding agents, corporation (1%)'], ['WI158', 'Goods by top withholding agents, individual (1%)'], ['WC160', 'Services by top withholding agents, corporation (2%)'], ['WI160', 'Services by top withholding agents, individual (2%)'], ['WC157', 'Services, government payor, corporation (2%)'], ['WI157', 'Services, government payor, individual (2%)'], ['WC640', 'Goods, government payor, corporation (1%)'], ['WI640', 'Goods, government payor, individual (1%)'], ['WC120', 'Contractors, corporation (2%)'], ['WI120', 'Contractors, individual (2%)'], ['WC100', 'Rentals, corporation (5%)'], ['WI100', 'Rentals, individual (5%)'], ['WI010', 'Professional fees, individual, income up to 3M (5%)'], ['WI011', 'Professional fees, individual, over 3M (10%)'], ['WC010', 'Professional fees, corporation, up to 720K (10%)'], ['WC011', 'Professional fees, corporation, over 720K (15%)'], ['WI050', 'Management and technical consultants, individual (5%)'], ['WC050', 'Management and technical consultants, corporation (10%)']];
const EWT_PRESETS = [[0, 'None'], [1, '1% goods'], [2, '2% services'], [5, '5% rent (also individual professionals)'], [10, '10% professional'], [15, '15% professional (firm)']];

/* ---- Petty cash: employees submit claims with a receipt; accounting approves and the money comes out of the Petty Cash Fund ---- */
const PETTY_CATS = [['supplies', 'Office supplies', '6300'], ['transport', 'Transportation and delivery', '6600'], ['meals', 'Meals and representation', '6410'], ['comm', 'Load, internet and communication', '6200'], ['repairs', 'Repairs and maintenance', '6820'], ['other', 'Other', '6900']];
function pettyAcct(s) { const a = acctByCode(s, s.settings.defaults.pettyCash || '1010'); if (!a) throw new Error('The Petty Cash Fund account (1010) is missing from the chart of accounts.'); return a; }
const pesos = c => '₱' + (c / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function pettyFund(s) { const a = acctByCode(s, s.settings.defaults.pettyCash || '1010'); return a ? natBalance(a, totalsByAccount(s)[a.id]) : 0; }
function replenishPetty(s, p) {
  if (!validDate(p.date)) throw new Error('Enter a valid date.');
  const amt = Math.round(Number(p.amount) || 0); if (!(amt > 0)) throw new Error('Enter the amount to put into the fund.');
  const from = acctById(s, p.from), pc = pettyAcct(s); if (!from || from.type !== 'asset' || from.id === pc.id || controlIds(s).includes(from.id)) throw new Error('Choose the cash or bank account the money comes from.');
  return postEntry(s, { date: p.date, memo: (p.memo || '').trim() || 'Petty cash fund replenishment', ref: (p.ref || '').trim(), lines: [{ acct: pc.id, debit: amt, credit: 0 }, { acct: from.id, debit: 0, credit: amt }], source: 'petty' });
}
function submitPetty(s, c) {
  s.petty = s.petty || []; if (!validDate(c.date)) throw new Error('Enter the date on the receipt.');
  const vendor = String(c.vendor || '').trim().slice(0, 120); if (!vendor) throw new Error('Enter the store or person you paid.');
  const desc = String(c.desc || '').trim().slice(0, 200); if (!desc) throw new Error('Say what it was for.');
  const amt = Math.round(Number(c.amount) || 0); if (!(amt > 0) || amt > 5000000) throw new Error('Enter the amount on the receipt (up to ₱50,000).');
  const cat = PETTY_CATS.find(x => x[0] === c.cat); if (!cat) throw new Error('Choose what kind of expense it is.');
  if (c.date > new Date(Date.now() + 864e5).toISOString().slice(0, 10)) throw new Error('The receipt date cannot be in the future.');
  s.seq.petty = (s.seq.petty || 0) + 1;
  const x = { id: 'pc' + s.seq.petty, no: 'PC-' + String(s.seq.petty).padStart(4, '0'), emp: c.emp, empName: c.empName, date: c.date, vendor, desc, cat: cat[0], amount: amt, vat: !!c.vat, receipt: c.receipt || null, status: 'pending', at: c.at || '' };
  s.petty.push(x); return x;
}
function cancelPetty(s, id, emp) {
  const i = (s.petty || []).findIndex(x => x.id === id); if (i < 0 || (emp && s.petty[i].emp !== emp)) throw new Error('Claim not found.');
  if (s.petty[i].status !== 'pending') throw new Error('Only a claim that is still waiting can be withdrawn.'); return s.petty.splice(i, 1)[0];
}
function decidePetty(s, d) {
  const x = (s.petty || []).find(c => c.id === d.id); if (!x) throw new Error('Claim not found.');
  if (x.status !== 'pending') throw new Error(x.no + ' was already ' + x.status + '.');
  const dateOk = validDate(d.date) ? d.date : null;
  if (d.decision === 'reject') { const why = String(d.note || '').trim().slice(0, 200); if (!why) throw new Error('Say why it is rejected so the employee knows.'); x.status = 'rejected'; x.note = why; x.decidedBy = d.by || ''; x.decidedOn = dateOk || d.today || ''; return x; }
  if (!dateOk) throw new Error('Enter the date to post it.');
  const ex = acctById(s, d.account); if (!ex || ex.type !== 'expense') throw new Error('Choose the expense account.');
  const fund = pettyFund(s); if (x.amount > fund) throw new Error('The petty cash fund has only ' + pesos(fund) + ', and this claim is ' + pesos(x.amount) + '. Replenish the fund first.');
  const lines = [], useVat = !!d.vat && s.settings.vatRegistered; let net = x.amount, vat = 0;
  if (useVat) { net = Math.round(x.amount / (1 + s.settings.vatRate / 100)); vat = x.amount - net; }
  lines.push({ acct: ex.id, debit: net, credit: 0 }); if (vat) lines.push({ acct: dAcct(s, 'inputVat').id, debit: vat, credit: 0 });
  lines.push({ acct: pettyAcct(s).id, debit: 0, credit: x.amount });
  const e = postEntry(s, { date: dateOk, memo: 'Petty cash: ' + x.vendor + ', ' + x.desc + ' (' + x.empName + ')', ref: x.no, project: (d.project || '').trim(), lines, source: 'petty' });
  x.status = 'approved'; x.account = ex.id; x.vatAmt = vat; x.entryId = e.id; x.entryNo = e.no; x.decidedBy = d.by || ''; x.decidedOn = dateOk; x.note = String(d.note || '').trim().slice(0, 200); return x;
}
function newState(opts) {
  opts = opts || {};
  const accounts = DEFAULT_ACCOUNTS.map(([code, name, type], i) => ({ id: 'a' + (i + 1), code, name, type, active: true }));
  return {
    v: 2, example: false,
    settings: { name: opts.name || 'TCN Interior Solution, Inc.', tin: '', address: '', currency: opts.currency || 'PHP', vatRegistered: true, vatRate: 12, defaults: Object.assign({}, DEFAULT_CODES), lockDate: '', prefixes: Object.assign({}, DEFAULT_PREFIXES), budgets: {} },
    accounts, entries: [], docs: [], parties: [], items: [], moves: [], orders: [], recons: [], warehouses: [{ id: 'w1', name: 'Main warehouse', active: true }], attach: [], costCenters: [], projects: [], tasks: [], recurring: [], assets: [], accruals: [], petty: [],
    seq: { acct: accounts.length, je: 0, inv: 0, bill: 0, doc: 0, ent: 0, party: 0, item: 0, move: 0, order: 0, quote: 0, po: 0, dr: 0, cn: 0, scn: 0, recon: 0, wh: 1, attach: 0, cc: 0, proj: 0, task: 0, rec: 0, fa: 0, acr: 0, petty: 0 },
  };
}

function acctByCode(s, code) { return s.accounts.find(a => a.code === code) || null; }
function acctById(s, id) { return s.accounts.find(a => a.id === id) || null; }
function acctLabel(a) { return a ? a.code + ' · ' + a.name : '—'; }
function dAcct(s, key) { const a = acctByCode(s, s.settings.defaults[key]); if (!a) throw new Error('A required account (' + s.settings.defaults[key] + ') is missing from the chart of accounts.'); return a; }
function controlIds(s) { return ['ar', 'ap', 'inventory'].map(k => { const a = acctByCode(s, s.settings.defaults[k]); return a ? a.id : null; }).filter(Boolean); }
function expenseGroup(a) { return a.code[0] === '5' ? 'cost' : a.code[0] === '6' ? 'opex' : 'other'; }

/* ---- Journal entries ---- */
function validateLines(s, lines) {
  const errs = [];
  const real = lines.filter(l => (l.debit || 0) !== 0 || (l.credit || 0) !== 0 || l.acct);
  let d = 0, c = 0, n = 0;
  real.forEach((l, i) => {
    const row = i + 1;
    if (!l.acct || !acctById(s, l.acct)) { errs.push('Line ' + row + ': choose an account.'); return; }
    const dd = l.debit || 0, cc = l.credit || 0;
    if (dd < 0 || cc < 0) errs.push('Line ' + row + ': amounts cannot be negative.');
    if (dd > 0 && cc > 0) errs.push('Line ' + row + ': enter either a debit or a credit, not both.');
    if (dd === 0 && cc === 0) errs.push('Line ' + row + ': enter an amount.');
    d += dd; c += cc; n++;
  });
  if (n < 2) errs.push('An entry needs at least two lines.');
  if (d !== c) errs.push('Debits and credits differ by ' + Math.abs(d - c) / 100 + '.');
  if (d === 0 && n >= 2 && !errs.length) errs.push('Amounts must be greater than zero.');
  return { ok: errs.length === 0, errs, debit: d, credit: c };
}
function manualEntryCheck(s, lines) {
  const ctl = controlIds(s);
  const hit = lines.find(l => l.acct && ctl.includes(l.acct) && ((l.debit || 0) > 0 || (l.credit || 0) > 0));
  if (hit) throw new Error(acctById(s, hit.acct).name + ' is kept up to date by invoices, bills and stock records. Use those instead of a journal entry.');
}
function postEntry(s, e) {
  if (!validDate(e.date)) throw new Error('Enter a valid date.');
  if (s.settings.lockDate && e.date <= s.settings.lockDate) throw new Error('The books are closed through ' + s.settings.lockDate + '. Use a later date, or ask an administrator to reopen the period.');
  const cc = checkCc(s, e.cc, e.source === 'reversal');
  const lines = (e.lines || []).filter(l => l.acct && ((l.debit || 0) > 0 || (l.credit || 0) > 0)).map(l => { const o = { acct: l.acct, debit: l.debit || 0, credit: l.credit || 0 }; if (l.cc) o.cc = checkCc(s, l.cc, e.source === 'reversal'); if (l.memo) o.memo = String(l.memo).slice(0, 120); return o; });
  const v = validateLines(s, lines);
  if (!v.ok) throw new Error(v.errs[0]);
  let partyId = null;
  if (e.partyId) { if (!(s.parties || []).some(x => x.id === e.partyId)) throw new Error('That customer or supplier was not found.'); partyId = e.partyId; }
  s.seq.je++; s.seq.ent++;
  const entry = {
    id: 'e' + s.seq.ent, no: 'JE-' + String(s.seq.je).padStart(4, '0'), date: e.date, memo: (e.memo || '').trim(), ref: (e.ref || '').trim(),
    project: (e.project || '').trim(), cc, lines, source: e.source || 'manual', docId: e.docId || null, reversed: false, reversalOf: e.reversalOf || null,
  };
  if (partyId) entry.partyId = partyId;
  s.entries.push(entry);
  return entry;
}
function reverseEntry(s, id, date) {
  const e = s.entries.find(x => x.id === id);
  if (!e) throw new Error('Entry not found.');
  if (e.reversed) throw new Error('This entry is already reversed.');
  if (e.reversalOf) throw new Error('A reversal cannot be reversed. Post a new entry instead.');
  const r = postEntry(s, {
    date: date || e.date, memo: 'Reversal of ' + e.no + (e.memo ? ' – ' + e.memo : ''), ref: e.ref, project: e.project, cc: e.cc, partyId: (s.parties || []).some(x => x.id === e.partyId) ? e.partyId : null,
    lines: e.lines.map(l => ({ acct: l.acct, debit: l.credit, credit: l.debit, cc: l.cc, memo: l.memo })), source: 'reversal', docId: e.docId, reversalOf: e.id,
  });
  e.reversed = true;
  return r;
}

/* ---- Accounts ---- */
function addAccount(s, a) {
  const code = (a.code || '').trim(), name = (a.name || '').trim();
  if (!code || !name) throw new Error('Enter a code and a name.');
  if (!TYPES.includes(a.type)) throw new Error('Choose an account type.');
  if (s.accounts.some(x => x.code === code)) throw new Error('Code ' + code + ' is already used.');
  s.seq.acct++;
  const acc = { id: 'a' + s.seq.acct, code, name, type: a.type, active: true };
  s.accounts.push(acc);
  s.accounts.sort((x, y) => x.code.localeCompare(y.code, undefined, { numeric: true }));
  return acc;
}

/* ---- Contacts ---- */
function ensureParty(s, name, kind, tin) {
  const nm = (name || '').trim(); const key = nm.toLowerCase();
  let p = s.parties.find(x => x.name.toLowerCase() === key);
  if (!p) { s.seq.party++; p = { id: 'c' + s.seq.party, name: nm, tin: '', address: '', kind }; s.parties.push(p); }
  else if (p.kind !== kind && p.kind !== 'both') p.kind = 'both';
  if (tin && tin.trim()) p.tin = tin.trim();
  return p;
}
function cleanPhone(v) { v = String(v || '').trim().slice(0, 40); if (v && !/^[0-9+()\-\s./,;]+$/.test(v)) throw new Error('The mobile number can only have digits, spaces, + ( ) and -.'); return v; }
function cleanEmail(v) { v = String(v || '').trim().slice(0, 120); if (v && !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(v)) throw new Error('"' + v + '" is not a valid email address.'); return v; }
function saveParty(s, a) {
  const name = (a.name || '').trim(); if (!name) throw new Error('Enter a name.');
  const kind = ['customer', 'supplier', 'both'].includes(a.kind) ? a.kind : 'customer';
  if (a.id) {
    const p = s.parties.find(x => x.id === a.id); if (!p) throw new Error('Contact not found.');
    if (s.parties.some(x => x.id !== p.id && x.name.toLowerCase() === name.toLowerCase())) throw new Error('Another contact already has that name.');
    p.name = name; p.tin = (a.tin || '').trim(); p.address = (a.address || '').trim(); p.kind = kind; p.phone = cleanPhone(a.phone); p.email = cleanEmail(a.email);
    s.docs.forEach(d => { if (d.partyId === p.id) { d.party = p.name; d.tin = p.tin; } });
    return p;
  }
  if (s.parties.some(x => x.name.toLowerCase() === name.toLowerCase())) throw new Error('That contact already exists.');
  s.seq.party++;
  const p = { id: 'c' + s.seq.party, name, tin: (a.tin || '').trim(), address: (a.address || '').trim(), kind, phone: cleanPhone(a.phone), email: cleanEmail(a.email) };
  s.parties.push(p); return p;
}

/* ---- Inventory: quantities and values come from stock moves; cost is moving average ---- */
function stockOf(s, itemId, asOf) {
  let qty = 0, value = 0;
  for (const m of s.moves) { if (m.item !== itemId) continue; if (asOf && m.date > asOf) continue; qty += m.qty; value += m.value; }
  return { qty: q3(qty), value };
}
function issueCost(st, qty) { return qty >= st.qty - 1e-9 ? st.value : rnd(st.value * qty / st.qty); }
const DEFAULT_WH = 'w1';
function whList(s) { return s.warehouses && s.warehouses.length ? s.warehouses : [{ id: DEFAULT_WH, name: 'Main warehouse', active: true }]; }
function whName(s, id) { const w = whList(s).find(x => x.id === (id || DEFAULT_WH)); return w ? w.name : 'Unknown'; }
function resolveWh(s, id) {
  const w = whList(s).find(x => x.id === (id || DEFAULT_WH)); if (!w) throw new Error('Choose a warehouse.'); if (w.active === false) throw new Error(w.name + ' is not in use.'); return w.id;
}
function addMove(s, m) { s.seq.move++; const r = { id: 'm' + s.seq.move, date: m.date, item: m.item, qty: q3(m.qty), value: m.value, docId: m.docId || null, entryId: m.entryId || null, kind: m.kind }; if (m.wh && m.wh !== DEFAULT_WH) r.wh = m.wh; if (m.tn) r.tn = m.tn; s.moves.push(r); }
/* stock held in one warehouse (quantity only; value is tracked per item) */
function whStock(s, itemId, wh, tn) { let q = 0; const w = wh || DEFAULT_WH; for (const m of s.moves) { if (m.item !== itemId || (m.wh || DEFAULT_WH) !== w) continue; if (tn !== undefined && m.tn !== tn) continue; q += m.qty; } return q3(q); }
function whBreakdown(s, itemId) { const o = {}; for (const m of s.moves) { if (m.item !== itemId) continue; const w = m.wh || DEFAULT_WH; o[w] = (o[w] || 0) + m.qty; } Object.keys(o).forEach(k => { o[k] = q3(o[k]); }); return o; }
/* serial and batch numbers: [{no, qty}] */
function parseTracking(text, qty, track) {
  const toks = String(text || '').split(/[\n,;]+/).map(x => x.trim()).filter(Boolean); const out = [];
  toks.forEach(t => {
    const m = /^(.+?)\s*[:x×]\s*(\d+(?:\.\d+)?)$/i.exec(t);
    if (m && track === 'batch') out.push({ no: m[1].trim(), qty: q3(Number(m[2])) }); else out.push({ no: t, qty: 1 });
  });
  if (track === 'batch' && out.length === 1 && toks.length === 1 && !/[:x×]\s*\d/i.test(toks[0])) out[0].qty = q3(qty);
  return out;
}
function cleanTracking(item, list) {
  if (!item || !item.track) return [];
  const map = new Map();
  (Array.isArray(list) ? list : []).forEach(t => { const no = String((t && t.no) || '').trim().slice(0, 40); if (!no) return; const q = item.track === 'serial' ? 1 : q3(Number(t.qty) || 0); if (q > 0) map.set(no, q3((map.get(no) || 0) + q)); });
  return Array.from(map, ([no, qty]) => ({ no, qty }));
}
function checkTracking(s, item, tr, qty, dir, wh, where) {
  if (!item.track) return;
  const sum = tr.reduce((n, t) => n + t.qty, 0);
  if (Math.abs(sum - qty) > 1e-9) throw new Error(where + ': enter ' + (item.track === 'serial' ? 'a serial number for each of the ' : 'batch numbers adding up to ') + qty + ' ' + item.unit + (item.track === 'serial' ? '.' : ' (you entered ' + sum + ').'));
  tr.forEach(t => {
    if (item.track === 'serial' && t.qty !== 1) throw new Error(where + ': each serial number is one unit.');
    if (dir > 0 && item.track === 'serial') { const have = s.moves.filter(m => m.item === item.id && m.tn === t.no).reduce((n, m) => n + m.qty, 0); if (have > 1e-9) throw new Error(where + ': serial number ' + t.no + ' is already in stock.'); }
    if (dir < 0) { const have = whStock(s, item.id, wh, t.no); if (have + 1e-9 < t.qty) throw new Error(where + ': ' + (item.track === 'serial' ? 'serial number ' : 'batch ') + t.no + ' has ' + have + ' in ' + whName(s, wh) + (have ? '' : ' (not in stock there)') + '.'); }
  });
}
/* one move per tracked number, sharing the value in proportion */
function addMoves(s, base, tr, qty, value) {
  if (!tr || !tr.length) { addMove(s, Object.assign({}, base, { qty, value })); return; }
  const tot = tr.reduce((n, t) => n + t.qty, 0), sign = qty < 0 ? -1 : 1; let left = value;
  tr.forEach((t, i) => { const v = i === tr.length - 1 ? left : rnd(value * t.qty / tot); left -= v; addMove(s, Object.assign({}, base, { qty: sign * t.qty, value: v, tn: t.no })); });
}
function allocBack(l, qty) { const back = l.back || (l.back = {}); const out = []; let need = qty; (l.tracking || []).forEach(t => { const free = q3(t.qty - (back[t.no] || 0)); const q = Math.min(free, need); if (q > 0) { out.push({ no: t.no, qty: q }); back[t.no] = q3((back[t.no] || 0) + q); need = q3(need - q); } }); return out; }
function allocOut(s, item, wh, l, qty, where) { const out = []; let need = qty; (l.tracking || []).forEach(t => { const have = whStock(s, item.id, wh, t.no), q = Math.min(have, t.qty, need); if (q > 0) { out.push({ no: t.no, qty: q }); need = q3(need - q); } }); if (need > 1e-9) throw new Error(where + ': those serial or batch numbers are no longer in stock to send back.'); return out; }
function trackedStock(s, itemId) {
  const m = new Map(); s.moves.forEach(x => { if (x.item !== itemId || !x.tn) return; const k = (x.wh || DEFAULT_WH) + '|' + x.tn; m.set(k, q3((m.get(k) || 0) + x.qty)); });
  return Array.from(m, ([k, qty]) => { const [wh, no] = k.split('|'); return { wh, no, qty }; }).filter(r => r.qty > 1e-9).sort((a, b) => a.no.localeCompare(b.no, undefined, { numeric: true }));
}
function trackHistory(s, itemId, no) { return s.moves.filter(m => m.item === itemId && m.tn === no).map(m => { const d = m.docId ? s.docs.find(x => x.id === m.docId) : null; return { date: m.date, kind: m.kind, qty: m.qty, wh: m.wh || DEFAULT_WH, doc: d ? d.number + ' · ' + d.party : '' }; }); }

/* ---- Warehouses ---- */
function saveWarehouse(s, a) {
  const name = (a.name || '').trim(); if (!name) throw new Error('Enter the warehouse name.'); if (name.length > 60) throw new Error('That name is too long.');
  if (!s.warehouses || !s.warehouses.length) s.warehouses = [{ id: DEFAULT_WH, name: 'Main warehouse', active: true }];
  if (s.warehouses.some(w => w.id !== a.id && w.name.toLowerCase() === name.toLowerCase())) throw new Error('A warehouse called ' + name + ' already exists.');
  if (a.id) {
    const w = s.warehouses.find(x => x.id === a.id); if (!w) throw new Error('Warehouse not found.');
    const active = a.active !== false;
    if (!active) { if (s.warehouses.filter(x => x.active !== false && x.id !== w.id).length < 1) throw new Error('Keep at least one warehouse in use.'); if (s.items.some(i => whStock(s, i.id, w.id) > 1e-9)) throw new Error('Move the stock out of ' + w.name + ' before you stop using it.'); }
    w.name = name; w.active = active; return w;
  }
  s.seq.wh = Math.max(s.seq.wh || 1, s.warehouses.length) + 1; const w = { id: 'w' + s.seq.wh, name, active: true }; s.warehouses.push(w); return w;
}
function transferStock(s, p) {
  const it = s.items.find(x => x.id === p.itemId); if (!it) throw new Error('Choose an item.');
  if (!validDate(p.date)) throw new Error('Enter a valid date.');
  const from = resolveWh(s, p.from), to = resolveWh(s, p.to); if (from === to) throw new Error('Choose two different warehouses.');
  const qty = q3(Number(p.qty)); if (!(qty > 0)) throw new Error('Enter how many to move.');
  if (qty > whStock(s, it.id, from) + 1e-9) throw new Error('Only ' + whStock(s, it.id, from) + ' ' + it.unit + ' in ' + whName(s, from) + '.');
  const tr = cleanTracking(it, p.tracking); checkTracking(s, it, tr, qty, -1, from, 'Transfer');
  const base = { date: p.date, item: it.id, kind: 'transfer' };
  if (tr.length) tr.forEach(t => { addMove(s, Object.assign({}, base, { qty: -t.qty, value: 0, wh: from, tn: t.no })); addMove(s, Object.assign({}, base, { qty: t.qty, value: 0, wh: to, tn: t.no })); });
  else { addMove(s, Object.assign({}, base, { qty: -qty, value: 0, wh: from })); addMove(s, Object.assign({}, base, { qty, value: 0, wh: to })); }
  return { item: it.name, qty, from: whName(s, from), to: whName(s, to) };
}
function saveItem(s, a) {
  const sku = (a.sku || '').trim(), name = (a.name || '').trim();
  if (!sku || !name) throw new Error('Enter an item code and a name.');
  const price = Math.round(Number(a.price) || 0); if (price < 0) throw new Error('Price cannot be negative.');
  const acct = acctById(s, a.account); if (!acct || acct.type !== 'revenue') throw new Error('Choose the revenue account this item is sold under.');
  if (a.id) {
    const it = s.items.find(x => x.id === a.id); if (!it) throw new Error('Item not found.');
    if (s.items.some(x => x.id !== it.id && x.sku.toLowerCase() === sku.toLowerCase())) throw new Error('Item code ' + sku + ' is already used.');
    Object.assign(it, { sku, name, brand: (a.brand || '').trim(), unit: (a.unit || 'pc').trim() || 'pc', price, account: acct.id, active: a.active !== false, reorder: Math.max(0, Number(a.reorder) || 0) });
    const tk = ['serial', 'batch'].includes(a.track) ? a.track : ''; if (tk !== (it.track || '')) { if (s.moves.some(m => m.item === it.id)) throw new Error('This item already has stock history, so its tracking cannot be changed.'); it.track = tk; }
    return it;
  }
  if (s.items.some(x => x.sku.toLowerCase() === sku.toLowerCase())) throw new Error('Item code ' + sku + ' is already used.');
  s.seq.item++;
  const it = { id: 'i' + s.seq.item, sku, name, brand: (a.brand || '').trim(), unit: (a.unit || 'pc').trim() || 'pc', price, account: acct.id, active: true, reorder: Math.max(0, Number(a.reorder) || 0), track: ['serial', 'batch'].includes(a.track) ? a.track : '' };
  s.items.push(it); return it;
}
function adjustStock(s, p) {
  const it = s.items.find(x => x.id === p.itemId); if (!it) throw new Error('Choose an item.');
  if (!validDate(p.date)) throw new Error('Enter a valid date.');
  const qty = q3(Number(p.qty)); if (!qty) throw new Error('Enter a quantity above or below zero.');
  const off = acctById(s, p.account); if (!off) throw new Error('Choose the account for the other side.');
  if (controlIds(s).includes(off.id)) throw new Error('Choose a different account for the other side.');
  const inv = dAcct(s, 'inventory'); const st = stockOf(s, it.id);
  const wh = resolveWh(s, p.wh); const tr = cleanTracking(it, p.tracking); checkTracking(s, it, tr, Math.abs(qty), qty > 0 ? 1 : -1, wh, 'Stock ' + (qty > 0 ? 'in' : 'out'));
  if (qty < 0 && -qty > whStock(s, it.id, wh) + 1e-9) throw new Error('Only ' + whStock(s, it.id, wh) + ' ' + it.unit + ' on hand in ' + whName(s, wh) + '.');
  let value, lines;
  if (qty > 0) {
    const cost = Math.round(Number(p.unitCost) || 0); if (cost <= 0) throw new Error('Enter the cost per ' + it.unit + '.');
    value = rnd(qty * cost); lines = [{ acct: inv.id, debit: value, credit: 0 }, { acct: off.id, debit: 0, credit: value }];
  } else {
    if (-qty > st.qty + 1e-9) throw new Error('Only ' + st.qty + ' ' + it.unit + ' on hand.');
    value = -issueCost(st, -qty); if (value === 0) throw new Error('Nothing to write off: the stock has no value.');
    lines = [{ acct: off.id, debit: -value, credit: 0 }, { acct: inv.id, debit: 0, credit: -value }];
  }
  const e = postEntry(s, { date: p.date, memo: (p.memo || '').trim() || ('Stock ' + (qty > 0 ? 'in' : 'out') + ': ' + it.name), lines, project: (p.project || '').trim(), cc: p.cc, source: 'stock' });
  addMoves(s, { date: p.date, item: it.id, entryId: e.id, kind: 'adjust', wh }, tr, qty, value);
  return e;
}

/* ---- Invoices and bills ---- */
const isSale = k => k === 'invoice' || k === 'quote' || k === 'so' || k === 'jo';
const isCustOrder = k => k === 'quote' || k === 'so' || k === 'jo';
function calcDoc(s, p, strict) {
  const inv = isSale(p.kind);
  const vatOn = !!s.settings.vatRegistered, rate = vatOn ? Number(s.settings.vatRate) || 0 : 0;
  const incl = p.vatMode === 'inclusive' && vatOn;
  const adj = vatOn && (p.vatAdj === 'percent' || p.vatAdj === 'amount') ? p.vatAdj : 'auto';
  let pct = rate;
  if (adj === 'percent') { pct = Number(p.vatPct); if (!(p.vatPct !== '' && p.vatPct !== null && pct >= 0 && pct <= 100)) { if (strict) throw new Error('Enter a VAT percentage between 0 and 100.'); pct = rate; } }
  const amtIn = adj === 'amount' ? Math.round(Number(p.vatAmt) || 0) : 0;
  if (adj === 'amount' && amtIn < 0) { if (strict) throw new Error('The VAT amount cannot be negative.'); }
  const invAcct = acctByCode(s, s.settings.defaults.inventory); const ctl = controlIds(s);
  const raw = (p.items || []).filter(i => (i.desc || '').trim() || i.itemId || i.price);
  const tmp = {};
  const lines = [];
  raw.forEach((it, idx) => {
    const n = idx + 1; const fail = m => { if (strict) throw new Error('Line ' + n + ': ' + m); return null; };
    let item = null;
    if (it.itemId) { item = s.items.find(x => x.id === it.itemId); if (!item) { fail('choose an item from the list.'); return; } }
    const qty = q3(it.qty === undefined || it.qty === '' || it.qty === null ? 1 : Number(it.qty));
    if (!(qty > 0)) { fail('quantity must be above zero.'); return; }
    const price = Math.round(Number(it.price) || 0);
    if (price < 0) { fail('price cannot be negative.'); return; }
    let acct;
    if (item) acct = inv ? acctById(s, item.account) : invAcct;
    else {
      acct = acctById(s, it.account);
      if (!acct) { fail('choose an account.'); return; }
      if (inv && acct.type !== 'revenue') { fail('choose a revenue account.'); return; }
      if (!inv && !['expense', 'asset'].includes(acct.type)) { fail('choose an expense or asset account.'); return; }
      if (ctl.includes(acct.id)) { fail('use an item for stock purchases.'); return; }
    }
    if (!acct) { fail('the account for this item is missing.'); return; }
    const gross = rnd(qty * price);
    if (gross <= 0) { fail('enter an amount above zero.'); return; }
    const t = vatOn ? (['vat', 'zero', 'exempt'].includes(it.vat) ? it.vat : 'vat') : 'exempt';
    const net = (incl && t === 'vat') ? rnd(gross / (1 + pct / 100)) : gross;
    const tr = item && item.track && strict !== 'nostock' ? cleanTracking(item, it.tracking) : [];
    if (item && item.track && strict === true) { try { checkTracking(s, item, tr, qty, 0, null, 'Line ' + n); } catch (e) { throw e; } }
    const line = { itemId: item ? item.id : null, desc: (it.desc || '').trim() || (item ? item.name : ''), qty, unit: item ? item.unit : '', price, vat: t, account: acct.id, gross, net, cost: 0 };
    if (tr.length) line.tracking = tr;
    if (inv && item) {
      const st = tmp[item.id] || (tmp[item.id] = stockOf(s, item.id));
      if (qty > st.qty + 1e-9) { if (strict === true) throw new Error('Line ' + n + ': only ' + st.qty + ' ' + item.unit + ' of ' + item.name + ' on hand. Record the purchase first.'); }
      else { line.cost = issueCost(st, qty); st.qty = q3(st.qty - qty); st.value -= line.cost; }
    }
    lines.push(line);
  });
  const sum = (f, t) => lines.filter(l => l.vat === t).reduce((n, l) => n + l[f], 0);
  let vatable = sum('net', 'vat'); const zero = sum('net', 'zero'), exempt = sum('net', 'exempt');
  let vat = incl ? lines.filter(l => l.vat === 'vat').reduce((n, l) => n + l.gross - l.net, 0) : rnd(vatable * pct / 100);
  if (adj === 'amount' && amtIn >= 0) {
    const vl = lines.filter(l => l.vat === 'vat'), grossVat = vl.reduce((n, l) => n + l.gross, 0);
    if (amtIn > 0 && !vl.length) { if (strict) throw new Error('A VAT amount needs at least one VATable line.'); }
    else if (incl && amtIn > grossVat) { if (strict) throw new Error('The VAT amount is more than the VAT-inclusive total of the VATable lines.'); }
    else if (!incl && amtIn > vatable) { if (strict) throw new Error('The VAT amount cannot be more than the VATable amount.'); }
    else {
      if (incl && vl.length) { const diff = (grossVat - amtIn) - vatable; if (diff) { const big = vl.reduce((a, b) => (b.net > a.net ? b : a)); big.net += diff; } vatable = grossVat - amtIn; }
      vat = amtIn;
    }
  }
  const total = vatable + zero + exempt + vat;
  const ewtRate = inv ? 0 : Math.max(0, Math.min(100, Number(p.ewtRate) || 0));
  const ewt = rnd((vatable + zero + exempt) * ewtRate / 100);
  return { lines, vatable, zero, exempt, vat, total, ewtRate, ewt, due: total - ewt, vatAdj: adj, vatPct: adj === 'percent' ? pct : null, vatAmt: adj === 'amount' ? amtIn : null };
}
const CURRENCIES = { USD: 'US dollar', EUR: 'Euro', JPY: 'Japanese yen', CNY: 'Chinese yuan', SGD: 'Singapore dollar', HKD: 'Hong Kong dollar', AUD: 'Australian dollar', GBP: 'British pound', KRW: 'South Korean won', AED: 'UAE dirham', CAD: 'Canadian dollar', CHF: 'Swiss franc', TWD: 'Taiwan dollar', THB: 'Thai baht', MYR: 'Malaysian ringgit', NZD: 'New Zealand dollar', SAR: 'Saudi riyal', INR: 'Indian rupee', VND: 'Vietnamese dong', IDR: 'Indonesian rupiah' };
function fxAccts(s) {
  const get = (code, name, type) => acctByCode(s, code) || addAccount(s, { code, name, type });
  return { gain: get('4910', 'Foreign Exchange Gain', 'revenue'), loss: get('6910', 'Foreign Exchange Loss', 'expense') };
}
function docBalance(d) { return d.total - (d.ewt || 0) - d.paid - (d.credited || 0); }
function docStatus(s, d, today) {
  if (d.void) return 'void';
  if (docBalance(d) <= 0) return 'paid';
  if (d.due && today && d.due < today) return 'overdue';
  return d.paid > 0 ? 'partial' : 'open';
}
function createDoc(s, p) {
  const kind = p.kind;
  if (kind !== 'invoice' && kind !== 'bill') throw new Error('Unknown document type.');
  const inv = kind === 'invoice';
  const party = (p.party || '').trim(); if (!party) throw new Error(inv ? 'Enter the customer name.' : 'Enter the supplier name.');
  if (!validDate(p.date)) throw new Error('Enter a valid date.');
  if (p.due && !validDate(p.due)) throw new Error('Enter a valid due date.');
  const cur = String(p.cur || 'PHP').toUpperCase(); let fx = null, pc = p;
  if (cur !== 'PHP') {
    if (!CURRENCIES[cur]) throw new Error('That currency is not supported.');
    const rate = Number(p.rate); if (!(rate > 0 && rate < 1e6)) throw new Error('Enter the exchange rate: how many pesos for 1 ' + cur + '.');
    const cf = calcDoc(s, p, 'nostock');
    fx = { cur, rate, total: cf.total, net: cf.vatable + cf.zero + cf.exempt, vat: cf.vat, ewt: cf.ewt };
    pc = Object.assign({}, p, { items: (p.items || []).map(it => Object.assign({}, it, { price: Number(it.price) * rate })), vatAmt: p.vatAmt ? Number(p.vatAmt) * rate : p.vatAmt });
  }
  const c = calcDoc(s, pc, true);
  if (fx) c.lines.forEach((l, i) => { const it = (p.items || [])[i]; if (it) l.fxPrice = Math.round(Number(it.price) || 0); });
  if (!c.lines.length) throw new Error('Add at least one line.');
  if (c.total <= 0) throw new Error('The total must be above zero.');
  let rep = null;
  if (p.replaces) {
    rep = s.docs.find(x => x.id === p.replaces && x.kind === kind); if (!rep) throw new Error('The document to replace was not found.');
    if (rep.replacedBy) throw new Error(rep.number + ' was already replaced by ' + rep.replacedBy + '. A document can be replaced only once.');
    if (!rep.void) {
      if (rep.paid > 0 || (rep.credits || []).length) throw new Error(rep.number + ' has payments or credit notes. Reverse those first, or issue a credit note instead of reissuing.');
      voidDoc(s, rep.id, p.date, p.reason);
    }
  } else if (!p.allowDup) {
    const lc = x => String(x || '').toLowerCase(), rf = (p.ref || '').trim();
    if (!inv && rf) { const d0 = s.docs.find(d => d.kind === 'bill' && !d.void && lc(d.ref) === lc(rf) && lc(d.party) === lc(party)); if (d0) throw new Error('Supplier invoice ' + rf + ' from ' + party + ' is already recorded as ' + d0.number + '. Recording it twice would claim its input VAT and withholding twice.'); }
    const d1 = s.docs.find(d => d.kind === kind && !d.void && lc(d.party) === lc(party) && d.date === p.date && d.total === c.total);
    if (d1) throw new Error('This looks like a duplicate of ' + d1.number + ' (same ' + (inv ? 'customer' : 'supplier') + ', date and total). If it really is a separate ' + (inv ? 'sale' : 'bill') + ', tick "This is not a duplicate" and save again.');
  }
  const wh = c.lines.some(l => l.itemId) ? resolveWh(s, p.wh) : DEFAULT_WH;
  { const need = {}; c.lines.forEach((l, i) => { if (!l.itemId) return; need[l.itemId] = (need[l.itemId] || 0) + l.qty; const it = s.items.find(x => x.id === l.itemId); if (it && it.track && l.tracking) checkTracking(s, it, l.tracking, l.qty, inv ? -1 : 1, wh, 'Line ' + (i + 1)); });
    if (inv) Object.keys(need).forEach(id => { const have = whStock(s, id, wh); if (need[id] > have + 1e-9) { const it = s.items.find(x => x.id === id); throw new Error('Only ' + have + ' ' + it.unit + ' of ' + it.name + ' on hand in ' + whName(s, wh) + '. Record the purchase first, move stock there, or pick another warehouse.'); } }); }
  const number = (p.number || '').trim();
  if (number && s.docs.some(d => d.kind === kind && d.number.toLowerCase() === number.toLowerCase())) throw new Error('Number ' + number + ' is already used.');
  const dflt = s.settings.defaults;
  const ctl = dAcct(s, inv ? 'ar' : 'ap'); const otax = c.vat > 0 ? dAcct(s, inv ? 'outputVat' : 'inputVat') : null; const ewtAcct = c.ewt > 0 ? dAcct(s, 'ewt') : null;
  const cogs = inv && c.lines.some(l => l.cost > 0) ? dAcct(s, 'cogs') : null; const invA = c.lines.some(l => l.itemId) ? dAcct(s, 'inventory') : null;
  const pt = ensureParty(s, party, inv ? 'customer' : 'supplier', p.tin);
  s.seq.doc++;
  const num = number || (inv ? prefixOf(s, 'invoice') + '-' + String(++s.seq.inv).padStart(4, '0') : prefixOf(s, 'bill') + '-' + String(++s.seq.bill).padStart(4, '0'));
  if (number) { if (inv) s.seq.inv++; else s.seq.bill++; }
  const doc = {
    id: 'd' + s.seq.doc, kind, number: num, ref: (p.ref || '').trim(), party: pt.name, partyId: pt.id, tin: pt.tin, date: p.date, due: p.due || '', project: (p.project || '').trim(), cc: checkCc(s, p.cc),
    vatMode: p.vatMode === 'inclusive' ? 'inclusive' : 'exclusive', vatAdj: c.vatAdj === 'auto' ? undefined : c.vatAdj, vatPct: c.vatPct === null ? undefined : c.vatPct, vatAmt: c.vatAmt === null ? undefined : c.vatAmt, lines: c.lines, vatable: c.vatable, zero: c.zero, exempt: c.exempt, vat: c.vat, total: c.total,
    ewtRate: c.ewtRate, ewt: c.ewt, paid: 0, void: false, entryId: null, payments: [],
  };
  if (c.ewt > 0 && /^[A-Z]{2}\d{3}$/.test(String(p.atc || '').trim().toUpperCase())) doc.atc = String(p.atc).trim().toUpperCase();
  if (wh !== DEFAULT_WH) doc.wh = wh;
  if (!inv && (p.poNo || '').trim()) doc.poNo = String(p.poNo).trim().slice(0, 40);
  if (rep) { doc.replaces = rep.number; rep.replacedBy = num; }
  if (fx) doc.fx = fx;
  const m = new Map(); const add = (a, d, cr) => { const x = m.get(a.id) || { acct: a.id, debit: 0, credit: 0 }; x.debit += d; x.credit += cr; m.set(a.id, x); };
  if (inv) {
    add(ctl, c.total, 0);
    c.lines.forEach(l => add(acctById(s, l.account), 0, l.net));
    if (otax) add(otax, 0, c.vat);
    const cost = c.lines.reduce((n, l) => n + l.cost, 0);
    if (cost > 0) { add(cogs, cost, 0); add(invA, 0, cost); }
  } else {
    c.lines.forEach(l => add(acctById(s, l.account), l.net, 0));
    if (otax) add(otax, c.vat, 0);
    if (ewtAcct) add(ewtAcct, 0, c.ewt);
    add(ctl, 0, c.total - c.ewt);
  }
  const e = postEntry(s, { date: p.date, memo: (inv ? 'Sales invoice ' : 'Bill ') + num + ' – ' + pt.name, ref: doc.ref || num, project: doc.project, cc: doc.cc, lines: Array.from(m.values()), source: kind, docId: doc.id });
  doc.entryId = e.id;
  c.lines.forEach(l => { if (l.itemId) addMoves(s, { date: p.date, item: l.itemId, docId: doc.id, entryId: e.id, kind, wh }, l.tracking, inv ? -l.qty : l.qty, inv ? -l.cost : l.net); });
  s.docs.push(doc);
  void dflt;
  return doc;
}
/* amount = amount applied to the document; cwt = tax the customer withheld (invoices only); cash = amount - cwt */
function recordPayment(s, docId, p) {
  const d = s.docs.find(x => x.id === docId);
  if (!d) throw new Error('Document not found.');
  if (d.void) throw new Error('This document is void.');
  if (!validDate(p.date)) throw new Error('Enter a valid payment date.');
  let amt = Math.round(Number(p.amount) || 0), cashGross = 0, fxp = null;
  const cwt = d.kind === 'invoice' ? Math.round(Number(p.cwt) || 0) : 0;
  if (d.fx) {
    const fa = Math.round(Number(p.fxAmount) || 0), fr = Number(p.fxRate);
    if (!(fa > 0)) throw new Error('Enter the amount in ' + d.fx.cur + '.'); if (!(fr > 0 && fr < 1e6)) throw new Error('Enter the exchange rate on the payment date: pesos for 1 ' + d.fx.cur + '.');
    const bal0 = docBalance(d), fxBal = Math.round(bal0 / d.fx.rate);
    if (fa > fxBal + 1) throw new Error('That is more than the balance due (' + d.fx.cur + ' ' + (fxBal / 100).toFixed(2) + ').');
    amt = fa >= fxBal - 1 ? bal0 : Math.round(fa * d.fx.rate); cashGross = Math.round(fa * fr); fxp = { amount: fa, rate: fr };
  }
  if (!(amt > 0)) throw new Error('Enter the amount to apply.');
  if (cwt < 0 || cwt > (d.fx ? cashGross : amt)) throw new Error('Tax withheld cannot be more than the amount applied.');
  if (amt > docBalance(d)) throw new Error('That is more than the balance due.');
  const cash = (d.fx ? cashGross : amt) - cwt;
  const acct = acctById(s, p.account);
  if (cash > 0 && !acct) throw new Error('Choose the account the money ' + (d.kind === 'invoice' ? 'went into.' : 'came from.'));
  const ctl = dAcct(s, d.kind === 'invoice' ? 'ar' : 'ap');
  if (acct && acct.id === ctl.id) throw new Error('Choose a cash, bank or deposit account.');
  const lines = [];
  if (d.kind === 'invoice') { if (cash > 0) lines.push({ acct: acct.id, debit: cash, credit: 0 }); if (cwt > 0) lines.push({ acct: dAcct(s, 'cwt').id, debit: cwt, credit: 0 }); lines.push({ acct: ctl.id, debit: 0, credit: amt }); }
  else lines.push({ acct: ctl.id, debit: amt, credit: 0 }, { acct: acct.id, debit: 0, credit: d.fx ? cashGross : amt });
  if (d.fx) { const diff = cashGross - amt; if (diff) { const fa2 = fxAccts(s), gainSide = d.kind === 'invoice' ? diff > 0 : diff < 0, v = Math.abs(diff); lines.push(gainSide ? { acct: fa2.gain.id, debit: 0, credit: v } : { acct: fa2.loss.id, debit: v, credit: 0 }); } }
  const e = postEntry(s, { date: p.date, memo: (d.kind === 'invoice' ? 'Payment received ' : 'Payment made ') + d.number + ' – ' + d.party, ref: (p.ref || '').trim() || d.number, project: d.project, cc: d.cc, lines, source: 'payment', docId: d.id });
  d.paid += amt; d.payments.push({ entryId: e.id, date: p.date, amount: amt, cwt, cash, account: acct ? acct.id : null, ref: (p.ref || '').trim(), fx: fxp });
  return e;
}
function receiveDeposit(s, p) {
  if (!validDate(p.date)) throw new Error('Enter a valid date.');
  const party = (p.party || '').trim(); if (!party) throw new Error('Enter the customer name.');
  const amt = Math.round(Number(p.amount) || 0); if (!(amt > 0)) throw new Error('Enter the amount received.');
  const acct = acctById(s, p.account); if (!acct || acct.type !== 'asset' || controlIds(s).includes(acct.id)) throw new Error('Choose the cash or bank account it went into.');
  const pt = ensureParty(s, party, 'customer', p.tin);
  return postEntry(s, { date: p.date, memo: 'Down payment from ' + pt.name, ref: (p.ref || '').trim(), project: (p.project || '').trim(), cc: p.cc, lines: [{ acct: acct.id, debit: amt, credit: 0 }, { acct: dAcct(s, 'deposits').id, debit: 0, credit: amt }], source: 'deposit' });
}
function voidDoc(s, docId, date, reason) {
  const d = s.docs.find(x => x.id === docId);
  if (!d) throw new Error('Document not found.');
  if (d.void) throw new Error('Already void.');
  if (s.moves.some(m => m.docId === d.id && m.kind === 'landed')) throw new Error('Cannot void: landed cost has been added to the stock from this bill.');
  const mv = s.moves.filter(m => m.docId === d.id && (m.kind === 'bill' || m.kind === 'invoice' || m.kind === 'credit'));
  const per = {}; mv.forEach(m => { per[m.item] = (per[m.item] || 0) + m.qty; });
  for (const id of Object.keys(per)) {
    if (d.kind === 'bill' && stockOf(s, id).qty - per[id] < -1e-9) { const it = s.items.find(x => x.id === id); throw new Error('Cannot void: some of the ' + (it ? it.name : 'stock') + ' from this bill has already been sold.'); }
  }
  d.payments.forEach(p => { const e = s.entries.find(x => x.id === p.entryId); if (e && !e.reversed) reverseEntry(s, e.id, date); });
  (d.credits || []).forEach(k => { const e = s.entries.find(x => x.id === k.entryId); if (e && !e.reversed) reverseEntry(s, e.id, date); });
  const e = s.entries.find(x => x.id === d.entryId);
  if (e && !e.reversed) reverseEntry(s, e.id, date);
  mv.forEach(m => addMove(s, { date: date || m.date, item: m.item, qty: -m.qty, value: -m.value, docId: d.id, kind: 'void', wh: m.wh, tn: m.tn }));
  d.void = true; d.paid = 0; d.credited = 0; d.voidReason = String(reason || '').trim().slice(0, 200); d.voidDate = date || '';
}
function openBalance(s, kind) { return s.docs.filter(d => d.kind === kind && !d.void).reduce((n, d) => n + docBalance(d), 0); }

/* ---- Balances & statements ---- */
function totalsByAccount(s, from, to) {
  const t = {};
  s.accounts.forEach(a => { t[a.id] = { debit: 0, credit: 0 }; });
  s.entries.forEach(e => {
    if (from && e.date < from) return; if (to && e.date > to) return;
    e.lines.forEach(l => { if (t[l.acct]) { t[l.acct].debit += l.debit; t[l.acct].credit += l.credit; } });
  });
  return t;
}
function natBalance(a, t) { return NORMAL[a.type] === 'debit' ? t.debit - t.credit : t.credit - t.debit; }
function trialBalance(s, asOf) {
  const t = totalsByAccount(s, null, asOf); const rows = []; let D = 0, C = 0;
  s.accounts.forEach(a => {
    if (t[a.id].debit === 0 && t[a.id].credit === 0) return;
    const net = t[a.id].debit - t[a.id].credit; const debit = net > 0 ? net : 0, credit = net < 0 ? -net : 0;
    D += debit; C += credit; rows.push({ acct: a, debit, credit });
  });
  return { rows, debit: D, credit: C, balanced: D === C };
}
function incomeStatement(s, from, to) {
  const t = totalsByAccount(s, from, to); const rev = [], cost = [], opex = [], other = [];
  let R = 0, K = 0, O = 0, X = 0;
  s.accounts.forEach(a => {
    if (a.type !== 'revenue' && a.type !== 'expense') return;
    if (t[a.id].debit === 0 && t[a.id].credit === 0) return;
    const amt = natBalance(a, t[a.id]);
    if (a.type === 'revenue') { rev.push({ acct: a, amount: amt }); R += amt; }
    else { const g = expenseGroup(a); if (g === 'cost') { cost.push({ acct: a, amount: amt }); K += amt; } else if (g === 'opex') { opex.push({ acct: a, amount: amt }); O += amt; } else { other.push({ acct: a, amount: amt }); X += amt; } }
  });
  return { revenue: rev, cost, opex, other, totalRevenue: R, totalCost: K, gross: R - K, totalOpex: O, totalOther: X, totalExpenses: K + O + X, net: R - K - O - X };
}
function balanceSheet(s, asOf) {
  const t = totalsByAccount(s, null, asOf);
  const sec = { asset: [], liability: [], equity: [] }, tot = { asset: 0, liability: 0, equity: 0 }; let earnings = 0;
  s.accounts.forEach(a => {
    const amt = natBalance(a, t[a.id]);
    if (a.type === 'revenue') earnings += amt; else if (a.type === 'expense') earnings -= amt;
    else if (t[a.id].debit !== 0 || t[a.id].credit !== 0) { sec[a.type].push({ acct: a, amount: amt }); tot[a.type] += amt; }
  });
  const equityTotal = tot.equity + earnings;
  return { assets: sec.asset, liabilities: sec.liability, equity: sec.equity, earnings, totalAssets: tot.asset, totalLiabilities: tot.liability, totalEquity: equityTotal, balanced: tot.asset === tot.liability + equityTotal };
}
function ledgerFor(s, acctId, from, to) {
  const a = acctById(s, acctId); if (!a) return null;
  const sign = NORMAL[a.type] === 'debit' ? 1 : -1; let opening = 0; const rows = [];
  const sorted = s.entries.slice().sort((x, y) => x.date.localeCompare(y.date) || x.id.localeCompare(y.id, undefined, { numeric: true }));
  sorted.forEach(e => e.lines.forEach(l => {
    if (l.acct !== acctId) return; const net = (l.debit - l.credit) * sign;
    if (from && e.date < from) { opening += net; return; } if (to && e.date > to) return;
    rows.push({ entry: e, debit: l.debit, credit: l.credit, net });
  }));
  let run = opening; rows.forEach(r => { run += r.net; r.balance = run; });
  return { acct: a, opening, rows, closing: run };
}

/* ---- Tax and management reports ---- */
function vatSummary(s, from, to) {
  const inR = d => !d.void && (!from || d.date >= from) && (!to || d.date <= to);
  const sales = s.docs.filter(d => d.kind === 'invoice' && inR(d)).sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number));
  const purch = s.docs.filter(d => d.kind === 'bill' && inR(d)).sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number));
  const sum = (l, f) => l.reduce((n, d) => n + d[f], 0);
  const creds = kind => { const r = []; s.docs.filter(d => d.kind === kind && !d.void).forEach(d => (d.credits || []).forEach(k => { if ((!from || k.date >= from) && (!to || k.date <= to)) r.push(Object.assign({ doc: d }, k)); })); return r.sort((a, b) => a.date.localeCompare(b.date)); };
  const salesCredits = creds('invoice'), purchCredits = creds('bill');
  const cs = (l, f) => l.reduce((n, k) => n + k[f], 0);
  const out = { vatable: sum(sales, 'vatable') - cs(salesCredits, 'vatable'), zero: sum(sales, 'zero') - cs(salesCredits, 'zero'), exempt: sum(sales, 'exempt') - cs(salesCredits, 'exempt'), vat: sum(sales, 'vat') - cs(salesCredits, 'vat'), total: sum(sales, 'total') - cs(salesCredits, 'vatable') - cs(salesCredits, 'zero') - cs(salesCredits, 'exempt') - cs(salesCredits, 'vat') };
  const inp = { vatable: sum(purch, 'vatable') - cs(purchCredits, 'vatable'), zero: sum(purch, 'zero') - cs(purchCredits, 'zero'), exempt: sum(purch, 'exempt') - cs(purchCredits, 'exempt'), vat: sum(purch, 'vat') - cs(purchCredits, 'vat'), total: sum(purch, 'total') - cs(purchCredits, 'vatable') - cs(purchCredits, 'zero') - cs(purchCredits, 'exempt') - cs(purchCredits, 'vat') };
  return { sales, purch, salesCredits, purchCredits, out, inp, net: out.vat - inp.vat };
}
function withholdingSchedules(s, from, to) {
  const inR = x => (!from || x >= from) && (!to || x <= to);
  const ewt = s.docs.filter(d => d.kind === 'bill' && !d.void && d.ewt > 0 && inR(d.date)).sort((a, b) => a.date.localeCompare(b.date)).map(d => ({ date: d.date, party: d.party, tin: d.tin, number: d.number, base: d.vatable + d.zero + d.exempt, rate: d.ewtRate, atc: d.atc || '', amount: d.ewt }));
  s.docs.filter(d => d.kind === 'bill' && !d.void).forEach(d => (d.credits || []).forEach(k => { if (k.ewt > 0 && inR(k.date)) ewt.push({ date: k.date, party: d.party, tin: d.tin, number: k.no + ' (credit to ' + d.number + ')', base: -(k.vatable + k.zero + k.exempt), rate: d.ewtRate, amount: -k.ewt }); }));
  ewt.sort((a, b) => a.date.localeCompare(b.date));
  const cwt = [];
  s.docs.filter(d => d.kind === 'invoice' && !d.void).forEach(d => d.payments.forEach(p => { if (p.cwt > 0 && inR(p.date)) cwt.push({ date: p.date, party: d.party, tin: d.tin, number: d.number, amount: p.cwt, applied: p.amount }); }));
  cwt.sort((a, b) => a.date.localeCompare(b.date));
  return { ewt, cwt, totalEwt: ewt.reduce((n, x) => n + x.amount, 0), totalCwt: cwt.reduce((n, x) => n + x.amount, 0) };
}
function aging(s, kind, asOf) {
  const buckets = ['current', 'd30', 'd60', 'd90', 'over'];
  const by = new Map(); let total = { current: 0, d30: 0, d60: 0, d90: 0, over: 0, all: 0 };
  s.docs.filter(d => d.kind === kind && !d.void && d.date <= asOf).forEach(d => {
    const paidTo = d.payments.filter(p => p.date <= asOf).reduce((n, p) => n + p.amount, 0);
    const crTo = (d.credits || []).filter(k => k.date <= asOf).reduce((n, k) => n + k.amount, 0);
    const bal = d.total - (d.ewt || 0) - paidTo - crTo; if (bal <= 0) return;
    const late = daysBetween(d.due || d.date, asOf);
    const b = late <= 0 ? 'current' : late <= 30 ? 'd30' : late <= 60 ? 'd60' : late <= 90 ? 'd90' : 'over';
    const r = by.get(d.party) || { party: d.party, current: 0, d30: 0, d60: 0, d90: 0, over: 0, all: 0 };
    r[b] += bal; r.all += bal; total[b] += bal; total.all += bal; by.set(d.party, r);
  });
  void buckets;
  return { rows: Array.from(by.values()).sort((a, b) => b.all - a.all), total };
}
function stockValuation(s, asOf) {
  const rows = s.items.map(it => { const st = stockOf(s, it.id, asOf); return { item: it, qty: st.qty, value: st.value, avg: st.qty > 0 ? rnd(st.value / st.qty) : 0 }; }).filter(r => r.item.active || r.qty !== 0);
  return { rows, total: rows.reduce((n, r) => n + r.value, 0) };
}
function stockCard(s, itemId, from, to) {
  const rows = []; let qty = 0, value = 0, oq = 0, ov = 0;
  s.moves.filter(m => m.item === itemId).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id, undefined, { numeric: true })).forEach(m => {
    if (from && m.date < from) { oq += m.qty; ov += m.value; qty += m.qty; value += m.value; return; }
    if (to && m.date > to) return;
    qty += m.qty; value += m.value; rows.push({ move: m, qty: q3(qty), value });
  });
  return { rows, opening: { qty: q3(oq), value: ov } };
}
function projectProfit(s, from, to) {
  const by = new Map();
  s.entries.forEach(e => {
    if (!e.project || (from && e.date < from) || (to && e.date > to)) return;
    e.lines.forEach(l => {
      const a = acctById(s, l.acct); if (!a || (a.type !== 'revenue' && a.type !== 'expense')) return;
      const r = by.get(e.project) || { project: e.project, revenue: 0, cost: 0, expenses: 0 };
      if (a.type === 'revenue') r.revenue += l.credit - l.debit; else if (expenseGroup(a) === 'cost') r.cost += l.debit - l.credit; else r.expenses += l.debit - l.credit;
      by.set(e.project, r);
    });
  });
  const rows = Array.from(by.values()).map(r => Object.assign(r, { profit: r.revenue - r.cost - r.expenses })).sort((a, b) => b.revenue - a.revenue);
  return { rows, total: rows.reduce((t, r) => ({ revenue: t.revenue + r.revenue, cost: t.cost + r.cost, expenses: t.expenses + r.expenses, profit: t.profit + r.profit }), { revenue: 0, cost: 0, expenses: 0, profit: 0 }) };
}
function projectNames(s) { return Array.from(new Set(s.entries.map(e => e.project).concat(s.docs.map(d => d.project), (s.projects || []).map(p => p.name)).filter(Boolean))).sort(); }

/* ---- Integrity ---- */
function integrity(s) {
  const issues = [];
  s.entries.forEach(e => { const d = e.lines.reduce((n, l) => n + l.debit, 0), c = e.lines.reduce((n, l) => n + l.credit, 0); if (d !== c) issues.push(e.no + ' is out of balance'); });
  if (!trialBalance(s).balanced) issues.push('Trial balance does not match');
  if (!balanceSheet(s).balanced) issues.push('Balance sheet does not balance');
  const T = totalsByAccount(s); const chk = (key, expect, label) => { const a = acctByCode(s, s.settings.defaults[key]); if (a && natBalance(a, T[a.id]) !== expect) issues.push(label); };
  chk('ar', openBalance(s, 'invoice'), 'Receivables ledger differs from open invoices');
  chk('ap', openBalance(s, 'bill'), 'Payables ledger differs from open bills');
  chk('inventory', s.items.reduce((n, it) => n + stockOf(s, it.id).value, 0), 'Inventory ledger differs from stock records');
  return { ok: issues.length === 0, issues };
}

/* ---- Credit notes (sales) and supplier credit notes, applied against one invoice or bill ---- */
function prefixOf(s, key) { return (s.settings.prefixes && s.settings.prefixes[key]) || DEFAULT_PREFIXES[key]; }
function nextNo(s, key, prefix) { s.seq[key] = (s.seq[key] || 0) + 1; return (prefixOf(s, key) || prefix) + '-' + String(s.seq[key]).padStart(4, '0'); }
function createCredit(s, p) {
  const d = s.docs.find(x => x.id === p.docId); if (!d) throw new Error('Document not found.'); if (d.void) throw new Error('This document is void.');
  if (d.fx) throw new Error('Credit notes for foreign currency documents are not supported yet. Reissue the document at the corrected amount instead.');
  if (!validDate(p.date)) throw new Error('Enter a valid date.');
  const inv = d.kind === 'invoice', vatOn = !!s.settings.vatRegistered, rate = vatOn ? Number(s.settings.vatRate) || 0 : 0;
  const sel = (p.lines || []).map(x => ({ i: Number(x.index), qty: q3(Number(x.qty) || 0) })).filter(x => x.qty > 0);
  if (!sel.length) throw new Error('Choose at least one line and a quantity to credit.');
  const prev = d.credits || []; const m = new Map(); const add = (a, dr, cr) => { const x = m.get(a.id) || { acct: a.id, debit: 0, credit: 0 }; x.debit += dr; x.credit += cr; m.set(a.id, x); };
  const t = { vatable: 0, zero: 0, exempt: 0, vat: 0, ewt: 0 }; const lines = [], moves = []; const invA = dAcct(s, 'inventory');
  const restock = !!p.restock;
  let runNet = prev.reduce((n, k) => n + (k.lines || []).reduce((m2, y) => m2 + (d.lines[y.i] && d.lines[y.i].vat === 'vat' ? y.net : 0), 0), 0);
  sel.forEach(x => {
    const l = d.lines[x.i]; if (!l) throw new Error('Line not found.');
    const before = prev.map(k => k.lines.find(y => y.i === x.i)).filter(Boolean);
    const doneQty = before.reduce((n, y) => n + y.qty, 0), doneNet = before.reduce((n, y) => n + y.net, 0), doneCost = before.reduce((n, y) => n + (y.cost || 0), 0);
    const left = q3(l.qty - doneQty); if (x.qty > left + 1e-9) throw new Error('Line ' + (x.i + 1) + ': only ' + left + ' left to credit.');
    const last = x.qty >= left - 1e-9;
    const net = last ? l.net - doneNet : rnd(l.net * x.qty / l.qty); if (net <= 0) throw new Error('Line ' + (x.i + 1) + ' has no amount left to credit.');
    t[l.vat === 'vat' ? 'vatable' : l.vat] += net;
    let vat = 0;
    if (l.vat === 'vat') {
      if (d.vatAdj === 'amount' && d.vatable > 0) { vat = rnd(d.vat * (runNet + net) / d.vatable) - rnd(d.vat * runNet / d.vatable); runNet += net; }
      else vat = rnd(net * (d.vatAdj === 'percent' ? d.vatPct : rate) / 100);
    }
    t.vat += vat;
    let cost = 0;
    if (inv) {
      add(acctById(s, l.account), net, 0);
      if (restock && l.itemId) { cost = last ? (l.cost || 0) - doneCost : rnd((l.cost || 0) * x.qty / l.qty); if (cost > 0) { add(invA, cost, 0); add(dAcct(s, 'cogs'), 0, cost); } moves.push({ item: l.itemId, qty: x.qty, value: cost, tr: l.tracking && l.tracking.length ? allocBack(l, x.qty) : null }); }
    } else {
      add(acctById(s, l.account), 0, net);
      if (l.itemId) { const st = stockOf(s, l.itemId); if (x.qty > st.qty + 1e-9 || x.qty > whStock(s, l.itemId, d.wh || DEFAULT_WH) + 1e-9) throw new Error('Line ' + (x.i + 1) + ': only ' + Math.min(st.qty, whStock(s, l.itemId, d.wh || DEFAULT_WH)) + ' on hand, so that much cannot be returned to the supplier.'); const itm = s.items.find(y => y.id === l.itemId); moves.push({ item: l.itemId, qty: -x.qty, value: -net, tr: itm && itm.track ? allocOut(s, itm, d.wh || DEFAULT_WH, l, x.qty, 'Line ' + (x.i + 1)) : null }); }
    }
    lines.push({ i: x.i, qty: x.qty, net, cost, itemId: l.itemId || null });
  });
  if (!inv) t.ewt = rnd((t.vatable + t.zero + t.exempt) * (d.ewtRate || 0) / 100);
  const gross = t.vatable + t.zero + t.exempt + t.vat, amount = gross - t.ewt;
  if (amount > docBalance(d)) throw new Error('That credit is more than the balance still due. Reverse or refund the payments first.');
  if (inv) { add(dAcct(s, 'ar'), 0, gross); if (t.vat) add(dAcct(s, 'outputVat'), t.vat, 0); }
  else { add(dAcct(s, 'ap'), amount, 0); if (t.ewt) add(dAcct(s, 'ewt'), t.ewt, 0); if (t.vat) add(dAcct(s, 'inputVat'), 0, t.vat); }
  const no = inv ? nextNo(s, 'cn', 'CN') : nextNo(s, 'scn', 'SCN');
  const e = postEntry(s, { date: p.date, memo: (inv ? 'Credit note ' : 'Supplier credit ') + no + ' against ' + d.number + ' – ' + d.party + ((p.reason || '').trim() ? ' (' + p.reason.trim() + ')' : ''), ref: no, project: d.project, cc: d.cc, lines: Array.from(m.values()), source: 'credit', docId: d.id });
  moves.forEach(mv => addMoves(s, { date: p.date, item: mv.item, docId: d.id, entryId: e.id, kind: 'credit', wh: d.wh }, mv.tr, mv.qty, mv.value));
  d.credits = prev.concat([{ no, entryId: e.id, date: p.date, reason: (p.reason || '').trim(), lines, vatable: t.vatable, zero: t.zero, exempt: t.exempt, vat: t.vat, ewt: t.ewt, amount, restock: inv ? restock : false }]);
  d.credited = (d.credited || 0) + amount;
  return e;
}

/* ---- Quotations and purchase orders (no accounting entry until converted) ---- */
function orderFields(s, p, kind) {
  const party = (p.party || '').trim(); if (!party) throw new Error(isCustOrder(kind) ? 'Enter the customer name.' : 'Enter the supplier name.');
  if (!validDate(p.date)) throw new Error('Enter a valid date.'); if (p.due && !validDate(p.due)) throw new Error('Enter a valid ' + (kind === 'quote' ? 'valid-until' : 'expected delivery') + ' date.');
  const c = calcDoc(s, { kind, items: p.items, vatMode: p.vatMode, ewtRate: p.ewtRate }, 'nostock');
  if (!c.lines.length) throw new Error('Add at least one line.'); if (c.total <= 0) throw new Error('The total must be above zero.');
  const pt = ensureParty(s, party, isCustOrder(kind) ? 'customer' : 'supplier', p.tin);
  return { party: pt.name, partyId: pt.id, tin: pt.tin, date: p.date, due: p.due || '', project: (p.project || '').trim(), cc: checkCc(s, p.cc), vatMode: p.vatMode === 'inclusive' ? 'inclusive' : 'exclusive', notes: (p.notes || '').trim(),
    ewtRate: c.ewtRate, lines: c.lines.map(l => Object.assign({}, l, { cost: 0 })), vatable: c.vatable, zero: c.zero, exempt: c.exempt, vat: c.vat, total: c.total, ewt: c.ewt };
}
function saveOrder(s, p) {
  const kind = p.kind; if (!['quote', 'po', 'so', 'jo'].includes(kind)) throw new Error('Unknown document type.');
  const f = orderFields(s, p, kind);
  if (p.id) {
    const o = s.orders.find(x => x.id === p.id && x.kind === kind); if (!o) throw new Error('Document not found.'); if (o.progress && o.progress.length) throw new Error('Part of this quotation has been billed, so it cannot be changed.'); if (o.status !== 'open' && !(kind !== 'po' && o.status === 'accepted')) throw new Error('Only open documents can be edited.');
    Object.assign(o, f); return o;
  }
  const number = (p.number || '').trim();
  if (number && s.orders.some(x => x.kind === kind && x.number.toLowerCase() === number.toLowerCase())) throw new Error('Number ' + number + ' is already used.');
  const no = number || nextNo(s, kind, { quote: 'QT', so: 'SO', jo: 'JO', po: 'PO' }[kind]); if (number) s.seq[kind] = (s.seq[kind] || 0) + 1;
  s.seq.order = (s.seq.order || 0) + 1;
  const o = Object.assign({ id: 'o' + s.seq.order, kind, number: no, status: 'open', docId: null }, f);
  const q = p.fromId && s.orders.find(x => x.id === p.fromId && x.kind === 'quote');
  if (q) { o.fromId = q.id; o.fromNo = q.number; q.followUps = (q.followUps || []).concat([{ id: o.id, kind, number: no }]); }
  s.orders.push(o); return o;
}
function setOrderStatus(s, p) {
  const o = s.orders.find(x => x.id === p.id); if (!o) throw new Error('Document not found.');
  const ok = { quote: ['open', 'accepted', 'declined'], so: ['open', 'cancelled'], jo: ['open', 'done', 'cancelled'], po: ['open', 'cancelled'], dr: ['out', 'delivered', 'cancelled'] }[o.kind];
  if (!ok.includes(p.status)) throw new Error('Not a valid status.'); if (o.status === 'converted') throw new Error('Already converted.');
  if (o.progress && o.progress.length && p.status === 'declined') throw new Error('Part of this quotation has been billed, so it cannot be declined.');
  o.status = p.status; if (o.kind === 'dr' && p.status === 'delivered') { o.receivedBy = (p.receivedBy || '').trim(); o.receivedDate = p.date || o.date; } return o;
}
function convertOrder(s, p) {
  const o = s.orders.find(x => x.id === p.id); if (!o || !['quote', 'po', 'so', 'jo'].includes(o.kind)) throw new Error('Document not found.');
  if (o.kind === 'quote') { const f = (o.followUps || []).map(x => s.orders.find(q => q.id === x.id)).find(q => q && (q.kind === 'so' || q.kind === 'jo') && q.status !== 'cancelled'); if (f) throw new Error('This quotation already has ' + f.number + '. Create the invoice from that instead.'); }
  if (o.status === 'converted') throw new Error('Already converted.'); if (o.status === 'declined' || o.status === 'cancelled') throw new Error('This document was ' + o.status + '.');
  if (o.progress && o.progress.length) throw new Error('This quotation is being billed in stages. Use Bill next stage for the rest.');
  const tmap = p.tracking || {};
  const items = o.lines.map((l, i) => ({ itemId: l.itemId, desc: l.desc, qty: l.qty, price: l.price, vat: l.vat, account: l.itemId ? '' : l.account, tracking: tmap[i] }));
  const d = createDoc(s, { kind: isCustOrder(o.kind) ? 'invoice' : 'bill', party: o.party, tin: o.tin, number: p.number || (o.kind === 'po' && !s.docs.some(x => x.kind === 'bill' && x.number.toLowerCase() === o.number.toLowerCase()) ? o.number : ''), ref: '', poNo: o.kind === 'po' ? o.number : '', allowDup: true, date: p.date, due: p.due || '', project: o.project, cc: o.cc, vatMode: o.vatMode, ewtRate: o.ewtRate, items, wh: p.wh });
  o.status = 'converted'; o.docId = d.id;
  if (o.fromId) { const q = s.orders.find(x => x.id === o.fromId && x.kind === 'quote'); if (q && q.status !== 'converted') { q.status = 'converted'; q.docId = d.id; } }
  return d;
}
/* Follow up an accepted quotation with a sales order or job order for the same customer and lines (a purchase order is made from the quotation through saveOrder with fromId). Nothing is posted. */
function followUpOrder(s, p) {
  const q = s.orders.find(x => x.id === p.id && x.kind === 'quote'); if (!q) throw new Error('Quotation not found.');
  const to = p.to; if (to !== 'so' && to !== 'jo') throw new Error('Choose a sales order or a job order.');
  if (q.status === 'declined') throw new Error('This quotation was declined.'); if (q.status === 'converted') throw new Error('This quotation is already billed.');
  if (q.progress && q.progress.length) throw new Error('This quotation is already being billed in stages.');
  if ((q.followUps || []).some(x => x.kind !== 'po' && (s.orders.find(o => o.id === x.id) || {}).status !== 'cancelled')) throw new Error('This quotation already has a sales order or job order. Cancel it first to make another.');
  const items = q.lines.map(l => ({ itemId: l.itemId, desc: l.desc, qty: l.qty, price: l.price, vat: l.vat, account: l.itemId ? '' : l.account }));
  const o = saveOrder(s, { kind: to, party: q.party, tin: q.tin, date: p.date || q.date, due: p.due || '', project: q.project, cc: q.cc, vatMode: q.vatMode, ewtRate: q.ewtRate, items, notes: 'From quotation ' + q.number, fromId: q.id });
  if (q.status === 'open') q.status = 'accepted'; return o;
}

/* ---- Progress billing: bill a quotation in stages (for example 30% down, 40% on delivery, 30% on completion). Revenue only: quotations with stocked items must be invoiced normally so stock and cost of sales are released. ---- */
function progressBill(s, p) {
  const o = s.orders.find(x => x.id === p.id && x.kind === 'quote'); if (!o) throw new Error('Quotation not found.');
  if (o.status === 'converted') throw new Error('This quotation is already fully billed.'); if (o.status === 'declined') throw new Error('This quotation was declined.');
  if (!validDate(p.date)) throw new Error('Enter a valid date.');
  if (o.lines.some(l => l.itemId)) throw new Error('This quotation has stocked items. Convert it to an invoice so stock and cost of sales are recorded, or use a quotation made of service lines.');
  const pct = Number(p.pct); if (!(pct > 0)) throw new Error('Enter the percentage to bill.');
  const done = (o.progress || []).reduce((n, x) => n + x.pct, 0), cum = Math.round((done + pct) * 100) / 100;
  if (cum > 100 + 1e-9) throw new Error('That is more than the ' + (100 - done) + '% still to bill.');
  const billed = o.billed || o.lines.map(() => 0); const final = cum >= 100 - 1e-9;
  const items = o.lines.map((l, i) => { const target = final ? l.gross : rnd(l.gross * cum / 100); const amt = target - billed[i]; return { desc: 'Progress billing ' + (final ? 'to 100%' : 'to ' + cum + '%') + ' – ' + l.desc, qty: 1, price: amt, vat: l.vat, account: l.account, _t: target }; }).filter(x => x.price > 0);
  if (!items.length) throw new Error('Nothing left to bill.');
  const d = createDoc(s, { kind: 'invoice', party: o.party, tin: o.tin, number: p.number, ref: o.number, allowDup: true, date: p.date, due: p.due || '', project: o.project, cc: o.cc, vatMode: o.vatMode, items });
  o.billed = o.lines.map((l, i) => final ? l.gross : rnd(l.gross * cum / 100));
  o.progress = (o.progress || []).concat([{ docId: d.id, number: d.number, date: p.date, pct, amount: d.total }]);
  if (final) { o.status = 'converted'; o.docId = d.id; } else if (o.status === 'open') o.status = 'accepted';
  return d;
}


/* ---- Dashboard: what needs attention ---- */
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function filingReminders(s, today, within) {
  const out = [], [ty, tm] = today.split('-').map(Number), vat = s.settings.vatRegistered !== false;
  for (let k = 0; k <= 3; k++) {
    let y = ty, m = tm + k; while (m > 12) { m -= 12; y++; }
    let py = y, pm = m - 1; if (pm < 1) { pm = 12; py--; } const pad = n => String(n).padStart(2, '0'), q = Math.ceil(pm / 3), qEnd = pm % 3 === 0, label = MONTH_NAMES[pm - 1] + ' ' + py;
    const add = (day, form, what) => { const date = y + '-' + pad(m) + '-' + pad(day); if (date >= today && daysBetween(today, date) <= within) out.push({ date, form, what, days: daysBetween(today, date) }); };
    add(10, '1601-C', 'Tax withheld from employees, ' + label);
    if (!qEnd) add(10, '0619-E', 'Expanded withholding tax, ' + label);
    if (qEnd) { add(new Date(y, m, 0).getDate(), '1601-EQ', 'Expanded withholding tax, Q' + q + ' ' + py); if (vat) add(25, '2550Q', 'Quarterly VAT return, Q' + q + ' ' + py); }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.form.localeCompare(b.form));
}
/* ---- Cash-flow forecast: the next 13 weeks from what is already owed, due and set to repeat ---- */
function cashForecast(s, today, weeks) {
  weeks = weeks || 13;
  const T = totalsByAccount(s), cash = cashAccountIds(s).reduce((n, id) => n + natBalance(s.accounts.find(a => a.id === id), T[id]), 0);
  const end = addDays(today, weeks * 7), rows = Array.from({ length: weeks }, (_, i) => ({ from: addDays(today, i * 7), to: addDays(today, i * 7 + 6), in: 0, out: 0, repeatIn: 0, repeatOut: 0 }));
  const slot = iso => { if (iso > end) return null; const d = iso < today ? 0 : Math.min(weeks - 1, Math.floor(daysBetween(today, iso) / 7)); return rows[d]; };
  let overdueIn = 0, overdueOut = 0, laterIn = 0, laterOut = 0;
  s.docs.filter(d => !d.void && (d.kind === 'invoice' || d.kind === 'bill')).forEach(d => {
    const bal = docBalance(d); if (bal <= 0) return;
    const due = d.due || d.date, r = slot(due), inn = d.kind === 'invoice';
    if (due < today) { if (inn) overdueIn += bal; else overdueOut += bal; }
    if (!r) { if (inn) laterIn += bal; else laterOut += bal; return; }
    if (inn) r.in += bal; else r.out += bal;
  });
  (s.recurring || []).filter(r => r.active && r.kind !== 'journal').forEach(r => {
    let n = r.next, guard = 0; const c = calcDoc(s, Object.assign({ kind: r.kind }, r.payload), 'nostock'), amt = c.total - (c.ewt || 0);
    while (n <= end && (!r.end || n <= r.end) && guard++ < 200) { const due = addDays(n, r.dueDays || 0), w = slot(due); if (w && due >= today) { if (r.kind === 'invoice') w.repeatIn += amt; else w.repeatOut += amt; } n = nextOccurrence(n, r.every, r.anchor); }
  });
  let bal = cash; const out = rows.map(w => { const inn = w.in + w.repeatIn, outt = w.out + w.repeatOut; bal += inn - outt; return Object.assign(w, { net: inn - outt, balance: bal }); });
  out[0].overdueIn = overdueIn; out[0].overdueOut = overdueOut;
  const low = out.reduce((m, w) => (w.balance < m.balance ? w : m), out[0]);
  return { cash, weeks: out, overdueIn, overdueOut, laterIn, laterOut, lowest: low, goesNegative: out.find(w => w.balance < 0) || null, totalIn: out.reduce((n, w) => n + w.in + w.repeatIn, 0), totalOut: out.reduce((n, w) => n + w.out + w.repeatOut, 0) };
}
function dashboard(s, today) {
  const T = totalsByAccount(s); const cash = cashAccountIds(s).reduce((n, id) => n + natBalance(s.accounts.find(a => a.id === id), T[id]), 0);
  const arAge = aging(s, 'invoice', today), apAge = aging(s, 'bill', today);
  let [y, m] = today.split('-').map(Number); m -= 5; while (m < 1) { m += 12; y--; }
  const trend = monthRanges(y + '-' + String(m).padStart(2, '0') + '-01', today).map(r => { const is = incomeStatement(s, r.from, r.to); return { key: r.key, label: MONTH_NAMES[Number(r.key.slice(5)) - 1].slice(0, 3), revenue: is.totalRevenue, expenses: is.totalCost + is.totalOpex + is.totalOther, net: is.net }; });
  const parties = new Map();
  s.docs.filter(d => d.kind === 'invoice' && !d.void && docBalance(d) > 0 && d.due && d.due < today).forEach(d => {
    const late = daysBetween(d.due, today), r = parties.get(d.party) || { party: d.party, tin: d.tin || '', total: 0, oldest: 0, docs: [] };
    r.total += docBalance(d); r.oldest = Math.max(r.oldest, late); r.docs.push({ id: d.id, number: d.number, date: d.date, due: d.due, balance: docBalance(d), late }); parties.set(d.party, r);
  });
  const overdue = Array.from(parties.values()).sort((a, b) => b.total - a.total); overdue.forEach(r => r.docs.sort((a, b) => b.late - a.late));
  const billsDue = s.docs.filter(d => d.kind === 'bill' && !d.void && docBalance(d) > 0 && d.due && daysBetween(today, d.due) <= 7).map(d => ({ id: d.id, number: d.number, party: d.party, due: d.due, balance: docBalance(d), days: daysBetween(today, d.due) })).sort((a, b) => a.due.localeCompare(b.due));
  const projects = budgetReport(s).filter(r => r.budgetCost || r.revenue || r.cost);
  const filings = filingReminders(s, today, 30), low = lowStock(s), alerts = [];
  const overdueTotal = overdue.reduce((n, r) => n + r.total, 0), nOver = overdue.reduce((n, r) => n + r.docs.length, 0);
  if (cash < 0) alerts.push({ level: 'bad', text: 'Cash and bank is below zero.', go: 'bank' });
  if (nOver) alerts.push({ level: 'bad', text: nOver + ' overdue invoice' + (nOver === 1 ? '' : 's') + ' from ' + overdue.length + ' customer' + (overdue.length === 1 ? '' : 's'), amount: overdueTotal, go: 'sales' });
  const dueNow = billsDue.filter(b => b.days <= 0), dueSoon = billsDue.filter(b => b.days > 0);
  if (dueNow.length) alerts.push({ level: 'bad', text: dueNow.length + ' supplier bill' + (dueNow.length === 1 ? '' : 's') + ' due or past due', amount: dueNow.reduce((n, b) => n + b.balance, 0), go: 'purchases' });
  if (dueSoon.length) alerts.push({ level: 'warn', text: dueSoon.length + ' supplier bill' + (dueSoon.length === 1 ? '' : 's') + ' due in the next 7 days', amount: dueSoon.reduce((n, b) => n + b.balance, 0), go: 'purchases' });
  projects.filter(r => r.budgetCost && r.costUsed !== null && r.costUsed > 100).forEach(r => alerts.push({ level: 'bad', text: r.project + ' is over its cost budget (' + r.costUsed + '% used)', go: 'reports' }));
  projects.filter(r => r.budgetCost && r.costUsed !== null && r.costUsed >= 90 && r.costUsed <= 100).forEach(r => alerts.push({ level: 'warn', text: r.project + ' has used ' + r.costUsed + '% of its cost budget', go: 'reports' }));
  if (low.length) alerts.push({ level: 'warn', text: low.length + ' item' + (low.length === 1 ? '' : 's') + ' at or below the reorder level', go: 'inventory' });
  filings.filter(f => f.days <= 10).forEach(f => alerts.push({ level: f.days <= 3 ? 'bad' : 'warn', text: 'BIR ' + f.form + ' due ' + f.date + ' (' + (f.days === 0 ? 'today' : f.days + ' day' + (f.days === 1 ? '' : 's')) + ')', go: 'reports' }));
  return { cash, ar: arAge.total.all, ap: apAge.total.all, arAge: arAge.total, apAge: apAge.total, trend, overdue, overdueTotal, billsDue, projects, filings, alerts, low };
}


/* ---- Cost centers: a tag on every entry saying which part of the business it belongs to ---- */
function checkCc(s, id, loose) { if (!id) return ''; const x = (s.costCenters || []).find(c => c.id === id); if (!x) throw new Error('That cost center does not exist.'); if (x.active === false && !loose) throw new Error(x.name + ' is not in use. Choose another cost center.'); return x.id; }
function ccName(s, id) { const x = (s.costCenters || []).find(c => c.id === id); return x ? x.name : id ? 'Unknown' : 'Not assigned'; }
function saveCostCenter(s, a) {
  const name = (a.name || '').trim(); if (!name) throw new Error('Enter the cost center name.'); if (name.length > 50) throw new Error('That name is too long.');
  s.costCenters = s.costCenters || []; if (s.costCenters.some(x => x.id !== a.id && x.name.toLowerCase() === name.toLowerCase())) throw new Error('A cost center called ' + name + ' already exists.');
  if (a.id) { const x = s.costCenters.find(c => c.id === a.id); if (!x) throw new Error('Cost center not found.'); x.name = name; x.active = a.active !== false; return x; }
  s.seq.cc = (s.seq.cc || 0) + 1; const x = { id: 'c' + s.seq.cc, name, active: true }; s.costCenters.push(x); return x;
}
/* profit by cost center; a line's own cost center wins over its entry's */
function costCenterReport(s, from, to) {
  const by = new Map(); const get = id => { let r = by.get(id); if (!r) { r = { id, name: ccName(s, id), revenue: 0, cost: 0, expenses: 0 }; by.set(id, r); } return r; };
  s.entries.forEach(e => { if ((from && e.date < from) || (to && e.date > to)) return; e.lines.forEach(l => {
    const a = acctById(s, l.acct); if (!a || (a.type !== 'revenue' && a.type !== 'expense')) return; const r = get(l.cc || e.cc || '');
    if (a.type === 'revenue') r.revenue += l.credit - l.debit; else if (expenseGroup(a) === 'cost') r.cost += l.debit - l.credit; else r.expenses += l.debit - l.credit; }); });
  (s.costCenters || []).forEach(x => get(x.id));
  const rows = Array.from(by.values()).map(r => Object.assign(r, { profit: r.revenue - r.cost - r.expenses })).filter(r => r.id || r.revenue || r.cost || r.expenses).sort((a, b) => (a.id ? 0 : 1) - (b.id ? 0 : 1) || b.revenue - a.revenue);
  const total = rows.reduce((t, r) => ({ revenue: t.revenue + r.revenue, cost: t.cost + r.cost, expenses: t.expenses + r.expenses, profit: t.profit + r.profit }), { revenue: 0, cost: 0, expenses: 0, profit: 0 });
  return { rows, total };
}

/* ---- Projects: a record for each job, and everything that belongs to it in one place ---- */
const PROJECT_STATUS = { active: 'In progress', hold: 'On hold', done: 'Completed', cancelled: 'Cancelled' };
function saveProject(s, a) {
  s.projects = s.projects || []; const name = (a.name || '').trim(); if (!name) throw new Error('Enter the project name.'); if (name.length > 100) throw new Error('That name is too long.');
  if (a.start && !validDate(a.start)) throw new Error('Enter a valid start date.'); if (a.end && !validDate(a.end)) throw new Error('Enter a valid end date.'); if (a.start && a.end && a.end < a.start) throw new Error('The end date is before the start date.');
  const status = PROJECT_STATUS[a.status] ? a.status : 'active';
  if (s.projects.some(x => x.id !== a.id && x.name.toLowerCase() === name.toLowerCase())) throw new Error('A project called ' + name + ' already exists.');
  const f = { name, customer: (a.customer || '').trim().slice(0, 150), status, start: a.start || '', end: a.end || '', manager: (a.manager || '').trim().slice(0, 80), notes: (a.notes || '').trim().slice(0, 500) };
  if (a.id) {
    const x = s.projects.find(p => p.id === a.id); if (!x) throw new Error('Project not found.');
    if (x.name !== name) { const old = x.name; s.entries.forEach(e => { if (e.project === old) e.project = name; }); s.docs.forEach(d => { if (d.project === old) d.project = name; }); s.orders.forEach(o => { if (o.project === old) o.project = name; });
      const b = s.settings.budgets || {}; if (b[old]) { b[name] = b[old]; delete b[old]; } }
    Object.assign(x, f); return x;
  }
  s.seq.proj = (s.seq.proj || 0) + 1; const x = Object.assign({ id: 'p' + s.seq.proj }, f); s.projects.push(x); return x;
}
/* ---- Project tracker: tasks under a project, with owner, dates, status, priority, one level of subtasks and one predecessor ---- */
const TASK_STATUS = { todo: 'To do', doing: 'In progress', review: 'In review', done: 'Done' };
const TASK_PRIORITY = { low: 'Low', normal: 'Normal', high: 'High' };
function saveTask(s, a) {
  s.tasks = s.tasks || [];
  const proj = (s.projects || []).find(p => p.id === a.projectId); if (!proj) throw new Error('Choose a project for this task.');
  const title = String(a.title || '').trim(); if (!title) throw new Error('Enter the task name.'); if (title.length > 200) throw new Error('That task name is too long.');
  if (a.start && !validDate(a.start)) throw new Error('Enter a valid start date.'); if (a.due && !validDate(a.due)) throw new Error('Enter a valid due date.');
  if (a.start && a.due && a.due < a.start) throw new Error('The due date is before the start date.');
  const status = TASK_STATUS[a.status] ? a.status : 'todo', priority = TASK_PRIORITY[a.priority] ? a.priority : 'normal';
  const x = a.id ? s.tasks.find(t => t.id === a.id) : null; if (a.id && !x) throw new Error('Task not found.');
  let parentId = String(a.parentId || '');
  if (parentId) {
    const par = s.tasks.find(t => t.id === parentId);
    if (!par || par.projectId !== proj.id) throw new Error('The parent task must be in the same project.');
    if (par.parentId) throw new Error('A subtask cannot have its own subtasks. Pick a main task as the parent.');
    if (x && x.id === parentId) throw new Error('A task cannot be its own parent.');
    if (x && s.tasks.some(t => t.parentId === x.id)) throw new Error('This task has subtasks, so it cannot become a subtask itself.');
  }
  let after = String(a.after || '');
  if (after) {
    const pre = s.tasks.find(t => t.id === after);
    if (!pre || pre.projectId !== proj.id) throw new Error('The task it follows must be in the same project.');
    if (x) { if (x.id === after) throw new Error('A task cannot follow itself.'); const seen = new Set([x.id]); let cur = pre; while (cur) { if (seen.has(cur.id)) throw new Error('That would make the tasks follow each other in a circle.'); seen.add(cur.id); cur = cur.after ? s.tasks.find(t => t.id === cur.after) : null; } }
  }
  const f = { projectId: proj.id, parentId, title, notes: String(a.notes || '').trim().slice(0, 1000), assignee: String(a.assignee || '').trim().slice(0, 40), status, priority, start: a.start || '', due: a.due || '', after };
  if (x) { Object.assign(x, f); return x; }
  s.seq.task = (s.seq.task || 0) + 1; const t = Object.assign({ id: 'k' + s.seq.task }, f); s.tasks.push(t); return t;
}
function setTaskStatus(s, id, status) {
  const t = (s.tasks || []).find(x => x.id === id); if (!t) throw new Error('Task not found.'); if (!TASK_STATUS[status]) throw new Error('Choose a status.');
  t.status = status; return t;
}
function deleteTask(s, id) {
  const t = (s.tasks || []).find(x => x.id === id); if (!t) throw new Error('Task not found.');
  const gone = new Set([id].concat(s.tasks.filter(x => x.parentId === id).map(x => x.id)));
  s.tasks = s.tasks.filter(x => !gone.has(x.id)); s.tasks.forEach(x => { if (gone.has(x.after)) x.after = ''; });
  return t;
}
function projectTasks(s, projectId) {
  const all = (s.tasks || []).filter(t => t.projectId === projectId), tops = all.filter(t => !t.parentId);
  const key = t => (t.start || t.due || '9999') + t.id.padStart(6, '0');
  tops.sort((a, b) => key(a).localeCompare(key(b)));
  const out = []; tops.forEach(t => { out.push(t); all.filter(c => c.parentId === t.id).sort((a, b) => key(a).localeCompare(key(b))).forEach(c => out.push(c)); });
  const done = all.filter(t => t.status === 'done').length;
  return { list: out, total: all.length, done, pct: all.length ? Math.round(done * 100 / all.length) : 0 };
}
function projectList(s) {
  const reg = new Map((s.projects || []).map(p => [p.name, p])); const names = new Set(projectNames(s).concat(Array.from(reg.keys()), Object.keys(s.settings.budgets || {})));
  const bud = new Map(budgetReport(s).map(r => [r.project, r]));
  return Array.from(names).sort().map(n => { const b = bud.get(n) || {}; const meta = reg.get(n) || null; const docs = s.docs.filter(d => d.project === n && !d.void);
    const inv = docs.filter(d => d.kind === 'invoice');
    return { name: n, meta, registered: !!meta, status: meta ? meta.status : 'active', revenue: b.revenue || 0, cost: b.cost || 0, margin: b.margin || 0, budgetRevenue: b.budgetRevenue || 0, budgetCost: b.budgetCost || 0, costUsed: b.costUsed === undefined ? null : b.costUsed, billed: inv.reduce((x, d) => x + d.total, 0), outstanding: inv.reduce((x, d) => x + docBalance(d), 0) }; });
}
function projectDetail(s, name) {
  const meta = (s.projects || []).find(p => p.name === name) || null, bud = budgetReport(s).find(r => r.project === name) || { budgetRevenue: 0, budgetCost: 0, revenue: 0, cost: 0, margin: 0, costUsed: null };
  const docs = s.docs.filter(d => d.project === name).sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number));
  const orders = s.orders.filter(o => o.project === name).sort((a, b) => a.date.localeCompare(b.date));
  const live = docs.filter(d => !d.void), invoices = live.filter(d => d.kind === 'invoice'), bills = live.filter(d => d.kind === 'bill');
  const entries = s.entries.filter(e => e.project === name).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id, undefined, { numeric: true }));
  const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
  const dep = s.accounts.find(a => a.code === (s.settings.defaults || {}).deposits) || null; let held = 0; if (dep) entries.forEach(e => e.lines.forEach(l => { if (l.acct === dep.id) held += l.credit - l.debit; }));
  const p = projectProfit(s, null, null).rows.find(r => r.project === name) || { revenue: 0, cost: 0, expenses: 0, profit: 0 };
  const quotes = orders.filter(o => o.kind === 'quote' && o.status !== 'declined');
  const totals = {
    quoted: sum(quotes, o => o.total), invoiced: sum(invoices, d => d.total), collected: sum(invoices, d => d.paid), credited: sum(invoices, d => d.credited || 0), outstanding: sum(invoices, d => docBalance(d)), depositsHeld: held,
    billed: sum(bills, d => d.total), billsPaid: sum(bills, d => d.paid), billsOutstanding: sum(bills, d => docBalance(d)),
    revenue: p.revenue, cost: p.cost, expenses: p.expenses, profit: p.profit, margin: p.revenue ? Math.round(p.profit * 1000 / p.revenue) / 10 : null,
  };
  const byCc = new Map(); entries.forEach(e => e.lines.forEach(l => { const a = acctById(s, l.acct); if (!a || (a.type !== 'revenue' && a.type !== 'expense')) return; const id = l.cc || e.cc || '', r = byCc.get(id) || { id, name: ccName(s, id), revenue: 0, cost: 0, expenses: 0 }; if (a.type === 'revenue') r.revenue += l.credit - l.debit; else if (expenseGroup(a) === 'cost') r.cost += l.debit - l.credit; else r.expenses += l.debit - l.credit; byCc.set(id, r); }));
  const tl = [];
  orders.forEach(o => tl.push({ date: o.date, type: { quote: 'Quotation', so: 'Sales order', jo: 'Job order', po: 'Purchase order' }[o.kind] || 'Delivery receipt', ref: o.number, party: o.party, amount: o.kind === 'dr' ? 0 : o.total, status: o.status, group: o.kind === 'po' ? 'purchases' : 'sales', id: o.id, src: 'order' }));
  docs.forEach(d => { tl.push({ date: d.date, type: d.kind === 'invoice' ? 'Invoice' : 'Bill', ref: d.number, party: d.party, amount: d.total, status: d.void ? 'void' : docStatus(s, d, isoDate(new Date())), group: d.kind === 'invoice' ? 'sales' : 'purchases', id: d.id, src: 'doc', balance: d.void ? 0 : docBalance(d) });
    d.payments.forEach(pm => tl.push({ date: pm.date, type: d.kind === 'invoice' ? 'Payment received' : 'Payment made', ref: pm.ref || d.number, party: d.party, amount: pm.amount, status: '', group: 'payments', src: 'pay' }));
    (d.credits || []).forEach(k => tl.push({ date: k.date, type: d.kind === 'invoice' ? 'Credit note' : 'Supplier credit', ref: k.no, party: d.party, amount: k.amount, status: '', group: d.kind === 'invoice' ? 'sales' : 'purchases', src: 'credit' })); });
  entries.filter(e => !e.docId).forEach(e => tl.push({ date: e.date, type: ({ deposit: 'Down payment', payroll: 'Payroll', stock: 'Stock entry', manual: 'Journal entry' })[e.source] || 'Journal entry', ref: e.no, party: e.memo, amount: e.lines.reduce((n, l) => n + l.debit, 0), status: '', group: e.source === 'deposit' ? 'payments' : 'expenses', id: e.id, src: 'entry' }));
  tl.sort((a, b) => a.date.localeCompare(b.date));
  const issued = s.moves.filter(m => m.kind === 'invoice' && docs.some(d => d.id === m.docId)).map(m => { const it = s.items.find(i => i.id === m.item), d = docs.find(x => x.id === m.docId); return { date: m.date, item: it ? it.name : m.item, qty: -m.qty, cost: -m.value, doc: d ? d.number : '', tn: m.tn || '' }; });
  return { name, meta, budget: bud, totals, timeline: tl, byCc: Array.from(byCc.values()), issued, files: s.attach.filter(a => (a.ref === 'doc' && docs.some(d => d.id === a.rid)) || (a.ref === 'order' && orders.some(o => o.id === a.rid))) };
}

/* ---- Delivery receipts: record what was delivered against an invoice (stock already left when it was invoiced) ---- */
function deliveredQty(s, invoiceId, idx) { return s.orders.filter(o => o.kind === 'dr' && o.invoiceId === invoiceId && o.status !== 'cancelled').reduce((n, o) => n + (o.lines.find(l => l.i === idx) || { qty: 0 }).qty, 0); }
function createDelivery(s, p) {
  const d = s.docs.find(x => x.id === p.invoiceId && x.kind === 'invoice'); if (!d || d.void) throw new Error('Choose an invoice.');
  if (!validDate(p.date)) throw new Error('Enter a valid date.');
  const lines = (p.lines || []).map(x => ({ i: Number(x.index), qty: q3(Number(x.qty) || 0) })).filter(x => x.qty > 0).map(x => {
    const l = d.lines[x.i]; if (!l) throw new Error('Line not found.');
    const left = q3(l.qty - deliveredQty(s, d.id, x.i)); if (x.qty > left + 1e-9) throw new Error('Line ' + (x.i + 1) + ': only ' + left + ' left to deliver.');
    return { i: x.i, itemId: l.itemId, desc: l.desc, qty: x.qty, unit: l.unit || '' };
  });
  if (!lines.length) throw new Error('Choose at least one line and a quantity to deliver.');
  s.seq.order = (s.seq.order || 0) + 1;
  const o = { id: 'o' + s.seq.order, kind: 'dr', number: nextNo(s, 'dr', 'DR'), status: 'out', invoiceId: d.id, invoiceNo: d.number, party: d.party, partyId: d.partyId, tin: d.tin, date: p.date, project: d.project, cc: d.cc, deliverTo: (p.deliverTo || '').trim(), driver: (p.driver || '').trim(), notes: (p.notes || '').trim(), lines, receivedBy: '', receivedDate: '' };
  s.orders.push(o); return o;
}

/* ---- Landed cost: add freight, duties and brokerage to the cost of the stock from a supplier bill ---- */
function landedCost(s, p) {
  const bill = s.docs.find(x => x.id === p.billId && x.kind === 'bill'); if (!bill || bill.void) throw new Error('Choose a supplier bill.');
  if (!validDate(p.date)) throw new Error('Enter a valid date.');
  const amount = Math.round(Number(p.amount) || 0); if (!(amount > 0)) throw new Error('Enter the cost to add.');
  const src = acctById(s, p.account); if (!src || !['expense', 'asset'].includes(src.type) || controlIds(s).includes(src.id)) throw new Error('Choose the expense account the cost was recorded in.');
  const stockLines = bill.lines.filter(l => l.itemId); if (!stockLines.length) throw new Error('That bill has no stock items.');
  const per = new Map(); stockLines.forEach(l => { const x = per.get(l.itemId) || { qty: 0, net: 0 }; x.qty += l.qty; x.net += l.net; per.set(l.itemId, x); });
  const by = p.basis === 'qty' ? 'qty' : 'net'; const tot = Array.from(per.values()).reduce((n, x) => n + x[by], 0); let left = amount; const ids = Array.from(per.keys()); const shares = [];
  ids.forEach((id, k) => { const sh = k === ids.length - 1 ? left : rnd(amount * per.get(id)[by] / tot); left -= sh; shares.push([id, sh]); });
  shares.forEach(([id, sh]) => { if (stockOf(s, id).qty <= 0) { const it = s.items.find(x => x.id === id); throw new Error((it ? it.name : 'An item') + ' has none left on hand, so cost cannot be added to it.'); } });
  const inv = dAcct(s, 'inventory');
  const e = postEntry(s, { date: p.date, memo: (p.memo || '').trim() || ('Landed cost added to stock from ' + bill.number), project: bill.project, cc: bill.cc, lines: [{ acct: inv.id, debit: amount, credit: 0 }, { acct: src.id, debit: 0, credit: amount }], source: 'stock', docId: bill.id });
  shares.forEach(([id, sh]) => addMove(s, { date: p.date, item: id, qty: 0, value: sh, docId: bill.id, entryId: e.id, kind: 'landed' }));
  return e;
}

/* ---- Bank reconciliation ---- */
function clearedKeys(s) { const k = new Set(); (s.recons || []).forEach(r => r.keys.forEach(x => k.add(x))); return k; }
function bankLines(s, acctId) {
  const done = clearedKeys(s), rows = [];
  s.entries.forEach(e => e.lines.forEach((l, i) => { if (l.acct === acctId && !done.has(e.id + ':' + i)) rows.push({ key: e.id + ':' + i, entry: e, date: e.date, debit: l.debit, credit: l.credit }); }));
  return rows.sort((a, b) => a.date.localeCompare(b.date) || a.entry.id.localeCompare(b.entry.id, undefined, { numeric: true }));
}
function reconBalance(s, acctId, extraKeys) {
  const keys = clearedKeys(s); (extraKeys || []).forEach(k => keys.add(k)); let b = 0;
  s.entries.forEach(e => e.lines.forEach((l, i) => { if (l.acct === acctId && keys.has(e.id + ':' + i)) b += l.debit - l.credit; })); return b;
}
function saveRecon(s, p) {
  const a = acctById(s, p.account); if (!a || a.type !== 'asset' || !/^10/.test(a.code)) throw new Error('Choose a cash or bank account.');
  if (!validDate(p.date)) throw new Error('Enter the statement date.');
  const stmt = Math.round(Number(p.statementBalance)); if (!Number.isFinite(stmt)) throw new Error('Enter the ending balance shown on the statement.');
  const keys = Array.from(new Set(p.keys || [])); const avail = new Map(bankLines(s, a.id).map(r => [r.key, r]));
  keys.forEach(k => { const r = avail.get(k); if (!r) throw new Error('One of the ticked lines is not available to clear.'); if (r.date > p.date) throw new Error('A ticked line is dated after the statement date.'); });
  const diff = stmt - reconBalance(s, a.id, keys);
  if (diff !== 0) throw new Error('Not reconciled yet: the statement and the ticked lines differ by ' + (diff / 100).toFixed(2) + '.');
  s.seq.recon = (s.seq.recon || 0) + 1;
  const r = { id: 'b' + s.seq.recon, account: a.id, date: p.date, statementBalance: stmt, keys }; s.recons.push(r); return r;
}
function deleteRecon(s, id) {
  const r = (s.recons || []).find(x => x.id === id); if (!r) throw new Error('Reconciliation not found.');
  if ((s.recons || []).some(x => x.account === r.account && x.date > r.date || (x.account === r.account && x.date === r.date && x.id > r.id))) throw new Error('Only the latest reconciliation of an account can be undone.');
  s.recons = s.recons.filter(x => x.id !== id); return r;
}

/* ===== Phase 3: period close, numbering, reorder, budgets, cash flow, comparisons, BIR schedules ===== */
function setLockDate(s, date) {
  if (date && !validDate(date)) throw new Error('Enter a valid date.');
  const latest = s.entries.reduce((m, e) => e.date > m ? e.date : m, '');
  if (date && date > isoDate(new Date())) throw new Error('You can only close periods that have already ended.');
  s.settings.lockDate = date || ''; return s.settings.lockDate;
}
function setNumbering(s, p) {
  const keys = Object.keys(DEFAULT_PREFIXES); const sk = k => k === 'invoice' ? 'inv' : k;
  s.settings.prefixes = Object.assign({}, DEFAULT_PREFIXES, s.settings.prefixes || {});
  keys.forEach(k => {
    const pre = ((p.prefixes || {})[k] || '').trim();
    if (pre) { if (!/^[A-Za-z0-9]{1,8}$/.test(pre)) throw new Error('Prefixes use 1 to 8 letters or digits.'); s.settings.prefixes[k] = pre.toUpperCase(); }
    const nx = (p.next || {})[k]; if (nx !== undefined && nx !== '' && nx !== null) {
      const n = Math.floor(Number(nx)); if (!(n >= 1)) throw new Error('Next number must be 1 or more.');
      if (n - 1 < (s.seq[sk(k)] || 0)) throw new Error('The next ' + k + ' number cannot go back below ' + ((s.seq[sk(k)] || 0) + 1) + '.');
      s.seq[sk(k)] = n - 1;
    }
  });
  return s.settings.prefixes;
}
function lowStock(s) {
  return s.items.filter(i => i.active && i.reorder > 0).map(i => ({ item: i, qty: stockOf(s, i.id).qty })).filter(r => r.qty <= r.item.reorder).sort((a, b) => (a.qty / a.item.reorder) - (b.qty / b.item.reorder));
}
function setBudget(s, p) {
  const name = (p.project || '').trim(); if (!name) throw new Error('Enter the project name.');
  const revenue = Math.round(Number(p.revenue) || 0), cost = Math.round(Number(p.cost) || 0); if (revenue < 0 || cost < 0) throw new Error('Budgets cannot be negative.');
  s.settings.budgets = s.settings.budgets || {};
  if (!revenue && !cost) delete s.settings.budgets[name]; else s.settings.budgets[name] = { revenue, cost, note: (p.note || '').trim() };
  return name;
}
function budgetReport(s) {
  const bud = s.settings.budgets || {}; const names = new Set(projectNames(s).concat(Object.keys(bud)));
  const act = new Map(projectProfit(s, null, null).rows.map(r => [r.project, r]));
  return Array.from(names).sort().map(n => { const b = bud[n] || { revenue: 0, cost: 0 }, a = act.get(n) || { revenue: 0, cost: 0, expenses: 0 }; const cost = a.cost + a.expenses;
    return { project: n, budgetRevenue: b.revenue, budgetCost: b.cost, note: b.note || '', revenue: a.revenue, cost, margin: a.revenue - cost, costUsed: b.cost ? Math.round(cost * 1000 / b.cost) / 10 : null, revenueDone: b.revenue ? Math.round(a.revenue * 1000 / b.revenue) / 10 : null }; });
}
function projectStatement(s, project) {
  const invoices = s.docs.filter(d => d.kind === 'invoice' && !d.void && d.project === project).sort((a, b) => a.date.localeCompare(b.date)).map(d => ({ doc: d, paid: d.paid, credited: d.credited || 0, balance: docBalance(d) }));
  const dep = acctByCode(s, s.settings.defaults.deposits); let held = 0;
  if (dep) s.entries.forEach(e => { if (e.project === project) e.lines.forEach(l => { if (l.acct === dep.id) held += l.credit - l.debit; }); });
  const total = invoices.reduce((n, r) => n + r.doc.total, 0), balance = invoices.reduce((n, r) => n + r.balance, 0);
  return { project, invoices, total, paid: invoices.reduce((n, r) => n + r.paid, 0), credited: invoices.reduce((n, r) => n + r.credited, 0), balance, depositsHeld: held };
}
function cashAccountIds(s) { return s.accounts.filter(a => a.type === 'asset' && /^10/.test(a.code)).map(a => a.id); }
function cfGroup(s, a) {
  const d = s.settings.defaults, code = a.code;
  if (a.type === 'equity' || code === '2400') return ['fin', 'Owners and lenders'];
  if (/^14/.test(code) || code === '1500') return ['inv', 'Equipment and deposits'];
  if (['ar', 'outputVat', 'deposits', 'cwt'].some(k => d[k] === code) || a.type === 'revenue' || code === '2110') return ['op', 'Customers'];
  if (['empAdvances', 'whtComp', 'salariesPayable', 'sss', 'phic', 'hdmf', 'empLoans', 'salaries', 'allowances', 'thirteenth', 'erContrib'].some(k => d[k] === code)) return ['op', 'Payroll and government contributions'];
  if (['ap', 'inventory', 'inputVat', 'ewt', 'cogs', 'adjust'].some(k => d[k] === code) || a.type === 'expense' || code === '2010') return ['op', 'Suppliers and operating expenses'];
  return ['op', 'Other operating'];
}
function cashFlow(s, from, to) {
  const cash = new Set(cashAccountIds(s)); const sections = { op: { label: 'Operating activities', groups: new Map(), total: 0 }, inv: { label: 'Investing activities', groups: new Map(), total: 0 }, fin: { label: 'Financing activities', groups: new Map(), total: 0 } };
  let opening = 0, net = 0, closing = 0;
  s.entries.forEach(e => {
    const cd = e.lines.reduce((n, l) => cash.has(l.acct) ? n + l.debit - l.credit : n, 0);
    if (to && e.date > to) return; closing += cd;
    if (from && e.date < from) { opening += cd; return; }
    if (cd === 0 && !e.lines.some(l => cash.has(l.acct))) return;
    e.lines.forEach(l => { if (cash.has(l.acct)) return; const amt = -(l.debit - l.credit); if (!amt) return; const a = acctById(s, l.acct); const [sec, label] = cfGroup(s, a);
      const g = sections[sec].groups.get(label) || { label, amount: 0, items: new Map() }; g.amount += amt; g.items.set(a.id, (g.items.get(a.id) || 0) + amt); sections[sec].groups.set(label, g); sections[sec].total += amt; net += amt; });
  });
  const out = {}; Object.keys(sections).forEach(k => { out[k] = { label: sections[k].label, total: sections[k].total, groups: Array.from(sections[k].groups.values()).filter(g => g.amount !== 0).map(g => ({ label: g.label, amount: g.amount, items: Array.from(g.items.entries()).filter(x => x[1]).map(([id, amount]) => ({ acct: acctById(s, id), amount })) })) }; });
  return { opening, net, closing: opening + net, ledgerClosing: closing, ok: opening + net === closing, sections: out };
}
function priorRange(from, to, mode) {
  if (mode === 'year') { const y = d => (Number(d.slice(0, 4)) - 1) + d.slice(4); return { from: y(from), to: y(to) }; }
  const len = daysBetween(from, to) + 1; return { from: addDays(from, -len), to: addDays(from, -1) };
}
function incomeCompare(s, from, to, mode) {
  const pr = priorRange(from, to, mode), cur = incomeStatement(s, from, to), prev = incomeStatement(s, pr.from, pr.to);
  const merge = k => { const m = new Map(); cur[k].forEach(x => m.set(x.acct.id, { acct: x.acct, cur: x.amount, prev: 0 })); prev[k].forEach(x => { const r = m.get(x.acct.id) || { acct: x.acct, cur: 0, prev: 0 }; r.prev = x.amount; m.set(x.acct.id, r); }); return Array.from(m.values()).sort((a, b) => a.acct.code.localeCompare(b.acct.code)); };
  return { prior: pr, cur, prev, revenue: merge('revenue'), cost: merge('cost'), opex: merge('opex'), other: merge('other') };
}
function monthRanges(from, to) {
  const out = []; let [y, m] = from.slice(0, 7).split('-').map(Number); const end = to.slice(0, 7);
  while (true) { const key = y + '-' + String(m).padStart(2, '0'); if (key > end) break; const last = new Date(y, m, 0).getDate(); out.push({ key, from: key + '-01', to: key + '-' + String(last).padStart(2, '0') }); m++; if (m > 12) { m = 1; y++; } if (out.length > 60) break; }
  return out;
}
function monthlyTax(s, from, to) {
  return monthRanges(from, to).map(r => { const v = vatSummary(s, r.from, r.to), w = withholdingSchedules(s, r.from, r.to);
    return { month: r.key, vatable: v.out.vatable, zero: v.out.zero, exempt: v.out.exempt, outVat: v.out.vat, inVat: v.inp.vat, net: v.net, ewt: w.totalEwt, cwt: w.totalCwt, sales: v.out.total, purchases: v.inp.total }; });
}
function slsp(s, kind, from, to) {
  const inR = x => (!from || x >= from) && (!to || x <= to); const by = new Map();
  const get = d => { const k = d.partyId || d.party; let r = by.get(k); if (!r) { const pt = s.parties.find(p => p.id === d.partyId) || {}; r = { party: d.party, tin: d.tin || pt.tin || '', address: pt.address || '', gross: 0, exempt: 0, zero: 0, taxable: 0, vat: 0 }; by.set(k, r); } return r; };
  s.docs.filter(d => d.kind === kind && !d.void).forEach(d => {
    if (inR(d.date)) { const r = get(d); r.taxable += d.vatable; r.zero += d.zero; r.exempt += d.exempt; r.vat += d.vat; r.gross += d.total; }
    (d.credits || []).forEach(k => { if (inR(k.date)) { const r = get(d); r.taxable -= k.vatable; r.zero -= k.zero; r.exempt -= k.exempt; r.vat -= k.vat; r.gross -= k.vatable + k.zero + k.exempt + k.vat; } });
  });
  return Array.from(by.values()).filter(r => r.gross !== 0).sort((a, b) => a.party.localeCompare(b.party));
}
function certs2307(s, from, to) {
  const w = withholdingSchedules(s, from, to); const by = new Map();
  w.ewt.forEach(x => { const r = by.get(x.party) || { party: x.party, tin: x.tin, address: (s.parties.find(p => p.name === x.party) || {}).address || '', rows: [], base: 0, tax: 0 }; r.rows.push(x); r.base += x.base; r.tax += x.amount; by.set(x.party, r); });
  return Array.from(by.values()).sort((a, b) => a.party.localeCompare(b.party));
}

/* ---- Sample data: a made-up acoustic materials business, so every screen has something to show ---- */
function buildExample(today) {
  const s = newState({ name: 'TCN Interior Solution, Inc.' });
  s.example = true;
  const A = c => acctByCode(s, c).id; const day = n => addDays(today, -n);
  const je = (d, memo, lines, project) => postEntry(s, { date: day(d), memo, project, lines: lines.map(([c, dr, cr]) => ({ acct: A(c), debit: toCents(dr), credit: toCents(cr) })) });
  je(150, 'Capital stock subscription paid', [['1020', 3000000, 0], ['3000', 0, 3000000]]);
  je(148, 'Delivery and installation tools', [['1420', 180000, 0], ['1020', 0, 180000]]);
  je(147, 'Office furniture', [['1400', 120000, 0], ['1020', 0, 120000]]);
  const item = (sku, name, brand, unit, price, acct) => saveItem(s, { sku, name, brand, unit, price: toCents(price), account: A(acct) });
  const panel = item('TP-PAN-12', 'Acoustic panel 12mm, 2400 x 1200', 'Techpanel', 'pc', 4200, '4000');
  const felt = item('TP-FELT-9', 'Damping felt 9mm', 'Techpanel', 'sqm', 950, '4000');
  const wall = item('BW-FIN-01', 'Acoustic wall finish', 'BASWA acoustic', 'sqm', 3400, '4000');
  const pod2 = item('SB-POD-2', 'Silence booth, 2-person', 'Soundbox', 'unit', 285000, '4010');
  const pod4 = item('SB-POD-4', 'Silence booth, 4-person', 'Soundbox', 'unit', 520000, '4010');
  const bill = (d, due, party, tin, lines, ewtRate, ref, project) => createDoc(s, { kind: 'bill', allowDup: true, party, tin, date: day(d), due: day(d - due), ref, project, ewtRate, items: lines.map(l => Object.assign({ vat: 'vat' }, l, { price: toCents(l.price) })) });
  const inv = (d, due, party, tin, lines, project) => createDoc(s, { kind: 'invoice', allowDup: true, party, tin, date: day(d), due: day(d - due), project, items: lines.map(l => Object.assign({ vat: 'vat' }, l, { price: toCents(l.price) })) });
  const b1 = bill(120, 45, 'Techpanel (supplier)', '', [{ itemId: panel.id, qty: 120, price: 2600 }, { itemId: felt.id, qty: 200, price: 520 }], 1, 'TP-2026-0412');
  const b2 = bill(118, 45, 'Soundbox (supplier)', '', [{ itemId: pod2.id, qty: 4, price: 175000 }, { itemId: pod4.id, qty: 3, price: 330000 }], 1, 'SBX-9921');
  const b3 = bill(100, 30, 'BASWA acoustic (supplier)', '', [{ itemId: wall.id, qty: 150, price: 2100 }], 1, 'BA-77120');
  const b4 = bill(20, 30, 'Pacific Freight & Brokerage', '', [{ desc: 'Freight, duties and brokerage', account: A('5100'), qty: 1, price: 64000 }], 2, 'PFB-3310');
  const b5 = bill(12, 15, 'Makati Office Leasing', '', [{ desc: 'Showroom rent, November', account: A('6100'), qty: 1, price: 45000 }], 5, 'ML-1182');
  const b6 = bill(9, 30, 'Dizon Installation Crew', '', [{ desc: 'Installation labor', account: A('5200'), qty: 1, price: 38000 }], 2, 'DIC-204', 'BGC Co-working Fit-out');
  const dep = receiveDeposit(s, { date: day(95), party: 'Northpoint Co-working', amount: toCents(250000), account: A('1020'), project: 'BGC Co-working Fit-out', ref: 'DP-1' });
  void dep;
  const i1 = inv(90, 30, 'Northpoint Co-working', '', [{ itemId: pod4.id, qty: 1, price: 520000 }, { itemId: pod2.id, qty: 1, price: 285000 }, { desc: 'Installation and commissioning', account: A('4100'), qty: 1, price: 60000 }], 'BGC Co-working Fit-out');
  const i2 = inv(70, 30, 'Santos Architects', '', [{ itemId: panel.id, qty: 40, price: 4200 }, { itemId: felt.id, qty: 60, price: 950 }], 'Santos Residence');
  const i3 = inv(55, 30, 'Reyes Studio', '', [{ itemId: wall.id, qty: 60, price: 3400 }, { desc: 'Application labor', account: A('4100'), qty: 1, price: 36000 }], 'Reyes Podcast Studio');
  const i4 = inv(30, 30, 'Lim & Co. Law Offices', '', [{ itemId: pod2.id, qty: 1, price: 285000 }], 'Lim Law Office Pods');
  const i5 = inv(10, 30, 'Santos Architects', '', [{ itemId: panel.id, qty: 30, price: 4200 }], 'Santos Residence');
  const pay = (d, doc, applied, cwtRate) => recordPayment(s, doc.id, { date: day(d), amount: applied, cwt: cwtRate ? rnd(applied * (doc.vatable + doc.zero + doc.exempt) / doc.total * cwtRate / 100) : 0, account: A('1020') });
  pay(85, i1, i1.total - 250000 * 100, 1); /* down payment applied below */
  recordPayment(s, i1.id, { date: day(85), amount: 250000 * 100, cwt: 0, account: A('2020') });
  pay(40, i2, i2.total, 1);
  pay(20, i3, Math.round(i3.total / 2), 2);
  pay(5, i4, i4.total, 1);
  recordPayment(s, b1.id, { date: day(80), amount: docBalance(b1), account: A('1020') });
  recordPayment(s, b2.id, { date: day(75), amount: docBalance(b2), account: A('1020') });
  recordPayment(s, b3.id, { date: day(65), amount: docBalance(b3), account: A('1020') });
  recordPayment(s, b5.id, { date: day(8), amount: docBalance(b5), account: A('1020') });
  void b4; void b6; void i5;
  [[110, 'Showroom rent, August'], [80, 'Showroom rent, September'], [50, 'Showroom rent, October']].forEach(([d, m]) => je(d, m, [['6100', 45000, 0], ['1020', 0, 45000]]));
  je(60, 'Meralco and internet, October', [['6200', 14200, 0], ['1020', 0, 14200]]);
  je(40, 'Sound Solution seminar: venue and materials', [['6400', 28500, 0], ['1020', 0, 28500]]);
  je(25, 'Delivery fuel and tolls', [['6600', 9800, 0], ['1020', 0, 9800]]);
  je(15, 'Bank charges', [['6800', 650, 0], ['1020', 0, 650]]);
  adjustStock(s, { date: day(14), itemId: felt.id, qty: -2, account: A('5300'), memo: 'Damaged felt rolls written off' });
  // phase 2 samples: an open quotation, a purchase order, a delivery receipt and a credit note
  saveOrder(s, { kind: 'quote', party: 'Reyes Studio', date: day(3), due: addDays(today, 27), project: 'Reyes Studio booth', items: [{ itemId: pod2.id, qty: 1, price: toCents(285000), vat: 'vat' }, { itemId: felt.id, qty: 20, price: toCents(950), vat: 'vat' }], notes: 'Includes delivery and installation.' });
  saveOrder(s, { kind: 'po', party: 'Techpanel', date: day(2), due: addDays(today, 14), ewtRate: 1, items: [{ itemId: panel.id, qty: 40, price: toCents(2600), vat: 'vat' }] });
  createDelivery(s, { invoiceId: i4.id, date: day(4), deliverTo: 'Client site, Ortigas', driver: 'Dizon crew', lines: [{ index: 0, qty: 1 }] });
  /* sample cost centers and project records */
  const ccSales = saveCostCenter(s, { name: 'Sales' }), ccInst = saveCostCenter(s, { name: 'Installation' }), ccAdm = saveCostCenter(s, { name: 'Administration' }); saveCostCenter(s, { name: 'Warehouse' });
  s.docs.forEach(d => { d.cc = d.project ? ccInst.id : d.kind === 'invoice' ? ccSales.id : ccAdm.id; });
  s.orders.forEach(o => { o.cc = o.project ? ccInst.id : o.kind === 'quote' ? ccSales.id : ccAdm.id; });
  s.entries.forEach(e => { const d = e.docId ? s.docs.find(x => x.id === e.docId) : null; e.cc = d ? d.cc : e.source === 'payroll' ? ccAdm.id : e.project ? ccInst.id : ''; });
  Array.from(new Set(s.docs.map(d => d.project).concat(s.orders.map(o => o.project)).filter(Boolean))).forEach(n => { const inv = s.docs.find(d => d.project === n && d.kind === 'invoice') || s.orders.find(o => o.project === n); saveProject(s, { name: n, customer: inv ? inv.party : '', status: 'active', manager: 'Project lead' }); });
  /* sample project tasks, dated around today */
  s.projects.slice(0, 2).forEach((pr, i) => {
    const D = n => addDays(today, n + i * 3), T = (o) => saveTask(s, Object.assign({ projectId: pr.id }, o));
    const a = T({ title: 'Site measurement and survey', assignee: 'sales', status: 'done', priority: 'normal', start: D(-14), due: D(-10) });
    const b = T({ title: 'Prepare and send quotation', assignee: 'sales', status: 'done', priority: 'high', start: D(-9), due: D(-5), after: a.id });
    const c = T({ title: 'Customer approval and down payment', assignee: 'accountant', status: 'doing', priority: 'high', start: D(-4), due: D(3), after: b.id });
    T({ title: 'Collect the down payment', assignee: 'accountant', status: 'doing', start: D(-2), due: D(3), parentId: c.id });
    const d = T({ title: 'Order acoustic panels from supplier', assignee: 'admin', status: 'todo', priority: 'normal', start: D(4), due: D(8), after: c.id });
    T({ title: 'Delivery to site', assignee: 'admin', status: 'todo', start: D(9), due: D(16), after: d.id });
    T({ title: 'Installation and handover', assignee: 'sales', status: 'todo', priority: 'high', start: D(17), due: D(24), after: d.id });
  });
  /* sample fixed assets, depreciated through last month */
  { const ym = ymOf(today), bank = acctByCode(s, '1020').id;
    saveAsset(s, { name: 'Panel saw and installation tool set', acct: acctByCode(s, '1420').id, cost: toCents(180000), salvage: 0, life: 36, date: ymAdd(ym, -4) + '-05', location: 'Warehouse', acquire: 'post', paidFrom: bank });
    saveAsset(s, { name: 'Delivery van', acct: acctByCode(s, '1430').id, cost: toCents(950000), salvage: toCents(100000), life: 60, date: ymAdd(ym, -6) + '-10', serial: 'NCP-2231', location: 'Pasig office', acquire: 'post', paidFrom: bank });
    saveAsset(s, { name: 'Office laptops (3)', acct: acctByCode(s, '1410').id, cost: toCents(165000), salvage: 0, life: 36, date: ymAdd(ym, -2) + '-15', location: 'Pasig office', acquire: 'post', paidFrom: bank });
    const last = monthEnd(ym) <= today ? ym : ymAdd(ym, -1); runDepreciation(s, last, today); }
  return s;
}

/* ---- Statements of account, recurring transactions, and reclassifying projects and cost centers ---- */
function statementOfAccount(s, party, kind, asOf) {
  const rows = s.docs.filter(d => d.kind === kind && d.party === party && !d.void && d.date <= asOf).map(d => {
    const paid = d.payments.filter(p => p.date <= asOf).reduce((n, p) => n + p.amount, 0), cr = (d.credits || []).filter(k => k.date <= asOf).reduce((n, k) => n + k.amount, 0);
    const balance = d.total - (d.ewt || 0) - paid - cr, late = daysBetween(d.due || d.date, asOf);
    return { id: d.id, number: d.number, date: d.date, due: d.due || '', ref: d.ref || '', project: d.project || '', total: d.total, settled: d.total - (d.ewt || 0) - balance, balance, late: Math.max(0, late), bucket: late <= 0 ? 'current' : late <= 30 ? 'd30' : late <= 60 ? 'd60' : late <= 90 ? 'd90' : 'over' };
  }).filter(r => r.balance > 0).sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number));
  const total = { current: 0, d30: 0, d60: 0, d90: 0, over: 0, all: 0 };
  rows.forEach(r => { total[r.bucket] += r.balance; total.all += r.balance; });
  return { party, kind, asOf, rows, total };
}
const RECUR_EVERY = { week: 'Every week', fortnight: 'Every 2 weeks', month: 'Every month', quarter: 'Every quarter', year: 'Every year' };
function addMonthsClamp(iso, n, anchor) {
  const [y, m] = iso.split('-').map(Number); const t = (y * 12 + (m - 1)) + n; const ny = Math.floor(t / 12), nm = t % 12;
  const last = new Date(ny, nm + 1, 0).getDate(); return isoDate(new Date(ny, nm, Math.min(anchor || 1, last)));
}
function nextOccurrence(iso, every, anchor) {
  if (every === 'week') return addDays(iso, 7); if (every === 'fortnight') return addDays(iso, 14);
  return addMonthsClamp(iso, every === 'month' ? 1 : every === 'quarter' ? 3 : 12, anchor || Number(iso.slice(8)));
}
function saveRecurring(s, a) {
  s.recurring = s.recurring || [];
  const name = (a.name || '').trim().slice(0, 80); if (!name) throw new Error('Give this repeat a name, for example "Office rent, monthly".');
  if (!RECUR_EVERY[a.every]) throw new Error('Choose how often it repeats.');
  if (!validDate(a.next)) throw new Error('Enter the date of the next one.');
  if (a.end && !validDate(a.end)) throw new Error('Enter a valid end date, or leave it blank.');
  if (a.end && a.end < a.next) throw new Error('The end date is before the next date.');
  const kind = a.kind; if (!['invoice', 'bill', 'journal'].includes(kind)) throw new Error('Unknown type.');
  const p = a.payload || {};
  if (kind === 'journal') {
    const lines = (p.lines || []).filter(l => l.acct && ((l.debit || 0) > 0 || (l.credit || 0) > 0)).map(l => ({ acct: l.acct, debit: Math.round(l.debit || 0), credit: Math.round(l.credit || 0), cc: l.cc ? checkCc(s, l.cc) : undefined }));
    const v = validateLines(s, lines); if (!v.ok) throw new Error(v.errs[0]);
    manualEntryCheck(s, lines);
    p.lines = lines; p.cc = checkCc(s, p.cc);
  } else {
    const c = calcDoc(s, Object.assign({ kind }, p), 'nostock'); if (!c.lines.length || c.total <= 0) throw new Error('This repeat has no amount.');
    if (!(p.party || '').trim()) throw new Error('Enter the ' + (kind === 'invoice' ? 'customer' : 'supplier') + ' name.');
    p.cc = checkCc(s, p.cc);
  }
  const rec = { name, kind, every: a.every, next: a.next, anchor: Number(a.next.slice(8)), end: a.end || '', dueDays: Math.max(0, Math.min(365, Math.round(Number(a.dueDays) || 0))), active: a.active !== false, payload: p };
  if (a.id) { const x = s.recurring.find(r => r.id === a.id); if (!x) throw new Error('Repeat not found.'); Object.assign(x, rec); return x; }
  s.seq.rec = (s.seq.rec || 0) + 1; const x = Object.assign({ id: 'r' + s.seq.rec, count: 0, last: '' }, rec); s.recurring.push(x); return x;
}
function deleteRecurring(s, id) { const i = (s.recurring || []).findIndex(r => r.id === id); if (i < 0) throw new Error('Repeat not found.'); s.recurring.splice(i, 1); }
function recurringDue(s, today) { return (s.recurring || []).filter(r => r.active && r.next <= today && (!r.end || r.next <= r.end)); }
function runRecurring(s, id, today) {
  const t = (s.recurring || []).find(r => r.id === id); if (!t) throw new Error('Repeat not found.');
  if (!t.active) throw new Error('This repeat is paused.');
  if (t.next > today) throw new Error('This one is not due until ' + t.next + '.');
  if (t.end && t.next > t.end) { t.active = false; throw new Error('This repeat has reached its end date.'); }
  const date = t.next; let made;
  if (t.kind === 'journal') {
    const p = t.payload; const e = postEntry(s, { date, memo: p.memo, ref: p.ref || '', project: p.project || '', cc: p.cc || '', partyId: p.partyId || '', lines: p.lines });
    made = e.no + ' ' + e.memo;
  } else {
    const d = createDoc(s, Object.assign({}, t.payload, { kind: t.kind, date, due: t.dueDays ? addDays(date, t.dueDays) : '', number: '' }));
    made = d.number + ' ' + d.party;
  }
  t.last = date; t.count = (t.count || 0) + 1; t.next = nextOccurrence(t.next, t.every, t.anchor);
  if (t.end && t.next > t.end) t.active = false;
  return made;
}
function reclassify(s, a) {
  const project = (a.project || '').trim().slice(0, 100), cc = checkCc(s, a.cc);
  let entries = [], doc = null, order = null;
  if (a.type === 'doc') { doc = s.docs.find(d => d.id === a.id); if (!doc) throw new Error('Document not found.'); entries = s.entries.filter(e => e.docId === doc.id); }
  else if (a.type === 'order') { order = s.orders.find(o => o.id === a.id); if (!order) throw new Error('Not found.'); }
  else if (a.type === 'entry') {
    const e = s.entries.find(x => x.id === a.id); if (!e) throw new Error('Entry not found.');
    if (e.docId) throw new Error('This entry belongs to an invoice or bill. Reclassify that document and its entries follow.');
    entries = [e].concat(s.entries.filter(x => x.reversalOf === e.id), e.reversalOf ? s.entries.filter(x => x.id === e.reversalOf) : []);
  } else throw new Error('Unknown record.');
  const lock = s.settings.lockDate; const bad = entries.find(e => lock && e.date <= lock);
  if (bad) throw new Error('This record has entries in a closed period (through ' + lock + '). An administrator must reopen the period first.');
  entries.forEach(e => { e.project = project; e.cc = cc; });
  if (doc) { doc.project = project; doc.cc = cc; } if (order) { order.project = project; order.cc = cc; }
  return entries.length;
}

/* ---- Fixed assets: register, monthly straight-line depreciation posted to the books, disposals ---- */
const ASSET_LIFE = { '1400': 60, '1410': 60, '1420': 36, '1430': 60 };
const ymOf = iso => iso.slice(0, 7);
const ymIdx = ym => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;
const ymAdd = (ym, n) => { const t = ymIdx(ym) + n; return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0'); };
const monthEnd = ym => isoDate(new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0));
const ymLabel = ym => ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][Number(ym.slice(5, 7)) - 1] + ' ' + ym.slice(0, 4);
function assetAccumTarget(a, k) { const base = a.cost - a.salvage, n = Math.max(0, Math.min(k, a.life)); return rnd(base * n / a.life); }
function assetMonthAmount(a, ym) { const k = ymIdx(ym) - ymIdx(ymOf(a.date)) + 1; if (k < 1 || k > a.life) return 0; return assetAccumTarget(a, k) - assetAccumTarget(a, k - 1); }
function assetAccum(a, asOfYm) { return (a.posted || []).filter(p => !asOfYm || p.ym <= asOfYm).reduce((n, p) => n + p.amount, 0); }
function assetLastYm(a) { return ymAdd(ymOf(a.date), a.life - 1); }
function assetAccts(s) {
  const ac = acctByCode(s, '1490'), ex = acctByCode(s, '6700');
  if (!ac || !ex) throw new Error('The chart of accounts needs 1490 Accumulated Depreciation and 6700 Depreciation Expense for fixed assets.');
  return { accum: ac, exp: ex };
}
function saveAsset(s, a) {
  s.assets = s.assets || []; const mk = a.id ? s.assets.find(x => x.id === a.id) : null;
  if (a.id && !mk) throw new Error('Asset not found.');
  const name = (a.name || '').trim().slice(0, 120); if (!name) throw new Error('Enter the asset name.');
  const acct = acctById(s, a.acct); if (!acct || acct.type !== 'asset' || controlIds(s).includes(acct.id) || acct.code === '1490') throw new Error('Choose the fixed asset account, for example Office Equipment.');
  const cost = Math.round(Number(a.cost) || 0), salvage = Math.round(Number(a.salvage) || 0), life = Math.round(Number(a.life) || 0);
  if (!(cost > 0)) throw new Error('Enter the cost.'); if (salvage < 0 || salvage >= cost) throw new Error('Residual value must be below the cost.');
  if (!(life >= 1 && life <= 600)) throw new Error('Useful life must be between 1 and 600 months.');
  if (!validDate(a.date)) throw new Error('Enter the date it was put into use.');
  const meta = { name, acct: acct.id, location: (a.location || '').trim().slice(0, 100), serial: (a.serial || '').trim().slice(0, 80), note: (a.note || '').trim().slice(0, 300), project: (a.project || '').trim().slice(0, 100), cc: checkCc(s, a.cc) };
  if (mk) {
    if (mk.status === 'disposed') throw new Error('A disposed asset cannot be changed.');
    const locked = (mk.posted || []).length > 0 || mk.acqEntryId;
    if (locked && (mk.cost !== cost || mk.salvage !== salvage || mk.life !== life || mk.date !== a.date || mk.acct !== acct.id)) throw new Error('Cost, dates, life and account cannot change after depreciation or the purchase entry has been posted. Dispose of the asset and add it again, or ask your accountant to adjust.');
    Object.assign(mk, meta, locked ? {} : { cost, salvage, life, date: a.date }); return mk;
  }
  assetAccts(s);
  const x = Object.assign({ id: '', tag: '', cost, salvage, life, date: a.date, status: 'active', posted: [], acqEntryId: null }, meta);
  s.seq.fa = (s.seq.fa || 0) + 1; x.id = 'f' + s.seq.fa; x.tag = 'FA-' + String(s.seq.fa).padStart(4, '0');
  const ym0 = ymOf(a.date);
  if (a.booked) {
    if (!/^\d{4}-\d{2}$/.test(a.booked) || ymIdx(a.booked) < ymIdx(ym0)) throw new Error('"Already depreciated through" must be a month on or after the month it was put into use.');
    const last = Math.min(ymIdx(a.booked), ymIdx(assetLastYm(x)));
    for (let i = ymIdx(ym0); i <= last; i++) { const ym = ymAdd('0000-01', i); const amt = assetMonthAmount(x, ym); x.posted.push({ ym, amount: amt, entryId: null, opening: true }); }
  }
  if (a.acquire === 'post') {
    const from = acctById(s, a.paidFrom); if (!from || controlIds(s).includes(from.id) || from.id === acct.id) throw new Error('Choose the account the purchase was paid from (cash, bank, or an owner or loan account).');
    const vat = Math.round(Number(a.inputVat) || 0); if (vat < 0) throw new Error('Input VAT cannot be negative.');
    const lines = [{ acct: acct.id, debit: cost, credit: 0 }]; if (vat > 0) { const iv = acctByCode(s, '1300'); if (!iv) throw new Error('Input VAT account 1300 is missing.'); lines.push({ acct: iv.id, debit: vat, credit: 0 }); }
    lines.push({ acct: from.id, debit: 0, credit: cost + vat });
    const e = postEntry(s, { date: a.date, memo: 'Purchase of ' + name + ' (' + x.tag + ')', ref: x.tag, project: meta.project, cc: meta.cc, lines, source: 'asset' }); x.acqEntryId = e.id;
  }
  s.assets.push(x); return x;
}
function deleteAsset(s, id) {
  const i = (s.assets || []).findIndex(x => x.id === id); if (i < 0) throw new Error('Asset not found.'); const a = s.assets[i];
  if (a.status === 'disposed') throw new Error('A disposed asset stays on the register as a record.');
  if (a.acqEntryId || (a.posted || []).some(p => p.entryId)) throw new Error('This asset has entries in the books. Use Dispose to remove it properly.');
  s.assets.splice(i, 1);
}
function pendingDepreciation(s, today) {
  const lastEnded = monthEnd(ymOf(today)) <= today ? ymOf(today) : ymAdd(ymOf(today), -1), out = {};
  (s.assets || []).filter(a => a.status === 'active').forEach(a => {
    const have = new Set((a.posted || []).map(p => p.ym)); const end = Math.min(ymIdx(lastEnded), ymIdx(assetLastYm(a)));
    for (let i = ymIdx(ymOf(a.date)); i <= end; i++) { const ym = ymAdd('0000-01', i); if (have.has(ym)) continue; const amt = assetMonthAmount(a, ym); if (amt > 0) { (out[ym] = out[ym] || []).push({ asset: a, amount: amt }); } }
  });
  return Object.keys(out).sort().map(ym => ({ ym, items: out[ym], amount: out[ym].reduce((n, x) => n + x.amount, 0) }));
}
function postDepreciationFor(s, rows) {
  const ac = assetAccts(s), made = [];
  const byMonth = {}; rows.forEach(r => { (byMonth[r.ym] = byMonth[r.ym] || []).push(r); });
  Object.keys(byMonth).sort().forEach(ym => {
    const g = byMonth[ym].slice().sort((a, b) => a.asset.tag.localeCompare(b.asset.tag, undefined, { numeric: true }));
    const tot = g.reduce((n, r) => n + r.amount, 0), projects = Array.from(new Set(g.map(r => r.asset.project || '')));
    const lines = g.map(r => ({ acct: ac.exp.id, debit: r.amount, credit: 0, cc: r.asset.cc || '', memo: r.asset.tag + ' ' + r.asset.name }));
    lines.push({ acct: ac.accum.id, debit: 0, credit: tot, memo: 'Accumulated depreciation, ' + g.length + (g.length === 1 ? ' asset' : ' assets') });
    const e = postEntry(s, { date: monthEnd(ym), memo: 'Depreciation – ' + ymLabel(ym), ref: ym, project: projects.length === 1 ? projects[0] : '', cc: '', lines, source: 'depreciation' });
    g.forEach(r => { r.asset.posted.push({ ym, amount: r.amount, entryId: e.id }); r.asset.posted.sort((a, b) => a.ym.localeCompare(b.ym)); });
    made.push(e);
  });
  return made;
}
function runDepreciation(s, throughYm, today) {
  if (!/^\d{4}-\d{2}$/.test(throughYm || '')) throw new Error('Choose the month to depreciate through.');
  if (monthEnd(throughYm) > today) throw new Error(ymLabel(throughYm) + ' has not ended yet. Depreciation is posted at month end.');
  const rows = []; pendingDepreciation(s, today).filter(m => m.ym <= throughYm).forEach(m => m.items.forEach(i => rows.push({ ym: m.ym, asset: i.asset, amount: i.amount })));
  if (!rows.length) throw new Error('Nothing to depreciate through ' + ymLabel(throughYm) + '.');
  const es = postDepreciationFor(s, rows); return { entries: es.length, total: rows.reduce((n, r) => n + r.amount, 0), months: Array.from(new Set(rows.map(r => r.ym))).length };
}
function undoDepreciation(s, ym) {
  const used = (s.assets || []).filter(a => (a.posted || []).some(p => p.ym === ym && p.entryId)); if (!used.length) throw new Error('No depreciation was posted for ' + ymLabel(ym) + '.');
  if ((s.assets || []).some(a => (a.posted || []).some(p => p.ym > ym && p.entryId))) throw new Error('Undo the latest month first.');
  const ids = new Set(used.flatMap(a => a.posted.filter(p => p.ym === ym).map(p => p.entryId)));
  ids.forEach(id => { const e = s.entries.find(x => x.id === id); if (e && !e.reversed) reverseEntry(s, id, e.date); });
  s.assets.forEach(a => { a.posted = (a.posted || []).filter(p => !(p.ym === ym && p.entryId)); });
  return ids.size;
}
function disposeAsset(s, a, today) {
  const x = (s.assets || []).find(f => f.id === a.id); if (!x) throw new Error('Asset not found.'); if (x.status === 'disposed') throw new Error('Already disposed.');
  if (!validDate(a.date)) throw new Error('Enter the disposal date.'); if (a.date < x.date) throw new Error('The disposal date is before the asset was put into use.'); if (a.date > today) throw new Error('The disposal date cannot be in the future.');
  const proceeds = Math.round(Number(a.proceeds) || 0); if (proceeds < 0) throw new Error('Proceeds cannot be negative.');
  const dest = proceeds > 0 ? acctById(s, a.account) : null; if (proceeds > 0 && (!dest || dest.type !== 'asset' || controlIds(s).includes(dest.id))) throw new Error('Choose the cash or bank account the proceeds went into.');
  const ac = assetAccts(s); const gainA = acctById(s, a.gainAcct) || acctByCode(s, '4900'), lossA = acctById(s, a.lossAcct) || acctByCode(s, '6900'); if (!gainA || !lossA) throw new Error('Choose gain and loss accounts.');
  const through = ymAdd(ymOf(a.date), -1), rows = [];
  for (let i = ymIdx(ymOf(x.date)); i <= Math.min(ymIdx(through), ymIdx(assetLastYm(x))); i++) { const ym = ymAdd('0000-01', i); if (!(x.posted || []).some(p => p.ym === ym)) { const m = assetMonthAmount(x, ym); if (m > 0) rows.push({ ym, asset: x, amount: m }); } }
  const snap = JSON.stringify(x.posted); void snap; postDepreciationFor(s, rows);
  const accum = assetAccum(x), nbv = x.cost - accum, gl = proceeds - nbv;
  const lines = []; if (proceeds > 0) lines.push({ acct: dest.id, debit: proceeds, credit: 0 }); if (accum > 0) lines.push({ acct: ac.accum.id, debit: accum, credit: 0 }); if (gl < 0) lines.push({ acct: lossA.id, debit: -gl, credit: 0 });
  lines.push({ acct: x.acct, debit: 0, credit: x.cost }); if (gl > 0) lines.push({ acct: gainA.id, debit: 0, credit: gl });
  const e = postEntry(s, { date: a.date, memo: (proceeds > 0 ? 'Sale of ' : 'Disposal of ') + x.name + ' (' + x.tag + ')', ref: x.tag, project: x.project, cc: x.cc, lines, source: 'asset' });
  x.status = 'disposed'; x.disposed = { date: a.date, proceeds, entryId: e.id, accum, nbv, gain: gl }; return { entry: e, gain: gl };
}
function assetRegister(s, asOf) {
  const ym = ymOf(asOf), rows = (s.assets || []).map(a => {
    const accum = assetAccum(a, a.status === 'disposed' && a.disposed && a.disposed.date <= asOf ? undefined : ym), gone = a.status === 'disposed' && a.disposed && a.disposed.date <= asOf;
    return { asset: a, cost: gone ? 0 : a.cost, accum: gone ? 0 : accum, nbv: gone ? 0 : a.cost - accum, monthly: assetMonthAmount(a, ym) || (a.life ? rnd((a.cost - a.salvage) / a.life) : 0), gone, fully: !gone && accum >= a.cost - a.salvage };
  }).filter(r => r.asset.date <= asOf || true);
  const live = rows.filter(r => !r.gone), tot = { cost: live.reduce((n, r) => n + r.cost, 0), accum: live.reduce((n, r) => n + r.accum, 0), nbv: live.reduce((n, r) => n + r.nbv, 0) };
  const T = totalsByAccount(s), byAcct = {};
  live.forEach(r => { const k = r.asset.acct; byAcct[k] = byAcct[k] || { acct: k, register: 0 }; byAcct[k].register += r.cost; });
  const recon = Object.values(byAcct).map(x => { const a = acctById(s, x.acct); return { acct: x.acct, name: acctLabel(a), register: x.register, ledger: natBalance(a, T[a.id]) }; });
  const ac = acctByCode(s, '1490'); const accLedger = ac ? -natBalance(ac, T[ac.id]) : 0;
  return { rows, tot, recon, accumLedger: accLedger, accumRegister: tot.accum };
}
function depreciationSchedule(s, from, to) {
  const rows = []; (s.assets || []).forEach(a => { const amt = (a.posted || []).filter(p => monthEnd(p.ym) >= from && monthEnd(p.ym) <= to).reduce((n, p) => n + p.amount, 0); if (amt) rows.push({ asset: a, amount: amt }); });
  return { rows, total: rows.reduce((n, r) => n + r.amount, 0) };
}


/* ===== Accrued expenses: expense booked now, reversed on a later date, with a payment reminder ===== */
function addDaysIso(d, n) { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
function saveAccrual(s, a, today) {
  s.accruals = s.accruals || []; s.seq.acr = s.seq.acr || 0;
  const amount = Math.round(Number(a.amount) || 0); if (amount <= 0) throw new Error('Enter the amount to accrue.');
  const desc = String(a.desc || '').trim().slice(0, 120); if (!desc) throw new Error('Describe what is being accrued, for example "Electricity for December".');
  if (!validDate(a.date)) throw new Error('Enter the accrual date.'); if (a.date > today) throw new Error('The accrual date cannot be in the future. Accrue at the end of the period the expense belongs to.');
  const exp = acctById(s, a.exp), liab = acctById(s, a.liab) || acctByCode(s, '2010'); if (!exp || exp.type !== 'expense') throw new Error('Choose the expense account.'); if (!liab) throw new Error('Choose the accrued expenses account.');
  const reverseOn = a.reverseOn || addDaysIso(a.date, 1); if (!validDate(reverseOn) || reverseOn <= a.date) throw new Error('The reversal date must be after the accrual date.');
  const due = a.due || ''; if (due && (!validDate(due) || due < a.date)) throw new Error('The payment due date cannot be before the accrual date.');
  const remindDays = a.remindDays === '' || a.remindDays == null ? 7 : Math.round(Number(a.remindDays)); if (!(remindDays >= 0 && remindDays <= 90)) throw new Error('Remind between 0 and 90 days ahead.');
  const lines = [{ acct: exp.id, debit: amount, credit: 0 }, { acct: liab.id, debit: 0, credit: amount }]; manualEntryCheck(s, lines);
  const no = 'ACR-' + String(s.seq.acr + 1).padStart(4, '0');
  const e = postEntry(s, { date: a.date, memo: 'Accrued: ' + desc, ref: no, project: a.project, cc: a.cc, lines, source: 'accrual' });
  s.seq.acr++; const r = { id: 'ar' + s.seq.acr, no, date: a.date, desc, party: String(a.party || '').trim().slice(0, 80), exp: exp.id, liab: liab.id, amount, project: (a.project || '').trim(), cc: a.cc || '', reverseOn, due, remindDays, status: 'open', entryId: e.id, reversalId: null, settled: null };
  s.accruals.push(r); return r;
}
function reverseAccrual(s, id, today) {
  const r = (s.accruals || []).find(x => x.id === id); if (!r) throw new Error('Accrual not found.'); if (r.reversalId) throw new Error('Already reversed.'); if (r.status === 'cancelled') throw new Error('This accrual was cancelled.');
  if (r.reverseOn > today) throw new Error('This accrual reverses on ' + r.reverseOn + '.');
  const e = s.entries.find(x => x.id === r.entryId); if (!e || e.reversed) throw new Error('The accrual entry is already reversed.');
  const rv = reverseEntry(s, e.id, r.reverseOn); r.reversalId = rv.id; r.status = 'reversed'; return rv;
}
function settleAccrual(s, id, a) {
  const r = (s.accruals || []).find(x => x.id === id); if (!r) throw new Error('Accrual not found.'); if (r.status === 'cancelled') throw new Error('This accrual was cancelled.');
  if (r.settled) throw new Error('Already marked as paid.'); if (!validDate(a.date)) throw new Error('Enter the date it was paid.');
  r.settled = { date: a.date, ref: String(a.ref || '').trim().slice(0, 60) }; return r;
}
function cancelAccrual(s, id, today) {
  const r = (s.accruals || []).find(x => x.id === id); if (!r) throw new Error('Accrual not found.'); if (r.status === 'cancelled') throw new Error('Already cancelled.');
  const e = s.entries.find(x => x.id === r.entryId); if (e && !e.reversed) reverseEntry(s, e.id, today); r.status = 'cancelled'; return r;
}
function accrualsDueForReversal(s, today) { return (s.accruals || []).filter(r => r.status === 'open' && !r.reversalId && r.reverseOn <= today); }
function accrualReminders(s, today) {
  return (s.accruals || []).filter(r => r.due && !r.settled && r.status !== 'cancelled' && addDaysIso(r.due, -(r.remindDays || 0)) <= today).map(r => ({ accrual: r, overdue: r.due < today, daysLeft: Math.round((new Date(r.due) - new Date(today)) / 864e5) })).sort((a, b) => a.accrual.due.localeCompare(b.accrual.due));
}

/* ---- Transaction history for one contact or one item ---- */
function partyHistory(s, partyId) {
  const p = s.parties.find(x => x.id === partyId); if (!p) throw new Error('Contact not found.');
  const rows = [];
  s.docs.filter(d => d.partyId === partyId).forEach(d => {
    const inv = d.kind === 'invoice';
    rows.push({ date: d.date, type: inv ? 'Invoice' : 'Bill', no: d.number, note: (d.void ? 'VOID' + (d.replacedBy ? ', replaced by ' + d.replacedBy : '') : d.replaces ? 'replaces ' + d.replaces : '') + (d.poNo ? (d.void ? '; ' : '') + 'PO ' + d.poNo : ''), debit: inv ? d.total : 0, credit: inv ? 0 : d.total, docId: d.id, void: !!d.void, balance: d.void ? 0 : docBalance(d) });
    if (!d.void) {
      d.payments.forEach(y => rows.push({ date: y.date, type: inv ? 'Payment received' : 'Payment made', no: y.ref || d.number, note: 'for ' + d.number + (y.cwt ? ', tax withheld ' + (y.cwt / 100).toFixed(2) : ''), debit: 0, credit: inv ? y.amount : 0, paid: inv ? 0 : y.amount, docId: d.id }));
      (d.credits || []).forEach(k => rows.push({ date: k.date, type: inv ? 'Credit note' : 'Supplier credit', no: k.no, note: 'for ' + d.number, debit: 0, credit: inv ? k.total : 0, paid: inv ? 0 : k.total, docId: d.id }));
    }
  });
  s.orders.filter(o => o.partyId === partyId || (!o.partyId && o.party === p.name)).forEach(o => rows.push({ date: o.date, type: { quote: 'Quotation', po: 'Purchase order', dr: 'Delivery receipt' }[o.kind] || o.kind, no: o.number, note: o.status || '', debit: 0, credit: 0, total: o.total || 0 }));
  rows.sort((a, b) => b.date.localeCompare(a.date) || String(b.no).localeCompare(String(a.no)));
  const live = s.docs.filter(d => d.partyId === partyId && !d.void);
  const sum = k => live.filter(d => d.kind === k).reduce((n, d) => n + d.total, 0);
  return { party: p, rows, invoiced: sum('invoice'), billed: sum('bill'), owed: live.filter(d => d.kind === 'invoice').reduce((n, d) => n + docBalance(d), 0), owing: live.filter(d => d.kind === 'bill').reduce((n, d) => n + docBalance(d), 0) };
}
/* Every journal entry that belongs to one customer or supplier: their invoices or bills, payments, credit notes, accruals, and the reversals of those. */
function partyJournal(s, partyId, from, to) {
  const p = s.parties.find(x => x.id === partyId); if (!p) throw new Error('Contact not found.');
  const docs = s.docs.filter(d => d.partyId === partyId), ids = new Set(), docIds = new Set(docs.map(d => d.id)), nm = String(p.name || '').trim().toLowerCase();
  docs.forEach(d => { if (d.entryId) ids.add(d.entryId); (d.payments || []).forEach(y => { if (y.entryId) ids.add(y.entryId); }); (d.credits || []).forEach(k => { if (k.entryId) ids.add(k.entryId); }); });
  (s.accruals || []).filter(r => r.party && String(r.party).trim().toLowerCase() === nm).forEach(r => { if (r.entryId) ids.add(r.entryId); if (r.reversalId) ids.add(r.reversalId); });
  s.entries.forEach(e => { if ((e.docId && docIds.has(e.docId)) || e.partyId === partyId) ids.add(e.id); });
  s.entries.forEach(e => { if (e.reversalOf && ids.has(e.reversalOf)) ids.add(e.id); });
  const entries = s.entries.filter(e => ids.has(e.id) && e.date >= from && e.date <= to).sort((a, b) => a.date.localeCompare(b.date) || a.no.localeCompare(b.no));
  let debit = 0, credit = 0; entries.forEach(e => e.lines.forEach(l => { debit += l.debit || 0; credit += l.credit || 0; }));
  return { party: p, entries, debit, credit };
}
function itemHistory(s, itemId) {
  const it = s.items.find(x => x.id === itemId); if (!it) throw new Error('Item not found.');
  const rows = s.moves.filter(m => m.item === itemId).map(m => {
    const d = m.docId ? s.docs.find(x => x.id === m.docId) : null;
    const kind = m.kind === 'bill' ? 'Purchase' : m.kind === 'invoice' ? 'Sale' : m.kind === 'credit' ? 'Credit' : m.kind === 'void' ? 'Void' : m.kind === 'landed' ? 'Landed cost' : m.kind === 'adjust' ? 'Adjustment' : m.kind === 'transfer' ? 'Transfer' : m.kind;
    return { date: m.date, type: kind, no: d ? d.number : '', party: d ? d.party : '', qty: m.qty, value: m.value, unitCost: m.qty ? Math.abs(m.value / m.qty) : 0 };
  }).sort((a, b) => b.date.localeCompare(a.date));
  const bought = rows.filter(r => r.type === 'Purchase').reduce((n, r) => ({ qty: n.qty + r.qty, value: n.value + r.value }), { qty: 0, value: 0 });
  const sold = rows.filter(r => r.type === 'Sale').reduce((n, r) => ({ qty: n.qty - r.qty, value: n.value - r.value }), { qty: 0, value: 0 });
  return { item: it, rows, bought, sold, onHand: stockOf(s, itemId).qty };
}

/* ===== Bulk import from CSV: contacts, items, chart of accounts, journal entries ===== */
const IMPORT_KINDS = {
  contacts: { label: 'Customers and suppliers', cols: ['Name', 'Type', 'TIN', 'Address', 'Mobile', 'Email'], need: ['Name'], sample: [['Reyes Studio', 'customer', '123-456-789-000', 'Quezon City', '0917 123 4567', 'accounts@reyes.example'], ['Techpanel Trading', 'supplier', '', 'Pasig City', '', '']], hint: 'Type is customer, supplier or both (blank means customer). A name that already exists is skipped.' },
  items: { label: 'Inventory items', cols: ['Code', 'Name', 'Brand', 'Unit', 'Price', 'Revenue account', 'Reorder level', 'Tracking'], need: ['Code', 'Name'], sample: [['AP-1200', 'Acoustic panel 1200x600', 'Techpanel', 'pc', '2600', '4000', '10', ''], ['FELT-10', 'Felt roll 10m', '', 'roll', '950', '4000', '', 'batch']], hint: 'Price is in pesos. Revenue account is an account code (blank uses the first revenue account). Tracking is serial, batch or blank. An item code that already exists is skipped.' },
  accounts: { label: 'Chart of accounts', cols: ['Code', 'Name', 'Type'], need: ['Code', 'Name', 'Type'], sample: [['5150', 'Installation subcontractors', 'expense'], ['2250', 'Customer deposits', 'liability']], hint: 'Type is asset, liability, equity, revenue or expense. A code that already exists is skipped.' },
  employees: { label: 'Employees (payroll)', cols: ['Name', 'Employee no', 'Position', 'Pay type', 'Rate', 'Allowance', 'Hire date', 'TIN', 'SSS no', 'PhilHealth no', 'Pag-IBIG no'], need: ['Name', 'Rate'], sample: [['Ana Dela Cruz', 'E-101', 'Designer', 'monthly', '28000', '1000', '2026-01-05', '123-456-789-000', '', '', ''], ['Mark Santos', 'E-102', 'Installer', 'daily', '650', '', '2026-02-10', '', '', '', '']], hint: 'Pay type is monthly or daily. Rate is the monthly salary, or the daily rate for daily-paid staff, in pesos. Only people with payroll access can import employees. Existing employee numbers or names are skipped.' },
  journal: { label: 'Journal entries (including opening balances)', cols: ['Entry', 'Date', 'Account', 'Debit', 'Credit', 'Memo', 'Reference', 'Project', 'Cost center'], need: ['Entry', 'Date', 'Account'], sample: [['OB1', '2026-01-01', '1010', '250000', '', 'Opening balances', '', '', ''], ['OB1', '2026-01-01', '3000', '', '250000', '', '', '', '']], hint: 'One row per line. Rows with the same Entry value form one journal entry, and each entry must balance. Account is the account code. Dates are YYYY-MM-DD. Accounts kept by invoices, bills and stock (receivables, payables, inventory, VAT control) cannot be used here.' },
};
/* Build a ZIP file (stored, no compression) from [{name, text}] and return a Uint8Array. Used for the accountant pack. */
function zipFiles(files) {
  const T = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0; }
  const crc32 = u => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = T[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const enc = new TextEncoder(), d = new Date(), dt = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dd = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const parts = [], central = []; let off = 0;
  files.forEach(f => {
    const nm = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30)); lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(10, dt, true); lh.setUint16(12, dd, true); lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nm.length, true);
    parts.push(new Uint8Array(lh.buffer), nm, data);
    const ch = new DataView(new ArrayBuffer(46)); ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(12, dt, true); ch.setUint16(14, dd, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
    central.push(new Uint8Array(ch.buffer), nm); off += 30 + nm.length + data.length;
  });
  const csize = central.reduce((n, b) => n + b.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, csize, true); end.setUint32(16, off, true);
  const all = parts.concat(central, [new Uint8Array(end.buffer)]), out = new Uint8Array(all.reduce((n, b) => n + b.length, 0)); let p = 0; all.forEach(b => { out.set(b, p); p += b.length; });
  return out;
}
/* ---- Native Excel (.xlsx) writer, no dependencies ----
   sheets: [{ name, rows: [[cell, ...], ...], widths?: [chars], freeze?: rowCount }]
   cell: null | string | number | { v, s } where s is one of: b title head headr money moneyb int date note
   Every part of an .xlsx is plain XML, so the existing stored-ZIP writer produces a valid workbook. */
const XLSX_STYLES = { b: 1, title: 2, money: 3, moneyb: 4, head: 5, headr: 6, date: 7, int: 8, note: 9 };
function xlsxBuild(sheets, props) {
  props = props || {};
  const esc = s => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const col = i => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
  const used = new Set(), names = sheets.map((sh, i) => {
    let n = String(sh.name || 'Sheet' + (i + 1)).replace(/[\[\]:*?\/\\]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 31) || 'Sheet' + (i + 1), base = n, k = 2;
    while (used.has(n.toLowerCase())) { const suf = ' ' + k++; n = base.slice(0, 31 - suf.length) + suf; }
    used.add(n.toLowerCase()); return n;
  });
  const serial = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); return m ? Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 864e5) : null; };
  const sheetXml = sh => {
    const rows = sh.rows || [], widths = sh.widths || [];
    const body = rows.map((r, ri) => {
      const cells = (r || []).map((cell, ci) => {
        if (cell === null || cell === undefined || cell === '') return '';
        const o = typeof cell === 'object' ? cell : { v: cell }, ref = col(ci) + (ri + 1), st = o.s && XLSX_STYLES[o.s] ? ' s="' + XLSX_STYLES[o.s] + '"' : '';
        if (o.s === 'date' && serial(o.v) !== null) return '<c r="' + ref + '"' + st + '><v>' + serial(o.v) + '</v></c>';
        if (typeof o.v === 'number' && isFinite(o.v)) return '<c r="' + ref + '"' + st + '><v>' + o.v + '</v></c>';
        const t = String(o.v); return '<c r="' + ref + '"' + st + ' t="inlineStr"><is><t xml:space="preserve">' + esc(t) + '</t></is></c>';
      }).join('');
      return cells ? '<row r="' + (ri + 1) + '">' + cells + '</row>' : '';
    }).join('');
    const cols = widths.length ? '<cols>' + widths.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + Math.max(6, Math.min(60, w)) + '" customWidth="1"/>').join('') + '</cols>' : '';
    const pane = sh.freeze ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="' + sh.freeze + '" topLeftCell="A' + (sh.freeze + 1) + '" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + pane + '<sheetFormatPr defaultRowHeight="15"/>' + cols + '<sheetData>' + body + '</sheetData><pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToHeight="0"/></worksheet>';
  };
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="165" formatCode="yyyy\\-mm\\-dd"/></numFmts>'
    + '<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF666666"/><name val="Calibri"/></font></fonts>'
    + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF4"/><bgColor indexed="64"/></patternFill></fill></fills>'
    + '<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FF8899AA"/></bottom><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF8899AA"/></top><bottom/><diagonal/></border></borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + '<cellXfs count="10"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
    + '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
    + '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
    + '<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
    + '<xf numFmtId="4" fontId="1" fillId="0" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/>'
    + '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center" wrapText="1"/></xf>'
    + '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" wrapText="1"/></xf>'
    + '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left"/></xf>'
    + '<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
    + '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>'
    + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const files = [
    { name: '[Content_Types].xml', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' + sheets.map((s, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>' },
    { name: '_rels/.rels', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>' },
    { name: 'docProps/core.xml', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>' + esc(props.title || '') + '</dc:title><dc:creator>' + esc(props.creator || '') + '</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">' + now + '</dcterms:created></cp:coreProperties>' },
    { name: 'xl/workbook.xml', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + names.map((n, i) => '<sheet name="' + esc(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((s, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: 'xl/styles.xml', text: styles }
  ].concat(sheets.map((s, i) => ({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', text: sheetXml(s) })));
  return zipFiles(files);
}
/* Turn a report's formatted text ("1,234.50", "(1,234.50)", "12") into a real number, or null when it is not one. */
function xlsxNumber(str) {
  const t = String(str).trim(); if (!/^\(?-?[\d,]+(\.\d+)?\)?$/.test(t) || !/\d/.test(t)) return null;
  const neg = t.startsWith('(') || t.startsWith('-'), v = parseFloat(t.replace(/[(),-]/g, '')); if (!isFinite(v)) return null;
  return { n: neg ? -v : v, dec: /\.\d/.test(t) };
}
/* Report tables ({title, head, align, rows:[{k, c}]}) to sheet rows with real numbers, bold totals and a shaded header. */
function xlsxTableRows(R, extraNote) {
  const out = [[{ v: R.title, s: 'title' }]]; if (extraNote) out.push([{ v: extraNote, s: 'note' }]);
  (R.tables || []).forEach(t => {
    out.push([]); if (t.title) out.push([{ v: t.title, s: 'b' }]);
    out.push(t.head.map((h, i) => ({ v: h, s: t.align && t.align[i] === 'r' ? 'headr' : 'head' })));
    t.rows.forEach(r => {
      if (r.k === 'sec') { out.push([{ v: r.c[0], s: 'b' }]); return; }
      const strong = r.k === 'grand' || r.k === 'sub';
      out.push(r.c.map((c, i) => {
        const right = t.align && t.align[i] === 'r', nv = right ? xlsxNumber(c) : null;
        if (nv) return { v: nv.n, s: strong ? 'moneyb' : nv.dec ? 'money' : 'int' };
        return strong ? { v: String(c), s: 'b' } : String(c);
      }));
    });
  });
  return out;
}
function xlsxWidths(rows) {
  const w = []; rows.forEach((r, ri) => { if (ri < 1) return; (r || []).forEach((c, i) => { const v = c && typeof c === 'object' ? c.v : c, len = typeof v === 'number' ? 14 : String(v == null ? '' : v).length; if (r.length > 1 || i > 0) w[i] = Math.max(w[i] || 8, Math.min(48, len + 2)); }); });
  return w;
}
function importDate(v) {
  v = String(v || '').trim(); let m;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v))) v = m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
  else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v))) { let a = +m[1], b = +m[2]; if (a > 12 && b <= 12) { const x = a; a = b; b = x; } v = m[3] + '-' + String(a).padStart(2, '0') + '-' + String(b).padStart(2, '0'); }
  return validDate(v) ? v : '';
}
function importMoney(v) {
  let x = String(v == null ? '' : v).trim(); if (!x) return 0;
  const neg = /^\(.*\)$/.test(x) || /^-/.test(x); x = x.replace(/[₱,\s()\-]/g, '').replace(/^php/i, '');
  if (!/^\d+(\.\d+)?$/.test(x)) return NaN; const c = rnd(Number(x) * 100); return neg ? -c : c;
}
// table = array of rows (first row = column headings). Applies to s and returns {added, skipped, errors}. Nothing is thrown for bad rows.
function importRows(s, kind, table) {
  const K = IMPORT_KINDS[kind]; if (!K || kind === 'employees') throw new Error('Choose what you are importing.');
  if (!Array.isArray(table) || table.length < 2) throw new Error('The file has no data rows. The first row must be the column headings.');
  if (table.length > 5001) throw new Error('That file has more than 5,000 rows. Split it into smaller files.');
  const head = table[0].map(h => String(h || '').trim().toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' '));
  const alias = { vendor: 'supplier', sku: 'code', 'item code': 'code', 'account code': 'account', acct: 'account', 'cc': 'cost center', costcenter: 'cost center', description: 'memo', ref: 'reference', 'account no': 'account', 'revenue account code': 'revenue account', 'reorder': 'reorder level', 'customer name': 'name', 'item name': 'name', 'account name': 'name', 'tin no': 'tin', 'mobile number': 'mobile', phone: 'mobile', 'contact number': 'mobile', 'email address': 'email' };
  const idx = {}; head.forEach((h, i) => { const k = alias[h] || h; if (!(k in idx)) idx[k] = i; });
  const miss = K.need.filter(n => !(n.toLowerCase() in idx)); if (miss.length) throw new Error('The file is missing the column' + (miss.length > 1 ? 's' : '') + ': ' + miss.join(', ') + '. Use the template for the exact headings.');
  const res = { added: 0, skipped: [], errors: [], kind };
  const get = (r, name) => { const i = idx[name.toLowerCase()]; return i === undefined ? '' : String(r[i] == null ? '' : r[i]).trim().slice(0, 500); };
  const err = (line, msg) => res.errors.push({ row: line, msg }); const skip = (line, msg) => res.skipped.push({ row: line, msg });
  const rows = table.slice(1).map((r, i) => ({ r, line: i + 2 })).filter(x => x.r.some(c => String(c || '').trim()));
  if (kind === 'contacts') {
    rows.forEach(({ r, line }) => {
      const name = get(r, 'Name'); if (!name) return err(line, 'The name is empty.');
      let ty = get(r, 'Type').toLowerCase(); if (ty === 'vendor') ty = 'supplier'; if (ty && !['customer', 'supplier', 'both'].includes(ty)) return err(line, 'Type "' + ty + '" is not customer, supplier or both.');
      if (s.parties.some(x => x.name.toLowerCase() === name.toLowerCase())) return skip(line, name + ' already exists.');
      try { saveParty(s, { name, kind: ty || 'customer', tin: get(r, 'TIN'), address: get(r, 'Address'), phone: get(r, 'Mobile'), email: get(r, 'Email') }); res.added++; } catch (e) { err(line, e.message); }
    });
  } else if (kind === 'accounts') {
    rows.forEach(({ r, line }) => {
      const code = get(r, 'Code'), ty = get(r, 'Type').toLowerCase(); if (s.accounts.some(x => x.code === code)) return skip(line, 'Code ' + code + ' already exists.');
      try { addAccount(s, { code, name: get(r, 'Name'), type: ty }); res.added++; } catch (e) { err(line, e.message); }
    });
  } else if (kind === 'items') {
    const firstRev = s.accounts.find(a => a.type === 'revenue' && a.active !== false);
    rows.forEach(({ r, line }) => {
      const sku = get(r, 'Code'); if (!sku) return err(line, 'The item code is empty.');
      if (s.items.some(x => x.sku.toLowerCase() === sku.toLowerCase())) return skip(line, 'Item code ' + sku + ' already exists.');
      const ac = get(r, 'Revenue account'), acct = ac ? acctByCode(s, ac) : firstRev; if (!acct) return err(line, 'Account code "' + ac + '" was not found.');
      const price = importMoney(get(r, 'Price')); if (isNaN(price) || price < 0) return err(line, 'The price is not a valid amount.');
      const rl = get(r, 'Reorder level'), reorder = rl === '' ? 0 : Number(rl); if (isNaN(reorder) || reorder < 0) return err(line, 'The reorder level is not a number.');
      let tr = get(r, 'Tracking').toLowerCase(); if (['none', 'no', '-'].includes(tr)) tr = ''; if (tr && !['serial', 'batch'].includes(tr)) return err(line, 'Tracking must be serial, batch or blank.');
      try { saveItem(s, { sku, name: get(r, 'Name'), brand: get(r, 'Brand'), unit: get(r, 'Unit'), price, account: acct.id, reorder, track: tr }); res.added++; } catch (e) { err(line, e.message); }
    });
  } else if (kind === 'journal') {
    const groups = new Map();
    rows.forEach(({ r, line }) => { const k = get(r, 'Entry'); if (!k) return err(line, 'The Entry value is empty. Every line needs one, so lines of the same entry can be grouped.'); if (!groups.has(k)) groups.set(k, []); groups.get(k).push({ r, line }); });
    groups.forEach((list, key) => {
      const first = list[0].line, lines = []; let date = '', bad = false;
      list.forEach(({ r, line }) => {
        const d = importDate(get(r, 'Date')); if (!d) { err(line, 'The date "' + get(r, 'Date') + '" is not valid. Use YYYY-MM-DD.'); bad = true; } else if (date && d !== date) { err(line, 'Entry ' + key + ' has more than one date.'); bad = true; } else date = d;
        const ac = get(r, 'Account'), a = acctByCode(s, ac); if (!a) { err(line, 'Account code "' + ac + '" was not found.'); bad = true; }
        const dr = importMoney(get(r, 'Debit')), cr = importMoney(get(r, 'Credit'));
        if (isNaN(dr) || isNaN(cr) || dr < 0 || cr < 0) { err(line, 'The debit or credit is not a valid amount.'); bad = true; }
        else if (dr && cr) { err(line, 'A line cannot have both a debit and a credit.'); bad = true; }
        else if (!dr && !cr) { err(line, 'The line has no amount.'); bad = true; }
        else if (a) lines.push({ acct: a.id, debit: dr, credit: cr, cc: '' });
        const ccn = get(r, 'Cost center'); if (ccn) { const cc = (s.costCenters || []).find(c => c.name.toLowerCase() === ccn.toLowerCase()); if (!cc) { err(line, 'Cost center "' + ccn + '" does not exist. Add it first.'); bad = true; } else if (lines.length) lines[lines.length - 1].cc = cc.id; }
      });
      if (bad) return;
      const memo = list.map(x => get(x.r, 'Memo')).find(Boolean) || '', ref = list.map(x => get(x.r, 'Reference')).find(Boolean) || '', project = list.map(x => get(x.r, 'Project')).find(Boolean) || '';
      try { manualEntryCheck(s, lines); postEntry(s, { date, memo, ref: ref || key, project, cc: '', lines }); res.added++; } catch (e) { err(first, 'Entry ' + key + ': ' + e.message); }
    });
  }
  res.errors.sort((a, b) => a.row - b.row);
  return res;
}

if (typeof module !== 'undefined') module.exports = { xlsxBuild, xlsxNumber, xlsxTableRows, xlsxWidths, zipFiles, cashForecast, PETTY_CATS, pettyFund, replenishPetty, submitPetty, cancelPetty, decidePetty, ATC_CODES, TASK_STATUS, TASK_PRIORITY, saveTask, setTaskStatus, deleteTask, projectTasks, partyJournal, zipFiles, importMoney, importDate, followUpOrder, TYPES, TYPE_LABEL, NORMAL, EWT_PRESETS, DEFAULT_CODES, rnd, q3, toCents, isoDate, addDays, validDate, daysBetween, newState, acctByCode, acctById, acctLabel, dAcct, controlIds, expenseGroup, validateLines, manualEntryCheck, postEntry, reverseEntry, addAccount, ensureParty, saveParty, stockOf, issueCost, saveItem, adjustStock, calcDoc, docBalance, docStatus, createDoc, recordPayment, receiveDeposit, voidDoc, openBalance, totalsByAccount, natBalance, trialBalance, incomeStatement, balanceSheet, ledgerFor, vatSummary, withholdingSchedules, aging, stockValuation, stockCard, projectProfit, projectNames, integrity, buildExample, DEFAULT_PREFIXES, prefixOf, setLockDate, setNumbering, lowStock, setBudget, budgetReport, projectStatement, cashAccountIds, cashFlow, priorRange, incomeCompare, monthRanges, monthlyTax, slsp, certs2307, isSale, nextNo, createCredit, saveOrder, setOrderStatus, checkCc, ccName, saveCostCenter, costCenterReport, PROJECT_STATUS, saveProject, projectList, projectDetail, dashboard, filingReminders, convertOrder, progressBill, whList, whName, resolveWh, whStock, whBreakdown, parseTracking, cleanTracking, trackedStock, trackHistory, saveWarehouse, transferStock, DEFAULT_WH, deliveredQty, createDelivery, landedCost, clearedKeys, bankLines, reconBalance, saveRecon, deleteRecon, IMPORT_KINDS, importRows, partyHistory, itemHistory, cleanPhone, cleanEmail, CURRENCIES, fxAccts, saveAccrual, reverseAccrual, settleAccrual, cancelAccrual, accrualsDueForReversal, accrualReminders };
if (typeof module !== 'undefined') Object.assign(module.exports, { statementOfAccount, RECUR_EVERY, nextOccurrence, saveRecurring, deleteRecurring, recurringDue, runRecurring, reclassify });
if (typeof module !== 'undefined') Object.assign(module.exports, { ASSET_LIFE, ymOf, ymIdx, ymAdd, monthEnd, ymLabel, assetMonthAmount, assetAccum, saveAsset, deleteAsset, pendingDepreciation, runDepreciation, undoDepreciation, disposeAsset, assetRegister, depreciationSchedule });
