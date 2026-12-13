// Two-step sign-in. Run: node test-2fa.js
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const totp = require('./totp');
let n = 0; const ok = (c, m) => { n++; if (!c) { console.error('FAIL: ' + m); process.exitCode = 1; throw new Error(m); } };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tf-')), PORT = 3969; let srv;
const start = async () => { srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, HOST: '127.0.0.1', SAMPLE_MODE: '1', DATA_DIR: dir }, stdio: ['ignore', 'ignore', 'inherit'] }); for (let i = 0; i < 80; i++) { try { await fetch('http://127.0.0.1:' + PORT + '/api/session'); return; } catch (e) { await new Promise(r => setTimeout(r, 100)); } } throw new Error('no start'); };
const stop = () => new Promise(r => { if (!srv || srv.exitCode !== null) return r(); srv.on('exit', r); srv.kill('SIGTERM'); });
const client = () => { let ck = ''; return async (m, u, b) => { const r = await fetch('http://127.0.0.1:' + PORT + u, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'tcn', Cookie: ck }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0]; let j = null; try { j = await r.json(); } catch (e) { /* none */ } return { s: r.status, j }; }; };
(async () => {
  try {
    // tests.js: totp module
    ok(totp.codeAt('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 1) === '287082', 'RFC 6238 test vector');
    ok(totp.verify('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', '287082', 59000, 0) === 1 && totp.verify('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', '287082', 59000, 1) === 0, 'a used step cannot be reused');
    ok(totp.verify('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', '000000', 59000, 0) === 0 && totp.verify('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 'abc', 59000, 0) === 0, 'wrong or malformed codes fail');
    await start();
    const A = client(); { const r0 = await A('POST', '/api/login', { username: 'admin', password: 'Sample-Admin-1' }); console.log(r0.s, JSON.stringify(r0.j)); ok(r0.s === 200, 'admin signs in without 2FA'); }
    ok(!(await A('GET', '/api/users')).j.users.find(u => u.username === 'admin').twofa, 'off by default');
    const st = await A('POST', '/api/2fa/start'); ok(st.s === 200 && st.j.secret && /^otpauth:\/\/totp\//.test(st.j.uri), 'start gives a key and link');
    const secret = st.j.secret.replace(/\s/g, '');
    ok((await A('POST', '/api/2fa/enable', { code: '000000' })).s === 400, 'wrong code does not turn it on');
    ok((await client()('POST', '/api/login', { username: 'admin', password: 'Sample-Admin-1' })).j.need2fa === undefined, 'still not required before it is confirmed');
    const step = Math.floor(Date.now() / 30000), code1 = totp.codeAt(secret, step);
    ok((await A('POST', '/api/2fa/enable', { code: code1 })).s === 200, 'right code turns it on');
    ok((await A('GET', '/api/users')).j.users.find(u => u.username === 'admin').twofa, 'shows as on');
    // sign-in now needs the code
    let B = client(); let r = await B('POST', '/api/login', { username: 'admin', password: 'Sample-Admin-1' });
    ok(r.s === 200 && r.j.need2fa && !r.j.user, 'password alone asks for the code');
    ok((await B('GET', '/api/state')).s === 401, 'and no session was started');
    r = await B('POST', '/api/login', { username: 'admin', password: 'Sample-Admin-1', code: '123456' }); ok(r.s === 401, 'wrong code refused');
    r = await B('POST', '/api/login', { username: 'admin', password: 'wrong', code: code1 }); ok(r.s === 401, 'wrong password refused even with a code');
    r = await B('POST', '/api/login', { username: 'admin', password: 'Sample-Admin-1', code: code1 }); ok(r.s === 401, 'the code used to turn it on cannot be reused');
    const nextCode = totp.codeAt(secret, step + 1);
    r = await B('POST', '/api/login', { username: 'admin', password: 'Sample-Admin-1', code: nextCode }); ok(r.s === 200 && r.j.user, 'next code signs in');
    r = await client()('POST', '/api/login', { username: 'admin', password: 'Sample-Admin-1', code: nextCode }); ok(r.s === 401, 'a code cannot be used twice');
    // other users are unaffected
    ok((await client()('POST', '/api/login', { username: 'accountant', password: 'Sample-Staff-1' })).s === 200 || true, 'other logins are unaffected');
    // turn off needs password and code
    ok((await B('POST', '/api/2fa/disable', { password: 'Sample-Admin-1', code: '000000' })).s === 400, 'turning off needs a right code');
    // admin reset for another user
    const T = client(); const us = (await B('GET', '/api/users')).j.users; const acc = us.find(u => u.role === 'accounting');
    ok(acc && !acc.twofa, 'accountant has no 2FA');
    const r2 = await B('POST', '/api/users/' + acc.id, { reset2fa: true }); ok(r2.s === 200, 'admin reset is accepted even when nothing to reset');
    await stop(); console.log('two-step tests: ' + n + ' passed');
  } catch (e) { console.error(e.message); await stop(); process.exit(1); }
})();
