import 'package:flutter/material.dart';

import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/lens_painter.dart';

/// The lens drawn in its shade, the website's lens illustration. [solid]: it stands on something light (a plate).
class LensArt extends StatelessWidget {
  const LensArt(this.hex, {super.key, this.label, this.solid = false});

  final String hex;
  final String? label;
  final bool solid;

  @override
  Widget build(BuildContext context) => Semantics(
    label: label,
    image: label != null,
    child: AspectRatio(
      aspectRatio: 1,
      child: CustomPaint(painter: LensPainter(hexColor(hex), solid: solid)),
    ),
  );
}
