import 'package:flutter/material.dart';

import 'package:primzee/presentation/shop/model/filter.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/option_pic.dart';

/// A category's first filter row as pictures (frame shapes, lash styles), as the website's "looks": each choice
/// its picture over its name. Sits in a padded page and runs past its edges, so the row reads as scrollable.
/// [all]: an "All" tile first; [selected]: the chosen value.
class LooksRow extends StatelessWidget {
  const LooksRow(this.filter, {super.key, required this.onPick, this.selected, this.all = true});

  final Filter filter;
  final String? selected;
  final bool all;
  final ValueChanged<String?> onPick;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    Widget tile(String? value, String label, Widget pic) {
      final on = value == selected;
      return Semantics(
        button: true,
        selected: on,
        label: label,
        excludeSemantics: true,
        child: InkWell(
          onTap: () => onPick(value),
          borderRadius: BorderRadius.circular(18),
          child: SizedBox(
            width: 76,
            child: Column(
              spacing: 6,
              children: [
                Container(
                  width: 64,
                  height: 64,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: c.surface,
                    shape: BoxShape.circle,
                    border: Border.all(color: on ? c.text : c.line, width: on ? 1.5 : 1),
                  ),
                  child: pic,
                ),
                Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: context.text.bodySmall.copyWith(
                    color: on ? c.text : c.textSecondary,
                    fontWeight: on ? FontWeight.w600 : null,
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    }

    return Semantics(
      label: t('shop.filterBy', {'name': filter.name}),
      container: true,
      child: SizedBox(
        height: 64 + 8 + MediaQuery.textScalerOf(context).scale(22),
        child: ListView(
          scrollDirection: Axis.horizontal,
          clipBehavior: Clip.none,
          children: [
            if (all) tile(null, t('shop.all'), const Icon(AppIcons.squaresFour, size: 24)),
            for (final o in filter.options) tile(o.value, o.label, OptionPic(filter.code, o, size: 64)),
          ],
        ),
      ),
    );
  }
}
