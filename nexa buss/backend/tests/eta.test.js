import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cardinalDirection,
  classifyGpsStatus,
  predictRouteEta,
} from '../src/services/etaService.js';

test('classifyGpsStatus categorizes LIVE, DELAYED, and OFFLINE accurately', () => {
  const now = new Date('2026-12-21T10:00:00Z');
  assert.equal(classifyGpsStatus(new Date('2026-12-21T09:59:45Z'), now), 'LIVE');
  assert.equal(classifyGpsStatus(new Date('2026-12-21T09:59:00Z'), now), 'DELAYED');
  assert.equal(classifyGpsStatus(new Date('2026-12-21T09:55:00Z'), now), 'OFFLINE');
  assert.equal(classifyGpsStatus(null, now), 'OFFLINE');
});

test('predictRouteEta uses ordered route distance and marks result as prediction', () => {
  const stops = [
    { id: 's1', stop_name: 'Hebbal', stop_order: 1, lat: 13.0358, lon: 77.5913, distance_from_start_km: 0 },
    { id: 's2', stop_name: 'KR Puram', stop_order: 2, lat: 12.9915, lon: 77.6648, distance_from_start_km: 9.8 },
    { id: 's3', stop_name: 'Silk Board', stop_order: 3, lat: 12.9177, lon: 77.6229, distance_from_start_km: 24.5 },
  ];

  const eta = predictRouteEta({
    busLat: 13.0358,
    busLon: 77.5913,
    observedSpeedKmh: 24,
    stops,
  });

  assert.equal(eta.isPrediction, true);
  assert.match(eta.predictionNote, /not a guarantee/i);
  assert.equal(eta.remainingDistanceKm, 24.5);
  assert.equal(eta.nextStop.name, 'KR Puram');
  assert.equal(eta.remainingStopsCount, 2);
  assert.equal(eta.upcomingStops.length, 2);
  assert.equal(eta.upcomingStops[0].stopName, 'KR Puram');
  assert.ok(eta.distanceToNextStopKm > 0);
  assert.ok(eta.etaMinutes > 0);
  assert.equal(cardinalDirection(0), 'N');
  assert.equal(cardinalDirection(90), 'E');
  assert.equal(cardinalDirection(180), 'S');
});
