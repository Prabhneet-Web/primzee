import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/item_find_size.dart';
import 'package:primzee/widgets/option_block.dart';

/// What an item differs by, one block each (a frame's size; a lash's curl, length and pack), as the website's
/// ItemView: a lone option is already chosen; one sold out or not made with the other choices is struck through.
/// Then how many are left of the chosen item.
class ItemPicker extends StatelessWidget {
  const ItemPicker({super.key, required this.controller});

  final ProductController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    controller.picks.length; // rebuilt on every choice
    final c = context.colors, axes = controller.axes;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final axis in axes)
          Builder(
            builder: (context) {
              final value = controller.picked(axis);
              final option = axis.options.where((o) => o.value == value).firstOrNull;
              return OptionBlock(
                label: axis.name,
                value: option == null
                    ? null
                    : '\u2068${option.label}\u2069${option.hint.isEmpty ? '' : ' · ${option.hint}'}',
                child: axis.options.length < 2
                    ? null
                    : Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        spacing: 6,
                        children: [
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: [
                              for (final o in axis.options)
                                Builder(
                                  builder: (context) {
                                    final sold = controller.soldNote(axis, o.value);
                                    return Semantics(
                                      label: sold == null ? null : '${o.label} · $sold',
                                      child: ChoiceChip(
                                        label: Text(
                                          o.label,
                                          textDirection: TextDirection.ltr,
                                          style: sold == null
                                              ? null
                                              : TextStyle(color: c.muted, decoration: TextDecoration.lineThrough),
                                        ),
                                        selected: o.value == value,
                                        onSelected: (_) => controller.choose(axis, o.value),
                                      ),
                                    );
                                  },
                                ),
                            ],
                          ),
                          if (axis.code == 'size')
                            ItemFindSize(controller: controller, onFound: (sku) => controller.choose(axis, sku)),
                        ],
                      ),
              );
            },
          ),
        Semantics(
          liveRegion: true,
          child: Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Text(controller.itemNote, style: context.text.bodySmall.copyWith(color: c.muted)),
          ),
        ),
      ],
    );
  });
}
