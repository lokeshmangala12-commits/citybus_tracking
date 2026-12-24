import { apiFetch, initNavbar } from './common.js';

initNavbar('passes');

async function loadCatalog() {
  const data = await apiFetch('/api/v1/passes/catalog');
  const passes = data.passes || [];
  document.getElementById('passCatalogGrid').innerHTML = passes
    .map(
      (p) => `
      <div class="card" style="padding:14px;background:var(--surface-alt);">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong>${p.name}</strong>
          <strong style="color:var(--cyan-dark);">₹${p.priceInr}</strong>
        </div>
        <div class="muted" style="font-size:0.82rem;margin:6px 0;">Validity: ${p.days} Day(s)</div>
        <p class="muted" style="font-size:0.82rem;margin-bottom:10px;">${p.description}</p>
        <button class="btn btn-primary issue-pass-btn" data-type="${p.type}" type="button" style="width:100%;padding:7px 10px;font-size:0.82rem;">
          Generate Demo Pass
        </button>
      </div>`
    )
    .join('');

  document.querySelectorAll('.issue-pass-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await apiFetch('/api/v1/passes/renew', {
        method: 'POST',
        body: JSON.stringify({ passType: btn.dataset.type }),
      });
      await Promise.all([loadActivePass(), loadPassHistory()]);
    });
  });
}

async function loadActivePass() {
  const data = await apiFetch('/api/v1/passes/me');
  const p = data.pass;
  document.getElementById('activePassBadge').textContent = p.status;
  document.getElementById('activePassBadge').className = `badge ${p.status === 'ACTIVE' ? 'badge-success' : 'badge-danger'}`;
  document.getElementById('activePassDetails').innerHTML = `
    <div><strong>Pass ID:</strong> ${p.passCode}</div>
    <div><strong>Category:</strong> ${p.passType}</div>
    <div><strong>Holder:</strong> ${p.passengerName} (${p.passengerId})</div>
    <div><strong>Valid From:</strong> ${new Date(p.validFrom).toLocaleDateString()}</div>
    <div><strong>Valid Until:</strong> ${new Date(p.validUntil).toLocaleDateString()} (${p.daysRemaining} days left)</div>
  `;
  document.getElementById('activePassQr').innerHTML = p.qrSvg;
  document.getElementById('activePassToken').textContent = `Token: ${p.qrToken}`;
}

async function loadPassHistory() {
  const data = await apiFetch('/api/v1/passes/history');
  const renderList = (items, emptyMsg) =>
    items.length
      ? items
          .map(
            (p) => `
          <div class="card" style="padding:10px;margin-bottom:8px;">
            <strong>${p.passCode}</strong> (${p.passType})
            <div class="muted" style="font-size:0.82rem;">Valid until ${new Date(p.validUntil).toLocaleDateString()}</div>
          </div>`
          )
          .join('')
      : `<p class="muted">${emptyMsg}</p>`;

  document.getElementById('activePassesList').innerHTML = renderList(data.active || [], 'No active passes.');
  document.getElementById('expiredPassesList').innerHTML = renderList(data.expired || [], 'No expired passes.');
}

document.getElementById('printPassBtn').addEventListener('click', () => window.print());

Promise.all([loadCatalog(), loadActivePass(), loadPassHistory()]).catch(console.error);
