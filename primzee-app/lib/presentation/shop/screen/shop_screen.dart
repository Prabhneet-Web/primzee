import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/sheet.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/presentation/shop/controller/shop_controller.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/widgets/choice_tile.dart';
import 'package:primzee/widgets/compare_tray.dart';
import 'package:primzee/widgets/empty_state.dart';
import 'package:primzee/widgets/grid_skeleton.dart';
import 'package:primzee/widgets/iris_dot.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/offer_card.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/product_grid.dart';
import 'package:primzee/widgets/rich_words.dart';
import 'package:primzee/widgets/shop_banner_strip.dart';
import 'package:primzee/widgets/shop_filters_sheet.dart';
import 'package:primzee/widgets/wishlist_button.dart';
import 'package:primzee/widgets/logo.dart';
import 'package:primzee/widgets/looks_row.dart';

/// Every shade, or one facet's, as the website's shop: the page title and its words, the "Shop: header" banner,
/// the categories (once the shop sells several), search, colour chips (another category: its first filter row as
/// pictures), then the count, Filters and Sort, then the results. The Shop tab is the page with no facet.
class ShopScreen extends GetView<ShopController> {
  const ShopScreen({super.key, required this._tag});

  final String _tag;

  @override
  String get tag => _tag;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, shop = ShopService.to, isTab = tag == ShopController.tabTag;
    const sorts = ['featured', 'price_asc', 'price_desc', 'newest', 'bestselling', 'name_asc'];
    final tool = context.text.bodyMedium.copyWith(fontWeight: FontWeight.w600, color: c.text);
    // Sort as a sheet of choices, as the phone's own pickers: a menu of spaced capitals read as dated.
    void sortSheet() => openSheet(
      SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(AppSpace.screen, 4, AppSpace.screen, 16),
          child: Obx(
            () => Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 10,
              children: [
                Text(t('shop.sortBy'), style: context.text.titleLarge),
                const SizedBox(height: 2),
                for (final s in sorts)
                  ChoiceTile(
                    selected: controller.sort.value == s,
                    title: t('shop.sort.$s'),
                    onTap: () {
                      controller.sort.value = s;
                      Get.back();
                    },
                  ),
              ],
            ),
          ),
        ),
      ),
    );
    // The title and words follow the category and the choice in its first row (the website's links each a page).
    return Obx(
      () => PageScaffold(
        barTitle: const Logo(),
        actions: const [WishlistButton(), SizedBox(width: 4)],
        eyebrow: t('common.shop'),
        title: controller.title,
        intro: controller.lede.isEmpty ? null : controller.lede,
        bottom: isTab ? null : const SafeArea(child: CompareTray()),
        onRefresh: controller.load,
        body: () {
          final offer = controller.view == 'offers' ? ConfigService.to.config['home_offer'] as Map? : null;
          final count = controller.count.value, lenses = controller.isLenses, lead = controller.lead;
          if (controller.missing.value case final message?) {
            // The website's NotSold: why, what other shoppers love meanwhile, and the way to the shop.
            return [
              EmptyState(
                title: message.isEmpty ? plain(t('notFound.title')) : message,
                text: message.isEmpty ? t('notFound.text') : t('notSold.text'),
                action: OutlinedButton(
                  onPressed: () => AppRoutes.openShop(null),
                  child: Text(caps(t(message.isEmpty ? 'notFound.cta' : 'notSold.cta'))),
                ),
              ),
              ProductGrid(shop.products.take(4).toList()),
            ];
          }
          return [
            if (offer != null) ...[OfferCard(offer, compact: true), const SizedBox(height: 16)],
            if (controller.banner.value case final banner?) ...[ShopBannerStrip(banner), const SizedBox(height: 16)],
            // The categories (the website's shelves), once the shop sells more than Lenses.
            if (controller.pills case final pills when pills.isNotEmpty) ...[
              Semantics(
                label: t('shop.categories'),
                container: true,
                child: SizedBox(
                  height: 44,
                  child: ListView(
                    scrollDirection: Axis.horizontal,
                    clipBehavior: Clip.none,
                    children: [
                      for (final (i, p) in pills.indexed)
                        Padding(
                          padding: EdgeInsetsDirectional.only(start: i == 0 ? 0 : AppSpace.sm),
                          child: ChoiceChip(
                            label: Text(p?.name ?? t('shop.all')),
                            selected: controller.isPill(p),
                            onSelected: (_) => controller.pickCategory(p?.slug),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 14),
            ],
            TextField(
              controller: controller.search,
              focusNode: isTab ? MainNavigationController.to.searchFocus : null,
              onChanged: (value) => controller.query.value = value,
              onSubmitted: (_) => controller.searched(),
              textInputAction: TextInputAction.search,
              decoration: InputDecoration(
                hintText: t(ShopService.to.several ? 'nav.searchAll' : 'nav.searchPlaceholder'), // the website's header
                semanticCounterText: t('shop.searchLabel'),
                prefixIcon: const Icon(AppIcons.magnifyingGlass, size: 20),
                filled: true,
                fillColor: c.surface,
                enabledBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(AppRadius.pill),
                  borderSide: BorderSide.none,
                ),
                focusedBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(AppRadius.pill),
                  borderSide: BorderSide(color: c.accent, width: 1.5),
                ),
              ),
            ),
            const SizedBox(height: 14),
            if (lead != null)
              LooksRow(lead, selected: controller.picks[lead.code], onPick: (v) => controller.pick(lead.code, v))
            // The colour families, edge to edge so the row reads as scrollable.
            else if (lenses)
              SizedBox(
                height: 44,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  clipBehavior: Clip.none,
                  children: [
                    ChoiceChip(
                      label: Text(t('shop.all')),
                      tooltip: t('shop.filterBy', {'name': shop.filterName('color_family') ?? ''}),
                      selected: controller.family.value == null,
                      onSelected: (_) => controller.family.value = null,
                    ),
                    for (final f in shop.options('color_family'))
                      Padding(
                        padding: const EdgeInsetsDirectional.only(start: AppSpace.sm),
                        child: ChoiceChip(
                          avatar: IrisDot(f.hex),
                          label: Text(f.label),
                          selected: controller.family.value == f.value,
                          onSelected: (on) => controller.family.value = on ? f.value : null,
                        ),
                      ),
                  ],
                ),
              ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: Semantics(
                    liveRegion: true,
                    child: Text(
                      plural('common.styles', count),
                      style: context.text.bodyMedium.copyWith(color: c.muted, fontWeight: FontWeight.w600),
                    ),
                  ),
                ),
                // Both buttons capped, not given a share of the row: a share left a gap after Sort (the count takes the
                // rest), while long names (Arabic, large text, a small phone) still shorten instead of pushing past the
                // edge. Together they stay under the row's width.
                ConstrainedBox(
                  constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .38),
                  child: TextButton.icon(
                    onPressed: () => openSheet(ShopFiltersSheet(tag: tag)),
                    style: TextButton.styleFrom(textStyle: tool, foregroundColor: c.text),
                    icon: const Icon(AppIcons.slidersHorizontal, size: 18),
                    label: Text(
                      controller.filtersOn > 0
                          ? t('shop.filtersCount', {'n': controller.filtersOn})
                          : t('shop.filters'),
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ),
                ConstrainedBox(
                  constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .42),
                  child: TextButton(
                    onPressed: sortSheet,
                    style: TextButton.styleFrom(textStyle: tool, foregroundColor: c.text),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      spacing: 4,
                      children: [
                        Flexible(child: Text(t('shop.sort.${controller.sort.value}'), overflow: TextOverflow.ellipsis)),
                        const Icon(AppIcons.caretDown, size: 16),
                      ],
                    ),
                  ),
                ),
              ],
            ),
            Divider(height: 18, color: c.line),
            const SizedBox(height: 8),
            if (controller.loading.value && controller.results.isEmpty)
              GridSkeleton(label: t('shop.loading'))
            else if (controller.failed.value)
              LoadFailed(onRetry: controller.load)
            else if (controller.results.isEmpty)
              EmptyState(
                title: plain(t(lenses ? 'shop.emptyTitle' : 'shop.emptyTitleAny')),
                text: t(lenses ? 'shop.emptyText' : 'shop.emptyTextAny'),
                action: OutlinedButton(onPressed: controller.clear, child: Text(caps(t('shop.clear')))),
              )
            else
              ProductGrid(controller.results, shades: controller.shades),
          ];
        },
      ),
    );
  }
}
