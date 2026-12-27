import 'package:primzee/presentation/product/model/product.dart';

/// A lens colour across the catalogue, as the website's ticker lists them.
typedef Shade = ({String label, String hex});

List<Shade> shadesOf(List<Product> products) {
  final seen = <String, Shade>{};
  for (final p in products) {
    for (final v in p.variants) {
      final colour = v.attr('lens_color'), family = v.attr('color_family');
      if (colour != null && family != null) {
        seen.putIfAbsent(colour.value, () => (label: colour.label, hex: colour.hex));
      }
    }
  }
  return seen.values.toList();
}
