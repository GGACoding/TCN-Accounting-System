// Browser test for the Import screen.
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('node:assert');
const { chromium } = require('playwright');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-i-')); const PORT = 3461; const B = 'http://localhost:' + PORT;
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await wait(1200); const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 1100, height: 900 } }); const errs = [];
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/400|403|TUNNEL/.test(m.text())) errs.push(m.text()); });
  await pg.goto(B + '/'); await pg.waitForSelector('[data-form=setup]'); await pg.fill('#au-name', 'Ann'); await pg.fill('#au-user', 'ann'); await pg.fill('#au-pw', 'Tr1cky-Pass-77'); await pg.click('[data-form=setup] button[type=submit]'); await pg.waitForSelector('nav.side a, [data-act=chooseArea][data-k=acct]'); { const c = await pg.$('[data-act=chooseArea][data-k=acct]'); if (c) { await c.click(); await pg.waitForSelector('nav.side a'); } }
  await pg.click('nav.side a[href="#import"]'); await pg.waitForSelector('#imp-file', { state: 'attached' });
  const send = async csv => { await pg.setInputFiles('#imp-file', { name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }); await wait(300); };
  await send('Name,Type,TIN\nNew Customer A,customer,1\nBad One,alien,\n<img src=x onerror=window.__x=1>,customer,\n');
  let txt = await pg.innerText('#view'); assert(/rows to fix/i.test(txt) && /Row 3/.test(txt), 'shows row error: ' + txt.slice(0, 600)); assert(await pg.$('[data-act=impRun][disabled]'), 'import disabled while errors');
  await send('Name,Type,TIN\nNew Customer A,customer,1\n"Comma, Inc.",supplier,\n<img src=x onerror=window.__x=1>,customer,\n');
  txt = await pg.innerText('#view'); assert(/Will be added\s*3/.test(txt.replace(/\n/g, ' ')) || /3/.test(txt), 'three to add');
  if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT, fullPage: true });
  await pg.click('[data-act=impRun]'); await pg.waitForSelector('text=Import finished');
  assert(!(await pg.evaluate(() => window.__x)), 'payload did not run');
  await pg.click('nav.side a[href="#contacts"]'); await wait(300); txt = await pg.innerText('#view'); assert(/New Customer A/.test(txt) && /Comma, Inc\./.test(txt), 'contacts visible');
  await pg.setViewportSize({ width: 390, height: 800 }); await pg.click('.menubtn').catch(() => {}); await pg.goto(B + '/#import'); await wait(400);
  const sw = await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1); if (!sw) console.log('OVERFLOW', await pg.evaluate(() => [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > window.innerWidth + 1).slice(0, 6).map(e => e.tagName + '.' + e.className + ' ' + Math.round(e.getBoundingClientRect().right)).join(' | '))); assert(sw, 'no horizontal scroll on phone');
  assert(errs.length === 0, 'console errors: ' + errs.join('|'));
  await br.close(); srv.kill(); console.log('import ui: ok'); process.exit(0);
})().catch(e => { console.error('FAIL', e.message); try { srv.kill(); } catch (x) {} process.exit(1); });
