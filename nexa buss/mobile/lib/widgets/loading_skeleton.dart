import 'package:flutter/material.dart';
import '../theme/nexabus_theme.dart';

class LoadingSkeletonCard extends StatelessWidget {
  final double height;
  const LoadingSkeletonCard({super.key, this.height = 88});

  @override
  Widget build(BuildContext context) {
    return Container(
      height: height,
      margin: const EdgeInsets.only(bottom: 12),
      decoration: BoxDecoration(
        color: NexaBusColors.surfaceGrey,
        borderRadius: BorderRadius.circular(16),
      ),
    );
  }
}
