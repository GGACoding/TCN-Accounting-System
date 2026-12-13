/* Module access on the Team page and menus. Run with NODE_PATH=<playwright> node mgmt-ui-test.js */
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('node:assert');
const { chromium } = require('playwright'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-mod-')); const PORT = 3523;
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms)); const errs = [];
(async () => { await wait(1800); const br = await chromium.launch();
  const mk = async (u, vp) => { const ctx = await br.newContext({ viewport: vp || { width: 1200, height: 900 }, acceptDownloads: true }); const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(u + ': ' + e.message)); await pg.goto('http://localhost:' + PORT + '/'); await pg.waitForSelector('[data-act=fillSample]'); await pg.click('[data-act=fillSample][data-u=' + u + ']'); await pg.click('button[type=submit]'); await pg.waitForSelector('#health [data-act=logout]'); return pg; };
  const op = (pg, o, a) => pg.evaluate(async ([o, a]) => { const r = await fetch('/api/op', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'tcn' }, body: JSON.stringify({ op: o, args: a }) }); if (!r.ok) throw new Error(o + ' ' + r.status); return r.json(); }, [o, a]);

  const ad = await mk('admin');
  if (await ad.$('[data-act=chooseArea][data-k=acct]')) { await ad.click('[data-act=chooseArea][data-k=acct]'); await wait(300); }
  await ad.evaluate(() => go('team')); await ad.waitForSelector('select[data-change=userModMode]'); await wait(300);
  const sel = 'select[aria-label="Accountant Accounting modules"], select[aria-label*="Accounting modules"]';
  const labels = await ad.$$eval('select[data-change=userModMode]', els => els.map(e => e.getAttribute('aria-label')));
  assert(labels.some(l => /Accounting modules/.test(l)), 'Team page has Accounting module pickers: ' + labels.join('|'));
  const acc = labels.find(l => /^Accountant|^Sample Accountant|Account/.test(l) && /Accounting modules/.test(l)); const accSel = 'select[aria-label="' + acc + '"]';
  await ad.selectOption(accSel, 'some'); await ad.waitForSelector('input[data-change=userMod][aria-label^="Sales"]'); await wait(300);
  assert(await ad.isChecked('input[data-change=userMod][aria-label^="Sales"]'), 'starts with Sales only');
  await ad.check('input[data-change=userMod][aria-label^="Purchases"]'); await wait(500);
  await ad.uncheck('input[data-change=userMod][aria-label^="Sales"]'); await wait(500);
  // last-but-one removal is fine; removing the final module is refused
  await ad.click('input[data-change=userMod][aria-label^="Purchases"]'); await wait(500);
  assert(await ad.isChecked('input[data-change=userMod][aria-label^="Purchases"]'), 'cannot untick the last module');
  await ad.check('input[data-change=userMod][aria-label^="Sales"]'); await wait(500);

  const ac = await mk('accountant'); await wait(500);
  if (await ac.$('[data-act=chooseArea][data-k=acct]')) { await ac.click('[data-act=chooseArea][data-k=acct]'); await wait(300); }
  const tabs = (await ac.$$eval('#tabs a', as => as.map(a => a.textContent.trim()))).join('|');
  assert(/Sales/.test(tabs) && /Purchases/.test(tabs) && !/Journal|Reports|Bank|Inventory|Assets|Ledger/i.test(tabs), 'menu shows only Sales and Purchases: ' + tabs);
  assert(!(await ac.$('[data-act=chooseArea][data-k=teams]')), 'no Teams tile for a limited accountant');
  for (const h of ['#reports', '#journal', '#bank']) { await ac.evaluate(x => { location.hash = x; }, h); await wait(300); }
  await ac.evaluate(() => go('journal')); await wait(400);
  assert(/Sales|Purchases/.test(await ac.textContent('#tabs a[aria-current]')), 'a hidden module falls back to an allowed one');
  await ac.evaluate(() => go('sales')); await wait(500);
  assert(!/undefined|NaN/.test(await ac.textContent('#view')), 'sales page renders for a limited login');
  await ac.evaluate(() => go('purchases')); await wait(500);
  assert(!/undefined|NaN/.test(await ac.textContent('#view')), 'purchases page renders for a limited login');

  await ad.selectOption(accSel, 'all'); await wait(500);
  await ac.reload(); await wait(700); if (await ac.$('[data-act=chooseArea][data-k=acct]')) { await ac.click('[data-act=chooseArea][data-k=acct]'); await wait(300); }
  assert(/Journal/.test(await ac.textContent('#tabs')), 'all modules again after resetting');
  assert(!errs.length, 'page errors: ' + errs.join(' | '));
  console.log('modules ui: ok'); await br.close(); srv.kill();
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
