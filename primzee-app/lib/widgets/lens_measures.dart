import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/photo_points.dart';
import 'package:primzee/widgets/dim_label.dart';
import 'package:primzee/widgets/dim_painter.dart';
import 'package:primzee/widgets/drawn_lines.dart';
import 'package:primzee/widgets/net_image.dart';

/// A contact lens and the line across it.
class LensMeasures extends StatelessWidget {
  const LensMeasures({super.key, required this.controller});

  final ProductController controller;

  /// How wide the lens is, and the photo that's measured to show it: the chosen shade's, where it has one.
  static ({String name, String value, String photo, List<double> ends})? across(Product p, String shade) {
    final wide = p.itemDetails.where((d) => d.code == 'lens_diameter' && d.values.length == 1).firstOrNull;
    final photos = p.media.where((m) => m.role == 'gallery' && PhotoPoints.edgesOf('lenses', m.url).length > 4);
    final photo = photos.where((m) => m.variantCode == shade).firstOrNull ?? photos.firstOrNull;
    return wide == null || photo == null
        ? null
        : (
            name: wide.name,
            value: wide.values.first.label,
            photo: photo.url,
            ends: PhotoPoints.edgesOf('lenses', photo.url),
          );
  }

  @override
  Widget build(BuildContext context) => Obx(() {
    final c = context.colors, lens = across(controller.product.value!, controller.variant.code)!;
    final [x1, y1, x2, y2, rise, ...] = lens.ends;
    return ColoredBox(
      color: c.isDay ? c.plate[1] : Colors.transparent,
      child: LayoutBuilder(
        builder: (context, box) {
          final side = box.maxWidth * .76;
          // Along the lens, over its rim, its two ends turned towards it.
          final from = Offset(x1, y1), to = Offset(x2, y2), along = (to - from) / (to - from).distance;
          final out = Offset(along.dy, -along.dx), up = out * (rise + .025), tick = out * (12 / side);
          return Align(
            heightFactor: 1,
            child: SizedBox(
              width: side,
              height: side * .97,
              child: Stack(
                clipBehavior: Clip.none,
                children: [
                  Positioned(
                    left: 0,
                    top: 4,
                    width: side,
                    height: side,
                    child: Stack(
                      children: [
                        Positioned.fill(child: NetImage(lens.photo, fit: BoxFit.contain)),
                        Positioned.fill(
                          child: DrawnLines(
                            key: ValueKey(lens.photo),
                            controller: controller,
                            painter: (drawn) => DimPainter(
                              [
                                [from + up - tick, from + up, to + up, to + up - tick],
                              ],
                              c.accent,
                              drawn,
                            ),
                          ),
                        ),
                        Positioned(
                          left: 0,
                          top: side * .14,
                          width: side * .55,
                          child: DimLabel(name: lens.name, value: lens.value, above: true, align: TextAlign.left),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  });
}
