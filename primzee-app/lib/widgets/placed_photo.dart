import 'dart:math';

import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/photo_points.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/photo_place.dart';

/// A photo placed by a point of it, so faces and eyes share one line whatever the crop: the point [at] of the photo
/// lies at [to] of the box, the photo [width] times as wide as the box, or larger where the box would show past its
/// edge. The website's places (.at-eye, .face, .put) and lists (PhotoPoints). It fills the box its parent gives it, and
/// is cut to it. Never mirrored, not in Arabic either.
class PlacedPhoto extends StatelessWidget {
  const PlacedPhoto(
    this.url, {
    super.key,
    required Offset this.at,
    required this.width,
    this.to = const Offset(.5, .5),
    this.cover = true,
    this.label,
  });

  /// An eye close-up, its iris [radius] of the box's width.
  PlacedPhoto.iris(this.url, {super.key, required double radius, this.label})
    : at = PhotoPoints.irisOf(url).at,
      width = radius / PhotoPoints.irisOf(url).r,
      to = const Offset(.5, .5),
      cover = true;

  /// Somebody, by her eyes: [span] of the box's width between the pupils, .28 for a frame she wears and .36 for the
  /// rest ([spanOf]), never so large that the frame's arm is cut. A face nobody measured fills the box as usual.
  PlacedPhoto.face(this.url, {super.key, double span = .36, this.to = const Offset(.5, .42), this.label})
    : at = switch (PhotoPoints.pupilsOf(url)) {
        final p? => (p.left + p.right) / 2,
        null => null,
      },
      width = switch (PhotoPoints.pupilsOf(url)) {
        final p? => min(span / (p.right.dx - p.left.dx), p.most),
        null => 1,
      },
      cover = true;

  static double spanOf(String kind) => kind == 'glasses' ? .28 : .36;

  final String url;
  final Offset? at;
  final Offset to;
  final double width;

  /// False: a product alone, which is never enlarged to fill its box; its ground is the box's own.
  final bool cover;
  final String? label;

  /// Fetches it for a box this wide before it shows. False: it didn't come.
  Future<bool> ahead(BuildContext context, double box) => NetImage.ahead(context, url, box * max(1, width));

  @override
  Widget build(BuildContext context) {
    if (url.isEmpty) return const SizedBox.shrink();
    final at = this.at;
    if (at == null) return NetImage(url, alignment: const Alignment(0, -.4), label: label);
    return ClipRect(
      child: ColoredBox(
        color: cover ? context.colors.surface : Colors.transparent, // until the photo is here
        child: LayoutBuilder(
          builder: (_, box) => PhotoPlace(
            at: at,
            to: to,
            width: width,
            cover: cover,
            child: NetImage.tall(url, width: box.maxWidth * max(1, width), label: label),
          ),
        ),
      ),
    );
  }
}
