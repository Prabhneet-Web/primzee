import 'package:flutter/material.dart';

import 'package:primzee/utils/photo_points.dart';
import 'package:primzee/widgets/placed_photo.dart';

/// Somebody wearing what a shop page shows, at the end of its band: the same eyes, frame or lashes at one size on one
/// line, whoever it is.
class ShopPerson extends StatelessWidget {
  const ShopPerson(this.url, this.kind, {super.key});

  final String url, kind;

  /// The line of the eyes, from the band's top: frames reach further down than eyes do.
  static double lineOf(String kind) => kind == 'glasses' ? .42 : .46;

  PlacedPhoto get _photo => PhotoPoints.pupilsOf(url) == null
      // Where the eyes are in a photo nobody measured yet.
      ? PlacedPhoto(url, at: const Offset(.505, .33), width: 1.5, to: Offset(.5, lineOf(kind)))
      : PlacedPhoto.face(
          url,
          span: switch (kind) {
            'glasses' => .26,
            'lashes' => .34,
            _ => .38,
          },
          to: Offset(.5, lineOf(kind)),
        );

  /// Fetches it, so that it's there when the lids open.
  Future<void> ahead(BuildContext context, double box) => _photo.ahead(context, box);

  @override
  Widget build(BuildContext context) => _photo;
}
