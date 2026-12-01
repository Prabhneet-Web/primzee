import 'package:flutter/material.dart';

import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/lens_painter.dart';

/// The lens drawn in its shade, the website's lens illustration: an iris ring around a dark pupil.
class LensArt extends StatelessWidget {
  const LensArt(this.hex, {super.key, this.label});

  final String hex;
  final String? label;

  @override
  Widget build(BuildContext context) => Semantics(
    label: label,
    image: label != null,
    child: AspectRatio(aspectRatio: 1, child: CustomPaint(painter: LensPainter(hexColor(hex)))),
  );
}
