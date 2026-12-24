import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/app_state.dart';
import '../theme/nexabus_theme.dart';
import 'stop_detail_screen.dart';

class FavouritesScreen extends StatelessWidget {
  const FavouritesScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final favRoutes = state.routes.where((r) => state.favouriteRouteIds.contains(r.id)).toList();
    final favStops = state.allStops.where((s) => state.favouriteStopIds.contains(s.id)).toList();

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const Text('Favourites', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
        const SizedBox(height: 6),
        const Text(
          'Quick access to your saved BMTC routes and bus stop arrival boards.',
          style: TextStyle(color: NexaBusColors.textSecondary, fontSize: 13),
        ),
        const SizedBox(height: 18),
        const Text('Favourite Bus Stops', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
        const SizedBox(height: 8),
        if (favStops.isEmpty)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(16),
              child: Text('No favourite stops yet. Open any bus stop to save it.'),
            ),
          )
        else
          ...favStops.map((stop) => Card(
                margin: const EdgeInsets.only(bottom: 10),
                child: ListTile(
                  onTap: () => Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => StopDetailScreen(stop: stop)),
                  ),
                  leading: const CircleAvatar(
                    backgroundColor: Color(0x1A1565C0),
                    child: Icon(Icons.departure_board_rounded, color: NexaBusColors.primaryBlue, size: 20),
                  ),
                  title: Text(stop.stopName, style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: Text('Stop ID: ${stop.stopCode ?? stop.id.substring(0, 6)} • Tap for Live Arrival Board'),
                  trailing: IconButton(
                    icon: const Icon(Icons.delete_outline_rounded, color: NexaBusColors.statusOffline),
                    onPressed: () => state.toggleFavouriteStop(stop.id),
                  ),
                ),
              )),
        const SizedBox(height: 18),
        const Text('Favourite Routes', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
        const SizedBox(height: 8),
        if (favRoutes.isEmpty)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(24),
              child: Column(
                children: [
                  Icon(Icons.favorite_outline_rounded, size: 42, color: NexaBusColors.textSecondary),
                  SizedBox(height: 8),
                  Text('No favourite routes yet', style: TextStyle(fontWeight: FontWeight.w700)),
                  SizedBox(height: 4),
                  Text('Tap the heart icon on any BMTC route to save it here.', textAlign: TextAlign.center),
                ],
              ),
            ),
          )
        else
          ...favRoutes.map((route) => Card(
                margin: const EdgeInsets.only(bottom: 12),
                child: ListTile(
                  leading: CircleAvatar(
                    backgroundColor: NexaBusColors.primaryBlue.withOpacity(0.12),
                    child: Text(route.routeNumber, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800)),
                  ),
                  title: Text('${route.originName} → ${route.destinationName}', style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: Text('${route.serviceType} • Approach alerts enabled'),
                  trailing: IconButton(
                    icon: const Icon(Icons.delete_outline_rounded, color: NexaBusColors.statusOffline),
                    onPressed: () => state.toggleFavouriteRoute(route.id),
                  ),
                ),
              )),
      ],
    );
  }
}
