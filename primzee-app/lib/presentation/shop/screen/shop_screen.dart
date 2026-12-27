import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/shop/controller/shop_controller.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/bag_button.dart';
import 'package:primzee/widgets/compare_tray.dart';
import 'package:primzee/widgets/grid_skeleton.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/logo.dart';
import 'package:primzee/widgets/product_sliver.dart';
import 'package:primzee/widgets/search_button.dart';
import 'package:primzee/widgets/shop_band.dart';
import 'package:primzee/widgets/shop_banner_strip.dart';
import 'package:primzee/widgets/shop_chips.dart';
import 'package:primzee/widgets/shop_empty.dart';
import 'package:primzee/widgets/shop_gazes.dart';
import 'package:primzee/widgets/shop_toolbar.dart';
import 'package:primzee/widgets/wishlist_button.dart';

/// A shop page, as the website's: the black band (what it is, somebody wearing it, the main filter as pictures), the
/// toolbar that stays in reach, then the products, page by page. The Shop tab is a page of its own once the shop sells
/// several categories: one gaze a row, each the way to its list.
class ShopScreen extends GetView<ShopController> {
  const ShopScreen({super.key, required this._tag});

  final String _tag;

  @override
  String get tag => _tag;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, isTab = tag == ShopController.tabTag, top = MediaQuery.paddingOf(context).top;
    // A tap on the phone's clock goes to the top of this page's own scroll.
    return PrimaryScrollController(
      controller: controller.page,
      child: Scaffold(
        extendBody: true,
        backgroundColor: c.background,
        bottomNavigationBar: isTab ? null : const SafeArea(child: CompareTray()),
        body: Builder(
          builder: (inner) => Obx(() {
            final gazes = isTab && ShopService.to.several;
            // The tab's own page is light by day like the others; a list starts with the band, black by day too
            // until it has gone up.
            final light = gazes || controller.folded.value, dark = !light || !c.isDay;
            final ground = light ? c.background : c.band;
            return AnnotatedRegion(
              value: dark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark,
              child: RefreshIndicator(
                onRefresh: gazes ? ShopService.to.load : controller.load,
                edgeOffset: top + _bar,
                child: CustomScrollView(
                  controller: controller.page,
                  physics: const AlwaysScrollableScrollPhysics(),
                  slivers: [
                    // The phone's clock keeps its ground; the bar leaves while she scrolls down and is back at once.
                    PinnedHeaderSliver(
                      child: ColoredBox(
                        color: ground,
                        child: SizedBox(height: top, width: double.infinity),
                      ),
                    ),
                    SliverAppBar(
                      primary: false,
                      floating: true,
                      snap: true,
                      toolbarHeight: _bar,
                      backgroundColor: ground,
                      foregroundColor: dark ? c.onBand : c.text,
                      shape: const Border(),
                      title: Logo(onBand: dark),
                      actions: [
                        // On the gazes the search is a field of its own.
                        if (!gazes && !controller.searching) const SearchButton(),
                        // Over the tabs the bag stands here, where the hearts are on the tab itself.
                        isTab ? const WishlistButton() : const BagButton(),
                        const SizedBox(width: AppSpace.xs),
                      ],
                    ),
                    if (gazes)
                      ShopGazes(controller, room: MediaQuery.sizeOf(context).height - top - _bar)
                    else
                      ..._list(context),
                    SliverPadding(padding: EdgeInsets.only(bottom: 28 + MediaQuery.paddingOf(inner).bottom)),
                  ],
                ),
              ),
            );
          }),
        ),
      ),
    );
  }

  static const _bar = 52.0;

  List<Widget> _list(BuildContext context) {
    final results = controller.results, loading = controller.loading.value;
    // The same one on every frame of a scroll: it isn't built again.
    final toolbar = PinnedHeaderSliver(child: ShopToolbar(controller, tag: tag));
    Widget box(Widget child, [double above = AppSpace.md]) => SliverPadding(
      padding: EdgeInsets.fromLTRB(AppSpace.screen, above, AppSpace.screen, 0),
      sliver: SliverToBoxAdapter(child: child),
    );
    return [
      SliverToBoxAdapter(child: ShopBand(controller)),
      if (controller.missing.value != null)
        box(ShopEmpty(controller), AppSpace.xxl)
      else ...[
        if (controller.banner.value case final banner?) box(ShopBannerStrip(banner)),
        if (controller.banner.value != null) const SliverPadding(padding: EdgeInsets.only(top: AppSpace.md)),
        SliverLayoutBuilder(
          builder: (_, at) {
            controller.fold = at.precedingScrollExtent - MediaQuery.paddingOf(context).top;
            return toolbar;
          },
        ),
        if (controller.applied case final applied when applied.isNotEmpty)
          SliverToBoxAdapter(child: ShopChips(applied)),
        if (loading && results.isEmpty)
          box(const GridSkeleton(count: 6))
        else if (controller.failed.value)
          box(LoadFailed(onRetry: controller.load), AppSpace.xxl)
        else if (results.isEmpty)
          box(ShopEmpty(controller), AppSpace.xxl)
        else ...[
          const SliverPadding(padding: EdgeInsets.only(top: AppSpace.sm)),
          // Quieter while its next products are on their way.
          SliverAnimatedOpacity(
            opacity: loading ? .45 : 1,
            duration: AppMotion.of(context, const Duration(milliseconds: 200)),
            sliver: ProductSliver(results.toList(), shades: controller.shades, turned: controller.turned),
          ),
          if (results.length < controller.count.value) box(_more(context), 28),
        ],
      ],
    ];
  }

  Widget _more(BuildContext context) => Column(
    spacing: 14,
    children: [
      Text(
        t('shop.shownOf', {'n': controller.results.length, 'total': controller.count.value}),
        style: context.text.bodyMedium.copyWith(
          color: context.colors.muted,
          fontFeatures: const [FontFeature.tabularFigures()],
        ),
      ),
      OutlinedButton(
        onPressed: controller.adding.value ? null : controller.more,
        child: Text(t(controller.adding.value ? 'shop.loading' : 'shop.showMore')),
      ),
    ],
  );
}
