import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/presentation/product/model/sku.dart';
import 'package:primzee/utils/app_colors.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/photo_points.dart';
import 'package:primzee/widgets/dim_labels.dart';
import 'package:primzee/widgets/dim_painter.dart';
import 'package:primzee/widgets/drawn_lines.dart';
import 'package:primzee/widgets/measure_plate.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/placed_photo.dart';
import 'package:primzee/widgets/product_facts.dart';
import 'package:primzee/widgets/shape_icon.dart';

typedef Measure = ({String code, String name, String value});

/// A frame's size, drawn on its own photos: the lens, the bridge, the whole width where Admin has it, and the temple on
/// the side view. The lines draw themselves again when another size is chosen.
class FrameMeasures extends StatelessWidget {
  const FrameMeasures({super.key, required this.controller});

  final ProductController controller;

  static const _wide = .84, _side = .88; // of the plate: the frame, and the side photo

  /// The left lens's outer edge on the shape's line drawing (40 wide; the bridge is 18 to 22), for a frame whose photo
  /// nobody measured.
  static const _drawn = {
    'round': 4,
    'oval': 2,
    'square': 4,
    'rectangle': 1,
    'cat_eye': 1,
    'aviator': 2,
    'browline': 3,
    'butterfly': 1,
    'geometric': 2,
  };

  /// The three numbers of a size (and more, where Admin has them).
  static List<Measure> sizesOf(Product p, Sku? sku) => [
    for (final d in p.itemDetails)
      if (d.values.where((v) => v.value == sku?.specs[d.code]).firstOrNull case final v?)
        (code: d.code, name: d.name, value: v.label),
  ];

  @override
  Widget build(BuildContext context) => Obx(() {
    controller.picks.length; // another size: other numbers
    final p = controller.product.value!, sku = controller.sized, c = context.colors;
    final all = sizesOf(p, sku), photos = p.stagePhotos(controller.variant.code);
    Measure? of(String code) => all.where((m) => m.code == code).firstOrNull;

    final front = photos
        .where((m) => m.role == 'packshot' && PhotoPoints.edgesOf('fronts', m.url).length > 2)
        .where((m) => PhotoPoints.itemOf(m.url) != null)
        .firstOrNull;
    final side = photos.where((m) => PhotoPoints.edgesOf('sides', m.url).length > 1).firstOrNull;
    final item = front == null ? null : PhotoPoints.itemOf(front.url);
    final shape = p.attr('frame_shape')?.value ?? '', temple = side == null ? null : of('frame_temple');
    // Shares of the photo (or of the drawing) as shares of the plate.
    double on(num v) => .5 + (item == null ? (v / 40 - .5) * _wide : (v - item.at.dx) * _wide / item.w);
    final edges = front != null
        ? PhotoPoints.edgesOf('fronts', front.url)
        : [
            if (_drawn[shape] case final outer?) ...[outer, 18, 22],
          ];
    final lens = edges.isEmpty ? null : of('frame_lens_width'), bridge = edges.isEmpty ? null : of('frame_bridge');
    final total = edges.isEmpty ? null : of('frame_total_width');
    final rest = [
      for (final m in all)
        if (![lens, bridge, total, temple].contains(m)) (name: m.name, value: m.value, icon: null),
    ];

    // The cross line: by day at the photo's foot, at night a little inside the plate, whose edge would swallow it.
    final edge = c.isDay ? .005 : .08;

    /// A bracket from the part's two edges; two lengths share the line between them.
    List<Offset> under(double from, double to, double top, {bool shared = false}) => [
      if (!shared) Offset(from, top),
      Offset(from, 1 - edge),
      Offset(to, 1 - edge),
      Offset(to, top),
    ];
    DrawnLines lines(List<List<Offset>> all, Color ink) =>
        DrawnLines(key: ValueKey(sku?.code), controller: controller, painter: (drawn) => DimPainter(all, ink, drawn));
    final onPlate = AppColors.day.accent;
    final brackets = [
      if (total != null) [const Offset(.08, .38), Offset(.08, edge), Offset(.92, edge), const Offset(.92, .38)],
      if (lens != null) under(on(edges[0]), on(edges[1]), .5),
      if (bridge != null) under(on(edges[1]), on(edges[2]), .5, shared: lens != null),
    ];
    return LayoutBuilder(
      builder: (context, box) {
        final inset = c.isDay ? 0.0 : AppSpace.screen, w = box.maxWidth - 2 * inset;
        final ends = side == null ? const <double>[] : PhotoPoints.edgesOf('sides', side.url);
        double along(double v) => .5 + (v - .5) * _side;
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (brackets.isNotEmpty || temple != null)
              Container(
                color: c.isDay ? c.plate[1] : null,
                padding: EdgeInsets.fromLTRB(inset, c.isDay ? 16 : 0, inset, c.isDay ? 20 : 0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (total != null)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: DimLabels([(at: .5, name: total.name, value: total.value)], above: true),
                      ),
                    if (brackets.isNotEmpty) ...[
                      if (front != null)
                        MeasurePlate(
                          height: w / 2,
                          photo: PlacedPhoto(front.url, at: item!.at, width: _wide / item.w, cover: false),
                          lines: lines(brackets, onPlate),
                        )
                      else
                        SizedBox(
                          height: w / 2,
                          child: Stack(
                            alignment: Alignment.center,
                            children: [
                              ShapeIcon(
                                'frame_shape',
                                shape,
                                height: w * _wide * .4,
                                stroke: .3,
                                color: c.textSecondary,
                              ),
                              Positioned.fill(child: lines(brackets, c.accent)),
                            ],
                          ),
                        ),
                      const SizedBox(height: 8),
                      DimLabels([
                        if (lens != null) (at: (on(edges[0]) + on(edges[1])) / 2, name: lens.name, value: lens.value),
                        if (bridge != null)
                          (at: (on(edges[1]) + on(edges[2])) / 2, name: bridge.name, value: bridge.value),
                      ]),
                    ],
                    if (temple != null) ...[
                      const SizedBox(height: 20),
                      MeasurePlate(
                        height: w * .37,
                        photo: FractionallySizedBox(
                          widthFactor: _side,
                          child: NetImage(side!.url, fit: BoxFit.contain),
                        ),
                        lines: lines([under(along(ends[0]), along(ends[1]), .5)], onPlate),
                      ),
                      const SizedBox(height: 8),
                      DimLabels([(at: (along(ends[0]) + along(ends[1])) / 2, name: temple.name, value: temple.value)]),
                    ],
                  ],
                ),
              ),
            if (rest.isNotEmpty)
              Padding(
                padding: const EdgeInsets.fromLTRB(AppSpace.screen, 32, AppSpace.screen, 0),
                child: ProductFacts(rest),
              ),
          ],
        );
      },
    );
  });
}
