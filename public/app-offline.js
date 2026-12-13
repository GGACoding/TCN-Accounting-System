/* ===== Offline copy: take the books to a desktop computer, work there, bring them back =====
   Online:  Setup > Offline copy > Take the books offline (the online system becomes read-only) ... Check in the offline copy.
   Desktop: the offline copy loads the file once, people work as usual, an administrator returns it as a new file. */
let OFF = null; // what the server says about offline use; also known before anyone signs in
ui.off = null; ui.offErr = ''; ui.offBusy = ''; ui.offAsk = ''; ui.offReview = null;
const offTime = iso => (iso ? new Date(iso).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }) : '');
/* Keep only what the server sends to everyone, in the same order, so a poll can tell when something really changed. */
function offPub(j) {
  if (!j) return null;
  if (j.mode === 'copy') return { mode: 'copy', loaded: !!j.loaded, id: j.id || null, business: j.business || null, takenAt: j.takenAt || null, returned: j.returned || null };
  return { mode: 'online', out: j.out ? { id: j.out.id, at: j.out.at } : null };
}
function offSet(j) { const p = offPub(j); if (JSON.stringify(p) === JSON.stringify(OFF)) return false; OFF = p; return true; }

function offBanner() {
  if (!OFF) return '';
  const adm = !!ME && ME.role === 'admin', go = adm ? '<button class="btn sm" data-act="offGo">Open Offline copy</button>' : '';
  if (OFF.mode === 'copy') {
    if (!OFF.loaded) return '';
    return `<div class="off-banner ${OFF.returned ? 'ret' : ''}" role="status" id="off-banner"><p><b>${OFF.returned ? 'Offline copy: returned, now read-only.' : 'Offline copy.'}</b> ${OFF.returned ? 'This copy was returned to the online system. Do not change anything here.' : 'Everything you do stays on this computer until an administrator returns it to the online system.'} <span class="muted small">Taken from online ${esc(offTime(OFF.takenAt))}.</span></p>${go}</div>`;
  }
  if (OFF.out) return `<div class="off-banner" role="status" id="off-banner"><p><b>An offline session is in progress.</b> The books are read-only until an administrator checks the offline copy back in. <span class="muted small">Started ${esc(offTime(OFF.out.at))}.</span></p>${go}</div>`;
  return '';
}
function offAuthNote() {
  if (!OFF) return '';
  if (OFF.mode === 'copy') return `<p class="off-note"><b>Offline copy</b>${OFF.business ? ' of ' + esc(OFF.business) : ''}. Use your usual username and password.</p>`;
  if (OFF.out) return '<p class="off-note"><b>Offline session in progress.</b> You can sign in and look, but changes are paused until it is checked in.</p>';
  return '';
}
function offLoadView() {
  return `<div class="authbox panel"><div class="stack"><h1>Offline copy</h1>
    <p class="muted" style="margin:0">This computer works without internet. To begin, load the file taken from the online system. In the online system: Setup, then Offline copy, then <b>Take the books offline</b>.</p>
    <div class="row"><label class="btn" for="off-load-file" style="cursor:pointer">Choose the file</label><input id="off-load-file" type="file" accept=".json,application/json" data-change="offFile" data-kind="load" hidden></div>
    ${ui.offBusy ? `<p class="muted" role="status" style="margin:0">${esc(ui.offBusy)}</p>` : ''}${ui.offErr ? `<div class="err" role="alert">${esc(ui.offErr)}</div>` : ''}
    <p class="muted small" style="margin:0">Your usual logins will work here once the file is loaded. This only happens once on each computer.</p></div></div>`;
}

/* ---- Talking to the server ---- */
async function offRaw(url, text) {
  const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'tcn' }, body: text });
  let j = {}; try { j = await r.json(); } catch (e) { /* no body */ }
  if (!r.ok) { const err = new Error(j.error || 'Request failed (' + r.status + ')'); err.status = r.status; throw err; }
  return j;
}
function offDownload(url) { const a = document.createElement('a'); a.href = url; a.download = ''; document.body.appendChild(a); a.click(); a.remove(); }
async function loadOffline() {
  try { ui.off = await api('GET', '/api/offline/info'); offSet(ui.off); } catch (e) { ui.off = { error: true }; }
  if (ui.tab === 'setup') render();
}

/* ---- The card on the Setup page (administrators) ---- */
function offAsk(kind, title, text, yes, tone) {
  if (ui.offAsk !== kind) return '';
  return `<div class="off-ask" role="alertdialog" aria-label="${esc(title)}"><p style="margin:0"><b>${esc(title)}</b> ${text}</p><div class="row"><button class="btn${tone === 'bad' ? ' bad' : ''}" data-act="offRun" data-v="${kind}">${esc(yes)}</button><button class="btn ghost" data-act="offAskClear">Not now</button></div></div>`;
}
function offReviewHTML() {
  const r = ui.offReview; if (!r) return '';
  const s = r.session;
  return `<div class="off-review" id="off-review"><h3 style="margin:0">Check this before replacing the online data</h3>
    <p class="muted small" style="margin:0">Session ${esc(s.id)} · taken offline ${esc(offTime(s.takenAt))} · returned ${esc(offTime(s.exportedAt))}${s.exportedBy ? ' by ' + esc(s.exportedBy) : ''}</p>
    <div class="tblbox"><table style="min-width:360px"><thead><tr><th></th><th class="num">Online now</th><th class="num">Offline copy</th></tr></thead><tbody>${r.summary.map(x => `<tr><td>${esc(x.label)}</td><td class="num">${x.online}</td><td class="num"><b>${x.offline}</b>${x.offline !== x.online ? `<span class="muted small"> (${x.offline > x.online ? '+' : ''}${x.offline - x.online})</span>` : ''}</td></tr>`).join('')}</tbody></table></div>
    ${(r.warnings || []).map(w => `<div class="off-note">${esc(w)}</div>`).join('')}
    <p style="margin:0">The online data will be <b>replaced</b> by the offline copy. A safety copy of the current online data is kept on the server first. Everyone except you will need to sign in again.</p>
    <div class="row"><button class="btn" data-act="offRun" data-v="confirm">Replace the online data and unlock</button><button class="btn ghost" data-act="offReviewClear">Cancel</button></div></div>`;
}
function offlineCard() {
  const o = ui.off, head = t => `<div class="row" style="justify-content:space-between"><h2>Offline copy</h2>${t}</div>`;
  if (!o) return `<section class="panel stack" id="off-card">${head('')}<p class="muted small" style="margin:0">Loading…</p></section>`;
  if (o.error) return `<section class="panel stack" id="off-card">${head('')}<p class="muted small" style="margin:0">The offline screen could not be loaded. <button class="btn ghost sm" data-act="offReload">Try again</button></p></section>`;
  const busy = ui.offBusy ? `<p class="muted" role="status" style="margin:0">${esc(ui.offBusy)}</p>` : '', err = ui.offErr ? `<div class="err" role="alert">${esc(ui.offErr)}</div>` : '';
  const counts = `<p class="muted small" style="margin:0">Right now: ${o.counts.map(c => c.n + ' ' + c.label.toLowerCase()).join(', ')}.</p>`;
  if (o.mode === 'copy') {
    if (!o.loaded) return '';
    if (o.returned) return `<section class="panel stack" id="off-card">${head('<span class="chip bad">Returned, read-only</span>')}
      <p style="margin:0">This copy was returned on ${esc(offTime(o.returned))}. Take the file to the online system: sign in as an administrator, open Setup, Offline copy, and choose <b>Check in the offline copy</b>.</p>
      <div class="row"><a class="btn" href="/api/offline/return" download>Download the return file again</a><button class="btn ghost" data-act="offAsk" data-v="reopen">Reopen for editing</button></div>
      ${offAsk('reopen', 'Reopen this copy?', 'Anything you change from now on will not be in the file you already made. Make the return file again when you finish.', 'Reopen')}${busy}${err}</section>`;
    return `<section class="panel stack" id="off-card">${head('<span class="chip warn">Working offline</span>')}
      <p style="margin:0">Taken from the online system on ${esc(offTime(o.takenAt))} (${esc(o.id)}). When the internet is back and you are done here, return the work.</p>${counts}
      <div class="row"><button class="btn" data-act="offAsk" data-v="export">Return to the online system</button></div>
      ${offAsk('export', 'Make the return file?', 'This saves everything done here into one file and makes this copy read-only, so nothing changes after the file is made. Then check the file in on the online system.', 'Make the return file')}${busy}${err}</section>`;
  }
  if (o.out) return `<section class="panel stack" id="off-card">${head('<span class="chip warn">Offline session open</span>')}
      <p style="margin:0">Session <b>${esc(o.out.id)}</b> was started ${esc(offTime(o.out.at))} by ${esc(o.out.by)}. This online system is read-only until it is checked in or cancelled.</p>
      <div class="row"><label class="btn" for="off-in-file" style="cursor:pointer">Check in the offline copy</label><input id="off-in-file" type="file" accept=".json,application/json" data-change="offFile" data-kind="checkin" hidden>
        <a class="btn ghost" href="/api/offline/package" download>Download the file again</a><button class="btn ghost" data-act="offAsk" data-v="cancel">Cancel the session</button></div>
      <p class="muted small" style="margin:0">To check in, choose the <b>return file</b> made by the offline copy ("Return to the online system" there), not the file you took offline.</p>
      ${offAsk('cancel', 'Cancel the offline session?', 'The online system unlocks and keeps its current books. Anything done in the offline copy will <b>not</b> be brought back. Only do this if the offline copy was lost or is not needed.', 'Cancel the session and unlock', 'bad')}${offReviewHTML()}${busy}${err}</section>`;
  return `<section class="panel stack" id="off-card">${head('')}
      <p style="margin:0">Work on a desktop computer without internet, then bring the changes back. Only one copy is live at a time, so nothing can clash.</p>
      <ol class="off-steps"><li>Take the books offline here. You get one file, and this online system becomes read-only.</li><li>On the desktop computer, open <b>Start Offline Copy</b> and load that file. Use it as normal.</li><li>When done, choose <b>Return to the online system</b> there, then check the new file in here.</li></ol>${counts}
      <div class="row"><button class="btn" data-act="offAsk" data-v="checkout">Take the books offline</button></div>
      ${offAsk('checkout', 'Take the books offline?', 'This saves a file with all books, payroll, logins and attachments, and makes this online system read-only (people can still sign in and look). Keep the file safe: it holds everything.', 'Take offline and download')}${busy}${err}</section>`;
}

/* ---- Actions ---- */
async function offRun(kind) {
  ui.offErr = ''; ui.offBusy = kind === 'confirm' ? 'Replacing the online data…' : 'Working…'; ui.offAsk = ''; render();
  try {
    if (kind === 'checkout') { await api('POST', '/api/offline/checkout', {}); offDownload('/api/offline/package'); toast('Books are offline. Save the file that just downloaded.'); }
    else if (kind === 'cancel') { await api('POST', '/api/offline/cancel', { confirm: true }); ui.offReview = null; toast('Offline session cancelled'); }
    else if (kind === 'export') { await api('POST', '/api/offline/export', {}); offDownload('/api/offline/return'); toast('Return file made. Save it.'); }
    else if (kind === 'reopen') { await api('POST', '/api/offline/reopen', {}); toast('Reopened for editing'); }
    else if (kind === 'confirm') {
      const r = ui.offReview; await api('POST', '/api/offline/checkin/confirm', { token: r.token }); ui.offReview = null;
      await refreshState(); await refreshPayroll(); ui.sf = null; toast('Checked in. The online system is unlocked.');
    }
  } catch (e) { if (e.status === 401 && ME) { fail(e); return; } ui.offErr = e.message; }
  ui.offBusy = ''; await loadOffline(); render();
}
async function offFile(el) {
  const file = el.files && el.files[0]; if (!file) return;
  const kind = el.dataset.kind; el.value = '';
  ui.offErr = ''; ui.offReview = null; ui.offBusy = 'Reading ' + file.name + '…'; render();
  try {
    const text = await file.text();
    if (kind === 'load') {
      ui.offBusy = 'Loading the books. This can take a minute…'; render();
      await offRaw('/api/offline/load', text);
      const j = await api('GET', '/api/session'); offSet(j.offline); ui.auth.setupNeeded = j.setupNeeded; ui.auth.sample = null; toast('Loaded. Sign in with your usual login.');
    } else { ui.offBusy = 'Checking the file…'; render(); ui.offReview = await offRaw('/api/offline/checkin', text); }
  } catch (e) { ui.offErr = e.message || 'That file could not be read.'; }
  ui.offBusy = ''; render();
  if (ui.offReview) { const el2 = document.getElementById('off-review'); if (el2 && el2.scrollIntoView) el2.scrollIntoView({ block: 'center' }); }
}
const OFF_ACTIONS = {
  offGo: () => go('setup'),
  offAsk: b => { ui.offAsk = b.dataset.v; ui.offErr = ''; render(); },
  offAskClear: () => { ui.offAsk = ''; render(); },
  offReviewClear: () => { ui.offReview = null; render(); },
  offReload: () => { ui.off = null; render(); loadOffline(); },
  offRun: b => offRun(b.dataset.v),
};
const OFF_CHANGES = { offFile };
