import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/account_controller.dart';
import 'package:primzee/presentation/account/controller/profile_controller.dart';
import 'package:primzee/services/auth_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/feedback.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/section_card.dart';

/// Privacy, as the website's: download everything we hold, sign out on every device, delete the account (asked first).
class PrivacyScreen extends GetView<ProfileController> {
  const PrivacyScreen({super.key});

  @override
  Widget build(BuildContext context) => PageScaffold(
    title: t('account.privacy'),
    body: () => [
      SectionCard(
        endsInLink: true,
        children: [
          Text(t('account.privacyText'), style: context.text.bodyMedium.copyWith(color: context.colors.textSecondary)),
          OutlinedButton(
            onPressed: controller.busy.value ? null : controller.download,
            child: Text(t('account.download')),
          ),
          OutlinedButton(
            onPressed: controller.busy.value
                ? null
                : () async {
                    await AuthService.to.signOut(everywhere: true);
                    Get.until((route) => route.isFirst);
                  },
            child: Text(t('account.signOutAll')),
          ),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              onPressed: controller.busy.value
                  ? null
                  : () async {
                      final sure = await confirm(
                        [t('account.deleteConfirm'), ?_lost()].join('\n\n'),
                        t('account.delete'),
                        keep: t('account.cancelEdit'),
                      );
                      if (sure) await controller.delete();
                    },
              style: TextButton.styleFrom(foregroundColor: context.colors.error, padding: EdgeInsets.zero),
              child: Text(t('account.delete')),
            ),
          ),
        ],
      ),
    ],
  );

  /// Gift card and promo credit can't be paid back: the delete confirmation says how much goes with the account (as
  /// the website). Refunds and top-ups can, so the API refuses while any is left: nothing to say then.
  static String? _lost() {
    final w = Get.find<AccountController>().wallet.value;
    num n(Object? v) => num.tryParse('${v ?? 0}') ?? 0;
    final source = w?['by_source'] as Map? ?? const {};
    final left = n(source['refund']) + n(source['top_up']) > 0 ? 0 : n(w?['balance']);
    return left > 0 ? t('account.deleteWallet', {'amount': money(left)}) : null;
  }
}
