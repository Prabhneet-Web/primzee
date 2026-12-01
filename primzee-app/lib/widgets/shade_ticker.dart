import 'package:flutter/material.dart';

import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/scaling_utility.dart';
import 'package:primzee/utils/shades.dart';
import 'package:primzee/widgets/iris_dot.dart';

/// Every shade in the catalogue between hairlines, in italic Playfair, as the website's ticker.
class ShadeTicker extends StatelessWidget {
  const ShadeTicker({super.key, required this.shades});

  final List<Shade> shades;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: DecoratedBox(
      decoration: BoxDecoration(
        border: Border.symmetric(horizontal: BorderSide(color: context.colors.line)),
      ),
      child: SizedBox(
        height: 58,
        child: ListView.separated(
          scrollDirection: Axis.horizontal,
          padding: scale.getPadding(horizontal: AppSpace.screen),
          itemCount: shades.length,
          separatorBuilder: (_, _) => const SizedBox(width: 28),
          itemBuilder: (context, i) => Row(
            spacing: 12,
            children: [
              IrisDot(shades[i].hex),
              Text(
                shades[i].label,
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
