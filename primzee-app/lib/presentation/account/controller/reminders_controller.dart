import 'package:add_2_calendar/add_2_calendar.dart';
import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/account/controller/list_controller.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/widgets/feedback.dart';
import 'package:primzee/widgets/reminder_sheet.dart';

/// Lens reminders: when to change the lenses (every day, every 14 days…); "I've changed them" starts the count
/// again. Staff set the choices of days in Admin.
class RemindersController extends ListController {
  @override
  String get path => '/api/v1/store/me/reminders';

  final label = TextEditingController();
  final interval = 30.obs;
  final first = DateTime.now().add(const Duration(days: 30)).obs;

  List<int> get intervals => [
    for (final n in ConfigService.to.config['reminder_intervals'] as List? ?? const [1, 14, 30, 90]) n as int,
  ];

  void add() {
    label.clear();
    interval.value = intervals.contains(30) ? 30 : intervals.first;
    first.value = DateTime.now().add(Duration(days: interval.value));
    ReminderSheet.open(this);
  }

  Future<void> save() async {
    if (label.text.trim().isEmpty) return showToast(t('account.reminderNameMissing'), error: true);
    final done = await act(
      () => ApiService.to.post(path, {
        'reminder_label': label.text.trim(),
        'interval_days': interval.value,
        'next_due_on': first.value.toIso8601String().substring(0, 10),
        'is_active': true,
      }),
      done: t('account.reminderSaved'),
    );
    if (done) Get.back();
  }

  Future<void> replaced(Map r) =>
      act(() => ApiService.to.post('$path/${r['id']}/replaced'), done: t('account.reminderReplacedToast'));

  Future<void> toggle(Map r) =>
      act(() => ApiService.to.patch('$path/${r['id']}', {'is_active': r['is_active'] != true}));

  Future<void> remove(Map r) => act(() => ApiService.to.delete('$path/${r['id']}'));

  /// "Add to calendar", as the website: the phone's own new-event screen, filled in and repeating, for the shopper
  /// to save, so the phone reminds them even without email. Cancelling there adds nothing.
  Future<void> calendar(Map r) => Add2Calendar.addEvent2Cal(calendarEvent(r));

  /// At 9:00 on the next day due (the website's file rings then too), then every N days.
  static Event calendarEvent(Map r) {
    final due = DateTime.tryParse('${r['next_due_on']}') ?? DateTime.now();
    final start = DateTime(due.year, due.month, due.day, 9);
    return Event(
      title: t('account.reminderCalendarTitle', {'label': '${r['reminder_label']}'}),
      startDate: start,
      endDate: start.add(const Duration(minutes: 15)),
      iosParams: const IOSParams(reminder: Duration.zero),
      recurrence: Recurrence(frequency: Frequency.daily, interval: (r['interval_days'] as num?)?.toInt() ?? 30),
    );
  }

  @override
  void onClose() {
    label.dispose();
    super.onClose();
  }
}
