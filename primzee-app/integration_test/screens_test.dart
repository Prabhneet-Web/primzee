import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:integration_test/integration_test.dart';

import 'package:primzee/main.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/presentation/shop/controller/shop_controller.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/sheet.dart';
import 'package:primzee/widgets/shop_filters_sheet.dart';

/// Walks through the app's main screens against a real API and photographs each one (`make shots`): a look at the
/// whole design with real photos and words. Run it against the test stack, never live data.
const _access = String.fromEnvironment('SHOT_ACCESS'), _refresh = String.fromEnvironment('SHOT_REFRESH');

void main() {
  final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  Future<void> wait(WidgetTester tester, [int seconds = 3]) async {
    for (var i = 0; i < seconds * 4; i++) {
      await tester.pump(const Duration(milliseconds: 250));
    }
  }

  Future<void> scroll(WidgetTester tester, double by) async {
    await tester.dragFrom(const Offset(200, 600), Offset(0, -by));
    await wait(tester, 2);
  }

  testWidgets('every main screen, photographed', (tester) async {
    await start();
    // SHOT_APPEARANCE=light or dark photographs that look; by default the app follows the phone.
    await AppTheme.use(const String.fromEnvironment('SHOT_APPEARANCE', defaultValue: 'system'));
    if (AuthService.to.signedIn || _access.isNotEmpty) await AuthService.to.signOut();
    runApp(const PrimzeeApp());
    await wait(tester, 6);
    await binding.takeScreenshot('01-home');
    await scroll(tester, 600);
    await binding.takeScreenshot('02-home-scrolled');
    await scroll(tester, 700);
    await binding.takeScreenshot('03-home-families');
    await scroll(tester, 700);
    await binding.takeScreenshot('04-home-bestsellers');

    final nav = MainNavigationController.to;
    nav.tab.value = MainNavigationController.shop;
    await wait(tester);
    await binding.takeScreenshot('05-shop');
    openSheet(const ShopFiltersSheet(tag: ShopController.tabTag));
    await wait(tester);
    await binding.takeScreenshot('05b-filters');
    Get.back();
    await wait(tester, 1);
    await tester.tap(find.byTooltip(RegExp('^Sort by')).first);
    await wait(tester);
    await binding.takeScreenshot('05d-sort');
    Get.back();
    await wait(tester, 1);
    for (final p in ShopService.to.products.take(2)) {
      ShopService.to.toggleCompare(p.slug);
    }
    await wait(tester);
    await binding.takeScreenshot('05e-compare-tray');
    ShopService.to.compare.clear();
    await wait(tester, 1);
    final saved = ShopService.to.products.first.variants.first.code;
    ShopService.to.wish.add(saved);
    Get.toNamed(AppRoutes.wishlist);
    await wait(tester);
    await binding.takeScreenshot('05c-wishlist');
    Get.back();
    ShopService.to.wish.remove(saved);
    await wait(tester, 1);

    AppRoutes.openProduct(ShopService.to.products.first.slug);
    await wait(tester, 5);
    await binding.takeScreenshot('06-product');
    await scroll(tester, 650);
    await binding.takeScreenshot('07-product-options');
    await scroll(tester, 900);
    await binding.takeScreenshot('07b-product-details');
    Get.back();
    await wait(tester);

    nav.tab.value = MainNavigationController.tryOn;
    await wait(tester);
    await binding.takeScreenshot('08-try-on');

    // A box in the (test stack's) bag, so the bag and checkout show their real layout.
    final detail = await ApiService.to.get('/api/v1/store/products/${ShopService.to.products.first.slug}') as Map;
    final sku = ((detail['variants'] as List).first['skus'] as List).firstWhere(
      (s) => (s['quantity_available'] as num) > 0,
    );
    await CartService.to.add([
      {'sku_code': '${sku['sku_code']}', 'quantity': 2},
    ]);
    nav.tab.value = MainNavigationController.bag;
    await wait(tester);
    await binding.takeScreenshot('09-bag');

    nav.tab.value = MainNavigationController.account;
    await wait(tester);
    await binding.takeScreenshot('10-account');

    Get.toNamed(AppRoutes.checkout);
    await wait(tester, 4);
    await binding.takeScreenshot('11-checkout');
    Get.back();
    await wait(tester);

    Get.toNamed(AppRoutes.giftCards);
    await wait(tester);
    await binding.takeScreenshot('12-gift-cards');
    Get.back();
    await wait(tester);

    Get.toNamed(AppRoutes.signIn);
    await wait(tester);
    await binding.takeScreenshot('14-sign-in');
    Get.back();
    await wait(tester);

    Get.toNamed(AppRoutes.contact);
    await wait(tester);
    await binding.takeScreenshot('15-contact');
    Get.back();
    await wait(tester);

    Get.toNamed(AppRoutes.track);
    await wait(tester);
    await binding.takeScreenshot('16-track');
    Get.back();
    await wait(tester);

    Get.toNamed(AppRoutes.help);
    await wait(tester);
    await binding.takeScreenshot('17-help');
    Get.back();
    await wait(tester);
    final pages = await ApiService.to.get('/api/v1/store/pages');
    final first = (pages is Map ? pages['results'] as List : pages as List).firstOrNull;
    if (first != null) {
      Get.toNamed(AppRoutes.page, arguments: '${first['slug']}');
      await wait(tester);
      await binding.takeScreenshot('19-info-page');
      Get.back();
      await wait(tester);
    }

    // Signed in (`make shots SHOT_ACCESS=… SHOT_REFRESH=…`, a test-stack shopper from `manage.py dev_shopper`):
    // the account pages with real orders, wallet and points.
    if (_access.isNotEmpty) {
      const vault = FlutterSecureStorage();
      await vault.write(key: 'access', value: _access);
      await vault.write(key: 'refresh', value: _refresh);
      await AuthService.to.init();
      await AuthService.to.loadMe();
      nav.tab.value = MainNavigationController.account;
      await wait(tester);
      await binding.takeScreenshot('20-account-signed-in');
      for (final (name, route) in [
        ('21-orders', AppRoutes.orders),
        ('23-wallet', AppRoutes.wallet),
        ('24-rewards', AppRoutes.rewards),
        ('25-addresses', AppRoutes.addresses),
        ('26-profile', AppRoutes.profile),
        ('27-reminders', AppRoutes.reminders),
        ('28-reorders', AppRoutes.reorders),
        ('29-prescriptions', AppRoutes.prescriptions),
      ]) {
        Get.toNamed(route);
        await wait(tester);
        await binding.takeScreenshot(name);
        Get.back();
        await wait(tester, 1);
      }
      Get.toNamed(AppRoutes.addresses);
      await wait(tester);
      await tester.tap(find.byType(FilledButton).last);
      await wait(tester);
      await binding.takeScreenshot('25b-address-sheet');
      Get.back();
      await wait(tester, 1);
      Get.back();
      await wait(tester, 1);
      final orders = await ApiService.to.get('/api/v1/store/orders');
      final list = orders is Map ? orders['results'] as List : orders as List;
      if (list.isNotEmpty) {
        Get.toNamed(AppRoutes.order, arguments: (number: '${list.first['order_number']}', fresh: true, unpaid: false));
        await wait(tester);
        await binding.takeScreenshot('22-order');
        await scroll(tester, 700);
        await binding.takeScreenshot('22b-order-scrolled');
        Get.back();
        await wait(tester);
        Get.toNamed(AppRoutes.order, arguments: (number: '${list[1]['order_number']}', fresh: false, unpaid: false));
        await wait(tester);
        await binding.takeScreenshot('22c-order-detail');
        Get.back();
        await wait(tester);
      }
      // The shopper's own bag (a signed-in bag isn't the guest's), so checkout shows its real layout.
      await CartService.to.add([
        {'sku_code': '${sku['sku_code']}', 'quantity': 1},
      ]);
      nav.tab.value = MainNavigationController.bag;
      await wait(tester);
      await scroll(tester, 900);
      await binding.takeScreenshot('09b-bag-signed-in');
      Get.toNamed(AppRoutes.checkout);
      await wait(tester, 4);
      await binding.takeScreenshot('30-checkout-signed-in');
      await scroll(tester, 900);
      await binding.takeScreenshot('31-checkout-delivery');
      await scroll(tester, 900);
      await binding.takeScreenshot('32-checkout-payment');
      Get.back();
      await wait(tester);
      // Arabic, right to left, signed in.
      await WordsService.to.use('ar');
      await wait(tester, 3);
      nav.tab.value = MainNavigationController.account;
      await wait(tester);
      await binding.takeScreenshot('33-account-ar');
      nav.tab.value = MainNavigationController.bag;
      await wait(tester);
      await binding.takeScreenshot('34-bag-ar');
      Get.toNamed(AppRoutes.checkout);
      await wait(tester, 4);
      await binding.takeScreenshot('35-checkout-ar');
      Get.back();
      await wait(tester);
      AppRoutes.openProduct(ShopService.to.products.first.slug);
      await wait(tester, 4);
      await binding.takeScreenshot('36-product-ar');
      Get.back();
      await WordsService.to.use('en');
      await wait(tester, 3);
      final mine = CartService.to.cart.value?.lines ?? const [];
      for (final line in [...mine]) {
        await CartService.to.remove(line);
      }
      await AuthService.to.signOut();
      await wait(tester, 1);
    }

    // A field in use and one with a problem.
    Get.toNamed(AppRoutes.contact);
    await wait(tester);
    await tester.ensureVisible(find.byType(FilledButton).last);
    await wait(tester, 1);
    await tester.tap(find.byType(FilledButton).last);
    await wait(tester);
    await tester.drag(find.byType(Scrollable).first, const Offset(0, 2000));
    await wait(tester);
    await tester.tap(find.byType(TextField).first);
    await wait(tester);
    await binding.takeScreenshot('18-contact-errors');
    Get.back();
    await wait(tester);

    nav.tab.value = MainNavigationController.home;
    await WordsService.to.use('ar');
    await wait(tester, 4);
    await binding.takeScreenshot('13-home-arabic');
    await WordsService.to.use('en');
    await wait(tester);
    expect(find.byType(MaterialApp), findsOneWidget);
  });
}
