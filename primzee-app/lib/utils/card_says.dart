import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/formatters.dart';

/// What a card says besides the name. `brand`: who makes it. `flag`: the one label on its photo.
typedef CardSays = ({bool brand, String? flag});

/// Only where it tells the products of a list apart, as the website's saysOf: the brand unless that's PRIMZEE (a lens's
/// only among several makers); what she saves, or the word staff gave it, while at most a third of the list has it.
List<CardSays> saysOf(List<Product> products) {
  final makers = {
    for (final p in products)
      if (p.isLenses) p.brand,
  }.length;
  final flags = [
    for (final p in products)
      switch ((num.tryParse(p.compareAtFrom ?? ''), num.tryParse(p.priceFrom))) {
        (final was?, final now?) => t('common.save', {'amount': money(was - now)}),
        _ => p.attr('merch_badge')?.label,
      },
  ];
  return [
    for (final (i, p) in products.indexed)
      (
        brand: p.brand.toUpperCase() != 'PRIMZEE' && (!p.isLenses || makers > 1),
        flag: flags.where((f) => f == flags[i]).length * 3 <= (products.length < 3 ? 3 : products.length)
            ? flags[i]
            : null,
      ),
  ];
}
