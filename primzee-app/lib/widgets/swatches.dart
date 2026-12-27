import 'package:flutter/material.dart';

import 'package:primzee/presentation/product/model/variant.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/shade_circle.dart';

/// A product's shades as the lenses themselves ([eye]: their close-ups), a frame's or lash's versions as their own
/// [photo]; a ring round the chosen one. Each is a full-size tap target with its name for screen readers. Large (54) on
/// the product page, small (30) on cards.
class Swatches extends StatelessWidget {
  const Swatches(
    this.variants, {
    super.key,
    required this.selected,
    required this.onSelect,
    required this.label,
    this.large = false,
    this.dark = false,
    this.ring,
    this.eye,
    this.photo,
    this.nameOf,
  });

  final List<Variant> variants;
  final int selected;
  final ValueChanged<int> onSelect;
  final String label;
  final bool large;

  /// On a dark band: the ring is white by day too.
  final bool dark;

  /// The ring in the chosen shade's own colour (toneOf), in place of the text's.
  final Color? ring;

  /// A version's picture by its code ('' or null: the drawn iris).
  final String? Function(String code)? eye, photo;

  /// A version's name for screen readers when each belongs to another product (null: its own, "Black").
  final String? Function(String code)? nameOf;

  @override
  Widget build(BuildContext context) => Semantics(
    label: label,
    container: true,
    child: Wrap(
      children: [
        for (final (i, v) in variants.indexed)
          Semantics(
            button: true,
            selected: i == selected,
            label: nameOf?.call(v.code) ?? v.name,
            excludeSemantics: true,
            child: InkResponse(
              onTap: () => onSelect(i),
              radius: large ? 34 : 22,
              child: SizedBox(
                width: large ? 68 : 40,
                height: large ? 68 : 44,
                child: Center(
                  child: ShadeCircle(
                    v.hex,
                    size: large ? 54 : 30,
                    chosen: i == selected,
                    eye: eye?.call(v.code),
                    item: photo?.call(v.code),
                    ring: ring ?? (dark ? context.colors.onBand : null),
                  ),
                ),
              ),
            ),
          ),
      ],
    ),
  );
}
