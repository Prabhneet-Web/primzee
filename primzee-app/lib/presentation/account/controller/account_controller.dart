import 'package:get/get.dart';

import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/auth_service.dart';

/// The Account tab's strip: wallet balance and points at a glance, fetched whenever the shopper signs in.
class AccountController extends GetxController {
  final wallet = Rxn<Map<String, dynamic>>();
  final rewards = Rxn<Map<String, dynamic>>();

  @override
  void onInit() {
    super.onInit();
    ever(AuthService.to.me, (_) => load());
    load();
  }

  Future<void> load() async {
    if (!AuthService.to.signedIn) {
      wallet.value = rewards.value = null;
      return;
    }
    try {
      final [w, r] = await Future.wait([
        ApiService.to.get('/api/v1/store/me/wallet'),
        ApiService.to.get('/api/v1/store/me/rewards'),
      ]);
      wallet.value = Map<String, dynamic>.from(w as Map);
      rewards.value = Map<String, dynamic>.from(r as Map);
    } catch (_) {
      // The strip simply stays hidden.
    }
  }
}
