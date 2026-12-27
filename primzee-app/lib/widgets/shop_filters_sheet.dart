import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/shop/controller/filter_draft.dart';
import 'package:primzee/presentation/shop/controller/shop_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/filter_groups.dart';
import 'package:primzee/widgets/fold.dart';
import 'package:primzee/widgets/rich_words.dart';

/// Every filter but the band's pictures, where staff placed it in Admin (Filters, then More filters), and the price.
/// The choices are tried first: the button at its foot counts what they would give, and applies them.
class ShopFiltersSheet extends GetView<ShopController> {
  const ShopFiltersSheet({super.key, required this._tag});

  final String _tag;

  @override
  String get tag => _tag;

  @override
  Widget build(BuildContext context) => GetBuilder<FilterDraft>(
    init: FilterDraft(controller),
    global: false,
    dispose: (state) => state.controller?.onDelete(),
    builder: (draft) => SafeArea(
      child: Obx(() {
        final c = context.colors, lead = controller.lead, low = controller.priceMin, high = controller.priceMax;
        final max = draft.maxPrice.value ?? high;
        final filters = controller.filters.where((f) => f.code != lead?.code);
        // Under a view's categories the main filter has no pictures: it's the first one here.
        final main = filters.where((f) => f.place == 'main' || f.place == 'lead'),
            more = filters.where((f) => f.place == 'more');
        return Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsetsDirectional.only(start: AppSpace.screen, end: AppSpace.xs),
              child: Row(
                children: [
                  Expanded(
                    child: Semantics(header: true, child: Text(t('shop.filters'), style: context.text.titleLarge)),
                  ),
                  IconButton(onPressed: Get.back, icon: const Icon(AppIcons.x), tooltip: t('shop.closeFilters')),
                ],
              ),
            ),
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(AppSpace.screen, AppSpace.md, AppSpace.screen, AppSpace.xl),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  spacing: AppSpace.xl,
                  children: [
                    FilterGroups([...main], draft),
                    if (high > low)
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          RichWords(
                            t('shop.upTo', {'price': '<b>${money(max)}</b>'}),
                            style: context.text.bodyLarge.copyWith(fontWeight: FontWeight.w500),
                          ),
                          Semantics(
                            label: t('shop.maxPrice'),
                            child: Slider(
                              padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 10),
                              min: low.toDouble(),
                              max: high.toDouble(),
                              divisions: (high - low) ~/ 5,
                              value: max.clamp(low, high).toDouble(),
                              activeColor: c.accent,
                              thumbColor: c.accent,
                              inactiveColor: c.line2,
                              semanticFormatterCallback: (v) => money(v.round()),
                              onChanged: (v) => draft.maxPrice.value = v.round() >= high ? null : v.round(),
                            ),
                          ),
                        ],
                      ),
                    if (more.isNotEmpty)
                      Fold(
                        t('shop.moreFilters'),
                        small: true,
                        open: more.any((f) => controller.picks.containsKey(f.code)),
                        children: [
                          FilterGroups([...more], draft),
                        ],
                      ),
                  ],
                ),
              ),
            ),
            DecoratedBox(
              decoration: BoxDecoration(
                border: Border(top: BorderSide(color: c.line)),
              ),
              child: Padding(
                padding: const EdgeInsetsDirectional.fromSTEB(AppSpace.sm, AppSpace.md, AppSpace.screen, AppSpace.md),
                child: Row(
                  spacing: AppSpace.md,
                  children: [
                    TextButton(onPressed: draft.clear, child: Text(t('shop.clearAll'))),
                    Expanded(
                      child: FilledButton(
                        onPressed: draft.apply,
                        style: FilledButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: AppSpace.md)),
                        child: Text(
                          [t('shop.showResults'), if (draft.found.value case final n?) '($n)'].join(' '),
                          textAlign: TextAlign.center,
                          style: const TextStyle(fontFeatures: [FontFeature.tabularFigures()]),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        );
      }),
    ),
  );
}
