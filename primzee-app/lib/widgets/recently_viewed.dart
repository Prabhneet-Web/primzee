import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/widgets/edge_fade.dart';
import 'package:primzee/widgets/eyebrow.dart';
import 'package:primzee/widgets/link_button.dart';
import 'package:primzee/widgets/product_card.dart';
import 'package:primzee/widgets/section_head.dart';

/// The last products opened on this phone, newest first, with a way to clear them.
class RecentlyViewed extends StatelessWidget {
  const RecentlyViewed({super.key, this.exclude});

  final String? exclude;

  @override
  Widget build(BuildContext context) {
    final shop = ShopService.to;
    return Obx(() {
      final products = [
        for (final slug in shop.recent)
          if (slug != exclude) ?shop.bySlug(slug),
      ];
      if (products.isEmpty) return const SizedBox.shrink();
      return Padding(
        padding: sectionPadding.copyWith(left: 0, right: 0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: AppSpace.screen),
              child: Row(
                spacing: AppSpace.md,
                children: [
                  Expanded(child: Eyebrow(t('recent.eyebrow'))),
                  LinkButton(t('recent.clear'), arrow: false, onPressed: shop.recent.clear),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(AppSpace.screen, 0, AppSpace.screen, AppSpace.xl),
              child: SectionHead(title: t('recent.title')),
            ),
            // As high as its highest card, whatever is on them; a handful, so all are built. More to the side: it fades
            // out there.
            EdgeFade(
              start: AppSpace.screen,
              end: AppSpace.screen,
              child: SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: AppSpace.screen),
                child: IntrinsicHeight(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    spacing: AppSpace.md,
                    children: [for (final p in products) SizedBox(width: 172, child: ProductCard(p))],
                  ),
                ),
              ),
            ),
          ],
        ),
      );
    });
  }
}
