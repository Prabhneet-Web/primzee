/// One choice in a filter (a colour, a wear) with how many products carry it.
class FilterOption {
  FilterOption.fromJson(Map<String, dynamic> j)
    : value = '${j['value']}',
      label = '${j['value_label'] ?? ''}',
      hex = '${j['color_hex'] ?? ''}',
      description = '${j['description'] ?? ''}',
      image = '${j['image_url'] ?? ''}',
      count = (j['product_count'] as num?)?.toInt() ?? 0;

  final String value, label, hex, description, image;
  final int count;
}
