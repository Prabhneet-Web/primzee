import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import 'package:primzee/presentation/home/controller/opening_controller.dart';
import 'package:primzee/presentation/home/model/hero_move.dart';
import 'package:primzee/presentation/home/model/hero_size.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/photo_place.dart';

/// Somebody in the opening, by her eyes. [opens]: she comes in as the opening moves: out of the close-up (her pupil
/// starts where the large eye's is, and as large, and her head turns level on the way), or, after somebody else, the
/// frame first and then the person around it.
class HeroFace extends StatelessWidget {
  const HeroFace(this.photo, this.size, {super.key, required this.opens});

  final String photo;
  final HeroSize size;
  final bool opens;

  /// The large eye against hers: an iris is as wide as .19 of the way between the pupils.
  static const zoom = 1 / (.68 * .19);

  /// Her pupil from the middle of the picture, and how her head leans.
  /// ponytail: as if every photo were square; on the others it's a pixel or two while she moves.
  static ({double dx, double dy, double tilt}) pupilOf(String photo, HeroSize size) {
    final face = HeroSize.faceOf(photo), from = (face.pupil - face.at) * size.faceWidth(photo);
    return (dx: from.dx, dy: from.dy, tilt: face.tilt);
  }

  @override
  Widget build(BuildContext context) {
    final hero = OpeningController.to, band = context.colors.band, wide = size.faceWidth(photo);
    final clear = band.withValues(alpha: 0);
    // No edge of the photo shows: it ends in the band's own black.
    final person = PhotoPlace(
      at: HeroSize.faceOf(photo).at,
      to: const Offset(.5, .5),
      width: wide / size.wide,
      cover: false,
      child: Stack(
        children: [
          NetImage.tall(photo, width: wide),
          for (final fade in [
            LinearGradient(colors: [band, clear, clear, band], stops: const [0, .14, .86, 1]),
            LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [band, clear],
              stops: const [0, .24],
            ),
          ])
            Positioned.fill(
              child: DecoratedBox(decoration: BoxDecoration(gradient: fade)),
            ),
        ],
      ),
    );
    if (!opens || (hero.kind != HeroMove.pullBack && hero.kind != HeroMove.putOn)) return person;
    final (:dx, :dy, :tilt) = pupilOf(photo, size);
    return AnimatedBuilder(
      animation: hero.move,
      child: person,
      builder: (_, person) {
        final at = hero.move.value;
        if (at == 1) return person!;
        if (hero.kind == HeroMove.pullBack) {
          final t = AppMotion.open.transform(at), rest = 1 - t, scale = 1 + (zoom - 1) * rest;
          return Opacity(
            opacity: (t / .24).clamp(0, 1),
            child: Transform(
              alignment: Alignment.center,
              origin: Offset(dx, dy),
              transform: Matrix4.translationValues(-dx * rest, -dy * rest, 0)
                ..rotateZ(-tilt * rest)
                ..scaleByDouble(scale, scale, 1, 1),
              child: person,
            ),
          );
        }
        final t = const Interval(.24, 1, curve: Cubic(.5, 0, .2, 1)).transform(at), end = 1.5 * wide;
        final across = ui.lerpDouble(size.pupils * 3.2, end, t)!, down = ui.lerpDouble(size.pupils * 1.6, end, t)!;
        return Opacity(
          opacity: (at / .24).clamp(0, 1),
          child: ShaderMask(
            blendMode: BlendMode.dstIn,
            shaderCallback: (box) => ui.Gradient.radial(
              Offset.zero,
              1,
              const [Color(0xFF000000), Color(0x00000000)],
              const [.7, 1],
              TileMode.clamp,
              (Matrix4.translationValues(box.center.dx, box.center.dy, 0)..scaleByDouble(across, down, 1, 1)).storage,
            ),
            child: person,
          ),
        );
      },
    );
  }
}
