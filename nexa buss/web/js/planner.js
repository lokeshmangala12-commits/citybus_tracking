import { apiFetch, initNavbar } from './common.js';

initNavbar('planner');

let allRoutes = [];
let favRouteIds = new Set();

async function loadSuggestionsAndRoutes() {
  const [stopsData, routesData, favData] = await Promise.all([
    apiFetch('/api/v1/stops/search?q=').catch(() => ({ stops: [], popularDestinations: [] })),
    apiFetch('/api/v1/routes').catch(() => ({ routes: [] })),
    apiFetch('/api/v1/favourites').catch(() => ({ favourites: [] })),
  ]);

  const stopNames = new Set([
    ...(stopsData.stops || []).map((s) => s.stop_name),
    ...(stopsData.popularDestinations || []).map((d) => d.name),
  ]);
  document.getElementById('stopSuggestions').innerHTML = [...stopNames]
    .map((n) => `<option value="${n}"></option>`)
    .join('');

  allRoutes = routesData.routes || [];
  favRouteIds = new Set(
    (favData.favourites || []).filter((f) => f.favourite_type === 'route').map((f) => f.route_id)
  );
  renderRouteDirectory();
}

function renderRouteDirectory(filter = '') {
  const q = filter.trim().toLowerCase();
  const filtered = allRoutes.filter(
    (r) =>
      !q ||
      String(r.route_number).toLowerCase().includes(q) ||
      String(r.route_name).toLowerCase().includes(q) ||
      String(r.origin_name).toLowerCase().includes(q) ||
      String(r.destination_name).toLowerCase().includes(q)
  );

  const el = document.getElementById('routeDirectoryGrid');
  if (!filtered.length) {
    el.innerHTML = '<p class="muted">No matching routes found.</p>';
    return;
  }

  el.innerHTML = filtered
    .map((r) => {
      const isFav = favRouteIds.has(r.id);
      return `
      <div class="card" style="padding:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:1.05rem;">${r.route_number}</strong>
          <span class="badge badge-info">${r.service_type}</span>
        </div>
        <div style="font-weight:600;margin:6px 0;">${r.origin_name} → ${r.destination_name}</div>
        <div class="muted" style="font-size:0.82rem;">
          First Bus: ${r.first_bus_time || '05:30'} &bull; Last Bus: ${r.last_bus_time || '22:45'}<br>
          Frequency: Every ${r.frequency_minutes || 15} min &bull; ${r.stop_count || '--'} stops
        </div>
        <div style="display:flex;gap:8px;margin-top:10px;">
          <button class="btn btn-secondary view-tt-btn" data-id="${r.id}" type="button" style="flex:1;padding:6px 10px;font-size:0.8rem;">Timetable & Stops</button>
          <button class="btn btn-secondary fav-route-btn" data-id="${r.id}" type="button" style="padding:6px 10px;font-size:0.8rem;">${isFav ? '★ Saved' : '☆ Fav'}</button>
        </div>
      </div>`;
    })
    .join('');

  el.querySelectorAll('.view-tt-btn').forEach((btn) => {
    btn.addEventListener('click', () => openTimetable(btn.dataset.id));
  });
  el.querySelectorAll('.fav-route-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const routeId = btn.dataset.id;
      if (favRouteIds.has(routeId)) return;
      await apiFetch('/api/v1/favourites', {
        method: 'POST',
        body: JSON.stringify({ favouriteType: 'route', routeId }),
      });
      favRouteIds.add(routeId);
      renderRouteDirectory(document.getElementById('routeFilterInput').value);
    });
  });
}

async function openTimetable(routeId) {
  const [routeData, ttData] = await Promise.all([
    apiFetch(`/api/v1/routes/${routeId}`),
    apiFetch(`/api/v1/routes/${routeId}/timetable`),
  ]);

  const r = routeData.route;
  document.getElementById('timetableCard').style.display = 'block';
  document.getElementById('ttRouteTitle').textContent = `Route ${r.route_number}: ${r.origin_name} → ${r.destination_name}`;
  document.getElementById('ttSummary').textContent = `First Bus: ${ttData.firstBus} • Last Bus: ${ttData.lastBus} • Frequency: Every ${ttData.frequencyMinutes} mins • Distance: ${r.total_distance_km || '--'} km`;

  document.getElementById('ttStopsList').innerHTML = (routeData.stops || [])
    .map(
      (s) => `
      <div style="padding:6px 0;border-bottom:1px solid var(--border);">
        <strong>${s.stop_order}. ${s.stop_name}</strong> <span class="muted">(${s.distance_from_start_km} km)</span>
      </div>`
    )
    .join('');

  const scheds = ttData.schedules || [];
  document.getElementById('ttDeparturesList').innerHTML = scheds.length
    ? scheds
        .map(
          (s) => `
          <div style="padding:6px 0;border-bottom:1px solid var(--border);">
            <strong>${s.departure_time}</strong> (${s.day_of_week}) — Every ${s.frequency_minutes || ttData.frequencyMinutes} min
          </div>`
        )
        .join('')
    : `<p class="muted">Reference schedule: Departures every ${ttData.frequencyMinutes} minutes from ${ttData.firstBus} to ${ttData.lastBus}.</p>`;

  document.getElementById('timetableCard').scrollIntoView({ behavior: 'smooth' });
}

async function runPlanner(e) {
  if (e) e.preventDefault();
  const from = document.getElementById('fromInput').value.trim();
  const to = document.getElementById('toInput').value.trim();
  const sort = document.getElementById('sortSelect').value;
  const includeMetro = document.getElementById('includeMetroChk').checked;

  const resEl = document.getElementById('plannerResults');
  resEl.innerHTML = '<p class="muted">Calculating routes...</p>';

  try {
    const data = await apiFetch(
      `/api/v1/journey/plan?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&sort=${encodeURIComponent(sort)}&includeMetro=${includeMetro}`
    );
    const options = data.options || [];
    if (!options.length) {
      resEl.innerHTML = '<p class="muted">No direct or 1-transfer routes found between these stops. Try Hebbal → Whitefield or Majestic → Electronic City.</p>';
      return;
    }

    resEl.innerHTML = options
      .map(
        (o) => `
        <div class="card" style="padding:12px;margin-bottom:10px;background:var(--surface-alt);">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span class="badge ${o.type === 'BUS_PLUS_METRO' ? 'badge-demo' : 'badge-info'}">${o.label}</span>
            <strong style="font-size:1.05rem;color:var(--cyan-dark);">~${o.estimatedDurationMin} min</strong>
          </div>
          <div class="muted" style="font-size:0.82rem;margin:6px 0;">
            ${o.totalDistanceKm} km &bull; ${o.totalStops} stops &bull; Walk ${o.walkingDistanceMeters}m &bull; ${o.transfers} bus change(s)
            &bull; ETA: ${new Date(o.estimatedArrivalTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </div>
          ${o.transferLocations?.length ? `<div style="font-size:0.82rem;"><strong>Transfer at:</strong> ${o.transferLocations.join(', ')}</div>` : ''}
          <div style="margin-top:6px;font-size:0.85rem;">
            ${(o.legs || [])
              .map(
                (l) => `<div>${l.mode === 'METRO' ? '🚇' : '🚌'} <strong>${l.routeNumber}</strong>: ${l.fromStop} → ${l.toStop} (${l.stopsCount} stops)</div>`
              )
              .join('')}
          </div>
          <div class="muted" style="font-size:0.76rem;margin-top:4px;">${o.fareNote}</div>
        </div>`
      )
      .join('');
  } catch (err) {
    resEl.innerHTML = `<p class="muted">Planner error: ${err.message}</p>`;
  }
}

document.getElementById('reverseBtn').addEventListener('click', () => {
  const fromEl = document.getElementById('fromInput');
  const toEl = document.getElementById('toInput');
  const tmp = fromEl.value;
  fromEl.value = toEl.value;
  toEl.value = tmp;
});

document.getElementById('plannerForm').addEventListener('submit', runPlanner);
document.getElementById('routeFilterInput').addEventListener('input', (e) => renderRouteDirectory(e.target.value));
document.getElementById('closeTimetableBtn').addEventListener('click', () => {
  document.getElementById('timetableCard').style.display = 'none';
});

loadSuggestionsAndRoutes();
runPlanner();
