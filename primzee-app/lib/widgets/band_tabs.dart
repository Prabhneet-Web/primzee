import 'package:flutter/material.dart';

import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';

/// The categories' names on a frosted pill over the hero's photo or the dark Try on tab: one picks what shows.
class BandTabs extends StatelessWidget {
  const BandTabs(this.names, {super.key, required this.selected, required this.onPick, required this.label});

  final List<String> names;
  final int selected;
  final ValueChanged<int> onPick;

  /// What the pill chooses, for screen readers.
  final String label;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      label: label,
      container: true,
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: Colors.black.withValues(alpha: .32),
          borderRadius: BorderRadius.circular(AppRadius.pill),
          border: Border.all(color: c.onBand.withValues(alpha: .16)),
        ),
        child: Padding(
          padding: const EdgeInsets.all(2),
          // Long names on a narrow phone scroll rather than spill.
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                for (final (i, name) in names.indexed)
                  Semantics(
                    button: true,
                    selected: i == selected,
                    child: InkWell(
                      onTap: () => onPick(i),
                      borderRadius: BorderRadius.circular(AppRadius.pill),
                      child: AnimatedContainer(
                        duration: const Duration(milliseconds: 250),
                        constraints: const BoxConstraints(minHeight: 44),
                        padding: const EdgeInsets.symmetric(horizontal: 14),
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: i == selected ? c.onBand : Colors.transparent,
                          borderRadius: BorderRadius.circular(AppRadius.pill),
                        ),
                        child: Text(
                          name,
                          style: context.text.labelLarge.copyWith(color: i == selected ? c.band : c.onBand),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
