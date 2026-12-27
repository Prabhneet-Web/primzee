import 'package:flutter/material.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/eye_clipper.dart';

/// The heart on a card: it fills from its middle when she saves the shade.
class WishHeart extends StatelessWidget {
  const WishHeart({super.key, required this.saved});

  final bool saved;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return TweenAnimationBuilder<double>(
      tween: Tween(end: saved ? 1 : 0),
      duration: AppMotion.of(context, const Duration(milliseconds: 340)),
      curve: AppMotion.open,
      builder: (_, full, _) => Stack(
        children: [
          Icon(AppIcons.heart, size: 20, color: saved ? c.saleText : c.text),
          if (full > 0)
            ClipPath(
              clipper: EyeClipper.circle(full, at: const Offset(.5, .52), to: .75),
              child: Icon(AppIcons.heartFill, size: 20, color: c.saleText),
            ),
        ],
      ),
    );
  }
}
