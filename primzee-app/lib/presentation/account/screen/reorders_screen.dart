import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/reorders_controller.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/account_page.dart';
import 'package:primzee/widgets/card_header.dart';
import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/widgets/notice_box.dart';
import 'package:primzee/widgets/section_card.dart';

/// Subscribe & reorder plans as white cards: the boxes, how often, the next reminder; Reorder now, change, pause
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
      eyebrow: t('account.eyebrow'),
      list: controller,
      intro: t('account.reorderNote'),
      emptyTitle: t('account.reorderEmpty'),
      emptyText: t(ConfigService.to.channels.isEmpty ? 'account.reorderEmptyPlain' : 'account.reorderEmptyText'),
      row: (plan) {
        final status = '${plan['plan_status']}', days = (plan['interval_days'] as num?)?.toInt();
        final items = plan['items'] as List? ?? const [];
        return SectionCard(
          children: [
            CardHeader(
              icon: AppIcons.repeat,
              title: items.isEmpty ? t('account.reorders') : '${items.first['product_name']}',
              subtitle: [
                for (final i in items)
                  '${i['quantity']} × ${i['variant_name']} · ${'${i['lens_power']}' == '0' ? t('bag.noPower') : power('${i['lens_power']}')}',
              ].join('\n'),
              tag: status == 'paused' ? t('account.reorderPaused') : null,
              quiet: true,
            ),
            if (status != 'paused')
              NoticeBox(t('account.reorderNext', {'date': day('${plan['next_due_on']}')}), icon: AppIcons.calendar),
            LabeledField(
              label: t('bag.reorderLabel'),
              child: DropdownButtonFormField<int>(
                initialValue: intervals.contains(days) ? days : null,
                icon: const Icon(AppIcons.caretDown, size: 18),
                decoration: const InputDecoration(),
                items: [
                  for (final n in intervals) DropdownMenuItem(value: n, child: Text(t('bag.reorderEvery', {'n': n}))),
                ],
                onChanged: (n) => n == null ? null : controller.every(plan, n),
              ),
            ),
            FilledButton(onPressed: () => controller.refill(plan), child: Text(caps(t('account.reorderNow')))),
            Wrap(
              alignment: WrapAlignment.center,
              children: [
                TextButton(
                  onPressed: () => controller.status(plan, status == 'paused' ? 'active' : 'paused'),
                  child: Text(caps(status == 'paused' ? t('account.reorderResume') : t('account.reorderPause'))),
                ),
                TextButton(
                  onPressed: () => controller.status(plan, 'cancelled'),
                  style: TextButton.styleFrom(foregroundColor: context.colors.error),
                  child: Text(caps(t('account.reorderStop'))),
                ),
              ],
            ),
          ],
        );
      },
    );
  }
}
