/* A Teams-only login, made from the Team page: sees only the tracker and Messages. Run with NODE_PATH=<playwright> node teams-only-ui-test.js */
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('assert');
const { chromium } = require('playwright'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-to-')); const PORT = 3488, SHOTS = process.env.SHOTS || '';
const srv = spawn(process.execPath, ['server.js'], { cwd: __dirname, env: { ...process.env, PORT, DATA_DIR: dir, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms)); const errs = [];
(async () => { await wait(1500); const br = await chromium.launch();
  const ctx = await br.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5 }); const ad = await ctx.newPage(); ad.on('pageerror', e => errs.push(e.message)); ad.on('console', m => { if (m.type() === 'error' && !/TUNNEL|403|400/.test(m.text())) errs.push(m.text()); });
  await ad.goto('http://localhost:' + PORT + '/'); await ad.waitForSelector('[data-act=fillSample]'); await ad.click('[data-act=fillSample][data-u=admin]'); await ad.click('[data-form=login] button[type=submit]'); await wait(1500);
  const g = await ad.$('[data-act=chooseArea][data-k=acct]'); if (g) { await g.click(); await wait(700); }
  await ad.evaluate(() => { location.hash = '#team'; }); await wait(800);
  await ad.fill('#nu-name', 'Tomas Reyes'); await ad.fill('#nu-user', 'tomas'); await ad.fill('#nu-pw', 'violet-lantern-4821'); await ad.selectOption('#nu-role', 'sales'); await new Promise(r => setTimeout(r, 300));
  if (SHOTS) { await ad.evaluate(() => document.getElementById('nu-name').scrollIntoView({ block: 'center' })); await wait(300); await ad.screenshot({ path: SHOTS + 'u-teams-form.jpg', type: 'jpeg', quality: 92 }); }
  await ad.click('[data-form=newuser] button[type=submit]'); await wait(1200); console.log('err:', await ad.locator('[data-form=newuser] .err').allTextContents()); assert(/Tomas Reyes/.test(await ad.textContent('#view')), 'person added');
  const row = ad.locator('tr', { hasText: 'Tomas Reyes' }); assert(await row.locator('input[aria-label^="Teams access"]').isChecked() && !(await row.locator('input[aria-label^="Accounting access"]').isChecked()), 'Teams ticked, Accounting not');
  const c2 = await br.newContext({ viewport: { width: 1280, height: 800 } }); const tp = await c2.newPage(); tp.on('pageerror', e => errs.push(e.message));
  await tp.goto('http://localhost:' + PORT + '/'); await tp.waitForSelector('[data-form=login]'); await tp.fill('#au-user', 'tomas'); await tp.fill('#au-pw', 'violet-lantern-4821'); await tp.click('[data-form=login] button[type=submit]'); await wait(1800);
  assert(/Project tracker/.test(await tp.textContent('#view')), 'goes straight to the tracker'); const nav = await tp.textContent('nav.side, .side'); assert(!/Sales|Journal|Reports|Payroll|Customers/.test(nav) && /Quotations/.test(nav) && /Job orders/.test(nav) && /Projects and jobs/.test(nav), 'menu has the tracker, projects, quotations and job orders only: ' + nav);
  await tp.click('.tk-pcard'); await wait(500); assert(await tp.$('[data-act=tkNew]'), 'can add tasks'); assert(await tp.$('[data-act=openChat]'), 'has Messages');
  await tp.click('nav.side a[href="#quotes"]'); await wait(500); assert(await tp.$('[data-act=toggleD][data-kind=quote]'), 'can start a quotation'); await tp.click('[data-act=toggleD][data-kind=quote]'); await wait(400); assert(await tp.$('#df-party'), 'quotation form opens');
  await tp.fill('#df-party', 'Walk-in Client'); await tp.fill('#df-ds0', 'Partition wall'); await tp.fill('#df-q0', '2'); await tp.fill('#df-p0', '1500'); if (await tp.$('#df-ac0')) await tp.selectOption('#df-ac0', { index: 1 }); await tp.click('[data-form=doc] button[type=submit]'); await wait(1200);
  assert(/Walk-in Client/.test(await tp.textContent('#view')), 'quotation saved: ' + (await tp.locator('[data-form=doc] .err').allTextContents()).join('|'));
  await tp.click('nav.side a[href="#jobs"]'); await wait(500); assert(await tp.$('[data-act=toggleD][data-kind=jo]'), 'can start a job order'); await tp.click('[data-act=toggleD][data-kind=jo]'); await wait(400);
  await tp.fill('#df-party', 'Walk-in Client'); await tp.fill('#df-ds0', 'Install wall'); await tp.fill('#df-q0', '1'); await tp.fill('#df-p0', '3000'); if (await tp.$('#df-ac0')) await tp.selectOption('#df-ac0', { index: 1 }); await tp.click('[data-form=doc] button[type=submit]'); await wait(1200);
  assert(/Walk-in Client/.test(await tp.textContent('#view')), 'job order saved: ' + (await tp.locator('[data-form=doc] .err').allTextContents()).join('|'));
  await tp.click('nav.side a[href="#projects"]'); await wait(500); assert(await tp.$('[data-act=newProj]'), 'can create a project');
  await tp.goto('http://localhost:' + PORT + '/#journal'); await wait(800); assert(!/Journal entry/.test(await tp.textContent('#view')), 'cannot open the journal');
  await br.close(); srv.kill(); console.log('teams-only ui:', errs.length ? 'ERRORS ' + errs.join(' | ') : 'ok'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
