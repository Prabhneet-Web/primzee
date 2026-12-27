import 'package:flutter/rendering.dart';

/// Thin measuring lines on a picture, drawn as a pen would: [drawn] 0 → 1 draws the first one and, a little later, the
/// rest. Each is a run of points, as shares of the box.
class DimPainter extends CustomPainter {
  const DimPainter(this.lines, this.color, this.drawn);

  final List<List<Offset>> lines;
  final Color color;
  final double drawn;

  @override
  void paint(Canvas canvas, Size size) {
    final pen = Paint()
      ..color = color
      ..strokeWidth = 1
      ..style = PaintingStyle.stroke;
    for (final (i, points) in lines.indexed) {
      final line = Path()..addPolygon([for (final p in points) p.scale(size.width, size.height)], false);
      final part = ((drawn - (i == 0 ? 0 : .2)) / .8).clamp(0.0, 1.0);
      for (final metric in line.computeMetrics()) {
        canvas.drawPath(metric.extractPath(0, metric.length * part), pen);
      }
    }
  }

  @override
  bool shouldRepaint(DimPainter old) => old.drawn != drawn || old.color != color || old.lines != lines;
}
