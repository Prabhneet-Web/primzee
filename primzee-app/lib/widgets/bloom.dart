import 'package:flutter/widgets.dart';

import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/widgets/pupils_clipper.dart';

/// Another colour in the same place: the new photo opens from the pupils ([from], in shares of the box) over the one
/// before. A photo is another one when its key is.
class Bloom extends StatelessWidget {
  const Bloom({super.key, required this.from, required this.child});

  final List<Offset> from;
  final Widget child;

  @override
  Widget build(BuildContext context) => AnimatedSwitcher(
    duration: AppMotion.of(context, const Duration(milliseconds: 560)),
    layoutBuilder: (now, before) => Stack(fit: StackFit.expand, children: [...before, ?now]),
    // The one before stays as it is underneath until this one is open.
    transitionBuilder: (photo, open) => photo.key != child.key
        ? photo
        : AnimatedBuilder(
            animation: open,
            child: photo,
            builder: (_, photo) => ClipPath(
              clipper: PupilsClipper(const Cubic(.5, 0, .3, 1).transform(open.value), from),
              clipBehavior: open.isCompleted ? Clip.none : Clip.antiAlias,
              child: photo,
            ),
          ),
    child: child,
  );
}
