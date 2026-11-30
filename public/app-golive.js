/* ===== Go-live checklist (administrators): is this system ready for real use? ===== */
ui.gl = null;
async function loadGolive() { try { ui.gl = await api('GET', '/api/golive'); } catch (e) { ui.gl = { error: true }; } if (ui.tab === 'setup') render(); }
function goliveItems() {
  const g = ui.gl, s = S.settings, items = [];
  const add = (ok, title, detail, go) => items.push({ ok, title, detail, go });
  add(!S.example, 'Sample data cleared', S.example ? 'You are still looking at the sample company. Use "Start over" below to begin with your own empty books.' : 'Your books hold your own data.');
  add(!!s.tin && !!s.address, 'Business details', s.tin && s.address ? 'Name, TIN and address are filled in. They print on invoices and certificates.' : 'Add the TIN and the registered address. They print on invoices, 2307 and 2316.');
  add(true, 'VAT setting', s.vatRegistered ? 'VAT registered at ' + s.vatRate + '%. Confirm this matches your BIR registration.' : 'Not VAT registered, so no VAT is added. Confirm this with your accountant.');
  add(!S.example && S.entries.length > 0, 'Opening balances entered', 'Post your starting balances (bank, receivables, payables, stock) in the journal, dated the day before you begin.');
  if (!g) return items.concat([{ ok: null, title: 'Server checks', detail: 'Checking the server…' }]);
  if (g.error) return items.concat([{ ok: null, title: 'Server checks', detail: 'The server checks could not be loaded. Try again.' }]);
  add(g.customDataDir, 'Data on a permanent disk', g.customDataDir ? 'Data is saved in ' + g.dataDir + '. Make sure that folder is a mounted disk, or it will be erased when the server restarts.' : 'No data folder is set, so the data sits inside the app and can be lost on a restart. On Render, add a disk and set DATA_DIR to its path.');
  add(g.secure, 'Secure connection (HTTPS)', g.secure ? 'You are on a secure connection.' : 'This connection is not HTTPS. Passwords and books must travel over HTTPS once the system is online.');
  const age = g.backups.last ? Math.round((Date.now() - new Date(g.backups.last).getTime()) / 36e5) : null;
  add(g.backups.count > 0 && age !== null && age < 48, 'Automatic backups running', g.backups.count ? g.backups.count + ' saved on the server. The latest is about ' + (age < 1 ? 'less than an hour' : age + ' hour' + (age === 1 ? '' : 's')) + ' old.' : 'No automatic backup has been made yet.');
  const dl = g.downloaded ? Math.round((Date.now() - new Date(g.downloaded).getTime()) / 864e5) : null;
  add(dl !== null && dl <= 30, 'A backup copy kept off the server', dl === null ? 'Download a backup now and keep it somewhere safe (Google Drive, a USB drive). Server backups live on the same disk.' : 'Last downloaded ' + (dl === 0 ? 'today' : dl + ' day' + (dl === 1 ? '' : 's') + ' ago') + '. Do this at least monthly.');
  add(g.active >= 2, 'Each person has their own login', g.active >= 2 ? g.active + ' active accounts.' : 'Create an account for every person in the Team tab so the audit log shows who did what.');
  add(g.admins >= 2, 'A second administrator', g.admins >= 2 ? g.admins + ' administrators, so one lost password does not lock you out.' : 'Make a trusted second person an administrator.');
  return items;
}
function goliveHTML() {
  const items = goliveItems(), done = items.filter(i => i.ok === true).length, total = items.filter(i => i.ok !== null).length;
  return `<section class="panel stack"><div class="row" style="justify-content:space-between"><h2>Go-live checklist</h2><span class="chip ${done === total ? 'good' : 'warn'}">${done} of ${total} ready</span></div>
    <p class="muted small" style="margin:0">Go through this before the team starts using the system for real. Anything marked "To do" is worth fixing first.</p>
    ${items.map(i => `<div class="row" style="flex-wrap:nowrap;align-items:flex-start;border-bottom:1px solid var(--rule);padding-bottom:8px"><span class="chip ${i.ok === true ? 'good' : i.ok === false ? 'warn' : ''}" style="flex:none;min-width:58px;text-align:center">${i.ok === true ? 'Ready' : i.ok === false ? 'To do' : '…'}</span><div style="min-width:0"><b>${esc(i.title)}</b><div class="muted small">${esc(i.detail)}</div></div></div>`).join('')}
    <div class="row"><button class="btn ghost sm" data-act="recheckGl">Check again</button></div></section>`;
}
const GL_ACTIONS = { recheckGl: () => { ui.gl = null; render(); loadGolive(); } };
