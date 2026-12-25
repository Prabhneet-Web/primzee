import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/link_button.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/section_head.dart';

/// The try-on band: see a shade on your own eyes, or browse every shade up close. Words for everything once the shop
/// sells more than Lenses, as the website's.
class TryBand extends StatelessWidget {
  const TryBand({super.key});

  @override
  Widget build(BuildContext context) {
    final image = t('media.tryImage'), nav = MainNavigationController.to;
    return Obx(() {
      final any = ShopService.to.several ? 'Any' : '';
      return Padding(
        padding: sectionPadding,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: AppSpace.lg,
          children: [
            SectionHead(eyebrow: t('home.tryEyebrow'), title: t('home.tryTitle$any')),
            Text(
              t('home.tryText$any'),
              style: context.text.bodyLarge.copyWith(color: context.colors.textSecondary, fontWeight: FontWeight.w300),
            ),
            if (image.isNotEmpty)
              ClipRRect(
                borderRadius: BorderRadius.circular(AppRadius.lg),
                child: AspectRatio(
                  aspectRatio: 16 / 9,
                  child: NetImage(image, label: t('home.tryImageAlt')),
                ),
              ),
            Wrap(
              spacing: AppSpace.lg,
              runSpacing: AppSpace.sm,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                FilledButton(
                  onPressed: () => nav.tab.value = MainNavigationController.tryOn,
                  child: Text(caps(t('home.tryOpen'))),
                ),
                LinkButton(t('home.tryBrowse$any'), onPressed: () => nav.tab.value = MainNavigationController.shop),
              ],
            ),
          ],
        ),
      );
    });
  }
}
