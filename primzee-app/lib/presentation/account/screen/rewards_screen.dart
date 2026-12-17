import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';
import 'package:share_plus/share_plus.dart';

import 'package:primzee/presentation/account/controller/rewards_controller.dart';
import 'package:primzee/presentation/payment/screen/payment_screen.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/feedback.dart';
import 'package:primzee/widgets/ledger_row.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/notice_box.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/rich_words.dart';
import 'package:primzee/widgets/section_card.dart';
import 'package:primzee/widgets/summary_row.dart';
import 'package:primzee/utils/app_routes.dart';

/// Rewards: the points and their worth on the Club card with the level and how far to the next, points on the way,
/// invite a friend (share the code), the levels, and the history.
class RewardsScreen extends GetView<RewardsController> {
  const RewardsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return PageScaffold(
      title: t('account.rewards'),
      eyebrow: t('account.eyebrow'),
      onRefresh: controller.load,
      body: () {
        final r = controller.rewards.value;
        if (r == null) {
          return [
            controller.failed.value
                ? LoadFailed(onRetry: controller.load)
                : const Padding(
                    padding: EdgeInsets.all(40),
                    child: Center(child: CircularProgressIndicator(strokeWidth: 1.5)),
                  ),
          ];
        }
        final tier = r['tier'] as Map?, next = r['next_tier'] as Map?, referral = r['referral'] as Map?;
        final spend = num.tryParse('${r['spend_12m']}') ?? 0, nextFrom = num.tryParse('${next?['min_spend_12m']}') ?? 0;
        final offer = referral == null
            ? ''
            : switch ('${referral['offer_type']}') {
                'percentage' => t('account.referOfferPercent', {'v': num.tryParse('${referral['offer_value']}') ?? ''}),
                'free_shipping' => t('account.referOfferShipping'),
                _ => t('account.referOfferFixed', {'amount': money(referral['offer_value'])}),
              };
        final history = r['history'] as List? ?? const [], pending = r['pending'] as List? ?? const [];
        return [
          if (r['enabled'] == false) ...[
            NoticeBox('${t('account.rewardsOff')} ${t('account.rewardsOffText')}'),
            const SizedBox(height: 14),
          ],
          SectionCard(
            eyebrow: tier == null ? t('account.rewards') : '${tier['tier_name']}',
            children: [
              Transform.translate(
                offset: const Offset(0, -8),
                child: Text(t('account.pointsBalance', {'n': count(r['balance'])}), style: context.text.displaySmall),
              ),
              Text(
                '${t('account.pointsWorth', {'value': money(r['balance_value'])})} · ${t('account.pointsEarnRate', {'n': r['points_per_qar']})}',
                style: context.text.bodyMedium.copyWith(color: c.textSecondary),
              ),
              if (next != null)
                Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  spacing: 8,
                  children: [
                    ClipRRect(
                      borderRadius: BorderRadius.circular(AppRadius.pill),
                      child: LinearProgressIndicator(
                        minHeight: 6,
                        backgroundColor: c.line,
                        color: c.accent,
                        value: (spend / (nextFrom < 1 ? 1 : nextFrom)).clamp(0, 1).toDouble(),
                      ),
                    ),
                    Text(
                      t('account.tierNext', {'amount': money(nextFrom - spend), 'tier': '${next['tier_name']}'}),
                      style: context.text.bodySmall.copyWith(color: c.textSecondary),
                    ),
                  ],
                ),
              // What this level gives, as staff wrote it in Admin.
              for (final benefit in tier?['benefits'] as List? ?? const [])
                Row(
                  spacing: 10,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Padding(
                      padding: const EdgeInsets.only(top: 2),
                      child: Icon(AppIcons.check, size: 16, color: c.accent),
                    ),
                    Expanded(child: Text('$benefit', style: context.text.bodyMedium)),
                  ],
                ),
              if (r['expires_on'] != null)
                Text(
                  t('account.pointsExpire', {'date': day('${r['expires_on']}')}),
                  style: context.text.bodyMedium.copyWith(color: c.accent, fontWeight: FontWeight.w600),
                ),
              Text(
                t('account.pointsHow', {'min': count(r['min_redeem'])}),
                style: context.text.bodySmall.copyWith(color: c.muted),
              ),
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: TextButton(
                  onPressed: () => Get.toNamed(AppRoutes.page, arguments: 'terms'),
                  child: Text(t('account.walletTerms')),
                ),
              ),
            ],
          ),
          if (pending.isNotEmpty)
            SectionCard(
              title: t('account.pointsComing'),
              children: [
                Column(
                  children: [
                    for (final p in pending)
                      SummaryRow(
                        t('account.pointsComingRow', {'points': count(p['points']), 'order': p['order_number']}),
                        p['on'] == null
                            ? t('account.pointsComingReturn')
                            : t('account.pointsComingOn', {'date': day('${p['on']}')}),
                      ),
                  ],
                ),
              ],
            ),
          if (referral != null && '${referral['code'] ?? ''}'.isNotEmpty)
            SectionCard(
              title: t('account.referTitle'),
              children: [
                RichWords(
                  t('account.referLede', {'offer': offer, 'points': count(referral['reward_points'])}),
                  style: context.text.bodyMedium.copyWith(color: c.textSecondary),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 12),
                  decoration: BoxDecoration(
                    color: c.background,
                    borderRadius: BorderRadius.circular(AppRadius.field),
                    border: Border.all(color: c.line2),
                  ),
                  child: Column(
                    spacing: 6,
                    children: [
                      Text(caps(t('account.referCodeLabel')), style: context.text.labelMedium.copyWith(color: c.muted)),
                      SelectableText(
                        '${referral['code']}',
                        style: context.text.headlineMedium.copyWith(letterSpacing: 4, color: c.accent),
                      ),
                    ],
                  ),
                ),
                Row(
                  spacing: 10,
                  children: [
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: () => SharePlus.instance.share(
                          ShareParams(
                            text: t('account.referShareText', {
                              'offer': offer,
                              'link':
                                  '${PaymentScreen.site}/${WordsService.to.locale.value.languageCode}?ref=${referral['code']}',
                            }),
                          ),
                        ),
                        icon: const Icon(AppIcons.share, size: 18),
                        label: Text(caps(t('account.referShare'))),
                      ),
                    ),
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () async {
                          await Clipboard.setData(ClipboardData(text: '${referral['code']}'));
                          showToast(t('account.referCopied'));
                        },
                        icon: const Icon(AppIcons.copy, size: 18),
                        label: Text(caps(t('home.copyCode'))),
                      ),
                    ),
                  ],
                ),
                Text(
                  t('account.referFriends', {'n': referral['friends'] ?? 0}),
                  style: context.text.bodySmall.copyWith(color: c.muted),
                  textAlign: TextAlign.center,
                ),
              ],
            ),
          if ((r['tiers'] as List? ?? const []).isNotEmpty)
            SectionCard(
              title: t('account.tiersTitle'),
              spacing: 0,
              children: [
                for (final (n, level) in (r['tiers'] as List).indexed)
                  LedgerRow(
                    first: n == 0,
                    title: '${level['tier_name']}',
                    subtitle: t('account.tierFrom', {'amount': money(level['min_spend_12m'])}),
                    amount: t('account.tierMultiplier', {'x': num.tryParse('${level['earn_multiplier']}') ?? 1}),
                  ),
              ],
            ),
          SectionCard(
            title: t('account.pointsHistory'),
            spacing: 0,
            children: [
              if (history.isEmpty)
                Text(t('account.pointsNone'), style: context.text.bodyMedium.copyWith(color: c.muted)),
              for (final (n, row) in history.indexed)
                LedgerRow(
                  first: n == 0,
                  title: t('account.pointsTypes.${row['entry_type']}'),
                  subtitle: [
                    day('${row['created_at']}'),
                    if (row['order_number'] != null) '${row['order_number']}',
                  ].join(' · '),
                  amount: '${(row['points'] as num) > 0 ? '+' : '−'}${count((row['points'] as num).abs())}',
                ),
            ],
          ),
        ];
      },
    );
  }
}
