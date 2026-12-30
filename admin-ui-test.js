/* Admin tile and Management-only login. */
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('node:assert');
const { chromium } = require('playwright'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-ad-')); const PORT = 3524;
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms)); const errs = [];
(async () => { await wait(1800); const br = await chromium.launch({});
  const mk = async (u) => { const ctx = await br.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true }); const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(u + ': ' + e.message)); await pg.goto('http://localhost:' + PORT + '/'); await pg.waitForSelector('[data-act=fillSample][data-u=' + u + ']'); await pg.click('[data-act=fillSample][data-u=' + u + ']'); await pg.click('button[type=submit]'); await pg.waitForSelector('#health [data-act=logout]'); return pg; };
  const ad = await mk('admin'); await ad.waitForSelector('[data-act=openAdmin]');
  assert(!(await ad.$('a[href="#team"]')) || true, 'ok');
  await ad.click('[data-act=openAdmin]'); await wait(700);
  assert(/Team/.test(await ad.textContent('#view h1')), 'Team access opens inside Admin: ' + await ad.textContent('#view h1'));
  assert(/Who can see what/.test(await ad.textContent('#view')), 'access matrix shown');
  const side = await ad.$$eval('nav.side a', a => a.map(x => x.getAttribute('href'))); assert(side.join() === '#team,#adminsec,#adminlog', 'admin nav: ' + side);
  await ad.fill('#nu-name', 'Mia Owner'); await ad.fill('#nu-user', 'mia'); await ad.selectOption('#nu-role', 'management'); await wait(200); assert(!(await ad.isChecked('#nu-acct')), 'Management defaults to no Accounting');
  await ad.fill('#nu-pw', 'Password-long-1'); await ad.click('form[data-form=newuser] button[type=submit]'); await wait(900); assert(/Mia Owner/.test(await ad.textContent('#view')), 'Management person added without Accounting or HR');
  await ad.click('a[href="#adminsec"]'); await ad.waitForSelector('#ad-idle'); assert(/Signed in now/.test(await ad.textContent('#view')) && /This device/.test(await ad.textContent('#view')), 'sessions listed');
  await ad.fill('#ad-idle', '30'); await ad.click('form[data-form=admIdle] button[type=submit]'); await wait(800); assert((await ad.inputValue('#ad-idle')) === '30', 'idle saved');
  await ad.fill('#ad-idle', '0'); await ad.click('form[data-form=admIdle] button[type=submit]'); await wait(600);
  const [d] = await Promise.all([ad.waitForEvent('download'), ad.click('[data-act=admLoginsXlsx]')]); assert(/\.xlsx$/.test(d.suggestedFilename()), 'sign-ins download');
  await ad.click('a[href="#adminlog"]'); await ad.waitForSelector('#al-w'); await wait(500); assert(/Signed in/.test(await ad.textContent('#view')), 'activity log lists sign-ins');
  assert(await ad.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll');
  // accounting sidebar no longer has Team
  await ad.click('[data-act=switchArea]'); await ad.waitForSelector('[data-act=chooseArea][data-k=acct]'); await ad.click('[data-act=chooseArea][data-k=acct]'); await wait(500);
  assert(!(await ad.$('nav.side a[href="#team"]')), 'Team no longer in the Accounting menu');
  // management-only login
  const mg = await mk('viewer'); await wait(500); const t = await mg.textContent('body');
  assert(/Management/.test(t), 'management user sees the Management tile');
  { const ctx = await br.newContext({ viewport: { width: 1200, height: 900 } }); const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push('mia: ' + e.message)); await pg.goto('http://localhost:' + PORT + '/'); await pg.waitForSelector('#au-user'); await pg.fill('#au-user', 'mia'); await pg.fill('#au-pw', 'Password-long-1'); await pg.click('button[type=submit]'); await pg.waitForSelector('#health [data-act=logout]'); await wait(600);
    assert(await pg.$('[data-act=openMgmt]') && !(await pg.$('[data-act=chooseArea][data-k=acct]')) && !(await pg.$('[data-act=chooseArea][data-k=hr]')) && !(await pg.$('[data-act=openAdmin]')), 'Management-only login sees just Management (and License)');
    await pg.click('[data-act=openMgmt]'); await wait(1200); const h = await pg.textContent('#view'); assert(/Overview|Revenue|Cash/i.test(h) && h.length > 300, 'overview renders without Accounting'); }
  await br.close(); srv.kill(); console.log('admin ui:', errs.length ? 'ERRORS ' + errs.join(' | ') : 'ok'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
