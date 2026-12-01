import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/product_grid.dart';
import 'package:primzee/widgets/section_head.dart';

/// Bestsellers, all or one wear at a time (the website's pill tabs), with the way to the rest.
class Bestsellers extends StatelessWidget {
  const Bestsellers({super.key});

  @override
  Widget build(BuildContext context) => ObxValue((tab) => _list(context, tab), 'all'.obs);

  Widget _list(BuildContext context, RxString tab) {
    final shop = ShopService.to, wears = shop.options('replacement_schedule');
    final wear = wears.where((w) => w.value == tab.value).firstOrNull;
    final shown = wear == null
        ? shop.products.take(8).toList()
        : shop.products.where((p) => p.attr('replacement_schedule')?.value == tab.value).toList();
    return Padding(
      padding: sectionPadding,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: AppSpace.xxl,
        children: [
          SectionHead(eyebrow: t('home.bestEyebrow'), title: t('home.bestTitle')),
          if (wears.isNotEmpty)
            Semantics(
              label: t('home.bestTabs'),
              child: SegmentedButton<String>(
                segments: [
                  ButtonSegment(value: 'all', label: Text(caps(t('home.tabAll')))),
                  for (final w in wears) ButtonSegment(value: w.value, label: Text(caps(w.label))),
                ],
                selected: {tab.value},
                showSelectedIcon: false,
                onSelectionChanged: (s) => tab.value = s.first,
              ),
            ),
          ProductGrid(shown),
          Center(
            child: OutlinedButton(
              onPressed: () => wear == null
                  ? MainNavigationController.to.tab.value = MainNavigationController.shop
                  : AppRoutes.openShop(wear.value),
              child: Text(
                caps(
                  wear == null
                      ? t('home.bestCtaAll')
                      : t('home.bestCtaWear', {
                          'wear': WordsService.to.isArabic ? wear.label : wear.label.toLowerCase(),
                        }),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
