/* Petty cash end to end: employee sends a claim with a receipt, accounting approves it. Run with NODE_PATH=<playwright> node petty-ui-test.js */
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('assert');
const { chromium } = require('playwright'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-pc-')); const PORT = 3492;
const srv = spawn(process.execPath, ['server.js'], { cwd: __dirname, env: { ...process.env, PORT, DATA_DIR: dir, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms)); const errs = [];
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
(async () => { await wait(1500); const br = await chromium.launch(); const ad = await (await br.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  ad.on('pageerror', e => errs.push(e.message)); ad.on('console', m => { if (m.type() === 'error' && !/TUNNEL|403|400/.test(m.text())) errs.push(m.text()); });
  await ad.goto('http://localhost:' + PORT + '/'); await ad.waitForSelector('[data-act=fillSample]'); await ad.click('[data-act=fillSample][data-u=admin]'); await ad.click('[data-form=login] button[type=submit]'); await wait(1500);
  const g = await ad.$('[data-act=chooseArea][data-k=acct]'); if (g) { await g.click(); await wait(600); }
  // set up an employee with a login
  const made = await ad.evaluate(async () => { const H = { 'Content-Type': 'application/json', 'X-Requested-With': 'tcn' };
    const r = await (await fetch('/api/op', { method: 'POST', headers: H, body: JSON.stringify({ op: 'payroll.saveEmployee', args: { name: 'Petty Pat', rateType: 'monthly', monthly: 2000000 } }) })).json(); const e = r.payroll.employees.find(x => x.name === 'Petty Pat');
    const u = await fetch('/api/users', { method: 'POST', headers: H, body: JSON.stringify({ name: 'Pat', username: 'pat', role: 'viewonly', password: 'violet-lantern-4821', acct: false, hr: true, empId: e.id }) }); return u.status; });
  assert(made === 200, 'employee login created ' + made);
  // accounting: fund first
  await ad.evaluate(() => { location.hash = '#petty'; }); await wait(800); assert(/Petty Cash Fund balance/.test(await ad.textContent('#view')), 'petty cash page opens');
  await ad.fill('#pr-amt', '5000'); await ad.selectOption('#pr-from', { index: 1 }); await ad.click('[data-form=ptrep] button[type=submit]'); await wait(1200);
  assert(/5,000\.00/.test(await ad.textContent('#view')), 'fund shows 5,000.00');
  // employee
  const ep = await (await br.newContext({ viewport: { width: 420, height: 900 } })).newPage(); ep.on('pageerror', e => errs.push(e.message));
  await ep.goto('http://localhost:' + PORT + '/'); await ep.waitForSelector('[data-form=login]'); await ep.fill('#au-user', 'pat'); await ep.fill('#au-pw', 'violet-lantern-4821'); await ep.click('[data-form=login] button[type=submit]'); await wait(1800);
  await ep.evaluate(() => { location.hash = '#mypetty'; }); await wait(1000); assert(/New claim/.test(await ep.textContent('#view')), 'claim form shows');
  await ep.click('[data-form=pcclaim] button[type=submit]'); await wait(400); assert(/Attach a photo/.test(await ep.textContent('#view')), 'receipt is required');
  await ep.fill('#pc-vendor', 'National Bookstore'); await ep.fill('#pc-desc', 'Folders for the audit'); await ep.fill('#pc-amt', '1,120.00'); await ep.setInputFiles('#pc-file', { name: 'receipt.png', mimeType: 'image/png', buffer: png });
  await ep.click('[data-form=pcclaim] button[type=submit]'); await wait(1500); const t = await ep.textContent('#view'); assert(/National Bookstore/.test(t) && /Waiting/.test(t), 'claim is listed as waiting: ' + t.slice(-300));
  // accounting approves
  await ad.evaluate(() => { location.hash = '#journal'; }); await wait(300); await ad.evaluate(() => { location.hash = '#petty'; }); await wait(600); await ad.reload(); await wait(1800); const g2 = await ad.$('[data-act=chooseArea][data-k=acct]'); if (g2) { await g2.click(); await wait(600); } await ad.evaluate(() => { location.hash = '#petty'; }); await wait(800);
  assert(/Petty Pat/.test(await ad.textContent('#view')), 'accounting sees the claim');
  await ad.click('[data-act=ptOpen][data-k=approve]'); await wait(300); await ad.click('[data-form=ptdecide] button[type=submit]'); await wait(1500);
  const a = await ad.textContent('#view'); assert(/Approved/.test(a) && /3,880\.00/.test(a), 'approved and fund reduced: ' + a.slice(0, 300));
  await ep.reload(); await wait(1800); await ep.evaluate(() => { location.hash = '#mypetty'; }); await wait(1000); assert(/Approved/.test(await ep.textContent('#view')), 'employee sees it approved');
  await br.close(); srv.kill(); console.log('petty ui:', errs.length ? 'ERRORS ' + errs.join(' | ') : 'ok'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
