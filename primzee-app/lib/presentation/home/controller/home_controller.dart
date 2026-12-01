import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/model/shop_banner.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';

/// Home: the hero banners staff place in Admin › Banners (everything else comes from the shared catalogue), and
/// whether the page has scrolled past the hero photo, when the see-through top bar turns solid.
class HomeController extends GetxController {
  final banners = <ShopBanner>[].obs;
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

  @override
  Future<void> refresh() => Future.wait([ShopService.to.load(), _banners()]);

  Future<void> _banners() async => banners.value = await ShopBanner.fetch('home_hero');
}
