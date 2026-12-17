import 'package:flutter/rendering.dart';

/// A tick drawn from its short arm to the tip of its long one; [progress] 0 → 1 draws it as a pen would.
class CheckPainter extends CustomPainter {
  const CheckPainter(this.progress, this.color);

  final double progress;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final path = Path()
      ..moveTo(size.width * .27, size.height * .52)
      ..lineTo(size.width * .44, size.height * .68)
      ..lineTo(size.width * .74, size.height * .36);
    final drawn = Path();
    var left = path.computeMetrics().fold<double>(0, (sum, m) => sum + m.length) * progress;
    for (final metric in path.computeMetrics()) {
      final take = left.clamp(0, metric.length).toDouble();
      drawn.addPath(metric.extractPath(0, take), Offset.zero);
      left -= take;
    }
    canvas.drawPath(
      drawn,
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = size.width * .055
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round,
    );
  }

  @override
  bool shouldRepaint(CheckPainter old) => old.progress != progress || old.color != color;
}
