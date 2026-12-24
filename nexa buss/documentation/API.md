# NexaBus REST & WebSocket API Documentation

Base URL: `http://localhost:8080/api/v1`

## Authentication
- Passenger endpoints use `Authorization: Bearer <Firebase_ID_Token>`.
- Administrator endpoints require either an authenticated admin Firebase user or `x-admin-api-key: <ADMIN_API_KEY>`.
- GPS device ingestion requires `x-device-imei` and `x-device-token`.

## Key Endpoints

### Health
- `GET /health` — Returns service health, transit mode (`DEMO` | `GTFS_RT` | `BMTC_OFFICIAL`), and PostGIS status.

### Live Tracking & WebSocket
- `GET /api/v1/live/buses` — Returns live bus positions, GPS freshness (`LIVE` | `DELAYED` | `OFFLINE`), speed, heading, and ETA predictions.
- `WS /ws/live` — Subscribe with `{ "type": "SUBSCRIBE_ALL" }`, `{ "type": "SUBSCRIBE_ROUTE", "routeId": "<uuid>" }`, or `{ "type": "SUBSCRIBE_BUS", "busId": "<uuid>" }`.

### Search & Routes
- `GET /api/v1/buses/search?q=500` — Search by fleet number, registration, or route number.
- `GET /api/v1/buses/:id` — Bus details + route-aware ETA prediction.
- `GET /api/v1/routes/search?q=Whitefield&origin=Majestic&destination=Whitefield` — Search routes by number, origin, destination, or stop.
- `GET /api/v1/routes/:id` — Route metadata, GeoJSON polyline, ordered stops, and live buses.
- `GET /api/v1/routes/:id/stops` — Ordered stops for a route.

### Bus Stops & Live Arrival Board
- `GET /api/v1/stops/search?q=majstic` — Typo-tolerant fuzzy stop search + popular Bengaluru destinations.
- `GET /api/v1/stops/:id?lat=12.97&lng=77.59` — Stop details, available routes, nearby stops, and distance from user.
- `GET /api/v1/stops/:id/arrivals` — Live Arrival Board sorted by expected arrival time, distinguishing scheduled times from live predictions, with operating status (`RUNNING`, `DELAYED`, `APPROACHING`, `OUT_OF_SERVICE`).

### Journey Planner
- `GET /api/v1/journey/plan?from=Hebbal&to=Whitefield&sort=fastest&includeMetro=true&lat=12.97&lng=77.59` — Returns direct bus, 1-transfer bus, and Bus + Metro options (when `includeMetro=true`), sorted by `fastest` or `shortest`.

### Bus Passes, Tickets, Metro & Sandbox Wallet
- `GET /api/v1/passes/catalog`, `GET /api/v1/passes/me`, `GET /api/v1/passes/history`, `POST /api/v1/passes/renew` — Ordinary, Express, Vajra Gold, Vayu Vajra, NICE Road, and Student demo passes.
- `GET /api/v1/tickets/estimate?routeId=...&fromStopId=...&toStopId=...&passengerCount=2`, `POST /api/v1/tickets/book`, `GET /api/v1/tickets/history` — Multi-passenger demo QR ticketing.
- `GET /api/v1/metro/overview`, `GET /api/v1/metro/plan`, `POST /api/v1/metro/tickets/book` — Simulated Namma Metro lines, interchange stations, and Demo Metro QR tickets.
- `GET /api/v1/wallet/me`, `POST /api/v1/wallet/add-money`, `POST /api/v1/wallet/pay`, `POST /api/v1/wallet/refund/:id` — Payment gateway sandbox wallet, UPI top-up, receipts, and refunds.
- `GET /api/v1/live/simulation`, `POST /api/v1/live/simulation` — Pause, resume, and playback speed controls for DEMO mode.

### Nearby (PostGIS)
- `GET /api/v1/nearby/stops?lat=12.9716&lng=77.5946&radiusMeters=2000`
- `GET /api/v1/nearby/buses?lat=12.9716&lng=77.5946&radiusMeters=2000`

### GPS Device Ingestion
- `POST /api/v1/gps/ingest`
  Body: `{ "busId": "<uuid>", "latitude": 12.9716, "longitude": 77.5946, "speed": 26.4, "heading": 90, "gpsTimestamp": "2026-12-21T10:00:00Z" }`

### Favourites & Notifications
- `GET /api/v1/favourites`, `POST /api/v1/favourites`, `DELETE /api/v1/favourites/:id`
- `GET /api/v1/notifications`, `PATCH /api/v1/notifications/:id/read`

### Admin
- `GET /api/v1/admin/status`
- `POST /api/v1/admin/buses`
- `POST /api/v1/admin/routes`
- `POST /api/v1/admin/stops`
- `POST /api/v1/admin/gps-devices`


---

## Advanced Upgrade Endpoints (QR, Ticketing, Driver, Profile, Admin)

- `GET /api/v1/passes/me` — Get or auto-issue passenger's Digital Bus Pass + signed QR SVG
- `POST /api/v1/passes/renew` — Renew bus pass and rotate QR nonce
- `GET /api/v1/tickets/estimate` — Calculate estimated ticket fare
- `POST /api/v1/tickets/book` — Book digital ticket (`DEMO_PAYMENT`) with signed QR SVG
- `GET /api/v1/tickets/history` — Passenger ticket history
- `POST /api/v1/qr/validate` — Driver/Admin-only QR token or manual ID validation
- `GET /api/v1/qr/history` — Driver/Admin-only QR scan history
- `GET /api/v1/driver/dashboard` — Driver assigned bus, route, stops, scans & reports
- `POST /api/v1/driver/status` — Update bus service status & passenger occupancy
- `POST /api/v1/driver/report` — Report delay/breakdown and dispatch passenger alerts
- `GET / PATCH /api/v1/profile` — Passenger profile & settings
- `GET /api/v1/profile/journey-history` — Combined ticket & pass boarding history
- `GET /api/v1/admin/stats`, `PATCH /buses/:id`, `PATCH /routes/:id`, `GET/PATCH/DELETE /stops/:id`, `GET/PATCH /users/:id`, `GET/POST/PATCH /drivers`, `GET/POST/PATCH /passes`, `GET /qr-scans`, `GET/PATCH /tickets`, `GET/PATCH /reports`
