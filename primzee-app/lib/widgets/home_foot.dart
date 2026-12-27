import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/model/hero_act.dart';
import 'package:primzee/presentation/home/model/hero_look.dart';
import 'package:primzee/presentation/shop/model/shop_category.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/placed_photo.dart';
import 'package:primzee/widgets/rich_words.dart';

/// Where Home ends, black down to behind the tab bar: the shop in one line, the way to each category by somebody wearing
/// it, and what the law asks to say about contact lenses.
class HomeFoot extends StatelessWidget {
  const HomeFoot({super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Obx(() {
      final shop = ShopService.to, categories = shop.categories.toList();
      return Container(
        color: c.band,
        padding: EdgeInsets.fromLTRB(
          AppSpace.screen,
          c.isDay ? 40 : 20, // by day a ground of its own begins here
          AppSpace.screen,
          AppSpace.xxl + MediaQuery.paddingOf(context).bottom,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: AppSpace.xxl,
          children: [
            ConstrainedBox(
              constraints: BoxConstraints(
                maxWidth: WordsService.to.isArabic ? 500 : 290,
              ), // one line, or two about as long
              child: RichWords(
                lastTwo(t('home.heroTitleAny', {'word': anyWord(categories)})),
                dark: true,
                style: context.text.headlineLarge.copyWith(color: c.onBand, fontSize: 26, height: 1.2),
              ),
            ),
            if (shop.several)
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: AppSpace.lg,
                children: [for (final category in categories.take(3)) Expanded(child: _round(context, category))],
              ),
            Text(lastTwo(t('footer.medical')), style: context.text.bodySmall.copyWith(color: c.bandText, height: 1.55)),
          ],
        ),
      );
    });
  }

  Widget _round(BuildContext context, ShopCategory category) {
    final c = context.colors;
    final worn = [
      for (final p in ShopService.to.products)
        if (p.kind == category.kind) photoOf(p, p.variants.first, 'model'),
    ].where((url) => url.isNotEmpty).firstOrNull;
    return Semantics(
      button: true,
      child: InkWell(
        onTap: () => AppRoutes.openShop(category.slug),
        borderRadius: BorderRadius.circular(AppSpace.lg),
        child: Column(
          spacing: 10,
          children: [
            SizedBox.square(
              dimension: 88,
              child: ClipOval(
                child: PlacedPhoto.face(
                  category.image.isEmpty ? worn ?? '' : category.image,
                  span: .3,
                  to: const Offset(.5, .35),
                ),
              ),
            ),
            Text(
              category.name,
              textAlign: TextAlign.center,
              style: context.text.labelLarge.copyWith(color: c.onBand, height: 1.3),
            ),
          ],
        ),
      ),
    );
  }
}
