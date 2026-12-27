/// One line in the bag: an item (a shade in one power, a frame in one size…), how many, and its price. Glasses with
/// prescription lenses are a line of their own, keyed "SKU~n"; every other line's key is its SKU.
class CartLine {
  CartLine.fromJson(Map<String, dynamic> j)
    : sku = j['sku_code'] as String,
      key = '${j['line_key'] ?? j['sku_code']}',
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
      power = '${(j['attributes'] as Map?)?['lens_power'] ?? ''}',
      pack = '${(j['attributes'] as Map?)?['pack_quantity'] ?? ''}',
      label = '${j['item_label'] ?? ''}',
      kind = '${j['product_kind'] ?? 'lenses'}',
      canReorder = j['can_reorder'] != false,
      lenses = (j['lenses'] as Map?)?.cast<String, dynamic>(),
      image = '${j['image_url'] ?? ''}';

  final String sku, unitPrice, total, slug, name, brand, variantCode, shade, hex, image;

  /// The line's address in the bag API (/store/cart/items/{key}).
  final String key;

  /// A lens's power ("0": none); '' for anything that isn't a lens.
  final String power;

  /// How many lenses are in its box; '' for anything else.
  final String pack;

  /// The item in short ("52-18-145", "C · 12 mm"); itemText in formatters.dart words it.
  final String label;

  /// lenses, glasses, lashes or general.
  final String kind;

  /// Its category can be subscribed to (Admin › Categories).
  final bool canReorder;

  /// The prescription lenses made for these glasses: package_name, extras, prescription_name, price, problem…
  final Map<String, dynamic>? lenses;
  final String? compareAt;
  final int quantity, available;
  final int? reorderDays;

  /// What it costs before a code, as the website: with one, [total] is less, and the lines wouldn't add up to the
  /// Subtotal under them (the code has its own row).
  num get price => (num.tryParse(unitPrice) ?? 0) * quantity;
}
