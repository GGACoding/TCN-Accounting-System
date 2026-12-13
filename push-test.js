/* Web Push and "My to do": encryption round trip, a mock push service that decrypts what the server sends, task assignment alerts, and the assignee-only status change. */
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('node:assert'); const http = require('node:http'); const crypto = require('node:crypto');
const wp = require('./push.js'); const PORT = 3497, B = 'http://localhost:' + PORT, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-push-'));
const wait = ms => new Promise(r => setTimeout(r, ms)); let n = 0; const ok = (c, m) => { assert(c, m); n++; };
function client() { let ck = ''; return async (m, u, body) => { const r = await fetch(B + u, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'tcn', cookie: ck }, body: body === undefined ? undefined : JSON.stringify(body) }); const c = r.headers.get('set-cookie'); if (c) ck = c.split(';')[0]; let j = null; try { j = await r.json(); } catch (e) { /* none */ } return { s: r.status, j }; }; }
// a person's browser: a key pair and an auth secret
function browser() { const e = crypto.createECDH('prime256v1'); e.generateKeys(); const auth = crypto.randomBytes(16); return { e, auth, pub: e.getPublicKey(), sub: (endpoint) => ({ endpoint, keys: { p256dh: e.getPublicKey().toString('base64url'), auth: auth.toString('base64url') } }) }; }
(async () => {
  // 1. the encryption and signing on their own
  { const br = browser(), msg = JSON.stringify({ title: 'Ann', body: 'Hello ₱1,200 — ok' }), enc = wp.encrypt({ p256dh: br.pub.toString('base64url'), auth: br.auth.toString('base64url') }, msg);
    ok(wp.decrypt(enc, br.e.getPrivateKey(), br.pub, br.auth) === msg, 'a message encrypts and the browser can read it');
    ok(enc.length < 4096, 'message fits one record');
    const v = wp.makeVapid(), h = wp.vapidHeader('https://fcm.googleapis.com/fcm/send/abc', v, 'https://tcn.example'), m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h); ok(m && m[4] === v.pub, 'vapid header carries the public key');
    const pubKey = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: Buffer.from(v.pub, 'base64url').subarray(1, 33).toString('base64url'), y: Buffer.from(v.pub, 'base64url').subarray(33).toString('base64url') }, format: 'jwk' });
    ok(crypto.verify('sha256', Buffer.from(m[1] + '.' + m[2]), { key: pubKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(m[3], 'base64url')), 'vapid signature checks out');
    ok(JSON.parse(Buffer.from(m[2], 'base64url')).aud === 'https://fcm.googleapis.com', 'audience is the push service');
    ok(wp.endpointOk('https://fcm.googleapis.com/fcm/send/x') && wp.endpointOk('https://updates.push.services.mozilla.com/wpush/v2/x') && wp.endpointOk('https://web.push.apple.com/x'), 'real push services are accepted');
    ok(!wp.endpointOk('https://evil.example/x') && !wp.endpointOk('http://fcm.googleapis.com/x') && !wp.endpointOk('https://127.0.0.1/x') && !wp.endpointOk('http://127.0.0.1:5000/x') && !wp.endpointOk('https://fcm.googleapis.com.evil.com/x'), 'other addresses are refused'); }
  // 2. a mock push service that decrypts what the server sends
  const got = []; let reply = 201, browserKeys = {};
  const mock = http.createServer((req, res) => { const ch = []; req.on('data', c => ch.push(c)); req.on('end', () => { const who = req.url.slice(1), bk = browserKeys[who]; let msg = null; try { msg = JSON.parse(wp.decrypt(Buffer.concat(ch), bk.e.getPrivateKey(), bk.pub, bk.auth)); } catch (e) { /* kept null */ } got.push({ who, msg, auth: req.headers.authorization, enc: req.headers['content-encoding'], ttl: req.headers.ttl }); res.writeHead(reply); res.end(); }); });
  await new Promise(r => mock.listen(0, '127.0.0.1', r)); const MOCK = 'http://127.0.0.1:' + mock.address().port + '/';
  const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, TCN_PUSH_TEST: '1' }, stdio: ['ignore', 'ignore', process.env.DBG ? 'inherit' : 'ignore'] }); await wait(1300);
  try {
    const A = client(), Bo = client(), C = client();
    ok((await A('POST', '/api/setup', { business: 'TCN Test', name: 'Ann', username: 'ann', password: 'password-1', example: true })).s === 200, 'setup');
    ok((await A('POST', '/api/users', { name: 'Bob', username: 'bob', role: 'accounting', password: 'password-1', payroll: false })).s === 200, 'add bob');
    ok((await A('POST', '/api/users', { name: 'Cat Lopez', username: 'cat', role: 'viewonly', password: 'password-1', acct: false, hr: true, payroll: false })).s === 200, 'add an employee-only login');
    await Bo('POST', '/api/login', { username: 'bob', password: 'password-1' }); await C('POST', '/api/login', { username: 'cat', password: 'password-1' });
    ok((await client()('GET', '/api/push/key')).s === 401, 'alerts need a login');
    const key = (await Bo('GET', '/api/push/key')).j.key; ok(Buffer.from(key, 'base64url').length === 65, 'server shares its public key'); ok((await Bo('GET', '/api/push/key')).j.key === key, 'the key stays the same');
    const bb = browser(); browserKeys.bob = bb;
    ok((await Bo('POST', '/api/push/subscribe', { subscription: { endpoint: 'https://evil.example/x', keys: { p256dh: 'a', auth: 'b' } } })).s === 400, 'an unknown address is refused');
    ok((await Bo('POST', '/api/push/subscribe', { subscription: { endpoint: MOCK + 'bob', keys: { p256dh: 'x', auth: 'y'.repeat(70) } } })).s === 400, 'bad keys are refused');
    ok((await Bo('POST', '/api/push/subscribe', { subscription: bb.sub(MOCK + 'bob') })).s === 200, 'bob turns alerts on');
    // a message from Ann reaches Bob's browser, readable
    const annId = (await A('GET', '/api/chat')).j.me, bobId = (await Bo('GET', '/api/chat')).j.me, dm = 'd' + Math.min(annId, bobId) + '-' + Math.max(annId, bobId);
    ok((await A('POST', '/api/chat/send', { channel: dm, text: 'Quotation QT-0001 is ready' })).s === 200, 'ann sends bob a message'); await wait(500);
    ok(got.length === 1 && got[0].who === 'bob' && got[0].msg && got[0].msg.type === 'chat' && got[0].msg.title === 'Ann' && /QT-0001/.test(got[0].msg.body) && got[0].msg.channel === dm, 'bob\'s browser receives the readable message: ' + JSON.stringify(got[0] && got[0].msg));
    ok(/^vapid t=.+, k=/.test(got[0].auth) && got[0].enc === 'aes128gcm' && got[0].ttl, 'it is signed and encrypted for the push service');
    ok((await Bo('POST', '/api/chat/send', { channel: dm, text: 'Thanks' })).s === 200 && (await wait(400), got.length === 1), 'senders are not alerted about their own messages');
    // everyone group reaches bob but not ann
    ok((await A('POST', '/api/chat/send', { channel: 'all', text: 'Office closes early on Friday' })).s === 200, 'ann posts to everyone'); await wait(500);
    ok(got.length === 2 && got[1].msg.title === 'Everyone' && /^Ann: Office closes/.test(got[1].msg.body), 'group alerts name the sender');
    // a task assigned to bob
    const pj = (await A('GET', '/api/state')).j.state.projects[0];
    ok((await A('POST', '/api/op', { op: 'saveTask', args: { projectId: pj.id, title: 'Measure the lobby', assignee: 'bob', due: '2026-12-20' } })).s === 200, 'ann assigns bob a task'); await wait(500);
    ok(got.length === 3 && got[2].msg.type === 'task' && /Measure the lobby/.test(got[2].msg.body) && /2026-12-20/.test(got[2].msg.body), 'bob is alerted about the task');
    ok((await A('POST', '/api/op', { op: 'saveTask', args: { projectId: pj.id, title: 'My own job', assignee: 'ann' } })).s === 200 && (await wait(400), got.length === 3), 'no alert for assigning a task to yourself');
    // to do list
    const tid = (await Bo('GET', '/api/state')).j.state.tasks.find(t => t.title === 'Measure the lobby').id;
    ok((await Bo('POST', '/api/op', { op: 'myTaskStatus', args: { id: tid, status: 'doing' } })).s === 200, 'bob starts his task');
    const ann2 = await A('POST', '/api/op', { op: 'myTaskStatus', args: { id: tid, status: 'done' } }); ok(ann2.s === 400 && /not assigned to you/.test(ann2.j.error), 'nobody else can change it with this action');
    ok((await Bo('POST', '/api/op', { op: 'myTaskStatus', args: { id: tid, status: 'nonsense' } })).s === 400, 'status must be a real one');
    ok((await Bo('POST', '/api/op', { op: 'myTaskStatus', args: { id: 'zz', status: 'done' } })).s === 400, 'unknown task refused');
    ok((await Bo('POST', '/api/op', { op: 'myTaskStatus', args: { id: tid, status: 'done' } })).s === 200 && (await A('GET', '/api/state')).j.state.tasks.find(t => t.id === tid).status === 'done', 'bob marks it done');
    ok((await Bo('POST', '/api/op', { op: 'voidDoc', args: { docId: 'd1' } })).s === 403, 'this did not open any other action to bob');
    // employee-only login: sees the task in the to do list and can finish it
    ok((await A('POST', '/api/op', { op: 'saveTask', args: { projectId: pj.id, title: 'Return the keys', assignee: 'cat', due: '2026-12-01' } })).s === 200, 'ann assigns the employee-only login a task');
    const emp = await A('POST', '/api/op', { op: 'payroll.saveEmployee', args: { name: 'Cat Lopez', rateType: 'monthly', monthly: 2000000 } }); const eid = emp.j.payroll.employees.find(e => e.name === 'Cat Lopez').id;
    const uid = (await A('GET', '/api/users')).j.users.find(u => u.username === 'cat').id; ok((await A('POST', '/api/users/' + uid, { empId: eid })).s === 200, 'link her to an employee record');
    const me = (await C('GET', '/api/hr/me')).j; ok(me.todo.length === 1 && me.todo[0].title === 'Return the keys' && me.todo[0].project, 'her to do list has the task with its project');
    ok(!JSON.stringify((await C('GET', '/api/state')).j).includes('Measure the lobby'), 'she still cannot see the project tracker');
    const ct = (await A('GET', '/api/state')).j.state.tasks.find(t => t.title === 'Return the keys').id;
    ok((await C('POST', '/api/op', { op: 'myTaskStatus', args: { id: ct, status: 'done' } })).s === 200 && (await C('GET', '/api/hr/me')).j.todo.length === 0, 'she marks it done and it leaves her list');
    ok((await C('POST', '/api/op', { op: 'myTaskStatus', args: { id: tid, status: 'todo' } })).s === 400, 'she cannot touch a task assigned to someone else');
    ok((await C('POST', '/api/op', { op: 'saveTask', args: { projectId: pj.id, title: 'x' } })).s === 403, 'she cannot create tasks');
    // turning alerts off and dead subscriptions
    ok((await Bo('POST', '/api/push/unsubscribe', { endpoint: MOCK + 'bob' })).s === 200, 'bob turns alerts off'); const before = got.length;
    ok((await A('POST', '/api/chat/send', { channel: dm, text: 'Are you there?' })).s === 200 && (await wait(400), got.length === before), 'nothing is sent after alerts are off');
    ok((await Bo('POST', '/api/push/subscribe', { subscription: bb.sub(MOCK + 'bob') })).s === 200, 'bob turns alerts on again'); reply = 410;
    ok((await A('POST', '/api/chat/send', { channel: dm, text: 'ping' })).s === 200, 'ann sends again'); await wait(600); const b2 = got.length; reply = 201;
    ok((await A('POST', '/api/chat/send', { channel: dm, text: 'ping 2' })).s === 200 && (await wait(500), got.length === b2), 'a subscription the service says is gone is removed');
  } finally { srv.kill('SIGTERM'); mock.close(); }
  console.log('push: all ' + n + ' checks passed'); process.exit(0);
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
