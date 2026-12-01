import 'package:get/get.dart';

import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/shop_service.dart';

/// The two styles picked to compare, in full (their powers come with the detail).
class CompareController extends GetxController {
  final products = <Product>[].obs;
  final loading = true.obs;
  final failed = false.obs;

  @override
  void onInit() {
    super.onInit();
    ever(ShopService.to.compare, (_) => load());
    load();
  }

  Future<void> load() async {
    loading.value = true;
    failed.value = false;
    try {
      final slugs = ShopService.to.compare.take(2);
      final found = await Future.wait(slugs.map((s) => ApiService.to.get('/api/v1/store/products/$s')));
      products.value = [for (final p in found) ?Product.sellable(p as Map<String, dynamic>)];
    } catch (_) {
      failed.value = true;
    }
    loading.value = false;
  }
}
