import 'package:flutter/material.dart';

import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/eyebrow.dart';
import 'package:primzee/widgets/rich_words.dart';

/// Nothing here yet (an empty bag, no orders), on a soft panel: an icon that fits the page, or a few small words in its
/// place, then the message with its italic word, a line under it and the way on.
class EmptyState extends StatelessWidget {
  const EmptyState({super.key, this.icon, this.eyebrow, required this.title, this.text, this.action});

  final IconData? icon;
  final String? eyebrow;
  final String title;
  final String? text;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(vertical: 36, horizontal: 20),
      decoration: BoxDecoration(
        color: c.surface,
        border: Border.all(color: c.line),
        borderRadius: BorderRadius.circular(AppRadius.lg),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        spacing: 10,
        children: [
          if (icon != null)
            Container(
              width: 64,
              height: 64,
              margin: const EdgeInsets.only(bottom: 4),
              decoration: BoxDecoration(color: c.hover, shape: BoxShape.circle),
              child: Icon(icon, size: 26, color: c.accent),
            ),
          if (eyebrow case final words?) Eyebrow(words),
          Semantics(
            header: true,
            child: RichWords(title, style: context.text.displayMedium, textAlign: TextAlign.center),
          ),
          if (text case final line? when line.isNotEmpty)
            Text(
              line,
              style: context.text.bodyLarge.copyWith(color: c.muted),
              textAlign: TextAlign.center,
            ),
          if (action != null) Padding(padding: const EdgeInsets.only(top: 14), child: action),
        ],
      ),
    );
  }
}
