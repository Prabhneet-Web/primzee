import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/sheet.dart';

import 'package:primzee/presentation/bag/model/cart_line.dart';
import 'package:primzee/presentation/product/model/product.dart';
import 'package:primzee/services/api_service.dart';
import 'package:primzee/services/cart_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/load_failed.dart';

/// Every power the line's shade comes in, the current one ticked; picking another swaps the boxes over.
class PowerChangeSheet extends StatelessWidget {
  const PowerChangeSheet(this.line, this.product, {super.key});

  final CartLine line;
  final Future<Product> product;

  static void open(CartLine line) => openSheet(
    PowerChangeSheet(
      line,
      ApiService.to.get('/api/v1/store/products/${line.slug}').then((p) => Product.fromJson(p as Map<String, dynamic>)),
    ),
  );

  @override
  Widget build(BuildContext context) => SafeArea(
    child: ConstrainedBox(
      constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * .7),
      child: FutureBuilder(
        future: product,
        builder: (context, snap) {
          if (snap.hasError) return LoadFailed(onRetry: () => Get.back());
          final p = snap.data;
          if (p == null) {
            return const Padding(
              padding: EdgeInsets.all(40),
              child: Center(child: CircularProgressIndicator()),
            );
          }
          final skus = [...?p.variants.where((v) => v.code == line.variantCode).firstOrNull?.skus]
            ..sort((a, b) => (num.tryParse(b.power) ?? 0).compareTo(num.tryParse(a.power) ?? 0));
          return ListView(
            shrinkWrap: true,
            padding: const EdgeInsets.fromLTRB(AppSpace.screen, 0, AppSpace.screen, AppSpace.xxl),
            children: [
              Text('${line.name} · ${line.shade}', style: context.text.headlineSmall),
              const SizedBox(height: 4),
              Text(caps(t('bag.changePower')), style: context.text.labelMedium.copyWith(color: context.colors.muted)),
              const SizedBox(height: 8),
              for (final s in skus)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  enabled: s.available >= line.quantity || s.code == line.sku,
                  title: Text(s.power == '0' ? t('pdp.noPower') : power(s.power)),
                  subtitle: s.available <= 0 ? Text(t('pdp.outOfStock')) : null,
                  trailing: s.code == line.sku ? Icon(AppIcons.check, color: context.colors.accent) : null,
                  onTap: () async {
                    if (s.code != line.sku && await CartService.to.replace(line, s.code)) Get.back();
                  },
                ),
            ],
          );
        },
      ),
    ),
  );
}
