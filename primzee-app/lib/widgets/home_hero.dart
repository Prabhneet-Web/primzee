import 'dart:math';

import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/controller/home_controller.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/aura.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/eyebrow.dart';
import 'package:primzee/widgets/iris_dot.dart';
import 'package:primzee/widgets/lens_art.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/rich_words.dart';
import 'package:primzee/widgets/swatches.dart';

/// The hero, as a shop app opens: the banner photo staff chose fills the screen under a see-through top bar, and
/// the season tag, the headline (its italic line in pale plum), Shop and Try on sit on a dark fade at its foot.
/// Under it, on the same dark band: the catalogue's figures and a shade preview to flip through.
class HomeHero extends StatelessWidget {
  const HomeHero({super.key});

  @override
  Widget build(BuildContext context) => ObxValue((index) => _hero(context, index), 0.obs);

  Widget _hero(BuildContext context, RxInt index) {
    final c = context.colors, nav = MainNavigationController.to, shop = ShopService.to;
    final home = Get.find<HomeController>(), banners = home.banners, all = shop.products;
    // The preview cycles the products the hero banners link to (staff choose them); else the first five.
    final linked = [
      for (final b in banners)
        if (b.link.contains('/p/')) ?shop.bySlug(b.link.split('/p/').last),
    ];
    final picks = linked.isNotEmpty ? linked : all.take(5).toList();
    final at = min(index.value, picks.length - 1);
    final pick = picks[at], shade = pick.variants.first;
    final first = banners.firstOrNull;
    final image = first == null
        ? t('media.heroFallback')
        : (first.phoneImage.isNotEmpty ? first.phoneImage : first.image);
    final prices = [for (final p in all) ?num.tryParse(p.priceFrom)];
    final shadeCount = all.fold(0, (n, p) => n + p.variants.length);
    final arabic = WordsService.to.isArabic;
    final screen = MediaQuery.sizeOf(context).height;
    final photo = max(560.0, screen * .84);
    home.fold = photo - MediaQuery.paddingOf(context).top - kToolbarHeight - 40;
    return ColoredBox(
      color: c.band,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            height: photo,
            child: Stack(
              fit: StackFit.expand,
              children: [
                if (image.isNotEmpty)
                  NetImage(image, label: first?.title ?? t('home.heroAlt'), alignment: const Alignment(0, -.3)),
                // Dark at the top (the status bar and top bar stay readable) and at the foot (the words).
                DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [
                        Colors.black.withValues(alpha: .38),
                        Colors.transparent,
                        Colors.transparent,
                        c.band.withValues(alpha: .82),
                        c.band,
                      ],
                      stops: const [0, .2, .42, .74, 1],
                    ),
                  ),
                ),
                Positioned(
                  left: AppSpace.screen,
                  right: AppSpace.screen,
                  bottom: 28,
                  // Display text grows less than body text (as iOS large titles), so with the biggest text the block
                  // never climbs onto the logo.
                  child: MediaQuery.withClampedTextScaling(
                    maxScaleFactor: 1.3,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        DecoratedBox(
                          decoration: BoxDecoration(
                            color: c.onBand.withValues(alpha: .12),
                            borderRadius: BorderRadius.circular(AppRadius.pill),
                            border: Border.all(color: c.onBand.withValues(alpha: .16)),
                          ),
                          child: Padding(
                            padding: const EdgeInsetsDirectional.fromSTEB(8, 7, 14, 7),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              spacing: 8,
                              children: [
                                IrisDot(shade.hex, size: 14),
                                Flexible(
                                  child: Text(
                                    caps(t('home.heroTag', {'n': shadeCount})),
                                    style: context.text.labelSmall.copyWith(
                                      color: c.onBand,
                                      letterSpacing: arabic ? 0 : 2.2,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(height: 18),
                        Semantics(
                          header: true,
                          // The italic words sit on their own line, as on the website.
                          child: RichWords(
                            t('home.heroTitle').replaceFirst('<em>', '\n<em>').replaceFirst(' \n', '\n'),
                            dark: true,
                            style: context.text.displayLarge.copyWith(color: c.onBand, fontSize: 40),
                          ),
                        ),
                        const SizedBox(height: 14),
                        Text(
                          t('home.heroLede'),
                          maxLines: 3,
                          overflow: TextOverflow.ellipsis,
                          style: context.text.bodyLarge.copyWith(
                            color: c.bandText,
                            fontWeight: FontWeight.w300,
                            height: 1.55,
                          ),
                        ),
                        const SizedBox(height: 22),
                        // Each button its own stop for a screen reader, never folded into the hero (R4-A-21).
                        Semantics(
                          container: true,
                          child: FilledButton(
                            onPressed: () => nav.tab.value = MainNavigationController.shop,
                            style: FilledButton.styleFrom(
                              backgroundColor: c.onBand,
                              foregroundColor: c.band,
                              minimumSize: const Size.fromHeight(54),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              spacing: 10,
                              children: [
                                Flexible(child: Text(caps(t('home.shopAll')), overflow: TextOverflow.ellipsis)),
                                const Icon(AppIcons.arrowForward, size: 16),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(height: 10),
                        Semantics(
                          container: true,
                          child: OutlinedButton(
                            onPressed: () => nav.tab.value = MainNavigationController.tryOn,
                            style: OutlinedButton.styleFrom(
                              foregroundColor: c.onBand,
                              backgroundColor: c.onBand.withValues(alpha: .08),
                              side: BorderSide(color: c.onBand.withValues(alpha: .4)),
                              minimumSize: const Size.fromHeight(54),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              spacing: 10,
                              children: [
                                const Icon(AppIcons.eye, size: 18),
                                Flexible(child: Text(caps(t('home.tryShade')), overflow: TextOverflow.ellipsis)),
                              ],
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(AppSpace.screen, 8, AppSpace.screen, 36),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // The three facts read as one short line.
                Semantics(
                  container: true,
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      border: Border(top: BorderSide(color: c.bandLine)),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.only(top: 22),
                      child: Row(
                        children: [
                          for (final (value, label) in [
                            ('$shadeCount', t('home.factShades')),
                            ('${shop.options('color_family').length}', t('home.factFamilies')),
                            (prices.isEmpty ? '' : money(prices.reduce(min)), t('home.factPrice')),
                          ])
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                spacing: 4,
                                children: [
                                  Text(value, style: context.text.headlineMedium.copyWith(color: c.onBand)),
                                  Text(label, style: context.text.bodySmall.copyWith(color: c.bandMuted, height: 1.35)),
                                ],
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 28),
                // The shade preview: a dot shows another product, the card opens it.
                Material(
                  color: c.surface,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(26),
                    side: BorderSide(color: c.line),
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: InkWell(
                    onTap: () => AppRoutes.openProduct(pick.slug, shade: shade.code),
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            spacing: 14,
                            children: [
                              Container(
                                width: 84,
                                height: 84,
                                padding: const EdgeInsets.all(10),
                                decoration: aura(shade.hex, radius: BorderRadius.circular(AppRadius.panel)),
                                child: LensArt(shade.hex),
                              ),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  spacing: 3,
                                  children: [
                                    Eyebrow('${pick.brand} · ${t('home.pickerEyebrow')}'),
                                    Text(pick.name, style: context.text.headlineSmall),
                                    Text(
                                      [
                                        shade.name,
                                        pick.attr('replacement_schedule')?.label,
                                        money(pick.priceFrom),
                                      ].nonNulls.join(' · '),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: context.text.bodySmall.copyWith(color: c.muted),
                                    ),
                                  ],
                                ),
                              ),
                              Container(
                                width: 44,
                                height: 44,
                                decoration: BoxDecoration(color: c.text, shape: BoxShape.circle),
                                child: Icon(
                                  AppIcons.arrowForward,
                                  color: c.onCta,
                                  size: 18,
                                  semanticLabel: t('home.pickerShop'),
                                ),
                              ),
                            ],
                          ),
                          Swatches(
                            [for (final p in picks) p.variants.first],
                            selected: at,
                            onSelect: (i) => index.value = i,
                            label: t('home.pickerLabel'),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
