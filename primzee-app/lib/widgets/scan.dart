import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/controller/scan_controller.dart';
import 'package:primzee/presentation/home/model/hero_look.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/line_clipper.dart';
import 'package:primzee/widgets/placed_photo.dart';
import 'package:primzee/widgets/scan_tile.dart';

/// One woman in two shades with a line between them to move, their names under her, and her eyes in each shade to
/// choose from. Sideways drags are the line's, up and down stays the page's.
class Scan extends StatelessWidget {
  const Scan(this.shades, {super.key});

  final List<HeroLook> shades;

  @override
  Widget build(BuildContext context) {
    final scan = ScanController.to, still = MediaQuery.disableAnimationsOf(context), c = context.colors;
    final wide = MediaQuery.sizeOf(context).width, high = min(wide * .88, 600.0);
    final rtl = Directionality.of(context) == TextDirection.rtl;
    double from(double x) => (rtl ? 1 - x / wide : x / wide).clamp(0.0, 1.0);
    PlacedPhoto face(int i) => PlacedPhoto.face(shades[i].face, span: .35, to: const Offset(.5, .34));
    final longest = [
      for (final shade in shades)
        for (final word in shade.name.split(' ')) word.length,
    ].reduce(max);
    final names = context.text.headlineSmall.copyWith(
      color: c.onBand,
      fontStyle: context.italic,
      fontWeight: FontWeight.w400,
      height: 1.3,
    );
    return GetBuilder<ScanController>(
      initState: (_) => scan.begin(shades.length, still: still),
      didUpdateWidget: (_, _) => scan.begin(shades.length, still: still),
      dispose: (_) => scan.leave(),
      builder: (_) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          GestureDetector(
            onHorizontalDragStart: (d) => scan.grab(from(d.localPosition.dx)),
            onHorizontalDragUpdate: (d) => scan.drag(from(d.localPosition.dx)),
            onHorizontalDragEnd: (_) => scan.letGo(),
            child: SizedBox(
              key: scan.view,
              height: high,
              child: ClipRect(
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    // The same place for both, by shade: the one the line has uncovered stays when the other goes.
                    for (final i in {scan.at, if (scan.next >= 0) scan.next})
                      AnimatedBuilder(
                        key: ValueKey(i),
                        animation: scan.line,
                        child: face(i),
                        builder: (_, face) => ClipRect(
                          clipper: LineClipper(i == scan.next ? scan.line.value : 1, rtl: rtl),
                          child: face,
                        ),
                      ),
                    Align(
                      alignment: Alignment.bottomCenter,
                      child: Container(
                        decoration: const BoxDecoration(
                          gradient: LinearGradient(
                            begin: Alignment.topCenter,
                            end: Alignment.bottomCenter,
                            colors: [Color(0x00140812), Color(0x99140812)],
                          ),
                        ),
                        padding: const EdgeInsets.fromLTRB(AppSpace.screen, 40, AppSpace.screen, AppSpace.md),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          spacing: AppSpace.lg,
                          children: [
                            for (final (n, i) in [if (scan.next >= 0) scan.next, scan.at].indexed)
                              Flexible(
                                child: Text(shades[i].name, textAlign: n == 0 ? null : TextAlign.end, style: names),
                              ),
                          ],
                        ),
                      ),
                    ),
                    if (scan.next >= 0)
                      AnimatedBuilder(
                        animation: scan.line,
                        child: Stack(
                          alignment: Alignment.topCenter,
                          children: [
                            ColoredBox(
                              color: c.onBand,
                              child: const SizedBox(width: 2, height: double.infinity),
                            ),
                            Positioned(
                              top: high * .11,
                              child: Container(
                                width: 48,
                                height: 48,
                                decoration: BoxDecoration(color: c.onBand, shape: BoxShape.circle),
                                child: Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    for (final back in [true, false])
                                      Transform.flip(
                                        flipX: back,
                                        child: Icon(AppIcons.chevron, size: 18, color: c.band),
                                      ),
                                  ],
                                ),
                              ),
                            ),
                          ],
                        ),
                        builder: (_, line) {
                          final p = scan.line.value;
                          return Opacity(
                            // Gone at either edge: the photo would cut its handle.
                            opacity: min(1, min(p, 1 - p) * 20),
                            child: Transform.translate(
                              offset: Offset(wide * (p - .5) * (rtl ? -1 : 1), 0),
                              child: line,
                            ),
                          );
                        },
                      ),
                  ],
                ),
              ),
            ),
          ),
          Semantics(
            container: true,
            explicitChildNodes: true,
            label: t('home.pickerLabel'),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 1,
              children: [
                for (final (i, shade) in shades.indexed)
                  Expanded(
                    child: ScanTile(
                      shade,
                      longest: longest,
                      chosen: i == scan.lead,
                      onTap: () {
                        HapticFeedback.selectionClick();
                        scan.uncover(i, ready: face(i).ahead(context, wide));
                      },
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
