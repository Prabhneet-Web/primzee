import 'package:flutter/material.dart';

/// A pill with a dashed edge: a choice that can't be had right now.
class DashedPill extends StadiumBorder {
  const DashedPill({super.side});

  @override
  DashedPill copyWith({BorderSide? side}) => DashedPill(side: side ?? this.side);

  @override
  void paint(Canvas canvas, Rect rect, {TextDirection? textDirection}) {
    final pen = side.toPaint();
    for (final edge in getInnerPath(rect.deflate(-side.strokeInset / 2)).computeMetrics()) {
      for (var at = 0.0; at < edge.length; at += 7) {
        canvas.drawPath(edge.extractPath(at, at + 4), pen);
      }
    }
  }
}
