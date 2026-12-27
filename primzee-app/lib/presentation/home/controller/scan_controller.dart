import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/app_motion.dart';

/// The try-on band's line between two shades on one face. It comes to the middle by itself once, when the band rests on
/// the screen; then it's hers: held, it follows the finger, and a tap on a shade lets it run across.
class ScanController extends GetxController with GetSingleTickerProviderStateMixin {
  static ScanController get to => Get.find();

  /// The shade she wears, and the one the line uncovers over it from its start side (-1: none).
  int at = 0, next = -1;

  /// How far the line has come, from 0 to 1.
  late final line = AnimationController(vsync: this)..addListener(_follow);

  /// The photo's place on the screen.
  final view = GlobalKey();

  Timer? _watch;
  var _job = 0, _shades = 0, _lead = 0, _played = false;
  double? _top;

  /// The one that shows more: the button tries it on.
  int get lead => next >= 0 && line.value >= .5 ? next : at;

  void _follow() {
    if (lead == _lead) return;
    _lead = lead;
    update();
  }

  /// The band is in the page, with so many shades. [still]: the phone asks for less motion, so the line is just there.
  void begin(int shades, {required bool still}) {
    if (shades != _shades) {
      at = _lead = 0;
      next = -1;
      line.value = 0;
    }
    _shades = shades;
    if (_played) return;
    if (still) {
      _played = true;
      next = 1;
      line.value = .5;
      return;
    }
    _watch?.cancel();
    _watch = Timer.periodic(const Duration(milliseconds: 220), (_) => _look());
  }

  /// At rest for a moment with most of it on the screen: the line comes.
  void _look() {
    final context = view.currentContext, box = context?.findRenderObject();
    if (context == null || box is! RenderBox || !box.hasSize) return;
    final top = box.localToGlobal(Offset.zero).dy, high = MediaQuery.sizeOf(context).height;
    final shows = (top + box.size.height).clamp(0, high) - top.clamp(0, high);
    final rests = top == _top && ModalRoute.of(context)?.isCurrent != false;
    _top = top;
    if (!rests || shows < box.size.height * .6) return;
    _watch?.cancel();
    _played = true;
    uncover(1, to: .5);
  }

  void leave() {
    _watch?.cancel();
    _halt();
  }

  void _halt() {
    _job++;
    line.stop();
  }

  /// Lets shade [k] come over the one she wears, once [ready]: its photo can be drawn.
  Future<void> uncover(int k, {double to = 1, Future<void>? ready}) async {
    _halt();
    final job = _job;
    if (next >= 0 && k != next) {
      await _glide(k == at ? 0 : line.value.roundToDouble(), k == at ? 500 : 180);
      if (job != _job) return;
      _settle();
    }
    if (k == at) return;
    if (next != k) {
      await ready;
      if (job != _job) return;
      next = k;
      line.value = 0;
      update();
    }
    await _glide(to, 500);
    if (job == _job && to == 1) _settle();
  }

  Future<void> _glide(double to, int ms) => line.animateTo(
    to,
    duration: Duration(milliseconds: ms),
    curve: AppMotion.close,
  );

  /// At either end of the photo there's one shade again.
  void _settle() {
    if (line.value == 1) at = next;
    next = -1;
    line.value = 0;
    _lead = at;
    update();
  }

  /// Her finger holds the line, at [x] of the photo from its start side.
  void grab(double x) {
    _halt();
    _watch?.cancel();
    _played = true;
    if (next < 0) next = (at + 1) % _shades;
    line.value = x;
    update();
  }

  void drag(double x) => line.value = x;

  void letGo() {
    if (line.value >= .06 && line.value <= .94) return;
    line.value = line.value.roundToDouble();
    _settle();
  }

  @override
  void onClose() {
    _watch?.cancel();
    line.dispose();
    super.onClose();
  }
}
