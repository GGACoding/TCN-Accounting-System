'use strict';
/* Per-record change history: what a field was before and after each save (documents, orders, contacts, items, accounts). */
const WATCH = { docs: 'Document', orders: 'Order', parties: 'Contact', items: 'Item', accounts: 'Account' };
const SKIP = new Set(['id', 'seen', 'at', 'by', 'back', 'progress', 'credits', 'payments', 'lines', 'items', 'tracking']);
const show = v => { if (v === undefined || v === null || v === '') return '(empty)'; if (typeof v === 'object') return JSON.stringify(v).slice(0, 80); return String(v).slice(0, 120); };
function fieldDiff(o, n) {
  const out = [];
  for (const k of new Set([...Object.keys(o), ...Object.keys(n)])) {
    if (SKIP.has(k)) continue;
    const e = v => v === undefined || v === null || v === '' || v === false, a = e(o[k]) ? '' : JSON.stringify(o[k]), b = e(n[k]) ? '' : JSON.stringify(n[k]); if (a !== b) out.push([k, show(o[k]), show(n[k])]);
  }
  const cnt = (x, k) => (Array.isArray(x[k]) ? x[k].length : 0);
  if (JSON.stringify(o.lines || o.items) !== JSON.stringify(n.lines || n.items)) out.push(['lines', cnt(o, 'lines') || cnt(o, 'items') + ' line(s)', 'changed']);
  if (cnt(n, 'payments') !== cnt(o, 'payments')) out.push(['payments', String(cnt(o, 'payments')), String(cnt(n, 'payments'))]);
  return out.slice(0, 30);
}
const labelOf = (t, x) => (x.number || x.no || x.name || x.sku || x.code || x.id || '').toString().slice(0, 80);
module.exports = function create(ctx) {
  const db = ctx.db;
  db.exec("CREATE TABLE IF NOT EXISTS changes(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, user_name TEXT NOT NULL DEFAULT '', tbl TEXT NOT NULL, rec TEXT NOT NULL, label TEXT NOT NULL DEFAULT '', diff TEXT NOT NULL); CREATE INDEX IF NOT EXISTS idx_changes_rec ON changes(tbl, rec, id)");
  const ins = db.prepare('INSERT INTO changes(at,user_name,tbl,rec,label,diff) VALUES(?,?,?,?,?,?)');
  function record(plan, oldOf, user) {
    const at = new Date().toISOString();
    for (const [t, d] of plan) {
      if (!WATCH[t]) continue;
      for (const [x] of d.put) {
        const raw = oldOf(t, x.id); if (!raw) continue; // creation is already in the activity log
        const f = fieldDiff(JSON.parse(raw), x); if (f.length) ins.run(at, user ? user.name : '', t, x.id, labelOf(t, x), JSON.stringify(f));
      }
    }
  }
  const list = (tbl, rec, limit) => db.prepare('SELECT at,user_name,label,diff FROM changes WHERE tbl=? AND rec=? ORDER BY id DESC LIMIT ?').all(tbl, rec, Math.min(200, limit || 100)).map(r => ({ at: r.at, by: r.user_name, label: r.label, changes: JSON.parse(r.diff) }));
  return { record, list };
};
module.exports.fieldDiff = fieldDiff;
