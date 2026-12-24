const baseInput = document.getElementById('apiBaseUrl');
const keyInput = document.getElementById('adminApiKey');

function getBase() {
  const v = baseInput.value.trim().replace(/\/$/, '');
  return v || (window.location.origin.includes('http') ? window.location.origin : 'http://localhost:8080');
}

function headers() {
  const h = {
    'Content-Type': 'application/json',
    'x-demo-user': 'demo-admin-1',
    'x-demo-role': 'admin',
  };
  if (keyInput.value.trim()) {
    h['x-admin-api-key'] = keyInput.value.trim();
  }
  return h;
}

async function api(path, options = {}) {
  const res = await fetch(`${getBase()}${path}`, {
    ...options,
    headers: { ...headers(), ...(options.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

async function loadDashboard() {
  try {
    const [liveData, statusData, statsData, usersData, driversData, passesData, ticketsData, scansData, reportsData] =
      await Promise.all([
        api('/api/v1/live/buses'),
        api('/api/v1/admin/status'),
        api('/api/v1/admin/stats'),
        api('/api/v1/admin/users'),
        api('/api/v1/admin/drivers'),
        api('/api/v1/admin/passes'),
        api('/api/v1/admin/tickets'),
        api('/api/v1/admin/qr-scans'),
        api('/api/v1/admin/reports'),
      ]);

    document.getElementById('transitMode').textContent = liveData.isSimulated
      ? `${liveData.mode} (Simulated)`
      : liveData.mode || 'LIVE';

    document.getElementById('dbStatus').textContent = statusData.database?.ok
      ? `Connected (PostGIS ${statusData.database.postgis})`
      : 'Disconnected';

    const s = statsData.stats;
    document.getElementById('statFleet').textContent = `${s.activeBuses} / ${s.activeRoutes}`;
    document.getElementById('statUsers').textContent = `${s.passengers} / ${s.drivers}`;
    document.getElementById('statPasses').textContent = `${s.activePasses} / ${s.totalTickets}`;
    document.getElementById('statScans').textContent = `${s.totalQrScans} / ${s.openServiceReports}`;

    const buses = liveData.buses || [];
    document.getElementById('fleetTableBody').innerHTML = buses.length
      ? buses
          .map(
            (b) => `
          <tr>
            <td><strong>${b.routeNumber || '-'}</strong></td>
            <td>${b.fleetNumber}<br><small>${b.registrationNumber || ''}</small></td>
            <td>${Number(b.speedKmh || 0).toFixed(1)} km/h</td>
            <td>${b.capacityInfo ? `${b.capacityInfo.label} (${b.capacityInfo.occupancyCount}/${b.capacityInfo.capacity})` : '--'}</td>
            <td><strong>${b.serviceStatus || b.status}</strong></td>
            <td>${b.dataSource || (b.isDemo ? 'DEMO_SIMULATION' : 'GPS_DEVICE')}</td>
          </tr>`
          )
          .join('')
      : '<tr><td colspan="6" class="muted">No active buses found.</td></tr>';

    document.getElementById('adminUsersTable').innerHTML = `
      <table>
        <thead><tr><th>Name</th><th>Email</th><th>Passenger ID</th><th>Role</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${(usersData.users || [])
            .map(
              (u) => `
            <tr>
              <td>${u.display_name || '--'}</td>
              <td>${u.email || '--'}</td>
              <td><code>${u.passenger_code || u.id.slice(0, 8)}</code></td>
              <td>${u.role}</td>
              <td>${u.is_active ? 'Active' : 'Suspended'}</td>
              <td><button class="btn-secondary toggle-user-btn" data-id="${u.id}" data-active="${u.is_active}">${
                u.is_active ? 'Suspend' : 'Activate'
              }</button></td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>`;

    document.querySelectorAll('.toggle-user-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/v1/admin/users/${btn.dataset.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ isActive: btn.dataset.active !== 'true' }),
        });
        loadDashboard();
      });
    });

    document.getElementById('adminDriversTable').innerHTML = `
      <table>
        <thead><tr><th>Employee</th><th>Name</th><th>License</th><th>Bus</th><th>Route</th><th>Status</th></tr></thead>
        <tbody>
          ${(driversData.drivers || [])
            .map(
              (d) => `
            <tr>
              <td>${d.employee_code}</td>
              <td>${d.full_name}</td>
              <td>${d.license_number}</td>
              <td>${d.fleet_number || 'Unassigned'}</td>
              <td>${d.route_number || 'Unassigned'}</td>
              <td><strong>${d.service_status}</strong></td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>`;

    document.getElementById('adminPassesTickets').innerHTML = `
      <h4>Recent Bus Passes (${(passesData.passes || []).length})</h4>
      <table>
        <thead><tr><th>Pass ID</th><th>Passenger</th><th>Type</th><th>Valid Until</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${(passesData.passes || [])
            .slice(0, 15)
            .map(
              (p) => `
            <tr>
              <td><strong>${p.pass_code}</strong></td>
              <td>${p.display_name || p.email}</td>
              <td>${p.pass_type}</td>
              <td>${new Date(p.valid_until).toLocaleDateString()}</td>
              <td>${p.status}</td>
              <td><button class="btn-secondary suspend-pass-btn" data-id="${p.id}" data-status="${p.status}">${
                p.status === 'ACTIVE' ? 'Suspend' : 'Activate'
              }</button></td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>
      <h4 style="margin-top:16px;">Recent Digital Tickets (${(ticketsData.tickets || []).length})</h4>
      <table>
        <thead><tr><th>Ticket ID</th><th>Passenger</th><th>Route</th><th>Journey</th><th>Fare</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${(ticketsData.tickets || [])
            .slice(0, 15)
            .map(
              (t) => `
            <tr>
              <td><strong>${t.ticket_code}</strong></td>
              <td>${t.passenger_name}</td>
              <td>${t.route_number}</td>
              <td>${t.from_stop_name} → ${t.to_stop_name}</td>
              <td>₹${t.fare_inr} (${t.payment_mode})</td>
              <td>${t.status}</td>
              <td>${
                t.status === 'VALID'
                  ? `<button class="btn-primary verify-tkt-btn" data-id="${t.id}">Verify</button>`
                  : 'Verified'
              }</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>`;

    document.querySelectorAll('.suspend-pass-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/v1/admin/passes/${btn.dataset.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: btn.dataset.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' }),
        });
        loadDashboard();
      });
    });

    document.querySelectorAll('.verify-tkt-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/v1/admin/tickets/${btn.dataset.id}/verify`, { method: 'PATCH' });
        loadDashboard();
      });
    });

    document.getElementById('adminScansReports').innerHTML = `
      <h4>Recent QR Scan History (${(scansData.scans || []).length})</h4>
      <table>
        <thead><tr><th>Target</th><th>Passenger</th><th>Result</th><th>Reason</th><th>Time</th></tr></thead>
        <tbody>
          ${(scansData.scans || [])
            .slice(0, 15)
            .map(
              (sc) => `
            <tr>
              <td>${sc.target_code || sc.scan_target_type}</td>
              <td>${sc.passenger_name || '--'}</td>
              <td><strong>${sc.result_status}</strong></td>
              <td>${sc.reason || '--'}</td>
              <td>${new Date(sc.scanned_at).toLocaleString()}</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>
      <h4 style="margin-top:16px;">Driver Service Reports (${(reportsData.reports || []).length})</h4>
      <table>
        <thead><tr><th>Driver</th><th>Type</th><th>Severity</th><th>Description</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${(reportsData.reports || [])
            .slice(0, 15)
            .map(
              (r) => `
            <tr>
              <td>${r.driver_name || '--'}</td>
              <td>${r.report_type}</td>
              <td>${r.severity}</td>
              <td>${r.description}</td>
              <td>${r.status}</td>
              <td>${
                r.status !== 'RESOLVED'
                  ? `<button class="btn-primary resolve-rpt-btn" data-id="${r.id}">Resolve</button>`
                  : 'Resolved'
              }</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>`;

    document.querySelectorAll('.resolve-rpt-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/v1/admin/reports/${btn.dataset.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'RESOLVED' }),
        });
        loadDashboard();
      });
    });
  } catch (err) {
    alert(`Admin load error: ${err.message}`);
  }
}

document.getElementById('connectBtn').addEventListener('click', loadDashboard);
document.getElementById('refreshBtn').addEventListener('click', loadDashboard);

document.getElementById('switchModeBtn').addEventListener('click', async () => {
  const mode = document.getElementById('providerModeSelect').value;
  const data = await api('/api/v1/admin/provider-mode', {
    method: 'POST',
    body: JSON.stringify({ mode }),
  });
  alert(`Switched to ${data.mode} (Simulated: ${data.isSimulated})`);
  loadDashboard();
});

function bindForm(id, endpoint, transform) {
  document.getElementById(id).addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const body = Object.fromEntries(new FormData(e.target).entries());
      const payload = transform ? transform(body) : body;
      await api(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      e.target.reset();
      alert('Saved successfully!');
      loadDashboard();
    } catch (err) {
      alert(`Error: ${err.message}`);
    }
  });
}

bindForm('addBusForm', '/api/v1/admin/buses', (b) => ({
  ...b,
  routeId: b.routeId || undefined,
  capacity: Number(b.capacity || 45),
}));

bindForm('addRouteForm', '/api/v1/admin/routes');

bindForm('addStopForm', '/api/v1/admin/stops', (s) => ({
  ...s,
  stopOrder: Number(s.stopOrder),
  latitude: Number(s.latitude),
  longitude: Number(s.longitude),
}));

bindForm('addDriverForm', '/api/v1/admin/drivers', (d) => ({
  ...d,
  assignedBusId: d.assignedBusId || undefined,
}));

bindForm('issuePassForm', '/api/v1/admin/passes', (p) => ({
  ...p,
  daysValid: Number(p.daysValid || 30),
}));

bindForm('addDeviceForm', '/api/v1/admin/gps-devices', (d) => ({
  ...d,
  busId: d.busId || undefined,
}));

loadDashboard();
