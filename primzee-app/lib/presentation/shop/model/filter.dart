import 'package:primzee/presentation/shop/model/filter_option.dart';

/// A filter staff set up (colour family, wear, effect, power…) with the options products carry.
class Filter {
  Filter.fromJson(Map<String, dynamic> j)
    : code = j['attribute_code'] as String,
      name = '${j['attribute_name'] ?? ''}',
      options = [for (final o in j['options'] as List? ?? const []) FilterOption.fromJson(o as Map<String, dynamic>)];

  final String code, name;
  final List<FilterOption> options;
}
