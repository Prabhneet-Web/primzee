import 'dart:math' show max;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';
import 'package:get_storage/get_storage.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_colors.dart';
import 'package:primzee/utils/app_fonts.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_text.dart';
import 'package:primzee/utils/scaling_utility.dart';

/// PRIMZEE at night: Playfair Display headings with pale plum italics, Manrope text, white pill buttons, frosted
/// glass fields and chips on the plum-black pages, hairline light edges, no shadows. By day the same, in the
/// website's light colours: black pill buttons and deep plum italics on white.
abstract final class AppTheme {
  /// Arabic drops the letter-spacing: tracking breaks the joins between Arabic letters.
  static ThemeData night({bool arabic = false}) => _build(AppColors.night, arabic);
  static ThemeData day({bool arabic = false}) => _build(AppColors.day, arabic);

  /// Light, dark, or as the phone is (the first time: as the phone is), kept on this phone. The app redraws in it
  /// at once: the app's root reads [mode] inside its Obx.
  static final appearance = RxString(GetStorage().read<String>('appearance') ?? 'system');
  static ThemeMode get mode => switch (appearance.value) {
    'light' => ThemeMode.light,
    'dark' => ThemeMode.dark,
    _ => ThemeMode.system,
  };
  static Future<void> use(String choice) async {
    appearance.value = choice;
    await GetStorage().write('appearance', choice);
  }

  static ThemeData _build(AppColors c, bool arabic) {
    double track(double em, double size) => arabic ? 0 : em * size;
    // An Arabic heading needs taller lines: its letters reach further up and down.
    TextStyle heading(double size, [double height = 1.06]) => TextStyle(
      fontFamily: AppFonts.heading,
      fontFamilyFallback: const [AppFonts.headingArabic],
      fontSize: size.sp,
      fontWeight: FontWeight.w500,
      height: arabic ? max(height, 1.45) : height,
      letterSpacing: track(-.02, size),
      fontFeatures: const [FontFeature.liningFigures()], // Playfair's own figures hang below the line
      color: c.text,
    );
    TextStyle body(double size, [FontWeight weight = FontWeight.w400, double height = 1.55]) => TextStyle(
      fontFamily: AppFonts.body,
      fontFamilyFallback: const [AppFonts.bodyArabic],
      fontSize: size.sp,
      fontWeight: weight,
      height: height,
      letterSpacing: 0,
      color: c.text,
    );
    // The website's sizes at phone width; nothing under 12. Words are written as words: only an Eyebrow is in capitals.
    final text = TextTheme(
      displayLarge: heading(42, .98), // the hero
      displayMedium: heading(28, 1.2), // a product's name, an empty page's title
      displaySmall: heading(32, 1.04), // page titles
      headlineLarge: heading(30), // section titles
      headlineMedium: heading(22, 1.2),
      headlineSmall: heading(18, 1.2), // card titles
      titleLarge: body(17, FontWeight.w600, 1.4),
      titleMedium: body(15, FontWeight.w700, 1.4),
      titleSmall: body(14, FontWeight.w700, 1.4),
      bodyLarge: body(16), // reading text, and what is typed in a field
      bodyMedium: body(14),
      bodySmall: body(13, FontWeight.w400, 1.5), // quiet notes
      labelLarge: body(15, FontWeight.w600, 1.2), // buttons, links
      labelMedium: body(14, FontWeight.w600, 1.4), // field and option labels, chips
      labelSmall: body(12, FontWeight.w700, 1.3), // eyebrows, tags
    );
    final pill = RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.pill));
    // Fields are frosted glass with a light edge, pale plum once you type in one (LabeledField adds the soft ring).
    final field = OutlineInputBorder(
      borderRadius: BorderRadius.circular(AppRadius.field),
      borderSide: BorderSide(color: c.line2),
    );
    // Pressed buttons wash pale plum.
    final pressed = WidgetStateProperty.resolveWith<Color?>(
      (s) => s.contains(WidgetState.pressed) ? c.accent.withValues(alpha: .5) : null,
    );
    return ThemeData(
      useMaterial3: true,
      fontFamily: AppFonts.body,
      textTheme: text,
      scaffoldBackgroundColor: c.background,
      splashFactory: InkRipple.splashFactory,
      highlightColor: c.hover,
      brightness: c.brightness,
      colorScheme: (c.isDay ? ColorScheme.light : ColorScheme.dark)(
        primary: c.cta,
        onPrimary: c.onCta,
        secondary: c.accent,
        // Chosen chips and segments: white with dark words.
        secondaryContainer: c.cta,
        onSecondaryContainer: c.onCta,
        surface: c.raised,
        onSurface: c.text,
        onSurfaceVariant: c.muted,
        surfaceContainerHighest: c.surface,
        error: c.error,
        outline: c.line2,
        outlineVariant: c.line,
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: c.background,
        foregroundColor: c.text,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: true,
        titleTextStyle: text.titleMedium,
        systemOverlayStyle: c.isDay ? SystemUiOverlayStyle.dark : SystemUiOverlayStyle.light,
        shape: Border(bottom: BorderSide(color: c.line)),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: c.background,
        indicatorColor: Colors.transparent,
        height: 64,
        labelTextStyle: WidgetStateProperty.resolveWith(
          (s) => body(12, FontWeight.w600, 1).copyWith(color: s.contains(WidgetState.selected) ? c.text : c.muted),
        ),
        iconTheme: WidgetStateProperty.resolveWith(
          (s) => IconThemeData(size: 25, color: s.contains(WidgetState.selected) ? c.text : c.muted),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: c.cta,
          foregroundColor: c.onCta,
          disabledBackgroundColor: c.cta.withValues(alpha: .4),
          disabledForegroundColor: c.onCta,
          minimumSize: const Size(64, 50),
          padding: const EdgeInsets.symmetric(horizontal: 28),
          shape: pill,
          textStyle: text.labelLarge,
        ).copyWith(overlayColor: pressed),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: c.text,
          minimumSize: const Size(64, 50),
          padding: const EdgeInsets.symmetric(horizontal: 28),
          side: BorderSide(color: c.line2),
          shape: pill,
          textStyle: text.labelLarge,
        ),
      ),
      // The website's quiet links: underlined words.
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: c.text,
          minimumSize: const Size(44, 44),
          padding: const EdgeInsets.symmetric(horizontal: 8),
          textStyle: text.labelMedium!.copyWith(decoration: TextDecoration.underline, decorationColor: c.muted),
        ),
      ),
      iconButtonTheme: IconButtonThemeData(
        style: IconButton.styleFrom(foregroundColor: c.text, minimumSize: const Size(44, 44)),
      ),
      chipTheme: ChipThemeData(
        shape: StadiumBorder(side: BorderSide(color: c.line2)),
        side: BorderSide(color: c.line2),
        backgroundColor: c.field,
        labelStyle: body(14, FontWeight.w600, 1.2).copyWith(color: c.text),
        secondaryLabelStyle: body(14, FontWeight.w600, 1.2).copyWith(color: c.onCta),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        showCheckmark: false,
      ),
      segmentedButtonTheme: SegmentedButtonThemeData(
        style: SegmentedButton.styleFrom(
          side: BorderSide(color: c.line2),
          shape: pill,
          minimumSize: const Size(44, 48),
          textStyle: body(14, FontWeight.w600, 1.2),
          foregroundColor: c.textSecondary,
          selectedForegroundColor: c.onCta,
          selectedBackgroundColor: c.cta,
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: c.field,
        border: field,
        enabledBorder: field,
        disabledBorder: field.copyWith(borderSide: BorderSide(color: c.line)),
        focusedBorder: field.copyWith(borderSide: BorderSide(color: c.accent, width: 1.5)),
        errorBorder: field.copyWith(borderSide: BorderSide(color: c.error)),
        focusedErrorBorder: field.copyWith(borderSide: BorderSide(color: c.error, width: 1.5)),
        contentPadding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
        labelStyle: body(16).copyWith(color: c.muted),
        floatingLabelStyle: body(13, FontWeight.w600).copyWith(color: c.accent),
        helperStyle: body(13).copyWith(color: c.muted),
        hintStyle: body(16).copyWith(color: c.muted),
        errorStyle: body(13, FontWeight.w500).copyWith(color: c.error),
        prefixIconColor: c.muted,
        suffixIconColor: c.muted,
      ),
      // Thin chevrons, as the rest of the icons (the Material arrows are heavy).
      actionIconTheme: ActionIconThemeData(
        backButtonIconBuilder: (_) => const Icon(AppIcons.back, size: 24),
        closeButtonIconBuilder: (_) => const Icon(AppIcons.x, size: 24),
      ),
      checkboxTheme: CheckboxThemeData(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
        side: BorderSide(color: c.line2, width: 1.5),
      ),
      dropdownMenuTheme: DropdownMenuThemeData(menuStyle: MenuStyle(backgroundColor: WidgetStatePropertyAll(c.raised))),
      // Only the place: the message draws itself (Toast), as wide as its words.
      snackBarTheme: const SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: Colors.transparent,
        elevation: 0,
      ),
      expansionTileTheme: ExpansionTileThemeData(
        iconColor: c.text,
        collapsedIconColor: c.text,
        textColor: c.text,
        collapsedTextColor: c.text,
        shape: Border(bottom: BorderSide(color: c.line)),
        collapsedShape: Border(bottom: BorderSide(color: c.line)),
      ),
      dialogTheme: DialogThemeData(backgroundColor: c.raised),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: c.raised,
        showDragHandle: false, // openSheet draws it on the glass
        shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.lg))),
      ),
      popupMenuTheme: PopupMenuThemeData(
        color: c.raised,
        textStyle: body(14.5),
        labelTextStyle: WidgetStatePropertyAll(body(14.5, FontWeight.w500)),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.field),
          side: BorderSide(color: c.line),
        ),
      ),
      sliderTheme: SliderThemeData(activeTrackColor: c.text, inactiveTrackColor: c.line2, thumbColor: c.text),
      switchTheme: SwitchThemeData(
        trackColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? c.accent : c.line2),
        thumbColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? c.background : c.text),
        trackOutlineColor: const WidgetStatePropertyAll(Colors.transparent),
      ),
      progressIndicatorTheme: ProgressIndicatorThemeData(color: c.text),
      badgeTheme: BadgeThemeData(
        backgroundColor: c.accent,
        textColor: c.onCta,
        textStyle: body(12, FontWeight.w700, 1),
      ),
      dividerTheme: DividerThemeData(color: c.line, space: 1),
      extensions: [c],
    );
  }
}

extension ThemeReach on BuildContext {
  AppColors get colors => Theme.of(this).extension<AppColors>() ?? AppColors.night;
  AppText get text => AppText(Theme.of(this).textTheme);

  /// For an emphasised word in Playfair; Arabic has no italics.
  FontStyle? get italic => WordsService.to.isArabic ? null : FontStyle.italic;

  /// For names side by side: in Arabic a space comes from the Latin font and moves its own line, so all take the
  /// Arabic font's line.
  StrutStyle? level(TextStyle style) => WordsService.to.isArabic
      ? StrutStyle.fromTextStyle(style, fontFamily: style.fontFamilyFallback?.first, forceStrutHeight: true)
      : null;
}
