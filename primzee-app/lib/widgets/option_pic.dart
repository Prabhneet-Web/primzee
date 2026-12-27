import 'package:flutter/widgets.dart';

import 'package:primzee/presentation/shop/model/filter_option.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/iris_dot.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/shape_icon.dart';
import 'package:primzee/widgets/shape_painter.dart';

/// A filter choice's picture, as the website's OptionPic: its photo from PRIMZEE Admin, else its colour, else its
/// line drawing, else (one staff add later) its first letter.
class OptionPic extends StatelessWidget {
  const OptionPic(this.of, this.option, {super.key, this.size = 56, this.color});

  final String of;
  final FilterOption option;
  final double size;

  /// The drawing's; the text's otherwise.
  final Color? color;

  @override
  Widget build(BuildContext context) {
    if (option.image.isNotEmpty) {
      return ClipOval(
        child: SizedBox.square(
          dimension: size,
          // A close-up of an eye: the iris and little else.
          child: Transform.scale(scale: 1.25, child: NetImage(option.image, alignment: const Alignment(-.2, 0))),
        ),
      );
    }
    if (option.hex.isNotEmpty) return IrisDot(option.hex, size: size * .6);
    if (ShapePainter.box(of, option.value) != null) {
      return ShapeIcon(of, option.value, height: size * .28, color: color);
    }
    return ExcludeSemantics(
      child: Text(
        option.label.characters.firstOrNull ?? '',
        textScaler: TextScaler.noScaling,
        style: context.text.headlineSmall.copyWith(fontSize: size * .4, height: 1.2, color: color),
      ),
    );
  }
}
