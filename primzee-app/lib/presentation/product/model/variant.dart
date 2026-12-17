import 'package:primzee/presentation/product/model/attr.dart';
import 'package:primzee/presentation/product/model/sku.dart';

class Variant {
  Variant.fromJson(Map<String, dynamic> j)
    : code = j['variant_code'] as String,
      name = '${j['variant_name'] ?? ''}',
      hex = '${j['color_hex'] ?? ''}',
      attributes = attrsFrom(j['attributes']),
      inStock = j['in_stock'] == true,
      tryOn = j['vto_available'] == true,
      skus = [for (final s in j['skus'] as List? ?? const []) Sku.fromJson(s as Map<String, dynamic>)];

  final String code, name, hex;
  final List<Attr> attributes;
  final bool inStock, tryOn;
  final List<Sku> skus;

  Attr? attr(String code) => attributes.where((a) => a.code == code).firstOrNull;
}
