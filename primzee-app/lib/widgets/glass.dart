import 'dart:ui' show ImageFilter;

import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';

/// Frosted glass for what floats over the page (the tab bar, a scrolled top bar, the buy bar, sheets, buttons on a
/// photo): what's behind shows through, blurred and tinted dark so words stay readable on any photo, with a light
/// edge. With the phone's high-contrast setting on it turns solid. One per floating thing, never inside a list:
/// a blur redraws what's behind it on every frame.
class Glass extends StatelessWidget {
  const Glass({super.key, required this.child, this.shape = const RoundedRectangleBorder(), this.tint});

  final Widget child;

  /// Its outline: rounded, a circle, or a `Border` (a bar: only its top edge catches the light).
  final ShapeBorder shape;

  /// Darker for a sheet that holds a form, lighter over a photo.
  final Color? tint;

  @override
  Widget build(BuildContext context) {
    final c = context.colors, solid = MediaQuery.highContrastOf(context);
    final edged = switch (shape) {
      final OutlinedBorder s => s.copyWith(side: BorderSide(color: c.glassEdge)),
      final other => other,
    };
    // A see-through Material over the tint: rows and buttons on the glass draw their press ripple on it (under the
    // tint they would be hidden).
    final pane = DecoratedBox(
      decoration: ShapeDecoration(color: solid ? c.raised : (tint ?? c.glass), shape: edged),
      child: Material(type: MaterialType.transparency, child: child),
    );
    if (solid) return pane;
    return ClipPath(
      clipper: ShapeBorderClipper(shape: shape, textDirection: Directionality.of(context)),
      child: BackdropFilter(filter: ImageFilter.blur(sigmaX: 20, sigmaY: 20), child: pane),
    );
  }
}
