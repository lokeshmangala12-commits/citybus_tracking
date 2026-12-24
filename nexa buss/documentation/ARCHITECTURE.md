# NexaBus Architecture

## 1. Real-Time Location Pipeline
1. **Authorized GPS Devices / Official BMTC Feed** send coordinates (`busId`, `latitude`, `longitude`, `speed`, `heading`, `gpsTimestamp`) to `POST /api/v1/gps/ingest` or via the `GtfsTransitProvider`.
2. **Validation & Freshness Gate** rejects stale (> `GPS_STALE_REJECT_SECONDS`), future, or out-of-bounds coordinates.
3. **PostGIS Storage** updates `bus_locations` (`is_latest = TRUE` with GIST spatial index) for fast `ST_DWithin` nearby queries.
4. **WebSocket Fan-Out** (`wsService.js`) broadcasts `BUS_LOCATION_UPDATE` events to subscribed Flutter clients.

## 2. Route-Aware ETA Prediction (`etaService.js`)
- Snaps the bus to its nearest ordered stop along the route.
- Computes remaining route distance from `distance_from_start_km` (never straight-line distance alone).
- Blends recent observed GPS speed with urban corridor baseline & traffic multiplier.
- Explicitly tags all outputs with `isPrediction: true` and `predictionNote: "Estimated arrival prediction, not a guarantee."`.

## 3. Modular BMTC Data Provider
- `TRANSIT_DATA_MODE=DEMO` runs `DemoTransitProvider` (clearly labelled simulated data for testing).
- `TRANSIT_DATA_MODE=GTFS_RT` or `BMTC_OFFICIAL` routes through `GtfsTransitProvider`, which requires authorized official BMTC API credentials or GTFS-Realtime feed URLs in `.env`.
