/* v3.17: forecast plan and pay bills. */
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('node:assert');
const { chromium } = require('playwright'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-b5-')); const PORT = 3529;
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms)); const errs = [];
(async () => { await wait(1800); const br = await chromium.launch({}); const ctx = await br.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true }); const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('http://localhost:' + PORT + '/'); await pg.waitForSelector('[data-act=fillSample][data-u=admin]'); await pg.click('[data-act=fillSample][data-u=admin]'); await pg.click('button[type=submit]'); await pg.waitForSelector('#health [data-act=logout]');
  await pg.click('[data-act=switchArea]').catch(() => {}); await pg.waitForSelector('[data-act=chooseArea][data-k=acct]'); await pg.click('[data-act=chooseArea][data-k=acct]'); await wait(400);
  const go = async (t, re) => { await pg.evaluate(x => { location.hash = x; }, t); await wait(700); const h = await pg.textContent('#view h1'); assert(re.test(h), t + ': ' + h); assert(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), t + ' no sideways scroll'); };


  await go('paybills', /Pay bills/); const boxes = await pg.$$('[data-act=pbTick]'); assert(boxes.length, 'has unpaid bills in sample'); await boxes[0].click(); await wait(400);
  const before = await pg.evaluate(() => S.docs.filter(d => d.kind === 'bill' && !d.void && docBalance(d) > 0).length);
  await pg.click('[data-act=pbPay]'); await wait(1500); const after = await pg.evaluate(() => S.docs.filter(d => d.kind === 'bill' && !d.void && docBalance(d) > 0).length); assert(after < before, 'bills paid: ' + before + ' -> ' + after);
  const a = await pg.evaluate(() => cashForecast(S, today).totalOut); await pg.evaluate(() => op('saveForecastPlan', { payroll: 5000000, payDays: [15, 30], taxes: true }, 'x')); await wait(500);
  const b = await pg.evaluate(() => cashForecast(S, today).totalOut); assert(b > a + 4000000, 'payroll added to forecast ' + a + ' -> ' + b);
  await go('management', /./).catch(() => {}); 
  await br.close(); srv.kill(); console.log('v317 ui:', errs.length ? 'ERRORS ' + errs.join(' | ') : 'ok'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
