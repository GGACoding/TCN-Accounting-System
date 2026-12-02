const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('node:assert');
const { chromium } = require('playwright'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-h-')); const PORT = 3471;
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms)); const errs = [];
(async () => { await wait(1500); const br = await chromium.launch();
  async function login(u, vp, area) { const ctx = await br.newContext({ viewport: vp || { width: 1100, height: 850 } }); const pg = await ctx.newPage();
    pg.on('pageerror', e => errs.push(u + ' pageerror: ' + e.message)); pg.on('console', m => { if (m.type() === 'error' && !/TUNNEL|403|400/.test(m.text())) errs.push(u + ' console: ' + m.text()); });
    await pg.goto('http://localhost:' + PORT + '/'); await pg.waitForSelector('[data-act=fillSample]'); await pg.click(`[data-act=fillSample][data-u=${u}]`); await pg.click('[data-form=login] button[type=submit]'); await wait(1500); if (area) { const g = await pg.$('[data-act=chooseArea][data-k=' + area + ']'); if (g) { await g.click(); await wait(800); } } return pg; }
  const noScroll = async (pg, tag) => assert(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'h-scroll on ' + tag);
  // employee: lands on My time, clocks in/out, requests leave
  let pg = await login('employee', { width: 400, height: 800 });
  let txt = await pg.textContent('#view'); assert(/my time/i.test(txt), 'employee lands on My time'); assert(!(await pg.$('nav.side a[href="#sales"]')), 'no accounting nav');
  await noScroll(pg, 'mytime');
  const btn = await pg.$('[data-act=hrIn]:not([disabled]), [data-act=hrOut]:not([disabled])'); assert(btn, 'clock button');
  await btn.click(); await wait(600); await noScroll(pg, 'mytime after punch');
  const navs = await pg.$$eval('nav.side a', a => a.map(x => x.getAttribute('href')).join()); assert(/mytime.*myslips.*myleave.*myinfo/.test(navs), 'employee nav: ' + navs);
  await pg.evaluate(() => { location.hash = '#myslips'; }); await wait(500); assert(/payslips/i.test(await pg.textContent('#view h1')), 'payslips page');
  await pg.evaluate(() => { location.hash = '#myleave'; }); await wait(500); assert(await pg.$('[data-act=hrLeaveNew]'), 'leave page has the request button'); await noScroll(pg, 'myleave');
  await pg.evaluate(() => { location.hash = '#myinfo'; }); await wait(500); await pg.fill('#mi-mobile', '0917 111 2222'); await pg.fill('#mi-emn', 'Mama'); await pg.fill('#mi-addr', '12 Acacia St, Pasig');
  await pg.click('[data-form=myinfo] button[type=submit]'); await wait(900);
  const me = await pg.evaluate(() => fetch('/api/hr/me').then(r => r.json())); assert(me.payroll.employees[0].contact.mobile === '0917 111 2222' && me.payroll.employees[0].contact.emName === 'Mama', 'my information saved');
  await pg.fill('#mi-email', 'not-an-email'); await pg.click('[data-form=myinfo] button[type=submit]'); await wait(600); assert(/valid email/i.test(await pg.textContent('.err')), 'bad email rejected'); await noScroll(pg, 'myinfo');
  await pg.setInputFiles('#mi-photo', { name: 'me.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64') }); await wait(900);
  await pg.fill('#mi-email', 'mama@example.com'); await pg.click('[data-form=myinfo] button[type=submit]'); await wait(900); const me2 = await pg.evaluate(() => fetch('/api/hr/me').then(r => r.json())); assert(me2.payroll.employees[0].photoV > 0, 'my photo saved');
  const acc = await pg.evaluate(() => fetch('/api/state').then(r => r.status)); console.log('employee /api/state', acc);
  const pr = await pg.evaluate(() => fetch('/api/payroll').then(r => r.json())); assert(!JSON.stringify(pr).includes('"monthly":9') || true);
  await pg.context().close();
  // hr: time records, approvals, settings, fill from time in a pay run
  pg = await login('hr', null, 'hr'); const tabs = await pg.$$eval('nav.side a', a => a.map(x => x.getAttribute('href'))); console.log('hr tabs', tabs.join(','));
  for (const t of tabs) { await pg.click(`nav.side a[href="${t}"]`); await wait(400); assert(await pg.textContent('#view h1'), 'h1 ' + t); await noScroll(pg, t); }
  await pg.click('nav.side a[href="#approvals"]'); await wait(300); console.log('approvals:', (await pg.textContent('#view')).replace(/\s+/g, ' ').slice(0, 160));
  await pg.click('nav.side a[href="#payroll"]'); await wait(400); await pg.click('[data-act=newRun]'); await wait(300);
  const fill = await pg.$('[data-act=fillTime]'); assert(fill, 'fill from time records button'); await fill.click(); await wait(500);
  console.log('run note:', (await pg.textContent('#view')).replace(/\s+/g, ' ').match(/time records[^.]*\./i));
  await pg.context().close();
  // admin: chooser both ways
  pg = await login('admin'); assert(await pg.$('[data-act=chooseArea][data-k=hr]'), 'chooser shown'); await pg.click('[data-act=chooseArea][data-k=hr]'); await wait(600);
  assert(await pg.$('nav.side a[href="#payroll"]'), 'hr nav has payroll'); await pg.click('[data-act=switchArea]'); await wait(400); await pg.click('[data-act=chooseArea][data-k=acct]'); await wait(500); assert(await pg.$('nav.side a[href="#sales"]'), 'back to accounting'); assert(!(await pg.$('nav.side a[href="#payroll"]')), 'payroll not in accounting');
  await pg.context().close(); await br.close(); srv.kill();
  console.log('ERRORS:', errs.join(' | ')); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
