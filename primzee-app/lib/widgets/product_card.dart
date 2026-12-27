import 'dart:math';

import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/model/media.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/presentation/product/model/variant.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/card_says.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/scaling_utility.dart';
import 'package:primzee/widgets/card_button.dart';
import 'package:primzee/widgets/card_controller.dart';
import 'package:primzee/widgets/card_photo.dart';
import 'package:primzee/widgets/card_photos.dart';
import 'package:primzee/widgets/eye_open.dart';
import 'package:primzee/widgets/price_text.dart';
import 'package:primzee/widgets/quick_add.dart';
import 'package:primzee/widgets/swatches.dart';
import 'package:primzee/widgets/wish_heart.dart';

/// A product in a list, as the website's card: its photo in a leaf frame, with save and try-on on it; the name, one
/// quiet line, the shades when there are several, then the price and the bag at its foot, so those of a row are level.
/// A lens shows on a face, a frame or a lash strip whole on its plate.
class ProductCard extends StatelessWidget {
  const ProductCard(
    this.product, {
    super.key,
    this.shade,
    this.says,
    this.at = 0,
    this.shop = false,
    this.large = false,
    this.turned = false,
  });

  final Product product;

  /// The shade to show first (a saved shade on the wishlist); the first one otherwise.
  final String? shade;

  /// What its list lets it say besides its name (saysOf); alone, all of it.
  final CardSays? says;

  /// Its place in the list: the cards of a row open one after the other.
  final int at;

  /// In a shop list, where photos are a little lower: two rows in reach.
  final bool shop;

  /// As wide as the list: a frame or a lash shows somebody wearing it.
  final bool large;

  /// The second photo, for the whole list at once (the shop's switch).
  final bool turned;

  /// What it shows and what that opens to: a lens on a face, then her eye up close; a frame or a lash, then worn. With
  /// no photo of anybody wearing it, it stays as it is.
  (Media?, Media?) _views(String code) {
    final p = product;
    if (p.isLenses) {
      final face = p.photo('model', code), eye = p.photo('eye_closeup', code);
      return face == null ? (eye, null) : (face, eye);
    }
    final photos = p.cardPhotos(code);
    final worn = photos.skip(1).firstOrNull;
    if (worn == null || !const ['model', 'eye_closeup'].contains(worn.role)) return (photos.firstOrNull, null);
    return large ? (worn, null) : (photos.first, worn);
  }

  Variant _of(String code) => product.variants.firstWhere((v) => v.code == code, orElse: () => product.variants.first);

  @override
  Widget build(BuildContext context) {
    if (product.variants.isEmpty) return const SizedBox.shrink();
    final kept = PageStorage.maybeOf(context), id = 'shade ${product.slug} $shade';
    return GetBuilder<CardController>(
      key: ValueKey(id), // another product in this place is another card
      global: false,
      init: CardController(
        product.slug,
        // The one she chose stays hers when the list scrolls away and back.
        (kept?.readState(context, identifier: id) as String?) ?? product.variants[product.indexOfShade(shade)].code,
        turned,
      ),
      builder: (card) => Obx(() => _card(context, card, (code) => kept?.writeState(context, code, identifier: id))),
    );
  }

  Widget _card(BuildContext context, CardController card, ValueChanged<String> keep) {
    final c = context.colors, p = product, saved = ShopService.to;
    // By its code: staff may have switched the one she chose off meanwhile.
    final v = _of(card.shade.value), lens = p.isLenses, several = p.variants.length > 1;
    final tight = MediaQuery.sizeOf(context).width <= 340, narrow = tight && !lens; // the same buttons, less room
    // The website's ratios and eye lines, in widths of the card.
    final (ratio, line) = large
        ? (1.34, .28)
        : narrow
        ? (1.02, .43)
        : (shop ? (lens ? 1.16 : 1.1) : 1.08, lens ? (shop ? .35 : .385) : .42);
    final (:brand, :flag) = says ?? saysOf([p]).single;
    CardPhoto photo(Media m) => CardPhoto(m, kind: p.kind, line: line, ratio: ratio, small: narrow);
    // As soon as it can be drawn, at the size it's drawn here.
    Future<void> ready(Media? m) async => m == null ? null : photo(m).ahead(context, context.size!.width);
    final (first, second) = _views(_of(card.shown.value).code);
    card.turn(turned && second != null, () => ready(turned ? second : first));
    Widget photos(Media first, Media? second) {
      final wait = Duration(milliseconds: 40 * (at % 4));
      final both = CardPhotos(
        first: first,
        second: second,
        kind: p.kind,
        line: line,
        ratio: ratio,
        small: narrow,
        turned: card.turned.value,
        wait: wait,
      );
      return card.arrives ? EyeOpen(at: Offset(.5, line * ratio), wait: wait, child: both) : both;
    }

    void open() => AppRoutes.openProduct(p.slug, shade: v.code);
    final quiet = context.text.bodySmall.copyWith(
      color: c.muted,
      fontWeight: FontWeight.w500,
      height: WordsService.to.isArabic ? 1.6 : 1.35,
    );
    final details = lens
        ? [p.attr('replacement_schedule')?.label, v.name]
        : p.highlightLabels.take(2).toSet().toList(); // "Mega volume" can be its style and its density

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AspectRatio(
              aspectRatio: ratio,
              child: ClipRRect(
                borderRadius: AppRadius.leaf,
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    ColoredBox(color: c.surface),
                    Semantics(
                      button: true,
                      label: t('card.view', {'brand': p.brand, 'name': p.name, 'price': money(p.priceFrom)}),
                      child: InkWell(onTap: open, child: first == null ? null : photos(first, second)),
                    ),
                    // Physical sides on purpose: the leaf's corners are the same in Arabic.
                    if (flag != null && flag.isNotEmpty)
                      Positioned(
                        top: 12,
                        left: tight ? 12 : 16,
                        right: 40, // clear of the heart, whatever the text size
                        child: IgnorePointer(
                          child: AnimatedOpacity(
                            opacity: lens && card.turned.value ? 0 : 1, // it would lie on the colour itself
                            duration: const Duration(milliseconds: 300),
                            child: FittedBox(
                              fit: BoxFit.scaleDown,
                              alignment: Alignment.topLeft,
                              child: DecoratedBox(
                                decoration: ShapeDecoration(color: c.onBand, shape: const StadiumBorder()),
                                child: Padding(
                                  padding: EdgeInsets.symmetric(horizontal: tight ? 7 : 10, vertical: 5),
                                  child: Text(
                                    flag,
                                    style: context.text.labelSmall.copyWith(
                                      color: p.compareAtFrom != null ? c.sale : c.band,
                                      height: 1.2,
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                    Positioned(
                      top: -2,
                      right: -2,
                      child: Obx(() {
                        final mine = saved.wished(v.code);
                        return CardButton(
                          onPressed: () => saved.toggleWish(v.code),
                          tooltip: t(mine ? 'card.unsave' : 'card.save', {'name': p.name}),
                          icon: WishHeart(saved: mine),
                        );
                      }),
                    ),
                    // Comparing starts on the product page; then any card can be the other one.
                    Positioned(
                      bottom: 0,
                      left: 0,
                      child: Obx(() {
                        if (saved.compare.isEmpty) return const SizedBox.shrink();
                        final on = saved.compare.contains(p.slug);
                        return CardButton(
                          onPressed: () => saved.toggleCompare(p.slug),
                          tooltip: t('card.compareItem', {'name': p.name}),
                          on: on,
                          icon: Icon(on ? AppIcons.check : AppIcons.scales, size: 18),
                        );
                      }),
                    ),
                    if (v.tryOn)
                      Positioned(
                        bottom: 4,
                        right: 4,
                        child: CardButton(
                          onPressed: () => Get.toNamed(AppRoutes.tryOn, arguments: v.code),
                          tooltip: t('card.tryOnShade', {'shade': lens || several ? v.name : p.name}),
                          icon: const Icon(AppIcons.camera, size: 20),
                        ),
                      ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: AppSpace.sm),
            InkWell(
              onTap: open,
              child: Text(
                p.name,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: context.text.headlineSmall.copyWith(
                  fontSize: 16.5.sp,
                  height: WordsService.to.isArabic ? null : 1.18,
                ),
              ),
            ),
            const SizedBox(height: 2),
            Text.rich(
              TextSpan(
                children: [
                  if (brand)
                    TextSpan(
                      text: p.brand,
                      style: TextStyle(fontWeight: FontWeight.w600, color: c.text),
                    ),
                  TextSpan(
                    text: [
                      if (brand) '',
                      ...(brand ? details.reversed.take(1) : details).nonNulls.where((d) => d.isNotEmpty),
                    ].join(' · '),
                  ),
                ],
              ),
              style: quiet,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
            if (several) SizedBox(height: 40, child: _shades(context, card, open, keep, ready)),
          ],
        ),
        ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 44),
          child: Row(
            children: [
              Expanded(
                child: PriceText(
                  p.priceFrom,
                  was: p.compareAtFrom,
                  short: true,
                  style: context.text.titleMedium.copyWith(height: 1.25),
                ),
              ),
              QuickAdd(p, v, adding: card.adding),
            ],
          ),
        ),
      ],
    );
  }

  /// All of them where they fit the one line; else as many as leave room for how many more its page has, always with
  /// the one on the photo.
  Widget _shades(
    BuildContext context,
    CardController card,
    VoidCallback open,
    ValueChanged<String> keep,
    Future<void> Function(Media?) ready,
  ) {
    final p = product, n = p.variants.length, at = p.variants.indexOf(_of(card.shade.value)), lens = p.isLenses;
    final fit = MediaQuery.sizeOf(context).width < 364 ? 3 : 4, last = fit - 2;
    final some = n <= fit ? [for (var i = 0; i < n; i++) i] : [for (var i = 0; i < last; i++) i, max(last, at)];
    return Transform.translate(
      // The first circle in line with the name.
      offset: Offset(Directionality.of(context) == TextDirection.rtl ? 5 : -5, 0),
      child: Row(
        children: [
          Swatches(
            [for (final i in some) p.variants[i]],
            eye: lens ? (code) => p.photo('eye_closeup', code)?.url : null,
            photo: lens ? null : (code) => p.cardPhotos(code).firstOrNull?.url,
            selected: some.indexOf(at),
            onSelect: (i) {
              final code = p.variants[some[i]].code;
              final (first, second) = _views(code);
              keep(code);
              card.pick(code, ready(card.turned.value ? second : first));
            },
            label: t(lens ? 'card.shadeGroup' : 'card.versionGroup', {'name': p.name}),
          ),
          if (n > fit)
            Flexible(
              child: Semantics(
                button: true,
                label: t('card.allShades', {'n': n, 'name': p.name}),
                excludeSemantics: true,
                onTap: open,
                child: InkResponse(
                  onTap: open,
                  radius: 22,
                  child: SizedBox(
                    width: 44,
                    height: 44,
                    child: Center(
                      child: Text(
                        '+${n - some.length}',
                        textDirection: TextDirection.ltr,
                        maxLines: 1,
                        style: context.text.bodySmall.copyWith(
                          color: context.colors.muted,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
