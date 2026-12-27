import 'dart:math';

import 'package:flutter/widgets.dart';

/// An empty place for one more: a circle of dashes.
class DashedCircle extends CustomPainter {
  const DashedCircle(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final pen = Paint()
      ..style = PaintingStyle.stroke
      ..color = color;
    const dashes = 18, step = 2 * pi / dashes;
    for (var i = 0; i < dashes; i++) {
      canvas.drawArc((Offset.zero & size).deflate(.5), i * step, step * .55, false, pen);
    }
  }

  @override
  bool shouldRepaint(DashedCircle old) => old.color != color;
}
