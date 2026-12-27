import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import 'package:primzee/presentation/account/controller/rewards_controller.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/club_card.dart';
import 'package:primzee/widgets/empty_state.dart';
import 'package:primzee/widgets/eyebrow.dart';
import 'package:primzee/widgets/feedback.dart';
import 'package:primzee/widgets/ledger_row.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/section_card.dart';
import 'package:primzee/widgets/skeleton_rows.dart';

/// Rewards, as the website's: the points and their worth on the Club card with the level, how far to the next and the
/// points on their way; invite a friend (share the code); then the history and the levels.
class RewardsScreen extends GetView<RewardsController> {
  const RewardsScreen({super.key});

  @override
  Widget build(BuildContext context) => PageScaffold(
    title: t('account.rewards'),
    onRefresh: controller.load,
    body: () {
      final r = controller.rewards.value;
      if (r == null) {
        return [controller.failed.value ? LoadFailed(onRetry: controller.load) : const SkeletonRows(thumb: false)];
      }
      if (r['enabled'] == false) {
        return [EmptyState(icon: AppIcons.star, title: t('account.rewardsOff'), text: t('account.rewardsOffText'))];
      }
      return [
        _points(r),
        if (r['referral'] case final Map referral when '${referral['code'] ?? ''}'.isNotEmpty)
          _invite(context, referral),
        _history(context, r),
      ];
    },
  );

  Widget _points(Map r) {
    final tier = r['tier'] as Map?, next = r['next_tier'] as Map?, pending = r['pending'] as List? ?? const [];
    final spend = num.tryParse('${r['spend_12m']}') ?? 0, nextFrom = num.tryParse('${next?['min_spend_12m']}') ?? 0;
    // Her level multiplies what every riyal earns.
    final rate = (num.tryParse('${r['points_per_qar']}') ?? 0) * (num.tryParse('${tier?['earn_multiplier']}') ?? 1);
    return ClubCard(
      rows: (context) {
        final c = context.colors;
        Widget quiet(String words) => Text(words, style: context.text.bodySmall.copyWith(color: c.textSecondary));
        final done = (spend / (nextFrom < 1 ? 1 : nextFrom)).clamp(0, 1).toDouble();
        return [
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 6,
            children: [
              if (tier != null) Eyebrow('${tier['tier_name']}'),
              Text(
                t('account.pointsBalance', {'n': count(r['balance'])}),
                style: context.text.displaySmall.copyWith(height: 1.2),
              ),
              Text(
                '${t('account.pointsWorth', {'value': money(r['balance_value'])})} · '
                '${t('account.pointsEarnRate', {'n': decimal(rate)})}',
                style: context.text.bodyLarge.copyWith(color: c.textSecondary),
              ),
            ],
          ),
          if (next != null)
            Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 10,
              children: [
                ClipRRect(
                  borderRadius: BorderRadius.circular(AppRadius.pill),
                  child: LinearProgressIndicator(
                    minHeight: 6,
                    backgroundColor: c.line2,
                    color: c.accent,
                    value: done,
                    semanticsLabel: t('account.tierProgress', {'tier': '${next['tier_name']}'}),
                    semanticsValue: '${(done * 100).round()}%',
                  ),
                ),
                quiet(t('account.tierNext', {'amount': money(nextFrom - spend), 'tier': '${next['tier_name']}'})),
              ],
            ),
          // What this level gives, as staff wrote it in Admin.
          for (final benefit in tier?['benefits'] as List? ?? const [])
            Row(
              spacing: 10,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Padding(
                  padding: const EdgeInsets.only(top: 3),
                  child: Icon(AppIcons.check, size: 16, color: c.accent),
                ),
                Expanded(child: Text('$benefit', style: context.text.bodyMedium)),
              ],
            ),
          if (r['expires_on'] != null) quiet(t('account.pointsExpire', {'date': day('${r['expires_on']}')})),
          quiet(t('account.pointsHow', {'min': count(r['min_redeem'])})),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              onPressed: () => Get.toNamed(AppRoutes.page, arguments: 'terms'),
              style: TextButton.styleFrom(padding: EdgeInsets.zero),
              child: Text(t('account.walletTerms')),
            ),
          ),
          if (pending.isNotEmpty)
            Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Semantics(header: true, child: Text(t('account.pointsComing'), style: context.text.titleLarge)),
                for (final (n, p) in pending.indexed)
                  LedgerRow(
                    first: n == 0,
                    title: t('account.pointsComingRow', {
                      'points': count(p['points']),
                      'order': '\u2066${p['order_number']}\u2069',
                    }),
                    subtitle: p['on'] == null
                        ? t('account.pointsComingReturn')
                        : t('account.pointsComingOn', {'date': day('${p['on']}')}),
                    amount: '+${count(p['points'])}',
                  ),
              ],
            ),
        ];
      },
    );
  }

  Widget _invite(BuildContext context, Map referral) {
    final code = '${referral['code']}';
    final offer = switch ('${referral['offer_type']}') {
      'percentage' => t('account.referOfferPercent', {'v': decimal(referral['offer_value'])}),
      'free_shipping' => t('account.referOfferShipping'),
      _ => t('account.referOfferFixed', {'amount': money(referral['offer_value'])}),
    };
    final words = t('account.referShareText', {
      'offer': offer,
      'link': '${ApiService.site}/${WordsService.to.locale.value.languageCode}?ref=$code',
    });
    return SectionCard(
      eyebrow: t('account.referTitle'),
      title: t('account.referLede', {'offer': offer, 'points': count(referral['reward_points'])}),
      children: [
        Row(
          children: [
            Expanded(
              child: SelectableText(
                code,
                textDirection: TextDirection.ltr,
                textAlign: TextAlign.start,
                semanticsLabel: '${t('account.referCodeLabel')} $code',
                style: context.text.titleLarge.copyWith(
                  fontSize: context.text.headlineMedium.fontSize,
                  letterSpacing: 3,
                ),
              ),
            ),
            IconButton(
              onPressed: () async {
                await Clipboard.setData(ClipboardData(text: code));
                showToast(t('account.referCopied'));
              },
              tooltip: t('home.copyCode'),
              icon: const Icon(AppIcons.copy, size: 20),
            ),
          ],
        ),
        FilledButton(
          onPressed: () => SharePlus.instance.share(ShareParams(text: words)),
          child: Text(t('account.referShare')),
        ),
        OutlinedButton.icon(
          onPressed: () => launchUrl(
            Uri.parse('https://wa.me/?text=${Uri.encodeComponent(words)}'),
            mode: LaunchMode.externalApplication,
          ),
          icon: const Icon(AppIcons.chat, size: 18),
          label: Text(t('account.referWhatsApp')),
        ),
        Text(
          t('account.referFriends', {'n': referral['friends'] ?? 0}),
          style: context.text.bodySmall.copyWith(color: context.colors.muted),
        ),
      ],
    );
  }

  Widget _history(BuildContext context, Map r) {
    final history = r['history'] as List? ?? const [], tiers = r['tiers'] as List? ?? const [];
    return SectionCard(
      title: t('account.pointsHistory'),
      spacing: 0,
      children: [
        if (history.isEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(t('account.pointsNone'), style: context.text.bodyMedium.copyWith(color: context.colors.muted)),
          ),
        for (final (n, row) in history.indexed)
          LedgerRow(
            first: n == 0,
            title: t('account.pointsTypes.${row['entry_type']}'),
            subtitle: [
              day('${row['created_at']}'),
              if ('${row['note'] ?? ''}'.isNotEmpty) '\u2068${row['note']}\u2069',
            ].join(' · '),
            amount: signed((row['points'] as num) > 0 ? '+' : '−', count((row['points'] as num).abs())),
          ),
        if (tiers.isNotEmpty) ...[
          Padding(
            padding: const EdgeInsets.only(top: 22),
            child: Semantics(header: true, child: Text(t('account.tiersTitle'), style: context.text.titleLarge)),
          ),
          for (final (n, level) in tiers.indexed)
            LedgerRow(
              first: n == 0,
              chosen: level['tier_name'] == (r['tier'] as Map?)?['tier_name'],
              title: '${level['tier_name']}',
              subtitle: [
                if ((num.tryParse('${level['min_spend_12m']}') ?? 0) > 0)
                  t('account.tierFrom', {'amount': money(level['min_spend_12m'])}),
                if ((num.tryParse('${level['earn_multiplier']}') ?? 1) > 1)
                  t('account.tierMultiplier', {'x': decimal(level['earn_multiplier'])}),
              ].join(' · '),
            ),
        ],
      ],
    );
  }
}
