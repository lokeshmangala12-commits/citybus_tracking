import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/app_state.dart';
import '../theme/nexabus_theme.dart';
import '../widgets/nexabus_logo.dart';
import '../widgets/status_badge.dart';
import '../widgets/loading_skeleton.dart';
import 'live_journey_screen.dart';
import 'stop_detail_screen.dart';

class HomeScreen extends StatelessWidget {
  final void Function(int tabIndex) onNavigateTab;
  final void Function(String query) onSearchSelected;

  const HomeScreen({
    super.key,
    required this.onNavigateTab,
    required this.onSearchSelected,
  });

  String _greeting() {
    final hour = DateTime.now().hour;
    if (hour < 12) return 'Good Morning';
    if (hour < 17) return 'Good Afternoon';
    return 'Good Evening';
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();

    return RefreshIndicator(
      onRefresh: state.refreshData,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
        children: [
          Row(
            children: [
              const NexaBusPinLogo(size: 36),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'NexaBus',
                      style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: NexaBusColors.textPrimary),
                    ),
                    Text(
                      '${_greeting()} • ${state.currentLocation.label}',
                      style: const TextStyle(fontSize: 12, color: NexaBusColors.textSecondary),
                    ),
                  ],
                ),
              ),
              if (state.isDemoMode)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                  decoration: BoxDecoration(
                    color: NexaBusColors.primaryBlue.withOpacity(0.1),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: const Text(
                    'DEMO MODE',
                    style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: NexaBusColors.secondaryBlue),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 16),

          // Search Bar
          InkWell(
            onTap: () => onNavigateTab(2),
            borderRadius: BorderRadius.circular(14),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
              decoration: BoxDecoration(
                color: NexaBusColors.surfaceGrey,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: NexaBusColors.cardBorder),
              ),
              child: const Row(
                children: [
                  Icon(Icons.search_rounded, color: NexaBusColors.primaryBlue),
                  SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      'Search bus number, route or destination',
                      style: TextStyle(color: NexaBusColors.textSecondary, fontSize: 14),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),

          // Quick Access to Live Tracking Card
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              gradient: NexaBusColors.brandGradient,
              borderRadius: BorderRadius.circular(18),
            ),
            child: Row(
              children: [
                const Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Live Bengaluru Bus Map',
                        style: TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.w700),
                      ),
                      SizedBox(height: 4),
                      Text(
                        'Track moving BMTC buses, speed & ETA predictions in real time.',
                        style: TextStyle(color: Colors.white70, fontSize: 12),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 12),
                ElevatedButton(
                  onPressed: () => onNavigateTab(1),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: Colors.white,
                    foregroundColor: NexaBusColors.secondaryBlue,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  child: const Text('Open Map', style: TextStyle(fontWeight: FontWeight.w700)),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () => onNavigateTab(2),
                  icon: const Icon(Icons.route_rounded, size: 18),
                  label: const Text('Journey Planner'),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () => Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => const LiveJourneyScreen()),
                  ),
                  icon: const Icon(Icons.navigation_rounded, size: 18),
                  label: const Text('Live Journey'),
                ),
              ),
            ],
          ),
          if (state.allStops.isNotEmpty) ...[
            const SizedBox(height: 16),
            _SectionHeader(title: 'Nearby Bus Stops & Arrival Boards', actionLabel: 'Search', onTap: () => onNavigateTab(2)),
            const SizedBox(height: 6),
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: state.allStops.take(5).map((stop) => Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ActionChip(
                    avatar: const Icon(Icons.departure_board_rounded, size: 16),
                    label: Text(stop.stopName),
                    onPressed: () => Navigator.push(
                      context,
                      MaterialPageRoute(builder: (_) => StopDetailScreen(stop: stop)),
                    ),
                  ),
                )).toList(),
              ),
            ),
          ],
          const SizedBox(height: 22),

          // Nearby Buses
          _SectionHeader(title: 'Nearby Live Buses', actionLabel: 'View Map', onTap: () => onNavigateTab(1)),
          const SizedBox(height: 8),
          if (state.isLoading)
            const LoadingSkeletonCard()
          else if (state.liveBuses.isEmpty)
            const _EmptyCard(message: 'No live buses in range right now.')
          else
            ...state.liveBuses.take(3).map((bus) => Card(
                  margin: const EdgeInsets.only(bottom: 10),
                  child: ListTile(
                    onTap: () => onNavigateTab(1),
                    leading: CircleAvatar(
                      backgroundColor: NexaBusColors.primaryBlue.withOpacity(0.12),
                      child: Text(
                        bus.routeNumber,
                        style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: NexaBusColors.secondaryBlue),
                      ),
                    ),
                    title: Text('${bus.routeNumber} • ${bus.fleetNumber}', style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text(
                      'Next: ${bus.nextStopName ?? 'Updating'} • ${bus.speedKmh.toStringAsFixed(0)} km/h'
                      '${bus.etaMinutes != null ? ' • Est. ${bus.etaMinutes} min' : ''}',
                      style: const TextStyle(fontSize: 12),
                    ),
                    trailing: GpsStatusBadge(status: bus.status),
                  ),
                )),

          const SizedBox(height: 16),
          _SectionHeader(title: 'Popular BMTC Routes (Demo)', actionLabel: 'All Routes', onTap: () => onNavigateTab(2)),
          const SizedBox(height: 8),
          ...state.routes.take(3).map((r) => Card(
                margin: const EdgeInsets.only(bottom: 10),
                child: ListTile(
                  onTap: () => onSearchSelected(r.routeNumber),
                  leading: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    decoration: BoxDecoration(
                      color: NexaBusColors.surfaceGrey,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Text(r.routeNumber, style: const TextStyle(fontWeight: FontWeight.w800, color: NexaBusColors.purple)),
                  ),
                  title: Text('${r.originName} → ${r.destinationName}', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
                  subtitle: Text('${r.serviceType} • ${r.totalDistanceKm ?? '-'} km'),
                  trailing: const Icon(Icons.chevron_right_rounded),
                ),
              )),

          const SizedBox(height: 16),
          const Text('Recent Searches', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: state.recentSearches
                .map((term) => ActionChip(
                      label: Text(term),
                      avatar: const Icon(Icons.history_rounded, size: 16),
                      onPressed: () => onSearchSelected(term),
                    ))
                .toList(),
          ),
        ],
      ),
    );
  }
}

class _SectionHeader extends StatelessWidget {
  final String title;
  final String actionLabel;
  final VoidCallback onTap;

  const _SectionHeader({required this.title, required this.actionLabel, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
        TextButton(onPressed: onTap, child: Text(actionLabel)),
      ],
    );
  }
}

class _EmptyCard extends StatelessWidget {
  final String message;
  const _EmptyCard({required this.message});

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Text(message, style: const TextStyle(color: NexaBusColors.textSecondary)),
      ),
    );
  }
}
