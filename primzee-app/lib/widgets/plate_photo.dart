import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/photo_points.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/placed_photo.dart';

/// A frame or a lash strip, whole, on its light plate: [span] of the box's width, its middle at [to]. Its photos are
/// black on white, so the plate is multiplied over them and no edge of the photo shows. By day the website's plate, at
/// night a dimmed one (black frames can't be seen on black): give it the photo's own area only, never a whole card.
class PlatePhoto extends StatelessWidget {
  const PlatePhoto(
    this.url, {
    super.key,
    this.span = .78,
    this.to = const Offset(.5, .5),
    this.strip = false,
    this.plate,
    this.label,
  });

  final String url;

  /// The website's: .78 a frame on a card, .66 a lash there, .74 on a product page, .84 in a circle.
  final double span;
  final Offset to;

  /// A lash strip: a little lighter, so the grey its photo cuts off turns white. No hair is lost.
  final bool strip;
  final String? label;

  /// Its colours where the usual plate would be lost: plain white on a grey card.
  final List<Color>? plate;

  static const lighter = ColorFilter.matrix([1.2, 0, 0, 0, 0, 0, 1.2, 0, 0, 0, 0, 0, 1.2, 0, 0, 0, 0, 0, 1, 0]);

  @override
  Widget build(BuildContext context) {
    final item = PhotoPoints.itemOf(url);
    final photo = item == null
        // Nobody measured it: the whole photo, with air around it.
        ? FractionallySizedBox(
            widthFactor: .84,
            heightFactor: .84,
            child: NetImage(url, fit: BoxFit.contain, label: label),
          )
        : PlacedPhoto(url, at: item.at, width: span / item.w, to: to, cover: false, label: label);
    return ShaderMask(
      // On white, modulate is multiply; a real multiply was drawn past the card's round corners on an iPhone.
      blendMode: BlendMode.modulate,
      shaderCallback: (box) => RadialGradient(
        center: Alignment(to.dx * 2 - 1, to.dy * 2 - 1),
        radius: .9,
        colors: plate ?? context.colors.plate,
        stops: const [0, .7, 1],
      ).createShader(box),
      child: ColoredBox(
        color: Colors.white,
        child: SizedBox.expand(
          child: strip ? ColorFiltered(colorFilter: lighter, child: photo) : photo,
        ),
      ),
    );
  }
}
