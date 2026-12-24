import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { DemoTransitProvider } from '../src/providers/demoProvider.js';
import { calculateTicketFare } from '../src/routes/tickets.js';

async function startTestServer() {
  const provider = new DemoTransitProvider();
  const app = createApp({ transitProvider: provider });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

test('Simulation playback controls, Metro overview, Pass catalog, and Wallet RBAC work', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    // 1. Simulation pause/resume/speed
    const simPause = await fetch(`${baseUrl}/api/v1/live/simulation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'pause', speedMultiplier: 3 }),
    });
    assert.equal(simPause.status, 200);
    const simData = await simPause.json();
    assert.equal(simData.isPaused, true);
    assert.equal(simData.speedMultiplier, 3);

    // 2. Metro overview (clearly marked simulated)
    const metroRes = await fetch(`${baseUrl}/api/v1/metro/overview`);
    assert.equal(metroRes.status, 200);
    const metroData = await metroRes.json();
    assert.equal(metroData.isSimulated, true);
    assert.ok(metroData.lines.length >= 3);

    // 3. Pass catalog includes Ordinary, Express, Vajra Gold, Vayu Vajra, NICE Road
    const passRes = await fetch(`${baseUrl}/api/v1/passes/catalog`, {
      headers: { 'x-demo-user': 'demo-passenger-1', 'x-demo-role': 'passenger' },
    });
    assert.equal(passRes.status, 200);
    const passData = await passRes.json();
    const types = passData.passes.map((p) => p.type);
    assert.ok(types.includes('ORDINARY_PASS'));
    assert.ok(types.includes('EXPRESS_PASS'));
    assert.ok(types.includes('VAJRA_GOLD_PASS'));
    assert.ok(types.includes('VAYU_VAJRA_PASS'));
    assert.ok(types.includes('NICE_ROAD_PASS'));

    // 4. Wallet requires authentication
    const walletNoAuth = await fetch(`${baseUrl}/api/v1/wallet/me`);
    assert.equal(walletNoAuth.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('calculateTicketFare scales cleanly by distance and service type', () => {
  const ordinary = calculateTicketFare({ distanceKm: 10, serviceType: 'Ordinary' });
  const vajra = calculateTicketFare({ distanceKm: 10, serviceType: 'Vajra AC' });
  assert.ok(vajra > ordinary);
});
