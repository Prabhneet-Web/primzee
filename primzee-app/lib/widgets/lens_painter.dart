import 'package:flutter/material.dart';

/// Paints a lens: a soft halo, an iris graded in the shade with fine streaks, a dark pupil and a highlight.
class LensPainter extends CustomPainter {
  LensPainter(this.colour);

  final Color colour;

  @override
  void paint(Canvas canvas, Size size) {
    final centre = size.center(Offset.zero);
    final r = size.shortestSide / 2;
    canvas.drawCircle(centre, r * .96, Paint()..color = colour.withValues(alpha: .08));
    final iris = Rect.fromCircle(center: centre, radius: r * .74);
    canvas.drawCircle(
      centre,
      r * .74,
      Paint()
        ..shader = RadialGradient(
          colors: [Color.lerp(colour, Colors.white, .35)!, colour, Color.lerp(colour, Colors.black, .45)!],
          stops: const [.3, .72, 1],
        ).createShader(iris),
    );
    final spoke = Paint()
      ..color = Colors.white.withValues(alpha: .18)
      ..strokeWidth = r * .012;
    for (var i = 0; i < 48; i++) {
      final a = i * 3.14159 * 2 / 48;
      final from = centre + Offset.fromDirection(a, r * .34), to = centre + Offset.fromDirection(a, r * .68);
      canvas.drawLine(from, to, spoke);
    }
    canvas.drawCircle(centre, r * .3, Paint()..color = const Color(0xFF141414));
    canvas.drawCircle(
      centre + Offset(-r * .12, -r * .14),
      r * .07,
      Paint()..color = Colors.white.withValues(alpha: .7),
    );
  }

  @override
  bool shouldRepaint(LensPainter old) => old.colour != colour;
}
