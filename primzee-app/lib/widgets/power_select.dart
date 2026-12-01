import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/utils/formatters.dart';

/// One eye's power: every power this shade comes in (sold-out ones shown but not choosable), then its stock.
class PowerSelect extends StatelessWidget {
  const PowerSelect({super.key, required this.label, required this.value, required this.controller});

  final String label;
  final RxString value;

  final ProductController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    final note = controller.stockNote(value.value);
    return LabeledField(
      label: label,
      help: note,
      child: DropdownButtonFormField<String>(
        key: ValueKey('${controller.variant.code}-$label'),
        initialValue: value.value.isEmpty ? null : value.value,
        hint: Text(t('pdp.choosePower')),
        isExpanded: true,
        icon: const Icon(AppIcons.caretDown, size: 18),
        decoration: const InputDecoration(),
        items: [
          for (final s in controller.powers)
            DropdownMenuItem(
              value: s.power,
              enabled: s.available > 0,
              child: Text(
                (s.power == '0' ? t('pdp.noPower') : power(s.power)) +
                    (s.available <= 0 ? ' · ${t('pdp.outOfStock')}' : ''),
              ),
            ),
        ],
        onChanged: (v) => value.value = v ?? '',
      ),
    );
  });
}
