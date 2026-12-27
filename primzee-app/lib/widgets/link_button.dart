import 'package:flutter/material.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_theme.dart';

/// The website's ".link": underlined words with an arrow, for the quieter way on.
class LinkButton extends StatelessWidget {
  const LinkButton(this.label, {super.key, required this.onPressed, this.dark = false, this.arrow = true});

  final String label;
  final VoidCallback onPressed;
  final bool dark;

  /// None where a button over it already points the way.
  final bool arrow;

  @override
  Widget build(BuildContext context) => TextButton(
    onPressed: onPressed,
    style: TextButton.styleFrom(
      foregroundColor: dark ? context.colors.onBand : context.colors.text,
      padding: EdgeInsets.zero, // in line with the heading over it
      textStyle: context.text.labelLarge.copyWith(decoration: TextDecoration.underline),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      spacing: 8,
      children: [
        Flexible(child: Text(label)),
        if (arrow) const Icon(AppIcons.arrowForward, size: 16),
      ],
    ),
  );
}
