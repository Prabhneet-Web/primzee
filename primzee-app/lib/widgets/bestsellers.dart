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

/// Bestsellers, all or one wear at a time (the website's pill tabs), with the way to the rest; once the shop sells
/// more than Lenses, all or one category at a time.
class Bestsellers extends StatelessWidget {
  const Bestsellers({super.key});

  @override
  Widget build(BuildContext context) => ObxValue((tab) => _list(context, tab), 'all'.obs);

  Widget _list(BuildContext context, RxString tab) {
    final shop = ShopService.to, wears = shop.options('replacement_schedule');
    if (shop.several) return _byCategory(context, tab);
    final wear = wears.where((w) => w.value == tab.value).firstOrNull;
    // Lenses only, even if the list of categories didn't answer and others are on sale.
    final shown = wear == null
        ? shop.lenses.take(8).toList()
        : shop.lenses.where((p) => p.attr('replacement_schedule')?.value == tab.value).toList();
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

  /// The website's bestseller tabs by category: All, then each category in Admin's order, each with its own page.
  Widget _byCategory(BuildContext context, RxString tab) {
    final shop = ShopService.to, category = shop.categoryOf(tab.value);
    String lower(String s) => WordsService.to.isArabic ? s : s.toLowerCase();
    final shown = category == null
        ? shop.products.take(8).toList()
        // ponytail: a category's products by their kind; two categories of one kind would share them.
        : shop.products.where((p) => p.kind == category.kind).take(8).toList();
    return Padding(
      padding: sectionPadding,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: AppSpace.xxl,
        children: [
          SectionHead(eyebrow: t('home.bestEyebrow'), title: t('home.bestTitleAny')),
          Semantics(
            label: t('home.bestTabsAny'),
            container: true,
            child: SizedBox(
              height: 44,
              child: ListView(
                scrollDirection: Axis.horizontal,
                clipBehavior: Clip.none,
                children: [
                  for (final (i, c) in [null, ...shop.categories].indexed)
                    Padding(
                      padding: EdgeInsetsDirectional.only(start: i == 0 ? 0 : AppSpace.sm),
                      child: ChoiceChip(
                        label: Text(c?.name ?? t('home.tabAll')),
                        selected: c?.slug == category?.slug,
                        onSelected: (_) => tab.value = c?.slug ?? 'all',
                      ),
                    ),
                ],
              ),
            ),
          ),
          ProductGrid(shown),
          Center(
            child: OutlinedButton(
              onPressed: () => AppRoutes.openShop(category == null ? 'bestsellers' : 'bestsellers/${category.slug}'),
              child: Text(
                caps(
                  category == null
                      ? t('home.bestCtaAny')
                      : t('home.bestCtaCategory', {'category': lower(category.name)}),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
