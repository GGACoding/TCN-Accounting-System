/* ===== Rendering, routing, events, start ===== */
ui.pay.set = null;
ui.sf = null;

function themeBtn() { const d = window.themeIsDark && window.themeIsDark(); return `<button class="btn ghost sm iconbtn" data-act="theme" aria-label="${d ? 'Switch to light mode' : 'Switch to dark mode'}" title="${d ? 'Light mode' : 'Dark mode'}">${icon(d ? 'sun' : 'moon')}<span class="hide-s">${d ? 'Light' : 'Dark'}</span></button>`; }

function viewAuth() {
  const a = ui.auth, f = ui.au;
  if (OFF && OFF.mode === 'copy' && !OFF.loaded) return offLoadView();
  if (a.setupNeeded) return `<div class="authbox panel"><form class="stack" data-form="setup" novalidate><h1>Set up TCN Accounting System</h1>
    <p class="muted" style="margin:0">Create the first account. It becomes the administrator, and can add everyone else afterwards.</p>
    <label class="f" for="au-biz">Business name<input id="au-biz" value="${esc(f.business)}" data-bind="au.business" placeholder="TCN Interior Solution, Inc."></label>
    <label class="f" for="au-name">Your name<input id="au-name" value="${esc(f.name)}" data-bind="au.name" autocomplete="name"></label>
    <label class="f" for="au-user">Username<input id="au-user" value="${esc(f.username)}" data-bind="au.username" autocomplete="username" autocapitalize="none"></label>
    <label class="f" for="au-pw">Password (8+ characters)<input id="au-pw" type="password" value="${esc(f.password)}" data-bind="au.password" autocomplete="new-password"></label>
    ${a.setupCode ? `<label class="f" for="au-code">Setup code (given by whoever deployed this server)<input id="au-code" type="password" value="${esc(f.setupCode || '')}" data-bind="au.setupCode" autocomplete="off"></label>` : ''}
    <label class="chk" for="au-ex"><input id="au-ex" type="checkbox" ${f.example ? 'checked' : ''} data-bind="au.example"> Start with a sample business so I can look around first</label>
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}<button class="btn" type="submit">Create account</button></form></div>`;
  return `<div class="authbox panel"><form class="stack" data-form="login" novalidate><h1>Sign in</h1>${offAuthNote()}
    <label class="f" for="au-user">Username<input id="au-user" value="${esc(f.username)}" data-bind="au.username" autocomplete="username" autocapitalize="none"></label>
    <label class="f" for="au-pw">Password<input id="au-pw" type="password" value="${esc(f.password)}" data-bind="au.password" autocomplete="current-password"></label>
    ${f.need2fa ? `<label class="f" for="au-code">6-digit code from your authenticator app<input id="au-code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" value="${esc(f.code || '')}" data-bind="au.code" class="mono"></label>` : ''}
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}<button class="btn" type="submit">Sign in</button>
    <p class="muted small" style="margin:0">Forgot your password? Ask your administrator to reset it under Team.</p></form>
    ${a.sample ? `<div class="stack" style="margin-top:1rem"><h2 style="margin:0">Sample accounts</h2><p class="muted small" style="margin:0">This is a demonstration. Choose an account to fill in the sign-in form, then press Sign in.</p>${a.sample.map(u => `<button type="button" class="btn ghost" style="text-align:left;justify-content:flex-start;height:auto;padding:.6rem .8rem" data-act="fillSample" data-u="${esc(u.username)}"><span><strong>${esc(u.name)}</strong><br><span class="muted small">${esc(u.note)}</span></span></button>`).join('')}</div>` : ''}</div>`;
}

const VIEWS = {
  bank: viewBank, quotes: () => viewOrders('quote'), jobs: () => viewOrders('jo'), projects: viewProjects, tracker: viewTracker, find: viewFind, recurring: viewRecurring, assets: viewAssets, import: viewImport, accruals: viewAccruals, overview: viewOverview, sales: () => (isSales() ? todoCard() : '') + viewDocs('invoice'), purchases: () => viewDocs('bill'), inventory: viewInventory, payroll: viewPayroll,
  license: viewLicense, mgmt: viewMgmt, mgact: viewMgAct, chat: viewChat, petty: viewPetty, mypetty: viewMyPetty, mytime: viewMyTime, myslips: viewMySlips, myleave: viewMyLeave, myinfo: viewMyInfo, timerec: viewTimeRec, approvals: viewApprovals, timeset: viewTimeSet, journal: viewJournal, ledger: viewLedger, accounts: viewAccounts, contacts: viewContacts, reports: viewReports, team: viewTeam, setup: viewSetup,
};

function computeTabs() {
  if (ui.area === 'hr') { TABS = canPayroll() ? NAV_HR.flatMap(g => g[1]) : []; return; }
  if (ui.area === 'emp') { TABS = NAV_EMP.flatMap(g => g[1]); return; }
  if (ui.area === 'teams') { TABS = NAV_TEAMS.flatMap(g => g[1]).filter(t => modOn('teams', t[0])); return; }
  if (ui.area === 'chat') { TABS = NAV_CHAT.flatMap(g => g[1]); return; }
  if (ui.area === 'license') { TABS = canLicense() ? NAV_LICENSE.flatMap(g => g[1]) : []; return; }
  if (ui.area === 'mgmt') { TABS = canManage() ? NAV_MGMT.flatMap(g => g[1]).filter(t => t[0] === 'mgmt' ? mgOverviewOn() : mgActivityOn()) : []; return; }
  TABS = isSales() ? TABS_ALL.filter(([k]) => k === 'sales' || k === 'projects') : TABS_ALL.filter(([k]) => ((k !== 'team' && k !== 'import') || can('admin')) && (k !== 'payroll' || canPayroll()) && (!ACCT_MODULES.includes(k) || modOn('acct', k))); }

/* ---- Help: explanatory text carries class "help" and shows only when the ? button next to the page title is on ---- */
(function () { try { ui.help = localStorage.getItem('tcn-help') === '1'; } catch (x) { ui.help = false; } })();
function applyHelp(view) {
  document.body.classList.toggle('show-help', !!ui.help);
  const h1 = view.querySelector('h1'); if (!h1 || !view.querySelector('.help') || view.querySelector('.helpbtn')) return;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'helpbtn'; b.dataset.act = 'toggleHelp'; b.textContent = '?'; b.setAttribute('aria-label', 'Show or hide help for this page'); b.setAttribute('aria-pressed', String(!!ui.help)); b.title = 'Help';
  h1.appendChild(b);
}
const BAR_PICK = { acct: ['overview', 'sales', 'purchases', 'journal'] };
const BAR_SHORT = { myslips: 'Payslips', myleave: 'Leave', myinfo: 'Info', mypetty: 'Petty cash', projects: 'Projects', timerec: 'Time records' };
function barRender(ok) {
  const bar = document.getElementById('bbar'); if (!bar) return;
  const all = ME && ui.area ? NAV_BY_AREA[ui.area]().flatMap(g => g[1]).filter(i => ok.has(i[0])) : [];
  if (all.length < 2) { bar.innerHTML = ''; bar.hidden = true; return; }
  let pick = all, more = false;
  if (all.length > 5) { const pref = (BAR_PICK[ui.area] || []).map(k => all.find(i => i[0] === k)).filter(Boolean); pick = (pref.length ? pref : all).slice(0, 4); more = true; }
  bar.hidden = false;
  bar.innerHTML = pick.map(([k, l, ic]) => `<a href="#${k}" ${k === ui.tab ? 'aria-current="page"' : ''}>${icon(ic)}<span>${esc(BAR_SHORT[k] || l)}</span></a>`).join('') + (more ? `<button type="button" data-act="menu" aria-expanded="${ui.menu}" ${ui.menu || !pick.some(i => i[0] === ui.tab) ? 'aria-current="true"' : ''}>${icon('more')}<span>More</span></button>` : '');
}
function render() {
  const view = document.getElementById('view'), tabs = document.getElementById('tabs'), health = document.getElementById('health'), biz = document.getElementById('bizname');
  const ae = document.activeElement; const keep = ae && ae.id && view.contains(ae) ? { id: ae.id, s: ae.selectionStart, e: ae.selectionEnd } : null;
  const sy = window.scrollY;
  if (!ME) {
    tabs.innerHTML = ''; tabs.classList.remove('open'); health.innerHTML = themeBtn(); biz.textContent = ''; barRender(new Set());
    view.innerHTML = viewAuth();
  } else {
    if (ui.area === null) { barRender(new Set()); tabs.innerHTML = ''; tabs.classList.remove('open'); health.innerHTML = themeBtn() + chatChip() + `<span class="muted small hide-s">${esc(ME.name)}</span><button class="btn ghost sm" data-act="logout">Sign out</button>`; biz.textContent = S ? S.settings.name : ''; view.innerHTML = offBanner() + viewGateway(); window.scrollTo(0, 0); return; }
    computeTabs(); document.body.dataset.area = ui.area || '';
    if (!TABS.some(t => t[0] === ui.tab)) ui.tab = ui.area === 'hr' ? 'timerec' : ui.area === 'emp' ? 'mytime' : ui.area === 'teams' ? 'tracker' : ui.area === 'chat' ? 'chat' : ui.area === 'license' ? 'license' : isSales() ? 'sales' : 'overview';
    if (TABS.length && !TABS.some(t => t[0] === ui.tab)) ui.tab = TABS[0][0];
    if (isSales() && ui.area === 'acct') ui.sub.sales = 'orders';
    biz.textContent = S ? S.settings.name : '';
    const ok = new Set(TABS.map(t => t[0]));
    tabs.classList.toggle('open', ui.menu);
    tabs.innerHTML = NAV_BY_AREA[ui.area]().map(([g, items]) => { const v = items.filter(i => ok.has(i[0])); return v.length ? `<div class="grp">${g ? `<div class="gl">${g}</div>` : ''}${v.map(([k, l, ic]) => `<a href="#${k}" ${k === ui.tab ? 'aria-current="page"' : ''}>${icon(ic)}${l}</a>`).join('')}</div>` : ''; }).join('');
    document.querySelector('.menubtn').setAttribute('aria-expanded', String(ui.menu)); barRender(ok);
    health.innerHTML = themeBtn() + chatChip() + `<span class="muted small hide-s">${esc(ME.name)} · ${ROLE_LABEL[ME.role]}${ME.payroll && ME.role !== 'admin' ? ' · payroll' : ''}</span>${gateOn() ? '<button class="btn ghost sm" data-act="switchArea">Switch area</button>' : ''}<button class="btn ghost sm" data-act="logout">Sign out</button>`;
    if (ui.tab === 'payroll' && ui.pay.set === null && PAYR) ui.pay.set = Object.assign({}, PAYR.settings);
    view.innerHTML = offBanner() + (S ? VIEWS[ui.tab]() : '<div class="empty">Loading…</div>');
    const run = ui.pay.runForm; if (run && ui.tab === 'payroll') updateRunPreview();
  }
  applyHelp(view);
  if (keep) { const el = document.getElementById(keep.id); if (el) { el.focus(); try { if (keep.s != null) el.setSelectionRange(keep.s, keep.e); } catch (x) { /* not a text input */ } } }
  window.scrollTo(0, sy);
}

function fail(e) {
  if (e.status === 401 && ME) { ME = null; S = null; PAYR = null; ui.err = 'Please sign in again.'; api('GET', '/api/session').then(j => { ui.auth.setupNeeded = j.setupNeeded; ui.auth.setupCode = !!j.setupCode; ui.auth.sample = j.sample || null; offSet(j.offline); render(); }).catch(() => render()); render(); return; }
  ui.err = e.message || 'Something went wrong.'; ui.restoreErr = ui.tab === 'setup' && !!ui.pending;
  render();
  const el = document.querySelector('.err'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
}

function resetUi() {
  ui.err = ''; ui.confirm = null; ui.pending = null; ui.restoreErr = false;
  ui.jOpen = false; ui.dOpen = null; ui.pf = null; ui.dep = null; ui.itemForm = null; ui.adjForm = null; ui.cardItem = null; ui.partyForm = null; ui.aOpen = false; ui.reset = null;
  ui.pay.runForm = null; ui.pay.viewRun = null; ui.pay.payForm = null; ui.pay.empForm = null;
  ui.conv = null; ui.cf = null; ui.drf = null; ui.lcf = null; ui.rcv = null; ui.bf = null; ui.whf = null; ui.trf = null; ui.pbf = null; ui.trk = null; ui.prf = null; ui.pbd = null; ui.ccf = null; ui.rp = null; ui.rc = null; ui.af = null; ui.afd = null;
}
function go(tab) {
  if (!VIEWS[tab]) tab = ui.area === 'hr' ? 'timerec' : ui.area === 'emp' ? 'mytime' : ui.area === 'teams' ? 'tracker' : ui.area === 'chat' ? 'chat' : ui.area === 'license' ? 'license' : ui.area === 'mgmt' ? 'mgmt' : 'overview';
  if (ui.area === null) return;
  const inHere = !!ui.area && !!NAV_BY_AREA[ui.area] && NAV_BY_AREA[ui.area]().some(g => g[1].some(x => x[0] === tab));
  if (!inHere && areaOf(tab) !== ui.area && areasOf().includes(areaOf(tab))) { ui.area = areaOf(tab); try { sessionStorage.setItem('tcn_area', ui.area); } catch (e) { /* ignore */ } }
  if (tab === ui.tab) return;
  ui.tab = tab; ui.menu = false; resetUi(); ui.sf = null;
  if (tab === 'mgmt' || tab === 'mgact') mgEnter(tab);
  if (tab === 'team') loadTeam();
  if (tab === 'tracker') loadPeople();
  if (tab === 'setup' && can('admin')) { ui.gl = null; loadGolive(); ui.off = null; ui.offErr = ''; ui.offAsk = ''; loadOffline(); }
  if (AREA_TABS.emp.includes(tab)) loadHrMe().then(render);
  if (tab === 'payroll' || tab === 'timerec' || tab === 'approvals' || tab === 'timeset') refreshPayroll().then(() => { ui.pay.set = PAYR ? Object.assign({}, PAYR.settings) : null; render(); }).catch(fail);
  render(); window.scrollTo(0, 0);
}
async function loadTeam() {
  if (!can('admin')) return;
  try { const [u, a] = await Promise.all([api('GET', '/api/users'), api('GET', '/api/audit')]); ui.users = u.users; ui.audit = a.rows; render(); } catch (e) { fail(e); }
}
async function enter(user, fresh) {
  ME = user; ui.err = ''; ui.au = { business: '', name: '', username: '', password: '', example: false };
  await refreshState(); await refreshPayroll();
  const h = location.hash.slice(1); ui.tab = ''; resetUi(); ui.sf = null; ui.pay.set = PAYR ? Object.assign({}, PAYR.settings) : null;
  let saved = ''; try { saved = fresh ? '' : sessionStorage.getItem('tcn_area') || ''; if (fresh) sessionStorage.removeItem('tcn_area'); } catch (e) { /* ignore */ }
  const areas = areasOf(); ui.area = gateOn() ? (areas.includes(saved) ? saved : null) : areas[0] || 'acct';
  if (ui.area === 'emp' && ME.hr) await loadHrMe(); else HRME = null;
  setTimeout(() => pushSync(false), 2500);
  render(); if (ui.area) go(h);
}

/* ---- Data binding ---- */
function setPath(path, val) {
  const parts = path.split('.'); let o = ui; if (parts[0] === 'nf') ui.nfDirty = true;
  for (let i = 0; i < parts.length - 1; i++) { o = o[parts[i]]; if (o == null) return; }
  o[parts[parts.length - 1]] = val;
}
function readEl(el) {
  if (el.type === 'checkbox') return el.checked;
  if (el.dataset.num) return Number(el.value);
  return el.value;
}

/* ---- Small helpers for forms ---- */
function inputsForServer(f) {
  const out = {};
  PAYR.employees.filter(e => e.status === 'active').forEach(e => {
    const i = f.inputs[e.id], s = f.type === '13th' ? {} : slipInput(i);
    out[e.id] = Object.assign({ include: !!i.include, noAuto: !!i.noAuto, otherNonTaxable: 0 }, s, f.type === '13th' ? { amount: i.amount === '' ? undefined : toCents(i.amount) } : {});
  });
  return out;
}
function runLabel(f) {
  const mn = new Date(Number(f.month.slice(0, 4)), Number(f.month.slice(5)) - 1, 1).toLocaleDateString('en-PH', { month: 'long', year: 'numeric' });
  if (f.type === '13th') return '13th month pay ' + f.year;
  return 'Payroll ' + mn + (PAYR.settings.schedule === 'semi' ? (f.half === 1 ? ', 1st to 15th' : ', 16th to end') : '');
}
function recalcCwt() {
  const p = ui.pf; if (!p) return; const d = S.docs.find(x => x.id === p.id); if (!d) return;
  const el = document.getElementById('pf-cwt');
  if (d.kind === 'invoice' && d.total > 0) {
    const base = d.vatable + d.zero + d.exempt;
    p.cwt = Number(p.cwtRate) ? inputVal(rnd(Number(p.cwtRate) / 100 * toCents(p.amount) * base / d.total)) : '';
    if (el) el.value = p.cwt;
  }
  const c = document.getElementById('pf-cash'); if (c) c.textContent = num(toCents(p.amount) - (d.kind === 'invoice' ? toCents(p.cwt) : 0));
}
function closeForms() { ui.af = null; ui.afd = null; ui.rp = null; ui.rc = null; ui.bf = null; ui.whf = null; ui.trf = null; ui.pbf = null; ui.nf = null; ui.nfDirty = false; ui.lk = null; ui.err = ''; ui.confirm = null; ui.pf = null; ui.conv = null; ui.cf = null; ui.drf = null; ui.lcf = null; ui.rcv = null; ui.pending = null; ui.restoreErr = false; }
const MOD_START = { acct: 'sales', teams: 'tracker', mgmt: 'mgact' };
async function userUpdate(id, body, msg) {
  try { const j = await api('POST', '/api/users/' + id, body); ui.users = j.users; ui.err = ''; ui.reset = null; if (id === ME.id) { /* own role not editable */ } render(); toast(msg || 'Saved'); loadTeam(); } catch (e) { fail(e); }
}

/* ---- Click actions ---- */
const ACTIONS = {
  logout: async () => { await pushDrop(); try { await api('POST', '/api/logout'); } catch (e) { /* ignore */ } ME = null; S = null; PAYR = null; HRME = null; ui.area = null; try { sessionStorage.removeItem('tcn_area'); } catch (e) { /* ignore */ } ui.err = ''; const j = await api('GET', '/api/session').catch(() => ({})); ui.auth.setupNeeded = !!j.setupNeeded; ui.auth.sample = j.sample || null; render(); },
  cancel: () => { closeForms(); render(); },
  theme: () => { window.toggleTheme(); render(); },
  menu: () => { ui.menu = !ui.menu; render(); },
  quick: b => {
    const k = b.dataset.k; ui.tab = ''; ui.menu = false;
    if (k === 'invoice' || k === 'bill') { go(k === 'invoice' ? 'sales' : 'purchases'); ACTIONS.toggleD({ dataset: { kind: k } }); }
    else if (k === 'dep') { go('sales'); ACTIONS.toggleDep(); }
    else if (k === 'entry') { go('journal'); ACTIONS.toggleJ(); }
    else if (k === 'run') { go('payroll'); refreshPayroll().then(() => { ACTIONS.newRun(); }).catch(fail); }
    else if (k === 'item') { go('inventory'); ACTIONS.newItem(); }
  },
  /* sales and purchases */
  toggleD: b => { const k = b.dataset.kind; ui.err = ''; ui.dOpen = ui.dOpen === k ? null : k; ui.df = ui.dOpen ? newDF(k) : null; render(); },
  addDItem: () => { ui.df.items.push(newLine()); render(); },
  delDItem: b => { ui.df.items.splice(Number(b.dataset.i), 1); render(); },
  dFilter: b => { ui.dFilter = b.dataset.k; render(); },
  toggleDoc: b => { ui.expand[b.dataset.id] = !ui.expand[b.dataset.id]; render(); },
  askPay: b => {
    const d = S.docs.find(x => x.id === b.dataset.id); if (!d) return; const c = cashAccounts()[0];
    ui.err = ''; ui.confirm = null; ui.pf = { id: d.id, date: today, amount: inputVal(docBalance(d)), cwtRate: '0', cwt: '', account: c ? c.id : '', ref: '', fxAmount: d.fx ? inputVal(Math.round(docBalance(d) / d.fx.rate)) : '', fxRate: d.fx ? String(Number(d.fx.rate)) : '' }; render();
  },
  askVoid: b => { ui.err = ''; ui.confirm = { t: 'void', id: b.dataset.id }; render(); },
  doVoid: b => op('voidDoc', { docId: b.dataset.id, date: today, reason: ui.voidReason }, 'Voided').then(ok => { if (ok) ui.voidReason = ''; }),
  toggleDep: () => { ui.err = ''; ui.dep = ui.dep ? null : { party: '', date: today, amount: '', account: (cashAccounts()[0] || {}).id || '', project: '', cc: '', ref: '' }; render(); },
  /* inventory */
  newItem: () => { ui.err = ''; const r = S.accounts.find(a => a.type === 'revenue'); ui.itemForm = { id: '', sku: '', name: '', brand: '', unit: 'pc', price: '', reorder: '', track: '', account: r ? r.id : '', active: true }; render(); },
  editItem: b => { const i = S.items.find(x => x.id === b.dataset.id); ui.err = ''; ui.itemForm = Object.assign({}, i, { price: inputVal(i.price) }); render(); },
  closeItem: () => { ui.err = ''; ui.itemForm = null; render(); },
  removePhoto: () => { ui.itemForm.newImage = null; render(); },
  newAdj: () => { ui.err = ''; const cap = acctByCode(S, S.settings.defaults.capital); ui.adjForm = { itemId: '', date: today, qty: '', unitCost: '', account: cap ? cap.id : '', memo: '', wh: '', tn: '' }; render(); },
  closeAdj: () => { ui.err = ''; ui.adjForm = null; render(); },
  openCard: b => { ui.cardItem = b.dataset.id; render(); },
  closeCard: () => { ui.cardItem = null; render(); },
  /* contacts */
  newParty: () => { ui.err = ''; ui.partyForm = { id: '', name: '', tin: '', address: '', kind: 'customer', phone: '', email: '' }; render(); },
  editParty: b => { ui.err = ''; ui.partyForm = Object.assign({}, S.parties.find(x => x.id === b.dataset.id)); render(); },
  closeParty: () => { ui.err = ''; ui.partyForm = null; render(); },
  askClear: () => { ui.confirm = { t: 'clear' }; render(); },
  doClear: () => op('clearBooks', {}, 'Books cleared').then(ok => { if (ok) { ui.sf = null; ui.pay.set = PAYR ? Object.assign({}, PAYR.settings) : null; render(); } }),
  /* journal, accounts, reports */
  toggleJ: () => { ui.err = ''; ui.jOpen = !ui.jOpen; ui.jf = newJF(); render(); },
  addJLine: () => { ui.jf.lines.push({ acct: '', debit: '', credit: '', cc: '' }); render(); },
  delJLine: b => { ui.jf.lines.splice(Number(b.dataset.i), 1); render(); },
  moreJ: () => { ui.jLimit += 25; render(); },
  askReverse: b => { ui.confirm = { t: 'rev', id: b.dataset.id }; render(); },
  doReverse: b => op('reverseEntry', { id: b.dataset.id, date: today }, 'Reversed'),
  toggleA: () => { ui.err = ''; ui.aOpen = !ui.aOpen; render(); },
  openLedger: b => { ui.ledgerAcct = b.dataset.id; ui.tab = ''; go('ledger'); },
  csv: () => exportCsv(),
  xlsx: () => exportXlsx(),
  packx: () => accountantPackXlsx(),
  pack: () => accountantPack(),
  /* payroll */
  paySub: b => { ui.pay.sub = b.dataset.k; ui.err = ''; ui.pay.runForm = null; ui.pay.viewRun = null; ui.pay.empForm = null; ui.pay.payForm = null; ui.pay.lv = null; ui.pay.hf = null; ui.confirm = null; render(); },
  newRun: () => { ui.err = ''; ui.pay.runForm = defaultRunForm('regular'); render(); },
  runType: b => { ui.err = ''; ui.pay.runForm = defaultRunForm(b.dataset.k); render(); },
  cancelRun: () => { ui.err = ''; ui.pay.runForm = null; render(); },
  openRun: b => { ui.err = ''; ui.pay.viewRun = b.dataset.id; ui.pay.payForm = null; ui.confirm = null; render(); window.scrollTo(0, 0); },
  closeRun: () => { ui.err = ''; ui.pay.viewRun = null; ui.pay.payForm = null; ui.confirm = null; render(); },
  askPayRun: b => { const c = cashAccounts()[0]; ui.err = ''; ui.pay.payForm = { id: b.dataset.id, date: today, account: c ? c.id : '' }; render(); },
  askVoidRun: b => { ui.err = ''; ui.confirm = { t: 'voidRun', id: b.dataset.id }; render(); },
  doVoidRun: b => op('payroll.voidRun', { runId: b.dataset.id, date: today }, 'Payroll voided'),
  printSlip: b => { const r = PAYR.runs.find(x => x.id === b.dataset.id); const x = r && r.slips.find(s => s.empId === b.dataset.emp); if (x) printHTML(payslipHTML(r, x)); },
  printAll: b => { const r = PAYR.runs.find(x => x.id === b.dataset.id); if (r) printHTML(r.slips.map(x => '<div style="page-break-after:always">' + payslipHTML(r, x) + '</div>').join('')); },
  empPhotoClear: () => { ui.pay.empForm.photo = ''; render(); },
  newEmp: () => { ui.pay.empDel = false; ui.err = ''; ui.pay.empForm = newEmpForm(); render(); },
  editEmp: b => { ui.pay.empDel = false; ui.err = ''; ui.pay.empForm = newEmpForm(PAYR.employees.find(x => x.id === b.dataset.id)); render(); window.scrollTo(0, 0); },
  toggleHelp: () => { ui.help = !ui.help; try { localStorage.setItem('tcn-help', ui.help ? '1' : '0'); } catch (x) { /* storage unavailable */ } document.body.classList.toggle('show-help', ui.help); document.querySelectorAll('.helpbtn').forEach(b => b.setAttribute('aria-pressed', String(ui.help))); },
  empFilter: b => { ui.pay.empFilter = b.dataset.k; render(); },
  askDelEmp: () => { ui.pay.empDel = true; render(); },
  noDelEmp: () => { ui.pay.empDel = false; render(); },
  doDelEmp: async () => { const id = ui.pay.empForm && ui.pay.empForm.id; if (id && await op('payroll.deleteEmployee', { id }, 'Employee deleted')) { ui.pay.empForm = null; ui.pay.empDel = false; render(); } },
  closeEmp: () => { ui.pay.empDel = false; ui.err = ''; ui.pay.empForm = null; render(); },
  /* team */
  askReset: b => { const id = Number(b.dataset.id); ui.err = ''; ui.reset = ui.reset && ui.reset.id === id ? null : { id, password: '' }; render(); },
  reset2fa: b => { const u = ui.users.find(x => x.id === Number(b.dataset.id)); if (u) userUpdate(u.id, { reset2fa: true }, 'Two-step sign-in turned off for ' + u.name); },
  tfStart: async () => { try { const j = await api('POST', '/api/2fa/start'); ui.tf = { secret: j.secret, uri: j.uri, code: '' }; ui.err = ''; render(); } catch (e) { fail(e); } },
  tfCancel: () => { ui.tf = null; ui.err = ''; render(); },
  toggleActive: b => { const u = ui.users.find(x => x.id === Number(b.dataset.id)); if (u) userUpdate(u.id, { active: !u.active }, u.active ? 'Deactivated' : 'Reactivated'); },
  /* setup */
  reopen: async () => { ui.errWhere = 'lock'; if (await op('setLockDate', { date: '' }, 'Books reopened')) { ui.lk = null; render(); } },
  askFresh: () => { ui.confirm = { t: 'fresh' }; render(); },
  askExample: () => { ui.confirm = { t: 'example' }; render(); },
  doExample: () => op('loadExample', {}, 'Sample business loaded').then(ok => { if (ok) { ui.sf = null; ui.pay.set = PAYR ? Object.assign({}, PAYR.settings) : null; render(); } }),
  doRestore: () => op('restore', { backup: ui.pending }, 'Backup restored').then(ok => { if (ok) { ui.pending = null; ui.sf = null; ui.pay.set = PAYR ? Object.assign({}, PAYR.settings) : null; render(); } }),
};

/* ---- Change handlers (selects that need more than storing the value) ---- */
const CHANGES = {
  pickItem: el => {
    const i = Number(el.dataset.i), l = ui.df.items[i], it = S.items.find(x => x.id === l.itemId);
    if (it) { l.desc = it.name; if (isSale(ui.df.kind)) l.price = inputVal(it.price); l.account = ''; }
    render();
  },
  userRole: el => userUpdate(Number(el.dataset.id), { role: el.value }, 'Role changed'),
  userPayroll: el => userUpdate(Number(el.dataset.id), { payroll: el.checked }, el.checked ? 'HR manager access on' : 'HR manager access off'),
  userModMode: el => { const t = el.dataset.tile; userUpdate(Number(el.dataset.id), { mods: { [t]: el.value === 'all' ? null : [MOD_START[t]] } }, el.value === 'all' ? 'All modules' : 'Limited to chosen modules'); },
  userMod: el => {
    const u = ui.users.find(x => x.id === Number(el.dataset.id)), t = el.dataset.tile, m = el.dataset.m; if (!u) return;
    const cur = (u.mods && u.mods[t]) || [], next = el.checked ? cur.concat(m) : cur.filter(x => x !== m);
    if (!next.length && t !== 'teams') { toast('Keep at least one module, or choose All modules.'); render(); return; }
    userUpdate(u.id, { mods: { [t]: next } }, 'Modules saved');
  },
  userAcct: el => userUpdate(Number(el.dataset.id), { acct: el.checked }, el.checked ? 'Accounting access on' : 'Accounting access off'),
  userTeams: el => userUpdate(Number(el.dataset.id), { teams: el.checked }, el.checked ? 'Teams access on' : 'Teams access off'),
  userHr: el => userUpdate(Number(el.dataset.id), { hr: el.checked }, el.checked ? 'HR access on' : 'HR access off'),
  userEmp: el => userUpdate(Number(el.dataset.id), { empId: el.value }, el.value ? 'Employee linked' : 'Employee link removed'),
};
const UPDATES = {
  1: () => updateDocPreview(),
  pay: el => { const d = ui.pf && S.docs.find(x => x.id === ui.pf.id); if (d && d.fx) { const box = document.getElementById('pf-fx'); if (box) box.innerHTML = fxPayPreview(d, ui.pf); return; } recalcCwt(); },
  adj: el => {
    const f = ui.adjForm; const w = document.getElementById('ad-costwrap'); if (w) w.hidden = !(Number(f.qty) > 0);
    const it = S.items.find(x => x.id === f.itemId); if (w && it) { const t = w.firstChild; if (t && t.nodeType === 3) t.nodeValue = 'Cost per ' + it.unit + ' (before VAT)'; }
  },
  run: el => {
    const f = ui.pay.runForm; if (!f) return;
    if (['rf-month', 'rf-half', 'rf-year'].includes(el.id)) { f.payDate = f.type === '13th' ? f.year + '-12-15' : runPeriod(f).to; const pd = document.getElementById('rf-pay'); if (pd) pd.value = f.payDate; render(); }
    updateRunPreview();
  },
  emp: () => render(),
};

/* ---- Form submissions ---- */
const FORMS = {
  login: async () => { try { const j = await api('POST', '/api/login', { username: ui.au.username.trim(), password: ui.au.password, code: ui.au.code || '' }); if (j.need2fa) { ui.au.need2fa = true; ui.err = ''; render(); const c = document.getElementById('au-code'); if (c) c.focus(); return; } await enter(j.user, true); } catch (e) { ui.err = e.message; render(); } },
  setup: async () => { try { const f = ui.au; const j = await api('POST', '/api/setup', { business: f.business, name: f.name, username: f.username.trim(), password: f.password, example: f.example, setupCode: f.setupCode || '' }); ui.auth.setupNeeded = false; await enter(j.user); } catch (e) { ui.err = e.message; render(); } },
  doc: async () => { const k = ui.df.kind, ord = ord2(k); if (await op(ord ? 'saveOrder' : ui.df.replaces ? 'reissueDoc' : 'createDoc', dfParams(), { invoice: 'Invoice saved', bill: 'Bill saved', quote: 'Quotation saved', so: 'Sales order saved', jo: 'Job order saved', po: 'Purchase order saved' }[k])) { ui.dOpen = null; ui.df = null; render(); } },
  pay: async () => {
    const p = ui.pf; if (!p) return; const d = S.docs.find(x => x.id === p.id);
    if (await op('recordPayment', { docId: p.id, date: p.date, amount: toCents(p.amount), cwt: d && d.kind === 'invoice' ? toCents(p.cwt) : 0, account: p.account, ref: p.ref, fxAmount: d && d.fx ? toCents(p.fxAmount) : undefined, fxRate: d && d.fx ? Number(p.fxRate) : undefined }, 'Payment saved')) { ui.pf = null; render(); }
  },
  deposit: async () => { const f = ui.dep; if (await op('receiveDeposit', { date: f.date, party: f.party, amount: toCents(f.amount), account: f.account, project: f.project, cc: f.cc || '', ref: f.ref }, 'Down payment saved')) { ui.dep = null; render(); } },
  item: async () => { const f = ui.itemForm; if (await op('saveItem', { id: f.id, sku: f.sku, name: f.name, brand: f.brand, unit: f.unit, price: toCents(f.price), account: f.account, active: f.id ? !!f.active : true, reorder: Number(f.reorder) || 0, track: f.track || '', image: f.newImage }, 'Item saved')) { ui.itemForm = null; render(); } },
  adjust: async () => { const f = ui.adjForm; if (await op('adjustStock', { date: f.date, itemId: f.itemId, qty: Number(f.qty), unitCost: toCents(f.unitCost), account: f.account, memo: f.memo, project: f.project || '', cc: f.cc || '', wh: f.wh || '', tracking: trackParseFor(f.itemId, f.tn, Math.abs(Number(f.qty)) || 0) || [] }, 'Stock adjusted')) { ui.adjForm = null; render(); } },
  party: async () => { const f = ui.partyForm; if (await op('saveParty', { id: f.id, name: f.name, tin: f.tin, address: f.address, kind: f.kind, phone: f.phone || '', email: f.email || '' }, 'Contact saved')) { ui.partyForm = null; render(); } },
  journal: async () => {
    const f = ui.jf; if (await op('postEntry', { date: f.date, memo: f.memo, ref: f.ref, project: f.project, cc: f.cc || '', partyId: f.partyId || '', lines: f.lines.filter(l => l.acct || l.debit || l.credit).map(l => ({ acct: l.acct, debit: toCents(l.debit), credit: toCents(l.credit), cc: l.cc || '' })) }, 'Entry posted')) { ui.jOpen = false; ui.jf = newJF(); render(); }
  },
  acct: async () => { if (await op('addAccount', { code: ui.af.code, name: ui.af.name, type: ui.af.type }, 'Account added')) { ui.aOpen = false; ui.af = { code: '', name: '', type: 'expense' }; render(); } },
  lock: async () => { ui.errWhere = 'lock'; if (await op('setLockDate', { date: ui.lk || '' }, ui.lk ? 'Books closed through ' + fmtDate(ui.lk) : 'Books reopened')) { ui.lk = null; render(); } },
  numbering: async () => { ui.errWhere = 'numbering'; if (await op('setNumbering', { prefixes: ui.nf.prefixes, next: ui.nf.next }, 'Numbering saved')) { ui.nf = null; ui.nfDirty = false; render(); } },
  settings: async () => { const f = ui.sf; if (await op('updateSettings', { name: f.name, tin: f.tin, address: f.address, currency: f.currency, vatRegistered: f.vatRegistered, vatRate: Number(f.vatRate) }, 'Business details saved')) { ui.sf = null; render(); } },
  tfon: async () => { try { await api('POST', '/api/2fa/enable', { code: ui.tf.code }); ME.twofa = true; ui.tf = null; ui.err = ''; render(); toast('Two-step sign-in is on'); } catch (e) { fail(e); } },
  tfoff: async () => { try { await api('POST', '/api/2fa/disable', { password: ui.tfo.password, code: ui.tfo.code }); ME.twofa = false; ui.tfo = { password: '', code: '' }; ui.err = ''; render(); toast('Two-step sign-in is off'); } catch (e) { fail(e); } },
  password: async () => { try { await api('POST', '/api/password', ui.pw); ui.pw = { current: '', password: '' }; ui.err = ''; render(); toast('Password changed'); } catch (e) { fail(e); } },
  newuser: async () => {
    const f = ui.uf; try { const j = await api('POST', '/api/users', { name: f.name, username: f.username.trim(), role: f.role, password: f.password, hr: !!f.hr, acct: ['accounting', 'management', 'viewonly'].includes(f.role) && f.acct === false ? false : undefined, empId: f.empId || '' }); ui.users = j.users; ui.uf = { name: '', username: '', role: 'accounting', password: '', hr: false, empId: '' }; ui.err = ''; render(); toast('Person added'); loadTeam(); } catch (e) { fail(e); }
  },
  reset: async () => { if (ui.reset) userUpdate(ui.reset.id, { password: ui.reset.password }, 'Password reset'); },
  employee: async () => {
    const f = ui.pay.empForm, c = toCents;
    if (await op('payroll.saveEmployee', { contact: f.contact, id: f.id, name: f.name, no: f.no, position: f.position, rateType: f.rateType, monthly: f.rateType === 'monthly' ? c(f.monthly) : 0, daily: f.rateType === 'daily' ? c(f.daily) : 0, allowance: c(f.allowance), deminimis: c(f.deminimis), tin: f.tin, sssNo: f.sssNo, phicNo: f.phicNo, hdmfNo: f.hdmfNo, hired: f.hired, shift: { start: (f.shStart || '').trim(), end: (f.shEnd || '').trim(), restDays: f.shRest }, type: f.type, leaveCredits: f.lc, sss: f.sss, phic: f.phic, hdmf: f.hdmf, mwe: f.mwe, status: f.status, photo: f.photo }, 'Employee saved')) { ui.pay.empForm = null; render(); }
  },
  run: async () => {
    const f = ui.pay.runForm, p = runPeriod(f);
    if (await op('payroll.postRun', { type: f.type, from: p.from, to: p.to, payDate: f.payDate, idx: p.idx, label: runLabel(f), project: f.project || '', cc: f.cc || '', inputs: inputsForServer(f) }, 'Payroll posted')) { ui.pay.runForm = null; render(); }
  },
  payrun: async () => { const f = ui.pay.payForm; if (await op('payroll.payRun', { runId: f.id, date: f.date, account: f.account }, 'Payment recorded')) { ui.pay.payForm = null; render(); } },
  paysettings: async () => { const s = ui.pay.set; if (await op('payroll.saveSettings', { factor: Number(s.factor), schedule: s.schedule, govTiming: s.govTiming }, 'Payroll settings saved')) { ui.pay.set = Object.assign({}, PAYR.settings); render(); } },
};

ACTIONS.fillSample = b => { const u = (ui.auth.sample || []).find(x => x.username === b.dataset.u); if (u) { ui.au.username = u.username; ui.au.password = u.password; ui.err = ''; render(); } };
Object.assign(UPDATES, MG_UPDATES);
Object.assign(ACTIONS, HR_ACTIONS, ORD_ACTIONS, REP2_ACTIONS, STOCK_ACTIONS, PAY2_ACTIONS, DASH_ACTIONS, GL_ACTIONS, PROJ_ACTIONS, MORE_ACTIONS, ASSET_ACTIONS, IMP_ACTIONS, HIST_ACTIONS, ACR_ACTIONS, TK_ACTIONS, CHAT_ACTIONS, PETTY_ACTIONS, TODO_ACTIONS, LIC_ACTIONS, OFF_ACTIONS, MG_ACTIONS); Object.assign(FORMS, CHAT_FORMS, PETTY_FORMS); Object.assign(CHANGES, MG_CHANGES, OFF_CHANGES, TK_CHANGES, ASSET_CHANGES, IMP_CHANGES, ACR_CHANGES); Object.assign(FORMS, HR_FORMS, REP2_FORMS, STOCK_FORMS, PAY2_FORMS, PROJ_FORMS, TK_FORMS, MORE_FORMS, ASSET_FORMS, ACR_FORMS); Object.assign(CHANGES, STOCK_CHANGES); Object.assign(CHANGES, ORD_CHANGES); Object.assign(FORMS, ORD_FORMS);

/* ---- Listeners ---- */
const RERENDER_ON_INPUT = new Set(['dsearch', 'isearch', 'csearch', 'jsearch']);
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
  const fn = ACTIONS[b.dataset.act]; if (!fn) return;
  e.preventDefault(); const r = fn(b); if (r && r.catch) r.catch(fail);
});
document.addEventListener('input', e => {
  const el = e.target; if (!el.dataset || !el.dataset.bind) return;
  if (el.type === 'checkbox' || el.tagName === 'SELECT' || el.type === 'date' || el.type === 'month') return;
  setPath(el.dataset.bind, readEl(el));
  if (el.dataset.bind === 'df.party') {
    const p = S.parties.find(x => x.name.toLowerCase() === ui.df.party.trim().toLowerCase());
    if (p && p.tin && !ui.df.tin) { ui.df.tin = p.tin; const t = document.getElementById('df-tin'); if (t) t.value = p.tin; }
  }
  if (el.dataset.bind.startsWith('df.')) updateDocPreview();
  if (el.dataset.bind.startsWith('jf.') && document.getElementById('jtot')) document.getElementById('jtot').innerHTML = jTotalsHTML();
  if (el.dataset.update && UPDATES[el.dataset.update]) UPDATES[el.dataset.update](el);
  if (RERENDER_ON_INPUT.has(el.id) || el.dataset.rerender) { if (el.id === 'dsearch' || el.id === 'isearch' || el.id === 'csearch' || el.id === 'jsearch') { ui.jLimit = 25; } render(); }
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.id === 'restore-file') { readBackup(el); return; }
  if (el.id === 'bk-file') { importStatement(el); return; }
  if (el.id === 'imp-file') { importFile(el); return; }
  if (el.id === 'hr-file') { hrImportFile(el); return; }
  if (el.id === 'mf-file') { uploadMyFile(el); return; }
  if (el.id === 'mi-photo') { const file = el.files && el.files[0]; if (file) resizeImage(file, 320).then(u => { ui.hr.mi.photo = u; ui.err = ''; render(); }).catch(x => { ui.err = x.message; render(); }); return; }
  if (el.id === 'em-photo') { const file = el.files && el.files[0]; if (file) resizeImage(file, 320).then(u => { ui.pay.empForm.photo = u; ui.err = ''; render(); }).catch(x => { ui.err = x.message; render(); }); return; }
  if (el.dataset.attfile) { uploadAttachment(el); return; }
  if (el.id === 'it-file') { const file = el.files && el.files[0]; if (file) resizeImage(file, 640).then(u => { ui.itemForm.newImage = u; ui.err = ''; render(); }).catch(x => { ui.err = x.message; render(); }); el.value = ''; return; }
  if (el.dataset.bind) {
    setPath(el.dataset.bind, readEl(el));
    if (el.dataset.bind.startsWith('df.')) updateDocPreview();
    if (el.dataset.bind.startsWith('jf.') && document.getElementById('jtot')) document.getElementById('jtot').innerHTML = jTotalsHTML();
  }
  if (el.dataset.change && CHANGES[el.dataset.change]) { CHANGES[el.dataset.change](el); return; }
  if (el.dataset.update && UPDATES[el.dataset.update]) UPDATES[el.dataset.update](el);
  if (el.dataset.rerender) render();
});
document.addEventListener('submit', e => {
  const f = e.target.closest('[data-form]'); if (!f) return;
  e.preventDefault(); const fn = FORMS[f.dataset.form]; if (fn) { ui.err = ''; const r = fn(); if (r && r.catch) r.catch(fail); }
});
window.addEventListener('hashchange', () => { if (ME) go(location.hash.slice(1)); });

function readBackup(el) {
  const file = el.files && el.files[0]; if (!file) return;
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const b = JSON.parse(rd.result);
      if (!(b && b.format === 'tcn-accounting-backup' && b.books && b.payroll)) throw new Error('This is not a TCN Accounting System backup.');
      ui.pending = b; ui.err = ''; ui.restoreErr = false; render();
    } catch (x) { ui.err = x.message.startsWith('This is') ? x.message : 'That file could not be read as a backup.'; ui.restoreErr = true; ui.pending = null; render(); }
    el.value = '';
  };
  rd.readAsText(file);
}

/* ---- Keep several people's screens fresh: poll for changes while nobody is typing in a form ---- */
function editing() { const a = document.activeElement; return a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.id && document.getElementById('view').contains(a); }
function formOpen() { return !!(ui.hr.edit || ui.hr.lf || ui.hr.imp || ui.af || ui.afd || ui.rp || ui.rc || ui.bf || ui.prf || ui.pbd || ui.whf || ui.trf || ui.pbf || ui.conv || ui.cf || ui.drf || ui.lcf || ui.rcv || ui.jOpen || ui.dOpen || ui.pf || ui.dep || ui.itemForm || ui.adjForm || ui.partyForm || ui.aOpen || ui.pay.runForm || ui.pay.empForm || ui.pay.payForm || ui.pending || ui.reset || ui.chat.ng); }
async function poll() {
  if (!ME || document.hidden || editing() || formOpen()) return;
  try {
    const j = await api('GET', '/api/state?rev=' + REV); const offChanged = j.offline ? offSet(j.offline) : false;
    if (j.unchanged && offChanged) { if (ui.tab === 'setup') loadOffline(); else render(); }
    if (!j.unchanged) { S = j.state; REV = j.rev; if (canPayroll()) { const p = await api('GET', '/api/payroll'); PAYR = p.payroll; PTOK = p.tok || ''; } render(); }
    else if (ui.area === 'hr' || ui.area === 'emp') { if (ui.area === 'hr' && canPayroll()) { const p = await api('GET', '/api/payroll?rev=' + encodeURIComponent(PTOK)); if (!p.unchanged) { PAYR = p.payroll; PTOK = p.tok || ''; render(); } } if (AREA_TABS.emp.includes(ui.tab) && ME.empId) { await loadHrMe(); render(); } }
  } catch (e) { if (e.status === 401) fail(e); }
}
setInterval(poll, 15000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });

(async function start() {
  try {
    const j = await api('GET', '/api/session');
    ui.auth.setupNeeded = j.setupNeeded; ui.auth.setupCode = !!j.setupCode; ui.auth.sample = j.sample || null; offSet(j.offline);
    if (j.user) await enter(j.user); else render();
  } catch (e) { ui.err = 'Cannot reach the server. ' + e.message; render(); }
})();
