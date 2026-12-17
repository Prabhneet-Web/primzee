/// One item you can buy: a lens shade in one power, a frame in one size, a lash in one curl, length and pack.
class Sku {
  Sku.fromJson(Map<String, dynamic> j)
    : code = j['sku_code'] as String,
      price = '${j['price_amount'] ?? ''}',
      compareAt = j['compare_at_amount'] as String?,
      available = (j['quantity_available'] as num?)?.toInt() ?? 0,
      label = '${j['item_label'] ?? ''}',
      specs = {for (final e in (j['attributes'] as Map? ?? const {}).entries) '${e.key}': '${e.value}'};

  final String code, price;

  /// The item in short, as staff named it: "−2.00 · 10 lenses", "52-18-145", "C · 12 mm · 1 pair".
  final String label;
  final String? compareAt;
  final int available;
  final Map<String, String> specs;

  String get power => specs['lens_power'] ?? '';
}
