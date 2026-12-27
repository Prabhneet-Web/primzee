import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/skeleton_controller.dart';

/// What a page looks like while it loads: its own layout in grey ([child], built of SkeletonBox), so nothing jumps when
/// the answer comes. It fades in after a quarter of a second, so a fast answer never flashes, and a light sweeps over
/// it. Screen readers hear "Loading…" once.
class Skeleton extends StatelessWidget {
  const Skeleton({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, direction = Directionality.of(context);
    return Semantics(
      label: t('shop.loading'),
      liveRegion: true,
      child: ExcludeSemantics(
        child: TweenAnimationBuilder<double>(
          tween: Tween(begin: 0, end: 1),
          duration: AppMotion.of(context, const Duration(milliseconds: 450)),
          curve: const Interval(.55, 1),
          builder: (_, seen, page) => Opacity(opacity: seen, child: page),
          child: GetBuilder<SkeletonController>(
            init: SkeletonController(still: MediaQuery.disableAnimationsOf(context)),
            global: false,
            dispose: (state) => state.controller?.onDelete(),
            builder: (light) => AnimatedBuilder(
              animation: light.sweep,
              child: child,
              builder: (_, page) => ShaderMask(
                blendMode: BlendMode.srcIn,
                shaderCallback: (box) => LinearGradient(
                  begin: AlignmentDirectional(-3 + 4 * light.sweep.value, 0),
                  end: AlignmentDirectional(-1 + 4 * light.sweep.value, 0),
                  colors: [c.surface, c.line, c.surface],
                ).createShader(box, textDirection: direction),
                child: page,
              ),
            ),
          ),
        ),
      ),
    );
  }
}
