/* ===== Import data from CSV: contacts, items, chart of accounts, journal entries ===== */
ui.impKind = 'contacts'; ui.imp = null; ui.impDone = null;
const IMP_TAB = { contacts: 'contacts', items: 'inventory', accounts: 'accounts', journal: 'journal', employees: 'payroll' };
function impBlank() { ui.imp = null; ui.impDone = null; }
function impTemplateCsv(kind, withExamples) {
  const K = IMPORT_KINDS[kind], rows = [K.cols].concat(withExamples ? K.sample : []);
  return '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
function viewImport() {
  const K = IMPORT_KINDS[ui.impKind], im = ui.imp, done = ui.impDone;
  const pick = `<div class="panel stack"><h2>1. What are you importing?</h2>
    <label class="f" for="imp-kind">Type of data<select id="imp-kind" data-bind="impKind" data-change="impKind">${Object.keys(IMPORT_KINDS).map(k => `<option value="${k}" ${k === ui.impKind ? 'selected' : ''}>${esc(IMPORT_KINDS[k].label)}</option>`).join('')}</select></label>
    <p class="muted" style="margin:0">${esc(K.hint)}</p>
    <div class="tblbox"><table class="grid"><thead><tr>${K.cols.map(c => `<th style="text-align:left">${esc(c)}${K.need.includes(c) ? ' *' : ''}</th>`).join('')}</tr></thead><tbody>${K.sample.map(r => `<tr>${r.map(c => `<td style="text-align:left">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="muted small" style="margin:0">* required. The first row of your file must be the column headings, in any order. Other columns are ignored.</p>
    <div class="row"><button class="btn ghost sm" data-act="impTemplate" data-ex="0">Download blank template</button><button class="btn ghost sm" data-act="impTemplate" data-ex="1">Download with example rows</button></div>
    <p class="muted small" style="margin:0">Working in Excel? Choose Save As, then CSV UTF-8 (comma delimited).</p></div>`;
  const file = `<div class="panel stack"><h2>2. Choose your file</h2>
    <div class="row"><label class="btn" for="imp-file" style="cursor:pointer">Choose CSV file</label><input id="imp-file" type="file" accept=".csv,text/csv,text/plain" hidden>${im ? `<span class="muted">${esc(im.name)}</span>` : ''}</div>
    <p class="muted small" style="margin:0">Nothing is saved yet. You will see exactly what will happen first.</p>
    ${ui.err && !im ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}</div>`;
  let prev = '';
  if (im) {
    const r = im.res, bad = r.errors.length, ok = !bad && r.added > 0;
    const head = im.table[0], body = im.table.slice(1, 9);
    prev = `<div class="panel stack"><h2>3. Check and import</h2>
      <section class="kpis" aria-label="Import preview"><div class="kpi t-good"><div class="kbody"><div class="label">Will be added</div><div class="v">${r.added}</div></div></div><div class="kpi t-info"><div class="kbody"><div class="label">Skipped (already exist)</div><div class="v">${r.skipped.length}</div></div></div><div class="kpi ${bad ? 't-warn' : 't-info'}"><div class="kbody"><div class="label">Rows to fix</div><div class="v">${bad}</div></div></div></section>
      ${bad ? `<div class="err" role="alert"><strong>Nothing can be imported until these are fixed.</strong> Correct them in your file and choose it again.<ul style="margin:.5rem 0 0 1.1rem;padding:0">${r.errors.slice(0, 50).map(e => `<li>Row ${e.row}: ${esc(e.msg)}</li>`).join('')}${bad > 50 ? `<li>…and ${bad - 50} more.</li>` : ''}</ul></div>` : ''}
      ${r.skipped.length ? `<details><summary class="muted">Skipped rows (${r.skipped.length})</summary><ul class="muted small" style="margin:.5rem 0 0 1.1rem;padding:0">${r.skipped.slice(0, 30).map(e => `<li>Row ${e.row}: ${esc(e.msg)}</li>`).join('')}${r.skipped.length > 30 ? `<li>…and ${r.skipped.length - 30} more.</li>` : ''}</ul></details>` : ''}
      <details><summary class="muted">First rows of your file</summary><div class="tblbox"><table class="grid"><thead><tr>${head.map(c => `<th style="text-align:left">${esc(c)}</th>`).join('')}</tr></thead><tbody>${body.map(row => `<tr>${head.map((_, i) => `<td style="text-align:left">${esc(row[i] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>
      ${ui.err ? `<div class="err" role="alert">${esc(ui.err)}</div>` : ''}
      <div class="row"><button class="btn" data-act="impRun" ${ok ? '' : 'disabled'}>Import ${r.added} ${r.added === 1 ? 'record' : 'records'}</button><button class="btn ghost" data-act="impClear">Cancel</button></div>
      ${K === IMPORT_KINDS.journal ? '<p class="muted small" style="margin:0">Imported entries are ordinary journal entries. If one is wrong, reverse it from the Journal.</p>' : ''}</div>`;
  }
  const finished = done ? `<div class="panel stack" role="status"><h2>Import finished</h2><p style="margin:0">${esc(done.msg)}</p><div class="row"><a class="btn" href="#${IMP_TAB[done.kind]}">View them</a><button class="btn ghost" data-act="impClear">Import something else</button></div></div>` : '';
  return `<div class="pagehead"><div><h1>Import data</h1><p>Bring in customers, items, accounts or journal entries (such as opening balances) from a spreadsheet.</p></div></div>
    ${finished}${pick}${file}${prev}
    <p class="muted small">Only administrators can import. Imports are all or nothing: if any row has a problem, nothing is saved.</p>`;
}
function importFile(el) {
  const file = el.files && el.files[0]; if (!file) return;
  if (file.size > 4e6) { ui.err = 'That file is too large (over 4 MB). Split it into smaller files.'; el.value = ''; render(); return; }
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const text = String(rd.result).replace(/^﻿/, ''), table = parseCsv(text);
      if (table.length && table[0].length === 1 && /[;\t]/.test(text.split(/\r?\n/)[0])) throw new Error('This file uses semicolons or tabs between columns. Save it as CSV (comma delimited) and try again.');
      const res = ui.impKind === 'employees' ? (typeof PAYR === 'undefined' || !PAYR ? (() => { throw new Error('Open the HR area once so payroll data can load, then try again.'); })() : importEmployees(structuredClone(PAYR), table)) : importRows(structuredClone(S), ui.impKind, table);
      ui.imp = { kind: ui.impKind, name: file.name, table, res }; ui.impDone = null; ui.err = '';
    } catch (x) { ui.imp = null; ui.err = x.message; }
    el.value = ''; render();
  };
  rd.readAsText(file);
}
const IMP_ACTIONS = {
  impTemplate: b => { saveFile('tcn-import-' + ui.impKind + '.csv', impTemplateCsv(ui.impKind, b.dataset.ex === '1'), 'text/csv'); },
  impClear: () => { impBlank(); ui.err = ''; render(); },
  impRun: async () => {
    const im = ui.imp; if (!im || im.res.errors.length) return; const added = im.res.added, kind = im.kind;
    if (await op(kind === 'employees' ? 'payroll.importEmployees' : 'importData', { kind, table: im.table }, 'Import finished')) { ui.imp = null; ui.impDone = { kind, msg: added + ' ' + IMPORT_KINDS[kind].label.toLowerCase().replace(/ \(.*\)/, '') + ' added' + (im.res.skipped.length ? ', ' + im.res.skipped.length + ' skipped because they already existed' : '') + '.' }; render(); }
  },
};
const IMP_CHANGES = { impKind: el => { ui.impKind = el.value; impBlank(); ui.err = ''; render(); } };
