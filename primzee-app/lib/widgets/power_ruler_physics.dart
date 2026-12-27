import 'package:flutter/widgets.dart';

import 'package:primzee/widgets/power_ruler_controller.dart';

/// However it is thrown, the ruler comes to rest with a number under its needle.
class PowerRulerPhysics extends ScrollPhysics {
  const PowerRulerPhysics({super.parent});

  @override
  PowerRulerPhysics applyTo(ScrollPhysics? ancestor) => PowerRulerPhysics(parent: buildParent(ancestor));

  @override
  Simulation? createBallisticSimulation(ScrollMetrics position, double velocity) {
    if (position.outOfRange) return super.createBallisticSimulation(position, velocity);
    const step = PowerRulerController.step;
    final free = super.createBallisticSimulation(position, velocity)?.x(10) ?? position.pixels; // long since at rest
    final target = ((free / step).round() * step).clamp(position.minScrollExtent, position.maxScrollExtent);
    final still = toleranceFor(position);
    return (target - position.pixels).abs() < still.distance
        ? null
        : ScrollSpringSimulation(spring, position.pixels, target, velocity, tolerance: still);
  }

  @override
  bool get allowImplicitScrolling => false;
}
