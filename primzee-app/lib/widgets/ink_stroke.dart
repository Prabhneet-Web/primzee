import 'package:flutter/material.dart';

/// One stroke of ink under the chosen word of a row, shaped like a closed lid: [at].dx from the row's start, [at].dy
/// wide.
class InkStroke extends CustomPainter {
  const InkStroke({required this.at, required this.color, required this.rtl, this.height = 5, this.lift = 0});

  final Offset at;
  final Color color;
  final bool rtl;
  final double height, lift;

  @override
  void paint(Canvas canvas, Size size) => canvas.drawOval(
    Rect.fromLTWH(rtl ? size.width - at.dx - at.dy : at.dx, size.height - height - lift, at.dy, height),
    Paint()..color = color,
  );

  @override
  bool shouldRepaint(InkStroke old) => old.at != at || old.color != color || old.rtl != rtl;
}
