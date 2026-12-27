import 'package:get/get.dart';

import 'package:primzee/presentation/shop/controller/shop_controller.dart';
import 'package:primzee/services/api_service.dart';

/// The Filters sheet's choices until "Show results", and how many products they would give.
class FilterDraft extends GetxController {
  FilterDraft(this.shop) : picks = {...shop.picks}.obs, maxPrice = shop.maxPrice.value.obs;

  final ShopController shop;
  final RxMap<String, String> picks;
  final Rx<int?> maxPrice;
  final found = RxnInt();
  var _asked = 0;

  @override
  void onInit() {
    super.onInit();
    _count();
    for (final change in <RxInterface>[picks, maxPrice]) {
      debounce(change, (_) => _count(), time: const Duration(milliseconds: 200));
    }
  }

  Future<void> _count() async {
    final asked = ++_asked;
    try {
      final data = await ApiService.to.get(
        '/api/v1/store/products',
        query: {...shop.asks(picks, maxPrice.value), 'page_size': '1'},
      );
      if (asked == _asked) found.value = ((data as Map)['count'] as num?)?.toInt();
    } catch (_) {
      if (asked == _asked) found.value = null; // offline: the button goes without
    }
  }

  /// The chosen one again takes it off.
  void pick(String code, String? value) =>
      value == null || picks[code] == value ? picks.remove(code) : picks[code] = value;

  /// All but the choice in the band's pictures.
  void clear() {
    picks.removeWhere((code, _) => code != shop.lead?.code);
    maxPrice.value = null;
  }

  void apply() {
    shop.apply(picks, maxPrice.value);
    Get.back();
  }
}
