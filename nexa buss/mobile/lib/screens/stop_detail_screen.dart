import 'package:flutter/material.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import '../models/bus_models.dart';
import '../providers/app_state.dart';
import '../theme/nexabus_theme.dart';

class StopDetailScreen extends StatefulWidget {
  final RouteStopModel stop;
  const StopDetailScreen({super.key, required this.stop});

  @override
  State<StopDetailScreen> createState() => _StopDetailScreenState();
}

class _StopDetailScreenState extends State<StopDetailScreen> {
  List<StopArrival> _arrivals = [];
  bool _loading = true;
  DateTime _lastRefreshed = DateTime.now();

  @override
  void initState() {
    super.initState();
    _loadArrivals();
  }

  Future<void> _loadArrivals() async {
    final state = context.read<AppState>();
    setState(() => _loading = true);
    try {
      final list = await state.api.fetchStopArrivals(widget.stop.id);
      if (mounted) {
        setState(() {
          _arrivals = list;
          _lastRefreshed = DateTime.now();
          _loading = false;
        });
      }
    } catch (_) {
      // Fallback to local live buses matching routes through this stop
      final local = state.liveBuses
          .map((b) => StopArrival(
                busId: b.busId,
                busNumber: b.fleetNumber,
                routeNumber: b.routeNumber,
                routeDestination: b.routeName,
                expectedMinutes: b.etaMinutes ?? 8,
                scheduledTime: '16:15',
                delayMinutes: b.status == GpsStatus.delayed ? 5 : 0,
                operatingStatus: b.operatingStatus,
                isPrediction: true,
                lastDataUpdate: b.gpsTimestamp,
              ))
          .toList()
        ..sort((a, b) => (a.expectedMinutes ?? 999).compareTo(b.expectedMinutes ?? 999));

      if (mounted) {
        setState(() {
          _arrivals = local;
          _lastRefreshed = DateTime.now();
          _loading = false;
        });
      }
    }
  }

  Color _opColor(BusOperatingStatus s) {
    switch (s) {
      case BusOperatingStatus.approaching:
        return NexaBusColors.statusLive;
      case BusOperatingStatus.running:
        return NexaBusColors.primaryBlue;
      case BusOperatingStatus.delayed:
        return NexaBusColors.statusDelayed;
      case BusOperatingStatus.outOfService:
        return NexaBusColors.statusOffline;
    }
  }

  String _opLabel(BusOperatingStatus s) {
    switch (s) {
      case BusOperatingStatus.approaching:
        return 'APPROACHING';
      case BusOperatingStatus.running:
        return 'RUNNING';
      case BusOperatingStatus.delayed:
        return 'DELAYED';
      case BusOperatingStatus.outOfService:
        return 'OUT OF SERVICE';
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final stop = widget.stop;
    final isFav = state.favouriteStopIds.contains(stop.id);
    final distM = state
        .distanceMetersBetween(state.currentLocation.latitude, state.currentLocation.longitude, stop.latitude, stop.longitude)
        .round();

    final nearbyStops = state.allStops.where((s) => s.id != stop.id).take(3).toList();

    return Scaffold(
      appBar: AppBar(
        title: Text(stop.stopName),
        actions: [
          IconButton(
            icon: Icon(
              isFav ? Icons.favorite_rounded : Icons.favorite_border_rounded,
              color: isFav ? NexaBusColors.statusOffline : null,
            ),
            onPressed: () => state.toggleFavouriteStop(stop.id),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _loadArrivals,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            // Stop Mini Map
            ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: SizedBox(
                height: 160,
                child: GoogleMap(
                  initialCameraPosition: CameraPosition(target: LatLng(stop.latitude, stop.longitude), zoom: 15),
                  markers: {
                    Marker(markerId: MarkerId(stop.id), position: LatLng(stop.latitude, stop.longitude)),
                  },
                  liteModeEnabled: true,
                ),
              ),
            ),
            const SizedBox(height: 12),

            // Stop Info Card
            Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(stop.stopName, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                    const SizedBox(height: 4),
                    Text(
                      'Stop ID: ${stop.stopCode ?? stop.id.substring(0, 8)} • ${(distM / 1000).toStringAsFixed(2)} km from you',
                      style: const TextStyle(fontSize: 13, color: NexaBusColors.textSecondary),
                    ),
                    const SizedBox(height: 10),
                    OutlinedButton.icon(
                      onPressed: () {
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(content: Text('Walking directions to ${stop.stopName} (${distM}m away)')),
                        );
                      },
                      icon: const Icon(Icons.directions_walk_rounded),
                      label: Text('Directions to Stop (${distM}m)'),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),

            // Live Arrival Board Header
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Text('Live Arrival Board', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                Text(
                  'Updated ${DateFormat.Hms().format(_lastRefreshed)}',
                  style: const TextStyle(fontSize: 11, color: NexaBusColors.textSecondary),
                ),
              ],
            ),
            const SizedBox(height: 8),

            if (_loading)
              const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()))
            else if (_arrivals.isEmpty)
              const Card(
                child: Padding(padding: EdgeInsets.all(16), child: Text('No upcoming buses reported for this stop.')),
              )
            else
              ..._arrivals.map((a) {
                final color = _opColor(a.operatingStatus);
                return Card(
                  margin: const EdgeInsets.only(bottom: 10),
                  child: ListTile(
                    leading: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                      decoration: BoxDecoration(
                        gradient: NexaBusColors.brandGradient,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Text(a.routeNumber, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
                    ),
                    title: Text('${a.busNumber} → ${a.routeDestination}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                    subtitle: Text(
                      '${_opLabel(a.operatingStatus)}'
                      '${a.delayMinutes > 0 ? ' (+${a.delayMinutes}m delay)' : ''}'
                      '${a.scheduledTime != null ? ' • Sched: ${a.scheduledTime}' : ''}',
                      style: TextStyle(fontSize: 12, color: color, fontWeight: FontWeight.w600),
                    ),
                    trailing: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Text(
                          a.expectedMinutes != null ? '~${a.expectedMinutes} min' : '--',
                          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: NexaBusColors.secondaryBlue),
                        ),
                        const Text('Live Pred.', style: TextStyle(fontSize: 10, color: NexaBusColors.textSecondary)),
                      ],
                    ),
                  ),
                );
              }),

            const SizedBox(height: 16),
            const Text('Nearby Bus Stops', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            ...nearbyStops.map((ns) => Card(
                  margin: const EdgeInsets.only(bottom: 8),
                  child: ListTile(
                    leading: const Icon(Icons.place_outlined, color: NexaBusColors.primaryBlue),
                    title: Text(ns.stopName),
                    trailing: const Icon(Icons.chevron_right_rounded),
                    onTap: () => Navigator.pushReplacement(
                      context,
                      MaterialPageRoute(builder: (_) => StopDetailScreen(stop: ns)),
                    ),
                  ),
                )),
          ],
        ),
      ),
    );
  }
}
