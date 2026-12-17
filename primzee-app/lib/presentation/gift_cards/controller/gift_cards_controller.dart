import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/payment/screen/payment_screen.dart';
import 'package:primzee/services/api_error.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/delivery.dart';
import 'package:primzee/utils/formatters.dart';

/// Gift cards: signed in, buy one (a value staff offer, who it's for, their email if it's to be emailed, a message,
/// the day, who it's from), pay on the payment page, then wait for the payment to land and show the code to pass on;
/// or check a card's balance.
class GiftCardsController extends GetxController {
  final amount = RxnInt();
  final recipientName = TextEditingController();
  final recipientEmail = TextEditingController();
  final message = TextEditingController();
  final fromName = TextEditingController();
  final fromEmail = TextEditingController();
  final sendOn = DateTime.now().obs;
  final errors = <String, String>{}.obs;
  final busy = false.obs;

  /// After paying: the purchase as the API sees it (`card_status`, `sent`…), polled until it lands.
  final status = Rxn<Map<String, dynamic>>();
  final watching = false.obs;
  final method = 'card'.obs;

  final code = TextEditingController();
  final balance = ''.obs;
  final balanceFound = false.obs, checking = false.obs;

  /// Each field's place on the page, in page order: a refused form scrolls to its first problem, since Pay sits in
  /// the bar at the bottom, out of sight of the fields (the website's browser does the same).
  final keys = {
    for (final name in [
      'recipient_name',
      'recipient_email',
      'gift_message',
      'send_on',
      'purchaser_name',
      'purchaser_email',
    ])
      name: GlobalKey(),
  };

  List<int> get amounts => [
    for (final a in ConfigService.to.config['gift_card_amounts'] as List? ?? const []) (a as num).toInt(),
  ];

  late final Worker _signedIn;

  @override
  void onInit() {
    super.onInit();
    amount.value = amounts.firstOrNull;
    // The first method switched on (card unless staff turned it off), as the website.
    method.value =
        '${(ConfigService.to.config['payment_methods'] as List? ?? const []).firstWhere((m) => m != 'cash_on_delivery' && onThisDevice('$m'), orElse: () => 'card')}';
    _fromMe(AuthService.to.me.value);
    _signedIn = ever(AuthService.to.me, _fromMe); // signed in from this screen: who it's from, filled in
  }

  void _fromMe(Map<String, dynamic>? me) {
    if (me == null) return;
    if (fromName.text.isEmpty) fromName.text = '${me['first_name'] ?? ''} ${me['last_name'] ?? ''}'.trim();
    if (fromEmail.text.isEmpty) fromEmail.text = '${me['email'] ?? ''}';
  }

  Future<void> buy() async {
    // What the website's form checks in the browser first: the two names, and emails (optional) that look like one.
    final email = RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$');
    errors.assignAll({
      for (final (name, field) in [
        ('recipient_name', recipientName),
        ('recipient_email', recipientEmail),
        ('purchaser_name', fromName),
        ('purchaser_email', fromEmail),
      ])
        if (!name.endsWith('email') && field.text.trim().isEmpty)
          name: t('gift.required')
        else if (name.endsWith('email') && field.text.trim().isNotEmpty && !email.hasMatch(field.text.trim()))
          name: t('checkout.invalidEmail'),
    });
    if (errors.isNotEmpty) return _showFirstProblem();
    busy.value = true;
    final back = '${PaymentScreen.site}/${WordsService.to.locale.value.languageCode}/gift-cards/thanks';
    try {
      final purchase = await ApiService.to.post('/api/v1/store/gift-cards', {
        'amount': amount.value,
        'recipient_name': recipientName.text.trim(),
        'recipient_email': recipientEmail.text.trim(),
        'gift_message': message.text.trim(),
        'send_on': sendOn.value.toIso8601String().substring(0, 10),
        'purchaser_name': fromName.text.trim(),
        'purchaser_email': fromEmail.text.trim(),
        'payment_method': method.value,
        'return_url': back,
      }) as Map;
      await PaymentScreen.open('${purchase['redirect_url']}', back);
      await _watch('${purchase['purchase_token']}');
    } on ApiError catch (e) {
      errors.assignAll(e.fields);
      // Always said under the form, as the website does: a refused value, day or payment method has no text field
      // of its own here, so its message would otherwise vanish.
      errors['form'] = e.message.isEmpty ? t('bag.failed') : e.message;
      _showFirstProblem();
    } catch (_) {
      errors['form'] = t('bag.failed');
    } finally {
      busy.value = false;
    }
  }

  void _showFirstProblem() {
    final place = keys.entries.where((e) => errors.containsKey(e.key)).firstOrNull?.value.currentContext;
    if (place != null) Scrollable.ensureVisible(place, alignment: .15, duration: const Duration(milliseconds: 300));
  }

  /// The gateway tells the API moments after the shopper is back: look again for about a minute. Still unpaid
  /// after that reads as not gone through (as the website); never heard back reads as unknown, so the form never
  /// comes back looking as if nothing happened (a second purchase).
  Future<void> _watch(String token) async {
    watching.value = true;
    for (var i = 0; i < 20; i++) {
      try {
        status.value = Map<String, dynamic>.from(
          await ApiService.to.get('/api/v1/store/gift-cards/purchases/$token') as Map,
        );
        // Declined: still pending_payment, but nothing more is coming (the screen then says it didn't go through).
        if (status.value!['card_status'] != 'pending_payment' || status.value!['failed'] == true) break;
      } catch (_) {
        // keep waiting
      }
      await Future<void>.delayed(const Duration(seconds: 3));
    }
    status.value ??= {'card_status': 'unknown'};
    watching.value = false;
  }

  Future<void> check() async {
    if (checking.value) return; // the API counts each try (it's rate-limited): a double tap mustn't spend two
    balanceFound.value = false;
    if (code.text.trim().isEmpty) {
      balance.value = t('gift.codeMissing');
      return;
    }
    checking.value = true;
    try {
      final b = await ApiService.to.post('/api/v1/store/gift-cards/balance', {'code': code.text.trim()}) as Map;
      balance.value = t('gift.balanceResult', {'amount': money(b['balance']), 'date': day(b['expires_on'] as String?)});
      balanceFound.value = true;
    } on ApiError catch (e) {
      balance.value = e.message.isEmpty ? t('bag.failed') : e.message;
    } catch (_) {
      balance.value = t('bag.failed');
    } finally {
      checking.value = false;
    }
  }

  @override
  void onClose() {
    _signedIn.dispose();
    for (final field in [recipientName, recipientEmail, message, fromName, fromEmail, code]) {
      field.dispose();
    }
    super.onClose();
  }
}
