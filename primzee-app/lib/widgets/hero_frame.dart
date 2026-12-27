import 'package:flutter/material.dart';

import 'package:primzee/presentation/home/model/hero_size.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/utils/app_colors.dart';
import 'package:primzee/utils/app_space.dart';

/// Where everything in the home opening stands, on the dark band by day too: the picture with the headline over it, the
/// product, the small pictures, the buttons and the categories. The same while it loads, so nothing jumps.
class HeroFrame extends StatelessWidget {
  const HeroFrame({
    super.key,
    required this.size,
    required this.picture,
    required this.title,
    required this.item,
    required this.dots,
    required this.buttons,
    required this.shelf,
  });

  final HeroSize size;
  final Widget picture, title, item, dots, buttons, shelf;

  @override
  Widget build(BuildContext context) => Theme(
    data: Theme.of(context).copyWith(
      extensions: const [AppColors.night],
      textTheme: Theme.of(context).textTheme.apply(bodyColor: AppColors.night.text, displayColor: AppColors.night.text),
    ),
    child: ColoredBox(
      color: AppColors.night.band,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            height: size.tall,
            child: Stack(
              alignment: Alignment.center,
              children: [
                picture,
                Positioned.fill(child: IgnorePointer(child: title)),
              ],
            ),
          ),
          Padding(
            // Arabic's lines are taller and bring their own room.
            padding: EdgeInsets.fromLTRB(HeroSize.inset, WordsService.to.isArabic ? 4 : 12, HeroSize.inset, 0),
            child: item,
          ),
          const SizedBox(height: AppSpace.sm),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: HeroSize.inset - 5),
            child: dots,
          ),
          const SizedBox(height: AppSpace.md),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: HeroSize.inset),
            child: buttons,
          ),
          const SizedBox(height: AppSpace.lg),
          shelf,
        ],
      ),
    ),
  );
}
