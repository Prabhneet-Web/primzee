import 'package:flutter/material.dart';

/// One grey block of a [Skeleton]: a line of text by its height, [share] of the width there is (a fixed [width]
/// otherwise). Its colour comes from the Skeleton around it.
class SkeletonBox extends StatelessWidget {
  const SkeletonBox({
    super.key,
    this.height,
    this.width,
    this.share = 1,
    this.radius = const BorderRadius.all(Radius.circular(4)),
  });

  final double? height, width;
  final double share;
  final BorderRadius radius;

  @override
  Widget build(BuildContext context) {
    final box = Container(
      width: width,
      height: height,
      decoration: BoxDecoration(color: Colors.white, borderRadius: radius),
    );
    return width != null || share == 1
        ? box
        : FractionallySizedBox(widthFactor: share, alignment: AlignmentDirectional.centerStart, child: box);
  }
}
