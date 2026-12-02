const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('node:assert');
const { chromium } = require('playwright'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-c-')); const PORT = 3472;
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms)); const errs = [];
(async () => { await wait(1500);
  const br = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  async function login(u, vp, area) { const ctx = await br.newContext({ viewport: vp || { width: 1100, height: 850 }, permissions: ['geolocation', 'camera'], geolocation: { latitude: 14.5995, longitude: 120.9842, accuracy: 15 } }); const pg = await ctx.newPage();
    pg.on('pageerror', e => errs.push(u + ' pageerror: ' + e.message)); pg.on('console', m => { if (m.type() === 'error' && !/TUNNEL|403/.test(m.text())) errs.push(u + ' console: ' + m.text()); });
    await pg.goto('http://localhost:' + PORT + '/'); await pg.waitForSelector('[data-act=fillSample]'); await pg.click(`[data-act=fillSample][data-u=${u}]`); await pg.click('[data-form=login] button[type=submit]'); await wait(1500); if (area) { const g = await pg.$('[data-act=chooseArea][data-k=' + area + ']'); if (g) { await g.click(); await wait(800); } } return pg; }
  // HR: settings + employee photo
  let pg = await login('hr', null, 'hr');
  await pg.click('nav.side a[href="#timeset"]'); await wait(400);
  await pg.selectOption('#ts-loc', 'required'); await pg.selectOption('#ts-ph', 'required'); await pg.click('[data-act=tsHere]'); await wait(800);
  assert(await pg.inputValue('#ts-lat') === '14.5995', 'work site latitude filled from the device'); await pg.click('[data-form=timeset] button[type=submit]'); await wait(800);
  await pg.click('nav.side a[href="#payroll"]'); await wait(400);
  const sub = await pg.$('[data-act=paySub][data-k=employees], a[href="#payroll/employees"]'); if (sub) { await sub.click(); await wait(300); }
  await pg.click('[data-act=editEmp]'); await wait(300);
  const png = path.join(dir, 'face.png'); fs.writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC', 'base64'));
  await pg.setInputFiles('#em-photo', png); await wait(600); assert(await pg.$('img.avatar.big[alt="New photo"]'), 'photo preview shown');
  await pg.click('[data-form=employee] button[type=submit]'); await wait(900); assert(await pg.$('img.avatar[src^="/api/pic/pe-"]'), 'avatar in the employee list');
  const code = await pg.evaluate(() => fetch(document.querySelector('img.avatar[src^="/api/pic/pe-"]').getAttribute('src')).then(r => r.status)); assert(code === 200, 'photo loads');
  await pg.context().close();
  // employee: time in with camera and location
  pg = await login('employee', { width: 400, height: 800 });
  const b = await pg.$('[data-act=hrIn]:not([disabled])'); assert(b, 'time in button'); await b.click(); await pg.waitForSelector('.camov video', { timeout: 8000 }); await wait(1200);
  await pg.click('.camov [data-c=snap]'); await wait(1200);
  assert(!(await pg.$('.camov')), 'camera closes'); const txt = (await pg.textContent('#view')).replace(/\s+/g, ' ');
  assert(/Timed in/.test(txt), 'timed in: ' + txt.slice(0, 200)); assert(await pg.$('#view img.thumb'), 'photo thumbnail shown'); assert(await pg.$('#view a[href^="https://www.openstreetmap.org"]'), 'map link shown');
  assert(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll');
  await pg.context().close(); await br.close(); srv.kill();
  console.log('capture ui:', errs.length ? 'ERRORS ' + errs.join(' | ') : 'ok'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
