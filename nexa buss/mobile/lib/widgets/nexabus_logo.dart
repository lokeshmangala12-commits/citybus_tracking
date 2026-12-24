import 'package:flutter/material.dart';
import '../theme/nexabus_theme.dart';

/// Custom-painted NexaBus Brand Pin:
/// Blue-to-purple gradient location pin with a crisp white bus symbol inside.
class NexaBusPinLogo extends StatelessWidget {
  final double size;

  const NexaBusPinLogo({super.key, this.size = 64});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size * 1.15,
      child: Stack(
        alignment: Alignment.center,
        children: [
          CustomPaint(
            size: Size(size, size * 1.15),
            painter: _PinPainter(),
          ),
          Positioned(
            top: size * 0.22,
            child: Icon(
              Icons.directions_bus_rounded,
              color: Colors.white,
              size: size * 0.48,
            ),
          ),
        ],
      ),
    );
  }
}

class _PinPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final paint = Paint()
      ..shader = NexaBusColors.brandGradient.createShader(rect)
      ..style = PaintingStyle.fill;

    final w = size.width;
    final h = size.height;
    final r = w * 0.48;
    final center = Offset(w / 2, r);

    final path = Path()
      ..addArc(Rect.fromCircle(center: center, radius: r), 2.55, 4.32)
      ..quadraticBezierTo(w * 0.68, h * 0.85, w / 2, h)
      ..quadraticBezierTo(w * 0.32, h * 0.85, w / 2 - r * 0.83, r + r * 0.55)
      ..close();

    canvas.drawShadow(path, NexaBusColors.purple.withOpacity(0.35), 8, false);
    canvas.drawPath(path, paint);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
