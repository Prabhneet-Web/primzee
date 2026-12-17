import 'package:primzee/presentation/shop/model/filter.dart';
import 'package:primzee/services/api_service.dart';

/// One category's filters as staff set them in Admin (`/store/filters?category=`), with its price range rounded to 5.
class CategoryFilters {
  CategoryFilters.fromJson(Map<String, dynamic> j)
    : attributes = [for (final f in j['attributes'] as List? ?? const []) Filter.fromJson(f as Map<String, dynamic>)],
      priceMin = (num.parse('${j['price_min'] ?? 0}') / 5).floor() * 5,
      priceMax = (num.parse('${j['price_max'] ?? 0}') / 5).ceil() * 5,
      from = j['price_min'] as String?;

  final List<Filter> attributes;
  final int priceMin, priceMax;

  /// The lowest price as the API sends it ("starting price"), not rounded.
  final String? from;

  /// The first filter row (frame shape, lash style), as the website's leadOf.
  Filter? get lead => attributes.where((f) => f.place == 'lead').firstOrNull;

  /// Throws the API's error: `category_off` (with its message) when staff switched the category off.
  static Future<CategoryFilters> fetch(String slug) async => CategoryFilters.fromJson(
    Map<String, dynamic>.from(await ApiService.to.get('/api/v1/store/filters', query: {'category': slug}) as Map),
  );
}
