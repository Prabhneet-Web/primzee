import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/aura.dart';
import 'package:primzee/utils/formatters.dart';
import 'package:primzee/widgets/lens_art.dart';
import 'package:primzee/widgets/net_image.dart';

/// The product's photos edge to edge, swiped between the shade on the eye (first), on a model, the lens drawn in its
/// colour and the box, on the shade's own aura; the view's name in italics and dots for where you are.
class ProductGallery extends StatelessWidget {
  const ProductGallery({super.key, required this.controller});

  final ProductController controller;

  @override
  Widget build(BuildContext context) => Obx(() {
    final p = controller.product.value!, v = controller.variant, views = controller.views, c = context.colors;
    final shown = controller.shown, at = views.indexOf(shown);
    Widget visual(String view) => switch (view) {
      // Which eye it's shown on, as the website's caption: only where staff ticked "Shot on dark brown eyes".
      'worn' => Stack(
        fit: StackFit.expand,
        children: [
          NetImage(p.photo('eye_closeup', v.code)!.url, label: p.photo('eye_closeup', v.code)!.alt),
          if (p.photo('eye_closeup', v.code)!.darkEyes)
            // Above the row with the view's name, the dots and the badge, so it never sits on them (R4-A-07).
            PositionedDirectional(
              end: 12,
              bottom: 76,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: Colors.black.withValues(alpha: .62),
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  child: Text(t('pdp.wornCaption'), style: context.text.bodySmall.copyWith(color: Colors.white)),
                ),
              ),
            ),
        ],
      ),
      'face' => NetImage(
        p.photo('model', v.code)!.url,
        alignment: const Alignment(0, -.3),
        label: p.photo('model', v.code)!.alt,
      ),
      'pack' => Padding(
        padding: const EdgeInsets.fromLTRB(56, 110, 56, 70),
        child: NetImage(p.photo('packshot', v.code)!.url, fit: BoxFit.contain, label: p.photo('packshot', v.code)!.alt),
      ),
      _ => Padding(
        padding: const EdgeInsets.fromLTRB(70, 110, 70, 70),
        child: LensArt(v.hex, label: '${p.name}, ${v.name}'),
      ),
    };
    final onPhoto = shown == 'worn' || shown == 'face';
    return SizedBox(
      height: MediaQuery.sizeOf(context).width * 1.12,
      child: Stack(
        fit: StackFit.expand,
        children: [
          DecoratedBox(decoration: aura(v.hex, day: context.colors.isDay)),
          PageView(
            controller: controller.pages,
            onPageChanged: (i) => controller.view.value = views[i],
            children: [for (final view in views) visual(view)],
          ),
          // A soft shade at the top keeps the round buttons readable over a photo.
          IgnorePointer(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.center,
                  colors: [
                    Colors.black.withValues(alpha: onPhoto ? .28 : 0),
                    Colors.transparent,
                  ],
                ),
              ),
            ),
          ),
          PositionedDirectional(
            start: 20,
            bottom: 44,
            child: Text(
              t('pdp.views.$shown').split(' ·').first,
              style: context.text.headlineSmall.copyWith(
                fontStyle: FontStyle.italic,
                fontWeight: FontWeight.w400,
                fontSize: 15,
                color: onPhoto ? c.onBand : c.textSecondary,
              ),
            ),
          ),
          if (views.length > 1)
            Positioned(
              left: 0,
              right: 0,
              bottom: 46,
              child: Semantics(
                label: '${t('pdp.viewsLabel')}: ${at + 1} / ${views.length}',
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  spacing: 6,
                  children: [
                    for (final (i, _) in views.indexed)
                      AnimatedContainer(
                        duration: const Duration(milliseconds: 250),
                        width: i == at ? 18 : 6,
                        height: 6,
                        decoration: BoxDecoration(
                          color: (onPhoto ? c.onBand : c.text).withValues(alpha: i == at ? 1 : .35),
                          borderRadius: BorderRadius.circular(3),
                        ),
                      ),
                  ],
                ),
              ),
            ),
          if (p.attr('merch_badge')?.label case final badge?)
            PositionedDirectional(
              end: 20,
              bottom: 44,
              child: Text(caps(badge), style: context.text.labelMedium.copyWith(color: onPhoto ? c.onBand : c.accent)),
            ),
        ],
      ),
    );
  });
}
