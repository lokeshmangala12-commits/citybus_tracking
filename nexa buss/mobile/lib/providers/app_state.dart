import 'dart:async';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:connectivity_plus/connectivity_plus.dart';
import '../models/bus_models.dart';
import '../services/api_service.dart';
import '../services/ws_service.dart';
import '../services/location_service.dart';

class AppState extends ChangeNotifier {
  final ApiService api;
  final LiveWebSocketService ws;
  final LocationService locationService;

  bool isAuthenticated = false;
  String userName = 'Bengaluru Commuter';
  String userEmail = '';
  bool isOffline = false;
  bool isLoading = false;
  String? errorMessage;
  bool isDemoMode = true;
  String transitMode = 'DEMO';
  bool wsConnected = false;

  LocationResult currentLocation = const LocationResult(
    latitude: LocationService.defaultLat,
    longitude: LocationService.defaultLng,
    label: 'Bengaluru, Karnataka',
    hasPermission: false,
  );

  final Map<String, LiveBus> _liveBusesById = {};
  final Map<String, List<RouteStopModel>> stopsByRouteId = {};
  List<BusRouteModel> routes = [];
  List<String> recentSearches = ['500-D', '335-E', 'Majestic to Whitefield'];
  final Set<String> favouriteRouteIds = {'11111111-1111-1111-1111-111111111101'};
  final Set<String> favouriteStopIds = {'demo-500d-1'};
  List<Map<String, dynamic>> nearbyStops = [];

  String? selectedBusId;
  String? trackedBusId;
  String? selectedRouteId;
  List<RouteStopModel> selectedRouteStops = [];
  bool liveOnlyFilter = false;
  bool showNearbyStops = false;
  String? routeFilterNumber;
  LiveJourneySession? activeJourney;

  StreamSubscription<LiveBus>? _wsSub;
  StreamSubscription<BusStatusEvent>? _wsStatusSub;
  StreamSubscription<ProviderModeEvent>? _wsModeSub;
  StreamSubscription<bool>? _wsConnSub;
  StreamSubscription<List<ConnectivityResult>>? _connSub;

  AppState({
    ApiService? api,
    LiveWebSocketService? ws,
    LocationService? locationService,
  })  : api = api ?? ApiService(),
        ws = ws ?? LiveWebSocketService(),
        locationService = locationService ?? LocationService() {
    _seedOfflineDemoFallback();
  }

  List<LiveBus> get liveBuses {
    Iterable<LiveBus> list = _liveBusesById.values;
    if (liveOnlyFilter) {
      list = list.where((b) => b.status == GpsStatus.live);
    }
    if (routeFilterNumber != null && routeFilterNumber!.isNotEmpty) {
      final q = routeFilterNumber!.toLowerCase();
      list = list.where((b) => b.routeNumber.toLowerCase().contains(q));
    }
    return list.toList();
  }

  List<RouteStopModel> get allStops {
    final seen = <String>{};
    final out = <RouteStopModel>[];
    for (final list in stopsByRouteId.values) {
      for (final s in list) {
        if (seen.add(s.id)) out.add(s);
      }
    }
    return out;
  }

  LiveBus? get selectedBus =>
      selectedBusId != null ? _liveBusesById[selectedBusId] : null;

  bool get hasFreshLiveGps =>
      _liveBusesById.values.any((b) => b.status == GpsStatus.live);

  Future<void> initialize() async {
    _connSub = Connectivity().onConnectivityChanged.listen((results) {
      final nowOffline = results.contains(ConnectivityResult.none);
      if (isOffline != nowOffline) {
        isOffline = nowOffline;
        if (!isOffline && !ws.isConnected) {
          ws.connectAndSubscribeAll();
        }
        notifyListeners();
      }
    });

    currentLocation = await locationService.getCurrentLocation();
    ws.connectAndSubscribeAll();

    _wsConnSub = ws.connectionChanges.listen((connected) {
      wsConnected = connected;
      notifyListeners();
    });

    _wsSub = ws.busUpdates.listen((bus) {
      _liveBusesById[bus.busId] = bus;
      notifyListeners();
    });

    _wsStatusSub = ws.statusUpdates.listen((event) {
      final existing = _liveBusesById[event.busId];
      if (existing != null) {
        _liveBusesById[event.busId] = existing.copyWith(
          status: event.status,
          gpsTimestamp: event.gpsTimestamp,
        );
        notifyListeners();
      }
    });

    _wsModeSub = ws.providerModeUpdates.listen((event) {
      transitMode = event.mode;
      isDemoMode = event.isSimulated;
      _liveBusesById.clear();
      refreshData();
    });

    await refreshData();
  }

  Future<void> refreshData() async {
    isLoading = true;
    errorMessage = null;
    notifyListeners();

    try {
      final meta = await api.fetchLiveBusesWithMeta();
      transitMode = meta.mode;
      isDemoMode = meta.isSimulated;
      for (final b in meta.buses) {
        _liveBusesById[b.busId] = b;
      }
      routes = await api.searchRoutes('');
      nearbyStops = await api.fetchNearbyStops(
        currentLocation.latitude,
        currentLocation.longitude,
      );
      for (final r in routes.take(6)) {
        await loadRouteStops(r.id, routeNumberHint: r.routeNumber);
      }
    } catch (_) {
      errorMessage = 'Could not reach NexaBus server. Check backend URL or network.';
      _seedOfflineDemoFallback();
    } finally {
      isLoading = false;
      notifyListeners();
    }
  }

  Future<void> selectBusAndLoadRoute(LiveBus bus) async {
    selectedBusId = bus.busId;
    selectedRouteId = bus.routeId;
    notifyListeners();

    if (bus.routeId != null && bus.routeId!.isNotEmpty) {
      ws.subscribeRoute(bus.routeId!);
      await loadRouteStops(bus.routeId!, routeNumberHint: bus.routeNumber);
    }
  }

  Future<void> loadRouteStops(String routeId, {String? routeNumberHint}) async {
    if (stopsByRouteId.containsKey(routeId) && stopsByRouteId[routeId]!.isNotEmpty) {
      if (selectedRouteId == routeId) {
        selectedRouteStops = stopsByRouteId[routeId]!;
        notifyListeners();
      }
      return;
    }

    try {
      final details = await api.fetchRouteDetails(routeId);
      final rawStops = (details['stops'] as List?) ?? [];
      final parsed = rawStops
          .map((e) => RouteStopModel.fromJson(e as Map<String, dynamic>))
          .toList()
        ..sort((a, b) => a.stopOrder.compareTo(b.stopOrder));
      if (parsed.isNotEmpty) {
        stopsByRouteId[routeId] = parsed;
        if (selectedRouteId == routeId) {
          selectedRouteStops = parsed;
        }
        notifyListeners();
        return;
      }
    } catch (_) {
      // Fall through to demo-only route geometry fallback if in DEMO mode
    }

    if (isDemoMode) {
      final demoStops = _demoStopsForRoute(routeId, routeNumberHint);
      if (demoStops.isNotEmpty) {
        stopsByRouteId[routeId] = demoStops;
        if (selectedRouteId == routeId) {
          selectedRouteStops = demoStops;
        }
        notifyListeners();
      }
    }
  }

  void toggleTrackBus(String busId) {
    if (trackedBusId == busId) {
      trackedBusId = null;
    } else {
      trackedBusId = busId;
      ws.subscribeBus(busId);
    }
    notifyListeners();
  }

  void toggleLiveOnlyFilter() {
    liveOnlyFilter = !liveOnlyFilter;
    notifyListeners();
  }

  void toggleShowNearbyStops() {
    showNearbyStops = !showNearbyStops;
    notifyListeners();
  }

  void setRouteFilter(String? routeNumber) {
    routeFilterNumber = (routeNumber == null || routeNumber.trim().isEmpty)
        ? null
        : routeNumber.trim();
    notifyListeners();
  }

  void clearFilters() {
    liveOnlyFilter = false;
    routeFilterNumber = null;
    notifyListeners();
  }

  double distanceMetersBetween(double lat1, double lon1, double lat2, double lon2) {
    const r = 6371000.0;
    final dLat = (lat2 - lat1) * math.pi / 180;
    final dLon = (lon2 - lon1) * math.pi / 180;
    final a = math.sin(dLat / 2) * math.sin(dLat / 2) +
        math.cos(lat1 * math.pi / 180) *
            math.cos(lat2 * math.pi / 180) *
            math.sin(dLon / 2) *
            math.sin(dLon / 2);
    return r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a));
  }

  bool fuzzyMatch(String query, String candidate) {
    final q = query.trim().toLowerCase();
    final c = candidate.trim().toLowerCase();
    if (q.isEmpty) return true;
    if (c.contains(q)) return true;
    final dist = _levenshtein(q, c);
    return dist <= (q.length <= 4 ? 1 : 2);
  }

  int _levenshtein(String a, String b) {
    final m = a.length;
    final n = b.length;
    if (m == 0) return n;
    if (n == 0) return m;
    final dp = List.generate(m + 1, (_) => List<int>.filled(n + 1, 0));
    for (int i = 0; i <= m; i++) dp[i][0] = i;
    for (int j = 0; j <= n; j++) dp[0][j] = j;
    for (int i = 1; i <= m; i++) {
      for (int j = 1; j <= n; j++) {
        final cost = a[i - 1] == b[j - 1] ? 0 : 1;
        dp[i][j] = math.min(
          math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1),
          dp[i - 1][j - 1] + cost,
        );
      }
    }
    return dp[m][n];
  }

  Future<List<JourneyOption>> planJourney(String from, String to) async {
    try {
      final options = await api.fetchJourneyPlan(
        from,
        to,
        lat: currentLocation.latitude,
        lng: currentLocation.longitude,
      );
      if (options.isNotEmpty) return options;
    } catch (_) {
      // Fallback to local route graph when offline/demo
    }

    final options = <JourneyOption>[];
    for (final route in routes) {
      final stops = stopsByRouteId[route.id] ?? [];
      final fromIdx = stops.indexWhere((s) => fuzzyMatch(from, s.stopName));
      final toIdx = stops.indexWhere((s) => fuzzyMatch(to, s.stopName));
      if (fromIdx != -1 && toIdx != -1 && toIdx > fromIdx) {
        final distKm = (stops[toIdx].distanceFromStartKm - stops[fromIdx].distanceFromStartKm)
            .clamp(0.5, 100.0);
        options.add(JourneyOption(
          type: 'DIRECT',
          label: 'Direct Bus • ${route.routeNumber}',
          totalDistanceKm: double.parse(distKm.toStringAsFixed(1)),
          estimatedDurationMin: math.max(5, (distKm / 18 * 60).round()),
          walkingDistanceMeters: 180,
          totalStops: toIdx - fromIdx,
          transfers: 0,
          transferLocations: const [],
          legs: [
            JourneyLeg(
              mode: 'BUS',
              routeNumber: route.routeNumber,
              fromStop: stops[fromIdx].stopName,
              toStop: stops[toIdx].stopName,
              stopsCount: toIdx - fromIdx,
            ),
          ],
          fare: null,
          fareNote: 'Fare unavailable without verified tariff data.',
        ));
      }
    }
    return options;
  }

  void startLiveJourney(BusRouteModel route, RouteStopModel destinationStop) {
    activeJourney = LiveJourneySession(
      route: route,
      destinationStop: destinationStop,
      startedAt: DateTime.now(),
    );
    ws.subscribeRoute(route.id);
    notifyListeners();
  }

  void stopLiveJourney() {
    activeJourney = null;
    notifyListeners();
  }

  List<RouteStopModel> _demoStopsForRoute(String routeId, String? routeNumber) {
    if (routeId == '11111111-1111-1111-1111-111111111101' ||
        (routeNumber ?? '').toUpperCase() == '500-D') {
      return const [
        RouteStopModel(id: 'demo-500d-1', stopCode: 'HBL', stopName: 'Hebbal', stopOrder: 1, latitude: 13.0358, longitude: 77.5913, distanceFromStartKm: 0, isMajorHub: true),
        RouteStopModel(id: 'demo-500d-2', stopCode: 'NGW', stopName: 'Nagawara', stopOrder: 2, latitude: 13.0160, longitude: 77.6387, distanceFromStartKm: 5.2),
        RouteStopModel(id: 'demo-500d-3', stopCode: 'KRP', stopName: 'KR Puram', stopOrder: 3, latitude: 12.9915, longitude: 77.6648, distanceFromStartKm: 9.8, isMajorHub: true),
        RouteStopModel(id: 'demo-500d-4', stopCode: 'MTH', stopName: 'Marathahalli Bridge', stopOrder: 4, latitude: 12.9592, longitude: 77.6974, distanceFromStartKm: 15.2, isMajorHub: true),
        RouteStopModel(id: 'demo-500d-5', stopCode: 'HSR', stopName: 'HSR Layout Agara', stopOrder: 5, latitude: 12.9279, longitude: 77.6512, distanceFromStartKm: 20.9),
        RouteStopModel(id: 'demo-500d-6', stopCode: 'CSB', stopName: 'Central Silk Board', stopOrder: 6, latitude: 12.9177, longitude: 77.6229, distanceFromStartKm: 24.5, isMajorHub: true),
      ];
    }
    if (routeId == '11111111-1111-1111-1111-111111111102' ||
        (routeNumber ?? '').toUpperCase() == '335-E') {
      return const [
        RouteStopModel(id: 'demo-335e-1', stopCode: 'KBS', stopName: 'Kempegowda Bus Station (Majestic)', stopOrder: 1, latitude: 12.9778, longitude: 77.5713, distanceFromStartKm: 0, isMajorHub: true),
        RouteStopModel(id: 'demo-335e-2', stopCode: 'MGR', stopName: 'MG Road', stopOrder: 2, latitude: 12.9716, longitude: 77.5946, distanceFromStartKm: 3.1, isMajorHub: true),
        RouteStopModel(id: 'demo-335e-3', stopCode: 'IND', stopName: 'Indiranagar', stopOrder: 3, latitude: 12.9784, longitude: 77.6408, distanceFromStartKm: 8.4),
        RouteStopModel(id: 'demo-335e-4', stopCode: 'MTH2', stopName: 'Marathahalli Bridge', stopOrder: 4, latitude: 12.9592, longitude: 77.6974, distanceFromStartKm: 15.1, isMajorHub: true),
        RouteStopModel(id: 'demo-335e-5', stopCode: 'WFD', stopName: 'Whitefield TTMC', stopOrder: 5, latitude: 12.9698, longitude: 77.7499, distanceFromStartKm: 21.8, isMajorHub: true),
      ];
    }
    return const [];
  }

  void _seedOfflineDemoFallback() {
    if (routes.isEmpty) {
      routes = const [
        BusRouteModel(
          id: '11111111-1111-1111-1111-111111111101',
          routeNumber: '500-D',
          routeName: 'Hebbal to Silk Board (Demo)',
          originName: 'Hebbal',
          destinationName: 'Central Silk Board',
          serviceType: 'Vajra AC',
          totalDistanceKm: 24.5,
          estimatedDurationMin: 65,
        ),
        BusRouteModel(
          id: '11111111-1111-1111-1111-111111111102',
          routeNumber: '335-E',
          routeName: 'Majestic to Whitefield (Demo)',
          originName: 'Kempegowda Bus Station (Majestic)',
          destinationName: 'Whitefield TTMC',
          serviceType: 'Vajra AC',
          totalDistanceKm: 21.8,
          estimatedDurationMin: 60,
        ),
      ];
    }
    stopsByRouteId.putIfAbsent(
      '11111111-1111-1111-1111-111111111101',
      () => _demoStopsForRoute('11111111-1111-1111-1111-111111111101', '500-D'),
    );
    stopsByRouteId.putIfAbsent(
      '11111111-1111-1111-1111-111111111102',
      () => _demoStopsForRoute('11111111-1111-1111-1111-111111111102', '335-E'),
    );
  }

  void signInDemo({required String name, required String email}) {
    userName = name.isEmpty ? 'Bengaluru Commuter' : name;
    userEmail = email;
    isAuthenticated = true;
    notifyListeners();
  }

  void signOut() {
    isAuthenticated = false;
    notifyListeners();
  }

  void addRecentSearch(String term) {
    final clean = term.trim();
    if (clean.isEmpty) return;
    recentSearches.remove(clean);
    recentSearches.insert(0, clean);
    if (recentSearches.length > 6) recentSearches.removeLast();
    notifyListeners();
  }

  void toggleFavouriteRoute(String routeId) {
    if (favouriteRouteIds.contains(routeId)) {
      favouriteRouteIds.remove(routeId);
    } else {
      favouriteRouteIds.add(routeId);
    }
    notifyListeners();
  }

  void toggleFavouriteStop(String stopId) {
    if (favouriteStopIds.contains(stopId)) {
      favouriteStopIds.remove(stopId);
    } else {
      favouriteStopIds.add(stopId);
    }
    notifyListeners();
  }

  @override
  void dispose() {
    _wsSub?.cancel();
    _wsStatusSub?.cancel();
    _wsModeSub?.cancel();
    _wsConnSub?.cancel();
    _connSub?.cancel();
    ws.dispose();
    super.dispose();
  }
}
