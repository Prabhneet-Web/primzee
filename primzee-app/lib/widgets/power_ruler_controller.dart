import 'package:flutter/widgets.dart';

import 'package:primzee/utils/app_motion.dart';

/// Keeps a power ruler on the chosen number, and lets the finger lead while it is on it.
class PowerRulerController {
  /// From one power to the next.
  static const step = 56.0;

  final scroll = ScrollController();

  /// The finger moves it: the number follows the ruler, not the other way round.
  bool byHand = false;
  int? _at;

  /// Moves to a number, once for each choice.
  void show(int at, BuildContext context) {
    if (!scroll.hasClients) {
      // a new ruler, at its start: the old one's place says nothing about it
      _at = null;
      byHand = false;
    }
    if (byHand || at == _at) return;
    final time = _at == null ? Duration.zero : AppMotion.of(context);
    _at = at;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!scroll.hasClients || byHand) return;
      if (time == Duration.zero) return scroll.jumpTo(at * step);
      scroll.animateTo(at * step, duration: time, curve: AppMotion.open);
    });
  }

  /// Under the finger it has come to this number by itself.
  void reached(int at) => _at = at;

  /// A small push and back: it slides.
  Future<void> nudge() async {
    if (!scroll.hasClients || MediaQuery.disableAnimationsOf(scroll.position.context.storageContext)) return;
    await Future<void>.delayed(const Duration(milliseconds: 260)); // the page is on its way to it
    if (!scroll.hasClients || byHand) return;
    final rest = scroll.offset;
    await scroll.animateTo(rest + 34, duration: const Duration(milliseconds: 280), curve: Curves.easeInOut);
    if (scroll.hasClients && !byHand) {
      await scroll.animateTo(rest, duration: const Duration(milliseconds: 280), curve: Curves.easeInOut);
    }
  }

  void dispose() => scroll.dispose();
}
