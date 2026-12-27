import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/utils/app_motion.dart';

/// What was picked, as a small [circle], goes from the button at [from] in an arc to the Bag tab, which gives a little
/// as it lands (the website's flyToBag). Nothing flies where the tab bar can't be seen, or with less motion asked for.
Future<void> flyToBag(BuildContext from, Widget circle) async {
  final tab = MainNavigationController.to.bagTab.currentContext;
  if (!from.mounted || tab == null || !(ModalRoute.of(from)?.isFirst ?? false)) return;
  final time = AppMotion.of(from, const Duration(milliseconds: 580));
  if (time == Duration.zero) return;
  Offset middle(BuildContext of) {
    final box = of.findRenderObject()! as RenderBox;
    return box.localToGlobal(box.size.center(Offset.zero));
  }

  final a = middle(from), b = middle(tab);
  // Across by one curve, up a little and then down by others: together they make the arc.
  final across = Tween(begin: a.dx, end: b.dx).chain(CurveTween(curve: const Cubic(.5, 0, .6, 1)));
  final down = TweenSequence([
    TweenSequenceItem(
      tween: Tween(begin: a.dy, end: a.dy - 24).chain(CurveTween(curve: Curves.easeOut)),
      weight: 26,
    ),
    TweenSequenceItem(
      tween: Tween(begin: a.dy - 24, end: b.dy).chain(CurveTween(curve: const Cubic(.5, 0, .7, .9))),
      weight: 74,
    ),
  ]);
  final size = TweenSequence([
    TweenSequenceItem(tween: Tween(begin: .3, end: 1.0).chain(CurveTween(curve: Curves.easeOut)), weight: 26),
    TweenSequenceItem(
      tween: Tween(begin: 1.0, end: .4).chain(CurveTween(curve: const Cubic(.5, 0, .7, .9))),
      weight: 74,
    ),
  ]);
  final entry = OverlayEntry(
    builder: (_) => IgnorePointer(
      child: ExcludeSemantics(
        child: Align(
          alignment: Alignment.topLeft,
          child: TweenAnimationBuilder<double>(
            tween: Tween(begin: 0, end: 1),
            duration: time,
            builder: (_, t, circle) => Transform.translate(
              offset: Offset(across.transform(t), down.transform(t)),
              child: FractionalTranslation(
                translation: const Offset(-.5, -.5),
                child: Transform.scale(scale: size.transform(t), child: circle),
              ),
            ),
            child: circle,
          ),
        ),
      ),
    ),
  );
  Overlay.of(from, rootOverlay: true).insert(entry);
  await Future<void>.delayed(time);
  entry.remove();
  unawaited(HapticFeedback.lightImpact());
}
