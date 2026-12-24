import 'package:flutter/material.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import '../models/bus_models.dart';
import '../providers/app_state.dart';
import '../theme/nexabus_theme.dart';
import '../widgets/status_badge.dart';
import 'stop_detail_screen.dart';
import 'live_journey_screen.dart';

class LiveMapScreen extends StatefulWidget {
  const LiveMapScreen({super.key});

  @override
  State<LiveMapScreen> createState() => _LiveMapScreenState();
}

class _LiveMapScreenState extends State<LiveMapScreen> {
  LiveBus? _selectedBus;
  GoogleMapController? _mapController;
  bool _showNearbyStops = true;
  bool _showAllBuses = true;
  bool _showSelectedRouteOnly = false;
  double _currentZoom = 12.2;
  final _locationSearchController = TextEditingController();

  static const List<Color> _routePalette = [
    NexaBusColors.primaryBlue,
    NexaBusColors.secondaryBlue,
    NexaBusColors.purple,
    Color(0xFF0D9488),
  ];

  @override
  void dispose() {
    _locationSearchController.dispose();
    super.dispose();
  }

  String _operatingStatusLabel(BusOperatingStatus status) {
    switch (status) {
      case BusOperatingStatus.running:
        return 'RUNNING';
      case BusOperatingStatus.delayed:
        return 'DELAYED';
      case BusOperatingStatus.approaching:
        return 'APPROACHING';
      case BusOperatingStatus.outOfService:
        return 'OUT OF SERVICE';
    }
  }

  void _zoomBy(double delta) {
    _currentZoom = (_currentZoom + delta).clamp(9.0, 18.0);
    _mapController?.animateCamera(CameraUpdate.zoomTo(_currentZoom));
  }

  void _openSearchLocationDialog(AppState state) {
    showModalBottomSheet(
      context: context,
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Jump to Bengaluru Stop', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
            const SizedBox(height: 10),
            ...state.allStops.take(6).map((stop) {
              final distM = state
                  .distanceMetersBetween(state.currentLocation.latitude, state.currentLocation.longitude, stop.latitude, stop.longitude)
                  .round();
              return ListTile(
                leading: const Icon(Icons.place_rounded, color: NexaBusColors.primaryBlue),
                title: Text(stop.stopName),
                subtitle: Text('${(distM / 1000).toStringAsFixed(1)} km from you'),
                onTap: () {
                  Navigator.pop(ctx);
                  _mapController?.animateCamera(
                    CameraUpdate.newLatLngZoom(LatLng(stop.latitude, stop.longitude), 14.5),
                  );
                },
              );
            }),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final buses = state.liveBuses;
    final activeBus = _selectedBus ?? (buses.isNotEmpty ? buses.first : null);

    final visibleBuses = _showAllBuses
        ? (_showSelectedRouteOnly && activeBus?.routeId != null
            ? buses.where((b) => b.routeId == activeBus!.routeId).toList()
            : buses)
        : (activeBus != null ? [activeBus] : <LiveBus>[]);

    final markers = <Marker>{};
    for (final bus in visibleBuses) {
      markers.add(Marker(
        markerId: MarkerId('bus_${bus.busId}'),
        position: LatLng(bus.latitude, bus.longitude),
        rotation: bus.heading,
        icon: BitmapDescriptor.defaultMarkerWithHue(
          bus.status == GpsStatus.offline
              ? BitmapDescriptor.hueRed
              : bus.status == GpsStatus.delayed
                  ? BitmapDescriptor.hueOrange
                  : BitmapDescriptor.hueAzure,
        ),
        infoWindow: InfoWindow(
          title: '${bus.routeNumber} • ${bus.busName}',
          snippet: '${_operatingStatusLabel(bus.operatingStatus)} • ${bus.speedKmh.toStringAsFixed(0)} km/h',
        ),
        onTap: () => setState(() => _selectedBus = bus),
      ));
    }

    final polylines = <Polyline>{};
    final routeEntries = state.stopsByRouteId.entries.toList();
    for (int i = 0; i < routeEntries.length; i++) {
      final entry = routeEntries[i];
      if (_showSelectedRouteOnly && activeBus?.routeId != entry.key) continue;
      final stops = entry.value;
      if (stops.length < 2) continue;
      final color = _routePalette[i % _routePalette.length];
      polylines.add(Polyline(
        polylineId: PolylineId('route_${entry.key}'),
        color: activeBus?.routeId == entry.key ? color : color.withOpacity(0.55),
        width: activeBus?.routeId == entry.key ? 6 : 4,
        points: stops.map((s) => LatLng(s.latitude, s.longitude)).toList(),
      ));

      if (_showNearbyStops || (_showSelectedRouteOnly && activeBus?.routeId == entry.key)) {
        for (int idx = 0; idx < stops.length; idx++) {
          final stop = stops[idx];
          final isEndpoint = idx == 0 || idx == stops.length - 1;
          final distKm = (state.distanceMetersBetween(
                    state.currentLocation.latitude,
                    state.currentLocation.longitude,
                    stop.latitude,
                    stop.longitude,
                  ) /
                  1000)
              .toStringAsFixed(2);
          markers.add(Marker(
            markerId: MarkerId('stop_${stop.id}'),
            position: LatLng(stop.latitude, stop.longitude),
            icon: BitmapDescriptor.defaultMarkerWithHue(
              isEndpoint ? BitmapDescriptor.hueViolet : BitmapDescriptor.hueGreen,
            ),
            infoWindow: InfoWindow(
              title: stop.stopName,
              snippet: '$distKm km away • Tap for Live Arrival Board',
              onTap: () {
                Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => StopDetailScreen(stop: stop)),
                );
              },
            ),
          ));
        }
      }
    }

    return Stack(
      children: [
        GoogleMap(
          initialCameraPosition: CameraPosition(
            target: LatLng(state.currentLocation.latitude, state.currentLocation.longitude),
            zoom: _currentZoom,
          ),
          myLocationEnabled: state.currentLocation.hasPermission,
          myLocationButtonEnabled: false,
          zoomControlsEnabled: false,
          markers: markers,
          polylines: polylines,
          onMapCreated: (c) => _mapController = c,
        ),

        // Top Filter & Status Chips
        Positioned(
          top: 12,
          left: 12,
          right: 12,
          child: Column(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(
                  color: Colors.white.withOpacity(0.95),
                  borderRadius: BorderRadius.circular(14),
                  boxShadow: [BoxShadow(color: Colors.black.withOpacity(0.08), blurRadius: 12)],
                ),
                child: Row(
                  children: [
                    const Icon(Icons.sensors_rounded, color: NexaBusColors.primaryBlue, size: 18),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        state.isDemoMode
                            ? 'DEMO MODE • Auto-updating simulated buses'
                            : 'Live Verified GPS Telemetry',
                        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                      ),
                    ),
                    IconButton(
                      icon: const Icon(Icons.search_rounded, size: 20),
                      tooltip: 'Search location',
                      onPressed: () => _openSearchLocationDialog(state),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 8),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    FilterChip(
                      label: const Text('Nearby Stops'),
                      selected: _showNearbyStops,
                      onSelected: (v) => setState(() => _showNearbyStops = v),
                    ),
                    const SizedBox(width: 8),
                    FilterChip(
                      label: const Text('Show All Buses'),
                      selected: _showAllBuses,
                      onSelected: (v) => setState(() => _showAllBuses = v),
                    ),
                    const SizedBox(width: 8),
                    FilterChip(
                      label: const Text('Selected Route Only'),
                      selected: _showSelectedRouteOnly,
                      onSelected: (v) => setState(() => _showSelectedRouteOnly = v),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),

        // Right-side Map Controls (Zoom In, Zoom Out, Current Location)
        Positioned(
          right: 12,
          bottom: activeBus != null ? 235 : 24,
          child: Column(
            children: [
              _MapControlButton(icon: Icons.add_rounded, onTap: () => _zoomBy(1.0)),
              const SizedBox(height: 8),
              _MapControlButton(icon: Icons.remove_rounded, onTap: () => _zoomBy(-1.0)),
              const SizedBox(height: 8),
              _MapControlButton(
                icon: Icons.my_location_rounded,
                onTap: () => _mapController?.animateCamera(
                  CameraUpdate.newLatLngZoom(
                    LatLng(state.currentLocation.latitude, state.currentLocation.longitude),
                    14.0,
                  ),
                ),
              ),
            ],
          ),
        ),

        // Bottom Live Bus Telemetry Card
        if (activeBus != null)
          Positioned(
            left: 12,
            right: 12,
            bottom: 12,
            child: Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(20),
                boxShadow: [BoxShadow(color: Colors.black.withOpacity(0.14), blurRadius: 18)],
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                        decoration: BoxDecoration(
                          gradient: NexaBusColors.brandGradient,
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Text(
                          activeBus.routeNumber,
                          style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('${activeBus.busName} • ${activeBus.fleetNumber}',
                                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                            Text('${activeBus.registrationNumber} • ${_operatingStatusLabel(activeBus.operatingStatus)}',
                                style: const TextStyle(fontSize: 11, color: NexaBusColors.textSecondary)),
                          ],
                        ),
                      ),
                      GpsStatusBadge(status: activeBus.status),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      _Metric(label: 'Speed', value: '${activeBus.speedKmh.toStringAsFixed(1)} km/h'),
                      _Metric(label: 'Next Stop', value: activeBus.nextStopName ?? 'Updating'),
                      _Metric(
                        label: 'Est. Arrival',
                        value: activeBus.etaMinutes != null ? '~${activeBus.etaMinutes} min' : '--',
                      ),
                      _Metric(
                        label: 'Remaining',
                        value: activeBus.remainingDistanceKm != null ? '${activeBus.remainingDistanceKm} km' : '--',
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  LinearProgressIndicator(
                    value: (activeBus.routeProgressPercent ?? 0) / 100.0,
                    backgroundColor: NexaBusColors.surfaceGrey,
                    color: NexaBusColors.primaryBlue,
                    minHeight: 6,
                    borderRadius: BorderRadius.circular(4),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        'Last GPS: ${activeBus.gpsTimestamp != null ? DateFormat.Hms().format(activeBus.gpsTimestamp!.toLocal()) : 'N/A'} • ${activeBus.heading.toStringAsFixed(0)}°',
                        style: const TextStyle(fontSize: 11, color: NexaBusColors.textSecondary),
                      ),
                      TextButton.icon(
                        onPressed: () {
                          Navigator.push(
                            context,
                            MaterialPageRoute(builder: (_) => const LiveJourneyScreen()),
                          );
                        },
                        icon: const Icon(Icons.navigation_rounded, size: 16),
                        label: const Text('Follow Journey', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

class _MapControlButton extends StatelessWidget {
  final IconData icon;
  final VoidCallback onTap;
  const _MapControlButton({required this.icon, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.white,
      elevation: 3,
      shape: const CircleBorder(),
      child: InkWell(
        onTap: onTap,
        customBorder: const CircleBorder(),
        child: Padding(
          padding: const EdgeInsets.all(10),
          child: Icon(icon, size: 20, color: NexaBusColors.textPrimary),
        ),
      ),
    );
  }
}

class _Metric extends StatelessWidget {
  final String label;
  final String value;
  const _Metric({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: const TextStyle(fontSize: 11, color: NexaBusColors.textSecondary)),
        const SizedBox(height: 2),
        Text(value, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
      ],
    );
  }
}
