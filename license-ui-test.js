/* License tile and 3D card. Run with NODE_PATH=<playwright> node license-ui-test.js */
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('node:assert');
const { chromium } = require('playwright'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-l-')); const PORT = 3497;
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms)); const errs = [];
(async () => { await wait(1500); const br = await chromium.launch();
  const mk = async (u, vp) => { const ctx = await br.newContext({ viewport: vp || { width: 1200, height: 800 } }); const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(u + ': ' + e.message)); await pg.goto('http://localhost:' + PORT + '/'); await pg.waitForSelector('[data-act=fillSample]'); await pg.click(`[data-act=fillSample][data-u=${u}]`); await pg.click('[data-form=login] button[type=submit]'); await wait(1500); return pg; };
  const ang = pg => pg.evaluate(() => getComputedStyle(document.getElementById('lic-card')).getPropertyValue('--ang').trim());
  // admin and viewer see the tile; others do not
  for (const u of ['admin', 'viewer']) { const pg = await mk(u); assert(await pg.$('[data-act=openLicense]'), u + ' sees the License tile'); await pg.close(); }
  for (const u of ['employee', 'hr', 'sales', 'accountant']) { const pg = await mk(u); assert(!(await pg.$('[data-act=openLicense]')), u + ' has no License tile'); assert(!(await pg.evaluate(() => /License/.test(document.getElementById('view').textContent) && !!document.querySelector('.gate-card.lic'))), u + ' no tile'); await pg.close(); }
  const ad = await mk('admin'); await ad.click('[data-act=openLicense]'); await wait(600);
  let t = await ad.textContent('#view');
  assert(/Perpetual license/.test(t) && /TCN Interior Solution, Inc\./.test(t) && /SAS-TCN-0001/.test(t), 'details shown: ' + t.slice(0, 200));
  assert(await ad.$('#lic-card .lic-front') && await ad.$('#lic-card .lic-back'), 'both faces');
  assert((await ang(ad)) === '0deg', 'starts on the front');
  await ad.click('[data-act=licFlip]'); await wait(300); assert((await ang(ad)) === '180deg', 'flip button turns the card');
  const box = await (await ad.$('#lic-stage')).boundingBox();
  await ad.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await ad.mouse.down(); await ad.mouse.move(box.x + box.width / 2 + 200, box.y + box.height / 2, { steps: 6 }); await ad.mouse.up(); await wait(300);
  assert(/^(0|360|180|-180)deg$/.test(await ang(ad)), 'drag snaps to a face: ' + await ang(ad));
  const a0 = await ang(ad); await ad.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await wait(300); assert((await ang(ad)) !== a0, 'a tap turns it over');
  assert(await ad.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll');
  await ad.click('[data-act=licLeave]'); await wait(500); assert(await ad.$('[data-act=openLicense]'), 'Back returns to the tiles');
  await ad.click('[data-act=chooseArea][data-k=acct]'); await wait(700); assert(/Overview/.test(await ad.textContent('#tabs')), 'areas still work');
  const ph = await mk('viewer', { width: 390, height: 844 }); await ph.click('[data-act=openLicense]'); await wait(600);
  assert(await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'phone: no sideways scroll');
  const pb = await (await ph.$('#lic-stage')).boundingBox(); assert(pb.width > 300 && pb.width <= 390, 'phone card width ' + pb.width);
  await br.close(); srv.kill(); console.log('license ui:', errs.length ? 'ERRORS ' + errs.join(' | ') : 'ok'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
