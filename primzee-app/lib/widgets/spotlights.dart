import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/controller/home_controller.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/looks_row.dart';
import 'package:primzee/widgets/product_grid.dart';
import 'package:primzee/widgets/section_head.dart';

/// Once Glasses or Eyelashes are on, a band each, as deep as Lenses get on this page (the website's Spotlights): its
/// words, its first filter row as pictures, its facts, the way to it and its bestsellers. None while only Lenses sell.
class Spotlights extends StatelessWidget {
  const Spotlights({super.key});

  @override
  Widget build(BuildContext context) {
    final shop = ShopService.to, others = Get.find<HomeController>().others, c = context.colors;
    String lower(String s) => WordsService.to.isArabic ? s : s.toLowerCase();
    // Its own Obx: the filters arrive after the page is drawn, and a category can be switched on or off meanwhile.
    return Obx(
      () => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final (i, category) in shop.categories.where((c) => others.containsKey(c.slug)).indexed)
            if (others[category.slug] case final filters?)
              ColoredBox(
                color: i.isEven ? c.surface : Colors.transparent,
                child: Padding(
                  padding: sectionPadding,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    spacing: AppSpace.xl,
                    children: [
                      SectionHead(
                        eyebrow: category.name,
                        title: filters.lead == null
                            ? category.name
                            : t('home.spotTitle', {'filter': lower(filters.lead!.name)}),
                      ),
                      if (category.description.isNotEmpty)
                        Text(category.description, style: context.text.bodyLarge.copyWith(color: c.textSecondary)),
                      if (filters.lead case final lead?)
                        LooksRow(lead, all: false, onPick: (v) => AppRoutes.openShop('${category.slug}/$v')),
                      Row(
                        children: [
                          for (final (value, label) in [
                            ('${category.productCount}', t('home.spotStyles')),
                            if (filters.from != null) (money(filters.from), t('home.factPrice')),
                          ])
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                spacing: 4,
                                children: [
                                  Text(value, style: context.text.headlineMedium),
                                  Text(label, style: context.text.bodySmall.copyWith(color: c.muted)),
                                ],
                              ),
                            ),
                        ],
                      ),
                      ProductGrid(shop.products.where((p) => p.kind == category.kind).take(4).toList()),
                      Center(
                        child: OutlinedButton.icon(
                          onPressed: () => AppRoutes.openShop(category.slug),
                          icon: const Icon(AppIcons.arrowForward, size: 16),
                          iconAlignment: IconAlignment.end,
                          label: Text(caps(t('home.bestCtaCategory', {'category': lower(category.name)}))),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
        ],
      ),
    );
  }
}
