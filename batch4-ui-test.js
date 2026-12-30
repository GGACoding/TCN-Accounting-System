/* Batch 4: change history and new-device alert. */
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('node:assert');
const { chromium } = require('playwright'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-b4-')); const PORT = 3528;
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms)); const errs = [];
(async () => { await wait(1800); const br = await chromium.launch({}); const ctx = await br.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true }); const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('http://localhost:' + PORT + '/'); await pg.waitForSelector('[data-act=fillSample][data-u=admin]'); await pg.click('[data-act=fillSample][data-u=admin]'); await pg.click('button[type=submit]'); await pg.waitForSelector('#health [data-act=logout]');
  await pg.click('[data-act=switchArea]').catch(() => {}); await pg.waitForSelector('[data-act=chooseArea][data-k=acct]'); await pg.click('[data-act=chooseArea][data-k=acct]'); await wait(400);
  const go = async (t, re) => { await pg.evaluate(x => { location.hash = x; }, t); await wait(700); const h = await pg.textContent('#view h1'); assert(re.test(h), t + ': ' + h); assert(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), t + ' no sideways scroll'); };

  await go('contacts', /Contacts/); const hb = await pg.$('[data-act=histParty]'); await hb.click(); await wait(500);
  const pid = await hb.getAttribute('data-id'); await pg.click('[data-act=chgToggle][data-t=party]'); await wait(700); assert(/No edits recorded/.test(await pg.textContent('#view')), 'empty history');
  const p0 = await pg.evaluate(id => { const p = S.parties.find(x => x.id === id); return { id: p.id, name: p.name, tin: p.tin || '', address: p.address || '', kind: p.kind, phone: p.phone || '', email: p.email || '' }; }, pid);
  await pg.evaluate(p => op('saveParty', Object.assign({}, p, { phone: '0917 555 0101' }), 'x'), p0); await wait(600);
  await go('contacts', /Contacts/); await pg.click('[data-act=histParty][data-id="' + pid + '"]'); await wait(900);
  const hx = await pg.evaluate(async id => JSON.stringify(await (await fetch('/api/history?tbl=parties&id=' + id)).json()), pid); assert(/Phone/.test(await pg.textContent('#view')) && /0917 555 0101/.test(await pg.textContent('#view')), 'edit shows in history: ' + hx + ' :: ' + (await pg.textContent('#view')).slice(-300));
  /* new device alert: sign in as the same login from a different browser signature */
  const login = ua => fetch('http://localhost:' + PORT + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'tcn', 'user-agent': ua }, body: JSON.stringify({ username: 'admin', password: 'Sample-Admin-1' }) }).then(r => r.status);
  const s1 = await login('Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537'); const s2 = await login('Mozilla/5.0 (iPhone; CPU iPhone OS 17) Safari/604');
  assert(s1 === 200 && s2 === 200, 'logins ok ' + s1 + ' ' + s2);
  const au = await pg.evaluate(async () => (await (await fetch('/api/admin/security')).json()).logins || []); assert(au.some(x => x.action === 'newDevice' && /iOS/.test(x.detail)), 'new device logged');
  await br.close(); srv.kill(); console.log('batch4 ui:', errs.length ? 'ERRORS ' + errs.join(' | ') : 'ok'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
