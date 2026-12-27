import 'package:flutter/widgets.dart';

/// What the try-on band's line has uncovered: [open] of the width, from the start side.
class LineClipper extends CustomClipper<Rect> {
  const LineClipper(this.open, {required this.rtl});

  final double open;
  final bool rtl;

  @override
  Rect getClip(Size size) => rtl
      ? Rect.fromLTRB(size.width * (1 - open), 0, size.width, size.height)
      : Rect.fromLTRB(0, 0, size.width * open, size.height);

  @override
  bool shouldReclip(LineClipper old) => old.open != open || old.rtl != rtl;
}
