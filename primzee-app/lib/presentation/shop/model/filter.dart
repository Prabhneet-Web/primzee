import 'package:primzee/presentation/shop/model/filter_option.dart';
import 'package:primzee/utils/formatters.dart';

/// A filter staff set up (colour family, wear, frame shape, lash curl…) with the options products carry, and where
/// it shows: `lead` the first row of pictures, `main` in Filters, `more` under More filters, '' nowhere.
class Filter {
  Filter.fromJson(Map<String, dynamic> j)
    : code = j['attribute_code'] as String,
      name = '${j['attribute_name'] ?? ''}',
      dataType = '${j['data_type'] ?? ''}',
      unit = '${j['unit_code'] ?? ''}',
      place = '${j['filter_place'] ?? ''}',
      options = [for (final o in j['options'] as List? ?? const []) FilterOption.fromJson(o as Map<String, dynamic>)];

  final String code, name, dataType, unit, place;
  final List<FilterOption> options;

  bool get yesNo => dataType == 'boolean';

  /// A choice in words: "Full rim", "−2.00", or the filter's own name for a yes ("Polarised").
  String labelOf(String value) => yesNo
      ? name
      : dataType == 'number'
      ? power(value)
      : options.where((o) => o.value == value).firstOrNull?.label ?? value;
}
