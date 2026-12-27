import 'dart:async';
import 'dart:math';

import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/photo_points.dart';

/// About: what moves on it, and only while it's in view (the numbers rolling once, the closing eyes changing), with
/// the numbers and the eyes themselves, both from the shop as it is now.
class AboutController extends GetxController {
  final scroll = ScrollController();

  /// Past the photo: the bar is solid.
  final solid = false.obs;

  final numbers = GlobalKey(), eyes = GlobalKey();

  /// The numbers have come into view.
  final rolled = false.obs;

  /// Which eye is open, counting on past the last.
  final eye = 0.obs;

  Timer? _next;

  @override
  void onInit() {
    super.onInit();
    scroll.addListener(_look);
  }

  @override
  void onReady() {
    super.onReady();
    _look();
    // A still phone keeps the first eye.
    if (Get.context case final context? when !MediaQuery.disableAnimationsOf(context)) {
      _next = Timer.periodic(const Duration(milliseconds: 2600), (_) {
        if (_seen(eyes)) eye.value++;
      });
    }
  }

  void _look() {
    solid.value = scroll.hasClients && scroll.offset > 220;
    if (_seen(numbers)) rolled.value = true;
  }

  bool _seen(GlobalKey key) {
    final box = key.currentContext?.findRenderObject();
    if (box is! RenderBox || !box.attached) return false;
    final top = box.localToGlobal(Offset.zero).dy;
    return top < Get.height - 40 && top + box.size.height > 0;
  }

  /// What the catalogue can back up right now, as the website's About: each category with how many it has (contact
  /// lenses count their shades), or the one category's shades, colours and powers; then the lowest price.
  static List<(String, String)> stats(ShopService shop) {
    final shades = shop.lenses.fold(0, (n, p) => n + p.variants.length);
    final powers = [for (final o in shop.options('lens_power')) ?num.tryParse(o.value)];
    final prices = [for (final p in shop.products) ?num.tryParse(p.priceFrom)];
    return [
      if (shop.several)
        for (final c in shop.categories) (c.name, '${c.kind == 'lenses' ? shades : c.productCount}')
      else ...[
        (t('about.statShades'), '$shades'),
        (t('about.statFamilies'), '${shop.options('color_family').length}'),
        if (powers.isNotEmpty)
          (
            t('about.statPowers'),
            t('about.powerRange', {'from': power('${powers.reduce(max)}'), 'to': power('${powers.reduce(min)}')}),
          ),
      ],
      if (prices.isNotEmpty) (t('about.statFrom'), money(prices.reduce(min))),
    ];
  }

  /// One close-up for each colour family, all of the same eye side, so each opens on the one before it.
  static List<({String name, String url})> closeUps(ShopService shop) => {
    for (final p in shop.lenses)
      for (final v in p.variants)
        if ((v.attr('color_family')?.value, p.photo('eye_closeup', v.code)?.url)
            case (final String family, final String url) when url.isNotEmpty && !PhotoPoints.irisOf(url).flip)
          family: (name: v.name, url: url),
  }.values.take(5).toList();

  @override
  void onClose() {
    _next?.cancel();
    scroll.dispose();
    super.onClose();
  }
}
