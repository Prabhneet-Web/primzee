import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/controller/home_controller.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';

import 'package:primzee/widgets/announcement_strip.dart';
import 'package:primzee/widgets/home_hero.dart';
import 'package:primzee/widgets/hero_waiting.dart';
import 'package:primzee/widgets/home_foot.dart';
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
    controller.bar = MediaQuery.paddingOf(context).top + kToolbarHeight;
    // Read inside each Obx below, so staff reordering sections in Admin shows as soon as the app catches up.
    List<String> sections() => List<String>.from(
      ConfigService.to.config['home_sections'] as List? ??
          const ['hero', 'bestsellers', 'tryon', 'families', 'spotlights', 'offer', 'recent'],
    );
    return Scaffold(
      // With the hero first the bar is as black as the hero; once the page is past it, frosted glass over the page.
      extendBodyBehindAppBar: true,
      appBar: PreferredSize(
        preferredSize: const Size.fromHeight(kToolbarHeight),
        child: Obx(() {
          // Every value read first: with another section first the hero test stopped early and the bar read none,
          // which GetX refuses (the bar broke for every shopper).
          final solid = controller.solid.value, failed = shop.failed.value && shop.products.isEmpty;
          final over = sections().firstOrNull == 'hero' && !solid && !failed;
          return AppBar(
            backgroundColor: over ? c.band : Colors.transparent,
            flexibleSpace: over
                ? null
                : Glass(
                    shape: Border(bottom: BorderSide(color: c.line)),
                    child: const SizedBox.expand(),
                  ),
            foregroundColor: over ? c.onBand : c.text,
            shape: const Border(),
            // Light icons on the hero's black and at night; dark ones on the white page by day.
            systemOverlayStyle: over || !c.isDay ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark,
            leading: const SearchButton(),
            title: Logo(onBand: over),
            actions: const [WishlistButton(), SizedBox(width: 4)],
          );
        }),
      ),
      body: Obx(() {
        final order = sections(), heroFirst = order.firstOrNull == 'hero', ready = controller.ready.value;
        final top = EdgeInsets.only(top: controller.bar);
        if (shop.products.isEmpty || !ready) {
          return shop.failed.value && shop.products.isEmpty
              ? LoadFailed(onRetry: shop.load, alone: true)
              : heroFirst
              ? SingleChildScrollView(padding: top, child: const HeroWaiting())
              : ListView(
                  padding:
                      top + const EdgeInsets.fromLTRB(AppSpace.screen, AppSpace.lg, AppSpace.screen, AppSpace.screen),
                  children: const [GridSkeleton()],
                );
        }
        final strip = controller.strip.value;
        final built = {
          'hero': () => HomeHero(key: controller.hero),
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
        // Pulled down or past its end, the page goes on in the colour it starts or ends with.
        Widget past(Widget child, {required bool above}) => Stack(
          clipBehavior: Clip.none,
          children: [
            Positioned(
              top: above ? -_past : null,
              bottom: above ? null : -_past,
              left: 0,
              right: 0,
              height: _past,
              child: ColoredBox(color: c.band),
            ),
            child,
          ],
        );
        final children = [if (strip.isNotEmpty) AnnouncementStrip(strip), for (final key in order) ?built[key]?.call()];
        return RefreshIndicator(
          onRefresh: controller.refresh,
          edgeOffset: controller.bar,
          child: ListView(
            controller: controller.scroll,
            padding: top,
            children: [
              for (final (i, child) in children.indexed) i == 0 && heroFirst ? past(child, above: true) : child,
              past(const HomeFoot(), above: false),
            ],
          ),
        );
      }),
    );
  }

  static const _past = 600.0;
}
