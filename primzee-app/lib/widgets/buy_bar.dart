import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/buy_button.dart';
import 'package:primzee/widgets/glass.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/plate_photo.dart';

/// The product page's bar at the bottom, always in reach: what she's buying, the total, and the button.
class BuyBar extends StatelessWidget {
  const BuyBar({super.key, required this.controller});

  final ProductController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    final p = controller.product.value!, v = controller.variant, c = context.colors;
    final wide = MediaQuery.sizeOf(context).width;
    final item = p.isLenses ? null : p.stagePhotos(v.code).firstOrNull;
    final photo = p.isLenses ? controller.ownEye(v.code) ?? p.photo('eye_closeup', v.code)?.url : item?.url;
    return Glass(
      shape: Border(top: BorderSide(color: c.glassEdge)),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(AppSpace.screen, 8, AppSpace.screen, 8),
          child: Row(
            spacing: AppSpace.md,
            children: [
              if (photo != null && wide >= 360)
                ExcludeSemantics(
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(14),
                    child: SizedBox.square(
                      dimension: 48,
                      child: item?.role == 'packshot'
                          ? PlatePhoto(photo, span: .86, strip: p.kind == 'lashes')
                          : NetImage(photo, width: 48),
                    ),
                  ),
                ),
              // A long price (two eyes, many boxes) shrinks to fit its share rather than pushing the button off the bar;
              // the button keeps the rest.
              ConstrainedBox(
                constraints: BoxConstraints(maxWidth: wide * .27),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        money(controller.total),
                        style: context.text.titleMedium.copyWith(fontFeatures: const [FontFeature.tabularFigures()]),
                      ),
                    ),
                    if (p.variants.length > 1)
                      Text(
                        v.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: context.text.labelMedium.copyWith(fontWeight: FontWeight.w500, color: c.muted),
                      ),
                  ],
                ),
              ),
              Expanded(child: BuyButton(controller: controller)),
            ],
          ),
        ),
      ),
    );
  });
}
