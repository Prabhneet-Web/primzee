import 'package:primzee/presentation/home/model/hero_look.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/utils/photo_points.dart';

/// The shades for the try-on band: a product shown on one woman in one pose (her pupils stay within 3% of the photo from
/// shade to shade), the one with the most different colours. Empty: no product has such photos.
List<HeroLook> samePortrait(Iterable<Product> products) {
  var best = const <HeroLook>[], most = 0;
  for (final p in products) {
    final shades = [
      for (final v in p.variants)
        if (v.tryOn)
          if (p.media.where((m) => m.role == 'model' && m.variantCode == v.code).firstOrNull case final photo?)
            if (PhotoPoints.pupilsOf(photo.url) case final eyes?) (v, eyes),
    ];
    if (shades.length < 3) continue;
    final still = [
      for (final (_, eyes) in shades) [eyes.left.dx, eyes.left.dy, eyes.right.dx, eyes.right.dy],
    ];
    if (![for (var i = 0; i < 4; i++) still.every((a) => still.every((b) => a[i] - b[i] < .03))].every((ok) => ok)) {
      continue;
    }
    final colours = {for (final (v, _) in shades) v.attr('color_family')?.value}.length;
    if (colours > most) {
      most = colours;
      best = [for (final (v, _) in shades) heroLook(p, v)];
    }
  }
  return best;
}
