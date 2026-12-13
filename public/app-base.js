/* ===== TCN Accounting System client: shared state and helpers. Books live on the server; this page shows them and sends requests. ===== */
const today = isoDate(new Date());
const yearStart = today.slice(0, 4) + '-01-01';
let S = null, PAYR = null, ME = null, REV = 0;
const RANK = { viewer: 0, staff: 1, viewonly: 0, management: 0, hr: 0, sales: 1, accounting: 1, admin: 2 };
const ROLE_LABEL = { viewonly: 'View-only', management: 'Management', hr: 'HR', sales: 'Sales', accounting: 'Accounting', admin: 'Admin' };
const isSales = () => false; // the Sales role is now a Teams-only login; the old Accounting-tile sales view is gone
/* "Lite" logins use the cut-down books: Sales, or Teams-only (no Accounting). They work with quotations, job orders and projects. */
const isLite = () => !!ME && ((!!ME.teams && !ME.acct && ME.role !== 'admin') || (typeof ui !== 'undefined' && ui.area === 'teams'));
const canQuote = () => isLite() || can('staff');
const canJob = () => (!!ME && isLite()) || can('accounting');
function goSales(sub) { if (ui.area === 'teams') go(sub === 'jorders' ? 'jobs' : 'quotes'); else { go('sales'); ui.sub.sales = sub; } }
const can = lvl => !!ME && RANK[ME.role] >= RANK[lvl];
const canPayroll = () => !!ME && !!ME.payroll;

async function api(method, url, body) {
  const r = await fetch(url, { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'tcn' }, body: body === undefined ? undefined : JSON.stringify(body) });
  let j = {}; try { j = await r.json(); } catch (e) { /* no body */ }
  if (!r.ok) { const err = new Error(j.error || 'Request failed (' + r.status + ')'); err.status = r.status; throw err; }
  return j;
}
async function refreshState() { const j = await api('GET', '/api/state'); S = j.state; REV = j.rev; }
async function refreshPayroll() { if (!canPayroll()) { PAYR = null; return; } const j = await api('GET', '/api/payroll'); PAYR = j.payroll; REV = j.rev; PTOK = j.tok || ''; }
async function op(name, args, msg) {
  try {
    const j = await api('POST', '/api/op', { op: name, args: args || {} });
    if (j.state) S = j.state; REV = j.rev; if (j.tok) PTOK = j.tok; if (j.payroll) PAYR = j.payroll;
    ui.err = ''; ui.confirm = null; render(); toast(msg || 'Saved'); return true;
  } catch (e) { fail(e); return false; }
}

const ICONS = {
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  pin: '<path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>', camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>', sales: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M9 13h7M9 17h5"/>', buy: '<path d="M3 5h3l2 11h10l2-8H7"/><circle cx="10" cy="20" r="1.2"/><circle cx="17" cy="20" r="1.2"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h12l-2 4 2 4H5"/>', box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>', people: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6"/><path d="M16 5.2a3.2 3.2 0 010 6M18 14.3c2 .7 3.5 2.6 3.5 5.2"/>',
  book: '<path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3z"/><path d="M5 17a3 3 0 013-3h11"/>', list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  chart: '<path d="M4 20V4"/><path d="M4 20h16"/><path d="M8 16v-5M12 16V8M16 16v-3"/>', contact: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2.2"/><path d="M5.5 16c.5-1.7 1.9-2.6 3.5-2.6s3 .9 3.5 2.6M15 10h3M15 14h3"/>',
  shield: '<path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  moon: '<path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19"/>',
};
Object.assign(ICONS, {
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  wallet: '<path d="M3 7h16a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7zm0 0V6a2 2 0 012-2h11M16 14h2"/>',
  bank: '<path d="M3 10l9-6 9 6"/><path d="M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18"/>',
  upload: '<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>',
  tree: '<circle cx="12" cy="5" r="2.2"/><circle cx="6" cy="19" r="2.2"/><circle cx="18" cy="19" r="2.2"/><path d="M12 7.2V12M12 12H6v4.8M12 12h6v4.8"/>',
  cash: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6.5 9.5v.01M17.5 14.5v.01"/>',
  inbox: '<path d="M4 13l2.5-7h11L20 13v5H4z"/><path d="M4 13h5l1 2h4l1-2h5"/>',
  outbox: '<path d="M5 8h14v11H5z"/><path d="M8 8V5h8v3M9 13h6"/>',
  trend: '<path d="M4 17l5-5 4 3 7-8"/><path d="M15 7h5v5"/>',
  tool: '<path d="M14.7 6.3a4 4 0 00-5 5L4 17l3 3 5.7-5.7a4 4 0 005-5l-2.5 2.5-2.5-.5-.5-2.5z"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M16 16l4.5 4.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', check: '<path d="M4 12l5 5L20 6"/>',
  repeat: '<path d="M17 3l3 3-3 3"/><path d="M4 11V9a3 3 0 013-3h13"/><path d="M7 21l-3-3 3-3"/><path d="M20 13v2a3 3 0 01-3 3H4"/>',
  percent: '<path d="M19 5L5 19"/><circle cx="7" cy="7" r="2.2"/><circle cx="17" cy="17" r="2.2"/>'
});
const icon = n => '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[n] || '') + '</svg>';
const NAV = [
  ['', [['overview', 'Overview', 'home'], ['find', 'Find', 'search']]],
  ['Sell', [['sales', 'Sales', 'sales'], ['contacts', 'Customers & suppliers', 'contact']]],
  ['Buy', [['purchases', 'Purchases', 'buy']]],
  ['Projects', [['projects', 'Projects and jobs', 'flag']]],
  ['Stock and assets', [['inventory', 'Inventory', 'box'], ['assets', 'Fixed assets', 'tool']]],
  ['Accounting', [['journal', 'Journal', 'book'], ['recurring', 'Recurring', 'repeat'], ['accruals', 'Accruals', 'clock'], ['petty', 'Petty cash', 'wallet'], ['ledger', 'Ledger', 'list'], ['bank', 'Bank reconciliation', 'bank'], ['accounts', 'Chart of accounts', 'tree'], ['reports', 'Reports', 'chart']]],
  ['Administration', [['team', 'Team', 'shield'], ['import', 'Import data', 'upload'], ['setup', 'Setup', 'gear']]],
];
const TABS_ALL = NAV.flatMap(g => g[1]);
let TABS = TABS_ALL;
function newJF() { return { date: today, memo: '', ref: '', project: '', cc: '', partyId: '', lines: [{ acct: '', debit: '', credit: '', cc: '' }, { acct: '', debit: '', credit: '', cc: '' }] }; }
const ui = {
  tab: 'overview', menu: false, err: '', confirm: null, pending: null, restoreErr: false,
  jOpen: false, jf: newJF(), jSearch: '', jLimit: 25,
  dOpen: null, df: null, dFilter: 'all', dSearch: '', expand: {}, pf: null, dep: null,
  itemForm: null, adjForm: null, cardItem: null, invSearch: '', partyForm: null, cSearch: '',
  aOpen: false, af: { code: '', name: '', type: 'expense' },
  ledgerAcct: null, lFrom: yearStart, lTo: today,
  rep: { kind: 'tb', from: yearStart, to: today },
  sub: { sales: 'invoices', purchases: 'bills' }, conv: null, rcv: null, cf: null, drf: null, lcf: null, bank: { acct: '', date: today, balance: '', keys: {}, note: '' },
  pay: { sub: 'runs', runForm: null, viewRun: null, payForm: null, empForm: null, remFrom: yearStart, remTo: today },
  auth: { setupNeeded: false }, au: { business: '', name: '', username: '', password: '', example: false, setupCode: '' },
  pw: { current: '', password: '' }, tf: null, tfo: { password: '', code: '' }, users: [], audit: [], uf: { name: '', username: '', role: 'accounting', password: '', hr: false, empId: '' }, area: null, reset: null,
};

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function fmtDate(iso) { if (!iso) return '—'; const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }); }
const NF = new Intl.NumberFormat('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function num(c) { return c < 0 ? '(' + NF.format(-c / 100) + ')' : NF.format(c / 100); }
function cell(c) { return c === 0 ? '<span class="muted">–</span>' : num(c); }
function money(c) { try { return new Intl.NumberFormat('en-PH', { style: 'currency', currency: S.settings.currency, currencySign: 'accounting' }).format(c / 100); } catch (e) { return num(c); } }
function inputVal(c) { return (c / 100).toFixed(2); }
function qtyFmt(q) { return String(Math.round(q * 1000) / 1000); }
function cashAccounts() { return S.accounts.filter(a => a.type === 'asset' && a.code.startsWith('10')); }
function acctOptions(list, sel, ph) {
  let h = '<option value="">' + esc(ph || 'Choose account') + '</option>';
  TYPES.forEach(t => {
    const g = list.filter(a => a.type === t);
    if (g.length) h += '<optgroup label="' + TYPE_LABEL[t] + '">' + g.map(a => '<option value="' + a.id + '"' + (a.id === sel ? ' selected' : '') + '>' + esc(a.code + ' · ' + a.name) + '</option>').join('') + '</optgroup>';
  });
  return h;
}
function statusChip(d) {
  const st = docStatus(S, d, today);
  return '<span class="chip ' + { paid: 'good', open: '', partial: 'warn', overdue: 'bad', void: '' }[st] + '">' + { paid: 'Paid', open: 'Open', partial: 'Part paid', overdue: 'Overdue', void: 'Void' }[st] + '</span>';
}
function toast(msg) { const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600); }
function dl(id, list) { return '<datalist id="' + id + '">' + list.map(x => '<option value="' + esc(x) + '"></option>').join('') + '</datalist>'; }
function vatLabel(t) { return { vat: 'VAT ' + S.settings.vatRate + '%', zero: 'Zero-rated', exempt: S.settings.vatRegistered ? 'VAT-exempt' : 'Non-VAT' }[t] || t; }
