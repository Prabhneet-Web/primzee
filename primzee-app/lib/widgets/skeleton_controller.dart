import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

/// Turns the light that sweeps over a [Skeleton].
class SkeletonController extends GetxController with GetSingleTickerProviderStateMixin {
  SkeletonController({required this.still});

  /// She asked her phone for less motion.
  final bool still;
  late final sweep = AnimationController(vsync: this, duration: const Duration(milliseconds: 1400));

  @override
  void onInit() {
    super.onInit();
    if (!still) sweep.repeat();
  }

  @override
  void onClose() {
    sweep.dispose();
    super.onClose();
  }
}
