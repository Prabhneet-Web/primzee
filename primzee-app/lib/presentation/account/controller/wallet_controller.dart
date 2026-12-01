import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/widgets.dart';
import 'package:get/get.dart';
import 'package:share_plus/share_plus.dart';

import 'package:primzee/presentation/account/controller/account_controller.dart';
import 'package:primzee/presentation/account/controller/list_controller.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/widgets/feedback.dart';

/// The wallet: the balance and what expires soon, adding a gift card or credit code, and its activity.
/// ponytail: card top-ups stay off (owner and QCB); the API's `top_ups_enabled` switch would bring them here.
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
      showToast(t('bag.failed'));
    }
  }

  final code = TextEditingController();

  @override
  Future<void> load() async {
    try {
      wallet.value = Map<String, dynamic>.from(await ApiService.to.get('/api/v1/store/me/wallet') as Map);
    } catch (_) {
      // The activity below says whether the API can be reached.
    }
    await super.load();
  }

  Future<void> redeem() async {
    if (code.text.trim().isEmpty) return showToast(t('account.walletCodeMissing'));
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
    super.onClose();
  }
}
