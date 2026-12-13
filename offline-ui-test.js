/* Offline copy screens. Run with NODE_PATH=<playwright> node offline-ui-test.js */
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('node:assert');
const { chromium } = require('playwright'); const dA = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-oa-')), dB = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-ob-')), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-of-'));
const PA = 3501, PB = 3502;
const sA = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: PA, DATA_DIR: dA, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const sB = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: PB, DATA_DIR: dB, HOST: '127.0.0.1', OFFLINE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms)); const errs = [];
(async () => { await wait(1800); const br = await chromium.launch();
  const open = async (port, vp) => { const ctx = await br.newContext({ viewport: vp || { width: 1200, height: 800 }, acceptDownloads: true }); const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(port + ': ' + e.message)); await pg.goto('http://localhost:' + port + '/'); return pg; };
  const sample = async (port, u, vp) => { const pg = await open(port, vp); await pg.waitForSelector('[data-act=fillSample]'); await pg.click('[data-act=fillSample][data-u=' + u + ']'); await pg.click('button[type=submit]'); await pg.waitForSelector('#health [data-act=logout]'); return pg; };
  const toSetup = async pg => { await pg.click('[data-act=chooseArea][data-k=acct]'); await wait(400); await pg.evaluate(() => { location.hash = 'setup'; }); await pg.waitForSelector('#off-card'); await wait(500); };
  const card = pg => pg.textContent('#off-card');

  const A = await sample(PA, 'admin'); await toSetup(A);
  assert(/Take the books offline/.test(await card(A)), 'online card offers to take the books offline');
  await A.click('[data-act=offAsk][data-v=checkout]'); assert(await A.$('.off-ask'), 'asks first');
  const dl1 = A.waitForEvent('download'); await A.click('[data-act=offRun][data-v=checkout]'); const d1 = await dl1; const takeFile = path.join(tmp, 'take.json'); await d1.saveAs(takeFile);
  await A.waitForFunction(() => /Offline session open/.test(document.getElementById('off-card').textContent)); assert(await A.$('#off-banner'), 'banner on the online system');
  assert(JSON.parse(fs.readFileSync(takeFile, 'utf8')).session.kind === 'checkout', 'file downloaded');

  const E = await sample(PA, 'employee'); assert(/read-only/.test(await E.textContent('#off-banner')), 'staff see the read-only banner'); await E.close();
  const L = await open(PA); assert(/Offline session in progress/.test(await L.textContent('#view')), 'login screen warns'); await L.close();

  const C = await open(PB); await C.waitForSelector('#off-load-file', { state: 'attached' }); assert(/Offline copy/.test(await C.textContent('#view')), 'copy asks for the file');
  await C.setInputFiles('#off-load-file', takeFile); await C.waitForSelector('#au-user'); assert(/Offline copy/.test(await C.textContent('#view')), 'copy shows sign in after loading');
  await C.fill('#au-user', 'admin'); await C.fill('#au-pw', 'Sample-Admin-1'); await C.click('button[type=submit]'); await C.waitForSelector('#health [data-act=logout]');
  assert(/Offline copy\./.test(await C.textContent('#off-banner')), 'banner on the copy'); await toSetup(C);
  assert(/Working offline/.test(await card(C)), 'copy card');
  await C.evaluate(async () => { const r = await fetch('/api/op', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'tcn' }, body: JSON.stringify({ op: 'addAccount', args: { code: '9200', name: 'Made offline', type: 'expense' } }) }); if (!r.ok) throw new Error('op failed'); });
  await C.click('[data-act=offAsk][data-v=export]'); const dl2 = C.waitForEvent('download'); await C.click('[data-act=offRun][data-v=export]'); const d2 = await dl2; const retFile = path.join(tmp, 'return.json'); await d2.saveAs(retFile);
  await C.waitForFunction(() => /Returned, read-only/.test(document.getElementById('off-card').textContent)); assert(await C.$('#off-banner.ret'), 'copy is marked returned');

  await A.setInputFiles('#off-in-file', takeFile); await A.waitForSelector('#off-card .err'); assert(/file you took offline/.test(await A.textContent('#off-card .err')), 'wrong file explained');
  await A.setInputFiles('#off-in-file', retFile); await A.waitForSelector('#off-review');
  const rv = await A.textContent('#off-review'); assert(/Accounts/.test(rv) && /Logins/.test(rv) && /\(\+1\)/.test(rv), 'review shows the difference: ' + rv.slice(0, 200));
  await A.click('[data-act=offRun][data-v=confirm]'); await A.waitForFunction(() => /Take the books offline/.test(document.getElementById('off-card').textContent)); await wait(300);
  assert(!(await A.$('#off-banner')), 'banner gone after check-in');
  assert(await A.evaluate(async () => { const j = await (await fetch('/api/state')).json(); return j.state.accounts.some(a => a.code === '9200'); }), 'offline work is online');
  const ph = await sample(PA, 'admin', { width: 390, height: 844 }); await toSetup(ph); await ph.click('[data-act=offAsk][data-v=checkout]');
  assert(await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'phone: no sideways scroll');
  await br.close(); sA.kill(); sB.kill(); console.log('offline ui:', errs.length ? 'ERRORS ' + errs.join(' | ') : 'ok'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); sA.kill(); sB.kill(); process.exit(1); });
