import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/bus_models.dart';
import '../providers/app_state.dart';
import '../theme/nexabus_theme.dart';

class LiveJourneyScreen extends StatefulWidget {
  const LiveJourneyScreen({super.key});

  @override
  State<LiveJourneyScreen> createState() => _LiveJourneyScreenState();
}

class _LiveJourneyScreenState extends State<LiveJourneyScreen> {
  BusRouteModel? _selectedRoute;
  RouteStopModel? _selectedDestination;

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final session = state.activeJourney;

    if (session == null) {
      final routes = state.routes;
      _selectedRoute ??= routes.isNotEmpty ? routes.first : null;
      final stops = _selectedRoute != null ? (state.stopsByRouteId[_selectedRoute!.id] ?? []) : <RouteStopModel>[];
      if (_selectedDestination == null && stops.isNotEmpty) {
        _selectedDestination = stops.last;
      }

      return Scaffold(
        appBar: AppBar(title: const Text('Start Live Journey Mode')),
        body: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Follow your bus trip in real time and receive an alert when your destination stop approaches.',
                style: TextStyle(color: NexaBusColors.textSecondary),
              ),
              const SizedBox(height: 20),
              DropdownButtonFormField<BusRouteModel>(
                value: _selectedRoute,
                decoration: const InputDecoration(labelText: 'Select BMTC Route'),
                items: routes
                    .map((r) => DropdownMenuItem(value: r, child: Text('${r.routeNumber} • ${r.originName} → ${r.destinationName}')))
                    .toList(),
                onChanged: (r) => setState(() {
                  _selectedRoute = r;
                  final nextStops = r != null ? (state.stopsByRouteId[r.id] ?? []) : <RouteStopModel>[];
                  _selectedDestination = nextStops.isNotEmpty ? nextStops.last : null;
                }),
              ),
              const SizedBox(height: 16),
              DropdownButtonFormField<RouteStopModel>(
                value: _selectedDestination,
                decoration: const InputDecoration(labelText: 'Select Destination Stop'),
                items: stops.map((s) => DropdownMenuItem(value: s, child: Text('${s.stopOrder}. ${s.stopName}'))).toList(),
                onChanged: (s) => setState(() => _selectedDestination = s),
              ),
              const Spacer(),
              SizedBox(
                width: double.infinity,
                height: 52,
                child: ElevatedButton.icon(
                  onPressed: (_selectedRoute != null && _selectedDestination != null)
                      ? () => state.startLiveJourney(_selectedRoute!, _selectedDestination!)
                      : null,
                  icon: const Icon(Icons.play_arrow_rounded),
                  label: const Text('Start Live Journey', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: NexaBusColors.primaryBlue,
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  ),
                ),
              ),
            ],
          ),
        ),
      );
    }

    // Active Live Journey View
    final stops = state.stopsByRouteId[session.route.id] ?? [];
    final matchingBus = state.liveBuses.where((b) => b.routeId == session.route.id).toList();
    final bus = matchingBus.isNotEmpty ? matchingBus.first : null;
    final etaMin = bus?.etaMinutes ?? 10;
    final remKm = bus?.remainingDistanceKm ?? session.destinationStop.distanceFromStartKm;
    final isApproaching = etaMin <= 5 || remKm <= 1.2;

    return Scaffold(
      appBar: AppBar(title: Text('Live Journey • ${session.route.routeNumber}')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (isApproaching)
            Container(
              padding: const EdgeInsets.all(14),
              margin: const EdgeInsets.only(bottom: 14),
              decoration: BoxDecoration(
                color: NexaBusColors.statusLive.withOpacity(0.14),
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: NexaBusColors.statusLive),
              ),
              child: Row(
                children: [
                  const Icon(Icons.notifications_active_rounded, color: NexaBusColors.statusLive),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      'Destination Approaching: ${session.destinationStop.stopName} (~$etaMin min)',
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                  ),
                ],
              ),
            ),

          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Destination: ${session.destinationStop.stopName}',
                      style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 8),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text('Est. Time Remaining: ~$etaMin min', style: const TextStyle(fontWeight: FontWeight.w700)),
                      Text('${remKm.toStringAsFixed(1)} km left', style: const TextStyle(color: NexaBusColors.textSecondary)),
                    ],
                  ),
                  const SizedBox(height: 10),
                  LinearProgressIndicator(
                    value: (bus?.routeProgressPercent ?? 35) / 100.0,
                    minHeight: 8,
                    borderRadius: BorderRadius.circular(6),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          const Text('Upcoming Stops', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
          const SizedBox(height: 8),
          ...stops.map((s) => ListTile(
                leading: CircleAvatar(
                  radius: 14,
                  backgroundColor: s.id == session.destinationStop.id
                      ? NexaBusColors.purple
                      : NexaBusColors.primaryBlue.withOpacity(0.15),
                  child: Text('${s.stopOrder}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                ),
                title: Text(s.stopName, style: const TextStyle(fontWeight: FontWeight.w600)),
                subtitle: Text('${s.distanceFromStartKm} km from origin'),
                trailing: s.id == session.destinationStop.id ? const Chip(label: Text('Destination')) : null,
              )),
          const SizedBox(height: 20),
          OutlinedButton.icon(
            onPressed: state.stopLiveJourney,
            icon: const Icon(Icons.stop_circle_outlined),
            label: const Text('Stop Live Journey Mode'),
            style: OutlinedButton.styleFrom(
              foregroundColor: NexaBusColors.statusOffline,
              minimumSize: const Size(double.infinity, 48),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
            ),
          ),
        ],
      ),
    );
  }
}
