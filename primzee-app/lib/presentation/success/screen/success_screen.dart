import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/page_scaffold.dart';
import 'package:primzee/widgets/rich_words.dart';
import 'package:primzee/widgets/section_card.dart';
import 'package:primzee/widgets/success_mark.dart';
import 'package:primzee/widgets/summary_row.dart';

/// What a success screen says: the eyebrow, a title (its `<em>` words in pale plum italics), a line, the figures that
/// changed, and the way on (a second, quieter one if there is one).
typedef SuccessArgs = ({
  String eyebrow,
  String title,
  String text,
  List<(String, String)> rows,
  String primary,
  VoidCallback onPrimary,
  String? secondary,
  VoidCallback? onSecondary,
});

/// A payment that landed, given its moment: the success mark on the page's plum glow, the words centred under it,
/// what changed on a glass panel, and one clear way on at the thumb. Back goes where the shopper came from.
class SuccessScreen extends StatelessWidget {
  const SuccessScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final a = Get.arguments as SuccessArgs, c = context.colors;
    return Scaffold(
      backgroundColor: c.background,
      body: DecoratedBox(
        decoration: BoxDecoration(gradient: c.isDay ? PageScaffold.wash : PageScaffold.band),
        child: SafeArea(
          child: LayoutBuilder(
            builder: (context, box) => SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(AppSpace.screen, 24, AppSpace.screen, 16),
              child: ConstrainedBox(
                constraints: BoxConstraints(minHeight: box.maxHeight - 40),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        const SizedBox(height: 48),
                        const Center(child: SuccessMark()),
                        const SizedBox(height: 56),
                        Text(
                          caps(a.eyebrow),
                          textAlign: TextAlign.center,
                          style: context.text.labelMedium.copyWith(color: c.accent),
                        ),
                        const SizedBox(height: 10),
                        // Said once when it opens, so a screen reader hears the news first.
                        Semantics(
                          header: true,
                          liveRegion: true,
                          child: RichWords(a.title, style: context.text.displaySmall, textAlign: TextAlign.center),
                        ),
                        const SizedBox(height: 12),
                        Text(
                          a.text,
                          textAlign: TextAlign.center,
                          style: context.text.bodyLarge.copyWith(color: c.textSecondary),
                        ),
                        if (a.rows.isNotEmpty) ...[
                          const SizedBox(height: 28),
                          SectionCard(
                            spacing: 0,
                            children: [for (final (label, value) in a.rows) SummaryRow(label, value)],
                          ),
                        ],
                      ],
                    ),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        const SizedBox(height: 32),
                        FilledButton(onPressed: a.onPrimary, child: Text(caps(a.primary))),
                        if (a.secondary case final secondary?) ...[
                          const SizedBox(height: 8),
                          TextButton(onPressed: a.onSecondary, child: Text(caps(secondary))),
                        ],
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
