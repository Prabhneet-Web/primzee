import 'package:get/get.dart';

import 'package:primzee/services/api_service.dart';

/// Rewards: points and their worth, the level and the next, points on the way, when they expire, the history, and
/// the referral code to share.
class RewardsController extends GetxController {
  final rewards = Rxn<Map<String, dynamic>>();
  final failed = false.obs;

  @override
  void onInit() {
    super.onInit();
    load();
  }

  Future<void> load() async {
    try {
      rewards.value = Map<String, dynamic>.from(await ApiService.to.get('/api/v1/store/me/rewards') as Map);
      failed.value = false;
    } catch (_) {
      failed.value = rewards.value == null;
    }
  }
}
