import 'package:flutter/widgets.dart';

import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/widgets/eye_clipper.dart';

/// Opens its child like an eye, once, when it first shows; simply there when the phone asks for less motion. Another
/// picture in the same place opens again when it has a key of its own.
class EyeOpen extends StatelessWidget {
  const EyeOpen({
    super.key,
    required this.child,
    this.at = const Offset(.5, .46),
    this.time = AppMotion.openTime,
    this.wait = Duration.zero,
  });

  final Widget child;

  /// The line of the eyes, as shares of the box.
  final Offset at;
  final Duration time;

  /// Before it opens: the cards of a row open one after the other.
  final Duration wait;

  @override
  Widget build(BuildContext context) {
    final whole = wait + time;
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: MediaQuery.disableAnimationsOf(context) ? 1 : 0, end: 1),
      duration: AppMotion.of(context, whole),
      curve: Interval(wait.inMicroseconds / whole.inMicroseconds, 1, curve: AppMotion.open),
      child: child,
      builder: (_, open, child) => ClipPath(
        clipper: EyeClipper(open, at: at),
        clipBehavior: open < 1 ? Clip.antiAlias : Clip.none,
        child: child,
      ),
    );
  }
}
