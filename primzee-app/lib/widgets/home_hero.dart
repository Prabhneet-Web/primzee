import 'dart:math';

import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/controller/home_controller.dart';
import 'package:primzee/presentation/home/model/hero_act.dart';
import 'package:primzee/presentation/home/model/shop_banner.dart';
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
///
/// Once the shop sells more than Lenses, each category is an act (the website's Three acts): tabs over the photo
/// choose one, and its word ("in any frame."), photo, words, buttons and preview take over; the figures are one per
/// category. With only Lenses it is the hero it always was.
class HomeHero extends StatelessWidget {
  const HomeHero({super.key});

  @override
  Widget build(BuildContext context) => ObxValue((at) => _hero(context, at), (act: 0, item: 0).obs);

  /// The product a banner links to, from a link as staff paste it: with ?shade=…, #…, or the full address.
  static String _slugOf(String link) => Uri.parse(link).path.split('/p/').last.split('/').first;

  /// Lenses, then each other category in Admin's order that has a picture and a product. A banner linking to a
  /// product puts it (and the banner's picture) in its category's act; any other banner belongs to Lenses, as it
  /// always did.
  static List<HeroAct> _acts(HomeController home) {
    final shop = ShopService.to, lenses = shop.lenses.toList();
    final linked = [
      for (final b in home.banners) (banner: b, product: b.link.contains('/p/') ? shop.bySlug(_slugOf(b.link)) : null),
    ];
    String picture(ShopBanner b) => b.phoneImage.isNotEmpty ? b.phoneImage : b.image;
    final lensBanners = [
      for (final l in linked)
        if (l.product == null || l.product!.isLenses) l,
    ];
    final lensPicks = [for (final l in lensBanners) ?l.product];
    final first = lensBanners.firstOrNull?.banner;
    final shadeCount = lenses.fold(0, (n, p) => n + p.variants.length);
    String lower(String s) => WordsService.to.isArabic ? s : s.toLowerCase();
    return [
      (
        slug: ShopService.category,
        name: shop.categoryOf(ShopService.category)?.name ?? '',
        word: t('home.heroWord.lenses'),
        tag: t('home.heroTag', {'n': shadeCount}),
        lede: t('home.heroLede'),
        count: shadeCount,
        things: t('home.factShades'),
        image: first == null ? t('media.heroFallback') : picture(first),
        alt: first?.title ?? t('home.heroAlt'),
        // The preview cycles the products the hero banners link to (staff choose them); else the first five.
        products: lensPicks.isNotEmpty ? lensPicks : lenses.take(5).toList(),
        lens: true,
        choose: null,
      ),
      if (shop.several)
        for (final c in shop.categories)
          if (c.slug != ShopService.category)
            if ([
                  for (final l in linked)
                    if (l.product?.kind == c.kind) l,
                ]
                case final mine)
              if (mine.where((l) => l.banner.image.isNotEmpty).firstOrNull?.banner case final pictured)
                if ([for (final l in mine) ?l.product] case final chosen)
                  if (chosen.isNotEmpty ? chosen : shop.products.where((p) => p.kind == c.kind).take(3).toList()
                      case final list when list.isNotEmpty)
                    if (pictured == null ? c.image : picture(pictured) case final image when image.isNotEmpty)
                      (
                        slug: c.slug,
                        name: c.name,
                        word: t('home.heroWord.${c.kind}'),
                        tag: t('home.heroTagAny', {'n': c.productCount, 'things': t('home.heroCount.${c.kind}')}),
                        lede: c.description,
                        count: c.productCount,
                        things: t('home.heroCount.${c.kind}'),
                        image: image,
                        alt: pictured?.title ?? '',
                        products: list,
                        lens: false,
                        choose: switch (home.others[c.slug]?.lead) {
                          final lead? => t('home.heroChoose', {'filter': lower(lead.name)}),
                          _ => null,
                        },
                      ),
    ];
  }

  Widget _hero(BuildContext context, Rx<({int act, int item})> at) {
    final c = context.colors, nav = MainNavigationController.to, shop = ShopService.to;
    final home = Get.find<HomeController>(), all = shop.lenses.toList(), acts = _acts(home);
    final several = acts.length > 1, now = min(at.value.act, acts.length - 1), act = acts[now];
    final picks = act.products;
    if (picks.isEmpty) return const SizedBox.shrink(); // nothing to show yet, as the website's hero
    final index = min(at.value.item, picks.length - 1);
    final pick = picks[index], shade = pick.variants.first;
    final image = act.image;
    final prices = [for (final p in all) ?num.tryParse(p.priceFrom)];
    // Each product's first version, and (for an act that isn't Lenses) its picture: the packshot first.
    final firsts = [for (final p in picks) p.variants.first];
    final photos = {for (final p in picks) p.variants.first.code: p.cardPhotos(p.variants.first.code).firstOrNull?.url};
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
                if (several)
                  // One act's picture crossfades into the next, in the same frame, so nothing moves.
                  AnimatedSwitcher(
                    duration: const Duration(milliseconds: 400),
                    child: image.isEmpty
                        ? const SizedBox.shrink()
                        : NetImage(
                            image,
                            key: ValueKey(image),
                            label: act.alt.isEmpty ? null : act.alt,
                            alignment: const Alignment(0, -.3),
                          ),
                  )
                else if (image.isNotEmpty)
                  NetImage(image, label: act.alt, alignment: const Alignment(0, -.3)),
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
                if (several)
                  PositionedDirectional(
                    start: AppSpace.screen,
                    end: AppSpace.screen,
                    top: MediaQuery.paddingOf(context).top + kToolbarHeight + 8,
                    child: Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: _tabs(context, acts, now, (i) => at.value = (act: i, item: 0)),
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
                                if (act.lens)
                                  IrisDot(shade.hex, size: 14)
                                else
                                  Icon(AppIcons.sparkle, size: 14, color: c.onBand),
                                Flexible(
                                  child: Text(
                                    caps(act.tag),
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
                            (several ? t('home.heroTitleAny', {'word': act.word}) : t('home.heroTitle'))
                                .replaceFirst('<em>', '\n<em>')
                                .replaceFirst(' \n', '\n'),
                            dark: true,
                            style: context.text.displayLarge.copyWith(color: c.onBand, fontSize: 40),
                          ),
                        ),
                        const SizedBox(height: 14),
                        Text(
                          act.lede,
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
                            onPressed: () =>
                                act.lens ? nav.tab.value = MainNavigationController.shop : AppRoutes.openShop(act.slug),
                            style: FilledButton.styleFrom(
                              backgroundColor: c.onBand,
                              foregroundColor: c.band,
                              minimumSize: const Size.fromHeight(54),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              spacing: 10,
                              children: [
                                Flexible(
                                  child: Text(
                                    caps(
                                      act.lens
                                          ? t('home.shopAll')
                                          : t('home.bestCtaCategory', {
                                              'category': arabic ? act.name : act.name.toLowerCase(),
                                            }),
                                    ),
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                                const Icon(AppIcons.arrowForward, size: 16),
                              ],
                            ),
                          ),
                        ),
                        if (act.choose != null || act.lens) ...[
                          const SizedBox(height: 10),
                          Semantics(
                            container: true,
                            child: OutlinedButton(
                              onPressed: () => act.lens
                                  ? nav.tab.value = MainNavigationController.tryOn
                                  : AppRoutes.openShop(act.slug),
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
                                  if (act.lens) const Icon(AppIcons.eye, size: 18),
                                  Flexible(
                                    child: Text(
                                      caps(act.choose ?? t('home.tryShade')),
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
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
                          for (final (value, label, slug)
                              in several
                                  // One fact per category, each the way to it (the website's facts with acts).
                                  ? [for (final a in acts) ('${a.count}', a.things, a.slug)]
                                  : [
                                      ('${act.count}', t('home.factShades'), null),
                                      ('${shop.options('color_family').length}', t('home.factFamilies'), null),
                                      (prices.isEmpty ? '' : money(prices.reduce(min)), t('home.factPrice'), null),
                                    ])
                            Expanded(
                              child: slug != null
                                  ? InkWell(
                                      onTap: () => AppRoutes.openShop(slug),
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        spacing: 4,
                                        children: [
                                          Text(value, style: context.text.headlineMedium.copyWith(color: c.onBand)),
                                          Text(
                                            label,
                                            style: context.text.bodySmall.copyWith(color: c.bandMuted, height: 1.35),
                                          ),
                                        ],
                                      ),
                                    )
                                  : Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      spacing: 4,
                                      children: [
                                        Text(value, style: context.text.headlineMedium.copyWith(color: c.onBand)),
                                        Text(
                                          label,
                                          style: context.text.bodySmall.copyWith(color: c.bandMuted, height: 1.35),
                                        ),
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
                                decoration: act.lens
                                    ? aura(shade.hex, radius: BorderRadius.circular(AppRadius.panel))
                                    : BoxDecoration(
                                        color: c.raised,
                                        borderRadius: BorderRadius.circular(AppRadius.panel),
                                      ),
                                child: act.lens
                                    ? LensArt(shade.hex)
                                    : switch (photos[shade.code]) {
                                        final String url => NetImage(url, fit: BoxFit.contain),
                                        _ => null,
                                      },
                              ),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  spacing: 3,
                                  children: [
                                    Eyebrow('${pick.brand} · ${act.lens ? t('home.pickerEyebrow') : act.name}'),
                                    Text(pick.name, style: context.text.headlineSmall),
                                    Text(
                                      [
                                        if (act.lens) ...[
                                          shade.name,
                                          pick.attr('replacement_schedule')?.label,
                                        ] else
                                          ...pick.highlightLabels.take(2),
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
                                  semanticLabel: act.lens
                                      ? t('home.pickerShop')
                                      : t('home.pickerShopItem', {'name': pick.name}),
                                ),
                              ),
                            ],
                          ),
                          if (act.lens)
                            Swatches(
                              firsts,
                              selected: index,
                              onSelect: (i) => at.value = (act: now, item: i),
                              label: t('home.pickerLabel'),
                            )
                          else
                            Swatches(
                              firsts,
                              photo: (code) => photos[code],
                              selected: index,
                              onSelect: (i) => at.value = (act: now, item: i),
                              label: t('home.pickerLabelAny', {'category': act.name}),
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

  /// The acts' names on a frosted pill over the photo: one picks what the hero shows.
  Widget _tabs(BuildContext context, List<HeroAct> acts, int now, ValueChanged<int> onPick) {
    final c = context.colors;
    return Semantics(
      label: t('home.heroActs'),
      container: true,
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: Colors.black.withValues(alpha: .32),
          borderRadius: BorderRadius.circular(AppRadius.pill),
          border: Border.all(color: c.onBand.withValues(alpha: .16)),
        ),
        child: Padding(
          padding: const EdgeInsets.all(4),
          // Long names on a narrow phone scroll rather than spill.
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                for (final (i, a) in acts.indexed)
                  Semantics(
                    button: true,
                    selected: i == now,
                    child: InkWell(
                      onTap: () => onPick(i),
                      borderRadius: BorderRadius.circular(AppRadius.pill),
                      child: AnimatedContainer(
                        duration: const Duration(milliseconds: 250),
                        constraints: const BoxConstraints(minHeight: 40),
                        padding: const EdgeInsets.symmetric(horizontal: 14),
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: i == now ? c.onBand : Colors.transparent,
                          borderRadius: BorderRadius.circular(AppRadius.pill),
                        ),
                        child: Text(
                          a.name,
                          style: context.text.labelLarge.copyWith(color: i == now ? c.band : c.onBand),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
