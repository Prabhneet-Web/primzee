import 'package:flutter/widgets.dart';

import 'package:primzee/presentation/shop/model/filter_option.dart';
import 'package:primzee/widgets/iris_dot.dart';
import 'package:primzee/widgets/net_image.dart';
import 'package:primzee/widgets/shape_icon.dart';

/// A filter choice's picture, as the website's OptionPic: its photo from PRIMZEE Admin, else its colour, else its
/// line drawing.
class OptionPic extends StatelessWidget {
  const OptionPic(this.of, this.option, {super.key, this.size = 56});

  final String of;
  final FilterOption option;
  final double size;

  @override
  Widget build(BuildContext context) {
    if (option.image.isNotEmpty) {
      return ClipOval(
        child: SizedBox.square(dimension: size, child: NetImage(option.image)),
      );
    }
    if (option.hex.isNotEmpty) return IrisDot(option.hex, size: size * .6);
    return ShapeIcon(of, option.value, height: size * .36);
  }
}
