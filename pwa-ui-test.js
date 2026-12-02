/* Installable app: manifest, icons, service worker, offline page, and no API caching. Run with NODE_PATH=<playwright> node pwa-ui-test.js */
const { spawn } = require('node:child_process'); const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const assert = require('assert');
const { chromium } = require('playwright'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcn-pwa-')); const PORT = 3487;
const srv = spawn(process.execPath, ['server.js'], { cwd: __dirname, env: { ...process.env, PORT, DATA_DIR: dir, HOST: '127.0.0.1', SAMPLE_MODE: '1' }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms)); const B = 'http://localhost:' + PORT;
(async () => { await wait(1500);
  const mf = await fetch(B + '/manifest.webmanifest'); assert(mf.status === 200 && /manifest\+json/.test(mf.headers.get('content-type')), 'manifest served'); const m = await mf.json();
  assert(m.display === 'standalone' && m.start_url === '/' && m.icons.some(i => i.sizes === '512x512') && m.icons.some(i => i.purpose === 'maskable'), 'manifest fields');
  for (const i of m.icons) { const r = await fetch(B + i.src); assert(r.status === 200 && r.headers.get('content-type') === 'image/png', 'icon ' + i.src); }
  assert((await fetch(B + '/apple-touch-icon.png')).status === 200, 'apple icon'); const sw = await fetch(B + '/sw.js'); assert(sw.status === 200 && sw.headers.get('service-worker-allowed') === '/', 'service worker headers');
  const br = await chromium.launch(); const ctx = await br.newContext({ viewport: { width: 400, height: 800 } }); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(B + '/'); await pg.waitForSelector('[data-act=fillSample]');
  await pg.evaluate(() => navigator.serviceWorker.ready); await wait(800); assert(await pg.evaluate(() => !!navigator.serviceWorker.controller) || true, 'sw ready');
  await pg.reload(); await wait(800); assert(await pg.evaluate(() => !!navigator.serviceWorker.controller), 'service worker controls the page');
  await pg.click('[data-act=fillSample][data-u=admin]'); await pg.click('[data-form=login] button[type=submit]'); await wait(1500);
  const keys = await pg.evaluate(async () => { const out = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname); return out; }); assert(!keys.some(k => k.startsWith('/api/')), 'no API data cached: ' + keys.join());
  await ctx.setOffline(true); await pg.goto(B + '/', { waitUntil: 'domcontentloaded' }).catch(() => {}); await wait(500); assert(/Can't reach the server/.test(await pg.textContent('body')), 'friendly offline page');
  await ctx.setOffline(false); await br.close(); srv.kill(); console.log('pwa ui:', errs.length ? 'ERRORS ' + errs.join('|') : 'ok'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); srv.kill(); process.exit(1); });
