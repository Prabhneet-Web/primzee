import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/app_routes.dart';

import 'catalogue.dart';
import 'harness.dart';

/// Gift cards: only a signed-in shopper buys one, and its code is always theirs to pass on.
void main() {
  tearDown(Get.reset);

  testWidgets('signed out, the gift card page asks to sign in first and offers no Pay button', (tester) async {
    fakePlatform();
    await boot(tester, {...shop(), ...catalogue()});
    Get.toNamed(AppRoutes.giftCards);
    await tester.pumpAndSettle();
    expect(find.text('Sign in to buy a gift card'), findsOneWidget);
    expect(find.textContaining('PAY QAR'), findsNothing);
    expect(find.byType(TextField), findsNothing);
  });

  testWidgets('the gift cards you bought show the code while it can be spent, and why not once it cannot', (
    tester,
  ) async {
    fakePlatform();
    FlutterSecureStorage.setMockInitialValues({'access': 'a', 'refresh': 'r'});
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/me': {'first_name': 'Sara'},
      '/api/v1/store/me/gift-cards': [
        {
          'code': 'PRZG-AAAA-BBBB-CCCC',
          'initial_amount': '200.000',
          'balance_amount': '150.000',
          'state': 'active',
          'recipient_name': 'Huda',
          'recipient_email': '',
          'send_on': '2026-12-06',
          'sent': true,
          'expires_on': '2027-12-06',
          'created_at': '2026-12-06T08:00:00Z',
        },
        {
          'code': 'PRZG-DDDD-EEEE-FFFF',
          'initial_amount': '100.000',
          'balance_amount': '0.000',
          'state': 'used_up',
          'recipient_name': 'Noor',
          'recipient_email': 'noor@example.com',
          'send_on': '2026-11-01',
          'sent': true,
          'expires_on': '2027-11-01',
          'created_at': '2026-11-01T08:00:00Z',
        },
      ],
    });
    Get.toNamed(AppRoutes.boughtGiftCards);
    await tester.pumpAndSettle();
    expect(find.text('PRZG-AAAA-BBBB-CCCC'), findsOneWidget);
    expect(find.textContaining('QAR\u00a0150 left of QAR\u00a0200'), findsOneWidget);
    expect(find.text('PRZG-DDDD-EEEE-FFFF'), findsNothing, reason: 'used up: nothing left to pass on');
    expect(find.text('USED UP'), findsOneWidget);
    expect(find.textContaining('Emailed to noor@example.com'), findsOneWidget);
  });
}
