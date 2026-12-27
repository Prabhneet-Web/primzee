import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/scaling_utility.dart';
import 'package:primzee/widgets/frame_measures.dart';
import 'package:primzee/widgets/lash_measures.dart';
import 'package:primzee/widgets/lens_measures.dart';
import 'package:primzee/widgets/section_head.dart';

/// "Measurements": what the product measures, drawn on it, edge to edge; how a frame fits beside the title. Nothing for
/// a product nobody measured.
class Measures extends StatelessWidget {
  const Measures({super.key, required this.controller});

  final ProductController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    final p = controller.product.value!;
    final drawing = switch (p.kind) {
      'glasses' when FrameMeasures.sizesOf(p, controller.sized).isNotEmpty => FrameMeasures(controller: controller),
      'lashes' when LashMeasures.lengthsOf(p).isNotEmpty => LashMeasures(controller: controller),
      'lenses' when LensMeasures.across(p, controller.variant.code) != null => LensMeasures(controller: controller),
      _ => null,
    };
    if (drawing == null) return const SizedBox.shrink();
    final fit = p.kind == 'glasses' ? p.attr('frame_fit')?.label ?? '' : '';
    return Column(
      key: controller.measuresKey,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(AppSpace.screen, 40, AppSpace.screen, 16),
          child: Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 24,
            runSpacing: 4,
            children: [
              SectionHead(title: t('pdp.measures')),
              if (fit.isNotEmpty)
                Text(
                  fit,
                  style: context.text.headlineSmall.copyWith(
                    fontSize: 20.sp,
                    fontStyle: context.italic,
                    fontWeight: FontWeight.w400,
                    color: context.colors.accent,
                  ),
                ),
            ],
          ),
        ),
        Directionality(textDirection: TextDirection.ltr, child: drawing),
      ],
    );
  });
}
