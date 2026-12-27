import 'package:flutter/material.dart';

import 'package:primzee/widgets/skeleton.dart';
import 'package:primzee/widgets/skeleton_box.dart';

/// A list while it loads (orders, a wallet's history, the bag): in each row a small picture, two lines of text and an
/// amount.
class SkeletonRows extends StatelessWidget {
  const SkeletonRows({super.key, this.thumb = true});

  /// False for a list without pictures.
  final bool thumb;

  @override
  Widget build(BuildContext context) => Skeleton(
    child: Column(
      children: [
        for (var i = 0; i < 3; i++) ...[
          if (i > 0) const SkeletonBox(height: 1),
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 22),
            child: Row(
              spacing: 18,
              children: [
                if (thumb) const SkeletonBox(width: 72, height: 90, radius: BorderRadius.all(Radius.circular(10))),
                const Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    spacing: 10,
                    children: [SkeletonBox(height: 14, share: .55), SkeletonBox(height: 12, share: .35)],
                  ),
                ),
                const SkeletonBox(width: 56, height: 12),
              ],
            ),
          ),
        ],
      ],
    ),
  );
}
