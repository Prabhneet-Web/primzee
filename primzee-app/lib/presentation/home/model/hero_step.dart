import 'dart:math';

import 'package:primzee/presentation/home/model/hero_act.dart';

/// On show: look `i` of all of them, or somebody wearing that lens shade.
typedef HeroShown = ({int i, bool worn});

/// One step of the opening's round: what it shows, for how long, and how far it takes its category's line (its clock).
typedef HeroStep = ({HeroShown shown, int act, int ms, double from, double to});

/// The rounds it plays by itself, over and over (the website's turnOf): two shades, somebody wearing the second (a shop
/// with only Lenses goes on to a third), then one of each other category: about 9 seconds. Each round goes on to the
/// next ones, until all have been on show.
List<HeroStep> heroSteps(List<HeroAct> acts) {
  final shades = acts.length > 1 ? 2 : 3, steps = <HeroStep>[];
  for (var round = 0; round < acts.map((a) => a.looks.length).fold(0, max); round++) {
    var first = 0;
    for (final (k, act) in acts.indexed) {
      final looks = act.looks, from = first, n = round * shades;
      first += looks.length;
      int nth(int n) => from + n % looks.length;
      final plan = act.lens
          ? [
              ((i: nth(n), worn: false), 1500),
              ((i: nth(n + 1), worn: false), 1500),
              if (looks[(n + 1) % looks.length].face.isNotEmpty) ((i: nth(n + 1), worn: true), 2300),
              if (shades > 2) ((i: nth(n + 2), worn: false), 1500),
            ]
          : [((i: nth(round), worn: false), 2000)];
      for (final (at, (shown, ms)) in plan.indexed) {
        steps.add((shown: shown, act: k, ms: ms, from: at / plan.length, to: (at + 1) / plan.length));
      }
    }
  }
  return steps;
}
