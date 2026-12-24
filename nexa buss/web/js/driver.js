import { apiFetch, capacityBadgeHtml, getDemoSession, initNavbar } from './common.js';

initNavbar('driver');

const session = getDemoSession();
if (session.role !== 'driver' && session.role !== 'admin') {
  document.getElementById('driverRoleNotice').style.display = 'block';
}

async function loadDriverDashboard() {
  try {
    const data = await apiFetch('/api/v1/driver/dashboard');
    const d = data.driver;
    if (!d) {
      document.getElementById('driverHeaderSub').textContent = 'No driver assignment found.';
      return;
    }

    document.getElementById('driverHeaderSub').textContent = `Driver: ${d.full_name} (${d.employee_code}) • License: ${d.license_number}`;
    document.getElementById('drvBus').textContent = d.fleet_number || 'Unassigned';
    document.getElementById('drvBusReg').textContent = `${d.registration_number || ''} • ${d.vehicle_type || ''}`;
    document.getElementById('drvRoute').textContent = d.route_number ? `Route ${d.route_number}` : 'Unassigned';
    document.getElementById('drvRouteName').textContent = d.route_name || '';
    document.getElementById('drvCapacity').innerHTML = capacityBadgeHtml(d.capacityInfo);
    document.getElementById('drvStatusBadge').innerHTML = `<span class="badge ${
      d.service_status === 'ON_DUTY' ? 'badge-success' : 'badge-warning'
    }">${d.service_status}</span>`;

    document.getElementById('serviceStatusSelect').value = d.service_status || 'ON_DUTY';
    document.getElementById('occupancyInput').value = d.occupancy_count ?? 14;

    document.getElementById('driverStopsList').innerHTML = (data.stops || []).length
      ? data.stops
          .map(
            (s) => `
          <div style="padding:8px 0;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;">
            <span><strong>#${s.stop_order}</strong> ${s.stop_name}</span>
            <span class="muted">${s.distance_from_start_km} km</span>
          </div>`
          )
          .join('')
      : '<p class="muted">No route stops assigned.</p>';

    document.getElementById('driverScansList').innerHTML = (data.scans || []).length
      ? data.scans
          .map(
            (s) => `
          <div style="padding:8px 0;border-bottom:1px solid var(--border);font-size:0.86rem;">
            <div style="display:flex;justify-content:space-between;">
              <strong>${s.target_code || s.scan_target_type}</strong>
              <span class="badge ${s.result_status === 'VALID' ? 'badge-success' : 'badge-danger'}">${s.result_status}</span>
            </div>
            <div class="muted">${s.passenger_name || 'Passenger'} &bull; ${new Date(s.scanned_at).toLocaleString()}</div>
          </div>`
          )
          .join('')
      : '<p class="muted">No passenger validations recorded yet.</p>';
  } catch (err) {
    document.getElementById('driverHeaderSub').textContent = `Error: ${err.message}`;
  }
}

document.getElementById('driverStatusForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  await apiFetch('/api/v1/driver/status', {
    method: 'POST',
    body: JSON.stringify({
      serviceStatus: document.getElementById('serviceStatusSelect').value,
      occupancyCount: Number(document.getElementById('occupancyInput').value),
    }),
  });
  await loadDriverDashboard();
  alert('Bus service status and occupancy updated!');
});

document.getElementById('driverReportForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  await apiFetch('/api/v1/driver/report', {
    method: 'POST',
    body: JSON.stringify({
      reportType: document.getElementById('reportTypeSelect').value,
      severity: document.getElementById('reportSeveritySelect').value,
      delayMinutes: Number(document.getElementById('delayMinutesInput').value || 0),
      description: document.getElementById('reportDescInput').value.trim(),
    }),
  });
  document.getElementById('reportDescInput').value = '';
  await loadDriverDashboard();
  alert('Service report submitted and passenger alert dispatched!');
});

loadDriverDashboard();
