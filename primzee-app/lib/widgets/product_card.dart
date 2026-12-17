import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/price_text.dart';
import 'package:primzee/widgets/swatches.dart';

/// A product in a list, as the website's card: the model photo in a leaf frame, brand and badge in small capitals,
/// the name in Playfair, price, wear and shade, its shades to switch between, save and compare.
class ProductCard extends StatelessWidget {
  const ProductCard(this.product, {super.key, this.shade, this.mirror = false});

  final Product product;

  /// The shade to show first (a saved shade on the wishlist); the first one otherwise.
  final String? shade;

  /// Every other card shows the photo mirrored, so a row of the same model doesn't look repeated (as the website).
  final bool mirror;

  @override
  Widget build(BuildContext context) {
    if (product.variants.isEmpty) return const SizedBox.shrink();
    return ObxValue((selected) => _card(context, selected), product.indexOfShade(shade).obs);
  }

  Widget _card(BuildContext context, RxInt selected) {
    final c = context.colors, p = product, shop = ShopService.to;
    final v = p.variants[selected.value];
    final sale = p.compareAtFrom != null;
    final flag = sale ? t('common.sale') : p.attr('merch_badge')?.label;
    final photo = p.photo('model', v.code) ?? p.photo('eye_closeup', v.code);
    void open() => AppRoutes.openProduct(p.slug, shade: v.code);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        AspectRatio(
          aspectRatio: 4 / 5.2,
          child: ClipRRect(
            borderRadius: AppRadius.leaf,
            child: Stack(
              fit: StackFit.expand,
              children: [
                ColoredBox(color: c.raised),
                Semantics(
                  button: true,
                  label: t('card.view', {'brand': p.brand, 'name': p.name, 'price': money(p.priceFrom)}),
                  child: InkWell(
                    onTap: open,
                    child: Transform.flip(
                      flipX: mirror,
                      child: NetImage(photo?.url ?? '', alignment: const Alignment(0, -.44)),
                    ),
                  ),
                ),
                if (flag != null)
                  PositionedDirectional(
                    top: 12,
                    start: 12,
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: sale ? c.sale : c.background.withValues(alpha: .92),
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                        child: Text(
                          caps(flag),
                          style: context.text.labelSmall.copyWith(
                            color: sale ? c.onBand : c.text,
                            fontSize: 10.5,
                            letterSpacing: WordsService.to.isArabic ? 0 : 1.2,
                            height: 1,
                          ),
                        ),
                      ),
                    ),
                  ),
                PositionedDirectional(
                  top: 6,
                  end: 6,
                  child: Obx(() {
                    final saved = shop.wished(v.code);
                    return IconButton(
                      onPressed: () => shop.toggleWish(v.code),
                      style: IconButton.styleFrom(backgroundColor: c.background.withValues(alpha: .9)),
                      icon: Icon(
                        saved ? AppIcons.heartFill : AppIcons.heart,
                        size: 20,
                        color: saved ? c.accent : c.text,
                      ),
                      tooltip: t(saved ? 'card.unsave' : 'card.save', {'name': p.name}),
                    );
                  }),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),
        Text(
          caps(p.brand),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: context.text.labelSmall.copyWith(color: c.muted, letterSpacing: WordsService.to.isArabic ? 0 : 2),
        ),
        const SizedBox(height: 6),
        InkWell(
          onTap: open,
          child: Text(p.name, style: context.text.headlineSmall, maxLines: 2),
        ),
        const SizedBox(height: 6),
        PriceText(p.priceFrom, was: p.compareAtFrom),
        const SizedBox(height: 6),
        Text(
          caps([p.attr('replacement_schedule')?.label, v.name].nonNulls.join(' · ')),
          style: context.text.labelMedium.copyWith(color: c.muted, letterSpacing: WordsService.to.isArabic ? 0 : 1.1),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
        Row(
          children: [
            Expanded(
              child: Swatches(
                p.variants,
                selected: selected.value,
                onSelect: (i) => selected.value = i,
                label: t('card.shadeGroup', {'name': p.name}),
              ),
            ),
            Obx(() {
              final on = shop.compare.contains(p.slug);
              return IconButton(
                onPressed: () => shop.toggleCompare(p.slug),
                icon: Icon(
                  on ? AppIcons.checkCircle : AppIcons.arrowsLeftRight,
                  size: 20,
                  color: on ? c.accent : c.muted,
                ),
                tooltip: t(on ? 'card.comparing' : 'card.compare'),
              );
            }),
          ],
        ),
      ],
    );
  }
}
