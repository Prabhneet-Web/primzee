import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:image_picker/image_picker.dart';

import 'package:primzee/presentation/account/controller/prescriptions_controller.dart';
import 'package:primzee/presentation/checkout/controller/checkout_controller.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/widgets/power_change_sheet.dart';
import 'package:primzee/widgets/qty_stepper.dart';

import 'catalogue.dart';
import 'harness.dart';

/// App phase 3 after the product page: lashes and prescription glasses in the bag, checkout, an order, its return,
/// compare and the full prescription form, in the API's own shapes.

const _lash = {
  'line_key': 'LS-WIS-C12',
  'sku_code': 'LS-WIS-C12',
  'quantity': 1,
  'unit_price': '65.000',
  'line_total': '65.000',
  'quantity_available': 8,
  'product_slug': 'wispy-volume',
  'product_name': 'Wispy Volume',
  'brand_name': 'PRIMZEE',
  'variant_code': 'LS-WIS',
  'variant_name': 'Black',
  'color_hex': '',
  'attributes': {'lash_curl': 'C', 'lash_length': '12'},
  'item_label': 'C · 12 mm · 1 pair',
  'product_kind': 'lashes',
  'can_reorder': true,
  'image_url': '',
  'lenses': null,
};

const _glasses = {
  'line_key': 'FR-DOHA-52~1',
  'sku_code': 'FR-DOHA-52',
  'quantity': 1,
  'unit_price': '650.000',
  'line_total': '650.000',
  'quantity_available': 3,
  'product_slug': 'doha-round',
  'product_name': 'Doha Round',
  'brand_name': 'PRIMZEE',
  'variant_code': 'FR-DOHA-BLK',
  'variant_name': 'Black',
  'color_hex': '',
  'attributes': {'frame_lens_width': '52'},
  'item_label': '52-18-145',
  'product_kind': 'glasses',
  'can_reorder': false,
  'image_url': '',
  'lenses': {
    'use': 'distance',
    'package_id': 4,
    'package_name': 'Clear 1.6',
    'vision_type': 'single',
    'lens_index': '1.60',
    'extra_ids': [9],
    'extras': ['Blue light'],
    'prescription_id': 3,
    'prescription_name': 'Mine',
    'price': '260.000',
    'days_to_make': 7,
    'problem': 'This prescription has expired. Choose another one.',
  },
};

Map<String, Object> _bag(List<Map<String, Object?>> lines) => {
  'lines': lines,
  'item_count': lines.length,
  'subtotal': '715.000',
  'discount': '0',
  'total': '715.000',
};

/// An order with a lash style and prescription glasses the optician has a question about.
Map<String, Object?> _order() => {
  'order_number': 'PZ-9',
  'order_status': 'delivered',
  'payment_status': 'paid',
  'payment_method': 'card',
  'placed_at': '2026-12-10T10:00:00Z',
  'subtotal': '715.000',
  'discount': '0',
  'shipping': '0',
  'total': '715.000',
  'shipping_method_name': 'Standard',
  'shipping_address': {'recipient_name': 'Sara', 'city': 'Doha'},
  'items': [
    {..._lash, 'reviewed': false, 'return_condition': 'Sealed pack only.'},
    {
      ..._glasses,
      'reviewed': false,
      'return_condition': 'Unworn, with the case and tags.',
      'lenses': {
        'job_id': 11,
        'use': 'distance',
        'package_id': 4,
        'extra_ids': [9],
        'package_name': 'Clear 1.6',
        'lens_index': '1.60',
        'material': '',
        'extras': ['Blue light'],
        'price': '260.000',
        'wearer_name': 'Sara',
        'status': 'question',
        'question': 'Is the left CYL −0.75 or −0.25?',
        'prescription_id': 3,
      },
    },
  ],
  'returns': <Object>[],
  'history': [
    {'status': 'delivered', 'at': '2026-12-12T10:00:00Z'},
  ],
  'shipments': <Object>[],
  'can_cancel': false,
  'can_return': true,
};

const _mine = {'id': 3, 'profile_name': 'Mine', 'right_sphere': '-2.00', 'left_sphere': '-2.25', 'consented': true};

Future<void> _signIn(WidgetTester tester) async {
  FlutterSecureStorage.setMockInitialValues({'access': 'a', 'refresh': 'r'});
  await tester.runAsync(AuthService.to.loadMe);
}

/// Scrolled to the middle first: the test screen is 800 × 600, and the top sits under the app bar.
Future<void> _tap(WidgetTester tester, Finder target) async {
  await Scrollable.ensureVisible(tester.element(target), alignment: .5);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

void main() {
  tearDown(Get.reset);

  testWidgets('a lash style and glasses with lenses in the bag: their own words, no power to change, by line key', (
    tester,
  ) async {
    fakePlatform();
    final seen = <http.Request>[];
    final bag = _bag([_lash, _glasses]);
    await boot(
      tester,
      const {},
      null,
      fakeApi({
        ...shop(),
        ...catalogue(),
        '/api/v1/store/cart': bag,
        '/api/v1/store/cart/items/FR-DOHA-52~1': bag,
        '/api/v1/store/cart/items': bag,
      }, seen),
    );
    MainNavigationController.to.tab.value = MainNavigationController.bag;
    await tester.pumpAndSettle();

    expect(find.text('Black · \u2066C · 12 mm · 1 pair\u2069'), findsOneWidget); // not "No power"
    expect(find.text('Black · \u206652-18-145\u2069'), findsOneWidget);
    expect(find.textContaining('Prescription lenses: Clear 1.6 · 1.60 · Blue light · for'), findsOneWidget);
    expect(find.text('This prescription has expired. Choose another one.'), findsOneWidget);
    expect(find.textContaining('No power'), findsNothing);

    await tester.tap(find.text('Black · \u2066C · 12 mm · 1 pair\u2069'));
    await tester.pumpAndSettle();
    expect(find.byType(PowerChangeSheet), findsNothing, reason: 'a lash has no power to change');

    // The glasses line (the second) changes and goes by its own key, not its SKU.
    await _tap(tester, find.descendant(of: find.byType(QtyStepper).at(1), matching: find.byIcon(AppIcons.plus)));
    expect(seen.where((r) => r.method == 'PATCH').map((r) => r.url.path), ['/api/v1/store/cart/items/FR-DOHA-52~1']);

    await _tap(tester, find.byTooltip('Remove').at(1));
    expect(seen.where((r) => r.method == 'DELETE').map((r) => r.url.path), ['/api/v1/store/cart/items/FR-DOHA-52~1']);
    // Undo puts the frame back with the same lenses, not as a bare frame.
    await tester.tap(find.text('Undo'));
    await tester.pumpAndSettle();
    final undo = jsonDecode(seen.lastWhere((r) => r.method == 'POST' && r.url.path.endsWith('/cart/items')).body);
    expect((undo['items'] as List).single, {
      'sku_code': 'FR-DOHA-52',
      'quantity': 1,
      'lenses': {
        'use': 'distance',
        'package_id': 4,
        'extra_ids': [9],
        'prescription_id': 3,
      },
    });
  });

  testWidgets('checkout with lashes only: no power to confirm, the plain terms, and the making-days note', (
    tester,
  ) async {
    fakePlatform();
    final routes = {...shop(), ...catalogue()};
    final quote = Map<String, Object?>.from(routes['/api/v1/store/checkout/quote']! as Map)
      ..['lines'] = [_lash]
      ..['making_days'] = 7;
    await boot(tester, {...routes, '/api/v1/store/checkout/quote': quote});
    Get.toNamed(AppRoutes.checkout);
    await tester.pumpAndSettle();
    expect(Get.find<CheckoutController>().powered, isFalse);
    expect(find.textContaining('take about 7 working days', skipOffstage: false), findsOneWidget);
    expect(find.textContaining('unopened boxes only', findRichText: true, skipOffstage: false), findsNothing);
    expect(find.textContaining('returns policy', findRichText: true, skipOffstage: false), findsWidgets);
  });

  testWidgets('an order: a lash by its item, glasses with their lab step, and the optician answered', (tester) async {
    fakePlatform();
    final seen = <http.Request>[];
    await boot(
      tester,
      const {},
      null,
      fakeApi({
        ...shop(),
        ...catalogue(),
        '/api/v1/store/me': {'first_name': 'Sara'},
        '/api/v1/store/orders/PZ-9': _order(),
        '/api/v1/store/me/prescriptions': [_mine],
        '/api/v1/store/me/prescriptions/3': _mine,
        '/api/v1/store/orders/PZ-9/glasses/11/answer': {'ok': true},
      }, seen),
    );
    await _signIn(tester);
    Get.toNamed(AppRoutes.order, arguments: (number: 'PZ-9', fresh: false, unpaid: false));
    await tester.pumpAndSettle();
    expect(find.text('Black · \u2066C · 12 mm · 1 pair\u2069'), findsOneWidget);
    expect(find.text('Our optician has a question'), findsOneWidget);
    expect(find.textContaining('Is the left CYL −0.75 or −0.25?'), findsOneWidget);

    await _tap(tester, find.text('EDIT PRESCRIPTION'));
    final form = Get.find<PrescriptionsController>(tag: 'order-PZ-9');
    expect(form.name.text, 'Mine');
    expect(form.consent.value, isTrue, reason: 'agreed before: kept');
    // Saved, then sent to the optician once the sheet is shut: real time for that second request.
    await tester.runAsync(() async {
      await form.save();
      await Future<void>.delayed(const Duration(milliseconds: 50));
    });
    await tester.pumpAndSettle();
    expect(seen.where((r) => r.method == 'PATCH').single.url.path, '/api/v1/store/me/prescriptions/3');
    final answer = seen.lastWhere((r) => r.url.path.endsWith('/answer'));
    expect(jsonDecode(answer.body), {'prescription_id': 3});
    expect(find.text('Sent. Our optician will check it again.'), findsOneWidget);
  });

  testWidgets('returning from a mixed order speaks of items and each category\'s own condition', (tester) async {
    fakePlatform();
    await boot(tester, {...shop(), ...catalogue(), '/api/v1/store/orders/PZ-9': _order()});
    Get.toNamed(AppRoutes.order, arguments: (number: 'PZ-9', fresh: false, unpaid: false));
    await tester.pumpAndSettle();
    await _tap(tester, find.text('REQUEST A RETURN'));
    expect(find.text('Return items'), findsOneWidget);
    expect(find.textContaining('can be returned only if they arrived damaged', skipOffstage: false), findsOneWidget);
    expect(find.text('I ordered the wrong power', skipOffstage: false), findsNothing, reason: 'no lenses here');
    await _tap(tester, find.text('I changed my mind', skipOffstage: false));
    expect(find.text('Sealed pack only.', skipOffstage: false), findsOneWidget);
    expect(find.text('Unworn, with the case and tags.', skipOffstage: false), findsOneWidget);
    expect(find.text("Everything I'm sending back meets these conditions.", skipOffstage: false), findsOneWidget);
  });

  testWidgets('compare takes two of a kind: a lash style beside lenses is refused, as the website', (tester) async {
    fakePlatform();
    final routes = {...shop(), ...catalogue()};
    final lens = ((routes['/api/v1/store/products']! as Map)['results'] as List).single as Map;
    final lashes = {
      ...lens,
      'product_slug': 'wispy-volume',
      'product_name': 'Wispy Volume',
      'product_kind': 'lashes',
      'highlights': <String>[],
    };
    await boot(tester, {
      ...routes,
      '/api/v1/store/products': {
        'count': 2,
        'results': [lens, lashes],
      },
    });
    final store = ShopService.to;
    store.toggleCompare('diamond-silver-mist');
    store.toggleCompare('wispy-volume');
    await tester.pump();
    expect(store.compare, ['diamond-silver-mist']);
    expect(find.text('Compare two products of the same category. Clear the tray to start again.'), findsOneWidget);
    await tester.pumpAndSettle(const Duration(seconds: 5));
  });

  testWidgets('a prescription for glasses: consent first, then CYL, AXIS, PD and the photo go with it', (tester) async {
    fakePlatform();
    final seen = <http.Request>[];
    final api = fakeApi({
      ...shop(),
      ...catalogue(),
      '/api/v1/store/me': {'first_name': 'Sara'},
      '/api/v1/store/me/prescriptions': <Object>[],
      '/api/v1/store/me/prescription-files': {'id': 7, 'content_type': 'image/jpeg'},
    }, seen);
    // The list answers a GET; a new prescription comes back saved.
    final client = MockClient((r) async {
      if (r.method != 'POST' || r.url.path != '/api/v1/store/me/prescriptions') {
        return http.Response.fromStream(
          await api.send(
            http.Request(r.method, r.url)
              ..headers.addAll(r.headers)
              ..bodyBytes = r.bodyBytes,
          ),
        );
      }
      seen.add(r);
      return http.Response(
        jsonEncode({'id': 5, 'profile_name': 'Mine'}),
        201,
        headers: {'content-type': 'application/json'},
      );
    });
    await boot(tester, const {}, null, client);
    await _signIn(tester);
    final form = Get.put(PrescriptionsController());
    Map<String, dynamic>? saved;
    form.edit(null, true, (rx) => saved = rx);
    await tester.pumpAndSettle();
    form.name.text = 'Mine';
    form.picked['right_sphere'] = '-2.00';
    form.picked['right_cylinder'] = '-0.75';
    form.typed['right_axis']!.text = '٩٠'; // typed on an Arabic number pad
    form.typed['pd']!.text = '63';
    form.pickPhoto = () async => XFile.fromData(Uint8List.fromList([0xff, 0xd8, 0xff]), name: 'rx.jpg');
    await tester.runAsync(form.attach);
    expect(form.fileId.value, 7);
    expect(seen.last.headers['content-type'], startsWith('multipart/form-data'));

    await tester.runAsync(form.save);
    await tester.pump();
    expect(form.errors['consent'], 'Tick the box to use this prescription for glasses.');
    expect(seen.where((r) => r.url.path == '/api/v1/store/me/prescriptions' && r.method == 'POST'), isEmpty);

    form.consent.value = true;
    await tester.runAsync(form.save);
    await tester.pumpAndSettle();
    final body = jsonDecode(seen.lastWhere((r) => r.url.path == '/api/v1/store/me/prescriptions').body) as Map;
    expect(body, containsPair('right_sphere', '-2.00'));
    expect(body, containsPair('right_cylinder', '-0.75'));
    expect(body, containsPair('right_axis', 90));
    expect(body, containsPair('pd', '63'));
    expect(body, containsPair('right_pd', null));
    expect(body, containsPair('file_id', 7));
    expect(body, containsPair('consent', true));
    expect(saved, isNotNull, reason: 'the order then sends it to the optician');
  });
}
