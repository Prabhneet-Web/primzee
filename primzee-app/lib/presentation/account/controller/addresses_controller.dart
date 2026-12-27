import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/list_controller.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/phone.dart';
import 'package:primzee/widgets/address_sheet.dart';
import 'package:primzee/widgets/feedback.dart';

/// Saved Qatar addresses: add, edit, make one the default (checkout starts from it), remove.
class AddressesController extends ListController {
  static const names = [
    'address_label',
    'recipient_name',
    'phone_number',
    'city',
    'zone_number',
    'street_number',
    'building_number',
    'unit_number',
    'address_line',
  ];

  @override
  String get path => '/api/v1/store/me/addresses';

  final form = {for (final name in names) name: TextEditingController()};
  final asDefault = false.obs;
  int? _editing;

  void edit([Map<String, dynamic>? address]) {
    _editing = address?['id'] as int?;
    // A new address starts as the shopper's own name and mobile, as the website's form.
    final me = AuthService.to.me.value ?? const {};
    final own = {
      'recipient_name': '${me['first_name'] ?? ''} ${me['last_name'] ?? ''}'.trim(),
      'phone_number': '${me['phone_number'] ?? ''}',
    };
    for (final name in names) {
      form[name]!.text = '${address?[name] ?? (address == null ? own[name] ?? '' : '')}';
    }
    asDefault.value = address?['is_default_shipping'] == true || items.isEmpty;
    AddressSheet.open(this, editing: _editing != null);
  }

  Future<void> save() async {
    // What the API needs, said plainly before sending (its own words are a generic "may not be blank").
    for (final (name, label) in [
      ('recipient_name', 'checkout.recipient'),
      ('phone_number', 'checkout.phone'),
      ('city', 'checkout.city'),
    ]) {
      if (form[name]!.text.trim().isEmpty) {
        return showToast(t('checkout.required', {'field': t(label).toLowerCase()}), error: true);
      }
    }
    if (!validPhone(form['phone_number']!.text)) return showToast(t('checkout.invalidPhone'), error: true);
    final body = {
      for (final name in names) name: form[name]!.text.trim(),
      'phone_number': e164(form['phone_number']!.text),
      'is_default_shipping': asDefault.value,
    };
    final done = await act(
      () => _editing == null ? ApiService.to.post(path, body) : ApiService.to.patch('$path/$_editing', body),
      done: _editing == null ? t('account.addressAdded') : t('account.addressSaved'),
    );
    if (done) Get.back();
  }

  Future<void> makeDefault(Map address) =>
      act(() => ApiService.to.patch('$path/${address['id']}', {'is_default_shipping': true}));

  /// Asks first (it can't be undone), as the website does.
  Future<void> remove(Map address) async {
    if (!await confirm(t('account.removeAddressConfirm'), t('account.removeAddress'))) return;
    await act(() => ApiService.to.delete('$path/${address['id']}'));
  }

  @override
  void onClose() {
    for (final field in form.values) {
      field.dispose();
    }
    super.onClose();
  }
}
