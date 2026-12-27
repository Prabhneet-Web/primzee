import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/glass.dart';

/// Every bottom sheet opens through here: frosted glass with round top corners and its grab handle, tinted near
/// solid so a form on it reads as clearly as on a page. GetX's own default is a bare see-through sheet (it ignores
/// the theme's bottomSheetTheme), which once drew the filters over the shop behind them. The handle is drawn here,
/// on the glass: the theme's own would sit above it, on nothing.
Future<T?> openSheet<T>(Widget child) => Get.bottomSheet<T>(
  Glass(
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.lg))),
    tint: Get.context!.colors.raised.withValues(alpha: .92),
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 12),
          child: Container(
            width: 36,
            height: 4,
            decoration: BoxDecoration(
              color: Get.context!.colors.line2,
              borderRadius: BorderRadius.circular(AppRadius.pill),
            ),
          ),
        ),
        // Never up under the phone's clock (its handle and a little of the page stay in view): a long one scrolls.
        Flexible(
          child: ConstrainedBox(
            constraints: BoxConstraints(maxHeight: Get.height - Get.mediaQuery.padding.top - 52),
            child: child,
          ),
        ),
      ],
    ),
  ),
  isScrollControlled: true,
  backgroundColor: Colors.transparent,
  shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.lg))),
  clipBehavior: Clip.antiAlias,
);
