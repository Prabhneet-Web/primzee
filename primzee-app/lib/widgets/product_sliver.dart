import 'package:flutter/material.dart';

import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/card_says.dart';
import 'package:primzee/utils/rhythm.dart';
import 'package:primzee/widgets/product_row.dart';

/// A shop list: now and then a card is as wide as the list. Rows are built as they come near.
class ProductSliver extends StatelessWidget {
  const ProductSliver(this.products, {super.key, this.shades = const {}, this.turned = false});

  final List<Product> products;
  final Map<String, String> shades;
  final bool turned;

  @override
  Widget build(BuildContext context) {
    // From the screen, not a SliverLayoutBuilder: that builds again on every frame of a scroll, and all rows with it.
    final room = MediaQuery.sizeOf(context).width - AppSpace.screen * 2, columns = ProductRow.columnsIn(room);
    final rows = rowsOf(products.length, columns, large: true), says = saysOf(products);
    return SliverPadding(
      padding: const EdgeInsets.symmetric(horizontal: AppSpace.screen),
      sliver: SliverList.separated(
        itemCount: rows.length,
        separatorBuilder: (_, _) => const SizedBox(height: ProductRow.gap),
        itemBuilder: (_, i) => ProductRow(
          rows[i],
          products: products,
          says: says,
          columns: columns,
          room: room,
          shades: shades,
          shop: true,
          turned: turned,
        ),
      ),
    );
  }
}
