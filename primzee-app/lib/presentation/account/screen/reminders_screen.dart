import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/reminders_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/account_page.dart';
import 'package:primzee/widgets/card_actions.dart';
import 'package:primzee/widgets/card_header.dart';
import 'package:primzee/widgets/section_card.dart';

/// Lens reminders, each on its card: which lenses, how often, the next day; "I've changed them", pause and remove.
class RemindersScreen extends GetView<RemindersController> {
  const RemindersScreen({super.key});

  @override
  Widget build(BuildContext context) => AccountPage(
    title: t('account.reminders'),
    list: controller,
    emptyIcon: AppIcons.bell,
    emptyTitle: t('account.reminderEmpty'),
    emptyText: t('account.reminderEmptyText'),
    action: FilledButton(onPressed: controller.add, child: Text(t('account.reminderAdd'))),
    intro: t('account.reminderEmptyText'),
    row: (r) {
      final days = (r['interval_days'] as num?)?.toInt() ?? 0, active = r['is_active'] == true;
      return SectionCard(
        endsInLink: true,
        children: [
          CardHeader('${r['reminder_label']}', tag: active ? null : t('account.reminderPausedLabel')),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 4,
            children: [
              if (active)
                Text(
                  t('account.reminderNext', {'date': dayAs('${r['next_due_on']}', 'EEE d MMMM')}),
                  style: context.text.labelLarge,
                ),
              Text(
                days == 1 ? t('account.reminderDaily') : t('account.reminderEvery', {'n': days}),
                style: context.text.bodyMedium.copyWith(color: context.colors.muted),
              ),
            ],
          ),
          if (active)
            OutlinedButton(onPressed: () => controller.replaced(r), child: Text(t('account.reminderReplaced'))),
          CardActions(
            [
              if (active) (t('account.reminderCalendar'), () => controller.calendar(r)),
              (active ? t('account.reorderPause') : t('account.reorderResume'), () => controller.toggle(r)),
            ],
            last: (t('account.removeAddress'), () => controller.remove(r)),
          ),
        ],
      );
    },
  );
}
