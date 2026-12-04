/* ===== Petty cash: employees send a claim with a receipt; Accounting approves it and the money comes out of the Petty Cash Fund ===== */
ui.pc = { date: '', vendor: '', desc: '', cat: 'supplies', amount: '', vat: false };
ui.pt = { rep: { date: '', amount: '', from: '', memo: '' }, dec: null, show: 'pending' };
const ptList = () => S.petty || [];
const ptCatName = k => (PETTY_CATS.find(c => c[0] === k) || [k, k])[1];
const ptChip = c => `<span class="chip ${c.status === 'approved' ? 'good' : c.status === 'rejected' ? 'bad' : 'warn'}">${c.status === 'pending' ? 'Waiting' : c.status === 'approved' ? 'Approved' : 'Rejected'}</span>`;
const ptUrl = id => (window.PETTY_URL ? window.PETTY_URL(id) : `/api/pettyfile/${id}`);
const ptRcpt = c => !c.receipt ? '<span class="muted small">No receipt</span>' : /^image\//.test(c.receipt.type)
  ? `<a href="${esc(ptUrl(c.id))}" target="_blank" rel="noopener"><img src="${esc(ptUrl(c.id))}" alt="Receipt for ${esc(c.no)}" loading="lazy" style="width:46px;height:46px;object-fit:cover;border-radius:4px;border:1px solid var(--line);vertical-align:middle"></a>`
  : `<a href="${esc(ptUrl(c.id))}" target="_blank" rel="noopener">View PDF</a>`;
const ptNum = v => Number(String(v || '').replace(/,/g, '')) || 0;

/* ---- Accounting: fund, waiting claims, history ---- */
function viewPetty() {
  const fund = pettyFund(S), all = ptList().slice().reverse(), wait = all.filter(c => c.status === 'pending'), done = all.filter(c => c.status !== 'pending');
  const cash = S.accounts.filter(a => a.type === 'asset' && a.active !== false && /^10/.test(a.code) && a.code !== '1010'), exp = S.accounts.filter(a => a.type === 'expense' && a.active !== false);
  const r = ui.pt.rep, d = ui.pt.dec, staff = can('staff');
  const decForm = c => { const dc = d; return `<tr><td colspan="8"><form class="panel stack" data-form="ptdecide" novalidate style="margin:6px 0">
      <b>${dc.decision === 'approve' ? 'Approve' : 'Reject'} ${esc(c.no)}: ${esc(c.vendor)}, ${num(c.amount)}</b>
      ${dc.decision === 'approve' ? `<div class="grid2">
        <label class="f" for="pt-acct">Expense account<select id="pt-acct" data-bind="pt.dec.account">${exp.map(a => `<option value="${a.id}" ${dc.account === a.id ? 'selected' : ''}>${esc(a.code)} ${esc(a.name)}</option>`).join('')}</select></label>
        <label class="f" for="pt-date">Post on<input id="pt-date" type="date" value="${esc(dc.date)}" data-bind="pt.dec.date"></label>
        <label class="f" for="pt-proj">Project (optional)<input id="pt-proj" list="dl-projects" value="${esc(dc.project || '')}" data-bind="pt.dec.project" autocomplete="off"></label>
        ${S.settings.vatRegistered ? `<label class="chk" for="pt-vat"><input id="pt-vat" type="checkbox" ${dc.vat ? 'checked' : ''} data-bind="pt.dec.vat"> The receipt has VAT (claim input VAT)</label>` : ''}</div>
        <p class="help muted small" style="margin:0">Posts: expense (and input VAT) debited, Petty Cash Fund credited.</p>`
      : `<label class="f" for="pt-note">Reason (the employee will see this)<input id="pt-note" value="${esc(dc.note || '')}" data-bind="pt.dec.note" maxlength="200" autocomplete="off"></label>`}
      ${ui.err && ui.errWhere === 'pt' ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
      <div class="row"><button class="btn" type="submit">${dc.decision === 'approve' ? 'Approve and post' : 'Reject claim'}</button><button type="button" class="btn ghost" data-act="ptClose">Cancel</button></div></form></td></tr>`; };
  const row = (c, pending) => `<tr><td style="white-space:nowrap">${fmtDate(c.date)}</td><td>${esc(c.empName)}<div class="muted small">${esc(c.no)}</div></td><td>${esc(c.vendor)}<div class="muted small">${esc(c.desc)}</div></td><td class="small">${esc(ptCatName(c.cat))}${c.vat ? '<div class="muted small">with VAT</div>' : ''}</td><td class="num">${num(c.amount)}</td><td>${ptRcpt(c)}</td>
    <td>${pending ? (staff ? `<button class="btn sm" data-act="ptOpen" data-id="${c.id}" data-k="approve">Approve</button> <button class="btn ghost sm" data-act="ptOpen" data-id="${c.id}" data-k="reject">Reject</button>` : '') : `${ptChip(c)}<div class="muted small">${c.status === 'approved' ? esc(c.entryNo || '') : esc(c.note || '')}</div>`}</td></tr>${pending && d && d.id === c.id ? decForm(c) : ''}`;
  const th = '<tr><th>Date</th><th>Employee</th><th>Paid to</th><th>Type</th><th class="r">Amount</th><th>Receipt</th><th></th></tr>';
  return `<div class="pagehead"><div><h1>Petty cash</h1><p class="help">Employees send claims with a receipt. Approving one posts it and pays it out of the Petty Cash Fund.</p></div></div>
    <section class="panel stack"><div class="row" style="align-items:baseline;gap:18px"><div><div class="muted small">Petty Cash Fund balance</div><div style="font:600 28px var(--f-mono)">${num(fund)}</div></div><div><div class="muted small">Claims waiting</div><div style="font:600 28px var(--f-mono)">${wait.length}</div></div></div>
      ${staff ? `<form class="grid2" data-form="ptrep" novalidate><label class="f" for="pr-date">Date<input id="pr-date" type="date" value="${esc(r.date || today)}" data-bind="pt.rep.date"></label>
        <label class="f" for="pr-amt">Put into the fund (₱)<input id="pr-amt" class="mono" inputmode="decimal" value="${esc(r.amount)}" data-bind="pt.rep.amount" autocomplete="off"></label>
        <label class="f" for="pr-from">Take it from<select id="pr-from" data-bind="pt.rep.from"><option value="">Choose…</option>${cash.map(a => `<option value="${a.id}" ${r.from === a.id ? 'selected' : ''}>${esc(a.code)} ${esc(a.name)}</option>`).join('')}</select></label>
        <label class="f" for="pr-memo">Note (optional)<input id="pr-memo" value="${esc(r.memo)}" data-bind="pt.rep.memo" maxlength="150" autocomplete="off"></label>
        ${ui.err && ui.errWhere === 'ptrep' ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}<div class="row"><button class="btn" type="submit">Replenish fund</button></div></form><p class="help muted small" style="margin:0">Use this for the first amount too. It moves cash or bank money into the Petty Cash Fund (account 1010).</p>` : ''}</section>
    <section class="panel"><h2>Waiting for approval</h2><div class="tblbox"><table style="min-width:640px"><thead>${th}</thead><tbody>${wait.map(c => row(c, true)).join('') || '<tr><td colspan="7" class="empty">No claims waiting.</td></tr>'}</tbody></table></div></section>
    <section class="panel"><h2>History</h2><div class="tblbox"><table style="min-width:640px"><thead>${th}</thead><tbody>${done.slice(0, 60).map(c => row(c, false)).join('') || '<tr><td colspan="7" class="empty">Nothing yet.</td></tr>'}</tbody></table></div></section>`;
}

/* ---- Employee: send a claim ---- */
function viewMyPetty() {
  return empPage('Petty cash', 'Claim back money you spent for the company. Attach a photo of the receipt.', ({ h }) => {
    const f = ui.pc, cats = h.pettyCats || PETTY_CATS, list = h.petty || [];
    return `<form class="panel stack" data-form="pcclaim" novalidate><h2>New claim</h2><div class="grid2">
      <label class="f" for="pc-date">Date on the receipt<input id="pc-date" type="date" value="${esc(f.date || today)}" max="${today}" data-bind="pc.date"></label>
      <label class="f" for="pc-amt">Amount (₱)<input id="pc-amt" class="mono" inputmode="decimal" value="${esc(f.amount)}" data-bind="pc.amount" autocomplete="off"></label>
      <label class="f" for="pc-vendor">Paid to (store or person)<input id="pc-vendor" value="${esc(f.vendor)}" data-bind="pc.vendor" maxlength="120" autocomplete="off"></label>
      <label class="f" for="pc-cat">Kind of expense<select id="pc-cat" data-bind="pc.cat">${cats.map(c => `<option value="${c[0]}" ${f.cat === c[0] ? 'selected' : ''}>${esc(c[1])}</option>`).join('')}</select></label></div>
      <label class="f" for="pc-desc">What was it for?<input id="pc-desc" value="${esc(f.desc)}" data-bind="pc.desc" maxlength="200" autocomplete="off"></label>
      ${h.vatRegistered ? `<label class="chk" for="pc-vat"><input id="pc-vat" type="checkbox" ${f.vat ? 'checked' : ''} data-bind="pc.vat"> The receipt shows VAT</label>` : ''}
      <label class="f" for="pc-file">Receipt (photo or PDF, up to 3 MB)<input id="pc-file" type="file" accept="image/*,application/pdf"></label>
      ${ui.err && ui.errWhere === 'pc' ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
      <div class="row"><button class="btn" type="submit">Send for approval</button></div></form>
    <section class="panel"><h2>My claims</h2><div class="tblbox"><table style="min-width:560px"><thead><tr><th>Date</th><th>Paid to</th><th class="r">Amount</th><th>Status</th><th></th></tr></thead><tbody>
      ${list.map(c => `<tr><td style="white-space:nowrap">${fmtDate(c.date)}</td><td>${esc(c.vendor)}<div class="muted small">${esc(c.no)} · ${esc(c.desc)}</div></td><td class="num">${num(c.amount)}</td><td>${ptChip(c)}${c.status === 'rejected' ? `<div class="small" style="max-width:220px">${esc(c.note || '')}</div>` : ''}</td><td>${ptRcpt(c)} ${c.status === 'pending' ? `<button class="btn ghost sm" data-act="pcCancel" data-id="${c.id}">Withdraw</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">No claims yet.</td></tr>'}</tbody></table></div></section>`;
  });
}

function pcReadReceipt(file) { // phone photos are large, so pictures are shrunk before sending
  return new Promise((resolve, reject) => {
    const ext = (file.name.split('.').pop() || '').toLowerCase(), type = file.type || ATT_MIME[ext];
    if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(type || '')) return reject(new Error('Use a photo (JPG, PNG) or a PDF.'));
    const rd = new FileReader(); rd.onerror = () => reject(new Error('The receipt could not be read.'));
    rd.onload = () => {
      if (type === 'application/pdf' || file.size < 700 * 1024) { if (file.size > 3 * 1024 * 1024) return reject(new Error('The receipt can be up to 3 MB.')); return resolve({ name: file.name, type, data: String(rd.result).split(',')[1] || '' }); }
      const img = new Image(); img.onerror = () => reject(new Error('That picture could not be opened.'));
      img.onload = () => { const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); const url = c.toDataURL('image/jpeg', 0.82); resolve({ name: file.name.replace(/\.[^.]+$/, '') + '.jpg', type: 'image/jpeg', data: url.split(',')[1] }); };
      img.src = String(rd.result);
    };
    rd.readAsDataURL(file);
  });
}

const PETTY_ACTIONS = {
  ptOpen: b => { const c = ptList().find(x => x.id === b.dataset.id), cat = PETTY_CATS.find(x => x[0] === c.cat), ex = S.accounts.find(a => a.code === (cat && cat[2])) || S.accounts.find(a => a.type === 'expense'); ui.err = ''; ui.pt.dec = { id: c.id, decision: b.dataset.k, account: ex ? ex.id : '', date: today, vat: !!c.vat && !!S.settings.vatRegistered, note: '', project: '' }; render(); },
  ptClose: () => { ui.pt.dec = null; ui.err = ''; render(); },
  pcCancel: b => hrOp('hr.pettyCancel', { id: b.dataset.id }, 'Claim withdrawn'),
};
const PETTY_FORMS = {
  ptrep: async () => { const r = ui.pt.rep; ui.errWhere = 'ptrep'; if (await op('pettyReplenish', { date: r.date || today, amount: ptNum(r.amount), from: r.from, memo: r.memo }, 'Fund replenished')) { ui.pt.rep = { date: '', amount: '', from: '', memo: '' }; render(); } },
  ptdecide: async () => { const d = ui.pt.dec; ui.errWhere = 'pt'; if (await op('pettyDecide', { id: d.id, decision: d.decision, account: d.account, vat: d.vat, date: d.date, note: d.note, project: d.project }, d.decision === 'approve' ? 'Approved and posted' : 'Claim rejected')) { ui.pt.dec = null; render(); } },
  pcclaim: async () => {
    const f = ui.pc, el = document.getElementById('pc-file'), file = el && el.files && el.files[0]; ui.errWhere = 'pc';
    if (!file) { ui.err = 'Attach a photo or PDF of the receipt.'; render(); return; }
    let rc; try { rc = await pcReadReceipt(file); } catch (e) { ui.err = e.message; render(); return; }
    if (await hrOp('hr.pettySubmit', { date: f.date || today, vendor: f.vendor, desc: f.desc, cat: f.cat, amount: ptNum(f.amount), vat: f.vat, name: rc.name, type: rc.type, data: rc.data }, 'Claim sent for approval')) { ui.pc = { date: '', vendor: '', desc: '', cat: 'supplies', amount: '', vat: false }; render(); }
  },
};
