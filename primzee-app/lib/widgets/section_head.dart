import 'package:flutter/material.dart';

import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/eyebrow.dart';
import 'package:primzee/widgets/rich_words.dart';

/// A section's plum eyebrow (when it has one) and its Playfair heading with italic emphasis.
class SectionHead extends StatelessWidget {
  const SectionHead({super.key, this.eyebrow, required this.title, this.dark = false});

  final String? eyebrow;
  final String title;
  final bool dark;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      if (eyebrow case final words?) ...[Eyebrow(words, dark: dark), const SizedBox(height: AppSpace.md)],
      Semantics(
        header: true,
        child: RichWords(
          title,
          dark: dark,
          style: context.text.headlineLarge.copyWith(color: dark ? context.colors.onBand : null),
        ),
      ),
    ],
  );
}

/// The space around a home or product section, kept tight on a phone (owner, 2026-11-30: 48 between two read as empty).
const sectionPadding = EdgeInsets.symmetric(horizontal: AppSpace.screen, vertical: 20);
