import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

/// A section's row of choices with something to show for each: the one she taps is marked at once ([at]), what it shows
/// follows as soon as it can be drawn ([shown]).
class HomeChoice {
  final at = 0.obs, shown = 0.obs;

  /// What the choice changes, to keep its height ([high]) when the next one has less to show.
  final place = GlobalKey();
  double high = 0;

  /// [pictures]: what the choice shows, being fetched; a slow one doesn't hold it back for long.
  Future<void> pick(int i, Iterable<Future<bool>> pictures) async {
    at.value = i;
    if (place.currentContext?.size case final size?) high = size.height;
    await Future.wait(pictures).timeout(const Duration(milliseconds: 600), onTimeout: () => const []);
    if (at.value == i) shown.value = i;
  }
}
