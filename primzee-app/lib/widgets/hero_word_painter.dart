import 'dart:math';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/photo_points.dart';

/// A shade as ink: its close-up, its own colour, and the picture once it's there.
typedef WordInk = ({String eye, String hex, ui.Image? picture});

/// The opening's second line, "in any shade.": the word is filled with the iris of the shade on show, and where the photo
/// is dark with the shade's own colour, light enough to read. A new shade runs through it in reading direction.
class HeroWordPainter extends CustomPainter {
  HeroWordPainter._(this._text, this._cut, this._word, {this.ink, this.under, required this.move, required this.em})
    : super(repaint: move);

  /// The line, as large as its words.
  static Widget line({
    required String before,
    required String word,
    required TextStyle style,
    required TextDirection direction,
    required WordInk? ink,
    required WordInk? under,
    required Animation<double> move,
  }) {
    TextPainter lay(Color first, Color last) => TextPainter(
      textDirection: direction,
      text: TextSpan(
        style: style,
        children: [
          TextSpan(
            text: before,
            style: TextStyle(color: first),
          ),
          TextSpan(
            text: word,
            style: TextStyle(color: last),
          ),
        ],
      ),
    )..layout();
    const none = Color(0x00000000);
    final text = lay(style.color!, ink == null ? style.color! : none), cut = lay(none, const Color(0xFF000000));
    final boxes = cut.getBoxesForSelection(
      TextSelection(baseOffset: before.length, extentOffset: before.length + word.length),
    );
    final at = boxes.isEmpty
        ? Offset.zero & cut.size
        : boxes.map((b) => b.toRect()).reduce((a, b) => a.expandToInclude(b));
    return CustomPaint(
      size: text.size,
      painter: HeroWordPainter._(text, cut, at, ink: ink, under: under, move: move, em: style.fontSize!),
    );
  }

  final TextPainter _text, _cut;
  final Rect _word;
  final WordInk? ink, under;
  final Animation<double> move;
  final double em;

  @override
  void paint(Canvas canvas, Size size) {
    _text.paint(canvas, Offset.zero);
    final ink = this.ink, under = this.under;
    if (ink == null) return;
    if (under == null || move.value == 1) return _pour(canvas, ink);
    _pour(canvas, under);
    final t = const Interval(.42, 1, curve: Cubic(.3, .2, .3, 1)).transform(move.value);
    final start = _text.textDirection == TextDirection.rtl ? _word.right : _word.left;
    canvas
      ..save()
      ..clipPath(
        Path()..addOval(
          Rect.fromCircle(
            center: Offset(start, _word.top + _word.height * .6),
            radius: t * 1.45 * sqrt((_word.width * _word.width + _word.height * _word.height) / 2),
          ),
        ),
      );
    _pour(canvas, ink);
    canvas.restore();
  }

  void _pour(Canvas canvas, WordInk ink) {
    final room = _word.inflate(em * .4), shade = HSLColor.fromColor(hexColor(ink.hex)); // italics lean out of their box
    final tone = shade.withSaturation(min(1, shade.saturation * 1.7)).withLightness(.5).toColor();
    canvas
      ..saveLayer(room, Paint())
      ..drawRect(room, Paint()..color = tone);
    if (ink.picture case final picture?) {
      final (:at, :r, flip: _) = PhotoPoints.irisOf(ink.eye);
      final scale = 3.2 * em / r / picture.width;
      final photo = Size(picture.width * scale, picture.height * scale);
      canvas.drawImageRect(
        picture,
        Offset.zero & Size(picture.width.toDouble(), picture.height.toDouble()),
        (_word.center - Offset(at.dx * photo.width, (at.dy + r / 2) * photo.height)) & photo,
        Paint()
          ..filterQuality = FilterQuality.medium
          ..colorFilter = ColorFilter.mode(tone, BlendMode.lighten),
      );
    }
    canvas.saveLayer(room, Paint()..blendMode = BlendMode.dstIn);
    _cut.paint(canvas, Offset.zero);
    canvas
      ..restore()
      ..restore();
  }

  @override
  bool shouldRepaint(HeroWordPainter old) => true;
}
