import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/app_motion.dart';

/// Keeps the chosen word of an [InkTabs] row in view.
class InkTabsController extends GetxController {
  final row = ScrollController();
  int? _at;

  /// Once for each choice, so a row she moves herself stays where she left it.
  void show(int at, double middle, Duration time) {
    if (at == _at) return;
    final first = _at == null;
    _at = at;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!row.hasClients) return;
      final p = row.position, to = (middle - p.viewportDimension / 2).clamp(0.0, p.maxScrollExtent);
      if (first || time == Duration.zero) return row.jumpTo(to);
      row.animateTo(to, duration: time, curve: AppMotion.open);
    });
  }

  @override
  void onClose() {
    row.dispose();
    super.onClose();
  }
}
