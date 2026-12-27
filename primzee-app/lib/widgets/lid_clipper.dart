import 'package:flutter/widgets.dart';

/// An eye from its inner corner to the edge of the screen (the website's --lid): the shape of a gaze on the Shop tab.
/// [rtl]: its corner is on the right.
class LidClipper extends CustomClipper<Path> {
  const LidClipper({required this.rtl});

  final bool rtl;

  @override
  Path getClip(Size size) {
    final lid = Path()
      ..moveTo(0, 86)
      ..cubicTo(32, 34, 92, 0, 178, 0)
      ..lineTo(237, 0)
      ..lineTo(237, 134)
      ..lineTo(167, 134)
      ..cubicTo(104, 134, 40, 118, 0, 86)
      ..close();
    final fit = Matrix4.diagonal3Values(size.width / 237 * (rtl ? -1 : 1), size.height / 134, 1);
    if (rtl) fit.setTranslationRaw(size.width, 0, 0);
    return lid.transform(fit.storage);
  }

  @override
  bool shouldReclip(LidClipper old) => old.rtl != rtl;
}
