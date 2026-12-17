import 'package:flutter/material.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';

/// − n + in a frosted pill, for how many boxes, from 1 to [max]. The number is announced as it changes.
class QtyStepper extends StatelessWidget {
  const QtyStepper({super.key, required this.value, required this.onChanged, this.max = 10});

  final int value, max;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: context.colors.hover,
      border: Border.all(color: context.colors.line),
      borderRadius: BorderRadius.circular(AppRadius.pill),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        IconButton(
          onPressed: value > 1 ? () => onChanged(value - 1) : null,
          icon: const Icon(AppIcons.minus, size: 18),
          tooltip: t('pdp.decrease'),
        ),
        SizedBox(
          width: 30,
          child: Semantics(
            liveRegion: true,
            child: Text(
              '$value',
              textAlign: TextAlign.center,
              style: context.text.titleMedium.copyWith(fontFeatures: const [FontFeature.tabularFigures()]),
            ),
          ),
        ),
        IconButton(
          onPressed: value < max ? () => onChanged(value + 1) : null,
          icon: const Icon(AppIcons.plus, size: 18),
          tooltip: t('pdp.increase'),
        ),
      ],
    ),
  );
}
