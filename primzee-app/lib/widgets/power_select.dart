import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/services/events.dart' as events;
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/shade_tone.dart';
import 'package:primzee/widgets/link_button.dart';
import 'package:primzee/widgets/power_ruler.dart';
import 'package:primzee/widgets/power_ruler_controller.dart';

/// One eye's power, as the website's instrument: the number large (tapped, the list of every power this shade comes
/// in), and under it a ruler of them to slide. A sold-out one can still be chosen, so the shopper learns it and is
/// offered the shades in stock in that power (and the pick is counted, as the website).
class PowerSelect extends StatelessWidget {
  const PowerSelect({
    super.key,
    required this.label,
    required this.value,
    required this.ruler,
    required this.controller,
    this.action,
  });

  final String label;
  final RxString value;
  final PowerRulerController ruler;
  final ProductController controller;

  /// At the end of its line: the same power for both eyes, or one each.
  final Widget? action;

  static String _words(String p) => p == '0' ? t('pdp.noPower') : power(p);

  @override
  Widget build(BuildContext context) => Obx(() {
    final c = context.colors, powers = controller.powers, sku = controller.skuFor(value.value);
    final sold = sku != null && sku.available <= 0;
    void countSold() => events.count('power_sold_out', controller.slug);
    void pick(String v) {
      value.value = v;
      controller.rx.value = null; // no longer that prescription's
    }

    final number = context.text.titleLarge.copyWith(
      fontSize: 26,
      height: 1.4,
      letterSpacing: 0,
      fontFeatures: const [FontFeature.tabularFigures()],
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 44),
          child: Row(
            spacing: 12,
            children: [
              Expanded(
                child: Wrap(
                  spacing: 12,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    ExcludeSemantics(child: Text(label, style: context.text.labelMedium)),
                    // Sold out: the number itself says so.
                    Semantics(
                      liveRegion: true,
                      child: Text(
                        sold ? '' : ProductController.stockOf(sku),
                        style: context.text.bodyMedium.copyWith(color: c.muted),
                      ),
                    ),
                  ],
                ),
              ),
              if (action case final link?)
                ConstrainedBox(
                  constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .5),
                  child: link,
                ),
            ],
          ),
        ),
        const SizedBox(height: 4),
        ClipRRect(
          borderRadius: BorderRadius.circular(AppRadius.panel),
          child: ColoredBox(
            color: c.surface,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 60),
                  child: MergeSemantics(
                    child: Semantics(
                      label: label,
                      child: DropdownButtonFormField<String>(
                        // Set again when it changes from outside: the ruler, a saved prescription, another shade.
                        key: ValueKey('${controller.variant.code}-$label-${value.value}'),
                        initialValue: value.value.isEmpty ? null : value.value,
                        isExpanded: true,
                        itemHeight: null,
                        isDense: false, // else the large number is shrunk to a line of small type
                        alignment: Alignment.center,
                        icon: const Padding(
                          padding: EdgeInsetsDirectional.only(end: 18),
                          child: Icon(AppIcons.caretDown, size: 18),
                        ),
                        decoration: const InputDecoration(
                          filled: false,
                          border: InputBorder.none,
                          enabledBorder: InputBorder.none,
                          focusedBorder: InputBorder.none,
                          contentPadding: EdgeInsetsDirectional.only(start: 36, top: 6),
                        ),
                        hint: Text(
                          t('pdp.slidePower'),
                          textAlign: TextAlign.center,
                          style: context.text.bodyLarge.copyWith(fontWeight: FontWeight.w600, color: c.textSecondary),
                        ),
                        selectedItemBuilder: (_) => [
                          for (final s in powers)
                            Center(
                              child: FittedBox(
                                fit: BoxFit.scaleDown,
                                child: Text(
                                  '${_words(s.power)}${s.available <= 0 ? ' · ${t('pdp.outOfStock')}' : ''}',
                                  style: s.available <= 0 ? number.copyWith(fontSize: 16) : number,
                                ),
                              ),
                            ),
                        ],
                        items: [
                          for (final s in powers)
                            DropdownMenuItem(
                              value: s.power,
                              child: Text(_words(s.power) + (s.available <= 0 ? ' · ${t('pdp.outOfStock')}' : '')),
                            ),
                        ],
                        onChanged: (v) {
                          pick(v ?? '');
                          if (powers.any((s) => s.power == v && s.available <= 0)) countSold();
                        },
                      ),
                    ),
                  ),
                ),
                if (powers.length > 4)
                  PowerRuler(
                    powers: powers,
                    value: value.value,
                    onPick: pick,
                    onSoldOut: countSold,
                    ruler: ruler,
                    tone: toneOf(controller.variant.hex, c),
                  ),
              ],
            ),
          ),
        ),
        if (sold)
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: LinkButton(
              t('pdp.soldOutInPower', {'power': _words(value.value)}),
              onPressed: () => AppRoutes.openShop(null, power: value.value),
            ),
          ),
      ],
    );
  });
}
