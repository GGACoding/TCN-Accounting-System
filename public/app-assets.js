/* ===== Fixed assets: register, monthly depreciation, disposals ===== */
ui.af = null; ui.afd = null; ui.assetView = 'active';

const lastEndedYm = () => monthEnd(ymOf(today)) <= today ? ymOf(today) : ymAdd(ymOf(today), -1);
function newAF() { return { id: '', name: '', acct: '', date: today, cost: '', salvage: '0', life: '60', location: '', serial: '', project: '', cc: '', note: '', acquire: 'post', paidFrom: '', inputVat: '', booked: '', lifeTouched: false }; }
function assetAccounts() { return S.accounts.filter(a => a.type === 'asset' && a.active !== false && /^14\d\d$/.test(a.code) && a.code !== '1490'); }
function projectedAccum(a, date) {
  let acc = assetAccum(a); const have = new Set((a.posted || []).map(p => p.ym)), through = ymAdd(ymOf(date), -1);
  for (let i = ymIdx(ymOf(a.date)); i <= Math.min(ymIdx(through), ymIdx(ymAdd(ymOf(a.date), a.life - 1))); i++) { const ym = ymAdd('0000-01', i); if (!have.has(ym)) acc += assetMonthAmount(a, ym); }
  return acc;
}
function assetForm() {
  const f = ui.af, ed = !!f.id, cur = ed ? S.assets.find(x => x.id === f.id) : null, locked = cur && ((cur.posted || []).length > 0 || cur.acqEntryId);
  const accts = assetAccounts(), payFrom = S.accounts.filter(a => a.active !== false && ['asset', 'liability', 'equity'].includes(a.type) && !controlIds(S).includes(a.id) && a.id !== f.acct && !/^14\d\d$/.test(a.code));
  return `<form class="panel stack" data-form="asset" novalidate><h2>${ed ? 'Edit ' + esc(cur.tag) : 'Add a fixed asset'}</h2>
    ${locked ? '<p class="note" style="margin:0">Depreciation or the purchase entry is already posted, so cost, dates, life and account are locked. You can still change the details below.</p>' : ''}
    <div class="grid2">
      <label class="f" for="af-name">Asset name<input id="af-name" value="${esc(f.name)}" data-bind="af.name" placeholder="Delivery van, panel saw, laptops…"></label>
      <label class="f" for="af-acct">Asset account<select id="af-acct" data-bind="af.acct" data-change="afAcct" ${locked ? 'disabled' : ''}><option value="">Choose account</option>${accts.map(a => `<option value="${a.id}" ${f.acct === a.id ? 'selected' : ''}>${esc(a.code + ' · ' + a.name)}</option>`).join('')}</select></label>
      <label class="f" for="af-date">Put into use on<input id="af-date" type="date" value="${f.date}" data-bind="af.date" ${locked ? 'disabled' : ''}></label>
      <label class="f" for="af-cost">Cost, without VAT<input id="af-cost" class="mono" inputmode="decimal" value="${esc(f.cost)}" data-bind="af.cost" ${locked ? 'disabled' : ''}></label>
      <label class="f" for="af-salv">Residual value (what it is worth at the end)<input id="af-salv" class="mono" inputmode="decimal" value="${esc(f.salvage)}" data-bind="af.salvage" ${locked ? 'disabled' : ''}></label>
      <label class="f" for="af-life">Useful life (months)<input id="af-life" class="mono" inputmode="numeric" value="${esc(f.life)}" data-bind="af.life" data-change="afLife" ${locked ? 'disabled' : ''}></label>
      <label class="f" for="af-loc">Location or custodian<input id="af-loc" value="${esc(f.location)}" data-bind="af.location"></label>
      <label class="f" for="af-ser">Serial or plate number<input id="af-ser" value="${esc(f.serial)}" data-bind="af.serial"></label>
      <label class="f" for="af-proj">Project (optional)<input id="af-proj" list="dl-af-proj" value="${esc(f.project)}" data-bind="af.project"></label>${dl('dl-af-proj', projectNames(S))}
      ${ccSel('af-cc', 'af.cc', f.cc)}
    </div>
    <label class="f" for="af-note">Note<input id="af-note" value="${esc(f.note)}" data-bind="af.note"></label>
    ${!ed ? `<div class="panel stack" style="box-shadow:none;padding:12px"><b>How is it recorded in the books?</b>
      <label class="chk" for="af-aq1"><input id="af-aq1" type="radio" name="acq" ${f.acquire === 'post' ? 'checked' : ''} data-val="post" data-act="afAcq"> Record the purchase now</label>
      ${f.acquire === 'post' ? `<div class="grid2"><label class="f" for="af-paid">Paid from<select id="af-paid" data-bind="af.paidFrom"><option value="">Choose account</option>${payFrom.map(a => `<option value="${a.id}" ${f.paidFrom === a.id ? 'selected' : ''}>${esc(a.code + ' · ' + a.name)}</option>`).join('')}</select></label>
      ${S.settings.vatRegistered ? `<label class="f" for="af-vat">Input VAT paid (optional)<input id="af-vat" class="mono" inputmode="decimal" value="${esc(f.inputVat)}" data-bind="af.inputVat"></label>` : ''}</div><div class="muted small">For a purchase on a supplier bill, use the next option instead so it is not counted twice.</div>` : ''}
      <label class="chk" for="af-aq2"><input id="af-aq2" type="radio" name="acq" ${f.acquire === 'existing' ? 'checked' : ''} data-val="existing" data-act="afAcq"> Already recorded (on a supplier bill or in the opening balances)</label>
      ${f.acquire === 'existing' ? `<label class="f" for="af-book">Already depreciated through (optional, for older assets)<input id="af-book" type="month" value="${esc(f.booked)}" data-bind="af.booked"></label><div class="muted small">Months up to this one are treated as already in your books, so only later months are posted.</div>` : ''}
    </div>` : ''}
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
    <div class="row"><button class="btn" type="submit">${ed ? 'Save changes' : 'Add asset'}</button><button type="button" class="btn ghost" data-act="closeAsset">Cancel</button></div></form>`;
}
function disposeForm() {
  const f = ui.afd, a = S.assets.find(x => x.id === f.id); if (!a) return '';
  const valid = validDate(f.date) && f.date >= a.date, accum = valid ? projectedAccum(a, f.date) : assetAccum(a), nbv = a.cost - accum, pr = toCents(f.proceeds || 0), gl = pr - nbv;
  return `<form class="panel stack" data-form="dispose" novalidate><h2>Sell or dispose of ${esc(a.name)} <span class="muted small">${esc(a.tag)}</span></h2>
    <p class="help muted small" style="margin:0">Depreciation is posted up to the month before disposal, then the gain or loss is recorded. Enter proceeds without VAT; if the sale has output VAT, use a sales invoice instead.</p>
    <div class="grid2"><label class="f" for="ad-date">Date<input id="ad-date" type="date" value="${f.date}" data-bind="afd.date" data-rerender="1"></label>
    <label class="f" for="ad-pr">Amount received (0 if scrapped)<input id="ad-pr" class="mono" inputmode="decimal" value="${esc(f.proceeds)}" data-bind="afd.proceeds" data-rerender="1"></label>
    ${pr > 0 ? `<label class="f" for="ad-acct">Deposited to<select id="ad-acct" data-bind="afd.account">${acctOptions(cashAccounts(), f.account)}</select></label>` : ''}</div>
    <div class="totals"><span>Cost <b>${num(a.cost)}</b></span><span>Accumulated depreciation <b>${num(accum)}</b></span><span>Book value <b>${num(nbv)}</b></span><span>${gl >= 0 ? 'Gain' : 'Loss'} <b>${num(Math.abs(gl))}</b></span></div>
    ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
    <div class="row"><button class="btn" type="submit">Post disposal</button><button type="button" class="btn ghost" data-act="closeDispose">Cancel</button></div></form>`;
}
function viewAssets() {
  const R = assetRegister(S, today), pend = pendingDepreciation(S, today), pendTotal = pend.reduce((n, m) => n + m.amount, 0), yr = depreciationSchedule(S, yearStart, today);
  const rows = R.rows.filter(r => ui.assetView === 'all' || (ui.assetView === 'active' ? r.asset.status === 'active' : r.asset.status === 'disposed'));
  const monthly = R.rows.filter(r => r.asset.status === 'active' && !r.fully).reduce((n, r) => n + r.monthly, 0);
  const lastPosted = S.assets.flatMap(a => (a.posted || []).filter(p => p.entryId).map(p => p.ym)).sort().pop();
  const diffs = R.recon.filter(x => x.register !== x.ledger), accDiff = R.accumRegister !== R.accumLedger;
  return `<div class="pagehead"><div><h1>Fixed assets</h1><p class="help">Equipment, vehicles and furniture. Depreciation posts every month end.</p></div>
    <div class="row">${can('staff') ? '<button class="btn" data-act="newAsset">Add asset</button>' : ''}<button class="btn ghost" data-act="assetXlsx">Download Excel</button><button class="btn ghost" data-act="assetCsv">Download CSV</button></div></div>
  ${pend.length ? `<div class="banner"><p><b>Depreciation is ready to post</b> for ${pend.length} ${pend.length === 1 ? 'month' : 'months'}, through ${ymLabel(pend[pend.length - 1].ym)}: ${money(pendTotal)}.</p>${can('admin') ? `<button class="btn sm" data-act="runDep" data-ym="${pend[pend.length - 1].ym}">Post depreciation</button>` : '<span class="muted small">An administrator posts it.</span>'}</div>` : ''}
  ${ui.af ? assetForm() : ''}${ui.afd ? disposeForm() : ''}
  <section class="kpis" aria-label="Asset totals">
    <div class="kpi t-info"><span class="kico">${icon('tool')}</span><div class="kbody"><div class="label">Cost of assets in use</div><div class="v">${money(R.tot.cost)}</div><div class="s">${R.rows.filter(r => r.asset.status === 'active').length} assets</div></div></div>
    <div class="kpi t-warn"><span class="kico">${icon('trend')}</span><div class="kbody"><div class="label">Accumulated depreciation</div><div class="v">${money(R.tot.accum)}</div><div class="s">${money(yr.total)} posted this year</div></div></div>
    <div class="kpi t-good"><span class="kico">${icon('cash')}</span><div class="kbody"><div class="label">Book value today</div><div class="v">${money(R.tot.nbv)}</div><div class="s">About ${money(monthly)} a month</div></div></div>
  </section>
  <div class="row"><div class="seg" role="group" aria-label="Show">${[['active', 'In use'], ['disposed', 'Disposed'], ['all', 'All']].map(([k, l]) => `<button data-act="assetView" data-k="${k}" aria-pressed="${ui.assetView === k}">${l}</button>`).join('')}</div>
    ${can('admin') && lastPosted ? `<button class="btn ghost sm" data-act="undoDep" data-ym="${lastPosted}">Undo ${ymLabel(lastPosted)} depreciation</button>` : ''}</div>
  <section class="panel" style="padding:8px 0"><div class="tblbox"><table style="min-width:760px"><thead><tr><th>Asset</th><th>In use since</th><th class="r">Life</th><th class="r">Cost</th><th class="r">Accumulated</th><th class="r">Book value</th><th></th></tr></thead><tbody>
  ${rows.map(r => { const a = r.asset; return `<tr><td class="acct"><b>${esc(a.name)}</b> <span class="muted small">${esc(a.tag)}</span>${a.status === 'disposed' ? ' <span class="chip">Disposed ' + fmtDate(a.disposed.date) + '</span>' : r.fully ? ' <span class="chip good">Fully depreciated</span>' : ''}
      <div class="muted small">${esc(acctLabel(acctById(S, a.acct)))}${a.location ? ' · ' + esc(a.location) : ''}${a.serial ? ' · ' + esc(a.serial) : ''}${a.project ? ' · ' + esc(a.project) : ''}</div></td>
      <td>${fmtDate(a.date)}</td><td class="num">${a.life} mo</td><td class="num">${num(a.status === 'disposed' ? a.cost : r.cost)}</td><td class="num">${num(a.status === 'disposed' ? a.disposed.accum : r.accum)}</td><td class="num">${a.status === 'disposed' ? `<span class="muted">${a.disposed.gain >= 0 ? 'gain ' : 'loss '}${num(Math.abs(a.disposed.gain))}</span>` : num(r.nbv)}</td>
      <td>${a.status === 'active' ? `<div class="row" style="flex-wrap:nowrap">${can('staff') ? `<button class="btn ghost sm" data-act="editAsset" data-id="${a.id}">Edit</button>` : ''}${can('admin') ? `<button class="btn ghost sm" data-act="askDispose" data-id="${a.id}">Sell or dispose</button>${!a.acqEntryId && !(a.posted || []).some(p => p.entryId) ? `<button class="btn ghost sm" data-act="delAsset" data-id="${a.id}">Remove</button>` : ''}` : ''}</div>` : ''}</td></tr>`; }).join('') || `<tr><td colspan="7"><div class="empty">${ui.assetView === 'disposed' ? 'Nothing disposed yet.' : 'No fixed assets yet. Add one when you buy equipment, a vehicle or furniture.'}</div></td></tr>`}
  </tbody></table></div></section>
  ${diffs.length || accDiff ? `<div class="note">The register and the ledger differ${diffs.map(x => ' · ' + esc(x.name) + ': register ' + num(x.register) + ' vs ledger ' + num(x.ledger)).join('')}${accDiff ? ' · Accumulated depreciation: register ' + num(R.accumRegister) + ' vs ledger ' + num(R.accumLedger) : ''}. This is expected when older assets are already in your opening balances, but check it with your accountant.</div>` : S.assets.length ? '<div class="small muted">The register agrees with the ledger.</div>' : ''}
  <p class="help muted small">Straight-line, by full month from when the asset is put to use. The starter useful lives are suggestions; confirm them with your accountant.</p>`;
}
const ASSET_ACTIONS = {
  newAsset: () => { go('assets'); ui.af = newAF(); ui.afd = null; ui.err = ''; render(); window.scrollTo(0, 0); },
  editAsset: b => { const a = S.assets.find(x => x.id === b.dataset.id); if (!a) return; ui.afd = null; ui.err = ''; ui.af = { id: a.id, name: a.name, acct: a.acct, date: a.date, cost: inputVal(a.cost), salvage: inputVal(a.salvage), life: String(a.life), location: a.location, serial: a.serial, project: a.project, cc: a.cc || '', note: a.note || '', acquire: 'existing', paidFrom: '', inputVat: '', booked: '' }; render(); window.scrollTo(0, 0); },
  closeAsset: () => { ui.af = null; ui.err = ''; render(); },
  afAcq: b => { ui.af.acquire = b.dataset.val; render(); },
  askDispose: b => { ui.af = null; ui.err = ''; ui.afd = { id: b.dataset.id, date: today, proceeds: '', account: '' }; render(); window.scrollTo(0, 0); },
  closeDispose: () => { ui.afd = null; ui.err = ''; render(); },
  delAsset: async b => { await op('deleteAsset', { id: b.dataset.id }, 'Asset removed'); },
  assetView: b => { ui.assetView = b.dataset.k; render(); },
  runDep: async b => { await op('runDepreciation', { through: b.dataset.ym, today }, 'Depreciation posted'); },
  undoDep: async b => { await op('undoDepreciation', { ym: b.dataset.ym }, 'Depreciation undone'); },
  assetXlsx: () => {
    const R = assetRegister(S, today), rows = R.rows.map(r => { const a = r.asset; return [a.tag, a.name, acctLabel(acctById(S, a.acct)), a.date, a.life, inputVal(a.salvage), inputVal(a.cost), inputVal(a.status === 'disposed' ? a.disposed.accum : r.accum), inputVal(a.status === 'disposed' ? 0 : r.nbv), a.status]; });
    saveSheet({ file: 'tcn-fixed-assets-' + today + '.xlsx', name: 'Fixed assets', title: 'Fixed asset register as of ' + fmtDate(today), head: ['Tag', 'Asset', 'Account', 'In use since', 'Life (months)', 'Residual', 'Cost', 'Accumulated depreciation', 'Book value', 'Status'], rows, date: [3], int: [4], money: [5, 6, 7, 8] });
  },
  assetCsv: () => {
    const R = assetRegister(S, today), out = [['Tag', 'Asset', 'Account', 'In use since', 'Life (months)', 'Residual', 'Cost', 'Accumulated depreciation', 'Book value', 'Status']];
    R.rows.forEach(r => { const a = r.asset; out.push([a.tag, a.name, acctLabel(acctById(S, a.acct)), a.date, a.life, inputVal(a.salvage), inputVal(a.cost), inputVal(a.status === 'disposed' ? a.disposed.accum : r.accum), inputVal(a.status === 'disposed' ? 0 : r.nbv), a.status]); });
    saveFile('tcn-fixed-assets-' + today + '.csv', out.map(r => r.map(csvCell).join(',')).join('\n'));
  },
};
const ASSET_CHANGES = { afAcct: el => { const a = acctById(S, el.value); if (a && !ui.af.id && !ui.af.lifeTouched && ASSET_LIFE[a.code]) ui.af.life = String(ASSET_LIFE[a.code]); render(); }, afLife: () => { ui.af.lifeTouched = true; } };
const ASSET_FORMS = {
  asset: async () => { const f = ui.af; if (await op('saveAsset', { id: f.id, name: f.name, acct: f.acct, date: f.date, cost: toCents(f.cost), salvage: toCents(f.salvage || 0), life: Number(f.life), location: f.location, serial: f.serial, project: f.project, cc: f.cc, note: f.note, acquire: f.acquire, paidFrom: f.paidFrom, inputVat: toCents(f.inputVat || 0), booked: f.booked }, f.id ? 'Asset saved' : 'Asset added')) { ui.af = null; render(); } },
  dispose: async () => { const f = ui.afd; if (await op('disposeAsset', { id: f.id, date: f.date, proceeds: toCents(f.proceeds || 0), account: f.account, today }, 'Disposal posted')) { ui.afd = null; render(); } },
};
