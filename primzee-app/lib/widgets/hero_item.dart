import 'package:flutter/material.dart';

import 'package:primzee/presentation/home/controller/opening_controller.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_icons.dart';
import 'package:primzee/utils/app_routes.dart';
import 'package:primzee/utils/app_space.dart';
import 'package:primzee/utils/app_theme.dart';

/// What the opening shows, its price and the way to it; at the end Pause, while it plays by itself.
class HeroItem extends StatelessWidget {
  const HeroItem(this.hero, {super.key});

  final OpeningController hero;

  @override
  Widget build(BuildContext context) {
    final it = hero.look, c = context.colors, arabic = WordsService.to.isArabic;
    final playing = t(hero.playing ? 'home.heroPause' : 'home.heroPlay');
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: AppSpace.md,
      children: [
        Expanded(
          child: Semantics(
            button: true,
            child: InkWell(
              onTap: () => AppRoutes.openProduct(it.slug, shade: it.code),
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 48),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  spacing: 2,
                  children: [
                    Text(
                      it.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.text.headlineMedium.copyWith(
                        fontSize: MediaQuery.sizeOf(context).width > 360 ? 22 : 19,
                        height: arabic ? 1.5 : 1.15,
                      ),
                    ),
                    Row(
                      spacing: AppSpace.sm,
                      children: [
                        Text(it.price, style: context.text.titleMedium),
                        Icon(AppIcons.arrowForward, size: 16, color: c.text),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
        // Nothing moves by itself: nothing to pause.
        if (!MediaQuery.disableAnimationsOf(context))
          Padding(
            padding: EdgeInsets.only(top: arabic ? 6 : 2),
            child: IconButton(
              onPressed: hero.toggle,
              tooltip: playing,
              style: IconButton.styleFrom(
                foregroundColor: c.onBand,
                side: BorderSide(color: c.bandLine),
              ),
              icon: Icon(hero.playing ? AppIcons.pause : AppIcons.play, size: 16),
            ),
          ),
      ],
    );
  }
}
