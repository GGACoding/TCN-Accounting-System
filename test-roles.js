// The six roles: presets, migration of old logins. Run: node test-roles.js
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
let n = 0; const ok = (c, m) => { n++; if (!c) { console.error('FAIL: ' + m); process.exitCode = 1; throw new Error(m); } };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'roles-')), PORT = 3968; let srv;
const start = async () => { srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, HOST: '127.0.0.1', SAMPLE_MODE: '1', DATA_DIR: dir }, stdio: ['ignore', 'ignore', process.env.DBG ? 'inherit' : 'ignore'] }); for (let i = 0; i < 60; i++) { try { await fetch('http://127.0.0.1:' + PORT + '/api/session'); return; } catch (e) { await new Promise(r => setTimeout(r, 150)); } } throw new Error('no start'); };
const stop = () => new Promise(r => { if (!srv || srv.exitCode !== null) return r(); srv.on('exit', r); srv.kill('SIGTERM'); });
const client = () => { let ck = ''; return async (m, u, b) => { const r = await fetch('http://127.0.0.1:' + PORT + u, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'tcn', Cookie: ck }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0]; let j = {}; try { j = await r.json(); } catch (e) { /* none */ } return { s: r.status, j }; }; };
const login = async (u, p) => { const c = client(); const r = await c('POST', '/api/login', { username: u, password: p }); ok(r.s === 200, u + ' signs in'); return c; };

const { DatabaseSync } = require('node:sqlite');
(async () => {
  try {
    // 1. Build a database that looks like the one before the six roles, then start the server on it.
    await start(); await stop();
    { const d = new DatabaseSync(path.join(dir, 'tcn-accounting.db'));
      const keep = d.prepare('SELECT * FROM users').all(); const hash = keep.find(u => u.username === 'admin').pw_hash;
      d.exec('PRAGMA foreign_keys = OFF'); d.exec('DROP TABLE users');
      d.exec("CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','staff','viewer','sales')), pw_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, can_payroll INTEGER NOT NULL DEFAULT 0, can_acct INTEGER NOT NULL DEFAULT 1, can_hr INTEGER NOT NULL DEFAULT 0, emp_id TEXT NOT NULL DEFAULT '', can_teams INTEGER NOT NULL DEFAULT 0)");
      const ins = d.prepare('INSERT INTO users(username,name,role,pw_hash,active,created_at,can_payroll,can_acct,can_hr,can_teams) VALUES(?,?,?,?,1,?,?,?,?,?)');
      for (const [u, r, pay, acct, hr, tm] of [['admin', 'admin', 1, 1, 1, 0], ['bob', 'staff', 0, 1, 0, 0], ['tom', 'staff', 0, 0, 0, 1], ['hrs', 'staff', 1, 0, 1, 0], ['owner', 'viewer', 0, 1, 0, 0], ['emp', 'viewer', 0, 0, 1, 0], ['hrv', 'viewer', 1, 0, 1, 0], ['sal', 'sales', 1, 1, 0, 0]]) ins.run(u, u, r, hash, '2026-01-01', pay, acct, hr, tm);
      d.close(); }
    await start();
    const A = await login('admin', 'Sample-Admin-1');
    const us = (await A('GET', '/api/users')).j.users, by = n => us.find(u => u.username === n);
    ok(by('bob').role === 'accounting' && by('bob').acctFlag, 'old Staff becomes Accounting and keeps Accounting');
    ok(by('tom').role === 'sales' && by('tom').teamsFlag && !by('tom').acctFlag, 'old Teams-only Staff becomes Sales (Teams only)');
    ok(by('hrs').role === 'hr' && by('hrs').payrollFlag, 'old Staff with payroll and no Accounting becomes HR');
    ok(by('owner').role === 'management' && by('owner').acctFlag, 'old Viewer with Accounting becomes Management');
    ok(by('emp').role === 'viewonly' && !by('emp').acctFlag && by('emp').hrFlag, 'old employee-only Viewer becomes View-only without Accounting');
    ok(by('hrv').role === 'hr', 'old HR Viewer becomes HR');
    ok(by('sal').role === 'sales' && !by('sal').acctFlag && by('sal').teamsFlag && !by('sal').payrollFlag, 'old Sales login becomes Teams only');
    ok(us.length === 8 && by('admin').role === 'admin', 'nobody lost');

    // 2. Presets for new people
    const add = (u, role, extra) => A('POST', '/api/users', { name: u, username: u, role, password: 'Password-long-1', ...(extra || {}) });
    for (const r of ['accounting', 'admin', 'hr', 'management', 'sales', 'viewonly']) ok((await add('n_' + r, r)).s === 200, 'add ' + r);
    ok((await add('n_old', 'staff')).s === 400 && (await add('n_old2', 'viewer')).s === 400, 'the old role names are refused');
    const u2 = (await A('GET', '/api/users')).j.users, g = n => u2.find(u => u.username === 'n_' + n);
    ok(g('accounting').acctFlag && !g('accounting').teamsFlag && !g('accounting').payrollFlag && g('accounting').teams, 'Accounting: Accounting plus Teams');
    ok(g('hr').payrollFlag && g('hr').hrFlag && !g('hr').acctFlag, 'HR: HR manager, no Accounting');
    ok(g('sales').teamsFlag && !g('sales').acctFlag && !g('sales').payrollFlag, 'Sales: Teams only');
    ok(!g('management').acctFlag && g('viewonly').acctFlag, 'Management: no Accounting or HR tile by default; View-only: read-only Accounting');
    const L = async (n) => login('n_' + n, 'Password-long-1');
    const [Ac, Hr, Mg, Sl, Vo] = [await L('accounting'), await L('hr'), await L('management'), await L('sales'), await L('viewonly')];
    const st = async c => (await c('GET', '/api/state')).j.state;
    const s0 = await st(A), cash = s0.accounts[0].id, rev = s0.accounts.find(a => a.type === 'revenue').id;
    const quote = { kind: 'quote', party: 'Walk-in', date: '2026-12-01', vatMode: 'exclusive', items: [{ desc: 'x', qty: 1, price: 1000, vat: 'vat', account: rev }] };
    ok((await Ac('POST', '/api/op', { op: 'saveOrder', args: quote })).s === 200, 'Accounting can post');
    ok((await st(Mg)).accounts.length > 0 && !g('management').acct, 'Management reads the books for its overview without the Accounting tile');
    ok((await Mg('POST', '/api/op', { op: 'saveOrder', args: quote })).s === 403 && (await Vo('POST', '/api/op', { op: 'saveOrder', args: quote })).s === 403, 'Management and View-only cannot post');
    ok((await Sl('POST', '/api/op', { op: 'saveOrder', args: quote })).s === 200, 'Sales can make a quotation (Teams)');
    ok((await Sl('POST', '/api/op', { op: 'createDoc', args: { kind: 'invoice', party: 'X', date: '2026-12-01', items: [] } })).s === 403, 'Sales cannot post invoices');
    const ss = await st(Sl); ok(ss.docs.length === 0 && ss.entries.length === 0, 'Sales gets no ledger or invoices');
    ok((await Hr('GET', '/api/payroll')).s === 200 && (await Ac('GET', '/api/payroll')).s === 403, 'HR sees payroll, Accounting does not');
    ok((await Hr('POST', '/api/op', { op: 'saveOrder', args: quote })).s === 403, 'HR has no Accounting or Teams');
    ok((await Mg('GET', '/api/activity/meta')).s === 200 && (await Ac('GET', '/api/activity/meta')).s === 403 && (await Vo('GET', '/api/activity/meta')).s === 403 && (await Sl('GET', '/api/activity/meta')).s === 403, 'only Management (and Admin) get the Management tile data');
    ok((await Ac('GET', '/api/users')).s === 403 && (await Mg('GET', '/api/users')).s === 403, 'only Admin manages logins');

    // 3c. Spending approvals
    { const bill = (amt) => ({ kind: 'bill', party: 'Supplier A', date: '2026-12-01', due: '2026-12-31', vatMode: 'exclusive', items: [{ desc: 'Panels', qty: 1, price: amt, vat: 'vat', account: s0.accounts.find(a => a.type === 'expense').id }] });
      ok((await Ac('POST', '/api/holds/settings', { limit: 1000000 })).s === 403, 'only Admin sets the approval rule');
      ok((await A('POST', '/api/holds/settings', { limit: 5000000, approvers: [] })).s === 200, 'approval rule saved (50,000)');
      const small = await Ac('POST', '/api/op', { op: 'createDoc', args: bill(100000) }); ok(small.s === 200 && !small.j.held, 'a small bill posts straight away');
      const nb = (await st(A)).docs.length;
      const big = await Ac('POST', '/api/op', { op: 'createDoc', args: bill(6000000) }); ok(big.s === 200 && big.j.held === true && /approval/.test(big.j.detail), 'a big bill is held');
      ok((await st(A)).docs.length === nb, 'the held bill is not in the books yet');
      const l1raw = await Ac('GET', '/api/holds'); if (l1raw.s !== 200) console.log('holds', l1raw.s, JSON.stringify(l1raw.j)); const l1 = l1raw.j; ok(l1.rows.length === 1 && l1.rows[0].status === 'pending' && !l1.approver, 'requester sees their own request');
      const hid = l1.rows[0].id; ok((await Ac('POST', '/api/holds/' + hid, { decision: 'approve' })).s === 403, 'requester cannot approve');
      ok((await Mg('POST', '/api/holds/' + hid, { decision: 'approve' })).s === 403, 'Management cannot approve');
      const ap = await A('POST', '/api/holds/' + hid, { decision: 'approve', note: 'ok' }); ok(ap.s === 200 && (await st(A)).docs.length === nb + 1, 'approving posts the bill');
      ok((await A('POST', '/api/holds/' + hid, { decision: 'approve' })).s === 400, 'cannot decide twice');
      const big2 = await Ac('POST', '/api/op', { op: 'createDoc', args: bill(7000000) }); const rj = await A('POST', '/api/holds/' + (await A('GET', '/api/holds')).j.rows.find(r => r.status === 'pending').id, { decision: 'reject', note: 'too high' }); ok(rj.s === 200 && (await st(A)).docs.length === nb + 1, 'rejecting posts nothing');
      const po = await Ac('POST', '/api/op', { op: 'saveOrder', args: { kind: 'po', party: 'Supplier A', date: '2026-12-01', vatMode: 'exclusive', items: [{ desc: 'x', qty: 1, price: 9000000, vat: 'vat', account: s0.accounts[0].id }] } }); ok(po.j.held === true, 'a big purchase order is held');
      ok((await A('POST', '/api/op', { op: 'createDoc', args: bill(6000000) })).j.held === undefined, 'administrators are never held');
      const acId = (await A('GET', '/api/users')).j.users.find(u => u.username === 'n_accounting').id; ok((await A('POST', '/api/holds/settings', { limit: 5000000, approvers: [acId] })).s === 200, 'an Accounting person can be made an approver');
      ok((await Ac('GET', '/api/holds')).j.approver === true, 'approver sees the whole list');
      await A('POST', '/api/holds/settings', { limit: 0, approvers: [] }); ok((await Ac('POST', '/api/op', { op: 'createDoc', args: bill(9000000) })).j.held === undefined, 'approvals can be turned off'); }
    // 3b. Admin tile endpoints
    { const sec = await A('GET', '/api/admin/security'); ok(sec.s === 200 && sec.j.sessions.length >= 1 && sec.j.sessions.some(x => x.current) && sec.j.logins.length >= 1 && sec.j.stats.users >= 6, 'admin security overview lists sessions and sign-ins');
      ok((await Ac('GET', '/api/admin/security')).s === 403 && (await Mg('GET', '/api/admin/audit')).s === 403 && (await Hr('POST', '/api/admin/idle', { minutes: 30 })).s === 403, 'only Admin can use the admin endpoints');
      ok((await A('POST', '/api/admin/idle', { minutes: 3 })).s === 400 && (await A('POST', '/api/admin/idle', { minutes: 2000 })).s === 400, 'idle minutes are checked');
      const id = await A('POST', '/api/admin/idle', { minutes: 30 }); ok(id.s === 200 && id.j.idleMin === 30, 'idle sign-out saved');
      ok((await A('GET', '/api/session')).j.idleMin === 30, 'idle setting is sent to browsers'); await A('POST', '/api/admin/idle', { minutes: 0 });
      const before = (await A('GET', '/api/admin/security')).j.sessions, hrSess = before.find(x => x.username === 'n_hr');
      ok(!!hrSess, 'HR session is listed'); const out = await A('POST', '/api/admin/signout', { id: hrSess.id }); ok(out.s === 200 && out.j.signedOut === 1, 'one device signed out'); ok((await Hr('GET', '/api/payroll')).s === 401, 'that person must sign in again');
      const lg = await A('GET', '/api/admin/audit?action=signOutSessions'); ok(lg.s === 200 && lg.j.rows.length === 1 && lg.j.actions.includes('login'), 'activity log filters by action');
      const all = await A('POST', '/api/admin/signout', { all: true }); ok(all.s === 200 && (await A('GET', '/api/admin/security')).s === 200, 'sign out everyone else keeps the admin signed in'); }

    // 3. Changing a role resets the tiles to that role's bundle
    const uid = n => (u2.find(u => u.username === n) || {}).id;
    let r = await A('POST', '/api/users/' + uid('n_accounting'), { role: 'sales' });
    let me = r.j.users.find(u => u.username === 'n_accounting'); ok(r.s === 200 && me.role === 'sales' && !me.acctFlag && me.teamsFlag, 'Accounting to Sales: tiles follow the new role');
    r = await A('POST', '/api/users/' + uid('n_accounting'), { role: 'hr' }); me = r.j.users.find(u => u.username === 'n_accounting'); ok(me.payrollFlag && !me.teamsFlag, 'then to HR');
    r = await A('POST', '/api/users/' + uid('n_accounting'), { role: 'viewonly', mods: { acct: ['sales'] } }); me = r.j.users.find(u => u.username === 'n_accounting'); ok(me.role === 'viewonly' && me.acctFlag && JSON.stringify(me.mods.acct) === '["sales"]', 'View-only with chosen modules');
    r = await A('POST', '/api/users/' + uid('n_accounting'), { role: 'management' }); me = r.j.users.find(u => u.username === 'n_accounting'); ok(!me.mods.acct, 'changing role clears old module limits');
    console.log('role tests:', n, 'passed');
  } catch (e) { console.error(e.message); process.exitCode = 1; } finally { await stop(); }
})();
