import { apiFetch, initNavbar } from './common.js';

initNavbar('metro');

let metroLines = [];

async function loadMetroOverview() {
  const data = await apiFetch('/api/v1/metro/overview');
  metroLines = data.lines || [];

  document.getElementById('metroLinesList').innerHTML = metroLines
    .map(
      (line) => `
      <div class="card" style="padding:12px;margin-bottom:10px;border-left:4px solid ${line.color};">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong>${line.name}</strong>
          <span class="badge badge-info">Every ${line.frequencyMin} min</span>
        </div>
        <div style="margin-top:8px;font-size:0.85rem;">
          ${line.stations
            .map(
              (s) => `
              <div style="padding:4px 0;border-bottom:1px dashed var(--border);">
                <strong>${s.name}</strong> (${s.code})
                <span class="badge badge-demo" style="margin-left:4px;">Interchange: ${s.interchange.join(', ')}</span>
              </div>`
            )
            .join('')}
        </div>
      </div>`
    )
    .join('');

  const lineSel = document.getElementById('metroLineSelect');
  lineSel.innerHTML = metroLines.map((l) => `<option value="${l.id}">${l.name}</option>`).join('');
  populateStations();
}

function populateStations() {
  const line = metroLines.find((l) => l.id === document.getElementById('metroLineSelect').value) || metroLines[0];
  if (!line) return;
  const opts = line.stations.map((s) => `<option value="${s.name}">${s.name}</option>`).join('');
  document.getElementById('metroFromSelect').innerHTML = opts;
  document.getElementById('metroToSelect').innerHTML = opts;
  if (line.stations.length > 1) {
    document.getElementById('metroToSelect').selectedIndex = line.stations.length - 1;
  }
}

document.getElementById('metroLineSelect').addEventListener('change', populateStations);

document.getElementById('metroTicketForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const res = await apiFetch('/api/v1/metro/tickets/book', {
      method: 'POST',
      body: JSON.stringify({
        lineId: document.getElementById('metroLineSelect').value,
        fromStation: document.getElementById('metroFromSelect').value,
        toStation: document.getElementById('metroToSelect').value,
        passengerCount: Number(document.getElementById('metroPassCount').value || 1),
      }),
    });
    const t = res.ticket;
    document.getElementById('metroTicketOutput').innerHTML = `
      <div class="card" style="background:var(--surface-alt);text-align:center;">
        <span class="badge badge-demo">${t.notice}</span>
        <div class="qr-container" style="margin:10px auto;">${t.qrSvg}</div>
        <div><strong>${t.ticketCode}</strong> &bull; ₹${t.fareInr} (${t.passengerCount} pax)</div>
        <div class="muted">${t.fromStation} → ${t.toStation}</div>
      </div>`;
  } catch (err) {
    alert(err.message);
  }
});

document.getElementById('busMetroForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const from = document.getElementById('bmFrom').value.trim();
  const to = document.getElementById('bmTo').value.trim();
  const data = await apiFetch(`/api/v1/metro/plan?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
  const opts = data.options || [];
  document.getElementById('bmResults').innerHTML = opts.length
    ? opts
        .map(
          (o) => `
          <div class="card" style="padding:12px;margin-bottom:8px;background:var(--surface-alt);">
            <div style="display:flex;justify-content:space-between;">
              <strong>${o.label}</strong>
              <strong>~${o.estimatedDurationMin} min (${o.totalDistanceKm} km)</strong>
            </div>
            <div style="margin-top:6px;font-size:0.85rem;">
              ${o.legs.map((l) => `<div>${l.mode === 'METRO' ? '🚇' : '🚌'} ${l.routeNumber}: ${l.fromStop} → ${l.toStop}</div>`).join('')}
            </div>
          </div>`
        )
        .join('')
    : '<p class="muted">No combined Bus + Metro routes found for that pair. Try Hebbal → Whitefield TTMC.</p>';
});

loadMetroOverview();
