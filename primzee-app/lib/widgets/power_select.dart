import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/services/events.dart' as events;
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/widgets/link_button.dart';

/// One eye's power: every power this shade comes in, then its stock. A sold-out one can still be chosen, so the
/// shopper learns it and is offered the shades in stock in that power (and the pick is counted, as the website).
class PowerSelect extends StatelessWidget {
  const PowerSelect({super.key, required this.label, required this.value, required this.controller});

  final String label;
  final RxString value;

  final ProductController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    final note = controller.stockNote(value.value);
    final soldOut = controller.powers.any((s) => s.power == value.value && s.available <= 0);
    final field = LabeledField(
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
              child: Text(
                (s.power == '0' ? t('pdp.noPower') : power(s.power)) +
                    (s.available <= 0 ? ' · ${t('pdp.outOfStock')}' : ''),
              ),
            ),
        ],
        onChanged: (v) {
          value.value = v ?? '';
          if (controller.powers.any((s) => s.power == v && s.available <= 0)) {
            events.count('power_sold_out', controller.slug);
          }
        },
      ),
    );
    if (!soldOut) return field;
    final chosen = value.value == '0' ? t('pdp.noPower') : power(value.value);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        field,
        LinkButton(
          t('pdp.soldOutInPower', {'power': chosen}),
          onPressed: () => AppRoutes.openShop(null, power: value.value),
        ),
      ],
    );
  });
}
