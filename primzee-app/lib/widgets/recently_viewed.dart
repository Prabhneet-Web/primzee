import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/scaling_utility.dart';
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
        padding: sectionPadding.copyWith(start: 0, end: 0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: AppSpace.xxl,
          children: [
            Padding(
              padding: scale.getPadding(horizontal: AppSpace.screen),
              child: SectionHead(
                eyebrow: t('recent.eyebrow'),
                title: t('recent.title'),
                action: LinkButton(t('recent.clear'), onPressed: shop.recent.clear),
              ),
            ),
            SizedBox(
              height: 280 + MediaQuery.textScalerOf(context).scale(120), // 400 at normal text; grows with it
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                padding: scale.getPadding(horizontal: AppSpace.screen),
                itemCount: products.length,
                separatorBuilder: (_, _) => const SizedBox(width: AppSpace.md),
                itemBuilder: (_, i) => SizedBox(width: 172, child: ProductCard(products[i], mirror: i.isOdd)),
              ),
            ),
          ],
        ),
      );
    });
  }
}
