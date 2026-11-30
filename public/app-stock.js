/* ===== Warehouses, serial and batch numbers, progress billing, file attachments ===== */
ui.whf = null; ui.trf = null; ui.pbf = null; ui.trk = null; ui.att = {};
const whs = () => whList(S).filter(w => w.active !== false);
const multiWh = () => whs().length > 1;
function whSel(id, bind, value, opts) {
  opts = opts || {};
  return `<label class="f" for="${id}">${opts.label || 'Warehouse'}<select id="${id}" data-bind="${bind}"${opts.change ? ` data-change="${opts.change}"` : ''}>${whs().map(w => `<option value="${w.id}" ${(value || DEFAULT_WH) === w.id ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select></label>`;
}
function trackWord(it) { return it.track === 'serial' ? 'Serial numbers' : 'Batch numbers'; }
function trackBox(id, bind, value, it, wh, selling) {
  const avail = selling ? trackedStock(S, it.id).filter(r => r.wh === (wh || DEFAULT_WH)) : [];
  const hint = it.track === 'serial' ? 'One for each unit, separated by commas or new lines.' : 'Like LOT-A:5, LOT-B:3 (batch and quantity).';
  return `<label class="f wide" for="${id}">${trackWord(it)}<textarea id="${id}" rows="2" data-bind="${bind}" placeholder="${esc(hint)}">${esc(value || '')}</textarea>
    <span class="muted small">${hint}${selling ? (avail.length ? ' In stock here: ' + esc(avail.slice(0, 12).map(r => r.no + (it.track === 'batch' ? ' (' + qtyFmt(r.qty) + ')' : '')).join(', ')) + (avail.length > 12 ? '…' : '') : ' Nothing in stock here.') : ''}</span></label>`;
}
function trackParseFor(itemId, text, qty) { const it = S.items.find(x => x.id === itemId); return it && it.track ? parseTracking(text, qty, it.track) : undefined; }

/* ---- Warehouses (admin) and transfers (staff) ---- */
function whPanel() {
  const f = ui.whf; if (!f) return '';
  return `<section class="panel stack"><h2>Warehouses</h2>
    <p class="muted small" style="margin:0">Use more than one warehouse if stock sits in different places, such as the showroom and the bodega. Each sale, purchase and adjustment says which warehouse it uses.</p>
    <div class="tblbox"><table style="min-width:460px"><thead><tr><th>Name</th><th class="r">Units held</th><th></th></tr></thead><tbody>
    ${whList(S).map(w => { const held = S.items.reduce((n, i) => n + Math.max(0, whStock(S, i.id, w.id)), 0); return `<tr><td class="acct"><b>${esc(w.name)}</b> ${w.active === false ? '<span class="chip">Not in use</span>' : ''}</td><td class="num">${qtyFmt(held)}</td><td><button class="btn ghost sm" data-act="editWh" data-id="${w.id}">Rename or retire</button></td></tr>`; }).join('')}</tbody></table></div>
    <form class="row" data-form="warehouse" novalidate style="align-items:flex-end"><label class="f" for="wh-name" style="min-width:220px">${f.id ? 'Name' : 'New warehouse'}<input id="wh-name" value="${esc(f.name)}" data-bind="whf.name" placeholder="Pasig showroom"></label>
      ${f.id ? `<label class="chk" for="wh-act"><input id="wh-act" type="checkbox" ${f.active ? 'checked' : ''} data-bind="whf.active"> In use</label>` : ''}
      <button class="btn" type="submit">${f.id ? 'Save' : 'Add warehouse'}</button>${f.id ? '<button type="button" class="btn ghost" data-act="newWh">Cancel</button>' : ''}<button type="button" class="btn ghost" data-act="closeWh">Close</button></form>
    ${ui.err && ui.errWhere === 'wh' ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}</section>`;
}
function transferForm() {
  const f = ui.trf; const it = S.items.find(x => x.id === f.itemId);
  return `<form class="panel stack" data-form="transfer" novalidate><h2>Move stock between warehouses</h2>
    <p class="muted small" style="margin:0">Moving stock does not change the books or the cost. It only changes where the stock is.</p>
    <div class="grid2"><label class="f" for="tr-item">Item<select id="tr-item" data-bind="trf.itemId" data-change="trItem"><option value="">Choose item</option>${S.items.filter(i => stockOf(S, i.id).qty > 0).map(x => `<option value="${x.id}" ${f.itemId === x.id ? 'selected' : ''}>${esc(x.sku + ' · ' + x.name)}</option>`).join('')}</select></label>
      <label class="f" for="tr-date">Date<input id="tr-date" type="date" value="${esc(f.date)}" data-bind="trf.date"></label>
      ${whSel('tr-from', 'trf.from', f.from, { label: 'From', change: 'trItem' })}${whSel('tr-to', 'trf.to', f.to, { label: 'To' })}
      <label class="f" for="tr-qty">Quantity${it ? ' (' + qtyFmt(whStock(S, it.id, f.from || DEFAULT_WH)) + ' ' + esc(it.unit) + ' available)' : ''}<input id="tr-qty" class="mono" inputmode="decimal" value="${esc(f.qty)}" data-bind="trf.qty"></label></div>
    ${it && it.track ? trackBox('tr-tn', 'trf.tn', f.tn, it, f.from, true) : ''}
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}<div class="row"><button class="btn" type="submit">Move stock</button><button type="button" class="btn ghost" data-act="closeTr">Cancel</button></div></form>`;
}
function whBreak(itemId) {
  if (!multiWh()) return ''; const b = whBreakdown(S, itemId);
  return `<div class="muted small">${whList(S).filter(w => b[w.id]).map(w => esc(w.name) + ': ' + qtyFmt(b[w.id])).join(' · ')}</div>`;
}
function numbersPanel() {
  const it = S.items.find(x => x.id === ui.trk); if (!it) return '';
  const rows = trackedStock(S, it.id); const sel = ui.trkNo; const hist = sel ? trackHistory(S, it.id, sel) : null;
  return `<section class="panel stack"><div class="row" style="justify-content:space-between"><h2>${trackWord(it)} in stock: ${esc(it.sku)} · ${esc(it.name)}</h2><button class="btn ghost sm" data-act="closeNums">Close</button></div>
    <div class="tblbox"><table style="min-width:420px"><thead><tr><th>${it.track === 'serial' ? 'Serial number' : 'Batch'}</th><th>Where</th>${it.track === 'batch' ? '<th class="r">Quantity</th>' : ''}<th></th></tr></thead><tbody>
    ${rows.map(r => `<tr><td class="acct"><b>${esc(r.no)}</b></td><td class="small">${esc(whName(S, r.wh))}</td>${it.track === 'batch' ? `<td class="num">${qtyFmt(r.qty)}</td>` : ''}<td><button class="btn ghost sm" data-act="trackHist" data-no="${esc(r.no)}">History</button></td></tr>`).join('') || `<tr><td colspan="4" class="empty">Nothing in stock with a ${it.track === 'serial' ? 'serial' : 'batch'} number.</td></tr>`}</tbody></table></div>
    ${hist ? `<div class="small"><b>${esc(sel)}</b>: ${hist.map(h => fmtDate(h.date) + ' · ' + ({ bill: 'received', invoice: 'sold', adjust: 'adjusted', transfer: 'moved', credit: 'credit note', void: 'void' }[h.kind] || h.kind) + (h.doc ? ' · ' + esc(h.doc) : '') + ' · ' + esc(whName(S, h.wh)) + ' (' + (h.qty > 0 ? '+' : '') + qtyFmt(h.qty) + ')').join('<br>')}</div>` : ''}</section>`;
}

/* ---- Progress billing ---- */
function progressInfo(o) {
  if (o.kind !== 'quote' || o.lines.some(l => l.itemId)) return '';
  const done = (o.progress || []).reduce((n, x) => n + x.pct, 0), f = ui.pbf && ui.pbf.id === o.id ? ui.pbf : null; const can_ = can('staff') && ['open', 'accepted'].includes(o.status);
  return `${(o.progress || []).length ? `<div class="small muted">Billed ${done}%: ${o.progress.map(x => esc(x.number) + ' · ' + fmtDate(x.date) + ' · ' + x.pct + '% · ' + num(x.amount)).join(' ; ')}</div>` : ''}
    ${can_ && !f ? `<div class="row"><button class="btn ghost sm" data-act="askProgress" data-id="${o.id}">Bill in stages${done ? ' (' + (100 - done) + '% left)' : ''}</button></div>` : ''}
    ${f ? `<form class="panel stack" data-form="progress" novalidate><div class="grid2"><label class="f" for="pb-pct">Percent to bill now (${100 - done}% left)<input id="pb-pct" class="mono" inputmode="decimal" value="${esc(f.pct)}" data-bind="pbf.pct"></label>
      <label class="f" for="pb-date">Invoice date<input id="pb-date" type="date" value="${esc(f.date)}" data-bind="pbf.date"></label><label class="f" for="pb-due">Due date<input id="pb-due" type="date" value="${esc(f.due)}" data-bind="pbf.due"></label></div>
      <div class="small muted">Creates a sales invoice for that share of every line, with VAT. For services: quotations with stocked items are invoiced normally so stock and cost are recorded.</div>
      ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}<div class="row"><button class="btn sm" type="submit">Create invoice</button><button type="button" class="btn ghost sm" data-act="cancel">Cancel</button></div></form>` : ''}`;
}

/* ---- File attachments ---- */
const ATT_OK = '.pdf,.jpg,.jpeg,.png,.webp,.txt,.csv,.doc,.docx,.xls,.xlsx';
function attachPanel(ref, rid) {
  const key = ref + rid; if (!ui.att[key]) return '';
  const list = S.attach.filter(a => a.ref === ref && a.rid === rid); const sz = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  return `<div class="panel stack"><b>Files</b>
    ${list.map(a => `<div class="row" style="justify-content:space-between"><span style="overflow-wrap:anywhere"><a href="/api/attachment/${a.id}" download="${esc(a.name)}">${esc(a.name)}</a> <span class="muted small">${sz(a.size)}${a.by ? ' · ' + esc(a.by) : ''}</span></span>${can('staff') ? `<button class="btn ghost sm" data-act="delAtt" data-id="${a.id}">Remove</button>` : ''}</div>`).join('') || '<div class="muted small">No files yet.</div>'}
    ${can('staff') ? `<div class="row"><label class="btn ghost sm" for="att-${key}" style="cursor:pointer">Add a file</label><input id="att-${key}" type="file" accept="${ATT_OK}" hidden data-attfile="1" data-ref="${ref}" data-rid="${rid}"><span class="muted small">PDF, pictures, Word, Excel, CSV or text. Up to 3 MB each.</span></div>` : ''}
    ${ui.err && ui.errWhere === 'att' ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}</div>`;
}
function attachBtn(ref, rid) { const n = S.attach.filter(a => a.ref === ref && a.rid === rid).length; return `<button class="btn ghost sm" data-act="toggleAtt" data-ref="${ref}" data-rid="${rid}">Files${n ? ' (' + n + ')' : ''}</button>`; }
const ATT_MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', txt: 'text/plain', csv: 'text/csv', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
function uploadAttachment(el) {
  const file = el.files && el.files[0]; const ref = el.dataset.ref, rid = el.dataset.rid; el.value = ''; if (!file) return;
  const ext = (file.name.split('.').pop() || '').toLowerCase(), type = ATT_MIME[ext];
  ui.errWhere = 'att';
  if (!type) { ui.err = 'That file type is not allowed. Use PDF, pictures, Word, Excel, CSV or text.'; render(); return; }
  if (file.size > 3 * 1024 * 1024) { ui.err = 'Files can be up to 3 MB.'; render(); return; }
  const rd = new FileReader();
  rd.onload = async () => { const b64 = String(rd.result).split(',')[1] || ''; if (await op('addAttachment', { ref, rid, name: file.name, type, data: b64 }, 'File added')) { ui.err = ''; render(); } };
  rd.onerror = () => { ui.err = 'The file could not be read.'; render(); }; rd.readAsDataURL(file);
}

const STOCK_ACTIONS = {
  newWh: () => { ui.err = ''; ui.whf = { id: '', name: '', active: true }; render(); },
  editWh: b => { const w = whList(S).find(x => x.id === b.dataset.id); ui.err = ''; ui.whf = { id: w.id, name: w.name, active: w.active !== false }; render(); },
  closeWh: () => { ui.whf = null; ui.err = ''; render(); },
  openWh: () => { ui.err = ''; ui.whf = { id: '', name: '', active: true }; render(); },
  newTr: () => { ui.err = ''; ui.trf = { itemId: '', from: DEFAULT_WH, to: (whs().find(w => w.id !== DEFAULT_WH) || {}).id || '', qty: '', date: today, tn: '' }; render(); },
  closeTr: () => { ui.trf = null; ui.err = ''; render(); },
  openNums: b => { ui.trk = b.dataset.id; ui.trkNo = null; render(); },
  closeNums: () => { ui.trk = null; ui.trkNo = null; render(); },
  trackHist: b => { ui.trkNo = b.dataset.no; render(); },
  askProgress: b => { ui.err = ''; ui.pbf = { id: b.dataset.id, pct: '', date: today, due: addDays(today, 30) }; render(); },
  toggleAtt: b => { const k = b.dataset.ref + b.dataset.rid; ui.att[k] = !ui.att[k]; ui.err = ''; render(); },
  delAtt: b => op('deleteAttachment', { id: b.dataset.id }, 'File removed').then(ok => { if (ok) render(); }),
};
const STOCK_CHANGES = { trItem: () => render(), adjItem: () => render(), dfWh: () => render() };
const STOCK_FORMS = {
  warehouse: async () => { const f = ui.whf; ui.errWhere = 'wh'; if (await op('saveWarehouse', { id: f.id, name: f.name, active: f.id ? !!f.active : true }, 'Warehouse saved')) { ui.whf = { id: '', name: '', active: true }; render(); } },
  transfer: async () => { const f = ui.trf, it = S.items.find(x => x.id === f.itemId); ui.errWhere = ''; if (await op('transferStock', { itemId: f.itemId, from: f.from, to: f.to, qty: Number(f.qty), date: f.date, tracking: it && it.track ? parseTracking(f.tn, Number(f.qty) || 0, it.track) : [] }, 'Stock moved')) { ui.trf = null; render(); } },
  progress: async () => { const f = ui.pbf; if (await op('progressBill', { id: f.id, date: f.date, due: f.due, pct: Number(f.pct) }, 'Invoice created')) { ui.pbf = null; render(); } },
};
