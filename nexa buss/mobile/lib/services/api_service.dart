import 'dart:convert';
import 'package:http/http.dart' as http;
import '../models/bus_models.dart';

class LiveBusesResponse {
  final String mode;
  final bool isSimulated;
  final List<LiveBus> buses;

  const LiveBusesResponse({
    required this.mode,
    required this.isSimulated,
    required this.buses,
  });
}

class ApiService {
  final String baseUrl;
  String? _authToken;

  ApiService({this.baseUrl = const String.fromEnvironment('NEXABUS_API_URL', defaultValue: 'http://10.0.2.2:8080')});

  void setAuthToken(String? token) {
    _authToken = token;
  }

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        if (_authToken != null) 'Authorization': 'Bearer $_authToken',
      };

  Future<LiveBusesResponse> fetchLiveBusesWithMeta() async {
    final res = await http.get(Uri.parse('$baseUrl/api/v1/live/buses'), headers: _headers).timeout(const Duration(seconds: 6));
    if (res.statusCode != 200) throw Exception('Failed to load live buses (${res.statusCode})');
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    final list = (data['buses'] as List?) ?? [];
    return LiveBusesResponse(
      mode: data['mode']?.toString() ?? 'DEMO',
      isSimulated: data['isSimulated'] == true,
      buses: list.map((e) => LiveBus.fromJson(e as Map<String, dynamic>)).toList(),
    );
  }

  Future<List<LiveBus>> fetchLiveBuses() async {
    final meta = await fetchLiveBusesWithMeta();
    return meta.buses;
  }

  Future<List<LiveBus>> searchBuses(String queryText) async {
    final uri = Uri.parse('$baseUrl/api/v1/buses/search').replace(queryParameters: {'q': queryText});
    final res = await http.get(uri, headers: _headers).timeout(const Duration(seconds: 6));
    if (res.statusCode != 200) throw Exception('Bus search failed (${res.statusCode})');
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    final list = (data['buses'] as List?) ?? [];
    return list.map((e) => LiveBus.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<LiveBus> fetchBusDetails(String busId) async {
    final res = await http.get(Uri.parse('$baseUrl/api/v1/buses/$busId'), headers: _headers).timeout(const Duration(seconds: 6));
    if (res.statusCode != 200) throw Exception('Failed to load bus details (${res.statusCode})');
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    return LiveBus.fromJson(data['bus'] as Map<String, dynamic>);
  }

  Future<List<BusRouteModel>> searchRoutes(String queryText) async {
    final uri = Uri.parse('$baseUrl/api/v1/routes/search').replace(queryParameters: {'q': queryText});
    final res = await http.get(uri, headers: _headers).timeout(const Duration(seconds: 6));
    if (res.statusCode != 200) throw Exception('Route search failed (${res.statusCode})');
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    final list = (data['routes'] as List?) ?? [];
    return list.map((e) => BusRouteModel.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<Map<String, dynamic>> fetchRouteDetails(String routeId) async {
    final res = await http.get(Uri.parse('$baseUrl/api/v1/routes/$routeId'), headers: _headers).timeout(const Duration(seconds: 6));
    if (res.statusCode != 200) throw Exception('Failed to load route details');
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  Future<List<Map<String, dynamic>>> fetchNearbyStops(double lat, double lng) async {
    final uri = Uri.parse('$baseUrl/api/v1/nearby/stops').replace(queryParameters: {
      'lat': lat.toString(),
      'lng': lng.toString(),
      'radiusMeters': '2500',
    });
    final res = await http.get(uri, headers: _headers).timeout(const Duration(seconds: 6));
    if (res.statusCode != 200) throw Exception('Failed to load nearby stops');
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    return List<Map<String, dynamic>>.from(data['stops'] as List? ?? []);
  }

  Future<List<StopArrival>> fetchStopArrivals(String stopId) async {
    final res = await http.get(Uri.parse('$baseUrl/api/v1/stops/$stopId/arrivals'), headers: _headers).timeout(const Duration(seconds: 6));
    if (res.statusCode != 200) throw Exception('Failed to load stop arrival board');
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    final list = (data['arrivals'] as List?) ?? [];
    return list.map((e) => StopArrival.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<List<JourneyOption>> fetchJourneyPlan(String from, String to, {double? lat, double? lng}) async {
    final uri = Uri.parse('$baseUrl/api/v1/journey/plan').replace(queryParameters: {
      'from': from,
      'to': to,
      if (lat != null) 'lat': lat.toString(),
      if (lng != null) 'lng': lng.toString(),
    });
    final res = await http.get(uri, headers: _headers).timeout(const Duration(seconds: 6));
    if (res.statusCode != 200) throw Exception('Journey planning failed (${res.statusCode})');
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    final list = (data['options'] as List?) ?? [];
    return list.map((e) => JourneyOption.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<DigitalBusPass> fetchMyPass() async {
    final res = await http.get(Uri.parse('$baseUrl/api/v1/passes/me'), headers: _headers).timeout(const Duration(seconds: 6));
    if (res.statusCode != 200) throw Exception('Failed to load bus pass (${res.statusCode})');
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    return DigitalBusPass.fromJson(data['pass'] as Map<String, dynamic>);
  }

  Future<DigitalBusPass> renewMyPass({String passType = 'MONTHLY_ALL_ROUTES'}) async {
    final res = await http
        .post(
          Uri.parse('$baseUrl/api/v1/passes/renew'),
          headers: _headers,
          body: jsonEncode({'passType': passType}),
        )
        .timeout(const Duration(seconds: 6));
    if (res.statusCode != 200) throw Exception('Failed to renew pass (${res.statusCode})');
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    return DigitalBusPass.fromJson(data['pass'] as Map<String, dynamic>);
  }

  Future<List<DigitalTicket>> fetchTicketHistory() async {
    final res = await http.get(Uri.parse('$baseUrl/api/v1/tickets/history'), headers: _headers).timeout(const Duration(seconds: 6));
    if (res.statusCode != 200) throw Exception('Failed to load tickets (${res.statusCode})');
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    final list = (data['tickets'] as List?) ?? [];
    return list.map((e) => DigitalTicket.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<Map<String, dynamic>> validateQr({String? qrToken, String? manualCode}) async {
    final res = await http
        .post(
          Uri.parse('$baseUrl/api/v1/qr/validate'),
          headers: _headers,
          body: jsonEncode({
            if (qrToken != null) 'qrToken': qrToken,
            if (manualCode != null) 'manualCode': manualCode,
          }),
        )
        .timeout(const Duration(seconds: 6));
    return jsonDecode(res.body) as Map<String, dynamic>;
  }
}
