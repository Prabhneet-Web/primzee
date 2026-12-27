import 'dart:convert';

import 'package:flutter/widgets.dart';
import 'package:get/get.dart';
import 'package:share_plus/share_plus.dart';

import 'package:primzee/services/api_error.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/widgets/feedback.dart';

/// Profile and preferences (name, email, language, offers by email) and privacy (download everything, delete the
/// account), as Account › Profile and Privacy on the website.
class ProfileController extends GetxController {
  final first = TextEditingController();
  final last = TextEditingController();
  final email = TextEditingController();
  final marketing = false.obs;
  final whatsappOffers = false.obs;
  final busy = false.obs;

  @override
  void onInit() {
    super.onInit();
    final me = AuthService.to.me.value ?? const {};
    first.text = '${me['first_name'] ?? ''}';
    last.text = '${me['last_name'] ?? ''}';
    email.text = '${me['email'] ?? ''}';
    marketing.value = me['marketing_opt_in'] == true;
    whatsappOffers.value = me['whatsapp_offers'] == true;
  }

  Future<void> save() => _try(() async {
    AuthService.to.me.value = Map<String, dynamic>.from(
      await ApiService.to.patch('/api/v1/store/me', {
        'first_name': first.text.trim(),
        'last_name': last.text.trim(),
        'email': email.text.trim(),
        'marketing_opt_in': marketing.value,
        'whatsapp_offers': whatsappOffers.value,
        'preferred_language': WordsService.to.locale.value.languageCode,
      }) as Map,
    );
    showToast(t('account.saved'));
  });

  /// Everything PRIMZEE holds about the shopper, as a file to keep or send (the share sheet saves it).
  Future<void> download() => _try(() async {
    final data = await ApiService.to.post('/api/v1/store/me/data-export');
    final bytes = utf8.encode(const JsonEncoder.withIndent('  ').convert(data));
    await SharePlus.instance.share(
      ShareParams(
        files: [XFile.fromData(bytes, mimeType: 'application/json')],
        fileNameOverrides: ['primzee-data.json'],
      ),
    );
  });

  Future<void> delete() => _try(() async {
    await ApiService.to.delete('/api/v1/store/me');
    await AuthService.to.signOut();
    Get.until((route) => route.isFirst);
    showToast(t('account.deleted'));
  });

  Future<void> _try(Future<void> Function() call) async {
    busy.value = true;
    try {
      await call();
    } on ApiError catch (e) {
      showToast(e.fields.values.firstOrNull ?? (e.message.isEmpty ? t('bag.failed') : e.message), error: true);
    } catch (_) {
      showToast(t('bag.failed'), error: true);
    } finally {
      busy.value = false;
    }
  }

  @override
  void onClose() {
    first.dispose();
    last.dispose();
    email.dispose();
    super.onClose();
  }
}
