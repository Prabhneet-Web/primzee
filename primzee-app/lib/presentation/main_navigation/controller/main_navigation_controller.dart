import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

import 'package:primzee/widgets/feedback.dart';

/// Which bottom tab is open: Home, Shop, Try on, Bag, Account.
class MainNavigationController extends GetxController {
  static MainNavigationController get to => Get.find();

  static const home = 0, shop = 1, tryOn = 2, bag = 3, account = 4;

  final tab = home.obs;

  /// Where the Bag tab is on the screen: what is added from a card flies there.
  final bagTab = GlobalKey();

  @override
  void onInit() {
    super.onInit();
    // A toast from the last tab ("added to your bag") is cleared on a tab change: it would sit over the next tab's
    // pinned action (the bag's Secure checkout).
    ever(tab, (_) => rootMessengerKey.currentState?.hideCurrentSnackBar());
  }

  /// A tab, from a page over it.
  void open(int which) {
    Get.until((route) => route.isFirst);
    rootMessengerKey.currentState?.hideCurrentSnackBar(); // it may be the open tab already
    tab.value = which;
  }
}
