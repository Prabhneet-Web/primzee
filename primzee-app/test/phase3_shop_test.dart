import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/widgets/band_tabs.dart';
import 'package:primzee/widgets/bestsellers.dart';
import 'package:primzee/widgets/lens_art.dart';
import 'package:primzee/widgets/looks_row.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/product_card.dart';
import 'package:primzee/widgets/rich_words.dart';

import 'harness.dart';

/// Phase 3: the shop, home and cards once the shop sells more than Lenses, and Lenses alone as they always were.
void main() {
  tearDown(Get.reset);

  Map<String, Object> attr(String code, String value, String label) => {
    'attribute_code': code,
    'attribute_name': code,
    'value': value,
    'value_label': label,
    'color_hex': '',
  };
  Map<String, Object?> sku(String code, Map<String, String> specs) => {
    'sku_code': code,
    'price_amount': '129.000',
    'compare_at_amount': null,
    'currency_code': 'QAR',
    'quantity_available': 5,
    'attributes': specs,
  };
  // A lens with powers 0 and −1; Doha Round (one frame size, a packshot) and Luna Cat (two sizes).
  Map<String, Object?> product(String slug, String kind, List<Map<String, Object?>> skus, [bool detail = false]) => {
    'product_slug': slug,
    'product_name': {'silver-mist': 'Silver Mist', 'doha-round': 'Doha Round', 'luna-cat': 'Luna Cat'}[slug],
    'product_kind': kind,
    'brand_name': 'PRIMZEE',
    'price_from': '129.000',
    'compare_at_from': null,
    'in_stock': true,
    'highlights': kind == 'glasses' ? ['frame_shape', 'rim_type'] : <String>[],
    'attributes': kind == 'glasses'
        ? [attr('frame_shape', 'round', 'Round'), attr('rim_type', 'full', 'Full rim')]
        : [attr('replacement_schedule', 'daily', 'Daily')],
    'variants': [
      {
        'variant_code': '$slug-1',
        'variant_name': kind == 'lenses' ? 'Silver Gray' : 'Black',
        'color_hex': '#839298',
        'attributes': <Object>[],
        'in_stock': true,
        if (detail) 'skus': skus,
      },
    ],
    'media': [
      if (kind == 'glasses') ...[
        {'media_url': 'https://cdn.test/$slug-model.jpg', 'media_role': 'model'},
        {'media_url': 'https://cdn.test/$slug-pack.jpg', 'media_role': 'packshot'},
      ],
    ],
    if (detail) 'rating': {'average': null, 'count': 0},
  };
  final lens = [
    sku('LENS-0', {'lens_power': '0'}),
    sku('LENS-1', {'lens_power': '-1'}),
  ];
  final one = [sku('DOHA-52', {})];
  final two = [sku('LUNA-50', {}), sku('LUNA-52', {})];
  Map<String, Object> filter(String code, String name, String place, List<(String, String)> options) => {
    'attribute_code': code,
    'attribute_name': name,
    'data_type': 'text',
    'filter_place': place,
    'options': [
      for (final (value, label) in options) {'value': value, 'value_label': label, 'product_count': 1},
    ],
  };
  Map<String, Object> category(String slug, String name, String kind) => {
    'category_slug': slug,
    'category_name': name,
    'product_kind': kind,
    'description': '$name staff describe.',
    'image_url': 'https://cdn.test/$slug.jpg',
    'product_count': kind == 'lenses' ? 1 : 2,
  };

  /// The API, with each category's filters by `?category=` (the shared fake answers by path alone), and Lashes
  /// switched off.
  Map<String, Object> routes({bool several = true, List<String>? home}) => {
    ...shop(),
    if (home != null)
      '/api/v1/store/app-config': {
        'home_sections': home,
        'min_app_versions': {'ios': '1.0.0', 'android': '1.0.0'},
      },
    '/api/v1/store/categories': [
      category('coloured-lenses', 'Coloured Lenses', 'lenses'),
      if (several) category('glasses', 'Glasses', 'glasses'),
    ],
    '/api/v1/store/products': {
      'count': several ? 3 : 1,
      'results': [
        product('silver-mist', 'lenses', lens),
        if (several) ...[product('doha-round', 'glasses', one), product('luna-cat', 'glasses', two)],
      ],
    },
    '/api/v1/store/products/silver-mist': product('silver-mist', 'lenses', lens, true),
    '/api/v1/store/products/doha-round': product('doha-round', 'glasses', one, true),
    '/api/v1/store/products/luna-cat': product('luna-cat', 'glasses', two, true),
    '/api/v1/store/filters?coloured-lenses': {
      'attributes': [
        filter('color_family', 'Colour family', 'lead', [('gray', 'Gray')]),
      ],
      'price_min': '129.000',
      'price_max': '129.000',
    },
    '/api/v1/store/filters?glasses': {
      'attributes': [
        filter('frame_shape', 'Frame shape', 'lead', [('round', 'Round'), ('cat-eye', 'Cat-eye')]),
        filter('rim_type', 'Rim', 'main', [('full', 'Full rim'), ('half', 'Half rim')]),
        filter('material', 'Material', 'more', [('acetate', 'Acetate'), ('metal', 'Metal')]),
      ],
      'price_min': '129.000',
      'price_max': '129.000',
    },
    '/api/v1/store/banners': <Object>[],
    '/api/v1/store/cart': {'lines': <Object>[], 'item_count': 0, 'subtotal': '0', 'total': '0'},
    '/api/v1/store/cart/items': <String, Object>{},
  };

  MockClient api(Map<String, Object> routes, List<http.Request> seen) => MockClient((req) async {
    seen.add(req);
    if (req.url.path == '/api/v1/store/filters' && req.url.queryParameters['category'] == 'lashes') {
      return http.Response.bytes(
        utf8.encode(
          jsonEncode({
            'error': {'code': 'category_off', 'message': 'Lashes are resting for now.'},
          }),
        ),
        404,
      );
    }
    final key = req.url.path == '/api/v1/store/filters'
        ? '${req.url.path}?${req.url.queryParameters['category']}'
        : req.url.path;
    // A fresh copy: a request that went through one client can't be sent through another.
    final copy = http.Request(req.method, req.url)
      ..headers.addAll(req.headers)
      ..bodyBytes = req.bodyBytes;
    return http.Response.fromStream(await fakeApi({...routes, req.url.path: ?routes[key]}).send(copy));
  });

  Future<List<http.Request>> start(WidgetTester tester, Map<String, Object> routes) async {
    fakePlatform();
    final seen = <http.Request>[];
    await boot(tester, routes, null, api(routes, seen));
    return seen;
  }

  testWidgets('Lenses only: no category pills, and the shop keeps its colour family row', (tester) async {
    await start(tester, routes(several: false, home: ['hero', 'categories', 'bestsellers']));
    expect(find.text('SHOP BY CATEGORY'), findsNothing);
    expect(find.text('Choose what the picture shows'), findsNothing);
    MainNavigationController.to.tab.value = MainNavigationController.shop;
    await tester.pumpAndSettle();
    expect(find.text('Glasses'), findsNothing);
    expect(find.byType(LooksRow), findsNothing);
    expect(find.widgetWithText(ChoiceChip, 'Gray'), findsOneWidget);
    MainNavigationController.to.tab.value = MainNavigationController.tryOn;
    await tester.pumpAndSettle();
    expect(find.text(plain(t('home.tryTitle')), findRichText: true), findsOneWidget);
    expect(find.byType(BandTabs), findsNothing);
  });

  testWidgets('Try on tab, several: words for everything, one category at a time, a frame by its own photo', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 1400); // tall, so the whole tab is built
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final several = routes();
    for (final p in (several['/api/v1/store/products']! as Map)['results'] as List<Map<String, Object?>>) {
      (p['variants']! as List<Map<String, Object>>).first['vto_available'] = true;
    }
    await start(tester, several);
    MainNavigationController.to.tab.value = MainNavigationController.tryOn;
    await tester.pumpAndSettle();
    expect(find.text(plain(t('home.tryTitleAny')), findRichText: true), findsOneWidget);
    expect(find.byType(LensArt), findsOneWidget); // opens on the lens, as the camera does
    expect(find.text('Silver Gray'), findsOneWidget);
    final photos = find.byWidgetPredicate((w) => w is NetImage && w.url.endsWith('-pack.jpg'));
    expect(photos, findsNothing);

    await tester.tap(find.descendant(of: find.byType(BandTabs), matching: find.text('Glasses')));
    await tester.pumpAndSettle();
    expect(find.byType(LensArt), findsNothing);
    expect(find.text('Doha Round'), findsOneWidget);
    expect(photos, findsNWidgets(3)); // the chosen frame large, and both to pick from
    await tester.tap(find.bySemanticsLabel('Luna Cat'));
    await tester.pumpAndSettle();
    expect(find.text('Luna Cat'), findsOneWidget);
  });

  testWidgets('Several: pills, the glasses lead row filters by its attribute, Filters come from the API', (
    tester,
  ) async {
    final seen = await start(tester, routes());
    AppRoutes.openShop('glasses');
    await tester.pumpAndSettle();
    final pill = tester.widget<ChoiceChip>(find.widgetWithText(ChoiceChip, 'Glasses'));
    expect(pill.selected, isTrue);
    expect(find.widgetWithText(ChoiceChip, 'Coloured Lenses'), findsOneWidget);
    expect(find.text('Gray'), findsNothing); // Lenses' families stay on Lenses

    await tester.tap(find.descendant(of: find.byType(LooksRow), matching: find.text('Round')));
    await tester.pumpAndSettle();
    final asked = seen.lastWhere((r) => r.url.path == '/api/v1/store/products').url.queryParameters;
    expect(asked['category'], 'glasses');
    expect(asked['attributes[frame_shape]'], 'round');

    await tester.tap(find.text('Filters'));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(ChoiceChip, 'Full rim'), findsOneWidget);
    expect(find.text('More filters'), findsOneWidget);
    expect(find.widgetWithText(ChoiceChip, 'Acetate'), findsOneWidget);
  });

  testWidgets('An address with a lead choice opens it picked; a switched-off category says so', (tester) async {
    final seen = await start(tester, routes());
    AppRoutes.openLink('/en/shop/glasses/round');
    await tester.pumpAndSettle();
    expect(
      seen.lastWhere((r) => r.url.path == '/api/v1/store/products').url.queryParameters['attributes[frame_shape]'],
      'round',
    );
    AppRoutes.openShop('lashes');
    await tester.pumpAndSettle();
    expect(find.text('Lashes are resting for now.'), findsOneWidget);
    expect(
      seen.any((r) => r.url.path == '/api/v1/store/events' && jsonDecode(r.body)['category_slug'] == 'lashes'),
      isTrue,
    );
  });

  testWidgets('A category the shop\'s list doesn\'t have yet opens, instead of "not found"', (tester) async {
    final seen = await start(tester, {
      ...routes(),
      '/api/v1/store/categories': [category('coloured-lenses', 'Coloured Lenses', 'lenses')],
    });
    AppRoutes.openLink('/en/shop/glasses/round');
    await tester.pumpAndSettle();
    final asked = seen.lastWhere((r) => r.url.path == '/api/v1/store/products').url.queryParameters;
    expect(asked['category'], 'glasses');
    expect(asked['attributes[frame_shape]'], 'round');
    expect(find.text(plain(t('notFound.title'))), findsNothing);
  });

  testWidgets("A colour family: each card starts on a shade of it, not its collection's first", (tester) async {
    Map<String, Object> shade(String code, String family) => {
      'variant_code': code,
      'variant_name': code,
      'color_hex': '#839298',
      'attributes': [attr('color_family', family, family)],
      'in_stock': true,
    };
    await start(tester, {
      ...routes(several: false),
      '/api/v1/store/products': {
        'count': 1,
        'results': [
          {
            ...product('silver-mist', 'lenses', lens),
            'variants': [shade('Amethyst', 'violet'), shade('Icy Gray', 'gray')],
          },
        ],
      },
    });
    AppRoutes.openLink('/en/shop/gray');
    await tester.pumpAndSettle();
    expect(tester.widgetList<ProductCard>(find.byType(ProductCard)).map((c) => c.shade), contains('Icy Gray'));
  });

  testWidgets('A glasses card shows its packshot whole and its highlights', (tester) async {
    await start(tester, routes());
    AppRoutes.openShop('glasses');
    await tester.pumpAndSettle();
    final card = find.ancestor(of: find.text('Doha Round'), matching: find.byType(ProductCard));
    final photo = tester.widget<NetImage>(find.descendant(of: card, matching: find.byType(NetImage)).first);
    expect(photo.url, 'https://cdn.test/doha-round-pack.jpg');
    expect(photo.fit, BoxFit.contain);
    expect(find.descendant(of: card, matching: find.text('ROUND · FULL RIM')), findsOneWidget);
  });

  testWidgets('Quick add: a lens adds power 0, one frame size adds it, two sizes open the product', (tester) async {
    final seen = await start(tester, routes());
    AppRoutes.openShop('bestsellers');
    await tester.pumpAndSettle();
    List<String> added() => [
      for (final r in seen)
        if (r.url.path == '/api/v1/store/cart/items') ((jsonDecode(r.body) as Map)['items'] as List).first['sku_code'],
    ];

    Future<void> add(String name) async {
      await tester.ensureVisible(find.byTooltip(name));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip(name));
      await tester.pumpAndSettle();
    }

    await add('Add PRIMZEE Silver Mist in Silver Gray to bag');
    expect(added(), ['LENS-0']);
    await add('Add PRIMZEE Doha Round to bag');
    expect(added(), ['LENS-0', 'DOHA-52']);
    await add('Add PRIMZEE Luna Cat to bag');
    expect(added(), hasLength(2));
    expect(Get.currentRoute, AppRoutes.product);
  });

  testWidgets('Home: category tiles, bestseller tabs and hero acts once the shop sells several', (tester) async {
    await start(tester, routes(home: ['categories', 'bestsellers']));
    expect(find.text('SHOP BY CATEGORY'), findsOneWidget);
    expect(find.bySemanticsLabel('Glasses'), findsWidgets);

    await tester.ensureVisible(find.byType(Bestsellers));
    await tester.pumpAndSettle();
    final tabs = find.descendant(of: find.byType(Bestsellers), matching: find.byType(ChoiceChip));
    expect(
      [for (final c in tester.widgetList<ChoiceChip>(tabs)) (c.label as Text).data],
      ['All', 'Coloured Lenses', 'Glasses'],
    );
    await tester.tap(find.descendant(of: tabs, matching: find.text('Glasses')));
    await tester.pumpAndSettle();
    expect(find.descendant(of: find.byType(Bestsellers), matching: find.text('Silver Mist')), findsNothing);
    expect(find.descendant(of: find.byType(Bestsellers), matching: find.text('Doha Round')), findsOneWidget);
  });

  testWidgets('Hero: one act per category, Lenses first', (tester) async {
    await start(tester, routes(home: ['hero']));
    expect(find.text('Coloured Lenses'), findsOneWidget);
    await tester.tap(find.text('Glasses'));
    await tester.pumpAndSettle();
    expect(find.textContaining('frame', findRichText: true), findsWidgets);
    expect(find.text('Glasses staff describe.'), findsOneWidget);
  });
}
