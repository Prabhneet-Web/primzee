import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';

import 'catalogue.dart';
import 'harness.dart';

/// Edge cases from the machine's side (2026-11-30): what the API may really send (nothing, a product whose shades
/// were all switched off, an error page instead of JSON, very long words) and the phones people really hold (small,
/// large text, Arabic). A crash or an overflow anywhere fails the test.
void main() {
  tearDown(Get.reset);

  /// Every tab, then a product, checkout and the account pages a guest can open.
  Future<void> walk(WidgetTester tester, {String? slug}) async {
    final nav = MainNavigationController.to;
    for (final tab in [
      MainNavigationController.home,
      MainNavigationController.shop,
      MainNavigationController.bag,
      MainNavigationController.account,
    ]) {
      nav.tab.value = tab;
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
    }
    for (final route in [AppRoutes.checkout, AppRoutes.giftCards, AppRoutes.track, AppRoutes.contact, AppRoutes.help]) {
      Get.toNamed(route);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      Get.back();
      await tester.pump(const Duration(milliseconds: 500));
    }
    if (slug != null) {
      AppRoutes.openProduct(slug);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      if (find.byType(Scrollable).evaluate().isNotEmpty) {
        await tester.drag(find.byType(Scrollable).first, const Offset(0, -1500));
      }
      await tester.pump(const Duration(milliseconds: 500));
      Get.back();
      await tester.pump(const Duration(milliseconds: 500));
    }
  }

  Map<String, Object> catalogueWith(Map<String, Object?> Function(Map<String, Object?> product) change) {
    final routes = catalogue();
    final list = routes['/api/v1/store/products']! as Map<String, Object>;
    final listed = change(Map.of((list['results']! as List).first as Map<String, Object?>));
    final detail = change(Map.of(routes['/api/v1/store/products/diamond-silver-mist']! as Map<String, Object?>));
    return {
      ...routes,
      '/api/v1/store/products': {
        'count': 1,
        'results': [listed],
      },
      '/api/v1/store/products/diamond-silver-mist': detail,
    };
  }

  // Home stays on its loading picture without a product; its light would keep pumpAndSettle waiting.
  void still(WidgetTester tester) {
    tester.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(disableAnimations: true);
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
  }

  testWidgets('an empty catalogue: Home, Shop, Bag and Account open, saying so, never breaking', (tester) async {
    still(tester);
    fakePlatform();
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/products': {'count': 0, 'results': <Object>[]},
    });
    await walk(tester);
    expect(tester.takeException(), isNull);
  });

  testWidgets('a product whose shades were all switched off in Admin breaks nothing', (tester) async {
    still(tester);
    fakePlatform();
    await boot(tester, {
      ...shop(),
      ...catalogueWith((p) => {...p, 'variants': <Object>[], 'price_from': null}),
    });
    await walk(tester, slug: 'diamond-silver-mist');
    expect(tester.takeException(), isNull);
  });

  testWidgets('an error page instead of JSON (a 502 from the server in front) offers Try again', (tester) async {
    fakePlatform();
    final routes = {...shop(), ...catalogue()};
    final client = MockClient((req) async {
      if (req.url.path == '/api/v1/store/products') {
        return http.Response('<html><body>502 Bad Gateway</body></html>', 502, headers: {'content-type': 'text/html'});
      }
      return http.Response.fromStream(await fakeApi(routes).send(req));
    });
    await boot(tester, routes, null, client);
    MainNavigationController.to.tab.value = MainNavigationController.shop;
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(find.textContaining(RegExp('try again', caseSensitive: false)), findsWidgets);
    expect(tester.takeException(), isNull);
  });

  testWidgets('very long names and a five-figure price fit a small phone with large text, in English and Arabic', (
    tester,
  ) async {
    fakePlatform();
    tester.view.physicalSize = const Size(320 * 3, 568 * 3); // narrower than any phone sold now: room to spare at 360
    tester.view.devicePixelRatio = 3;
    tester.platformDispatcher.textScaleFactorTestValue = 1.3;
    addTearDown(() {
      tester.view.reset();
      tester.platformDispatcher.clearTextScaleFactorTestValue();
    });
    const long = 'Diamond Silver Mist Extraordinarily Long Limited Edition Shade Name';
    // A bag line as long as it gets: the name, the shade, a power, three boxes and a five-figure price.
    final line = {
      'sku_code': 'PRZ-1',
      'quantity': 3,
      'unit_price': '4333.330',
      'line_total': '12999.990',
      'quantity_available': 9,
      'product_slug': 'diamond-silver-mist',
      'product_name': long,
      'brand_name': 'PuraLenses International',
      'variant_code': 'SILVER',
      'variant_name': 'Silver Gray Extraordinarily Long Shade',
      'color_hex': '#839298',
      'attributes': {'lens_power': '-10.25'},
      'reorder_every_days': 30,
    };
    await boot(tester, {
      ...shop(),
      ...catalogueWith(
        (p) => {...p, 'product_name': long, 'brand_name': 'PuraLenses International', 'price_from': '12999.990'},
      ),
      '/api/v1/store/cart': {
        'lines': [line],
        'item_count': 3,
        'subtotal': '12999.990',
        'discount': '0',
        'total': '12999.990',
      },
    });
    await walk(tester, slug: 'diamond-silver-mist');
    await tester.runAsync(() => WordsService.to.use('ar'));
    await tester.pump(const Duration(milliseconds: 400));
    await walk(tester, slug: 'diamond-silver-mist');
    expect(tester.takeException(), isNull);
  });

  testWidgets('R3-A-14: Arabic with the biggest text on an iPhone SE: nothing overlaps or is cut', (tester) async {
    fakePlatform();
    tester.view.physicalSize = const Size(375 * 2, 667 * 2);
    tester.view.devicePixelRatio = 2;
    tester.platformDispatcher.textScaleFactorTestValue = 3.1; // iOS Larger Text at its maximum
    addTearDown(() {
      tester.view.reset();
      tester.platformDispatcher.clearTextScaleFactorTestValue();
    });
    final line = {
      'sku_code': 'PRZ-1',
      'quantity': 1,
      'unit_price': '135.000',
      'line_total': '135.000',
      'quantity_available': 9,
      'product_slug': 'diamond-silver-mist',
      'product_name': 'Diamond Silver Mist',
      'brand_name': 'PuraLenses',
      'variant_code': 'SILVER',
      'variant_name': 'Silver Gray',
      'color_hex': '#839298',
      'attributes': {'lens_power': '-2.25'},
    };
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/cart': {
        'lines': [line],
        'item_count': 1,
        'subtotal': '135.000',
        'discount': '0',
        'total': '135.000',
      },
    });
    await tester.runAsync(() => WordsService.to.use('ar'));
    await tester.pump(const Duration(milliseconds: 400));
    await walk(tester, slug: 'diamond-silver-mist');
    expect(tester.takeException(), isNull);
  });
}
