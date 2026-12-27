import 'package:flutter/material.dart';

import 'package:primzee/presentation/home/model/hero_act.dart';
import 'package:primzee/presentation/home/model/hero_size.dart';
import 'package:primzee/services/shop_service.dart';
import 'package:primzee/services/words_service.dart';
import 'package:primzee/widgets/hero_frame.dart';
import 'package:primzee/widgets/hero_title.dart';
import 'package:primzee/widgets/rich_words.dart';
import 'package:primzee/widgets/skeleton.dart';
import 'package:primzee/widgets/skeleton_box.dart';

/// The home opening while the shop loads: its band, its headline and empty shapes where everything will stand.
class HeroWaiting extends StatelessWidget {
  const HeroWaiting({super.key});

  @override
  Widget build(BuildContext context) {
    final size = HeroSize.of(context);
    BorderRadius round(double by) => BorderRadius.circular(by);
    return HeroFrame(
      size: size,
      picture: const SizedBox.shrink(),
      title: HeroTitle(
        size,
        read: plain(t('home.heroTitleAny', {'word': anyWord(ShopService.to.categories.toList())})),
      ),
      item: const Skeleton(
        child: SizedBox(
          height: 48,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisAlignment: MainAxisAlignment.spaceEvenly,
            children: [SkeletonBox(height: 18, share: .5), SkeletonBox(height: 12, share: .25)],
          ),
        ),
      ),
      dots: Skeleton(
        child: Container(
          height: 44,
          padding: const EdgeInsets.symmetric(horizontal: 5),
          child: Row(
            spacing: 18,
            children: [for (var i = 0; i < 5; i++) SkeletonBox(width: 34, height: 34, radius: round(17))],
          ),
        ),
      ),
      buttons: Skeleton(
        child: Row(
          spacing: 8,
          children: [for (var i = 0; i < 2; i++) Expanded(child: SkeletonBox(height: 50, radius: round(25)))],
        ),
      ),
      shelf: const SizedBox(height: 65),
    );
  }
}
