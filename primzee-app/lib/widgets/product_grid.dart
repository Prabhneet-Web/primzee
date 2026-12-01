import 'package:flutter/material.dart';

import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/widgets/product_card.dart';

/// Products in a two-column grid (three on a tablet) that sits inside a scrolling page.
class ProductGrid extends StatelessWidget {
  const ProductGrid(this.products, {super.key, this.shades = const {}});

  final List<Product> products;

  /// Which shade each product shows first, by slug.
  final Map<String, String> shades;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final columns = box.maxWidth > 600 ? 3 : 2;
      final width = (box.maxWidth - AppSpace.md * (columns - 1)) / columns;
      return Wrap(
        spacing: AppSpace.md,
        runSpacing: 32,
        children: [
          for (final (i, p) in products.indexed)
            SizedBox(
              width: width,
              child: ProductCard(p, key: ValueKey(p.slug), shade: shades[p.slug], mirror: i.isOdd),
            ),
        ],
      );
    },
  );
}
