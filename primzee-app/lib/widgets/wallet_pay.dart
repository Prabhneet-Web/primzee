import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/checkout/controller/checkout_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/latin_digits.dart';
import 'package:primzee/widgets/fold.dart';
import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/widgets/tick_row.dart';

/// Wallet credit at checkout, first under Payment: on by itself, how much of it this order uses and how much there is, and
/// another amount when she wants to keep some (the website's .walletpay).
class WalletPay extends StatelessWidget {
  const WalletPay(this.controller, {super.key});

  final CheckoutController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    final c = context.colors, q = controller.quote.value!, below = controller.walletBelowMin;
    final on = controller.useWallet.value && !below, balance = money(q.wallet?['balance']);
    final typed = controller.walletProblem.value, refused = controller.errors['use_wallet'] ?? q.walletError;
    return Material(
      color: c.accent.withValues(alpha: .06),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.md),
        side: BorderSide(color: c.accent.withValues(alpha: .35)),
      ),
      clipBehavior: Clip.antiAlias,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TickRow(
              value: on,
              onChanged: below ? null : controller.switchWallet,
              children: [
                Row(
                  spacing: 8,
                  children: [
                    Icon(AppIcons.wallet, size: 18, color: c.accent),
                    Expanded(child: Text(t('checkout.useWallet', {'amount': balance}), style: context.text.titleSmall)),
                  ],
                ),
                Semantics(
                  liveRegion: true,
                  child: Text(
                    below
                        ? t('checkout.walletBelowMin', {'least': money(q.wallet?['min_use'])})
                        : on
                        ? t('checkout.walletUses', {'used': money(q.walletAmount), 'balance': balance})
                        : t('checkout.walletKept', {'amount': balance}),
                    style: context.text.bodySmall.copyWith(color: c.muted),
                  ),
                ),
              ],
            ),
            if (on && refused.isNotEmpty)
              Padding(
                padding: const EdgeInsetsDirectional.only(bottom: 10),
                child: Semantics(
                  liveRegion: true,
                  child: Text(refused, style: context.text.bodySmall.copyWith(color: c.error)),
                ),
              ),
            if (on)
              Fold(
                t('checkout.walletChange'),
                small: true,
                onOpen: controller.showWalletAmount,
                children: [
                  LabeledField(
                    label: t('checkout.walletAmount'),
                    help: t('checkout.walletUsing', {'amount': money(q.walletAmount)}),
                    error: typed,
                    child: TextField(
                      controller: controller.walletInput,
                      onChanged: controller.askWallet,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      inputFormatters: const [LatinDigits()],
                      decoration: InputDecoration(enabledBorder: problemBorder(context, typed)),
                    ),
                  ),
                ],
              ),
          ],
        ),
      ),
    );
  });
}
