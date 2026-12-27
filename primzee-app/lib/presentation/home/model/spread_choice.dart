import 'package:flutter/foundation.dart' show mergeSort;

import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/presentation/shop/model/filter.dart';
import 'package:primzee/widgets/item_density.dart';

/// One frame shape or lash style, and the product shown large for it (none: nothing of it is photographed yet).
/// [worn]: somebody wearing it, up close.
typedef SpreadChoice = ({String value, String label, Product? item, String photo, String worn});

/// The choices of a category's first filter: what Admin says is for women comes first in each, as most of this shop's
/// shoppers are. Lashes go from the lightest style to the fullest.
List<SpreadChoice> spreadChoices(List<Product> products, Filter lead, {required bool lashes}) {
  final people = [
    ...products.where((p) => p.attr('frame_for')?.value == 'women'),
    ...products.where((p) => p.attr('frame_for')?.value != 'women'),
  ];
  String photo(Product? p, String role) => p?.media.where((m) => m.role == role).firstOrNull?.url ?? '';
  final rows = [
    for (final o in lead.options)
      if (people.where((p) => p.attributes.any((a) => a.code == lead.code && a.value == o.value)) case final mine)
        if (mine.where((p) => photo(p, 'packshot').isNotEmpty).firstOrNull case final item)
          (
            ItemDensity.steps.indexOf(mine.firstOrNull?.attr('lash_density')?.value ?? 'medium'),
            (
              value: o.value,
              label: o.label,
              item: item,
              photo: photo(item, 'packshot'),
              worn: photo(item, lashes ? 'eye_closeup' : 'model'),
            ),
          ),
  ];
  if (lashes) mergeSort(rows, compare: (a, b) => a.$1 - b.$1); // Admin's order within one fullness
  return [for (final (_, choice) in rows) choice];
}
