import {
  broadcastBusArrival,
  broadcastBusUpdate,
  broadcastRouteUpdate,
} from '../services/wsService.js';
import {
  cardinalDirection,
  computeBearing,
  predictRouteEta,
} from '../services/etaService.js';
import { classifyCapacity } from '../services/capacityService.js';

/**
 * Clearly labelled DEMO Transit Provider.
 * Simulates smooth bus movement along sample Bengaluru corridors ONLY when TRANSIT_DATA_MODE=DEMO.
 * Never represents genuine live BMTC GPS telemetry.
 */
export class DemoTransitProvider {
  constructor() {
    this.mode = 'DEMO';
    this.isSimulated = true;
    this.timer = null;
    this.isPaused = false;
    this.speedMultiplier = 1;
    this.subStepsPerSegment = 8;
    this.vehicles = [
      {
        busId: '33333333-3333-3333-3333-333333330001',
        fleetNumber: 'DEMO-BMTC-500D-1',
        registrationNumber: 'KA-01-DEMO-5001',
        routeId: '11111111-1111-1111-1111-111111111101',
        routeNumber: '500-D',
        routeName: 'Hebbal to Silk Board (Demo)',
        originName: 'Hebbal',
        destinationName: 'Central Silk Board',
        vehicleType: 'Vajra AC',
        capacity: 42,
        occupancyCount: 14,
        serviceStatus: 'ON_TIME',
        speedKmh: 24.5,
        heading: 165,
        progressIndex: 0,
        subStep: 0,
        waypoints: [
          { lat: 13.0358, lon: 77.5913, stopName: 'Hebbal', order: 1, distKm: 0 },
          { lat: 13.0160, lon: 77.6387, stopName: 'Nagawara', order: 2, distKm: 5.2 },
          { lat: 12.9915, lon: 77.6648, stopName: 'KR Puram', order: 3, distKm: 9.8 },
          { lat: 12.9592, lon: 77.6974, stopName: 'Marathahalli Bridge', order: 4, distKm: 15.2 },
          { lat: 12.9279, lon: 77.6512, stopName: 'HSR Layout Agara', order: 5, distKm: 20.9 },
          { lat: 12.9177, lon: 77.6229, stopName: 'Central Silk Board', order: 6, distKm: 24.5 },
        ],
      },
      {
        busId: '33333333-3333-3333-3333-333333330002',
        fleetNumber: 'DEMO-BMTC-335E-1',
        registrationNumber: 'KA-01-DEMO-3351',
        routeId: '11111111-1111-1111-1111-111111111102',
        routeNumber: '335-E',
        routeName: 'Majestic to Whitefield (Demo)',
        originName: 'Kempegowda Bus Station (Majestic)',
        destinationName: 'Whitefield TTMC',
        vehicleType: 'Vajra AC',
        capacity: 42,
        occupancyCount: 34,
        serviceStatus: 'ON_TIME',
        speedKmh: 21.0,
        heading: 92,
        progressIndex: 1,
        subStep: 2,
        waypoints: [
          { lat: 12.9778, lon: 77.5713, stopName: 'Kempegowda Bus Station (Majestic)', order: 1, distKm: 0 },
          { lat: 12.9716, lon: 77.5946, stopName: 'MG Road', order: 2, distKm: 3.1 },
          { lat: 12.9784, lon: 77.6408, stopName: 'Indiranagar', order: 3, distKm: 8.4 },
          { lat: 12.9592, lon: 77.6974, stopName: 'Marathahalli Bridge', order: 4, distKm: 15.1 },
          { lat: 12.9698, lon: 77.7499, stopName: 'Whitefield TTMC', order: 5, distKm: 21.8 },
        ],
      },
      {
        busId: '33333333-3333-3333-3333-333333330003',
        fleetNumber: 'DEMO-BMTC-500D-2',
        registrationNumber: 'KA-01-DEMO-5002',
        routeId: '11111111-1111-1111-1111-111111111101',
        routeNumber: '500-D',
        routeName: 'Hebbal to Silk Board (Demo)',
        originName: 'Hebbal',
        destinationName: 'Central Silk Board',
        vehicleType: 'Vajra AC',
        capacity: 45,
        occupancyCount: 44,
        serviceStatus: 'DELAYED',
        speedKmh: 26.2,
        heading: 188,
        progressIndex: 3,
        subStep: 0,
        waypoints: [
          { lat: 13.0358, lon: 77.5913, stopName: 'Hebbal', order: 1, distKm: 0 },
          { lat: 13.0160, lon: 77.6387, stopName: 'Nagawara', order: 2, distKm: 5.2 },
          { lat: 12.9915, lon: 77.6648, stopName: 'KR Puram', order: 3, distKm: 9.8 },
          { lat: 12.9592, lon: 77.6974, stopName: 'Marathahalli Bridge', order: 4, distKm: 15.2 },
          { lat: 12.9279, lon: 77.6512, stopName: 'HSR Layout Agara', order: 5, distKm: 20.9 },
          { lat: 12.9177, lon: 77.6229, stopName: 'Central Silk Board', order: 6, distKm: 24.5 },
        ],
      },
    ];
  }

  _currentCoordinates(v) {
    const startWp = v.waypoints[v.progressIndex];
    const nextIdx = (v.progressIndex + 1) % v.waypoints.length;
    const endWp = v.waypoints[nextIdx];
    const t = v.subStep / this.subStepsPerSegment;
    const lat = startWp.lat + (endWp.lat - startWp.lat) * t;
    const lon = startWp.lon + (endWp.lon - startWp.lon) * t;
    const heading = computeBearing(startWp.lat, startWp.lon, endWp.lat, endWp.lon);
    return { lat, lon, heading, currentWp: startWp, nextWp: endWp };
  }

  getLiveVehicles() {
    const now = new Date().toISOString();
    return this.vehicles.map((v) => {
      const { lat, lon, heading } = this._currentCoordinates(v);
      const stops = v.waypoints.map((w, idx) => ({
        id: `demo-stop-${v.routeNumber}-${idx + 1}`,
        stop_name: w.stopName,
        stop_order: w.order,
        lat: w.lat,
        lon: w.lon,
        distance_from_start_km: w.distKm,
      }));
      const eta = predictRouteEta({
        busLat: lat,
        busLon: lon,
        observedSpeedKmh: v.speedKmh,
        stops,
      });

      return {
        busId: v.busId,
        fleetNumber: v.fleetNumber,
        registrationNumber: v.registrationNumber,
        routeId: v.routeId,
        routeNumber: v.routeNumber,
        routeName: v.routeName,
        originName: v.originName,
        destinationName: v.destinationName,
        vehicleType: v.vehicleType,
        capacity: v.capacity || 45,
        occupancyCount: v.occupancyCount ?? 15,
        capacityInfo: classifyCapacity(v.occupancyCount ?? 15, v.capacity || 45),
        serviceStatus: v.serviceStatus || 'ON_TIME',
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lon.toFixed(6)),
        speedKmh: v.speedKmh,
        heading: Number(heading.toFixed(1)),
        directionLabel: cardinalDirection(heading),
        gpsTimestamp: now,
        status: 'LIVE',
        isDemo: true,
        dataSource: 'DEMO_SIMULATION',
        ...eta,
      };
    });
  }

  start(intervalMs = 2500) {
    if (this.timer) return;
    this.baseIntervalMs = intervalMs;
    this.timer = setInterval(() => {
      if (this.isPaused) return;
      const steps = Math.max(1, Math.round(this.speedMultiplier));
      for (const v of this.vehicles) {
        for (let s = 0; s < steps; s++) {
          v.subStep += 1;
          if (v.subStep >= this.subStepsPerSegment) {
            v.subStep = 0;
            v.progressIndex = (v.progressIndex + 1) % v.waypoints.length;
          }
        }
        v.speedKmh = Number((18 + Math.random() * 14).toFixed(1));
      }

      for (const update of this.getLiveVehicles()) {
        broadcastBusUpdate(update);

        if (update.nextStop && update.distanceToNextStopKm != null && update.distanceToNextStopKm <= 0.35) {
          broadcastBusArrival({
            busId: update.busId,
            routeId: update.routeId,
            routeNumber: update.routeNumber,
            fleetNumber: update.fleetNumber,
            stop: update.nextStop,
            etaMinutes: update.nextStop.etaMinutes,
            isDemo: true,
          });
        }
      }

      broadcastRouteUpdate({
        mode: 'DEMO',
        isSimulated: true,
        activeVehicleCount: this.vehicles.length,
      });
    }, intervalMs);
  }

  pause() {
    this.isPaused = true;
  }

  resume() {
    this.isPaused = false;
  }

  setSpeedMultiplier(multiplier) {
    this.speedMultiplier = Math.min(5, Math.max(1, Number(multiplier) || 1));
  }

  getSimulationState() {
    return {
      isSimulated: true,
      isPaused: this.isPaused,
      speedMultiplier: this.speedMultiplier,
    };
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
