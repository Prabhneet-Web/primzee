import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';
import 'package:get_storage/get_storage.dart';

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
    TextStyle heading(double size, [double height = 1.06]) => TextStyle(
      fontFamily: AppFonts.heading,
      fontFamilyFallback: const [AppFonts.headingArabic],
      fontSize: size.sp,
      fontWeight: FontWeight.w500,
      height: height,
      letterSpacing: track(-.02, size),
      color: c.text,
    );
    TextStyle body(double size, [FontWeight weight = FontWeight.w400, double height = 1.6, double em = 0]) => TextStyle(
      fontFamily: AppFonts.body,
      fontFamilyFallback: const [AppFonts.bodyArabic],
      fontSize: size.sp,
      fontWeight: weight,
      height: height,
      letterSpacing: track(em, size),
      color: c.text,
    );
    final text = TextTheme(
      displayLarge: heading(42, .98), // the hero
      displayMedium: heading(34, 1), // a product's name
      displaySmall: heading(29, 1.08), // page titles
      headlineLarge: heading(26, 1.1), // section titles
      headlineMedium: heading(21, 1.15),
      headlineSmall: heading(18, 1.2), // card titles
      titleLarge: body(17, FontWeight.w600, 1.4),
      titleMedium: body(15, FontWeight.w700, 1.4),
      titleSmall: body(14, FontWeight.w700, 1.4),
      bodyLarge: body(15, FontWeight.w400, 1.6),
      bodyMedium: body(14, FontWeight.w400, 1.55),
      bodySmall: body(12.5, FontWeight.w400, 1.5),
      labelLarge: body(12, FontWeight.w700, 1, .16), // buttons, in capitals
      labelMedium: body(12, FontWeight.w500, 1.3, .2), // chips, labels, meta, in capitals
      labelSmall: body(12, FontWeight.w700, 1.3, .18), // card kickers, in capitals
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
          (s) => body(11.5, FontWeight.w600, 1).copyWith(color: s.contains(WidgetState.selected) ? c.text : c.muted),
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
          padding: const EdgeInsets.symmetric(horizontal: 26),
          shape: pill,
          textStyle: text.labelLarge,
        ).copyWith(overlayColor: pressed),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: c.text,
          minimumSize: const Size(64, 50),
          padding: const EdgeInsets.symmetric(horizontal: 26),
          side: BorderSide(color: c.line2),
          shape: pill,
          textStyle: text.labelLarge,
        ),
      ),
      // The website's ".link": small capitals, underlined.
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: c.text,
          minimumSize: const Size(44, 44),
          padding: const EdgeInsets.symmetric(horizontal: 8),
          textStyle: text.labelMedium!.copyWith(decoration: TextDecoration.underline, decorationThickness: 1),
        ),
      ),
      iconButtonTheme: IconButtonThemeData(
        style: IconButton.styleFrom(foregroundColor: c.text, minimumSize: const Size(44, 44)),
      ),
      chipTheme: ChipThemeData(
        shape: StadiumBorder(side: BorderSide(color: c.line2)),
        side: BorderSide(color: c.line2),
        backgroundColor: c.surface,
        // The website's chips: 13px semibold in normal case, barely tracked (spaced-out words read as dated).
        labelStyle: body(13, FontWeight.w600, 1.2, .02).copyWith(color: c.text),
        secondaryLabelStyle: body(13, FontWeight.w600, 1.2, .02).copyWith(color: c.onCta),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
        showCheckmark: false,
      ),
      segmentedButtonTheme: SegmentedButtonThemeData(
        style: SegmentedButton.styleFrom(
          side: BorderSide(color: c.line2),
          shape: pill,
          minimumSize: const Size(44, 48),
          textStyle: body(13, FontWeight.w600, 1.2, .02),
          foregroundColor: c.textSecondary,
          selectedForegroundColor: c.onCta,
          selectedBackgroundColor: c.cta,
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: c.surface,
        border: field,
        enabledBorder: field,
        disabledBorder: field.copyWith(borderSide: BorderSide(color: c.line)),
        focusedBorder: field.copyWith(borderSide: BorderSide(color: c.accent, width: 1.5)),
        errorBorder: field.copyWith(borderSide: BorderSide(color: c.error)),
        focusedErrorBorder: field.copyWith(borderSide: BorderSide(color: c.error, width: 1.5)),
        contentPadding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
        labelStyle: body(14.5).copyWith(color: c.muted),
        floatingLabelStyle: body(13, FontWeight.w600).copyWith(color: c.accent),
        helperStyle: body(12.5).copyWith(color: c.muted),
        hintStyle: body(14.5).copyWith(color: c.muted),
        errorStyle: body(12.5, FontWeight.w500).copyWith(color: c.error),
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
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: c.text,
        contentTextStyle: body(14, FontWeight.w500).copyWith(color: c.onCta),
        actionTextColor: c.isDay ? c.bandAccent : c.plum, // on the toast (black by day, white at night): 9:1
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.md)),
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
        textStyle: body(10, FontWeight.w700, 1),
      ),
      dividerTheme: DividerThemeData(color: c.line, space: 1),
      extensions: [c],
    );
  }
}

extension ThemeReach on BuildContext {
  AppColors get colors => Theme.of(this).extension<AppColors>() ?? AppColors.night;
  AppText get text => AppText(Theme.of(this).textTheme);
}
