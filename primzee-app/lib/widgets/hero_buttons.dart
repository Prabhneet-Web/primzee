import 'dart:math';

import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'package:primzee/presentation/home/controller/opening_controller.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_theme.dart';

/// The opening's two ways on: the shop of the category on show, and its try-on where something in it can be tried. Side
/// by side as wide as their longest words need, whichever category shows, so they never move; one under the other when
/// the phone's text is too large for that.
class HeroButtons extends StatelessWidget {
  const HeroButtons(this.hero, {super.key});

  final OpeningController hero;

  @override
  Widget build(BuildContext context) {
    final act = hero.acts[hero.act], c = context.colors;
    final style = context.text.labelLarge.copyWith(fontSize: MediaQuery.sizeOf(context).width > 360 ? 15 : 14);
    final ruler = TextPainter(textDirection: Directionality.of(context), textScaler: MediaQuery.textScalerOf(context));
    double widest(Iterable<String> labels) => labels
        .map((label) {
          ruler
            ..text = TextSpan(text: label, style: style)
            ..layout();
          return ruler.width.ceilToDouble();
        })
        .reduce(max);
    // 10 at either end; the camera and its gap.
    final shopping = widest(hero.acts.map((a) => a.shop)) + 20,
        trying = widest(hero.acts.map((a) => a.tryOn)) + 20 + 26;
    ruler.dispose();
    ButtonStyle look(Color back, Color ink) => FilledButton.styleFrom(
      backgroundColor: back,
      foregroundColor: ink,
      padding: const EdgeInsets.symmetric(horizontal: 10),
      textStyle: style,
      side: back == c.onBand ? null : BorderSide(color: c.bandLine),
    );
    final shop = FilledButton(
      onPressed: () => hero.openShop(hero.act),
      style: look(c.onBand, c.band),
      child: Text(act.shop, textAlign: TextAlign.center),
    );
    final tryOn = !act.looks.any((l) => l.canTry)
        ? null
        : FilledButton.icon(
            onPressed: () => Get.toNamed(AppRoutes.tryOn, arguments: hero.look.code),
            style: look(Colors.transparent, c.onBand),
            icon: const Icon(AppIcons.camera, size: 18),
            label: Text(act.tryOn),
          );
    return LayoutBuilder(
      builder: (_, box) {
        final spare = box.maxWidth - 8 - shopping - trying;
        return tryOn == null
            ? shop
            : spare < 0
            ? Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 8, children: [shop, tryOn])
            : Row(
                spacing: 8,
                children: [
                  Expanded(flex: (shopping + spare / 2).round(), child: shop),
                  Expanded(flex: (trying + spare / 2).round(), child: tryOn),
                ],
              );
      },
    );
  }
}
