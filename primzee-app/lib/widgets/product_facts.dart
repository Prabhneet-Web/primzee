import 'package:flutter/material.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/frame_measures.dart';
import 'package:primzee/widgets/item_density.dart';
import 'package:primzee/widgets/lash_measures.dart';
import 'package:primzee/widgets/lens_measures.dart';
import 'package:primzee/widgets/shape_icon.dart';

/// `icon`: the attribute and its value, where the fact has a drawing (a frame's shape, a lash's fullness).
typedef Fact = ({String name, String value, (String, String)? icon});

/// Names and values in two calm columns; a value can have its picture beside it.
class ProductFacts extends StatelessWidget {
  const ProductFacts(this.facts, {super.key});

  final List<Fact> facts;

  /// What the page says about a product: what Admin highlights first, several answers to one question together, nothing
  /// the measurements' drawing says already; then what all its items share (a lens's base curve). What they differ by is
  /// chosen above.
  static List<Fact> of(Product p) {
    final first = p.variants.first, lash = p.kind == 'lashes', glasses = p.kind == 'glasses';
    final said = {
      'merch_badge',
      if (p.isLenses && LensMeasures.across(p, first.code) != null) 'lens_diameter',
      if (lash) ...LashMeasures.lengthsOf(p).map((l) => l.code),
      if (glasses && FrameMeasures.sizesOf(p, first.skus.firstOrNull).isNotEmpty) 'frame_fit',
    };
    return [
      for (final code in {...p.highlights, ...p.attributes.map((a) => a.code)})
        if (p.attributes.where((a) => a.code == code).toList() case final answers
            when answers.isNotEmpty && !said.contains(code))
          (
            name: answers.first.name,
            value: listOf(answers.map((a) => a.label)),
            icon: ShapeIcon.has(code, answers.first.value) || code == 'lash_density'
                ? (code, answers.first.value)
                : null,
          ),
      if (!glasses)
        for (final d in p.itemDetails)
          if (d.values.length == 1 && !said.contains(d.code) && !(lash && d.isChoice))
            (name: d.name, value: listOf([detailLabel(d.code, d.values.first)]), icon: null),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final two = MediaQuery.textScalerOf(context).scale(10) <= 15; // one column with the biggest text
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 24,
      children: [
        for (var i = 0; i < facts.length; i += two ? 2 : 1)
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 24,
            children: [
              Expanded(child: _fact(context, facts[i])),
              if (two) Expanded(child: i + 1 < facts.length ? _fact(context, facts[i + 1]) : const SizedBox.shrink()),
            ],
          ),
      ],
    );
  }

  Widget _fact(BuildContext context, Fact f) {
    final c = context.colors, value = context.text.bodyLarge.copyWith(fontWeight: FontWeight.w600, height: 1.45);
    return MergeSemantics(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 4,
        children: [
          Text(
            f.name,
            style: context.text.labelMedium.copyWith(fontWeight: FontWeight.w500, color: c.muted, height: 1.5),
          ),
          if (f.icon case (final of, final code)? when of == 'lash_density' && ItemDensity.steps.contains(code))
            Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: ItemDensity(code)),
          Row(
            spacing: 12,
            children: [
              if (f.icon case (final of, final code)? when ShapeIcon.has(of, code))
                ShapeIcon(of, code, color: c.accent),
              Expanded(child: Text(f.value, style: value)),
            ],
          ),
        ],
      ),
    );
  }
}
