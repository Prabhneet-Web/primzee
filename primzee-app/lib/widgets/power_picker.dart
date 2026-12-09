import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/notice_box.dart';
import 'package:primzee/widgets/option_block.dart';
import 'package:primzee/widgets/power_select.dart';

/// The power (SPH): the same for both eyes or different per eye, stock under each choice, then the advice.
class PowerPicker extends StatelessWidget {
  const PowerPicker({super.key, required this.controller});

  final ProductController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    final each = controller.eachEye.value;
    return OptionBlock(
      label: t('pdp.power'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 16,
        children: [
          SegmentedButton<bool>(
            segments: [
              // Shrink rather than clip with the biggest text.
              ButtonSegment(
                value: false,
                label: FittedBox(fit: BoxFit.scaleDown, child: Text(caps(t('pdp.samePower')))),
              ),
              ButtonSegment(
                value: true,
                label: FittedBox(fit: BoxFit.scaleDown, child: Text(caps(t('pdp.eachEye')))),
              ),
            ],
            selected: {each},
            showSelectedIcon: false,
            onSelectionChanged: (s) => controller.eachEye.value = s.first,
          ),
          if (each) ...[
            Text(t('pdp.eachEyeNote'), style: context.text.bodySmall.copyWith(color: context.colors.muted)),
            PowerSelect(label: t('pdp.rightEye'), value: controller.right, controller: controller),
            PowerSelect(label: t('pdp.leftEye'), value: controller.left, controller: controller),
          ] else
            // The block's heading already names it.
            PowerSelect(label: '', value: controller.right, controller: controller),
          NoticeBox(t('pdp.powerAdvice')),
        ],
      ),
    );
  });
}
