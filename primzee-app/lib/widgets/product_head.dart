import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/scaling_utility.dart';
import 'package:primzee/widgets/price_text.dart';

/// What it is, its name and its price: one quiet line, the name, then the price with the rating, and "Only 2 left" when
/// there are few of what she chose.
class ProductHead extends StatelessWidget {
  const ProductHead({super.key, required this.controller});

  final ProductController controller;

  /// "Optical frames · Square · Full rim". The brand is left out where the name has it, or it's the shop's own.
  static String kindOf(Product p, String shadeFamily) => p.isLenses
      ? [
          p.brand,
          t('pdp.eyebrow', {'family': shadeFamily, 'wear': p.attr('replacement_schedule')?.label ?? ''}),
        ].join(' · ')
      : {
          if (!'PRIMZEE ${p.name}'.toUpperCase().contains(p.brand.toUpperCase())) p.brand,
          ...p.highlightLabels,
        }.join(' · ');

  @override
  Widget build(BuildContext context) => Obx(() {
    final p = controller.product.value!, c = context.colors, chosen = controller.priced;
    final amount = chosen?.price ?? p.priceFrom;
    final few = !p.isLenses && chosen != null && chosen.available > 0 && chosen.available <= 3;
    final turns = !p.isLenses && chosen != null && controller.axes.any((a) => a.options.length > 1);
    final quiet = context.text.bodyMedium.copyWith(color: c.muted);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          kindOf(p, controller.variant.attr('color_family')?.label ?? ''),
          style: context.text.labelMedium.copyWith(color: c.muted),
        ),
        const SizedBox(height: 4),
        Semantics(header: true, child: Text(p.name, style: context.text.displayMedium)),
        const SizedBox(height: 4),
        Row(
          spacing: 12,
          children: [
            Expanded(
              child: Wrap(
                spacing: 12,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  // A choice that changes the price: the new one is there at once and settles.
                  TweenAnimationBuilder<double>(
                    key: ValueKey(amount),
                    tween: Tween(begin: turns ? 8 : 0, end: 0),
                    duration: AppMotion.of(context, const Duration(milliseconds: 300)),
                    curve: AppMotion.open,
                    builder: (_, y, price) => Transform.translate(offset: Offset(0, y), child: price),
                    child: PriceText(
                      amount,
                      // An item's own "was" once chosen (none if it isn't reduced), as the website.
                      was: p.isLenses || chosen == null ? chosen?.compareAt ?? p.compareAtFrom : chosen.compareAt,
                      style: context.text.titleLarge.copyWith(fontSize: 20.sp),
                      wasSize: 15.sp,
                    ),
                  ),
                  if (p.ratingCount > 0)
                    Text(
                      t('pdp.rating', {'avg': (p.ratingAverage ?? 0).toStringAsFixed(1), 'count': p.ratingCount}),
                      style: quiet,
                    ),
                ],
              ),
            ),
            // In stock is what she expects: only heard. At none left the button says it.
            if (!p.isLenses)
              Semantics(
                liveRegion: true,
                label: ProductController.stockOf(chosen),
                excludeSemantics: true,
                child: few
                    ? Text(
                        t('pdp.onlyLeftItem', {'n': chosen.available}),
                        style: context.text.labelMedium.copyWith(color: c.accent),
                      )
                    : const SizedBox(width: 1, height: 1),
              ),
          ],
        ),
      ],
    );
  });
}
