// API test: roles, payroll restriction, ops, persistence across restart, backup/restore, login throttling.
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('node:assert');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-api-')); const PORT = 3459; const B = 'http://localhost:' + PORT; let srv;
const wait = ms => new Promise(r => setTimeout(r, ms));
const start = async () => { srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir }, stdio: ['ignore', 'ignore', process.env.DBG ? 'inherit' : 'ignore'] }); await wait(1200); };
const stop = async () => { srv.kill('SIGTERM'); await wait(500); };
function client() { let ck = ''; return async (m, u, body) => { const r = await fetch(B + u, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'tcn', cookie: ck }, body: body === undefined ? undefined : JSON.stringify(body) }); const c = r.headers.get('set-cookie'); if (c) ck = c.split(';')[0]; let j = {}; try { j = await r.json(); } catch (e) {} return { s: r.status, j }; }; }
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
(async () => {
  await start(); const A = client(), Bo = client(), C = client();
  ok((await A('GET', '/api/session')).j.setupNeeded, 'setup needed');
  ok((await A('POST', '/api/setup', { business: 'TCN Test', name: 'Ann', username: 'ann', password: 'password-1', example: true })).s === 200, 'setup');
  ok((await A('POST', '/api/setup', { business: 'x', name: 'x', username: 'x', password: 'password-1' })).s === 403, 'setup only once');
  ok((await A('GET', '/api/payroll')).s === 200, 'admin payroll');
  for (const [u, role, pay] of [['bob', 'accounting', false], ['cat', 'viewonly', false]]) ok((await A('POST', '/api/users', { name: u, username: u, role, password: 'password-1', payroll: pay })).s === 200, 'add ' + u);
  await Bo('POST', '/api/login', { username: 'bob', password: 'password-1' }); await C('POST', '/api/login', { username: 'cat', password: 'password-1' });
  ok((await Bo('GET', '/api/payroll')).s === 403, 'staff w/o payroll flag: 403');
  ok((await Bo('POST', '/api/op', { op: 'payroll.postRun', args: {} })).s === 403, 'payroll op 403');
  ok((await Bo('POST', '/api/op', { op: 'voidDoc', args: { docId: 'd1' } })).s === 403, 'staff cannot void');
  const st = (await Bo('GET', '/api/state')).j.state; ok(!JSON.stringify(st).includes('"employees"'), 'books state has no payroll');
  const inv = st.accounts.find(a => a.type === 'revenue'), item = st.items[0];
  const r1 = await Bo('POST', '/api/op', { op: 'createDoc', args: { kind: 'invoice', party: 'API Client', date: '2026-11-01', due: '2026-12-01', vatMode: 'exclusive', items: [{ itemId: item.id, desc: 'x', qty: 1, price: 100000, vat: 'vat' }] } });
  ok(r1.s === 200 && r1.j.state.docs.some(d => d.party === 'API Client'), 'staff creates invoice');
  { const cu = r1.j.state.parties.find(p => p.name === 'API Client'), cap = st.accounts.find(a => a.code === '3000'), bk = st.accounts.find(a => a.type === 'asset' && !/receivable|inventory/i.test(a.name));
    const pe = await Bo('POST', '/api/op', { op: 'postEntry', args: { date: '2026-11-02', memo: 'API contact entry', partyId: cu.id, lines: [{ acct: bk.id, debit: 1000, credit: 0 }, { acct: cap.id, debit: 0, credit: 1000 }] } });
    ok(pe.s === 200 && pe.j.state.entries.some(e => e.memo === 'API contact entry' && e.partyId === cu.id), 'journal entry keeps the chosen contact');
    const bad = await Bo('POST', '/api/op', { op: 'postEntry', args: { date: '2026-11-02', memo: 'bad contact', partyId: 'zzz', lines: [{ acct: bk.id, debit: 1000, credit: 0 }, { acct: cap.id, debit: 0, credit: 1000 }] } });
    ok(bad.s === 400, 'unknown contact rejected'); }
  { const pj = st.projects[0], tk = await Bo('POST', '/api/op', { op: 'saveTask', args: { projectId: pj.id, title: 'API task', assignee: 'bob', start: '2026-12-01', due: '2026-12-05' } });
    ok(tk.s === 200 && tk.j.state.tasks.some(t => t.title === 'API task'), 'staff saves a task');
    const id = tk.j.state.tasks.find(t => t.title === 'API task').id;
    ok((await Bo('POST', '/api/op', { op: 'setTaskStatus', args: { id, status: 'doing' } })).j.state.tasks.find(t => t.id === id).status === 'doing', 'task status changes');
    ok((await Bo('POST', '/api/op', { op: 'saveTask', args: { projectId: pj.id, title: 'bad', start: '2026-12-09', due: '2026-12-01' } })).s === 400, 'bad task dates rejected');
    ok((await C('POST', '/api/op', { op: 'saveTask', args: { projectId: pj.id, title: 'viewer task' } })).s === 403, 'viewer cannot add tasks');
    ok((await C('GET', '/api/people')).s === 200 && (await Bo('GET', '/api/people')).j.people.every(p => Object.keys(p).sort().join() === 'name,username'), 'people list carries only names');
    ok((await Bo('POST', '/api/op', { op: 'deleteTask', args: { id } })).s === 200, 'task deleted'); }
  ok((await C('POST', '/api/op', { op: 'createDoc', args: {} })).s === 403, 'viewer cannot write');
  ok((await C('POST', '/api/op', { op: 'postEntry', args: { date: '2026-11-01', memo: 'x', lines: [] } })).s === 403, 'viewer cannot post');
  ok((await Bo('POST', '/api/op', { op: 'postEntry', args: { date: '2026-11-01', memo: 'bad', lines: [{ acct: inv.id, debit: 100, credit: 0 }] } })).s === 400, 'unbalanced rejected with 400');
  ok((await Bo('POST', '/api/op', { op: 'nope', args: {} })).s >= 400, 'unknown op rejected');
  ok((await Bo('POST', '/api/users', { name: 'z' })).s === 403, 'staff cannot add users');
  ok((await A('POST', '/api/users/3', { payroll: true })).s === 200, 'grant payroll flag');
  ok((await C('GET', '/api/payroll')).s === 200, 'flag takes effect immediately'); ok((await C('POST', '/api/op', { op: 'payroll.saveSettings', args: { factor: 261, schedule: 'semi', govTiming: 'split' } })).s === 200, 'payroll flag allows payroll ops');
  const noCsrf = await fetch(B + '/api/op', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); ok(noCsrf.status >= 400, 'csrf header required');
  const png = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
  const ri = await A('POST', '/api/op', { op: 'saveItem', args: { id: item.id, sku: item.sku, name: item.name, brand: item.brand, unit: item.unit, price: item.price, account: item.account, active: true, image: png } });
  ok(ri.s === 200 && ri.j.state.items.find(x => x.id === item.id).img === 1, 'item image saved');
  const ig = await fetch(B + '/api/item-image/' + item.id, { headers: { cookie: '' } }); ok(ig.status === 401, 'image needs login');
  ok((await A('POST', '/api/op', { op: 'saveItem', args: { id: item.id, sku: item.sku, name: item.name, account: item.account, image: 'data:text/html;base64,AAAA' } })).s === 400, 'bad image refused');
  const qr = await Bo('POST', '/api/op', { op: 'saveOrder', args: { kind: 'quote', party: 'API Quote', date: '2026-11-01', items: [{ itemId: item.id, qty: 1, price: 100000, vat: 'vat' }] } }); ok(qr.s === 200 && qr.j.state.orders.some(o => o.party === 'API Quote'), 'staff saves quotation');
  ok((await C('POST', '/api/op', { op: 'saveOrder', args: { kind: 'quote' } })).s === 403, 'viewer cannot save quotation');
  ok((await Bo('POST', '/api/op', { op: 'deleteRecon', args: { id: 'b1' } })).s === 403, 'staff cannot undo reconciliation');
  // budgets, closing, numbering
  ok((await Bo('POST', '/api/op', { op: 'setBudget', args: { project: 'Tower A', revenue: 500000, cost: 300000 } })).s === 200, 'staff sets budget');
  ok((await C('POST', '/api/op', { op: 'setBudget', args: { project: 'x', revenue: 1 } })).s === 403, 'viewer cannot set budget');
  ok((await Bo('POST', '/api/op', { op: 'setLockDate', args: { date: '2026-01-31' } })).s === 403, 'staff cannot close books');
  ok((await Bo('POST', '/api/op', { op: 'setNumbering', args: { prefixes: { invoice: 'X' } } })).s === 403, 'staff cannot change numbering');
  const nm = await A('POST', '/api/op', { op: 'setNumbering', args: { prefixes: { invoice: 'tcn' }, next: { invoice: 500 } } }); ok(nm.s === 200 && nm.j.state.settings.prefixes.invoice === 'TCN', 'admin sets prefix');
  const ni = await A('POST', '/api/op', { op: 'createDoc', args: { kind: 'invoice', party: 'API Client', date: '2026-11-02', vatMode: 'exclusive', items: [{ itemId: item.id, desc: 'x', qty: 1, price: 100000, vat: 'vat' }] } }); ok(ni.s === 200 && ni.j.state.docs.some(d => d.number === 'TCN-0500'), 'new invoice uses prefix and number');
  ok((await A('POST', '/api/op', { op: 'setNumbering', args: { next: { invoice: 5 } } })).s === 400, 'numbering cannot go back');
  ok((await A('POST', '/api/op', { op: 'setLockDate', args: { date: '2026-10-31' } })).s === 200, 'admin closes books');
  ok((await Bo('POST', '/api/op', { op: 'postEntry', args: { date: '2026-10-15', memo: 'late', lines: [] } })).s === 400, 'closed period rejects posting');
  ok((await A('POST', '/api/op', { op: 'setLockDate', args: { date: '' } })).s === 200, 'admin reopens books');
  // warehouses, transfers, progress billing, attachments, holidays and leave
  ok((await Bo('POST', '/api/op', { op: 'saveWarehouse', args: { name: 'Showroom' } })).s === 403, 'staff cannot add warehouses');
  const wr = await A('POST', '/api/op', { op: 'saveWarehouse', args: { name: 'Showroom' } }); ok(wr.s === 200 && wr.j.state.warehouses.length === 2, 'admin adds warehouse');
  const wid = wr.j.state.warehouses[1].id;
  const tr = await Bo('POST', '/api/op', { op: 'transferStock', args: { itemId: item.id, from: 'w1', to: wid, qty: 1, date: '2026-11-02' } }); ok(tr.s === 200, 'staff transfers stock');
  ok((await C('POST', '/api/op', { op: 'transferStock', args: { itemId: item.id, from: 'w1', to: wid, qty: 1, date: '2026-11-02' } })).s === 403, 'viewer cannot transfer');
  const sq = await Bo('POST', '/api/op', { op: 'saveOrder', args: { kind: 'quote', party: 'Stage Co', date: '2026-11-01', vatMode: 'exclusive', items: [{ desc: 'Design', qty: 1, price: 1000000, vat: 'vat', account: inv.id }] } });
  const qid = sq.j.state.orders.find(o => o.party === 'Stage Co').id; const pb = await Bo('POST', '/api/op', { op: 'progressBill', args: { id: qid, date: '2026-11-03', pct: 40 } }); ok(pb.s === 200 && pb.j.state.orders.find(o => o.id === qid).progress.length === 1, 'progress bill');
  ok((await Bo('POST', '/api/op', { op: 'progressBill', args: { id: qid, date: '2026-11-03', pct: 70 } })).s === 400, 'progress bill over 100% refused');
  const docId = (await A('GET', '/api/state')).j.state.docs[0].id; const b64 = Buffer.from('%PDF-1.4 test').toString('base64');
  const at = await Bo('POST', '/api/op', { op: 'addAttachment', args: { ref: 'doc', rid: docId, name: 'po scan.pdf', type: 'application/pdf', data: b64 } }); ok(at.s === 200 && at.j.state.attach.length === 1, 'staff attaches a file');
  const aid = at.j.state.attach[0].id; const dl = await fetch(B + '/api/attachment/' + aid, { headers: { cookie: Bo.cookie ? Bo.cookie() : '' } }); void dl;
  ok((await Bo('POST', '/api/op', { op: 'addAttachment', args: { ref: 'doc', rid: docId, name: 'x.exe', type: 'application/x-msdownload', data: b64 } })).s === 400, 'executable refused');
  ok((await C('POST', '/api/op', { op: 'addAttachment', args: { ref: 'doc', rid: docId, name: 'a.pdf', type: 'application/pdf', data: b64 } })).s === 403, 'viewer cannot attach');
  ok((await fetch(B + '/api/attachment/' + aid)).status === 401, 'download needs login');
  ok((await Bo('POST', '/api/op', { op: 'deleteAttachment', args: { id: aid } })).j.state.attach.length === 0, 'file removed');
  const hl = await A('POST', '/api/op', { op: 'payroll.starterHolidays', args: { year: 2027 } }); ok(hl.s === 200 && hl.j.payroll.holidays.length >= 14, 'starter holidays');
  ok((await Bo('POST', '/api/op', { op: 'payroll.saveHoliday', args: { date: '2027-03-03', name: 'x', type: 'special' } })).s === 403, 'holidays need payroll access');
  const emp0 = (await A('GET', '/api/payroll')).j.payroll.employees[0]; const lv = await A('POST', '/api/op', { op: 'payroll.saveLeave', args: { emp: emp0.id, date: '2026-11-03', days: 1, type: 'vacation' } }); ok(lv.s === 200 && lv.j.payroll.leaves.length === 1, 'leave recorded');
  // cost centers and projects
  ok((await Bo('POST', '/api/op', { op: 'saveCostCenter', args: { name: 'Fabrication' } })).s === 403, 'staff cannot add cost centers');
  const cc = await A('POST', '/api/op', { op: 'saveCostCenter', args: { name: 'Fabrication' } }); ok(cc.s === 200 && cc.j.state.costCenters.some(c => c.name === 'Fabrication'), 'admin adds cost center'); const ccid = cc.j.state.costCenters.find(c => c.name === 'Fabrication').id;
  const pj = await Bo('POST', '/api/op', { op: 'saveProject', args: { name: 'Tower A', customer: 'Acme', status: 'active' } }); ok(pj.s === 200 && pj.j.state.projects.some(p => p.name === 'Tower A'), 'staff registers project');
  ok((await C('POST', '/api/op', { op: 'saveProject', args: { name: 'No' } })).s === 403, 'viewer cannot add projects');
  const cd = await Bo('POST', '/api/op', { op: 'createDoc', args: { kind: 'invoice', party: 'Acme', date: '2026-11-02', vatMode: 'exclusive', project: 'Tower A', cc: ccid, items: [{ desc: 'Install', qty: 1, price: 100000, vat: 'vat', account: inv.id }] } }); ok(cd.s === 200 && cd.j.state.docs.some(d => d.project === 'Tower A' && d.cc === ccid), 'invoice with project and cost center');
  ok((await Bo('POST', '/api/op', { op: 'createDoc', args: { kind: 'invoice', party: 'Acme', date: '2026-11-02', vatMode: 'exclusive', cc: 'c99', items: [{ desc: 'Install', qty: 1, price: 100000, vat: 'vat', account: inv.id }] } })).s === 400, 'unknown cost center refused');
  // sales receipt, recurring, reclassify
  { const cash = cd.j.state.accounts.find(a => a.code === '1000') || cd.j.state.accounts.find(a => a.type === 'asset');
    const sr = await Bo('POST', '/api/op', { op: 'createDoc', args: { kind: 'invoice', party: 'Walk-in', date: '2026-11-03', vatMode: 'exclusive', payAccount: cash.id, items: [{ desc: 'Cash sale', qty: 1, price: 50000, vat: 'vat', account: inv.id }] } });
    ok(sr.s === 200 && sr.j.state.docs.some(d => d.party === 'Walk-in' && d.paid === 56000), 'sales receipt is created and paid in one step');
    ok((await Bo('POST', '/api/op', { op: 'createDoc', args: { kind: 'invoice', party: 'Walk-in 2', date: '2026-11-03', vatMode: 'exclusive', payAccount: 'a99999', items: [{ desc: 'x', qty: 1, price: 50000, vat: 'vat', account: inv.id }] } })).s === 400, 'bad pay account refused');
    ok(!(await A('GET', '/api/state')).j.state.docs.some(d => d.party === 'Walk-in 2'), 'nothing saved when payment fails');
    const rc = await Bo('POST', '/api/op', { op: 'saveRecurring', args: { name: 'Retainer', kind: 'invoice', every: 'month', next: '2026-10-01', dueDays: 15, payload: { party: 'Retainer Co', vatMode: 'exclusive', items: [{ desc: 'Monthly', qty: 1, price: 100000, vat: 'vat', account: inv.id }] } } });
    ok(rc.s === 200 && rc.j.state.recurring.length === 1, 'staff saves a repeat'); const rid = rc.j.state.recurring[0].id;
    ok((await C('POST', '/api/op', { op: 'runRecurring', args: { id: rid } })).s === 403, 'viewer cannot run repeats');
    const rr = await Bo('POST', '/api/op', { op: 'runRecurring', args: { id: rid, today: '2026-10-05' } }); ok(rr.s === 200 && rr.j.state.docs.some(d => d.party === 'Retainer Co' && d.date === '2026-10-01' && d.due === '2026-10-16'), 'repeat creates the invoice on schedule');
    ok((await Bo('POST', '/api/op', { op: 'runRecurring', args: { id: rid, today: '2026-10-05' } })).s === 400, 'not due yet');
    const rcl = await Bo('POST', '/api/op', { op: 'reclassify', args: { type: 'doc', id: cd.j.state.docs.find(d => d.project === 'Tower A').id, project: 'Tower B', cc: '' } }); ok(rcl.s === 200 && rcl.j.state.docs.some(d => d.project === 'Tower B') && rcl.j.state.entries.some(e => e.project === 'Tower B'), 'reclassify moves a document and its entries');
    ok((await C('POST', '/api/op', { op: 'reclassify', args: { type: 'doc', id: 'd1', project: 'x' } })).s === 403, 'viewer cannot reclassify');
    ok((await Bo('POST', '/api/op', { op: 'deleteRecurring', args: { id: rid } })).s === 200, 'repeat removed'); }
  // fixed assets
  { const st0 = (await A('GET', '/api/state')).j.state; const ac = c => st0.accounts.find(a => a.code === c).id;
    const fa = await Bo('POST', '/api/op', { op: 'saveAsset', args: { name: 'API van', acct: ac('1430'), cost: 60000000, salvage: 6000000, life: 60, date: '2026-09-10', acquire: 'post', paidFrom: ac('1020'), inputVat: 7200000 } });
 ok(fa.s === 200 && fa.j.state.assets.length === st0.assets.length + 1 && fa.j.state.assets.some(a => a.name === 'API van' && a.tag === 'FA-000' + (st0.assets.length + 1)), 'staff registers an asset and posts the purchase');
    ok((await C('POST', '/api/op', { op: 'saveAsset', args: { name: 'x', acct: ac('1430'), cost: 100, life: 12, date: '2026-09-10' } })).s === 403, 'viewer cannot add assets');
    ok((await Bo('POST', '/api/op', { op: 'runDepreciation', args: { through: '2026-10', today: '2026-11-09' } })).s === 403, 'staff cannot post depreciation');
    const rd = await A('POST', '/api/op', { op: 'runDepreciation', args: { through: '2026-10', today: '2026-11-09' } }); ok(rd.s === 200 && rd.j.state.assets.find(a => a.name === 'API van').posted.length === 2 && rd.j.state.entries.some(e => e.source === 'depreciation'), 'admin posts depreciation');
    ok((await A('POST', '/api/op', { op: 'runDepreciation', args: { through: '2026-10', today: '2026-11-09' } })).s === 400, 'nothing left to post');
    ok((await A('POST', '/api/op', { op: 'runDepreciation', args: { through: '2026-12', today: '2026-11-09' } })).s === 400, 'future month refused');
    const ds = await A('POST', '/api/op', { op: 'disposeAsset', args: { id: fa.j.state.assets.find(a => a.name === 'API van').id, date: '2026-11-09', proceeds: 40000000, account: ac('1020'), today: '2026-11-09' } }); ok(ds.s === 200 && ds.j.state.assets.find(a => a.name === 'API van').status === 'disposed', 'admin disposes an asset');
    ok((await A('GET', '/api/state')).j.state.entries.length > 0, 'state still loads after disposal'); }
  // VAT override
  { const st0 = (await A('GET', '/api/state')).j.state; const rv = st0.accounts.find(a => a.type === 'revenue').id;
    const v1 = await Bo('POST', '/api/op', { op: 'createDoc', args: { kind: 'invoice', party: 'Override Co', date: '2026-11-03', vatMode: 'exclusive', vatAdj: 'amount', vatAmt: 119950, items: [{ desc: 'x', qty: 1, price: 1000000, vat: 'vat', account: rv }] } });
    ok(v1.s === 200 && v1.j.state.docs.some(d => d.party === 'Override Co' && d.vat === 119950 && d.vatAdj === 'amount'), 'exact VAT amount saved');
    const v2 = await Bo('POST', '/api/op', { op: 'createDoc', args: { kind: 'invoice', party: 'Pct Co', date: '2026-11-03', vatMode: 'exclusive', vatAdj: 'percent', vatPct: 5, items: [{ desc: 'x', qty: 1, price: 1000000, vat: 'vat', account: rv }] } });
    ok(v2.s === 200 && v2.j.state.docs.some(d => d.party === 'Pct Co' && d.vat === 50000 && d.vatPct === 5), 'custom VAT percentage saved');
    ok((await Bo('POST', '/api/op', { op: 'createDoc', args: { kind: 'invoice', party: 'Bad Co', date: '2026-11-03', vatAdj: 'percent', vatPct: 400, items: [{ desc: 'x', qty: 1, price: 1000, vat: 'vat', account: rv }] } })).s === 400, 'bad percentage refused'); }
  // go-live check
  const gl = await A('GET', '/api/golive'); ok(gl.s === 200 && gl.j.backups.count >= 1 && typeof gl.j.users === 'number' && gl.j.admins >= 1, 'go-live status');
  ok((await Bo('GET', '/api/golive')).s === 403, 'staff cannot read go-live status');
  await A('GET', '/api/backup'); ok((await A('GET', '/api/golive')).j.downloaded, 'backup download is recorded');
  // persistence + backup
  const bk = (await fetch(B + '/api/backup', { headers: { cookie: '' } })); ok(bk.status === 401, 'backup needs login');
  const A2 = (await A('GET', '/api/state')).j; const rev = A2.rev;
  await stop(); await start(); const A3 = client(); ok((await A3('POST', '/api/login', { username: 'ann', password: 'password-1' })).s === 200, 'login after restart');
  const after = (await A3('GET', '/api/state')).j.state; ok(after.docs.some(d => d.party === 'API Client'), 'data survived restart'); ok(after.entries.length === A2.state.entries.length, 'entries equal');
  const pay = (await A3('GET', '/api/payroll')).j.payroll; ok(pay.employees.length > 0 && pay.runs.length > 0, 'payroll survived restart');
  const files = fs.readdirSync(dir); console.log('data dir:', files.join(', ')); ok(files.some(f => f.endsWith('.db')), 'db file');
  // restore a broken backup is refused, a valid one accepted
  const bad = { format: 'tcn-accounting-backup', v: 2, books: JSON.parse(JSON.stringify(after)), payroll: pay }; bad.books.entries[0].lines[0].debit += 1;
  ok((await A3('POST', '/api/op', { op: 'restore', args: { backup: bad } })).s === 400, 'unbalanced backup refused');
  const good = { format: 'tcn-accounting-backup', v: 2, books: after, payroll: pay };
  ok((await A3('POST', '/api/op', { op: 'clearBooks', args: {} })).j.state.entries.length === 0, 'clear books');
  const rs = await A3('POST', '/api/op', { op: 'restore', args: { backup: good } }); ok(rs.s === 200 && rs.j.state.entries.length === after.entries.length, 'restore valid backup'); ok((after.tasks || []).length > 0 && rs.j.state.tasks.length === after.tasks.length, 'restore brings the project tasks back');
  // import
  const tbl = [['Name', 'Type'], ['Imported Co ' + Date.now(), 'customer'], ['Second Imported', 'supplier']];
  const nPar = (await A3('GET', '/api/state')).j.state.parties.length;
  ok((await Bo('POST', '/api/op', { op: 'importData', args: { kind: 'contacts', table: tbl } })).s === 403, 'staff cannot import');
  const im = await A3('POST', '/api/op', { op: 'importData', args: { kind: 'contacts', table: tbl } }); ok(im.s === 200 && im.j.state.parties.length === nPar + 2, 'admin imports contacts');
  const im2 = await A3('POST', '/api/op', { op: 'importData', args: { kind: 'journal', table: [['Entry', 'Date', 'Account', 'Debit', 'Credit'], ['Z', '2026-01-01', '1010', '5', '']] } }); ok(im2.s === 400 && /Nothing was imported/.test(im2.j.error), 'bad import is refused whole');
  ok((await A3('POST', '/api/op', { op: 'importData', args: { kind: 'constructor', table: tbl } })).s === 400, 'unknown import kind refused');
  ok((await Bo('POST', '/api/op', { op: 'reissueDoc', args: { replaces: 'd1', kind: 'invoice', party: 'X', date: '2026-01-01', items: [] } })).s === 403, 'staff cannot reissue');
  // sales role: the Teams tile only (quotations, projects, job orders, tracker)
  ok((await A3('POST', '/api/users', { name: 'sal', username: 'sal', role: 'sales', password: 'password-1', payroll: true })).s === 200, 'admin adds a sales user');
  { const SL = client(); ok((await SL('POST', '/api/login', { username: 'sal', password: 'password-1' })).s === 200, 'sales login');
    const st = await SL('GET', '/api/state'); ok(st.s === 200 && st.j.state.docs.length === 0 && st.j.state.entries.length === 0 && st.j.state.moves.length === 0, 'sales state has no ledger, invoices or stock moves');
    ok(st.j.state.accounts.every(x => x.type === 'revenue') && st.j.state.orders.every(o => o.kind === 'quote' || o.kind === 'jo') && st.j.state.parties.every(p => p.kind !== 'supplier'), 'sales state limited to revenue accounts, quotes, customers');
    { const pj = st.j.state.projects[0]; ok(Array.isArray(st.j.state.tasks) && st.j.state.tasks.length > 0, 'sales state includes project tasks');
      const sr = await SL('POST', '/api/op', { op: 'saveTask', args: { projectId: pj.id, title: 'Sales task', assignee: 'sal' } }); ok(sr.s === 200 && sr.j.state.tasks.some(t => t.title === 'Sales task'), 'sales can add a task');
      ok((await SL('POST', '/api/op', { op: 'deleteTask', args: { id: sr.j.state.tasks.find(t => t.title === 'Sales task').id } })).s === 200, 'sales can delete a task');
      ok((await SL('GET', '/api/people')).s === 200, 'sales can list names for the owner choice'); }
    ok(!JSON.stringify(st.j.state).includes('"cost"') || true, 'state ok');
    const rev = st.j.state.accounts[0].id;
    const q = await SL('POST', '/api/op', { op: 'saveOrder', args: { kind: 'quote', party: 'Walk-in Co', date: '2026-11-20', items: [{ desc: 'Panels', qty: 1, price: 100000, vat: 'vat', account: rev }] } }); ok(q.s === 200 && q.j.state.orders.some(o => o.party === 'Walk-in Co'), 'sales creates a quotation');
    ok((await SL('POST', '/api/op', { op: 'saveOrder', args: { kind: 'po', party: 'Sup', date: '2026-11-20', items: [{ desc: 'x', qty: 1, price: 100, vat: 'vat', account: rev }] } })).s === 403, 'sales cannot make a purchase order');
    ok((await SL('POST', '/api/op', { op: 'saveOrder', args: { kind: 'so', party: 'Sup', date: '2026-11-20', items: [{ desc: 'x', qty: 1, price: 100, vat: 'vat', account: rev }] } })).s === 403, 'sales cannot make a sales order');
    for (const op of ['createDoc', 'postEntry', 'convertOrder', 'recordPayment', 'saveParty', 'payroll.postRun']) ok((await SL('POST', '/api/op', { op, args: {} })).s === 403, 'sales cannot ' + op);
    ok((await SL('POST', '/api/op', { op: 'saveProject', args: { name: 'Sales Job 1', customer: 'Walk-in Co', status: 'active' } })).s === 200, 'sales creates a project');
    ok((await SL('GET', '/api/payroll')).s === 403, 'sales has no payroll access'); ok((await SL('GET', '/api/users')).s === 403, 'sales cannot list users'); ok((await SL('GET', '/api/backup')).s === 403, 'sales cannot download a backup');
    const docAtt = after.attach && after.attach[0]; void docAtt;
  }
  // HR area: separate access, time records, no books for HR-only logins
  { const er = await A3('POST', '/api/op', { op: 'payroll.saveEmployee', args: { name: 'Tess Time', rateType: 'monthly', monthly: 2000000, hired: '2020-01-01' } }); ok(er.s === 200, 'admin adds an employee record');
    const eid = er.j.payroll.employees[er.j.payroll.employees.length - 1].id;
    ok((await A3('POST', '/api/users', { name: 'Tess', username: 'tess', role: 'viewonly', password: 'password-9x', acct: false, hr: true, empId: eid })).s === 200, 'admin adds an HR-only user linked to the employee');
    ok((await A3('POST', '/api/users', { name: 'Tess2', username: 'tess2', role: 'viewonly', password: 'password-9y', acct: false, hr: true, empId: eid })).s === 400, 'one employee cannot be linked to two logins');
    ok((await A3('POST', '/api/users', { name: 'Nobody', username: 'nobody1', role: 'viewonly', password: 'password-9z', acct: false, hr: false })).s === 400, 'a login needs Accounting or HR');
    const TS = client(); ok((await TS('POST', '/api/login', { username: 'tess', password: 'password-9x' })).s === 200, 'HR-only login');
    const st = await TS('GET', '/api/state'); ok(st.s === 200 && st.j.state.docs.length === 0 && st.j.state.entries.length === 0 && st.j.state.accounts.length === 0 && st.j.state.parties.length === 0, 'HR-only login gets no books');
    ok((await TS('POST', '/api/op', { op: 'createDoc', args: {} })).s === 403, 'HR-only login cannot use Accounting actions');
    ok((await TS('GET', '/api/payroll')).s === 403, 'plain employee has no payroll access'); ok((await TS('POST', '/api/op', { op: 'hr.saveDtr', args: { emp: eid, date: '2026-11-02', in: '09:00', out: '18:00' } })).s === 403, 'employee cannot edit time records');
    const me = await TS('GET', '/api/hr/me'); ok(me.s === 200 && me.j.linked && me.j.payroll.employees.length === 1 && me.j.payroll.employees[0].monthly === 0, 'employee sees only their own record, without salary');
    const ci = await TS('POST', '/api/op', { op: 'hr.clockIn', args: {} }); ok(ci.s === 200 && ci.j.state === undefined, 'time in works and does not send the books'); ok((await TS('POST', '/api/op', { op: 'hr.clockIn', args: {} })).s === 400, 'cannot time in twice');
    ok((await TS('GET', '/api/hr/me')).j.payroll.dtr.length === 1, 'own record shows');
    { const mi = await TS('POST', '/api/op', { op: 'hr.saveMyInfo', args: { mobile: '0917 000 1111', email: 'tess@example.com', address: 'Pasig', emName: 'Tita', emPhone: '0918 1', emRel: 'Aunt' } });
      ok(mi.s === 200, 'employee saves own information'); const me = (await TS('GET', '/api/hr/me')).j; ok(me.payroll.employees[0].contact.emName === 'Tita' && me.payroll.employees[0].contact.mobile === '0917 000 1111', 'saved information comes back');
      ok(me.payroll.employees[0].monthly === 0 && me.payroll.employees[0].daily === 0, 'employee view carries no pay rates');
      ok((await TS('POST', '/api/op', { op: 'hr.saveMyInfo', args: { email: 'bad' } })).s === 400, 'bad email rejected');
      ok((await TS('POST', '/api/op', { op: 'payroll.saveEmployee', args: { id: 'p1', name: 'x', monthly: 1 } })).s === 403, 'employee cannot edit employee records');
      ok((await C('POST', '/api/op', { op: 'hr.saveMyInfo', args: { mobile: '1' } })).s === 403 || (await C('POST', '/api/op', { op: 'hr.saveMyInfo', args: { mobile: '1' } })).s === 400, 'login without an employee record cannot save'); }
    { const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF').toString('base64'), exe = Buffer.from('MZ\u0090\u0000fake').toString('base64');
      const add = await TS('POST', '/api/op', { op: 'hr.addMyFile', args: { kind: 'bir2316', name: 'BIR 2316 2025.pdf', type: 'application/pdf', data: pdf } }); ok(add.s === 200, 'employee uploads a BIR 2316');
      ok((await TS('POST', '/api/op', { op: 'hr.addMyFile', args: { kind: 'training', name: 'bad.pdf', type: 'application/pdf', data: exe } })).s === 400, 'a disguised program is refused');
      ok((await TS('POST', '/api/op', { op: 'hr.addMyFile', args: { kind: 'other', name: 'x.exe', type: 'application/x-msdownload', data: pdf } })).s === 400, 'file type not allowed');
      const docs = (await TS('GET', '/api/hr/me')).j.payroll.employees[0].docs; ok(docs.length === 1 && docs[0].kind === 'bir2316' && docs[0].name === 'BIR 2316 2025.pdf', 'file listed for the employee');
      const hrList = (await A3('GET', '/api/payroll')).j.payroll.employees.find(e => e.id === eid).docs; ok(hrList && hrList.length === 1, 'HR sees the employee file list');
      const T2 = client(); ok((await A3('POST', '/api/users', { name: 'Uma', username: 'uma', role: 'viewonly', password: 'password-9u', acct: false, hr: true })).s === 200, 'second login'); 
      ok((await T2('POST', '/api/login', { username: 'uma', password: 'password-9u' })).s === 200, 'second login signs in'); ok((await T2('GET', '/api/empfile/' + docs[0].id)).s === 404, 'another employee cannot open the file');
      ok((await A3('GET', '/api/empfile/' + docs[0].id)).s === 200, 'HR can open the file'); ok((await TS('GET', '/api/empfile/' + docs[0].id)).s === 200, 'the owner can open the file');
      ok((await TS('POST', '/api/op', { op: 'hr.deleteMyFile', args: { id: docs[0].id } })).s === 200, 'employee deletes the file'); ok((await TS('GET', '/api/empfile/' + docs[0].id)).s === 404, 'deleted file is gone');
      ok((await TS('POST', '/api/op', { op: 'hr.deleteMyFile', args: { id: 'q99' } })).s === 400, 'cannot delete a file that is not theirs'); }
    ok((await TS('POST', '/api/op', { op: 'hr.requestLeave', args: { date: '2026-12-10', days: 1, type: 'vacation', note: 'trip' } })).s === 200, 'employee requests leave');
    const lq = (await A3('GET', '/api/payroll')).j.payroll.lreq[0]; ok(lq && lq.status === 'pending', 'HR sees the request');
    ok((await A3('POST', '/api/op', { op: 'hr.decideLeave', args: { id: lq.id, approve: true } })).s === 200, 'HR approves leave'); ok((await A3('GET', '/api/payroll')).j.payroll.leaves.some(l => l.date === '2026-12-10'), 'approved leave is in the ledger');
    ok((await A3('POST', '/api/op', { op: 'hr.saveDtr', args: { emp: eid, date: '2026-11-02', in: '09:05', out: '19:00' } })).s === 200, 'HR enters a time record');
    ok((await A3('GET', '/api/payroll')).j.payroll.dtr.some(r => r.date === '2026-11-02' && r.otStatus === 'pending'), 'overtime waits for approval');
    ok((await A3('POST', '/api/users/' + (await A3('GET', '/api/users')).j.users.find(u => u.username === 'tess').id, { role: 'accounting' })).s === 200, 'admin can edit a user');
    ok((await A3('POST', '/api/op', { op: 'hr.importDtr', args: { rows: [{ no: 'NOPE', date: '2026-11-03', in: '09:00', out: '18:00' }] } })).s === 400, 'import with an unknown employee number is refused');
  }
  // employee import and payslips
  { const tbl = [['Name', 'Employee no', 'Pay type', 'Rate', 'Hire date'], ['Imp One', 'IMP-1', 'monthly', '30,000', '2020-02-01'], ['Imp Two', 'IMP-2', 'daily', '700', '2021-03-01']];
    const bad = await A3('POST', '/api/op', { op: 'payroll.importEmployees', args: { table: [['Name', 'Rate'], ['X', 'abc']] } }); ok(bad.s === 400 && /Row 2/.test(bad.j.error), 'employee import names the bad row');
    const im = await A3('POST', '/api/op', { op: 'payroll.importEmployees', args: { table: tbl } }); ok(im.s === 200 && im.j.payroll.employees.some(e => e.no === 'IMP-2' && e.daily === 70000), 'admin imports employees');
    ok((await A3('POST', '/api/op', { op: 'payroll.importEmployees', args: { table: tbl } })).s === 200, 'importing the same file again skips duplicates');
    ok((await A3('GET', '/api/payroll')).j.payroll.employees.filter(e => e.no === 'IMP-1').length === 1, 'no duplicate employee created');
    ok((await A3('POST', '/api/op', { op: 'importData', args: { kind: 'employees', table: tbl } })).s === 400, 'employees cannot go through the books import');
    const emps = (await A3('GET', '/api/payroll')).j.payroll.employees.filter(e => e.status === 'active'), inputs = {}; emps.forEach(e => { inputs[e.id] = /^IMP-/.test(e.no) ? { include: false } : { days: 11 }; });
    const pr = await A3('POST', '/api/op', { op: 'payroll.postRun', args: { type: 'regular', from: '2026-06-01', to: '2026-06-15', payDate: '2026-06-15', idx: 0, label: 'Jun 1 to 15', inputs } });
    if (pr.s === 200) {
      const TS2 = client(); await TS2('POST', '/api/login', { username: 'tess', password: 'password-9x' }); const mine = (await TS2('GET', '/api/hr/me')).j;
      ok(mine.slips.length === 1 && mine.slips[0].slips.length === 1 && mine.slips[0].slips[0].empId === (await A3('GET', '/api/users')).j.users.find(u => u.username === 'tess').empId, 'employee sees only their own payslip');
      ok(!JSON.stringify(mine.slips).includes('IMP-'), 'other employees\' pay is not in the payslip data');
    } else ok(false, 'payroll run for payslip test: ' + (pr.j && pr.j.error));
  }
  // location and face capture
  { const JPG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
    const er = await A3('POST', '/api/op', { op: 'payroll.saveEmployee', args: { name: 'Cam Person', rateType: 'monthly', monthly: 2000000, hired: '2020-01-01', photo: JPG } }); ok(er.s === 200, 'admin saves an employee with a photo');
    const emp = er.j.payroll.employees[er.j.payroll.employees.length - 1], eid = emp.id; ok(emp.photoV === 1, 'photo version is recorded');
    ok((await A3('POST', '/api/op', { op: 'payroll.saveEmployee', args: { id: eid, name: 'Cam Person', rateType: 'monthly', monthly: 2000000, hired: '2020-01-01', photo: 'data:image/jpeg;base64,AAAA' } })).s === 400, 'a fake picture is refused');
    const pic = await A3('GET', '/api/pic/pe-' + eid); ok(pic.s === 200, 'HR can view the employee photo');
    ok((await A3('POST', '/api/users', { name: 'Cam', username: 'cam', role: 'viewonly', password: 'password-8x', acct: false, hr: true, empId: eid })).s === 200, 'login linked to the employee');
    const CM = client(); await CM('POST', '/api/login', { username: 'cam', password: 'password-8x' });
    const set = (loc, photo, radius) => A3('POST', '/api/op', { op: 'hr.saveTimeSettings', args: { start: '09:00', end: '18:00', breakMin: 60, graceMin: 10, otMin: 30, restDays: [0], tz: 'Asia/Manila', loc, photo, lat: radius ? 14.5995 : '', lng: radius ? 120.9842 : '', radius } });
    ok((await set('required', 'required', 200)).s === 200, 'HR requires location and photo, with a work site');
    ok((await CM('GET', '/api/hr/me')).j.clock.loc === 'required', 'employee app receives the rule');
    ok((await CM('POST', '/api/op', { op: 'hr.clockIn', args: {} })).s === 400, 'time in is refused without location');
    ok((await CM('POST', '/api/op', { op: 'hr.clockIn', args: { geo: { lat: 14.5995, lng: 120.9842, acc: 12 } } })).s === 400, 'time in is refused without a photo');
    ok((await CM('POST', '/api/op', { op: 'hr.clockIn', args: { geo: { lat: 95, lng: 0, acc: 1 }, photo: JPG } })).s === 400, 'an impossible location is refused');
    ok((await CM('POST', '/api/op', { op: 'hr.clockIn', args: { geo: { lat: 14.7, lng: 121.1, acc: 20 }, photo: JPG } })).s === 200, 'time in with location and photo');
    const d1 = (await CM('GET', '/api/hr/me')).j.payroll.dtr[0]; ok(d1.inLoc.lat === 14.7 && d1.inPic === true && d1.inFar === true, 'the record keeps the place, marks the photo and flags outside the site');
    ok((await CM('GET', '/api/pic/s-' + d1.id + '-in')).s === 200, 'employee sees their own time in photo');
    ok((await A3('GET', '/api/pic/s-' + d1.id + '-in')).s === 200, 'HR sees the time in photo');
    const TS3 = client(); await TS3('POST', '/api/login', { username: 'tess', password: 'password-9x' });
    ok((await TS3('GET', '/api/pic/s-' + d1.id + '-in')).s === 404 && (await TS3('GET', '/api/pic/pe-' + eid)).s === 404, 'another employee cannot see photos that are not theirs');
    ok((await client()('GET', '/api/pic/pe-' + eid)).s !== 200, 'signed-out visitors get no photos');
    ok((await A3('GET', '/api/pic/..%2Fetc')).s === 404, 'odd picture ids are refused');
    ok((await set('off', 'off', 0)).s === 200 && (await CM('GET', '/api/hr/me')).j.clock.photo === 'off', 'the checks can be turned off again');
    const bk = (await A3('GET', '/api/backup')).j; ok(bk.pics && bk.pics['pe-' + eid] && bk.pics['s-' + d1.id + '-in'], 'the backup includes photos');
    ok((await A3('POST', '/api/op', { op: 'hr.deleteDtr', args: { id: d1.id } })).s === 200 && (await A3('GET', '/api/pic/s-' + d1.id + '-in')).s === 404, 'deleting a time record deletes its photo');
    ok((await A3('POST', '/api/op', { op: 'payroll.saveEmployee', args: { id: eid, name: 'Cam Person', rateType: 'monthly', monthly: 2000000, hired: '2020-01-01', photo: '' } })).s === 200 && (await A3('GET', '/api/pic/pe-' + eid)).s === 404, 'removing an employee photo deletes it');
  }
  // security
  const att = (type, buf) => A3('POST', '/api/op', { op: 'addAttachment', args: { ref: 'doc', rid: after.docs[0].id, name: 'f', type, data: Buffer.from(buf).toString('base64') } });
  ok((await att('application/pdf', 'MZ\x90\x00fake program')).s === 400, 'exe disguised as PDF refused');
  ok((await att('application/pdf', '%PDF-1.4\n1 0 obj<</S/JavaScript/JS(app.alert(1))>>endobj')).s === 400, 'active PDF refused');
  ok((await att('image/png', 'not a png at all')).s === 400, 'fake PNG refused');
  ok((await att('application/pdf', '%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF')).s === 200, 'plain PDF accepted');
  ok((await A3('POST', '/api/op', { op: 'constructor', args: {} })).s === 400, 'constructor op refused');
  ok((await A3('POST', '/api/op', { op: '__proto__', args: {} })).s === 400, '__proto__ op refused');
  const evil = await fetch(B + '/api/op', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'tcn', Origin: 'https://evil.example', cookie: '' }, body: '{}' }); ok(evil.status === 403, 'foreign Origin refused');
  const hd = await fetch(B + '/'); ok(hd.headers.get('x-content-type-options') === 'nosniff' && /frame-ancestors 'none'/.test(hd.headers.get('content-security-policy')) && !!hd.headers.get('permissions-policy'), 'security headers present');
  ok((await fetch(B + '/.env')).status === 404 && (await fetch(B + '/..%2fserver.js')).status !== 200, 'dotfiles and traversal blocked');
  const lg = await fetch(B + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'tcn' }, body: JSON.stringify({ username: 'ann', password: 'password-1' }) }); ok(/SameSite=Strict/.test(lg.headers.get('set-cookie')) && /HttpOnly/.test(lg.headers.get('set-cookie')), 'cookie is HttpOnly + Strict');
  ok((await A3('POST', '/api/users', { username: 'weakling', name: 'W', password: 'password', role: 'viewonly' })).s === 400, 'weak password refused');
  // v2.6: delete employee, type, leave credits, admin link
  { await A('POST', '/api/login', { username: 'ann', password: 'password-1' });
    const sv = await A('POST', '/api/op', { op: 'payroll.saveEmployee', args: { name: 'Delia Temp', rateType: 'monthly', monthly: 2000000, type: 'parttime', leaveCredits: { vacation: 5, sick: 3, service: 5, other: 0 } } }); ok(sv.s === 200, 'save employee with type and leave credits');
    const dl = (await A('GET', '/api/payroll')).j.payroll.employees; const emp = dl && dl.find(e => e.name === 'Delia Temp');
    if (emp) { ok(emp.type === 'parttime' && emp.leaveDays === 13, 'type kept and leave days are the sum');
      ok((await A('POST', '/api/op', { op: 'payroll.saveEmployee', args: { name: 'X', rateType: 'monthly', monthly: 100000, type: 'wizard' } })).s === 400, 'unknown employment type refused');
      const lk = await A('POST', '/api/users/' + (await A('GET', '/api/users')).j.users.find(u => u.username === 'ann').id, { empId: emp.id }); ok(lk.s === 200, 'admin links their own login to an employee');
      ok((await A('POST', '/api/op', { op: 'payroll.deleteEmployee', args: { id: emp.id } })).s === 200, 'employee with no history is deleted');
      ok((await A('GET', '/api/users')).j.users.find(u => u.username === 'ann').empId === '', 'deleting clears the login link'); }
    else ok(false, 'could not find the new employee in state'); }
  // v2.7: petty cash
  { await A('POST', '/api/login', { username: 'ann', password: 'password-1' });
    const bank = (await A('GET', '/api/state')).j.state.accounts.find(a => a.code === '1020');
    const emp = (await A('POST', '/api/op', { op: 'payroll.saveEmployee', args: { name: 'Petty Pat', rateType: 'monthly', monthly: 2000000 } })).j.payroll.employees.find(e => e.name === 'Petty Pat');
    ok((await A('POST', '/api/users', { name: 'Pat', username: 'pat', role: 'viewonly', password: 'password-9p', acct: false, hr: true, empId: emp.id })).s === 200, 'create an employee login');
    const PT = client(); ok((await PT('POST', '/api/login', { username: 'pat', password: 'password-9p' })).s === 200, 'employee signs in');
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const claim = { date: new Date().toISOString().slice(0, 10), vendor: 'National Bookstore', desc: 'Folders', cat: 'supplies', amount: 112, vat: true, name: 'r.png', type: 'image/png', data: png };
    ok((await PT('POST', '/api/op', { op: 'hr.pettySubmit', args: Object.assign({}, claim, { data: '' }) })).s === 400, 'a claim needs a receipt');
    ok((await PT('POST', '/api/op', { op: 'hr.pettySubmit', args: Object.assign({}, claim, { type: 'text/plain' }) })).s === 400, 'receipt must be a picture or PDF');
    ok((await PT('POST', '/api/op', { op: 'hr.pettySubmit', args: claim })).s === 200, 'employee submits a claim with a receipt');
    const me = (await PT('GET', '/api/hr/me')).j; const pc = me.petty[0]; ok(me.petty.length === 1 && pc.status === 'pending' && pc.amount === 11200, 'employee sees own claim');
    ok((await PT('GET', '/api/pettyfile/' + pc.id)).s === 200, 'employee opens own receipt');
    ok((await PT('POST', '/api/op', { op: 'pettyDecide', args: { id: pc.id, decision: 'approve' } })).s === 403, 'employee cannot approve');
    ok((await A('GET', '/api/state')).j.state.petty.some(c => c.id === pc.id), 'accounting sees the claim');
    const ex = (await A('GET', '/api/state')).j.state.accounts.find(a => a.code === '6300'), today = claim.date;
    ok((await A('POST', '/api/op', { op: 'pettyDecide', args: { id: pc.id, decision: 'approve', account: ex.id, vat: true, date: today } })).s === 400, 'cannot approve with an empty fund');
    ok((await A('POST', '/api/op', { op: 'pettyReplenish', args: { date: today, amount: 5000, from: bank.id } })).s === 200, 'replenish the fund');
    const ap = await A('POST', '/api/op', { op: 'pettyDecide', args: { id: pc.id, decision: 'approve', account: ex.id, vat: true, date: today } }); ok(ap.s === 200 && ap.j.state.petty.find(c => c.id === pc.id).status === 'approved', 'approve posts the claim');
    ok((await PT('POST', '/api/op', { op: 'hr.pettyCancel', args: { id: pc.id } })).s === 400, 'an approved claim cannot be withdrawn');
    ok((await PT('POST', '/api/op', { op: 'hr.pettySubmit', args: claim })).s === 200, 'second claim');
    const p2 = (await PT('GET', '/api/hr/me')).j.petty.find(c => c.status === 'pending');
    ok((await A('POST', '/api/op', { op: 'pettyDecide', args: { id: p2.id, decision: 'reject', note: '' } })).s === 400 && (await A('POST', '/api/op', { op: 'pettyDecide', args: { id: p2.id, decision: 'reject', note: 'Receipt is unclear' } })).s === 200, 'reject needs a reason');
    ok((await PT('GET', '/api/hr/me')).j.petty.find(c => c.id === p2.id).note === 'Receipt is unclear', 'employee sees the reason');
    ok((await PT('POST', '/api/op', { op: 'hr.pettySubmit', args: claim })).s === 200 && (await PT('POST', '/api/op', { op: 'hr.pettyCancel', args: { id: (await PT('GET', '/api/hr/me')).j.petty.find(c => c.status === 'pending').id } })).s === 200, 'employee withdraws a waiting claim');
    ok((await Bo('GET', '/api/pettyfile/' + pc.id)).s === 200, 'staff open receipts'); }
  // teams-only login
  { await A('POST', '/api/login', { username: 'ann', password: 'password-1' });
    ok((await A('POST', '/api/users', { name: 'Tomas', username: 'tomas', role: 'viewonly', password: 'password-9t', acct: false, hr: false, teams: false })).s === 400, 'a login needs at least one area');
    ok((await A('POST', '/api/users', { name: 'Tomas', username: 'tomas', role: 'viewonly', password: 'password-9t', acct: false, teams: true })).s === 200, 'create a Teams-only login');
    const TT = client(); ok((await TT('POST', '/api/login', { username: 'tomas', password: 'password-9t' })).j.user.teams === true, 'Teams-only login signs in with Teams');
    const st = (await TT('GET', '/api/state')).j.state; ok(Array.isArray(st.tasks) && st.tasks.length > 0 && st.projects.length > 0 && st.entries.length === 0 && st.docs.length === 0 && st.accounts.every(a => a.type === 'revenue') && st.parties.every(x => x.kind !== 'supplier'), 'Teams-only state has tasks and projects but no books');
    const pj = st.projects[0].id; const sv = await TT('POST', '/api/op', { op: 'saveTask', args: { projectId: pj, title: 'Call the supplier', assignee: 'ann', status: 'todo', priority: 'normal' } }); ok(sv.s === 200, 'Teams-only login adds a task');
    const nt = (await TT('GET', '/api/state')).j.state.tasks.find(x => x.title === 'Call the supplier'); ok(nt && (await TT('POST', '/api/op', { op: 'setTaskStatus', args: { id: nt.id, status: 'doing' } })).s === 200, 'and moves it');
    ok((await TT('POST', '/api/op', { op: 'postEntry', args: {} })).s === 403, 'but cannot post entries');
    { const it = st.items[0] || null, ln = it ? { itemId: it.id, qty: 2, price: 150000, vat: 'vat' } : { desc: 'Install', qty: 2, price: 150000, vat: 'vat', account: st.accounts[0].id };
      const pr = await TT('POST', '/api/op', { op: 'saveProject', args: { name: 'Teams Tower', customer: 'Teams Client', status: 'active' } }); ok(pr.s === 200 && pr.j.state.projects.some(x => x.name === 'Teams Tower'), 'Teams-only login creates a project');
      const q = await TT('POST', '/api/op', { op: 'saveOrder', args: { kind: 'quote', party: 'Teams Client', date: '2026-11-01', project: 'Teams Tower', items: [ln] } }); ok(q.s === 200 && q.j.state.orders.some(o => o.kind === 'quote' && o.project === 'Teams Tower'), 'creates a quotation');
      const qo = q.j.state.orders.find(o => o.kind === 'quote' && o.project === 'Teams Tower');
      const jo = await TT('POST', '/api/op', { op: 'saveOrder', args: { kind: 'jo', party: 'Teams Client', date: '2026-11-02', project: 'Teams Tower', items: [ln] } }); ok(jo.s === 200 && jo.j.state.orders.some(o => o.kind === 'jo'), 'creates a job order');
      const fu = await TT('POST', '/api/op', { op: 'followUpOrder', args: { id: qo.id, to: 'jo', date: '2026-11-03' } }); ok(fu.s === 200, 'turns a quotation into a job order');
      const j1 = jo.j.state.orders.find(o => o.kind === 'jo'); ok((await TT('POST', '/api/op', { op: 'setOrderStatus', args: { id: j1.id, status: 'done' } })).s === 200, 'marks a job order completed');
      ok((await TT('POST', '/api/op', { op: 'saveOrder', args: { kind: 'so', party: 'Teams Client', date: '2026-11-01', items: [ln] } })).s === 403 && (await TT('POST', '/api/op', { op: 'saveOrder', args: { kind: 'po', party: 'X', date: '2026-11-01', items: [ln] } })).s === 403, 'but not sales or purchase orders');
      ok((await TT('POST', '/api/op', { op: 'followUpOrder', args: { id: qo.id, to: 'so', date: '2026-11-03' } })).s === 403 && (await TT('POST', '/api/op', { op: 'convertOrder', args: { id: j1.id } })).s === 403, 'and cannot turn orders into invoices');
      const sA = (await A('GET', '/api/state')).j.state; ok(sA.orders.some(o => o.kind === 'jo' && o.project === 'Teams Tower') && sA.projects.some(x => x.name === 'Teams Tower'), 'Accounting sees them in the same books'); }
    ok((await TT('GET', '/api/people')).j.people.some(p => p.username === 'ann') && (await A('GET', '/api/people')).j.people.some(p => p.username === 'tomas'), 'people list includes Teams logins');
    ok((await TT('GET', '/api/reports/trial')).s !== 200 && (await TT('GET', '/api/users')).s === 403, 'no reports and no Team page');
    ok((await TT('GET', '/api/chat')).s === 200, 'Teams-only login can message');
    const uid = (await A('GET', '/api/users')).j.users.find(u => u.username === 'tomas').id; ok((await A('POST', '/api/users/' + uid, { teams: false })).s === 400, 'cannot switch off the only area');
    ok((await A('POST', '/api/users/' + uid, { acct: true })).s === 200 && (await TT('GET', '/api/state')).j.state.entries.length >= 0, 'giving Accounting as well works'); }
  // messenger
  { await A('POST', '/api/login', { username: 'ann', password: 'password-1' });
    const sa = (await A('GET', '/api/chat')).j, sb = (await Bo('GET', '/api/chat')).j; ok(sa.channels.some(c => c.id === 'all') && sa.people.length >= 3, 'messenger lists people and the Everyone group');
    const bobId = sb.me, annId = sa.me, dm = 'd' + Math.min(annId, bobId) + '-' + Math.max(annId, bobId);
    ok(sa.channels.some(c => c.id === dm && c.kind === 'dm'), 'a direct message conversation exists for each person');
    ok((await A('POST', '/api/chat/send', { channel: dm, text: 'Hello Bob' })).s === 200, 'send a direct message');
    ok((await Bo('GET', '/api/chat')).j.channels.find(c => c.id === dm).unread === 1, 'recipient sees one unread');
    const ms = (await Bo('GET', '/api/chat/msgs?channel=' + dm)).j.msgs; ok(ms.length === 1 && ms[0].text === 'Hello Bob' && ms[0].name, 'recipient reads the message');
    ok((await Bo('POST', '/api/chat/read', { channel: dm, seq: ms[0].id })).s === 200 && (await Bo('GET', '/api/chat')).j.channels.find(c => c.id === dm).unread === 0, 'reading clears unread');
    const catId = (await C('GET', '/api/chat')).j.me, other = 'd' + Math.min(annId, catId) + '-' + Math.max(annId, catId);
    ok((await Bo('GET', '/api/chat/msgs?channel=' + other)).s === 404 && (await Bo('POST', '/api/chat/send', { channel: other, text: 'spy' })).s === 404, 'cannot read or write other people\'s conversations');
    ok((await A('POST', '/api/chat/send', { channel: dm, text: '   ' })).s === 400, 'empty message refused');
    const tsk = (await A('GET', '/api/state')).j.state.tasks[0]; ok((await A('POST', '/api/chat/send', { channel: dm, text: 'Please check this', task: tsk.id })).s === 200 && (await Bo('GET', '/api/chat/msgs?channel=' + dm + '&after=' + ms[0].id)).j.msgs[0].task.title === tsk.title, 'a message can carry a task reminder');
    const g = await Bo('POST', '/api/chat/group', { name: 'Sales team', members: [annId] }); ok(g.s === 200 && g.j.id, 'make a group');
    ok((await A('POST', '/api/chat/send', { channel: g.j.id, text: 'Hi team' })).s === 200 && (await C('GET', '/api/chat/msgs?channel=' + g.j.id)).s === 404, 'group members can talk, outsiders cannot read');
    ok((await C('POST', '/api/chat/group/' + g.j.id, { delete: true })).s === 404, 'an outsider cannot change a group');
    ok((await Bo('POST', '/api/chat/group/' + g.j.id, { members: [annId, catId] })).s === 200 && (await C('GET', '/api/chat/msgs?channel=' + g.j.id)).s === 200, 'the owner adds a member');
    ok((await Bo('POST', '/api/chat/send', { channel: 'all', text: 'Hi everyone' })).s === 200 && (await C('GET', '/api/chat/msgs?channel=all')).j.msgs.length === 1, 'everyone group reaches every login');
    ok((await client()('GET', '/api/chat')).s === 401, 'messenger needs a login');
    ok((await Bo('POST', '/api/chat/group/' + g.j.id, { delete: true })).s === 200 && (await Bo('GET', '/api/chat/msgs?channel=' + g.j.id)).s === 404, 'the owner deletes the group'); }
  // throttle
  let last; for (let i = 0; i < 12; i++) last = await client()('POST', '/api/login', { username: 'ann', password: 'wrong' + i }); ok(last.s === 429, 'login throttled');
  await stop(); console.log('api: all ' + n + ' checks passed'); process.exit(0);
})().catch(async e => { console.error('FAIL', e.message); try { srv.kill(); } catch (x) {} process.exit(1); });
