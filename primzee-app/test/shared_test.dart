import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_colors.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/photo_points.dart';
import 'package:primzee/utils/shade_tone.dart';
import 'package:primzee/widgets/ink_stroke.dart';
import 'package:primzee/widgets/ink_tabs.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/photo_place.dart';
import 'package:primzee/widgets/spread_words.dart';

import 'catalogue.dart';
import 'harness.dart';

/// The pieces every screen shares: where a photo's eyes are, its place, its size, a shade as ink, the row of tabs.
void main() {
  testWidgets('a photo is found by its folder and file name; one nobody measured gets the usual place', (tester) async {
    await tester.runAsync(PhotoPoints.load);
    const at = 'https://cdn.primzee.com/content/catalog/puralenses-amber-golden/amber-gold-eye.webp?v=2';
    expect(PhotoPoints.irisOf(at), (at: const Offset(.5, .556), r: .188, flip: false));
    expect(PhotoPoints.irisOf('https://cdn.primzee.com/content/x1.webp').at, const Offset(.5, .555));
    expect(PhotoPoints.pupilsOf(at), isNull);
    expect(PhotoPoints.itemOf('/baby-sunglasses-with-strap/white-teal-front.webp')?.w, .875);
    expect(PhotoPoints.edgesOf('fronts', 'black-gold-clubmaster-sunglasses/nothing.webp'), isEmpty);
  });

  testWidgets('the point lands where it is asked, and the photo grows until no edge shows', (tester) async {
    Future<Rect> place(Offset at, Offset to, double width, {bool cover = true}) async {
      await tester.pumpWidget(
        Center(
          child: SizedBox(
            width: 100,
            height: 200,
            child: PhotoPlace(
              at: at,
              to: to,
              width: width,
              cover: cover,
              child: const AspectRatio(aspectRatio: 1, child: SizedBox(key: Key('photo'))),
            ),
          ),
        ),
      );
      final box = tester.getTopLeft(find.byType(PhotoPlace));
      return tester.getRect(find.byKey(const Key('photo'))).shift(-box);
    }

    // Three times as wide: its eye (a third across, halfway down) in the middle of the box, a third down.
    final big = await place(const Offset(1 / 3, .5), const Offset(.5, 1 / 3), 3);
    expect(big.width, closeTo(300, 2));
    expect(big.left + big.width / 3, closeTo(50, .1));
    expect(big.top + big.height / 2, closeTo(200 / 3, .1));
    // Asked to be as wide as the box it would leave half of it bare: it covers it instead, the point still in place.
    final small = await place(const Offset(.5, .5), const Offset(.5, .25), 1);
    expect(small.top <= 0 && small.bottom >= 200 && small.left <= 0 && small.right >= 100, isTrue);
    expect(small.center.dy, closeTo(50, .1));
    // A product alone keeps its size.
    expect((await place(const Offset(.5, .5), const Offset(.5, .5), .8, cover: false)).width, closeTo(80, .1));
  });

  test('only the shop’s own pictures come from the website, at a width it makes, and only over https', () {
    expect(NetImage.widthFor(300), 384);
    expect(NetImage.widthFor(4000), 1400);
    const photo = 'https://cdn.primzee.com/content/a.jpg',
        site = 'https://primzee.com',
        api = 'https://api.primzee.com';
    expect(
      NetImage.resized(photo, 384, site: site, api: api),
      'https://primzee.com/_next/image?url=https%3A%2F%2Fcdn.primzee.com%2Fcontent%2Fa.jpg&w=384&q=65',
    );
    expect(NetImage.resized('https://api.primzee.com/media/a.jpg', 384, site: site, api: api), isNotNull);
    expect(NetImage.resized('https://elsewhere.com/a.jpg', 384, site: site, api: api), isNull);
    expect(NetImage.resized(photo, 384, site: 'http://127.0.0.1:3102', api: api), isNull);
  });

  test('every shade on sale reads as ink, by day and at night', () {
    double contrast(Color a, Color b) {
      final x = a.computeLuminance() + .05, y = b.computeLuminance() + .05;
      return x > y ? x / y : y / x;
    }

    // The lightest, the darkest and the strongest of the live shades, and a few between.
    for (final hex in [
      '#4B7A5C',
      '#4B83B1',
      '#8AB3C7',
      '#928552',
      '#9DC3D9',
      '#BEA0C5',
      '#C2845D',
      '#CB9197',
      '#D1AC84',
    ]) {
      for (final c in [AppColors.day, AppColors.night]) {
        expect(contrast(toneOf(hex, c), c.background), greaterThan(4.5), reason: '$hex, day: ${c.isDay}');
      }
    }
  });

  testWidgets('tabs: the chosen one is said, scrolled into view and underlined, from the right in Arabic too', (
    tester,
  ) async {
    fakePlatform();
    await boot(tester, catalogue());
    tester.view.physicalSize = const Size(300, 600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    const names = ['Contact Lenses', 'Eyeglasses', 'Eyelashes', 'Solutions'];
    final picked = <int>[];
    Future<void> show(int selected, TextDirection direction) async {
      await tester.pumpWidget(
        MaterialApp(
          home: Directionality(
            textDirection: direction,
            child: Material(
              child: InkTabs(names, selected: selected, onPick: picked.add, label: 'Categories', inset: 16),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    Rect word(int i) => tester.getRect(find.text(names[i]));
    for (final direction in TextDirection.values) {
      await show(0, direction);
      final rtl = direction == TextDirection.rtl;
      expect(rtl ? 300 - word(0).right : word(0).left, closeTo(16, 1)); // starts at the page's gutter
      await show(3, direction);
      expect(word(3).left >= 0 && word(3).right <= 300, isTrue, reason: '$direction');
      final row = find.byWidgetPredicate((w) => w is CustomPaint && w.foregroundPainter is InkStroke);
      final stroke = (tester.widget<CustomPaint>(row).foregroundPainter! as InkStroke).at, box = tester.getRect(row);
      final start = rtl ? box.right - stroke.dx - stroke.dy : box.left + stroke.dx;
      expect(start, closeTo(word(3).left, 1));
      expect(stroke.dy, closeTo(word(3).width, 1));
      expect(tester.getSize(find.byType(InkWell).last).height, greaterThanOrEqualTo(44));
    }
    expect(tester.getSemantics(find.text('Solutions')), isSemantics(isSelected: true, isButton: true));
    await tester.tap(find.text('Eyelashes'));
    expect(picked, [2]);
  });

  testWidgets('in Arabic, names of one word and of two stand on one line', (tester) async {
    fakePlatform();
    await boot(tester, {...shop(), ...catalogue()});
    await tester.runAsync(() async {
      // The app's own fonts: the test font has one line height for all.
      for (final (family, file) in [
        ('PlayfairDisplay', 'PlayfairDisplay-500'),
        ('Amiri', 'Amiri-400'),
        ('Manrope', 'Manrope-600'),
        ('Almarai', 'Almarai-700'),
      ]) {
        await (FontLoader(family)..addFont(rootBundle.load('assets/fonts/$file.ttf'))).load();
      }
      await WordsService.to.use('ar');
    });
    const names = ['الكل', 'العدسات اللاصقة', 'النظارات', 'PuraLenses'];
    void pick(int _) {}
    for (final row in [
      InkTabs(names, selected: 0, onPick: pick, label: ''),
      InkTabs.title(names, selected: 0, onPick: pick, label: ''),
      InkTabs.toggle(names, selected: 0, onPick: pick, label: ''),
      SpreadWords(names, selected: 0, onPick: pick, label: ''),
    ]) {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.day(arabic: true),
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Material(child: row),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final lines = {
        for (final name in names)
          () {
            final word = tester.renderObject<RenderParagraph>(
              find.descendant(of: find.text(name), matching: find.byType(RichText)),
            );
            return (word.localToGlobal(Offset.zero).dy +
                    word.getDryBaseline(word.constraints, TextBaseline.alphabetic)!)
                .toStringAsFixed(1);
          }(),
      };
      expect(lines, hasLength(1), reason: '${row.runtimeType}');
    }
  });
}
