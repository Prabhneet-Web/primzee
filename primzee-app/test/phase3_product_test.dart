import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'package:primzee/services/auth_service.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/widgets/item_density.dart';
import 'package:primzee/widgets/item_picker.dart';
import 'package:primzee/widgets/power_picker.dart';
import 'package:primzee/widgets/product_card.dart';
import 'package:primzee/widgets/qty_stepper.dart';

import 'catalogue.dart';
import 'harness.dart';

Map<String, Object> _attr(String code, String value, String label, [String name = '']) => {
  'attribute_code': code,
  'attribute_name': name.isEmpty ? code : name,
  'unit_code': '',
  'value': value,
  'value_label': label,
  'color_hex': '',
};

Map<String, Object?> _sku(String code, String label, Map<String, String> specs, [int left = 5]) => {
  'sku_code': code,
  'price_amount': '390.000',
  'compare_at_amount': null,
  'currency_code': 'QAR',
  'quantity_available': left,
  'attributes': specs,
  'item_label': label,
};

Map<String, Object?> _detail(String code, String name, List<(String, String)> values, {bool choice = true}) => {
  'attribute_code': code,
  'attribute_name': name,
  'is_choice': choice,
  'values': [
    for (final (value, label) in values) {'value': value, 'value_label': label, 'description': ''},
  ],
};

/// A product of another kind, in the API's shapes: its list card and its page.
Map<String, Object?> _product(
  String slug,
  String name,
  String kind,
  List<Map<String, Object?>> skus, {
  List<Map<String, Object>> attributes = const [],
  List<String> highlights = const [],
  List<Map<String, Object?>> details = const [],
  bool detail = false,
}) => {
  'product_slug': slug,
  'product_kind': kind,
  'highlights': highlights,
  'product_name': name,
  'brand_name': 'PRIMZEE',
  'short_description': 'A $kind product.',
  'price_from': '390.000',
  'compare_at_from': null,
  'currency_code': 'QAR',
  'in_stock': true,
  'attributes': attributes,
  'variants': [
    {
      'variant_code': '$slug-one',
      'variant_name': 'Black',
      'color_hex': '#111111',
      'attributes': <Object>[],
      'in_stock': true,
      'vto_available': false,
      if (detail) 'skus': skus,
    },
  ],
  'media': <Object>[],
  if (detail) ...{
    'long_description': '',
    'rating': {'average': null, 'count': 0},
    'requires_prescription': false,
    'category': {
      'category_slug': kind,
      'category_name': kind,
      'parent': null,
      'product_kind': kind,
      'can_reorder': false,
      'return_condition': 'Unworn, in its case.',
      'safety_note': '',
    },
    'item_details': details,
  },
};

final _lashSkus = [
  _sku('LS-C10', 'C · 10 mm · 1 pair', {'lash_curl': 'C', 'lash_length': '10', 'lash_pack': '1'}),
  _sku('LS-C12', 'C · 12 mm · 1 pair', {'lash_curl': 'C', 'lash_length': '12', 'lash_pack': '1'}),
  _sku('LS-D12', 'D · 12 mm · 1 pair', {'lash_curl': 'D', 'lash_length': '12', 'lash_pack': '1'}),
];
final _lashDetails = [
  _detail('lash_curl', 'Curl', [('C', 'C'), ('D', 'D')]),
  _detail('lash_length', 'Length', [('10', '10 mm'), ('12', '12 mm')]),
  _detail('lash_pack', 'Pack', [('1', '1'), ('5', '5')]),
];
final _frameSkus = [
  _sku('DR-49', '49-18-140', {'frame_lens_width': '49', 'frame_bridge': '18', 'frame_temple': '140'}),
  _sku('DR-52', '52-19-145', {'frame_lens_width': '52', 'frame_bridge': '19', 'frame_temple': '145'}),
];
final _frameDetails = [
  _detail('frame_lens_width', 'Lens width', [('49', '49 mm'), ('52', '52 mm')], choice: false),
  _detail('frame_bridge', 'Bridge', [('18', '18 mm'), ('19', '19 mm')], choice: false),
  _detail('frame_temple', 'Temple', [('140', '140 mm'), ('145', '145 mm')], choice: false),
];

Map<String, Object?> _lash([bool detail = false]) => _product(
  'wispy-volume',
  'Wispy Volume',
  'lashes',
  _lashSkus,
  attributes: [_attr('lash_density', 'medium', 'Medium', 'Density')],
  details: _lashDetails,
  detail: detail,
);

Map<String, Object?> _frame([bool detail = false]) => _product(
  'doha-round',
  'Doha Round',
  'glasses',
  _frameSkus,
  attributes: [_attr('frame_shape', 'round', 'Round', 'Shape')],
  highlights: ['frame_shape'],
  details: _frameDetails,
  detail: detail,
);

/// The lens catalogue plus a lash style and a frame.
Map<String, Object> _routes() {
  final lenses = catalogue();
  final list = lenses['/api/v1/store/products']! as Map;
  return {
    ...shop(),
    ...lenses,
    '/api/v1/store/products': {
      'count': 3,
      'results': [...list['results'] as List, _lash(), _frame()],
    },
    '/api/v1/store/products/wispy-volume': _lash(true),
    '/api/v1/store/products/doha-round': _frame(true),
    '/api/v1/store/cart/items': {'lines': <Object>[]},
  };
}

/// Scrolls the page until [f] is in the middle (clear of the bars), then taps it.
Future<void> _tap(WidgetTester tester, Finder f) async {
  Scrollable.ensureVisible(tester.element(f), alignment: .5);
  await tester.pumpAndSettle();
  await tester.tap(f);
  await tester.pumpAndSettle();
}

Finder _chip(String label) => find.widgetWithText(ChoiceChip, label);

Map _added(List<http.Request> seen) =>
    jsonDecode(seen.lastWhere((r) => r.url.path == '/api/v1/store/cart/items' && r.method == 'POST').body) as Map;

void main() {
  tearDown(Get.reset);

  testWidgets('a lens product keeps its power picker and "Choose your power"', (tester) async {
    fakePlatform();
    await boot(tester, _routes());
    AppRoutes.openProduct('diamond-silver-mist');
    await tester.pumpAndSettle();
    expect(find.byType(PowerPicker), findsOneWidget);
    expect(find.byType(ItemPicker), findsNothing);
    expect(find.widgetWithText(FilledButton, 'Choose your power'), findsOneWidget);
  });

  testWidgets('a lash style is picked by curl and length; its lone pack is chosen for the shopper', (tester) async {
    fakePlatform();
    final seen = <http.Request>[];
    await boot(tester, _routes(), seen);
    AppRoutes.openProduct('wispy-volume');
    await tester.pumpAndSettle();
    expect(find.byType(PowerPicker), findsNothing);
    // Its fullness is one of the facts, with its steps.
    expect(find.textContaining('Medium'), findsOneWidget);
    expect(find.byType(ItemDensity), findsOneWidget);
    // The only pack made: already chosen, no buttons for it ("5" isn't made at all).
    expect(find.textContaining('1 pair'), findsOneWidget);
    expect(_chip('5 pairs'), findsNothing);
    expect(find.text('Choose curl'), findsOneWidget);
    await _tap(tester, _chip('D'));
    // D comes in 12 mm only: 10 mm is struck through, not made with D.
    final ten = tester.widget<Text>(find.descendant(of: _chip('10 mm'), matching: find.text('10 mm')));
    expect(ten.style?.decoration, TextDecoration.lineThrough);
    await _tap(tester, _chip('C'));
    expect(find.text('Choose length'), findsOneWidget);
    await _tap(tester, _chip('12 mm'));
    await tester.tap(find.text('Add to bag'));
    await tester.pumpAndSettle();
    expect(_added(seen)['items'], [
      {'sku_code': 'LS-C12', 'quantity': 1},
    ]);
  });

  testWidgets('a choice no item has doesn\'t block buying; there are never more in the bag than are left', (
    tester,
  ) async {
    fakePlatform();
    await boot(tester, {
      ..._routes(),
      '/api/v1/store/products/solo-lash': _product(
        'solo-lash',
        'Solo Lash',
        'lashes',
        [
          _sku('SL-C12', 'C · 12 mm · 1 pair', {'lash_curl': 'C', 'lash_length': '12', 'lash_pack': '1'}, 2),
        ],
        details: [
          ..._lashDetails,
          _detail('lash_band', 'Band', [('cotton', 'Cotton')]),
        ],
        detail: true,
      ),
    });
    AppRoutes.openProduct('solo-lash');
    await tester.pumpAndSettle();
    expect(find.text('Choose band'), findsNothing);
    expect(find.text('Add to bag'), findsOneWidget);
    final plus = find.descendant(of: find.byType(QtyStepper), matching: find.byIcon(AppIcons.plus));
    await _tap(tester, plus);
    await _tap(tester, plus);
    // It stops at the two there are, and says so by the price.
    expect(find.descendant(of: find.byType(QtyStepper), matching: find.text('2')), findsOneWidget);
    expect(find.text('Only 2 left'), findsOneWidget);
    expect(find.widgetWithText(FilledButton, 'Add to bag'), findsOneWidget);
    expect(find.text('Out of stock'), findsNothing);
  });

  testWidgets('a frame: sizes in order, and Find my size picks the nearest to the shopper\'s pair', (tester) async {
    fakePlatform();
    final seen = <http.Request>[];
    // Reminders are on for the shop (an interval and a way to send them): only the frame's category says no.
    await boot(tester, {
      ..._routes(),
      '/api/v1/store/app-config': {
        'min_app_versions': {'ios': '1.0.0', 'android': '1.0.0'},
        'reorder_intervals': [30],
        'message_channels': ['email'],
      },
    }, seen);
    AppRoutes.openProduct('diamond-silver-mist');
    await tester.pumpAndSettle();
    expect(find.text('Reorder reminder', skipOffstage: false), findsOneWidget);
    Get.back();
    await tester.pumpAndSettle();
    AppRoutes.openProduct('doha-round');
    await tester.pumpAndSettle();
    expect(find.textContaining('Round'), findsWidgets); // over its name: its highlights
    expect(tester.getTopLeft(_chip('49-18-140')).dx < tester.getTopLeft(_chip('52-19-145')).dx, isTrue);
    await _tap(tester, find.text('Find my size'));
    final boxes = find.byType(TextField);
    for (final (i, n) in ['51', '19', '146'].indexed) {
      Scrollable.ensureVisible(tester.element(boxes.at(i)), alignment: .5);
      await tester.pumpAndSettle();
      await tester.enterText(boxes.at(i), n);
      await tester.pumpAndSettle();
    }
    expect(find.text('52-19-145 is the closest to your pair.'), findsOneWidget);
    // Frames can't be subscribed to (their category says so): no reminder offered.
    expect(find.text('Reorder reminder', skipOffstage: false), findsNothing);
    await tester.tap(find.text('Add to bag'));
    await tester.pumpAndSettle();
    expect(_added(seen)['items'], [
      {'sku_code': 'DR-52', 'quantity': 1},
    ]);
  });

  testWidgets('a frame made up with prescription lenses sends them with it', (tester) async {
    fakePlatform();
    FlutterSecureStorage.setMockInitialValues({'access': 'a', 'refresh': 'r'});
    final seen = <http.Request>[];
    await boot(tester, {
      ..._routes(),
      '/api/v1/store/me': {'first_name': 'Sara'},
      '/api/v1/store/me/prescriptions': [
        {'id': 5, 'profile_name': 'Mine', 'right_sphere': '-1.00', 'left_sphere': '-1.25', 'pd': '62.0'},
      ],
      '/api/v1/store/products/doha-round/lenses': {
        'prescription_ready': true,
        'uses': ['distance', 'reading'],
        'prescription_problem': '',
        'packages': [
          {
            'id': 3,
            'package_name': 'Clear',
            'description': '',
            'lens_index': '1.6',
            'price': '200.000',
            'days_to_make': 5,
            'included': <Object>[],
            'extras': [
              {'id': 7, 'extra_name': 'Blue light', 'description': '', 'extra_group': 'coating', 'price': '50.000'},
            ],
            'problem': '',
            'suggested': true,
          },
        ],
      },
    }, seen);
    // Signed in: the bag reloads for the account in real time, before the page is used.
    await tester.runAsync(() async {
      await AuthService.to.loadMe();
      await Future<void>.delayed(const Duration(milliseconds: 100));
    });
    AppRoutes.openProduct('doha-round');
    await tester.pumpAndSettle();
    await _tap(tester, _chip('52-19-145'));
    await _tap(tester, find.text('With my prescription'));
    expect(find.text('Add your prescription'), findsOneWidget); // the bar: what's left
    await _tap(tester, find.text('Mine'));
    await _tap(tester, find.textContaining('Clear'));
    await _tap(tester, find.text('Blue light'));
    expect(find.text('QAR\u00a0640'), findsOneWidget); // frame 390 + lenses 200 + blue light 50
    await tester.tap(find.text('Add to bag'));
    await tester.pumpAndSettle();
    expect(_added(seen)['items'], [
      {
        'sku_code': 'DR-52',
        'quantity': 1,
        'lenses': {
          'use': 'distance',
          'package_id': 3,
          'extra_ids': [7],
          'prescription_id': 5,
        },
      },
    ]);
  });

  testWidgets('a product whose category is switched off says so and shows what else sells', (tester) async {
    fakePlatform();
    final seen = <http.Request>[];
    final routes = _routes();
    // The API's answer for a product whose category staff switched off; the rest as the fake API answers.
    final off = MockClient(
      (req) async => http.Response(
        jsonEncode({
          'error': {'code': 'category_off', 'message': "We're not selling Glasses right now."},
        }),
        404,
        headers: {'content-type': 'application/json'},
      ),
    );
    final api = fakeApi(routes, seen);
    await boot(
      tester,
      routes,
      seen,
      MockClient(
        (req) => (req.url.path == '/api/v1/store/products/doha-round' ? off : api)
            .send(http.Request(req.method, req.url)..bodyBytes = req.bodyBytes)
            .then(http.Response.fromStream),
      ),
    );
    AppRoutes.openProduct('doha-round');
    await tester.pumpAndSettle();
    expect(find.text("We're not selling Glasses right now."), findsOneWidget);
    expect(find.text('Try again'), findsNothing);
    await tester.drag(find.byType(ListView), const Offset(0, -800));
    await tester.pumpAndSettle();
    expect(find.byType(ProductCard), findsNWidgets(3)); // what else sells, instead
    final counted = seen.where((r) => r.url.path == '/api/v1/store/events').map((r) => jsonDecode(r.body) as Map);
    expect(counted.any((e) => e['event'] == 'category_off' && e['product_slug'] == 'doha-round'), isTrue);
  });
}
