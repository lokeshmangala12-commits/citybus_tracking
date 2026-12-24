import { WebSocketServer } from 'ws';
import { config } from '../config/env.js';
import { query } from '../config/db.js';
import { classifyGpsStatus } from './etaService.js';

let wss = null;
let staleTimer = null;
const subscriptions = new Map(); // ws -> { routes: Set<string>, buses: Set<string>, all: boolean }
const lastKnownStatus = new Map(); // busId -> 'LIVE' | 'DELAYED' | 'OFFLINE'

export function initWebSocketServer(httpServer, { getProvider } = {}) {
  wss = new WebSocketServer({ server: httpServer, path: config.wsPath });

  wss.on('connection', (ws) => {
    subscriptions.set(ws, { routes: new Set(), buses: new Set(), all: false });

    const provider = getProvider ? getProvider() : null;
    ws.send(
      JSON.stringify({
        type: 'CONNECTED',
        mode: provider?.mode || config.transit.mode,
        isSimulated: provider ? Boolean(provider.isSimulated) : config.transit.mode === 'DEMO',
        timestamp: new Date().toISOString(),
      })
    );

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        const sub = subscriptions.get(ws);
        if (!sub) return;

        if (msg.type === 'SUBSCRIBE_ALL') {
          sub.all = true;
        } else if (msg.type === 'SUBSCRIBE_ROUTE' && msg.routeId) {
          sub.routes.add(String(msg.routeId));
        } else if (msg.type === 'UNSUBSCRIBE_ROUTE' && msg.routeId) {
          sub.routes.delete(String(msg.routeId));
        } else if (msg.type === 'SUBSCRIBE_BUS' && msg.busId) {
          sub.buses.add(String(msg.busId));
        } else if (msg.type === 'UNSUBSCRIBE_BUS' && msg.busId) {
          sub.buses.delete(String(msg.busId));
        } else if (msg.type === 'PING') {
          ws.send(JSON.stringify({ type: 'PONG', timestamp: new Date().toISOString() }));
        }
      } catch {
        ws.send(JSON.stringify({ type: 'ERROR', message: 'Invalid JSON message' }));
      }
    });

    ws.on('close', () => {
      subscriptions.delete(ws);
    });
  });

  return wss;
}

function sendToMatchingSubscribers(eventType, payload, { broadcastGlobal = false } = {}) {
  if (!wss) return;
  const serialized = JSON.stringify({
    type: eventType,
    data: payload,
    timestamp: new Date().toISOString(),
  });

  for (const [ws, sub] of subscriptions.entries()) {
    if (ws.readyState !== 1) continue;
    const matches =
      broadcastGlobal ||
      sub.all ||
      (payload?.routeId && sub.routes.has(String(payload.routeId))) ||
      (payload?.busId && sub.buses.has(String(payload.busId)));

    if (matches) {
      ws.send(serialized);
    }
  }
}

export function broadcastEvent(eventType, payload, options = {}) {
  sendToMatchingSubscribers(eventType, payload, options);
}

/**
 * Broadcasts a validated bus GPS update (`bus:location`) and emits
 * `bus:status` if the vehicle's LIVE/DELAYED/OFFLINE status changed.
 */
export function broadcastBusUpdate(payload) {
  if (!payload || !payload.busId) return;

  sendToMatchingSubscribers('bus:location', payload);

  const prevStatus = lastKnownStatus.get(payload.busId);
  if (payload.status && payload.status !== prevStatus) {
    lastKnownStatus.set(payload.busId, payload.status);
    if (payload.status === 'OFFLINE') {
      sendToMatchingSubscribers('bus:offline', {
        busId: payload.busId,
        routeId: payload.routeId,
        fleetNumber: payload.fleetNumber,
        status: 'OFFLINE',
        lastGpsTimestamp: payload.gpsTimestamp,
      });
    } else {
      sendToMatchingSubscribers('bus:status', {
        busId: payload.busId,
        routeId: payload.routeId,
        fleetNumber: payload.fleetNumber,
        status: payload.status,
        previousStatus: prevStatus || null,
        gpsTimestamp: payload.gpsTimestamp,
      });
    }
  }
}

export function broadcastBusArrival(payload) {
  sendToMatchingSubscribers('bus:arrival', payload);
}

export function broadcastRouteUpdate(payload) {
  sendToMatchingSubscribers('route:update', payload);
}

export function broadcastProviderMode(mode, isSimulated) {
  sendToMatchingSubscribers(
    'provider:mode',
    { mode, isSimulated: Boolean(isSimulated) },
    { broadcastGlobal: true }
  );
}

/**
 * Periodically checks latest GPS timestamps in PostgreSQL when running in
 * non-DEMO mode and broadcasts `bus:status` (DELAYED) or `bus:offline` (OFFLINE)
 * when vehicles stop reporting.
 */
export function startStaleLocationDetector({ getProvider, intervalMs = 15000 } = {}) {
  if (staleTimer) clearInterval(staleTimer);

  staleTimer = setInterval(async () => {
    const provider = getProvider ? getProvider() : null;
    if (provider?.mode === 'DEMO') return;

    try {
      const result = await query(
        `SELECT b.id AS "busId", b.fleet_number AS "fleetNumber", b.route_id AS "routeId",
                bl.gps_timestamp AS "gpsTimestamp"
         FROM buses b
         JOIN bus_locations bl ON bl.bus_id = b.id AND bl.is_latest = TRUE
         WHERE b.is_active = TRUE`
      );

      const now = new Date();
      for (const row of result.rows) {
        const currentStatus = classifyGpsStatus(row.gpsTimestamp, now);
        const prevStatus = lastKnownStatus.get(row.busId);
        if (currentStatus !== prevStatus) {
          lastKnownStatus.set(row.busId, currentStatus);
          if (currentStatus === 'OFFLINE') {
            sendToMatchingSubscribers('bus:offline', {
              busId: row.busId,
              routeId: row.routeId,
              fleetNumber: row.fleetNumber,
              status: 'OFFLINE',
              lastGpsTimestamp: row.gpsTimestamp,
            });
          } else if (currentStatus === 'DELAYED') {
            sendToMatchingSubscribers('bus:status', {
              busId: row.busId,
              routeId: row.routeId,
              fleetNumber: row.fleetNumber,
              status: 'DELAYED',
              previousStatus: prevStatus || null,
              gpsTimestamp: row.gpsTimestamp,
            });
          }
        }
      }
    } catch {
      // Database may be unavailable in standalone/offline test environments
    }
  }, intervalMs);

  return staleTimer;
}

export function stopStaleLocationDetector() {
  if (staleTimer) {
    clearInterval(staleTimer);
    staleTimer = null;
  }
}
