import 'package:flutter/material.dart';

import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_theme.dart';

/// The line that draws itself along a button or a message while she waits.
class WaitingLine extends StatelessWidget {
  const WaitingLine({super.key});

  @override
  Widget build(BuildContext context) => TweenAnimationBuilder<double>(
    tween: Tween(begin: 0, end: .9),
    duration: AppMotion.of(context, const Duration(milliseconds: 1600)),
    curve: AppMotion.open,
    builder: (_, drawn, line) =>
        Transform.scale(scaleX: drawn, alignment: AlignmentDirectional.centerStart, child: line),
    child: Container(
      height: 3,
      decoration: BoxDecoration(color: context.colors.onCta, borderRadius: BorderRadius.circular(2)),
    ),
  );
}
