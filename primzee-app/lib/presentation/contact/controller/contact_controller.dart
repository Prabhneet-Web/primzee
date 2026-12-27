import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

import 'package:primzee/services/api_error.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/phone.dart';
import 'package:primzee/widgets/feedback.dart';

/// Contact and complaints: name, email, mobile, a topic staff list in Admin, an order number and the message.
class ContactController extends GetxController {
  final name = TextEditingController();
  final email = TextEditingController();
  final phone = TextEditingController();
  final order = TextEditingController();
  final message = TextEditingController();
  final topic = RxnString();
  final errors = <String, String>{}.obs;
  final busy = false.obs;

  @override
  void onInit() {
    super.onInit();
    final me = AuthService.to.me.value ?? const {};
    name.text = '${me['first_name'] ?? ''} ${me['last_name'] ?? ''}'.trim();
    email.text = '${me['email'] ?? ''}';
    phone.text = '${me['phone_number'] ?? ''}';
    // The first topic chosen to start with, as the website's form does (staff set the list in Admin).
    final first = (ConfigService.to.config['contact_topics'] as List? ?? const []).firstOrNull;
    if (first is Map) topic.value = '${first['value']}';
  }

  Future<void> send() async {
    // The required fields checked here first, in plain words, as the website's form does in the browser.
    final found = <String, String>{
      for (final (key, field, label) in [('name', name, 'info.name'), ('message', message, 'info.message')])
        if (field.text.trim().isEmpty) key: t('checkout.required', {'field': t(label).toLowerCase()}),
      // An email or a mobile: many shoppers here would rather be answered on WhatsApp.
      if (email.text.trim().isEmpty && phone.text.trim().isEmpty) 'email': t('info.emailOrPhone'),
      if (email.text.trim().isNotEmpty && !RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(email.text.trim()))
        'email': t('checkout.invalidEmail'),
      if ((topic.value ?? '').isEmpty) 'topic': t('checkout.required', {'field': t('info.topic').toLowerCase()}),
    };
    errors.assignAll(found);
    if (found.isNotEmpty) return;
    busy.value = true;
    try {
      await ApiService.to.post('/api/v1/store/contact', {
        'name': name.text.trim(),
        'email': email.text.trim(),
        'phone_number': phone.text.trim().isEmpty ? '' : e164(phone.text),
        'topic': topic.value ?? '',
        'order_number': order.text.trim(),
        'message': message.text.trim(),
      });
      message.clear();
      showToast(t('info.sent'));
      Get.back();
    } on ApiError catch (e) {
      errors.assignAll(e.fields);
      if (e.fields.isEmpty) showToast(e.message.isEmpty ? t('bag.failed') : e.message, error: true);
    } catch (_) {
      showToast(t('bag.failed'), error: true);
    } finally {
      busy.value = false;
    }
  }

  @override
  void onClose() {
    for (final field in [name, email, phone, order, message]) {
      field.dispose();
    }
    super.onClose();
  }
}
