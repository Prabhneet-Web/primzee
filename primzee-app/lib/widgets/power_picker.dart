import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/power_select.dart';

/// The power (SPH): the same for both eyes or one for each, then the advice.
class PowerPicker extends StatelessWidget {
  const PowerPicker({super.key, required this.controller});

  final ProductController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    final each = controller.eachEye.value;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: 24),
        PowerSelect(
          label: t(each ? 'pdp.rightEye' : 'pdp.power'),
          value: controller.right,
          ruler: controller.rightRuler,
          controller: controller,
          action: TextButton(
            onPressed: controller.eachEye.toggle,
            style: TextButton.styleFrom(
              padding: EdgeInsets.zero,
              alignment: AlignmentDirectional.centerEnd,
              foregroundColor: context.colors.textSecondary,
            ),
            child: Text(t(each ? 'pdp.samePower' : 'pdp.eachEye'), textAlign: TextAlign.end),
          ),
        ),
        if (each)
          Padding(
            key: controller.leftKey,
            padding: const EdgeInsets.only(top: 16),
            child: PowerSelect(
              label: t('pdp.leftEye'),
              value: controller.left,
              ruler: controller.leftRuler,
              controller: controller,
            ),
          ),
        const SizedBox(height: 8),
        Text(t('pdp.powerAdvice'), style: context.text.bodyMedium.copyWith(color: context.colors.muted, height: 1.5)),
      ],
    );
  });
}
