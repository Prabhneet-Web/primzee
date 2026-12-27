import 'package:flutter/material.dart';

import 'package:primzee/presentation/home/controller/opening_controller.dart';
import 'package:primzee/presentation/home/model/hero_move.dart';
import 'package:primzee/presentation/home/model/hero_size.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/eye_clipper.dart';
import 'package:primzee/widgets/hero_eye.dart';
import 'package:primzee/widgets/hero_face.dart';

/// The opening's picture: one large eye, or somebody wearing it, always looking at you from the same place, and dark
/// where the words stand. The photos are only cropped, faded and moved.
class HeroStage extends StatelessWidget {
  const HeroStage(this.size, {super.key});

  final HeroSize size;

  /// How much of the photo shows on the way down: little behind the two lines of words, all of it at the eyes.
  static const _shows = [(0.0, .04), (.12, .1), (.21, .4), (.33, 1.0), (.64, 1.0), (.79, .36), (.9, .08), (.98, .0)];

  @override
  Widget build(BuildContext context) {
    final hero = OpeningController.to,
        band = context.colors.band,
        rtl = Directionality.of(context) == TextDirection.rtl;
    final shown = [?hero.was, hero.now], side = size.iris * 5.2 / size.wide;
    return GestureDetector(
      onHorizontalDragStart: (d) => hero.swipeFrom(d.localPosition.dx),
      onHorizontalDragUpdate: (d) => hero.swipeTo(d.localPosition.dx, rtl: rtl),
      behavior: HitTestBehavior.opaque,
      child: SizedBox(
        key: hero.stage,
        width: size.wide,
        height: size.tall,
        child: RepaintBoundary(
          child: ClipRect(
            child: AnimatedBuilder(
              animation: Listenable.merge([hero.lids, if (hero.kind == HeroMove.first) hero.move]),
              builder: (_, pictures) {
                final first = hero.kind == HeroMove.first && hero.move.isAnimating, t = hero.move.value;
                final small = size.iris / size.wide;
                return ClipPath(
                  clipBehavior: first || hero.lids.value < 1 ? Clip.antiAlias : Clip.none,
                  clipper: !first
                      ? EyeClipper(hero.lids.value, at: const Offset(.5, .5))
                      // First sight: the iris alone, then the whole eye.
                      : t < .42
                      ? EyeClipper.circle(
                          const Cubic(.2, .7, .2, 1).transform(t / .42),
                          at: const Offset(.5, .5),
                          from: small * .2,
                          to: small,
                        )
                      : EyeClipper.circle(
                          const Interval(.42, 1, curve: Cubic(.65, 0, .25, 1)).transform(t),
                          at: const Offset(.5, .5),
                          from: small,
                          to: 1,
                        ),
                  child: pictures,
                );
              },
              child: hero.seen
                  ? Stack(
                      alignment: Alignment.center,
                      children: [
                        if (shown.any(hero.isEye)) HeroEye(size),
                        for (final at in shown)
                          if (!hero.isEye(at))
                            HeroFace(hero.looks[at.i].face, size, key: ValueKey(at), opens: at == hero.now),
                        Positioned.fill(
                          child: DecoratedBox(
                            decoration: BoxDecoration(
                              gradient: LinearGradient(
                                begin: Alignment(-side, 0),
                                end: Alignment(side, 0),
                                colors: [band, band.withValues(alpha: 0), band.withValues(alpha: 0), band],
                                stops: const [0, .077, .923, 1],
                              ),
                            ),
                          ),
                        ),
                        Positioned.fill(
                          child: DecoratedBox(
                            decoration: BoxDecoration(
                              gradient: LinearGradient(
                                begin: Alignment.topCenter,
                                end: Alignment.bottomCenter,
                                colors: [for (final (_, shows) in _shows) band.withValues(alpha: 1 - shows)],
                                stops: [for (final (at, _) in _shows) at],
                              ),
                            ),
                          ),
                        ),
                      ],
                    )
                  : null,
            ),
          ),
        ),
      ),
    );
  }
}
