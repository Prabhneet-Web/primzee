import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/controller/home_controller.dart';
import 'package:primzee/presentation/home/model/best_tab.dart';
import 'package:primzee/presentation/home/model/home_choice.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/ink_tabs.dart';
import 'package:primzee/widgets/link_button.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/product_grid.dart';
import 'package:primzee/widgets/section_head.dart';

/// Bestsellers: four at a time, of everything or of one category (of one wear while the shop sells only Lenses), and
/// the way to the rest of them.
class Bestsellers extends StatelessWidget {
  const Bestsellers({super.key});

  @override
  Widget build(BuildContext context) {
    final choice = HomeController.to.choice('bestsellers');
    return Obx(() {
      final tabs = bestTabs(ShopService.to), any = ShopService.to.several ? 'Any' : '';
      BestTab tab(int i) => tabs[i < tabs.length ? i : 0]; // a category switched off since
      final shown = tab(choice.shown.value);
      return Padding(
        padding: sectionPadding.copyWith(left: 0, right: 0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: AppSpace.screen),
              child: SectionHead(eyebrow: t('home.bestEyebrow'), title: t('home.bestTitle$any')),
            ),
            if (tabs.length > 1) ...[
              const SizedBox(height: AppSpace.sm),
              InkTabs.title(
                [for (final tab in tabs) tab.name],
                selected: choice.at.value < tabs.length ? choice.at.value : 0,
                onPick: (i) => _pick(context, choice, i, tab(i)),
                label: t('home.bestTabs$any'),
                inset: AppSpace.screen,
              ),
            ],
            Container(
              height: 1,
              margin: const EdgeInsets.fromLTRB(AppSpace.screen, 0, AppSpace.screen, AppSpace.xl),
              color: tabs.length > 1 ? context.colors.line : null,
            ),
            // A shorter set never pulls the page up.
            ConstrainedBox(
              key: choice.place,
              constraints: BoxConstraints(minHeight: choice.high),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: AppSpace.screen),
                child: ProductGrid(shown.four),
              ),
            ),
            const SizedBox(height: AppSpace.md),
            Center(child: LinkButton(shown.more, onPressed: shown.open)),
          ],
        ),
      );
    });
  }

  void _pick(BuildContext context, HomeChoice choice, int i, BestTab tab) {
    final wide = MediaQuery.sizeOf(context).width / 2;
    choice.pick(i, [
      for (final p in tab.four)
        if (p.cardPhotos(p.variants.first.code).firstOrNull case final photo?) NetImage.ahead(context, photo.url, wide),
    ]);
  }
}
