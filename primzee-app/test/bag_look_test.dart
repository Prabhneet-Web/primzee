import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'package:primzee/presentation/bag/model/cart.dart';
import 'package:primzee/presentation/checkout/controller/checkout_controller.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/presentation/shop/screen/shop_screen.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/widgets/bag_button.dart';
import 'package:primzee/widgets/bottom_bar.dart';
import 'package:primzee/widgets/feedback.dart';
import 'package:primzee/widgets/order_peek.dart';
import 'package:primzee/widgets/product_card.dart';
import 'package:primzee/widgets/shade_circle.dart';

import 'catalogue.dart';
import 'harness.dart';

/// The bag and checkout in the website's look: what is new in them besides the look.
void main() {
  setUp(fakePlatform);
  tearDown(Get.reset);

  final box = Map<String, Object?>.from(((catalogue()['/api/v1/store/cart/items']! as Map)['lines'] as List).first);
  Map<String, Object> bag(List<Map<String, Object?>> lines) => {
    'lines': lines,
    'item_count': lines.length,
    'subtotal': '258.000',
    'discount': '25.800',
    'coupon_code': 'PRIMZEE10',
    'total': '232.200',
  };
  // Two boxes with 10% off: line_total is after the code, as the API sends it.
  final two = {
    ...box,
    'quantity': 2,
    'line_total': '232.200',
    'attributes': {'lens_power': '0', 'pack_quantity': '10'},
    'reorder_every_days': 60,
  };

  Future<void> openBag(WidgetTester tester) async {
    MainNavigationController.to.tab.value = MainNavigationController.bag;
    await tester.pumpAndSettle();
  }

  /// Scrolled to the middle first: at the top it lies under the bar.
  Future<void> tapAt(WidgetTester tester, Finder what) async {
    Scrollable.ensureVisible(tester.element(what), alignment: .5);
    await tester.pumpAndSettle();
    await tester.tap(what);
  }

  testWidgets('something sold out in the bag: no checkout until it is gone', (tester) async {
    final gone = {...box, 'sku_code': 'GONE', 'product_name': 'Doll Eye Lashes', 'quantity_available': 0};
    final routes = {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/cart': bag([box, gone]),
    };
    await boot(tester, routes);
    await openBag(tester);
    final checkout = find.widgetWithText(FilledButton, 'Secure checkout');
    expect(tester.widget<FilledButton>(checkout).onPressed, isNull);
    expect(find.text('No longer available. Remove it to continue.', skipOffstage: false), findsOneWidget);

    CartService.to.cart.value = Cart.fromJson(bag([box]));
    await tester.pumpAndSettle();
    expect(tester.widget<FilledButton>(checkout).onPressed, isNotNull);
  });

  testWidgets('a line costs what it does before the code, which has a row under its own name; its reminder changes', (
    tester,
  ) async {
    final seen = <http.Request>[];
    final config = {
      ...shop()['/api/v1/store/app-config']! as Map<String, Object>,
      'message_channels': ['whatsapp'],
      'reorder_intervals': [30, 60, 90],
    };
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/app-config': config,
      '/api/v1/store/cart': bag([two]),
      '/api/v1/store/cart/items/PRZ-DSM-0': bag([two]),
    }, seen);
    await openBag(tester);
    expect(find.text('QAR\u00a0258'), findsWidgets); // the line's and the subtotal's
    expect(find.text('10 lenses · QAR\u00a0129 each'), findsOneWidget);
    expect(find.text('PRIMZEE10', skipOffstage: false), findsOneWidget);
    expect(find.text('−QAR\u00a025.80', skipOffstage: false), findsOneWidget);

    await tapAt(tester, find.text('Remind me every 60 days'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Remind me every 30 days'));
    await tester.pumpAndSettle();
    expect(jsonDecode(seen.lastWhere((r) => r.method == 'PATCH').body), {'quantity': 2, 'reorder_every_days': 30});
  });

  testWidgets('Undo puts a removed line back once, however often it is hit', (tester) async {
    final seen = <http.Request>[];
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/cart': bag([box]),
      '/api/v1/store/cart/items/PRZ-DSM-0': bag([]),
    }, seen);
    await openBag(tester);
    await tester.tap(find.text('Remove'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    await tester.tap(find.text('Undo'));
    await tester.pump(const Duration(milliseconds: 120)); // it still slides away
    await tester.tap(find.text('Undo'));
    await tester.pumpAndSettle();
    expect(seen.where((r) => r.method == 'POST' && r.url.path == '/api/v1/store/cart/items'), hasLength(1));
  });

  testWidgets('a reminder chosen while one more box is on its way keeps that box', (tester) async {
    final seen = <http.Request>[],
        routes = {
          ...shop(),
          ...catalogue(),
          '/api/v1/store/cart/items/PRZ-DSM-0': bag([two]),
        };
    await boot(tester, routes, null, fakeApi(routes, seen, const Duration(milliseconds: 300)));
    CartService.to.cart.value = Cart.fromJson(bag([two]));
    final line = CartService.to.cart.value!.lines.single;
    routes['/api/v1/store/cart/items/PRZ-DSM-0'] = bag([
      {...two, 'quantity': 3},
    ]);
    CartService.to.setQuantity(line, 3);
    final done = CartService.to.remind(line, 30); // from the sheet that opened before
    await tester.pumpAndSettle(const Duration(seconds: 1));
    expect(await done, isTrue);
    expect(
      [for (final r in seen.where((r) => r.method == 'PATCH')) jsonDecode(r.body)],
      [
        {'quantity': 3},
        {'quantity': 3, 'reorder_every_days': 30},
      ],
    );
  });

  testWidgets('a quick add with no connection says so where she is; the product page doesn\'t open', (tester) async {
    final routes = {...shop(), ...catalogue()};
    final answers = fakeApi(routes);
    await boot(
      tester,
      routes,
      null,
      MockClient((req) async {
        if (req.url.path.contains('/store/products/')) throw http.ClientException('offline');
        return http.Response.fromStream(
          await answers.send(http.Request(req.method, req.url)..bodyBytes = req.bodyBytes),
        );
      }),
    );
    final product = Product.sellable(
      Map<String, dynamic>.from(((catalogue()['/api/v1/store/products']! as Map)['results'] as List).first as Map),
    )!;
    final done = await tester.runAsync(() => CartService.to.addOne(product, product.variants.first.code));
    await tester.pump(const Duration(milliseconds: 300));
    expect(done, isFalse);
    expect(find.text('We couldn\'t update your bag. Try again.'), findsOneWidget);
    expect(Get.currentRoute, AppRoutes.home);
    await tester.pumpAndSettle(const Duration(seconds: 5));
  });

  testWidgets('a quick add flies from the card to the Bag tab, whose number follows as it lands', (tester) async {
    await boot(tester, {...shop(), ...catalogue()});
    MainNavigationController.to.tab.value = MainNavigationController.shop;
    await tester.pumpAndSettle();
    final button = find
        .descendant(
          of: find.descendant(of: find.byType(ShopScreen), matching: find.byType(ProductCard)),
          matching: find.byIcon(AppIcons.handbag),
        )
        .first;
    Scrollable.ensureVisible(tester.element(button), alignment: .5);
    await tester.pumpAndSettle();
    final from = tester.getCenter(button), before = CartService.to.count;
    final flying = find.byWidgetPredicate((w) => w is ShadeCircle && w.size == 40);
    await tester.tap(button);
    for (var i = 0; i < 10 && flying.evaluate().isEmpty; i++) {
      await tester.pump(const Duration(milliseconds: 10));
    }
    await tester.pump(const Duration(milliseconds: 400));
    final way = tester.getCenter(flying);
    expect(way.dy, greaterThan(from.dy));
    expect(CartService.to.count, before);
    await tester.pump(const Duration(milliseconds: 200));
    await tester.pump(const Duration(milliseconds: 10));
    expect(flying, findsNothing);
    expect(CartService.to.count, greaterThan(before));
    expect(find.text('View bag'), findsOneWidget);
    await tester.pumpAndSettle(const Duration(seconds: 6));
  });

  testWidgets('back in the bag by the button in the bar: no message over Secure checkout, whichever tab was open', (
    tester,
  ) async {
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/cart': bag([box]),
    });
    for (final tab in [MainNavigationController.home, MainNavigationController.bag]) {
      MainNavigationController.to.tab.value = tab;
      await tester.pumpAndSettle();
      AppRoutes.openProduct('diamond-silver-mist');
      await tester.pumpAndSettle();
      showToast('Added to your bag', actionLabel: 'View bag');
      await tester.pump(const Duration(milliseconds: 400));
      await tester.tap(find.byType(BagButton).hitTestable());
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      expect(find.text('View bag'), findsNothing, reason: 'from tab $tab');
      expect(find.widgetWithText(FilledButton, 'Secure checkout').hitTestable(), findsOneWidget);
      await tester.pumpAndSettle(const Duration(seconds: 6));
    }
  });

  testWidgets("the bag's number pops when something lands in it, not when a page opens", (tester) async {
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/cart': bag([box]),
    });
    Future<bool> pops() async {
      final badge = find.descendant(of: find.byType(BagButton), matching: find.byType(Badge));
      var moved = false;
      for (var i = 0; i < 9; i++) {
        await tester.pump(const Duration(milliseconds: 60));
        if (badge.evaluate().isEmpty) continue;
        final size = find.ancestor(of: badge, matching: find.byType(Transform)).first;
        moved |= tester.widget<Transform>(size).transform.storage[0] != 1;
      }
      await tester.pumpAndSettle();
      return moved;
    }

    CartService.to.added.value++; // a while ago
    await tester.pumpAndSettle();
    AppRoutes.openProduct('diamond-silver-mist');
    expect(await pops(), isFalse);
    CartService.to.added.value++;
    expect(await pops(), isTrue);
  });

  testWidgets('less from the wallet than it could pay: only an amount that is there, and the order waits for it', (
    tester,
  ) async {
    FlutterSecureStorage.setMockInitialValues({'access': 'a', 'refresh': 'r'});
    final seen = <http.Request>[];
    Map<String, Object> quote(String balance) => {
      ...catalogue()['/api/v1/store/checkout/quote']! as Map<String, Object>,
      'wallet': {'balance': balance, 'min_use': '0.000', 'step_up_amount': '500.000'},
      'wallet_amount': '50.000',
    };
    final routes = {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/me': {'first_name': 'Sara'},
      '/api/v1/store/me/wallet/redeem': {'ok': true},
      '/api/v1/store/checkout/quote': quote('150.000'),
    };
    await boot(tester, routes, seen);
    Get.toNamed(AppRoutes.checkout);
    await tester.pumpAndSettle();
    final checkout = Get.find<CheckoutController>();
    num sent() => num.parse(
      '${(jsonDecode(seen.lastWhere((r) => r.url.path.endsWith('/checkout/quote')).body) as Map)['use_wallet']}',
    );
    expect(sent(), 150, reason: 'by itself, all it can');

    await tapAt(tester, find.text('Use a different amount', skipOffstage: false));
    await tester.pumpAndSettle();
    final amount = find.byWidgetPredicate((w) => w is TextField && w.controller == checkout.walletInput);
    expect(checkout.walletInput.text, '150');
    await tester.enterText(amount, '٥٠');
    await tester.pumpAndSettle(const Duration(seconds: 1));
    expect(sent(), 50);
    expect(find.text('Uses QAR\u00a050 of your QAR\u00a0150 on this order.', skipOffstage: false), findsOneWidget);

    await tester.enterText(amount, '900');
    await tester.pumpAndSettle(const Duration(seconds: 1));
    expect(find.text('Enter an amount from 0 to QAR\u00a0150.', skipOffstage: false), findsOneWidget);
    expect(num.parse(checkout.walletToUse), 50, reason: 'the last amount that was there');
    await tester.runAsync(checkout.place);
    expect(checkout.errors['use_wallet'], 'Enter an amount from 0 to QAR\u00a0150.');
    expect(seen.where((r) => r.method == 'POST' && r.url.path.endsWith('/orders')), isEmpty);

    // Put right, the red words go.
    await tester.enterText(amount, '50');
    await tester.pumpAndSettle(const Duration(seconds: 1));
    expect(find.textContaining('Enter an amount from 0', skipOffstage: false), findsNothing);

    checkout.switchWallet(true);
    await tester.pumpAndSettle();
    expect(num.parse(checkout.walletToUse), 150);

    // A gift card into the wallet: the field says the new amount too.
    routes['/api/v1/store/checkout/quote'] = quote('350.000');
    checkout.giftInput.text = 'GIFT';
    await tester.runAsync(checkout.applyGift);
    await tester.pumpAndSettle();
    expect((num.parse(checkout.walletToUse), checkout.walletInput.text), (350, '350'));
    Get.back();
    await tester.pumpAndSettle();
  });

  testWidgets('a small phone, larger text, the keyboard up: Place order and the field typed in are both in sight', (
    tester,
  ) async {
    tester.view
      ..physicalSize = const Size(375 * 2, 667 * 2)
      ..devicePixelRatio = 2;
    tester.platformDispatcher.textScaleFactorTestValue = 1.3;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await boot(tester, {...shop(), ...catalogue()});
    Get.toNamed(AppRoutes.checkout);
    await tester.pumpAndSettle();
    expect(find.byType(OrderPeek), findsOneWidget);
    final city = find.byWidgetPredicate(
      (w) => w is TextField && w.controller == Get.find<CheckoutController>().fields['city'],
      skipOffstage: false,
    );
    await tester.ensureVisible(city);
    await tester.pumpAndSettle();
    tester.view.viewInsets = const FakeViewPadding(bottom: 260 * 2);
    await tester.showKeyboard(city);
    await tester.pumpAndSettle();
    final bar = tester.getRect(find.byType(BottomBar));
    expect(bar.bottom, lessThanOrEqualTo(667 - 260));
    expect(tester.getRect(city).bottom, lessThanOrEqualTo(bar.top));
    expect(tester.getRect(city).top, greaterThan(0));
    Get.back();
    await tester.pumpAndSettle();
  });
}
