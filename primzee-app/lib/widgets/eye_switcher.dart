import 'package:flutter/widgets.dart';

import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/widgets/eye_clipper.dart';

/// Another picture in the same place: it opens like an eye over the one before, which stays under it until then. It's
/// another one when its key is.
class EyeSwitcher extends StatelessWidget {
  const EyeSwitcher({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => AnimatedSwitcher(
    duration: AppMotion.of(context, const Duration(milliseconds: 600)),
    switchInCurve: AppMotion.open,
    switchOutCurve: const Threshold(0), // whole until it's covered
    layoutBuilder: (now, before) => Stack(fit: StackFit.expand, children: [...before, ?now]),
    transitionBuilder: (child, open) => AnimatedBuilder(
      animation: open,
      child: child,
      builder: (_, child) => ClipPath(
        clipper: EyeClipper(open.value, at: const Offset(.5, .5), from: const Size(.76, 0), to: const Size(.76, .76)),
        clipBehavior: open.value < 1 ? Clip.antiAlias : Clip.none,
        child: child,
      ),
    ),
    child: child,
  );
}
