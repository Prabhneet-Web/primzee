import 'package:flutter/material.dart';

import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/card_says.dart';
import 'package:primzee/widgets/product_card.dart';

/// One row of a product list: cards of one height, their prices on one line. [room]: how wide the row is.
class ProductRow extends StatelessWidget {
  const ProductRow(
    this.places, {
    super.key,
    required this.products,
    required this.says,
    required this.columns,
    required this.room,
    this.shades = const {},
    this.shop = false,
    this.turned = false,
  });

  /// Which products of the list, and whether one is large (utils/rhythm.dart).
  final List<({int at, bool large})> places;
  final List<Product> products;
  final List<CardSays> says;
  final int columns;
  final double room;

  /// Which shade each product shows first, by slug.
  final Map<String, String> shades;
  final bool shop, turned;

  /// How many cards fit beside each other: two on a phone, three on a tablet.
  static int columnsIn(double room) => room > 600 ? 3 : 2;

  /// Between two rows.
  static const gap = 28.0;

  @override
  Widget build(BuildContext context) {
    final one = (room - AppSpace.md * (columns - 1)) / columns;
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: AppSpace.md,
        children: [
          for (final (:at, :large) in places)
            SizedBox(
              width: large ? one * 2 + AppSpace.md : one,
              child: ProductCard(
                products[at],
                key: ValueKey('${products[at].slug} ${shades[products[at].slug]}'),
                shade: shades[products[at].slug],
                says: says[at],
                at: at,
                shop: shop,
                large: large,
                turned: turned,
              ),
            ),
        ],
      ),
    );
  }
}
