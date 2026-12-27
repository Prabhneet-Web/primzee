import 'dart:math';

import 'package:flutter/material.dart';

import 'package:primzee/presentation/product/model/media.dart';
import 'package:primzee/utils/card_place.dart';
import 'package:primzee/utils/photo_points.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/placed_photo.dart';
import 'package:primzee/widgets/plate_photo.dart';

/// A product's photo on its card: eyes, a frame or a lash on the one line every card shares ([line] from its top, in
/// shares of its width), whatever the photo. [ratio]: the box's width for its height.
class CardPhoto extends StatelessWidget {
  const CardPhoto(
    this.photo, {
    super.key,
    required this.kind,
    required this.line,
    required this.ratio,
    this.small = false,
  });

  final Media photo;
  final String kind;
  final double line, ratio;

  /// The narrowest cards draw a frame or a lash smaller: it lies between two buttons.
  final bool small;

  double get _span => (kind == 'lashes' ? .66 : .78) * (small ? .88 : 1);

  /// Fetches it for a card this wide, so it can be drawn when it shows.
  Future<void> ahead(BuildContext context, double box) {
    final item = PhotoPoints.itemOf(photo.url);
    final wide = cardPlace(photo, kind, line)?.width ?? (item == null ? 1.0 : _span / item.w);
    return NetImage.ahead(context, photo.url, box * max(1, wide));
  }

  @override
  Widget build(BuildContext context) {
    final to = Offset(.5, line * ratio);
    if (cardPlace(photo, kind, line) case final place?) {
      return PlacedPhoto(photo.url, at: place.at, width: place.width, to: to);
    }
    if (photo.role == 'packshot') return PlatePhoto(photo.url, span: _span, to: to, strip: kind == 'lashes');
    return NetImage(photo.url, alignment: const Alignment(0, -.4));
  }
}
