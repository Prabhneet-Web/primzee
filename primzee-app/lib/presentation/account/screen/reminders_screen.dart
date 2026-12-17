import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/reminders_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/account_page.dart';
import 'package:primzee/widgets/card_header.dart';
import 'package:primzee/widgets/notice_box.dart';
import 'package:primzee/widgets/section_card.dart';

/// Lens reminders as white cards: which lenses, how often, the next day; "I've changed them", pause and remove.
class RemindersScreen extends GetView<RemindersController> {
  const RemindersScreen({super.key});

  @override
  Widget build(BuildContext context) => AccountPage(
    title: t('account.reminders'),
    eyebrow: t('account.eyebrow'),
    list: controller,
    emptyTitle: t('account.reminderEmpty'),
    emptyText: t('account.reminderEmptyText'),
    action: FilledButton(onPressed: controller.add, child: Text(caps(t('account.reminderAdd')))),
    row: (r) {
      final days = (r['interval_days'] as num?)?.toInt() ?? 0, active = r['is_active'] == true;
      return SectionCard(
        children: [
          CardHeader(
            icon: AppIcons.bell,
            title: '${r['reminder_label']}',
            subtitle: days == 1 ? t('account.reminderDaily') : t('account.reminderEvery', {'n': days}),
            tag: active ? null : t('account.reminderPausedLabel'),
            quiet: true,
          ),
          if (active)
            NoticeBox(t('account.reminderNext', {'date': day('${r['next_due_on']}')}), icon: AppIcons.calendar),
          Wrap(
            children: [
              if (active) ...[
                TextButton(onPressed: () => controller.replaced(r), child: Text(caps(t('account.reminderReplaced')))),
                TextButton(onPressed: () => controller.calendar(r), child: Text(caps(t('account.reminderCalendar')))),
              ],
              TextButton(
                onPressed: () => controller.toggle(r),
                child: Text(caps(active ? t('account.reorderPause') : t('account.reorderResume'))),
              ),
              TextButton(
                onPressed: () => controller.remove(r),
                style: TextButton.styleFrom(foregroundColor: context.colors.error),
                child: Text(caps(t('account.removeAddress'))),
              ),
            ],
          ),
        ],
      );
    },
  );
}
