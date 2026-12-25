import 'package:flutter/material.dart';

import 'package:primzee/presentation/product/model/variant.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/iris_dot.dart';
import 'package:primzee/widgets/net_image.dart';

/// A product's shades as iris dots; the chosen one has a ring. Each is a full-size tap target with its name for
/// screen readers. Large on the product page (34 in 56), small on cards (16 in 34, a 44 tap area). A frame colour or
/// a lash version shows its own [photo] instead, when it has one.
class Swatches extends StatelessWidget {
  const Swatches(
    this.variants, {
    super.key,
    required this.selected,
    required this.onSelect,
    required this.label,
    this.large = false,
    this.dark = false,
    this.photo,
    this.nameOf,
  });

  final List<Variant> variants;
  final int selected;
  final ValueChanged<int> onSelect;
  final String label;
  final bool large;

  /// On a dark band: the chosen ring is white.
  final bool dark;

  /// A version's picture by its code ('' or null: the colour dot).
  final String? Function(String code)? photo;

  /// A version's name for screen readers when each belongs to another product (null: its own, "Black").
  final String? Function(String code)? nameOf;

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
              label: nameOf?.call(v.code) ?? v.name,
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
                              : photo == null
                              ? Colors.transparent
                              : context.colors.line, // a photo's edge
                        ),
                      ),
                      child: switch (photo?.call(v.code)) {
                        // The whole frame or strip, inside the ring: a photo needs more room than a colour dot.
                        final String url when url.isNotEmpty => ClipOval(
                          child: ColoredBox(
                            color: context.colors.raised,
                            child: SizedBox.square(
                              dimension: ring - 4,
                              child: NetImage(url, fit: BoxFit.contain, width: ring - 4),
                            ),
                          ),
                        ),
                        _ => IrisDot(v.hex, size: dot),
                      },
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
