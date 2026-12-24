import { apiFetch, initNavbar, setDemoSession } from './common.js';

initNavbar('dashboard');

let currentPass = null;

// Tab switching
document.querySelectorAll('#dashTabs .tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#dashTabs .tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach((p) => (p.style.display = 'none'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).style.display = 'block';
  });
});

async function loadPass() {
  const data = await apiFetch('/api/v1/passes/me');
  const p = data.pass;
  currentPass = p;

  document.getElementById('passPassengerName').textContent = p.passengerName;
  document.getElementById('passPassengerId').textContent = p.passengerId;
  document.getElementById('passCode').textContent = p.passCode;
  document.getElementById('passType').textContent = p.passType;
  document.getElementById('passValidFrom').textContent = new Date(p.validFrom).toLocaleDateString();
  document.getElementById('passValidUntil').textContent = new Date(p.validUntil).toLocaleDateString();
  document.getElementById('passDaysLeft').textContent = String(p.daysRemaining);

  const badge = document.getElementById('passStatusBadge');
  badge.textContent = p.status;
  badge.className = `badge ${p.status === 'ACTIVE' ? 'badge-success' : 'badge-danger'}`;

  document.getElementById('passQrContainer').innerHTML = p.qrSvg;
  document.getElementById('passQrTokenPreview').textContent = `Signed Token: ${p.qrToken}`;
}

async function loadProfile() {
  const data = await apiFetch('/api/v1/profile');
  const u = data.profile;
  document.getElementById('welcomeText').textContent = `${u.display_name || u.email} • ID: ${u.passenger_code || u.id} • Role: ${u.role}`;
  document.getElementById('profName').value = u.display_name || '';
  document.getElementById('profEmail').value = u.email || '';
  document.getElementById('profPhone').value = u.phone_number || '';
  document.getElementById('profNotif').checked = Boolean(u.notifications_enabled);
}

async function loadTickets() {
  const data = await apiFetch('/api/v1/tickets/history');
  const el = document.getElementById('dashTicketsList');
  if (!data.tickets?.length) {
    el.innerHTML = '<p class="muted">No digital tickets booked yet.</p>';
    return;
  }
  el.innerHTML = data.tickets
    .map(
      (t) => `
    <div class="card" style="padding:12px;margin-bottom:10px;">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong>${t.ticket_code} — Route ${t.route_number}</strong>
        <span class="badge ${t.status === 'VALID' ? 'badge-success' : 'badge-info'}">${t.status}</span>
      </div>
      <div class="muted">${t.from_stop_name} → ${t.to_stop_name} &bull; ₹${t.fare_inr} (${t.payment_mode})</div>
    </div>`
    )
    .join('');
}

async function loadJourneyHistory() {
  const data = await apiFetch('/api/v1/profile/journey-history');
  const el = document.getElementById('journeyHistoryList');
  if (!data.journeys?.length) {
    el.innerHTML = '<p class="muted">No journeys recorded yet.</p>';
    return;
  }
  el.innerHTML = data.journeys
    .map(
      (j) => `
    <div style="padding:10px 0;border-bottom:1px solid var(--border);">
      <strong>${j.trip_type === 'TICKET' ? `Ticket ${j.reference_code}` : `Pass Boarding ${j.reference_code}`}</strong>
      <span class="badge badge-info" style="margin-left:6px;">${j.status}</span>
      <div class="muted">${j.route_number ? `Route ${j.route_number}` : ''} ${j.from_stop_name ? `(${j.from_stop_name} → ${j.to_stop_name})` : ''} &bull; ${new Date(j.created_at).toLocaleString()}</div>
    </div>`
    )
    .join('');
}

async function loadFavourites() {
  const data = await apiFetch('/api/v1/favourites');
  const favs = data.favourites || [];
  const routes = favs.filter((f) => f.favourite_type === 'route');
  const stops = favs.filter((f) => f.favourite_type === 'stop');

  document.getElementById('favRoutesList').innerHTML = routes.length
    ? routes.map((r) => `<div class="card" style="padding:10px;"><strong>${r.route_number}</strong> — ${r.route_name}</div>`).join('')
    : '<p class="muted">No favourite routes saved yet.</p>';

  document.getElementById('favStopsList').innerHTML = stops.length
    ? stops.map((s) => `<div class="card" style="padding:10px;"><strong>${s.stop_name}</strong> (${s.stop_code || 'STOP'})</div>`).join('')
    : '<p class="muted">No favourite stops saved yet.</p>';
}

async function loadNotifications() {
  const filter = document.getElementById('notifFilterSelect').value;
  const data = await apiFetch(`/api/v1/notifications?type=${encodeURIComponent(filter)}`);
  const el = document.getElementById('notificationsList');
  if (!data.notifications?.length) {
    el.innerHTML = '<p class="muted">No notifications in this category.</p>';
    return;
  }
  el.innerHTML = data.notifications
    .map(
      (n) => `
    <div class="card" style="padding:12px;margin-bottom:8px;${n.is_read ? 'opacity:0.75;' : 'border-left:4px solid var(--cyan);'}">
      <div style="display:flex;justify-content:space-between;">
        <strong>${n.title}</strong>
        <span class="badge badge-info">${n.notification_type}</span>
      </div>
      <p style="margin-top:4px;font-size:0.9rem;">${n.body}</p>
      <div class="muted" style="font-size:0.78rem;margin-top:4px;">${new Date(n.created_at).toLocaleString()}</div>
    </div>`
    )
    .join('');
}

document.getElementById('renewPassBtn').addEventListener('click', async () => {
  const passType = document.getElementById('renewTypeSelect').value;
  await apiFetch('/api/v1/passes/renew', {
    method: 'POST',
    body: JSON.stringify({ passType }),
  });
  await loadPass();
  alert('Digital Bus Pass renewed!');
});

document.getElementById('downloadQrBtn').addEventListener('click', () => {
  if (!currentPass) return;
  const blob = new Blob([currentPass.qrSvg], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${currentPass.passCode}.svg`;
  a.click();
  URL.revokeObjectURL(url);
});

document.getElementById('printPassBtn').addEventListener('click', () => window.print());

document.getElementById('notifFilterSelect').addEventListener('change', loadNotifications);
document.getElementById('markAllReadBtn').addEventListener('click', async () => {
  await apiFetch('/api/v1/notifications/mark-all-read', { method: 'POST' });
  await loadNotifications();
});

document.getElementById('profileForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  await apiFetch('/api/v1/profile', {
    method: 'PATCH',
    body: JSON.stringify({
      displayName: document.getElementById('profName').value.trim(),
      phoneNumber: document.getElementById('profPhone').value.trim() || null,
      notificationsEnabled: document.getElementById('profNotif').checked,
    }),
  });
  await loadProfile();
  alert('Profile settings saved!');
});

document.getElementById('logoutBtn').addEventListener('click', () => {
  setDemoSession('demo-passenger-1', 'passenger');
  localStorage.removeItem('nexabus_demo_uid');
  localStorage.removeItem('nexabus_demo_role');
  alert('Logged out of current session.');
  window.location.href = '/';
});

Promise.all([loadProfile(), loadPass(), loadTickets(), loadJourneyHistory(), loadFavourites(), loadNotifications()]).catch(
  (err) => {
    document.getElementById('welcomeText').textContent = `Backend connection notice: ${err.message}`;
  }
);
