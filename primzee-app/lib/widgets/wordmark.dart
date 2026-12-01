import 'package:flutter/material.dart';

import 'package:primzee/utils/app_theme.dart';

/// PRIMZEE set as the website's logo: Playfair capitals, widely spaced.
class Wordmark extends StatelessWidget {
  const Wordmark({super.key, this.color});

  /// White over a photo; the text colour otherwise.
  final Color? color;

  @override
  Widget build(BuildContext context) => Semantics(
    label: 'PRIMZEE',
    header: true,
    excludeSemantics: true,
    child: Padding(
      padding: const EdgeInsetsDirectional.only(start: 5),
      child: Text(
        'PRIMZEE',
        style: context.text.headlineSmall.copyWith(fontSize: 22, letterSpacing: 5, height: 1, color: color),
      ),
    ),
  );
}
