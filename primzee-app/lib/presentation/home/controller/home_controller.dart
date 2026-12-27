import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/controller/opening_controller.dart';
import 'package:primzee/presentation/home/model/home_choice.dart';
import 'package:primzee/presentation/home/model/shop_banner.dart';
import 'package:primzee/presentation/shop/model/category_filters.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';

/// Home: the hero banners staff place in Admin › Banners, each other category's filters once the shop sells more
/// than Lenses (everything else comes from the shared catalogue), and whether the page has scrolled past the hero,
/// when the top bar goes from the hero's black to the page's glass.
class HomeController extends GetxController {
  static HomeController get to => Get.find();

  final banners = <ShopBanner>[].obs;

  /// The first announcement line staff wrote in Admin › Banners (free delivery, a code), as the website shows on a
  /// phone; '' for none.
  final strip = ''.obs;

  /// The banners have answered (or took too long): the page draws once, with nothing coming in over it later.
  final ready = false.obs;

  /// Every category besides Lenses, by slug, with its filters (its first row in the ticker, its band and its act).
  final others = <String, CategoryFilters>{}.obs;

  /// What she chose in each section, by the section's name: it stays hers when the list lets go of the section.
  final _choices = <String, HomeChoice>{};
  HomeChoice choice(String section) => _choices.putIfAbsent(section, HomeChoice.new);

  final scroll = ScrollController();
  final solid = false.obs;

  /// The hero's place in the page, and how high the top bar is (set by the screen).
  final hero = GlobalKey();
  double bar = 0;

  /// The products the hero banners link to, which lead the hero: "/p/{slug}", with or without the address or a ?shade=.
  List<String> get linked => [
    for (final b in banners)
      if (b.link.contains('/p/')) Uri.parse(b.link).path.split('/p/').last.split('/').first,
  ];

  @override
  void onInit() {
    super.onInit();
    ever(WordsService.to.locale, (_) => _banners());
    ever(ShopService.to.categories, (_) => _others()); // a category switched on or off in Admin
    scroll.addListener(_scrolled);
    _banners().timeout(const Duration(seconds: 2), onTimeout: () {}).then((_) => ready.value = true);
  }

  /// Once the page is laid out where it was scrolled to: a jump back up has no hero to measure before that.
  void _scrolled() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (isClosed) return;
    final box = hero.currentContext?.findRenderObject();
    // Not there: scrolled so far that the list let go of it.
    solid.value = box is! RenderBox || !box.attached || box.localToGlobal(Offset(0, box.size.height)).dy < bar;
  });

  @override
  void onClose() {
    scroll.dispose();
    super.onClose();
  }

  /// Pull to refresh: the shop, the banners, and Admin's latest settings and words (sections, delivery, payment).
  @override
  Future<void> refresh() async {
    await Future.wait([ShopService.to.load(), _banners(), ConfigService.to.catchUp(force: true)]);
    OpeningController.to.again();
  }

  Future<void> _banners() async {
    unawaited(_others());
    final found = await Future.wait([ShopBanner.fetch('home_hero'), ShopBanner.fetch('home_strip')]);
    banners.value = found[0];
    strip.value = found[1].firstOrNull?.title ?? '';
  }

  int _asked = 0;

  Future<void> _others() async {
    final asked = ++_asked, shop = ShopService.to, found = <String, CategoryFilters>{};
    await Future.wait([
      if (shop.several)
        for (final c in shop.categories)
          if (c.slug != ShopService.category)
            CategoryFilters.fetch(c.slug).then<void>((f) => found[c.slug] = f, onError: (_) {}), // offline: left out
    ]);
    if (asked == _asked) others.value = found; // a newer ask (a switch in Admin, the language) wins over a slower one
  }
}
