import 'dart:async';
import 'dart:math' show max;

import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/widgets/confirm_dialog.dart';
import 'package:primzee/widgets/toast.dart';

/// Root messenger, handed to GetMaterialApp so toasts work from services and controllers.
final rootMessengerKey = GlobalKey<ScaffoldMessengerState>();

bool get _screenReader => WidgetsBinding.instance.platformDispatcher.accessibilityFeatures.accessibleNavigation;

/// A tick shows that something worked, so an [error] has none. [persist]: it stays until the next one, while she waits.
void showToast(
  String message, {
  String? actionLabel,
  VoidCallback? onAction,
  bool persist = false,
  bool error = false,
}) {
  _overSheet?.remove();
  _overSheet = null;
  final tick = !error && !persist;
  // As the website: as long as it takes to read, and a button has to be reached.
  final time = Duration(milliseconds: actionLabel == null ? max(2800, 70 * message.length) : 5000);
  // A form sheet covers the bottom of the page, where the toast sits: "Name the lenses…" went unseen behind the
  // reminder form. Over a sheet it drops in from the top instead, above it. Drawn here rather than as GetX's own
  // snackbar: while one of those shows, Get.back() closes it instead of the sheet, so a form saved within the four
  // seconds stayed open.
  if (Get.isBottomSheetOpen ?? false) return _showOverSheet(Toast(message, tick: tick), time);
  var used = false; // while it slides away its button can still be hit: once is what she asked for
  rootMessengerKey.currentState
    ?..clearSnackBars() // one still waiting its turn too: only the newest matters
    ..showSnackBar(
      SnackBar(
        padding: EdgeInsets.zero,
        clipBehavior: Clip.none, // its shadow
        content: Toast(
          message,
          tick: tick,
          waiting: persist,
          actionLabel: actionLabel,
          onAction: () {
            if (used) return;
            used = true;
            rootMessengerKey.currentState?.hideCurrentSnackBar();
            onAction?.call();
          },
        ),
        // With a screen reader one with a button stays: finding the button takes time.
        persist: persist || (actionLabel != null && _screenReader),
        duration: time,
      ),
    );
}

/// Asks before something final; null when she keeps things as they are.
Future<T?> ask<T>(String question, {required List<(String, T)> choices, String? keep, String note = ''}) =>
    Get.dialog<T>(ConfirmDialog(question: question, choices: choices, keep: keep ?? t('common.close'), note: note));

/// The same with one answer, as the website's confirm(): the red button goes ahead.
Future<bool> confirm(String question, String yes, {String? keep}) async =>
    await ask(question, choices: [(yes, true)], keep: keep) ?? false;

OverlayEntry? _overSheet;

void _showOverSheet(Widget toast, Duration time) {
  final overlay = Get.key.currentState?.overlay;
  if (overlay == null) return;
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
        child: Semantics(liveRegion: true, child: toast),
      ),
    ),
  );
  overlay.insert(entry);
  _overSheet = entry;
  Timer(time, () {
    if (_overSheet != entry) return; // already replaced by a newer message
    entry.remove();
    _overSheet = null;
  });
}
