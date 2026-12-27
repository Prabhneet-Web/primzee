import 'package:flutter/material.dart';

import 'package:primzee/presentation/home/controller/opening_controller.dart';
import 'package:primzee/presentation/home/model/hero_move.dart';
import 'package:primzee/presentation/home/model/hero_size.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/widgets/hero_face.dart';
import 'package:primzee/widgets/hero_lens.dart';

/// The opening's one large eye. Another shade is only another iris laid in it: the lids and the skin stay. When somebody
/// wearing it comes, the camera draws back from here ([HeroFace] is the other half of that move).
class HeroEye extends StatelessWidget {
  const HeroEye(this.size, {super.key});

  final HeroSize size;

  @override
  Widget build(BuildContext context) {
    final hero = OpeningController.to;
    final shades = [
      for (final at in [?hero.was, hero.now])
        if (hero.isEye(at)) at.i,
    ];
    final eye = SizedBox(
      width: size.photo,
      height: size.tall,
      child: Stack(
        alignment: Alignment.center,
        children: [
          size.eye(hero.looks.first.eye),
          for (final (n, i) in shades.indexed)
            if (n > 0 || i > 0) HeroLens(hero.looks[i].eye, size, key: ValueKey(i), opens: i == hero.now.i),
        ],
      ),
    );
    if (hero.kind != HeroMove.pullBack || hero.isEye(hero.now)) return eye;
    final (:dx, :dy, :tilt) = HeroFace.pupilOf(hero.look.face, size);
    return AnimatedBuilder(
      animation: hero.move,
      child: eye,
      builder: (_, eye) {
        final t = AppMotion.open.transform(hero.move.value), scale = 1 + (1 / HeroFace.zoom - 1) * t;
        return Transform(
          alignment: Alignment.center,
          transform: Matrix4.translationValues(dx * t, dy * t, 0)
            ..rotateZ(tilt * t)
            ..scaleByDouble(scale, scale, 1, 1),
          child: eye,
        );
      },
    );
  }
}
