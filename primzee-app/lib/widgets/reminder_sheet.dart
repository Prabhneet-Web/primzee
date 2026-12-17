import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/sheet.dart';

import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/presentation/account/controller/reminders_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/form_sheet.dart';
import 'package:primzee/services/config_service.dart';

/// Add a lens reminder: which lenses, how often they're changed, and the first day.
class ReminderSheet extends StatelessWidget {
  const ReminderSheet({super.key, required this.controller});

  final RemindersController controller;

  static void open(RemindersController controller) => openSheet(ReminderSheet(controller: controller));

  @override
  Widget build(BuildContext context) => Obx(
    () => FormSheet(
      title: t('account.reminderAdd'),
      children: [
        LabeledField(
          label: t('account.reminderName'),
          help: t('account.reminderNameHelp'),
          child: TextField(controller: controller.label, decoration: InputDecoration()),
        ),
        Text(caps(t('account.reminderInterval')), style: Theme.of(context).textTheme.labelMedium),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final n in controller.intervals)
              ChoiceChip(
                label: Text(n == 1 ? t('account.reminderDaily') : t('account.reminderEvery', {'n': n})),
                selected: controller.interval.value == n,
                onSelected: (_) {
                  controller.interval.value = n;
                  controller.first.value = DateTime.now().add(Duration(days: n));
                },
              ),
          ],
        ),
        // A date picked like any other field: its label above, the date in a field-like box (as the gift card's).
        LabeledField(
          label: t('account.reminderFirst'),
          child: InkWell(
            borderRadius: BorderRadius.circular(AppRadius.field),
            onTap: () async {
              final picked = await showDatePicker(
                context: context,
                firstDate: DateTime.now(),
                lastDate: DateTime.now().add(const Duration(days: 400)),
                initialDate: controller.first.value,
              );
              if (picked != null) controller.first.value = picked;
            },
            child: InputDecorator(
              decoration: const InputDecoration(suffixIcon: Icon(AppIcons.calendar, size: 20)),
              child: Text(day(controller.first.value.toIso8601String()), style: context.text.bodyLarge),
            ),
          ),
        ),
        Text(
          t(ConfigService.to.channels.isEmpty ? 'account.reminderNoteCalendar' : 'account.reminderNote'),
          style: Theme.of(context).textTheme.bodySmall,
        ),
        FilledButton(
          onPressed: controller.busy.value ? null : controller.save,
          child: Text(caps(t('account.reminderSave'))),
        ),
      ],
    ),
  );
}
