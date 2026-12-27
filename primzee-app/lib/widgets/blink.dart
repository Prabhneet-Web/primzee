import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/widgets/blink_controller.dart';
import 'package:primzee/widgets/eye_clipper.dart';

/// Another person in the same place: the picture shuts to the line of the eyes and opens again as the next one. It's
/// another one when its key is.
class Blink extends StatelessWidget {
  const Blink({super.key, required this.child, required this.ready, this.line = .46});

  final Widget child;

  /// Fetches [child], before the lids move.
  final Future<void> Function() ready;
  final double line;

  @override
  Widget build(BuildContext context) => GetBuilder<BlinkController>(
    init: BlinkController(child),
    global: false,
    dispose: (state) => state.controller?.onDelete(),
    builder: (eye) {
      eye.show(child, ready);
      return AnimatedSwitcher(
        duration: AppMotion.of(context, AppMotion.closeTime + AppMotion.openTime),
        reverseDuration: AppMotion.of(context, AppMotion.closeTime),
        switchInCurve: const Interval(.25, 1, curve: AppMotion.open),
        layoutBuilder: (now, before) => Stack(fit: StackFit.expand, children: [...before, ?now]),
        transitionBuilder: (child, lids) => AnimatedBuilder(
          animation: lids,
          child: child,
          builder: (_, child) => ClipPath(
            clipper: EyeClipper(lids.value, at: Offset(.5, line)),
            clipBehavior: lids.isCompleted ? Clip.none : Clip.antiAlias,
            child: child,
          ),
        ),
        child: eye.shown,
      );
    },
  );
}
