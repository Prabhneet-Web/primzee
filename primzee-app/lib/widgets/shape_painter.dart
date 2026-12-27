import 'dart:typed_data';

import 'package:flutter/rendering.dart';

import 'package:primzee/utils/svg_path.dart';

// The website's line drawings (components/shapes.tsx), in the same boxes: a frame's lens in 20 × 16 with the bridge
// on its right (the other lens is its mirror), lash lengths from the inner corner to the outer, curls in 24 × 16.
const _frames = {
  'round': 'M18 8A7 7 0 1 1 4 8a7 7 0 0 1 14 0Z',
  'oval': 'M18 8c0 3-3.4 5-8 5s-8-2-8-5 3.4-5 8-5 8 2 8 5Z',
  'square': 'M6 2h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z',
  'rectangle': 'M3 3.5h13a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2Z',
  'cat_eye': 'M1 2c5 0 12 .5 16 2 1.5 3-1 9-7 9S3 9 1 2Z',
  'aviator': 'M3 3h12c2 0 3 1.5 3 3 0 5-3.5 9-8 9S2 10 2 5c0-1.3.3-2 1-2Z',
  'browline': 'M2 3.5h16M3 5c0 5 2.5 9 7 9s7-4 7-9',
  'butterfly': 'M1 2h14c2 0 3 1.5 3 3 0 4-4 6-8 8-5 2-9-3-9-11Z',
  'geometric': 'M6 2h8l4 6-4 6H6L2 8l4-6Z',
};
const _lashes = {
  'natural': '345555543',
  'classic': '456777765',
  'wispy': '475859685',
  'cat_eye': '234567899',
  'doll_eye': '456898654',
  'volume': '6777888777766',
  'dramatic': '788999999887',
  'hybrid': '48585969585',
  'fox_eye': '1234568999',
  'russian_volume': '677888888776677',
  'mega_volume': '88999999999988',
  'wet_look': '37373939373',
  'manga': '39339339339',
};
const _curls = {
  'j': 'M2 13q12 1 18-2',
  'b': 'M2 13q12 1 17-4',
  'c': 'M2 13q13 1 15-7',
  'cc': 'M2 13q14 1 14-9',
  'd': 'M2 13q15 1 12-11',
  'dd': 'M2 13q17 0 10-12',
  'l': 'M2 13h8q5-1 7-10',
  'l_plus': 'M2 13h9q4-2 4-11',
  'm': 'M2 13h10q3-3 1-11',
  'u': 'M2 13q20 0 9-12q-2-1-4 1',
};

/// A frame shape, lash style or curl as the website draws it, in thin lines of [color].
class ShapePainter extends CustomPainter {
  ShapePainter(this.of, this.code, this.color, {this.stroke = 1.3});

  final String of, code;
  final Color color;

  /// How thick its line is, in the drawing's own units (it is 16 high).
  final double stroke;

  /// The drawing's box (40 × 16, a curl 24 × 16), or null when there's no drawing for this choice.
  static Size? box(String of, String code) => switch (of) {
    'frame_shape' when _frames.containsKey(code) => const Size(40, 16),
    'lash_style' when _lashes.containsKey(code) => const Size(40, 16),
    'lash_curl' when _curls.containsKey(code) => const Size(24, 16),
    _ => null,
  };

  @override
  void paint(Canvas canvas, Size size) {
    final box = ShapePainter.box(of, code);
    if (box == null) return;
    canvas.scale(size.width / box.width, size.height / box.height);
    final pen = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    if (_curls[code] case final curl? when of == 'lash_curl') return canvas.drawPath(svgPath(curl), pen);
    if (_frames[code] case final frame? when of == 'frame_shape') {
      final lens = svgPath(frame);
      canvas
        ..drawPath(lens, pen)
        ..drawPath(lens.transform(Float64List.fromList([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 40, 0, 0, 1])), pen)
        ..drawPath(svgPath('M18 6.5q2-1.5 4 0'), pen);
      return;
    }
    final lengths = _lashes[code]!;
    final lashes = svgPath('M4 12q16 5 32 0');
    for (var i = 0; i < lengths.length; i++) {
      final x = 4 + 32 * i / (lengths.length - 1), u = (x - 20) / 16, l = double.parse(lengths[i]);
      final y = 12 + 2.5 * (1 - u * u); // on the lid line
      lashes
        ..moveTo(x, y)
        ..relativeQuadraticBezierTo(u, -l * .7, (x - 20) / 5, -l * 1.2);
    }
    canvas.drawPath(lashes, pen);
  }

  @override
  bool shouldRepaint(ShapePainter old) => old.of != of || old.code != code || old.color != color;
}
