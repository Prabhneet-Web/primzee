import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/widgets.dart';
import 'package:get/get.dart';
import 'package:share_plus/share_plus.dart';

import 'package:primzee/presentation/account/controller/account_controller.dart';
import 'package:primzee/presentation/account/controller/list_controller.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/presentation/payment/screen/payment_screen.dart';
import 'package:primzee/presentation/success/screen/success_screen.dart';
import 'package:primzee/services/api_error.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/latin_digits.dart';
import 'package:primzee/widgets/feedback.dart';

/// The wallet: the balance and what expires soon, adding a gift card or credit code, adding money by card (while
/// staff have top-ups switched on, Settings › Wallet), and its activity.
class WalletController extends ListController {
  @override
  String get path => '/api/v1/store/me/wallet/transactions${kind.value.isEmpty ? '' : '?type=${kind.value}'}';

  final wallet = Rxn<Map<String, dynamic>>();

  /// Which movements show, as the website's chips: all, added, spent, refunds.
  final kind = ''.obs;

  void show(String value) {
    kind.value = value;
    super.load();
  }

  /// The statement as a CSV file to keep or send (the share sheet saves it), as the website downloads it.
  Future<void> statement() async {
    try {
      final bytes = await ApiService.to.file('/api/v1/store/me/wallet/statement.csv');
      await SharePlus.instance.share(
        ShareParams(
          files: [XFile.fromData(Uint8List.fromList(bytes), mimeType: 'text/csv')],
          fileNameOverrides: ['primzee-wallet-statement.csv'],
        ),
      );
    } catch (_) {
      showToast(t('bag.failed'), error: true);
    }
  }

  final code = TextEditingController();

  @override
  Future<void> load() async {
    try {
      wallet.value = Map<String, dynamic>.from(await ApiService.to.get('/api/v1/store/me/wallet') as Map);
      topUpAmount.value ??= (wallet.value!['top_up_amounts'] as List? ?? const []).firstOrNull as num?;
    } catch (_) {
      // The activity below says whether the API can be reached.
    }
    await super.load();
  }

  // Adding money by card, as the website: a preset or any amount, the payment page, then the balance.
  final topUpAmount = RxnNum();
  final otherAmount = TextEditingController();
  final topUpError = ''.obs;
  final toppingUp = false.obs;

  final payingBack = false.obs;

  /// "Ask us to pay it back": a request staff see in Messages; they pay it and get in touch.
  Future<void> payBack() async {
    payingBack.value = true;
    try {
      final asked = await ApiService.to.post('/api/v1/store/me/wallet/pay-back', const {}) as Map;
      showToast(t('account.payBackAsked', {'amount': money(asked['amount'])}));
    } on ApiError catch (e) {
      showToast(e.message.isEmpty ? t('bag.failed') : e.message, error: true);
    } catch (_) {
      showToast(t('bag.failed'), error: true);
    } finally {
      payingBack.value = false;
    }
  }

  void pickAmount(num amount) {
    topUpAmount.value = amount;
    otherAmount.clear();
    topUpError.value = '';
  }

  /// Typed: never a different amount from the one shown. Empty goes back to the first preset; unreadable sets none,
  /// so the button is off and says why.
  void typeAmount(String typed, num? preset) {
    topUpAmount.value = typed.trim().isEmpty ? preset : LatinDigits.amount(typed);
    topUpError.value = typed.trim().isNotEmpty && topUpAmount.value == null ? t('app.amountUnreadable') : '';
  }

  Future<void> addMoney() async {
    final amount = topUpAmount.value;
    if (toppingUp.value || amount == null || amount <= 0) return;
    toppingUp.value = true;
    topUpError.value = '';
    final back = '${ApiService.site}/${WordsService.to.locale.value.languageCode}/account?tab=wallet';
    try {
      final session = await ApiService.to.post('/api/v1/store/me/wallet/top-ups', {
        'amount': '$amount',
        'payment_method': 'card',
        'return_url': back,
      }) as Map;
      await PaymentScreen.open('${session['redirect_url']}', back);
      // The gateway tells the API moments after the shopper is back: look again for about half a minute.
      Map status = const {};
      for (var i = 0; i < 15; i++) {
        status = await ApiService.to.get('/api/v1/store/me/wallet/top-ups/${session['top_up_token']}') as Map;
        if (status['lot_status'] != 'pending' || status['failed'] == true) break;
        await Future<void>.delayed(const Duration(seconds: 2));
      }
      await load();
      unawaited(Get.find<AccountController>().load()); // the Account tab shows the new balance
      if (status['lot_status'] != 'active') return showToast(t('account.topUpFailed'), error: true);
      // Landed: its moment, with what was added and the new balance, then back to the wallet or on to the shop.
      final SuccessArgs done = (
        eyebrow: t('account.wallet'),
        title: t('account.topUpTitle'),
        text: t('account.topUpText', {'amount': money(status['amount'])}),
        rows: [
          (t('account.topUpAdded'), money(status['amount'])),
          (t('account.topUpBalance'), money(wallet.value?['balance'])),
        ],
        primary: t('account.topUpBack'),
        onPrimary: Get.back,
        secondary: t('bag.explore'),
        onSecondary: () {
          Get.until((route) => route.isFirst);
          MainNavigationController.to.tab.value = MainNavigationController.shop;
        },
      );
      await Get.toNamed(AppRoutes.success, arguments: done);
    } on ApiError catch (e) {
      topUpError.value = e.fields.values.firstOrNull ?? (e.message.isEmpty ? t('bag.failed') : e.message);
    } catch (_) {
      topUpError.value = t('bag.failed');
    } finally {
      toppingUp.value = false;
    }
  }

  Future<void> redeem() async {
    if (code.text.trim().isEmpty) return showToast(t('account.walletCodeMissing'), error: true);
    if (await act(
      () => ApiService.to.post('/api/v1/store/me/wallet/redeem', {'code': code.text.trim()}),
      done: t('account.walletCodeAdded'),
    )) {
      code.clear();
      unawaited(Get.find<AccountController>().load()); // the Account tab and the bag show the new balance
    }
  }

  @override
  void onClose() {
    code.dispose();
    otherAmount.dispose();
    super.onClose();
  }
}
