import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';

/// One choice on the product page, as the website's ".opt": a small-capitals label, the chosen value in plum
/// italics on the other side, the controls under it (none when there's nothing to choose), and a hairline below.
class OptionBlock extends StatelessWidget {
  const OptionBlock({super.key, required this.label, this.value, this.child});

  final String label;
  final String? value;
  final Widget? child;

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
              // Wraps beside the label rather than running off the side with the biggest text.
              if (value != null)
                Flexible(
                  child: Text(
                    value!,
                    textAlign: TextAlign.end,
                    style: context.text.headlineSmall.copyWith(
                      fontStyle: FontStyle.italic,
                      fontWeight: FontWeight.w400,
                      color: context.colors.accent,
                    ),
                  ),
                ),
            ],
          ),
          ?child,
        ],
      ),
    ),
  );
}
