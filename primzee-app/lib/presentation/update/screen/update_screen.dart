import 'package:flutter/material.dart';

import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/widgets/empty_state.dart';

/// This build is older than Admin allows (Settings › App config, minimum versions).
class UpdateScreen extends StatelessWidget {
  const UpdateScreen({super.key});

  @override
  Widget build(BuildContext context) {
    // ponytail: no store button until the app has App Store and Play listings (M4); the words say where to update.
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(AppSpace.screen),
            child: EmptyState(
              icon: AppIcons.sparkle,
              title: t('app.updateTitle'),
              text: t('app.updateText'),
              // Staff may have lowered the minimum since: look again (this also happens on coming back to the app).
              action: FilledButton(
                onPressed: () => ConfigService.to.catchUp(force: true),
                child: Text(t('error.retry')),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
