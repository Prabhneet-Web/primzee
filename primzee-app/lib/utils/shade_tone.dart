import 'dart:math';

import 'package:flutter/painting.dart';

import 'package:primzee/utils/app_colors.dart';
import 'package:primzee/utils/formatters.dart';

/// A shade's own colour as ink (its name, the ring round it, the ruler's needle): darkened by day, lightened at night,
/// until it reads on the page.
Color toneOf(String hex, AppColors c) {
  final shade = HSLColor.fromColor(hexColor(hex));
  return shade.withLightness(c.isDay ? min(shade.lightness, .36) : max(shade.lightness, .72)).toColor();
}
