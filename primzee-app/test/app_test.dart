import 'dart:async';
import 'dart:convert';

import 'package:add_2_calendar/add_2_calendar.dart';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'package:primzee/presentation/account/controller/reminders_controller.dart';
import 'package:primzee/presentation/account/controller/reorders_controller.dart';
import 'package:primzee/presentation/account/screen/account_screen.dart';
import 'package:primzee/widgets/app_tab_bar.dart';
import 'package:primzee/widgets/feedback.dart';
import 'package:primzee/widgets/glass.dart';
import 'package:primzee/presentation/checkout/controller/checkout_controller.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/presentation/gift_cards/controller/gift_cards_controller.dart';
import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/sheet.dart';
import 'package:primzee/presentation/shop/screen/shop_screen.dart';
import 'package:primzee/widgets/product_card.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/widgets/qty_stepper.dart';

import 'catalogue.dart';
import 'harness.dart';

void main() {
  tearDown(Get.reset);

  testWidgets('the app opens on its five tabs, in English, then in Arabic from right to left', (tester) async {
    fakePlatform();
    await boot(tester, shop());
    for (final label in ['Home', 'Shop', 'Try on', 'Bag', 'Account']) {
      expect(find.text(label), findsWidgets);
    }
    expect([1, 2, 45].map((n) => plural('common.styles', n)), ['1 style', '2 styles', '45 styles']);

    await tester.runAsync(() => WordsService.to.use('ar'));
    expect([1, 2, 3, 12, 100].map((n) => plural('common.styles', n)), [
      'تصميم واحد',
      'تصميمان',
      '3 تصاميم',
      '12 تصميماً',
      '100 تصميم',
    ]);
    // The catalogue reloads in Arabic in the background, so its spinner keeps turning: a few frames, not settle.
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('الرئيسية'), findsWidgets);
    expect(Directionality.of(tester.element(find.byType(AppTabBar))), TextDirection.rtl);
  });

  testWidgets('a build older than Admin allows opens on the Update screen', (tester) async {
    fakePlatform(version: '1.0.0');
    await boot(tester, shop(minimum: '1.1.0'));
    expect(find.text('A new version of PRIMZEE is ready'), findsOneWidget);
    expect(find.byType(AppTabBar), findsNothing);
  });

  testWidgets('the shop lists the catalogue; a product asks for a power, then offers Add to bag', (tester) async {
    fakePlatform();
    final seen = <http.Request>[];
    final api = fakeApi({...shop(), ...catalogue()}, seen, const Duration(milliseconds: 300));
    await boot(tester, const {}, null, api);
    expect(find.text('Diamond Silver Mist'), findsWidgets);

    await tester.tap(find.text('Shop'));
    await tester.pumpAndSettle();
    // The card's photo opens the product (its name sits below this small test screen's fold).
    final card = find.descendant(of: find.byType(ShopScreen), matching: find.byType(ProductCard)).first;
    await tester.ensureVisible(card);
    await tester.pumpAndSettle();
    await tester.tapAt(tester.getTopLeft(card) + const Offset(40, 120));
    await tester.pumpAndSettle();
    expect(find.text('Choose your power'), findsWidgets);
    expect(find.text('ADD TO BAG'), findsNothing);

    await tester.tap(find.widgetWithText(FilledButton, 'CHOOSE YOUR POWER')); // scrolls to the picker
    await tester.pumpAndSettle();
    await tester.tap(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    expect(
      find.text('\u2066−2.00\u2069 · Out of stock'),
      findsOneWidget,
      reason: 'a sold-out power is listed, not choosable',
    );
    await tester.tap(find.text('0.00 (no power)').last);
    await tester.pumpAndSettle();
    expect(find.text('In stock'), findsOneWidget);
    expect(find.text('ADD TO BAG'), findsOneWidget);

    // An impatient double tap: the second lands before the first answers, and must not add the boxes again.
    await tester.tap(find.text('ADD TO BAG'));
    await tester.tap(find.text('ADD TO BAG'), warnIfMissed: false);
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pumpAndSettle();
    expect(find.text('Diamond Silver Mist in Silver Gray added to your bag'), findsOneWidget);
    expect(CartService.to.count, 1);
    expect(seen.where((r) => r.url.path == '/api/v1/store/cart/items' && r.method == 'POST'), hasLength(1));
  });

  testWidgets('the heart saves a shade to the wishlist and says so', (tester) async {
    fakePlatform();
    await boot(tester, {...shop(), ...catalogue()});
    await tester.tap(find.text('Shop'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Save Diamond Silver Mist to wishlist').hitTestable().first);
    await tester.pump();
    expect(find.text('Saved to your wishlist'), findsOneWidget);
    expect(find.byTooltip('Wishlist, 1 saved'), findsOneWidget);
  });

  testWidgets('checkout names each missing field and never sends an incomplete order', (tester) async {
    fakePlatform();
    final seen = <http.Request>[];
    await boot(tester, {...shop(), ...catalogue()}, seen);
    Get.toNamed(AppRoutes.checkout);
    await tester.pumpAndSettle();
    await tester.tap(find.textContaining('PLACE ORDER'));
    await tester.pumpAndSettle();
    expect(find.text('Please fill in mobile number.'), findsOneWidget);
    // Further down the form: the terms must be accepted too.
    expect(Get.find<CheckoutController>().errors['terms'], 'Accept the terms to place your order.');
    expect(seen.where((r) => r.url.path == '/api/v1/store/orders'), isEmpty);
  });

  // QA 2026-11-30: GetX draws bottom sheets see-through unless told otherwise; the filters sat on top of the shop.
  // Night glass (2026-11-30): sheets are frosted, so what's behind is blurred and tinted all but solid.
  testWidgets('a bottom sheet is frosted near solid, never bare see-through', (tester) async {
    fakePlatform();
    await boot(tester, {...shop(), ...catalogue()});
    openSheet(const Text('sheet'));
    await tester.pumpAndSettle();
    final sheet = find.byType(BottomSheet);
    expect(find.descendant(of: sheet, matching: find.byType(BackdropFilter)), findsOneWidget);
    final pane = tester.widget<DecoratedBox>(
      find
          .descendant(
            of: find.descendant(of: sheet, matching: find.byType(Glass)),
            matching: find.byType(DecoratedBox),
          )
          .first,
    );
    expect((pane.decoration as ShapeDecoration).color!.a, greaterThanOrEqualTo(.9));
    expect(find.text('sheet'), findsOneWidget);
  });

  // QA 2026-11-30: in Arabic a typed "+974…" read "…974+"; phone fields stay left to right.
  testWidgets('in Arabic, the checkout mobile number is typed left to right', (tester) async {
    fakePlatform();
    await boot(tester, {...shop(), ...catalogue()});
    await tester.runAsync(() => WordsService.to.use('ar'));
    // The catalogue reloads in Arabic in the background (its spinner keeps turning): frames, not settle.
    await tester.pump();
    Get.toNamed(AppRoutes.checkout);
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }
    final phone = tester.widgetList<TextField>(find.byType(TextField)).first;
    expect(phone.keyboardType, TextInputType.phone);
    expect(phone.textDirection, TextDirection.ltr);
  });

  testWidgets('signed out, Account offers sign-in and tracking an order without an account', (tester) async {
    fakePlatform();
    await boot(tester, {...shop(), ...catalogue()});
    await tester.tap(find.text('Account'));
    await tester.pumpAndSettle();
    expect(find.text('SIGN IN'), findsOneWidget);
    // Under "Why sign in": the row that tracks an order without an account.
    await tester.scrollUntilVisible(
      find.text('No account?'),
      200,
      scrollable: find.descendant(of: find.byType(AccountScreen), matching: find.byType(Scrollable)).first,
    );
    expect(find.text('No account?'), findsOneWidget);
  });

  // Data check 2026-11-30: the app showed other figures than the website for the same order.
  testWidgets('an order page adds up as the website: points counted once, a refund done, the cash still to pay', (
    tester,
  ) async {
    fakePlatform();
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/orders/PZ-1': {
        'order_number': 'PZ-1',
        'order_status': 'processing',
        'payment_status': 'unpaid',
        'payment_method': 'cash_on_delivery',
        'placed_at': '2026-11-29T22:30:00Z',
        'subtotal': '200.000',
        'discount': '15.000', // a 10 code and 5 of points
        'points_redeemed': 250,
        'points_discount': '5.000',
        'shipping': '0.000',
        'total': '185.000',
        'gift_card_amount': '20.000',
        'wallet_amount': '30.000',
        'refunds': [
          {'refund_amount': '12.000', 'refund_status': 'succeeded', 'refund_to': 'wallet'},
        ],
        'shipping_method_name': 'Standard',
        'shipping_address': {'recipient_name': 'Sara', 'city': 'Doha'},
        'items': <Object>[],
        'history': [
          {'status': 'processing', 'at': '2026-11-29T22:30:00Z'},
        ],
        'shipments': <Object>[],
        'can_cancel': false,
        'can_return': false,
      },
    });
    Get.toNamed(AppRoutes.order, arguments: (number: 'PZ-1', fresh: false, unpaid: false));
    await tester.pumpAndSettle();
    expect(find.text('−QAR 10'), findsOneWidget); // the code alone: the points have their own row
    expect(find.text('−QAR 5'), findsOneWidget);
    expect(find.text('QAR 12 refunded to your wallet.'), findsOneWidget); // "succeeded", not "being refunded"
    expect(find.text('Pay QAR 135 on delivery'), findsOneWidget); // 185 less the gift card and the wallet
  });

  testWidgets('a gift card shows its code only once it is paid; void or never paid says it did not go through', (
    tester,
  ) async {
    fakePlatform();
    await boot(tester, {
      ...shop(),
      '/api/v1/store/app-config': {
        'gift_card_amounts': [100],
        'payment_methods': ['card'],
      },
    });
    Get.toNamed(AppRoutes.giftCards);
    await tester.pumpAndSettle();
    final gift = Get.find<GiftCardsController>();
    final card = {
      'amount': '100.000',
      'recipient_name': 'Sara',
      'recipient_email': '',
      'sent': true,
      'send_on': '2026-12-01',
      'code': 'PRZG-AAAA-BBBB-CCCC',
    };
    for (final (status, watching, says) in [
      ('pending_payment', true, 'Confirming your payment…'),
      ('pending_payment', false, 'Nothing was charged. Try again with another card.'),
      ('void', false, 'Nothing was charged. Try again with another card.'),
      (
        'unknown',
        false,
        'If you completed the payment, your gift card and its code will be in Account › Gift cards in a few minutes.',
      ),
      (
        'active',
        false,
        'Your QAR\u00a0100 gift card for Sara is ready. Send them the code. The code is always in Account › Gift cards.',
      ),
    ]) {
      gift.watching.value = watching;
      gift.status.value = {...card, 'card_status': status};
      await tester.pump();
      expect(find.text(says), findsOneWidget, reason: '$status, watching: $watching');
      expect(find.text('PRZG-AAAA-BBBB-CCCC'), status == 'active' ? findsOneWidget : findsNothing, reason: status);
    }
    // Their email given: the code still shows, and the email is said too.
    gift.status.value = {...card, 'card_status': 'active', 'recipient_email': 'sara@example.com'};
    await tester.pump();
    expect(find.textContaining("We've also emailed it to sara@example.com."), findsOneWidget);
    expect(find.text('PRZG-AAAA-BBBB-CCCC'), findsOneWidget);
  });

  testWidgets('a dropped connection while placing an order keeps its key, so trying again can never order twice', (
    tester,
  ) async {
    fakePlatform();
    final routes = {...shop(), ...catalogue()}, keys = <String?>[];
    final client = MockClient((req) async {
      if (req.url.path != '/api/v1/store/orders') return http.Response.fromStream(await fakeApi(routes).send(req));
      keys.add(req.headers['Idempotency-Key']);
      if (keys.length <= 2) throw http.ClientException('Connection reset'); // it may have gone through
      return http.Response(
        jsonEncode({
          'error': {'code': 'x', 'message': 'Refused.'},
        }),
        400,
      );
    });
    await boot(tester, routes, null, client);
    Get.toNamed(AppRoutes.checkout);
    await tester.pumpAndSettle();
    final checkout = Get.find<CheckoutController>();
    checkout.fields['phone_number']!.text = '5555 1234';
    checkout.fields['recipient_name']!.text = 'Sara';
    checkout.fields['city']!.text = 'Doha';
    checkout.terms.value = true;
    // R3-A-04: no answer is asked again at once with the same key; still none says so and keeps the key.
    await tester.runAsync(checkout.place);
    expect(keys, hasLength(2));
    expect(checkout.summary.value, t('app.orderUnsure'));
    await tester.runAsync(checkout.place); // the next tap: the same key again, so it can't order twice
    expect(keys, hasLength(3));
    expect(keys.toSet(), hasLength(1));
    await tester.runAsync(checkout.place); // a refusal is final: the next try is a new order
    expect(keys.last, isNot(keys.first));
  });

  // Data check 2026-11-30: the website lets a signed-in shopper ask about a product; the app had no way to.
  testWidgets('a signed-in shopper asks about a product: too short is refused, then it is sent and thanked', (
    tester,
  ) async {
    fakePlatform();
    FlutterSecureStorage.setMockInitialValues({'access': 'a', 'refresh': 'r'});
    final seen = <http.Request>[];
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/me': {'first_name': 'Sara'},
      '/api/v1/store/me/prescriptions': <Object>[],
      '/api/v1/store/questions': {'ok': true},
    }, seen);
    await tester.runAsync(AuthService.to.loadMe);
    AppRoutes.openProduct('diamond-silver-mist');
    await tester.pumpAndSettle();
    final tag = (Get.arguments as ({String slug, String? shade, String tag, bool pickPower})).tag;
    final product = Get.find<ProductController>(tag: tag);
    product.question.text = 'Dark?';
    await tester.runAsync(product.ask);
    expect(product.askError.value, 'Write at least 10 characters so we can help.');
    product.question.text = 'Does it show on very dark brown eyes?';
    await tester.runAsync(product.ask);
    expect(product.asking.value, 'sent');
    final sent = seen.lastWhere((r) => r.url.path == '/api/v1/store/questions');
    expect(jsonDecode(sent.body), {
      'product_slug': 'diamond-silver-mist',
      'question_text': 'Does it show on very dark brown eyes?',
    });
  });

  // 2026-11-30: with Admin's switch on, every order's mobile is confirmed by a WhatsApp code first (as the website).
  testWidgets('with the WhatsApp check on, a guest card order opens the code screen and sends no order', (
    tester,
  ) async {
    fakePlatform();
    final seen = <http.Request>[];
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/app-config': {'verify_phone_for_orders': true},
    }, seen);
    Get.toNamed(AppRoutes.checkout);
    await tester.pumpAndSettle();
    final checkout = Get.find<CheckoutController>();
    checkout.fields['phone_number']!.text = '5555 1234';
    checkout.fields['recipient_name']!.text = 'Sara';
    checkout.fields['city']!.text = 'Doha';
    checkout.terms.value = true;
    expect(checkout.needsCode, isTrue);
    unawaited(checkout.place());
    await tester.pumpAndSettle();
    expect(Get.currentRoute, startsWith(AppRoutes.signIn));
    expect(seen.where((r) => r.url.path == '/api/v1/store/orders'), isEmpty);
  });

  // 2026-11-30 (owner's phone): the Try on tab's "Open the camera" sat behind the frosted tab bar, white on white.
  testWidgets('the Try on tab shows Open the camera above the tab bar, dark words on its white button', (tester) async {
    fakePlatform();
    await boot(tester, {...shop(), ...catalogue()});
    MainNavigationController.to.tab.value = MainNavigationController.tryOn;
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    final button = find.widgetWithText(FilledButton, 'OPEN THE CAMERA');
    expect(button, findsOneWidget);
    final bar = tester.getRect(find.byType(AppTabBar));
    // The bar's glass starts 20 below its top (the raised Try on disc is above it).
    expect(tester.getRect(button).bottom, lessThanOrEqualTo(bar.top + 20));
    final style = tester.widget<FilledButton>(button).style!;
    expect(style.foregroundColor!.resolve({}), isNot(style.backgroundColor!.resolve({})));
  });

  // 2026-11-30 (owner's phone): Sort stopped short of the right edge (a flexible share left a gap after it).
  testWidgets('the shop toolbar: Sort sits at the right edge, in line with the content', (tester) async {
    fakePlatform();
    // Wide, so Sort's natural width is less than a share of the row would be (the test font's letters are wide).
    tester.view.physicalSize = const Size(600 * 3, 900 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await boot(tester, {...shop(), ...catalogue()});
    MainNavigationController.to.tab.value = MainNavigationController.shop;
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    final sort = find.ancestor(of: find.text('Featured'), matching: find.byType(TextButton)).first;
    expect(tester.getRect(sort).right, closeTo(600 - 20, 1)); // the page's 20 side margin
  });

  // 2026-11-30: removing a bag line by mistake can be undone, the same boxes put back (app and website alike).
  testWidgets('removing a bag line offers Undo, which puts the same boxes back', (tester) async {
    fakePlatform();
    final seen = <http.Request>[];
    final line = {
      'sku_code': 'PRZ-1',
      'quantity': 2,
      'unit_price': '129.000',
      'line_total': '258.000',
      'quantity_available': 9,
      'product_slug': 'diamond-silver-mist',
      'product_name': 'Diamond Silver Mist',
      'brand_name': 'PuraLenses',
      'variant_code': 'SILVER',
      'variant_name': 'Silver Gray',
      'color_hex': '#839298',
      'attributes': {'lens_power': '-2'},
    };
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/cart': {
        'lines': [line],
        'item_count': 2,
        'subtotal': '258.000',
        'discount': '0',
        'total': '258.000',
      },
      '/api/v1/store/cart/items/PRZ-1': {'lines': <Object>[], 'item_count': 0, 'subtotal': '0', 'total': '0'},
    }, seen);
    MainNavigationController.to.tab.value = MainNavigationController.bag;
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Remove'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('Diamond Silver Mist removed from your bag.'), findsOneWidget);
    await tester.tap(find.text('Undo'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    final again = seen.lastWhere((r) => r.url.path == '/api/v1/store/cart/items' && r.method == 'POST');
    expect((jsonDecode(again.body) as Map)['items'], [
      {'sku_code': 'PRZ-1', 'quantity': 2},
    ]);
  });

  testWidgets('a double tap on Reorder now fills the bag once (every account change ignores a second tap)', (
    tester,
  ) async {
    fakePlatform();
    final seen = <http.Request>[];
    final routes = {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/me/reorders': <Object>[],
      '/api/v1/store/me/reorders/7/refill': {'ok': true},
    };
    await boot(tester, const {}, null, fakeApi(routes, seen, const Duration(milliseconds: 300)));
    final plans = Get.put(ReordersController());
    await tester.pumpAndSettle();
    unawaited(plans.refill({'id': 7}));
    unawaited(plans.refill({'id': 7}));
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pumpAndSettle();
    expect(seen.where((r) => r.url.path.endsWith('/refill')), hasLength(1));
  });

  testWidgets(
    'a failed card payment: Try paying again puts the same boxes back in the bag (the order itself is over)',
    (tester) async {
      fakePlatform();
      final seen = <http.Request>[];
      await boot(tester, {
        ...shop(),
        ...catalogue(),
        '/api/v1/store/orders/PZ-2': {
          'order_number': 'PZ-2',
          'order_status': 'payment_failed',
          'payment_status': 'failed',
          'payment_method': 'card',
          'placed_at': '2026-11-29T22:30:00Z',
          'subtotal': '129.000',
          'discount': '0',
          'shipping': '0.000',
          'total': '129.000',
          'shipping_method_name': 'Standard',
          'shipping_address': {'recipient_name': 'Sara', 'city': 'Doha'},
          'items': [
            {'sku_code': 'PRZ-1', 'quantity': 2, 'product_name': 'Diamond Silver Mist', 'line_total': '258.000'},
          ],
          'history': <Object>[],
          'shipments': <Object>[],
          'can_cancel': false,
          'can_return': false,
        },
      }, seen);
      Get.toNamed(AppRoutes.order, arguments: (number: 'PZ-2', fresh: false, unpaid: false));
      await tester.pumpAndSettle();
      expect(find.text("The payment didn't go through. Your order wasn't charged."), findsOneWidget);
      await tester.tap(find.text('TRY PAYING AGAIN'));
      await tester.pumpAndSettle();
      expect(
        seen.where((r) => r.url.path.endsWith('/payments')),
        isEmpty,
        reason: 'the API refuses to take payment twice',
      );
      final added = seen.lastWhere((r) => r.url.path == '/api/v1/store/cart/items' && r.method == 'POST');
      expect((jsonDecode(added.body) as Map)['items'], [
        {'sku_code': 'PRZ-1', 'quantity': 2},
      ]);
      expect(MainNavigationController.to.tab.value, MainNavigationController.bag);
    },
  );

  testWidgets('a message over a form sheet shows above it, and closing the sheet still closes the sheet', (
    tester,
  ) async {
    fakePlatform();
    await boot(tester, {...shop(), ...catalogue()});
    openSheet(const Text('A form'));
    await tester.pumpAndSettle();
    showToast('Name the lenses this reminder is for.');
    await tester.pump(); // it starts sliding in on the next frame
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.byType(SnackBar), findsNothing, reason: "the page's toast sits under the sheet");
    expect(find.text('Name the lenses this reminder is for.').hitTestable(), findsOneWidget);
    // Saving the form closes it while the message still shows (GetX's own snackbar swallowed this back).
    Get.back();
    await tester.pumpAndSettle();
    expect(find.text('A form'), findsNothing);
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(find.text('Name the lenses this reminder is for.'), findsNothing, reason: 'gone after four seconds');
  });

  testWidgets('a card order still unpaid after the wait offers Pay now, which asks for a new payment page', (
    tester,
  ) async {
    fakePlatform();
    final seen = <http.Request>[];
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/orders/PZ-3': {
        'order_number': 'PZ-3',
        'order_status': 'pending_payment',
        'payment_status': 'unpaid',
        'payment_method': 'card',
        'placed_at': '2026-11-29T22:30:00Z',
        'subtotal': '129.000',
        'discount': '0',
        'shipping': '0.000',
        'total': '129.000',
        'shipping_method_name': 'Standard',
        'shipping_address': {'recipient_name': 'Sara', 'city': 'Doha'},
        'items': <Object>[],
        'history': <Object>[],
        'shipments': <Object>[],
        'can_cancel': true,
        'can_return': false,
      },
    }, seen);
    // Opened from her orders: she can pay at once.
    Get.toNamed(AppRoutes.order, arguments: (number: 'PZ-3', fresh: false, unpaid: false));
    for (var i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }
    expect(find.text('PAY NOW'), findsOneWidget);
    Get.back();
    for (var i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 200)); // the page slides away, its order let go
    }
    // Back from the payment page: its answer may still be on the way.
    Get.toNamed(AppRoutes.order, arguments: (number: 'PZ-3', fresh: true, unpaid: false));
    for (var i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 200)); // the page slides in (its spinner never settles)
    }
    expect(find.text('Waiting for payment confirmation…'), findsOneWidget);
    expect(find.text('PAY NOW'), findsNothing, reason: 'not while the payment may still be landing');
    for (var i = 0; i < 21; i++) {
      await tester.pump(const Duration(seconds: 3)); // the page looks again every 3 seconds, for about a minute
    }
    expect(find.text('PAY NOW'), findsOneWidget);
    expect(find.textContaining("We haven't received your payment yet"), findsOneWidget);
    await tester.ensureVisible(find.text('PAY NOW'));
    await tester.tap(find.text('PAY NOW'));
    await tester.pump(const Duration(milliseconds: 300));
    final asked = seen.lastWhere((r) => r.url.path == '/api/v1/store/orders/PZ-3/payments');
    expect(jsonDecode(asked.body), {'payment_method': 'card', 'return_url': 'http://localhost:3000/en/order/PZ-3'});
    Get.back(); // leaving stops the page looking again
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('quick taps on + add up: the number shows at once and the bag gets the newest, one request at a time', (
    tester,
  ) async {
    fakePlatform();
    final seen = <http.Request>[];
    final line = {
      'sku_code': 'PRZ-1',
      'quantity': 1,
      'unit_price': '129.000',
      'line_total': '129.000',
      'quantity_available': 9,
      'product_slug': 'diamond-silver-mist',
      'product_name': 'Diamond Silver Mist',
      'brand_name': 'PuraLenses',
      'variant_code': 'SILVER',
      'variant_name': 'Silver Gray',
      'color_hex': '#839298',
      'attributes': {'lens_power': '0'},
    };
    final bag = {
      'lines': [line],
      'item_count': 1,
      'subtotal': '129.000',
      'discount': '0',
      'total': '129.000',
    };
    final routes = {...shop(), ...catalogue(), '/api/v1/store/cart': bag, '/api/v1/store/cart/items/PRZ-1': bag};
    await boot(tester, const {}, null, fakeApi(routes, seen, const Duration(milliseconds: 300)));
    MainNavigationController.to.tab.value = MainNavigationController.bag;
    await tester.pumpAndSettle();
    final plus = find.descendant(of: find.byType(QtyStepper), matching: find.byIcon(AppIcons.plus));
    for (var i = 0; i < 3; i++) {
      await tester.tap(plus);
      await tester.pump(const Duration(milliseconds: 50));
    }
    expect(find.descendant(of: find.byType(QtyStepper), matching: find.text('4')), findsOneWidget);
    await tester.pump(const Duration(seconds: 1));
    await tester.pumpAndSettle();
    final sent = [
      for (final r in seen)
        if (r.method == 'PATCH') (jsonDecode(r.body) as Map)['quantity'],
    ];
    expect(sent, [2, 4], reason: 'the first tap at once, then the newest; never "2" twice');
  });

  testWidgets('a guest who steps back from checkout finds what they typed still there', (tester) async {
    fakePlatform();
    await boot(tester, {...shop(), ...catalogue()});
    Get.toNamed(AppRoutes.checkout);
    await tester.pumpAndSettle();
    var checkout = Get.find<CheckoutController>();
    checkout.fields['phone_number']!.text = '5555 1234';
    checkout.fields['recipient_name']!.text = 'Sara';
    Get.back(); // to the bag, to change a box
    await tester.pumpAndSettle();
    Get.toNamed(AppRoutes.checkout);
    await tester.pumpAndSettle();
    checkout = Get.find<CheckoutController>();
    expect(checkout.fields['phone_number']!.text, '5555 1234');
    expect(checkout.fields['recipient_name']!.text, 'Sara');
    for (final field in checkout.fields.values) {
      field.clear(); // leaves no draft for other tests
    }
    Get.back();
    await tester.pumpAndSettle();
  });

  testWidgets('Add to calendar fills the phone\'s event: 9:00 on the day due, then every N days, as the website', (
    tester,
  ) async {
    fakePlatform();
    await boot(tester, {...shop(), ...catalogue()});
    final event = RemindersController.calendarEvent({
      'reminder_label': 'Olive Story',
      'interval_days': 30,
      'next_due_on': '2026-12-30',
    });
    expect(event.title, 'Time for fresh lenses: Olive Story');
    expect(event.startDate, DateTime(2026, 12, 30, 9));
    expect(event.recurrence?.frequency, Frequency.daily);
    expect(event.recurrence?.interval, 30);
    expect(event.iosParams.reminder, Duration.zero, reason: 'it rings at 9:00');
  });
}
