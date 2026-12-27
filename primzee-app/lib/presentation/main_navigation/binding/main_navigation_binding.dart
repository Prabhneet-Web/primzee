import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/account_controller.dart';
import 'package:primzee/presentation/home/controller/opening_controller.dart';
import 'package:primzee/presentation/home/controller/home_controller.dart';
import 'package:primzee/presentation/home/controller/scan_controller.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/presentation/shop/controller/shop_controller.dart';

class MainNavigationBinding extends Bindings {
  @override
  void dependencies() {
    Get.put(MainNavigationController());
    Get.put(HomeController());
    Get.put(OpeningController());
    Get.put(ScanController());
    Get.put(AccountController());
    Get.put(ShopController(), tag: ShopController.tabTag);
  }
}
