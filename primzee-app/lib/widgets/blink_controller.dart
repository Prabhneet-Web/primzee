import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

/// Which picture a Blink shows: the next one only once it can be drawn, so the lids never open onto nothing.
class BlinkController extends GetxController {
  BlinkController(this.shown) : _next = shown.key;

  Widget shown;
  Key? _next;

  void show(Widget picture, Future<void> Function() ready) {
    if (picture.key == _next) return;
    _next = picture.key;
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      await ready();
      if (isClosed || picture.key != _next) return; // left, or another one was chosen meanwhile
      shown = picture;
      update();
    });
  }
}
