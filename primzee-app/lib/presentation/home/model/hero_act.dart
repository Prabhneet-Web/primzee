import 'dart:math';

import 'package:flutter/foundation.dart' show mergeSort;

import 'package:primzee/presentation/home/model/hero_look.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/presentation/product/model/variant.dart';
import 'package:primzee/presentation/shop/model/shop_category.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/photo_points.dart';

/// One category's part in the home opening, as the website's Act: the word in "Your eyes, in any {word}.", how many it
/// sells and from what price, its two buttons, and what of it can be shown.
typedef HeroAct = ({
  String slug,
  String name,
  String word,
  String count,
  String from,
  String shop,
  String tryOn,
  bool lens,
  List<HeroLook> looks,
});

/// What the opening shows by category, Lenses first (the website's getLooks): products the home banners link to
/// ([linked], Admin), then
///  - lenses: one shade of each other colour family, starting with the first hazel or brown one, the closest to a
///    natural eye. Never a photo of the other eye: only the iris changes, the lids stay;
///  - anything else: a different colour each, those for women first, as the catalogue marks them.
List<HeroAct> heroActs(List<Product> catalogue, List<ShopCategory> categories, List<String> linked) {
  int rank(Product p) => switch (linked.indexOf(p.slug)) {
    -1 => p.attr('frame_for')?.value == 'women' ? 0 : 1,
    final at => at - linked.length,
  };
  final products = [...catalogue];
  mergeSort(products, compare: (a, b) => rank(a) - rank(b)); // keeps the bestsellers' order within a rank
  String? family(Variant v) => v.attr('color_family')?.value;

  List<HeroLook> shades(List<Product> list) {
    final seen = <String>{}, picks = <(Product, Variant)>[];
    for (final p in list) {
      final own = [
        for (final v in p.variants)
          if (photoOf(p, v, 'eye_closeup') case final eye when eye.isNotEmpty && !PhotoPoints.irisOf(eye).flip) v,
      ];
      for (final (i, v) in own.indexed) {
        if (seen.add(family(v) ?? v.code) || (i == 0 && linked.contains(p.slug))) picks.add((p, v));
      }
    }
    if (picks.isEmpty) return const [];
    final natural = picks.firstWhere((s) => const {'hazel', 'brown'}.contains(family(s.$2)), orElse: () => picks.first);
    return [
      for (final (p, v) in {natural, ...picks}.take(6)) heroLook(p, v),
    ]; // six fit a phone's width
  }

  List<HeroLook> worn(List<Product> list) {
    final all = [
      for (final p in list)
        if (p.variants.where((v) => photoOf(p, v, 'model').isNotEmpty).firstOrNull case final v?) (p, v),
    ];
    final names = <String>{};
    final each = [
      for (final it in all)
        if (names.add(it.$2.name)) it,
    ];
    return [
      for (final (p, v) in {...each, ...all}.take(4)) heroLook(p, v),
    ];
  }

  final arabic = WordsService.to.isArabic;
  HeroAct? act(ShopCategory? c) {
    final kind = c?.kind ?? 'lenses', lens = kind == 'lenses';
    // ponytail: products join a category by kind; two categories of one kind would share them.
    final mine = products.where((p) => p.kind == kind).toList(), looks = lens ? shades(mine) : worn(mine);
    if (looks.isEmpty) return null;
    final name = c?.name ?? '', prices = [for (final p in mine) ?num.tryParse(p.priceFrom)];
    final n = lens ? mine.fold(0, (sum, p) => sum + p.variants.length) : c!.productCount;
    return (
      slug: c?.slug ?? ShopService.category,
      name: name,
      word: t('home.heroWord.$kind'),
      count: '$n ${t('home.heroCount.$kind')}',
      from: prices.isEmpty ? '' : t('home.heroFrom', {'price': money(prices.reduce(min))}),
      shop: lens ? t('home.shopAll') : t('home.bestCtaCategory', {'category': arabic ? name : name.toLowerCase()}),
      tryOn: t('home.heroTry.$kind'),
      lens: lens,
      looks: looks,
    );
  }

  return [
    // Lenses first; they're there even when the list of categories didn't answer.
    ?act(categories.where((c) => c.kind == 'lenses').firstOrNull),
    for (final c in categories)
      if (c.kind != 'lenses') ?act(c),
  ];
}

/// "shade, frame or curl": every word of the opening in one line, one for each kind of thing sold now.
String anyWord(List<ShopCategory> categories) {
  final words = {
    for (final kind in categories.isEmpty ? const ['lenses'] : categories.map((c) => c.kind)) t('home.heroWord.$kind'),
  }.toList();
  if (words.length < 2) return words.join();
  final last = words.removeLast();
  return WordsService.to.isArabic ? '${words.join(' أو ')} أو $last' : '${words.join(', ')} or $last';
}
