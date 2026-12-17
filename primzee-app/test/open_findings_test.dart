import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/success/screen/success_screen.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/delivery.dart';

import 'catalogue.dart';
import 'harness.dart';

/// Open findings fixed on 6 December 2026 (round 3 leftovers and the product review, R3-PM-*): the app side.
void main() {
  tearDown(Get.reset);

  Map<String, Object> order(Map<String, Object?> changes) => {
    'order_number': 'PZ-9',
    'order_status': 'processing',
    'payment_status': 'unpaid',
    'payment_method': 'cash_on_delivery',
    'placed_at': '2026-12-06T08:00:00Z',
    'subtotal': '135.000',
    'discount': '0.000',
    'points_redeemed': 0,
    'points_discount': '0.000',
    'shipping': '25.000',
    'cod_fee': '10.000',
    'total': '160.000',
    'gift_card_amount': '0.000',
    'wallet_amount': '0.000',
    'refunds': <Object>[],
    'shipping_method_name': 'Standard',
    'shipping_address': {'recipient_name': 'Sara', 'city': 'Doha'},
    'items': <Object>[],
    'history': [
      {'status': 'processing', 'at': '2026-12-06T08:00:00Z'},
    ],
    'shipments': <Object>[],
    'can_cancel': false,
    'can_return': false,
    'promised_by': '2026-12-09',
    for (final e in changes.entries) e.key: ?e.value,
  };

  testWidgets('R3-W-10 and R3-PM-18: the cash fee has its own line, and the order says when it should arrive', (
    tester,
  ) async {
    fakePlatform();
    await boot(tester, {...shop(), ...catalogue(), '/api/v1/store/orders/PZ-9': order({})});
    Get.toNamed(AppRoutes.order, arguments: (number: 'PZ-9', fresh: false, unpaid: false));
    await tester.pumpAndSettle();
    expect(find.text('QAR 15'), findsOneWidget, reason: 'delivery without the fee');
    expect(find.text('Cash on delivery fee'), findsOneWidget);
    expect(find.text('QAR 10'), findsOneWidget);
    expect(find.text('Arrives by 9 Dec 2026'), findsOneWidget);
  });

  testWidgets('R3-PM-11: an approved return shows the day its boxes are collected', (tester) async {
    fakePlatform();
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/orders/PZ-9': order({'order_status': 'delivered', 'collect_on': '2026-12-10'}),
    });
    Get.toNamed(AppRoutes.order, arguments: (number: 'PZ-9', fresh: false, unpaid: false));
    await tester.pumpAndSettle();
    expect(find.text("We'll collect your return on 10 Dec 2026."), findsOneWidget);
    expect(find.textContaining('Arrives by'), findsNothing, reason: 'delivered: no promise left to keep');
  });

  testWidgets('R3-PM-17: a refused card offers to pay on delivery when cash is allowed for that total', (tester) async {
    fakePlatform();
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/app-config': {
        'min_app_versions': {'ios': '1.0.0', 'android': '1.0.0'},
        'payment_methods': ['card', 'cash_on_delivery'],
        'cod_max_order_amount': '1000.000',
      },
      '/api/v1/store/orders/PZ-9': order({'order_status': 'payment_failed', 'payment_method': 'card'}),
    });
    Get.toNamed(AppRoutes.order, arguments: (number: 'PZ-9', fresh: false, unpaid: false));
    await tester.pumpAndSettle();
    expect(find.text('PAY ON DELIVERY INSTEAD'), findsOneWidget);
  });

  testWidgets('R3-PM-19: a banner can link to any page the app has, as the website reads it', (tester) async {
    fakePlatform();
    await boot(tester, {...shop(), ...catalogue()});
    AppRoutes.openLink('/en/gift-cards');
    await tester.pumpAndSettle();
    expect(Get.currentRoute, AppRoutes.giftCards);
    AppRoutes.openLink('/returns'); // a help page staff wrote
    await tester.pumpAndSettle();
    expect(Get.currentRoute, AppRoutes.page);
    expect(Get.arguments, 'returns');
  });

  test('R3-PM-08: only the wallets this phone can use are offered', () {
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    expect([onThisDevice('card'), onThisDevice('apple_pay'), onThisDevice('google_pay')], [true, false, true]);
    debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
    expect(
      [onThisDevice('apple_pay'), onThisDevice('google_pay'), onThisDevice('cash_on_delivery')],
      [true, false, true],
    );
    debugDefaultTargetPlatformOverride = null;
  });

  testWidgets('wallet top-ups: Add money shows only while staff have top-ups on, with their amounts', (tester) async {
    fakePlatform();
    FlutterSecureStorage.setMockInitialValues({'access': 'a', 'refresh': 'r'});
    Map<String, Object> wallet(bool on) => {
      'balance': '50.000',
      'by_source': {'refund': '50.000'},
      'expiring_amount': '0.000',
      'expiring_on': null,
      'enabled': true,
      'top_ups_enabled': on,
      'top_up_amounts': [100, 200, 500],
      'top_up_min': '50.000',
      'top_up_max': '1000.000',
    }.map((k, v) => MapEntry(k, v ?? ''));
    final routes = <String, Object>{
      ...shop(),
      ...catalogue(),
      '/api/v1/store/me': {'first_name': 'Sara'},
      '/api/v1/store/me/wallet': wallet(true),
      '/api/v1/store/me/wallet/transactions': {'results': <Object>[]},
    };
    await boot(tester, routes);
    Get.toNamed(AppRoutes.wallet);
    await tester.pumpAndSettle();
    expect(find.text('Add money'), findsOneWidget);
    expect(find.text('QAR\u00a0200'), findsOneWidget);
    expect(find.text('ADD QAR\u00a0100 BY CARD'), findsOneWidget, reason: 'the first amount is chosen');
    // Mid-screen, clear of the top bar that floats over the page.
    scrollToMiddle(tester.element(find.text('QAR\u00a0500')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('QAR\u00a0500'));
    await tester.pump();
    expect(find.text('ADD QAR\u00a0500 BY CARD'), findsOneWidget);

    Get.back();
    await tester.pumpAndSettle();
    routes['/api/v1/store/me/wallet'] = wallet(false);
    Get.toNamed(AppRoutes.wallet);
    await tester.pumpAndSettle();
    expect(find.text('Add money'), findsNothing);
  });

  testWidgets('a payment that lands gets its success screen: the news, what changed, one way on', (tester) async {
    fakePlatform();
    await boot(tester, {...shop(), ...catalogue()});
    var backed = false;
    final SuccessArgs done = (
      eyebrow: 'Wallet',
      title: 'Added to your <em>wallet</em>',
      text: 'QAR 200 is ready to spend at checkout.',
      rows: [('Added', 'QAR 200'), ('New balance', 'QAR 250')],
      primary: 'Back to wallet',
      onPrimary: () => backed = true,
      secondary: null,
      onSecondary: null,
    );
    Get.toNamed(AppRoutes.success, arguments: done);
    await tester.pumpAndSettle(); // the mark settles, then stays
    expect(find.bySemanticsLabel('Payment successful'), findsOneWidget);
    expect(find.text('QAR 200 is ready to spend at checkout.'), findsOneWidget);
    expect(find.text('New balance'), findsOneWidget);
    await tester.tap(find.text('BACK TO WALLET'));
    expect(backed, isTrue);
  });

  // R4-A-12: iOS keeps the Keychain after the app is deleted; reinstalled, it must not open signed in.
  testWidgets('a fresh install starts signed out, whatever the Keychain kept', (tester) async {
    fakePlatform();
    FlutterSecureStorage.setMockInitialValues({'access': 'a', 'refresh': 'r'});
    await boot(
      tester,
      {
        ...shop(),
        ...catalogue(),
        '/api/v1/store/me': {'first_name': 'Sara'},
      },
      null,
      null,
      true,
    );
    expect(AuthService.to.signedIn, isFalse);
    expect(await const FlutterSecureStorage().readAll(), isEmpty);
  });
}

void scrollToMiddle(BuildContext context) => Scrollable.ensureVisible(context, alignment: .5);
