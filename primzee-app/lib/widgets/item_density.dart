import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';

/// A lash's fullness as six steps, over its name in the facts; screen readers hear the name alone.
class ItemDensity extends StatelessWidget {
  const ItemDensity(this.value, {super.key});

  final String value;

  static const steps = ['ultra_light', 'light', 'medium', 'full', 'extra_full', 'mega'];

  @override
  Widget build(BuildContext context) {
    final c = context.colors, step = steps.indexOf(value);
    return Row(
      spacing: 4,
      children: [
        for (var i = 0; i < steps.length; i++)
          Flexible(
            child: Container(
              constraints: const BoxConstraints(maxWidth: 22),
              height: 6,
              decoration: BoxDecoration(color: i <= step ? c.accent : c.line2, borderRadius: BorderRadius.circular(3)),
            ),
          ),
      ],
    );
  }
}
