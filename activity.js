'use strict';
/* Activity log: who did what, when, for which client.
   It is built from the change itself (what the saved records looked like before and after), so every screen and every
   action is covered without each one having to remember to log. Rows stay in the database with the books. */
const DOC = { invoice: 'Invoice', bill: 'Bill' };
const ORDER = { quote: 'Quotation', so: 'Sales order', jo: 'Job order', po: 'Purchase order', dr: 'Delivery receipt' };
const STATUS = { todo: 'To do', doing: 'In progress', review: 'In review', done: 'Done' };
const PSTATUS = { active: 'in progress', hold: 'on hold', done: 'completed', cancelled: 'cancelled' };
const peso = c => '₱' + (Math.abs(c) / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const WATCH = new Set(['docs', 'orders', 'tasks', 'projects', 'parties', 'entries']);
const dayIso = d => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d + 'T12:00:00+08:00').toISOString() : '');

/* The events a change produced. `books` is the state after the change; old/new are one record each. */
function context(books) {
  const parties = books.parties || [], byId = new Map(parties.map(p => [p.id, p])), byName = new Map(parties.map(p => [p.name, p]));
  const projects = books.projects || [], pjName = new Map(projects.map(p => [p.name, p])), pjId = new Map(projects.map(p => [p.id, p]));
  const partyOf = (o, pj) => {
    if (o.partyId && byId.has(o.partyId)) return { party: byId.get(o.partyId).name, party_id: o.partyId };
    if (o.party) { const p = byName.get(o.party); return { party: o.party, party_id: p ? p.id : '' }; }
    const j = pj || (o.project && pjName.get(o.project));
    if (j && j.customer) { const p = byName.get(j.customer); return { party: j.customer, party_id: p ? p.id : '' }; }
    return { party: '', party_id: '' };
  };
  return { partyOf, pjName, pjId, byName };
}
function pureEvents(table, old, nw, c, nameOf) {
  const out = [], add = (kind, text, o, extra) => out.push(Object.assign({ kind, text, party: '', party_id: '', project: (o && o.project) || '', ref: '', amount: 0 }, extra || {}));
  if (table === 'docs') {
    const kind = DOC[nw.kind] || nw.kind, pp = c.partyOf(nw), inv = nw.kind === 'invoice', lbl = kind + ' ' + nw.number;
    if (!old) {
      add(inv ? 'invoice' : 'bill', inv ? lbl + ' issued to ' + (nw.party || 'customer') + (nw.replaces ? ' (replaces ' + nw.replaces + ')' : '') : lbl + ' recorded from ' + (nw.party || 'supplier') + (nw.ref ? ' (their ref ' + nw.ref + ')' : ''), nw, Object.assign({ ref: nw.number, amount: nw.total || 0, at: nw.at || dayIso(nw.date), by: nw.by }, pp));
      (nw.payments || []).forEach(p => add('payment', inv ? 'Payment received on ' + lbl : 'Payment made on ' + lbl, nw, Object.assign({ ref: nw.number, amount: p.amount, at: dayIso(p.date) || undefined }, pp)));
    } else {
      (nw.payments || []).slice((old.payments || []).length).forEach(p => add('payment', inv ? 'Payment received on ' + lbl + ' from ' + (nw.party || 'customer') : 'Payment made on ' + lbl + ' to ' + (nw.party || 'supplier'), nw, Object.assign({ ref: nw.number, amount: p.amount }, pp)));
      if (nw.void && !old.void) add(inv ? 'invoice' : 'bill', lbl + ' voided' + (nw.replacedBy ? ', replaced by ' + nw.replacedBy : ''), nw, Object.assign({ ref: nw.number, amount: nw.total || 0 }, pp));
    }
  } else if (table === 'orders') {
    const lbl = (ORDER[nw.kind] || nw.kind) + ' ' + nw.number, pp = c.partyOf(nw);
    if (!old) add('order', lbl + (nw.kind === 'po' ? ' created for ' : ' created for ') + (nw.party || 'client'), nw, Object.assign({ ref: nw.number, amount: nw.total || 0, at: nw.at || dayIso(nw.date), by: nw.by }, pp));
    else if (old.status !== nw.status) add('order', lbl + ' is now ' + String(nw.status).replace(/_/g, ' '), nw, Object.assign({ ref: nw.number, amount: nw.total || 0 }, pp));
  } else if (table === 'tasks') {
    const pj = c.pjId.get(nw.projectId), pp = c.partyOf({}, pj), title = '"' + nw.title + '"', o = { project: pj ? pj.name : '' };
    if (!old) add('task', 'Task ' + title + ' created' + (nw.assignee ? ', assigned to ' + nameOf(nw.assignee) : ' (not assigned yet)'), o, Object.assign({ at: dayIso(nw.start || nw.due) || undefined }, pp));
    else {
      if (old.assignee !== nw.assignee) add('task', 'Task ' + title + (nw.assignee ? (old.assignee ? ' reassigned from ' + nameOf(old.assignee) + ' to ' + nameOf(nw.assignee) : ' assigned to ' + nameOf(nw.assignee)) : ' unassigned (was ' + nameOf(old.assignee) + ')'), o, pp);
      if (old.status !== nw.status) add('task', 'Task ' + title + (nw.status === 'done' ? ' marked done' : ' moved to ' + (STATUS[nw.status] || nw.status)), o, pp);
      if (old.due !== nw.due && nw.due && old.due) add('task', 'Task ' + title + ' due date changed to ' + nw.due, o, pp);
    }
  } else if (table === 'projects') {
    const pp = c.partyOf({}, nw), o = { project: nw.name };
    if (!old) add('project', 'Project "' + nw.name + '" created', o, pp);
    else if (old.status !== nw.status) add('project', 'Project "' + nw.name + '" is now ' + (PSTATUS[nw.status] || nw.status), o, pp);
  } else if (table === 'parties') {
    if (!old) add('contact', 'Contact "' + nw.name + '" added as ' + nw.kind, {}, { party: nw.name, party_id: nw.id });
  } else if (table === 'entries') {
    if (!old && (nw.source === 'manual' || nw.source === 'deposit')) { const pp = c.partyOf(nw); add('journal', 'Journal entry ' + nw.no + ': ' + (nw.memo || '').slice(0, 120), nw, Object.assign({ ref: nw.no, at: nw.at || dayIso(nw.date), by: nw.by }, pp)); }
  }
  return out;
}


module.exports = function create(ctx) {
  const db = ctx.db;
  db.exec(`CREATE TABLE IF NOT EXISTS activity(
    id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, user_id INTEGER, user_name TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL, text TEXT NOT NULL,
    party TEXT NOT NULL DEFAULT '', party_id TEXT NOT NULL DEFAULT '', project TEXT NOT NULL DEFAULT '', ref TEXT NOT NULL DEFAULT '', amount INTEGER NOT NULL DEFAULT 0, seed INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS idx_activity_party ON activity(party_id, id); CREATE INDEX IF NOT EXISTS idx_activity_at ON activity(at)`);
  const insert = db.prepare('INSERT INTO activity(at,user_id,user_name,kind,text,party,party_id,project,ref,amount,seed) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
  const nameCache = new Map();
  const nameOf = u => { if (!u) return ''; if (!nameCache.has(u)) { const r = db.prepare('SELECT name FROM users WHERE username=?').get(u); nameCache.set(u, r ? r.name : u); } return nameCache.get(u); };

  const events = (t, o, n, c) => pureEvents(t, o, n, c, nameOf);

  /* Called by the server with the rows about to be saved. old(table,id) gives the saved version, or null. */
  function record(plan, books, oldOf, user) {
    if (!books) return;
    const c = context(books), rows = [], at = new Date().toISOString();
    for (const [t, d] of plan) {
      if (!WATCH.has(t)) continue;
      for (const [x] of d.put) { let o = oldOf(t, x.id); if (o) o = JSON.parse(o); rows.push(...events(t, o, x, c)); }
    }
    for (const e of rows) insert.run(at, user ? user.id : null, user ? user.name : '', e.kind, e.text.slice(0, 400), e.party, e.party_id, e.project, e.ref, e.amount, 0);
  }

  /* One-time fill from what already exists, so the log is useful on day one. Author is unknown unless the record kept it. */
  function seed(books) {
    if (!books) return;
    const c = context(books), rows = [];
    for (const d of books.docs || []) rows.push(...events('docs', null, d, c));
    for (const o of books.orders || []) rows.push(...events('orders', null, o, c));
    for (const k of books.tasks || []) rows.push(...events('tasks', null, k, c));
    for (const e of books.entries || []) rows.push(...events('entries', null, e, c));
    const dated = rows.filter(e => e.at).sort((a, b) => a.at.localeCompare(b.at));
    db.exec('BEGIN');
    try { for (const e of dated) insert.run(e.at, null, e.by || '', e.kind, e.text.slice(0, 400), e.party, e.party_id, e.project, e.ref, e.amount, 1); db.exec('COMMIT'); } catch (x) { db.exec('ROLLBACK'); throw x; }
  }
  function seedIfNeeded(books) {
    if (!books || ctx.getMeta('activity_seeded')) return;
    if (db.prepare('SELECT COUNT(*) n FROM activity').get().n === 0) seed(books);
    ctx.putMeta.run('activity_seeded', JSON.stringify(true));
  }
  function reset(books) { db.exec('DELETE FROM activity'); db.exec("DELETE FROM sqlite_sequence WHERE name='activity'"); ctx.putMeta.run('activity_seeded', JSON.stringify(false)); seedIfNeeded(books); }

  /* Reading */
  function list(q) {
    const w = [], a = [];
    if (q.party_id) { w.push('party_id=?'); a.push(q.party_id); } else if (q.party) { w.push('party=?'); a.push(q.party); }
    if (q.project) { w.push('project=?'); a.push(q.project); }
    if (q.user) { w.push('user_name=?'); a.push(q.user); }
    if (q.kinds && q.kinds.length) { w.push('kind IN (' + q.kinds.map(() => '?').join(',') + ')'); a.push(...q.kinds); }
    if (q.before) { w.push('id<?'); a.push(q.before); }
    const lim = Math.min(Math.max(Number(q.limit) || 60, 1), 200);
    const rows = db.prepare('SELECT id,at,user_name,kind,text,party,party_id,project,ref,amount,seed FROM activity' + (w.length ? ' WHERE ' + w.join(' AND ') : '') + ' ORDER BY id DESC LIMIT ' + (lim + 1)).all(...a);
    const more = rows.length > lim; if (more) rows.pop();
    return { rows, more };
  }
  const clients = () => db.prepare("SELECT party_id, party, COUNT(*) n, MAX(at) last FROM activity WHERE party<>'' GROUP BY party_id, party ORDER BY last DESC").all();
  const people = () => db.prepare("SELECT DISTINCT user_name FROM activity WHERE user_name<>'' ORDER BY user_name").all().map(r => r.user_name);
  return { record, seedIfNeeded, reset, list, clients, people };
};
module.exports.pure = { context, events: pureEvents };
