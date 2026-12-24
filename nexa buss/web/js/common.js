const API_BASE = window.location.origin.includes('http') ? window.location.origin : 'http://localhost:8080';

export function getDemoSession() {
  return {
    uid: localStorage.getItem('nexabus_demo_uid') || 'demo-passenger-1',
    role: localStorage.getItem('nexabus_demo_role') || 'passenger',
  };
}

export function setDemoSession(uid, role) {
  localStorage.setItem('nexabus_demo_uid', uid);
  localStorage.setItem('nexabus_demo_role', role);
}

export async function apiFetch(path, options = {}) {
  const session = getDemoSession();
  const headers = {
    'Content-Type': 'application/json',
    'x-demo-user': session.uid,
    'x-demo-role': session.role,
    ...(options.headers || {}),
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    const err = new Error(data.error || data.message || `HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export function capacityBadgeHtml(capacityInfo) {
  if (!capacityInfo) return '<span class="badge badge-info">Capacity N/A</span>';
  const map = {
    AVAILABLE_SEATS: 'badge-success',
    MODERATE_OCCUPANCY: 'badge-info',
    NEARLY_FULL: 'badge-warning',
    FULL_BUS: 'badge-danger',
  };
  const cls = map[capacityInfo.status] || 'badge-info';
  return `<span class="badge ${cls}">${capacityInfo.label} (${capacityInfo.occupancyCount}/${capacityInfo.capacity})</span>`;
}

export function initNavbar(activePage) {
  const savedTheme = localStorage.getItem('nexabus_theme') || 'light';
  document.documentElement.setAttribute('data-theme', savedTheme);

  const session = getDemoSession();
  const nav = document.getElementById('navbar');
  if (!nav) return;

  const links = [
    { href: '/', label: 'Live Map', key: 'track' },
    { href: '/planner.html', label: 'Journey & Routes', key: 'planner' },
    { href: '/stops.html', label: 'Bus Stops', key: 'stops' },
    { href: '/tickets.html', label: 'Tickets', key: 'tickets' },
    { href: '/passes.html', label: 'Bus Passes', key: 'passes' },
    { href: '/metro.html', label: 'Metro', key: 'metro' },
    { href: '/wallet.html', label: 'Wallet', key: 'wallet' },
    { href: '/dashboard.html', label: 'Dashboard', key: 'dashboard' },
    { href: '/driver.html', label: 'Driver', key: 'driver' },
    { href: '/scanner.html', label: 'QR Scanner', key: 'scanner' },
    { href: '/admin/', label: 'Admin', key: 'admin' },
  ];

  nav.innerHTML = `
    <a href="/" class="nav-brand">🚌 NexaBus Bengaluru</a>
    <div class="nav-links">
      ${links
        .map((l) => `<a href="${l.href}" class="${l.key === activePage ? 'active' : ''}">${l.label}</a>`)
        .join('')}
    </div>
    <div class="nav-controls">
      <select id="demoRoleSelect" title="Demo Account Role">
        <option value="demo-passenger-1|passenger" ${session.role === 'passenger' ? 'selected' : ''}>Passenger (Demo)</option>
        <option value="demo-driver-1|driver" ${session.role === 'driver' ? 'selected' : ''}>Driver (Demo)</option>
        <option value="demo-admin-1|admin" ${session.role === 'admin' ? 'selected' : ''}>Admin (Demo)</option>
      </select>
      <button id="themeToggleBtn" type="button">${savedTheme === 'dark' ? '☀️ Light' : '🌙 Dark'}</button>
    </div>
  `;

  document.getElementById('demoRoleSelect').addEventListener('change', (e) => {
    const [uid, role] = e.target.value.split('|');
    setDemoSession(uid, role);
    window.location.reload();
  });

  document.getElementById('themeToggleBtn').addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('nexabus_theme', next);
    document.getElementById('themeToggleBtn').textContent = next === 'dark' ? '☀️ Light' : '🌙 Dark';
  });
}
