import 'dart:math';

import 'package:flutter/material.dart';

import 'package:primzee/widgets/page_way.dart';
import 'package:primzee/widgets/eye_clipper.dart';

/// The second picture of a frame or a lash: it doesn't slide in. The product stays where it lies on its plate and the
/// photo of somebody wearing it opens behind it from the eyes, as far as the finger pulls, or all the way with one tap.
class WearIn extends StatelessWidget {
  const WearIn({super.key, required this.pages, required this.plate, required this.worn, required this.eyes, this.own});

  final PageController pages;

  /// The first picture again, and the photo that opens over it.
  final Widget plate, worn;

  /// Where her eyes are, from the top of the stage.
  final double eyes;

  /// A frame once more over the opening photo, without its white ground, until it's the one on her face.
  final Widget? own;

  static const _shut = Size.zero, _slit = Size(.4, .09), _wide = Size(1.3, 1.3);

  /// The frame's ink alone, over white: the lighter, the clearer, so its ground goes, white or see-through.
  static const _ink = ColorFilter.matrix([
    ...[1, 0, 0, 0, 0],
    ...[0, 1, 0, 0, 0],
    ...[0, 0, 1, 0, 0],
    ...[-.2126, -.7152, -.0722, 0, 255],
  ]);

  @override
  Widget build(BuildContext context) => PageWay(
    pages: pages,
    builder: (context, t) {
      if (t == 1) return worn;
      final first = t < .12;
      final clipper = EyeClipper(
        first ? max(0, (t - .02) / .1) : (t - .12) / .88,
        at: Offset(.5, eyes),
        from: first ? _shut : _slit,
        to: first ? _slit : _wide,
      );
      return Stack(
        fit: StackFit.expand,
        children: [
          plate,
          ClipPath(clipper: clipper, child: worn),
          if (own != null && t < .9)
            ClipPath(
              clipper: clipper,
              child: Opacity(
                opacity: ((.9 - t) / .35).clamp(0, 1),
                child: ColorFiltered(
                  colorFilter: _ink,
                  child: ColoredBox(color: Colors.white, child: own),
                ),
              ),
            ),
        ],
      );
    },
  );
}
