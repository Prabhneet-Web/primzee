import 'dart:math';

import 'package:flutter/material.dart';

import 'package:primzee/widgets/dim_label.dart';

/// The number of each length and its name, centred under (or [above]) its line: a place of its own for each, as wide as
/// the lines' middles are apart, so two never touch. Left to right in both languages, as the drawing is.
class DimLabels extends StatelessWidget {
  const DimLabels(this.lengths, {super.key, this.above = false});

  /// `at`: the middle of its line, a share of the width; from the left on.
  final List<({double at, String name, String value})> lengths;
  final bool above;

  @override
  Widget build(BuildContext context) {
    final at = [for (final l in lengths) l.at];
    // Half of each place: up to halfway to the next one, or to the edge.
    final half = [
      for (final (i, x) in at.indexed)
        [x, 1 - x, .3, if (i > 0) (x - at[i - 1]) / 2, if (i < at.length - 1) (at[i + 1] - x) / 2].reduce(min),
    ];
    return LayoutBuilder(
      builder: (context, box) => Row(
        textDirection: TextDirection.ltr,
        crossAxisAlignment: above ? CrossAxisAlignment.end : CrossAxisAlignment.start,
        children: [
          for (final (i, l) in lengths.indexed) ...[
            SizedBox(width: box.maxWidth * max(0, at[i] - half[i] - (i == 0 ? 0 : at[i - 1] + half[i - 1]))),
            SizedBox(
              width: box.maxWidth * 2 * half[i],
              child: DimLabel(name: l.name, value: l.value, above: above),
            ),
          ],
        ],
      ),
    );
  }
}
