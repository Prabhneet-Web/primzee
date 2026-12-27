import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/photo_chip.dart';

/// Two shades on one eye: the [other] one's photo lies over hers from a white line that follows the finger; each name
/// stays on its own side. It opens from the end of the photo.
class ShadeDuo extends StatelessWidget {
  const ShadeDuo({super.key, required this.name, required this.otherName, required this.other});

  final String name, otherName;

  /// The other shade's eye, cropped as hers is.
  final Widget other;

  @override
  Widget build(BuildContext context) => ObxValue<RxDouble>((line) {
    final at = line.value;
    void put(double to) => line.value = to.clamp(.055, .945); // the round handle stays whole
    return LayoutBuilder(
      builder: (context, box) {
        final rtl = Directionality.of(context) == TextDirection.rtl, w = box.maxWidth;
        return TweenAnimationBuilder<double>(
          tween: Tween(begin: 1, end: 0),
          duration: AppMotion.of(context),
          curve: AppMotion.open,
          builder: (context, shut, _) {
            final x = at + (1 - at) * shut;
            return Semantics(
              slider: true,
              label: t('pdp.twoLine', {'a': name, 'b': otherName}),
              value: '${(at * 100).round()}%',
              increasedValue: '${((at + .1).clamp(0, 1) * 100).round()}%',
              decreasedValue: '${((at - .1).clamp(0, 1) * 100).round()}%',
              onIncrease: () => put(at + .1),
              onDecrease: () => put(at - .1),
              excludeSemantics: true,
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTapUp: (d) => put((rtl ? w - d.localPosition.dx : d.localPosition.dx) / w),
                onHorizontalDragUpdate: (d) => put(line.value + (rtl ? -d.delta.dx : d.delta.dx) / w),
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    Align(
                      alignment: AlignmentDirectional.centerEnd,
                      child: ClipRect(
                        child: Align(
                          alignment: AlignmentDirectional.centerEnd,
                          widthFactor: 1 - x,
                          child: SizedBox.fromSize(
                            size: box.biggest,
                            child: Stack(
                              fit: StackFit.expand,
                              children: [
                                other,
                                PositionedDirectional(end: 16, bottom: 16, child: _side(w, otherName)),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                    // Her own shade's name goes under the line with the photo it names.
                    Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: ClipRect(
                        child: Align(
                          alignment: AlignmentDirectional.centerStart,
                          widthFactor: x,
                          child: SizedBox.fromSize(
                            size: box.biggest,
                            child: Stack(
                              children: [PositionedDirectional(start: 16, bottom: 16, child: _side(w, name))],
                            ),
                          ),
                        ),
                      ),
                    ),
                    PositionedDirectional(
                      start: x * w - 1,
                      top: 0,
                      bottom: 0,
                      width: 2,
                      child: ColoredBox(color: context.colors.onBand),
                    ),
                    PositionedDirectional(
                      start: x * w - 22,
                      top: box.maxHeight * .84 - 22,
                      child: Container(
                        width: 44,
                        height: 44,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: context.colors.onBand,
                          boxShadow: const [BoxShadow(color: Color(0x40000000), blurRadius: 12, offset: Offset(0, 2))],
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Icon(AppIcons.back, size: 16, color: context.colors.band),
                            Icon(AppIcons.chevron, size: 16, color: context.colors.band),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }, .5.obs);

  Widget _side(double w, String name) => ConstrainedBox(
    constraints: BoxConstraints(maxWidth: w * .44),
    child: PhotoChip(name),
  );
}
