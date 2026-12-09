import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/check_painter.dart';

/// The moment a payment lands: a plum disc like a lens on its glow, its outer ring settling in, then a white tick
/// drawn across it, and one soft haptic as it completes. With Reduce Motion on it's simply there.
class SuccessMark extends StatelessWidget {
  const SuccessMark({super.key, this.size = 112});

  final double size;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, still = MediaQuery.disableAnimationsOf(context);
    return Semantics(
      label: t('common.paymentSuccess'),
      image: true,
      child: TweenAnimationBuilder<double>(
        tween: Tween(begin: still ? 1 : 0, end: 1),
        duration: still ? Duration.zero : const Duration(milliseconds: 900),
        onEnd: HapticFeedback.mediumImpact,
        builder: (context, p, _) {
          // One clock for the whole mark: the disc settles (a gentle spring) in the first half, the tick follows.
          final disc = Curves.easeOutBack.transform(math.min(p / .5, 1));
          final tick = Curves.easeOutCubic.transform(((p - .35) / .55).clamp(0, 1));
          // The mark takes only the disc's room; its glow spills past it, so it lines up with the words beside it.
          return SizedBox.square(
            dimension: size,
            child: Stack(
              clipBehavior: Clip.none,
              alignment: Alignment.center,
              children: [
                Positioned(
                  left: -size * .45,
                  right: -size * .45,
                  top: -size * .45,
                  bottom: -size * .45,
                  child: IgnorePointer(
                    child: Opacity(
                      opacity: math.min(p * 1.6, 1),
                      child: DecoratedBox(
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          gradient: RadialGradient(
                            colors: [
                              c.plum.withValues(alpha: .55),
                              c.plum.withValues(alpha: .12),
                              c.plum.withValues(alpha: 0),
                            ],
                            stops: const [0, .55, 1],
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
                Transform.scale(
                  scale: .82 + .18 * disc,
                  child: Container(
                    width: size,
                    height: size,
                    padding: EdgeInsets.all(size * .1),
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      border: Border.all(color: c.accent.withValues(alpha: .35)), // the lens's rim
                    ),
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        gradient: LinearGradient(
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                          colors: [
                            Color.lerp(c.plum, Colors.white, .12)!,
                            c.plum,
                            Color.lerp(c.plum, c.background, .45)!,
                          ],
                        ),
                        boxShadow: [BoxShadow(color: c.plum.withValues(alpha: .5), blurRadius: size * .3)],
                      ),
                      child: CustomPaint(painter: CheckPainter(tick, c.onBand)),
                    ),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
