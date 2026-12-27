import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';

import 'package:primzee/utils/app_motion.dart';

/// A number whose digits roll into place once it's [on] ("38", "QAR 45"), each a little after the one before; simply
/// there when the phone asks for less motion.
class RollingNumber extends StatelessWidget {
  const RollingNumber(this.value, {super.key, required this.on, required this.style});

  final String value;
  final bool on;

  /// With its size and line height.
  final TextStyle style;

  @override
  Widget build(BuildContext context) {
    // A range of powers keeps its own order in Arabic: written, not rolled.
    if (value.contains('\u2066')) return Text(value, style: style);
    final line = (MediaQuery.textScalerOf(context).scale(style.fontSize!) * style.height!).ceilToDouble();
    var digits = 0;
    Widget digit(int n) => ClipRect(
      child: SizedBox(
        height: line,
        child: OverflowBox(
          fit: OverflowBoxFit.deferToChild,
          alignment: Alignment.topCenter,
          maxHeight: double.infinity,
          child: TweenAnimationBuilder<double>(
            tween: Tween(begin: 0, end: on ? n.toDouble() : 0),
            duration: AppMotion.of(context, Duration(milliseconds: 1100 + 90 * digits++)),
            curve: AppMotion.open,
            builder: (_, at, column) => Transform.translate(offset: Offset(0, -at * line), child: column),
            child: Column(
              children: [
                for (var d = 0; d < 10; d++)
                  SizedBox(
                    height: line,
                    child: Text('$d', style: style),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
    return Semantics(
      label: value,
      excludeSemantics: true,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          // The number itself always reads left to right, its currency on the language's own side.
          for (final part in RegExp(r'[\d.,]+|[^\d.,]+').allMatches(value))
            int.tryParse(part[0]![0]) == null
                ? Text(part[0]!, style: style)
                : Row(
                    mainAxisSize: MainAxisSize.min,
                    textDirection: TextDirection.ltr,
                    children: [
                      for (final mark in part[0]!.split(''))
                        int.tryParse(mark) == null ? Text(mark, style: style) : digit(int.parse(mark)),
                    ],
                  ),
        ],
      ),
    );
  }
}
