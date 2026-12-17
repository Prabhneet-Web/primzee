/// A category the shop sells now (switched on in Admin › Categories, with a live product), in Admin's order.
class ShopCategory {
  ShopCategory.fromJson(Map<String, dynamic> j)
    : slug = '${j['category_slug']}',
      name = '${j['category_name'] ?? ''}',
      description = '${j['description'] ?? ''}',
      image = '${j['image_url'] ?? ''}',
      kind = '${j['product_kind'] ?? 'general'}',
      productCount = (j['product_count'] as num?)?.toInt() ?? 0;

  final String slug, name, description, image, kind;
  final int productCount;
}
