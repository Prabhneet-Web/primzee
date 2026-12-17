import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/iris_dot.dart';
import 'package:primzee/widgets/net_image.dart';

/// The compare tray once a style is picked: a slim dark bar (the home's band) with the shades, how many of two,
/// a close to clear it, and Compare once there are two.
class CompareTray extends StatelessWidget {
  const CompareTray({super.key});

  @override
  Widget build(BuildContext context) {
    final shop = ShopService.to, c = context.colors;
    return Obx(() {
      if (shop.compare.isEmpty) return const SizedBox.shrink();
      final ready = shop.compare.length == 2;
      return Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 10),
        child: Material(
          color: c.band,
          borderRadius: BorderRadius.circular(AppRadius.panel),
          child: Padding(
            padding: const EdgeInsetsDirectional.fromSTEB(14, 8, 8, 8),
            child: Row(
              spacing: AppSpace.sm,
              children: [
                // Lenses as their colour; frames and lashes as a small photo (they have no colour of their own).
                for (final p in shop.compare.map(shop.bySlug))
                  if (p == null || p.isLenses || p.variants.isEmpty || p.cardPhotos(p.variants.first.code).isEmpty)
                    IrisDot(p?.variants.firstOrNull?.hex ?? '', size: 28)
                  else
                    ClipOval(
                      child: SizedBox.square(
                        dimension: 28,
                        child: NetImage(p.cardPhotos(p.variants.first.code).first.url, label: p.name),
                      ),
                    ),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(t('compare.trayTitle'), style: context.text.headlineSmall.copyWith(color: c.onBand)),
                      Text(
                        t('compare.traySelected', {'n': shop.compare.length}),
                        style: context.text.bodySmall.copyWith(color: c.bandText),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  onPressed: shop.compare.clear,
                  tooltip: t('compare.trayClear'),
                  icon: Icon(AppIcons.x, size: 20, color: c.bandText),
                ),
                if (ready)
                  FilledButton(
                    onPressed: () => Get.toNamed(AppRoutes.compare),
                    style: FilledButton.styleFrom(
                      backgroundColor: c.onBand,
                      foregroundColor: c.band,
                      minimumSize: const Size(44, 44),
                      padding: const EdgeInsets.symmetric(horizontal: 18),
                    ),
                    child: Text(caps(t('compare.trayTitle'))),
                  ),
              ],
            ),
          ),
        ),
      );
    });
  }
}
