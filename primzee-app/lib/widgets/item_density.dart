import 'package:flutter/material.dart';

import 'package:primzee/presentation/product/model/attr.dart';
import 'package:primzee/utils/app_theme.dart';

/// A lash's fullness as six steps with its name beside them, never the bar alone (web ItemView's density).
class ItemDensity extends StatelessWidget {
  const ItemDensity(this.density, {super.key});

  final Attr density;

  static const steps = ['ultra_light', 'light', 'medium', 'full', 'extra_full', 'mega'];

  @override
  Widget build(BuildContext context) {
    final c = context.colors, step = steps.indexOf(density.value);
    return Row(
      spacing: 10,
      children: [
        ExcludeSemantics(
          child: Row(
            spacing: 3,
            children: [
              for (var i = 0; i < steps.length; i++)
                Container(
                  width: 14,
                  height: 6,
                  decoration: BoxDecoration(
                    color: i <= step ? c.accent : c.line2,
                    borderRadius: BorderRadius.circular(3),
                  ),
                ),
            ],
          ),
        ),
        Flexible(
          child: Text.rich(
            TextSpan(
              text: '${density.name}: ',
              children: [
                TextSpan(
                  text: density.label,
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
              ],
            ),
            style: context.text.bodyMedium.copyWith(color: c.textSecondary),
          ),
        ),
      ],
    );
  }
}
