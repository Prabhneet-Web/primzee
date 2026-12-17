import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'package:primzee/presentation/checkout/controller/checkout_controller.dart';
import 'package:primzee/presentation/gift_cards/controller/gift_cards_controller.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/widgets/search_button.dart';
import 'package:primzee/widgets/wishlist_button.dart';

import 'catalogue.dart';
import 'harness.dart';

/// Round 3 findings (docs/qa/round3-app-admin.md): one check each.
void main() {
  tearDown(Get.reset);

  /// The fake API, with one path answered by hand (what the shopper's request carried, and a refusal).
  MockClient withRefusal(Map<String, Object> routes, String path, List<Map> sent, Map<String, Object?> error) =>
      MockClient((req) async {
        if (req.url.path != path) {
          // A fresh copy: a request that went through one client can't be sent through another.
          final copy = http.Request(req.method, req.url)
            ..headers.addAll(req.headers)
            ..bodyBytes = req.bodyBytes;
          return http.Response.fromStream(await fakeApi(routes).send(copy));
        }
        sent.add(jsonDecode(req.body) as Map);
        return http.Response.bytes(utf8.encode(jsonEncode({'error': error})), 400);
      });

  testWidgets('R3-A-05: staff putting Bestsellers above the hero keeps the Home top bar whole', (tester) async {
    fakePlatform();
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/app-config': {
        'home_sections': ['bestsellers', 'hero', 'families'],
        'min_app_versions': {'ios': '1.0.0', 'android': '1.0.0'},
      },
    });
    expect(tester.takeException(), isNull);
    expect(find.byType(SearchButton), findsOneWidget);
    expect(find.byType(WishlistButton), findsOneWidget);
  });

  testWidgets('R3-A-01/03: a sister\'s mobile confirmed for orders needs no code, and the order carries the total '
      'the shopper saw', (tester) async {
    fakePlatform();
    FlutterSecureStorage.setMockInitialValues({'access': 'a', 'refresh': 'r'});
    final routes = {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/app-config': {
        'verify_phone_for_orders': true,
        'min_app_versions': {'ios': '1.0.0', 'android': '1.0.0'},
      },
      '/api/v1/store/me': {
        'phone_number': '+97455551234',
        'phone_verified': true,
        'order_phones': ['+97455577002'],
      },
    };
    final sent = <Map>[];
    await boot(
      tester,
      routes,
      null,
      withRefusal(routes, '/api/v1/store/orders', sent, {'code': 'total_changed', 'message': 'Your bag changed.'}),
    );
    Get.toNamed(AppRoutes.checkout);
    await tester.pumpAndSettle();
    final checkout = Get.find<CheckoutController>();
    checkout.fields['phone_number']!.text = '5557 7002';
    checkout.fields['recipient_name']!.text = 'Sara';
    checkout.fields['city']!.text = 'Doha';
    checkout.terms.value = true;
    expect(checkout.needsCode, isFalse, reason: 'confirmed at checkout for orders, not the account\'s number');
    final shown = checkout.q?.amountDue;
    expect(shown, '129.000');
    await tester.runAsync(checkout.place);
    expect(sent.single['phone_number'], '+97455577002');
    expect(sent.single['expected_amount_due'], shown);
    expect(checkout.summary.value, 'Your bag changed.');
    Get.back();
    await tester.pumpAndSettle();
  });

  testWidgets('R3-A-07: a refused gift card value is said under the form', (tester) async {
    fakePlatform();
    FlutterSecureStorage.setMockInitialValues({'access': 'a', 'refresh': 'r'}); // only a signed-in shopper buys one
    final routes = {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/me': {'first_name': 'Sara'},
    };
    final sent = <Map>[];
    const refused = 'Choose one of the gift card values: QAR 100, QAR 200.';
    await boot(
      tester,
      routes,
      null,
      withRefusal(routes, '/api/v1/store/gift-cards', sent, {
        'code': 'validation_failed',
        'message': refused,
        'field_messages': {'amount': refused},
      }),
    );
    Get.toNamed(AppRoutes.giftCards);
    await tester.pumpAndSettle();
    final gift = Get.find<GiftCardsController>()
      ..amount.value = 150
      ..recipientName.text = 'Huda'
      ..recipientEmail.text = 'huda@example.com'
      ..fromName.text = 'Sara'
      ..fromEmail.text = 'sara@example.com';
    await tester.runAsync(gift.buy);
    await tester.pumpAndSettle();
    expect(sent, hasLength(1));
    expect(gift.errors['form'], refused);
    expect(find.text(refused), findsOneWidget);
    Get.back();
    await tester.pumpAndSettle();
  });

  testWidgets('R3-A-16: the Update screen lets the shopper in once staff lower the minimum version', (tester) async {
    fakePlatform();
    final routes = {...shop(minimum: '9.0.0'), ...catalogue()};
    await boot(tester, routes);
    expect(Get.currentRoute, AppRoutes.update);
    routes.addAll(shop()); // staff set it back to 1.0.0
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();
    expect(Get.currentRoute, AppRoutes.home);
  });
}
