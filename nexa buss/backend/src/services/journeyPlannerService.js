import { haversineKm } from './etaService.js';
import { fuzzyScore } from './searchService.js';

/**
 * Intelligent Journey Planner supporting:
 * - Direct bus routes
 * - 1-transfer bus routes at shared interchange stops
 * - Bus + Namma Metro combinations (when metro interchange data is provided)
 * - Walking distance to/from stops, total distance, duration, ETA, stop count
 * - Verified fare only (never fabricates fare amounts)
 */
export function planJourneys({
  fromQuery,
  toQuery,
  routesWithStops,
  metroCorridors = [],
  userLat = null,
  userLon = null,
}) {
  const options = [];

  const findMatchingStop = (route, query) => {
    let bestStop = null;
    let bestScore = 0;
    for (const stop of route.stops) {
      const score = fuzzyScore(query, stop.stop_name);
      if (score > bestScore) {
        bestScore = score;
        bestStop = stop;
      }
    }
    return bestScore >= 0.55 ? { stop: bestStop, score: bestScore } : null;
  };

  // 1. Direct Bus Options
  for (const route of routesWithStops) {
    const startMatch = findMatchingStop(route, fromQuery);
    const endMatch = findMatchingStop(route, toQuery);
    if (!startMatch || !endMatch) continue;
    if (startMatch.stop.stop_order >= endMatch.stop.stop_order) continue;

    const tripDistKm = Math.max(
      0.5,
      Number(
        (
          Number(endMatch.stop.distance_from_start_km) -
          Number(startMatch.stop.distance_from_start_km)
        ).toFixed(2)
      )
    );
    const walkMeters =
      userLat != null && userLon != null
        ? Math.round(haversineKm(userLat, userLon, startMatch.stop.lat, startMatch.stop.lon) * 1000)
        : 250;
    const durationMin = Math.max(8, Math.round((tripDistKm / 19) * 60) + Math.round(walkMeters / 75));
    const etaArrival = new Date(Date.now() + durationMin * 60000).toISOString();

    options.push({
      id: `direct-${route.id}`,
      type: 'DIRECT_BUS',
      label: 'Direct Bus',
      totalDistanceKm: tripDistKm,
      walkingDistanceMeters: walkMeters,
      estimatedDurationMin: durationMin,
      estimatedArrivalTime: etaArrival,
      totalStops: endMatch.stop.stop_order - startMatch.stop.stop_order,
      transfers: 0,
      transferLocations: [],
      fare: route.verified_fare ?? null,
      fareNote: route.verified_fare != null ? 'Verified BMTC fare' : 'Fare unavailable (requires verified BMTC fare table)',
      isPrediction: true,
      legs: [
        {
          mode: 'BUS',
          routeId: route.id,
          routeNumber: route.route_number,
          routeName: route.route_name,
          fromStop: startMatch.stop.stop_name,
          toStop: endMatch.stop.stop_name,
          stopsCount: endMatch.stop.stop_order - startMatch.stop.stop_order,
          distanceKm: tripDistKm,
        },
      ],
    });
  }

  // 2. 1-Transfer Bus Options
  for (const r1 of routesWithStops) {
    const startMatch = findMatchingStop(r1, fromQuery);
    if (!startMatch) continue;

    for (const r2 of routesWithStops) {
      if (r1.id === r2.id) continue;
      const endMatch = findMatchingStop(r2, toQuery);
      if (!endMatch) continue;

      // Find shared transfer stop downstream on r1 and upstream on r2
      for (const s1 of r1.stops) {
        if (s1.stop_order <= startMatch.stop.stop_order) continue;
        const s2 = r2.stops.find(
          (cand) =>
            cand.stop_order < endMatch.stop.stop_order &&
            fuzzyScore(s1.stop_name, cand.stop_name) >= 0.85
        );
        if (!s2) continue;

        const leg1Dist = Math.max(
          0.5,
          Number((Number(s1.distance_from_start_km) - Number(startMatch.stop.distance_from_start_km)).toFixed(2))
        );
        const leg2Dist = Math.max(
          0.5,
          Number((Number(endMatch.stop.distance_from_start_km) - Number(s2.distance_from_start_km)).toFixed(2))
        );
        const totalDist = Number((leg1Dist + leg2Dist).toFixed(2));
        const walkMeters =
          userLat != null && userLon != null
            ? Math.round(haversineKm(userLat, userLon, startMatch.stop.lat, startMatch.stop.lon) * 1000)
            : 300;
        const durationMin = Math.max(15, Math.round((totalDist / 18) * 60) + 8);

        options.push({
          id: `transfer-${r1.id}-${r2.id}-${s1.stop_order}`,
          type: 'BUS_TRANSFER',
          label: '1 Transfer',
          totalDistanceKm: totalDist,
          walkingDistanceMeters: walkMeters,
          estimatedDurationMin: durationMin,
          estimatedArrivalTime: new Date(Date.now() + durationMin * 60000).toISOString(),
          totalStops:
            s1.stop_order - startMatch.stop.stop_order + (endMatch.stop.stop_order - s2.stop_order),
          transfers: 1,
          transferLocations: [s1.stop_name],
          fare: null,
          fareNote: 'Fare unavailable (requires verified BMTC fare table)',
          isPrediction: true,
          legs: [
            {
              mode: 'BUS',
              routeId: r1.id,
              routeNumber: r1.route_number,
              routeName: r1.route_name,
              fromStop: startMatch.stop.stop_name,
              toStop: s1.stop_name,
              stopsCount: s1.stop_order - startMatch.stop.stop_order,
              distanceKm: leg1Dist,
            },
            {
              mode: 'BUS',
              routeId: r2.id,
              routeNumber: r2.route_number,
              routeName: r2.route_name,
              fromStop: s2.stop_name,
              toStop: endMatch.stop.stop_name,
              stopsCount: endMatch.stop.stop_order - s2.stop_order,
              distanceKm: leg2Dist,
            },
          ],
        });
        break;
      }
    }
  }

  // 3. Bus + Namma Metro Combinations (only when verified/configured metro corridor data is supplied)
  for (const metro of metroCorridors) {
    const startBus = routesWithStops.find((r) => findMatchingStop(r, fromQuery) && findMatchingStop(r, metro.fromStation));
    if (!startBus) continue;
    const busStart = findMatchingStop(startBus, fromQuery);
    const busHub = findMatchingStop(startBus, metro.fromStation);
    if (!busStart || !busHub || busStart.stop.stop_order >= busHub.stop.stop_order) continue;

    if (fuzzyScore(toQuery, metro.toStation) >= 0.6) {
      const busDist = Math.max(0.5, Number((busHub.stop.distance_from_start_km - busStart.stop.distance_from_start_km).toFixed(2)));
      const totalDist = Number((busDist + metro.distanceKm).toFixed(2));
      const durationMin = Math.round((busDist / 18) * 60 + metro.durationMin + 5);
      options.push({
        id: `bus-metro-${startBus.id}-${metro.lineName}`,
        type: 'BUS_PLUS_METRO',
        label: `Bus + ${metro.lineName}`,
        totalDistanceKm: totalDist,
        walkingDistanceMeters: 250,
        estimatedDurationMin: durationMin,
        estimatedArrivalTime: new Date(Date.now() + durationMin * 60000).toISOString(),
        totalStops: busHub.stop.stop_order - busStart.stop.stop_order + metro.stopsCount,
        transfers: 1,
        transferLocations: [metro.fromStation],
        fare: null,
        fareNote: 'Combined fare requires verified BMTC & BMRCL fare feeds',
        isPrediction: true,
        legs: [
          {
            mode: 'BUS',
            routeId: startBus.id,
            routeNumber: startBus.route_number,
            routeName: startBus.route_name,
            fromStop: busStart.stop.stop_name,
            toStop: metro.fromStation,
            stopsCount: busHub.stop.stop_order - busStart.stop.stop_order,
            distanceKm: busDist,
          },
          {
            mode: 'METRO',
            routeNumber: metro.lineName,
            routeName: `Namma Metro ${metro.lineName}`,
            fromStop: metro.fromStation,
            toStop: metro.toStation,
            stopsCount: metro.stopsCount,
            distanceKm: metro.distanceKm,
          },
        ],
      });
    }
  }

  return options.sort((a, b) => a.estimatedDurationMin - b.estimatedDurationMin);
}
