import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';

/// One choice on the product page, as the website's ".opt": a small-capitals label, the chosen value in plum
/// italics on the other side, the controls under it, and a hairline below.
class OptionBlock extends StatelessWidget {
  const OptionBlock({super.key, required this.label, this.value, required this.child});

  final String label;
  final String? value;
  final Widget child;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      border: Border(bottom: BorderSide(color: context.colors.line)),
    ),
    child: Padding(
      padding: const EdgeInsets.symmetric(vertical: 22),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 14,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              Expanded(child: Text(caps(label), style: context.text.labelMedium)),
              if (value != null)
                Text(
                  value!,
                  style: context.text.headlineSmall.copyWith(
                    fontStyle: FontStyle.italic,
                    fontWeight: FontWeight.w400,
                    color: context.colors.accent,
                  ),
                ),
            ],
          ),
          child,
        ],
      ),
    ),
  );
}
