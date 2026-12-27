import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';

/// Lines that draw themselves once the measurements come into view; the numbers are there from the start. With less
/// motion on the phone they are simply there.
class DrawnLines extends StatelessWidget {
  const DrawnLines({super.key, required this.controller, required this.painter});

  final ProductController controller;
  final CustomPainter Function(double drawn) painter;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: Obx(() {
      final seen = controller.drawn.value, still = MediaQuery.disableAnimationsOf(context);
      return TweenAnimationBuilder<double>(
        tween: Tween(begin: still ? 1 : 0, end: seen || still ? 1 : 0),
        duration: Duration(milliseconds: still ? 0 : 500),
        builder: (_, drawn, _) => CustomPaint(painter: painter(drawn), size: Size.infinite),
      );
    }),
  );
}
