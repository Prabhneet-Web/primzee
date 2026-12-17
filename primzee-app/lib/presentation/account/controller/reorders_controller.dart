import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/list_controller.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/widgets/feedback.dart';

/// Subscribe & reorder plans: a reminder with the bag ready every N days (nothing is charged on its own). Reorder
/// now, change how often, pause, resume, stop.
class ReordersController extends ListController {
  @override
  String get path => '/api/v1/store/me/reorders';

  Future<void> refill(Map plan) async {
    if (!await act(() => ApiService.to.post('$path/${plan['id']}/refill'))) return;
    await CartService.to.load();
    Get.until((route) => route.isFirst);
    MainNavigationController.to.tab.value = MainNavigationController.bag;
  }

  Future<void> every(Map plan, int days) =>
      act(() => ApiService.to.patch('$path/${plan['id']}', {'interval_days': days}));

  /// Stopping asks first, as the website does; pause and resume don't.
  Future<void> status(Map plan, String to) async {
    if (to == 'cancelled' && !await confirm(t('account.reorderStopConfirm'), t('account.reorderStop'))) return;
    await act(
      () => ApiService.to.patch('$path/${plan['id']}', {'plan_status': to}),
      done: to == 'cancelled' ? t('account.reorderStopped') : null,
    );
  }
}
