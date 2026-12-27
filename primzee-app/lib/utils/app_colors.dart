import 'package:flutter/material.dart';

/// Every colour in the app, by day and at night (Account › Appearance: light, dark, or as the phone is).
///
/// Night (owner, 2026-11-30): frosted glass, no white sheets, the website's plum, and black, white and plum each in
/// balance. Neutral black pages with the website's plum glow only at the top, frosted glass panels, white words and
/// white buttons; plum is the brand's note: the italic words and eyebrows in the website's pale plum, the Try on
/// disc, the gift card, badges, focus. The chosen option and the active tab are white.
///
/// Day (owner, 2026-12-06): the shopper website's own light colours: white pages, soft grey panels, near-black words
/// and black pill buttons, its deep plum for eyebrows, italics and focus. The dark bands (the hero, the offer, the
/// try-on) stay dark, as on the website. Widgets read these through `context.colors`.
@immutable
class AppColors extends ThemeExtension<AppColors> {
  const AppColors._(this.isDay);

  static const night = AppColors._(false);
  static const day = AppColors._(true);

  final bool isDay;

  Brightness get brightness => isDay ? Brightness.light : Brightness.dark;

  /// The page itself, solid (so a page never shows the one under it).
  Color get background => isDay ? const Color(0xFFFFFFFF) : const Color(0xFF0B0B0C);

  /// Raised and solid: sheets, menus, dialogs.
  Color get raised => isDay ? const Color(0xFFFFFFFF) : const Color(0xFF171618);

  /// Glass panels inside a page (cards, rows, fields, chips): the glow behind shows through.
  Color get surface => isDay ? const Color(0x0B0E0E0F) : const Color(0x0FFFFFFF); // the website's #F4F3F3 / 6%

  /// What is typed in or chosen from (fields, choices, chips): white by day, as on the website; glass at night.
  Color get field => isDay ? background : surface;

  /// Floating glass (bars, sheets, buttons on photos): words stay readable on any photo.
  Color get glass => isDay ? const Color(0xD9FFFFFF) : const Color(0xD60B0B0C); // 85% white / 84% black
  Color get glassEdge => isDay ? const Color(0x1A0E0E0F) : const Color(0x24FFFFFF); // 10% / 14%

  Color get text => isDay ? const Color(0xFF0E0E0F) : const Color(0xFFFFFFFF);
  Color get textSecondary => isDay ? const Color(0xB80E0E0F) : const Color(0xC7FFFFFF); // 72% / 78%
  Color get muted => isDay ? const Color(0xFF69666B) : const Color(0xFFA3A0A6); // the website's quiet grey: 5.6:1, 7:1
  Color get line => isDay ? const Color(0x1A0E0E0F) : const Color(0x1AFFFFFF); // 10%
  Color get line2 => isDay ? const Color(0x330E0E0F) : const Color(0x38FFFFFF); // 20% / 22%, control borders
  Color get hover => isDay ? const Color(0x0F0E0E0F) : const Color(0x14FFFFFF); // 6% / 8%, pressed states

  /// The light plate a frame or a lash strip stands on (PlatePhoto), from its middle out: the website's by day, dimmed at
  /// night so it doesn't glare.
  List<Color> get plate => isDay
      ? const [Color(0xFFFFFFFF), Color(0xFFF4F2F4), Color(0xFFEEEBEF)]
      : const [Color(0xFFE6E1E5), Color(0xFFDAD4D9), Color(0xFFCCC5CB)];

  /// The pale plum a large frame lies on in Home (Spread): the website's by day, dimmed at night.
  Color get spread => isDay ? const Color(0xFFEDE3EA) : const Color(0xFFDDD3DA);

  /// The brand plum, for fills: the Try on disc, the order and gift card marks.
  Color get plum => const Color(0xFF5A2D4E);

  /// Plum glowing from a corner: the Try on disc, the Club card, the gift card.
  static const plumGlow = [Color(0xFF8C4C7C), Color(0xFF5A2D4E), Color(0xFF2A1426)];

  /// Eyebrows, the italic words in headings, icons in rows, focus rings: the website's deep plum on white (9:1),
  /// its pale plum on the night.
  Color get accent => isDay ? const Color(0xFF6E3462) : const Color(0xFFE2C3D9);
  Color get cta => isDay ? const Color(0xFF0E0E0F) : const Color(0xFFFFFFFF);
  Color get onCta => isDay ? const Color(0xFFFFFFFF) : const Color(0xFF0B0B0C);

  /// The dark bands (hero, offer, try-on), dark by day too: background, words, italic accent, quiet words, lines.
  Color get band => const Color(0xFF0A0A0B);
  Color get onBand => const Color(0xFFFFFFFF);
  Color get bandText => const Color(0xBDFFFFFF); // 74%
  Color get bandAccent => const Color(0xFFE2C3D9);
  Color get bandMuted => const Color(0xFFA3A0A6);
  Color get bandLine => const Color(0x3DFFFFFF); // 24%
  Color get error => isDay ? const Color(0xFFB3261E) : const Color(0xFFFF9A8F);
  Color get success => isDay ? const Color(0xFF1E7D3A) : const Color(0xFF8FD6A3);

  /// The sale tag's fill (white words on it), the website's sale plum.
  Color get sale => const Color(0xFF8E2C6B);

  /// A sale price as words: the sale plum by day (7.6:1), lifted so it reads at night (8:1).
  Color get saleText => isDay ? const Color(0xFF8E2C6B) : const Color(0xFFEE9BCB);

  @override
  AppColors copyWith() => this;

  /// Switching appearance cross-fades the theme: the palette changes halfway (two fixed palettes, nothing between).
  @override
  AppColors lerp(AppColors? other, double t) => t < .5 ? this : (other ?? this);
}
