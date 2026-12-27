import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:http/http.dart' as http;

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/photo_points.dart';
import 'package:primzee/widgets/buy_bar.dart';
import 'package:primzee/widgets/eye_to_face.dart';
import 'package:primzee/widgets/power_ruler.dart';
import 'package:primzee/widgets/product_facts.dart';
import 'package:primzee/widgets/qty_stepper.dart';
import 'package:primzee/widgets/shown_photo.dart';
import 'package:primzee/widgets/wear_in.dart';
import 'package:primzee/widgets/worn_photo.dart';

import 'catalogue.dart';
import 'harness.dart';

/// The lens of [catalogue] in many powers (0.00 to −4.00 by halves), Pearl without −2.00, each shade with its own eye.
Map<String, Object> _shades() {
  final routes = jsonDecode(jsonEncode(catalogue())) as Map<String, dynamic>;
  final p = routes['/api/v1/store/products/diamond-silver-mist'] as Map<String, dynamic>;
  for (final v in p['variants'] as List) {
    v['skus'] = [
      for (var i = 0; i <= 8; i++)
        if (!(v['variant_code'] == 'PEARL' && i == 4))
          {
            'sku_code': '${v['variant_code']}-$i',
            'price_amount': '129.000',
            'compare_at_amount': null,
            'quantity_available': i == 2 ? 3 : 20,
            'attributes': {'lens_power': i == 0 ? '0' : '-${i / 2}', 'pack_quantity': '10'},
          },
    ];
  }
  p['media'] = [
    for (final code in ['SILVER', 'PEARL'])
      {'media_url': 'https://x.test/a/$code-eye.webp', 'media_role': 'eye_closeup', 'variant_code': code},
  ];
  return routes.cast<String, Object>();
}

/// The faces somebody measured (the website's list).
Iterable<String> get _faces =>
    ((jsonDecode(File('assets/words/eyes.json').readAsStringSync()) as Map)['faces'] as Map).keys.cast<String>();

/// Opens the lens's page and gives its controller.
Future<ProductController> _open(WidgetTester tester, Map<String, Object> routes, [List<http.Request>? seen]) async {
  fakePlatform();
  await boot(tester, {...shop(), ...routes}, seen);
  AppRoutes.openProduct('diamond-silver-mist');
  await tester.pumpAndSettle();
  return tester.widget<BuyBar>(find.byType(BuyBar)).controller;
}

Future<void> _tap(WidgetTester tester, Finder f) async {
  Scrollable.ensureVisible(tester.element(f), alignment: .5);
  await tester.pumpAndSettle();
  await tester.tap(f);
  await tester.pumpAndSettle();
}

Product _made(String kind, {List<(String, String)> facts = const [], List<Map<String, Object?>> details = const []}) =>
    Product.fromJson({
      'product_slug': 'x',
      'product_name': 'X',
      'product_kind': kind,
      'highlights': ['lash_curl'],
      'attributes': [
        for (final (code, value) in facts)
          {'attribute_code': code, 'attribute_name': code, 'value': value, 'value_label': value},
      ],
      'item_details': details,
      'variants': [
        {'variant_code': 'A', 'skus': <Object>[]},
      ],
    });

void main() {
  tearDown(Get.reset);

  testWidgets("the page's last row comes clear of the buy bar", (tester) async {
    final page = await _open(tester, _shades());
    page.scroll.jumpTo(page.scroll.position.maxScrollExtent);
    await tester.pumpAndSettle();
    page.scroll.jumpTo(page.scroll.position.maxScrollExtent);
    await tester.pumpAndSettle();
    final last = find.text('Questions and answers');
    expect(tester.getBottomLeft(last).dy, lessThan(tester.getTopLeft(find.byType(BuyBar)).dy));
  });

  testWidgets('no power is chosen for her, and the one she slides to is what goes in the bag', (tester) async {
    final seen = <http.Request>[];
    final page = await _open(tester, {
      ..._shades(),
      '/api/v1/store/cart/items': {'lines': <Object>[]},
    }, seen);
    // The ruler waits at 0.00, but 0.00 is a choice like any other: hers to make.
    expect(page.right.value, '');
    expect(find.widgetWithText(FilledButton, 'Choose your power'), findsOneWidget);
    await Scrollable.ensureVisible(tester.element(find.byType(PowerRuler)), alignment: .5);
    await tester.pumpAndSettle();
    await tester.drag(find.byType(PowerRuler), const Offset(-130, 0)); // it settles on a power, never between two
    await tester.pumpAndSettle();
    final power = page.right.value;
    expect(num.parse(power), lessThan(0));
    expect(page.rightRuler.scroll.offset % 56, 0);
    await tester.tap(find.widgetWithText(FilledButton, 'Add to bag'));
    await tester.pumpAndSettle();
    final sent = seen.lastWhere((r) => r.url.path == '/api/v1/store/cart/items' && r.method == 'POST');
    expect((jsonDecode(sent.body) as Map)['items'], [
      {'sku_code': 'SILVER-${(num.parse(power) * -2).round()}', 'quantity': 1},
    ]);
  });

  testWidgets('another shade keeps her power where it is made in it, and never picks one', (tester) async {
    final page = await _open(tester, _shades());
    page.eachEye.value = true;
    page.right.value = '-1.0';
    page.left.value = '-2.0';
    page.pickShade(1);
    await tester.pumpAndSettle();
    expect((page.right.value, page.left.value), ('-1.0', '')); // Pearl isn't made in −2.00
    expect(page.ready, isFalse);
  });

  testWidgets('one power for both eyes and back: the left ruler stands on her power again', (tester) async {
    final page = await _open(tester, _shades());
    for (final each in [true, false, true]) {
      page.eachEye.value = each;
      if (each) page.left.value = '-2.0';
      page.leftRuler.byHand = !each; // it went in the middle of a slide
      await tester.pumpAndSettle();
    }
    expect(page.leftRuler.scroll.offset / 56, 4);
    page.left.value = '-3.0';
    await tester.pumpAndSettle();
    expect(page.leftRuler.scroll.offset / 56, 6);
  });

  testWidgets('two eyes: the scarcer power decides how many boxes', (tester) async {
    final page = await _open(tester, _shades());
    page.eachEye.value = true;
    page.right.value = '0';
    page.left.value = '-1.0'; // three left
    page.qty.value = 8;
    await tester.pumpAndSettle();
    expect((page.most, page.boxes, page.total), (3, 3, 129 * 6));
    final plus = find.descendant(of: find.byType(QtyStepper), matching: find.widgetWithIcon(IconButton, AppIcons.plus));
    expect(tester.widget<IconButton>(plus).onPressed, isNull);
  });

  testWidgets('two shades on one eye: the other one beside hers, then the one she had', (tester) async {
    final page = await _open(tester, _shades());
    expect(page.other, isNull);
    await _tap(tester, find.text('See two shades'));
    expect(page.other, 1);
    expect(find.bySemanticsLabel('Slide the line between Silver Gray and Pearl Gray'), findsOneWidget);
    page.pickShade(1);
    await tester.pumpAndSettle();
    expect(page.other, 0);
    await _tap(tester, find.text('Done'));
    expect(page.other, isNull);
  });

  testWidgets('the facts leave out what the drawing says, and what is chosen above', (tester) async {
    fakePlatform();
    await boot(tester, {...shop(), ...catalogue()});
    final lash = _made(
      'lashes',
      facts: [
        ('merch_badge', 'New'),
        ('occasion', 'Daily'),
        ('occasion', 'Party'),
        ('lash_inner_length', '8'),
        ('lash_center_length', '12'),
        ('lash_outer_length', '10'),
        ('lash_curl', 'c'),
      ],
      details: [
        {
          'attribute_code': 'lash_pack',
          'attribute_name': 'Pack',
          'is_choice': true,
          'values': [
            {'value': '1', 'value_label': '1'},
          ],
        },
        {
          'attribute_code': 'band',
          'attribute_name': 'Band',
          'is_choice': false,
          'values': [
            {'value': 'cotton', 'value_label': 'Cotton'},
          ],
        },
      ],
    );
    final plain = RegExp('[\u2066-\u2069]');
    expect(
      [for (final f in ProductFacts.of(lash)) '${f.name}: ${f.value.replaceAll(plain, '')}'],
      ['lash_curl: c', 'occasion: Daily, Party', 'Band: Cotton'], // what Admin highlights first
    );
    // One length missing: nothing to draw, so the two there are stay in the list.
    final part = _made('lashes', facts: [('lash_inner_length', '8'), ('lash_outer_length', '10')]);
    expect(ProductFacts.of(part), hasLength(2));
  });

  testWidgets('the camera holds her iris in one place from the close-up to the face', (tester) async {
    await tester.runAsync(PhotoPoints.load);
    const box = Size(402, 402), eyeAt = Offset(.5, .55), faceAt = Offset(.5, .2);
    final face = 'https://x.test/${_faces.first}.webp';
    const eye = 'https://x.test/a/any-eye.webp';
    final iris = PhotoPoints.irisOf(eye), pupils = PhotoPoints.pupilsOf(face)!;
    final near = ShownPhoto.pointOn(box, iris.at, eyeAt), far = ShownPhoto.pointOn(box, pupils.right, faceAt);
    for (final t in [0.0, .3, .7, 1.0]) {
      final now = EyeToFace.camera(box, t, eye: eye, face: face, eyeAt: eyeAt, faceAt: faceAt)!;
      final a = MatrixUtils.transformPoint(now.eye, near.at), b = MatrixUtils.transformPoint(now.face, far.at);
      expect((a - b).distance, lessThan(.01));
      if (t == 0) expect((a - near.at).distance, lessThan(.01)); // it starts as the close-up lies
      if (t == 1) expect((b - far.at).distance, lessThan(.01)); // and ends as the portrait lies
    }
  });

  testWidgets('every worn photo fills the stage from side to side, turned only as far as its frame leans', (
    tester,
  ) async {
    await tester.runAsync(PhotoPoints.load);
    for (final key in _faces) {
      final place = WornPhoto.placeOf('$key.webp', glasses: true)!;
      expect(place.width * min(place.at.dx, 1 - place.at.dx), greaterThanOrEqualTo(.5), reason: key);
      expect(place.turn.abs(), lessThan(pi / 12), reason: key);
    }
  });

  testWidgets('halfway to the face, a see-through packshot lets it show', (tester) async {
    final pages = PageController(), key = GlobalKey();
    addTearDown(pages.dispose);
    await tester.pumpWidget(
      Directionality(
        textDirection: TextDirection.ltr,
        child: RepaintBoundary(
          key: key,
          child: PageView(
            controller: pages,
            children: [
              const SizedBox.expand(),
              WearIn(
                pages: pages,
                plate: const SizedBox.expand(),
                worn: const ColoredBox(color: Color(0xFFFF0000)),
                eyes: .5,
                own: Center(
                  child: Container(width: 200, height: 200, decoration: BoxDecoration(border: Border.all())),
                ),
              ),
            ],
          ),
        ),
      ),
    );
    pages.jumpTo(pages.position.viewportDimension * .5);
    await tester.pump();
    final picture = tester.renderObject<RenderRepaintBoundary>(find.byKey(key)).toImageSync();
    final bytes = (await tester.runAsync(picture.toByteData))!;
    expect(bytes.getUint32((picture.height ~/ 2 * picture.width + picture.width ~/ 2) * 4), 0xFF0000FF);
  });
}
