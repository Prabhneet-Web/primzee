import 'package:flutter/material.dart';

import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_theme.dart';

/// Where she is among the pictures of a stage: a thin line under them, one part for each, hers in [tone].
class StageLine extends StatelessWidget {
  const StageLine({super.key, required this.count, required this.at, required this.tone});

  final int count, at;
  final Color tone;

  static const _part = 32.0;

  @override
  Widget build(BuildContext context) => Container(
    width: _part * count,
    height: 3,
    alignment: AlignmentDirectional.centerStart,
    decoration: BoxDecoration(color: context.colors.line, borderRadius: BorderRadius.circular(2)),
    child: AnimatedSlide(
      offset: Offset(Directionality.of(context) == TextDirection.rtl ? -at.toDouble() : at.toDouble(), 0),
      duration: AppMotion.of(context, const Duration(milliseconds: 300)),
      curve: AppMotion.open,
      child: Container(
        width: _part,
        decoration: BoxDecoration(color: tone, borderRadius: BorderRadius.circular(2)),
      ),
    ),
  );
}
