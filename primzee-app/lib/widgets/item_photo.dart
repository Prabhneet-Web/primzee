import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/lens_art.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/plate_photo.dart';

/// What a line of the bag or of an order is, as a small picture: the lens drawn in its shade, a frame or a lash strip
/// whole, all on the same light plate (the website's ItemPic).
class ItemPhoto extends StatelessWidget {
  const ItemPhoto({
    super.key,
    required this.kind,
    required this.hex,
    required this.image,
    this.label,
    this.size = 84,
    this.round = false,
  });

  final String kind, hex, image;
  final String? label;
  final double size;
  final bool round;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, small = size < 84, lashes = kind == 'lashes';
    // The small one stands on a grey card by day: white, as the website's.
    final plate = small && c.isDay ? List.filled(3, c.background) : c.plate;
    return ClipRRect(
      borderRadius: BorderRadius.circular(round ? size / 2 : (small ? 12 : 16)),
      child: SizedBox.square(
        dimension: size,
        child: switch (kind) {
          'lenses' => DecoratedBox(
            decoration: BoxDecoration(gradient: RadialGradient(radius: .9, colors: plate)),
            child: Padding(
              padding: EdgeInsets.all(size * .11),
              child: LensArt(hex, label: label, solid: true),
            ),
          ),
          'glasses' || 'lashes' when image.isNotEmpty => PlatePhoto(
            image,
            span: lashes ? .68 : .8,
            strip: lashes,
            plate: plate,
            label: label,
          ),
          _ => ColoredBox(
            color: c.surface,
            child: NetImage(image, fit: BoxFit.contain, label: label),
          ),
        },
      ),
    );
  }
}
