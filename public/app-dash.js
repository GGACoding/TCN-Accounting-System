/* ===== Overview extras: what needs attention, six month trend, customers to chase, BIR dates ===== */
ui.rem = null;
const ALERT_LABEL = { bad: 'Act now', warn: 'Soon' };
function dashAlerts(D) {
  const pd = pendingDepreciation(S, today).length; if (pd) D = Object.assign({}, D, { alerts: D.alerts.concat([{ level: 'warn', text: 'Depreciation for ' + pd + (pd === 1 ? ' month is' : ' months are') + ' not posted yet', go: 'assets' }]) });
  { const ad = (S.accruals ? accrualsDueForReversal(S, today) : []).length, ar = S.accruals ? accrualReminders(S, today) : []; if (ad) D = Object.assign({}, D, { alerts: D.alerts.concat([{ level: 'warn', text: ad + (ad === 1 ? ' accrual is' : ' accruals are') + ' ready to reverse', go: 'accruals' }]) }); if (ar.length) D = Object.assign({}, D, { alerts: D.alerts.concat([{ level: ar.some(x => x.overdue) ? 'bad' : 'warn', text: ar.length + (ar.length === 1 ? ' accrued expense payment is' : ' accrued expense payments are') + ' due soon or overdue', go: 'accruals' }]) }); }
  const rd = (S.recurring ? recurringDue(S, today) : []).length; if (rd) D = Object.assign({}, D, { alerts: D.alerts.concat([{ level: 'warn', text: rd + (rd === 1 ? ' repeating item is' : ' repeating items are') + ' ready to create', go: 'recurring' }]) });
  if (!D.alerts.length) return `<div class="note" style="background:var(--goodbg);border-color:var(--good)"><b>All clear.</b> No overdue invoices, bills due, low stock or filing dates in the next 10 days.</div>`;
  return `<section class="panel stack" aria-label="Needs attention"><h2>Needs attention</h2>${D.alerts.map(a => `<a class="row alertrow" href="#${a.go}" style="justify-content:space-between;flex-wrap:nowrap;border-bottom:1px solid var(--rule);padding-bottom:8px;text-decoration:none;color:inherit"><span style="min-width:0"><span class="chip ${a.level}">${ALERT_LABEL[a.level]}</span> ${esc(a.text)}</span>${a.amount ? `<span class="num">${num(a.amount)}</span>` : ''}</a>`).join('')}</section>`;
}
function trendChart(D) {
  const W = 600, H = 190, pad = { l: 8, r: 8, t: 14, b: 26 }, max = Math.max(1, ...D.trend.flatMap(m => [m.revenue, m.expenses])), bw = (W - pad.l - pad.r) / D.trend.length;
  const y = v => pad.t + (H - pad.t - pad.b) * (1 - Math.max(0, v) / max);
  const bars = D.trend.map((m, i) => { const x = pad.l + i * bw, w = bw * 0.34; return `<rect x="${x + bw * 0.12}" y="${y(m.revenue)}" width="${w}" height="${H - pad.b - y(m.revenue)}" fill="var(--ink)" rx="1"><title>${m.label} revenue ${num(m.revenue)}</title></rect><rect x="${x + bw * 0.12 + w + 3}" y="${y(m.expenses)}" width="${w}" height="${H - pad.b - y(m.expenses)}" fill="var(--accent)" rx="1"><title>${m.label} costs and expenses ${num(m.expenses)}</title></rect><text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle" font-size="12" fill="var(--muted)">${m.label}</text>`; }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Revenue and costs for the last six months" style="width:100%;height:auto;max-height:230px"><line x1="${pad.l}" x2="${W - pad.r}" y1="${H - pad.b}" y2="${H - pad.b}" stroke="var(--line)"/>${bars}</svg>
    <div class="row small muted"><span><span style="display:inline-block;width:10px;height:10px;background:var(--ink);vertical-align:-1px"></span> Revenue</span><span><span style="display:inline-block;width:10px;height:10px;background:var(--accent);vertical-align:-1px"></span> Costs and expenses</span></div>`;
}
function reminderText(r) {
  const s = S.settings, total = r.docs.reduce((n, d) => n + d.balance, 0);
  return `Good day, ${r.party}.\n\nThis is a friendly reminder from ${s.name} that the following invoice${r.docs.length === 1 ? ' is' : 's are'} past due:\n\n` +
    r.docs.map(d => `${d.number}, dated ${fmtDate(d.date)}, due ${fmtDate(d.due)} (${d.late} day${d.late === 1 ? '' : 's'} late): ${money(d.balance)}`).join('\n') +
    `\n\nTotal due: ${money(total)}\n\nPlease send us your payment details or let us know if there is anything we should check. If you have already paid, please disregard this note and send us the proof of payment.\n\nThank you,\n${s.name}`;
}
function dashPanels(D) {
  const rem = ui.rem && D.overdue.find(r => r.party === ui.rem);
  return `<div class="grid2" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr))">
    <section class="panel stack"><h2>Last six months</h2>${trendChart(D)}</section>
    <section class="panel stack"><h2>Customers to chase</h2>
      ${D.overdue.length ? D.overdue.slice(0, 6).map(r => `<div class="row" style="justify-content:space-between;flex-wrap:nowrap;border-bottom:1px solid var(--rule);padding-bottom:8px"><div style="min-width:0"><b style="overflow-wrap:anywhere">${esc(r.party)}</b><div class="muted small">${r.docs.length} invoice${r.docs.length === 1 ? '' : 's'}, oldest ${r.oldest} days late</div></div><div style="text-align:right"><div class="num">${num(r.total)}</div>${can('staff') ? `<button class="btn ghost sm" data-act="showRem" data-p="${esc(r.party)}">Reminder</button>` : ''}</div></div>`).join('') : '<div class="empty">No overdue invoices.</div>'}
      ${rem ? `<div class="panel stack"><b>Message for ${esc(rem.party)}</b><textarea id="rem-text" rows="9" readonly>${esc(reminderText(rem))}</textarea><div class="row"><button class="btn sm" data-act="copyRem">Copy message</button><button class="btn ghost sm" data-act="hideRem">Close</button></div><span class="muted small">Paste it into email, Viber or Messenger. Nothing is sent from here.</span></div>` : ''}</section>
    <section class="panel stack"><h2>Coming up: BIR dates</h2>
      ${D.filings.length ? D.filings.slice(0, 6).map(f => `<div class="row" style="justify-content:space-between;flex-wrap:nowrap;border-bottom:1px solid var(--rule);padding-bottom:8px"><div style="min-width:0"><b>${esc(f.form)}</b><div class="muted small">${esc(f.what)}</div></div><div style="text-align:right;white-space:nowrap">${fmtDate(f.date)}<div class="muted small">${f.days === 0 ? 'today' : f.days + ' day' + (f.days === 1 ? '' : 's')}</div></div></div>`).join('') : '<div class="empty">Nothing due in the next 30 days.</div>'}
      <span class="muted small">Usual due dates. When one falls on a weekend or holiday it may move to the next working day, and eFPS and other schedules can differ, so confirm with your accountant.</span></section>
    ${D.projects.length ? `<section class="panel stack"><h2>Projects</h2>${D.projects.slice(0, 6).map(r => `<div class="row" style="justify-content:space-between;flex-wrap:nowrap;border-bottom:1px solid var(--rule);padding-bottom:8px"><div style="min-width:0"><b style="overflow-wrap:anywhere">${esc(r.project)}</b><div class="muted small">${r.costUsed === null ? 'No cost budget set' : r.costUsed + '% of cost budget used'}</div></div><div class="num">${num(r.margin)}</div></div>`).join('')}<a class="link" href="#projects">All projects</a></section>` : ''}
  </div>`;
}
const DASH_ACTIONS = {
  showRem: b => { ui.rem = b.dataset.p; render(); },
  hideRem: () => { ui.rem = null; render(); },
  copyRem: () => { const ta = document.getElementById('rem-text'); const done = () => toast('Message copied'); ta.select(); try { navigator.clipboard.writeText(ta.value).then(done, () => { document.execCommand('copy') ? done() : toast('Select the text and copy it'); }); } catch (e) { try { document.execCommand('copy'); done(); } catch (x) { toast('Select the text and copy it'); } } },
};
