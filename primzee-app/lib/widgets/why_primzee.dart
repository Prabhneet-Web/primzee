import 'package:flutter/material.dart';

import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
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
                for (final (title, text, icon) in [
                  (t('home.care1'), t('home.care1Text'), AppIcons.check),
                  (t('home.care2'), t('home.care2Text'), AppIcons.truck),
                  (t('home.care3'), t('home.care3Text'), AppIcons.chat),
                ])
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    spacing: 16,
                    children: [
                      Icon(icon, size: 24, color: c.accent),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          spacing: 6,
                          children: [
                            Text(title, style: context.text.headlineSmall.copyWith(fontSize: 19)),
                            Text(text, style: context.text.bodyMedium.copyWith(color: c.textSecondary, height: 1.55)),
                          ],
                        ),
                      ),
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
