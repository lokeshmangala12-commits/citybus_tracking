import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/app_state.dart';
import '../theme/nexabus_theme.dart';
import '../widgets/nexabus_logo.dart';

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                const NexaBusPinLogo(size: 44),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(state.userName, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                      Text(
                        state.userEmail.isEmpty ? 'Bengaluru Commuter Account' : state.userEmail,
                        style: const TextStyle(color: NexaBusColors.textSecondary, fontSize: 13),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        Card(
          child: Column(
            children: [
              ListTile(
                leading: const Icon(Icons.location_on_outlined, color: NexaBusColors.primaryBlue),
                title: const Text('Location Permission'),
                subtitle: Text(state.currentLocation.hasPermission ? 'Granted' : 'Using default Bengaluru center'),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.sensors_rounded, color: NexaBusColors.secondaryBlue),
                title: const Text('Transit Data Source'),
                subtitle: Text(state.isDemoMode ? 'DEMO Simulation Mode' : 'Live BMTC Telemetry'),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.notifications_active_outlined, color: NexaBusColors.purple),
                title: const Text('Firebase Cloud Messaging'),
                subtitle: const Text('Stop approach & service disruption alerts'),
              ),
            ],
          ),
        ),
        const SizedBox(height: 20),
        OutlinedButton.icon(
          onPressed: state.signOut,
          icon: const Icon(Icons.logout_rounded),
          label: const Text('Sign Out'),
          style: OutlinedButton.styleFrom(
            foregroundColor: NexaBusColors.statusOffline,
            minimumSize: const Size(double.infinity, 48),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
          ),
        ),
      ],
    );
  }
}
