import 'dart:math';

import 'package:flutter/material.dart';

import 'package:primzee/presentation/home/model/hero_look.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/photo_points.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/placed_photo.dart';

/// The opening's measures on this phone (the website's .hero on a phone): how high the picture is, so that the rest of
/// the opening fits over the tab bar, and how large the eye in its middle.
class HeroSize {
  HeroSize.of(BuildContext context)
    : this._(MediaQuery.of(context), MediaQueryData.fromView(View.of(context)).viewPadding.bottom);
  HeroSize._(MediaQueryData phone, double home)
    : wide = phone.size.width,
      tall = max(
        240,
        [
          phone.size.width * .9,
          348.0,
          // The page starts under the top bar: 28 the announcement strip, 257 what stands under the picture, 62 the
          // tab bar and [home] the phone's own bar under it (the page's padding also counts the raised Try on and the
          // compare tray, which comes and goes).
          phone.size.height - phone.padding.top - 28 - 257 - 62 - home,
        ].reduce(min),
      );

  final double wide, tall;

  /// The iris, from its middle to its edge.
  double get iris => [wide * .26, 104.0, tall * .29].reduce(min);

  /// How wide the photo is: beside it the band shows, on a tablet.
  double get photo => min(wide, iris * 5.2);

  /// Half the way between the pupils of somebody wearing it.
  double get pupils => iris * .68;

  double get type => min(wide * .15, 62);

  static const inset = AppSpace.screen;

  PlacedPhoto eye(String url) => PlacedPhoto.iris(url, radius: iris / photo);

  /// Only its iris, in a square of its own with room for a soft edge ([lens] wide): the lids and the skin stay.
  double get lens => iris * 2.36;
  PlacedPhoto lensOf(String url) => PlacedPhoto.iris(url, radius: 1 / 2.36);

  double faceWidth(String url) => pupils / faceOf(url).r;

  /// Somebody's eyes, as shares of her photo: the middle between the pupils, half the way between them, the right one
  /// (whose close-up comes before her) and how her head leans. A face nobody measured: the usual places.
  static ({Offset at, double r, Offset pupil, double tilt}) faceOf(String url) {
    final eyes = PhotoPoints.pupilsOf(url);
    final left = eyes?.left ?? const Offset(.42, .33), right = eyes?.right ?? const Offset(.64, .33);
    return (at: (left + right) / 2, r: (right.dx - left.dx) / 2, pupil: right, tilt: (right - left).direction);
  }

  /// Fetches a look's picture. False: it didn't come.
  Future<bool> ahead(BuildContext context, HeroLook look, {required bool worn}) => look.eye.isEmpty || worn
      ? NetImage.ahead(context, look.face, faceWidth(look.face))
      : eye(look.eye).ahead(context, photo);
}
