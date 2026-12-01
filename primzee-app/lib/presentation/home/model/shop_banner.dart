import 'package:primzee/services/api_service.dart';

/// A banner staff place in Admin › Banners: a picture (and its phone version) or just words, with a link.
class ShopBanner {
  ShopBanner.fromJson(Map<String, dynamic> j)
    : title = '${j['banner_title'] ?? ''}',
      image = '${j['image_url'] ?? ''}',
      phoneImage = '${j['mobile_image_url'] ?? ''}',
      link = '${j['link_url'] ?? ''}';

  final String title, image, phoneImage, link;

  /// The banners in one place on the shop ("home_hero", "category_top"). None when the API can't be reached.
  static Future<List<ShopBanner>> fetch(String placement) async {
    try {
      final list = await ApiService.to.get('/api/v1/store/banners', query: {'placement': placement}) as List;
      return [for (final b in list) ShopBanner.fromJson(b as Map<String, dynamic>)];
    } catch (_) {
      return const [];
    }
  }
}
