import test from 'node:test';
import assert from 'node:assert/strict';
import { validateGpsFreshness } from '../src/routes/gps.js';
import { DemoTransitProvider } from '../src/providers/demoProvider.js';

test('validateGpsFreshness rejects stale and future timestamps', () => {
  const now = new Date('2026-12-21T10:00:00Z');
  assert.equal(validateGpsFreshness('2026-12-21T09:59:50Z', now).valid, true);
  assert.equal(validateGpsFreshness('2026-12-21T09:50:00Z', now).valid, false);
  assert.equal(validateGpsFreshness('2026-12-21T10:05:00Z', now).valid, false);
});

test('DemoTransitProvider clearly labels simulated vehicles as DEMO', () => {
  const provider = new DemoTransitProvider();
  const vehicles = provider.getLiveVehicles();
  assert.ok(vehicles.length >= 2);
  for (const v of vehicles) {
    assert.equal(v.isDemo, true);
    assert.equal(v.dataSource, 'DEMO_SIMULATION');
    assert.equal(v.isPrediction, true);
    assert.ok(v.directionLabel);
    assert.ok(v.destinationName);
    assert.ok(Array.isArray(v.upcomingStops));
  }
});
