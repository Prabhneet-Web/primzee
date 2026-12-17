import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/compare_tray.dart';
import 'package:primzee/widgets/empty_state.dart';
import 'package:primzee/widgets/product_grid.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/rich_words.dart';

/// The shades and styles saved with the heart, each card on its saved colour. Kept on the phone, as the website keeps
/// them.
class WishlistScreen extends StatelessWidget {
  const WishlistScreen({super.key});

  /// Each saved product that's sold now, on its saved colour: what the page shows and the heart's badge counts (one
  /// switched off in Admin is kept, not shown, until it's back).
  static Map<String, String> saved() {
    final shop = ShopService.to;
    return {
      for (final p in shop.products)
        if (p.variants.where((v) => shop.wish.contains(v.code)).firstOrNull case final v?) p.slug: v.code,
    };
  }

  @override
  Widget build(BuildContext context) {
    final shop = ShopService.to;
    const shades = saved;
    return PageScaffold(
      eyebrow: t('wishlist.eyebrow'),
      title: t('wishlist.title'),
      note: () {
        final n = shades().length;
        return n == 0 ? '' : (n == 1 ? t('common.style') : t('common.styles', {'n': n}));
      },
      bottom: const SafeArea(child: CompareTray()),
      body: () {
        final saved = shades(), products = shop.products.where((p) => saved.containsKey(p.slug)).toList();
        if (products.isEmpty) {
          return [
            EmptyState(
              title: plain(t('wishlist.emptyTitle')),
              text: t('wishlist.emptyText'),
              action: OutlinedButton(
                onPressed: () {
                  Get.back();
                  MainNavigationController.to.tab.value = MainNavigationController.shop;
                },
                child: Text(caps(t('wishlist.explore'))),
              ),
            ),
          ];
        }
        return [ProductGrid(products, shades: saved)];
      },
    );
  }
}
