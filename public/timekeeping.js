/* ===== TCN Accounting System: time records (DTR) and cutoff computation. Pure functions shared by the server and the browser. =====
   Times are "HH:MM" in the company time zone. One time in and one time out per person per day (day shifts).
   The pay run is filled from these records: absences, late and undertime minutes, approved overtime, holiday and rest day pay. */
const TKC = (typeof require === 'function' && typeof module !== 'undefined') ? require('./core.js') : globalThis;
const TKR = (typeof require === 'function' && typeof module !== 'undefined') ? require('./payroll.js') : { dailyRate, PAY_DEFAULTS, LEAVE_TYPES, LEAVE_BENEFITS, benefitPolicy, leaveUnpaid, saveLeave, leaveBalances };

const SHIFT_DEFAULTS = { start: '09:00', end: '18:00', breakMin: 60, graceMin: 0, restDays: [0], otMin: 30, tz: 'Asia/Manila' };
const REST_PRESETS = { '': 'Company schedule', '0': 'Sunday only', '6,0': 'Saturday and Sunday', '5,0': 'Friday and Sunday', '1': 'Monday only', '3,0': 'Wednesday and Sunday' };
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const hm = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); if (!m) return null; const h = +m[1], mi = +m[2]; return h < 24 && mi < 60 ? h * 60 + mi : null; };
const fmtHm = n => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
const dowOf = iso => new Date(iso + 'T00:00:00Z').getUTCDay();
const addDay = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const tkNum = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

function tkInit(P) { P.dtr = P.dtr || []; P.lreq = P.lreq || []; P.seq.dtr = P.seq.dtr || 0; P.seq.lreq = P.seq.lreq || 0; return P; }

/* The schedule that applies to one employee: their own start, end and rest days, else the company schedule. */
function shiftFor(P, emp) {
  const base = Object.assign({}, SHIFT_DEFAULTS, (P.settings || {}).shift || {}), tpl = emp && emp.shiftId && ((P.settings || {}).shifts || []).find(x => x.id === emp.shiftId), o = (emp && emp.shift) || {};
  const start = o.start || (tpl && tpl.start) || base.start, end = o.end || (tpl && tpl.end) || base.end;
  const restDays = Array.isArray(o.restDays) && o.restDays.length ? o.restDays : tpl && Array.isArray(tpl.restDays) && tpl.restDays.length ? tpl.restDays : (Array.isArray(base.restDays) ? base.restDays : [0]);
  return { start, end, breakMin: base.breakMin, graceMin: base.graceMin, otMin: base.otMin, tz: base.tz, restDays, night: hm(end) <= hm(start), name: tpl ? tpl.name : '' };
}
/* Shift templates (Day, Mid, Night...) that can be given to employees. */
function saveShifts(P, list) {
  if (!Array.isArray(list) || list.length > 20) throw new Error('Too many shifts.');
  const out = [], seen = new Set();
  list.forEach((x, i) => {
    const name = String(x.name || '').trim().slice(0, 40), s = hm(x.start), e = hm(x.end); if (!name) throw new Error('Give each shift a name.'); if (s === null || e === null || s === e) throw new Error('Shift ' + name + ': enter a start and an end, like 22:00 and 06:00.');
    if (seen.has(name.toLowerCase())) throw new Error('Two shifts are named ' + name + '.'); seen.add(name.toLowerCase());
    const rest = (Array.isArray(x.restDays) ? x.restDays : String(x.restDays || '').split(',')).map(v => String(v).trim()).filter(v => v !== '').map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6);
    out.push({ id: /^sh\d+$/.test(x.id || '') ? x.id : 'sh' + (Date.now() % 1e9) + i, name, start: fmtHm(s), end: fmtHm(e), restDays: [...new Set(rest)] });
  });
  const ids = new Set(out.map(x => x.id)); (P.employees || []).forEach(e => { if (e.shiftId && !ids.has(e.shiftId)) delete e.shiftId; });
  P.settings.shifts = out; return out;
}
/* Night differential: extra pay for hours worked between 10pm and 6am (10% of the hourly rate by default). Off until HR turns it on. */
const ND_DEFAULTS = { on: false, pct: 10 };
const ndCfg = P => Object.assign({}, ND_DEFAULTS, (P.settings || {}).nd || {});
function saveNdSettings(P, a) { const pct = Number(a.pct); if (!(pct >= 0 && pct <= 100)) throw new Error('The night differential must be between 0% and 100%.'); P.settings.nd = { on: !!a.on, pct: Math.round(pct * 100) / 100 }; return P.settings.nd; }
/* Minutes of a worked span [a, b] (minutes from midnight of the record's date, b may run past 1440) that fall between 22:00 and 06:00. */
function nightMinutes(a, b, breakMin) {
  const ov = (x, y) => Math.max(0, Math.min(b, y) - Math.max(a, x)); let n = ov(0, 360) + ov(1320, 1800) + ov(2760, 3240);
  const worked = b - a >= 300 ? b - a - (breakMin || 0) : b - a; return Math.max(0, Math.min(n, worked));
}
function saveTimeSettings(P, a) {
  const start = hm(a.start), end = hm(a.end); if (start === null || end === null || end === start) throw new Error('Enter the usual start and end of the working day, for example 09:00 and 18:00 (a night shift can end the next morning, like 22:00 and 06:00).');
  const breakMin = Math.round(tkNum(a.breakMin, 60)), graceMin = Math.round(tkNum(a.graceMin, 0)), otMin = Math.round(tkNum(a.otMin, 30));
  if (breakMin < 0 || breakMin > 180) throw new Error('The unpaid break must be 0 to 180 minutes.'); if (graceMin < 0 || graceMin > 120) throw new Error('The grace period must be 0 to 120 minutes.'); if (otMin < 0 || otMin > 240) throw new Error('The shortest overtime to count must be 0 to 240 minutes.');
  const rest = (Array.isArray(a.restDays) ? a.restDays : String(a.restDays || '').split(',')).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6);
  let tz = String(a.tz || SHIFT_DEFAULTS.tz); try { new Intl.DateTimeFormat('en-CA', { timeZone: tz }); } catch (e) { throw new Error('That time zone is not recognised. Use a name like Asia/Manila.'); }
  P.settings.shift = { start: fmtHm(start), end: fmtHm(end), breakMin, graceMin, otMin, restDays: rest.length ? [...new Set(rest)] : [0], tz }; return P.settings.shift;
}
/* Where and who: optional location and face capture when timing in or out. */
const CLOCK_DEFAULTS = { loc: 'off', photo: 'off', lat: '', lng: '', radius: 0 };
const CLOCK_MODES = ['off', 'optional', 'required'];
/* Where the day was worked: the office (default), official business (client site, errand) or from home. Away from the work site is not flagged for the last two. */
const WHERE = { office: 'Office', ob: 'Official business', wfh: 'Work from home' };
function clockCfg(P) { return Object.assign({}, CLOCK_DEFAULTS, (P.settings || {}).clock || {}); }
function saveClockSettings(P, a) {
  const loc = String(a.loc || 'off'), photo = String(a.photo || 'off'); if (!CLOCK_MODES.includes(loc) || !CLOCK_MODES.includes(photo)) throw new Error('Choose off, optional or required.');
  const radius = Math.round(tkNum(a.radius, 0)); if (radius < 0 || radius > 50000) throw new Error('The allowed distance must be 0 to 50,000 metres.');
  let lat = '', lng = '';
  if (String(a.lat).trim() !== '' || String(a.lng).trim() !== '' || radius > 0) {
    lat = Number(a.lat); lng = Number(a.lng);
    if (String(a.lat).trim() === '' || String(a.lng).trim() === '' || !(lat >= -90 && lat <= 90) || !(lng >= -180 && lng <= 180)) throw new Error('Enter the work site latitude and longitude, for example 14.5995 and 120.9842.');
    lat = Math.round(lat * 1e6) / 1e6; lng = Math.round(lng * 1e6) / 1e6;
  }
  P.settings.clock = { loc, photo, lat, lng, radius }; return P.settings.clock;
}
function distM(lat1, lng1, lat2, lng2) { const R = 6371000, r = x => x * Math.PI / 180, dp = r(lat2 - lat1), dl = r(lng2 - lng1), h = Math.sin(dp / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(dl / 2) ** 2; return Math.round(2 * R * Math.asin(Math.sqrt(h))); }
function cleanGeo(g) {
  if (!g || typeof g !== 'object') return null; const lat = Number(g.lat), lng = Number(g.lng), acc = Math.round(Number(g.acc) || 0);
  if (!(lat >= -90 && lat <= 90) || !(lng >= -180 && lng <= 180) || (g.lat === '' || g.lng === '' || g.lat == null || g.lng == null)) return null;
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, acc: Math.max(0, Math.min(acc, 100000)) };
}
/* Fields to save with a clock event, after checking what the company requires. */
function clockExtras(P, kind, x) {
  const cfg = clockCfg(P), geo = cleanGeo(x && x.geo), pic = !!(x && x.pic), out = {};
  if (cfg.loc === 'required' && !geo) throw new Error('Your location is required to ' + (kind === 'in' ? 'time in' : 'time out') + '. Allow location access in your browser and try again.');
  if (cfg.photo === 'required' && !pic) throw new Error('A photo of your face is required to ' + (kind === 'in' ? 'time in' : 'time out') + '. Allow camera access in your browser and try again.');
  const where = kind === 'in' && x && WHERE[x.where] && x.where !== 'office' ? x.where : ''; if (kind === 'in') out.where = where;
  if (geo) { out[kind + 'Loc'] = geo; if (cfg.radius > 0 && cfg.lat !== '' && !where) out[kind + 'Far'] = distM(geo.lat, geo.lng, cfg.lat, cfg.lng) > cfg.radius; }
  if (pic) out[kind + 'Pic'] = true;
  return out;
}
/* Employee's own schedule (optional). */
function cleanShift(a) {
  if (!a) return undefined; const start = a.start ? hm(a.start) : null, end = a.end ? hm(a.end) : null;
  if ((a.start && start === null) || (a.end && end === null)) throw new Error('Enter the work hours like 09:00 and 18:00.');
  if (start !== null && end !== null && end === start) throw new Error('The end of the day cannot be the same as the start.');
  const rest = (Array.isArray(a.restDays) ? a.restDays : String(a.restDays || '').split(',')).map(x => String(x).trim()).filter(x => x !== '').map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6);
  if (start === null && end === null && !rest.length) return undefined;
  return { start: start === null ? '' : fmtHm(start), end: end === null ? '' : fmtHm(end), restDays: rest };
}

/* Current date and time in the company time zone, from the server clock (never from the person's device). */
function nowLocal(tz, ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz || SHIFT_DEFAULTS.tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms === undefined ? Date.now() : ms)).map(x => [x.type, x.value]));
  return { date: p.year + '-' + p.month + '-' + p.day, time: p.hour + ':' + p.minute };
}

const holidayOn = (P, date) => (P.holidays || []).find(h => h.date === date) || null;
function findDtr(P, empId, date) { return (P.dtr || []).find(r => r.emp === empId && r.date === date) || null; }

/* Overtime minutes asked for on a day: time after the end of the shift, or on a rest day or holiday time beyond 8 hours worked. */
function workedMinutes(sh, tin, tout) { const span = tout - tin; return span >= 300 ? span - sh.breakMin : span; }
/* Time in and out as minutes from midnight of the record's date; a time out at or before the time in is the next day (night shifts). */
function spanOf(tin, tout) { const a = hm(tin), b = hm(tout); if (a === null || b === null) return null; return { a, b: b <= a ? b + 1440 : b }; }
function otRaw(P, emp, date, tin, tout) {
  const sh = shiftFor(P, emp), sp = spanOf(tin, tout); if (!sp || (sp.b > 1440 && !sh.night)) return 0;
  const off = sh.restDays.includes(dowOf(date)) || !!holidayOn(P, date), endM = hm(sh.end) + (sh.night ? 1440 : 0);
  const raw = off ? Math.max(0, workedMinutes(sh, sp.a, sp.b) - 480) : Math.max(0, sp.b - endM);
  return raw >= sh.otMin ? raw : 0;
}

/* ---- Writing time records ---- */
function putDtr(P, emp, date, fields, by) {
  tkInit(P); let r = findDtr(P, emp.id, date); const isNew = !r;
  if (isNew) { P.seq.dtr++; r = { id: 'd' + P.seq.dtr, emp: emp.id, date, in: '', out: '', inSrc: '', outSrc: '', otReq: 0, otApproved: 0, otStatus: 'none', note: '' }; P.dtr.push(r); }
  Object.assign(r, fields);
  const raw = r.in && r.out ? otRaw(P, emp, date, r.in, r.out) : 0;
  if (raw !== r.otReq) { r.otReq = raw; if (r.otStatus === 'approved' || r.otStatus === 'rejected') { r.otStatus = raw ? 'pending' : 'none'; r.otApproved = 0; } }
  if (raw && r.otStatus === 'none') r.otStatus = 'pending';
  if (!raw) { r.otStatus = 'none'; r.otApproved = 0; }
  if (by) r.by = by; return r;
}
function clockIn(P, emp, now, by, x) {
  tkInit(P); const t = nowLocal(shiftFor(P, emp).tz, now), r = findDtr(P, emp.id, t.date);
  if (r && r.in) throw new Error('You already timed in today at ' + r.in + '.');
  return putDtr(P, emp, t.date, Object.assign({ in: t.time, inSrc: 'self' }, clockExtras(P, 'in', x)), by);
}
function clockOut(P, emp, now, by, x) {
  tkInit(P); const sh = shiftFor(P, emp), t = nowLocal(sh.tz, now); let r = findDtr(P, emp.id, t.date), date = t.date;
  if (sh.night && (!r || !r.in || r.out)) { const y = findDtr(P, emp.id, addDay(t.date, -1)); if (y && y.in && !y.out && hm(t.time) < hm(y.in)) { r = y; date = y.date; } }
  if (!r || !r.in) throw new Error('You have not timed in today.'); if (r.out) throw new Error('You already timed out today at ' + r.out + '.');
  if (!sh.night && hm(t.time) <= hm(r.in)) throw new Error('Time out must be after time in.');
  return putDtr(P, emp, date, Object.assign({ out: t.time, outSrc: 'self' }, clockExtras(P, 'out', x)), by);
}
/* HR adds or corrects a day. otApproved (minutes) may be given to approve overtime in the same step. */
function saveDtr(P, a, by) {
  tkInit(P); const emp = P.employees.find(e => e.id === a.emp); if (!emp) throw new Error('Choose an employee.');
  if (!TKC.validDate(a.date)) throw new Error('Enter a valid date.');
  const tin = String(a.in || '').trim(), tout = String(a.out || '').trim();
  if (!tin && !tout) throw new Error('Enter the time in, the time out, or both.');
  if (tin && hm(tin) === null) throw new Error('Time in must look like 08:55.'); if (tout && hm(tout) === null) throw new Error('Time out must look like 18:05.');
  if (tin && tout && hm(tout) <= hm(tin) && !shiftFor(P, emp).night) throw new Error('Time out must be after time in.');
  const r = putDtr(P, emp, a.date, { in: tin, out: tout, inSrc: tin ? (findDtr(P, emp.id, a.date) || {}).in === tin ? (findDtr(P, emp.id, a.date) || {}).inSrc || 'hr' : 'hr' : '', outSrc: tout ? 'hr' : '', note: String(a.note || '').trim().slice(0, 150), where: WHERE[a.where] && a.where !== 'office' ? a.where : '' }, by);
  if (a.otApproved !== undefined && a.otApproved !== '' && r.otReq) { const m = Math.round(tkNum(a.otApproved, 0)); if (m < 0 || m > r.otReq) throw new Error('Approved overtime cannot be more than the ' + r.otReq + ' minutes worked.'); r.otApproved = m; r.otStatus = m > 0 ? 'approved' : 'rejected'; }
  return r;
}
function deleteDtr(P, id) { const i = (P.dtr || []).findIndex(r => r.id === id); if (i < 0) throw new Error('Time record not found.'); return P.dtr.splice(i, 1)[0]; }
function decideOt(P, a, by) {
  const r = (P.dtr || []).find(x => x.id === a.id); if (!r) throw new Error('Time record not found.'); if (!r.otReq) throw new Error('No overtime to decide on this day.');
  if (a.approve) { const m = a.minutes === undefined || a.minutes === '' ? r.otReq : Math.round(tkNum(a.minutes, 0)); if (!(m > 0) || m > r.otReq) throw new Error('Approved overtime must be between 1 and ' + r.otReq + ' minutes.'); r.otApproved = m; r.otStatus = 'approved'; }
  else { r.otApproved = 0; r.otStatus = 'rejected'; } if (by) r.otBy = by; return r;
}

/* ---- Leave requests: the employee asks, HR decides ---- */
function requestLeave(P, emp, a) {
  tkInit(P); if (!TKC.validDate(a.date)) throw new Error('Enter the first day of leave.'); if (!TKR.LEAVE_TYPES[a.type]) throw new Error('Choose the type of leave.');
  const days = Number(a.days), lim = TKR.LEAVE_BENEFITS[a.type] ? 120 : 30; if (!(days > 0) || days > lim || Math.abs(days * 2 - Math.round(days * 2)) > 1e-9) throw new Error('Days must be in halves, from 0.5 to ' + lim + '.');
  if (P.lreq.some(q => q.emp === emp.id && q.status === 'pending' && q.date === a.date)) throw new Error('You already asked for leave starting on that date.');
  P.seq.lreq++; const q = { id: 'q' + P.seq.lreq, emp: emp.id, date: a.date, days, type: a.type, note: String(a.note || '').trim().slice(0, 150), status: 'pending', asked: a.asked || '' }; P.lreq.push(q); return q;
}
function cancelLeaveReq(P, emp, id) { const q = (P.lreq || []).find(x => x.id === id && x.emp === emp.id); if (!q) throw new Error('Request not found.'); if (q.status !== 'pending') throw new Error('Only a waiting request can be cancelled.'); P.lreq.splice(P.lreq.indexOf(q), 1); return q; }
function decideLeave(P, a, by) {
  const q = (P.lreq || []).find(x => x.id === a.id); if (!q) throw new Error('Request not found.'); if (q.status !== 'pending') throw new Error('This request was already decided.');
  if (a.approve) { const l = TKR.saveLeave(P, { emp: q.emp, date: q.date, days: q.days, type: q.type, note: q.note }); q.leaveId = l.id; q.status = 'approved'; } else q.status = 'declined';
  q.by = by || ''; q.reason = String(a.reason || '').trim().slice(0, 150); return q;
}

/* ---- Import from a biometric or Excel export: employee no., date, time in, time out ---- */
function importDtr(P, rows, by) {
  tkInit(P); const byNo = new Map(P.employees.map(e => [String(e.no).toLowerCase(), e])); let added = 0, updated = 0; const problems = [];
  rows.forEach((x, i) => {
    const n = i + 2, emp = byNo.get(String(x.no || '').trim().toLowerCase());
    if (!emp) { problems.push('Row ' + n + ': no employee has the number "' + String(x.no || '').slice(0, 30) + '".'); return; }
    const had = !!findDtr(P, emp.id, x.date);
    try { saveDtr(P, { emp: emp.id, date: x.date, in: x.in, out: x.out, note: 'Imported' }, by); const r = findDtr(P, emp.id, x.date); r.inSrc = r.in ? 'import' : ''; r.outSrc = r.out ? 'import' : ''; had ? updated++ : added++; } catch (e) { problems.push('Row ' + n + ': ' + e.message); }
  });
  return { added, updated, problems };
}

/* ---- Cutoff computation ---- */
function leaveDayMap(P, empId) {
  const m = {}, emp = P.employees.find(e => e.id === empId), sh = shiftFor(P, emp);
  (P.leaves || []).filter(l => l.emp === empId).forEach(l => {
    const ben = TKR.LEAVE_BENEFITS[l.type] ? TKR.benefitPolicy(P, l.type) : null, cal = !!(ben && ben.cal);
    let cur = l.date, left = l.days, guard = 0;
    while (left > 1e-9 && guard++ < 400) { const off = sh.restDays.includes(dowOf(cur)) || !!holidayOn(P, cur); if (!off) m[cur] = { days: Math.min(1, left), type: l.type }; if (cal || !off) left -= Math.min(1, left); cur = addDay(cur, 1); }
  });
  return m;
}
/* One employee, one cutoff: a row per day and totals that map straight onto the pay run boxes. asOf is the last day to judge (days after it are left alone). */
function dtrSummary(P, empId, from, to, asOf) {
  const emp = P.employees.find(e => e.id === empId); if (!emp) throw new Error('Employee not found.');
  const sh = shiftFor(P, emp), start = hm(sh.start), end = hm(sh.end) + (sh.night ? 1440 : 0), shiftNet = end - start - sh.breakMin, nd = ndCfg(P), ndOn = nd.on && emp.nd !== false, leaveMap = leaveDayMap(P, empId), byDate = new Map((P.dtr || []).filter(r => r.emp === empId).map(r => [r.date, r]));
  const st = Object.assign({}, TKR.PAY_DEFAULTS, P.settings), daily = TKR.dailyRate(emp, st), dailyPaid = emp.rateType === 'daily';
  const t = { present: 0, absent: 0, paidLeave: 0, unpaidLeave: 0, lateMin: 0, utMin: 0, otApprovedMin: 0, otPendingMin: 0, regHolWorked: 0, regHolUnworked: 0, specHolWorked: 0, restDaysWorked: 0, restPremium: 0, ndMin: 0, incomplete: [], pendingOt: [], future: 0 };
  const rows = [];
  for (let d = from; d <= to; d = addDay(d, 1)) {
    if (emp.hired && d < emp.hired) continue;
    const dow = dowOf(d), rest = sh.restDays.includes(dow), hol = holidayOn(P, d), rec = byDate.get(d), lv = leaveMap[d];
    const row = { date: d, dow, rest, holiday: hol ? hol.name : '', holType: hol ? hol.type : '', rec: rec || null, status: '', lateMin: 0, utMin: 0, otMin: 0, leave: lv || null };
    if (asOf && d > asOf) { row.status = 'future'; t.future++; rows.push(row); continue; }
    if (rec && rec.in && rec.out) {
      const sp = spanOf(rec.in, rec.out), a = sp.a, b = sp.b; row.status = 'present'; t.present++;
      if (ndOn) { row.ndMin = nightMinutes(a, b, sh.breakMin); t.ndMin += row.ndMin; }
      if (!rest && !hol) {
        const late = a > start + sh.graceMin ? a - start : 0, ut = b < end ? end - b : 0, cap = Math.max(0, shiftNet);
        row.lateMin = Math.min(late, cap); row.utMin = Math.min(ut, Math.max(0, cap - row.lateMin)); t.lateMin += row.lateMin; t.utMin += row.utMin;
      }
      if (hol) { if (hol.type === 'regular') t.regHolWorked++; else t.specHolWorked++; }
      if (rest) { t.restDaysWorked++; const prem = hol ? (hol.type === 'regular' ? 0.6 : 0.2) : 0.3; t.restPremium += prem + (dailyPaid ? 0 : 1); }
      if (rec.otReq) { if (rec.otStatus === 'approved') { row.otMin = rec.otApproved; t.otApprovedMin += rec.otApproved; } else if (rec.otStatus === 'pending') { t.otPendingMin += rec.otReq; t.pendingOt.push(d); } }
    } else if (rec && (rec.in || rec.out)) { row.status = 'incomplete'; t.incomplete.push(d); t.present++; if (hol) { if (hol.type === 'regular') t.regHolWorked++; else t.specHolWorked++; } }
    else if (lv) { const unp = TKR.leaveUnpaid(P, lv.type); row.status = unp ? 'unpaid leave' : 'leave'; if (unp) t.unpaidLeave += lv.days; else t.paidLeave += lv.days; }
    else if (hol) { row.status = 'holiday'; if (hol.type === 'regular') t.regHolUnworked++; }
    else if (rest) row.status = 'rest day';
    else { row.status = 'absent'; t.absent++; }
    rows.push(row);
  }
  const ndHours = Math.round(t.ndMin / 60 * 100) / 100, otHours = Math.round(t.otApprovedMin / 60 * 100) / 100, holidayPay = Math.round(daily * t.restPremium);
  const inputs = { daysWorked: dailyPaid ? t.present + t.paidLeave : 0, daysAbsent: dailyPaid ? 0 : t.absent + t.unpaidLeave, lateMin: t.lateMin + t.utMin, otHours, ndHours, regHolWorked: t.regHolWorked, regHolUnworked: t.regHolUnworked, specHolWorked: t.specHolWorked, holidayPay };
  return { emp, shift: sh, rows, totals: t, inputs };
}
/* Everyone's cutoff at a glance, with the things HR must clear before posting. */
function cutoffOverview(P, from, to, asOf) {
  return P.employees.filter(e => e.status === 'active').map(e => { const s = dtrSummary(P, e.id, from, to, asOf); return { emp: e, totals: s.totals, inputs: s.inputs, issues: s.totals.incomplete.length + s.totals.pendingOt.length }; });
}

/* Sample time records for the demo: the last 30 days, a few late arrivals, one absence each week, some overtime waiting for approval. */
function buildExampleTime(P, today) {
  tkInit(P);
  P.employees.filter(e => e.status === 'active').forEach((e, ei) => {
    for (let k = 30; k >= 1; k--) {
      const d = addDay(today, -k), dow = dowOf(d); if (dow === 0 || holidayOn(P, d) || (e.hired && d < e.hired)) continue;
      if ((k + ei * 3) % 11 === 4) continue; // absent
      const late = (k + ei) % 6 === 0 ? 12 + ((k * 7) % 20) : 0, ot = (k + ei) % 9 === 2 ? 90 : 0, tin = 8 * 60 + 52 + late, tout = 18 * 60 + 2 + ot;
      const r = putDtr(P, e, d, { in: fmtHm(tin), out: fmtHm(tout), inSrc: 'self', outSrc: 'self' }, 'sample');
      if (r.otReq && k > 8) { r.otStatus = 'approved'; r.otApproved = r.otReq; }
    }
  }); return P;
}
const TK_EXPORT = { WHERE, saveShifts, ND_DEFAULTS, ndCfg, saveNdSettings, nightMinutes, spanOf, CLOCK_DEFAULTS, clockCfg, saveClockSettings, distM, cleanGeo, SHIFT_DEFAULTS, REST_PRESETS, DAY_NAMES, hm, fmtHm, dowOf, addDay, tkInit, shiftFor, saveTimeSettings, cleanShift, nowLocal, holidayOn, findDtr, otRaw, putDtr, clockIn, clockOut, saveDtr, deleteDtr, decideOt, requestLeave, cancelLeaveReq, decideLeave, importDtr, dtrSummary, cutoffOverview, buildExampleTime };
if (typeof module !== 'undefined') module.exports = TK_EXPORT;
