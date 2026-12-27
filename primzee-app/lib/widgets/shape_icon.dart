import 'package:flutter/widgets.dart';

import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/shape_painter.dart';

/// A line drawing of a frame shape, lash style or curl, beside its name (the website's ShapeIcon). A choice staff
/// add later has no drawing: nothing shows.
class ShapeIcon extends StatelessWidget {
  const ShapeIcon(this.of, this.code, {super.key, this.height = 16, this.color, this.stroke = 1.3});

  final String of, code;
  final double height, stroke;
  final Color? color;

  /// Whether there's a drawing of it.
  static bool has(String of, String code) => ShapePainter.box(of, code) != null;

  @override
  Widget build(BuildContext context) {
    final box = ShapePainter.box(of, code);
    if (box == null) return const SizedBox.shrink();
    return ExcludeSemantics(
      child: CustomPaint(
        size: Size(box.width * height / box.height, height),
        painter: ShapePainter(of, code, color ?? context.colors.text, stroke: stroke),
      ),
    );
  }
}
