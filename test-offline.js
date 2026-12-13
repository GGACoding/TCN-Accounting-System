// Offline copy test: check out, work on a separate desktop copy, return, check in. Also: petty cash claims survive a restart.
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
let n = 0; const ok = (c, m) => { n++; if (!c) { console.error('FAIL: ' + m); process.exitCode = 1; throw new Error(m); } };
const dirA = fs.mkdtempSync(path.join(os.tmpdir(), 'off-on-')), dirB = fs.mkdtempSync(path.join(os.tmpdir(), 'off-copy-'));
const PA = 3961, PB = 3962; const procs = {};
const start = async (name, port, dir, env) => {
  procs[name] = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: port, HOST: '127.0.0.1', DATA_DIR: dir, ...env }, stdio: ['ignore', 'ignore', process.env.DBG ? 'inherit' : 'ignore'] });
  for (let i = 0; i < 60; i++) { try { await fetch('http://127.0.0.1:' + port + '/api/session'); return; } catch (e) { await new Promise(r => setTimeout(r, 150)); } }
  throw new Error('server did not start');
};
const stop = name => new Promise(r => { const p = procs[name]; if (!p || p.exitCode !== null) return r(); p.on('exit', r); p.kill('SIGTERM'); });
const client = port => { let ck = ''; return async (m, u, b, raw) => {
  const r = await fetch('http://127.0.0.1:' + port + u, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'tcn', Cookie: ck }, body: raw !== undefined ? raw : (b ? JSON.stringify(b) : undefined) });
  const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0];
  const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch (e) { /* not json */ } return { s: r.status, j, t, cookie: ck };
}; };
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200)]).toString('base64');
const claim = { date: '2026-12-01', vendor: 'Office shop', desc: 'pens', cat: 'supplies', amount: 50, type: 'image/jpeg', name: 'r.jpg', data: jpg };

(async () => {
  try {
    await start('on', PA, dirA, { SAMPLE_MODE: '1' });
    const A = client(PA), E = client(PA);
    ok((await A('POST', '/api/login', { username: 'admin', password: 'Sample-Admin-1' })).s === 200, 'admin signs in online');
    ok((await E('POST', '/api/login', { username: 'employee', password: 'Sample-Emp-1' })).s === 200, 'employee signs in online');
    ok((await E('POST', '/api/op', { op: 'hr.pettySubmit', args: claim })).s === 200, 'employee sends a petty cash claim');
    await stop('on'); await start('on', PA, dirA, { SAMPLE_MODE: '1' });
    const E1 = client(PA); await E1('POST', '/api/login', { username: 'employee', password: 'Sample-Emp-1' });
    ok((await E1('GET', '/api/hr/me')).j.petty.length === 1, 'petty cash claim survives a restart');
    const A1 = client(PA), E2 = client(PA); await A1('POST', '/api/login', { username: 'admin', password: 'Sample-Admin-1' }); await E2('POST', '/api/login', { username: 'employee', password: 'Sample-Emp-1' });

    /* check out */
    ok((await E2('POST', '/api/offline/checkout', {})).s === 403, 'only an admin can take the books offline');
    ok((await A1('GET', '/api/offline/info')).j.mode === 'online', 'online info');
    const before = (await A1('GET', '/api/state')).j.state;
    const co = await A1('POST', '/api/offline/checkout', {}); ok(co.s === 200 && /^OS-\d{8}-[0-9A-F]{4}$/.test(co.j.id), 'check out');
    ok((await A1('POST', '/api/offline/checkout', {})).s === 409, 'cannot check out twice');
    ok((await E2('POST', '/api/op', { op: 'hr.pettySubmit', args: claim })).s === 423, 'phones cannot write while the books are offline');
    ok((await A1('POST', '/api/op', { op: 'addAccount', args: { code: '9100', name: 'Online while out', type: 'expense' } })).s === 423, 'admin cannot write online while offline');
    ok((await A1('GET', '/api/state')).j.offline.out.id === co.j.id, 'state tells screens about the session');
    ok((await client(PA)('GET', '/api/session')).j.offline.out, 'login screen can warn');
    ok((await E2('POST', '/api/chat/read', { channel: 'all', seq: 0 })).s !== 423, 'reading marks are still allowed');
    const pk = await A1('GET', '/api/offline/package'); const checkout = pk.t; ok(pk.s === 200 && JSON.parse(checkout).session.kind === 'checkout', 'download the file');
    ok((await E2('GET', '/api/offline/package')).s === 403, 'employee cannot download it');

    /* desktop copy */
    await start('copy', PB, dirB, { OFFLINE_MODE: '1' });
    const C = client(PB);
    const ss = (await C('GET', '/api/session')).j; ok(ss.setupNeeded && ss.offline.mode === 'copy' && !ss.offline.loaded, 'copy asks for the file');
    ok((await C('POST', '/api/setup', { business: 'x', name: 'x', username: 'xxx', password: 'Long-enough-1' })).s === 423, 'copy has no normal setup');
    ok((await C('POST', '/api/offline/load', undefined, '{"format":"nope"}')).s === 400, 'wrong file refused');
    const damaged = JSON.parse(checkout); const e0 = damaged.tables.entries[0]; if (e0) { const d = JSON.parse(e0.data); d.lines[0].debit += 100; e0.data = JSON.stringify(d); }
    ok((await C('POST', '/api/offline/load', undefined, JSON.stringify(damaged))).s === 400, 'unbalanced file refused');
    ok((await C('GET', '/api/session')).j.offline.loaded === false, 'nothing was loaded');
    const ld = await C('POST', '/api/offline/load', undefined, checkout); ok(ld.s === 200 && ld.j.id === co.j.id, 'file loaded');
    ok((await C('POST', '/api/offline/load', undefined, checkout)).s === 409, 'cannot load twice');
    const CA = client(PB), CE = client(PB);
    ok((await CA('POST', '/api/login', { username: 'admin', password: 'Sample-Admin-1' })).s === 200, 'same admin login works offline');
    ok((await CE('POST', '/api/login', { username: 'employee', password: 'Sample-Emp-1' })).s === 200, 'same employee login works offline');
    ok((await CA('GET', '/api/state')).j.state.entries.length === before.entries.length, 'copy holds the same books');
    ok((await CE('GET', '/api/hr/me')).j.petty.length === 1, 'petty claim came across');
    ok((await CA('GET', '/api/activity?limit=200')).j.rows.length === (await A1('GET', '/api/activity?limit=200')).j.rows.length, 'activity log came across');
    ok((await CA('POST', '/api/op', { op: 'addAccount', args: { code: '9200', name: 'Made offline', type: 'expense' } })).s === 200, 'work offline: new account');
    ok((await CE('POST', '/api/op', { op: 'hr.pettySubmit', args: claim })).s === 200, 'work offline: new petty claim');
    ok((await CA('POST', '/api/users', { name: 'Offline Person', username: 'offperson', role: 'accounting', password: 'Another-long-1', acct: true })).s === 200, 'work offline: new login');
    ok((await CE('GET', '/api/offline/info')).s === 403, 'employee cannot see the offline screen');
    ok((await CA('POST', '/api/offline/checkout', {})).s === 400, 'copy cannot check out');
    ok((await CA('GET', '/api/offline/return')).s === 404, 'no return file yet');
    ok((await CA('POST', '/api/offline/export', {})).s === 200, 'return file made');
    ok((await CA('POST', '/api/op', { op: 'addAccount', args: { code: '9201', name: 'After return', type: 'expense' } })).s === 423, 'copy is read-only after return');
    ok((await CA('GET', '/api/state')).s === 200, 'copy can still be read');
    const rt = await CA('GET', '/api/offline/return'); ok(rt.s === 200 && JSON.parse(rt.t).session.kind === 'return', 'download return file');
    ok((await CA('POST', '/api/offline/reopen', {})).s === 200 && (await CA('POST', '/api/op', { op: 'addAccount', args: { code: '9201', name: 'After reopen', type: 'expense' } })).s === 200, 'reopen allows more work');
    ok((await CA('POST', '/api/offline/export', {})).s === 200, 'returned again');
    const rt2 = await CA('GET', '/api/offline/return'); ok(JSON.parse(rt2.t).tables.entries.length >= 0 && JSON.parse(rt2.t).tables.users.some(u => u.username === 'offperson'), 'second return file has everything');
    await stop('copy');

    /* check in */
    ok((await A1('POST', '/api/offline/checkin', undefined, checkout)).s === 400, 'the original file is not a return file');
    const other = JSON.parse(rt2.t); other.session.id = 'OS-20200101-ABCD';
    ok((await A1('POST', '/api/offline/checkin', undefined, JSON.stringify(other))).s === 400, 'file from another session refused');
    ok((await A1('POST', '/api/offline/checkin', undefined, '{"nope":1}')).s === 400, 'not a package refused');
    const bad = JSON.parse(rt2.t); bad.tables.users.forEach(u => { u.role = 'accounting'; });
    ok((await A1('POST', '/api/offline/checkin', undefined, JSON.stringify(bad))).s === 400, 'file without an admin refused');
    ok((await E2('POST', '/api/offline/checkin', undefined, rt2.t)).s === 403, 'employee cannot check in');
    const ci = await A1('POST', '/api/offline/checkin', undefined, rt2.t); ok(ci.s === 200 && ci.j.token && ci.j.summary.some(r => r.label === 'Logins' && r.offline === r.online + 1), 'check-in shows what changes');
    ok((await A1('GET', '/api/state')).j.state.accounts.every(a => a.code !== '9200'), 'nothing changed yet');
    ok((await A1('POST', '/api/offline/checkin/confirm', { token: 'nope' })).s === 400, 'wrong token refused');
    ok((await A1('POST', '/api/offline/checkin/confirm', { token: ci.j.token })).s === 200, 'check in confirmed');
    const after = (await A1('GET', '/api/state')); ok(after.s === 200 && after.j.state.accounts.some(a => a.code === '9200') && after.j.state.accounts.some(a => a.code === '9201'), 'offline work is now online, and the admin stays signed in');
    ok(after.j.offline.out === null, 'books unlocked');
    ok((await E2('GET', '/api/hr/me')).s === 401, 'other people sign in again after a check-in'); await E2('POST', '/api/login', { username: 'employee', password: 'Sample-Emp-1' });
    ok((await E2('GET', '/api/hr/me')).j.petty.length === 2, 'both petty claims are there');
    const OP = client(PA); ok((await OP('POST', '/api/login', { username: 'offperson', password: 'Another-long-1' })).s === 200, 'login made offline works online');
    ok((await A1('POST', '/api/op', { op: 'addAccount', args: { code: '9300', name: 'Online again', type: 'expense' } })).s === 200, 'online accepts changes again');
    ok((await A1('POST', '/api/offline/checkin/confirm', { token: ci.j.token })).s === 409, 'cannot confirm twice');
    ok(fs.readdirSync(path.join(dirA, 'offline')).some(f => /^before-checkin-.*\.db$/.test(f)), 'a safety copy was kept before check-in');
    const audit = (await A1('GET', '/api/audit')).j.rows; ok(audit.some(r => r.action === 'offlineCheckout') && audit.some(r => r.action === 'offlineCheckin'), 'audit log records both steps');

    /* restart keeps everything, then cancel */
    await stop('on'); await start('on', PA, dirA, { SAMPLE_MODE: '1' });
    const A2 = client(PA); await A2('POST', '/api/login', { username: 'admin', password: 'Sample-Admin-1' });
    ok((await A2('GET', '/api/state')).j.state.accounts.some(a => a.code === '9200'), 'checked-in data survives a restart');
    ok((await A2('POST', '/api/offline/checkout', {})).s === 200, 'check out again');
    ok((await A2('POST', '/api/offline/cancel', {})).s === 400, 'cancel needs confirmation');
    ok((await A2('POST', '/api/offline/cancel', { confirm: true })).s === 200, 'cancel');
    ok((await A2('POST', '/api/op', { op: 'addAccount', args: { code: '9400', name: 'After cancel', type: 'expense' } })).s === 200, 'books are writable after cancel');
    ok((await A2('POST', '/api/offline/checkin', undefined, rt2.t)).s === 409, 'nothing to check in after cancel');
    console.log('offline tests: ' + n + ' passed');
  } catch (e) { console.error(e.message + ' (after check ' + n + ')'); process.exitCode = 1; }
  await stop('on'); await stop('copy');
  fs.rmSync(dirA, { recursive: true, force: true }); fs.rmSync(dirB, { recursive: true, force: true });
})();
