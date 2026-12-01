import 'package:flutter/widgets.dart';

/// The icons the app uses, from Phosphor (the website's icon set): Light for everyday, Fill for a chosen tab or a
/// saved heart. The fonts ship in assets/fonts (MIT licence). Arrows turn round in Arabic on their own.
abstract final class AppIcons {
  static const _light = 'PhosphorLight', _fill = 'PhosphorFill';

  static const house = IconData(0xe2c2, fontFamily: _light);
  static const houseFill = IconData(0xe2c2, fontFamily: _fill);
  static const squaresFour = IconData(0xe464, fontFamily: _light);
  static const squaresFourFill = IconData(0xe464, fontFamily: _fill);
  static const camera = IconData(0xe10e, fontFamily: _light);
  static const cameraFill = IconData(0xe10e, fontFamily: _fill);
  static const handbag = IconData(0xe29c, fontFamily: _light);
  static const handbagFill = IconData(0xe29c, fontFamily: _fill);
  static const user = IconData(0xe4c2, fontFamily: _light);
  static const userFill = IconData(0xe4c2, fontFamily: _fill);
  static const heart = IconData(0xe2a8, fontFamily: _light);
  static const heartFill = IconData(0xe2a8, fontFamily: _fill);
  static const magnifyingGlass = IconData(0xe30c, fontFamily: _light);
  static const arrowForward = IconData(0xe06c, fontFamily: _light, matchTextDirection: true);
  static const arrowsLeftRight = IconData(0xe0a0, fontFamily: _light);
  static const checkCircle = IconData(0xe184, fontFamily: _light);
  static const minus = IconData(0xe32a, fontFamily: _light);
  static const plus = IconData(0xe3d4, fontFamily: _light);
  static const truck = IconData(0xe4b4, fontFamily: _light);
  static const shieldCheck = IconData(0xe40c, fontFamily: _light);
  static const slidersHorizontal = IconData(0xe434, fontFamily: _light);
  static const caretDown = IconData(0xe136, fontFamily: _light);
  static const lightning = IconData(0xe2de, fontFamily: _light);
  static const x = IconData(0xe4f6, fontFamily: _light);
  static const eye = IconData(0xe220, fontFamily: _light);
  static const eyeFill = IconData(0xe220, fontFamily: _fill);
  static const globe = IconData(0xe288, fontFamily: _light);
  static const back = IconData(0xe138, fontFamily: _light, matchTextDirection: true);
  static const chevron = IconData(0xe13a, fontFamily: _light, matchTextDirection: true);
  static const check = IconData(0xe182, fontFamily: _light);
  static const box = IconData(0xe390, fontFamily: _light);
  static const mapPin = IconData(0xe316, fontFamily: _light);
  static const wallet = IconData(0xe68a, fontFamily: _light);
  static const star = IconData(0xe46a, fontFamily: _light);
  static const starFill = IconData(0xe46a, fontFamily: _fill);
  static const gift = IconData(0xe276, fontFamily: _light);
  static const question = IconData(0xe3e8, fontFamily: _light);
  static const receipt = IconData(0xe3ec, fontFamily: _light);
  static const bell = IconData(0xe0ce, fontFamily: _light);
  static const repeat = IconData(0xe094, fontFamily: _light);
  static const signOut = IconData(0xe42a, fontFamily: _light);
  static const chat = IconData(0xe168, fontFamily: _light);
  static const idCard = IconData(0xe2c8, fontFamily: _light);
  static const info = IconData(0xe2ce, fontFamily: _light);
  static const phone = IconData(0xe3b8, fontFamily: _light);
  static const envelope = IconData(0xe218, fontFamily: _light);
  static const lock = IconData(0xe308, fontFamily: _light);
  static const calendar = IconData(0xe10a, fontFamily: _light);
  static const clock = IconData(0xe19a, fontFamily: _light);
  static const pencil = IconData(0xe3b4, fontFamily: _light);
  static const trash = IconData(0xe4a6, fontFamily: _light);
  static const sealCheck = IconData(0xe606, fontFamily: _light);
  static const sparkle = IconData(0xe6a2, fontFamily: _light);
  static const copy = IconData(0xe1ca, fontFamily: _light);
  static const share = IconData(0xe408, fontFamily: _light);
  static const crown = IconData(0xe616, fontFamily: _light);
  static const storefront = IconData(0xe470, fontFamily: _light);
  static const tag = IconData(0xe478, fontFamily: _light);
  static const arrowUpRight = IconData(0xe092, fontFamily: _light);
  static const arrowDownLeft = IconData(0xe040, fontFamily: _light);
  static const warning = IconData(0xe4e2, fontFamily: _light);
}
