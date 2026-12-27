import 'package:primzee/presentation/home/model/hero_look.dart';
import 'package:primzee/presentation/shop/model/filter_option.dart';
import 'package:primzee/services/shop_service.dart';

/// One colour on the colour wall: the family, and the shade whose eye is shown for it.
typedef ColourFamily = ({String value, String label, HeroLook shade});

/// A real eye for every colour family staff set: the shade whose photo they chose as the family's picture, or else its
/// first. A colour nobody photographed up close isn't on the wall; it's still in the shop's filters.
List<ColourFamily> colourFamilies(ShopService shop) {
  HeroLook? shadeOf(FilterOption f) {
    final looks = [
      for (final p in shop.lenses)
        for (final v in p.variants)
          if (v.attr('color_family')?.value == f.value &&
              p.media.any((m) => m.role == 'eye_closeup' && m.variantCode == v.code))
            heroLook(p, v),
    ];
    return looks.where((l) => l.eye == f.image).firstOrNull ?? looks.firstOrNull;
  }

  return [
    for (final f in shop.options('color_family'))
      if (shadeOf(f) case final shade?) (value: f.value, label: f.label, shade: shade),
  ];
}
