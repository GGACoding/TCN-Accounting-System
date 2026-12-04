/* The ? button shows and hides explanatory text. Run with NODE_PATH=<playwright> node help-ui-test.js */
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('assert');
const { chromium } = require('playwright'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-help-')); const PORT = 3490;
const srv = spawn(process.execPath, ['server.js'], { cwd: __dirname, env: { ...process.env, PORT, DATA_DIR: dir, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms)); const errs = [];
(async () => { await wait(1500); const br = await chromium.launch(); const p = await (await br.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:' + PORT + '/'); await p.waitForSelector('[data-act=fillSample]'); await p.click('[data-act=fillSample][data-u=admin]'); await p.click('[data-form=login] button[type=submit]'); await wait(1500);
  const g = await p.$('[data-act=chooseArea][data-k=acct]'); if (g) { await g.click(); await wait(600); }
  await p.evaluate(() => { location.hash = '#contacts'; }); await wait(800);
  const vis = () => p.evaluate(() => [...document.querySelectorAll('#view .help')].some(e => e.offsetParent !== null));
  assert(await p.$('.helpbtn'), 'help button present'); if (process.env.SHOT) await (await p.$('.helpbtn')).screenshot({ path: process.env.SHOT }); assert(!(await vis()), 'help hidden by default');
  await p.click('.helpbtn'); assert(await vis(), 'help shown after click'); assert((await p.getAttribute('.helpbtn', 'aria-pressed')) === 'true');
  await p.evaluate(() => { location.hash = '#journal'; }); await wait(600); assert(await vis(), 'choice kept on another page');
  await p.click('.helpbtn'); assert(!(await vis()), 'hidden again');
  await br.close(); srv.kill(); console.log('help ui:', errs.length ? 'ERRORS ' + errs.join(' | ') : 'ok'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
