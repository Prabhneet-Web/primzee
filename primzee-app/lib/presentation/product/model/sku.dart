/// One box you can buy: a shade in one power.
class Sku {
  Sku.fromJson(Map<String, dynamic> j)
    : code = j['sku_code'] as String,
      price = '${j['price_amount'] ?? ''}',
      compareAt = j['compare_at_amount'] as String?,
      available = (j['quantity_available'] as num?)?.toInt() ?? 0,
      specs = {for (final e in (j['attributes'] as Map? ?? const {}).entries) '${e.key}': '${e.value}'};

  final String code, price;
  final String? compareAt;
  final int available;
  final Map<String, String> specs;

  String get power => specs['lens_power'] ?? '';
}
