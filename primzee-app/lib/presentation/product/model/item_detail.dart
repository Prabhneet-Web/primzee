import 'package:primzee/presentation/product/model/item_detail_value.dart';

/// What a product's items differ by (a lash's curl, length and pack; a frame's measurements). A choice is something
/// the shopper picks; the rest are facts shown with the item.
class ItemDetail {
  ItemDetail.fromJson(Map<String, dynamic> j)
    : code = '${j['attribute_code'] ?? ''}',
      name = '${j['attribute_name'] ?? ''}',
      isChoice = j['is_choice'] == true,
      values = [for (final v in j['values'] as List? ?? const []) ItemDetailValue.fromJson(v as Map<String, dynamic>)];

  final String code, name;
  final bool isChoice;
  final List<ItemDetailValue> values;
}
