/* ===== Messenger: direct messages and group channels between logins ===== */
ui.chat = { loaded: false, sum: null, open: null, msgs: [], lastId: 0, draft: '', task: null, ng: null, err: '', from: 'acct' };
let CHAT_BUSY = false;
const chatUnread = () => (ui.chat.sum ? ui.chat.sum.unread : 0);
const chatChip = () => `<button class="btn ghost sm chatchip" data-act="openChat" aria-label="Messages${chatUnread() ? ', ' + chatUnread() + ' unread' : ''}">${icon('chat')}<span class="hide-s">Messages</span>${chatUnread() ? `<span class="badge" aria-hidden="true">${chatUnread() > 99 ? '99+' : chatUnread()}</span>` : ''}</button>`;
const chatTime = ms => { const d = new Date(ms), t = d.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? t : d.toLocaleDateString('en-PH', { day: 'numeric', month: 'short' }) + ', ' + t; };
const chatDay = ms => new Date(ms).toLocaleDateString('en-PH', { weekday: 'long', day: 'numeric', month: 'long' });
const chatIni = n => esc((n || '?').replace(/[^\p{L}\s]/gu, '').trim().split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase());
const chatCur = () => (ui.chat.sum ? ui.chat.sum.channels.find(c => c.id === ui.chat.open) : null);


/* ---- Alerts for new messages: a pop-up in the app, a short sound, and a browser or phone notification when allowed ---- */
const NOTE = { sound: (() => { try { return localStorage.getItem('tcn-note-sound') !== '0'; } catch (e) { return true; } })(), ctx: null };
const noteState = () => ('Notification' in window ? Notification.permission : 'unsupported');
const PUSH_OK = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const b64uBytes = s => { const b = atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
const bytesB64u = a => btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/* Register this browser for alerts that arrive even when the app is closed. ask = show the permission prompt (needs a tap). */
async function pushSync(ask) {
  if (!PUSH_OK() || !ME) return false;
  try {
    if (Notification.permission !== 'granted') { if (!ask) return false; if (await Notification.requestPermission() !== 'granted') return false; }
    const reg = await navigator.serviceWorker.ready, { key } = await api('GET', '/api/push/key');
    let sub = await reg.pushManager.getSubscription();
    if (sub && sub.options && sub.options.applicationServerKey && bytesB64u(sub.options.applicationServerKey) !== key) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uBytes(key) });
    await api('POST', '/api/push/subscribe', { subscription: sub.toJSON() }); return true;
  } catch (e) { return false; }
}
/* On sign out, this device stops receiving this person's alerts. */
async function pushDrop() { try { if (!PUSH_OK()) return; const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription(); if (sub) await api('POST', '/api/push/unsubscribe', { endpoint: sub.endpoint }); } catch (e) { /* signing out must not fail because of alerts */ } }
function chatBeep() {
  if (!NOTE.sound) return;
  try {
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const c = NOTE.ctx = NOTE.ctx || new A(); if (c.state === 'suspended') c.resume();
    const o = c.createOscillator(), g = c.createGain(), t0 = c.currentTime; o.type = 'sine'; o.frequency.setValueAtTime(880, t0); o.frequency.setValueAtTime(1175, t0 + 0.12);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35); o.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + 0.4);
  } catch (e) { /* sound is optional */ }
}
function msgToast(id, title, body) {
  let t = document.getElementById('msgtoast'); if (!t) { t = document.createElement('button'); t.id = 'msgtoast'; t.type = 'button'; t.className = 'msgtoast'; document.body.appendChild(t); }
  t.dataset.act = 'chatNoteOpen'; t.dataset.id = id; t.setAttribute('aria-live', 'polite'); t.innerHTML = '<b>' + esc(title) + '</b><span>' + esc(body) + '</span>';
  t.classList.add('show'); clearTimeout(msgToast.t); msgToast.t = setTimeout(() => t.classList.remove('show'), 8000);
}
function chatNotify(sum, prev) {
  if (!prev) return;
  const viewing = ui.area === 'chat' && ui.tab === 'chat' && !document.hidden;
  const fresh = sum.channels.filter(ch => { const p = prev.channels.find(x => x.id === ch.id); return ch.unread > (p ? p.unread : 0) && ch.last && ch.last.by !== 'You' && !(viewing && ch.id === ui.chat.open); });
  if (!fresh.length) return;
  const ch = fresh[0], title = ch.kind === 'dm' ? ch.name : ch.name, body = (ch.kind === 'dm' ? '' : ch.last.by + ': ') + ch.last.text + (fresh.length > 1 ? '  (+' + (fresh.length - 1) + ' more chat' + (fresh.length > 2 ? 's' : '') + ')' : '');
  chatBeep();
  if (!document.hidden) msgToast(ch.id, title, body);
  if (noteState() === 'granted' && (document.hidden || !viewing)) {
    const opts = { body, tag: 'tcn-chat-' + ch.id, icon: '/icon-192.png', badge: '/icon-192.png', data: { channel: ch.id } };
    const fallback = () => { try { new Notification(title, opts); } catch (e) { /* not allowed here */ } };
    if (navigator.serviceWorker && navigator.serviceWorker.ready) navigator.serviceWorker.ready.then(r => r.showNotification(title, opts)).catch(fallback); else fallback();
  }
}

async function chatLoad(full) {
  if (!ME || CHAT_BUSY) return; CHAT_BUSY = true;
  try {
    const c = ui.chat, sum = await api('GET', '/api/chat'); const before = c.sum ? c.sum.unread : -1, prevSum = c.sum; c.sum = sum; c.loaded = true; chatNotify(sum, prevSum);
    let changed = before !== sum.unread || full;
    if (c.open && ui.tab === 'chat' && ui.area === 'chat') {
      if (!sum.channels.some(x => x.id === c.open)) { c.open = null; c.msgs = []; c.lastId = 0; changed = true; }
      else { const j = await api('GET', '/api/chat/msgs?channel=' + encodeURIComponent(c.open) + '&after=' + (full ? 0 : c.lastId)); if (full) { c.msgs = []; } if (j.msgs.length) { c.msgs = c.msgs.concat(j.msgs); c.lastId = c.msgs[c.msgs.length - 1].id; changed = true; }
        const cur = sum.channels.find(x => x.id === c.open); if (cur && cur.unread && !document.hidden) { await api('POST', '/api/chat/read', { channel: c.open, seq: c.lastId }); cur.unread = 0; sum.unread = sum.channels.reduce((n, x) => n + x.unread, 0); changed = true; } }
    }
    if (changed) chatPaint();
  } catch (e) { if (e.status === 401) fail(e); }
  CHAT_BUSY = false;
}
/* Redraw without losing what is being typed: only the list, thread and badge are replaced. */
function chatPaint() {
  if (ui.area === 'chat' && ui.tab === 'chat') {
    const l = document.getElementById('chat-list'), m = document.getElementById('chat-msgs');
    if (l && m) { const atEnd = m.scrollHeight - m.scrollTop - m.clientHeight < 80; l.innerHTML = chatListHTML(); m.innerHTML = chatMsgsHTML(); if (atEnd) m.scrollTop = m.scrollHeight; const h = document.getElementById('chat-head'); if (h) h.innerHTML = chatHeadHTML(); }
    else if (!editing()) render();
  } else if (ME && !editing() && !formOpen()) render();
  document.title = (chatUnread() ? '(' + chatUnread() + ') ' : '') + document.title.replace(/^\(\d+\) /, '');
  try { if (navigator.setAppBadge) { if (chatUnread()) navigator.setAppBadge(chatUnread()); else navigator.clearAppBadge(); } } catch (e) { /* badge is optional */ }
}
function chatListHTML() {
  const c = ui.chat, chs = c.sum ? c.sum.channels : [], row = x => `<button type="button" class="chat-row ${x.id === c.open ? 'on' : ''}" data-act="chatOpen" data-id="${esc(x.id)}"><span class="avatar sm ${x.kind === 'dm' ? '' : 'grp'}" aria-hidden="true">${x.kind === 'dm' ? chatIni(x.name) : icon('people')}</span><span class="chat-meta"><b>${esc(x.name)}</b><span class="small muted">${x.last ? esc(x.last.by + ': ' + x.last.text) : (x.kind === 'dm' ? 'Say hello' : 'No messages yet')}</span></span>${x.unread ? `<span class="badge">${x.unread}</span>` : ''}</button>`;
  const groups = chs.filter(x => x.kind !== 'dm'), dms = chs.filter(x => x.kind === 'dm').sort((a, b) => ((b.last && b.last.at) || 0) - ((a.last && a.last.at) || 0) || a.name.localeCompare(b.name));
  return `<div class="gl">Groups</div>${groups.map(row).join('')}<div class="gl">People</div>${dms.length ? dms.map(row).join('') : '<p class="small muted" style="padding:6px 10px">Nobody else has a login yet.</p>'}`;
}
function chatHeadHTML() {
  const x = chatCur(); if (!x) return '';
  return `<button type="button" class="btn ghost sm chat-back" data-act="chatClose" aria-label="Back to conversations">&larr;</button><div class="chat-title"><b>${esc(x.name)}</b><span class="small muted">${x.kind === 'dm' ? 'Direct message' : esc(x.members.length + ' people')}</span></div>${x.kind === 'group' && x.owner ? '<button type="button" class="btn ghost sm" data-act="chatGroupEdit">Edit group</button>' : ''}`;
}
function chatMsgsHTML() {
  const c = ui.chat, x = chatCur(); if (!x) return ''; if (!c.msgs.length) return `<p class="muted" style="margin:auto;text-align:center">${x.kind === 'dm' ? 'No messages yet. Say hello to ' + esc(x.name.split(' ')[0]) + '.' : 'No messages yet.'}</p>`;
  let day = '', out = '';
  c.msgs.forEach((m, i) => { const d = chatDay(m.at); if (d !== day) { day = d; out += `<div class="chat-day">${esc(d)}</div>`; } const mine = m.user === c.sum.me, prev = c.msgs[i - 1], cont = prev && prev.user === m.user && m.at - prev.at < 300000 && chatDay(prev.at) === d;
    out += `<div class="msg ${mine ? 'me' : ''} ${cont ? 'cont' : ''}">${!mine && !cont && x.kind !== 'dm' ? `<div class="msg-name">${esc(m.name)}</div>` : ''}<div class="bubble">${m.task ? `<button type="button" class="msg-task" data-act="chatTask" data-id="${esc(m.task.id)}">${icon('list')}<span>Task: ${esc(m.task.title)}</span></button>` : ''}<span style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(m.text)}</span></div><div class="msg-time small muted">${chatTime(m.at)}</div></div>`; });
  return out;
}
function chatGroupForm() {
  const g = ui.chat.ng, people = (ui.chat.sum.people || []).filter(p => p.id !== ui.chat.sum.me);
  return `<form class="panel stack" data-form="chatgroup" novalidate><h2>${g.id ? 'Edit group' : 'New group'}</h2>
    <label class="f" for="cg-name">Group name<input id="cg-name" value="${esc(g.name)}" data-bind="chat.ng.name" maxlength="60" placeholder="Sales team, Installers, Site A…"></label>
    <fieldset class="stack" style="border:1px solid var(--line);border-radius:8px;padding:10px"><legend class="small muted">Who is in it (you are always included)</legend>
      <div class="grid2">${people.map(p => `<label class="row" style="align-items:center;gap:8px"><input type="checkbox" data-act="chatNgToggle" data-id="${p.id}" ${g.members[p.id] ? 'checked' : ''}> <span>${esc(p.name)}</span></label>`).join('') || '<span class="muted small">Nobody else has a login yet.</span>'}</div></fieldset>
    ${ui.chat.err ? `<div class="err" role="alert">${esc(ui.chat.err)}</div>` : ''}
    <div class="row"><button class="btn" type="submit">${g.id ? 'Save group' : 'Create group'}</button><button type="button" class="btn ghost" data-act="chatNgClose">Cancel</button>
      ${g.id ? (g.askDel ? '<span class="small">Delete this group and all its messages?</span><button type="button" class="btn danger sm" data-act="chatGroupDelete">Delete</button><button type="button" class="btn ghost sm" data-act="chatNoDelete">Keep</button>' : '<button type="button" class="btn ghost sm" data-act="chatAskDelete">Delete group</button>') : ''}</div></form>`;
}
function chatAlertBtns() {
  const s = noteState(), snd = `<button class="btn ghost sm" data-act="chatSound" aria-pressed="${NOTE.sound}">Sound ${NOTE.sound ? 'on' : 'off'}</button>`;
  if (s === 'granted') return snd + '<span class="chip good">Alerts on</span>';
  if (s === 'denied') return snd + '<span class="muted small" style="max-width:240px">Alerts are blocked. Allow notifications for this site in your browser settings.</span>';
  if (s === 'unsupported') return snd;
  return snd + '<button class="btn ghost sm" data-act="chatAlerts">Turn on alerts</button>';
}
function viewChat() {
  const c = ui.chat; if (!c.loaded) { chatLoad(true); return '<div class="pagehead"><div><h1>Messages</h1></div></div><div class="empty">Loading…</div>'; }
  if (c.ng) return `<div class="pagehead"><div><h1>Messages</h1><p class="help">Message anyone with a login, or start a group.</p></div></div>${chatGroupForm()}`;
  const x = chatCur();
  return `<div class="pagehead"><div><h1>Messages</h1><p class="help">Message anyone with a login, or start a group.</p></div><div class="row">${chatAlertBtns()}<button class="btn ghost" data-act="chatNewGroup">New group</button><button class="btn ghost" data-act="chatLeave">Back to the app</button></div></div>
  <div class="chat ${x ? 'has-open' : ''}"><nav class="chat-list" id="chat-list" aria-label="Conversations">${chatListHTML()}</nav>
    <section class="chat-thread" aria-label="Conversation">${x ? `<div class="chat-head" id="chat-head">${chatHeadHTML()}</div><div class="chat-msgs" id="chat-msgs" role="log" aria-live="polite">${chatMsgsHTML()}</div>
      <form class="chat-form" data-form="chatsend" novalidate>${c.task ? `<div class="chat-attach small"><span>${icon('list')} Task: ${esc(c.task.title)}</span><button type="button" class="btn ghost sm" data-act="chatTaskClear" aria-label="Remove task">&times;</button></div>` : ''}${c.err ? `<div class="err" role="alert">${esc(c.err)}</div>` : ''}
        <div class="row" style="flex-wrap:nowrap"><input id="chat-text" value="${esc(c.draft)}" data-bind="chat.draft" maxlength="2000" autocomplete="off" placeholder="Write a message" aria-label="Message" style="flex:1;min-width:0"><button class="btn" type="submit">Send</button></div></form>` : '<div class="chat-empty muted">Choose a person or group to start.</div>'}</section></div>`;
}
const CHAT_ACTIONS = {
  chatAlerts: async () => { let ok = false; try { ok = PUSH_OK() ? await pushSync(true) : (await Notification.requestPermission()) === 'granted'; } catch (e) { /* shown below */ } render(); toast(ok ? 'Alerts are on' : noteState() === 'denied' ? 'Alerts are blocked in your browser settings' : 'Alerts could not be turned on here'); },
  chatSound: () => { NOTE.sound = !NOTE.sound; try { localStorage.setItem('tcn-note-sound', NOTE.sound ? '1' : '0'); } catch (e) { /* ignore */ } if (NOTE.sound) chatBeep(); render(); },
  chatNoteOpen: b => { const id = b.dataset.id, t = document.getElementById('msgtoast'); if (t) t.classList.remove('show'); ACTIONS.openChat(); ACTIONS.chatOpen({ dataset: { id } }); },
  openChat: () => { ui.chat.from = ui.area || 'acct'; if (ui.chat.from === 'chat') ui.chat.from = 'acct'; ui.area = 'chat'; ui.tab = 'chat'; ui.menu = false; resetUi(); ui.chat.ng = null; ui.chat.err = ''; ui.chat.loaded = false; render(); window.scrollTo(0, 0); },
  chatLeave: () => { const back = ui.chat.from; ui.area = areasOf().includes(back) ? back : (areasOf()[0] || 'acct'); if (gateOn() && !areasOf().includes(back)) ui.area = null; ui.tab = ''; ui.chat.open = null; resetUi(); render(); },
  chatOpen: b => { const c = ui.chat; c.open = b.dataset.id; c.msgs = []; c.lastId = 0; c.err = ''; const x = chatCur(); render(); chatLoad(true).then(() => { const m = document.getElementById('chat-msgs'); if (m) m.scrollTop = m.scrollHeight; const t = document.getElementById('chat-text'); if (t && !matchMedia('(max-width:700px)').matches) t.focus(); }); },
  chatClose: () => { ui.chat.open = null; ui.chat.msgs = []; ui.chat.task = null; render(); },
  chatTask: b => { if (ME.acct) { ui.area = 'teams'; ui.tab = 'tracker'; resetUi(); render(); } },
  chatTaskClear: () => { ui.chat.task = null; render(); },
  chatNewGroup: () => { ui.chat.ng = { id: '', name: '', members: {} }; ui.chat.err = ''; render(); },
  chatNgClose: () => { ui.chat.ng = null; ui.chat.err = ''; render(); },
  chatNgToggle: b => { const g = ui.chat.ng; g.members[b.dataset.id] = !g.members[b.dataset.id]; },
  chatGroupEdit: () => { const x = chatCur(); const m = {}; x.members.forEach(id => { if (id !== ui.chat.sum.me) m[id] = true; }); ui.chat.ng = { id: x.id, name: x.name, members: m, askDel: false }; ui.chat.err = ''; render(); },
  chatAskDelete: () => { ui.chat.ng.askDel = true; render(); }, chatNoDelete: () => { ui.chat.ng.askDel = false; render(); },
  chatGroupDelete: async () => { try { await api('POST', '/api/chat/group/' + ui.chat.ng.id, { delete: true }); ui.chat.ng = null; ui.chat.open = null; ui.chat.msgs = []; await chatLoad(true); render(); toast('Group deleted'); } catch (e) { ui.chat.err = e.message; render(); } },
  /* Remind someone about a task from the tracker: opens a message to the assignee with the task attached. */
  chatRemind: async b => {
    const t = (S.tasks || []).find(x => x.id === b.dataset.id); if (!t) return; const p = ((ui.chat.sum && ui.chat.sum.people) || []).find(x => x.username === t.assignee);
    let sum = ui.chat.sum; if (!sum) { try { sum = ui.chat.sum = await api('GET', '/api/chat'); } catch (e) { toast(e.message); return; } }
    const who = sum.people.find(x => x.username === t.assignee); if (!who) { toast('That person has no active login to message.'); return; }
    if (who.id === sum.me) { toast('That task is assigned to you.'); return; }
    ui.chat.from = 'teams'; ui.area = 'chat'; ui.tab = 'chat'; resetUi(); ui.chat.ng = null; ui.chat.loaded = true; ui.chat.open = 'd' + Math.min(sum.me, who.id) + '-' + Math.max(sum.me, who.id); ui.chat.msgs = []; ui.chat.lastId = 0;
    ui.chat.task = { id: t.id, title: t.title }; ui.chat.draft = 'Reminder: "' + t.title + '"' + (t.due ? ' is due ' + fmtDate(t.due) + '.' : '.') + ' Can you update me?'; render(); chatLoad(true);
  },
};
const CHAT_FORMS = {
  chatsend: async () => {
    const c = ui.chat, text = c.draft.trim(); if (!text || !c.open) return; c.err = '';
    try { await api('POST', '/api/chat/send', { channel: c.open, text, task: c.task ? c.task.id : undefined }); c.draft = ''; c.task = null; const t = document.getElementById('chat-text'); if (t) t.value = ''; await chatLoad(false); const m = document.getElementById('chat-msgs'); if (m) m.scrollTop = m.scrollHeight; render(); const t2 = document.getElementById('chat-text'); if (t2) t2.focus(); }
    catch (e) { c.err = e.message; render(); }
  },
  chatgroup: async () => {
    const g = ui.chat.ng, members = Object.keys(g.members).filter(k => g.members[k]).map(Number);
    try { if (g.id) await api('POST', '/api/chat/group/' + g.id, { name: g.name, members }); else { const j = await api('POST', '/api/chat/group', { name: g.name, members }); ui.chat.open = j.id; ui.chat.msgs = []; ui.chat.lastId = 0; } ui.chat.ng = null; ui.chat.err = ''; await chatLoad(true); render(); toast('Group saved'); }
    catch (e) { ui.chat.err = e.message; render(); }
  },
};
/* Check for new messages: every 4 seconds on the Messages page, every 8 seconds elsewhere, every 32 seconds when the tab is in the background. */
let CHAT_TICK = 0;
setInterval(() => { if (!ME) return; CHAT_TICK++; const every = document.hidden ? 8 : ui.area === 'chat' ? 1 : 2; if (CHAT_TICK % every === 0) chatLoad(false); }, 4000);
