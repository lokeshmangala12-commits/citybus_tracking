import { apiFetch, initNavbar } from './common.js';

initNavbar('tickets');

const routeSelect = document.getElementById('routeSelect');
const fromSelect = document.getElementById('fromStopSelect');
const toSelect = document.getElementById('toStopSelect');
const paxSelect = document.getElementById('passengerCountSelect');
document.getElementById('journeyDateInput').value = new Date().toISOString().slice(0, 10);

let allTickets = [];
let currentFilter = 'ALL';

async function loadRoutes() {
  const data = await apiFetch('/api/v1/routes');
  const routes = data.routes || [];
  routeSelect.innerHTML = routes
    .map((r) => `<option value="${r.id}">${r.route_number} — ${r.route_name} (${r.service_type})</option>`)
    .join('');
  if (routes.length > 0) {
    await loadStopsForRoute(routes[0].id);
  }
}

async function loadStopsForRoute(routeId) {
  const data = await apiFetch(`/api/v1/routes/${routeId}`);
  const stops = data.stops || [];
  const opts = stops.map((s) => `<option value="${s.id}">${s.stop_order}. ${s.stop_name}</option>`).join('');
  fromSelect.innerHTML = opts;
  toSelect.innerHTML = opts;
  if (stops.length > 1) {
    toSelect.selectedIndex = stops.length - 1;
  }
  await estimateFare();
}

async function estimateFare() {
  const routeId = routeSelect.value;
  const fromStopId = fromSelect.value;
  const toStopId = toSelect.value;
  const passengerCount = Number(paxSelect.value || 1);
  if (!routeId || !fromStopId || !toStopId || fromStopId === toStopId) {
    document.getElementById('farePreview').textContent = '₹--';
    document.getElementById('payBtnAmount').textContent = '--';
    document.getElementById('distancePreview').textContent = 'Choose different source and destination stops.';
    return;
  }
  const est = await apiFetch(
    `/api/v1/tickets/estimate?routeId=${encodeURIComponent(routeId)}&fromStopId=${encodeURIComponent(fromStopId)}&toStopId=${encodeURIComponent(toStopId)}&passengerCount=${passengerCount}`
  );
  document.getElementById('farePreview').textContent = `₹${est.fareInr}`;
  document.getElementById('payBtnAmount').textContent = String(est.fareInr);
  document.getElementById('distancePreview').textContent = `${est.distanceKm} km • ${passengerCount} pax (₹${est.unitFareInr}/pax) • ${est.paymentNotice}`;
}

function renderActiveTicket(t) {
  document.getElementById('tktStatusBadge').textContent = t.status;
  document.getElementById('tktStatusBadge').className = `badge ${t.status === 'VALID' ? 'badge-success' : 'badge-info'}`;
  document.getElementById('activeTicketBody').innerHTML = `
    <div style="text-align:center;" class="qr-container">${t.qrSvg}</div>
    <div style="margin-top:12px;line-height:1.7;">
      <div><strong>Ticket ID:</strong> ${t.ticket_code}</div>
      <div><strong>Route:</strong> ${t.routeNumber || t.route_number} (${t.routeName || t.route_name})</div>
      <div><strong>Journey:</strong> ${t.from_stop_name} → ${t.to_stop_name}</div>
      <div><strong>Passengers:</strong> ${t.passenger_count || 1}</div>
      <div><strong>Date:</strong> ${String(t.journey_date).slice(0, 10)}</div>
      <div><strong>Fare:</strong> ₹${t.fare_inr} <span class="badge badge-demo">${t.payment_mode}</span></div>
      <div><strong>Valid Until:</strong> ${new Date(t.valid_until).toLocaleString()}</div>
      <div class="muted" style="font-size:0.78rem;margin-top:4px;">Demo digital ticket — not valid for actual BMTC travel.</div>
    </div>
  `;
  document.getElementById('activeTicketActions').style.display = 'flex';
}

function renderHistoryTable() {
  const now = new Date();
  const filtered = allTickets.filter((t) => {
    const isActive = t.status === 'VALID' && new Date(t.valid_until) > now;
    if (currentFilter === 'ACTIVE') return isActive;
    if (currentFilter === 'EXPIRED') return !isActive;
    return true;
  });

  const el = document.getElementById('ticketHistoryTable');
  if (!filtered.length) {
    el.innerHTML = '<p class="muted">No tickets match this filter.</p>';
    return;
  }
  el.innerHTML = `
    <table>
      <thead>
        <tr><th>Ticket ID</th><th>Route</th><th>Journey</th><th>Pax</th><th>Fare</th><th>Status</th><th>Action</th></tr>
      </thead>
      <tbody>
        ${filtered
          .map(
            (t) => `
          <tr>
            <td><strong>${t.ticket_code}</strong></td>
            <td>${t.route_number}</td>
            <td>${t.from_stop_name} → ${t.to_stop_name}</td>
            <td>${t.passenger_count || 1}</td>
            <td>₹${t.fare_inr}</td>
            <td><span class="badge ${t.status === 'VALID' ? 'badge-success' : 'badge-info'}">${t.status}</span></td>
            <td><button class="btn btn-secondary view-tkt-btn" data-id="${t.id}" type="button">View / QR</button></td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>
  `;
  el.querySelectorAll('.view-tkt-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const res = await apiFetch(`/api/v1/tickets/${btn.dataset.id}`);
      renderActiveTicket(res.ticket);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
}

async function loadHistory() {
  const data = await apiFetch('/api/v1/tickets/history');
  allTickets = data.tickets || [];
  renderHistoryTable();
}

document.querySelectorAll('.tkt-filter-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    currentFilter = btn.dataset.filter;
    document.querySelectorAll('.tkt-filter-btn').forEach((b) => (b.className = 'btn btn-secondary tkt-filter-btn'));
    btn.className = 'btn btn-primary tkt-filter-btn';
    renderHistoryTable();
  });
});

routeSelect.addEventListener('change', () => loadStopsForRoute(routeSelect.value));
fromSelect.addEventListener('change', estimateFare);
toSelect.addEventListener('change', estimateFare);
paxSelect.addEventListener('change', estimateFare);
document.getElementById('printTicketBtn').addEventListener('click', () => window.print());

document.getElementById('ticketForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const paymentMode = document.getElementById('paymentMethodSelect').value;
    const fare = Number(document.getElementById('payBtnAmount').textContent || 0);

    if (paymentMode === 'SANDBOX_WALLET' || paymentMode === 'SANDBOX_UPI') {
      await apiFetch('/api/v1/wallet/pay', {
        method: 'POST',
        body: JSON.stringify({
          amountInr: fare,
          txnType: 'TICKET_PAYMENT',
          paymentMethod: paymentMode === 'SANDBOX_WALLET' ? 'WALLET' : 'SANDBOX_UPI',
          description: `Bus Ticket (${paxSelect.value} pax)`,
        }),
      });
    }

    const res = await apiFetch('/api/v1/tickets/book', {
      method: 'POST',
      body: JSON.stringify({
        routeId: routeSelect.value,
        fromStopId: fromSelect.value,
        toStopId: toSelect.value,
        passengerCount: Number(paxSelect.value || 1),
        journeyDate: document.getElementById('journeyDateInput').value,
        paymentMode,
      }),
    });
    renderActiveTicket(res.ticket);
    await loadHistory();
  } catch (err) {
    alert(`Ticket booking failed: ${err.message}`);
  }
});

loadRoutes().then(loadHistory).catch((err) => {
  console.error(err);
});
