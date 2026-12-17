import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/model/shop_banner.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';

/// Home: the hero banners staff place in Admin › Banners (everything else comes from the shared catalogue), and
/// whether the page has scrolled past the hero photo, when the see-through top bar turns solid.
class HomeController extends GetxController {
  final banners = <ShopBanner>[].obs;

  /// The announcement strip staff write in Admin › Banners (free delivery, a code), as the website's header shows.
  final strip = <String>[].obs;
  final scroll = ScrollController();
  final solid = false.obs;

  /// How far down the photo ends (set by the screen from the phone's height).
  double fold = 400;

  @override
  void onInit() {
    super.onInit();
    ever(WordsService.to.locale, (_) => _banners());
    scroll.addListener(() => solid.value = scroll.offset > fold);
    _banners();
  }

  @override
  void onClose() {
    scroll.dispose();
    super.onClose();
  }

  /// Pull to refresh: the shop, the banners, and Admin's latest settings and words (sections, delivery, payment).
  @override
  Future<void> refresh() => Future.wait([ShopService.to.load(), _banners(), ConfigService.to.catchUp(force: true)]);

  Future<void> _banners() async {
    final found = await Future.wait([ShopBanner.fetch('home_hero'), ShopBanner.fetch('home_strip')]);
    banners.value = found[0];
    strip.value = [for (final b in found[1].take(2)) b.title]; // the website's announcement strip shows two
  }
}
