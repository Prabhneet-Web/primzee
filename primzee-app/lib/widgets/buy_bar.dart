import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/glass.dart';

/// The product page's bar at the bottom, always in reach: the total and "Add to bag", or "Choose your power",
/// which scrolls to the picker.
class BuyBar extends StatelessWidget {
  const BuyBar({super.key, required this.controller});

  final ProductController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    final ready = controller.ready, c = context.colors;
    return Glass(
      shape: Border(top: BorderSide(color: c.glassEdge)),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(AppSpace.screen, 10, AppSpace.screen, 10),
          child: Row(
            spacing: AppSpace.lg,
            children: [
              // A long price (two eyes, many boxes) shrinks to fit its share rather than pushing the button off the bar;
              // the button keeps the rest.
              ConstrainedBox(
                constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .4),
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(
                    money(ready ? controller.total : controller.unit),
                    style: context.text.titleLarge.copyWith(fontFeatures: const [FontFeature.tabularFigures()]),
                  ),
                ),
              ),
              Expanded(
                child: FilledButton(
                  onPressed: CartService.to.busy.value
                      ? null
                      : () {
                          if (ready) {
                            controller.addToBag();
                            return;
                          }
                          final picker = controller.powerKey.currentContext;
                          if (picker != null) {
                            Scrollable.ensureVisible(picker, alignment: .2, duration: 300.milliseconds);
                          }
                        },
                  child: Text(caps(ready ? t('pdp.addShort') : t('pdp.choosePower'))),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  });
}
