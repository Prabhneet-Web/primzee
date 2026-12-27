import 'dart:async';
import 'dart:math';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart' show listEquals;
import 'package:flutter/widgets.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/model/hero_act.dart';
import 'package:primzee/presentation/home/model/hero_look.dart';
import 'package:primzee/presentation/home/model/hero_move.dart';
import 'package:primzee/presentation/home/model/hero_size.dart';
import 'package:primzee/presentation/home/model/hero_step.dart';
import 'package:primzee/presentation/main_navigation/controller/main_navigation_controller.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/widgets/hero_dot.dart';
import 'package:primzee/widgets/net_image.dart';

/// The home opening: what it shows and when. Left alone it loops, about 9 seconds a round (heroSteps); a resting finger
/// holds it, a choice or Pause stops it for good, and it waits while it isn't on the screen. The picture, the name, the
/// price, the word and the buttons change in one step, once the new picture is there.
class OpeningController extends GetxController with GetTickerProviderStateMixin {
  static OpeningController get to => Get.find();

  List<HeroAct> acts = const [];
  List<HeroLook> looks = const [];
  List<HeroStep> _steps = const [];

  /// On show, and the one it opens over while it opens ([move]).
  HeroShown now = (i: 0, worn: false);
  HeroShown? was;
  HeroMove kind = HeroMove.none;

  /// Its first picture is there. The ring follows a tap at once ([picked]), the picture when it's there.
  bool seen = false, playing = false;
  int picked = 0;

  /// How far the clock's line over the category on show is.
  final clock = .0.obs;

  /// The picture's place, to know whether it's on the screen.
  final stage = GlobalKey();

  /// The small eye pictures the word is cut out of, by their address.
  final inks = <String, ui.Image>{};

  late final move = AnimationController(vsync: this, value: 1);
  late final lids = AnimationController(vsync: this, value: 1);

  Timer? _timer;
  var _turn = 0, _failed = 0;
  var _still = false, _held = false;

  HeroLook get look => looks[now.i];
  int get act => actOf(now.i);
  int actOf(int i) => acts.indexWhere((a) => a.looks.contains(looks[i]));
  bool isEye(HeroShown at) => looks[at.i].eye.isNotEmpty && !at.worn;

  /// From the screen: what the shop has to show, each time it's drawn. [fresh]: the opening just came into the page.
  void feed(List<HeroAct> made, MediaQueryData phone, {bool fresh = false}) {
    final before = [for (final l in looks) l.code];
    acts = made;
    looks = [for (final a in made) ...a.looks];
    _steps = heroSteps(made);
    _still = phone.disableAnimations;
    final same = listEquals(before, [for (final l in looks) l.code]);
    final halt = _still && playing; // she has asked for less motion meanwhile
    if (same && !fresh && !halt) return;
    _stop();
    if (halt) playing = false;
    if (!same) {
      now = (i: 0, worn: false);
      was = null;
      picked = 0;
      seen = false;
      // Nothing moves by itself under a screen reader: the button plays it.
      playing = !_still && !phone.accessibleNavigation;
    }
    if (looks.isNotEmpty) WidgetsBinding.instance.addPostFrameCallback((_) => _begin());
  }

  void _begin() {
    if (stage.currentContext == null) return;
    _failed = 0;
    if (playing) return _play();
    unawaited(show(now));
  }

  /// Pulled to refresh: another try where no picture came.
  void again() {
    if (seen || looks.isEmpty) return;
    _stop();
    _begin();
  }

  /// Scrolled far away, or the app is closing.
  void leave() {
    _stop();
    move.value = lids.value = 1;
    was = null;
    clock.value = 0;
  }

  void _stop() {
    _turn++;
    _held = false;
    _timer?.cancel();
  }

  /// Shows a look once its picture is there. Null: something else took over. False: the picture didn't come.
  Future<bool?> show(HeroShown to) async {
    final turn = ++_turn;
    if (seen && to == now) {
      picked = to.i;
      update();
      return true;
    }
    final came = await load(to);
    if (turn != _turn) return null;
    if (!came) return false;
    final eye = isEye(to), wasEye = isEye(now);
    if (!seen) {
      _change(to, HeroMove.first);
    } else if (!_still && !wasEye && (eye || !now.worn)) {
      await lids.animateTo(0, duration: AppMotion.closeTime, curve: Curves.easeIn);
      if (turn == _turn) _change(to, HeroMove.none);
      unawaited(lids.animateTo(1, duration: AppMotion.openTime, curve: AppMotion.open));
      if (turn != _turn) return null;
    } else {
      _change(to, eye ? HeroMove.bloom : (wasEye ? HeroMove.pullBack : HeroMove.putOn));
    }
    return true;
  }

  void _change(HeroShown to, HeroMove how) {
    kind = _still ? HeroMove.none : how;
    was = kind == HeroMove.none || !seen ? null : now;
    now = to;
    picked = to.i;
    seen = true;
    update();
    if (kind == HeroMove.none) {
      move.value = 1;
      return;
    }
    move
      ..duration = kind.time
      ..forward(from: 0).whenComplete(() {
        was = null; // only the new one stays
        update();
      });
  }

  /// Fetches what a look shows: its picture, and for a lens the eye it's laid in and the word's ink.
  Future<bool> load(HeroShown at) async {
    final context = stage.currentContext;
    if (context == null) return false;
    final size = HeroSize.of(context), look = looks[at.i];
    // The small pictures of its row too, but nothing waits for them.
    for (final other in acts[actOf(at.i)].looks) {
      unawaited(HeroDot.ahead(context, other));
    }
    final pictures = await Future.wait([
      size.ahead(context, look, worn: at.worn),
      if (isEye(at) && at.i != 0) size.ahead(context, looks.first, worn: false),
      if (look.eye.isNotEmpty) _ink(context, look.eye),
    ]);
    return pictures.every((came) => came);
  }

  /// Without it the word keeps the shade's own colour: never a reason not to show it.
  Future<bool> _ink(BuildContext context, String url) {
    if (inks.containsKey(url)) return Future.value(true);
    final done = Completer<bool>();
    final from = NetImage.sized(context, url, inkWidth).resolve(createLocalImageConfiguration(context));
    late final ImageStreamListener listener;
    void end() {
      from.removeListener(listener);
      if (!done.isCompleted) done.complete(true);
    }

    listener = ImageStreamListener((info, _) {
      inks[url]?.dispose();
      inks[url] = info.image;
      end();
    }, onError: (_, _) => end());
    from.addListener(listener);
    return done.future;
  }

  /// As wide as the small round picture's photo: the same file, nothing more to load.
  static const inkWidth = 56.0;

  void _play() => unawaited(_go(max(0, _steps.indexWhere((s) => s.shown == now))));

  Future<void> _go(int k) async {
    final step = _steps[k], next = (k + 1) % _steps.length;
    final showing = show(step.shown), turn = _turn;
    final done = await showing;
    if (turn != _turn) return; // a tap or a finger came in between
    if (done != true) {
      // Offline: once round, and it rests until the opening is opened again.
      if (++_failed < _steps.length) return _go(next);
      return;
    }
    _failed = 0;
    _tick(k, 0);
    unawaited(load(_steps[next].shown));
  }

  /// The clock starts when the picture is on show, and stands while the opening isn't on the screen.
  void _tick(int k, int spent) {
    final step = _steps[k];
    clock.value = ui.lerpDouble(step.from, step.to, min(1, spent / step.ms))!;
    if (spent >= step.ms) return unawaited(_go((k + 1) % _steps.length));
    final wait = _away;
    _timer = Timer(Duration(milliseconds: wait ? 400 : 40), () => _tick(k, spent + (wait ? 0 : 40)));
  }

  bool get _away {
    final context = stage.currentContext, box = context?.findRenderObject();
    if (context == null || box is! RenderBox || !box.hasSize) return true;
    final bottom = box.localToGlobal(Offset(0, box.size.height)).dy, state = WidgetsBinding.instance.lifecycleState;
    return bottom < 160 || // behind the top bar
        bottom - box.size.height > MediaQuery.sizeOf(context).height ||
        MainNavigationController.to.tab.value != MainNavigationController.home ||
        ModalRoute.of(context)?.isCurrent == false ||
        (state != null && state != AppLifecycleState.resumed);
  }

  /// Under her finger nothing changes, also not to a picture that's still coming.
  void hold() {
    if (!playing) return;
    _stop();
    _held = true;
  }

  void letGo() {
    if (!_held) return;
    _held = false;
    _play();
  }

  /// By hand: the play stops for good and the ring answers at once. Answers as [show].
  Future<bool?> pick(int i) async {
    _stop();
    playing = false;
    picked = i;
    update();
    final done = await show((i: i, worn: false));
    if (done == false) {
      picked = now.i;
      update();
    }
    if (done ?? false) unawaited(load((i: (i + 1) % looks.length, worn: false)));
    return done;
  }

  /// A tap on a category: the first shows it, the next one goes there. True: go there, also when its picture doesn't come.
  Future<bool> goTo(int k) async =>
      k == act && picked == now.i || await pick(k == act ? now.i : looks.indexOf(acts[k].looks.first)) == false;

  /// A sideways swipe on the picture: far enough, the next one or the one before; up and down stays the page's.
  double? _swipe;
  void swipeFrom(double x) => _swipe = x;
  void swipeTo(double x, {required bool rtl}) {
    final by = x - (_swipe ?? x);
    if (by.abs() < 36) return;
    _swipe = null;
    unawaited(pick((picked + ((by < 0) == rtl ? -1 : 1)) % looks.length));
  }

  /// The list of a category; a shop that sells only lenses has them on its Shop tab.
  void openShop(int k) {
    if (ShopService.to.several) return unawaited(AppRoutes.openShop(acts[k].slug));
    MainNavigationController.to.tab.value = MainNavigationController.shop;
  }

  void toggle() {
    _stop();
    playing = !playing;
    update();
    if (playing) _play();
  }

  @override
  void onClose() {
    leave();
    move.dispose();
    lids.dispose();
    for (final ink in inks.values) {
      ink.dispose();
    }
    super.onClose();
  }
}
