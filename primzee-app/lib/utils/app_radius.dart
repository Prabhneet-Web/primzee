import 'package:flutter/painting.dart';

/// The shop's corners: fields 12, panels 20, cards 24, controls fully round, and the "leaf"
/// (two round corners, two tight; the same two in Arabic) the website gives its photos.
abstract final class AppRadius {
  static const sm = 10.0;
  static const field = 12.0;
  static const md = 16.0;
  static const panel = 20.0;
  static const lg = 24.0;
  static const pill = 999.0;

  static const leaf = BorderRadius.only(
    topLeft: Radius.circular(44),
    topRight: Radius.circular(12),
    bottomRight: Radius.circular(44),
    bottomLeft: Radius.circular(12),
  );
}
