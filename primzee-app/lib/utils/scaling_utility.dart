import 'dart:math';

import 'package:flutter/material.dart';
import 'package:get/get.dart';

/// Scales design-time values (drawn against a 360×640 phone) to the running device, as in GymSensei. Registered
/// once as a permanent GetX singleton in `main`, and refreshed on every root build by `PrimzeeApp`.
class ScalingUtility {
  static const Size _designPhone = Size(360, 640);

  /// Spacing and type stop growing here: wider than any phone, so a tablet shows the phone layout, not a magnified one.
  static const _maxWidth = 450.0;

  Size _size = _designPhone;

  void setCurrentDeviceSize(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final width = min(size.width, _maxWidth);
    _size = Size(width, min(_designPhone.height / _designPhone.width * width, size.height));
  }

  double get _widthRatio => _size.width / _designPhone.width;

  /// Type keeps the website's sizes on every phone (owner, 2026-11-30: the app's type read "very big" when it grew
  /// with wider phones); only a phone narrower than the design shrinks it a little, never under 88%.
  double get _fontRatio => min(1, max(0.88, 1 + (_widthRatio - 1) / 4));

  /// The system text size at half strength above 100%: 130% reads as 115%, so big text stays readable without
  /// crowding a small phone.
  static TextScaler soften(TextScaler system) {
    final s = system.scale(14) / 14;
    return TextScaler.linear(s > 1 ? 1 + (s - 1) / 2 : s);
  }

  double getScaledFont(num value) => _fontRatio * value;
}

ScalingUtility get scale => Get.find<ScalingUtility>();

/// Shorthand for the scaler: `14.sp`.
extension ScaledNum on num {
  double get sp => scale.getScaledFont(this);
}
