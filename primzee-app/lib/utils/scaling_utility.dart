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

  double get _heightRatio => _size.height / _designPhone.height;

  /// Type keeps the website's sizes on every phone (owner, 2026-11-30: the app's type read "very big" when it grew
  /// with wider phones); only a phone narrower than the design shrinks it a little, never under 88%.
  double get _fontRatio => min(1, max(0.88, 1 + (_widthRatio - 1) / 4));

  /// The system text size at half strength above 100%: 130% reads as 115%, so big text stays readable without
  /// crowding a small phone.
  static TextScaler soften(TextScaler system) {
    final s = system.scale(14) / 14;
    return TextScaler.linear(s > 1 ? 1 + (s - 1) / 2 : s);
  }

  double getScaledWidth(num value) => (_widthRatio * value).ceilToDouble();

  double getScaledHeight(num value) => (_heightRatio * value).ceilToDouble();

  double getScaledFont(num value) => _fontRatio * value;

  EdgeInsetsDirectional getPadding({
    double? all,
    double? start,
    double? top,
    double? end,
    double? bottom,
    double? horizontal,
    double? vertical,
  }) {
    // Most specific wins per side. Start and end follow the language: Arabic mirrors them.
    return EdgeInsetsDirectional.only(
      start: getScaledWidth(start ?? horizontal ?? all ?? 0),
      top: getScaledHeight(top ?? vertical ?? all ?? 0),
      end: getScaledWidth(end ?? horizontal ?? all ?? 0),
      bottom: getScaledHeight(bottom ?? vertical ?? all ?? 0),
    );
  }
}

ScalingUtility get scale => Get.find<ScalingUtility>();

/// Shorthand for the scaler: `16.w`, `24.h`, `14.sp`.
extension ScaledNum on num {
  double get w => scale.getScaledWidth(this);
  double get h => scale.getScaledHeight(this);
  double get sp => scale.getScaledFont(this);
}
