import 'package:flutter/widgets.dart';

/// Things open and close like an eye (the website's --open and --close): one curve and one time for what opens, one
/// for what closes. Only transforms, clips and opacity move.
abstract final class AppMotion {
  static const open = Cubic(.3, .7, .1, 1);
  static const close = Cubic(.45, .05, .15, 1);
  static const openTime = Duration(milliseconds: 460);
  static const closeTime = Duration(milliseconds: 150);

  /// [time], or none at all when the phone asks for less motion: the change is simply made.
  static Duration of(BuildContext context, [Duration time = openTime]) =>
      MediaQuery.disableAnimationsOf(context) ? Duration.zero : time;
}
