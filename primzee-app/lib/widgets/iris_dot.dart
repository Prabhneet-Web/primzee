import 'package:flutter/material.dart';

import 'package:primzee/utils/formatters.dart';

/// A shade as a tiny iris: dark pupil, the colour, a lighter rim. The website's `.iris` and swatch dots.
class IrisDot extends StatelessWidget {
  const IrisDot(this.hex, {super.key, this.size = 16});

  final String hex;
  final double size;

  @override
  Widget build(BuildContext context) {
    final c = hexColor(hex);
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        border: Border.all(color: const Color(0x141A1520)),
        gradient: RadialGradient(
          colors: [const Color(0xFF0B0708), const Color(0xFF0B0708), c, c, Color.lerp(c, Colors.white, .45)!],
          stops: const [0, .18, .22, .58, .66],
        ),
      ),
    );
  }
}
