import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'package:primzee/presentation/product/model/sku.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/power_ruler_controller.dart';
import 'package:primzee/widgets/power_ruler_physics.dart';

/// Every power a shade is made in, on a ruler that slides under a needle in the shade's colour: slide it or tap a
/// number. A sold-out one is struck through. Hidden from screen readers: the list above it is their way.
class PowerRuler extends StatelessWidget {
  const PowerRuler({
    super.key,
    required this.powers,
    required this.value,
    required this.onPick,
    required this.onSoldOut,
    required this.ruler,
    required this.tone,
  });

  final List<Sku> powers;

  /// '' until she chooses: it waits at 0.00.
  final String value;
  final ValueChanged<String> onPick;

  /// She came to rest on one that's sold out.
  final VoidCallback onSoldOut;
  final PowerRulerController ruler;
  final Color tone;

  bool _moved(ScrollNotification n) {
    if (n is ScrollStartNotification && n.dragDetails != null) ruler.byHand = true;
    if (!ruler.byHand) return true;
    final at = (n.metrics.pixels / PowerRulerController.step).round().clamp(0, powers.length - 1), now = powers[at];
    if (n is ScrollUpdateNotification && now.power != (value.isEmpty ? '0' : value)) {
      HapticFeedback.selectionClick();
      ruler.reached(at);
      onPick(now.power);
    }
    if (n is ScrollEndNotification) {
      ruler.byHand = false;
      if (value.isNotEmpty && now.available <= 0) onSoldOut();
    }
    return true;
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors, at = powers.indexWhere((s) => s.power == (value.isEmpty ? '0' : value));
    ruler.show(at < 0 ? 0 : at, context);
    Widget mark(double height, Color color) => Container(width: 1, height: height, color: color);
    return ExcludeSemantics(
      child: SizedBox(
        height: 60,
        child: Stack(
          alignment: Alignment.topCenter,
          children: [
            ShaderMask(
              blendMode: BlendMode.dstIn,
              shaderCallback: (box) => const LinearGradient(
                colors: [Colors.transparent, Colors.black, Colors.black, Colors.transparent],
                stops: [0, .18, .82, 1],
              ).createShader(box),
              child: LayoutBuilder(
                builder: (_, box) => NotificationListener<ScrollNotification>(
                  onNotification: _moved,
                  child: ListView.builder(
                    controller: ruler.scroll,
                    scrollDirection: Axis.horizontal,
                    physics: const PowerRulerPhysics(),
                    padding: EdgeInsets.symmetric(horizontal: (box.maxWidth - PowerRulerController.step) / 2),
                    itemExtent: PowerRulerController.step,
                    itemCount: powers.length,
                    itemBuilder: (_, i) {
                      final s = powers[i], on = s.power == value, sold = s.available <= 0;
                      return GestureDetector(
                        behavior: HitTestBehavior.opaque,
                        onTap: () {
                          HapticFeedback.selectionClick();
                          onPick(s.power);
                          if (sold) onSoldOut();
                        },
                        child: Stack(
                          alignment: Alignment.topCenter,
                          children: [
                            mark((num.tryParse(s.power) ?? 0) % 1 == 0 ? 16 : 10, c.muted),
                            if (i > 0) PositionedDirectional(start: 0, top: 0, child: mark(6, c.line2)),
                            Positioned(
                              top: 23,
                              left: 0,
                              right: 0,
                              child: Text(
                                power(s.power),
                                textAlign: TextAlign.center,
                                maxLines: 1,
                                overflow: TextOverflow.visible,
                                softWrap: false,
                                // Numbers side by side: the chosen one, over the ruler, grows with the phone's text.
                                textScaler: MediaQuery.textScalerOf(context).clamp(maxScaleFactor: 1.3),
                                style: context.text.bodyMedium.copyWith(
                                  height: 1.2,
                                  fontWeight: on ? FontWeight.w700 : FontWeight.w500,
                                  color: sold
                                      ? c.muted
                                      : on
                                      ? c.text
                                      : c.textSecondary,
                                  decoration: sold ? TextDecoration.lineThrough : null,
                                  fontFeatures: const [FontFeature.tabularFigures()],
                                ),
                              ),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
              ),
            ),
            IgnorePointer(
              child: Container(
                width: 2,
                height: 20,
                decoration: BoxDecoration(color: tone, borderRadius: BorderRadius.circular(1)),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
