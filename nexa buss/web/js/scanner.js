import { apiFetch, getDemoSession, initNavbar } from './common.js';

initNavbar('scanner');

const session = getDemoSession();
if (session.role !== 'driver' && session.role !== 'admin') {
  document.getElementById('roleNotice').style.display = 'block';
}

const video = document.getElementById('scannerVideo');
const canvas = document.getElementById('scannerCanvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const startBtn = document.getElementById('startScanBtn');
const stopBtn = document.getElementById('stopScanBtn');

let stream = null;
let scanTimer = null;
let lastScanned = '';
let lastScannedAt = 0;
let detector = null;

if ('BarcodeDetector' in window) {
  try {
    detector = new window.BarcodeDetector({ formats: ['qr_code'] });
  } catch {
    detector = null;
  }
}

function renderResult(data, isError = false) {
  const panel = document.getElementById('scanResultPanel');
  const valid = Boolean(data.valid) && !isError;
  panel.className = `result-panel ${valid ? 'valid' : 'invalid'}`;

  const passengerHtml = data.passenger
    ? `
    <div style="margin-top:10px;padding-top:10px;border-top:1px solid rgba(0,0,0,0.1);">
      <div><strong>Passenger:</strong> ${data.passenger.name || '--'}</div>
      <div><strong>Passenger ID:</strong> ${data.passenger.passengerId || '--'}</div>
      ${data.passenger.email ? `<div><strong>Email:</strong> ${data.passenger.email}</div>` : ''}
    </div>`
    : '';

  const passHtml = data.pass
    ? `
    <div style="margin-top:8px;">
      <div><strong>Pass ID:</strong> ${data.pass.passCode}</div>
      <div><strong>Type:</strong> ${data.pass.passType}</div>
      <div><strong>Valid Until:</strong> ${new Date(data.pass.validUntil).toLocaleString()}</div>
    </div>`
    : '';

  const ticketHtml = data.ticket
    ? `
    <div style="margin-top:8px;">
      <div><strong>Ticket ID:</strong> ${data.ticket.ticketCode}</div>
      <div><strong>Route:</strong> ${data.ticket.routeNumber || '--'} (${data.ticket.fromStop || ''} → ${data.ticket.toStop || ''})</div>
      <div><strong>Fare:</strong> ₹${data.ticket.fareInr ?? '--'}</div>
    </div>`
    : '';

  panel.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <strong style="font-size:1.15rem;">${valid ? '✅ VALIDATED' : '❌ REJECTED / INVALID'}</strong>
      <span class="badge ${valid ? 'badge-success' : 'badge-danger'}">${data.status || 'ERROR'}</span>
    </div>
    <p style="margin-top:6px;font-weight:600;">${data.message || data.error || ''}</p>
    ${passengerHtml}
    ${passHtml}
    ${ticketHtml}
  `;
}

async function verifyPayload(payload) {
  const isToken = payload.startsWith('NXB1:');
  try {
    const res = await apiFetch('/api/v1/qr/validate', {
      method: 'POST',
      body: JSON.stringify(isToken ? { qrToken: payload } : { manualCode: payload }),
    });
    renderResult(res, false);
  } catch (err) {
    renderResult(err.data || { status: 'INVALID', message: err.message }, true);
  }
  await loadScanHistory();
}

async function tickScan() {
  if (!stream || video.readyState < 2) return;

  let decoded = null;
  if (detector) {
    try {
      const codes = await detector.detect(video);
      if (codes.length > 0) decoded = codes[0].rawValue;
    } catch {
      // Fallback to jsQR
    }
  }

  if (!decoded && typeof window.jsQR === 'function') {
    canvas.width = video.videoWidth || 480;
    canvas.height = video.videoHeight || 360;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const code = window.jsQR(img.data, img.width, img.height);
    if (code?.data) decoded = code.data;
  }

  if (decoded) {
    const now = Date.now();
    if (decoded !== lastScanned || now - lastScannedAt > 3500) {
      lastScanned = decoded;
      lastScannedAt = now;
      await verifyPayload(decoded);
    }
  }
}

startBtn.addEventListener('click', async () => {
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
    video.srcObject = stream;
    await video.play();
    startBtn.disabled = true;
    stopBtn.disabled = false;
    scanTimer = setInterval(tickScan, 350);
  } catch (err) {
    alert(`Camera access failed: ${err.message}. You can still use Manual Pass/Ticket ID verification below.`);
  }
});

stopBtn.addEventListener('click', () => {
  if (scanTimer) clearInterval(scanTimer);
  scanTimer = null;
  if (stream) {
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
  }
  video.srcObject = null;
  startBtn.disabled = false;
  stopBtn.disabled = true;
});

document.getElementById('manualVerifyForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = document.getElementById('manualCodeInput').value.trim();
  if (!code) return;
  await verifyPayload(code);
});

async function loadScanHistory() {
  try {
    const data = await apiFetch('/api/v1/qr/history?limit=20');
    const el = document.getElementById('scanHistoryList');
    if (!data.scans?.length) {
      el.innerHTML = '<p class="muted">No scans recorded yet.</p>';
      return;
    }
    el.innerHTML = data.scans
      .map(
        (s) => `
      <div style="padding:8px 0;border-bottom:1px solid var(--border);font-size:0.86rem;">
        <div style="display:flex;justify-content:space-between;">
          <strong>${s.target_code || s.scan_target_type}</strong>
          <span class="badge ${s.result_status === 'VALID' ? 'badge-success' : 'badge-danger'}">${s.result_status}</span>
        </div>
        <div class="muted">${s.passenger_name || 'Unknown'} &bull; ${new Date(s.scanned_at).toLocaleString()}</div>
      </div>`
      )
      .join('');
  } catch (err) {
    document.getElementById('scanHistoryList').innerHTML = `<p class="muted">${err.message}</p>`;
  }
}

loadScanHistory();
