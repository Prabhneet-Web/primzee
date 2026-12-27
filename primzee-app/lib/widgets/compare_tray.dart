import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_radius.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/widgets/dashed_circle.dart';
import 'package:primzee/widgets/glass.dart';
import 'package:primzee/widgets/shade_circle.dart';

/// The compare tray once a style is picked: a slim glass bar with their pictures, an empty place while there's one,
/// Clear, and Compare once there are two.
class CompareTray extends StatelessWidget {
  const CompareTray({super.key});

  @override
  Widget build(BuildContext context) {
    final shop = ShopService.to, c = context.colors;
    return Obx(() {
      if (shop.compare.isEmpty) return const SizedBox.shrink();
      final both = shop.compare.length == 2;
      final clear = TextButton(onPressed: shop.compare.clear, child: Text(t('compare.trayClear')));
      return Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 10),
        child: Semantics(
          label: t('compare.tray'),
          container: true,
          explicitChildNodes: true,
          child: Glass(
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.panel)),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 56),
              child: Padding(
                padding: const EdgeInsetsDirectional.fromSTEB(AppSpace.sm, 4, AppSpace.sm, 4),
                child: Row(
                  children: [
                    // A lens as itself, a frame or a lash whole.
                    for (final p in shop.compare.map(shop.bySlug))
                      if (p?.variants.firstOrNull case final v?)
                        Semantics(
                          label: p!.name,
                          child: ShadeCircle(
                            v.hex,
                            size: 40,
                            eye: p.isLenses ? p.photo('eye_closeup', v.code)?.url : null,
                            item: p.isLenses ? null : p.cardPhotos(v.code).firstOrNull?.url,
                          ),
                        ),
                    if (!both)
                      Padding(
                        padding: const EdgeInsets.all(3.5),
                        child: CustomPaint(size: const Size.square(40), painter: DashedCircle(c.muted)),
                      ),
                    const SizedBox(width: AppSpace.sm),
                    // Two pictures and the button say it.
                    if (!both)
                      Expanded(
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              t('compare.trayTitle'),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: context.text.headlineSmall.copyWith(fontSize: 17),
                            ),
                            Text(
                              t('compare.traySelected', {'n': shop.compare.length}),
                              style: context.text.bodySmall.copyWith(color: c.textSecondary, height: 1.3),
                            ),
                          ],
                        ),
                      ),
                    if (!both)
                      clear
                    else
                      Expanded(
                        // Large text on a small phone: Clear over the button.
                        child: Wrap(
                          alignment: WrapAlignment.end,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            clear,
                            FilledButton(
                              onPressed: () => Get.toNamed(AppRoutes.compare),
                              style: FilledButton.styleFrom(
                                minimumSize: const Size(44, 44),
                                padding: const EdgeInsets.symmetric(horizontal: AppSpace.xl),
                              ),
                              child: Text(t('compare.trayTitle')),
                            ),
                          ],
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
    });
  }
}
