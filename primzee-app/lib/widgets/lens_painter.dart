import 'dart:math';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';

/// Paints the website's lens illustration (LensSvg, on its 400 × 400 board): a clear dome, the coloured ring in it with its
/// fine fibres and an open middle, and the light on its edge. [solid]: on something light it is seen whole, with its
/// shadow; otherwise the dome is only a hint, as on the website's dark bands.
class LensPainter extends CustomPainter {
  LensPainter(this.colour, {this.solid = false});

  final Color colour;
  final bool solid;

  static const _middle = Offset(200, 200), _dark = Color(0xFF140C08);

  /// Where each fibre runs: the website's own geometry from the same seed, so the ring looks the same.
  static final _fibres = () {
    var seed = 7;
    double rand() => (seed = (seed * 16807) % 2147483647) / 2147483647;
    return List.generate(190, (i) {
      final a = i / 190 * pi * 2 + rand() * .03, from = 34 + rand() * 10, to = 68 + rand() * 26;
      final bend = (rand() - .5) * .14;
      return (_middle + Offset.fromDirection(a, from * 1.27), _middle + Offset.fromDirection(a + bend, to * 1.27));
    });
  }();

  @override
  void paint(Canvas canvas, Size size) {
    canvas
      ..save()
      ..scale(size.width / 400, size.height / 400);
    final dome = Rect.fromCircle(center: _middle, radius: 168);
    if (solid) {
      canvas.drawOval(
        Rect.fromCenter(center: const Offset(200, 384), width: 248, height: 20),
        Paint()
          ..color = Colors.black.withValues(alpha: .18)
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 9),
      );
    }
    final faint = solid ? 1.0 : .16;
    canvas.drawOval(
      dome,
      Paint()
        ..shader = RadialGradient(
          center: const Alignment(-.16, -.28),
          radius: .72,
          colors: [
            Colors.white.withValues(alpha: .96 * faint),
            const Color(0xFFEEF1F3).withValues(alpha: .6 * faint),
            const Color(0xFFC9D1D7).withValues(alpha: .95 * faint),
          ],
          stops: const [0, .72, 1],
        ).createShader(dome),
    );

    // The ring: everything between the open middle and its dark edge.
    canvas
      ..save()
      ..clipPath(
        Path()
          ..fillType = PathFillType.evenOdd
          ..addOval(dome)
          ..addOval(Rect.fromCircle(center: _middle, radius: 46)),
      );
    final light = Color.lerp(colour, Colors.white, .42)!, deep = Color.lerp(colour, const Color(0xFF120A06), .58)!;
    canvas.drawCircle(
      _middle,
      122,
      Paint()
        ..shader = ui.Gradient.radial(_middle, 122, [light, light, colour, deep, _dark], const [0, .44, .7, .93, 1]),
    );
    final fibre = Paint()..strokeWidth = 1.2;
    for (final (i, (from, to)) in _fibres.indexed) {
      fibre.color = i % 3 == 0 ? const Color(0x420A0604) : const Color(0x2EFFFFFF);
      canvas.drawLine(from, to, fibre);
    }
    // A dotted collar around the middle.
    final collar = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 3.8
      ..color = light.withValues(alpha: .6);
    for (var i = 0; i < 47; i++) {
      canvas.drawArc(Rect.fromCircle(center: _middle, radius: 66), i * pi * 2 / 47, .038, false, collar);
    }
    canvas
      ..drawCircle(
        _middle,
        121,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 5
          ..color = _dark.withValues(alpha: .5),
      )
      ..restore();

    final edge = Paint()..style = PaintingStyle.stroke;
    canvas
      ..drawCircle(
        _middle,
        167,
        edge
          ..strokeWidth = 2.5
          ..color = Colors.white.withValues(alpha: solid ? .9 : .3),
      )
      ..drawArc(
        Rect.fromCircle(center: _middle, radius: 134),
        pi + .53,
        1.03,
        false,
        edge
          ..strokeWidth = 11
          ..strokeCap = StrokeCap.round
          ..shader = ui.Gradient.linear(
            const Offset(90, 66),
            const Offset(198, 132),
            [Colors.white.withValues(alpha: .95), Colors.white.withValues(alpha: 0)],
            const [0, .6],
          ),
      )
      ..translate(284, 270)
      ..rotate(-38 * pi / 180)
      ..drawOval(
        Rect.fromCenter(center: Offset.zero, width: 30, height: 14),
        Paint()..color = Colors.white.withValues(alpha: .6),
      )
      ..restore();
  }

  @override
  bool shouldRepaint(LensPainter old) => old.colour != colour || old.solid != solid;
}
