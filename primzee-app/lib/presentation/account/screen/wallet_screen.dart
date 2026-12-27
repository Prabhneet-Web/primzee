import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/wallet_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/latin_digits.dart';
import 'package:primzee/widgets/club_card.dart';
import 'package:primzee/widgets/empty_state.dart';
import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/widgets/ledger_row.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/notice_box.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/section_card.dart';
import 'package:primzee/widgets/skeleton_rows.dart';
import 'package:primzee/widgets/summary_row.dart';

/// The wallet, as the website's: the balance on the Club card with where it came from, what expires and how it's used;
/// adding a code; adding money by card; then every movement on the Activity panel, its filters and statement with it.
class WalletScreen extends GetView<WalletController> {
  const WalletScreen({super.key});

  static num _n(Object? v) => num.tryParse('${v ?? 0}') ?? 0;

  @override
  Widget build(BuildContext context) => PageScaffold(
    title: t('account.wallet'),
    onRefresh: controller.load,
    body: () {
      final w = controller.wallet.value;
      if (w == null) {
        return [controller.loading.value ? const SkeletonRows(thumb: false) : LoadFailed(onRetry: controller.load)];
      }
      if (w['enabled'] == false) {
        return [EmptyState(icon: AppIcons.wallet, title: t('account.walletOff'), text: t('account.walletOffText'))];
      }
      return [_balance(w), _addCode(), if (w['top_ups_enabled'] == true) _topUp(w), _history(context, w)];
    },
  );

  Widget _balance(Map w) {
    // Where the balance came from, as the website lists it (only the sources holding something).
    final sources = [
      for (final MapEntry(:key, :value) in (w['by_source'] as Map? ?? const {}).entries)
        if (_n(value) > 0) (key, value),
    ];
    // Refunds and top-ups are the shopper's own money: paid back on request (round 4).
    final own = _n((w['by_source'] as Map?)?['refund']) + _n((w['by_source'] as Map?)?['top_up']);
    return ClubCard(
      rows: (context) {
        final c = context.colors;
        Widget quiet(String words) => Text(words, style: context.text.bodySmall.copyWith(color: c.textSecondary));
        return [
          Text(money(w['balance']), style: context.text.displaySmall.copyWith(height: 1.2)),
          if (sources.isNotEmpty)
            Column(
              children: [
                for (final (n, (source, value)) in sources.indexed) ...[
                  if (n > 0) Divider(height: 14, color: c.line),
                  SummaryRow(t('account.walletSources.$source'), money(value)),
                ],
              ],
            ),
          if (_n(w['expiring_amount']) > 0 && w['expiring_on'] != null)
            NoticeBox(
              t('account.walletExpiring', {'amount': money(w['expiring_amount']), 'date': day('${w['expiring_on']}')}),
              icon: AppIcons.clock,
            ),
          quiet(t('account.walletHow')),
          if (_n(w['min_use']) > 0) quiet(t('account.walletMinUse', {'amount': money(w['min_use'])})),
          // The bonus on money added by card (only while top-ups are on).
          if (w['top_ups_enabled'] == true && _n(w['bonus_percent']) > 0)
            quiet(t('account.walletBonus', {'percent': decimal(w['bonus_percent']), 'days': '${w['bonus_days']}'})),
          if (own > 0) quiet(t('account.payBackNote', {'amount': money(own)})),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (own > 0)
                TextButton(
                  onPressed: controller.payingBack.value ? null : controller.payBack,
                  style: TextButton.styleFrom(padding: EdgeInsets.zero),
                  child: Text(t('account.payBack')),
                ),
              TextButton(
                onPressed: () => Get.toNamed(AppRoutes.page, arguments: 'terms'),
                style: TextButton.styleFrom(padding: EdgeInsets.zero),
                child: Text(t('account.walletTerms')),
              ),
            ],
          ),
        ];
      },
    );
  }

  Widget _addCode() => SectionCard(
    title: t('account.walletAddCode'),
    children: [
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
      OutlinedButton(onPressed: controller.redeem, child: Text(t('account.walletAddCodeButton'))),
    ],
  );

  /// Adding money by card: only while staff have top-ups switched on (Settings › Wallet), as the website.
  Widget _topUp(Map w) {
    final presets = [for (final a in w['top_up_amounts'] as List? ?? const []) a as num];
    return SectionCard(
      title: t('account.topUp'),
      children: [
        Wrap(
          spacing: 8,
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
          label: Text(t('account.topUpPay', {'amount': money(controller.topUpAmount.value ?? 0)})),
        ),
      ],
    );
  }

  Widget _history(BuildContext context, Map w) => SectionCard(
    title: t('account.walletHistory'),
    spacing: 0,
    action: TextButton(
      onPressed: controller.statement,
      style: TextButton.styleFrom(padding: EdgeInsets.zero),
      child: Text(t('account.walletStatement')),
    ),
    children: [
      Padding(
        padding: const EdgeInsets.only(top: 4, bottom: 8),
        child: Wrap(
          spacing: 8,
          children: [
            for (final (value, label) in [
              ('', t('account.walletAll')),
              ('added', t('account.walletAdded')),
              ('spent', t('account.walletSpent')),
              ('refunds', t('account.walletRefunds')),
              if (w['top_ups_enabled'] == true) ('top_ups', t('account.walletTopUps')),
            ])
              ChoiceChip(
                label: Text(label),
                selected: controller.kind.value == value,
                onSelected: (_) => controller.show(value),
              ),
          ],
        ),
      ),
      if (controller.failed.value)
        LoadFailed(onRetry: controller.load)
      else if (controller.items.isEmpty && !controller.loading.value)
        Text(t('account.walletNone'), style: context.text.bodyMedium.copyWith(color: context.colors.muted)),
      for (final (n, r) in controller.items.indexed)
        LedgerRow(
          first: n == 0,
          title: t('account.walletEntries.${r['entry_type']}'),
          subtitle: [
            '\u2066${r['reference'] ?? ''}\u2069',
            day('${r['created_at']}'),
            '\u2066${r['order_number'] ?? ''}\u2069',
            '${r['note'] ?? ''}',
            // Only what came in can run out.
            if (_n(r['amount']) > 0 && r['expires_on'] != null)
              t('account.walletExpires', {'date': day('${r['expires_on']}')}),
          ].where((x) => x.isNotEmpty && x != '\u2066\u2069').join(' · '),
          amount: signed(_n(r['amount']) > 0 ? '+' : '−', money(_n(r['amount']).abs())),
        ),
    ],
  );
}
