import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

import 'package:primzee/widgets/feedback.dart';

/// Which bottom tab is open: Home, Shop, Try on, Bag, Account.
class MainNavigationController extends GetxController {
  static MainNavigationController get to => Get.find();

  static const home = 0, shop = 1, tryOn = 2, bag = 3, account = 4;

  final tab = home.obs;

  /// The Shop tab's search box: the search button on Home opens Shop with it focused.
  final searchFocus = FocusNode();

  @override
  void onInit() {
    super.onInit();
    // A toast from the last tab ("added to your bag") is cleared on a tab change: it would sit over the next tab's
    // pinned action (the bag's Secure checkout).
    ever(tab, (_) => rootMessengerKey.currentState?.hideCurrentSnackBar());
  }

  void openSearch() {
    Get.until((route) => route.isFirst);
    tab.value = shop;
    WidgetsBinding.instance.addPostFrameCallback((_) => searchFocus.requestFocus());
  }

  @override
  void onClose() {
    searchFocus.dispose();
    super.onClose();
  }
}
