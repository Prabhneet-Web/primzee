import 'package:flutter/material.dart';

/// The theme's type scale with every style present (AppTheme sets all 15),
/// so screens never need `!`.
extension type const AppText(TextTheme _t) {
  TextStyle get displayLarge => _t.displayLarge ?? const TextStyle();
  TextStyle get displayMedium => _t.displayMedium ?? const TextStyle();
  TextStyle get displaySmall => _t.displaySmall ?? const TextStyle();
  TextStyle get headlineLarge => _t.headlineLarge ?? const TextStyle();
  TextStyle get headlineMedium => _t.headlineMedium ?? const TextStyle();
  TextStyle get headlineSmall => _t.headlineSmall ?? const TextStyle();
  TextStyle get titleLarge => _t.titleLarge ?? const TextStyle();
  TextStyle get titleMedium => _t.titleMedium ?? const TextStyle();
  TextStyle get titleSmall => _t.titleSmall ?? const TextStyle();
  TextStyle get bodyLarge => _t.bodyLarge ?? const TextStyle();
  TextStyle get bodyMedium => _t.bodyMedium ?? const TextStyle();
  TextStyle get bodySmall => _t.bodySmall ?? const TextStyle();
  TextStyle get labelLarge => _t.labelLarge ?? const TextStyle();
  TextStyle get labelMedium => _t.labelMedium ?? const TextStyle();
  TextStyle get labelSmall => _t.labelSmall ?? const TextStyle();
}
