import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/widgets/labeled_field.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/presentation/shop/controller/shop_controller.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/scaling_utility.dart';

/// The website's phone filter sheet: wear, effect, suits dark eyes, power and price. Each choice applies at once;
/// "Show results" closes the sheet.
class ShopFiltersSheet extends GetView<ShopController> {
  const ShopFiltersSheet({super.key, required this._tag});

  final String _tag;

  @override
  String get tag => _tag;

  @override
  Widget build(BuildContext context) {
    final shop = ShopService.to;
    Widget group(String title, String code, RxnString value) {
      final options = shop.options(code);
      if (options.isEmpty) return const SizedBox.shrink();
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: AppSpace.sm,
        children: [
          Text(shop.filterName(code) ?? title, style: context.text.titleSmall),
          Wrap(
            spacing: AppSpace.sm,
            runSpacing: AppSpace.sm,
            children: [
              ChoiceChip(label: Text(title), selected: value.value == null, onSelected: (_) => value.value = null),
              for (final o in options)
                ChoiceChip(
                  label: Text(o.label),
                  selected: value.value == o.value,
                  onSelected: (on) => value.value = on ? o.value : null,
                ),
            ],
          ),
        ],
      );
    }

    return SafeArea(
      child: Obx(() {
        final max = controller.maxPrice.value ?? shop.priceMax;
        final powers = shop.options('lens_power').toList()
          ..sort((a, b) => (num.tryParse(b.value) ?? 0).compareTo(num.tryParse(a.value) ?? 0));
        return SingleChildScrollView(
          padding: scale.getPadding(all: AppSpace.screen),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: AppSpace.xl,
            children: [
              Row(
                children: [
                  Expanded(child: Text(t('shop.filters'), style: context.text.headlineSmall)),
                  TextButton(onPressed: controller.clear, child: Text(caps(t('shop.clearAll')))),
                  IconButton(onPressed: Get.back, icon: const Icon(AppIcons.x), tooltip: t('shop.closeFilters')),
                ],
              ),
              group(t('shop.anyWear'), 'replacement_schedule', controller.wear),
              group(t('shop.anyEffect'), 'effect_intensity', controller.effect),
              if (shop.options('suits_dark_eyes').isNotEmpty)
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(shop.filterName('suits_dark_eyes') ?? ''),
                  value: controller.dark.value,
                  onChanged: (on) => controller.dark.value = on,
                ),
              if (powers.isNotEmpty)
                LabeledField(
                  label: t('shop.myPower'),
                  help: t('shop.powerHelp'),
                  child: DropdownButtonFormField<String?>(
                    initialValue: controller.power.value,
                    icon: const Icon(AppIcons.caretDown, size: 18),
                    decoration: const InputDecoration(),
                    items: [
                      DropdownMenuItem(child: Text(t('shop.anyPower'))),
                      for (final p in powers)
                        DropdownMenuItem(
                          value: p.value,
                          child: Text(p.value == '0' ? t('pdp.noPower') : power(p.value)),
                        ),
                    ],
                    onChanged: (value) => controller.power.value = value,
                  ),
                ),
              if (shop.priceMax > shop.priceMin)
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(t('shop.maxPrice'), style: context.text.titleSmall),
                    Slider(
                      min: shop.priceMin.toDouble(),
                      max: shop.priceMax.toDouble(),
                      divisions: (shop.priceMax - shop.priceMin) ~/ 5,
                      value: max.clamp(shop.priceMin, shop.priceMax).toDouble(),
                      label: t('shop.upTo', {'price': money(max)}),
                      semanticFormatterCallback: (v) => t('shop.upTo', {'price': money(v.round())}),
                      onChanged: (v) => controller.maxPrice.value = v.round() >= shop.priceMax ? null : v.round(),
                    ),
                    Text(t('shop.upTo', {'price': money(max)}), style: context.text.bodySmall),
                  ],
                ),
              FilledButton(onPressed: Get.back, child: Text(caps(t('shop.showResults')))),
            ],
          ),
        );
      }),
    );
  }
}
