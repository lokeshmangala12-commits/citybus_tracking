import { apiFetch, capacityBadgeHtml, initNavbar } from './common.js';

initNavbar('track');

const map = L.map('map', { zoomControl: true }).setView([12.9716, 77.5946], 12);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '&copy; OpenStreetMap contributors',
  maxZoom: 19,
}).addTo(map);

// State for smooth 60fps marker interpolation
const busMarkers = new Map(); // busId -> { marker, curLat, curLon, curHeading, targetLat, targetLon, targetHeading, data }
let routeCasingLayer = null;
let routeLineLayer = null;
const stopMarkersLayer = L.layerGroup().addTo(map);
const osrmCache = new Map();
let allBuses = [];
let selectedBusId = null;

function movementStatus(bus) {
  if (bus.movementStatus) return bus.movementStatus;
  if (bus.serviceStatus === 'BREAKDOWN' || bus.status === 'OFFLINE') return 'Stopped';
  if (bus.serviceStatus === 'DELAYED' || bus.status === 'DELAYED') return 'Delayed';
  if (Number(bus.speedKmh || 0) < 1) return 'Stopped';
  return 'Moving';
}

function statusColor(bus) {
  const st = movementStatus(bus);
  if (bus.serviceStatus === 'BREAKDOWN') return '#dc2626';
  if (st === 'Delayed') return '#d97706';
  if (st === 'Stopped') return '#0284c7';
  return '#16a34a';
}

function statusBadgeClass(bus) {
  const st = movementStatus(bus);
  if (bus.serviceStatus === 'BREAKDOWN') return 'badge-danger';
  if (st === 'Delayed') return 'badge-warning';
  if (st === 'Stopped') return 'badge-info';
  return 'badge-live';
}

function createBusDivIcon(bus) {
  const color = statusColor(bus);
  const heading = Number(bus.heading || 0);
  const html = `
    <div class="bus-marker-wrap">
      <div class="bus-arrow-icon" style="background:${color};transform:rotate(${heading}deg);">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="#ffffff" aria-hidden="true">
          <path d="M12 2L19 20L12 16L5 20L12 2Z"/>
        </svg>
      </div>
      <div class="bus-route-pill">${bus.routeNumber || 'BUS'}</div>
    </div>
  `;
  return L.divIcon({
    className: '',
    html,
    iconSize: [44, 52],
    iconAnchor: [22, 20],
    popupAnchor: [0, -18],
  });
}

function renderBusList(filter = '') {
  const q = filter.trim().toLowerCase();
  const filtered = allBuses.filter((b) => {
    if (!q) return true;
    return (
      String(b.fleetNumber || '').toLowerCase().includes(q) ||
      String(b.routeNumber || '').toLowerCase().includes(q) ||
      String(b.routeName || '').toLowerCase().includes(q)
    );
  });

  document.getElementById('busCount').textContent = String(filtered.length);
  const listEl = document.getElementById('busList');
  if (filtered.length === 0) {
    listEl.innerHTML = '<p class="muted">No matching buses found.</p>';
    return;
  }

  listEl.innerHTML = filtered
    .map((b) => {
      const mv = movementStatus(b);
      return `
      <div class="card bus-item" data-bus-id="${b.busId}" style="padding:12px;margin-bottom:10px;cursor:pointer;${
        b.busId === selectedBusId ? 'border-color:var(--cyan-dark);border-width:2px;' : ''
      }">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong>Route ${b.routeNumber || 'N/A'}</strong>
          <span class="badge ${statusBadgeClass(b)}">${mv} • ${Number(b.speedKmh || 0).toFixed(0)} km/h</span>
        </div>
        <div class="muted" style="font-size:0.83rem;">${b.fleetNumber} &bull; To: ${b.destinationName || '--'}</div>
        <div style="margin-top:6px;">${capacityBadgeHtml(b.capacityInfo)}</div>
        <div style="font-size:0.82rem;margin-top:6px;">
          Next: <strong>${b.nextStop?.stopName || '--'}</strong>
          ${b.nextStop?.etaMinutes != null ? `(${b.nextStop.etaMinutes} min)` : ''}
          ${b.trafficNote ? `<div class="muted" style="font-size:0.77rem;">${b.trafficNote}</div>` : ''}
        </div>
      </div>`;
    })
    .join('');

  listEl.querySelectorAll('.bus-item').forEach((el) => {
    el.addEventListener('click', () => selectBus(el.dataset.busId));
  });
}

function updateSelectedPanel(bus) {
  if (!bus) return;
  document.getElementById('selRouteNumber').textContent = `Route ${bus.routeNumber || '--'} → ${bus.destinationName || ''}`;
  document.getElementById('selFleetInfo').textContent = `${bus.fleetNumber} • ${bus.trafficNote || (bus.isDemo ? 'Simulated GPS' : 'Live GPS')}`;
  document.getElementById('selCapacity').innerHTML = capacityBadgeHtml(bus.capacityInfo);
  document.getElementById('selNextStop').textContent = bus.nextStop?.stopName || '--';
  document.getElementById('selEta').textContent =
    bus.nextStop?.etaMinutes != null ? `${bus.nextStop.etaMinutes} min` : 'Calculating...';
  document.getElementById('selDist').textContent =
    bus.distanceToNextStopKm != null ? `${bus.distanceToNextStopKm} km` : '--';
  document.getElementById('selSpeed').textContent = `${Number(bus.speedKmh || 0).toFixed(1)} km/h`;

  const badge = document.getElementById('selStatusBadge');
  badge.textContent = movementStatus(bus);
  badge.className = `badge ${statusBadgeClass(bus)}`;
}

async function fetchRoadGeometry(routeId, stops, fallbackRoadPath) {
  if (osrmCache.has(routeId)) return osrmCache.get(routeId);
  if (Array.isArray(stops) && stops.length >= 2) {
    try {
      const coordsParam = stops.map((s) => `${Number(s.lon)},${Number(s.lat)}`).join(';');
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3000);
      const res = await fetch(
        `https://router.project-osrm.org/route/v1/driving/${coordsParam}?overview=full&geometries=geojson`,
        { signal: ctrl.signal }
      );
      clearTimeout(timer);
      if (res.ok) {
        const json = await res.json();
        const coords = json?.routes?.[0]?.geometry?.coordinates;
        if (Array.isArray(coords) && coords.length > 2) {
          const latLngs = coords.map(([lon, lat]) => [lat, lon]);
          osrmCache.set(routeId, latLngs);
          return latLngs;
        }
      }
    } catch {
      // Fallback to built-in Bengaluru road geometry
    }
  }
  const fb = Array.isArray(fallbackRoadPath) && fallbackRoadPath.length > 1
    ? fallbackRoadPath
    : (stops || []).map((s) => [Number(s.lat), Number(s.lon)]);
  osrmCache.set(routeId, fb);
  return fb;
}

async function selectBus(busId) {
  selectedBusId = busId;
  const bus = allBuses.find((b) => b.busId === busId);
  if (!bus) return;

  document.getElementById('selectedBusPanel').style.display = 'block';
  updateSelectedPanel(bus);
  map.panTo([bus.latitude, bus.longitude], { animate: true, duration: 0.6 });

  if (bus.routeId) {
    try {
      const routeData = await apiFetch(`/api/v1/routes/${bus.routeId}`);
      const stops = routeData.stops || [];
      const coords = await fetchRoadGeometry(bus.routeId, stops, routeData.roadPath);

      stopMarkersLayer.clearLayers();
      if (routeCasingLayer) map.removeLayer(routeCasingLayer);
      if (routeLineLayer) map.removeLayer(routeLineLayer);

      if (coords.length > 1) {
        routeCasingLayer = L.polyline(coords, { color: '#0f172a', weight: 8, opacity: 0.45 }).addTo(map);
        routeLineLayer = L.polyline(coords, { color: '#06b6d4', weight: 4.5, opacity: 0.95 }).addTo(map);
      }

      stops.forEach((s) => {
        L.circleMarker([Number(s.lat), Number(s.lon)], {
          radius: 6,
          color: '#0f172a',
          fillColor: '#ffffff',
          fillOpacity: 1,
          weight: 2.5,
        })
          .bindPopup(`<strong>${s.stop_name}</strong><br>Stop #${s.stop_order} (${s.stop_code || ''})`)
          .addTo(stopMarkersLayer);
      });
    } catch {
      // Ignore if route stops unavailable
    }
  }
  renderBusList(document.getElementById('busSearchInput').value);
}

function updateMarkers(buses) {
  const activeIds = new Set();
  buses.forEach((b) => {
    activeIds.add(b.busId);
    const mv = movementStatus(b);
    const popupHtml = `
      <strong>Route ${b.routeNumber || '--'}</strong> (${b.fleetNumber})<br>
      Status: <strong>${mv}</strong> &bull; ${Number(b.speedKmh || 0).toFixed(1)} km/h<br>
      Destination: ${b.destinationName || '--'}<br>
      Next Stop: ${b.nextStop?.stopName || '--'} (${b.nextStop?.etaMinutes ?? '--'} min)<br>
      ${b.capacityInfo ? `${b.capacityInfo.label} (${b.capacityInfo.occupancyCount}/${b.capacityInfo.capacity})` : ''}<br>
      <em>${b.trafficNote || (b.isDemo ? 'Simulated GPS' : 'Live GPS')}</em>
    `;

    if (busMarkers.has(b.busId)) {
      const entry = busMarkers.get(b.busId);
      entry.targetLat = b.latitude;
      entry.targetLon = b.longitude;
      entry.targetHeading = Number(b.heading || entry.curHeading);
      entry.data = b;
      entry.marker.setPopupContent(popupHtml);
      const iconEl = entry.marker.getElement()?.querySelector('.bus-arrow-icon');
      if (iconEl) {
        iconEl.style.backgroundColor = statusColor(b);
        iconEl.style.transform = `rotate(${entry.targetHeading}deg)`;
      }
    } else {
      const marker = L.marker([b.latitude, b.longitude], {
        icon: createBusDivIcon(b),
      })
        .bindPopup(popupHtml)
        .addTo(map);
      marker.on('click', () => selectBus(b.busId));
      busMarkers.set(b.busId, {
        marker,
        curLat: b.latitude,
        curLon: b.longitude,
        curHeading: Number(b.heading || 0),
        targetLat: b.latitude,
        targetLon: b.longitude,
        targetHeading: Number(b.heading || 0),
        data: b,
      });
    }
  });

  for (const [id, entry] of busMarkers.entries()) {
    if (!activeIds.has(id)) {
      map.removeLayer(entry.marker);
      busMarkers.delete(id);
    }
  }
}

// Smooth 60fps animation loop for bus markers
function animateMarkers() {
  for (const entry of busMarkers.values()) {
    const dLat = entry.targetLat - entry.curLat;
    const dLon = entry.targetLon - entry.curLon;
    if (Math.abs(dLat) > 1e-6 || Math.abs(dLon) > 1e-6) {
      entry.curLat += dLat * 0.14;
      entry.curLon += dLon * 0.14;
      entry.marker.setLatLng([entry.curLat, entry.curLon]);
    }
  }
  requestAnimationFrame(animateMarkers);
}
requestAnimationFrame(animateMarkers);

async function refreshLiveBuses() {
  try {
    const data = await apiFetch('/api/v1/live/buses');
    allBuses = data.buses || [];
    const badge = document.getElementById('dataModeBadge');
    badge.textContent = data.isSimulated ? `${data.mode} (Simulated)` : `${data.mode} (Live GPS)`;
    badge.className = `badge ${data.isSimulated ? 'badge-demo' : 'badge-live'}`;

    updateMarkers(allBuses);
    renderBusList(document.getElementById('busSearchInput').value);
    if (selectedBusId) {
      updateSelectedPanel(allBuses.find((b) => b.busId === selectedBusId));
    } else if (allBuses.length > 0) {
      // Auto-select first bus on initial load so route & stops appear immediately
      selectBus(allBuses[0].busId);
    }
  } catch (err) {
    console.error('Live refresh failed:', err);
  }
}

document.getElementById('busSearchInput').addEventListener('input', (e) => {
  renderBusList(e.target.value);
});

refreshLiveBuses();
setInterval(refreshLiveBuses, 1400);
