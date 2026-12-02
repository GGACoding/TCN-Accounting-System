/* Messenger in a real browser: two people, a task reminder, a group, phone width. Run with: NODE_PATH=<playwright> node chat-ui-test.js */
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('assert');
const { chromium } = require('playwright'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-chat-')); const PORT = 3486, SHOTS = process.env.SHOTS || '';
const srv = spawn(process.execPath, ['server.js'], { cwd: __dirname, env: { ...process.env, PORT, DATA_DIR: dir, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms)); const errs = [];
(async () => { await wait(1500); const br = await chromium.launch();
  const mk = async (u, area, vp) => { const ctx = await br.newContext({ viewport: vp || { width: 1280, height: 720 }, deviceScaleFactor: 1.5 }); const pg = await ctx.newPage(); pg.on('console', m => { if (m.type() === 'error' && !/TUNNEL|403|400|404/.test(m.text())) errs.push(m.text()); }); pg.on('pageerror', e => errs.push(e.message));
    await pg.goto('http://localhost:' + PORT + '/'); await pg.waitForSelector('[data-act=fillSample]'); await pg.click(`[data-act=fillSample][data-u=${u}]`); await pg.click('[data-form=login] button[type=submit]'); await wait(1500);
    if (area) { const g = await pg.$(`[data-act=chooseArea][data-k=${area}]`); if (g) { await g.click(); await wait(800); } } return pg; };
  const shot = async (pg, n) => { if (SHOTS) { await wait(500); await pg.screenshot({ path: SHOTS + n + '.jpg', type: 'jpeg', quality: 92 }); } };
  const ad = await mk('admin', 'teams'); const emp = await mk('sales');
  // admin reminds the task owner from the tracker
  await ad.click('.tk-pcard'); await wait(500); await ad.click('.g-name, [data-act=tkEdit]').catch(() => {}); 
  await ad.click('[data-act=tkView][data-v=list]'); await wait(300);
  const edit = await ad.$('[data-act=tkEdit]'); assert(edit, 'task edit button'); await edit.click(); await wait(400);
  const remind = await ad.$('[data-act=chatRemind]'); if (!remind) { await ad.selectOption('#tk-owner', 'employee').catch(() => {}); }
  const who = await ad.$$eval('#tk-owner option', o => o.map(x => x.value)); console.log('owners', who.join());
  await ad.selectOption('#tk-owner', 'sales'); await ad.click('[data-form=task] button[type=submit]'); await wait(800);
  await (await ad.$('[data-act=tkEdit]')).click(); await wait(400); await ad.click('[data-act=chatRemind]'); await wait(900);
  assert(/Messages/.test(await ad.textContent('#view h1')), 'chat opened'); assert(/Task:/.test(await ad.textContent('.chat-attach')), 'task attached'); await shot(ad, 'c-remind');
  await ad.click('.chat-form button[type=submit]'); await wait(900); assert(/Reminder:/.test(await ad.textContent('#chat-msgs')), 'reminder sent');
  // employee sees the badge, opens it and replies
  await wait(1000); await emp.evaluate(() => chatLoad(false)); await wait(800);
  assert(await emp.$('.chatchip .badge'), 'employee sees an unread badge'); await shot(emp, 'c-badge');
  await emp.click('[data-act=openChat]'); await wait(900); await emp.click('.chat-row:has(.badge)'); await wait(900);
  assert(/Reminder:/.test(await emp.textContent('#chat-msgs')) && await emp.$('.msg-task'), 'employee reads the reminder with task chip');
  await emp.fill('#chat-text', 'On it, will update by Friday.'); await emp.press('#chat-text', 'Enter'); await wait(900); assert(/On it/.test(await emp.textContent('#chat-msgs')), 'reply sent');
  await shot(emp, 'c-thread');
  // admin gets the reply without typing in the box being disturbed
  await ad.fill('#chat-text', 'half-typed'); await wait(5500); assert(/On it/.test(await ad.textContent('#chat-msgs')), 'live refresh brings the reply'); assert((await ad.inputValue('#chat-text')) === 'half-typed', 'draft was not wiped by the refresh');
  // group
  await ad.click('[data-act=chatNewGroup]'); await ad.fill('#cg-name', 'Installers'); await ad.click('[data-act=chatNgToggle]'); await ad.click('[data-form=chatgroup] button[type=submit]'); await wait(1000);
  assert(/Installers/.test(await ad.textContent('#chat-head')), 'group created and opened'); await ad.fill('#chat-text', 'Site visit at 9am tomorrow'); await ad.press('#chat-text', 'Enter'); await wait(800); await shot(ad, 'c-group');
  assert(await ad.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll on desktop');
  // phone
  const ph = await mk('employee', null, { width: 400, height: 800 }); await ph.click('[data-act=openChat]'); await wait(800);
  assert(await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll on a phone'); assert(await ph.isVisible('#chat-list'), 'phone shows the list first');
  await ph.click('.chat-row'); await wait(700); assert(await ph.isVisible('#chat-msgs') && !(await ph.isVisible('#chat-list')), 'phone shows the thread'); await ph.click('[data-act=chatClose]'); await wait(300); assert(await ph.isVisible('#chat-list'), 'back to the list');
  await shot(ph, 'c-phone');
  await ph.click('[data-act=chatLeave]'); await wait(500);
  await br.close(); srv.kill(); console.log('chat ui:', errs.length ? 'ERRORS ' + errs.join(' | ') : 'ok'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e); srv.kill(); process.exit(1); });
