import 'package:flutter/material.dart';

import 'package:primzee/utils/app_colors.dart';
import 'package:primzee/utils/app_fonts.dart';
import 'package:primzee/utils/app_space.dart';

/// What a screen that fails to build shows in a release build, in place of a grey box (as GymSensei). It can land
/// above the theme and before the words load, so it brings its own style and says it in both languages. The short
/// line of details lets a screenshot tell us what broke.
class StartupError extends StatelessWidget {
  const StartupError({super.key, this.details});

  final FlutterErrorDetails? details;

  @override
  Widget build(BuildContext context) {
    const c = AppColors.night;
    final what = details?.exceptionAsString().split('\n').first;
    return Directionality(
      textDirection: TextDirection.ltr,
      child: ColoredBox(
        color: c.background,
        child: DefaultTextStyle(
          style: TextStyle(
            fontFamily: AppFonts.body,
            fontFamilyFallback: const [AppFonts.bodyArabic],
            color: c.text,
            fontSize: 16,
            height: 1.5,
            decoration: TextDecoration.none,
          ),
          textAlign: TextAlign.center,
          child: Center(
            child: Padding(
              padding: const EdgeInsets.all(AppSpace.xxl),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                spacing: AppSpace.sm,
                children: [
                  const Text('Something went wrong here. Go back and try again.'),
                  const Text('حدث خطأ هنا. ارجعي وحاولي مرة أخرى.', textDirection: TextDirection.rtl),
                  if (what != null)
                    Text(
                      what,
                      style: TextStyle(color: c.muted, fontSize: 12),
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
