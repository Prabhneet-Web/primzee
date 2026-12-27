import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/presentation/product/model/variant.dart';
import 'package:primzee/utils/formatters.dart';

/// One product (a lens: one shade) the home opening can show, as the website's Look. [eye]: a lens's close-up, ''
/// otherwise; [face]: somebody wearing it.
typedef HeroLook = ({
  String code,
  String slug,
  String name,
  String product,
  String shade,
  String hex,
  String price,
  bool canTry,
  String eye,
  String face,
});

/// A version's photo by its role, as the website picks it: its own first, then one that fits every version.
String photoOf(Product p, Variant v, String role) =>
    p.photos(v.code).where((m) => m.role == role).firstOrNull?.url ?? '';

HeroLook heroLook(Product p, Variant v) => (
  code: v.code,
  slug: p.slug,
  name: p.isLenses ? v.name : p.name,
  product: p.name,
  shade: v.name,
  hex: v.hex,
  price: money(p.priceFrom),
  canTry: v.tryOn,
  eye: p.isLenses ? photoOf(p, v, 'eye_closeup') : '',
  face: photoOf(p, v, 'model'),
);
