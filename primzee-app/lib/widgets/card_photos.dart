import 'dart:ui' show lerpDouble;

import 'package:flutter/material.dart';

import 'package:primzee/presentation/product/model/media.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/card_place.dart';
import 'package:primzee/widgets/bloom.dart';
import 'package:primzee/widgets/card_photo.dart';
import 'package:primzee/widgets/eye_clipper.dart';

/// What a card shows, and what it turns to with the list's switch: a lens on her face, then the camera moves into her
/// eye; a frame or a lash, then somebody wearing it opens around it.
class CardPhotos extends StatelessWidget {
  const CardPhotos({
    super.key,
    required this.first,
    this.second,
    required this.kind,
    required this.line,
    required this.ratio,
    required this.small,
    required this.turned,
    required this.wait,
  });

  final Media first;
  final Media? second;
  final String kind;
  final double line, ratio;
  final bool small, turned;

  /// Before it turns: the cards of a list turn one after the other.
  final Duration wait;

  static const _turn = Duration(milliseconds: 420);

  /// How much larger her iris is up close.
  static const _near = 6.4;

  Widget _photo(Media photo) {
    final pupil = cardPlace(photo, kind, line)?.pupil ?? Offset.zero;
    Offset at(Offset p) => Offset(.5 + p.dx, (line + p.dy) * ratio);
    return Bloom(
      from: [at(pupil), if (pupil != Offset.zero) at(-pupil)],
      child: CardPhoto(photo, key: ValueKey(photo.url), kind: kind, line: line, ratio: ratio, small: small),
    );
  }

  @override
  Widget build(BuildContext context) {
    final second = this.second, whole = wait + _turn;
    if (second == null) return _photo(first);
    return TweenAnimationBuilder<double>(
      tween: Tween(end: turned ? 1 : 0),
      duration: AppMotion.of(context, whole),
      curve: Interval(wait.inMicroseconds / whole.inMicroseconds, 1, curve: AppMotion.open),
      builder: (_, t, _) => LayoutBuilder(
        builder: (_, box) => Stack(fit: StackFit.expand, children: _layers(box.maxWidth, second, t)),
      ),
    );
  }

  /// Both only while it turns: a photo nobody sees isn't fetched.
  List<Widget> _layers(double wide, Media second, double t) {
    if (kind != 'lenses') {
      return [
        if (t < 1) KeyedSubtree(key: const ValueKey(1), child: _photo(first)),
        if (t > 0)
          ClipPath(
            key: const ValueKey(2),
            clipper: EyeClipper(t, at: Offset(.5, line * ratio), from: Size(.46, .15 * ratio), to: Size(1.1, ratio)),
            clipBehavior: t < 1 ? Clip.antiAlias : Clip.none,
            child: _photo(second),
          ),
      ];
    }
    final pupil = (cardPlace(first, kind, line)?.pupil ?? Offset.zero) * wide;
    final middle = Alignment(0, line * ratio * 2 - 1); // of the eye line
    return [
      if (t < 1)
        // Her own pupil goes to the middle while it grows.
        Transform.translate(
          key: const ValueKey(1),
          offset: -pupil * t,
          child: Transform.scale(
            scale: lerpDouble(1, _near, t)!,
            alignment: middle,
            origin: pupil,
            child: _photo(first),
          ),
        ),
      if (t > 0)
        // The close-up's iris lies on hers all the way; its lids and skin come as it opens.
        Transform.translate(
          key: const ValueKey(2),
          offset: pupil * (1 - t),
          child: Transform.scale(
            scale: lerpDouble(1 / _near, 1, t)!,
            alignment: middle,
            child: ClipPath(
              clipper: EyeClipper.circle(t, at: Offset(.5, line * ratio), from: .25, to: 1.3),
              clipBehavior: t < 1 ? Clip.antiAlias : Clip.none,
              child: _photo(second),
            ),
          ),
        ),
    ];
  }
}
