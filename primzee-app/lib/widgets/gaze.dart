import 'dart:math';
import 'dart:ui' show lerpDouble;

import 'package:flutter/material.dart';

import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/scaling_utility.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/widgets/eye_clipper.dart';
import 'package:primzee/widgets/lid_clipper.dart';
import 'package:primzee/widgets/placed_photo.dart';

/// One category on the Shop tab: its name and how much there is of it, beside an eye that opens onto what it sells: a
/// lens in its iris, a frame or lashes on somebody's face.
class Gaze extends StatelessWidget {
  const Gaze({
    super.key,
    required this.name,
    required this.note,
    required this.photo,
    required this.kind,
    required this.height,
    required this.open,
    required this.wait,
    required this.onTap,
  });

  final String name, note, photo, kind;

  /// At least; a long name or large text makes it higher.
  final double height;

  /// She has come to the tab: the eyes open, one after the other.
  final bool open;
  final Duration wait;
  final VoidCallback onTap;

  static const _time = Duration(milliseconds: 520);

  @override
  Widget build(BuildContext context) {
    final c = context.colors, width = MediaQuery.sizeOf(context).width, whole = wait + _time;
    final arabic = WordsService.to.isArabic, size = (width * .0746).clamp(24.0, 30.0);
    var style = context.text.headlineLarge.copyWith(
      fontSize: size.sp,
      height: arabic ? 1.3 : 1.06,
      letterSpacing: arabic ? 0 : -.01 * size,
    );
    // Large text on a small phone: only as large as its longest word is whole.
    final ruler = TextPainter(
      text: TextSpan(text: name, style: style),
      textDirection: Directionality.of(context),
      textScaler: MediaQuery.textScalerOf(context),
    )..layout();
    style = style.apply(fontSizeFactor: min(1, (width * .41 - AppSpace.screen) / ruler.minIntrinsicWidth));
    ruler.dispose();
    return Semantics(
      button: true,
      label: '$name, $note',
      excludeSemantics: true,
      onTap: onTap,
      child: InkWell(
        onTap: onTap,
        child: Stack(
          children: [
            PositionedDirectional(
              top: 0,
              bottom: 0,
              end: 0,
              width: width * .59,
              child: ClipPath(
                clipper: LidClipper(rtl: Directionality.of(context) == TextDirection.rtl),
                child: TweenAnimationBuilder<double>(
                  tween: Tween(begin: 0, end: open ? 1 : 0),
                  duration: AppMotion.of(context, whole),
                  curve: Interval(wait.inMicroseconds / whole.inMicroseconds, 1, curve: AppMotion.open),
                  builder: (_, t, picture) => ClipPath(
                    clipper: EyeClipper(
                      t,
                      at: const Offset(.5, .5),
                      from: const Size(.76, 0),
                      to: const Size(.76, .76),
                    ),
                    child: Transform.scale(scale: lerpDouble(1.14, 1, t), child: picture),
                  ),
                  child: ColoredBox(
                    color: c.surface,
                    child: LayoutBuilder(
                      builder: (_, box) {
                        // As large as the row's height allows.
                        final share = min(1.0, 1.78 * box.maxHeight / box.maxWidth);
                        return photo.isEmpty
                            ? const SizedBox.shrink()
                            : kind == 'lenses'
                            ? PlacedPhoto.iris(photo, radius: .2 * share)
                            : PlacedPhoto.face(photo, span: PlacedPhoto.spanOf(kind) * share, to: const Offset(.5, .5));
                      },
                    ),
                  ),
                ),
              ),
            ),
            ConstrainedBox(
              constraints: BoxConstraints(minHeight: height, minWidth: double.infinity),
              child: Align(
                alignment: AlignmentDirectional.centerStart,
                heightFactor: 1,
                child: Container(
                  width: width * .41,
                  padding: const EdgeInsetsDirectional.only(
                    start: AppSpace.screen,
                    top: AppSpace.sm,
                    bottom: AppSpace.sm,
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    spacing: 6,
                    children: [
                      Text(name, style: style),
                      Text(note, style: context.text.bodyMedium.copyWith(color: c.textSecondary, height: 1.3)),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
