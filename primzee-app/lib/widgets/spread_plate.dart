import 'package:flutter/material.dart';

/// The ground under a large packshot, and the word on it: laid over the photo and multiplied with it, so its white takes
/// the ground's colour and the product stands before the word.
class SpreadPlate extends CustomPainter {
  const SpreadPlate(this.ground, {this.word});

  final Color ground;
  final TextPainter? word;

  @override
  void paint(Canvas canvas, Size size) {
    final box = Offset.zero & size;
    canvas
      ..clipRect(box, doAntiAlias: false) // a half-covered edge would multiply into a dark line
      // On an opaque picture modulate is multiply; a real multiply was drawn past its clip on an iPhone.
      ..saveLayer(box.inflate(1), Paint()..blendMode = BlendMode.modulate)
      ..drawRect(box.inflate(1), Paint()..color = ground);
    if (word case final word?) word.paint(canvas, box.center - word.size.center(Offset.zero));
    canvas.restore();
  }

  @override
  bool shouldRepaint(SpreadPlate old) => old.ground != ground || old.word?.text != word?.text;
}
