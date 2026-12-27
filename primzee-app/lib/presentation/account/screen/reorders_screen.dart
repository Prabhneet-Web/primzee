import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/reorders_controller.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/account_page.dart';
import 'package:primzee/widgets/card_actions.dart';
import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/widgets/section_card.dart';
import 'package:primzee/widgets/state_line.dart';

/// Subscribe & reorder plans, each on its card: the boxes, how often, the next reminder; Reorder now, change, pause
/// or stop.
class ReordersScreen extends GetView<ReordersController> {
  const ReordersScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final intervals = [
      for (final n in ConfigService.to.config['reorder_intervals'] as List? ?? const [30, 60, 90]) n as int,
    ];
    return AccountPage(
      title: t('account.reorders'),
      list: controller,
      intro: t('account.reorderNote'),
      emptyIcon: AppIcons.repeat,
      emptyTitle: t('account.reorderEmpty'),
      emptyText: t(ConfigService.to.channels.isEmpty ? 'account.reorderEmptyPlain' : 'account.reorderEmptyText'),
      emptyAction: FilledButton(
        onPressed: () => MainNavigationController.to.open(MainNavigationController.shop),
        child: Text(t('bag.explore')),
      ),
      row: (plan) {
        final paused = plan['plan_status'] == 'paused', days = (plan['interval_days'] as num?)?.toInt();
        final items = plan['items'] as List? ?? const [];
        return SectionCard(
          endsInLink: true,
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 6,
              children: [
                StateLine(
                  paused
                      ? t('account.reorderPaused')
                      : t('account.reorderNext', {'date': dayAs('${plan['next_due_on']}', 'd MMMM')}),
                  color: paused ? context.colors.muted : context.colors.accent,
                ),
                for (final i in items)
                  Text(
                    '${i['product_name']} · ${i['variant_name']} · ${itemText('${i['item_label'] ?? ''}', '${i['lens_power'] ?? ''}')}'
                    '${(i['quantity'] as num? ?? 1) > 1 ? '\u00a0×\u00a0${i['quantity']}' : ''}',
                    style: context.text.titleLarge.copyWith(height: 1.3),
                  ),
              ],
            ),
            LabeledField(
              label: t('bag.reorderLabel'),
              child: DropdownButtonFormField<int>(
                isExpanded: true,
                initialValue: intervals.contains(days) ? days : null,
                icon: const Icon(AppIcons.caretDown, size: 18),
                decoration: const InputDecoration(),
                items: [
                  for (final n in intervals)
                    DropdownMenuItem(
                      value: n,
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: AlignmentDirectional.centerStart,
                        child: Text(t('bag.reorderEvery', {'n': n})),
                      ),
                    ),
                ],
                onChanged: (n) => n == null ? null : controller.every(plan, n),
              ),
            ),
            FilledButton(onPressed: () => controller.refill(plan), child: Text(t('account.reorderNow'))),
            CardActions(
              [
                (
                  paused ? t('account.reorderResume') : t('account.reorderPause'),
                  () => controller.status(plan, paused ? 'active' : 'paused'),
                ),
              ],
              last: (t('account.reorderStop'), () => controller.status(plan, 'cancelled')),
            ),
          ],
        );
      },
    );
  }
}
