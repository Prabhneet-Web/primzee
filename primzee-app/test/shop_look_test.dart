import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/presentation/product/model/media.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/presentation/shop/controller/shop_controller.dart';
import 'package:primzee/presentation/shop/screen/shop_screen.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/card_place.dart';
import 'package:primzee/utils/card_says.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/photo_points.dart';
import 'package:primzee/utils/rhythm.dart';
import 'package:primzee/widgets/bag_button.dart';
import 'package:primzee/widgets/gaze.dart';
import 'package:primzee/widgets/ink_tabs.dart';
import 'package:primzee/widgets/product_card.dart';
import 'package:primzee/widgets/shop_toolbar.dart';

import 'harness.dart';

/// The shop as the website's (2026-12-27): the Shop tab's gazes, the band, the toolbar, the rhythm of the list, the
/// cards, search and the Filters sheet that is tried first.
void main() {
  tearDown(Get.reset);

  Map<String, Object?> frame(int i, {String? was, String name = 'Frame', String badge = ''}) => {
    'product_slug': 'frame-$i',
    'product_name': '$name $i',
    'product_kind': 'glasses',
    'brand_name': 'PRIMZEE',
    'price_from': '${100 + i}.000',
    'compare_at_from': was,
    'in_stock': true,
    'highlights': ['frame_shape'],
    'attributes': [
      {'attribute_code': 'frame_shape', 'attribute_name': 'Shape', 'value': 'round', 'value_label': 'Round'},
      if (badge.isNotEmpty)
        {'attribute_code': 'merch_badge', 'attribute_name': 'Badge', 'value': 'new', 'value_label': badge},
    ],
    'variants': [
      for (var v = 0; v <= i % 6; v++)
        {'variant_code': 'frame-$i-$v', 'variant_name': 'Colour $v', 'color_hex': '#839298', 'in_stock': true},
    ],
    // So the toolbar has all it can have, with "On the face" on it.
    'media': [
      for (final role in ['packshot', 'model']) {'media_url': 'https://cdn.test/$role.jpg', 'media_role': role},
    ],
  };

  group('The rhythm of a list', () {
    test('a full page of 24 has four large cards, and every row is full', () {
      expect(largeCards(24, 2), {6, 11, 18, 23});
    });
    test('any number, on a phone or a tablet, fills every row but one lone card', () {
      expect(largeCards(1, 2), isEmpty);
      for (final columns in [2, 3]) {
        for (var n = 2; n <= shopPage * 2 + 5; n++) {
          final rows = rowsOf(n, columns, large: true);
          expect(rows.expand((r) => r).map((c) => c.at), List.generate(n, (i) => i), reason: '$n in $columns');
          if (n % shopPage == 1) continue; // its last page is one lone card
          for (final row in rows) {
            expect(row.fold(0, (sum, c) => sum + (c.large ? 2 : 1)), columns, reason: '$n in $columns');
          }
        }
      }
    });
    test('elsewhere every card has one size', () {
      expect(rowsOf(5, 2).map((r) => r.length), [2, 2, 1]);
      expect(rowsOf(5, 2).expand((r) => r).any((c) => c.large), isFalse);
    });
  });

  testWidgets('A card says what tells it apart: the brand among several, a label few have', (tester) async {
    fakePlatform();
    await boot(tester, shop());
    List<Product> products(List<Map<String, Object?>> rows) => [for (final p in rows) Product.sellable(p)!];
    expect(
      saysOf(products([for (var i = 0; i < 4; i++) frame(i, badge: 'New')])).map((s) => s.flag),
      everyElement(null),
    );
    final few = saysOf(products([frame(0, was: '150.000'), frame(1), frame(2, badge: 'New'), frame(3)]));
    expect(few.map((s) => s.flag), [
      t('common.save', {'amount': money(50)}),
      null,
      'New',
      null,
    ]);
    expect(few.map((s) => s.brand), everyElement(isFalse)); // the shop's own needs no name
    expect(
      saysOf(
        products([
          {...frame(0), 'brand_name': 'Freshlook'},
        ]),
      ).single.brand,
      isTrue,
    );
  });

  testWidgets('Eyes stand on one line at one size, and no edge of a photo shows', (tester) async {
    await tester.runAsync(PhotoPoints.load);
    const line = .385, ratio = 1.08;
    for (final kind in ['lenses', 'glasses', 'lashes']) {
      final photo = Media.fromJson({'media_url': 'https://cdn.test/somebody.jpg', 'media_role': 'model'});
      final place = cardPlace(photo, kind, line)!;
      final tall = kind == 'glasses' ? .914 : 1.0;
      final left = .5 - place.at.dx * place.width, top = line - place.at.dy * place.width * tall;
      expect(left, lessThanOrEqualTo(.001), reason: kind);
      expect(left + place.width, greaterThanOrEqualTo(.999), reason: kind);
      expect(top, lessThanOrEqualTo(.001), reason: kind);
      expect(top + place.width * tall, greaterThanOrEqualTo(1 / ratio), reason: kind);
    }
    expect(cardPlace(Media.fromJson({'media_url': 'x.jpg', 'media_role': 'packshot'}), 'glasses', line), isNull);
  });

  Map<String, Object> category(String slug, String name, String kind, int count) => {
    'category_slug': slug,
    'category_name': name,
    'product_kind': kind,
    'image_url': '',
    'product_count': count,
  };

  /// A shop with lenses and [n] frames (or these [rows]), whose list answers page by page as the API does, unless it is
  /// [offline].
  Future<List<http.Request>> open(
    WidgetTester tester, {
    int n = 30,
    List<Map<String, Object?>>? rows,
    bool Function()? offline,
    bool several = true,
    Size phone = const Size(402, 874),
    double text = 1,
    String lang = 'en',
    String name = 'Frame',
    String shelf = 'Glasses',
  }) async {
    fakePlatform();
    tester.view.physicalSize = phone * 3;
    tester.view.devicePixelRatio = 3;
    tester.view.padding = const FakeViewPadding(top: 62 * 3, bottom: 34 * 3);
    tester.platformDispatcher.textScaleFactorTestValue = text;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    final all = rows ?? [for (var i = 0; i < n; i++) frame(i, name: name)], seen = <http.Request>[];
    final routes = {
      ...shop(),
      '/api/v1/store/app-config': {
        ...shop()['/api/v1/store/app-config']! as Map<String, Object>,
        'header_links': [
          {'href': '/shop', 'en': 'All shades', 'ar': 'كل الدرجات'},
          {'href': '/shop/bestsellers', 'en': 'Bestsellers', 'ar': 'الأكثر مبيعًا'},
          {'href': '/gift-cards', 'en': 'Gift cards', 'ar': 'بطاقات الهدايا'},
          {'href': '/shop/offers', 'en': 'Sale', 'ar': ''},
        ],
      },
      '/api/v1/store/categories': [
        category('coloured-lenses', 'Coloured Lenses', 'lenses', 8),
        if (several) ...[category('glasses', shelf, 'glasses', n), category('eyelashes', 'Eyelashes', 'lashes', 12)],
      ],
      '/api/v1/store/filters': {
        'attributes': [
          {
            'attribute_code': 'frame_shape',
            'attribute_name': 'Frame shape',
            'data_type': 'text',
            'filter_place': 'lead',
            'options': [
              {'value': 'round', 'value_label': 'Round', 'product_count': 3},
              {'value': 'cat-eye', 'value_label': 'Cat-eye', 'product_count': 3},
            ],
          },
        ],
        'price_min': '100.000',
        'price_max': '200.000',
      },
      '/api/v1/store/banners': <Object>[],
    };
    final client = MockClient((req) async {
      if (req.url.path != '/api/v1/store/products') {
        return http.Response.fromStream(
          await fakeApi(routes, seen).send(http.Request(req.method, req.url)..bodyBytes = req.bodyBytes),
        );
      }
      seen.add(req);
      if (offline?.call() ?? false) throw http.ClientException('offline');
      final q = req.url.queryParameters, size = int.parse(q['page_size'] ?? '100'), page = int.parse(q['page'] ?? '1');
      final found = q['q'] == null ? all : all.where((p) => '${p['product_name']}'.contains(q['q']!)).toList();
      return http.Response.bytes(
        utf8.encode(jsonEncode({'count': found.length, 'results': found.skip((page - 1) * size).take(size).toList()})),
        200,
        headers: {'content-type': 'application/json'},
      );
    });
    await boot(tester, routes, null, client);
    if (lang != 'en') {
      await tester.runAsync(() async {
        await WordsService.to.use(lang);
        await Future<void>.delayed(const Duration(milliseconds: 200)); // everything asked again in it has answered
      });
    }
    await tester.pumpAndSettle();
    return seen;
  }

  Future<void> shopTab(WidgetTester tester) async {
    MainNavigationController.to.tab.value = MainNavigationController.shop;
    await tester.pumpAndSettle();
  }

  testWidgets('The Shop tab: one gaze a category, then the menu\'s other links; a gaze opens its list', (tester) async {
    await open(tester);
    await shopTab(tester);
    final gazes = tester.widgetList<Gaze>(find.byType(Gaze)).toList();
    expect(gazes.map((g) => g.name), ['Coloured Lenses', 'Glasses', 'Eyelashes']);
    expect(gazes[1].note, startsWith('30 '));
    expect(find.text('Gift cards').hitTestable(), findsOneWidget); // in view without scrolling
    expect(find.text('All shades'), findsNothing); // the first row is that
    expect(tester.getRect(find.byType(Gaze).last).bottom, lessThan(tester.getRect(find.text('Gift cards')).top));
    expect(find.byType(ProductCard).hitTestable(), findsNothing);

    await tester.tap(find.text('Glasses').hitTestable());
    await tester.pumpAndSettle();
    expect(Get.currentRoute, startsWith(AppRoutes.shop));
    expect(tester.widget<InkTabs>(find.byType(InkTabs).hitTestable().first).selected, 1);
    // The first product is in reach, not pushed down by what's over it.
    expect(tester.getTopLeft(find.byType(ProductCard).first).dy, lessThanOrEqualTo(385));
    Get.back();
    await tester.pumpAndSettle();
    expect(find.byType(Gaze).hitTestable(), findsNWidgets(3));
  });

  testWidgets('While only Lenses sell, the Shop tab is their list; a second tap goes to its top', (tester) async {
    await open(tester, several: false);
    await shopTab(tester);
    expect(find.byType(Gaze), findsNothing);
    expect(find.byType(ProductCard).hitTestable(), findsWidgets);
    final page = Get.find<ShopController>(tag: ShopController.tabTag).page;
    page.jumpTo(900);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Shop').hitTestable().last);
    await tester.pumpAndSettle();
    expect(page.offset, 0);
  });

  testWidgets('Page by page: Show more adds the next ones, and says how many there are', (tester) async {
    final seen = await open(tester);
    AppRoutes.openShop('glasses');
    await tester.pumpAndSettle();
    final shop = _shop(tester);
    expect(shop.results, hasLength(24));
    await tester.scrollUntilVisible(find.text('24 of 30'), 600, scrollable: _page);
    await tester.tap(find.widgetWithText(OutlinedButton, 'Show more'));
    await tester.pumpAndSettle();
    expect(shop.results, hasLength(30));
    expect(shop.results.map((p) => p.slug).toSet(), hasLength(30));
    expect(seen.last.url.queryParameters['page'], '2');
    expect(find.text('Show more'), findsNothing);
    expect(find.byType(ShopToolbar).hitTestable(), findsOneWidget); // it stayed in reach all the way
  });

  testWidgets('Show more goes on where it was: past a product with no shade on sale, and after no answer', (
    tester,
  ) async {
    var offline = false;
    final seen = await open(
      tester,
      rows: [
        for (var i = 0; i < 60; i++) {...frame(i), if (i == 5 || i == 30) 'variants': <Object>[]},
      ],
      offline: () => offline,
    );
    AppRoutes.openShop('glasses');
    await tester.pumpAndSettle();
    final shop = _shop(tester);
    expect((shop.results.length, shop.count.value), (23, 59));
    await shop.more();
    await tester.pumpAndSettle();
    expect((shop.results.length, shop.count.value), (46, 58));

    offline = true;
    await tester.scrollUntilVisible(find.text('46 of 58'), 600, scrollable: _page);
    await tester.tap(find.widgetWithText(OutlinedButton, 'Show more'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text("We couldn't load this page."), findsOneWidget);
    expect(find.byType(ProductCard).hitTestable(), findsWidgets);
    offline = false;
    await tester.pumpAndSettle(const Duration(seconds: 5));
    await tester.tap(find.widgetWithText(OutlinedButton, 'Show more'));
    await tester.pumpAndSettle();
    expect(seen.last.url.queryParameters['page'], '3');
    expect(shop.results.map((p) => p.slug).toSet(), hasLength(58));
    expect(find.text('Show more'), findsNothing);
  });

  testWidgets('The shade she chose on a card is switched off meanwhile: the list stands', (tester) async {
    final rows = [for (var i = 0; i < 6; i++) frame(i)];
    await open(tester, rows: rows);
    AppRoutes.openShop('glasses');
    await tester.pumpAndSettle();
    await tester.tap(find.bySemanticsLabel('Colour 1').hitTestable().first); // the second frame's last one
    await tester.pumpAndSettle();
    rows[1] = {
      ...rows[1],
      'variants': [(rows[1]['variants']! as List).first],
    };
    await _shop(tester).load();
    await tester.pumpAndSettle();
    expect(find.byType(ProductCard).hitTestable(), findsWidgets);
  });

  testWidgets('In Arabic a menu link without Arabic words keeps its English ones', (tester) async {
    await open(tester, lang: 'ar');
    await shopTab(tester);
    expect(find.text('بطاقات الهدايا'), findsOneWidget);
    expect(find.text('Sale'), findsOneWidget);
  });

  testWidgets('From a list the bag is one tap away', (tester) async {
    await open(tester);
    AppRoutes.openShop('glasses');
    await tester.pumpAndSettle();
    await tester.tap(find.byType(BagButton).hitTestable());
    await tester.pumpAndSettle();
    expect(Get.currentRoute, AppRoutes.home);
    expect(MainNavigationController.to.tab.value, MainNavigationController.bag);
  });

  testWidgets('Cards of a row are one height, whatever is on them; a shade changes nothing around it', (tester) async {
    await open(tester, name: 'A rather long name for a frame that takes two lines');
    AppRoutes.openShop('glasses');
    await tester.pumpAndSettle();
    List<Rect> cards() => [
      for (final e in find.byType(ProductCard).evaluate()) tester.getRect(find.byWidget(e.widget)),
    ];
    final before = cards();
    expect(before[0].top, before[1].top);
    expect(before[0].bottom, before[1].bottom);
    await tester.tap(find.bySemanticsLabel('Colour 1').hitTestable().first);
    await tester.pumpAndSettle();
    expect(cards(), before);
  });

  testWidgets('Search is its own page: it finds as she types, and back closes it', (tester) async {
    final seen = await open(tester);
    await shopTab(tester);
    await tester.tap(find.byType(TextField).hitTestable());
    await tester.pumpAndSettle();
    final field = find.byWidgetPredicate((w) => w is TextField && w.autofocus);
    await tester.enterText(field, 'Frame 29');
    await tester.pump(const Duration(milliseconds: 500));
    await tester.pumpAndSettle();
    expect(seen.lastWhere((r) => r.url.path == '/api/v1/store/products').url.queryParameters['q'], 'Frame 29');
    expect(find.text('Frame 29').hitTestable(), findsWidgets);
    Get.back();
    await tester.pumpAndSettle();
    expect(find.byType(Gaze).hitTestable(), findsNWidgets(3));
  });

  testWidgets('The Filters sheet counts what her choices give before the list changes', (tester) async {
    final seen = await open(tester);
    AppRoutes.openShop('bestsellers');
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Filters'));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(FilledButton, 'Show results (30)'), findsOneWidget);
    final list = seen.where((r) => r.url.queryParameters['page_size'] == '24').length;
    await tester.drag(find.byType(Slider), const Offset(-120, 0));
    await tester.pump(const Duration(milliseconds: 300));
    await tester.pumpAndSettle();
    expect(seen.last.url.queryParameters, containsPair('page_size', '1'));
    expect(seen.last.url.queryParameters.keys, contains('price_max'));
    expect(seen.where((r) => r.url.queryParameters['page_size'] == '24'), hasLength(list));
    await tester.tap(find.byType(FilledButton).hitTestable().last);
    await tester.pumpAndSettle();
    expect(_shop(tester).applied, hasLength(1));
  });

  // An overflow anywhere fails the test.
  for (final (width, text, lang) in [(320.0, 1.0, 'en'), (320.0, 1.3, 'ar'), (375.0, 1.3, 'en'), (402.0, 2.0, 'en')]) {
    testWidgets('$width wide, text ×$text, $lang: the tab, a list, its sheets, saved and compared all fit', (
      tester,
    ) async {
      await open(
        tester,
        phone: Size(width, 700),
        text: text,
        lang: lang,
        name: 'Limited collection Doha evening round',
        shelf: lang == 'ar' ? 'النظارات الطبية والشمسية' : 'Prescription eyeglasses',
      );
      await shopTab(tester);
      // No word is cut in two beside its eye.
      for (final gaze in tester.widgetList<Gaze>(find.byType(Gaze))) {
        final words = tester.renderObject<RenderParagraph>(
          find.descendant(of: find.text(gaze.name), matching: find.byType(RichText)),
        );
        expect(words.getMinIntrinsicWidth(double.infinity), lessThanOrEqualTo(words.size.width + .5));
      }
      AppRoutes.openShop('glasses');
      await tester.pumpAndSettle();
      expect(find.text(t('shop.showOn')), findsOneWidget);
      for (final sheet in [t('shop.filters'), '${t('shop.sortBy')}: ${t('shop.sort.featured')}']) {
        await tester.tap(find.byTooltip(sheet).hitTestable());
        await tester.pumpAndSettle();
        expect(tester.getTopLeft(find.byType(BottomSheet)).dy, greaterThan(62)); // clear of the phone's clock
        Get.back();
        await tester.pumpAndSettle();
      }
      await tester.drag(_page, const Offset(0, -900));
      await tester.pumpAndSettle();
      final shop = ShopService.to;
      shop.wish.addAll(['frame-1-0', 'frame-2-1']);
      Get.toNamed(AppRoutes.wishlist);
      await tester.pumpAndSettle();
      shop.toggleCompare('frame-1');
      await tester.pumpAndSettle();
      shop.toggleCompare('frame-2');
      await tester.pumpAndSettle();
      AppRoutes.openShop('search');
      await tester.pumpAndSettle();
    });
  }
}

/// The page on top's own scroll, not a row's on it.
Finder get _page =>
    find.byWidgetPredicate((w) => w is Scrollable && w.axisDirection == AxisDirection.down).hitTestable().first;

/// The shop page on top.
ShopController _shop(WidgetTester tester) =>
    Get.find(tag: tester.widget<ShopScreen>(find.byType(ShopScreen).hitTestable().last).tag);
