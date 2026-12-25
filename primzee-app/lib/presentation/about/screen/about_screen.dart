import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/eyebrow.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/rich_words.dart';

/// About PRIMZEE, short, as the website's: the title and line, the photo staff chose, the philosophy, the quote,
/// and how the shop looks after its shoppers.
class AboutScreen extends StatelessWidget {
  const AboutScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.colors, image = t('media.aboutStory');
    return Scaffold(
      appBar: AppBar(),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(AppSpace.screen, 24, AppSpace.screen, 40),
        children: [
          Eyebrow(t('about.eyebrow')),
          const SizedBox(height: 12),
          Semantics(header: true, child: RichWords(t('about.title'), style: context.text.displaySmall)),
          const SizedBox(height: 12),
          Text(
            t('about.lede'),
            style: context.text.bodyLarge.copyWith(color: c.textSecondary, fontWeight: FontWeight.w300),
          ),
          if (image.isNotEmpty) ...[
            const SizedBox(height: 24),
            ClipRRect(
              borderRadius: AppRadius.leaf,
              child: AspectRatio(
                aspectRatio: 4 / 5,
                child: NetImage(image, label: t('about.alt')),
              ),
            ),
          ],
          const SizedBox(height: 32),
          Eyebrow(t('about.philosophy')),
          const SizedBox(height: 12),
          RichWords(t('about.heading'), style: context.text.headlineLarge),
          const SizedBox(height: 12),
          Text(t('about.p1'), style: context.text.bodyLarge.copyWith(color: c.textSecondary)),
          const SizedBox(height: 10),
          Text(t('about.p2'), style: context.text.bodyLarge.copyWith(color: c.textSecondary)),
          const SizedBox(height: 28),
          RichWords(
            t('about.quote'),
            style: context.text.headlineMedium.copyWith(
              fontStyle: FontStyle.italic,
              fontWeight: FontWeight.w400,
              color: c.accent,
            ),
          ),
          const SizedBox(height: 6),
          Text(caps(t('about.signature')), style: context.text.labelMedium.copyWith(color: c.muted)),
          const SizedBox(height: 28),
          for (final (title, text, icon) in [
            (t('about.craft1'), t('about.craft1Text'), AppIcons.camera),
            (t('about.craft2'), t('about.craft2Text'), AppIcons.check),
            (t('about.craft3'), t('about.craft3Text'), AppIcons.shieldCheck),
          ])
            Padding(
              padding: const EdgeInsets.only(bottom: 20),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: 16,
                children: [
                  Icon(icon, size: 24, color: c.accent),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(title, style: context.text.headlineSmall),
                        Text(text, style: context.text.bodyMedium.copyWith(color: c.textSecondary)),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          OutlinedButton(
            onPressed: () {
              Get.until((route) => route.isFirst);
              MainNavigationController.to.tab.value = MainNavigationController.shop;
            },
            child: Text(caps(t('about.explore'))),
          ),
        ],
      ),
    );
  }
}
