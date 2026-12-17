/// A product fact (wear, effect, colour…). Codes are the catalogue's; labels arrive in the shopper's language.
class Attr {
  Attr.fromJson(Map<String, dynamic> j)
    : code = j['attribute_code'] as String,
      name = '${j['attribute_name'] ?? ''}',
      value = '${j['value'] ?? ''}',
      label = '${j['value_label'] ?? ''}',
      hex = '${j['color_hex'] ?? ''}';

  final String code, name, value, label, hex;
}

/// The API's attribute list as facts.
List<Attr> attrsFrom(Object? list) => [
  for (final a in list as List? ?? const []) Attr.fromJson(a as Map<String, dynamic>),
];
