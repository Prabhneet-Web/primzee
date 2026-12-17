import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/controller/home_controller.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/scaling_utility.dart';

import 'package:primzee/widgets/announcement_strip.dart';
import 'package:primzee/widgets/home_hero.dart';
import 'package:primzee/widgets/shade_ticker.dart';
import 'package:primzee/widgets/colour_families.dart';
import 'package:primzee/widgets/category_tiles.dart';
import 'package:primzee/widgets/spotlights.dart';
import 'package:primzee/widgets/bestsellers.dart';
import 'package:primzee/widgets/try_band.dart';
import 'package:primzee/widgets/why_primzee.dart';
import 'package:primzee/widgets/recently_viewed.dart';
import 'package:primzee/widgets/search_button.dart';
import 'package:primzee/widgets/wishlist_button.dart';
import 'package:primzee/widgets/grid_skeleton.dart';
import 'package:primzee/widgets/logo.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/glass.dart';
import 'package:primzee/utils/shades.dart';

/// The shop's home: the sections staff switch on, in their order (Admin › Settings › Website › Home page sections).
/// "Shop by category" and the category bands show once the shop sells more than Lenses.
class HomeScreen extends GetView<HomeController> {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final shop = ShopService.to, c = context.colors;
    // Read inside each Obx below, so staff reordering sections in Admin shows as soon as the app catches up.
    List<String> sections() => List<String>.from(
      ConfigService.to.config['home_sections'] as List? ??
          const ['hero', 'ticker', 'families', 'bestsellers', 'tryon', 'offer', 'recent'],
    );
    return Scaffold(
      // With the hero first, the page starts under a see-through top bar that turns to frosted glass once scrolled.
      extendBodyBehindAppBar: true,
      appBar: PreferredSize(
        preferredSize: const Size.fromHeight(kToolbarHeight),
        child: Obx(() {
          // Every value read first: with another section first the hero test stopped early and the bar read none,
          // which GetX refuses (the bar broke for every shopper).
          final solid = controller.solid.value, loaded = shop.products.isNotEmpty;
          final over = sections().firstOrNull == 'hero' && !solid && loaded;
          return AppBar(
            backgroundColor: Colors.transparent,
            flexibleSpace: over
                ? null
                : Glass(
                    shape: Border(bottom: BorderSide(color: c.line)),
                    child: const SizedBox.expand(),
                  ),
            foregroundColor: over ? c.onBand : c.text,
            shape: const Border(),
            // Light icons on the hero's photo and at night; dark ones on the white page by day.
            systemOverlayStyle: over || !c.isDay ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark,
            leading: const SearchButton(),
            title: Logo(onBand: over),
            actions: const [WishlistButton(), SizedBox(width: 4)],
          );
        }),
      ),
      body: Obx(() {
        if (shop.products.isEmpty) {
          return shop.failed.value
              ? LoadFailed(onRetry: shop.load)
              : ListView(
                  padding: EdgeInsets.fromLTRB(
                    AppSpace.screen,
                    MediaQuery.paddingOf(context).top + kToolbarHeight + AppSpace.lg,
                    AppSpace.screen,
                    AppSpace.screen,
                  ),
                  children: [GridSkeleton(label: t('shop.loading'))],
                );
        }
        final order = sections(), strip = controller.strip;
        final built = {
          'hero': () => const HomeHero(),
          'ticker': () => ShadeTicker(
            shades: shadesOf(shop.lenses.toList()),
            more: [for (final c in shop.categories) ?controller.others[c.slug]?.lead],
          ),
          'categories': () => const CategoryTiles(),
          'spotlights': () => const Spotlights(),
          'families': () => const ColourFamilies(),
          'bestsellers': () => const Bestsellers(),
          'tryon': () => const TryBand(),
          'offer': () => const WhyPrimzee(),
          'recent': () => const RecentlyViewed(),
        };
        return RefreshIndicator(
          onRefresh: controller.refresh,
          child: ListView(
            controller: controller.scroll,
            padding: order.firstOrNull == 'hero'
                ? EdgeInsets.zero
                : EdgeInsets.only(top: MediaQuery.paddingOf(context).top + kToolbarHeight),
            children: [
              // The announcement strip sits at the top, or just under the full-screen hero photo.
              if (order.firstOrNull != 'hero' && strip.isNotEmpty) AnnouncementStrip(strip),
              for (final (i, key) in order.indexed) ...[
                ?built[key]?.call(),
                if (i == 0 && key == 'hero' && strip.isNotEmpty) AnnouncementStrip(strip),
              ],
              SizedBox(height: AppSpace.xxl.h + MediaQuery.paddingOf(context).bottom),
            ],
          ),
        );
      }),
    );
  }
}
