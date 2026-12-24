import 'package:flutter/material.dart';
import '../models/bus_models.dart';
import '../theme/nexabus_theme.dart';

class GpsStatusBadge extends StatelessWidget {
  final GpsStatus status;

  const GpsStatusBadge({super.key, required this.status});

  @override
  Widget build(BuildContext context) {
    late Color color;
    late String label;

    switch (status) {
      case GpsStatus.live:
        color = NexaBusColors.statusLive;
        label = 'LIVE';
        break;
      case GpsStatus.delayed:
        color = NexaBusColors.statusDelayed;
        label = 'DELAYED';
        break;
      case GpsStatus.offline:
        color = NexaBusColors.statusOffline;
        label = 'OFFLINE';
        break;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: color.withOpacity(0.12),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: color.withOpacity(0.4)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(width: 7, height: 7, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
          const SizedBox(width: 5),
          Text(
            label,
            style: TextStyle(color: color, fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 0.4),
          ),
        ],
      ),
    );
  }
}
