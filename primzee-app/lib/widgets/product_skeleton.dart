import 'package:flutter/material.dart';

import 'package:primzee/utils/app_space.dart';
import 'package:primzee/widgets/product_stage.dart';
import 'package:primzee/widgets/skeleton.dart';
import 'package:primzee/widgets/skeleton_box.dart';

/// A product page on its way, in its own shape: the photo, the name, the price and the shades ([whole]), or only the
/// choices still to come, under what the shop's list already knows.
class ProductSkeleton extends StatelessWidget {
  const ProductSkeleton({super.key, this.whole = false});

  final bool whole;

  static const _pill = BorderRadius.all(Radius.circular(99));

  @override
  Widget build(BuildContext context) => Skeleton(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (whole) ...[
          SkeletonBox(height: ProductStage.heightOf(MediaQuery.sizeOf(context)), radius: BorderRadius.zero),
          const Padding(
            padding: EdgeInsets.fromLTRB(AppSpace.screen, 31, AppSpace.screen, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SkeletonBox(height: 14, share: .5),
                SizedBox(height: 12),
                SkeletonBox(height: 28, share: .8),
                SizedBox(height: 12),
                SkeletonBox(height: 20, share: .3),
                SizedBox(height: 32),
                Row(
                  spacing: 14,
                  children: [
                    SkeletonBox(height: 54, width: 54, radius: _pill),
                    SkeletonBox(height: 54, width: 54, radius: _pill),
                    SkeletonBox(height: 54, width: 54, radius: _pill),
                  ],
                ),
              ],
            ),
          ),
        ],
        Padding(
          padding: EdgeInsets.fromLTRB(whole ? AppSpace.screen : 0, 32, whole ? AppSpace.screen : 0, 24),
          child: const Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 16,
            children: [
              SkeletonBox(height: 14, share: .35),
              SkeletonBox(height: 100, radius: BorderRadius.all(Radius.circular(20))),
              SkeletonBox(height: 14, share: .7),
              SkeletonBox(height: 14, share: .6),
            ],
          ),
        ),
      ],
    ),
  );
}
