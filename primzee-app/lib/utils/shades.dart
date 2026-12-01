import 'package:primzee/presentation/product/model/product.dart';

/// A lens colour across the catalogue, with its family, as the website's ticker lists them.
typedef Shade = ({String code, String label, String hex, String family});

List<Shade> shadesOf(List<Product> products) {
  final seen = <String, Shade>{};
  for (final p in products) {
    for (final v in p.variants) {
      final colour = v.attr('lens_color'), family = v.attr('color_family');
      if (colour != null && family != null) {
        seen.putIfAbsent(
          colour.value,
          () => (code: colour.value, label: colour.label, hex: colour.hex, family: family.value),
        );
      }
    }
  }
  return seen.values.toList();
}
