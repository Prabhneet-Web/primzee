/// One line in the bag: a shade in one power, how many boxes, and its price.
class CartLine {
  CartLine.fromJson(Map<String, dynamic> j)
    : sku = j['sku_code'] as String,
      quantity = (j['quantity'] as num).toInt(),
      reorderDays = (j['reorder_every_days'] as num?)?.toInt(),
      unitPrice = '${j['unit_price']}',
      compareAt = j['compare_at_amount'] as String?,
      total = '${j['line_total']}',
      available = (j['quantity_available'] as num?)?.toInt() ?? 0,
      slug = '${j['product_slug']}',
      name = '${j['product_name']}',
      brand = '${j['brand_name'] ?? ''}',
      variantCode = '${j['variant_code']}',
      shade = '${j['variant_name'] ?? ''}',
      hex = '${j['color_hex'] ?? ''}',
      power = '${(j['attributes'] as Map?)?['lens_power'] ?? '0'}',
      image = '${j['image_url'] ?? ''}';

  final String sku, unitPrice, total, slug, name, brand, variantCode, shade, hex, power, image;
  final String? compareAt;
  final int quantity, available;
  final int? reorderDays;
}
