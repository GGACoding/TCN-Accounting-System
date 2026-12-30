/* Batch 3: stock count, landed cost, quotation terms and acceptance, year-end checklist. */
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('node:assert');
const { chromium } = require('playwright'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-b3-')); const PORT = 3527;
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms)); const errs = [];
(async () => { await wait(1800); const br = await chromium.launch({}); const ctx = await br.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true }); const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('http://localhost:' + PORT + '/'); await pg.waitForSelector('[data-act=fillSample][data-u=admin]'); await pg.click('[data-act=fillSample][data-u=admin]'); await pg.click('button[type=submit]'); await pg.waitForSelector('#health [data-act=logout]');
  await pg.click('[data-act=switchArea]').catch(() => {}); await pg.waitForSelector('[data-act=chooseArea][data-k=acct]'); await pg.click('[data-act=chooseArea][data-k=acct]'); await wait(400);
  const go = async (t, re) => { await pg.evaluate(x => { location.hash = x; }, t); await wait(700); const h = await pg.textContent('#view h1'); assert(re.test(h), t + ': ' + h); assert(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), t + ' no sideways scroll'); };
  const dl = async sel => { const [d] = await Promise.all([pg.waitForEvent('download'), pg.click(sel)]); assert(/\.xlsx$/.test(d.suggestedFilename()), sel + ' downloads an xlsx'); };
  await go('stockcount', /Stock count/); const ci = await pg.$('input[data-bind^="sc.counts."]'); await ci.fill('1'); await wait(300); assert(/differ/.test(await pg.textContent('#view')), 'difference shown');
  const acc = await pg.$eval('#sc-a', e => e.value); if (!acc) { const v = await pg.$$eval('#sc-a option', o => o.map(x => x.value).filter(Boolean)); await pg.selectOption('#sc-a', v[0]); }
  await pg.click('[data-act=scPost]'); await wait(800); assert(/Last count posted/.test(await pg.textContent('#view')), 'count posted');
  await dl('[data-act=scXlsx]');
  await go('yearend', /Year-end close/); assert(/Close the books/.test(await pg.textContent('#view')), 'checklist'); await pg.click('#ye-bank'); await wait(900); await go('yearend', /Year-end close/); assert(await pg.isChecked('#ye-bank'), 'tick kept');
  await go('quotes', /Quotation/); await pg.click('[data-act=qtEdit]'); await pg.fill('#qt-d', '30'); await pg.fill('#qt-t', '50% down payment'); await pg.click('form[data-form=qtSave] button[type=submit]'); await wait(600); assert(/50% down payment/.test(await pg.textContent('#view')), 'terms saved');
  const q = await pg.$('[data-act=qaOpen]'); if (q) { await q.click(); await wait(300); await pg.fill('#qa-b', 'Ms Reyes'); await pg.click('form[data-form=qaSave] button[type=submit]'); await wait(600); assert(/Accepted .* by Ms Reyes/.test(await pg.textContent('#view')), 'acceptance recorded'); } else console.log('(no open quote in sample)');
  await br.close(); srv.kill(); console.log('batch3 ui:', errs.length ? 'ERRORS ' + errs.join(' | ') : 'ok'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
