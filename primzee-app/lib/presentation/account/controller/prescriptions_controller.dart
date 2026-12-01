import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/list_controller.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/widgets/feedback.dart';
import 'package:primzee/widgets/prescription_sheet.dart';

/// Saved prescriptions ("Mine", a family member's): each eye's power, who prescribed it, until when. The product
/// page fills the power picker from one.
class PrescriptionsController extends ListController {
  @override
  String get path => '/api/v1/store/me/prescriptions';

  final name = TextEditingController();
  final prescriber = TextEditingController();
  final right = RxnString();
  final left = RxnString();
  final expires = RxnString();
  int? _editing;

  void edit([Map<String, dynamic>? rx]) {
    _editing = rx?['id'] as int?;
    name.text = '${rx?['profile_name'] ?? ''}';
    prescriber.text = '${rx?['prescriber_name'] ?? ''}';
    right.value = rx?['right_sphere'] as String?;
    left.value = rx?['left_sphere'] as String?;
    expires.value = rx?['expires_on'] as String?;
    PrescriptionSheet.open(this, editing: _editing != null);
  }

  Future<void> save() async {
    // Said in plain words before it's sent (the API's own is "This field may not be blank").
    if (name.text.trim().isEmpty) {
      return showToast(t('checkout.required', {'field': t('account.rxName').toLowerCase()}));
    }
    final body = {
      'profile_name': name.text.trim(),
      'prescriber_name': prescriber.text.trim(),
      'right_sphere': right.value,
      'left_sphere': left.value,
      'expires_on': expires.value,
    };
    final done = await act(
      () => _editing == null ? ApiService.to.post(path, body) : ApiService.to.patch('$path/$_editing', body),
      done: t('account.rxSaved'),
    );
    if (done) Get.back();
  }

  /// Asks first (it can't be undone), as the website does.
  Future<void> remove(Map rx) async {
    if (!await confirm(t('account.rxDeleteConfirm', {'name': '${rx['profile_name']}'}), t('account.removeAddress'))) {
      return;
    }
    await act(() => ApiService.to.delete('$path/${rx['id']}'));
  }

  @override
  void onClose() {
    name.dispose();
    prescriber.dispose();
    super.onClose();
  }
}
