import 'package:primzee/presentation/product/model/attr.dart';
import 'package:primzee/presentation/product/model/category_crumb.dart';
import 'package:primzee/presentation/product/model/item_detail.dart';
import 'package:primzee/presentation/product/model/media.dart';
import 'package:primzee/presentation/product/model/variant.dart';

/// A product as `/store/products` (list: no SKUs) and `/store/products/{slug}` (detail: SKUs, reviews count,
/// descriptions, its category and item details) send it. One class for both: the list simply leaves the detail-only
/// parts empty.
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
      kind = '${j['product_kind'] ?? 'lenses'}',
      highlights = [for (final h in j['highlights'] as List? ?? const []) '$h'],
      category = j['category'] == null ? null : CategoryCrumb.fromJson(j['category'] as Map<String, dynamic>),
      itemDetails = [
        for (final d in j['item_details'] as List? ?? const []) ItemDetail.fromJson(d as Map<String, dynamic>),
      ],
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

  /// lenses, glasses, lashes or general: which page layout, card and bag words it gets.
  final String kind;

  /// The attribute codes that stand out ("frame_shape", "lash_curl"), in Admin's order (see [highlightLabels]).
  final List<String> highlights;

  /// Detail only.
  final CategoryCrumb? category;
  final List<ItemDetail> itemDetails;
  final String? compareAtFrom;
  final bool inStock;
  final List<Attr> attributes;
  final List<Variant> variants;
  final List<Media> media;
  final num? ratingAverage;
  final int ratingCount;

  Attr? attr(String code) => attributes.where((a) => a.code == code).firstOrNull;

  bool get isLenses => kind == 'lenses';

  /// What stands out about it ("Round", "Full rim"), as the website's highlightsOf.
  List<String> get highlightLabels => [
    for (final code in highlights)
      if (attr(code)?.label case final label? when label.isNotEmpty) label,
  ];

  /// A version's photos, as the website's photosOf: its own before ones every version shares, worn before the
  /// product alone; another version's only when there's nothing else. (Lenses have their own views.)
  List<Media> photos(String variantCode) {
    const worn = ['model', 'eye_closeup', 'packshot', 'gallery'];
    final all = media.where((m) => m.role != 'spin').toList();
    final own = all.where((m) => m.variantCode == null || m.variantCode == variantCode).toList();
    final shared = variants.length > 1 ? 10 : 0; // one version: every photo is its own
    return _ranked(own.isEmpty ? all : own, (m) => (m.variantCode == null ? shared : 0) + worn.indexOf(m.role));
  }

  /// A card's photos, as the website's: frames and lash strips are compared by the product itself, so it comes
  /// first and the face or eye wearing it second.
  List<Media> cardPhotos(String variantCode) {
    if (kind != 'glasses' && kind != 'lashes') return photos(variantCode);
    return _ranked(
      photos(variantCode),
      (m) => m.role == 'packshot' ? 0 : (m.role == 'model' || m.role == 'eye_closeup' ? 1 : 2),
    );
  }

  /// The photos on its page, as the website's ItemView: the product first, then the eye and the face wearing it.
  List<Media> stagePhotos(String variantCode) =>
      _ranked(photos(variantCode), (m) => const ['packshot', 'eye_closeup', 'model', 'gallery'].indexOf(m.role));

  /// Sorted by rank, keeping the order within a rank (a plain sort may not).
  static List<Media> _ranked(List<Media> list, int Function(Media) rank) {
    final sorted = list.indexed.toList()..sort((a, b) => (rank(a.$2) - rank(b.$2)) * 1000 + a.$1 - b.$1);
    return [for (final (_, m) in sorted) m];
  }

  /// A photo by role ("model", "eye_closeup", "packshot"): this shade's own first, else one shared by every shade.
  Media? photo(String role, [String? variantCode]) =>
      media.where((m) => m.role == role && m.variantCode == variantCode).firstOrNull ??
      media.where((m) => m.role == role && m.variantCode == null).firstOrNull;

  int indexOfShade(String? code) => variants.indexWhere((v) => v.code == code).clamp(0, variants.length - 1);
}
