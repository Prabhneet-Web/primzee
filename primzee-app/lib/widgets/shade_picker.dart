import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/scaling_utility.dart';
import 'package:primzee/utils/shade_tone.dart';
import 'package:primzee/widgets/option_block.dart';
import 'package:primzee/widgets/swatches.dart';

/// A lens's shades: the chosen one's name in its own colour, "See two shades" at its side, and each shade as its own
/// eye. A frame's colours or a lash's versions show the product itself under a plain label.
class ShadePicker extends StatelessWidget {
  const ShadePicker({super.key, required this.controller});

  final ProductController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    final p = controller.product.value!, v = controller.variant, c = context.colors, lens = p.isLenses;
    final tone = toneOf(v.hex, c);
    // The circles stand in line with the words over them: each has room around it for the finger and its ring.
    final circles = Transform.translate(
      offset: Offset(Directionality.of(context) == TextDirection.rtl ? 7 : -7, 0),
      child: Swatches(
        p.variants,
        selected: controller.selected.value,
        onSelect: controller.pickShade,
        label: t('card.shadeGroup', {'name': p.name}),
        large: true,
        ring: lens ? tone : null,
        eye: lens ? controller.ownEye : null,
        photo: lens ? null : (code) => p.photo('packshot', code)?.url,
      ),
    );
    if (!lens) {
      return OptionBlock(
        label: t(p.kind == 'glasses' ? 'pdp.frameColour' : 'pdp.version'),
        value: Text(v.name, style: context.text.labelMedium, textAlign: TextAlign.end),
        top: 8,
        child: circles,
      );
    }
    final effect = p.attr('effect_intensity')?.value ?? '';
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 44),
            child: Row(
              spacing: 12,
              children: [
                Expanded(
                  child: Semantics(
                    label: '${t('pdp.shade')}: ${v.name}',
                    excludeSemantics: true,
                    child: AnimatedDefaultTextStyle(
                      duration: AppMotion.of(context),
                      curve: AppMotion.open,
                      style: context.text.headlineSmall.copyWith(
                        fontSize: 20.sp,
                        height: 1.3,
                        fontWeight: FontWeight.w400,
                        fontStyle: context.italic,
                        color: tone,
                      ),
                      child: Text(v.name),
                    ),
                  ),
                ),
                if (controller.twins.isNotEmpty)
                  TextButton(
                    onPressed: controller.compareTwo,
                    style: TextButton.styleFrom(
                      padding: EdgeInsets.zero,
                      alignment: AlignmentDirectional.centerEnd,
                      foregroundColor: controller.other == null ? c.textSecondary : c.accent,
                    ),
                    child: Text(t(controller.other == null ? 'pdp.twoShades' : 'pdp.twoDone')),
                  ),
              ],
            ),
          ),
          circles,
          // "Will it show on my brown eyes?": answered for this shade's effect.
          if (effect.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(t('pdp.onDarkEyes.$effect'), style: context.text.bodyMedium.copyWith(color: c.muted)),
            ),
        ],
      ),
    );
  });
}
