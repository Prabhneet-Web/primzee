import 'package:flutter/material.dart';

import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/scaling_utility.dart';
import 'package:primzee/utils/shades.dart';
import 'package:primzee/widgets/link_button.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/section_head.dart';

/// The colour families staff set, each a leaf-framed eye photo with its name in Playfair, opening its shop page.
class ColourFamilies extends StatelessWidget {
  const ColourFamilies({super.key});

  @override
  Widget build(BuildContext context) {
    final shop = ShopService.to, shades = shadesOf(shop.lenses.toList()), c = context.colors;
    final families = shop.options('color_family');
    return Padding(
      padding: sectionPadding.copyWith(start: 0, end: 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: AppSpace.xxl,
        children: [
          Padding(
            padding: scale.getPadding(horizontal: AppSpace.screen),
            child: SectionHead(
              eyebrow: t('home.famEyebrow'),
              title: t('home.famTitle'),
              action: LinkButton(
                t('home.famViewAll'),
                onPressed: () => MainNavigationController.to.tab.value = MainNavigationController.shop,
              ),
            ),
          ),
          // The photo (about 160 with its gaps) and two lines of text that grow with the phone's text size (R4-A-10).
          SizedBox(
            height: 160 + MediaQuery.textScalerOf(context).scale(80),
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              padding: scale.getPadding(horizontal: AppSpace.screen),
              itemCount: families.length,
              separatorBuilder: (_, _) => const SizedBox(width: 14),
              itemBuilder: (context, i) {
                final f = families[i];
                return SizedBox(
                  width: 148,
                  child: InkWell(
                    onTap: () => AppRoutes.openShop(f.value),
                    customBorder: const RoundedRectangleBorder(borderRadius: AppRadius.leaf),
                    child: Column(
                      spacing: 4,
                      children: [
                        AspectRatio(
                          aspectRatio: 1 / 1.06,
                          child: ClipRRect(
                            borderRadius: AppRadius.leaf,
                            child: ColoredBox(
                              color: c.raised,
                              child: NetImage(f.image, alignment: const Alignment(-.2, 0)),
                            ),
                          ),
                        ),
                        const SizedBox(height: 8),
                        // One line, shrunk to the tile's width with the biggest text sizes.
                        FittedBox(
                          fit: BoxFit.scaleDown,
                          child: Text(f.label, style: context.text.headlineMedium, maxLines: 1),
                        ),
                        // "2 styles · 3 tones" ("1 style", "1 tone"), on one line however narrow the tile.
                        if (shades.where((s) => s.family == f.value).length case final tones)
                          FittedBox(
                            fit: BoxFit.scaleDown,
                            child: Text(
                              caps(
                                '${f.count == 1 ? t('home.famStyle') : t('home.famStyles', {'n': f.count})} · '
                                '${tones == 1 ? t('home.famTone') : t('home.famTones', {'t': tones})}',
                              ),
                              maxLines: 1,
                              style: context.text.labelMedium.copyWith(
                                color: c.muted,
                                fontWeight: FontWeight.w600,
                                letterSpacing: WordsService.to.isArabic ? 0 : 1,
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
