'use strict';
/* TCN Accounting System server. No dependencies: needs Node 22.13 or newer (uses the built-in SQLite). */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
process.removeAllListeners('warning');
const { DatabaseSync } = require('node:sqlite');
const core = require('./public/core.js');
const payroll = require('./public/payroll.js');
const tk = require('./public/timekeeping.js');
const hrx = require('./public/hrx.js');
const taxcal = require('./public/taxcal.js');
const b2 = require('./public/batch2.js');
const todayP = p => tk.nowLocal(tk.shiftFor(p, null).tz).date;
const webpush = require('./push.js');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const SECURE_COOKIES = process.env.SECURE_COOKIES === '1';
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const SETUP_CODE = process.env.SETUP_CODE || '';
// Demonstration mode (used by "Start TCN Sample.bat"): ready-made sample logins. Only allowed on this computer.
const SAMPLE_MODE = process.env.SAMPLE_MODE === '1';
// Offline desktop copy of the books (see offline.js). Uses its own cookie so it never clashes with another copy on this computer.
const OFFLINE_MODE = process.env.OFFLINE_MODE === '1';
const COOKIE = OFFLINE_MODE ? 'tcn_off' : 'tcn_sid';
const SAMPLE_USERS = [
  { username: 'admin', name: 'Administrator', role: 'admin', password: 'Sample-Admin-1', payroll: 1, note: 'Sees everything, including payroll and Team' },
  { username: 'accountant', name: 'Accountant', role: 'accounting', password: 'Sample-Staff-1', payroll: 0, note: 'Accounting role: can record sales, bills and journal entries' },
  { username: 'sales', name: 'Sales', role: 'sales', password: 'Sample-Sales-1', payroll: 0, acct: 0, teams: 1, note: 'Sales role: the Teams tile only (quotations, projects, job orders)' },
  { username: 'hr', name: 'HR Manager', role: 'hr', password: 'Sample-HR-1', payroll: 1, acct: 0, hr: 1, note: 'HR role: time records, approvals, payroll' },
  { username: 'employee', name: 'Employee', role: 'viewonly', password: 'Sample-Emp-1', payroll: 0, acct: 0, hr: 1, note: 'Employee: time in and out, own time records and leave' },
  { username: 'viewer', name: 'Viewer', role: 'management', password: 'Sample-View-1', payroll: 0, note: 'Management role: read-only books plus the Management and License tiles, for owners and auditors' },
];
if (OFFLINE_MODE && SAMPLE_MODE) { console.error('Offline copy and sample mode cannot be used together.'); process.exit(1); }
if (SAMPLE_MODE && !['127.0.0.1', 'localhost', '::1'].includes(HOST)) { console.error('Sample mode only runs on this computer (HOST must be 127.0.0.1).'); process.exit(1); }
const SESSION_DAYS = 14;
const PUBLIC = path.join(__dirname, 'public');
const CURRENCIES = ['PHP', 'USD', 'EUR', 'GBP', 'SGD', 'AUD', 'CAD'];
/* Six roles. Each is a bundle: what the person can do (RANK), the tiles they get (PRESET) and, inside a tile, the modules (see below). */
const RANK = { viewer: 0, staff: 1, viewonly: 0, management: 0, hr: 0, sales: 1, accounting: 1, admin: 2 }; // viewer/staff/admin are the levels actions ask for; the rest are roles
const PRESET = { admin: { acct: 1, tm: 0, hr: 0, pay: 0 }, accounting: { acct: 1, tm: 0, hr: 0, pay: 0 }, management: { acct: 0, tm: 0, hr: 0, pay: 0 }, viewonly: { acct: 1, tm: 0, hr: 0, pay: 0 }, hr: { acct: 0, tm: 0, hr: 1, pay: 1 }, sales: { acct: 0, tm: 1, hr: 0, pay: 0 } };


fs.mkdirSync(path.join(DATA_DIR, 'backups'), { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'tcn-accounting.db'));
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA synchronous = FULL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin','accounting','hr','management','sales','viewonly','staff','viewer')), pw_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, can_payroll INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS user_2fa(user_id INTEGER PRIMARY KEY REFERENCES users(id), secret TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0, last_step INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL, created_at INTEGER, seen_at INTEGER, ip TEXT, ua TEXT);
CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, at TEXT NOT NULL, user_id INTEGER, user_name TEXT, action TEXT NOT NULL, detail TEXT);
`);
const BOOK_T = { accounts: 'accounts', entries: 'entries', docs: 'docs', parties: 'parties', items: 'items', moves: 'moves', orders: 'orders', recons: 'recons', warehouses: 'warehouses', attach: 'attach', costCenters: 'cost_centers', projects: 'projects', tasks: 'tasks', recurring: 'recurring', assets: 'fixed_assets', accruals: 'accruals', petty: 'petty' };
const PAY_T = { employees: 'pay_employees', runs: 'pay_runs', holidays: 'pay_holidays', leaves: 'pay_leaves', loans: 'pay_loans', dtr: 'pay_dtr', lreq: 'pay_lreq' };
for (const t of Object.values(BOOK_T).concat(Object.values(PAY_T))) db.exec('CREATE TABLE IF NOT EXISTS ' + t + '(id TEXT PRIMARY KEY, n INTEGER NOT NULL, data TEXT NOT NULL)');
db.exec('CREATE TABLE IF NOT EXISTS item_images (id TEXT PRIMARY KEY, data TEXT NOT NULL)');
db.exec('CREATE TABLE IF NOT EXISTS attach_data (id TEXT PRIMARY KEY, data TEXT NOT NULL)');
db.exec('CREATE TABLE IF NOT EXISTS pics (id TEXT PRIMARY KEY, data TEXT NOT NULL)');
db.exec('CREATE TABLE IF NOT EXISTS emp_files (id TEXT PRIMARY KEY, data TEXT NOT NULL)');
db.exec(`CREATE TABLE IF NOT EXISTS chat_channels(id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, created_by INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS chat_members(channel TEXT NOT NULL, user_id INTEGER NOT NULL, PRIMARY KEY(channel, user_id));
CREATE TABLE IF NOT EXISTS chat_msgs(seq INTEGER PRIMARY KEY AUTOINCREMENT, channel TEXT NOT NULL, user_id INTEGER NOT NULL, text TEXT NOT NULL, task_id TEXT, task_title TEXT, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS chat_msgs_ch ON chat_msgs(channel, seq);
CREATE TABLE IF NOT EXISTS chat_reads(user_id INTEGER NOT NULL, channel TEXT NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY(user_id, channel));`);
db.exec('CREATE TABLE IF NOT EXISTS push_subs(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created INTEGER NOT NULL)');
db.prepare("INSERT OR IGNORE INTO chat_channels(id,name,kind,created_by,created_at) VALUES('all','Everyone','all',NULL,?)").run(Date.now());
{ const cols = db.prepare('PRAGMA table_info(users)').all().map(c => c.name);
  if (!cols.includes('can_acct')) db.exec('ALTER TABLE users ADD COLUMN can_acct INTEGER NOT NULL DEFAULT 1');
  if (!cols.includes('can_hr')) { db.exec('ALTER TABLE users ADD COLUMN can_hr INTEGER NOT NULL DEFAULT 0'); db.exec('UPDATE users SET can_hr=1 WHERE can_payroll=1'); }
  if (!cols.includes('emp_id')) db.exec("ALTER TABLE users ADD COLUMN emp_id TEXT NOT NULL DEFAULT ''"); }
if (!db.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'can_teams')) db.exec('ALTER TABLE users ADD COLUMN can_teams INTEGER NOT NULL DEFAULT 0');
if (!db.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'mods')) db.exec('ALTER TABLE users ADD COLUMN mods TEXT');
if (!db.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'can_payroll')) db.exec('ALTER TABLE users ADD COLUMN can_payroll INTEGER NOT NULL DEFAULT 0');
/* Older databases only allow the old roles. Rebuild the users table once (keeping every column) so the six roles can be stored, then move existing logins across without changing what they can do. */
{ const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get();
  if (row && !/'management'/.test(row.sql)) {
    const cols = db.prepare('PRAGMA table_info(users)').all();
    const def = cols.map(c => c.name === 'id' ? 'id INTEGER PRIMARY KEY' : c.name === 'username' ? 'username TEXT NOT NULL UNIQUE COLLATE NOCASE' : c.name === 'role' ? "role TEXT NOT NULL CHECK(role IN ('admin','accounting','hr','management','sales','viewonly','staff','viewer'))" : c.name + ' ' + (c.type || 'TEXT') + (c.notnull ? ' NOT NULL' : '') + (c.dflt_value !== null && c.dflt_value !== undefined ? ' DEFAULT ' + c.dflt_value : '')).join(', ');
    const names = cols.map(c => c.name).join(',');
    db.exec('PRAGMA foreign_keys = OFF'); db.exec('BEGIN');
    try { db.exec('CREATE TABLE users_new(' + def + ')'); db.exec('INSERT INTO users_new(' + names + ') SELECT ' + names + ' FROM users'); db.exec('DROP TABLE users'); db.exec('ALTER TABLE users_new RENAME TO users'); db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
    db.exec('PRAGMA foreign_keys = ON');
  } }
/* Old roles to the six new ones. Tiles (the can_ flags) are kept exactly as they were, except the old Sales login, which is now a Teams-only login. */
if (db.prepare("SELECT 1 FROM users WHERE role IN ('staff','viewer') OR (role='sales' AND can_acct=1)").get()) {
  db.exec(`UPDATE users SET role='hr' WHERE role IN ('staff','viewer') AND can_acct=0 AND can_payroll=1;
    UPDATE users SET role='sales' WHERE role='staff' AND can_acct=0 AND can_teams=1;
    UPDATE users SET role='management' WHERE role='viewer' AND can_acct=1;
    UPDATE users SET role='viewonly' WHERE role='viewer';
    UPDATE users SET role='accounting' WHERE role='staff';
    UPDATE users SET can_acct=0, can_teams=1, can_payroll=0 WHERE role='sales' AND can_acct=1;`);
}

/* ---------- Books and payroll: held in memory, mirrored to SQLite on every change ---------- */
let STATE = null, PAY = null, REV = 0;
const cache = {}; Object.values(BOOK_T).concat(Object.values(PAY_T)).forEach(t => { cache[t] = new Map(); });
const getMeta = k => { const r = db.prepare('SELECT value FROM meta WHERE key=?').get(k); return r ? JSON.parse(r.value) : null; };
const PUSH_LOCAL = process.env.TCN_PUSH_TEST === '1';
const vapidKeys = () => { let v = getMeta('vapid'); if (!v) { v = webpush.makeVapid(); putMeta.run('vapid', JSON.stringify(v)); } return v; };
/* Tell a person's phones and computers about something new. Never blocks the request, and drops alerts that were turned off. */
function pushTo(userIds, payload) {
  try {
    const v = vapidKeys(), origin = getMeta('push_origin') || 'https://localhost';
    for (const id of new Set(userIds)) for (const s of db.prepare('SELECT id,endpoint,p256dh,auth FROM push_subs WHERE user_id=?').all(id)) {
      webpush.send(s, payload, v, origin).then(code => { if (code === 404 || code === 410 || code === 403) db.prepare('DELETE FROM push_subs WHERE id=?').run(s.id); }).catch(() => {});
    }
  } catch (e) { /* alerts are a convenience; the message itself is already saved */ }
}
const putMeta = db.prepare('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
const numOf = id => Number(String(id).replace(/\D/g, '')) || 0;

function loadTable(t) { cache[t].clear(); const out = []; for (const r of db.prepare('SELECT id, data FROM ' + t + ' ORDER BY n').all()) { out.push(JSON.parse(r.data)); cache[t].set(r.id, r.data); } return out; }
function loadAll() {
  const settings = getMeta('settings');
  if (settings) {
    const s = { v: 2, example: !!getMeta('example'), settings, seq: getMeta('seq') };
    for (const [k, t] of Object.entries(BOOK_T)) s[k] = loadTable(t);
    s.accounts.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
    s.seq = Object.assign({ order: 0, quote: 0, po: 0, dr: 0, cn: 0, scn: 0, recon: 0, wh: 1, attach: 0, cc: 0, proj: 0, task: 0 }, s.seq);
    if (!s.warehouses.length) s.warehouses.push({ id: 'w1', name: 'Main warehouse', active: true });
    db.prepare('DELETE FROM attach_data WHERE id NOT IN (' + (s.attach.map(a => "'" + a.id.replace(/[^A-Za-z0-9]/g, '') + "'").join(',') || "''") + ')').run(); STATE = s;
    const p = { v: 1, settings: getMeta('pay_settings') || payroll.PAY_DEFAULTS, seq: Object.assign({ emp: 0, run: 0, hol: 0, leave: 0, loan: 0, dtr: 0, lreq: 0 }, getMeta('pay_seq') || {}) };
    for (const [k, t] of Object.entries(PAY_T)) p[k] = loadTable(t);
    PAY = p;
  }
  REV = getMeta('rev') || 0;
}
function diff(tbl, arr) {
  arr = arr || []; const put = [], seen = new Set();
  for (const x of arr) { seen.add(x.id); const j = JSON.stringify(x); if (cache[tbl].get(x.id) !== j) put.push([x, j]); }
  const del = []; for (const id of cache[tbl].keys()) if (!seen.has(id)) del.push(id);
  return { put, del };
}
const act = require('./activity.js')({ db, getMeta, putMeta });
const chg = require('./changes.js')({ db });
const boss = require('./public/boss.js');
let SKIP_ACT = false; // set while the books are being replaced wholesale (start over, example data, restore)
let HREV = 0; // bumps on time-record changes only, so people with the books open are not made to reload them
function commit(nextBooks, nextPay, audit) {
  const plan = [];
  if (nextBooks) for (const [k, t] of Object.entries(BOOK_T)) plan.push([t, diff(t, nextBooks[k])]);
  if (nextPay) for (const [k, t] of Object.entries(PAY_T)) plan.push([t, diff(t, nextPay[k])]);
  db.exec('BEGIN IMMEDIATE');
  try {
    if (nextBooks) { putMeta.run('settings', JSON.stringify(nextBooks.settings)); putMeta.run('seq', JSON.stringify(nextBooks.seq)); putMeta.run('example', JSON.stringify(!!nextBooks.example)); }
    if (nextPay) { putMeta.run('pay_settings', JSON.stringify(nextPay.settings)); putMeta.run('pay_seq', JSON.stringify(nextPay.seq)); }
    if (nextBooks) putMeta.run('rev', JSON.stringify(REV + 1));
    for (const [t, d] of plan) {
      const ins = db.prepare('INSERT OR REPLACE INTO ' + t + '(id,n,data) VALUES(?,?,?)');
      for (const [x, j] of d.put) ins.run(x.id, numOf(x.id), j);
      for (const id of d.del) db.prepare('DELETE FROM ' + t + ' WHERE id=?').run(id);
    }
    if (nextBooks && !SKIP_ACT) act.record(plan, nextBooks, (t, id) => cache[t].get(id) || null, audit && audit.user);
    if (nextBooks && !SKIP_ACT) chg.record(plan, (t, id) => cache[t].get(id) || null, audit && audit.user);
    if (audit) db.prepare('INSERT INTO audit(at,user_id,user_name,action,detail) VALUES(?,?,?,?,?)').run(new Date().toISOString(), audit.user.id, audit.user.name, audit.action, audit.detail || '');
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  for (const [t, d] of plan) { for (const [x, j] of d.put) cache[t].set(x.id, j); for (const id of d.del) cache[t].delete(id); }
  if (nextBooks) REV++; else HREV++;
  if (nextBooks) STATE = nextBooks; if (nextPay) PAY = nextPay;
}
loadAll();
act.seedIfNeeded(STATE);
function logAudit(user, action, detail) { db.prepare('INSERT INTO audit(at,user_id,user_name,action,detail) VALUES(?,?,?,?,?)').run(new Date().toISOString(), user ? user.id : null, user ? user.name : '', action, detail || ''); }

/* ---------- Operations ---------- */
const bad = m => { const e = new Error(m); e.status = 400; throw e; };
const N = x => { const v = Number(x); return Number.isFinite(v) ? v : 0; };
const sInt = x => { const v = Math.round(N(x)); if (Math.abs(v) > 1e13) bad('Invalid amount.'); return v; };
const str = (x, max) => String(x == null ? '' : x).slice(0, max || 300);
const arrOpt = (x, max) => (x === undefined || x === null ? [] : arr(x, max));
const arr = (x, max) => { if (!Array.isArray(x) || x.length > (max || 200)) bad('Invalid request.'); return x; };
const srvToday = a => { const srv = core.isoDate(new Date(Date.now() + 86400000)); const t = str(a && a.today, 10); return core.validDate(t) && t <= srv ? t : core.isoDate(new Date()); };
const cleanItems = items => arr(items).map(i => ({ itemId: str(i.itemId, 20) || null, desc: str(i.desc, 300), qty: i.qty === undefined || i.qty === '' ? 1 : N(i.qty), price: sInt(i.price), vat: str(i.vat, 10), account: str(i.account, 20), tracking: arrOpt(i.tracking, 500).map(t => ({ no: str(t && t.no, 40), qty: N(t && t.qty) })) }));
const cleanInputs = obj => {
  const out = {}; if (!obj || typeof obj !== 'object') return out;
  for (const [id, v] of Object.entries(obj).slice(0, 500)) {
    if (!/^p\d+$/.test(id) || !v || typeof v !== 'object') continue;
    out[id] = { include: v.include !== false, noAuto: !!v.noAuto, daysWorked: N(v.daysWorked), daysAbsent: N(v.daysAbsent), lateMin: N(v.lateMin), otHours: N(v.otHours), ndHours: N(v.ndHours), holidayPay: sInt(v.holidayPay), regHolWorked: N(v.regHolWorked), regHolUnworked: N(v.regHolUnworked), specHolWorked: N(v.specHolWorked), otherTaxable: sInt(v.otherTaxable), otherNonTaxable: sInt(v.otherNonTaxable),
      amount: v.amount === undefined || v.amount === '' || v.amount === null ? undefined : sInt(v.amount), loans: (Array.isArray(v.loans) ? v.loans.slice(0, 10) : []).map(l => ({ kind: ['sss', 'hdmf', 'advance', 'other'].includes(l.kind) ? l.kind : 'other', label: str(l.label, 60), amount: sInt(l.amount) })) };
  }
  return out;
};
const fresh = (s, keep) => { const n = core.newState({ name: keep.name, currency: keep.currency }); Object.keys(s).forEach(k => delete s[k]); Object.assign(s, n); };

const cleanTrackMap = m => { const o = {}; if (m && typeof m === 'object') Object.keys(m).slice(0, 100).forEach(k => { if (/^\d+$/.test(k)) o[k] = arrOpt(m[k], 500).map(t => ({ no: str(t && t.no, 40), qty: N(t && t.qty) })); }); return o; };
const ATT_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'text/plain', 'text/csv', 'application/msword', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
const ATT_MAX = 3 * 1024 * 1024, ATT_REFS = { doc: 'docs', order: 'orders', entry: 'entries', party: 'parties' };
const IMG_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
/* Looks inside an uploaded file, not just at what it claims to be. This is not a full antivirus, but it stops disguised programs, macro documents and active PDFs. */
function fileCheck(type, b64) {
  const buf = Buffer.from(b64, 'base64'), h = buf.subarray(0, 8), starts = (...v) => v.every((x, i) => h[i] === x), has = s => buf.includes(s, 0, 'latin1');
  if (starts(0x4d, 0x5a) || starts(0x7f, 0x45, 0x4c, 0x46) || starts(0x23, 0x21) || starts(0xca, 0xfe, 0xba, 0xbe) || starts(0xcf, 0xfa, 0xed, 0xfe) || starts(0xce, 0xfa, 0xed, 0xfe)) return 'That file is a program, not a document.';
  const wrong = 'The file does not match its type.';
  if (type === 'application/pdf') { if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') return wrong; if (/\/(Launch|JavaScript|JS|EmbeddedFile|RichMedia)\b/.test(buf.toString('latin1'))) return 'PDFs with scripts, launch actions or embedded files are not allowed. Print it to a new PDF and attach that.'; return null; }
  if (type === 'image/jpeg') return starts(0xff, 0xd8, 0xff) ? null : wrong;
  if (type === 'image/png') return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) ? null : wrong;
  if (type === 'image/webp') return h.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP' ? null : wrong;
  if (type.includes('openxmlformats')) { if (!starts(0x50, 0x4b, 0x03, 0x04)) return wrong; return has('vbaProject') ? 'Documents with macros are not allowed.' : null; }
  if (type === 'application/msword' || type === 'application/vnd.ms-excel') { if (!starts(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)) return wrong; return has('VBA') || buf.includes(Buffer.from('M\0a\0c\0r\0o\0s\0', 'latin1')) ? 'Documents with macros are not allowed.' : null; }
  if (type === 'text/plain' || type === 'text/csv') return buf.subarray(0, 65536).includes(0) ? wrong : null;
  return wrong;
}
function setItemImage(s, item, image) {
  if (image === null || image === '') { db.prepare('DELETE FROM item_images WHERE id=?').run(item.id); item.img = 0; return; }
  if (typeof image !== 'string' || image.length > 300000 || !IMG_RE.test(image)) bad('That picture is not valid or is too large.');
  { const m = /^data:(image\/[a-z]+);base64,(.*)$/.exec(image); if (fileCheck(m[1], m[2])) bad('That picture is not valid.'); }
  db.prepare('INSERT INTO item_images(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(item.id, image);
  item.img = (item.img || 0) + 1;
}
/* Employee photos and time in/out selfies. Small JPEGs kept apart from the records; ids: pe-<employee> and s-<time record>-in|out. */
const PIC_ID = /^(pe-p\d+|s-d\d+-(in|out))$/;
function picCheck(image, max) {
  if (typeof image !== 'string' || image.length > max || !IMG_RE.test(image)) bad('That picture is not valid or is too large.');
  const m = /^data:(image\/[a-z]+);base64,(.*)$/.exec(image); if (fileCheck(m[1], m[2])) bad('That picture is not valid.'); return image;
}
const setPic = (id, image) => db.prepare('INSERT INTO pics(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(id, image);
const delPic = (id) => db.prepare('DELETE FROM pics WHERE id=?').run(id);
const SELFIE_MAX = 120000, FACE_MAX = 160000;
const docArgs = (a) => ({ atc: str(a.atc, 8), kind: a.kind, party: str(a.party, 150), tin: str(a.tin, 30), number: str(a.number, 40), ref: str(a.ref, 60), date: str(a.date, 10), due: str(a.due, 10), project: str(a.project, 100), vatMode: a.vatMode, vatAdj: a.vatAdj, vatPct: a.vatPct === '' || a.vatPct == null ? '' : N(a.vatPct), vatAmt: sInt(a.vatAmt), ewtRate: N(a.ewtRate), items: cleanItems(a.items), cc: str(a.cc, 20), wh: str(a.wh, 20), cur: str(a.cur, 3) || 'PHP', rate: Number(a.rate) || 0, poNo: str(a.poNo, 40), allowDup: a.allowDup === true, replaces: str(a.replaces, 20), reason: str(a.reason, 200) });
function empOf(p, u) { const e = u.emp_id && p.employees.find(x => x.id === u.emp_id && x.status === 'active'); if (!e) bad('Your login is not linked to an employee record. Ask HR to link it.'); return e; }
const OPS = {
  logFollowUp: { need: 'staff', run: (s, a, p, u) => b2.logFollowUp(s, { party: str(a.party, 150), date: str(a.date, 10), channel: str(a.channel, 10), note: str(a.note, 300), promise: str(a.promise, 10), by: u ? u.name : '' }) },
  setAcctBudget: { need: 'staff', run: (s, a) => 'Budget for ' + b2.setAcctBudget(s, { year: str(a.year, 4), amounts: Object.fromEntries(Object.entries(a.amounts && typeof a.amounts === 'object' ? a.amounts : {}).slice(0, 500).map(([k, v]) => [str(k, 20), sInt(v)])) }) },
  saveCostCenter: { need: 'admin', run: (s, a) => core.saveCostCenter(s, { id: str(a.id, 20), name: str(a.name, 50), active: a.active }).name },
  saveTask: { need: 'staff', run: (s, a) => core.saveTask(s, { id: str(a.id, 20), projectId: str(a.projectId, 20), parentId: str(a.parentId, 20), title: str(a.title, 200), notes: str(a.notes, 1000), assignee: str(a.assignee, 40), status: str(a.status, 12), priority: str(a.priority, 12), start: str(a.start, 10), due: str(a.due, 10), after: str(a.after, 20) }).title },
  setTaskStatus: { need: 'staff', run: (s, a) => { const t = core.setTaskStatus(s, str(a.id, 20), str(a.status, 12)); return t.title + ' – ' + core.TASK_STATUS[t.status]; } },
  myTaskStatus: { need: 'staff', run: (s, a, p, u) => { const t = (s.tasks || []).find(x => x.id === str(a.id, 20)); if (!t || !u || t.assignee !== u.username) bad('That task is not assigned to you.'); const r = core.setTaskStatus(s, t.id, str(a.status, 12)); return r.title + ' – ' + core.TASK_STATUS[r.status]; } },
  deleteTask: { need: 'staff', run: (s, a) => core.deleteTask(s, str(a.id, 20)).title },
  saveProject: { need: 'staff', run: (s, a) => core.saveProject(s, { id: str(a.id, 20), name: str(a.name, 100), customer: str(a.customer, 150), status: str(a.status, 12), start: str(a.start, 10), end: str(a.end, 10), manager: str(a.manager, 80), notes: str(a.notes, 500) }).name },
  saveWarehouse: { need: 'admin', run: (s, a) => core.saveWarehouse(s, { id: str(a.id, 20), name: str(a.name, 60), active: a.active }).name },
  transferStock: { need: 'staff', run: (s, a) => { const r = core.transferStock(s, { itemId: str(a.itemId, 20), from: str(a.from, 20), to: str(a.to, 20), qty: N(a.qty), date: str(a.date, 10), tracking: arrOpt(a.tracking, 500).map(t => ({ no: str(t && t.no, 40), qty: N(t && t.qty) })) }); return r.qty + ' ' + r.item + ' from ' + r.from + ' to ' + r.to; } },
  progressBill: { need: 'staff', run: (s, a) => { const d = core.progressBill(s, { id: str(a.id, 20), date: str(a.date, 10), due: str(a.due, 10), pct: N(a.pct), number: str(a.number, 40) }); return d.number; } },
  addAttachment: { need: 'staff', run: (s, a) => {
    const ref = String(a.ref), tbl = ATT_REFS[ref]; if (!tbl) bad('Choose what to attach the file to.');
    const rid = str(a.rid, 20); if (!s[tbl].some(x => x.id === rid)) bad('That record was not found.');
    const type = str(a.type, 120); if (!ATT_TYPES.has(type)) bad('That file type is not allowed. Use PDF, pictures, Word, Excel, CSV or text.');
    const data = typeof a.data === 'string' ? a.data : ''; if (!data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) bad('The file could not be read.');
    const size = Math.floor(data.length * 3 / 4); if (size > ATT_MAX) bad('Files can be up to 3 MB.');
    { const why = fileCheck(type, data); if (why) bad(why); }
    if (s.attach.filter(x => x.ref === ref && x.rid === rid).length >= 20) bad('That record already has 20 files.');
    const name = str(a.name, 120).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_') || 'file';
    s.seq.attach = (s.seq.attach || 0) + 1; const id = 't' + s.seq.attach; s.attach.push({ id, ref, rid, name, type, size });
    db.prepare('INSERT INTO attach_data(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(id, data); return name; } },
  deleteAttachment: { need: 'staff', run: (s, a) => { const i = s.attach.findIndex(x => x.id === str(a.id, 20)); if (i < 0) bad('File not found.'); const [x] = s.attach.splice(i, 1); db.prepare('DELETE FROM attach_data WHERE id=?').run(x.id); return x.name; } },
  'payroll.saveHoliday': { need: 'payroll', pay: true, run: (s, a, p) => payroll.saveHoliday(p, { id: str(a.id, 20), date: str(a.date, 10), name: str(a.name, 80), type: a.type }).name },
  'payroll.deleteHoliday': { need: 'payroll', pay: true, run: (s, a, p) => payroll.deleteHoliday(p, str(a.id, 20)).name },
  'payroll.starterHolidays': { need: 'payroll', pay: true, run: (s, a, p) => { const y = Math.floor(N(a.year)); if (!(y >= 2000 && y <= 2100)) bad('Enter a year.'); return payroll.loadStarterHolidays(p, y) + ' holidays added for ' + y; } },
  'payroll.saveLeave': { need: 'payroll', pay: true, run: (s, a, p) => { const l = payroll.saveLeave(p, { emp: str(a.emp, 20), date: str(a.date, 10), days: N(a.days), type: str(a.type, 12), note: str(a.note, 150) }); return l.days + ' day(s) ' + l.type; } },
  'payroll.saveLoan': { need: 'payroll', pay: true, run: (s, a, p) => { const L = payroll.saveLoan(s, p, { empId: str(a.empId, 20), kind: str(a.kind, 10), label: str(a.label, 80), principal: sInt(a.principal), amort: sInt(a.amort), start: str(a.start, 10), ref: str(a.ref, 60), account: str(a.account, 20), date: str(a.date, 10) }); return payroll.LOAN_KINDS[L.kind] + ' saved'; } },
  'payroll.cancelLoan': { need: 'payroll', pay: true, run: (s, a, p) => { payroll.cancelLoan(p, str(a.id, 20)); return 'Loan closed'; } },
  'hr.clockIn': { need: 'hr', pay: true, hr: true, run: (s, a, p, u) => { const pic = a.photo ? picCheck(a.photo, SELFIE_MAX) : null; const r = tk.clockIn(p, empOf(p, u), Date.now(), u.name, { geo: a.geo, pic: !!pic, where: str(a.where, 10) }); if (pic) setPic('s-' + r.id + '-in', pic); return 'Timed in ' + r.in; } },
  'hr.clockOut': { need: 'hr', pay: true, hr: true, run: (s, a, p, u) => { const pic = a.photo ? picCheck(a.photo, SELFIE_MAX) : null; const r = tk.clockOut(p, empOf(p, u), Date.now(), u.name, { geo: a.geo, pic: !!pic }); if (pic) setPic('s-' + r.id + '-out', pic); return 'Timed out ' + r.out; } },
  'hr.saveMyInfo': { need: 'hr', pay: true, hr: true, run: (s, a, p, u) => { const e = empOf(p, u); payroll.saveMyInfo(p, e.id, { mobile: str(a.mobile, 30), email: str(a.email, 100), address: str(a.address, 250), birthdate: str(a.birthdate, 10), emName: str(a.emName, 100), emPhone: str(a.emPhone, 30), emRel: str(a.emRel, 40) }); if (a.photo === '') { delPic('pe-' + e.id); e.photoV = 0; } else if (typeof a.photo === 'string') { setPic('pe-' + e.id, picCheck(a.photo, FACE_MAX)); e.photoV = (e.photoV || 0) + 1; } return 'Your information was saved'; } },
  'hr.addMyFile': { need: 'hr', pay: true, hr: true, run: (s, a, p, u) => { const e = empOf(p, u); const kind = ['training', 'bir2316', 'other'].includes(a.kind) ? a.kind : 'other';
    const type = str(a.type, 120); if (!ATT_TYPES.has(type)) bad('That file type is not allowed. Use PDF, pictures, Word, Excel, CSV or text.');
    const data = typeof a.data === 'string' ? a.data : ''; if (!data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) bad('The file could not be read.');
    const size = Math.floor(data.length * 3 / 4); if (size > ATT_MAX) bad('Files can be up to 3 MB.');
    { const why = fileCheck(type, data); if (why) bad(why); }
    e.docs = Array.isArray(e.docs) ? e.docs : []; if (e.docs.length >= 30) bad('You already have 30 files. Delete one first.');
    const name = str(a.name, 120).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_') || 'file';
    p.seq.edoc = (p.seq.edoc || 0) + 1; const id = 'q' + p.seq.edoc; e.docs.push({ id, kind, name, type, size, at: new Date().toISOString().slice(0, 10) });
    db.prepare('INSERT INTO emp_files(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(id, data); return name + ' was added'; } },
  'hr.deleteMyFile': { need: 'hr', pay: true, hr: true, run: (s, a, p, u) => { const e = empOf(p, u); const i = (e.docs || []).findIndex(d => d.id === str(a.id, 20)); if (i < 0) bad('File not found.'); const [d] = e.docs.splice(i, 1); db.prepare('DELETE FROM emp_files WHERE id=?').run(d.id); return d.name + ' was deleted'; } },
  'hr.requestLeave': { need: 'hr', pay: true, hr: true, run: (s, a, p, u) => { const q = tk.requestLeave(p, empOf(p, u), { date: str(a.date, 10), days: N(a.days), type: str(a.type, 10), note: str(a.note, 150), asked: new Date().toISOString().slice(0, 10) }); return 'Leave requested from ' + q.date; } },
  'hr.pettySubmit': { need: 'hr', pay: true, run: (s, a, p, u) => { const e = empOf(p, u);
    const type = str(a.type, 120); if (!ATT_TYPES.has(type) || !/^(image\/|application\/pdf)/.test(type)) bad('Attach a photo or PDF of the receipt.');
    const data = typeof a.data === 'string' ? a.data : ''; if (!data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) bad('The receipt could not be read.');
    const size = Math.floor(data.length * 3 / 4); if (size > ATT_MAX) bad('The receipt can be up to 3 MB.'); { const why = fileCheck(type, data); if (why) bad(why); }
    if ((s.petty || []).filter(c => c.emp === e.id && c.status === 'pending').length >= 20) bad('You already have 20 claims waiting. Wait for them to be approved.');
    const name = str(a.name, 120).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_') || 'receipt';
    const c = core.submitPetty(s, { emp: e.id, empName: e.name, date: str(a.date, 10), vendor: str(a.vendor, 120), desc: str(a.desc, 200), cat: str(a.cat, 12), amount: Math.round(N(a.amount) * 100), vat: !!a.vat, receipt: { name, type, size }, at: new Date().toISOString().slice(0, 10) });
    db.prepare('INSERT INTO emp_files(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(c.id, data); return c.no + ' was sent for approval'; } },
  'hr.pettyCancel': { need: 'hr', pay: true, run: (s, a, p, u) => { const e = empOf(p, u); const c = core.cancelPetty(s, str(a.id, 20), e.id); db.prepare('DELETE FROM emp_files WHERE id=?').run(c.id); return c.no + ' was withdrawn'; } },
  pettyReplenish: { need: 'staff', run: (s, a) => { const e = core.replenishPetty(s, { date: str(a.date, 10), amount: Math.round(N(a.amount) * 100), from: str(a.from, 20), memo: str(a.memo, 150), ref: str(a.ref, 40) }); return e.no; } },
  pettyDecide: { need: 'staff', run: (s, a, p, u) => { const x = core.decidePetty(s, { id: str(a.id, 20), decision: a.decision === 'reject' ? 'reject' : 'approve', account: str(a.account, 20), vat: !!a.vat, date: str(a.date, 10), note: str(a.note, 200), project: str(a.project, 100), by: u ? u.name : '', today: new Date().toISOString().slice(0, 10) }); return x.no + ' ' + x.status; } },
  'hr.cancelLeaveReq': { need: 'hr', pay: true, hr: true, run: (s, a, p, u) => { tk.cancelLeaveReq(p, empOf(p, u), str(a.id, 20)); return 'Leave request cancelled'; } },
  'hr.saveDtr': { need: 'payroll', pay: true, hr: true, run: (s, a, p, u) => { const r = tk.saveDtr(p, { emp: str(a.emp, 20), date: str(a.date, 10), in: str(a.in, 5), out: str(a.out, 5), note: str(a.note, 150), where: str(a.where, 10), otApproved: a.otApproved === undefined || a.otApproved === '' ? undefined : N(a.otApproved) }, u.name); return 'Time record ' + r.date; } },
  'hr.deleteDtr': { need: 'payroll', pay: true, hr: true, run: (s, a, p) => { const r = tk.deleteDtr(p, str(a.id, 20)); delPic('s-' + r.id + '-in'); delPic('s-' + r.id + '-out'); return 'Deleted time record ' + r.date; } },
  'hr.decideOt': { need: 'payroll', pay: true, hr: true, run: (s, a, p, u) => { const r = tk.decideOt(p, { id: str(a.id, 20), approve: !!a.approve, minutes: a.minutes === undefined || a.minutes === '' ? undefined : N(a.minutes) }, u.name); return 'Overtime ' + r.otStatus + ' ' + r.date; } },
  'hr.decideLeave': { need: 'payroll', pay: true, hr: true, run: (s, a, p, u) => { const q = tk.decideLeave(p, { id: str(a.id, 20), approve: !!a.approve, reason: str(a.reason, 150) }, u.name); return 'Leave ' + q.status; } },
  'hr.importDtr': { need: 'payroll', pay: true, hr: true, run: (s, a, p, u) => { const rows = arr(a.rows, 3000).map(x => ({ no: str(x.no, 30), date: str(x.date, 10), in: str(x.in, 5), out: str(x.out, 5) })); const r = tk.importDtr(p, rows, u.name); if (r.problems.length) bad(r.problems.slice(0, 8).join(' ') + (r.problems.length > 8 ? ' (and ' + (r.problems.length - 8) + ' more.) Nothing was imported.' : ' Nothing was imported.')); return 'Imported ' + r.added + ' new and ' + r.updated + ' updated time records'; } },
  'hr.saveProfile': { need: 'payroll', pay: true, hr: true, run: (s, a, p, u) => { const e0 = p.employees.find(x => x.id === str(a.id, 20)); if (!e0) bad('Employee not found.'); const snap = hrx.hxSnap(e0); const e = hrx.saveProfile(p, e0.id, { dept: str(a.dept, 60), branch: str(a.branch, 60), managerId: str(a.managerId, 20), regDate: str(a.regDate, 10), contractEnd: str(a.contractEnd, 10), bankName: str(a.bankName, 40), bankAcct: str(a.bankAcct, 30), shiftId: a.shiftId === undefined ? undefined : str(a.shiftId, 20), nd: a.nd === undefined ? undefined : a.nd !== false }); hrx.logChanges(p, e, snap, u.name, todayP(p)); return 'People file of ' + e.name; } },
  'hr.saveShifts': { need: 'payroll', pay: true, hr: true, run: (s, a, p) => { tk.saveShifts(p, arr(a.shifts, 20).map(x => ({ id: str(x.id, 20), name: str(x.name, 40), start: str(x.start, 5), end: str(x.end, 5), restDays: arr(x.restDays || [], 7) }))); return 'Shifts'; } },
  'hr.saveNd': { need: 'payroll', pay: true, hr: true, run: (s, a, p) => { tk.saveNdSettings(p, { on: !!a.on, pct: N(a.pct) }); return 'Night differential'; } },
  'hr.saveLeavePolicy': { need: 'payroll', pay: true, hr: true, run: (s, a, p) => { const b = a.benefit && typeof a.benefit === 'object' ? a.benefit : {}, ben = {}; Object.keys(payroll.LEAVE_BENEFITS).forEach(k => { const x = b[k] || {}; ben[k] = { days: N(x.days), paid: !!x.paid }; }); hrx.saveLeavePolicy(p, { carryMax: N(a.carryMax), benefit: ben }); return 'Leave rules'; } },
  'hr.saveChecklists': { need: 'payroll', pay: true, hr: true, run: (s, a, p) => { hrx.saveChecklists(p, { onboarding: str(a.onboarding, 6000), offboarding: str(a.offboarding, 6000) }); return 'Checklists'; } },
  'hr.toggleCheck': { need: 'payroll', pay: true, hr: true, run: (s, a, p, u) => { const e = hrx.toggleCheck(p, str(a.id, 20), str(a.kind, 12), str(a.label, 120), !!a.done, u.name, todayP(p)); return (a.done ? 'Ticked' : 'Unticked') + ' for ' + e.name; } },
  'hr.startSep': { need: 'payroll', pay: true, hr: true, run: (s, a, p, u) => { const e = hrx.startSeparation(p, str(a.id, 20), { date: str(a.date, 10), kind: str(a.kind, 20), reason: str(a.reason, 300), noticeDate: str(a.noticeDate, 10) }, u.name, todayP(p)); return 'Separation of ' + e.name; } },
  'hr.cancelSep': { need: 'payroll', pay: true, hr: true, run: (s, a, p) => { const e = hrx.cancelSeparation(p, str(a.id, 20)); return 'Separation cancelled for ' + e.name; } },
  'hr.finishSep': { need: 'payroll', pay: true, hr: true, run: (s, a, p, u) => { const e = hrx.finishSeparation(p, str(a.id, 20), u.name, todayP(p)); return e.name + ' is now inactive'; } },
  'hr.saveFinal': { need: 'payroll', pay: true, hr: true, run: (s, a, p, u) => { const fp = hrx.finalPay(p, str(a.id, 20), todayP(p), { convertLeave: a.convertLeave !== false, extra: arr(a.extra || [], 20).map(x => ({ label: str(x.label, 80), amount: sInt(x.amount) })) }); hrx.saveFinalPay(p, fp.empId, fp, u.name, todayP(p)); return 'Final pay worksheet of ' + fp.name; } },
  'hr.logCoe': { need: 'payroll', pay: true, hr: true, run: (s, a, p, u) => { const e = hrx.logCoe(p, str(a.id, 20), u.name, todayP(p), str(a.purpose, 120)); return 'Certificate of employment for ' + e.name; } },
  'hr.savePolicy': { need: 'payroll', pay: true, hr: true, run: (s, a, p, u) => { const x = hrx.savePolicy(p, { id: str(a.id, 20), title: str(a.title, 120), body: str(a.body, 20000), newVersion: !!a.newVersion }, u.name, todayP(p)); return 'Policy ' + x.title + ' (version ' + x.v + ')'; } },
  'hr.deletePolicy': { need: 'payroll', pay: true, hr: true, run: (s, a, p) => { const x = hrx.deletePolicy(p, str(a.id, 20)); return 'Policy ' + x.title + ' deleted'; } },
  'hr.ackPolicy': { need: 'hr', pay: true, hr: true, run: (s, a, p, u) => { const x = hrx.ackPolicy(p, empOf(p, u), str(a.id, 20), todayP(p)); return 'Signed off ' + x.title; } },
  'hr.saveTimeSettings': { need: 'payroll', pay: true, hr: true, run: (s, a, p) => { tk.saveTimeSettings(p, { start: str(a.start, 5), end: str(a.end, 5), breakMin: N(a.breakMin), graceMin: N(a.graceMin), otMin: N(a.otMin), restDays: arr(a.restDays || [], 7), tz: str(a.tz, 60) }); tk.saveClockSettings(p, { loc: str(a.loc, 10), photo: str(a.photo, 10), lat: a.lat === '' || a.lat == null ? '' : N(a.lat), lng: a.lng === '' || a.lng == null ? '' : N(a.lng), radius: N(a.radius) }); return 'Time settings saved'; } },
  'payroll.deleteLeave': { need: 'payroll', pay: true, run: (s, a, p) => { payroll.deleteLeave(p, str(a.id, 20)); return 'Leave entry removed'; } },
  setLockDate: { need: 'admin', run: (s, a) => { const d = core.setLockDate(s, str(a.date, 10)); return d ? 'Books closed through ' + d : 'Books reopened'; } },
  setNumbering: { need: 'admin', run: (s, a) => { const pre = {}, nx = {}; for (const k of Object.keys(core.DEFAULT_PREFIXES)) { pre[k] = str((a.prefixes || {})[k], 8); const v = (a.next || {})[k]; if (v !== undefined && v !== '') nx[k] = N(v); } core.setNumbering(s, { prefixes: pre, next: nx }); return 'Numbering changed'; } },
  setBudget: { need: 'staff', run: (s, a) => 'Budget ' + core.setBudget(s, { project: str(a.project, 100), revenue: sInt(a.revenue), cost: sInt(a.cost), note: str(a.note, 200) }) },
  saveOrder: { need: 'staff', run: (s, a) => { const o = core.saveOrder(s, { id: str(a.id, 20), kind: a.kind, number: str(a.number, 40), party: str(a.party, 150), tin: str(a.tin, 30), date: str(a.date, 10), due: str(a.due, 10), project: str(a.project, 100), vatMode: a.vatMode, ewtRate: N(a.ewtRate), notes: str(a.notes, 500), cc: str(a.cc, 20), fromId: str(a.fromId, 20), items: cleanItems(a.items) }); return o.number + ' ' + o.party; } },
  followUpOrder: { need: 'staff', run: (s, a) => { const o = core.followUpOrder(s, { id: str(a.id, 20), to: str(a.to, 4), date: str(a.date, 10), due: str(a.due, 10) }); return o.number; } },
  setOrderStatus: { need: 'staff', run: (s, a) => { const o = core.setOrderStatus(s, { id: str(a.id, 20), status: str(a.status, 12), receivedBy: str(a.receivedBy, 100), date: str(a.date, 10) }); return o.number + ' ' + o.status; } },
  convertOrder: { need: 'staff', run: (s, a) => { const d = core.convertOrder(s, { id: str(a.id, 20), date: str(a.date, 10), due: str(a.due, 10), number: str(a.number, 40), wh: str(a.wh, 20), tracking: cleanTrackMap(a.tracking) }); return d.number; } },
  createCredit: { need: 'staff', run: (s, a) => { const e = core.createCredit(s, { docId: str(a.docId, 20), date: str(a.date, 10), reason: str(a.reason, 200), restock: !!a.restock, lines: arr(a.lines, 100).map(l => ({ index: N(l.index), qty: N(l.qty) })) }); return e.memo; } },
  createDelivery: { need: 'staff', run: (s, a) => { const o = core.createDelivery(s, { invoiceId: str(a.invoiceId, 20), date: str(a.date, 10), deliverTo: str(a.deliverTo, 300), driver: str(a.driver, 100), notes: str(a.notes, 300), lines: arr(a.lines, 100).map(l => ({ index: N(l.index), qty: N(l.qty) })) }); return o.number + ' for ' + o.invoiceNo; } },
  landedCost: { need: 'staff', run: (s, a) => { const e = core.landedCost(s, { billId: str(a.billId, 20), date: str(a.date, 10), amount: sInt(a.amount), account: str(a.account, 20), basis: a.basis, memo: str(a.memo, 300) }); return e.memo; } },
  saveRecon: { need: 'staff', run: (s, a) => { const r = core.saveRecon(s, { account: str(a.account, 20), date: str(a.date, 10), statementBalance: sInt(a.statementBalance), keys: arr(a.keys, 5000).map(k => str(k, 30)) }); return r.id + ' ' + r.keys.length + ' lines'; } },
  deleteRecon: { need: 'admin', run: (s, a) => { const r = core.deleteRecon(s, str(a.id, 20)); return r.id; } },
  postEntry: { need: 'staff', run: (s, a) => { const lines = arr(a.lines).map(l => ({ acct: str(l.acct, 20), debit: sInt(l.debit), credit: sInt(l.credit), cc: str(l.cc, 20) })); core.manualEntryCheck(s, lines); const e = core.postEntry(s, { date: str(a.date, 10), memo: str(a.memo, 500), ref: str(a.ref, 100), project: str(a.project, 100), cc: str(a.cc, 20), partyId: str(a.partyId, 20), lines }); return e.no + ' ' + e.memo; } },
  createDoc: { need: 'staff', run: (s, a) => { const d = core.createDoc(s, docArgs({ ...a, replaces: '', reason: '' })); let paid = ''; if (a.payAccount && d.fx) bad('Record foreign currency payments with the Payment button so the exchange rate is saved.'); if (a.payAccount) { core.recordPayment(s, d.id, { date: d.date, amount: d.total - (d.ewt || 0), cwt: 0, account: str(a.payAccount, 20), ref: str(a.payRef, 60) }); paid = d.kind === 'invoice' ? ' (paid, sales receipt)' : ' (paid)'; } return d.number + ' ' + d.party + ' ' + (d.total / 100).toFixed(2) + paid; } },
  reissueDoc: { need: 'admin', run: (s, a) => { if (!str(a.replaces, 20)) bad('Choose the document to replace.'); const d = core.createDoc(s, docArgs(a)); return d.number + ' replaces ' + d.replaces; } },
  saveRecurring: { need: 'staff', run: (s, a) => { const p = a.payload || {}; const payload = a.kind === 'journal'
    ? { memo: str(p.memo, 200), ref: str(p.ref, 60), project: str(p.project, 100), cc: str(p.cc, 20), partyId: str(p.partyId, 20), lines: arr(p.lines).map(l => ({ acct: str(l.acct, 20), debit: sInt(l.debit), credit: sInt(l.credit), cc: str(l.cc, 20) })) }
    : { party: str(p.party, 150), tin: str(p.tin, 30), ref: str(p.ref, 60), project: str(p.project, 100), vatMode: p.vatMode, vatAdj: p.vatAdj, vatPct: p.vatPct === '' || p.vatPct == null ? '' : N(p.vatPct), vatAmt: sInt(p.vatAmt), ewtRate: N(p.ewtRate), atc: str(p.atc, 8), items: cleanItems(p.items).map(i => ({ itemId: i.itemId, desc: i.desc, qty: i.qty, price: i.price, vat: i.vat, account: i.account })), cc: str(p.cc, 20), wh: str(p.wh, 20) };
    const r = core.saveRecurring(s, { id: str(a.id, 20), name: str(a.name, 80), kind: a.kind, every: a.every, next: str(a.next, 10), end: str(a.end, 10), dueDays: N(a.dueDays), active: a.active !== false, payload }); return r.name; } },
  deleteRecurring: { need: 'staff', run: (s, a) => { core.deleteRecurring(s, str(a.id, 20)); return 'removed'; } },
  runRecurring: { need: 'staff', run: (s, a) => core.runRecurring(s, str(a.id, 20), srvToday(a)) },
  reclassify: { need: 'staff', run: (s, a) => { const n = core.reclassify(s, { type: a.type, id: str(a.id, 20), project: str(a.project, 100), cc: str(a.cc, 20) }); return a.type + ' ' + str(a.id, 20) + ' (' + n + ' entries)'; } },
  saveAsset: { need: 'staff', run: (s, a) => { const x = core.saveAsset(s, { id: str(a.id, 20), name: str(a.name, 120), acct: str(a.acct, 20), cost: sInt(a.cost), salvage: sInt(a.salvage), life: N(a.life), date: str(a.date, 10), location: str(a.location, 100), serial: str(a.serial, 80), note: str(a.note, 300), project: str(a.project, 100), cc: str(a.cc, 20), booked: str(a.booked, 7), acquire: a.acquire === 'post' ? 'post' : 'existing', paidFrom: str(a.paidFrom, 20), inputVat: sInt(a.inputVat) }); return x.tag + ' ' + x.name; } },
  deleteAsset: { need: 'admin', run: (s, a) => { core.deleteAsset(s, str(a.id, 20)); return 'removed'; } },
  runDepreciation: { need: 'admin', run: (s, a) => { const r = core.runDepreciation(s, str(a.through, 7), srvToday(a)); return r.months + ' months, ' + r.entries + ' entries, ' + (r.total / 100).toFixed(2); } },
  undoDepreciation: { need: 'admin', run: (s, a) => { core.undoDepreciation(s, str(a.ym, 7)); return str(a.ym, 7); } },
  disposeAsset: { need: 'admin', run: (s, a) => { const r = core.disposeAsset(s, { id: str(a.id, 20), date: str(a.date, 10), proceeds: sInt(a.proceeds), account: str(a.account, 20), gainAcct: str(a.gainAcct, 20), lossAcct: str(a.lossAcct, 20) }, srvToday(a)); return r.entry.no + ' gain ' + (r.gain / 100).toFixed(2); } },
  recordPayment: { need: 'staff', run: (s, a) => { const e = core.recordPayment(s, str(a.docId, 20), { date: str(a.date, 10), amount: sInt(a.amount), cwt: sInt(a.cwt), account: str(a.account, 20), ref: str(a.ref, 60), fxAmount: a.fxAmount === undefined ? undefined : sInt(a.fxAmount), fxRate: Number(a.fxRate) || 0 }); return e.no + ' ' + e.memo; } },
  receiveDeposit: { need: 'staff', run: (s, a) => { const e = core.receiveDeposit(s, { date: str(a.date, 10), party: str(a.party, 150), tin: str(a.tin, 30), amount: sInt(a.amount), account: str(a.account, 20), project: str(a.project, 100), cc: str(a.cc, 20), ref: str(a.ref, 60) }); return e.memo + ' ' + (e.lines[0].debit / 100).toFixed(2); } },
  saveParty: { need: 'staff', run: (s, a) => { const p = core.saveParty(s, { id: str(a.id, 20), name: str(a.name, 150), tin: str(a.tin, 30), address: str(a.address, 300), kind: a.kind, phone: str(a.phone, 40), email: str(a.email, 120) }); return p.name; } },
  saveItem: { need: 'staff', run: (s, a) => { const i = core.saveItem(s, { id: str(a.id, 20), sku: str(a.sku, 40), name: str(a.name, 150), brand: str(a.brand, 60), unit: str(a.unit, 12), price: sInt(a.price), account: str(a.account, 20), active: a.active, reorder: N(a.reorder), track: str(a.track, 10) }); if (a.image !== undefined) setItemImage(s, i, a.image); return i.sku + ' ' + i.name; } },
  saveForecastPlan: { need: 'staff', run: (s, a) => { const d = (Array.isArray(a.payDays) ? a.payDays : []).map(x => Math.round(Number(x))).filter(x => x >= 1 && x <= 31).slice(0, 4); s.settings.fcPlan = { payroll: Math.max(0, sInt(a.payroll)), payDays: d.length ? d : [15, 30], taxes: a.taxes !== false }; return 'Forecast plan saved'; } },
  stockCount: { need: 'staff', run: (s, a) => { const r = core.postStockCount(s, { date: str(a.date, 10), wh: str(a.wh, 20), account: str(a.account, 20), project: str(a.project, 100), cc: str(a.cc, 20), lines: arrOpt(a.lines, 3000).map(l => ({ itemId: str(l && l.itemId, 20), counted: l && l.counted !== '' && l.counted !== null ? N(l.counted) : '', cost: sInt(l && l.cost) })) }); return r.posted.length + ' difference' + (r.posted.length === 1 ? '' : 's') + ' posted, ' + r.same + ' matched' + (r.skipped.length ? ', skipped: ' + r.skipped.join('; ') : ''); } },
  saveQuoteTerms: { need: 'admin', run: (s, a) => { s.settings.quoteTerms = str(a.terms, 1500); s.settings.quoteDays = Math.max(0, Math.min(365, sInt(a.days))); return 'Quotation terms saved'; } },
  acceptQuote: { need: 'staff', run: (s, a, p, u) => { const o = s.orders.find(x => x.id === str(a.id, 20) && x.kind === 'quote'); if (!o) bad('Quotation not found.'); if (a.undo) { delete o.accepted; return 'Acceptance cleared'; } const d = str(a.date, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) bad('Enter the date the customer accepted.'); o.accepted = { date: d, by: str(a.by, 100) || o.party, note: str(a.note, 300), recordedBy: u ? u.name : '' }; return 'Quotation ' + o.number + ' marked accepted'; } },
  yearEndTick: { need: 'staff', run: (s, a, p, u) => { const y = str(a.year, 4), k = str(a.key, 40); if (!/^\d{4}$/.test(y) || !k) bad('Choose a year and a step.'); const ye = (s.settings.yearEnd = s.settings.yearEnd || {}); const m = (ye[y] = ye[y] || {}); if (a.done) m[k] = { by: u ? u.name : '', at: new Date().toISOString().slice(0, 10) }; else delete m[k]; return a.done ? 'Step ticked' : 'Step unticked'; } },
  adjustStock: { need: 'staff', run: (s, a) => { const e = core.adjustStock(s, { date: str(a.date, 10), itemId: str(a.itemId, 20), qty: N(a.qty), unitCost: sInt(a.unitCost), account: str(a.account, 20), memo: str(a.memo, 300), project: str(a.project, 100), cc: str(a.cc, 20), wh: str(a.wh, 20), tracking: arrOpt(a.tracking, 500).map(t => ({ no: str(t && t.no, 40), qty: N(t && t.qty) })) }); return e.no + ' ' + e.memo; } },
  reverseEntry: { need: 'admin', run: (s, a) => { const e = s.entries.find(x => x.id === a.id); if (e && !['manual', 'deposit'].includes(e.source)) bad('Void the invoice, bill or payroll run instead of reversing its entry.'); const r = core.reverseEntry(s, str(a.id, 20), str(a.date, 10)); return r.no + ' ' + r.memo; } },
  voidDoc: { need: 'admin', run: (s, a) => { const d = s.docs.find(x => x.id === a.docId); core.voidDoc(s, str(a.docId, 20), str(a.date, 10), str(a.reason, 200)); return d ? d.number : ''; } },
  saveAccrual: { need: 'staff', run: (s, a) => { const r = core.saveAccrual(s, { desc: str(a.desc, 120), party: str(a.party, 80), date: str(a.date, 10), amount: sInt(a.amount), exp: str(a.exp, 20), liab: str(a.liab, 20), project: str(a.project, 80), cc: str(a.cc, 20), reverseOn: str(a.reverseOn, 10), due: str(a.due, 10), remindDays: a.remindDays === '' || a.remindDays == null ? '' : sInt(a.remindDays) }, srvToday(a)); return r.no + ' accrued'; } },
  reverseAccrual: { need: 'staff', run: (s, a) => { core.reverseAccrual(s, str(a.id, 20), srvToday(a)); return 'accrual reversed'; } },
  settleAccrual: { need: 'staff', run: (s, a) => { core.settleAccrual(s, str(a.id, 20), { date: str(a.date, 10), ref: str(a.ref, 60) }); return 'accrual paid'; } },
  cancelAccrual: { need: 'admin', run: (s, a) => { core.cancelAccrual(s, str(a.id, 20), srvToday(a)); return 'accrual cancelled'; } },
  importData: { need: 'admin', run: (s, a) => {
    const K = core.IMPORT_KINDS; const kind = str(a.kind, 20); if (!Object.hasOwn(K, kind) || kind === 'employees') bad('Choose what you are importing.');
    const table = arr(a.table, 5001).map(r => arr(r, 30).map(c => str(c, 500)));
    const r = core.importRows(s, kind, table);
    if (r.errors.length) bad('Nothing was imported. ' + r.errors.length + ' row' + (r.errors.length > 1 ? 's' : '') + ' need fixing. Row ' + r.errors[0].row + ': ' + r.errors[0].msg);
    return 'import ' + kind + ': ' + r.added + ' added, ' + r.skipped.length + ' skipped';
  } },
  addAccount: { need: 'admin', run: (s, a) => { const x = core.addAccount(s, { code: str(a.code, 20), name: str(a.name, 100), type: a.type }); return x.code + ' ' + x.name; } },
  updateSettings: {
    need: 'admin', run: (s, a) => {
      const name = str(a.name, 100).trim(); if (!name) bad('Enter the business name.');
      if (!CURRENCIES.includes(a.currency)) bad('Unsupported currency.');
      const rate = Number(a.vatRate); if (!(rate >= 0 && rate <= 100)) bad('VAT rate must be between 0 and 100.');
      Object.assign(s.settings, { name, tin: str(a.tin, 30).trim(), address: str(a.address, 300).trim(), currency: a.currency, vatRegistered: !!a.vatRegistered, vatRate: rate }); return 'Business settings';
    },
  },
  clearBooks: { need: 'admin', pay: true, run: (s, a, p) => { db.exec('DELETE FROM item_images'); db.exec('DELETE FROM attach_data'); db.exec('DELETE FROM pics'); db.exec('DELETE FROM emp_files'); fresh(s, s.settings); Object.keys(p).forEach(k => delete p[k]); Object.assign(p, payroll.newPayroll()); return 'All books and payroll erased'; } },
  loadExample: { need: 'admin', pay: true, run: (s, a, p) => { db.exec('DELETE FROM item_images'); db.exec('DELETE FROM attach_data'); db.exec('DELETE FROM pics'); db.exec('DELETE FROM emp_files'); const n = core.buildExample(core.isoDate(new Date())); const np = payroll.buildExamplePayroll(n, core.isoDate(new Date())); Object.keys(s).forEach(k => delete s[k]); Object.assign(s, n); Object.keys(p).forEach(k => delete p[k]); Object.assign(p, np); return 'Example business loaded'; } },
  restore: {
    need: 'admin', pay: true, run: (s, a, p) => {
      const b = a.backup; if (!(b && b.format === 'tcn-accounting-backup' && b.books && b.payroll)) bad('This is not a TCN Accounting System backup.');
      const bk = b.books, py = b.payroll;
      const okArr = (arr2, re) => Array.isArray(arr2) && arr2.every(x => x && re.test(x.id));
      if (!(bk.v === 2 && bk.settings && bk.seq && okArr(bk.accounts, /^a\d+$/) && okArr(bk.entries, /^e\d+$/) && okArr(bk.docs, /^d\d+$/) && okArr(bk.parties, /^c\d+$/) && okArr(bk.items, /^i\d+$/) && okArr(bk.moves, /^m\d+$/))) bad('The backup file is damaged.');
      if (!(py.v === 1 && py.settings && py.seq && okArr(py.employees, /^p\d+$/) && okArr(py.runs, /^r\d+$/))) bad('The payroll part of the backup is damaged.');
      if (!core.integrity(bk).ok) bad('This backup does not balance, so it was not restored.');
      bk.orders = Array.isArray(bk.orders) ? bk.orders : []; bk.recons = Array.isArray(bk.recons) ? bk.recons : [];
      if (!(okArr(bk.orders, /^o\d+$/) && okArr(bk.recons, /^b\d+$/))) bad('The backup file is damaged.');
      bk.seq = Object.assign({ order: 0, quote: 0, po: 0, dr: 0, cn: 0, scn: 0, recon: 0, wh: 1, attach: 0, cc: 0, proj: 0, task: 0, rec: 0, fa: 0 }, bk.seq);
      bk.warehouses = Array.isArray(bk.warehouses) && bk.warehouses.length ? bk.warehouses : [{ id: 'w1', name: 'Main warehouse', active: true }]; bk.attach = Array.isArray(bk.attach) ? bk.attach : []; bk.costCenters = Array.isArray(bk.costCenters) ? bk.costCenters : []; bk.projects = Array.isArray(bk.projects) ? bk.projects : []; bk.tasks = Array.isArray(bk.tasks) ? bk.tasks : []; bk.recurring = Array.isArray(bk.recurring) ? bk.recurring : []; bk.assets = Array.isArray(bk.assets) ? bk.assets : []; bk.accruals = Array.isArray(bk.accruals) ? bk.accruals : [];
      if (!(okArr(bk.warehouses, /^w\d+$/) && okArr(bk.attach, /^t\d+$/) && okArr(bk.costCenters, /^c\d+$/) && okArr(bk.projects, /^p\d+$/) && okArr(bk.tasks, /^k\d+$/) && okArr(bk.recurring, /^r\d+$/) && okArr(bk.assets, /^f\d+$/) && okArr(bk.accruals, /^ar\d+$/))) bad('The backup file is damaged.');
      py.holidays = Array.isArray(py.holidays) ? py.holidays : []; py.leaves = Array.isArray(py.leaves) ? py.leaves : []; py.loans = Array.isArray(py.loans) ? py.loans : []; py.dtr = Array.isArray(py.dtr) ? py.dtr : []; py.lreq = Array.isArray(py.lreq) ? py.lreq : []; py.seq = Object.assign({ hol: 0, leave: 0, loan: 0, dtr: 0, lreq: 0 }, py.seq);
      if (!(okArr(py.holidays, /^h\d+$/) && okArr(py.leaves, /^l\d+$/) && okArr(py.loans, /^ln\d+$/) && okArr(py.dtr, /^d\d+$/) && okArr(py.lreq, /^q\d+$/))) bad('The payroll part of the backup is damaged.');
      db.exec('DELETE FROM item_images'); db.exec('DELETE FROM attach_data'); db.exec('DELETE FROM pics'); db.exec('DELETE FROM emp_files');
      const adata = b.attachments && typeof b.attachments === 'object' ? b.attachments : {};
      bk.attach = bk.attach.filter(x => { const d = adata[x.id]; if (typeof d === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(d) && d.length <= Math.ceil(ATT_MAX * 4 / 3) + 4 && ATT_TYPES.has(x.type) && ATT_REFS[x.ref] && !fileCheck(x.type, d)) { db.prepare('INSERT INTO attach_data(id,data) VALUES(?,?)').run(x.id, d); return true; } return false; });
      const imgs = b.images && typeof b.images === 'object' ? b.images : {};
      bk.items.forEach(it => { const d = imgs[it.id]; if (it.img && typeof d === 'string' && d.length <= 300000 && IMG_RE.test(d) && !fileCheck(/^data:(image\/[a-z]+);/.exec(d)[1], d.split(',')[1])) db.prepare('INSERT INTO item_images(id,data) VALUES(?,?)').run(it.id, d); else it.img = 0; });
      { const pd = b.pics && typeof b.pics === 'object' ? b.pics : {}; for (const [id, d] of Object.entries(pd)) { if (PIC_ID.test(id) && typeof d === 'string' && d.length <= FACE_MAX && IMG_RE.test(d) && !fileCheck(/^data:(image\/[a-z]+);/.exec(d)[1], d.split(',')[1])) db.prepare('INSERT OR REPLACE INTO pics(id,data) VALUES(?,?)').run(id, d); } }
      { const fd = b.empFiles && typeof b.empFiles === 'object' ? b.empFiles : {}; py.seq.edoc = py.seq.edoc || 0;
        py.employees.forEach(e => { e.docs = (Array.isArray(e.docs) ? e.docs : []).filter(d => { const x = fd[d && d.id]; if (d && /^q\d+$/.test(d.id) && ATT_TYPES.has(d.type) && typeof x === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(x) && x.length <= Math.ceil(ATT_MAX * 4 / 3) + 4 && !fileCheck(d.type, x)) { db.prepare('INSERT OR REPLACE INTO emp_files(id,data) VALUES(?,?)').run(d.id, x); py.seq.edoc = Math.max(py.seq.edoc, Number(d.id.slice(1))); d.kind = ['training', 'bir2316', 'other'].includes(d.kind) ? d.kind : 'other'; d.name = str(d.name, 120); d.size = Number(d.size) || 0; d.at = str(d.at, 10); return true; } return false; }); }); }
      { const fd = b.empFiles && typeof b.empFiles === 'object' ? b.empFiles : {}; bk.petty = (Array.isArray(bk.petty) ? bk.petty : []).filter(c => c && typeof c.id === 'string' && /^pc\d+$/.test(c.id)); bk.seq.petty = bk.seq.petty || 0;
        bk.petty.forEach(c => { const r = c.receipt, x = fd[c.id]; if (r && ATT_TYPES.has(r.type) && typeof x === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(x) && x.length <= Math.ceil(ATT_MAX * 4 / 3) + 4 && !fileCheck(r.type, x)) { db.prepare('INSERT OR REPLACE INTO emp_files(id,data) VALUES(?,?)').run(c.id, x); r.name = str(r.name, 120); r.size = Number(r.size) || 0; } else c.receipt = null; bk.seq.petty = Math.max(bk.seq.petty, Number(c.id.slice(2)) || 0); }); }
      Object.keys(s).forEach(k => delete s[k]); Object.assign(s, bk); Object.keys(p).forEach(k => delete p[k]); Object.assign(p, py);
      return 'Backup restored (' + bk.entries.length + ' entries, ' + py.employees.length + ' employees)';
    },
  },
  'payroll.importEmployees': { need: 'payroll', pay: true, run: (s, a, p) => {
    const table = arr(a.table, 1001).map(r => arr(r, 30).map(c => str(c, 200)));
    const r = payroll.importEmployees(p, table);
    if (r.errors.length) bad('Nothing was imported. ' + r.errors.length + ' row' + (r.errors.length > 1 ? 's' : '') + ' need fixing. Row ' + r.errors[0].row + ': ' + r.errors[0].msg);
    return 'import employees: ' + r.added + ' added, ' + r.skipped.length + ' skipped';
  } },
  'payroll.deleteEmployee': { need: 'payroll', pay: true, run: (s, a, p) => { const id = str(a.id, 20); if ((s.petty || []).some(c => c.emp === id)) bad('This employee has petty cash claims on record. Set them to Inactive instead.'); const e = payroll.deleteEmployee(p, id); delPic('pe-' + id);
    (e.docs || []).forEach(d => db.prepare('DELETE FROM emp_files WHERE id=?').run(d.id)); db.prepare("UPDATE users SET emp_id='' WHERE emp_id=?").run(id); return e.no + ' ' + e.name + ' was deleted'; } },
  'payroll.saveEmployee': { need: 'payroll', pay: true, run: (s, a, p, u) => { const shift = tk.cleanShift(a.shift); const ex0 = a.id ? p.employees.find(x => x.id === str(a.id, 20)) : null, snap0 = ex0 ? hrx.hxSnap(ex0) : null; const e = payroll.saveEmployee(p, { id: str(a.id, 20), name: str(a.name, 100), no: str(a.no, 20), position: str(a.position, 80), rateType: a.rateType, monthly: sInt(a.monthly), daily: sInt(a.daily), allowance: sInt(a.allowance), deminimis: sInt(a.deminimis), tin: str(a.tin, 30), sssNo: str(a.sssNo, 30), phicNo: str(a.phicNo, 30), hdmfNo: str(a.hdmfNo, 30), hired: str(a.hired, 10), contact: a.contact && typeof a.contact === 'object' ? a.contact : undefined, leaveDays: a.leaveDays, leaveCredits: a.leaveCredits && typeof a.leaveCredits === 'object' ? a.leaveCredits : undefined, type: str(a.type, 20), sss: a.sss !== false, phic: a.phic !== false, hdmf: a.hdmf !== false, mwe: !!a.mwe, status: a.status }); if (shift) e.shift = shift; else delete e.shift; if (a.photo === '') { delPic('pe-' + e.id); e.photoV = 0; } else if (typeof a.photo === 'string') { setPic('pe-' + e.id, picCheck(a.photo, FACE_MAX)); e.photoV = (e.photoV || 0) + 1; } if (snap0) hrx.logChanges(p, e, snap0, u.name, todayP(p)); return e.no + ' ' + e.name; } },
  'payroll.saveSettings': { need: 'payroll', pay: true, run: (s, a, p) => { payroll.saveSettings(p, { factor: N(a.factor), schedule: a.schedule, govTiming: a.govTiming, cutA: N(a.cutA), cutB: N(a.cutB), payA: N(a.payA), payB: N(a.payB) }); return 'Payroll settings'; } },
  'payroll.postRun': { need: 'payroll', pay: true, run: (s, a, p) => { const r = payroll.postRun(s, p, { type: a.type, from: str(a.from, 10), to: str(a.to, 10), payDate: str(a.payDate, 10), idx: N(a.idx), label: str(a.label, 100), project: str(a.project, 100), cc: str(a.cc, 20), inputs: cleanInputs(a.inputs) }); return r.label + ' (' + r.slips.length + ' employees)'; } },
  'payroll.payRun': { need: 'payroll', pay: true, run: (s, a, p) => { const r = payroll.payRun(s, p, { runId: str(a.runId, 20), date: str(a.date, 10), account: str(a.account, 20) }); return r.label; } },
  'payroll.voidRun': { need: 'admin', pay: true, run: (s, a, p) => { const r = payroll.voidRun(s, p, { runId: str(a.runId, 20), date: str(a.date, 10) }); return r.label; } },
};
const canDo = (u, need) => need === 'payroll' ? (u.role !== 'sales' && (u.role === 'admin' || !!u.can_payroll)) : need === 'hr' ? hasHr(u) : RANK[u.role] >= RANK[need];
/* The Sales role: quotations and projects only. It is given a cut-down copy of the books with no ledger, bills, costs, stock values or payroll. */
const SALES_OPS = new Set(['saveOrder', 'setOrderStatus', 'saveProject', 'saveTask', 'setTaskStatus', 'deleteTask']);
function salesCheck(s, name, a) {
  if (!SALES_OPS.has(name)) bad('Your role can only work with quotations and projects.');
  if (name === 'saveOrder') { if (a.kind !== 'quote') bad('Your role can only create quotations.'); if (a.id) { const o = s.orders.find(x => x.id === str(a.id, 20)); if (!o || o.kind !== 'quote') bad('Quotation not found.'); } }
  if (name === 'setOrderStatus') { const o = s.orders.find(x => x.id === str(a.id, 20)); if (!o || o.kind !== 'quote') bad('Your role can only change quotations.'); }
}
/* A cut-down copy of the books for logins that only work with quotations (and job orders): no ledger, bills, costs, stock values or payroll. */
function liteBooks(kinds) {
  const S = STATE, orders = S.orders.filter(o => kinds.includes(o.kind)), ids = new Set(orders.map(o => o.id));
  return { accounts: S.accounts.filter(a => a.type === 'revenue'), warehouses: S.warehouses, costCenters: S.costCenters, projects: S.projects, tasks: S.tasks, orders,
    parties: S.parties.filter(p => p.kind !== 'supplier').map(p => ({ id: p.id, name: p.name, tin: p.tin, address: p.address, kind: p.kind, phone: p.phone, email: p.email })),
    items: S.items.map(i => ({ id: i.id, name: i.name, sku: i.sku, unit: i.unit, price: i.price, vat: i.vat, track: i.track, kind: i.kind, account: i.account, active: i.active })),
    attach: S.attach.filter(x => x.ref === 'order' && ids.has(x.rid)) };
}
/* People with HR access but no Accounting access get no books at all, only what the payroll screens need (account names for the bank choice, cost centres, projects). */
function hrOnlyState(user) {
  const S = STATE, st = S.settings, pay = canDo(user, 'payroll'), tm = !!user.can_teams;
  const base = { v: S.v, example: false, seq: S.seq, settings: { name: st.name, tin: st.tin, address: st.address, currency: st.currency, vatRegistered: st.vatRegistered, vatRate: st.vatRate, defaults: st.defaults, prefixes: st.prefixes, lockDate: st.lockDate },
    accounts: pay ? S.accounts : [], entries: [], docs: [], moves: [], recons: [], assets: [], accruals: [], recurring: [], parties: [], items: [], orders: [], warehouses: [], costCenters: pay ? S.costCenters : [], projects: pay || tm ? S.projects : [], tasks: tm ? S.tasks : [], attach: [] };
  if (tm) {
    const T = new Set(tileLimited(user, 'teams') ? modsOf(user).teams : TEAM_MODS), l = liteBooks([...(T.has('quotes') ? ['quote'] : []), ...(T.has('jobs') ? ['jo'] : [])]);
    Object.assign(base, l, { accounts: pay ? S.accounts : l.accounts, costCenters: l.costCenters, tasks: T.has('tracker') ? S.tasks : [], projects: pay || T.has('projects') || T.has('tracker') || T.has('quotes') || T.has('jobs') ? S.projects : [] });
  }
  return base;
}
/* Which module of Accounting (or Teams) an action belongs to. Used to hold a limited login to the modules it was given. */
function opMods(s, name, a) {
  const docK = id => { const d = (s.docs || []).find(x => x.id === str(id, 20)); return d ? d.kind : ''; }, ordK = id => { const o = (s.orders || []).find(x => x.id === str(id, 20)); return o ? o.kind : ''; };
  const dm = k => (k === 'bill' ? 'purchases' : 'sales'), om = k => (k === 'po' ? 'purchases' : k === 'jo' ? 'projects' : 'sales');
  const tm = k => (k === 'jo' ? 'jobs' : 'quotes');
  const acct = m => ({ acct: m });
  switch (name) {
    case 'createDoc': case 'reissueDoc': return acct(dm(a.kind));
    case 'recordPayment': case 'voidDoc': case 'progressBill': return acct(dm(docK(a.docId || a.id)));
    case 'createCredit': case 'createDelivery': case 'receiveDeposit': return acct('sales');
    case 'landedCost': return acct('purchases');
    case 'saveOrder': return { acct: om(a.id ? ordK(a.id) : a.kind), teams: tm(a.id ? ordK(a.id) : a.kind) };
    case 'setOrderStatus': case 'convertOrder': return { acct: om(ordK(a.id)), teams: tm(ordK(a.id)) };
    case 'followUpOrder': return { acct: om(ordK(a.id)), teams: 'jobs' };
    case 'saveParty': return acct('contacts');
    case 'stockCount': return acct('inventory');
    case 'saveForecastPlan': return acct('bank');
    case 'acceptQuote': return { acct: 'sales', teams: 'quotes' };
    case 'yearEndTick': return acct('journal');
    case 'saveItem': case 'adjustStock': case 'saveWarehouse': case 'transferStock': return acct('inventory');
    case 'saveAsset': case 'deleteAsset': case 'runDepreciation': case 'undoDepreciation': case 'disposeAsset': return acct('assets');
    case 'postEntry': case 'reverseEntry': case 'reclassify': return acct('journal');
    case 'saveRecurring': case 'deleteRecurring': case 'runRecurring': return acct('recurring');
    case 'saveAccrual': case 'reverseAccrual': case 'settleAccrual': case 'cancelAccrual': return acct('accruals');
    case 'pettyReplenish': case 'pettyDecide': return acct('petty');
    case 'saveRecon': case 'deleteRecon': return acct('bank');
    case 'addAccount': case 'saveCostCenter': return acct('accounts');
    case 'saveProject': return { acct: 'projects', teams: 'projects' };
    case 'saveTask': case 'setTaskStatus': case 'deleteTask': return { acct: 'projects', teams: 'tracker' };
    case 'setBudget': return acct('projects');
    case 'addAttachment': case 'deleteAttachment': {
      let ref = String(a.ref || ''), rid = str(a.rid, 20);
      if (name === 'deleteAttachment') { const x = (s.attach || []).find(y => y.id === str(a.id, 20)); if (!x) return {}; ref = x.ref; rid = x.rid; }
      if (ref === 'doc') return acct(dm(docK(rid))); if (ref === 'order') return { acct: om(ordK(rid)), teams: tm(ordK(rid)) };
      if (ref === 'entry') return acct('journal'); if (ref === 'party') return acct('contacts'); return {};
    }
  }
  return {}; // administrator-only actions (settings, import, restore) are held back by their role
}
function modCheck(user, name, a, teamsOnly) {
  if (user.role === 'admin' || /^(hr|payroll)\./.test(name)) return;
  const m = opMods(STATE, name, a), no = () => { const e = new Error('Your login does not include that part of the system.'); e.status = 403; throw e; };
  if (hasAcct(user)) {
    if (!tileLimited(user, 'acct')) return; // every Accounting module
    if (m.acct && modOn(user, 'acct', m.acct)) return;
    if (m.teams && modOn(user, 'teams', m.teams)) return;
    no();
  }
  if (teamsOnly) { if (!tileLimited(user, 'teams')) return; if (m.teams && modOn(user, 'teams', m.teams)) return; no(); } // Teams-only logins are also checked by teamsCheck
}
/* A limited Accounting login gets only the tables its modules read, and only the document types that belong to them. */
function limitedState(user) {
  const S = STATE, A = new Set(tileLimited(user, 'acct') ? modsOf(user).acct : ACCT_MODS), T = new Set(!hasTeams(user) ? [] : tileLimited(user, 'teams') ? modsOf(user).teams : TEAM_MODS);
  const has = (...m) => m.some(x => A.has(x)), tm = (...m) => m.some(x => T.has(x));
  const wide = has('overview', 'find', 'reports');
  const inv = wide || has('sales', 'contacts'), bil = wide || has('purchases', 'contacts');
  const ordKinds = new Set([...(has('sales') ? ['quote', 'so'] : []), ...(has('purchases') ? ['po'] : []), ...(has('projects') ? ['jo'] : []), ...(wide ? ['quote', 'so', 'po', 'jo'] : []), ...(tm('quotes') ? ['quote'] : []), ...(tm('jobs') ? ['jo'] : [])]);
  const docs = S.docs.filter(d => (d.kind === 'bill' ? bil : inv)), orders = (S.orders || []).filter(o => ordKinds.has(o.kind));
  const seesSup = wide || has('purchases', 'contacts', 'inventory', 'journal', 'ledger', 'bank', 'petty', 'accounts');
  const entries = wide || has('journal', 'ledger', 'bank', 'accounts', 'petty') ? S.entries : [];
  const out = Object.assign({}, S, {
    parties: seesSup ? S.parties : S.parties.filter(p => p.kind !== 'supplier'),
    items: wide || has('sales', 'purchases', 'inventory') || tm('quotes', 'jobs') ? S.items : [],
    docs, orders, entries,
    moves: wide || has('inventory', 'sales', 'purchases') ? S.moves : [], recons: wide || has('bank') ? S.recons : [], assets: wide || has('assets') ? S.assets : [],
    accruals: wide || has('accruals') ? S.accruals : [], recurring: wide || has('recurring') ? S.recurring : [], petty: wide || has('petty') ? S.petty : [],
    tasks: has('projects') || wide || tm('tracker', 'projects') ? S.tasks : [], budgets: wide || has('projects') ? S.budgets : undefined });
  const ids = { doc: new Set(docs.map(d => d.id)), order: new Set(orders.map(o => o.id)), entry: new Set(entries.map(e => e.id)), party: new Set(out.parties.map(p => p.id)) };
  out.attach = (S.attach || []).filter(x => ids[x.ref] && ids[x.ref].has(x.rid));
  return out;
}
function stateFor(user) {
  if (user.role !== 'admin' && !hasAcct(user) && user.role !== 'management') return hrOnlyState(user); // the Management role reads the books for its overview even without the Accounting tile (it cannot post anything)
  if (user.role !== 'admin' && (tileLimited(user, 'acct') || tileLimited(user, 'teams'))) return limitedState(user);
  return STATE;
  const S = STATE, st = S.settings;
  return Object.assign({ v: S.v, example: false, seq: S.seq, settings: { name: st.name, tin: st.tin, address: st.address, currency: st.currency, vatRegistered: st.vatRegistered, vatRate: st.vatRate, defaults: st.defaults, prefixes: st.prefixes, lockDate: st.lockDate },
    entries: [], docs: [], moves: [], recons: [], assets: [], accruals: [], recurring: [], budgets: undefined }, liteBooks(['quote']));
}

/* ---- Spending approvals: bills, supplier payments and purchase orders at or over the limit wait for an approver ---- */
db.exec("CREATE TABLE IF NOT EXISTS holds(id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, args TEXT NOT NULL, user_id INTEGER NOT NULL, user_name TEXT, amount INTEGER, label TEXT, created_at TEXT, status TEXT NOT NULL DEFAULT 'pending', decided_by TEXT, decided_at TEXT, note TEXT)");
const approvalLimit = () => { const v = Math.round(Number(getMeta('approval_limit'))); return Number.isFinite(v) && v > 0 ? v : 0; };
const approverIds = () => { const v = getMeta('approver_ids'); return Array.isArray(v) ? v.map(Number) : []; };
const isApprover = u => u.role === 'admin' || approverIds().includes(u.id);
const sumItems = items => (Array.isArray(items) ? items : []).reduce((t, i) => t + Math.round((Number(i && i.qty) || 0) * (Number(i && i.price) || 0)), 0);
function holdInfo(name, a) { // what a gated action is worth, or null if it is not gated
  a = a || {};
  if (name === 'createDoc' && a.kind === 'bill') return { amount: sumItems(a.items), label: 'Bill from ' + str(a.party, 80) };
  if (name === 'saveOrder' && a.kind === 'po') return { amount: sumItems(a.items), label: 'Purchase order to ' + str(a.party, 80) };
  if (name === 'recordPayment') { const d = STATE && STATE.docs.find(x => x.id === a.docId); if (d && d.kind === 'bill') return { amount: sInt(a.amount), label: 'Payment of ' + d.number + ' to ' + (d.party || '') }; }
  return null;
}
let LAST_HELD = false;
function runOp(user, name, args, opts) {
  opts = opts || {};
  const op = Object.hasOwn(OPS, name) ? OPS[name] : null;
  if (!op) bad('Unknown action.');
  const mineOp = name === 'myTaskStatus'; // anyone may move a task that is assigned to them; the action itself checks that
  const teamsOp = !hasAcct(user) && !!user.can_teams && TEAMS_OPS.has(name);
  if (teamsOp && !TASK_OPS.has(name) && STATE) { try { teamsCheck(STATE, name, args || {}); } catch (e) { e.status = 403; throw e; } }
  if (user.role !== 'admin' && !hasAcct(user) && !/^(hr|payroll)\./.test(name) && !teamsOp && !mineOp) { const e = new Error('Your login does not include Accounting.'); e.status = 403; throw e; }
  else if (!teamsOp && !mineOp && !canDo(user, op.need)) { const e = new Error(op.need === 'payroll' ? 'You do not have payroll access.' : 'Your role does not allow this.'); e.status = 403; throw e; }
  if (STATE && !op.hr && !mineOp) modCheck(user, name, args || {}, teamsOp);
  if (!STATE) bad('The business has not been set up yet.');
  if (!opts.approved && approvalLimit() && !isApprover(user)) {
    const g = holdInfo(name, args);
    if (g && g.amount >= approvalLimit()) {
      const id = db.prepare('INSERT INTO holds(op,args,user_id,user_name,amount,label,created_at) VALUES(?,?,?,?,?,?,?)').run(name, JSON.stringify(args || {}), user.id, user.name, g.amount, g.label, new Date().toISOString()).lastInsertRowid;
      logAudit(user, 'holdForApproval', g.label + ' (' + (g.amount / 100).toFixed(2) + ')');
      pushTo(db.prepare('SELECT id FROM users WHERE active=1').all().map(x => x.id).filter(i => i === 0 || approverIds().includes(i) || db.prepare("SELECT 1 FROM users WHERE id=? AND role='admin'").get(i)), { title: 'Needs your approval', body: user.name + ': ' + g.label + ', ' + (g.amount / 100).toLocaleString('en-PH', { style: 'currency', currency: 'PHP' }), url: '/#holds' });
      LAST_HELD = true; return 'Sent for approval (' + (g.amount / 100).toLocaleString('en-PH', { style: 'currency', currency: 'PHP' }) + ' is over the limit of ' + (approvalLimit() / 100).toLocaleString('en-PH', { style: 'currency', currency: 'PHP' }) + '). You will be notified. Request ' + id + '.';
    }
  }
  if (op.hr) { // time records only: the books are not touched, so they are not copied or re-checked
    const nextPay = structuredClone(PAY); let d; try { d = op.run(null, args || {}, nextPay, user); } catch (e) { if (!e.status) e.status = 400; throw e; }
    commit(null, nextPay, { user, action: name, detail: d }); return d;
  }
  const prevAs = name === 'saveTask' ? new Map((STATE.tasks || []).map(k => [k.id, k.assignee])) : null;
  const next = structuredClone(STATE), nextPay = op.pay ? structuredClone(PAY) : null;
  const had = { entries: new Set(STATE.entries.map(e => e.id)), docs: new Set(STATE.docs.map(d => d.id)), orders: new Set((STATE.orders || []).map(d => d.id)), recons: new Set((STATE.recons || []).map(d => d.id)), runs: new Set(PAY.runs.map(r => r.id)) };
  let detail;
  try { detail = op.run(next, args || {}, nextPay, user); } catch (e) { if (!e.status) e.status = 400; throw e; }
  const now = new Date().toISOString();
  had.attach = new Set((STATE.attach || []).map(d => d.id)); had.assets = new Set((STATE.assets || []).map(d => d.id)); had.accruals = new Set((STATE.accruals || []).map(d => d.id));
  for (const t of ['entries', 'docs', 'orders', 'recons', 'attach', 'assets', 'accruals']) (next[t] || []).forEach(x => { if (!had[t].has(x.id)) { x.by = user.name; x.at = now; } });
  if (nextPay) nextPay.runs.forEach(x => { if (!had.runs.has(x.id)) { x.by = user.name; x.at = now; } });
  const chk = core.integrity(next);
  if (!chk.ok) bad('That change would put the books out of balance, so it was not saved. (' + chk.issues[0] + ')');
  const wipes = name === 'clearBooks' || name === 'loadExample' || name === 'restore';
  SKIP_ACT = wipes; try { commit(next, nextPay, { user, action: name, detail }); } finally { SKIP_ACT = false; }
  if (wipes) act.reset(STATE);
  if (prevAs) for (const k of STATE.tasks || []) if (k.assignee && k.assignee !== user.username && prevAs.get(k.id) !== k.assignee) { const r = db.prepare('SELECT id FROM users WHERE username=? AND active=1').get(k.assignee); if (r) pushTo([r.id], { type: 'task', title: 'New task for you', body: k.title + (k.due ? ' (due ' + k.due + ')' : ''), tag: 'tcn-task-' + k.id }); }
  return detail;
}

/* ---------- Users and sessions ---------- */
function hashPw(pw) { const salt = crypto.randomBytes(16); const h = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 }); return 's1$' + salt.toString('hex') + '$' + h.toString('hex'); }
function checkPw(pw, stored) {
  const [v, salt, h] = String(stored).split('$'); if (v !== 's1') return false;
  const x = crypto.scryptSync(pw, Buffer.from(salt, 'hex'), 64, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(x, Buffer.from(h, 'hex'));
}
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const userCount = () => db.prepare('SELECT COUNT(*) c FROM users').get().c;
const chatRate = new Map();
const hasAcct = u => u.role === 'admin' || !!u.can_acct;
/* Modules: inside a tile (Accounting, Teams, Management) a login gets either every module or only the ones an administrator picked. Nothing stored means every module. */
const ACCT_MODS = ['overview', 'find', 'sales', 'contacts', 'purchases', 'projects', 'inventory', 'assets', 'journal', 'recurring', 'accruals', 'petty', 'ledger', 'bank', 'accounts', 'reports'];
const TEAM_MODS = ['tracker', 'projects', 'quotes', 'jobs'], MGMT_MODS = ['mgmt', 'mgact'], TILE_MODS = { acct: ACCT_MODS, teams: TEAM_MODS, mgmt: MGMT_MODS };
function modsOf(u) {
  let m = null; try { m = JSON.parse(u.mods || 'null'); } catch (e) { m = null; }
  const out = {}; if (m && typeof m === 'object' && !Array.isArray(m)) for (const t of Object.keys(TILE_MODS)) if (Array.isArray(m[t])) out[t] = m[t].filter(x => TILE_MODS[t].includes(x));
  if (Array.isArray(out.acct) && !Array.isArray(out.teams)) out.teams = []; // a login held to some Accounting modules gets no Teams tile unless one is given
  return out;
}
/* b is {acct: [...] | null, teams: [...] | null, mgmt: [...] | null}; a tile left out keeps what the person already had. Returns the JSON to store, or null for "every module everywhere". */
function cleanMods(t, b, role) {
  if (role === 'admin') return null;
  if (!b || typeof b !== 'object' || Array.isArray(b)) bad('That module choice is not valid.');
  const cur = t ? (() => { try { return JSON.parse(t.mods || 'null') || {}; } catch (e) { return {}; } })() : {}, out = {};
  for (const tile of Object.keys(TILE_MODS)) {
    const v = Object.hasOwn(b, tile) ? b[tile] : cur[tile];
    if (v === null || v === undefined) continue;
    if (!Array.isArray(v)) bad('That module choice is not valid.');
    const list = [...new Set(v.map(String))]; if (list.some(x => !TILE_MODS[tile].includes(x))) bad('That module choice is not valid.');
    if (!list.length && tile !== 'teams') bad('Choose at least one module, or switch that tile to all modules.');
    out[tile] = list;
  }
  return Object.keys(out).length ? JSON.stringify(out) : null;
}
const tileLimited = (u, tile) => u.role !== 'admin' && Array.isArray(modsOf(u)[tile]);
const modOn = (u, tile, m) => !tileLimited(u, tile) || modsOf(u)[tile].includes(m);
const acctLimited = u => hasAcct(u) && tileLimited(u, 'acct');
const mgOverview = u => u.role === 'admin' || (modOn(u, 'mgmt', 'mgmt') && !acctLimited(u)); // the overview sums the whole books, so it needs all of Accounting
const mgActivity = u => u.role === 'admin' || modOn(u, 'mgmt', 'mgact');
const canManage = u => u.role === 'admin' || (u.role === 'management' && (mgOverview(u) || mgActivity(u))); // the Management area: administrators and the Management role (owners, auditors)
const hasTeams = u => hasAcct(u) || !!u.can_teams;
const TASK_OPS = new Set(['saveTask', 'setTaskStatus', 'deleteTask']);
/* Teams logins may also create projects, quotations and job orders. They stay in the same books, so Accounting sees and converts them. */
const TEAMS_OPS = new Set([...TASK_OPS, 'saveProject', 'saveOrder', 'setOrderStatus', 'followUpOrder']);
function teamsCheck(s, name, a) {
  const ok = k => k === 'quote' || k === 'jo', find = id => s.orders.find(x => x.id === str(id, 20));
  if (name === 'saveOrder') { if (!ok(a.kind)) bad('Your login can create quotations and job orders only.'); if (a.id) { const o = find(a.id); if (!o || o.kind !== a.kind) bad('Order not found.'); } }
  if (name === 'setOrderStatus') { const o = find(a.id); if (!o || !ok(o.kind)) bad('Your login can only change quotations and job orders.'); if (!['accepted', 'declined', 'done', 'cancelled'].includes(str(a.status, 12))) bad('That step needs Accounting access.'); }
  if (name === 'followUpOrder') { const o = find(a.id); if (!o || o.kind !== 'quote' || str(a.to, 4) !== 'jo') bad('Your login can only create a job order from a quotation.'); }
}
const hasHr = u => u.role === 'admin' || !!u.can_hr || (!!u.can_payroll && u.role !== 'sales');
const has2fa = id => !!db.prepare('SELECT 1 FROM user_2fa WHERE user_id=? AND enabled=1').get(id);
const pub = u => ({ twofa: has2fa(u.id), id: u.id, username: u.username, name: u.name, role: u.role, active: !!u.active, payroll: u.role === 'admin' || (!!u.can_payroll && u.role !== 'sales'), payrollFlag: !!u.can_payroll, acct: hasAcct(u), mods: u.role === 'admin' ? {} : modsOf(u), teams: hasTeams(u) && (u.role === 'admin' || !tileLimited(u, 'teams') || modsOf(u).teams.length > 0), teamsFlag: !!u.can_teams, hr: hasHr(u), acctFlag: !!u.can_acct, hrFlag: !!u.can_hr, empId: u.emp_id || '' });
const allUsers = () => db.prepare('SELECT * FROM users ORDER BY id').all().map(pub);
function validUsername(u) { if (!/^[A-Za-z0-9._@+-]{3,60}$/.test(u || '')) bad('Username must be 3 to 60 characters: letters, numbers and . _ @ + -'); return u; }
function validPassword(p, username) { if (typeof p !== 'string' || p.length < 8 || p.length > 200) bad('Password must be at least 8 characters.'); if (!strongEnough(p, username)) bad('That password is too easy to guess. Use a longer one that is not a common word or your username.'); return p; }
function validName(n) { n = str(n, 80).trim(); if (!n) bad('Enter a name.'); return n; }
function cleanEmpLink(v, selfId) {
  const id = str(v, 20); if (!id) return ''; if (!PAY || !PAY.employees.some(e => e.id === id)) bad('That employee was not found. Add them under Payroll first.');
  const other = db.prepare('SELECT username FROM users WHERE emp_id=? AND id<>?').get(id, selfId || 0); if (other) bad('That employee is already linked to the login "' + other.username + '".'); return id;
}
function activeAdmins() { return db.prepare("SELECT COUNT(*) c FROM users WHERE role='admin' AND active=1").get().c; }

{ const cols = db.prepare('PRAGMA table_info(sessions)').all().map(c => c.name); [['created_at', 'INTEGER'], ['seen_at', 'INTEGER'], ['ip', 'TEXT'], ['ua', 'TEXT']].forEach(([c, t]) => { if (!cols.includes(c)) db.exec('ALTER TABLE sessions ADD COLUMN ' + c + ' ' + t); }); }
/* Tell the administrators when someone signs in from a browser or device not seen before for that login. */
function deviceCheck(u, req) {
  try {
    const ua = String(req.headers['user-agent'] || ''), br = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
    const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Unknown system';
    const fp = br + '|' + os, key = 'dev:' + u.id, known = getMeta(key) || [];
    if (known.includes(fp)) return;
    putMeta.run(key, JSON.stringify(known.concat([fp]).slice(-12)));
    if (!known.length) return; // first ever sign-in is not news
    logAudit(u, 'newDevice', br + ' on ' + os + ' · ' + ipOf(req).slice(0, 60));
    const ids = db.prepare("SELECT id FROM users WHERE role='admin' AND active=1 AND id<>?").all(u.id).map(x => x.id);
    if (ids.length) pushTo(ids, { title: 'New device sign-in', body: u.name + ' signed in from ' + br + ' on ' + os + '.', url: '/#adminsec' });
  } catch (e) { /* never block a sign-in */ }
}
function startSession(res, userId, req) {
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at,created_at,seen_at,ip,ua) VALUES(?,?,?,?,?,?,?)').run(sha(token), userId, Date.now() + SESSION_DAYS * 864e5, Date.now(), Date.now(), ipOf(req).slice(0, 60), String(req.headers['user-agent'] || '').slice(0, 200));
  const secure = SECURE_COOKIES || (req.headers['x-forwarded-proto'] || '').split(',')[0] === 'https';
  res.setHeader('Set-Cookie', COOKIE + '=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + SESSION_DAYS * 86400 + (secure ? '; Secure' : ''));
}
function sessionUser(req) {
  const m = new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)').exec(req.headers.cookie || ''); if (!m) return null;
  const r = db.prepare('SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?').get(sha(m[1]));
  if (!r || r.expires_at < Date.now() || !r.active) return null;
  if (!r.seen_at || Date.now() - r.seen_at > 60e3) { try { db.prepare('UPDATE sessions SET seen_at=? WHERE token_hash=?').run(Date.now(), sha(m[1])); } catch (e) { /* not important */ } }
  r.tokenHash = sha(m[1]); return r;
}
const totp = require('./totp');
const idleMin = () => { const v = Number(getMeta('idle_min')); return Number.isFinite(v) && v > 0 ? Math.min(v, 1440) : 0; };
const fails = new Map();
function ipOf(req) { return (TRUST_PROXY && (req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || ''; }
const WINDOW = 15 * 60e3;
function throttled(key, max) { const f = fails.get(key); return !!f && f.n >= (max || 5) && Date.now() - f.t < WINDOW; }
function noteFail(key) {
  const now = Date.now(); if (fails.size > 5000) for (const [k, v] of fails) if (now - v.t > WINDOW) fails.delete(k);
  const f = fails.get(key); if (!f || now - f.t > WINDOW) fails.set(key, { n: 1, t: now }); else { f.n++; f.t = now; }
}
const WEAK = new Set(['password', 'password1', 'password12', 'password123', '12345678', '123456789', '1234567890', 'qwertyuiop', 'qwerty123', 'iloveyou', 'admin123', 'welcome1', 'welcome123', 'letmein123', 'abc12345', 'tcn12345', 'tcn123456', 'philippines', 'manila123', 'changeme', 'changeme1']);
function strongEnough(pw, username) { const l = pw.toLowerCase(); return !(WEAK.has(l) || /^(.)\1+$/.test(pw) || (username && l.includes(String(username).toLowerCase()) && String(username).length >= 4)); }

/* ---------- HTTP ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
function send(res, status, body, headers) {
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(status, Object.assign({ 'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }, headers || {}));
  res.end(isObj ? JSON.stringify(body) : body);
}
function readJson(req, limit) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n > limit) { reject(Object.assign(new Error('Request too large.'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (e) { reject(Object.assign(new Error('Invalid JSON.'), { status: 400 })); } });
    req.on('error', reject);
  });
}
function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? '/index.html' : pathname;
  const file = path.normalize(path.join(PUBLIC, rel));
  if (rel.split('/').some(seg => seg.startsWith('.')) || rel.includes('\0') || !file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, 'Not found');
  res.writeHead(200, Object.assign({ 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }, rel === '/sw.js' ? { 'Service-Worker-Allowed': '/' } : {}));
  fs.createReadStream(file).pipe(res);
}

const off = require('./offline.js')({ db, DATA_DIR, BOOK_T, PAY_T, OFFLINE_MODE, version: require('./package.json').version, core, getMeta, putMeta, loadAll, getState: () => STATE, bumpHrev: () => { HREV++; }, logAudit, bad: m => bad(m), readJson, send, sha });
async function api(req, res, pathname, query) {
  const method = req.method;
  if (method !== 'GET' && (req.headers['x-requested-with'] !== 'tcn' || !/json/.test(req.headers['content-type'] || ''))) return send(res, 400, { error: 'Bad request.' });
  if (method !== 'GET' && req.headers.origin) { let oh = ''; try { oh = new URL(req.headers.origin).host; } catch (e) { /* bad origin */ } if (oh !== req.headers.host) return send(res, 403, { error: 'Bad request.' }); }
  const user = sessionUser(req);
  const lock = off.gate(method, pathname); if (lock) return send(res, 423, { error: lock });
  if (await off.handle(req, res, pathname, method, user)) return;

  if (pathname === '/api/session' && method === 'GET') return send(res, 200, { setupNeeded: userCount() === 0, setupCode: !!SETUP_CODE && userCount() === 0, sample: SAMPLE_MODE ? SAMPLE_USERS.map(u => ({ username: u.username, name: u.name, role: u.role, password: u.password, note: u.note })) : null, user: user ? pub(user) : null, idleMin: idleMin(), offline: off.publicInfo() });

  if (pathname === '/api/setup' && method === 'POST') {
    if (userCount() > 0) return send(res, 403, { error: 'Setup has already been completed.' });
    const b = await readJson(req, 1e5);
    const skey = ipOf(req) + '|setup'; if (throttled(skey, 10)) return send(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' });
    if (SETUP_CODE) { const a = Buffer.from(sha(String(b.setupCode || ''))), z = Buffer.from(sha(SETUP_CODE)); if (!crypto.timingSafeEqual(a, z)) { noteFail(skey); return send(res, 403, { error: 'The setup code is not right. It is set by whoever deployed this server.' }); } }
    const username = validUsername(b.username), name = validName(b.name), pw = validPassword(b.password, b.username);
    const biz = str(b.business, 100).trim() || 'TCN Interior Solution, Inc.';
    const info = db.prepare('INSERT INTO users(username,name,role,pw_hash,active,created_at,can_payroll) VALUES(?,?,?,?,1,?,1)').run(username, name, 'admin', hashPw(pw), new Date().toISOString());
    const today = core.isoDate(new Date());
    let s, p;
    if (b.example) { s = core.buildExample(today); p = payroll.buildExamplePayroll(s, today); } else { s = core.newState({ name: biz, currency: 'PHP' }); p = payroll.newPayroll(); }
    s.settings.name = biz;
    const u = { id: Number(info.lastInsertRowid), name, role: 'admin' };
    commit(s, p, { user: u, action: 'setup', detail: 'Business created' });
    startSession(res, u.id, req);
    return send(res, 200, { user: { id: u.id, username, name, role: 'admin', active: true, payroll: true, payrollFlag: true, acct: true, hr: true, acctFlag: true, hrFlag: false, empId: '' } });
  }

  if (pathname === '/api/login' && method === 'POST') {
    const b = await readJson(req, 1e5);
    const uname = str(b.username, 80).toLowerCase(); const key = ipOf(req) + '|' + uname;
    const ikey = ipOf(req) + '|*';
    if (throttled(key) || throttled(ikey, 30)) return send(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' });
    const u = db.prepare('SELECT * FROM users WHERE username=?').get(uname);
    const ok = u && u.active && checkPw(String(b.password || ''), u.pw_hash);
    if (!u || !u.active) crypto.scryptSync('x', 'y', 64, { N: 16384, r: 8, p: 1 });
    if (!ok) { noteFail(key); noteFail(ikey); logAudit({ id: null, name: uname.slice(0, 60) }, 'loginFailed', ipOf(req).slice(0, 60)); return send(res, 401, { error: 'Wrong username or password.' }); }
    const tf = db.prepare('SELECT * FROM user_2fa WHERE user_id=? AND enabled=1').get(u.id);
    if (tf) {
      if (!String(b.code || '').trim()) return send(res, 200, { need2fa: true });
      const st = totp.verify(tf.secret, b.code, Date.now(), tf.last_step);
      if (!st) { noteFail(key); noteFail(ikey); logAudit(u, 'loginFailed', 'wrong two-factor code'); return send(res, 401, { error: 'That code is not right. Open your authenticator app and use the newest 6-digit code.' }); }
      db.prepare('UPDATE user_2fa SET last_step=? WHERE user_id=?').run(st, u.id);
    }
    fails.delete(key); startSession(res, u.id, req); logAudit(u, 'login', tf ? 'two-factor' : ''); deviceCheck(u, req);
    return send(res, 200, { user: pub(u), idleMin: idleMin() });
  }

  if (!user) return send(res, 401, { error: 'Please sign in.' });

  if (pathname === '/api/logout' && method === 'POST') {
    const m = new RegExp(COOKIE + '=([^;]+)').exec(req.headers.cookie || ''); if (m) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(m[1]));
    return send(res, 200, { ok: true }, { 'Set-Cookie': COOKIE + '=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
  }

  if (pathname === '/api/activity' && method === 'GET') {
    if (!canManage(user)) return send(res, 403, { error: 'Only administrators and owners or auditors can see the activity log.' });
    let g = k => query.get(k) || '';
    if (!mgActivity(user)) g = k => (k === 'limit' ? '8' : ''); // overview only: the latest few, no searching or paging
    return send(res, 200, act.list({ party_id: g('party_id'), party: g('party'), project: g('project'), user: g('user'), kinds: g('kinds') ? g('kinds').split(',').filter(k => /^[a-z]{3,10}$/.test(k)).slice(0, 8) : [], before: Number(g('before')) || 0, limit: Number(g('limit')) || 60 }));
  }
  if (pathname === '/api/activity/meta' && method === 'GET') {
    if (!canManage(user) || !mgActivity(user)) return send(res, 403, { error: 'Only administrators and owners or auditors can see the activity log.' });
    return send(res, 200, { clients: act.clients(), people: act.people() });
  }
  if (pathname === '/api/mgmt/layout') {
    if (!canManage(user)) return send(res, 403, { error: 'Only administrators and owners or auditors can use the overview.' });
    const all = getMeta('mg_layout') || {}, key = String(user.id);
    if (method === 'GET') return send(res, 200, { layout: Array.isArray(all[key]) ? all[key] : null });
    if (method === 'PUT') {
      const b = await readJson(req, 1e4);
      if (b.layout === null) delete all[key];
      else { if (!Array.isArray(b.layout) || b.layout.length > 40 || b.layout.some(x => !/^[a-z]{2,12}$/.test(String(x)))) return send(res, 400, { error: 'That layout is not valid.' }); all[key] = [...new Set(b.layout.map(String))]; }
      putMeta.run('mg_layout', JSON.stringify(all)); return send(res, 200, { layout: all[key] || null });
    }
  }
  if (pathname === '/api/state' && method === 'GET') {
    if (Number(query.get('rev')) === REV) return send(res, 200, { rev: REV, unchanged: true, offline: off.publicInfo() });
    return send(res, 200, { rev: REV, state: stateFor(user), offline: off.publicInfo() });
  }
  const pm = /^\/api\/pic\/([A-Za-z0-9-]+)$/.exec(pathname);
  if (pm && method === 'GET') {
    const id = pm[1]; if (!PIC_ID.test(id) || !hasHr(user)) return send(res, 404, { error: 'No picture.' });
    if (!canDo(user, 'payroll')) { const mine = user.emp_id; const dm = /^s-(d\d+)-/.exec(id); const ok = mine && PAY && (id === 'pe-' + mine || (dm && (PAY.dtr || []).some(r => r.id === dm[1] && r.emp === mine))); if (!ok) return send(res, 404, { error: 'No picture.' }); }
    const r = db.prepare('SELECT data FROM pics WHERE id=?').get(id); if (!r) return send(res, 404, { error: 'No picture.' });
    const mm = /^data:(image\/[a-z]+);base64,(.*)$/.exec(r.data);
    res.writeHead(200, { 'Content-Type': mm[1], 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" }); return res.end(Buffer.from(mm[2], 'base64'));
  }
  const efm = /^\/api\/empfile\/(q\d+)$/.exec(pathname);
  if (efm && method === 'GET') {
    if (!hasHr(user) || !PAY) return send(res, 404, { error: 'File not found.' });
    const owner = PAY.employees.find(e => (e.docs || []).some(d => d.id === efm[1])), meta = owner && owner.docs.find(d => d.id === efm[1]);
    if (!meta || !(canDo(user, 'payroll') || (user.emp_id && owner.id === user.emp_id))) return send(res, 404, { error: 'File not found.' });
    const r = db.prepare('SELECT data FROM emp_files WHERE id=?').get(efm[1]); if (!r) return send(res, 404, { error: 'File not found.' });
    res.writeHead(200, { 'Content-Type': meta.type, 'Content-Disposition': 'attachment; filename="' + meta.name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '_') + '"', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'private, no-store' }); return res.end(Buffer.from(r.data, 'base64'));
  }
  const pfm = /^\/api\/pettyfile\/(pc\d+)$/.exec(pathname);
  if (pfm && method === 'GET') {
    const c = STATE && (STATE.petty || []).find(x => x.id === pfm[1]);
    if (!c || !c.receipt || !(user.role === 'admin' || hasAcct(user) || (user.emp_id && c.emp === user.emp_id))) return send(res, 404, { error: 'File not found.' });
    const r = db.prepare('SELECT data FROM emp_files WHERE id=?').get(c.id); if (!r) return send(res, 404, { error: 'File not found.' });
    res.writeHead(200, { 'Content-Type': c.receipt.type, 'Content-Disposition': 'inline; filename="' + c.receipt.name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '_') + '"', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox", 'Cache-Control': 'private, no-store' }); return res.end(Buffer.from(r.data, 'base64'));
  }
  const im = /^\/api\/item-image\/([A-Za-z0-9]+)$/.exec(pathname);
  if (im && method === 'GET') {
    const r = db.prepare('SELECT data FROM item_images WHERE id=?').get(im[1]); if (!r) return send(res, 404, { error: 'No picture.' });
    const mm = /^data:(image\/[a-z]+);base64,(.*)$/.exec(r.data);
    res.writeHead(200, { 'Content-Type': mm[1], 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" }); return res.end(Buffer.from(mm[2], 'base64'));
  }
  const am = /^\/api\/attachment\/(t\d+)$/.exec(pathname);
  if (am && method === 'GET') {
    const meta = STATE && STATE.attach.find(x => x.id === am[1]); if (!hasAcct(user)) return send(res, 403, { error: 'Your login does not include Accounting.' }); const r = meta && db.prepare('SELECT data FROM attach_data WHERE id=?').get(am[1]); if (!r) return send(res, 404, { error: 'File not found.' });
    res.writeHead(200, { 'Content-Type': meta.type, 'Content-Disposition': 'attachment; filename="' + meta.name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '_') + '"', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'private, no-store' }); return res.end(Buffer.from(r.data, 'base64'));
  }
  if (pathname === '/api/push/key' && method === 'GET') return send(res, 200, { key: vapidKeys().pub });
  if (pathname === '/api/push/subscribe' && method === 'POST') {
    const b = await readJson(req, 1e4), s = b.subscription || {}, k = s.keys || {};
    if (!webpush.endpointOk(String(s.endpoint || ''), PUSH_LOCAL)) bad('This browser\'s alert address is not supported.');
    if (typeof k.p256dh !== 'string' || typeof k.auth !== 'string' || k.p256dh.length > 200 || k.auth.length > 60) bad('The alert keys are not valid.');
    if (db.prepare('SELECT COUNT(*) n FROM push_subs WHERE user_id=?').get(user.id).n >= 10) db.prepare('DELETE FROM push_subs WHERE id=(SELECT MIN(id) FROM push_subs WHERE user_id=?)').run(user.id);
    db.prepare('INSERT INTO push_subs(user_id,endpoint,p256dh,auth,created) VALUES(?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id, p256dh=excluded.p256dh, auth=excluded.auth').run(user.id, s.endpoint, k.p256dh, k.auth, Date.now());
    const o = String(req.headers.origin || ''); if (/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o)) putMeta.run('push_origin', JSON.stringify(o));
    return send(res, 200, { ok: true });
  }
  if (pathname === '/api/push/unsubscribe' && method === 'POST') { const b = await readJson(req, 1e4); db.prepare('DELETE FROM push_subs WHERE user_id=? AND endpoint=?').run(user.id, String(b.endpoint || '')); return send(res, 200, { ok: true }); }
  if (pathname === '/api/hr/me' && method === 'GET') {
    if (!hasHr(user)) return send(res, 403, { error: 'Your login does not include HR.' });
    const emp = user.emp_id && PAY && PAY.employees.find(e => e.id === user.emp_id);
    const todo = (STATE.tasks || []).filter(k => k.assignee === user.username && k.status !== 'done').map(k => ({ id: k.id, title: k.title, due: k.due || '', status: k.status, priority: k.priority, project: ((STATE.projects || []).find(p => p.id === k.projectId) || {}).name || '' }));
    if (!emp) return send(res, 200, { linked: false, todo });
    const sh = tk.shiftFor(PAY, emp), now = tk.nowLocal(sh.tz), from = tk.addDay(now.date, -75), me = emp.id;
    const mini = { settings: { schedule: PAY.settings.schedule, cutA: PAY.settings.cutA, cutB: PAY.settings.cutB, payA: PAY.settings.payA, payB: PAY.settings.payB, factor: PAY.settings.factor, hoursPerDay: PAY.settings.hoursPerDay, shift: PAY.settings.shift, shifts: PAY.settings.shifts || [], nd: PAY.settings.nd, benefitLeave: PAY.settings.benefitLeave, carryMax: PAY.settings.carryMax }, employees: [{ id: emp.id, shiftId: emp.shiftId, nd: emp.nd, photoV: emp.photoV || 0, name: emp.name, no: emp.no, position: emp.position, status: emp.status, hired: emp.hired, rateType: emp.rateType, monthly: 0, daily: 0, leaveDays: emp.leaveDays, leaveCredits: emp.leaveCredits, type: emp.type, shift: emp.shift, docs: emp.docs || [], contact: emp.contact || {}, tin: emp.tin || '', sssNo: emp.sssNo || '', phicNo: emp.phicNo || '', hdmfNo: emp.hdmfNo || '' }],
      holidays: PAY.holidays.filter(h => h.date >= from), leaves: PAY.leaves.filter(l => l.emp === me && l.date >= from.slice(0, 4) + '-01-01'), dtr: PAY.dtr.filter(r => r.emp === me && r.date >= from), lreq: PAY.lreq.filter(q => q.emp === me).slice(-30), seq: {} };
    const bal = payroll.leaveBalances({ employees: [emp], leaves: PAY.leaves, settings: PAY.settings }, now.date.slice(0, 4))[0];
    const slips = PAY.runs.filter(r => r.status === 'posted' && (r.slips || []).some(x => x.empId === me)).slice(-24).reverse().map(r => ({ id: r.id, type: r.type, label: r.label, from: r.from, to: r.to, payDate: r.payDate, slips: r.slips.filter(x => x.empId === me) }));
    return send(res, 200, { linked: true, todo, now, shift: sh, clock: tk.clockCfg(PAY), payroll: mini, slips, balance: { credit: bal.credit, carry: bal.carry, paid: bal.paid, unpaid: bal.unpaid, left: bal.left, byType: bal.byType, benefit: bal.benefit }, policies: (PAY.policies || []).map(x => { const st = hrx.policyStatus(PAY, emp).find(y => y.id === x.id); return { id: x.id, title: x.title, body: x.body, v: x.v || 1, date: x.date, signed: st.signed, at: st.at, old: st.old }; }), boss: ((hrx.reportsTo(PAY, emp) || {}).name) || '', schedule: PAY.settings.schedule, petty: (STATE.petty || []).filter(c => c.emp === me).slice(-40).reverse(), pettyCats: core.PETTY_CATS.map(c => [c[0], c[1]]), vatRegistered: !!STATE.settings.vatRegistered });
  }
  if (pathname === '/api/payroll' && method === 'GET') {
    if (!canDo(user, 'payroll')) return send(res, 403, { error: 'You do not have payroll access.' });
    const tok = REV + '.' + HREV; if (query.get('rev') === tok) return send(res, 200, { rev: REV, tok, unchanged: true });
    return send(res, 200, { rev: REV, tok, payroll: PAY });
  }

  if (pathname === '/api/op' && method === 'POST') {
    const b = await readJson(req, user.role === 'admin' ? 25e6 : 6e6);
    const name = String(b.op);
    LAST_HELD = false; const detail = runOp(user, name, name === 'restore' ? { backup: b.args && b.args.backup } : b.args);
    const out = { rev: REV, tok: REV + '.' + HREV, state: OPS[name].hr ? undefined : stateFor(user), detail, held: LAST_HELD || undefined };
    if (OPS[name].pay && canDo(user, 'payroll')) out.payroll = PAY;
    return send(res, 200, out);
  }

  if (pathname === '/api/2fa/start' && method === 'POST') {
    if (has2fa(user.id)) return send(res, 400, { error: 'Two-factor sign-in is already on.' });
    const secret = totp.newSecret(); db.prepare('INSERT INTO user_2fa(user_id,secret,enabled,last_step) VALUES(?,?,0,0) ON CONFLICT(user_id) DO UPDATE SET secret=excluded.secret, enabled=0, last_step=0').run(user.id, secret);
    return send(res, 200, { secret: secret.match(/.{1,4}/g).join(' '), uri: totp.uri(secret, user.username, 'TCN Accounting') });
  }
  if (pathname === '/api/2fa/enable' && method === 'POST') {
    const b = await readJson(req, 1e4), k = 'tf|' + user.id; if (throttled(k)) return send(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' });
    const r = db.prepare('SELECT * FROM user_2fa WHERE user_id=?').get(user.id); if (!r || r.enabled) return send(res, 400, { error: 'Start the setup first.' });
    const st = totp.verify(r.secret, b.code, Date.now(), 0); if (!st) { noteFail(k); return send(res, 400, { error: 'That code is not right. Check the 6-digit code in your app and try again.' }); }
    db.prepare('UPDATE user_2fa SET enabled=1, last_step=? WHERE user_id=?').run(st, user.id); fails.delete(k); logAudit(user, '2fa', 'Turned on two-factor sign-in');
    return send(res, 200, { ok: true });
  }
  if (pathname === '/api/2fa/disable' && method === 'POST') {
    const b = await readJson(req, 1e4), k = 'tf|' + user.id; if (throttled(k)) return send(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' });
    const row = db.prepare('SELECT * FROM users WHERE id=?').get(user.id), r = db.prepare('SELECT * FROM user_2fa WHERE user_id=? AND enabled=1').get(user.id);
    if (!r) return send(res, 400, { error: 'Two-factor sign-in is not on.' });
    if (!checkPw(String(b.password || ''), row.pw_hash) || !totp.verify(r.secret, b.code, Date.now(), r.last_step)) { noteFail(k); return send(res, 400, { error: 'Your password or code is not right.' }); }
    db.prepare('DELETE FROM user_2fa WHERE user_id=?').run(user.id); fails.delete(k); logAudit(user, '2fa', 'Turned off two-factor sign-in');
    return send(res, 200, { ok: true });
  }

  if (pathname === '/api/password' && method === 'POST') {
    const b = await readJson(req, 1e5); const pkey = 'pw|' + user.id;
    if (throttled(pkey)) return send(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' });
    const row = db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
    if (!checkPw(String(b.current || ''), row.pw_hash)) { noteFail(pkey); return send(res, 400, { error: 'Your current password is not right.' }); }
    db.prepare('UPDATE users SET pw_hash=? WHERE id=?').run(hashPw(validPassword(b.password, row.username)), user.id); fails.delete(pkey);
    const m = new RegExp(COOKIE + '=([^;]+)').exec(req.headers.cookie || '');
    db.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash<>?').run(user.id, m ? sha(m[1]) : '');
    logAudit(user, 'password', 'Changed own password');
    return send(res, 200, { ok: true });
  }


  /* ---- Messenger: direct messages and group channels between logins ---- */
  if (pathname.startsWith('/api/chat')) {
    const me = user.id, active = () => allUsers().filter(u => u.active), nameOf = id => { const r = db.prepare('SELECT name FROM users WHERE id=?').get(id); return r ? r.name : 'Former user'; };
    const dmId = (a, b) => 'd' + Math.min(a, b) + '-' + Math.max(a, b);
    const canSee = ch => { if (ch === 'all') return true; const m = /^d(\d+)-(\d+)$/.exec(ch); if (m) return Number(m[1]) === me || Number(m[2]) === me; return !!db.prepare('SELECT 1 FROM chat_members WHERE channel=? AND user_id=?').get(ch, me); };
    const seenSeq = ch => (db.prepare('SELECT seq FROM chat_reads WHERE user_id=? AND channel=?').get(me, ch) || { seq: 0 }).seq;
    const lastOf = ch => db.prepare('SELECT seq,user_id,text,at FROM chat_msgs WHERE channel=? ORDER BY seq DESC LIMIT 1').get(ch);
    const unreadOf = ch => db.prepare('SELECT COUNT(*) n FROM chat_msgs WHERE channel=? AND seq>? AND user_id<>?').get(ch, seenSeq(ch), me).n;
    if (pathname === '/api/chat' && method === 'GET') {
      const people = active().map(u => ({ id: u.id, name: u.name, username: u.username }));
      const channels = [];
      const add = (id, kind, name, members) => { const l = lastOf(id); channels.push({ id, kind, name, members, unread: unreadOf(id), last: l ? { text: l.text.slice(0, 80), at: l.at, by: l.user_id === me ? 'You' : nameOf(l.user_id).split(' ')[0] } : null }); };
      add('all', 'all', 'Everyone', people.map(p => p.id));
      db.prepare("SELECT c.id,c.name,c.created_by FROM chat_channels c JOIN chat_members m ON m.channel=c.id WHERE c.kind='group' AND m.user_id=? ORDER BY c.created_at").all(me).forEach(c => { add(c.id, 'group', c.name, db.prepare('SELECT user_id FROM chat_members WHERE channel=?').all(c.id).map(r => r.user_id)); channels[channels.length - 1].owner = c.created_by === me || user.role === 'admin'; });
      people.filter(p => p.id !== me).forEach(p => add(dmId(me, p.id), 'dm', p.name, [me, p.id]));
      return send(res, 200, { me, people, channels, unread: channels.reduce((n, c) => n + c.unread, 0) });
    }
    if (pathname === '/api/chat/msgs' && method === 'GET') {
      const ch = String(query.get('channel') || ''), after = Math.max(0, parseInt(query.get('after'), 10) || 0);
      if (!canSee(ch)) return send(res, 404, { error: 'Conversation not found.' });
      const rows = after ? db.prepare('SELECT * FROM chat_msgs WHERE channel=? AND seq>? ORDER BY seq LIMIT 200').all(ch, after) : db.prepare('SELECT * FROM (SELECT * FROM chat_msgs WHERE channel=? ORDER BY seq DESC LIMIT 100) ORDER BY seq').all(ch);
      return send(res, 200, { msgs: rows.map(r => ({ id: r.seq, user: r.user_id, name: nameOf(r.user_id), text: r.text, task: r.task_id ? { id: r.task_id, title: r.task_title } : null, at: r.at })) });
    }
    if (method !== 'GET' && !user.active) return send(res, 403, { error: 'Your login is switched off.' });
    if (pathname === '/api/chat/send' && method === 'POST') {
      const b = await readJson(req, 1e5), ch = String(b.channel || ''), text = String(b.text || '').trim().slice(0, 2000);
      if (!canSee(ch)) return send(res, 404, { error: 'Conversation not found.' }); if (!text) return send(res, 400, { error: 'Type a message first.' });
      const dm = /^d(\d+)-(\d+)$/.exec(ch); if (dm) { const other = Number(dm[1]) === me ? Number(dm[2]) : Number(dm[1]); const o = db.prepare('SELECT active FROM users WHERE id=?').get(other); if (!o || !o.active) return send(res, 400, { error: 'That person no longer has an active login.' }); }
      const now = Date.now(); chatRate.set(me, (chatRate.get(me) || []).filter(t => now - t < 60000).concat(now)); if (chatRate.get(me).length > 40) return send(res, 429, { error: 'Slow down a little. Try again in a minute.' });
      let tid = null, ttl = null; if (b.task && STATE) { const t = (STATE.tasks || []).find(x => x.id === String(b.task)); if (t) { tid = t.id; ttl = t.title.slice(0, 120); } }
      const r = db.prepare('INSERT INTO chat_msgs(channel,user_id,text,task_id,task_title,at) VALUES(?,?,?,?,?,?)').run(ch, me, text, tid, ttl, now);
      db.prepare('INSERT INTO chat_reads(user_id,channel,seq) VALUES(?,?,?) ON CONFLICT(user_id,channel) DO UPDATE SET seq=MAX(seq,excluded.seq)').run(me, ch, r.lastInsertRowid);
      db.prepare('DELETE FROM chat_msgs WHERE channel=? AND seq<=(SELECT seq FROM chat_msgs WHERE channel=? ORDER BY seq DESC LIMIT 1 OFFSET 3000)').run(ch, ch);
      { const ids = ch === 'all' ? active().map(u => u.id) : dm ? [Number(dm[1]) === me ? Number(dm[2]) : Number(dm[1])] : db.prepare('SELECT user_id FROM chat_members WHERE channel=?').all(ch).map(x => x.user_id);
        const gname = ch === 'all' ? 'Everyone' : (db.prepare('SELECT name FROM chat_channels WHERE id=?').get(ch) || {}).name, who = nameOf(me), title = dm ? who : gname;
        pushTo(ids.filter(i => i !== me), { type: 'chat', channel: ch, title, body: (dm ? '' : who.split(' ')[0] + ': ') + text.slice(0, 140), tag: 'tcn-chat-' + ch }); }
      return send(res, 200, { id: Number(r.lastInsertRowid) });
    }
    if (pathname === '/api/chat/read' && method === 'POST') {
      const b = await readJson(req, 1e4), ch = String(b.channel || ''); if (!canSee(ch)) return send(res, 404, { error: 'Conversation not found.' });
      db.prepare('INSERT INTO chat_reads(user_id,channel,seq) VALUES(?,?,?) ON CONFLICT(user_id,channel) DO UPDATE SET seq=MAX(seq,excluded.seq)').run(me, ch, Math.max(0, parseInt(b.seq, 10) || 0)); return send(res, 200, { ok: true });
    }
    if (pathname === '/api/chat/group' && method === 'POST') {
      const b = await readJson(req, 1e5), name = String(b.name || '').trim().slice(0, 60); if (!name) return send(res, 400, { error: 'Give the group a name.' });
      const ids = new Set(active().map(u => u.id)), members = [...new Set((Array.isArray(b.members) ? b.members : []).map(Number).filter(id => ids.has(id)).concat(me))]; if (members.length < 2) return send(res, 400, { error: 'Choose at least one other person.' });
      if (db.prepare("SELECT COUNT(*) n FROM chat_channels WHERE kind='group'").get().n >= 200) return send(res, 400, { error: 'There are too many groups already.' });
      const id = 'g' + crypto.randomBytes(5).toString('hex'); db.prepare("INSERT INTO chat_channels(id,name,kind,created_by,created_at) VALUES(?,?,'group',?,?)").run(id, name, me, Date.now()); members.forEach(m => db.prepare('INSERT INTO chat_members(channel,user_id) VALUES(?,?)').run(id, m));
      return send(res, 200, { id });
    }
    const gm = /^\/api\/chat\/group\/(g[0-9a-f]+)$/.exec(pathname);
    if (gm && method === 'POST') {
      const g = db.prepare("SELECT * FROM chat_channels WHERE id=? AND kind='group'").get(gm[1]); if (!g || !canSee(g.id)) return send(res, 404, { error: 'Group not found.' });
      if (g.created_by !== me && user.role !== 'admin') return send(res, 403, { error: 'Only the person who made the group, or an administrator, can change it.' });
      const b = await readJson(req, 1e5);
      if (b.delete) { ['chat_msgs', 'chat_members', 'chat_reads'].forEach(t => db.prepare('DELETE FROM ' + t + ' WHERE channel=?').run(g.id)); db.prepare('DELETE FROM chat_channels WHERE id=?').run(g.id); return send(res, 200, { ok: true }); }
      if (b.name !== undefined) { const nm = String(b.name).trim().slice(0, 60); if (!nm) return send(res, 400, { error: 'Give the group a name.' }); db.prepare('UPDATE chat_channels SET name=? WHERE id=?').run(nm, g.id); }
      const ids = new Set(active().map(u => u.id)); if (Array.isArray(b.members)) { const want = new Set(b.members.map(Number).filter(id => ids.has(id)).concat(g.created_by ? [g.created_by] : [])); db.prepare('DELETE FROM chat_members WHERE channel=?').run(g.id); want.forEach(m => db.prepare('INSERT INTO chat_members(channel,user_id) VALUES(?,?)').run(g.id, m)); }
      return send(res, 200, { ok: true });
    }
    return send(res, 404, { error: 'Not found.' });
  }
  /* Names for the task owner choice: any login with Accounting, no roles or other details. */
  if (pathname === '/api/people' && method === 'GET') { if (!hasTeams(user) && user.role !== 'admin') return send(res, 403, { error: 'Your login does not include Accounting or Teams.' }); return send(res, 200, { people: allUsers().filter(u => u.active && (u.teams || u.role === 'admin')).map(u => ({ username: u.username, name: u.name })) }); }

  if (pathname === '/api/history' && method === 'GET') {
    if (!(canManage(user) || hasAcct(user))) return send(res, 403, { error: 'Your login does not include Accounting.' });
    const tbl = String(query.get('tbl') || ''), id = String(query.get('id') || '').slice(0, 30); if (!['docs', 'orders', 'parties', 'items', 'accounts'].includes(tbl) || !id) return send(res, 400, { error: 'Choose a record.' });
    return send(res, 200, { rows: chg.list(tbl, id, 100) });
  }
  if (pathname === '/api/holds' && method === 'GET') {
    const mine = isApprover(user), rows = db.prepare(mine ? 'SELECT * FROM holds ORDER BY id DESC LIMIT 200' : 'SELECT * FROM holds WHERE user_id=? ORDER BY id DESC LIMIT 100').all(...(mine ? [] : [user.id]));
    const ppl = user.role === 'admin' ? db.prepare("SELECT id,name,role FROM users WHERE active=1 AND role IN ('accounting','admin')").all() : [];
    return send(res, 200, { rows: rows.map(r => ({ id: r.id, op: r.op, userId: r.user_id, user: r.user_name, amount: r.amount, label: r.label, at: r.created_at, status: r.status, by: r.decided_by, decidedAt: r.decided_at, note: r.note })), approver: mine, limit: approvalLimit(), approvers: user.role === 'admin' ? approverIds() : undefined, people: ppl });
  }
  if (pathname === '/api/holds/settings' && method === 'POST') {
    if (user.role !== 'admin') return send(res, 403, { error: 'Only administrators can change the approval rules.' });
    const b = await readJson(req, 1e4), lim = Math.round(Number(b.limit)); if (!Number.isFinite(lim) || lim < 0 || lim > 1e12) bad('Enter the limit as an amount, or 0 to turn approvals off.');
    const ids = [...new Set((Array.isArray(b.approvers) ? b.approvers : []).map(Number))].filter(i => db.prepare("SELECT 1 FROM users WHERE id=? AND active=1 AND role IN ('accounting','admin')").get(i));
    putMeta.run('approval_limit', JSON.stringify(lim)); putMeta.run('approver_ids', JSON.stringify(ids)); logAudit(user, 'setApprovals', lim ? 'limit ' + (lim / 100).toFixed(2) + ', ' + ids.length + ' approver(s)' : 'off'); return send(res, 200, { limit: approvalLimit(), approvers: approverIds() });
  }
  { const hm = pathname.match(/^\/api\/holds\/(\d+)$/); if (hm && method === 'POST') {
    if (!isApprover(user)) return send(res, 403, { error: 'You are not an approver.' });
    const b = await readJson(req, 1e4), h = db.prepare('SELECT * FROM holds WHERE id=?').get(Number(hm[1]));
    if (!h || h.status !== 'pending') bad('That request has already been decided.'); const note = str(b.note, 200);
    if (b.decision === 'reject') { db.prepare("UPDATE holds SET status='rejected',decided_by=?,decided_at=?,note=? WHERE id=?").run(user.name, new Date().toISOString(), note, h.id); logAudit(user, 'rejectHold', h.label + (note ? ': ' + note : '')); pushTo([h.user_id], { title: 'Not approved', body: h.label + (note ? ': ' + note : ''), url: '/#holds' }); return send(res, 200, { ok: true }); }
    if (b.decision !== 'approve') bad('Choose approve or reject.');
    if (h.user_id === user.id) bad('Someone else must approve your own request.');
    const req0 = db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(h.user_id); if (!req0) bad('The person who asked is no longer active. Reject this request.');
    let detail; try { detail = runOp(req0, h.op, JSON.parse(h.args), { approved: true }); } catch (e) { return send(res, e.status || 400, { error: 'It could not be posted: ' + e.message + ' Reject it and ask for it to be entered again.' }); }
    db.prepare("UPDATE holds SET status='approved',decided_by=?,decided_at=?,note=? WHERE id=?").run(user.name, new Date().toISOString(), note, h.id); logAudit(user, 'approveHold', h.label); pushTo([h.user_id], { title: 'Approved', body: h.label, url: '/#holds' });
    return send(res, 200, { detail: String(detail || 'Approved and posted'), state: stateFor(user), rev: REV }); } }
  if (user.role !== 'admin') return send(res, 403, { error: 'Your role does not allow this.' });

  if (pathname.startsWith('/api/admin/')) {
    if (user.role !== 'admin') return send(res, 403, { error: 'Only administrators can use this page.' });
    if (pathname === '/api/admin/security' && method === 'GET') {
      const names = new Map(db.prepare('SELECT id,name,username FROM users').all().map(x => [x.id, x]));
      const sessions = db.prepare('SELECT token_hash,user_id,created_at,seen_at,expires_at,ip,ua FROM sessions WHERE expires_at>? ORDER BY seen_at DESC').all(Date.now()).map(x => ({ id: x.token_hash.slice(0, 16), userId: x.user_id, name: (names.get(x.user_id) || {}).name || '', username: (names.get(x.user_id) || {}).username || '', since: x.created_at || 0, seen: x.seen_at || 0, ip: x.ip || '', ua: x.ua || '', current: x.token_hash === user.tokenHash }));
      const logins = db.prepare("SELECT at,user_name,action,detail FROM audit WHERE action IN ('login','loginFailed','newDevice') ORDER BY id DESC LIMIT 150").all();
      const stats = { users: userCount(), active: db.prepare('SELECT COUNT(*) c FROM users WHERE active=1').get().c, withTwo: db.prepare('SELECT COUNT(*) c FROM user_2fa WHERE enabled=1').get().c, admins: activeAdmins(), dbBytes: (() => { try { return fs.statSync(path.join(DATA_DIR, 'tcn-accounting.db')).size; } catch (e) { return 0; } })(), failed24h: db.prepare("SELECT COUNT(*) c FROM audit WHERE action='loginFailed' AND at>?").get(new Date(Date.now() - 864e5).toISOString()).c };
      return send(res, 200, { sessions, logins, idleMin: idleMin(), stats, lastDownload: getMeta('last_download') });
    }
    if (pathname === '/api/admin/idle' && method === 'POST') {
      const b = await readJson(req, 1e3), v = Math.round(Number(b.minutes)); if (!Number.isFinite(v) || v < 0 || v > 1440 || (v > 0 && v < 5)) bad('Choose 0 (never) or 5 to 1440 minutes.');
      putMeta.run('idle_min', JSON.stringify(v)); logAudit(user, 'setIdle', v ? v + ' minutes' : 'off'); return send(res, 200, { idleMin: idleMin() });
    }
    if (pathname === '/api/admin/signout' && method === 'POST') {
      const b = await readJson(req, 1e3); let n = 0;
      if (b.all) n = db.prepare('DELETE FROM sessions WHERE token_hash<>?').run(user.tokenHash).changes;
      else if (b.userId) n = db.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash<>?').run(Number(b.userId), user.tokenHash).changes;
      else if (/^[0-9a-f]{16}$/.test(String(b.id || ''))) n = db.prepare('DELETE FROM sessions WHERE substr(token_hash,1,16)=? AND token_hash<>?').run(b.id, user.tokenHash).changes;
      else bad('Choose who to sign out.');
      logAudit(user, 'signOutSessions', n + (b.all ? ' (everyone else)' : b.userId ? ' (one person)' : ' (one device)')); return send(res, 200, { signedOut: n });
    }
    if (pathname === '/api/admin/audit' && method === 'GET') {
      const q = new URL(req.url, 'http://x').searchParams, lim = Math.min(2000, Math.max(1, Number(q.get('limit')) || 500)), who = String(q.get('who') || '').slice(0, 60), act = String(q.get('action') || '').slice(0, 40), from = String(q.get('from') || '').slice(0, 10), to = String(q.get('to') || '').slice(0, 10);
      const rows = db.prepare('SELECT at,user_name,action,detail FROM audit WHERE (?1=\'\' OR user_name LIKE \'%\'||?1||\'%\') AND (?2=\'\' OR action=?2) AND (?3=\'\' OR substr(at,1,10)>=?3) AND (?4=\'\' OR substr(at,1,10)<=?4) ORDER BY id DESC LIMIT ?5').all(who, act, from, to, lim);
      return send(res, 200, { rows, actions: db.prepare('SELECT DISTINCT action FROM audit ORDER BY action').all().map(x => x.action) });
    }
    return send(res, 404, { error: 'Not found.' });
  }
  if (pathname === '/api/users' && method === 'GET') return send(res, 200, { users: allUsers() });
  if (pathname === '/api/users' && method === 'POST') {
    const b = await readJson(req, 1e5);
    const username = validUsername(b.username), name = validName(b.name), pw = validPassword(b.password, b.username);
    if (!PRESET.hasOwnProperty(b.role)) bad('Choose a role.');
    if (db.prepare('SELECT 1 FROM users WHERE username=?').get(username)) bad('That username is taken.');
    const P = PRESET[b.role], on = (k, d) => (b[k] !== undefined ? (b[k] ? 1 : 0) : d); // the role decides the tiles unless the request names them; an Admin can adjust them afterwards
    const acct = on('acct', P.acct), hr = on('hr', P.hr), tm = on('teams', P.tm), pay = b.role === 'sales' ? 0 : on('payroll', P.pay), emp = cleanEmpLink(b.empId, 0);
    if (!acct && !hr && !tm && !pay && b.role !== 'management') bad('Give this person access to Accounting, HR, Teams, or a mix.');
    const modsJson = b.mods !== undefined ? cleanMods(null, b.mods, b.role) : null;
    db.prepare('INSERT INTO users(username,name,role,pw_hash,active,created_at,can_payroll,can_acct,can_hr,emp_id,can_teams,mods) VALUES(?,?,?,?,1,?,?,?,?,?,?,?)').run(username, name, b.role, hashPw(pw), new Date().toISOString(), pay, acct, hr, emp, tm, modsJson);
    logAudit(user, 'addUser', username + ' (' + b.role + (pay ? ', payroll' : '') + (acct ? '' : ', no accounting') + (hr ? ', hr' : '') + (tm ? ', teams' : '') + ')');
    return send(res, 200, { users: allUsers() });
  }
  const m = /^\/api\/users\/(\d+)$/.exec(pathname);
  if (m && method === 'POST') {
    const id = Number(m[1]); const t = db.prepare('SELECT * FROM users WHERE id=?').get(id); if (!t) return send(res, 404, { error: 'User not found.' });
    const b = await readJson(req, 1e5); const notes = [];
    const role = b.role !== undefined ? b.role : t.role, active = b.active !== undefined ? (b.active ? 1 : 0) : t.active;
    if (!PRESET.hasOwnProperty(role)) bad('Choose a role.');
    const P = PRESET[role], changed = role !== t.role; // a new role resets the tiles to that role's bundle (own-time HR stays as it was)
    let pay = changed ? P.pay : b.payroll !== undefined ? (b.payroll ? 1 : 0) : t.can_payroll; if (role === 'sales') pay = 0;
    const acct = changed ? P.acct : b.acct !== undefined ? (b.acct ? 1 : 0) : t.can_acct, hr = changed ? (P.hr || t.can_hr) : b.hr !== undefined ? (b.hr ? 1 : 0) : t.can_hr, emp = b.empId !== undefined ? cleanEmpLink(b.empId, id) : t.emp_id, tm = changed ? P.tm : b.teams !== undefined ? (b.teams ? 1 : 0) : t.can_teams;
    if (!acct && !hr && !pay && !tm && role !== 'admin' && role !== 'management') bad('Give this person access to Accounting, HR, Teams, or a mix.');
    if (!PRESET.hasOwnProperty(role)) bad('Choose a role.');
    if (t.role === 'admin' && t.active && (role !== 'admin' || !active) && activeAdmins() <= 1) bad('There must be at least one active admin.');
    if (b.name !== undefined) db.prepare('UPDATE users SET name=? WHERE id=?').run(validName(b.name), id);
    const modsJson = b.mods !== undefined ? cleanMods(changed ? null : t, b.mods, role) : (role === 'admin' || changed ? null : t.mods || null);
    db.prepare('UPDATE users SET role=?, active=?, can_payroll=?, can_acct=?, can_hr=?, emp_id=?, can_teams=?, mods=? WHERE id=?').run(role, active, pay, acct, hr, emp, tm, modsJson, id);
    if (b.mods !== undefined && (modsJson || '') !== (t.mods || '')) notes.push('modules ' + (modsJson ? Object.entries(JSON.parse(modsJson)).map(([k, v]) => k + '=' + (v.join('+') || 'none')).join(' ') : 'all'));
    if (acct !== t.can_acct) notes.push(acct ? 'accounting on' : 'accounting off'); if (hr !== t.can_hr) notes.push(hr ? 'hr on' : 'hr off'); if (tm !== t.can_teams) notes.push(tm ? 'teams on' : 'teams off'); if (emp !== t.emp_id) notes.push('employee link ' + (emp || 'removed'));
    if (role !== t.role) notes.push('role ' + role); if (active !== t.active) notes.push(active ? 'reactivated' : 'deactivated'); if (pay !== t.can_payroll) notes.push(pay ? 'payroll access on' : 'payroll access off');
    if (b.reset2fa) { db.prepare('DELETE FROM user_2fa WHERE user_id=?').run(id); notes.push('two-factor reset'); }
    if (b.password) { db.prepare('UPDATE users SET pw_hash=? WHERE id=?').run(hashPw(validPassword(b.password, t.username)), id); notes.push('password reset'); }
    if (!active || b.password || b.reset2fa || role !== t.role) db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
    logAudit(user, 'editUser', t.username + ': ' + (notes.join(', ') || 'updated'));
    return send(res, 200, { users: allUsers() });
  }
  if (pathname === '/api/audit' && method === 'GET') return send(res, 200, { rows: db.prepare('SELECT at,user_name,action,detail FROM audit ORDER BY id DESC LIMIT 300').all() });
  if (pathname === '/api/golive' && method === 'GET') {
    let files = []; try { files = fs.readdirSync(path.join(DATA_DIR, 'backups')).filter(f => f.endsWith('.db')).sort(); } catch (e) { /* none */ }
    const last = files.length ? fs.statSync(path.join(DATA_DIR, 'backups', files[files.length - 1])).mtimeMs : 0, us = allUsers();
    return send(res, 200, { dataDir: DATA_DIR, customDataDir: !!process.env.DATA_DIR, secure: !!(req.socket.encrypted || (TRUST_PROXY && /https/.test(String(req.headers['x-forwarded-proto'] || '')))), backups: { count: files.length, last: last ? new Date(last).toISOString() : null }, downloaded: getMeta('last_download'), users: us.length, admins: us.filter(u => u.role === 'admin' && u.active !== false).length, active: us.filter(u => u.active !== false).length });
  }
  if (pathname === '/api/backup' && method === 'GET') {
    putMeta.run('last_download', JSON.stringify(new Date().toISOString()));
    const body = JSON.stringify({ format: 'tcn-accounting-backup', v: 2, books: STATE, payroll: PAY, images: Object.fromEntries(db.prepare('SELECT id,data FROM item_images').all().map(r => [r.id, r.data])), attachments: Object.fromEntries(db.prepare('SELECT id,data FROM attach_data').all().map(r => [r.id, r.data])), pics: Object.fromEntries(db.prepare('SELECT id,data FROM pics').all().map(r => [r.id, r.data])), empFiles: Object.fromEntries(db.prepare('SELECT id,data FROM emp_files').all().map(r => [r.id, r.data])) }, null, 2);
    return send(res, 200, body, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="tcn-accounting-backup-' + core.isoDate(new Date()) + '.json"' });
  }
  return send(res, 404, { error: 'Not found.' });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(self), payment=(), usb=()'); res.setHeader('Cross-Origin-Opener-Policy', 'same-origin'); res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (req.socket.encrypted || (TRUST_PROXY && /https/.test(String(req.headers['x-forwarded-proto'] || '')))) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try {
    const u = new URL(req.url, 'http://x');
    if (u.pathname.startsWith('/api/')) return await api(req, res, u.pathname, u.searchParams);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    return serveStatic(req, res, decodeURIComponent(u.pathname));
  } catch (e) {
    if (e.status) return send(res, e.status, { error: e.message });
    console.error(e); return send(res, 500, { error: 'Something went wrong on the server.' });
  }
});

server.headersTimeout = 15e3; server.requestTimeout = 60e3; server.maxHeadersCount = 60;

/* ---------- Automatic database backups ---------- */
function backupDb() {
  try {
    const dir = path.join(DATA_DIR, 'backups');
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.db')).sort(); const last = files[files.length - 1];
    if (last && Date.now() - fs.statSync(path.join(dir, last)).mtimeMs < 20 * 3600e3) return;
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
    db.exec("VACUUM INTO '" + path.join(dir, 'tcn-accounting-' + stamp + '.db').replace(/'/g, "''") + "'");
    fs.readdirSync(dir).filter(f => f.endsWith('.db')).sort().slice(0, -14).forEach(f => fs.unlinkSync(path.join(dir, f)));
  } catch (e) { console.error('Backup failed:', e.message); }
}
backupDb();
try { fs.chmodSync(DATA_DIR, 0o700); for (const f of fs.readdirSync(DATA_DIR)) { const q = path.join(DATA_DIR, f); if (fs.statSync(q).isDirectory()) { fs.chmodSync(q, 0o700); fs.readdirSync(q).forEach(x => fs.chmodSync(path.join(q, x), 0o600)); } else fs.chmodSync(q, 0o600); } } catch (e) { /* best effort */ }
setInterval(backupDb, 6 * 3600e3).unref();
/* Daily nudges (once a day each): tax deadlines in the next 3 days, and no off-server backup for a week. */
function dailyReminders() {
  try {
    if (!STATE) return; const today = core.isoDate(new Date()), done = getMeta('nudged') || {}; if (done.day !== today) { done.day = today; done.k = []; }
    const to = taxcal.taxCalendar(STATE.settings, today, core.addDays ? core.addDays(today, 3) : today).filter(x => x.days >= 0);
    const people = db.prepare("SELECT id FROM users WHERE active=1 AND role IN ('admin','accounting')").all().map(x => x.id);
    for (const x of to) if (!done.k.includes(x.id)) { done.k.push(x.id); pushTo(people, { title: x.days === 0 ? 'Due today: ' + x.form : 'Due in ' + x.days + ' day' + (x.days === 1 ? '' : 's') + ': ' + x.form, body: x.title, url: '/#taxcal' }); }
    const dl = getMeta('last_download'), age = dl ? (Date.now() - new Date(dl).getTime()) / 864e5 : null;
    if ((age === null || age > 7) && !done.k.includes('backup')) { done.k.push('backup'); pushTo(db.prepare("SELECT id FROM users WHERE active=1 AND role='admin'").all().map(x => x.id), { title: 'Download a backup', body: age === null ? 'No backup copy has been downloaded yet.' : 'The last downloaded backup is ' + Math.round(age) + ' days old.', url: '/#adminsec' }); }
    if (new Date(today + 'T12:00:00Z').getUTCDay() === 1 && !done.k.includes('weekly')) { // Monday: a plain summary for the owners
      done.k.push('weekly'); const lines = boss.bossSummary(core, STATE, today).slice(0, 4).map(x => x.text);
      if (lines.length) pushTo(db.prepare("SELECT id FROM users WHERE active=1 AND role IN ('admin','management')").all().map(x => x.id), { title: 'Your week at a glance', body: lines.join(' ').slice(0, 300), url: '/#management' });
    }
    putMeta.run('nudged', JSON.stringify(done));
  } catch (e) { /* reminders are a convenience */ }
}
setInterval(dailyReminders, 3 * 3600e3).unref(); setTimeout(dailyReminders, 20e3).unref();
setInterval(() => { db.prepare('DELETE FROM sessions WHERE expires_at<?').run(Date.now()); }, 3600e3).unref();

function shutdown() { server.close(); try { db.close(); } catch (e) { /* ignore */ } process.exit(0); }
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
if (SAMPLE_MODE && db.prepare('SELECT COUNT(*) c FROM users').get().c === 0) {
  const now = new Date().toISOString(), today = core.isoDate(new Date()), ids = {};
  for (const u of SAMPLE_USERS) ids[u.username] = Number(db.prepare('INSERT INTO users(username,name,role,pw_hash,active,created_at,can_payroll,can_acct,can_hr,can_teams) VALUES(?,?,?,?,1,?,?,?,?,?)').run(u.username, u.name, u.role, hashPw(u.password), now, u.payroll, u.acct === 0 ? 0 : 1, u.hr ? 1 : 0, u.teams ? 1 : 0).lastInsertRowid);
  const s = core.buildExample(today), p = payroll.buildExamplePayroll(s, today); s.settings.name = 'TCN Interior Solution, Inc. (sample)';
  tk.buildExampleTime(p, today); const firstEmp = p.employees.find(e => e.status === 'active'); if (firstEmp) db.prepare("UPDATE users SET emp_id=? WHERE username='employee'").run(firstEmp.id);
  commit(s, p, { user: { id: ids.admin, name: 'Administrator', role: 'admin' }, action: 'setup', detail: 'Sample environment created' });
}
server.listen(PORT, HOST, () => console.log((OFFLINE_MODE ? 'OFFLINE COPY of the TCN Accounting System' : 'TCN Accounting System') + ' running on http://localhost:' + PORT + '  (data in ' + DATA_DIR + ')'));
