import 'dart:math';
import 'dart:ui';

import 'package:primzee/presentation/product/model/media.dart';
import 'package:primzee/utils/photo_points.dart';

/// How a photo of somebody stands on a card: the point [at] of it on the eye line, [width] times as wide as the card.
/// Her right pupil lies [pupil] from there (the left one as far on the other side), in shares of
/// the card's width.
typedef CardPlace = ({Offset at, double width, Offset pupil});

/// The website's place() (ProductCard.tsx): the eyes of every photo at one size on the one line, [line] from the card's
/// top in shares of its width, and no edge of the photo in view. Null for what isn't somebody's face or eye.
CardPlace? cardPlace(Media photo, String kind, double line) {
  if (photo.role == 'eye_closeup') {
    final (:at, :r, flip: _) = PhotoPoints.irisOf(photo.url);
    final width = max(.257 / r, (1.01 - line) / (1 - at.dy)); // down to the card's foot
    return (at: at, width: width, pupil: Offset.zero);
  }
  if (photo.role != 'model') return null;
  // Where the eyes are in a photo nobody measured yet.
  final (:left, :right, :most) =
      PhotoPoints.pupilsOf(photo.url) ??
      (left: const Offset(.38, .33), right: const Offset(.63, .33), most: double.infinity);
  final glasses = kind == 'glasses', tall = glasses ? .914 : 1.0; // their portraits are a little wider than high
  final eyes = (left + right) / 2, apart = right.dx - left.dx;
  final wanted = switch (kind) {
    'glasses' => .33,
    'lashes' => .42,
    _ => .38,
  };
  final width = [
    min(wanted / apart, most),
    .505 / min(eyes.dx, 1 - eyes.dx), // as wide as the card
    line / (eyes.dy * tall), // and never a gap above her head
  ].reduce(max);
  // A frame sits a little below the pupils: its middle on the line, as in its own photo.
  final at = eyes.translate(0, glasses ? .12 * apart / tall : 0);
  return (at: at, width: width, pupil: Offset((right.dx - eyes.dx) * width, (right.dy - at.dy) * width * tall));
}
