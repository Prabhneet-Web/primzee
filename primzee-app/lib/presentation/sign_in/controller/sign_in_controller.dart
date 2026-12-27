import 'package:flutter/gestures.dart';
import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

import 'package:primzee/services/api_error.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/phone.dart';

/// A WhatsApp code to a mobile number. Signed out, it signs in (the guest bag carries over). Signed in (with Google
/// or Apple, or a new number), it verifies the number on the account: what cash on delivery needs.
class SignInController extends GetxController {
  SignInController([String phone = '']) : phone = TextEditingController(text: phone);

  final TextEditingController phone;
  final code = TextEditingController();
  final sent = false.obs;
  final busy = false.obs;
  final error = ''.obs;

  /// A button pressed too early goes to the field it's missing, as the website.
  final phoneFocus = FocusNode(), codeFocus = FocusNode();

  /// The two links in "By continuing, you agree to…".
  final terms = TapGestureRecognizer()..onTap = () => Get.toNamed(AppRoutes.page, arguments: 'terms');
  final privacy = TapGestureRecognizer()..onTap = () => Get.toNamed(AppRoutes.page, arguments: 'privacy');

  bool get verifyOnly => AuthService.to.signedIn;

  /// Opened from checkout: the number is confirmed for this order (it may be someone else's), not the account's.
  bool get forOrder => Get.parameters['for'] == 'order';

  Future<void> send() async {
    if (!validPhone(phone.text)) {
      error.value = t('checkout.invalidPhone');
      phoneFocus.requestFocus();
      return;
    }
    await _try(() async {
      final number = e164(phone.text);
      verifyOnly
          ? await ApiService.to.post('/api/v1/store/me/phone/request', {'phone_number': number})
          : await AuthService.to.requestCode(number);
      sent.value = true;
    });
  }

  Future<void> verify() async {
    if (code.text.trim().length != 6) {
      error.value = t('account.code');
      codeFocus.requestFocus();
      return;
    }
    await _try(() async {
      final number = e164(phone.text), typed = code.text.trim();
      if (verifyOnly) {
        AuthService.to.me.value = Map<String, dynamic>.from(
          await ApiService.to.post('/api/v1/store/me/phone/verify', {
            'phone_number': number,
            'code': typed,
            'for_order': forOrder,
          }) as Map,
        );
      } else {
        await AuthService.to.verifyCode(number, typed);
      }
      Get.back(result: true);
    });
  }

  Future<void> _try(Future<void> Function() call) async {
    busy.value = true;
    error.value = '';
    try {
      await call();
    } on ApiError catch (e) {
      error.value = e.fields.values.firstOrNull ?? (e.message.isEmpty ? t('bag.failed') : e.message);
    } catch (_) {
      error.value = t('error.text');
    } finally {
      busy.value = false;
    }
  }

  @override
  void onClose() {
    phone.dispose();
    code.dispose();
    phoneFocus.dispose();
    codeFocus.dispose();
    terms.dispose();
    privacy.dispose();
    super.onClose();
  }
}
