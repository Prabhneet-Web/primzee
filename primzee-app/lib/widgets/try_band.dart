import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/controller/scan_controller.dart';
import 'package:primzee/presentation/home/model/portrait.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/rich_words.dart';
import 'package:primzee/widgets/scan.dart';

/// The try-on band, plum from edge to edge by day and at night: one woman in the shades of one product (where the
/// catalogue has no such photos, Admin's picture), and the button to the camera, which starts with the shade that shows
/// more. Words for everything once the shop sells more than Lenses.
class TryBand extends StatelessWidget {
  const TryBand({super.key});

  @override
  Widget build(BuildContext context) {
    final image = t('media.tryImage'), nav = MainNavigationController.to, c = context.colors;
    final arabic = WordsService.to.isArabic;
    final wide = MediaQuery.sizeOf(context).width,
        white = FilledButton.styleFrom(backgroundColor: c.onBand, foregroundColor: c.band);
    return Obx(() {
      final shop = ShopService.to, any = shop.several ? 'Any' : '';
      final shades = samePortrait(shop.lenses).take(6).toList(); // as many as a phone has room for
      return ColoredBox(
        color: c.plum,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (shades.isNotEmpty)
              Scan(shades)
            else if (image.isNotEmpty)
              AspectRatio(
                aspectRatio: 1 / .88,
                child: NetImage(image, label: t('home.tryImageAlt'), alignment: const Alignment(0, -.3)),
              ),
            Padding(
              padding: const EdgeInsets.fromLTRB(AppSpace.screen, AppSpace.xxl, AppSpace.screen, 40),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Semantics(
                    header: true,
                    child: RichWords(
                      t('home.tryTitle$any').replaceFirst(RegExp(' ?<em>'), '\n<em>'), // a line of its own
                      dark: true,
                      style: context.text.headlineLarge.copyWith(
                        color: c.onBand,
                        fontSize: (wide * .1).clamp(32.0, 44.0),
                        height: arabic ? 1.3 : 1.1,
                      ),
                    ),
                  ),
                  SizedBox(height: arabic ? 20 : 8), // clear of the mark under its last word
                  Text(
                    t('home.tryText$any'),
                    style: context.text.bodyLarge.copyWith(color: c.onBand.withValues(alpha: .84)),
                  ),
                  const SizedBox(height: AppSpace.xl),
                  if (shop.products.any((p) => p.variants.any((v) => v.tryOn)))
                    FilledButton.icon(
                      onPressed: () => shades.isEmpty
                          ? nav.tab.value = MainNavigationController.tryOn
                          : Get.toNamed(AppRoutes.tryOn, arguments: shades[ScanController.to.lead].code),
                      style: white,
                      icon: const Icon(AppIcons.camera, size: 20),
                      label: Text(t('home.tryOpen')),
                    )
                  else
                    FilledButton(
                      onPressed: () => nav.tab.value = MainNavigationController.shop,
                      style: white,
                      child: Text(t('home.tryBrowse$any')),
                    ),
                ],
              ),
            ),
          ],
        ),
      );
    });
  }
}
