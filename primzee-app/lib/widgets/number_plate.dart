import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';

/// Numbers side by side under their names, as on the plate by a door in Qatar: an address's zone, street and building,
/// or the two powers of a prescription.
class NumberPlate extends StatelessWidget {
  const NumberPlate(this.cells, {super.key});

  final List<(String, String)> cells;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    Widget line(String words, TextStyle style) => FittedBox(
      fit: BoxFit.scaleDown,
      child: Text(words, style: style, maxLines: 1, softWrap: false),
    );
    return ClipRRect(
      borderRadius: BorderRadius.circular(14),
      // As high as each other, though a long word is drawn smaller to fit its cell.
      child: IntrinsicHeight(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 1.5,
          children: [
            for (final (name, value) in cells)
              Expanded(
                child: MergeSemantics(
                  child: Container(
                    color: c.hover,
                    padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 6),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        line(name, context.text.bodySmall.copyWith(color: c.muted)),
                        line(
                          value,
                          context.text.titleLarge.copyWith(
                            fontSize: context.text.headlineSmall.fontSize,
                            fontFeatures: const [FontFeature.tabularFigures()],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
