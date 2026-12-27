import 'package:flutter/material.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_colors.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';

/// The PRIMZEE Club card, plum glowing from its top corner, by day and at night alike: the wallet's balance and the
/// points stand on it. Its rows are built with the night's colours, whatever the page's.
class ClubCard extends StatelessWidget {
  const ClubCard({super.key, required this.rows});

  final List<Widget> Function(BuildContext context) rows;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 16),
    child: Theme(
      data: AppTheme.night(arabic: WordsService.to.isArabic),
      child: Material(
        borderRadius: BorderRadius.circular(AppRadius.panel),
        clipBehavior: Clip.antiAlias,
        child: Ink(
          decoration: const BoxDecoration(
            gradient: RadialGradient(
              center: AlignmentDirectional.topEnd,
              radius: 1.8,
              colors: AppColors.plumGlow,
              stops: [0, .44, 1],
            ),
          ),
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 8), // it ends on a link or a row with room of its own
          child: Builder(
            builder: (inner) =>
                Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 14, children: rows(inner)),
          ),
        ),
      ),
    ),
  );
}
