import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/qty_stepper.dart';

/// How many: the label with what a box holds under it, the stepper at the end. It stops at what's in stock.
class BoxesRow extends StatelessWidget {
  const BoxesRow({super.key, required this.controller});

  final ProductController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    final p = controller.product.value!, both = controller.eachEye.value;
    final perBox = (controller.chosen.first ?? controller.variant.skus.firstOrNull)?.specs['pack_quantity'];
    final note = [
      // How many days a daily box lasts, for both eyes or for the one it's for, as the website.
      if (p.isLenses && perBox != null)
        p.attr('replacement_schedule')?.value != 'daily'
            ? t('pdp.lensesPerBox', {'n': perBox})
            : both
            ? t('pdp.lensesDailyEye', {'n': perBox})
            : t('pdp.lensesDaily', {'n': perBox, 'days': (num.tryParse(perBox) ?? 0) ~/ 2}),
      if (p.isLenses && both) t('pdp.eachEyeNote'),
    ].join('. ');
    return Padding(
      padding: EdgeInsets.only(top: p.isLenses ? 24 : 20),
      child: Row(
        spacing: 16,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  t(
                    !p.isLenses
                        ? 'pdp.quantity'
                        : both
                        ? 'pdp.boxesPerEye'
                        : 'pdp.boxes',
                  ),
                  style: context.text.labelMedium,
                ),
                if (note.isNotEmpty)
                  Text(note, style: context.text.bodyMedium.copyWith(color: context.colors.muted, height: 1.5)),
              ],
            ),
          ),
          QtyStepper(value: controller.boxes, max: controller.most, onChanged: (n) => controller.qty.value = n),
        ],
      ),
    );
  });
}
