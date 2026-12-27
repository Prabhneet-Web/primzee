import 'dart:math';

import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/controller/home_controller.dart';
import 'package:primzee/presentation/home/model/spread_choice.dart';
import 'package:primzee/presentation/shop/model/category_filters.dart';
import 'package:primzee/presentation/shop/model/filter.dart';
import 'package:primzee/presentation/shop/model/shop_category.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/photo_points.dart';
import 'package:primzee/widgets/eye_switcher.dart';
import 'package:primzee/widgets/link_button.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/placed_photo.dart';
import 'package:primzee/widgets/plate_photo.dart';
import 'package:primzee/widgets/rich_words.dart';
import 'package:primzee/widgets/spread_plate.dart';
import 'package:primzee/widgets/spread_words.dart';

/// One product of a category, as wide as the screen, for the frame shape or lash style chosen under it; the next opens
/// over it like an eye. A frame stands before its shape's name; a lash strip has an eye wearing it beneath. A tap on a
/// word shows it, a second one goes to all of them.
class Spread extends StatelessWidget {
  const Spread(this.category, this.filters, this.lead, {super.key});

  final ShopCategory category;
  final CategoryFilters filters;
  final Filter lead;

  @override
  Widget build(BuildContext context) {
    final home = HomeController.to,
        choice = home.choice(category.slug),
        c = context.colors,
        arabic = WordsService.to.isArabic;
    final wide = MediaQuery.sizeOf(context).width, lashes = category.kind == 'lashes';
    String lower(String s) => arabic ? s : s.toLowerCase();
    return Obx(() {
      final products = ShopService.to.products.where((p) => p.kind == category.kind).toList();
      final choices = spreadChoices(products, lead, lashes: lashes);
      final first = choices.indexWhere((x) => x.item != null);
      if (first < 0) return const SizedBox.shrink(); // nothing photographed yet: its link is in the menu
      int own(int i) => i < choices.length && choices[i].item != null ? i : first;
      final at = own(choice.at.value), chosen = choices[at], shown = choices[own(choice.shown.value)];
      final item = shown.item!;
      void openItem() => AppRoutes.openProduct(item.slug, shade: item.variants.first.code);

      final ground = !lashes || !c.isDay ? c.spread : c.background;
      final place = PhotoPoints.itemOf(shown.photo) ?? (at: const Offset(.5, .5), w: .9);
      final span = lashes ? min(wide * .84, 800) : min(wide * .92, 900);
      final word = shown.label,
          big = arabic
              ? min(wide * .28, min(240, 1.4 * wide / max(word.length, 5)))
              : min(wide * .34, min(330, 1.76 * wide / max(word.length, 5)));
      final photo = PlacedPhoto(shown.photo, at: place.at, width: span / wide / place.w, cover: false);
      final stage = GestureDetector(
        onTap: openItem,
        child: ExcludeSemantics(
          child: SizedBox(
            height: lashes ? min(wide * .41, 400) : min(wide * .5, 480),
            child: EyeSwitcher(
              child: RepaintBoundary(
                key: ValueKey(shown.value),
                child: CustomPaint(
                  foregroundPainter: SpreadPlate(
                    ground,
                    word: lashes
                        ? null
                        : (TextPainter(
                            textDirection: Directionality.of(context),
                            text: TextSpan(
                              text: word,
                              style: context.text.displayLarge.copyWith(
                                color: c.onBand,
                                fontSize: big.toDouble(),
                                height: 1,
                                fontWeight: FontWeight.w400,
                                fontStyle: context.italic,
                                letterSpacing: arabic ? 0 : -.03 * big,
                              ),
                            ),
                          )..layout()),
                  ),
                  child: ColoredBox(
                    color: c.onBand,
                    child: lashes ? ColorFiltered(colorFilter: PlatePhoto.lighter, child: photo) : photo,
                  ),
                ),
              ),
            ),
          ),
        ),
      );
      final words = SpreadWords(
        [for (final x in choices) x.label],
        selected: at,
        large: !lashes,
        label: t('shop.filterBy', {'name': lead.name}),
        onPick: (i) => i == at || choices[i].item == null
            ? AppRoutes.openShop('${category.slug}/${choices[i].value}')
            : choice.pick(i, [
                NetImage.ahead(context, choices[i].photo, photo.width * wide),
                if (lashes && choices[i].worn.isNotEmpty) NetImage.ahead(context, choices[i].worn, wide * .42),
              ]),
      );
      final price = Text(money(item.priceFrom), style: context.text.bodyMedium.copyWith(color: c.textSecondary));
      Widget gutter(Widget child) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: AppSpace.screen),
        child: child,
      );

      return ColoredBox(
        color: c.isDay && !lashes ? c.spread : Colors.transparent,
        child: Padding(
          // More room only where a ground of its own begins and ends.
          padding: EdgeInsets.only(top: c.isDay ? 40 : 20, bottom: c.isDay && !lashes ? 40 : 20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              gutter(
                Semantics(
                  header: true,
                  child: RichWords(
                    t('home.spotTitle', {'filter': lower(lead.name)}),
                    style: context.text.headlineLarge.copyWith(fontSize: wide > 360 ? 36 : 32),
                  ),
                ),
              ),
              if (filters.from != null)
                gutter(
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      t('home.countFrom', {
                        'n': category.productCount,
                        'things': t('home.heroCount.${category.kind}'),
                        'price': money(filters.from),
                      }),
                      style: context.text.bodyMedium.copyWith(fontSize: 15, height: 1.5, color: c.textSecondary),
                    ),
                  ),
                ),
              SizedBox(height: lashes ? AppSpace.md : (c.isDay ? AppSpace.xs : AppSpace.lg)),
              stage,
              if (lashes)
                gutter(
                  Padding(
                    padding: const EdgeInsets.only(top: AppSpace.lg, bottom: AppSpace.md),
                    child: InkWell(
                      onTap: openItem,
                      child: Row(
                        spacing: AppSpace.lg,
                        children: [
                          if (shown.worn.isNotEmpty)
                            SizedBox(
                              width: min(wide * .42, 400),
                              child: AspectRatio(
                                aspectRatio: 1.3,
                                child: ClipRRect(
                                  borderRadius: BorderRadius.circular(AppRadius.field),
                                  child: EyeSwitcher(
                                    child: NetImage(
                                      shown.worn,
                                      key: ValueKey(shown.worn),
                                      alignment: const Alignment(.28, 0),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              spacing: 2,
                              children: [
                                Text(
                                  item.name,
                                  style: context.text.displayMedium.copyWith(
                                    fontSize: wide > 360 ? 27 : 23,
                                    fontWeight: FontWeight.w400,
                                    fontStyle: context.italic,
                                    color: c.accent,
                                  ),
                                ),
                                price,
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                )
              else
                Center(
                  child: InkWell(
                    onTap: openItem,
                    child: Container(
                      constraints: const BoxConstraints(minHeight: 44),
                      padding: const EdgeInsets.symmetric(horizontal: AppSpace.screen, vertical: AppSpace.sm),
                      child: Wrap(
                        alignment: WrapAlignment.center,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: AppSpace.sm,
                        children: [
                          Text(item.name, textAlign: TextAlign.center, style: context.text.labelMedium),
                          price,
                        ],
                      ),
                    ),
                  ),
                ),
              gutter(words),
              const SizedBox(height: AppSpace.xl),
              Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 440 + 2 * AppSpace.screen),
                  child: gutter(
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      spacing: AppSpace.sm,
                      children: [
                        FilledButton.icon(
                          onPressed: () => AppRoutes.openShop('${category.slug}/${chosen.value}'),
                          icon: const Icon(AppIcons.arrowForward, size: 16),
                          iconAlignment: IconAlignment.end,
                          label: Text(
                            t('home.spotShop', {'choice': chosen.label, 'category': lower(category.name)}),
                            textAlign: TextAlign.center,
                          ),
                        ),
                        Center(
                          child: LinkButton(
                            t('home.bestCtaCategory', {'category': lower(category.name)}),
                            arrow: false,
                            onPressed: () => AppRoutes.openShop(category.slug),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      );
    });
  }
}
