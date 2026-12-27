import 'package:get/get.dart';

import 'package:primzee/services/api_error.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/widgets/feedback.dart';

/// What every account list shares (orders, addresses, prescriptions, reminders, reorders, wallet activity): load
/// the shopper's rows from one address, and run a change with the API's reason shown when it's refused.
abstract class ListController extends GetxController {
  /// The API address the rows come from (`/api/v1/store/me/addresses`).
  String get path;

  final items = <Map<String, dynamic>>[].obs;
  final loading = true.obs;
  final failed = false.obs;
  final busy = false.obs;

  @override
  void onInit() {
    super.onInit();
    load();
  }

  Future<void> load() async {
    try {
      final data = await ApiService.to.get(path);
      final rows = data is Map ? data['results'] as List? ?? const [] : data as List;
      items.value = [for (final r in rows) Map<String, dynamic>.from(r as Map)];
      failed.value = false;
    } catch (_) {
      failed.value = items.isEmpty;
    }
    loading.value = false;
  }

  /// A change, then the list again. True when it went through; [done] is said on success. A tap while another
  /// change is on its way is ignored (a double tap on Reorder now would fill the bag twice).
  Future<bool> act(Future<void> Function() call, {String? done}) async {
    if (busy.value) return false;
    busy.value = true;
    try {
      await call();
      if (done != null) showToast(done);
      await load();
      return true;
    } on ApiError catch (e) {
      showToast(e.fields.values.firstOrNull ?? (e.message.isEmpty ? t('bag.failed') : e.message), error: true);
      return false;
    } catch (_) {
      showToast(t('bag.failed'), error: true);
      return false;
    } finally {
      busy.value = false;
    }
  }
}
