import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/presentation/product/model/variant.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_theme.dart';

/// The bag on a card: this shade straight in. The cart answers for its own errors, and opens the product's page when
/// there's something left to choose.
class QuickAdd extends StatelessWidget {
  const QuickAdd(this.product, this.variant, {super.key, required this.adding});

  final Product product;
  final Variant variant;

  /// On its way: kept by the card, which is drawn again meanwhile.
  final RxBool adding;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, p = product;
    return Obx(
      () => IconButton(
        onPressed: adding.value
            ? null
            : () async {
                adding.value = true;
                await CartService.to.addOne(p, variant.code, from: context);
                adding.value = false;
              },
        tooltip: t(p.isLenses || p.variants.length > 1 ? 'card.addShade' : 'card.addItem', {
          'brand': p.brand,
          'name': p.name,
          'shade': variant.name,
        }),
        padding: EdgeInsets.zero,
        style: IconButton.styleFrom(fixedSize: const Size.square(44), tapTargetSize: MaterialTapTargetSize.shrinkWrap),
        icon: Container(
          width: 40,
          height: 40,
          alignment: Alignment.center,
          decoration: BoxDecoration(shape: BoxShape.circle, color: c.cta),
          child: adding.value
              ? SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 1.5, color: c.onCta))
              : Icon(AppIcons.handbag, size: 19, color: c.onCta),
        ),
      ),
    );
  }
}
