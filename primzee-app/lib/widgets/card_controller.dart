import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

/// One card's own state, kept while its list is drawn again: the chosen shade, and which photo is on it.
class CardController extends GetxController {
  CardController(String slug, String shade, bool turned)
    : arrives = _seen.add(slug),
      shade = shade.obs,
      shown = shade.obs,
      _to = turned,
      turned = turned.obs;

  /// Its photo opens like an eye the first time it's on a list; scrolled back to, it's simply there.
  final bool arrives;
  static final _seen = <String>{};

  /// The one she chose, by its code: its ring and its name, at once.
  final RxString shade;

  /// The one on the photo: hers once it can be drawn, so it never opens onto nothing.
  final RxString shown;

  /// The second photo shows (the list's switch), once that can be drawn.
  final RxBool turned;
  bool _to;

  /// Its bag button is waiting for the answer.
  final adding = false.obs;

  Future<void> pick(String code, Future<void> ready) async {
    shade.value = code;
    await ready;
    if (shade.value == code) shown.value = code; // only the last choice
  }

  void turn(bool to, Future<void> Function() ready) {
    if (to == _to) return;
    _to = to;
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      await ready();
      if (_to == to) turned.value = to;
    });
  }
}
