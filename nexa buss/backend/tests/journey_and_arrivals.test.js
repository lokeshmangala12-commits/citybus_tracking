import test from 'node:test';
import assert from 'node:assert/strict';
import { fuzzyScore } from '../src/services/searchService.js';
import { planJourneys } from '../src/services/journeyPlannerService.js';

test('fuzzyScore matches misspelled Bengaluru stop names', () => {
  assert.ok(fuzzyScore('majstic', 'Kempegowda Bus Station (Majestic)') >= 0.7);
  assert.ok(fuzzyScore('whitefeild', 'Whitefield TTMC') >= 0.7);
  assert.ok(fuzzyScore('hebal', 'Hebbal') >= 0.8);
});

test('planJourneys returns direct, 1-transfer, and bus+metro options without fabricated fares', () => {
  const routesWithStops = [
    {
      id: 'r1',
      route_number: '500-D',
      route_name: 'Hebbal to Silk Board',
      stops: [
        { stop_name: 'Hebbal', stop_order: 1, lat: 13.0358, lon: 77.5913, distance_from_start_km: 0 },
        { stop_name: 'Marathahalli Bridge', stop_order: 2, lat: 12.9592, lon: 77.6974, distance_from_start_km: 15.2 },
        { stop_name: 'Central Silk Board', stop_order: 3, lat: 12.9177, lon: 77.6229, distance_from_start_km: 24.5 },
      ],
    },
    {
      id: 'r2',
      route_number: '335-E',
      route_name: 'Majestic to Whitefield',
      stops: [
        { stop_name: 'Kempegowda Bus Station (Majestic)', stop_order: 1, lat: 12.9778, lon: 77.5713, distance_from_start_km: 0 },
        { stop_name: 'Marathahalli Bridge', stop_order: 2, lat: 12.9592, lon: 77.6974, distance_from_start_km: 15.1 },
        { stop_name: 'Whitefield TTMC', stop_order: 3, lat: 12.9698, lon: 77.7499, distance_from_start_km: 21.8 },
      ],
    },
  ];

  // Direct test
  const direct = planJourneys({ fromQuery: 'Hebbal', toQuery: 'Silk Board', routesWithStops });
  assert.equal(direct.length, 1);
  assert.equal(direct[0].type, 'DIRECT_BUS');
  assert.equal(direct[0].fare, null);

  // Transfer test: Hebbal -> Whitefield via Marathahalli Bridge
  const transfer = planJourneys({
    fromQuery: 'Hebbal',
    toQuery: 'Whitefield',
    routesWithStops,
    metroCorridors: [
      { lineName: 'Purple Line', fromStation: 'Marathahalli Bridge', toStation: 'Whitefield TTMC', distanceKm: 6.7, durationMin: 12, stopsCount: 3 },
    ],
  });
  assert.ok(transfer.some((o) => o.type === 'BUS_TRANSFER' && o.transferLocations.includes('Marathahalli Bridge')));
  assert.ok(transfer.some((o) => o.type === 'BUS_PLUS_METRO'));
});
