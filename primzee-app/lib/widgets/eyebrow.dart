import 'package:flutter/material.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';

/// The small plum capitals over a heading, as the website's eyebrows. On a dark band they turn pale plum.
class Eyebrow extends StatelessWidget {
  const Eyebrow(this.text, {super.key, this.dark = false});

  final String text;
  final bool dark;

  @override
  Widget build(BuildContext context) => Text(
    caps(text),
    style: context.text.labelMedium.copyWith(
      color: dark ? context.colors.bandAccent : context.colors.accent,
      letterSpacing: WordsService.to.isArabic ? 0 : 3.2,
    ),
  );
}
