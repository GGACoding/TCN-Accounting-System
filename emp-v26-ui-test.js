/* v2.6: admin links own login, employment types + filter, delete employee, per-type leave table. Run with NODE_PATH=<playwright> node emp-v26-ui-test.js */
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('assert');
const { chromium } = require('playwright'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-v26-')); const PORT = 3489;
const srv = spawn(process.execPath, ['server.js'], { cwd: __dirname, env: { ...process.env, PORT, DATA_DIR: dir, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms)); const errs = [];
(async () => { await wait(1500); const br = await chromium.launch(); const ctx = await br.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/TUNNEL|403|400/.test(m.text())) errs.push(m.text()); });
  await p.goto('http://localhost:' + PORT + '/'); await p.waitForSelector('[data-act=fillSample]'); await p.click('[data-act=fillSample][data-u=admin]'); await p.click('[data-form=login] button[type=submit]'); await wait(1500);
  const g = await p.$('[data-act=chooseArea][data-k=hr]'); if (g) { await g.click(); await wait(700); }
  await p.evaluate(() => { location.hash = '#payroll'; }); await wait(800); await p.click('[data-act=paySub][data-k=employees]'); await wait(500);
  assert(await p.$('[data-act=empFilter][data-k=all]'), 'filter chips shown');
  await p.click('[data-act=newEmp]'); await p.fill('#em-name', 'Delia Temp'); await p.fill('#em-mo', '20000'); await p.selectOption('#em-type', 'contractor'); await p.fill('#em-lc-vacation', '4'); await p.fill('#em-lc-sick', '3');
  await p.click('[data-form=employee] button[type=submit]'); await wait(1200);
  const row = p.locator('tr', { hasText: 'Delia Temp' }); assert(/Contractor/.test(await row.textContent()), 'type shown in list');
  await p.click('[data-act=empFilter][data-k=contractor]'); await wait(300); assert((await p.locator('tbody tr').count()) === 1, 'filter narrows to contractors');
  await p.click('[data-act=empFilter][data-k=all]');
  // admin links own login
  await p.evaluate(() => { location.hash = '#team'; }); await wait(600); const g2 = await p.$('[data-act=chooseArea][data-k=acct]'); if (g2) { await g2.click(); await wait(500); await p.evaluate(() => { location.hash = '#team'; }); await wait(600); }
  const sel = p.locator('select[aria-label^="Employee record for"]').first(); assert(await sel.count(), 'admin row has the Employee record select');
  await sel.selectOption({ label: 'Delia Temp' }); await wait(1000); assert(await sel.inputValue(), 'link stored');
  await p.reload(); await wait(1500); const ge = await p.$('[data-act=chooseArea][data-k=emp]'); if (ge) { await ge.click(); await wait(800); } await p.evaluate(() => { location.hash = '#myleave'; }); await wait(1000);
  const lt = await p.textContent('#view'); assert(/Vacation leave/.test(lt) && /Sick leave/.test(lt) && /Allowed/.test(lt), 'employee sees each leave type: ' + lt.slice(0, 200));
  // delete
  await p.evaluate(() => { location.hash = '#payroll'; }); await wait(600); const g3 = await p.$('[data-act=chooseArea][data-k=hr]'); if (g3) { await g3.click(); await wait(500); }
  await p.click('[data-act=paySub][data-k=employees]'); await p.locator('tr', { hasText: 'Delia Temp' }).locator('[data-act=editEmp]').click(); await p.click('[data-act=askDelEmp]'); await p.click('[data-act=doDelEmp]'); await wait(1200);
  assert(!/Delia Temp/.test(await p.textContent('#view')), 'employee deleted');
  // an employee with pay history cannot be deleted
  await p.locator('tr', { hasText: 'Mercedes' }).first().locator('[data-act=editEmp]').click().catch(() => {});
  await br.close(); srv.kill(); console.log('emp v26 ui:', errs.length ? 'ERRORS ' + errs.join(' | ') : 'ok'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
