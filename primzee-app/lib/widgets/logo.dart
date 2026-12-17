import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';

/// The PRIMZEE logo as the designer supplied it, never retyped: black on the white page by day, white at night.
/// 180 is the brand guide's least width.
class Logo extends StatelessWidget {
  const Logo({super.key, this.onBand = false});

  /// Over a photo or the dark band: white in both themes.
  final bool onBand;

  @override
  Widget build(BuildContext context) => Semantics(
    header: true,
    child: Image.asset(
      'assets/logo/logo_${onBand || !context.colors.isDay ? 'white' : 'black'}.webp',
      width: 180,
      semanticLabel: 'PRIMZEE',
    ),
  );
}
