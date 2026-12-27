import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/bag/model/cart_line.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/presentation/product/model/sku.dart';
import 'package:primzee/presentation/product/model/variant.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/utils/sheet.dart';
import 'package:primzee/widgets/load_failed.dart';
import 'package:primzee/widgets/pick_sheet.dart';
import 'package:primzee/widgets/shade_circle.dart';
import 'package:primzee/widgets/skeleton_rows.dart';

/// Every power a lens in the bag comes in, or with [shades] its product's other shades in the same power; picking one
/// swaps the boxes over. Always the same size of box, as the website's LineConfig (commerce.tsx).
class PowerChangeSheet extends StatelessWidget {
  const PowerChangeSheet(this.line, this.product, {super.key, this.shades = false});

  final CartLine line;
  final Future<Product> product;
  final bool shades;

  static void open(CartLine line, {bool shades = false}) => openSheet(
    PowerChangeSheet(
      line,
      ApiService.to.get('/api/v1/store/products/${line.slug}').then((p) => Product.fromJson(p as Map<String, dynamic>)),
      shades: shades,
    ),
  );

  @override
  Widget build(BuildContext context) => FutureBuilder(
    future: product,
    builder: (context, snap) {
      const around = EdgeInsets.fromLTRB(AppSpace.screen, 0, AppSpace.screen, AppSpace.xxl);
      if (snap.hasError) {
        return SafeArea(
          child: Padding(
            padding: around,
            child: LoadFailed(onRetry: () => Get.back()),
          ),
        );
      }
      final p = snap.data;
      if (p == null) {
        return const SafeArea(
          child: Padding(padding: around, child: SkeletonRows(thumb: false)),
        );
      }

      // As many as she has of it now, or it can't take its place.
      Pick pick(String name, String sku, int left, {Widget? picture}) => (
        picture: picture,
        name: name,
        note: left <= 0 ? t('pdp.outOfStock') : '',
        chosen: sku == line.sku,
        onTap: sku != line.sku && left < line.quantity
            ? null
            : () async {
                if (sku == line.sku || await CartService.to.replace(line, sku)) Get.back();
              },
      );
      bool sameBox(Sku s) => line.pack.isEmpty || s.specs['pack_quantity'] == line.pack;
      Pick shade(Variant v) {
        final twin = v.skus.where((s) => s.power == line.power && sameBox(s)).firstOrNull;
        final eye = p.photo('eye_closeup', v.code)?.url;
        return pick(v.name, twin?.code ?? '', twin?.available ?? 0, picture: ShadeCircle(v.hex, eye: eye, size: 32));
      }

      final skus = [...?p.variants.where((v) => v.code == line.variantCode).firstOrNull?.skus.where(sameBox)]
        ..sort((a, b) => (num.tryParse(b.power) ?? 0).compareTo(num.tryParse(a.power) ?? 0));
      return PickSheet(
        title: t(shades ? 'bag.shade' : 'bag.changePower'),
        about: '${line.name} · ${shades ? _powerName(line.power) : line.shade}',
        picks: shades
            ? [for (final v in p.variants) shade(v)]
            : [for (final s in skus) pick(_powerName(s.power), s.code, s.available)],
      );
    },
  );

  static String _powerName(String value) => value == '0' ? t('bag.noPower') : power(value);
}
