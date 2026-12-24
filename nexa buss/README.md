# NexaBus — Bengaluru's Smart Live Bus Tracker

NexaBus is a full-stack, production-oriented live bus tracking application for BMTC buses in Bengaluru, inspired by *Where Is My Train*.

## Project Structure

- `/mobile` — Flutter & Dart application (Android & iOS)
- `/backend` — Node.js, Express.js, WebSocket server, and ETA prediction engine
- `/admin` — Web-based Fleet & GPS Operations Admin Dashboard
- `/database` — PostgreSQL + PostGIS schema (`schema.sql`) and clearly labelled demo seed (`seed_demo.sql`)
- `/documentation` — API reference (`API.md`) and system architecture (`ARCHITECTURE.md`)

---

## Required API Keys & Services

Copy `.env.example` to `backend/.env` and configure:
1. **PostgreSQL + PostGIS** (`DATABASE_URL`)
2. **Firebase Admin & Client** (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, plus `google-services.json` for Android and `GoogleService-Info.plist` for iOS)
3. **Google Maps Platform** (`GOOGLE_MAPS_API_KEY`, Directions API, Places API)
4. **Transit Data Mode**:
   - `TRANSIT_DATA_MODE=DEMO` (default): Uses clearly labelled simulated Bengaluru buses for testing.
   - `TRANSIT_DATA_MODE=BMTC_OFFICIAL` or `GTFS_RT`: Requires authorized official BMTC API or GTFS-Realtime feed credentials.

---

## Setup Instructions

### 1. Database (PostgreSQL + PostGIS)
```bash
createdb nexabus
psql -d nexabus -f database/schema.sql
psql -d nexabus -f database/seed_demo.sql
```

### 2. Backend Server
```bash
cd backend
npm install
cp ../.env.example .env
npm run dev
```

### 3. Admin Dashboard
Serve `/admin` with any static web server (e.g., `npx serve admin`) and enter your backend URL and `ADMIN_API_KEY`.

### 4. Mobile App (Flutter)
```bash
cd mobile
flutter pub get
```
Set your Google Maps API key in `mobile/android/local.properties` (`GOOGLE_MAPS_API_KEY=...`) and `mobile/ios/Runner/AppDelegate.swift`.

Run tests:
```bash
# Backend tests
cd backend && npm test

# Flutter widget tests
cd mobile && flutter test
```

### 5. Android & iOS Builds
```bash
# Android APK / AAB
flutter build apk --release
flutter build appbundle --release

# iOS (requires macOS + Xcode)
flutter build ios --release
```

---

## Known Limitations & Data Notice
- **BMTC Live Data**: Official live BMTC GPS feeds are not publicly open without operator authorization. By default, NexaBus runs in clearly labelled **DEMO mode** using simulated buses.
- **ETA Predictions**: Arrival times are route-distance and speed-based predictions, not guarantees.
- **Logo Asset**: A custom vector `NexaBusPinLogo` widget is built into Flutter; if you wish to use a specific raster logo, add it to `mobile/assets/images/` and register it in `pubspec.yaml`.
