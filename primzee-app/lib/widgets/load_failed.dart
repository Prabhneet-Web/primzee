import 'package:flutter/material.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/widgets/empty_state.dart';

/// Shown when a list or page couldn't load: the website's error words and a Try again button. Alone on a page, give it
/// [alone]: in the middle, clear of the edges.
class LoadFailed extends StatelessWidget {
  const LoadFailed({super.key, required this.onRetry, this.alone = false});

  final VoidCallback onRetry;
  final bool alone;

  @override
  Widget build(BuildContext context) {
    final card = EmptyState(
      eyebrow: t('error.eyebrow'),
      title: t('error.title'),
      text: t('error.text'),
      action: OutlinedButton(onPressed: onRetry, child: Text(t('error.retry'))),
    );
    return alone
        ? Center(
            child: Padding(padding: const EdgeInsets.all(AppSpace.screen), child: card),
          )
        : card;
  }
}
