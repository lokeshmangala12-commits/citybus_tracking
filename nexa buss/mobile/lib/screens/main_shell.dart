import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/app_state.dart';
import '../theme/nexabus_theme.dart';
import 'home_screen.dart';
import 'live_map_screen.dart';
import 'routes_screen.dart';
import 'favourites_screen.dart';
import 'pass_ticket_screen.dart';
import 'profile_screen.dart';

class MainShell extends StatefulWidget {
  const MainShell({super.key});

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  int _tabIndex = 0;
  String _routeQuery = '';

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();

    final screens = [
      HomeScreen(
        onNavigateTab: (idx) => setState(() => _tabIndex = idx),
        onSearchSelected: (q) => setState(() {
          _routeQuery = q;
          _tabIndex = 2;
        }),
      ),
      const LiveMapScreen(),
      RoutesScreen(initialQuery: _routeQuery),
      const PassTicketScreen(),
      const FavouritesScreen(),
      const ProfileScreen(),
    ];

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            if (state.isOffline)
              Container(
                width: double.infinity,
                color: NexaBusColors.statusOffline,
                padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 16),
                child: const Text(
                  'No internet connection • Showing cached data',
                  style: TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w600),
                  textAlign: TextAlign.center,
                ),
              ),
            Expanded(child: screens[_tabIndex]),
          ],
        ),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tabIndex,
        onDestinationSelected: (idx) => setState(() => _tabIndex = idx),
        backgroundColor: Colors.white,
        indicatorColor: NexaBusColors.primaryBlue.withOpacity(0.14),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home_rounded), label: 'Home'),
          NavigationDestination(icon: Icon(Icons.map_outlined), selectedIcon: Icon(Icons.map_rounded), label: 'Live Map'),
          NavigationDestination(icon: Icon(Icons.alt_route_outlined), selectedIcon: Icon(Icons.alt_route_rounded), label: 'Routes'),
          NavigationDestination(icon: Icon(Icons.qr_code_2_outlined), selectedIcon: Icon(Icons.qr_code_2_rounded), label: 'Pass/Tickets'),
          NavigationDestination(icon: Icon(Icons.favorite_outline_rounded), selectedIcon: Icon(Icons.favorite_rounded), label: 'Favourites'),
          NavigationDestination(icon: Icon(Icons.person_outline_rounded), selectedIcon: Icon(Icons.person_rounded), label: 'Profile'),
        ],
      ),
    );
  }
}
