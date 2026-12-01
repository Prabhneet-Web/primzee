/// A small fake catalogue in the API's own shapes: one product, two shades, three powers (one sold out).
Map<String, Object> catalogue() {
  Map<String, Object> attr(String code, String value, String label, [String hex = '']) => {
    'attribute_code': code,
    'attribute_name': code,
    'unit_code': '',
    'value': value,
    'value_label': label,
    'color_hex': hex,
  };
  Map<String, Object?> sku(String power, int left) => {
    'sku_code': 'PRZ-DSM-$power',
    'price_amount': '129.000',
    'compare_at_amount': null,
    'currency_code': 'QAR',
    'quantity_available': left,
    'attributes': {'lens_power': power, 'pack_quantity': '10'},
  };
  Map<String, Object> shade(String code, String name, String hex, [bool skus = false]) => {
    'variant_code': code,
    'variant_name': name,
    'color_hex': hex,
    'attributes': [attr('lens_color', code, name, hex), attr('color_family', 'gray', 'Gray', hex)],
    'in_stock': true,
    'vto_available': false,
    if (skus) 'skus': [sku('0', 10), sku('-1', 2), sku('-2', 0)],
  };
  Map<String, Object?> product([bool detail = false]) => {
    'product_slug': 'diamond-silver-mist',
    'product_name': 'Diamond Silver Mist',
    'brand_name': 'PuraLenses',
    'short_description': 'A cool silver-gray shade.',
    'price_from': '129.000',
    'compare_at_from': null,
    'currency_code': 'QAR',
    'in_stock': true,
    'attributes': [attr('replacement_schedule', 'daily', 'Daily')],
    'variants': [shade('SILVER', 'Silver Gray', '#839298', detail), shade('PEARL', 'Pearl Gray', '#AEB9BD', detail)],
    'media': <Object>[],
    if (detail) ...{
      'long_description': '',
      'rating': {'average': null, 'count': 0},
    },
  };
  return {
    '/api/v1/store/products': {
      'count': 1,
      'results': [product()],
    },
    '/api/v1/store/products/diamond-silver-mist': product(true),
    '/api/v1/store/filters': {
      'attributes': [
        {
          'attribute_code': 'color_family',
          'attribute_name': 'Colour family',
          'options': [
            {'value': 'gray', 'value_label': 'Gray', 'color_hex': '#839298', 'image_url': '', 'product_count': 1},
          ],
        },
      ],
      'price_min': '129.000',
      'price_max': '129.000',
    },
    '/api/v1/store/banners': <Object>[],
    '/api/v1/store/cart': {'lines': <Object>[], 'item_count': 0, 'subtotal': '0', 'total': '0'},
    // A quote for checkout: one box, one delivery option, card or cash on delivery.
    '/api/v1/store/checkout/quote': {
      'lines': <Object>[],
      'item_count': 1,
      'subtotal': '129.000',
      'discount': '0',
      'shipping': '0',
      'total': '129.000',
      'amount_due': '129.000',
      'shipping_method_code': 'standard',
      'shipping_options': [
        {
          'method_code': 'standard',
          'method_name': 'Standard delivery',
          'carrier_code': 'aramex',
          'amount': '0',
          'estimated_days_min': 3,
          'estimated_days_max': 5,
          'available': true,
          'note': '',
        },
      ],
      'payment_methods': ['card', 'cash_on_delivery'],
      'cod_available': true,
      'delivery_days': <Object>[],
      'pickup_points': <Object>[],
    },
    // Adding boxes answers with the priced bag.
    '/api/v1/store/cart/items': {
      'lines': [
        {
          'sku_code': 'PRZ-DSM-0',
          'quantity': 1,
          'unit_price': '129.000',
          'line_total': '129.000',
          'quantity_available': 10,
          'product_slug': 'diamond-silver-mist',
          'product_name': 'Diamond Silver Mist',
          'brand_name': 'PuraLenses',
          'variant_code': 'SILVER',
          'variant_name': 'Silver Gray',
          'color_hex': '#839298',
          'attributes': {'lens_power': '0'},
          'image_url': '',
        },
      ],
      'item_count': 1,
      'subtotal': '129.000',
      'total': '129.000',
    },
  };
}
