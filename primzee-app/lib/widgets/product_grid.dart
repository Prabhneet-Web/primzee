import 'package:flutter/material.dart';

import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/utils/card_says.dart';
import 'package:primzee/utils/rhythm.dart';
import 'package:primzee/widgets/product_row.dart';

/// A few products in two columns (three on a tablet) inside a scrolling page; the shop's long lists are lazy
/// (ProductSliver).
class ProductGrid extends StatelessWidget {
  const ProductGrid(this.products, {super.key, this.shades = const {}});

  final List<Product> products;

  /// Which shade each product shows first, by slug.
  final Map<String, String> shades;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final columns = ProductRow.columnsIn(box.maxWidth), says = saysOf(products);
      return Column(
        spacing: ProductRow.gap,
        children: [
          for (final row in rowsOf(products.length, columns))
            ProductRow(row, products: products, says: says, columns: columns, room: box.maxWidth, shades: shades),
        ],
      );
    },
  );
}
