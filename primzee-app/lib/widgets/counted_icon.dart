import 'dart:math';

import 'package:flutter/material.dart';

import 'package:primzee/utils/app_motion.dart';

/// An icon with a number at its top end (the bag's pieces). Each time [added] grows the icon gives a little and the
/// number pops, as the website's bag when something lands in it.
class CountedIcon extends StatelessWidget {
  const CountedIcon({super.key, required this.icon, required this.count, this.added = 0});

  final Widget icon;
  final int count, added;

  static final _pop = TweenSequence([
    TweenSequenceItem(tween: Tween(begin: .4, end: 1.25), weight: 1),
    TweenSequenceItem(tween: Tween(begin: 1.25, end: 1.0), weight: 1),
  ]);

  @override
  Widget build(BuildContext context) => TweenAnimationBuilder<double>(
    tween: Tween(end: added.toDouble()), // no begin: on a page that only just opened it stays still
    duration: AppMotion.of(context, const Duration(milliseconds: 420)),
    builder: (_, at, icon) {
      final t = max(0.0, 1 - (added - at));
      final give = sin(pi * min(1, t * 420 / 320)); // the icon is done first
      return Stack(
        clipBehavior: Clip.none,
        children: [
          Transform(
            alignment: Alignment.center,
            transform: Matrix4.translationValues(0, 3 * give, 0)..scaleByDouble(1 + .06 * give, 1 - .1 * give, 1, 1),
            child: icon,
          ),
          if (count > 0)
            PositionedDirectional(
              top: -6,
              start: 13,
              child: Transform.scale(
                scale: _pop.transform(t),
                child: Badge(label: Text('$count')),
              ),
            ),
        ],
      );
    },
    child: icon,
  );
}
