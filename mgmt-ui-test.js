/* Management area. Run with NODE_PATH=<playwright> node mgmt-ui-test.js */
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('node:assert');
const { chromium } = require('playwright'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-m-')); const PORT = 3521;
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms)); const errs = [];
(async () => { await wait(1800); const br = await chromium.launch();
  const mk = async (u, vp) => { const ctx = await br.newContext({ viewport: vp || { width: 1200, height: 900 }, acceptDownloads: true }); const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(u + ': ' + e.message)); await pg.goto('http://localhost:' + PORT + '/'); await pg.waitForSelector('[data-act=fillSample]'); await pg.click('[data-act=fillSample][data-u=' + u + ']'); await pg.click('button[type=submit]'); await pg.waitForSelector('#health [data-act=logout]'); return pg; };
  const op = (pg, o, a) => pg.evaluate(async ([o, a]) => { const r = await fetch('/api/op', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'tcn' }, body: JSON.stringify({ op: o, args: a }) }); if (!r.ok) throw new Error(o + ' ' + r.status); return r.json(); }, [o, a]);
  for (const u of ['admin', 'viewer']) { const pg = await mk(u); assert(await pg.$('[data-act=openMgmt]'), u + ' sees the Management tile'); await pg.close(); }
  for (const u of ['employee', 'hr', 'sales', 'accountant']) { const pg = await mk(u); assert(!(await pg.$('[data-act=openMgmt]')), u + ' has no Management tile'); await pg.close(); }

  const ad = await mk('admin');
  const st = await ad.evaluate(async () => (await (await fetch('/api/state')).json()).state); const pj = st.projects.find(p => p.customer === 'Northpoint Co-working');
  await op(ad, 'setBudget', { project: pj.name, revenue: 100000000, cost: 20000000, note: '' });
  await op(ad, 'saveTask', { projectId: pj.id, title: 'UI check task', assignee: 'sales', start: '2026-12-01', due: '2026-12-09' });
  await ad.reload(); await ad.waitForSelector('[data-act=openMgmt]'); await ad.click('[data-act=openMgmt]'); await ad.waitForSelector('#view h1');
  await wait(800); let t = await ad.textContent('#view');
  for (const w of ['Management overview', 'How are we doing', 'in cash and bank today', 'Cash and bank', 'Customers owe us']) assert(t.includes(w), 'simple page shows ' + w);
  for (const w of ['Budget against actual', 'Profit and loss', 'Latest team activity']) assert(!t.includes(w), 'simple page hides ' + w);
  assert((await ad.$$('#view .stats .stat')).length === 4, 'four headline figures by default');
  // every card is one sentence until opened
  await ad.click('[data-act=mgEdit]'); await ad.click('[data-act=mgPreset][data-v=all]'); await wait(600); t = await ad.textContent('#view');
  for (const w of ['Budget against actual', 'Profit and loss', 'Money in and out', 'Who owes what', 'Team and projects', 'Open orders', 'Latest team activity', 'Sales this month', 'Profit this month']) assert(t.includes(w), 'everything page shows ' + w);
  assert(!(await ad.$('#view .tblbox')), 'details stay folded until asked for');
  await ad.waitForFunction(() => /UI check task/.test(document.querySelector('#view').textContent)); 
  await ad.click('[data-act=mgOpen][data-v=budget]'); await wait(300); assert(/BGC Co-working Fit-out/.test(await ad.textContent('#view .tblbox')) && await ad.$('#view .mg-bar'), 'budget row with a bar once opened');
  await ad.click('[data-act=mgOpen][data-v=activity]'); await wait(300); assert(/Task "UI check task" created, assigned to Sales/.test(await ad.textContent('#view')) && /by\s*Administrator/.test(await ad.textContent('#view')), 'opened activity shows the task and who');
  await ad.click('[data-act=mgEdit]'); await wait(300);
  assert(await ad.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'overview: no sideways scroll');
  assert(/Client activity/.test(await ad.textContent('#tabs')), 'area menu has Client activity');

  // customize: only the cash figure, saved for this login
  await ad.click('[data-act=mgEdit]'); await ad.waitForSelector('.mg-custom'); await ad.click('[data-act=mgPreset][data-v=simple]');
  for (const id of ['summary', 'ar', 'ap', 'net', 'alerts']) await ad.click('.mg-wrap [data-act=mgToggle][data-v=' + id + '], .mg-tile [data-act=mgToggle][data-v=' + id + ']');
  await wait(400); t = await ad.textContent('#view');
  assert(/Cash and bank/.test(t) && !/Budget against actual<|Profit and loss<|Latest team activity</.test(await ad.innerHTML('#view .panel:not(.mg-custom)')) && true, 'only the cash card remains');
  assert((await ad.$$('#view .stats .stat')).length === 1, 'one figure shown');
  await ad.click('.mg-custom [data-act=mgToggle][data-v=pnl]'); await wait(300); assert(/Profit and loss/.test(await ad.textContent('#view')), 'adding a card shows it');
  await ad.click('[data-act=mgMove][data-v=pnl][data-d="-1"]'); await wait(300);
  assert(await ad.evaluate(() => { const a = [...document.querySelectorAll('#view > .panel:not(.mg-custom), #view > .mg-wrap')].map(x => x.textContent); return /Cash and bank/.test(a[1] || '') && /Profit and loss/.test(a[0] || ''); }), 'moving up reorders');
  await ad.click('[data-act=mgEdit]');
  await ad.reload(); await ad.waitForSelector('#view h1'); await wait(800); if (!/Management overview/.test(await ad.textContent('#view'))) { await ad.click('[data-act=openMgmt]'); await ad.waitForSelector('#view h1'); await wait(800); }
  assert(/Profit and loss/.test(await ad.textContent('#view')) && !/Budget against actual/.test(await ad.textContent('#view')), 'layout survives a reload (saved on the server)');
  const bad = await ad.evaluate(async () => (await fetch('/api/mgmt/layout', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ layout: ['<script>'] }) })).status);
  assert(bad === 400, 'bad layout refused: ' + bad);
  await ad.click('[data-act=mgEdit]'); await ad.click('[data-act=mgPreset][data-v=all]'); await ad.click('[data-act=mgEdit]'); await wait(400);
  assert(/Budget against actual/.test(await ad.textContent('#view')) && /Team and projects/.test(await ad.textContent('#view')), 'the Everything page shows every card');

  await ad.click('#tabs a[href="#mgact"]'); await ad.waitForSelector('#mg-list .mg-ev'); await wait(300);
  assert((await ad.$$('#mg-list .mg-ev')).length > 3, 'all clients timeline');
  await ad.selectOption('#mg-client', { label: /Northpoint/.test(await ad.textContent('#mg-client')) ? (await ad.$$eval('#mg-client option', o => o.find(x => /Northpoint/.test(x.textContent)).textContent)) : '' }); await wait(700);
  const heads = await ad.textContent('#mg-list h2'); assert(/Northpoint/.test(heads), 'client heading: ' + heads);
  assert(/UI check task/.test(await ad.textContent('#mg-list')), 'client timeline has the new task');
  assert(await ad.$$eval('#mg-list .mg-m', l => l.every(x => !/Santos/.test(x.textContent))), 'only that client');
  await ad.click('[data-act=mgKinds][data-v=task]'); await wait(700);
  assert(await ad.$$eval('#mg-list .mg-ev', l => l.length > 0 && l.every(x => x.classList.contains('k-task'))), 'type filter: tasks only');
  await ad.click('[data-act=mgKinds][data-v=""]'); await wait(600);
  await ad.selectOption('#mg-user', 'Administrator'); await wait(700); assert(await ad.$$eval('#mg-list .mg-m', l => l.length > 0 && l.every(x => /Administrator/.test(x.textContent))), 'person filter');
  await ad.selectOption('#mg-user', ''); await wait(500);
  await ad.fill('#mg-find', 'zzzznothing'); assert(await ad.$$eval('#mg-list .mg-ev', l => l.every(x => x.hidden)), 'find hides non-matching rows'); await ad.fill('#mg-find', 'UI check'); assert(await ad.$$eval('#mg-list .mg-ev:not([hidden])', l => l.length >= 1), 'find keeps matching rows'); await ad.fill('#mg-find', '');
  const dl = ad.waitForEvent('download'); await ad.click('[data-act=mgCsv]'); const d = await dl; assert(/client-activity/.test(d.suggestedFilename()), 'CSV download');
  assert(await ad.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'activity: no sideways scroll');
  await ad.click('#health [data-act=chooseArea], [data-act=switchArea]').catch(() => {});

  const vw = await mk('viewer'); await vw.click('[data-act=openMgmt]'); await vw.waitForSelector('#view h1'); await wait(500); assert(/Management overview/.test(await vw.textContent('#view')), 'owner/auditor can open it');
  const ph = await mk('admin', { width: 390, height: 844 }); await ph.click('[data-act=openMgmt]'); await ph.waitForSelector('#view h1'); await wait(700);
  assert(await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'phone overview: no sideways scroll');
  await ph.evaluate(() => { location.hash = 'mgact'; }); await ph.waitForSelector('#mg-list .mg-ev'); await wait(300);
  assert(await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'phone activity: no sideways scroll');
  await br.close(); srv.kill(); console.log('mgmt ui:', errs.length ? 'ERRORS ' + errs.join(' | ') : 'ok'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
