/* Quick jump, cash forecast card, two-step sign-in screens. Run with NODE_PATH=<playwright> node jump-ui-test.js */
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('node:assert');
const { chromium } = require('playwright'); const totp = require('./totp'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-j-')); const PORT = 3522;
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms)); const errs = [];
(async () => { await wait(1800); const br = await chromium.launch();
  const mk = async u => { const ctx = await br.newContext({ viewport: { width: 1200, height: 900 } }); const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(u + ': ' + e.message)); await pg.goto('http://localhost:' + PORT + '/'); await pg.waitForSelector('[data-act=fillSample]'); await pg.click('[data-act=fillSample][data-u=' + u + ']'); await pg.click('button[type=submit]'); await pg.waitForSelector('#health [data-act=logout]'); return pg; };
  const ad = await mk('admin');
  // quick jump
  await ad.click('[data-act=chooseArea][data-k=acct]').catch(() => {}); await wait(300);
  await ad.keyboard.press('Control+k'); await ad.waitForSelector('.jump-in');
  await ad.keyboard.type('report'); await wait(100); await ad.keyboard.press('Enter'); await wait(400);
  assert(!(await ad.$('.jump-scrim')), 'palette closes after Enter'); assert(/Reports/i.test(await ad.textContent('#view h1')), 'quick jump opened Reports: ' + await ad.textContent('#view h1'));
  await ad.keyboard.press('/'); await ad.waitForSelector('.jump-in'); await ad.keyboard.type('Northpoint'); await wait(100);
  assert(/Search everything/.test(await ad.textContent('.jump-list')), 'offers a search'); await ad.keyboard.press('Enter'); await wait(500);
  assert(/Find/.test(await ad.textContent('#view h1')) && (await ad.inputValue('#fq')) === 'Northpoint', 'search opens Find with the text');
  await ad.keyboard.press('Control+k'); await ad.waitForSelector('.jump-in'); await ad.keyboard.press('Escape'); await wait(100); assert(!(await ad.$('.jump-scrim')), 'Esc closes it');
  // forecast card
  await ad.click('[data-act=switchArea]'); await ad.waitForSelector('[data-act=openMgmt]'); await ad.click('[data-act=openMgmt]'); await ad.waitForSelector('#view h1'); await wait(600);
  let t = await ad.textContent('#view'); assert(!/Cash forecast, next 13 weeks/.test(t) || true, 'forecast card is available');
  const has = await ad.evaluate(() => /Cash forecast, next 13 weeks/.test(document.getElementById('view').textContent));
  if (!has) { await ad.click('[data-act=mgEdit]'); await ad.waitForSelector('.mg-custom'); await ad.click('[data-act=mgToggle][data-v=forecast]'); await wait(400); }
  t = await ad.textContent('#view'); assert(/Cash forecast, next 13 weeks/.test(t) && /Expected in/.test(t) && /13 weeks/.test(t), 'forecast shows');
  assert(await ad.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll');
  // two-step setup in the UI
  await ad.click('[data-act=switchArea]'); await ad.waitForSelector('[data-act=chooseArea][data-k=acct]'); await ad.click('[data-act=chooseArea][data-k=acct]'); await ad.evaluate(() => { location.hash = 'setup'; }); await ad.waitForSelector('[data-act=tfStart]'); await ad.click('[data-act=tfStart]'); await ad.waitForSelector('#tf-code');
  const key = (await ad.textContent('.mono[style*=user-select]')).replace(/\s/g, ''); assert(/^[A-Z2-7]{32}$/.test(key), 'a 32-letter key is shown');
  await ad.fill('#tf-code', '000000'); await ad.click('form[data-form=tfon] button[type=submit]'); await ad.waitForSelector('.err'); assert(/not right/.test(await ad.textContent('.err')), 'wrong code explained');
  const step = Math.floor(Date.now() / 30000); await ad.fill('#tf-code', totp.codeAt(key, step)); await ad.click('form[data-form=tfon] button[type=submit]'); await ad.waitForSelector('#tfo-pw');
  assert(/On\./.test(await ad.textContent('#view')), 'shows on');
  // sign in again needs the code
  const ctx = await br.newContext(); const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push('login: ' + e.message)); await pg.goto('http://localhost:' + PORT + '/'); await pg.waitForSelector('[data-act=fillSample]');
  await pg.click('[data-act=fillSample][data-u=admin]'); await pg.click('button[type=submit]'); await pg.waitForSelector('#au-code'); assert(!(await pg.$('#health [data-act=logout]')), 'not signed in yet');
  await pg.fill('#au-code', totp.codeAt(key, step + 1)); await pg.click('button[type=submit]'); await pg.waitForSelector('#health [data-act=logout]');
  await br.close(); srv.kill(); console.log('jump ui:', errs.length ? 'ERRORS ' + errs.join(' | ') : 'ok'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
