import 'dart:math';

import 'package:flutter/material.dart';

import 'package:primzee/utils/photo_points.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/page_way.dart';
import 'package:primzee/widgets/shown_photo.dart';

/// From her eye to her face: one camera pulling back from the iris to the woman wearing it, as far as the finger pulls
/// (web open.ts, pullBack). Both photos stay on the same iris at every moment, and the close-up melts into the portrait
/// around it. Photos nobody measured: a plain slide.
class EyeToFace extends StatelessWidget {
  const EyeToFace({
    super.key,
    required this.pages,
    required this.eye,
    required this.face,
    required this.eyeAt,
    required this.faceAt,
    required this.child,
  });

  final PageController pages;
  final String eye, face;

  /// Which point of each photo stays put when it is cropped (ShownPhoto's `at`).
  final Offset eyeAt, faceAt;

  /// The portrait itself, once she's there.
  final Widget child;

  static const _irisShare = .093; // an iris is that share of the distance between the eyes

  /// The camera at [t] (0 her eye, 1 her face): where each photo lies on the box, how soft the close-up's edge is.
  static ({Matrix4 eye, Matrix4 face, Offset centre, double soft, double seen})? camera(
    Size box,
    double t, {
    required String eye,
    required String face,
    required Offset eyeAt,
    required Offset faceAt,
  }) {
    final pupils = PhotoPoints.pupilsOf(face), iris = PhotoPoints.irisOf(eye);
    if (pupils == null) return null;
    final near = ShownPhoto.pointOn(box, iris.at, eyeAt);
    final far = ShownPhoto.pointOn(box, iris.flip ? pupils.left : pupils.right, faceAt);
    final way = pupils.right - pupils.left, tilt = way.direction;
    final zoom = iris.r * near.width / (way.distance * _irisShare * far.width);
    final away = max(0.0, (t - .08) / .92); // first the edges of the close-up go soft, then it moves
    final back = (pow(zoom, 1 - away) - 1) / (zoom - 1); // a real zoom: one point of her face stays where it is
    final at = far.at + (near.at - far.at) * back;
    Matrix4 place(Offset from, double scale, double turn) => Matrix4.identity()
      ..translateByDouble(at.dx, at.dy, 0, 1)
      ..rotateZ(turn)
      ..scaleByDouble(scale, scale, 1, 1)
      ..translateByDouble(-from.dx, -from.dy, 0, 1);
    return (
      eye: place(near.at, pow(zoom, -away).toDouble(), tilt * away),
      face: place(far.at, pow(zoom, 1 - away).toDouble(), tilt * (away - 1)),
      centre: near.at,
      soft: near.width * max(.42, 2 * pow(.15, t / .08)),
      seen: ((.6 - t) / .3).clamp(0, 1),
    );
  }

  @override
  Widget build(BuildContext context) => PhotoPoints.pupilsOf(face) == null
      ? child
      : LayoutBuilder(
          builder: (context, constraints) => PageWay(
            pages: pages,
            builder: (context, t) {
              if (t == 1) return child;
              final box = constraints.biggest;
              final now = camera(box, t, eye: eye, face: face, eyeAt: eyeAt, faceAt: faceAt)!;
              Widget photo(String url, Offset at) => NetImage(url, alignment: ShownPhoto.alignmentOf(at));
              return ClipRect(
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    Transform(transform: now.face, child: photo(face, faceAt)),
                    if (now.seen > 0)
                      Opacity(
                        opacity: now.seen,
                        child: Transform(
                          transform: now.eye,
                          child: ShaderMask(
                            blendMode: BlendMode.dstIn,
                            shaderCallback: (rect) => RadialGradient(
                              center: Alignment(now.centre.dx / box.width * 2 - 1, now.centre.dy / box.height * 2 - 1),
                              radius: now.soft / box.shortestSide,
                              colors: const [Colors.black, Colors.black, Colors.transparent],
                              stops: const [0, .45, 1],
                            ).createShader(rect),
                            child: photo(eye, eyeAt),
                          ),
                        ),
                      ),
                  ],
                ),
              );
            },
          ),
        );
}
