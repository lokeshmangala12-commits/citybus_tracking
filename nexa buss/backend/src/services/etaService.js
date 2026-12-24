import { config } from '../config/env.js';

/**
 * Classifies GPS freshness into LIVE, DELAYED, or OFFLINE.
 * @param {Date|string|null} gpsTimestamp
 * @param {Date} [now]
 * @returns {'LIVE'|'DELAYED'|'OFFLINE'}
 */
export function classifyGpsStatus(gpsTimestamp, now = new Date()) {
  if (!gpsTimestamp) return 'OFFLINE';
  const ageSeconds = (now.getTime() - new Date(gpsTimestamp).getTime()) / 1000;
  if (ageSeconds <= config.gps.liveThresholdSeconds) return 'LIVE';
  if (ageSeconds <= config.gps.delayedThresholdSeconds) return 'DELAYED';
  return 'OFFLINE';
}

/**
 * Converts a numeric heading (0-360) into a human-readable cardinal direction.
 * @param {number} heading
 * @returns {string}
 */
export function cardinalDirection(heading) {
  if (!Number.isFinite(heading)) return 'N';
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round((((heading % 360) + 360) % 360) / 45) % 8;
  return dirs[idx];
}

/**
 * Returns a Bengaluru urban traffic multiplier based on local time of day
 * when an explicit live traffic feed multiplier is not supplied.
 * @param {Date} [now]
 * @returns {number}
 */
export function getBengaluruTrafficMultiplier(now = new Date()) {
  // Convert to IST (+05:30)
  const istMinutes = (now.getUTCHours() * 60 + now.getUTCMinutes() + 330) % 1440;
  const istHour = istMinutes / 60;
  // Morning peak (8:30 - 11:00) & Evening peak (17:00 - 20:30)
  if ((istHour >= 8.5 && istHour <= 11.0) || (istHour >= 17.0 && istHour <= 20.5)) {
    return 1.35;
  }
  // Midday moderate traffic
  if (istHour > 11.0 && istHour < 17.0) {
    return 1.15;
  }
  // Late night / early morning free-flow
  return 1.0;
}

/**
 * Haversine distance in kilometers between two coordinates.
 * Used for snapping a bus to its nearest route segment, never as standalone ETA distance.
 */
export function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Computes bearing in degrees (0-360) from point 1 to point 2.
 */
export function computeBearing(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const toDeg = (r) => (r * 180) / Math.PI;
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Projects a bus coordinate onto the ordered stop sequence to estimate
 * continuous distance covered along the route.
 */
function snapBusToRoute(busLat, busLon, orderedStops) {
  let nearestIdx = 0;
  let minSnapDistKm = Infinity;
  for (let i = 0; i < orderedStops.length; i++) {
    const d = haversineKm(busLat, busLon, orderedStops[i].lat, orderedStops[i].lon);
    if (d < minSnapDistKm) {
      minSnapDistKm = d;
      nearestIdx = i;
    }
  }

  let coveredKm = Number(orderedStops[nearestIdx].distance_from_start_km || 0);
  let nextStopIdx = Math.min(nearestIdx + 1, orderedStops.length - 1);

  // Interpolate between nearestIdx and nextStopIdx when the bus is between stops
  if (nearestIdx < orderedStops.length - 1) {
    const a = orderedStops[nearestIdx];
    const b = orderedStops[nearestIdx + 1];
    const segLenKm = Math.max(0.05, haversineKm(a.lat, a.lon, b.lat, b.lon));
    const distFromA = haversineKm(busLat, busLon, a.lat, a.lon);
    const distFromB = haversineKm(busLat, busLon, b.lat, b.lon);
    if (distFromB < segLenKm && distFromA <= segLenKm) {
      const fraction = Math.min(0.95, Math.max(0, distFromA / segLenKm));
      const routeSegKm =
        Number(b.distance_from_start_km || 0) - Number(a.distance_from_start_km || 0);
      coveredKm = Number(a.distance_from_start_km || 0) + fraction * Math.max(0, routeSegKm);
    } else if (nearestIdx > 0 && distFromB > segLenKm) {
      // Bus may be approaching nearestIdx from previous stop
      const prev = orderedStops[nearestIdx - 1];
      const prevSegKm = Math.max(0.05, haversineKm(prev.lat, prev.lon, a.lat, a.lon));
      const distFromPrev = haversineKm(busLat, busLon, prev.lat, prev.lon);
      if (distFromPrev < prevSegKm) {
        nextStopIdx = nearestIdx;
        const routeSegKm =
          Number(a.distance_from_start_km || 0) - Number(prev.distance_from_start_km || 0);
        const fraction = Math.min(0.95, Math.max(0, distFromPrev / prevSegKm));
        coveredKm = Number(prev.distance_from_start_km || 0) + fraction * Math.max(0, routeSegKm);
      }
    }
  }

  return { nearestIdx, nextStopIdx, coveredKm };
}

/**
 * Computes route-aware ETA prediction using:
 * 1. Actual GPS coordinates snapped onto ordered route segments
 * 2. Remaining road-route distance along the ordered route stops
 * 3. Recent observed bus speed (blended with historical/urban baseline)
 * 4. Traffic conditions multiplier (explicit or Bengaluru time-of-day baseline)
 * 5. Historical travel-time data when available
 *
 * @param {Object} params
 * @param {number} params.busLat
 * @param {number} params.busLon
 * @param {number} params.observedSpeedKmh
 * @param {Array<{id: string, stop_name: string, stop_order: number, lat: number, lon: number, distance_from_start_km: number}>} params.stops
 * @param {number|null} [params.targetStopOrder] - defaults to final destination stop
 * @param {number|null} [params.trafficMultiplier=null] - >1 means slower due to traffic
 * @param {number|null} [params.historicalAvgSpeedKmh=null]
 * @param {Date} [params.now]
 */
export function predictRouteEta({
  busLat,
  busLon,
  observedSpeedKmh,
  stops,
  targetStopOrder = null,
  trafficMultiplier = null,
  historicalAvgSpeedKmh = null,
  now = new Date(),
}) {
  if (!Array.isArray(stops) || stops.length < 2) {
    return {
      etaMinutes: null,
      remainingDistanceKm: null,
      distanceToNextStopKm: null,
      remainingStopsCount: 0,
      nextStop: null,
      upcomingStops: [],
      routeProgressPercent: 0,
      isPrediction: true,
      predictionNote: 'Estimated arrival prediction, not a guarantee. Insufficient route stop data.',
    };
  }

  const ordered = [...stops].sort((a, b) => a.stop_order - b.stop_order);
  const totalDistanceKm = Number(ordered[ordered.length - 1].distance_from_start_km || 0);
  const { nextStopIdx, coveredKm } = snapBusToRoute(busLat, busLon, ordered);
  const nextStop = ordered[nextStopIdx];

  const effectiveTraffic =
    trafficMultiplier != null && Number.isFinite(trafficMultiplier) && trafficMultiplier > 0
      ? trafficMultiplier
      : getBengaluruTrafficMultiplier(now);

  // Effective speed blends recent observed speed with historical/urban baseline (18 km/h)
  const baselineSpeed =
    historicalAvgSpeedKmh && historicalAvgSpeedKmh > 0 ? historicalAvgSpeedKmh : 18;
  const cleanObserved =
    Number.isFinite(observedSpeedKmh) && observedSpeedKmh > 3 ? observedSpeedKmh : baselineSpeed;
  const blendedSpeedKmh = Math.max(
    6,
    (cleanObserved * 0.65 + baselineSpeed * 0.35) / effectiveTraffic
  );

  const targetStop =
    targetStopOrder != null
      ? ordered.find((s) => s.stop_order === targetStopOrder) || ordered[ordered.length - 1]
      : ordered[ordered.length - 1];

  const targetDistanceKm = Number(targetStop.distance_from_start_km || totalDistanceKm);
  const remainingDistanceKm = Math.max(0.1, Number((targetDistanceKm - coveredKm).toFixed(2)));
  const etaMinutes = Math.max(1, Math.round((remainingDistanceKm / blendedSpeedKmh) * 60));

  const nextStopDistKm = Number(nextStop.distance_from_start_km || 0);
  const distanceToNextStopKm = Math.max(0.05, Number((nextStopDistKm - coveredKm).toFixed(2)));

  const upcomingStops = ordered.slice(nextStopIdx).map((stop) => {
    const distRemaining = Math.max(
      0.05,
      Number((Number(stop.distance_from_start_km || 0) - coveredKm).toFixed(2))
    );
    const stopEtaMin = Math.max(1, Math.round((distRemaining / blendedSpeedKmh) * 60));
    const estArrival = new Date(now.getTime() + stopEtaMin * 60000).toISOString();
    return {
      stopId: stop.id,
      stopName: stop.stop_name,
      stopOrder: stop.stop_order,
      distanceKm: distRemaining,
      etaMinutes: stopEtaMin,
      estimatedArrivalTime: estArrival,
      isEstimate: true,
    };
  });

  const routeProgressPercent =
    totalDistanceKm > 0
      ? Math.min(100, Math.max(0, Math.round((coveredKm / totalDistanceKm) * 100)))
      : 0;

  return {
    etaMinutes,
    estimatedArrivalTime: new Date(now.getTime() + etaMinutes * 60000).toISOString(),
    remainingDistanceKm,
    distanceToNextStopKm,
    remainingStopsCount: upcomingStops.length,
    effectiveSpeedKmh: Number(blendedSpeedKmh.toFixed(1)),
    trafficMultiplier: Number(effectiveTraffic.toFixed(2)),
    nextStop: {
      id: nextStop.id,
      name: nextStop.stop_name,
      stopOrder: nextStop.stop_order,
      etaMinutes: upcomingStops[0]?.etaMinutes ?? etaMinutes,
      distanceKm: distanceToNextStopKm,
    },
    upcomingStops,
    routeProgressPercent,
    isPrediction: true,
    predictionNote: 'Estimated arrival prediction, not a guarantee.',
  };
}
