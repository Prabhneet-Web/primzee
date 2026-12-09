import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:get/get.dart';
import 'package:get_storage/get_storage.dart';

import 'package:primzee/services/config_service.dart';
import 'package:primzee/utils/app_routes.dart';

/// The first-open welcome: the slides staff set in Admin › Banners, Next through them, then the shop.
class WelcomeController extends GetxController {
  final slides = ConfigService.to.welcome;
  final pages = PageController();
  final index = 0.obs;

  bool get last => index.value >= slides.length - 1;

  /// The next slide (a jump when the phone asks for less motion), or the shop after the last one.
  void next({bool still = false}) {
    if (last) return done();
    still
        ? pages.jumpToPage(index.value + 1)
        : pages.nextPage(duration: const Duration(milliseconds: 320), curve: Curves.easeOutCubic);
  }

  /// Skip or Start shopping: the welcome never shows again on this phone.
  void done() {
    unawaited(GetStorage().write('welcomed', true));
    ConfigService.to.welcome = const [];
    unawaited(Get.offAllNamed(AppRoutes.home));
  }

  @override
  void onClose() {
    pages.dispose();
    super.onClose();
  }
}
