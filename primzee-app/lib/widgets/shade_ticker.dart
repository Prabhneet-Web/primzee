import 'package:flutter/material.dart';

import 'package:primzee/presentation/shop/model/filter.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/scaling_utility.dart';
import 'package:primzee/utils/shades.dart';
import 'package:primzee/widgets/iris_dot.dart';
import 'package:primzee/widgets/option_pic.dart';

/// Every shade in the catalogue between hairlines, in italic Playfair, as the website's ticker; once other
/// categories sell, their first filter's choices too (frame shapes, lash styles), each list spread evenly along it.
class ShadeTicker extends StatelessWidget {
  const ShadeTicker({super.key, required this.shades, this.more = const []});

  final List<Shade> shades;
  final List<Filter> more;

  @override
  Widget build(BuildContext context) {
    final lists = [
      [for (final s in shades) (s.label, IrisDot(s.hex))],
      for (final f in more) [for (final o in f.options) (o.label, OptionPic(f.code, o, size: 36))],
    ];
    // With 30 shades and 6 shapes, a shape after every five shades.
    final placed = [
      for (final list in lists)
        for (final (i, item) in list.indexed) ((i + .5) / list.length, item),
    ]..sort((a, b) => a.$1.compareTo(b.$1));
    final items = [for (final (_, item) in placed) item];
    return ExcludeSemantics(
      child: DecoratedBox(
        decoration: BoxDecoration(
          border: Border.symmetric(horizontal: BorderSide(color: context.colors.line)),
        ),
        child: SizedBox(
          height: 58,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: scale.getPadding(horizontal: AppSpace.screen),
            itemCount: items.length,
            separatorBuilder: (_, _) => const SizedBox(width: 28),
            itemBuilder: (context, i) => Row(
              spacing: 12,
              children: [
                items[i].$2,
                Text(
                  items[i].$1,
                  style: context.text.headlineSmall.copyWith(
                    fontStyle: FontStyle.italic,
                    fontWeight: FontWeight.w400,
                    fontSize: 16,
                    color: context.colors.textSecondary,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
