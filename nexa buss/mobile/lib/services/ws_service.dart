import 'dart:async';
import 'dart:convert';
import 'package:web_socket_channel/web_socket_channel.dart';
import '../models/bus_models.dart';

class BusStatusEvent {
  final String busId;
  final GpsStatus status;
  final DateTime? gpsTimestamp;

  const BusStatusEvent({
    required this.busId,
    required this.status,
    this.gpsTimestamp,
  });
}

class ProviderModeEvent {
  final String mode;
  final bool isSimulated;

  const ProviderModeEvent({required this.mode, required this.isSimulated});
}

class LiveWebSocketService {
  final String wsUrl;
  WebSocketChannel? _channel;
  StreamSubscription? _streamSub;
  Timer? _reconnectTimer;
  final _busController = StreamController<LiveBus>.broadcast();
  final _statusController = StreamController<BusStatusEvent>.broadcast();
  final _modeController = StreamController<ProviderModeEvent>.broadcast();
  final _connController = StreamController<bool>.broadcast();
  bool _connected = false;
  bool _disposed = false;
  int _reconnectAttempts = 0;

  LiveWebSocketService({
    this.wsUrl = const String.fromEnvironment('NEXABUS_WS_URL', defaultValue: 'ws://10.0.2.2:8080/ws/live'),
  });

  Stream<LiveBus> get busUpdates => _busController.stream;
  Stream<BusStatusEvent> get statusUpdates => _statusController.stream;
  Stream<ProviderModeEvent> get providerModeUpdates => _modeController.stream;
  Stream<bool> get connectionChanges => _connController.stream;
  bool get isConnected => _connected;

  void connectAndSubscribeAll() {
    if (_disposed) return;
    _reconnectTimer?.cancel();
    _streamSub?.cancel();

    try {
      _channel = WebSocketChannel.connect(Uri.parse(wsUrl));
      _setConnected(true);
      _reconnectAttempts = 0;
      _channel!.sink.add(jsonEncode({'type': 'SUBSCRIBE_ALL'}));

      _streamSub = _channel!.stream.listen(
        (raw) {
          final decoded = jsonDecode(raw.toString()) as Map<String, dynamic>;
          final type = decoded['type']?.toString() ?? '';
          final data = decoded['data'] as Map<String, dynamic>?;

          if ((type == 'bus:location' || type == 'BUS_LOCATION_UPDATE') && data != null) {
            _busController.add(LiveBus.fromJson(data));
          } else if ((type == 'bus:status' || type == 'bus:offline') && data != null) {
            _statusController.add(
              BusStatusEvent(
                busId: data['busId']?.toString() ?? '',
                status: type == 'bus:offline'
                    ? GpsStatus.offline
                    : parseGpsStatus(data['status']?.toString()),
                gpsTimestamp: data['gpsTimestamp'] != null
                    ? DateTime.tryParse(data['gpsTimestamp'].toString())
                    : null,
              ),
            );
          } else if (type == 'provider:mode' && data != null) {
            _modeController.add(
              ProviderModeEvent(
                mode: data['mode']?.toString() ?? 'DEMO',
                isSimulated: data['isSimulated'] == true,
              ),
            );
          } else if (type == 'CONNECTED') {
            _modeController.add(
              ProviderModeEvent(
                mode: decoded['mode']?.toString() ?? 'DEMO',
                isSimulated: decoded['isSimulated'] == true,
              ),
            );
          }
        },
        onError: (_) => _scheduleReconnect(),
        onDone: () => _scheduleReconnect(),
      );
    } catch (_) {
      _scheduleReconnect();
    }
  }

  void _setConnected(bool value) {
    if (_connected != value) {
      _connected = value;
      if (!_connController.isClosed) {
        _connController.add(value);
      }
    }
  }

  void _scheduleReconnect() {
    _setConnected(false);
    if (_disposed) return;
    _reconnectAttempts = (_reconnectAttempts + 1).clamp(1, 5);
    final delaySeconds = 2 * _reconnectAttempts;
    _reconnectTimer?.cancel();
    _reconnectTimer = Timer(Duration(seconds: delaySeconds), connectAndSubscribeAll);
  }

  void subscribeRoute(String routeId) {
    if (_connected) {
      _channel?.sink.add(jsonEncode({'type': 'SUBSCRIBE_ROUTE', 'routeId': routeId}));
    }
  }

  void subscribeBus(String busId) {
    if (_connected) {
      _channel?.sink.add(jsonEncode({'type': 'SUBSCRIBE_BUS', 'busId': busId}));
    }
  }

  void dispose() {
    _disposed = true;
    _reconnectTimer?.cancel();
    _streamSub?.cancel();
    _channel?.sink.close();
    _busController.close();
    _statusController.close();
    _modeController.close();
    _connController.close();
  }
}
