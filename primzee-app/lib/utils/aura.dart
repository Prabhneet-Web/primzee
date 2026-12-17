import 'package:flutter/painting.dart';

import 'package:primzee/utils/formatters.dart';

/// The "aura": a soft glow of the shade's own colour behind a product, brightest in the middle, fading into the
/// night's raised plum-black, or by day [day] into the website's warm card beige.
BoxDecoration aura(String hex, {BorderRadiusGeometry? radius, Color? border, bool day = false}) {
  final c = hexColor(hex), edge = day ? const Color(0xFFEFE6DF) : const Color(0xFF1E121B);
  return BoxDecoration(
    borderRadius: radius,
    border: border == null ? null : Border.all(color: border),
    gradient: RadialGradient(
      center: const Alignment(0, -.2),
      radius: .9,
      colors: [Color.lerp(c, const Color(0xFFFFFFFF), .12)!, Color.lerp(c, edge, .62)!, edge],
      stops: const [0, .56, 1],
    ),
  );
}
