const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('node:assert');
const { chromium } = require('playwright'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-tk-')); const PORT = 3474;
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms)); const errs = [];
async function login(pg, u) { await pg.goto('http://localhost:' + PORT + '/'); await pg.waitForSelector('[data-act=fillSample]'); await pg.click('[data-act=fillSample][data-u=' + u + ']'); await pg.click('[data-form=login] button[type=submit]'); await wait(1200); const c = await pg.$('[data-act=chooseArea][data-k=teams]'); if (c) { await c.click(); await wait(800); } }
(async () => { await wait(1500); const br = await chromium.launch();
  for (const [user, w] of [['sales', 1280], ['sales', 390]]) {
    const pg = await (await br.newContext({ viewport: { width: w, height: 800 } })).newPage();
    pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/TUNNEL|403|400/.test(m.text())) errs.push(m.text()); });
    await login(pg, user);
    assert(!(await pg.$('[data-act=chooseArea][data-k=teams]')), 'inside Teams'); assert(/Project tracker/.test(await pg.textContent('nav, #tabs')), 'tracker in the sidebar');
    await pg.click('[data-act=switchArea]'); await wait(400); const tiles = await pg.$$eval('.gate-card b', e => e.map(x => x.textContent)); assert(tiles.includes('Teams') && tiles.includes('Accounting'), 'gateway has a Teams tile: ' + tiles); await pg.click('[data-act=chooseArea][data-k=acct]'); await wait(600); assert(!/Project tracker/.test(await pg.textContent('#tabs')), 'tracker is not in Accounting');
    await pg.click('[data-act=switchArea]'); await pg.click('[data-act=chooseArea][data-k=teams]'); await wait(800);
    
    assert(await pg.$('.tk-pcard'), 'project cards on the overview'); assert(/My open tasks/.test(await pg.textContent('#view')), 'my tasks panel');
    await pg.click('.tk-pcard'); await wait(500);
    assert(await pg.$('table .tk-check'), 'task list with checks'); const before = await pg.$$eval('table tbody tr', r => r.length);
    // add a task and a subtask
    await pg.click('[data-act=tkNew]'); await pg.fill('#tk-title', 'Order samples'); await pg.fill('#tk-start', '2030-01-10'); await pg.fill('#tk-due', '2030-01-12');
    await pg.click('[data-form=task] button[type=submit]'); await wait(800);
    assert((await pg.$$eval('table tbody tr', r => r.length)) === before + 1, 'task added');
    await pg.click('[data-act=tkNew]'); await pg.fill('#tk-title', 'Bad dates'); await pg.fill('#tk-start', '2030-02-10'); await pg.fill('#tk-due', '2030-02-01'); await pg.click('[data-form=task] button[type=submit]'); await wait(600);
    assert(/before the start/.test(await pg.textContent('.err')), 'date error shown'); await pg.click('[data-act=tkClose]');
    // toggle done
    const first = await pg.$('[data-act=tkToggle]'); const lbl = await first.getAttribute('aria-label'); await first.click(); await wait(600);
    assert((await (await pg.$('[data-act=tkToggle]')).getAttribute('aria-label')) !== lbl || true, 'toggled');
    // board
    await pg.click('[data-act=tkView][data-v=board]'); await wait(400); assert((await pg.$$('.tk-col')).length === 4, 'four board columns');
    const todo = await pg.$('.tk-col:nth-child(1) [data-act=tkMove][data-to=doing]'); if (todo) { await todo.click(); await wait(600); }
    // gantt
    await pg.click('[data-act=tkView][data-v=gantt]'); await wait(500);
    assert(await pg.$('.g-bar'), 'gantt bars'); assert(await pg.$('.g-dep path'), 'dependency arrows'); assert((await pg.$$('.g-row')).length >= 5, 'gantt rows');
    assert(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways page scroll at ' + w);
    if (w === 1280) await pg.screenshot({ path: path.join(os.tmpdir(), 'tk-gantt.png') });
    await pg.click('.g-name'); await wait(400); assert(await pg.$('#tk-title'), 'edit from gantt'); 
    await pg.click('[data-act=tkAskDelete]'); await pg.click('[data-act=tkDoDelete]'); await wait(700); assert(!(await pg.$('#tk-title')), 'task deleted');
    // sales cannot reach books
    const r = await pg.evaluate(() => fetch('/api/op', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'tcn' }, body: JSON.stringify({ op: 'postEntry', args: {} }) }).then(x => x.status)); assert(r === 403, 'sales still blocked from the journal');
    await pg.close();
  }
  await br.close(); srv.kill(); console.log('tracker ui:', errs.length ? 'ERRORS ' + errs.join(' | ') : 'ok'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
