import 'package:flutter/material.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/scaling_utility.dart';
import 'package:primzee/widgets/rich_words.dart';

/// Shown when a list or page couldn't load: the website's error words and a Try again button.
class LoadFailed extends StatelessWidget {
  const LoadFailed({super.key, required this.onRetry});

  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: scale.getPadding(all: AppSpace.screen),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        spacing: AppSpace.md,
        children: [
          RichWords(t('error.title'), style: context.text.headlineSmall, textAlign: TextAlign.center),
          Text(
            t('error.text'),
            style: context.text.bodyMedium.copyWith(color: context.colors.muted),
            textAlign: TextAlign.center,
          ),
          OutlinedButton(onPressed: onRetry, child: Text(caps(t('error.retry')))),
        ],
      ),
    ),
  );
}
