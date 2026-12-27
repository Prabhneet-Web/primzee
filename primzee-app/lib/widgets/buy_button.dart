import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/waiting_line.dart';

/// "Add to bag", or the way to what's left to choose. It answers: a line runs along it while the bag is asked, then a
/// tick for a moment. Sold out it's words on a soft fill, not a button.
class BuyButton extends StatelessWidget {
  const BuyButton({super.key, required this.controller});

  final ProductController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    final c = context.colors, ready = controller.ready, detailed = controller.detailed.value;
    final busy = CartService.to.busy.value && ready, added = controller.added.value && !busy;
    final label = Text(
      added
          ? t('pdp.added')
          : ready || !detailed
          ? t('pdp.addShort')
          : controller.chooseLabel,
      maxLines: 1,
    );
    return Stack(
      children: [
        FilledButton(
          onPressed: controller.soldOut || !detailed
              ? null
              : ready
              ? controller
                    .addToBag // a second tap while it's on its way does nothing there
              : controller.toChoice,
          style: FilledButton.styleFrom(
            minimumSize: const Size.fromHeight(48),
            padding: const EdgeInsets.symmetric(horizontal: 16),
            disabledBackgroundColor: c.surface,
            disabledForegroundColor: c.muted,
          ),
          child: FittedBox(
            fit: BoxFit.scaleDown,
            child: added
                ? TweenAnimationBuilder<double>(
                    tween: Tween(begin: 0, end: 1),
                    duration: const Duration(seconds: 2),
                    onEnd: () => controller.added.value = false,
                    builder: (_, time, words) => Row(
                      spacing: 8,
                      children: [
                        ClipRect(
                          child: Align(
                            alignment: AlignmentDirectional.centerStart,
                            widthFactor: AppMotion.open.transform((time / .19).clamp(0, 1)),
                            child: const Icon(AppIcons.check, size: 20),
                          ),
                        ),
                        words!,
                      ],
                    ),
                    child: label,
                  )
                : label,
          ),
        ),
        if (busy)
          PositionedDirectional(start: 24, end: 24, bottom: 8, child: const IgnorePointer(child: WaitingLine())),
      ],
    );
  });
}
