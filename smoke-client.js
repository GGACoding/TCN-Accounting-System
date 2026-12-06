// Browser smoke test: starts the server on a temp dir, drives the UI with headless Chromium.
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright'); const assert = require('node:assert');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-')); const PORT = 3457;
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await wait(1200);
  const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 1100, height: 900 } }); const errs = [];
  pg.on('pageerror', e => errs.push('pageerror: ' + e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); }); pg.on('response', async r => { if (r.status() === 400) { try { errs.push('400 body: ' + (await r.text()).slice(0, 200)); } catch (x) {} } });
  const U = 'http://localhost:' + PORT + '/';
  await pg.goto(U); await pg.waitForSelector('[data-form=setup]');
  await pg.fill('#au-name', 'Admin Ann'); await pg.fill('#au-user', 'ann'); await pg.fill('#au-pw', 'secret-pass-1'); await pg.check('#au-ex');
  await pg.click('[data-form=setup] button[type=submit]'); await pg.waitForSelector('[data-act=chooseArea][data-k=hr]'); await pg.click('[data-act=chooseArea][data-k=acct]'); await pg.waitForSelector('nav.side a');
  const tabs = await pg.$$eval('nav.side a', a => a.map(x => x.getAttribute('href').slice(1))); console.log('tabs', tabs.join(','));
  for (const t of tabs) { await pg.click(`nav.side a[href="#${t}"]`); await wait(250); const h = await pg.textContent('#view h1'); assert(h, 'no h1 on ' + t); if (t === 'payroll') { await wait(400); } }
  for (const k of ['tb', 'is', 'bs', 'vat', 'wht', 'ar', 'ap', 'stock', 'proj']) { await pg.click('nav.side a[href="#reports"]'); await pg.selectOption('#r-kind', k); await wait(100); assert((await pg.textContent('#view')).length > 50, 'report ' + k); }
  // theme toggle
  const before = await pg.evaluate(() => document.documentElement.getAttribute('data-theme')); await pg.click('[data-act=theme]');
  const after = await pg.evaluate(() => document.documentElement.getAttribute('data-theme')); assert(after && after !== before, 'theme toggled'); const bg1 = await pg.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await pg.click('[data-act=theme]'); const bg2 = await pg.evaluate(() => getComputedStyle(document.body).backgroundColor); assert(bg1 !== bg2, 'background changes with theme');
  // item photo
  await pg.click('nav.side a[href="#inventory"]'); await pg.click('[data-act=newItem]'); await pg.fill('#it-sku', 'TEST-1'); await pg.fill('#it-name', 'Photo test'); await pg.fill('#it-price', '100');
  const zlib = require('node:zlib'); const crc = b => { let c, n, t = []; for (n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = 0xffffffff; for (const x of b) r = t[(r ^ x) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
  const chunk = (ty, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(ty), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(8, 0); ihdr.writeUInt32BE(8, 4); ihdr[8] = 8; ihdr[9] = 2; const raw = Buffer.alloc(8 * (1 + 24), 120);  for (let y = 0; y < 8; y++) raw[y * 25] = 0;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  await pg.setInputFiles('#it-file', { name: 'a.png', mimeType: 'image/png', buffer: png }); await wait(800); console.log('photo err:', await pg.$$eval('.err', e => e.map(x => x.textContent)), await pg.$eval('#it-photo', e => e.innerHTML.slice(0,120))); await pg.waitForSelector('#it-photo img'); await pg.click('[data-form=item] button[type=submit]'); await wait(600);
  assert(await pg.$('img.thumb[src*="/api/item-image/"]'), 'thumbnail shown'); const ok200 = await pg.evaluate(() => { const i = document.querySelector('img.thumb[src*="/api/item-image/"]'); return fetch(i.src).then(r => r.status); }); assert.strictEqual(ok200, 200);
  // phase 2 screens: quotation -> invoice, credit note, delivery receipt, landed cost, bank reconciliation
  await pg.click('nav.side a[href="#sales"]'); await pg.click('[data-act=sub][data-k=orders]'); await wait(200);
  assert((await pg.textContent('#view')).includes('QT-0001'), 'sample quotation listed');
  await pg.click('[data-act=toggleD][data-kind=quote]'); await pg.fill('#df-party', 'Quote Client'); const qo = await pg.$$eval('#df-it0 option', o => o.map(x => x.value)); await pg.selectOption('#df-it0', qo[2]); await pg.fill('#df-q0', '2');
  await pg.click('[data-form=doc] button[type=submit]'); await wait(500); assert((await pg.textContent('#view')).includes('Quote Client'), 'quotation saved');
  await pg.click('.doc:has-text("Quote Client") [data-act=askConvert]'); await pg.click('[data-form=convert] button[type=submit]'); await wait(500);
  assert((await pg.textContent('#view')).includes('Converted'), 'quotation converted');
  await pg.click('[data-act=sub][data-k=invoices]'); await wait(200);
  await pg.click('.doc:has-text("Quote Client") [data-act=askCredit]'); await pg.fill('#cr-q0', '1'); await pg.click('[data-form=credit] button[type=submit]'); await wait(500);
  assert((await pg.textContent('#view')).includes('Credits'), 'credit shown on invoice');
  await pg.click('.doc:has-text("Quote Client") [data-act=askDelivery]'); await pg.fill('#dr-to', 'Site A'); await pg.click('[data-form=delivery] button[type=submit]'); await wait(500);
  assert((await pg.textContent('#view')).includes('DR-'), 'delivery receipt saved');
  await pg.click('nav.side a[href="#purchases"]'); await pg.click('.doc [data-act=askLanded]'); await pg.fill('#lc-amt', '1500'); await pg.click('[data-form=landed] button[type=submit]'); await wait(500);
  assert(!(await pg.$('.err')), 'landed cost saved');
  await pg.click('nav.side a[href="#bank"]'); await wait(200); await pg.click('[data-act=bankTickAll]'); const bal = await pg.$eval('.totals', e => e.textContent); await wait(100);
  assert((await pg.textContent('#view')).includes('Difference'), 'bank screen shows difference');
  // new invoice
  await pg.click('nav.side a[href="#sales"]'); await pg.click('[data-act=sub][data-k=invoices]'); await pg.click('[data-act=toggleD]'); await pg.fill('#df-party', 'Test Client'); 
  const opts = await pg.$$eval('#df-it0 option', o => o.map(x => x.value)); await pg.selectOption('#df-it0', opts[1]); await pg.fill('#df-q0', '2');
  await pg.click('[data-form=doc] button[type=submit]'); await wait(500); assert((await pg.textContent('#view')).includes('Test Client'), 'invoice saved');
  // projects and cost centers
  await pg.click('nav.side a[href="#projects"]'); await wait(200); assert((await pg.textContent('#view')).includes('for each job'), 'projects list');
  await pg.click('[data-act=openProj]'); await wait(200); let pv = await pg.textContent('#view'); assert(pv.includes('Invoiced') && pv.includes('Supplier bills') && pv.includes('Profit'), 'project detail figures');
  for (const k of ['sales', 'purchases', 'costs', 'stock', 'cc', 'files']) { await pg.click('[data-act=ptTab][data-k=' + k + ']'); await wait(80); }
  await pg.click('[data-act=ptTab][data-k=all]'); assert((await pg.$$('#view tbody tr')).length > 2, 'project timeline rows');
  await pg.click('[data-act=closeProj]'); await pg.click('[data-act=newProj]'); await pg.fill('#pf-name', 'Smoke Project'); await pg.fill('#pf-cust', 'Smoke Client'); await pg.click('[data-form=project] button[type=submit]'); await wait(400);
  await pg.selectOption('#pstat', 'all'); assert((await pg.textContent('#view')).includes('Smoke Project'), 'project registered');
  await pg.click('nav.side a[href="#setup"]'); await wait(400); await pg.fill('#cc-name', 'Smoke CC'); await pg.click('[data-form=costcenter] button[type=submit]'); await wait(400); assert((await pg.textContent('#view')).includes('Smoke CC'), 'cost center added');
  await pg.click('nav.side a[href="#sales"]'); await pg.click('[data-act=sub][data-k=invoices]'); await pg.click('[data-act=toggleD]'); assert(await pg.$('#df-cc'), 'invoice form has a cost center'); await pg.click('[data-act=toggleD]');
  await pg.click('nav.side a[href="#reports"]'); await pg.selectOption('#r-kind', 'ccr'); await wait(150); assert((await pg.textContent('#view')).includes('Smoke CC'), 'cost center report');
  // dashboard, reminders, go-live
  await pg.click('nav.side a[href="#overview"]'); await wait(200); const ov = await pg.textContent('#view'); assert(ov.includes('Last six months') && (ov.includes('Needs attention') || ov.includes('All clear')), 'dashboard panels'); assert(ov.includes('BIR dates'), 'BIR dates panel');
  if (await pg.$('[data-act=showRem]')) { await pg.click('[data-act=showRem]'); await wait(100); assert((await pg.inputValue('#rem-text')).includes('past due'), 'reminder message'); await pg.click('[data-act=hideRem]'); }
  await pg.click('nav.side a[href="#setup"]'); await wait(500); assert((await pg.textContent('#view')).includes('Go-live checklist') && (await pg.textContent('#view')).includes('Automatic backups running'), 'go-live checklist');
  // new reports
  for (const k of ['cf', 'cmp', 'mtax', 'slsp_s', 'slsp_p', 'sawt', 'cert', 'budget']) { await pg.click('nav.side a[href="#reports"]'); await pg.selectOption('#r-kind', k); await wait(150); assert((await pg.textContent('#view')).length > 80, 'report ' + k); }
  assert((await pg.textContent('#view')).includes('Project budget'), 'budget report shown');
  if (await pg.$('[data-act=editBudget]')) { await pg.click('[data-act=editBudget]'); await pg.fill('#bf-rev', '900000'); await pg.fill('#bf-cost', '500000'); await pg.click('[data-form=budget] button[type=submit]'); await wait(400); assert((await pg.textContent('#view')).includes('900,000'), 'budget saved'); }
  await pg.selectOption('#r-kind', 'cf'); await wait(150); assert((await pg.textContent('#view')).includes('Agrees with'), 'cash flow agrees with ledger');
  // setup: closing and numbering
  await pg.click('nav.side a[href="#setup"]'); await wait(200);
  await pg.fill('#nf-p-quote', 'QUO'); await pg.click('[data-form=numbering] button[type=submit]'); await wait(400);
  await pg.fill('#lk-date', '2025-01-31'); await pg.click('[data-form=lock] button[type=submit]'); await wait(400);
  assert((await pg.textContent('#view')).includes('Closed through Jan'), 'books closed');
  await pg.click('[data-act=reopen]'); await wait(400); assert((await pg.textContent('#view')).includes('Nothing is closed'), 'books reopened');
  // warehouses, serial numbers, progress billing, files
  await pg.click('nav.side a[href="#inventory"]'); await wait(200);
  await pg.click('[data-act=openWh]'); await pg.fill('#wh-name', 'Showroom'); await pg.click('[data-form=warehouse] button[type=submit]'); await wait(400);
  assert((await pg.textContent('#view')).includes('Showroom'), 'warehouse added'); await pg.click('[data-act=closeWh]');
  await pg.click('[data-act=newTr]'); const tro = await pg.$$eval('#tr-item option', o => o.map(x => x.value)); await pg.selectOption('#tr-item', tro[1]); await pg.fill('#tr-qty', '1'); await pg.click('[data-form=transfer] button[type=submit]'); await wait(500);
  assert((await pg.textContent('#view')).includes('Showroom: 1'), 'stock moved to the showroom');
  await pg.click('[data-act=newItem]'); await pg.fill('#it-sku', 'BOOTH-T'); await pg.fill('#it-name', 'Test booth'); await pg.fill('#it-price', '250000'); await pg.selectOption('#it-track', 'serial'); await pg.click('[data-form=item] button[type=submit]'); await wait(500);
  await pg.click('[data-act=newAdj]'); await pg.selectOption('#ad-item', { label: 'BOOTH-T · Test booth' }); await pg.fill('#ad-qty', '2'); await pg.fill('#ad-cost', '150000'); await wait(150);
  await pg.fill('#ad-tn', 'TB-001, TB-002'); await pg.click('[data-form=adjust] button[type=submit]'); await wait(500);
  assert((await pg.textContent('#view')).includes('Serials'), 'serial button shown'); await pg.click('[data-act=openNums][data-id]'); await wait(150);
  assert((await pg.textContent('#view')).includes('TB-002'), 'serial numbers listed');
  await pg.click('nav.side a[href="#sales"]'); await pg.click('[data-act=sub][data-k=invoices]'); await pg.click('[data-act=toggleD]'); await pg.fill('#df-party', 'Booth Buyer');
  await pg.selectOption('#df-it0', { label: 'BOOTH-T · Test booth' }); await wait(150); await pg.fill('#df-q0', '1'); await pg.fill('#df-tn0', 'TB-002'); await pg.click('[data-form=doc] button[type=submit]'); await wait(600);
  assert((await pg.textContent('#view')).includes('Booth Buyer'), 'serial invoice saved');
  fs.writeFileSync(path.join(dir, 'scan.txt'), 'delivery proof'); await pg.click('.doc:has-text("Booth Buyer") [data-act=toggleAtt]'); await pg.setInputFiles('input[data-attfile]', path.join(dir, 'scan.txt')); await wait(600);
  assert((await pg.textContent('#view')).includes('scan.txt'), 'file attached');
  const dl = await pg.evaluate(() => { const a = document.querySelector('a[href^="/api/attachment/"]'); return fetch(a.getAttribute('href')).then(async r => ({ s: r.status, t: await r.text() })); }); assert.strictEqual(dl.s, 200); assert.strictEqual(dl.t, 'delivery proof');
  await pg.click('[data-act=sub][data-k=orders]'); await wait(150); await pg.click('[data-act=toggleD]'); await pg.fill('#df-party', 'Stage Client'); const acs = await pg.$$eval('#df-ac0 option', o => o.map(x => x.value)); await pg.selectOption('#df-ac0', acs.find(Boolean)); await pg.fill('#df-ds0', 'Acoustic design'); await pg.fill('#df-p0', '100000');
  await pg.click('[data-form=doc] button[type=submit]'); await wait(500); await pg.click('.doc:has-text("Stage Client") [data-act=askProgress]'); await pg.fill('#pb-pct', '30'); await pg.click('[data-form=progress] button[type=submit]'); await wait(600);
  assert((await pg.textContent('#view')).includes('Billed 30%'), 'progress bill created');
  await pg.click('nav.side a[href="#reports"]'); await wait(100);
  // payroll: leave, holidays, year-end (HR area)
  await pg.click('[data-act=switchArea]'); await wait(300); await pg.click('[data-act=chooseArea][data-k=hr]'); await wait(400);
  await pg.click('nav.side a[href="#payroll"]'); await wait(300); await pg.click('[data-act=paySub][data-k=leave]'); await wait(200);
  await pg.click('[data-act=starterHol]'); await wait(400); assert((await pg.textContent('#view')).includes('Christmas Day'), 'holidays loaded');
  await pg.click('[data-act=newLeave]'); await pg.fill('#lf-days', '1'); await pg.click('[data-form=leave] button[type=submit]'); await wait(400); assert((await pg.textContent('#view')).includes('Vacation leave'), 'leave recorded');
  await pg.click('[data-act=paySub][data-k=year]'); await wait(200); assert((await pg.textContent('#view')).includes('Year-end tax adjustment'), 'year-end screen'); await pg.click('[data-act=paySub][data-k=runs]'); await wait(150);
  // payroll run
  await pg.click('nav.side a[href="#payroll"]'); await wait(300); await pg.click('[data-act=newRun]'); await wait(200);
  assert((await pg.textContent('#run-tot')).includes('Total net'), 'run totals');
  await pg.fill('#rf-month', '2025-02'); await pg.click('[data-form=run] button[type=submit]'); await wait(600);
  const body = await pg.textContent('#view'); console.log('after run err:', await pg.$$eval('.err', e => e.map(x => x.textContent)), (await pg.textContent('#view')).includes('Posted, not yet paid'));
  await pg.click('.doc:has-text("February 2025") [data-act=openRun]'); await wait(200); await pg.click('[data-act=askPayRun]'); await wait(100); await pg.click('[data-form=payrun] button[type=submit]'); await wait(500);
  assert((await pg.textContent('#view')).includes('Paid'), 'run paid');
  await pg.click('[data-act=switchArea]'); await wait(300); await pg.click('[data-act=chooseArea][data-k=acct]'); await wait(400);
  // team: add a user without payroll access
  await pg.click('nav.side a[href="#team"]'); await wait(400); await pg.fill('#nu-name', 'Bob Staff'); await pg.fill('#nu-user', 'bob'); await pg.fill('#nu-pw', 'bob-pass-123'); await pg.click('[data-form=newuser] button[type=submit]'); await wait(500);
  assert((await pg.textContent('#view')).includes('Bob Staff'), 'user added');
  await pg.click('[data-act=logout]'); await pg.waitForSelector('[data-form=login]');
  await pg.fill('#au-user', 'bob'); await pg.fill('#au-pw', 'bob-pass-123'); await pg.click('[data-form=login] button[type=submit]'); await pg.waitForSelector('nav.side a, [data-act=chooseArea]'); { const g = await pg.$('[data-act=chooseArea][data-k=acct]'); if (g) { await g.click(); await pg.waitForSelector('nav.side a'); } }
  const t2 = await pg.$$eval('nav.side a', a => a.map(x => x.getAttribute('href').slice(1))); console.log('bob tabs', t2.join(','));
  assert(!t2.includes('payroll') && !t2.includes('team'), 'bob must not see payroll/team');
  const r = await pg.evaluate(() => fetch('/api/payroll').then(x => x.status)); assert.strictEqual(r, 403);
  // mobile width
  await pg.setViewportSize({ width: 400, height: 800 }); await pg.click('#bbar [data-act=menu]'); await pg.click('nav.side a[href="#sales"]'); await wait(200);
  assert(await pg.evaluate(() => document.documentElement.scrollWidth <= 402), 'no horizontal scroll at 400px');
  await pg.screenshot({ path: path.join(dir, 'm.png') });
  console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no browser errors');
  await br.close(); srv.kill(); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
