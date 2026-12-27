import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/controller/home_controller.dart';
import 'package:primzee/presentation/home/model/colour_family.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';
import 'package:primzee/utils/photo_points.dart';
import 'package:primzee/widgets/eye_switcher.dart';
import 'package:primzee/widgets/placed_photo.dart';
import 'package:primzee/widgets/section_head.dart';
import 'package:primzee/widgets/shade_circle.dart';

/// The colour wall: one real eye wide open from edge to edge, and under it a small one for every colour family. A tap
/// opens that eye, a second one goes to its shades.
class ColourFamilies extends StatelessWidget {
  const ColourFamilies({super.key});

  @override
  Widget build(BuildContext context) {
    final choice = HomeController.to.choice('families'), wide = MediaQuery.sizeOf(context).width, c = context.colors;
    return Obx(() {
      final families = colourFamilies(ShopService.to);
      if (families.isEmpty) return const SizedBox.shrink();
      ColourFamily family(int i) => families[i < families.length ? i : 0];
      final (value: _, label: _, shade: open) = family(choice.shown.value);
      final chosen = family(choice.at.value), name = t('shop.familyShades', {'family': chosen.label});
      PlacedPhoto eye(String url) => PlacedPhoto(url, key: ValueKey(url), at: PhotoPoints.irisOf(url).at, width: 1.04);
      final columns = wide < 600 ? 4 : max(4, families.length), room = (wide - 2 * AppSpace.screen + 8) / columns - 8;
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(AppSpace.screen, 20, AppSpace.screen, AppSpace.xl),
            child: SectionHead(title: t('home.famTitle')),
          ),
          Semantics(
            button: true,
            label: name,
            excludeSemantics: true,
            onTap: () => AppRoutes.openShop(chosen.value),
            child: GestureDetector(
              onTap: () => AppRoutes.openShop(chosen.value),
              child: SizedBox(
                height: max(170, wide * .48),
                child: EyeSwitcher(child: eye(open.eye)),
              ),
            ),
          ),
          Container(
            constraints: const BoxConstraints(minHeight: 84),
            padding: const EdgeInsets.symmetric(horizontal: AppSpace.screen, vertical: AppSpace.md),
            child: Row(
              spacing: 14,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(chosen.shade.name, style: context.text.labelMedium),
                      Text(
                        chosen.shade.price,
                        style: context.text.labelMedium.copyWith(color: c.muted, fontWeight: FontWeight.w400),
                      ),
                    ],
                  ),
                ),
                ConstrainedBox(
                  constraints: BoxConstraints(maxWidth: wide * .6),
                  child: FilledButton(
                    onPressed: () => AppRoutes.openShop(chosen.value),
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(64, 46),
                      padding: EdgeInsets.symmetric(horizontal: wide < 375 ? 14 : 22),
                      textStyle: context.text.labelLarge.copyWith(fontSize: 14.5),
                    ),
                    child: Text(
                      t('home.shopThis', {'what': WordsService.to.isArabic ? name : name.toLowerCase()}),
                      textAlign: TextAlign.center,
                    ),
                  ),
                ),
              ],
            ),
          ),
          Semantics(
            container: true,
            explicitChildNodes: true,
            label: t('home.famEyebrow'),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(AppSpace.screen, AppSpace.sm, AppSpace.screen, 20),
              child: Wrap(
                spacing: 8,
                runSpacing: AppSpace.lg,
                children: [
                  for (final (i, f) in families.indexed)
                    Semantics(
                      button: true,
                      selected: f == chosen,
                      child: InkWell(
                        borderRadius: BorderRadius.circular(16),
                        onTap: () {
                          HapticFeedback.selectionClick();
                          f == chosen
                              ? AppRoutes.openShop(f.value)
                              : choice.pick(i, [eye(f.shade.eye).ahead(context, wide)]);
                        },
                        child: SizedBox(
                          width: room,
                          child: Column(
                            spacing: 6,
                            children: [
                              ShadeCircle(f.shade.hex, eye: f.shade.eye, size: min(72, room - 9), chosen: f == chosen),
                              Text(
                                f.label,
                                textAlign: TextAlign.center,
                                style: context.text.headlineSmall.copyWith(
                                  fontSize: 16,
                                  color: f == chosen ? c.text : c.textSecondary,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ],
      );
    });
  }
}
