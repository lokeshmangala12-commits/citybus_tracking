import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/bus_models.dart';
import '../providers/app_state.dart';
import '../theme/nexabus_theme.dart';
import 'stop_detail_screen.dart';

class RoutesScreen extends StatefulWidget {
  final String initialQuery;
  const RoutesScreen({super.key, this.initialQuery = ''});

  @override
  State<RoutesScreen> createState() => _RoutesScreenState();
}

class _RoutesScreenState extends State<RoutesScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabController;
  late final TextEditingController _searchController;
  final _fromController = TextEditingController(text: 'Hebbal');
  final _toController = TextEditingController(text: 'Central Silk Board');
  List<JourneyOption> _journeyOptions = [];
  bool _planning = false;

  static const _popularDestinations = ['Majestic', 'Whitefield', 'Electronic City', 'Silk Board', 'Hebbal'];

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    _searchController = TextEditingController(text: widget.initialQuery);
  }

  @override
  void dispose() {
    _tabController.dispose();
    _searchController.dispose();
    _fromController.dispose();
    _toController.dispose();
    super.dispose();
  }

  Future<void> _runPlanner(AppState state) async {
    setState(() => _planning = true);
    final results = await state.planJourney(_fromController.text.trim(), _toController.text.trim());
    if (mounted) {
      setState(() {
        _journeyOptions = results;
        _planning = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final query = _searchController.text.trim();

    final matchingRoutes = state.routes.where((r) {
      if (query.isEmpty) return true;
      return state.fuzzyMatch(query, r.routeNumber) ||
          state.fuzzyMatch(query, r.routeName) ||
          state.fuzzyMatch(query, r.originName) ||
          state.fuzzyMatch(query, r.destinationName);
    }).toList();

    final matchingStops = state.allStops.where((s) {
      if (query.isEmpty) return false;
      return state.fuzzyMatch(query, s.stopName);
    }).toList();

    return Column(
      children: [
        TabBar(
          controller: _tabController,
          labelColor: NexaBusColors.secondaryBlue,
          indicatorColor: NexaBusColors.primaryBlue,
          tabs: const [
            Tab(text: 'Smart Bus Search'),
            Tab(text: 'Journey Planner'),
          ],
        ),
        Expanded(
          child: TabBarView(
            controller: _tabController,
            children: [
              // TAB 1: SMART BUS SEARCH
              ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  TextField(
                    controller: _searchController,
                    onChanged: (_) => setState(() {}),
                    onSubmitted: (val) => state.addRecentSearch(val),
                    decoration: InputDecoration(
                      hintText: 'Bus no, route, stop, or destination (typo-tolerant)',
                      prefixIcon: const Icon(Icons.search_rounded),
                      suffixIcon: _searchController.text.isNotEmpty
                          ? IconButton(
                              icon: const Icon(Icons.clear_rounded),
                              onPressed: () {
                                _searchController.clear();
                                setState(() {});
                              },
                            )
                          : null,
                    ),
                  ),
                  const SizedBox(height: 12),
                  const Text('Popular Bengaluru Destinations', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    children: _popularDestinations
                        .map((d) => ActionChip(
                              label: Text(d, style: const TextStyle(fontSize: 12)),
                              onPressed: () {
                                _searchController.text = d;
                                state.addRecentSearch(d);
                                setState(() {});
                              },
                            ))
                        .toList(),
                  ),
                  if (matchingStops.isNotEmpty) ...[
                    const SizedBox(height: 16),
                    const Text('Matching Bus Stops (Tap for Arrival Board)', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700)),
                    const SizedBox(height: 8),
                    ...matchingStops.map((stop) => Card(
                          margin: const EdgeInsets.only(bottom: 8),
                          child: ListTile(
                            leading: const Icon(Icons.departure_board_rounded, color: NexaBusColors.primaryBlue),
                            title: Text(stop.stopName, style: const TextStyle(fontWeight: FontWeight.w700)),
                            subtitle: Text('Stop ID: ${stop.stopCode ?? stop.id.substring(0, 6)}'),
                            trailing: const Icon(Icons.chevron_right_rounded),
                            onTap: () => Navigator.push(
                              context,
                              MaterialPageRoute(builder: (_) => StopDetailScreen(stop: stop)),
                            ),
                          ),
                        )),
                  ],
                  const SizedBox(height: 16),
                  Text('Matching Routes (${matchingRoutes.length})', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700)),
                  const SizedBox(height: 8),
                  if (matchingRoutes.isEmpty)
                    const Card(
                      child: Padding(
                        padding: EdgeInsets.all(20),
                        child: Text('No matching routes found. Try "500-D", "Majestic", or "Whitefield".'),
                      ),
                    )
                  else
                    ...matchingRoutes.map((route) {
                      final isFav = state.favouriteRouteIds.contains(route.id);
                      return Card(
                        margin: const EdgeInsets.only(bottom: 10),
                        child: ListTile(
                          leading: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                            decoration: BoxDecoration(
                              gradient: NexaBusColors.brandGradient,
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: Text(route.routeNumber, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
                          ),
                          title: Text('${route.originName} → ${route.destinationName}', style: const TextStyle(fontWeight: FontWeight.w700)),
                          subtitle: Text('${route.serviceType} • ${route.totalDistanceKm ?? '-'} km • ~${route.estimatedDurationMin ?? '-'} min'),
                          trailing: IconButton(
                            icon: Icon(
                              isFav ? Icons.favorite_rounded : Icons.favorite_border_rounded,
                              color: isFav ? NexaBusColors.statusOffline : NexaBusColors.textSecondary,
                            ),
                            onPressed: () => state.toggleFavouriteRoute(route.id),
                          ),
                        ),
                      );
                    }),
                ],
              ),

              // TAB 2: INTELLIGENT JOURNEY PLANNER
              ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  TextField(
                    controller: _fromController,
                    decoration: const InputDecoration(
                      labelText: 'Starting Location',
                      prefixIcon: Icon(Icons.trip_origin_rounded, color: NexaBusColors.primaryBlue),
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _toController,
                    decoration: const InputDecoration(
                      labelText: 'Destination',
                      prefixIcon: Icon(Icons.flag_rounded, color: NexaBusColors.purple),
                    ),
                  ),
                  const SizedBox(height: 14),
                  SizedBox(
                    height: 48,
                    child: ElevatedButton.icon(
                      onPressed: _planning ? null : () => _runPlanner(state),
                      icon: const Icon(Icons.route_rounded),
                      label: Text(_planning ? 'Planning...' : 'Find Best Routes'),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: NexaBusColors.secondaryBlue,
                        foregroundColor: Colors.white,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  if (_journeyOptions.isEmpty && !_planning)
                    const Card(
                      child: Padding(
                        padding: EdgeInsets.all(16),
                        child: Text(
                          'Enter your starting stop and destination (e.g. Hebbal → Central Silk Board) to compare direct, transfer, and Bus + Metro options.',
                          style: TextStyle(color: NexaBusColors.textSecondary),
                        ),
                      ),
                    )
                  else
                    ..._journeyOptions.map((opt) => Card(
                          margin: const EdgeInsets.only(bottom: 12),
                          child: Padding(
                            padding: const EdgeInsets.all(14),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                  children: [
                                    Chip(label: Text(opt.label, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12))),
                                    Text('~${opt.estimatedDurationMin} min',
                                        style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: NexaBusColors.secondaryBlue)),
                                  ],
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  '${opt.totalDistanceKm} km • ${opt.totalStops} stops • Walk ${opt.walkingDistanceMeters}m • ${opt.transfers} transfer(s)',
                                  style: const TextStyle(fontSize: 12, color: NexaBusColors.textSecondary),
                                ),
                                if (opt.transferLocations.isNotEmpty)
                                  Padding(
                                    padding: const EdgeInsets.only(top: 4),
                                    child: Text('Transfer at: ${opt.transferLocations.join(', ')}',
                                        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                                  ),
                                const Divider(height: 16),
                                ...opt.legs.map((leg) => Padding(
                                      padding: const EdgeInsets.only(bottom: 6),
                                      child: Row(
                                        children: [
                                          Icon(leg.mode == 'METRO' ? Icons.subway_rounded : Icons.directions_bus_rounded,
                                              size: 18, color: NexaBusColors.primaryBlue),
                                          const SizedBox(width: 8),
                                          Expanded(
                                            child: Text('${leg.routeNumber}: ${leg.fromStop} → ${leg.toStop} (${leg.stopsCount} stops)',
                                                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                                          ),
                                        ],
                                      ),
                                    )),
                                Text(
                                  opt.fare != null ? 'Fare: ₹${opt.fare!.toStringAsFixed(0)}' : opt.fareNote,
                                  style: const TextStyle(fontSize: 11, fontStyle: FontStyle.italic, color: NexaBusColors.textSecondary),
                                ),
                              ],
                            ),
                          ),
                        )),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }
}
