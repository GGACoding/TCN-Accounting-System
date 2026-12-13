/* ===== HR area: choose-where-to-go page, My time, Time records, Approvals, Time settings ===== */
let HRME = null, PTOK = '';
ui.hr = { emp: '', per: '', edit: null, mi: null, lf: null, imp: null, ts: null, otm: {} };

const AREA_TABS = { hr: ['timerec', 'approvals', 'payroll', 'timeset'], emp: ['mytime', 'myslips', 'myleave', 'mypetty', 'myinfo'], teams: ['tracker', 'projects', 'quotes', 'jobs'], chat: ['chat'], license: ['license'], mgmt: ['mgmt', 'mgact'] };
const areaOf = tab => (AREA_TABS.hr.includes(tab) ? 'hr' : AREA_TABS.emp.includes(tab) ? 'emp' : AREA_TABS.teams.includes(tab) ? 'teams' : AREA_TABS.chat.includes(tab) ? 'chat' : AREA_TABS.license.includes(tab) ? 'license' : AREA_TABS.mgmt.includes(tab) ? 'mgmt' : 'acct');
/* Modules: inside a tile a login has every module, or only the ones an administrator picked (ME.mods.<tile> is a list when limited). */
const modOn = (tile, m) => !ME || ME.role === 'admin' || !ME.mods || !Array.isArray(ME.mods[tile]) || ME.mods[tile].includes(m);
const ACCT_MODULES = ['overview', 'find', 'sales', 'contacts', 'purchases', 'projects', 'inventory', 'assets', 'journal', 'recurring', 'accruals', 'petty', 'ledger', 'bank', 'accounts', 'reports'];
const areasOf = () => [ME.acct && 'acct', ME.hr && canPayroll() && 'hr', ME.hr && 'emp', ME.teams && 'teams'].filter(Boolean);
const NAV_TEAMS = [['', [['tracker', 'Project tracker', 'list'], ['projects', 'Projects and jobs', 'flag'], ['quotes', 'Quotations', 'sales'], ['jobs', 'Job orders', 'tool']]]];
const NAV_CHAT = [['', [['chat', 'Messages', 'chat']]]];
const NAV_BY_AREA = { acct: () => NAV, hr: () => NAV_HR, emp: () => NAV_EMP, teams: () => NAV_TEAMS, chat: () => NAV_CHAT, license: () => NAV_LICENSE, mgmt: () => NAV_MGMT };
const NAV_EMP = [['', [['mytime', 'My time', 'clock'], ['myslips', 'My payslips', 'sales'], ['myleave', 'Leave requests', 'flag'], ['mypetty', 'Petty cash', 'wallet'], ['myinfo', 'My information', 'people']]]];
const NAV_HR = [['', [['timerec', 'Time records', 'list'], ['approvals', 'Approvals', 'check'], ['payroll', 'Payroll', 'people'], ['timeset', 'Time settings', 'gear']]]];
const TK_CHIP = { present: ['good', 'Present'], absent: ['bad', 'Absent'], 'rest day': ['', 'Rest day'], holiday: ['acc', 'Holiday'], leave: ['acc', 'Paid leave'], 'unpaid leave': ['warn', 'Unpaid leave'], incomplete: ['warn', 'No time out'], future: ['', ''] };

function cutoffOf(date, schedule) {
  const [y, m, d] = date.split('-').map(Number), last = new Date(y, m, 0).getDate(), ym = y + '-' + pad2(m);
  if (schedule === 'monthly') return { from: ym + '-01', to: ym + '-' + pad2(last) };
  return d <= 15 ? { from: ym + '-01', to: ym + '-15' } : { from: ym + '-16', to: ym + '-' + pad2(last) };
}
function cutoffList(schedule, n) {
  let c = cutoffOf(today, schedule); const out = [c];
  while (out.length < n) { const prev = addDay(c.from, -1); c = cutoffOf(prev, schedule); out.push(c); }
  return out;
}
const cutoffLabel = c => fmtDate(c.from) + ' to ' + fmtDate(c.to);
const dayLabel = iso => { const [y, m, d] = iso.split('-').map(Number); return DAY_NAMES[new Date(y, m - 1, d).getDay()] + ' ' + new Date(y, m - 1, d).toLocaleDateString('en-PH', { day: 'numeric', month: 'short' }); };
const minTxt = n => n >= 60 ? Math.floor(n / 60) + ' h' + (n % 60 ? ' ' + (n % 60) + ' min' : '') : n + ' min';

async function loadHrMe() {
  if (!ME || !ME.hr) { HRME = null; return; }
  try { HRME = await api('GET', '/api/hr/me'); } catch (e) { HRME = { linked: false, error: e.message }; }
}
/* ---- Location and face capture when timing in or out ---- */
const CLOCK_WHY = {};
function getGeo(required) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { CLOCK_WHY.geo = 'this browser cannot share location'; return required ? reject(new Error('This browser cannot share your location. Use your phone browser over a secure (https) address.')) : resolve(null); }
    navigator.geolocation.getCurrentPosition(p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy || 0) }),
      () => { CLOCK_WHY.geo = 'location access was blocked or timed out'; return required ? reject(new Error('Your location is required. Allow location access for this site in your browser settings, then try again.')) : resolve(null); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  });
}
function askSelfie(required) {
  return new Promise((resolve, reject) => {
    const md = navigator.mediaDevices;
    if (!md || !md.getUserMedia) { CLOCK_WHY.photo = 'this browser cannot open the camera'; } if (!md || !md.getUserMedia) return required ? reject(new Error('This browser cannot open the camera. Use your phone browser over a secure (https) address.')) : resolve(null);
    const ov = document.createElement('div'); ov.className = 'camov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Take a photo');
    ov.innerHTML = '<div class="cambox"><video playsinline muted autoplay></video><p class="small camnote">Look at the camera. This photo and your location are saved with the time record and can be seen by HR.</p><div class="row"><button class="btn big" type="button" data-c="snap">Take photo</button>' + (required ? '' : '<button class="btn ghost" type="button" data-c="skip">Skip</button>') + '<button class="btn ghost" type="button" data-c="cancel">Cancel</button></div></div>';
    const vid = ov.querySelector('video'); let stream = null;
    const done = (fn, v) => { if (stream) stream.getTracks().forEach(t => t.stop()); ov.remove(); fn(v); };
    ov.addEventListener('click', e => {
      const c = e.target.closest('[data-c]'); if (!c) return;
      if (c.dataset.c === 'cancel') return done(reject, new Error(''));
      if (c.dataset.c === 'skip') { CLOCK_WHY.photo = 'you skipped the photo'; return done(resolve, null); }
      if (!vid.videoWidth) return;
      const k = Math.min(1, 360 / vid.videoWidth), cv = document.createElement('canvas'); cv.width = Math.round(vid.videoWidth * k); cv.height = Math.round(vid.videoHeight * k);
      cv.getContext('2d').drawImage(vid, 0, 0, cv.width, cv.height); done(resolve, cv.toDataURL('image/jpeg', 0.6));
    });
    document.body.appendChild(ov);
    md.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 } }, audio: false }).then(s => { stream = s; vid.srcObject = s; })
      .catch(() => { CLOCK_WHY.photo = 'camera access was blocked'; done(required ? reject : resolve, required ? new Error('A photo is required. Allow camera access for this site in your browser settings, then try again.') : null); });
  });
}
async function hrClock(kind) {
  const cfg = (HRME && HRME.clock) || { loc: 'off', photo: 'off' }, args = { where: kind === 'in' ? ui.hr.where || 'office' : undefined }; ui.err = ''; delete CLOCK_WHY.geo; delete CLOCK_WHY.photo;
  try {
    if (cfg.loc !== 'off') { const g = await getGeo(cfg.loc === 'required'); if (g) args.geo = g; }
    if (cfg.photo !== 'off') { const ph = await askSelfie(cfg.photo === 'required'); if (ph) args.photo = ph; }
  } catch (e) { if (e.message) { ui.err = e.message; render(); } return; }
  const miss = [cfg.loc !== 'off' && !args.geo && 'no location (' + (CLOCK_WHY.geo || 'not captured') + ')', cfg.photo !== 'off' && !args.photo && 'no photo (' + (CLOCK_WHY.photo || 'not captured') + ')'].filter(Boolean);
  await hrOp(kind === 'in' ? 'hr.clockIn' : 'hr.clockOut', args, (kind === 'in' ? 'Timed in' : 'Timed out') + (miss.length ? ', but saved with ' + miss.join(' and ') : ''));
}
/* Photo and map link saved with a clock event. */
function evHTML(rec, k) {
  if (!rec) return ''; const loc = rec[k + 'Loc'], pic = rec[k + 'Pic'], id = encodeURIComponent(rec.id);
  const la = loc ? Number(loc.lat) : 0, ln = loc ? Number(loc.lng) : 0;
  return (k === 'in' && rec.where && WHERE[rec.where] ? `<div class="small"><span class="chip acc">${esc(WHERE[rec.where])}</span></div>` : '') + (pic ? `<div><a href="/api/pic/s-${id}-${k}" target="_blank" rel="noopener"><img class="thumb" alt="Photo at time ${k}" src="/api/pic/s-${id}-${k}" loading="lazy"></a></div>` : '')
    + (loc ? `<div class="small"><a href="https://www.openstreetmap.org/?mlat=${la}&amp;mlon=${ln}#map=18/${la}/${ln}" target="_blank" rel="noopener noreferrer">Map</a> · ±${Number(loc.acc) || 0} m${rec[k + 'Far'] ? ' <span class="chip warn">Outside site</span>' : ''}</div>` : '');
}
function avatarHTML(e) { return e && e.photoV ? `<img class="avatar" alt="" src="/api/pic/pe-${encodeURIComponent(e.id)}?v=${Number(e.photoV)}">` : `<span class="avatar ph" aria-hidden="true">${esc((e && e.name || '?').trim().slice(0, 1).toUpperCase())}</span>`; }
async function hrOp(name, args, msg) { const ok = await op(name, args, msg); if (ok && ME.empId) { await loadHrMe(); render(); } return ok; }

/* ---- Choose where to go ---- */
function viewGateway() {
  const first = (ME.name || '').split(' ')[0];
  return `<div class="gate"><h1>Hello, ${esc(first)}</h1><p class="muted">Where would you like to go?</p>
    <div class="gate-grid">
      ${ME.acct ? `<button class="gate-card" data-act="chooseArea" data-k="acct">${icon('book')}<b>Accounting</b><span>Sales, purchases, inventory, projects, journal, reports and the books.</span></button>` : ''}
      ${ME.hr ? `<button class="gate-card" data-act="chooseArea" data-k="emp">${icon('clock')}<b>Employee</b><span>Time in and out, your payslips, leave requests and your own information.</span></button>` : ''}
      ${ME.hr && canPayroll() ? `<button class="gate-card" data-act="chooseArea" data-k="hr">${icon('people')}<b>HR and payroll</b><span>Time records, approvals, payroll and time settings for the whole team.</span></button>` : ''}
      ${ME.acct ? `<button class="gate-card" data-act="chooseArea" data-k="teams">${icon('list')}<b>Teams</b><span>Project tracker: tasks, owners, due dates, a board and a timeline for each job.</span></button>` : ''}
      ${canManage() ? `<button class="gate-card" data-act="openMgmt">${icon('chart')}<b>Management</b><span>One-page summary of the books and budgets, and a log of what the team has done for each client.</span></button>` : ''}
      ${canLicense() ? `<button class="gate-card lic" data-act="openLicense"><span class="lic-thumb" aria-hidden="true"><i></i><em>Simply…<u>AS</u></em></span><span class="lic-gtxt">${icon('shield')}<b>License</b><span>Your Simply… AS perpetual license for TCN. See the card and its details.</span></span></button>` : ''}
    </div></div>`;
}

/* ---- My time ---- */
function empPage(title, sub, build) {
  const head = (t, h) => `<div class="pagehead"><div><h1>${title}</h1><p${h ? ' class="help"' : ''}>${t}</p></div></div>`;
  if (!ME.empId) return head('Your login is not linked to an employee record yet, so there is nothing to show here. Ask HR or an administrator to link it on the Team page.');
  if (!HRME) { loadHrMe().then(render); return head('Loading…'); }
  if (!HRME.linked) return head(esc(HRME.error || 'Your login is not linked to an employee record yet. Ask HR to link it.'));
  const h = HRME, P = h.payroll, e = P.employees[0], now = h.now, rec = findDtr(P, e.id, now.date), per = cutoffOf(now.date, h.schedule);
  const sum = dtrSummary(P, e.id, per.from, per.to, now.date), t = sum.totals, rows = sum.rows.filter(r => r.status !== 'future').reverse();
  const prev = h.shift.night ? findDtr(P, e.id, addDay(now.date, -1)) : null, openPrev = !!(prev && prev.in && !prev.out && hm(now.time) < hm(prev.in));
  const canIn = !openPrev && !(rec && rec.in), canOut = openPrev || !!(rec && rec.in && !rec.out);
  const lreq = (P.lreq || []).slice().reverse(), b = h.balance, lf = ui.hr.lf;
  return head(sub, true) + build({ h, P, e, now, rec, per, sum, t, rows, canIn, canOut, lreq, b, lf });
}
function viewMyTime() {
  return empPage('My time', 'Time in when you start, time out when you finish. Uses the company clock, not your device.', ({ h, P, e, now, rec, per, sum, t, rows, canIn, canOut }) => `
    <section class="panel stack clockpanel"><div class="clockc">
      <div class="muted small">${esc(dayLabel(now.date))} · company time</div><div class="bigtime">${esc(now.time)}</div>
      <div class="small">${rec && rec.in ? 'Timed in <b>' + esc(rec.in) + '</b>' : 'Not timed in yet'}${rec && rec.out ? ' · timed out <b>' + esc(rec.out) + '</b>' : ''}</div>
      <div class="muted small">${h.shift.name ? esc(h.shift.name) + ' shift ' : 'Shift '}${esc(h.shift.start)} to ${esc(h.shift.end)}${h.shift.night ? ' (ends the next morning)' : ''} · rest day ${h.shift.restDays.map(d => DAY_NAMES[d]).join(' and ')}</div>
      ${canIn ? `<label class="f small" for="hr-where" style="max-width:260px;margin:0 auto">Working from<select id="hr-where" data-bind="hr.where">${Object.entries(WHERE).map(([k, l]) => `<option value="${k}" ${(ui.hr.where || 'office') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
      ${canOut && !canIn ? `<button class="clockbtn" data-act="hrOut">${icon('clock')}Time out</button>` : `<button class="clockbtn" data-act="hrIn" ${canIn ? '' : 'disabled'}>${icon('clock')}${canIn || !(rec && rec.out) ? 'Time in' : 'Done today'}</button>`}
      ${(() => { const c = h.clock || {}, on = k => c[k] && c[k] !== 'off', req = k => c[k] === 'required', chip = (k, ic, t) => on(k) ? `<span class="chip good capchip">${icon(ic)}${t}${req(k) ? ' required' : ' asked'}</span>` : ''; const x = chip('loc', 'pin', 'Location') + chip('photo', 'camera', 'Selfie'); return x ? `<div class="row" style="justify-content:center">${x}</div>` : ''; })()}
      <div class="row" style="justify-content:center">${canOut && !canIn ? `<button class="btn ghost" data-act="hrIn" disabled>Time in</button>` : `<button class="btn ghost" data-act="hrOut" ${canOut ? '' : 'disabled'}>Time out</button>`}<button class="btn ghost" data-act="hrRefresh">Refresh</button></div></div>
      ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}</section>
    ${todoCard()}
    <section class="panel stack"><h2>This cutoff: ${esc(cutoffLabel(per))}</h2>
      <div class="totals"><span>Days present <b>${t.present}</b></span><span>Absent <b>${t.absent}</b></span><span>Late <b>${t.lateMin} min</b></span><span>Undertime <b>${t.utMin} min</b></span><span>Overtime approved <b>${minTxt(t.otApprovedMin)}</b></span>${t.otPendingMin ? `<span>Overtime waiting <b>${minTxt(t.otPendingMin)}</b></span>` : ''}</div>
      ${t.incomplete.length ? `<div class="chip warn">${t.incomplete.length} day(s) without a time out. Tell HR so they can correct it.</div>` : ''}
      <div class="tblbox"><table style="min-width:560px"><thead><tr><th>Day</th><th>In</th><th>Out</th><th>Status</th><th>Late / undertime</th><th>Overtime</th></tr></thead><tbody>${rows.map(r => dayRowHTML(r, false)).join('') || '<tr><td colspan="6" class="empty">Nothing yet this cutoff.</td></tr>'}</tbody></table></div></section>`);
}
const MI_FIELDS = ['mobile', 'email', 'address', 'birthdate', 'emName', 'emPhone', 'emRel'];
function viewMyInfo() {
  return empPage('My information', 'Your contact details and photo. HR sees what you save.', ({ e }) => {
    const c = e.contact || {}; if (!ui.hr.mi) ui.hr.mi = Object.assign({ photo: undefined }, ...MI_FIELDS.map(k => ({ [k]: c[k] || '' })));
    const f = ui.hr.mi, shown = f.photo ? `<img class="avatar big" alt="New photo" src="${esc(f.photo)}">` : e.photoV && f.photo !== '' ? `<img class="avatar big" alt="Current photo" src="/api/pic/pe-${esc(e.id)}?v=${Number(e.photoV)}">` : `<span class="avatar big ph" aria-hidden="true">${esc((e.name || '?').trim().slice(0, 1).toUpperCase())}</span>`;
    const has = f.photo || (e.photoV && f.photo !== ''), ro = (l, v) => `<div style="display:flex;flex-direction:column;gap:2px"><span class="muted small">${l}</span><b>${v ? esc(v) : '<span class="muted">Not set</span>'}</b></div>`;
    return `<form class="panel stack" data-form="myinfo" novalidate><h2>Photo and contact details</h2>
      <div class="f"><span>Your photo</span><div class="row" style="align-items:center">${shown}<label class="btn ghost" for="mi-photo" style="cursor:pointer">${has ? 'Change photo' : 'Choose photo'}</label><input id="mi-photo" type="file" accept="image/*" hidden>${has ? '<button type="button" class="btn ghost" data-act="miPhotoClear">Remove</button>' : ''}</div></div>
      <div class="grid2"><label class="f" for="mi-mobile">Mobile number<input id="mi-mobile" type="tel" inputmode="tel" value="${esc(f.mobile)}" data-bind="hr.mi.mobile" placeholder="0917 123 4567" autocomplete="tel"></label>
        <label class="f" for="mi-email">Personal email<input id="mi-email" type="email" value="${esc(f.email)}" data-bind="hr.mi.email" autocomplete="email"></label>
        <label class="f" for="mi-bd">Birth date<input id="mi-bd" type="date" value="${esc(f.birthdate)}" data-bind="hr.mi.birthdate"></label></div>
      <label class="f" for="mi-addr">Home address<input id="mi-addr" value="${esc(f.address)}" data-bind="hr.mi.address" autocomplete="street-address"></label>
      <h2 style="margin-top:6px">In case of emergency</h2>
      <div class="grid2"><label class="f" for="mi-emn">Contact person<input id="mi-emn" value="${esc(f.emName)}" data-bind="hr.mi.emName"></label>
        <label class="f" for="mi-emp">Their number<input id="mi-emp" type="tel" inputmode="tel" value="${esc(f.emPhone)}" data-bind="hr.mi.emPhone"></label>
        <label class="f" for="mi-emr">Relationship<input id="mi-emr" value="${esc(f.emRel)}" data-bind="hr.mi.emRel" placeholder="Spouse, parent, sibling…"></label></div>
      ${ui.err && ui.errWhere !== 'mf' ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
      <div class="row"><button class="btn" type="submit">Save my information</button></div></form>
    <section class="panel stack"><h2>Employment details</h2><p class="muted small" style="margin:0">These come from HR. If something is wrong, ask HR to correct it.</p>
      <div class="grid2">${ro('Name', e.name)}${ro('Employee number', e.no)}${ro('Position', e.position)}${ro('Date hired', e.hired ? fmtDate(e.hired) : '')}${ro('TIN', e.tin)}${ro('SSS number', e.sssNo)}${ro('PhilHealth number', e.phicNo)}${ro('Pag-IBIG number', e.hdmfNo)}</div></section>
    ${myFilesPanel(e)}`; });
}
const DOC_KINDS = { training: 'Training certificate', bir2316: 'BIR 2316', other: 'Other file' };
function myFilesPanel(e) {
  if (!ui.hr.mf) ui.hr.mf = { kind: 'training' }; const docs = e.docs || [], sz = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  return `<section class="panel stack"><h2>My files</h2><p class="help muted small" style="margin:0">Training certificates, BIR 2316 and other files. Only you and HR can open them. Up to 3 MB each.</p>
    ${docs.length ? `<div class="tblbox"><table style="min-width:460px"><thead><tr><th>File</th><th>Type</th><th>Added</th><th></th></tr></thead><tbody>${docs.map(d => `<tr><td style="overflow-wrap:anywhere"><a href="/api/empfile/${esc(d.id)}" download="${esc(d.name)}">${esc(d.name)}</a><div class="small muted">${sz(d.size)}</div></td><td>${esc(DOC_KINDS[d.kind] || 'Other file')}</td><td>${d.at ? fmtDate(d.at) : ''}</td><td><button type="button" class="btn ghost sm" data-act="mfDelete" data-id="${esc(d.id)}" aria-label="Delete ${esc(d.name)}">Delete</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No files yet.</p>'}
    ${ui.err && ui.errWhere === 'mf' ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
    <div class="row" style="align-items:flex-end"><label class="f" for="mf-kind" style="min-width:200px">What is it?<select id="mf-kind" data-bind="hr.mf.kind">${Object.entries(DOC_KINDS).map(([k, l]) => `<option value="${k}" ${ui.hr.mf.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="btn ghost" for="mf-file" style="cursor:pointer">Upload a file</label><input id="mf-file" type="file" hidden></div></section>`;
}
function uploadMyFile(el) {
  const file = el.files && el.files[0]; el.value = ''; if (!file) return; ui.errWhere = 'mf';
  const ext = (file.name.split('.').pop() || '').toLowerCase(), type = ATT_MIME[ext];
  if (!type) { ui.err = 'That file type is not allowed. Use PDF, pictures, Word, Excel, CSV or text.'; render(); return; }
  if (file.size > 3 * 1024 * 1024) { ui.err = 'Files can be up to 3 MB.'; render(); return; }
  const rd = new FileReader();
  rd.onload = async () => { const b64 = String(rd.result).split(',')[1] || ''; ui.err = ''; if (await hrOp('hr.addMyFile', { kind: ui.hr.mf.kind, name: file.name, type, data: b64 }, 'File added')) { ui.err = ''; render(); } };
  rd.onerror = () => { ui.err = 'The file could not be read.'; render(); }; rd.readAsDataURL(file);
}
function viewMySlips() {
  return empPage('My payslips', 'Payslips from posted payroll runs.', ({ h }) => `
    <section class="panel stack"><h2>Payslips</h2>${(h.slips || []).length ? `<div class="tblbox"><table style="min-width:420px"><thead><tr><th>Period</th><th>Pay date</th><th class="r">Net pay</th><th></th></tr></thead><tbody>${h.slips.map(r => `<tr><td>${esc(r.label)}<div class="small muted">${fmtDate(r.from)} to ${fmtDate(r.to)}</div></td><td>${fmtDate(r.payDate)}</td><td class="num">${num(r.slips[0].net)}</td><td><button class="btn ghost" data-act="mySlip" data-id="${esc(r.id)}">View and print</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Your payslips appear here after HR posts each payroll run.</p>'}</section>`);
}
function viewMyLeave() {
  return empPage('Leave requests', 'Request leave and see the answer from HR.', ({ b, lf, lreq }) => `
    <section class="panel stack"><h2>Leave</h2><div class="totals"><span>Paid leave left this year <b>${b.left}</b> of ${b.credit} days</span><span>Used <b>${b.paid}</b></span>${b.unpaid ? `<span>Without pay <b>${b.unpaid}</b></span>` : ''}</div>
      ${b.byType ? `<div class="tblbox"><table style="min-width:360px"><thead><tr><th>Leave type</th><th class="r">Allowed</th><th class="r">Used</th><th class="r">Left</th></tr></thead><tbody>${b.byType.map(x => `<tr><td>${esc(LEAVE_TYPES[x.type])}</td><td class="num">${x.credit === null ? '<span class="muted">shared</span>' : x.credit}</td><td class="num">${x.used}</td><td class="num">${x.left === null ? '<span class="muted">n/a</span>' : '<b>' + x.left + '</b>'}</td></tr>`).join('')}${b.unpaid ? `<tr><td>${esc(LEAVE_TYPES.unpaid)}</td><td class="num muted">n/a</td><td class="num">${b.unpaid}</td><td class="num muted">n/a</td></tr>` : ''}</tbody></table></div>` : ''}
      ${lf ? `<form class="stack" data-form="hrleave" novalidate><div class="grid2"><label class="f" for="lv-d">First day of leave<input id="lv-d" type="date" value="${esc(lf.date)}" data-bind="hr.lf.date"></label>
        <label class="f" for="lv-n">Number of days<input id="lv-n" class="mono" inputmode="decimal" value="${esc(lf.days)}" data-bind="hr.lf.days" placeholder="1 or 0.5"></label>
        <label class="f" for="lv-t">Type<select id="lv-t" data-bind="hr.lf.type">${Object.entries(LEAVE_TYPES).map(([k, l]) => `<option value="${k}" ${lf.type === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="f" for="lv-note">Reason (optional)<input id="lv-note" value="${esc(lf.note)}" data-bind="hr.lf.note"></label></div>
        <div class="row"><button class="btn" type="submit">Send request</button><button type="button" class="btn ghost" data-act="hrLeaveClose">Cancel</button></div></form>` : '<div class="row"><button class="btn" data-act="hrLeaveNew">Request leave</button></div>'}
      ${lreq.length ? `<div class="tblbox"><table style="min-width:480px"><thead><tr><th>From</th><th>Days</th><th>Type</th><th>Status</th><th></th></tr></thead><tbody>${lreq.map(q => `<tr><td>${fmtDate(q.date)}</td><td class="num">${q.days}</td><td>${esc(LEAVE_TYPES[q.type])}</td><td><span class="chip ${q.status === 'approved' ? 'good' : q.status === 'declined' ? 'bad' : 'warn'}">${q.status === 'pending' ? 'Waiting for HR' : q.status === 'approved' ? 'Approved' : 'Declined'}</span>${q.reason ? `<div class="small muted">${esc(q.reason)}</div>` : ''}</td><td>${q.status === 'pending' ? `<button class="btn ghost sm" data-act="hrLeaveCancel" data-id="${q.id}">Cancel</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}</section>`);
}
function dayRowHTML(r, edit) {
  const c = TK_CHIP[r.status] || ['', r.status], rec = r.rec;
  const late = r.lateMin || r.utMin ? [r.lateMin ? 'late ' + r.lateMin : '', r.utMin ? 'under ' + r.utMin : ''].filter(Boolean).join(', ') + ' min' : '';
  const ot = rec && rec.otReq ? `<span class="chip ${rec.otStatus === 'approved' ? 'good' : rec.otStatus === 'rejected' ? 'bad' : 'warn'}">${minTxt(rec.otStatus === 'approved' ? rec.otApproved : rec.otReq)} ${rec.otStatus === 'approved' ? 'approved' : rec.otStatus === 'rejected' ? 'declined' : 'waiting'}</span>` : '';
  return `<tr><td style="white-space:nowrap">${esc(dayLabel(r.date))}${r.holiday ? `<div class="small muted">${esc(r.holiday)}</div>` : ''}</td><td class="mono">${rec && rec.in ? esc(rec.in) : ''}${evHTML(rec, 'in')}</td><td class="mono">${rec && rec.out ? esc(rec.out) : ''}${evHTML(rec, 'out')}</td>
    <td>${c[1] ? `<span class="chip ${c[0]}">${c[1]}</span>` : ''}${rec && rec.note ? `<div class="small muted">${esc(rec.note)}</div>` : ''}</td><td class="small">${esc(late)}</td><td>${ot}</td>${edit ? `<td style="white-space:nowrap"><button class="btn ghost sm" data-act="hrEdit" data-date="${r.date}">${rec ? 'Edit' : 'Add'}</button></td>` : ''}</tr>`;
}

/* ---- Time records (HR) ---- */
function hrPeriodSel() {
  const list = cutoffList(PAYR.settings.schedule, 10); if (!ui.hr.per || !list.some(c => c.from === ui.hr.per)) ui.hr.per = list[0].from;
  return { list, cur: list.find(c => c.from === ui.hr.per) };
}
function viewTimeRec() {
  if (!canPayroll()) return '<div class="pagehead"><div><h1>Time records</h1><p>This page is for HR. Ask an administrator for access.</p></div></div>';
  if (!PAYR) { refreshPayroll().then(render); return '<div class="empty">Loading…</div>'; }
  const { list, cur } = hrPeriodSel(), emp = PAYR.employees.find(e => e.id === ui.hr.emp);
  const sel = `<div class="row"><label class="f" for="hr-per" style="max-width:300px">Cutoff<select id="hr-per" data-bind="hr.per" data-rerender="1">${list.map(c => `<option value="${c.from}" ${c.from === cur.from ? 'selected' : ''}>${cutoffLabel(c)}</option>`).join('')}</select></label>
    ${emp ? '<button class="btn ghost" data-act="hrAll">All employees</button>' : ''}</div>`;
  const head = `<div class="pagehead"><div><h1>Time records</h1><p class="help">Daily time in and out. Fix mistakes before payroll.</p></div></div>`;
  if (emp) return head + sel + empDetailHTML(emp, cur);
  const ov = cutoffOverview(PAYR, cur.from, cur.to, today), issues = ov.reduce((n, r) => n + r.issues, 0);
  return head + sel + `${issues ? `<div class="chip warn" style="align-self:flex-start">${issues} item(s) to clear before payroll: days without a time out and overtime waiting for approval.</div>` : ''}
    <div class="tblbox"><table style="min-width:760px"><thead><tr><th>Employee</th><th class="r">Present</th><th class="r">Absent</th><th class="r">Late + under (min)</th><th class="r">Overtime approved (h)</th><th class="r">Leave (paid / unpaid)</th><th>To clear</th><th></th></tr></thead><tbody>
    ${ov.map(r => { const t = r.totals; return `<tr><td class="acct"><b>${esc(r.emp.name)}</b><div class="small muted">${esc(r.emp.no)} · ${esc(r.emp.position || '')}</div></td><td class="num">${t.present}</td><td class="num">${t.absent}</td><td class="num">${t.lateMin + t.utMin}</td><td class="num">${r.inputs.otHours}</td><td class="num">${t.paidLeave} / ${t.unpaidLeave}</td>
      <td>${t.incomplete.length ? `<span class="chip warn">${t.incomplete.length} no time out</span> ` : ''}${t.pendingOt.length ? `<span class="chip warn">${t.pendingOt.length} overtime waiting</span>` : ''}${r.issues ? '' : '<span class="chip good">Clear</span>'}</td><td><button class="btn ghost sm" data-act="hrOpen" data-id="${r.emp.id}">Open</button></td></tr>`; }).join('') || '<tr><td colspan="8" class="empty">No employees yet. Add them under Payroll.</td></tr>'}</tbody></table></div>
    <div class="row"><button class="btn ghost" data-act="hrXlsx">Download this summary (Excel)</button><button class="btn ghost" data-act="hrCsv">Download this summary (CSV)</button></div>
    <section class="panel stack"><h2>Import time records</h2><p class="help muted small" style="margin:0">CSV with columns <b>Employee no., Date, Time in, Time out</b>, times like 08:55. If any row is wrong, nothing is imported.</p>
      <div class="row"><label class="btn ghost" for="hr-file" style="cursor:pointer">Choose CSV file</label><input id="hr-file" type="file" accept=".csv,text/csv,text/plain" hidden></div>${ui.hr.imp ? `<div class="small">${esc(ui.hr.imp.name)}: ${ui.hr.imp.rows.length} row(s) <button class="btn sm" data-act="hrImportGo">Import</button> <button class="btn ghost sm" data-act="hrImportNo">Cancel</button></div>` : ''}</section>`;
}
function empDetailHTML(emp, cur) {
  const s = dtrSummary(PAYR, emp.id, cur.from, cur.to, today), t = s.totals, ed = ui.hr.edit, rows = s.rows.slice().reverse();
  return `<section class="panel stack"><h2 style="display:flex;align-items:center;gap:10px">${avatarHTML(emp)}<span>${esc(emp.name)}</span> <span class="muted small">${esc(emp.no)} · schedule ${esc(s.shift.start)} to ${esc(s.shift.end)}</span></h2>
    <div class="totals"><span>Present <b>${t.present}</b></span><span>Absent <b>${t.absent}</b></span><span>Late <b>${t.lateMin} min</b></span><span>Undertime <b>${t.utMin} min</b></span><span>Overtime approved <b>${minTxt(t.otApprovedMin)}</b></span>${t.otPendingMin ? `<span>Waiting <b>${minTxt(t.otPendingMin)}</b></span>` : ''}</div>
    ${ed ? `<form class="stack" data-form="hrdtr" novalidate><h3 style="margin:0">${esc(dayLabel(ed.date))}</h3><div class="grid2">
      <label class="f" for="dt-in">Time in<input id="dt-in" class="mono" value="${esc(ed.in)}" data-bind="hr.edit.in" placeholder="08:55" inputmode="numeric"></label>
      <label class="f" for="dt-out">Time out<input id="dt-out" class="mono" value="${esc(ed.out)}" data-bind="hr.edit.out" placeholder="18:05" inputmode="numeric"></label>
      <label class="f" for="dt-ot">Overtime to approve (minutes, optional)<input id="dt-ot" class="mono" inputmode="numeric" value="${esc(ed.ot)}" data-bind="hr.edit.ot" placeholder="Leave empty to decide later"></label>
      <label class="f" for="dt-note">Note (optional)<input id="dt-note" value="${esc(ed.note)}" data-bind="hr.edit.note" placeholder="For example: forgot to time out"></label></div>
      ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}<div class="row"><button class="btn" type="submit">Save</button><button type="button" class="btn ghost" data-act="hrEditClose">Cancel</button>${ed.id ? `<button type="button" class="btn ghost" data-act="hrDel" data-id="${ed.id}">Delete this record</button>` : ''}</div></form>` : ''}
    <div class="tblbox"><table style="min-width:640px"><thead><tr><th>Day</th><th>In</th><th>Out</th><th>Status</th><th>Late / undertime</th><th>Overtime</th><th></th></tr></thead><tbody>${rows.map(r => dayRowHTML(r, r.status !== 'future')).join('')}</tbody></table></div></section>`;
}

/* ---- Approvals (HR) ---- */
function viewApprovals() {
  if (!canPayroll()) return '<div class="pagehead"><div><h1>Approvals</h1><p>This page is for HR. Ask an administrator for access.</p></div></div>';
  if (!PAYR) { refreshPayroll().then(render); return '<div class="empty">Loading…</div>'; }
  const nm = id => (PAYR.employees.find(e => e.id === id) || { name: '(removed)' }).name;
  const ot = (PAYR.dtr || []).filter(r => r.otStatus === 'pending').sort((a, b) => a.date.localeCompare(b.date)), lv = (PAYR.lreq || []).filter(q => q.status === 'pending');
  const done = (PAYR.lreq || []).filter(q => q.status !== 'pending').slice(-8).reverse(), bal = id => { const b = leaveBalances(PAYR, String(today).slice(0, 4)).find(x => x.emp.id === id); return b ? b.left : 0; };
  return `<div class="pagehead"><div><h1>Approvals</h1><p class="help">Pending overtime and leave. Only approved overtime is paid.</p></div></div>
    <section class="panel stack"><h2>Overtime waiting (${ot.length})</h2>${ot.length ? `<div class="tblbox"><table style="min-width:640px"><thead><tr><th>Employee</th><th>Day</th><th>In / out</th><th class="r">Worked beyond</th><th>Approve (min)</th><th></th></tr></thead><tbody>
      ${ot.map(r => `<tr><td class="acct"><b>${esc(nm(r.emp))}</b></td><td>${esc(dayLabel(r.date))}</td><td class="mono">${esc(r.in)} to ${esc(r.out)}</td><td class="num">${r.otReq} min</td><td><input id="otm-${r.id}" class="mono" inputmode="numeric" value="${r.otReq}" aria-label="Minutes to approve" style="width:90px"></td>
      <td style="white-space:nowrap"><button class="btn sm" data-act="hrOtYes" data-id="${r.id}">Approve</button> <button class="btn ghost sm" data-act="hrOtNo" data-id="${r.id}">Decline</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted" style="margin:0">Nothing waiting.</p>'}</section>
    <section class="panel stack"><h2>Leave requests (${lv.length})</h2>${lv.length ? `<div class="tblbox"><table style="min-width:640px"><thead><tr><th>Employee</th><th>From</th><th class="r">Days</th><th>Type</th><th>Reason</th><th class="r">Credit left</th><th></th></tr></thead><tbody>
      ${lv.map(q => `<tr><td class="acct"><b>${esc(nm(q.emp))}</b></td><td>${fmtDate(q.date)}</td><td class="num">${q.days}</td><td>${esc(LEAVE_TYPES[q.type])}</td><td class="small">${esc(q.note)}</td><td class="num">${q.type === 'unpaid' ? '—' : bal(q.emp)}</td><td style="white-space:nowrap"><button class="btn sm" data-act="hrLvYes" data-id="${q.id}">Approve</button> <button class="btn ghost sm" data-act="hrLvNo" data-id="${q.id}">Decline</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted" style="margin:0">Nothing waiting.</p>'}${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}</section>
    ${done.length ? `<section class="panel stack"><h2>Recently decided leave</h2><div class="tblbox"><table style="min-width:480px"><tbody>${done.map(q => `<tr><td class="acct">${esc(nm(q.emp))}</td><td>${fmtDate(q.date)} · ${q.days} day(s) · ${esc(LEAVE_TYPES[q.type])}</td><td><span class="chip ${q.status === 'approved' ? 'good' : 'bad'}">${q.status === 'approved' ? 'Approved' : 'Declined'}</span></td><td class="small muted">${esc(q.by || '')}</td></tr>`).join('')}</tbody></table></div></section>` : ''}`;
}

/* ---- Time settings (HR) ---- */
function viewTimeSet() {
  if (!canPayroll()) return '<div class="pagehead"><div><h1>Time settings</h1><p>This page is for HR. Ask an administrator for access.</p></div></div>';
  if (!PAYR) { refreshPayroll().then(render); return '<div class="empty">Loading…</div>'; }
  if (!ui.hr.ts) { const s = Object.assign({}, SHIFT_DEFAULTS, PAYR.settings.shift || {}); ui.hr.ts = { start: s.start, end: s.end, breakMin: String(s.breakMin), graceMin: String(s.graceMin), otMin: String(s.otMin), tz: s.tz, loc: (PAYR.settings.clock || {}).loc || 'off', photo: (PAYR.settings.clock || {}).photo || 'off', lat: String((PAYR.settings.clock || {}).lat === undefined ? '' : (PAYR.settings.clock || {}).lat), lng: String((PAYR.settings.clock || {}).lng === undefined ? '' : (PAYR.settings.clock || {}).lng), radius: String((PAYR.settings.clock || {}).radius || 0), rest: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, s.restDays.includes(d)])) }; }
  const f = ui.hr.ts;
  return `<div class="pagehead"><div><h1>Time settings</h1><p class="help">Company working hours. Set individual hours on the employee form.</p></div></div>
    <form class="panel stack" data-form="timeset" novalidate><div class="grid2">
      <label class="f" for="ts-s">Day starts<input id="ts-s" class="mono" value="${esc(f.start)}" data-bind="hr.ts.start" placeholder="09:00"></label>
      <label class="f" for="ts-e">Day ends<input id="ts-e" class="mono" value="${esc(f.end)}" data-bind="hr.ts.end" placeholder="18:00"></label>
      <label class="f" for="ts-b">Unpaid break (minutes)<input id="ts-b" class="mono" inputmode="numeric" value="${esc(f.breakMin)}" data-bind="hr.ts.breakMin"></label>
      <label class="f" for="ts-g">Grace period for late (minutes)<input id="ts-g" class="mono" inputmode="numeric" value="${esc(f.graceMin)}" data-bind="hr.ts.graceMin"></label>
      <label class="f" for="ts-o">Shortest overtime that counts (minutes)<input id="ts-o" class="mono" inputmode="numeric" value="${esc(f.otMin)}" data-bind="hr.ts.otMin"></label>
      <label class="f" for="ts-z">Time zone<input id="ts-z" value="${esc(f.tz)}" data-bind="hr.ts.tz"></label></div>
      <fieldset class="stack" style="border:0;padding:0;margin:0"><legend class="small muted">Rest days</legend><div class="row">${[1, 2, 3, 4, 5, 6, 0].map(d => `<label class="chk" for="ts-d${d}"><input id="ts-d${d}" type="checkbox" ${f.rest[d] ? 'checked' : ''} data-bind="hr.ts.rest.${d}">${DAY_NAMES[d]}</label>`).join('')}</div></fieldset>
      <div class="small muted">Late is counted from the start of the day once the person is past the grace period. Undertime is time out before the end of the day. Overtime is time after the end of the day, or beyond 8 hours worked on a rest day or holiday, and is paid only after HR approves it. A night shift that ends the next morning is set up under Shifts below.</div>
      <h2 style="margin:8px 0 0">Location and face check</h2>
      <p class="help muted small" style="margin:0">Needs a secure (https) address, and each person must allow it in their browser. Only HR sees photos and locations. Tell employees what is collected before turning this on.</p>
      <div class="grid2"><label class="f" for="ts-loc">Location<select id="ts-loc" data-bind="hr.ts.loc">${[['off', 'Off'], ['optional', 'Ask, but allow without'], ['required', 'Required']].map(o => `<option value="${o[0]}" ${f.loc === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></label>
      <label class="f" for="ts-ph">Photo of the face<select id="ts-ph" data-bind="hr.ts.photo">${[['off', 'Off'], ['optional', 'Ask, but allow without'], ['required', 'Required']].map(o => `<option value="${o[0]}" ${f.photo === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></label>
      <label class="f" for="ts-lat">Work site latitude (optional)<input id="ts-lat" class="mono" inputmode="decimal" value="${esc(f.lat)}" data-bind="hr.ts.lat" placeholder="14.599500"></label>
      <label class="f" for="ts-lng">Work site longitude (optional)<input id="ts-lng" class="mono" inputmode="decimal" value="${esc(f.lng)}" data-bind="hr.ts.lng" placeholder="120.984200"></label>
      <label class="f" for="ts-rad">Allowed distance from the site (metres, 0 = do not check)<input id="ts-rad" class="mono" inputmode="numeric" value="${esc(f.radius)}" data-bind="hr.ts.radius"></label></div>
      <div class="row"><button type="button" class="btn ghost" data-act="tsHere">Use my current location as the work site</button></div>
      <div class="small muted">Time in or out outside the allowed distance is still saved, and is marked "Outside site" on the time record for HR to review.</div>
      ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}<div class="row"><button class="btn" type="submit">Save</button></div></form>`;
}

/* ---- Pay run: fill the boxes from the time records ---- */
function timeFillNote(f) {
  if (f.type === '13th') return '';
  const p = runPeriod(f), ov = cutoffOverview(PAYR, p.from, p.to, today), issues = ov.reduce((n, r) => n + r.issues, 0), have = (PAYR.dtr || []).some(r => r.date >= p.from && r.date <= p.to);
  return `<div class="row" style="align-items:center"><button type="button" class="btn ghost" data-act="fillTime" ${have ? '' : 'disabled'}>Fill from time records</button>
    <span class="small muted">${have ? 'Sets days worked or absent, late and undertime, approved overtime and holiday pay for every employee from their time in and out.' : 'No time records for this cutoff yet.'}</span></div>
    ${have && issues ? `<div class="chip warn" style="align-self:flex-start">${issues} item(s) still to clear in Time records and Approvals: days without a time out, or overtime waiting.</div>` : ''}${f.filled ? '<div class="chip good" style="align-self:flex-start">Filled from time records. You can still change any box.</div>' : ''}`;
}
function fillFromTime() {
  const f = ui.pay.runForm, p = runPeriod(f);
  PAYR.employees.filter(e => e.status === 'active').forEach(e => {
    const s = dtrSummary(PAYR, e.id, p.from, p.to, today), i = s.inputs, o = f.inputs[e.id], z = x => (x ? String(x) : '');
    Object.assign(o, { daysWorked: e.rateType === 'daily' ? z(i.daysWorked) : '', daysAbsent: e.rateType === 'daily' ? '' : z(i.daysAbsent), lateMin: z(i.lateMin), otHours: z(i.otHours), ndHours: z(i.ndHours), regHolWorked: z(i.regHolWorked), regHolUnworked: z(i.regHolUnworked), specHolWorked: z(i.specHolWorked), holidayPay: i.holidayPay ? inputVal(i.holidayPay) : '' });
  });
  f.filled = true; render();
}

const HR_ACTIONS = {
  miPhotoClear: () => { ui.hr.mi.photo = ''; render(); },
  mfDelete: async b => { ui.errWhere = 'mf'; await hrOp('hr.deleteMyFile', { id: b.dataset.id }, 'File deleted'); },
  chooseArea: b => { ui.area = b.dataset.k; try { sessionStorage.setItem('tcn_area', ui.area); } catch (e) { /* ignore */ } ui.tab = ''; resetUi(); computeTabs(); const first = TABS[0] ? TABS[0][0] : 'overview'; go(first); if (ui.area === 'emp' && ME.empId) loadHrMe().then(render); },
  switchArea: () => { ui.area = null; ui.tab = ''; resetUi(); try { sessionStorage.removeItem('tcn_area'); } catch (e) { /* ignore */ } render(); window.scrollTo(0, 0); },
  mySlip: b => { const r = HRME && (HRME.slips || []).find(x => x.id === b.dataset.id); if (r) printHTML(payslipHTML(r, r.slips[0])); },
  tsHere: async () => { try { const g = await getGeo(true); ui.hr.ts.lat = String(Math.round(g.lat * 1e6) / 1e6); ui.hr.ts.lng = String(Math.round(g.lng * 1e6) / 1e6); if (!Number(ui.hr.ts.radius)) ui.hr.ts.radius = '150'; ui.err = ''; } catch (e) { ui.err = e.message; } render(); },
  hrIn: () => hrClock('in'), hrOut: () => hrClock('out'),
  hrRefresh: () => loadHrMe().then(render),
  hrLeaveNew: () => { ui.err = ''; ui.hr.lf = { date: today, days: '1', type: 'vacation', note: '' }; render(); }, hrLeaveClose: () => { ui.hr.lf = null; ui.err = ''; render(); },
  hrLeaveCancel: b => hrOp('hr.cancelLeaveReq', { id: b.dataset.id }, 'Request cancelled'),
  hrOpen: b => { ui.hr.emp = b.dataset.id; ui.hr.edit = null; ui.err = ''; render(); window.scrollTo(0, 0); }, hrAll: () => { ui.hr.emp = ''; ui.hr.edit = null; ui.err = ''; render(); },
  hrEdit: b => { const r = findDtr(PAYR, ui.hr.emp, b.dataset.date); ui.err = ''; ui.hr.edit = { id: r ? r.id : '', date: b.dataset.date, in: r ? r.in : '', out: r ? r.out : '', note: r ? r.note || '' : '', ot: r && r.otStatus === 'approved' ? String(r.otApproved) : '' }; render(); window.scrollTo(0, 0); },
  hrEditClose: () => { ui.hr.edit = null; ui.err = ''; render(); },
  hrDel: b => op('hr.deleteDtr', { id: b.dataset.id }, 'Deleted').then(ok => { if (ok) { ui.hr.edit = null; render(); } }),
  hrOtYes: b => { const el = document.getElementById('otm-' + b.dataset.id); op('hr.decideOt', { id: b.dataset.id, approve: true, minutes: el ? Number(el.value) : undefined }, 'Overtime approved'); },
  hrOtNo: b => op('hr.decideOt', { id: b.dataset.id, approve: false }, 'Overtime declined'),
  hrLvYes: b => op('hr.decideLeave', { id: b.dataset.id, approve: true }, 'Leave approved'), hrLvNo: b => op('hr.decideLeave', { id: b.dataset.id, approve: false }, 'Leave declined'),
  hrXlsx: () => {
    const { cur } = hrPeriodSel(), ov = cutoffOverview(PAYR, cur.from, cur.to, today);
    saveSheet({ file: 'time-summary-' + cur.from + '-to-' + cur.to + '.xlsx', name: 'Time summary', title: 'Time summary, ' + fmtDate(cur.from) + ' to ' + fmtDate(cur.to), head: ['Employee no.', 'Employee', 'Present days', 'Absent days', 'Late minutes', 'Undertime minutes', 'Overtime approved hours', 'Paid leave days', 'Unpaid leave days', 'No time out', 'Overtime waiting'],
      rows: ov.map(r => [r.emp.no, r.emp.name, r.totals.present, r.totals.absent, r.totals.lateMin, r.totals.utMin, r.inputs.otHours, r.totals.paidLeave, r.totals.unpaidLeave, r.totals.incomplete.length, r.totals.pendingOt.length]), int: [2, 3, 4, 5, 6, 7, 8, 9, 10] });
  },
  hrCsv: () => {
    const { cur } = hrPeriodSel(), ov = cutoffOverview(PAYR, cur.from, cur.to, today), head = ['Employee no.', 'Employee', 'Present days', 'Absent days', 'Late minutes', 'Undertime minutes', 'Overtime approved hours', 'Paid leave days', 'Unpaid leave days', 'No time out', 'Overtime waiting'];
    const lines = [head.join(',')].concat(ov.map(r => [r.emp.no, r.emp.name, r.totals.present, r.totals.absent, r.totals.lateMin, r.totals.utMin, r.inputs.otHours, r.totals.paidLeave, r.totals.unpaidLeave, r.totals.incomplete.length, r.totals.pendingOt.length].map(csvCell).join(',')));
    saveFile('time-summary-' + cur.from + '-to-' + cur.to + '.csv', lines.join('\r\n') + '\r\n', 'text/csv');
  },
  hrImportNo: () => { ui.hr.imp = null; render(); },
  hrImportGo: async () => { const im = ui.hr.imp; if (im && await op('hr.importDtr', { rows: im.rows }, 'Time records imported')) { ui.hr.imp = null; render(); } },
  fillTime: () => fillFromTime(),
};
const HR_FORMS = {
  myinfo: async () => { ui.errWhere = ''; const f = ui.hr.mi, a = {}; MI_FIELDS.forEach(k => { a[k] = f[k]; }); if (f.photo !== undefined) a.photo = f.photo; if (await hrOp('hr.saveMyInfo', a, 'Your information was saved')) { ui.hr.mi = null; render(); } },
  hrleave: async () => { const f = ui.hr.lf; if (await hrOp('hr.requestLeave', { date: f.date, days: Number(f.days), type: f.type, note: f.note }, 'Leave requested')) { ui.hr.lf = null; render(); } },
  hrdtr: async () => { const f = ui.hr.edit; if (await op('hr.saveDtr', { emp: ui.hr.emp, date: f.date, in: f.in.trim(), out: f.out.trim(), note: f.note, otApproved: f.ot === '' ? undefined : Number(f.ot) }, 'Time record saved')) { ui.hr.edit = null; render(); } },
  timeset: async () => { const f = ui.hr.ts; if (await op('hr.saveTimeSettings', { start: f.start.trim(), end: f.end.trim(), breakMin: Number(f.breakMin), graceMin: Number(f.graceMin), otMin: Number(f.otMin), restDays: Object.keys(f.rest).filter(d => f.rest[d]).map(Number), tz: f.tz.trim(), loc: f.loc, photo: f.photo, lat: f.lat.trim(), lng: f.lng.trim(), radius: Number(f.radius) || 0 }, 'Time settings saved')) { ui.hr.ts = null; render(); } },
};
function hrImportFile(el) {
  const file = el.files && el.files[0]; if (!file) return;
  if (file.size > 2e6) { ui.err = 'That file is too large (over 2 MB).'; el.value = ''; render(); return; }
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const table = parseCsv(String(rd.result).replace(/^﻿/, '')); if (table.length < 2) throw new Error('The file has no rows.');
      const hd = table[0].map(x => x.trim().toLowerCase()), ix = (...names) => hd.findIndex(h => names.some(n => h === n)), a = ix('employee no.', 'employee no', 'employee number', 'no', 'no.'), d = ix('date'), ti = ix('time in', 'in'), to = ix('time out', 'out');
      if (a < 0 || d < 0 || ti < 0 || to < 0) throw new Error('The first row must have the columns: Employee no., Date, Time in, Time out.');
      const rows = table.slice(1).map(r => ({ no: (r[a] || '').trim(), date: parseDateLoose(r[d] || ''), in: (r[ti] || '').trim(), out: (r[to] || '').trim() }));
      if (rows.length > 3000) throw new Error('Too many rows. Import 3,000 or fewer at a time.');
      ui.hr.imp = { name: file.name, rows }; ui.err = '';
    } catch (x) { ui.hr.imp = null; ui.err = x.message; }
    el.value = ''; render();
  };
  rd.readAsText(file);
}
