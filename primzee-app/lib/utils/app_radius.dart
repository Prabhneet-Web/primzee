import 'package:flutter/painting.dart';

/// The shop's corners: fields 12, panels 20, cards 24, feature cards 28, controls fully round, and the "leaf"
/// (two round corners, two tight) the website gives colour photos.
abstract final class AppRadius {
  static const sm = 10.0;
  static const field = 12.0;
  static const md = 16.0;
  static const panel = 20.0;
  static const lg = 24.0;
  static const xl = 28.0;
  static const pill = 999.0;

  static const leaf = BorderRadiusDirectional.only(
    topStart: Radius.circular(44),
    topEnd: Radius.circular(14),
    bottomEnd: Radius.circular(44),
    bottomStart: Radius.circular(14),
  );
}
