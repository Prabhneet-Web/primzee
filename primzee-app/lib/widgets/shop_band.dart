import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/shop/controller/shop_controller.dart';
import 'package:primzee/services/config_service.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/scaling_utility.dart';
import 'package:primzee/widgets/blink.dart';
import 'package:primzee/widgets/ink_tabs.dart';
import 'package:primzee/widgets/looks_row.dart';
import 'package:primzee/widgets/search_field.dart';
import 'package:primzee/widgets/shop_offer.dart';
import 'package:primzee/widgets/shop_person.dart';

/// The black band on top of every shop page, as the website's: the categories, what the page is with somebody wearing
/// it, then the main filter as round pictures. A choice shows at once: the ring goes there, the name changes and the
/// person blinks into the next one.
class ShopBand extends StatelessWidget {
  const ShopBand(this.shop, {super.key});

  final ShopController shop;

  @override
  Widget build(BuildContext context) => Obx(() {
    final c = context.colors, all = ShopService.to, view = shop.view, tabs = shop.tabs;
    final lead = shop.missing.value == null ? shop.lead : null;
    final wide = (MediaQuery.sizeOf(context).width * .42).clamp(0.0, 168.0);
    final title = shop.title, look = shop.look?.label;
    // "Glasses: Round" is Round here, under the lit word Glasses.
    final short = look != null && !shop.isLenses ? look : title;
    final person = shop.worn;
    final offer = view == 'offers' ? ConfigService.to.config['home_offer'] as Map? : null;

    return ColoredBox(
      color: c.band,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (view == null && all.several && shop.missing.value == null)
            InkTabs(
              [for (final s in all.categories) s.name, t('shop.bestTitle'), t('shop.offersTitle')],
              selected: all.categories.indexWhere((s) => s.slug == shop.shelf),
              onPick: (i) => i < all.categories.length
                  ? shop.pickCategory(all.categories[i].slug)
                  : AppRoutes.openShop(i == all.categories.length ? 'bestsellers' : 'offers'),
              label: t('shop.categories'),
              inset: AppSpace.screen,
              dark: true,
            ),
          if (shop.searching)
            Padding(
              padding: const EdgeInsets.fromLTRB(AppSpace.screen, AppSpace.sm, AppSpace.screen, AppSpace.sm),
              child: SearchField(shop),
            )
          else
            Stack(
              children: [
                ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 84, minWidth: double.infinity),
                  child: Padding(
                    padding: EdgeInsetsDirectional.only(
                      start: AppSpace.screen,
                      end: person == null ? AppSpace.screen : wide + AppSpace.sm,
                      top: AppSpace.sm,
                      bottom: AppSpace.sm,
                    ),
                    child: Align(
                      alignment: AlignmentDirectional.centerStart,
                      heightFactor: 1,
                      child: Semantics(
                        header: true,
                        label: title,
                        excludeSemantics: true,
                        child: Text(
                          short,
                          style: context.text.headlineLarge.copyWith(
                            fontSize: 25.sp,
                            height: WordsService.to.isArabic ? null : 1.12,
                            color: c.onBand,
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
                if (person != null)
                  PositionedDirectional(
                    top: 0,
                    bottom: 0,
                    end: 0,
                    width: wide,
                    child: ClipRRect(
                      borderRadius: const BorderRadiusDirectional.only(bottomStart: Radius.circular(42))
                          .resolve(Directionality.of(context)),
                      child: Blink(
                        line: ShopPerson.lineOf(person.kind),
                        ready: () => ShopPerson(person.url, person.kind).ahead(context, wide),
                        child: ShopPerson(person.url, person.kind, key: ValueKey(person.url)),
                      ),
                    ),
                  ),
              ],
            ),
          if (offer != null) ShopOffer(offer),
          if (tabs.isNotEmpty)
            InkTabs(
              [for (final s in tabs) s?.name ?? t('shop.all')],
              selected: tabs.indexWhere((s) => s?.slug == shop.category.value),
              onPick: (i) => shop.pickCategory(tabs[i]?.slug),
              label: t('shop.categories'),
              inset: AppSpace.screen,
              dark: true,
            ),
          if (lead != null)
            LooksRow(
              lead,
              // Another category's pictures are another row.
              key: ValueKey(lead.code),
              selected: shop.look?.value,
              onPick: shop.pickLook,
              onTouch: (o) {
                final next = shop.wornIn(o);
                if (next != null) ShopPerson(next.url, next.kind).ahead(context, wide);
              },
            ),
          if (tabs.isNotEmpty) const SizedBox(height: AppSpace.sm),
        ],
      ),
    );
  });
}
