import 'package:primzee/presentation/product/model/attr.dart';
import 'package:primzee/presentation/product/model/media.dart';
import 'package:primzee/presentation/product/model/variant.dart';

/// A product as `/store/products` (list: no SKUs) and `/store/products/{slug}` (detail: SKUs, reviews count,
/// descriptions) send it. One class for both: the list simply leaves the detail-only parts empty.
class Product {
  /// The product, or null when none of its shades is on sale (all switched off in Admin after it went live): the
  /// shop can't sell it, so lists leave it out rather than show a card with no shade.
  static Product? sellable(Map<String, dynamic> j) {
    final p = Product.fromJson(j);
    return p.variants.isEmpty ? null : p;
  }

  Product.fromJson(Map<String, dynamic> j)
    : slug = j['product_slug'] as String,
      name = j['product_name'] as String,
      brand = '${j['brand_name'] ?? ''}',
      shortDescription = '${j['short_description'] ?? ''}',
      longDescription = '${j['long_description'] ?? ''}',
      priceFrom = '${j['price_from'] ?? ''}',
      compareAtFrom = j['compare_at_from'] as String?,
      inStock = j['in_stock'] == true,
      attributes = attrsFrom(j['attributes']),
      variants = [for (final v in j['variants'] as List? ?? const []) Variant.fromJson(v as Map<String, dynamic>)],
      media = [for (final m in j['media'] as List? ?? const []) Media.fromJson(m as Map<String, dynamic>)],
      ratingAverage = num.tryParse('${(j['rating'] as Map?)?['average']}'),
      ratingCount = ((j['rating'] as Map?)?['count'] as num?)?.toInt() ?? 0;

  final String slug, name, brand, shortDescription, longDescription, priceFrom;
  final String? compareAtFrom;
  final bool inStock;
  final List<Attr> attributes;
  final List<Variant> variants;
  final List<Media> media;
  final num? ratingAverage;
  final int ratingCount;

  Attr? attr(String code) => attributes.where((a) => a.code == code).firstOrNull;

  /// A photo by role ("model", "eye_closeup", "packshot"): this shade's own first, else one shared by every shade.
  Media? photo(String role, [String? variantCode]) =>
      media.where((m) => m.role == role && m.variantCode == variantCode).firstOrNull ??
      media.where((m) => m.role == role && m.variantCode == null).firstOrNull;

  int indexOfShade(String? code) => variants.indexWhere((v) => v.code == code).clamp(0, variants.length - 1);
}
