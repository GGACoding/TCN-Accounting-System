// Activity log and Management access. Run: node test-activity.js
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
let n = 0; const ok = (c, m) => { n++; if (!c) { console.error('FAIL: ' + m); process.exitCode = 1; throw new Error(m); } };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'act-')), PORT = 3963; let srv;
const start = async () => { srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, HOST: '127.0.0.1', SAMPLE_MODE: '1', DATA_DIR: dir }, stdio: ['ignore', 'ignore', process.env.DBG ? 'inherit' : 'ignore'] }); for (let i = 0; i < 60; i++) { try { await fetch('http://127.0.0.1:' + PORT + '/api/session'); return; } catch (e) { await new Promise(r => setTimeout(r, 150)); } } throw new Error('no start'); };
const stop = () => new Promise(r => { if (!srv || srv.exitCode !== null) return r(); srv.on('exit', r); srv.kill('SIGTERM'); });
const client = () => { let ck = ''; return async (m, u, b) => { const r = await fetch('http://127.0.0.1:' + PORT + u, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'tcn', Cookie: ck }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0]; let j = {}; try { j = await r.json(); } catch (e) { /* none */ } return { s: r.status, j }; }; };
const login = async (u, p) => { const c = client(); const r = await c('POST', '/api/login', { username: u, password: p }); ok(r.s === 200, u + ' signs in'); return c; };
(async () => {
  try {
    await start();
    const A = await login('admin', 'Sample-Admin-1'), Acc = await login('accountant', 'Sample-Staff-1'), V = await login('viewer', 'Sample-View-1'), E = await login('employee', 'Sample-Emp-1'), Sa = await login('sales', 'Sample-Sales-1'), H = await login('hr', 'Sample-HR-1');
    ok((await Acc('GET', '/api/activity')).s === 403 && (await E('GET', '/api/activity')).s === 403 && (await Sa('GET', '/api/activity')).s === 403 && (await H('GET', '/api/activity')).s === 403, 'staff, sales, hr and employee cannot read the log');
    ok((await Acc('GET', '/api/activity/meta')).s === 403, 'nor the client list');
    ok((await V('GET', '/api/activity')).s === 200, 'owner/auditor can read it');
    ok((await A('POST', '/api/op', { op: 'loadExample', args: {} })).s === 200, 'load the example books (this wipes and seeds the log)');
    const seeded = (await A('GET', '/api/activity?limit=200')).j; ok(seeded.rows.length > 10 && seeded.rows.every(r => r.seed === 1), 'existing records seeded as earlier records (' + seeded.rows.length + ')');
    const meta = (await A('GET', '/api/activity/meta')).j; const np = meta.clients.find(c => c.party === 'Northpoint Co-working'); ok(np && np.party_id, 'clients listed');
    const before = (await A('GET', '/api/activity?party_id=' + np.party_id + '&limit=200')).j.rows.length; ok(before > 0, 'client has earlier activity');

    const st = (await Acc('GET', '/api/state')).j.state, pj = st.projects.find(p => p.customer === 'Northpoint Co-working');
    const t1 = await Acc('POST', '/api/op', { op: 'saveTask', args: { projectId: pj.id, title: 'Hang panels', assignee: 'sales', start: '2026-12-01', due: '2026-12-09' } }); ok(t1.s === 200, 'task created');
    const tk = t1.j.state.tasks.find(k => k.title === 'Hang panels');
    const L = async q => (await A('GET', '/api/activity?' + q)).j.rows;
    let r0 = (await L('party_id=' + np.party_id + '&limit=5'))[0]; ok(/Task "Hang panels" created, assigned to Sales/.test(r0.text) && r0.user_name === 'Accountant' && r0.seed === 0 && r0.project === pj.name, 'task creation logged with who: ' + r0.text);
    await Acc('POST', '/api/op', { op: 'saveTask', args: { id: tk.id, projectId: pj.id, title: 'Hang panels', assignee: 'hr', start: '2026-12-01', due: '2026-12-09' } });
    r0 = (await L('party_id=' + np.party_id + '&limit=5'))[0]; ok(/reassigned from Sales to HR Manager/.test(r0.text), 'reassignment logged: ' + r0.text);
    await Acc('POST', '/api/op', { op: 'setTaskStatus', args: { id: tk.id, status: 'done' } });
    r0 = (await L('party_id=' + np.party_id + '&limit=5'))[0]; ok(/marked done/.test(r0.text), 'status logged: ' + r0.text);

    const inv = st.docs.find(d => d.kind === 'invoice' && !d.void && d.partyId === np.party_id && d.total - (d.paid || 0) > 200000) || st.docs.find(d => d.kind === 'invoice' && !d.void && d.total - (d.paid || 0) > 200000); ok(inv, 'an unpaid invoice exists');
    const acct = inv.payments[0] ? inv.payments[0].account : st.accounts.find(a => a.code === '1010').id;
    ok((await Acc('POST', '/api/op', { op: 'recordPayment', args: { docId: inv.id, date: '2026-12-02', amount: 100000, cwt: 0, account: acct } })).s === 200, 'payment recorded');
    r0 = (await L('party_id=' + inv.partyId + '&kinds=payment&limit=3'))[0]; ok(/Payment received on Invoice/.test(r0.text) && r0.amount === 100000 && r0.user_name === 'Accountant', 'payment logged: ' + r0.text);
    const q = await Acc('POST', '/api/op', { op: 'saveOrder', args: { kind: 'quote', party: 'Northpoint Co-working', date: '2026-12-03', vatMode: 'exclusive', items: [{ desc: 'Extra panels', qty: 2, price: 500000, vat: 'vat', account: st.accounts.find(a => a.type === 'revenue').id }] } }); ok(q.s === 200, 'quotation saved');
    r0 = (await L('party_id=' + np.party_id + '&kinds=order&limit=3'))[0]; ok(/Quotation QT-\d+ created for Northpoint/.test(r0.text) && r0.amount > 0, 'quotation logged: ' + r0.text);
    const sup = st.parties.find(p => p.kind === 'supplier');
    ok((await Acc('POST', '/api/op', { op: 'saveOrder', args: { kind: 'po', party: sup.name, partyId: sup.id, date: '2026-12-03', vatMode: 'exclusive', items: [{ desc: 'Felt', qty: 10, price: 100000, vat: 'vat', account: st.accounts.find(a => a.type === 'expense').id }] } })).s === 200, 'purchase order saved');
    r0 = (await L('party_id=' + sup.id + '&limit=3'))[0]; ok(/Purchase order PO-\d+ created/.test(r0.text), 'PO logged under the supplier: ' + r0.text);
    const bad = await Acc('POST', '/api/op', { op: 'saveTask', args: { projectId: pj.id, title: 'bad', start: '2026-12-09', due: '2026-12-01' } }); ok(bad.s === 400, 'bad task refused');
    ok(!(await L('limit=5')).some(r => /"bad"/.test(r.text)), 'a refused change is not logged');
    const onlyTasks = await L('party_id=' + np.party_id + '&kinds=task&limit=50'); ok(onlyTasks.length >= 3 && onlyTasks.every(r => r.kind === 'task'), 'filter by type');
    ok((await L('user=Accountant&limit=50')).length >= 6 && (await L('user=Accountant&limit=50')).every(r => r.user_name === 'Accountant'), 'filter by person');
    const p1 = (await A('GET', '/api/activity?limit=2')).j; ok(p1.rows.length === 2 && p1.more, 'paging'); const p2 = (await A('GET', '/api/activity?limit=2&before=' + p1.rows[1].id)).j; ok(p2.rows[0].id < p1.rows[1].id, 'next page');
    ok((await V('GET', '/api/activity?kinds=nope;drop')).s === 200, 'odd filters are harmless');
    const total = (await A('GET', '/api/activity?limit=200')).j.rows.length;

    await stop(); await start(); const A2 = await login('admin', 'Sample-Admin-1');
    ok((await A2('GET', '/api/activity?limit=200')).j.rows.length === total, 'log survives a restart and is not seeded twice');
    ok((await A2('POST', '/api/op', { op: 'clearBooks', args: {} })).s === 200, 'start over');
    ok((await A2('GET', '/api/activity?limit=200')).j.rows.length === 0, 'starting over clears the log');
    console.log('activity tests: ' + n + ' passed');
  } catch (e) { console.error(e.message + ' (after check ' + n + ')'); process.exitCode = 1; }
  await stop(); fs.rmSync(dir, { recursive: true, force: true });
})();
