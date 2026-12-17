import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/sheet.dart';
import 'package:primzee/widgets/choice_tile.dart';

/// Account › Appearance, as the phone's own pickers: as the phone is set, light, or dark. Applies at once and
/// stays on this phone.
class AppearanceSheet extends StatelessWidget {
  const AppearanceSheet({super.key});

  static const choices = ['system', 'light', 'dark'];

  static void open() => openSheet(const AppearanceSheet());

  @override
  Widget build(BuildContext context) => SafeArea(
    child: Padding(
      padding: const EdgeInsets.fromLTRB(AppSpace.screen, 4, AppSpace.screen, 16),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 10,
        children: [
          Text(t('app.appearance'), style: context.text.titleLarge),
          const SizedBox(height: 2),
          for (final choice in choices)
            ChoiceTile(
              selected: AppTheme.appearance.value == choice,
              title: t('app.appearances.$choice'),
              onTap: () {
                Get.back();
                AppTheme.use(choice);
              },
            ),
        ],
      ),
    ),
  );
}
