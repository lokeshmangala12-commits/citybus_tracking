import { apiFetch, initNavbar } from './common.js';

initNavbar('stops');

let userCoords = null;

async function searchStops(q = '') {
  try {
    const data = await apiFetch(`/api/v1/stops/search?q=${encodeURIComponent(q)}`);
    const container = document.getElementById('stopResults');
    const stops = data.stops || [];
    if (stops.length === 0) {
      container.innerHTML = '<p class="muted">No stops found. Try another Bengaluru stop name.</p>';
      return;
    }
    container.innerHTML = stops
      .slice(0, 12)
      .map(
        (s) => `
      <div class="card stop-card" data-stop-id="${s.id}" style="cursor:pointer;margin-bottom:0;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong>${s.stop_name}</strong>
          <span class="badge badge-info">${s.stop_code || 'STOP'}</span>
        </div>
        <p class="muted" style="font-size:0.84rem;margin-top:4px;">Route ${s.route_number} — ${s.route_name}</p>
      </div>`
      )
      .join('');

    container.querySelectorAll('.stop-card').forEach((el) => {
      el.addEventListener('click', () => loadStopDetail(el.dataset.stopId));
    });
  } catch (err) {
    document.getElementById('stopResults').innerHTML = `<p class="muted">Unable to load stops: ${err.message}</p>`;
  }
}

async function loadStopDetail(stopId) {
  const qs = userCoords ? `?lat=${userCoords.lat}&lng=${userCoords.lng}` : '';
  const [info, arrivalsData] = await Promise.all([
    apiFetch(`/api/v1/stops/${stopId}${qs}`),
    apiFetch(`/api/v1/stops/${stopId}/arrivals`),
  ]);

  const stop = info.stop;
  document.getElementById('stopDetailCard').style.display = 'block';
  document.getElementById('detailStopName').textContent = stop.stop_name;
  document.getElementById('detailStopCode').textContent = stop.stop_code || stop.id.slice(0, 8);
  document.getElementById('detailDistance').textContent =
    stop.distanceFromUserMeters != null ? `${(stop.distanceFromUserMeters / 1000).toFixed(2)} km` : 'Enable location';
  document.getElementById('detailHubBadge').textContent = stop.is_major_hub ? 'Major Transit Hub' : 'Standard Stop';

  document.getElementById('detailRoutes').innerHTML = (info.availableRoutes || [])
    .map((r) => `<span class="badge badge-info" style="margin:3px;">${r.route_number} (${r.origin_name} → ${r.destination_name})</span>`)
    .join('') || '<p class="muted">No routes listed.</p>';

  const facilities = Array.isArray(stop.nearby_facilities) ? stop.nearby_facilities : [];
  document.getElementById('detailFacilities').innerHTML = facilities.length
    ? facilities.map((f) => `<span class="badge badge-success" style="margin:3px;">${f}</span>`).join('')
    : '<p class="muted">No facility data available for this stop.</p>';

  const arrivals = arrivalsData.arrivals || [];
  document.getElementById('detailArrivals').innerHTML = arrivals.length
    ? arrivals
        .map(
          (a) => `
      <div class="card" style="padding:10px;margin-bottom:8px;">
        <div style="display:flex;justify-content:space-between;">
          <strong>Route ${a.routeNumber} (${a.fleetNumber})</strong>
          <span class="badge ${a.isDemo ? 'badge-demo' : 'badge-live'}">${a.etaMinutes != null ? `${a.etaMinutes} min` : a.status}</span>
        </div>
        <div class="muted" style="font-size:0.84rem;">Distance: ${a.distanceKm ?? '--'} km &bull; ${a.isDemo ? 'Demo' : 'Live GPS'}</div>
      </div>`
        )
        .join('')
    : '<p class="muted">No upcoming buses reported right now.</p>';
}

document.getElementById('stopSearchInput').addEventListener('input', (e) => searchStops(e.target.value));
document.getElementById('locateBtn').addEventListener('click', () => {
  if (!navigator.geolocation) return alert('Geolocation not supported in this browser.');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      userCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      alert('Location updated! Select any stop to see distance.');
    },
    (err) => alert(`Location error: ${err.message}`)
  );
});

searchStops('');
