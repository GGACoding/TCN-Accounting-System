const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('node:assert');
const { chromium } = require('playwright'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-s-')); const PORT = 3463;
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_DIR: dir, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => { await wait(1500); const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 1000, height: 800 } });
  await pg.goto('http://localhost:' + PORT + '/'); await pg.waitForSelector('[data-act=fillSample]'); 
  await pg.click('[data-act=fillSample][data-u=viewer]'); await pg.click('[data-form=login] button[type=submit]'); await wait(1500); await pg.waitForSelector('nav.side a, [data-act=chooseArea][data-k=acct]', { timeout: 3000 }); { const c = await pg.$('[data-act=chooseArea][data-k=acct]'); if (c) { await c.click(); await pg.waitForSelector('nav.side a'); } }
  const tabs = await pg.$$eval('nav.side a', a => a.map(x => x.getAttribute('href'))); assert(!tabs.includes('#team') && !tabs.includes('#import') && tabs.includes('#sales'), 'viewer tabs');
  await pg.click('[data-act=logout]'); await pg.waitForSelector('[data-act=fillSample]'); await pg.click('[data-act=fillSample][data-u=admin]'); await pg.click('[data-form=login] button[type=submit]'); await pg.waitForSelector('nav.side a[href="#team"], [data-act=chooseArea][data-k=acct]'); { const c = await pg.$('[data-act=chooseArea][data-k=acct]'); if (c) { await c.click(); await pg.waitForSelector('nav.side a'); } }
  await br.close(); srv.kill();
  const bad = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: 3464, DATA_DIR: dir + 'b', HOST: '0.0.0.0', SAMPLE_MODE: '1' }, stdio: 'pipe' }); let o = ''; bad.stderr.on('data', d => o += d); await wait(1000); assert(/only runs on this computer/.test(o), 'refuses non-local'); bad.kill(); console.log('sample mode ok'); process.exit(0);
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
