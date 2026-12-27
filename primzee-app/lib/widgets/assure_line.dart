import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';

/// A small promise with its icon: what delivery costs, how it can be paid (the website's .assure).
class AssureLine extends StatelessWidget {
  const AssureLine(this.icon, this.text, {super.key, this.link = false});

  final IconData icon;
  final String text;

  /// Underlined: a tap on it leads somewhere.
  final bool link;

  @override
  Widget build(BuildContext context) => Row(
    spacing: 12,
    children: [
      Icon(icon, size: 20, color: context.colors.accent),
      Expanded(
        child: Text(
          text,
          style: context.text.bodyMedium.copyWith(
            color: context.colors.textSecondary,
            decoration: link ? TextDecoration.underline : null,
            decorationColor: context.colors.muted,
          ),
        ),
      ),
    ],
  );
}
