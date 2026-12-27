import 'package:flutter/material.dart';

import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/photo_points.dart';
import 'package:primzee/widgets/eye_clipper.dart';
import 'package:primzee/widgets/net_image.dart';

/// A photo that changes in its place when the shade does. The one before stays until the new one can be drawn, then:
/// another colour in the same eye opens from the pupil, another woman comes with a blink, anything else fades in.
class ShownPhoto extends StatelessWidget {
  const ShownPhoto(this.url, {super.key, this.from, this.at, this.fit = BoxFit.cover, this.label});

  final String url;

  /// The photo it takes the place of.
  final String? from;

  /// The point of the photo that stays where it is when the photo is cropped, as shares of it. Null: its middle.
  final Offset? at;
  final BoxFit fit;
  final String? label;

  /// The same woman in the same pose: her eyes are in the same place.
  static bool sameFace(String a, String b) {
    final p = PhotoPoints.pupilsOf(a), q = PhotoPoints.pupilsOf(b);
    return p != null && q != null && (p.left - q.left).distance < .03 && (p.right.dx - q.right.dx).abs() < .03;
  }

  /// [at] as an image's alignment.
  static Alignment alignmentOf(Offset at) => Alignment(at.dx * 2 - 1, at.dy * 2 - 1);

  /// Where a point of a square photo lies on a box it covers, cropped round [at] (both as shares), and how wide the
  /// whole photo is there. ponytail: the lenses' eyes and faces are all square; another shape opens a little beside.
  static ({Offset at, double width}) pointOn(Size box, Offset point, Offset at) {
    final w = box.longestSide;
    return (at: Offset((box.width - w) * at.dx + point.dx * w, (box.height - w) * at.dy + point.dy * w), width: w);
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final size = box.biggest, at = this.at ?? const Offset(.5, .5), from = this.from ?? '';
      final eye = from.contains('eye') && url.contains('eye');
      return FutureBuilder<String>(
        initialData: url,
        // Keeps the photo it has until the next one is fetched; the last one asked for wins.
        future: NetImage.ahead(context, url, size.longestSide).then((_) => url),
        builder: (context, ready) {
          final now = ready.data!;
          final iris = PhotoPoints.irisOf(now), face = PhotoPoints.pupilsOf(now) != null;
          final bloom = eye && iris.flip == PhotoPoints.irisOf(from).flip,
              blink = !bloom && face && !sameFace(from, now);
          Widget bloomed(Widget child, Animation<double> open) {
            final on = pointOn(size, iris.at, at), r = iris.r * on.width / size.width;
            return Stack(
              fit: StackFit.expand,
              children: [
                // Lids and skin follow softly; the iris opens from the pupil to its rim.
                FadeTransition(
                  opacity: CurvedAnimation(
                    parent: open,
                    curve: const Interval(.32, 1, curve: Curves.easeInOut),
                  ),
                  child: child,
                ),
                AnimatedBuilder(
                  animation: open,
                  child: child,
                  builder: (_, child) => ClipPath(
                    clipper: EyeClipper.circle(
                      const Interval(0, .92, curve: AppMotion.open).transform(open.value),
                      at: Offset(on.at.dx / size.width, on.at.dy / size.height),
                      from: .3 * r,
                      to: 1.04 * r,
                    ),
                    child: child,
                  ),
                ),
              ],
            );
          }

          return AnimatedSwitcher(
            duration: AppMotion.of(context, Duration(milliseconds: bloom ? 500 : (blink ? 610 : 340))),
            // The one before stays whole under it; only a blink shuts first.
            reverseDuration: AppMotion.of(context, blink ? AppMotion.closeTime : const Duration(milliseconds: 500)),
            switchInCurve: blink ? const Interval(.25, 1, curve: AppMotion.open) : Curves.linear,
            switchOutCurve: blink ? Curves.easeIn : const Threshold(0),
            layoutBuilder: (current, before) => Stack(fit: StackFit.expand, children: [...before, ?current]),
            transitionBuilder: (child, open) => bloom
                ? bloomed(child, open)
                : blink
                ? AnimatedBuilder(
                    animation: open,
                    child: child,
                    builder: (_, child) => ClipPath(clipper: EyeClipper(open.value), child: child),
                  )
                : FadeTransition(opacity: open, child: child),
            child: NetImage(now, key: ValueKey(now), fit: fit, alignment: alignmentOf(at), label: label),
          );
        },
      );
    },
  );
}
