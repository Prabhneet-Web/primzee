import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/screen/account_screen.dart';
import 'package:primzee/presentation/bag/screen/bag_screen.dart';
import 'package:primzee/presentation/home/screen/home_screen.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/presentation/shop/controller/shop_controller.dart';
import 'package:primzee/presentation/shop/screen/shop_screen.dart';
import 'package:primzee/presentation/try_on/screen/try_on_intro_screen.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/widgets/app_tab_bar.dart';
import 'package:primzee/widgets/compare_tray.dart';

/// The app's five tabs, Try on raised in the middle; the Bag tab shows how many boxes are in it. Each tab keeps its
/// place while another is open; the compare tray floats above them.
class MainNavigationScreen extends GetView<MainNavigationController> {
  const MainNavigationScreen({super.key});

  @override
  Widget build(BuildContext context) => Obx(
    () => Scaffold(
      extendBody: true, // the pages scroll on under the frosted tab bar
      body: IndexedStack(
        index: controller.tab.value,
        children: const [
          HomeScreen(),
          ShopScreen(tag: ShopController.tabTag),
          TryOnIntroScreen(),
          BagScreen(),
          AccountScreen(),
        ],
      ),
      bottomNavigationBar: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const CompareTray(),
          AppTabBar(
            tabs: [
              (t('common.home'), AppIcons.house, AppIcons.houseFill),
              (t('nav.shop'), AppIcons.squaresFour, AppIcons.squaresFourFill),
              (t('nav.tryOn'), AppIcons.eye, AppIcons.eyeFill),
              (t('app.bag'), AppIcons.handbag, AppIcons.handbagFill),
              (t('nav.account'), AppIcons.user, AppIcons.userFill),
            ],
            selected: controller.tab.value,
            onSelect: (i) {
              // Shop tapped again: back to its top.
              if (i == MainNavigationController.shop && i == controller.tab.value) {
                Get.find<ShopController>(tag: ShopController.tabTag).toTop();
              }
              controller.tab.value = i;
            },
            featured: MainNavigationController.tryOn,
            badges: {MainNavigationController.bag: CartService.to.count},
            badgeKey: controller.bagTab,
            added: CartService.to.added.value,
          ),
        ],
      ),
    ),
  );
}
