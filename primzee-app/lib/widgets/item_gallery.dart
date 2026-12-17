import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/net_image.dart';

/// A frame's or lash's photos edge to edge, swiped: worn first, then the product on its own, shown whole (the
/// website's ItemView stage). Dots for where you are; the badge staff set.
class ItemGallery extends StatelessWidget {
  const ItemGallery({super.key, required this.controller});

  final ProductController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    final p = controller.product.value!, photos = p.photos(controller.variant.code), c = context.colors;
    final at = controller.shot.value.clamp(0, photos.isEmpty ? 0 : photos.length - 1);
    return SizedBox(
      height: MediaQuery.sizeOf(context).width * 1.12,
      child: Stack(
        fit: StackFit.expand,
        children: [
          ColoredBox(color: c.surface),
          PageView(
            controller: controller.pages,
            onPageChanged: (i) => controller.shot.value = i,
            children: [
              for (final m in photos)
                m.role == 'packshot'
                    ? Padding(
                        padding: const EdgeInsets.fromLTRB(32, 100, 32, 70),
                        child: NetImage(m.url, fit: BoxFit.contain, label: m.alt.isEmpty ? p.name : m.alt),
                      )
                    : NetImage(m.url, label: m.alt.isEmpty ? p.name : m.alt),
            ],
          ),
          if (photos.length > 1)
            Positioned(
              left: 0,
              right: 0,
              bottom: 46,
              child: Semantics(
                label: t('pdp.photoN', {'n': at + 1, 'total': photos.length}),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  spacing: 6,
                  children: [
                    for (var i = 0; i < photos.length; i++)
                      AnimatedContainer(
                        duration: const Duration(milliseconds: 250),
                        width: i == at ? 18 : 6,
                        height: 6,
                        decoration: BoxDecoration(
                          color: c.text.withValues(alpha: i == at ? 1 : .35),
                          borderRadius: BorderRadius.circular(3),
                        ),
                      ),
                  ],
                ),
              ),
            ),
          if (p.attr('merch_badge')?.label case final badge? when badge.isNotEmpty)
            PositionedDirectional(
              end: 20,
              bottom: 44,
              child: Text(caps(badge), style: context.text.labelMedium.copyWith(color: c.accent)),
            ),
        ],
      ),
    );
  });
}
