import 'package:flutter/rendering.dart';

import 'package:primzee/utils/app_motion.dart';

/// A lash's lengths to scale: a stem for each [heights] (shares of the box), a dot on it, the line they make and the lid
/// under them. [drawn] 0 → 1: the stems grow one after another, then the line runs over them.
class LashPainter extends CustomPainter {
  const LashPainter(this.heights, {required this.ink, required this.lid, required this.drawn});

  final List<double> heights;
  final Color ink, lid;
  final double drawn;

  @override
  void paint(Canvas canvas, Size size) {
    Offset top(int i) => Offset(size.width * i / 2, size.height * (1 - heights[i]));
    final pen = Paint()
      ..color = ink
      ..style = PaintingStyle.stroke;
    canvas.drawLine(
      Offset(-size.width * .06, size.height),
      Offset(size.width * 1.06, size.height),
      Paint()..color = lid,
    );
    for (var i = 0; i < 3; i++) {
      final grown = AppMotion.open.transform(((drawn - i * .16) / .6).clamp(0, 1)),
          foot = Offset(top(i).dx, size.height);
      canvas
        ..drawLine(foot, Offset.lerp(foot, top(i), grown)!, pen)
        ..drawCircle(top(i), 4, Paint()..color = ink);
    }
    final middle = top(1) * 2 - (top(0) + top(2)) / 2; // through the middle dot
    final line = Path()
      ..moveTo(top(0).dx, top(0).dy)
      ..quadraticBezierTo(middle.dx, middle.dy, top(2).dx, top(2).dy);
    for (final metric in line.computeMetrics()) {
      final part = AppMotion.close.transform(((drawn - .2) / .8).clamp(0, 1));
      canvas.drawPath(metric.extractPath(0, metric.length * part), pen..strokeWidth = 1.5);
    }
  }

  @override
  bool shouldRepaint(LashPainter old) =>
      old.drawn != drawn || old.ink != ink || old.lid != lid || old.heights != heights;
}
