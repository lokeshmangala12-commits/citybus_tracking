import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { DemoTransitProvider } from '../src/providers/demoProvider.js';

async function startTestServer() {
  const provider = new DemoTransitProvider();
  const app = createApp({ transitProvider: provider });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

test('Protected endpoints enforce authentication and admin RBAC', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const favRes = await fetch(`${baseUrl}/api/v1/favourites`);
    assert.equal(favRes.status, 401);

    const adminRes = await fetch(`${baseUrl}/api/v1/admin/status`);
    assert.equal(adminRes.status, 401);

    const liveRes = await fetch(`${baseUrl}/api/v1/live/buses`);
    assert.equal(liveRes.status, 200);
    const liveData = await liveRes.json();
    assert.equal(liveData.mode, 'DEMO');
    assert.equal(liveData.isSimulated, true);
    assert.ok(Array.isArray(liveData.buses));

    const badSearch = await fetch(`${baseUrl}/api/v1/buses/search`);
    assert.equal(badSearch.status, 400);

    const badNearby = await fetch(`${baseUrl}/api/v1/nearby/stops?lat=invalid`);
    assert.equal(badNearby.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
