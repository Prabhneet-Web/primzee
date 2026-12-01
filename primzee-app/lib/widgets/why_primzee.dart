import 'package:flutter/material.dart';

import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/iris_dot.dart';
import 'package:primzee/widgets/offer_card.dart';
import 'package:primzee/widgets/section_head.dart';

/// The offer band: the welcome offer staff chose in Admin (when there is one), then why PRIMZEE on a soft panel.
class WhyPrimzee extends StatelessWidget {
  const WhyPrimzee({super.key});

  @override
  Widget build(BuildContext context) {
    final offer = ConfigService.to.config['home_offer'] as Map?, c = context.colors;
    return Padding(
      padding: sectionPadding,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: AppSpace.md,
        children: [
          if (offer != null) OfferCard(offer),
          Container(
            padding: const EdgeInsets.all(26),
            decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(AppRadius.xl)),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 26,
              children: [
                for (final (title, text, hex) in [
                  (t('home.care1'), t('home.care1Text'), '#628eac'),
                  (t('home.care2'), t('home.care2Text'), '#b99a62'),
                  (t('home.care3'), t('home.care3Text'), '#6d865f'),
                ])
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    spacing: 6,
                    children: [
                      IrisDot(hex, size: 44),
                      const SizedBox(height: 8),
                      Text(title, style: context.text.headlineSmall.copyWith(fontSize: 19)),
                      Text(text, style: context.text.bodyMedium.copyWith(color: c.textSecondary, height: 1.55)),
                    ],
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
