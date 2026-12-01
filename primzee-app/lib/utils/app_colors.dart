import 'package:flutter/material.dart';

/// Every colour in the app: the shopper website's noir, white and plum, at night (owner, 2026-11-30: frosted glass,
/// no white sheets, the website's plum, and black, white and plum each in balance). Neutral black pages with the
/// website's plum glow only at the top, frosted glass panels, white words and white buttons; plum is the brand's
/// note: the italic words and eyebrows in the website's pale plum, the Try on disc, the gift card, badges, focus.
/// The chosen option and the active tab are white. Widgets read these through `context.colors`.
@immutable
class AppColors extends ThemeExtension<AppColors> {
  const AppColors._();

  static const night = AppColors._();

  /// The page itself, solid (so a page never shows the one under it).
  Color get background => const Color(0xFF0B0B0C);

  /// Raised and solid: sheets, menus, dialogs.
  Color get raised => const Color(0xFF171618);

  /// Glass panels inside a page (cards, rows, fields, chips): the glow behind shows through.
  Color get surface => const Color(0x0FFFFFFF); // 6%

  /// Floating glass (bars, sheets, buttons on photos): tinted black so words stay readable on any photo.
  Color get glass => const Color(0xB80B0B0C); // 72%
  Color get glassEdge => const Color(0x24FFFFFF); // 14%: the light catching the glass's edge

  Color get text => const Color(0xFFFFFFFF);
  Color get textSecondary => const Color(0xC7FFFFFF); // 78%
  Color get muted => const Color(0xFFA3A0A6); // the website's quiet grey on its dark bands, 7:1 here
  Color get line => const Color(0x1AFFFFFF); // 10%
  Color get line2 => const Color(0x38FFFFFF); // 22%, control borders
  Color get hover => const Color(0x14FFFFFF); // 8%, pressed states

  /// The brand plum, for fills: the Try on disc, the order and gift card marks.
  Color get plum => const Color(0xFF5A2D4E);

  /// The website's pale plum on its dark bands: eyebrows, the italic words in headings, icons in rows, focus rings.
  Color get accent => const Color(0xFFE2C3D9);
  Color get cta => const Color(0xFFFFFFFF);
  Color get onCta => const Color(0xFF0B0B0C);

  /// The dark bands (hero, offer): background, words, italic accent, quiet words and lines on them.
  Color get band => const Color(0xFF0A0A0B);
  Color get onBand => const Color(0xFFFFFFFF);
  Color get bandText => const Color(0xBDFFFFFF); // 74%
  Color get bandAccent => const Color(0xFFE2C3D9);
  Color get bandMuted => const Color(0xFFA3A0A6);
  Color get bandLine => const Color(0x3DFFFFFF); // 24%
  Color get error => const Color(0xFFFF9A8F);
  Color get success => const Color(0xFF8FD6A3);

  /// The sale tag's fill (white words on it), the website's sale plum.
  Color get sale => const Color(0xFF8E2C6B);

  /// A sale price as words on the night: the same plum lifted so it reads (8:1; the fill's plum is 2.3:1 on black).
  Color get saleText => const Color(0xFFEE9BCB);

  @override
  AppColors copyWith() => this;

  @override
  AppColors lerp(AppColors? other, double t) => this; // one palette: nothing to blend
}
