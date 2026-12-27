import 'package:flutter/material.dart';

import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/offer_card.dart';
import 'package:primzee/widgets/section_head.dart';

/// The offer band: the welcome offer staff chose in Admin (when there is one), then why PRIMZEE, a plain list.
class WhyPrimzee extends StatelessWidget {
  const WhyPrimzee({super.key});

  @override
  Widget build(BuildContext context) {
    final offer = ConfigService.to.config['home_offer'] as Map?, c = context.colors;
    return Padding(
      padding: sectionPadding,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: AppSpace.xxl,
        children: [
          if (offer != null) OfferCard(offer),
          for (final (title, text, icon) in [
            (t('home.care1'), t('home.care1Text'), AppIcons.check),
            (t('home.care2'), t('home.care2Text'), AppIcons.truck),
            (t('home.care3'), t('home.care3Text'), AppIcons.chat),
          ])
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: AppSpace.lg,
              children: [
                Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: Icon(icon, size: 24, color: c.accent),
                ),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    spacing: AppSpace.xs,
                    children: [
                      Text(title, style: context.text.headlineSmall.copyWith(fontSize: 20)),
                      Text(
                        lastTwo(text),
                        style: context.text.bodyMedium.copyWith(fontSize: 15, color: c.textSecondary),
                      ),
                    ],
                  ),
                ),
              ],
            ),
        ],
      ),
    );
  }
}
