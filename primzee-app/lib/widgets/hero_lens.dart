import 'package:flutter/material.dart';

import 'package:primzee/presentation/home/controller/opening_controller.dart';
import 'package:primzee/presentation/home/model/hero_move.dart';
import 'package:primzee/presentation/home/model/hero_size.dart';
import 'package:primzee/widgets/eye_clipper.dart';

/// One shade laid in the opening's eye: its photo ends softly just outside the iris, and where the lids cover it.
/// [opens]: it comes in from the pupil outwards.
class HeroLens extends StatelessWidget {
  const HeroLens(this.eye, this.size, {super.key, required this.opens});

  final String eye;
  final HeroSize size;
  final bool opens;

  static const _clear = Color(0x00000000), _full = Color(0xFF000000);

  /// A line on the lens, in irises from its middle, as a share of the square it's drawn in.
  static double _at(double irises) => .5 + irises / 2.36;

  @override
  Widget build(BuildContext context) {
    final hero = OpeningController.to;
    final lens = ShaderMask(
      blendMode: BlendMode.dstIn,
      shaderCallback: const RadialGradient(colors: [_full, _full, _clear], stops: [0, .86, 1]).createShader,
      child: ShaderMask(
        blendMode: BlendMode.dstIn,
        shaderCallback: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: const [_clear, _full, _full, _clear],
          stops: [_at(-.76), _at(-.58), _at(.82), _at(1)],
        ).createShader,
        child: size.lensOf(eye),
      ),
    );
    return SizedBox.square(
      dimension: size.lens,
      child: !opens || hero.kind != HeroMove.bloom
          ? lens
          : AnimatedBuilder(
              animation: hero.move,
              child: lens,
              builder: (_, lens) => ClipPath(
                clipper: EyeClipper.circle(
                  const Interval(0, .66, curve: Cubic(.4, 0, .3, 1)).transform(hero.move.value),
                  at: const Offset(.5, .5),
                  from: .3 / 2.36,
                  to: .5,
                ),
                child: lens,
              ),
            ),
    );
  }
}
