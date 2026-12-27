import 'dart:math';

import 'package:flutter/material.dart';

import 'package:primzee/presentation/product/model/media.dart';
import 'package:primzee/utils/photo_points.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/placed_photo.dart';

/// A frame or a lash on somebody, as a product page shows it: the frame on the face where, and as wide as, the frame on
/// its plate ([span] of the stage), turned level; a face with lashes by its eyes; a lash up close with its outer tips
/// whole (the side by the nose has room). A face nobody measured fills the stage.
class WornPhoto extends StatelessWidget {
  const WornPhoto(this.photo, {super.key, required this.glasses, required this.label});

  final Media photo;
  final bool glasses;
  final String label;

  static const span = .74;

  /// How wide the photo goes (a share of the stage), the point of it that lies in the middle, and its turn.
  static ({double width, Offset at, double turn})? placeOf(String url, {required bool glasses}) {
    final p = PhotoPoints.pupilsOf(url);
    if (p == null) return null;
    final way = p.right - p.left, apart = way.distance, middle = (p.left + p.right) / 2;
    // A frame is 2.15 times as wide as the pupils are apart, and sits a little below them.
    final wide = glasses ? min(span / (2.15 * apart), p.most) : .36 / apart;
    return (
      width: max(wide, .505 / min(middle.dx, 1 - middle.dx)),
      at: middle + Offset(0, (glasses ? .12 : .2) * apart),
      turn: glasses ? -way.direction : 0,
    );
  }

  @override
  Widget build(BuildContext context) {
    final place = photo.role == 'model' ? placeOf(photo.url, glasses: glasses) : null;
    if (place == null) return NetImage(photo.url, alignment: const Alignment(.3, .1), label: label);
    return ClipRect(
      child: LayoutBuilder(
        builder: (context, box) {
          // Turned, a photo of the stage's size would leave its corners empty: so much larger on every side.
          final more = box.biggest.longestSide * sin(place.turn.abs()), w = box.maxWidth + more;
          return Transform.rotate(
            angle: place.turn,
            child: OverflowBox(
              minWidth: w,
              maxWidth: w,
              minHeight: box.maxHeight + more,
              maxHeight: box.maxHeight + more,
              child: PlacedPhoto(photo.url, at: place.at, width: place.width * box.maxWidth / w, label: label),
            ),
          );
        },
      ),
    );
  }
}
