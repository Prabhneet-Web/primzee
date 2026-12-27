import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_motion.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/photo_points.dart';
import 'package:primzee/widgets/photo_pill.dart';
import 'package:primzee/widgets/placed_photo.dart';
import 'package:primzee/widgets/plate_photo.dart';
import 'package:primzee/widgets/product_stage.dart';
import 'package:primzee/widgets/wear_in.dart';
import 'package:primzee/widgets/worn_photo.dart';

/// A frame's or a lash's pictures (web ItemView.tsx): the product whole on its light plate first, then worn, opening
/// behind it from the eyes, then its side. On the photo only the way to the worn one and back, and Try on.
class ItemGallery extends StatelessWidget {
  const ItemGallery({super.key, required this.controller});

  final ProductController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    final p = controller.product.value!, v = controller.variant, c = context.colors, glasses = p.kind == 'glasses';
    final photos = p.stagePhotos(v.code), first = photos.firstOrNull;
    final at = controller.shot.value.clamp(0, photos.isEmpty ? 0 : photos.length - 1);
    final item = first?.role == 'packshot' ? PhotoPoints.itemOf(first!.url) : null;
    final worn = item == null ? null : photos.skip(1).take(1).where((m) => m.worn).firstOrNull;
    Widget plate(String url, [String? label]) =>
        PlatePhoto(url, span: WornPhoto.span, strip: p.kind == 'lashes', label: label);

    void turn() {
      final to = at == 1 ? 0 : 1, time = AppMotion.of(context);
      if (time == Duration.zero) return controller.pages.jumpToPage(to);
      controller.pages.animateToPage(to, duration: time, curve: AppMotion.open);
    }

    return ProductStage(
      pages: controller.pages,
      at: at,
      onPage: (i) => controller.shot.value = i,
      label: t('pdp.photoN', {'n': at + 1, 'total': photos.length}),
      tone: c.accent,
      shaded: photos.isNotEmpty && photos[at].worn,
      views: [
        for (final m in photos)
          if (m.alt.isEmpty ? p.name : m.alt case final label)
            if (m == worn)
              WearIn(
                pages: controller.pages,
                plate: ExcludeSemantics(child: plate(first!.url)),
                worn: WornPhoto(m, glasses: glasses, label: label),
                eyes: m.role == 'model' ? .47 : PhotoPoints.irisOf(m.url).at.dy,
                own: glasses
                    ? PlacedPhoto(first.url, at: item!.at, width: WornPhoto.span / item.w, cover: false)
                    : null,
              )
            else if (m.worn)
              WornPhoto(m, glasses: glasses, label: label)
            else
              plate(m.url, label),
      ],
      over: Positioned(
        left: 16,
        right: 16,
        bottom: 16,
        child: Row(
          spacing: 8,
          mainAxisAlignment: worn == null ? MainAxisAlignment.end : MainAxisAlignment.spaceBetween,
          children: [
            if (worn != null)
              Flexible(
                child: PhotoPill(t(worn.role == 'model' ? 'pdp.onFace' : 'pdp.onEye'), selected: at == 1, onTap: turn),
              ),
            if (v.tryOn)
              Flexible(
                child: PhotoPill(
                  t('card.tryOn'),
                  says: t('pdp.tryOn'),
                  icon: AppIcons.camera,
                  color: c.accent,
                  onTap: () => Get.toNamed(AppRoutes.tryOn, arguments: v.code),
                ),
              ),
          ],
        ),
      ),
    );
  });
}
