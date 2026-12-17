import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:get/get.dart';
import 'package:image_picker/image_picker.dart';

import 'package:primzee/presentation/account/controller/list_controller.dart';
import 'package:primzee/services/api_error.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/latin_digits.dart';
import 'package:primzee/widgets/feedback.dart';
import 'package:primzee/widgets/prescription_sheet.dart';

/// Saved prescriptions ("Mine", a family member's), as the website's RxForm (Prescriptions.tsx): each eye's SPH, CYL
/// and AXIS (ADD and prism folded away), the PD, who prescribed it and when, and a photo of the paper one. The product
/// page fills the lens power picker from the sphere; glasses are made from all of it.
class PrescriptionsController extends ListController {
  @override
  String get path => '/api/v1/store/me/prescriptions';

  final name = TextEditingController();
  final prescriber = TextEditingController();

  /// The typed numbers, by the API's names: each eye's AXIS, and the PD (one, or one per eye).
  final typed = {
    for (final k in const ['right_axis', 'left_axis', 'pd', 'right_pd', 'left_pd']) k: TextEditingController(),
  };

  /// The chosen values, by the API's names: each eye's sphere, cylinder, add, prism and base, and the two dates.
  final picked = <String, String?>{}.obs;
  final eachEye = false.obs;
  final fileId = RxnInt();
  final uploading = false.obs;
  final consent = false.obs;

  /// The API's problems by field (and ours: a missing name, no consent for glasses), said under the field.
  final errors = <String, String>{}.obs;

  /// Being saved for glasses (an optician's question): agreeing to the optician using it is needed.
  bool glasses = false;
  void Function(Map<String, dynamic> saved)? _onSaved;
  int? _editing;

  static const sides = ['right', 'left'];
  static const chosen = ['sphere', 'cylinder', 'add', 'prism', 'base'];

  /// A photo from the phone's library (tests swap it). Resized JPEG: an iPhone's HEIC becomes one the API reads, under
  /// its 8 MB.
  Future<XFile?> Function() pickPhoto = () =>
      ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 2400, imageQuality: 85);

  /// "-2.25" as the lists hold it ("-2.25", "1.00"); the API may send "-2.250".
  static String? _fixed(Object? v) => v == null ? null : num.tryParse('$v')?.toStringAsFixed(2);

  Future<void> edit([
    Map<String, dynamic>? rx,
    bool glasses = false,
    void Function(Map<String, dynamic> saved)? onSaved,
  ]) {
    _editing = rx?['id'] as int?;
    this.glasses = glasses;
    _onSaved = onSaved;
    name.text = '${rx?['profile_name'] ?? ''}';
    prescriber.text = '${rx?['prescriber_name'] ?? ''}';
    for (final MapEntry(:key, :value) in typed.entries) {
      value.text = '${rx?[key] ?? ''}';
    }
    picked.value = {
      for (final side in sides)
        for (final k in chosen)
          '${side}_$k': k == 'base' ? (rx?['${side}_base'] as String?) : _fixed(rx?['${side}_$k']),
      'issued_on': rx?['issued_on'] as String?,
      'expires_on': rx?['expires_on'] as String?,
    };
    eachEye.value = rx?['pd'] == null && rx?['right_pd'] != null;
    fileId.value = rx?['file_id'] as int?;
    consent.value = rx?['consented'] == true;
    errors.clear();
    return PrescriptionSheet.open(this, editing: _editing != null);
  }

  Future<void> attach() async {
    final photo = await pickPhoto();
    if (photo == null) return;
    uploading.value = true;
    errors.remove('file_id');
    try {
      final file = await ApiService.to.upload(
        '/api/v1/store/me/prescription-files',
        await photo.readAsBytes(),
        photo.name,
      );
      fileId.value = (file as Map)['id'] as int?;
    } on ApiError catch (e) {
      errors['file_id'] = e.fields.values.firstOrNull ?? (e.message.isEmpty ? t('bag.failed') : e.message);
    } catch (_) {
      errors['file_id'] = t('bag.failed'); // the network dropped: they can try again
    }
    uploading.value = false;
  }

  Future<void> save() async {
    if (busy.value || uploading.value) return;
    errors.clear();
    // Said in plain words before it's sent (the API's own is "This field may not be blank").
    if (name.text.trim().isEmpty) {
      errors['profile_name'] = t('checkout.required', {'field': t('account.rxName').toLowerCase()});
    }
    if (glasses && !consent.value) errors['consent'] = t('account.rxConsentNeeded');
    if (errors.isNotEmpty) return;
    String? text(String k) => typed[k]!.text.trim().isEmpty ? null : LatinDigits.convert(typed[k]!.text.trim());
    final body = {
      'profile_name': name.text.trim(),
      'prescriber_name': prescriber.text.trim(),
      for (final side in sides) ...{
        for (final k in chosen.take(4)) '${side}_$k': picked['${side}_$k'],
        '${side}_axis': int.tryParse(text('${side}_axis') ?? ''),
        '${side}_base': picked['${side}_base'] ?? '',
      },
      'pd': eachEye.value ? null : text('pd'),
      'right_pd': eachEye.value ? text('right_pd') : null,
      'left_pd': eachEye.value ? text('left_pd') : null,
      'issued_on': picked['issued_on'],
      'expires_on': picked['expires_on'],
      'file_id': fileId.value,
      'consent': consent.value,
    };
    busy.value = true;
    try {
      final saved = Map<String, dynamic>.from(
        await (_editing == null ? ApiService.to.post(path, body) : ApiService.to.patch('$path/$_editing', body)) as Map,
      );
      Get.back();
      // Saved for an optician's question: the order says what happens next instead.
      if (_onSaved case final then?) {
        then(saved);
      } else {
        showToast(t('account.rxSaved'));
      }
      unawaited(load());
    } on ApiError catch (e) {
      errors.value = e.fields.isNotEmpty ? e.fields : {'profile_name': e.message.isEmpty ? t('bag.failed') : e.message};
    } catch (_) {
      errors.value = {'profile_name': t('bag.failed')};
    } finally {
      busy.value = false;
    }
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
    for (final c in typed.values) {
      c.dispose();
    }
    super.onClose();
  }
}
