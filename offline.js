'use strict';
/* Offline copy: take the books to a desktop computer, work there, bring them back.
   Only one copy is live at a time, so nothing ever has to be merged: the copy that comes back replaces the online data.
   Online side:  check out (locks the books, makes the file)  ->  check in (replaces the data, unlocks)  or  cancel.
   Desktop side: load the file once  ->  work  ->  return (makes the file, copy becomes read-only). */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const FORMAT = 'tcn-offline-package';
const SKIP_META = new Set(['vapid', 'push_origin', 'offline_out', 'offline_pkg', 'offline_returned', 'last_download']);
const USER_COLS = ['id', 'username', 'name', 'role', 'pw_hash', 'active', 'created_at', 'can_payroll', 'can_acct', 'can_hr', 'emp_id', 'can_teams', 'mods'];
const SIDE = {
  item_images: ['id', 'data'], attach_data: ['id', 'data'], pics: ['id', 'data'], emp_files: ['id', 'data'],
  chat_channels: ['id', 'name', 'kind', 'created_by', 'created_at'], chat_members: ['channel', 'user_id'],
  chat_msgs: ['seq', 'channel', 'user_id', 'text', 'task_id', 'task_title', 'at'], chat_reads: ['user_id', 'channel', 'seq'],
  audit: ['id', 'at', 'user_id', 'user_name', 'action', 'detail'],
  activity: ['id', 'at', 'user_id', 'user_name', 'kind', 'text', 'party', 'party_id', 'project', 'ref', 'amount', 'seed'],
};
const LABELS = [['accounts', 'Accounts'], ['entries', 'Journal entries'], ['docs', 'Invoices, bills and receipts'], ['orders', 'Quotations and orders'], ['parties', 'Contacts'], ['items', 'Stock items'], ['petty', 'Petty cash claims'], ['pay_employees', 'Employees'], ['pay_runs', 'Payroll runs'], ['pay_dtr', 'Time records'], ['tasks', 'Tasks'], ['users', 'Logins'], ['chat_msgs', 'Messages']];
const ALLOW = /^\/api\/(login|logout|offline\/|push\/|chat\/read$|mgmt\/layout$)/;
const MAX_BODY = 200e6;

module.exports = function create(ctx) {
  const db = ctx.db, dir = path.join(ctx.DATA_DIR, 'offline');
  fs.mkdirSync(dir, { recursive: true });
  const dataTables = Object.values(ctx.BOOK_T).concat(Object.values(ctx.PAY_T));
  const allTables = () => ['users'].concat(dataTables, Object.keys(SIDE));
  const out = () => ctx.getMeta('offline_out'), copy = () => ctx.getMeta('offline_pkg'), returned = () => ctx.getMeta('offline_returned');
  const delMeta = k => db.prepare('DELETE FROM meta WHERE key=?').run(k);
  const loopback = req => /^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress || '');
  const minor = v => String(v || '').split('.').slice(0, 2).map(Number);
  const cmpMinor = (a, b) => { const x = minor(a), y = minor(b); return (x[0] - y[0]) || (x[1] - y[1]) || 0; };
  const rowCount = t => db.prepare('SELECT COUNT(*) n FROM ' + t).get().n;

  /* What the screens need to know. The public form is safe to show before sign-in. */
  function publicInfo() {
    if (ctx.OFFLINE_MODE) { const c = copy(); return { mode: 'copy', loaded: !!c, id: c ? c.id : null, business: c ? c.business : null, takenAt: c ? c.takenAt : null, returned: (returned() || {}).at || null }; }
    const o = out(); return { mode: 'online', out: o ? { id: o.id, at: o.at } : null };
  }
  function adminInfo() {
    const info = publicInfo(), o = out();
    if (info.mode === 'online' && o) info.out.by = o.byName;
    info.version = ctx.version;
    info.counts = LABELS.map(([t, l]) => ({ label: l, n: rowCount(t) }));
    return info;
  }

  /* Blocks changes (not reading) while the books live somewhere else. */
  function gate(method, pathname) {
    if (ctx.OFFLINE_MODE) {
      if (pathname === '/api/setup' && !copy()) return 'This is the offline copy. Load the file from your online system first.';
      if (method !== 'GET' && !ALLOW.test(pathname) && returned()) return 'This offline copy has been returned to the online system, so it is read-only. An administrator can reopen it under Offline copy.';
      return null;
    }
    if (method !== 'GET' && !ALLOW.test(pathname) && out()) return 'An offline session is in progress, so the books are read-only until it is checked back in. Ask an administrator.';
    return null;
  }

  function build(session) {
    const t = {};
    t.users = db.prepare('SELECT ' + USER_COLS.join(',') + ' FROM users ORDER BY id').all();
    for (const n of dataTables) t[n] = db.prepare('SELECT id,n,data FROM ' + n + ' ORDER BY n').all();
    for (const [n, cols] of Object.entries(SIDE)) t[n] = db.prepare('SELECT ' + cols.join(',') + ' FROM ' + n + ' ORDER BY ' + cols[0]).all();
    const meta = {}; for (const r of db.prepare('SELECT key,value FROM meta').all()) if (!SKIP_META.has(r.key)) meta[r.key] = r.value;
    t.meta = meta;
    return { format: FORMAT, v: 1, app: ctx.version, session, tables: t };
  }
  function writeFile(name, pkg) { const f = path.join(dir, name); fs.writeFileSync(f, JSON.stringify(pkg), { mode: 0o600 }); return f; }

  /* Looks at every row before anything is touched, so a damaged or wrong file changes nothing. */
  function clean(pkg) {
    const bad = ctx.bad;
    if (!pkg || pkg.format !== FORMAT || pkg.v !== 1 || !pkg.session || typeof pkg.session.id !== 'string' || !/^OS-[0-9]{8}-[0-9A-F]{4}$/.test(pkg.session.id) || !pkg.tables || typeof pkg.tables !== 'object') bad('This is not an offline file from the TCN Accounting System.');
    const T = pkg.tables, rows = {};
    const take = (name, cols, each) => {
      const a = T[name] === undefined && name === 'activity' ? [] : T[name]; if (!Array.isArray(a)) bad('The file is damaged (' + name + ' is missing).');
      rows[name] = a.map(r => {
        if (!r || typeof r !== 'object') bad('The file is damaged (' + name + ').');
        const o = {}; for (const c of cols) { const v = r[c] === undefined ? null : r[c]; if (!(v === null || typeof v === 'string' || typeof v === 'number')) bad('The file is damaged (' + name + ').'); o[c] = v; }
        if (each) each(o); return o;
      });
    };
    take('users', USER_COLS, o => {
      if (typeof o.username !== 'string' || !o.username || typeof o.name !== 'string' || !['admin', 'accounting', 'hr', 'management', 'sales', 'viewonly', 'staff', 'viewer'].includes(o.role) || typeof o.pw_hash !== 'string' || !/^s1\$/.test(o.pw_hash) || !Number.isInteger(o.id)) bad('The file is damaged (logins).');
      for (const c of ['active', 'can_payroll', 'can_acct', 'can_hr', 'can_teams']) if (o[c] !== 0 && o[c] !== 1) bad('The file is damaged (logins).');
      if (o.mods !== null && (typeof o.mods !== 'string' || o.mods.length > 2000)) bad('The file is damaged (logins).'); if (typeof o.created_at !== 'string') o.created_at = ''; if (typeof o.emp_id !== 'string') o.emp_id = '';
    });
    if (!rows.users.some(u => u.role === 'admin' && u.active === 1)) bad('The file has no active administrator, so it was not used.');
    for (const n of dataTables) take(n, ['id', 'n', 'data'], o => { if (typeof o.id !== 'string' || !o.id || !Number.isFinite(o.n) || typeof o.data !== 'string') bad('The file is damaged (' + n + ').'); try { if (JSON.parse(o.data).id !== o.id) throw 0; } catch (e) { bad('The file is damaged (' + n + ').'); } });
    for (const [n, cols] of Object.entries(SIDE)) take(n, cols);
    const m = T.meta; if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.settings !== 'string' || typeof m.seq !== 'string') bad('The file is damaged (business settings are missing).');
    const meta = {}; for (const [k, v] of Object.entries(m)) { if (typeof v !== 'string' || SKIP_META.has(k) || !/^[a-z_]{1,40}$/.test(k)) continue; try { JSON.parse(v); } catch (e) { bad('The file is damaged (settings).'); } meta[k] = v; }
    return { rows, meta, session: pkg.session, app: pkg.app };
  }
  const summary = c => LABELS.map(([t, l]) => ({ label: l, online: rowCount(t), offline: c.rows[t].length }));

  /* Replaces everything in one transaction. If anything fails, or the books do not balance, nothing changes. */
  function apply(c, o) {
    const cur = ctx.getMeta('rev') || 0;
    db.exec('BEGIN IMMEDIATE');
    try {
      const keep = o.sessionHash ? db.prepare('SELECT * FROM sessions WHERE token_hash=?').get(o.sessionHash) : null;
      const extra = o.auditSince ? db.prepare('SELECT at,user_id,user_name,action,detail FROM audit WHERE at>?').all(o.auditSince) : [];
      db.exec('DELETE FROM sessions');
      for (const t of allTables()) db.exec('DELETE FROM ' + t);
      db.exec('DELETE FROM meta WHERE key NOT IN (' + [...SKIP_META].map(k => "'" + k + "'").join(',') + ')');
      const ins = (t, cols, list) => { const st = db.prepare('INSERT INTO ' + t + '(' + cols.join(',') + ') VALUES(' + cols.map(() => '?').join(',') + ')'); for (const r of list) st.run(...cols.map(x => r[x])); };
      ins('users', USER_COLS, c.rows.users);
      for (const n of dataTables) ins(n, ['id', 'n', 'data'], c.rows[n]);
      for (const [n, cols] of Object.entries(SIDE)) ins(n, cols, c.rows[n]);
      for (const [k, v] of Object.entries(c.meta)) ctx.putMeta.run(k, v);
      ctx.putMeta.run('rev', JSON.stringify(Math.max(cur, Number(JSON.parse(c.meta.rev || '0')) || 0) + 1));
      for (const a of extra) db.prepare('INSERT INTO audit(at,user_id,user_name,action,detail) VALUES(?,?,?,?,?)').run(a.at, a.user_id, a.user_name, a.action, a.detail);
      if (keep && db.prepare('SELECT 1 FROM users WHERE id=? AND active=1').get(keep.user_id)) db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(keep.token_hash, keep.user_id, keep.expires_at);
      (o.clearMeta || []).forEach(delMeta);
      (o.setMeta || []).forEach(([k, v]) => ctx.putMeta.run(k, JSON.stringify(v)));
      ctx.loadAll();
      if (!ctx.getState()) throw new Error('The business settings could not be read.');
      const chk = ctx.core.integrity(ctx.getState()); if (!chk.ok) { const e = new Error('The books in this file do not balance, so it was not used. (' + chk.issues[0] + ')'); e.status = 400; throw e; }
      db.exec('COMMIT');
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch (x) { /* already closed */ }
      ctx.loadAll();
      if (e.status) throw e;
      const w = new Error('The file could not be used, and nothing was changed. (' + e.message + ')'); w.status = 400; throw w;
    }
    ctx.bumpHrev();
  }
  function safetyCopy(tag) {
    const f = path.join(dir, 'before-' + tag + '-' + new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16) + '.db');
    db.exec("VACUUM INTO '" + f.replace(/'/g, "''") + "'");
    fs.readdirSync(dir).filter(x => /^before-.*\.db$/.test(x)).sort().slice(0, -6).forEach(x => fs.unlinkSync(path.join(dir, x)));
    return f;
  }
  function stream(res, file, name) {
    const st = fs.statSync(file);
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': st.size, 'Content-Disposition': 'attachment; filename="' + name + '"', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  }
  const stamp = () => new Date().toISOString().slice(0, 10);
  let pending = null;

  async function handle(req, res, pathname, method, user) {
    if (!pathname.startsWith('/api/offline/')) return false;
    const { send, readJson } = ctx, fail = (s, m) => { send(res, s, { error: m }); return true; };
    const bodyOk = async lim => readJson(req, lim || 1e5);

    /* The desktop copy loads its file once, before anyone has a login. Only from the same computer. */
    if (pathname === '/api/offline/load' && method === 'POST') {
      if (!ctx.OFFLINE_MODE) return fail(400, 'This is the online system, not an offline copy.');
      if (copy()) return fail(409, 'This copy already holds data. To start again, close it, delete the offline-data folder and start it again.');
      if (!loopback(req)) return fail(403, 'The file can only be loaded on the computer that runs the offline copy.');
      const pkg = await readJson(req, MAX_BODY), c = clean(pkg);
      if (c.session.kind !== 'checkout') return fail(400, 'That file is not the one taken from the online system. Use the file from "Take the books offline".');
      if (cmpMinor(c.app, ctx.version) > 0) return fail(400, 'That file came from a newer version of the system (' + c.app + '). Update this offline copy first.');
      apply(c, { setMeta: [['offline_pkg', { id: c.session.id, business: c.session.business || '', takenAt: c.session.takenAt || '', takenBy: c.session.takenBy || '', loadedAt: new Date().toISOString() }]] });
      ctx.logAudit(null, 'offlineLoad', c.session.id);
      return send(res, 200, { ok: true, business: c.session.business || '', id: c.session.id }), true;
    }

    if (!user) return fail(401, 'Please sign in.');
    if (user.role !== 'admin') return fail(403, 'Only an administrator can do this.');

    if (pathname === '/api/offline/info' && method === 'GET') return send(res, 200, adminInfo()), true;

    /* ---- Online system ---- */
    if (pathname === '/api/offline/checkout' && method === 'POST') {
      await bodyOk();
      if (ctx.OFFLINE_MODE) return fail(400, 'This is an offline copy. Books are taken offline from the online system.');
      if (!ctx.getState()) return fail(400, 'The business has not been set up yet.');
      const o = out(); if (o) return fail(409, 'The books are already offline (' + o.id + ', taken ' + o.at.slice(0, 10) + ' by ' + o.byName + '). Check them in or cancel that session first.');
      const id = 'OS-' + stamp().replace(/-/g, '') + '-' + crypto.randomBytes(2).toString('hex').toUpperCase(), at = new Date().toISOString();
      const session = { id, kind: 'checkout', business: ctx.getState().settings.name, takenAt: at, takenBy: user.name, rev: ctx.getMeta('rev') || 0 };
      const file = id + '-checkout.json'; writeFile(file, build(session));
      ctx.putMeta.run('offline_out', JSON.stringify({ id, at, by: user.id, byName: user.name, file }));
      ctx.logAudit(user, 'offlineCheckout', id);
      return send(res, 200, { ok: true, id, at, size: fs.statSync(path.join(dir, file)).size }), true;
    }
    if (pathname === '/api/offline/package' && method === 'GET') {
      const o = out(); if (!o || ctx.OFFLINE_MODE) return fail(404, 'No offline session is open.');
      return stream(res, path.join(dir, o.file), 'tcn-take-offline-' + o.id + '.json'), true;
    }
    if (pathname === '/api/offline/cancel' && method === 'POST') {
      const b = await bodyOk(); const o = out();
      if (ctx.OFFLINE_MODE) return fail(400, 'This is an offline copy.');
      if (!o) return fail(409, 'No offline session is open.');
      if (b.confirm !== true) return fail(400, 'Please confirm.');
      delMeta('offline_out'); pending = null; ctx.logAudit(user, 'offlineCancel', o.id);
      return send(res, 200, { ok: true }), true;
    }
    if (pathname === '/api/offline/checkin' && method === 'POST') {
      const o = out();
      if (ctx.OFFLINE_MODE) return fail(400, 'This is an offline copy. Use "Return to the online system" here, then check the file in online.');
      if (!o) return fail(409, 'No offline session is open, so there is nothing to check in.');
      const pkg = await readJson(req, MAX_BODY), c = clean(pkg), warnings = [];
      if (c.session.kind !== 'return') return fail(400, 'That is the file you took offline, not the file made by the offline copy. In the offline copy choose "Return to the online system" and use that file.');
      if (c.session.id !== o.id) return fail(400, 'That file belongs to a different offline session (' + c.session.id + '). The open session is ' + o.id + '.');
      if (cmpMinor(c.app, ctx.version) > 0) return fail(400, 'That file was made by a newer version (' + c.app + ') than this server (' + ctx.version + '). Update the server first.');
      if (cmpMinor(c.app, ctx.version) < 0) warnings.push('The offline copy runs an older version (' + c.app + ') than this server (' + ctx.version + '). The data is still accepted.');
      pending = { token: crypto.randomBytes(16).toString('hex'), c, at: Date.now(), user: user.id };
      return send(res, 200, { token: pending.token, session: { id: c.session.id, takenAt: c.session.takenAt || '', exportedAt: c.session.exportedAt || '', exportedBy: c.session.exportedBy || '', business: c.session.business || '' }, summary: summary(c), warnings }), true;
    }
    if (pathname === '/api/offline/checkin/confirm' && method === 'POST') {
      const b = await bodyOk(), o = out();
      if (!o) return fail(409, 'No offline session is open.');
      if (!pending || pending.user !== user.id || Date.now() - pending.at > 15 * 60e3 || b.token !== pending.token) return fail(400, 'That check-in expired. Choose the file again.');
      const c = pending.c; pending = null;
      const m = /(?:^|;\s*)tcn_[a-z]+=([^;]+)/.exec(req.headers.cookie || '');
      safetyCopy('checkin');
      apply(c, { sessionHash: m ? ctx.sha(m[1]) : '', auditSince: o.at, clearMeta: ['offline_out'] });
      ctx.logAudit(user, 'offlineCheckin', o.id);
      return send(res, 200, { ok: true, id: o.id }), true;
    }

    /* ---- Desktop copy ---- */
    if (pathname === '/api/offline/export' && method === 'POST') {
      await bodyOk();
      if (!ctx.OFFLINE_MODE || !copy()) return fail(400, 'This is not an offline copy.');
      const c = copy(); ctx.logAudit(user, 'offlineReturn', c.id);
      const session = { id: c.id, kind: 'return', business: c.business, takenAt: c.takenAt, takenBy: c.takenBy, exportedAt: new Date().toISOString(), exportedBy: user.name };
      const file = 'return-' + c.id + '.json'; writeFile(file, build(session));
      ctx.putMeta.run('offline_returned', JSON.stringify({ at: session.exportedAt, by: user.name }));
      return send(res, 200, { ok: true, size: fs.statSync(path.join(dir, file)).size }), true;
    }
    if (pathname === '/api/offline/return' && method === 'GET') {
      const c = copy(); const file = c && path.join(dir, 'return-' + c.id + '.json');
      if (!ctx.OFFLINE_MODE || !c || !fs.existsSync(file)) return fail(404, 'The return file has not been made yet.');
      return stream(res, file, 'tcn-return-to-online-' + c.id + '.json'), true;
    }
    if (pathname === '/api/offline/reopen' && method === 'POST') {
      await bodyOk();
      if (!ctx.OFFLINE_MODE || !copy()) return fail(400, 'This is not an offline copy.');
      delMeta('offline_returned'); ctx.logAudit(user, 'offlineReopen', copy().id);
      return send(res, 200, { ok: true }), true;
    }
    return fail(404, 'Not found.');
  }
  return { gate, handle, publicInfo };
};
