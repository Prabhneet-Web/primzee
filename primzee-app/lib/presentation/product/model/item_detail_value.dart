/// One value an item detail takes ("C", "12 mm", "5 pairs"), with staff's words about it.
class ItemDetailValue {
  ItemDetailValue.fromJson(Map<String, dynamic> j)
    : value = '${j['value'] ?? ''}',
      label = '${j['value_label'] ?? ''}',
      description = '${j['description'] ?? ''}';

  final String value, label, description;
}
