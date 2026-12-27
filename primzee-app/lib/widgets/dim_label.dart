import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';

/// "52 mm" and under it "Lens width" ([above]: the other way round, the number by its line).
class DimLabel extends StatelessWidget {
  const DimLabel({super.key, required this.name, required this.value, this.above = false, this.align = .center});

  final String name, value;
  final bool above;
  final TextAlign align;

  @override
  Widget build(BuildContext context) {
    final words = [
      Text(
        value,
        textAlign: align,
        textDirection: TextDirection.ltr,
        style: context.text.bodyLarge.copyWith(
          fontWeight: FontWeight.w600,
          height: 1.4,
          fontFeatures: const [FontFeature.tabularFigures()],
        ),
      ),
      Text(
        name,
        textAlign: align,
        style: context.text.labelMedium.copyWith(fontWeight: FontWeight.w500, color: context.colors.muted),
      ),
    ];
    return MergeSemantics(
      child: Column(
        crossAxisAlignment: align == TextAlign.center ? CrossAxisAlignment.center : CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: above ? words.reversed.toList() : words,
      ),
    );
  }
}
