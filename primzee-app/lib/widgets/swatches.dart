import 'package:flutter/material.dart';

import 'package:primzee/presentation/product/model/variant.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/iris_dot.dart';

/// A product's shades as iris dots; the chosen one has a ring. Each is a full-size tap target with its name for
/// screen readers. Large on the product page (34 in 56), small on cards (16 in 34, a 44 tap area).
class Swatches extends StatelessWidget {
  const Swatches(
    this.variants, {
    super.key,
    required this.selected,
    required this.onSelect,
    required this.label,
    this.large = false,
    this.dark = false,
  });

  final List<Variant> variants;
  final int selected;
  final ValueChanged<int> onSelect;
  final String label;
  final bool large;

  /// On a dark band: the chosen ring is white.
  final bool dark;

  @override
  Widget build(BuildContext context) {
    final ring = large ? 48.0 : 28.0, dot = large ? 34.0 : 16.0;
    return Semantics(
      label: label,
      container: true,
      child: Wrap(
        spacing: large ? 6 : 0,
        children: [
          for (final (i, v) in variants.indexed)
            Semantics(
              button: true,
              selected: i == selected,
              label: v.name,
              excludeSemantics: true,
              child: InkResponse(
                onTap: () => onSelect(i),
                radius: large ? 30 : 22,
                child: SizedBox.square(
                  dimension: large ? 56 : 40,
                  child: Center(
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 250),
                      curve: Curves.easeOut,
                      width: ring,
                      height: ring,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        border: Border.all(
                          color: i == selected
                              ? (dark ? context.colors.onBand : context.colors.text)
                              : Colors.transparent,
                        ),
                      ),
                      child: IrisDot(v.hex, size: dot),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
