import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:webview_flutter_platform_interface/webview_flutter_platform_interface.dart';

import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/widgets/ink_tabs.dart';
import 'package:primzee/widgets/bestsellers.dart';
import 'package:primzee/widgets/feedback.dart';
import 'package:primzee/widgets/home_hero.dart';
import 'package:primzee/widgets/lens_art.dart';
import 'package:primzee/widgets/looks_row.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/placed_photo.dart';
import 'package:primzee/widgets/product_card.dart';
import 'package:primzee/widgets/rich_words.dart';

import 'harness.dart';

/// Stands in for the phone's WebView: all of it is the try-on's "Add to cart".
class FakeWeb extends WebViewPlatform {
  @override
  createPlatformWebViewController(params) => FakeWebController(params);
  @override
  createPlatformNavigationDelegate(params) => FakeDelegate(params);
  @override
  createPlatformWebViewWidget(params) => FakeWidget(params);
}

late void Function(JavaScriptMessage) fromTryOn;
late void Function(String) loaded; // else its loader turns for ever

class FakeWebController extends PlatformWebViewController {
  FakeWebController(super.params) : super.implementation();
  @override
  Future<void> addJavaScriptChannel(params) async => fromTryOn = params.onMessageReceived;
  @override
  Future<void> setPlatformNavigationDelegate(handler) async {}
  @override
  Future<void> setBackgroundColor(color) async {}
  @override
  Future<void> setJavaScriptMode(mode) async {}
  @override
  Future<void> setOnPlatformPermissionRequest(onRequest) async {}
  @override
  Future<void> loadRequest(params) async => loaded('');
}

class FakeDelegate extends PlatformNavigationDelegate {
  FakeDelegate(super.params) : super.implementation();
  @override
  Future<void> setOnNavigationRequest(callback) async {}
  @override
  Future<void> setOnPageFinished(callback) async => loaded = callback;
  @override
  Future<void> setOnWebResourceError(callback) async {}
}

class FakeWidget extends PlatformWebViewWidget {
  FakeWidget(super.params) : super.implementation();
  @override
  Widget build(BuildContext context) => GestureDetector(
    behavior: HitTestBehavior.opaque,
    child: const SizedBox.expand(),
    onTap: () =>
        fromTryOn(const JavaScriptMessage(message: '{"type":"vto:addToCart","sku":"doha-round-1","lens":"clear"}')),
  );
}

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
    expect(find.descendant(of: find.byType(LooksRow), matching: find.text('Gray')), findsOneWidget);
    MainNavigationController.to.tab.value = MainNavigationController.tryOn;
    await tester.pumpAndSettle();
    expect(find.text(plain(t('home.tryTitle')), findRichText: true), findsOneWidget);
    expect(find.byType(InkTabs), findsNothing);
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

    await tester.tap(find.descendant(of: find.byType(InkTabs), matching: find.text('Glasses')));
    await tester.pumpAndSettle();
    expect(find.byType(LensArt), findsNothing);
    expect(find.text('Doha Round'), findsOneWidget);
    expect(photos, findsNWidgets(2)); // both to pick from
    expect(find.byType(PlacedPhoto), findsOneWidget); // and large: somebody wearing the chosen one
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
    final tabs = tester.widget<InkTabs>(find.byType(InkTabs).first);
    expect(tabs.names, ['Coloured Lenses', 'Glasses', 'Bestsellers', 'Offers']);
    expect(tabs.selected, 1);
    expect(find.text('Gray'), findsNothing); // Lenses' families stay on Lenses

    await tester.tap(find.descendant(of: find.byType(LooksRow), matching: find.text('Round')));
    await tester.pumpAndSettle();
    final asked = seen.lastWhere((r) => r.url.path == '/api/v1/store/products').url.queryParameters;
    expect(asked['category'], 'glasses');
    expect(asked['attributes[frame_shape]'], 'round');

    await tester.tap(find.byTooltip('Filters'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(ChoiceChip, 'Full rim'));
    await tester.tap(find.text('More filters'));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(ChoiceChip, 'Acetate'), findsOneWidget);
    // Tried first: the list changes, once, on Show results.
    Iterable<Map<String, String>> lists() => seen
        .where((r) => r.url.path == '/api/v1/store/products' && r.url.queryParameters['page_size'] != '1')
        .map((r) => r.url.queryParameters);
    expect(lists().last, isNot(contains('attributes[rim_type]')));
    await tester.tap(find.textContaining('Show results'));
    await tester.pumpAndSettle();
    expect(lists().last, containsPair('attributes[rim_type]', 'full'));
    expect(lists().last, containsPair('attributes[frame_shape]', 'round'));
    // It's said over the list, with what takes it off.
    await tester.tap(find.text('Full rim'));
    await tester.pumpAndSettle();
    expect(lists().last, isNot(contains('attributes[rim_type]')));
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
    expect(find.descendant(of: card, matching: find.text('Round · Full rim')), findsOneWidget);
  });

  testWidgets('Quick add: a lens adds power 0, one frame size adds it, two sizes open the product', (tester) async {
    tester.view.physicalSize = const Size(402 * 3, 874 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final seen = await start(tester, routes());
    AppRoutes.openShop('bestsellers');
    await tester.pumpAndSettle();
    List<String> added() => [
      for (final r in seen)
        if (r.url.path == '/api/v1/store/cart/items') ((jsonDecode(r.body) as Map)['items'] as List).first['sku_code'],
    ];

    Future<void> add(String name) async {
      // In the middle: the toolbar stays over the top of the list.
      await Scrollable.ensureVisible(tester.element(find.byTooltip(name)), alignment: .5);
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip(name));
      await tester.pumpAndSettle();
      await tester.pump(const Duration(seconds: 6)); // the note over the foot of the list goes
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

  testWidgets('The try-on\'s Add to cart: one frame size goes in, two open at the size, a lens at its power', (
    tester,
  ) async {
    final all = routes();
    final seen = await start(tester, all);
    Iterable<http.Request> added() => seen.where((r) => r.url.path == '/api/v1/store/cart/items');
    Future<void> tried(String slug, {bool tinted = false}) async {
      final product = ShopService.to.products.firstWhere((p) => p.slug == slug);
      CartService.to.addOne(product, '$slug-1', fromTryOn: true, tinted: tinted);
      await tester.pumpAndSettle();
      await tester.pump(const Duration(milliseconds: 600)); // the try-on has slid away
    }

    await tried('doha-round');
    expect(added(), hasLength(1));
    expect(jsonDecode(added().single.body), containsPair('from_tryon', true));
    expect(find.text('Doha Round added to your bag'), findsOneWidget);
    expect(Get.currentRoute, isNot(AppRoutes.product));

    await tried('doha-round', tinted: true);
    expect(find.textContaining('The lens colour you tried isn\'t included.'), findsOneWidget);

    await tried('luna-cat');
    expect(added(), hasLength(2)); // not this one
    expect(Get.currentRoute, AppRoutes.product);
    expect(find.text('Choose the size to add Luna Cat to your bag.'), findsOneWidget);
    expect(CartService.to.triedTint, isNull);
    await tried('luna-cat', tinted: true);
    expect(CartService.to.triedTint, 'luna-cat-1'); // its page says so once the size is in the bag

    await tried('silver-mist');
    expect(added(), hasLength(2));
    expect(find.text('Choose your power to add Silver Gray to your bag.'), findsOneWidget);

    all['/api/v1/store/products/doha-round'] = product('doha-round', 'glasses', [
      {...one.single, 'quantity_available': 0},
    ], true);
    await tried('doha-round');
    expect(added(), hasLength(2));
    expect(find.text('Doha Round · Out of stock'), findsOneWidget);
  });

  // Found 2026-12-24: sliding away, the try-on takes no taps, so a double tap's second one fell on "Add to bag" behind it.
  testWidgets('The try-on over a product page: a double tap adds one, and closing it twice stays on the page', (
    tester,
  ) async {
    WebViewPlatform.instance = FakeWeb();
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final seen = await start(tester, routes());
    Iterable<http.Request> added() => seen.where((r) => r.url.path == '/api/v1/store/cart/items');
    AppRoutes.openProduct('doha-round', shade: 'doha-round-1');
    await tester.pumpAndSettle();
    final button = tester.getCenter(find.text('Add to bag'));

    // On the try-on still, and at both ends of its slide.
    for (final (n, gap) in [200, 400, 640].indexed) {
      Get.toNamed(AppRoutes.tryOn, arguments: 'doha-round-1');
      await tester.pumpAndSettle();
      await tester.tapAt(button);
      for (var i = 0; i < gap; i += 20) {
        await tester.pump(const Duration(milliseconds: 20));
      }
      await tester.tapAt(button);
      await tester.pump(const Duration(milliseconds: 800));
      await tester.pumpAndSettle();
      expect(added(), hasLength(n + 1), reason: '$gap ms');
      expect(Get.currentRoute, AppRoutes.product);
      // The note with a button goes by itself too.
      expect(find.text('Doha Round added to your bag'), findsOneWidget);
      await tester.pump(const Duration(seconds: 6));
      await tester.pumpAndSettle();
      expect(find.text('Doha Round added to your bag'), findsNothing);
    }
    // From then on its own Add to bag works. With a screen reader the note stays: its button has to be found first.
    tester.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(
      accessibleNavigation: true,
    );
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    await tester.tapAt(button);
    await tester.pumpAndSettle();
    expect(added(), hasLength(4));
    await tester.pump(const Duration(seconds: 6));
    await tester.pumpAndSettle();
    expect(find.text('Doha Round added to your bag'), findsOneWidget);
    tester.platformDispatcher.clearAccessibilityFeaturesTestValue();
    rootMessengerKey.currentState!.clearSnackBars();
    await tester.pumpAndSettle();

    Get.toNamed(AppRoutes.tryOn, arguments: 'doha-round-1');
    await tester.pumpAndSettle();
    await tester.tapAt(button);
    await tester.pump(const Duration(milliseconds: 200));
    fromTryOn(const JavaScriptMessage(message: '{"type":"vto:close"}'));
    fromTryOn(const JavaScriptMessage(message: '{"type":"vto:close"}'));
    await tester.pump(const Duration(milliseconds: 800));
    await tester.pumpAndSettle();
    expect(added(), hasLength(5));
    expect(Get.currentRoute, AppRoutes.product);
  });

  testWidgets('Home: category tiles, bestseller tabs and hero acts once the shop sells several', (tester) async {
    await start(tester, routes(home: ['categories', 'bestsellers']));
    expect(find.text('SHOP BY CATEGORY'), findsOneWidget);
    expect(find.bySemanticsLabel('Glasses'), findsWidgets);

    await tester.ensureVisible(find.byType(Bestsellers));
    await tester.pumpAndSettle();
    final tabs = find.descendant(of: find.byType(Bestsellers), matching: find.byType(InkTabs));
    expect(tester.widget<InkTabs>(tabs).names, ['All', 'Coloured Lenses', 'Glasses']);
    await tester.tap(find.descendant(of: tabs, matching: find.text('Glasses')));
    await tester.pumpAndSettle();
    expect(find.descendant(of: find.byType(Bestsellers), matching: find.text('Silver Mist')), findsNothing);
    expect(find.descendant(of: find.byType(Bestsellers), matching: find.text('Doha Round')), findsOneWidget);
  });

  // What it shows once there are photos: test/home_look_test.dart.
  testWidgets('Hero: with nobody photographed yet, the headline names every kind of thing sold', (tester) async {
    final bare = routes(home: ['hero']);
    for (final p in (bare['/api/v1/store/products']! as Map)['results'] as List<Map<String, Object?>>) {
      p['media'] = <Object>[];
    }
    await start(tester, bare);
    final headline = find.textContaining('shade or frame', findRichText: true);
    expect(find.descendant(of: find.byType(HomeHero), matching: headline), findsOneWidget);
  });
}
