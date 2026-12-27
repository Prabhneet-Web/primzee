import 'dart:math';

import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/presentation/product/model/attr.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/photo_points.dart';
import 'package:primzee/widgets/drawn_lines.dart';
import 'package:primzee/widgets/lash_painter.dart';
import 'package:primzee/widgets/measure_plate.dart';
import 'package:primzee/widgets/plate_photo.dart';
import 'package:primzee/widgets/placed_photo.dart';

/// How long a lash is from the inner corner to the outer one: the three lengths staff measure, to scale under the strip,
/// with the line they make.
class LashMeasures extends StatelessWidget {
  const LashMeasures({super.key, required this.controller});

  final ProductController controller;

  static const _strip = .74, _high = 104.0;

  /// A lash's three lengths; none when one is missing.
  static List<Attr> lengthsOf(Product p) {
    final all = [
      for (final code in const ['lash_inner_length', 'lash_center_length', 'lash_outer_length']) ?p.attr(code),
    ];
    return all.length == 3 && all.every((a) => (num.tryParse(a.value) ?? 0) > 0) ? all : const [];
  }

  @override
  Widget build(BuildContext context) => Obx(() {
    final p = controller.product.value!, c = context.colors, lengths = lengthsOf(p);
    final strip = p
        .stagePhotos(controller.variant.code)
        .where((m) => m.role == 'packshot' && PhotoPoints.itemOf(m.url) != null)
        .firstOrNull;
    final mm = [for (final l in lengths) num.parse(l.value)], most = mm.reduce(max);
    final heights = [for (final n in mm) n / most];
    return LayoutBuilder(
      builder: (context, box) {
        final inset = c.isDay ? 0.0 : AppSpace.screen, w = box.maxWidth;
        final number = MediaQuery.textScalerOf(context).scale(24);
        return ColoredBox(
          color: c.isDay ? c.plate[1] : Colors.transparent,
          child: Padding(
            padding: EdgeInsets.only(bottom: c.isDay ? 20 : 0),
            child: Column(
              children: [
                if (strip != null)
                  Padding(
                    padding: EdgeInsets.fromLTRB(inset, c.isDay ? 16 : 0, inset, 0),
                    child: MeasurePlate(
                      height: (w - 2 * inset) / 2.5,
                      photo: ColorFiltered(
                        colorFilter: PlatePhoto.lighter,
                        child: PlacedPhoto(
                          strip.url,
                          at: PhotoPoints.itemOf(strip.url)!.at,
                          width: _strip / PhotoPoints.itemOf(strip.url)!.w,
                          cover: false,
                        ),
                      ),
                    ),
                  ),
                SizedBox(height: 16 + number),
                // A sixth of the width at each side, so the middles of the three names below are under their stems.
                SizedBox(
                  height: _high,
                  width: w * 2 / 3,
                  child: Stack(
                    clipBehavior: Clip.none,
                    children: [
                      Positioned.fill(
                        child: DrawnLines(
                          controller: controller,
                          painter: (drawn) => LashPainter(heights, ink: c.accent, lid: c.line2, drawn: drawn),
                        ),
                      ),
                      for (final (i, l) in lengths.indexed)
                        Positioned(
                          left: w * i / 3 - 50,
                          width: 100,
                          bottom: _high * heights[i] + 8,
                          child: ExcludeSemantics(
                            child: Text(
                              l.label,
                              textAlign: TextAlign.center,
                              textDirection: TextDirection.ltr,
                              style: context.text.bodyLarge.copyWith(fontWeight: FontWeight.w600, height: 1.4),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
                const SizedBox(height: 10),
                Row(
                  textDirection: TextDirection.ltr,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    for (final l in lengths)
                      Expanded(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 14),
                          child: Text(
                            l.name,
                            semanticsLabel: '${l.name}: ${l.label}',
                            textAlign: TextAlign.center,
                            style: context.text.labelMedium.copyWith(fontWeight: FontWeight.w500, color: c.muted),
                          ),
                        ),
                      ),
                  ],
                ),
              ],
            ),
          ),
        );
      },
    );
  });
}
