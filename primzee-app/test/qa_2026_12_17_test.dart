import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:http/http.dart' as http;

import 'package:primzee/widgets/form_sheet.dart';
import 'package:primzee/presentation/account/controller/prescriptions_controller.dart';
import 'package:primzee/presentation/checkout/controller/checkout_controller.dart';
import 'package:primzee/presentation/order/controller/order_controller.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/widgets/recently_viewed.dart';

import 'catalogue.dart';
import 'harness.dart';

/// Bugs found by the 2026-12-17 full test campaign (docs/qa/full-test-2026-12-17.md): the app side.
void main() {
  tearDown(Get.reset);

  testWidgets('BUG-APP-09: an expired prescription still gets a new date: the date picker opens', (tester) async {
    fakePlatform();
    FlutterSecureStorage.setMockInitialValues({'access': 'a', 'refresh': 'r'});
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/me': {'first_name': 'Sara'},
      '/api/v1/store/me/prescriptions': <Object>[],
    });
    await tester.runAsync(AuthService.to.loadMe);
    Get.put(PrescriptionsController()).edit({'id': 1, 'profile_name': 'Expired Rx', 'expires_on': '2020-06-30'});
    await tester.pumpAndSettle();
    // The form is long (SPH, CYL, AXIS, PD…): the date is further down the sheet.
    await tester.scrollUntilVisible(
      find.textContaining('2020'),
      200,
      scrollable: find.descendant(of: find.byType(FormSheet), matching: find.byType(Scrollable)).first,
    );
    await tester.tap(find.textContaining('2020'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.byType(DatePickerDialog), findsOneWidget);
  });

  testWidgets('BUG-APP-10: opening a product while the home shows Recently viewed builds the page, not an error', (
    tester,
  ) async {
    fakePlatform();
    await boot(tester, {...shop(), ...catalogue()});
    ShopService.to.recent.value = ['seen-before'];
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -5000));
    await tester.pumpAndSettle();
    expect(find.byType(RecentlyViewed, skipOffstage: false), findsOneWidget);
    AppRoutes.openProduct('diamond-silver-mist');
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(ShopService.to.recent.first, 'diamond-silver-mist');
  });

  testWidgets('BUG-APP-12: a product no longer sold says so and leads to the shop, not Try again', (tester) async {
    fakePlatform();
    await boot(tester, {...shop(), ...catalogue()}); // the fake API answers 404 for any other product
    AppRoutes.openProduct('doha-round');
    await tester.pumpAndSettle();
    expect(find.text("We couldn't find that product. It may no longer be available."), findsOneWidget);
    expect(find.text('TRY AGAIN'), findsNothing);
    await tester.tap(find.text('EXPLORE THE COLLECTION'));
    await tester.pumpAndSettle();
    expect(Get.currentRoute, AppRoutes.shop);
  });

  testWidgets('BUG-APP-02: Buy again puts glasses back with their lenses; cash instead is not offered for them', (
    tester,
  ) async {
    fakePlatform();
    final seen = <http.Request>[];
    const lenses = {
      'use': 'distance',
      'package_id': 3,
      'extra_ids': [7, 9],
      'prescription_id': 5,
      'job_id': 1,
    };
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/app-config': {
        'min_app_versions': {'ios': '1.0.0', 'android': '1.0.0'},
        'payment_methods': ['card', 'cash_on_delivery'],
        'cod_max_order_amount': '5000.000',
      },
      '/api/v1/store/orders/PZ-9': {
        'order_status': 'payment_failed',
        'total': '850.000',
        'items': [
          {'sku_code': 'DOHA-GOLD', 'quantity': 1, 'lenses': lenses},
        ],
      },
      '/api/v1/store/cart/items': {'lines': <Object>[]},
    }, seen);
    final controller = Get.put(OrderController('PZ-9'));
    await tester.runAsync(controller.load);
    expect(controller.canPayCash, isFalse);
    await tester.runAsync(controller.buyAgain);
    final sent = jsonDecode(seen.lastWhere((r) => r.url.path == '/api/v1/store/cart/items').body) as Map;
    expect(sent['items'], [
      {
        'sku_code': 'DOHA-GOLD',
        'quantity': 1,
        'lenses': {
          'use': 'distance',
          'package_id': 3,
          'extra_ids': [7, 9],
          'prescription_id': 5,
        },
      },
    ]);
  });

  testWidgets(
    'a refused card tried again: the order\'s own address, its boxes only once, never a pickup point\'s address',
    (tester) async {
      fakePlatform();
      FlutterSecureStorage.setMockInitialValues({'access': 'a', 'refresh': 'r'});
      final seen = <http.Request>[];
      Map<String, Object> refused([Map<String, Object> extra = const {}]) => {
        'order_status': 'payment_failed',
        'customer_phone': '+97455551234',
        'shipping_address': {
          'recipient_name': 'Noor',
          'phone_number': '+97455577002',
          'city': 'Doha',
          'zone_number': '66',
        },
        'items': [
          {'sku_code': 'PRZ-DSM-0', 'quantity': 1}, // in the bag after the first try
        ],
        ...extra,
      };
      await boot(tester, {
        ...shop(),
        ...catalogue(),
        '/api/v1/store/me': {'phone_number': '+97455551234', 'phone_verified': true, 'first_name': 'Sara'},
        '/api/v1/store/me/addresses': [
          {'recipient_name': 'Sara', 'city': 'Doha', 'zone_number': '1', 'is_default_shipping': true},
        ],
        '/api/v1/store/orders/PZ-1': refused(),
        '/api/v1/store/orders/PZ-2': refused({
          'pickup_point': {'point_name': 'Villaggio'},
        }),
      }, seen);
      for (final (number, recipient, zone) in [('PZ-1', 'Noor', '66'), ('PZ-2', 'Sara', '1')]) {
        final order = Get.put(OrderController(number), tag: number);
        await tester.runAsync(order.load);
        await tester.runAsync(order.payAgain);
        await tester.pumpAndSettle();
        final fields = Get.find<CheckoutController>().fields;
        expect(fields['zone_number']!.text, zone);
        expect(fields['recipient_name']!.text, recipient);
        expect(fields['phone_number']!.text, '+97455551234');
        Get.back();
        await tester.pumpAndSettle();
      }
      expect(seen.where((r) => r.url.path == '/api/v1/store/cart/items'), hasLength(1));
    },
  );
}
