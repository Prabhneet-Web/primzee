import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/wallet_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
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
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            card,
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
