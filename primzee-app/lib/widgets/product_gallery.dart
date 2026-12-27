import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/product/controller/product_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/aura.dart';
import 'package:primzee/utils/shade_tone.dart';
import 'package:primzee/widgets/eye_to_face.dart';
import 'package:primzee/widgets/lens_art.dart';
import 'package:primzee/widgets/photo_chip.dart';
import 'package:primzee/widgets/product_stage.dart';
import 'package:primzee/widgets/shade_duo.dart';
import 'package:primzee/widgets/shown_photo.dart';

/// A lens shade's pictures (web ProductView.tsx): on her eye first, then the woman wearing it, the lens itself on a glow
/// of its colour, and the box. Another shade opens in the same place; two lie on one eye when she compares them.
class ProductGallery extends StatelessWidget {
  const ProductGallery({super.key, required this.controller});

  final ProductController controller;

  static const _eyeAt = Offset(.5, .55), _faceAt = Offset(.5, .2);

  @override
  Widget build(BuildContext context) => Obx(() {
    final p = controller.product.value!, v = controller.variant, views = controller.views;
    final shown = controller.shown, at = views.indexOf(shown), other = controller.other;
    final eye = p.photo('eye_closeup', v.code), face = p.photo('model', v.code), lens = p.photo('gallery', v.code);
    String? was(String role) => controller.before == null ? null : p.photo(role, controller.before)?.url;
    Widget photo(String role, Offset at, {BoxFit fit = BoxFit.cover}) {
      final m = p.photo(role, v.code)!;
      return ShownPhoto(
        m.url,
        from: was(role),
        at: at,
        fit: fit,
        label: m.alt.isEmpty ? '${p.name}, ${v.name}' : m.alt,
      );
    }

    // The other shades of the picture she's on: one then opens the moment it's chosen.
    if (shown == 'worn' || shown == 'face') {
      final role = shown == 'worn' ? 'eye_closeup' : 'model', wide = MediaQuery.sizeOf(context).width;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (context.mounted) controller.fetchAhead(context, role, wide);
      });
    }

    final inset = EdgeInsets.fromLTRB(24, MediaQuery.paddingOf(context).top + 8, 24, 16);
    return ProductStage(
      pages: controller.pages,
      at: at,
      onPage: controller.turnTo,
      label: '${t('pdp.viewsLabel')}: ${at + 1} / ${views.length}',
      tone: toneOf(v.hex, context.colors),
      ground: aura(v.hex, day: context.colors.isDay),
      shaded: shown == 'worn' || shown == 'face',
      held: other != null,
      views: [
        for (final view in views)
          switch (view) {
            'worn' => Stack(
              fit: StackFit.expand,
              children: [
                photo('eye_closeup', _eyeAt),
                if (other != null)
                  ShadeDuo(
                    key: ValueKey(other),
                    name: v.name,
                    otherName: p.variants[other].name,
                    other: ShownPhoto(controller.ownEye(p.variants[other].code)!, at: _eyeAt),
                  )
                // Which eye it's shown on: only where staff ticked "Shot on dark brown eyes".
                else if (eye!.darkEyes)
                  PositionedDirectional(
                    start: 16,
                    bottom: 16,
                    child: ConstrainedBox(
                      constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .6),
                      child: PhotoChip(t('pdp.wornCaption')),
                    ),
                  ),
              ],
            ),
            'face' when eye != null => EyeToFace(
              pages: controller.pages,
              eye: eye.url,
              face: face!.url,
              eyeAt: _eyeAt,
              faceAt: _faceAt,
              child: photo('model', _faceAt),
            ),
            'face' => photo('model', _faceAt),
            'pack' => Padding(
              padding: inset,
              child: photo('packshot', const Offset(.5, .5), fit: BoxFit.contain),
            ),
            _ => Padding(
              padding: inset,
              child: lens == null
                  ? FractionallySizedBox(widthFactor: .72, child: LensArt(v.hex, label: '${p.name}, ${v.name}'))
                  : photo('gallery', const Offset(.5, .5), fit: BoxFit.contain),
            ),
          },
      ],
    );
  });
}
