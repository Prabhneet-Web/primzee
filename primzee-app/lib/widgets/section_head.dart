import 'package:flutter/material.dart';

import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/scaling_utility.dart';
import 'package:primzee/widgets/eyebrow.dart';
import 'package:primzee/widgets/rich_words.dart';

/// A section's plum eyebrow (when it has one), its Playfair heading with italic emphasis, and an optional link under it.
class SectionHead extends StatelessWidget {
  const SectionHead({super.key, this.eyebrow, required this.title, this.action, this.dark = false});

  final String? eyebrow;
  final String title;
  final Widget? action;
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
      if (action != null)
        Padding(
          padding: const EdgeInsetsDirectional.only(top: AppSpace.xs),
          child: action,
        ),
    ],
  );
}

/// The space around a home or product section, kept tight on a phone (owner, 2026-11-30: 48 read as empty).
EdgeInsetsDirectional get sectionPadding => scale.getPadding(horizontal: AppSpace.screen, vertical: 28);
