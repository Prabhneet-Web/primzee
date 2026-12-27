import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/controller/home_controller.dart';
import 'package:primzee/presentation/home/controller/opening_controller.dart';
import 'package:primzee/presentation/home/model/best_tab.dart';
import 'package:primzee/presentation/home/model/hero_act.dart';
import 'package:primzee/presentation/home/model/hero_step.dart';
import 'package:primzee/presentation/home/model/portrait.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/presentation/shop/model/shop_category.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/photo_points.dart';
import 'package:primzee/widgets/bestsellers.dart';
import 'package:primzee/widgets/colour_families.dart';
import 'package:primzee/widgets/hero_item.dart';
import 'package:primzee/widgets/hero_stage.dart';
import 'package:primzee/widgets/product_card.dart';
import 'package:primzee/widgets/recently_viewed.dart';

import 'harness.dart';

/// The website's look on Home: the opening's choice of looks and its rounds, the bestsellers' "All", the try-on band's
/// woman, and what a first and a second tap do.
void main() {
  setUp(() => TestWidgetsFlutterBinding.ensureInitialized());
  tearDown(Get.reset);

  Map<String, Object> attr(String code, String value) => {
    'attribute_code': code,
    'attribute_name': code,
    'value': value,
    'value_label': value,
    'color_hex': '',
  };
  // Shades as (name, colour family); a photo of each one's eye, and of somebody wearing it.
  Map<String, Object?> item(
    String slug,
    String kind,
    List<(String, String)> shades, {
    String? women,
    String folder = '',
    List<String> photos = const ['eye_closeup', 'model', 'packshot'],
  }) => {
    'product_slug': slug,
    'product_name': '$slug name',
    'product_kind': kind,
    'brand_name': 'PRIMZEE',
    'price_from': '149.000',
    'in_stock': true,
    'attributes': [
      attr(kind == 'lenses' ? 'replacement_schedule' : 'frame_shape', kind == 'lenses' ? 'daily' : 'round'),
      if (women != null) attr('frame_for', women),
    ],
    'variants': [
      for (final (name, family) in shades)
        {
          'variant_code': '$slug-$name',
          'variant_name': name,
          'color_hex': '#839298',
          'in_stock': true,
          'vto_available': true,
          'attributes': [attr('color_family', family), attr('lens_color', name)],
        },
    ],
    'media': [
      for (final (name, _) in shades)
        for (final role in photos)
          {
            'media_url': 'https://cdn.test/products/${folder.isEmpty ? slug : folder}/$name-$role.webp',
            'media_role': role,
            'alt_text': '',
            'variant_code': '$slug-$name',
          },
    ],
  };
  final gray = item('gray', 'lenses', [('Pearl', 'gray'), ('Ice', 'gray')]);
  final hazel = item('hazel', 'lenses', [('Honey', 'hazel'), ('Sand', 'brown')]);
  final men = item('men', 'glasses', [('Black', '')], women: 'men');
  final ladies = item('ladies', 'glasses', [('Gold', '')], women: 'women');
  final lash = item('lash', 'lashes', [('Natural', '')]);
  Map<String, Object> category(String slug, String kind, int count) => {
    'category_slug': slug,
    'category_name': slug,
    'description': '',
    'image_url': '',
    'product_kind': kind,
    'product_count': count,
  };
  final categories = [
    category('coloured-lenses', 'lenses', 2),
    category('glasses', 'glasses', 45),
    category('eyelashes', 'lashes', 12),
  ];
  Map<String, Object> routes({bool several = true, List<String> home = const ['hero', 'bestsellers', 'families']}) => {
    ...shop(),
    '/api/v1/store/app-config': {
      'min_app_versions': {'ios': '1.0.0', 'android': '1.0.0'},
      'home_sections': home,
    },
    '/api/v1/store/categories': several ? categories : [categories.first],
    '/api/v1/store/banners': <Object>[],
    '/api/v1/store/products': {
      'count': 5,
      'results': [
        gray,
        hazel,
        if (several) ...[men, ladies, lash],
      ],
    },
    '/api/v1/store/filters': {
      'attributes': [
        {
          'attribute_code': 'color_family',
          'attribute_name': 'Colour family',
          'options': [
            for (final family in ['gray', 'hazel', 'green'])
              {'value': family, 'value_label': family, 'color_hex': '', 'image_url': '', 'product_count': 1},
          ],
        },
      ],
      'price_min': '149.000',
      'price_max': '149.000',
    },
  };
  void phone(WidgetTester tester) {
    tester.view.physicalSize = const Size(402, 874);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
  }

  Product product(Map<String, Object?> j) => Product.fromJson(Map<String, dynamic>.from(j));

  testWidgets('The opening: one shade of each colour, a natural one first; women first; Admin\'s banners lead', (
    tester,
  ) async {
    fakePlatform();
    await boot(tester, routes(home: ['bestsellers']));
    final all = [
      for (final p in [gray, hazel, men, ladies, lash]) product(p),
    ];
    final sold = [for (final c in categories) ShopCategory.fromJson(Map<String, dynamic>.from(c))];
    List<List<String>> names(List<String> linked) => [
      for (final act in heroActs(all, sold, linked)) [for (final look in act.looks) look.shade],
    ];
    expect(names(const []), [
      ['Honey', 'Pearl', 'Sand'],
      ['Gold', 'Black'],
      ['Natural'],
    ]);
    expect(names(const ['men'])[1], ['Black', 'Gold']);
    final acts = heroActs(all, sold, const []);
    expect([for (final a in acts) a.count], ['4 shades', '45 frames', '12 lash styles']);
    // Without the list of categories the lenses are still there.
    expect(heroActs(all, const [], const []).single.lens, isTrue);
    expect(anyWord(sold), 'shade, frame or curl');

    // Two shades, the second worn, then one of each other category; the next round goes on to the next ones.
    final steps = heroSteps(acts);
    expect([for (final s in steps.take(5)) s.ms], [1500, 1500, 2300, 2000, 2000]);
    expect(
      [for (final s in steps.take(5)) s.shown],
      [(i: 0, worn: false), (i: 1, worn: false), (i: 1, worn: true), (i: 3, worn: false), (i: 5, worn: false)],
    );
    expect(steps[5].shown, (i: 2, worn: false));
    expect(steps[8].shown, (i: 4, worn: false));
    // A shop with only Lenses goes on to a third shade.
    expect(
      [
        for (final s in heroSteps([acts.first]).take(4)) s.ms,
      ],
      [1500, 1500, 2300, 1500],
    );

    // "All": the best of each category in turn, those with shades first.
    expect(
      [
        for (final p in bestFour([all.sublist(0, 2), all.sublist(2, 4), all.sublist(4)])) p.slug,
      ],
      ['gray', 'hazel', 'men', 'lash'],
    );
  });

  test('The try-on band: one woman in one pose, the product with the most different colours', () async {
    await PhotoPoints.load();
    Product real(String slug, List<(String, String)> shades) {
      final j = item(slug, 'lenses', shades);
      j['media'] = [
        for (final (name, _) in shades)
          {
            'media_url': 'https://cdn.test/products/$slug/$name-face.webp',
            'media_role': 'model',
            'alt_text': '',
            'variant_code': '$slug-$name',
          },
      ];
      return product(j);
    }

    final amber = real('puralenses-amber-golden', [
      ('amber-gold', 'amber'),
      ('caramel-amber', 'amber'),
      ('x', 'amber'),
    ]);
    expect(samePortrait([amber]), isEmpty); // the third isn't measured: two are too few
    expect(samePortrait([product(gray)]), isEmpty);
  });

  testWidgets('The opening plays by itself only when it may; a choice stops it for good', (tester) async {
    fakePlatform();
    phone(tester);
    final hero = Get.put<OpeningController>(_Ready());
    // With a screen reader nothing starts by itself; its button plays it.
    tester.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(
      accessibleNavigation: true,
    );
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    await boot(tester, routes());
    expect(hero.playing, isFalse);
    expect(find.descendant(of: find.byType(HeroItem), matching: find.text('Honey')), findsOneWidget);

    await tester.tap(find.byTooltip(t('home.heroPlay')));
    await tester.pump();
    Future<void> seconds(double n) async {
      for (var i = 0; i < n * 20; i++) {
        await tester.pump(const Duration(milliseconds: 50));
      }
    }

    void shows(String shade) {
      expect(hero.look.shade, shade);
      expect(find.descendant(of: find.byType(HeroItem), matching: find.text(hero.look.name)), findsOneWidget);
    }

    await seconds(2);
    shows('Pearl');
    // A resting finger only holds it.
    final finger = await tester.startGesture(tester.getCenter(find.text('45 frames')));
    await seconds(4);
    shows('Pearl');
    await finger.moveBy(const Offset(0, 60));
    await finger.up();
    await seconds(5);
    expect(hero.act, 1);

    // The first tap on a category shows it and stops the play; the second one goes there.
    await tester.tap(find.text('12 lash styles'));
    await seconds(1);
    shows('Natural');
    expect(hero.playing, isFalse);
    await seconds(4);
    shows('Natural');
    expect(Get.currentRoute, AppRoutes.home);
    await tester.tap(find.text('12 lash styles'));
    await tester.pumpAndSettle();
    expect(Get.currentRoute, AppRoutes.shop);
  });

  testWidgets('The top bar is black over the opening, glass past it, and black again after one jump back up', (
    tester,
  ) async {
    fakePlatform();
    phone(tester);
    tester.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(disableAnimations: true);
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    Get.put<OpeningController>(_Ready());
    await boot(tester, routes());
    final home = HomeController.to;
    expect(home.solid.value, isFalse);
    home.scroll.jumpTo(home.scroll.position.maxScrollExtent);
    await tester.pumpAndSettle();
    expect(home.solid.value, isTrue);
    home.scroll.jumpTo(0);
    await tester.pumpAndSettle();
    expect(home.solid.value, isFalse);
  });

  testWidgets('On a small iPhone the picture leaves room for the whole opening over the tab bar', (tester) async {
    fakePlatform();
    phone(tester);
    tester.view
      ..physicalSize = const Size(375, 667)
      ..padding = const FakeViewPadding(top: 20)
      ..viewPadding = const FakeViewPadding(top: 20);
    tester.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(disableAnimations: true);
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    Get.put<OpeningController>(_Ready());
    await boot(tester, routes());
    // What is left between the top bar (76 with the clock), the announcement strip (28), what stands under the picture
    // (257; more here, where the test's letters are square) and the tab bar (62).
    expect(tester.getSize(find.byType(HeroStage)).height, 667 - 76 - 28 - 257 - 62);
  });

  testWidgets('With reduced motion nothing plays and there is nothing to pause', (tester) async {
    fakePlatform();
    phone(tester);
    tester.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(disableAnimations: true);
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    final hero = Get.put<OpeningController>(_Ready());
    await boot(tester, routes());
    expect(find.byTooltip(t('home.heroPause')), findsNothing);
    expect(find.byTooltip(t('home.heroPlay')), findsNothing);
    await tester.tap(find.text('45 frames'));
    await tester.pumpAndSettle();
    expect(hero.look.shade, 'Gold');
  });

  testWidgets('Pulled to refresh, the opening tries again where no picture came', (tester) async {
    fakePlatform();
    phone(tester);
    tester.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(disableAnimations: true);
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    final hero = _Ready()..offline = true;
    Get.put<OpeningController>(hero);
    await boot(tester, routes());
    expect(hero.seen, isFalse);
    hero.offline = false;
    await tester.runAsync(HomeController.to.refresh);
    await tester.pumpAndSettle();
    expect(hero.seen, isTrue);
  });

  testWidgets('Asked for less motion while it plays, the opening stops', (tester) async {
    fakePlatform();
    phone(tester);
    final features = tester.platformDispatcher;
    features.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(accessibleNavigation: true);
    addTearDown(features.clearAccessibilityFeaturesTestValue);
    final hero = Get.put<OpeningController>(_Ready());
    await boot(tester, routes());
    hero.toggle();
    await tester.pump(const Duration(milliseconds: 500));
    expect(hero.playing, isTrue);
    features.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(disableAnimations: true);
    await tester.pumpAndSettle();
    expect(hero.playing, isFalse);
  });

  testWidgets('Recently viewed: a shade chosen on a card stays with its product when the row moves up', (tester) async {
    fakePlatform();
    phone(tester);
    final many = item('many', 'lenses', [('Pearl', 'gray'), ('Ice', 'gray'), ('Moss', 'green')]);
    final one = item('one', 'lenses', [('Honey', 'hazel')]);
    await boot(tester, {
      ...routes(home: ['recent']),
      '/api/v1/store/products': {
        'count': 2,
        'results': [one, many],
      },
      '/api/v1/store/products/many': many,
    });
    ShopService.to.recent.value = ['one', 'many'];
    await tester.pumpAndSettle();
    final row = find.descendant(of: find.byType(RecentlyViewed), matching: find.byType(ProductCard));
    await tester.ensureVisible(row.last);
    await tester.pumpAndSettle();
    await tester.tap(find.bySemanticsLabel('Moss').hitTestable());
    await tester.pumpAndSettle();
    ShopService.to.recent.value = ['many', 'one']; // as opening it does
    await tester.pumpAndSettle();
    expect(find.descendant(of: row.first, matching: find.textContaining('Moss')), findsOneWidget);
    expect(find.descendant(of: row.last, matching: find.textContaining('one name')), findsOneWidget);
  });

  testWidgets('The colour wall: the first tap opens that eye, the second goes to its shades; no eye, no place', (
    tester,
  ) async {
    fakePlatform();
    phone(tester);
    await boot(tester, routes(home: ['families']));
    Finder on(String words) => find.descendant(of: find.byType(ColourFamilies), matching: find.text(words));
    expect(on('Pearl'), findsOneWidget);
    expect(on('green'), findsNothing); // nobody photographed a green one
    await tester.tap(on('hazel'));
    await tester.pumpAndSettle();
    expect(on('Honey'), findsOneWidget);
    expect(Get.currentRoute, AppRoutes.home);
    await tester.tap(on('hazel'));
    await tester.pumpAndSettle();
    expect(Get.currentRoute, AppRoutes.shop);
  });

  testWidgets('Every section of Home can be read with the largest text on the smallest phone', (tester) async {
    fakePlatform();
    tester.view.physicalSize = const Size(320, 568);
    tester.view.devicePixelRatio = 1;
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await boot(
      tester,
      routes(
        home: ['hero', 'ticker', 'bestsellers', 'tryon', 'families', 'categories', 'spotlights', 'offer', 'recent'],
      ),
    );
    for (var i = 0; i < 12; i++) {
      await tester.drag(find.byType(ListView).first, const Offset(0, -500)); // an overflow fails the test
      await tester.pumpAndSettle();
    }
    expect(find.byType(Bestsellers), findsNothing); // far above
  });
}

/// The pictures are there, or not while she is [offline].
class _Ready extends OpeningController {
  bool offline = false;

  @override
  Future<bool> load(HeroShown at) async => !offline;
}
