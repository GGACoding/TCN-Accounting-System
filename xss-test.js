// Injects script payloads into every free-text field of the sample data, renders every screen, and checks nothing runs.
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright'); const assert = require('node:assert');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-x-')); const PORT = 3459; const B = 'http://localhost:' + PORT;
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms));
const P = '"><img src=x onerror="window.__xss=(window.__xss||0)+1"><svg onload="window.__xss=1">';
const KEYS = new Set(['name', 'memo', 'description', 'desc', 'party', 'notes', 'note', 'ref', 'address', 'sku', 'label', 'title', 'project', 'costCenter', 'location', 'serial', 'batch', 'reason', 'tin', 'email', 'phone', 'position', 'department']);
function taint(o) { if (Array.isArray(o)) return o.forEach(taint); if (o && typeof o === 'object') for (const k of Object.keys(o)) { if (typeof o[k] === 'string' && KEYS.has(k) && o[k]) o[k] = (o[k] + P).slice(0, 300); else taint(o[k]); } }
(async () => {
  await wait(1200);
  let ck = ''; const call = async (m, u, b) => { const r = await fetch(B + u, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'tcn', cookie: ck }, body: b === undefined ? undefined : JSON.stringify(b) }); const c = r.headers.get('set-cookie'); if (c) ck = c.split(';')[0]; return { s: r.status, j: await r.json().catch(() => ({})) }; };
  assert((await call('POST', '/api/setup', { business: 'X Corp' + P, name: 'Admin', username: 'adm', password: 'Tr1cky-Pass-77', example: true })).s === 200, 'setup');
  const st = (await call('GET', '/api/state')).j.state, pay = (await call('GET', '/api/payroll')).j.payroll;
  taint(st); taint(pay); st.settings = st.settings || {}; if (st.settings.business !== undefined) st.settings.business += P;
  const r = await call('POST', '/api/op', { op: 'restore', args: { backup: { format: 'tcn-accounting-backup', v: 2, books: st, payroll: pay } } }); console.log('restore tainted data:', r.s, r.j.error || '');
  assert(r.s === 200, 'tainted restore must work');
  const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 1100, height: 900 } });
  await pg.goto(B + '/'); await pg.waitForSelector('#au-user'); await pg.fill('#au-user', 'adm'); await pg.fill('#au-pw', 'Tr1cky-Pass-77'); await pg.click('form button[type=submit]'); await pg.waitForSelector('nav.side a, [data-act=chooseArea][data-k=acct]'); { const c = await pg.$('[data-act=chooseArea][data-k=acct]'); if (c) { await c.click(); await pg.waitForSelector('nav.side a'); } }
  const tabs = await pg.$$eval('nav.side a', a => a.map(x => x.getAttribute('href').slice(1)));
  for (const t of tabs) { await pg.click(`nav.side a[href="#${t}"]`); await wait(350); }
  for (const k of ['tb', 'is', 'bs', 'vat', 'wht', 'ar', 'ap', 'stock', 'proj', 'cc', 'gl']) { await pg.click('nav.side a[href="#reports"]'); try { await pg.selectOption('#r-kind', k, { timeout: 500 }); await wait(150); } catch (e) {} }
  // open detail/print screens by clicking the first available action buttons
  for (const t of tabs) { await pg.click(`nav.side a[href="#${t}"]`); await wait(200); const btns = await pg.$$('#view [data-act^="open"], #view [data-act^="view"], #view [data-act^="edit"], #view [data-act^="print"], #view [data-act^="stmt"]'); for (const b of btns.slice(0, 3)) { try { await b.click({ timeout: 800 }); await wait(150); } catch (e) {} } }
  let shown = 0; for (const t of tabs) { await pg.click(`nav.side a[href="#${t}"]`); await wait(150); if ((await pg.innerText('#view')).includes('onerror')) shown++; } console.log('screens showing payload as plain text:', shown); assert(shown >= 3, 'payload should be visible as text on several screens');
  const fired = await pg.evaluate(() => window.__xss || 0); const raw = await pg.evaluate(() => document.querySelectorAll('img[src="x"]').length);
  console.log('tabs checked:', tabs.length, '| payload fired:', fired, '| injected img elements:', raw);
  await br.close(); srv.kill(); assert(fired === 0 && raw === 0, 'XSS payload executed or was injected into the DOM'); console.log('xss: clean'); process.exit(0);
})().catch(e => { console.error('FAIL', e.message); try { srv.kill(); } catch (x) {} process.exit(1); });
