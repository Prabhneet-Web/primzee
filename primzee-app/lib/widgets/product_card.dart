import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/presentation/product/model/sku.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/feedback.dart';
import 'package:primzee/widgets/price_text.dart';
import 'package:primzee/widgets/swatches.dart';

/// A product in a list, as the website's card: the model photo in a leaf frame (frames and lashes: the product
/// itself, shown whole), brand and badge in small capitals, the name in Playfair, price, wear and shade (anything
/// else: what stands out about it), its shades or versions to switch between, quick add, save and compare.
class ProductCard extends StatelessWidget {
  const ProductCard(this.product, {super.key, this.shade, this.mirror = false});

  final Product product;

  /// The shade to show first (a saved shade on the wishlist); the first one otherwise.
  final String? shade;

  /// Every other lens card shows the photo mirrored, so a row of the same model doesn't look repeated (as the
  /// website); a frame or a lash strip never (its print would read backwards).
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
    final lenses = p.isLenses, several = p.variants.length > 1;
    final photo = lenses
        ? p.photo('model', v.code) ?? p.photo('eye_closeup', v.code)
        : p.cardPhotos(v.code).firstOrNull;
    final whole = photo?.role == 'packshot' && !lenses; // the website's is-pack: shown whole, never cropped
    String? photoOf(String code) => p.cardPhotos(code).firstOrNull?.url;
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
                    child: whole
                        ? Padding(
                            padding: const EdgeInsets.all(14),
                            child: NetImage(photo!.url, fit: BoxFit.contain),
                          )
                        : Transform.flip(
                            flipX: mirror && lenses,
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
                PositionedDirectional(bottom: 6, end: 6, child: _quickAdd(context, v.code, several)),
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
          caps(
            lenses
                ? [p.attr('replacement_schedule')?.label, v.name].nonNulls.join(' · ')
                : p.highlightLabels.take(2).join(' · '),
          ),
          style: context.text.labelMedium.copyWith(color: c.muted, letterSpacing: WordsService.to.isArabic ? 0 : 1.1),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
        Row(
          children: [
            Expanded(
              child: lenses
                  ? Swatches(
                      p.variants,
                      selected: selected.value,
                      onSelect: (i) => selected.value = i,
                      label: t('card.shadeGroup', {'name': p.name}),
                    )
                  : several
                  ? Swatches(
                      p.variants,
                      photo: photoOf,
                      selected: selected.value,
                      onSelect: (i) => selected.value = i,
                      label: t('card.versionGroup', {'name': p.name}),
                    )
                  : const SizedBox.shrink(),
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

  /// Quick add, as the website's card: lenses go in with no power (0.00, the usual pick for coloured lenses; powers
  /// on the product page); anything else only when there's one item to buy. A choice to make, or nothing in stock:
  /// its page opens. The list has no items, so the product's own page answers which.
  Widget _quickAdd(BuildContext context, String code, bool several) {
    final c = context.colors, p = product;
    return ObxValue(
      (adding) => IconButton(
        onPressed: adding.value
            ? null
            : () async {
                adding.value = true;
                try {
                  final detail = Product.sellable(
                    Map<String, dynamic>.from(await ApiService.to.get('/api/v1/store/products/${p.slug}') as Map),
                  );
                  final skus = detail?.variants.where((v) => v.code == code).firstOrNull?.skus ?? const <Sku>[];
                  final pick = p.isLenses
                      ? skus.where((s) => s.power == '0').firstOrNull
                      : (skus.length == 1 ? skus.first : null);
                  if (pick == null || pick.available <= 0) {
                    AppRoutes.openProduct(p.slug, shade: code);
                  } else if (await CartService.to.add([
                    {'sku_code': pick.code, 'quantity': 1},
                  ])) {
                    final shade = detail!.variants.firstWhere((v) => v.code == code).name;
                    showToast(
                      p.isLenses
                          ? t('bag.addedPlano', {'name': p.name, 'shade': shade})
                          : t('bag.addedItem', {'name': p.name}),
                      actionLabel: t('bag.title'),
                      onAction: () {
                        Get.until((route) => route.isFirst);
                        MainNavigationController.to.tab.value = MainNavigationController.bag;
                      },
                    );
                  }
                } catch (_) {
                  AppRoutes.openProduct(p.slug, shade: code); // offline or gone: its page says why
                } finally {
                  adding.value = false;
                }
              },
        style: IconButton.styleFrom(backgroundColor: c.background.withValues(alpha: .9)),
        icon: adding.value
            ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 1.5))
            : Icon(AppIcons.handbag, size: 20, color: c.text),
        tooltip: t(p.isLenses || several ? 'card.addShade' : 'card.addItem', {
          'brand': p.brand,
          'name': p.name,
          'shade': p.variants.firstWhere((v) => v.code == code).name,
        }),
      ),
      false.obs,
    );
  }
}
