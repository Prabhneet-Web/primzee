import 'package:flutter/material.dart';

import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';

/// Grey blocks in the shape of product cards while they load, so nothing jumps when they arrive (the website's
/// skeleton). Screen readers hear "Loading…" once.
class GridSkeleton extends StatelessWidget {
  const GridSkeleton({super.key, required this.label, this.count = 4});

  final String label;
  final int count;

  @override
  Widget build(BuildContext context) {
    final grey = context.colors.surface;
    Widget bar(double width, double height) => FractionallySizedBox(
      widthFactor: width,
      child: Container(
        height: height,
        decoration: BoxDecoration(color: grey, borderRadius: BorderRadius.circular(4)),
      ),
    );
    return Semantics(
      label: label,
      liveRegion: true,
      child: ExcludeSemantics(
        child: LayoutBuilder(
          builder: (context, box) {
            final width = (box.maxWidth - AppSpace.md) / 2;
            return Wrap(
              spacing: AppSpace.md,
              runSpacing: AppSpace.xxl,
              children: [
                for (var i = 0; i < count; i++)
                  SizedBox(
                    width: width,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      spacing: AppSpace.sm,
                      children: [
                        AspectRatio(aspectRatio: .8, child: ColoredBox(color: grey)),
                        bar(.5, 10),
                        bar(.85, 18),
                        bar(.35, 12),
                      ],
                    ),
                  ),
              ],
            );
          },
        ),
      ),
    );
  }
}
