import 'package:flutter/material.dart';

import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/scaling_utility.dart';
import 'package:primzee/widgets/eyebrow.dart';

/// The website's panel: a soft grey card with round corners and no border, its title in plain sans (not the display
/// serif), then its fields and rows. White fields sit on it.
class SectionCard extends StatelessWidget {
  const SectionCard({
    super.key,
    required this.children,
    this.title,
    this.eyebrow,
    this.spacing = 14,
    this.lead,
    this.action,
    this.endsInLink = false,
  });

  final List<Widget> children;
  final String? title, eyebrow;
  final double spacing;

  /// Over the title: the news ("Arrives by Tue 29 Dec").
  final Widget? lead;

  /// At the title's end: a quiet link ("Download statement").
  final Widget? action;

  /// Its last row is a link, with room of its own around the word: less under it, so the card ends as evenly as it starts.
  final bool endsInLink;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    // A Material, not a coloured box, so the rows on it (ticks, choices, switches) still show their press ripple.
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      // Frosted glass on the night: a light wash with a hairline edge catching the light.
      child: Material(
        color: c.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.panel),
          side: BorderSide(color: c.line),
        ),
        clipBehavior: Clip.antiAlias,
        child: Padding(
          padding: EdgeInsets.fromLTRB(20, action == null ? 20 : 8, 20, endsInLink ? 8 : 20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: spacing,
            children: [
              ?lead,
              if (eyebrow != null || title != null)
                Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  spacing: 6,
                  children: [
                    if (eyebrow != null) Eyebrow(eyebrow!),
                    if (title != null)
                      // The link goes under the title where they don't fit side by side (large text).
                      Wrap(
                        alignment: WrapAlignment.spaceBetween,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: 12,
                        children: [
                          Semantics(
                            header: true,
                            child: Text(
                              title!,
                              style: context.text.titleLarge.copyWith(
                                fontSize: 19.sp,
                                height: 1.25,
                                letterSpacing: -.2,
                              ),
                            ),
                          ),
                          ?action,
                        ],
                      ),
                  ],
                ),
              ...children,
            ],
          ),
        ),
      ),
    );
  }
}
