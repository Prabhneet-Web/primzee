import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/section_head.dart';

/// "Shop by category": a big picture for each thing the shop sells (Admin › Categories), once there's more than one,
/// as the website's home Categories. Nothing while only Lenses sell.
class CategoryTiles extends StatelessWidget {
  const CategoryTiles({super.key});

  @override
  Widget build(BuildContext context) {
    final shop = ShopService.to, c = context.colors;
    return Obx(() {
      if (!shop.several) return const SizedBox.shrink();
      return Padding(
        padding: sectionPadding,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: AppSpace.md,
          children: [
            SectionHead(eyebrow: t('home.catEyebrow'), title: t('home.catTitle')),
            const SizedBox(height: AppSpace.md),
            for (final category in shop.categories)
              Semantics(
                button: true,
                label: category.name,
                excludeSemantics: true,
                child: Material(
                  color: c.band,
                  borderRadius: BorderRadius.circular(AppRadius.panel),
                  clipBehavior: Clip.antiAlias,
                  child: InkWell(
                    onTap: () => AppRoutes.openShop(category.slug),
                    child: SizedBox(
                      height: 168,
                      child: Stack(
                        fit: StackFit.expand,
                        children: [
                          NetImage(category.image),
                          const DecoratedBox(
                            decoration: BoxDecoration(
                              gradient: LinearGradient(
                                begin: Alignment.topCenter,
                                end: Alignment.bottomCenter,
                                colors: [Colors.transparent, Color(0xB3000000)],
                                stops: [.35, 1],
                              ),
                            ),
                          ),
                          PositionedDirectional(
                            start: 18,
                            end: 18,
                            bottom: 16,
                            child: Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    category.name,
                                    style: context.text.headlineMedium.copyWith(color: c.onBand),
                                  ),
                                ),
                                Icon(AppIcons.arrowForward, color: c.onBand, size: 20),
                              ],
                            ),
                          ),
                        ],
                      ),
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
