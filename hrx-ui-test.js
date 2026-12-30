/* HR extras screens: People file, separation, leave calendar, policies, HR overview, settings, downloads. */
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('node:assert');
const { chromium } = require('playwright'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-hx-')); const PORT = 3523;
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms)); const errs = [];
(async () => { await wait(1800); const br = await chromium.launch({}); const ctx = await br.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true }); const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('http://localhost:' + PORT + '/'); await pg.waitForSelector('[data-act=fillSample][data-u=admin]'); await pg.click('[data-act=fillSample][data-u=admin]'); await pg.click('button[type=submit]'); await pg.waitForSelector('#health [data-act=logout]');
  await pg.click('[data-act=switchArea]').catch(() => {}); await pg.waitForSelector('[data-act=chooseArea][data-k=hr]'); await pg.click('[data-act=chooseArea][data-k=hr]'); await wait(400);
  const go = async (tab, re) => { await pg.evaluate(t => { location.hash = t; }, tab); await wait(700); const h = await pg.textContent('#view h1'); assert(re.test(h), tab + ' shows ' + h); assert(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), tab + ' has no sideways scroll'); };
  await go('hrdash', /HR overview/); assert(/People working here/.test(await pg.textContent('#view')), 'overview cards');
  await go('people', /People/); await pg.waitForSelector('[data-act=hxOpen]'); await pg.click('[data-act=hxOpen]'); await wait(400);
  assert(/Onboarding checklist/.test(await pg.textContent('#view')), 'file opens');
  await pg.fill('#hp-d', 'Operations'); await pg.fill('#hp-ba', '001234567890'); await pg.fill('#hp-bn', 'BDO'); await pg.click('form[data-form=hxProf] button[type=submit]'); await wait(600);
  await pg.click('[data-act=hxBack]'); await wait(300); assert(/Operations/.test(await pg.textContent('#view')), 'department saved and listed');
  await pg.click('[data-act=hxOpen]'); await wait(300); assert(/Department/.test(await pg.textContent('#view')), 'history records the change');
  await pg.click('#ob0'); await wait(500); assert(await pg.isChecked('#ob0'), 'checklist tick stays');
  await pg.fill('#sp-d', new Date().toISOString().slice(0, 10)); await pg.click('form[data-form=hxSep] button[type=submit]'); await wait(700);
  assert(/Final pay worksheet/.test(await pg.textContent('#view')), 'separation shows final pay');
  await pg.click('[data-act=hxSaveFinal]'); await wait(500); assert(/Saved on/.test(await pg.textContent('#view')), 'worksheet saved');
  await pg.click('[data-act=hxFeAdd]'); await pg.fill('#fe-l0', 'Unreturned laptop'); await pg.fill('#fe-a0', '-1500'); await wait(300); assert(/Unreturned laptop/.test(await pg.textContent('#view')), 'extra line shown');
  await pg.click('[data-act=hxCancelSep]'); await wait(600); assert(!/Final pay worksheet/.test(await pg.textContent('#view')), 'separation cancelled');
  await go('leavecal', /Leave calendar/); assert(/Sun/.test(await pg.textContent('#view')), 'calendar grid');
  await go('policies', /Policies/); await pg.click('[data-act=hxPolNew]'); await pg.fill('#pl-t', 'Code of conduct'); await pg.fill('#pl-b', 'Be on time. Be kind.'); await pg.click('form[data-form=hxPol] button[type=submit]'); await wait(600);
  assert(/Code of conduct/.test(await pg.textContent('#view')) && /signed/.test(await pg.textContent('#view')), 'policy listed');
  await go('timeset', /Time settings/); assert(/Shifts/.test(await pg.textContent('#view')) && /Night pay and leave rules/.test(await pg.textContent('#view')), 'settings sections');
  await pg.click('[data-act=hxShAdd]'); await pg.fill('#sh-n0', 'Night'); await pg.fill('#sh-s0', '22:00'); await pg.fill('#sh-e0', '06:00'); await pg.click('form[data-form=hxShifts] button[type=submit]'); await wait(600);
  assert((await pg.inputValue('#sh-n0')) === 'Night', 'shift saved');
  await pg.click('#ls-nd'); await pg.click('form[data-form=hxLeave] button[type=submit]'); await wait(600);
  await go('payroll', /Payroll/); { const [d] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-act=xlsRegister]')]); assert(/payroll-register.*\.xlsx$/.test(d.suggestedFilename()), 'payroll register downloads'); }
  // custom pay schedule
  await pg.evaluate(() => { ui.pay.sub = 'settings'; render(); }); await wait(300);
  await pg.selectOption('#ps-sched', 'custom'); await wait(300); await pg.fill('#ps-ca', '10'); await pg.fill('#ps-cb', '25'); await pg.fill('#ps-pa', '15'); await pg.fill('#ps-pb', '30');
  await pg.click('form[data-form=paysettings] button[type=submit]'); await wait(700);
  assert((await pg.inputValue('#ps-sched')) === 'custom' && (await pg.inputValue('#ps-cb')) === '25', 'custom schedule saved');
  await pg.evaluate(() => { ui.pay.sub = 'runs'; ui.pay.runForm = defaultRunForm('regular'); render(); }); await wait(300);
  const opt = await pg.textContent('#rf-half'); assert(/to .*\d{4}/.test(opt) && !/1st to 15th/.test(opt), 'run form offers the custom periods: ' + opt);
  const pdv = await pg.inputValue('#rf-pay'); assert(/-(15|30|28)$/.test(pdv) || /-05$/.test(pdv), 'pay date follows the pay days: ' + pdv);
  await pg.evaluate(() => { ui.pay.runForm = null; ui.pay.sub = 'remit'; render(); }); await wait(300);
  const dl = async sel => { const [d] = await Promise.all([pg.waitForEvent('download'), pg.click(sel)]); const p = path.join(dir, d.suggestedFilename()); await d.saveAs(p); return p; };
  for (const sel of ['[data-act=hxBank]', '[data-act=hxRemit]', '[data-act=hx1601]', '[data-act=hxAlpha]']) { const f = await dl(sel); assert(fs.statSync(f).size > 500 && /\.xlsx$/.test(f), sel + ' downloads an xlsx'); fs.mkdirSync('/tmp/hxout', { recursive: true }); fs.copyFileSync(f, '/tmp/hxout/' + path.basename(f)); }
  await go('hrdash', /HR overview/); const x = await dl('[data-act=hxDashXlsx]'); assert(fs.statSync(x).size > 500 && /\.xlsx$/.test(x), 'overview xlsx downloads');
  await br.close(); srv.kill(); console.log('hrx ui:', errs.length ? 'ERRORS ' + errs.join(' | ') : 'ok'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
