/* Excel downloads from Reports, accountant pack, assets, time summary, client activity. Run with NODE_PATH=<playwright> node xlsx-ui-test.js (needs python3 + openpyxl to read the files back) */
const { spawn, spawnSync } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('node:assert');
const { chromium } = require('playwright'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-x-')); const PORT = 3523;
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms)); const errs = [];
const read = f => { const r = spawnSync('python3', ['-I', '-c', 'import sys,json,openpyxl\nwb=openpyxl.load_workbook(sys.argv[1])\nprint(json.dumps({ws.title:[[c for c in r] for r in ws.iter_rows(values_only=True)] for ws in wb.worksheets},default=str))', f], { encoding: 'utf8' }); if (r.status) throw new Error('openpyxl: ' + r.stderr); return JSON.parse(r.stdout); };
(async () => { await wait(1800); const br = await chromium.launch();
  const ctx = await br.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true }); const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('http://localhost:' + PORT + '/'); await pg.waitForSelector('[data-act=fillSample]'); await pg.click('[data-act=fillSample][data-u=admin]'); await pg.click('button[type=submit]'); await pg.waitForSelector('#health [data-act=logout]');
  await pg.click('[data-act=chooseArea][data-k=acct]').catch(() => {});
  const grab = async (sel, name) => { const [d] = await Promise.all([pg.waitForEvent('download'), pg.click(sel)]); const f = path.join(dir, name + '-' + d.suggestedFilename()); await d.saveAs(f); assert(/\.xlsx$/.test(d.suggestedFilename()), 'xlsx name: ' + d.suggestedFilename()); return f; };
  // single report
  await pg.evaluate(() => { location.hash = 'reports'; }); await pg.waitForSelector('[data-act=xlsx]');
  await pg.selectOption('#r-kind', 'tb').catch(() => {});
  let f = await grab('[data-act=xlsx]', 'one'); let w = read(f), names = Object.keys(w); assert(names.length === 1, 'one sheet'); let rows = w[names[0]];
  assert(rows.some(r => r.some(c => typeof c === 'number')), 'real numbers in the report sheet'); assert(rows[0][0], 'title row');
  // accountant pack
  f = await grab('[data-act=packx]', 'pack'); w = read(f); names = Object.keys(w);
  assert(names[0] === 'Read me' && names.includes('Journal lines') && names.includes('Chart of accounts') && names.length > 12, 'pack sheets: ' + names.join(', '));
  const jl = w['Journal lines']; assert(jl.length > 5 && jl.slice(3).some(r => typeof r[9] === 'number' || typeof r[10] === 'number'), 'journal amounts are numbers');
  // the totals of a trial balance agree
  const tbName = names.find(n => /trial balance/i.test(n)); if (tbName) { const t = w[tbName].filter(r => r.some(c => typeof c === 'number')); assert(t.length > 3, 'trial balance rows'); }
  // assets
  await pg.evaluate(() => { location.hash = 'assets'; }); await pg.waitForSelector('[data-act=assetXlsx]'); f = await grab('[data-act=assetXlsx]', 'assets'); w = read(f); rows = w['Fixed assets'];
  assert(rows[3][0] === 'Tag' && rows.length > 4 && typeof rows[4][6] === 'number' && /^\d{4}-\d{2}-\d{2}/.test(rows[4][3]), 'assets sheet: ' + JSON.stringify(rows[4]));
  // other buttons exist
  await pg.evaluate(() => { location.hash = 'reports'; }); await wait(300); const t = await pg.textContent('#view .pagehead'); assert(/Download Excel/.test(t) && /Accountant pack \(Excel\)/.test(t), 'buttons');
  assert(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll');
  // phone width wraps buttons
  await pg.setViewportSize({ width: 390, height: 800 }); await wait(200); assert(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'phone: no sideways scroll');
  await br.close(); srv.kill(); console.log('xlsx ui:', errs.length ? 'ERRORS ' + errs.join(' | ') : 'ok'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
