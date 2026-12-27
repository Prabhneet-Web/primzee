import 'package:flutter/material.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';

/// The small plum line over a heading, as the website's eyebrows: the only words in capitals (Arabic has none). On a
/// dark band it turns pale plum.
class Eyebrow extends StatelessWidget {
  const Eyebrow(this.text, {super.key, this.dark = false, this.color});

  final String text;
  final bool dark;

  /// Another colour than plum: quiet, for a brand beside its product's name.
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final arabic = WordsService.to.isArabic;
    return Text(
      arabic ? text : text.toUpperCase(),
      style: context.text.labelSmall.copyWith(
        color: color ?? (dark ? context.colors.bandAccent : context.colors.accent),
        letterSpacing: arabic ? 0 : 1.7,
      ),
    );
  }
}
