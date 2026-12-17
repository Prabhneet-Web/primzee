import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/wallet_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/latin_digits.dart';
import 'package:primzee/widgets/account_page.dart';
import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/widgets/ledger_row.dart';
import 'package:primzee/widgets/notice_box.dart';
import 'package:primzee/widgets/section_card.dart';
import 'package:primzee/widgets/summary_row.dart';

/// The wallet, as the website's: the balance in Playfair on a panel with what expires soon, how it's used and
/// adding a code; then every movement on the Activity panel.
class WalletScreen extends GetView<WalletController> {
  const WalletScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return AccountPage(
      title: t('account.wallet'),
      eyebrow: t('account.eyebrow'),
      list: controller,
      emptyTitle: t('account.walletNone'),
      header: Obx(() {
        final w = controller.wallet.value;
        if (w == null) return const SizedBox.shrink();
        final soon = (num.tryParse('${w['expiring_amount']}') ?? 0) > 0 && w['expiring_on'] != null;
        // Where the balance came from, as the website lists it (only the sources holding something).
        final sources = [
          for (final MapEntry(:key, :value) in (w['by_source'] as Map? ?? const {}).entries)
            if ((num.tryParse('$value') ?? 0) > 0) (key, value),
        ];
        final card = SectionCard(
          eyebrow: t('account.wallet'),
          children: [
            Transform.translate(
              offset: const Offset(0, -8),
              child: Text(money(w['balance']), style: context.text.displaySmall),
            ),
            if (sources.isNotEmpty)
              Column(
                children: [
                  for (final (source, value) in sources) SummaryRow(t('account.walletSources.$source'), money(value)),
                ],
              ),
            if (soon)
              Text(
                t('account.walletSoon', {'amount': money(w['expiring_amount']), 'date': day('${w['expiring_on']}')}),
                style: context.text.bodyMedium.copyWith(color: c.accent, fontWeight: FontWeight.w600),
              ),
            if (w['enabled'] == false) NoticeBox('${t('account.walletOff')} ${t('account.walletOffText')}'),
            Text(t('account.walletHow'), style: context.text.bodyMedium.copyWith(color: c.textSecondary)),
            if ((num.tryParse('${w['min_use']}') ?? 0) > 0)
              Text(
                t('account.walletMinUse', {'amount': money(w['min_use'])}),
                style: context.text.bodyMedium.copyWith(color: c.textSecondary),
              ),
            // Refunds and top-ups are the shopper's own money: paid back on request, as the website (round 4).
            if ((num.tryParse('${(w['by_source'] as Map?)?['refund'] ?? 0}') ?? 0) +
                    (num.tryParse('${(w['by_source'] as Map?)?['top_up'] ?? 0}') ?? 0)
                case final own when own > 0) ...[
              Text(
                t('account.payBackNote', {'amount': money(own)}),
                style: context.text.bodyMedium.copyWith(color: c.textSecondary),
              ),
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: OutlinedButton(
                  onPressed: controller.payingBack.value ? null : controller.payBack,
                  child: Text(t('account.payBack')),
                ),
              ),
            ],
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: TextButton(
                onPressed: () => Get.toNamed(AppRoutes.page, arguments: 'terms'),
                child: Text(t('account.walletTerms')),
              ),
            ),
            // The bonus on money added by card, as the website words it (only while top-ups are on).
            if (w['top_ups_enabled'] == true && (num.tryParse('${w['bonus_percent']}') ?? 0) > 0)
              Text(
                t('account.walletBonus', {
                  'percent': '${num.parse('${w['bonus_percent']}')}'.replaceFirst(RegExp(r'\.0$'), ''), // 2, 1.5
                  'days': '${w['bonus_days']}',
                }),
                style: context.text.bodyMedium.copyWith(color: c.textSecondary),
              ),
            LabeledField(
              label: t('account.walletCode'),
              help: t('account.walletCodeHelp'),
              child: TextField(
                controller: controller.code,
                textCapitalization: TextCapitalization.characters,
                onSubmitted: (_) => controller.redeem(),
                decoration: const InputDecoration(),
              ),
            ),
            OutlinedButton(onPressed: controller.redeem, child: Text(caps(t('account.walletAddCodeButton')))),
          ],
        );
        final presets = [for (final a in w['top_up_amounts'] as List? ?? const []) a as num];
        // Adding money by card: only while staff have top-ups switched on (Settings › Wallet), as the website.
        final topUp = SectionCard(
          title: t('account.topUp'),
          children: [
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final a in presets)
                  ChoiceChip(
                    label: Text(money(a)),
                    selected: controller.topUpAmount.value == a && controller.otherAmount.text.isEmpty,
                    onSelected: (_) => controller.pickAmount(a),
                  ),
              ],
            ),
            LabeledField(
              label: t('account.topUpOther'),
              help: t('account.topUpRange', {'min': money(w['top_up_min']), 'max': money(w['top_up_max'])}),
              error: controller.topUpError.value.isEmpty ? null : controller.topUpError.value,
              child: TextField(
                controller: controller.otherAmount,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                inputFormatters: const [LatinDigits()],
                onChanged: (v) => controller.typeAmount(v, presets.firstOrNull),
                decoration: const InputDecoration(),
              ),
            ),
            FilledButton.icon(
              onPressed: controller.toppingUp.value || (controller.topUpAmount.value ?? 0) <= 0
                  ? null
                  : controller.addMoney,
              icon: const Icon(AppIcons.lock, size: 18),
              label: Text(caps(t('account.topUpPay', {'amount': money(controller.topUpAmount.value ?? 0)}))),
            ),
          ],
        );
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            card,
            if (w['top_ups_enabled'] == true) ...[const SizedBox(height: 16), topUp],
            const SizedBox(height: 20),
            // The history's filters and its statement, above the list so they stay when a filter finds nothing.
            SizedBox(
              height: 44,
              child: ListView(
                scrollDirection: Axis.horizontal,
                clipBehavior: Clip.none,
                children: [
                  for (final (value, label) in [
                    ('', t('account.walletAll')),
                    ('added', t('account.walletAdded')),
                    ('spent', t('account.walletSpent')),
                    ('refunds', t('account.walletRefunds')),
                    if (w['top_ups_enabled'] == true) ('top_ups', t('account.walletTopUps')),
                  ])
                    Padding(
                      padding: const EdgeInsetsDirectional.only(end: 8),
                      child: ChoiceChip(
                        label: Text(label),
                        selected: controller.kind.value == value,
                        onSelected: (_) => controller.show(value),
                      ),
                    ),
                ],
              ),
            ),
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: TextButton.icon(
                onPressed: controller.statement,
                icon: const Icon(AppIcons.arrowDownLeft, size: 16),
                label: Text(caps(t('account.walletStatement'))),
              ),
            ),
            const SizedBox(height: 8),
          ],
        );
      }),
      rows: (rows) => SectionCard(title: t('account.walletHistory'), spacing: 0, children: rows),
      row: (r) {
        final amount = num.tryParse('${r['amount']}') ?? 0;
        return LedgerRow(
          first: identical(r, controller.items.first),
          title: t('account.walletEntries.${r['entry_type']}'),
          subtitle: [
            day('${r['created_at']}'),
            if (r['order_number'] != null) '${r['order_number']}',
            if (r['expires_on'] != null) t('account.walletExpires', {'date': day('${r['expires_on']}')}),
          ].join(' · '),
          amount: '${amount > 0 ? '+' : '−'}${money(amount.abs())}',
        );
      },
    );
  }
}
