/* ===== License: the Simply… AS perpetual license card for TCN (admins, and viewers with accounting access) ===== */
/* Edit these few lines if the license details change. Nothing else in the app depends on them. */
const LICENSE = {
  product: 'Simply… AS',
  tagline: 'Adapts on what you do',
  licensee: 'TCN Interior Solution, Inc.',
  type: 'Perpetual license',
  number: 'SAS-TCN-0001',
  issued: 'December 2026',
  version: '3.3',
  covers: 'Accounting, HR and payroll, Teams, Messages',
};
const canLicense = () => !!ME && (ME.role === 'admin' || (ME.role === 'management' && !!ME.acct));
const gateOn = () => areasOf().length > 1 || canLicense();
const NAV_LICENSE = [['', [['license', 'License', 'shield']]]];
const LIC = { ang: 0, drag: null };

function licCardHTML() {
  const L = LICENSE;
  return `<div class="lic-wrap"><div class="lic-stage" id="lic-stage" role="img" aria-label="${esc(L.product)} ${esc(L.type)} for ${esc(L.licensee)}, number ${esc(L.number)}">
    <div class="lic-card" id="lic-card" style="--ang:${LIC.ang}deg">
      <div class="lic-face lic-front">
        <div class="lic-band"><div class="lic-brand"><b>Simply…</b><i>AS</i></div><img class="lic-mark" src="/icon-192.png" alt="" draggable="false"></div>
        <div class="lic-body">
          <div class="lic-type">${esc(L.type).toUpperCase()}</div>
          <div class="lic-name">${esc(L.licensee)}</div>
          <div class="lic-grid"><span>License no.<b>${esc(L.number)}</b></span><span>Issued<b>${esc(L.issued)}</b></span><span>Version<b>${esc(L.version)}</b></span></div>
        </div>
        <div class="lic-sheen"></div>
      </div>
      <div class="lic-face lic-back">
        <div class="lic-back-in"><img class="lic-bigmark" src="/icon-512.png" alt="" draggable="false">
          <div class="lic-btxt"><i>${esc(L.tagline)}</i><b>${esc(L.product)} for ${esc(L.licensee)}</b><span>Does not expire. Covers ${esc(L.covers)}.</span></div></div>
        <div class="lic-sheen"></div>
      </div>
    </div></div></div>`;
}
function viewLicense() {
  const L = LICENSE;
  return `<div class="pagehead"><div><h1>License</h1><p class="help">Your ${esc(L.product)} perpetual license for ${esc(L.licensee)}. Drag the card to turn it over.</p></div><div class="row"><button class="btn ghost" data-act="licFlip">Flip card</button><button class="btn ghost" data-act="licLeave">Back</button></div></div>
  ${licCardHTML()}
  <p class="muted small lic-hint" aria-hidden="true">Drag or tap the card to turn it. Move the pointer over it to catch the light.</p>
  <section class="card lic-info"><h2>License details</h2><dl class="lic-dl">
    <div><dt>Product</dt><dd>${esc(L.product)}</dd></div>
    <div><dt>Licensed to</dt><dd>${esc(L.licensee)}</dd></div>
    <div><dt>License type</dt><dd>${esc(L.type)}</dd></div>
    <div><dt>License number</dt><dd>${esc(L.number)}</dd></div>
    <div><dt>Issued</dt><dd>${esc(L.issued)}</dd></div>
    <div><dt>Version at issue</dt><dd>${esc(L.version)}</dd></div>
    <div><dt>Covers</dt><dd>${esc(L.covers)}</dd></div></dl></section>`;
}
function licSet(vars) { const c = document.getElementById('lic-card'); if (c) for (const k in vars) c.style.setProperty(k, vars[k]); return c; }
function licSnap() { LIC.ang = Math.round(LIC.ang / 180) * 180; licSet({ '--ang': LIC.ang + 'deg' }); }
function licTilt(e, st) {
  const r = st.getBoundingClientRect(), px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
  licSet({ '--rx': (-(py - .5) * 16).toFixed(2) + 'deg', '--ty': ((px - .5) * 16).toFixed(2) + 'deg', '--sx': (px * 100).toFixed(1) + '%', '--sy': (py * 100).toFixed(1) + '%', '--sa': '1' });
}
function licRest() { licSet({ '--rx': '0deg', '--ty': '0deg', '--sa': '0' }); }
const LIC_ACTIONS = {
  openLicense: () => { if (!canLicense()) return; ui.area = 'license'; ui.tab = 'license'; ui.menu = false; resetUi(); LIC.ang = 0; render(); window.scrollTo(0, 0); },
  licLeave: () => { ui.area = gateOn() ? null : (areasOf()[0] || 'acct'); ui.tab = ''; resetUi(); render(); window.scrollTo(0, 0); },
  licFlip: () => { LIC.ang += 180; licSet({ '--ang': LIC.ang + 'deg' }); },
};
(function () {
  const stageOf = e => (e.target && e.target.closest ? e.target.closest('#lic-stage') : null);
  document.addEventListener('pointerdown', e => {
    const st = stageOf(e); if (!st) return;
    LIC.drag = { x: e.clientX, a: LIC.ang, moved: false, id: e.pointerId };
    try { st.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
    const c = document.getElementById('lic-card'); if (c) c.classList.add('drag');
  });
  document.addEventListener('pointermove', e => {
    const st = document.getElementById('lic-stage'); if (!st) return;
    if (LIC.drag && e.pointerId === LIC.drag.id) {
      const dx = e.clientX - LIC.drag.x; if (Math.abs(dx) > 5) LIC.drag.moved = true;
      if (LIC.drag.moved) { LIC.ang = LIC.drag.a + dx * .6; licSet({ '--ang': LIC.ang + 'deg' }); }
      licTilt(e, st); return;
    }
    if (e.pointerType === 'mouse') { if (stageOf(e)) licTilt(e, st); else licRest(); }
  });
  const end = e => {
    if (!LIC.drag || e.pointerId !== LIC.drag.id) return;
    const d = LIC.drag; LIC.drag = null;
    const c = document.getElementById('lic-card'); if (c) c.classList.remove('drag');
    if (!d.moved && e.type === 'pointerup') LIC.ang = d.a + 180;
    licSnap(); if (e.pointerType !== 'mouse') licRest();
  };
  document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
  document.addEventListener('keydown', e => {
    if (!document.getElementById('lic-stage')) return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { LIC.ang += e.key === 'ArrowLeft' ? -180 : 180; licSet({ '--ang': LIC.ang + 'deg' }); }
  });
})();
