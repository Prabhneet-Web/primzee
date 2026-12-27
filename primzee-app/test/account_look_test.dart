import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/about/controller/about_controller.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/widgets/order_card.dart';
import 'package:primzee/widgets/order_steps.dart';
import 'package:primzee/widgets/rolling_number.dart';

import 'catalogue.dart';
import 'harness.dart';

/// The account, the order pages and About: what they say, and that they fit a small phone with large text.
void main() {
  tearDown(Get.reset);

  Map<String, Object?> order(String number, String status, [Map<String, Object?> also = const {}]) => {
    'order_number': number,
    'order_status': status,
    'payment_status': 'paid',
    'payment_method': 'card',
    'placed_at': '2026-12-24T09:27:00+03:00',
    'subtotal': '693.000',
    'discount': '0.000',
    'shipping': '0.000',
    'total': '693.000',
    'shipping_method_name': 'Standard delivery',
    'shipping_address': {'recipient_name': 'Sara Ahmed', 'zone_number': '66', 'street_number': '850', 'city': 'Doha'},
    'items': [
      for (final (name, kind, many) in [('Gray & Silver', 'lenses', 2), ('Black & Silver Browline', 'glasses', 1)])
        {
          'line_key': name,
          'sku_code': name,
          'quantity': many,
          'unit_price': '129.000',
          'product_name': name,
          'variant_name': 'Pearl Gray',
          'item_label': kind == 'lenses' ? '−1.50 · 10 lenses' : '52-18-145',
          'product_kind': kind,
          'color_hex': '#9C9C9F',
          'image_url': '',
        },
    ],
    'history': [
      {'status': 'processing', 'at': '2026-12-24T09:27:00+03:00'},
    ],
    'shipments': <Object>[],
    'can_cancel': true,
    'can_return': false,
    ...also,
  };

  Map<String, Object> answers(List<Map<String, Object?>> orders) => {
    ...shop(),
    ...catalogue(),
    '/api/v1/store/me': {'first_name': 'Sara', 'phone_number': '+97455551234'},
    '/api/v1/store/me/wallet': {
      'enabled': true,
      'balance': '1180.000',
      'by_source': {'refund': '1100.000', 'promo': '80.000'},
      'expiring_amount': '80.000',
      'expiring_on': '2027-01-10',
      'top_ups_enabled': true,
      'top_up_amounts': [100, 200, 500],
      'top_up_min': '50.000',
      'top_up_max': '2000.000',
      'min_use': '30.000',
      'bonus_percent': '1.50',
      'bonus_days': 90,
    },
    '/api/v1/store/me/wallet/transactions': {
      'results': [
        {
          'reference': 'W-1008',
          'amount': '-40.000',
          'entry_type': 'spent',
          'order_number': 'PRZ-1',
          'created_at': '2026-12-24T10:00:00+03:00',
        },
      ],
    },
    '/api/v1/store/me/rewards': {
      'enabled': true,
      'balance': 1240,
      'balance_value': '124.000',
      'points_per_qar': 1,
      'min_redeem': 100,
      'spend_12m': '1640.000',
      'tier': {
        'tier_name': 'Silver',
        'min_spend_12m': '1000.000',
        'earn_multiplier': '1.50',
        'benefits': ['Free express delivery'],
      },
      'next_tier': {'tier_name': 'Gold', 'min_spend_12m': '3000.000', 'earn_multiplier': '2.00'},
      'tiers': [
        {'tier_name': 'Classic', 'min_spend_12m': '0.000', 'earn_multiplier': '1.00'},
        {'tier_name': 'Silver', 'min_spend_12m': '1000.000', 'earn_multiplier': '1.50'},
        {'tier_name': 'Gold', 'min_spend_12m': '3000.000', 'earn_multiplier': '2.00'},
      ],
      'history': [
        {'points': -200, 'entry_type': 'redeemed', 'note': 'PRZ-1', 'created_at': '2026-12-24T09:27:00+03:00'},
      ],
      'pending': [
        {'order_number': 'PRZ-1', 'points': 568, 'on': '2027-01-12'},
      ],
      'referral': {
        'code': 'SARA20',
        'reward_points': 200,
        'offer_type': 'percentage',
        'offer_value': '10.000',
        'friends': 2,
      },
    },
    '/api/v1/store/me/addresses': [
      {
        'id': 1,
        'recipient_name': 'Sara Ahmed',
        'is_default_shipping': true,
        'zone_number': '66',
        'street_number': '850',
        'building_number': '12',
        'unit_number': '4',
        'city': 'Doha',
        'phone_number': '+97455551234',
      },
    ],
    '/api/v1/store/me/prescriptions': [
      {
        'id': 3,
        'profile_name': 'Sara',
        'right_sphere': '-1.50',
        'left_sphere': '-2.00',
        'verification_status': 'verified',
      },
    ],
    '/api/v1/store/me/reminders': [
      {
        'id': 1,
        'reminder_label': 'Monthly lenses',
        'interval_days': 30,
        'next_due_on': '2027-01-20',
        'is_active': true,
      },
    ],
    '/api/v1/store/me/reorders': [
      {
        'id': 1,
        'interval_days': 30,
        'next_due_on': '2027-01-20',
        'plan_status': 'active',
        'items': [
          {'product_name': 'Gray & Silver', 'variant_name': 'Pearl Gray', 'item_label': '10 lenses', 'quantity': 2},
        ],
      },
    ],
    '/api/v1/store/me/gift-cards': [
      {
        'code': 'PZGC-7H2K-99QX',
        'initial_amount': '300.000',
        'balance_amount': '180.000',
        'recipient_name': 'Noor',
        'expires_on': '2027-12-01',
        'created_at': '2026-12-01T10:00:00+03:00',
        'state': 'active',
      },
    ],
    '/api/v1/store/pages': [
      {'slug': 'lens-care', 'title': 'Lens care', 'footer_group': 'help'},
    ],
    '/api/v1/store/pages/lens-care': {
      'title': 'Lens care',
      'layout': 'faq',
      'sections': [
        {'heading': 'Before you start', 'body': 'Wash and dry your hands.'},
      ],
    },
    '/api/v1/store/orders': orders,
    for (final o in orders) '/api/v1/store/orders/${o['order_number']}': o,
  };

  Future<void> signIn(WidgetTester tester) async {
    FlutterSecureStorage.setMockInitialValues({'access': 'a', 'refresh': 'r'});
    await tester.runAsync(AuthService.to.loadMe);
    await tester.pumpAndSettle();
  }

  Future<void> open(WidgetTester tester, String number) async {
    Get.toNamed(AppRoutes.order, arguments: (number: number, fresh: false, unpaid: false));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1)); // an unpaid order keeps looking: it never settles
  }

  testWidgets('points: the level multiplies what a riyal earns, and an offer has no empty decimals', (tester) async {
    fakePlatform();
    await boot(tester, answers([]));
    await signIn(tester);
    Get.toNamed(AppRoutes.rewards);
    await tester.pumpAndSettle();
    expect(find.text('Worth QAR\u00a0124 at checkout · you earn 1.5 per QAR'), findsOneWidget);
    expect(find.textContaining('Friends get 10% off'), findsOneWidget);
    expect(find.text('From QAR\u00a03,000 a year · 2× points'), findsOneWidget);
    expect(find.textContaining('From QAR\u00a00'), findsNothing);
  });

  testWidgets('a refund says where the money went: the gift card, not "how you paid"', (tester) async {
    fakePlatform();
    Map<String, Object> refund(String method, [String to = 'original']) => {
      'refund_amount': '129.000',
      'refund_status': 'succeeded',
      'refund_to': to,
      'payment_method': method,
    };
    await boot(
      tester,
      answers([
        order('PRZ-1', 'delivered', {
          'refunds': [refund('gift_card'), refund('card'), refund('card', 'wallet')],
        }),
      ]),
    );
    await open(tester, 'PRZ-1');
    expect(find.text('QAR\u00a0129 refunded to your gift card.'), findsOneWidget);
    expect(find.text('QAR\u00a0129 refunded to how you paid.'), findsOneWidget);
    expect(find.text('QAR\u00a0129 refunded to your wallet.'), findsOneWidget);
  });

  testWidgets('Buy again: the main button once it is paid, quiet while it waits, gone beside a refused card', (
    tester,
  ) async {
    fakePlatform();
    await boot(
      tester,
      answers([
        order('PRZ-1', 'processing'),
        order('PRZ-2', 'pending_payment', {'payment_status': 'unpaid'}),
        order('PRZ-3', 'payment_failed', {'payment_status': 'failed'}),
        order('PRZ-4', 'processing', {'payment_status': 'unpaid', 'payment_method': 'cash_on_delivery'}),
      ]),
    );
    Finder button(Type type) =>
        find.ancestor(of: find.text('Buy again'), matching: find.byWidgetPredicate((w) => w.runtimeType == type));
    for (final (number, filled, outlined) in [
      ('PRZ-1', 1, 0),
      ('PRZ-2', 0, 1),
      ('PRZ-3', 0, 0),
      ('PRZ-4', 1, 0), // cash: nothing to wait for
    ]) {
      await open(tester, number);
      expect(button(FilledButton), findsNWidgets(filled), reason: number);
      expect(button(OutlinedButton), findsNWidgets(outlined), reason: number);
      Get.back();
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
    }
  });

  testWidgets('an order shows its four steps, whatever has happened yet; a pickup is collected', (tester) async {
    fakePlatform();
    await boot(tester, answers([]));
    List<(String, bool)> steps(Map<String, Object?> o) => [for (final s in OrderSteps.of(o).steps) (s.title, s.done)];
    expect(steps(order('PRZ-1', 'packed')), [
      ('Preparing', true),
      ('Packed', true),
      ('On its way', false),
      ('Delivered', false),
    ]);
    expect(OrderSteps.of(order('PRZ-1', 'packed')).steps.map((s) => s.date.isEmpty), [false, true, true, true]);
    expect(steps(order('PRZ-1', 'shipped', {'pickup_point': <String, Object>{}})).skip(2), [
      ('Ready to collect', true),
      ('Collected', false),
    ]);
    expect(steps(order('PRZ-1', 'partially_returned')).last, ('Delivered', true), reason: 'it had arrived');
  });

  testWidgets('the Account tab welcomes her and shows the newest order still on its way', (tester) async {
    fakePlatform();
    await boot(
      tester,
      answers([
        order('PRZ-9', 'pending_payment'),
        order('PRZ-8', 'delivered'),
        order('PRZ-7', 'shipped', {'promised_by': '2026-12-29'}),
        order('PRZ-6', 'processing'),
      ]),
    );
    await signIn(tester);
    MainNavigationController.to.tab.value = MainNavigationController.account;
    await tester.pumpAndSettle();
    expect(find.text('Welcome back, Sara.'), findsWidgets);
    expect(find.byType(OrderCard), findsOneWidget);
    expect(find.textContaining('PRZ-7'), findsOneWidget);
    expect(find.text('Gray & Silver\u00a0×\u00a02, Black & Silver Browline'), findsOneWidget);
    expect(find.text('Arrives by Tue 29 Dec'), findsOneWidget);
  });

  testWidgets("About's numbers and eyes come from the shop: shades for lenses, products for the rest", (tester) async {
    fakePlatform();
    final routes = answers([]);
    final list = (routes['/api/v1/store/products']! as Map)['results'] as List;
    final lens = list.first as Map<String, Object?>;
    lens['media'] = [
      for (final code in ['SILVER', 'PEARL'])
        {'media_url': 'https://cdn.test/$code.webp', 'media_role': 'eye_closeup', 'variant_code': code},
    ];
    await boot(tester, {
      ...routes,
      '/api/v1/store/categories': [
        {'category_slug': 'lenses', 'category_name': 'Contact Lenses', 'product_kind': 'lenses', 'product_count': 1},
        {'category_slug': 'lashes', 'category_name': 'Eyelashes', 'product_kind': 'lashes', 'product_count': 12},
      ],
    });
    expect(AboutController.stats(ShopService.to), [
      ('Contact Lenses', '2'),
      ('Eyelashes', '12'),
      ('Prices from', 'QAR\u00a0129'),
    ]);
    // Both shades are gray: one eye for the family, the last one's, as the website.
    expect(AboutController.closeUps(ShopService.to).map((e) => e.name), ['Pearl Gray']);
    ShopService.to.categories.removeLast();
    expect(AboutController.stats(ShopService.to).map((s) => s.$1), ['Shades', 'Colour families', 'Prices from']);
  });

  testWidgets('a rolling number is read whole, and says it once it has rolled', (tester) async {
    await tester.pumpWidget(
      const Directionality(
        textDirection: TextDirection.ltr,
        child: Center(child: RollingNumber('QAR 45', on: true, style: TextStyle(fontSize: 20, height: 1.5))),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.bySemanticsLabel('QAR 45'), findsOneWidget);
    final box = tester.getRect(find.byType(RollingNumber));
    expect(box.height, 30);
    expect(tester.getRect(find.text('4').first).center.dy, closeTo(box.center.dy, 1), reason: 'the 4 is in the window');
    expect(tester.getRect(find.text('3').first).bottom, lessThanOrEqualTo(box.top + 1));
  });

  // The shop's own fonts, so the words are as wide as on a phone.
  testWidgets('every page of the account fits a 320 phone, at large text and the largest, in both languages', (
    tester,
  ) async {
    fakePlatform();
    await tester.runAsync(() async {
      for (final family in jsonDecode(await rootBundle.loadString('FontManifest.json')) as List) {
        final loader = FontLoader('${family['family']}');
        for (final font in family['fonts'] as List) {
          loader.addFont(rootBundle.load('${font['asset']}'));
        }
        await loader.load();
      }
    });
    tester.view.physicalSize = const Size(320 * 2, 640 * 2);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await boot(
      tester,
      answers([
        order('PRZ-26-3ELGGN', 'shipped', {'promised_by': '2026-12-29'}),
        order('PRZ-26-1K7QWD', 'delivered', {'can_return': true}),
      ]),
    );
    await signIn(tester);
    final wrong = <String>[];
    void check(String where) {
      if (tester.takeException() case final problem?) wrong.add('$where: $problem');
    }

    for (final (language, text) in [('en', 1.0), ('en', 1.3), ('ar', 1.3), ('en', 2.0)]) {
      tester.platformDispatcher.textScaleFactorTestValue = text;
      await tester.runAsync(() => WordsService.to.use(language));
      MainNavigationController.to.tab.value = MainNavigationController.account;
      await tester.pumpAndSettle();
      check('account $language $text');
      for (final (route, args) in [
        (AppRoutes.orders, null),
        (AppRoutes.order, (number: 'PRZ-26-3ELGGN', fresh: false, unpaid: false)),
        (AppRoutes.order, (number: 'PRZ-26-1K7QWD', fresh: true, unpaid: false)),
        (AppRoutes.wallet, null),
        (AppRoutes.rewards, null),
        (AppRoutes.addresses, null),
        (AppRoutes.prescriptions, null),
        (AppRoutes.reminders, null),
        (AppRoutes.reorders, null),
        (AppRoutes.boughtGiftCards, null),
        (AppRoutes.profile, null),
        (AppRoutes.privacy, null),
        (AppRoutes.about, null),
        (AppRoutes.track, null),
        (AppRoutes.contact, null),
        (AppRoutes.page, 'lens-care'),
      ]) {
        Get.toNamed(route, arguments: args);
        await tester.pump();
        await tester.pump(const Duration(seconds: 2));
        check('$route $language $text');
        Get.back();
        await tester.pump();
        await tester.pump(const Duration(seconds: 1));
      }
    }
    expect(wrong, isEmpty);
  });
}
