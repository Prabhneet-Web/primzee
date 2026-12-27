import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:intl/intl.dart' show Bidi;

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/dashed_pill.dart';
import 'package:primzee/widgets/item_find_size.dart';
import 'package:primzee/widgets/shape_icon.dart';

/// What she picks an item by, one row each (a frame's size; a lash's curl, length and pack): the label at the start, the
/// options beside it, what the chosen one means below. One sold out, or not made with the other choices, is struck
/// through with a dashed edge; it can still be chosen, and then the button says so.
class ItemPicker extends StatelessWidget {
  const ItemPicker({super.key, required this.controller});

  final ProductController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    controller.picks.length; // rebuilt on every choice
    final c = context.colors;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final axis in controller.axes.where((a) => a.options.length > 1))
          Padding(
            padding: const EdgeInsets.only(top: AppSpace.lg),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 8,
              children: [
                Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 16,
                  runSpacing: 8,
                  children: [
                    Text(axis.name, style: context.text.labelMedium),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [for (final o in axis.options) _chip(context, axis, o.value, o.label)],
                    ),
                  ],
                ),
                if (axis.options.where((o) => o.value == controller.picked(axis)).firstOrNull?.hint case final hint?
                    when hint.isNotEmpty)
                  Text(hint, style: context.text.bodyMedium.copyWith(color: c.muted, height: 1.5)),
                if (axis.code == 'size')
                  ItemFindSize(controller: controller, onFound: (sku) => controller.choose(axis, sku)),
              ],
            ),
          ),
      ],
    );
  });

  Widget _chip(BuildContext context, ItemAxis axis, String value, String label) {
    final c = context.colors, sold = controller.soldNote(axis, value), chosen = value == controller.picked(axis);
    final ink = chosen ? c.onCta : (sold == null ? c.textSecondary : c.muted);
    return Semantics(
      label: sold == null ? null : '$label · $sold',
      child: ChoiceChip(
        label: ConstrainedBox(
          constraints: const BoxConstraints(minWidth: 32),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            spacing: 8,
            children: [
              if (ShapeIcon.has(axis.code, value)) ShapeIcon(axis.code, value, height: 14, color: ink),
              Flexible(
                child: Text(
                  label,
                  // "10 mm" and "5 أزواج": each in its own direction.
                  textDirection: Bidi.startsWithRtl(label) ? TextDirection.rtl : TextDirection.ltr,
                  style: TextStyle(
                    color: ink,
                    decoration: sold == null ? null : TextDecoration.lineThrough,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
              ),
            ],
          ),
        ),
        backgroundColor: Colors.transparent,
        shape: sold == null ? null : const DashedPill(),
        side: BorderSide(color: c.line), // a chip draws its edge twice: together they are line2
        selected: chosen,
        onSelected: (_) => controller.choose(axis, value),
      ),
    );
  }
}
