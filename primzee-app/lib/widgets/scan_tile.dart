import 'package:flutter/material.dart';

import 'package:primzee/presentation/home/model/hero_look.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/placed_photo.dart';

/// Her eyes in one shade, under the try-on band's photo: a white line grows over the one that shows more.
class ScanTile extends StatelessWidget {
  const ScanTile(this.shade, {super.key, required this.longest, required this.chosen, required this.onTap});

  final HeroLook shade;

  /// How many letters the longest word under these tiles has.
  final int longest;
  final bool chosen;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      button: true,
      selected: chosen,
      child: InkWell(
        onTap: onTap,
        child: Column(
          children: [
            AspectRatio(
              aspectRatio: 1.5,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  PlacedPhoto.face(shade.face, span: .52, to: const Offset(.5, .52)),
                  Align(
                    alignment: Alignment.topCenter,
                    child: TweenAnimationBuilder<double>(
                      tween: Tween(end: chosen ? 1 : 0),
                      duration: AppMotion.of(context, const Duration(milliseconds: 300)),
                      curve: AppMotion.open,
                      builder: (_, grown, line) => Transform.scale(scaleX: grown, child: line),
                      child: ColoredBox(
                        color: c.onBand,
                        child: const SizedBox(width: double.infinity, height: 4),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(2, AppSpace.sm, 2, AppSpace.xs),
              child: LayoutBuilder(
                // As large as the longest word of them all has room for, at about 7 a letter: no word breaks in two.
                builder: (_, box) => MediaQuery.withClampedTextScaling(
                  maxScaleFactor: box.maxWidth / 7 / longest,
                  child: Text(
                    shade.name,
                    textAlign: TextAlign.center,
                    style: context.text.labelMedium.copyWith(
                      fontSize: 12,
                      fontWeight: chosen ? FontWeight.w600 : FontWeight.w500,
                      color: chosen ? c.onBand : c.onBand.withValues(alpha: .8),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
