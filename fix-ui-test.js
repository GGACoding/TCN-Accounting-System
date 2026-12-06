/* v2.8.1 fixes: Teams pages stay in Teams, Employee petty cash stays in Employee, message alerts, clock capture. Run with NODE_PATH=<playwright> node fix-ui-test.js */
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('node:assert');
const { chromium } = require('playwright'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-f-')); const PORT = 3495;
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms)); const errs = [];
(async () => { await wait(1500); const br = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const mk = async (u, opt) => { const ctx = await br.newContext(Object.assign({ viewport: { width: 1200, height: 800 } }, opt || {})); const pg = await ctx.newPage();
    pg.on('pageerror', e => errs.push(u + ' pageerror: ' + e.message)); await pg.goto('http://localhost:' + PORT + '/'); await pg.waitForSelector('[data-act=fillSample]'); await pg.click(`[data-act=fillSample][data-u=${u}]`); await pg.click('[data-form=login] button[type=submit]'); await wait(1600); return pg; };
  const area = async (pg, k) => { const g = await pg.$(`[data-act=chooseArea][data-k=${k}]`); if (g) { await g.click(); await wait(900); } };
  const hash = async (pg, h) => { await pg.evaluate(x => { location.hash = x; }, h); await wait(800); };
  const adm = await mk('admin');
  // admin who also has an employee record: link the admin login
  const emp = await adm.evaluate(async () => { const H = { 'Content-Type': 'application/json', 'X-Requested-With': 'tcn' }; const me = (await (await fetch('/api/session')).json()).user; const pay = (await (await fetch('/api/payroll')).json()).payroll; return { id: me.id, name: me.name, emp: pay.employees[pay.employees.length - 1].id }; });
  // 1. Teams: quotations, jobs, projects stay in Teams for an administrator
  await area(adm, 'teams');
  for (const [h, re] of [['#quotes', /Quotations/], ['#jobs', /Job orders/], ['#projects', /Projects/]]) {
    await hash(adm, h); assert(/Project tracker/.test(await adm.textContent('nav.side, aside, .side') || await adm.textContent('body')), 'teams nav still shown on ' + h);
    const nav = await adm.textContent('nav.side'); assert(!/Journal|Ledger|Bank/.test(nav), 'still in Teams nav on ' + h + ': ' + nav.slice(0, 120)); assert(re.test(await adm.textContent('#view h1')), 'page title on ' + h);
  }
  await hash(adm, '#quotes'); await adm.click('[data-act=toggleD]'); await wait(500); assert(!/Journal|Ledger/.test(await adm.textContent('nav.side')), 'new quotation form opens inside Teams');
  assert(/Quotations/.test(await adm.textContent('#view h1')), 'quotation form is on the Teams quotations page');
  await hash(adm, '#projects'); const pc = await adm.$('[data-act=projOpen], .projcard, [data-act=openProj]'); if (pc) { await pc.click(); await wait(600); assert(!/Journal|Ledger/.test(await adm.textContent('nav.side')), 'project detail stays in Teams'); }
  // Accounting still has its own Projects page
  await adm.click('[data-act=switchArea]'); await wait(400); await area(adm, 'acct'); await hash(adm, '#projects'); assert(/Journal/.test(await adm.textContent('nav.side')), 'accounting Projects page stays in Accounting');
  // 2. Employee petty cash for a login that also has Accounting
  const ep = await mk('employee'); await hash(ep, '#mypetty'); assert(/New claim/.test(await ep.textContent('#view')), 'employee petty cash opens');
  // make an accounting+employee person: use admin linked to an employee
  const link = await adm.evaluate(async (e) => { const H = { 'Content-Type': 'application/json', 'X-Requested-With': 'tcn' }; const r = await fetch('/api/users/' + e.id, { method: 'POST', headers: H, body: JSON.stringify({ name: e.name, role: 'admin', active: true, hr: true, empId: e.emp }) }); return r.status; }, emp);
  await adm.reload(); await wait(1600); await adm.click('[data-act=switchArea]').catch(() => {}); await wait(300); await area(adm, 'emp'); await hash(adm, '#mypetty');
  assert(/New claim/.test(await adm.textContent('#view')), 'petty cash page opens for an admin in the Employee tile (link ' + link + ')'); assert(/My time/.test(await adm.textContent('nav.side')), 'still in the Employee tile');
  // 3. message alert: Jose sends the admin a message, the admin sees a pop-up
  await adm.click('[data-act=switchArea]').catch(() => {}); await wait(300); await area(adm, 'acct'); await hash(adm, '#overview');
  const sender = await mk('sales'); await sender.click('[data-act=openChat]'); await wait(1200);
  const dm = await sender.$('[data-act=chatOpen]'); await dm.click(); await wait(800); await sender.fill('#chat-text', 'Quotation QT-0001 is ready for review'); await sender.click('[data-form=chatsend] button[type=submit]'); await wait(800);
  await adm.waitForSelector('#msgtoast.show', { timeout: 15000 }); const tt = await adm.textContent('#msgtoast'); assert(/ready for review/.test(tt), 'pop-up shows the message: ' + tt);
  await adm.click('#msgtoast'); await wait(1200); assert(/ready for review/.test(await adm.textContent('#chat-msgs')), 'clicking the pop-up opens that conversation');
  assert(/Turn on alerts|Alerts on|blocked/.test(await adm.textContent('#view')), 'alerts control is on the Messages page');
  await br.close(); srv.kill(); console.log('fix ui:', errs.length ? 'ERRORS ' + errs.join(' | ') : 'ok'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
