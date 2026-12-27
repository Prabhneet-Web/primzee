import 'package:flutter/material.dart';

import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/iris_dot.dart';
import 'package:primzee/widgets/placed_photo.dart';
import 'package:primzee/widgets/plate_photo.dart';

/// A shade as the lens itself: the iris of its own close-up from edge to edge, on its colour until the photo is here
/// (the drawn iris without one). A frame or a lash strip lies whole on its plate instead. The ring closes round the
/// chosen one, [room] past the circle. 30 on a card, 54 on a product page.
class ShadeCircle extends StatelessWidget {
  const ShadeCircle(this.hex, {super.key, this.eye, this.item, this.size = 30, this.chosen = false, this.ring});

  final String hex;

  /// Its eye close-up, or the packshot of a frame or a lash.
  final String? eye, item;
  final double size;
  final bool chosen;

  /// The ring's colour; the text's otherwise.
  final Color? ring;

  double get room => size < 44 ? 3.5 : 4.5;

  @override
  Widget build(BuildContext context) {
    final eye = this.eye ?? '', item = this.item ?? '', time = AppMotion.of(context, const Duration(milliseconds: 340));
    return SizedBox.square(
      dimension: size + 2 * room,
      child: Stack(
        alignment: Alignment.center,
        children: [
          SizedBox.square(
            dimension: size,
            child: item.isNotEmpty
                ? ClipOval(child: PlatePhoto(item, span: .84))
                : eye.isNotEmpty
                ? ClipOval(
                    child: ColoredBox(color: hexColor(hex), child: PlacedPhoto.iris(eye, radius: .56)),
                  )
                : IrisDot(hex, size: size),
          ),
          Positioned.fill(
            child: AnimatedOpacity(
              opacity: chosen ? 1 : 0,
              duration: time,
              child: AnimatedScale(
                scale: chosen ? 1 : 1.2,
                duration: time,
                curve: AppMotion.open,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    border: Border.all(width: 1.5, color: ring ?? context.colors.text),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
