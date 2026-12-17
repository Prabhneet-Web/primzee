import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:get_storage/get_storage.dart';
import 'package:http/http.dart' as http;

import 'package:primzee/presentation/account/controller/account_controller.dart';
import 'package:primzee/presentation/checkout/controller/checkout_controller.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/presentation/main_navigation/screen/main_navigation_screen.dart';
import 'package:primzee/presentation/welcome/screen/welcome_screen.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/logo.dart';

import 'catalogue.dart';
import 'harness.dart';

/// The owner's requests of 2026-12-06: the wallet's minimum and bonus, Use my location, Appearance, and the
/// first-open welcome slides.
void main() {
  tearDown(() {
    AppTheme.appearance.value = 'system'; // a static: the next test starts as a new install
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      const MethodChannel('flutter.baseflow.com/geolocator'),
      null,
    );
    Get.reset();
  });

  Map<String, Object> quoteWith(String balance, String least) => {
    ...catalogue()['/api/v1/store/checkout/quote']! as Map<String, Object>,
    'wallet': {'balance': balance, 'min_use': least, 'step_up_amount': '500.000'},
  };

  testWidgets('a wallet under the staff\'s minimum can\'t pay: switched off at checkout, saying why', (tester) async {
    fakePlatform();
    FlutterSecureStorage.setMockInitialValues({'access': 'a', 'refresh': 'r'});
    final seen = <http.Request>[];
    final routes = <String, Object>{
      ...shop(),
      ...catalogue(),
      '/api/v1/store/me': {'first_name': 'Sara'},
      '/api/v1/store/checkout/quote': quoteWith('10.000', '20.000'),
    };
    await boot(tester, routes, seen);
    Get.toNamed(AppRoutes.checkout);
    await tester.pumpAndSettle();
    final checkout = Get.find<CheckoutController>();
    expect(checkout.walletBelowMin, isTrue);
    expect(checkout.walletToUse, '0');
    final quotes = seen.where((r) => r.url.path == '/api/v1/store/checkout/quote' && r.method == 'POST');
    expect(quotes.every((r) => (jsonDecode(r.body) as Map)['use_wallet'] == '0'), isTrue);

    // At the minimum it pays again, by itself.
    routes['/api/v1/store/checkout/quote'] = quoteWith('20.000', '20.000');
    await tester.runAsync(checkout.requote);
    expect(checkout.walletBelowMin, isFalse);
    expect(num.parse(checkout.walletToUse), 20);
    Get.back();
    await tester.pumpAndSettle();
  });

  testWidgets('the bag and the wallet page say the minimum, and the wallet page the bonus on card top-ups', (
    tester,
  ) async {
    fakePlatform();
    FlutterSecureStorage.setMockInitialValues({'access': 'a', 'refresh': 'r'});
    final wallet = <String, Object>{
      'balance': '10.000',
      'by_source': {'top_up': '10.000'},
      'expiring_amount': '0.000',
      'expiring_on': '',
      'enabled': true,
      'top_ups_enabled': true,
      'top_up_amounts': [100],
      'top_up_min': '50.000',
      'top_up_max': '1000.000',
      'min_use': '20.000',
      'bonus_percent': '2.00',
      'bonus_days': 30,
    };
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/me': {'first_name': 'Sara'},
      '/api/v1/store/me/wallet': wallet,
      '/api/v1/store/me/wallet/transactions': {'results': <Object>[]},
      '/api/v1/store/me/rewards': {'balance': 0},
      '/api/v1/store/cart': {
        'lines': [(catalogue()['/api/v1/store/cart/items']! as Map)['lines'][0]],
        'item_count': 1,
        'subtotal': '129.000',
        'discount': '0',
        'total': '129.000',
      },
    });
    await tester.runAsync(Get.find<AccountController>().load);
    MainNavigationController.to.tab.value = MainNavigationController.bag;
    await tester.pumpAndSettle();
    expect(
      find.text('QAR 10 in your wallet. It can pay at checkout once it holds QAR 20.', skipOffstage: false),
      findsOneWidget,
    );

    Get.toNamed(AppRoutes.wallet);
    await tester.pumpAndSettle();
    expect(find.text('Your wallet can pay at checkout once it holds QAR 20.'), findsOneWidget);
    expect(
      find.text(
        'Wallet bonus: money you add by card and keep here for 30 days earns 2%, added to your wallet, '
        'and again for every 30 days it stays.',
      ),
      findsOneWidget,
    );
  });

  testWidgets('Use my location fills the city and street from the map and sends the pin with the order', (
    tester,
  ) async {
    fakePlatform();
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      const MethodChannel('flutter.baseflow.com/geolocator'),
      (call) async => switch (call.method) {
        'checkPermission' => 2, // while in use
        'getCurrentPosition' => {'latitude': 25.2854, 'longitude': 51.531, 'timestamp': 0},
        _ => null,
      },
    );
    final seen = <http.Request>[];
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/address-from-location': {'city': 'Doha', 'address_line': 'Al Corniche Street, Al Bidda'},
    }, seen);
    Get.toNamed(AppRoutes.checkout);
    await tester.pumpAndSettle();
    final checkout = Get.find<CheckoutController>();
    await tester.runAsync(checkout.useMyLocation);
    await tester.pump();
    expect(checkout.fields['city']!.text, 'Doha');
    expect(checkout.fields['address_line']!.text, 'Al Corniche Street, Al Bidda');
    expect(checkout.locationNote.value, startsWith('Filled from your location.'));
    final lookup = seen.lastWhere((r) => r.url.path == '/api/v1/store/address-from-location');
    expect(lookup.url.queryParameters, {'latitude': '25.2854', 'longitude': '51.531'});

    checkout.fields['phone_number']!.text = '5555 1234';
    checkout.fields['recipient_name']!.text = 'Sara';
    checkout.terms.value = true;
    await tester.runAsync(checkout.place); // the fake API refuses the order: only what was sent matters
    final order = jsonDecode(seen.lastWhere((r) => r.url.path == '/api/v1/store/orders').body) as Map;
    expect([order['latitude'], order['longitude']], ['25.285400', '51.531000']);
    Get.back();
    await tester.pumpAndSettle();
  });

  testWidgets('location refused: nothing filled or pinned, and the shopper is told to type it', (tester) async {
    fakePlatform();
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      const MethodChannel('flutter.baseflow.com/geolocator'),
      (call) async => switch (call.method) {
        'checkPermission' || 'requestPermission' => 0, // denied
        _ => null,
      },
    );
    await boot(tester, {...shop(), ...catalogue()});
    Get.toNamed(AppRoutes.checkout);
    await tester.pumpAndSettle();
    final checkout = Get.find<CheckoutController>();
    final typed = checkout.fields['address_line']!.text; // a guest's earlier draft stays as it was
    await tester.runAsync(checkout.useMyLocation);
    expect(checkout.pin.value, isNull);
    expect(checkout.fields['address_line']!.text, typed);
    expect(checkout.locationNote.value, 'We couldn\'t get your location. Type the address instead.');
    Get.back();
    await tester.pumpAndSettle();
  });

  testWidgets('Appearance: a new install follows the phone; Dark and Light apply at once and are kept', (tester) async {
    fakePlatform();
    await boot(tester, {...shop(), ...catalogue()});
    Brightness shown() => Theme.of(tester.element(find.byType(Scaffold).first)).brightness;
    expect(AppTheme.appearance.value, 'system');
    expect(shown(), Brightness.light, reason: 'the test phone is light');

    MainNavigationController.to.tab.value = MainNavigationController.account;
    await tester.pumpAndSettle();
    Future<void> choose(String label) async {
      await Scrollable.ensureVisible(tester.element(find.text('Appearance')), alignment: .5);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Appearance'));
      await tester.pumpAndSettle();
      await tester.tap(find.text(label).last);
      await tester.pumpAndSettle();
    }

    await choose('Dark');
    expect(shown(), Brightness.dark);
    expect(GetStorage().read<String>('appearance'), 'dark');
    await choose('Light');
    expect(shown(), Brightness.light);
    expect(GetStorage().read<String>('appearance'), 'light');
    expect(find.text('Light'), findsOneWidget, reason: 'the row names the choice');
  });

  testWidgets('first open: the welcome slides staff set, Next to the last, Start shopping, then never again', (
    tester,
  ) async {
    fakePlatform();
    final seen = <http.Request>[];
    Map<String, String> slide(String title) => {
      'banner_title': title,
      'placement_code': 'app_welcome',
      'image_url': 'https://cdn.example.com/$title.jpg',
      'mobile_image_url': 'https://cdn.example.com/$title.jpg',
      'link_url': '',
    };
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      // The fake API answers every place the same: here, three slides (and no picture on a fourth, which is left out).
      '/api/v1/store/banners': [
        slide('Colour that looks like you'),
        slide('Try a shade on'),
        slide('Pay on delivery'),
        {...slide('No picture'), 'image_url': '', 'mobile_image_url': ''},
      ],
    }, seen);
    expect(find.byType(WelcomeScreen), findsOneWidget);
    expect(find.text('Colour that looks like you'), findsOneWidget);
    expect(find.bySemanticsLabel('1 of 3'), findsOneWidget);
    await tester.tap(find.text('NEXT'));
    await tester.pumpAndSettle();
    expect(find.text('Try a shade on'), findsOneWidget);
    await tester.tap(find.text('NEXT'));
    await tester.pumpAndSettle();
    expect(find.text('Pay on delivery'), findsOneWidget);
    expect(find.text('SKIP'), findsNothing, reason: 'Start shopping says the same on the last slide');
    await tester.tap(find.text('START SHOPPING'));
    await tester.pumpAndSettle();
    expect(find.byType(MainNavigationScreen), findsOneWidget);
    expect(GetStorage().read<bool>('welcomed'), isTrue);

    // The next opening doesn't even ask for the slides.
    seen.clear();
    final next = await tester.runAsync(() => ConfigService().init());
    expect(next!.welcome, isEmpty);
    expect(seen.where((r) => r.url.queryParameters['placement'] == 'app_welcome'), isEmpty);
  });

  testWidgets('Skip on the first slide goes straight to Home, and the slides never come back', (tester) async {
    fakePlatform();
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/banners': [
        for (final title in ['One', 'Two', 'Three'])
          {
            'banner_title': title,
            'image_url': 'https://cdn.example.com/a.jpg',
            'mobile_image_url': 'https://cdn.example.com/a.jpg',
          },
      ],
    });
    expect(find.text('One'), findsOneWidget);
    await tester.tap(find.text('SKIP'));
    await tester.pumpAndSettle();
    expect(find.byType(WelcomeScreen), findsNothing);
    expect(find.byType(MainNavigationScreen), findsOneWidget);
    expect(GetStorage().read<bool>('welcomed'), isTrue);
  });

  testWidgets('first open with no welcome slides in Admin goes straight to the shop', (tester) async {
    fakePlatform();
    await boot(tester, {...shop(), ...catalogue()});
    expect(find.byType(WelcomeScreen), findsNothing);
    expect(find.byType(MainNavigationScreen), findsOneWidget);
    expect(GetStorage().read<bool>('welcomed'), isTrue);
  });

  testWidgets('the welcome in Arabic with the biggest text on an iPhone SE: the headline clears the logo', (
    tester,
  ) async {
    fakePlatform();
    tester.view.physicalSize = const Size(375 * 2, 667 * 2);
    tester.view.devicePixelRatio = 2;
    tester.platformDispatcher.textScaleFactorTestValue = 3.1;
    addTearDown(() {
      tester.view.reset();
      tester.platformDispatcher.clearTextScaleFactorTestValue();
    });
    final longest = 'لونٌ يشبهكِ ' * 10; // 120 characters, the most Admin takes
    await boot(tester, {
      ...shop(),
      ...catalogue(),
      '/api/v1/store/banners': [
        for (final title in [longest, 'جرّبي اللون'])
          {
            'banner_title': title,
            'image_url': 'https://cdn.example.com/a.jpg',
            'mobile_image_url': 'https://cdn.example.com/a.jpg',
          },
      ],
    });
    await tester.runAsync(() => WordsService.to.use('ar'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    final headline = tester.getRect(find.textContaining('لونٌ'));
    final logo = tester.getRect(find.byType(Logo));
    final next = tester.getRect(find.text('التالي'));
    expect(headline.top, greaterThan(logo.bottom));
    expect(headline.bottom, lessThan(next.top));
  });
}
