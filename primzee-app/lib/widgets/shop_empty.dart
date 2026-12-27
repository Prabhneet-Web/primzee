import 'package:flutter/material.dart';

import 'package:primzee/presentation/shop/controller/shop_controller.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/empty_state.dart';
import 'package:primzee/widgets/product_grid.dart';

/// Nothing to list: why, and what other shoppers buy, so the page isn't a dead end. Also for a category the shop
/// doesn't sell now (the website's NotSold).
class ShopEmpty extends StatelessWidget {
  const ShopEmpty(this.shop, {super.key});

  final ShopController shop;

  @override
  Widget build(BuildContext context) {
    final lenses = shop.isLenses, words = shop.query.value.trim();
    final narrowed = shop.picks.isNotEmpty || shop.maxPrice.value != null;
    final kind = ShopService.to.categoryOf(shop.shelf ?? '')?.kind;
    final best = ShopService.to.products.where((p) => kind == null || p.kind == kind).take(4).toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (shop.missing.value case final message?)
          EmptyState(
            eyebrow: t(message.isEmpty ? 'notFound.eyebrow' : 'notSold.eyebrow'),
            title: message.isEmpty ? t('notFound.title') : message,
            text: message.isEmpty ? t('notFound.text') : t('notSold.text'),
            action: OutlinedButton(
              onPressed: () => AppRoutes.openShop(null),
              child: Text(t(message.isEmpty ? 'notFound.cta' : 'notSold.cta')),
            ),
          )
        else
          EmptyState(
            icon: AppIcons.magnifyingGlass,
            title: t(lenses && narrowed ? 'shop.emptyTitle' : 'shop.emptyTitleAny'),
            text: !narrowed && words.isNotEmpty
                ? t('shop.emptySearch', {'q': '\u2068$words\u2069'}) // her words keep their own direction
                : !narrowed && shop.view == 'offers'
                ? t('shop.emptyOffers')
                : t(lenses ? 'shop.emptyText' : 'shop.emptyTextAny'),
            action: narrowed ? FilledButton(onPressed: shop.clear, child: Text(t('shop.clear'))) : null,
          ),
        if (best.isNotEmpty) ...[
          Padding(
            padding: const EdgeInsets.only(top: 28, bottom: AppSpace.lg),
            child: Semantics(header: true, child: Text(t('shop.bestTitle'), style: context.text.headlineMedium)),
          ),
          ProductGrid(best),
        ],
      ],
    );
  }
}
