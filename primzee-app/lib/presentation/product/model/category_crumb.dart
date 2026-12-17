/// The category a product page belongs to, with the rules staff set for it in Admin › Categories: whether it can be
/// subscribed to, the return condition and the safety note shoppers read.
class CategoryCrumb {
  CategoryCrumb.fromJson(Map<String, dynamic> j)
    : slug = '${j['category_slug'] ?? ''}',
      name = '${j['category_name'] ?? ''}',
      kind = '${j['product_kind'] ?? 'lenses'}',
      canReorder = j['can_reorder'] != false,
      returnCondition = '${j['return_condition'] ?? ''}',
      safetyNote = '${j['safety_note'] ?? ''}';

  final String slug, name, kind, returnCondition, safetyNote;
  final bool canReorder;
}
