import 'dart:async';

import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';

/// Root messenger, handed to GetMaterialApp so toasts work from services and controllers.
final rootMessengerKey = GlobalKey<ScaffoldMessengerState>();

bool get _screenReader => WidgetsBinding.instance.platformDispatcher.accessibilityFeatures.accessibleNavigation;

void showToast(String message, {String? actionLabel, VoidCallback? onAction, bool persist = false}) {
  _overSheet?.remove();
  _overSheet = null;
  // A form sheet covers the bottom of the page, where the toast sits: "Name the lenses…" went unseen behind the
  // reminder form. Over a sheet it drops in from the top instead, above it. Drawn here rather than as GetX's own
  // snackbar: while one of those shows, Get.back() closes it instead of the sheet, so a form saved within the four
  // seconds stayed open.
  if (Get.isBottomSheetOpen ?? false) return _showOverSheet(message);
  rootMessengerKey.currentState
    ?..clearSnackBars() // one still waiting its turn too: only the newest matters
    ..showSnackBar(
      SnackBar(
        content: Text(message),
        // Flutter keeps one with a button for good otherwise. With a screen reader it stays: finding the button takes time.
        persist: persist || (actionLabel != null && _screenReader),
        duration: Duration(seconds: actionLabel == null ? 4 : 5), // as the website: a button has to be reached
        action: actionLabel == null ? null : SnackBarAction(label: actionLabel, onPressed: onAction ?? () {}),
      ),
    );
}

/// Asks before something that can't be undone, as the website's confirm(): Close keeps it, the red button goes ahead.
Future<bool> confirm(String question, String yes) async =>
    await Get.dialog<bool>(
      AlertDialog(
        title: Text(question),
        actions: [
          TextButton(onPressed: () => Get.back(result: false), child: Text(caps(t('common.close')))),
          TextButton(
            onPressed: () => Get.back(result: true),
            style: TextButton.styleFrom(foregroundColor: Get.context!.colors.error),
            child: Text(caps(yes)),
          ),
        ],
      ),
    ) ==
    true;

OverlayEntry? _overSheet;

void _showOverSheet(String message) {
  final overlay = Get.key.currentState?.overlay;
  if (overlay == null) return;
  final style = Theme.of(overlay.context).snackBarTheme;
  late final OverlayEntry entry;
  entry = OverlayEntry(
    builder: (context) => Positioned(
      top: MediaQuery.paddingOf(context).top + 12,
      left: 16,
      right: 16,
      child: TweenAnimationBuilder<double>(
        tween: Tween(begin: 0, end: 1),
        duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 220),
        curve: Curves.easeOut,
        builder: (context, t, child) => Opacity(
          opacity: t,
          child: Transform.translate(offset: Offset(0, (1 - t) * -16), child: child),
        ),
        child: Semantics(
          liveRegion: true,
          child: Material(
            color: style.backgroundColor,
            shape: style.shape,
            elevation: 6,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
              child: Text(message, style: style.contentTextStyle),
            ),
          ),
        ),
      ),
    ),
  );
  overlay.insert(entry);
  _overSheet = entry;
  Timer(const Duration(seconds: 4), () {
    if (_overSheet != entry) return; // already replaced by a newer message
    entry.remove();
    _overSheet = null;
  });
}
