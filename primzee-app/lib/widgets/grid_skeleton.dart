import 'package:flutter/material.dart';

import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/widgets/skeleton.dart';
import 'package:primzee/widgets/skeleton_box.dart';

/// Product cards while they load.
class GridSkeleton extends StatelessWidget {
  const GridSkeleton({super.key, this.count = 4});

  final int count;

  @override
  Widget build(BuildContext context) => Skeleton(
    child: LayoutBuilder(
      builder: (context, box) => Wrap(
        spacing: AppSpace.md,
        runSpacing: 28,
        children: [
          for (var i = 0; i < count; i++)
            SizedBox(
              width: (box.maxWidth - AppSpace.md) / 2,
              child: const Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: 10,
                children: [
                  AspectRatio(
                    aspectRatio: 1.12, // between a lens's and a frame's
                    child: SkeletonBox(radius: AppRadius.leaf),
                  ),
                  SkeletonBox(height: 14, share: .7),
                  SkeletonBox(height: 12, share: .4),
                  SizedBox(height: 34), // the price and the bag
                ],
              ),
            ),
        ],
      ),
    ),
  );
}
