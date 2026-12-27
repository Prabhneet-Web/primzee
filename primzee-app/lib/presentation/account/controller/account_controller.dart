import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/orders_controller.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/auth_service.dart';

/// The Account tab's strip: wallet balance and points at a glance and the newest order on its way, fetched whenever
/// the shopper signs in or opens the tab.
class AccountController extends GetxController {
  final wallet = Rxn<Map<String, dynamic>>();
  final rewards = Rxn<Map<String, dynamic>>();
  final coming = Rxn<Map<String, dynamic>>();

  /// The first answers are on their way.
  final loading = false.obs;

  @override
  void onInit() {
    super.onInit();
    ever(AuthService.to.me, (_) => load());
    ever(MainNavigationController.to.tab, (tab) {
      if (tab == MainNavigationController.account) load();
    });
    load();
  }

  Future<void> load() async {
    if (!AuthService.to.signedIn) {
      wallet.value = rewards.value = coming.value = null;
      return;
    }
    loading.value = wallet.value == null;
    // Together, so nothing moves down when the slowest answer comes; one that fails leaves what was there.
    Future<Object?> ask(String path) async {
      try {
        return await ApiService.to.get(path);
      } catch (_) {
        return null;
      }
    }

    final [w, r, orders] = await Future.wait([
      ask('/api/v1/store/me/wallet'),
      ask('/api/v1/store/me/rewards'),
      ask('/api/v1/store/orders'),
    ]);
    if (w is Map) wallet.value = Map<String, dynamic>.from(w);
    if (r is Map) rewards.value = Map<String, dynamic>.from(r);
    if (orders is List) {
      final next = orders.cast<Map>().where(OrdersController.coming).firstOrNull;
      coming.value = next == null ? null : Map<String, dynamic>.from(next);
    }
    loading.value = false;
  }
}
