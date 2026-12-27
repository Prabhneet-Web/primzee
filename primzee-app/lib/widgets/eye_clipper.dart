import 'dart:ui' show lerpDouble;

import 'package:flutter/widgets.dart';

/// The shape of an opening eye: an oval round [at] that grows from [from] to [to] as [open] goes from 0 to 1. All are
/// shares of the box; the usual ones are the website's blink, shut on the line of the eyes and, open, past every
/// corner. [EyeClipper.circle] is a pupil: its radii are shares of the width.
class EyeClipper extends CustomClipper<Path> {
  const EyeClipper(
    this.open, {
    this.at = const Offset(.5, .46),
    this.from = const Size(.9, 0),
    this.to = const Size(.9, 1),
  }) : round = false;

  EyeClipper.circle(this.open, {required this.at, double from = 0, required double to})
    : from = Size.square(from),
      to = Size.square(to),
      round = true;

  final double open;
  final Offset at;
  final Size from, to;
  final bool round;

  @override
  Path getClip(Size size) => Path()
    ..addOval(
      Rect.fromCenter(
        center: Offset(at.dx * size.width, at.dy * size.height),
        width: 2 * size.width * lerpDouble(from.width, to.width, open)!,
        height: 2 * (round ? size.width : size.height) * lerpDouble(from.height, to.height, open)!,
      ),
    );

  @override
  bool shouldReclip(EyeClipper old) => old.open != open || old.at != at || old.from != from || old.to != to;
}
